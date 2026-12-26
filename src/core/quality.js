// Quality manager: picks an initial tier from the device and keeps the frame
// rate smooth by adjusting the render resolution scale at runtime.
// Every system reads `quality.settings` (and may subscribe to changes).

export const TIERS = {
  low: { name: 'Low', maxDpr: 1.25, minScale: 0.62, shadowMapSize: 1024, cascades: 1, shadowFar: 750, vegetation: 0.42, viewDistance: 12000, terrainDetail: 0.75, bloom: false, ao: false, aa: 'fxaa', water: 'low', clouds: 'low', fauna: 0.42 },
  medium: { name: 'Medium', maxDpr: 1.65, minScale: 0.72, shadowMapSize: 2048, cascades: 1, shadowFar: 1300, vegetation: 0.72, viewDistance: 16000, terrainDetail: 0.92, bloom: true, ao: false, aa: 'fxaa', water: 'medium', clouds: 'medium', fauna: 0.75 },
  high: { name: 'High', maxDpr: 2.0, minScale: 0.75, shadowMapSize: 2048, cascades: 3, shadowFar: 2600, vegetation: 1.05, viewDistance: 24000, terrainDetail: 1.0, bloom: true, ao: true, aa: 'fxaa', water: 'high', clouds: 'high', fauna: 1.0 },
  ultra: { name: 'Ultra', maxDpr: 2.25, minScale: 0.78, shadowMapSize: 4096, cascades: 4, shadowFar: 4000, vegetation: 1.5, viewDistance: 32000, terrainDetail: 1.25, bloom: true, ao: true, aa: 'traa', water: 'high', clouds: 'high', fauna: 1.3 },
}
export const TIER_ORDER = ['low', 'medium', 'high', 'ultra']

export function isMobileDevice() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua))
}

function detectTier() {
  const mobile = isMobileDevice()
  const mem = navigator.deviceMemory || 8
  const cores = navigator.hardwareConcurrency || 4
  if (mobile) return mem >= 6 && cores >= 6 ? 'medium' : 'low'
  if (mem <= 4 || cores <= 4) return 'medium'
  return 'high'
}

export function createQuality() {
  const saved = localStorage.getItem('cs2.quality')
  const listeners = new Set()
  const q = {
    auto: saved ? saved === 'auto' : true,
    tier: saved && saved !== 'auto' && TIERS[saved] ? saved : detectTier(),
    scale: 1, // dynamic resolution multiplier (0..1)
    fps: 60,
    isMobile: isMobileDevice(),
    get settings() { return TIERS[q.tier] },
    set(tier) {
      if (tier === 'auto') { q.auto = true; tier = detectTier() } else q.auto = false
      localStorage.setItem('cs2.quality', q.auto ? 'auto' : tier)
      q.tier = tier; q.scale = 1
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
  // --- runtime adaptation (dynamic resolution, then tier drop as last resort)
  let acc = 0, frames = 0, lowFor = 0, highFor = 0
  const target = 56
  q.update = (dt) => {
    acc += dt; frames++
    if (acc < 0.5) return false
    q.fps = frames / acc; acc = 0; frames = 0
    let changed = false
    if (q.fps < target - 10) { lowFor += 0.5; highFor = 0 } else if (q.fps > target - 2) { highFor += 0.5; lowFor = 0 } else { lowFor = highFor = 0 }
    if (lowFor >= 1.5) {
      const s = Math.max(q.settings.minScale, q.scale - 0.07)
      if (s !== q.scale) { q.scale = s; changed = true }
      else if (q.auto && lowFor >= 4.5) {
        const i = TIER_ORDER.indexOf(q.tier)
        if (i > 0) { q.tier = TIER_ORDER[i - 1]; q.scale = 1; for (const f of listeners) f(q) }
        lowFor = 0
      }
      if (changed) lowFor = 0
    } else if (highFor >= 2.5 && q.scale < 1) {
      q.scale = Math.min(1, q.scale + 0.06); changed = true; highFor = 0
    }
    return changed
  }
  return q
}
