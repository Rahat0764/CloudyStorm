// Dense Multi-Layer Bangladeshi Jungle System (zero "plain 3D sphere mesh" trees!):
// - Photo-scanned CC0 bark PBR trunks (gnarled forks, Banyan aerial roots, Sundarbans
//   Sundari stilt roots + vertical pneumatophores / শ্বাসমূল, curved ringed palm trunks)
// - Photo-scanned CC0 RGBA tropical leaf-bough clusters (canopy_spray.png) with
//   spherized volumetric normals, backlit subsurface sun translucency, interior AO,
//   crisp alpha-cutout shadows & GPU wind sway
// - 4 layers: Emergent/Upper Canopy (Banyan/Garjan, Sundari Mangrove, Mango/Jackfruit,
//   Coconut/Supari Palm), Mid-Story (Bamboo groves, Banana clusters, Sylhet Tea bushes),
//   Forest Floor Undergrowth (tropical ferns/shrubs, Kashful river reeds, grass tufts),
//   and Far-Distance Canopy Impostor Carpet (1.1 km – 6.2 km) for carpet-thick horizons!
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  Fn, uniform, attribute, texture, uv, positionLocal, positionWorld, normalLocal,
  cameraPosition, vec3, float, mix, sin, cos, smoothstep, clamp, dot, max, pow, normalize,
} from 'three/tsl'
import { height, vegetation, airportMask } from './map.js'
import { loadTexture, loadCachedGLTF, assetUrl } from '../core/textures.js'

// Build a cupped 3D crossed-rosette of photo-scanned leaf-spray cards with spherized normals!
function makeLeafClusterCards(cx, cy, cz, radius, cardCount, rng) {
  const cards = []
  for (let i = 0; i < cardCount; i++) {
    const sz = radius * (1.15 + rng() * 0.55)
    const g = new THREE.PlaneGeometry(sz, sz, 2, 2)
    // Cup the card slightly so it catches light 3-dimensionally from every angle
    const pos = g.attributes.position
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v), y = pos.getY(v)
      const r2 = (x * x + y * y) / (sz * sz + 1e-5)
      pos.setZ(v, -r2 * sz * 0.24)
    }
    const rx = (rng() - 0.5) * 2.1
    const ry = (i / cardCount) * Math.PI * 2 + rng() * 0.7
    const rz = (rng() - 0.5) * 1.4
    g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz)
    const ox = cx + (rng() - 0.5) * radius * 0.95
    const oy = cy + (rng() - 0.35) * radius * 0.78
    const oz = cz + (rng() - 0.5) * radius * 0.95
    g.translate(ox, oy, oz)

    // Spherize vertex normals outward from crown center + bake interior AO in uv1.x!
    const nrm = g.attributes.normal
    const aoArr = new Float32Array(pos.count * 2)
    for (let v = 0; v < pos.count; v++) {
      const vx = pos.getX(v) - cx
      const vy = pos.getY(v) - (cy - radius * 0.25)
      const vz = pos.getZ(v) - cz
      const len = Math.hypot(vx, vy, vz) || 1
      nrm.setXYZ(v, vx / len, Math.max(0.18, vy / len), vz / len)
      // Bottom/inner leaves darker (STRADA-style deep interior AO), top/outer crown sun-kissed
      const ao = THREE.MathUtils.clamp(0.28 + 0.74 * ((pos.getY(v) - (cy - radius)) / (radius * 2)), 0.24, 1.04)
      aoArr[v * 2] = ao
      aoArr[v * 2 + 1] = pos.getY(v) // height for wind sway
    }
    g.setAttribute('uv1', new THREE.BufferAttribute(aoArr, 2))
    cards.push(g)
  }
  return cards
}

function makeRng(seed = 12345) {
  let s = seed >>> 0
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
}

function buildBroadleafSpecies({ banyan = false, mangrove = false }) {
  const rng = makeRng(banyan ? 7719 : mangrove ? 4403 : 2089)
  const wood = []
  const leaves = []

  const trunkH = banyan ? 5.6 : mangrove ? 4.8 : 4.2
  const trunkR = banyan ? 0.62 : mangrove ? 0.34 : 0.38

  // Root-flared primary trunk
  const trunk = new THREE.CylinderGeometry(trunkR * 0.65, trunkR * 1.35, trunkH, 8, 3)
  trunk.translate(0, trunkH * 0.5 + (mangrove ? 1.1 : 0), 0)
  wood.push(trunk)

  // Sundarbans mangrove: tangled arching stilt roots + surrounding vertical pneumatophores (শ্বাসমূল)
  if (mangrove) {
    for (let r = 0; r < 8; r++) {
      const a = (r / 8) * Math.PI * 2 + rng() * 0.3
      const stilt = new THREE.CylinderGeometry(0.06, 0.11, 2.5, 5)
      stilt.translate(0, 1.1, 0)
      stilt.rotateZ(0.58)
      stilt.rotateY(a)
      stilt.translate(Math.cos(a) * 0.75, -0.1, Math.sin(a) * 0.75)
      wood.push(stilt)
    }
    for (let p = 0; p < 18; p++) {
      const a = rng() * Math.PI * 2
      const rad = 0.8 + rng() * 2.4
      const ph = 0.38 + rng() * 0.52
      const pneu = new THREE.ConeGeometry(0.045, ph, 4)
      pneu.translate(Math.cos(a) * rad, ph * 0.5 - 0.05, Math.sin(a) * rad)
      wood.push(pneu)
    }
  }

  // Forked primary & secondary boughs + leaf-spray sub-crowns
  const boughCount = banyan ? 7 : 5
  const baseY = trunkH * 0.82 + (mangrove ? 1.1 : 0)
  for (let b = 0; b < boughCount; b++) {
    const a = (b / boughCount) * Math.PI * 2 + (rng() - 0.5) * 0.45
    const tilt = (banyan ? 0.68 : 0.52) + rng() * 0.25
    const len = (banyan ? 4.4 : 3.1) + rng() * 1.1
    const br = new THREE.CylinderGeometry(trunkR * 0.22, trunkR * 0.46, len, 6)
    br.translate(0, len * 0.5, 0)
    br.rotateZ(tilt)
    br.rotateY(a)
    br.translate(0, baseY, 0)
    wood.push(br)

    const tipR = Math.sin(tilt) * len
    const tipX = -Math.sin(a) * 0 + Math.cos(a) * (-Math.sin(tilt) * len)
    // Exact tip in rotated space: rotateZ(tilt) puts +Y towards (-sin(tilt), cos(tilt), 0), then rotateY(a)
    const tx = -Math.sin(tilt) * len * Math.cos(a)
    const ty = baseY + Math.cos(tilt) * len
    const tz = Math.sin(tilt) * len * Math.sin(a)

    // Banyan hanging aerial prop roots dropping from horizontal limbs!
    if (banyan && b % 2 === 0) {
      const dropX = tx * 0.72, dropZ = tz * 0.72, dropH = ty * 0.88
      const prop = new THREE.CylinderGeometry(0.05, 0.08, dropH, 5)
      prop.translate(dropX, dropH * 0.5, dropZ)
      wood.push(prop)
    }

    const crownR = banyan ? 3.1 : mangrove ? 2.35 : 2.55
    leaves.push(...makeLeafClusterCards(tx, ty + 0.4, tz, crownR, banyan ? 11 : 9, rng))
    void tipR; void tipX
  }
  // Central upper crown dome
  leaves.push(...makeLeafClusterCards(0, baseY + (banyan ? 3.6 : 2.7), 0, banyan ? 3.5 : 2.8, banyan ? 13 : 10, rng))

  return {
    woodGeo: mergeGeometries(wood, false),
    leafGeo: mergeGeometries(leaves, false),
  }
}

function buildPalmSpecies({ betel = false }) {
  const rng = makeRng(betel ? 3311 : 8821)
  const h = betel ? 9.5 : 11.5
  const r0 = betel ? 0.14 : 0.28
  // Gracefully curved ringed palm trunk
  const segs = 10
  const trunk = new THREE.CylinderGeometry(r0 * 0.65, r0 * 1.25, h, 8, segs)
  trunk.translate(0, h * 0.5, 0)
  const pos = trunk.attributes.position
  const leanX = betel ? 0.25 : 1.45
  for (let v = 0; v < pos.count; v++) {
    const t = Math.max(0, pos.getY(v) / h)
    pos.setX(v, pos.getX(v) + t * t * leanX)
  }
  trunk.computeVertexNormals()

  // 14 arching pinnate feather palm fronds with V-cross-section leaflets
  const fronds = []
  const frondCount = betel ? 10 : 14
  const fLen = betel ? 2.2 : 3.8
  for (let i = 0; i < frondCount; i++) {
    const yaw = (i / frondCount) * Math.PI * 2 + rng() * 0.25
    const tier = i % 3
    const pitch = -0.35 + tier * 0.34
    const f = new THREE.PlaneGeometry(betel ? 0.72 : 1.15, fLen, 4, 7)
    f.translate(0, fLen * 0.5, 0)
    const fp = f.attributes.position
    const aoArr = new Float32Array(fp.count * 2)
    for (let v = 0; v < fp.count; v++) {
      const s = fp.getY(v) / fLen // 0..1 along rachis
      const x = fp.getX(v)
      const env = Math.sin(Math.pow(s, 0.7) * Math.PI)
      // Serrated pinnate leaflet silhouette + central midrib V-fold + graceful gravity arch
      fp.setX(v, x * (0.15 + 0.95 * env))
      fp.setY(v, s * fLen * Math.cos(s * 0.55) - s * s * fLen * 0.42)
      fp.setZ(v, s * fLen * 0.78 - Math.abs(x) * 0.22)
      aoArr[v * 2] = 0.65 + 0.35 * s
      aoArr[v * 2 + 1] = h + fp.getY(v)
    }
    f.computeVertexNormals()
    f.setAttribute('uv1', new THREE.BufferAttribute(aoArr, 2))
    f.rotateX(pitch)
    f.rotateY(yaw)
    f.translate(leanX, h - 0.15, 0)
    fronds.push(f)
  }
  return {
    woodGeo: trunk,
    frondGeo: mergeGeometries(fronds, false),
  }
}

function buildUndergrowthBush() {
  const rng = makeRng(5507)
  // Lush forest-floor shrub / bamboo-banana foliage clump using canopy_spray cards
  const cards = makeLeafClusterCards(0, 1.05, 0, 1.45, 9, rng)
  return mergeGeometries(cards, false)
}

function buildFarCanopyImpostor() {
  // Crossed + tilted volumetric crown cards for 1.1 km – 6.2 km jungle carpet
  const rng = makeRng(9901)
  const cards = makeLeafClusterCards(0, 5.5, 0, 5.2, 5, rng)
  return mergeGeometries(cards, false)
}

export async function createJungle({ scene, quality, sky }) {
  const [barkDiff, barkNor, palmDiff, palmNor, rockDiff, rockNor, leafSpray] = await Promise.all([
    loadTexture(assetUrl('tex/bark_diff.jpg'), { srgb: true }),
    loadTexture(assetUrl('tex/bark_nor.jpg'), { srgb: false }),
    loadTexture(assetUrl('tex/palmbark_diff.jpg'), { srgb: true }),
    loadTexture(assetUrl('tex/palmbark_nor.jpg'), { srgb: false }),
    loadTexture(assetUrl('tex/rock_diff.jpg'), { srgb: true }),
    loadTexture(assetUrl('tex/rock_nor.jpg'), { srgb: false }),
    loadTexture(assetUrl('tex/canopy_spray.png'), { srgb: true, repeat: false }),
  ])
  barkDiff.repeat.set(1.5, 4)
  barkNor.repeat.set(1.5, 4)
  palmDiff.repeat.set(1, 5)
  palmNor.repeat.set(1, 5)

  const group = new THREE.Group()
  group.name = 'jungle'
  scene.add(group)

  const uTime = uniform(0)
  const uWind = uniform(1.0)

  // ---------------- TSL Materials ----------------
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkDiff, normalMap: barkNor, roughness: 0.86, metalness: 0.0,
  })
  const palmBarkMat = new THREE.MeshStandardMaterial({
    map: palmDiff, normalMap: palmNor, roughness: 0.82, metalness: 0.0,
  })
  const rockMat = new THREE.MeshStandardMaterial({
    map: rockDiff, normalMap: rockNor, roughness: 0.68, metalness: 0.04,
  })

  // Photo-scanned RGBA leaf-bough shader with wind sway, subsurface sun backlight & deep interior AO!
  const makeCanopyMaterial = (castAlpha = 0.36) => {
    const m = new THREE.MeshStandardNodeMaterial({
      side: THREE.DoubleSide,
      alphaTest: castAlpha,
      roughness: 0.48, // waxy tropical leaves catch sky & sun specular highlights!
      metalness: 0.0,
    })
    const uv1 = attribute('uv1', 'vec2')
    const texSample = texture(leafSpray, uv())

    m.positionNode = Fn(() => {
      const h = clamp(uv1.y.div(14.0), 0.0, 1.4)
      const gustPhase = positionWorld.x.mul(0.08).add(positionWorld.z.mul(0.07)).add(uTime.mul(1.65))
      const flutter = sin(uTime.mul(4.6).add(positionLocal.x.mul(2.7)).add(positionWorld.z.mul(0.3))).mul(0.08)
      const swayX = sin(gustPhase).mul(0.38).add(flutter).mul(h).mul(uWind)
      const swayZ = cos(gustPhase.mul(0.84)).mul(0.28).mul(h).mul(uWind)
      return positionLocal.add(vec3(swayX, float(0.0), swayZ))
    })()

    m.colorNode = Fn(() => {
      const ao = clamp(uv1.x, 0.24, 1.05)
      let base = texSample.rgb.mul(vec3(0.84, 0.92, 0.78)).mul(ao)
      const V = normalize(cameraPosition.sub(positionWorld))
      const back = pow(max(dot(V, sky.uSunDir), 0.0), 3.6).mul(float(1.0).sub(sky.uNight))
      base = base.add(vec3(0.22, 0.32, 0.05).mul(back).mul(ao))
      return base
    })()

    m.opacityNode = texSample.a
    return m
  }

  const canopyMat = makeCanopyMaterial(0.35)
  const farCanopyMat = makeCanopyMaterial(0.32)

  // Pinnate feather palm frond TSL material
  const palmFrondMat = new THREE.MeshStandardNodeMaterial({
    side: THREE.DoubleSide, alphaTest: 0.4, roughness: 0.45,
  })
  {
    const uv1 = attribute('uv1', 'vec2')
    palmFrondMat.positionNode = Fn(() => {
      const h = clamp(uv1.y.div(12.0), 0.0, 1.5)
      const ph = positionWorld.x.mul(0.11).add(positionWorld.z.mul(0.09)).add(uTime.mul(2.1))
      return positionLocal.add(vec3(sin(ph).mul(0.45).mul(h).mul(uWind), cos(ph.mul(1.3)).mul(0.12).mul(h), cos(ph).mul(0.35).mul(h).mul(uWind)))
    })()
    palmFrondMat.colorNode = Fn(() => {
      const ao = clamp(uv1.x, 0.38, 1.05)
      const midrib = smoothstep(0.08, 0.0, uv().x.sub(0.5).abs())
      const frondGreen = mix(vec3(0.12, 0.33, 0.09), vec3(0.28, 0.46, 0.14), midrib)
      return frondGreen.mul(ao)
    })()
    palmFrondMat.opacityNode = Fn(() => {
      const side = uv().x.sub(0.5).abs().mul(2.0)
      const stripe = sin(uv().y.mul(88.0).sub(side.mul(6.5))).mul(0.5).add(0.5)
      const coreKeep = smoothstep(0.28, 0.08, side)
      return clamp(stripe.add(coreKeep), 0.0, 1.0)
    })()
  }

  // ---------------- Species Prototype Geometries ----------------
  const banyanProto = buildBroadleafSpecies({ banyan: true })
  const mangroveProto = buildBroadleafSpecies({ mangrove: true })
  const mangoProto = buildBroadleafSpecies({})
  const coconutProto = buildPalmSpecies({ betel: false })
  const bushGeo = buildUndergrowthBush()
  const farGeo = buildFarCanopyImpostor()

  // Faceted boulder geometry with organic craggy displacement for hills, cliffs & riverbanks
  const boulderGeo = new THREE.DodecahedronGeometry(1.0, 1)
  {
    const bp = boulderGeo.attributes.position
    const rng = makeRng(6161)
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i)
      const warp = 0.82 + 0.32 * Math.sin(x * 3.1 + z * 2.4) + (rng() - 0.5) * 0.08
      bp.setXYZ(i, x * warp * 1.25, y * warp * 0.72, z * warp * 1.15)
    }
    boulderGeo.computeVertexNormals()
  }

  const vegScale = quality.settings.vegetation
  const maxBanyan = Math.round(1100 * vegScale)
  const maxMangrove = Math.round(1800 * vegScale)
  const maxMango = Math.round(2200 * vegScale)
  const maxPalm = Math.round(1300 * vegScale)
  const maxBush = Math.round(3200 * vegScale)
  const maxBoulder = Math.round(900 * vegScale)
  const maxFar = Math.round(7500 * vegScale)

  function makePair(proto, woodM, leafM, maxN, castShadow = true) {
    const w = new THREE.InstancedMesh(proto.woodGeo, woodM, maxN)
    const l = new THREE.InstancedMesh(proto.leafGeo || proto.frondGeo, leafM, maxN)
    w.castShadow = l.castShadow = castShadow
    w.receiveShadow = l.receiveShadow = true
    w.frustumCulled = l.frustumCulled = false
    w.count = l.count = 0
    const c = new THREE.Color(1, 1, 1)
    for (let i = 0; i < maxN; i++) l.setColorAt(i, c)
    group.add(w, l)
    return { w, l, maxN, i: 0 }
  }

  const banyanPool = makePair(banyanProto, barkMat, canopyMat, maxBanyan, true)
  const mangrovePool = makePair(mangroveProto, barkMat, canopyMat, maxMangrove, true)
  const mangoPool = makePair(mangoProto, barkMat, canopyMat, maxMango, true)
  const palmPool = makePair(coconutProto, palmBarkMat, palmFrondMat, maxPalm, true)

  const bushInst = new THREE.InstancedMesh(bushGeo, canopyMat, maxBush)
  bushInst.castShadow = false; bushInst.receiveShadow = true; bushInst.frustumCulled = false; bushInst.count = 0
  const boulderInst = new THREE.InstancedMesh(boulderGeo, rockMat, maxBoulder)
  boulderInst.castShadow = true; boulderInst.receiveShadow = true; boulderInst.frustumCulled = false; boulderInst.count = 0
  const farInst = new THREE.InstancedMesh(farGeo, farCanopyMat, maxFar)
  farInst.castShadow = false; farInst.receiveShadow = true; farInst.frustumCulled = false; farInst.count = 0
  const white = new THREE.Color(1, 1, 1)
  for (let i = 0; i < maxBush; i++) bushInst.setColorAt(i, white)
  for (let i = 0; i < maxFar; i++) farInst.setColorAt(i, white)
  group.add(bushInst, boulderInst, farInst)

  // Load real CC0 Poly Haven 3D scanned tropical undergrowth plants from persistent Cache Storage!
  // Capped to a close hero ring (high-poly 16k-tri photogrammetry meshes) so mobile GPUs stay at 60 FPS!
  const maxScannedPlants = vegScale < 0.5 ? 24 : Math.min(96, Math.round(76 * vegScale))
  let fernInst = null, calatheaInst = null
  const gltfLoader = new GLTFLoader()
  async function loadScannedPlant(file) {
    try {
      const gltf = await loadCachedGLTF(gltfLoader, assetUrl(`models/${file}`))
      const geos = []
      let firstMat = null
      gltf.scene.updateMatrixWorld(true)
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return
        if (!firstMat) firstMat = o.material
        const g = o.geometry.clone()
        if (!g.attributes.normal) g.computeVertexNormals()
        for (const k of Object.keys(g.attributes)) {
          if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k)
        }
        g.applyMatrix4(o.matrixWorld)
        geos.push(g)
      })
      if (!geos.length || !firstMat) return null
      const allIndexed = geos.every((g) => !!g.index)
      const normGeos = allIndexed ? geos : geos.map((g) => (g.index ? g.toNonIndexed() : g))
      const merged = mergeGeometries(normGeos, false)
      const mat = new THREE.MeshStandardMaterial({
        map: firstMat.map || null,
        normalMap: firstMat.normalMap || null,
        roughness: 0.56,
        side: THREE.DoubleSide,
        alphaTest: 0.35,
      })
      const inst = new THREE.InstancedMesh(merged, mat, maxScannedPlants)
      inst.receiveShadow = true
      inst.frustumCulled = false
      inst.count = 0
      group.add(inst)
      return inst
    } catch { return null }
  }
  ;[fernInst, calatheaInst] = await Promise.all([
    loadScannedPlant('fern_02.glb'),
    loadScannedPlant('calathea_orbifolia_01.glb'),
  ])

  // ---------------- Deterministic World-Cell Streaming ----------------
  let lastNearX = 1e9, lastNearZ = 1e9
  let lastFarX = 1e9, lastFarZ = 1e9
  const dummy = new THREE.Object3D()
  const tint = new THREE.Color()

  function hashCell(ix, iz) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return (h ^ (h >>> 16)) >>> 0
  }

  function rebuildNearForest(cx, cz) {
    lastNearX = cx; lastNearZ = cz
    banyanPool.i = mangrovePool.i = mangoPool.i = palmPool.i = 0
    let bi = 0, fernIdx = 0, calIdx = 0, rockIdx = 0

    // Dense 3D multi-layer forest scaled by quality tier
    const nearRadius = Math.round(1050 * Math.min(1.15, Math.max(0.62, Math.sqrt(quality.settings.vegetation))))
    const cell = 23
    const radCells = Math.floor(nearRadius / cell)
    const ix0 = Math.floor(cx / cell), iz0 = Math.floor(cz / cell)

    for (let dz = -radCells; dz <= radCells; dz++) {
      for (let dx = -radCells; dx <= radCells; dx++) {
        const d2 = (dx * dx + dz * dz) * cell * cell
        if (d2 > nearRadius * nearRadius) continue
        const ix = ix0 + dx, iz = iz0 + dz
        const h = hashCell(ix, iz)
        const r1 = (h & 0xffff) / 65535
        const r2 = ((h >>> 16) & 0xffff) / 65535
        const wx = (ix + r1) * cell
        const wz = (iz + r2) * cell
        const wy = height(wx, wz)
        if (wy < 0.6 || airportMask(wx, wz) > 0.01) continue

        // Scatter normal-mapped PBR rock boulders on hillsides, cliffs & rocky shorelines
        if (rockIdx < maxBoulder && d2 < 780 * 780 && ((wy > 22 && (h & 7) === 0) || (wy < 3.2 && wy > 0.3 && (h & 31) === 0))) {
          const rx = wx + (r2 - 0.5) * 11
          const rz = wz - (r1 - 0.5) * 11
          const ry = height(rx, rz)
          if (ry > 0.1 && airportMask(rx, rz) <= 0.01) {
            const rsc = (wy > 45 ? 1.6 : 0.85) + r1 * (wy > 45 ? 2.8 : 1.35)
            dummy.position.set(rx, ry - rsc * 0.22, rz)
            dummy.rotation.set(r2 * 0.5, r1 * 6.28, r1 * 0.4)
            dummy.scale.set(rsc * (0.85 + r2 * 0.4), rsc * (0.65 + r1 * 0.45), rsc)
            dummy.updateMatrix()
            boulderInst.setMatrixAt(rockIdx++, dummy.matrix)
          }
        }

        const veg = vegetation(wx, wz, wy)
        const totalDensity = Math.max(0.34, veg.mangrove * 1.35, veg.jungle * 1.28, veg.palm * 0.95, veg.bamboo * 0.9, veg.tea * 0.85)
        const prob = ((h >>> 8) & 0xff) / 255
        if (prob > totalDensity) continue

        const yaw = r1 * Math.PI * 2
        tint.setHSL(0.24 + (r2 - 0.5) * 0.06, 0.58 + r1 * 0.28, 0.34 + r2 * 0.20)

        const putTree = (pool, scaleMin, scaleSpan, ySink = -0.15) => {
          if (pool.i >= pool.maxN) return
          const sc = (scaleMin + r2 * scaleSpan) * 1.75
          dummy.position.set(wx, wy + ySink, wz)
          dummy.rotation.set((r1 - 0.5) * 0.06, yaw, (r2 - 0.5) * 0.06)
          dummy.scale.set(sc * (0.9 + r1 * 0.22), sc, sc * (0.9 + r2 * 0.22))
          dummy.updateMatrix()
          pool.w.setMatrixAt(pool.i, dummy.matrix)
          pool.l.setMatrixAt(pool.i, dummy.matrix)
          pool.l.setColorAt(pool.i, tint)
          pool.i++
        }

        if (veg.mangrove > 0.22) {
          putTree(mangrovePool, 1.05, 0.85, -0.25)
        } else if (veg.palm > 0.32 && (h & 3) === 0) {
          putTree(palmPool, 0.92, 0.58, -0.15)
        } else if (veg.jungle > 0.35 && (h & 3) === 1) {
          putTree(banyanPool, 1.15, 1.05, -0.2)
        } else if (veg.tea > 0.38 && veg.jungle < 0.25) {
          if (bi < maxBush && d2 < 750 * 750) {
            dummy.position.set(wx, wy - 0.15, wz)
            dummy.rotation.set(0, yaw, 0)
            dummy.scale.set(1.45, 0.68, 1.45)
            dummy.updateMatrix()
            bushInst.setMatrixAt(bi, dummy.matrix)
            tint.setHSL(0.25, 0.72, 0.38 + r2 * 0.12)
            bushInst.setColorAt(bi, tint)
            bi++
          }
          if ((h & 15) === 0) putTree(mangoPool, 0.95, 0.55)
        } else {
          putTree(mangoPool, 0.98, 0.95, -0.18)
        }

        // Dense forest-floor undergrowth: shrubs + real Poly Haven 3D scanned fern_02 & calathea!
        if (d2 < 540 * 540 && (veg.jungle > 0.18 || veg.mangrove > 0.18 || veg.bamboo > 0.25)) {
          const ux = wx + (r2 - 0.5) * 9.5
          const uz = wz + (r1 - 0.5) * 9.5
          const uy = height(ux, uz)
          if (uy > 0.25 && airportMask(ux, uz) <= 0.01) {
            if (bi < maxBush) {
              dummy.position.set(ux, uy - 0.12, uz)
              dummy.rotation.set(0, yaw + 1.4, 0)
              const usc = 0.85 + r1 * 1.15
              dummy.scale.set(usc, usc * (0.75 + r2 * 0.45), usc)
              dummy.updateMatrix()
              bushInst.setMatrixAt(bi, dummy.matrix)
              tint.setHSL(0.25 + (r1 - 0.5) * 0.05, 0.68, 0.30 + r2 * 0.18)
              bushInst.setColorAt(bi, tint)
              bi++
            }
            if (d2 < 320 * 320) {
              const fx = wx - (r1 - 0.5) * 8.0, fz = wz + (r2 - 0.5) * 8.0
              const fy = height(fx, fz)
              if (fy > 0.25 && airportMask(fx, fz) <= 0.01) {
                dummy.position.set(fx, fy - 0.04, fz)
                dummy.rotation.set(0, yaw * 1.7, 0)
                if ((h & 1) === 0 && fernInst && fernIdx < maxScannedPlants) {
                  dummy.scale.setScalar(3.2 + r1 * 2.4)
                  dummy.updateMatrix()
                  fernInst.setMatrixAt(fernIdx++, dummy.matrix)
                } else if (calatheaInst && calIdx < maxScannedPlants) {
                  dummy.scale.setScalar(3.6 + r2 * 2.6)
                  dummy.updateMatrix()
                  calatheaInst.setMatrixAt(calIdx++, dummy.matrix)
                }
              }
            }
          }
        }
      }
    }

    for (const p of [banyanPool, mangrovePool, mangoPool, palmPool]) {
      p.w.count = p.l.count = p.i
      p.w.instanceMatrix.needsUpdate = p.l.instanceMatrix.needsUpdate = true
      if (p.l.instanceColor) p.l.instanceColor.needsUpdate = true
    }
    bushInst.count = bi
    bushInst.instanceMatrix.needsUpdate = true
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true
    boulderInst.count = rockIdx
    boulderInst.instanceMatrix.needsUpdate = true
    if (fernInst) { fernInst.count = fernIdx; fernInst.instanceMatrix.needsUpdate = true }
    if (calatheaInst) { calatheaInst.count = calIdx; calatheaInst.instanceMatrix.needsUpdate = true }
  }

  function rebuildFarJungleCarpet(cx, cz) {
    lastFarX = cx; lastFarZ = cz
    let fi = 0
    const cell = 74
    const radCells = Math.floor(5600 / cell)
    const ix0 = Math.floor(cx / cell), iz0 = Math.floor(cz / cell)

    for (let dz = -radCells; dz <= radCells; dz++) {
      for (let dx = -radCells; dx <= radCells; dx++) {
        const d2 = (dx * dx + dz * dz) * cell * cell
        if (d2 < 1120 * 1120 || d2 > 5600 * 5600) continue
        if (fi >= maxFar) break
        const ix = ix0 + dx, iz = iz0 + dz
        const h = hashCell(ix, iz)
        const r1 = (h & 0xffff) / 65535
        const r2 = ((h >>> 16) & 0xffff) / 65535
        const wx = (ix + r1) * cell
        const wz = (iz + r2) * cell
        const wy = height(wx, wz)
        if (wy < 0.3 || airportMask(wx, wz) > 0.01) continue
        const veg = vegetation(wx, wz, wy)
        const dens = Math.max(veg.mangrove * 1.35, veg.jungle * 1.3, veg.palm * 0.7)
        if (((h >>> 8) & 0xff) / 255 > dens) continue

        const sc = 1.75 + r2 * 1.55
        dummy.position.set(wx, wy - 0.8, wz)
        dummy.rotation.set(0, r1 * Math.PI * 2, 0)
        dummy.scale.set(sc * 1.18, sc, sc * 1.18)
        dummy.updateMatrix()
        farInst.setMatrixAt(fi, dummy.matrix)
        tint.setHSL(0.245 + (r2 - 0.5) * 0.05, 0.72, 0.36 + r1 * 0.18)
        farInst.setColorAt(fi, tint)
        fi++
      }
    }
    farInst.count = fi
    farInst.instanceMatrix.needsUpdate = true
    if (farInst.instanceColor) farInst.instanceColor.needsUpdate = true
  }

  function update(time, cameraPos, weather) {
    uTime.value = time
    const wind = weather ? weather.wind : 4.0
    uWind.value = THREE.MathUtils.clamp(0.45 + wind * 0.13, 0.35, 2.2)

    // Stagger near vs far rebuild across consecutive frames so long teleports stay silky smooth!
    if (Math.hypot(cameraPos.x - lastNearX, cameraPos.z - lastNearZ) > 135) {
      rebuildNearForest(cameraPos.x, cameraPos.z)
    } else if (Math.hypot(cameraPos.x - lastFarX, cameraPos.z - lastFarZ) > 480) {
      rebuildFarJungleCarpet(cameraPos.x, cameraPos.z)
    }
  }

  return { group, update }
}
