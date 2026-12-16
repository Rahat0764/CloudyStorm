// Procedural alpine flora, wildlife & underwater life:
// - Realistic multi-crown broadleaf trees, tiered spruce conifers, Lombardy poplars & forked trunks
// - High-detail masonry windmills with wrap-around timber gallery balcony, tailpole & lattice sails
// - 10 sculpted 32-gore hot air balloons with suspension cables, rimmed wicker baskets & burners
// - 84 3D articulated birds (sculpted body/tail/beak + flapping/gliding wings in V-formations & thermals)
// - 320 sculpted 3D fish (fusiform body, dorsal/pectoral fins & forked tail with GPU S-wave swimming!)
// - Lush underwater river & lake scenery (multi-blade swaying kelp, boulders, reef outcrops & lily pads).
import * as T from 'three'
import {mergeGeometries,mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {skyUniforms} from './daycycle.js'
import {batchStaticMeshes} from './batch.js'
const {sin,cos,PI,abs,max,min,floor,sqrt,pow,atan2,hypot}=Math,tau=PI*2
const clamp=(x,a=0,b=1)=>max(a,min(b,x))

export const surfaceWeatherUniform={value:new T.Vector2(0,0)}

function indexGeo(g){
 const clean=g.index?g.toNonIndexed():g
 if(!clean.attributes.normal)clean.computeVertexNormals()
 // Strip UVs before mergeVertices when unused so heterogeneous primitives merge cleanly
 const idx=mergeVertices(clean,1e-3)
 idx.computeBoundingSphere()
 return idx
}

function fbm3(x,y,z,seed=0){
 const a=sin(x*2.1+y*1.7+z*2.3+seed)*cos(y*1.9-z*1.6+seed*.7)
 const b=sin(x*4.7-y*3.9+z*4.3+seed*1.3)*.5
 const c=cos(x*9.1+y*8.3-z*7.7+seed*2.1)*.25
 return (a+b+c)/1.75
}

function leafClump(cx,cy,cz,rx,ry,rz,detail,seed,crownRadius,hueShift=0){
 const g=new T.IcosahedronGeometry(1,detail)
 g.deleteAttribute('uv')
 const p=g.attributes.position,n=g.attributes.normal
 const cols=[],lo=new T.Color(.28,.42,.48),mid=new T.Color(.72,.87,.66),hi=new T.Color(1.48,1.39,.85),col=new T.Color()
 for(let i=0;i<p.count;i++){
  const ux=p.getX(i),uy=p.getY(i),uz=p.getZ(i)
  const noise=fbm3(ux*1.45+cx,uy*1.45+cy,uz*1.45+cz,seed)
  const billow=1+.23*noise+.08*max(0,uy)
  const sy=uy<0?ry*.76:ry*1.05
  const vx=cx+ux*rx*billow,vy=cy+uy*sy*billow,vz=cz+uz*rz*billow
  p.setXYZ(i,vx,vy,vz)
  const domeLen=sqrt(vx*vx+vy*vy+vz*vz)||1
  let nx=ux*.38+(vx/domeLen)*.62,ny=uy*.44+(vy/domeLen)*.56+.12,nz=uz*.38+(vz/domeLen)*.62
  const nl=sqrt(nx*nx+ny*ny+nz*nz)||1
  n.setXYZ(i,nx/nl,ny/nl,nz/nl)
  const shell=clamp(sqrt(vx*vx+vz*vz)/max(crownRadius,.01),0,1.15)
  const height01=clamp((vy+crownRadius*.85)/(crownRadius*1.85),0,1)
  const localTop=clamp(uy*.5+.55,0,1)
  const light=clamp(height01*.50+shell*.26+localTop*.30+.05*noise,0,1)
  if(light<.48)col.copy(lo).lerp(mid,light/.48)
  else col.copy(mid).lerp(hi,(light-.48)/.52)
  col.r*=1+hueShift*.14;col.g*=1-abs(hueShift)*.04;col.b*=1-hueShift*.10
  cols.push(col.r,col.g,col.b)
 }
 g.setAttribute('color',new T.Float32BufferAttribute(cols,3))
 return indexGeo(g)
}

export function canopy(){
 const specs=[
  [.72,-.28,.16, .54,.38,.50, 1.1,-.4],
  [-.68,-.24,.24, .52,.37,.48, 2.3,.3],
  [.14,-.26,-.70, .50,.36,.52, 3.7,.1],
  [-.18,-.30,.66, .48,.35,.48, 4.9,-.2],
  [.56,-.16,-.48, .44,.34,.44, 6.1,.5],
  [-.54,-.18,-.44, .46,.34,.45, 7.4,-.3],
  [.44,.14,.38, .52,.42,.48, 8.8,.2],
  [-.46,.18,-.12, .54,.44,.50, 10.1,-.1],
  [.10,.16,.52, .46,.40,.46, 11.5,.4],
  [.32,.22,-.42, .48,.40,.46, 12.9,-.4],
  [-.26,.12,.44, .44,.38,.44, 14.2,.1],
  [0,.04,0, .58,.44,.58, 15.6,0],
  [-.10,.56,.06, .56,.44,.54, 17.0,.3],
  [.30,.48,.14, .44,.36,.42, 18.4,.6],
  [-.32,.44,-.22, .42,.36,.42, 19.8,-.2],
  [.04,.74,-.08, .40,.32,.38, 21.1,.5],
 ]
 return indexGeo(mergeGeometries(specs.map(([x,y,z,rx,ry,rz,s,h])=>leafClump(x,y,z,rx,ry,rz,1,s,1.08,h))))
}

export function canopyFar(){
 const specs=[
  [.64,-.24,.16, .58,.40,.54, 1.1,-.3],
  [-.62,-.22,.22, .56,.39,.52, 2.3,.2],
  [.08,-.24,-.64, .54,.38,.54, 3.7,.1],
  [-.14,.08,.48, .54,.44,.52, 8.8,.2],
  [.38,.18,-.36, .54,.44,.52, 12.9,-.3],
  [-.06,.54,.04, .62,.48,.60, 17.0,.4],
 ]
 return indexGeo(mergeGeometries(specs.map(([x,y,z,rx,ry,rz,s,h])=>leafClump(x,y,z,rx,ry,rz,0,s,1.08,h))))
}

export function pine(){
 const parts=[]
 const tiers=[
  [-.50, 1.12, .62, 7, 1.2],
  [-.16, .98,  .58, 7, 2.7],
  [.16,  .84,  .54, 6, 4.1],
  [.46,  .70,  .50, 6, 5.8],
  [.75,  .56,  .46, 5, 7.3],
  [1.02, .42,  .44, 5, 8.9],
  [1.28, .27,  .46, 4, 10.4],
 ]
 const lo=new T.Color(.26,.40,.48),mid=new T.Color(.62,.82,.67),hi=new T.Color(1.42,1.36,.88),col=new T.Color()
 tiers.forEach(([by,rad,h,lobes,seed],ti)=>{
  const g=new T.ConeGeometry(rad,h,16,3,false)
  g.deleteAttribute('uv')
  g.translate(0,by+h*.5,0)
  const p=g.attributes.position,cols=[]
  for(let i=0;i<p.count;i++){
   let x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   const r=sqrt(x*x+z*z),a=atan2(z,x)
   const rf=clamp(r/max(rad,.001),0,1.2)
   const whorl=1+.22*sin(a*lobes+seed)+.11*cos(a*(lobes*2+1)-seed*1.7)+.07*sin(a*13+ti*2.1)
   const nr=r*whorl*(1-.08*clamp((y-by)/h,0,1))
   if(r>1e-4){x=cos(a)*nr;z=sin(a)*nr}
   const droop=-.14*pow(rf,1.5)+.06*pow(rf,3.2)+.045*sin(a*lobes+seed)*rf
   y+=droop*h/.55
   x+=.035*sin(y*1.4+.4);z+=.025*cos(y*1.2)
   p.setXYZ(i,x,y,z)
  }
  g.computeVertexNormals()
  const n=g.attributes.normal
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   const rf=clamp(sqrt(x*x+z*z)/max(rad,.01),0,1.2)
   const tierFrac=ti/(tiers.length-1)
   let nx=n.getX(i)*.65+x*.35,ny=n.getY(i)*.55+.35,nz=n.getZ(i)*.65+z*.35
   const nl=sqrt(nx*nx+ny*ny+nz*nz)||1
   n.setXYZ(i,nx/nl,ny/nl,nz/nl)
   const under=clamp((y-by)/h,0,1)
   const light=clamp(rf*.46+tierFrac*.34+under*.26-.08,0,1)
   if(light<.5)col.copy(lo).lerp(mid,light/.5)
   else col.copy(mid).lerp(hi,(light-.5)/.5)
   cols.push(col.r,col.g,col.b)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(cols,3))
  parts.push(g)
 })
 const leader=new T.ConeGeometry(.13,.46,8,2)
 leader.deleteAttribute('uv')
 leader.translate(.03,1.68,.01)
 const lp=leader.attributes.position,lc=[]
 for(let i=0;i<lp.count;i++){
  const t=clamp((lp.getY(i)-1.45)/.46,0,1)
  col.copy(mid).lerp(hi,.4+.6*t);lc.push(col.r,col.g,col.b)
 }
 leader.setAttribute('color',new T.Float32BufferAttribute(lc,3))
 parts.push(leader)
 return indexGeo(mergeGeometries(parts))
}

export function pineFar(){
 const parts=[]
 const tiers=[[-.48,1.10,.68,6,1.2],[-.04,.92,.64,6,3.1],[.38,.72,.60,5,5.4],[.78,.52,.56,5,7.8],[1.16,.32,.56,4,9.6]]
 const lo=new T.Color(.26,.40,.48),mid=new T.Color(.62,.82,.67),hi=new T.Color(1.42,1.36,.88),col=new T.Color()
 tiers.forEach(([by,rad,h,lobes,seed],ti)=>{
  const g=new T.ConeGeometry(rad,h,9,1,false);g.deleteAttribute('uv');g.translate(0,by+h*.5,0)
  const p=g.attributes.position,cols=[]
  for(let i=0;i<p.count;i++){
   let x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   const r=sqrt(x*x+z*z),a=atan2(z,x),rf=clamp(r/max(rad,.01),0,1.2)
   const whorl=1+.20*sin(a*lobes+seed)
   if(r>1e-4){x=cos(a)*r*whorl;z=sin(a)*whorl*r}
   y-=.10*rf*h/.55;p.setXYZ(i,x,y,z)
  }
  g.computeVertexNormals()
  const n=g.attributes.normal
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i),rf=clamp(sqrt(x*x+z*z)/max(rad,.01),0,1.2)
   let nx=n.getX(i)*.65+x*.35,ny=n.getY(i)*.55+.35,nz=n.getZ(i)*.65+z*.35,nl=sqrt(nx*nx+ny*ny+nz*nz)||1
   n.setXYZ(i,nx/nl,ny/nl,nz/nl)
   const light=clamp(rf*.46+(ti/4)*.34+clamp((y-by)/h,0,1)*.26-.08,0,1)
   if(light<.5)col.copy(lo).lerp(mid,light/.5);else col.copy(mid).lerp(hi,(light-.5)/.5)
   cols.push(col.r,col.g,col.b)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(cols,3));parts.push(g)
 })
 return indexGeo(mergeGeometries(parts))
}

export function poplar(){
 const parts=[]
 for(let i=0;i<14;i++){
  const t=i/13,y=-.86+t*2.12
  const env=sin(clamp(t*.88+.10,0,1)*PI)
  const rad=.14+.34*pow(max(env,1e-4),.75)
  const ang=i*2.39996
  const off=(i===0||i===13)?0:rad*.42
  const cx=cos(ang)*off+.03*sin(y*1.6),cz=sin(ang)*off
  const rx=rad*(.72+.12*sin(i*1.9)),ry=.30+.14*env,rz=rad*(.72+.12*cos(i*2.3))
  parts.push(leafClump(cx,y,cz,rx,ry,rz,1,30+i*1.7,.52,(i%3-1)*.25))
 }
 return indexGeo(mergeGeometries(parts))
}

export function poplarFar(){
 const parts=[]
 for(let i=0;i<7;i++){
  const t=i/6,y=-.84+t*2.08,env=sin(clamp(t*.88+.10,0,1)*PI),rad=.16+.35*pow(max(env,1e-4),.75)
  parts.push(leafClump(0,y,0,rad*.82,.38+.16*env,rad*.82,0,30+i*2.1,.52,0))
 }
 return indexGeo(mergeGeometries(parts))
}

export function trunk(){
 const parts=[]
 const main=new T.CylinderGeometry(.075,.19,1.25,10,5,false)
 main.deleteAttribute('uv')
 main.translate(0,-.025,0)
 const p=main.attributes.position
 for(let i=0;i<p.count;i++){
  let x=p.getX(i),y=p.getY(i),z=p.getZ(i)
  const a=atan2(z,x),r=sqrt(x*x+z*z)
  const root=max(0,(-.22-y)/.43)
  const flute=1+root*root*(.38+.22*sin(a*4+.6))
  const bend=.035*sin((y+.6)*2.4)
  p.setXYZ(i,x*flute+bend,y,z*flute+.02*cos((y+.6)*2.1))
  if(r<1e-5)p.setX(i,bend)
 }
 main.computeVertexNormals()
 parts.push(main)
 for(let b=0;b<3;b++){
  const ang=b*tau/3+.4,tilt=.46+(b%2)*.10,len=.68
  const limb=new T.CylinderGeometry(.028,.068,len,6,1)
  limb.deleteAttribute('uv')
  limb.translate(0,len*.5,0);limb.rotateZ(tilt);limb.rotateY(ang);limb.translate(.02,.44,0)
  parts.push(limb)
 }
 const g=mergeGeometries(parts)
 const gp=g.attributes.position,cols=[]
 const rootCol=new T.Color(.52,.56,.40),barkCol=new T.Color(1.05,.96,.88),shadeCol=new T.Color(.42,.38,.36),c=new T.Color()
 for(let i=0;i<gp.count;i++){
  const y=gp.getY(i)
  if(y<-.25)c.copy(rootCol).lerp(barkCol,clamp((y+.65)/.40))
  else c.copy(barkCol).lerp(shadeCol,clamp((y-.25)/.85)*.75)
  cols.push(c.r,c.g,c.b)
 }
 g.setAttribute('color',new T.Float32BufferAttribute(cols,3))
 return indexGeo(g)
}

export const windUniform={value:new T.Vector2(0,1)}
export function swaying(material,time,strength,foliageLighting=false){
 material.onBeforeCompile=sh=>{
  sh.uniforms.seconds=time;sh.uniforms.windVec=windUniform
  if(foliageLighting)Object.assign(sh.uniforms,skyUniforms)
  sh.vertexShader=(foliageLighting?'varying vec3 vLeafWorld;\n':'')+'uniform float seconds;uniform vec2 windVec;\n'+sh.vertexShader.replace('#include <begin_vertex>',
   `#include <begin_vertex>
 #ifdef USE_INSTANCING
  vec2 at=instanceMatrix[3].xz;
  float force=length(windVec);
  vec2 dir=windVec/max(force,.001);
  float gust=.55+.45*sin(dot(at,dir)*.035-seconds*(1.2+force*.16));
  float flutter=sin(seconds*(2.3+force*.14)+at.x*.31+at.y*.23+position.y*2.4+position.x*1.7);
  float h=max(0.,position.y+.45);
  float push=(.25+force*.11)*${strength.toFixed(3)}*h;
  vec2 bend=dir*push*(gust+.35*flutter)+vec2(-dir.y,dir.x)*push*.28*flutter;
  transformed.y+=flutter*push*.10;
  vec2 ax=normalize(instanceMatrix[0].xz+vec2(1e-5,0.)),az=normalize(instanceMatrix[2].xz+vec2(0.,1e-5));
  transformed.x+=dot(bend,ax);transformed.z+=dot(bend,az);
 #endif`+(foliageLighting?`
 #ifdef USE_INSTANCING
  vLeafWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
 #else
  vLeafWorld=(modelMatrix*vec4(transformed,1.)).xyz;
 #endif`:''))
  if(foliageLighting){
   sh.uniforms.surfWeather=surfaceWeatherUniform
   sh.fragmentShader=`varying vec3 vLeafWorld;
uniform vec3 sunDir,moonDir,sunCol,hor;
uniform vec2 surfWeather;
uniform float dusk,night;\n`+sh.fragmentShader
   .replace('#include <color_fragment>',`#include <color_fragment>
  float leafDist=distance(cameraPosition,vLeafWorld);
  float leafNear=exp(-min(30.,leafDist*.0024));
  float dapple=sin(vLeafWorld.x*3.7+vLeafWorld.y*4.3)*cos(vLeafWorld.z*3.9-vLeafWorld.y*2.9)
              +.5*sin(vLeafWorld.x*9.3-vLeafWorld.z*8.7+vLeafWorld.y*7.1);
  diffuseColor.rgb*=1.+.13*dapple*leafNear;
  if(surfWeather.x>.01){
   float boughTop=smoothstep(.68,1.18,dot(diffuseColor.rgb,vec3(.333))+.08*dapple);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.96,1.),clamp(boughTop*surfWeather.x*.88,0.,.92));
  }`)
   .replace('#include <opaque_fragment>',`
  vec3 viewRay=normalize(vLeafWorld-cameraPosition+vec3(1e-5));
  float backlit=pow(max(1e-4,dot(viewRay,sunDir)),3.2)*smoothstep(-.05,.18,sunDir.y);
  float moonBacklit=pow(max(1e-4,dot(viewRay,moonDir)),3.0)*night;
  float outerCrown=smoothstep(.55,1.25,dot(diffuseColor.rgb,vec3(.33)));
  outgoingLight+=diffuseColor.rgb*sunCol*vec3(.85,1.05,.42)*backlit*outerCrown*(.62+.45*dusk)*(1.-night)*(1.-surfWeather.x*.5);
  outgoingLight+=(diffuseColor.rgb*.45+vec3(.18,.26,.40))*outerCrown*(.10+.32*moonBacklit)*night;
  #include <opaque_fragment>`)
  }
 }
 return material
}

export function createLeafMaterial(time,strength=.045){
 return swaying(new T.MeshStandardMaterial({
  color:0xffffff,vertexColors:true,roughness:.74,metalness:0,
 }),time,strength,true)
}
export function createBarkMaterial(time,strength=.014){
 const mat=swaying(new T.MeshStandardMaterial({
  color:0x755238,vertexColors:true,roughness:.93,metalness:0,
 }),time,strength,false)
 const prev=mat.onBeforeCompile
 mat.onBeforeCompile=sh=>{
  prev(sh)
  sh.vertexShader='varying vec3 vBarkPos;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vBarkPos=position;')
  sh.fragmentShader='varying vec3 vBarkPos;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
  float furrow=sin(atan(vBarkPos.z,vBarkPos.x+1e-5)*14.+vBarkPos.y*9.)*.5+.5;
  float grain=sin(vBarkPos.y*34.+furrow*3.2)*.5+.5;
  diffuseColor.rgb*=.84+.26*furrow*.7+.10*grain;`)
 }
 return mat
}

const depthMatCache=new Map()
export function swayShadow(mesh,time,strength,doubleSided=false){
 const key=strength.toFixed(4)+':'+(doubleSided?2:1)
 let dm=depthMatCache.get(key)
 if(!dm){
  dm=swaying(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:doubleSided?T.DoubleSide:T.FrontSide}),time,strength)
  depthMatCache.set(key,dm)
 }
 mesh.customDepthMaterial=dm
 mesh.castShadow=true
}

// Wildflower meadows around low-flying aircraft
export function createMeadow(scene,height,time,blocked){
 const blade=new T.BufferGeometry(),v=[],cols=[]
 const baseC=new T.Color(.50,.66,.44),tipC=new T.Color(1.28,1.34,.76)
 for(let i=0;i<7;i++){
  const a=i*tau/7+.3,x=cos(a)*.38,z=sin(a)*.38,w=.13,lean=1.85+.25*(i%2),h=1+.35*((i*3)%3)/2
  v.push(x-w*sin(a),0,z+w*cos(a), x+w*sin(a),0,z-w*cos(a), x*lean,h,z*lean)
  cols.push(baseC.r,baseC.g,baseC.b, baseC.r,baseC.g,baseC.b, tipC.r,tipC.g,tipC.b)
 }
 for(let i=0,n=v.length;i<n;i+=9){
  v.push(...v.slice(i+3,i+6),...v.slice(i,i+3),...v.slice(i+6,i+9))
  cols.push(...cols.slice(i+3,i+6),...cols.slice(i,i+3),...cols.slice(i+6,i+9))
 }
 blade.setAttribute('position',new T.Float32BufferAttribute(v,3))
 blade.setAttribute('normal',new T.Float32BufferAttribute(v.map((_,i)=>i%3===1?1:0),3))
 blade.setAttribute('color',new T.Float32BufferAttribute(cols,3))
 const GRASS=6500,FLOWER=1800
 const grass=new T.InstancedMesh(blade,swaying(new T.MeshLambertMaterial({vertexColors:true}),time,.32),GRASS)
 const flowers=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),swaying(new T.MeshLambertMaterial(),time,.26),FLOWER)
 grass.frustumCulled=flowers.frustumCulled=false;grass.receiveShadow=true
 scene.add(grass,flowers)
 const CELL=40,R=6,d=new T.Object3D(),col=new T.Color()
 const petals=[0xfff6e0,0xffd84d,0xff8fa3,0xb9a2ff,0xff7043,0x7fd8ff]
 let last=''
 return (x,z,agl,enabled)=>{
  grass.visible=flowers.visible=enabled&&agl<195
  if(!grass.visible)return
  const cx=floor(x/CELL),cz=floor(z/CELL),key=cx+','+cz
  if(key===last)return
  last=key
  let g=0,f=0
  for(let a=cx-R;a<=cx+R;a++)for(let b=cz-R;b<=cz+R;b++){
   let s=(Math.imul(a,73856093)^Math.imul(b,19349663))>>>0
   const rnd=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
   for(let k=0;k<6;k++){
    const px=(a+rnd())*CELL,pz=(b+rnd())*CELL,h=height(px,pz)
    if(h<3.5||h>450||blocked(px,pz))continue
    const meadow=rnd()<.38
    for(let j=0;j<7&&g<GRASS;j++){
     const tx=px+(rnd()-.5)*14,tz=pz+(rnd()-.5)*14,ty=height(tx,tz)
     if(ty<2.5)continue
     const size=.8+rnd()*1.15
     d.position.set(tx,ty-.08,tz);d.rotation.set(0,rnd()*tau,0);d.scale.set(size,size*(.85+rnd()*.35),size);d.updateMatrix()
     grass.setMatrixAt(g,d.matrix);grass.setColorAt(g++,col.setHSL(.23+rnd()*.07,.55,.38+rnd()*.14))
    }
    if(!meadow)continue
    const hue=petals[floor(rnd()*petals.length)]
    for(let j=0;j<8&&f<FLOWER;j++){
     const tx=px+(rnd()-.5)*11,tz=pz+(rnd()-.5)*11,ty=height(tx,tz)
     if(ty<2.5)continue
     d.position.set(tx,ty+1+rnd()*.55,tz);d.scale.set(.30,.20,.30);d.updateMatrix()
     flowers.setMatrixAt(f,d.matrix);flowers.setColorAt(f++,col.setHex(hue))
    }
   }
  }
  for(const [m,n] of [[grass,g],[flowers,f]]){
   m.count=n;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true
  }
 }
}

// High-Detail Heritage Alpine Windmill: octagonal stone plinth, tapered stucco tower,
// wrap-around wooden gallery balcony with railings & diagonal struts, domed cap, tailpole,
// warm-lit windows, and 4 detailed lattice-frame canvas sails!
let wmProto=null
export function windmill(x,y,z){
 if(!wmProto){
  const tower=new T.Group(),rotor=new T.Group()
  const mat=(color,flat,rough=.86)=>new T.MeshStandardMaterial({color,roughness:rough,flatShading:!!flat})
  const stone=mat(0xf4e7cc,false,.84),baseM=mat(0x83796c,true,.92),red=mat(0xb8432a,true,.72)
  const wood=mat(0x5c3d26,false,.88),cloth=mat(0xfff7e4,false,.90),trim=mat(0xdfd3bc,false,.82)
  const winGlow=new T.MeshBasicMaterial({color:0xffd484})
  const add=(geo,m,px,py,pz,parent=tower)=>{const o=new T.Mesh(geo,m);o.position.set(px,py,pz);o.castShadow=o.receiveShadow=true;parent.add(o);return o}

  // Octagonal stone base + upper tapered lime-plaster tower
  add(new T.CylinderGeometry(14.2,16.2,13,10),baseM,0,6.5,0)
  add(new T.CylinderGeometry(8.6,13.6,42,16),stone,0,34,0)
  // Wrap-around wooden miller's gallery deck at y=16.5 with posts, handrail & knee braces
  add(new T.CylinderGeometry(17.8,17.8,1.1,12),wood,0,16.5,0)
  const railRing=new T.Mesh(new T.TorusGeometry(17.2,.32,8,16),wood)
  railRing.rotation.x=PI/2;railRing.position.y=20.2;tower.add(railRing)
  for(let k=0;k<12;k++){
   const a=k*tau/12,rx=cos(a)*17.1,rz=sin(a)*17.1
   add(new T.CylinderGeometry(.32,.34,3.8,6),wood,rx,18.4,rz)
   const brace=add(new T.BoxGeometry(.55,6.2,.55),wood,cos(a)*15.1,13.4,sin(a)*15.1)
   brace.rotation.y=-a;brace.rotation.z=.38
  }
  // Wooden cornice collar + domed rotating cap + rear tailpole A-frame
  add(new T.CylinderGeometry(10.2,10.2,2.4,16),wood,0,55.5,0)
  const cap=add(new T.SphereGeometry(9.6,16,12,0,tau,0,PI*.55),red,0,56.4,0)
  cap.scale.set(1,1.18,1.12)
  add(new T.ConeGeometry(3.2,4.5,12),trim,0,68.8,0)
  const pole=add(new T.CylinderGeometry(.38,.52,26,8),wood,0,46,16)
  pole.rotation.x=.66
  // Double wooden doors & warm framed windows
  add(new T.BoxGeometry(5.2,9.2,1.4),wood,0,5,-15.2)
  add(new T.BoxGeometry(3.8,6.8,1.2),wood,0,20.2,-13.0)
  for(const [wy,wz] of [[28,-11.8],[39,-10.4],[48,-9.3]]){
   add(new T.BoxGeometry(3.6,4.6,1.0),wood,0,wy,wz)
   add(new T.BoxGeometry(2.6,3.6,1.12),winGlow,0,wy,wz)
  }
  batchStaticMeshes(tower)

  // Windshaft axle + cast-iron poll end + 4 lattice wooden sail arms with pitched canvas sheets
  add(new T.CylinderGeometry(1.8,2.1,7.5,12),wood,0,0,1.2,rotor).rotation.x=PI/2
  add(new T.SphereGeometry(1.9,12,10),red,0,0,-2.5,rotor)
  for(let b=0;b<4;b++){
   const arm=new T.Group();arm.rotation.z=b*PI/2;rotor.add(arm)
   add(new T.BoxGeometry(1.15,43,.92),wood,0,21.5,-2,arm)
   const sailGroup=new T.Group();sailGroup.rotation.y=.14;arm.add(sailGroup)
   add(new T.BoxGeometry(8.6,31,.24),cloth,4.8,25.5,-2,sailGroup)
   add(new T.BoxGeometry(.45,31.4,.48),wood,9.1,25.5,-2,sailGroup)
   for(let k=0;k<8;k++)add(new T.BoxGeometry(9.2,.42,.52),wood,4.7,10.5+k*4.3,-2.05,sailGroup)
  }
  batchStaticMeshes(rotor)
  wmProto={tower,rotor}
 }
 const group=wmProto.tower.clone(true)
 group.position.set(x,y-1.5,z)
 const rotor=wmProto.rotor.clone(true)
 rotor.position.set(0,55.5,-12.5)
 group.add(rotor)
 return {group,rotor}
}

export function createSmoke(parent,sources,time){
 if(!sources.length)return ()=>{}
 const PER=7,total=sources.length*PER
 const baseGeo=indexGeo(new T.IcosahedronGeometry(1,1))
 const instGeo=new T.InstancedBufferGeometry()
 instGeo.index=baseGeo.index
 instGeo.attributes.position=baseGeo.attributes.position
 instGeo.attributes.normal=baseGeo.attributes.normal
 const origins=new Float32Array(total*3),phases=new Float32Array(total*2)
 let idx=0
 sources.forEach((s,i)=>{
  for(let k=0;k<PER;k++){
   origins[idx*3]=s.x;origins[idx*3+1]=s.y;origins[idx*3+2]=s.z
   phases[idx*2]=k/PER+i*.37;phases[idx*2+1]=i
   idx++
  }
 })
 instGeo.setAttribute('aOrigin',new T.InstancedBufferAttribute(origins,3))
 instGeo.setAttribute('aPhase',new T.InstancedBufferAttribute(phases,2))
 instGeo.instanceCount=total
 const mat=new T.MeshLambertMaterial({color:0xf2eee8,transparent:true,opacity:.24,depthWrite:false})
 mat.onBeforeCompile=sh=>{
  sh.uniforms.seconds=time;sh.uniforms.windVec=windUniform
  sh.vertexShader=`attribute vec3 aOrigin;attribute vec2 aPhase;uniform float seconds;uniform vec2 windVec;\n`
   +sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    float age=fract(seconds*.11+aPhase.x);
    float sz=(.7+age*2.4)*min(1.,(1.-age)*2.5);
    transformed=transformed*max(sz,.01)+aOrigin+vec3(
     age*age*(4.+windVec.y*3.)+sin(age*9.+aPhase.y),
     age*22.,
     age*age*windVec.x*3.
    );`)
 }
 const mesh=new T.Mesh(instGeo,mat)
 mesh.frustumCulled=false;parent.add(mesh)
 return ()=>{}
}

// High-Detail Sky Life: 10 Multi-Gore Hot Air Balloons (with cables, rimmed wicker baskets
// & glowing burners) + 84 Articulated 3D Birds (sculpted body+tail+beak + cambered wings)!
export function createSkyLife(scene){
 const balloons=[]
 const palettes=[
  [0xe44d2e,0xfff3d1,0xf4a236],
  [0x1f78b4,0xfff6e5,0x38b2ac],
  [0xf29f38,0x6b2d5c,0xffe8a3],
  [0x2f8f5b,0xf9e7b2,0xe05a47],
  [0xc83e4d,0xfdf7e7,0x264653],
  [0x3a6ea5,0xffcf56,0xf7f4ea],
  [0xd95d39,0x202c59,0xf4d35e],
  [0x0081a7,0xfdfcdc,0xf07167],
  [0x7b2cbf,0xffd166,0xffffff],
  [0xbc4749,0xf2e8cf,0x386641],
 ]
 const cableMat=new T.MeshStandardMaterial({color:0x4a5058,metalness:.65,roughness:.4})
 const wickerMat=new T.MeshStandardMaterial({color:0x8a5a32,roughness:.88})
 const leatherMat=new T.MeshStandardMaterial({color:0x472b18,roughness:.72})
 const flameOuterMat=new T.MeshBasicMaterial({color:0xff9429})
 const flameCoreMat=new T.MeshBasicMaterial({color:0xfff6c4})

 const balloonSpots=[
  [260,240,-4200],[-780,310,-2850],[1580,410,-5400],[-1350,480,-4900],[1420,320,-1550],
  [-480,620,-6800],[950,760,-8200],[-1650,390,-1100],[420,1180,-3600],[-920,1360,-5900],
 ]

 balloonSpots.forEach(([x,y,z],i)=>{
  const g=new T.Group()
  const R=20,GORES=28,RINGS=22
  const geo=new T.SphereGeometry(R,GORES,RINGS).toNonIndexed()
  geo.deleteAttribute('uv')
  const p=geo.attributes.position,cols=[]
  const c0=new T.Color(palettes[i][0]),c1=new T.Color(palettes[i][1]),c2=new T.Color(palettes[i][2])
  const pattern=i%3
  for(let k=0;k<p.count;k+=3){
   const mx=(p.getX(k)+p.getX(k+1)+p.getX(k+2))/3
   const my=(p.getY(k)+p.getY(k+1)+p.getY(k+2))/3
   const mz=(p.getZ(k)+p.getZ(k+1)+p.getZ(k+2))/3
   const gore=floor((atan2(mz,mx)+PI)/tau*GORES)
   const band=floor((my+R)/(2*R)*9)
   let triCol
   if(pattern===0)triCol=(band===4||band===5)?c2:(gore%2?c0:c1)
   else if(pattern===1)triCol=((gore+band)%3===0)?c2:((gore+band)%2?c0:c1)
   else triCol=(band%3===1)?c2:(gore%2?c0:c1)

   for(let j=0;j<3;j++){
    let vx=p.getX(k+j),vy=p.getY(k+j),vz=p.getZ(k+j)
    const ang=atan2(vz,vx)
    // 3D puffed gore ribs around circumference
    const puff=1+.034*abs(sin(ang*GORES*.5))
    vx*=puff;vz*=puff
    // Classic teardrop hot-air balloon profile tapering to open throat skirt at bottom
    if(vy<0){
     const t=clamp(-vy/R,0,1)
     const taper=max(.22,1-.74*pow(t,1.55))
     vx*=taper;vz*=taper
     vy*=1.34
    }else{
     vy*=1.04
    }
    p.setXYZ(k+j,vx,vy,vz)
    cols.push(triCol.r,triCol.g,triCol.b)
   }
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(cols,3))
  geo.computeVertexNormals()
  const bag=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.64,side:T.DoubleSide}))
  bag.castShadow=true

  // Mouth skirt ring + 4 suspension steel cables down to wicker gondola basket
  const staticParts=new T.Group()
  const skirt=new T.Mesh(new T.CylinderGeometry(4.5,4.2,2.2,20,1,true),new T.MeshStandardMaterial({color:palettes[i][0],roughness:.75,side:T.DoubleSide}))
  skirt.position.y=-26.6;staticParts.add(skirt)

  // Rimmed wicker basket (hollow open top so it looks realistic from above too!)
  const bx=5.4,bh=4.4,by=-35.2
  const floorM=new T.Mesh(new T.BoxGeometry(bx,.45,bx),leatherMat);floorM.position.y=by-bh*.5;staticParts.add(floorM)
  for(const [wx,wz,ww,wd] of [[0,bx*.5,bx,.42],[0,-bx*.5,bx,.42],[bx*.5,0,.42,bx],[-bx*.5,0,.42,bx]]){
   const wall=new T.Mesh(new T.BoxGeometry(ww,bh,wd),wickerMat)
   wall.position.set(wx,by,wz);wall.castShadow=true;staticParts.add(wall)
   const rim=new T.Mesh(new T.BoxGeometry(ww+.25,.55,wd+.25),leatherMat)
   rim.position.set(wx,by+bh*.5,wz);staticParts.add(rim)
  }
  // Burner frame + 4 steel load cables connecting basket corners up to balloon throat
  const frame=new T.Mesh(new T.BoxGeometry(2.4,.28,2.4),cableMat);frame.position.y=-30.2;staticParts.add(frame)
  for(const sx of [-1,1])for(const sz of [-1,1]){
   const p1=new T.Vector3(sx*2.4,by+bh*.5,sz*2.4),p2=new T.Vector3(sx*4.1,-26.4,sz*4.1)
   const d=p2.clone().sub(p1),mid=p1.clone().lerp(p2,.5)
   const cab=new T.Mesh(new T.CylinderGeometry(.07,.07,d.length(),6),cableMat)
   cab.position.copy(mid);cab.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize())
   staticParts.add(cab)
  }
  batchStaticMeshes(staticParts)

  // Dual-core glowing propane burner flame
  const burner=new T.Group();burner.position.y=-29.2
  const f1=new T.Mesh(new T.ConeGeometry(1.15,3.2,10),flameOuterMat)
  const f2=new T.Mesh(new T.ConeGeometry(.62,2.1,8),flameCoreMat);f2.position.y=-.3
  burner.add(f1,f2)

  g.add(bag,staticParts,burner)
  scene.add(g)
  balloons.push({g,burner,x,y,z,sp:.014+(i%4)*.004,ph:i*1.37})
 })

 // Sculpted 3D Birds: fusiform body + head/beak + fanned tail + articulated two-panel cambered wings!
 const bodyParts=[]
 const torso=new T.SphereGeometry(.32,10,8);torso.deleteAttribute('uv');torso.scale(.72,.68,2.15)
 bodyParts.push(torso)
 const headG=new T.SphereGeometry(.19,8,6);headG.deleteAttribute('uv');headG.translate(0,.08,-.72)
 bodyParts.push(headG)
 const beak=new T.ConeGeometry(.07,.32,6);beak.deleteAttribute('uv');beak.rotateX(-PI/2);beak.translate(0,.06,-.98)
 bodyParts.push(beak)
 const tail=new T.ConeGeometry(.34,.68,5);tail.deleteAttribute('uv');tail.scale(1,.16,1);tail.rotateX(-PI/2);tail.translate(0,.03,.92)
 bodyParts.push(tail)
 const birdBodyGeo=indexGeo(mergeGeometries(bodyParts))

 const wingL=new T.BufferGeometry()
 wingL.setAttribute('position',new T.Float32BufferAttribute([
  // Inner cambered wing panel
  0,.04,-.42,  0,.01,.36,  1.25,.16,-.18,
  1.25,.16,-.18,  0,.01,.36,  1.15,.10,.32,
  // Outer swept primary feathers
  1.25,.16,-.18,  1.15,.10,.32,  2.65,-.04,.24,
  1.25,.16,-.18,  2.65,-.04,.24,  2.35,.04,-.06,
 ],3))
 wingL.computeVertexNormals()
 const wingR=wingL.clone();wingR.scale(-1,1,1)
 // Fix mirrored normals/winding on right wing
 const rp=wingR.attributes.position.array
 for(let i=0;i<rp.length;i+=9){
  for(let c=0;c<3;c++){const tmp=rp[i+3+c];rp[i+3+c]=rp[i+6+c];rp[i+6+c]=tmp}
 }
 wingR.computeVertexNormals()

 const birdBodyMat=new T.MeshStandardMaterial({roughness:.68})
 const birdWingMat=new T.MeshStandardMaterial({roughness:.72,side:T.DoubleSide})
 const BIRD_N=84
 const birdsBody=new T.InstancedMesh(birdBodyGeo,birdBodyMat,BIRD_N)
 const birdsL=new T.InstancedMesh(wingL,birdWingMat,BIRD_N)
 const birdsR=new T.InstancedMesh(wingR,birdWingMat,BIRD_N)
 birdsBody.frustumCulled=birdsL.frustumCulled=birdsR.frustumCulled=false
 scene.add(birdsBody,birdsL,birdsR)

 // Color flocks naturally: white swans/gulls over water & valley, golden-brown alpine eagles high on ridges!
 const bCol=new T.Color()
 const flocks=[
  {x:650,y:165,z:-4500,r:340,sp:.10,vForm:true,col:0xf7f7f2,wing:0xeaeef2,sc:1.05},  // Valley V-geese
  {x:-420,y:95,z:-3350,r:420,sp:-.12,vForm:false,col:0xffffff,wing:0xdde6f0,sc:.95}, // Lake gulls
  {x:-680,y:78,z:-1650,r:290,sp:.13,vForm:false,col:0xfaf8f2,wing:0xe2e8f0,sc:.92},  // River bend waterfowl
  {x:1480,y:240,z:-1900,r:380,sp:-.09,vForm:true,col:0xf4f1ea,wing:0xd9d4c7,sc:1.1}, // Village V-flock
  {x:-1550,y:440,z:-3900,r:460,sp:.075,vForm:false,col:0x5c4028,wing:0x47311e,sc:1.35}, // Ridge eagles
  {x:2100,y:510,z:-6200,r:520,sp:-.07,vForm:false,col:0x63462d,wing:0x4d3522,sc:1.38},  // High thermal hawks
  {x:-520,y:115,z:-5600,r:330,sp:.11,vForm:true,col:0xf8f9fa,wing:0xe5ebf0,sc:1.0},  // North river swans
 ]
 for(let i=0;i<BIRD_N;i++){
  const fl=flocks[i%flocks.length]
  birdsBody.setColorAt(i,bCol.setHex(fl.col))
  birdsL.setColorAt(i,bCol.setHex(fl.wing))
  birdsR.setColorAt(i,bCol.setHex(fl.wing))
 }

 const birdDummy=new T.Object3D()
 return (t,px,pz,L,py=0)=>{
  const wrap=(v,c)=>v-L*Math.round((v-c)/L)
  for(const [i,b] of balloons.entries()){
   const bx=wrap(b.x+sin(t*b.sp+b.ph)*165,px)
   const bz=wrap(b.z+cos(t*b.sp*.8+b.ph)*125,pz)
   const inRange=hypot(bx-px,bz-pz)<9500
   b.g.visible=inRange
   if(!inRange)continue
   const by=b.y+sin(t*.22+b.ph)*11
   b.g.position.set(bx,by,bz)
   b.g.rotation.y=sin(t*.08+b.ph)*.35
   const firing=sin(t*1.6+i*1.9)>.38
   b.burner.visible=firing
   if(firing)b.burner.scale.setScalar(.88+.24*sin(t*19+i))
  }
  const showBirds=py<1450
  birdsBody.visible=birdsL.visible=birdsR.visible=showBirds
  if(!showBirds)return
  for(let i=0;i<BIRD_N;i++){
   const fIdx=i%flocks.length,n=floor(i/flocks.length)
   const fl=flocks[fIdx]
   const dir=Math.sign(fl.sp),a=t*fl.sp+fIdx*1.7
   let bx,by,bz,yaw
   if(fl.vForm){
    // Crisp V-formation flight: leader at n=0, alternating left/right echelon wings behind
    const rank=(n+1)>>1,side=(n%2?1:-1)
    const lag=rank*.038*dir
    const ang=a-lag
    const rad=fl.r+(n===0?0:side*rank*6.5)
    bx=wrap(fl.x+cos(ang)*rad,px)
    bz=wrap(fl.z+sin(ang)*rad,pz)
    by=fl.y+sin(t*.45+rank*.4)*3.5
    yaw=dir<0?PI-ang:-ang
   }else{
    // Thermal soaring & river swooping
    const ang=a-n*.32*dir
    const rad=fl.r+sin(t*.3+n*1.7)*38
    bx=wrap(fl.x+cos(ang)*rad,px)
    bz=wrap(fl.z+sin(ang)*rad,pz)
    by=fl.y+sin(t*.65+n*1.1)*8
    yaw=dir<0?PI-ang:-ang
   }
   // Natural flap-then-glide cadence (eagles glide longer; waterfowl flap briskly)
   const glideCycle=sin(t*(fl.sc>1.2?.55:.85)+n*.7)
   const flapping=glideCycle>-.25?clamp((glideCycle+.25)*1.4,0,1):.06
   const flap=sin(t*(fl.sc>1.2?4.8:7.4)+n*.9)*.56*flapping+.08*(1-flapping)
   const bankAngle=-dir*.22

   birdDummy.position.set(bx,by+sin(t*7.4+n*.9)*-.08*flapping,bz)
   birdDummy.scale.setScalar(fl.sc)
   birdDummy.rotation.set(0,yaw,bankAngle,'YXZ');birdDummy.updateMatrix()
   birdsBody.setMatrixAt(i,birdDummy.matrix)

   birdDummy.rotation.set(0,yaw,bankAngle+flap,'YXZ');birdDummy.updateMatrix()
   birdsL.setMatrixAt(i,birdDummy.matrix)
   birdDummy.rotation.set(0,yaw,bankAngle-flap,'YXZ');birdDummy.updateMatrix()
   birdsR.setMatrixAt(i,birdDummy.matrix)
  }
  birdsBody.instanceMatrix.needsUpdate=birdsL.instanceMatrix.needsUpdate=birdsR.instanceMatrix.needsUpdate=true
 }
}

// Sculpted 3D Fish Geometry: streamlined fusiform body + dorsal fin + pectoral fins +
// ventral fin + forked crescent caudal tail fin, animated with GPU S-wave spine undulation!
function createFishGeometry(){
 const parts=[]
 // 1. Lofted fusiform fish body from snout (z = -1.15) to tail peduncle (z = +1.05)
 const stations=[
  [-1.15,.02,.03,0],
  [-.95, .14,.18,-.01],
  [-.62, .26,.34,.01],
  [-.22, .30,.40,.02],
  [.20,  .25,.35,.01],
  [.62,  .15,.22,0],
  [.95,  .07,.12,0],
  [1.08, .04,.09,0],
 ]
 const seg=14,pts=[],idx=[]
 stations.forEach(([z,rx,ry,cy],si)=>{
  for(let j=0;j<=seg;j++){
   const a=j*tau/seg
   pts.push(cos(a)*rx,cy+sin(a)*ry,z)
  }
  if(si<stations.length-1){
   const ring=seg+1,b=si*ring
   for(let j=0;j<seg;j++){
    idx.push(b+j,b+j+1,b+j+ring, b+j+ring,b+j+1,b+j+1+ring)
   }
  }
 })
 const body=new T.BufferGeometry()
 body.setAttribute('position',new T.Float32BufferAttribute(pts,3))
 body.setIndex(idx)
 body.computeVertexNormals()
 parts.push(body.toNonIndexed())

 // 2. Forked Crescent Caudal Tail Fin (z = +1.00 .. +1.72)
 const finTris=(verts)=>{
  const g=new T.BufferGeometry()
  const out=[]
  for(let i=0;i<verts.length;i+=9){
   out.push(...verts.slice(i,i+9))
   // Double-sided fin triangles with proper normals
   out.push(...verts.slice(i,i+3),...verts.slice(i+6,i+9),...verts.slice(i+3,i+6))
  }
  g.setAttribute('position',new T.Float32BufferAttribute(out,3))
  g.computeVertexNormals()
  return g
 }
 parts.push(finTris([
  // Upper tail lobe
  0,.06,1.00,  0,.56,1.68,  0,.12,1.36,
  0,.06,1.00,  0,.12,1.36,  0,.01,1.26,
  // Lower tail lobe
  0,-.06,1.00, 0,.01,1.26,  0,-.12,1.36,
  0,-.06,1.00, 0,-.12,1.36, 0,-.54,1.66,
  // Swept Dorsal Fin atop back
  0,.36,-.32,  0,.72,.18,   0,.31,.32,
  // Ventral Anal Fin
  0,-.24,.36,  0,-.46,.68,  0,-.16,.74,
  // Left & Right Pectoral Fins
  -.24,-.10,-.48, -.64,-.24,-.06, -.22,-.12,-.12,
   .24,-.10,-.48,  .22,-.12,-.12,  .64,-.24,-.06,
 ]))

 const merged=mergeGeometries(parts)
 // Bake counter-shaded natural fish coloration multiplier (darker dorsal back, bright silver-pearlescent belly, dark eye spot!)
 const mp=merged.attributes.position,cols=[]
 for(let i=0;i<mp.count;i++){
  const x=mp.getX(i),y=mp.getY(i),z=mp.getZ(i)
  const eyeDist=hypot(abs(x)-.14,y-.05,z+.84)
  if(eyeDist<.075){cols.push(.12,.14,.18);continue}
  const belly=clamp(.5-y*1.2,0,1)
  const shade=.72+.48*belly
  cols.push(shade,shade*(.96+.08*belly),shade*(.92+.16*belly))
 }
 merged.setAttribute('color',new T.Float32BufferAttribute(cols,3))
 return indexGeo(merged)
}

// Living Fish Schools & Rich Underwater River + Lake Scenery
export function createUnderwaterWorld({settlements,height,riverX,timeUniform,L}){
 const savedTest=[]
 let s=424242
 const rnd=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}

 // 1. 320 Articulated 3D Fish swimming in schools across BOTH the Lake AND the Winding River!
 const FISH_N=320
 const fishGeo=createFishGeometry()
 const fishPhases=new Float32Array(FISH_N)
 for(let i=0;i<FISH_N;i++)fishPhases[i]=rnd()*tau
 fishGeo.setAttribute('aFishPhase',new T.InstancedBufferAttribute(fishPhases,1))

 const fishMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.36,metalness:.22})
 fishMat.onBeforeCompile=sh=>{
  sh.uniforms.seconds=timeUniform
  sh.vertexShader='attribute float aFishPhase;\nuniform float seconds;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   // Lifelike S-wave body & forked-tail swimming undulation along spine (+Z = tail)
   float tailFlex=smoothstep(-.85,1.65,transformed.z);
   float wave=sin(transformed.z*2.65-seconds*8.6+aFishPhase);
   transformed.x+=wave*tailFlex*tailFlex*.34;
  `)
 }
 const fishMesh=new T.InstancedMesh(fishGeo,fishMat,FISH_N)
 fishMesh.frustumCulled=false
 settlements.add(fishMesh)

 const fishData=[]
 const col=new T.Color()
 // Vibrant visible alpine fish species: Golden Koi, Coral-Orange Brook Char, Silver-Teal Rainbow Trout, Sunlit Gold Carp
 const species=[[0xff7b29,.88,.56],[0xffc436,.90,.58],[0x4ad4d9,.68,.56],[0xff5a36,.85,.54],[0xe8f4f8,.35,.72]]
 // 180 Lake fish + 140 Winding River fish (following exact meandering river channel!)
 for(let i=0;i<FISH_N;i++){
  const inRiver=i>=180
  let cx,cz,radius,depth,size,latOff=0,latAmp=0
  if(!inRiver){
   const a=rnd()*tau,r=.14+rnd()*.62
   cx=-350+cos(a)*r*1020;cz=-3350+sin(a)*r*1220
   const bed=height(cx,cz)
   depth=clamp(min(-bed*.55,2.2+rnd()*8.5),1.4,12)
   radius=34+rnd()*135
   size=1.15+rnd()*1.95
  }else{
   cz=((i-180)/140-.5)*L+(rnd()-.5)*180
   latOff=(rnd()-.5)*22
   latAmp=8+rnd()*11
   cx=riverX(cz)+latOff
   const bed=height(cx,cz)
   depth=clamp(min(max(1.3,-bed*.52),1.4+rnd()*4.2),1.2,6.8)
   radius=24+rnd()*42
   size=1.05+rnd()*1.75
  }
  fishData.push({
   cx,cz,radius,inRiver,latOff,latAmp,
   angle:rnd()*tau,
   speed:(.12+rnd()*.18)*(rnd()<.5?1:-1),
   depth,size,phase:fishPhases[i],
  })
  const [hex]=species[floor(rnd()*species.length)]
  fishMesh.setColorAt(i,col.setHex(hex).offsetHSL((rnd()-.5)*.03,0,(rnd()-.5)*.06))
 }

 // 2. Multi-Frond Swaying Underwater Kelp / Aquatic River-Weeds (480 clusters)
 const kelpParts=[]
 for(let b=0;b<5;b++){
  const ang=b*tau/5+.2,off=.35+(b%2)*.25,h=6.5+b*1.3
  const frond=new T.ConeGeometry(.55,h,5,4)
  frond.deleteAttribute('uv')
  frond.scale(1,1,.22)
  const fp=frond.attributes.position
  for(let k=0;k<fp.count;k++){
   const y=fp.getY(k)+h*.5
   fp.setY(k,y)
   fp.setX(k,fp.getX(k)+sin(y*.65+b)*.42)
  }
  frond.rotateY(ang);frond.translate(cos(ang)*off,0,sin(ang)*off)
  frond.computeVertexNormals()
  kelpParts.push(frond)
 }
 const kelpGeo=indexGeo(mergeGeometries(kelpParts))
 const kelpMat=swaying(new T.MeshStandardMaterial({roughness:.82,side:T.DoubleSide}),timeUniform,.18)
 const KELP_N=480,ROCK_N=320,CORAL_N=180,LILY_N=220
 const kelpMesh=new T.InstancedMesh(kelpGeo,kelpMat,KELP_N)

 // 3. Mossy Riverbed & Lakebed Boulders + Colorful Mineral/Sponge Reef Clusters + Floating Lily Pads
 const rockGeo=indexGeo(new T.DodecahedronGeometry(1,1))
 const rockMesh=new T.InstancedMesh(rockGeo,new T.MeshStandardMaterial({roughness:.92,flatShading:true}),ROCK_N)
 const coralParts=[
  leafClump(0,.35,0,.65,.48,.65,0,4.2,.8,0),
  leafClump(.42,.22,.28,.45,.36,.45,0,7.1,.8,.3),
  leafClump(-.38,.25,-.24,.42,.34,.42,0,9.4,.8,-.3),
 ]
 const coralGeo=indexGeo(mergeGeometries(coralParts))
 const coralMesh=new T.InstancedMesh(coralGeo,new T.MeshStandardMaterial({roughness:.75}),CORAL_N)

 const lilyGeo=new T.CylinderGeometry(1.8,1.8,.08,14,1,false,0.25,tau-.35)
 const lilyMesh=new T.InstancedMesh(lilyGeo,new T.MeshStandardMaterial({roughness:.62}),LILY_N)

 const dummy=new T.Object3D()
 let ki=0,ri=0,ci=0,li=0
 const reefHues=[0xe06d53,0xf2b84b,0x48b89f,0xd96b9c,0x7bc96f]

 // Populate both Lake basin and Winding River channel systematically
 for(let step=0;step<2600&&(ki<KELP_N||ri<ROCK_N||ci<CORAL_N||li<LILY_N);step++){
  let x,z
  if(step%2===0){
   // Lakebed & shallow turquoise shelf
   const a=rnd()*tau,r=.32+rnd()*.68
   x=-350+cos(a)*r*1260;z=-3350+sin(a)*r*1510
  }else{
   // Winding alpine riverbed & banks
   z=(rnd()-.5)*L
   x=riverX(z)+(rnd()-.5)*135
  }
  const y=height(x,z)
  if(y>-.25||y<-34)continue

  // Floating shoreline water-lily clusters in calm shallow water (-3.2m < y < -0.35m)
  if(li<LILY_N&&y>-3.4&&y<-.35&&rnd()<.36){
   for(let p=0;p<3&&li<LILY_N;p++){
    const lx=x+(rnd()-.5)*5.5,lz=z+(rnd()-.5)*5.5
    if(height(lx,lz)>-.25)continue
    dummy.position.set(lx,-.03,lz);dummy.rotation.set(0,rnd()*tau,0)
    const sc=.75+rnd()*.85;dummy.scale.set(sc,1,sc);dummy.updateMatrix()
    lilyMesh.setMatrixAt(li,dummy.matrix)
    lilyMesh.setColorAt(li++,col.setHSL(.29+(rnd()-.5)*.05,.52,.32+rnd()*.12))
   }
   continue
  }

  dummy.rotation.set(0,rnd()*tau,0)
  const pick=rnd()
  if(ki<KELP_N&&pick<.48){
   const maxH=max(.35,min(1.25,(-y-.3)/8.5))
   dummy.position.set(x,y-.2,z)
   dummy.scale.set(.75+rnd()*.65,maxH*(.65+rnd()*.55),.75+rnd()*.65)
   dummy.updateMatrix()
   kelpMesh.setMatrixAt(ki,dummy.matrix)
   kelpMesh.setColorAt(ki++,col.setHSL(.34+(rnd()-.5)*.08,.62,.26+rnd()*.14))
  }else if(ri<ROCK_N&&pick<.82){
   const sc=1.8+rnd()*5.2
   dummy.position.set(x,y+sc*.28,z)
   dummy.scale.set(sc*(.85+rnd()*.4),sc*(.48+rnd()*.32),sc*(.85+rnd()*.4))
   dummy.rotation.set((rnd()-.5)*.35,rnd()*tau,(rnd()-.5)*.35)
   dummy.updateMatrix()
   rockMesh.setMatrixAt(ri,dummy.matrix)
   rockMesh.setColorAt(ri++,col.setHSL(.48+(rnd()-.5)*.12,.08+rnd()*.12,.34+rnd()*.16))
  }else if(ci<CORAL_N&&y>-18){
   const sc=1.4+rnd()*2.6
   dummy.position.set(x,y+.2,z)
   dummy.scale.set(sc,sc*(.7+rnd()*.5),sc)
   dummy.updateMatrix()
   coralMesh.setMatrixAt(ci,dummy.matrix)
   coralMesh.setColorAt(ci++,col.setHex(reefHues[floor(rnd()*reefHues.length)]))
  }
 }
 kelpMesh.count=ki;rockMesh.count=ri;coralMesh.count=ci;lilyMesh.count=li
 settlements.add(kelpMesh,rockMesh,coralMesh,lilyMesh)

 const fishDummy=new T.Object3D()
 function update(t,px,py,pz){
  const wx=px-L*Math.round(px/L),wz=pz-L*Math.round(pz/L)
  const nearWater=py<460&&(hypot(wx+350,wz+3350)<2500||abs(wx-riverX(wz))<950)
  fishMesh.visible=nearWater
  if(!nearWater)return
  for(let i=0;i<FISH_N;i++){
   const f=fishData[i],a=f.angle+t*f.speed
   let x,z,dx,dz
   if(f.inRiver){
    z=f.cz+sin(a)*f.radius
    const rx=riverX(z),drx=(riverX(z+4)-riverX(z-4))/8
    x=rx+f.latOff+cos(a)*f.latAmp
    dz=cos(a)*f.radius*f.speed
    dx=drx*dz-sin(a)*f.latAmp*f.speed
   }else{
    x=f.cx+cos(a)*f.radius
    z=f.cz+sin(a)*f.radius
    dx=-sin(a)*f.radius*f.speed
    dz=cos(a)*f.radius*f.speed
   }
   // Model snout is at -Z, tail at +Z -> yaw aligns -Z forward with velocity (dx, dz)!
   const heading=atan2(-dx,-dz)
   const y=-f.depth+sin(t*.85+f.phase)*.35
   fishDummy.position.set(x,min(-.48,y),z)
   fishDummy.rotation.set(0,heading,sin(t*2.4+f.phase)*.06,'YXZ')
   fishDummy.scale.setScalar(f.size*.82)
   fishDummy.updateMatrix()
   fishMesh.setMatrixAt(i,fishDummy.matrix)
  }
  fishMesh.instanceMatrix.needsUpdate=true
 }

 return {update,savedTest}
}
