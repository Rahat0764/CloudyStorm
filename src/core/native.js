// Native Android Hardware Bridge (`window.CloudyStormNative` injected by MainActivity.kt):
// - Detects full-offline Android APK runtime (`appassets.androidplatform.net`) so all 86.4 MB
//   assets stream straight from memory-mapped (`mmap`) APK AssetManager with zero downloads
//   and zero duplicate Cache Storage writes.
// - Reads real unmasked Android hardware CPU cores, physical RAM (GB), Display Refresh Rate
//   (60/90/120/144 Hz), and Android 12+ GameMode (`Performance` / `Standard` / `Battery`).
// - Feeds per-frame CPU/GPU work durations to Android ADPF (`PerformanceHintManager.Session`)
//   so the Linux kernel pins render & terrain threads onto Big/Prime CPU cores.
// - Connects directly to native Android `VibrationEffect` haptics and 120 Hz `SensorManager`
//   (`TYPE_GAME_ROTATION_VECTOR`) gyroscope without browser permission dialogs.

export function getNativeBridge() {
  if (typeof window === 'undefined') return null
  return window.CloudyStormNative || null
}

export function isNativeApk() {
  if (typeof window === 'undefined') return false
  return Boolean(
    window.CloudyStormNative ||
    (typeof location !== 'undefined' && location.hostname === 'appassets.androidplatform.net'),
  )
}

export function nativeCpuCores() {
  const b = getNativeBridge()
  if (b && typeof b.getCpuCores === 'function') {
    const c = Number(b.getCpuCores())
    if (Number.isFinite(c) && c >= 1) return c
  }
  return (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 6
}

export function nativeRamGb() {
  const b = getNativeBridge()
  if (b && typeof b.getDeviceRamGb === 'function') {
    const r = Number(b.getDeviceRamGb())
    if (Number.isFinite(r) && r >= 1) return r
  }
  return (typeof navigator !== 'undefined' && navigator.deviceMemory) || 6
}

export function nativeRefreshHz() {
  const b = getNativeBridge()
  if (b && typeof b.getRefreshRate === 'function') {
    const hz = Number(b.getRefreshRate())
    if (Number.isFinite(hz) && hz >= 30) return Math.round(hz)
  }
  return 60
}

export function nativeGameModeLabel() {
  const b = getNativeBridge()
  if (b && typeof b.getGameMode === 'function') {
    try { return String(b.getGameMode() || 'Performance') } catch { /* ignore */ }
  }
  return 'Performance'
}

export function nativeGpuRenderer() {
  const b = getNativeBridge()
  if (b && typeof b.getGpuRenderer === 'function') {
    try { return String(b.getGpuRenderer() || '').trim() } catch { /* ignore */ }
  }
  return ''
}

export function nativeGpuApiInfo() {
  const b = getNativeBridge()
  if (b && typeof b.getGpuApiInfo === 'function') {
    try { return String(b.getGpuApiInfo() || '').trim() } catch { /* ignore */ }
  }
  return ''
}

export function nativeGpuTierHint() {
  const b = getNativeBridge()
  if (b && typeof b.getGpuTierHint === 'function') {
    try {
      const t = String(b.getGpuTierHint() || '').trim()
      if (t === 'low' || t === 'medium' || t === 'high' || t === 'ultra') return t
    } catch { /* ignore */ }
  }
  return ''
}

export function nativeSetGameplayState(isLoading, isPlaying) {
  const b = getNativeBridge()
  if (!b || typeof b.setGameplayState !== 'function') return
  try { b.setGameplayState(Boolean(isLoading), Boolean(isPlaying)) } catch { /* ignore */ }
}

export function nativeReportFrameNs(workNs) {
  const b = getNativeBridge()
  if (!b || typeof b.reportFrameNs !== 'function') return
  try { b.reportFrameNs(Math.max(100000, Math.round(workNs))) } catch { /* ignore */ }
}

export function nativeVibrate(pattern = 12) {
  const b = getNativeBridge()
  if (!b) return false
  try {
    if (Array.isArray(pattern) && typeof b.vibratePattern === 'function') {
      b.vibratePattern(pattern.map((n) => Math.max(1, Math.round(n))).join(','))
      return true
    }
    if (typeof b.vibrate === 'function') {
      const ms = Array.isArray(pattern) ? (pattern[0] || 14) : Number(pattern) || 14
      b.vibrate(Math.max(1, Math.round(ms)))
      return true
    }
  } catch { /* ignore */ }
  return false
}

export function nativeSetGyroEnabled(enabled) {
  const b = getNativeBridge()
  if (!b || typeof b.setGyroEnabled !== 'function') return false
  try {
    b.setGyroEnabled(Boolean(enabled))
    return true
  } catch {
    return false
  }
}

export function nativeReadGyro() {
  const b = getNativeBridge()
  if (!b || typeof b.getGyroAxes !== 'function') return null
  try {
    const raw = b.getGyroAxes()
    if (!raw) return null
    const parts = String(raw).split(',')
    if (parts.length < 2) return null
    const roll = Number(parts[0])
    const pitch = Number(parts[1])
    if (!Number.isFinite(roll) || !Number.isFinite(pitch)) return null
    return { roll, pitch }
  } catch {
    return null
  }
}
