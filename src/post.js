// Custom HDR MSAA post-processing composer:
// 1. Multisampled linear HDR scene render target (HalfFloatType, 2x/4x MSAA)
// 2. Dual-stage 9-tap tent downsample/upsample HDR Bloom
// 3. Screen-space crepuscular Sun God-Rays, underwater caustic refraction,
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
 const canHalf=renderer.capabilities.isWebGL2&&(
  renderer.extensions.has('EXT_color_buffer_float')||
  renderer.extensions.has('EXT_color_buffer_half_float')
 )
 const type=canHalf?T.HalfFloatType:T.UnsignedByteType
 const samples=canHalf?(mobile?2:4):0

 const rtScene=new T.WebGLRenderTarget(1,1,{
  type,samples,depthBuffer:true,stencilBuffer:false,
  minFilter:T.LinearFilter,magFilter:T.LinearFilter,
 })
 const makeBloomRT=()=>new T.WebGLRenderTarget(1,1,{
  type,depthBuffer:false,stencilBuffer:false,
  minFilter:T.LinearFilter,magFilter:T.LinearFilter,
 })
 const rtBloomA=makeBloomRT(),rtBloomB=makeBloomRT(),rtBloomC=makeBloomRT()

 // Fullscreen triangle (faster than a 2-triangle quad, zero diagonal seam)
 const tri=new T.BufferGeometry()
 tri.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3))
 const orthoCam=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const postScene=new T.Scene()
 const quad=new T.Mesh(tri,null)
 quad.frustumCulled=false
 postScene.add(quad)

 // Pass 1: Soft-knee HDR threshold + 9-tap downsample
 const threshMat=new T.ShaderMaterial({
  toneMapped:false,depthTest:false,depthWrite:false,
  uniforms:{
   tInput:{value:null},
   uTexel:{value:new V2(1,1)},
   uThreshold:{value:.92},
   uKnee:{value:.45},
  },
  vertexShader:VERT,
  fragmentShader:`
   uniform sampler2D tInput;
   uniform vec2 uTexel;
   uniform float uThreshold,uKnee;
   varying vec2 vUv;
   vec3 prefilter(vec3 c){
    float br=max(c.r,max(c.g,c.b));
    float soft=clamp(br-uThreshold+uKnee,0.,2.*uKnee);
    soft=soft*soft/(4.*uKnee+1e-4);
    float w=max(soft,br-uThreshold)/max(br,1e-4);
    return min(c*max(w,0.),vec3(14.));
   }
   void main(){
    vec2 t=uTexel;
    vec3 acc=prefilter(texture2D(tInput,vUv).rgb)*.28;
    acc+=prefilter(texture2D(tInput,vUv+vec2(-t.x,-t.y)).rgb)*.18;
    acc+=prefilter(texture2D(tInput,vUv+vec2( t.x,-t.y)).rgb)*.18;
    acc+=prefilter(texture2D(tInput,vUv+vec2(-t.x, t.y)).rgb)*.18;
    acc+=prefilter(texture2D(tInput,vUv+vec2( t.x, t.y)).rgb)*.18;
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

 // Pass 4: Final HDR Composite -> God-Rays + Bloom + Underwater + Color Grade + ACES + sRGB
 const compMat=new T.ShaderMaterial({
  toneMapped:true,depthTest:false,depthWrite:false,
  uniforms:{
   tScene:{value:rtScene.texture},
   tBloom:{value:rtBloomC.texture},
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
   uniform sampler2D tScene,tBloom;
   uniform vec2 uSunUv;
   uniform vec3 uSunCol;
   uniform float uGodRay,uBloom,uSpeed,uUnderwater,uTime,uNight,uFlash;
   varying vec2 vUv;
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

 function resize(){
  renderer.getDrawingBufferSize(drawSize)
  const w=max(2,drawSize.x),h=max(2,drawSize.y)
  rtScene.setSize(w,h)
  const w1=max(2,(w/3)|0),h1=max(2,(h/3)|0)
  const w2=max(2,(w/6)|0),h2=max(2,(h/6)|0)
  rtBloomA.setSize(w1,h1)
  rtBloomB.setSize(w2,h2)
  rtBloomC.setSize(w1,h1)
 }
 resize()

 function render(scene,camera,{sunDir,sunCol,dusk=0,night=0,speed=0,underwater=false,time=0,flash=0,enabled=true}={}){
  if(!enabled){
   renderer.setRenderTarget(null)
   renderer.render(scene,camera)
   return
  }
  renderer.getDrawingBufferSize(drawSize)
  if(rtScene.width!==max(2,drawSize.x)||rtScene.height!==max(2,drawSize.y))resize()

  // 1. Render MSAA HDR scene
  renderer.setRenderTarget(rtScene)
  renderer.render(scene,camera)

  // 2. HDR threshold & downsample -> rtBloomA
  quad.material=threshMat
  threshMat.uniforms.tInput.value=rtScene.texture
  threshMat.uniforms.uTexel.value.set(1/rtScene.width,1/rtScene.height)
  threshMat.uniforms.uThreshold.value=.86-.14*night-.08*dusk
  renderer.setRenderTarget(rtBloomA)
  renderer.render(postScene,orthoCam)

  // 3. Wide downsample -> rtBloomB
  quad.material=blurMat
  blurMat.uniforms.tInput.value=rtBloomA.texture
  blurMat.uniforms.uTexel.value.set(1.5/rtBloomA.width,1.5/rtBloomA.height)
  blurMat.uniforms.uCombine.value=0
  renderer.setRenderTarget(rtBloomB)
  renderer.render(postScene,orthoCam)

  // 4. Upsample & combine -> rtBloomC
  blurMat.uniforms.tInput.value=rtBloomB.texture
  blurMat.uniforms.tBase.value=rtBloomA.texture
  blurMat.uniforms.uTexel.value.set(1.25/rtBloomB.width,1.25/rtBloomB.height)
  blurMat.uniforms.uCombine.value=1
  renderer.setRenderTarget(rtBloomC)
  renderer.render(postScene,orthoCam)

  // 5. Compute sun screen position & forward alignment for God-Rays
  let godRay=0
  if(sunDir&&!underwater){
   camera.getWorldDirection(camDir)
   const facing=clamp((camDir.dot(sunDir)-.15)/.85,0,1)
   const aboveHor=clamp((sunDir.y+.06)/.28,0,1)
   sunWorld.copy(camera.position).addScaledVector(sunDir,1000).project(camera)
   compMat.uniforms.uSunUv.value.set(sunWorld.x*.5+.5,sunWorld.y*.5+.5)
   godRay=facing*aboveHor*(.55+.65*dusk)*(1-night*.85)
  }

  // 6. Final composite + ACES tonemapping + sRGB output
  quad.material=compMat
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

 return {resize,render}
}
