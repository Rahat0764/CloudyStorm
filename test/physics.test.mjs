// Headless check of the "never crash, always land" guardian.
// node test/physics.test.mjs
import {createFlight,createAtmosphere} from '../src/physics.js'
const flat=()=>40
const hill=(x,z)=>40+Math.max(0,-z-200)*.25 // rising slope ahead (north)
const lake=(x,z)=>-5
let fails=0
function run(name,height,{y,speed,pitch=0,bank=0,input={}}){
 const surface=(x,z)=>Math.max(height(x,z),0)
 const f=createFlight({height,surface,atmosphere:createAtmosphere(height)})
 f.reset(0,y,0,0,speed)
 f.gas=input.gas??.6
 const types=new Set();let minClear=1e9,maxSink=0
 // apply initial attitude
 return import('three').then(T=>{
  f.q.setFromEuler(new T.Euler(pitch,0,-bank,'YXZ'))
  f.vel.set(0,0,-speed).applyQuaternion(f.q)
  for(let i=0;i<60*40;i++){
   const ev=f.step(1/60,{pitch:input.pitch??0,roll:input.roll??0,yaw:0,flaps:false,brake:i>60*20,boost:false})
   for(const e of ev){types.add(e.type);if(e.type==='touchdown')maxSink=Math.max(maxSink,e.sink)}
   minClear=Math.min(minClear,f.pos.y-surface(f.pos.x,f.pos.z))
   if(!isFinite(f.pos.y)){types.add('NaN');break}
  }
  const ok=!types.has('crash')&&!types.has('NaN')&&minClear>-1.5&&(types.has('touchdown')||types.has('splash')||types.has('ditch'))
  if(!ok)fails++
  console.log(ok?'PASS':'FAIL',name.padEnd(28),'events',[...types].join(','),'minClear',minClear.toFixed(2),'sink',maxSink.toFixed(1),'final v',f.vel.length().toFixed(1))
 })
}
await run('steep dive flat',flat,{y:400,speed:70,pitch:-.6,input:{pitch:-.5}})
await run('vertical dive flat',flat,{y:600,speed:80,pitch:-1.4,input:{pitch:-1}})
await run('banked 80deg dive',flat,{y:300,speed:60,pitch:-.4,bank:1.4,input:{pitch:-.4,roll:1}})
await run('inverted dive',flat,{y:400,speed:60,pitch:-.3,bank:3.1,input:{pitch:-.3}})
await run('fly into hillside',hill,{y:80,speed:65,pitch:0,input:{pitch:0}})
await run('stall drop',flat,{y:200,speed:15,pitch:.3,input:{gas:0,pitch:1}})
await run('dive into lake',lake,{y:300,speed:70,pitch:-.5,input:{pitch:-.5}})
console.log(fails?fails+' failing':'all passed')
process.exit(fails?1:0)
