// Rigid-body 6-DoF flight model, high-ceiling turbo-normalized STOL climb performance,
// coordinated turn aerodynamics, L1/R1 smooth speed-adaptive zero-skid flat turn,
// amphibious water buoyancy/hydroplaning, and 100% shake-free weather atmosphere.
// Body axes match the mesh: +x right, +y up, -z forward. SI units.
import {Vector3 as V,Quaternion as Q,Euler} from 'three'
const {sin,cos,abs,max,min,exp,sqrt,sign,PI,floor,asin,atan2,hypot}=Math
const clamp=(x,a=0,b=1)=>max(a,min(b,x))
const G=9.81

export const AIRCRAFT={
 mass:1100,S:16.2,b:11,c:1.47,e:.82,
 Ix:1285,Iy:1825,Iz:2667,
 // High-output turbo-normalized STOL bush powerplant: brisk climb well above the clouds into high stratosphere!
 thrust:7200,boost:12800,power:495e3,boostPower:940e3,
}
const GEAR=[
 {p:new V(-.996,-1.5,-.81),k:44000,d:5600,main:true},
 {p:new V(.996,-1.5,-.81),k:44000,d:5600,main:true},
 {p:new V(0,-.55,4.08),k:15000,d:2200,main:false},
]
const HULL=[[-5.53,1.19,-.18],[5.53,1.19,-.18],[0,-.2,-2.65],[0,-.62,0],[0,1.55,4.1],[0,0,4.4],[0,1.1,0]].map(a=>new V(...a))

// Ambient & visual weather presets: zero gusts & zero aerodynamic disturbance so rain/snow/thunder NEVER shake the plane!
export const WEATHER=[
 {name:'Dynamic',wind:4.5,gust:0,thermal:0,rain:0,snow:0,thunder:0,overcast:0,dynamic:true},
 {name:'Clear',wind:3.2,gust:0,thermal:0,rain:0,snow:0,thunder:0,overcast:0},
 {name:'Rain',wind:6.5,gust:0,thermal:0,rain:.88,snow:0,thunder:0,overcast:.76},
 {name:'Thunder',wind:10.5,gust:0,thermal:0,rain:1,snow:0,thunder:1,overcast:.94},
 {name:'Snowfall',wind:4.2,gust:0,thermal:0,rain:0,snow:1,thunder:0,overcast:.58},
 {name:'Calm',wind:1.2,gust:0,thermal:0,rain:0,snow:0,thunder:0,overcast:0},
]

export function createAtmosphere(){
 let weather=0,age=0
 const now={name:'Dynamic',wind:2.5,gust:0,thermal:0,rain:0,snow:0,thunder:0,overcast:0}
 function breathe(dt){
  let w=WEATHER[weather];age+=dt
  let k=1
  if(w.dynamic){
   const stages=[WEATHER[1],WEATHER[2],WEATHER[3],WEATHER[4]]
   const slot=(age/52)%stages.length,idx=floor(slot)
   w=stages[idx]
   const c=.5-.5*cos(age*2*PI/130);k=clamp(.65+c*.5,.4,1.2)
  }
  const ease=1-exp(-dt/2.4)
  now.wind+=(w.wind*k-now.wind)*ease
  now.gust=0;now.thermal=0
  for(const key of ['rain','snow','thunder','overcast'])now[key]+=((w[key]||0)-now[key])*ease
  now.name=WEATHER[weather].name
 }
 const zeroWind=new V(0,0,0)
 return {
  get weather(){return now},
  breathe,
  cycle(){weather=(weather+1)%WEATHER.length;return WEATHER[weather]},
  set(i){weather=((i%WEATHER.length)+WEATHER.length)%WEATHER.length;return WEATHER[weather]},
  density:y=>1.225*exp(-max(y,0)/9600),
  // Zero airframe wind disturbance so flight remains 100% silky-smooth in Rain, Snow, Thunder & Clear sky alike!
  sample(){return zeroWind.set(0,0,0)},
 }
}

const air=new V(),airB=new V(),force=new V(),moment=new V(),Y_UP=new V(0,1,0)
const tmp=new V(),tmp2=new V(),arm=new V(),pv=new V(),nrm=new V(),long=new V(),lat=new V(),fw=new V()
const inv=new Q(),dq=new Q(),eu=new Euler()

export function createFlight({height,surface,atmosphere}){
 const s={
  pos:new V(),vel:new V(),q:new Q(),w:new V(),
  gas:0,assist:true,
  alpha:0,beta:0,ias:0,tas:0,gload:1,stall:0,onGround:true,airborne:false,
  pitch:0,yaw:0,bank:0,gamma:0,wind:new V(),
  elevator:0,aileron:0,rudder:0,trim:0,flapPos:0,airTime:0,touch:false,
  guard:0,scrape:0,scrapeCool:0,agl:0,onWater:false,waterTime:0,
  flatTurn:0,flatYawRate:0,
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
  s.onGround=!speed;s.airborne=!!speed;s.stall=s.alpha=s.beta=0;s.touch=false;s.guard=s.scrape=s.scrapeCool=0;s.onWater=false;s.waterTime=0
  s.flatTurn=0;s.flatYawRate=0;angles()
 }
 function controls(c,dt,qbar){
  const move=(a,b,rate)=>a+clamp(b-a,-rate*dt,rate*dt)
  const cmdGas=c.boost?max(s.gas,.88):s.gas
  const flatActive=abs(s.flatTurn)>.015&&abs(c.roll)<.22
  let de,da,dr
  if(s.assist){
   const p=-s.w.z,q=s.w.x,r=-s.w.y,V_=max(s.ias,20)
   if(s.onGround){
    // Realistic taildragger ground roll: raise tail gently as speed passes 14 m/s unless pilot pulls back to rotate
    const tailRaise=cmdGas>.35&&abs(c.pitch)<.12?clamp((s.ias-13.5)/13,0,1)*-.18:0
    de=clamp(c.pitch*.94+tailRaise,-1,1)
    da=flatActive?clamp((-s.bank*1.4-p)*.55,-.45,.45):c.roll*.45
    const steerGain=clamp(1.15-s.ias/42,.28,1)
    dr=clamp((c.roll*.65+s.flatTurn*.35)*steerGain-r*(abs(c.roll)>.04||abs(s.flatTurn)>.04?.35:1.15),-1,1)
   }else{
    // Weighted, organic roll & dihedral turn dynamics; keeps wings nearly flat (~3.4 deg max) during L1/R1 flat turn!
    let rollRateCmd
    if(flatActive){
     const flatBankTarget=s.flatTurn*.058
     rollRateCmd=clamp((flatBankTarget-s.bank)*2.6,-1.35,1.35)
    }else if(abs(c.roll)>.035){
     const targetBank=c.roll*1.08
     rollRateCmd=clamp((targetBank-s.bank)*2.35,-1.45,1.45)
    }else{
     rollRateCmd=clamp(-s.bank*.68,-.58,.58)
    }
    da=clamp((rollRateCmd-p)*.84,-1,1)

    // Strong high-altitude climb authority at climb power + textbook approach glide at low throttle
    const vSafe=33.5-9.8*clamp((cmdGas-.30)*1.55,0,1)
    const gammaCmd=min(c.pitch*(c.pitch>0?.72:.58),max(-.42,(s.ias-vSafe)*.034))
    const turnComp=1/max(.46,cos(s.bank))
    const n=cos(s.gamma)*turnComp+clamp(gammaCmd-s.gamma,-.72,.72)*V_*1.52/G
    const cla=5.18,cl0=.28+(c.flaps?.52:0)
    const aCmd=clamp((n*AIRCRAFT.mass*G/max(qbar*AIRCRAFT.S,1)-cl0)/cla,-.17,c.flaps?.23:.255)
    const qCmd=(n-cos(s.bank)*cos(s.pitch))*G/max(s.tas,22)
    de=clamp((.9*aCmd-.06)/.28+2.5*(aCmd-s.alpha)+1.35*(qCmd-q),-1,1)
    // Pure sideslip-canceling rudder during flat turn so aerodynamic torque never fights coordinated flat yaw
    dr=flatActive?clamp(2.8*s.beta-r*.45,-1,1):clamp(2.75*s.beta+sin(s.bank)*.07,-1,1)
   }
   s.elevator=move(s.elevator,de,5.4);s.aileron=move(s.aileron,da,5.8);s.rudder=move(s.rudder,dr,5.2)
  }else{
   const p=-s.w.z,r=-s.w.y
   s.trim=clamp(s.trim+(c.trim||0)*dt*.25,-.6,.6)
   const aoaRelief=s.airborne&&c.pitch>0?max(0,s.alpha-.22)*3.0+max(0,s.pitch-.78)*1.65+max(0,s.w.x)*.42:0
   const flatPitchHold=!s.onGround&&flatActive&&abs(c.pitch)<.10?clamp(-s.gamma*.42-.08*s.w.x,-.22,.26):0
   s.elevator=move(s.elevator,clamp(c.pitch*.82+s.trim+flatPitchHold-aoaRelief,-1,1),3.8)
   const flatLevel=flatActive?clamp((s.flatTurn*.058-s.bank)*1.95-p*.68,-.85,.85):0
   s.aileron=move(s.aileron,clamp(c.roll+(flatActive?flatLevel:(abs(c.roll)<.03?-s.bank*.18+s.w.z*.12:0)),-1,1),4.8)
   // In Assist Off, keep traditional rudder deflection ONLY when actively spin/slip-maneuvering with large stick roll; otherwise clean zero-skid flat turn
   const manualSlip=!s.onGround&&abs(c.roll)>.35
   s.rudder=move(s.rudder,manualSlip?clamp((c.yaw||0)+1.25*s.beta,-1,1):clamp(2.2*s.beta-r*.35,-1,1),4.4)
  }
 }

 // Advance by dt seconds. c: {pitch,roll,yaw,trim,flaps,brake,boost}
 s.step=(dt,c)=>{
  const events=[],A=AIRCRAFT
  s.waterTime+=dt
  const yawCmd=clamp(c.yaw||0,-1,1)
  // Smooth ease-in (~0.13s) and smooth ease-out (~0.11s) so L1/R1 never snaps or teleports and glides smoothly to rest on release!
  const flatEase=1-exp(-dt*(abs(yawCmd)>.02?7.6:9.2))
  s.flatTurn+=(yawCmd-s.flatTurn)*flatEase
  if(abs(s.flatTurn)<1e-4&&abs(yawCmd)<=.02)s.flatTurn=0

  const rho=atmosphere.density(s.pos.y)
  s.wind.copy(atmosphere.sample(s.pos))
  air.copy(s.vel).sub(s.wind)
  inv.copy(s.q).invert();airB.copy(air).applyQuaternion(inv)
  const Va=airB.length(),forwardSpeed=-airB.z
  s.tas=Va;s.ias=Va*sqrt(rho/1.225)
  s.alpha=Va>3?atan2(-airB.y,forwardSpeed):0
  s.beta=Va>3?asin(clamp(airB.x/Va,-1,1)):0
  const qbar=.5*rho*Va*Va
  controls(c,dt,qbar)

  // Smooth hydraulic flap transition
  const targetFlap=c.flaps?1:0
  s.flapPos+=clamp(targetFlap-s.flapPos,-dt*1.35,dt*1.35)
  const flap=s.flapPos
  const al=s.alpha
  const stallAt=.30-.015*flap
  const sig=clamp((abs(al)-stallAt)/.095)
  s.stall=s.airborne?sig:0
  const clLin=.28+.55*flap+5.18*al
  const clPlate=1.16*sin(2*al)
  const cl=clLin*(1-sig)+clPlate*sig
  const cdLin=.026+clLin*clLin/(PI*A.e*(A.b*A.b/A.S))
  const ground=surface(s.pos.x,s.pos.z)
  const agl=max(s.pos.y-ground,.3)
  s.agl=max(0,s.pos.y-ground)
  const ge=(16*agl/A.b)**2,groundFactor=ge/(1+ge)
  const cd=(.026+(cdLin-.026)*groundFactor)*(1-sig)+(.05+1.5*sin(al)**2)*sig+.050*flap+(c.brake&&s.airborne?.068:0)
  const cy=-.64*s.beta

  force.set(0,0,0)
  if(Va>.5){
   tmp.copy(airB).multiplyScalar(-1/Va);force.addScaledVector(tmp,qbar*A.S*cd)
   const h=sqrt(airB.y*airB.y+airB.z*airB.z)
   if(h>.1){tmp.set(0,-airB.z/h,airB.y/h);force.addScaledVector(tmp,qbar*A.S*cl)}
   force.x+=qbar*A.S*cy
  }
  const boost=!!c.boost
  const cmdGas=boost?max(s.gas,.88):s.gas
  const effGas=cmdGas*(.42+.58*cmdGas)*(1-.55*s.guard)
  const lapse=exp(-max(0,s.pos.y-10500)/6200)
  let thrust=effGas*min(boost?A.boost:A.thrust,(boost?A.boostPower:A.power)*.84/max(forwardSpeed,1))*lapse
  if(s.pos.y>16500)thrust*=exp(-(s.pos.y-16500)/2500)
  force.z-=thrust

  const p=-s.w.z,q=s.w.x,r=-s.w.y,V_=max(Va,12),bh=A.b/(2*V_),ch=A.c/(2*V_)
  const de=s.elevator,da=s.aileron,dr=s.rudder
  const cm=(.06-.9*al)*(1-sig)-sign(al)*.34*sig-14.5*q*ch+.29*de*(1-.45*sig)-.028*flap
  const clr=-.088*s.beta+(-.50*(1-sig)+.14*sig)*p*bh+(.11+.72*sig)*r*bh+.074*da*(1-.7*sig)+.012*dr
  const cn=.078*s.beta-(.115-.05*sig)*r*bh-.028*p*bh+.058*dr-.005*da
  const pitchM=qbar*A.S*A.c*cm
  let rollM=qbar*A.S*A.b*clr,yawM=qbar*A.S*A.b*cn
  if(!s.assist){
   const tf=thrust/A.thrust*(1-clamp(abs(s.flatTurn)*1.4,0,1))
   rollM-=12*tf;yawM-=28*tf*clamp(1-forwardSpeed/65)
  }
  const wash=cmdGas*290*clamp(1-Va/38)
  yawM+=wash*dr*1.65
  moment.set(pitchM+wash*de,-yawM,-rollM)

  force.applyQuaternion(s.q);force.y-=A.mass*G

  // Landing gear & amphibious water-float hydroplaning physics
  let contacts=0,hardest=0,onWater=false
  const spdNow=s.vel.length()
  for(const g of GEAR){
   arm.copy(g.p).applyQuaternion(s.q);tmp.copy(s.pos).add(arm)
   const hTerr=height(tmp.x,tmp.z)
   const isWater=hTerr<-.05
   const ripple=isWater?sin(s.waterTime*2.1+tmp.x*.25)*.025*clamp(1-spdNow/18,0,1):0
   const gy=surface(tmp.x,tmp.z)+ripple,depth=gy-tmp.y
   if(depth<=0)continue
   if(isWater)onWater=true
   contacts++
   pv.copy(s.w).applyQuaternion(s.q).cross(arm).add(s.vel)
   hardest=max(hardest,-pv.y)
   if(gy>1&&!isWater){nrm.set(surface(tmp.x-1,tmp.z)-surface(tmp.x+1,tmp.z),2,surface(tmp.x,tmp.z-1)-surface(tmp.x,tmp.z+1)).normalize()}
   else nrm.set(0,1,0)
   const kEff=isWater?g.k*(.78+.32*clamp(spdNow/22,0,1)):g.k
   const dEff=isWater?g.d*1.25:g.d
   const vn=pv.dot(nrm),N=max(0,kEff*min(depth,.50)-dEff*vn)
   fw.set(0,0,-1).applyQuaternion(s.q)
   if(!g.main)fw.applyAxisAngle(nrm,(s.rudder+s.flatTurn*.55)*(isWater?.52:.44)*clamp(1.25-spdNow/45,.22,1))
   long.copy(fw).addScaledVector(nrm,-fw.dot(nrm)).normalize()
   lat.copy(long).cross(nrm)
   const vl=pv.dot(long),vs=pv.dot(lat)
   const hump=1-abs(clamp(spdNow/13,0,2)-1)
   const rough=isWater?(.048+.038*hump):gy>32.05&&gy<32.25?.018:.038
   const mu=rough+(c.brake&&g.main?(isWater?.14:.44):0)
   const fl=-N*mu*clamp(vl/.4,-1,1)
   const fs=-N*(isWater?.38:.78)*clamp(vs/.7,-1,1)
   tmp2.copy(nrm).multiplyScalar(N).addScaledVector(long,fl).addScaledVector(lat,fs)
   force.add(tmp2)
   if(s.assist||abs(s.flatTurn)>.02)arm.y*=.30
   tmp2.crossVectors(arm,tmp2).applyQuaternion(inv);moment.add(tmp2)
  }

  if(contacts&&s.airTime>.6){
   if(onWater&&c.pitch<-.45&&height(s.pos.x,s.pos.z)<-1.5&&spdNow>18)events.push({type:'ditch'})
   else events.push({type:onWater?'splash':'touchdown',sink:hardest})
  }
  s.onGround=contacts>0
  s.onWater=contacts>0&&onWater
  if(s.onGround){s.airTime=0}else{s.airTime+=dt}
  if(s.airTime>.85&&!s.airborne){s.airborne=true;events.push({type:'airborne'})}
  if(s.onGround&&spdNow<26)s.airborne=false

  let scraped=false
  for(const h of HULL){
   arm.copy(h).applyQuaternion(s.q);tmp.copy(s.pos).add(arm)
   const gy=surface(tmp.x,tmp.z),depth=gy-tmp.y
   if(depth<=0)continue
   if(height(tmp.x,tmp.z)<0&&spdNow>24&&(s.pitch<-.22||c.pitch<-.35)){events.push({type:'ditch'});break}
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

  // Landing guardian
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

  // L1 / R1 Speed-Adaptive Zero-Skid Flat Turn (Ground, Water & Air in both Assist On and Assist Off):
  // Rotates aircraft heading AND horizontal velocity vector in lockstep around World Up (+Y),
  // eliminating sideways skid while keeping wings flat!
  if(abs(s.flatTurn)>1e-4){
   const hSpd=hypot(s.vel.x,s.vel.z)
   if(s.onGround){
    const moveAuth=clamp(max(hSpd/3.0,cmdGas*.32),0,1)
    const hiTaper=clamp(1.24-hSpd/48,.36,1)
    s.flatYawRate=s.flatTurn*.98*moveAuth*hiTaper*(s.onWater?.88:1)
   }else{
    const rollBlend=1-clamp((abs(c.roll||0)-.35)*1.5,0,.80)
    const lowAuth=clamp((Va-5)/17,.24,1)
    const spdScale=clamp(55/max(Va,32),.48,1.06)
    s.flatYawRate=s.flatTurn*.96*lowAuth*spdScale*rollBlend
   }
   const dYaw=s.flatYawRate*dt
   if(abs(dYaw)>1e-7){
    dq.setFromAxisAngle(Y_UP,-dYaw)
    s.q.premultiply(dq).normalize()
    const cy2=cos(dYaw),sy2=sin(dYaw),vx=s.vel.x,vz=s.vel.z
    s.vel.x=vx*cy2-vz*sy2
    s.vel.z=vx*sy2+vz*cy2
   }
  }else{
   s.flatYawRate=0
  }

  s.pos.addScaledVector(s.vel,dt)
  const w=s.w,Ix=A.Iy,Iy=A.Iz,Iz=A.Ix
  const ax=(moment.x-(Iz-Iy)*w.y*w.z)/Ix
  const ay=(moment.y-(Ix-Iz)*w.z*w.x)/Iy
  const az=(moment.z-(Iy-Ix)*w.x*w.y)/Iz
  w.x=clamp(w.x+ax*dt,-4,4);w.y=clamp(w.y+ay*dt,-4,4);w.z=clamp(w.z+az*dt,-4,4)
  if(s.onGround&&s.gas<.03&&s.vel.lengthSq()<.06){s.vel.x*=.88;s.vel.z*=.88;w.multiplyScalar(.92)}
  const wl=w.length()
  if(wl>1e-6){dq.setFromAxisAngle(tmp.copy(w).divideScalar(wl),wl*dt);s.q.multiply(dq).normalize()}

  // NaN / Infinity safety firewall so camera & renderer never receive invalid transforms
  if(!isFinite(s.pos.x)||!isFinite(s.pos.y)||!isFinite(s.pos.z)||!isFinite(s.vel.x)||!isFinite(s.q.w)){
   s.reset(865,120,-2760,0,42)
  }
  angles()
  return events
 }
 return s
}
