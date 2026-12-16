// Clean Heading-Up Alpine Navigation Radar minimap (showing Lake, Winding Alpine River,
// Valley Highway, Runway 36/18 ILS approach centerline, and Golden Ring waypoints).
// Center-screen gyro pitch ladder removed for an unobstructed panoramic flight view!
const {sin,cos,PI,abs,max,min,hypot,round}=Math,tau=PI*2

export function createHud({pfdCanvas,radarCanvas,roadAt,riverX,gates,L}){
 const pctx=pfdCanvas?.getContext?.('2d')
 const rctx=radarCanvas.getContext('2d')
 let pw=0,ph=0,rw=0,rh=0,dpr=1,lastRadar=-1,wasRadarVis=false

 function resize(){
  dpr=min(window.devicePixelRatio||1,2.5)
  if(pfdCanvas){
   const pr=pfdCanvas.getBoundingClientRect()
   pw=max(1,round(pr.width*dpr));ph=max(1,round(pr.height*dpr))
   if(pfdCanvas.width!==pw||pfdCanvas.height!==ph){pfdCanvas.width=pw;pfdCanvas.height=ph}
   pctx?.clearRect(0,0,pw,ph)
  }
  const rr=radarCanvas.getBoundingClientRect()
  rw=max(1,round(rr.width*dpr));rh=max(1,round(rr.height*dpr))
  if(radarCanvas.width!==rw||radarCanvas.height!==rh){radarCanvas.width=rw;radarCanvas.height=rh}
 }

 function drawPfd(){
  // Center gyro HUD intentionally disabled for an unobstructed view
  if(pctx&&pw>0)pctx.clearRect(0,0,pw,ph)
 }

 function drawRadar({pos,yaw,gate,free,clock,visible}){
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
  const range=rwyDist<2200?2400:5400
  const m2px=rad/range

  rctx.save()
  rctx.beginPath();rctx.arc(cx,cy,rad,0,tau);rctx.clip()

  rctx.fillStyle='rgba(7,22,39,.66)'
  rctx.fillRect(0,0,rw,rh)
  rctx.strokeStyle='rgba(190,225,255,.14)'
  rctx.lineWidth=1*dpr
  rctx.beginPath();rctx.arc(cx,cy,rad*.5,0,tau);rctx.stroke()

  rctx.save()
  rctx.translate(cx,cy)
  rctx.rotate(yaw)
  const toMap=(x,z)=>[(x-wx)*m2px,(z-wz)*m2px]

  // 1. Winding Alpine River Curve
  if(riverX){
   rctx.strokeStyle='rgba(48,188,216,.52)'
   rctx.lineWidth=max(2.4*dpr,105*m2px)
   rctx.lineCap='round'
   rctx.beginPath()
   let startedRiver=false
   for(let dz=-range*1.25;dz<=range*1.25;dz+=200){
    const sz=wz+dz,sx=riverX(sz)
    const [mx,mz]=toMap(sx,sz)
    if(!startedRiver){rctx.moveTo(mx,mz);startedRiver=true}
    else rctx.lineTo(mx,mz)
   }
   rctx.stroke()
  }

  // 2. Alpine Lake Silhouette
  const [lx,lz]=toMap(-350,-3350)
  rctx.fillStyle='rgba(42,175,204,.46)'
  rctx.strokeStyle='rgba(118,228,248,.48)'
  rctx.lineWidth=1.2*dpr
  rctx.beginPath()
  rctx.ellipse(lx,lz,1250*m2px,1500*m2px,0,0,tau)
  rctx.fill();rctx.stroke()

  // 3. Valley Highway Curve
  rctx.strokeStyle='rgba(224,230,240,.32)'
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

  // 4. Lakeshore Runway 36/18 + Extended Approach Centerlines
  const [rx0,rz0]=toMap(865,-3350)
  rctx.strokeStyle='rgba(110,255,184,.38)'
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

  // 5. Golden Ring Route Waypoints
  if(!free&&gates){
   for(let i=gate;i<gates.length;i++){
    const g=gates[i]
    const [gx,gz]=toMap(g.x,g.z)
    if(i===gate){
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

  // 6. Rotating North 'N' Bezel Indicator
  const na=-PI*.5+yaw
  const nx=cx+cos(na)*(rad-8*dpr),ny=cy+sin(na)*(rad-8*dpr)
  rctx.fillStyle='#ff8570'
  rctx.font=`bold ${round(9.5*dpr)}px system-ui,sans-serif`
  rctx.textAlign='center';rctx.textBaseline='middle'
  rctx.fillText('N',nx,ny)

  // 7. Center Aircraft Silhouette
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

  rctx.strokeStyle='rgba(255,255,255,.32)'
  rctx.lineWidth=1.5*dpr
  rctx.beginPath();rctx.arc(cx,cy,rad-.5*dpr,0,tau);rctx.stroke()
  rctx.restore()
 }

 return {resize,drawPfd,drawRadar}
}
