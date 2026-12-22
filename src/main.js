import * as T from 'three'
import {createFlight,createAtmosphere} from './physics.js'
import {TIMES,skyUniforms,setHour} from './daycycle.js'
import {
 banyanTree,banyanTreeFar,mangoJackTree,mangoJackTreeFar,
 coconutPalm,coconutPalmFar,betelPalm,betelPalmFar,
 bambooGrove,bambooGroveFar,bananaCluster,bananaClusterFar,
 createFloraMaterial,swayShadow,windUniform,surfaceWeatherUniform,
 createMeadow,createSmoke,createSkyLife,createUnderwaterWorld,
} from './scenery.js'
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

// Terrain-baked 512x512 exact Water Depth, Shoreline & River/Khal Current Texture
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

// Physically-based Bengal Sky Dome:
// - Realistic Solar Photosphere (limb darkening, solar granulation, Godhuli golden sunset corona)
// - 3-Tier Twinkling Starfield (1st-magnitude bright stars with airy glow, mid-magnitude constellations,
//   and Milky Way / Akashganga galactic band with dark dust lane!)
// - High-Detail Astronomical Jochna 3D Moon (smooth basaltic Maria, crisp Tycho & Copernicus rayed craters,
//   pearl-blue lunar corona & 22° ice halo, and authentic monsoon Borsha storm overcast)
const skyMat=shader(`
// Hash-based spherical 3D star cell for distortion-free multi-magnitude twinkling stars across the entire sky dome!
float hash31(vec3 q){
 q=fract(q*vec3(.1031,.1030,.0973));
 q+=dot(q,q.yxz+33.33);
 return fract((q.x+q.y)*q.z);
}
vec3 starLayer(vec3 dir,float scale,float density,float speed,float glow){
 vec3 g=dir*scale;
 vec3 cell=floor(g),f=fract(g)-.5;
 float h=hash31(cell);
 if(h<1.-density)return vec3(0.);
 vec3 jitter=vec3(hash31(cell+7.1),hash31(cell+13.7),hash31(cell+29.3))-.5;
 float dist=length(f-jitter*.58);
 float core=exp(-dist*dist*(glow>0.?52.:95.));
 float halo=glow*exp(-dist*6.5)*.32;
 float tw=.74+.26*sin(seconds*speed+h*113.1)*cos(seconds*(speed*.67)+h*57.3);
 // Realistic stellar Planck color temperatures: blue-white Vega/Sirius, pure white, golden-amber Betelgeuse
 float temp=fract(h*43.7);
 vec3 col=temp<.35?vec3(.78,.88,1.08):temp<.76?vec3(1.,.98,.95):vec3(1.08,.86,.66);
 return col*(core+halo)*tw*(.55+.75*fract(h*19.3));
}
void main(){
 vec3 d=normalize(p-cameraPosition+vec3(1e-5));
 float h=d.y,ah=max(1e-5,h);
 float alt=clamp(cameraPosition.y/5800.,0.,1.);
 vec3 c=mix(hor,zen,1.-exp(-4.0*spow(ah,.88)));
 c=mix(c,zen*.38,smoothstep(.12,.90,ah)*alt);
 c=mix(c,hor*.88,smoothstep(.02,-.26,h));

 // Realistic Solar Photosphere Disc, Limb Darkening, Corona & Godhuli Sunset Belt
 float s=max(0.,dot(sunDir,d));
 float sunUp=smoothstep(-.10,.03,sunDir.y);
 float lowSun=1.-clamp(sunDir.y*3.2,0.,1.);
 c+=sunCol*(.16*spow(s,4.)+.38*spow(s,28.)+1.05*spow(s,220.))*sunUp*(1.-overcast*.80);

 vec3 sunRef=abs(sunDir.y)>.94?vec3(1.,0.,0.):vec3(0.,1.,0.);
 vec3 sr=normalize(cross(sunRef,sunDir));
 vec3 su=cross(sunDir,sr);
 vec2 sunPlane=vec2(dot(d-sunDir,sr),dot(d-sunDir,su));
 float sunRad=length(sunPlane)/.0245;
 if(sunRad<5.5&&sunUp>.005){
  float ang=atan(sunPlane.y,sunPlane.x+1e-6);
  float rays=.84+.16*sin(ang*12.+seconds*.15)*cos(ang*7.-seconds*.1);
  float corona=exp(-sunRad*1.65)*rays*.75+exp(-sunRad*4.2)*1.35;
  vec3 coronaCol=mix(vec3(1.15,.98,.78),vec3(1.28,.50,.20),lowSun*.88);
  c+=coronaCol*corona*sunUp*(1.-overcast*.86);
  if(sunRad<1.){
   float mu=sqrt(max(0.,1.-sunRad*sunRad));
   float gran=.95+.07*fb(sunPlane*380.+vec2(seconds*.03,-seconds*.02));
   float limb=mix(.30,.38,1.-lowSun)+.64*spow(mu,.58+lowSun*.35);
   vec3 centerCol=mix(vec3(3.8,3.55,3.1),vec3(3.3,1.62,.58),lowSun*.84);
   vec3 edgeCol=mix(vec3(2.9,2.15,1.25),vec3(2.45,.55,.15),lowSun*.94);
   vec3 photosphere=mix(edgeCol,centerCol,mu)*limb*gran;
   float discMask=(1.-smoothstep(.94,1.,sunRad))*smoothstep(-.04,.02,h+.02)*(1.-overcast*.88);
   c=mix(c,photosphere,discMask*sunUp);
  }
 }
 float duskBelt=exp(-abs(h)*10.5)*(.35+.65*s*s);
 c+=dusk*vec3(1.10,.44,.15)*.48*duskBelt*(1.-overcast*.72);

 // High-altitude wispy tropical cirrus streaks
 if(h>.025){
  vec2 cuv=d.xz/(ah+.14)*1.65+vec2(seconds*.0008,-seconds*.0003);
  float cir=fb(cuv*vec2(1.4,3.8)+fb(cuv*2.3)*.65);
  float wisp=smoothstep(.56,.82,cir)*smoothstep(.025,.24,h)*exp(-ah*1.8);
  vec3 cirCol=mix(mix(vec3(.96,.98,1.),sunCol*1.12,.45+dusk*.4),hor*1.18,night*.85);
  c=mix(c,cirCol,wisp*.34*(1.-alt*.45)*(1.-overcast*.6));
 }

 // Distant horizon tropical cumulus ring
 vec2 ring=normalize(d.xz+vec2(1e-5));
 vec2 cq=ring*3.1+vec2(seconds*.0012,h*5.5);
 float body=fb(cq*1.7)*.62+fb(cq*5.3+h*9.)*.26+fb(cq*17.)*.12;
 float tower=.065+.21*smoothstep(.42,.72,fb(ring*1.7+9.));
 float puff=smoothstep(.0,.045,body-.36-h/tower*.34)*smoothstep(-.01,.035,h);
 float shade=smoothstep(.32,.70,fb(cq*3.4-vec2(.0,.22))+h*.9);
 float mDotSky=max(0.,dot(d,moonDir));
 vec3 cloudCol=mix(hor*.84+zen*.12,mix(vec3(1.04),sunCol,.48)*1.06,shade);
 cloudCol+=sunCol*spow(s,7.)*.28*sunUp*(1.-shade*.5);
 vec3 nightHorCloud=hor*1.24+vec3(.40,.52,.74)*(shade*.38+spow(mDotSky,5.)*.46);
 cloudCol=mix(cloudCol,nightHorCloud,night*.86);
 float horCloudMask=puff*.88*(1.-smoothstep(.15,.55,alt));

 // Radiant Astronomical Jochna 3D Moon (visible at twilight & night, parted cleanly from horizon clouds!)
 vec3 mRef=abs(moonDir.y)>.94?vec3(1.,0.,0.):vec3(0.,1.,0.);
 vec3 mr=normalize(cross(mRef,moonDir));
 vec3 mu=cross(moonDir,mr);
 vec2 mPlane=vec2(dot(d-moonDir,mr),dot(d-moonDir,mu));
 float mRad=length(mPlane)/.040;
 float moonVis=smoothstep(-.02,.08,moonDir.y)*smoothstep(.16,.58,night+dusk*.28)*(1.-overcast*.78);
 horCloudMask*=1.-smoothstep(2.6,.95,mRad)*moonVis;

 // 3-Tier Twinkling Starfield & Akashganga Milky Way Band (pure azure below 7.5km in daytime; starry at night!)
 float highStrat=smoothstep(7500.,15000.,cameraPosition.y);
 float starVis=max(night*smoothstep(.02,.24,ah),highStrat*.45*smoothstep(.05,.32,ah))*(1.-horCloudMask)*(1.-overcast*.88);
 // Fade faint stars softly right inside the bright lunar glare disc
 float moonGlareMask=1.-exp(-mRad*mRad*.35)*moonVis*.75;
 if(starVis>.01){
  vec3 stars=
   starLayer(d,52.,.042,2.4,1.)*2.35+                 // Brilliant 1st-magnitude stars with airy glow
   starLayer(d,128.,.068,3.1,.35)*1.45*moonGlareMask+ // Crisp constellation stars
   starLayer(d,275.,.095,1.9,0.)*.82*moonGlareMask;   // Deep celestial stardust
  // Diagonal Akashganga (Milky Way) luminous star-cloud & dark dust rift
  float galLat=d.x*.62+d.z*.34-d.y*.52+.10;
  float galPlane=exp(-galLat*galLat*16.);
  float dustRift=smoothstep(.42,.68,fb(d.xz*6.2+d.y*4.1));
  float milky=galPlane*(.45+.85*fb(d.xz*3.8-d.y*2.7))*(1.-dustRift*.52*exp(-galLat*galLat*65.));
  c+=stars*starVis;
  c+=(vec3(.18,.28,.50)+vec3(.14,.11,.18)*dustRift)*milky*.26*night*starVis*moonGlareMask;
 }

 // Atmospheric Jochna lunar corona, pearl-silver glow & subtle 22-degree ice halo
 if(moonVis>.005){
  c+=vec3(.18,.30,.52)*(spow(mDotSky,3.5)*.28+spow(mDotSky,14.)*.38)*night*moonVis;
  c+=vec3(.78,.86,1.04)*(exp(-max(0.,mRad-.96)*4.8)*.48+exp(-mRad*1.25)*.22+exp(-abs(mRad-5.5)*1.6)*.04)*moonVis;
  if(mRad<1.){
   vec2 muv=mPlane/.040;
   float mz=sqrt(max(0.,1.-dot(muv,muv)));

   // Smooth, realistic Lunar Maria (Imbrium, Serenitatis, Tranquillitatis, Crisium, Procellarum)
   float mImbrium=exp(-dot(muv-vec2(-.22,.26),muv-vec2(-.22,.26))*7.5);
   float mSeren=exp(-dot(muv-vec2(.14,.22),muv-vec2(.14,.22))*10.5);
   float mTranq=exp(-dot(muv-vec2(.28,-.02),muv-vec2(.28,-.02))*9.2);
   float mProcel=exp(-dot(muv-vec2(-.44,-.04),muv-vec2(-.44,-.04))*4.8)*.78;
   float mCrisium=exp(-dot(muv-vec2(.54,.16),muv-vec2(.54,.16))*24.)*.85;
   float mariaDetail=fb(muv*3.2+vec2(4.1,7.3));
   float maria=clamp((mImbrium+mSeren*.9+mTranq*.88+mProcel+mCrisium)*(.76+.54*mariaDetail),0.,1.);

   // Delicate southern Tycho & western Copernicus rayed craters + subtle highland micro-albedo
   vec2 tychoV=muv-vec2(-.10,-.46);
   float tychoD=length(tychoV);
   float tychoAng=atan(tychoV.y,tychoV.x+1e-6);
   float rays=exp(-tychoD*3.4)*smoothstep(.46,.84,noise2(vec2(tychoAng*7.5,tychoD*2.2)))*smoothstep(.03,.09,tychoD);
   float tychoRim=exp(-spow(abs(tychoD-.052)/.016,2.))*.32-exp(-spow(tychoD/.042,2.))*.20;

   vec2 copV=muv-vec2(-.28,.05);
   float copD=length(copV);
   float copRim=exp(-spow(abs(copD-.046)/.015,2.))*.25-exp(-spow(copD/.036,2.))*.15;

   float softTex=(fb(muv*6.4+11.2)-.5)*.14+(fb(muv*14.5+3.7)-.5)*.07;
   float relief=tychoRim+copRim+softTex;

   // Calibrated pre-gamma lunar HDR albedo so Maria basins & Tycho crater rays stay razor-sharp without bloom washout!
   vec3 mNorm=normalize((muv.x-relief*.26)*mr+(muv.y-relief*.26)*mu+mz*moonDir);
   float ndl=dot(mNorm,moonSunDir);
   float lit=smoothstep(-.12,.08,ndl)*(.56+.46*spow(max(ndl,0.),.44))*(.84+.18*mz);

   vec3 highlandAlabaster=vec3(1.06,1.09,1.15);
   vec3 mariaBasalt=vec3(.56,.63,.75);
   vec3 regolith=mix(highlandAlabaster,mariaBasalt,maria*.85);
   regolith*=1.+relief*.36+rays*.24;
   vec3 earthshine=vec3(.24,.34,.52)*.14*(1.-smoothstep(-.08,.12,ndl));
   vec3 lunarCol=regolith*lit*(.52+.56*night)+earthshine;
   float limbAA=(1.-smoothstep(.945,1.,mRad))*moonVis;
   c=mix(c,max(c*.18,lunarCol),limbAA);
  }
 }

 c=mix(c,cloudCol,horCloudMask);

 // Dramatic Bengali Borsha monsoon rain/storm overcast sky & sheet lightning
 vec3 stormSky=mix(vec3(.19,.25,.34),vec3(.05,.08,.14),night);
 c=mix(c,stormSky,overcast*.90*(1.-alt*.78));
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

// Dynamic PMREM environment cubemap for realistic metallic aircraft, tin-roof & water reflections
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
   float m=max(0.,dot(moonDir,d));
   skyC+=vec3(1.38,1.48,1.72)*(.26*spow(m,5.)+1.18*spow(m,30.))*night;
   skyC+=dusk*vec3(1.05,.42,.16)*.38*exp(-abs(h)*8.);
   vec3 dayGrd=mix(vec3(.15,.26,.14),hor*.52,.42);
   vec3 nightGrd=vec3(.09,.16,.28)+hor*.30;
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

// ============================================================================
// BANGLADESHI BENGAL DELTA GEOGRAPHY (32 km seamless repeating floodplain)
// Flat alluvial paddy delta, wide meandering Boro Nodi, emergent Char islands,
// tributary Khal canals, Haor/Beel wetland, and organized Gram homesteads!
// ============================================================================
const L=32768
const KHAL_ZS=[-1520,920,-5650,4450]
const CHARS=[[-1920,52,250,58],[-480,-54,265,62],[420,48,240,56],[2680,-50,280,64],[-6450,52,270,60]]
const BRIDGES_Z=[-1150,-5350,1550,4250,-7750]

// 18 Organized Bangladeshi Villages (placed on flood-free delta plains, clear of Runway ILS, River & Khals!)
const villages=[
 [1140,-1960],[540,-1880],[1180,-980],[610,-940],[-1240,-1020],
 [1480,-2850],[-1360,-2550],[1220,-4750],[-1320,-4850],[1480,-6250],
 [-1180,320],[1560,380],[1820,1520],[-1580,1680],[1450,3250],
 [-1420,3550],[2050,-4100],[-1820,-6850],
]

function lake(x,z){return hypot((x+350)/1180,(z+3350)/1420)}
function roadAt(z){return 520+260*sin(z*tau/8192)+90*sin(z*tau/2048)}
function riverX(z){return -520+390*sin(z*tau/16384+.42)+185*sin(z*tau/4096-.75)+70*sin(z*tau/1024)}
function riverHalf(z){return 178+46*sin(z*tau/8192+1.1)}
function khalZAt(x,kz0){return kz0+155*sin(x*tau/8192+kz0*.001)+58*sin(x*tau/2048)}

function distToSeg(px,pz,ax,az,bx,bz){
 const vx=bx-ax,vz=bz-az,wx=px-ax,wz=pz-az,len2=vx*vx+vz*vz
 const t=len2>1e-4?clamp((wx*vx+wz*vz)/len2,0,1):0
 return hypot(px-(ax+t*vx),pz-(az+t*vz))
}
function distToGramRoad(wx,wz){
 let best=1e9
 for(let i=0;i<villages.length;i++){
  const vx=villages[i][0],vz=villages[i][1]
  if(abs(wz-vz)>340&&abs(wx-vx)>900)continue
  const rdx=roadAt(vz),targetX=abs(vx-rdx)<1400?rdx:(vx>0?vx-320:vx+320)
  best=min(best,distToSeg(wx,wz,vx,vz,targetX,vz))
  best=min(best,distToSeg(wx,wz,vx-130,vz,vx+130,vz))
  best=min(best,distToSeg(wx,wz,vx,vz-130,vx,vz+130))
 }
 return best
}

function height(x,z){
 x-=L*Math.round(x/L);z-=L*Math.round(z/L)
 const u=x/L,v=z/L
 const plain=6.4+4.6*n(u*24+7,v*24+3)+2.2*n(u*96+11,v*96+5)+.85*n(u*256+19,v*256+13)
 const edgeT=clamp((abs(x)-4400)/6200,0,1)
 const tila=edgeT*edgeT*(26+54*n(u*48+23,v*48+19)+16*n(u*160+5,v*160+29))
 let h=plain+tila

 const basin=lake(x,z)+.08*(n(x/520,z/600)-.5)
 if(basin<1.18){
  const bt=clamp((basin-.24)/.94,0,1),sb=bt*bt*(3-2*bt)
  h=min(h,-12.5+(h+12.5)*sb)
 }

 const pad=clamp(max((abs(x-865)-150)/260,(abs(z+3350)-820)/300),0,1)
 const spad=pad*pad*(3-2*pad)
 h=32+(h-32)*spad

 const rx=riverX(z),rDist=abs(x-rx),rHalf=riverHalf(z)
 if(rDist<rHalf*2.15){
  const bed=-10.5-3.6*n(x/180+17,z/180+29)
  let tIn=clamp((rDist-rHalf*.72)/(rHalf*.52),0,1)
  tIn=tIn*tIn*(3-2*tIn)
  const levee=min(h,7.6+1.6*n(x/220+3,z/220+9))
  let carved=bed+(levee-bed)*tIn
  for(let c=0;c<CHARS.length;c++){
   const cz=CHARS[c][0]
   if(abs(z-cz)>CHARS[c][2]*1.25)continue
   const cx=rx+CHARS[c][1],cd=hypot((x-cx)/CHARS[c][3],(z-cz)/CHARS[c][2])
   if(cd<1.18){
    const ct=1-clamp(cd/1.18,0,1),sc=ct*ct*(3-2*ct)
    const charTop=2.35+.55*n(x/95+11,z/95+7)
    carved=max(carved,bed+(charTop-bed)*sc)
   }
  }
  const outer=clamp((rDist-rHalf*1.18)/(rHalf*.95),0,1)
  const sOuter=outer*outer*(3-2*outer)
  h=min(h,carved*(1-sOuter)+h*sOuter)
 }

 if(abs(x)<3650){
  for(let k=0;k<KHAL_ZS.length;k++){
   const kz=khalZAt(x,KHAL_ZS[k]),kd=abs(z-kz)
   if(kd<92){
    const kt=clamp((kd-18)/46,0,1),sk=kt*kt*(3-2*kt)
    const kCarve=-4.2+(min(h,7.4)+4.2)*sk
    const kOut=clamp((kd-52)/40,0,1),so=kOut*kOut*(3-2*kOut)
    h=min(h,kCarve*(1-so)+h*so)
   }
  }
 }
 return h
}

// Bake village list into compact vec2 uniform array so terrain shader renders exact herringbone brick Gram-er-Rasta!
const villageVecs=villages.map(([vx,vz])=>new T.Vector2(vx,vz))

const craftPosUniform={value:new V()}
const terrain=new T.MeshStandardMaterial({color:0xffffff,roughness:.9,metalness:0})
terrain.onBeforeCompile=sh=>{
 sh.uniforms.seconds=timeUniform;sh.uniforms.surfWeather=surfaceWeatherUniform
 sh.uniforms.overcast=overcastUniform;sh.uniforms.lightning=lightningUniform;sh.uniforms.lightningPos=lightningPosUniform
 sh.uniforms.uVillages={value:villageVecs}
 Object.assign(sh.uniforms,skyUniforms);sh.uniforms.tex={value:texture}
 sh.vertexShader='varying vec3 vTerrPos;varying vec3 vTerrNormal;\n'+sh.vertexShader.replace('#include <begin_vertex>',
  '#include <begin_vertex>\n vTerrPos=(modelMatrix*vec4(position,1.)).xyz;vTerrNormal=normalize(mat3(modelMatrix)*objectNormal);')
 sh.fragmentShader=(`uniform vec2 surfWeather;
uniform vec2 uVillages[${villages.length}];
varying vec3 vTerrPos;varying vec3 vTerrNormal;
float segDist(vec2 p,vec2 a,vec2 b){
 vec2 v=b-a,w=p-a;
 float t=clamp(dot(w,v)/max(dot(v,v),1e-4),0.,1.);
 return length(p-(a+t*v));
}
`+shared.replace('precision highp float;\n','').replace('varying vec3 p;','')+sh.fragmentShader)
 .replace('#include <map_fragment>',`
  vec3 p=vTerrPos;vec2 q=p.xz;
  float dist=distance(cameraPosition,p);
  float detail=exp(-min(25.,dist*.00045));
  float closeDetail=exp(-min(25.,dist*.0018));
  vec3 norm=normalize(vTerrNormal+vec3(0.,1e-5,0.));
  float slope=1.-clamp(norm.y,0.,1.);
  float macro=fb(q*.0014),det=fb(q*.024),micro=noise2(q*.18),fine=noise2(q*.82);

  // Authentic Bangladeshi Dhan-Khet (Rice Paddy Patchwork) + Earthen Ail Bunds + Shimmering Flooded Paddy Plots!
  vec2 fieldUv=q*.0064+vec2(fb(q*.0011)*1.4,fb(q*.0011+9.2)*1.4);
  vec2 cell=floor(fieldUv),frac=fract(fieldUv);
  float cellId=noise2(cell*3.7);
  // 4 authentic Bengal paddy stages: young emerald boro, deep lush amon, ripening golden-green dhan, & water-glazed transplant plot
  float floodedPlot=step(.80,cellId);
  vec3 parcel=cellId<.30?vec3(.21,.56,.17)
             :cellId<.58?vec3(.14,.45,.15)
             :cellId<.80?vec3(.53,.62,.19)
             :vec3(.19,.36,.23);
  float rows=sin((q.x*cos(cellId*6.28)+q.y*sin(cellId*6.28))*.55);
  parcel+=rows*.024*detail*(1.-floodedPlot*.6);
  // Raised earthen 'ail' (narrow soil/grass bund dividing every dhan-khet plot!)
  float border=min(min(frac.x,1.-frac.x),min(frac.y,1.-frac.y));
  float ailMask=1.-smoothstep(.012,.044,border);
  parcel=mix(parcel,vec3(.26,.34,.17),ailMask*.74);

  float deltaPlain=(1.-smoothstep(18.,38.,p.y))*(1.-smoothstep(.06,.20,slope))*smoothstep(2.6,5.2,p.y);
  vec3 tilaGreen=mix(vec3(.15,.40,.16),vec3(.34,.54,.20),smoothstep(.30,.70,macro));
  vec3 land=mix(tilaGreen,parcel,deltaPlain*.92);

  // Alluvial Padma/Jamuna Char Sandbars (baluchar), Silty Riverbanks & Underwater Riverbed Caustics!
  float charSand=(1.-smoothstep(.3,3.6,p.y))*(1.-smoothstep(.25,.55,slope));
  float wetShore=1.-smoothstep(-.35,1.8,p.y);
  vec3 siltCol=mix(vec3(.48,.44,.35),vec3(.78,.73,.59),det*(1.-wetShore*.36)+fine*.10);
  // Pale silvery-green Kashful reed-grass crown atop emergent Char islands (1.4m..2.9m)
  float charGrass=smoothstep(1.2,2.1,p.y)*(1.-smoothstep(2.5,3.8,p.y))*(1.-wetShore);
  siltCol=mix(siltCol,vec3(.56,.64,.42),charGrass*.65);
  land=mix(land,siltCol,charSand);

  if(p.y<.1){
   float subDepth=clamp(-p.y/16.,0.,1.);
   vec3 bedBase=mix(vec3(.50,.47,.37),vec3(.11,.28,.30),subDepth);
   bedBase=mix(bedBase,vec3(.16,.38,.25),smoothstep(.52,.74,fb(q*.08))*(1.-subDepth*.6));
   vec2 cUv1=q*.22+vec2(seconds*.42,seconds*.28);
   vec2 cUv2=q*.31-vec2(seconds*.35,-seconds*.46);
   float caust=abs(sin(cUv1.x+sin(cUv1.y*1.3))*sin(cUv2.y+cos(cUv2.x*1.2)));
   float caustWeb=spow(1.-caust,4.5)*(1.-subDepth*.78)*(1.-night*.82)*(1.-overcast*.65);
   bedBase+=vec3(.34,.64,.66)*caustWeb*.78;
   land=mix(land,bedBase,smoothstep(.1,-.35,p.y));
  }

  // Optional winter Snowfall weather preset dusting (only when surfWeather.x > 0!)
  float snowMask=clamp(surfWeather.x*(.45+.55*macro)*smoothstep(1.5,4.5,p.y)*(1.-wetShore),0.,1.);
  land=mix(land,vec3(.94,.97,1.)*(.94+.06*micro),snowMask*.85);
  land*=.90+.20*smoothstep(.33,.67,det)*(1.-snowMask*.5);
  land*=.95+.10*(micro*.6+fine*.4)*detail;

  // Main Delta Asphalt Highway + Herringbone Red-Brick 'Gram er Rasta' Village Roads!
  vec2 wq=mod(q+16384.,32768.)-16384.;
  float roadX=520.+260.*sin(wq.y*6.28318/8192.)+90.*sin(wq.y*6.28318/2048.);
  float roadD=abs(wq.x-roadX);
  float road=(1.-smoothstep(7.0,11.0,roadD))*smoothstep(1.8,4.8,p.y)*exp(-min(25.,dist*.00018));

  float gramD=1e5;
  if(dist<4800.&&p.y>2.8&&p.y<24.){
   for(int vi=0;vi<${villages.length};vi++){
    vec2 vc=uVillages[vi];
    if(abs(wq.y-vc.y)<320.&&abs(wq.x-vc.x)<860.){
     float rdxV=520.+260.*sin(vc.y*6.28318/8192.)+90.*sin(vc.y*6.28318/2048.);
     float txV=abs(vc.x-rdxV)<1400.?rdxV:(vc.x>0.?vc.x-320.:vc.x+320.);
     gramD=min(gramD,segDist(wq,vc,vec2(txV,vc.y)));
     gramD=min(gramD,segDist(wq,vc-vec2(130.,0.),vc+vec2(130.,0.)));
     gramD=min(gramD,segDist(wq,vc-vec2(0.,130.),vc+vec2(0.,130.)));
     // Warm swept-earth homestead 'uthan' courtyard softening inside village core
     float vCore=1.-smoothstep(85.,145.,length(wq-vc));
     land=mix(land,vec3(.38,.35,.26)*(.92+.14*det),vCore*.46);
    }
   }
  }
  float gramRoad=(1.-smoothstep(3.1,5.2,gramD))*(1.-road)*smoothstep(2.8,4.8,p.y)*exp(-min(25.,dist*.00028));
  // Authentic Bangladeshi herringbone red-brick village road ('ita-soling gram er rasta') + earthen shoulder!
  vec3 brickCol=mix(vec3(.56,.26,.17),vec3(.44,.34,.25),smoothstep(2.4,4.2,gramD))*(.90+.18*fine);
  land=mix(land,brickCol,gramRoad*.92);

  land=mix(land,vec3(.14,.15,.17)*(.92+.14*fine),road*.95);
  land=mix(land,vec3(.95,.93,.85),road*(1.-smoothstep(0.,.9,abs(roadD-6.4)))*.80);
  land=mix(land,vec3(.98,.84,.42),road*(1.-smoothstep(0.,.48,abs(roadD)))*step(.45,fract(wq.y/36.))*.86);

  land*=1.-surfWeather.y*(1.-snowMask)*(.15+.16*road);
  // Drifting cumulus cloud shadows across the green Bengal paddy fields
  float cloudShadow=smoothstep(.46,.62,fb((q-vec2(seconds*9.,seconds*2.5))*.00062+13.));
  land=mix(land,land*vec3(.58,.70,.94)*.75,cloudShadow*.86*(1.-overcast*.55));
  land=mix(land,land*vec3(1.20,.74,.60),dusk*.74*(1.-overcast*.6));
  diffuseColor.rgb*=land;

  float floodedActive=floodedPlot*deltaPlain*(1.-ailMask)*(1.-road)*(1.-gramRoad);
  float terrRough=mix(.88,.20,floodedActive);
  terrRough=mix(terrRough,.62,road);
  terrRough=mix(terrRough,.76,gramRoad);
  terrRough=mix(terrRough,.22,charSand*wetShore);
  terrRough=mix(terrRough,.15,road*surfWeather.y);
  terrRough=mix(terrRough,.32,(1.-snowMask)*surfWeather.y*.68);

  float bumpAmp=.34*(1.-road*.85)*(1.-floodedActive*.82)*(1.-charSand*wetShore*.7)*detail;
  float terrH0=(det*.45+micro*.18*closeDetail+(rows*.08+ailMask*.22)*deltaPlain)*bumpAmp;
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
   float deltaMist=exp(-max(p.y,0.)/95.)*(1.-exp(-min(25.,dist*.00013)))*(.22+.52*dusk+.40*overcast+.18*(1.-night)+.26*night);
   float airScatter=1.-exp(-min(25.,dist*(.000034+.000038*overcast)*exp(-max(cameraPosition.y,0.)/7500.)));
   float mistAmt=clamp(deltaMist*.48+airScatter*.72,0.,.88);
   vec3 mistBase=mix(mix(hor,zen*.62+hor*.48,.20),vec3(.24,.30,.38)*(1.-night*.74),overcast*.78);
   vec3 mistLin=spow3(max(mistBase,vec3(0.)),2.2);
   vec3 sunLin=spow3(max(sunCol,vec3(0.)),2.2);
   mistLin+=sunLin*spow(sunAlign,6.)*(.36+.58*dusk)*smoothstep(-.08,.08,sunDir.y)*(1.-overcast*.78);
   mistLin+=vec3(.44,.58,.88)*spow(moonAlign,5.)*.38*night*(1.-overcast*.74);
   gl_FragColor.rgb=mix(gl_FragColor.rgb,mistLin,mistAmt);
  }
  #include <tonemapping_fragment>
 `)
}

// Bangladeshi Alluvial River, Khal, Haor & Pukur Water Shader:
// Natural jade-teal alluvial shallows -> deep emerald-indigo channels, char shoreline foam,
// monsoon raindrop ripples, aircraft low-pass wake, and shimmering Sun & Jochna Moon glitter!
const water=shader(`
uniform vec3 craftPos;
uniform sampler2D waterMap;
uniform vec2 surfWeather;
void main(){
 vec2 uv=p.xz;
 vec2 tileUv=fract((uv+16384.)/32768.);
 vec4 wm=texture2D(waterMap,tileUv);
 float shallowD=wm.r;
 float deepD=wm.g;
 float shoreMask=wm.b;
 float riverMask=wm.a;

 vec3 v=normalize(cameraPosition-p+vec3(0.,1e-4,0.));
 float dist=distance(cameraPosition,p);
 float detail=exp(-min(25.,dist*.00095));
 float fine=exp(-min(25.,dist*.0032));

 vec2 flowOff=vec2(0.,seconds*(.48+1.05*riverMask));
 float w1=fb(uv*vec2(.026,.056)+vec2(seconds*.30,seconds*.14)+flowOff*.28);
 float w2=fb(uv*vec2(.10,.17)-vec2(seconds*.44,seconds*.18)+flowOff*.52);
 float w3=detail>.015?mix(.5,fb(uv*vec2(.36,.56)+vec2(seconds*1.02,-seconds*.60)+flowOff),detail):.5;
 float w4=fine>.015?mix(.5,noise2(uv*1.38+vec2(-seconds*1.75,seconds*1.30)),fine):.5;
 float nx=(w1-.5)*.19+(w2-.5)*.13+(w3-.5)*.08+(w4-.5)*.04;
 float nz=(w2-.5)*.21+(w3-.5)*.10-(w1-.5)*.08+(w4-.5)*.04;

 if(surfWeather.y>.05&&fine>.03){
  vec2 rCell=floor(uv*.85),rFrac=fract(uv*.85)-.5;
  float rPh=fract(noise2(rCell*7.3)+seconds*1.65);
  float rRing=sin((length(rFrac)-rPh*.48)*38.)*exp(-length(rFrac)*5.5)*(1.-rPh);
  nx+=rFrac.x*rRing*surfWeather.y*fine*.24;
  nz+=rFrac.y*rRing*surfWeather.y*fine*.24;
 }

 float aglW=craftPos.y;
 float dCraft=length(uv-craftPos.xz);
 float wakeMask=clamp(1.-aglW/28.,0.,1.)*exp(-min(25.,dCraft*.036))*smoothstep(1.2,4.5,dCraft);
 if(wakeMask>.005){
  float ringW=sin(dCraft*1.35-seconds*11.)*wakeMask;
  vec2 rdir=(uv-craftPos.xz)/max(dCraft,.1);
  nx+=rdir.x*ringW*.20;nz+=rdir.y*ringW*.20;
 }

 vec3 normal=normalize(vec3(nx,1.,nz));
 float ndv=max(dot(normal,v),0.);
 float fres=.028+.972*spow(1.-ndv,4.6);
 vec3 reflDir=reflect(-v,normal);
 vec3 skyRefl=mix(hor,zen,1.-exp(-3.6*max(0.,reflDir.y)));
 skyRefl+=dusk*vec3(1.06,.45,.18)*.32*exp(-abs(reflDir.y)*7.);
 skyRefl=mix(skyRefl,vec3(.22,.28,.36)*(1.-night*.75),overcast*.78);

 vec3 lightD=night>.52?moonDir:sunDir;
 vec3 hv=normalize(v+lightD+vec3(0.,1e-4,0.));
 float ndh=max(dot(normal,hv),0.);
 float spec=(spow(ndh,340.)*5.0+spow(ndh,38.)*.46)*(1.-overcast*.74);
 vec3 specCol=night>.52?vec3(.96,1.02,1.18)*1.22:sunCol*smoothstep(-.06,.05,sunDir.y);

 // Authentic Padma/Meghna river jade-silt shallows -> deep emerald-teal channel
 vec3 shallowCol=mix(vec3(.14,.48,.42),vec3(.19,.46,.38),riverMask);
 vec3 deepCol=vec3(.03,.21,.28);
 vec3 bodyCol=mix(shallowCol,deepCol,smoothstep(.06,.84,deepD)+.08*w1);
 bodyCol*=(1.-night*.58)*(1.-overcast*.32);

 vec3 c=mix(bodyCol,skyRefl,clamp(fres*.88,0.,.92));

 float lap=.5+.5*sin(seconds*2.0+w1*8.2-shoreMask*6.0);
 float foam=smoothstep(.52,.94,shoreMask)*(.22+.28*lap)+smoothstep(.84,.99,shoreMask)*.36;
 foam+=wakeMask*.52*(.5+.5*sin(dCraft*1.35-seconds*11.));
 c=mix(c,vec3(.92,.95,.96)*(1.-night*.62),clamp(foam,0.,.78));
 c+=specCol*spec;

 float haze=1.-exp(-min(25.,dist*.000048*exp(-max(cameraPosition.y,0.)/5500.)));
 c=mix(c,mix(hor,vec3(.23,.29,.37)*(1.-night*.74),overcast*.76),haze);
 float alpha=clamp(.28+.38*shallowD+.26*deepD+.36*fres+foam*.28,0.,.95);
 gl_FragColor=vec4(spow3(min(max(c,vec3(0.)),vec3(16.)),2.2),alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,{craftPos:craftPosUniform,waterMap:{value:waterDepthTex},surfWeather:surfaceWeatherUniform})
water.transparent=true;water.depthWrite=false;water.side=T.DoubleSide
const surface=new T.Mesh(new T.PlaneGeometry(56000,56000),water)
surface.rotation.x=-PI/2;surface.renderOrder=3;scene.add(surface)

const land=new T.PlaneGeometry(L,L,512,512);land.rotateX(-PI/2)
const farLand=new T.PlaneGeometry(L,L,128,128);farLand.rotateX(-PI/2)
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
scene.fog=new T.FogExp2(0xc5daf2,.000046)

// Volumetric 3D Cloud Raymarcher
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
 vec3 cold=mix(mix(vec3(.46,.58,.75),vec3(.38,.28,.48),dusk),vec3(.14,.22,.38),night);
 cold=mix(cold,vec3(.15,.20,.28)*(1.-night*.58),overcast*.86);
 vec3 warm=mix(mix(vec3(1.12),sunCol,.52),vec3(.50,.62,.86)+vec3(.48,.54,.68)*moonScatter,night);
 warm=mix(warm,vec3(.36,.42,.52)*(1.-night*.60),overcast*.82);
 vec3 boltGlow=vec3(.75,.90,1.45)*flashBoost;
 for(int i=0;i<64;i++){
  if(float(i)>=effSteps||acc.a>.935)break;
  vec2 uv=(p.xy+p.z*vec2(.4,.83))*.045+seconds*vec2(.00019,-.00013);
  float distortion=warp(uv)*.036+(fade>.48?warp(uv*3.71)*.014:0.);
  vec2 sampleV=texture(vapor,clamp(p+vec3(distortion,distortion*.8,-distortion)*smoothstep(0.,.1,min(p.x,1.-p.x)),0.,1.)).rg;
  float alpha=1.-exp(-sampleV.x*stride*(74.+overcast*26.));
  float topGlow=smoothstep(.45,.95,p.y);
  vec3 lit=cold*(.60+.58*p.y)+warm*(sampleV.y*.82+.16*topGlow)+boltGlow*(.45+.55*(1.-sampleV.y));
  acc+=vec4(lit,1.)*alpha*(1.-acc.a);
  p+=dir*stride;
 }
 float outA=clamp(acc.a*min(1.,fade*4.)*softDepth,0.,1.);
 if(outA<.004)discard;
 vec3 haze=mix(hor,vec3(.24,.30,.38)*(1.-night*.78),overcast*.74);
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
for(let i=0;i<170;i++){
 const x=(rand()-.5)*L,z=(rand()-.5)*L
 cloud(x,1040+rand()*640,z,1150+rand()*1500,i)
}
// Frame the northern sky corridor so the radiant Moon & stars shine clearly between majestic flanking cumulus!
cloud(-1750,1360,-2600,2100,2);cloud(1650,1280,-2200,1900,1)
cloud(-1250,1140,-1200,1150,0);cloud(1150,1180,-950,1050,3)
cloud(950,1440,-3600,1500,3);cloud(-1350,1320,-4300,1850,1);cloud(750,1520,-5400,2150,2)

// 3D Parallax Billow Cloud Sea at y = 1,200m
const deckMat=shader(`
uniform float fade;
void main(){
 vec3 viewRay=normalize(p-cameraPosition+vec3(0.,1e-4,0.));
 bool fromAbove=cameraPosition.y>=1200.;
 float aboveVis=smoothstep(940.,1420.,cameraPosition.y);
 vec2 par=viewRay.xz/max(abs(viewRay.y),.18)*.000028*(fromAbove?1.:-.6);
 vec2 baseQ=p.xz*.00017+vec2(seconds*.0015,seconds*.00045);

 float d0=fb(baseQ+fb(baseQ*2.6+5.)*.52);
 float d1=fb((baseQ+par*1.1)*2.4+3.1);
 float d2=fb((baseQ+par*2.1)*5.2-1.7);
 float density=d0*.58+d1*.28+d2*.14;

 float threshAbove=mix(.46,.26,overcast);
 float threshBelow=mix(.64,.36,overcast);
 float thresh=mix(threshBelow,threshAbove,aboveVis);
 float cover=smoothstep(thresh,thresh+.24,density);
 float visWeight=mix(overcast*.62,(.88+.10*overcast),aboveVis);
 if(cover*visWeight<.004)discard;

 vec2 lightStep=(night>.58?moonDir.xz:sunDir.xz)*.028;
 float neighborD=fb(baseQ-lightStep+fb((baseQ-lightStep)*2.6+5.)*.52)*.68+fb((baseQ-lightStep)*2.4+3.1)*.32;
 float sunShade=clamp(.55+(density-neighborD)*2.8,0.,1.);
 float billowTop=smoothstep(thresh+.04,thresh+.26,density);

 vec3 dayTop=mix(vec3(.68,.77,.90),mix(vec3(1.10,1.08,1.04),sunCol*1.08,.35),sunShade*.75+billowTop*.25);
 dayTop=mix(dayTop,vec3(1.08,.56,.34),dusk*.70);
 float mDeck=spow(max(0.,dot(viewRay,moonDir)),5.);
 vec3 nightTop=mix(vec3(.14,.22,.38),vec3(.56,.67,.88)+vec3(.32,.38,.48)*mDeck,sunShade*.7+billowTop*.3);
 vec3 topCol=mix(dayTop,nightTop,night);

 vec3 underCol=mix(vec3(.40,.48,.62),vec3(.38,.30,.46),dusk)*(1.-night*.64);
 underCol=mix(underCol,vec3(.19,.24,.32)*(1.-night*.62),overcast*.72);

 vec3 c=fromAbove?topCol:underCol*(.74+.36*sunShade);
 float silverRim=cover*(1.-cover)*4.;
 c+=mix(vec3(1.,.92,.76),vec3(.68,.78,1.02),night)*silverRim*.25;
 if(lightning>.01){
  float lDist=distance(p.xz,lightningPos.xz);
  c+=vec3(.70,.86,1.38)*lightning*exp(-min(25.,lDist*.00035))*.95;
 }
 float dist=distance(cameraPosition,p);
 c=mix(c,mix(hor,vec3(.23,.29,.37)*(1.-night*.74),overcast*.75),1.-exp(-min(25.,dist*.000042)));
 float horizonDissolve=smoothstep(.008,.092,abs(viewRay.y))*exp(-min(25.,dist*.000046));
 float alpha=clamp(cover*visWeight*fade*horizonDissolve*(1.-exp(-min(25.,(60000.-dist)*.00012))),0.,.94);
 gl_FragColor=vec4(spow3(min(max(c,vec3(0.)),vec3(14.)),2.2),alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,{fade:{value:1}})
deckMat.transparent=true;deckMat.depthWrite=false;deckMat.side=T.DoubleSide
const deck=new T.Mesh(new T.PlaneGeometry(60000,60000),deckMat)
deck.rotation.x=-PI/2;deck.position.y=1200;deck.renderOrder=4;scene.add(deck)

// ============================================================================
// GPU-INSTANCED BANGLADESHI JUNGLE & HOMESTEAD ORCHARD STREAMING
// 6 Single-Material Archetypes (merged bark + backlit tropical foliage),
// tight bounding-sphere frustum culling & 2-tier Near/Far LOD!
// ============================================================================
const floraMat=createFloraMaterial(timeUniform,.042)
const blobGeo=new T.CircleGeometry(1,20);blobGeo.rotateX(-PI/2)

const botGeo=banyanTree(),botFarGeo=banyanTreeFar()
const aamGeo=mangoJackTree(),aamFarGeo=mangoJackTreeFar()
const narGeo=coconutPalm(),narFarGeo=coconutPalmFar()
const supGeo=betelPalm(),supFarGeo=betelPalmFar()
const bamGeo=bambooGrove(),bamFarGeo=bambooGroveFar()
const kolGeo=bananaCluster(),kolFarGeo=bananaClusterFar()

const MAX_BOT=36,MAX_AAM=380,MAX_NAR=240,MAX_SUP=260,MAX_BAM=160,MAX_KOL=180
const forest=[]
for(let j=0;j<25;j++){
 const botMesh=new T.InstancedMesh(botGeo,floraMat,MAX_BOT)
 const aamMesh=new T.InstancedMesh(aamGeo,floraMat,MAX_AAM)
 const narMesh=new T.InstancedMesh(narGeo,floraMat,MAX_NAR)
 const supMesh=new T.InstancedMesh(supGeo,floraMat,MAX_SUP)
 const bamMesh=new T.InstancedMesh(bamGeo,floraMat,MAX_BAM)
 const kolMesh=new T.InstancedMesh(kolGeo,floraMat,MAX_KOL)
 const meshes=[botMesh,aamMesh,narMesh,supMesh,bamMesh,kolMesh]
 for(const o of meshes){
  o.instanceColor=new T.InstancedBufferAttribute(new Float32Array(o.instanceMatrix.count*3),3)
  swayShadow(o,timeUniform,.042)
  o.receiveShadow=true
  o.boundingSphere=new T.Sphere()
  scene.add(o)
 }
 forest.push({botMesh,aamMesh,narMesh,supMesh,bamMesh,kolMesh,a:1e9,b:1e9,reqA:1e9,reqB:1e9,jobId:0})
}

const workerPool=createWorkerPool(data,villages)
const tree=new T.Object3D(),leaf=new T.Color()

function isWildBlocked(wx,wz,ty,allowVillageRing=false){
 if(ty<3.6||ty>220)return true
 if(abs(wx-865)<185&&abs(wz+3350)<1840)return true
 if(abs(wx-roadAt(wz))<26)return true
 if(abs(wx-riverX(wz))<riverHalf(wz)+18)return true
 if(lake(wx,wz)<1.14)return true
 for(let k=0;k<KHAL_ZS.length;k++){
  if(abs(wx)<3700&&abs(wz-khalZAt(wx,KHAL_ZS[k]))<48)return true
 }
 for(let b=0;b<BRIDGES_Z.length;b++){
  if(abs(wz-BRIDGES_Z[b])<38&&abs(wx-riverX(BRIDGES_Z[b]))<340)return true
 }
 if(distToGramRoad(wx,wz)<14)return true
 if(!allowVillageRing){
  for(let v=0;v<villages.length;v++){
   if(hypot(wx-villages[v][0],wz-villages[v][1])<158)return true
  }
 }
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
   // Tight delta-elevation bounding sphere so off-view chunks cull cleanly!
   mesh.boundingSphere.center.set(cx,22,cz)
   mesh.boundingSphere.radius=745
  }
  mesh.visible=cnt>0
 }
 load(slot.botMesh,res.botM,res.botC,res.cBot)
 load(slot.aamMesh,res.aamM,res.aamC,res.cAam)
 load(slot.narMesh,res.narM,res.narC,res.cNar)
 load(slot.supMesh,res.supM,res.supC,res.cSup)
 load(slot.bamMesh,res.bamM,res.bamC,res.cBam)
 load(slot.kolMesh,res.kolM,res.kolC,res.cKol)
}

function buildForestSync(slot,a,b){
 slot.a=slot.reqA=a;slot.b=slot.reqB=b
 const counts={botMesh:0,aamMesh:0,narMesh:0,supMesh:0,bamMesh:0,kolMesh:0}
 const saved=seed;seed=((a*7039+b*11023+131)>>>0)||7
 const slopeOk=(tx,tz,ty)=>abs(height(tx+7,tz)-ty)<2.6&&abs(height(tx-7,tz)-ty)<2.6&&abs(height(tx,tz+7)-ty)<2.6
 const place=(key,maxCnt,tx,ty,tz,sx,sy,sz,yaw,hVal,sVal,lVal)=>{
  if(counts[key]>=maxCnt)return
  tree.position.set(tx,ty,tz);tree.rotation.set(0,yaw,0);tree.scale.set(sx,sy,sz);tree.updateMatrix()
  const m=slot[key],idx=counts[key]++
  m.setMatrixAt(idx,tree.matrix)
  m.setColorAt(idx,leaf.setHSL(hVal,sVal,lVal))
 }
 for(let j=0;j<24;j++){
  const X=(a+rand())*1000,Z=(b+rand())*1000,h0=height(X,Z)
  if(h0<4.5||h0>190||n((X/L)*64+31,(Z/L)*64+17)<.42)continue
  const groveR=65+rand()*75
  for(let k=0;k<32;k++){
   const tx=X+(rand()+rand()-1)*groveR,tz=Z+(rand()+rand()-1)*groveR
   if(tx<a*1000||tx>=(a+1)*1000||tz<b*1000||tz>=(b+1)*1000)continue
   const ty=height(tx,tz),wx=tx-L*Math.round(tx/L),wz=tz-L*Math.round(tz/L)
   if(isWildBlocked(wx,wz,ty,false)||!slopeOk(tx,tz,ty))continue
   const p=rand(),yaw=rand()*tau
   if(p<.04)place('botMesh',MAX_BOT,tx,ty,tz,20,17,20,yaw,.31,.58,.27)
   else if(p<.46){const sz=13+rand()*7;place('aamMesh',MAX_AAM,tx,ty,tz,sz*.9,sz*.94,sz*.9,yaw,.29+(rand()-.5)*.05,.62,.29)}
   else if(p<.66){const sz=14+rand()*6;place('narMesh',MAX_NAR,tx,ty,tz,sz*.74,sz*.96,sz*.74,yaw,.27,.60,.33)}
   else if(p<.82){const sz=13+rand()*6;place('supMesh',MAX_SUP,tx,ty,tz,sz*.66,sz*1.02,sz*.66,yaw,.28,.62,.35)}
   else if(p<.92){const sz=12+rand()*4;place('bamMesh',MAX_BAM,tx,ty,tz,sz*.78,sz*.95,sz*.78,yaw,.25,.64,.36)}
   else{const sz=7+rand()*3;place('kolMesh',MAX_KOL,tx,ty,tz,sz*.85,sz*.88,sz*.85,yaw,.24,.70,.40)}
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
   o.boundingSphere.center.set(cx,22,cz);o.boundingSphere.radius=745
  }
  o.visible=cnt>0
 }
}

let lastGrowCx=1e9,lastGrowCz=1e9,lastGrowShadow=-1,pendingForest=0
function grow(x,z,aglNow=0,immediate=false){
 const cx=floor(x/1000),cz=floor(z/1000),shFlag=aglNow<360?1:0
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
  const dx=(slot.a+.5)*1000-x,dz=(slot.b+.5)*1000-z,d2=dx*dx+dz*dz
  const inShadowBox=shFlag===1&&abs(dx)<520&&abs(dz)<520
  const isNear=d2<920*920
  const showKola=d2<1550*1550
  slot.botMesh.castShadow=slot.aamMesh.castShadow=slot.narMesh.castShadow=slot.supMesh.castShadow=slot.bamMesh.castShadow=inShadowBox
  slot.kolMesh.castShadow=inShadowBox&&d2<420*420
  slot.botMesh.geometry=isNear?botGeo:botFarGeo
  slot.aamMesh.geometry=isNear?aamGeo:aamFarGeo
  slot.narMesh.geometry=isNear?narGeo:narFarGeo
  slot.supMesh.geometry=isNear?supGeo:supFarGeo
  slot.bamMesh.geometry=isNear?bamGeo:bamFarGeo
  slot.kolMesh.geometry=isNear?kolGeo:kolFarGeo
  slot.kolMesh.visible=showKola&&slot.kolMesh.count>0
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

const sun=new T.DirectionalLight(0xfffaf0,3.1),hemi=new T.HemisphereLight(0x6ba6e8,0x375436,1.05)
scene.add(sun,sun.target,hemi)
r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;sun.castShadow=true
sun.shadow.mapSize.setScalar(mobile?2048:3072)
Object.assign(sun.shadow.camera,{left:-340,right:340,bottom:-340,top:340,near:10,far:1800})
sun.shadow.normalBias=.55;sun.shadow.bias=-.0002

const craft=new T.Group();scene.add(craft)
function piece(geo,mat,x=0,y=0,z=0,parent=craft){const o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;parent.add(o);return o}
const aircraft=buildAircraft(scene,craft)

// ============================================================================
// ORGANIZED BANGLADESHI VILLAGES ('GRAM'):
// - Homestead Compounds ('Bari') on raised earthen 'Bhiti' plinths around 'Uthan' courtyards
// - Authentic Chouchala (4-hipped) & Dochala (2-pitched) corrugated Tin-Shed Houses ('Tin-Chaler Bari')
//   with front covered 'Baranda' verandas, timber/bamboo posts & warm glowing windows
// - Rectangular Village 'Pukur' Ponds with earthen 'Pukur Par' banks, shimmering pond water & brick 'Ghat' steps
// - White-Domed Rural 'Gram-er Masjid' & Tin-Roofed Bazaar 'Cha-er Dokan' Lantern Stalls
// ============================================================================
const settlements=new T.Group();scene.add(settlements)
const world=createWorld({scene,settlements,height,roadAt,riverX,khalZs:KHAL_ZS,khalZAt,L})
let windowMat,lampBulbMat,smoke
{
 const savedSeed=seed;seed=987654321

 // Sculpted 4-hipped Bangladeshi 'Chouchala' corrugated tin roof (1.18x overhanging eaves & hipped ridge!)
 const chouchalaGeo=new T.BufferGeometry()
 chouchalaGeo.setAttribute('position',new T.Float32BufferAttribute([
  // Front hipped tin slope (+Z)
  -.60,0,.58,   .60,0,.58,   .30,.95,0,
  -.60,0,.58,   .30,.95,0,  -.30,.95,0,
  // Back hipped tin slope (-Z)
   .60,0,-.58, -.60,0,-.58, -.30,.95,0,
   .60,0,-.58, -.30,.95,0,   .30,.95,0,
  // Left hipped triangle (-X)
  -.60,0,-.58, -.60,0,.58,  -.30,.95,0,
  // Right hipped triangle (+X)
   .60,0,.58,   .60,0,-.58,  .30,.95,0,
 ],3))
 chouchalaGeo.computeVertexNormals()

 // Sculpted 2-pitched Bangladeshi 'Dochala' corrugated tin roof (overhanging gable eaves!)
 const dochalaGeo=new T.BufferGeometry()
 dochalaGeo.setAttribute('position',new T.Float32BufferAttribute([
  -.58,0,.58,   .58,0,.58,   .58,.88,0,   -.58,0,.58,   .58,.88,0,  -.58,.88,0,
   .58,0,-.58, -.58,0,-.58, -.58,.88,0,    .58,0,-.58, -.58,.88,0,   .58,.88,0,
  -.54,0,-.54, -.54,0,.54,  -.54,.86,0,
   .54,0,.54,   .54,0,-.54,  .54,.86,0,
 ],3))
 dochalaGeo.computeVertexNormals()

 // 8 Non-overlapping Homestead Bari plot offsets per village (all clear of x=0 & z=0 lanes, Masjid [-56,-54], and Pukur [+64,-56]!)
 const BARI_PLOTS=[
  [-96,-54, 0],  [-96, 52, 0],  [-46, 54, PI],  [ 48, 54, PI],
  [ 98, 52, PI], [112,-54, PI], [-48,104, 0],   [ 50,104, 0],
 ]

 const mainHouses=[],sideHouses=[],bhitis=[],lamps=[],pukurs=[],masjids=[]
 for(const [vx,vz] of villages){
  const vGround=height(vx,vz)
  if(vGround<4.2)continue

  // Village Pukur (Homestead Pond) at (vx+64, vz-56): use max terrain corner so pond water is NEVER covered by ground!
  const px=vx+64,pz=vz-56
  const py=max(height(px,pz),height(px-13,pz),height(px+13,pz),height(px,pz-17),height(px,pz+17))
  if(height(px,pz)>4.0)pukurs.push({x:px,y:py,z:pz})

  // Rural Bangladeshi White-Domed Masjid at (vx-54, vz-52)
  const mx=vx-54,mz=vz-52,my=height(mx,mz)
  if(my>4.0)masjids.push({x:mx,y:my,z:mz})

  // Bamboo/Iron Village Lane Lanterns & Bazaar Tea-Stall Lights along the cross-lanes
  for(const s of [-2,-1,1,2]){
   const lx=vx+s*36,lz=vz+7.5,ly=height(lx,lz)
   if(ly>4.0)lamps.push({x:lx,y:ly,z:lz})
  }

  // 8 Organized Homestead Compounds ('Bari' with raised 'Bhiti' courtyard + L-shaped Chouchala & Dochala Tin-Shed Houses!)
  for(const [ox,oz,baseYaw] of BARI_PLOTS){
   const bx=vx+ox+(rand()-.5)*4,bz=vz+oz+(rand()-.5)*4
   const by=height(bx,bz)
   if(by<4.2||abs(bx-roadAt(bz))<28)continue
   // Use minimum corner ground elevation + deep plinth so NO house or bhiti ever floats!
   const minCornerY=min(by,height(bx-9,bz-9),height(bx+9,bz+9))
   const bhitiTop=max(by,minCornerY)+.48
   const yaw=baseYaw+(rand()-.5)*.06
   const cy=cos(yaw),sy=sin(yaw)
   bhitis.push({x:bx,y:bhitiTop,z:bz,yaw,w:22,d:21})

   // Main Chouchala Boshot-Ghor on back edge of uthan facing courtyard (+Z in local frame)
   const mw=10.4+rand()*2.2,md=6.2+rand()*1.0,mh=3.8+rand()*1.1
   const mxH=bx-5.2*sy,mzH=bz-5.2*cy
   mainHouses.push({x:mxH,y:bhitiTop,z:mzH,yaw,w:mw,d:md,h:mh})

   // Side Dochala Ranna-Ghor / Guest Tin-Shed at 90 deg on left edge of uthan (guaranteed >= 4m gap from main house!)
   const sw=6.8+rand()*1.4,sd=4.6+rand()*.8,sh=3.1+rand()*.7
   const sxH=bx-6.4*cy+3.4*sy,szH=bz+6.4*sy+3.4*cy
   sideHouses.push({x:sxH,y:bhitiTop,z:szH,yaw:yaw+PI/2,w:sw,d:sd,h:sh})
  }
 }

 const dummy=new T.Object3D(),col=new T.Color()

 // 1. Sunken Earthen 'Bhiti' Courtyard Plinths (height 2.4m so bottom sits -1.9m underground: 0% floating!)
 const bhitiMesh=new T.InstancedMesh(new T.BoxGeometry(1,2.4,1),new T.MeshStandardMaterial({color:0x6d5a43,roughness:.95}),max(1,bhitis.length))
 bhitis.forEach((b,i)=>{
  dummy.position.set(b.x,b.y-1.2,b.z);dummy.rotation.set(0,b.yaw,0);dummy.scale.set(b.w,1,b.d);dummy.updateMatrix()
  bhitiMesh.setMatrixAt(i,dummy.matrix)
 })
 bhitiMesh.count=bhitis.length;bhitiMesh.receiveShadow=true
 settlements.add(bhitiMesh)

 // 2. Tin-Chaler Bari Walls, Metallic Corrugated Chouchala & Dochala Tin Roofs, Front Baranda Verandas, Doors & Windows!
 const totalHouses=mainHouses.length+sideHouses.length
 const tinRoofMat=new T.MeshStandardMaterial({roughness:.38,metalness:.46,flatShading:true,side:T.DoubleSide})
 const wallMesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.82,metalness:.08}),max(1,totalHouses))
 const chouchalaMesh=new T.InstancedMesh(chouchalaGeo,tinRoofMat,max(1,mainHouses.length))
 const dochalaMesh=new T.InstancedMesh(dochalaGeo,tinRoofMat,max(1,sideHouses.length))
 const barandaRoofMesh=new T.InstancedMesh(new T.BoxGeometry(1.06,.09,2.1),tinRoofMat,max(1,mainHouses.length))
 const postMesh=new T.InstancedMesh(new T.CylinderGeometry(.09,.10,1,5),new T.MeshStandardMaterial({color:0x543822,roughness:.88}),max(1,mainHouses.length*4))
 const doorMesh=new T.InstancedMesh(new T.BoxGeometry(1.25,2.35,.22),new T.MeshStandardMaterial({color:0x4a2e1b,roughness:.86}),max(1,totalHouses))
 windowMat=new T.MeshBasicMaterial({color:0xffd685})
 const windowMesh=new T.InstancedMesh(new T.PlaneGeometry(1.25,1.35),windowMat,max(1,totalHouses*4))

 // Authentic Bangladeshi rural wall & corrugated tin roof palettes:
 // Walls: woven golden bamboo/mud, corrugated pale-blue/mint-green tin, brick terracotta, cream lime-wash
 const wallColors=[0xd9c29c,0xc4dcd6,0xe8dcc4,0xb85a44,0xd4e2cf,0xc9b18a,0xf0eadc]
 // Tin Roofs: bright galvanized silver tin, oxide rust-red tin, bottle-green tin, weathered galvanized zinc
 const tinColors=[0xd0d8e0,0xa84330,0x2e664a,0xb8c2cc,0x943d2c,0xc4cdd6]

 let wi=0,pi=0,hi=0
 const smokeAt=[]
 const addHouseCommon=(h,isMain)=>{
  const cy=cos(h.yaw),sy=sin(h.yaw),idx=hi++
  dummy.rotation.set(0,h.yaw,0)
  // House walls resting flush on bhiti plinth
  dummy.position.set(h.x,h.y+h.h*.5,h.z);dummy.scale.set(h.w,h.h,h.d);dummy.updateMatrix()
  wallMesh.setMatrixAt(idx,dummy.matrix)
  wallMesh.setColorAt(idx,col.setHex(wallColors[floor(rand()*wallColors.length)]))
  // Wooden front door facing courtyard (+Z local)
  dummy.position.set(h.x+(h.d*.5+.04)*sy,h.y+1.2,h.z+(h.d*.5+.04)*cy)
  dummy.scale.set(1,1,1);dummy.updateMatrix()
  doorMesh.setMatrixAt(idx,dummy.matrix)
  // Warm tungsten/lantern windows on front & back walls
  for(const side of [1,-1]){
   for(const offFrac of [-.28,.28]){
    const off=offFrac*h.w
    dummy.rotation.set(0,h.yaw+(side>0?0:PI),0)
    dummy.position.set(
     h.x+off*cy+side*(h.d*.5+.08)*sy,
     h.y+h.h*.56,
     h.z-off*sy+side*(h.d*.5+.08)*cy,
    )
    dummy.scale.set(1,1,1);dummy.updateMatrix()
    windowMesh.setMatrixAt(wi++,dummy.matrix)
   }
  }
  if(!isMain&&idx%5===0)smokeAt.push({x:h.x,y:h.y+h.h+1.8,z:h.z})
 }

 mainHouses.forEach((h,i)=>{
  addHouseCommon(h,true)
  const cy=cos(h.yaw),sy=sin(h.yaw)
  const roofHex=tinColors[floor(rand()*tinColors.length)]
  dummy.rotation.set(0,h.yaw,0)
  dummy.position.set(h.x,h.y+h.h-.08,h.z);dummy.scale.set(h.w,h.h*.58,h.d);dummy.updateMatrix()
  chouchalaMesh.setMatrixAt(i,dummy.matrix)
  chouchalaMesh.setColorAt(i,col.setHex(roofHex))
  // Sloped front corrugated tin 'Baranda' (veranda awning) + 4 wooden veranda posts!
  const bDist=h.d*.5+.95
  dummy.position.set(h.x+bDist*sy,h.y+h.h*.74,h.z+bDist*cy)
  dummy.rotation.set(.20,h.yaw,0,'YXZ')
  dummy.scale.set(h.w,1,1);dummy.updateMatrix()
  barandaRoofMesh.setMatrixAt(i,dummy.matrix)
  barandaRoofMesh.setColorAt(i,col.setHex(roofHex))
  for(const pxFrac of [-.44,-.15,.15,.44]){
   const pox=pxFrac*h.w,pFwd=h.d*.5+1.82
   dummy.rotation.set(0,h.yaw,0)
   dummy.position.set(h.x+pox*cy+pFwd*sy,h.y+h.h*.35,h.z-pox*sy+pFwd*cy)
   dummy.scale.set(1,h.h*.70,1);dummy.updateMatrix()
   postMesh.setMatrixAt(pi++,dummy.matrix)
  }
 })

 sideHouses.forEach((h,i)=>{
  addHouseCommon(h,false)
  dummy.rotation.set(0,h.yaw,0)
  dummy.position.set(h.x,h.y+h.h-.08,h.z);dummy.scale.set(h.w,h.h*.52,h.d);dummy.updateMatrix()
  dochalaMesh.setMatrixAt(i,dummy.matrix)
  dochalaMesh.setColorAt(i,col.setHex(tinColors[floor(rand()*tinColors.length)]))
 })

 wallMesh.count=doorMesh.count=hi
 chouchalaMesh.count=barandaRoofMesh.count=mainHouses.length
 dochalaMesh.count=sideHouses.length
 postMesh.count=pi;windowMesh.count=wi
 wallMesh.castShadow=wallMesh.receiveShadow=true
 chouchalaMesh.castShadow=dochalaMesh.castShadow=barandaRoofMesh.castShadow=true
 smoke=createSmoke(settlements,smokeAt,timeUniform)
 settlements.add(wallMesh,chouchalaMesh,dochalaMesh,barandaRoofMesh,postMesh,doorMesh,windowMesh)

 // 3. Village 'Pukur' Ponds (Earthen Pukur-Par Embankment + Reflective Pond Water + Stepped Red-Brick Ghat!)
 if(pukurs.length){
  const pukurWaterGeo=new T.PlaneGeometry(26,34);pukurWaterGeo.rotateX(-PI/2)
  const pukurWaterMat=new T.MeshPhysicalMaterial({
   color:0x134e48,roughness:.09,metalness:.08,clearcoat:1,clearcoatRoughness:.06,
  })
  const pukurWaterMesh=new T.InstancedMesh(pukurWaterGeo,pukurWaterMat,pukurs.length)
  const parMat=new T.MeshStandardMaterial({color:0x3b5c28,roughness:.92})
  const ghatMat=new T.MeshStandardMaterial({color:0xa44a35,roughness:.88})
  const parMesh=new T.InstancedMesh(new T.BoxGeometry(1,2.4,1),parMat,pukurs.length*4)
  const ghatMesh=new T.InstancedMesh(new T.BoxGeometry(3.8,1.8,5.6),ghatMat,pukurs.length*3)
  let pri=0,ghi=0
  pukurs.forEach((pk,i)=>{
   dummy.rotation.set(0,0,0);dummy.scale.set(1,1,1)
   dummy.position.set(pk.x,pk.y+.36,pk.z);dummy.updateMatrix()
   pukurWaterMesh.setMatrixAt(i,dummy.matrix)
   // 4 surrounding grassy earthen 'pukur par' banks (top at pk.y+0.76, sunk -1.64m underground!)
   for(const [bx,bz,bw,bd] of [[0,-18.4,32,3.4],[0,18.4,32,3.4],[-14.4,0,3.4,40],[14.4,0,3.4,40]]){
    dummy.position.set(pk.x+bx,pk.y-.44,pk.z+bz);dummy.scale.set(bw,1,bd);dummy.updateMatrix()
    parMesh.setMatrixAt(pri++,dummy.matrix)
   }
   // 3 descending brick 'pukur ghat' steps on west bank leading into the pond water!
   for(let st=0;st<3;st++){
    dummy.scale.set(1,1,1)
    dummy.position.set(pk.x-13.4+st*1.25,pk.y-.04-st*.18,pk.z);dummy.updateMatrix()
    ghatMesh.setMatrixAt(ghi++,dummy.matrix)
   }
  })
  parMesh.count=pri;ghatMesh.count=ghi
  pukurWaterMesh.receiveShadow=parMesh.receiveShadow=ghatMesh.receiveShadow=true
  settlements.add(pukurWaterMesh,parMesh,ghatMesh)
 }

 // 4. White-Domed Bangladeshi Rural 'Gram-er Masjid' (Prayer Hall + 3 White Domes + 4 Slender Corner Minarets!)
 if(masjids.length){
  const mWallMat=new T.MeshStandardMaterial({color:0xf6f3ea,roughness:.82})
  const mDomeMat=new T.MeshStandardMaterial({color:0xffffff,roughness:.52})
  const mTrimMat=new T.MeshStandardMaterial({color:0x1e6b52,roughness:.65})
  const hallM=new T.InstancedMesh(new T.BoxGeometry(13,6.8,18),mWallMat,masjids.length)
  const parapetM=new T.InstancedMesh(new T.BoxGeometry(13.5,.85,18.5),mTrimMat,masjids.length)
  const domeM=new T.InstancedMesh(new T.SphereGeometry(1,14,10,0,tau,0,PI*.58),mDomeMat,masjids.length*3)
  const minarM=new T.InstancedMesh(new T.CylinderGeometry(.42,.52,13.5,8),mWallMat,masjids.length*4)
  const minarCapM=new T.InstancedMesh(new T.ConeGeometry(.62,2.2,8),mTrimMat,masjids.length*4)
  let di=0,mi=0
  masjids.forEach((m,i)=>{
   dummy.rotation.set(0,0,0);dummy.scale.set(1,1,1)
   dummy.position.set(m.x,m.y+2.8,m.z);dummy.updateMatrix();hallM.setMatrixAt(i,dummy.matrix)
   dummy.position.set(m.x,m.y+6.5,m.z);dummy.updateMatrix();parapetM.setMatrixAt(i,dummy.matrix)
   for(const [dz,dr] of [[0,3.4],[-5.2,2.2],[5.2,2.2]]){
    dummy.position.set(m.x,m.y+6.7,m.z+dz);dummy.scale.set(dr,dr*1.05,dr);dummy.updateMatrix()
    domeM.setMatrixAt(di++,dummy.matrix)
   }
   for(const sx of [-6.3,6.3])for(const sz of [-8.8,8.8]){
    dummy.scale.set(1,1,1)
    dummy.position.set(m.x+sx,m.y+6.0,m.z+sz);dummy.updateMatrix();minarM.setMatrixAt(mi,dummy.matrix)
    dummy.position.set(m.x+sx,m.y+13.8,m.z+sz);dummy.updateMatrix();minarCapM.setMatrixAt(mi++,dummy.matrix)
   }
  })
  domeM.count=di;minarM.count=minarCapM.count=mi
  hallM.castShadow=domeM.castShadow=minarM.castShadow=true
  settlements.add(hallM,parapetM,domeM,minarM,minarCapM)
 }

 // 5. Village Lane Lanterns
 lampBulbMat=new T.MeshBasicMaterial({color:0xffcf78})
 if(lamps.length){
  const postM=new T.InstancedMesh(new T.CylinderGeometry(.12,.16,5.4,5),new T.MeshStandardMaterial({color:0x4a3826,roughness:.85}),lamps.length)
  const bulbM=new T.InstancedMesh(new T.SphereGeometry(.36,6,5),lampBulbMat,lamps.length)
  lamps.forEach((l,i)=>{
   dummy.rotation.set(0,0,0);dummy.scale.set(1,1,1)
   dummy.position.set(l.x,l.y+2.5,l.z);dummy.updateMatrix();postM.setMatrixAt(i,dummy.matrix)
   dummy.position.set(l.x,l.y+5.4,l.z);dummy.updateMatrix();bulbM.setMatrixAt(i,dummy.matrix)
  })
  settlements.add(postM,bulbM)
 }
 seed=savedSeed
}

const underwaterWorld=createUnderwaterWorld({settlements,height,riverX,timeUniform,L})

const onPaved=(x,z)=>{
 const wx=x-L*Math.round(x/L),wz=z-L*Math.round(z/L)
 return (abs(wx-865)<34&&abs(wz+3350)<680)||(wx>=890&&wx<=976&&wz>=-3354&&wz<=-3015)
}
const meadow=createMeadow(scene,height,timeUniform,(x,z)=>{
 const wx=x-L*Math.round(x/L),wz=z-L*Math.round(z/L)
 return onPaved(x,z)||abs(wx-roadAt(wz))<14||distToGramRoad(wx,wz)<8||villages.some(([vx,vz])=>hypot(wx-vx,wz-vz)<140)
},!mobile)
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
hud=createHud({radarCanvas:$('radar'),roadAt,riverX,khalZs:KHAL_ZS,gates,L})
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
const dayGrdCol=new T.Color(0x355233),nightGrdCol=new T.Color(0x1f3554)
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
 sun.castShadow=sun.intensity>.14&&aglNow<520
 const lampGlow=clamp(daylight.night+skyUniforms.dusk.value*.65+ov*.42)
 windowMat.color.setHex(0x34424c).lerp(winWarmCol,lampGlow)
 if(lampBulbMat)lampBulbMat.color.setHex(0x55606a).lerp(lampWarmCol,lampGlow)
 refreshEnvMap(hour)
}

const setAssist=on=>{
 flight.assist=on
 $('assist').textContent=on?'Assist: On':'Assist: Off'
 message(on?'Assist on  ·  Coordinated turns, L1/R1 flat turn & stall protection':'Full simulator  ·  Manual controls, L1/R1 flat turn & trim enabled',3.2)
 wakeCtrlBar()
}
$('assist').onclick=()=>setAssist(!flight.assist)

const cycleWeather=()=>{
 const w=atmosphere.cycle()
 $('weather').textContent=w.name
 message('Weather  ·  '+w.name+(w.name==='Thunder'?' (Monsoon Storm + Lightning)':w.name==='Snowfall'?' (Winter Frost & Snowfall)':w.name==='Dynamic'?' (Auto Weather Cycle)':''),2.4)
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
  ?'Take off from Runway 36, fly a delta circuit over the river & villages, and land smoothly on the runway or river.'
  :free
  ?'Free flight: skim over Bangladeshi paddy fields, tin-shed villages, ponds & river noukas, or climb above the 3D cloud sea.'
  :'Take off from Runway 36 and follow eight golden rings north across the Bengal river delta.'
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
   cTop.innerHTML=
    `<span class="ci"><b class="ps dp" id="ib-dpu">↑</b>Time</span>`+
    `<span class="ci"><b class="ps dp" id="ib-dpr">→</b>Weather</span>`+
    `<span class="ci"><b class="ps dp" id="ib-dpd">↓</b>HUD</span>`+
    `<span class="ci"><b class="ps dp" id="ib-dpl">←</b>Assist</span>`+
    `<span class="ci"><b class="ps tr" id="ib-tr">${PS_SVG.tr}</b>Cam</span>`+
    `<span class="ci"><b class="ps sh" id="ib-l3">L3</b>Snd</span>`+
    `<span class="ci"><b class="ps sh" id="ib-sh">SHR</b>Rst</span>`+
    `<span class="ci"><b class="ps sh" id="ib-opt">OPT</b>Menu</span>`
   // Left Edge: Bank/Pitch, L1/R1 Fast Flat Turn & Free-Look
   cLeft.innerHTML=
    `<span class="ci"><b class="ps st" id="ib-ls">L</b>Bank / Pitch</span>`+
    `<span class="ci"><b class="ps sh" id="ib-l1">L1</b><b class="ps sh" id="ib-r1">R1</b>Flat Turn</span>`+
    `<span class="ci"><b class="ps st" id="ib-rs">R</b>Free Look</span>`
   cRight.innerHTML=
    `<span class="ci">Thrust<b class="ps sh" id="ib-l2">L2</b><b class="ps sh" id="ib-r2">R2</b></span>`+
    `<span class="ci">Boost<b class="ps x" id="ib-x">${PS_SVG.x}</b></span>`+
    `<span class="ci">Flap<b class="ps sq" id="ib-sq">${PS_SVG.sq}</b></span>`+
    `<span class="ci">Brake<b class="ps o" id="ib-o">${PS_SVG.o}</b></span>`
  }else{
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
   cLeft.innerHTML=
    `<span class="ci"><b class="kb" id="kb-ws">W/S</b>Pitch</span>`+
    `<span class="ci"><b class="kb" id="kb-ad">A/D</b>Bank</span>`+
    `<span class="ci"><b class="kb" id="kb-qe">Q/E</b>Flat Turn</span>`+
    `<span class="ci"><b class="kb" id="kb-lk">I/J/K/L</b>Look</span>`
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
  ?'PlayStation Controller connected  ·  L1/R1 for smooth fast flat turns · Left Stick bank & pitch'
  :mode==='kbd'
  ?'Keyboard active  ·  Enter to fly · Q/E Fast Flat Turn · M Weather · N Time · H HUD · C Camera'
  :'Touch joystick pitch & bank  ·  ◀ ▶ Fast flat turn  ·  Right slider throttle'
 wakeCtrlBar()
 renderCtrlBar()
 syncMenuFocus()
}

document.body.classList.add('mode-'+inputMode)
$('touch').hidden=inputMode!=='touch'
$('hint').textContent=mobile
 ?'Touch screen for touch controls  ·  Connect PlayStation controller or Keyboard anytime'
 :'Enter / Space to fly · W/S Pitch · A/D Bank · Q/E Flat Turn · ↑/↓ Throttle · M Weather · N Time'
renderCtrlBar()

window.addEventListener('pointerdown',e=>{
 const onFsBtn=!!e.target?.closest?.('#fs,#fsMenu')
 if((!onFsBtn||!pad)&&(e.pointerType==='touch'||(mobile&&e.pointerType!=='')))setInputMode('touch')
 if(mobile&&playing&&wantFs&&!getFsEl()&&!onFsBtn&&e.target?.id!=='pause'){
  enterFullscreenQuiet()
 }
},{passive:true})
window.addEventListener('gamepadconnected',()=>{setInputMode('pad');message('PlayStation Controller Connected  ·  L1/R1 Flat Turn ready',2.4)})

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

 const rx=dead(rStickX),ry=dead(rStickY)
 if(rx||ry){
  orbitYaw=clamp(orbitYaw+rx*dt*2.2,-PI*.95,PI*.95)
  orbitPitch=clamp(orbitPitch+ry*dt*1.85,-.95,1.12)
  orbitHold=1.6
 }
}

function swimStep(dt,roll,liftInput,flatInput=0){
 yaw+=(roll*.65+flatInput*1.15)*dt
 bank+=(roll*.65-bank)*dt*2.4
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
  message(fast?'Breached out of the river!':'Floating on water  ·  Throttle up & pull back to lift off',5)
 }
}
function dive(){
 underwater=true;spd=flight.vel.length()*.58;gamma=flight.gamma*.4;yaw=flight.yaw;pitch=flight.pitch;bank=flight.bank
 P.y=-1.2;message('Underwater  ·  Explore the river fish & shapla beds, pull back to surface',6)
}

function step(dt){
 const shape=x=>Math.sign(x)*Math.pow(abs(x),1.24)
 let roll=shape(clamp(joy.x+dead(pad?.axes?.[0]||0)+(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0),-1,1))
 const liftInput=shape(clamp(-joy.y+dead(pad?.axes?.[1]||0)+(keys.KeyW?1:0)-(keys.KeyS?1:0),-1,1))
 // L1 (button 4) / R1 (button 5), Q / E, or touch ◀ / ▶ drive smooth fast wings-level flat turn!
 const flatTurnCmd=clamp(rudderTouch+(keys.KeyE?1:0)-(keys.KeyQ?1:0)+button(5)-button(4),-1,1)
 const boost=!!(keys.ShiftLeft||keys.ShiftRight||button(0)>.45||touchBoost)
 const brake=!!(keys.KeyB||button(1)>.45||touchBrake)
 activeBoost=boost;activeBrake=brake
 const thrDelta=(keys.ArrowUp||keys.Equal?1:0)-(keys.ArrowDown||keys.Minus?1:0)+button(7)-button(6)
 gas=clamp(gas+dt*.58*thrDelta)
 clock+=dt
 if(underwater){swimStep(dt,roll,liftInput,flatTurnCmd);return}

 // Gentle runway localizer alignment on final approach when Assist is On & controls neutral
 if(flight.assist&&!flight.onGround&&abs(roll)<.12&&abs(flatTurnCmd)<.08&&gas<.55){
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
 const events=flight.step(dt,{pitch:liftInput,roll,yaw:flatTurnCmd,trim:(keys.KeyZ?1:0)-(keys.KeyX?1:0),flaps,brake,boost})
 spd=flight.vel.length();yaw=flight.yaw;pitch=flight.pitch;bank=flight.bank;gamma=flight.gamma;rolling=flight.onGround
 for(const e of events){
  if(e.type==='ditch'){dive();return}
  if(e.type==='scrape')message('Terrain skid  ·  Guardian levelled wings, throttle up to climb',3.5)
  if(e.type==='airborne'){message('Airborne  ·  Soar over the delta or Boost above the cloud sea!',2.8)}
  if(e.type==='touchdown'){
   sfx.touchdown(e.sink,false);aircraft.spawnTouchdownSmoke(flight.vel)
   message(e.sink<1.6?'Butter landing!  ·  Hold Brake to stop':e.sink<3.6?'Smooth touchdown  ·  Hold Brake to slow down':'Firm landing  ·  Touchdown absorbed safely',3.4)
  }
  if(e.type==='splash'){
   sfx.touchdown(e.sink,true)
   message('Amphibious river landing!  ·  Water-taxi or open full throttle to lift off',3.6)
  }
 }
 if(prevY<1580&&P.y>=1580&&clock-highNotice>22){
  highNotice=clock
  message('Above the 3D Cloud Sea!  ·  Look down to view the clouds beneath you',3.8)
 }
 const g=!free&&gates[gate]
 if(g&&(prevZ-g.z)*(P.z-g.z)<=0&&P.distanceTo(g)<92){
  gate++;sfx.chime()
  message(gate===8?'Bengal Delta Passage complete!  ·  Enjoy free flight':'Ring '+gate+' / 8   ·   Clear')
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
  dt,clock,playing,gas,elevator:flight.elevator,aileron:flight.aileron,
  rudder:clamp(flight.rudder+flight.flatTurn*.45,-1,1),
  flapsDown:flaps,gload:flight.gload,ias:flight.ias,night:daylight.night,dusk:skyUniforms.dusk.value,
  agl,onWater:flight.onWater,underwater,vel:flight.vel,
 })

 // Smooth vibration-free camera tracking (tracks both banked turns and L1/R1 flat turns silkily!)
 smoothG+=(clamp(flight.gload,-1.2,4.2)-smoothG)*min(1,dt*5.5)
 const yawFollowRate=5.8+abs(flight.flatTurn)*1.6
 camYaw+=atan2(sin(yaw-camYaw),cos(yaw-camYaw))*(1-exp(-dt*yawFollowRate))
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
  const lookPitch=clamp(camPitch*.74-orbitPitch,-1.24,1.24)
  forward.set(sin(lookYaw),0,-cos(lookYaw));right.set(cos(lookYaw),0,sin(lookYaw))
  const d=preview?15.5:((cam.aspect<1?16.2/cam.aspect**.44:11.6)*(view===2?1.78:1))
  const gCushion=playing?clamp((smoothG-1)*.32,-.40,.75):0
  const turnLead=playing?clamp((-bank*.85+flight.flatTurn*.42),-1.2,1.2)*cos(orbitYaw):0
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
 deckMat.uniforms.fade.value=clamp(abs(cam.position.y-1200)/210,.18,1)

 settlements.position.set(Math.round(P.x/L)*L,0,Math.round(P.z/L)*L)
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

 if(P.y<0){scene.fog.density=.0085;scene.fog.color.setHex(0x0c4e56)}
 else{
  const hCol=skyUniforms.hor.value
  const highClear=1-clamp((cam.position.y-1350)/1500,0,.72)
  scene.fog.density=(.000036+wxState.overcast*.000036*highClear+wxState.snow*.000022*highClear)
  scene.fog.color.setRGB(hCol.r*(1-wxState.overcast*.38*highClear),hCol.g*(1-wxState.overcast*.34*highClear),hCol.b*(1-wxState.overcast*.28*highClear),T.SRGBColorSpace)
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

// Bake exact 512x512 water depth, char/bank shoreline foam & river/khal flow texture directly from land grid
function bakeWaterDepthFromLand(posAttr){
 const stride=513
 for(let j=0;j<WD_N;j++){
  const wz=-L*.5+(j/WD_N)*L
  const rx=riverX(wz),rHalf=riverHalf(wz)
  for(let i=0;i<WD_N;i++){
   const wx=-L*.5+(i/WD_N)*L
   const h=posAttr.getY(j*stride+i)
   const o=(j*WD_N+i)*4
   let khalFlow=0
   if(abs(wx)<3650){
    for(let k=0;k<KHAL_ZS.length;k++){
     khalFlow=max(khalFlow,clamp(1-abs(wz-khalZAt(wx,KHAL_ZS[k]))/45,0,1))
    }
   }
   const rivFlow=max(clamp(1-abs(wx-rx)/(rHalf*1.15),0,1),khalFlow*.7)
   waterDepthBytes[o]=clamp(-h/8,0,1)*255
   waterDepthBytes[o+1]=clamp(-h/24,0,1)*255
   waterDepthBytes[o+2]=clamp(1-abs(h)/3.2,0,1)*255
   waterDepthBytes[o+3]=rivFlow*255
  }
 }
 waterDepthTex.needsUpdate=true
}

async function boot(){
 const setLoad=(pct,txt)=>{$('loadFill').style.width=pct+'%';$('cacheNote').textContent=txt}
 setLoad(12,'Checking local browser cache…')
 await nextFrame()

 // 1. Bengal Delta Terrain + Boro Nodi + Chars + Khal height grids ('terrain-bd-v1' invalidates legacy alpine cache!)
 let terrCache=await loadCached('terrain-bd-v1')
 const pos=land.attributes.position,farPos=farLand.attributes.position
 let terrLoaded=false
 if(terrCache&&terrCache.near?.length===pos.count&&terrCache.far?.length===farPos.count){
  setLoad(38,'Restored Bengal delta, river & khal terrain from cache…')
  for(let i=0;i<pos.count;i++)pos.setY(i,terrCache.near[i])
  for(let i=0;i<farPos.count;i++)farPos.setY(i,terrCache.far[i])
  terrLoaded=true
 }else if(workerPool.available){
  setLoad(22,`Generating 32 km Bengal delta, river, chars & canals on ${workerPool.threads} CPU threads…`)
  const [nearArr,farArr]=await Promise.all([workerPool.computeTerrain(pos),workerPool.computeTerrain(farPos)])
  if(nearArr?.length===pos.count&&farArr?.length===farPos.count){
   for(let i=0;i<pos.count;i++)pos.setY(i,nearArr[i])
   for(let i=0;i<farPos.count;i++)farPos.setY(i,farArr[i])
   saveCached('terrain-bd-v1',{near:nearArr,far:farArr})
   terrLoaded=true
  }
 }
 if(!terrLoaded){
  setLoad(22,'Generating & caching 32 km Bengal delta terrain…')
  await nextFrame()
  const nearArr=new Float32Array(pos.count),farArr=new Float32Array(farPos.count)
  for(let i=0;i<pos.count;i++){const y=height(pos.getX(i),pos.getZ(i));pos.setY(i,y);nearArr[i]=y}
  await nextFrame()
  for(let i=0;i<farPos.count;i++){const y=height(farPos.getX(i),farPos.getZ(i));farPos.setY(i,y);farArr[i]=y}
  saveCached('terrain-bd-v1',{near:nearArr,far:farArr})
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

 // 3. Pre-populate Bangladeshi jungle & pre-compile all WebGL2 FBO + post-processing shaders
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
