// CloudyStorm v3.0 — Pure Rust WebAssembly + WebGL 2.0 Host Shell
// Zero Three.js • Zero CPU chunk meshing • Direct compiled Rust 3D Flight Engine!
import initWasm, { WasmCloudyStorm } from './wasm_pkg/cloudystorm.js'
import { createControls } from './input/controls.js'
import { createAudio } from './audio/audio.js'
import { ASSET_CACHE, assetUrl } from './core/installer.js'

const SPAWN_MAP = {
  canyon: 0,
  airport: 1,
  sundarbans: 2,
  city: 3,
  meghna: 4,
  coxs: 5,
}

const TERRAIN_LAYERS = [
  'tex/sand_diff.jpg',
  'tex/grass_diff.jpg',
  'tex/mud_diff.jpg',
  'tex/rock_diff.jpg',
  'tex/forest_diff.jpg',
  'tex/snow_diff.jpg',
  'tex/dirt_diff.jpg',
]

const LANDMARKS = [
  { name: 'CANYON', x: 10200, z: -2450, col: '#ffb85c' },
  { name: 'RWY36', x: 2600, z: -2500, col: '#ffffff' },
  { name: 'CITY', x: -1600, z: -3200, col: '#7ce2ff' },
  { name: 'BRIDGE', x: 120, z: 4800, col: '#ff6e6e' },
  { name: 'JUNGLE', x: -5200, z: 2200, col: '#6effb8' },
  { name: 'COXS', x: 5400, z: 7900, col: '#ffd984' },
]

const ordinal = (n) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`)

const el = (id) => document.getElementById(id)

async function fetchTextureBlob(relPath) {
  const url = assetUrl(relPath)
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(ASSET_CACHE)
      const hit = await cache.match(url, { ignoreSearch: true })
      if (hit && hit.ok) return await hit.blob()
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const clone = res.clone()
      cache.put(url, clone).catch(() => {})
      return await res.blob()
    } catch {
      // Fallback to direct fetch below
    }
  }
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${relPath}`)
  return await res.blob()
}

async function decodeBlobToRgba(blob, targetSize) {
  const objUrl = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise((resolve, reject) => {
      img.onload = resolve
      img.onerror = reject
      img.src = objUrl
    })
    const cvs = document.createElement('canvas')
    cvs.width = targetSize
    cvs.height = targetSize
    const ctx = cvs.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0, targetSize, targetSize)
    return new Uint8Array(ctx.getImageData(0, 0, targetSize, targetSize).data.buffer)
  } finally {
    URL.revokeObjectURL(objUrl)
  }
}

function detectInitialTier() {
  const coarse = matchMedia('(pointer: coarse)').matches
  const mem = navigator.deviceMemory || (coarse ? 4 : 8)
  const cores = navigator.hardwareConcurrency || 4
  if (coarse) {
    if (mem >= 8 && cores >= 8) return 2 // High
    if (mem >= 4) return 1               // Medium
    return 0                             // Low
  }
  return mem >= 8 && cores >= 8 ? 2 : 1
}

async function boot() {
  // Register offline PWA service worker on HTTPS production origins (avoids intercepting local dev/preview)
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
    navigator.serviceWorker.addEventListener('message', (ev) => {
      if (ev.data?.type === 'CS_SW_PING' && ev.ports?.[0]) {
        ev.ports[0].postMessage({ cache: 'cloudystorm-pwa-v24', playing: document.body.classList.contains('playing') })
      }
    })
  }

  const stage = el('stage')
  const hud = el('hud')
  const menu = el('menu')
  const statsEl = el('stats')
  const fpsEl = el('fps')
  const tipEl = el('tip')
  const thrPctEl = el('thrPct')
  const thrFillEl = el('thrFill')
  const racePill = el('racePill')
  const raceRankEl = el('raceRank')
  const raceJetsEl = el('raceJets')
  const bankLineEl = el('bankLine')
  const raceKtsEl = el('raceKts')
  const radarCanvas = el('radar')
  const radarCtx = radarCanvas?.getContext('2d')

  const installPct = el('installPct')
  const installEta = el('installEta')
  const loadProgress = el('loadProgress')
  const installMb = el('installMb')
  const loadNote = el('loadNote')

  let tipTimer = 0
  function showTip(msg, ms = 2300) {
    if (!tipEl || !msg) return
    tipEl.textContent = msg
    tipEl.hidden = false
    clearTimeout(tipTimer)
    tipTimer = setTimeout(() => { tipEl.hidden = true }, ms)
  }

  // Cap backing WebGL2 framebuffer DPR cleanly (Rust engine also enforces dynamic pixel budget)
  const computeCanvasSize = () => {
    const maxDpr = matchMedia('(pointer: coarse)').matches ? 1.5 : 1.75
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr)
    const w = Math.max(64, Math.round(window.innerWidth * dpr))
    const h = Math.max(64, Math.round(window.innerHeight * dpr))
    if (stage.width !== w || stage.height !== h) {
      stage.width = w
      stage.height = h
    }
    return { w, h }
  }

  const { w: initW, h: initH } = computeCanvasSize()
  const gl = stage.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
  })

  if (!gl) {
    if (installEta) installEta.textContent = 'WebGL 2.0 Required'
    if (loadNote) loadNote.textContent = 'Please enable hardware acceleration / WebGL2 in your browser.'
    return
  }

  const dbgExt = gl.getExtension('WEBGL_debug_renderer_info')
  const rawRenderer = String(
    (dbgExt && gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '',
  )
  const isSoftwareGl = /swiftshader|llvmpipe|software|basic render/i.test(rawRenderer)

  await initWasm()
  const initialTier = isSoftwareGl ? 0 : detectInitialTier()
  const engine = new WasmCloudyStorm(gl, initW, initH, initialTier)
  if (isSoftwareGl) {
    // Lock Low tier on CPU software WebGL so headless/fallback browsers stay responsive
    engine.action(5, 0)
  }
  // Start paused in scenic Golden Hour Canyon preview until user hits Play
  engine.action(8, 1)

  const gpuShort = (rawRenderer || engine.gpu_name() || 'WebGL2')
    .replace(/ANGLE \((.+)\)/, '$1')
    .split(',')[0]
    .trim()
    .slice(0, 26)

  if (installPct) installPct.textContent = '100%'
  if (installEta) installEta.textContent = `Rust WASM Ready • ${gpuShort}`
  if (loadProgress) loadProgress.value = 100
  if (loadNote) loadNote.textContent = 'Compiled Rust 3D Engine active — streaming 2K CC0 PBR layers…'

  const audio = createAudio()
  let playing = false
  let needsMenuFrame = true
  let lastMenuRenderMs = 0
  let lastTelemetry = null
  let hudMode = 0 // 0: Full, 1: Compact, 2: Clean Cinema
  let currentGas = 0.78
  let prevSurface = 0
  let regionLabel = engine.action(9, 0)
  let qualityLabel = engine.action(10, 0)
  if (el('qualityBtn')) el('qualityBtn').textContent = qualityLabel

  function setPlaying(next) {
    playing = !!next
    document.body.classList.toggle('playing', playing)
    if (menu) menu.hidden = playing
    if (hud) hud.hidden = !playing
    engine.action(8, playing ? 0 : 1)
    audio.setRunning(playing)
    if (playing) {
      el('fly').textContent = '▶ Resume Flight'
      showTip(`${regionLabel} • Pure Rust 3D Engine`)
    }
  }

  function syncAircraftUi(label) {
    const isJet = label.includes('Jet')
    if (el('aircraftBtn')) el('aircraftBtn').textContent = isJet ? 'Plane: Bengal Jet' : 'Plane: Bush STOL'
    if (el('jetQuick')) el('jetQuick').textContent = isJet ? '✈ STOL' : '⚡ JET'
    currentGas = isJet ? 0.78 : 0.72
    showTip(`Switched to ${label}`)
  }

  function handleSwitchAircraft() {
    syncAircraftUi(engine.action(1, 0))
  }

  function handleCycleCamera() {
    controls.resetOrbit()
    showTip(engine.action(2, 0))
  }

  function handleCycleTime() {
    const lbl = engine.action(3, 0)
    if (el('lightBtn')) el('lightBtn').textContent = lbl
    showTip(`Lighting: ${lbl}`)
  }

  function handleCycleWeather() {
    const lbl = engine.action(4, 0)
    if (el('weatherBtn')) el('weatherBtn').textContent = lbl
    showTip(`Weather: ${lbl}`)
  }

  function handleCycleQuality() {
    qualityLabel = engine.action(5, 0)
    if (el('qualityBtn')) el('qualityBtn').textContent = qualityLabel
    showTip(`Graphics Quality: ${qualityLabel}`)
  }

  function handleToggleAssist() {
    const lbl = engine.action(6, 0)
    const on = lbl.includes('On')
    const btn = el('assistBtn')
    if (btn) {
      btn.textContent = lbl
      btn.classList.toggle('on', on)
      btn.setAttribute('aria-pressed', String(on))
    }
    showTip(lbl)
  }

  function handleToggleRaceMode() {
    const lbl = engine.action(7, 0)
    const isRace = lbl.includes('Race')
    const btn = el('modeBtn')
    if (btn) {
      btn.textContent = isRace ? '6-Jet Canyon Race' : 'Wingman Free Flight'
      btn.classList.toggle('on', isRace)
      btn.setAttribute('aria-pressed', String(isRace))
    }
    showTip(lbl)
  }

  function handleCycleHud() {
    hudMode = (hudMode + 1) % 3
    const names = ['HUD: Full', 'HUD: Mini', 'HUD: Clean']
    if (el('clean')) el('clean').textContent = names[hudMode]
    if (statsEl) {
      statsEl.hidden = hudMode === 2
      statsEl.classList.toggle('min', hudMode === 1)
    }
    if (el('radarWrap')) el('radarWrap').hidden = hudMode !== 0
    if (racePill) racePill.hidden = hudMode === 2
    if (el('rightDock')) el('rightDock').hidden = hudMode === 2
  }

  function handleToggleMute() {
    const muted = audio.toggleMute()
    const btn = el('sound')
    if (btn) {
      btn.textContent = muted ? '✕' : '♪'
      btn.setAttribute('aria-pressed', String(!muted))
      btn.classList.toggle('on', !muted)
    }
    showTip(muted ? 'Sound Muted' : 'Sound Active')
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {})
    } else {
      document.exitFullscreen?.().catch(() => {})
    }
  }

  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement
    for (const id of ['fs', 'fsMenu']) {
      const b = el(id)
      if (b) {
        b.classList.toggle('on', on)
        b.setAttribute('aria-pressed', String(on))
      }
    }
  })

  const controls = createControls({
    onToggleFlaps: (on) => {
      audio.flapSound(on)
      showTip(on ? 'Flaps Deployed (STOL High-Lift)' : 'Flaps Retracted')
    },
    onSwitchAircraft: handleSwitchAircraft,
    onCycleCamera: handleCycleCamera,
    onCycleWeather: handleCycleWeather,
    onCycleTime: handleCycleTime,
    onCycleHud: handleCycleHud,
    onTogglePause: () => setPlaying(!playing),
    onToggleMute: handleToggleMute,
  })
  controls.bindDom()

  // Bind UI buttons
  el('fly')?.addEventListener('click', () => setPlaying(true))
  el('pause')?.addEventListener('click', () => setPlaying(false))
  el('aircraftBtn')?.addEventListener('click', handleSwitchAircraft)
  el('jetQuick')?.addEventListener('click', handleSwitchAircraft)
  el('modeBtn')?.addEventListener('click', handleToggleRaceMode)
  racePill?.addEventListener('click', handleToggleRaceMode)
  el('lightBtn')?.addEventListener('click', handleCycleTime)
  el('daynight')?.addEventListener('click', handleCycleTime)
  el('weatherBtn')?.addEventListener('click', handleCycleWeather)
  el('wbtn')?.addEventListener('click', handleCycleWeather)
  el('assistBtn')?.addEventListener('click', handleToggleAssist)
  el('qualityBtn')?.addEventListener('click', handleCycleQuality)
  el('camera')?.addEventListener('click', handleCycleCamera)
  el('clean')?.addEventListener('click', handleCycleHud)
  el('sound')?.addEventListener('click', handleToggleMute)
  el('fs')?.addEventListener('click', toggleFullscreen)
  el('fsMenu')?.addEventListener('click', toggleFullscreen)

  document.querySelectorAll('[data-spawn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-spawn')
      const idx = SPAWN_MAP[key] ?? 0
      const msg = engine.action(0, idx)
      regionLabel = engine.action(9, 0)
      currentGas = idx === 1 ? 0.82 : 0.80
      setPlaying(true)
      showTip(msg)
    })
  })

  window.addEventListener('resize', () => {
    const { w, h } = computeCanvasSize()
    engine.resize(w, h)
    needsMenuFrame = true
  })

  // Stream all 8 real CC0 PBR textures concurrently without blocking 60/120 FPS gameplay!
  ;(async () => {
    const texSize = isSoftwareGl || matchMedia('(pointer: coarse)').matches ? 512 : 1024
    let loaded = 0
    const total = TERRAIN_LAYERS.length + 1
    await Promise.all([
      ...TERRAIN_LAYERS.map(async (relPath, i) => {
        try {
          const blob = await fetchTextureBlob(relPath)
          const rgba = await decodeBlobToRgba(blob, texSize)
          engine.upload_terrain_layer(i, texSize, rgba)
          needsMenuFrame = true
          loaded++
          if (loadNote) loadNote.textContent = `Streamed ${loaded}/${total} PBR terrain layers (${texSize}px SRGB8)…`
        } catch {
          // Procedural fallback layer stays active seamlessly
        }
      }),
      (async () => {
        try {
          const blob = await fetchTextureBlob('tex/waternormals.jpg')
          const rgba = await decodeBlobToRgba(blob, 512)
          engine.upload_water_normal(512, rgba)
          needsMenuFrame = true
          loaded++
        } catch {
          // Procedural water normal stays active
        }
      })(),
    ])
    if (installMb) installMb.textContent = `Pure Rust 3D Core • ${loaded}/${total} CC0 PBR Layers Active`
    if (loadNote) loadNote.textContent = 'Offline-cached in cloudystorm-assets-v1 • Ready for Mach 1.4 flight.'
  })()

  window.__cloudystorm = {
    engine,
    setPlaying,
    isPlaying: () => playing,
    getTelemetry: () => lastTelemetry,
    renderOnce: () => {
      lastTelemetry = engine.step_and_render(0.016, 0, 0, 0, currentGas, 0)
      return lastTelemetry
    },
  }

  function drawRadar(px, pz, headingDeg) {
    if (!radarCtx || !radarCanvas || el('radarWrap')?.hidden) return
    const size = 118
    if (radarCanvas.width !== size) {
      radarCanvas.width = size
      radarCanvas.height = size
    }
    const cx = size * 0.5
    const cy = size * 0.5
    const rad = size * 0.47
    radarCtx.clearRect(0, 0, size, size)

    radarCtx.fillStyle = 'rgba(6, 20, 36, 0.74)'
    radarCtx.beginPath()
    radarCtx.arc(cx, cy, rad, 0, Math.PI * 2)
    radarCtx.fill()

    radarCtx.strokeStyle = 'rgba(135, 214, 255, 0.28)'
    radarCtx.lineWidth = 1.2
    radarCtx.stroke()
    radarCtx.beginPath()
    radarCtx.arc(cx, cy, rad * 0.52, 0, Math.PI * 2)
    radarCtx.stroke()

    const hRad = (headingDeg * Math.PI) / 180
    const ch = Math.cos(hRad)
    const sh = Math.sin(hRad)
    const rangeM = 13500

    // North cardinal indicator
    const nx = cx - sh * (rad - 8)
    const ny = cy - ch * (rad - 8)
    radarCtx.fillStyle = '#ff7b6b'
    radarCtx.font = '700 9px system-ui, sans-serif'
    radarCtx.textAlign = 'center'
    radarCtx.textBaseline = 'middle'
    radarCtx.fillText('N', nx, ny)

    for (const lm of LANDMARKS) {
      const dx = (lm.x - px) / rangeM
      const dz = (lm.z - pz) / rangeM
      // Rotate world delta (East=+X, South=+Z) into heading-up cockpit frame
      const rx = dx * ch + dz * sh
      const ry = -dx * sh + dz * ch
      const d = Math.hypot(rx, ry)
      const clamped = d > 0.86 ? 0.86 / d : 1
      const sx = cx + rx * clamped * rad
      const sy = cy + ry * clamped * rad

      radarCtx.fillStyle = lm.col
      radarCtx.beginPath()
      radarCtx.arc(sx, sy, 2.7, 0, Math.PI * 2)
      radarCtx.fill()
      if (d < 0.92) {
        radarCtx.font = '700 7.5px system-ui, sans-serif'
        radarCtx.fillText(lm.name, sx, sy - 6)
      }
    }

    // Player jet icon at center
    radarCtx.fillStyle = '#6effb8'
    radarCtx.beginPath()
    radarCtx.moveTo(cx, cy - 6)
    radarCtx.lineTo(cx + 4.5, cy + 5)
    radarCtx.lineTo(cx, cy + 2.5)
    radarCtx.lineTo(cx - 4.5, cy + 5)
    radarCtx.closePath()
    radarCtx.fill()
  }

  let lastTs = performance.now()
  let lastSwRenderMs = 0
  let hudTick = 0

  function frame(now) {
    requestAnimationFrame(frame)
    if (document.hidden) {
      lastTs = now
      return
    }

    if (!playing) {
      const menuInterval = isSoftwareGl ? 850 : 80
      if (!needsMenuFrame && now - lastMenuRenderMs < menuInterval) return
      needsMenuFrame = false
      lastMenuRenderMs = now
      lastTs = now
      lastTelemetry = engine.step_and_render(0.016, 0, 0, 0, currentGas, 0)
      return
    }

    // On CPU software WebGL fallback (SwiftShader), pace frames so main thread & compositor stay responsive
    if (isSoftwareGl && now - lastSwRenderMs < 135) return
    lastSwRenderMs = now

    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000))
    lastTs = now

    const inp = controls.sample(dt, currentGas)
    currentGas = inp.gas
    const flags = (inp.boost ? 1 : 0) | (inp.brake ? 2 : 0) | (inp.flaps ? 4 : 0)

    const t = engine.step_and_render(dt, inp.pitch, inp.roll, inp.yaw, inp.gas, flags)
    lastTelemetry = t
    if (!t || t.length < 16) return

    const kmh = t[0]
    const kts = t[1]
    const altM = t[2]
    const mach = t[3]
    const thrPct = t[4]
    const gLoad = t[5]
    const bankDeg = t[6]
    const headingDeg = t[8]
    const fps = t[9]
    const rank = Math.max(1, Math.min(6, Math.round(t[10])))
    const raceMode = t[11] > 0.5
    const isJet = t[12] < 0.5
    const px = t[13]
    const pz = t[14]
    const surface = Math.round(t[15])

    // Audio & haptic feedback
    if ((surface === 1 || surface === 2) && prevSurface === 0) {
      audio.touchdown(2.0, surface === 2)
      controls.vibrate(surface === 2 ? [14, 24, 18] : 22)
    }
    if (surface === 3) audio.stallBeep()
    prevSurface = surface

    audio.update({
      gas: inp.gas,
      boost: inp.boost,
      ias: kmh / 3.6,
      gload: gLoad,
      stall: surface === 3 ? 0.8 : 0,
      onGround: surface === 1 || surface === 2,
      onWater: surface === 2,
      underwater: false,
      rain: 0,
    })

    // Smooth bank attitude SVG line every frame
    if (bankLineEl) {
      bankLineEl.setAttribute('transform', `rotate(${(-bankDeg).toFixed(1)})`)
    }

    // Throttle DOM HUD updates to ~15 Hz so browser layout spends ~0.0 ms/frame!
    hudTick++
    if ((hudTick & 3) !== 0) return

    if ((hudTick & 31) === 0) {
      regionLabel = engine.action(9, 0)
      qualityLabel = engine.action(10, 0)
      if (el('qualityBtn')) el('qualityBtn').textContent = qualityLabel
    }

    const boostOn = thrPct > 101
    if (thrPctEl) {
      thrPctEl.textContent = boostOn ? 'MAX' : `${Math.round(thrPct)}%`
      thrPctEl.classList.toggle('bst', boostOn)
    }
    if (thrFillEl) {
      thrFillEl.style.height = `${Math.min(100, Math.round(thrPct))}%`
      thrFillEl.classList.toggle('bst', boostOn)
    }

    if (fpsEl) {
      fpsEl.textContent = `${Math.round(fps)} FPS • Rust WASM`
    }

    if (raceRankEl) {
      raceRankEl.textContent = raceMode ? ordinal(rank) : (isJet ? `M ${mach.toFixed(2)}` : 'STOL')
    }
    if (raceJetsEl) {
      const leadSlot = Math.max(1, Math.min(6, 7 - rank))
      let icons = ''
      for (let i = 1; i <= 6; i++) {
        icons += i === leadSlot ? '<b>✈</b>' : '<span>✈</span>'
      }
      raceJetsEl.innerHTML = icons
    }
    if (raceKtsEl) {
      raceKtsEl.innerHTML = `${Math.round(kts)} <small>knots</small>`
    }

    if (statsEl && !statsEl.hidden) {
      const badge = surface === 2
        ? '<b class="pill ok">WATER</b>'
        : surface === 1
          ? '<b class="pill ok">RUNWAY</b>'
          : surface === 3
            ? ' <em>STALL</em>'
            : mach >= 0.96
              ? `<b class="pill">MACH ${mach.toFixed(2)}</b>`
              : `<b class="pill">${gLoad.toFixed(1)}G</b>`

      if (hudMode === 1) {
        statsEl.innerHTML = `${Math.round(kmh)} <span>KM/H</span> • ${Math.round(altM)} <span>M</span> ${badge}`
      } else {
        statsEl.innerHTML =
          `${Math.round(kmh)} <span>KM/H</span> &nbsp; ${Math.round(altM)} <span>M</span> &nbsp; ${String(Math.round(headingDeg)).padStart(3, '0')}° ${badge}` +
          `<small class="nav">${regionLabel}</small>`
      }
    }

    drawRadar(px, pz, headingDeg)
  }

  requestAnimationFrame(frame)
}

boot().catch((err) => {
  console.error('CloudyStorm Rust WASM boot failed:', err)
  const note = document.getElementById('loadNote')
  if (note) note.textContent = `Engine init error: ${err?.message || err}`
})
