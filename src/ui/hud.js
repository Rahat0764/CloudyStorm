// Flight Telemetry HUD & Heading-Up Cartographic Bengal Minimap Radar:
// Pre-bakes the organized Bengal Delta map (Bay of Bengal, Sundarbans, Meghna River,
// Cox's Bazar, Hill Tracts, Kaptai Lake, Tea Gardens, Haor, Villages & Airport)
// onto an offscreen canvas so per-frame heading-up radar rendering is < 0.1 ms!
import { height, MAP_HALF, AIRPORT, REGIONS, villages, regionName } from '../world/map.js'

const MAP_IMG_N = 256
const MAP_EXT = MAP_HALF * 1.08

function bakeMapCanvas() {
  const c = document.createElement('canvas')
  c.width = c.height = MAP_IMG_N
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(MAP_IMG_N, MAP_IMG_N)
  const d = img.data
  for (let j = 0; j < MAP_IMG_N; j++) {
    const z = ((j + 0.5) / MAP_IMG_N * 2 - 1) * MAP_EXT
    for (let i = 0; i < MAP_IMG_N; i++) {
      const x = ((i + 0.5) / MAP_IMG_N * 2 - 1) * MAP_EXT
      const h = height(x, z)
      let r, g, b
      if (h < 0) {
        const dp = Math.min(1, -h / 45)
        r = 18 * (1 - dp) + 7
        g = 112 * (1 - dp) + 38
        b = 168 * (1 - dp) + 78
      } else if (h < 2.2) {
        r = 198; g = 182; b = 128
      } else if (h < 35) {
        r = 46; g = 122; b = 54
      } else if (h < 280) {
        r = 34 + h * 0.16; g = 98; b = 42
      } else {
        r = 112; g = 102; b = 84
      }
      const k = (j * MAP_IMG_N + i) * 4
      d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = 235
    }
  }
  ctx.putImageData(img, 0, 0)

  // Draw village dots
  ctx.fillStyle = '#ff9f68'
  for (const v of villages()) {
    const px = (v.x / MAP_EXT * 0.5 + 0.5) * MAP_IMG_N
    const pz = (v.z / MAP_EXT * 0.5 + 0.5) * MAP_IMG_N
    ctx.fillRect(px - 1, pz - 1, 2.2, 2.2)
  }

  // Draw Airport Runway 36/18 strip
  const ax = (AIRPORT.x / MAP_EXT * 0.5 + 0.5) * MAP_IMG_N
  const az = (AIRPORT.z / MAP_EXT * 0.5 + 0.5) * MAP_IMG_N
  const rLen = (AIRPORT.runway.length / (MAP_EXT * 2)) * MAP_IMG_N
  ctx.strokeStyle = '#fff59d'
  ctx.lineWidth = 2.4
  ctx.beginPath()
  ctx.moveTo(ax, az - rLen * 0.5)
  ctx.lineTo(ax, az + rLen * 0.5)
  ctx.stroke()
  return c
}

export function createHud({ radarCanvas }) {
  const mapBitmap = bakeMapCanvas()
  const ctx = radarCanvas.getContext('2d')
  const statsEl = document.getElementById('stats')
  const fpsEl = document.getElementById('fps')
  const thrFill = document.getElementById('thrFill')
  const thrPct = document.getElementById('thrPct')
  const tipEl = document.getElementById('tip')

  let hudMode = 0 // 0: Full, 1: Minimal, 2: Off
  const HUD_NAMES = ['HUD: Full', 'HUD: Min', 'HUD: Off']
  let tipTimer = 0

  function showTip(text, sec = 2.6) {
    if (!tipEl) return
    tipEl.textContent = text
    tipEl.hidden = false
    tipTimer = sec
  }

  function cycleHudMode() {
    hudMode = (hudMode + 1) % 3
    const btn = document.getElementById('clean')
    if (btn) btn.textContent = HUD_NAMES[hudMode]
    if (statsEl) {
      statsEl.hidden = hudMode === 2
      statsEl.classList.toggle('min', hudMode === 1)
    }
    const rw = document.getElementById('radarWrap')
    if (rw) rw.hidden = hudMode !== 0
    document.querySelectorAll('.edgeHud').forEach(el => el.classList.toggle('cinema', hudMode === 2))
    return HUD_NAMES[hudMode]
  }

  const SHORT_LABELS = [
    { name: 'BAY', x: -2000, z: 12000 },
    { name: 'SUNDARBANS', x: -9200, z: 5800 },
    { name: "COX'S", x: 9000, z: 7500 },
    { name: 'HILLS', x: 11200, z: -1200 },
    { name: 'KAPTAI', x: 12500, z: -4200 },
    { name: 'TEA', x: 6500, z: -11500 },
    { name: 'HAOR', x: -9500, z: -10200 },
    { name: 'AIRPORT', x: AIRPORT.x, z: AIRPORT.z },
  ]
  void REGIONS

  function drawRadar(flight, nextGatePos) {
    if (hudMode !== 0 || !radarCanvas) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const cssW = radarCanvas.clientWidth || 116
    const w = Math.round(cssW * dpr)
    if (radarCanvas.width !== w || radarCanvas.height !== w) {
      radarCanvas.width = radarCanvas.height = w
    }
    const r = w * 0.5
    ctx.save()
    ctx.clearRect(0, 0, w, w)

    // Circular clip
    ctx.beginPath()
    ctx.arc(r, r, r - 1.5, 0, Math.PI * 2)
    ctx.clip()

    ctx.fillStyle = '#0a2d48'
    ctx.fillRect(0, 0, w, w)

    // Radar zoom covers ~8.5 km radius around aircraft
    const rangeM = 8800
    const pxPerM = r / rangeM
    const mapWorldSize = MAP_EXT * 2
    const mapDrawSize = mapWorldSize * pxPerM

    ctx.save()
    ctx.translate(r, r)
    ctx.rotate(flight.yaw) // heading-up!
    const offX = (-MAP_EXT - flight.pos.x) * pxPerM
    const offZ = (-MAP_EXT - flight.pos.z) * pxPerM
    ctx.drawImage(mapBitmap, offX, offZ, mapDrawSize, mapDrawSize)
    ctx.restore()

    // Draw upright region short labels inside radar
    ctx.font = `700 ${Math.round(8.5 * dpr)}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const cY = Math.cos(flight.yaw), sY = Math.sin(flight.yaw)
    for (const lb of SHORT_LABELS) {
      const dx = (lb.x - flight.pos.x) * pxPerM
      const dz = (lb.z - flight.pos.z) * pxPerM
      const sx = r + (dx * cY - dz * sY)
      const sy = r + (dx * sY + dz * cY)
      if (Math.hypot(sx - r, sy - r) < r * 0.80) {
        ctx.fillStyle = 'rgba(3,14,26,0.72)'
        ctx.fillText(lb.name, sx + 0.8, sy + 0.8)
        ctx.fillStyle = lb.name === 'AIRPORT' ? '#ffe57f' : '#d8f1ff'
        ctx.fillText(lb.name, sx, sy)
      }
    }

    // Active Ring Route target marker
    if (nextGatePos) {
      const dx = (nextGatePos.x - flight.pos.x) * pxPerM
      const dz = (nextGatePos.z - flight.pos.z) * pxPerM
      let rx = dx * cY - dz * sY
      let ry = dx * sY + dz * cY
      const dist = Math.hypot(rx, ry)
      if (dist > r * 0.84) { rx = (rx / dist) * r * 0.84; ry = (ry / dist) * r * 0.84 }
      ctx.fillStyle = '#6effb8'
      ctx.beginPath()
      ctx.arc(r + rx, r + ry, 4 * dpr, 0, Math.PI * 2)
      ctx.fill()
    }

    // Compass North 'N' indicator on rim
    const nx = r - Math.sin(flight.yaw) * (r - 10 * dpr)
    const ny = r - Math.cos(flight.yaw) * (r - 10 * dpr)
    ctx.fillStyle = '#ff7668'
    ctx.font = `800 ${Math.round(9.5 * dpr)}px system-ui, sans-serif`
    ctx.fillText('N', nx, ny)

    // Center aircraft chevron
    ctx.strokeStyle = '#ffffff'
    ctx.fillStyle = '#7dffbe'
    ctx.lineWidth = 1.6 * dpr
    ctx.beginPath()
    ctx.moveTo(r, r - 6.5 * dpr)
    ctx.lineTo(r + 5 * dpr, r + 5.5 * dpr)
    ctx.lineTo(r, r + 2.8 * dpr)
    ctx.lineTo(r - 5 * dpr, r + 5.5 * dpr)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    // Outer glass bezel
    ctx.strokeStyle = 'rgba(180,228,255,0.48)'
    ctx.lineWidth = 2 * dpr
    ctx.beginPath()
    ctx.arc(r, r, r - 1.5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  let uiTimer = 0
  let radarTimer = 1
  function update(dt, flight, quality, backend, nextGatePos) {
    if (tipTimer > 0) {
      tipTimer -= dt
      if (tipTimer <= 0 && tipEl) tipEl.hidden = true
    }

    radarTimer += dt
    if (radarTimer >= 0.05) {
      radarTimer = 0
      drawRadar(flight, nextGatePos)
    }

    // Throttle HUD update
    const pct = flight.boostActive ? 110 : Math.round(flight.gas * 100)
    if (thrFill) {
      thrFill.style.height = `${Math.min(100, pct)}%`
      thrFill.classList.toggle('bst', flight.boostActive)
    }
    if (thrPct) {
      thrPct.textContent = flight.boostActive ? 'MAX' : `${pct}%`
      thrPct.classList.toggle('bst', flight.boostActive)
    }

    uiTimer += dt
    if (uiTimer < 0.08) return
    uiTimer = 0

    if (fpsEl) {
      fpsEl.textContent = `${Math.round(quality.fps)} FPS • ${backend}`
    }

    if (statsEl && hudMode !== 2) {
      const kmh = Math.round(flight.tas * 3.6)
      const alt = Math.max(0, Math.round(flight.pos.y))
      const mach = flight.tas / 340
      const acLabel = flight.profile.isJet ? 'JET' : 'STOL'
      const stateTag = flight.onWater
        ? '<b class="pill ok">WATER</b>'
        : flight.onGround
          ? '<b class="pill ok">RUNWAY</b>'
          : flight.boostActive
            ? `<b class="pill">${flight.profile.isJet ? 'AFTERBURNER' : 'BOOST'}</b>`
            : (flight.flapPos > 0.3 ? '<b class="pill">FLAPS</b>' : '')

      if (hudMode === 1) {
        statsEl.innerHTML = `${kmh} <span>KM/H</span> · ${alt} <span>M</span> <b class="pill">${acLabel}</b>`
      } else {
        const reg = regionName(flight.pos.x, flight.pos.z)
        const apDist = (Math.hypot(flight.pos.x - AIRPORT.x, flight.pos.z - AIRPORT.z) / 1000).toFixed(1)
        const machStr = flight.profile.isJet && mach > 0.45 ? ` · M${mach.toFixed(2)}` : ''
        const stallWarn = flight.stall > 0.45 ? ' <em>STALL</em>' : ''
        statsEl.innerHTML =
          `${kmh} <span>KM/H${machStr}</span> &nbsp; ${alt} <span>M</span> <b class="pill">${acLabel}</b>${stateTag}${stallWarn}` +
          `<small class="nav">${reg} · RWY ${apDist} km</small>`
      }
    }
  }

  return { showTip, cycleHudMode, update }
}
