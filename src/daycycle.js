// Time of day: Tropical Bengal solar trajectory, warm Godhuli Golden Hour sunset,
// and radiant silvery-white Jochna Moonlit Night illuminating the rivers, paddy fields,
// tin roofs, dense jungles, clouds & aircraft wings.
import {Color,Vector3} from 'three'
const {sin,cos,PI,max,min}=Math
const smooth=(a,b,x)=>{const t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)}

export const TIMES=[
 {name:'Day cycle',hour:null,flow:true},
 {name:'Morning',hour:7.3},
 {name:'Noon',hour:12.4},
 {name:'Golden Hour',hour:17.55},
 {name:'Moonlit Night',hour:22.8},
 {name:'Real time',hour:'clock'},
]

export const skyUniforms={
 dusk:{value:0},night:{value:0},
 sunDir:{value:new Vector3(0,1,0)},moonDir:{value:new Vector3(-.20,.34,-.92).normalize()},
 moonSunDir:{value:new Vector3(.08,.48,-.87).normalize()},
 zen:{value:new Color()},hor:{value:new Color()},sunCol:{value:new Color()},
}

const raw=h=>new Color((h>>16&255)/255,(h>>8&255)/255,(h&255)/255)
const palette={
 // Luminous Bangladeshi Jochna night: deep starry indigo-sapphire zenith + soft moonlit horizon mist
 night:{zen:raw(0x051026),hor:raw(0x213f6e),sun:raw(0xe2eeff)},
 // Warm Bengal Godhuli sunset: rich amber-coral horizon & royal twilight zenith
 gold:{zen:raw(0x3258a6),hor:raw(0xff9650),sun:raw(0xff9442)},
 // Crisp tropical Bengal sky: clear azure zenith + humid warm-cyan delta horizon
 day:{zen:raw(0x1f6fd0),hor:raw(0xc4e5fa),sun:raw(0xfff7e6)},
}

export function setHour(hour){
 const a=(hour-6)/12*PI,u=skyUniforms
 const sunEl=sin(a)*.88
 const sunAz=cos(a)
 const sun=u.sunDir.value.set(sunAz,sunEl,-.42*max(-.16,sin(a))-.18).normalize()

 // Panoramic northern Jochna lunar arc (~18°–25° elevation over the river delta & villages at night;
 // dips naturally below horizon during midday so no artificial full moon hangs in the noon sky!)
 const nightPhase=((hour+12)%24-12)/12
 const e=sun.y
 const night=1-smooth(-.18,.06,e),day=smooth(.07,.42,e)
 const dusk=(1-day)*(1-night)
 u.night.value=night
 u.dusk.value=dusk

 const moonAz=-.18-sin(nightPhase*PI*.82)*.32
 const moonEl=(.31+.06*cos(nightPhase*PI*.9))*smooth(.02,.38,night+dusk*.55)-.22*(1-smooth(.02,.38,night+dusk*.55))
 const moon=u.moonDir.value.set(moonAz,moonEl,-.91).normalize()

 // ~96% Purnima/Jochna grazing solar phase angle for crisp 3D lunar maria & crater rim relief
 u.moonSunDir.value.set(moon.x+.24,moon.y+.14,moon.z+.07).normalize()

 for(const [key,prop] of [['zen','zen'],['hor','hor'],['sunCol','sun']])
  u[key].value.copy(palette.gold[prop]).lerp(palette.day[prop],day).lerp(palette.night[prop],night)

 const moonlit=night>.52
 return {
  night,day,moonlit,
  lightDir:moonlit?moon:sun,
  // Balanced directional sun & radiant silvery Jochna moonlight for crisp organized light & shadow
  sunIntensity:moonlit?2.05*smooth(.48,1,night):3.25*smooth(-.03,.32,e),
  hemiIntensity:1.14-.38*night,
  exposure:1.11+.05*night,
 }
}
