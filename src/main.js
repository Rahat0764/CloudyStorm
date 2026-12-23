// CloudyStorm v2 — Main modular orchestrator.
// Connects Quality Manager, WebGPU/WebGL2 Renderer, Physical Sky & 3D Moon,
// Streaming Quadtree Terrain, Gerstner Ocean & Underwater Ecosystem, Dense Bengal
// Jungle, Boids Bird Flocks & Wildlife, Dual Aircraft (Turbo-STOL & Bengal Jet),
// Unified Touch/Gyro/Haptic/Gamepad/Keyboard Controls, Cartographic Radar HUD & Audio.
import * as THREE from 'three/webgpu'
import { createQuality } from './core/quality.js'
import { createRenderer } from './core/renderer.js'
import { height, AIRPORT } from './world/map.js'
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

const SPAWNS = {
  airport: { name: 'Airport Runway 36', x: AIRPORT.runway.x, y: AIRPORT.elev + 1.52, z: AIRPORT.runway.z + 1120, h: 0, spd: 0 },
  sundarbans: { name: 'Sundarbans Mangrove Forest', x: -8200, y: 85, z: 5400, h: -0.35, spd: 68 },
  coxs: { name: "Cox's Bazar & Bay of Bengal", x: 7600, y: 75, z: 8650, h: 1.42, spd: 74 },
  hills: { name: 'Chittagong Hill Tracts & Kaptai', x: 11200, y: 310, z: -2600, h: -0.25, spd: 82 },
  meghna: { name: 'Meghna River Estuary', x: -1350, y: 65, z: 4200, h: 3.05, spd: 66 },
}

const CAM_MODES = ['Chase', 'Cockpit', 'Wing', 'Underwater Showcase']

async function boot() {
  const fill = $('loadFill')
  const note = $('loadNote')
  const setLoad = (pct, msg) => {
    if (fill) fill.style.width = `${Math.round(pct * 100)}%`
    if (note && msg) note.textContent = msg
  }

  const quality = createQuality()
  $('qualityBtn').textContent = quality.label()

  setLoad(0.1, 'Initializing WebGPU / WebGL2 renderer…')
  const canvas = $('stage')
  const rendererApi = await createRenderer(canvas, quality)
  $('qualityBtn').textContent = quality.label()
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / Math.max(1, window.innerHeight), 0.22, 65000)
  rendererApi.resize(camera)
  rendererApi.buildPipeline(scene, camera)

  quality.onChange(() => {
    camera.far = Math.max(24000, quality.settings.viewDistance * 2)
    camera.updateProjectionMatrix()
    rendererApi.buildPipeline(scene, camera)
    rendererApi.resize(camera)
  })

  setLoad(0.22, 'Building physical Bengal atmosphere, 3D Moon & Cascaded Shadows…')
  const sky = await createSkySystem({ scene, renderer: rendererApi.renderer, camera, quality })

  setLoad(0.32, 'Streaming CC0 photo-scanned PBR terrain textures…')
  const terrain = await createTerrain({
    scene,
    quality,
    onProgress: (p) => setLoad(0.32 + p * 0.28, `Streaming CC0 PBR terrain maps (${Math.round(p * 100)}%)…`),
  })

  setLoad(0.64, 'Generating Gerstner Bay of Bengal ocean & river bathymetry…')
  const ocean = await createOcean({ scene, quality, sky })

  setLoad(0.74, 'Populating coral reefs, kelp forests & Bhetki/Ilish fish schools…')
  const underwater = await createUnderwater({ scene, quality, sky, ocean })

  setLoad(0.82, 'Planting Sundarbans mangroves, Hill Tracts jungle & villages…')
  const [jungle, wildlife] = await Promise.all([
    createJungle({ scene, quality, sky }),
    createWildlife({ scene, quality }),
  ])
  const structures = createStructures({ scene })

  // ---------------- Dual Aircraft Setup ----------------
  setLoad(0.92, 'Preparing Turbo-STOL Bush Plane & Bengal Delta Fast Jet…')
  const bushGroup = new THREE.Group()
  const jetGroup = new THREE.Group()
  jetGroup.visible = false
  scene.add(bushGroup, jetGroup)

  const bushModel = buildAircraft(scene, bushGroup)
  const jetModel = buildBengalJet(scene, jetGroup)

  const atmosphere = createAtmosphere()
  const surface = (x, z) => Math.max(height(x, z), ocean.sampleWave(x, z))
  const flight = createFlight({
    height,
    surface,
    waveAt: (x, z) => ocean.sampleWave(x, z),
    atmosphere,
  })

  const audio = createAudio()
  const hud = createHud({ radarCanvas: $('radar') })

  let playing = false
  let camMode = 0
  let currentSpawn = 'airport'

  function activeModel() {
    return flight.aircraftId === 'jet' ? jetModel : bushModel
  }
  function activeGroup() {
    return flight.aircraftId === 'jet' ? jetGroup : bushGroup
  }

  function applySpawn(key = currentSpawn) {
    currentSpawn = key
    const sp = SPAWNS[key] || SPAWNS.airport
    const cruiseSpd = sp.spd === 0 ? 0 : (flight.aircraftId === 'jet' ? sp.spd * 2.15 : sp.spd)
    const gy = sp.spd === 0 ? AIRPORT.elev + (flight.aircraftId === 'jet' ? 1.40 : 1.52) : Math.max(sp.y, surface(sp.x, sp.z) + 55)
    flight.reset(sp.x, gy, sp.z, sp.h, cruiseSpd)
    activeModel().setCockpit(camMode === 1)
  }
  applySpawn('airport')

  function switchAircraft() {
    const next = flight.aircraftId === 'bush' ? 'jet' : 'bush'
    const prof = flight.setAircraft(next)
    bushGroup.visible = next === 'bush'
    jetGroup.visible = next === 'jet'
    if (jetModel.trailMesh) jetModel.trailMesh.visible = false
    // Give a smooth airspeed floor when switching to the Jet mid-air
    if (next === 'jet' && flight.airborne && flight.vel.length() < 95) {
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(flight.q)
      flight.vel.copy(dir).multiplyScalar(115)
      flight.gas = Math.max(flight.gas, 0.72)
    } else if (flight.onGround) {
      flight.pos.y = Math.max(flight.pos.y, surface(flight.pos.x, flight.pos.z) + 1.48)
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
    const name = sky.cyclePreset()
    $('lightBtn').textContent = name
    hud.showTip(`Time: ${name}`)
  }

  function togglePause(forcePlay) {
    playing = typeof forcePlay === 'boolean' ? forcePlay : !playing
    $('menu').hidden = playing
    $('hud').hidden = !playing
    $('camera').hidden = !playing
    $('clean').hidden = !playing
    $('pause').hidden = !playing
    audio.setRunning(playing)
    if (playing && $('fly')) $('fly').textContent = 'Resume Flight'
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
    onTogglePause() { togglePause() },
    onToggleMute() {
      const m = audio.toggleMute()
      $('sound').classList.toggle('on', !m)
      hud.showTip(m ? 'Audio Muted' : 'Audio Active')
    },
  })
  controls.bindDom()

  // ---------------- UI Button Wiring ----------------
  document.querySelectorAll('#bar button').forEach((b) => {
    b.addEventListener('click', () => { if (playing) b.blur() })
  })
  $('fly').addEventListener('click', () => togglePause(true))
  $('pause').addEventListener('click', () => togglePause(false))
  $('aircraftBtn').addEventListener('click', switchAircraft)
  $('jetQuick').addEventListener('click', switchAircraft)
  $('wbtn').addEventListener('click', cycleWeather)
  $('weatherBtn').addEventListener('click', cycleWeather)
  $('daynight').addEventListener('click', cycleTime)
  $('lightBtn').addEventListener('click', cycleTime)
  $('camera').addEventListener('click', cycleCamera)
  $('clean').addEventListener('click', () => hud.showTip(hud.cycleHudMode()))
  $('sound').addEventListener('click', () => {
    const m = audio.toggleMute()
    $('sound').classList.toggle('on', !m)
  })
  $('modeBtn').addEventListener('click', () => {
    const next = !structures.routeActive
    structures.setRouteActive(next)
    $('modeBtn').textContent = next ? 'Bengal Tour Rings' : 'Free flight'
    $('modeBtn').classList.toggle('on', next)
    hud.showTip(next ? 'Bengal Grand Tour Ring Route Active' : 'Free Flight Mode')
  })
  $('assistBtn').addEventListener('click', () => {
    flight.assist = !flight.assist
    $('assistBtn').textContent = `Assist: ${flight.assist ? 'On' : 'Off'}`
    $('assistBtn').classList.toggle('on', flight.assist)
  })
  $('qualityBtn').addEventListener('click', () => {
    const lbl = quality.cycle()
    $('qualityBtn').textContent = lbl
    hud.showTip(`Graphics Quality: ${lbl}`)
  })

  const toggleFs = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
      else await document.exitFullscreen()
    } catch { /* ignore */ }
  }
  $('fs').addEventListener('click', toggleFs)
  $('fsMenu').addEventListener('click', toggleFs)

  document.querySelectorAll('[data-spawn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-spawn')
      applySpawn(key)
      togglePause(true)
      hud.showTip(`Flying at ${SPAWNS[key]?.name || key}`)
    })
  })

  window.addEventListener('resize', () => rendererApi.resize(camera))

  // ---------------- Camera Tracking ----------------
  camera.position.set(AIRPORT.runway.x, AIRPORT.elev + 6, AIRPORT.runway.z + 1137)
  const camPosSmooth = new THREE.Vector3(AIRPORT.x, 45, AIRPORT.z + 1150)
  const camLookSmooth = new THREE.Vector3(AIRPORT.x, 12, AIRPORT.z + 1080)
  const desiredCam = new THREE.Vector3()
  const desiredLook = new THREE.Vector3()
  const localOff = new THREE.Vector3()

  function updateCamera(dt, time, input) {
    const g = activeGroup()
    const m = activeModel()
    g.position.copy(flight.pos)
    g.quaternion.copy(flight.q)
    g.updateMatrixWorld()

    if (!playing) {
      // Scenic cinematic menu orbit showcasing airport, jungle, ocean horizon & plane
      const a = time * 0.14
      desiredCam.set(
        flight.pos.x + Math.sin(a) * 17,
        flight.pos.y + 4.2 + Math.sin(a * 0.7) * 1.2,
        flight.pos.z + Math.cos(a) * 17,
      )
      camera.position.lerp(desiredCam, 1 - Math.exp(-dt * 4))
      // aim left of the plane so it sits in the right half, clear of the menu panel
      const sideOff = camera.aspect < 0.7 ? -6.5 : 6.0 * Math.min(1, camera.aspect)
      camera.lookAt(flight.pos.x - Math.cos(a) * sideOff, flight.pos.y + 0.8, flight.pos.z + Math.sin(a) * sideOff)
      return
    }

    if (camMode === 1) {
      // 3D Cockpit interior camera
      localOff.copy(m.cockpitEye).applyQuaternion(flight.q).add(flight.pos)
      camera.position.copy(localOff)
      const fwd = new THREE.Vector3(
        -Math.sin(input.camOrbitX) * 0.85,
        -input.camOrbitY * 0.65,
        -Math.cos(input.camOrbitX),
      ).applyQuaternion(flight.q).add(camera.position)
      camera.up.set(0, 1, 0).applyQuaternion(flight.q)
      camera.lookAt(fwd)
      return
    }

    camera.up.set(0, 1, 0)
    if (camMode === 2) {
      // Dramatic Wingtip Action camera
      localOff.set(6.4, 1.35, 1.65).applyQuaternion(flight.q).add(flight.pos)
      camera.position.copy(localOff)
      camera.lookAt(flight.pos.x, flight.pos.y + 0.3, flight.pos.z)
      return
    }

    if (camMode === 3) {
      // Underwater Reef & Fish Showcase camera (dips right beneath nearby Bay/River surface!)
      const wy = ocean.sampleWave(flight.pos.x, flight.pos.z, time)
      const bed = height(flight.pos.x, flight.pos.z)
      if (bed < -1.1) {
        desiredCam.set(flight.pos.x + Math.sin(time * 0.25) * 12, Math.max(bed + 1.1, wy - 2.4), flight.pos.z + Math.cos(time * 0.25) * 12)
        desiredLook.set(flight.pos.x, Math.max(bed + 0.8, wy - 2.2), flight.pos.z)
        camera.position.lerp(desiredCam, 1 - Math.exp(-dt * 5))
        camera.lookAt(desiredLook)
        return
      }
    }

    // Smooth Dynamic Chase Camera (widens slightly during Jet Afterburner!)
    const isJet = flight.profile.isJet
    const dist = (isJet ? 17.5 : 14.2) + (flight.boostActive ? 3.2 : 0)
    const elev = (isJet ? 4.2 : 3.8) + input.camOrbitY * 8.5
    const yawBack = new THREE.Euler(0, -flight.yaw + input.camOrbitX, 0, 'YXZ')
    localOff.set(0, elev, dist).applyEuler(yawBack).add(flight.pos)
    // Prevent camera clipping underground (allow dipping underwater if plane is on water & user orbits low!)
    const minGround = height(localOff.x, localOff.z) + 1.1
    localOff.y = Math.max(localOff.y, minGround)

    camPosSmooth.lerp(localOff, 1 - Math.exp(-dt * 9.5))
    desiredLook.set(flight.pos.x, flight.pos.y + 0.75, flight.pos.z).addScaledVector(flight.vel, 0.045)
    camLookSmooth.lerp(desiredLook, 1 - Math.exp(-dt * 14))

    const targetFov = 62 + Math.min(16, (flight.tas / (isJet ? 340 : 140)) * 11) + (flight.boostActive ? 4.5 : 0)
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-dt * 5))
      camera.updateProjectionMatrix()
    }
    camera.position.copy(camPosSmooth)
    camera.lookAt(camLookSmooth)
  }

  // ---------------- Main Simulation & Render Loop ----------------
  let lastT = performance.now() * 0.001
  let simAcc = 0
  let readyUnlocked = false

  // Warm initial world around Airport
  terrain.update(flight.pos, 0)
  jungle.update(0, flight.pos, atmosphere.weather)
  sky.update(0.016, 0, flight.pos, atmosphere.weather, rendererApi)
  sky.refreshEnvironment(true)

  function scheduleNext() {
    if (rendererApi.isSoftware) setTimeout(() => requestAnimationFrame(frame), playing ? 160 : 280)
    else requestAnimationFrame(frame)
  }

  function frame(nowMs) {
    scheduleNext()
    const t = nowMs * 0.001
    const dt = Math.min(0.05, Math.max(0.001, t - lastT))
    lastT = t

    if (!readyUnlocked) {
      const tr = terrain.ready()
      setLoad(0.92 + tr * 0.08, tr < 0.75 ? 'Meshing Bengal terrain chunks in Web Workers…' : `Ready (${rendererApi.backend})`)
      if (tr >= 0.75 || t > 3.2) {
        readyUnlocked = true
        const flyBtn = $('fly')
        if (flyBtn) { flyBtn.disabled = false; flyBtn.textContent = 'Take Off' }
        setLoad(1, `Ready • ${rendererApi.backend} • ${quality.label()}`)
      }
    }

    atmosphere.breathe(dt)
    const input = controls.sample(dt, flight.gas)

    if (playing) {
      flight.gas = input.gas
      simAcc = Math.min(simAcc + dt, 0.08)
      const hStep = 0.01 // 100 Hz rigid-body substeps
      while (simAcc >= hStep) {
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
      if (flight.stall > 0.55) {
        audio.stallBeep()
        controls.vibrate(12, 220)
      }
      audio.update(flight, dt)
    }

    activeModel().animate(flight, dt, t)
    updateCamera(dt, t, input)

    // Update all world, ocean, underwater, jungle, wildlife & sky subsystems
    terrain.update(camera.position, t)
    sky.update(dt, t, flight.pos, atmosphere.weather, rendererApi)
    ocean.update(t, camera.position, flight, atmosphere.weather)
    underwater.update(dt, t, camera.position)
    jungle.update(t, camera.position, atmosphere.weather)
    wildlife.update(dt, t, camera.position)
    const gatePassed = structures.update(dt, t, flight.pos, sky.isNight, ocean.sampleWave)
    if (gatePassed) {
      audio.chime()
      controls.vibrate([14, 24, 22])
      hud.showTip(`Gate ${structures.activeGate}/${structures.gates.length}!`)
    }

    if (quality.update(dt)) rendererApi.resize(camera)
    hud.update(dt, flight, quality, rendererApi.backend, structures.nextGatePos())

    try {
      rendererApi.render(scene, camera)
    } catch (err) {
      const fEl = $('fps')
      if (fEl) fEl.setAttribute('title', 'ERR: ' + String(err?.message || err))
      console.error(err)
    }
  }

  const origErr = console.error
  console.error = (...args) => {
    const fEl = $('fps')
    if (fEl && !fEl.getAttribute('title')) fEl.setAttribute('title', 'CONSOLE_ERR: ' + args.map(String).join(' ').slice(0, 240))
    origErr.apply(console, args)
  }

  requestAnimationFrame(frame)

  // Register Service Worker for offline PWA caching
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  }
}

boot().catch((err) => {
  console.error('CloudyStorm boot error:', err)
  const note = document.getElementById('loadNote')
  if (note) note.textContent = 'Renderer error: ' + (err?.message || err)
})
