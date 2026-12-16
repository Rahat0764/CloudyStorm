// Time of day: realistic alpine solar trajectory & radiant white Jochna Moonlit Night
// (panoramic ~20° northern lunar arc, ~96% full sunlit crater/maria phase, and realistic
// silvery-white moonlight illuminating the aircraft, clouds, water, forests & villages).
import {Color,Vector3} from 'three'
const {sin,cos,PI,max,min}=Math
const smooth=(a,b,x)=>{const t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)}

export const TIMES=[
 {name:'Day cycle',hour:null,flow:true},
 {name:'Morning',hour:7.2},
 {name:'Noon',hour:12.4},
 {name:'Golden Hour',hour:17.5},
 {name:'Moonlit Night',hour:22.8},
 {name:'Real time',hour:'clock'},
]

export const skyUniforms={
 dusk:{value:0},night:{value:0},
 sunDir:{value:new Vector3(0,1,0)},moonDir:{value:new Vector3(-.22,.34,-.91).normalize()},
 moonSunDir:{value:new Vector3(.08,.48,-.87).normalize()},
 zen:{value:new Color()},hor:{value:new Color()},sunCol:{value:new Color()},
}

const raw=h=>new Color((h>>16&255)/255,(h>>8&255)/255,(h&255)/255)
const palette={
 // Luminous Jochna night: deep starry sapphire zenith + silvery moonlit horizon & cool pearl-white light
 night:{zen:raw(0x071530),hor:raw(0x28487a),sun:raw(0xdceaff)},
 gold:{zen:raw(0x3f64b0),hor:raw(0xffa463),sun:raw(0xff9d4d)},
 day:{zen:raw(0x2574cf),hor:raw(0xbedff8),sun:raw(0xfff6e3)},
}

export function setHour(hour){
 // Natural East -> High Alpine Meridian -> West solar arc
 const a=(hour-6)/12*PI,u=skyUniforms
 const sunEl=sin(a)*.86
 const sunAz=cos(a)
 const sun=u.sunDir.value.set(sunAz,sunEl,-.44*max(-.15,sin(a))-.18).normalize()

 // Scenic panoramic northern lunar arc (elevation ~17°–24° above horizon so the radiant white
 // Moon sits clearly framed in the night sky ahead over the valley, clouds & lake!)
 const nightPhase=((hour+12)%24-12)/12 // -0.1 at 22.8h, 0 at midnight, +0.25 at 03:00
 const moonAz=-.20-sin(nightPhase*PI*.85)*.34
 const moonEl=.33+.06*cos(nightPhase*PI*.9)
 const moon=u.moonDir.value.set(moonAz,moonEl,-.90).normalize()

 // ~96% Full Purnima/Jochna illumination vector: keeps the entire lunar disc radiant pearl-white
 // while giving a subtle ~16° grazing angle so 3D craters & maria rims cast crisp micro-relief!
 u.moonSunDir.value.set(moon.x+.26,moon.y+.14,moon.z+.06).normalize()

 const e=sun.y
 const night=1-smooth(-.18,.06,e),day=smooth(.07,.42,e)
 u.night.value=night
 u.dusk.value=(1-day)*(1-night)
 for(const [key,prop] of [['zen','zen'],['hor','hor'],['sunCol','sun']])
  u[key].value.copy(palette.gold[prop]).lerp(palette.day[prop],day).lerp(palette.night[prop],night)

 const moonlit=night>.52
 return {
  night,day,moonlit,
  lightDir:moonlit?moon:sun,
  // Crisp radiant moonlight (1.95) casts real lunar sheen & shadows across aircraft wings & alpine world
  sunIntensity:moonlit?1.95*smooth(.50,1,night):3.2*smooth(-.03,.32,e),
  hemiIntensity:1.18-.40*night,
  exposure:1.12+.04*night,
 }
}
