// Persistent Browser Asset Installer for CloudyStorm (~86.4 MB CC0 PBR & glTF pack).
// - Checks Cache Storage (`cloudystorm-assets-v1`) on startup so already-installed
//   browsers skip straight to the `Play` button with zero re-downloading.
// - Streams missing assets chunk-by-chunk with 4x exponential-backoff retry per file
//   (resilient on slow/flaky 4G mobile connections) and stores them persistently
//   via Cache Storage + `navigator.storage.persist()`.
// - Reports live percentage (%), downloaded MB, remaining MB, speed, and ETA.

import { isNativeApk } from './native.js'

export const ASSET_CACHE = 'cloudystorm-assets-v1'
const INSTALL_FLAG_KEY = 'cs2.installed.v1'

const BASE = (import.meta.env?.BASE_URL || './') + 'assets/'
export const assetUrl = (p) => BASE + p

// Exact byte sizes of all 31 CC0 assets in public/assets/ (86,375,786 bytes = 86.4 MB)
export const ASSET_MANIFEST = [
  { path: 'hdri/sky_1k.hdr', bytes: 5451493, mime: 'application/octet-stream' },
  { path: 'models/BarramundiFish.glb', bytes: 517572, mime: 'model/gltf-binary' },
  { path: 'models/calathea_orbifolia_01.glb', bytes: 1872464, mime: 'model/gltf-binary' },
  { path: 'models/Duck.glb', bytes: 120484, mime: 'model/gltf-binary' },
  { path: 'models/fern_02.glb', bytes: 1143580, mime: 'model/gltf-binary' },
  { path: 'models/Flamingo.glb', bytes: 77428, mime: 'model/gltf-binary' },
  { path: 'models/Fox.glb', bytes: 162852, mime: 'model/gltf-binary' },
  { path: 'models/Horse.glb', bytes: 181808, mime: 'model/gltf-binary' },
  { path: 'models/Parrot.glb', bytes: 97024, mime: 'model/gltf-binary' },
  { path: 'models/Stork.glb', bytes: 76852, mime: 'model/gltf-binary' },
  { path: 'tex/bark_diff.jpg', bytes: 2356592, mime: 'image/jpeg' },
  { path: 'tex/bark_nor.jpg', bytes: 3707907, mime: 'image/jpeg' },
  { path: 'tex/canopy_spray.png', bytes: 673843, mime: 'image/png' },
  { path: 'tex/dirt_diff.jpg', bytes: 3053062, mime: 'image/jpeg' },
  { path: 'tex/dirt_nor.jpg', bytes: 4914156, mime: 'image/jpeg' },
  { path: 'tex/forest_diff.jpg', bytes: 4529321, mime: 'image/jpeg' },
  { path: 'tex/forest_nor.jpg', bytes: 5288849, mime: 'image/jpeg' },
  { path: 'tex/grass_diff.jpg', bytes: 2624635, mime: 'image/jpeg' },
  { path: 'tex/grass_nor.jpg', bytes: 3799025, mime: 'image/jpeg' },
  { path: 'tex/moon_1024.jpg', bytes: 238093, mime: 'image/jpeg' },
  { path: 'tex/mud_diff.jpg', bytes: 2969433, mime: 'image/jpeg' },
  { path: 'tex/mud_nor.jpg', bytes: 5110104, mime: 'image/jpeg' },
  { path: 'tex/palmbark_diff.jpg', bytes: 7622678, mime: 'image/jpeg' },
  { path: 'tex/palmbark_nor.jpg', bytes: 6847879, mime: 'image/jpeg' },
  { path: 'tex/rock_diff.jpg', bytes: 3670277, mime: 'image/jpeg' },
  { path: 'tex/rock_nor.jpg', bytes: 4761056, mime: 'image/jpeg' },
  { path: 'tex/sand_diff.jpg', bytes: 3552676, mime: 'image/jpeg' },
  { path: 'tex/sand_nor.jpg', bytes: 4630126, mime: 'image/jpeg' },
  { path: 'tex/snow_diff.jpg', bytes: 1314409, mime: 'image/jpeg' },
  { path: 'tex/snow_nor.jpg', bytes: 4761595, mime: 'image/jpeg' },
  { path: 'tex/waternormals.jpg', bytes: 248813, mime: 'image/jpeg' },
]

export const TOTAL_ASSET_BYTES = ASSET_MANIFEST.reduce((sum, a) => sum + a.bytes, 0)

export function formatMB(bytes) {
  return `${(Math.max(0, bytes) / 1e6).toFixed(1)} MB`
}

export function formatSpeed(bps) {
  if (!bps || bps < 256) return ''
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(1)} MB/s`
  return `${Math.max(1, Math.round(bps / 1e3))} KB/s`
}

export function formatEta(sec) {
  if (sec == null || !isFinite(sec) || sec < 0) return 'Calculating time…'
  if (sec <= 1) return '< 1s left'
  const s = Math.ceil(sec)
  if (s < 60) return `~${s}s left`
  const m = Math.floor(s / 60)
  const rem = s % 60
  if (m < 60) return rem > 0 ? `~${m}m ${rem}s left` : `~${m}m left`
  const h = Math.floor(m / 60)
  return `~${h}h ${m % 60}m left`
}

export async function openAssetCache() {
  if (typeof caches === 'undefined') return null
  try {
    return await caches.open(ASSET_CACHE)
  } catch {
    return null
  }
}

export async function checkInstallStatus() {
  if (isNativeApk()) {
    return {
      installed: true,
      nativeApk: true,
      cachedBytes: TOTAL_ASSET_BYTES,
      totalBytes: TOTAL_ASSET_BYTES,
      missing: [],
      cacheAvailable: true,
    }
  }
  const cache = await openAssetCache()
  if (!cache) {
    return {
      installed: false,
      cachedBytes: 0,
      totalBytes: TOTAL_ASSET_BYTES,
      missing: [...ASSET_MANIFEST],
      cacheAvailable: false,
    }
  }

  let cachedBytes = 0
  const missing = []
  await Promise.all(
    ASSET_MANIFEST.map(async (item) => {
      const url = assetUrl(item.path)
      try {
        const hit = await cache.match(url, { ignoreSearch: true })
        if (hit && hit.ok) {
          cachedBytes += item.bytes
        } else {
          missing.push(item)
        }
      } catch {
        missing.push(item)
      }
    }),
  )

  const installed = missing.length === 0
  try {
    if (installed) localStorage.setItem(INSTALL_FLAG_KEY, '1')
    else localStorage.removeItem(INSTALL_FLAG_KEY)
  } catch { /* ignore */ }

  return {
    installed,
    cachedBytes,
    totalBytes: TOTAL_ASSET_BYTES,
    missing,
    cacheAvailable: true,
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function streamAssetWithRetry(item, cache, onFileProgress, signal) {
  const url = assetUrl(item.path)
  const maxAttempts = 4
  let lastErr = null

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (signal?.aborted) throw new Error('Install cancelled')
    if (attempt > 0) {
      onFileProgress(0, 0)
      await sleep(600 * Math.pow(2, attempt - 1))
    }

    try {
      const res = await fetch(url, { cache: 'no-cache', signal })
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${item.path}`)

      let blob
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader()
        const contentLen = Number(res.headers.get('content-length')) || item.bytes
        const chunks = []
        let received = 0
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (value && value.byteLength) {
            chunks.push(value)
            received += value.byteLength
            const scaled = Math.min(item.bytes, Math.round((received / Math.max(1, contentLen)) * item.bytes))
            onFileProgress(scaled, value.byteLength)
          }
        }
        blob = new Blob(chunks, { type: item.mime })
      } else {
        blob = await res.blob()
        onFileProgress(item.bytes, blob.size || item.bytes)
      }

      if (blob.size < 64) throw new Error(`Truncated asset ${item.path}`)

      if (cache) {
        const stored = new Response(blob, {
          status: 200,
          headers: {
            'Content-Type': item.mime,
            'Content-Length': String(blob.size),
            'X-CloudyStorm-Bytes': String(item.bytes),
          },
        })
        await cache.put(url, stored)
      }
      onFileProgress(item.bytes, 0)
      return
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr || new Error(`Failed to download ${item.path}`)
}

export async function installGameAssets({ onProgress, signal } = {}) {
  // Request persistent storage so mobile browsers never evict the installed game pack
  try {
    if (navigator.storage?.persist) {
      navigator.storage.persist().catch(() => {})
    }
  } catch { /* ignore */ }

  const status = await checkInstallStatus()
  if (status.installed) {
    onProgress?.({
      pct: 100,
      downloadedBytes: status.totalBytes,
      totalBytes: status.totalBytes,
      remainingBytes: 0,
      speedBps: 0,
      etaSec: 0,
      doneFiles: ASSET_MANIFEST.length,
      totalFiles: ASSET_MANIFEST.length,
    })
    return status
  }

  const cache = await openAssetCache()
  const baseCached = status.cachedBytes
  const totalBytes = status.totalBytes
  const missing = status.missing
  const perFileBytes = new Float64Array(missing.length)

  // Rolling 4-second throughput window + EMA for stable ETA on variable 4G networks
  const samples = []
  let emaSpeed = 0
  let completedFiles = ASSET_MANIFEST.length - missing.length
  let lastEmit = 0

  function emit(force = false) {
    const now = performance.now()
    if (!force && now - lastEmit < 90) return
    lastEmit = now

    let activeSum = 0
    for (let i = 0; i < perFileBytes.length; i++) activeSum += perFileBytes[i]
    const downloadedBytes = Math.min(totalBytes, baseCached + activeSum)
    const remainingBytes = Math.max(0, totalBytes - downloadedBytes)
    const pct = Math.min(100, (downloadedBytes / Math.max(1, totalBytes)) * 100)

    // Prune throughput samples older than 4.0s
    const cutoff = now - 4000
    while (samples.length > 0 && samples[0].t < cutoff) samples.shift()
    if (samples.length > 0) {
      const spanSec = Math.max(0.25, (now - samples[0].t) / 1000)
      let winBytes = 0
      for (const s of samples) winBytes += s.b
      const instSpeed = winBytes / spanSec
      emaSpeed = emaSpeed > 0 ? emaSpeed * 0.72 + instSpeed * 0.28 : instSpeed
    }

    const etaSec = remainingBytes <= 0 ? 0 : (emaSpeed > 512 ? remainingBytes / emaSpeed : null)
    onProgress?.({
      pct,
      downloadedBytes,
      totalBytes,
      remainingBytes,
      speedBps: emaSpeed,
      etaSec,
      doneFiles: completedFiles,
      totalFiles: ASSET_MANIFEST.length,
    })
  }

  emit(true)

  // Sort smaller critical textures/models slightly balanced with large maps across 3 workers
  let cursor = 0
  const concurrency = Math.min(3, missing.length)
  const workers = Array.from({ length: concurrency }, async () => {
    while (cursor < missing.length) {
      const idx = cursor++
      const item = missing[idx]
      await streamAssetWithRetry(
        item,
        cache,
        (logicalBytes, netDelta) => {
          perFileBytes[idx] = logicalBytes
          if (netDelta > 0) samples.push({ t: performance.now(), b: netDelta })
          emit(false)
        },
        signal,
      )
      completedFiles++
      emit(true)
    }
  })

  await Promise.all(workers)

  try { localStorage.setItem(INSTALL_FLAG_KEY, '1') } catch { /* ignore */ }
  emit(true)
  return { installed: true, cachedBytes: totalBytes, totalBytes, missing: [] }
}
