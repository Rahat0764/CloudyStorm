// GPU-accelerated Dynamic Weather FX (0.00ms per-particle CPU loop!):
// 1. 3,200 instanced 3D particles wrapped seamlessly around cameraPosition inside
//    the Vertex Shader: wind- & airspeed-slanted silver Rain Streaks OR 3D turbulent
//    swirling Alpine Snowflakes!
// 2. Volumetric Cloud Sheet-Lightning + 3D Forked Cloud-to-Ground Lightning Bolts
//    with realistic speed-of-sound delayed rolling Thunder triggers.
import * as T from 'three'
const V=T.Vector3,{sin,cos,PI,abs,max,min,hypot,sqrt,pow}=Math,tau=PI*2
const clamp=(x,a=0,b=1)=>max(a,min(b,x))

export const lightningUniform={value:0}
export const lightningPosUniform={value:new V(0,2600,-3000)}
export const overcastUniform={value:0}

export function createWeatherFX(scene,{onThunder}={}){
 // 1. Single-Draw-Call GPU-Wrapped 3D Rain & Snowfall Particle Field
 const COUNT=3200
 const base=new T.BufferGeometry()
 base.setAttribute('position',new T.Float32BufferAttribute([
  -.5,-.5,0,  .5,-.5,0,  .5,.5,0,
  -.5,-.5,0,  .5,.5,0,  -.5,.5,0,
 ],3))
 base.setAttribute('uv',new T.Float32BufferAttribute([
  0,0, 1,0, 1,1,
  0,0, 1,1, 0,1,
 ],2))

 const inst=new T.InstancedBufferGeometry()
 inst.attributes.position=base.attributes.position
 inst.attributes.uv=base.attributes.uv

 let seed=61543
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const seeds=new Float32Array(COUNT*4)
 for(let i=0;i<COUNT;i++){
  seeds[i*4]=rnd()
  seeds[i*4+1]=rnd()
  seeds[i*4+2]=rnd()
  seeds[i*4+3]=.65+rnd()*.75
 }
 inst.setAttribute('aSeed',new T.InstancedBufferAttribute(seeds,4))
 inst.instanceCount=COUNT

 const precipUniforms={
  uTime:{value:0},
  uCamPos:{value:new V()},
  uDrift:{value:new V(0,-28,0)}, // relative airflow + fall velocity
  uRain:{value:0},
  uSnow:{value:0},
  uLight:{value:1},
  uFlash:{value:0},
 }

 const precipMat=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,
  uniforms:precipUniforms,
  vertexShader:`
   attribute vec4 aSeed;
   uniform float uTime,uRain,uSnow;
   uniform vec3 uCamPos,uDrift;
   varying vec2 vUv;
   varying float vAlpha,vSnow;
   void main(){
    vUv=uv;
    // Smoothly morph particle kinematics between fast diagonal rain & swirling 3D snow
    float isSnow=step(uRain+.001,uSnow);
    vSnow=isSnow;
    vec3 box=mix(vec3(72.,48.,72.),vec3(62.,42.,62.),isSnow);

    float fallSpd=mix(27.,3.1,isSnow)*aSeed.w;
    vec3 vel=vec3(uDrift.x, -fallSpd+uDrift.y*.22, uDrift.z);
    vec3 worldOff=aSeed.xyz*box + vel*uTime;

    // 3D turbulent vortex swirl for snowflakes
    if(isSnow>.5){
     float ph=aSeed.w*31.+aSeed.x*17.;
     worldOff.x+=sin(uTime*1.65+ph)*1.65+cos(uTime*.85+aSeed.z*13.)*.9;
     worldOff.z+=cos(uTime*1.52+ph)*1.65+sin(uTime*.92+aSeed.y*11.)*.9;
     worldOff.y+=sin(uTime*2.1+ph)*.35;
    }

    // Wrap seamlessly around cameraPosition inside [-box/2, +box/2]
    vec3 rel=mod(worldOff-uCamPos+box*.5,box)-box*.5;
    vec3 wPos=uCamPos+rel;

    float dist=length(rel);
    float edgeFade=(1.-smoothstep(box.x*.34,box.x*.5,dist))*smoothstep(1.1,3.2,dist);
    vAlpha=edgeFade*clamp(uRain+uSnow,0.,1.);

    // Camera-facing billboard stretched along 3D relative motion vector for rain streaks
    vec3 toCam=normalize(uCamPos-wPos);
    vec3 motionDir=normalize(vel-vec3(0.,0.,1e-4));
    vec3 upAxis=isSnow>.5?vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]):normalize(motionDir);
    vec3 rightAxis=normalize(cross(toCam,upAxis)+vec3(1e-5,0.,0.));
    if(isSnow>.5)upAxis=normalize(cross(rightAxis,toCam));

    float w=mix(.024,.15+aSeed.w*.09,isSnow);
    float h=mix(1.15+aSeed.w*.75,.15+aSeed.w*.09,isSnow);
    vec3 finalPos=wPos+rightAxis*(position.x*w)+upAxis*(position.y*h);
    gl_Position=projectionMatrix*viewMatrix*vec4(finalPos,1.);
   }`,
  fragmentShader:`
   uniform float uLight,uFlash;
   varying vec2 vUv;
   varying float vAlpha,vSnow;
   void main(){
    if(vAlpha<.01)discard;
    float alpha;
    vec3 col;
    if(vSnow>.5){
     // Soft crystalline radial snowflake
     float d=length(vUv-.5)*2.;
     alpha=(1.-smoothstep(.15,1.,d))*vAlpha*.85;
     col=vec3(.94,.97,1.)*(.45+.75*uLight+uFlash*.9);
    }else{
     // Tapered glistening silver-blue rain streak
     float across=1.-abs(vUv.x-.5)*2.;
     float along=sin(vUv.y*3.14159);
     alpha=pow(max(0.,across),1.6)*along*vAlpha*.46;
     col=vec3(.74,.84,.96)*(.35+.75*uLight+uFlash*1.4);
    }
    if(alpha<.008)discard;
    gl_FragColor=vec4(col,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
 })
 const precipMesh=new T.Mesh(inst,precipMat)
 precipMesh.frustumCulled=false
 precipMesh.renderOrder=8
 scene.add(precipMesh)

 // 2. Procedural 3D Forked Cloud-to-Ground Lightning Bolt
 const MAX_SEG=96
 const boltPositions=new Float32Array(MAX_SEG*2*3)
 const boltGeo=new T.BufferGeometry()
 boltGeo.setAttribute('position',new T.BufferAttribute(boltPositions,3))
 const boltMat=new T.LineBasicMaterial({
  color:0xd8ecff,transparent:true,opacity:0,depthWrite:false,
 })
 const boltLine=new T.LineSegments(boltGeo,boltMat)
 boltLine.frustumCulled=false;boltLine.visible=false;boltLine.renderOrder=7
 scene.add(boltLine)

 function buildBolt(bx,bz,groundY){
  let ptr=0
  const addSeg=(x0,y0,z0,x1,y1,z1)=>{
   if(ptr>=MAX_SEG)return
   const o=ptr*6;ptr++
   boltPositions[o]=x0;boltPositions[o+1]=y0;boltPositions[o+2]=z0
   boltPositions[o+3]=x1;boltPositions[o+4]=y1;boltPositions[o+5]=z1
  }
  const topY=2380+rnd()*260
  const steps=26
  let cx=bx,cy=topY,cz=bz
  for(let i=1;i<=steps;i++){
   const t=i/steps
   const ny=topY+(groundY-topY)*t
   const nx=bx+(rnd()-.5)*190*sin(t*PI)+(rnd()-.5)*65
   const nz=bz+(rnd()-.5)*190*sin(t*PI)+(rnd()-.5)*65
   addSeg(cx,cy,cz,nx,ny,nz)
   // Forked side branches propagating outward from upper/mid bolt!
   if(i>3&&i<21&&rnd()<.34){
    let fx=nx,fy=ny,fz=nz
    const dirX=(rnd()-.5)*240,dirZ=(rnd()-.5)*240
    for(let k=0;k<6;k++){
     const nfx=fx+dirX*.22+(rnd()-.5)*45
     const nfy=fy-(topY-groundY)*.055
     const nfz=fz+dirZ*.22+(rnd()-.5)*45
     addSeg(fx,fy,fz,nfx,nfy,nfz)
     fx=nfx;fy=nfy;fz=nfz
    }
   }
   cx=nx;cy=ny;cz=nz
  }
  boltGeo.setDrawRange(0,ptr*2)
  boltGeo.attributes.position.needsUpdate=true
  lightningPosUniform.value.set(bx,topY*.7,bz)
 }

 let rainCur=0,snowCur=0,snowCover=0,wetness=0,overcast=0
 let nextStrike=2.4,strikeAge=99,strikePower=0

 function update({dt,clock,camPos,craftVel,windVec,weatherState,height,daylight,underwater}){
  // Freeze-line physics: high alpine altitude (>1850m) naturally turns rain into snow!
  const freezeMix=clamp((camPos.y-1750)/550,0,1)
  const rawRain=(weatherState.rain||0)*(1-freezeMix)
  const rawSnow=clamp((weatherState.snow||0)+(weatherState.rain||0)*freezeMix,0,1)
  const wantOvercast=weatherState.overcast||0

  const ease=1-Math.exp(-dt*1.2)
  rainCur+=(rawRain-rainCur)*ease
  snowCur+=(rawSnow-snowCur)*ease
  overcast+=(wantOvercast-overcast)*ease
  overcastUniform.value=overcast

  // Gradual realistic surface accumulation: roads wetten in rain, valley dusts white in snowfall!
  const wantWet=clamp(rainCur*1.15,0,1)
  const wantSnow=clamp((weatherState.snow||0)*1.05,0,1)
  wetness+=(wantWet-wetness)*(1-Math.exp(-dt*(wantWet>wetness?.45:.12)))
  snowCover+=(wantSnow-snowCover)*(1-Math.exp(-dt*(wantSnow>snowCover?.32:.10)))

  // Lightning & Thunder scheduler
  const thunderLvl=weatherState.thunder||0
  if(thunderLvl>.15){
   nextStrike-=dt*(.6+thunderLvl*.8)
   if(nextStrike<=0){
    nextStrike=2.6+rnd()*5.8/max(thunderLvl,.35)
    strikeAge=0
    strikePower=.75+rnd()*.55
    const ang=rnd()*tau,dist=1600+rnd()*4200
    const bx=camPos.x+cos(ang)*dist,bz=camPos.z+sin(ang)*dist
    buildBolt(bx,bz,max(0,height(bx,bz)))
    // Speed of sound delay (343 m/s) for realistic rolling thunder!
    const delay=clamp(dist/343,.22,2.4)
    onThunder?.(strikePower*clamp(3200/dist,.45,1.25),delay)
   }
  }
  let flash=0
  if(strikeAge<.42){
   strikeAge+=dt
   // Realistic double-stroke plasma re-strike flicker
   const p1=Math.exp(-pow((strikeAge-.035)/.028,2))
   const p2=.75*Math.exp(-pow((strikeAge-.145)/.042,2))
   const p3=.35*Math.exp(-pow((strikeAge-.24)/.06,2))
   flash=clamp((p1+p2+p3)*strikePower,0,1.6)
   boltLine.visible=flash>.08&&!underwater
   boltMat.opacity=clamp(flash*1.1,0,1)
   boltMat.color.setRGB(1.6+flash,1.8+flash,2.5+flash)
  }else{
   boltLine.visible=false
  }
  lightningUniform.value=flash

  // Update GPU Precipitation Uniforms
  const active=!underwater&&(rainCur>.015||snowCur>.015)
  precipMesh.visible=active
  if(active){
   precipUniforms.uTime.value=clock
   precipUniforms.uCamPos.value.copy(camPos)
   precipUniforms.uDrift.value.set(
    (windVec?.x||0)-(craftVel?.x||0)*.36,
    -(craftVel?.y||0)*.25,
    (windVec?.z||0)-(craftVel?.z||0)*.36,
   )
   precipUniforms.uRain.value=rainCur
   precipUniforms.uSnow.value=snowCur
   precipUniforms.uLight.value=clamp(.22+(daylight?.day||0)*.85,0,1.1)
   precipUniforms.uFlash.value=flash
  }

  return {rain:rainCur,snow:snowCur,wetness,snowCover,overcast,flash}
 }

 return {update}
}
