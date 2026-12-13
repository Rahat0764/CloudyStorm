import * as T from 'three'
const $=id=>document.getElementById(id),V=T.Vector3,{sin,cos,PI,abs,max,min,sqrt,exp,floor}=Math,clamp=(x,a=0,b=1)=>max(a,min(b,x)),tau=2*PI
let seed=48576
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const mobile=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0
const r=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'}),scene=new T.Scene(),cam=new T.PerspectiveCamera(60,1,.25,37000)
document.body.prepend(r.domElement)
let virtualFull=false,rotated=false
let quality=0,scale=1
function resize(){
 rotated=mobile&&!!(document.fullscreenElement||virtualFull)&&innerHeight>innerWidth
 document.body.classList.toggle('turn',rotated)
 const a=rotated?innerHeight/innerWidth:innerWidth/innerHeight
 cam.aspect=a;cam.fov=a<1?72:56;cam.updateProjectionMatrix()
 r.setPixelRatio(min(devicePixelRatio*1.25,sqrt(([mobile?780000:1850000,420000,3100000][quality])*scale/(innerWidth*innerHeight))))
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
 float h=max(0.,d.y);
 vec3 c=mix(vec3(.83,.9,.97),vec3(.19,.455,.72),1.-exp(-7.*h));
 c=mix(c,vec3(.025,.115,.32),smoothstep(.1,.9,h));
 c=mix(c,mix(vec3(1.,.655,.402),vec3(.164,.175,.391),smoothstep(.0,.53,h)),dusk);
 vec2 q=d.xz/max(.025,h)+vec2(seconds*.003,seconds*.0008);
 c+=vec3(.75,.84,.98)*smoothstep(.56,.84,fb(q*vec2(5.,18.)))*.28*smoothstep(0.,.09,h);
 vec3 sun=normalize(mix(vec3(-.83,.55,-.35),vec3(-.23,.16,-1.),dusk));
 float s=max(0.,dot(sun,d));c+=vec3(1.,.85,.58)*(.28*pow(s,7.)+.58*pow(s,90.)+2.*pow(s,1800.));
 vec3 moon=normalize(vec3(.134+.1*sin(seconds*.00013),.274,-1.));
 float m=distance(d,moon)/.052;
 c+=vec3(.22,.23,.24)*exp(-m*1.6);c+=dusk*vec3(.8,.46,.14)*smoothstep(.9988,.9991,s);
 if(m<1.){
 vec2 uv=(d.xy-moon.xy)*19.;
 float a=fb(uv*5.+12.)*.6+fb(uv*17.)*.26+fb(uv*58.)*.14;
 vec3 lunar=vec3(1.,.955,.86)*(.98-.27*smoothstep(.46,.66,a)+.14*(a-.4)-.12*m*m);
 c=mix(c,lunar,1.-smoothstep(.976,1.,m));}
 gl_FragColor=vec4(c,1.);
}`)
skyMat.side=T.BackSide;skyMat.depthWrite=false
const sky=new T.Mesh(new T.SphereGeometry(31000,40,24),skyMat);sky.renderOrder=-10;scene.add(sky)
const L=16384
function lake(x,z){
 return Math.hypot((x+200)/870,(z+3350)/1030)
}
function height(x,z){
 x-=L*Math.round(x/L);z-=L*Math.round(z/L)
 let u=x/L,v=z/L,river=abs(sin(PI*(u-.036*sin(v*tau*3)-.009*sin(v*tau*9))))
 let f=0
 for(let k=8;k<=512;k*=2)f+=(1-abs(n(u*k+23,v*k+19)*2-1))*Math.pow(8/k,.87)
 const hills=clamp((river-.112)*2.8)
 const ridge=130+2100*hills**1.7
 const base=31+ridge*f*.65-192*exp(-river*river*625)
 const basin=lake(x,z)+.11*(n(x/380,z/440)-.5)
 let h=min(base,(basin-.99)*480+max(0,basin-1.35)**2*3000)
 const pad=clamp(max((abs(x-865)-130)/195,(abs(z+3350)-780)/220))
 const valley=clamp(max((abs(x-865)-205)/610,(abs(z+2970)-1960)/800))
 h=min(h,55+max(0,z+2160)*.045+valley*valley*3200)
 return 32+(h-32)*pad*pad*(3-2*pad)
}
const terrain=shader(`
void main(){
 vec2 q=p.xz;
 float dist=distance(cameraPosition,p);
 vec3 norm=normalize(terrainNormal);
 float rough=fb(q*.032),fine=fb(q*.23),g=fb(q*.002);
 vec2 field=mat2(.91,.42,-.42,.91)*q/vec2(190.,110.)+g*.72;
 float plot=noise2(floor(field)*3.);
 vec3 grass=mix(vec3(.215,.32,.155),vec3(.72,.63,.32),plot);
 grass*=.84+.16*smoothstep(.0,.045,min(fract(field.x),fract(field.y)));
 grass=mix(grass,vec3(.085,.215,.15)*(.6+fine),smoothstep(.41,.61,g+p.y*.00034));
 vec3 rock=mix(vec3(.23,.245,.265),vec3(.65,.594,.51),rough);
 vec3 c=mix(grass,rock,smoothstep(.16,.34,1.-norm.y+rough*.22+p.y*.00006));
 c=mix(c,vec3(.945,.966,1.),smoothstep(1460.,1700.,p.y+rough*320.-(1.-norm.y)*800.));
 c*=.72+.34*fine+.22*rough;
 c=mix(vec3(.71,.64,.45),c,smoothstep(1.,14.,p.y));
 float light=max(dot(norm,normalize(vec3(-.83,.55,-.35))),0.);
 float shade=smoothstep(.32,.56,fb((q-vec2(seconds*8.,seconds*2.))*.0011+13.));
 c*=vec3(.45,.56,.73)+vec3(1.,.9,.73)*light*shade;
 c=mix(c,c*vec3(1.18,.73,.67),dusk);c=mix(c,mix(vec3(.69,.81,.94),vec3(.96,.56,.49),dusk),1.-exp(-dist*.000125));
 gl_FragColor=vec4(c,1.);}`)
terrain.vertexShader='varying vec3 terrainNormal; '+terrain.vertexShader.replace('p=(modelMatrix','terrainNormal=normal;p=(modelMatrix')
terrain.fragmentShader='varying vec3 terrainNormal; '+terrain.fragmentShader
const water=shader(`
void main(){
 vec2 uv=p.xz;
 vec3 v=normalize(cameraPosition-p);
 float dist=distance(cameraPosition,p);
 float rip=fb(uv*vec2(.04,.12)+vec2(seconds*.48,seconds*.19));
 float twinkle=fb(uv*vec2(.07,.35)-vec2(0.,seconds*.78));
 vec3 normal=normalize(vec3((rip-.5)*.24,1.,(twinkle-.5)*.35));
 float shine=pow(max(dot(reflect(-v,normal),normalize(vec3(-.23,.42,-1.))),0.),55.);
 vec3 c=mix(vec3(.035,.305,.39),vec3(.2,.66,.71),.16+.5*rip);
 c=mix(c,vec3(.5,.73,.87),pow(1.-max(dot(normal,v),0.),3.));
 c=mix(c,vec3(.27,.24,.38)+vec3(.48,.19,.08)*rip,dusk);
 c+=vec3(1.,.84,.58)*shine*.88+.065*twinkle;
 gl_FragColor=vec4(mix(c,mix(vec3(.72,.84,.95),vec3(.98,.63,.55),dusk),1.-exp(-dist*.000116)),1.);
}`)
const surface=new T.Mesh(new T.PlaneGeometry(37000,37000),water)
surface.rotation.x=-PI/2;scene.add(surface)
const land=new T.PlaneGeometry(L,L,448,448);land.rotateX(-PI/2)
const pos=land.attributes.position
for(let i=0;i<pos.count;i++)pos.setY(i,height(pos.getX(i),pos.getZ(i)))
land.computeVertexNormals()
const farLand=new T.PlaneGeometry(L,L,96,96);farLand.rotateX(-PI/2)
const farPos=farLand.attributes.position
for(let i=0;i<farPos.count;i++)farPos.setY(i,height(farPos.getX(i),farPos.getZ(i)))
farLand.computeVertexNormals()
const tiles=[]
for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){const t=new T.Mesh(land,terrain);tiles.push({t,i,j});scene.add(t)}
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
scene.fog=new T.FogExp2(0xc5daf2,.000126)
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
 vec3 cold=mix(vec3(.22,.345,.499),vec3(.24,.18,.36),dusk);
 vec3 warm=mix(vec3(1.,.965,.89),vec3(1.,.61,.32),dusk);
 for(int i=0;i<64;i++){
 if(float(i)>=steps||acc.a>.99)break;
 vec2 uv=(p.xy+p.z*vec2(.4,.83))*.045+seconds*vec2(.00019,-.00013);
 float distortion=warp(uv)*.036+warp(uv*3.71)*.014;
 vec2 sampleV=texture(vapor,p+vec3(distortion,distortion*.8,-distortion)*smoothstep(0.,.1,min(p.x,1.-p.x))).rg;
 float alpha=1.-exp(-sampleV.x*stride*54.);
 vec3 lit=cold*(.71+.52*p.y)+warm*(sampleV.y*.67+.06*p.y);
 acc+=vec4(lit,1.)*alpha*(1.-acc.a);
 p+=dir*stride;
 }
 if(acc.a<.004)discard;
 vec3 haze=mix(vec3(.77,.86,.95),vec3(.96,.61,.54),dusk);
 gl_FragColor=vec4(mix(haze,acc.rgb/acc.a,fade),acc.a*min(1.,fade*4.));
}`
function cloud(x,y,z,size,k){
 const mat=new T.ShaderMaterial({side:T.BackSide,transparent:true,depthWrite:false,
 uniforms:{vapor:{value:weather[k%4]},grain:{value:texture},seconds:timeUniform,dusk:duskUniform,fade:{value:1},steps:{value:32}},
 vertexShader:`varying vec3 localPos,eye;void main(){localPos=position;eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:vaporCode})
 const obj=new T.Mesh(cube,mat);obj.scale.set(size,size*(k%4?1:.62),size*.86);scene.add(obj);clouds.push({obj,x,y,z,size})
}
for(let i=0;i<136;i++){
 let x=(rand()-.5)*L,z=(rand()-.5)*L
 if(abs(x)<1450&&abs(z)<5400)continue
 cloud(x,870+rand()*660,z,880+rand()*1490,i)
}
cloud(-1170,1450,-2340,1950,2);cloud(1110,1260,-1930,1580,1)
cloud(-490,920,-950,790,0);cloud(520,920,-775,660,3)
cloud(-255,1110,-1480,430,0);cloud(680,1490,-3200,900,3)
cloud(-780,1340,-3750,1340,1);cloud(510,1480,-4720,1760,2)
// Stream small groves around the aircraft, reusing GPU buffers.
function pine(){
 const vertices=[]
 for(let i=0;i<3;i++){
 const radius=1-i*.205,base=-.39+i*.215
 for(let j=0;j<6;j++){
 const a=j*PI/3+i,b=a+PI/3
 vertices.push(0,base+.46,0,radius*cos(b),base,radius*sin(b),radius*cos(a),base,radius*sin(a))
 }}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.computeVertexNormals();return g
}
const pineGeo=pine(),pinePaint=paintForest()
function paintForest(){return new T.MeshLambertMaterial({color:0xffffff,flatShading:true})}
let forest=[],treeSeed=seed
for(let j=0;j<25;j++){
 const obj=new T.InstancedMesh(pineGeo,pinePaint,1400)
 scene.add(obj);forest.push({obj})
}
const tree=new T.Object3D(),leaf=new T.Color()
function grow(x,z){
 let cx=floor(x/850),cz=floor(z/850)
 if(cx===grow.cx&&cz===grow.cz)return
 grow.cx=cx;grow.cz=cz
 for(let a=cx-2;a<=cx+2;a++)for(let b=cz-2;b<=cz+2;b++){
 let slot=forest[((a%5+5)%5)*5+(b%5+5)%5]
 if(slot.a===a&&slot.b===b)continue
 slot.a=a;slot.b=b;let o=slot.obj,count=0
 seed=(a*7039+b*11023+131)>>>0
 for(let j=0;j<28;j++){
 let X=(a+rand())*850,Z=(b+rand())*850,h=height(X,Z)
 if(h<71||h>1340)continue
 for(let k=0;k<50;k++){
 let tx=X+(rand()+rand()-1)*120,tz=Z+(rand()+rand()-1)*120,ty=height(tx,tz),size=10+rand()*18
 if((abs(tx-865)<87&&abs(tz+2910)<1700)||ty<55||ty>1450)continue
 tree.position.set(tx,ty+size*.24,tz);tree.scale.set(size*.25,size*1.26,size*.25);tree.rotation.y=rand()*tau;tree.updateMatrix()
 o.setMatrixAt(count,tree.matrix);o.setColorAt(count++,leaf.setHex(0x193e31).multiplyScalar(.5+rand()*.76))
 }}
 o.count=count;o.instanceMatrix.needsUpdate=true;if(o.instanceColor)o.instanceColor.needsUpdate=true;o.computeBoundingSphere()
 }
 seed=treeSeed
}
const sun=new T.DirectionalLight(0xffe6c7,3.2);scene.add(sun,sun.target,new T.HemisphereLight(0xe2f1ff,0x788090,1.85))
r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;sun.castShadow=true;sun.shadow.mapSize.set(1024,1024)
Object.assign(sun.shadow.camera,{left:-7,right:7,bottom:-7,top:7,near:1,far:55});sun.shadow.normalBias=.012;sun.shadow.bias=-.00025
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
// Sequential flying gates with an optional free-flight route
const gates=[[0,1240,-930],[240,1360,-2040],[30,1420,-3290],[-530,1340,-4400],[-430,1200,-5390],[120,1120,-6200],[470,1240,-7240],[180,1360,-8530]].map(a=>new V(...a))
const ring=new T.Group();scene.add(ring)
for(const [size,opacity] of [[1.4,.97],[4,.27],[9,.1]])piece(new T.TorusGeometry(84,size,8,96),new T.MeshBasicMaterial({color:0xffdd80,transparent:true,opacity,depthWrite:false,fog:false}),0,0,0,ring)
const keys={},joy={x:0,y:0},P=craft.position
let landing=false,rolling=false,camPitch=0,camYaw=0,free=false,playing=false,started=false,spd,bank,pitch,yaw,gamma,gas,gate,clock=0,notice=0,acc=0,last=0,previous=false,muted=false,audio,amp,engine,wind,view=0
function message(t,d=3){$('tip').textContent=t;notice=d}
function reset(){P.set(0,1240,0);spd=59;bank=yaw=pitch=gamma=0;gas=.56;gate=0;view=0;clock=0;notice=0;camPitch=camYaw=0;rolling=false
 if(landing){P.set(865,186,-1250);spd=44;gas=.14}}
reset()
$('light').onclick=()=>{
 const night=duskUniform.value=1-duskUniform.value
 $('light').textContent=night?'Sunset':'Daylight'
 sun.color.setHex(night?0xffac71:0xffe6c7)
 scene.fog.color.setHex(night?0xf4ac91:0xc5daf2)
}
$('mode').onclick=()=>{
 if(landing){landing=free=false}
 else if(free)landing=true
 else free=true
 $('mode').textContent=landing?'Landing':free?'Free flight':'Ring route'
 $('desc').textContent=landing?'Approach the lakeside runway. Ease back the throttle and touch down below 180 km/h.':free?'No timers or gates. Explore the valley at your own pace.':'Follow eight golden rings through the valley. Cross a missed ring from either direction.'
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
$('hint').textContent=mobile?'Push to dive · Pull to climb · Right slider for throttle · ⛶ Fullscreen':'W / S  Pitch   ·   A / D  Bank   ·   ↑ ↓  Throttle   ·   C  Camera  ·  H  Hide HUD   ·   F  Fullscreen   ·   P  Pause  ·  Gamepad supported'
$('touch').hidden=!mobile
onkeydown=e=>{keys[e.code]=true;if(e.repeat)return
 if(e.code==='KeyF')fullscreen()
 if(['Space','KeyP','Enter'].includes(e.code)){e.preventDefault();run(!playing)}
 if(e.code==='KeyC')cycle();if(e.code==='KeyH'&&playing)toggleHud()}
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
 if(rolling){
  clock+=dt;spd=max(0,spd-3.9*dt);P.z-=spd*dt;pitch+=(.125-pitch)*dt*1.4
  if(!spd&&notice<1)message('Landed safely  ·  Pause to restart',60)
  return
 }
 const roll=clamp(joy.x+dead(pad?.axes[0]||0)+(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0),-1,1)
 const liftInput=clamp(-joy.y+dead(pad?.axes[1]||0)+(keys.KeyW?1:0)-(keys.KeyS?1:0),-1,1)
 gas=clamp(gas+dt*.39*((keys.ArrowUp?1:0)-(keys.ArrowDown?1:0)+button(7)-button(6)))
 bank+=(roll*1.14-bank)*dt*2.15
 const rho=1.225*exp(-P.y/8500),q=.5*rho*spd*spd*16/880
 const target=liftInput*(landing ? .125 : .52)-.36*clamp((31-spd)/11)
 const alpha=clamp((9.81*cos(gamma)/max(.45,cos(bank))+(target-gamma)*spd*1.45)/q/5.3,-.19,.38)
 const cl=5.3*min(alpha,.26)*exp(-max(0,alpha-.26)*5),lift=q*cl,drag=q*(.029+.057*cl*cl)
 spd=clamp(spd+dt*(gas*3.05*exp(-P.y/12500)-drag-9.81*sin(gamma)),14,115)
 gamma=clamp(gamma+dt*(lift*cos(bank)-9.81*cos(gamma))/spd,-1,1)
 yaw+=dt*lift*sin(bank)/(spd*cos(gamma));pitch+=(gamma+alpha-.032-pitch)*dt*4
 const prev=P.z
 P.x+=dt*spd*sin(yaw)*cos(gamma);P.y+=dt*spd*sin(gamma);P.z-=dt*spd*cos(yaw)*cos(gamma)
 clock+=dt
 const over=abs(P.x-865)<28&&abs(P.z+3350)<658
 if(over&&P.y<33.82&&abs(bank)<.23&&cos(yaw)>.965&&spd<50&&spd*sin(gamma)>-5&&P.z+4010>spd*spd/7.8){
 P.y=33.82;rolling=true;gas=bank=yaw=gamma=0;chime();message('Touchdown  ·  Braking',12);return
 }
 if(P.y<max(0,height(P.x,P.z))+(over?1.81:4)||P.y>4600){reset();message(landing?'Try again  ·  Level wings, gentle descent':'Back above the valley');return}
 let g=!free&&gates[gate]
 if(g&&(prev-g.z)*(P.z-g.z)<=0&&P.distanceTo(g)<84){gate++;chime();message(gate===8?'Passage complete  ·  Enjoy free flight':'Ring '+gate+' / 8   ·   Clear')}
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
 $('stats').innerHTML=Math.round(spd*3.6)+' <span>KM/H</span>　'+Math.round(P.y)+' <span>M</span>　'+Math.round(gas*100)+'<span>%</span>'
 const g=!free&&gates[gate]
 if(g){const a=Math.atan2(g.x-P.x,P.z-g.z)-yaw,b=Math.atan2(sin(a),cos(a));$('route').textContent=(abs(b)<.06?'◇':b>0?'▶':'◀')+'　'+(gate+1)+' / 8　'+(P.distanceTo(g)/1000).toFixed(2)+' km　'+(g.y>P.y?'↑':'↓')+Math.round(abs(g.y-P.y))+' m'}
 else $('route').textContent=landing?(rolling?'Runway  ·  Braking':Math.round(P.y-34)+' m AGL at strip  ·  '+Math.round(spd*sin(gamma))+' m/s'):'Free flight'
 }
 craft.rotation.set(pitch,-yaw,-bank,'YXZ');prop.rotation.z+=playing?dt*(21+gas*17):0
 controls[0].rotation.x=bank*.3;controls[1].rotation.x=-bank*.3;beacon.visible=clock%1.4<.16
 camYaw+=(yaw-camYaw)*(1-exp(-dt*5.2))
 camPitch+=(pitch-camPitch)*(1-exp(-dt*4.7))
 const heading=view===2?yaw:camYaw,tilt=view===2?pitch:camPitch
 forward.set(sin(heading),0,-cos(heading));right.set(cos(heading),0,sin(heading))
 const preview=!started,d=preview?19:((cam.aspect<1?26/cam.aspect**.45:18.8)*(view===1?1.6:1))
 cam.position.copy(P).addScaledVector(forward,-d*cos(tilt*.73)).addScaledVector(right,preview?-10:0)
 cam.position.y+=5.2-d*sin(tilt*.73)+.08*sin(clock*1.6)
 const target=P.clone().addScaledVector(forward,preview?8:12).addScaledVector(right,preview?-6:0)
 target.y+=3.35+12*sin(tilt*.73)
 if(preview&&!landing&&cam.aspect<1){cam.position.copy(P).addScaledVector(forward,-38).addScaledVector(right,-12);cam.position.y+=10;target.copy(P);target.y-=2}
 craft.visible=view!==2
 if(view===2){cam.position.copy(P);target.copy(P).addScaledVector(forward,12);target.y+=12*sin(pitch)}
 cam.position.y=max(cam.position.y,height(cam.position.x,cam.position.z)+1);cam.lookAt(target);cam.rotateZ(-bank*(view===2?1:.17))
 sky.position.copy(cam.position);sun.position.copy(P).add(duskUniform.value?new V(-5,5,-21):new V(-18,12,-8));sun.target.position.copy(P)
 ring.visible=!free&&!clean&&!!gates[gate]&&!preview;if(ring.visible)ring.position.copy(gates[gate])
 for(let {t,i,j} of tiles){
 t.position.set((Math.round(P.x/L)+i)*L,0,(Math.round(P.z/L)+j)*L)
 const near=Math.max(abs(P.x-t.position.x),abs(P.z-t.position.z))<L*.74
 t.geometry=near?land:farLand
 }
 surface.position.set(P.x,0,P.z)
 timeUniform.value=clock
 for(let {obj,x,y,z,size} of clouds){
 let dx=x+clock*(6+y*.002)-P.x,dz=z+clock*1.9-P.z
 dx-=Math.round(dx/L)*L;dz-=Math.round(dz/L)*L
 let len=Math.hypot(dx,dz),limit=quality===1?5100:8100
 obj.visible=len<limit
 if(!obj.visible)continue
 obj.position.set(P.x+dx,y+sin(clock*.041+x)*12,P.z+dz)
 let u=obj.material.uniforms
 u.fade.value=clamp((limit-len)/1300)*exp(-len*.000123)
 u.steps.value=Math.round((quality===1?22:quality===2?60:mobile?30:44)*clamp(size/max(len,1)*1.7,.38,1))
 }
 grow(P.x,P.z);r.render(scene,cam)
 if(playing&&!quality&&dt>.039&&clock>2&&scale>.42&&t-lastChange>3500){lastChange=t;scale*=.78;resize()}
 requestAnimationFrame(draw)
}
let lastChange=0
$('fly').disabled=false;$('fly').textContent='Start flight　→'
requestAnimationFrame(draw)
