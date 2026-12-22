// Authentic Bangladeshi Delta Flora, Sky Wildlife & River/Beel Underwater Life:
// - 8 recognizable Bengal tree & plant species built on 6 GPU-instanced single-draw archetypes
//   (Bot/Banyan with aerial jhuri prop roots, Aam/Mango, Kathal/Jackfruit, curved Narkel/Coconut palm,
//   slender Supari/Betel palm, clumping Bansh-jhar/Bamboo grove, and broad-leaf Kola/Banana cluster)
// - Sculpted with 3D Perlin ImprovedNoise, merged bark+foliage attribute (zero separate trunk draw pass!),
//   solar/Jochna-lunar backlit leaf translucency, and Near/Far LOD meshes
// - Floodplain kashful & meadow tufts, river egrets (bok), Brahminy kites (shankhachil), balloons & river fish.
import * as T from 'three'
import {mergeGeometries,mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {ImprovedNoise} from 'three/examples/jsm/math/ImprovedNoise.js'
import {skyUniforms} from './daycycle.js'
import {batchStaticMeshes} from './batch.js'

const {sin,cos,PI,abs,max,min,floor,sqrt,pow,atan2,hypot}=Math,tau=PI*2
const clamp=(x,a=0,b=1)=>max(a,min(b,x))
const perlin=new ImprovedNoise()

export const surfaceWeatherUniform={value:new T.Vector2(0,0)}
export const windUniform={value:new T.Vector2(0,1)}

function pfbm(x,y,z,seed=0){
 return (
  perlin.noise(x+seed,y+seed*.7,z-seed*.4)*.58+
  perlin.noise(x*2.15-seed*.5,y*2.15+seed,z*2.15)*.29+
  perlin.noise(x*4.4+seed*1.3,y*4.4,z*4.4-seed)*.13
 )
}

function finalizeGeo(g){
 const clean=g.index?g.toNonIndexed():g
 clean.deleteAttribute('uv')
 if(!clean.attributes.normal)clean.computeVertexNormals()
 const idx=mergeVertices(clean,1e-3)
 idx.computeBoundingSphere()
 return idx
}

function tagPart(g,partVal,colorFn){
 const clean=g.index?g.toNonIndexed():g
 clean.deleteAttribute('uv')
 if(!clean.attributes.normal)clean.computeVertexNormals()
 const p=clean.attributes.position,cnt=p.count
 const cols=new Float32Array(cnt*3),parts=new Float32Array(cnt)
 const c=new T.Color()
 for(let i=0;i<cnt;i++){
  colorFn(c,p.getX(i),p.getY(i),p.getZ(i),i)
  cols[i*3]=c.r;cols[i*3+1]=c.g;cols[i*3+2]=c.b
  parts[i]=partVal
 }
 clean.setAttribute('color',new T.Float32BufferAttribute(cols,3))
 clean.setAttribute('aPart',new T.Float32BufferAttribute(parts,1))
 return clean
}

// Organic Perlin-sculpted tropical foliage lobe (flat-skirted underside + sun-catching upper dome)
function tropicalLobe(cx,cy,cz,rx,ry,rz,detail,seed,crownR,hueShift=0){
 const base=new T.IcosahedronGeometry(1,detail)
 const g=base.index?base.toNonIndexed():base
 g.deleteAttribute('uv')
 const p=g.attributes.position,n=g.attributes.normal
 const cnt=p.count
 const cols=new Float32Array(cnt*3),parts=new Float32Array(cnt)
 const lo=new T.Color(.19,.33,.28),mid=new T.Color(.64,.84,.58),hi=new T.Color(1.36,1.38,.78),col=new T.Color()
 for(let i=0;i<cnt;i++){
  const ux=p.getX(i),uy=p.getY(i),uz=p.getZ(i)
  const nz=pfbm(ux*1.35+cx*.7,uy*1.35+cy*.7,uz*1.35+cz*.7,seed)
  const billow=1+.26*nz+.09*max(0,uy)
  // Tropical broadleaf canopies flatten slightly underneath into shady bough tiers
  const sy=uy<0?ry*.62:ry*1.04
  const vx=cx+ux*rx*billow,vy=cy+uy*sy*billow,vz=cz+uz*rz*billow
  p.setXYZ(i,vx,vy,vz)
  const dLen=hypot(vx,vy-.45,vz)||1
  let nx=ux*.34+(vx/dLen)*.66,ny=uy*.40+((vy-.45)/dLen)*.60+.14,nzN=uz*.34+(vz/dLen)*.66
  const nl=hypot(nx,ny,nzN)||1
  n.setXYZ(i,nx/nl,ny/nl,nzN/nl)

  const shell=clamp(hypot(vx,vz)/max(crownR,.01),0,1.15)
  const h01=clamp((vy-.18)/(crownR*1.35),0,1)
  const localTop=clamp(uy*.5+.54,0,1)
  const light=clamp(h01*.48+shell*.24+localTop*.30+.07*nz,0,1)
  if(light<.48)col.copy(lo).lerp(mid,light/.48)
  else col.copy(mid).lerp(hi,(light-.48)/.52)
  col.r*=1+hueShift*.14;col.g*=1-abs(hueShift)*.03;col.b*=1-hueShift*.10
  cols[i*3]=col.r;cols[i*3+1]=col.g;cols[i*3+2]=col.b
  parts[i]=1
 }
 g.setAttribute('color',new T.Float32BufferAttribute(cols,3))
 g.setAttribute('aPart',new T.Float32BufferAttribute(parts,1))
 return g
}

// Sculpted V-folded arching pinnate palm frond (used for Narkel/Coconut & Supari/Betel palms)
function palmFrond({ox=0,oy=1,oz=0,yaw=0,len=.72,width=.16,lift=.26,droop=.42,segs=4,bright=1}){
 const pos=[],cols=[],parts=[]
 const baseC=new T.Color(.34*bright,.58*bright,.28*bright)
 const tipC=new T.Color(1.08*bright,1.22*bright,.62*bright),c=new T.Color()
 const cy=cos(yaw),sy=sin(yaw)
 const pt=(t,side)=>{
  const r=t*len
  const y=oy+lift*sin(t*PI*.68)-droop*t*t
  const w=width*sin(clamp(t*.88+.08,0,1)*PI)*(1-.22*t)
  const fold=-abs(side)*w*.34
  const lx=r,lz=side*w
  return [ox+lx*cy-lz*sy,y+fold,oz+lx*sy+lz*cy]
 }
 for(let s=0;s<segs;s++){
  const t0=s/segs,t1=(s+1)/segs
  const c0=pt(t0,0),c1=pt(t1,0)
  const l0=pt(t0,-1),l1=pt(t1,-1),r0=pt(t0,1),r1=pt(t1,1)
  const pushTri=(a,b,d,ta,tb,td)=>{
   pos.push(...a,...b,...d)
   for(const t of [ta,tb,td]){
    c.copy(baseC).lerp(tipC,t)
    cols.push(c.r,c.g,c.b)
    parts.push(1)
   }
  }
  pushTri(c0,l0,c1,t0,t0*.9,t1)
  pushTri(c1,l0,l1,t1,t0*.9,t1*.9)
  pushTri(c0,c1,r0,t0,t1,t0*.9)
  pushTri(c1,r1,r0,t1,t1*.9,t0*.9)
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 g.setAttribute('color',new T.Float32BufferAttribute(cols,3))
 g.setAttribute('aPart',new T.Float32BufferAttribute(parts,1))
 g.computeVertexNormals()
 return g
}

// 1. BOT GACH (Giant Bangladeshi Banyan Tree — Ficus benghalensis):
// Wide multi-tiered umbrella crown + thick fluted trunk + descending aerial prop roots (jhuri)!
export function banyanTree(){
 const parts=[]
 const barkBase=new T.Color(.34,.28,.23),barkMid=new T.Color(.52,.44,.37),barkShade=new T.Color(.24,.20,.17)
 // Fluted central banyan trunk (sunk to y=-0.30 so zero floating on uneven banks)
 const trk=new T.CylinderGeometry(.11,.24,.82,9,3,false)
 trk.translate(0,.11,0)
 const tp=trk.attributes.position
 for(let i=0;i<tp.count;i++){
  const x=tp.getX(i),y=tp.getY(i),z=tp.getZ(i),a=atan2(z,x)
  const flare=1+max(0,(.22-y)/.52)**2*(.44+.24*sin(a*5+.5))
  tp.setXYZ(i,x*flare,y,z*flare)
 }
 trk.computeVertexNormals()
 parts.push(tagPart(trk,0,(c,x,y)=>{
  c.copy(barkBase).lerp(barkMid,clamp((y+.25)/.45)).lerp(barkShade,clamp((y-.25)/.35)*.6)
 }))
 // 5 spreading horizontal boughs + 7 iconic vertical aerial prop roots (bot-er jhuri)!
 for(let b=0;b<5;b++){
  const a=b*tau/5+.3,bx=cos(a)*.38,bz=sin(a)*.38
  const limb=new T.CylinderGeometry(.038,.082,.64,6,1)
  limb.translate(0,.32,0);limb.rotateZ(1.08);limb.rotateY(-a);limb.translate(0,.42,0)
  parts.push(tagPart(limb,0,c=>c.copy(barkMid).multiplyScalar(.82)))
 }
 for(let r=0;r<7;r++){
  const a=r*tau/7+.18,rad=.34+(r%3)*.12
  const rx=cos(a)*rad,rz=sin(a)*rad,h=.82+(r%2)*.08
  const root=new T.CylinderGeometry(.022,.034,h,5,1)
  root.translate(rx,h*.5-.28,rz)
  parts.push(tagPart(root,0,(c,x,y)=>c.copy(barkBase).lerp(barkMid,clamp((y+.25)/.6))))
 }
 // Wide spreading multi-layered banyan umbrella canopy
 const crowns=[
  [0,.68,0, .56,.30,.56, 1.4,0],
  [.58,.58,.14, .48,.26,.46, 2.7,-.2],
  [-.56,.58,.18, .48,.26,.46, 3.9,.2],
  [.12,.56,-.58, .46,.25,.48, 5.1,-.1],
  [-.14,.57,.56, .46,.25,.46, 6.4,.3],
  [.44,.62,-.42, .42,.24,.42, 7.8,-.3],
  [-.44,.62,-.40, .42,.24,.42, 9.2,.1],
  [.40,.64,.42, .40,.24,.40, 10.6,.2],
  [-.40,.63,.40, .40,.24,.40, 12.0,-.2],
  [.18,.84,-.08, .48,.26,.46, 13.5,.2],
  [-.16,.86,.10, .46,.26,.46, 15.1,.4],
 ]
 for(const [x,y,z,rx,ry,rz,s,h] of crowns)parts.push(tropicalLobe(x,y,z,rx,ry,rz,0,s,.96,h))
 return finalizeGeo(mergeGeometries(parts))
}

export function banyanTreeFar(){
 const parts=[]
 const bark=new T.Color(.38,.31,.26)
 const trk=new T.CylinderGeometry(.12,.24,.80,6,1)
 trk.translate(0,.10,0)
 parts.push(tagPart(trk,0,c=>c.copy(bark)))
 for(const [x,y,z,rx,ry,rz,s,h] of [
  [0,.66,0, .82,.34,.82, 1.4,0],
  [.44,.58,.24, .52,.26,.50, 3.9,.2],
  [-.44,.58,-.22, .52,.26,.50, 6.4,-.2],
  [0,.84,0, .56,.28,.56, 13.5,.3],
 ])parts.push(tropicalLobe(x,y,z,rx,ry,rz,0,s,.96,h))
 return finalizeGeo(mergeGeometries(parts))
}

// 2. AAM & KATHAL GACH (Tropical Mango & Jackfruit Broadleaf Trees):
// Sturdy root-flared forked trunk + lush dense layered dark-emerald & fresh-shoot crown lobes!
export function mangoJackTree(){
 const parts=[]
 const rootC=new T.Color(.32,.26,.20),barkC=new T.Color(.48,.38,.30),shadeC=new T.Color(.22,.18,.15)
 const trk=new T.CylinderGeometry(.065,.155,.78,8,3,false)
 trk.translate(0,.09,0)
 const tp=trk.attributes.position
 for(let i=0;i<tp.count;i++){
  const x=tp.getX(i),y=tp.getY(i),z=tp.getZ(i),a=atan2(z,x)
  const flare=1+max(0,(.15-y)/.45)**2*(.36+.18*sin(a*4+.4))
  const bend=.028*sin((y+.3)*3.1)
  tp.setXYZ(i,x*flare+bend,y,z*flare)
 }
 trk.computeVertexNormals()
 parts.push(tagPart(trk,0,(c,x,y)=>c.copy(rootC).lerp(barkC,clamp((y+.25)/.4)).lerp(shadeC,clamp((y-.2)/.35)*.65)))
 for(let b=0;b<3;b++){
  const a=b*tau/3+.5,limb=new T.CylinderGeometry(.028,.058,.44,5,1)
  limb.translate(0,.22,0);limb.rotateZ(.62);limb.rotateY(a);limb.translate(.02,.38,0)
  parts.push(tagPart(limb,0,c=>c.copy(shadeC)))
 }
 const lobes=[
  [0,.72,0, .44,.34,.44, 1, 2.1, 0],
  [.34,.60,.16, .34,.27,.33, 0, 3.8,-.2],
  [-.33,.61,.18, .34,.27,.33, 0, 5.4,.25],
  [.10,.59,-.34, .33,.26,.34, 0, 7.1,-.1],
  [-.12,.60,.33, .32,.26,.32, 0, 8.9,.15],
  [.26,.78,-.20, .32,.28,.31, 0, 10.7,.35],
  [-.24,.79,-.18, .32,.28,.31, 0, 12.4,-.2],
  [.04,.94,.03, .35,.28,.35, 0, 14.2,.45],
 ]
 for(const [x,y,z,rx,ry,rz,det,s,h] of lobes)parts.push(tropicalLobe(x,y,z,rx,ry,rz,det,s,.68,h))
 return finalizeGeo(mergeGeometries(parts))
}

export function mangoJackTreeFar(){
 const parts=[]
 const barkC=new T.Color(.38,.30,.24)
 const trk=new T.CylinderGeometry(.07,.15,.74,5,1)
 trk.translate(0,.09,0)
 parts.push(tagPart(trk,0,c=>c.copy(barkC)))
 for(const [x,y,z,rx,ry,rz,s,h] of [
  [0,.68,0, .54,.36,.54, 2.1,0],
  [.24,.64,.16, .36,.28,.36, 5.4,.2],
  [-.22,.76,-.14, .38,.30,.38, 10.7,-.1],
  [0,.92,0, .36,.28,.36, 14.2,.4],
 ])parts.push(tropicalLobe(x,y,z,rx,ry,rz,0,s,.68,h))
 return finalizeGeo(mergeGeometries(parts))
}

// 3. NARKEL GACH (Curved Bangladeshi Coconut Palm — Cocos nucifera):
// Leaning ringed palm trunk + green/golden coconuts + radiating double-whorl pinnate fronds!
export function coconutPalm(){
 const parts=[]
 const segY=7,segR=7
 const stem=new T.CylinderGeometry(.034,.082,1.48,segR,segY,false)
 stem.translate(0,.46,0)
 const sp=stem.attributes.position
 for(let i=0;i<sp.count;i++){
  const x=sp.getX(i),y=sp.getY(i),z=sp.getZ(i)
  const t=clamp((y+.28)/1.48,0,1)
  const curve=.24*pow(t,1.68)
  const flare=1+max(0,(.05-t)*3.2)**2*.35
  sp.setXYZ(i,x*flare+curve,y,z*flare+.03*sin(t*PI))
 }
 stem.computeVertexNormals()
 const palmLo=new T.Color(.42,.38,.33),palmHi=new T.Color(.64,.59,.52)
 parts.push(tagPart(stem,.25,(c,x,y)=>c.copy(palmLo).lerp(palmHi,clamp((y+.2)/1.3))))
 // Cluster of green-gold coconuts (dab) right under crown at (0.24, 1.15, 0)
 for(let k=0;k<3;k++){
  const a=k*tau/3+.4,nut=new T.IcosahedronGeometry(.048,0)
  nut.translate(.24+cos(a)*.048,1.14,sin(a)*.048)
  parts.push(tagPart(nut,1,c=>c.setRGB(.48,.62,.20)))
 }
 // 6 outer sweeping fronds + 4 upper ascending fronds
 for(let f=0;f<6;f++){
  const yaw=f*tau/6+.15
  parts.push(palmFrond({ox:.24,oy:1.19,oz:0,yaw,len:.58,width:.14,lift:.18,droop:.36,segs:4,bright:.96}))
 }
 for(let f=0;f<4;f++){
  const yaw=f*tau/4+.52
  parts.push(palmFrond({ox:.24,oy:1.21,oz:0,yaw,len:.48,width:.12,lift:.30,droop:.18,segs:3,bright:1.08}))
 }
 return finalizeGeo(mergeGeometries(parts))
}

export function coconutPalmFar(){
 const parts=[]
 const stem=new T.CylinderGeometry(.036,.082,1.46,5,3,false)
 stem.translate(0,.45,0)
 const sp=stem.attributes.position
 for(let i=0;i<sp.count;i++){
  const t=clamp((sp.getY(i)+.28)/1.46,0,1)
  sp.setX(i,sp.getX(i)+.24*pow(t,1.68))
 }
 stem.computeVertexNormals()
 parts.push(tagPart(stem,.25,c=>c.setRGB(.52,.48,.42)))
 for(let f=0;f<5;f++){
  parts.push(palmFrond({ox:.24,oy:1.19,oz:0,yaw:f*tau/5,len:.58,width:.16,lift:.20,droop:.32,segs:2,bright:1}))
 }
 return finalizeGeo(mergeGeometries(parts))
}

// 4. SUPARI GACH (Tall Slender Betel-Nut / Areca Palm — Areca catechu):
// Arrow-straight ultra-slender pale-ringed trunk + green crownshaft + compact uplifted frond plume!
export function betelPalm(){
 const parts=[]
 const stem=new T.CylinderGeometry(.022,.038,1.46,6,3,false)
 stem.translate(0,.45,0)
 const paleLo=new T.Color(.55,.56,.50),paleHi=new T.Color(.74,.75,.68)
 parts.push(tagPart(stem,.25,(c,x,y)=>c.copy(paleLo).lerp(paleHi,clamp((y+.2)/1.3))))
 // Smooth emerald crownshaft at top of trunk
 const shaft=new T.CylinderGeometry(.028,.024,.18,6,1)
 shaft.translate(0,1.24,0)
 parts.push(tagPart(shaft,1,c=>c.setRGB(.34,.66,.26)))
 for(let f=0;f<7;f++){
  const yaw=f*tau/7+(f%2)*.12
  const upper=f%2===0
  parts.push(palmFrond({
   ox:0,oy:1.31,oz:0,yaw,
   len:upper?.33:.38,width:.095,
   lift:upper?.24:.15,droop:upper?.11:.21,segs:3,bright:1.05,
  }))
 }
 return finalizeGeo(mergeGeometries(parts))
}

export function betelPalmFar(){
 const parts=[]
 const stem=new T.CylinderGeometry(.024,.040,1.46,4,1,false)
 stem.translate(0,.45,0)
 parts.push(tagPart(stem,.25,c=>c.setRGB(.64,.65,.58)))
 for(let f=0;f<4;f++){
  parts.push(palmFrond({ox:0,oy:1.30,oz:0,yaw:f*tau/4+.3,len:.37,width:.12,lift:.18,droop:.18,segs:2,bright:1.04}))
 }
 return finalizeGeo(mergeGeometries(parts))
}

// 5. BANSH-JHAR (Clumping Bangladeshi Bamboo Grove):
// Multi-stem golden-green segmented bamboo culms arching outward like a fountain + feathery leaf sprays!
export function bambooGrove(){
 const parts=[]
 const culmLo=new T.Color(.32,.48,.20),culmHi=new T.Color(.62,.72,.32)
 const N_CULMS=8
 for(let k=0;k<N_CULMS;k++){
  const ang=k*tau/N_CULMS+(k%2)*.22
  const baseR=.05+(k%3)*.035,arch=.32+(k%3)*.11,h=1.08+(k%3)*.11
  const culm=new T.CylinderGeometry(.012,.026,h,5,4,false)
  culm.translate(0,h*.5-.22,0)
  const cp=culm.attributes.position
  for(let i=0;i<cp.count;i++){
   const x=cp.getX(i),y=cp.getY(i),z=cp.getZ(i)
   const t=clamp((y+.22)/h,0,1)
   const rad=baseR+arch*pow(t,1.85)
   cp.setXYZ(i,x+cos(ang)*rad,y,z+sin(ang)*rad)
  }
  culm.computeVertexNormals()
  parts.push(tagPart(culm,.25,(c,x,y)=>c.copy(culmLo).lerp(culmHi,clamp((y+.2)/1.1))))
  // Airy bamboo foliage sprays along the upper arching culm
  for(const ft of [.68,.94]){
   const rad=baseR+arch*pow(ft,1.85),fy=-.22+h*ft-.04*ft*ft
   parts.push(tropicalLobe(cos(ang)*rad,fy,sin(ang)*rad,.22,.14,.22,0,20+k*2.3+ft,.65,.25))
  }
 }
 parts.push(tropicalLobe(0,.78,0,.30,.20,.30,0,41.2,.65,.35))
 return finalizeGeo(mergeGeometries(parts))
}

export function bambooGroveFar(){
 const parts=[]
 for(let k=0;k<4;k++){
  const ang=k*tau/4+.4,culm=new T.CylinderGeometry(.016,.03,1.12,4,2)
  culm.translate(0,.34,0)
  const cp=culm.attributes.position
  for(let i=0;i<cp.count;i++){
   const t=clamp((cp.getY(i)+.22)/1.12,0,1),rad=.06+.36*t*t
   cp.setXYZ(i,cp.getX(i)+cos(ang)*rad,cp.getY(i),cp.getZ(i)+sin(ang)*rad)
  }
  culm.computeVertexNormals()
  parts.push(tagPart(culm,.25,c=>c.setRGB(.46,.60,.26)))
 }
 for(const [x,y,z,rx,ry,rz,s] of [
  [0,.72,0, .48,.28,.48, 21.1],
  [.26,.86,.18, .32,.20,.32, 25.4],
  [-.26,.84,-.18, .32,.20,.32, 29.8],
 ])parts.push(tropicalLobe(x,y,z,rx,ry,rz,0,s,.65,.25))
 return finalizeGeo(mergeGeometries(parts))
}

// 6. KOLA GACH (Bangladeshi Banana Plant Cluster — Musa):
// Plump green pseudostem + offshoot sucker + broad paddle-shaped arching banana leaves!
export function bananaCluster(){
 const parts=[]
 const stemC=new T.Color(.42,.64,.26)
 const s1=new T.CylinderGeometry(.042,.068,.74,6,1)
 s1.translate(0,.15,0)
 parts.push(tagPart(s1,.25,c=>c.copy(stemC)))
 const s2=new T.CylinderGeometry(.028,.045,.52,5,1)
 s2.translate(.22,.04,.10)
 parts.push(tagPart(s2,.25,c=>c.copy(stemC).multiplyScalar(.92)))
 for(let f=0;f<6;f++){
  const yaw=f*tau/6+.2,upper=f%2===0
  parts.push(palmFrond({
   ox:0,oy:.50,oz:0,yaw,
   len:upper?.48:.56,width:.185,
   lift:upper?.28:.18,droop:upper?.18:.32,segs:3,bright:1.14,
  }))
 }
 for(let f=0;f<3;f++){
  parts.push(palmFrond({
   ox:.22,oy:.29,oz:.10,yaw:f*tau/3+.7,
   len:.34,width:.13,lift:.16,droop:.20,segs:2,bright:1.10,
  }))
 }
 return finalizeGeo(mergeGeometries(parts))
}

export function bananaClusterFar(){
 const parts=[]
 const s1=new T.CylinderGeometry(.045,.070,.72,5,1)
 s1.translate(0,.14,0)
 parts.push(tagPart(s1,.25,c=>c.setRGB(.42,.64,.26)))
 for(let f=0;f<5;f++){
  parts.push(palmFrond({ox:0,oy:.49,oz:0,yaw:f*tau/5,len:.52,width:.19,lift:.22,droop:.26,segs:2,bright:1.12}))
 }
 return finalizeGeo(mergeGeometries(parts))
}

export function swaying(material,time,strength,floraShader=false){
 material.onBeforeCompile=sh=>{
  sh.uniforms.seconds=time;sh.uniforms.windVec=windUniform
  if(floraShader){
   Object.assign(sh.uniforms,skyUniforms)
   sh.uniforms.surfWeather=surfaceWeatherUniform
  }
  const attrDecl=floraShader?'attribute float aPart;\nvarying float vPart;\nvarying vec3 vLeafWorld;\nvarying vec3 vBarkPos;\n':''
  sh.vertexShader=attrDecl+'uniform float seconds;uniform vec2 windVec;\n'+sh.vertexShader
  .replace('#include <color_vertex>',floraShader?`
   vPart=aPart;
   vBarkPos=position;
   #include <color_vertex>
   #if defined( USE_COLOR ) && defined( USE_INSTANCING_COLOR )
    if(aPart<.5)vColor.xyz=color.xyz;
   #endif
  `:'#include <color_vertex>')
  .replace('#include <begin_vertex>',`#include <begin_vertex>
 #ifdef USE_INSTANCING
  vec2 at=instanceMatrix[3].xz;
  float force=length(windVec);
  vec2 dir=windVec/max(force,.001);
  float gust=.55+.45*sin(dot(at,dir)*.035-seconds*(1.15+force*.15));
  float flutter=sin(seconds*(2.2+force*.14)+at.x*.31+at.y*.23+position.y*2.4+position.x*1.7);
  float h=max(0.,position.y);
  float flex=${floraShader?'(.32+.68*step(.5,aPart))':'1.0'};
  float push=(.24+force*.10)*${strength.toFixed(3)}*h*flex;
  vec2 bend=dir*push*(gust+.32*flutter)+vec2(-dir.y,dir.x)*push*.25*flutter;
  transformed.y+=flutter*push*.08*flex;
  vec2 ax=normalize(instanceMatrix[0].xz+vec2(1e-5,0.)),az=normalize(instanceMatrix[2].xz+vec2(0.,1e-5));
  transformed.x+=dot(bend,ax);transformed.z+=dot(bend,az);
 #endif`+(floraShader?`
 #ifdef USE_INSTANCING
  vLeafWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
 #else
  vLeafWorld=(modelMatrix*vec4(transformed,1.)).xyz;
 #endif`:''))

  if(floraShader){
   sh.fragmentShader=`varying float vPart;
varying vec3 vLeafWorld;
varying vec3 vBarkPos;
uniform vec3 sunDir,moonDir,sunCol,hor;
uniform vec2 surfWeather;
uniform float dusk,night;\n`+sh.fragmentShader
   .replace('#include <color_fragment>',`#include <color_fragment>
  if(vPart<.5){
   if(vPart>.12){
    // Horizontal growth rings & nodes for Coconut, Betel & Bamboo culms!
    float rings=.5+.5*sin(vBarkPos.y*52.);
    diffuseColor.rgb*=.85+.24*smoothstep(.25,.85,rings);
   }else{
    // Fissured tropical banyan/mango/jackfruit bark grain
    float furrow=.5+.5*sin(atan(vBarkPos.z,vBarkPos.x+1e-5)*12.+vBarkPos.y*9.);
    diffuseColor.rgb*=.84+.24*furrow;
   }
  }else{
   float leafDist=distance(cameraPosition,vLeafWorld);
   float leafNear=exp(-min(30.,leafDist*.0024));
   float dapple=sin(vLeafWorld.x*3.7+vLeafWorld.y*4.3)*cos(vLeafWorld.z*3.9-vLeafWorld.y*2.9)
               +.5*sin(vLeafWorld.x*9.1-vLeafWorld.z*8.5+vLeafWorld.y*6.9);
   diffuseColor.rgb*=1.+.12*dapple*leafNear;
   // Ground-bounce ambient occlusion near lower crown for natural light/shadow depth
   diffuseColor.rgb*=.88+.14*clamp(vBarkPos.y,0.,1.2);
   if(surfWeather.x>.01){
    float boughTop=smoothstep(.68,1.18,dot(diffuseColor.rgb,vec3(.333))+.08*dapple);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.96,1.),clamp(boughTop*surfWeather.x*.88,0.,.92));
   }
  }`)
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
  roughnessFactor=vPart<.5?.90:(.66-surfWeather.y*.22);`)
   .replace('#include <opaque_fragment>',`
  if(vPart>=.5){
   vec3 viewRay=normalize(vLeafWorld-cameraPosition+vec3(1e-5));
   float backlit=pow(max(1e-4,dot(viewRay,sunDir)),3.0)*smoothstep(-.05,.18,sunDir.y);
   float moonBacklit=pow(max(1e-4,dot(viewRay,moonDir)),2.8)*night;
   float outerCrown=smoothstep(.48,1.22,dot(diffuseColor.rgb,vec3(.33)));
   outgoingLight+=diffuseColor.rgb*sunCol*vec3(.86,1.08,.40)*backlit*outerCrown*(.64+.48*dusk)*(1.-night)*(1.-surfWeather.x*.5);
   outgoingLight+=(diffuseColor.rgb*.48+vec3(.18,.28,.44))*outerCrown*(.12+.36*moonBacklit)*night;
  }
  #include <opaque_fragment>`)
  }
 }
 return material
}

export function createFloraMaterial(time,strength=.042){
 return swaying(new T.MeshStandardMaterial({
  color:0xffffff,vertexColors:true,roughness:.70,metalness:0,side:T.DoubleSide,
 }),time,strength,true)
}

const depthMatCache=new Map()
export function swayShadow(mesh,time,strength){
 const key=strength.toFixed(4)
 let dm=depthMatCache.get(key)
 if(!dm){
  dm=swaying(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide}),time,strength,false)
  depthMatCache.set(key,dm)
 }
 mesh.customDepthMaterial=dm
 mesh.castShadow=true
}

// Floodplain Paddy Grass & Silvery-White Kashful Plumes along Riverbanks & Chars!
export function createMeadow(scene,height,time,blocked){
 const blade=new T.BufferGeometry(),v=[],cols=[]
 const baseC=new T.Color(.42,.62,.34),tipC=new T.Color(1.18,1.30,.72)
 for(let i=0;i<6;i++){
  const a=i*tau/6+.3,x=cos(a)*.36,z=sin(a)*.36,w=.12,lean=1.8+.25*(i%2),h=1+.35*((i*3)%3)/2
  v.push(x-w*sin(a),0,z+w*cos(a), x+w*sin(a),0,z-w*cos(a), x*lean,h,z*lean)
  cols.push(baseC.r,baseC.g,baseC.b, baseC.r,baseC.g,baseC.b, tipC.r,tipC.g,tipC.b)
 }
 blade.setAttribute('position',new T.Float32BufferAttribute(v,3))
 blade.setAttribute('normal',new T.Float32BufferAttribute(v.map((_,i)=>i%3===1?1:0),3))
 blade.setAttribute('color',new T.Float32BufferAttribute(cols,3))
 const GRASS=4200,KASH=1400
 const grass=new T.InstancedMesh(blade,swaying(new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),time,.30),GRASS)
 const kash=new T.InstancedMesh(new T.ConeGeometry(.22,.95,5),swaying(new T.MeshLambertMaterial(),time,.34),KASH)
 grass.frustumCulled=kash.frustumCulled=false;grass.receiveShadow=true
 scene.add(grass,kash)
 const CELL=42,R=5,d=new T.Object3D(),col=new T.Color()
 let last=''
 return (x,z,agl,enabled)=>{
  grass.visible=kash.visible=enabled&&agl<165
  if(!grass.visible)return
  const cx=floor(x/CELL),cz=floor(z/CELL),key=cx+','+cz
  if(key===last)return
  last=key
  let g=0,f=0
  for(let a=cx-R;a<=cx+R;a++)for(let b=cz-R;b<=cz+R;b++){
   let s=(Math.imul(a,73856093)^Math.imul(b,19349663))>>>0
   const rnd=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
   for(let k=0;k<5;k++){
    const px=(a+rnd())*CELL,pz=(b+rnd())*CELL,h=height(px,pz)
    if(h<.8||h>26||blocked(px,pz))continue
    const isCharBank=h<4.2
    for(let j=0;j<6&&g<GRASS;j++){
     const tx=px+(rnd()-.5)*14,tz=pz+(rnd()-.5)*14,ty=height(tx,tz)
     if(ty<.6||blocked(tx,tz))continue
     const size=.75+rnd()*1.05
     d.position.set(tx,ty-.08,tz);d.rotation.set(0,rnd()*tau,0);d.scale.set(size,size*(.85+rnd()*.35),size);d.updateMatrix()
     grass.setMatrixAt(g,d.matrix);grass.setColorAt(g++,col.setHSL(.25+rnd()*.06,.56,.34+rnd()*.14))
    }
    if(!isCharBank&&rnd()>.22)continue
    // Silvery-white Bangladeshi Kashful plumes swaying along riverbanks & char islands!
    for(let j=0;j<6&&f<KASH;j++){
     const tx=px+(rnd()-.5)*12,tz=pz+(rnd()-.5)*12,ty=height(tx,tz)
     if(ty<.6||blocked(tx,tz))continue
     d.position.set(tx,ty+1.05+rnd()*.45,tz);d.rotation.set((rnd()-.5)*.2,rnd()*tau,(rnd()-.5)*.2)
     d.scale.set(.75+rnd()*.4,.85+rnd()*.45,.75+rnd()*.4);d.updateMatrix()
     kash.setMatrixAt(f,d.matrix)
     kash.setColorAt(f++,col.setHex(isCharBank?0xf7f5ee:(rnd()<.5?0xffd54f:0xfaf6eb)))
    }
   }
  }
  for(const [m,n] of [[grass,g],[kash,f]]){
   m.count=n;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true
  }
 }
}

export function createSmoke(parent,sources,time){
 if(!sources.length)return ()=>{}
 const PER=6,total=sources.length*PER
 const baseGeo=finalizeGeo(new T.IcosahedronGeometry(1,0))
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
 const mat=new T.MeshLambertMaterial({color:0xf2eee8,transparent:true,opacity:.20,depthWrite:false})
 mat.onBeforeCompile=sh=>{
  sh.uniforms.seconds=time;sh.uniforms.windVec=windUniform
  sh.vertexShader=`attribute vec3 aOrigin;attribute vec2 aPhase;uniform float seconds;uniform vec2 windVec;\n`
   +sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    float age=fract(seconds*.10+aPhase.x);
    float sz=(.55+age*2.1)*min(1.,(1.-age)*2.5);
    transformed=transformed*max(sz,.01)+aOrigin+vec3(
     age*age*(3.5+windVec.y*2.6)+sin(age*8.+aPhase.y)*.8,
     age*18.,
     age*age*windVec.x*2.6
    );`)
 }
 const mesh=new T.Mesh(instGeo,mat)
 mesh.frustumCulled=false;parent.add(mesh)
 return ()=>{}
}

// Sky Life: 8 Hot Air Balloons + 84 Articulated 3D Birds (White River Egrets / Bok & Brahminy Kites / Chil)!
export function createSkyLife(scene){
 const balloons=[]
 const palettes=[
  [0x006a4e,0xf42a41,0xfff3d1], // Bangladesh green & crimson accent
  [0x1f78b4,0xfff6e5,0x38b2ac],
  [0xe44d2e,0xfff3d1,0xf4a236],
  [0x2f8f5b,0xf9e7b2,0xe05a47],
  [0xf29f38,0x6b2d5c,0xffe8a3],
  [0x0081a7,0xfdfcdc,0xf07167],
  [0xd95d39,0x202c59,0xf4d35e],
  [0xbc4749,0xf2e8cf,0x386641],
 ]
 const cableMat=new T.MeshStandardMaterial({color:0x4a5058,metalness:.65,roughness:.4})
 const wickerMat=new T.MeshStandardMaterial({color:0x8a5a32,roughness:.88})
 const leatherMat=new T.MeshStandardMaterial({color:0x472b18,roughness:.72})
 const flameOuterMat=new T.MeshBasicMaterial({color:0xff9429})
 const flameCoreMat=new T.MeshBasicMaterial({color:0xfff6c4})

 const balloonSpots=[
  [260,210,-4200],[-780,260,-2850],[1580,340,-5400],[-1350,380,-4900],
  [1420,270,-1550],[-480,520,-6800],[950,680,-8200],[420,1080,-3600],
 ]

 balloonSpots.forEach(([x,y,z],i)=>{
  const g=new T.Group()
  const R=20,GORES=24,RINGS=18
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
    const ang=atan2(vz,vx),puff=1+.034*abs(sin(ang*GORES*.5))
    vx*=puff;vz*=puff
    if(vy<0){
     const t=clamp(-vy/R,0,1),taper=max(.22,1-.74*pow(t,1.55))
     vx*=taper;vz*=taper;vy*=1.34
    }else vy*=1.04
    p.setXYZ(k+j,vx,vy,vz)
    cols.push(triCol.r,triCol.g,triCol.b)
   }
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(cols,3))
  geo.computeVertexNormals()
  const bag=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.64,side:T.DoubleSide}))

  const staticParts=new T.Group()
  const skirt=new T.Mesh(new T.CylinderGeometry(4.5,4.2,2.2,16,1,true),new T.MeshStandardMaterial({color:palettes[i][0],roughness:.75,side:T.DoubleSide}))
  skirt.position.y=-26.6;staticParts.add(skirt)
  const bx=5.4,bh=4.4,by=-35.2
  const floorM=new T.Mesh(new T.BoxGeometry(bx,.45,bx),leatherMat);floorM.position.y=by-bh*.5;staticParts.add(floorM)
  for(const [wx,wz,ww,wd] of [[0,bx*.5,bx,.42],[0,-bx*.5,bx,.42],[bx*.5,0,.42,bx],[-bx*.5,0,.42,bx]]){
   const wall=new T.Mesh(new T.BoxGeometry(ww,bh,wd),wickerMat)
   wall.position.set(wx,by,wz);staticParts.add(wall)
   const rim=new T.Mesh(new T.BoxGeometry(ww+.25,.55,wd+.25),leatherMat)
   rim.position.set(wx,by+bh*.5,wz);staticParts.add(rim)
  }
  const frame=new T.Mesh(new T.BoxGeometry(2.4,.28,2.4),cableMat);frame.position.y=-30.2;staticParts.add(frame)
  for(const sx of [-1,1])for(const sz of [-1,1]){
   const p1=new T.Vector3(sx*2.4,by+bh*.5,sz*2.4),p2=new T.Vector3(sx*4.1,-26.4,sz*4.1)
   const d=p2.clone().sub(p1),mid=p1.clone().lerp(p2,.5)
   const cab=new T.Mesh(new T.CylinderGeometry(.07,.07,d.length(),5),cableMat)
   cab.position.copy(mid);cab.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize())
   staticParts.add(cab)
  }
  batchStaticMeshes(staticParts)

  const burner=new T.Group();burner.position.y=-29.2
  burner.add(new T.Mesh(new T.ConeGeometry(1.15,3.2,8),flameOuterMat))
  const f2=new T.Mesh(new T.ConeGeometry(.62,2.1,6),flameCoreMat);f2.position.y=-.3;burner.add(f2)

  g.add(bag,staticParts,burner)
  scene.add(g)
  balloons.push({g,burner,x,y,z,sp:.014+(i%4)*.004,ph:i*1.37})
 })

 const bodyParts=[]
 const torso=new T.SphereGeometry(.32,8,6);torso.deleteAttribute('uv');torso.scale(.72,.68,2.15);bodyParts.push(torso)
 const headG=new T.SphereGeometry(.19,7,5);headG.deleteAttribute('uv');headG.translate(0,.08,-.72);bodyParts.push(headG)
 const beak=new T.ConeGeometry(.07,.34,5);beak.deleteAttribute('uv');beak.rotateX(-PI/2);beak.translate(0,.06,-.98);bodyParts.push(beak)
 const tail=new T.ConeGeometry(.34,.68,5);tail.deleteAttribute('uv');tail.scale(1,.16,1);tail.rotateX(-PI/2);tail.translate(0,.03,.92);bodyParts.push(tail)
 const birdBodyGeo=finalizeGeo(mergeGeometries(bodyParts))

 const wingL=new T.BufferGeometry()
 wingL.setAttribute('position',new T.Float32BufferAttribute([
  0,.04,-.42,  0,.01,.36,  1.25,.16,-.18,
  1.25,.16,-.18,  0,.01,.36,  1.15,.10,.32,
  1.25,.16,-.18,  1.15,.10,.32,  2.65,-.04,.24,
  1.25,.16,-.18,  2.65,-.04,.24,  2.35,.04,-.06,
 ],3))
 wingL.computeVertexNormals()
 const wingR=wingL.clone();wingR.scale(-1,1,1)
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

 // White Bangladeshi Egrets (Sada Bok) over paddy fields & river + Chestnut-White Brahminy Kites (Shankhachil)!
 const bCol=new T.Color()
 const flocks=[
  {x:650,y:95,z:-2100,r:320,sp:.11,vForm:true,col:0xffffff,wing:0xf2f6fa,sc:1.05},  // Sada Bok V-flock over paddy
  {x:-420,y:72,z:-3350,r:420,sp:-.12,vForm:false,col:0xffffff,wing:0xe8eff6,sc:.98}, // Haor/Beel egrets
  {x:-560,y:64,z:-1650,r:290,sp:.13,vForm:false,col:0xfdfdfb,wing:0xeaeff5,sc:.95},  // Boro nodi riverbank herons
  {x:1180,y:115,z:-1580,r:340,sp:-.10,vForm:true,col:0xfaf9f5,wing:0xe8e4da,sc:1.08}, // Village pond egrets
  {x:-950,y:240,z:-3600,r:440,sp:.075,vForm:false,col:0xf5f2eb,wing:0x7a3b22,sc:1.32}, // Shankhachil (Brahminy kites: white head/chest, chestnut wings!)
  {x:1650,y:290,z:-4800,r:480,sp:-.07,vForm:false,col:0xf5f2eb,wing:0x72361e,sc:1.35}, // High thermal kites
  {x:-520,y:88,z:-5600,r:330,sp:.11,vForm:true,col:0xffffff,wing:0xeef3f8,sc:1.02},  // North river egrets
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
   const inRange=hypot(bx-px,bz-pz)<9000
   b.g.visible=inRange
   if(!inRange)continue
   b.g.position.set(bx,b.y+sin(t*.22+b.ph)*11,bz)
   b.g.rotation.y=sin(t*.08+b.ph)*.35
   const firing=sin(t*1.6+i*1.9)>.38
   b.burner.visible=firing
   if(firing)b.burner.scale.setScalar(.88+.24*sin(t*19+i))
  }
  const showBirds=py<1400
  birdsBody.visible=birdsL.visible=birdsR.visible=showBirds
  if(!showBirds)return
  for(let i=0;i<BIRD_N;i++){
   const fIdx=i%flocks.length,n=floor(i/flocks.length),fl=flocks[fIdx]
   const dir=Math.sign(fl.sp),a=t*fl.sp+fIdx*1.7
   let bx,by,bz,yaw
   if(fl.vForm){
    const rank=(n+1)>>1,side=(n%2?1:-1),ang=a-rank*.038*dir
    const rad=fl.r+(n===0?0:side*rank*6.5)
    bx=wrap(fl.x+cos(ang)*rad,px);bz=wrap(fl.z+sin(ang)*rad,pz)
    by=fl.y+sin(t*.45+rank*.4)*3.5;yaw=dir<0?PI-ang:-ang
   }else{
    const ang=a-n*.32*dir,rad=fl.r+sin(t*.3+n*1.7)*38
    bx=wrap(fl.x+cos(ang)*rad,px);bz=wrap(fl.z+sin(ang)*rad,pz)
    by=fl.y+sin(t*.65+n*1.1)*8;yaw=dir<0?PI-ang:-ang
   }
   const glideCycle=sin(t*(fl.sc>1.2?.55:.85)+n*.7)
   const flapping=glideCycle>-.25?clamp((glideCycle+.25)*1.4,0,1):.06
   const flap=sin(t*(fl.sc>1.2?4.8:7.2)+n*.9)*.56*flapping+.08*(1-flapping)
   const bankAngle=-dir*.20
   birdDummy.position.set(bx,by+sin(t*7.2+n*.9)*-.08*flapping,bz)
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

function createFishGeometry(){
 const parts=[]
 const stations=[
  [-1.15,.02,.03,0],[-.92,.14,.18,-.01],[-.58,.26,.35,.01],
  [-.18,.30,.40,.02],[.24,.24,.34,.01],[.68,.14,.20,0],[1.05,.04,.09,0],
 ]
 const seg=10,pts=[],idx=[]
 stations.forEach(([z,rx,ry,cy],si)=>{
  for(let j=0;j<=seg;j++){const a=j*tau/seg;pts.push(cos(a)*rx,cy+sin(a)*ry,z)}
  if(si<stations.length-1){
   const ring=seg+1,b=si*ring
   for(let j=0;j<seg;j++)idx.push(b+j,b+j+1,b+j+ring, b+j+ring,b+j+1,b+j+1+ring)
  }
 })
 const body=new T.BufferGeometry()
 body.setAttribute('position',new T.Float32BufferAttribute(pts,3))
 body.setIndex(idx);body.computeVertexNormals()
 parts.push(body.toNonIndexed())

 const finTris=verts=>{
  const g=new T.BufferGeometry(),out=[]
  for(let i=0;i<verts.length;i+=9){
   out.push(...verts.slice(i,i+9),...verts.slice(i,i+3),...verts.slice(i+6,i+9),...verts.slice(i+3,i+6))
  }
  g.setAttribute('position',new T.Float32BufferAttribute(out,3))
  g.computeVertexNormals()
  return g
 }
 parts.push(finTris([
  0,.06,1.00, 0,.54,1.66, 0,.10,1.32,
  0,-.06,1.00, 0,-.10,1.32, 0,-.52,1.64,
  0,.36,-.32, 0,.70,.18, 0,.30,.32,
  -.24,-.10,-.48, -.62,-.24,-.06, -.22,-.12,-.12,
   .24,-.10,-.48,  .22,-.12,-.12,  .62,-.24,-.06,
 ]))
 const merged=mergeGeometries(parts)
 const mp=merged.attributes.position,cols=[]
 for(let i=0;i<mp.count;i++){
  const x=mp.getX(i),y=mp.getY(i),z=mp.getZ(i)
  if(hypot(abs(x)-.14,y-.05,z+.84)<.075){cols.push(.12,.14,.18);continue}
  const belly=clamp(.5-y*1.2,0,1),shade=.74+.48*belly
  cols.push(shade,shade*(.96+.08*belly),shade*(.92+.16*belly))
 }
 merged.setAttribute('color',new T.Float32BufferAttribute(cols,3))
 return finalizeGeo(merged)
}

// Bangladeshi River & Beel Underwater Life (Silver Ilish, Rui, Golden Carp, Shapla Water-Lilies & River Weeds)
export function createUnderwaterWorld({settlements,height,riverX,timeUniform,L}){
 let s=424242
 const rnd=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
 const FISH_N=280
 const fishGeo=createFishGeometry()
 const fishPhases=new Float32Array(FISH_N)
 for(let i=0;i<FISH_N;i++)fishPhases[i]=rnd()*tau
 fishGeo.setAttribute('aFishPhase',new T.InstancedBufferAttribute(fishPhases,1))

 const fishMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.32,metalness:.28})
 fishMat.onBeforeCompile=sh=>{
  sh.uniforms.seconds=timeUniform
  sh.vertexShader='attribute float aFishPhase;\nuniform float seconds;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   float tailFlex=smoothstep(-.85,1.65,transformed.z);
   float wave=sin(transformed.z*2.65-seconds*8.6+aFishPhase);
   transformed.x+=wave*tailFlex*tailFlex*.34;
  `)
 }
 const fishMesh=new T.InstancedMesh(fishGeo,fishMat,FISH_N)
 fishMesh.frustumCulled=false
 settlements.add(fishMesh)

 const fishData=[],col=new T.Color()
 // Silvery Padma Ilish, Copper-Gold Rui/Katla, Coral Mrigel & Golden Boal
 const species=[0xeef6fa,0xd89b52,0xff8638,0xcfe4ec,0xffbe42]
 for(let i=0;i<FISH_N;i++){
  const inRiver=i>=140
  let cx,cz,radius,depth,size,latOff=0,latAmp=0
  if(!inRiver){
   const a=rnd()*tau,r=.14+rnd()*.62
   cx=-350+cos(a)*r*980;cz=-3350+sin(a)*r*1180
   const bed=height(cx,cz)
   depth=clamp(min(-bed*.55,2.0+rnd()*7.5),1.3,11)
   radius=34+rnd()*125;size=1.1+rnd()*1.85
  }else{
   cz=((i-140)/140-.5)*L+(rnd()-.5)*180
   latOff=(rnd()-.5)*65;latAmp=12+rnd()*18
   cx=riverX(cz)+latOff
   const bed=height(cx,cz)
   depth=clamp(min(max(1.3,-bed*.52),1.4+rnd()*4.5),1.2,7.2)
   radius=26+rnd()*48;size=1.05+rnd()*1.75
  }
  fishData.push({
   cx,cz,radius,inRiver,latOff,latAmp,
   angle:rnd()*tau,speed:(.12+rnd()*.18)*(rnd()<.5?1:-1),
   depth,size,phase:fishPhases[i],
  })
  fishMesh.setColorAt(i,col.setHex(species[floor(rnd()*species.length)]).offsetHSL((rnd()-.5)*.02,0,(rnd()-.5)*.05))
 }

 const kelpParts=[]
 for(let b=0;b<4;b++){
  const ang=b*tau/4+.2,off=.32+(b%2)*.22,h=5.8+b*1.2
  const frond=new T.ConeGeometry(.50,h,4,3)
  frond.deleteAttribute('uv');frond.scale(1,1,.22)
  const fp=frond.attributes.position
  for(let k=0;k<fp.count;k++){
   const y=fp.getY(k)+h*.5;fp.setY(k,y);fp.setX(k,fp.getX(k)+sin(y*.65+b)*.38)
  }
  frond.rotateY(ang);frond.translate(cos(ang)*off,0,sin(ang)*off);frond.computeVertexNormals()
  kelpParts.push(frond)
 }
 const kelpGeo=finalizeGeo(mergeGeometries(kelpParts))
 const kelpMat=swaying(new T.MeshStandardMaterial({roughness:.82,side:T.DoubleSide}),timeUniform,.18,false)
 const KELP_N=340,ROCK_N=220,LILY_N=260
 const kelpMesh=new T.InstancedMesh(kelpGeo,kelpMat,KELP_N)
 const rockMesh=new T.InstancedMesh(finalizeGeo(new T.DodecahedronGeometry(1,0)),new T.MeshStandardMaterial({roughness:.92,flatShading:true}),ROCK_N)
 // Floating Shapla (Bangladeshi National Water-Lily pads) along calm haor & riverbank coves!
 const lilyGeo=new T.CylinderGeometry(1.75,1.75,.07,10,1,false,.25,tau-.35)
 const lilyMesh=new T.InstancedMesh(lilyGeo,new T.MeshStandardMaterial({roughness:.58}),LILY_N)

 const dummy=new T.Object3D()
 let ki=0,ri=0,li=0
 for(let step=0;step<2400&&(ki<KELP_N||ri<ROCK_N||li<LILY_N);step++){
  let x,z
  if(step%2===0){
   const a=rnd()*tau,r=.32+rnd()*.68
   x=-350+cos(a)*r*1180;z=-3350+sin(a)*r*1420
  }else{
   z=(rnd()-.5)*L;x=riverX(z)+(rnd()-.5)*280
  }
  const y=height(x,z)
  if(y>-.25||y<-28)continue
  if(li<LILY_N&&y>-3.2&&y<-.32&&rnd()<.42){
   for(let p=0;p<3&&li<LILY_N;p++){
    const lx=x+(rnd()-.5)*5.5,lz=z+(rnd()-.5)*5.5
    if(height(lx,lz)>-.22)continue
    dummy.position.set(lx,-.03,lz);dummy.rotation.set(0,rnd()*tau,0)
    const sc=.75+rnd()*.85;dummy.scale.set(sc,1,sc);dummy.updateMatrix()
    lilyMesh.setMatrixAt(li,dummy.matrix)
    lilyMesh.setColorAt(li++,col.setHSL(.30+(rnd()-.5)*.05,.54,.30+rnd()*.12))
   }
   continue
  }
  dummy.rotation.set(0,rnd()*tau,0)
  if(ki<KELP_N&&rnd()<.58){
   const maxH=max(.35,min(1.2,(-y-.3)/8))
   dummy.position.set(x,y-.2,z);dummy.scale.set(.75+rnd()*.6,maxH*(.65+rnd()*.5),.75+rnd()*.6);dummy.updateMatrix()
   kelpMesh.setMatrixAt(ki,dummy.matrix);kelpMesh.setColorAt(ki++,col.setHSL(.33+(rnd()-.5)*.07,.60,.25+rnd()*.13))
  }else if(ri<ROCK_N){
   const sc=1.6+rnd()*4.4
   dummy.position.set(x,y+sc*.26,z);dummy.scale.set(sc*(.85+rnd()*.35),sc*(.45+rnd()*.28),sc*(.85+rnd()*.35))
   dummy.rotation.set((rnd()-.5)*.3,rnd()*tau,(rnd()-.5)*.3);dummy.updateMatrix()
   rockMesh.setMatrixAt(ri,dummy.matrix);rockMesh.setColorAt(ri++,col.setHSL(.10+(rnd()-.5)*.06,.12+rnd()*.10,.32+rnd()*.14))
  }
 }
 kelpMesh.count=ki;rockMesh.count=ri;lilyMesh.count=li
 settlements.add(kelpMesh,rockMesh,lilyMesh)

 const fishDummy=new T.Object3D()
 function update(t,px,py,pz){
  const wx=px-L*Math.round(px/L),wz=pz-L*Math.round(pz/L)
  const nearWater=py<380&&(hypot(wx+350,wz+3350)<2400||abs(wx-riverX(wz))<1100)
  fishMesh.visible=nearWater
  if(!nearWater)return
  for(let i=0;i<FISH_N;i++){
   const f=fishData[i],a=f.angle+t*f.speed
   let x,z,dx,dz
   if(f.inRiver){
    z=f.cz+sin(a)*f.radius
    const rx=riverX(z),drx=(riverX(z+4)-riverX(z-4))/8
    x=rx+f.latOff+cos(a)*f.latAmp
    dz=cos(a)*f.radius*f.speed;dx=drx*dz-sin(a)*f.latAmp*f.speed
   }else{
    x=f.cx+cos(a)*f.radius;z=f.cz+sin(a)*f.radius
    dx=-sin(a)*f.radius*f.speed;dz=cos(a)*f.radius*f.speed
   }
   const heading=atan2(-dx,-dz),y=-f.depth+sin(t*.85+f.phase)*.32
   fishDummy.position.set(x,min(-.45,y),z)
   fishDummy.rotation.set(0,heading,sin(t*2.4+f.phase)*.06,'YXZ')
   fishDummy.scale.setScalar(f.size*.82);fishDummy.updateMatrix()
   fishMesh.setMatrixAt(i,fishDummy.matrix)
  }
  fishMesh.instanceMatrix.needsUpdate=true
 }
 return {update}
}
