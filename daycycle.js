// Time of day: sun and moon positions, sky palette and light strengths.
import {Color,Vector3} from 'three'
const {sin,cos,PI,max,min}=Math
const smooth=(a,b,x)=>{const t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)}

export const TIMES=[
 {name:'Day cycle',hour:null,flow:true},
 {name:'Real time',hour:'clock'},
 {name:'Morning',hour:7.2},
 {name:'Noon',hour:12},
 {name:'Sunset',hour:17.6},
 {name:'Night',hour:22.5},
]

export const skyUniforms={
 dusk:{value:0},night:{value:0},
 sunDir:{value:new Vector3(0,1,0)},moonDir:{value:new Vector3(0,-1,0)},
 zen:{value:new Color()},hor:{value:new Color()},sunCol:{value:new Color()},
}

// Colours are authored as they should appear on screen, so no conversion.
const raw=h=>new Color((h>>16&255)/255,(h>>8&255)/255,(h&255)/255)
const palette={
 night:{zen:raw(0x07102b),hor:raw(0x243a66),sun:raw(0x9db8e8)},
 gold:{zen:raw(0x4f6fb8),hor:raw(0xffb579),sun:raw(0xffb066)},
 day:{zen:raw(0x2f7fd6),hor:raw(0xc4e6fa),sun:raw(0xfff4dc)},
}

export function setHour(hour){
 const a=(hour-6)/12*PI,u=skyUniforms
 const sun=u.sunDir.value.set(cos(a),sin(a)*.9,.42*max(0,sin(a))+.08).normalize()
 u.moonDir.value.set(-sun.x*.6,max(.18,-sun.y),-.75).normalize()
 const e=sun.y
 const night=1-smooth(-.2,.06,e),day=smooth(.08,.42,e)
 u.night.value=night
 u.dusk.value=(1-day)*(1-night)
 for(const [key,prop] of [['zen','zen'],['hor','hor'],['sunCol','sun']])
  u[key].value.copy(palette.gold[prop]).lerp(palette.day[prop],day).lerp(palette.night[prop],night)
 const moonlit=night>.6
 return {
  night,day,moonlit,
  lightDir:moonlit?u.moonDir.value:sun,
  sunIntensity:moonlit?.75*smooth(.6,1,night):3*smooth(-.02,.3,e),
  hemiIntensity:1.15-.75*night,
  exposure:1.1-.05*night,
 }
}
