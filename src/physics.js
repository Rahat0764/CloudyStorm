// Rigid-body flight model and atmosphere.
// Body axes match the mesh: +x right, +y up, -z forward. SI units.
import {Vector3 as V,Quaternion as Q,Euler} from 'three'
const {sin,cos,abs,max,min,exp,sqrt,sign,PI,floor,asin,atan2}=Math
const clamp=(x,a=0,b=1)=>max(a,min(b,x))
const G=9.81

export const AIRCRAFT={
 mass:1100,S:16.2,b:11,c:1.47,e:.8,
 Ix:1285,Iy:1825,Iz:2667,
 thrust:3900,boost:8200,power:230e3,boostPower:520e3,
}
const GEAR=[
 {p:new V(-.996,-1.5,-.81),k:42000,d:5200,main:true},
 {p:new V(.996,-1.5,-.81),k:42000,d:5200,main:true},
 {p:new V(0,-.55,4.08),k:14000,d:2000,main:false},
]
const HULL=[[-5.53,1.19,-.18],[5.53,1.19,-.18],[0,-.2,-2.65],[0,-.62,0],[0,1.55,4.1],[0,0,4.4],[0,1.1,0]].map(a=>new V(...a))

export const WEATHER=[
 {name:'Dynamic',wind:5,gust:1.2,thermal:1.3,rain:0,snow:0,thunder:0,overcast:0,dynamic:true},
 {name:'Clear',wind:3.5,gust:.7,thermal:1.5,rain:0,snow:0,thunder:0,overcast:0},
 {name:'Rain',wind:7.5,gust:2.0,thermal:.5,rain:.88,snow:0,thunder:0,overcast:.68},
 {name:'Thunder',wind:12.5,gust:3.8,thermal:2.0,rain:1,snow:0,thunder:1,overcast:.94},
 {name:'Snowfall',wind:4.5,gust:1.1,thermal:.3,rain:0,snow:1,thunder:0,overcast:.58},
 {name:'Calm',wind:1,gust:.2,thermal:.4,rain:0,snow:0,thunder:0,overcast:0},
]

// Surface wind blows down the runway from the north, so takeoff is into wind.
export function createAtmosphere(height){
 let weather=0,t=0,age=0
 const now={name:'Dynamic',wind:2,gust:.4,thermal:1,rain:0,snow:0,thunder:0,overcast:0}
 // Ease toward the chosen weather. Dynamic evolves smoothly across Clear -> Rain -> Thunder -> Snowfall!
 function breathe(dt){
  let w=WEATHER[weather];age+=dt
  let k=1
  if(w.dynamic){
   // 220-second alpine weather cycle: Clear -> Breezy -> Rain -> Thunder -> Snowfall -> Clear
   const stages=[WEATHER[1],WEATHER[2],WEATHER[3],WEATHER[4]]
   const slot=(age/52)%stages.length,idx=floor(slot)
   w=stages[idx]
   const c=.5-.5*cos(age*2*PI/130);k=clamp(.65+c*.5,.4,1.2)
  }
  const ease=1-exp(-dt/3.2)
  for(const key of ['wind','gust','thermal'])now[key]+=(w[key]*k-now[key])*ease
  for(const key of ['rain','snow','thunder','overcast'])now[key]+=((w[key]||0)-now[key])*ease
  now.name=WEATHER[weather].name
 }
 const gust=new V(),wind=new V()
 let seed=9137
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const gauss=()=>sqrt(-2*Math.log(rnd()+1e-9))*cos(2*PI*rnd())
 return {
  get weather(){return now},
  breathe,
  cycle(){weather=(weather+1)%WEATHER.length;return WEATHER[weather]},
  set(i){weather=i},
  density:y=>1.225*exp(-max(y,0)/8500),
  sample(p,dt,speed,sun=1){
   const w=now;t+=dt
   const ground=max(height(p.x,p.z),0),agl=max(p.y-ground,0)
   const shear=clamp(Math.log(1+agl/.5)/Math.log(1+300/.5),.25,1)
   const aloft=clamp((p.y-400)/2200)
   wind.set(0,0,w.wind*shear*(1-aloft))
   wind.x+=(6+p.y*.002)*aloft*(w.wind/5);wind.z+=1.9*aloft*(w.wind/5)
   // Ridge lift and lee sink: wind pushed up or down by the slope.
   const dx=(height(p.x+40,p.z)-height(p.x-40,p.z))/80,dz=(height(p.x,p.z+40)-height(p.x,p.z-40))/80
   wind.y=clamp(wind.x*dx+wind.z*dz,-7,7)*exp(-agl/260)
   // Thermals: warm columns on a 900 m grid, daytime only, below the cloud deck.
   const ix=floor(p.x/900),iz=floor(p.z/900)
   const h=Math.imul(ix*374761393+iz*668265263,1274126177)>>>0
   if(h%5<2&&ground>2&&p.y<2400){
    const cx=(ix+.5)*900,cz=(iz+.5)*900,r=Math.hypot(p.x-cx,p.z-cz)
    wind.y+=w.thermal*sun*exp(-r*r/(190*190))*clamp(agl/120)*clamp((2400-p.y)/500)
   }
   // Gusts: filtered noise, rougher near the ground and inside cloud.
   const cloud=p.y>2350&&p.y<3700?1.8:1
   const level=w.gust*cloud*(1+exp(-agl/150))*.6
   const tau=clamp(180/max(speed,10),.6,4),a=exp(-dt/tau),s=level*sqrt(1-a*a)
   gust.set(gust.x*a+s*gauss(),gust.y*a+s*.7*gauss(),gust.z*a+s*gauss())
   if(agl<2)gust.y=0
   return wind.add(gust)
  },
 }
}

const fwd=new V(),up=new V(),right=new V(),air=new V(),airB=new V(),force=new V(),moment=new V()
const tmp=new V(),tmp2=new V(),arm=new V(),pv=new V(),nrm=new V(),long=new V(),lat=new V(),fw=new V()
const inv=new Q(),dq=new Q(),eu=new Euler()

export function createFlight({height,surface,atmosphere}){
 const s={
  pos:new V(),vel:new V(),q:new Q(),w:new V(),
  gas:0,assist:true,
  alpha:0,beta:0,ias:0,tas:0,gload:1,stall:0,onGround:true,airborne:false,
  pitch:0,yaw:0,bank:0,gamma:0,wind:new V(),
  elevator:0,aileron:0,rudder:0,trim:0,flapPos:0,airTime:0,touch:false,
  guard:0,scrape:0,scrapeCool:0,agl:0,onWater:false,
 }
 function angles(){
  eu.setFromQuaternion(s.q,'YXZ');s.pitch=eu.x;s.yaw=-eu.y;s.bank=-eu.z
  const sp=s.vel.length();s.gamma=sp>1?asin(clamp(s.vel.y/sp,-1,1)):0
 }
 s.reset=(x,y,z,heading=0,speed=0)=>{
  s.pos.set(x,y,z)
  s.q.setFromEuler(eu.set(speed?0:.19,-heading,0,'YXZ'))
  s.vel.set(sin(heading)*speed,0,-cos(heading)*speed);s.w.set(0,0,0)
  s.gas=speed?.6:0;s.elevator=s.aileron=s.rudder=s.trim=s.flapPos=0;s.airTime=0;s.gload=1
  s.onGround=!speed;s.airborne=!!speed;s.stall=s.alpha=s.beta=0;s.touch=false;s.guard=s.scrape=s.scrapeCool=0;s.onWater=false;angles()
 }
 function controls(c,dt,qbar){
  const move=(a,b,rate)=>a+clamp(b-a,-rate*dt,rate*dt)
  let de,da,dr
  if(s.assist){
   const p=-s.w.z,q=s.w.x,r=-s.w.y,V_=max(s.ias,22)
   if(s.onGround){
    de=c.pitch*.9;da=c.roll*.4
    // Hold the nose straight on the runway.
    dr=clamp(c.roll*.7+c.yaw-r*(c.roll||c.yaw?0:.9),-1,1)
   }else{
    da=clamp((c.roll*1.05-s.bank)*2.1-p*.55,-1,1)
    // Never ask for more climb than the airspeed can hold.
    const gammaCmd=min(c.pitch*(c.pitch>0?.5:.55),(s.ias-34)*.022)
    const n=cos(s.gamma)/max(.45,cos(s.bank))+clamp(gammaCmd-s.gamma,-.6,.6)*V_*1.5/G
    const cla=5.1,cl0=.28+(c.flaps?.45:0)
    const aCmd=clamp((n*AIRCRAFT.mass*G/max(qbar*AIRCRAFT.S,1)-cl0)/cla,-.16,c.flaps?.19:.22)
    const qCmd=(n-cos(s.bank)*cos(s.pitch))*G/max(s.tas,25)
    de=clamp((.9*aCmd-.06)/.28+2.6*(aCmd-s.alpha)+1.3*(qCmd-q),-1,1)
    dr=clamp(2.6*s.beta+c.yaw*.6,-1,1)
   }
   s.elevator=move(s.elevator,de,5);s.aileron=move(s.aileron,da,6);s.rudder=move(s.rudder,dr,5)
  }else{
   s.trim=clamp(s.trim+(c.trim||0)*dt*.25,-.6,.6)
   s.elevator=move(s.elevator,clamp(c.pitch*.85+s.trim,-1,1),3)
   s.aileron=move(s.aileron,c.roll,4)
   s.rudder=move(s.rudder,c.yaw,3)
  }
 }

 // Advance by dt seconds. c: {pitch,roll,yaw,trim,flaps,brake,boost}
 s.step=(dt,c,sun=1)=>{
  const events=[],A=AIRCRAFT
  const rho=atmosphere.density(s.pos.y)
  s.wind.copy(atmosphere.sample(s.pos,dt,s.tas,sun))
  air.copy(s.vel).sub(s.wind)
  inv.copy(s.q).invert();airB.copy(air).applyQuaternion(inv)
  const Va=airB.length(),forwardSpeed=-airB.z
  s.tas=Va;s.ias=Va*sqrt(rho/1.225)
  s.alpha=Va>3?atan2(-airB.y,forwardSpeed):0
  s.beta=Va>3?asin(clamp(airB.x/Va,-1,1)):0
  const qbar=.5*rho*Va*Va
  controls(c,dt,qbar)

  // Smooth hydraulic flap transition (prevents abrupt pitch/lift jerk on toggle)
  const targetFlap=c.flaps?1:0
  s.flapPos+=clamp(targetFlap-s.flapPos,-dt*1.35,dt*1.35)
  const flap=s.flapPos
  const al=s.alpha
  const stallAt=.295-.015*flap
  const sig=clamp((abs(al)-stallAt)/.095)
  s.stall=s.airborne?sig:0
  const clLin=.28+.54*flap+5.15*al
  const clPlate=1.15*sin(2*al)
  const cl=clLin*(1-sig)+clPlate*sig
  const cdLin=.029+clLin*clLin/(PI*A.e*(A.b*A.b/A.S))
  const ground=surface(s.pos.x,s.pos.z)
  const agl=max(s.pos.y-ground,.3)
  s.agl=max(0,s.pos.y-ground)
  // Ground effect cuts induced drag within about one wingspan of the surface.
  const ge=(16*agl/A.b)**2,groundFactor=ge/(1+ge)
  const cd=(.029+(cdLin-.029)*groundFactor)*(1-sig)+(.05+1.5*sin(al)**2)*sig+.052*flap+(c.brake&&s.airborne?.065:0)
  const cy=-.62*s.beta

  force.set(0,0,0)
  if(Va>.5){
   // Lift is normal to the airflow in the symmetry plane; drag opposes it.
   tmp.copy(airB).multiplyScalar(-1/Va);force.addScaledVector(tmp,qbar*A.S*cd)
   const h=sqrt(airB.y*airB.y+airB.z*airB.z)
   if(h>.1){tmp.set(0,-airB.z/h,airB.y/h);force.addScaledVector(tmp,qbar*A.S*cl)}
   force.x+=qbar*A.S*cy
  }
  const boost=!!c.boost
  const lapse=s.assist?exp(-max(0,s.pos.y-6000)/4200):(rho/1.225)**1.1
  let thrust=s.gas*min(boost?A.boost:A.thrust,(boost?A.boostPower:A.power)*.8/max(forwardSpeed,1))*lapse
  if(s.pos.y>10500)thrust*=exp(-(s.pos.y-10500)/2000)
  force.z-=thrust

  // Moments (aero sign convention: roll right, pitch up, yaw right positive).
  const p=-s.w.z,q=s.w.x,r=-s.w.y,V_=max(Va,12),bh=A.b/(2*V_),ch=A.c/(2*V_)
  const de=s.elevator,da=s.aileron,dr=s.rudder
  const cm=(.06-.9*al)*(1-sig)-sign(al)*.34*sig-14*q*ch+.28*de*(1-.45*sig)-.03*flap
  // Past the stall roll damping reverses, which is what lets a spin develop.
  const clr=-.085*s.beta+(-.48*(1-sig)+.14*sig)*p*bh+(.1+.75*sig)*r*bh+.07*da*(1-.7*sig)+.012*dr
  const cn=.075*s.beta-(.11-.05*sig)*r*bh-.03*p*bh+.055*dr-.006*da
  const pitchM=qbar*A.S*A.c*cm
  let rollM=qbar*A.S*A.b*clr,yawM=qbar*A.S*A.b*cn
  // Propeller torque and slipstream pull to the left at high power.
  if(!s.assist){const tf=thrust/A.thrust;rollM-=130*tf;yawM-=240*tf*clamp(1-forwardSpeed/70)}
  // Slipstream keeps the tail working at taxi speeds.
  const wash=s.gas*260*clamp(1-Va/35)
  yawM+=wash*dr*1.6
  moment.set(pitchM+wash*de,-yawM,-rollM)

  force.applyQuaternion(s.q);force.y-=A.mass*G

  // Landing gear: spring, damper, rolling resistance and tyre side grip.
  let contacts=0,hardest=0,onWater=false
  for(const g of GEAR){
   arm.copy(g.p).applyQuaternion(s.q);tmp.copy(s.pos).add(arm)
   const gy=surface(tmp.x,tmp.z),depth=gy-tmp.y
   if(depth<=0)continue
   onWater=height(tmp.x,tmp.z)<0
   contacts++
   pv.copy(s.w).applyQuaternion(s.q).cross(arm).add(s.vel)
   hardest=max(hardest,-pv.y)
   if(gy>1){nrm.set(surface(tmp.x-1,tmp.z)-surface(tmp.x+1,tmp.z),2,surface(tmp.x,tmp.z-1)-surface(tmp.x,tmp.z+1)).normalize()}
   else nrm.set(0,1,0)
   const vn=pv.dot(nrm),N=max(0,g.k*min(depth,.45)-g.d*vn)
   fw.set(0,0,-1).applyQuaternion(s.q)
   // The tail wheel steers with the rudder.
   if(!g.main)fw.applyAxisAngle(nrm,s.rudder*.42*clamp(1.2-s.vel.length()/45,.2,1))
   long.copy(fw).addScaledVector(nrm,-fw.dot(nrm)).normalize()
   lat.copy(long).cross(nrm)
   const vl=pv.dot(long),vs=pv.dot(lat)
   const rough=onWater?.07:gy>32.2?.045:.022
   const mu=rough+(c.brake&&g.main?(onWater?.12:.42):0)
   const fl=-N*mu*clamp(vl/.4,-1,1)
   const fs=-N*(onWater?.3:.75)*clamp(vs/.7,-1,1)
   tmp2.copy(nrm).multiplyScalar(N).addScaledVector(long,fl).addScaledVector(lat,fs)
   force.add(tmp2)
   // Side force acts partly below the CG; reduce its lever arm in assist mode.
   if(s.assist)arm.y*=.35
   tmp2.crossVectors(arm,tmp2).applyQuaternion(inv);moment.add(tmp2)
  }

  // The aircraft never crashes: every arrival becomes a landing. Over deep water,
  // deliberately pushing the nose down (c.pitch < -.45) dives underwater to swim with
  // the fish; otherwise every water arrival splashes & hydroplanes smoothly!
  if(contacts&&s.airTime>.6){
   if(onWater&&c.pitch<-.45&&height(s.pos.x,s.pos.z)<-1.5&&s.vel.length()>18)events.push({type:'ditch'})
   else events.push({type:onWater?'splash':'touchdown',sink:hardest})
  }
  s.onGround=contacts>0
  s.onWater=contacts>0&&onWater
  if(s.onGround){s.airTime=0}else{s.airTime+=dt}
  if(s.airTime>1&&!s.airborne){s.airborne=true;events.push({type:'airborne'})}
  if(s.onGround&&s.vel.length()<30)s.airborne=false

  // Airframe contacts never destroy the aircraft: the hull acts as a skid/float and
  // the guardian rights the aircraft onto its wheels. Over water, level landings
  // hydroplane smoothly; only a deliberate steep nose-down dive enters underwater mode!
  let scraped=false
  for(const h of HULL){
   arm.copy(h).applyQuaternion(s.q);tmp.copy(s.pos).add(arm)
   const gy=surface(tmp.x,tmp.z),depth=gy-tmp.y
   if(depth<=0)continue
   if(height(tmp.x,tmp.z)<0&&s.vel.length()>24&&(s.pitch<-.22||c.pitch<-.35)){events.push({type:'ditch'});break}
   scraped=true
   pv.copy(s.w).applyQuaternion(s.q).cross(arm).add(s.vel)
   tmp2.set(-pv.x*900,max(0,60000*min(depth,.5)-6000*pv.y),-pv.z*900);force.add(tmp2)
   tmp2.crossVectors(arm,tmp2).applyQuaternion(inv);moment.add(tmp2)
  }
  if(scraped){
   s.scrape+=dt
   if(s.scrapeCool<=0)events.push({type:'scrape'})
   s.scrapeCool=4
  }else s.scrape=max(0,s.scrape-dt)
  s.scrapeCool-=dt

  // Landing guardian. Near the surface the sink rate is limited to what the
  // gear can take for the remaining height, and the wings are levelled, so any
  // descent ends as a survivable landing instead of an impact.
  if(s.airborne&&!s.onGround){
   const vs=s.vel.y-(surface(s.pos.x+s.vel.x*.5,s.pos.z+s.vel.z*.5)-ground)*2
   const allowed=1.6+agl*.32
   if(agl<45+vs*vs/50&&-vs>allowed){
    const need=(-vs-allowed)*A.mass/max(dt*6,.05)
    force.y+=min(need,A.mass*G*4.5)
    s.guard=min(1,s.guard+dt*3)
   }else s.guard=max(0,s.guard-dt)
  }else s.guard=max(0,s.guard-dt*2)
  const righting=s.scrape>0?1:s.guard*clamp(1-agl/30)
  if(righting>0){
   eu.setFromQuaternion(s.q,'YXZ')
   const tx=s.onGround||s.scrape>0?.19:.08,ty=eu.y
   dq.setFromEuler(eu.set(tx,ty,0,'YXZ'))
   s.q.slerp(dq,clamp(righting*dt*(s.scrape>0?3:1.6)))
   s.w.multiplyScalar(1-clamp(righting*dt*4))
  }

  tmp.copy(force);tmp.y+=A.mass*G;tmp.applyQuaternion(inv);s.gload=tmp.y/(A.mass*G)

  s.vel.addScaledVector(force,dt/A.mass)
  s.pos.addScaledVector(s.vel,dt)
  // Euler's equations. Body x=pitch, y=yaw, z=roll.
  const w=s.w,Ix=A.Iy,Iy=A.Iz,Iz=A.Ix
  const ax=(moment.x-(Iz-Iy)*w.y*w.z)/Ix
  const ay=(moment.y-(Ix-Iz)*w.z*w.x)/Iy
  const az=(moment.z-(Iy-Ix)*w.x*w.y)/Iz
  w.x=clamp(w.x+ax*dt,-4,4);w.y=clamp(w.y+ay*dt,-4,4);w.z=clamp(w.z+az*dt,-4,4)
  // Parked aircraft should sit still.
  if(s.onGround&&s.gas<.03&&s.vel.lengthSq()<.04){s.vel.x*=.9;s.vel.z*=.9;w.multiplyScalar(.95)}
  const wl=w.length()
  if(wl>1e-6){dq.setFromAxisAngle(tmp.copy(w).divideScalar(wl),wl*dt);s.q.multiply(dq).normalize()}
  angles()
  return events
 }
 return s
}
