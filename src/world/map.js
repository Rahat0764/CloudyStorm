// CloudyStorm v2 — organized Bengal map.
// Pure, deterministic functions (no three.js / DOM) so they run identically in
// the main thread (physics), Web Workers (terrain + vegetation meshing) and tests.
//
// Conventions: metres, +Y up, sea level y = 0, north = -Z, east = +X.
// Playable map is MAP_HALF in every direction from the origin. Beyond it the
// world continues procedurally: open ocean to the south/west, mountains to the
// north/east, so there is never a hard edge.

export const MAP_HALF = 16384
export const SEA_LEVEL = 0

// ---------------------------------------------------------------------------
// Noise (seeded gradient noise, fBm, ridged) — small and fast.
// ---------------------------------------------------------------------------
const PERM = new Uint8Array(512)
const GRAD = new Float32Array(512 * 2)
;(function seed(s = 1337) {
  const p = new Uint8Array(256)
  for (let i = 0; i < 256; i++) p[i] = i
  for (let i = 255; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    const j = s % (i + 1)
    const t = p[i]; p[i] = p[j]; p[j] = t
  }
  for (let i = 0; i < 512; i++) {
    PERM[i] = p[i & 255]
    const a = (PERM[i] / 256) * Math.PI * 2
    GRAD[i * 2] = Math.cos(a); GRAD[i * 2 + 1] = Math.sin(a)
  }
})()

const fade = t => t * t * t * (t * (t * 6 - 15) + 10)
const fadeD = t => 30 * t * t * (t * (t - 2) + 1)
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y)
  const xf = x - xi, yf = y - yi
  const X = xi & 255, Y = yi & 255
  const g = (ix, iy, dx, dy) => {
    const h = PERM[ix + PERM[iy]] * 2
    return GRAD[h] * dx + GRAD[h + 1] * dy
  }
  const u = fade(xf), v = fade(yf)
  const n00 = g(X, Y, xf, yf), n10 = g(X + 1, Y, xf - 1, yf)
  const n01 = g(X, Y + 1, xf, yf - 1), n11 = g(X + 1, Y + 1, xf - 1, yf - 1)
  const nx0 = n00 + u * (n10 - n00), nx1 = n01 + u * (n11 - n01)
  return (nx0 + v * (nx1 - nx0)) * 1.414 // ~[-1,1]
}
// Analytical value + gradient [val, dndx, dndy] for Swiss / Hydraulic Erosion mountain synthesis!
export function noiseD(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y)
  const xf = x - xi, yf = y - yi
  const X = xi & 255, Y = yi & 255
  const h00 = PERM[X + PERM[Y]] * 2, h10 = PERM[X + 1 + PERM[Y]] * 2
  const h01 = PERM[X + PERM[Y + 1]] * 2, h11 = PERM[X + 1 + PERM[Y + 1]] * 2
  const g00x = GRAD[h00], g00y = GRAD[h00 + 1]
  const g10x = GRAD[h10], g10y = GRAD[h10 + 1]
  const g01x = GRAD[h01], g01y = GRAD[h01 + 1]
  const g11x = GRAD[h11], g11y = GRAD[h11 + 1]
  const v00 = g00x * xf + g00y * yf
  const v10 = g10x * (xf - 1) + g10y * yf
  const v01 = g01x * xf + g01y * (yf - 1)
  const v11 = g11x * (xf - 1) + g11y * (yf - 1)
  const u = fade(xf), v = fade(yf), du = fadeD(xf), dv = fadeD(yf)
  const k0 = v10 - v00, k1 = v01 - v00, k2 = v00 - v10 - v01 + v11
  const val = (v00 + u * k0 + v * k1 + u * v * k2) * 1.414
  const gx = (g00x + u * (g10x - g00x) + v * (g01x - g00x) + u * v * (g00x - g10x - g01x + g11x) + du * (k0 + v * k2)) * 1.414
  const gy = (g00y + u * (g10y - g00y) + v * (g01y - g00y) + u * v * (g00y - g10y - g01y + g11y) + dv * (k1 + u * k2)) * 1.414
  return [val, gx, gy]
}
// Hydraulic / Gradient-Eroded Mountain Noise (1/6 Erosion Noise):
// Accumulates analytical slope gradients across octaves to carve branching river gullies,
// talus aprons, wide glaciated/fluvial valleys, and crisp eroded ridgelines!
export function erodedMountain(x, y, oct = 5) {
  let a = 1, f = 1, sum = 0, norm = 0, dx = 0, dy = 0
  for (let i = 0; i < oct; i++) {
    const [n, gx, gy] = noiseD(x * f + dx * 0.14 + i * 23.7, y * f + dy * 0.14 - i * 13.1)
    const ridge = 1 - Math.abs(n)
    const sgn = n >= 0 ? -1 : 1
    dx += a * gx * sgn * 0.72
    dy += a * gy * sgn * 0.72
    const erosionDamp = 1 / (1 + 1.35 * (dx * dx + dy * dy))
    sum += a * ridge * ridge * erosionDamp
    norm += a * 0.62
    a *= 0.52
    f *= 2.08
  }
  return Math.min(1.25, sum / Math.max(norm, 1e-4))
}
export function fbm(x, y, oct = 5, lac = 2.03, gain = 0.5) {
  let a = 1, f = 1, s = 0, n = 0
  for (let i = 0; i < oct; i++) { s += a * noise(x * f + i * 17.1, y * f - i * 9.7); n += a; a *= gain; f *= lac }
  return s / n
}
export function ridged(x, y, oct = 5) {
  let a = 1, f = 1, s = 0, n = 0, w = 1
  for (let i = 0; i < oct; i++) {
    let r = 1 - Math.abs(noise(x * f + i * 31.7, y * f + i * 11.3))
    r *= r * w; w = Math.min(1, r * 1.6)
    s += a * r; n += a; a *= 0.5; f *= 2.1
  }
  return s / n
}

const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const mix = (a, b, t) => a + (b - a) * t

// ---------------------------------------------------------------------------
// Named regions (used by the minimap & HUD as well).
// ---------------------------------------------------------------------------
export const REGIONS = [
  { id: 'bay', name: 'Bay of Bengal', x: -2000, z: 13000 },
  { id: 'sundarbans', name: 'Sundarbans Mangrove Forest', x: -9000, z: 6000 },
  { id: 'coxs', name: "Cox's Bazar Beach", x: 9000, z: 7600 },
  { id: 'hills', name: 'Chittagong Hill Tracts', x: 11500, z: -1500 },
  { id: 'kaptai', name: 'Kaptai Lake', x: 11000, z: -5200 },
  { id: 'tea', name: 'Sylhet Tea Gardens', x: 6500, z: -12000 },
  { id: 'haor', name: 'Haor Wetlands', x: -9500, z: -10500 },
  { id: 'meghna', name: 'Meghna River', x: -1200, z: -2000 },
  { id: 'plains', name: 'Delta Villages & Paddy Fields', x: -5000, z: -1500 },
  { id: 'airport', name: 'CloudyStorm International Airport', x: 2600, z: -3600 },
]

// ---------------------------------------------------------------------------
// Airport (flattened). Runway 36/18 along Z so heading 0 = north take-off.
// ---------------------------------------------------------------------------
export const AIRPORT = {
  x: 2600, z: -3600, elev: 9,
  runway: { x: 2600, z: -3600, width: 60, length: 2800 },
  apron: { x: 2780, z: -3600, w: 260, l: 900 },
}
export function airportMask(x, z) {
  const dx = Math.abs(x - (AIRPORT.x + 90)) - 300
  const dz = Math.abs(z - AIRPORT.z) - 1600
  const d = Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0)
  return 1 - smooth(0, 420, d)
}
export function onRunway(x, z) {
  const r = AIRPORT.runway
  return Math.abs(x - r.x) < r.width / 2 && Math.abs(z - r.z) < r.length / 2
}

// ---------------------------------------------------------------------------
// Rivers / coast.
// ---------------------------------------------------------------------------
// Coastline z (south). Land is north (z < coastZ).
export function coastZ(x) {
  return 7400 + 700 * Math.sin(x / 4300 + 0.6) + 380 * Math.sin(x / 1500 - 1.1) + 160 * noise(x / 900, 3.3)
    // Cox's Bazar coast trends south-east
    + 900 * smooth(2000, 16000, x)
}
// Main Meghna river centreline x for a given z, flowing N -> S into the bay.
export function riverX(z) {
  return -1400 + 1700 * Math.sin(z / 8800 + 0.45) + 520 * Math.sin(z / 2700 - 0.8) + 140 * Math.sin(z / 900)
}
export function riverHalfWidth(z) {
  // widens towards the estuary
  return mix(190, 900, smooth(-16000, 8000, z)) + 40 * Math.sin(z / 1900)
}
// Secondary river from the north-west haor joining the Meghna.
function tributaryDist(x, z) {
  const cx = -7000 + 2600 * Math.sin(z / 5200 + 1.3) + 400 * Math.sin(z / 1400)
  // only exists north of where it joins the main river
  const join = -2600
  if (z > join) return 1e9
  return Math.abs(x - cx - smooth(-6000, join, z) * (riverX(join) - cx))
}

// Sundarbans tidal channel network: domain-warped noise isolines.
function mangroveChannels(x, z) {
  const wx = x + 600 * noise(x / 2600, z / 2600)
  const wz = z + 600 * noise(x / 2600 + 7, z / 2600 - 3)
  const a = Math.abs(noise(wx / 1700, wz / 1700))
  const b = Math.abs(noise(wx / 620 + 11, wz / 620 - 5))
  return Math.min(a / 0.055, b / 0.07) // < 1 inside a channel
}

// ---------------------------------------------------------------------------
// Region weights (0..1) — smooth masks for blending.
// ---------------------------------------------------------------------------
function regionWeights(x0, z0) {
  // domain warp => organic, non-rectangular region borders
  const x = x0 + 4200 * noise(x0 / 6400 + 3.1, z0 / 6400 - 1.7) + 900 * noise(x0 / 1700, z0 / 1700)
  const z = z0 + 4200 * noise(x0 / 6400 - 8.3, z0 / 6400 + 4.9) + 900 * noise(x0 / 1700 + 5, z0 / 1700 - 5)
  const sund = smooth(-800, -4600, x) * smooth(800, 4200, z) * smooth(-17500, -14500, x0)
  const hills = smooth(5600, 10600, x)
  const tea = smooth(1600, 4600, x) * (1 - smooth(8000, 11000, x)) * smooth(-6600, -10000, z)
  const haor = smooth(-3600, -6800, x) * smooth(-4600, -8000, z) * smooth(-17500, -14800, x0)
  const kaptai = 1 - smooth(2400, 5600, Math.hypot((x0 - 12600) / 1.15, z0 + 4200))
  const north = smooth(-15500, -19500, z) // Himalayan foothills beyond the north edge
  const westSea = smooth(-15200, -17800, x)
  return { sund, hills, tea, haor, kaptai, north, westSea }
}

// ---------------------------------------------------------------------------
// Height.
// ---------------------------------------------------------------------------
export function height(x, z) {
  const R = regionWeights(x, z)
  const cz = coastZ(x)

  // Base delta plain: gently rising inland, tiny undulations.
  let h = 3.2 + 6 * smooth(cz, cz - 18000, z) + 2.2 * fbm(x / 2400, z / 2400, 4) + 0.6 * noise(x / 300, z / 300)

  // Tea garden tillas (rolling hillocks).
  h += R.tea * (25 + 55 * Math.pow(Math.max(0, fbm(x / 900, z / 900, 4) * 0.5 + 0.55), 2.2))

  // Chittagong Hill Tracts: Hydraulic gradient-eroded mountain ridges, canyons & coastal headlands!
  if (R.hills > 0.001) {
    const baseRidge = ridged(x / 1500, z / 4200, 4)
    const eroded = erodedMountain(x / 1650, z / 2900, 5)
    const gully = erodedMountain(x / 520 + 7.3, z / 520 - 4.1, 3)
    let hh = 42 + 690 * (0.44 * Math.pow(baseRidge, 1.65) + 0.56 * Math.pow(eroded, 1.38)) + 48 * (gully - 0.35)
    hh *= smooth(6200, 12000, x) * 0.72 + 0.28
    // Natural coastal headland slope down to Cox's Bazar beach (eliminates vertical polygon wall!)
    const coastTaper = smooth(60, 1750, cz - z)
    hh = mix(14 + 38 * eroded, hh, coastTaper)
    h = mix(h, hh, R.hills)
  }
  // Kaptai lake: drown the valleys so hill tops become islands.
  if (R.kaptai > 0.001) h = mix(h, h * 0.45 - 140, R.kaptai)

  // Himalayan foothills beyond the north edge (and east edge for continuity) with hydraulic erosion!
  const mtn = Math.max(R.north, smooth(17000, 21000, x))
  if (mtn > 0.001) {
    const himEroded = erodedMountain(x / 3600, z / 3600, 6)
    h = mix(h, 190 + 2650 * Math.pow(himEroded, 1.42), mtn)
  }

  // Haor wetlands: shallow seasonal lakes.
  if (R.haor > 0.001) {
    const lakeN = fbm(x / 1600 + 40, z / 1600 - 20, 4)
    const wet = 1.2 + 1.5 * fbm(x / 500, z / 500, 3) - 6 * smooth(0.0, 0.25, lakeN)
    h = mix(h, wet, R.haor)
  }

  // Sundarbans: lush intertidal mangrove islands + winding muddy tidal creek (khal) network.
  if (R.sund > 0.001) {
    const ch = mangroveChannels(x, z)
    const island = 1.45 + 1.05 * fbm(x / 680, z / 680, 3)
    const bed = -3.6 - 2.0 * noise(x / 400, z / 400)
    const s = mix(bed, island, smooth(0.58, 1.18, ch))
    h = mix(h, s, R.sund)
  }

  // Main river + tributary carve.
  const rd = Math.abs(x - riverX(z)), rw = riverHalfWidth(z)
  if (rd < rw + 260) {
    const bank = smooth(rw - 40, rw + 220, rd)
    const bed = -6 - 5 * (1 - smooth(0, rw, rd)) + 1.5 * noise(x / 300, z / 300)
    // sand chars (islands) in the wide lower river
    const charN = fbm(x / 700 + 3, z / 1400, 3)
    const charH = z > -4000 && charN > 0.32 && rd < rw * 0.7 ? mix(bed, 1.2, smooth(0.32, 0.42, charN)) : bed
    h = mix(charH, h, bank)
  }
  const td = tributaryDist(x, z)
  if (td < 400) h = mix(-4 - 2 * (1 - td / 140), h, smooth(110, 300, td))

  // Ponds near villages (small round depressions).
  const pc = pondDepth(x, z)
  if (pc > 0) h = mix(h, -1.8, pc)

  // Coastline & beach: sand shelf then deepening sea.
  const coastD = z - cz // >0 => seaward
  const beachW = mix(140, 420, smooth(2000, 12000, x))
  if (coastD > -beachW) {
    const beach = mix(2.2, 0.4, smooth(-beachW, 0, coastD))
    const sea = -0.6 - 0.035 * coastD - 0.0000018 * coastD * coastD - 4 * fbm(x / 2000, z / 2000, 3)
    const shore = coastD < 0 ? beach : mix(beach, sea, smooth(0, 160, coastD))
    h = mix(h, Math.min(h, shore), smooth(-beachW - 220, -beachW, coastD))
    if (coastD > 0) h = Math.min(h, shore)
  }
  // West open sea.
  if (R.westSea > 0) h = mix(h, -40 - 120 * R.westSea, R.westSea)

  // Airport flatten (applied last).
  const am = airportMask(x, z)
  if (am > 0) h = mix(h, AIRPORT.elev, am)
  return h
}

// Numeric normal (for slope based texturing / placement).
export function slope(x, z, e = 4) {
  const dx = height(x + e, z) - height(x - e, z)
  const dz = height(x, z + e) - height(x, z - e)
  return Math.hypot(dx, dz) / (2 * e)
}

// ---------------------------------------------------------------------------
// Villages & ponds.
// ---------------------------------------------------------------------------
function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
export const VILLAGE_CELL = 1500
export function villageAt(ix, iz) {
  const r = hash2(ix, iz)
  const x = (ix + 0.2 + 0.6 * hash2(ix + 9, iz)) * VILLAGE_CELL
  const z = (iz + 0.2 + 0.6 * hash2(ix, iz + 9)) * VILLAGE_CELL
  if (r < 0.32) return null
  if (Math.abs(x) > MAP_HALF - 1200 || Math.abs(z) > MAP_HALF - 1200) return null
  return { x, z, r: 180 + 160 * hash2(ix - 3, iz + 5), seed: (r * 1e9) | 0 }
}
let VILLAGES = null
export function villages() {
  if (VILLAGES) return VILLAGES
  VILLAGES = []
  const n = Math.ceil(MAP_HALF / VILLAGE_CELL)
  for (let iz = -n; iz < n; iz++) for (let ix = -n; ix < n; ix++) {
    const v = villageAt(ix, iz)
    if (!v) continue
    // only on dry, low, flat delta land away from rivers/airport/hills/sundarbans
    const R = regionWeights(v.x, v.z)
    if (R.hills > 0.25 || R.sund > 0.2 || R.haor > 0.6 || R.north > 0.1 || R.westSea > 0.1) continue
    if (Math.abs(v.x - riverX(v.z)) < riverHalfWidth(v.z) + 420) continue
    if (R.kaptai > 0.05 || R.tea > 0.5) continue
    if (airportMask(v.x, v.z) > 0 || Math.hypot(v.x - AIRPORT.x, v.z - AIRPORT.z) < 1300) continue
    if (v.z > coastZ(v.x) - 700) continue
    VILLAGES.push(v)
  }
  return VILLAGES
}
function pondDepth(x, z) {
  const ix = Math.floor(x / VILLAGE_CELL), iz = Math.floor(z / VILLAGE_CELL)
  let best = 0
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const v = villageAt(ix + dx, iz + dz)
    if (!v) continue
    // two ponds per village
    for (let k = 0; k < 2; k++) {
      const a = (v.seed % 628) / 100 + k * 2.4
      const px = v.x + Math.cos(a) * (v.r + 60), pz = v.z + Math.sin(a) * (v.r + 60)
      const d = Math.hypot(x - px, z - pz)
      const pr = 34 + 10 * k
      if (d < pr + 18) best = Math.max(best, 1 - smooth(pr - 10, pr + 18, d))
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// Biome / material weights for terrain shading and vegetation placement.
// Returns a compact object; called per terrain vertex in the worker.
// ---------------------------------------------------------------------------
export function biome(x, z, h = height(x, z), sl) {
  const R = regionWeights(x, z)
  const s = sl ?? slope(x, z, 6)
  const cz = coastZ(x)
  const coastD = z - cz
  const rd = Math.abs(x - riverX(z)) - riverHalfWidth(z)

  // Material weights (sum normalised later): sand, grass, mud, rock, forest, paddy
  const sundInterior = R.sund * smooth(0.15, 0.72, h)
  const sundBankMud = R.sund * (1 - smooth(0.20, 0.85, h))
  let sand = smooth(-260, -40, coastD) * (h < 4 ? 1 : 0) * (1 - R.sund * 0.85) + (h > -2 && h < 2.2 && rd < 120 ? 0.8 : 0)
  let mud = sundBankMud * 1.15 + (h < 1.2 && h > -3 ? 0.42 : 0) + R.haor * 0.35
  let rock = smooth(0.52, 0.96, s) * 1.25 + smooth(900, 1400, h) * 0.85
  let forest = R.hills * 1.15 + sundInterior * 1.55 + R.tea * 0.20
  let paddy = (1 - R.hills) * (1 - R.sund) * (1 - R.tea) * (1 - R.haor * 0.7) * smooth(2, 4, h) * (1 - smooth(60, 120, h))
  paddy *= smooth(-0.15, 0.25, fbm(x / 1300 - 50, z / 1300 + 20, 3) + 0.25)
  let grass = (0.32 + R.tea * 0.65) * (1 - sundInterior * 0.85)
  if (airportMask(x, z) > 0.5) { paddy = 0; grass = 1; forest = 0 }
  const snow = smooth(1900, 2500, h) * (1 - smooth(0.9, 1.3, s))
  const sum = sand + mud + rock + forest + paddy + grass + snow + 1e-5
  return {
    sand: sand / sum, mud: mud / sum, rock: rock / sum, forest: forest / sum,
    paddy: paddy / sum, grass: grass / sum, snow: snow / sum,
    slope: s, region: R, coastD, riverD: rd,
  }
}

// Vegetation densities (0..1) per category at a point — used by the jungle system.
export function vegetation(x, z, h = height(x, z)) {
  // Allow intertidal Sundarbans mangrove stilt-roots & Golpata water-palms down to h = -0.38 m!
  if (h < -0.38) {
    return { jungle: 0, mangrove: 0, golpata: 0, palm: 0, bamboo: 0, banana: 0, tea: 0, grass: 0, reeds: h > -0.9 ? 0.6 : 0 }
  }
  const b = biome(x, z, h, h < 40 ? 0.05 : undefined)
  const R = b.region
  if (h < 0.22 && R.sund < 0.12) {
    return { jungle: 0, mangrove: 0, golpata: 0, palm: 0, bamboo: 0, banana: 0, tea: 0, grass: 0, reeds: 0.65 }
  }
  const patch = fbm(x / 580 + 99, z / 580 - 41, 3) * 0.5 + 0.5
  const nearVillage = villageProximity(x, z)
  const steep = 1 - smooth(0.72, 1.15, b.slope)
  const am = airportMask(x, z) > 0.01 ? 0 : 1
  const jungle = am * steep * clamp(R.hills * 1.25 + 0.55 * smooth(0.40, 0.68, patch) * (1 - b.paddy * 0.78) * (1 - R.tea * 0.7)) * (1 - smooth(1450, 2050, h))
  // Wall-to-wall closed-canopy Sundarbans mangrove across every island & creek bank!
  const mangrove = am * R.sund * smooth(-0.34, 0.24, h)
  // Golpata (Nypa palm) thrives specifically along muddy tidal creek banks (-0.36m .. +0.95m)!
  const golpata = am * R.sund * smooth(-0.38, -0.05, h) * (1 - smooth(0.55, 1.15, h))
  const palm = am * clamp(smooth(-600, -100, b.coastD) * (1 - smooth(-30, 5, b.coastD)) * (1 - R.sund * 0.7) + nearVillage * 0.68)
  const bamboo = am * nearVillage * 0.85 + am * R.hills * 0.25
  const banana = am * nearVillage * 0.75
  const tea = am * R.tea * steep * (1 - jungle * 0.5)
  const grass = am * clamp(1 - jungle * 0.6 - mangrove * 0.8 - b.sand)
  return { jungle, mangrove, golpata, palm, bamboo, banana, tea, grass, reeds: b.mud * 0.55 }
}
export function villageProximity(x, z) {
  const ix = Math.floor(x / VILLAGE_CELL), iz = Math.floor(z / VILLAGE_CELL)
  let best = 0
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const v = villageAt(ix + dx, iz + dz)
    if (!v) continue
    const d = Math.hypot(x - v.x, z - v.z)
    best = Math.max(best, 1 - smooth(v.r * 0.4, v.r * 1.9, d))
  }
  return best
}

// Water depth below sea level (>0 means under water) — used by underwater life.
export function waterDepth(x, z) { return Math.max(0, -height(x, z)) }

// Region name lookup for the HUD.
export function regionName(x, z) {
  let best = REGIONS[0], bd = Infinity
  for (const r of REGIONS) { const d = Math.hypot(x - r.x, z - r.z); if (d < bd) { bd = d; best = r } }
  return best.name
}
