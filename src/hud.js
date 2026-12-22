// Clean Corner-Only Heading-Up Bengal Delta Navigation Radar minimap (showing wide Boro Nodi,
// Char islands, tributary Khal canals, Haor/Beel basin, Highway, Runway 36/18 ILS centerline & Rings).
const {sin,cos,PI,abs,max,min,hypot,round}=Math,tau=PI*2

export function createHud({radarCanvas,roadAt,riverX,khalZs=[],gates,L}){
 const rctx=radarCanvas.getContext('2d')
 let rw=0,rh=0,dpr=1,lastRadar=-1,wasRadarVis=false

 function resize(){
  dpr=min(window.devicePixelRatio||1,2.25)
  const rr=radarCanvas.getBoundingClientRect()
  rw=max(1,round(rr.width*dpr));rh=max(1,round(rr.height*dpr))
  if(radarCanvas.width!==rw||radarCanvas.height!==rh){radarCanvas.width=rw;radarCanvas.height=rh}
 }

 function drawRadar({pos,yaw,gate,free,clock,visible}){
  if(!visible||rw<20){
   if(wasRadarVis){rctx.clearRect(0,0,rw,rh);wasRadarVis=false}
   return
  }
  wasRadarVis=true
  if(abs(clock-lastRadar)<.055)return
  lastRadar=clock
  rctx.clearRect(0,0,rw,rh)
  const cx=rw*.5,cy=rh*.5,rad=min(rw,rh)*.5-2*dpr
  const wx=pos.x-L*round(pos.x/L),wz=pos.z-L*round(pos.z/L)
  const rwyDist=hypot(wx-865,wz+3350)
  const range=rwyDist<2200?2400:5400
  const m2px=rad/range

  rctx.save()
  rctx.beginPath();rctx.arc(cx,cy,rad,0,tau);rctx.clip()

  rctx.fillStyle='rgba(7,24,34,.68)'
  rctx.fillRect(0,0,rw,rh)
  rctx.strokeStyle='rgba(190,235,220,.14)'
  rctx.lineWidth=1*dpr
  rctx.beginPath();rctx.arc(cx,cy,rad*.5,0,tau);rctx.stroke()

  rctx.save()
  rctx.translate(cx,cy)
  rctx.rotate(yaw)
  const toMap=(tx,tz)=>[(tx-wx)*m2px,(tz-wz)*m2px]

  // 1. Tributary Khal Canals
  if(khalZs.length){
   rctx.strokeStyle='rgba(54,182,198,.42)'
   rctx.lineWidth=max(1.3*dpr,48*m2px)
   rctx.lineCap='round'
   for(const kz0 of khalZs){
    if(abs(kz0-wz)>range*1.3)continue
    rctx.beginPath()
    let firstK=true
    for(let x=-3200;x<=3200;x+=240){
     const kz=kz0+155*sin(x*tau/8192+kz0*.001)+58*sin(x*tau/2048)
     const [mx,mz]=toMap(x,kz)
     if(firstK){rctx.moveTo(mx,mz);firstK=false}else rctx.lineTo(mx,mz)
    }
    rctx.stroke()
   }
  }

  // 2. Wide Meandering Bangladeshi Boro Nodi
  if(riverX){
   rctx.strokeStyle='rgba(46,174,196,.56)'
   rctx.lineWidth=max(3.6*dpr,340*m2px)
   rctx.lineCap='round'
   rctx.beginPath()
   let firstR=true
   for(let z=wz-range*1.15;z<=wz+range*1.15;z+=240){
    const [mx,mz]=toMap(riverX(z),z)
    if(firstR){rctx.moveTo(mx,mz);firstR=false}else rctx.lineTo(mx,mz)
   }
   rctx.stroke()
  }

  // 3. Haor / Beel Wetland Basin
  const [lx,lz]=toMap(-350,-3350)
  rctx.fillStyle='rgba(40,158,186,.50)'
  rctx.strokeStyle='rgba(125,224,235,.46)'
  rctx.lineWidth=1*dpr
  rctx.beginPath()
  rctx.ellipse(lx,lz,1180*m2px,1420*m2px,0,0,tau)
  rctx.fill();rctx.stroke()

  // 4. Winding Delta Highway
  rctx.strokeStyle='rgba(235,204,145,.38)'
  rctx.lineWidth=1.4*dpr
  rctx.beginPath()
  let first=true
  for(let z=wz-range*1.15;z<=wz+range*1.15;z+=260){
   const [mx,mz]=toMap(roadAt(z),z)
   if(first){rctx.moveTo(mx,mz);first=false}else rctx.lineTo(mx,mz)
  }
  rctx.stroke()

  // 5. Runway 36 / 18 + Dashed ILS Extended Centerline
  const [rx1,rz1]=toMap(865,-2690)
  const [rx2,rz2]=toMap(865,-4010)
  const [ix1,iz1]=toMap(865,-900)
  const [ix2,iz2]=toMap(865,-5800)
  rctx.strokeStyle='rgba(115,248,186,.36)'
  rctx.lineWidth=1*dpr
  rctx.setLineDash([3*dpr,3*dpr])
  rctx.beginPath();rctx.moveTo(ix1,iz1);rctx.lineTo(ix2,iz2);rctx.stroke()
  rctx.setLineDash([])
  rctx.strokeStyle='#ffffff'
  rctx.lineWidth=max(2.6*dpr,58*m2px)
  rctx.lineCap='butt'
  rctx.beginPath();rctx.moveTo(rx1,rz1);rctx.lineTo(rx2,rz2);rctx.stroke()

  // 6. Golden Ring Route Waypoints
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

  // 7. Rotating North 'N' Bezel Indicator
  const na=-PI*.5+yaw
  const nx=cx+cos(na)*(rad-8*dpr),ny=cy+sin(na)*(rad-8*dpr)
  rctx.fillStyle='#ff8570'
  rctx.font=`bold ${round(9.5*dpr)}px system-ui,sans-serif`
  rctx.textAlign='center';rctx.textBaseline='middle'
  rctx.fillText('N',nx,ny)

  // 8. Center Aircraft Silhouette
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

 return {resize,drawRadar}
}
