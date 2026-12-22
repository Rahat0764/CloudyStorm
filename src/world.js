// Bengal Delta Regional Airport (Runway 36/18, ATC tower + rotating beacon & radar,
// steel hangars, fuel depot, parked planes, 4-light PAPI glideslope, rabbit strobes & windsock),
// Multi-Pier River Bridges, Rural Canal 'Chhoto Bridges', Timber Nouka Ghats,
// Two-Way Delta Highway Traffic, and 28 Traditional Bangladeshi Wooden 'Nouka' Country Boats!
import * as T from 'three'
import {batchStaticMeshes} from './batch.js'
const {sin,cos,PI,abs,max,min,atan2,hypot,floor}=Math,tau=PI*2
const clamp=(x,a=0,b=1)=>max(a,min(b,x))

function makeCanvas(w,h,draw){
 if(typeof document==='undefined')return null
 const c=document.createElement('canvas');c.width=w;c.height=h
 draw(c.getContext('2d'),w,h)
 return c
}

function createRunwayTexture(){
 const c=makeCanvas(512,2048,(g,w,h)=>{
  g.fillStyle='#35393f';g.fillRect(0,0,w,h)
  for(let i=0;i<9000;i++){
   const x=(i*73)%w,y=(i*197)%h,v=44+((i*31)%24)
   g.fillStyle=`rgb(${v},${v+2},${v+5})`;g.fillRect(x,y,2,3)
  }
  g.fillStyle='rgba(20,22,26,.22)'
  for(const sx of [118,205,307,394])g.fillRect(sx,0,3,h)
  g.fillStyle='#f4eed8'
  g.fillRect(18,22,10,h-44);g.fillRect(w-28,22,10,h-44)
  for(let y=170;y<h-170;y+=74)g.fillRect(w/2-5,y,10,42)

  const drawEnd=(flip,label)=>{
   g.save()
   if(flip){g.translate(w,h);g.rotate(PI)}
   g.fillStyle='#f5efe0'
   g.fillRect(28,32,w-56,12)
   for(let k=-4;k<=4;k++){
    if(k===0)continue
    g.fillRect(w/2+k*46-14,54,28,74)
   }
   g.font='bold 72px system-ui,sans-serif'
   g.textAlign='center';g.textBaseline='middle'
   g.fillText(label,w/2,188)
   g.fillRect(78,320,54,118);g.fillRect(w-132,320,54,118)
   for(const ty of [245,475]){
    g.fillRect(92,ty,18,46);g.fillRect(118,ty,18,46)
    g.fillRect(w-110,ty,18,46);g.fillRect(w-136,ty,18,46)
   }
   g.fillStyle='rgba(14,15,18,.34)'
   for(let s=0;s<65;s++){
    const ox=w/2+(((s*97)%260)-130)*((s%3?.75:1.1))
    const oy=210+((s*151)%360),len=36+(s*29)%85
    g.fillRect(ox-2.5,oy,5,len)
   }
   g.restore()
  }
  drawEnd(false,'18')
  drawEnd(true,'36')
 })
 if(!c)return null
 const t=new T.CanvasTexture(c)
 t.colorSpace=T.SRGBColorSpace;t.anisotropy=8
 return t
}

// Sculpted curved Bangladeshi wooden Nouka hull (pointed raised 'galui' bow & stern!)
function createNoukaHullGeo(){
 const stations=[
  [-4.9, .03, .04, .92],
  [-4.1, .34, .22, .56],
  [-2.8, .76, .38, .24],
  [-1.2, 1.02,.45, .10],
  [ 0.0, 1.08,.46, .08],
  [ 1.2, 1.02,.45, .10],
  [ 2.8, .76, .38, .24],
  [ 4.1, .34, .22, .54],
  [ 4.9, .03, .04, .88],
 ]
 const seg=10,pts=[],idx=[]
 stations.forEach(([z,rx,ry,cy],si)=>{
  for(let j=0;j<=seg;j++){
   const a=PI*(j/seg) // bottom keel profile from port gunwale (0) under keel (PI/2) to starboard (PI)
   const x=cos(a)*rx,y=cy-sin(a)*ry
   pts.push(x,y,z)
  }
  if(si<stations.length-1){
   const ring=seg+1,b=si*ring
   for(let j=0;j<seg;j++){
    idx.push(b+j,b+j+1,b+j+ring, b+j+ring,b+j+1,b+j+1+ring)
   }
  }
 })
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
 g.setIndex(idx)
 g.computeVertexNormals()
 return g
}

export function createWorld({scene,settlements,height,roadAt,riverX,khalZs=[],khalZAt,L}){
 const airport=new T.Group()
 airport.position.set(865,32.18,-3350)
 ;(settlements||scene).add(airport)

 const mat=(color,roughness=.6,metalness=.12,doubleSided=false)=>new T.MeshStandardMaterial({
  color,roughness,metalness,side:doubleSided?T.DoubleSide:T.FrontSide,
 })
 const concrete=mat(0x74787e,.88,.04)
 const apronMat=mat(0x454a52,.84,.05)
 const brickParapet=mat(0xa84b36,.88,.03)
 const steel=mat(0xb2bac2,.34,.72)
 const darkSteel=mat(0x27323f,.42,.48)
 const crimson=mat(0xc43222,.38,.16)
 const ivory=mat(0xf5eedc,.45,.08)
 const yellowPaint=new T.MeshBasicMaterial({color:0xf4c542})
 const towerGlass=new T.MeshPhysicalMaterial({
  color:0x1b3d58,roughness:.08,metalness:.1,clearcoat:1,transparent:true,opacity:.56,
 })
 const warmGlow=new T.MeshBasicMaterial({color:0xffcf7c})

 function box(p,m,x,y,z,w,h,d,shadow=true){
  const o=new T.Mesh(new T.BoxGeometry(w,h,d),m)
  o.position.set(x,y,z);o.castShadow=shadow;o.receiveShadow=true;p.add(o);return o
 }
 function cyl(p,m,x,y,z,rt,rb,h,seg=14,shadow=true){
  const o=new T.Mesh(new T.CylinderGeometry(rt,rb,h,seg),m)
  o.position.set(x,y,z);o.castShadow=shadow;o.receiveShadow=true;p.add(o);return o
 }

 // 1. Textured Main Asphalt Runway 36/18 (58m x 1320m) + Apron & Taxiways
 const rwyTex=createRunwayTexture()
 const rwyMat=new T.MeshStandardMaterial({color:rwyTex?0xffffff:0x3f444b,map:rwyTex,roughness:.82,metalness:.04})
 const rwy=new T.Mesh(new T.BoxGeometry(58,.22,1320),rwyMat)
 rwy.receiveShadow=true;airport.add(rwy)

 box(airport,apronMat,68,-.02,165,78,.20,330,false)
 box(airport,apronMat,40,-.01,45,30,.20,26,false)
 box(airport,apronMat,40,-.01,285,30,.20,26,false)
 box(airport,yellowPaint,42,.11,45,24,.02,.45,false)
 box(airport,yellowPaint,42,.11,285,24,.02,.45,false)
 box(airport,yellowPaint,54,.11,165,.45,.02,240,false)
 for(const tz of [45,285]){
  box(airport,yellowPaint,31.5,.115,tz,.5,.02,20,false)
  box(airport,crimson,32.4,.115,tz,.5,.02,20,false)
 }

 // 2. Runway Edge Lights, Threshold Bars, Taxi Lights & Sequential Rabbit Strobes
 const edgeLampMat=new T.MeshBasicMaterial({color:0xfff0c2})
 const taxiLampMat=new T.MeshBasicMaterial({color:0x3b82f6})
 const threshGreen=new T.MeshBasicMaterial({color:0x34f57a})
 const threshRed=new T.MeshBasicMaterial({color:0xff3b2f})

 const edgeGeo=new T.SphereGeometry(.38,8,6)
 const edgeLamps=new T.InstancedMesh(edgeGeo,edgeLampMat,48)
 const dummy=new T.Object3D();let ei=0
 for(const side of [-1,1])for(let j=-11;j<=12;j++){
  dummy.position.set(side*29.8,.45,j*54);dummy.scale.setScalar(1);dummy.updateMatrix()
  edgeLamps.setMatrixAt(ei++,dummy.matrix)
 }
 edgeLamps.count=ei;airport.add(edgeLamps)

 for(const end of [-1,1])for(let k=-6;k<=6;k++){
  if(k===0)continue
  const lamp=new T.Mesh(edgeGeo,k>0?threshGreen:threshRed)
  lamp.position.set(k*4.1,.42,end*656);airport.add(lamp)
 }
 for(const tz of [32,58,272,298])for(const tx of [33,48]){
  const tl=new T.Mesh(new T.SphereGeometry(.26,6,5),taxiLampMat)
  tl.position.set(tx,.35,tz);airport.add(tl)
 }

 const rabbitLamps=[]
 for(const end of [-1,1])for(let i=0;i<8;i++){
  const z=end*(695+i*48)
  box(airport,darkSteel,0,-.3,z,8,.22,.28,false)
  cyl(airport,darkSteel,-3.2,-1.6,z,.14,.14,2.8,6,false)
  cyl(airport,darkSteel, 3.2,-1.6,z,.14,.14,2.8,6,false)
  const m=new T.MeshBasicMaterial({color:0xffffff})
  const bulb=new T.Mesh(new T.SphereGeometry(.52,8,6),m)
  bulb.position.set(0,.22,z);airport.add(bulb)
  rabbitLamps.push({m,bulb,idx:i})
 }

 // 3. Working 4-Box PAPI Glideslope Indicators
 const papiLenses=[]
 function makePapi(x,z,dirZ){
  const units=[]
  for(let i=0;i<4;i++){
   const ux=x+(dirZ>0?-1:1)*i*3.1
   box(airport,darkSteel,ux,.34,z,1.3,.52,1.5)
   cyl(airport,steel,ux,.1,z,.12,.14,.3,6,false)
   const lm=new T.MeshBasicMaterial({color:0xffffff})
   const lens=new T.Mesh(new T.SphereGeometry(.38,10,8),lm)
   lens.position.set(ux,.38,z+dirZ*.78);airport.add(lens)
   papiLenses.push(lens);units.push(lm)
  }
  return {x:865+x,y:32.5,z:-3350+z,dirZ,units}
 }
 const papis=[makePapi(-34,495,1),makePapi(34,-495,-1)]

 // 4. ATC Control Tower + Rotating Beacon & Radar
 const tx=72,tz=36
 cyl(airport,concrete,tx,8.5,tz,3.6,4.6,17,8)
 box(airport,darkSteel,tx,17.4,tz,10.2,.7,10.2)
 for(const rx of [-4.8,4.8])for(const rz of [-4.8,0,4.8])box(airport,steel,tx+rx,18.3,tz+rz,.16,1.1,.16,false)
 cyl(airport,towerGlass,tx,19.8,tz,4.7,3.9,4.1,8,false)
 const cabCore=cyl(airport,warmGlow,tx,19.6,tz,2.4,2.2,3.2,8,false)
 cyl(airport,darkSteel,tx,22.1,tz,5.1,4.8,.55,8)
 cyl(airport,crimson,tx,22.5,tz,3.2,4.9,.4,8)
 const radar=new T.Group();radar.position.set(tx,23.3,tz);airport.add(radar)
 cyl(radar,steel,0,-.3,0,.22,.28,.7,8)
 box(radar,ivory,0,.25,0,3.8,.45,.28)
 const beaconHead=new T.Group();beaconHead.position.set(tx,25.0,tz);airport.add(beaconHead)
 cyl(airport,steel,tx,24.0,tz,.10,.14,1.6,8)
 const bGreen=new T.Mesh(new T.SphereGeometry(.42,8,6),new T.MeshBasicMaterial({color:0x44ff88}));bGreen.position.z=.36
 const bWhite=new T.Mesh(new T.SphereGeometry(.42,8,6),new T.MeshBasicMaterial({color:0xfff8e0}));bWhite.position.z=-.36
 beaconHead.add(bGreen,bWhite)

 // 5. Hangars, Fuel Depot, Parked Aircraft & Windsock
 const archGeo=new T.CylinderGeometry(21,21,42,18,1,false,0,PI)
 archGeo.rotateZ(PI/2);archGeo.rotateY(PI/2);archGeo.scale(1,.36,1)
 for(let j=0;j<3;j++){
  const hz=126+j*64
  box(airport,steel,80,5.5,hz,40,11,42)
  const roof=new T.Mesh(archGeo,j===1?darkSteel:crimson)
  roof.position.set(80,11,hz);roof.castShadow=roof.receiveShadow=true;airport.add(roof)
  if(j===0){
   box(airport,darkSteel,59.8,5.0,hz-11,.6,9.8,13)
   box(airport,darkSteel,59.8,5.0,hz+11,.6,9.8,13)
   box(airport,warmGlow,61.2,4.8,hz,.4,9.2,11,false)
  }else{
   box(airport,darkSteel,59.8,5.0,hz,.6,9.8,34)
   box(airport,crimson,59.4,9.4,hz,.3,1.1,34.4,false)
  }
 }
 for(const fz of [292,302]){
  const tank=cyl(airport,ivory,82,2.6,fz,1.8,1.8,13,14);tank.rotation.z=PI/2
  const band=cyl(airport,crimson,82,2.6,fz,1.84,1.84,1.4,14,false);band.rotation.z=PI/2
  box(airport,concrete,78,.8,fz,1.2,1.6,3.2);box(airport,concrete,86,.8,fz,1.2,1.6,3.2)
 }
 for(const [px,pz,pyaw,colMat] of [[50,92,-.45,crimson],[50,235,-2.55,darkSteel]]){
  const st=new T.Group();st.position.set(px,1.2,pz);st.rotation.y=pyaw;airport.add(st)
  box(st,ivory,0,0,0,1.0,.95,5.8)
  box(st,colMat,0,.68,-.5,10.2,.14,1.45)
  box(st,colMat,0,.15,2.5,3.2,.10,.85)
  box(st,colMat,0,.65,2.6,.12,1.1,.9)
  cyl(st,darkSteel,-.9,-.8,-.5,.32,.32,.22,10).rotation.z=PI/2
  cyl(st,darkSteel, .9,-.8,-.5,.32,.32,.22,10).rotation.z=PI/2
 }

 const sockPivot=new T.Group();sockPivot.position.set(-38,0,455);airport.add(sockPivot)
 cyl(sockPivot,ivory,0,3.2,0,.09,.13,6.4,8)
 const ringMarker=new T.Mesh(new T.RingGeometry(4.2,4.9,20),new T.MeshBasicMaterial({color:0xf5efe0,side:T.DoubleSide}))
 ringMarker.rotation.x=-PI/2;ringMarker.position.y=.12;sockPivot.add(ringMarker)
 const sockArm=new T.Group();sockArm.position.set(0,6.3,0);sockPivot.add(sockArm)
 const orangeMat=mat(0xff5a1f,.75,.02),sockSegs=[]
 for(let s=0;s<5;s++){
  const seg=new T.Group(),r0=.46-s*.055,r1=.405-s*.055,len=.68
  const cone=new T.Mesh(new T.CylinderGeometry(r0,r1,len,10,1,true),s%2===0?orangeMat:ivory)
  cone.material.side=T.DoubleSide;cone.rotation.x=PI/2;cone.position.z=len*.5;seg.add(cone)
  if(s===0)sockArm.add(seg);else{sockSegs[s-1].add(seg);seg.position.z=len}
  sockSegs.push(seg)
 }

 // 6. Major Bangladeshi River Bridges + Small Rural Canal 'Chhoto Bridges' + Wooden Nouka Ghats!
 const bridgeGroup=new T.Group()
 const bridgeTrimMat=mat(0xd8d2c6,.84,.04)
 const woodPierMat=mat(0x694529,.88,.04)
 const chhotoBridges=[]

 if(riverX){
  // Major Boro Nodi concrete-girder river bridges (measuring exact wide delta banks!)
  for(const bz of [-1150,-5350,1550,4250,-7750]){
   const rx=riverX(bz),rxNext=riverX(bz+16),rAngle=atan2(rxNext-rx,16)
   let halfSpan=215,bankH=8.5
   for(let d=145;d<=320;d+=8){
    const hL=height(rx-d,bz),hR=height(rx+d,bz)
    if(hL>4.5&&hR>4.5){halfSpan=d;bankH=min(14,(hL+hR)*.5);break}
   }
   const wSpan=halfSpan*2+12,deckY=max(10.2,bankH+2.6)
   const br=new T.Group();br.position.set(rx,0,bz);br.rotation.y=rAngle+PI/2
   box(br,apronMat,0,deckY,0,10.2,.75,wSpan)
   for(const sx of [-4.7,4.7])box(br,bridgeTrimMat,sx,deckY+1.0,0,.80,1.25,wSpan)
   for(const end of [-1,1]){
    const endH=max(3.5,height(rx+end*(halfSpan+18),bz))
    const ramp=box(br,concrete,0,(deckY+endH)*.5-.35,end*(wSpan*.5+16),10.4,2.0,34)
    ramp.rotation.x=end*clamp((deckY-endH)/34,-.22,.26)
   }
   const nPiers=max(4,floor(wSpan/54))
   for(let p=0;p<=nPiers;p++){
    const pz=-wSpan*.42+p*(wSpan*.84/nPiers)
    cyl(br,concrete,-3.2,deckY*.5-5,pz,.85,1.05,deckY+10,8)
    cyl(br,concrete, 3.2,deckY*.5-5,pz,.85,1.05,deckY+10,8)
    box(br,concrete,0,deckY-.7,pz,9.2,1.1,2.2,false)
    if(p%2===0){
     for(const sx of [-4.7,4.7]){
      cyl(br,darkSteel,sx,deckY+2.5,pz,.09,.11,2.2,6,false)
      const bl=new T.Mesh(new T.SphereGeometry(.28,6,5),warmGlow)
      bl.position.set(sx,deckY+3.7,pz);br.add(bl)
     }
    }
   }
   bridgeGroup.add(br)
  }

  // Authentic Bangladeshi Rural 'Chhoto Bridges' spanning across Khal Canals (highway + village road crossings!)
  if(khalZAt&&khalZs.length){
   for(const kz0 of khalZs){
    // 1) Main highway crossing over Khal + 2) East rural gram-rasta crossing over Khal
    const xCrossings=[roadAt(kz0),roadAt(kz0)+640]
    for(let ci=0;ci<xCrossings.length;ci++){
     const bx=ci===0?roadAt(khalZAt(xCrossings[0],kz0)):xCrossings[ci]
     const bz=khalZAt(bx,kz0)
     if(abs(bx-riverX(bz))<280)continue
     const dzdx=(khalZAt(bx+10,kz0)-khalZAt(bx-10,kz0))/20
     const kAngle=atan2(dzdx,1)
     const isHwy=ci===0
     const span=82,bw=isHwy?9.8:6.2
     const bankN=max(4.5,height(bx,bz-48)),bankS=max(4.5,height(bx,bz+48))
     const deckY=max(bankN,bankS)+1.55
     const cb=new T.Group();cb.position.set(bx,0,bz);cb.rotation.y=-kAngle
     box(cb,isHwy?apronMat:concrete,0,deckY,0,bw,.55,span)
     // Classic Bangladeshi rural red-brick & white-post bridge parapets!
     for(const sx of [-(bw*.5-.35),bw*.5-.35]){
      box(cb,brickParapet,sx,deckY+.75,0,.55,.95,span)
      box(cb,ivory,sx,deckY+1.26,0,.62,.16,span,false)
     }
     for(const end of [-1,1]){
      const endH=end<0?bankN:bankS
      const ramp=box(cb,concrete,0,(deckY+endH)*.5-.25,end*(span*.5+10),bw+.2,1.4,22)
      ramp.rotation.x=end*clamp((deckY-endH)/22,-.22,.22)
     }
     for(const pz of [-22,0,22]){
      cyl(cb,concrete,-(bw*.32),deckY*.5-3.5,pz,.45,.55,deckY+7,6)
      cyl(cb,concrete, (bw*.32),deckY*.5-3.5,pz,.45,.55,deckY+7,6)
     }
     bridgeGroup.add(cb)
     chhotoBridges.push({x:bx,z:bz,deckY,halfZ:span*.5+18,isHwy})
    }
   }
  }

  // Timber & Bamboo Waterside Nouka Ghats (Haor cove + riverside village ghats)
  const pier=new T.Group();pier.position.set(584,1.45,-3350);bridgeGroup.add(pier)
  box(pier,woodPierMat,-21,0,0,46,.38,5.4)
  box(pier,woodPierMat,-41,0,8,7.2,.38,16)
  for(let px=-42;px<=0;px+=7)for(const pz of [-2.3,2.3])cyl(pier,woodPierMat,px,-3.6,pz,.20,.20,7.6,6)

  for(const gz of [-1720,-820,680,-4650]){
   const rx=riverX(gz)
   // Place wooden nouka ghat right on the eastern riverbank shoreline (h ~ 0)
   let shoreX=rx+175
   for(let d=120;d<=260;d+=4){if(height(rx+d,gz)>0.4){shoreX=rx+d;break}}
   const gh=new T.Group();gh.position.set(shoreX,1.35,gz);bridgeGroup.add(gh)
   box(gh,woodPierMat,-11,0,0,24,.32,4.2)
   for(let px=-20;px<=0;px+=5)for(const pz of [-1.8,1.8])cyl(gh,woodPierMat,px,-2.8,pz,.16,.16,5.8,5)
  }

  batchStaticMeshes(bridgeGroup)
  settlements.add(bridgeGroup)
 }

 // 7. Two-Way Bengal Delta Highway Traffic (buses, trucks & cars riding smoothly over Chhoto Bridges!)
 const CAR_COUNT=48
 const carBody=new T.InstancedMesh(new T.BoxGeometry(2.1,1.35,4.5),new T.MeshStandardMaterial({roughness:.32,metalness:.25}),CAR_COUNT)
 const carCabin=new T.InstancedMesh(new T.BoxGeometry(1.78,.85,2.3),new T.MeshStandardMaterial({color:0x1d2a38,roughness:.18,metalness:.3}),CAR_COUNT)
 const headMat=new T.MeshBasicMaterial({color:0xfff6d6})
 const tailMat=new T.MeshBasicMaterial({color:0xff281e})
 const headMesh=new T.InstancedMesh(new T.SphereGeometry(.24,6,5),headMat,CAR_COUNT*2)
 const tailMesh=new T.InstancedMesh(new T.SphereGeometry(.22,6,5),tailMat,CAR_COUNT*2)
 carBody.castShadow=true
 carBody.frustumCulled=carCabin.frustumCulled=headMesh.frustumCulled=tailMesh.frustumCulled=false
 const carPalette=[0x007a53,0xd93829,0xe5a93b,0x2458a6,0xf2efe9,0x2b313a,0xc94a29]
 const cars=[],col=new T.Color()
 let seed=77123
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 for(let i=0;i<CAR_COUNT;i++){
  cars.push({z:(i/CAR_COUNT-.5)*L+rnd()*420,dir:i%2?1:-1,speed:16+rnd()*10,truck:i%5===0})
  carBody.setColorAt(i,col.setHex(carPalette[i%carPalette.length]))
 }
 settlements.add(carBody,carCabin,headMesh,tailMesh)

 // 8. 28 Traditional Bangladeshi Wooden 'Nouka' Country Boats (curved hull + woven bamboo 'chhai' canopy + river sails + night hariken lantern!)
 const boats=[]
 const noukaHullGeo=createNoukaHullGeo()
 const hullDarkWood=mat(0x2d1d13,.76,.05,true)
 const teakTrimMat=mat(0x7c4e2b,.80,.04)
 const chhaiBambooMat=mat(0xc8964e,.88,.02,true)
 const chhaiRibMat=mat(0x5c3c1e,.90,.02)
 const sailPalettes=[mat(0xd96b2b,.78,.02,true),mat(0xf4ead5,.78,.02,true),mat(0xc83e2b,.78,.02,true)]

 const chhaiGeo=new T.CylinderGeometry(.92,.92,3.4,10,1,true,0,PI)
 chhaiGeo.rotateZ(PI/2);chhaiGeo.rotateY(PI/2);chhaiGeo.scale(1,.78,1)
 const palSailGeo=new T.BufferGeometry()
 palSailGeo.setAttribute('position',new T.Float32BufferAttribute([
  -1.45,2.2,-.35,  1.45,2.2,-.35,  1.15,5.6,-.65,
  -1.45,2.2,-.35,  1.15,5.6,-.65, -1.15,5.6,-.65,
 ],3))
 palSailGeo.computeVertexNormals()

 for(let i=0;i<28;i++){
  const b=new T.Group()
  const hull=new T.Mesh(noukaHullGeo,hullDarkWood);hull.castShadow=true;b.add(hull)
  // Wooden thwarts / deck planks + woven arched bamboo-mat 'chhai' cabin
  box(b,teakTrimMat,0,.16,0,1.75,.08,5.4,false)
  box(b,teakTrimMat,0,.36,-2.7,.85,.07,1.2,false)
  box(b,teakTrimMat,0,.36, 2.7,.85,.07,1.2,false)
  const chhai=new T.Mesh(chhaiGeo,chhaiBambooMat)
  chhai.position.set(0,.28,.25);chhai.castShadow=true;b.add(chhai)
  for(const rz of [-1.35,0,1.85]){
   const rib=new T.Mesh(new T.TorusGeometry(.93,.04,5,10,PI),chhaiRibMat)
   rib.scale.set(1,.78,1);rib.position.set(0,.28,rz);b.add(rib)
  }
  // Stern wooden steering oar (boitha)
  const oar=cyl(b,teakTrimMat,.35,.48,4.6,.045,.055,3.4,6,false)
  oar.rotation.x=1.18;oar.rotation.z=-.15
  // 1 in 3 river noukas hoist a traditional square Bengal river sail ('pal-tola nouka')!
  if(i%3===0){
   cyl(b,teakTrimMat,0,3.1,-.32,.055,.07,5.8,6,false)
   const yard=cyl(b,teakTrimMat,0,5.6,-.62,.04,.04,2.6,6,false);yard.rotation.z=PI/2
   const sail=new T.Mesh(palSailGeo,sailPalettes[(i/3|0)%sailPalettes.length])
   sail.castShadow=true;b.add(sail)
  }
  // Warm hurricane lantern (hariken) hung near the raised bow galui
  const lantern=new T.Mesh(new T.SphereGeometry(.17,6,5),warmGlow)
  lantern.position.set(0,.78,-3.55);b.add(lantern)
  batchStaticMeshes(b,new Set([lantern]))
  settlements.add(b)

  if(i<10){
   // Haor / Beel noukas
   const ang=i/10*tau+rnd()*.4,rad=160+rnd()*480
   boats.push({
    g:b,lantern,inRiver:false,
    cx:-350+cos(ang)*rad*.76,cz:-3350+sin(ang)*rad*.96,
    r:45+rnd()*75,a:rnd()*tau,sp:(.015+rnd()*.016)*(i%2?1:-1),ph:rnd()*tau,
   })
  }else{
   // Boro Nodi meandering river noukas (follow deepest thalweg channel safely clear of chars!)
   const zBase=((i-10)/18-.5)*L*.88+(rnd()-.5)*350
   boats.push({
    g:b,lantern,inRiver:true,
    cz:zBase,dir:i%2?1:-1,speed:3.2+rnd()*2.6,
    latBias:(i%2?1:-1)*(26+rnd()*36),ph:rnd()*tau,
   })
  }
 }

 batchStaticMeshes(airport,new Set([
  rwy,edgeLamps,radar,beaconHead,cabCore,sockPivot,
  ...rabbitLamps.map(r=>r.bulb),...papiLenses,
 ]))

 const carDummy=new T.Object3D()
 const ROAD_N=4096,roadStep=L/ROAD_N
 const lutX=new Float32Array(ROAD_N),lutYaw=new Float32Array(ROAD_N)
 const lutYP=new Float32Array(ROAD_N),lutYN=new Float32Array(ROAD_N)
 const roadHeightWithBridges=(x,z)=>{
  let h=height(x,z)
  for(const cb of chhotoBridges){
   if(!cb.isHwy)continue
   const dz=abs(z-cb.z)
   if(dz<cb.halfZ){
    const t=clamp(1-dz/cb.halfZ,0,1),s=t*t*(3-2*t)
    h=max(h,h+(cb.deckY+.28-h)*s)
   }
  }
  return h
 }
 for(let i=0;i<ROAD_N;i++){
  const z=-L*.5+i*roadStep,xc=roadAt(z)
  const yaw=atan2((roadAt(z+4)-roadAt(z-4))/8,1)
  lutX[i]=xc;lutYaw[i]=yaw
  lutYP[i]=roadHeightWithBridges(xc-cos(yaw)*3.3,z+sin(yaw)*3.3)
  lutYN[i]=roadHeightWithBridges(xc+cos(yaw)*3.3,z-sin(yaw)*3.3)
 }
 const sampleLane=(z,posDir)=>{
  const u=((z+L*.5)/roadStep%ROAD_N+ROAD_N)%ROAD_N
  const i0=u|0,i1=(i0+1)&4095,f=u-i0
  const arr=posDir?lutYP:lutYN
  return arr[i0]*(1-f)+arr[i1]*f
 }

 function update({dt,clock,playerPos,windVec,windSpeed=4,night=0,dusk=0,wetness=0}){
  const lightsOn=clamp(night*1.4+dusk*.85+wetness*.35,0,1)
  rwyMat.roughness=.82-wetness*.64;rwyMat.metalness=.04+wetness*.18
  apronMat.roughness=.84-wetness*.64

  radar.rotation.y=clock*1.35
  beaconHead.rotation.y=clock*2.6
  beaconHead.visible=lightsOn>.12
  cabCore.visible=lightsOn>.18
  edgeLampMat.color.setHex(lightsOn>.15?0xfff2c6:0x9aa0a8)

  const pulse=((1-(clock*1.25)%1)*10)
  for(const r of rabbitLamps){
   const d=abs(r.idx-pulse),flash=d<1.15?(1-d/1.15):0
   const br=clamp(.15+lightsOn*.35+flash*1.8,0,2)
   r.m.color.setRGB(br,br,br*.96)
   r.bulb.scale.setScalar(.75+flash*.55)
  }

  const wxP=playerPos.x-L*Math.round(playerPos.x/L),wzP=playerPos.z-L*Math.round(playerPos.z/L)
  for(const p of papis){
   const dz=(wzP-p.z)*p.dirZ,dx=abs(wxP-p.x),dist=max(1,hypot(dx,dz))
   const deg=dz>20?atan2(playerPos.y-p.y,dist)*180/PI:3.0
   const thresholds=[3.5,3.1,2.8,2.5]
   for(let i=0;i<4;i++){
    if(deg>=thresholds[i])p.units[i].color.setRGB(2.2,2.15,1.95)
    else p.units[i].color.setRGB(2.4,.22,.14)
   }
  }

  const wx=windVec?.x??0,wz=windVec?.z??windSpeed
  const wMag=max(hypot(wx,wz),windSpeed*.6)
  const targetYaw=atan2(wx,wz)
  sockPivot.rotation.y+=atan2(sin(targetYaw-sockPivot.rotation.y),cos(targetYaw-sockPivot.rotation.y))*min(1,dt*2.5)
  const inflate=clamp(wMag/11,0,1),baseDroop=(1-inflate)*1.05
  for(let s=0;s<sockSegs.length;s++){
   const flutter=sin(clock*(5.5+wMag*.45)-s*1.1)*(.03+.055*inflate)
   sockSegs[s].rotation.x=(s===0?baseDroop*.45:baseDroop*.18)+flutter
   sockSegs[s].rotation.y=cos(clock*(4.3+wMag*.35)-s*.9)*(.025+.05*inflate)
  }

  // Delta Highway Traffic
  const showTraffic=playerPos.y<1700
  carBody.visible=carCabin.visible=showTraffic
  const showCarLights=showTraffic&&lightsOn>.08
  headMesh.visible=tailMesh.visible=showCarLights
  if(showTraffic){
   let hi=0,ti=0
   for(let i=0;i<CAR_COUNT;i++){
    const c=cars[i]
    let z=c.z+clock*c.speed*c.dir
    z-=L*Math.round(z/L)
    const idx=(((z+L*.5)/roadStep|0)%ROAD_N+ROAD_N)&4095
    const baseYaw=lutYaw[idx],roadYaw=baseYaw+(c.dir>0?0:PI),laneOff=3.3
    const x=lutX[idx]-cos(roadYaw)*laneOff,zLane=z+sin(roadYaw)*laneOff
    const posDir=c.dir>0,y=sampleLane(z,posDir)
    if(y<1.8||y>180){
     carDummy.position.set(0,-9999,0);carDummy.scale.setScalar(.001);carDummy.updateMatrix()
     carBody.setMatrixAt(i,carDummy.matrix);carCabin.setMatrixAt(i,carDummy.matrix)
     if(showCarLights)for(let k=0;k<2;k++){headMesh.setMatrixAt(hi++,carDummy.matrix);tailMesh.setMatrixAt(ti++,carDummy.matrix)}
     continue
    }
    const slopePitch=atan2(sampleLane(z+(posDir?3:-3),posDir)-y,3)
    carDummy.position.set(x,y+.72*(c.truck?1.35:1),zLane)
    carDummy.rotation.set(-slopePitch,roadYaw,0,'YXZ')
    carDummy.scale.set(c.truck?1.18:1,c.truck?1.55:1,c.truck?1.85:1);carDummy.updateMatrix()
    carBody.setMatrixAt(i,carDummy.matrix)
    carDummy.position.y+=c.truck?.65:.58
    carDummy.scale.set(c.truck?1.12:1,c.truck?.85:1,c.truck?1.95:1);carDummy.updateMatrix()
    carCabin.setMatrixAt(i,carDummy.matrix)
    if(showCarLights){
     const len=c.truck?4.2:2.28,wid=c.truck?.92:.78
     const fx=sin(roadYaw),fz=cos(roadYaw),rx2=cos(roadYaw),rz=-sin(roadYaw)
     for(const s of [-1,1]){
      carDummy.scale.setScalar(1+lightsOn*.45)
      carDummy.position.set(x+fx*len+rx2*wid*s,y+.68,zLane+fz*len+rz*wid*s)
      carDummy.updateMatrix();headMesh.setMatrixAt(hi++,carDummy.matrix)
      carDummy.position.set(x-fx*len+rx2*wid*s,y+.70,zLane-fz*len+rz*wid*s)
      carDummy.updateMatrix();tailMesh.setMatrixAt(ti++,carDummy.matrix)
     }
    }
   }
   carBody.instanceMatrix.needsUpdate=carCabin.instanceMatrix.needsUpdate=true
   if(showCarLights){
    headMat.color.setRGB(2.4,2.25,1.85);tailMat.color.setRGB(2.2,.18,.12)
    headMesh.instanceMatrix.needsUpdate=tailMesh.instanceMatrix.needsUpdate=true
   }
  }

  // Update Bangladeshi Wooden Nouka Boats across River & Haor
  const showBoats=playerPos.y<1750
  for(const b of boats){
   if(!showBoats){b.g.visible=false;continue}
   let bx,bz,hdg
   if(b.inRiver){
    let z=b.cz+clock*b.speed*b.dir
    z-=L*Math.round(z/L)
    bz=z
    const rx=riverX(z),drx=(riverX(z+8)-riverX(z-8))/16
    // Seek deepest navigable channel side so Nouka never touches an emergent char sandbar!
    bx=rx+b.latBias+sin(clock*.22+b.ph)*12
    if(height(bx,bz)>-.9){
     bx=rx-b.latBias*1.35
     if(height(bx,bz)>-.9)bx=rx
    }
    hdg=atan2(-drx*b.dir,-b.dir)
   }else{
    const a=b.a+clock*b.sp
    bx=b.cx+cos(a)*b.r;bz=b.cz+sin(a)*b.r
    hdg=atan2(-sin(a)*Math.sign(b.sp),-cos(a)*Math.sign(b.sp))
   }
   const inView=hypot(bx-wxP,bz-wzP)<7500&&height(bx,bz)<-.55
   b.g.visible=inView
   if(!inView)continue
   b.g.position.set(bx,.06+sin(clock*1.5+b.ph)*.07,bz)
   b.g.rotation.set(sin(clock*1.2+b.ph)*.022,hdg,sin(clock*1.7+b.ph)*.04,'YXZ')
   b.lantern.visible=lightsOn>.14
  }
 }

 return {airport,chhotoBridges,update}
}
