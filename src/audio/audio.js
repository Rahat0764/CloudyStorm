// Multi-layer procedural WebAudio flight synthesizer:
// 1. 4-cylinder boxer piston engine (dual harmonics + firing-pulse AM + warm exhaust filter)
// 2. 3-blade propeller sub-bass thrum
// 3. Dual-band aerodynamic wind rush & high-G / high-AoA wing buffet rumble
// 4. Surface rolling / water hydroplaning rumble
// 5. One-shot touchdown tyre chirp, water splash, hydraulic flap whir, stall horn & chime.
const {max,min,abs}=Math
const clamp=(x,a=0,b=1)=>max(a,min(b,x))

export function createAudio(){
 let ctx=null,master=null,muted=false,active=false
 let engOsc1,engOsc2,propOsc,pulseOsc,pulseGain,engFilter,engGain,propGain
 let windFilter,windGain,buffetFilter,buffetGain,rollFilter,rollGain,rainFilter,rainGain
 let noiseBuf=null,lastStall=0

 function ensure(){
  if(ctx||typeof window==='undefined')return
  const AC=window.AudioContext||window.webkitAudioContext
  if(!AC)return
  ctx=new AC()
  master=ctx.createGain()
  master.gain.value=0
  master.connect(ctx.destination)

  // Shared 3-second seamless white/pinkish noise buffer
  noiseBuf=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate)
  const d=noiseBuf.getChannelData(0)
  let b0=0,b1=0,b2=0
  for(let i=0;i<d.length;i++){
   const w=Math.random()*2-1
   b0=.997*b0+w*.029;b1=.985*b1+w*.032;b2=.950*b2+w*.048
   d[i]=clamp((b0+b1+b2+w*.18)*1.7,-1,1)
  }
  const makeNoise=()=>{
   const s=ctx.createBufferSource()
   s.buffer=noiseBuf;s.loop=true;s.start()
   return s
  }

  // 1. Boxer Piston Engine + Exhaust Filter + Cylinder Firing Modulation
  engFilter=ctx.createBiquadFilter()
  engFilter.type='lowpass';engFilter.frequency.value=240;engFilter.Q.value=1.8
  engGain=ctx.createGain();engGain.gain.value=.36
  engFilter.connect(engGain);engGain.connect(master)

  engOsc1=ctx.createOscillator();engOsc1.type='sawtooth';engOsc1.frequency.value=44
  engOsc2=ctx.createOscillator();engOsc2.type='triangle';engOsc2.frequency.value=88
  const g2=ctx.createGain();g2.gain.value=.55
  engOsc1.connect(engFilter);engOsc2.connect(g2);g2.connect(engFilter)

  // Firing pulse amplitude modulation
  pulseOsc=ctx.createOscillator();pulseOsc.type='sine';pulseOsc.frequency.value=22
  pulseGain=ctx.createGain();pulseGain.gain.value=.12
  pulseOsc.connect(pulseGain);pulseGain.connect(engGain.gain)

  // 2. 3-Blade Propeller Blade-Pass Sub Thrum
  propOsc=ctx.createOscillator();propOsc.type='sine';propOsc.frequency.value=66
  propGain=ctx.createGain();propGain.gain.value=.22
  propOsc.connect(propGain);propGain.connect(master)

  engOsc1.start();engOsc2.start();pulseOsc.start();propOsc.start()

  // 3. Slipstream Wind Rush
  windFilter=ctx.createBiquadFilter()
  windFilter.type='bandpass';windFilter.frequency.value=520;windFilter.Q.value=.75
  windGain=ctx.createGain();windGain.gain.value=.01
  makeNoise().connect(windFilter);windFilter.connect(windGain);windGain.connect(master)

  // 4. High-G / Stall Aerodynamic Wing Buffet Rumble
  buffetFilter=ctx.createBiquadFilter()
  buffetFilter.type='lowpass';buffetFilter.frequency.value=82;buffetFilter.Q.value=2.4
  buffetGain=ctx.createGain();buffetGain.gain.value=0
  makeNoise().connect(buffetFilter);buffetFilter.connect(buffetGain);buffetGain.connect(master)

  // 5. Ground Roll / Water Hydroplane Rumble
  rollFilter=ctx.createBiquadFilter()
  rollFilter.type='bandpass';rollFilter.frequency.value=115;rollFilter.Q.value=1.1
  rollGain=ctx.createGain();rollGain.gain.value=0
  makeNoise().connect(rollFilter);rollFilter.connect(rollGain);rollGain.connect(master)

  // 6. Canopy & Airframe Rain Droplet Patter
  rainFilter=ctx.createBiquadFilter()
  rainFilter.type='bandpass';rainFilter.frequency.value=1250;rainFilter.Q.value=.65
  rainGain=ctx.createGain();rainGain.gain.value=0
  makeNoise().connect(rainFilter);rainFilter.connect(rainGain);rainGain.connect(master)
 }

 function syncMaster(){
  if(!ctx)return
  if(active&&!muted)ctx.resume?.()
  master.gain.setTargetAtTime(active&&!muted?.085:0,ctx.currentTime,.14)
 }

 function setRunning(on){
  active=on
  if(on)ensure()
  syncMaster()
 }

 function toggleMute(){
  muted=!muted
  syncMaster()
  return muted
 }

 function update({gas=0,boost=false,ias=0,gload=1,stall=0,onGround=false,onWater=false,underwater=false,rain=0}){
  if(!ctx||!active||muted)return
  const t=ctx.currentTime
  const power=clamp(gas+(boost?.28:0),0,1.28)
  const baseHz=underwater?28+power*22:36+power*52+clamp(ias/95,0,.35)*12
  engOsc1.frequency.setTargetAtTime(baseHz,t,.12)
  engOsc2.frequency.setTargetAtTime(baseHz*2.005,t,.12)
  pulseOsc.frequency.setTargetAtTime(baseHz*.5,t,.12)
  propOsc.frequency.setTargetAtTime(baseHz*1.5,t,.14)

  engFilter.frequency.setTargetAtTime(underwater?130:175+power*520,t,.15)
  engGain.gain.setTargetAtTime(.22+power*.28,t,.15)
  propGain.gain.setTargetAtTime(.14+power*.22,t,.15)

  // Wind slipstream scales smoothly with airspeed
  const spdNorm=clamp(ias/85,0,1.4)
  windFilter.frequency.setTargetAtTime(underwater?210:340+spdNorm*820,t,.15)
  windGain.gain.setTargetAtTime(underwater?.14:spdNorm*spdNorm*.26,t,.15)

  // Wing buffet when pulling > 1.7G or approaching stall
  const gBuffet=clamp((abs(gload)-1.65)/2.2,0,1)
  const buffet=underwater?0:clamp(max(gBuffet,stall*1.2),0,1)
  buffetGain.gain.setTargetAtTime(buffet*.42,t,.10)

  // Runway / grass / water surface roll
  const rollAmt=onGround&&!underwater?clamp(ias/32,0,1.1):0
  rollFilter.frequency.setTargetAtTime(onWater?290+ias*5:95+ias*2.4,t,.12)
  rollGain.gain.setTargetAtTime(rollAmt*(onWater?.28:.20),t,.10)

  // Airframe rain patter
  rainFilter.frequency.setTargetAtTime(1050+spdNorm*550,t,.18)
  rainGain.gain.setTargetAtTime(underwater?0:clamp(rain,0,1)*.30,t,.18)
 }

 function touchdown(sink=1.5,onWater=false){
  if(!ctx||muted||!noiseBuf)return
  const t=ctx.currentTime
  const src=ctx.createBufferSource();src.buffer=noiseBuf
  const f=ctx.createBiquadFilter()
  const g=ctx.createGain()
  if(onWater){
   f.type='bandpass';f.frequency.setValueAtTime(620,t);f.frequency.exponentialRampToValueAtTime(240,t+.55);f.Q.value=.9
   g.gain.setValueAtTime(.07*clamp(sink/3,.4,1.3),t)
   g.gain.exponentialRampToValueAtTime(.0001,t+.6)
   src.connect(f);f.connect(g);g.connect(ctx.destination)
   src.start(t);src.stop(t+.62)
  }else{
   // Crisp tyre rubber chirp + oleo strut thud
   f.type='bandpass';f.frequency.setValueAtTime(1450,t);f.frequency.exponentialRampToValueAtTime(720,t+.16);f.Q.value=4.5
   g.gain.setValueAtTime(.055*clamp(sink/2.5,.35,1.3),t)
   g.gain.exponentialRampToValueAtTime(.0001,t+.18)
   src.connect(f);f.connect(g);g.connect(ctx.destination)
   src.start(t);src.stop(t+.20)
  }
 }

 function flapSound(down){
  if(!ctx||muted)return
  const t=ctx.currentTime
  const o=ctx.createOscillator(),g=ctx.createGain()
  o.type='sine'
  o.frequency.setValueAtTime(down?310:250,t)
  o.frequency.linearRampToValueAtTime(down?245:315,t+.38)
  g.gain.setValueAtTime(.018,t)
  g.gain.exponentialRampToValueAtTime(.0001,t+.42)
  o.connect(g);g.connect(ctx.destination)
  o.start(t);o.stop(t+.44)
 }

 function stallBeep(){
  if(!ctx||muted||ctx.currentTime-lastStall<.42)return
  lastStall=ctx.currentTime
  const o=ctx.createOscillator(),g=ctx.createGain()
  o.type='square';o.frequency.value=920
  g.gain.setValueAtTime(.026,lastStall)
  g.gain.exponentialRampToValueAtTime(.0001,lastStall+.17)
  o.connect(g);g.connect(ctx.destination)
  o.start(lastStall);o.stop(lastStall+.18)
 }

 function chime(){
  if(!ctx||muted)return
  ;[523.25,659.25,783.99,1046.5].forEach((freq,j)=>{
   const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+j*.11
   o.type='triangle';o.frequency.value=freq
   o.connect(g);g.connect(ctx.destination)
   g.gain.setValueAtTime(.038,t)
   g.gain.exponentialRampToValueAtTime(.0001,t+1.35)
   o.start(t);o.stop(t+1.4)
  })
 }

 function thunder(power=1,delaySec=.4){
  if(!ctx||muted||!noiseBuf)return
  const t=ctx.currentTime+max(.05,delaySec)
  // 1. Initial atmospheric crack + 2. Deep rolling alpine valley sub-bass rumble
  const src=ctx.createBufferSource();src.buffer=noiseBuf;src.loop=true
  const f=ctx.createBiquadFilter()
  f.type='lowpass'
  f.frequency.setValueAtTime(1150*clamp(power,.5,1.4),t)
  f.frequency.exponentialRampToValueAtTime(165,t+.38)
  f.frequency.exponentialRampToValueAtTime(58,t+2.9)
  f.Q.value=2.1
  const g=ctx.createGain()
  const peak=.16*clamp(power,.4,1.35)
  g.gain.setValueAtTime(.001,t)
  g.gain.linearRampToValueAtTime(peak,t+.04)
  g.gain.exponentialRampToValueAtTime(peak*.52,t+.28)
  g.gain.linearRampToValueAtTime(peak*.68,t+.62) // Mountain valley echo roll!
  g.gain.exponentialRampToValueAtTime(.0001,t+3.2)
  src.connect(f);f.connect(g);g.connect(ctx.destination)
  src.start(t);src.stop(t+3.3)
 }

 return {
  get muted(){return muted},
  setRunning,toggleMute,update,touchdown,flapSound,stallBeep,chime,thunder,
 }
}
