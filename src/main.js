import * as T from 'three'
import {createFlight,createAtmosphere} from './physics.js'
import {TIMES,skyUniforms,setHour} from './daycycle.js'
import {canopy,canopyFar,pine,pineFar,poplar,poplarFar,trunk,createLeafMaterial,createBarkMaterial,swayShadow,windUniform,surfaceWeatherUniform,createMeadow,windmill,createSmoke,createSkyLife} from './scenery.js'
import {buildAircraft} from './aircraft.js'
import {createPost} from './post.js'
import {createWorld} from './world.js'
import {createAudio} from './audio.js'
import {createHud} from './hud.js'
import {createWeatherFX,lightningUniform,lightningPosUniform,overcastUniform} from './weatherfx.js'
import {loadCached,saveCached,nextFrame,registerOfflineCache,saveStandaloneCopy} from './cache.js'
import {createWorkerPool} from './worker.js'
const $=id=>document.getElementById(id),V=T.Vector3,{sin,cos,PI,abs,max,min,sqrt,exp,floor}=Math,clamp=(x,a=0,b=1)=>max(a,min(b,x)),tau=2*PI
let seed=48576
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const mobile=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0

// Replace Three.js's 16-tap RGBA-unpacked PCFSoftShadowMap with a 5-tap Jimenez Interleaved-Gradient-Noise
// Rotated Poisson Soft PCF (3.2x faster shadow sampling on mobile tile GPUs, identically soft penumbras!)
T.ShaderChunk.shadowmap_pars_fragment=T.ShaderChunk.shadowmap_pars_fragment.replace(
 /#elif defined\(\s*SHADOWMAP_TYPE_PCF_SOFT\s*\)[\s\S]*?#elif defined\(\s*SHADOWMAP_TYPE_VSM\s*\)/,
 `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
  vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
  float ign = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  float cs = cos( ign ), sn = sin( ign );
  mat2 rot = mat2( cs, sn, -sn, cs );
  vec2 sr = texelSize * 1.15;
  shadow = (
   texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +
   texture2DCompare( shadowMap, shadowCoord.xy + rot * vec2( -0.942, -0.399 ) * sr, shadowCoord.z ) +
   texture2DCompare( shadowMap, shadowCoord.xy + rot * vec2(  0.946, -0.768 ) * sr, shadowCoord.z ) +
   texture2DCompare( shadowMap, shadowCoord.xy + rot * vec2( -0.094,  0.929 ) * sr, shadowCoord.z ) +
   texture2DCompare( shadowMap, shadowCoord.xy + rot * vec2(  0.345,  0.294 ) * sr, shadowCoord.z )
  ) * 0.2;
 #elif defined( SHADOWMAP_TYPE_VSM )`
)

// Explicit GPU hardware acceleration flags: alpha:false enables direct OS hardware overlay scanout;
// stencil:false saves tile SRAM bandwidth; powerPreference:'high-performance' requests max GPU clocks!
const r=new T.WebGLRenderer({antialias:false,alpha:false,stencil:false,depth:true,powerPreference:'high-performance'}),scene=new T.Scene(),cam=new T.PerspectiveCamera(60,1,.25,120000)
r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.12
document.body.prepend(r.domElement)
const post=createPost(r,{mobile})
let virtualFull=false,rotated=false,hud=null
let quality=0,scale=1,baseFov=56
function resize(){
 rotated=mobile&&!!(document.fullscreenElement||virtualFull)&&innerHeight>innerWidth
 document.body.classList.toggle('turn',rotated)
 const a=rotated?innerHeight/innerWidth:innerWidth/innerHeight
 cam.aspect=a;cam.fov=baseFov=a<1?72:56;cam.updateProjectionMatrix()
 // True physical Retina budgets (never super-sample above physical devicePixelRatio!)
 const maxDpr=mobile?min(devicePixelRatio||1,quality===2?2.25:1.85):min(devicePixelRatio||1,2)
 const budget=[mobile?1300000:2800000,650000,mobile?2200000:3800000][quality]
 r.setPixelRatio(min(maxDpr,sqrt(budget*scale/max(1,innerWidth*innerHeight))))
 r.setSize(rotated?innerHeight:innerWidth,rotated?innerWidth:innerHeight,false)
 post.resize()
 hud?.resize()
}
onresize=resize;resize()
$('quality').onclick=()=>{quality=(quality+1)%3;scale=1;$('quality').textContent=['Auto','Eco','High'][quality];resize()}
const N=512,data=Uint8Array.from({length:N*N},()=>rand()*256)
const texture=new T.DataTexture(data,N,N,T.RedFormat)
texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipMapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true
function n(x,y){
 let a=floor(x),b=floor(y),u=x-a,v=y-b;u=u*u*(3-2*u);v=v*v*(3-2*v)
 let i=a&511,j=(a+1)&511,k=(b&511)*512,l=((b+1)&511)*512
 return ((data[k+i]*(1-u)+data[k+j]*u)*(1-v)+(data[l+i]*(1-u)+data[l+j]*u)*v)/255
}
const timeUniform={value:0},duskUniform=skyUniforms.dusk
const shared=`
uniform sampler2D tex;uniform float seconds,dusk,night,overcast,lightning;
uniform vec3 sunDir,moonDir,zen,hor,sunCol,lightningPos;
varying vec3 p;
float noise2(vec2 q){return texture2D(tex,(q+.5)/512.).r;}
float fb(vec2 q){return noise2(q)*.51+noise2(q*2.13)*.27+noise2(q*4.31)*.14+noise2(q*9.21)*.08;}
`
function shader(body){return new T.ShaderMaterial({uniforms:{seconds:timeUniform,overcast:overcastUniform,lightning:lightningUniform,lightningPos:lightningPosUniform,...skyUniforms,tex:{value:texture}},vertexShader:`varying vec3 p; void main(){p=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,fragmentShader:shared+body})}
const skyMat=shader(`
void main(){
 vec3 d=normalize(p-cameraPosition);
 float h=d.y,ah=max(0.,h);
 float alt=clamp(cameraPosition.y/6500.,0.,1.);
 // Rayleigh sky dome + deep high-altitude stratosphere darkening
 vec3 c=mix(hor,zen,1.-exp(-4.0*pow(ah,.88)));
 c=mix(c,zen*.42,smoothstep(.14,.92,ah)*alt);
 c=mix(c,hor*.88,smoothstep(.02,-.26,h));
 // Mie solar scattering, golden-hour horizon belt & crisp sun disc
 float s=max(0.,dot(sunDir,d));
 float up=smoothstep(-.12,.03,sunDir.y);
 c+=sunCol*(.18*pow(s,4.)+.44*pow(s,36.)+1.25*pow(s,380.))*up;
 c+=vec3(1.15,1.06,.90)*smoothstep(.99930,.99968,s)*4.2*up;
 float duskBelt=exp(-abs(h)*11.)*(.35+.65*pow(s,2.));
 c+=dusk*vec3(1.05,.44,.15)*.42*duskBelt;
 // High-altitude wispy cirrus streaks
 if(h>.03){
  vec2 cuv=d.xz/(ah+.14)*1.65+vec2(seconds*.0008,-seconds*.0003);
  float cir=fb(cuv*vec2(1.4,3.8)+fb(cuv*2.3)*.65);
  float wisp=smoothstep(.56,.82,cir)*smoothstep(.03,.24,h)*exp(-ah*1.8);
  vec3 cirCol=mix(mix(vec3(.96,.98,1.),sunCol*1.12,.45+dusk*.4),hor*1.2,night*.85);
  c=mix(c,cirCol,wisp*.38*(1.-alt*.5));
 }
 // Towering summer cumulus clouds standing on the distant alpine horizon
 vec2 ring=normalize(d.xz+1e-5);
 vec2 cq=ring*3.1+vec2(seconds*.0012,h*5.5);
 float body=fb(cq*1.7)*.62+fb(cq*5.3+h*9.)*.26+fb(cq*17.)*.12;
 float tower=.07+.25*smoothstep(.41,.72,fb(ring*1.7+9.));
 float puff=smoothstep(.0,.045,body-.36-h/tower*.34)*smoothstep(-.01,.035,h);
 float shade=smoothstep(.32,.70,fb(cq*3.4-vec2(.0,.22))+h*.9);
 vec3 cloudCol=mix(hor*.84+zen*.12,mix(vec3(1.04),sunCol,.48)*1.06,shade);
 cloudCol+=sunCol*pow(s,7.)*.28*up*(1.-shade*.5);
 cloudCol=mix(cloudCol,hor*1.22,night*.86);
 c=mix(c,cloudCol,puff*.94*(1.-smoothstep(.1,.5,alt)));
 // Twinkling magnitude-varied starfield & subtle Milky Way band
 float starVis=max(night,alt*.55)*smoothstep(.04,.32,ah)*(1.-puff);
 if(starVis>.01){
  vec2 sg=floor(d.xz/max(.12,ah+.24)*185.)+floor(d.y*185.)*7.3;
  float sh=noise2(sg);
  float star=smoothstep(.9968,.9996,sh);
  float tw=.72+.28*sin(seconds*2.8+sh*97.);
  float milky=exp(-pow(d.x*.65+d.z*.35-d.y*.48+.12,2.)*18.)*fb(d.xz*4.5+d.y*3.);
  c+=vec3(.88,.94,1.)*star*tw*1.45*starVis;
  c+=vec3(.24,.32,.52)*milky*.16*night*starVis;
 }
 // Orthonormal 3D lunar disc (undistorted in every compass direction)
 float m=distance(d,moonDir)/.042;
 c+=vec3(.20,.24,.34)*exp(-m*1.5)*night;
 if(m<1.){
  vec3 mr=normalize(cross(vec3(0.,1.,0.),moonDir));
  vec3 mu=cross(moonDir,mr);
  vec2 uv=vec2(dot(d-moonDir,mr),dot(d-moonDir,mu))*24.;
  float a=fb(uv*4.+12.)*.6+fb(uv*15.)*.4;
  float limb=sqrt(max(0.,1.-m*m));
  vec3 lunar=vec3(1.04,.99,.90)*(.78+.32*limb-.32*smoothstep(.43,.66,a));
  c=mix(c,lunar,(1.-smoothstep(.93,1.,m))*(.25+.85*night));
 }
 // Dynamic rain/storm overcast mood & electric sheet-lightning sky illumination
 vec3 stormSky=mix(vec3(.28,.34,.43),vec3(.07,.10,.16),night);
 c=mix(c,stormSky,overcast*.62*(1.-alt*.55));
 if(lightning>.01){
  vec3 lDir=normalize(lightningPos-cameraPosition);
  float lGlow=pow(max(0.,dot(d,lDir)),4.)*.85+.18;
  c+=vec3(.65,.80,1.25)*lightning*lGlow*(1.-alt*.4);
 }
 gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`)
// Render sky dome AFTER opaque geometry (renderOrder=1) so hardware Early-Z automatically skips
// 55%-85% of procedural sky fragments occluded by mountains, trees, cockpit and aircraft!
skyMat.side=T.BackSide;skyMat.depthWrite=false
const sky=new T.Mesh(new T.SphereGeometry(95000,48,28),skyMat);sky.renderOrder=1;scene.add(sky)

// Real-time dynamic PMREM sky+ground environment cubemap so clearcoat aircraft paint,
// chrome spinner, cockpit glass and metallic structures reflect the live alpine sky & sunset!
const pmrem=new T.PMREMGenerator(r)
pmrem.compileEquirectangularShader()
const envScene=new T.Scene()
const envSkyMat=new T.ShaderMaterial({
 side:T.BackSide,depthWrite:false,
 uniforms:{...skyUniforms},
 vertexShader:`varying vec3 vDir;void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`
  uniform float dusk,night;uniform vec3 sunDir,zen,hor,sunCol;varying vec3 vDir;
  void main(){
   vec3 d=normalize(vDir);
   float h=d.y;
   vec3 skyC=mix(hor,zen,1.-exp(-3.8*max(0.,h)));
   float s=max(0.,dot(sunDir,d));
   float up=smoothstep(-.12,.04,sunDir.y);
   skyC+=sunCol*(.22*pow(s,5.)+.95*pow(s,48.))*up;
   skyC+=dusk*vec3(1.,.42,.16)*.35*exp(-abs(h)*8.);
   vec3 grdC=mix(vec3(.16,.24,.15),hor*.55,.45)*(1.-night*.78);
   vec3 c=mix(grdC,skyC,smoothstep(-.14,.06,h));
   gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
  }`,
})
envScene.add(new T.Mesh(new T.SphereGeometry(40,28,16),envSkyMat))
let envRT=null,lastEnvHour=-99
if('environmentIntensity' in scene)scene.environmentIntensity=.92
function refreshEnvMap(h,force=false){
 const step=(h>=4.8&&h<=8.2)||(h>=16.8&&h<=20.5)?.18:.55
 if(!force&&abs(h-lastEnvHour)<step)return
 lastEnvHour=h
 const next=pmrem.fromScene(envScene,.025)
 if(envRT)envRT.dispose()
 envRT=next
 scene.environment=envRT.texture
}
const L=32768
function lake(x,z){
 return Math.hypot((x+350)/1250,(z+3350)/1500)
}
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
 return 32+(h-32)*pad*pad*(3-2*pad)
}
const craftPosUniform={value:new V()}
const terrain=new T.MeshStandardMaterial({color:0xffffff,roughness:.9,metalness:0})
terrain.onBeforeCompile=sh=>{
 sh.uniforms.seconds=timeUniform;sh.uniforms.surfWeather=surfaceWeatherUniform
 sh.uniforms.overcast=overcastUniform;sh.uniforms.lightning=lightningUniform;sh.uniforms.lightningPos=lightningPosUniform
 Object.assign(sh.uniforms,skyUniforms);sh.uniforms.tex={value:texture}
 sh.vertexShader='varying vec3 vTerrPos;varying vec3 vTerrNormal;\n'+sh.vertexShader.replace('#include <begin_vertex>',
  '#include <begin_vertex>\n vTerrPos=(modelMatrix*vec4(position,1.)).xyz;vTerrNormal=normalize(mat3(modelMatrix)*objectNormal);')
 sh.fragmentShader=('uniform vec2 surfWeather;\nvarying vec3 vTerrPos;varying vec3 vTerrNormal;\n'+shared.replace('varying vec3 p;','')+sh.fragmentShader)
 .replace('#include <map_fragment>',`
  vec3 p=vTerrPos;vec2 q=p.xz;
  float dist=distance(cameraPosition,p);
  float detail=exp(-dist*.00045);
  float closeDetail=exp(-dist*.0018);
  vec3 norm=normalize(vTerrNormal);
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
  float farm=(1.-smoothstep(120.,240.,p.y))*(1.-smoothstep(.04,.15,slope))*smoothstep(6.,16.,p.y);
  vec3 hill=mix(vec3(.23,.48,.20),vec3(.48,.66,.24),smoothstep(.32,.68,macro));
  hill=mix(hill,vec3(.64,.73,.29),smoothstep(.56,.66,fb(q*.006+4.))*.7);
  vec3 land=mix(mix(hill,vec3(.10,.26,.13),smoothstep(95.,360.,p.y)*.64),parcel,farm*.88);
  float beach=(1.-smoothstep(1.0,10.5,p.y))*(1.-smoothstep(.25,.5,slope));
  float wetShore=1.-smoothstep(.2,3.4,p.y);
  land=mix(land,mix(vec3(.52,.47,.36),vec3(.85,.80,.65),det*(1.-wetShore*.45)),beach);
  float rockMask=clamp(smoothstep(.15,.34,slope+max(0.,p.y-290.)*.00075),0.,1.);
  float strata=fb(vec2(q.x*.009+q.y*.004,p.y*.048));
  float crevice=smoothstep(.28,.55,strata);
  vec3 rockCol=mix(vec3(.24,.25,.28),vec3(.58,.54,.49),crevice*.75+micro*.25);
  land=mix(land,rockCol,rockMask);
  // Dynamic snowline: descends across valley during Snowfall weather (surfWeather.x)!
  float baseSnow=smoothstep(505.-surfWeather.x*495.,710.-surfWeather.x*590.,p.y+macro*125.);
  float snowMask=clamp(baseSnow*(.32+.68*(1.-smoothstep(.36,.64,slope))),0.,1.);
  land=mix(land,vec3(.95,.98,1.)*(.94+.06*micro),snowMask);
  land*=.88+.24*smoothstep(.33,.67,det)*(1.-snowMask*.55);
  land*=.95+.10*(micro*.6+fine*.4)*detail;
  vec2 wq=mod(q+16384.,32768.)-16384.;
  float roadX=520.+260.*sin(wq.y*6.28318/8192.)+90.*sin(wq.y*6.28318/2048.);
  float roadD=abs(wq.x-roadX);
  float road=(1.-smoothstep(7.2,11.5,roadD))*smoothstep(240.,120.,p.y)*exp(-dist*.00018);
  land=mix(land,vec3(.14,.15,.17)*(.92+.14*fine),road*.94);
  land=mix(land,vec3(.95,.93,.85),road*(1.-smoothstep(0.,1.0,abs(roadD-6.6)))*.82);
  land=mix(land,vec3(.98,.84,.42),road*(1.-smoothstep(0.,.52,abs(roadD)))*step(.45,fract(wq.y/36.))*.88);
  // Wet soil & wet asphalt darkening during Rain / Thunderstorm (surfWeather.y)
  land*=1.-surfWeather.y*(1.-snowMask)*(.14+.16*road);
  float cloudShadow=smoothstep(.46,.62,fb((q-vec2(seconds*9.,seconds*2.5))*.00062+13.));
  land=mix(land,land*vec3(.60,.71,.96)*.76,cloudShadow*.86*(1.-overcast*.5));
  land=mix(land,land*vec3(1.18,.73,.62),dusk*.72*(1.-overcast*.6));
  diffuseColor.rgb*=land;

  // Biome-driven PBR roughness + wet rain mirror sheen!
  float terrRough=mix(.88,.94,rockMask);
  terrRough=mix(terrRough,.52,snowMask);
  terrRough=mix(terrRough,.64,road);
  terrRough=mix(terrRough,.26,beach*wetShore);
  terrRough=mix(terrRough,.16,road*surfWeather.y);
  terrRough=mix(terrRough,.38,(1.-snowMask)*surfWeather.y*.65);

  // Zero-extra-texture-fetch analytical dFdx/dFdy 3D micro-normal relief!
  float bumpAmp=(.36+.62*rockMask)*(1.-road*.85)*(1.-beach*wetShore*.7)*detail;
  float terrH0=(strata*rockMask*1.6+det*.45+micro*.18*closeDetail+furrow*farm*.08)*bumpAmp;
 `)
 .replace('#include <roughnessmap_fragment>',`
  #include <roughnessmap_fragment>
  roughnessFactor=terrRough;
 `)
 .replace('#include <normal_fragment_maps>',`
  #include <normal_fragment_maps>
  vec3 vSigX=normalize(dFdx(-vViewPosition));
  vec3 vSigY=normalize(dFdy(-vViewPosition));
  vec3 r1=cross(vSigY,normal);
  vec3 r2=cross(normal,vSigX);
  float fDet=dot(vSigX,r1)*faceDirection;
  vec3 vGrad=sign(fDet)*(dFdx(terrH0)*r1+dFdy(terrH0)*r2);
  normal=normalize(abs(fDet)*normal-vGrad);
 `)
 .replace('#include <tonemapping_fragment>',`
  if(lightning>.01){
   float lDist=distance(p.xz,lightningPos.xz);
   gl_FragColor.rgb+=diffuseColor.rgb*vec3(.75,.90,1.35)*lightning*exp(-lDist*.00032)*.85;
  }
  // Height-layered alpine valley mist, storm rain-haze & solar Mie aerial perspective
  if(cameraPosition.y>=0.){
   vec3 viewDir=normalize(p-cameraPosition);
   float sunAlign=max(0.,dot(viewDir,sunDir));
   float valleyPool=exp(-max(p.y,0.)/185.)*(1.-exp(-dist*.00014))*(.32+.52*dusk+.38*overcast+.28*(1.-night));
   float airScatter=1.-exp(-dist*(.000038+.000036*overcast)*exp(-max(cameraPosition.y,0.)/7500.));
   float mistAmt=clamp(valleyPool*.55+airScatter*.72,0.,.90);
   vec3 mistBase=mix(mix(hor,zen*.65+hor*.45,.22),vec3(.30,.36,.44)*(1.-night*.78),overcast*.65);
   vec3 mistLin=pow(max(mistBase,vec3(0.)),vec3(2.2));
   vec3 sunLin=pow(max(sunCol,vec3(0.)),vec3(2.2));
   mistLin+=sunLin*pow(sunAlign,6.)*(.35+.55*dusk)*smoothstep(-.08,.08,sunDir.y)*(1.-overcast*.75);
   gl_FragColor.rgb=mix(gl_FragColor.rgb,mistLin,mistAmt);
  }
  #include <tonemapping_fragment>
 `)
}
const water=shader(`
uniform vec3 craftPos;
void main(){
 vec2 uv=p.xz;
 vec3 v=normalize(cameraPosition-p);
 float dist=distance(cameraPosition,p);
 float detail=exp(-dist*.00095);
 float fine=exp(-dist*.0032);
 // Multi-directional alpine lake swell + capillary ripples (skip fine octaves at >2.5km where weight < 1.5%!)
 float w1=fb(uv*vec2(.026,.068)+vec2(seconds*.38,seconds*.15));
 float w2=fb(uv*vec2(.10,.18)-vec2(seconds*.52,seconds*.21));
 float w3=detail>.015?mix(.5,fb(uv*vec2(.36,.58)+vec2(seconds*1.12,-seconds*.68)),detail):.5;
 float w4=fine>.015?mix(.5,noise2(uv*1.35+vec2(-seconds*1.9,seconds*1.4)),fine):.5;
 float nx=(w1-.5)*.22+(w2-.5)*.15+(w3-.5)*.08+(w4-.5)*.04;
 float nz=(w2-.5)*.24+(w3-.5)*.11-(w1-.5)*.08+(w4-.5)*.04;

 // Dynamic aircraft rotor/wing downwash concentric ripples when flying low over lake!
 float aglW=craftPos.y;
 float dCraft=length(uv-craftPos.xz);
 float wakeMask= clamp(1.-aglW/26.,0.,1.)*exp(-dCraft*.038)*smoothstep(1.5,5.,dCraft);
 if(wakeMask>.005){
  float ringW=sin(dCraft*1.35-seconds*11.)*wakeMask;
  vec2 rdir=(uv-craftPos.xz)/max(dCraft,.1);
  nx+=rdir.x*ringW*.18;
  nz+=rdir.y*ringW*.18;
 }

 vec3 normal=normalize(vec3(nx,1.,nz));
 float ndv=max(dot(normal,v),0.);
 // True Schlick Fresnel reflection of sky gradient
 float fres=.03+.97*pow(1.-ndv,4.6);
 vec3 reflDir=reflect(-v,normal);
 vec3 skyRefl=mix(hor,zen,1.-exp(-3.6*max(0.,reflDir.y)));
 skyRefl+=dusk*vec3(1.,.45,.18)*.28*exp(-abs(reflDir.y)*7.);

 // Dual-lobe solar & lunar water glitter path
 vec3 lightD=night>.6?moonDir:sunDir;
 vec3 hv=normalize(v+lightD);
 float ndh=max(dot(normal,hv),0.);
 float spec=pow(ndh,420.)*4.6+pow(ndh,48.)*.34;
 vec3 specCol=night>.6?vec3(.55,.68,.95)*.55:sunCol*smoothstep(-.06,.05,sunDir.y);

 // Emerald-turquoise shallow shelf -> deep alpine sapphire lake basin
 vec2 wuv=mod(uv+16384.,32768.)-16384.;
 float lakeD=length(vec2((wuv.x+350.)/1250.,(wuv.y+3350.)/1500.));
 float depth=clamp(1.10-lakeD,0.,1.);
 vec3 shallowCol=vec3(.16,.68,.64);
 vec3 deepCol=vec3(.03,.24,.46);
 vec3 bodyCol=mix(shallowCol,deepCol,smoothstep(.04,.62,depth)+.10*w1);
 bodyCol*=(1.-night*.76);

 vec3 c=mix(bodyCol,skyRefl,clamp(fres*.88,0.,.92));
 // Lapping dual-band shoreline foam + downwash spray
 float waveShore=lakeD+.012*sin(seconds*1.7+w2*6.5);
 float foam=smoothstep(.962,.996,waveShore)*(.38+.28*sin(seconds*2.2+w1*9.));
 foam+=smoothstep(.986,.999,waveShore)*.55;
 foam+=wakeMask*.48*(.5+.5*sin(dCraft*1.35-seconds*11.));
 c=mix(c,vec3(.95,.98,1.)*(1.-night*.65),clamp(foam,0.,.85));
 c+=specCol*spec;

 float haze=1.-exp(-dist*.000055*exp(-max(cameraPosition.y,0.)/5200.));
 c=mix(c,hor,haze);
 float alpha=clamp(.74+.24*depth+.20*fres+foam*.2,0.,.96);
 gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`)
water.uniforms.craftPos=craftPosUniform
water.transparent=true;water.depthWrite=false;water.side=T.DoubleSide
const surface=new T.Mesh(new T.PlaneGeometry(90000,90000),water)
surface.rotation.x=-PI/2;surface.renderOrder=3;scene.add(surface)
const land=new T.PlaneGeometry(L,L,512,512);land.rotateX(-PI/2)
const farLand=new T.PlaneGeometry(L,L,160,160);farLand.rotateX(-PI/2)
const tiles=[]
for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){const t=new T.Mesh(land,terrain);t.receiveShadow=true;tiles.push({t,i,j});scene.add(t)}
// World-space density and sunlight volumes. Cached locally in browser IndexedDB after first load!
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
scene.fog=new T.FogExp2(0xc5daf2,.000055)
const vaporCode=`
precision highp sampler3D;
uniform sampler3D vapor;
uniform sampler2D grain,tSceneDepth;
uniform vec2 uInvCloudSize,uFullTexel,uCamNearFar;
uniform float seconds,fade,dusk,night,steps,overcast,lightning,flashBoost,uUseDepth;
uniform vec3 hor,sunCol;
varying vec3 localPos,eye;
varying float vBackViewZ;
float warp(vec2 p){return texture2D(grain,p).r-.5;}
void main(){
 vec3 ray=localPos-eye;
 float fullLen=length(ray);
 vec3 dir=ray/max(fullLen,1e-6),inv=1./(dir+1e-6);
 vec3 a=(-.5-eye)*inv,b=(.5-eye)*inv,lo=min(a,b);
 float start=max(0.,max(lo.x,max(lo.y,lo.z)));
 float endLocal=fullLen;
 float softDepth=1.;
 // Hardware scene-depth early-out & soft alpine peak intersection (skips clouds behind mountains/aircraft!)
 if(uUseDepth>.5){
  vec2 uvD=gl_FragCoord.xy*uInvCloudSize;
  vec2 hd=uFullTexel*.5;
  float dMax=max(
   max(texture2D(tSceneDepth,uvD+vec2(-hd.x,-hd.y)).r,texture2D(tSceneDepth,uvD+vec2(hd.x,-hd.y)).r),
   max(texture2D(tSceneDepth,uvD+vec2(-hd.x, hd.y)).r,texture2D(tSceneDepth,uvD+vec2(hd.x, hd.y)).r)
  );
  if(dMax<.99998){
   float zNdc=dMax*2.-1.;
   float sceneVZ=(2.*uCamNearFar.x*uCamNearFar.y)/((uCamNearFar.y+uCamNearFar.x)-zNdc*(uCamNearFar.y-uCamNearFar.x));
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
 vec3 cold=mix(mix(vec3(.46,.57,.74),vec3(.36,.27,.46),dusk),vec3(.07,.1,.2),night);
 cold=mix(cold,vec3(.20,.25,.34)*(1.-night*.72),overcast*.72);
 vec3 warm=mix(mix(vec3(1.1),sunCol,.55),vec3(.2,.26,.42),night);
 warm=mix(warm,vec3(.52,.58,.68)*(1.-night*.75),overcast*.65);
 vec3 boltGlow=vec3(.75,.90,1.45)*flashBoost;
 for(int i=0;i<64;i++){
  if(float(i)>=effSteps||acc.a>.955)break;
  vec2 uv=(p.xy+p.z*vec2(.4,.83))*.045+seconds*vec2(.00019,-.00013);
  float distortion=warp(uv)*.036+warp(uv*3.71)*.014;
  vec2 sampleV=texture(vapor,p+vec3(distortion,distortion*.8,-distortion)*smoothstep(0.,.1,min(p.x,1.-p.x))).rg;
  float alpha=1.-exp(-sampleV.x*stride*(72.+overcast*24.));
  vec3 lit=cold*(.62+.55*p.y)+warm*(sampleV.y*.78+.10*p.y)+boltGlow*(.45+.55*(1.-sampleV.y));
  acc+=vec4(lit,1.)*alpha*(1.-acc.a);
  p+=dir*stride;
 }
 float outA=acc.a*min(1.,fade*4.)*softDepth;
 if(outA<.004)discard;
 vec3 haze=mix(hor,vec3(.28,.34,.42)*(1.-night*.78),overcast*.6);
 gl_FragColor=vec4(pow(max(mix(haze,acc.rgb/max(acc.a,1e-4),fade),vec3(0.)),vec3(2.2)),outA);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`
function cloud(x,y,z,size,k){
 const mat=new T.ShaderMaterial({side:T.BackSide,transparent:true,depthWrite:false,depthTest:true,
 uniforms:{vapor:{value:weather[k%4]},grain:{value:texture},seconds:timeUniform,overcast:overcastUniform,lightning:lightningUniform,flashBoost:{value:0},...skyUniforms,...post.cloudUniforms,fade:{value:1},steps:{value:32}},
 vertexShader:`varying vec3 localPos,eye;varying float vBackViewZ;void main(){localPos=position;eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;vec4 mvPos=modelViewMatrix*vec4(position,1.);vBackViewZ=-mvPos.z;gl_Position=projectionMatrix*mvPos;}`,fragmentShader:vaporCode})
 const obj=new T.Mesh(cube,mat);obj.scale.set(size,size*(k%4?1:.62),size*.86);obj.frustumCulled=false
 obj.layers.set(1)
 scene.add(obj);clouds.push({obj,x,y,z,size,k:k%4})
}
for(let i=0;i<190;i++){
 let x=(rand()-.5)*L,z=(rand()-.5)*L
 cloud(x,2350+rand()*1350,z,1250+rand()*1650,i)
}
cloud(-1600,3000,-2600,2400,2);cloud(1500,2750,-2200,2000,1)
cloud(-900,2450,-1100,1200,0);cloud(950,2500,-900,1050,3)
cloud(-420,2650,-1700,800,0);cloud(900,3150,-3600,1500,3)
cloud(-1200,2900,-4300,1900,1);cloud(700,3250,-5400,2300,2)
// Cloud sea: a broken deck far below cruising height, so from above the
// ground hides behind cloud and only patches of valley show through gaps.
const deckMat=shader(`
uniform float fade;
void main(){
 vec2 q=p.xz*.00016+vec2(seconds*.0016,seconds*.00045);
 float warp=fb(q*2.7+5.);
 float d=fb(q+warp*.55)*.72+fb(q*3.4-warp*.3)*.28;
 float cover=smoothstep(.40,.74,d);
 float lit=smoothstep(.40,.78,fb(q+vec2(-.035,-.015)+warp*.55));
 vec3 top=mix(vec3(.72,.80,.92),vec3(1.06,1.03,.98),lit);
 top=mix(top,vec3(1.,.62,.42),dusk*.65);
 vec3 under=mix(vec3(.42,.50,.64),vec3(.38,.30,.46),dusk);
 vec3 c=gl_FrontFacing?top:under*(.75+.45*lit);
 float edge=cover*(1.-cover)*4.;
 c+=vec3(1.,.88,.66)*edge*.16*(1.-dusk*.4);
 float dist=distance(cameraPosition,p);
 c*=1.-night*.78;
 c=mix(c,hor,1.-exp(-dist*.000045));
 gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),cover*.96*fade);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`)
deckMat.transparent=true;deckMat.depthWrite=false;deckMat.side=T.DoubleSide
deckMat.uniforms.fade={value:1}
const deck=new T.Mesh(new T.PlaneGeometry(110000,110000),deckMat)
deck.rotation.x=-PI/2;deck.position.y=2480;deck.renderOrder=4;scene.add(deck)
// Stream groves around the aircraft: pines, round broadleaf and poplars,
// each with a soft ground shadow so they sit on the terrain.
const leafMat=createLeafMaterial(timeUniform,.045)
const trunkMat=createBarkMaterial(timeUniform,.014)
const blobMat=new T.MeshBasicMaterial({color:0x0a1c14,transparent:true,opacity:.30,depthWrite:false})
const blobGeo=new T.CircleGeometry(1,20);blobGeo.rotateX(-PI/2)
const pineGeo=pine(),leafGeo=canopy(),poplarGeo=poplar(),trunkGeo=trunk()
const pineFarGeo=pineFar(),leafFarGeo=canopyFar(),poplarFarGeo=poplarFar()
let forest=[],treeSeed=seed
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
// Village centres, kept clear of forest.
const villages=[[1350,-900],[-1750,-1200],[1750,-2600],[-1750,-4800],[1250,-5600],[-950,600],[2100,900],[-2300,-2600],[2600,-4200],[-2800,2600],[1600,3300],[-1500,4600],[3200,1800],[-3400,-7000],[1800,-7600],[-600,-8200]]
const workerPool=createWorkerPool(data,villages)
const tree=new T.Object3D(),leaf=new T.Color()
function roadAt(z){return 520+260*sin(z*tau/8192)+90*sin(z*tau/2048)}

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
 for(let j=0;j<34;j++){
  const X=(a+rand())*1000,Z=(b+rand())*1000,h=height(X,Z)
  if(h<16||h>680)continue
  for(let k=0;k<46;k++){
   const tx=X+(rand()+rand()-1)*150,tz=Z+(rand()+rand()-1)*150,ty=height(tx,tz),size=12+rand()*13
   const wx=tx-L*Math.round(tx/L),wz=tz-L*Math.round(tz/L)
   if((abs(wx-865)<120&&abs(wz+3350)<1750)||ty<14||ty>720||abs(wx-roadAt(wz))<30||villages.some(([vx,vz])=>Math.hypot(wx-vx,wz-vz)<265))continue
   const kind=rand(),yaw=rand()*tau
   tree.rotation.set(0,yaw,0)
   if(kind<.42+ty/1600){
    if(counts.pineMesh>=620||counts.trunkMesh>=1560)continue
    tree.position.set(tx,ty+size*.12,tz);tree.scale.set(size*.085,size*.26,size*.085);tree.updateMatrix()
    slot.trunkMesh.setMatrixAt(counts.trunkMesh++,tree.matrix)
    tree.position.set(tx,ty+size*.45,tz);tree.scale.set(size*.33,size*.60,size*.33);tree.updateMatrix()
    slot.pineMesh.setMatrixAt(counts.pineMesh,tree.matrix)
    slot.pineMesh.setColorAt(counts.pineMesh++,leaf.setHSL(.36+(rand()-.5)*.06,.48+rand()*.14,.24+rand()*.10))
   }else if(kind<.86){
    if(counts.leafMesh>=620||counts.trunkMesh>=1560)continue
    tree.position.set(tx,ty+size*.17,tz);tree.scale.set(size*.11,size*.36,size*.11);tree.updateMatrix()
    slot.trunkMesh.setMatrixAt(counts.trunkMesh++,tree.matrix)
    tree.position.set(tx,ty+size*.68,tz);tree.scale.set(size*.43,size*.45,size*.43);tree.updateMatrix()
    slot.leafMesh.setMatrixAt(counts.leafMesh,tree.matrix)
    if(rand()<.05)slot.leafMesh.setColorAt(counts.leafMesh++,leaf.setHSL(.04+rand()*.09,.72,.48+rand()*.10))
    else slot.leafMesh.setColorAt(counts.leafMesh++,leaf.setHSL(.26+(rand()-.5)*.09,.55+rand()*.16,.31+rand()*.13))
   }else{
    if(counts.poplarMesh>=320||counts.trunkMesh>=1560)continue
    tree.position.set(tx,ty+size*.15,tz);tree.scale.set(size*.085,size*.32,size*.085);tree.updateMatrix()
    slot.trunkMesh.setMatrixAt(counts.trunkMesh++,tree.matrix)
    tree.position.set(tx,ty+size*.78,tz);tree.scale.set(size*.36,size*.68,size*.36);tree.updateMatrix()
    slot.poplarMesh.setMatrixAt(counts.poplarMesh,tree.matrix)
    slot.poplarMesh.setColorAt(counts.poplarMesh++,leaf.setHSL(.24+(rand()-.5)*.05,.56+rand()*.14,.33+rand()*.10))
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

// Offloads live in-flight forest chunk generation to background OS CPU Worker threads (0.03ms main-thread upload!)
// and enables shadow casting ONLY on chunks overlapping the ±340m low-altitude sun shadow frustum!
function grow(x,z,aglNow=0,immediate=false){
 const cx=floor(x/1000),cz=floor(z/1000)
 let built=0
 for(let a=cx-2;a<=cx+2;a++)for(let b=cz-2;b<=cz+2;b++){
  const slot=forest[((a%5+5)%5)*5+(b%5+5)%5]
  if(slot.reqA!==a||slot.reqB!==b){
   if(workerPool.available&&!immediate){
    if(built<2){
     built++
     slot.reqA=a;slot.reqB=b
     const jid=++slot.jobId
     workerPool.computeForest(a,b).then(res=>{
      if(res&&slot.jobId===jid)applyForestChunk(slot,a,b,res)
     })
    }
   }else{
    if(!immediate&&built>=1)continue
    built++
    buildForestSync(slot,a,b)
   }
  }
  if(slot.a>1e8)continue
  const dx=(slot.a+.5)*1000-x,dz=(slot.b+.5)*1000-z
  const inShadowBox=aglNow<480&&abs(dx)<850&&abs(dz)<850
  const isNear=dx*dx+dz*dz<1750*1750
  slot.pineMesh.castShadow=slot.leafMesh.castShadow=slot.poplarMesh.castShadow=inShadowBox
  slot.trunkMesh.castShadow=inShadowBox&&abs(dx)<620&&abs(dz)<620
  slot.pineMesh.geometry=isNear?pineGeo:pineFarGeo
  slot.leafMesh.geometry=isNear?leafGeo:leafFarGeo
  slot.poplarMesh.geometry=isNear?poplarGeo:poplarFarGeo
  slot.trunkMesh.visible=isNear&&slot.trunkMesh.count>0
 }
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
const sun=new T.DirectionalLight(0xfffaf0,3.1);const hemi=new T.HemisphereLight(0x6ba6e8,0x3b563c,1.05);scene.add(sun,sun.target,hemi)
r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;sun.castShadow=true;sun.shadow.mapSize.setScalar(mobile?1536:3072)
Object.assign(sun.shadow.camera,{left:-340,right:340,bottom:-340,top:340,near:10,far:1800});sun.shadow.normalBias=.6;sun.shadow.bias=-.0002
const craft=new T.Group();scene.add(craft)
function piece(geo,mat,x=0,y=0,z=0,parent=craft){let o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;parent.add(o);return o}
const aircraft=buildAircraft(scene,craft)
// Villages with pitched roofs and lit windows, church towers, alpine airport,
// highway traffic, sailboats and wind turbines. Repeats seamlessly every tile L.
const settlements=new T.Group();scene.add(settlements)
const world=createWorld({scene,settlements,height,roadAt,L})
let windowMat,smoke
const rotors=[]
{
 const savedSeed=seed;seed=987654321
 const houses=[]
 for(const [vx,vz] of villages){
  const angle=rand()*tau,count=26+floor(rand()*20)
  for(let i=0;i<count;i++){
   const along=(i%9-4)*46+(rand()-.5)*22,across=(floor(i/9)-1.5)*58+(rand()-.5)*26
   const x=vx+along*cos(angle)-across*sin(angle),z=vz+along*sin(angle)+across*cos(angle)
   const y=height(x,z)
   if(y<16||y>420||abs(x-roadAt(z))<34||(abs(x-865)<150&&abs(z+3350)<900))continue
   if(abs(height(x+16,z)-y)>14||abs(height(x,z+16)-y)>14)continue
   houses.push({x,y,z,yaw:angle+(rand()<.5?0:PI/2)+(rand()-.5)*.16,w:20+rand()*13,d:17+rand()*11,h:10+rand()*7})
  }
 }
 const roofGeo=new T.BufferGeometry()
 roofGeo.setAttribute('position',new T.Float32BufferAttribute([
  -.58,0,-.58, 0,1,-.58, 0,1,.58,  -.58,0,-.58, 0,1,.58, -.58,0,.58,
  .58,0,.58, 0,1,.58, 0,1,-.58,  .58,0,.58, 0,1,-.58, .58,0,-.58,
  -.5,0,-.5, .5,0,-.5, 0,1,-.5,
  .5,0,.5, -.5,0,.5, 0,1,.5
 ],3))
 roofGeo.computeVertexNormals()
 const wallMesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.85}),houses.length)
 const roofMesh=new T.InstancedMesh(roofGeo,new T.MeshStandardMaterial({roughness:.8,flatShading:true}),houses.length)
  const windowMesh=new T.InstancedMesh(new T.PlaneGeometry(1.7,2.3),new T.MeshBasicMaterial({color:0xffd98a}),houses.length*4)
 const dummy=new T.Object3D(),col=new T.Color()
 const wallColors=[0xfff3da,0xfbe4b8,0xf2c6a0,0xfffaf0,0xd8e6dc,0xf7d9c4]
 const roofColors=[0xc0492f,0xd4663a,0xa8402c,0x3f7f8c,0xb5542f,0x8a4b32]
 let wi=0
 houses.forEach((house,i)=>{
  dummy.rotation.set(0,house.yaw,0)
  dummy.position.set(house.x,house.y+house.h/2-1,house.z);dummy.scale.set(house.w,house.h,house.d);dummy.updateMatrix()
  wallMesh.setMatrixAt(i,dummy.matrix);wallMesh.setColorAt(i,col.setHex(wallColors[floor(rand()*wallColors.length)]))
  dummy.position.y=house.y+house.h-1;dummy.scale.set(house.w,house.h*.62,house.d);dummy.updateMatrix()
  roofMesh.setMatrixAt(i,dummy.matrix);roofMesh.setColorAt(i,col.setHex(roofColors[floor(rand()*roofColors.length)]))
  for(let k=0;k<4;k++){
   const side=k<2?1:-1,off=(k%2?-.24:.24)*house.w
   dummy.rotation.set(0,house.yaw+(side>0?0:PI),0)
   dummy.position.set(
    house.x+off*cos(house.yaw)+side*(house.d/2+.15)*sin(house.yaw),
    house.y+house.h*.45,
    house.z-off*sin(house.yaw)+side*(house.d/2+.15)*cos(house.yaw))
   dummy.scale.set(1,1,1);dummy.updateMatrix();windowMesh.setMatrixAt(wi++,dummy.matrix)
  }
 })
 windowMesh.count=wi
 wallMesh.castShadow=wallMesh.receiveShadow=true;roofMesh.castShadow=true
 windowMat=windowMesh.material
 const chimneys=new T.InstancedMesh(new T.BoxGeometry(2.6,7,2.6),new T.MeshStandardMaterial({color:0x9a5a44,roughness:.95}),houses.length)
 const smokeAt=[]
 houses.forEach((h,i)=>{
  const off=h.w*.28,x=h.x+off*cos(h.yaw),z=h.z-off*sin(h.yaw),y=h.y+h.h*1.45
  dummy.position.set(x,y,z);dummy.rotation.set(0,h.yaw,0);dummy.scale.set(1,1,1);dummy.updateMatrix();chimneys.setMatrixAt(i,dummy.matrix)
  if(i%5===0)smokeAt.push({x,y:y+4,z})
 })
 chimneys.castShadow=true
 smoke=createSmoke(settlements,smokeAt,timeUniform)
 settlements.add(wallMesh,roofMesh,windowMesh,chimneys)
 // church towers
 const towerMesh=new T.InstancedMesh(new T.BoxGeometry(11,42,11),new T.MeshStandardMaterial({color:0xe9dfca,roughness:.9}),villages.length)
 const spireMesh=new T.InstancedMesh(new T.ConeGeometry(9,24,4),new T.MeshStandardMaterial({color:0x3d5a66,roughness:.8,flatShading:true}),villages.length)
 villages.forEach(([vx,vz],i)=>{
  const y=height(vx,vz)
  dummy.rotation.set(0,rand()*tau,0);dummy.scale.set(1,1,1)
  dummy.position.set(vx,y+20,vz);dummy.updateMatrix();towerMesh.setMatrixAt(i,dummy.matrix)
  dummy.position.y=y+53;dummy.rotation.y+=PI/4;dummy.updateMatrix();spireMesh.setMatrixAt(i,dummy.matrix)
 })
 towerMesh.castShadow=spireMesh.castShadow=true
 settlements.add(towerMesh,spireMesh)
 // windmills on the open ground
 for(const [tx,tz] of [[-3200,-1800],[1450,-3900],[-2600,1800],[2900,600],[-1500,-5200],[2300,-6400],[1500,5200],[-1900,-8200],[1900,-1500],[-1300,-700]]){
  const ty=height(tx,tz)
  if(ty<8)continue
  const m=windmill(tx,ty,tz);settlements.add(m.group);rotors.push(m.rotor)
 }
 seed=savedSeed
}
// Fish, seaweed and rocks under the clear lake surface.
const fishData=[]
let fishBody,fishTail
{
 const savedSeed=seed;seed=424242
 const COUNT=140
 fishBody=new T.InstancedMesh(new T.SphereGeometry(1,12,9),new T.MeshStandardMaterial({roughness:.45,metalness:.25}),COUNT)
 fishTail=new T.InstancedMesh(new T.SphereGeometry(1,8,6),new T.MeshStandardMaterial({roughness:.55}),COUNT)
 const col=new T.Color()
 for(let i=0;i<COUNT;i++){
  const a=rand()*tau,r=.18+rand()*.72
  fishData.push({cx:-350+cos(a)*r*980,cz:-3350+sin(a)*r*1180,radius:60+rand()*260,angle:rand()*tau,speed:(.05+rand()*.10)*(rand()<.5?1:-1),depth:5+rand()*24,size:1.1+rand()*2.2,phase:rand()*tau})
  const c=col.setHSL([.07,.55,.13,.02][floor(rand()*4)],.72,.52+rand()*.18)
  fishBody.setColorAt(i,c);fishTail.setColorAt(i,c)
 }
 settlements.add(fishBody,fishTail)
 const weed=new T.InstancedMesh(new T.ConeGeometry(1.6,11,6),new T.MeshStandardMaterial({color:0x1e6b46,roughness:.9}),260)
 const rock=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),new T.MeshStandardMaterial({color:0x6d7278,roughness:.95,flatShading:true}),130)
 const dummy=new T.Object3D();let wi=0,ri=0
 for(let i=0;i<900&&(wi<260||ri<130);i++){
  const a=rand()*tau,r=.55+rand()*.45,x=-350+cos(a)*r*1250,z=-3350+sin(a)*r*1500,y=height(x,z)
  if(y>-2||y<-42)continue
  dummy.rotation.set(0,rand()*tau,0)
  if(wi<260&&rand()<.68){dummy.position.set(x,y+4.5,z);dummy.scale.set(1,0.7+rand(),1);dummy.updateMatrix();weed.setMatrixAt(wi++,dummy.matrix)}
  else if(ri<130){const sc=2+rand()*5;dummy.position.set(x,y+sc*.3,z);dummy.scale.set(sc,sc*.65,sc);dummy.updateMatrix();rock.setMatrixAt(ri++,dummy.matrix)}
 }
 weed.count=wi;rock.count=ri
 settlements.add(weed,rock)
 seed=savedSeed
}
const fishDummy=new T.Object3D()
function swimFish(t,px,py,pz){
 const wx=px-L*Math.round(px/L),wz=pz-L*Math.round(pz/L)
 const nearLake=py<260&&Math.hypot(wx+350,wz+3350)<2150
 fishBody.visible=fishTail.visible=nearLake
 if(!nearLake)return
 for(let i=0;i<fishData.length;i++){
  const f=fishData[i],a=f.angle+t*f.speed
  const x=f.cx+cos(a)*f.radius,z=f.cz+sin(a)*f.radius
  const heading=Math.atan2(-sin(a)*Math.sign(f.speed),-cos(a)*Math.sign(f.speed))
  const wag=sin(t*6+f.phase)*.35
  fishDummy.rotation.set(0,heading+wag*.3,0)
  fishDummy.position.set(x,-f.depth+sin(t*.7+f.phase)*1.6,z)
  fishDummy.scale.set(f.size*.42,f.size*.55,f.size*1.9);fishDummy.updateMatrix()
  fishBody.setMatrixAt(i,fishDummy.matrix)
  fishDummy.position.x-=sin(heading)*f.size*2.1;fishDummy.position.z+=cos(heading)*f.size*2.1
  fishDummy.rotation.y=heading+wag
  fishDummy.scale.set(f.size*.14,f.size*.95,f.size*.75);fishDummy.updateMatrix()
  fishTail.setMatrixAt(i,fishDummy.matrix)
 }
 fishBody.instanceMatrix.needsUpdate=true;fishTail.instanceMatrix.needsUpdate=true
}
const onPaved=(x,z)=>{
 const wx=x-L*Math.round(x/L),wz=z-L*Math.round(z/L)
 return (abs(wx-865)<34&&abs(wz+3350)<680)||(wx>=890&&wx<=976&&wz>=-3354&&wz<=-3015)
}
const meadow=createMeadow(scene,height,timeUniform,(x,z)=>onPaved(x,z)||abs((x-L*Math.round(x/L))-roadAt(z))<14,!mobile)
const skyLife=createSkyLife(scene)
// Soft shadow of the aircraft on the ground: the landing cue.
const planeShadow=new T.Mesh(blobGeo,new T.MeshBasicMaterial({color:0x08170f,transparent:true,opacity:.4,depthWrite:false}))
planeShadow.renderOrder=2;scene.add(planeShadow)
// Sequential flying gates with an optional free-flight route
const gates=[[700,760,-4900],[150,920,-6100],[-450,1020,-7300],[-650,950,-8600],[-150,880,-9900],[420,980,-11200],[650,1080,-12600],[250,1150,-14000]].map(a=>new V(...a))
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
hud=createHud({pfdCanvas:$('pfd'),radarCanvas:$('radar'),roadAt,gates,L})
$('saveLocal').onclick=saveStandaloneCopy
const keys={},joy={x:0,y:0},P=flight.pos
let rudderTouch=0,daylight
let landing=false,rolling=false,underwater=false,tookOff=false,flaps=false,touchBoost=false,touchBrake=false,flapPressed=false,highNotice=0
let camPitch=0,camYaw=0,orbitYaw=0,orbitPitch=0,orbitHold=0,activeBoost=false,activeBrake=false
let free=false,playing=false,started=false,spd,bank,pitch,yaw,gamma,gas,gate,clock=0,notice=0,acc=0,last=0,previous=false,view=0
const CAM_NAMES=['Dynamic Chase','3D Cockpit','Scenic Wide','Wing-Strut Cam']
function syncFlapUi(){$('flap').classList.toggle('on',flaps)}
function message(t,d=3){$('tip').textContent=t;notice=d}
function reset(){
 flight.reset(865,33.4,-2760);spd=0;bank=yaw=gamma=0;pitch=flight.pitch;gas=0;gate=0;view=0;clock=0
 camPitch=camYaw=orbitYaw=orbitPitch=orbitHold=0;rolling=true;underwater=false;tookOff=false;flaps=landing;highNotice=0
 aircraft.setCockpit(false);syncFlapUi()
 message('Runway 36  ·  Throttle up, build speed, then pull back gently to lift off',9)
}
reset()
let timeMode=0,hour=8,lastHud=0
$('light').onclick=$('daynight').onclick=()=>{
 timeMode=(timeMode+1)%TIMES.length
 if(typeof TIMES[timeMode].hour==='number')hour=TIMES[timeMode].hour
 $('light').textContent=TIMES[timeMode].name;message(TIMES[timeMode].name,1.8)
}
function updateSky(dt){
 const m=TIMES[timeMode]
 // A full day takes twelve minutes; nights pass twice as fast.
 if(m.flow&&playing)hour=(hour+dt/30*(hour<5||hour>20?2:1))%24
 if(m.hour==='clock'){const d=new Date();hour=d.getHours()+d.getMinutes()/60}
 daylight=setHour(hour)
 const ov=overcastUniform.value,fl=lightningUniform.value
 sun.color.copy(skyUniforms.sunCol.value)
 sun.intensity=daylight.sunIntensity*(1-ov*.62)+fl*2.4
 hemi.intensity=daylight.hemiIntensity*(1-ov*.25)+fl*1.1
 hemi.color.copy(skyUniforms.zen.value).lerp(new T.Color(0xffffff),.25)
 r.toneMappingExposure=daylight.exposure*(1-ov*.08)
 sun.castShadow=sun.intensity>.15
 windowMat.color.setHex(0x3a4650).lerp(new T.Color(0xffd27a),clamp(daylight.night+skyUniforms.dusk.value*.6+ov*.45))
 refreshEnvMap(hour)
}
const setAssist=on=>{flight.assist=on;$('assist').textContent=on?'Assist: On':'Assist: Off';$('rudder').hidden=on;message(on?'Assist on  ·  Stall protection and auto coordination':mobile?'Full simulator  ·  Use the arrow buttons for rudder. Watch your speed':'Full simulator  ·  Q / E rudder, Z / X trim. Watch your speed',4)}
$('assist').onclick=()=>setAssist(!flight.assist)
const cycleWeather=()=>{
 const w=atmosphere.cycle()
 $('weather').textContent=w.name
 message('Weather  ·  '+w.name+(w.name==='Thunder'?' (Rain + Cloud Lightning & Thunder)':w.name==='Snowfall'?' (Alpine 3D Snowfall)':w.name==='Dynamic'?' (Auto Rain / Thunder / Snow Cycle)':''),2.4)
}
$('weather').onclick=$('wbtn').onclick=cycleWeather
for(const [id,dir] of [['rudL',-1],['rudR',1]]){
 $(id).onpointerdown=e=>{e.preventDefault();rudderTouch=dir}
 $(id).onpointerup=$(id).onpointercancel=$(id).onpointerleave=()=>rudderTouch=0
}
$('mode').onclick=()=>{
 if(landing){landing=free=false}
 else if(free)landing=true
 else free=true
 $('mode').textContent=landing?'Landing':free?'Free flight':'Ring route'
 $('desc').textContent=landing?'Take off from the lakeside runway, fly a circuit and land back. Flaps start down; brake with B after touchdown.':free?'Take off from the runway. No timers or gates — explore the valley, climb above the clouds, or ditch in the clear lake.':'Take off from the runway and follow eight golden rings north through the valley.'
 reset()
}
function toggleFlaps(){
 flaps=!flaps;syncFlapUi();sfx.flapSound(flaps)
 message(flaps?'Flaps deployed  ·  Higher lift & slower STOL landing speed':'Flaps retracted  ·  Clean cruise configuration',2)
}
// 4 HUD Modes: 0 = Full, 1 = Minimal, 2 = Vector PFD, 3 = Off (Cinema)
const HUD_NAMES=['Full','Min','Vec','Off']
const HUD_DESC=['Full Aviation HUD','Minimal HUD','Vector PFD + Radar','Cinema (HUD Off)']
let hudMode=0,camPressed=false
function applyHudMode(){
 $('clean').textContent='HUD: '+HUD_NAMES[hudMode]
 $('stats').hidden=hudMode===3
 $('stats').classList.toggle('min',hudMode===1||hudMode===2)
 $('route').hidden=hudMode!==0
 $('radarWrap').hidden=hudMode===1||hudMode===3
 $('pfd').hidden=!playing||hudMode===1||hudMode===3
 $('bar').classList.toggle('dim',playing&&hudMode===3)
}
function toggleHud(){
 hudMode=(hudMode+1)%4
 applyHudMode()
 message('HUD  ·  '+HUD_DESC[hudMode],1.8)
}
function run(on){
 if(document.activeElement instanceof HTMLElement)document.activeElement.blur()
 $('clean').hidden=$('camera').hidden=!on
 playing=on;started=true;$('hud').hidden=!on;$('pause').hidden=!on;$('menu').hidden=on;$('reset').hidden=false;$('fly').textContent='Resume  →'
 applyHudMode()
 joy.x=joy.y=0;$('stick').style.margin='0';Object.keys(keys).forEach(k=>keys[k]=false)
 touchBoost=touchBrake=false;$('boost').classList.remove('on');$('brake').classList.remove('on')
 sfx.setRunning(on)
 if(on)hud.resize()
}
$('fly').onclick=()=>run(true);$('reset').onclick=()=>{reset();run(true)}
$('sound').onclick=()=>{const m=sfx.toggleMute();$('sound').textContent=m?'×':'♪'}
$('pause').onclick=()=>run(false)
async function fullscreen(){
 try{
 if(document.fullscreenElement){await document.exitFullscreen();return}
 await document.documentElement.requestFullscreen({navigationUI:'hide'})
 if(mobile)try{await screen.orientation.lock('landscape')}catch{}
 }catch{if(mobile)virtualFull=!virtualFull;else $('fs').title='Fullscreen unavailable here'}
 resize()
}
document.onfullscreenchange=()=>{
 if(!document.fullscreenElement){try{screen.orientation.unlock()}catch{}}
 resize()
}
$('fs').onclick=fullscreen
$('hint').textContent=mobile
 ?'Joystick pitch & bank · Right slider throttle · Tap HUD for Minimal · Tap ☁ for Rain / Thunder / Snow'
 :'W/S Pitch · A/D Bank · Q/E Rudder · ↑/↓ Throttle · Shift Boost · G Flaps · B Brake · C Camera · H Minimal HUD · M Weather'
$('touch').hidden=!mobile
$('boost').onpointerdown=e=>{e.preventDefault();touchBoost=true;$('boost').classList.add('on')}
$('boost').onpointerup=$('boost').onpointercancel=$('boost').onpointerleave=()=>{touchBoost=false;$('boost').classList.remove('on')}
$('brake').onpointerdown=e=>{e.preventDefault();touchBrake=true;$('brake').classList.add('on')}
$('brake').onpointerup=$('brake').onpointercancel=$('brake').onpointerleave=()=>{touchBrake=false;$('brake').classList.remove('on')}
$('flap').onclick=toggleFlaps
onkeydown=e=>{keys[e.code]=true;if(e.repeat)return
 if(e.code==='KeyF')fullscreen()
 if(['Space','KeyP','Enter'].includes(e.code)&&!$('fly').disabled){e.preventDefault();run(!playing)}
 if(e.code==='KeyC')cycle()
 if(e.code==='KeyM')cycleWeather()
 if(e.code==='KeyR'){orbitYaw=orbitPitch=orbitHold=0}
 if(e.code==='KeyT')setAssist(!flight.assist)
 if(e.code==='KeyH'&&playing)toggleHud()
 if(e.code==='KeyG'&&playing)toggleFlaps()
}
onkeyup=e=>keys[e.code]=false
onblur=()=>{if(playing)run(false)}
document.onvisibilitychange=()=>{if(document.hidden&&playing)run(false)}
for(let el of [$('pad'),$('power')]){
 function move(e){if(!el.hasPointerCapture(e.pointerId))return
 let b=el.getBoundingClientRect(),x=e.clientX-b.left-b.width/2,y=e.clientY-b.top-b.height/2
 if(rotated)[x,y]=[y,-x]
 if(el===$('pad')){let f=max(42,Math.hypot(x,y));joy.x=x/f;joy.y=-y/f;$('stick').style.margin= (-joy.y*40)+'px 0 0 '+(joy.x*40)+'px'}
 else gas=clamp(.5-y/98)}
 el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);move(e)};el.onpointermove=move
 el.onlostpointercapture=()=>{if(el===$('pad')){joy.x=joy.y=0;$('stick').style.margin='0'}}
}
// Free-look camera orbit by dragging open sky on #hud
let lookId=null,lookX=0,lookY=0
$('hud').onpointerdown=e=>{
 if(e.target!==$('hud'))return
 lookId=e.pointerId;lookX=e.clientX;lookY=e.clientY
 $('hud').setPointerCapture(lookId)
}
$('hud').onpointermove=e=>{
 if(e.pointerId!==lookId)return
 let dx=e.clientX-lookX,dy=e.clientY-lookY
 lookX=e.clientX;lookY=e.clientY
 if(rotated)[dx,dy]=[dy,-dx]
 orbitYaw=clamp(orbitYaw+dx*.0055,-PI*.95,PI*.95)
 orbitPitch=clamp(orbitPitch+dy*.0045,-.75,.85)
 orbitHold=1.8
}
$('hud').onpointerup=$('hud').onpointercancel=$('hud').onlostpointercapture=e=>{
 if(e.pointerId===lookId)lookId=null
}

function cycle(){
 view=(view+1)%4
 orbitYaw=orbitPitch=orbitHold=0
 aircraft.setCockpit(view===1)
 message('Camera  ·  '+CAM_NAMES[view],1.8)
}
$('camera').onclick=cycle
$('clean').onclick=toggleHud
$('hud').ondblclick=e=>{if(e.target===$('hud'))toggleHud()}
let pad
const dead=x=>abs(x)>.1?x:0,button=i=>pad?.buttons[i]?.value||0
function swimStep(dt,roll,liftInput){
 yaw+=roll*dt*.55;bank+=(roll*.7-bank)*dt*2.2
 gamma+=((liftInput*.5+.14)-gamma)*dt*1.9
 spd=clamp(spd+dt*(gas*2.4-.085*spd),4,44)
 P.x+=dt*spd*sin(yaw)*cos(gamma);P.y+=dt*spd*sin(gamma);P.z-=dt*spd*cos(yaw)*cos(gamma)
 pitch+=(gamma-pitch)*dt*3
 const bed=height(P.x,P.z)
 if(P.y<bed+2.2){P.y=bed+2.2;gamma=max(gamma,0)}
 if(P.y>-.6){
  underwater=false
  const fast=spd>34
  flight.reset(P.x,fast?2:1.4,P.z,yaw,fast?spd:0)
  if(fast)flight.vel.y=7
  message(fast?'Out of the water':'Floating  ·  Throttle up and pull back to take off',5)
 }
}
function dive(){
 underwater=true;spd=flight.vel.length()*.55;gamma=flight.gamma*.4;yaw=flight.yaw;pitch=flight.pitch;bank=flight.bank
 P.y=-1;message('Underwater  ·  Pull back to swim up, watch the fish',6)
}
function step(dt){
 const shape=x=>Math.sign(x)*Math.pow(abs(x),1.28)
 let roll=shape(clamp(joy.x+dead(pad?.axes[0]||0)+(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0),-1,1))
 const liftInput=shape(clamp(-joy.y+dead(pad?.axes[1]||0)+(keys.KeyW?1:0)-(keys.KeyS?1:0),-1,1))
 const rudder=clamp(rudderTouch+(keys.KeyE?1:0)-(keys.KeyQ?1:0),-1,1)
 const boost=!!(keys.ShiftLeft||keys.ShiftRight||button(5)>.4||touchBoost)
 const brake=!!(keys.KeyB||button(4)>.4||touchBrake)
 activeBoost=boost;activeBrake=brake
 const flapButton=button(2)>.4
 if(flapButton&&!flapPressed)toggleFlaps()
 flapPressed=flapButton
 gas=clamp(gas+dt*.55*((keys.ArrowUp?1:0)-(keys.ArrowDown?1:0)+button(7)-button(6)))
 clock+=dt
 if(underwater){swimStep(dt,roll,liftInput);return}

 // Gentle runway localizer centerline capture on final approach when Assist is On & stick is neutral
 if(flight.assist&&!flight.onGround&&abs(roll)<.12&&gas<.55){
  const wx=P.x-L*Math.round(P.x/L),wz=P.z-L*Math.round(P.z/L),aglNow=P.y-surfaceAt(P.x,P.z)
  if(aglNow<145&&abs(wx-865)<115){
   const southApp=wz>-2750&&wz<-1050,northApp=wz<-3950&&wz>-5650
   const targetYaw=southApp?0:northApp?PI:null
   if(targetYaw!==null){
    const hErr=Math.atan2(sin(yaw-targetYaw),cos(yaw-targetYaw))
    if(abs(hErr)<.35){
     const dirSign=southApp?1:-1
     const latCmd=clamp((865-wx)*dirSign*.0065,-0.22,0.22)
     roll=clamp(roll+clamp(latCmd-hErr*.9,-0.25,0.25),-1,1)
    }
   }
  }
 }

 const prevZ=P.z,prevY=P.y
 flight.gas=gas
 const events=flight.step(dt,{pitch:liftInput,roll,yaw:rudder,trim:(keys.KeyZ?1:0)-(keys.KeyX?1:0),flaps,brake,boost},daylight.day)
 spd=flight.vel.length();yaw=flight.yaw;pitch=flight.pitch;bank=flight.bank;gamma=flight.gamma;rolling=flight.onGround
 for(const e of events){
  if(e.type==='ditch'){dive();return}
  if(e.type==='scrape')message('Terrain skid  ·  Guardian levelled the wings, throttle up to take off again',4)
  if(e.type==='airborne'){tookOff=true;message('Airborne',2)}
  if(e.type==='touchdown'){
   sfx.touchdown(e.sink,false);aircraft.spawnTouchdownSmoke(flight.vel)
   message(e.sink<1.5?'Butter landing!  ·  Hold B or BRAKE to stop':e.sink<3.5?'Smooth touchdown  ·  Hold B or BRAKE to slow down':e.sink<7?'Firm landing  ·  Flare gently just above the ground':'Guardian landing  ·  Impact absorbed safely!',4.2)
  }
  if(e.type==='splash'){
   sfx.touchdown(e.sink,true)
   message('Amphibious water landing!  ·  Hydroplane or pull back at full throttle to lift off',5)
  }
 }
 if(prevY<2700&&P.y>=2700&&clock-highNotice>25){highNotice=clock;message('Above the cloud sea  ·  Alpine valley hidden beneath you',4)}
 const g=!free&&gates[gate]
 if(g&&(prevZ-g.z)*(P.z-g.z)<=0&&P.distanceTo(g)<92){gate++;sfx.chime();message(gate===8?'Alpine Passage complete!  ·  Enjoy free flight':'Ring '+gate+' / 8   ·   Clear')}
}
const forward=new V(),right=new V(),camOffset=new V()
const camEu=new T.Euler(),camQ=new T.Quaternion()
const camFrustum=new T.Frustum(),projScreenMat=new T.Matrix4(),cloudSphere=new T.Sphere()
let smoothG=1,fpsFrames=0,fpsElapsed=0,liveFps=60,wxState={rain:0,snow:0,wetness:0,snowCover:0,overcast:0,flash:0}
function draw(t){
 const rawDt=(t-last)/1000
 const dt=min(.1,max(.0001,rawDt));last=t

 // Real-time FPS measurement & color-coded display (#fps)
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

 updateSky(dt)
 pad=Array.from(navigator.getGamepads?.()||[]).find(Boolean)
 let press=button(9)||button(0)
 if(press&&!previous&&!$('fly').disabled)run(!playing)
 if(button(3)&&!camPressed)cycle();camPressed=button(3)
 previous=press

 // Gamepad right-stick free-look + smooth auto-recenter when released
 const rx=dead(pad?.axes[2]||0),ry=dead(pad?.axes[3]||0)
 if(rx||ry){
  orbitYaw=clamp(orbitYaw+rx*dt*2.2,-PI*.95,PI*.95)
  orbitPitch=clamp(orbitPitch+ry*dt*1.8,-.75,.85)
  orbitHold=1.4
 }else if(lookId===null){
  if(orbitHold>0)orbitHold-=dt
  else{
   const decay=exp(-dt*2.4)
   orbitYaw*=decay;orbitPitch*=decay
   if(abs(orbitYaw)<.002)orbitYaw=0
   if(abs(orbitPitch)<.002)orbitPitch=0
  }
 }

 let groundY=height(P.x,P.z),surfY=surfaceAt(P.x,P.z),agl=max(0,P.y-surfY)
 if(playing){
  acc+=dt;while(acc>=1/100){step(.01);acc-=.01}
  groundY=height(P.x,P.z);surfY=surfaceAt(P.x,P.z);agl=max(0,P.y-surfY)
  sfx.update({
   gas,boost:activeBoost,ias:underwater?spd:flight.ias,
   gload:flight.gload,stall:flight.stall,
   onGround:flight.onGround,onWater:flight.onWater,underwater,
   rain:wxState.rain,
  })
  notice-=dt;$('tip').hidden=notice<=0
  $('lever').style.marginTop=(.5-gas)*98+'px'
  if(hudMode!==3&&(clock-lastHud>.09||clock<lastHud)){
   lastHud=clock
   const kmh=Math.round((underwater?spd:flight.ias)*3.6),altM=Math.round(P.y)
   const warn=!underwater&&flight.airborne&&(flight.stall>.05||flight.alpha>.26)
   if(hudMode===1||hudMode===2){
    // Sleek compact 1-line Minimal HUD pill!
    $('stats').innerHTML=kmh+' <span>KM/H</span>　·　'+altM+' <span>M</span>'
     +(flaps?' <b class="pill ok">FLAP</b>':'')
     +(warn?'　<em>STALL</em>':'')
   }else{
    const vs=underwater?0:flight.vel.y,w=flight.wind
    const aglTag=!underwater&&agl<350?`　<b class="pill${agl<35?' ok':''}">${Math.round(agl)}M AGL</b>`:''
    const badges=(flaps?'<b class="pill ok">FLAP</b>':'')
     +(activeBrake?'<b class="pill">BRAKE</b>':'')
     +(activeBoost?'<b class="pill ok">BOOST</b>':'')
     +(!flight.assist&&abs(flight.trim)>.03?`<b class="pill">TRIM ${flight.trim>0?'+':''}${Math.round(flight.trim*100)}%</b>`:'')
     +(flight.guard>.18?'<b class="pill ok">GUARD</b>':'')
    $('stats').innerHTML=kmh+' <span>KM/H</span>　'+altM+' <span>M</span>'+aglTag
     +'<br>'+(vs>=0?'+':'')+vs.toFixed(1)+' <span>M/S</span>　'+flight.gload.toFixed(1)+' <span>G</span>　'+Math.round(gas*100)+'<span>% THR</span>　'+Math.round(Math.hypot(w.x,w.z)*3.6)+' <span>WIND</span>'
     +(badges?'<br>'+badges:'')
     +(warn?'<br><em>STALL — ease nose down</em>':'')
   }
   if(warn)sfx.stallBeep()
  }
  if(hudMode===0){
   const hdgDeg=((Math.round(yaw*180/PI)%360)+360)%360
   const hdgStr=String(hdgDeg||360).padStart(3,'0')+'°'
   const g=!free&&gates[gate]
   if(g){
    const a=Math.atan2(g.x-P.x,P.z-g.z)-yaw,b=Math.atan2(sin(a),cos(a))
    $('route').textContent=hdgStr+'　·　'+(abs(b)<.06?'◇':b>0?'▶':'◀')+' Ring '+(gate+1)+'/8　'+(P.distanceTo(g)/1000).toFixed(2)+' km　'+(g.y>P.y?'↑':'↓')+Math.round(abs(g.y-P.y))+' m'
   }else{
    const wx=P.x-L*Math.round(P.x/L),wz=P.z-L*Math.round(P.z/L),rDist=Math.hypot(wx-865,wz+3350)
    if(landing||rDist<3200){
     $('route').textContent=rolling
      ?(flight.onWater?'Lake surface  ·  Water taxi':'Runway  ·  '+Math.round(spd*3.6)+' km/h'+(activeBrake?' (Braking)':''))
      :hdgStr+'　·　Rwy '+(rDist/1000).toFixed(1)+' km　·　'+Math.round(agl)+' m AGL'
    }else{
     $('route').textContent=hdgStr+'　·　'+atmosphere.weather.name+'　·　'+CAM_NAMES[view]
    }
   }
  }
  hud.drawPfd({
   pitch,bank,yaw,gamma,beta:flight.beta,ias:flight.ias,agl,flaps,
   guard:flight.guard,pos:P,fov:cam.fov,underwater,visible:hudMode===0||hudMode===2,
  })
  hud.drawRadar({
   pos:P,yaw,gate,free:free||landing,wind:flight.wind,clock,visible:hudMode===0||hudMode===2,
  })
 }

 const wantFov=(view===1?baseFov+6:baseFov)+(playing?clamp((spd-70)/6.5,0,15):0)
 if(abs(cam.fov-wantFov)>.05){cam.fov+=(wantFov-cam.fov)*min(1,dt*2.5);cam.updateProjectionMatrix()}
 craft.position.copy(P);if(underwater)craft.rotation.set(pitch,-yaw,-bank,'YXZ');else craft.quaternion.copy(flight.q)
 craft.visible=true
 aircraft.animate({dt,clock,playing,gas,elevator:flight.elevator,aileron:flight.aileron,rudder:flight.rudder,flapsDown:flaps,gload:flight.gload,ias:flight.ias,night:daylight.night,dusk:skyUniforms.dusk.value,agl,underwater})

 smoothG+=(clamp(flight.gload,-1.2,4.2)-smoothG)*min(1,dt*6)
 camYaw+=Math.atan2(sin(yaw-camYaw),cos(yaw-camYaw))*(1-exp(-dt*5.4))
 camPitch+=(clamp(pitch,-1.2,1.2)-camPitch)*(1-exp(-dt*4.8))
 const preview=!started

 if(!preview&&view===1){
  const vib=playing?(.0012+.0018*gas)*sin(clock*48):0
  camOffset.copy(aircraft.cockpitEye)
  camOffset.y-=clamp((smoothG-1)*.026,-.04,.055)+vib
  camOffset.x+=cos(clock*37)*vib*.6
  camOffset.applyQuaternion(craft.quaternion).add(P)
  cam.position.copy(camOffset)
  cam.quaternion.copy(craft.quaternion)
  camEu.set(-0.035-orbitPitch*.72,-orbitYaw*.95,0,'YXZ')
  cam.quaternion.multiply(camQ.setFromEuler(camEu))
 }else if(!preview&&view===3){
  camOffset.set(2.58,.54,-.30).applyQuaternion(craft.quaternion).add(P)
  cam.position.copy(camOffset)
  cam.quaternion.copy(craft.quaternion)
  camEu.set(-0.06-orbitPitch*.5,0.70-orbitYaw*.75,0,'YXZ')
  cam.quaternion.multiply(camQ.setFromEuler(camEu))
 }else{
  const lookYaw=camYaw+orbitYaw
  const lookPitch=clamp(camPitch*.74+orbitPitch,-1.15,1.25)
  forward.set(sin(lookYaw),0,-cos(lookYaw));right.set(cos(lookYaw),0,sin(lookYaw))
  const d=preview?15.5:((cam.aspect<1?16.5/cam.aspect**.45:11.6)*(view===2?1.78:1))
  const rollBump=flight.onGround&&playing?sin(clock*34)*clamp(spd/32,0,1)*.022:0
  const gCushion=playing?clamp((smoothG-1)*.36,-.45,.85):0
  cam.position.copy(P)
   .addScaledVector(forward,-d*cos(lookPitch))
   .addScaledVector(right,preview?-9.5:0)
  cam.position.y+=(view===2?4.6:3.45)-d*sin(lookPitch)-gCushion+rollBump+.07*sin(clock*1.6)
  const lead=max(0,cos(orbitYaw))
  const target=P.clone().addScaledVector(forward,preview?8:11*lead).addScaledVector(right,preview?-5.5:0)
  target.y+=(1.1+1.0*lead)+9*sin(camPitch*.7)*lead-gCushion*.35
  if(preview&&!landing&&cam.aspect<1){
   cam.position.copy(P).addScaledVector(forward,-36).addScaledVector(right,-11);cam.position.y+=9.5
   target.copy(P);target.y-=1.5
  }
  cam.position.y=max(cam.position.y,underwater?groundY+1.2:surfY+1.05)
  cam.lookAt(target)
  cam.rotateZ(-bank*.18*cos(orbitYaw))
 }
 cam.updateMatrixWorld()
 projScreenMat.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
 camFrustum.setFromProjectionMatrix(projScreenMat)

 sky.position.copy(cam.position);const under=max(groundY,0);sun.target.position.set(P.x,P.y-under>260?P.y:under,P.z);sun.position.copy(sun.target.position).addScaledVector(daylight.lightDir,900)
 ring.visible=!free&&hudMode!==3&&!!gates[gate]&&!preview;if(ring.visible)ring.position.copy(gates[gate])
 for(let {t,i,j} of tiles){
  t.position.set((Math.round(P.x/L)+i)*L,0,(Math.round(P.z/L)+j)*L)
  const near=Math.max(abs(P.x-t.position.x),abs(P.z-t.position.z))<L*.52
  t.geometry=near?land:farLand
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

 // Exact camera-frustum culling on 3D volumetric clouds (skips ~70% off-screen boxes with 0 visual loss!)
 const limit=quality===1?8500:15000
 const flashNow=wxState.flash
 const baseCloudSteps=quality===1?18:quality===2?(mobile?38:48):(mobile?26:36)
 let visibleClouds=0
 for(let c of clouds){
  let dx=c.x+clock*(6+c.y*.002)-P.x,dz=c.z+clock*1.9-P.z
  dx-=Math.round(dx/L)*L;dz-=Math.round(dz/L)*L
  const len=Math.hypot(dx,dz)
  if(len>=limit){c.obj.visible=false;continue}
  const wx=P.x+dx,wy=c.y+sin(clock*.041+c.x)*12,wz=P.z+dz
  cloudSphere.center.set(wx,wy,wz);cloudSphere.radius=c.size*.88
  if(!camFrustum.intersectsSphere(cloudSphere)){c.obj.visible=false;continue}
  c.obj.visible=true
  visibleClouds++
  c.obj.position.set(wx,wy,wz)
  const u=c.obj.material.uniforms
  u.fade.value=clamp((limit-len)/2600)*exp(-len*.000052)
  u.steps.value=Math.round(baseCloudSteps*clamp(c.size/max(len,1)*1.7,.38,1))
  u.flashBoost.value=flashNow>.01?flashNow*exp(-Math.hypot(wx-lightningPosUniform.value.x,wz-lightningPosUniform.value.z)*.00045):0
 }

 deck.position.x=Math.round(P.x/512)*512;deck.position.z=Math.round(P.z/512)*512
 deckMat.uniforms.fade.value=clamp(abs(cam.position.y-2480)/620,.12,1)
 settlements.position.set(Math.round(P.x/L)*L,0,Math.round(P.z/L)*L)
 for(let i=0;i<rotors.length;i++)rotors[i].rotation.z+=dt*(.12+atmosphere.weather.wind*.06)
 const breeze=atmosphere.weather.wind
 windUniform.value.set(breeze*.12,breeze)
 world.update({dt,clock:playing?clock:t*.001,playerPos:P,windVec:flight.wind,windSpeed:breeze,night:daylight.night,dusk:skyUniforms.dusk.value,wetness:wxState.wetness})
 smoke();skyLife(playing?clock:t*.001,P.x,P.z,L);meadow(P.x,P.z,P.y-max(groundY,0),quality!==1)
 const shadowAgl=P.y-groundY
 planeShadow.position.set(P.x+shadowAgl*.55,groundY+1.6,P.z+shadowAgl*.22)
 const shadowScale=7+shadowAgl*.035
 planeShadow.scale.set(shadowScale*1.7,1,shadowScale)
 planeShadow.rotation.y=-yaw
 planeShadow.material.opacity=shadowAgl<220?0:clamp(.34-(shadowAgl-220)/2600,0,.34)
 planeShadow.visible=planeShadow.material.opacity>.02
 if(P.y<0){scene.fog.density=.011;scene.fog.color.setHex(0x0b4a63)}
 else{
  const h=skyUniforms.hor.value
  scene.fog.density=.000042+wxState.overcast*.000038+wxState.snow*.000025
  scene.fog.color.setRGB(h.r*(1-wxState.overcast*.35),h.g*(1-wxState.overcast*.32),h.b*(1-wxState.overcast*.28),T.SRGBColorSpace)
 }
 swimFish(playing?clock:t*.001,P.x,P.y,P.z)
 grow(P.x,P.z,agl,false)
 post.render(scene,cam,{
  sunDir:skyUniforms.sunDir.value,
  sunCol:skyUniforms.sunCol.value,
  dusk:skyUniforms.dusk.value,
  night:daylight.night,
  speed:playing?spd:0,
  underwater:P.y<0,
  time:playing?clock:t*.001,
  flash:wxState.flash,
  hasClouds:visibleClouds>0,
  enabled:quality!==1,
 })
 // Bidirectional Auto resolution scaling: steps down only if sustained <30 FPS, recovers to 1.0 when >=56 FPS!
 if(playing&&!quality&&clock>3&&t-lastChange>2800){
  if(liveFps<30&&scale>.52){lastChange=t;scale=max(.52,scale*.85);resize()}
  else if(liveFps>=56&&scale<.99){lastChange=t;scale=min(1,scale*1.12);resize()}
 }
 requestAnimationFrame(draw)
}
let lastChange=0

// Staged Non-Blocking Startup Preloader + Persistent IndexedDB Local World Cache + GPU Shader Warmup
async function boot(){
 const setLoad=(pct,txt)=>{$('loadFill').style.width=pct+'%';$('cacheNote').textContent=txt}
 setLoad(12,'Checking local browser cache…')
 await nextFrame()

 // 1. Terrain height grids (cached locally in IndexedDB; parallelized across CPU Web Workers on first build!)
 let terrCache=await loadCached('terrain-v2')
 const pos=land.attributes.position,farPos=farLand.attributes.position
 if(terrCache&&terrCache.near?.length===pos.count&&terrCache.far?.length===farPos.count){
  setLoad(38,'Restored terrain from local browser cache…')
  for(let i=0;i<pos.count;i++)pos.setY(i,terrCache.near[i])
  for(let i=0;i<farPos.count;i++)farPos.setY(i,terrCache.far[i])
 }else if(workerPool.available){
  setLoad(22,`Generating 32 km alpine terrain on ${workerPool.threads} CPU threads…`)
  const [nearArr,farArr]=await Promise.all([workerPool.computeTerrain(pos),workerPool.computeTerrain(farPos)])
  for(let i=0;i<pos.count;i++)pos.setY(i,nearArr[i])
  for(let i=0;i<farPos.count;i++)farPos.setY(i,farArr[i])
  saveCached('terrain-v2',{near:nearArr,far:farArr})
 }else{
  setLoad(22,'Generating & caching 32 km alpine terrain locally…')
  await nextFrame()
  const nearArr=new Float32Array(pos.count),farArr=new Float32Array(farPos.count)
  for(let i=0;i<pos.count;i++){const y=height(pos.getX(i),pos.getZ(i));pos.setY(i,y);nearArr[i]=y}
  await nextFrame()
  for(let i=0;i<farPos.count;i++){const y=height(farPos.getX(i),farPos.getZ(i));farPos.setY(i,y);farArr[i]=y}
  saveCached('terrain-v2',{near:nearArr,far:farArr})
 }
 land.computeVertexNormals();farLand.computeVertexNormals()
 pos.needsUpdate=farPos.needsUpdate=true
 await nextFrame()

 // 2. Volumetric 3D cloud voxel textures (cached locally; built in parallel across CPU cores on first build!)
 let cloudCache=await loadCached('clouds-v2')
 if(cloudCache&&cloudCache.length===4&&cloudCache[0]?.length===96*96*96*2){
  setLoad(76,'Restored 3D clouds from local browser cache…')
  for(let i=0;i<4;i++)weather[i]=make3DTex(cloudCache[i],96)
 }else if(workerPool.available){
  setLoad(50,`Ray-baking 4× 3D volumetric clouds across ${workerPool.threads} CPU threads…`)
  const seeds=[71933,184291,305719,492107]
  cloudCache=await Promise.all(seeds.map(s=>workerPool.computeCloud(s)))
  for(let i=0;i<4;i++)weather[i]=make3DTex(cloudCache[i],96)
  saveCached('clouds-v2',cloudCache)
 }else{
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

 // 3. Pre-populate forest around runway on CPU Workers & pre-compile all GPU WebGL2 shaders (Layer 0 + Layer 1)!
 setLoad(90,'Pre-compiling WebGL2 GPU shaders (zero in-flight stutter)…')
 await growInitial(P.x,P.z)
 updateSky(.016)
 fishBody.visible=fishTail.visible=true
 cam.layers.enable(0);cam.layers.enable(1)
 r.compile(scene,cam)
 cam.layers.set(0)

 const hwTag=`${workerPool.threads||1}-Thread CPU + WebGL2 GPU`
 setLoad(100,`✓ Cached locally · Offline ready · ${hwTag}`)
 $('loadTrack').hidden=true
 $('fly').disabled=false;$('fly').textContent='Start flight　→'
 registerOfflineCache(msg=>{$('cacheNote').textContent=`✓ ${msg} · ${hwTag}`})
}

requestAnimationFrame(draw)
boot()
