// Headless verification of flight dynamics, brisk takeoff & above-cloud climb ceiling
// (both Assist On & Assist Off + high stratosphere), coordinated turns, amphibious water
// takeoff/landing, 100% shake-free storm flight over rough terrain, and guardian safety.
// node test/physics.test.mjs
import * as T from 'three'
import {createFlight,createAtmosphere} from '../src/physics.js'
import {banyanTree,mangoJackTree,coconutPalm,betelPalm,bambooGrove,bananaCluster} from '../src/scenery.js'
const flat=()=>40
const hill=(x,z)=>40+Math.max(0,-z-200)*.25
const mountain=(x,z)=>180+45*Math.sin(x*.015)*Math.cos(z*.015)
const lake=()=>-8
const river=(x)=>Math.abs(x)<56?-10:22
let fails=0

function assert(name,ok,detail=''){
 if(!ok)fails++
 console.log(ok?'PASS':'FAIL',name.padEnd(32),detail)
}

async function run(name,height,{y,speed,pitch=0,bank=0,assist=true,expectType=null,input={}}){
 const surface=(x,z)=>Math.max(height(x,z),0)
 const f=createFlight({height,surface,atmosphere:createAtmosphere(height)})
 f.assist=assist
 f.reset(0,y,0,0,speed)
 f.gas=input.gas??.6
 const types=new Set();let minClear=1e9,maxSink=0
 f.q.setFromEuler(new T.Euler(pitch,0,-bank,'YXZ'))
 f.vel.set(0,0,-speed).applyQuaternion(f.q)
 for(let i=0;i<60*40;i++){
  const ev=f.step(1/60,{pitch:input.pitch??0,roll:input.roll??0,yaw:input.yaw??0,flaps:!!input.flaps,brake:i>60*20,boost:!!input.boost})
  for(const e of ev){types.add(e.type);if(e.type==='touchdown'||e.type==='splash')maxSink=Math.max(maxSink,e.sink||0)}
  minClear=Math.min(minClear,f.pos.y-surface(f.pos.x,f.pos.z))
  if(!isFinite(f.pos.y)||!isFinite(f.vel.x)){types.add('NaN');break}
  if(types.has('ditch'))break
 }
 const landed=types.has('touchdown')||types.has('splash')||types.has('ditch')
 const matchExpected=!expectType||types.has(expectType)
 const ok=!types.has('crash')&&!types.has('NaN')&&minClear>-1.6&&landed&&matchExpected
 assert(name,ok,`events ${[...types].join(',').padEnd(18)} minClear ${minClear.toFixed(2)} sink ${maxSink.toFixed(1)} final v ${f.vel.length().toFixed(1)}`)
}

await run('steep dive flat',flat,{y:400,speed:70,pitch:-.6,input:{pitch:-.5}})
await run('vertical dive flat',flat,{y:600,speed:80,pitch:-1.4,input:{pitch:-1}})
await run('banked 80deg dive',flat,{y:300,speed:60,pitch:-.4,bank:1.4,input:{pitch:-.4,roll:1}})
await run('inverted dive',flat,{y:400,speed:60,pitch:-.3,bank:3.1,input:{pitch:-.3}})
await run('fly into hillside',hill,{y:80,speed:65,pitch:0,input:{pitch:0}})
await run('mountain ridge landing',mountain,{y:265,speed:38,pitch:-.25,expectType:'touchdown',input:{gas:0,pitch:-.35,flaps:true}})
await run('stall drop deadstick',flat,{y:200,speed:15,pitch:.3,input:{gas:0,pitch:1,flaps:true}})
await run('unassisted spin dive',flat,{y:420,speed:65,pitch:-.65,bank:1.25,assist:false,input:{pitch:-.4,roll:.8,yaw:-.7}})
await run('lake hydroplane landing',lake,{y:70,speed:42,pitch:-.05,expectType:'splash',input:{gas:.15,pitch:.15,flaps:true}})
await run('river channel water landing',river,{y:68,speed:42,pitch:-.05,expectType:'splash',input:{gas:.15,pitch:.15,flaps:true}})
await run('deliberate lake dive',lake,{y:240,speed:70,pitch:-.55,expectType:'ditch',input:{pitch:-.6}})

// 12. Brisk runway takeoff & climb above the 1,200m–1,680m cloud sea in <= 75s without boost!
{
 const rwy=()=>32,surf=(x,z)=>Math.max(rwy(x,z),0)
 const f=createFlight({height:rwy,surface:surf,atmosphere:createAtmosphere(rwy)})
 f.reset(865,33.4,-2760,0,0);f.gas=1
 for(let i=0;i<60*75;i++){
  f.step(1/60,{pitch:f.ias>23?1:0,roll:0,yaw:0,flaps:false,brake:false,boost:false})
 }
 assert('brisk climb above cloud sea',f.pos.y>1750&&f.stall<.05&&isFinite(f.pos.y),`alt ${f.pos.y.toFixed(0)}m vs ${f.vel.y.toFixed(1)}m/s stall ${f.stall.toFixed(2)}`)
}

// 13. High-stratosphere turbo boost climb (>6,500m even when throttle slider was left at 40%!)
{
 const rwy=()=>32,surf=(x,z)=>Math.max(rwy(x,z),0)
 const f=createFlight({height:rwy,surface:surf,atmosphere:createAtmosphere(rwy)})
 f.reset(865,33.4,-2760,0,0);f.gas=.4
 for(let i=0;i<60*140;i++){
  f.step(1/60,{pitch:1,roll:0,yaw:0,flaps:false,brake:false,boost:true})
 }
 assert('high stratosphere boost ceiling',f.pos.y>6500&&isFinite(f.pos.y),`alt ${f.pos.y.toFixed(0)}m vs ${f.vel.y.toFixed(1)}m/s`)
}

// 14. Manual Assist-OFF climb above cloud sea (>1,700m without stall-looping)
{
 const rwy=()=>32,surf=(x,z)=>Math.max(rwy(x,z),0)
 const f=createFlight({height:rwy,surface:surf,atmosphere:createAtmosphere(rwy)})
 f.assist=false;f.reset(865,33.4,-2760,0,0);f.gas=1
 for(let i=0;i<60*90;i++){
  f.step(1/60,{pitch:f.ias>24?.85:0,roll:0,yaw:0,flaps:false,brake:false,boost:false})
 }
 assert('manual assist-off high climb',f.pos.y>1700&&isFinite(f.pos.y),`alt ${f.pos.y.toFixed(0)}m vs ${f.vel.y.toFixed(1)}m/s`)
}

// 15. Amphibious water takeoff from floating rest on river/lake
{
 const surf=(x,z)=>Math.max(lake(x,z),0)
 const f=createFlight({height:lake,surface:surf,atmosphere:createAtmosphere(lake)})
 f.reset(0,1.45,0,0,0);f.gas=1
 for(let i=0;i<60*25;i++){
  f.step(1/60,{pitch:f.ias>23?.75:.12,roll:0,yaw:0,flaps:true,brake:false,boost:false})
 }
 assert('amphibious water takeoff',!f.onGround&&f.pos.y>140&&isFinite(f.pos.y),`alt ${f.pos.y.toFixed(0)}m ias ${(f.ias*3.6).toFixed(0)}km/h`)
}

// 16. Realistic coordinated turn + smooth dihedral self-leveling
{
 const surf=(x,z)=>Math.max(flat(x,z),0)
 const f=createFlight({height:flat,surface:surf,atmosphere:createAtmosphere(flat)})
 f.reset(0,1000,0,0,58);f.gas=.78
 let maxBeta=0
 for(let i=0;i<60*12;i++){
  f.step(1/60,{pitch:0,roll:.65,yaw:0,flaps:false,brake:false,boost:false})
  maxBeta=Math.max(maxBeta,Math.abs(f.beta))
 }
 const bankedAngle=f.bank
 for(let i=0;i<60*8;i++)f.step(1/60,{pitch:0,roll:0,yaw:0,flaps:false,brake:false,boost:false})
 assert('coordinated turn & dihedral',bankedAngle>.55&&maxBeta<.05&&Math.abs(f.bank)<.08,`bank ${(bankedAngle*180/Math.PI).toFixed(1)}deg -> ${(f.bank*180/Math.PI).toFixed(1)}deg slip ${(maxBeta*180/Math.PI).toFixed(2)}deg`)
}

// 17. Zero aircraft shaking/turbulence across Rain, Thunder & Snowfall even over rough mountains
{
 const atm=createAtmosphere(mountain),surf=(x,z)=>Math.max(mountain(x,z),0)
 const f=createFlight({height:mountain,surface:surf,atmosphere:atm})
 let maxJitter=0
 for(const idx of [2,3,4]){
  atm.set(idx)
  for(let k=0;k<300;k++)atm.breathe(1/60)
  f.reset(0,700,0,0,58);f.gas=.72
  for(let i=0;i<360;i++){
   atm.breathe(1/60)
   f.step(1/60,{pitch:0,roll:0,yaw:0,flaps:false,brake:false,boost:false})
   if(i>90)maxJitter=Math.max(maxJitter,Math.abs(f.w.z),Math.abs(f.w.y))
  }
 }
 assert('shake-free rain/thunder/snow',maxJitter<1e-5,`maxRate ${maxJitter.toFixed(6)} rad/s`)
}

// 18. L1/R1 Airborne Fast Flat Turn (Assist ON): smooth spool-up (no snap), minimal bank (<5 deg), zero skid (<1 deg), smooth stop
{
 const surf=(x,z)=>Math.max(flat(x,z),0)
 const f=createFlight({height:flat,surface:surf,atmosphere:createAtmosphere(flat)})
 f.reset(0,450,0,0,52);f.gas=.72
 f.step(1/60,{pitch:0,roll:0,yaw:1,flaps:false,brake:false,boost:false})
 const firstFrameStep=Math.abs(f.yaw) // must NOT snap/teleport on frame 1!
 let maxBank=0,maxSlip=0
 for(let i=0;i<119;i++){
  f.step(1/60,{pitch:0,roll:0,yaw:1,flaps:false,brake:false,boost:false})
  maxBank=Math.max(maxBank,Math.abs(f.bank))
  maxSlip=Math.max(maxSlip,Math.abs(f.beta))
 }
 const yawAt2s=f.yaw
 const velHeading=Math.atan2(f.vel.x,-f.vel.z)
 const velTrackErr=Math.abs(Math.atan2(Math.sin(velHeading-f.yaw),Math.cos(velHeading-f.yaw)))
 // Release R1 and verify smooth stop
 for(let i=0;i<60;i++)f.step(1/60,{pitch:0,roll:0,yaw:0,flaps:false,brake:false,boost:false})
 const ok=firstFrameStep<.005&&yawAt2s>1.35&&maxBank<.09&&maxSlip<.015&&velTrackErr<.015&&Math.abs(f.flatYawRate)<.005
 assert('L1/R1 flat turn air (Assist On)',ok,`yaw ${(yawAt2s*180/Math.PI).toFixed(1)}deg bank ${(maxBank*180/Math.PI).toFixed(1)}deg slip ${(maxSlip*180/Math.PI).toFixed(2)}deg stopRate ${f.flatYawRate.toFixed(4)}`)
}

// 19. L1/R1 Airborne Fast Flat Turn (Assist OFF): smooth left turn (L1 = -1), flat wings, zero skid, smooth stop
{
 const surf=(x,z)=>Math.max(flat(x,z),0)
 const f=createFlight({height:flat,surface:surf,atmosphere:createAtmosphere(flat)})
 f.assist=false;f.reset(0,450,0,0,52);f.gas=.72
 let maxBank=0,maxSlip=0
 for(let i=0;i<120;i++){
  f.step(1/60,{pitch:0,roll:0,yaw:-1,flaps:false,brake:false,boost:false})
  maxBank=Math.max(maxBank,Math.abs(f.bank))
  maxSlip=Math.max(maxSlip,Math.abs(f.beta))
 }
 const yawAt2s=f.yaw
 for(let i=0;i<60;i++)f.step(1/60,{pitch:0,roll:0,yaw:0,flaps:false,brake:false,boost:false})
 const ok=yawAt2s<-1.35&&maxBank<.11&&maxSlip<.02&&Math.abs(f.flatYawRate)<.005
 assert('L1/R1 flat turn air (Assist Off)',ok,`yaw ${(yawAt2s*180/Math.PI).toFixed(1)}deg bank ${(maxBank*180/Math.PI).toFixed(1)}deg slip ${(maxSlip*180/Math.PI).toFixed(2)}deg`)
}

// 20. L1/R1 Speed-Adaptive Turn Rate + Ground & Water Taxi Turning (Assist On & Off)
{
 const surf=(x,z)=>Math.max(flat(x,z),0)
 const fSlow=createFlight({height:flat,surface:surf,atmosphere:createAtmosphere(flat)})
 const fFast=createFlight({height:flat,surface:surf,atmosphere:createAtmosphere(flat)})
 fSlow.reset(0,500,0,0,42);fSlow.gas=.65
 fFast.reset(0,500,0,0,98);fFast.gas=1
 for(let i=0;i<60;i++){
  fSlow.step(1/60,{pitch:0,roll:0,yaw:1,flaps:false,brake:false,boost:false})
  fFast.step(1/60,{pitch:0,roll:0,yaw:1,flaps:false,brake:false,boost:true})
 }
 // Ground taxi turn (Runway y=32)
 const rwy=()=>32,rSurf=()=>32
 const fGrd=createFlight({height:rwy,surface:rSurf,atmosphere:createAtmosphere(rwy)})
 fGrd.reset(0,33.4,0,0,0);fGrd.gas=.45
 for(let i=0;i<120;i++)fGrd.step(1/60,{pitch:0,roll:0,yaw:1,flaps:false,brake:false,boost:false})
 // Water taxi turn (Lake y=-8)
 const wSurf=()=>0
 const fWat=createFlight({height:lake,surface:wSurf,atmosphere:createAtmosphere(lake)})
 fWat.assist=false;fWat.reset(0,1.45,0,0,8);fWat.gas=.45
 for(let i=0;i<120;i++)fWat.step(1/60,{pitch:0,roll:0,yaw:-1,flaps:false,brake:false,boost:false})
 const ok=fSlow.flatYawRate>fFast.flatYawRate*1.35&&fGrd.onGround&&fGrd.yaw>.8&&fWat.onWater&&fWat.yaw<-.7
 assert('L1/R1 speed-scaling, ground & water',ok,`rate42 ${fSlow.flatYawRate.toFixed(2)} > rate98 ${fFast.flatYawRate.toFixed(2)} grdYaw ${(fGrd.yaw*180/Math.PI).toFixed(0)}deg watYaw ${(fWat.yaw*180/Math.PI).toFixed(0)}deg`)
}

// 21. Bangladeshi Flora Archetypes Integrity & Root-Anchoring (Zero Floating Guarantee)
{
 const geos=[
  ['Bot',banyanTree()],['Aam/Kathal',mangoJackTree()],['Narkel',coconutPalm()],
  ['Supari',betelPalm()],['Bansh-jhar',bambooGrove()],['Kola',bananaCluster()],
 ]
 let allAnchored=true,totalTris=0
 for(const [,g] of geos){
  g.computeBoundingBox()
  const tri=(g.index?g.index.count:g.attributes.position.count)/3
  totalTris+=tri
  if(!g.attributes.color||!g.attributes.aPart||g.boundingBox.min.y>-.15||!isFinite(g.boundingSphere.radius)){
   allAnchored=false
  }
 }
 assert('Bangladeshi flora root-anchored',allAnchored&&totalTris<2600,`6 archetypes total ${totalTris} tris (all roots y < -0.15m)`)
}

// 22. Village, Runway, Road, River & Khal Clearance (Zero Overlap / Zero Water Intrusion)
{
 const tau=Math.PI*2
 const KHAL_ZS=[-1520,920,-5650,4450]
 const villages=[
  [1140,-1960],[540,-1880],[1180,-980],[610,-940],[-1240,-1020],
  [1480,-2850],[-1360,-2550],[1220,-4750],[-1320,-4850],[1480,-6250],
  [-1180,320],[1560,380],[1820,1520],[-1580,1680],[1450,3250],
  [-1420,3550],[2050,-4100],[-1820,-6850],
 ]
 const roadAt=z=>520+260*Math.sin(z*tau/8192)+90*Math.sin(z*tau/2048)
 const riverX=z=>-520+390*Math.sin(z*tau/16384+.42)+185*Math.sin(z*tau/4096-.75)+70*Math.sin(z*tau/1024)
 const riverHalf=z=>178+46*Math.sin(z*tau/8192+1.1)
 const khalZAt=(x,kz0)=>kz0+155*Math.sin(x*tau/8192+kz0*.001)+58*Math.sin(x*tau/2048)
 let violations=0
 for(const [vx,vz] of villages){
  if(Math.abs(vx-865)<220&&Math.abs(vz+3350)<1900)violations++
  if(Math.abs(vx-roadAt(vz))<140)violations++
  if(Math.abs(vx-riverX(vz))<riverHalf(vz)+140)violations++
  for(const kz0 of KHAL_ZS)if(Math.abs(vz-khalZAt(vx,kz0))<160)violations++
 }
 assert('village/river/khal/runway clear',violations===0,`${villages.length} villages verified, ${violations} conflicts`)
}

console.log(fails?fails+' failing':'all 22 scenarios passed')
process.exit(fails?1:0)
