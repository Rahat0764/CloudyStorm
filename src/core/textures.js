// Texture & binary asset loaders backed directly by persistent Cache Storage
// (`cloudystorm-assets-v1`) so installed assets load locally in milliseconds
// with zero duplicate network fetches and full offline resilience.
import * as THREE from 'three/webgpu'
import { ASSET_CACHE, assetUrl } from './installer.js'
import { isNativeApk } from './native.js'

export { assetUrl }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function fetchCachedBlob(url) {
  // Inside Native Android APK: assets live in memory-mapped APK AssetManager — read directly with 0 Cache Storage duplication!
  if (isNativeApk()) {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Missing bundled APK asset ${url} (${res.status})`)
    return await res.blob()
  }

  let cache = null
  if (typeof caches !== 'undefined') {
    try {
      cache = await caches.open(ASSET_CACHE)
      const hit = await cache.match(url, { ignoreSearch: true })
      if (hit && hit.ok) return await hit.blob()
    } catch { /* fallback to network */ }
  }

  let lastErr = null
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(500 * Math.pow(2, attempt - 1))
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`Missing asset ${url} (${res.status})`)
      const blob = await res.blob()
      if (cache && blob.size > 64) {
        cache.put(url, new Response(blob, { status: 200 })).catch(() => {})
      }
      return blob
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr || new Error('Failed to load asset ' + url)
}

async function bitmap(url, size) {
  const blob = await fetchCachedBlob(url)
  if (size) {
    return createImageBitmap(blob, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' })
  }
  return createImageBitmap(blob)
}

export async function loadTextureArray(urls, { size = 1024, srgb = true, onProgress } = {}) {
  const layers = urls.length
  const data = new Uint8Array(size * size * 4 * layers)
  const canvas = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(size, size)
    : Object.assign(document.createElement('canvas'), { width: size, height: size })
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  let done = 0
  const bmps = await Promise.all(
    urls.map(async (u) => {
      const b = await bitmap(u, size)
      onProgress?.(++done / layers)
      return b
    }),
  )
  bmps.forEach((b, i) => {
    ctx.clearRect(0, 0, size, size)
    ctx.drawImage(b, 0, 0, size, size)
    data.set(ctx.getImageData(0, 0, size, size).data, i * size * size * 4)
    b.close?.()
  })
  const tex = new THREE.DataArrayTexture(data, size, size, layers)
  tex.format = THREE.RGBAFormat
  tex.type = THREE.UnsignedByteType
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = isNativeApk() ? 4 : 8
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

export async function loadTexture(url, { srgb = true, repeat = true } = {}) {
  const blob = await fetchCachedBlob(url)
  const objUrl = URL.createObjectURL(blob)
  try {
    const tex = await new THREE.TextureLoader().loadAsync(objUrl)
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.anisotropy = isNativeApk() ? 4 : 8
    return tex
  } finally {
    URL.revokeObjectURL(objUrl)
  }
}

export async function loadCachedGLTF(gltfLoader, url) {
  const blob = await fetchCachedBlob(url)
  const buffer = await blob.arrayBuffer()
  const basePath = url.slice(0, url.lastIndexOf('/') + 1)
  return await gltfLoader.parseAsync(buffer, basePath)
}

export async function loadCachedHDR(hdrLoader, url) {
  const blob = await fetchCachedBlob(url)
  const buffer = await blob.arrayBuffer()
  hdrLoader.setDataType(THREE.HalfFloatType)
  const parsed = hdrLoader.parse(buffer)
  const tex = new THREE.DataTexture(parsed.data, parsed.width, parsed.height, THREE.RGBAFormat, parsed.type)
  tex.colorSpace = parsed.colorSpace || THREE.LinearSRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.flipY = parsed.flipY !== false
  tex.mapping = THREE.EquirectangularReflectionMapping
  tex.needsUpdate = true
  return tex
}
