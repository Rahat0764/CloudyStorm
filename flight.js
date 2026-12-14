import * as T from 'three'
const $=id=>document.getElementById(id),V=T.Vector3,{sin,cos,PI,abs,max,min,sqrt,exp,floor}=Math,clamp=(x,a=0,b=1)=>max(a,min(b,x)),tau=2*PI
let seed=48576
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const mobile=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0
const r=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'}),scene=new T.Scene(),cam=new T.PerspectiveCamera(60,1,.25,120000)
r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.12
document.body.prepend(r.domElement)
let virtualFull=false,rotated=false
let quality=0,scale=1,baseFov=56
function resize(){
 rotated=mobile&&!!(document.fullscreenElement||virtualFull)&&innerHeight>innerWidth
 document.body.classList.toggle('turn',rotated)
 const a=rotated?innerHeight/innerWidth:innerWidth/innerHeight
 cam.aspect=a;cam.fov=baseFov=a<1?72:56;cam.updateProjectionMatrix()
 r.setPixelRatio(min(devicePixelRatio*1.6,sqrt(([mobile?1350000:3200000,650000,4600000][quality])*scale/(innerWidth*innerHeight))))
 r.setSize(rotated?innerHeight:innerWidth,rotated?innerWidth:innerHeight,false)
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
const timeUniform={value:0},duskUniform={value:0}
const shared=`
uniform sampler2D tex;uniform float seconds,dusk;
varying vec3 p;
float noise2(vec2 q){return texture2D(tex,(q+.5)/512.).r;}
float fb(vec2 q){return noise2(q)*.51+noise2(q*2.13)*.27+noise2(q*4.31)*.14+noise2(q*9.21)*.08;}
`
function shader(body){return new T.ShaderMaterial({uniforms:{seconds:timeUniform,dusk:duskUniform,tex:{value:texture}},vertexShader:`varying vec3 p; void main(){p=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,fragmentShader:shared+body})}
const skyMat=shader(`
void main(){
 vec3 d=normalize(p-cameraPosition);
 float h=d.y,ah=max(0.,h);
 float alt=clamp(cameraPosition.y/6500.,0.,1.);
 vec3 c=mix(vec3(.78,.87,.96),vec3(.16,.42,.74),1.-exp(-5.5*ah));
 c=mix(c,vec3(.015,.09,.30),smoothstep(.08,.85,ah)*(.55+.45*alt));
 c=mix(c,vec3(.62,.76,.92),smoothstep(.02,-.25,h));
 c=mix(c,mix(vec3(1.,.58,.30),vec3(.10,.13,.34),smoothstep(0.,.55,ah)),dusk);
 vec3 sun=normalize(mix(vec3(-.83,.55,-.35),vec3(-.23,.10,-1.),dusk));
 float s=max(0.,dot(sun,d));
 c+=vec3(1.,.82,.52)*(.22*pow(s,5.)+.55*pow(s,42.)+1.5*pow(s,420.));
 c+=vec3(1.,.93,.78)*smoothstep(.99935,.99965,s)*3.2;
 c+=dusk*vec3(1.,.42,.16)*(.35*pow(s,3.)+1.2*pow(s,160.));
 vec2 q=d.xz/max(.06,ah+.12);
 float cir=fb(q*vec2(2.2,7.)+vec2(seconds*.004,seconds*.001));
 c+=vec3(.9,.94,1.)*smoothstep(.58,.86,cir)*.20*smoothstep(.015,.16,ah)*(1.-dusk*.55);
 float star=step(.9986,noise2(floor(d.xz/max(.12,ah+.25)*160.)+floor(d.y*160.)*7.));
 c+=vec3(.9,.95,1.)*star*(dusk*.85+alt*.55)*smoothstep(.08,.45,ah);
 vec3 moon=normalize(vec3(.30+.05*sin(seconds*.00013),.42,-1.));
 float m=distance(d,moon)/.045;
 c+=vec3(.20,.22,.26)*exp(-m*1.9)*(.35+.65*dusk);
 if(m<1.){
  vec2 uv=(d.xy-moon.xy)*22.;
  float a=fb(uv*4.+12.)*.55+fb(uv*15.)*.28+fb(uv*52.)*.17;
  float crater=smoothstep(.55,.72,fb(uv*9.+31.))*.22+smoothstep(.6,.78,fb(uv*23.+7.))*.16;
  float phase=smoothstep(-.55,.75,uv.x*.9+uv.y*.25);
  vec3 lunar=vec3(1.,.96,.88)*(.92-.30*smoothstep(.44,.66,a)-crater+.10*(a-.4)-.10*m*m)*(.25+.75*phase);
  c=mix(c,lunar,(1.-smoothstep(.972,1.,m))*(.45+.55*dusk+.3*alt));}
 gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`)
skyMat.side=T.BackSide;skyMat.depthWrite=false
const sky=new T.Mesh(new T.SphereGeometry(76000,40,24),skyMat);sky.renderOrder=-10;scene.add(sky)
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
const terrain=new T.MeshStandardMaterial({color:0xffffff,roughness:.94,metalness:0})
terrain.onBeforeCompile=sh=>{
 sh.uniforms.seconds=timeUniform;sh.uniforms.dusk=duskUniform;sh.uniforms.tex={value:texture}
 sh.vertexShader='varying vec3 vTerrPos;varying vec3 vTerrNormal;\n'+sh.vertexShader.replace('#include <begin_vertex>',
  '#include <begin_vertex>\n vTerrPos=(modelMatrix*vec4(position,1.)).xyz;vTerrNormal=normalize(mat3(modelMatrix)*objectNormal);')
 sh.fragmentShader=('varying vec3 vTerrPos;varying vec3 vTerrNormal;\n'+shared.replace('varying vec3 p;','')+sh.fragmentShader)
 .replace('#include <map_fragment>',`
  vec3 p=vTerrPos;vec2 q=p.xz;
  float dist=distance(cameraPosition,p);
  float detail=exp(-dist*.00040);
  vec3 norm=normalize(vTerrNormal);
  float slope=1.-clamp(norm.y,0.,1.);
  float macro=fb(q*.0014),det=fb(q*.022),micro=noise2(q*.16);
  vec2 fieldUv=q*.0039+vec2(fb(q*.0009)*2.3,fb(q*.0009+9.2)*2.3);
  vec2 cell=floor(fieldUv),frac=fract(fieldUv);
  float cellId=noise2(cell*3.7);
  vec3 parcel=cellId<.34?vec3(.23,.47,.20):cellId<.65?vec3(.33,.54,.23):cellId<.85?vec3(.47,.53,.26):vec3(.26,.42,.20);
  parcel+=sin((q.x*cos(cellId*6.28)+q.y*sin(cellId*6.28))*.28)*.028*detail;
  float flower=noise2(q*.32);
  if(flower>.80&&cellId<.5)parcel=mix(parcel,vec3(.95,.88,.42),.32*detail);
  float border=min(min(frac.x,1.-frac.x),min(frac.y,1.-frac.y));
  parcel=mix(parcel,vec3(.14,.30,.14),(1.-smoothstep(.010,.040,border))*.42);
  float farm=(1.-smoothstep(120.,240.,p.y))*(1.-smoothstep(.04,.15,slope))*smoothstep(6.,16.,p.y);
  vec3 hill=mix(vec3(.18,.40,.17),vec3(.32,.51,.22),macro);
  vec3 land=mix(mix(hill,vec3(.11,.28,.14),smoothstep(95.,360.,p.y)*.62),parcel,farm*.88);
  float beach=1.-smoothstep(1.2,9.5,p.y);
  land=mix(land,mix(vec3(.72,.66,.50),vec3(.86,.81,.66),det),beach*(1.-smoothstep(.25,.5,slope)));
  float rockMask=smoothstep(.16,.36,slope+max(0.,p.y-300.)*.0007);
  float strata=noise2(vec2(q.x*.008,p.y*.055));
  land=mix(land,mix(vec3(.33,.34,.37),vec3(.56,.52,.47),strata*.72+micro*.28),clamp(rockMask,0.,1.));
  float snow=smoothstep(520.,720.,p.y+macro*120.)*(.35+.65*(1.-smoothstep(.38,.62,slope)));
  land=mix(land,vec3(.96,.98,1.)*(.95+.05*micro),clamp(snow,0.,1.));
  land*=.93+.15*det*(1.-snow*.6);
  vec2 wq=mod(q+16384.,32768.)-16384.;
  float roadX=520.+260.*sin(wq.y*6.28318/8192.)+90.*sin(wq.y*6.28318/2048.);
  float roadD=abs(wq.x-roadX);
  float road=(1.-smoothstep(7.,11.,roadD))*smoothstep(240.,120.,p.y)*exp(-dist*.00016);
  land=mix(land,vec3(.16,.17,.19),road*.92);
  land=mix(land,vec3(.95,.93,.85),road*(1.-smoothstep(0.,1.1,abs(roadD-6.5)))*.8);
  land=mix(land,vec3(.98,.85,.45),road*(1.-smoothstep(0.,.55,abs(roadD)))*step(.45,fract(wq.y/36.))*.85);
  float cloudShadow=smoothstep(.46,.62,fb((q-vec2(seconds*9.,seconds*2.5))*.00062+13.));
  land=mix(land,land*vec3(.62,.72,.95)*.78,cloudShadow*.85);
  land=mix(land,land*vec3(1.18,.72,.62),dusk*.75);
  diffuseColor.rgb*=land;
 `)
}
const water=shader(`
void main(){
 vec2 uv=p.xz;
 vec3 v=normalize(cameraPosition-p);
 float dist=distance(cameraPosition,p);
 float detail=exp(-dist*.0009);
 float w1=fb(uv*vec2(.030,.075)+vec2(seconds*.42,seconds*.17));
 float w2=fb(uv*vec2(.11,.19)-vec2(seconds*.55,seconds*.23));
 float w3=mix(.5,fb(uv*vec2(.38,.62)+vec2(seconds*1.15,-seconds*.7)),detail);
 vec3 normal=normalize(vec3((w1-.5)*.22+(w2-.5)*.14+(w3-.5)*.07,1.,(w2-.5)*.24+(w3-.5)*.10));
 vec3 sunDir=normalize(mix(vec3(-.83,.55,-.35),vec3(-.23,.10,-1.),dusk));
 vec3 hv=normalize(v+sunDir);
 float spec=pow(max(dot(normal,hv),0.),260.)*2.2+pow(max(dot(normal,hv),0.),40.)*.28;
 float fres=pow(1.-max(dot(normal,v),0.),3.);
 vec2 wuv=mod(uv+16384.,32768.)-16384.;
 float lakeD=length(vec2((wuv.x+350.)/1250.,(wuv.y+3350.)/1500.));
 float depth=clamp(1.12-lakeD,0.,1.);
 vec3 c=mix(vec3(.13,.52,.55),vec3(.02,.26,.42),depth*.8+.12*w1);
 c=mix(c,mix(vec3(.42,.64,.86),vec3(.98,.52,.32),dusk),.14+.58*fres);
 c=mix(c,vec3(.10,.12,.28)+vec3(.40,.14,.05)*w1,dusk*.6);
 float foam=smoothstep(.972,.997,lakeD)*(.30+.22*sin(seconds*1.8+w2*7.));
 c=mix(c,vec3(.96,.98,1.),clamp(foam,0.,1.)*.55);
 c+=vec3(1.,.84,.56)*spec*(1.-dusk*.35)+dusk*vec3(1.,.45,.18)*spec*.8;
 float haze=1.-exp(-dist*.000055*exp(-cameraPosition.y/5200.));
 c=mix(c,mix(vec3(.58,.72,.89),vec3(.96,.56,.47),dusk),haze);
 gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),.90);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`)
water.transparent=true;water.depthWrite=false;water.side=T.DoubleSide
const surface=new T.Mesh(new T.PlaneGeometry(90000,90000),water)
surface.rotation.x=-PI/2;surface.renderOrder=3;scene.add(surface)
const land=new T.PlaneGeometry(L,L,512,512);land.rotateX(-PI/2)
const pos=land.attributes.position
for(let i=0;i<pos.count;i++)pos.setY(i,height(pos.getX(i),pos.getZ(i)))
land.computeVertexNormals()
const farLand=new T.PlaneGeometry(L,L,160,160);farLand.rotateX(-PI/2)
const farPos=farLand.attributes.position
for(let i=0;i<farPos.count;i++)farPos.setY(i,height(farPos.getX(i),farPos.getZ(i)))
farLand.computeVertexNormals()
const tiles=[]
for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){const t=new T.Mesh(land,terrain);t.receiveShadow=true;tiles.push({t,i,j});scene.add(t)}
// World-space density and sunlight volumes. Each voxel holds water and transmittance.
function weatherMap(seedIndex){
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
 for(let j=0;j<9;j++)billow(34+rand()*28,37+rand()*(seedIndex?30:14),34+rand()*28,14+rand()*6,3)
 for(let z=1;z<w-1;z++)for(let y=1;y<w-1;y++)for(let x=1;x<w-1;x++){
 const a=2*(z*area+y*w+x)
 let depth=0
 for(let k=1;k<min(x,(w-1-y)*1.42,z*2,48);k+=2){
 depth+=field[a+2*(-k+Math.round(.7*k)*w-floor(.5*k)*area)]
 if(depth>4200)break
 }
 field[a+1]=255*exp(-depth/1040)
 }
 const t=new T.Data3DTexture(field,w,w,w);t.format=T.RGFormat;t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true;return t
}
const weather=[0,1,2,3].map(weatherMap),clouds=[],cube=new T.BoxGeometry()
scene.fog=new T.FogExp2(0xc5daf2,.000055)
const vaporCode=`
precision highp sampler3D;
uniform sampler3D vapor;
uniform sampler2D grain;
uniform float seconds,fade,dusk,steps;
varying vec3 localPos,eye;
float warp(vec2 p){return texture2D(grain,p).r-.5;}
void main(){
 vec3 dir=normalize(localPos-eye),inv=1./(dir+.000001);
 vec3 a=(-.5-eye)*inv,b=(.5-eye)*inv,lo=min(a,b);
 float start=max(0.,max(lo.x,max(lo.y,lo.z)));
 float lengthIn=length(localPos-eye)-start;
 float stride=max(.0002,lengthIn/steps);
 vec3 p=eye+.5+dir*(start+stride*(.25+.5*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))));
 vec4 acc=vec4(0.);
 vec3 cold=mix(vec3(.30,.42,.58),vec3(.26,.20,.38),dusk);
 vec3 warm=mix(vec3(1.08,1.02,.94),vec3(1.,.58,.30),dusk);
 for(int i=0;i<64;i++){
 if(float(i)>=steps||acc.a>.99)break;
 vec2 uv=(p.xy+p.z*vec2(.4,.83))*.045+seconds*vec2(.00019,-.00013);
 float distortion=warp(uv)*.036+warp(uv*3.71)*.014;
 vec2 sampleV=texture(vapor,p+vec3(distortion,distortion*.8,-distortion)*smoothstep(0.,.1,min(p.x,1.-p.x))).rg;
 float alpha=1.-exp(-sampleV.x*stride*72.);
 vec3 lit=cold*(.62+.55*p.y)+warm*(sampleV.y*.78+.10*p.y);
 acc+=vec4(lit,1.)*alpha*(1.-acc.a);
 p+=dir*stride;
 }
 if(acc.a<.004)discard;
 vec3 haze=mix(vec3(.77,.86,.95),vec3(.96,.61,.54),dusk);
 gl_FragColor=vec4(pow(max(mix(haze,acc.rgb/acc.a,fade),vec3(0.)),vec3(2.2)),acc.a*min(1.,fade*4.));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`
function cloud(x,y,z,size,k){
 const mat=new T.ShaderMaterial({side:T.BackSide,transparent:true,depthWrite:false,
 uniforms:{vapor:{value:weather[k%4]},grain:{value:texture},seconds:timeUniform,dusk:duskUniform,fade:{value:1},steps:{value:32}},
 vertexShader:`varying vec3 localPos,eye;void main(){localPos=position;eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:vaporCode})
 const obj=new T.Mesh(cube,mat);obj.scale.set(size,size*(k%4?1:.62),size*.86);scene.add(obj);clouds.push({obj,x,y,z,size})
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
 c=mix(c,mix(vec3(.74,.84,.95),vec3(.96,.58,.48),dusk),1.-exp(-dist*.000045));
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
function pine(){
 const g=new T.ConeGeometry(1,2.7,9);g.translate(0,.55,0);return g
}
function canopy(){
 const g=new T.IcosahedronGeometry(1,2),a=g.attributes.position
 for(let i=0;i<a.count;i++){
  const x=a.getX(i),y=a.getY(i),z=a.getZ(i),f=1+.10*sin(x*5.1)*cos(z*4.3)+.06*sin(y*7.7)
  a.setXYZ(i,x*f,y*.88*f,z*f)
 }
 g.computeVertexNormals();return g
}
const leafMat=new T.MeshStandardMaterial({color:0xffffff,roughness:.85})
const trunkMat=new T.MeshStandardMaterial({color:0x523b28,roughness:.95})
const blobMat=new T.MeshBasicMaterial({color:0x0a1c14,transparent:true,opacity:.30,depthWrite:false})
const blobGeo=new T.CircleGeometry(1,20);blobGeo.rotateX(-PI/2)
let forest=[],treeSeed=seed
for(let j=0;j<25;j++){
 const pineMesh=new T.InstancedMesh(pine(),leafMat,620)
 const leafMesh=new T.InstancedMesh(canopy(),leafMat,620)
 const poplarMesh=new T.InstancedMesh(new T.ConeGeometry(.42,2.4,9),leafMat,320)
 const trunkMesh=new T.InstancedMesh(new T.CylinderGeometry(.09,.15,1,6),trunkMat,940)
 pineMesh.castShadow=leafMesh.castShadow=poplarMesh.castShadow=true
 pineMesh.receiveShadow=leafMesh.receiveShadow=true
 for(const o of [pineMesh,leafMesh,poplarMesh,trunkMesh])scene.add(o)
 forest.push({pineMesh,leafMesh,poplarMesh,trunkMesh})
}
const tree=new T.Object3D(),leaf=new T.Color()
function roadAt(z){return 520+260*sin(z*tau/8192)+90*sin(z*tau/2048)}
function grow(x,z){
 let cx=floor(x/1000),cz=floor(z/1000)
 if(cx===grow.cx&&cz===grow.cz)return
 grow.cx=cx;grow.cz=cz
 for(let a=cx-2;a<=cx+2;a++)for(let b=cz-2;b<=cz+2;b++){
 let slot=forest[((a%5+5)%5)*5+(b%5+5)%5]
 if(slot.a===a&&slot.b===b)continue
 slot.a=a;slot.b=b
 let counts={pineMesh:0,leafMesh:0,poplarMesh:0,trunkMesh:0}
 seed=((a*7039+b*11023+131)>>>0)||7
 for(let j=0;j<34;j++){
 let X=(a+rand())*1000,Z=(b+rand())*1000,h=height(X,Z)
 if(h<16||h>680)continue
 for(let k=0;k<46;k++){
 let tx=X+(rand()+rand()-1)*150,tz=Z+(rand()+rand()-1)*150,ty=height(tx,tz),size=12+rand()*13
 const wx=tx-L*Math.round(tx/L),wz=tz-L*Math.round(tz/L)
 if((abs(wx-865)<120&&abs(wz+3350)<1750)||ty<14||ty>720||abs(wx-roadAt(wz))<30)continue
 const kind=rand(),yaw=rand()*tau
 tree.rotation.set(0,yaw,0)
 if(kind<.42+ty/1600){
  if(counts.pineMesh>=620)continue
  tree.position.set(tx,ty+size*.42,tz);tree.scale.set(size*.34,size*.62,size*.34);tree.updateMatrix()
  slot.pineMesh.setMatrixAt(counts.pineMesh,tree.matrix)
  slot.pineMesh.setColorAt(counts.pineMesh++,leaf.setHSL(.31+(rand()-.5)*.05,.46+rand()*.14,.17+rand()*.10))
 }else if(kind<.86){
  if(counts.leafMesh>=620||counts.trunkMesh>=940)continue
  tree.position.set(tx,ty+size*.16,tz);tree.scale.set(size*.10,size*.34,size*.10);tree.updateMatrix()
  slot.trunkMesh.setMatrixAt(counts.trunkMesh++,tree.matrix)
  tree.position.set(tx,ty+size*.68,tz);tree.scale.set(size*.44,size*.46,size*.44);tree.updateMatrix()
  slot.leafMesh.setMatrixAt(counts.leafMesh,tree.matrix)
  if(rand()<.04)slot.leafMesh.setColorAt(counts.leafMesh++,leaf.setHSL(.07+rand()*.04,.62,.34+rand()*.10))
  else slot.leafMesh.setColorAt(counts.leafMesh++,leaf.setHSL(.27+(rand()-.5)*.06,.52+rand()*.16,.24+rand()*.12))
 }else{
  if(counts.poplarMesh>=320||counts.trunkMesh>=940)continue
  tree.position.set(tx,ty+size*.14,tz);tree.scale.set(size*.08,size*.30,size*.08);tree.updateMatrix()
  slot.trunkMesh.setMatrixAt(counts.trunkMesh++,tree.matrix)
  tree.position.set(tx,ty+size*.78,tz);tree.scale.set(size*.36,size*.72,size*.36);tree.updateMatrix()
  slot.poplarMesh.setMatrixAt(counts.poplarMesh,tree.matrix)
  slot.poplarMesh.setColorAt(counts.poplarMesh++,leaf.setHSL(.29+(rand()-.5)*.04,.50+rand()*.14,.22+rand()*.10))
 }
 }}
 for(const key of Object.keys(counts)){
  const o=slot[key];o.count=counts[key];o.instanceMatrix.needsUpdate=true
  if(o.instanceColor)o.instanceColor.needsUpdate=true
  o.computeBoundingSphere()
 }
 }
 seed=treeSeed
}
const sun=new T.DirectionalLight(0xfffaf0,3.1);const hemi=new T.HemisphereLight(0x6ba6e8,0x3b563c,1.05);scene.add(sun,sun.target,hemi)
r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
Object.assign(sun.shadow.camera,{left:-170,right:170,bottom:-170,top:170,near:10,far:900});sun.shadow.normalBias=.012;sun.shadow.bias=-.00025
const craft=new T.Group();scene.add(craft)
function paint(color,metalness=.12,roughness=.45){return new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide})}
const red=paint(0xc6321f),white=paint(0xffedc5),trim=paint(0x253242),black=paint(0x161a20),metal=paint(0xa5a7a5,.65),glass=paint(0x244764,.47,.16)
function piece(geo,mat,x=0,y=0,z=0,parent=craft){let o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;parent.add(o);return o}
function ball(m,x,y,z,a,b,c,p){const o=piece(new T.SphereGeometry(1,24,16),m,x,y,z,p);o.scale.set(a,b,c);return o}
function rod(m,a,b,r){const u=new V(...a),v=new V(...b),d=v.clone().sub(u),o=piece(new T.CylinderGeometry(r,r,d.length(),12),m,...u.lerp(v,.5).toArray());o.quaternion.setFromUnitVectors(new V(0,1,0),d.normalize());return o}
function loft(rows,material,axis=0){
 let pts=[],idx=[],g=new T.BufferGeometry(),s=40
 for(let [z,x,y,h] of rows)for(let i=0;i<s;i++){
 let a=i*tau/s
 if(axis)pts.push(z,h+y*sin(a)*(1-.33*cos(a)),x*cos(a))
 else pts.push(x*cos(a),h+y*sin(a),z)}
 for(let i=0;i<rows.length-1;i++)for(let j=0;j<s;j++){
 let a=i*s+j,b=i*s+(j+1)%s;idx.push(a,b,a+s,a+s,b,b+s)}
 g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setIndex(idx);g.computeVertexNormals();return piece(g,material)
}
loft([[-2.22,.4,.4,0],[-1.7,.5,.48,0],[-.8,.55,.56,0],[.6,.54,.57,0],[1.55,.4,.43,.03],[4.24,.105,.135,.16],[4.38,0,0,.17]],white)
ball(red,0,0,-1.99,.52,.5,.48)
ball(glass,0,.41,-.07,.508,.66,1.19)
ball(red,0,.31,1.58,.375,.23,1.28).rotation.x=.127
for(let side of [-1,1]){
 let wing=loft([[0,.81,.125,.91],[3.9,.78,.112,1.09],[5,.65,.082,1.16],[5.33,.48,.067,1.18],[5.52,.025,.008,1.19]],white,1);wing.scale.x=side;wing.position.z=-.18
 let tip=loft([[4.68,.709,.101,1.138],[5,.665,.09,1.16],[5.33,.49,.073,1.18],[5.54,.02,.007,1.19]],red,1);tip.scale.x=side;tip.position.z=-.18
 for(let j=1;j<9;j++){let x=j*.5;rod(white,[side*x,1.038+x*.045,-.37],[side*x,1.001+x*.045,.34],.009)}
 rod(trim,[side*.63,.98,.38],[side*4.8,1.187,.33],.009)
 for(let z of [-.68,.32])rod(trim,[side*.4,-.36,-.45],[side*3.52,1.05,z],.034)
 for(let z of [-.76,.54])rod(white,[side*.451,.14,z],[side*.4,.96,z*.81],.037)
 rod(red,[side*.49,.06,.05],[side*.095,.16,4.22],.053)
 rod(trim,[side*.36,-.3,.1],[side*.99,-1.13,-.81],.058)
 rod(red,[side*.36,-.3,-1.12],[side*.99,-1.13,-.81],.073)
 const x=.996*side
 piece(new T.TorusGeometry(.256,.114,14,32),black,x,-1.13,-.81).rotation.y=PI/2
 rod(metal,[x-.12,-1.13,-.81],[x+.12,-1.13,-.81],.161)
 ball(red,x+.125*side,-1.13,-.81,.04,.111,.111)
 ball(white,side*.73,.19,3.64,1.28,.066,.61)
 ball(red,side*1.73,.191,3.64,.3,.054,.406)
 rod(trim,[side*.28,-.16,2.34],[side*1.39,.18,3.53],.016)
 const light=new T.MeshBasicMaterial({color:side<0?0xff4331:0x6affbb})
 ball(light,side*5.527,1.19,-.18,.056,.045,.065)
}
ball(red,0,.67,3.83,.065,.93,.53).rotation.x=.29
ball(white,0,.77,3.85,.069,.089,.549).rotation.x=.26
rod(trim,[0,0,3.85],[0,-.31,4.06],.029);ball(black,0,-.35,4.08,.07,.16,.16)
const prop=new T.Group();craft.add(prop);prop.position.z=-2.44
ball(metal,0,0,-2.46,.15,.15,.21)
for(let j of [-1,1])ball(black,0,.64*j,0,.078,.61,.03,prop)
piece(new T.CircleGeometry(1.24,64),new T.MeshBasicMaterial({color:0xeeeeee,transparent:true,opacity:.075,side:T.DoubleSide}),0,0,-2.45).castShadow=false
// Painted wing bands, control surfaces, windscreen trim and registration.
const gold=paint(0xe5ab5c,.4),navy=paint(0x10314c,.25)
const reg=document.createElement('canvas');reg.width=512;reg.height=112
const ink=reg.getContext('2d');ink.fillStyle='#152b42';ink.font='bold 100px sans-serif';ink.textAlign='center';ink.fillText('S2-CS1',256,92)
const logo=new T.CanvasTexture(reg);logo.colorSpace=T.SRGBColorSpace
const decal=piece(new T.PlaneGeometry(1.95,.45),new T.MeshBasicMaterial({map:logo,transparent:true,alphaTest:.4}),-2.54,1.162,-.17)
decal.rotation.order='ZXY';decal.rotation.x=-PI/2;decal.rotation.z=-.046;decal.castShadow=false
const controls=[]
for(let side of [-1,1]){
 for(const [x,len,m] of [[4.23,.24,navy],[4.51,.07,gold],[4.03,.05,red]]){
 const band=loft([[x,.776,.12,.91+x*.046],[x+len,.765,.12,.91+(x+len)*.046]],m,1)
 band.scale.x=side;band.position.z=-.18
 }
 const flap=block(craft,red,side*3.45,1.061,.525,2.45,.048,.166)
 flap.rotation.z=.045*side;controls.push(flap)
 rod(gold,[side*.55,.09,.35],[side*.11,.24,4.17],.027)
 rod(navy,[side*.476,.27,-.18],[side*.46,.92,-.18],.026)
 rod(navy,[side*.465,.28,.63],[side*.455,.91,.45],.036)
 rod(metal,[side*.53,.12,-.78],[side*.53,.16,.57],.024)
 rod(metal,[side*.56,.17,.18],[side*.56,.17,.34],.022)
 rod(black,[side*.23,-.32,-1.93],[side*.32,-.59,-1.52],.066)
 rod(navy,[side*.14,.23,3.98],[side*1.63,.23,3.94],.017)
 ball(navy,side*1.49,.206,3.63,.087,.055,.477)
}
rod(metal,[0,.49,1.48],[0,1.18,1.78],.018)
rod(trim,[0,1.18,1.78],[0,1.47,4.08],.005)
ball(navy,0,1.17,3.983,.071,.108,.464).rotation.x=.3
ball(gold,0,1.005,3.92,.072,.042,.506).rotation.x=.3
const beacon=ball(new T.MeshBasicMaterial({color:0xff3210}),0,1.55,4.1,.05,.054,.05)
// Lakeshore airstrip and approach lights
const airport=new T.Group();scene.add(airport)
airport.position.set(865,32.18,-3350)
const asphalt=paint(0x464b51),chalk=paint(0xfff5cf),lamp=new T.MeshBasicMaterial({color:0xffc972})
function block(parent,m,x,y,z,a,b,c){
 const obj=piece(new T.BoxGeometry(a,b,c),m,x,y,z,parent)
 obj.castShadow=parent===craft
 return obj
}
block(airport,asphalt,0,0,0,58,.2,1320)
for(let i=-10;i<=10;i++)block(airport,chalk,0,.12,i*59,1.5,.02,28)
for(let side of [-1,1]){
 block(airport,chalk,side*27,.12,0,.6,.02,1310)
 for(let j=-4;j<=4;j++)block(airport,chalk,j*5,.13,side*632,2.7,.02,31)
 for(let j=-11;j<=11;j++)block(airport,lamp,side*30,.48,j*60,1,.8,1)
}
for(let j=0;j<3;j++){
 block(airport,metal,74,6,180+j*56,42,12,42)
 block(airport,red,74,12,180+j*56,44,1,44)
 block(airport,trim,52.8,5,180+j*56,.5,10,34)
}
// Villages with pitched roofs and lit windows, church towers and wind
// turbines. The whole settlement pattern repeats with the terrain tile.
const settlements=new T.Group();scene.add(settlements)
const rotors=[]
{
 const savedSeed=seed;seed=987654321
 const villages=[[1350,-900],[-1750,-1200],[1750,-2600],[-1750,-4800],[1250,-5600],[-950,600],[2100,900],[-2300,-2600],[2600,-4200],[-2800,2600],[1600,3300],[-1500,4600],[3200,1800],[-3400,-7000],[1800,-7600],[-600,-8200]]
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
 const wallColors=[0xf3ead8,0xe8dcc4,0xd9b48f,0xc98d68,0xf6f2e8,0xb7c4c9,0xe3c9a8]
 const roofColors=[0x9c3d2a,0x7a4a30,0x4c5a66,0x2f6f6a,0xb5542f,0x5d4037]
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
 settlements.add(wallMesh,roofMesh,windowMesh)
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
 // wind turbines on the open ground
 const turbineWhite=paint(0xf2f4f6,.25,.5)
 for(const [tx,tz] of [[-3200,-1800],[3400,-3000],[-2600,1800],[2900,600],[-3800,-5200],[3800,-6400],[1500,5200],[-1900,-8200],[4200,-1200],[-4200,900]]){
  const ty=height(tx,tz),turbine=new T.Group()
  turbine.position.set(tx,ty-2,tz)
  const tower=new T.Mesh(new T.CylinderGeometry(2.2,4.2,96,10),turbineWhite)
  tower.position.y=48;tower.castShadow=true;turbine.add(tower)
  const nacelle=new T.Mesh(new T.BoxGeometry(5,5.5,15),turbineWhite)
  nacelle.position.set(0,97,3);nacelle.castShadow=true;turbine.add(nacelle)
  const rotor=new T.Group();rotor.position.set(0,97,-5.5)
  const hub=new T.Mesh(new T.SphereGeometry(3,12,10),turbineWhite);rotor.add(hub)
  for(let b=0;b<3;b++){
   const blade=new T.Mesh(new T.ConeGeometry(2.1,46,6),turbineWhite)
   blade.scale.z=.28;blade.position.y=24;blade.castShadow=true
   const arm=new T.Group();arm.rotation.z=b*tau/3;arm.add(blade);rotor.add(arm)
  }
  turbine.add(rotor);rotors.push(rotor)
  const shadow=new T.Mesh(blobGeo,blobMat)
  shadow.scale.set(46,1,11);shadow.position.set(tx+52,ty+1.4,tz+22);shadow.renderOrder=1;shadow.material=blobMat
  settlements.add(turbine,shadow)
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
function swimFish(t){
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
// Soft shadow of the aircraft on the ground: the landing cue.
const planeShadow=new T.Mesh(blobGeo,new T.MeshBasicMaterial({color:0x08170f,transparent:true,opacity:.4,depthWrite:false}))
planeShadow.renderOrder=2;scene.add(planeShadow)
// Sequential flying gates with an optional free-flight route
const gates=[[700,760,-4900],[150,920,-6100],[-450,1020,-7300],[-650,950,-8600],[-150,880,-9900],[420,980,-11200],[650,1080,-12600],[250,1150,-14000]].map(a=>new V(...a))
const ring=new T.Group();scene.add(ring)
for(const [size,opacity] of [[1.4,.97],[4,.27],[9,.1]])piece(new T.TorusGeometry(84,size,8,96),new T.MeshBasicMaterial({color:0xffdd80,transparent:true,opacity,depthWrite:false,fog:false}),0,0,0,ring)
const keys={},joy={x:0,y:0},P=craft.position
let landing=false,rolling=false,underwater=false,tookOff=false,flaps=false,touchBoost=false,flapPressed=false,highNotice=0,camPitch=0,camYaw=0,free=false,playing=false,started=false,spd,bank,pitch,yaw,gamma,gas,gate,clock=0,notice=0,acc=0,last=0,previous=false,muted=false,audio,amp,engine,wind,view=0
function message(t,d=3){$('tip').textContent=t;notice=d}
function reset(){P.set(865,33.82,-3860);spd=0;bank=yaw=pitch=gamma=0;gas=0;gate=0;view=0;clock=0;camPitch=camYaw=0;rolling=true;underwater=false;tookOff=false;flaps=landing;highNotice=0
 message('Runway start  ·  Throttle up, build speed, then pull back to take off',9)}
reset()
let dayMode=0
function applyDayMode(){
 const modes=[
  {name:'Daylight',icon:'☀',dusk:0,sun:0xfffaf0,sunI:3.1,hemiI:1.05,fog:0xc5daf2,exp:1.12},
  {name:'Sunset',icon:'◐',dusk:.72,sun:0xffa25e,sunI:2.3,hemiI:.72,fog:0xf2b28c,exp:1.08},
  {name:'Night',icon:'☾',dusk:1,sun:0x9db8e8,sunI:.62,hemiI:.34,fog:0x1c2c4c,exp:1.02}
 ]
 const m=modes[dayMode]
 duskUniform.value=m.dusk
 sun.color.setHex(m.sun);sun.intensity=m.sunI;hemi.intensity=m.hemiI
 scene.fog.color.setHex(m.fog);r.toneMappingExposure=m.exp
 $('light').textContent=m.name;$('daynight').textContent=m.icon
 $('daynight').title=m.name+' — tap for '+(dayMode===0?'sunset':dayMode===1?'night':'daylight')
}
function cycleDayMode(){dayMode=(dayMode+1)%3;applyDayMode();message(['Daylight','Sunset','Night'][dayMode],1.8)}
$('light').onclick=cycleDayMode
$('daynight').onclick=cycleDayMode
$('mode').onclick=()=>{
 if(landing){landing=free=false}
 else if(free)landing=true
 else free=true
 $('mode').textContent=landing?'Landing':free?'Free flight':'Ring route'
 $('desc').textContent=landing?'Take off from the lakeside runway, fly a circuit and land back. Flaps start down; brake with B after touchdown.':free?'Take off from the runway. No timers or gates — explore the valley, climb above the clouds, or ditch in the clear lake.':'Take off from the runway and follow eight golden rings north through the valley.'
 reset()
}
function initSound(){
 if(!window.AudioContext||audio)return
 audio=new AudioContext();amp=audio.createGain();amp.gain.value=0;amp.connect(audio.destination)
 engine=audio.createOscillator();engine.type='triangle';engine.connect(amp);engine.start()
 const buf=audio.createBuffer(1,audio.sampleRate*3,audio.sampleRate),a=buf.getChannelData(0)
 for(let j=0;j<a.length;j++)a[j]=Math.random()*2-1
 wind=audio.createBiquadFilter();wind.frequency.value=480;wind.connect(amp)
 let src=audio.createBufferSource();src.buffer=buf;src.loop=true;src.connect(wind);src.start()
}
function chime(){
 if(!audio||muted)return
 for(let j=0;j<3;j++){let osc=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime+j*.15;osc.frequency.value=[523,659,784][j];osc.connect(gain);gain.connect(audio.destination);gain.gain.setValueAtTime(.045,t);gain.gain.exponentialRampToValueAtTime(.0001,t+1.6);osc.start(t);osc.stop(t+1.7)}
}
function run(on){
 if(document.activeElement instanceof HTMLElement)document.activeElement.blur()
 if(!on&&clean)toggleHud()
 $('clean').hidden=$('camera').hidden=!on
 playing=on;started=true;$('hud').hidden=$('pause').hidden=!on;$('menu').hidden=on;$('reset').hidden=false;$('fly').textContent='Resume  →'
 joy.x=joy.y=0;$('stick').style.margin='0';Object.keys(keys).forEach(k=>keys[k]=false)
 if(on){initSound();audio?.resume()}
 amp?.gain.setTargetAtTime(on&&!muted?.052:0,audio.currentTime,.15)
}
$('fly').onclick=()=>run(true);$('reset').onclick=()=>{reset();run(true)}
$('sound').onclick=()=>{muted=!muted;$('sound').textContent=muted?'×':'♪';amp?.gain.setTargetAtTime(playing&&!muted?.052:0,audio.currentTime,.1)}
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
$('hint').textContent=mobile?'Pull to climb · Push to dive · Right slider throttle · BOOST for speed · FLAP to land':'W climb · S dive   ·   A / D  Bank   ·   ↑ ↓  Throttle   ·   Shift  Boost   ·   G  Flaps   ·   B  Brake   ·   C  Camera   ·   F  Fullscreen'
$('touch').hidden=!mobile
$('boost').onpointerdown=e=>{e.preventDefault();touchBoost=true}
$('boost').onpointerup=$('boost').onpointercancel=$('boost').onpointerleave=()=>touchBoost=false
$('flap').onclick=()=>{flaps=!flaps;message(flaps?'Flaps down':'Flaps up',1.6)}
onkeydown=e=>{keys[e.code]=true;if(e.repeat)return
 if(e.code==='KeyF')fullscreen()
 if(['Space','KeyP','Enter'].includes(e.code)){e.preventDefault();run(!playing)}
 if(e.code==='KeyC')cycle();if(e.code==='KeyH'&&playing)toggleHud();if(e.code==='KeyG'&&playing){flaps=!flaps;message(flaps?'Flaps down':'Flaps up',1.6)}}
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
let clean=false,camPressed=false
function cycle(){view=(view+1)%3}
function toggleHud(){clean=!clean;for(let id of ['stats','route','bar'])$(id).hidden=clean}
$('camera').onclick=cycle
$('clean').onclick=()=>{toggleHud();if(clean)message('Double tap the sky to restore the controls',2.5)}
$('hud').ondblclick=e=>{if(e.target===$('hud'))toggleHud()}
let pad
const dead=x=>abs(x)>.1?x:0,button=i=>pad?.buttons[i]?.value||0
function step(dt){
 const shape=x=>Math.sign(x)*Math.pow(abs(x),.72)
 const roll=shape(clamp(joy.x+dead(pad?.axes[0]||0)+(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0),-1,1))
 const liftInput=shape(clamp(-joy.y+dead(pad?.axes[1]||0)+(keys.KeyW?1:0)-(keys.KeyS?1:0),-1,1))
 const boost=keys.ShiftLeft||keys.ShiftRight||button(5)>.4||touchBoost
 const brake=keys.KeyB||button(4)>.4
 const flapButton=button(2)>.4
 if(flapButton&&!flapPressed){flaps=!flaps;message(flaps?'Flaps down':'Flaps up',1.6)}
 flapPressed=flapButton
 gas=clamp(gas+dt*.55*((keys.ArrowUp?1:0)-(keys.ArrowDown?1:0)+button(7)-button(6)))
 clock+=dt
 if(underwater){
  yaw+=roll*dt*.55;bank+=(roll*.7-bank)*dt*2.2
  gamma+=((liftInput*.5+.14)-gamma)*dt*1.9
  spd=clamp(spd+dt*(gas*2.4-.085*spd),4,44)
  P.x+=dt*spd*sin(yaw)*cos(gamma);P.y+=dt*spd*sin(gamma);P.z-=dt*spd*cos(yaw)*cos(gamma)
  pitch+=(gamma-pitch)*dt*3
  const bed=height(P.x,P.z)
  if(P.y<bed+2.2){P.y=bed+2.2;gamma=max(gamma,0)}
  if(P.y>-.6){underwater=false;if(spd>34){gamma=.14;message('Out of the water',2.5)}else{rolling=true;P.y=1.82;gamma=0;message('Floating  ·  Throttle up and pull back to take off',6)}}
  return
 }
 if(rolling){
  const ground=height(P.x,P.z),onWater=ground<0
  yaw+=roll*dt*clamp(spd/26,0,1)*.6
  spd=clamp(spd+dt*(gas*5.4-(onWater?.055:.014)*spd-(brake?6.5:gas<.08?2.4:0)),0,85)
  P.x+=dt*spd*sin(yaw);P.z-=dt*spd*cos(yaw)
  P.y+=((onWater?0:max(ground,32))+1.82-P.y)*min(1,dt*9)
  bank+=(roll*.06-bank)*dt*4
  pitch+=((.07+max(0,liftInput)*.24)-pitch)*dt*3.2
  gamma=0
  if(spd>38&&liftInput>.30){rolling=false;tookOff=true;gamma=.15;P.y+=1.5;message('Airborne',2)}
  else if(!spd&&notice<1)message(tookOff?'Landed  ·  Throttle up and pull back to take off again':'Throttle up (slider / ↑), build speed, then pull back',60)
  return
 }
 bank+=(roll*1.25-bank)*dt*2.9
 const rho=1.225*exp(-P.y/8500),q=.5*rho*spd*spd*16/880
 let target=liftInput*(liftInput>0?.62:.58)
 if(landing&&liftInput>0)target=min(target,.44)
 target-=.34*clamp((33-spd)/11)
 const slope=flaps?6.5:5.4
 const alpha=clamp((9.81*cos(gamma)/max(.42,cos(bank))+(target-gamma)*spd*2.7)/q/slope-(flaps?.075:0),-.24,.45)
 const cl=slope*(min(alpha,.27)+(flaps?.075:0))*exp(-max(0,alpha-.27)*4.2)
 const lift=q*cl
 const drag=q*(.021+.042*cl*cl+(flaps?.030:0)+(brake?.055:0))
 let thrust=gas*(boost?8.8:5.7)*exp(-P.y/21000)
 if(P.y>10500)thrust*=exp(-(P.y-10500)/2600)
 spd=clamp(spd+dt*(thrust-drag-9.81*sin(gamma)),12,188)
 gamma=clamp(gamma+dt*(lift*cos(bank)-9.81*cos(gamma))/max(spd,18),-1.05,1.05)
 yaw+=dt*lift*sin(bank)/(max(spd,18)*cos(gamma))
 pitch+=(gamma+alpha-.02-pitch)*dt*5.5
 const prev=P.z,prevY=P.y
 P.x+=dt*spd*sin(yaw)*cos(gamma);P.y+=dt*spd*sin(gamma);P.z-=dt*spd*cos(yaw)*cos(gamma)
 if(prevY<2700&&P.y>=2700&&clock-highNotice>25){highNotice=clock;message('Above the clouds  ·  the ground is hidden below',4)}
 const ground=height(P.x,P.z)
 const over=abs(P.x-865)<34&&abs(P.z+3350)<680
 const floorY=(over?32:ground)+1.82
 if(P.y<=floorY){
  const descent=spd*sin(gamma)
  const ahead=height(P.x+sin(yaw)*60,P.z-cos(yaw)*60)
  if(!over&&ground<2){
   if(descent>-17&&spd<96){P.y=1.82;rolling=true;gamma=0;chime();message('Water landing  ·  Throttle up and pull back to take off, or dive under',7)}
   else{underwater=true;spd*=.55;gamma*=.4;message('Underwater  ·  Pull back to swim up, watch the fish',6)}
   return
  }
  if(descent>-14&&spd<90&&abs(bank)<.62&&(over||abs(ahead-ground)<48)){
   P.y=floorY;rolling=true;gamma=0;chime()
   message(over?'Touchdown  ·  B to brake, pull back to lift off again':'Field landing  ·  B to brake, pull back to lift off again',7)
   return
  }
  if(descent>-23&&spd<106){
   P.y=floorY+2.5;gamma=abs(gamma)*.38+.04;spd*=.86;bank*=.6
   message('Hard landing  ·  Bounced — flare gentler next time',4);return
  }
  reset();message('Too hard  ·  Level the wings, slow down and flare gently');return
 }
 let g=!free&&gates[gate]
 if(g&&(prev-g.z)*(P.z-g.z)<=0&&P.distanceTo(g)<92){gate++;chime();message(gate===8?'Passage complete  ·  Enjoy free flight':'Ring '+gate+' / 8   ·   Clear')}
}
const forward=new V(),right=new V()
function draw(t){
 const dt=min(.1,(t-last)/1000);last=t
 pad=Array.from(navigator.getGamepads?.()||[]).find(Boolean)
 let press=button(9)||button(0)
 if(press&&!previous)run(!playing)
 if(button(3)&&!camPressed)cycle();camPressed=button(3)
 previous=press
 if(playing){
 acc+=dt;while(acc>=1/100){step(.01);acc-=.01}
 if(audio){engine.frequency.setTargetAtTime(42+gas*42,audio.currentTime,.18);wind.frequency.value=spd*11}
 notice-=dt;$('tip').hidden=notice<=0
 $('lever').style.marginTop=(.5-gas)*98+'px'
 $('stats').innerHTML=Math.round(spd*3.6)+' <span>KM/H</span>　'+Math.round(P.y)+' <span>M</span>　'+Math.round(gas*100)+'<span>%</span>'+(flaps?'　<span>FLAP</span>':'')+((keys.ShiftLeft||keys.ShiftRight||touchBoost)?'　<span>BOOST</span>':'')
 const g=!free&&gates[gate]
 if(g){const a=Math.atan2(g.x-P.x,P.z-g.z)-yaw,b=Math.atan2(sin(a),cos(a));$('route').textContent=(abs(b)<.06?'◇':b>0?'▶':'◀')+'　'+(gate+1)+' / 8　'+(P.distanceTo(g)/1000).toFixed(2)+' km　'+(g.y>P.y?'↑':'↓')+Math.round(abs(g.y-P.y))+' m'}
 else $('route').textContent=landing?(rolling?'Runway  ·  Braking':Math.round(P.y-height(P.x,P.z))+' m above ground  ·  '+Math.round(spd*sin(gamma))+' m/s'):'Free flight'
 }
 const wantFov=baseFov+(playing?clamp((spd-72)/7,0,15):0)
 if(abs(cam.fov-wantFov)>.05){cam.fov+=(wantFov-cam.fov)*min(1,dt*2.2);cam.updateProjectionMatrix()}
 craft.rotation.set(pitch,-yaw,-bank,'YXZ');prop.rotation.z+=playing?dt*(21+gas*17):0
 controls[0].rotation.x=bank*.3;controls[1].rotation.x=-bank*.3;beacon.visible=clock%1.4<.16
 camYaw+=(yaw-camYaw)*(1-exp(-dt*5.2))
 camPitch+=(pitch-camPitch)*(1-exp(-dt*4.7))
 const heading=view===2?yaw:camYaw,tilt=view===2?pitch:camPitch
 forward.set(sin(heading),0,-cos(heading));right.set(cos(heading),0,sin(heading))
 const preview=!started,d=preview?16:((cam.aspect<1?17/cam.aspect**.45:11.8)*(view===1?1.7:1))
 cam.position.copy(P).addScaledVector(forward,-d*cos(tilt*.73)).addScaledVector(right,preview?-10:0)
 cam.position.y+=3.6-d*sin(tilt*.73)+.08*sin(clock*1.6)
 const target=P.clone().addScaledVector(forward,preview?8:12).addScaledVector(right,preview?-6:0)
 target.y+=2.4+12*sin(tilt*.73)
 if(preview&&!landing&&cam.aspect<1){cam.position.copy(P).addScaledVector(forward,-38).addScaledVector(right,-12);cam.position.y+=10;target.copy(P);target.y-=2}
 craft.visible=view!==2
 if(view===2){cam.position.copy(P);target.copy(P).addScaledVector(forward,12);target.y+=12*sin(pitch)}
 cam.position.y=max(cam.position.y,height(cam.position.x,cam.position.z)+1);cam.lookAt(target);cam.rotateZ(-bank*(view===2?1:.17))
 sky.position.copy(cam.position);sun.position.copy(P).add(duskUniform.value?new V(-110,55,-430):new V(-360,250,-155));sun.target.position.copy(P)
 ring.visible=!free&&!clean&&!!gates[gate]&&!preview;if(ring.visible)ring.position.copy(gates[gate])
 for(let {t,i,j} of tiles){
 t.position.set((Math.round(P.x/L)+i)*L,0,(Math.round(P.z/L)+j)*L)
 const near=Math.max(abs(P.x-t.position.x),abs(P.z-t.position.z))<L*.52
 t.geometry=near?land:farLand
 }
 surface.position.set(P.x,0,P.z)
 timeUniform.value=clock
 for(let {obj,x,y,z,size} of clouds){
 let dx=x+clock*(6+y*.002)-P.x,dz=z+clock*1.9-P.z
 dx-=Math.round(dx/L)*L;dz-=Math.round(dz/L)*L
 let len=Math.hypot(dx,dz),limit=quality===1?8000:15000
 obj.visible=len<limit
 if(!obj.visible)continue
 obj.position.set(P.x+dx,y+sin(clock*.041+x)*12,P.z+dz)
 let u=obj.material.uniforms
 u.fade.value=clamp((limit-len)/2600)*exp(-len*.000052)
 u.steps.value=Math.round((quality===1?20:quality===2?56:mobile?26:36)*clamp(size/max(len,1)*1.7,.38,1))
 }
 deck.position.x=Math.round(P.x/512)*512;deck.position.z=Math.round(P.z/512)*512
 deckMat.uniforms.fade.value=clamp(abs(cam.position.y-2480)/620,.12,1)
 settlements.position.set(Math.round(P.x/L)*L,0,Math.round(P.z/L)*L)
 for(let i=0;i<rotors.length;i++)rotors[i].rotation.z+=dt*(.75+i*.07)
 const groundY=height(P.x,P.z),agl=P.y-groundY
 planeShadow.position.set(P.x+agl*.55,groundY+1.6,P.z+agl*.22)
 const shadowScale=7+agl*.035
 planeShadow.scale.set(shadowScale*1.7,1,shadowScale)
 planeShadow.rotation.y=-yaw
 planeShadow.material.opacity=agl<220?0:clamp(.34-(agl-220)/2600,0,.34)
 planeShadow.visible=planeShadow.material.opacity>.02
 if(P.y<0){scene.fog.density=.011;scene.fog.color.setHex(0x0b4a63)}
 else{scene.fog.density=.000055;scene.fog.color.setHex([0xc5daf2,0xf2b28c,0x1c2c4c][dayMode])}
 swimFish(clock)
 grow(P.x,P.z);r.render(scene,cam)
 if(playing&&!quality&&dt>.034&&clock>2&&scale>.42&&t-lastChange>2600){lastChange=t;scale*=.78;resize()}
 requestAnimationFrame(draw)
}
let lastChange=0
$('fly').disabled=false;$('fly').textContent='Start flight　→'
requestAnimationFrame(draw)
