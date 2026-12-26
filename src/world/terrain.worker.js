// Terrain chunk mesher (runs in a Web Worker pool).
// Builds a (n+3)^2 grid: the outer ring is a "skirt" pulled down to hide LOD cracks.
// Uses Float32Array splatA/splatB attributes for 100% identical WebGL2 & WebGPU precision.
import { height, biome } from './map.js'

self.onmessage = (e) => {
  const { id, x0, z0, size, n } = e.data
  const g = n + 3, step = size / n
  const cx = x0 + size / 2, cz = z0 + size / 2
  // heights on an extended grid (one extra sample around for normals & cavity AO)
  const H = new Float32Array((n + 3) * (n + 3))
  for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++) {
    H[(j + 1) * (n + 3) + (i + 1)] = height(x0 + i * step, z0 + j * step)
  }
  const hAt = (i, j) => H[(j + 1) * (n + 3) + (i + 1)]
  const pos = new Float32Array(g * g * 3)
  const nor = new Float32Array(g * g * 3)
  const sA = new Float32Array(g * g * 4) // sand, grass, mud, rock
  const sB = new Float32Array(g * g * 4) // forest, paddy, snow, wet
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
    const im = Math.max(-1, ci - 1), ip = Math.min(n + 1, ci + 1)
    const jm = Math.max(-1, cj - 1), jp = Math.min(n + 1, cj + 1)
    const dx = hAt(ip, cj) - hAt(im, cj), dz = hAt(ci, jp) - hAt(ci, jm)
    let nx = -dx, ny = (ip - im) * step, nz = -dz
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l
    nor[k * 3] = nx; nor[k * 3 + 1] = ny; nor[k * 3 + 2] = nz
    const sl = Math.hypot(dx, dz) / (Math.max(1, ip - im) * step)
    const b = biome(x, z, h, sl)
    sA[k * 4] = b.sand; sA[k * 4 + 1] = b.grass; sA[k * 4 + 2] = b.mud; sA[k * 4 + 3] = b.rock
    const wet = h < 2.6 ? Math.min(1, Math.max(0, (2.6 - h) / 2.6)) : 0
    sB[k * 4] = b.forest; sB[k * 4 + 1] = b.paddy; sB[k * 4 + 2] = b.snow; sB[k * 4 + 3] = wet
  }
  self.postMessage({ id, pos, nor, sA, sB, minY, maxY }, [pos.buffer, nor.buffer, sA.buffer, sB.buffer])
}
