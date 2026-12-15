// Vector Aviation Primary Flight Display (pitch ladder, bank arc, live velocity
// flight-path vector —○—, slip ball & runway ILS glideslope diamond) and
// live heading-up Alpine Navigation Radar minimap.
const {sin,cos,PI,abs,max,min,hypot,atan2,round}=Math,tau=PI*2
const clamp=(x,a=0,b=1)=>max(a,min(b,x))

export function createHud({pfdCanvas,radarCanvas,roadAt,gates,L}){
 const pctx=pfdCanvas.getContext('2d')
 const rctx=radarCanvas.getContext('2d')
 let pw=0,ph=0,rw=0,rh=0,dpr=1,lastRadar=-1,wasRadarVis=false

 function resize(){
  dpr=min(window.devicePixelRatio||1,2)
  const pr=pfdCanvas.getBoundingClientRect()
  pw=max(1,round(pr.width*dpr));ph=max(1,round(pr.height*dpr))
  if(pfdCanvas.width!==pw||pfdCanvas.height!==ph){pfdCanvas.width=pw;pfdCanvas.height=ph}
  const rr=radarCanvas.getBoundingClientRect()
  rw=max(1,round(rr.width*dpr));rh=max(1,round(rr.height*dpr))
  if(radarCanvas.width!==rw||radarCanvas.height!==rh){radarCanvas.width=rw;radarCanvas.height=rh}
 }

 function drawPfd({pitch,bank,yaw,gamma,beta,ias,agl,flaps,guard,pos,fov,underwater,visible}){
  pctx.clearRect(0,0,pw,ph)
  if(!visible||underwater||pw<20)return
  const cx=pw*.5,cy=ph*.5
  const pxPerRad=ph/((fov||56)*PI/180)
  const scale=min(pw,ph)/720

  pctx.save()
  pctx.lineCap='round';pctx.lineJoin='round'
  // Zero CPU software shadowBlur — crisp aviation vector contrast instead!

  // 1. Central Aircraft Boresight Reference (miniature gold-ivory wings)
  const bw=18*dpr*max(.75,scale)
  pctx.strokeStyle='rgba(255,232,168,.78)'
  pctx.lineWidth=2*dpr
  pctx.beginPath()
  pctx.moveTo(cx-bw*1.7,cy);pctx.lineTo(cx-bw*.55,cy);pctx.lineTo(cx-bw*.55,cy+bw*.28)
  pctx.moveTo(cx+bw*1.7,cy);pctx.lineTo(cx+bw*.55,cy);pctx.lineTo(cx+bw*.55,cy+bw*.28)
  pctx.stroke()

  // 2. Rotated Pitch Ladder & Artificial Horizon Tick Marks
  const ladderR=min(pw,ph)*.24
  pctx.save()
  pctx.translate(cx,cy)
  pctx.rotate(bank)
  // Clip pitch ladder to clean central window
  pctx.beginPath();pctx.arc(0,0,ladderR*1.22,0,tau);pctx.clip()

  pctx.font=`600 ${round(10*dpr)}px system-ui,sans-serif`
  pctx.fillStyle='rgba(232,247,255,.68)'
  pctx.textBaseline='middle'

  for(let deg=-20;deg<=20;deg+=5){
   if(deg===0){
    // Subtle horizon ticks
    const y0=pitch*pxPerRad
    if(abs(y0)<ladderR*1.2){
     pctx.strokeStyle='rgba(225,246,255,.45)'
     pctx.lineWidth=1.5*dpr
     pctx.setLineDash([])
     pctx.beginPath()
     pctx.moveTo(-ladderR*.78,y0);pctx.lineTo(-ladderR*.26,y0)
     pctx.moveTo( ladderR*.26,y0);pctx.lineTo( ladderR*.78,y0)
     pctx.stroke()
    }
    continue
   }
   const rad=deg*PI/180
   const y=(pitch-rad)*pxPerRad
   if(abs(y)>ladderR*1.08)continue
   const wBar=ladderR*(abs(deg)===10||abs(deg)===20?.46:.32)
   const gap=ladderR*.16
   const lip=(deg>0?1:-1)*5*dpr
   pctx.strokeStyle='rgba(225,246,255,.48)'
   pctx.lineWidth=1.4*dpr
   pctx.setLineDash(deg<0?[4*dpr,4*dpr]:[])
   pctx.beginPath()
   pctx.moveTo(-wBar,y+lip);pctx.lineTo(-wBar,y);pctx.lineTo(-gap,y)
   pctx.moveTo( wBar,y+lip);pctx.lineTo( wBar,y);pctx.lineTo( gap,y)
   pctx.stroke()
   if(abs(deg)%10===0){
    pctx.textAlign='right';pctx.fillText(abs(deg)+'',-wBar-5*dpr,y)
    pctx.textAlign='left'; pctx.fillText(abs(deg)+'', wBar+5*dpr,y)
   }
  }
  pctx.setLineDash([])
  pctx.restore()

  // 3. Top Bank Angle Scale Arc & Slip/Skid Coordinator Ball
  const arcR=min(pw,ph)*.275
  pctx.strokeStyle='rgba(225,246,255,.38)'
  pctx.lineWidth=1.4*dpr
  pctx.beginPath()
  pctx.arc(cx,cy,arcR,-PI*.5-PI/3,-PI*.5+PI/3)
  pctx.stroke()
  for(const deg of [-60,-45,-30,-20,-10,0,10,20,30,45,60]){
   const a=-PI*.5+deg*PI/180
   const len=(deg===0?9:abs(deg)%30===0?7:4.5)*dpr
   pctx.beginPath()
   pctx.moveTo(cx+cos(a)*arcR,cy+sin(a)*arcR)
   pctx.lineTo(cx+cos(a)*(arcR+len),cy+sin(a)*(arcR+len))
   pctx.stroke()
  }
  // Bank pointer triangle & slip bar
  const ba=-PI*.5+clamp(bank,-PI/2,PI/2)
  const px=cx+cos(ba)*(arcR-3*dpr),py=cy+sin(ba)*(arcR-3*dpr)
  pctx.save()
  pctx.translate(px,py);pctx.rotate(ba+PI*.5)
  pctx.fillStyle=guard>.2?'rgba(110,245,180,.92)':'rgba(255,248,225,.85)'
  pctx.beginPath()
  pctx.moveTo(0,0);pctx.lineTo(-5*dpr,9*dpr);pctx.lineTo(5*dpr,9*dpr);pctx.closePath();pctx.fill()
  // Slip/skid bar shifted by sideslip beta
  const slipX=clamp(-beta*95,-18,18)*dpr
  pctx.fillRect(-5*dpr+slipX,11.5*dpr,10*dpr,2.6*dpr)
  pctx.restore()

  // 4. Live Flight-Path Vector (—○— shows exact trajectory impact/glide point!)
  if(ias>8){
   const fpX=cx+clamp(-beta*pxPerRad*.7,-ladderR,ladderR)
   const fpY=cy+clamp((pitch-gamma)*pxPerRad,-ladderR*1.15,ladderR*1.15)
   const r=7.5*dpr
   pctx.strokeStyle=guard>.15?'rgba(110,255,190,.95)':'rgba(124,242,196,.88)'
   pctx.lineWidth=1.9*dpr
   pctx.beginPath();pctx.arc(fpX,fpY,r,0,tau);pctx.stroke()
   pctx.beginPath()
   pctx.moveTo(fpX-r*2.2,fpY);pctx.lineTo(fpX-r,fpY)
   pctx.moveTo(fpX+r,fpY);    pctx.lineTo(fpX+r*2.2,fpY)
   pctx.moveTo(fpX,fpY-r);    pctx.lineTo(fpX,fpY-r*1.85)
   pctx.stroke()
  }

  // 5. ILS Runway Localizer & 3.0° Glideslope Diamond when approaching Lakeshore Runway
  const wx=pos.x-L*round(pos.x/L),wz=pos.z-L*round(pos.z/L)
  const rwyDist=hypot(wx-865,wz+3350)
  if(rwyDist<6200&&agl<480&&agl>2){
   const fromSouth=wz>-3350
   const threshZ=fromSouth?-2855:-3845
   const dz=(wz-threshZ)*(fromSouth?1:-1)
   const hdgErr=atan2(sin(yaw-(fromSouth?0:PI)),cos(yaw-(fromSouth?0:PI)))
   if(dz>40&&abs(hdgErr)<.85){
    const locErr=clamp((wx-865)/85,-1,1)
    const gsDeg=atan2(pos.y-32.5,max(20,hypot(wx-865,dz)))*180/PI
    const gsErr=clamp((gsDeg-3.0)/1.4,-1,1)

    // Right-side vertical glideslope scale & diamond
    const gx=cx+ladderR*1.18,gh=54*dpr
    pctx.strokeStyle='rgba(255,255,255,.35)';pctx.lineWidth=1.3*dpr
    pctx.beginPath();pctx.moveTo(gx,cy-gh);pctx.lineTo(gx,cy+gh);pctx.stroke()
    pctx.beginPath();pctx.moveTo(gx-4*dpr,cy);pctx.lineTo(gx+4*dpr,cy);pctx.stroke()
    const dy=cy-gsErr*gh
    pctx.fillStyle=abs(gsErr)<.28?'#6effb8':'#ffd166'
    pctx.beginPath()
    pctx.moveTo(gx,dy-5*dpr);pctx.lineTo(gx+5*dpr,dy);pctx.lineTo(gx,dy+5*dpr);pctx.lineTo(gx-5*dpr,dy)
    pctx.closePath();pctx.fill()

    // Bottom horizontal localizer centerline scale & diamond
    const ly=cy+ladderR*1.14,lw=54*dpr
    pctx.beginPath();pctx.moveTo(cx-lw,ly);pctx.lineTo(cx+lw,ly);pctx.stroke()
    pctx.beginPath();pctx.moveTo(cx,ly-4*dpr);pctx.lineTo(cx,ly+4*dpr);pctx.stroke()
    const dx=cx-locErr*lw
    pctx.fillStyle=abs(locErr)<.22?'#6effb8':'#ffd166'
    pctx.beginPath()
    pctx.moveTo(dx,ly-5*dpr);pctx.lineTo(dx+5*dpr,ly);pctx.lineTo(dx,ly+5*dpr);pctx.lineTo(dx-5*dpr,ly)
    pctx.closePath();pctx.fill()
   }
  }
  pctx.restore()
 }

 function drawRadar({pos,yaw,gate,free,wind,clock,visible}){
  if(!visible||rw<20){
   if(wasRadarVis){rctx.clearRect(0,0,rw,rh);wasRadarVis=false}
   return
  }
  wasRadarVis=true
  if(abs(clock-lastRadar)<.045)return
  lastRadar=clock
  rctx.clearRect(0,0,rw,rh)
  const cx=rw*.5,cy=rh*.5,rad=min(rw,rh)*.5-2*dpr
  const wx=pos.x-L*round(pos.x/L),wz=pos.z-L*round(pos.z/L)
  const rwyDist=hypot(wx-865,wz+3350)
  // Auto-zoom radar on final approach!
  const range=rwyDist<2200?2400:5200
  const m2px=rad/range

  rctx.save()
  // Circular clip inside radar bezel
  rctx.beginPath();rctx.arc(cx,cy,rad,0,tau);rctx.clip()

  // Deep translucent alpine slate background + subtle range ring
  rctx.fillStyle='rgba(8,24,42,.62)'
  rctx.fillRect(0,0,rw,rh)
  rctx.strokeStyle='rgba(190,225,255,.14)'
  rctx.lineWidth=1*dpr
  rctx.beginPath();rctx.arc(cx,cy,rad*.5,0,tau);rctx.stroke()

  // Heading-up world-to-radar transform (forward = -Z maps to UP -Y on canvas!)
  rctx.save()
  rctx.translate(cx,cy)
  rctx.rotate(yaw)
  const toMap=(x,z)=>[(x-wx)*m2px,(z-wz)*m2px]

  // 1. Alpine Lake Silhouette (-350, -3350, rx=1250, rz=1500)
  const [lx,lz]=toMap(-350,-3350)
  rctx.fillStyle='rgba(42,168,196,.38)'
  rctx.strokeStyle='rgba(110,220,240,.45)'
  rctx.lineWidth=1.2*dpr
  rctx.beginPath()
  rctx.ellipse(lx,lz,1250*m2px,1500*m2px,0,0,tau)
  rctx.fill();rctx.stroke()

  // 2. Valley Highway Curve
  rctx.strokeStyle='rgba(220,226,235,.28)'
  rctx.lineWidth=1.5*dpr
  rctx.beginPath()
  let startedRoad=false
  for(let dz=-range*1.2;dz<=range*1.2;dz+=220){
   const sz=wz+dz,sx=roadAt(sz)
   const [mx,mz]=toMap(sx,sz)
   if(!startedRoad){rctx.moveTo(mx,mz);startedRoad=true}
   else rctx.lineTo(mx,mz)
  }
  rctx.stroke()

  // 3. Lakeshore Runway 36/18 + Extended Approach Centerlines
  const [rx0,rz0]=toMap(865,-3350)
  rctx.strokeStyle='rgba(110,255,184,.36)'
  rctx.lineWidth=1.2*dpr
  rctx.setLineDash([3*dpr,3*dpr])
  rctx.beginPath()
  rctx.moveTo(rx0,rz0-2100*m2px);rctx.lineTo(rx0,rz0+2100*m2px)
  rctx.stroke()
  rctx.setLineDash([])

  rctx.strokeStyle='#ffffff'
  rctx.lineWidth=max(2.6*dpr,58*m2px)
  rctx.beginPath()
  rctx.moveTo(rx0,rz0-660*m2px);rctx.lineTo(rx0,rz0+660*m2px)
  rctx.stroke()

  // 4. Golden Ring Route Waypoints
  if(!free&&gates){
   for(let i=gate;i<gates.length;i++){
    const g=gates[i]
    const [gx,gz]=toMap(g.x,g.z)
    if(i===gate){
     // Bearing line & clamped edge marker if outside radar range
     const gd=hypot(gx,gz)
     const clampR=min(gd,rad-7*dpr)
     const ux=gd>1?gx/gd:0,uz=gd>1?gz/gd:-1
     rctx.strokeStyle='rgba(255,216,108,.45)'
     rctx.lineWidth=1.2*dpr
     rctx.setLineDash([3*dpr,3*dpr])
     rctx.beginPath();rctx.moveTo(0,0);rctx.lineTo(ux*clampR,uz*clampR);rctx.stroke()
     rctx.setLineDash([])
     const pulse=3.6+sin(clock*5)*.9
     rctx.fillStyle='#ffd66b'
     rctx.beginPath();rctx.arc(ux*clampR,uz*clampR,pulse*dpr,0,tau);rctx.fill()
    }else if(hypot(gx,gz)<rad){
     rctx.fillStyle='rgba(255,216,108,.42)'
     rctx.beginPath();rctx.arc(gx,gz,2.2*dpr,0,tau);rctx.fill()
    }
   }
  }
  rctx.restore()

  // 5. Rotating North 'N' Bezel Indicator
  const na=-PI*.5+yaw
  const nx=cx+cos(na)*(rad-8*dpr),ny=cy+sin(na)*(rad-8*dpr)
  rctx.fillStyle='#ff8570'
  rctx.font=`bold ${round(9.5*dpr)}px system-ui,sans-serif`
  rctx.textAlign='center';rctx.textBaseline='middle'
  rctx.fillText('N',nx,ny)

  // 6. Center STOL Aircraft Silhouette (always pointing UP in heading-up mode)
  const s=5.5*dpr
  rctx.fillStyle='#ffffff'
  rctx.strokeStyle='rgba(10,25,42,.8)'
  rctx.lineWidth=1.2*dpr
  rctx.beginPath()
  rctx.moveTo(cx,cy-s*1.35)
  rctx.lineTo(cx+s*1.25,cy+s*.15)
  rctx.lineTo(cx+s*.28,cy+s*.15)
  rctx.lineTo(cx+s*.48,cy+s*1.05)
  rctx.lineTo(cx-s*.48,cy+s*1.05)
  rctx.lineTo(cx-s*.28,cy+s*.15)
  rctx.lineTo(cx-s*1.25,cy+s*.15)
  rctx.closePath()
  rctx.fill();rctx.stroke()

  // Outer glass rim
  rctx.strokeStyle='rgba(255,255,255,.32)'
  rctx.lineWidth=1.5*dpr
  rctx.beginPath();rctx.arc(cx,cy,rad-.5*dpr,0,tau);rctx.stroke()
  rctx.restore()
 }

 return {resize,drawPfd,drawRadar}
}
