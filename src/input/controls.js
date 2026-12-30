// Unified Flight Input System:
// - Multi-touch Virtual Joystick + Vertical Throttle Slider + Boost/Flap/Brake/Rudder
// - Phone Tilt (Gyroscope DeviceOrientation) steering with auto-calibration & orientation awareness
// - Haptic vibration feedback (touchdown, water splash, afterburner, stall, UI detents)
// - Customizable touch button size, X/Y position margins, opacity & left/right hand swap
// - Full PlayStation / Xbox Gamepad (with L1/R1 zero-skid flat turn) + Desktop Keyboard & Mouse orbit
import { isNativeApk, nativeVibrate, nativeSetGyroEnabled, nativeReadGyro } from '../core/native.js'

const clamp = (x, a = -1, b = 1) => Math.max(a, Math.min(b, x))

const DEFAULT_CFG = {
  scale: 1.0,
  marginX: 5.5,
  marginY: 6.0,
  opacity: 0.88,
  gyro: false,
  gyroSens: 1.0,
  haptics: true,
  swapHands: false,
  invertPitch: false,
}

export function createControls({ onToggleFlaps, onSwitchAircraft, onCycleCamera, onCycleWeather, onCycleTime, onCycleHud, onTogglePause, onToggleMute }) {
  let cfg = { ...DEFAULT_CFG }
  try {
    const saved = JSON.parse(localStorage.getItem('cs2.touchCfg') || 'null')
    if (saved && typeof saved === 'object') cfg = { ...DEFAULT_CFG, ...saved }
  } catch { /* ignore */ }

  const state = {
    mode: matchMedia('(pointer: coarse)').matches ? 'touch' : 'kbd',
    pitch: 0, roll: 0, yaw: 0,
    throttleDelta: 0, throttleAbs: null,
    flaps: false, brake: false, boost: false,
    camOrbitX: 0, camOrbitY: 0,
  }

  function saveCfg() {
    try { localStorage.setItem('cs2.touchCfg', JSON.stringify(cfg)) } catch { /* ignore */ }
    applyCfgToDom()
  }

  function applyCfgToDom() {
    const root = document.documentElement.style
    root.setProperty('--touch-scale', String(cfg.scale))
    root.setProperty('--touch-x', cfg.marginX + '%')
    root.setProperty('--touch-y', cfg.marginY + '%')
    root.setProperty('--touch-alpha', String(cfg.opacity))
    document.body.classList.toggle('swap-hands', !!cfg.swapHands)
    const gyroBtn = document.getElementById('gyroBtn')
    if (gyroBtn) {
      gyroBtn.textContent = cfg.gyro ? 'Gyro: On' : 'Gyro: Off'
      gyroBtn.classList.toggle('on', !!cfg.gyro)
      gyroBtn.setAttribute('aria-pressed', String(!!cfg.gyro))
    }
    const topLbl = document.getElementById('padTopLbl')
    const botLbl = document.getElementById('padBotLbl')
    if (topLbl) topLbl.textContent = cfg.invertPitch ? '▲ UP' : '▼ DN'
    if (botLbl) botLbl.textContent = cfg.invertPitch ? '▼ DN' : '▲ UP'
  }

  function setMode(m) {
    if (state.mode === m) return
    state.mode = m
    document.body.classList.remove('mode-touch', 'mode-kbd', 'mode-pad')
    document.body.classList.add('mode-' + m)
  }
  document.body.classList.add('mode-' + state.mode)
  applyCfgToDom()

  // ---------------- Haptic Vibration Feedback (Native Android VibrationEffect + Web Fallback) ----------------
  let lastHaptic = 0
  function vibrate(pattern = 12, minGapMs = 45) {
    if (!cfg.haptics) return
    const now = performance.now()
    if (now - lastHaptic < minGapMs) return
    lastHaptic = now
    if (nativeVibrate(pattern)) return
    if (typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(pattern) } catch { /* ignore */ }
    }
  }

  // ---------------- Keyboard & Mouse Orbit ----------------
  const keys = new Set()
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return
    const dlg = document.getElementById('touchDialog')
    const menuOpen = !document.getElementById('menu')?.hidden
    if (!dlg?.open && !menuOpen && (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'PageUp' || e.code === 'PageDown')) {
      e.preventDefault()
    }
    setMode('kbd')
    const k = e.code
    keys.add(k)
    if (e.repeat) return
    if (k === 'KeyG') { state.flaps = !state.flaps; onToggleFlaps?.(state.flaps) }
    else if (k === 'KeyJ') onSwitchAircraft?.()
    else if (k === 'KeyC') onCycleCamera?.()
    else if (k === 'KeyM') onCycleWeather?.()
    else if (k === 'KeyN') onCycleTime?.()
    else if (k === 'KeyH') onCycleHud?.()
    else if (k === 'KeyV') onToggleMute?.()
    else if (k === 'KeyP' || k === 'Escape') {
      const dlg = document.getElementById('touchDialog')
      if (dlg?.open) return
      onTogglePause?.()
    }
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))
  window.addEventListener('blur', () => keys.clear())

  // Mouse drag on canvas orbits external camera smoothly
  let mouseDragging = false, lastMX = 0, lastMY = 0
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.target?.tagName === 'CANVAS') {
      mouseDragging = true; lastMX = e.clientX; lastMY = e.clientY
    }
  })
  window.addEventListener('pointermove', (e) => {
    if (!mouseDragging || e.pointerType !== 'mouse') return
    state.camOrbitX = clamp(state.camOrbitX - (e.clientX - lastMX) * 0.005, -Math.PI, Math.PI)
    state.camOrbitY = clamp(state.camOrbitY + (e.clientY - lastMY) * 0.004, -0.65, 0.95)
    lastMX = e.clientX; lastMY = e.clientY
  })
  window.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') mouseDragging = false
  })

  // ---------------- Virtual Joystick, Throttle Slider & Touch Buttons ----------------
  let joyX = 0, joyY = 0, joyId = null
  let thrId = null
  let touchRudL = false, touchRudR = false, touchBoost = false, touchBrake = false
  let touchClimb = false, touchDive = false
  let lastDetent = -1

  function bindTouchControls() {
    const pad = document.getElementById('pad')
    const stick = document.getElementById('stick')
    const power = document.getElementById('power')
    const boostBtn = document.getElementById('boost')
    const flapBtn = document.getElementById('flap')
    const brakeBtn = document.getElementById('brake')
    const rudL = document.getElementById('rudL')
    const rudR = document.getElementById('rudR')
    const climbBtn = document.getElementById('climbBtn')
    const diveBtn = document.getElementById('diveBtn')

    if (pad && stick) {
      const updateStick = (e) => {
        const r = pad.getBoundingClientRect()
        const cx = r.left + r.width * 0.5, cy = r.top + r.height * 0.5
        const maxR = Math.max(24, r.width * 0.39)
        let dx = (e.clientX - cx) / maxR
        let dy = (e.clientY - cy) / maxR
        const len = Math.hypot(dx, dy)
        if (len > 1) { dx /= len; dy /= len }
        // Small radial deadzone + gentle fine-control curve
        const dz = 0.055
        const lin = len < dz ? 0 : (Math.min(1, len) - dz) / (1 - dz)
        const mag = lin * (0.78 + 0.22 * lin)
        const ang = Math.atan2(dy, dx)
        joyX = Math.cos(ang) * mag
        joyY = Math.sin(ang) * mag
        stick.style.transform = `translate(calc(-50% + ${dx * maxR * 0.72}px), calc(-50% + ${dy * maxR * 0.72}px))`
      }
      pad.addEventListener('pointerdown', (e) => {
        setMode('touch'); joyId = e.pointerId; pad.setPointerCapture(e.pointerId)
        vibrate(8); updateStick(e)
      })
      pad.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) updateStick(e) })
      const releaseJoy = (e) => {
        if (e.pointerId !== joyId) return
        joyId = null; joyX = 0; joyY = 0
        stick.style.transform = 'translate(-50%, -50%)'
      }
      pad.addEventListener('pointerup', releaseJoy)
      pad.addEventListener('pointercancel', releaseJoy)
    }

    if (power) {
      const updatePower = (e) => {
        const r = power.getBoundingClientRect()
        const padPx = 18
        const frac = clamp(1 - (e.clientY - (r.top + padPx)) / Math.max(20, r.height - padPx * 2), 0, 1)
        state.throttleAbs = frac
        const detent = frac < 0.04 ? 0 : frac > 0.96 ? 2 : Math.abs(frac - 0.5) < 0.03 ? 1 : -1
        if (detent !== -1 && detent !== lastDetent) vibrate(10, 80)
        lastDetent = detent
      }
      power.addEventListener('pointerdown', (e) => {
        setMode('touch'); thrId = e.pointerId; power.setPointerCapture(e.pointerId)
        updatePower(e)
      })
      power.addEventListener('pointermove', (e) => { if (e.pointerId === thrId) updatePower(e) })
      const releasePower = (e) => { if (e.pointerId === thrId) { thrId = null; state.throttleAbs = null } }
      power.addEventListener('pointerup', releasePower)
      power.addEventListener('pointercancel', releasePower)
    }

    const bindHold = (el, setter, vib = 12) => {
      if (!el) return
      el.addEventListener('pointerdown', (e) => {
        setMode('touch'); el.setPointerCapture(e.pointerId); el.classList.add('on')
        vibrate(vib); setter(true)
      })
      const up = () => { el.classList.remove('on'); setter(false) }
      el.addEventListener('pointerup', up)
      el.addEventListener('pointercancel', up)
    }
    bindHold(boostBtn, (v) => { touchBoost = v }, [18, 16, 26])
    bindHold(brakeBtn, (v) => { touchBrake = v }, 14)
    bindHold(rudL, (v) => { touchRudL = v }, 10)
    bindHold(rudR, (v) => { touchRudR = v }, 10)
    bindHold(climbBtn, (v) => { touchClimb = v }, 10)
    bindHold(diveBtn, (v) => { touchDive = v }, 10)

    if (flapBtn) {
      flapBtn.addEventListener('click', () => {
        setMode('touch')
        state.flaps = !state.flaps
        flapBtn.classList.toggle('on', state.flaps)
        vibrate([12, 22, 12])
        onToggleFlaps?.(state.flaps)
      })
    }
  }

  // ---------------- Phone Tilt (Gyroscope) Steering ----------------
  let rawBeta = 0, rawGamma = 0, gyroBasePitch = null, gyroBaseRoll = null, hasGyroEvent = false

  function readTiltAxes() {
    if (isNativeApk()) {
      const ng = nativeReadGyro()
      if (ng) return ng
    }
    const angle = (screen.orientation && typeof screen.orientation.angle === 'number')
      ? screen.orientation.angle
      : (typeof window.orientation === 'number' ? window.orientation : 0)
    // Map beta/gamma to screen-relative pitch & roll across portrait and landscape orientations
    if (angle === 90) return { roll: rawBeta, pitch: -rawGamma }
    if (angle === -90 || angle === 270) return { roll: -rawBeta, pitch: rawGamma }
    return { roll: rawGamma, pitch: rawBeta }
  }

  function onDeviceOrientation(e) {
    if (e.beta == null || e.gamma == null) return
    hasGyroEvent = true
    rawBeta = e.beta
    rawGamma = e.gamma
    if (gyroBasePitch === null) calibrateGyro()
  }

  function calibrateGyro() {
    const t = readTiltAxes()
    gyroBasePitch = t.pitch
    gyroBaseRoll = t.roll
    vibrate([10, 20, 10])
  }

  async function toggleGyro(forceVal) {
    const next = typeof forceVal === 'boolean' ? forceVal : !cfg.gyro
    if (next && !isNativeApk() && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const res = await DeviceOrientationEvent.requestPermission()
        if (res !== 'granted') return false
      } catch { return false }
    }
    cfg.gyro = next
    if (isNativeApk()) {
      nativeSetGyroEnabled(next)
      if (next) { hasGyroEvent = true; gyroBasePitch = null }
    } else if (next) {
      gyroBasePitch = null
      window.addEventListener('deviceorientation', onDeviceOrientation)
    } else {
      window.removeEventListener('deviceorientation', onDeviceOrientation)
    }
    saveCfg()
    return cfg.gyro
  }
  if (cfg.gyro) {
    if (isNativeApk()) { nativeSetGyroEnabled(true); hasGyroEvent = true }
    else window.addEventListener('deviceorientation', onDeviceOrientation)
  }

  // ---------------- Gamepad Polling (DualSense / Xbox) ----------------
  const prevBtn = []
  function pollGamepad(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : []
    let gp = null
    for (const p of pads) if (p && p.connected) { gp = p; break }
    if (!gp) return null

    const dz = (v) => Math.abs(v) < 0.11 ? 0 : (v - Math.sign(v) * 0.11) / 0.89
    const lx = dz(gp.axes[0] || 0), ly = dz(gp.axes[1] || 0)
    const rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0)
    const btn = (i) => gp.buttons[i]?.pressed || false
    const val = (i) => gp.buttons[i]?.value || 0

    const anyActivity = Math.hypot(lx, ly, rx, ry) > 0.15 || gp.buttons.some(b => b?.pressed)
    if (anyActivity) setMode('pad')

    const tap = (i) => {
      const p = btn(i), was = !!prevBtn[i]
      prevBtn[i] = p
      return p && !was
    }
    if (tap(2)) { state.flaps = !state.flaps; onToggleFlaps?.(state.flaps) } // Square / X
    if (tap(1)) onSwitchAircraft?.()                                         // Circle / B
    if (tap(3)) onCycleCamera?.()                                            // Triangle / Y
    if (tap(15)) onCycleWeather?.()                                          // D-Pad Right
    if (tap(12)) onCycleTime?.()                                             // D-Pad Up
    if (tap(13)) onCycleHud?.()                                              // D-Pad Down
    if (tap(10)) onToggleMute?.()                                            // L3
    if (tap(9)) onTogglePause?.()                                            // Options / Start

    if (state.mode !== 'pad') return null
    state.camOrbitX = clamp(state.camOrbitX + rx * dt * 2.1, -Math.PI, Math.PI)
    state.camOrbitY = clamp(state.camOrbitY + ry * dt * 1.6, -0.65, 0.95)
    if (tap(11)) { state.camOrbitX = 0; state.camOrbitY = 0 } // R3 resets free-look

    return {
      roll: lx,
      pitch: ly,
      yaw: (val(5) - val(4)), // R1 - L1 zero-skid flat turn!
      throttleDelta: (val(7) - (val(6) > 0.15 && !btn(0) ? val(6) * 0.55 : 0)) * dt * 0.72,
      boost: btn(0),          // Cross / A
      brake: val(6) > 0.45,   // L2
    }
  }

  // ---------------- Main Per-Frame Sample ----------------
  let smoothPitch = 0, smoothRoll = 0, smoothYaw = 0

  function sample(dt, currentGas) {
    const padOut = pollGamepad(dt)

    // Keyboard axes (W/S & Up/Down stick pitch, plus explicit PageUp = Climb, PageDown = Descend!)
    const pitchSign = cfg.invertPitch ? -1 : 1
    const stickKeyPitch = ((keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0)) * pitchSign
    const directClimbKey = (keys.has('PageUp') || keys.has('KeyX') ? 0.92 : 0) - (keys.has('PageDown') || keys.has('KeyZ') ? 0.92 : 0)
    const kPitch = stickKeyPitch + directClimbKey
    const kRoll = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)
    const kYaw = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0)
    const kThr = (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyR') || keys.has('Equal') ? 1 : 0)
      - (keys.has('ControlLeft') || keys.has('KeyF') || keys.has('Minus') ? 1 : 0)
    const kBoost = keys.has('Space')
    const kBrake = keys.has('KeyB')

    // Gyro tilt contribution (120Hz Native SensorManager or Web DeviceOrientation)
    let gRoll = 0, gPitch = 0
    if (cfg.gyro && (hasGyroEvent || isNativeApk())) {
      const t = readTiltAxes()
      if (gyroBasePitch === null && (t.roll !== 0 || t.pitch !== 0)) {
        gyroBasePitch = t.pitch
        gyroBaseRoll = t.roll
      }
      if (gyroBasePitch !== null) {
        const dzTilt = (deg) => Math.abs(deg) < 1.2 ? 0 : deg - Math.sign(deg) * 1.2
        gRoll = clamp((dzTilt(t.roll - gyroBaseRoll) / 27) * cfg.gyroSens, -1, 1)
        gPitch = clamp((dzTilt(t.pitch - gyroBasePitch) / 23) * cfg.gyroSens, -1, 1) * pitchSign
      }
    }

    let nextGas = currentGas
    if (state.throttleAbs !== null) nextGas = state.throttleAbs
    else if (padOut) nextGas = clamp(currentGas + padOut.throttleDelta, 0, 1)
    else if (kThr !== 0) nextGas = clamp(currentGas + kThr * dt * 0.68, 0, 1)

    // Update throttle slider visual knob & thruster HUD bar
    const lever = document.getElementById('lever')
    if (lever) lever.style.top = `${18 + (1 - nextGas) * 70}%`

    // Dedicated touch ▲ UP (always climb) & ▼ DN (always descend) buttons + joystick pitch
    const directTouchPitch = (touchClimb ? 0.92 : 0) - (touchDive ? 0.92 : 0)
    const rawPitch = clamp((padOut ? padOut.pitch * pitchSign : 0) + kPitch + joyY * pitchSign + gPitch + directTouchPitch, -1, 1)
    const rawRoll = clamp((padOut ? padOut.roll : 0) + kRoll + joyX + gRoll, -1, 1)
    const rawYaw = clamp((padOut ? padOut.yaw : 0) + kYaw + (touchRudR ? 1 : 0) - (touchRudL ? 1 : 0), -1, 1)

    // Fast low-pass filter kills mobile touch digitizer & gyro sensor micro-tremor without input lag
    const ease = 1 - Math.exp(-Math.max(0.001, dt) * (cfg.gyro ? 18 : 28))
    smoothPitch += (rawPitch - smoothPitch) * ease
    smoothRoll += (rawRoll - smoothRoll) * ease
    smoothYaw += (rawYaw - smoothYaw) * ease
    if (Math.abs(smoothPitch) < 1e-4 && rawPitch === 0) smoothPitch = 0
    if (Math.abs(smoothRoll) < 1e-4 && rawRoll === 0) smoothRoll = 0
    if (Math.abs(smoothYaw) < 1e-4 && rawYaw === 0) smoothYaw = 0

    const boost = !!(kBoost || touchBoost || padOut?.boost)
    const brake = !!(kBrake || touchBrake || padOut?.brake)

    return {
      gas: nextGas,
      pitch: smoothPitch,
      roll: smoothRoll,
      yaw: smoothYaw,
      flaps: state.flaps,
      boost,
      brake,
      mode: state.mode,
      camOrbitX: state.camOrbitX,
      camOrbitY: state.camOrbitY,
    }
  }

  function bindTouchCustomizerDialog() {
    const dlg = document.getElementById('touchDialog')
    const openBtn = document.getElementById('touchCfgBtn')
    const gyroBtn = document.getElementById('gyroBtn')
    if (gyroBtn) gyroBtn.addEventListener('click', () => toggleGyro())
    if (!dlg) return

    // Fallback light-dismiss where closedby="any" is unsupported (per Modern Web Guidance)
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = dlg.getBoundingClientRect()
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
      }
      let pressedOutside = false
      dlg.addEventListener('pointerdown', (e) => { pressedOutside = outside(e) })
      dlg.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) dlg.close() })
    }

    const syncForm = () => {
      const setVal = (id, v, txtId, fmt) => {
        const el = document.getElementById(id)
        if (el) el.value = String(v)
        const t = txtId && document.getElementById(txtId)
        if (t) t.textContent = fmt(v)
      }
      setVal('cfgScale', cfg.scale, 'cfgScaleVal', v => Math.round(v * 100) + '%')
      setVal('cfgMarginX', cfg.marginX, 'cfgMarginXVal', v => v.toFixed(1) + '%')
      setVal('cfgMarginY', cfg.marginY, 'cfgMarginYVal', v => v.toFixed(1) + '%')
      setVal('cfgOpacity', cfg.opacity, 'cfgOpacityVal', v => Math.round(v * 100) + '%')
      setVal('cfgGyroSens', cfg.gyroSens, 'cfgGyroSensVal', v => v.toFixed(1) + '×')
      const hap = document.getElementById('cfgHaptics'); if (hap) hap.checked = !!cfg.haptics
      const swp = document.getElementById('cfgSwap'); if (swp) swp.checked = !!cfg.swapHands
      const inv = document.getElementById('cfgInvertPitch'); if (inv) inv.checked = !!cfg.invertPitch
      const gyr = document.getElementById('cfgGyro'); if (gyr) gyr.checked = !!cfg.gyro
    }

    if (openBtn) {
      openBtn.addEventListener('click', () => {
        syncForm()
        dlg.showModal()
      })
    }

    const bindRange = (id, key) => {
      const el = document.getElementById(id)
      if (!el) return
      el.addEventListener('input', () => {
        cfg[key] = parseFloat(el.value)
        saveCfg()
        syncForm()
      })
    }
    bindRange('cfgScale', 'scale')
    bindRange('cfgMarginX', 'marginX')
    bindRange('cfgMarginY', 'marginY')
    bindRange('cfgOpacity', 'opacity')
    bindRange('cfgGyroSens', 'gyroSens')

    document.getElementById('cfgHaptics')?.addEventListener('change', (e) => {
      cfg.haptics = e.target.checked; saveCfg(); if (cfg.haptics) vibrate(15)
    })
    document.getElementById('cfgSwap')?.addEventListener('change', (e) => {
      cfg.swapHands = e.target.checked; saveCfg()
    })
    document.getElementById('cfgInvertPitch')?.addEventListener('change', (e) => {
      cfg.invertPitch = e.target.checked; saveCfg()
    })
    document.getElementById('cfgGyro')?.addEventListener('change', async (e) => {
      const ok = await toggleGyro(e.target.checked)
      e.target.checked = ok
    })
    document.getElementById('cfgCalibrate')?.addEventListener('click', () => calibrateGyro())
    document.getElementById('cfgReset')?.addEventListener('click', () => {
      const keepGyro = cfg.gyro
      cfg = { ...DEFAULT_CFG, gyro: keepGyro }
      saveCfg()
      syncForm()
    })
  }

  return {
    get cfg() { return cfg },
    get flaps() { return state.flaps },
    setFlaps(on) { state.flaps = !!on; document.getElementById('flap')?.classList.toggle('on', state.flaps) },
    resetOrbit() { state.camOrbitX = 0; state.camOrbitY = 0 },
    bindDom() { bindTouchControls(); bindTouchCustomizerDialog(); applyCfgToDom() },
    vibrate,
    calibrateGyro,
    toggleGyro,
    sample,
  }
}
