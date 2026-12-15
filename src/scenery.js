// Procedural alpine flora & living scenery: realistic multi-crown broadleaf trees,
// tiered spruce conifers, columnar poplars, forked trunks, wind sway with sunlit
// foliage translucency, wildflower meadows, stone windmills, chimney smoke & sky life.
import * as T from 'three'
import {mergeGeometries,mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {skyUniforms} from './daycycle.js'
import {batchStaticMeshes} from './batch.js'
const {sin,cos,PI,abs,max,min,floor,sqrt,pow}=Math,tau=PI*2
const clamp=(x,a=0,b=1)=>max(a,min(b,x))

// Shared dynamic weather surface state (driven by weatherfx.js):
// x = snowCover (0..1 frost/snow blanket on upper boughs & terrain), y = wetness (0..1 rain sheen)
export const surfaceWeatherUniform={value:new T.Vector2(0,0)}

function indexGeo(g){
 const idx=mergeVertices(g,1e-3)
 idx.computeBoundingSphere()
 return idx
}

// Deterministic 3D trigonometric FBM for organic foliage & bark displacement.
function fbm3(x,y,z,seed=0){
 const a=sin(x*2.1+y*1.7+z*2.3+seed)*cos(y*1.9-z*1.6+seed*.7)
 const b=sin(x*4.7-y*3.9+z*4.3+seed*1.3)*.5
 const c=cos(x*9.1+y*8.3-z*7.7+seed*2.1)*.25
 return (a+b+c)/1.75
}

// Builds a deformed organic leaf sub-crown with outward-blended normals (fluffy
// foliage lighting without faceted triangles) and 3D ambient occlusion vertex colours.
function leafClump(cx,cy,cz,rx,ry,rz,detail,seed,crownRadius,hueShift=0){
 const g=new T.IcosahedronGeometry(1,detail)
 const p=g.attributes.position,n=g.attributes.normal
 const cols=[],lo=new T.Color(.30,.43,.50),mid=new T.Color(.74,.86,.68),hi=new T.Color(1.48,1.38,.86),col=new T.Color()
 for(let i=0;i<p.count;i++){
  const ux=p.getX(i),uy=p.getY(i),uz=p.getZ(i)
  const noise=fbm3(ux*1.45+cx,uy*1.45+cy,uz*1.45+cz,seed)
  const billow=1+.22*noise+.08*max(0,uy)
  // Slightly flatten undersides of leaf pads like real horizontal bough layers.
  const sy=uy<0?ry*.76:ry*1.04
  const vx=cx+ux*rx*billow,vy=cy+uy*sy*billow,vz=cz+uz*rz*billow
  p.setXYZ(i,vx,vy,vz)
  // Blend 62% crown-dome normal with 38% local clump normal for lush volume shading.
  const domeLen=sqrt(vx*vx+vy*vy+vz*vz)||1
  let nx=ux*.38+(vx/domeLen)*.62,ny=uy*.44+(vy/domeLen)*.56+.12,nz=uz*.38+(vz/domeLen)*.62
  const nl=sqrt(nx*nx+ny*ny+nz*nz)||1
  n.setXYZ(i,nx/nl,ny/nl,nz/nl)
  // 3D ambient occlusion: bright on upper/outer crown shell, deep cool shadow inside & underneath.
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

// Broadleaf oak / sycamore: asymmetric multi-bough crown with real skylight pockets
// between lower spreading limbs and the sunlit upper dome (~1,280 tris).
export function canopy(){
 const specs=[
  // Lower spreading bough pads (wide, with skylight gaps between them)
  [.72,-.28,.16, .54,.38,.50, 1.1,-.4],
  [-.68,-.24,.24, .52,.37,.48, 2.3,.3],
  [.14,-.26,-.70, .50,.36,.52, 3.7,.1],
  [-.18,-.30,.66, .48,.35,.48, 4.9,-.2],
  [.56,-.16,-.48, .44,.34,.44, 6.1,.5],
  [-.54,-.18,-.44, .46,.34,.45, 7.4,-.3],
  // Mid-crown billowing bough clusters
  [.44,.14,.38, .52,.42,.48, 8.8,.2],
  [-.46,.18,-.12, .54,.44,.50, 10.1,-.1],
  [.10,.16,.52, .46,.40,.46, 11.5,.4],
  [.32,.22,-.42, .48,.40,.46, 12.9,-.4],
  [-.26,.12,.44, .44,.38,.44, 14.2,.1],
  [0,.04,0, .58,.44,.58, 15.6,0],
  // Sunlit upper crown & asymmetric leader tufts
  [-.10,.56,.06, .56,.44,.54, 17.0,.3],
  [.30,.48,.14, .44,.36,.42, 18.4,.6],
  [-.32,.44,-.22, .42,.36,.42, 19.8,-.2],
  [.04,.74,-.08, .40,.32,.38, 21.1,.5],
 ]
 return indexGeo(mergeGeometries(specs.map(([x,y,z,rx,ry,rz,s,h])=>leafClump(x,y,z,rx,ry,rz,1,s,1.08,h))))
}

// Distant >1.65km seamless silhouette twin (same crown volume & AO colours, sub-8px screen size)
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

// Alpine spruce / Douglas fir: 7 drooping whorled bough tiers with scalloped branch
// arms, upturned needle tips, natural lean, and deep interior AO (~640 tris).
export function pine(){
 const parts=[]
 const tiers=[
  // [baseY, radius, height, lobes, seed]
  [-.50, 1.12, .62, 7, 1.2],
  [-.16, .98,  .58, 7, 2.7],
  [.16,  .84,  .54, 6, 4.1],
  [.46,  .70,  .50, 6, 5.8],
  [.75,  .56,  .46, 5, 7.3],
  [1.02, .42,  .44, 5, 8.9],
  [1.28, .27,  .46, 4, 10.4],
 ]
 const lo=new T.Color(.28,.41,.50),mid=new T.Color(.64,.82,.68),hi=new T.Color(1.42,1.36,.88),col=new T.Color()
 tiers.forEach(([by,rad,h,lobes,seed],ti)=>{
  const segR=16,segY=3
  const g=new T.ConeGeometry(rad,h,segR,segY,false)
  g.translate(0,by+h*.5,0)
  const p=g.attributes.position, cols=[]
  for(let i=0;i<p.count;i++){
   let x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   const r=sqrt(x*x+z*z),a=Math.atan2(z,x)
   const rf=clamp(r/max(rad,.001),0,1.2)
   // Whorled spruce branch arms with jagged recesses between boughs.
   const whorl=1+.22*sin(a*lobes+seed)+.11*cos(a*(lobes*2+1)-seed*1.7)+.07*sin(a*13+ti*2.1)
   const nr=r*whorl*(1-.08*clamp((y-by)/h,0,1))
   if(r>1e-4){x=cos(a)*nr;z=sin(a)*nr}
   // Gravity droop along the branch + subtle upward curl at the needle tips.
   const droop=-.14*pow(rf,1.5)+.06*pow(rf,3.2)+.045*sin(a*lobes+seed)*rf
   y+=droop*h/.55
   // Slight organic trunk curve so trees don't look machine-lathed.
   x+=.035*sin(y*1.4+.4);z+=.025*cos(y*1.2)
   p.setXYZ(i,x,y,z)
  }
  g.computeVertexNormals()
  const n=g.attributes.normal
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   const rf=clamp(sqrt(x*x+z*z)/max(rad,.01),0,1.2)
   const tierFrac=ti/(tiers.length-1)
   // Soften cone normals outward/upward for plush needle clusters.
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
 // Slender spire leader at top
 const leader=new T.ConeGeometry(.13,.46,8,2)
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
 const lo=new T.Color(.28,.41,.50),mid=new T.Color(.64,.82,.68),hi=new T.Color(1.42,1.36,.88),col=new T.Color()
 tiers.forEach(([by,rad,h,lobes,seed],ti)=>{
  const g=new T.ConeGeometry(rad,h,9,1,false);g.translate(0,by+h*.5,0)
  const p=g.attributes.position,cols=[]
  for(let i=0;i<p.count;i++){
   let x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   const r=sqrt(x*x+z*z),a=Math.atan2(z,x),rf=clamp(r/max(rad,.01),0,1.2)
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

// Lombardy poplar / alpine cypress: 14 ascending flame-shaped spiraling foliage tufts
// hugging the central trunk and tapering to a windswept spire (~1,120 tris).
export function poplar(){
 const parts=[]
 for(let i=0;i<14;i++){
  const t=i/13
  const y=-.86+t*2.12
  // Flame silhouette: swells in lower-mid section, tapers gracefully to spire tip.
  const env=sin(clamp(t*.88+.10,0,1)*PI)
  const rad=.14+.34*pow(env,.75)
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
  const t=i/6,y=-.84+t*2.08,env=sin(clamp(t*.88+.10,0,1)*PI),rad=.16+.35*pow(env,.75)
  parts.push(leafClump(0,y,0,rad*.82,.38+.16*env,rad*.82,0,30+i*2.1,.52,0))
 }
 return indexGeo(mergeGeometries(parts))
}

// Flared wooden trunk with root buttresses and 3 forked primary limbs reaching up
// into the foliage crown (~132 tris). Sinks to y=-0.65 so slopes never expose gaps.
export function trunk(){
 const parts=[]
 const seg=10,rings=5
 const main=new T.CylinderGeometry(.075,.19,1.25,seg,rings,false)
 main.translate(0,-.025,0) // spans y = -0.65 .. +0.60
 const p=main.attributes.position
 for(let i=0;i<p.count;i++){
  let x=p.getX(i),y=p.getY(i),z=p.getZ(i)
  const a=Math.atan2(z,x),r=sqrt(x*x+z*z)
  // Root flare buttresses near ground (y < -0.25) + subtle organic trunk bend.
  const root=max(0,(-.22-y)/.43)
  const flute=1+root*root*(.38+.22*sin(a*4+.6))
  const bend=.035*sin((y+.6)*2.4)
  p.setXYZ(i,x*flute+bend,y,z*flute+.02*cos((y+.6)*2.1))
  if(r<1e-5)p.setX(i,bend)
 }
 main.computeVertexNormals()
 parts.push(main)
 // 3 forked primary limbs splitting out from upper trunk into the leaf canopy
 for(let b=0;b<3;b++){
  const ang=b*tau/3+.4,tilt=.46+(b%2)*.10,len=.68
  const limb=new T.CylinderGeometry(.028,.068,len,6,1)
  limb.translate(0,len*.5,0)
  limb.rotateZ(tilt)
  limb.rotateY(ang)
  limb.translate(.02,.44,0)
  parts.push(limb)
 }
 const g=mergeGeometries(parts)
 // Bake vertical AO + moss-at-root & canopy-shadow-at-top vertex colour onto bark.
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

// x, z: how hard and which way the wind is blowing. Shared by every plant.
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
  // Gusts roll across the land as waves moving downwind + fine branch tip flutter.
  float gust=.55+.45*sin(dot(at,dir)*.035-seconds*(1.2+force*.16));
  float flutter=sin(seconds*(2.3+force*.14)+at.x*.31+at.y*.23+position.y*2.4+position.x*1.7);
  float h=max(0.,position.y+.45);
  float push=(.25+force*.11)*${strength.toFixed(3)}*h;
  vec2 bend=dir*push*(gust+.35*flutter)+vec2(-dir.y,dir.x)*push*.28*flutter;
  // Fine individual leaf shimmer on outer crown
  transformed.y+=flutter*push*.10;
  vec2 ax=normalize(instanceMatrix[0].xz),az=normalize(instanceMatrix[2].xz);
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
uniform vec3 sunDir,sunCol,hor;
uniform vec2 surfWeather;
uniform float dusk,night;\n`+sh.fragmentShader
   .replace('#include <color_fragment>',`#include <color_fragment>
  // Procedural close-range leaf cluster dapple (fades out cleanly at distance).
  float leafDist=distance(cameraPosition,vLeafWorld);
  float leafNear=exp(-leafDist*.0024);
  float dapple=sin(vLeafWorld.x*3.7+vLeafWorld.y*4.3)*cos(vLeafWorld.z*3.9-vLeafWorld.y*2.9)
              +.5*sin(vLeafWorld.x*9.3-vLeafWorld.z*8.7+vLeafWorld.y*7.1);
  diffuseColor.rgb*=1.+.13*dapple*leafNear;
  // Winter snowfall accumulation on upper sunlit boughs!
  if(surfWeather.x>.01){
   float boughTop=smoothstep(.68,1.18,dot(diffuseColor.rgb,vec3(.333))+.08*dapple);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.96,1.),clamp(boughTop*surfWeather.x*.88,0.,.92));
  }`)
   .replace('#include <opaque_fragment>',`
  // Sunlit subsurface translucency: backlit tree crowns glow warm emerald-gold.
  vec3 viewRay=normalize(vLeafWorld-cameraPosition);
  float backlit=pow(max(0.,dot(viewRay,sunDir)),3.2)*smoothstep(-.05,.18,sunDir.y);
  float outerCrown= smoothstep(.55,1.25,dot(diffuseColor.rgb,vec3(.33)));
  outgoingLight+=diffuseColor.rgb*sunCol*vec3(.85,1.05,.42)*backlit*outerCrown*(.62+.45*dusk)*(1.-night)*(1.-surfWeather.x*.5);
  #include <opaque_fragment>`)
  }
 }
 return material
}

// Rich PBR foliage & bark material factories.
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
  float furrow=sin(atan(vBarkPos.z,vBarkPos.x)*14.+vBarkPos.y*9.)*.5+.5;
  float grain=sin(vBarkPos.y*34.+furrow*3.2)*.5+.5;
  diffuseColor.rgb*=.84+.26*furrow*.7+.10*grain;`)
 }
 return mat
}

// Shared depth material cache so all 75 forest InstancedMeshes share ONE compiled shadow shader!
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

// Grass tufts and wildflowers in a ring around the aircraft when flying low.
export function createMeadow(scene,height,time,blocked,shadows){
 const blade=new T.BufferGeometry(),v=[],cols=[]
 const baseC=new T.Color(.52,.66,.46),tipC=new T.Color(1.28,1.32,.78),c=new T.Color()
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
 const GRASS=6000,FLOWER=1600
 const grass=new T.InstancedMesh(blade,swaying(new T.MeshLambertMaterial({vertexColors:true}),time,.32),GRASS)
 const flowers=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),swaying(new T.MeshLambertMaterial(),time,.26),FLOWER)
 grass.frustumCulled=flowers.frustumCulled=false;grass.receiveShadow=true
 scene.add(grass,flowers)
 const CELL=40,R=6,d=new T.Object3D(),col=new T.Color()
 const petals=[0xfff6e0,0xffd84d,0xff8fa3,0xb9a2ff,0xff7043,0x7fd8ff]
 let last=''
 return (x,z,agl,enabled)=>{
  grass.visible=flowers.visible=enabled&&agl<185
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
    if(h<8||h>430||blocked(px,pz))continue
    const meadow=rnd()<.34
    for(let j=0;j<7&&g<GRASS;j++){
     const tx=px+(rnd()-.5)*14,tz=pz+(rnd()-.5)*14,size=.8+rnd()*1.15
     d.position.set(tx,height(tx,tz)-.08,tz);d.rotation.set(0,rnd()*tau,0);d.scale.set(size,size*(.85+rnd()*.35),size);d.updateMatrix()
     grass.setMatrixAt(g,d.matrix);grass.setColorAt(g++,col.setHSL(.23+rnd()*.07,.54,.38+rnd()*.14))
    }
    if(!meadow)continue
    const hue=petals[floor(rnd()*petals.length)]
    for(let j=0;j<8&&f<FLOWER;j++){
     const tx=px+(rnd()-.5)*11,tz=pz+(rnd()-.5)*11
     d.position.set(tx,height(tx,tz)+1+rnd()*.55,tz);d.scale.set(.30,.20,.30);d.updateMatrix()
     flowers.setMatrixAt(f,d.matrix);flowers.setColorAt(f++,col.setHex(hue))
    }
   }
  }
  for(const [m,n] of [[grass,g],[flowers,f]]){
   m.count=n;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true
  }
 }
}

// Shared windmill materials & batched geometries (cuts 10 windmills from 400 meshes -> 50 meshes!)
let wmProto=null
export function windmill(x,y,z){
 if(!wmProto){
  const tower=new T.Group(),rotor=new T.Group()
  const mat=(color,flat,rough=.88)=>new T.MeshStandardMaterial({color,roughness:rough,flatShading:!!flat})
  const stone=mat(0xf2e4c6),baseM=mat(0x9e907c),red=mat(0xb8462c,true,.76),wood=mat(0x63432c),cloth=mat(0xfff5de,false,.92),winM=mat(0x284356,false,.35)
  const add=(geo,m,px,py,pz,parent=tower)=>{const o=new T.Mesh(geo,m);o.position.set(px,py,pz);o.castShadow=o.receiveShadow=true;parent.add(o);return o}
  add(new T.CylinderGeometry(9,15,54,16),stone,0,27,0)
  add(new T.CylinderGeometry(15.6,16.4,6,16),baseM,0,3,0)
  add(new T.CylinderGeometry(10.8,10.8,2.2,16),wood,0,54.5,0)
  add(new T.ConeGeometry(12.2,17.5,16),red,0,62.5,0)
  add(new T.BoxGeometry(5,9,1.2),wood,0,10,-14)
  for(const py of [22,38])add(new T.BoxGeometry(3.2,4.2,1),winM,0,py,-13.4+py*.11)
  batchStaticMeshes(tower)

  add(new T.CylinderGeometry(2.1,2.1,6.4,12),wood,0,0,1,rotor).rotation.x=PI/2
  for(let b=0;b<4;b++){
   const arm=new T.Group();arm.rotation.z=b*PI/2;rotor.add(arm)
   add(new T.BoxGeometry(1.1,42,.85),wood,0,21,-2,arm)
   add(new T.BoxGeometry(9.2,30,.28),cloth,5.1,25,-2,arm)
   for(let k=0;k<6;k++)add(new T.BoxGeometry(9.8,.5,.6),wood,5.1,11+k*5.8,-2.1,arm)
  }
  batchStaticMeshes(rotor)
  wmProto={tower,rotor}
 }
 const group=wmProto.tower.clone(true)
 group.position.set(x,y-2,z)
 const rotor=wmProto.rotor.clone(true)
 rotor.position.set(0,52,-14)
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
 return ()=>{} // 100% GPU animated — 0.00ms CPU per frame!
}

export function createSkyLife(scene){
 const balloons=[]
 const hues=[[0xe4572e,0xfff1c9],[0x2e86ab,0xfff1c9],[0xf2a541,0x7a3e65],[0x4f9d69,0xf7e1a0]]
 const burnerMat=new T.MeshBasicMaterial({color:0xffaa38})
 ;[[300,260,-4300],[1700,420,-5600],[-900,520,-2300],[1500,330,-1500]].forEach(([x,y,z],i)=>{
  const g=new T.Group(),geo=new T.SphereGeometry(19,28,20).toNonIndexed()
  const p=geo.attributes.position,c=[],a=new T.Color(hues[i][0]),b=new T.Color(hues[i][1])
  for(let k=0;k<p.count;k+=3){
   const mx=(p.getX(k)+p.getX(k+1)+p.getX(k+2))/3,mz=(p.getZ(k)+p.getZ(k+1)+p.getZ(k+2))/3
   const col=floor((Math.atan2(mz,mx)+PI)/tau*14)%2?a:b
   for(let j=0;j<3;j++){
    const yy=p.getY(k+j)
    if(yy<0){const f=1-.6*(yy/19)**2;p.setX(k+j,p.getX(k+j)*f);p.setZ(k+j,p.getZ(k+j)*f);p.setY(k+j,yy*1.3)}
    c.push(col.r,col.g,col.b)
   }
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(c,3));geo.computeVertexNormals()
  const bag=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.7}))
  const basket=new T.Mesh(new T.BoxGeometry(6,5,6),new T.MeshStandardMaterial({color:0x7a5230,roughness:.9}))
  const burner=new T.Mesh(new T.SphereGeometry(1.4,10,8),burnerMat)
  basket.position.y=-33;burner.position.y=-26.5;g.add(bag,burner,basket);scene.add(g);balloons.push({g,burner,x,y,z})
 })
 const wingL=new T.BufferGeometry()
 wingL.setAttribute('position',new T.Float32BufferAttribute([
  0,0,-.65, 0,0,.55, 1.35,.12,-.10,
  1.35,.12,-.10, 0,0,.55, 1.20,.08,.45,
  1.35,.12,-.10, 1.20,.08,.45, 2.75,-.06,.35
 ],3))
 wingL.computeVertexNormals()
 const wingR=wingL.clone();wingR.scale(-1,1,1)
 const birdMat=new T.MeshStandardMaterial({color:0xf7f7f2,roughness:.7,side:T.DoubleSide})
 // 2 InstancedMeshes instead of 72 individual bird wing Meshes!
 const BIRD_N=36
 const birdsL=new T.InstancedMesh(wingL,birdMat,BIRD_N)
 const birdsR=new T.InstancedMesh(wingR,birdMat,BIRD_N)
 birdsL.frustumCulled=birdsR.frustumCulled=false
 scene.add(birdsL,birdsR)
 const birdDummy=new T.Object3D(),wingQ=new T.Quaternion(),flapEu=new T.Euler()
 const homes=[[865,170,-4700],[-300,120,-3300],[1500,230,-1800]]
 return (t,px,pz,L)=>{
  const wrap=(v,c)=>v-L*Math.round((v-c)/L)
  for(const [i,b] of balloons.entries()){
   b.g.position.set(wrap(b.x+sin(t*.02+b.z)*120,px),b.y+sin(t*.23+b.x)*9,wrap(b.z,pz))
   b.burner.visible=sin(t*1.7+i*2.1)>.35
  }
  for(let i=0;i<BIRD_N;i++){
   const flock=i%3,n=floor(i/3)
   const [x,y,z]=homes[flock],a=t*.11*(flock%2?-1:1)+flock*2
   const lag=n*.035,side=(n%2?1:-1)*((n+1)>>1)*5,rad=260+side
   const bx=wrap(x+cos(a-lag*(flock%2?-1:1))*rad,px)
   const by=y+sin(t*.5+n)*3
   const bz=wrap(z+sin(a-lag*(flock%2?-1:1))*rad,pz)
   const yaw=flock%2?PI-a:-a
   const flap=sin(t*7+n*1.3)*.52
   birdDummy.position.set(bx,by,bz)
   birdDummy.scale.set(1,1,1)
   birdDummy.rotation.set(0,yaw,flap,'YXZ');birdDummy.updateMatrix();birdsL.setMatrixAt(i,birdDummy.matrix)
   birdDummy.rotation.set(0,yaw,-flap,'YXZ');birdDummy.updateMatrix();birdsR.setMatrixAt(i,birdDummy.matrix)
  }
  birdsL.instanceMatrix.needsUpdate=birdsR.instanceMatrix.needsUpdate=true
 }
}
