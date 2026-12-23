// Texture helpers: load several same-sized images into one DataArrayTexture so
// shaders can blend many materials with only a couple of samplers (keeps us well
// under WebGL2's 16 sampler limit even with cascaded shadow maps).
import * as THREE from 'three/webgpu'

const BASE = (import.meta.env?.BASE_URL || './') + 'assets/'
export const assetUrl = (p) => BASE + p

async function bitmap(url, size) {
  const res = await fetch(url)
  if (!res.ok) throw new Error('Missing asset ' + url)
  const blob = await res.blob()
  return createImageBitmap(blob, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' })
}

export async function loadTextureArray(urls, { size = 1024, srgb = true, onProgress } = {}) {
  const layers = urls.length
  const data = new Uint8Array(size * size * 4 * layers)
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size })
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  let done = 0
  const bmps = await Promise.all(urls.map(async (u) => { const b = await bitmap(u, size); onProgress?.(++done / layers); return b }))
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
  tex.anisotropy = 8
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

export async function loadTexture(url, { srgb = true, repeat = true } = {}) {
  const tex = await new THREE.TextureLoader().loadAsync(url)
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 8
  return tex
}
