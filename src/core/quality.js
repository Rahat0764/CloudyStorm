// Quality manager: picks an initial tier from the device and keeps the frame
// rate smooth by adjusting render resolution scale during active flight only
// (never during asset decode / shader warmup spikes!).
export const TIERS = {
  low: { name: 'Low', maxDpr: 1.45, minScale: 0.74, msaa: 0, shadowMapSize: 1024, cascades: 1, shadowFar: 850, vegetation: 0.52, viewDistance: 14000, terrainDetail: 0.78, bloom: false, ao: false, aa: 'fxaa', water: 'low', clouds: 'low', fauna: 0.5 },
  medium: { name: 'Medium', maxDpr: 1.75, minScale: 0.80, msaa: 0, shadowMapSize: 1536, cascades: 1, shadowFar: 1500, vegetation: 0.85, viewDistance: 18000, terrainDetail: 0.96, bloom: true, ao: false, aa: 'fxaa', water: 'medium', clouds: 'medium', fauna: 0.8 },
  high: { name: 'High', maxDpr: 2.0, minScale: 0.85, msaa: 2, shadowMapSize: 2048, cascades: 2, shadowFar: 2600, vegetation: 1.12, viewDistance: 26000, terrainDetail: 1.05, bloom: true, ao: true, aa: 'fxaa', water: 'high', clouds: 'high', fauna: 1.05 },
  ultra: { name: 'Ultra', maxDpr: 2.25, minScale: 0.88, msaa: 2, shadowMapSize: 4096, cascades: 3, shadowFar: 4000, vegetation: 1.45, viewDistance: 34000, terrainDetail: 1.25, bloom: true, ao: true, aa: 'traa', water: 'high', clouds: 'high', fauna: 1.35 },
}
export const TIER_ORDER = ['low', 'medium', 'high', 'ultra']

import { isNativeApk, nativeCpuCores, nativeRamGb, nativeRefreshHz, nativeGpuTierHint } from './native.js'

export function isMobileDevice() {
  if (isNativeApk()) return true
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua))
}

function detectTier() {
  const mobile = isMobileDevice()
  const mem = nativeRamGb()
  const cores = nativeCpuCores()
  if (isNativeApk()) {
    // Use real Android EGL14/GLES32 silicon GPU probe (Adreno / Mali / Immortalis / Xclipse) first!
    const gpuHint = nativeGpuTierHint()
    if (gpuHint && TIERS[gpuHint]) return gpuHint
    if (mem >= 10.5 && cores >= 8) return 'high'
    return mem >= 5.2 && cores >= 6 ? 'medium' : 'low'
  }
  if (mobile) {
    if (mem >= 8 && cores >= 8) return 'high'
    return mem >= 4 && cores >= 4 ? 'medium' : 'low'
  }
  if (mem <= 4 && cores <= 4) return 'medium'
  return 'high'
}

export function createQuality() {
  const saved = localStorage.getItem('cs2.quality')
  const listeners = new Set()
  let warmupLeft = 2.5
  let acc = 0, frames = 0, lowFor = 0, highFor = 0

  const q = {
    auto: saved ? saved === 'auto' : true,
    tier: saved && saved !== 'auto' && TIERS[saved] ? saved : detectTier(),
    scale: 1,
    fps: nativeRefreshHz(),
    refreshHz: nativeRefreshHz(),
    isMobile: isMobileDevice(),
    isNative: isNativeApk(),
    get settings() { return TIERS[q.tier] },
    warmup(sec = 2.0) {
      warmupLeft = Math.max(warmupLeft, sec)
      acc = 0; frames = 0; lowFor = 0; highFor = 0
    },
    set(tier) {
      if (tier === 'auto') { q.auto = true; tier = detectTier() } else q.auto = false
      localStorage.setItem('cs2.quality', q.auto ? 'auto' : tier)
      q.tier = tier; q.scale = 1
      q.warmup(2.0)
      for (const f of listeners) f(q)
    },
    cycle() {
      const order = ['auto', ...TIER_ORDER]
      const cur = q.auto ? 'auto' : q.tier
      q.set(order[(order.indexOf(cur) + 1) % order.length])
      return q.auto ? 'Auto (' + TIERS[q.tier].name + ')' : TIERS[q.tier].name
    },
    label() { return q.auto ? 'Auto (' + TIERS[q.tier].name + ')' : TIERS[q.tier].name },
    onChange(f) { listeners.add(f); return () => listeners.delete(f) },
  }

  const target = 54
  q.update = (dt) => {
    if (warmupLeft > 0) {
      warmupLeft -= dt
      return false
    }
    acc += dt; frames++
    if (acc < 0.6) return false
    q.fps = frames / acc; acc = 0; frames = 0
    let changed = false
    if (q.fps < target - 12) { lowFor += 0.6; highFor = 0 }
    else if (q.fps > target - 2) { highFor += 0.6; lowFor = 0 }
    else { lowFor = highFor = 0 }

    if (lowFor >= 2.4) {
      const minS = q.isMobile ? Math.min(0.68, q.settings.minScale) : q.settings.minScale
      const s = Math.max(minS, q.scale - 0.06)
      if (s !== q.scale) { q.scale = s; changed = true }
      else if (q.auto && lowFor >= (q.isMobile ? 3.6 : 6.0)) {
        const i = TIER_ORDER.indexOf(q.tier)
        if (i > 0) { q.tier = TIER_ORDER[i - 1]; q.scale = 1; q.warmup(2.0); for (const f of listeners) f(q) }
        lowFor = 0
      }
      if (changed) lowFor = 0
    } else if (highFor >= 2.4 && q.scale < 1) {
      q.scale = Math.min(1, q.scale + 0.07); changed = true; highFor = 0
    }
    return changed
  }
  return q
}
