// Hand-painted style scenery: trees, meadow, windmills, chimney smoke, balloons, birds.
import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
const {sin,cos,PI,abs,max,min,floor}=Math,tau=PI*2

// Darker underside, warm sunlit top. Multiplies the per-instance colour.
function paintHeight(g,low,high){
 g.computeBoundingBox()
 const {min:a,max:b}=g.boundingBox,p=g.attributes.position,c=[]
 const lo=new T.Color(...low),hi=new T.Color(...high),col=new T.Color()
 for(let i=0;i<p.count;i++){
  col.copy(lo).lerp(hi,(p.getY(i)-a.y)/(b.y-a.y));c.push(col.r,col.g,col.b)
 }
 g.setAttribute('color',new T.Float32BufferAttribute(c,3));return g
}
export function canopy(){
 const clumps=[[0,0,0,.82],[.55,-.18,.2,.55],[-.52,-.12,.18,.58],[.05,-.14,-.55,.56],[-.08,.52,.04,.58]]
 const g=mergeGeometries(clumps.map(([x,y,z,r])=>{
  const s=new T.IcosahedronGeometry(r,1),p=s.attributes.position,n=s.attributes.normal
  // Smooth normals give soft, round foliage instead of facets.
  for(let i=0;i<p.count;i++)n.setXYZ(i,p.getX(i)/r,p.getY(i)/r,p.getZ(i)/r)
  s.translate(x,y,z);return s
 }))
 return paintHeight(g,[.55,.68,.72],[1.45,1.35,.85])
}
export function pine(){
 const g=mergeGeometries([[1,1.3,-.25],[.8,1.2,.45],[.55,1.15,1.15]].map(([r,h,y])=>{
  const c=new T.ConeGeometry(r,h,9);c.translate(0,y,0);return c
 }))
 return paintHeight(g,[.6,.72,.8],[1.35,1.3,.9])
}
export function poplar(){
 const g=new T.IcosahedronGeometry(1,2);g.scale(.45,1.25,.45)
 return paintHeight(g,[.6,.7,.7],[1.4,1.3,.85])
}
// x, z: how hard and which way the wind is blowing. Shared by every plant.
export const windUniform={value:new T.Vector2(0,1)}
export function swaying(material,time,strength){
 material.onBeforeCompile=sh=>{
  sh.uniforms.seconds=time;sh.uniforms.windVec=windUniform
  sh.vertexShader='uniform float seconds;uniform vec2 windVec;\n'+sh.vertexShader.replace('#include <begin_vertex>',
   `#include <begin_vertex>
 #ifdef USE_INSTANCING
  vec2 at=instanceMatrix[3].xz;
  float force=length(windVec);
  vec2 dir=windVec/max(force,.001);
  // Gusts roll across the land as waves moving downwind.
  float gust=.55+.45*sin(dot(at,dir)*.035-seconds*(1.2+force*.16));
  float flutter=sin(seconds*(2.1+force*.12)+at.x*.31+at.y*.23+position.y*2.);
  float h=max(0.,position.y+.3);
  float push=(.25+force*.11)*${strength.toFixed(3)}*h;
  vec2 bend=dir*push*(gust+.35*flutter)+vec2(-dir.y,dir.x)*push*.25*flutter;
  // Undo the instance yaw so every plant leans the same way.
  vec2 ax=normalize(instanceMatrix[0].xz),az=normalize(instanceMatrix[2].xz);
  transformed.x+=dot(bend,ax);transformed.z+=dot(bend,az);
 #endif`)
 }
 return material
}
// Shadows need the same bend, or they stay still while the plant moves.
export function swayShadow(mesh,time,strength){
 mesh.customDepthMaterial=swaying(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide}),time,strength)
 mesh.castShadow=true
}

// Grass tufts and wildflowers in a ring around the aircraft when flying low.
export function createMeadow(scene,height,time,blocked,shadows){
 const blade=new T.BufferGeometry(),v=[]
 for(let i=0;i<5;i++){
  const a=i*2.4,x=cos(a)*.45,z=sin(a)*.45,w=.16
  v.push(x-w,0,z, x+w,0,z, x*1.7,1+.3*(i%2),z*1.7)
 }
 // Both windings with upward normals, so neither face renders black.
 for(let i=0,n=v.length;i<n;i+=9)v.push(...v.slice(i+3,i+6),...v.slice(i,i+3),...v.slice(i+6,i+9))
 blade.setAttribute('position',new T.Float32BufferAttribute(v,3))
 blade.setAttribute('normal',new T.Float32BufferAttribute(v.map((_,i)=>i%3===1?1:0),3))
 const GRASS=5200,FLOWER=1400
 const grass=new T.InstancedMesh(blade,swaying(new T.MeshLambertMaterial(),time,.3),GRASS)
 const flowers=new T.InstancedMesh(new T.OctahedronGeometry(1,0),swaying(new T.MeshLambertMaterial(),time,.25),FLOWER)
 grass.frustumCulled=flowers.frustumCulled=false;grass.receiveShadow=true
 if(shadows)swayShadow(grass,time,.3)
 scene.add(grass,flowers)
 const CELL=40,R=6,d=new T.Object3D(),col=new T.Color()
 const petals=[0xfff6e0,0xffd84d,0xff8fa3,0xb9a2ff,0xff7043]
 let last=''
 return (x,z,agl,enabled)=>{
  grass.visible=flowers.visible=enabled&&agl<170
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
    const meadow=rnd()<.3
    for(let j=0;j<6&&g<GRASS;j++){
     const tx=px+(rnd()-.5)*13,tz=pz+(rnd()-.5)*13,size=.8+rnd()*1.1
     d.position.set(tx,height(tx,tz)-.1,tz);d.rotation.set(0,rnd()*tau,0);d.scale.set(size,size,size);d.updateMatrix()
     grass.setMatrixAt(g,d.matrix);grass.setColorAt(g++,col.setHSL(.23+rnd()*.06,.55,.42+rnd()*.14))
    }
    if(!meadow)continue
    const hue=petals[floor(rnd()*petals.length)]
    for(let j=0;j<8&&f<FLOWER;j++){
     const tx=px+(rnd()-.5)*11,tz=pz+(rnd()-.5)*11
     d.position.set(tx,height(tx,tz)+1+rnd()*.5,tz);d.scale.set(.28,.2,.28);d.updateMatrix()
     flowers.setMatrixAt(f,d.matrix);flowers.setColorAt(f++,col.setHex(hue))
    }
   }
  }
  for(const [m,n] of [[grass,g],[flowers,f]]){
   m.count=n;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true
  }
 }
}

export function windmill(x,y,z){
 const group=new T.Group();group.position.set(x,y-2,z)
 const mat=(color,flat)=>new T.MeshStandardMaterial({color,roughness:.9,flatShading:!!flat})
 const stone=mat(0xf4e6c8),red=mat(0xb5482f,true),wood=mat(0x6b4a32),cloth=mat(0xfff3d8)
 const add=(geo,m,px,py,pz,parent=group)=>{const o=new T.Mesh(geo,m);o.position.set(px,py,pz);o.castShadow=o.receiveShadow=true;parent.add(o);return o}
 add(new T.CylinderGeometry(9,15,54,12),stone,0,27,0)
 add(new T.CylinderGeometry(15.6,16.4,6,12),mat(0xa89a86),0,3,0)
 add(new T.ConeGeometry(12,17,12),red,0,62,0)
 add(new T.BoxGeometry(5,9,1),wood,0,10,-14)
 for(const py of [22,38])add(new T.BoxGeometry(3,4,1),mat(0x2f4a5c),0,py,-13.4+py*.11)
 const rotor=new T.Group();rotor.position.set(0,52,-14);group.add(rotor)
 add(new T.CylinderGeometry(2,2,6,10),wood,0,0,1,rotor).rotation.x=PI/2
 for(let b=0;b<4;b++){
  const arm=new T.Group();arm.rotation.z=b*PI/2;rotor.add(arm)
  add(new T.BoxGeometry(1.1,42,.8),wood,0,21,-2,arm)
  add(new T.BoxGeometry(9,30,.3),cloth,5,25,-2,arm)
  for(let k=0;k<6;k++)add(new T.BoxGeometry(9.6,.5,.6),wood,5,11+k*5.8,-2.1,arm)
 }
 return {group,rotor}
}

export function createSmoke(parent,sources,time){
 const PER=9
 const mat=new T.MeshLambertMaterial({color:0xf2eee8,transparent:true,opacity:.24,depthWrite:false})
 const mesh=new T.InstancedMesh(new T.IcosahedronGeometry(1,2),mat,sources.length*PER)
 mesh.frustumCulled=false;parent.add(mesh)
 const d=new T.Object3D()
 return ()=>{
  const t=time.value
  sources.forEach((s,i)=>{
   for(let k=0;k<PER;k++){
    const age=(t*.11+k/PER+i*.37)%1,size=(.7+age*2.4)*min(1,(1-age)*2.5)
    d.position.set(s.x+age*age*(4+windUniform.value.y*3)+sin(age*9+i),s.y+age*22,s.z+age*age*windUniform.value.x*3)
    d.scale.setScalar(max(size,.01));d.updateMatrix();mesh.setMatrixAt(i*PER+k,d.matrix)
   }
  })
  mesh.instanceMatrix.needsUpdate=true
 }
}

export function createSkyLife(scene){
 const balloons=[]
 const hues=[[0xe4572e,0xfff1c9],[0x2e86ab,0xfff1c9],[0xf2a541,0x7a3e65],[0x4f9d69,0xf7e1a0]]
 ;[[300,260,-4300],[1700,420,-5600],[-900,520,-2300],[1500,330,-1500]].forEach(([x,y,z],i)=>{
  const g=new T.Group(),geo=new T.SphereGeometry(19,24,18).toNonIndexed()
  const p=geo.attributes.position,c=[],a=new T.Color(hues[i][0]),b=new T.Color(hues[i][1])
  for(let k=0;k<p.count;k+=3){
   const mx=(p.getX(k)+p.getX(k+1)+p.getX(k+2))/3,mz=(p.getZ(k)+p.getZ(k+1)+p.getZ(k+2))/3
   const col=floor((Math.atan2(mz,mx)+PI)/tau*12)%2?a:b
   for(let j=0;j<3;j++){
    const yy=p.getY(k+j)
    if(yy<0){const f=1-.6*(yy/19)**2;p.setX(k+j,p.getX(k+j)*f);p.setZ(k+j,p.getZ(k+j)*f);p.setY(k+j,yy*1.3)}
    c.push(col.r,col.g,col.b)
   }
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(c,3));geo.computeVertexNormals()
  const bag=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.75}))
  const basket=new T.Mesh(new T.BoxGeometry(6,5,6),new T.MeshStandardMaterial({color:0x7a5230}))
  basket.position.y=-33;g.add(bag,basket);scene.add(g);balloons.push({g,x,y,z})
 })
 const wing=new T.BufferGeometry()
 wing.setAttribute('position',new T.Float32BufferAttribute([0,0,-.6, 0,0,.6, 2.4,0,.2],3))
 const birdMat=new T.MeshBasicMaterial({color:0xf7f7f2,side:T.DoubleSide})
 const birds=[...Array(36)].map((_,i)=>{
  const g=new T.Group(),l=new T.Mesh(wing,birdMat),r=new T.Mesh(wing,birdMat)
  r.scale.x=-1;g.add(l,r);scene.add(g)
  return {g,l,r,flock:i%3,n:floor(i/3)}
 })
 const homes=[[865,170,-4700],[-300,120,-3300],[1500,230,-1800]]
 return (t,px,pz,L)=>{
  const wrap=(v,c)=>v-L*Math.round((v-c)/L)
  for(const b of balloons)b.g.position.set(wrap(b.x+sin(t*.02+b.z)*120,px),b.y+sin(t*.23+b.x)*9,wrap(b.z,pz))
  for(const b of birds){
   const [x,y,z]=homes[b.flock],a=t*.11*(b.flock%2?-1:1)+b.flock*2
   const lag=b.n*.035,side=(b.n%2?1:-1)*((b.n+1)>>1)*5
   const rad=260+side
   b.g.position.set(wrap(x+cos(a-lag*(b.flock%2?-1:1))*rad,px),y+sin(t*.5+b.n)*3,wrap(z+sin(a-lag*(b.flock%2?-1:1))*rad,pz))
   b.g.rotation.y=b.flock%2?PI-a:-a
   const flap=sin(t*7+b.n*1.3)*.55
   b.l.rotation.z=flap;b.r.rotation.z=-flap
  }
 }
}
