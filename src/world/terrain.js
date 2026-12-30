// Streaming quadtree terrain with Web Worker meshing and a high-contrast 7-layer PBR TSL shader:
// - Real CC0 photo-scanned diffuse & normal arrays (sand, grass, mud, rock, forest, snow, dirt)
// - STRADA-grade wet monsoon puddles, flooded reflective paddy plots & wet tidal shorelines
// - Deep cliff rock strata, slope/crevice ambient occlusion & low-lying valley mist.
import * as THREE from 'three/webgpu'
import {
  Fn, attribute, texture, positionWorld, normalWorld, cameraPosition, transformNormalToView,
  vec2, vec3, float, int, mix, smoothstep, clamp, fract, floor, sin, dot, max, min,
  uniform, normalize, step,
} from 'three/tsl'
import { loadTextureArray, assetUrl } from '../core/textures.js'
import { isNativeApk, nativeCpuCores } from '../core/native.js'

const ROOT = 65536
const N = 48 // 2.25x finer chunk mesh grid (smooth shorelines & mountain ridges with 0 extra draw calls)

// Tileable 3-channel fBm noise baked once on the CPU (R: macro, G: micro, B: puddles).
// Replaces 4 per-pixel `mx_fractal_noise_float` calls (~120 ALU ops each) with 3 cheap
// texture fetches — the terrain fragment shader is the most-covered surface on screen.
function makeNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4)
  const lattice = (period, seed) => {
    const g = new Float32Array(period * period)
    let x = seed * 9301 + 49297
    for (let i = 0; i < g.length; i++) { x = (x * 9301 + 49297) % 233280; g[i] = x / 233280 }
    return g
  }
  const smooth = (t) => t * t * (3 - 2 * t)
  const valueNoise = (g, period, u, v) => {
    const x = u * period, y = v * period
    const xi = Math.floor(x), yi = Math.floor(y), xf = smooth(x - xi), yf = smooth(y - yi)
    const at = (i, j) => g[((j % period + period) % period) * period + ((i % period + period) % period)]
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1)
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf
  }
  const fbm = (seed, octaves, base) => {
    const gs = []; for (let o = 0; o < octaves; o++) gs.push(lattice(base << o, seed + o * 17))
    return (u, v) => {
      let sum = 0, amp = 0.5, norm = 0
      for (let o = 0; o < octaves; o++) { sum += valueNoise(gs[o], base << o, u, v) * amp; norm += amp; amp *= 0.5 }
      return sum / norm
    }
  }
  const fr = fbm(3, 4, 4), fg = fbm(11, 3, 8), fb = fbm(23, 3, 16)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, k = (j * size + i) * 4
    data[k] = Math.round(fr(u, v) * 255); data[k + 1] = Math.round(fg(u, v) * 255)
    data[k + 2] = Math.round(fb(u, v) * 255); data[k + 3] = 255
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

function makeIndex(n) {
  const g = n + 3, idx = new Uint32Array((g - 1) * (g - 1) * 6)
  let k = 0
  for (let j = 0; j < g - 1; j++) for (let i = 0; i < g - 1; i++) {
    const a = j * g + i, b = a + 1, c = a + g, d = c + 1
    if ((i + j) & 1) { idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d }
    else { idx[k++] = a; idx[k++] = c; idx[k++] = d; idx[k++] = a; idx[k++] = d; idx[k++] = b }
  }
  return new THREE.BufferAttribute(idx, 1)
}

export async function createTerrain({ scene, quality, sky, onProgress }) {
  // 7 CC0 PBR texture layers: 0 sand, 1 grass, 2 mud, 3 rock, 4 forest, 5 snow, 6 dirt
  const layers = ['sand', 'grass', 'mud', 'rock', 'forest', 'snow', 'dirt']
  const td = quality.settings.terrainDetail
  const size = td < 0.82 ? 512 : td >= 1.15 ? 2048 : 1024
  let p0 = 0, p1 = 0
  const [diff, nor] = await Promise.all([
    loadTextureArray(layers.map((l) => assetUrl(`tex/${l}_diff.jpg`)), {
      size, srgb: true, onProgress: (p) => { p0 = p; onProgress?.((p0 + p1) / 2) },
    }),
    loadTextureArray(layers.map((l) => assetUrl(`tex/${l}_nor.jpg`)), {
      size, srgb: false, onProgress: (p) => { p1 = p; onProgress?.((p0 + p1) / 2) },
    }),
  ])

  const uTime = uniform(0)
  // Mobile "lite" shader path: single-scale texture taps + 2-tap detail normal.
  const lite = !!quality.isMobile
  const noiseTex = makeNoiseTexture(256)
  const material = new THREE.MeshStandardNodeMaterial({ fog: false })
  const sA = attribute('splatA', 'vec4')
  const sB = attribute('splatB', 'vec4')

  const shading = Fn(() => {
    const wp = positionWorld.xz
    const wy = positionWorld.y
    const dist = positionWorld.distance(cameraPosition)
    const far = smoothstep(75.0, 1600.0, dist)
    const uvA = wp.div(6.2)
    const uvB = wp.div(41.0).add(vec2(0.37, 0.11))
    // Side-planar cliff UV prevents vertical UV stretching on steep mountain & coastal cliffs!
    const cliffCoord = vec2(wp.x.add(wp.y.mul(0.73)), wy.mul(1.35))
    const uvCliffA = cliffCoord.div(7.5)
    const uvCliffB = cliffCoord.div(46.0).add(vec2(0.19, 0.43))
    const blendFar = far.mul(0.56).add(0.22)
    const uvM = wp.div(14.5)
    // Primary ground biomes use dual-scale anti-tiling even on mobile (prevents repeating wallpaper squares!)
    // while secondary biomes use single-scale on mobile to save 3 texture fetches per pixel.
    const samplePrimary = (tex, layer) => mix(texture(tex, uvA).depth(int(layer)), texture(tex, uvB).depth(int(layer)), blendFar)
    const sampleSecondary = lite
      ? (tex, layer) => texture(tex, uvM).depth(int(layer))
      : samplePrimary
    const sampleCliff = (tex, layer) => mix(texture(tex, uvCliffA).depth(int(layer)), texture(tex, uvCliffB).depth(int(layer)), blendFar)

    // Per-pixel slope detection forces steep faces (>30°) to bare eroded cliff rock PBR (2/6 PBR Materials!)
    const ny = clamp(normalWorld.y, 0.0, 1.0)
    const pixelCliff = smoothstep(0.86, 0.56, ny)

    const wSand = sA.x, wGrass = sA.y, wMud = sA.z, wRock = sA.w
    const wForest = sB.x, wPaddy = sB.y, wSnow = sB.z
    // Per-pixel elevation shoreline wetness & beach margin eliminates vertex-grid stair-stepped coastlines!
    const pixelWet = smoothstep(2.45, -0.15, wy)
    const wet = max(sB.w.mul(0.35), pixelWet)

    const macro = texture(noiseTex, wp.div(2400.0)).x
    const micro = texture(noiseTex, wp.div(160.0)).y
    const puddleNoise = texture(noiseTex, wp.div(150.0).add(vec2(0.31, 0.77))).z

    // Natural alluvial soil / dirt veins in transition banks & foothills
    const dirtMask = smoothstep(0.58, 0.86, micro).mul(wGrass.add(wForest.mul(0.5))).mul(0.38)

    const cSand = samplePrimary(diff, 0).rgb.mul(vec3(0.96, 0.90, 0.80))
    const cDirt = sampleSecondary(diff, 6).rgb.mul(vec3(0.86, 0.76, 0.65))
    const cGrassRaw = samplePrimary(diff, 1).rgb.mul(mix(vec3(0.38, 0.68, 0.25), vec3(0.68, 0.84, 0.40), macro))
    const cGrass = mix(cGrassRaw, cDirt, dirtMask)
    const cMud = sampleSecondary(diff, 2).rgb.mul(vec3(0.54, 0.50, 0.43))

    // Geological strata & dark erosion gully contrast on bare cliff faces
    const strata = sin(wy.mul(0.48).add(macro.mul(5.5))).mul(0.18).add(0.84)
    const cliffDetail = micro.mul(0.30).add(0.84)
    const cRock = sampleCliff(diff, 3).rgb.mul(vec3(0.74, 0.71, 0.68)).mul(strata).mul(cliffDetail)

    // Deep mossy rainforest humus + sun-dappled sub-canopy shadow
    const canopyDapple = micro.mul(0.58).add(puddleNoise.mul(0.42))
    const forestBase = samplePrimary(diff, 4).rgb.mul(mix(vec3(0.15, 0.34, 0.12), vec3(0.31, 0.53, 0.21), canopyDapple))
    const farCanopyVelvet = mix(vec3(0.09, 0.25, 0.08), vec3(0.19, 0.40, 0.14), macro.mul(0.6).add(canopyDapple.mul(0.4)))
    const cForest = mix(forestBase, farCanopyVelvet, smoothstep(320.0, 1800.0, dist))
    const cSnow = sampleSecondary(diff, 5).rgb.mul(1.04)

    // Bengal Paddy Fields: irrigated plots, earthen bunds, crop stages & mirror-flooded rice plots
    const plot = wp.div(vec2(44.0, 29.0))
    const cell = floor(plot)
    const h = fract(sin(dot(cell, vec2(127.1, 311.7))).mul(43758.5453))
    const f = fract(plot)
    const bund = max(smoothstep(0.038, 0.0, min(f.x, f.y)), smoothstep(0.962, 1.0, max(f.x, f.y)))
    const young = vec3(0.24, 0.48, 0.10), ripe = vec3(0.54, 0.50, 0.15), lush = vec3(0.14, 0.38, 0.08)
    const crop = mix(mix(lush, young, smoothstep(0.2, 0.6, h)), ripe, smoothstep(0.82, 0.97, h))
    const rows = sin(wp.x.mul(2.5).add(h.mul(6.0))).mul(0.5).add(0.5).mul(0.18).add(0.82)
    const flooded = step(0.78, fract(h.mul(7.13))).mul(float(1.0).sub(far.mul(0.8)))
    let cPaddy = cGrassRaw.mul(0.28).add(crop.mul(0.76)).mul(rows)
    cPaddy = mix(cPaddy, vec3(0.10, 0.16, 0.15), flooded.mul(0.76))
    cPaddy = mix(cPaddy, cDirt.mul(0.85), bund.mul(0.88))

    let col = cSand.mul(wSand).add(cGrass.mul(wGrass)).add(cMud.mul(wMud)).add(cRock.mul(wRock))
      .add(cForest.mul(wForest)).add(cPaddy.mul(wPaddy)).add(cSnow.mul(wSnow))
    // Smooth per-pixel alluvial riverbank / beach margin right along water level (0m .. 1.9m)
    const shoreBand = smoothstep(2.1, 0.35, wy).mul(smoothstep(-1.4, -0.05, wy)).mul(float(1.0).sub(pixelCliff))
    const shoreTint = mix(cMud, cSand, clamp(wSand.mul(1.6).add(0.25), 0.0, 1.0))
    col = mix(col, shoreTint, shoreBand.mul(0.62))
    // Override steep per-pixel slopes with crisp tri-planar bare eroded cliff rock!
    col = mix(col, cRock, pixelCliff)

    // Slope & canopy-floor ambient occlusion
    const slopeSteep = float(1.0).sub(ny)
    const cavityAo = clamp(float(1.0).sub(slopeSteep.mul(0.42)).sub(wForest.mul(0.26)).mul(micro.mul(0.24).add(0.86)), 0.36, 1.06)
    col = col.mul(cavityAo)

    // Wet shoreline & monsoon puddle darkening
    const puddle = smoothstep(0.64, 0.86, puddleNoise).mul(wet.mul(0.75).add(wMud.mul(0.45)))
    col = col.mul(float(1.0).sub(wet.mul(0.36)).sub(puddle.mul(0.18)))

    // Directional Mie + Rayleigh Atmospheric Scattering & Golden Valley Haze (4/6!)
    if (sky?.applyAerialPerspective) {
      col = sky.applyAerialPerspective(col, positionWorld)
    }
    return col
  })

  // Micro-modulated roughness: bare rock cliffs have crisp mineral specular, puddles & flooded paddies mirror the sky
  const roughness = Fn(() => {
    const wp = positionWorld.xz
    const wy = positionWorld.y
    const dist = positionWorld.distance(cameraPosition)
    const far = smoothstep(80.0, 1600.0, dist)
    const wet = max(sB.w.mul(0.35), smoothstep(2.45, -0.15, wy))
    const pixelCliff = smoothstep(0.86, 0.56, clamp(normalWorld.y, 0.0, 1.0))
    const puddleNoise = texture(noiseTex, wp.div(150.0).add(vec2(0.31, 0.77))).z
    const puddle = smoothstep(0.64, 0.86, puddleNoise).mul(wet.mul(0.85).add(sA.z.mul(0.5)))

    const plot = wp.div(vec2(44.0, 29.0))
    const h = fract(sin(dot(floor(plot), vec2(127.1, 311.7))).mul(43758.5453))
    const f = fract(plot)
    const inPlot = step(0.04, min(f.x, f.y)).mul(step(max(f.x, f.y), 0.96))
    const floodedPaddy = step(0.78, fract(h.mul(7.13))).mul(sB.y).mul(inPlot).mul(float(1.0).sub(far.mul(0.75)))

    const baseR = mix(
      sA.x.mul(0.86).add(sA.y.mul(0.84)).add(sA.z.mul(0.46)).add(sA.w.mul(0.58))
        .add(sB.x.mul(0.88)).add(sB.y.mul(0.78)).add(sB.z.mul(0.42)),
      float(0.56),
      pixelCliff,
    )
    let r = mix(baseR, float(0.11), clamp(wet.mul(0.72).add(puddle), 0.0, 0.92).mul(float(1.0).sub(pixelCliff)))
    r = mix(r, float(0.07), floodedPaddy.mul(0.88))
    return clamp(r, 0.06, 0.95)
  })

  const normal = Fn(() => {
    const wp = positionWorld.xz
    const wy = positionWorld.y
    const dist = positionWorld.distance(cameraPosition)
    const strength = float(1.0).sub(smoothstep(55.0, 1600.0, dist)).mul(1.42)
    const uvA = wp.div(6.2)
    const uvCliff = vec2(wp.x.add(wp.y.mul(0.73)), wy.mul(1.35)).div(7.5)
    const pixelCliff = smoothstep(0.86, 0.56, clamp(normalWorld.y, 0.0, 1.0))
    const n = (layer) => texture(nor, uvA).depth(int(layer)).xyz.mul(2.0).sub(1.0)
    const nRockCliff = texture(nor, uvCliff).depth(int(3)).xyz.mul(2.0).sub(1.0).mul(1.45)
    const tnFlat = lite
      ? mix(n(1), n(0).mul(0.55), clamp(sA.x.add(sA.z), 0.0, 1.0))
      : n(0).mul(sA.x).add(n(1).mul(sA.y)).add(n(2).mul(sA.z)).add(n(3).mul(sA.w).mul(1.35))
        .add(n(4).mul(sB.x)).add(n(1).mul(sB.y)).add(n(5).mul(sB.z))
    const tn = mix(tnFlat, nRockCliff, pixelCliff)
    const gn = normalWorld
    const pert = normalize(vec3(gn.x.add(tn.x.mul(strength)), gn.y, gn.z.sub(tn.y.mul(strength))))
    return transformNormalToView(pert)
  })

  material.colorNode = shading()
  material.roughnessNode = roughness()
  material.metalnessNode = float(0.02)
  material.normalNode = normal()

  // ---------------- streaming quadtree ----------------
  const group = new THREE.Group(); group.name = 'terrain'
  scene.add(group)
  const index = makeIndex(N)
  const workers = []
  const maxPool = isNativeApk() ? 6 : 4
  const nW = Math.max(1, Math.min(maxPool, nativeCpuCores() - (isNativeApk() ? 2 : 1)))
  const pending = new Map()
  let nextId = 1
  for (let i = 0; i < nW; i++) {
    const w = new Worker(new URL('./terrain.worker.js', import.meta.url), { type: 'module' })
    w.onmessage = (e) => onChunk(e.data)
    w.busy = 0
    workers.push(w)
  }
  const chunks = new Map()
  const keyOf = (x0, z0, s) => `${x0},${z0},${s}`

  function request(c) {
    c.state = 'pending'
    const id = nextId++
    pending.set(id, c)
    const w = workers.reduce((a, b) => (a.busy <= b.busy ? a : b))
    w.busy++; c.worker = w
    w.postMessage({ id, x0: c.x0, z0: c.z0, size: c.size, n: N })
  }
  function onChunk({ id, pos, nor: nrm, sA: a, sB: b, minY, maxY }) {
    const c = pending.get(id); pending.delete(id)
    if (!c) return
    c.worker.busy--
    if (c.state === 'dead') return
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
    geo.setAttribute('splatA', new THREE.BufferAttribute(a, 4))
    geo.setAttribute('splatB', new THREE.BufferAttribute(b, 4))
    geo.setIndex(index)
    const hs = c.size / 2
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(-hs, minY, -hs), new THREE.Vector3(hs, maxY, hs))
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere())
    const mesh = new THREE.Mesh(geo, material)
    mesh.position.set(c.x0 + hs, 0, c.z0 + hs)
    mesh.matrixAutoUpdate = false; mesh.updateMatrix()
    mesh.receiveShadow = true
    // Only elevated mountain chunks cast terrain self-shadows — saves dozens of shadow draw calls over flat delta!
    mesh.castShadow = !quality.isMobile && c.size <= 1024 && maxY > 36
    mesh.visible = false
    group.add(mesh)
    c.mesh = mesh; c.state = 'ready'
  }

  const cam = new THREE.Vector3()
  let minSize = 128
  function desiredLeaves(out, x0, z0, s) {
    const cx = Math.max(x0, Math.min(cam.x, x0 + s)), cz = Math.max(z0, Math.min(cam.z, z0 + s))
    const d = Math.hypot(cam.x - cx, cam.z - cz, Math.max(0, cam.y - 40) * 0.8)
    const k = 1.9 * quality.settings.terrainDetail
    if (s > minSize && d < s * k) {
      const h = s / 2
      desiredLeaves(out, x0, z0, h); desiredLeaves(out, x0 + h, z0, h)
      desiredLeaves(out, x0, z0 + h, h); desiredLeaves(out, x0 + h, z0 + h, h)
    } else out.push([x0, z0, s])
  }
  const contains = (a, b) => b.x0 >= a.x0 && b.z0 >= a.z0 && b.x0 + b.size <= a.x0 + a.size && b.z0 + b.size <= a.z0 + a.size
  const overlaps = (a, b) => contains(a, b) || contains(b, a)

  let desired = new Set(), lastUpdate = -1
  function update(cameraPos, time) {
    uTime.value = time
    cam.copy(cameraPos)
    if (time - lastUpdate < 0.15 && desired.size) { apply(); return }
    lastUpdate = time
    const leaves = []
    desiredLeaves(leaves, -ROOT / 2, -ROOT / 2, ROOT)
    desired = new Set()
    leaves.sort((a, b) => Math.hypot(a[0] + a[2] / 2 - cam.x, a[1] + a[2] / 2 - cam.z) - Math.hypot(b[0] + b[2] / 2 - cam.x, b[1] + b[2] / 2 - cam.z))
    for (const [x0, z0, s] of leaves) {
      const k = keyOf(x0, z0, s)
      desired.add(k)
      let c = chunks.get(k)
      if (!c) { c = { x0, z0, size: s, state: 'new', mesh: null, used: time }; chunks.set(k, c) }
      c.used = time
      if (c.state === 'new' && pending.size < nW * 6) request(c)
    }
    apply()
    if (chunks.size > 600) {
      const old = [...chunks.entries()].filter(([k, c]) => !desired.has(k) && !(c.mesh && c.mesh.visible) && c.state !== 'pending').sort((a, b) => a[1].used - b[1].used)
      for (const [k, c] of old.slice(0, chunks.size - 500)) {
        if (c.mesh) { group.remove(c.mesh); c.mesh.geometry.dispose() }
        c.state = 'dead'; chunks.delete(k)
      }
    }
  }
  function apply() {
    const want = [...desired].map((k) => chunks.get(k))
    const blockers = []
    for (const c of chunks.values()) {
      if (!c.mesh || !c.mesh.visible || desired.has(keyOf(c.x0, c.z0, c.size))) continue
      const repl = want.filter((w) => overlaps(w, c))
      if (repl.length && repl.every((w) => w.state === 'ready')) c.mesh.visible = false
      else blockers.push(c)
    }
    for (const w of want) {
      if (w.state !== 'ready') continue
      w.mesh.visible = !blockers.some((b) => overlaps(b, w))
    }
  }

  function ready() {
    let total = 0, done = 0
    for (const k of desired) { total++; if (chunks.get(k)?.state === 'ready') done++ }
    return total ? done / total : 0
  }

  quality.onChange(() => { lastUpdate = -1 })
  return { group, material, update, ready, setMinSize(s) { minSize = s } }
}
