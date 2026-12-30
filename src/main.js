// CloudyStorm v2 — Main modular orchestrator.
// - Immediate boot (< 80 ms): wires Fullscreen (with mobile landscape lock), Audio,
//   Settings, Touch Customizer, and a zero-download live 3D procedural Bengal sky
//   & Bush STOL showroom backdrop before any heavy 86.4 MB asset download starts!
// - Persistent Browser Installer (`Install` -> `%`, `MB`, `Remaining MB`, `Speed` & `ETA`
//   -> `Cache Storage` -> `Play`): once installed, assets stay saved in the browser
//   permanently and future visits unlock `▶ Play` right away!
// - Substep-interpolated 100 Hz rigid-body physics + aircraft-anchored zero-jitter chase camera.
import * as THREE from 'three/webgpu'
import { SkyMesh } from 'three/addons/objects/SkyMesh.js'
import { createQuality } from './core/quality.js'
import { createRenderer } from './core/renderer.js'
import {
  checkInstallStatus, installGameAssets, formatMB, formatSpeed, formatEta, TOTAL_ASSET_BYTES,
} from './core/installer.js'
import {
  isNativeApk, nativeCpuCores, nativeRefreshHz, nativeGameModeLabel,
  nativeGpuApiInfo, nativeSetGameplayState, nativeReportFrameNs,
} from './core/native.js'
import { height, AIRPORT, riverX } from './world/map.js'
import { createTerrain } from './world/terrain.js'
import { createStructures } from './world/structures.js'
import { createJungle } from './world/jungle.js'
import { createSkySystem } from './sky/sky.js'
import { createOcean } from './water/ocean.js'
import { createUnderwater } from './water/underwater.js'
import { createWildlife } from './fauna/wildlife.js'
import { createAtmosphere, createFlight } from './sim/physics.js'
import { buildAircraft } from './vehicles/bushplane.js'
import { buildBengalJet } from './vehicles/jet.js'
import { createControls } from './input/controls.js'
import { createHud } from './ui/hud.js'
import { createAudio } from './audio/audio.js'

const $ = (id) => document.getElementById(id)

const MEGHNA_START_Z = 3850
const MEGHNA_BRIDGE_Z = 4950
const SPAWNS = {
  airport: { name: 'Airport Runway 36', x: AIRPORT.runway.x, y: AIRPORT.elev + 1.26, z: AIRPORT.runway.z + 1120, h: 0, spd: 0 },
  sundarbans: { name: 'Sundarbans Mangrove Forest', x: -6900, y: 82, z: 5550, h: -1.42, spd: 70 },
  coxs: { name: "Cox's Bazar & Bay of Bengal", x: 11200, y: 128, z: 8520, h: -1.36, spd: 78 },
  hills: { name: 'Chittagong Hill Tracts & Kaptai', x: 13400, y: 345, z: -2850, h: -1.40, spd: 84 },
  meghna: {
    name: 'Meghna Suspension Bridge',
    x: riverX(MEGHNA_START_Z),
    y: 88,
    z: MEGHNA_START_Z,
    h: Math.atan2(riverX(MEGHNA_BRIDGE_Z) - riverX(MEGHNA_START_Z), -(MEGHNA_BRIDGE_Z - MEGHNA_START_Z)),
    spd: 74,
  },
}

const CAM_MODES = ['Chase', 'Cockpit', 'Wing', 'Underwater Showcase']

// Create soft aircraft contact-shadow decal underneath landing gear for grounded runway realism
function createContactShadowMesh() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const gr = g.createRadialGradient(64, 64, 6, 64, 64, 62)
  gr.addColorStop(0, 'rgba(3, 8, 15, 0.62)')
  gr.addColorStop(0.55, 'rgba(4, 10, 18, 0.30)')
  gr.addColorStop(1, 'rgba(4, 10, 18, 0)')
  g.fillStyle = gr
  g.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(c)
  const geo = new THREE.PlaneGeometry(1, 1)
  geo.rotateX(-Math.PI / 2)
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0.72, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  })
  const m = new THREE.Mesh(geo, mat)
  m.frustumCulled = false
  return m
}

function wireImmediateFullscreenAndToolbar(onTip) {
  let pseudoFs = false
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement
  const isFsActive = () => !!fsEl() || pseudoFs
  const syncFsButtons = () => {
    const active = isFsActive()
    for (const id of ['fs', 'fsMenu']) {
      const btn = $(id)
      if (!btn) continue
      btn.setAttribute('aria-pressed', String(active))
      btn.classList.toggle('on', active)
    }
    if ($('fsMenu')) {
      $('fsMenu').textContent = active ? '⛶ Exit Fullscreen' : '⛶ Fullscreen'
    }
  }

  const toggleFs = async () => {
    const root = document.documentElement
    const canNative = !!(root.requestFullscreen || root.webkitRequestFullscreen)
    if (!isFsActive()) {
      let entered = false
      if (canNative) {
        try {
          const req = root.requestFullscreen
            ? root.requestFullscreen({ navigationUI: 'hide' }).catch(() => root.requestFullscreen())
            : Promise.resolve(root.webkitRequestFullscreen())
          await Promise.race([req, new Promise((r) => setTimeout(r, 320))])
          entered = !!fsEl()
        } catch { entered = false }
      }
      if (!entered) {
        pseudoFs = true
        document.body.classList.add('pseudo-fs')
        window.scrollTo(0, 1)
        onTip?.('Immersive view active • Rotate phone sideways for wide cockpit view')
      }
      try {
        if (screen.orientation?.lock) {
          Promise.race([screen.orientation.lock('landscape'), new Promise((r) => setTimeout(r, 250))]).catch(() => {})
        }
      } catch { /* portrait fullscreen still works */ }
    } else {
      pseudoFs = false
      document.body.classList.remove('pseudo-fs')
      try {
        if (fsEl()) {
          const ex = document.exitFullscreen ? document.exitFullscreen() : Promise.resolve(document.webkitExitFullscreen?.())
          await Promise.race([ex, new Promise((r) => setTimeout(r, 250))])
        }
      } catch { /* ignore */ }
      try { screen.orientation?.unlock?.() } catch { /* ignore */ }
    }
    syncFsButtons()
  }

  $('fs')?.addEventListener('click', toggleFs)
  $('fsMenu')?.addEventListener('click', toggleFs)
  document.addEventListener('fullscreenchange', () => { if (!fsEl()) pseudoFs = false; syncFsButtons() })
  document.addEventListener('webkitfullscreenchange', () => { if (!fsEl()) pseudoFs = false; syncFsButtons() })
  syncFsButtons()

  // Modern Web Guidance roving-tabindex fallback when native focusgroup is absent
  const bar = $('bar')
  if (bar && !('focusGroup' in HTMLElement.prototype)) {
    const getItems = () => [...bar.querySelectorAll('button')].filter((b) => !b.hidden && b.offsetParent !== null)
    const syncTabs = (activeBtn) => {
      const items = getItems()
      const target = items.includes(activeBtn) ? activeBtn : items[0]
      items.forEach((b) => { b.tabIndex = b === target ? 0 : -1 })
    }
    syncTabs()
    bar.addEventListener('focusin', ({ target }) => syncTabs(target))
    bar.addEventListener('keydown', (e) => {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return
      const items = getItems()
      if (!items.length) return
      e.preventDefault()
      const cur = Math.max(0, items.indexOf(document.activeElement))
      let next = cur
      if (e.key === 'ArrowRight') next = (cur + 1) % items.length
      else if (e.key === 'ArrowLeft') next = (cur - 1 + items.length) % items.length
      else if (e.key === 'Home') next = 0
      else if (e.key === 'End') next = items.length - 1
      items[next]?.focus()
    })
  }
}

async function boot() {
  // 1. Wire Fullscreen & accessible toolbar IMMEDIATELY before any async GPU or network step!
  wireImmediateFullscreenAndToolbar()

  const progEl = $('loadProgress')
  const pctEl = $('installPct')
  const etaEl = $('installEta')
  const mbEl = $('installMb')
  const noteEl = $('loadNote')
  const installBtn = $('installBtn')
  const flyBtn = $('fly')
  const spawnBar = $('spawnBar')

  const updateInstallUi = ({ pct, downloadedBytes, totalBytes, remainingBytes, speedBps, etaSec, note, indeterminate = false }) => {
    if (progEl) {
      if (indeterminate) progEl.removeAttribute('value')
      else progEl.value = Math.max(0, Math.min(100, pct))
    }
    if (pctEl && pct != null) pctEl.textContent = `${Math.round(pct)}%`
    if (mbEl && downloadedBytes != null && totalBytes != null) {
      const rem = remainingBytes != null ? remainingBytes : Math.max(0, totalBytes - downloadedBytes)
      mbEl.textContent = rem > 50000
        ? `${formatMB(downloadedBytes)} / ${formatMB(totalBytes)} • ${formatMB(rem)} remaining`
        : `${formatMB(totalBytes)} / ${formatMB(totalBytes)} • 0.0 MB remaining`
    }
    if (etaEl && etaSec !== undefined) {
      if (typeof etaSec === 'string') {
        etaEl.textContent = etaSec
      } else {
        const spd = formatSpeed(speedBps)
        const etaStr = formatEta(etaSec)
        etaEl.textContent = spd ? `${spd} • ${etaStr}` : etaStr
      }
    }
    if (noteEl && note) noteEl.textContent = note
  }

  const quality = createQuality()
  if ($('qualityBtn')) $('qualityBtn').textContent = quality.label()

  // 2. Boot lightweight WebGL2 / WebGPU canvas + 0-MB procedural 3D preview immediately!
  const canvas = $('stage')
  const rendererApi = await createRenderer(canvas, quality)
  if ($('qualityBtn')) $('qualityBtn').textContent = quality.label()

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / Math.max(1, window.innerHeight), 0.25, 65000)
  rendererApi.resize(camera)
  rendererApi.buildPipeline(scene, camera)
  window.addEventListener('resize', () => rendererApi.resize(camera))

  quality.onChange(() => {
    camera.far = Math.max(24000, quality.settings.viewDistance * 2)
    camera.updateProjectionMatrix()
    rendererApi.buildPipeline(scene, camera)
    rendererApi.resize(camera)
  })

  // Zero-download procedural 3D preview (golden-hour sky + runway + Bush STOL & Bengal Jet!)
  const previewSky = new SkyMesh()
  previewSky.scale.setScalar(45000)
  previewSky.sunPosition.value.set(0.55, 0.24, -0.78).normalize()
  previewSky.rayleigh.value = 1.15
  previewSky.mieCoefficient.value = 0.0035
  previewSky.cloudCoverage.value = 0.42
  previewSky.cloudDensity.value = 0.45
  scene.add(previewSky)

  const previewSun = new THREE.DirectionalLight(0xffe6c2, 2.2)
  previewSun.position.set(2600 + 550, 260, -2480 - 780)
  previewSun.target.position.set(AIRPORT.runway.x, AIRPORT.elev, AIRPORT.runway.z + 1120)
  const previewHemi = new THREE.HemisphereLight(0x88c2f5, 0x263520, 0.48)
  scene.add(previewSun, previewSun.target, previewHemi)

  const structures = createStructures({ scene })
  const bushGroup = new THREE.Group()
  const jetGroup = new THREE.Group()
  jetGroup.visible = false
  scene.add(bushGroup, jetGroup)

  const bushModel = buildAircraft(scene, bushGroup)
  const jetModel = buildBengalJet(scene, jetGroup)
  const contactShadow = createContactShadowMesh()
  scene.add(contactShadow)

  const atmosphere = createAtmosphere()
  let sky = null, terrain = null, ocean = null, underwater = null, jungle = null, wildlife = null
  let worldLoaded = false

  const waveSampler = (x, z, t) => (ocean ? ocean.sampleWave(x, z, t) : 0)
  const surface = (x, z) => Math.max(height(x, z), height(x, z) < -0.08 ? waveSampler(x, z) : -1e9)
  const flight = createFlight({
    height,
    surface,
    waveAt: (x, z) => waveSampler(x, z),
    atmosphere,
  })

  const audio = createAudio()
  const hud = createHud({ radarCanvas: $('radar') })

  let playing = false
  let camMode = 0
  let currentSpawn = 'airport'

  // Substep interpolation states (eliminates 100% of 100Hz-vs-60Hz camera/aircraft jitter!)
  const prevPos = new THREE.Vector3()
  const prevQ = new THREE.Quaternion()
  const renderPos = new THREE.Vector3()
  const renderQ = new THREE.Quaternion()

  function activeModel() {
    return flight.aircraftId === 'jet' ? jetModel : bushModel
  }
  function activeGroup() {
    return flight.aircraftId === 'jet' ? jetGroup : bushGroup
  }

  // Smooth chase camera state anchored directly to interpolated aircraft renderPos
  let chaseYawSmooth = 0
  let chasePitchSmooth = 0.08
  let chaseElevSmooth = 3.8
  const fwdTmp = new THREE.Vector3()
  const desiredCam = new THREE.Vector3()
  const desiredLook = new THREE.Vector3()
  const localOff = new THREE.Vector3()

  function syncInterpToFlight() {
    prevPos.copy(flight.pos)
    prevQ.copy(flight.q)
    renderPos.copy(flight.pos)
    renderQ.copy(flight.q)
    fwdTmp.set(0, 0, -1).applyQuaternion(flight.q)
    chaseYawSmooth = Math.atan2(-fwdTmp.x, -fwdTmp.z)
    chasePitchSmooth = 0.06
  }

  function applySpawn(key = currentSpawn) {
    currentSpawn = key
    const sp = SPAWNS[key] || SPAWNS.airport
    const cruiseSpd = sp.spd === 0 ? 0 : (flight.aircraftId === 'jet' ? sp.spd * 2.15 : sp.spd)
    const restH = flight.aircraftId === 'jet' ? 1.31 : 1.26
    const gy = sp.spd === 0 ? AIRPORT.elev + restH : Math.max(sp.y, surface(sp.x, sp.z) + 52)
    flight.reset(sp.x, gy, sp.z, sp.h, cruiseSpd)
    syncInterpToFlight()
    activeModel().setCockpit(camMode === 1)
    quality.warmup(2.2)
  }
  applySpawn('airport')

  function switchAircraft() {
    const next = flight.aircraftId === 'bush' ? 'jet' : 'bush'
    const prof = flight.setAircraft(next)
    bushGroup.visible = next === 'bush'
    jetGroup.visible = next === 'jet'
    if (jetModel.trailMesh) jetModel.trailMesh.visible = false
    if (jetModel.wingmanMesh) jetModel.wingmanMesh.visible = false
    if (next === 'jet' && flight.airborne && flight.vel.length() < 95) {
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(flight.q)
      flight.vel.copy(dir).multiplyScalar(115)
      flight.gas = Math.max(flight.gas, 0.72)
    } else if (flight.onGround) {
      flight.pos.y = Math.max(flight.pos.y, surface(flight.pos.x, flight.pos.z) + (next === 'jet' ? 1.31 : 1.26))
      prevPos.copy(flight.pos); renderPos.copy(flight.pos)
    }
    activeModel().setCockpit(camMode === 1)
    $('aircraftBtn').textContent = `Plane: ${prof.name}`
    $('jetQuick').textContent = next === 'jet' ? '🚀 JET' : '✈ STOL'
    $('boost').textContent = next === 'jet' ? 'BURNER' : 'BOOST'
    hud.showTip(`Switched to ${prof.fullName}`)
    controls.vibrate([15, 20, 25])
  }

  function cycleCamera() {
    camMode = (camMode + 1) % CAM_MODES.length
    controls.resetOrbit()
    activeModel().setCockpit(camMode === 1)
    hud.showTip(`Camera: ${CAM_MODES[camMode]}`)
  }

  function cycleWeather() {
    const w = atmosphere.cycle()
    $('weatherBtn').textContent = w.name
    hud.showTip(`Weather: ${w.name}`)
  }

  function cycleTime() {
    if (!sky) return
    const name = sky.cyclePreset()
    $('lightBtn').textContent = name
    hud.showTip(`Time: ${name}`)
  }

  function togglePause(forcePlay) {
    if (!worldLoaded) return
    playing = typeof forcePlay === 'boolean' ? forcePlay : !playing
    document.body.classList.toggle('playing', playing)
    $('menu').hidden = playing
    $('hud').hidden = !playing
    audio.setRunning(playing)
    if (isNativeApk()) nativeSetGameplayState(false, playing)
    if (playing) {
      quality.warmup(2.0)
      if (flyBtn) flyBtn.textContent = '▶ Resume Flight'
    }
  }

  const controls = createControls({
    onToggleFlaps(on) {
      audio.flapSound()
      hud.showTip(on ? 'Flaps Extended' : 'Flaps Retracted')
    },
    onSwitchAircraft: switchAircraft,
    onCycleCamera: cycleCamera,
    onCycleWeather: cycleWeather,
    onCycleTime: cycleTime,
    onCycleHud() { hud.showTip(hud.cycleHudMode()) },
    onTogglePause() { if (worldLoaded) togglePause() },
    onToggleMute() {
      const m = audio.toggleMute()
      $('sound').classList.toggle('on', !m)
      $('sound').setAttribute('aria-pressed', String(!m))
      hud.showTip(m ? 'Audio Muted' : 'Audio Active')
    },
  })
  controls.bindDom()

  // ---------------- UI Button Wiring (Active immediately on entry screen!) ----------------
  document.querySelectorAll('#bar button').forEach((b) => {
    b.addEventListener('click', () => { if (playing) b.blur() })
  })
  flyBtn?.addEventListener('click', () => togglePause(true))
  $('pause')?.addEventListener('click', () => togglePause(false))
  $('aircraftBtn')?.addEventListener('click', switchAircraft)
  $('jetQuick')?.addEventListener('click', switchAircraft)
  $('wbtn')?.addEventListener('click', cycleWeather)
  $('weatherBtn')?.addEventListener('click', cycleWeather)
  $('daynight')?.addEventListener('click', cycleTime)
  $('lightBtn')?.addEventListener('click', cycleTime)
  $('camera')?.addEventListener('click', cycleCamera)
  $('clean')?.addEventListener('click', () => hud.showTip(hud.cycleHudMode()))
  $('sound')?.addEventListener('click', () => {
    const m = audio.toggleMute()
    $('sound').classList.toggle('on', !m)
    $('sound').setAttribute('aria-pressed', String(!m))
  })
  $('modeBtn')?.addEventListener('click', () => {
    const next = !structures.routeActive
    structures.setRouteActive(next)
    $('modeBtn').textContent = next ? 'Bengal Tour Rings' : 'Free flight'
    $('modeBtn').classList.toggle('on', next)
    $('modeBtn').setAttribute('aria-pressed', String(next))
    hud.showTip(next ? 'Bengal Grand Tour Ring Route Active' : 'Free Flight Mode')
  })
  $('assistBtn')?.addEventListener('click', () => {
    flight.assist = !flight.assist
    $('assistBtn').textContent = `Assist: ${flight.assist ? 'On' : 'Off'}`
    $('assistBtn').classList.toggle('on', flight.assist)
    $('assistBtn').setAttribute('aria-pressed', String(flight.assist))
  })
  $('qualityBtn')?.addEventListener('click', () => {
    const lbl = quality.cycle()
    $('qualityBtn').textContent = lbl
    hud.showTip(`Graphics Quality: ${lbl}`)
  })

  document.querySelectorAll('[data-spawn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!worldLoaded) return
      const key = btn.getAttribute('data-spawn')
      applySpawn(key)
      togglePause(true)
      hud.showTip(`Flying at ${SPAWNS[key]?.name || key}`)
    })
  })

  // ---------------- Camera & Contact Shadow Tracking (100% Shake-Free) ----------------
  function updateCamera(dt, time, input) {
    const g = activeGroup()
    const m = activeModel()
    g.position.copy(renderPos)
    g.quaternion.copy(renderQ)
    g.updateMatrixWorld()

    // Ground/runway contact shadow right beneath aircraft wheels
    const groundHere = surface(renderPos.x, renderPos.z)
    const agl = Math.max(0, renderPos.y - groundHere)
    if (agl < 22 && !flight.onWater) {
      const fade = THREE.MathUtils.clamp(1 - (agl - 1.2) / 18, 0, 1)
      const isJet = flight.profile.isJet
      contactShadow.visible = fade > 0.02
      contactShadow.position.set(renderPos.x, groundHere + 0.09, renderPos.z)
      contactShadow.rotation.y = -flight.yaw
      contactShadow.scale.set((isJet ? 9.5 : 10.5) * (1 + agl * 0.04), 1, (isJet ? 11.5 : 8.2) * (1 + agl * 0.04))
      contactShadow.material.opacity = 0.68 * fade
    } else {
      contactShadow.visible = false
    }

    if (!playing) {
      // Scenic cinematic menu orbit showcasing wet reflective runway, aircraft & Bengal sky
      const a = time * 0.14 + 0.55
      desiredCam.set(
        renderPos.x + Math.sin(a) * 16.5,
        renderPos.y + 3.6 + Math.sin(a * 0.7) * 0.9,
        renderPos.z + Math.cos(a) * 16.5,
      )
      if (time < 0.05) camera.position.copy(desiredCam)
      else camera.position.lerp(desiredCam, 1 - Math.exp(-dt * 4))
      camera.lookAt(renderPos.x, renderPos.y + 0.55, renderPos.z)
      return
    }

    if (camMode === 1) {
      localOff.copy(m.cockpitEye).applyQuaternion(renderQ).add(renderPos)
      camera.position.copy(localOff)
      const fwd = new THREE.Vector3(
        -Math.sin(input.camOrbitX) * 0.85,
        -input.camOrbitY * 0.65,
        -Math.cos(input.camOrbitX),
      ).applyQuaternion(renderQ).add(camera.position)
      camera.up.set(0, 1, 0).applyQuaternion(renderQ)
      camera.lookAt(fwd)
      return
    }

    camera.up.set(0, 1, 0)
    if (camMode === 2) {
      localOff.set(6.4, 1.35, 1.65).applyQuaternion(renderQ).add(renderPos)
      camera.position.copy(localOff)
      camera.lookAt(renderPos.x, renderPos.y + 0.3, renderPos.z)
      return
    }

    if (camMode === 3 && ocean) {
      const wy = ocean.sampleWave(renderPos.x, renderPos.z, time)
      const bed = height(renderPos.x, renderPos.z)
      if (bed < -1.1) {
        desiredCam.set(renderPos.x + Math.sin(time * 0.25) * 12, Math.max(bed + 1.1, wy - 2.4), renderPos.z + Math.cos(time * 0.25) * 12)
        desiredLook.set(renderPos.x, Math.max(bed + 0.8, wy - 2.2), renderPos.z)
        camera.position.lerp(desiredCam, 1 - Math.exp(-dt * 5))
        camera.lookAt(desiredLook)
        return
      }
    }

    // Gimbal-lock-free aircraft-anchored chase camera:
    // Smooths angular yaw & climb pitch relative to `renderPos`, so camera distance NEVER jitters at 30 Hz!
    const isJet = flight.profile.isJet
    fwdTmp.set(0, 0, -1).applyQuaternion(renderQ)
    const horizLen = Math.hypot(fwdTmp.x, fwdTmp.z)
    if (horizLen > 0.08) {
      const targetYaw = Math.atan2(-fwdTmp.x, -fwdTmp.z)
      let dy = targetYaw - chaseYawSmooth
      while (dy > Math.PI) dy -= Math.PI * 2
      while (dy < -Math.PI) dy += Math.PI * 2
      chaseYawSmooth += dy * (1 - Math.exp(-dt * 6.8))
    }
    const climbAngle = Math.asin(THREE.MathUtils.clamp(fwdTmp.y, -0.92, 0.92))
    chasePitchSmooth += (climbAngle * 0.48 - chasePitchSmooth) * (1 - Math.exp(-dt * 6.2))

    const dist = (isJet ? 16.8 : 13.8) + (flight.boostActive ? 2.4 : 0)
    const wantElev = (isJet ? 3.8 : 3.4) + input.camOrbitY * 8.2 - Math.sin(chasePitchSmooth) * dist * 0.55
    chaseElevSmooth += (wantElev - chaseElevSmooth) * (1 - Math.exp(-dt * 8.5))

    const az = chaseYawSmooth - input.camOrbitX
    const horizDist = Math.cos(chasePitchSmooth * 0.5) * dist
    const camX = renderPos.x + Math.sin(az) * horizDist
    const camZ = renderPos.z + Math.cos(az) * horizDist
    const minGround = height(camX, camZ) + 1.15
    const camY = Math.max(minGround, renderPos.y + chaseElevSmooth)

    camera.position.set(camX, camY, camZ)
    desiredLook.set(
      renderPos.x - Math.sin(chaseYawSmooth) * 2.2,
      renderPos.y + 0.68 + Math.sin(chasePitchSmooth) * 1.6,
      renderPos.z - Math.cos(chaseYawSmooth) * 2.2,
    )
    camera.lookAt(desiredLook)

    const targetFov = 60 + Math.min(14, (flight.tas / (isJet ? 340 : 140)) * 10) + (flight.boostActive ? 3.8 : 0)
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-dt * 4.5))
      camera.updateProjectionMatrix()
    }
  }

  // ---------------- Start Live 60 FPS Render Loop Immediately ----------------
  let lastT = performance.now() * 0.001
  let simAcc = 0

  let slowFrameStreak = 0
  let stableFor = 0, backendMarked = false
  function scheduleNext() {
    // Slideshow throttling is strictly for headless CPU software rasterizers, never real phone GPUs!
    if (rendererApi.isSoftware && slowFrameStreak >= 18) {
      setTimeout(() => requestAnimationFrame(frame), playing ? 180 : 250)
    } else {
      requestAnimationFrame(frame)
    }
  }

  function frame(nowMs) {
    const t0 = performance.now()
    const t = nowMs * 0.001
    const dt = Math.min(0.05, Math.max(0.001, t - lastT))
    lastT = t

    atmosphere.breathe(dt)
    const input = controls.sample(dt, flight.gas)
    const hStep = 0.01 // 100 Hz rigid-body substeps

    if (playing && worldLoaded) {
      flight.gas = input.gas
      simAcc = Math.min(simAcc + dt, 0.08)
      while (simAcc >= hStep) {
        prevPos.copy(flight.pos)
        prevQ.copy(flight.q)
        const events = flight.step(hStep, input)
        for (const ev of events) {
          if (ev.type === 'touchdown' || ev.type === 'splash') {
            audio.touchdown(ev.sink || 1.2)
            activeModel().spawnTouchdownSmoke(flight)
            controls.vibrate(ev.type === 'splash' ? [18, 18, 28] : Math.min(45, 14 + (ev.sink || 1) * 10))
            if (ev.type === 'splash') hud.showTip('Amphibious Water Landing!')
          } else if (ev.type === 'scrape') {
            controls.vibrate(25)
          }
        }
        simAcc -= hStep
      }
      const alpha = THREE.MathUtils.clamp(simAcc / hStep, 0, 1)
      renderPos.lerpVectors(prevPos, flight.pos, alpha)
      renderQ.slerpQuaternions(prevQ, flight.q, alpha)

      if (flight.stall > 0.55) {
        audio.stallBeep()
        controls.vibrate(12, 220)
      }
      audio.update(flight, dt)
    } else {
      renderPos.copy(flight.pos)
      renderQ.copy(flight.q)
    }

    const actG = activeGroup()
    actG.position.copy(renderPos)
    actG.quaternion.copy(renderQ)
    activeModel().animate(flight, dt, t, {
      playing,
      night: sky ? sky.uNight.value : 0,
      underwater: underwater ? underwater.isUnderwater : false,
    })
    updateCamera(dt, t, input)

    if (worldLoaded) {
      terrain.update(camera.position, t)
      sky.update(dt, t, renderPos, atmosphere.weather, rendererApi)
      ocean.update(t, camera.position, flight, atmosphere.weather)
      underwater.update(dt, t, camera.position)
      jungle.update(t, camera.position, atmosphere.weather)
      wildlife.update(dt, t, camera.position)
      const gatePassed = structures.update(dt, t, renderPos, sky.isNight, ocean.sampleWave)
      if (gatePassed) {
        audio.chime()
        controls.vibrate([14, 24, 22])
        hud.showTip(`Gate ${structures.activeGate}/${structures.gates.length}!`)
      }
    } else {
      previewSky.position.copy(camera.position)
      structures.update(dt, t, renderPos, false, null)
    }

    // Drive speed-proportional Radial Velocity Motion Blur & HDR Afterburner Bloom (6/6)
    const wantBlur = (playing && worldLoaded && flight.airborne)
      ? THREE.MathUtils.clamp((flight.tas - 72) / 360, 0, 1) * 0.024 + (flight.boostActive ? 0.011 : 0)
      : 0
    rendererApi.motionBlurAmount.value += (wantBlur - rendererApi.motionBlurAmount.value) * (1 - Math.exp(-dt * 7.5))
    const wantBloom = (playing && flight.aircraftId === 'jet' && flight.boostActive) ? 0.21 : 0.14
    rendererApi.bloomStrength.value += (wantBloom - rendererApi.bloomStrength.value) * (1 - Math.exp(-dt * 6.0))

    if (playing && worldLoaded && !rendererApi.isSoftware && slowFrameStreak < 18 && quality.update(dt)) {
      rendererApi.resize(camera)
      if ($('qualityBtn')) $('qualityBtn').textContent = quality.label()
    }
    if (playing) hud.update(dt, flight, quality, rendererApi.backend, structures.nextGatePos())
    if (!backendMarked && playing && worldLoaded) {
      stableFor += dt
      if (stableFor > 6) { backendMarked = true; rendererApi.markStable?.() }
    }

    try {
      rendererApi.render(scene, camera)
    } catch (err) {
      const fEl = $('fps')
      if (fEl) fEl.setAttribute('title', 'ERR: ' + String(err?.message || err))
      console.error(err)
    }
    const workMs = performance.now() - t0
    if (isNativeApk()) nativeReportFrameNs(workMs * 1e6)
    if (rendererApi.isSoftware && worldLoaded && playing && workMs > 140) {
      slowFrameStreak = Math.min(25, slowFrameStreak + 1)
      if (slowFrameStreak === 18) {
        rendererApi.pipeline = null
        rendererApi.renderer.shadowMap.enabled = false
        quality.scale = 0.52
        rendererApi.resize(camera)
        if (terrain) terrain.setMinSize(512)
      }
    } else if (workMs < 55) {
      slowFrameStreak = 0
    }
    scheduleNext()
  }

  // Handle Android hardware/gesture Back press cleanly (toggles in-flight pause instead of exiting!)
  window.__csBackPressed = () => {
    const dlg = $('touchDialog')
    if (dlg?.open) { dlg.close(); return true }
    if (worldLoaded && playing) { togglePause(false); return true }
    return false
  }
  if (isNativeApk()) {
    if ($('apkBtn')) $('apkBtn').hidden = true
    if ($('fsMenu')) $('fsMenu').hidden = true
    if ($('fs')) $('fs').hidden = true
  }

  requestAnimationFrame(frame)

  // ---------------- Build Full 3D World From Cached Browser Storage or Bundled Offline APK ----------------
  async function initializeWorldFromCache() {
    const nativeMode = isNativeApk()
    updateInstallUi({
      pct: 100,
      downloadedBytes: TOTAL_ASSET_BYTES,
      totalBytes: TOTAL_ASSET_BYTES,
      remainingBytes: 0,
      etaSec: nativeMode ? 'Native GPU Shader Compile…' : 'Preparing 3D shaders…',
      note: nativeMode
        ? 'Streaming bundled offline 2K PBR & 3D assets directly from Android APK…'
        : 'Loading saved PBR textures, 2K HDRI & 3D wildlife from browser storage…',
    })

    // Remove temporary 0-MB preview sky & lights before mounting full dynamic SkySystem
    scene.remove(previewSky, previewSun, previewSun.target, previewHemi)
    previewSky.dispose()

    sky = await createSkySystem({ scene, renderer: rendererApi.renderer, camera, quality, isSoftware: rendererApi.isSoftware })
    terrain = await createTerrain({
      scene,
      quality,
      sky,
      onProgress: (p) => updateInstallUi({
        pct: 100,
        downloadedBytes: TOTAL_ASSET_BYTES,
        totalBytes: TOTAL_ASSET_BYTES,
        remainingBytes: 0,
        etaSec: 'Building Bengal terrain…',
        note: `Decoding 2K PBR terrain arrays (${Math.round(p * 100)}%)…`,
      }),
    })
    if (rendererApi.isSoftware) terrain.setMinSize(512)
    ocean = await createOcean({ scene, quality, sky })
    underwater = await createUnderwater({ scene, quality, sky, ocean })
    ;[jungle, wildlife] = await Promise.all([
      createJungle({ scene, quality, sky, isSoftware: rendererApi.isSoftware }),
      createWildlife({ scene, quality }),
    ])

    // Warm initial terrain chunks around Airport Runway 36
    terrain.update(flight.pos, 0)
    jungle.update(0, flight.pos, atmosphere.weather)
    sky.update(0.016, 0, flight.pos, atmosphere.weather, rendererApi)
    sky.refreshEnvironment(true)

    const tStart = performance.now()
    while (terrain.ready() < 0.72 && performance.now() - tStart < 1800) {
      terrain.update(flight.pos, (performance.now() - tStart) * 0.001)
      await new Promise((r) => setTimeout(r, 45))
    }

    quality.warmup(2.5)
    if ($('qualityBtn')) $('qualityBtn').textContent = quality.label()
    if ($('lightBtn')) $('lightBtn').textContent = sky.presetName()
    rendererApi.resize(camera)
    worldLoaded = true
    if (nativeMode) nativeSetGameplayState(false, false)
    const apiInfo = nativeMode ? nativeGpuApiInfo() : ''
    updateInstallUi({
      pct: 100,
      downloadedBytes: TOTAL_ASSET_BYTES,
      totalBytes: TOTAL_ASSET_BYTES,
      remainingBytes: 0,
      etaSec: nativeMode
        ? `Offline APK • ${nativeCpuCores()}C • ${nativeRefreshHz()}Hz • ${rendererApi.backend}`
        : `Offline Ready • ${rendererApi.backend}`,
      note: nativeMode
        ? `✓ Hardware GPU (${apiInfo || rendererApi.backend} • ${nativeGameModeLabel()} Mode • 100% Offline)`
        : `✓ Installed in browser (${formatMB(TOTAL_ASSET_BYTES)}) • Stays saved for instant offline play`,
    })

    if (installBtn) installBtn.hidden = true
    if (flyBtn) {
      flyBtn.hidden = false
      flyBtn.disabled = false
      flyBtn.textContent = '▶ Play'
    }
    if (spawnBar) spawnBar.hidden = false
  }

  // ---------------- Persistent Install -> Play Orchestration ----------------
  updateInstallUi({ indeterminate: true, etaSec: 'Checking storage…', note: 'Checking game assets…' })
  const status = await checkInstallStatus()

  if (status.installed) {
    // Already installed (or bundled in Native Offline APK)! Skip Install button and go straight to Play!
    if (installBtn) installBtn.hidden = true
    await initializeWorldFromCache()
  } else {
    // Show dedicated Install button with exact MB, %, remaining MB, and ETA support
    const remBytes = Math.max(0, status.totalBytes - status.cachedBytes)
    const initPct = (status.cachedBytes / Math.max(1, status.totalBytes)) * 100
    updateInstallUi({
      pct: initPct,
      downloadedBytes: status.cachedBytes,
      totalBytes: status.totalBytes,
      remainingBytes: remBytes,
      etaSec: status.cachedBytes > 0 ? 'Partial install saved' : 'Tap Install to download',
      note: status.cachedBytes > 0
        ? `${formatMB(status.cachedBytes)} already saved in browser • Tap Resume to finish installing.`
        : `One-time ${formatMB(status.totalBytes)} asset install • Saved permanently in browser storage.`,
    })
    if (installBtn) {
      installBtn.hidden = false
      installBtn.disabled = false
      installBtn.textContent = status.cachedBytes > 0
        ? `⬇ Resume Install (${formatMB(remBytes)} left)`
        : `⬇ Install Game (${formatMB(status.totalBytes)})`
    }
    if (flyBtn) flyBtn.hidden = true
    if (spawnBar) spawnBar.hidden = true

    let installing = false
    installBtn?.addEventListener('click', async () => {
      if (installing) return
      installing = true
      installBtn.disabled = true
      installBtn.textContent = 'Installing assets…'
      updateInstallUi({
        pct: (status.cachedBytes / Math.max(1, status.totalBytes)) * 100,
        downloadedBytes: status.cachedBytes,
        totalBytes: status.totalBytes,
        remainingBytes: remBytes,
        etaSec: 'Starting download…',
        note: 'Downloading CC0 2K PBR terrain, foliage, HDRI & 3D wildlife into browser cache…',
      })

      try {
        await installGameAssets({
          onProgress(p) {
            installBtn.textContent = `Installing… ${Math.round(p.pct)}%`
            updateInstallUi({
              pct: p.pct,
              downloadedBytes: p.downloadedBytes,
              totalBytes: p.totalBytes,
              remainingBytes: p.remainingBytes,
              speedBps: p.speedBps,
              etaSec: p.etaSec,
              note: `Saving to browser (${p.doneFiles}/${p.totalFiles} files) • Stays cached permanently`,
            })
          },
        })
        await initializeWorldFromCache()
      } catch (err) {
        console.error('Asset install interrupted:', err)
        const latest = await checkInstallStatus()
        const left = Math.max(0, latest.totalBytes - latest.cachedBytes)
        installing = false
        installBtn.disabled = false
        installBtn.textContent = `↻ Retry Install (${formatMB(left)} left)`
        updateInstallUi({
          pct: (latest.cachedBytes / Math.max(1, latest.totalBytes)) * 100,
          downloadedBytes: latest.cachedBytes,
          totalBytes: latest.totalBytes,
          remainingBytes: left,
          etaSec: 'Connection paused',
          note: `Saved ${formatMB(latest.cachedBytes)} so far. Tap Retry Install to resume where you left off.`,
        })
      }
    })
  }

  // Register Service Worker for web PWA shell caching ONLY (skip inside Native Offline APK!)
  if (!isNativeApk() && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
    navigator.serviceWorker.addEventListener('message', (ev) => {
      if (ev.data?.type === 'CS_SW_PING' && ev.ports?.[0]) {
        ev.ports[0].postMessage({ cache: ev.data.cache, playing })
      }
    })
  }
}

boot().catch((err) => {
  console.error('CloudyStorm boot error:', err)
  const note = document.getElementById('loadNote')
  if (note) note.textContent = 'Startup error: ' + (err?.message || err)
})
