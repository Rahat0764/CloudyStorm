// Time of day: realistic alpine solar & lunar celestial trajectories, phase illumination,
// sky Rayleigh/Mie palette, and moonlit night lighting strengths.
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
 sunDir:{value:new Vector3(0,1,0)},moonDir:{value:new Vector3(0,-1,0)},
 moonSunDir:{value:new Vector3(.65,.25,.72).normalize()},
 zen:{value:new Color()},hor:{value:new Color()},sunCol:{value:new Color()},
}

const raw=h=>new Color((h>>16&255)/255,(h>>8&255)/255,(h&255)/255)
const palette={
 night:{zen:raw(0x050c22),hor:raw(0x1b3058),sun:raw(0xa6c4f5)},
 gold:{zen:raw(0x3f64b0),hor:raw(0xffa463),sun:raw(0xff9d4d)},
 day:{zen:raw(0x2574cf),hor:raw(0xbedff8),sun:raw(0xfff6e3)},
}

export function setHour(hour){
 // Natural East -> High South-North Alpine Meridian -> West solar arc
 const a=(hour-6)/12*PI,u=skyUniforms
 const sunEl=sin(a)*.86
 const sunAz=cos(a)
 const sun=u.sunDir.value.set(sunAz,sunEl,-.44*max(-.15,sin(a))-.18).normalize()

 // Realistic opposite lunar orbital arc with ~28 deg phase inclination so the Moon
 // exhibits a natural 3D waxing-gibbous sunlit terminator & subtle Earthshine!
 const ma=a+PI*.92
 const moonEl=max(.14,sin(ma)*.74+.18)
 const moon=u.moonDir.value.set(cos(ma)*.82,moonEl,-.58-.16*sin(ma)).normalize()

 // Direction of sunlight illuminating the lunar sphere (gives crisp 3D crater relief & gibbous phase)
 u.moonSunDir.value.copy(sun)
 if(u.moonSunDir.value.dot(moon)>-.35){
  // Ensure dramatic waxing gibbous (~82% lit) 3D terminator relief during deep night & twilight
  u.moonSunDir.value.set(moon.x+.58,moon.y+.24,moon.z+.42).normalize()
 }

 const e=sun.y
 const night=1-smooth(-.18,.06,e),day=smooth(.07,.42,e)
 u.night.value=night
 u.dusk.value=(1-day)*(1-night)
 for(const [key,prop] of [['zen','zen'],['hor','hor'],['sunCol','sun']])
  u[key].value.copy(palette.gold[prop]).lerp(palette.day[prop],day).lerp(palette.night[prop],night)

 const moonlit=night>.58
 return {
  night,day,moonlit,
  lightDir:moonlit?moon:sun,
  sunIntensity:moonlit?.92*smooth(.55,1,night):3.2*smooth(-.03,.32,e),
  hemiIntensity:1.18-.72*night,
  exposure:1.12-.04*night,
 }
}
