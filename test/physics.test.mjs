// Headless verification of the "never crash, always land" flight & amphibious guardian.
// node test/physics.test.mjs
import {createFlight,createAtmosphere} from '../src/physics.js'
const flat=()=>40
const hill=(x,z)=>40+Math.max(0,-z-200)*.25 // rising slope ahead (north)
const mountain=(x,z)=>180+45*Math.sin(x*.015)*Math.cos(z*.015)
const lake=()=>-8
let fails=0

async function run(name,height,{y,speed,pitch=0,bank=0,assist=true,expectType=null,input={}}){
 const T=await import('three')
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
 if(!ok)fails++
 console.log(ok?'PASS':'FAIL',name.padEnd(30),'events',[...types].join(',').padEnd(18),'minClear',minClear.toFixed(2),'sink',maxSink.toFixed(1),'final v',f.vel.length().toFixed(1))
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
await run('deliberate lake dive',lake,{y:240,speed:70,pitch:-.55,expectType:'ditch',input:{pitch:-.6}})

console.log(fails?fails+' failing':'all 10 scenarios passed')
process.exit(fails?1:0)
