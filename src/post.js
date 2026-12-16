// High-resolution HDR post-processing & depth-occluded volumetric cloud composer:
// 1. Rock-solid 1x linear HDR scene FBO (HalfFloatType + DepthTexture with runtime FBO
//    completeness verification on every resize and strict IEEE NaN/Infinity firewall)
// 2. High-detail 0.68x linear HDR volumetric cloud pass (Layer 1) with joint bilateral
//    depth-aware edge-preserving upsampling
// 3. Dual-stage 9-tap tent HDR Bloom + screen-space crepuscular Solar & Lunar shafts
// 4. Fast 5-tap subpixel edge anti-aliasing + subtle Contrast-Adaptive Sharpening (CAS),
//    underwater caustic refraction, natural alpine cinema grade & ACES tonemapping.
import * as T from 'three'
const V2=T.Vector2,V3=T.Vector3,{max,min,round}=Math
const clamp=(x,a=0,b=1)=>max(a,min(b,x))

const VERT=`
precision highp float;
varying vec2 vUv;
void main(){
 vUv=position.xy*.5+.5;
 gl_Position=vec4(position.xy,0.,1.);
}`

const SANITIZE_GLSL=`
vec3 safeHdr(vec3 c){
 return vec3(
  (c.r>=0.&&c.r<60000.)?min(c.r,28.):0.,
  (c.g>=0.&&c.g<60000.)?min(c.g,28.):0.,
  (c.b>=0.&&c.b<60000.)?min(c.b,28.):0.
 );
}
vec4 safeCloud(vec4 c){
 float a=(c.a>=0.&&c.a<=1.001)?clamp(c.a,0.,1.):0.;
 return vec4(safeHdr(c.rgb),a);
}
`

export function createPost(renderer,{mobile=false}={}){
 const isWebGL2=renderer.capabilities.isWebGL2
 const canHalf=isWebGL2&&(
  renderer.extensions.has('EXT_color_buffer_float')||
  renderer.extensions.has('EXT_color_buffer_half_float')
 )
 let type=canHalf?T.HalfFloatType:T.UnsignedByteType
 const gl=renderer.getContext()

 // 1x1 fallback white depth dummy so tDepth sampler is ALWAYS bound to a valid texture
 const dummyDepth=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1,T.RGBAFormat)
 dummyDepth.needsUpdate=true

 function makeDepthTex(){
  const dt=new T.DepthTexture(4,4,T.UnsignedIntType)
  dt.format=T.DepthFormat
  dt.minFilter=T.NearestFilter
  dt.magFilter=T.NearestFilter
  return dt
 }

 function probeRT(rt){
  if(!gl||gl.isContextLost?.())return true
  while(gl.getError()!==gl.NO_ERROR){}
  const prevRT=renderer.getRenderTarget()
  try{renderer.initRenderTarget(rt)}catch{return false}
  const err=gl.getError()
  const props=renderer.properties.get(rt)
  const fbo=props?.__webglMultisampledFramebuffer||props?.__webglFramebuffer
  if(!fbo)return false
  renderer.state.bindFramebuffer(gl.FRAMEBUFFER,fbo)
  const ok=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE
  renderer.state.bindFramebuffer(gl.FRAMEBUFFER,null)
  if(prevRT)renderer.setRenderTarget(prevRT)
  return err===gl.NO_ERROR&&ok
 }

 // Never combine samples>0 with DepthTexture: avoids mobile EXT_multisampled_render_to_texture
 // depth-resolve failures & post-resize blank framebuffers across Adreno, Mali, PowerVR & Desktop.
 let hasDepthTex=isWebGL2
 let depthTex=hasDepthTex?makeDepthTex():null
 let rtScene=new T.WebGLRenderTarget(4,4,{
  type,
  samples:0,
  depthBuffer:true,
  stencilBuffer:false,
  depthTexture:depthTex,
  minFilter:T.LinearFilter,
  magFilter:T.LinearFilter,
 })

 if(hasDepthTex&&!probeRT(rtScene)){
  rtScene.dispose()
  hasDepthTex=false
  depthTex=null
  rtScene=new T.WebGLRenderTarget(4,4,{
   type,
   samples:0,
   depthBuffer:true,
   stencilBuffer:false,
   minFilter:T.LinearFilter,
   magFilter:T.LinearFilter,
  })
  if(!probeRT(rtScene)&&type!==T.UnsignedByteType){
   rtScene.dispose()
   type=T.UnsignedByteType
   rtScene=new T.WebGLRenderTarget(4,4,{
    type,samples:0,depthBuffer:true,stencilBuffer:false,
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,
   })
  }
 }

 const rtCloud=new T.WebGLRenderTarget(4,4,{
  type,
  samples:0,
  depthBuffer:false,
  stencilBuffer:false,
  minFilter:T.LinearFilter,
  magFilter:T.LinearFilter,
 })

 const makeBloomRT=()=>new T.WebGLRenderTarget(4,4,{
  type,depthBuffer:false,stencilBuffer:false,
  minFilter:T.LinearFilter,magFilter:T.LinearFilter,
 })
 const rtBloomA=makeBloomRT(),rtBloomB=makeBloomRT(),rtBloomC=makeBloomRT()

 const cloudUniforms={
  tSceneDepth:{value:depthTex||dummyDepth},
  uInvCloudSize:{value:new V2(1,1)},
  uFullTexel:{value:new V2(1,1)},
  uCamNearFar:{value:new V2(.25,60000)},
  uUseDepth:{value:hasDepthTex?1:0},
 }

 const tri=new T.BufferGeometry()
 tri.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3))
 const orthoCam=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const postScene=new T.Scene()
 const quad=new T.Mesh(tri,null)
 quad.frustumCulled=false
 postScene.add(quad)

 // Pass 1: NaN-safe Soft-knee HDR threshold + 9-tap downsample
 const threshMat=new T.ShaderMaterial({
  toneMapped:false,depthTest:false,depthWrite:false,
  uniforms:{
   tInput:{value:null},
   tCloud:{value:rtCloud.texture},
   uHasClouds:{value:0},
   uTexel:{value:new V2(1,1)},
   uThreshold:{value:.94},
   uKnee:{value:.45},
  },
  vertexShader:VERT,
  fragmentShader:`
   precision highp float;
   uniform sampler2D tInput,tCloud;
   uniform vec2 uTexel;
   uniform float uThreshold,uKnee,uHasClouds;
   varying vec2 vUv;
   ${SANITIZE_GLSL}
   vec3 sampleCombined(vec2 uv){
    vec3 c=safeHdr(texture2D(tInput,uv).rgb);
    if(uHasClouds>.5){
     vec4 cl=safeCloud(texture2D(tCloud,uv));
     c=c*(1.-cl.a)+cl.rgb;
    }
    return c;
   }
   vec3 prefilter(vec3 c){
    float br=max(c.r,max(c.g,c.b));
    float soft=clamp(br-uThreshold+uKnee,0.,2.*uKnee);
    soft=soft*soft/(4.*uKnee+1e-4);
    float w=max(soft,br-uThreshold)/max(br,1e-4);
    return min(c*max(w,0.),vec3(12.));
   }
   void main(){
    vec2 t=uTexel*.75;
    vec3 acc=(
     prefilter(sampleCombined(vUv+vec2(-t.x,-t.y)))+
     prefilter(sampleCombined(vUv+vec2( t.x,-t.y)))+
     prefilter(sampleCombined(vUv+vec2(-t.x, t.y)))+
     prefilter(sampleCombined(vUv+vec2( t.x, t.y)))
    )*.25;
    gl_FragColor=vec4(safeHdr(acc),1.);
   }`,
 })

 // Pass 2 & 3: NaN-safe 9-tap tent blur
 const blurMat=new T.ShaderMaterial({
  toneMapped:false,depthTest:false,depthWrite:false,
  uniforms:{
   tInput:{value:null},
   tBase:{value:dummyDepth},
   uTexel:{value:new V2(1,1)},
   uCombine:{value:0},
  },
  vertexShader:VERT,
  fragmentShader:`
   precision highp float;
   uniform sampler2D tInput,tBase;
   uniform vec2 uTexel;
   uniform float uCombine;
   varying vec2 vUv;
   ${SANITIZE_GLSL}
   void main(){
    vec2 t=uTexel;
    vec3 s=safeHdr(texture2D(tInput,vUv).rgb)*4.;
    s+=safeHdr(texture2D(tInput,vUv+vec2(-t.x,0.)).rgb)*2.;
    s+=safeHdr(texture2D(tInput,vUv+vec2( t.x,0.)).rgb)*2.;
    s+=safeHdr(texture2D(tInput,vUv+vec2(0.,-t.y)).rgb)*2.;
    s+=safeHdr(texture2D(tInput,vUv+vec2(0., t.y)).rgb)*2.;
    s+=safeHdr(texture2D(tInput,vUv+vec2(-t.x,-t.y)).rgb);
    s+=safeHdr(texture2D(tInput,vUv+vec2( t.x,-t.y)).rgb);
    s+=safeHdr(texture2D(tInput,vUv+vec2(-t.x, t.y)).rgb);
    s+=safeHdr(texture2D(tInput,vUv+vec2( t.x, t.y)).rgb);
    vec3 res=s/16.;
    if(uCombine>.5)res=safeHdr(texture2D(tBase,vUv).rgb)*.58+res*.72;
    gl_FragColor=vec4(safeHdr(res),1.);
   }`,
 })

 // Pass 4: Final HDR Composite -> Subpixel Edge AA + CAS Crispness + Joint Bilateral Cloud Upsample + God-Rays + ACES
 const compMat=new T.ShaderMaterial({
  toneMapped:true,depthTest:false,depthWrite:false,
  uniforms:{
   tScene:{value:rtScene.texture},
   tCloud:{value:rtCloud.texture},
   tDepth:{value:depthTex||dummyDepth},
   tBloom:{value:rtBloomC.texture},
   uCloudSize:{value:new V2(4,4)},
   uInvCloudSize:{value:new V2(.25,.25)},
   uFullTexel:{value:new V2(1,1)},
   uCamNearFar:{value:new V2(.25,60000)},
   uHasClouds:{value:0},
   uSunUv:{value:new V2(.5,.5)},
   uSunCol:{value:new V3(1,.95,.85)},
   uGodRay:{value:0},
   uBloom:{value:.26},
   uSharp:{value:mobile?.24:.30},
   uSpeed:{value:0},
   uUnderwater:{value:0},
   uTime:{value:0},
   uNight:{value:0},
   uFlash:{value:0},
  },
  vertexShader:VERT,
  fragmentShader:`
   precision highp float;
   uniform sampler2D tScene,tCloud,tDepth,tBloom;
   uniform vec2 uCloudSize,uInvCloudSize,uFullTexel,uCamNearFar,uSunUv;
   uniform vec3 uSunCol;
   uniform float uHasClouds,uGodRay,uBloom,uSharp,uSpeed,uUnderwater,uTime,uNight,uFlash;
   varying vec2 vUv;
   ${SANITIZE_GLSL}

   float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}

   float linearViewZ(float d){
    float zNdc=clamp(d,0.,1.)*2.-1.;
    float denom=max((uCamNearFar.y+uCamNearFar.x)-zNdc*(uCamNearFar.y-uCamNearFar.x),1e-4);
    return (2.*uCamNearFar.x*uCamNearFar.y)/denom;
   }

   // Fast directional luminance AA + Contrast-Adaptive Micro-Sharpening (CAS)
   vec3 sampleCrispScene(vec2 uv){
    vec2 t=uFullTexel;
    vec3 cM=safeHdr(texture2D(tScene,uv).rgb);
    vec3 cN=safeHdr(texture2D(tScene,clamp(uv+vec2(0.,-t.y),.0005,.9995)).rgb);
    vec3 cS=safeHdr(texture2D(tScene,clamp(uv+vec2(0., t.y),.0005,.9995)).rgb);
    vec3 cW=safeHdr(texture2D(tScene,clamp(uv+vec2(-t.x,0.),.0005,.9995)).rgb);
    vec3 cE=safeHdr(texture2D(tScene,clamp(uv+vec2( t.x,0.),.0005,.9995)).rgb);

    float lM=luma(cM),lN=luma(cN),lS=luma(cS),lW=luma(cW),lE=luma(cE);
    float lMin=min(lM,min(min(lN,lS),min(lW,lE)));
    float lMax=max(lM,max(max(lN,lS),max(lW,lE)));
    float range=lMax-lMin;

    if(range>.045*max(.25,lMax)){
     // High-contrast geometric silhouette edge: directional subpixel anti-aliasing
     vec2 dir=vec2(-((lN-lS)),(lW-lE));
     float dirLen=max(length(dir),1e-4);
     dir=clamp(dir/dirLen,-2.,2.)*t*.65;
     vec3 cA=safeHdr(texture2D(tScene,clamp(uv+dir,.0005,.9995)).rgb);
     vec3 cB=safeHdr(texture2D(tScene,clamp(uv-dir,.0005,.9995)).rgb);
     return (cM*2.+cA+cB)*.25;
    }
    // Interior surface detail: gentle Contrast-Adaptive Sharpening (CAS) for high-res clarity
    vec3 avg=(cN+cS+cW+cE)*.25;
    float casWeight=uSharp*(1.-clamp(range/max(lMax,.08),0.,1.));
    return max(vec3(0.),cM+(cM-avg)*casWeight);
   }

   vec4 sampleCloud(vec2 uv){
    if(uHasClouds<.5)return vec4(0.);
    float dCenter=texture2D(tDepth,uv).r;
    vec2 grid=uv*uCloudSize-.5;
    vec2 base=(floor(grid)+.5)*uInvCloudSize;
    vec2 f=fract(grid);
    vec2 o00=base;
    vec2 o10=base+vec2(uInvCloudSize.x,0.);
    vec2 o01=base+vec2(0.,uInvCloudSize.y);
    vec2 o11=base+uInvCloudSize;

    float d00=texture2D(tDepth,o00).r;
    float d10=texture2D(tDepth,o10).r;
    float d01=texture2D(tDepth,o01).r;
    float d11=texture2D(tDepth,o11).r;

    if(min(dCenter,min(min(d00,d10),min(d01,d11)))>.99992){
     return safeCloud(texture2D(tCloud,uv));
    }

    float zC=linearViewZ(dCenter);
    float invTol=1./(zC*.06+1.5);
    float w00=(1.-f.x)*(1.-f.y)*exp(-min(40.,abs(zC-linearViewZ(d00))*invTol));
    float w10=f.x*(1.-f.y)*exp(-min(40.,abs(zC-linearViewZ(d10))*invTol));
    float w01=(1.-f.x)*f.y*exp(-min(40.,abs(zC-linearViewZ(d01))*invTol));
    float w11=f.x*f.y*exp(-min(40.,abs(zC-linearViewZ(d11))*invTol));
    float wSum=w00+w10+w01+w11;
    if(wSum<1e-4)return vec4(0.);
    return (
     safeCloud(texture2D(tCloud,o00))*w00+
     safeCloud(texture2D(tCloud,o10))*w10+
     safeCloud(texture2D(tCloud,o01))*w01+
     safeCloud(texture2D(tCloud,o11))*w11
    )/wSum;
   }

   void main(){
    vec2 uv=vUv;
    vec2 centered=uv-.5;
    float r2=dot(centered,centered);

    if(uUnderwater>.01){
     uv+=uUnderwater*vec2(
      sin(uv.y*20.+uTime*2.3)*.0036+sin(uv.x*14.-uTime*1.6)*.0022,
      cos(uv.x*18.+uTime*2.0)*.0032
     );
     uv=clamp(uv,.002,.998);
    }

    vec3 col=sampleCrispScene(uv);

    if(uHasClouds>.5){
     vec4 cl=sampleCloud(uv);
     col=col*(1.-cl.a)+cl.rgb;
    }

    vec3 bloom=safeHdr(texture2D(tBloom,uv).rgb);
    col+=bloom*(uBloom+uFlash*.15);
    if(uFlash>.01)col+=vec3(.58,.72,1.05)*uFlash*.08;

    // Screen-space crepuscular solar & lunar shafts
    if(uGodRay>.004){
     vec2 delta=clamp(uSunUv-uv,vec2(-1.5),vec2(1.5))*.076;
     vec2 suv=uv;
     float decay=1.;
     vec3 rays=vec3(0.);
     for(int i=0;i<10;i++){
      suv+=delta;
      vec2 inBounds=step(vec2(0.),suv)*step(suv,vec2(1.));
      rays+=safeHdr(texture2D(tBloom,clamp(suv,.002,.998)).rgb)*decay*(inBounds.x*inBounds.y);
      decay*=.87;
     }
     float sunDist=length(uv-uSunUv);
     col+=rays*uSunCol*(uGodRay*.056*exp(-min(25.,sunDist*1.35)));
    }

    // Underwater crystal caustic light shafts & clear aqua tint
    if(uUnderwater>.01){
     float c1=sin((uv.x*16.+uv.y*7.)+uTime*2.2)*sin((uv.x*10.-uv.y*12.)-uTime*1.7);
     float c2=sin((uv.x*27.-uv.y*15.)+uTime*3.1)*.5;
     float caustic=smoothstep(.18,.92,(c1+c2)*.35+.5)*(1.-uv.y*.55);
     col=mix(col,col*vec3(.62,.94,1.02)+vec3(.06,.24,.30)*caustic*(1.-uNight*.75),uUnderwater*.68);
    }

    // Natural high-clarity cinema colour grade
    float lum=luma(col);
    float sat=1.09+.04*(1.-clamp(lum*.4,0.,1.));
    col=safeHdr(mix(vec3(lum),col,sat));

    float vig=1.-r2*(.18+uSpeed*.12);
    col*=clamp(vig,.72,1.);

    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    float dither=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
    gl_FragColor.rgb=clamp(gl_FragColor.rgb+dither/255.,0.,1.);
   }`,
 })

 const drawSize=new V2()
 const lightWorld=new V3(),camDir=new V3()
 const prevClear=new T.Color()
 let fboHealthy=true

 function downgradeNoDepth(){
  if(!hasDepthTex)return
  hasDepthTex=false
  depthTex=null
  rtScene.dispose()
  rtScene=new T.WebGLRenderTarget(max(4,drawSize.x),max(4,drawSize.y),{
   type,samples:0,depthBuffer:true,stencilBuffer:false,
   minFilter:T.LinearFilter,magFilter:T.LinearFilter,
  })
  cloudUniforms.tSceneDepth.value=dummyDepth
  cloudUniforms.uUseDepth.value=0
  compMat.uniforms.tDepth.value=dummyDepth
  compMat.uniforms.tScene.value=rtScene.texture
 }

 function resize(){
  renderer.getDrawingBufferSize(drawSize)
  const w=max(4,drawSize.x),h=max(4,drawSize.y)
  rtScene.setSize(w,h)
  if(hasDepthTex&&!probeRT(rtScene))downgradeNoDepth()
  fboHealthy=probeRT(rtScene)
  const cloudScale=mobile?.54:.62
  const cw=max(4,round(w*cloudScale)),ch=max(4,round(h*cloudScale))
  rtCloud.setSize(cw,ch)
  const w1=max(4,(w/3)|0),h1=max(4,(h/3)|0)
  const w2=max(4,(w/6)|0),h2=max(4,(h/6)|0)
  rtBloomA.setSize(w1,h1)
  rtBloomB.setSize(w2,h2)
  rtBloomC.setSize(w1,h1)

  cloudUniforms.uInvCloudSize.value.set(1/cw,1/ch)
  cloudUniforms.uFullTexel.value.set(1/w,1/h)
  compMat.uniforms.uCloudSize.value.set(cw,ch)
  compMat.uniforms.uInvCloudSize.value.set(1/cw,1/ch)
  compMat.uniforms.uFullTexel.value.set(1/w,1/h)
 }
 resize()

 function render(scene,camera,{sunDir,moonDir,sunCol,dusk=0,night=0,speed=0,underwater=false,time=0,flash=0,hasClouds=true,enabled=true}={}){
  if(gl?.isContextLost?.())return
  renderer.getDrawingBufferSize(drawSize)
  if(!enabled||!fboHealthy||drawSize.x<4||drawSize.y<4){
   camera.layers.enable(0)
   camera.layers.enable(1)
   cloudUniforms.uUseDepth.value=0
   renderer.setRenderTarget(null)
   renderer.render(scene,camera)
   return
  }
  if(rtScene.width!==max(4,drawSize.x)||rtScene.height!==max(4,drawSize.y))resize()
  if(!fboHealthy){
   camera.layers.enable(0);camera.layers.enable(1)
   cloudUniforms.uUseDepth.value=0
   renderer.setRenderTarget(null)
   renderer.render(scene,camera)
   return
  }

  cloudUniforms.uCamNearFar.value.set(camera.near,camera.far)
  compMat.uniforms.uCamNearFar.value.set(camera.near,camera.far)

  const splitClouds=hasDepthTex
  const runCloudPass=splitClouds&&hasClouds&&!underwater
  cloudUniforms.uUseDepth.value=runCloudPass?1:0

  // 1. Render full-resolution HDR scene
  if(splitClouds)camera.layers.set(0)
  else{camera.layers.enable(0);camera.layers.enable(1)}
  renderer.setRenderTarget(rtScene)
  renderer.render(scene,camera)

  // 2. High-detail 0.68x depth-occluded volumetric cloud pass
  if(runCloudPass){
   renderer.getClearColor(prevClear)
   const prevAlpha=renderer.getClearAlpha()
   const prevAuto=renderer.autoClear
   camera.layers.set(1)
   renderer.setRenderTarget(rtCloud)
   renderer.setClearColor(0x000000,0)
   renderer.clear(true,false,false)
   renderer.autoClear=false
   renderer.render(scene,camera)
   renderer.autoClear=prevAuto
   renderer.setClearColor(prevClear,prevAlpha)
   camera.layers.set(0)
  }

  const cloudFlag=runCloudPass?1:0
  threshMat.uniforms.uHasClouds.value=cloudFlag
  compMat.uniforms.uHasClouds.value=cloudFlag

  // 3. HDR threshold & downsample -> rtBloomA
  quad.material=threshMat
  threshMat.uniforms.tInput.value=rtScene.texture
  threshMat.uniforms.uTexel.value.set(1/rtScene.width,1/rtScene.height)
  threshMat.uniforms.uThreshold.value=.90-.12*night-.08*dusk
  renderer.setRenderTarget(rtBloomA)
  renderer.render(postScene,orthoCam)

  // 4. Wide downsample -> rtBloomB
  quad.material=blurMat
  blurMat.uniforms.tInput.value=rtBloomA.texture
  blurMat.uniforms.uTexel.value.set(1.5/rtBloomA.width,1.5/rtBloomA.height)
  blurMat.uniforms.uCombine.value=0
  renderer.setRenderTarget(rtBloomB)
  renderer.render(postScene,orthoCam)

  // 5. Upsample & combine -> rtBloomC
  blurMat.uniforms.tInput.value=rtBloomB.texture
  blurMat.uniforms.tBase.value=rtBloomA.texture
  blurMat.uniforms.uTexel.value.set(1.25/rtBloomB.width,1.25/rtBloomB.height)
  blurMat.uniforms.uCombine.value=1
  renderer.setRenderTarget(rtBloomC)
  renderer.render(postScene,orthoCam)

  // 6. Compute Solar (day/dusk) or Lunar (night) screen position for atmospheric shafts
  let godRay=0
  const activeDir=night>.68&&moonDir?moonDir:sunDir
  if(activeDir&&!underwater){
   camera.getWorldDirection(camDir)
   const dotL=camDir.dot(activeDir)
   const facing=clamp((dotL-.18)/.82,0,1)
   const aboveHor=clamp((activeDir.y+.05)/.26,0,1)
   if(facing>.001&&aboveHor>.001){
    lightWorld.copy(camera.position).addScaledVector(activeDir,1000).project(camera)
    if(isFinite(lightWorld.x)&&isFinite(lightWorld.y)){
     compMat.uniforms.uSunUv.value.set(clamp(lightWorld.x*.5+.5,-1,2),clamp(lightWorld.y*.5+.5,-1,2))
     godRay=night>.68?facing*aboveHor*.28:facing*aboveHor*(.52+.65*dusk)*(1-night*.75)
    }
   }
  }

  // 7. Final composite + bilateral cloud blend + CAS crispness + ACES tonemapping
  quad.material=compMat
  compMat.uniforms.tScene.value=rtScene.texture
  compMat.uniforms.tDepth.value=depthTex||dummyDepth
  compMat.uniforms.uGodRay.value=godRay
  if(night>.68)compMat.uniforms.uSunCol.value.set(.74,.84,1.05)
  else if(sunCol)compMat.uniforms.uSunCol.value.set(sunCol.r,sunCol.g,sunCol.b)
  compMat.uniforms.uBloom.value=.25+.11*dusk+.12*night
  compMat.uniforms.uSpeed.value=clamp((speed-68)/42,0,1)
  compMat.uniforms.uUnderwater.value=underwater?1:0
  compMat.uniforms.uTime.value=time
  compMat.uniforms.uNight.value=night
  compMat.uniforms.uFlash.value=flash
  renderer.setRenderTarget(null)
  renderer.render(postScene,orthoCam)
 }

 function precompile(scene,camera){
  if(gl?.isContextLost?.())return
  const prevRT=renderer.getRenderTarget()
  try{
   if(fboHealthy){
    camera.layers.set(0)
    renderer.setRenderTarget(rtScene)
    renderer.compile(scene,camera)
    if(hasDepthTex){
     camera.layers.set(1)
     renderer.setRenderTarget(rtCloud)
     renderer.compile(scene,camera)
    }
    for(const [m,rt] of [[threshMat,rtBloomA],[blurMat,rtBloomB],[compMat,null]]){
     quad.material=m
     renderer.setRenderTarget(rt)
     renderer.compile(postScene,orthoCam)
    }
   }else{
    camera.layers.enable(0);camera.layers.enable(1)
    renderer.setRenderTarget(null)
    renderer.compile(scene,camera)
   }
  }catch{}
  camera.layers.set(0)
  renderer.setRenderTarget(prevRT)
 }

 return {resize,render,precompile,cloudUniforms,get hasDepthTex(){return hasDepthTex}}
}
