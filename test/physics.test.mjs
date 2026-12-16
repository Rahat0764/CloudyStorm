// Headless verification of flight dynamics, brisk takeoff & above-cloud climb ceiling
// (both Assist On & Assist Off + high stratosphere), coordinated turns, amphibious water
// takeoff/landing, 100% shake-free storm flight over rough terrain, and guardian safety.
// node test/physics.test.mjs
import * as T from 'three'
import {createFlight,createAtmosphere} from '../src/physics.js'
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

console.log(fails?fails+' failing':'all 17 scenarios passed')
process.exit(fails?1:0)
