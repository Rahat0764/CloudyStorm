// Procedural high-detail STOL bush aircraft (S2-CS1): clearcoat aviation paint,
// riveted panel bump map, NACA-2412 airfoil wings, articulated flaps/ailerons/
// elevators/rudder/yoke/tailwheel, glass-cockpit interior, 3-blade scimitar prop
// with motion-blur disc, aviation wingtip nav lights & wingtip vortices (headlights removed).
import * as T from 'three/webgpu'
import {batchStaticMeshes} from '../core/batch.js'
const V=T.Vector3,{sin,cos,PI,abs,max,min,sqrt,pow,sign}=Math,tau=PI*2
const clamp=(x,a=0,b=1)=>max(a,min(b,x))

function makeCanvas(w,h,draw){
 if(typeof document==='undefined')return null
 const c=document.createElement('canvas');c.width=w;c.height=h
 draw(c.getContext('2d'),w,h)
 return c
}

// Procedural riveted aluminium panel-line & micro-roughness bump map.
function createPanelTextures(){
 const bumpCanvas=makeCanvas(512,512,(g,w,h)=>{
  g.fillStyle='#808080';g.fillRect(0,0,w,h)
  g.strokeStyle='#5a5a5a';g.lineWidth=1.5
  for(let y=32;y<h;y+=64){g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke()}
  for(let x=48;x<w;x+=96){g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke()}
  // Rivet rows flanking panel seams
  for(let y=32;y<h;y+=64)for(let x=6;x<w;x+=10){
   g.fillStyle='#9c9c9c';g.fillRect(x,y-5,2,2);g.fillRect(x,y+4,2,2)
  }
  for(let x=48;x<w;x+=96)for(let y=6;y<h;y+=10){
   g.fillStyle='#969696';g.fillRect(x-5,y,2,2);g.fillRect(x+4,y,2,2)
  }
  // Inspection hatches
  g.strokeStyle='#666';g.strokeRect(112,76,36,24);g.strokeRect(304,204,42,26)
 })
 if(!bumpCanvas)return {bump:null}
 const bump=new T.CanvasTexture(bumpCanvas)
 bump.wrapS=bump.wrapT=T.RepeatWrapping;bump.repeat.set(3,3)
 return {bump}
}

// Procedural radial tyre tread bump + sidewall texture.
function createTyreTexture(){
 const c=makeCanvas(256,128,(g,w,h)=>{
  g.fillStyle='#22252a';g.fillRect(0,0,w,h)
  g.fillStyle='#14161a'
  for(let x=0;x<w;x+=16){
   g.fillRect(x,18,9,36);g.fillRect((x+8)%w,74,9,36)
  }
  g.strokeStyle='#353941';g.lineWidth=3
  g.beginPath();g.moveTo(0,64);g.lineTo(w,64);g.stroke()
 })
 if(!c)return null
 const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(4,1)
 t.colorSpace=T.SRGBColorSpace
 return t
}

// Procedural prop motion-blur disc with subtle stroboscopic blade streaks & safety tip ring.
function createPropDiscTexture(){
 const c=makeCanvas(256,256,(g,w,h)=>{
  const cx=w/2,cy=h/2
  for(let i=0;i<90;i++){
   const a=i*tau/90
   const streak=.10+.16*pow(.5+.5*cos(a*3),2.2)
   g.strokeStyle=`rgba(230,236,244,${streak.toFixed(3)})`
   g.lineWidth=4
   g.beginPath();g.moveTo(cx+cos(a)*18,cy+sin(a)*18);g.lineTo(cx+cos(a)*122,cy+sin(a)*122);g.stroke()
  }
  // Safety tip ring (gold/crimson)
  g.strokeStyle='rgba(238,184,82,0.42)';g.lineWidth=6
  g.beginPath();g.arc(cx,cy,116,0,tau);g.stroke()
  g.strokeStyle='rgba(198,50,31,0.32)';g.lineWidth=4
  g.beginPath();g.arc(cx,cy,109,0,tau);g.stroke()
 })
 if(!c)return null
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace
 return t
}

// Procedural backlit glass-cockpit PFD/MFD avionics texture.
function createAvionicsTexture(){
 const c=makeCanvas(512,192,(g,w,h)=>{
  g.fillStyle='#0d131b';g.fillRect(0,0,w,h)
  // Left PFD screen & Right MFD moving map screen
  for(const [sx,sw,isMap] of [[24,210,false],[274,210,true]]){
   g.fillStyle='#071019';g.fillRect(sx-4,16,sw+8,156)
   if(!isMap){
    g.fillStyle='#1f6fb8';g.fillRect(sx,20,sw,74)
    g.fillStyle='#6c4928';g.fillRect(sx,94,sw,74)
    g.strokeStyle='#ffffff';g.lineWidth=2;g.beginPath();g.moveTo(sx,94);g.lineTo(sx+sw,94);g.stroke()
    // Pitch ladder & flight director chevron
    g.strokeStyle='#7cffc4';g.lineWidth=2.5
    for(const dy of [-36,-18,18,36]){g.beginPath();g.moveTo(sx+76,94+dy);g.lineTo(sx+134,94+dy);g.stroke()}
    g.strokeStyle='#ffd24c';g.lineWidth=3.5
    g.beginPath();g.moveTo(sx+68,96);g.lineTo(sx+94,96);g.lineTo(sx+105,105);g.lineTo(sx+116,96);g.lineTo(sx+142,96);g.stroke()
    // Speed & altitude tapes
    g.fillStyle='rgba(6,14,22,0.72)';g.fillRect(sx,20,38,148);g.fillRect(sx+sw-42,20,42,148)
    g.fillStyle='#7cffc4';g.font='bold 16px monospace';g.fillText('145',sx+5,99);g.fillText('1250',sx+sw-40,99)
   }else{
    g.fillStyle='#0b2234';g.fillRect(sx,20,sw,148)
    g.strokeStyle='#246388';g.lineWidth=1.5
    for(const r of [34,64,94]){g.beginPath();g.arc(sx+sw/2,126,r,PI,tau);g.stroke()}
    // Lake + terrain + magenta flight course
    g.fillStyle='#165b78';g.beginPath();g.ellipse(sx+82,88,36,24,.3,0,tau);g.fill()
    g.strokeStyle='#ff56d8';g.lineWidth=3;g.beginPath();g.moveTo(sx+sw/2,138);g.lineTo(sx+sw/2,32);g.stroke()
    // Engine EIS bars
    g.fillStyle='#3be28f';g.fillRect(sx+10,30,14,96);g.fillRect(sx+30,44,14,82)
   }
  }
 })
 if(!c)return null
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace
 return t
}

function createRegistrationTexture(text,fg='#102a45'){
 const c=makeCanvas(512,128,(g,w,h)=>{
  g.clearRect(0,0,w,h)
  g.fillStyle=fg;g.font='italic 800 92px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle'
  g.fillText(text,w/2,h/2+4)
 })
 if(!c)return null
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace
 return t
}

// Crisp painted aviation clearcoat fuselage livery texture (flush crimson/navy/gold cheatlines & cabin door seam!)
function createFuselageLiveryTexture(){
 const c=makeCanvas(1024,512,(g,w,h)=>{
  g.fillStyle='#faf2e1';g.fillRect(0,0,w,h)
  // Lower belly navy anti-glare / mud-guard tone (around u = 0.75 +/- 0.14 => x = 620..910)
  g.fillStyle='#102842';g.fillRect(625,0,286,h)
  g.fillStyle='#e4ad56';g.fillRect(615,0,10,h);g.fillRect(911,0,10,h)
  // Sweeping side cheatlines along both flanks (u ~ 0.0 / 1.0 right side and u ~ 0.5 left side)
  for(const cx of [0, 512, 1024]){
   // Crimson primary cheatline
   g.fillStyle='#b8241b';g.fillRect(cx-26,72,52,h-92)
   // Champagne gold accent pinstripe
   g.fillStyle='#e4ad56';g.fillRect(cx-37,84,8,h-110);g.fillRect(cx+29,84,8,h-110)
   // Deep navy lower accent stripe
   g.fillStyle='#0e2640';g.fillRect(cx-48,92,10,h-118);g.fillRect(cx+38,92,10,h-118)
  }
  // Subtle cabin door seam outline
  g.strokeStyle='rgba(20,38,58,0.35)';g.lineWidth=3
  g.strokeRect(18,125,68,128);g.strokeRect(494-68,125,68,128)
 })
 if(!c)return null
 const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping
 t.colorSpace=T.SRGBColorSpace
 return t
}

// True NACA-2412 cambered airfoil cross-section loft along span (+X).
function airfoilLoft(sections,segAround=42){
 const pts=[],uvs=[],idx=[]
 const profile=[]
 for(let j=0;j<=segAround;j++){
  const theta=j*tau/segAround
  const xc=.5*(1+cos(theta))
  const upper=theta<=PI
  const yt=5*.12*(.2969*sqrt(max(xc,0))-.1260*xc-.3516*xc*xc+.2843*pow(xc,3)-.1015*pow(xc,4))
  const yc=xc<.4?(.02/.16)*(.8*xc-xc*xc):(.02/.36)*((1-.8)+.8*xc-xc*xc)
  profile.push([xc,yc+(upper?yt:-yt),j/segAround])
 }
 const ring=profile.length
 sections.forEach(([x,chord,thick,yOff,zLE],si)=>{
  for(const [xc,vy,u] of profile){
   pts.push(x,yOff+vy*chord*thick,zLE+xc*chord)
   uvs.push(x*.35,u)
  }
  if(si<sections.length-1){
   const base=si*ring
   for(let j=0;j<ring-1;j++){
    const a=base+j,b=base+j+1
    idx.push(a,b,a+ring, a+ring,b,b+ring)
   }
  }
 })
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
 g.setIndex(idx);g.computeVertexNormals()
 return g
}

// Super-ellipse cabin fuselage loft along Z (56 radial segments for silky reflection highlights).
function fuselageLoft(rows,seg=56){
 const pts=[],uvs=[],idx=[]
 rows.forEach(([z,rx,ry,cy,power=2],ri)=>{
  for(let j=0;j<=seg;j++){
   const a=j*tau/seg,ca=cos(a),sa=sin(a)
   const expP=2/power
   const x=rx*sign(ca)*pow(abs(ca),expP)
   const y=cy+ry*sign(sa)*pow(abs(sa),expP)
   pts.push(x,y,z)
   uvs.push(j/seg,(z+2.5)/7)
  }
  if(ri<rows.length-1){
   const ring=seg+1,base=ri*ring
   for(let j=0;j<seg;j++){
    const a=base+j,b=a+1
    idx.push(a,b,a+ring, a+ring,b,b+ring)
   }
  }
 })
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
 g.setIndex(idx);g.computeVertexNormals()
 return g
}

export function buildAircraft(scene,craft){
 const {bump}=createPanelTextures()
 const tyreTex=createTyreTexture()
 const propDiscTex=createPropDiscTexture()
 const avionicsTex=createAvionicsTexture()
 const fuselageTex=createFuselageLiveryTexture()
 const wingRegTex=createRegistrationTexture('S2-CS1','#102a45')
 const sideRegTex=createRegistrationTexture('S2-CS1','#102a45')

 const coat=(color,roughness=.18,metalness=.14,useBump=true,map=null)=>new T.MeshPhysicalMaterial({
  color,map,roughness,metalness,clearcoat:.96,clearcoatRoughness:.055,envMapIntensity:1.48,
  bumpMap:useBump?bump:null,bumpScale:.0038,side:T.DoubleSide,
 })
 const ivory=coat(0xfaf2e1,.19,.10)
 const fuselageLiveryMat=fuselageTex?coat(0xffffff,.18,.11,true,fuselageTex):ivory
 const crimson=coat(0xb8241b,.17,.18)
 const navy=coat(0x0e2640,.17,.22)
 const gold=coat(0xe4ad56,.20,.62,false)
 const chrome=new T.MeshPhysicalMaterial({color:0xe6ecf4,metalness:.95,roughness:.08,clearcoat:.85,envMapIntensity:1.55})
 const brushed=new T.MeshStandardMaterial({color:0x9ea5ad,metalness:.78,roughness:.26,envMapIntensity:1.3})
 const carbon=new T.MeshStandardMaterial({color:0x191f28,metalness:.24,roughness:.46})
 const rubber=new T.MeshStandardMaterial({color:0xffffff,map:tyreTex,bumpMap:tyreTex,bumpScale:.018,roughness:.86,metalness:.04})
 if(!tyreTex)rubber.color.setHex(0x1b1e24)
 const leather=new T.MeshStandardMaterial({color:0x5b3b28,roughness:.74,metalness:.04})
 const glass=new T.MeshPhysicalMaterial({
  color:0x163248,roughness:.035,metalness:.16,clearcoat:1,clearcoatRoughness:.025,envMapIntensity:1.68,
  transparent:true,opacity:.36,side:T.DoubleSide,depthWrite:false,
 })

 function add(geo,mat,x=0,y=0,z=0,parent=craft,shadow=true){
  const o=new T.Mesh(geo,mat);o.position.set(x,y,z)
  o.castShadow=shadow;o.receiveShadow=true;parent.add(o);return o
 }
 function rod(mat,a,b,r,parent=craft,seg=14){
  const u=new V(...a),v=new V(...b),d=v.clone().sub(u)
  const o=add(new T.CylinderGeometry(r,r,d.length(),seg),mat,...u.lerp(v,.5).toArray(),parent)
  o.quaternion.setFromUnitVectors(new V(0,1,0),d.normalize());return o
 }
 function strut(mat,a,b,chord=.09,thick=.032,parent=craft){
  const u=new V(...a),v=new V(...b),d=v.clone().sub(u)
  const g=new T.CylinderGeometry(1,1,d.length(),14);g.scale(thick,1,chord)
  const o=add(g,mat,...u.lerp(v,.5).toArray(),parent)
  o.quaternion.setFromUnitVectors(new V(0,1,0),d.normalize());return o
 }

 // 1. Sculpted Fuselage & Cowling with flush painted aviation livery
 add(fuselageLoft([
  [-2.38,.18,.18,-.01,2.0],
  [-2.24,.38,.36,-.01,2.1],
  [-1.78,.50,.47,.00,2.35],
  [-1.22,.54,.47,-.04,2.55],
  [-1.02,.56,.35,-.19,2.75],
  [-.35,.57,.35,-.19,2.85],
  [.58,.56,.35,-.18,2.80],
  [.94,.50,.44,-.02,2.55],
  [1.45,.43,.44,.05,2.45],
  [2.55,.28,.31,.10,2.20],
  [3.65,.16,.21,.15,2.05],
  [4.30,.08,.13,.18,2.0],
  [4.42,.01,.02,.19,2.0],
 ]),fuselageLiveryMat)

 // Crimson nose cowling + gold cowling trim ring
 add(fuselageLoft([
  [-2.40,.17,.17,-.01,2.0],
  [-2.23,.39,.37,-.01,2.1],
  [-1.82,.505,.475,.00,2.35],
  [-1.40,.538,.506,.005,2.5],
 ]),crimson)
 add(fuselageLoft([
  [-1.40,.541,.509,.005,2.5],
  [-1.33,.543,.498,-.005,2.52],
 ]),gold)

 // Cowling cooling air intakes & recessed dark grilles + twin stainless exhaust stacks
 for(const s of [-1,1]){
  const intake=add(new T.BoxGeometry(.16,.13,.22),carbon,s*.24,-.12,-2.22)
  intake.rotation.y=s*-.12
  add(new T.CylinderGeometry(.045,.045,.18,12),brushed,s*.24,-.12,-2.16).rotation.x=PI/2
  const exh=rod(chrome,[s*.21,-.36,-1.92],[s*.31,-.60,-1.48],.042)
  exh.castShadow=false
 }

 // 2. Cockpit Interior + 3D Bush Pilot (visible through wrap-around glass!)
 const interior=new T.Group();craft.add(interior)
 add(new T.BoxGeometry(.98,.05,2.15),carbon,0,-.44,-.10,interior,false)
 add(new T.BoxGeometry(.96,.34,.22),carbon,0,.21,-.94,interior,false)
 const shroud=add(new T.CylinderGeometry(.48,.51,.36,20,1,false,0,PI),carbon,0,.35,-.92,interior,false)
 shroud.rotation.z=PI/2;shroud.rotation.y=PI/2;shroud.scale.set(.55,1,1)
 const panelMat=avionicsTex
  ?new T.MeshStandardMaterial({map:avionicsTex,emissiveMap:avionicsTex,emissive:0xffffff,emissiveIntensity:.9,roughness:.28})
  :new T.MeshBasicMaterial({color:0x2b8cbe})
 add(new T.PlaneGeometry(.86,.30),panelMat,0,.22,-.825,interior,false)
 for(const s of [-.24,.24]){
  add(new T.BoxGeometry(.36,.09,.38),leather,s,-.34,-.18,interior,false)
  const back=add(new T.BoxGeometry(.35,.52,.08),leather,s,-.08,.01,interior,false)
  back.rotation.x=.16
  add(new T.BoxGeometry(.22,.15,.07),leather,s,.24,.06,interior,false)
 }
 // 3D Bush Pilot seated in left seat (x = -0.24) with leather jacket & David Clark style headset
 add(new T.CylinderGeometry(.13,.16,.40,12),leather,-.24,-.06,-.14,interior,false)
 const pHead=add(new T.SphereGeometry(.105,16,14),new T.MeshStandardMaterial({color:0xc99672,roughness:.65}),-.24,.25,-.12,interior,false)
 pHead.scale.set(.92,1.05,.98)
 add(new T.TorusGeometry(.11,.014,8,18,PI),carbon,-.24,.26,-.12,interior,false)
 for(const es of [-1,1])add(new T.CylinderGeometry(.038,.038,.035,12),navy,-.24+es*.108,.25,-.12,interior,false).rotation.z=PI/2
 add(new T.BoxGeometry(.13,.036,.02),carbon,-.24,.265,-.22,interior,false)

 add(new T.BoxGeometry(.11,.18,.48),carbon,0,-.33,-.58,interior,false)
 const throttleKnob=new T.Group();throttleKnob.position.set(0,-.23,-.58);interior.add(throttleKnob)
 rod(chrome,[0,0,0],[0,.13,0],.010,throttleKnob)
 add(new T.CylinderGeometry(.024,.024,.07,12),crimson,0,.13,0,throttleKnob,false).rotation.z=PI/2
 const yokes=[]
 for(const s of [-.24,.24]){
  const yGroup=new T.Group();yGroup.position.set(s,.14,-.76);interior.add(yGroup)
  rod(chrome,[0,0,-.12],[0,0,.14],.013,yGroup)
  const wheel=new T.Group();wheel.position.z=.14;yGroup.add(wheel)
  add(new T.BoxGeometry(.22,.026,.024),carbon,0,0,0,wheel,false)
  for(const h of [-1,1]){
   const horn=add(new T.CylinderGeometry(.014,.014,.11,10),carbon,h*.10,.042,0,wheel,false)
   horn.rotation.z=h*-.14
  }
  yokes.push({shaft:yGroup,wheel})
 }

 // 3. Wrap-Around Tinted Windscreen, Side Windows & Aerodynamic Wing-Root Cabin Roof Fairing
 const canopyGeo=fuselageLoft([
  [-1.24,.47,.14,.46,2.2],
  [-.98,.54,.37,.52,2.45],
  [-.20,.55,.37,.53,2.55],
  [.58,.54,.36,.53,2.45],
  [.96,.48,.24,.64,2.3],
 ],40)
 add(canopyGeo,glass,0,0,0,craft,false)
 for(const s of [-1,1]){
  rod(navy,[s*.44,.35,-1.18],[s*.50,.88,-.52],.024)
  rod(navy,[s*.52,.22,-.52],[s*.51,.89,-.52],.020)
  rod(navy,[s*.51,.22,.38],[s*.48,.88,.34],.022)
 }
 // Sculpted wing-root roof fairing blending cabin top smoothly into the high-mounted STOL wing!
 add(fuselageLoft([
  [-.68,.50,.045,.90,2.6],
  [-.15,.54,.075,.91,2.7],
  [.55,.52,.065,.90,2.6],
  [.92,.44,.035,.87,2.4],
 ],28),ivory)

 // 4. High-Aspect Cambered NACA-2412 Wings + Drooped STOL Tips + Hinged Flaps & Ailerons
 const ailerons=[],flaps=[]
 const wingLights=[]
 for(const side of [-1,1]){
  const wingHolder=new T.Group();wingHolder.position.z=-.62;wingHolder.scale.x=side;craft.add(wingHolder)
  // Main fixed wing spar/box (leaving trailing-edge cutouts looking integrated with hinged flaps & ailerons)
  add(airfoilLoft([
   [0,   1.48, 1.0, .89, .00],
   [2.65,1.46, .98, 1.01,.01],
   [4.20,1.38, .94, 1.08,.03],
   [5.05,1.16, .86, 1.13,.10],
   [5.38,.84,  .72, 1.15,.22],
   [5.54,.36,  .45, 1.10,.38], // Drooped Hoerner STOL wingtip
  ]),ivory,0,0,0,wingHolder)
  // Crimson & navy/gold wingtip livery bands
  add(airfoilLoft([
   [4.55,1.33,.93,1.097,.05],
   [5.05,1.17,.87,1.131,.10],
   [5.39,.85, .73,1.151,.22],
   [5.55,.35, .46,1.101,.38],
  ]),crimson,0,0,0,wingHolder)
  add(airfoilLoft([
   [4.22,1.385,.95,1.081,.03],
   [4.46,1.345,.94,1.093,.046],
  ]),navy,0,0,0,wingHolder)
  add(airfoilLoft([
   [4.47,1.345,.95,1.094,.046],
   [4.54,1.335,.95,1.097,.05],
  ]),gold,0,0,0,wingHolder)

  // Hinged Slotted Flap (inboard: x = 0.58 .. 2.72)
  const flapPivot=new T.Group()
  flapPivot.position.set(side*1.65,.965,.52)
  flapPivot.rotation.z=side*.045
  craft.add(flapPivot)
  const flapGeo=airfoilLoft([
   [-1.06,.38,.75,0,0],
   [1.06, .37,.75,0,0],
  ],18)
  add(flapGeo,crimson,0,-.01,0,flapPivot)
  flaps.push({pivot:flapPivot,baseY:.965,baseZ:.52})

  // Hinged Aileron (outboard: x = 2.78 .. 4.55)
  const ailPivot=new T.Group()
  ailPivot.position.set(side*3.66,1.055,.49)
  ailPivot.rotation.z=side*.045
  craft.add(ailPivot)
  const ailGeo=airfoilLoft([
   [-.88,.34,.72,0,0],
   [.88, .30,.68,0,.03],
  ],18)
  add(ailGeo,ivory,0,-.01,0,ailPivot)
  // Red trailing trim on aileron
  add(new T.BoxGeometry(1.74,.016,.07),crimson,0,-.006,.30,ailPivot)
  ailerons.push({pivot:ailPivot,side})

  // Airfoil V-struts + vertical jury struts + tie-down ring
  strut(navy,[side*.46,-.36,-.44],[side*3.38,1.03,-.46],.095,.028)
  strut(navy,[side*.46,-.36,-.40],[side*3.38,1.03,.24],.085,.026)
  rod(brushed,[side*2.15,.44,-.45],[side*2.15,.98,-.45],.012)
  rod(brushed,[side*2.15,.44,.01],[side*2.15,.98,.08],.012)
  rod(brushed,[side*2.15,.46,-.45],[side*2.15,.46,.01],.010)
  // Fuel filler cap on upper wing
  add(new T.CylinderGeometry(.065,.065,.02,14),chrome,side*1.45,1.05,-.22)

  // Wingtip Red/Green Nav Light + White Xenon Strobe (front headlight removed for clean aesthetics)
  const navCol=side<0?0xff2e1f:0x2bff9e
  const nav=add(new T.SphereGeometry(.055,12,10),new T.MeshBasicMaterial({color:navCol}),side*5.53,1.12,-.36,craft,false)
  const strobe=add(new T.SphereGeometry(.062,12,10),new T.MeshBasicMaterial({color:0xffffff}),side*5.54,1.13,-.22,craft,false)
  wingLights.push({strobe,nav})

  // Fuselage side registration S2-CS1
  if(sideRegTex){
   const reg=add(new T.PlaneGeometry(1.05,.24),new T.MeshBasicMaterial({map:sideRegTex,transparent:true,alphaTest:.25}),side*.34,.15,2.15,craft,false)
   reg.rotation.y=side*PI/2
  }
 }
 // Pitot static L-tube under left wing
 rod(chrome,[-2.65,.95,-.38],[-2.65,.83,-.38],.011)
 rod(chrome,[-2.65,.83,-.38],[-2.65,.83,-.72],.010)
 // Upper left wing registration decal
 if(wingRegTex){
  const decal=add(new T.PlaneGeometry(1.92,.44),new T.MeshBasicMaterial({map:wingRegTex,transparent:true,alphaTest:.3}),-2.45,1.125,-.14,craft,false)
  decal.rotation.order='ZXY';decal.rotation.x=-PI/2;decal.rotation.z=-.046
 }

 // 5. Empennage: Airfoil Horizontal Stabilizer + Hinged Elevators + Vertical Fin + Hinged Rudder
 const elevators=[]
 for(const side of [-1,1]){
  const hStab=new T.Group();hStab.position.set(0,.22,3.42);hStab.scale.x=side;craft.add(hStab)
  add(airfoilLoft([
   [0,   .72,.80,0,0],
   [1.25,.58,.75,0,.14],
   [1.72,.34,.62,0,.30],
  ],20),ivory,0,0,0,hStab)
  add(airfoilLoft([
   [1.42,.50,.72,0,.20],
   [1.73,.33,.63,0,.30],
  ],16),crimson,0,0,0,hStab)
  // Tail brace struts
  rod(navy,[side*.12,-.05,3.48],[side*1.18,.20,3.62],.015)

  // Hinged Elevator
  const elPivot=new T.Group();elPivot.position.set(side*.86,.22,4.08);craft.add(elPivot)
  const elGeo=airfoilLoft([
   [-.74,.34,.68,0,0],
   [.74, .24,.62,0,.06],
  ],16)
  elGeo.scale(side,1,1)
  if(side<0){// flip winding avoided by positive scale via symmetric section:
   const sym=airfoilLoft([[-.74,.24,.62,0,.06],[.74,.34,.68,0,0]],16)
   elPivot.clear?.()
   add(sym,crimson,0,0,0,elPivot)
  }else add(elGeo,crimson,0,0,0,elPivot)
  elevators.push(elPivot)
 }

 // Dorsal fin fillet + swept vertical stabilizer
 const finShape=new T.Shape()
 finShape.moveTo(0,0);finShape.lineTo(-1.35,0);finShape.quadraticCurveTo(-.55,.18,-.28,.55)
 finShape.lineTo(.22,1.38);finShape.quadraticCurveTo(.32,1.46,.46,1.44);finShape.lineTo(.46,0);finShape.closePath()
 const finGeo=new T.ExtrudeGeometry(finShape,{depth:.08,bevelEnabled:true,bevelThickness:.028,bevelSize:.025,bevelSegments:4})
 finGeo.translate(0,0,-.04);finGeo.rotateY(-PI/2)
 add(finGeo,crimson,0,.18,3.68)
 // Ivory & gold fin livery stripe
 add(new T.BoxGeometry(.092,.14,.84),ivory,0,.88,3.84).rotation.x=.22
 add(new T.BoxGeometry(.096,.045,.80),gold,0,.77,3.82).rotation.x=.22
 // Whip VHF antenna + tail wire
 rod(brushed,[0,.50,1.42],[0,1.16,1.74],.014)
 rod(navy,[0,1.16,1.74],[0,1.52,4.02],.004)

 // Hinged Rudder (pivots around vertical hinge line at z = 4.14)
 const rudderPivot=new T.Group();rudderPivot.position.set(0,.20,4.14);craft.add(rudderPivot)
 const rudShape=new T.Shape()
 rudShape.moveTo(0,-.04);rudShape.lineTo(0,1.42);rudShape.quadraticCurveTo(.28,1.38,.36,1.16)
 rudShape.lineTo(.44,.12);rudShape.quadraticCurveTo(.38,-.06,0,-.04)
 const rudGeo=new T.ExtrudeGeometry(rudShape,{depth:.055,bevelEnabled:true,bevelThickness:.018,bevelSize:.018,bevelSegments:3})
 rudGeo.translate(0,0,-.0275);rudGeo.rotateY(-PI/2)
 add(rudGeo,navy,0,0,0,rudderPivot)
 add(new T.BoxGeometry(.066,.12,.38),gold,0,.82,.20,rudderPivot)
 // White rear navigation light on rudder trailing edge
 add(new T.SphereGeometry(.038,10,8),new T.MeshBasicMaterial({color:0xfff8e7}),0,.64,.43,rudderPivot,false)

 // Anti-collision red beacon atop vertical fin
 const beaconMat=new T.MeshBasicMaterial({color:0xff2a12})
 const beacon=add(new T.SphereGeometry(.056,12,10),beaconMat,0,1.65,4.10,craft,false)

 // 6. Tundra Bush Landing Gear (exact contact geometry matching physics.js GEAR)
 for(const side of [-1,1]){
  const wx=.996*side,wy=-1.13,wz=-.81
  // Main A-frame struts + oleo shock cylinder
  strut(crimson,[side*.38,-.34,-.98],[wx,wy,wz],.11,.036)
  rod(navy,[side*.38,-.34,-.18],[wx,wy,wz],.034)
  rod(chrome,[side*.34,-.46,-.62],[wx*.88,wy+.20,wz],.024)
  rod(carbon,[side*.48,-.64,-.68],[wx*.78,wy+.30,wz-.04],.036)
  // Wide grooved tundra bush tyre (outer radius ≈ 0.37m -> bottom at y = -1.50m)
  const tyre=add(new T.TorusGeometry(.245,.125,18,36),rubber,wx,wy,wz)
  tyre.rotation.y=PI/2;tyre.scale.set(1,1,1.35)
  // Brushed alloy wheel rim, brake disc & red brake caliper
  rod(chrome,[wx-.14,wy,wz],[wx+.14,wy,wz],.155,craft,20)
  rod(navy,[wx-.15,wy,wz],[wx+.15,wy,wz],.075,craft,16)
  add(new T.BoxGeometry(.06,.11,.13),crimson,wx-side*.13,wy+.09,wz+.08)
  // Step rung for pilot entry
  rod(chrome,[side*.48,-.36,-.24],[side*.62,-.62,-.24],.014)
  rod(chrome,[side*.56,-.62,-.32],[side*.68,-.62,-.16],.014)
 }
 // Steerable leaf-spring tailwheel assembly at z = 4.08 (bottom y ≈ -0.53)
 rod(navy,[0,-.02,3.78],[0,-.26,4.04],.024)
 const tailWheelPivot=new T.Group();tailWheelPivot.position.set(0,-.26,4.06);craft.add(tailWheelPivot)
 rod(chrome,[0,0,0],[0,-.09,.02],.016,tailWheelPivot)
 const tw=add(new T.TorusGeometry(.11,.052,12,24),rubber,0,-.09,.02,tailWheelPivot)
 tw.rotation.y=PI/2
 rod(chrome,[-.05,-.09,.02],[.05,-.09,.02],.065,tailWheelPivot,14)

 // 7. 3-Blade Scimitar Constant-Speed Propeller + Spinner + Dynamic Motion-Blur Disc
 const prop=new T.Group();prop.position.set(0,0,-2.45);craft.add(prop)
 // Parabolic chrome spinner cone
 const spinPts=[]
 for(let i=0;i<=14;i++){const t=i/14;spinPts.push(new T.Vector2(sin(t*PI*.52)*.185,(t-.72)*.38))}
 const spinner=add(new T.LatheGeometry(spinPts,24),chrome,0,0,-.04,prop)
 spinner.rotation.x=-PI/2
 const blades=[]
 for(let b=0;b<3;b++){
  const holder=new T.Group();holder.rotation.z=b*tau/3;prop.add(holder)
  // Twisted scimitar blade
  const bladeGeo=airfoilLoft([
   [.12,.11,.42,0,-.02],
   [.42,.17,.22,.01,-.03],
   [.82,.15,.15,.03,-.02],
   [1.14,.09,.12,.04,.01],
   [1.24,.04,.10,.045,.03],
  ],14)
  bladeGeo.rotateZ(PI/2);bladeGeo.rotateY(.34)
  const bl=add(bladeGeo,carbon,0,0,0,holder)
  // High-visibility gold/white blade tip stripe
  const tip=add(new T.BoxGeometry(.09,.11,.014),gold,-.03,1.16,.01,holder)
  tip.rotation.y=.30
  blades.push(bl)
 }
 const discMat=new T.MeshBasicMaterial({
  color:0xffffff,map:propDiscTex,transparent:true,opacity:.06,
  side:T.DoubleSide,depthWrite:false,
 })
 const propDisc=add(new T.CircleGeometry(1.26,48),discMat,0,0,-2.46,craft,false)

 // 8. World-space Wingtip Condensation Vortex Ribbons & Tyre Touchdown Smoke
 const TRAIL=36
 const vortices=[-1,1].map(side=>{
  const arr=new Float32Array(TRAIL*3)
  const cols=new Float32Array(TRAIL*3)
  for(let i=0;i<TRAIL;i++){const f=pow(1-i/(TRAIL-1),1.5);cols[i*3]=f;cols[i*3+1]=f;cols[i*3+2]=f}
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(arr,3))
  g.setAttribute('color',new T.BufferAttribute(cols,3))
  const line=new T.Line(g,new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:0,depthWrite:false}))
  line.frustumCulled=false
  if(scene)scene.add(line)
  return {side,arr,g,line,init:false}
 })

 // Touchdown tyre smoke puffs (world-space instanced spheres)
 const PUFFS=18
 const puffMat=new T.MeshLambertMaterial({color:0xf3efe8,transparent:true,opacity:.36,depthWrite:false})
 const puffMesh=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),puffMat,PUFFS)
 puffMesh.frustumCulled=false;puffMesh.count=PUFFS
 const puffs=[...Array(PUFFS)].map(()=>({x:0,y:-9999,z:0,age:99,vx:0,vz:0}))
 let puffIdx=0
 const puffDummy=new T.Object3D()
 if(scene)scene.add(puffMesh)

 let flapPos=0,vortexAcc=0
 const tipTmp=new V(),prevTipTmp=new V()

 function spawnTouchdownSmoke(s){
  const vel=s?.vel||s
  for(const side of [-1,1])for(let k=0;k<3;k++){
   tipTmp.set(.996*side+(k-1)*.12,-1.46,-.81).applyQuaternion(craft.quaternion).add(craft.position)
   const p=puffs[puffIdx=(puffIdx+1)%PUFFS]
   p.x=tipTmp.x;p.y=tipTmp.y;p.z=tipTmp.z;p.age=0
   p.vx=(vel?.x||0)*.22+(k-1)*1.2;p.vz=(vel?.z||0)*.22
  }
 }

 function animate(s,dtArg=0.016,clockArg=0,env={}){
  const dt=Number.isFinite(dtArg)?dtArg:(s?.dt||0.016)
  const clock=Number.isFinite(clockArg)?clockArg:(s?.clock||0)
  const playing=env.playing!==undefined?env.playing:(s?.playing!==undefined?s.playing:true)
  const night=env.night||s?.night||0
  const dusk=env.dusk||s?.dusk||0
  const underwater=!!(env.underwater||s?.underwater)
  const gas=s?.boostActive?1:clamp(s?.gas||0,0,1)
  const elevator=s?.elevator||0,aileron=s?.aileron||0,rudder=s?.rudder||0
  const wantFlap=s?.flapPos!==undefined?s.flapPos:(s?.flapsDown?1:0)
  const gload=s?.gload??1,ias=s?.ias||0,onWater=!!s?.onWater,vel=s?.vel||null

  // Smooth hydraulic flap actuator (0..1 over ~0.9s)
  flapPos+=clamp(wantFlap-flapPos,-dt*1.6,dt*1.6)
  for(const f of flaps){
   f.pivot.rotation.x=flapPos*.56 // 32 deg downward deflection
   f.pivot.position.y=f.baseY-flapPos*.045
   f.pivot.position.z=f.baseZ+flapPos*.065
  }
  for(const a of ailerons)a.pivot.rotation.x=aileron*.42*a.side
  for(const e of elevators)e.rotation.x=-elevator*.44
  rudderPivot.rotation.y=rudder*.45
  tailWheelPivot.rotation.y=-rudder*.42

  // Cockpit control yokes & throttle lever track pilot inputs live!
  for(const y of yokes){
   y.shaft.position.z=-.76+elevator*.055
   y.wheel.rotation.z=-aileron*.78
  }
  throttleKnob.rotation.x=-.45+gas*.85

  // Propeller rotation & ambient-shaded motion-blur crossfade
  const rpm=playing?(18+gas*42):12
  prop.rotation.z=(prop.rotation.z+dt*rpm)%tau
  propDisc.rotation.z=(propDisc.rotation.z-dt*7.3)%tau
  const blur=playing?clamp((gas-.06)*1.25,.12,1):.18
  discMat.opacity=.03+.11*blur
  const propLit=clamp(1-night*.82-dusk*.24,.16,1)
  discMat.color.setRGB(propLit,propLit,propLit)
  for(const b of blades)b.scale.z=1-.45*blur

  // Aviation strobes (double xenon flash) & anti-collision red beacon
  const cyc=clock%1.35
  const flash=cyc<.045||(cyc>.11&&cyc<.15)
  beacon.visible=(clock%1.2)<.18
  for(const w of wingLights){
   if(w.strobe)w.strobe.visible=flash&&!underwater
  }

  // Hydroplaning water spray rooster-tail wakes behind tundra tyres on river/lake
  if(playing&&onWater&&!underwater&&ias>5&&(clock*60|0)%2===0){
   for(const side of [-1,1]){
    tipTmp.set(.996*side,-.95,-.55).applyQuaternion(craft.quaternion).add(craft.position)
    const p=puffs[puffIdx=(puffIdx+1)%PUFFS]
    p.x=tipTmp.x;p.y=.12;p.z=tipTmp.z;p.age=.28
    p.vx=(vel?.x||0)*.18+side*2.2;p.vz=(vel?.z||0)*.18
   }
  }

  // Wingtip condensation vortices (appear during high-G turns or inside cloud layer)
  const inCloud=craft.position.y>960&&craft.position.y<1820
  const vortexStrength=playing&&!underwater&&ias>24?clamp(max((abs(gload)-1.50)*.75,inCloud?.42:0),0,.68):0
  vortexAcc+=dt
  for(const v of vortices){
   tipTmp.set(v.side*5.53,1.10,-.24).applyQuaternion(craft.quaternion).add(craft.position)
   prevTipTmp.set(v.arr[0],v.arr[1],v.arr[2])
   if(!v.init||craft.position.distanceToSquared(prevTipTmp)>900){
    for(let i=0;i<TRAIL;i++){v.arr[i*3]=tipTmp.x;v.arr[i*3+1]=tipTmp.y;v.arr[i*3+2]=tipTmp.z}
    v.init=true
   }else if(vortexAcc>=.016){
    for(let i=TRAIL-1;i>0;i--){
     v.arr[i*3]=v.arr[(i-1)*3]
     v.arr[i*3+1]=v.arr[(i-1)*3+1]-.015
     v.arr[i*3+2]=v.arr[(i-1)*3+2]
    }
    v.arr[0]=tipTmp.x;v.arr[1]=tipTmp.y;v.arr[2]=tipTmp.z
   }
   v.g.attributes.position.needsUpdate=true
   v.line.material.opacity+=(vortexStrength-v.line.material.opacity)*min(1,dt*5)
   v.line.visible=v.line.material.opacity>.015
  }
  if(vortexAcc>=.016)vortexAcc=0

  // Update touchdown tyre smoke puffs
  let anyPuff=false
  for(let i=0;i<PUFFS;i++){
   const p=puffs[i]
   if(p.age<1.5){
    anyPuff=true
    p.age+=dt
    const k=p.age/1.5
    const s=(.32+k*1.65)*clamp((1-k)*1.8,0,1)
    puffDummy.position.set(p.x+p.vx*p.age,p.y+.25+p.age*.85,p.z+p.vz*p.age)
    puffDummy.scale.setScalar(max(s,.001))
   }else{
    puffDummy.position.set(0,-9999,0);puffDummy.scale.setScalar(.001)
   }
   puffDummy.updateMatrix()
   puffMesh.setMatrixAt(i,puffDummy.matrix)
  }
  puffMesh.visible=anyPuff
  if(anyPuff)puffMesh.instanceMatrix.needsUpdate=true
 }

 // Collapse ~105 static rigid airframe parts into ~9 per-material batched meshes (0% visual change, 10x fewer draw calls!)
 batchStaticMeshes(craft,new Set([
  prop,propDisc,rudderPivot,tailWheelPivot,throttleKnob,beacon,
  ...flaps.map(f=>f.pivot),
  ...ailerons.map(a=>a.pivot),
  ...elevators,
  ...yokes.map(y=>y.shaft),
  ...wingLights.map(w=>w.strobe),
 ]))

 return {
  prop,beacon,animate,spawnTouchdownSmoke,
  setCockpit(on){glass.opacity=on?.11:.28},
  cockpitEye:new V(-.21,1.16,-.6), // Pilot's eye position inside cabin above glare shield!
 }
}
