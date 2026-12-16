import * as T from 'three'
import {createFlight,createAtmosphere} from './physics.js'
import {TIMES,skyUniforms,setHour} from './daycycle.js'
import {canopy,canopyFar,pine,pineFar,poplar,poplarFar,trunk,createLeafMaterial,createBarkMaterial,swayShadow,windUniform,surfaceWeatherUniform,createMeadow,windmill,createSmoke,createSkyLife,createUnderwaterWorld} from './scenery.js'
import {buildAircraft} from './aircraft.js'
import {createPost} from './post.js'
import {createWorld} from './world.js'
import {createAudio} from './audio.js'
import {createHud} from './hud.js'
import {createWeatherFX,lightningUniform,lightningPosUniform,overcastUniform} from './weatherfx.js'
import {loadCached,saveCached,nextFrame,initServiceWorkerSync,registerOfflineCache,saveStandaloneCopy} from './cache.js'
import {createWorkerPool} from './worker.js'

const $=id=>document.getElementById(id),V=T.Vector3,{sin,cos,PI,abs,max,min,sqrt,exp,floor,hypot,atan2}=Math
const clamp=(x,a=0,b=1)=>max(a,min(b,x)),tau=2*PI
let seed=48576
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const mobile=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0

// 5-tap Jimenez Interleaved-Gradient-Noise Rotated Poisson Soft PCF shadows
T.ShaderChunk.shadowmap_pars_fragment=T.ShaderChunk.shadowmap_pars_fragment.replace(
 /#elif defined\(\s*SHADOWMAP_TYPE_PCF_SOFT\s*\)[\s\S]*?#elif defined\(\s*SHADOWMAP_TYPE_VSM\s*\)/,
 `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
  vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
  float ign = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  float cs = cos( ign ), sn = sin( ign );
  mat2 rot = mat2( cs, sn, -sn, cs );
  vec2 sr = texelSize * 1.12;
  shadow = (
   texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +
   texture2DCompare( shadowMap, shadowCoord.xy + rot * vec2( -0.942, -0.399 ) * sr, shadowCoord.z ) +
   texture2DCompare( shadowMap, shadowCoord.xy + rot * vec2(  0.946, -0.768 ) * sr, shadowCoord.z ) +
   texture2DCompare( shadowMap, shadowCoord.xy + rot * vec2( -0.094,  0.929 ) * sr, shadowCoord.z ) +
   texture2DCompare( shadowMap, shadowCoord.xy + rot * vec2(  0.345,  0.294 ) * sr, shadowCoord.z )
  ) * 0.2;
 #elif defined( SHADOWMAP_TYPE_VSM )`
)

// Camera far=60000 (< 65504 IEEE fp16 limit so mobile shaders never overflow to Infinity/NaN!)
const r=new T.WebGLRenderer({antialias:false,alpha:false,stencil:false,depth:true,powerPreference:'high-performance'})
const scene=new T.Scene(),cam=new T.PerspectiveCamera(60,1,.3,60000)
r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.12
document.body.prepend(r.domElement)
const post=createPost(r,{mobile})

let virtualFull=false,rotated=false,hud=null,wantFs=mobile
// Quality presets: 0 = High (Crisp Retina Default), 1 = Ultra (Max Native DPR), 2 = Eco
let quality=0,scale=1,baseFov=56,lastVpW=0,lastVpH=0
function getFsEl(){return document.fullscreenElement||document.webkitFullscreenElement||null}
function measureViewport(){
 const fs=!!getFsEl()
 const docEl=document.documentElement
 const vv=window.visualViewport
 // In fullscreen, take max across inner*/client*/visualViewport so transitional Android status-bar animation frames never shrink the canvas!
 const rawW=fs
  ?max(innerWidth||0,docEl?.clientWidth||0,Math.round(vv?.width||0))
  :Math.round(vv?.width||innerWidth||docEl?.clientWidth||1)
 const rawH=fs
  ?max(innerHeight||0,docEl?.clientHeight||0,Math.round(vv?.height||0))
  :Math.round(vv?.height||innerHeight||docEl?.clientHeight||1)
 return [max(1,rawW),max(1,rawH),fs]
}
function syncFsUi(){
 const fs=!!getFsEl()||virtualFull
 document.body.classList.toggle('is-fs',fs)
 const fm=$('fsMenu')
 if(fm){fm.textContent=fs?'Fullscreen: On':'Fullscreen';fm.classList.toggle('on',fs)}
}
function resize(){
 window.scrollTo?.(0,0)
 const [rawW,rawH,fs]=measureViewport()
 lastVpW=rawW;lastVpH=rawH
 syncFsUi()
 rotated=mobile&&(fs||virtualFull)&&rawH>rawW
 document.body.classList.toggle('turn',rotated)
 const wCss=max(1,rotated?rawH:rawW),hCss=max(1,rotated?rawW:rawH)
 const a=wCss/hCss
 cam.aspect=a;cam.fov=baseFov=a<1?72:56;cam.updateProjectionMatrix()
 const dpr=devicePixelRatio||1
 const maxDpr=quality===1?min(dpr,3):quality===2?min(dpr,1.5):min(dpr,mobile?2.4:2.25)
 const budget=[mobile?2950000:5400000,mobile?4800000:8600000,950000][quality]
 r.setPixelRatio(max(.75,min(maxDpr,sqrt(budget*scale/max(1,wCss*hCss)))))
 r.setSize(wCss,hCss,false)
 r.domElement.style.width=wCss+'px'
 r.domElement.style.height=hCss+'px'
 post.resize()
 hud?.resize()
}
function settleResize(){
 resize()
 requestAnimationFrame(resize)
 for(const ms of [120,320,650])setTimeout(resize,ms)
}
onresize=settleResize
window.addEventListener('orientationchange',settleResize)
screen.orientation?.addEventListener?.('change',settleResize)
window.visualViewport?.addEventListener?.('resize',resize)
resize()

const QUAL_NAMES=['High','Ultra','Eco']
const cycleQuality=()=>{
 quality=(quality+1)%3;scale=1
 $('quality').textContent=QUAL_NAMES[quality]
 resize()
 message('Resolution  ·  '+QUAL_NAMES[quality]+' Quality',1.8)
}
$('quality').onclick=cycleQuality

// Graceful WebGL context loss & restoration recovery (prevents permanent blank screen after OS GPU reset)
r.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault()},false)
r.domElement.addEventListener('webglcontextrestored',()=>{resize();refreshEnvMap(hour,true)},false)

const N=512,data=Uint8Array.from({length:N*N},()=>rand()*256)
const texture=new T.DataTexture(data,N,N,T.RedFormat)
texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipMapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true
function n(x,y){
 let a=floor(x),b=floor(y),u=x-a,v=y-b;u=u*u*(3-2*u);v=v*v*(3-2*v)
 let i=a&511,j=(a+1)&511,k=(b&511)*512,l=((b+1)&511)*512
 return ((data[k+i]*(1-u)+data[k+j]*u)*(1-v)+(data[l+i]*(1-u)+data[l+j]*u)*v)/255
}

// Terrain-baked 512x512 exact Water Depth, Shoreline & River Current Texture (populated during boot in <0.5ms)
const WD_N=512
const waterDepthBytes=new Uint8Array(WD_N*WD_N*4)
for(let i=0;i<WD_N*WD_N;i++){waterDepthBytes[i*4]=120;waterDepthBytes[i*4+1]=120}
const waterDepthTex=new T.DataTexture(waterDepthBytes,WD_N,WD_N,T.RGBAFormat)
waterDepthTex.wrapS=waterDepthTex.wrapT=T.RepeatWrapping
waterDepthTex.magFilter=waterDepthTex.minFilter=T.LinearFilter
waterDepthTex.needsUpdate=true

const timeUniform={value:0}
const shared=`
precision highp float;
uniform sampler2D tex;uniform float seconds,dusk,night,overcast,lightning;
uniform vec3 sunDir,moonDir,moonSunDir,zen,hor,sunCol,lightningPos;
varying vec3 p;
float spow(float x,float y){return pow(max(x,1e-5),y);}
vec3 spow3(vec3 c,float y){return vec3(spow(c.r,y),spow(c.g,y),spow(c.b,y));}
float noise2(vec2 q){return texture2D(tex,(q+.5)/512.).r;}
float fb(vec2 q){return noise2(q)*.51+noise2(q*2.13)*.27+noise2(q*4.31)*.14+noise2(q*9.21)*.08;}
`
function shader(body,extraUniforms={}){
 return new T.ShaderMaterial({
  uniforms:{seconds:timeUniform,overcast:overcastUniform,lightning:lightningUniform,lightningPos:lightningPosUniform,...skyUniforms,tex:{value:texture},...extraUniforms},
  vertexShader:`precision highp float;varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
  fragmentShader:shared+body,
 })
}

// Physically-based Sky Dome with Realistic Photosphere Sun (limb darkening, granulation, corona,
// starburst streamers) & Realistic 3D Cratered Moon (maria basins, rayed craters, spherical regolith phase & Earthshine!)
const skyMat=shader(`
void main(){
 vec3 d=normalize(p-cameraPosition+vec3(1e-5));
 float h=d.y,ah=max(1e-5,h);
 float alt=clamp(cameraPosition.y/5800.,0.,1.);
 // Rayleigh sky dome + high-altitude stratosphere darkening above the clouds
 vec3 c=mix(hor,zen,1.-exp(-4.0*spow(ah,.88)));
 c=mix(c,zen*.38,smoothstep(.12,.90,ah)*alt);
 c=mix(c,hor*.88,smoothstep(.02,-.26,h));

 // Realistic Solar Photosphere Disc, Limb Darkening, Corona & Mie Scattering
 float s=max(0.,dot(sunDir,d));
 float sunUp=smoothstep(-.10,.03,sunDir.y);
 float lowSun=1.-clamp(sunDir.y*3.2,0.,1.);
 c+=sunCol*(.16*spow(s,4.)+.38*spow(s,28.)+1.05*spow(s,220.))*sunUp*(1.-overcast*.72);

 vec3 sunRef=abs(sunDir.y)>.94?vec3(1.,0.,0.):vec3(0.,1.,0.);
 vec3 sr=normalize(cross(sunRef,sunDir));
 vec3 su=cross(sunDir,sr);
 vec2 sunPlane=vec2(dot(d-sunDir,sr),dot(d-sunDir,su));
 float sunRad=length(sunPlane)/.0245;
 if(sunRad<5.5&&sunUp>.005){
  float ang=atan(sunPlane.y,sunPlane.x+1e-6);
  float rays=.82+.18*sin(ang*12.+seconds*.15)*cos(ang*7.-seconds*.1);
  float corona=exp(-sunRad*1.65)*rays*.75+exp(-sunRad*4.2)*1.35;
  vec3 coronaCol=mix(vec3(1.15,.98,.78),vec3(1.25,.52,.22),lowSun*.85);
  c+=coronaCol*corona*sunUp*(1.-overcast*.82);
  if(sunRad<1.){
   float mu=sqrt(max(0.,1.-sunRad*sunRad));
   // Physical Eddington limb darkening + convective solar granulation + fiery limb shift at sunset
   float gran=.94+.09*fb(sunPlane*420.+vec2(seconds*.03,-seconds*.02));
   float limb=mix(.30,.38,1.-lowSun)+.64*spow(mu,.58+lowSun*.35);
   vec3 centerCol=mix(vec3(3.8,3.55,3.1),vec3(3.2,1.65,.62),lowSun*.82);
   vec3 edgeCol=mix(vec3(2.9,2.15,1.25),vec3(2.4,.58,.16),lowSun*.92);
   vec3 photosphere=mix(edgeCol,centerCol,mu)*limb*gran;
   float discMask=(1.-smoothstep(.94,1.,sunRad))*smoothstep(-.04,.02,h+.02)*(1.-overcast*.86);
   c=mix(c,photosphere,discMask*sunUp);
  }
 }
 float duskBelt=exp(-abs(h)*11.)*(.35+.65*s*s);
 c+=dusk*vec3(1.06,.45,.16)*.44*duskBelt*(1.-overcast*.65);

 // High-altitude wispy ice-crystal cirrus streaks
 if(h>.025){
  vec2 cuv=d.xz/(ah+.14)*1.65+vec2(seconds*.0008,-seconds*.0003);
  float cir=fb(cuv*vec2(1.4,3.8)+fb(cuv*2.3)*.65);
  float wisp=smoothstep(.56,.82,cir)*smoothstep(.025,.24,h)*exp(-ah*1.8);
  vec3 cirCol=mix(mix(vec3(.96,.98,1.),sunCol*1.12,.45+dusk*.4),hor*1.2,night*.85);
  c=mix(c,cirCol,wisp*.36*(1.-alt*.45));
 }

 // Distant horizon alpine cumulus ring
 vec2 ring=normalize(d.xz+vec2(1e-5));
 vec2 cq=ring*3.1+vec2(seconds*.0012,h*5.5);
 float body=fb(cq*1.7)*.62+fb(cq*5.3+h*9.)*.26+fb(cq*17.)*.12;
 float tower=.07+.23*smoothstep(.41,.72,fb(ring*1.7+9.));
 float puff=smoothstep(.0,.045,body-.36-h/tower*.34)*smoothstep(-.01,.035,h);
 float shade=smoothstep(.32,.70,fb(cq*3.4-vec2(.0,.22))+h*.9);
 float mDotSky=max(0.,dot(d,moonDir));
 vec3 cloudCol=mix(hor*.84+zen*.12,mix(vec3(1.04),sunCol,.48)*1.06,shade);
 cloudCol+=sunCol*spow(s,7.)*.28*sunUp*(1.-shade*.5);
 vec3 nightHorCloud=hor*1.28+vec3(.42,.52,.72)*(shade*.38+spow(mDotSky,5.)*.46);
 cloudCol=mix(cloudCol,nightHorCloud,night*.86);
 float horCloudMask=puff*.90*(1.-smoothstep(.15,.55,alt));

 // Twinkling magnitude-varied starfield & Milky Way band (also gleams subtly at high altitude!)
 float starVis=max(night,alt*.42)*smoothstep(.03,.30,ah)*(1.-horCloudMask)*(1.-overcast*.85);
 if(starVis>.01){
  vec2 sg=floor(d.xz/max(.12,ah+.24)*195.)+floor(d.y*195.)*7.3;
  float sh=noise2(sg);
  float star=smoothstep(.9965,.9996,sh);
  float tw=.72+.28*sin(seconds*2.8+sh*97.);
  float milky=exp(-spow(abs(d.x*.65+d.z*.35-d.y*.48+.12),2.)*18.)*fb(d.xz*4.5+d.y*3.);
  vec3 starTint=mix(vec3(.82,.90,1.),vec3(1.,.92,.80),fract(sh*31.7));
  c+=starTint*star*tw*1.55*starVis;
  c+=vec3(.22,.31,.52)*milky*.17*night*starVis;
 }

 // Radiant White Jochna 3D Moon: Crisp White Highlands, Silver-Grey Maria Basins, Rayed Tycho Crater & Luminous Corona!
 vec3 mRef=abs(moonDir.y)>.94?vec3(1.,0.,0.):vec3(0.,1.,0.);
 vec3 mr=normalize(cross(mRef,moonDir));
 vec3 mu=cross(moonDir,mr);
 vec2 mPlane=vec2(dot(d-moonDir,mr),dot(d-moonDir,mu));
 float mRad=length(mPlane)/.042;
 float moonVis=smoothstep(-.04,.05,moonDir.y)*(1.-overcast*.76);
 // Wide atmospheric Jochna moonlight scatter + pearl-white inner lunar corona & subtle 22-deg ice halo
 c+=vec3(.22,.33,.56)*(spow(mDotSky,3.5)*.34+spow(mDotSky,14.)*.44)*night*moonVis;
 c+=vec3(.86,.93,1.12)*(exp(-max(0.,mRad-.92)*3.8)*.72+exp(-mRad*1.12)*.34+exp(-abs(mRad-5.6)*1.5)*.05)*(.22+.96*night)*moonVis;
 // Keep horizon cumulus parted cleanly around the radiant Moon disc
 horCloudMask*=1.-smoothstep(2.5,.95,mRad)*moonVis;
 if(mRad<1.&&moonVis>.01){
  vec2 muv=mPlane/.042;
  float mz=sqrt(max(0.,1.-dot(muv,muv)));

  // Dark silver-grey Lunar Maria (Mare Imbrium, Serenitatis, Tranquillitatis, Procellarum) vs Alabaster-White Highlands
  vec2 warpUv=muv*2.1+vec2(fb(muv*3.4+4.2)*.38,fb(muv*3.4+11.7)*.38);
  float mariaNoise=fb(warpUv*1.8+vec2(.4,-.3));
  float mariaBasins=smoothstep(.43,.63,mariaNoise)*smoothstep(-.78,.58,muv.y+.24*muv.x);
  float highlands=fb(muv*7.5+19.3)*.5+fb(muv*19.5+3.1)*.5;

  // Bright rayed southern Tycho crater + multi-tier cellular impact craters
  vec2 tychoVec=muv-vec2(-.14,-.44);
  float tychoD=length(tychoVec);
  float tychoAng=atan(tychoVec.y,tychoVec.x+1e-6);
  float ejectaRays=exp(-tychoD*3.0)*smoothstep(.48,.86,noise2(vec2(tychoAng*9.5,tychoD*2.5)))*smoothstep(.035,.10,tychoD);
  float tychoRim=exp(-spow(abs(tychoD-.065)/.018,2.))*.48-exp(-spow(tychoD/.052,2.))*.26;

  // Fine impact crater micro-relief across lunar surface
  float cGrid1=noise2(muv*26.+7.1),cGrid2=noise2(muv*58.+13.4);
  float craterRelief=tychoRim+(smoothstep(.66,.86,cGrid1)-.5)*.24+(smoothstep(.70,.90,cGrid2)-.5)*.14;
  float eps=.024;
  float crX=noise2((muv+vec2(eps,0.))*26.+7.1)-cGrid1;
  float crY=noise2((muv+vec2(0.,eps))*26.+7.1)-cGrid1;

  vec3 mNorm=normalize((muv.x-crX*1.55)*mr+(muv.y-crY*1.55)*mu+mz*moonDir);
  float ndl=dot(mNorm,moonSunDir);
  // Nearly-full (~96%) radiant Purnima/Jochna phase with 3D spherical limb & crater micro-shading
  float lit=smoothstep(-.14,.08,ndl)*(.54+.52*spow(max(ndl,0.),.46))*(.88+.16*mz);
  // Calibrated HDR white + silver-grey albedo so ACES tonemapping preserves crisp crater & maria contrast on a glowing white Moon!
  vec3 highlandWhite=vec3(1.54,1.58,1.66);
  vec3 mariaSilver=vec3(.96,1.03,1.16);
  vec3 regolith=mix(highlandWhite,mariaSilver,mariaBasins*.84);
  regolith*=.90+.18*highlands+craterRelief*.26+ejectaRays*.28;
  vec3 earthshine=vec3(.34,.44,.64)*(.12+.10*night)*(1.-smoothstep(-.10,.12,ndl));
  vec3 lunarCol=regolith*lit*(.52+1.05*night)+earthshine;
  float limbEdge=(1.-smoothstep(.955,1.,mRad))*moonVis;
  c=mix(c,max(c*.22,lunarCol),limbEdge*(.36+.64*night));
 }

 // Blend horizon cumulus
 c=mix(c,cloudCol,horCloudMask);

 // Dynamic rain/storm overcast mood & electric sheet-lightning sky illumination
 vec3 stormSky=mix(vec3(.28,.34,.43),vec3(.07,.10,.16),night);
 c=mix(c,stormSky,overcast*.62*(1.-alt*.75));
 if(lightning>.01){
  vec3 lDir=normalize(lightningPos-cameraPosition+vec3(1e-5));
  float lGlow=spow(max(0.,dot(d,lDir)),4.)*.85+.18;
  c+=vec3(.65,.80,1.25)*lightning*lGlow*(1.-alt*.4);
 }
 gl_FragColor=vec4(spow3(min(max(c,vec3(0.)),vec3(18.)),2.2),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`)
skyMat.side=T.BackSide;skyMat.depthWrite=false
const sky=new T.Mesh(new T.SphereGeometry(48000,48,28),skyMat);sky.renderOrder=1;scene.add(sky)

// NaN-safe dynamic PMREM environment cubemap
const pmrem=new T.PMREMGenerator(r)
pmrem.compileEquirectangularShader()
const envScene=new T.Scene()
const envSkyMat=new T.ShaderMaterial({
 side:T.BackSide,depthWrite:false,
 uniforms:{...skyUniforms},
 vertexShader:`precision highp float;varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`
  precision highp float;
  uniform float dusk,night;uniform vec3 sunDir,moonDir,zen,hor,sunCol;varying vec3 vDir;
  float spow(float x,float y){return pow(max(x,1e-5),y);}
  void main(){
   vec3 d=normalize(vDir+vec3(1e-5));
   float h=d.y;
   vec3 skyC=mix(hor,zen,1.-exp(-3.8*max(0.,h)));
   float s=max(0.,dot(sunDir,d));
   float up=smoothstep(-.12,.04,sunDir.y);
   skyC+=sunCol*(.22*spow(s,5.)+.85*spow(s,42.))*up;
   // Silvery-white Jochna Moon specular lobe in PMREM cubemap so aircraft wings, paint & chrome gleam in moonlight!
   float m=max(0.,dot(moonDir,d));
   skyC+=vec3(1.38,1.48,1.72)*(.26*spow(m,5.)+1.18*spow(m,30.))*night;
   skyC+=dusk*vec3(1.,.42,.16)*.35*exp(-abs(h)*8.);
   vec3 dayGrd=mix(vec3(.16,.24,.15),hor*.55,.45);
   vec3 nightGrd=vec3(.11,.18,.31)+hor*.32;
   vec3 grdC=mix(dayGrd,nightGrd,night);
   vec3 c=clamp(mix(grdC,skyC,smoothstep(-.14,.06,h)),vec3(0.),vec3(8.));
   gl_FragColor=vec4(spow(c.r,2.2),spow(c.g,2.2),spow(c.b,2.2),1.);
  }`,
})
envScene.add(new T.Mesh(new T.SphereGeometry(40,28,16),envSkyMat))
let envRT=null,lastEnvHour=-99
const canEnvHalf=r.capabilities.isWebGL2&&(r.extensions.has('EXT_color_buffer_float')||r.extensions.has('EXT_color_buffer_half_float'))
if('environmentIntensity' in scene)scene.environmentIntensity=.92
function refreshEnvMap(h,force=false){
 if(!canEnvHalf)return
 const step=(h>=4.8&&h<=8.2)||(h>=16.8&&h<=20.5)?.22:.60
 if(!force&&abs(h-lastEnvHour)<step)return
 lastEnvHour=h
 const prevTarget=r.getRenderTarget()
 try{
  const next=pmrem.fromScene(envScene,.025)
  if(envRT)envRT.dispose()
  envRT=next
  scene.environment=envRT.texture
 }catch{}
 r.setRenderTarget(prevTarget)
}

// World Geography: 32 km repeating alpine valley with Alpine Lake + Continuous Winding Navigable River!
const L=32768
function lake(x,z){return hypot((x+350)/1250,(z+3350)/1500)}
function roadAt(z){return 520+260*sin(z*tau/8192)+90*sin(z*tau/2048)}
function riverX(z){return -520+380*sin(z*tau/16384+.42)+185*sin(z*tau/4096-.75)+75*sin(z*tau/1024)}
function height(x,z){
 x-=L*Math.round(x/L);z-=L*Math.round(z/L)
 let u=x/L,v=z/L,river=abs(sin(PI*(u-.030*sin(v*tau*3)-.008*sin(v*tau*9))))
 let f=0
 for(let k=8;k<=512;k*=2)f+=(1-abs(n(u*k+23,v*k+19)*2-1))*Math.pow(8/k,.87)
 const hills=clamp((river-.075)*1.85)
 const ridge=50+620*hills**1.9
 const rolling=26+58*n(u*36+7,v*36+3)+22*n(u*144+11,v*144+5)
 let base=rolling+ridge*f*.52-88*exp(-river*river*260)
 const basin=lake(x,z)+.10*(n(x/520,z/600)-.5)
 let h=min(base,(basin-.99)*96+max(0,basin-1.32)**2*1900)
 const pad=clamp(max((abs(x-865)-150)/260,(abs(z+3350)-820)/300))
 const valley=clamp(max((abs(x-865)-420)/1500,(abs(z+2970)-2600)/1400))
 h=min(h,58+max(0,z+2160)*.02+valley*valley*1500)
 h=32+(h-32)*pad*pad*(3-2*pad)
 // Continuous winding alpine river channel & gentle floodplain banks
 const rDist=abs(x-riverX(z))
 const rHalf=56+16*sin(z*tau/8192+1.1)
 if(rDist<rHalf*4.2){
  const bed=-9.5-3.8*n(x/180+17,z/180+29)
  const bankT=clamp((rDist-rHalf*.64)/(rHalf*2.8),0,1)
  const sBank=bankT*bankT*(3-2*bankT)
  const terrace=min(h,18+sBank*26)
  let tIn=clamp((rDist-rHalf*.48)/(rHalf*.92),0,1)
  tIn=tIn*tIn*(3-2*tIn)
  const carved=bed+(terrace-bed)*tIn
  const outer=clamp((rDist-rHalf*1.35)/(rHalf*2.85),0,1)
  const sOuter=outer*outer*(3-2*outer)
  h=min(h,carved*(1-sOuter)+h*sOuter)
 }
 return h
}

const craftPosUniform={value:new V()}
const terrain=new T.MeshStandardMaterial({color:0xffffff,roughness:.9,metalness:0})
terrain.onBeforeCompile=sh=>{
 sh.uniforms.seconds=timeUniform;sh.uniforms.surfWeather=surfaceWeatherUniform
 sh.uniforms.overcast=overcastUniform;sh.uniforms.lightning=lightningUniform;sh.uniforms.lightningPos=lightningPosUniform
 Object.assign(sh.uniforms,skyUniforms);sh.uniforms.tex={value:texture}
 sh.vertexShader='varying vec3 vTerrPos;varying vec3 vTerrNormal;\n'+sh.vertexShader.replace('#include <begin_vertex>',
  '#include <begin_vertex>\n vTerrPos=(modelMatrix*vec4(position,1.)).xyz;vTerrNormal=normalize(mat3(modelMatrix)*objectNormal);')
 sh.fragmentShader=('uniform vec2 surfWeather;\nvarying vec3 vTerrPos;varying vec3 vTerrNormal;\n'+shared.replace('precision highp float;\n','').replace('varying vec3 p;','')+sh.fragmentShader)
 .replace('#include <map_fragment>',`
  vec3 p=vTerrPos;vec2 q=p.xz;
  float dist=distance(cameraPosition,p);
  float detail=exp(-min(25.,dist*.00045));
  float closeDetail=exp(-min(25.,dist*.0018));
  vec3 norm=normalize(vTerrNormal+vec3(0.,1e-5,0.));
  float slope=1.-clamp(norm.y,0.,1.);
  float macro=fb(q*.0014),det=fb(q*.022),micro=noise2(q*.16),fine=noise2(q*.75);
  vec2 fieldUv=q*.0039+vec2(fb(q*.0009)*2.3,fb(q*.0009+9.2)*2.3);
  vec2 cell=floor(fieldUv),frac=fract(fieldUv);
  float cellId=noise2(cell*3.7);
  vec3 parcel=cellId<.34?vec3(.34,.59,.21):cellId<.65?vec3(.49,.67,.24):cellId<.85?vec3(.79,.68,.29):vec3(.31,.53,.24);
  float furrow=sin((q.x*cos(cellId*6.28)+q.y*sin(cellId*6.28))*.34);
  parcel+=furrow*.032*detail;
  float flower=noise2(q*.32);
  if(flower>.80&&cellId<.5)parcel=mix(parcel,vec3(.96,.89,.42),.34*detail);
  float border=min(min(frac.x,1.-frac.x),min(frac.y,1.-frac.y));
  parcel=mix(parcel,vec3(.12,.27,.12),(1.-smoothstep(.010,.042,border))*.48);
  float farm=(1.-smoothstep(115.,235.,p.y))*(1.-smoothstep(.04,.15,slope))*smoothstep(7.,17.,p.y);
  vec3 hill=mix(vec3(.23,.48,.20),vec3(.48,.66,.24),smoothstep(.32,.68,macro));
  hill=mix(hill,vec3(.64,.73,.29),smoothstep(.56,.66,fb(q*.006+4.))*.7);
  vec3 land=mix(mix(hill,vec3(.10,.26,.13),smoothstep(95.,360.,p.y)*.64),parcel,farm*.88);

  // Sandy/pebbly riverbanks, lake beaches & detailed underwater riverbed/lakebed with dancing sunlight caustics!
  float beach=(1.-smoothstep(.5,8.5,p.y))*(1.-smoothstep(.28,.55,slope));
  float wetShore=1.-smoothstep(-.4,2.8,p.y);
  vec3 sandBed=mix(vec3(.46,.43,.34),vec3(.82,.77,.62),det*(1.-wetShore*.35)+fine*.12);
  land=mix(land,sandBed,beach);
  if(p.y<.1){
   float subDepth=clamp(-p.y/18.,0.,1.);
   // Procedural underwater riverbed pebbles, moss patches & bright dancing solar caustics!
   vec3 bedBase=mix(vec3(.56,.54,.43),vec3(.14,.32,.36),subDepth);
   bedBase=mix(bedBase,vec3(.18,.42,.28),smoothstep(.52,.74,fb(q*.08))*(1.-subDepth*.6));
   vec2 cUv1=q*.22+vec2(seconds*.42,seconds*.28);
   vec2 cUv2=q*.31-vec2(seconds*.35,-seconds*.46);
   float caust=abs(sin(cUv1.x+sin(cUv1.y*1.3))*sin(cUv2.y+cos(cUv2.x*1.2)));
   float caustWeb=spow(1.-caust,4.5)*(1.-subDepth*.78)*(1.-night*.82)*(1.-overcast*.65);
   bedBase+=vec3(.38,.68,.72)*caustWeb*.85;
   land=mix(land,bedBase,smoothstep(.1,-.35,p.y));
  }

  float rockMask=clamp(smoothstep(.15,.34,slope+max(0.,p.y-290.)*.00075),0.,1.)*smoothstep(1.5,5.,p.y);
  float strata=fb(vec2(q.x*.009+q.y*.004,p.y*.048));
  float crevice=smoothstep(.28,.55,strata);
  vec3 rockCol=mix(vec3(.24,.25,.28),vec3(.58,.54,.49),crevice*.75+micro*.25);
  land=mix(land,rockCol,rockMask);

  float baseSnow=smoothstep(505.-surfWeather.x*495.,710.-surfWeather.x*590.,p.y+macro*125.)*smoothstep(1.5,4.5,p.y);
  float snowMask=clamp(baseSnow*(.32+.68*(1.-smoothstep(.36,.64,slope))),0.,1.);
  land=mix(land,vec3(.95,.98,1.)*(.94+.06*micro),snowMask);
  land*=.88+.24*smoothstep(.33,.67,det)*(1.-snowMask*.55);
  land*=.95+.10*(micro*.6+fine*.4)*detail;

  vec2 wq=mod(q+16384.,32768.)-16384.;
  float roadX=520.+260.*sin(wq.y*6.28318/8192.)+90.*sin(wq.y*6.28318/2048.);
  float roadD=abs(wq.x-roadX);
  float road=(1.-smoothstep(7.2,11.5,roadD))*smoothstep(240.,120.,p.y)*smoothstep(2.,6.,p.y)*exp(-min(25.,dist*.00018));
  land=mix(land,vec3(.14,.15,.17)*(.92+.14*fine),road*.94);
  land=mix(land,vec3(.95,.93,.85),road*(1.-smoothstep(0.,1.0,abs(roadD-6.6)))*.82);
  land=mix(land,vec3(.98,.84,.42),road*(1.-smoothstep(0.,.52,abs(roadD)))*step(.45,fract(wq.y/36.))*.88);

  land*=1.-surfWeather.y*(1.-snowMask)*(.14+.16*road);
  float cloudShadow=smoothstep(.46,.62,fb((q-vec2(seconds*9.,seconds*2.5))*.00062+13.));
  land=mix(land,land*vec3(.60,.71,.96)*.76,cloudShadow*.86*(1.-overcast*.5));
  land=mix(land,land*vec3(1.18,.73,.62),dusk*.72*(1.-overcast*.6));
  diffuseColor.rgb*=land;

  float terrRough=mix(.88,.94,rockMask);
  terrRough=mix(terrRough,.52,snowMask);
  terrRough=mix(terrRough,.64,road);
  terrRough=mix(terrRough,.24,beach*wetShore);
  terrRough=mix(terrRough,.16,road*surfWeather.y);
  terrRough=mix(terrRough,.38,(1.-snowMask)*surfWeather.y*.65);

  float bumpAmp=(.36+.62*rockMask)*(1.-road*.85)*(1.-beach*wetShore*.7)*detail;
  float terrH0=(strata*rockMask*1.6+det*.45+micro*.18*closeDetail+furrow*farm*.08)*bumpAmp;
 `)
 .replace('#include <roughnessmap_fragment>',`
  #include <roughnessmap_fragment>
  roughnessFactor=terrRough;
 `)
 .replace('#include <normal_fragment_maps>',`
  #include <normal_fragment_maps>
  vec3 vSigX=normalize(dFdx(-vViewPosition)+vec3(1e-6,0.,0.));
  vec3 vSigY=normalize(dFdy(-vViewPosition)+vec3(0.,1e-6,0.));
  vec3 r1=cross(vSigY,normal);
  vec3 r2=cross(normal,vSigX);
  float fDet=dot(vSigX,r1)*faceDirection;
  vec3 vGrad=sign(fDet)*(dFdx(terrH0)*r1+dFdy(terrH0)*r2);
  normal=normalize(max(abs(fDet),1e-5)*normal-vGrad);
 `)
 .replace('#include <tonemapping_fragment>',`
  if(lightning>.01){
   float lDist=distance(p.xz,lightningPos.xz);
   gl_FragColor.rgb+=diffuseColor.rgb*vec3(.75,.90,1.35)*lightning*exp(-min(25.,lDist*.00032))*.85;
  }
  if(cameraPosition.y>=0.){
   vec3 viewDir=normalize(p-cameraPosition+vec3(1e-5));
   float sunAlign=max(0.,dot(viewDir,sunDir));
   float moonAlign=max(0.,dot(viewDir,moonDir));
   float valleyPool=exp(-max(p.y,0.)/185.)*(1.-exp(-min(25.,dist*.00014)))*(.28+.48*dusk+.36*overcast+.24*(1.-night)+.22*night);
   float airScatter=1.-exp(-min(25.,dist*(.000035+.000034*overcast)*exp(-max(cameraPosition.y,0.)/7500.)));
   float mistAmt=clamp(valleyPool*.52+airScatter*.70,0.,.88);
   vec3 mistBase=mix(mix(hor,zen*.65+hor*.45,.22),vec3(.30,.36,.44)*(1.-night*.72),overcast*.65);
   vec3 mistLin=spow3(max(mistBase,vec3(0.)),2.2);
   vec3 sunLin=spow3(max(sunCol,vec3(0.)),2.2);
   mistLin+=sunLin*spow(sunAlign,6.)*(.35+.55*dusk)*smoothstep(-.08,.08,sunDir.y)*(1.-overcast*.75);
   mistLin+=vec3(.44,.58,.88)*spow(moonAlign,5.)*.36*night*(1.-overcast*.72);
   gl_FragColor.rgb=mix(gl_FragColor.rgb,mistLin,mistAmt);
  }
  #include <tonemapping_fragment>
 `)
}

// Depth-Aware Crystal Alpine Water Shader: exact river & lake shoreline foam, river current flow,
// raindrop surface ripples, clear shallow refraction showing fish & reefs, and Sun/Moon glitter!
const water=shader(`
uniform vec3 craftPos;
uniform sampler2D waterMap;
uniform vec2 surfWeather;
void main(){
 vec2 uv=p.xz;
 vec2 tileUv=fract((uv+16384.)/32768.);
 vec4 wm=texture2D(waterMap,tileUv);
 float shallowD=wm.r; // 0..1 over 0..10m water depth
 float deepD=wm.g;    // 0..1 over 0..30m water depth
 float shoreMask=wm.b;// 1 right at exact terrain shoreline (h=0)
 float riverMask=wm.a;// 1 inside winding alpine river channel

 vec3 v=normalize(cameraPosition-p+vec3(0.,1e-4,0.));
 float dist=distance(cameraPosition,p);
 float detail=exp(-min(25.,dist*.00095));
 float fine=exp(-min(25.,dist*.0032));

 // Downstream river current advection + multi-directional alpine swell & capillary ripples
 vec2 flowOff=vec2(0.,seconds*(.55+1.15*riverMask));
 float w1=fb(uv*vec2(.026,.058)+vec2(seconds*.32,seconds*.14)+flowOff*.28);
 float w2=fb(uv*vec2(.10,.17)-vec2(seconds*.46,seconds*.19)+flowOff*.55);
 float w3=detail>.015?mix(.5,fb(uv*vec2(.36,.56)+vec2(seconds*1.05,-seconds*.62)+flowOff),detail):.5;
 float w4=fine>.015?mix(.5,noise2(uv*1.38+vec2(-seconds*1.8,seconds*1.35)),fine):.5;
 float nx=(w1-.5)*.20+(w2-.5)*.14+(w3-.5)*.08+(w4-.5)*.04;
 float nz=(w2-.5)*.22+(w3-.5)*.10-(w1-.5)*.08+(w4-.5)*.04;

 // Raindrop concentric micro-ripples across lake & river during Rain / Thunderstorm!
 if(surfWeather.y>.05&&fine>.03){
  vec2 rCell=floor(uv*.85),rFrac=fract(uv*.85)-.5;
  float rPh=fract(noise2(rCell*7.3)+seconds*1.65);
  float rRing=sin((length(rFrac)-rPh*.48)*38.)*exp(-length(rFrac)*5.5)*(1.-rPh);
  nx+=rFrac.x*rRing*surfWeather.y*fine*.24;
  nz+=rFrac.y*rRing*surfWeather.y*fine*.24;
 }

 // Aircraft low-pass rotor/wing downwash concentric wave wake!
 float aglW=craftPos.y;
 float dCraft=length(uv-craftPos.xz);
 float wakeMask=clamp(1.-aglW/28.,0.,1.)*exp(-min(25.,dCraft*.036))*smoothstep(1.2,4.5,dCraft);
 if(wakeMask>.005){
  float ringW=sin(dCraft*1.35-seconds*11.)*wakeMask;
  vec2 rdir=(uv-craftPos.xz)/max(dCraft,.1);
  nx+=rdir.x*ringW*.20;
  nz+=rdir.y*ringW*.20;
 }

 vec3 normal=normalize(vec3(nx,1.,nz));
 float ndv=max(dot(normal,v),0.);
 float fres=.025+.975*spow(1.-ndv,4.6);
 vec3 reflDir=reflect(-v,normal);
 vec3 skyRefl=mix(hor,zen,1.-exp(-3.6*max(0.,reflDir.y)));
 skyRefl+=dusk*vec3(1.,.45,.18)*.28*exp(-abs(reflDir.y)*7.);
 skyRefl=mix(skyRefl,vec3(.26,.32,.40)*(1.-night*.75),overcast*.62);

 // Dual-lobe Solar & Radiant Jochna Lunar water glitter path
 vec3 lightD=night>.52?moonDir:sunDir;
 vec3 hv=normalize(v+lightD+vec3(0.,1e-4,0.));
 float ndh=max(dot(normal,hv),0.);
 float spec=(spow(ndh,360.)*4.8+spow(ndh,42.)*.42)*(1.-overcast*.70);
 vec3 specCol=night>.52?vec3(.96,1.02,1.18)*1.16:sunCol*smoothstep(-.06,.05,sunDir.y);

 // Crystal emerald-aqua shallows -> deep alpine sapphire basin
 vec3 shallowCol=mix(vec3(.13,.66,.63),vec3(.16,.62,.68),riverMask);
 vec3 deepCol=vec3(.02,.20,.42);
 vec3 bodyCol=mix(shallowCol,deepCol,smoothstep(.08,.85,deepD)+.08*w1);
 bodyCol*=(1.-night*.56)*(1.-overcast*.28);

 vec3 c=mix(bodyCol,skyRefl,clamp(fres*.86,0.,.90));

 // Exact terrain-hugging shoreline lapping waves, river riffle foam & aircraft spray!
 float lap=.5+.5*sin(seconds*2.1+w1*8.5-shoreMask*6.2);
 float foam=smoothstep(.48,.92,shoreMask)*(.30+.36*lap);
 foam+=smoothstep(.80,.98,shoreMask)*.48;
 foam+=riverMask*smoothstep(.58,.82,w2)*(.10+.12*detail)*(1.-deepD);
 foam+=wakeMask*.52*(.5+.5*sin(dCraft*1.35-seconds*11.));
 c=mix(c,vec3(.95,.98,1.)*(1.-night*.62),clamp(foam,0.,.86));
 c+=specCol*spec;

 float haze=1.-exp(-min(25.,dist*.000050*exp(-max(cameraPosition.y,0.)/5500.)));
 c=mix(c,hor,haze);
 // Crystal translucent shallows so underwater fish, kelp, boulders & caustics shine clearly through!
 float alpha=clamp(.22+.36*shallowD+.28*deepD+.38*fres+foam*.32,0.,.94);
 gl_FragColor=vec4(spow3(min(max(c,vec3(0.)),vec3(16.)),2.2),alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,{craftPos:craftPosUniform,waterMap:{value:waterDepthTex},surfWeather:surfaceWeatherUniform})
water.transparent=true;water.depthWrite=false;water.side=T.DoubleSide
const surface=new T.Mesh(new T.PlaneGeometry(56000,56000),water)
surface.rotation.x=-PI/2;surface.renderOrder=3;scene.add(surface)

const land=new T.PlaneGeometry(L,L,512,512);land.rotateX(-PI/2)
const farLand=new T.PlaneGeometry(L,L,160,160);farLand.rotateX(-PI/2)
const tiles=[]
for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){const t=new T.Mesh(land,terrain);t.receiveShadow=true;tiles.push({t,i,j});scene.add(t)}

function buildCloudBytes(){
 const w=96,area=w*w,field=new Uint8Array(w*area*2)
 function billow(x,y,z,r,level){
  for(let k=max(1,floor(z-r));k<min(w-1,z+r);k++)
  for(let j=max(1,floor(y-r));j<min(w-1,y+r);j++)
  for(let i=max(1,floor(x-r));i<min(w-1,x+r);i++){
   const a=2*(k*area+j*w+i),d=r*r-(x-i)**2-(y-j)**2-(z-k)**2
   if(d>0)field[a]=max(field[a],min(255,55*d/r))
  }
  if(level)for(let i=0;i<10;i++){
   const theta=tau*rand(),h=rand()*2-1,f=sqrt(1-h*h)
   billow(x+.87*r*f*cos(theta),y+.86*r*h,z+.87*r*f*sin(theta),r*(.28+.24*rand()),level-1)
  }
 }
 for(let j=0;j<16;j++)billow(20+56*rand(),26+rand()*14,25+rand()*46,10+rand()*6,2)
 for(let j=0;j<9;j++)billow(34+rand()*28,37+rand()*22,34+rand()*28,14+rand()*6,3)
 for(let z=1;z<w-1;z++)for(let y=1;y<w-1;y++)for(let x=1;x<w-1;x++){
  const a=2*(z*area+y*w+x)
  let depth=0
  for(let k=1;k<min(x,(w-1-y)*1.42,z*2,48);k+=2){
   depth+=field[a+2*(-k+Math.round(.7*k)*w-floor(.5*k)*area)]
   if(depth>4200)break
  }
  field[a+1]=255*exp(-depth/1040)
 }
 return field
}
function make3DTex(field,w=96){
 const t=new T.Data3DTexture(field,w,w,w)
 t.format=T.RGFormat;t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true
 return t
}
const placeholder3D=make3DTex(new Uint8Array(8*8*8*2),8)
const weather=[placeholder3D,placeholder3D,placeholder3D,placeholder3D],clouds=[],cube=new T.BoxGeometry()
scene.fog=new T.FogExp2(0xc5daf2,.000048)

// NaN-safe Volumetric 3D Cloud Raymarcher (placed at y = 1,320m – 2,200m so the aircraft can easily climb ABOVE the clouds!)
const vaporCode=`
precision highp float;
precision highp sampler3D;
uniform sampler3D vapor;
uniform sampler2D grain,tSceneDepth;
uniform vec2 uInvCloudSize,uFullTexel,uCamNearFar;
uniform float seconds,fade,dusk,night,steps,overcast,lightning,flashBoost,uUseDepth;
uniform vec3 hor,sunCol,moonDir;
varying vec3 localPos,eye;
varying float vBackViewZ;
float warp(vec2 p){return texture2D(grain,p).r-.5;}
float spow(float x,float y){return pow(max(x,1e-5),y);}
void main(){
 vec3 ray=localPos-eye;
 float fullLen=length(ray);
 vec3 dir=ray/max(fullLen,1e-5);
 // NaN-proof slab reciprocal (prevents 0 * Infinity when eye aligns with box face!)
 vec3 safeDir=vec3(
  abs(dir.x)>1e-5?dir.x:(dir.x>=0.?1e-5:-1e-5),
  abs(dir.y)>1e-5?dir.y:(dir.y>=0.?1e-5:-1e-5),
  abs(dir.z)>1e-5?dir.z:(dir.z>=0.?1e-5:-1e-5)
 );
 vec3 inv=1./safeDir;
 vec3 a=(-.5-eye)*inv,b=(.5-eye)*inv,lo=min(a,b);
 float start=max(0.,max(lo.x,max(lo.y,lo.z)));
 float endLocal=fullLen;
 float softDepth=1.;
 if(uUseDepth>.5){
  vec2 uvD=gl_FragCoord.xy*uInvCloudSize;
  vec2 hd=uFullTexel*.5;
  float dMax=max(
   max(texture2D(tSceneDepth,uvD+vec2(-hd.x,-hd.y)).r,texture2D(tSceneDepth,uvD+vec2(hd.x,-hd.y)).r),
   max(texture2D(tSceneDepth,uvD+vec2(-hd.x, hd.y)).r,texture2D(tSceneDepth,uvD+vec2(hd.x, hd.y)).r)
  );
  if(dMax<.99995){
   float zNdc=clamp(dMax,0.,1.)*2.-1.;
   float denom=max((uCamNearFar.y+uCamNearFar.x)-zNdc*(uCamNearFar.y-uCamNearFar.x),1e-4);
   float sceneVZ=(2.*uCamNearFar.x*uCamNearFar.y)/denom;
   float sceneLocal=fullLen*(sceneVZ/max(vBackViewZ,.01));
   if(sceneLocal<=start)discard;
   if(sceneLocal<fullLen){
    float frontVZ=vBackViewZ*(start/max(fullLen,1e-4));
    softDepth=clamp((sceneVZ-frontVZ)/42.,0.,1.);
   }
   endLocal=min(fullLen,sceneLocal);
  }
 }
 float lengthIn=endLocal-start;
 if(lengthIn<=.0005)discard;
 float fullSpan=max(fullLen-start,1e-4);
 float effSteps=max(4.,ceil(steps*(lengthIn/fullSpan)));
 float stride=max(.0002,lengthIn/effSteps);
 vec3 p=eye+.5+dir*(start+stride*(.25+.5*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))));
 vec4 acc=vec4(0.);
 float moonScatter=spow(max(0.,dot(dir,moonDir)),5.)*night*(1.-overcast*.7);
 vec3 cold=mix(mix(vec3(.46,.58,.75),vec3(.38,.28,.48),dusk),vec3(.16,.24,.40),night);
 cold=mix(cold,vec3(.22,.27,.36)*(1.-night*.58),overcast*.70);
 vec3 warm=mix(mix(vec3(1.12),sunCol,.52),vec3(.52,.63,.86)+vec3(.48,.54,.68)*moonScatter,night);
 warm=mix(warm,vec3(.56,.62,.72)*(1.-night*.60),overcast*.58);
 vec3 boltGlow=vec3(.75,.90,1.45)*flashBoost;
 for(int i=0;i<64;i++){
  if(float(i)>=effSteps||acc.a>.935)break;
  vec2 uv=(p.xy+p.z*vec2(.4,.83))*.045+seconds*vec2(.00019,-.00013);
  float distortion=warp(uv)*.036+(fade>.48?warp(uv*3.71)*.014:0.);
  vec2 sampleV=texture(vapor,clamp(p+vec3(distortion,distortion*.8,-distortion)*smoothstep(0.,.1,min(p.x,1.-p.x)),0.,1.)).rg;
  float alpha=1.-exp(-sampleV.x*stride*(74.+overcast*26.));
  // Bright sunlit/moonlit upper cloud tops when looking down from above the clouds!
  float topGlow=smoothstep(.45,.95,p.y);
  vec3 lit=cold*(.60+.58*p.y)+warm*(sampleV.y*.82+.16*topGlow)+boltGlow*(.45+.55*(1.-sampleV.y));
  acc+=vec4(lit,1.)*alpha*(1.-acc.a);
  p+=dir*stride;
 }
 float outA=clamp(acc.a*min(1.,fade*4.)*softDepth,0.,1.);
 if(outA<.004)discard;
 vec3 haze=mix(hor,vec3(.28,.34,.42)*(1.-night*.78),overcast*.6);
 vec3 finalCol=clamp(mix(haze,acc.rgb/max(acc.a,1e-4),fade),vec3(0.),vec3(12.));
 gl_FragColor=vec4(spow(finalCol.r,2.2),spow(finalCol.g,2.2),spow(finalCol.b,2.2),outA);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`
function cloud(x,y,z,size,k){
 const mat=new T.ShaderMaterial({
  side:T.BackSide,transparent:true,depthWrite:false,depthTest:true,
  uniforms:{vapor:{value:weather[k%4]},grain:{value:texture},seconds:timeUniform,overcast:overcastUniform,lightning:lightningUniform,flashBoost:{value:0},...skyUniforms,...post.cloudUniforms,fade:{value:1},steps:{value:32}},
  vertexShader:`precision highp float;varying vec3 localPos,eye;varying float vBackViewZ;void main(){localPos=position;eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;vec4 mvPos=modelViewMatrix*vec4(position,1.);vBackViewZ=max(.01,-mvPos.z);gl_Position=projectionMatrix*mvPos;}`,
  fragmentShader:vaporCode,
 })
 const obj=new T.Mesh(cube,mat);obj.scale.set(size,size*(k%4?.78:.52),size*.88);obj.frustumCulled=false
 obj.layers.set(1)
 scene.add(obj);clouds.push({obj,x,y,z,size,k:k%4})
}
// Reachable alpine cumulus cloud deck at 1,040m – 1,680m so climbing past 1,550m+ puts you high above a vast sea of clouds!
for(let i=0;i<175;i++){
 let x=(rand()-.5)*L,z=(rand()-.5)*L
 cloud(x,1040+rand()*640,z,1150+rand()*1500,i)
}
cloud(-1600,1360,-2600,2200,2);cloud(1500,1280,-2200,1900,1)
cloud(-900,1120,-1100,1200,0);cloud(950,1180,-900,1050,3)
cloud(-420,1220,-1700,850,0);cloud(900,1440,-3600,1500,3)
cloud(-1200,1320,-4300,1850,1);cloud(700,1520,-5400,2150,2)

// Multi-Step 3D Parallax Billow Cloud Sea at y = 1,200m: stays airy from the valley so the Sun, Moon,
// stars & 3D volumetric cumulus shine unobstructed overhead, then blooms into a lush 3D rolling sea
// of sunlit/moonlit billows stretching to the horizon when you climb above the clouds!
const deckMat=shader(`
uniform float fade;
void main(){
 vec3 viewRay=normalize(p-cameraPosition+vec3(0.,1e-4,0.));
 bool fromAbove=cameraPosition.y>=1200.;
 float aboveVis=smoothstep(940.,1420.,cameraPosition.y);
 // Parallax ray-offset across billow thickness gives true 3D volumetric cloud-top relief when looking down!
 vec2 par=viewRay.xz/max(abs(viewRay.y),.18)*.000028*(fromAbove?1.:-.6);
 vec2 baseQ=p.xz*.00017+vec2(seconds*.0015,seconds*.00045);

 float d0=fb(baseQ+fb(baseQ*2.6+5.)*.52);
 float d1=fb((baseQ+par*1.1)*2.4+3.1);
 float d2=fb((baseQ+par*2.1)*5.2-1.7);
 float density=d0*.58+d1*.28+d2*.14;

 // From above: scenic valley windows in clear weather, thick rolling cloud sea in storms!
 // From below: clear sky for Sun/Moon/3D cumulus in fair weather, soft overcast ceiling only in storms.
 float threshAbove=mix(.46,.27,overcast);
 float threshBelow=mix(.64,.40,overcast);
 float thresh=mix(threshBelow,threshAbove,aboveVis);
 float cover=smoothstep(thresh,thresh+.24,density);
 float visWeight=mix(overcast*.52,(.88+.10*overcast),aboveVis);
 if(cover*visWeight<.004)discard;

 // Directional solar/lunar self-shadowing across 3D cloud billows
 vec2 lightStep=(night>.58?moonDir.xz:sunDir.xz)*.028;
 float neighborD=fb(baseQ-lightStep+fb((baseQ-lightStep)*2.6+5.)*.52)*.68+fb((baseQ-lightStep)*2.4+3.1)*.32;
 float sunShade=clamp(.55+(density-neighborD)*2.8,0.,1.);
 float billowTop=smoothstep(thresh+.04,thresh+.26,density);

 vec3 dayTop=mix(vec3(.68,.77,.90),mix(vec3(1.10,1.08,1.04),sunCol*1.08,.35),sunShade*.75+billowTop*.25);
 dayTop=mix(dayTop,vec3(1.06,.58,.36),dusk*.68);
 float mDeck=spow(max(0.,dot(viewRay,moonDir)),5.);
 vec3 nightTop=mix(vec3(.15,.23,.39),vec3(.56,.67,.88)+vec3(.32,.38,.48)*mDeck,sunShade*.7+billowTop*.3);
 vec3 topCol=mix(dayTop,nightTop,night);

 vec3 underCol=mix(vec3(.42,.50,.64),vec3(.38,.30,.46),dusk)*(1.-night*.64);
 underCol=mix(underCol,vec3(.21,.26,.34)*(1.-night*.62),overcast*.65);

 vec3 c=fromAbove?topCol:underCol*(.74+.36*sunShade);
 float silverRim=cover*(1.-cover)*4.;
 c+=mix(vec3(1.,.92,.76),vec3(.68,.78,1.02),night)*silverRim*.25;
 if(lightning>.01){
  float lDist=distance(p.xz,lightningPos.xz);
  c+=vec3(.70,.86,1.38)*lightning*exp(-min(25.,lDist*.00035))*.95;
 }
 float dist=distance(cameraPosition,p);
 c=mix(c,hor,1.-exp(-min(25.,dist*.000042)));
 // Grazing-angle horizon dissolve removes any flat horizontal plane line across volumetric 3D clouds!
 float horizonDissolve=smoothstep(.008,.092,abs(viewRay.y))*exp(-min(25.,dist*.000046));
 float alpha=clamp(cover*visWeight*fade*horizonDissolve*(1.-exp(-min(25.,(60000.-dist)*.00012))),0.,.94);
 gl_FragColor=vec4(spow3(min(max(c,vec3(0.)),vec3(14.)),2.2),alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,{fade:{value:1}})
deckMat.transparent=true;deckMat.depthWrite=false;deckMat.side=T.DoubleSide
const deck=new T.Mesh(new T.PlaneGeometry(60000,60000),deckMat)
deck.rotation.x=-PI/2;deck.position.y=1200;deck.renderOrder=4;scene.add(deck)

// Organized Villages & Windmill Hilltop Sites (shared with Worker forest generator so trees never clip buildings or blades!)
const villages=[
 [1220,-950],[-1380,-1250],[1520,-2550],[-1450,-4850],[1180,-5550],[-1120,680],
 [1880,920],[-1680,-2650],[2150,-4200],[-1750,2550],[1480,3250],[-1420,4550],
 [2450,1850],[-1950,-7100],[1580,-7600],[180,-8200],
]
const windmillSites=[
 [-2450,-1750],[1480,-3850],[-2350,1750],[2550,580],[-1580,-5350],
 [2180,-6350],[1520,5150],[-2100,-8150],[1880,-1520],[-1480,-420],
 [2350,-2850],[-2250,-3650],[1720,2150],[-1850,3650],
]

// Biome-organized Forest Streaming
const leafMat=createLeafMaterial(timeUniform,.045)
const trunkMat=createBarkMaterial(timeUniform,.014)
const blobGeo=new T.CircleGeometry(1,20);blobGeo.rotateX(-PI/2)
const pineGeo=pine(),leafGeo=canopy(),poplarGeo=poplar(),trunkGeo=trunk()
const pineFarGeo=pineFar(),leafFarGeo=canopyFar(),poplarFarGeo=poplarFar()
const forest=[]
for(let j=0;j<25;j++){
 const pineMesh=new T.InstancedMesh(pineGeo,leafMat,620)
 const leafMesh=new T.InstancedMesh(leafGeo,leafMat,620)
 const poplarMesh=new T.InstancedMesh(poplarGeo,leafMat,320)
 const trunkMesh=new T.InstancedMesh(trunkGeo,trunkMat,1560)
 for(const o of [pineMesh,leafMesh,poplarMesh]){
  o.instanceColor=new T.InstancedBufferAttribute(new Float32Array(o.instanceMatrix.count*3),3)
  swayShadow(o,timeUniform,.045)
 }
 for(const o of [pineMesh,leafMesh,poplarMesh,trunkMesh]){
  o.receiveShadow=true
  o.boundingSphere=new T.Sphere()
  scene.add(o)
 }
 forest.push({pineMesh,leafMesh,poplarMesh,trunkMesh,a:1e9,b:1e9,reqA:1e9,reqB:1e9,jobId:0})
}

const workerPool=createWorkerPool(data,villages,windmillSites)
const tree=new T.Object3D(),leaf=new T.Color()

function isTreeBlocked(wx,wz,ty){
 if(ty<3.4||ty>710)return true
 if(abs(wx-865)<145&&abs(wz+3350)<1780)return true
 if(abs(wx-roadAt(wz))<32)return true
 if(villages.some(([vx,vz])=>hypot(wx-vx,wz-vz)<245))return true
 if(windmillSites.some(([mx,mz])=>hypot(wx-mx,wz-mz)<115))return true
 return false
}

function applyForestChunk(slot,a,b,res){
 slot.a=a;slot.b=b
 const cx=(a+.5)*1000,cz=(b+.5)*1000
 const load=(mesh,matArr,colArr,cnt)=>{
  mesh.count=cnt
  if(cnt>0){
   mesh.instanceMatrix.array.set(matArr)
   mesh.instanceMatrix.needsUpdate=true
   if(colArr&&mesh.instanceColor){
    mesh.instanceColor.array.set(colArr)
    mesh.instanceColor.needsUpdate=true
   }
   mesh.boundingSphere.center.set(cx,360,cz)
   mesh.boundingSphere.radius=960
  }
  mesh.visible=cnt>0
 }
 load(slot.pineMesh,res.pineM,res.pineC,res.pc)
 load(slot.leafMesh,res.leafM,res.leafC,res.lc)
 load(slot.poplarMesh,res.popM,res.popC,res.qc)
 load(slot.trunkMesh,res.trkM,null,res.tc)
}

function buildForestSync(slot,a,b){
 slot.a=slot.reqA=a;slot.b=slot.reqB=b
 const counts={pineMesh:0,leafMesh:0,poplarMesh:0,trunkMesh:0}
 const saved=seed;seed=((a*7039+b*11023+131)>>>0)||7
 for(let j=0;j<32;j++){
  const X=(a+rand())*1000,Z=(b+rand())*1000,h=height(X,Z)
  if(h<6||h>685)continue
  for(let k=0;k<42;k++){
   const tx=X+(rand()+rand()-1)*135,tz=Z+(rand()+rand()-1)*135,ty=height(tx,tz),size=12+rand()*13
   const wx=tx-L*Math.round(tx/L),wz=tz-L*Math.round(tz/L)
   if(isTreeBlocked(wx,wz,ty))continue
   if(abs(height(tx+10,tz)-ty)>11||abs(height(tx,tz+10)-ty)>11)continue
   const kind=rand(),yaw=rand()*tau
   tree.rotation.set(0,yaw,0)
   if(kind<.40+ty/1450){
    if(counts.pineMesh>=620||counts.trunkMesh>=1560)continue
    tree.position.set(tx,ty+size*.12,tz);tree.scale.set(size*.085,size*.26,size*.085);tree.updateMatrix()
    slot.trunkMesh.setMatrixAt(counts.trunkMesh++,tree.matrix)
    tree.position.set(tx,ty+size*.45,tz);tree.scale.set(size*.33,size*.60,size*.33);tree.updateMatrix()
    slot.pineMesh.setMatrixAt(counts.pineMesh,tree.matrix)
    slot.pineMesh.setColorAt(counts.pineMesh++,leaf.setHSL(.36+(rand()-.5)*.06,.48+rand()*.14,.23+rand()*.10))
   }else if(kind<.85){
    if(counts.leafMesh>=620||counts.trunkMesh>=1560)continue
    tree.position.set(tx,ty+size*.17,tz);tree.scale.set(size*.11,size*.36,size*.11);tree.updateMatrix()
    slot.trunkMesh.setMatrixAt(counts.trunkMesh++,tree.matrix)
    tree.position.set(tx,ty+size*.68,tz);tree.scale.set(size*.43,size*.45,size*.43);tree.updateMatrix()
    slot.leafMesh.setMatrixAt(counts.leafMesh,tree.matrix)
    if(rand()<.065)slot.leafMesh.setColorAt(counts.leafMesh++,leaf.setHSL(.05+rand()*.08,.74,.48+rand()*.10))
    else slot.leafMesh.setColorAt(counts.leafMesh++,leaf.setHSL(.27+(rand()-.5)*.08,.56+rand()*.16,.31+rand()*.13))
   }else{
    if(counts.poplarMesh>=320||counts.trunkMesh>=1560)continue
    tree.position.set(tx,ty+size*.15,tz);tree.scale.set(size*.085,size*.32,size*.085);tree.updateMatrix()
    slot.trunkMesh.setMatrixAt(counts.trunkMesh++,tree.matrix)
    tree.position.set(tx,ty+size*.78,tz);tree.scale.set(size*.36,size*.68,size*.36);tree.updateMatrix()
    slot.poplarMesh.setMatrixAt(counts.poplarMesh,tree.matrix)
    slot.poplarMesh.setColorAt(counts.poplarMesh++,leaf.setHSL(.25+(rand()-.5)*.05,.56+rand()*.14,.33+rand()*.10))
   }
  }
 }
 seed=saved
 const cx=(a+.5)*1000,cz=(b+.5)*1000
 for(const key of Object.keys(counts)){
  const o=slot[key],cnt=counts[key]
  o.count=cnt
  if(cnt>0){
   o.instanceMatrix.needsUpdate=true
   if(o.instanceColor)o.instanceColor.needsUpdate=true
   o.boundingSphere.center.set(cx,360,cz)
   o.boundingSphere.radius=960
  }
  o.visible=cnt>0
 }
}

let lastGrowCx=1e9,lastGrowCz=1e9,lastGrowShadow=-1,pendingForest=0
function grow(x,z,aglNow=0,immediate=false){
 const cx=floor(x/1000),cz=floor(z/1000),shFlag=aglNow<390?1:0
 if(!immediate&&pendingForest===0&&cx===lastGrowCx&&cz===lastGrowCz&&shFlag===lastGrowShadow)return
 let built=0,allSynced=true
 for(let a=cx-2;a<=cx+2;a++)for(let b=cz-2;b<=cz+2;b++){
  const slot=forest[((a%5+5)%5)*5+(b%5+5)%5]
  if(slot.reqA!==a||slot.reqB!==b){
   allSynced=false
   if(workerPool.available&&!immediate){
    if(built<2){
     built++;pendingForest++
     slot.reqA=a;slot.reqB=b
     const jid=++slot.jobId
     workerPool.computeForest(a,b).then(res=>{
      pendingForest=max(0,pendingForest-1)
      if(res&&slot.jobId===jid){applyForestChunk(slot,a,b,res);lastGrowCx=1e9}
     })
    }
   }else{
    if(!immediate&&built>=1)continue
    built++
    buildForestSync(slot,a,b)
   }
  }
  if(slot.a>1e8){allSynced=false;continue}
  const dx=(slot.a+.5)*1000-x,dz=(slot.b+.5)*1000-z
  const inShadowBox=shFlag===1&&abs(dx)<620&&abs(dz)<620
  const isNear=dx*dx+dz*dz<1380*1380
  slot.pineMesh.castShadow=slot.leafMesh.castShadow=slot.poplarMesh.castShadow=inShadowBox
  slot.trunkMesh.castShadow=inShadowBox&&abs(dx)<520&&abs(dz)<520
  slot.pineMesh.geometry=isNear?pineGeo:pineFarGeo
  slot.leafMesh.geometry=isNear?leafGeo:leafFarGeo
  slot.poplarMesh.geometry=isNear?poplarGeo:poplarFarGeo
  slot.trunkMesh.visible=isNear&&slot.trunkMesh.count>0
 }
 if(allSynced&&pendingForest===0){lastGrowCx=cx;lastGrowCz=cz;lastGrowShadow=shFlag}
}

async function growInitial(x,z){
 if(!workerPool.available){grow(x,z,0,true);return}
 const cx=floor(x/1000),cz=floor(z/1000),jobs=[]
 for(let a=cx-2;a<=cx+2;a++)for(let b=cz-2;b<=cz+2;b++){
  const slot=forest[((a%5+5)%5)*5+(b%5+5)%5]
  slot.reqA=a;slot.reqB=b
  const jid=++slot.jobId
  jobs.push(workerPool.computeForest(a,b).then(res=>{
   if(res&&slot.jobId===jid)applyForestChunk(slot,a,b,res)
  }))
 }
 await Promise.all(jobs)
 grow(x,z,0,false)
}

const sun=new T.DirectionalLight(0xfffaf0,3.1),hemi=new T.HemisphereLight(0x6ba6e8,0x3b563c,1.05)
scene.add(sun,sun.target,hemi)
r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;sun.castShadow=true
sun.shadow.mapSize.setScalar(mobile?2048:3072)
Object.assign(sun.shadow.camera,{left:-350,right:350,bottom:-350,top:350,near:10,far:1800})
sun.shadow.normalBias=.55;sun.shadow.bias=-.0002

const craft=new T.Group();scene.add(craft)
function piece(geo,mat,x=0,y=0,z=0,parent=craft){const o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;parent.add(o);return o}
const aircraft=buildAircraft(scene,craft)

// Settlements: Organized Alpine Towns & Chalets (overhanging gable roofs, stone plinths, timber balconies,
// warm multi-pane windows, streetlamps, church clocktowers), Stone River Bridges, Airport & Windmills!
const settlements=new T.Group();scene.add(settlements)
const world=createWorld({scene,settlements,height,roadAt,riverX,L})
let windowMat,lampBulbMat,smoke
const rotors=[]
{
 const savedSeed=seed;seed=987654321
 const houses=[],lamps=[]
 for(const [vx,vz] of villages){
  // Align village main street naturally with nearby river or valley orientation
  const nearRiv=abs(vx-riverX(vz))<420
  const streetYaw=nearRiv?atan2(riverX(vz+30)-riverX(vz-30),60):atan2(roadAt(vz+30)-roadAt(vz-30),60)
  const ca=cos(streetYaw),sa=sin(streetYaw)
  // Streetlamps lining the central village avenue
  for(let s=-3;s<=3;s++){
   if(s===0)continue
   for(const side of [-1,1]){
    const lx=vx+s*36*sa+side*8.5*ca,lz=vz+s*36*ca-side*8.5*sa,ly=height(lx,lz)
    if(ly>4.5&&ly<410&&abs(lx-roadAt(lz))>15)lamps.push({x:lx,y:ly,z:lz})
   }
  }
  // Organized two-row & cross-lane alpine chalet blocks around the village church plaza
  const rows=[-2,-1,1,2]
  for(const row of rows){
   for(let colIdx=-4;colIdx<=4;colIdx++){
    if(abs(row)===1&&abs(colIdx)<=1)continue // leave central church square open!
    if(rand()<.16)continue
    const along=colIdx*44+(rand()-.5)*10
    const across=row*36+(row>0?8:-8)+(rand()-.5)*8
    const x=vx+along*sa+across*ca,z=vz+along*ca-across*sa
    const y=height(x,z)
    if(y<5.5||y>420||abs(x-roadAt(z))<28||(abs(x-865)<165&&abs(z+3350)<920))continue
    if(abs(height(x+14,z)-y)>11||abs(height(x,z+14)-y)>11)continue
    const faceStreet=row>0?streetYaw+PI:streetYaw
    houses.push({
     x,y,z,
     yaw:faceStreet+(rand()-.5)*.08,
     w:18+rand()*11,
     d:15+rand()*9,
     h:9.5+rand()*6.5,
     balcony:rand()<.65,
    })
   }
  }
 }

 // Overhanging pitched chalet roof geometry (1.16x eave & gable overhang!)
 const roofGeo=new T.BufferGeometry()
 roofGeo.setAttribute('position',new T.Float32BufferAttribute([
  -.60,0,-.59,  0,1,-.59,  0,1,.59,   -.60,0,-.59,  0,1,.59,  -.60,0,.59,
   .60,0,.59,   0,1,.59,   0,1,-.59,   .60,0,.59,   0,1,-.59,  .60,0,-.59,
  -.56,0,-.54,  .56,0,-.54, 0,.98,-.54,
   .56,0,.54,  -.56,0,.54,  0,.98,.54,
 ],3))
 roofGeo.computeVertexNormals()

 const plinthMesh=new T.InstancedMesh(new T.BoxGeometry(1.04,1,1.04),new T.MeshStandardMaterial({color:0x7e786e,roughness:.94}),houses.length)
 const wallMesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.84}),houses.length)
 const roofMesh=new T.InstancedMesh(roofGeo,new T.MeshStandardMaterial({roughness:.76,flatShading:true}),houses.length)
 const balconyMesh=new T.InstancedMesh(new T.BoxGeometry(.68,1.15,.16),new T.MeshStandardMaterial({color:0x593a24,roughness:.88}),houses.length)
 const doorMesh=new T.InstancedMesh(new T.BoxGeometry(2.1,3.6,.35),new T.MeshStandardMaterial({color:0x4c2f1b,roughness:.85}),houses.length)
 const windowMesh=new T.InstancedMesh(new T.PlaneGeometry(1.75,2.25),new T.MeshBasicMaterial({color:0xffd98a}),houses.length*8)

 const dummy=new T.Object3D(),col=new T.Color()
 const wallColors=[0xfff4de,0xf9e3ba,0xf2cbb0,0xfdfaf2,0xdce8df,0xedd7b9,0xe6c79c]
 const roofColors=[0xb8462c,0xcc5f36,0x9e3d29,0x3d5c69,0x784732,0x525b66]
 let wi=0,bi=0
 houses.forEach((h,i)=>{
  const cy=cos(h.yaw),sy=sin(h.yaw)
  dummy.rotation.set(0,h.yaw,0)
  // Stone ground plinth (sinks into slope so houses never float!)
  dummy.position.set(h.x,h.y+.6,h.z);dummy.scale.set(h.w,3.2,h.d);dummy.updateMatrix()
  plinthMesh.setMatrixAt(i,dummy.matrix)
  // Main chalet walls
  dummy.position.set(h.x,h.y+h.h*.5+.8,h.z);dummy.scale.set(h.w,h.h,h.d);dummy.updateMatrix()
  wallMesh.setMatrixAt(i,dummy.matrix)
  wallMesh.setColorAt(i,col.setHex(wallColors[floor(rand()*wallColors.length)]))
  // Overhanging pitched roof
  dummy.position.set(h.x,h.y+h.h+.7,h.z);dummy.scale.set(h.w,h.h*.60,h.d);dummy.updateMatrix()
  roofMesh.setMatrixAt(i,dummy.matrix)
  roofMesh.setColorAt(i,col.setHex(roofColors[floor(rand()*roofColors.length)]))
  // Front wooden door
  dummy.position.set(h.x+(h.d*.5+.05)*sy,h.y+2.6,h.z+(h.d*.5+.05)*cy)
  dummy.scale.set(1,1,1);dummy.updateMatrix()
  doorMesh.setMatrixAt(i,dummy.matrix)
  // Timber upper-floor gable balcony
  if(h.balcony){
   dummy.position.set(h.x+(h.d*.5+.65)*sy,h.y+h.h*.68,h.z+(h.d*.5+.65)*cy)
   dummy.scale.set(h.w,1,9);dummy.updateMatrix()
   balconyMesh.setMatrixAt(bi++,dummy.matrix)
  }
  // Two-storey warm multi-pane windows on front & back facades
  for(const storey of [.38,.74]){
   for(let k=0;k<4;k++){
    const side=k<2?1:-1,off=(k%2?-.26:.26)*h.w
    if(storey<.5&&side>0&&abs(off)<2)continue
    dummy.rotation.set(0,h.yaw+(side>0?0:PI),0)
    dummy.position.set(
     h.x+off*cy+side*(h.d*.5+.16)*sy,
     h.y+.8+h.h*storey,
     h.z-off*sy+side*(h.d*.5+.16)*cy,
    )
    dummy.scale.set(1,1,1);dummy.updateMatrix()
    windowMesh.setMatrixAt(wi++,dummy.matrix)
   }
  }
 })
 windowMesh.count=wi;balconyMesh.count=bi
 wallMesh.castShadow=wallMesh.receiveShadow=true;roofMesh.castShadow=true;plinthMesh.receiveShadow=true
 windowMat=windowMesh.material

 const chimneys=new T.InstancedMesh(new T.BoxGeometry(2.4,6.8,2.4),new T.MeshStandardMaterial({color:0x965742,roughness:.95}),houses.length)
 const smokeAt=[]
 houses.forEach((h,i)=>{
  const off=h.w*.26,x=h.x+off*cos(h.yaw),z=h.z-off*sin(h.yaw),y=h.y+h.h*1.42
  dummy.position.set(x,y,z);dummy.rotation.set(0,h.yaw,0);dummy.scale.set(1,1,1);dummy.updateMatrix()
  chimneys.setMatrixAt(i,dummy.matrix)
  if(i%4===0)smokeAt.push({x,y:y+3.8,z})
 })
 chimneys.castShadow=true
 smoke=createSmoke(settlements,smokeAt,timeUniform)
 settlements.add(plinthMesh,wallMesh,roofMesh,balconyMesh,doorMesh,windowMesh,chimneys)

 // Village Streetlamps (iron posts + warm glowing lanterns at dusk/night!)
 lampBulbMat=new T.MeshBasicMaterial({color:0xffcf78})
 if(lamps.length){
  const postM=new T.InstancedMesh(new T.CylinderGeometry(.14,.20,6.2,6),new T.MeshStandardMaterial({color:0x28323c,roughness:.6}),lamps.length)
  const bulbM=new T.InstancedMesh(new T.SphereGeometry(.42,8,6),lampBulbMat,lamps.length)
  lamps.forEach((l,i)=>{
   dummy.rotation.set(0,0,0);dummy.scale.set(1,1,1)
   dummy.position.set(l.x,l.y+3.0,l.z);dummy.updateMatrix();postM.setMatrixAt(i,dummy.matrix)
   dummy.position.set(l.x,l.y+6.2,l.z);dummy.updateMatrix();bulbM.setMatrixAt(i,dummy.matrix)
  })
  settlements.add(postM,bulbM)
 }

 // Detailed Village Churches & Clocktowers (nave hall + tall stone belfry + clock/spire)
 const naveMesh=new T.InstancedMesh(new T.BoxGeometry(16,15,28),new T.MeshStandardMaterial({color:0xf2ead8,roughness:.88}),villages.length)
 const naveRoof=new T.InstancedMesh(roofGeo,new T.MeshStandardMaterial({color:0x9e3f2c,roughness:.78,flatShading:true}),villages.length)
 const towerMesh=new T.InstancedMesh(new T.BoxGeometry(11,44,11),new T.MeshStandardMaterial({color:0xeae0cb,roughness:.9}),villages.length)
 const spireMesh=new T.InstancedMesh(new T.ConeGeometry(8.8,26,4),new T.MeshStandardMaterial({color:0x365963,roughness:.72,flatShading:true}),villages.length)
 let ci=0
 villages.forEach(([vx,vz])=>{
  const y=height(vx,vz)
  if(y<4)return
  const yaw=rand()*tau
  dummy.rotation.set(0,yaw,0);dummy.scale.set(1,1,1)
  dummy.position.set(vx-sin(yaw)*11,y+7,vz-cos(yaw)*11);dummy.updateMatrix();naveMesh.setMatrixAt(ci,dummy.matrix)
  dummy.position.y=y+14.2;dummy.scale.set(16,9.5,28);dummy.updateMatrix();naveRoof.setMatrixAt(ci,dummy.matrix)
  dummy.scale.set(1,1,1);dummy.position.set(vx,y+21,vz);dummy.updateMatrix();towerMesh.setMatrixAt(ci,dummy.matrix)
  dummy.position.y=y+55;dummy.rotation.y=yaw+PI/4;dummy.updateMatrix();spireMesh.setMatrixAt(ci,dummy.matrix)
  ci++
 })
 naveMesh.count=naveRoof.count=towerMesh.count=spireMesh.count=ci
 naveMesh.castShadow=towerMesh.castShadow=spireMesh.castShadow=true
 settlements.add(naveMesh,naveRoof,towerMesh,spireMesh)

 // 14 High-Detail Heritage Windmills on Open Scenic Hillcrests
 for(const [tx,tz] of windmillSites){
  const ty=height(tx,tz)
  if(ty<8)continue
  const m=windmill(tx,ty,tz);settlements.add(m.group);rotors.push(m.rotor)
 }
 seed=savedSeed
}

// 320 Articulated 3D Fish Shapes + Lush Riverbed & Lakebed Underwater Scenery!
const underwaterWorld=createUnderwaterWorld({settlements,height,riverX,timeUniform,L})

const onPaved=(x,z)=>{
 const wx=x-L*Math.round(x/L),wz=z-L*Math.round(z/L)
 return (abs(wx-865)<34&&abs(wz+3350)<680)||(wx>=890&&wx<=976&&wz>=-3354&&wz<=-3015)
}
const meadow=createMeadow(scene,height,timeUniform,(x,z)=>onPaved(x,z)||abs((x-L*Math.round(x/L))-roadAt(z))<14,!mobile)
const skyLife=createSkyLife(scene)

const planeShadow=new T.Mesh(blobGeo,new T.MeshBasicMaterial({color:0x08170f,transparent:true,opacity:.4,depthWrite:false}))
planeShadow.renderOrder=2;scene.add(planeShadow)

const gates=[[700,580,-4900],[150,760,-6100],[-450,940,-7300],[-650,1120,-8600],[-150,1280,-9900],[420,1440,-11200],[650,1520,-12600],[250,1360,-14000]].map(a=>new V(...a))
const ring=new T.Group();scene.add(ring)
for(const [size,opacity] of [[1.4,.97],[4,.27],[9,.1]])piece(new T.TorusGeometry(84,size,8,96),new T.MeshBasicMaterial({color:0xffdd80,transparent:true,opacity,depthWrite:false,fog:false}),0,0,0,ring)

const surfaceAt=(x,z)=>{
 const wx=x-L*Math.round(x/L),wz=z-L*Math.round(z/L)
 return (abs(wx-865)<29&&abs(wz+3350)<660)||(wx>=892&&wx<=972&&wz>=-3350&&wz<=-3020)?32.12:max(height(x,z),0)
}
const atmosphere=createAtmosphere(height)
const flight=createFlight({height,surface:surfaceAt,atmosphere})
const sfx=createAudio()
const weatherFX=createWeatherFX(scene,{onThunder:(pwr,delay)=>sfx.thunder(pwr,delay)})
hud=createHud({radarCanvas:$('radar'),roadAt,riverX,gates,L})
$('saveLocal').onclick=saveStandaloneCopy

const keys={},joy={x:0,y:0},P=flight.pos
let rudderTouch=0,daylight
let landing=false,rolling=false,underwater=false,flaps=false,touchBoost=false,touchBrake=false,highNotice=0
let camPitch=0,camYaw=0,orbitYaw=0,orbitPitch=0,orbitHold=0,activeBoost=false,activeBrake=false
let free=false,playing=false,started=false,spd=0,bank=0,pitch=0,yaw=0,gamma=0,gas=0,gate=0,clock=0,notice=0,acc=0,last=0,view=0
initServiceWorkerSync(()=>playing)
const CAM_NAMES=['Dynamic Chase','3D Cockpit','Scenic Wide','Wing-Strut Cam']

function syncFlapUi(){$('flap').classList.toggle('on',flaps)}
function message(t,d=2.4){$('tip').textContent=t;notice=d}
function reset(){
 flight.reset(865,33.4,-2760);spd=0;bank=yaw=gamma=0;pitch=flight.pitch;gas=0;gate=0;view=0;clock=0
 camPitch=camYaw=orbitYaw=orbitPitch=orbitHold=0;rolling=true;underwater=false;flaps=landing;highNotice=0
 aircraft.setCockpit(false);syncFlapUi()
 message('Runway 36  ·  Throttle up & pull back to lift off',3.5)
}
reset()

let timeMode=0,hour=8,lastHud=0
const cycleTime=()=>{
 timeMode=(timeMode+1)%TIMES.length
 if(typeof TIMES[timeMode].hour==='number')hour=TIMES[timeMode].hour
 $('light').textContent=TIMES[timeMode].name
 message('Time  ·  '+TIMES[timeMode].name,1.8)
 lastEnvHour=-99
 wakeCtrlBar()
}
$('light').onclick=$('daynight').onclick=cycleTime

const moonLightCol=new T.Color(0xe6f0ff),whiteCol=new T.Color(0xffffff)
const dayGrdCol=new T.Color(0x3b563c),nightGrdCol=new T.Color(0x233958)
const winWarmCol=new T.Color(0xffd27a),lampWarmCol=new T.Color(0xffe094)
function updateSky(dt,aglNow=0){
 const m=TIMES[timeMode]
 if(m.flow&&playing)hour=(hour+dt/30*(hour<5||hour>20?2:1))%24
 if(m.hour==='clock'){const d=new Date();hour=d.getHours()+d.getMinutes()/60}
 daylight=setHour(hour)
 const ov=overcastUniform.value,fl=lightningUniform.value
 const aboveCloud=clamp((cam.position.y-1240)/480,0,1)
 const effOv=ov*(1-aboveCloud*.82)
 sun.color.copy(daylight.moonlit?moonLightCol:skyUniforms.sunCol.value)
 sun.intensity=daylight.sunIntensity*(1-effOv*.58)+fl*2.4
 hemi.intensity=daylight.hemiIntensity*(1-effOv*.24)+fl*1.1
 hemi.color.copy(skyUniforms.zen.value).lerp(whiteCol,.25+daylight.night*.22)
 hemi.groundColor.copy(dayGrdCol).lerp(nightGrdCol,daylight.night)
 r.toneMappingExposure=daylight.exposure*(1-effOv*.06)
 // Skip the entire 2048²/3072² shadow map pass when >560m AGL (planeShadow & cloud shadows handle high altitude!)
 sun.castShadow=sun.intensity>.14&&aglNow<560
 const lampGlow=clamp(daylight.night+skyUniforms.dusk.value*.65+ov*.42)
 windowMat.color.setHex(0x36434e).lerp(winWarmCol,lampGlow)
 if(lampBulbMat)lampBulbMat.color.setHex(0x55606a).lerp(lampWarmCol,lampGlow)
 refreshEnvMap(hour)
}

const setAssist=on=>{
 flight.assist=on
 $('assist').textContent=on?'Assist: On':'Assist: Off'
 $('rudder').hidden=on
 message(on?'Assist on  ·  Coordinated turns & stall protection':'Full simulator  ·  Manual rudder & trim enabled',3.2)
 wakeCtrlBar()
}
$('assist').onclick=()=>setAssist(!flight.assist)

const cycleWeather=()=>{
 const w=atmosphere.cycle()
 $('weather').textContent=w.name
 message('Weather  ·  '+w.name+(w.name==='Thunder'?' (Rain + Lightning & Thunder)':w.name==='Snowfall'?' (Alpine 3D Snowfall)':w.name==='Dynamic'?' (Auto Weather Cycle)':''),2.4)
 wakeCtrlBar()
}
$('weather').onclick=$('wbtn').onclick=cycleWeather

for(const [id,dir] of [['rudL',-1],['rudR',1]]){
 $(id).onpointerdown=e=>{e.preventDefault();rudderTouch=dir}
 $(id).onpointerup=$(id).onpointercancel=$(id).onpointerleave=()=>rudderTouch=0
}

const cycleFlightMode=()=>{
 if(landing){landing=free=false}
 else if(free)landing=true
 else free=true
 $('mode').textContent=landing?'Landing':free?'Free flight':'Ring route'
 $('desc').textContent=landing
  ?'Take off from Runway 36, fly a valley circuit and land smoothly back on the runway or clear lake.'
  :free
  ?'Free flight: climb high above the 3D cloud sea, follow the winding alpine river, or dive underwater with the fish.'
  :'Take off from Runway 36 and follow eight golden rings north through the alpine valley.'
 reset()
}
$('mode').onclick=cycleFlightMode

function toggleFlaps(){
 flaps=!flaps;syncFlapUi();sfx.flapSound(flaps)
 message(flaps?'Flaps deployed  ·  Higher STOL lift & slower landing speed':'Flaps retracted  ·  Clean cruise & climb configuration',2)
 wakeCtrlBar()
}

const toggleSound=()=>{
 const m=sfx.toggleMute()
 $('sound').textContent=m?'×':'♪'
 message(m?'Sound  ·  Muted':'Sound  ·  Active',1.6)
 wakeCtrlBar()
}
$('sound').onclick=toggleSound

// 3 Clean Unobstructed HUD Modes (Center Gyro removed!): 0 = Full, 1 = Minimal, 2 = Off (Cinema)
const HUD_NAMES=['Full','Min','Off']
const HUD_DESC=['Full HUD + Radar','Minimal Pill HUD','Cinema (HUD Off)']
let hudMode=0,ctrlBarWake=4
function wakeCtrlBar(){ctrlBarWake=3.6;syncCtrlBarVisibility()}
function applyHudMode(){
 $('clean').textContent='HUD: '+HUD_NAMES[hudMode]
 $('stats').hidden=hudMode===2
 $('stats').classList.toggle('min',hudMode===1)
 $('radarWrap').hidden=hudMode!==0
 $('bar').classList.toggle('dim',playing&&hudMode===2)
 syncCtrlBarVisibility()
}
function toggleHud(){
 hudMode=(hudMode+1)%3
 applyHudMode()
 wakeCtrlBar()
 message('HUD  ·  '+HUD_DESC[hudMode],1.8)
}

// ============================================================================
// ADAPTIVE INPUT SYSTEM: TOUCH <-> PLAYSTATION CONTROLLER <-> KEYBOARD
// ============================================================================
let inputMode=mobile?'touch':'kbd'
let menuIdx=0
const getMenuButtons=()=>['fly','mode','light','weather','assist','quality','fsMenu','reset'].map($).filter(b=>b&&!b.hidden&&!b.disabled)

function syncMenuFocus(){
 const btns=['fly','mode','light','weather','assist','quality','fsMenu','reset'].map($)
 btns.forEach(b=>b?.classList.remove('focus'))
 if(playing||inputMode==='touch')return
 const active=getMenuButtons()
 if(!active.length)return
 menuIdx=((menuIdx%active.length)+active.length)%active.length
 active[menuIdx].classList.add('focus')
}

// Authentic PlayStation DualSense vector button micro-icons + Keyboard keycap legend
const PS_SVG={
 x:'<svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
 o:'<svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
 sq:'<svg viewBox="0 0 12 12"><rect x="2.8" y="2.8" width="6.4" height="6.4" rx=".8" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
 tr:'<svg viewBox="0 0 12 12"><path d="M6 2.5L9.7 9H2.3z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
}

function renderCtrlBar(){
 const cTop=$('ctrlTop'),cLeft=$('ctrlLeft'),cRight=$('ctrlRight'),rDock=$('rightDock'),cMenu=$('ctrlMenu')
 if(inputMode==='touch'){
  cTop.hidden=cLeft.hidden=rDock.hidden=cMenu.hidden=true
  return
 }
 if(!playing){
  cTop.hidden=cLeft.hidden=rDock.hidden=true
  cMenu.hidden=false
  cMenu.innerHTML=inputMode==='pad'
   ?`<span class="ci"><b class="ps dp" id="ib-dpl">←</b><b class="ps dp" id="ib-dpr">→</b>Select</span>`+
    `<span class="ci"><b class="ps x" id="ib-x">${PS_SVG.x}</b>Confirm / Fly</span>`+
    `<span class="ci"><b class="ps dp" id="ib-dpu">↑</b>Time</span>`+
    `<span class="ci"><b class="ps tr" id="ib-tr">${PS_SVG.tr}</b>Weather</span>`+
    `<span class="ci"><b class="ps sh" id="ib-l3">L3</b>Sound</span>`+
    `<span class="ci"><b class="ps sh" id="ib-opt">OPT</b>Start</span>`
   :`<span class="ci"><b class="kb">←/→</b>Select</span>`+
    `<span class="ci"><b class="kb">Enter</b>Confirm / Fly</span>`+
    `<span class="ci"><b class="kb">N</b>Time</span>`+
    `<span class="ci"><b class="kb">M</b>Weather</span>`+
    `<span class="ci"><b class="kb">T</b>Assist</span>`+
    `<span class="ci"><b class="kb">U</b>Quality</span>`+
    `<span class="ci"><b class="kb">V</b>Sound</span>`+
    `<span class="ci"><b class="kb">F</b>Fullscreen</span>`
 }else{
  cMenu.hidden=true
  cTop.hidden=cLeft.hidden=rDock.hidden=false
  if(inputMode==='pad'){
   // Top Edge: World, Time, Weather, HUD, Camera & Menu controls
   cTop.innerHTML=
    `<span class="ci"><b class="ps dp" id="ib-dpu">↑</b>Time</span>`+
    `<span class="ci"><b class="ps dp" id="ib-dpr">→</b>Weather</span>`+
    `<span class="ci"><b class="ps dp" id="ib-dpd">↓</b>HUD</span>`+
    `<span class="ci"><b class="ps dp" id="ib-dpl">←</b>Assist</span>`+
    `<span class="ci"><b class="ps tr" id="ib-tr">${PS_SVG.tr}</b>Cam</span>`+
    `<span class="ci"><b class="ps sh" id="ib-l3">L3</b>Snd</span>`+
    `<span class="ci"><b class="ps sh" id="ib-sh">SHR</b>Rst</span>`+
    `<span class="ci"><b class="ps sh" id="ib-opt">OPT</b>Menu</span>`
   // Left Edge: Steering, Turn/Pitch, Rudder & Free-Look
   cLeft.innerHTML=
    `<span class="ci"><b class="ps st" id="ib-ls">L</b>Turn / Pitch</span>`+
    `<span class="ci"><b class="ps sh" id="ib-l1">L1</b><b class="ps sh" id="ib-r1">R1</b>Rudder</span>`+
    `<span class="ci"><b class="ps st" id="ib-rs">R</b>Free Look</span>`
   // Right Edge: Thrust, Boost, Flap & Brake (paired beside minimal #thrHud line!)
   cRight.innerHTML=
    `<span class="ci">Thrust<b class="ps sh" id="ib-l2">L2</b><b class="ps sh" id="ib-r2">R2</b></span>`+
    `<span class="ci">Boost<b class="ps x" id="ib-x">${PS_SVG.x}</b></span>`+
    `<span class="ci">Flap<b class="ps sq" id="ib-sq">${PS_SVG.sq}</b></span>`+
    `<span class="ci">Brake<b class="ps o" id="ib-o">${PS_SVG.o}</b></span>`
  }else{
   // Top Edge (Keyboard)
   cTop.innerHTML=
    `<span class="ci"><b class="kb" id="kb-n">N</b>Time</span>`+
    `<span class="ci"><b class="kb" id="kb-m">M</b>Weather</span>`+
    `<span class="ci"><b class="kb" id="kb-h">H</b>HUD</span>`+
    `<span class="ci"><b class="kb" id="kb-t">T</b>Assist</span>`+
    `<span class="ci"><b class="kb" id="kb-c">C</b>Cam</span>`+
    `<span class="ci"><b class="kb" id="kb-u">U</b>Qual</span>`+
    `<span class="ci"><b class="kb" id="kb-v">V</b>Snd</span>`+
    `<span class="ci"><b class="kb" id="kb-bk">Bksp</b>Rst</span>`+
    `<span class="ci"><b class="kb" id="kb-p">P</b>Menu</span>`
   // Left Edge (Keyboard)
   cLeft.innerHTML=
    `<span class="ci"><b class="kb" id="kb-ws">W/S</b>Pitch</span>`+
    `<span class="ci"><b class="kb" id="kb-ad">A/D</b>Turn</span>`+
    `<span class="ci"><b class="kb" id="kb-qe">Q/E</b>Rudder</span>`+
    `<span class="ci"><b class="kb" id="kb-lk">I/J/K/L</b>Look</span>`
   // Right Edge (Keyboard)
   cRight.innerHTML=
    `<span class="ci">Thrust<b class="kb" id="kb-ud">↑/↓</b></span>`+
    `<span class="ci">Boost<b class="kb" id="kb-sh">Shift</b></span>`+
    `<span class="ci">Flap<b class="kb" id="kb-g">G</b></span>`+
    `<span class="ci">Brake<b class="kb" id="kb-b">B</b></span>`
  }
 }
 syncCtrlBarVisibility()
}

function syncCtrlBarVisibility(){
 const cTop=$('ctrlTop'),cLeft=$('ctrlLeft'),rDock=$('rightDock'),cMenu=$('ctrlMenu')
 if(inputMode==='touch'){
  cTop.hidden=cLeft.hidden=rDock.hidden=cMenu.hidden=true
  return
 }
 const hideCinema=playing&&hudMode===2&&ctrlBarWake<=0
 for(const el of [cTop,cLeft,rDock])el.classList.toggle('cinema',hideCinema)
}

function setInputMode(mode){
 if(inputMode===mode)return
 inputMode=mode
 document.body.classList.toggle('mode-touch',mode==='touch')
 document.body.classList.toggle('mode-pad',mode==='pad')
 document.body.classList.toggle('mode-kbd',mode==='kbd')
 $('touch').hidden=mode!=='touch'
 $('hint').textContent=mode==='pad'
  ?'PlayStation Controller connected  ·  Use D-Pad / Left Stick & ✕ to control everything without touching the screen'
  :mode==='kbd'
  ?'Keyboard active  ·  Enter to fly · M Weather · N Time · H HUD · C Camera · V Sound · P Menu'
  :'Touch joystick pitch & bank  ·  Right slider throttle  ·  Tap ☁ Weather · ☀ Time'
 wakeCtrlBar()
 renderCtrlBar()
 syncMenuFocus()
}

// Initialize input mode classes immediately
document.body.classList.add('mode-'+inputMode)
$('touch').hidden=inputMode!=='touch'
$('hint').textContent=mobile
 ?'Touch screen for touch controls  ·  Connect PlayStation controller or Keyboard anytime'
 :'Enter / Space to fly · W/S Pitch · A/D Bank · ↑/↓ Throttle · M Weather · N Time · H HUD · C Camera'
renderCtrlBar()

window.addEventListener('pointerdown',e=>{
 const onFsBtn=!!e.target?.closest?.('#fs,#fsMenu')
 if((!onFsBtn||!pad)&&(e.pointerType==='touch'||(mobile&&e.pointerType!=='')))setInputMode('touch')
 // If user previously enabled fullscreen (or on mobile in-flight) and Android dropped immersive mode
 // (e.g. after notification shade / screen recorder / reload), re-enter edge-to-edge fullscreen seamlessly!
 if(mobile&&playing&&wantFs&&!getFsEl()&&!onFsBtn&&e.target?.id!=='pause'){
  enterFullscreenQuiet()
 }
},{passive:true})
window.addEventListener('gamepadconnected',()=>{setInputMode('pad');message('PlayStation Controller Connected',2.4)})

function run(on){
 if(document.activeElement instanceof HTMLElement)document.activeElement.blur()
 $('clean').hidden=$('camera').hidden=!on
 playing=on;started=true;$('hud').hidden=!on;$('pause').hidden=!on;$('menu').hidden=on;$('reset').hidden=false;$('fly').textContent='Resume  →'
 menuIdx=0
 applyHudMode()
 renderCtrlBar()
 syncMenuFocus()
 joy.x=joy.y=0;$('stick').style.margin='0';Object.keys(keys).forEach(k=>keys[k]=false)
 touchBoost=touchBrake=false;$('boost').classList.remove('on');$('brake').classList.remove('on')
 sfx.setRunning(on)
 if(on)hud.resize()
}
$('fly').onclick=()=>{if(mobile&&wantFs&&!getFsEl())enterFullscreenQuiet();run(true)}
$('reset').onclick=()=>{if(mobile&&wantFs&&!getFsEl())enterFullscreenQuiet();reset();run(true)}
$('pause').onclick=()=>run(false)

async function requestImmersiveFs(){
 const el=document.documentElement
 if(el.requestFullscreen){
  try{await el.requestFullscreen({navigationUI:'hide'})}
  catch{await el.requestFullscreen()}
 }else if(el.webkitRequestFullscreen){
  el.webkitRequestFullscreen()
 }
 if(mobile)try{await screen.orientation.lock('landscape')}catch{}
}
async function enterFullscreenQuiet(){
 try{await requestImmersiveFs()}catch{}
 settleResize()
}
async function fullscreen(){
 try{
  if(getFsEl()){
   wantFs=false;virtualFull=false
   await (document.exitFullscreen?.()||document.webkitExitFullscreen?.())
   settleResize()
   return
  }
  wantFs=true
  await requestImmersiveFs()
 }catch{
  if(mobile)virtualFull=!virtualFull
  else $('fs').title='Fullscreen unavailable here'
 }
 settleResize()
}
document.onfullscreenchange=document.onwebkitfullscreenchange=()=>{
 if(!getFsEl()){try{screen.orientation.unlock()}catch{}}
 settleResize()
}
$('fs').onclick=$('fsMenu').onclick=fullscreen

$('boost').onpointerdown=e=>{e.preventDefault();setInputMode('touch');touchBoost=true;$('boost').classList.add('on')}
$('boost').onpointerup=$('boost').onpointercancel=$('boost').onpointerleave=()=>{touchBoost=false;$('boost').classList.remove('on')}
$('brake').onpointerdown=e=>{e.preventDefault();setInputMode('touch');touchBrake=true;$('brake').classList.add('on')}
$('brake').onpointerup=$('brake').onpointercancel=$('brake').onpointerleave=()=>{touchBrake=false;$('brake').classList.remove('on')}
$('flap').onclick=toggleFlaps

// Full Keyboard Control (Every setting & flight control accessible without touching the screen!)
onkeydown=e=>{
 setInputMode('kbd')
 keys[e.code]=true
 wakeCtrlBar()
 if(e.repeat)return
 if(e.code==='KeyF')fullscreen()
 if(e.code==='KeyM')cycleWeather()
 if(e.code==='KeyN')cycleTime()
 if(e.code==='KeyT')setAssist(!flight.assist)
 if(e.code==='KeyV')toggleSound()
 if(e.code==='KeyU'||(e.code==='KeyQ'&&!playing))cycleQuality()
 if(!playing){
  const active=getMenuButtons()
  if(e.code==='ArrowRight'||e.code==='KeyD'||e.code==='Tab'){
   e.preventDefault();menuIdx=(menuIdx+1)%max(1,active.length);syncMenuFocus();return
  }
  if(e.code==='ArrowLeft'||e.code==='KeyA'){
   e.preventDefault();menuIdx=(menuIdx-1+max(1,active.length))%max(1,active.length);syncMenuFocus();return
  }
  if(['Enter','Space'].includes(e.code)&&active.length){
   e.preventDefault();active[menuIdx]?.click();syncMenuFocus();return
  }
  if(e.code==='KeyP'&&!$('fly').disabled){run(true);return}
 }else{
  if(['KeyP','Escape'].includes(e.code)){e.preventDefault();run(false);return}
  if(e.code==='KeyC')cycle()
  if(e.code==='KeyR'){orbitYaw=orbitPitch=orbitHold=0}
  if(e.code==='KeyH')toggleHud()
  if(e.code==='KeyG')toggleFlaps()
  if(e.code==='Backspace'){e.preventDefault();reset()}
 }
}
onkeyup=e=>{keys[e.code]=false}
onfocus=()=>settleResize()
onblur=()=>{if(playing)run(false)}
document.onvisibilitychange=()=>{if(document.hidden&&playing)run(false);else if(!document.hidden)settleResize()}

for(const el of [$('pad'),$('power')]){
 function move(e){
  if(!el.hasPointerCapture(e.pointerId))return
  let b=el.getBoundingClientRect(),x=e.clientX-b.left-b.width/2,y=e.clientY-b.top-b.height/2
  if(rotated)[x,y]=[y,-x]
  if(el===$('pad')){const f=max(42,hypot(x,y));joy.x=x/f;joy.y=-y/f;$('stick').style.margin=(-joy.y*40)+'px 0 0 '+(joy.x*40)+'px'}
  else gas=clamp(.5-y/98)
 }
 el.onpointerdown=e=>{if(e.pointerType==='touch')setInputMode('touch');el.setPointerCapture(e.pointerId);move(e)}
 el.onpointermove=move
 el.onlostpointercapture=()=>{if(el===$('pad')){joy.x=joy.y=0;$('stick').style.margin='0'}}
}

let lookId=null,lookX=0,lookY=0
$('hud').onpointerdown=e=>{
 if(e.target!==$('hud'))return
 if(e.pointerType==='touch')setInputMode('touch')
 lookId=e.pointerId;lookX=e.clientX;lookY=e.clientY
 $('hud').setPointerCapture(lookId)
}
$('hud').onpointermove=e=>{
 if(e.pointerId!==lookId)return
 let dx=e.clientX-lookX,dy=e.clientY-lookY
 lookX=e.clientX;lookY=e.clientY
 if(rotated)[dx,dy]=[dy,-dx]
 orbitYaw=clamp(orbitYaw+dx*.0055,-PI*.95,PI*.95)
 orbitPitch=clamp(orbitPitch+dy*.0048,-.95,1.05)
 orbitHold=1.8
}
$('hud').onpointerup=$('hud').onpointercancel=$('hud').onlostpointercapture=e=>{
 if(e.pointerId===lookId)lookId=null
}

function cycle(){
 view=(view+1)%4
 orbitYaw=orbitPitch=orbitHold=0
 aircraft.setCockpit(view===1)
 wakeCtrlBar()
 message('Camera  ·  '+CAM_NAMES[view],1.8)
}
$('camera').onclick=cycle
$('clean').onclick=toggleHud

let pad=null
const dead=x=>abs(x)>.11?x:0,button=i=>pad?.buttons?.[i]?.value||0
const prevPad={}

function pollController(dt){
 const pads=navigator.getGamepads?.()||[]
 pad=null
 for(let i=0;i<pads.length;i++)if(pads[i]&&pads[i].connected){pad=pads[i];break}
 if(!pad)return

 // Auto-switch to PlayStation Controller HUD when any stick or button is touched
 const isStd=pad.mapping==='standard'||(pad.axes?.length||0)<=4
 const rStickX=pad.axes?.[2]||0
 const rStickY=isStd?(pad.axes?.[3]||0):(pad.axes?.[5]||0)
 let anyInput=false
 for(let i=0;i<min(16,pad.buttons.length);i++)if(pad.buttons[i]?.value>.25){anyInput=true;break}
 if(!anyInput&&(abs(pad.axes?.[0]||0)>.22||abs(pad.axes?.[1]||0)>.22||(isStd&&hypot(rStickX,rStickY)>.25)))anyInput=true
 if(anyInput){
  if(inputMode!=='pad')setInputMode('pad')
  ctrlBarWake=max(ctrlBarWake,.8)
  syncCtrlBarVisibility()
 }

 // Support both W3C standard buttons[12..15] AND Android Bluetooth HID axes[6]/axes[7] D-Pad!
 const ax6=pad.axes?.length>=8?pad.axes[6]:0,ax7=pad.axes?.length>=8?pad.axes[7]:0
 const lx=pad.axes?.[0]||0
 const now={
  x:button(0)>.45,
  o:button(1)>.45,
  sq:button(2)>.45,
  tr:button(3)>.45,
  l1:button(4)>.45,
  r1:button(5)>.45,
  l2:button(6)>.2,
  r2:button(7)>.2,
  sh:button(8)>.45,
  opt:button(9)>.45,
  l3:button(10)>.45,
  r3:button(11)>.45,
  up:button(12)>.45||ax7<-.55,
  dn:button(13)>.45||ax7>.55,
  lt:button(14)>.45||ax6<-.55||(!playing&&lx<-.62),
  rt:button(15)>.45||ax6>.55||(!playing&&lx>.62),
 }
 const edge=k=>now[k]&&!prevPad[k]

 if(!playing){
  const active=getMenuButtons()
  if(edge('rt')&&active.length){menuIdx=(menuIdx+1)%active.length;syncMenuFocus()}
  if(edge('lt')&&active.length){menuIdx=(menuIdx-1+active.length)%active.length;syncMenuFocus()}
  if(edge('x')&&active.length){active[menuIdx]?.click();syncMenuFocus()}
  if(edge('opt')&&!$('fly').disabled)run(true)
  if(edge('o')&&started&&!$('fly').disabled)run(true)
  if(edge('up'))cycleTime()
  if(edge('tr'))cycleWeather()
  if(edge('l3'))toggleSound()
 }else{
  if(edge('opt'))run(false)
  if(edge('sq'))toggleFlaps()
  if(edge('tr'))cycle()
  if(edge('up'))cycleTime()
  if(edge('rt'))cycleWeather()
  if(edge('dn'))toggleHud()
  if(edge('lt'))setAssist(!flight.assist)
  if(edge('l3'))toggleSound()
  if(edge('r3')){orbitYaw=orbitPitch=orbitHold=0;message('Camera centered',1.2)}
  if(edge('sh'))reset()
 }

 // Live active glow on PlayStation icons in #ctrlBar
 if(inputMode==='pad'){
  const hi=(id,on)=>$(id)?.classList.toggle('act',!!on)
  hi('ib-ls',hypot(pad.axes?.[0]||0,pad.axes?.[1]||0)>.18)
  hi('ib-rs',hypot(rStickX,rStickY)>.18||now.r3)
  hi('ib-x',now.x);hi('ib-o',now.o);hi('ib-sq',now.sq);hi('ib-tr',now.tr)
  hi('ib-l1',now.l1);hi('ib-r1',now.r1);hi('ib-l2',now.l2);hi('ib-r2',now.r2)
  hi('ib-dpu',now.up);hi('ib-dpd',now.dn);hi('ib-dpl',now.lt);hi('ib-dpr',now.rt)
  hi('ib-l3',now.l3);hi('ib-sh',now.sh);hi('ib-opt',now.opt)
 }
 Object.assign(prevPad,now)

 // Gamepad Right-Stick free-look (lets you look straight down at the clouds below!)
 const rx=dead(rStickX),ry=dead(rStickY)
 if(rx||ry){
  orbitYaw=clamp(orbitYaw+rx*dt*2.2,-PI*.95,PI*.95)
  orbitPitch=clamp(orbitPitch+ry*dt*1.85,-.95,1.12)
  orbitHold=1.6
 }
}

function swimStep(dt,roll,liftInput){
 yaw+=roll*dt*.65;bank+=(roll*.65-bank)*dt*2.4
 gamma+=((liftInput*.55+.12)-gamma)*dt*2.1
 spd=clamp(spd+dt*(gas*2.8-.085*spd),4,45)
 P.x+=dt*spd*sin(yaw)*cos(gamma);P.y+=dt*spd*sin(gamma);P.z-=dt*spd*cos(yaw)*cos(gamma)
 pitch+=(gamma-pitch)*dt*3.2
 const bed=height(P.x,P.z)
 if(P.y<bed+2.0){P.y=bed+2.0;gamma=max(gamma,0)}
 if(P.y>-.55){
  underwater=false
  const fast=spd>30
  flight.reset(P.x,fast?2.0:1.45,P.z,yaw,fast?spd:0)
  if(fast)flight.vel.y=6.5
  message(fast?'Breached out of the water!':'Floating on water  ·  Throttle up & pull back to lift off',5)
 }
}
function dive(){
 underwater=true;spd=flight.vel.length()*.58;gamma=flight.gamma*.4;yaw=flight.yaw;pitch=flight.pitch;bank=flight.bank
 P.y=-1.2;message('Underwater  ·  Explore the fish & reefs, pull back to surface',6)
}

function step(dt){
 const shape=x=>Math.sign(x)*Math.pow(abs(x),1.24)
 let roll=shape(clamp(joy.x+dead(pad?.axes?.[0]||0)+(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0),-1,1))
 const liftInput=shape(clamp(-joy.y+dead(pad?.axes?.[1]||0)+(keys.KeyW?1:0)-(keys.KeyS?1:0),-1,1))
 const rudder=clamp(rudderTouch+(keys.KeyE?1:0)-(keys.KeyQ?1:0)+button(5)-button(4),-1,1)
 // PlayStation Cross (button 0) = Boost in flight; Circle (button 1) = Brake in flight!
 const boost=!!(keys.ShiftLeft||keys.ShiftRight||button(0)>.45||touchBoost)
 const brake=!!(keys.KeyB||button(1)>.45||touchBrake)
 activeBoost=boost;activeBrake=brake
 const thrDelta=(keys.ArrowUp||keys.Equal?1:0)-(keys.ArrowDown||keys.Minus?1:0)+button(7)-button(6)
 gas=clamp(gas+dt*.58*thrDelta)
 clock+=dt
 if(underwater){swimStep(dt,roll,liftInput);return}

 // Gentle runway localizer alignment on final approach when Assist is On & stick neutral
 if(flight.assist&&!flight.onGround&&abs(roll)<.12&&gas<.55){
  const wx=P.x-L*Math.round(P.x/L),wz=P.z-L*Math.round(P.z/L),aglNow=P.y-surfaceAt(P.x,P.z)
  if(aglNow<145&&abs(wx-865)<115){
   const southApp=wz>-2750&&wz<-1050,northApp=wz<-3950&&wz>-5650
   const targetYaw=southApp?0:northApp?PI:null
   if(targetYaw!==null){
    const hErr=atan2(sin(yaw-targetYaw),cos(yaw-targetYaw))
    if(abs(hErr)<.35){
     const dirSign=southApp?1:-1
     const latCmd=clamp((865-wx)*dirSign*.0065,-.22,.22)
     roll=clamp(roll+clamp(latCmd-hErr*.9,-.25,.25),-1,1)
    }
   }
  }
 }

 const prevZ=P.z,prevY=P.y
 flight.gas=gas
 const events=flight.step(dt,{pitch:liftInput,roll,yaw:rudder,trim:(keys.KeyZ?1:0)-(keys.KeyX?1:0),flaps,brake,boost})
 spd=flight.vel.length();yaw=flight.yaw;pitch=flight.pitch;bank=flight.bank;gamma=flight.gamma;rolling=flight.onGround
 for(const e of events){
  if(e.type==='ditch'){dive();return}
  if(e.type==='scrape')message('Terrain skid  ·  Guardian levelled wings, throttle up to climb',3.5)
  if(e.type==='airborne'){message('Airborne  ·  Pull up or Boost to soar above the cloud sea!',2.8)}
  if(e.type==='touchdown'){
   sfx.touchdown(e.sink,false);aircraft.spawnTouchdownSmoke(flight.vel)
   message(e.sink<1.6?'Butter landing!  ·  Hold Brake to stop':e.sink<3.6?'Smooth touchdown  ·  Hold Brake to slow down':'Firm landing  ·  Touchdown absorbed safely',3.4)
  }
  if(e.type==='splash'){
   sfx.touchdown(e.sink,true)
   message('Amphibious water landing!  ·  Water-taxi or open full throttle to lift off',3.6)
  }
 }
 if(prevY<1580&&P.y>=1580&&clock-highNotice>22){
  highNotice=clock
  message('Above the 3D Cloud Sea!  ·  Look down to view the clouds beneath you',3.8)
 }
 const g=!free&&gates[gate]
 if(g&&(prevZ-g.z)*(P.z-g.z)<=0&&P.distanceTo(g)<92){
  gate++;sfx.chime()
  message(gate===8?'Alpine Passage complete!  ·  Enjoy free flight':'Ring '+gate+' / 8   ·   Clear')
 }
}

const forward=new V(),right=new V(),camOffset=new V(),camTarget=new V()
const camEu=new T.Euler(),camQ=new T.Quaternion()
const camFrustum=new T.Frustum(),projScreenMat=new T.Matrix4(),cloudSphere=new T.Sphere()
let smoothG=1,fpsFrames=0,fpsElapsed=0,liveFps=60,lowFpsStreak=0
let wxState={rain:0,snow:0,wetness:0,snowCover:0,overcast:0,flash:0}

function draw(t){
 const [vpW,vpH]=measureViewport()
 if(vpW!==lastVpW||vpH!==lastVpH)resize()
 const rawDt=last?(t-last)/1000:.016
 const dt=isFinite(rawDt)?min(.1,max(.0001,rawDt)):.016
 last=t

 if(rawDt>0&&rawDt<1){
  fpsFrames++;fpsElapsed+=rawDt
  if(fpsElapsed>=.25){
   liveFps=Math.round(fpsFrames/fpsElapsed)
   fpsFrames=0;fpsElapsed=0
   const el=$('fps')
   el.textContent=liveFps+' FPS'
   el.style.color=liveFps>=50?'#7dffbe':liveFps>=30?'#ffd66b':'#ff8b7b'
  }
 }

 let groundY=height(P.x,P.z),surfY=surfaceAt(P.x,P.z),agl=max(0,P.y-surfY)
 updateSky(dt,agl)
 pollController(dt)

 // Keyboard I/J/K/L free-look camera + active keycap glow
 const kLookX=(keys.KeyL?1:0)-(keys.KeyJ?1:0),kLookY=(keys.KeyK?1:0)-(keys.KeyI?1:0)
 const padStd=!pad||pad.mapping==='standard'||(pad.axes?.length||0)<=4
 const padLookActive=!!pad&&(abs(pad.axes?.[2]||0)>.11||abs(padStd?(pad.axes?.[3]||0):(pad.axes?.[5]||0))>.11)
 if(kLookX||kLookY){
  orbitYaw=clamp(orbitYaw+kLookX*dt*2.0,-PI*.95,PI*.95)
  orbitPitch=clamp(orbitPitch+kLookY*dt*1.75,-.95,1.12)
  orbitHold=1.6
 }else if(lookId===null&&!padLookActive){
  if(orbitHold>0)orbitHold-=dt
  else{
   const decay=exp(-dt*2.4)
   orbitYaw*=decay;orbitPitch*=decay
   if(abs(orbitYaw)<.002)orbitYaw=0
   if(abs(orbitPitch)<.002)orbitPitch=0
  }
 }

 if(inputMode==='kbd'&&playing){
  const kh=(id,on)=>$(id)?.classList.toggle('act',!!on)
  kh('kb-ws',keys.KeyW||keys.KeyS);kh('kb-ad',keys.KeyA||keys.KeyD||keys.ArrowLeft||keys.ArrowRight)
  kh('kb-qe',keys.KeyQ||keys.KeyE);kh('kb-ud',keys.ArrowUp||keys.ArrowDown||keys.Equal||keys.Minus)
  kh('kb-sh',keys.ShiftLeft||keys.ShiftRight);kh('kb-b',keys.KeyB);kh('kb-g',flaps)
  kh('kb-c',keys.KeyC);kh('kb-lk',kLookX||kLookY);kh('kb-m',keys.KeyM);kh('kb-n',keys.KeyN)
  kh('kb-h',keys.KeyH);kh('kb-t',keys.KeyT);kh('kb-u',keys.KeyU);kh('kb-v',keys.KeyV)
  kh('kb-bk',keys.Backspace);kh('kb-p',keys.KeyP||keys.Escape)
 }

 if(ctrlBarWake>0){
  ctrlBarWake-=dt
  if(ctrlBarWake<=0)syncCtrlBarVisibility()
 }

 if(playing){
  acc=min(acc+dt,.15)
  while(acc>=1/100){step(.01);acc-=.01}
  groundY=height(P.x,P.z);surfY=surfaceAt(P.x,P.z);agl=max(0,P.y-surfY)
  sfx.update({
   gas,boost:activeBoost,ias:underwater?spd:flight.ias,
   gload:flight.gload,stall:flight.stall,
   onGround:flight.onGround,onWater:flight.onWater,underwater,
   rain:wxState.rain,
  })
  notice-=dt;$('tip').hidden=notice<=0
  $('lever').style.marginTop=(.5-gas)*98+'px'
  if(inputMode!=='touch'){
   const thrVal=Math.round((activeBoost?max(gas,1):gas)*100)
   const pctEl=$('thrPct'),fillEl=$('thrFill')
   pctEl.textContent=thrVal+'%'
   pctEl.classList.toggle('bst',activeBoost)
   fillEl.style.height=thrVal+'%'
   fillEl.classList.toggle('bst',activeBoost)
  }
  if(hudMode!==2&&(clock-lastHud>.09||clock<lastHud)){
   lastHud=clock
   const kmh=Math.round((underwater?spd:flight.ias)*3.6),altM=Math.round(P.y)
   const warn=!underwater&&flight.airborne&&(flight.stall>.06||flight.alpha>.27)
   if(hudMode===1){
    $('stats').innerHTML=kmh+' <span>KM/H</span>　·　'+altM+' <span>M</span>'
     +(P.y>1580?' <b class="pill ok">ABOVE CLOUDS</b>':'')
     +(flaps?' <b class="pill ok">FLAP</b>':'')
     +(warn?'　<em>STALL</em>':'')
   }else{
    const vs=underwater?0:flight.vel.y
    const aglTag=!underwater&&agl<350?`　<b class="pill${agl<35?' ok':''}">${Math.round(agl)}M AGL</b>`:(!underwater&&P.y>1580?'　<b class="pill ok">ABOVE CLOUDS</b>':'')
    const badges=(flaps?'<b class="pill ok">FLAP</b>':'')
     +(activeBrake?'<b class="pill">BRAKE</b>':'')
     +(activeBoost?'<b class="pill ok">BOOST</b>':'')
     +(!flight.assist&&abs(flight.trim)>.03?`<b class="pill">TRIM ${flight.trim>0?'+':''}${Math.round(flight.trim*100)}%</b>`:'')
     +(flight.guard>.18?'<b class="pill ok">GUARD</b>':'')
    const hdgDeg=((Math.round(yaw*180/PI)%360)+360)%360
    const hdgStr=String(hdgDeg||360).padStart(3,'0')+'°'
    const g=!free&&gates[gate]
    let navLine
    if(g){
     const a=atan2(g.x-P.x,P.z-g.z)-yaw,b=atan2(sin(a),cos(a))
     navLine=hdgStr+' · '+(abs(b)<.06?'◇':b>0?'▶':'◀')+' Ring '+(gate+1)+'/8 · '+(P.distanceTo(g)/1000).toFixed(1)+' km '+(g.y>P.y?'↑':'↓')+Math.round(abs(g.y-P.y))+'m'
    }else{
     const wx=P.x-L*Math.round(P.x/L),wz=P.z-L*Math.round(P.z/L),rDist=hypot(wx-865,wz+3350)
     if(landing||rDist<3200){
      navLine=rolling
       ?(flight.onWater?'Water taxi':'Runway 36 · '+Math.round(spd*3.6)+' km/h'+(activeBrake?' · BRK':''))
       :hdgStr+' · Rwy '+(rDist/1000).toFixed(1)+' km · '+Math.round(agl)+'m AGL'
     }else{
      navLine=hdgStr+' · '+atmosphere.weather.name+' · '+TIMES[timeMode].name
     }
    }
    $('stats').innerHTML=kmh+' <span>KM/H</span>　'+altM+' <span>M</span>'+aglTag
     +'<br>'+(vs>=0?'+':'')+vs.toFixed(1)+' <span>M/S</span>　'+flight.gload.toFixed(1)+' <span>G</span>　'+Math.round(gas*100)+'<span>% THR</span>'
     +'<small class="nav">'+navLine+'</small>'
     +(badges?badges:'')
     +(warn?'<br><em>STALL — ease nose down</em>':'')
   }
   if(warn)sfx.stallBeep()
  }
  hud.drawRadar({pos:P,yaw,gate,free:free||landing,wind:flight.wind,clock,visible:hudMode===0})
 }

 const wantFov=(view===1?baseFov+6:baseFov)+(playing?clamp((spd-70)/6.5,0,14):0)
 if(abs(cam.fov-wantFov)>.05){cam.fov+=(wantFov-cam.fov)*min(1,dt*2.5);cam.updateProjectionMatrix()}
 craft.position.copy(P)
 if(underwater)craft.rotation.set(pitch,-yaw,-bank,'YXZ');else craft.quaternion.copy(flight.q)
 craft.visible=true
 aircraft.animate({
  dt,clock,playing,gas,elevator:flight.elevator,aileron:flight.aileron,rudder:flight.rudder,
  flapsDown:flaps,gload:flight.gload,ias:flight.ias,night:daylight.night,dusk:skyUniforms.dusk.value,
  agl,onWater:flight.onWater,underwater,vel:flight.vel,
 })

 // Smooth vibration-free camera tracking (zero rain/snow camera shake!)
 smoothG+=(clamp(flight.gload,-1.2,4.2)-smoothG)*min(1,dt*5.5)
 camYaw+=atan2(sin(yaw-camYaw),cos(yaw-camYaw))*(1-exp(-dt*5.8))
 camPitch+=(clamp(pitch,-1.25,1.25)-camPitch)*(1-exp(-dt*5.2))
 const preview=!started

 if(!preview&&view===1){
  camOffset.copy(aircraft.cockpitEye)
  camOffset.y-=clamp((smoothG-1)*.022,-.035,.048)
  camOffset.applyQuaternion(craft.quaternion).add(P)
  cam.position.copy(camOffset)
  cam.quaternion.copy(craft.quaternion)
  camEu.set(-.035-orbitPitch*.82,-orbitYaw*.95,0,'YXZ')
  cam.quaternion.multiply(camQ.setFromEuler(camEu))
 }else if(!preview&&view===3){
  camOffset.set(2.58,.54,-.30).applyQuaternion(craft.quaternion).add(P)
  cam.position.copy(camOffset)
  cam.quaternion.copy(craft.quaternion)
  camEu.set(-.06-orbitPitch*.6,0.70-orbitYaw*.75,0,'YXZ')
  cam.quaternion.multiply(camQ.setFromEuler(camEu))
 }else{
  const lookYaw=camYaw+orbitYaw
  // Unified lookPitch: orbitPitch > 0 (K / Right-Stick Down) raises chase cam above aircraft to look steeply DOWN at the cloud sea!
  const lookPitch=clamp(camPitch*.74-orbitPitch,-1.24,1.24)
  forward.set(sin(lookYaw),0,-cos(lookYaw));right.set(cos(lookYaw),0,sin(lookYaw))
  const d=preview?15.5:((cam.aspect<1?16.2/cam.aspect**.44:11.6)*(view===2?1.78:1))
  const gCushion=playing?clamp((smoothG-1)*.32,-.40,.75):0
  const turnLead=playing?clamp(-bank*.85,-1.2,1.2)*cos(orbitYaw):0
  cam.position.copy(P)
   .addScaledVector(forward,-d*cos(lookPitch))
   .addScaledVector(right,preview?-9.5:turnLead*.8)
  cam.position.y+=(view===2?4.5:3.4)-d*sin(lookPitch)-gCushion
  const lead=max(0,cos(orbitYaw))
  camTarget.copy(P).addScaledVector(forward,preview?8:11*lead).addScaledVector(right,preview?-5.5:turnLead*1.4)
  camTarget.y+=(1.05+1.0*lead)+9*sin(camPitch*.7)*lead-gCushion*.32
  if(preview&&!landing&&cam.aspect<1){
   cam.position.copy(P).addScaledVector(forward,-36).addScaledVector(right,-11);cam.position.y+=9.5
   camTarget.copy(P);camTarget.y-=1.5
  }
  cam.position.y=max(cam.position.y,underwater?groundY+1.2:surfY+1.05)
  cam.lookAt(camTarget)
  cam.rotateZ(-bank*.20*cos(orbitYaw))
 }
 cam.updateMatrixWorld()
 projScreenMat.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
 camFrustum.setFromProjectionMatrix(projScreenMat)

 sky.position.copy(cam.position)
 const under=max(groundY,0)
 sun.target.position.set(P.x,P.y-under>260?P.y:under,P.z)
 sun.position.copy(sun.target.position).addScaledVector(daylight.lightDir,900)
 ring.visible=!free&&hudMode!==2&&!!gates[gate]&&!preview
 if(ring.visible)ring.position.copy(gates[gate])
 for(const {t:tileMesh,i,j} of tiles){
  tileMesh.position.set((Math.round(P.x/L)+i)*L,0,(Math.round(P.z/L)+j)*L)
  const near=max(abs(P.x-tileMesh.position.x),abs(P.z-tileMesh.position.z))<L*.52
  tileMesh.geometry=near?land:farLand
 }
 surface.position.set(P.x,0,P.z)
 craftPosUniform.value.copy(P)
 timeUniform.value=clock

 atmosphere.breathe(dt)
 wxState=weatherFX.update({
  dt,clock:playing?clock:t*.001,camPos:cam.position,craftVel:playing?flight.vel:null,
  windVec:flight.wind,weatherState:atmosphere.weather,height,daylight,underwater:P.y<0,
 })
 surfaceWeatherUniform.value.set(wxState.snowCover,wxState.wetness)

 const limit=quality===2?9000:16000
 const flashNow=wxState.flash
 const baseCloudSteps=quality===2?16:quality===1?(mobile?34:44):(mobile?26:34)
 let visibleClouds=0
 for(const c of clouds){
  let dx=c.x+clock*(5.5+c.y*.002)-P.x,dz=c.z+clock*1.8-P.z
  dx-=Math.round(dx/L)*L;dz-=Math.round(dz/L)*L
  const len=hypot(dx,dz)
  if(len>=limit){c.obj.visible=false;continue}
  const wx=P.x+dx,wy=c.y+sin(clock*.041+c.x)*10,wz=P.z+dz
  cloudSphere.center.set(wx,wy,wz);cloudSphere.radius=c.size*.88
  if(!camFrustum.intersectsSphere(cloudSphere)){c.obj.visible=false;continue}
  c.obj.visible=true
  visibleClouds++
  c.obj.position.set(wx,wy,wz)
  const u=c.obj.material.uniforms
  u.fade.value=clamp((limit-len)/2600)*exp(-len*.000048)
  u.steps.value=Math.round(baseCloudSteps*clamp(c.size/max(len,1)*1.7,.38,1))
  u.flashBoost.value=flashNow>.01?flashNow*exp(-hypot(wx-lightningPosUniform.value.x,wz-lightningPosUniform.value.z)*.00045):0
 }

 deck.position.x=Math.round(P.x/512)*512;deck.position.z=Math.round(P.z/512)*512
 // Keep cloud sea richly visible from above (y > 1,350m) AND from below, softening gently only right at plane crossing!
 deckMat.uniforms.fade.value=clamp(abs(cam.position.y-1200)/210,.18,1)

 settlements.position.set(Math.round(P.x/L)*L,0,Math.round(P.z/L)*L)
 for(let i=0;i<rotors.length;i++)rotors[i].rotation.z+=dt*(.14+atmosphere.weather.wind*.06)
 const breeze=atmosphere.weather.wind
 windUniform.value.set(breeze*.12,breeze)
 world.update({dt,clock:playing?clock:t*.001,playerPos:P,windVec:flight.wind,windSpeed:breeze,night:daylight.night,dusk:skyUniforms.dusk.value,wetness:wxState.wetness})
 smoke();skyLife(playing?clock:t*.001,P.x,P.z,L,P.y);meadow(P.x,P.z,P.y-max(groundY,0),quality!==2)

 const shadowAgl=P.y-groundY
 planeShadow.position.set(P.x+shadowAgl*.55,groundY+1.6,P.z+shadowAgl*.22)
 const shadowScale=7+shadowAgl*.035
 planeShadow.scale.set(shadowScale*1.7,1,shadowScale)
 planeShadow.rotation.y=-yaw
 planeShadow.material.opacity=shadowAgl<220?0:clamp(.34-(shadowAgl-220)/2600,0,.34)
 planeShadow.visible=planeShadow.material.opacity>.02

 if(P.y<0){scene.fog.density=.0085;scene.fog.color.setHex(0x0d5c78)}
 else{
  const hCol=skyUniforms.hor.value
  const highClear=1-clamp((cam.position.y-1350)/1500,0,.72)
  scene.fog.density=(.000038+wxState.overcast*.000034*highClear+wxState.snow*.000022*highClear)
  scene.fog.color.setRGB(hCol.r*(1-wxState.overcast*.32*highClear),hCol.g*(1-wxState.overcast*.30*highClear),hCol.b*(1-wxState.overcast*.25*highClear),T.SRGBColorSpace)
 }
 underwaterWorld.update(playing?clock:t*.001,P.x,P.y,P.z)
 grow(P.x,P.z,agl,false)

 post.render(scene,cam,{
  sunDir:skyUniforms.sunDir.value,
  moonDir:skyUniforms.moonDir.value,
  sunCol:skyUniforms.sunCol.value,
  dusk:skyUniforms.dusk.value,
  night:daylight.night,
  speed:playing?spd:0,
  underwater:P.y<0,
  time:playing?clock:t*.001,
  flash:wxState.flash,
  hasClouds:visibleClouds>0,
  enabled:quality!==2,
 })

 // Conservative high-res guard: never drops below 0.76 scale, and only if sustained <24 FPS in High mode
 if(playing&&quality===0&&clock>5&&t-lastChange>3200){
  if(liveFps<24){
   lowFpsStreak++
   if(lowFpsStreak>=2&&scale>.76){lastChange=t;scale=max(.76,scale*.90);resize()}
  }else{
   lowFpsStreak=0
   if(liveFps>=52&&scale<.995){lastChange=t;scale=min(1,scale*1.12);resize()}
  }
 }
 requestAnimationFrame(draw)
}
let lastChange=0

// Bake exact 512x512 water depth, shoreline & river flow texture directly from the 513x513 land grid (<0.5ms!)
function bakeWaterDepthFromLand(posAttr){
 const stride=513
 for(let j=0;j<WD_N;j++){
  const wz=-L*.5+(j/WD_N)*L
  const rx=riverX(wz)
  for(let i=0;i<WD_N;i++){
   const wx=-L*.5+(i/WD_N)*L
   const h=posAttr.getY(j*stride+i)
   const o=(j*WD_N+i)*4
   waterDepthBytes[o]=clamp(-h/10,0,1)*255
   waterDepthBytes[o+1]=clamp(-h/30,0,1)*255
   waterDepthBytes[o+2]=clamp(1-abs(h)/3.8,0,1)*255
   waterDepthBytes[o+3]=clamp(1-abs(wx-rx)/125,0,1)*255
  }
 }
 waterDepthTex.needsUpdate=true
}

async function boot(){
 const setLoad=(pct,txt)=>{$('loadFill').style.width=pct+'%';$('cacheNote').textContent=txt}
 setLoad(12,'Checking local browser cache…')
 await nextFrame()

 // 1. Terrain + Continuous Winding River height grids (terrain-v3 key invalidates old pre-river cache)
 let terrCache=await loadCached('terrain-v3')
 const pos=land.attributes.position,farPos=farLand.attributes.position
 let terrLoaded=false
 if(terrCache&&terrCache.near?.length===pos.count&&terrCache.far?.length===farPos.count){
  setLoad(38,'Restored alpine river & valley terrain from cache…')
  for(let i=0;i<pos.count;i++)pos.setY(i,terrCache.near[i])
  for(let i=0;i<farPos.count;i++)farPos.setY(i,terrCache.far[i])
  terrLoaded=true
 }else if(workerPool.available){
  setLoad(22,`Generating 32 km alpine river & terrain on ${workerPool.threads} CPU threads…`)
  const [nearArr,farArr]=await Promise.all([workerPool.computeTerrain(pos),workerPool.computeTerrain(farPos)])
  if(nearArr?.length===pos.count&&farArr?.length===farPos.count){
   for(let i=0;i<pos.count;i++)pos.setY(i,nearArr[i])
   for(let i=0;i<farPos.count;i++)farPos.setY(i,farArr[i])
   saveCached('terrain-v3',{near:nearArr,far:farArr})
   terrLoaded=true
  }
 }
 if(!terrLoaded){
  setLoad(22,'Generating & caching 32 km alpine river & terrain…')
  await nextFrame()
  const nearArr=new Float32Array(pos.count),farArr=new Float32Array(farPos.count)
  for(let i=0;i<pos.count;i++){const y=height(pos.getX(i),pos.getZ(i));pos.setY(i,y);nearArr[i]=y}
  await nextFrame()
  for(let i=0;i<farPos.count;i++){const y=height(farPos.getX(i),farPos.getZ(i));farPos.setY(i,y);farArr[i]=y}
  saveCached('terrain-v3',{near:nearArr,far:farArr})
 }
 bakeWaterDepthFromLand(pos)
 land.computeVertexNormals();farLand.computeVertexNormals()
 pos.needsUpdate=farPos.needsUpdate=true
 await nextFrame()

 // 2. Volumetric 3D cloud voxel textures
 let cloudCache=await loadCached('clouds-v2')
 let cloudsLoaded=false
 if(cloudCache&&cloudCache.length===4&&cloudCache[0]?.length===96*96*96*2){
  setLoad(76,'Restored 3D cloud deck from local browser cache…')
  for(let i=0;i<4;i++)weather[i]=make3DTex(cloudCache[i],96)
  cloudsLoaded=true
 }else if(workerPool.available){
  setLoad(50,`Ray-baking 4× 3D volumetric clouds across ${workerPool.threads} CPU threads…`)
  const seeds=[71933,184291,305719,492107]
  const res=await Promise.all(seeds.map(s=>workerPool.computeCloud(s)))
  if(res.every(b=>b?.length===96*96*96*2)){
   cloudCache=res
   for(let i=0;i<4;i++)weather[i]=make3DTex(cloudCache[i],96)
   saveCached('clouds-v2',cloudCache)
   cloudsLoaded=true
  }
 }
 if(!cloudsLoaded){
  cloudCache=[]
  const saved=seed;seed=71933
  for(let i=0;i<4;i++){
   setLoad(44+i*9,`Caching 3D volumetric cloud deck (${i+1}/4) locally…`)
   await nextFrame()
   const bytes=buildCloudBytes()
   cloudCache.push(bytes)
   weather[i]=make3DTex(bytes,96)
  }
  seed=saved
  saveCached('clouds-v2',cloudCache)
 }
 for(const c of clouds)c.obj.material.uniforms.vapor.value=weather[c.k]
 placeholder3D.dispose()

 // 3. Pre-populate organized forest & pre-compile all WebGL2 FBO + post-processing shaders (zero frame-1 stutter!)
 setLoad(90,'Pre-compiling WebGL2 GPU shaders…')
 await growInitial(P.x,P.z)
 updateSky(.016,0)
 underwaterWorld.update(0,P.x,P.y,P.z)
 post.precompile(scene,cam)

 const hwTag=`${workerPool.threads||1}-Thread CPU + High-Res WebGL2`
 setLoad(100,`✓ Cached locally · Offline ready · ${hwTag}`)
 $('loadTrack').hidden=true
 $('fly').disabled=false;$('fly').textContent='Start flight　→'
 syncMenuFocus()
 registerOfflineCache(msg=>{$('cacheNote').textContent=`✓ ${msg} · ${hwTag}`})
}

requestAnimationFrame(draw)
boot()
