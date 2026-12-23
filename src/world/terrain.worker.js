// Terrain chunk mesher (runs in a Web Worker pool).
// Builds a (n+3)^2 grid: the outer ring is a "skirt" pulled down to hide LOD cracks.
import { height, biome } from './map.js'

self.onmessage = (e) => {
  const { id, x0, z0, size, n } = e.data
  const g = n + 3, step = size / n
  const cx = x0 + size / 2, cz = z0 + size / 2
  // heights on an extended grid (one extra sample around for normals)
  const H = new Float32Array((n + 3) * (n + 3))
  for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++) {
    H[(j + 1) * (n + 3) + (i + 1)] = height(x0 + i * step, z0 + j * step)
  }
  const hAt = (i, j) => H[(j + 1) * (n + 3) + (i + 1)]
  const pos = new Float32Array(g * g * 3)
  const nor = new Float32Array(g * g * 3)
  const sA = new Uint8Array(g * g * 4) // sand, grass, mud, rock
  const sB = new Uint8Array(g * g * 4) // forest, paddy, snow, wet
  const skirt = 2 + size * 0.02
  let minY = Infinity, maxY = -Infinity
  for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++) {
    const ci = Math.min(n, Math.max(0, i)), cj = Math.min(n, Math.max(0, j))
    const k = (j + 1) * g + (i + 1)
    const x = x0 + ci * step, z = z0 + cj * step
    const h = hAt(ci, cj)
    const edge = i !== ci || j !== cj
    pos[k * 3] = x - cx; pos[k * 3 + 1] = edge ? h - skirt : h; pos[k * 3 + 2] = z - cz
    minY = Math.min(minY, h - (edge ? skirt : 0)); maxY = Math.max(maxY, h)
    // central difference normal
    const dx = hAt(ci + 1, cj) - hAt(ci - 1, cj), dz = hAt(ci, cj + 1) - hAt(ci, cj - 1)
    let nx = -dx, ny = 2 * step, nz = -dz
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l
    nor[k * 3] = nx; nor[k * 3 + 1] = ny; nor[k * 3 + 2] = nz
    const sl = Math.hypot(dx, dz) / (2 * step)
    const b = biome(x, z, h, sl)
    sA[k * 4] = b.sand * 255; sA[k * 4 + 1] = b.grass * 255; sA[k * 4 + 2] = b.mud * 255; sA[k * 4 + 3] = b.rock * 255
    const wet = h < 2.5 ? Math.min(1, (2.5 - h) / 2.5) : 0
    sB[k * 4] = b.forest * 255; sB[k * 4 + 1] = b.paddy * 255; sB[k * 4 + 2] = b.snow * 255; sB[k * 4 + 3] = wet * 255
  }
  self.postMessage({ id, pos, nor, sA, sB, minY, maxY }, [pos.buffer, nor.buffer, sA.buffer, sB.buffer])
}
