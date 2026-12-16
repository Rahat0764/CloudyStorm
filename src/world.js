// Detailed Lakeshore Alpine Airport (weathered touchdown asphalt, ATC tower with
// rotating beacon & radar, arched hangars, fuel depot, parked planes, working PAPI
// glideslope boxes, sequential "rabbit" approach strobes & animated windsock),
// plus two-way valley highway traffic with night headlights and lake sailboats.
import * as T from 'three'
import {batchStaticMeshes} from './batch.js'
const V=T.Vector3,{sin,cos,PI,abs,max,min,atan2,hypot,floor}=Math,tau=PI*2
const clamp=(x,a=0,b=1)=>max(a,min(b,x))

function makeCanvas(w,h,draw){
 if(typeof document==='undefined')return null
 const c=document.createElement('canvas');c.width=w;c.height=h
 draw(c.getContext('2d'),w,h)
 return c
}

// High-resolution procedural runway asphalt, piano-key thresholds, numbers 36 / 18,
// aiming-point blocks and rubber tyre touchdown skid marks.
function createRunwayTexture(){
 const c=makeCanvas(512,2048,(g,w,h)=>{
  g.fillStyle='#35393f';g.fillRect(0,0,w,h)
  // Subtle aggregate asphalt noise & longitudinal paving seams
  for(let i=0;i<9000;i++){
   const x=(i*73)%w,y=(i*197)%h,v=44+((i*31)%24)
   g.fillStyle=`rgb(${v},${v+2},${v+5})`;g.fillRect(x,y,2,3)
  }
  g.fillStyle='rgba(20,22,26,.22)'
  for(const sx of [118,205,307,394])g.fillRect(sx,0,3,h)

  // Edge stripes & yellow shoulder chevrons
  g.fillStyle='#f4eed8'
  g.fillRect(18,22,10,h-44);g.fillRect(w-28,22,10,h-44)

  // Dashed runway centerline
  for(let y=170;y<h-170;y+=74)g.fillRect(w/2-5,y,10,42)

  // Draw threshold piano keys, runway designation & aiming blocks at both ends
  const drawEnd=(flip,label)=>{
   g.save()
   if(flip){g.translate(w,h);g.rotate(PI)}
   g.fillStyle='#f5efe0'
   // Threshold bar + 8 piano keys
   g.fillRect(28,32,w-56,12)
   for(let k=-4;k<=4;k++){
    if(k===0)continue
    g.fillRect(w/2+k*46-14,54,28,74)
   }
   // Runway designation ("36" at south end facing north, "18" at north end facing south)
   g.font='bold 72px system-ui,sans-serif'
   g.textAlign='center';g.textBaseline='middle'
   g.fillText(label,w/2,188)
   // Aiming-point blocks (1000 ft markers)
   g.fillRect(78,320,54,118);g.fillRect(w-132,320,54,118)
   // Touchdown zone bars
   for(const ty of [245,475]){
    g.fillRect(92,ty,18,46);g.fillRect(118,ty,18,46)
    g.fillRect(w-110,ty,18,46);g.fillRect(w-136,ty,18,46)
   }
   // Rubber tyre touchdown skid streaks!
   g.fillStyle='rgba(14,15,18,.34)'
   for(let s=0;s<65;s++){
    const ox=w/2+(((s*97)%260)-130)*((s%3?0.75:1.1))
    const oy=210+((s*151)%360)
    const len=36+(s*29)%85
    g.fillRect(ox-2.5,oy,5,len)
   }
   g.restore()
  }
  drawEnd(false,'18') // North end (z = -660) looking south
  drawEnd(true,'36')  // South end (z = +660) looking north (default takeoff!)
 })
 if(!c)return null
 const t=new T.CanvasTexture(c)
 t.colorSpace=T.SRGBColorSpace
 t.anisotropy=8
 return t
}

export function createWorld({scene,settlements,height,roadAt,riverX,L}){
 const airport=new T.Group()
 airport.position.set(865,32.18,-3350)
 ;(settlements||scene).add(airport)

 const mat=(color,roughness=.6,metalness=.12)=>new T.MeshStandardMaterial({color,roughness,metalness})
 const concrete=mat(0x696e75,.88,.04)
 const apronMat=mat(0x454a52,.84,.05)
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
 function cyl(p,m,x,y,z,rt,rb,h,seg=16,shadow=true){
  const o=new T.Mesh(new T.CylinderGeometry(rt,rb,h,seg),m)
  o.position.set(x,y,z);o.castShadow=shadow;o.receiveShadow=true;p.add(o);return o
 }

 // 1. Textured Main Asphalt Runway (58m x 1320m) + Paved Apron & Taxiways
 const rwyTex=createRunwayTexture()
 const rwyMat=new T.MeshStandardMaterial({
  color:rwyTex?0xffffff:0x3f444b,map:rwyTex,roughness:.82,metalness:.04,
 })
 const rwy=new T.Mesh(new T.BoxGeometry(58,.22,1320),rwyMat)
 rwy.receiveShadow=true;airport.add(rwy)

 // Paved Eastern Apron + Two Connecting Taxiways + Hold-short lines
 box(airport,apronMat,68,-.02,165,78,.20,330,false)
 box(airport,apronMat,40,-.01,45,30,.20,26,false)
 box(airport,apronMat,40,-.01,285,30,.20,26,false)
 box(airport,yellowPaint,42,.11,45,24,.02,.45,false)
 box(airport,yellowPaint,42,.11,285,24,.02,.45,false)
 box(airport,yellowPaint,54,.11,165,.45,.02,240,false)
 // Hold-short bars
 for(const tz of [45,285]){
  box(airport,yellowPaint,31.5,.115,tz,.5,.02,20,false)
  box(airport,crimson,32.4,.115,tz,.5,.02,20,false)
 }

 // 2. Runway Edge Lights, Threshold Green/Red Bars, Blue Taxi Lights & Sequential Rabbit Strobes
 const edgeLampMat=new T.MeshBasicMaterial({color:0xfff0c2})
 const taxiLampMat=new T.MeshBasicMaterial({color:0x3b82f6})
 const threshGreen=new T.MeshBasicMaterial({color:0x34f57a})
 const threshRed=new T.MeshBasicMaterial({color:0xff3b2f})

 const edgeGeo=new T.SphereGeometry(.38,8,6)
 const edgeCount=48
 const edgeLamps=new T.InstancedMesh(edgeGeo,edgeLampMat,edgeCount)
 const dummy=new T.Object3D();let ei=0
 for(const side of [-1,1])for(let j=-11;j<=12;j++){
  dummy.position.set(side*29.8,.45,j*54);dummy.scale.setScalar(1);dummy.updateMatrix()
  edgeLamps.setMatrixAt(ei++,dummy.matrix)
 }
 edgeLamps.count=ei;airport.add(edgeLamps)

 // Threshold green/red wingbars at +/- 656m
 for(const end of [-1,1]){
  for(let k=-6;k<=6;k++){
   if(k===0)continue
   const m=k>0?threshGreen:threshRed
   const lamp=new T.Mesh(edgeGeo,m)
   lamp.position.set(k*4.1,.42,end*656)
   airport.add(lamp)
  }
 }
 // Blue taxiway edge markers
 for(const tz of [32,58,272,298])for(const tx of [33,48]){
  const tl=new T.Mesh(new T.SphereGeometry(.26,6,5),taxiLampMat)
  tl.position.set(tx,.35,tz);airport.add(tl)
 }

 // Sequential "Rabbit" Approach Lead-In Strobe Lights (south & north ends)
 const rabbitLamps=[]
 for(const end of [-1,1]){
  for(let i=0;i<8;i++){
   const z=end*(695+i*48)
   // Crossbar light trestle
   box(airport,darkSteel,0,-.3,z,8,.22,.28,false)
   cyl(airport,darkSteel,-3.2,-1.6,z,.14,.14,2.8,6,false)
   cyl(airport,darkSteel, 3.2,-1.6,z,.14,.14,2.8,6,false)
   const m=new T.MeshBasicMaterial({color:0xffffff})
   const bulb=new T.Mesh(new T.SphereGeometry(.52,8,6),m)
   bulb.position.set(0,.22,z)
   airport.add(bulb)
   rabbitLamps.push({m,bulb,idx:i})
  }
 }

 // 3. Working 4-Box PAPI Glideslope Indicators (Runway 36 south end & Runway 18 north end)
 const papiLenses=[]
 function makePapi(x,z,dirZ){
  const units=[]
  for(let i=0;i<4;i++){
   const ux=x+(dirZ>0?-1:1)*i*3.1
   box(airport,darkSteel,ux,.34,z,1.3,.52,1.5)
   cyl(airport,steel,ux,.1,z,.12,.14,.3,6,false)
   const lm=new T.MeshBasicMaterial({color:0xffffff})
   const lens=new T.Mesh(new T.SphereGeometry(.38,10,8),lm)
   lens.position.set(ux,.38,z+dirZ*.78)
   airport.add(lens)
   papiLenses.push(lens)
   units.push(lm)
  }
  return {x:865+x,y:32.5,z:-3350+z,dirZ,units}
 }
 const papis=[
  makePapi(-34, 495, 1),  // Rwy 36 approach from south (+Z)
  makePapi( 34,-495,-1),  // Rwy 18 approach from north (-Z)
 ]

 // 4. Air Traffic Control Tower + Rotating Green/White Aerodrome Beacon + Spinning Radar
 const tx=72,tz=36
 cyl(airport,concrete,tx,8.5,tz,3.6,4.6,17,8)
 box(airport,darkSteel,tx,17.4,tz,10.2,.7,10.2)
 // Observation balcony safety railing posts
 for(const rx of [-4.8,4.8])for(const rz of [-4.8,0,4.8])box(airport,steel,tx+rx,18.3,tz+rz,.16,1.1,.16,false)
 // Angled 8-sided ATC glass cab + warm interior ceiling core
 const cab=cyl(airport,towerGlass,tx,19.8,tz,4.7,3.9,4.1,8,false)
 const cabCore=cyl(airport,warmGlow,tx,19.6,tz,2.4,2.2,3.2,8,false)
 cyl(airport,darkSteel,tx,22.1,tz,5.1,4.8,.55,8)
 cyl(airport,crimson,tx,22.5,tz,3.2,4.9,.4,8)
 // Spinning ATC radar bar
 const radar=new T.Group();radar.position.set(tx,23.3,tz);airport.add(radar)
 cyl(radar,steel,0,-.3,0,.22,.28,.7,8)
 box(radar,ivory,0,.25,0,3.8,.45,.28)
 // Rotating Aerodrome Beacon on mast
 const beaconHead=new T.Group();beaconHead.position.set(tx,25.0,tz);airport.add(beaconHead)
 cyl(airport,steel,tx,24.0,tz,.10,.14,1.6,8)
 const bGreen=new T.Mesh(new T.SphereGeometry(.42,10,8),new T.MeshBasicMaterial({color:0x44ff88}))
 bGreen.position.z=.36
 const bWhite=new T.Mesh(new T.SphereGeometry(.42,10,8),new T.MeshBasicMaterial({color:0xfff8e0}))
 bWhite.position.z=-.36
 beaconHead.add(bGreen,bWhite)

 // 5. Three Arched Barrel-Roof Steel Hangars + Warm Interior Spill + Fuel Depot + Parked Planes
 const archGeo=new T.CylinderGeometry(21,21,42,20,1,false,0,PI)
 archGeo.rotateZ(PI/2);archGeo.rotateY(PI/2);archGeo.scale(1,.36,1)
 for(let j=0;j<3;j++){
  const hz=126+j*64
  box(airport,steel,80,5.5,hz,40,11,42)
  const roof=new T.Mesh(archGeo,j===1?darkSteel:crimson)
  roof.position.set(80,11,hz);roof.castShadow=roof.receiveShadow=true;airport.add(roof)
  // Hangar doors facing runway (-X)
  if(j===0){
   // Partially open hangar with warm illuminated interior!
   box(airport,darkSteel,59.8,5.0,hz-11,.6,9.8,13)
   box(airport,darkSteel,59.8,5.0,hz+11,.6,9.8,13)
   box(airport,warmGlow,61.2,4.8,hz,.4,9.2,11,false)
  }else{
   box(airport,darkSteel,59.8,5.0,hz,.6,9.8,34)
   box(airport,crimson,59.4,9.4,hz,.3,1.1,34.4,false)
  }
 }
 // Aviation Fuel Depot (twin horizontal white tanks + hazard bands)
 for(const fz of [292,302]){
  const tank=cyl(airport,ivory,82,2.6,fz,1.8,1.8,13,16)
  tank.rotation.z=PI/2
  const band=cyl(airport,crimson,82,2.6,fz,1.84,1.84,1.4,16,false)
  band.rotation.z=PI/2
  box(airport,concrete,78,.8,fz,1.2,1.6,3.2)
  box(airport,concrete,86,.8,fz,1.2,1.6,3.2)
 }
 // Two static parked light aircraft on the apron
 for(const [px,pz,pyaw,colMat] of [[50,92,-.45,crimson],[50,235,-2.55,darkSteel]]){
  const st=new T.Group();st.position.set(px,1.2,pz);st.rotation.y=pyaw;airport.add(st)
  box(st,ivory,0,0,0,1.0,.95,5.8)
  box(st,colMat,0,.68,-.5,10.2,.14,1.45)
  box(st,colMat,0,.15,2.5,3.2,.10,.85)
  box(st,colMat,0,.65,2.6,.12,1.1,.9)
  cyl(st,darkSteel,-.9,-.8,-.5,.32,.32,.22,12).rotation.z=PI/2
  cyl(st,darkSteel, .9,-.8,-.5,.32,.32,.22,12).rotation.z=PI/2
 }

 // 6. Animated International-Orange & White Segmented Windsock beside Threshold 36
 const sockPivot=new T.Group()
 sockPivot.position.set(-38,0,455)
 airport.add(sockPivot)
 cyl(sockPivot,ivory,0,3.2,0,.09,.13,6.4,10)
 // White segmented ground circle around windsock mast
 const ringMarker=new T.Mesh(new T.RingGeometry(4.2,4.9,24),new T.MeshBasicMaterial({color:0xf5efe0,side:T.DoubleSide}))
 ringMarker.rotation.x=-PI/2;ringMarker.position.y=.12;sockPivot.add(ringMarker)
 const sockArm=new T.Group();sockArm.position.set(0,6.3,0);sockPivot.add(sockArm)
 const orangeMat=mat(0xff5a1f,.75,.02)
 const sockSegs=[]
 for(let s=0;s<5;s++){
  const seg=new T.Group()
  const r0=.46-s*.055,r1=.405-s*.055,len=.68
  const cone=new T.Mesh(new T.CylinderGeometry(r0,r1,len,12,1,true),s%2===0?orangeMat:ivory)
  cone.material.side=T.DoubleSide
  cone.rotation.x=PI/2;cone.position.z=len*.5
  seg.add(cone)
  if(s===0)sockArm.add(seg)
  else sockSegs[s-1].add(seg)
  if(s>0)seg.position.z=len
  sockSegs.push(seg)
 }

 // 7. Living Two-Way Valley Highway Traffic (cars & coaches with automatic night headlights/taillights!)
 const CAR_COUNT=52
 const carBody=new T.InstancedMesh(new T.BoxGeometry(2.1,1.35,4.5),new T.MeshStandardMaterial({roughness:.32,metalness:.25}),CAR_COUNT)
 const carCabin=new T.InstancedMesh(new T.BoxGeometry(1.78,.85,2.3),new T.MeshStandardMaterial({color:0x1d2a38,roughness:.18,metalness:.3}),CAR_COUNT)
 const headMat=new T.MeshBasicMaterial({color:0xfff6d6})
 const tailMat=new T.MeshBasicMaterial({color:0xff281e})
 const headMesh=new T.InstancedMesh(new T.SphereGeometry(.24,6,5),headMat,CAR_COUNT*2)
 const tailMesh=new T.InstancedMesh(new T.SphereGeometry(.22,6,5),tailMat,CAR_COUNT*2)
 carBody.castShadow=true
 carBody.frustumCulled=carCabin.frustumCulled=headMesh.frustumCulled=tailMesh.frustumCulled=false
 const carPalette=[0xd93829,0xf2efe9,0x2458a6,0xe5a93b,0x2b313a,0x3c8c64,0xc8cfd8]
 const cars=[]
 const col=new T.Color()
 let seed=77123
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 for(let i=0;i<CAR_COUNT;i++){
  const dir=i%2?1:-1
  cars.push({
   z:(i/CAR_COUNT-.5)*L+rnd()*420,
   dir,
   speed:17+rnd()*11,
   truck:i%7===0,
  })
  carBody.setColorAt(i,col.setHex(carPalette[i%carPalette.length]))
 }
 settlements.add(carBody,carCabin,headMesh,tailMesh)

 // 8. Scenic Multi-Arch Stone River Bridges + Waterside Timber Piers + Sailboats
 const bridgeGroup=new T.Group()
 const stoneBridgeMat=mat(0x9b9284,.88,.04)
 const stoneTrimMat=mat(0xc9bfae,.84,.04)
 if(riverX){
  for(const bz of [-1250,-5450,1450,4150,-7850]){
   const rx=riverX(bz),rxNext=riverX(bz+12),rAngle=atan2(rxNext-rx,12)
   // Measure exact riverbank terrace span & bank elevation at bz so abutments sit flush on both shores
   let halfSpan=68,bankH=11.5
   for(let d=52;d<=135;d+=6){
    const hL=height(rx-d,bz),hR=height(rx+d,bz)
    if(hL>8.5&&hR>8.5){halfSpan=d;bankH=min(24,(hL+hR)*.5);break}
   }
   const wSpan=halfSpan*2+10
   const deckY=max(10.5,bankH+.4)
   const br=new T.Group()
   br.position.set(rx,0,bz)
   br.rotation.y=rAngle+PI/2
   // Roadway deck + stone parapet walls + shore abutment plinths
   box(br,apronMat,0,deckY,0,10.5,.75,wSpan)
   for(const sx of [-4.8,4.8])box(br,stoneTrimMat,sx,deckY+1.0,0,.85,1.35,wSpan)
   for(const end of [-1,1]){
    const endH=max(2,height(rx+end*(halfSpan+14),bz))
    const rampY=(deckY+endH)*.5
    const ramp=box(br,stoneBridgeMat,0,rampY-.4,end*(wSpan*.5+13),10.8,2.2,28)
    ramp.rotation.x=end*clamp((deckY-endH)/28,-.22,.28)
   }
   // Masonry river piers + cutwaters + warm bridge lanterns
   const nPiers=max(3,floor(wSpan/36))
   for(let p=0;p<=nPiers;p++){
    const pz=-wSpan*.40+p*(wSpan*.80/nPiers)
    box(br,stoneBridgeMat,0,deckY*.5-5,pz,11.4,deckY+10,4.6)
    for(const sx of [-4.8,4.8]){
     cyl(br,darkSteel,sx,deckY+2.6,pz,.10,.12,2.1,6,false)
     const bl=new T.Mesh(new T.SphereGeometry(.30,8,6),warmGlow)
     bl.position.set(sx,deckY+3.7,pz);br.add(bl)
    }
   }
   bridgeGroup.add(br)
  }
  // Cozy Wooden Lakeshore Pier anchored directly into the eastern sandy beach (x=584 -> x=540 shallow cove)
  const pier=new T.Group();pier.position.set(584,1.45,-3350);bridgeGroup.add(pier)
  const woodPierMat=mat(0x6e4b2e,.88,.04)
  box(pier,woodPierMat,-21,0,0,46,.38,5.6)
  box(pier,woodPierMat,-41,0,8,7.5,.38,18)
  for(let px=-42;px<=0;px+=7)for(const pz of [-2.4,2.4])cyl(pier,woodPierMat,px,-3.6,pz,.22,.22,7.6,6)
  batchStaticMeshes(bridgeGroup)
  settlements.add(bridgeGroup)
 }

 // Graceful Alpine Lake & River Sailboats
 const boats=[]
 const sailMat=new T.MeshStandardMaterial({color:0xfaf6ec,roughness:.55,side:T.DoubleSide})
 const hullColors=[0x16385c,0xb83227,0xf5f0e4,0x23685a,0xd48b2a]
 const sailGeo=new T.BufferGeometry()
 sailGeo.setAttribute('position',new T.Float32BufferAttribute([
  0,0,0,  0,9.6,0,  0,.5,4.6,
  0,.8,-.3, 0,8.2,0, 0,1.0,-3.1,
 ],3))
 sailGeo.computeVertexNormals()
 for(let i=0;i<12;i++){
  const b=new T.Group()
  const hull=new T.Mesh(new T.CylinderGeometry(1.4,.85,8.2,10),mat(hullColors[i%hullColors.length],.35,.12))
  hull.rotation.x=PI/2;hull.scale.set(1,.42,1);hull.position.y=.25;hull.castShadow=true
  const deckB=new T.Mesh(new T.BoxGeometry(2.1,.18,6.4),ivory);deckB.position.y=.52
  const mast=cyl(b,steel,0,5.3,-.2,.08,.10,9.8,8,false)
  const sail=new T.Mesh(sailGeo,sailMat);sail.position.set(0,.9,-.2);sail.castShadow=true
  const lantern=new T.Mesh(new T.SphereGeometry(.22,6,5),warmGlow);lantern.position.set(0,10.3,-.2)
  b.add(hull,deckB,mast,sail,lantern)
  batchStaticMeshes(b,new Set([lantern]))
  settlements.add(b)
  const ang=i/12*tau+rnd()*.4,rad=155+rnd()*510
  boats.push({
   g:b,lantern,
   cx:-350+cos(ang)*rad*.80,
   cz:-3350+sin(ang)*rad*1.02,
   r:55+rnd()*95,
   a:rnd()*tau,
   sp:(.016+rnd()*.018)*(i%2?1:-1),
   ph:rnd()*tau,
  })
 }

 // Collapse ~185 static airport structures into ~10 per-material batched meshes (0% visual change!)
 batchStaticMeshes(airport,new Set([
  rwy,edgeLamps,radar,beaconHead,cabCore,sockPivot,
  ...rabbitLamps.map(r=>r.bulb),
  ...papiLenses,
 ]))

 const carDummy=new T.Object3D()
 // Pre-baked O(1) highway geometry lookup table (eliminates 104 per-frame height() octaves!)
 const ROAD_N=4096,roadStep=L/ROAD_N
 const lutX=new Float32Array(ROAD_N),lutYaw=new Float32Array(ROAD_N)
 const lutYP=new Float32Array(ROAD_N),lutYN=new Float32Array(ROAD_N)
 for(let i=0;i<ROAD_N;i++){
  const z=-L*.5+i*roadStep,xc=roadAt(z)
  const yaw=atan2((roadAt(z+4)-roadAt(z-4))/8,1)
  lutX[i]=xc;lutYaw[i]=yaw
  lutYP[i]=height(xc-cos(yaw)*3.3,z+sin(yaw)*3.3)
  lutYN[i]=height(xc+cos(yaw)*3.3,z-sin(yaw)*3.3)
 }
 const sampleLane=(z,posDir)=>{
  const u=((z+L*.5)/roadStep%ROAD_N+ROAD_N)%ROAD_N
  const i0=u|0,i1=(i0+1)&4095,f=u-i0
  const arr=posDir?lutYP:lutYN
  return arr[i0]*(1-f)+arr[i1]*f
 }

 function update({dt,clock,playerPos,windVec,windSpeed=4,night=0,dusk=0,wetness=0}){
  const lightsOn=clamp(night*1.4+dusk*.85+wetness*.35,0,1)
  // Wet runway & apron mirror sheen during Rain / Thunderstorm!
  rwyMat.roughness=.82-wetness*.64
  rwyMat.metalness=.04+wetness*.18
  apronMat.roughness=.84-wetness*.64

  // ATC rotating beacon, radar & warm interior lights
  radar.rotation.y=clock*1.35
  beaconHead.rotation.y=clock*2.6
  beaconHead.visible=lightsOn>.12
  cabCore.visible=lightsOn>.18
  edgeLamps.visible=true
  edgeLampMat.color.setHex(lightsOn>.15?0xfff2c6:0x9aa0a8)

  // Sequential "Rabbit" approach strobe pulse (sweeps toward runway every 0.85s)
  const pulse=((1-(clock*1.25)%1)*10)
  for(const r of rabbitLamps){
   const d=abs(r.idx-pulse)
   const flash=d<1.15?(1-d/1.15):0
   const br=clamp(.15+lightsOn*.35+flash*1.8,0,2)
   r.m.color.setRGB(br,br,br*.96)
   r.bulb.scale.setScalar(.75+flash*.55)
  }

  // Working 4-light PAPI glideslope calculation (ideal 3.0 deg = 2 White, 2 Red!)
  const wxP=playerPos.x-L*Math.round(playerPos.x/L),wzP=playerPos.z-L*Math.round(playerPos.z/L)
  for(const p of papis){
   const dz=(wzP-p.z)*p.dirZ
   const dx=abs(wxP-p.x)
   const dist=max(1,hypot(dx,dz))
   const deg=dz>20?atan2(playerPos.y-p.y,dist)*180/PI:3.0
   // Threshold angles: 3.5, 3.1, 2.8, 2.5 deg
   const thresholds=[3.5,3.1,2.8,2.5]
   for(let i=0;i<4;i++){
    if(deg>=thresholds[i])p.units[i].color.setRGB(2.2,2.15,1.95) // Crisp HDR White
    else p.units[i].color.setRGB(2.4,.22,.14)                  // Crisp HDR Red
   }
  }

  // Windsock orientation & droop/flutter based on live wind
  const wx=windVec?.x??0,wz=windVec?.z??windSpeed
  const wMag=max(hypot(wx,wz),windSpeed*.6)
  const targetYaw=atan2(wx,wz)
  sockPivot.rotation.y+=atan2(sin(targetYaw-sockPivot.rotation.y),cos(targetYaw-sockPivot.rotation.y))*min(1,dt*2.5)
  const inflate=clamp(wMag/11,0,1)
  const baseDroop=(1-inflate)*1.05
  for(let s=0;s<sockSegs.length;s++){
   const flutter=sin(clock*(5.5+wMag*.45)-s*1.1)*(.03+.055*inflate)
   sockSegs[s].rotation.x=(s===0?baseDroop*.45:baseDroop*.18)+flutter
   sockSegs[s].rotation.y=cos(clock*(4.3+wMag*.35)-s*.9)*(.025+.05*inflate)
  }

  // Update Two-Way Valley Highway Traffic (O(1) pre-baked road table; culled high above the cloud sea!)
  const showTraffic=playerPos.y<1750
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
    const baseYaw=lutYaw[idx]
    const roadYaw=baseYaw+(c.dir>0?0:PI)
    const laneOff=3.3
    const x=lutX[idx]-cos(roadYaw)*laneOff,zLane=z+sin(roadYaw)*laneOff
    const posDir=c.dir>0
    const y=sampleLane(z,posDir)
    if(y<12||y>220){
     carDummy.position.set(0,-9999,0);carDummy.scale.setScalar(.001);carDummy.updateMatrix()
     carBody.setMatrixAt(i,carDummy.matrix);carCabin.setMatrixAt(i,carDummy.matrix)
     if(showCarLights){for(let k=0;k<2;k++){headMesh.setMatrixAt(hi++,carDummy.matrix);tailMesh.setMatrixAt(ti++,carDummy.matrix)}}
     continue
    }
    const slopePitch=atan2(sampleLane(z+(posDir?3:-3),posDir)-y,3)
    carDummy.position.set(x,y+.72*(c.truck?1.35:1),zLane)
    carDummy.rotation.set(-slopePitch,roadYaw,0,'YXZ')
    carDummy.scale.set(c.truck?1.18:1,c.truck?1.55:1,c.truck?1.85:1)
    carDummy.updateMatrix()
    carBody.setMatrixAt(i,carDummy.matrix)

    carDummy.position.y+=c.truck?.65:.58
    carDummy.scale.set(c.truck?1.12:1,c.truck?.85:1,c.truck?1.95:1)
    carDummy.updateMatrix()
    carCabin.setMatrixAt(i,carDummy.matrix)

    if(showCarLights){
     const len=(c.truck?4.2:2.28),wid=(c.truck?.92:.78)
     const fx=sin(roadYaw),fz=cos(roadYaw),rx=cos(roadYaw),rz=-sin(roadYaw)
     for(const s of [-1,1]){
      carDummy.scale.setScalar(1+lightsOn*.45)
      carDummy.position.set(x+fx*len+rx*wid*s,y+.68,zLane+fz*len+rz*wid*s)
      carDummy.updateMatrix();headMesh.setMatrixAt(hi++,carDummy.matrix)
      carDummy.position.set(x-fx*len+rx*wid*s,y+.70,zLane-fz*len+rz*wid*s)
      carDummy.updateMatrix();tailMesh.setMatrixAt(ti++,carDummy.matrix)
     }
    }
   }
   carBody.instanceMatrix.needsUpdate=true
   carCabin.instanceMatrix.needsUpdate=true
   if(showCarLights){
    headMat.color.setRGB(2.4,2.25,1.85)
    tailMat.color.setRGB(2.2,.18,.12)
    headMesh.instanceMatrix.needsUpdate=true
    tailMesh.instanceMatrix.needsUpdate=true
   }
  }

  // Update Drifting Lake Sailboats (skip per-frame trig when high above clouds or >6.5km from lake)
  const nearBoats=playerPos.y<1800&&hypot(wxP+350,wzP+3350)<6500
  for(const b of boats){
   b.g.visible=nearBoats
   if(!nearBoats)continue
   const a=b.a+clock*b.sp
   const bx=b.cx+cos(a)*b.r,bz=b.cz+sin(a)*b.r
   const hdg=atan2(-sin(a)*Math.sign(b.sp),-cos(a)*Math.sign(b.sp))
   b.g.position.set(bx,sin(clock*1.4+b.ph)*.12,bz)
   b.g.rotation.set(sin(clock*1.1+b.ph)*.03,hdg,sin(clock*1.6+b.ph)*.06+.08*clamp(wMag/10,0,1),'YXZ')
   b.lantern.visible=lightsOn>.15
  }
 }

 return {airport,update}
}
