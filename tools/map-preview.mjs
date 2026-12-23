// Renders a top-down preview PNG of the map (height + biome) for layout checks.
// Usage: node tools/map-preview.mjs out.ppm
import fs from 'node:fs'
import { height, MAP_HALF, villages, AIRPORT } from '../src/world/map.js'
const N = 512, ext = MAP_HALF * 1.15
const out = Buffer.alloc(N * N * 3)
const t0 = Date.now()
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = (i / N * 2 - 1) * ext, z = (j / N * 2 - 1) * ext
  const h = height(x, z)
  let r, g, b
  if (h < 0) { const d = Math.min(1, -h / 60); r = 20 * (1 - d) + 5; g = 90 * (1 - d) + 30; b = 150 * (1 - d) + 70 }
  else if (h < 2.5) { r = 200; g = 190; b = 140 }
  else if (h < 30) { r = 60; g = 140; b = 50 }
  else if (h < 300) { r = 40 + h / 6; g = 110; b = 40 }
  else if (h < 1500) { r = 120; g = 110; b = 90 }
  else { r = g = b = 230 }
  const k = (j * N + i) * 3; out[k] = r; out[k + 1] = g; out[k + 2] = b
}
for (const v of villages()) {
  const i = Math.round((v.x / ext + 1) / 2 * N), j = Math.round((v.z / ext + 1) / 2 * N)
  for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { const k = ((j + a) * N + i + c) * 3; if (k >= 0 && k < out.length) { out[k] = 255; out[k + 1] = 60; out[k + 2] = 40 } }
}
const ai = Math.round((AIRPORT.x / ext + 1) / 2 * N), aj = Math.round((AIRPORT.z / ext + 1) / 2 * N)
for (let a = -40; a <= 40; a++) { const k = ((aj + a) * N + ai) * 3; out[k] = 255; out[k + 1] = 255; out[k + 2] = 0 }
fs.writeFileSync(process.argv[2] || 'map.ppm', Buffer.concat([Buffer.from(`P6 ${N} ${N} 255\n`), out]))
console.log('villages', villages().length, 'ms', Date.now() - t0)
