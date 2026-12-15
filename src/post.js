// Custom HDR MSAA post-processing & depth-occluded half-res volumetric cloud composer:
// 1. Multisampled linear HDR scene render target (HalfFloatType + hardware DepthTexture
//    with automatic runtime FBO completeness probe for mobile EXT_multisampled_render_to_texture)
// 2. Half-resolution linear HDR volumetric cloud render pass (Layer 1, 4x fewer raymarch pixels,
//    8x-16x less blend bandwidth) with joint bilateral depth-aware edge-preserving upsampling
// 3. Dual-stage 9-tap tent downsample/upsample HDR Bloom (including cloud-occluded sun shafts)
// 4. Screen-space crepuscular Sun God-Rays, underwater caustic refraction,
//    high-speed radial rush, GTA5-style natural cinema grade & ACES tonemapping.
import * as T from 'three'
const V2=T.Vector2,V3=T.Vector3,{max,min}=Math
const clamp=(x,a=0,b=1)=>max(a,min(b,x))

const VERT=`
varying vec2 vUv;
void main(){
 vUv=position.xy*.5+.5;
 gl_Position=vec4(position.xy,0.,1.);
}`

export function createPost(renderer,{mobile=false}={}){
 const isWebGL2=renderer.capabilities.isWebGL2
 const canHalf=isWebGL2&&(
  renderer.extensions.has('EXT_color_buffer_float')||
  renderer.extensions.has('EXT_color_buffer_half_float')
 )
 const type=canHalf?T.HalfFloatType:T.UnsignedByteType
 const gl=renderer.getContext()

 function makeDepthTex(){
  const dt=new T.DepthTexture(2,2,T.UnsignedIntType)
  dt.format=T.DepthFormat
  dt.minFilter=T.NearestFilter
  dt.magFilter=T.NearestFilter
  return dt
 }

 function probeRT(rt){
  if(!gl)return true
  while(gl.getError()!==gl.NO_ERROR){}
  try{renderer.initRenderTarget(rt)}catch{return false}
  const err=gl.getError()
  const props=renderer.properties.get(rt)
  const fbo=props.__webglMultisampledFramebuffer||props.__webglFramebuffer
  if(!fbo)return false
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo)
  const ok=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE
  gl.bindFramebuffer(gl.FRAMEBUFFER,null)
  return err===gl.NO_ERROR&&ok
 }

 // Tier 1: Hardware MSAA + DepthTexture (works on EXT_multisampled_render_to_texture2 & desktop WebGL2)
 let hasDepthTex=isWebGL2,disableMsaaRtt=false
 let depthTex=hasDepthTex?makeDepthTex():null
 let rtScene=new T.WebGLRenderTarget(2,2,{
  type,
  samples:canHalf?(mobile?2:4):0,
  depthBuffer:true,
  stencilBuffer:false,
  depthTexture:depthTex,
  minFilter:T.LinearFilter,
  magFilter:T.LinearFilter,
 })

 if(hasDepthTex&&!probeRT(rtScene)){
  // Tier 2: Mobile driver v1 multisampled_render_to_texture rejected DEPTH_ATTACHMENT ->
  // use native-Retina 0-MSAA FBO on mobile (avoids off-chip DRAM MSAA blit!) or WebGL2 blit MSAA on desktop
  rtScene.dispose()
  depthTex=makeDepthTex()
  rtScene=new T.WebGLRenderTarget(2,2,{
   type,
   samples:canHalf&&!mobile?4:0,
   depthBuffer:true,
   stencilBuffer:false,
   depthTexture:depthTex,
   minFilter:T.LinearFilter,
   magFilter:T.LinearFilter,
  })
  disableMsaaRtt=true
  renderer.properties.get(rtScene).__useRenderToTexture=false
  if(!probeRT(rtScene)){
   // Tier 3: Ultimate fallback without DepthTexture (renders clouds inline in rtScene)
   disableMsaaRtt=false
   rtScene.dispose()
   hasDepthTex=false
   depthTex=null
   rtScene=new T.WebGLRenderTarget(2,2,{
    type,
    samples:canHalf?(mobile?2:4):0,
    depthBuffer:true,
    stencilBuffer:false,
    minFilter:T.LinearFilter,
    magFilter:T.LinearFilter,
   })
  }
 }

 // Dedicated half-resolution HDR target for Layer-1 volumetric 3D clouds (0.5w x 0.5h = 1/4 pixels!)
 const rtCloud=new T.WebGLRenderTarget(2,2,{
  type,
  samples:0,
  depthBuffer:false,
  stencilBuffer:false,
  minFilter:T.LinearFilter,
  magFilter:T.LinearFilter,
 })

 const makeBloomRT=()=>new T.WebGLRenderTarget(2,2,{
  type,depthBuffer:false,stencilBuffer:false,
  minFilter:T.LinearFilter,magFilter:T.LinearFilter,
 })
 const rtBloomA=makeBloomRT(),rtBloomB=makeBloomRT(),rtBloomC=makeBloomRT()

 // Shared live uniforms read directly by volumetric cloud shaders (src/main.js)
 const cloudUniforms={
  tSceneDepth:{value:depthTex},
  uInvCloudSize:{value:new V2(1,1)},
  uFullTexel:{value:new V2(1,1)},
  uCamNearFar:{value:new V2(.25,120000)},
  uUseDepth:{value:hasDepthTex?1:0},
 }

 // Fullscreen triangle (faster than a 2-triangle quad, zero diagonal seam)
 const tri=new T.BufferGeometry()
 tri.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3))
 const orthoCam=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const postScene=new T.Scene()
 const quad=new T.Mesh(tri,null)
 quad.frustumCulled=false
 postScene.add(quad)

 // Pass 1: Soft-knee HDR threshold + 9-tap downsample (includes cloud occlusion for crepuscular sun shafts!)
 const threshMat=new T.ShaderMaterial({
  toneMapped:false,depthTest:false,depthWrite:false,
  uniforms:{
   tInput:{value:null},
   tCloud:{value:rtCloud.texture},
   uHasClouds:{value:0},
   uTexel:{value:new V2(1,1)},
   uThreshold:{value:.92},
   uKnee:{value:.45},
  },
  vertexShader:VERT,
  fragmentShader:`
   uniform sampler2D tInput,tCloud;
   uniform vec2 uTexel;
   uniform float uThreshold,uKnee,uHasClouds;
   varying vec2 vUv;
   vec3 sampleCombined(vec2 uv){
    vec3 c=texture2D(tInput,uv).rgb;
    if(uHasClouds>.5){
     vec4 cl=texture2D(tCloud,uv);
     c=c*(1.-cl.a)+cl.rgb;
    }
    return c;
   }
   vec3 prefilter(vec3 c){
    float br=max(c.r,max(c.g,c.b));
    float soft=clamp(br-uThreshold+uKnee,0.,2.*uKnee);
    soft=soft*soft/(4.*uKnee+1e-4);
    float w=max(soft,br-uThreshold)/max(br,1e-4);
    return min(c*max(w,0.),vec3(14.));
   }
   void main(){
    vec2 t=uTexel;
    vec3 acc=prefilter(sampleCombined(vUv))*.28;
    acc+=prefilter(sampleCombined(vUv+vec2(-t.x,-t.y)))*.18;
    acc+=prefilter(sampleCombined(vUv+vec2( t.x,-t.y)))*.18;
    acc+=prefilter(sampleCombined(vUv+vec2(-t.x, t.y)))*.18;
    acc+=prefilter(sampleCombined(vUv+vec2( t.x, t.y)))*.18;
    gl_FragColor=vec4(acc,1.);
   }`,
 })

 // Pass 2 & 3: 9-tap tent blur (used for wide downsample and silky upsample blend)
 const blurMat=new T.ShaderMaterial({
  toneMapped:false,depthTest:false,depthWrite:false,
  uniforms:{
   tInput:{value:null},
   tBase:{value:null},
   uTexel:{value:new V2(1,1)},
   uCombine:{value:0},
  },
  vertexShader:VERT,
  fragmentShader:`
   uniform sampler2D tInput,tBase;
   uniform vec2 uTexel;
   uniform float uCombine;
   varying vec2 vUv;
   void main(){
    vec2 t=uTexel;
    vec3 s=texture2D(tInput,vUv).rgb*4.;
    s+=texture2D(tInput,vUv+vec2(-t.x,0.)).rgb*2.;
    s+=texture2D(tInput,vUv+vec2( t.x,0.)).rgb*2.;
    s+=texture2D(tInput,vUv+vec2(0.,-t.y)).rgb*2.;
    s+=texture2D(tInput,vUv+vec2(0., t.y)).rgb*2.;
    s+=texture2D(tInput,vUv+vec2(-t.x,-t.y)).rgb;
    s+=texture2D(tInput,vUv+vec2( t.x,-t.y)).rgb;
    s+=texture2D(tInput,vUv+vec2(-t.x, t.y)).rgb;
    s+=texture2D(tInput,vUv+vec2( t.x, t.y)).rgb;
    vec3 res=s/16.;
    if(uCombine>.5)res=texture2D(tBase,vUv).rgb*.58+res*.74;
    gl_FragColor=vec4(res,1.);
   }`,
 })

 // Pass 4: Final HDR Composite -> Joint Bilateral Cloud Upsample + God-Rays + Bloom + Grade + ACES
 const compMat=new T.ShaderMaterial({
  toneMapped:true,depthTest:false,depthWrite:false,
  uniforms:{
   tScene:{value:rtScene.texture},
   tCloud:{value:rtCloud.texture},
   tDepth:{value:depthTex},
   tBloom:{value:rtBloomC.texture},
   uCloudSize:{value:new V2(2,2)},
   uInvCloudSize:{value:new V2(.5,.5)},
   uFullTexel:{value:new V2(1,1)},
   uCamNearFar:{value:new V2(.25,120000)},
   uHasClouds:{value:0},
   uSunUv:{value:new V2(.5,.5)},
   uSunCol:{value:new V3(1,.95,.85)},
   uGodRay:{value:0},
   uBloom:{value:.30},
   uSpeed:{value:0},
   uUnderwater:{value:0},
   uTime:{value:0},
   uNight:{value:0},
   uFlash:{value:0},
  },
  vertexShader:VERT,
  fragmentShader:`
   uniform sampler2D tScene,tCloud,tDepth,tBloom;
   uniform vec2 uCloudSize,uInvCloudSize,uFullTexel,uCamNearFar,uSunUv;
   uniform vec3 uSunCol;
   uniform float uHasClouds,uGodRay,uBloom,uSpeed,uUnderwater,uTime,uNight,uFlash;
   varying vec2 vUv;

   float linearViewZ(float d){
    float zNdc=d*2.-1.;
    return (2.*uCamNearFar.x*uCamNearFar.y)/((uCamNearFar.y+uCamNearFar.x)-zNdc*(uCamNearFar.y-uCamNearFar.x));
   }

   // Edge-preserving Joint Bilateral Upsampler: 1-tap hardware bilinear on open sky,
   // 4-tap depth-weighted filter along wing/tree/mountain silhouettes (zero half-res halo!)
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

    if(min(dCenter,min(min(d00,d10),min(d01,d11)))>.99995){
     return texture2D(tCloud,uv);
    }

    float zC=linearViewZ(dCenter);
    float invTol=1./(zC*.06+1.5);
    vec2 hd=uFullTexel*.5;
    float m00=max(max(d00,texture2D(tDepth,o00+hd).r),texture2D(tDepth,o00-hd).r);
    float m10=max(max(d10,texture2D(tDepth,o10+hd).r),texture2D(tDepth,o10-hd).r);
    float m01=max(max(d01,texture2D(tDepth,o01+hd).r),texture2D(tDepth,o01-hd).r);
    float m11=max(max(d11,texture2D(tDepth,o11+hd).r),texture2D(tDepth,o11-hd).r);

    float w00=(1.-f.x)*(1.-f.y)*exp(-abs(zC-linearViewZ(m00))*invTol);
    float w10=f.x*(1.-f.y)*exp(-abs(zC-linearViewZ(m10))*invTol);
    float w01=(1.-f.x)*f.y*exp(-abs(zC-linearViewZ(m01))*invTol);
    float w11=f.x*f.y*exp(-abs(zC-linearViewZ(m11))*invTol);
    float wSum=w00+w10+w01+w11;
    if(wSum<1e-4)return vec4(0.);
    return (
     texture2D(tCloud,o00)*w00+
     texture2D(tCloud,o10)*w10+
     texture2D(tCloud,o01)*w01+
     texture2D(tCloud,o11)*w11
    )/wSum;
   }

   void main(){
    vec2 uv=vUv;
    vec2 centered=uv-.5;
    float r2=dot(centered,centered);

    // Subtle underwater wave refraction
    if(uUnderwater>.01){
     uv+=uUnderwater*vec2(
      sin(uv.y*22.+uTime*2.6)*.0045+sin(uv.x*15.-uTime*1.8)*.0025,
      cos(uv.x*19.+uTime*2.2)*.0040
     );
     uv=clamp(uv,.002,.998);
    }

    // Subtle radial edge chromatic micro-dispersion during high-speed boost/dives
    float ca=uSpeed*.0032*r2;
    vec3 col;
    if(ca>.00005){
     vec2 dir=centered;
     col.r=texture2D(tScene,clamp(uv+dir*ca,.001,.999)).r;
     col.g=texture2D(tScene,uv).g;
     col.b=texture2D(tScene,clamp(uv-dir*ca,.001,.999)).b;
    }else{
     col=texture2D(tScene,uv).rgb;
    }

    // Composite premultiplied HDR half-res volumetric clouds with full-res depth edge preservation
    if(uHasClouds>.5){
     vec4 cl=sampleCloud(uv);
     col=col*(1.-cl.a)+cl.rgb;
    }

    // Add silky dual-radius HDR bloom (+ electric storm flash brilliance)
    vec3 bloom=texture2D(tBloom,uv).rgb;
    col+=bloom*(uBloom+uFlash*.16);
    if(uFlash>.01)col+=vec3(.58,.72,1.05)*uFlash*.085;

    // Screen-space crepuscular sun shafts (10-tap radial march across bloom buffer)
    if(uGodRay>.004){
     vec2 delta=(uSunUv-uv)*.078;
     vec2 suv=uv;
     float decay=1.;
     vec3 rays=vec3(0.);
     for(int i=0;i<10;i++){
      suv+=delta;
      vec2 inBounds=step(vec2(0.),suv)*step(suv,vec2(1.));
      rays+=texture2D(tBloom,clamp(suv,.002,.998)).rgb*decay*(inBounds.x*inBounds.y);
      decay*=.87;
     }
     float sunDist=length(uv-uSunUv);
     col+=rays*uSunCol*(uGodRay*.062*exp(-sunDist*1.35));
    }

    // Underwater caustic light shafts & teal absorption
    if(uUnderwater>.01){
     float caustic=sin((uv.x*14.+uv.y*6.)+uTime*2.1)*sin((uv.x*9.-uv.y*11.)-uTime*1.7);
     caustic=smoothstep(.25,.95,caustic*.5+.5)*(1.-uv.y*.65);
     col=mix(col,col*vec3(.55,.88,.98)+vec3(.04,.18,.24)*caustic*(1.-uNight*.8),uUnderwater*.75);
    }

    // Natural GTA5-style linear cinema colour grade (gentle shadow crispness + vibrance)
    float luma=dot(col,vec3(.2126,.7152,.0722));
    float sat=1.08+.04*(1.-clamp(luma*.4,0.,1.));
    col=max(vec3(0.),mix(vec3(luma),col,sat));

    // Subtle optical vignette (slightly deeper at boost speed)
    float vig=1.-r2*(.22+uSpeed*.16);
    col*=clamp(vig,.65,1.);

    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Anti-banding filmic dither for silky sky gradients
    float dither=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
    gl_FragColor.rgb+=dither/255.;
   }`,
 })

 const drawSize=new V2()
 const sunWorld=new V3(),camDir=new V3()
 const prevClear=new T.Color()

 function resize(){
  renderer.getDrawingBufferSize(drawSize)
  const w=max(2,drawSize.x),h=max(2,drawSize.y)
  rtScene.setSize(w,h)
  if(disableMsaaRtt)renderer.properties.get(rtScene).__useRenderToTexture=false
  const cw=max(2,(w*.5)|0),ch=max(2,(h*.5)|0)
  rtCloud.setSize(cw,ch)
  const w1=max(2,(w/3)|0),h1=max(2,(h/3)|0)
  const w2=max(2,(w/6)|0),h2=max(2,(h/6)|0)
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

 function render(scene,camera,{sunDir,sunCol,dusk=0,night=0,speed=0,underwater=false,time=0,flash=0,hasClouds=true,enabled=true}={}){
  if(!enabled){
   camera.layers.enable(0)
   camera.layers.enable(1)
   cloudUniforms.uUseDepth.value=0
   renderer.setRenderTarget(null)
   renderer.render(scene,camera)
   return
  }
  renderer.getDrawingBufferSize(drawSize)
  if(rtScene.width!==max(2,drawSize.x)||rtScene.height!==max(2,drawSize.y))resize()

  cloudUniforms.uCamNearFar.value.set(camera.near,camera.far)
  compMat.uniforms.uCamNearFar.value.set(camera.near,camera.far)

  const splitClouds=hasDepthTex
  const runCloudPass=splitClouds&&hasClouds&&!underwater
  cloudUniforms.uUseDepth.value=runCloudPass?1:0

  // 1. Render MSAA HDR scene (Layer 0 only when half-res cloud pass is active)
  if(splitClouds)camera.layers.set(0)
  else{camera.layers.enable(0);camera.layers.enable(1)}
  renderer.setRenderTarget(rtScene)
  renderer.render(scene,camera)

  // 2. Half-resolution depth-occluded volumetric cloud pass (Layer 1 -> rtCloud)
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
  threshMat.uniforms.uThreshold.value=.86-.14*night-.08*dusk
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

  // 6. Compute sun screen position & forward alignment for God-Rays
  let godRay=0
  if(sunDir&&!underwater){
   camera.getWorldDirection(camDir)
   const facing=clamp((camDir.dot(sunDir)-.15)/.85,0,1)
   const aboveHor=clamp((sunDir.y+.06)/.28,0,1)
   sunWorld.copy(camera.position).addScaledVector(sunDir,1000).project(camera)
   compMat.uniforms.uSunUv.value.set(sunWorld.x*.5+.5,sunWorld.y*.5+.5)
   godRay=facing*aboveHor*(.55+.65*dusk)*(1-night*.85)
  }

  // 7. Final composite + bilateral cloud blend + ACES tonemapping + sRGB output
  quad.material=compMat
  compMat.uniforms.tScene.value=rtScene.texture
  compMat.uniforms.tDepth.value=depthTex
  compMat.uniforms.uGodRay.value=godRay
  if(sunCol)compMat.uniforms.uSunCol.value.set(sunCol.r,sunCol.g,sunCol.b)
  compMat.uniforms.uBloom.value=.28+.12*dusk+.14*night
  compMat.uniforms.uSpeed.value=clamp((speed-68)/42,0,1)
  compMat.uniforms.uUnderwater.value=underwater?1:0
  compMat.uniforms.uTime.value=time
  compMat.uniforms.uNight.value=night
  compMat.uniforms.uFlash.value=flash
  renderer.setRenderTarget(null)
  renderer.render(postScene,orthoCam)
 }

 return {resize,render,cloudUniforms,hasDepthTex}
}
