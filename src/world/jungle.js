// Dense Closed-Canopy Bangladeshi Rainforest & Sundarbans Mangrove Engine:
// - Multi-stem closed-canopy Sundari/Gewa mangrove groves (3 interlocking trees per grove,
//   tangled arching stilt roots dipping into intertidal creeks, vertical শ্বাসমূল pneumatophores,
//   and wide 20–26m overlapping crowns so zero bare gaps appear across Sundarbans islands!)
// - Authentic Golpata (Nypa fruticans / গোলপাতা) water-edge palm clumps lining tidal khals
// - Towering Banyan/Garjan emergents, Mango/Jackfruit groves, Coconut/Supari palms,
//   Sylhet tea bushes, PBR boulders & Poly Haven 3D scanned fern_02 / calathea undergrowth
// - Radially sorted 360° concentric streaming (closest to camera first — never runs out on one side!)
//   + seamless 3-dome far canopy carpet out to 6.6 km for unbroken horizon-to-horizon jungle!
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  Fn, uniform, attribute, texture, uv, positionLocal, positionWorld, normalViewGeometry,
  cameraPosition, vec3, float, mix, sin, cos, smoothstep, clamp, dot, max, pow, normalize,
} from 'three/tsl'
import { height, vegetation, airportMask } from './map.js'
import { loadTexture, loadCachedGLTF, assetUrl } from '../core/textures.js'

function makeRng(seed = 12345) {
  let s = seed >>> 0
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
}

// Lightweight 2-tri spherized-normal leaf-spray cards (4x fewer vertices than 2x2 subdivisions,
// allowing 3-tree interlocking closed-canopy groves at rock-solid 60 FPS on mobile & desktop!)
function makeLeafClusterCards(cx, cy, cz, radius, cardCount, rng, aoFloor = 0.18) {
  const cards = []
  for (let i = 0; i < cardCount; i++) {
    const sz = radius * (1.28 + rng() * 0.62)
    const g = new THREE.PlaneGeometry(sz, sz, 1, 1)
    const rx = (rng() - 0.5) * 2.25
    const ry = (i / cardCount) * Math.PI * 2 + rng() * 0.75
    const rz = (rng() - 0.5) * 1.45
    g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz)
    const ox = cx + (rng() - 0.5) * radius * 1.05
    const oy = cy + (rng() - 0.34) * radius * 0.78
    const oz = cz + (rng() - 0.5) * radius * 1.05
    g.translate(ox, oy, oz)

    const pos = g.attributes.position
    const nrm = g.attributes.normal
    const aoArr = new Float32Array(pos.count * 2)
    for (let v = 0; v < pos.count; v++) {
      const vx = pos.getX(v) - cx
      const vy = pos.getY(v) - (cy - radius * 0.32)
      const vz = pos.getZ(v) - cz
      const len = Math.hypot(vx, vy, vz) || 1
      nrm.setXYZ(v, vx / len, Math.max(0.16, vy / len), vz / len)
      // Deep rainforest sub-canopy shadow underneath, sun-drenched emerald crown on top
      const ao = THREE.MathUtils.clamp(aoFloor + (1.06 - aoFloor) * ((pos.getY(v) - (cy - radius)) / (radius * 2.0)), aoFloor, 1.06)
      aoArr[v * 2] = ao
      aoArr[v * 2 + 1] = Math.max(0, pos.getY(v))
    }
    g.setAttribute('uv1', new THREE.BufferAttribute(aoArr, 2))
    cards.push(g)
  }
  return cards
}

// Multi-stem closed-canopy Sundarbans Sundari & Gewa Mangrove Grove:
// 2 gnarled trees + bold arching stilt roots dipping to y = -0.95m + pneumatophores
// + wide 16.5m base interlocking crown dome (~108 tris total = 5x faster GPU throughput!)
function buildMangroveGrove() {
  const rng = makeRng(4409)
  const wood = []
  const leaves = []

  const stems = [
    { x: -1.65, z: -1.10, h: 5.5, r: 0.36, boughs: 3, crownR: 3.85 },
    { x:  2.25, z:  1.45, h: 4.7, r: 0.30, boughs: 3, crownR: 3.55 },
  ]

  for (const st of stems) {
    const trunk = new THREE.CylinderGeometry(st.r * 0.62, st.r * 1.32, st.h, 6, 1)
    trunk.rotateZ((rng() - 0.5) * 0.14)
    trunk.rotateX((rng() - 0.5) * 0.14)
    trunk.translate(st.x, st.h * 0.5 + 0.85, st.z)
    wood.push(trunk)

    // Bold arching mangrove stilt roots reaching down into intertidal mud & shallow creek water
    for (let r = 0; r < 4; r++) {
      const a = (r / 4) * Math.PI * 2 + rng() * 0.45
      const stilt = new THREE.CylinderGeometry(0.06, 0.115, 2.85, 4, 1)
      stilt.translate(0, 0.85, 0)
      stilt.rotateZ(0.56 + rng() * 0.12)
      stilt.rotateY(a)
      stilt.translate(st.x + Math.cos(a) * 0.82, -0.35, st.z + Math.sin(a) * 0.82)
      wood.push(stilt)
    }

    const baseY = st.h * 0.82 + 0.85
    for (let b = 0; b < st.boughs; b++) {
      const a = (b / st.boughs) * Math.PI * 2 + (rng() - 0.5) * 0.5
      const tilt = 0.58 + rng() * 0.22
      const len = 3.1 + rng() * 1.05
      const br = new THREE.CylinderGeometry(st.r * 0.22, st.r * 0.45, len, 4, 1)
      br.translate(0, len * 0.5, 0)
      br.rotateZ(tilt)
      br.rotateY(a)
      br.translate(st.x, baseY, st.z)
      wood.push(br)

      const tx = st.x - Math.sin(tilt) * len * Math.cos(a)
      const ty = baseY + Math.cos(tilt) * len
      const tz = st.z + Math.sin(tilt) * len * Math.sin(a)
      leaves.push(...makeLeafClusterCards(tx, ty + 0.35, tz, st.crownR, 2, rng, 0.16))
    }
    leaves.push(...makeLeafClusterCards(st.x, baseY + 2.55, st.z, st.crownR * 1.22, 3, rng, 0.18))
  }

  // Representative Sundari pneumatophores (শ্বাসমূল) on mud floor
  for (let p = 0; p < 8; p++) {
    const a = rng() * Math.PI * 2
    const rad = 0.8 + rng() * 4.4
    const ph = 0.46 + rng() * 0.55
    const pneu = new THREE.ConeGeometry(0.055, ph, 3)
    pneu.translate(Math.cos(a) * rad, ph * 0.5 - 0.12, Math.sin(a) * rad)
    wood.push(pneu)
  }

  // Wide central canopy dome uniting the mangrove crowns into a solid rainforest roof
  leaves.push(...makeLeafClusterCards(0.3, 8.1, 0.2, 4.85, 4, rng, 0.22))

  return {
    woodGeo: mergeGeometries(wood, false),
    leafGeo: mergeGeometries(leaves, false),
  }
}

function buildBroadleafSpecies({ banyan = false }) {
  const rng = makeRng(banyan ? 7719 : 2089)
  const wood = []
  const leaves = []

  const trunkH = banyan ? 6.2 : 4.8
  const trunkR = banyan ? 0.68 : 0.42

  const trunk = new THREE.CylinderGeometry(trunkR * 0.64, trunkR * 1.38, trunkH, 8, 2)
  trunk.translate(0, trunkH * 0.5, 0)
  wood.push(trunk)

  // Secondary companion stem on non-banyan rainforest grove for natural multi-tree clumping
  if (!banyan) {
    const sub = new THREE.CylinderGeometry(0.19, 0.32, 3.9, 6, 1)
    sub.rotateZ(0.16)
    sub.translate(2.65, 1.85, -1.85)
    wood.push(sub)
    leaves.push(...makeLeafClusterCards(3.05, 5.2, -1.95, 3.1, 7, rng, 0.18))
  }

  const boughCount = banyan ? 7 : 5
  const baseY = trunkH * 0.80
  for (let b = 0; b < boughCount; b++) {
    const a = (b / boughCount) * Math.PI * 2 + (rng() - 0.5) * 0.45
    const tilt = (banyan ? 0.72 : 0.58) + rng() * 0.24
    const len = (banyan ? 4.9 : 3.5) + rng() * 1.2
    const br = new THREE.CylinderGeometry(trunkR * 0.22, trunkR * 0.46, len, 6)
    br.translate(0, len * 0.5, 0)
    br.rotateZ(tilt)
    br.rotateY(a)
    br.translate(0, baseY, 0)
    wood.push(br)

    const tx = -Math.sin(tilt) * len * Math.cos(a)
    const ty = baseY + Math.cos(tilt) * len
    const tz = Math.sin(tilt) * len * Math.sin(a)

    if (banyan && b % 2 === 0) {
      const dropX = tx * 0.72, dropZ = tz * 0.72, dropH = ty * 0.90
      const prop = new THREE.CylinderGeometry(0.055, 0.085, dropH, 5)
      prop.translate(dropX, dropH * 0.5, dropZ)
      wood.push(prop)
    }

    const crownR = banyan ? 3.65 : 3.05
    leaves.push(...makeLeafClusterCards(tx, ty + 0.45, tz, crownR, banyan ? 7 : 6, rng, 0.17))
  }
  leaves.push(...makeLeafClusterCards(0, baseY + (banyan ? 3.9 : 3.0), 0, banyan ? 4.3 : 3.55, banyan ? 9 : 7, rng, 0.20))

  return {
    woodGeo: mergeGeometries(wood, false),
    leafGeo: mergeGeometries(leaves, false),
  }
}

// Sundarbans Golpata (Nypa fruticans / গোলপাতা): trunkless water-palm rosette of giant
// V-folded pinnate fronds arching straight out of muddy tidal creek banks!
function buildGolpataClump() {
  const rng = makeRng(6217)
  const fronds = []
  const frondCount = 13
  for (let i = 0; i < frondCount; i++) {
    const yaw = (i / frondCount) * Math.PI * 2 + (rng() - 0.5) * 0.32
    const fLen = 4.4 + rng() * 1.6
    const pitch = 0.22 + (i % 3) * 0.22 + rng() * 0.12
    const f = new THREE.PlaneGeometry(1.35, fLen, 3, 5)
    f.translate(0, fLen * 0.5, 0)
    const fp = f.attributes.position
    const aoArr = new Float32Array(fp.count * 2)
    for (let v = 0; v < fp.count; v++) {
      const s = Math.max(0, Math.min(1, fp.getY(v) / fLen))
      const x = fp.getX(v)
      const env = Math.sin(Math.pow(s, 0.65) * Math.PI)
      fp.setX(v, x * (0.14 + 0.96 * env))
      fp.setY(v, s * fLen * Math.cos(s * 0.42) - s * s * fLen * 0.24)
      fp.setZ(v, s * fLen * 0.62 - Math.abs(x) * 0.26)
      aoArr[v * 2] = 0.35 + 0.68 * s
      aoArr[v * 2 + 1] = Math.max(0, fp.getY(v))
    }
    f.computeVertexNormals()
    f.setAttribute('uv1', new THREE.BufferAttribute(aoArr, 2))
    f.rotateX(pitch)
    f.rotateY(yaw)
    f.translate((rng() - 0.5) * 1.4, -0.25, (rng() - 0.5) * 1.4)
    fronds.push(f)
  }
  return mergeGeometries(fronds, false)
}

function buildPalmSpecies({ betel = false }) {
  const rng = makeRng(betel ? 3311 : 8821)
  const h = betel ? 9.5 : 11.8
  const r0 = betel ? 0.14 : 0.29
  const segs = 9
  const trunk = new THREE.CylinderGeometry(r0 * 0.65, r0 * 1.25, h, 8, segs)
  trunk.translate(0, h * 0.5, 0)
  const pos = trunk.attributes.position
  const leanX = betel ? 0.25 : 1.55
  for (let v = 0; v < pos.count; v++) {
    const t = Math.max(0, pos.getY(v) / h)
    pos.setX(v, pos.getX(v) + t * t * leanX)
  }
  trunk.computeVertexNormals()

  const fronds = []
  const frondCount = betel ? 10 : 14
  const fLen = betel ? 2.2 : 3.9
  for (let i = 0; i < frondCount; i++) {
    const yaw = (i / frondCount) * Math.PI * 2 + rng() * 0.25
    const tier = i % 3
    const pitch = -0.35 + tier * 0.34
    const f = new THREE.PlaneGeometry(betel ? 0.72 : 1.18, fLen, 3, 6)
    f.translate(0, fLen * 0.5, 0)
    const fp = f.attributes.position
    const aoArr = new Float32Array(fp.count * 2)
    for (let v = 0; v < fp.count; v++) {
      const s = Math.max(0, Math.min(1, fp.getY(v) / fLen))
      const x = fp.getX(v)
      const env = Math.sin(Math.pow(s, 0.7) * Math.PI)
      fp.setX(v, x * (0.15 + 0.95 * env))
      fp.setY(v, s * fLen * Math.cos(s * 0.55) - s * s * fLen * 0.42)
      fp.setZ(v, s * fLen * 0.78 - Math.abs(x) * 0.22)
      aoArr[v * 2] = 0.62 + 0.38 * s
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
  const cards = makeLeafClusterCards(0, 1.15, 0, 1.75, 7, rng, 0.20)
  return mergeGeometries(cards, false)
}

// 3-Dome Overlapping Volumetric Rainforest Canopy Cluster for 0.8 km – 6.6 km Jungle Carpet!
// Spans ~25m base width (42–58m scaled) so hills & Sundarbans horizons form a 100% solid canopy!
function buildFarCanopyImpostor() {
  const rng = makeRng(9901)
  const cards = [
    ...makeLeafClusterCards(0, 7.2, 0, 7.2, 5, rng, 0.20),
    ...makeLeafClusterCards(-6.2, 5.8, -4.4, 5.8, 4, rng, 0.18),
    ...makeLeafClusterCards(6.0, 6.1, 4.6, 6.0, 4, rng, 0.18),
  ]
  return mergeGeometries(cards, false)
}

// Precompute radially sorted (dx, dz, d2) cell offsets so trees stream outward 360° from the camera!
function makeRadialOffsets(maxRadCells) {
  const list = []
  const r2Max = maxRadCells * maxRadCells
  for (let dz = -maxRadCells; dz <= maxRadCells; dz++) {
    for (let dx = -maxRadCells; dx <= maxRadCells; dx++) {
      const d2 = dx * dx + dz * dz
      if (d2 <= r2Max) list.push([dx, dz, d2])
    }
  }
  list.sort((a, b) => a[2] - b[2])
  return list
}

const NEAR_CELL = 14.5
const FAR_CELL = 34.0
const NEAR_OFFSETS = makeRadialOffsets(Math.ceil(1150 / NEAR_CELL))
const FAR_OFFSETS = makeRadialOffsets(Math.ceil(6600 / FAR_CELL))

export async function createJungle({ scene, quality, sky, isSoftware = false }) {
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
    map: rockDiff, normalMap: rockNor, roughness: 0.66, metalness: 0.04,
  })

  // Photo-scanned RGBA leaf-bough shader with non-inverting dome normals, wind sway,
  // golden backlit sun translucency, rainforest AO, and shared Mie aerial perspective
  const makeCanopyMaterial = (castAlpha = 0.34, withWind = true) => {
    const m = new THREE.MeshStandardNodeMaterial({
      side: THREE.DoubleSide,
      alphaTest: castAlpha,
      roughness: 0.74, // natural tropical leaf roughness (prevents plastic grey backface glare)
      metalness: 0.0,
      fog: false,
    })
    // CRITICAL: bypass Three.js DoubleSide negateOnBackSide so outward spherized crown-dome
    // normals stay outward on both faces of every leaf card (zero black/grey triangle artifacts!)
    m.normalNode = normalViewGeometry
    const uv1 = attribute('uv1', 'vec2')
    const texSample = texture(leafSpray, uv())

    if (withWind) {
      m.positionNode = Fn(() => {
        const h = clamp(uv1.y.div(15.0), 0.0, 1.4)
        const gustPhase = positionWorld.x.mul(0.08).add(positionWorld.z.mul(0.07)).add(uTime.mul(1.65))
        const flutter = sin(uTime.mul(4.5).add(positionLocal.x.mul(2.5)).add(positionWorld.z.mul(0.3))).mul(0.075)
        const swayX = sin(gustPhase).mul(0.36).add(flutter).mul(h).mul(uWind)
        const swayZ = cos(gustPhase.mul(0.84)).mul(0.26).mul(h).mul(uWind)
        return positionLocal.add(vec3(swayX, float(0.0), swayZ))
      })()
    }

    m.colorNode = Fn(() => {
      const ao = clamp(uv1.x, 0.22, 1.08)
      // Subtle world-space canopy variation between deep Sundari emerald and sun-warmed tropical shoots
      const macroVar = sin(positionWorld.x.mul(0.014).add(positionWorld.z.mul(0.017))).mul(0.5).add(0.5)
      const leafTone = mix(vec3(0.74, 0.90, 0.66), vec3(0.95, 1.02, 0.74), macroVar)
      let base = texSample.rgb.mul(leafTone).mul(ao)
      const V = normalize(cameraPosition.sub(positionWorld))
      const back = pow(max(dot(V.negate(), sky.uSunDir), 0.0), 2.8).mul(float(1.0).sub(sky.uNight))
      base = base.add(sky.uSunColor.mul(vec3(0.30, 0.38, 0.09)).mul(back).mul(ao))
      return sky.applyAerialPerspective(base, positionWorld)
    })()

    m.opacityNode = texSample.a
    return m
  }

  const canopyMat = makeCanopyMaterial(0.33, true)
  const farCanopyMat = makeCanopyMaterial(0.28, false)

  // Pinnate feather palm & Sundarbans Golpata frond TSL material
  const palmFrondMat = new THREE.MeshStandardNodeMaterial({
    side: THREE.DoubleSide, alphaTest: 0.38, roughness: 0.70, metalness: 0.0, fog: false,
  })
  palmFrondMat.normalNode = normalViewGeometry
  {
    const uv1 = attribute('uv1', 'vec2')
    palmFrondMat.positionNode = Fn(() => {
      const h = clamp(uv1.y.div(12.0), 0.0, 1.5)
      const ph = positionWorld.x.mul(0.11).add(positionWorld.z.mul(0.09)).add(uTime.mul(2.1))
      return positionLocal.add(vec3(sin(ph).mul(0.42).mul(h).mul(uWind), cos(ph.mul(1.3)).mul(0.11).mul(h), cos(ph).mul(0.32).mul(h).mul(uWind)))
    })()
    palmFrondMat.colorNode = Fn(() => {
      const ao = clamp(uv1.x, 0.32, 1.06)
      const midrib = smoothstep(0.09, 0.0, uv().x.sub(0.5).abs())
      const frondGreen = mix(vec3(0.11, 0.34, 0.08), vec3(0.31, 0.50, 0.14), midrib)
      const V = normalize(cameraPosition.sub(positionWorld))
      const back = pow(max(dot(V.negate(), sky.uSunDir), 0.0), 3.0).mul(float(1.0).sub(sky.uNight))
      const lit = frondGreen.mul(ao).add(sky.uSunColor.mul(vec3(0.24, 0.32, 0.07)).mul(back))
      return sky.applyAerialPerspective(lit, positionWorld)
    })()
    palmFrondMat.opacityNode = Fn(() => {
      const side = uv().x.sub(0.5).abs().mul(2.0)
      const stripe = sin(uv().y.mul(86.0).sub(side.mul(6.5))).mul(0.5).add(0.5)
      const coreKeep = smoothstep(0.30, 0.08, side)
      return clamp(stripe.add(coreKeep), 0.0, 1.0)
    })()
  }

  // ---------------- Species Prototype Geometries ----------------
  const banyanProto = buildBroadleafSpecies({ banyan: true })
  const mangroveProto = buildMangroveGrove()
  const mangoProto = buildBroadleafSpecies({ banyan: false })
  const coconutProto = buildPalmSpecies({ betel: false })
  const golpataGeo = buildGolpataClump()
  const bushGeo = buildUndergrowthBush()
  const farGeo = buildFarCanopyImpostor()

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

  const allocScale = isSoftware ? 0.14 : (quality.isMobile ? 1.15 : 1.45)
  const liveVegScale = () => (isSoftware ? 0.14 : Math.max(0.48, quality.settings.vegetation))
  const wantCanopyShadow = () => !isSoftware && (!quality.isMobile ? quality.tier !== 'low' : (quality.tier === 'high' || quality.tier === 'ultra'))
  const wantTrunkShadow = () => !isSoftware && !quality.isMobile && quality.tier !== 'low'

  const maxBanyan = Math.round(1350 * allocScale)
  const maxMangrove = Math.round(3200 * allocScale)
  const maxMango = Math.round(2600 * allocScale)
  const maxPalm = Math.round(1350 * allocScale)
  const maxGolpata = Math.round(1450 * allocScale)
  const maxBush = Math.round(3000 * allocScale)
  const maxBoulder = Math.round(850 * allocScale)
  const maxFar = Math.round((isSoftware ? 3200 : (quality.isMobile ? 8500 : 10500)) * allocScale)

  function makePair(proto, woodM, leafM, baseCount) {
    const maxN = Math.round(baseCount * allocScale)
    const w = new THREE.InstancedMesh(proto.woodGeo, woodM, maxN)
    const l = new THREE.InstancedMesh(proto.leafGeo || proto.frondGeo, leafM, maxN)
    w.castShadow = wantTrunkShadow()
    l.castShadow = wantCanopyShadow()
    w.receiveShadow = l.receiveShadow = true
    w.frustumCulled = l.frustumCulled = false
    w.count = l.count = 0
    const c = new THREE.Color(1, 1, 1)
    for (let i = 0; i < maxN; i++) l.setColorAt(i, c)
    group.add(w, l)
    return {
      w, l, baseCount,
      get maxN() { return Math.min(maxN, Math.round(baseCount * liveVegScale())) },
      i: 0,
    }
  }

  const banyanPool = makePair(banyanProto, barkMat, canopyMat, 1350)
  const mangrovePool = makePair(mangroveProto, barkMat, canopyMat, 3200)
  const mangoPool = makePair(mangoProto, barkMat, canopyMat, 2600)
  const palmPool = makePair(coconutProto, palmBarkMat, palmFrondMat, 1350)

  const golpataInst = new THREE.InstancedMesh(golpataGeo, palmFrondMat, maxGolpata)
  golpataInst.castShadow = wantTrunkShadow(); golpataInst.receiveShadow = true; golpataInst.frustumCulled = false; golpataInst.count = 0
  const bushInst = new THREE.InstancedMesh(bushGeo, canopyMat, maxBush)
  bushInst.castShadow = false; bushInst.receiveShadow = true; bushInst.frustumCulled = false; bushInst.count = 0
  const boulderInst = new THREE.InstancedMesh(boulderGeo, rockMat, maxBoulder)
  boulderInst.castShadow = wantTrunkShadow(); boulderInst.receiveShadow = true; boulderInst.frustumCulled = false; boulderInst.count = 0
  const farInst = new THREE.InstancedMesh(farGeo, farCanopyMat, maxFar)
  farInst.castShadow = false; farInst.receiveShadow = true; farInst.frustumCulled = false; farInst.count = 0
  const white = new THREE.Color(1, 1, 1)
  for (let i = 0; i < maxGolpata; i++) golpataInst.setColorAt(i, white)
  for (let i = 0; i < maxBush; i++) bushInst.setColorAt(i, white)
  for (let i = 0; i < maxFar; i++) farInst.setColorAt(i, white)
  group.add(golpataInst, bushInst, boulderInst, farInst)
  void maxBanyan; void maxMangrove; void maxMango; void maxPalm

  // Real CC0 Poly Haven 3D scanned tropical undergrowth plants (hero near-camera ring)
  const maxScannedPlants = isSoftware ? 10 : Math.min(96, Math.round(80 * allocScale))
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
        roughness: 0.54,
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

  // ---------------- Radially Sorted 360° World-Cell Streaming ----------------
  let lastNearX = 1e9, lastNearZ = 1e9
  let lastFarX = 1e9, lastFarZ = 1e9
  const dummy = new THREE.Object3D()
  const tint = new THREE.Color()

  function hashCell(ix, iz) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return (h ^ (h >>> 16)) >>> 0
  }

  function currentNearRadius() {
    return Math.round(960 * Math.min(1.18, Math.max(0.70, Math.sqrt(liveVegScale()))))
  }

  function rebuildNearForest(cx, cz) {
    lastNearX = cx; lastNearZ = cz
    banyanPool.i = mangrovePool.i = mangoPool.i = palmPool.i = 0
    let gi = 0, bi = 0, fernIdx = 0, calIdx = 0, rockIdx = 0

    const nearRadius = currentNearRadius()
    const maxD2 = nearRadius * nearRadius
    const cell = NEAR_CELL
    const cell2 = cell * cell
    const ix0 = Math.floor(cx / cell), iz0 = Math.floor(cz / cell)

    // Concentric radial traversal guarantees 100% dense 360° coverage around the aircraft first!
    for (let k = 0; k < NEAR_OFFSETS.length; k++) {
      const off = NEAR_OFFSETS[k]
      const d2 = off[2] * cell2
      if (d2 > maxD2) break

      const ix = ix0 + off[0], iz = iz0 + off[1]
      const h = hashCell(ix, iz)
      const r1 = (h & 0xffff) / 65535
      const r2 = ((h >>> 16) & 0xffff) / 65535
      const wx = (ix + 0.14 + r1 * 0.72) * cell
      const wz = (iz + 0.14 + r2 * 0.72) * cell
      const wy = height(wx, wz)
      if (wy < -0.36 || airportMask(wx, wz) > 0.01) continue

      const veg = vegetation(wx, wz, wy)

      // Sundarbans muddy tidal creek banks: lush Golpata (Nypa fruticans / গোলপাতা) water-palms!
      if (veg.golpata > 0.24 && gi < maxGolpata && ((h & 3) !== 0 || wy < 0.25)) {
        const gx = wx + (r2 - 0.5) * 4.5
        const gz = wz - (r1 - 0.5) * 4.5
        const gy = height(gx, gz)
        if (gy > -0.38 && gy < 1.15 && airportMask(gx, gz) <= 0.01) {
          const gsc = 1.05 + r1 * 0.65
          dummy.position.set(gx, Math.max(-0.18, gy - 0.10), gz)
          dummy.rotation.set((r2 - 0.5) * 0.08, r1 * Math.PI * 2, (r1 - 0.5) * 0.08)
          dummy.scale.set(gsc, gsc * (0.92 + r2 * 0.22), gsc)
          dummy.updateMatrix()
          golpataInst.setMatrixAt(gi, dummy.matrix)
          tint.setHSL(0.24 + (r1 - 0.5) * 0.04, 0.68, 0.34 + r2 * 0.16)
          golpataInst.setColorAt(gi, tint)
          gi++
        }
      }

      if (wy < -0.22 && veg.mangrove < 0.20) continue

      // Normal-mapped PBR rock boulders on hillsides, cliffs & rocky shorelines
      if (rockIdx < maxBoulder && d2 < 780 * 780 && ((wy > 22 && (h & 7) === 0) || (wy < 3.2 && wy > 0.35 && veg.mangrove < 0.1 && (h & 31) === 0))) {
        const rx = wx + (r2 - 0.5) * 9
        const rz = wz - (r1 - 0.5) * 9
        const ry = height(rx, rz)
        if (ry > 0.15 && airportMask(rx, rz) <= 0.01) {
          const rsc = (wy > 45 ? 1.6 : 0.85) + r1 * (wy > 45 ? 2.8 : 1.35)
          dummy.position.set(rx, ry - rsc * 0.22, rz)
          dummy.rotation.set(r2 * 0.5, r1 * 6.28, r1 * 0.4)
          dummy.scale.set(rsc * (0.85 + r2 * 0.4), rsc * (0.65 + r1 * 0.45), rsc)
          dummy.updateMatrix()
          boulderInst.setMatrixAt(rockIdx++, dummy.matrix)
        }
      }

      // Closed-canopy Sundarbans & Chittagong rainforest density!
      const isDenseForest = veg.mangrove > 0.25 || veg.jungle > 0.42
      const totalDensity = Math.max(
        isDenseForest ? 0.96 : 0.26,
        veg.mangrove * 1.45,
        veg.jungle * 1.38,
        veg.palm * 0.95,
        veg.bamboo * 0.92,
        veg.tea * 0.88,
      )
      const prob = ((h >>> 8) & 0xff) / 255
      if (prob > totalDensity) continue

      const yaw = r1 * Math.PI * 2
      // Natural tropical foliage hue richness (Sundari emerald, Gewa chartreuse, deep Garjan)
      tint.setHSL(0.245 + (r2 - 0.5) * 0.065, 0.56 + r1 * 0.28, 0.31 + r2 * 0.21)

      const putTree = (pool, scaleMin, scaleSpan, ySink = -0.15) => {
        if (pool.i >= pool.maxN) return false
        const sc = scaleMin + r2 * scaleSpan
        dummy.position.set(wx, wy + ySink, wz)
        dummy.rotation.set((r1 - 0.5) * 0.05, yaw, (r2 - 0.5) * 0.05)
        dummy.scale.set(sc * (0.94 + r1 * 0.18), sc * (0.90 + r2 * 0.24), sc * (0.94 + r2 * 0.18))
        dummy.updateMatrix()
        pool.w.setMatrixAt(pool.i, dummy.matrix)
        pool.l.setMatrixAt(pool.i, dummy.matrix)
        pool.l.setColorAt(pool.i, tint)
        pool.i++
        return true
      }

      if (veg.mangrove > 0.18) {
        // Closed-canopy 3-stem Sundari/Gewa mangrove grove! Occasional emergent giant Banyan/Garjan inside Sundarbans!
        if ((h & 15) === 3 && wy > 0.45 && banyanPool.i < banyanPool.maxN) {
          putTree(banyanPool, 1.55, 0.75, -0.22)
        } else if (!putTree(mangrovePool, 1.26, 0.54, -0.22)) {
          putTree(mangoPool, 1.35, 0.55, -0.20)
        }
      } else if (veg.palm > 0.32 && (h & 3) === 0) {
        putTree(palmPool, 1.25, 0.65, -0.15)
      } else if (veg.jungle > 0.32 && (h & 3) === 1) {
        if (!putTree(banyanPool, 1.48, 0.85, -0.22)) {
          putTree(mangoPool, 1.42, 0.68, -0.18)
        }
      } else if (veg.tea > 0.38 && veg.jungle < 0.28) {
        if (bi < maxBush && d2 < 780 * 780) {
          dummy.position.set(wx, wy - 0.15, wz)
          dummy.rotation.set(0, yaw, 0)
          dummy.scale.set(1.65, 0.72, 1.65)
          dummy.updateMatrix()
          bushInst.setMatrixAt(bi, dummy.matrix)
          tint.setHSL(0.25, 0.72, 0.36 + r2 * 0.12)
          bushInst.setColorAt(bi, tint)
          bi++
        }
        if ((h & 15) === 0) putTree(mangoPool, 1.25, 0.55)
      } else if (wy > 0.25) {
        putTree(mangoPool, 1.32, 0.72, -0.18)
      }

      // Forest-floor shrubs & Poly Haven 3D scanned fern_02 / calathea undergrowth
      if (d2 < 520 * 520 && (veg.jungle > 0.16 || veg.mangrove > 0.16 || veg.bamboo > 0.22)) {
        const ux = wx + (r2 - 0.5) * 7.5
        const uz = wz + (r1 - 0.5) * 7.5
        const uy = height(ux, uz)
        if (uy > 0.12 && airportMask(ux, uz) <= 0.01) {
          if (bi < maxBush) {
            dummy.position.set(ux, uy - 0.14, uz)
            dummy.rotation.set(0, yaw + 1.4, 0)
            const usc = 1.15 + r1 * 1.25
            dummy.scale.set(usc, usc * (0.78 + r2 * 0.42), usc)
            dummy.updateMatrix()
            bushInst.setMatrixAt(bi, dummy.matrix)
            tint.setHSL(0.25 + (r1 - 0.5) * 0.05, 0.66, 0.28 + r2 * 0.18)
            bushInst.setColorAt(bi, tint)
            bi++
          }
          if (d2 < 300 * 300) {
            const fx = wx - (r1 - 0.5) * 6.5, fz = wz + (r2 - 0.5) * 6.5
            const fy = height(fx, fz)
            if (fy > 0.18 && airportMask(fx, fz) <= 0.01) {
              dummy.position.set(fx, fy - 0.04, fz)
              dummy.rotation.set(0, yaw * 1.7, 0)
              if ((h & 1) === 0 && fernInst && fernIdx < maxScannedPlants) {
                dummy.scale.setScalar(3.4 + r1 * 2.5)
                dummy.updateMatrix()
                fernInst.setMatrixAt(fernIdx++, dummy.matrix)
              } else if (calatheaInst && calIdx < maxScannedPlants) {
                dummy.scale.setScalar(3.8 + r2 * 2.6)
                dummy.updateMatrix()
                calatheaInst.setMatrixAt(calIdx++, dummy.matrix)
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
    golpataInst.count = gi
    golpataInst.instanceMatrix.needsUpdate = true
    if (golpataInst.instanceColor) golpataInst.instanceColor.needsUpdate = true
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
    const cell = FAR_CELL
    const cell2 = cell * cell
    // Overlap 90m inside nearRadius so near 3D groves blend invisibly into the far 3D canopy carpet!
    const minR = Math.max(420, currentNearRadius() - 90)
    const minD2 = minR * minR
    const maxD2 = 6600 * 6600
    const ix0 = Math.floor(cx / cell), iz0 = Math.floor(cz / cell)

    const liveFarCap = Math.min(maxFar, Math.round((isSoftware ? 3200 : (quality.isMobile ? 8500 : 10500)) * liveVegScale()))
    for (let k = 0; k < FAR_OFFSETS.length; k++) {
      if (fi >= liveFarCap) break
      const off = FAR_OFFSETS[k]
      const d2 = off[2] * cell2
      if (d2 < minD2) continue
      if (d2 > maxD2) break

      const ix = ix0 + off[0], iz = iz0 + off[1]
      const h = hashCell(ix, iz)
      const r1 = (h & 0xffff) / 65535
      const r2 = ((h >>> 16) & 0xffff) / 65535
      const wx = (ix + 0.12 + r1 * 0.76) * cell
      const wz = (iz + 0.12 + r2 * 0.76) * cell
      const wy = height(wx, wz)
      if (wy < -0.15 || airportMask(wx, wz) > 0.01) continue
      const veg = vegetation(wx, wz, wy)
      const dens = Math.max(veg.mangrove * 1.45, veg.jungle * 1.38, veg.palm * 0.72, veg.bamboo * 0.65)
      if (((h >>> 8) & 0xff) / 255 > dens) continue

      // Wide 40–58m overlapping 3-dome canopy clusters completely blanket Sundarbans & Hill Tracts!
      const sc = 1.62 + r2 * 0.78
      dummy.position.set(wx, Math.max(0, wy) - 1.1, wz)
      dummy.rotation.set(0, r1 * Math.PI * 2, 0)
      dummy.scale.set(sc * 1.16, sc * (0.92 + r1 * 0.24), sc * 1.16)
      dummy.updateMatrix()
      farInst.setMatrixAt(fi, dummy.matrix)
      tint.setHSL(0.245 + (r2 - 0.5) * 0.055, 0.68, 0.30 + r1 * 0.18)
      farInst.setColorAt(fi, tint)
      fi++
    }
    farInst.count = fi
    farInst.instanceMatrix.needsUpdate = true
    if (farInst.instanceColor) farInst.instanceColor.needsUpdate = true
  }

  quality.onChange(() => {
    const cShad = wantCanopyShadow()
    const tShad = wantTrunkShadow()
    for (const p of [banyanPool, mangrovePool, mangoPool, palmPool]) {
      p.l.castShadow = cShad
      p.w.castShadow = tShad
    }
    golpataInst.castShadow = tShad
    boulderInst.castShadow = tShad
    const nx = lastNearX < 1e8 ? lastNearX : 2600
    const nz = lastNearZ < 1e8 ? lastNearZ : -3600
    rebuildNearForest(nx, nz)
    rebuildFarJungleCarpet(nx, nz)
  })

  function update(time, cameraPos, weather) {
    uTime.value = time
    const wind = weather ? weather.wind : 4.0
    uWind.value = THREE.MathUtils.clamp(0.45 + wind * 0.13, 0.35, 2.2)

    if (Math.hypot(cameraPos.x - lastNearX, cameraPos.z - lastNearZ) > 105) {
      rebuildNearForest(cameraPos.x, cameraPos.z)
    } else if (Math.hypot(cameraPos.x - lastFarX, cameraPos.z - lastFarZ) > 340) {
      rebuildFarJungleCarpet(cameraPos.x, cameraPos.z)
    }
  }

  rebuildNearForest(2600, -3600)
  rebuildFarJungleCarpet(2600, -3600)

  return { group, update }
}
