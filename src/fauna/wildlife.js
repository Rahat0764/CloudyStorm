// Living Sky Bird Flocks (3D Boids) & Bengal Terrestrial/River Wildlife:
// - Real CC0 animated glTF birds: Stork.glb (Bangladeshi Bok), Parrot.glb (Tia pakhi),
//   Flamingo.glb (Haor & coastal migratory flocks) with GPU morph-frame wing flapping!
// - Real CC0 animated glTF Horse.glb in delta pastures
// - Royal Bengal Tigers (striped TSL coat, prowling Sundarbans & forest clearings),
//   Chital Spotted Deer (Chitra Horin herds), Saltwater Crocodiles (Kumir on muddy banks),
//   and grazing Bengal village cattle!
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  Fn, uniform, attribute, positionLocal, positionWorld, vec3, float, mix, sin, cos,
  smoothstep, clamp, fract, step,
} from 'three/tsl'
import { height, vegetation, villageProximity } from '../world/map.js'
import { assetUrl, loadCachedGLTF } from '../core/textures.js'

function tagColor(geo, r, g, b, legFlag = 0) {
  const n = geo.attributes.position.count
  const col = new Float32Array(n * 3)
  const part = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b
    part[i] = legFlag
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.setAttribute('legTag', new THREE.BufferAttribute(part, 1))
  return geo
}

function buildTigerGeometry() {
  const parts = []
  const body = tagColor(new THREE.BoxGeometry(0.58, 0.62, 1.55, 2, 2, 4), 0.86, 0.48, 0.14, 0)
  body.translate(0, 0.78, 0)
  parts.push(body)
  const chest = tagColor(new THREE.SphereGeometry(0.36, 10, 8), 0.90, 0.54, 0.18, 0)
  chest.scale(0.95, 1.0, 1.2)
  chest.translate(0, 0.82, -0.68)
  parts.push(chest)
  const head = tagColor(new THREE.SphereGeometry(0.28, 10, 8), 0.88, 0.50, 0.15, 0)
  head.scale(1.0, 0.92, 1.15)
  head.translate(0, 1.02, -1.04)
  parts.push(head)
  const muzzle = tagColor(new THREE.BoxGeometry(0.26, 0.2, 0.26), 0.95, 0.88, 0.78, 0)
  muzzle.translate(0, 0.95, -1.25)
  parts.push(muzzle)
  const tail = tagColor(new THREE.CylinderGeometry(0.045, 0.065, 1.05, 6), 0.82, 0.44, 0.12, 0)
  tail.rotateX(1.05)
  tail.translate(0, 0.72, 1.15)
  parts.push(tail)
  const legs = [[-0.21, -0.58, 1], [0.21, -0.58, -1], [-0.21, 0.58, -1], [0.21, 0.58, 1]]
  for (const [lx, lz, sign] of legs) {
    const leg = tagColor(new THREE.CylinderGeometry(0.085, 0.065, 0.72, 6), 0.86, 0.50, 0.16, sign)
    leg.translate(lx, 0.36, lz)
    parts.push(leg)
  }
  return mergeGeometries(parts, false)
}

function buildSpottedDeerGeometry() {
  const parts = []
  const body = tagColor(new THREE.SphereGeometry(0.42, 10, 8), 0.74, 0.44, 0.20, 0)
  body.scale(0.68, 0.76, 1.65)
  body.translate(0, 0.86, 0)
  parts.push(body)
  const neck = tagColor(new THREE.CylinderGeometry(0.11, 0.16, 0.55, 7), 0.74, 0.44, 0.20, 0)
  neck.rotateX(0.35)
  neck.translate(0, 1.18, -0.52)
  parts.push(neck)
  const head = tagColor(new THREE.ConeGeometry(0.15, 0.42, 7), 0.72, 0.42, 0.19, 0)
  head.rotateX(-Math.PI / 2)
  head.translate(0, 1.42, -0.74)
  parts.push(head)
  // Branched Chital antlers
  for (const s of [-1, 1]) {
    const ant = tagColor(new THREE.CylinderGeometry(0.018, 0.028, 0.48, 5), 0.86, 0.80, 0.68, 0)
    ant.rotateZ(s * -0.38)
    ant.rotateX(-0.25)
    ant.translate(s * 0.12, 1.68, -0.62)
    parts.push(ant)
  }
  const legs = [[-0.16, -0.45, 1], [0.16, -0.45, -1], [-0.16, 0.45, -1], [0.16, 0.45, 1]]
  for (const [lx, lz, sign] of legs) {
    const leg = tagColor(new THREE.CylinderGeometry(0.055, 0.038, 0.82, 5), 0.78, 0.52, 0.28, sign)
    leg.translate(lx, 0.41, lz)
    parts.push(leg)
  }
  return mergeGeometries(parts, false)
}

function buildCrocodileGeometry() {
  const parts = []
  const torso = tagColor(new THREE.SphereGeometry(0.45, 10, 8), 0.24, 0.29, 0.18, 0)
  torso.scale(0.95, 0.38, 2.3)
  torso.translate(0, 0.22, 0)
  parts.push(torso)
  const snout = tagColor(new THREE.ConeGeometry(0.24, 1.15, 7), 0.22, 0.27, 0.16, 0)
  snout.scale(1.1, 0.45, 1)
  snout.rotateX(-Math.PI / 2)
  snout.translate(0, 0.20, -1.42)
  parts.push(snout)
  const tail = tagColor(new THREE.ConeGeometry(0.28, 1.75, 7), 0.21, 0.26, 0.15, 0)
  tail.scale(0.75, 0.5, 1)
  tail.rotateX(Math.PI / 2)
  tail.translate(0, 0.20, 1.75)
  parts.push(tail)
  for (const [lx, lz] of [[-0.44, -0.55], [0.44, -0.55], [-0.44, 0.55], [0.44, 0.55]]) {
    const leg = tagColor(new THREE.BoxGeometry(0.24, 0.18, 0.22), 0.23, 0.27, 0.17, 0)
    leg.translate(lx, 0.11, lz)
    parts.push(leg)
  }
  return mergeGeometries(parts, false)
}

function buildCattleGeometry() {
  const parts = []
  const body = tagColor(new THREE.BoxGeometry(0.68, 0.72, 1.55), 0.62, 0.46, 0.34, 0)
  body.translate(0, 0.92, 0)
  parts.push(body)
  const hump = tagColor(new THREE.SphereGeometry(0.24, 8, 6), 0.58, 0.42, 0.30, 0)
  hump.translate(0, 1.32, -0.45)
  parts.push(hump)
  const head = tagColor(new THREE.BoxGeometry(0.34, 0.38, 0.48), 0.58, 0.43, 0.32, 0)
  head.translate(0, 1.06, -0.98)
  parts.push(head)
  for (const [lx, lz, sign] of [[-0.22, -0.55, 1], [0.22, -0.55, -1], [-0.22, 0.55, -1], [0.22, 0.55, 1]]) {
    const leg = tagColor(new THREE.CylinderGeometry(0.075, 0.058, 0.72, 6), 0.52, 0.38, 0.28, sign)
    leg.translate(lx, 0.36, lz)
    parts.push(leg)
  }
  return mergeGeometries(parts, false)
}

export async function createWildlife({ scene, quality }) {
  const group = new THREE.Group()
  group.name = 'wildlife'
  scene.add(group)

  const uTime = uniform(0)
  const scale = quality.settings.fauna
  const loader = new GLTFLoader()

  // Helper: convert a morph-animated Three.js glTF asset into a 1-draw-call GPU-animated InstancedMesh!
  async function loadMorphInstanced(file, count, flapRate, targetScale) {
    try {
      const gltf = await loadCachedGLTF(loader, assetUrl(`models/${file}`))
      let mesh = null
      gltf.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o })
      if (!mesh) return null
      const src = mesh.geometry
      const geo = new THREE.BufferGeometry()
      const basePos = src.attributes.position
      const morphs = src.morphAttributes?.position || []
      const frameA = morphs[0] || basePos
      const frameB = morphs[Math.floor(morphs.length / 2)] || basePos

      // Normalize bounding scale
      src.computeBoundingBox()
      const sz = new THREE.Vector3()
      src.boundingBox.getSize(sz)
      const k = targetScale / Math.max(0.01, Math.max(sz.x, sz.y, sz.z))

      const copyScaled = (attr) => {
        const arr = new Float32Array(attr.count * 3)
        for (let i = 0; i < attr.count; i++) {
          arr[i * 3] = attr.getX(i) * k
          arr[i * 3 + 1] = attr.getY(i) * k
          arr[i * 3 + 2] = attr.getZ(i) * k
        }
        return new THREE.BufferAttribute(arr, 3)
      }
      geo.setAttribute('position', copyScaled(basePos))
      geo.setAttribute('posA', copyScaled(frameA))
      geo.setAttribute('posB', copyScaled(frameB))
      if (src.attributes.color) geo.setAttribute('color', src.attributes.color.clone())
      if (src.index) geo.setIndex(src.index.clone())
      geo.computeVertexNormals()

      const phases = new Float32Array(count)
      for (let i = 0; i < count; i++) phases[i] = Math.random() * Math.PI * 2
      geo.setAttribute('animPhase', new THREE.InstancedBufferAttribute(phases, 1))

      const mat = new THREE.MeshStandardNodeMaterial({
        vertexColors: !!src.attributes.color,
        roughness: 0.65,
        metalness: 0.0,
        side: THREE.DoubleSide,
      })
      const pA = attribute('posA', 'vec3')
      const pB = attribute('posB', 'vec3')
      const ph = attribute('animPhase', 'float')
      mat.positionNode = Fn(() => {
        const w = sin(uTime.mul(flapRate).add(ph)).mul(0.5).add(0.5)
        return mix(pA, pB, w)
      })()

      const inst = new THREE.InstancedMesh(geo, mat, count)
      inst.castShadow = true
      inst.frustumCulled = false
      group.add(inst)
      return inst
    } catch {
      return null
    }
  }

  // ---------------- 1. Sky Bird Flocks (3D Boids) ----------------
  const storkCount = Math.max(24, Math.round(85 * scale))     // Bangladeshi white Bok / Stork
  const flamingoCount = Math.max(20, Math.round(65 * scale))  // Haor & coastal wetland flocks
  const parrotCount = Math.max(24, Math.round(80 * scale))    // Green Tia pakhi over jungles & villages

  const [storkInst, flamingoInst, parrotInst, horseInst] = await Promise.all([
    loadMorphInstanced('Stork.glb', storkCount, 6.8, 1.85),
    loadMorphInstanced('Flamingo.glb', flamingoCount, 7.4, 1.75),
    loadMorphInstanced('Parrot.glb', parrotCount, 12.5, 0.95),
    loadMorphInstanced('Horse.glb', Math.max(12, Math.round(32 * scale)), 6.2, 2.25),
  ])

  async function loadStaticGlbInstanced(file, count, targetScale) {
    try {
      const gltf = await loadCachedGLTF(loader, assetUrl(`models/${file}`))
      let found = null
      gltf.scene.updateMatrixWorld(true)
      gltf.scene.traverse((o) => { if (o.isMesh && !found) found = o })
      if (!found) return null
      const geo = found.geometry.clone()
      geo.applyMatrix4(found.matrixWorld)
      geo.computeBoundingBox()
      const sz = new THREE.Vector3()
      geo.boundingBox.getSize(sz)
      const k = targetScale / Math.max(0.01, Math.max(sz.x, sz.y, sz.z))
      geo.scale(k, k, k)
      geo.computeBoundingBox()
      geo.translate(0, -geo.boundingBox.min.y, 0)
      const mat = new THREE.MeshStandardMaterial({
        map: found.material?.map || null,
        vertexColors: !!geo.attributes.color,
        roughness: 0.68,
      })
      const inst = new THREE.InstancedMesh(geo, mat, count)
      inst.castShadow = true
      inst.frustumCulled = false
      inst.count = 0
      group.add(inst)
      return inst
    } catch { return null }
  }
  const [duckInst, foxInst] = await Promise.all([
    loadStaticGlbInstanced('Duck.glb', Math.max(24, Math.round(70 * scale)), 0.62),
    loadStaticGlbInstanced('Fox.glb', Math.max(12, Math.round(28 * scale)), 1.15),
  ])

  // Boids simulation state across 15 sky flocks (soaring thermals, river V-formations & canopy flights)
  function createBoidsFlocks(totalBirds, flockCount, minAlt, maxAlt, speedBase) {
    const flocks = Array.from({ length: flockCount }, (_, f) => ({
      cx: (Math.random() - 0.5) * 2200,
      cz: (Math.random() - 0.5) * 2200,
      alt: minAlt + Math.random() * (maxAlt - minAlt),
      heading: Math.random() * Math.PI * 2,
      turnRate: (Math.random() - 0.5) * 0.22,
      speed: speedBase * (0.85 + Math.random() * 0.35),
    }))
    const birds = Array.from({ length: totalBirds }, (_, i) => {
      const rank = Math.floor(i / flockCount)
      const wingSide = i % 2 === 0 ? 1 : -1
      // V-formation / echelon offset behind flock leader + organic wander
      return {
        flock: i % flockCount,
        back: rank * 2.9 + Math.random() * 1.6,
        lat: wingSide * rank * 2.3 + (Math.random() - 0.5) * 2.2,
        vert: (Math.random() - 0.5) * 3.5,
        phase: Math.random() * Math.PI * 2,
        sc: 0.85 + Math.random() * 0.35,
      }
    })
    return { flocks, birds }
  }

  const storkBoids = createBoidsFlocks(storkCount, 6, 38, 185, 16.5)
  const flamingoBoids = createBoidsFlocks(flamingoCount, 5, 45, 220, 17.5)
  const parrotBoids = createBoidsFlocks(parrotCount, 6, 22, 95, 14.5)

  // ---------------- 2. Ground & River Wildlife (Tigers, Spotted Deer, Crocodiles, Cattle) ----------------
  function makeStrideMaterial(stripeMode = 'none') {
    const m = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.78 })
    const legTag = attribute('legTag', 'float')
    const ph = attribute('animPhase', 'float')
    const moving = attribute('moveAmp', 'float')
    m.positionNode = Fn(() => {
      const p = positionLocal
      const swing = sin(uTime.mul(5.2).add(ph)).mul(0.18).mul(legTag).mul(moving)
      return vec3(p.x, p.y, p.z.add(swing))
    })()
    if (stripeMode === 'tiger') {
      // Procedural black Bengal Tiger stripes & white underbelly over vertex orange-gold!
      const vCol = attribute('color', 'vec3')
      m.colorNode = Fn(() => {
        const p = positionLocal
        const stripe = smoothstep(0.55, 0.82, sin(p.z.mul(22.0).add(sin(p.y.mul(9.0)).mul(1.8))))
        const belly = smoothstep(0.62, 0.38, p.y)
        let col = mix(vCol, vec3(0.06, 0.05, 0.04), stripe.mul(0.88))
        col = mix(col, vec3(0.95, 0.92, 0.86), belly.mul(0.65))
        return col
      })()
    } else if (stripeMode === 'deer') {
      // White Chital spots across the deer's rufous back!
      const vCol = attribute('color', 'vec3')
      m.colorNode = Fn(() => {
        const p = positionLocal
        const gx = fract(p.z.mul(6.5)).sub(0.5)
        const gy = fract(p.y.mul(7.5)).sub(0.5)
        const spot = smoothstep(0.22, 0.08, gx.mul(gx).add(gy.mul(gy)).sqrt()).mul(step(0.62, p.y)).mul(step(p.y, 1.12))
        return mix(vCol, vec3(0.96, 0.93, 0.86), spot)
      })()
    }
    return m
  }

  function createWildlifePool(geo, mat, maxN) {
    const phases = new Float32Array(maxN)
    const moves = new Float32Array(maxN)
    for (let i = 0; i < maxN; i++) { phases[i] = Math.random() * 6.28; moves[i] = i % 3 === 0 ? 0 : 1 }
    geo.setAttribute('animPhase', new THREE.InstancedBufferAttribute(phases, 1))
    geo.setAttribute('moveAmp', new THREE.InstancedBufferAttribute(moves, 1))
    const inst = new THREE.InstancedMesh(geo, mat, maxN)
    inst.castShadow = true
    inst.receiveShadow = true
    inst.frustumCulled = false
    inst.count = 0
    group.add(inst)
    return { inst, maxN, agents: [] }
  }

  const tigerPool = createWildlifePool(buildTigerGeometry(), makeStrideMaterial('tiger'), Math.max(12, Math.round(28 * scale)))
  const deerPool = createWildlifePool(buildSpottedDeerGeometry(), makeStrideMaterial('deer'), Math.max(30, Math.round(95 * scale)))
  const crocPool = createWildlifePool(buildCrocodileGeometry(), makeStrideMaterial('none'), Math.max(18, Math.round(48 * scale)))
  const cattlePool = createWildlifePool(buildCattleGeometry(), makeStrideMaterial('none'), Math.max(28, Math.round(85 * scale)))
  let horseAgents = [], duckAgents = [], foxAgents = []

  // Spawn deterministic ground animals in a 1,100 m window around the camera
  let lastGroundX = 1e9, lastGroundZ = 1e9
  const dummy = new THREE.Object3D()
  const lookAtVec = new THREE.Vector3()

  function respawnGroundWildlife(cx, cz) {
    lastGroundX = cx; lastGroundZ = cz
    tigerPool.agents = []; deerPool.agents = []; crocPool.agents = []; cattlePool.agents = []
    horseAgents = []; duckAgents = []; foxAgents = []
    const stepCell = 75
    const rad = 1050
    const ix0 = Math.floor(cx / stepCell), iz0 = Math.floor(cz / stepCell)
    const n = Math.floor(rad / stepCell)

    for (let dz = -n; dz <= n; dz++) {
      for (let dx = -n; dx <= n; dx++) {
        const ix = ix0 + dx, iz = iz0 + dz
        let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263)
        h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
        const r1 = (h & 0xffff) / 65535
        const r2 = ((h >>> 16) & 0xffff) / 65535
        const wx = (ix + r1) * stepCell
        const wz = (iz + r2) * stepCell
        const wy = height(wx, wz)
        if (wy < -6.0 || wy > 450) continue

        // Shallow ponds, haors & river margins: swimming Duck (হাঁস) flocks!
        if (wy < -0.15 && wy > -5.5 && duckInst && duckAgents.length + 4 <= duckInst.instanceMatrix.count && (h % 5) === 0) {
          for (let k = 0; k < 4 && duckAgents.length < duckInst.instanceMatrix.count; k++) {
            duckAgents.push({ x: wx + k * 1.9, z: wz + (k % 2) * 1.7, heading: r1 * 6.28, spd: 0.75, sc: 0.9 + r2 * 0.25, water: true })
          }
          continue
        }
        if (wy < -0.15) continue

        const veg = vegetation(wx, wz, wy)
        const vProx = villageProximity(wx, wz)

        // Muddy Sundarbans & river banks: Saltwater Crocodiles (Kumir)!
        if (wy >= -0.1 && wy < 1.55 && (veg.mangrove > 0.08 || veg.reeds > 0.25) && crocPool.agents.length < crocPool.maxN && (h & 3) === 0) {
          crocPool.agents.push({ x: wx, z: wz, heading: r1 * 6.28, spd: 0.25, sc: 1.05 + r2 * 0.55 })
        }
        // Royal Bengal Tigers: Sundarbans & deep jungle clearings!
        else if ((veg.mangrove > 0.2 || veg.jungle > 0.35) && wy > 0.7 && tigerPool.agents.length < tigerPool.maxN && (h % 9) === 0) {
          tigerPool.agents.push({ x: wx, z: wz, heading: r2 * 6.28, spd: (h % 3 === 0 ? 0 : 1.35), sc: 1.15 + r1 * 0.25 })
        }
        // Chital Spotted Deer herds (3-5 per clearing in Sundarbans & forest edges)
        else if ((veg.mangrove > 0.15 || veg.jungle > 0.2) && wy > 0.8 && deerPool.agents.length + 4 <= deerPool.maxN && (h % 5) === 0) {
          const herdN = 3 + (h % 3)
          for (let k = 0; k < herdN && deerPool.agents.length < deerPool.maxN; k++) {
            deerPool.agents.push({
              x: wx + Math.cos(k * 1.9) * (3 + k * 1.8),
              z: wz + Math.sin(k * 1.9) * (3 + k * 1.8),
              heading: r1 * 6.28 + k * 0.3,
              spd: k % 3 === 0 ? 0 : 1.65,
              sc: 0.92 + (k % 2) * 0.22,
            })
          }
        }
        // Bengal Golden Jackal / Fox along forest-village edge
        else if (foxInst && (vProx > 0.08 || veg.jungle > 0.15) && wy > 1.2 && foxAgents.length < foxInst.instanceMatrix.count && (h % 11) === 0) {
          foxAgents.push({ x: wx, z: wz, heading: r2 * 6.28, spd: 2.1, sc: 0.95 + r1 * 0.2 })
        }
        // Village pastures & paddy meadows: Cattle & Horses!
        else if (vProx > 0.12 && wy > 1.4 && (h % 4) === 0) {
          if ((h & 4) && horseInst && horseAgents.length < horseInst.instanceMatrix.count) {
            horseAgents.push({ x: wx, z: wz, heading: r1 * 6.28, spd: 2.6, sc: 0.95 + r2 * 0.2 })
          } else {
            for (let k = 0; k < 3 && cattlePool.agents.length < cattlePool.maxN; k++) {
              cattlePool.agents.push({
                x: wx + k * 3.8, z: wz + (k % 2) * 3.2,
                heading: r2 * 6.28 + k * 0.5, spd: k === 0 ? 0 : 0.65, sc: 0.95 + r1 * 0.22,
              })
            }
          }
        }
      }
    }
    tigerPool.inst.count = tigerPool.agents.length
    deerPool.inst.count = deerPool.agents.length
    crocPool.inst.count = crocPool.agents.length
    cattlePool.inst.count = cattlePool.agents.length
    if (horseInst) horseInst.count = horseAgents.length
    if (duckInst) duckInst.count = duckAgents.length
    if (foxInst) foxInst.count = foxAgents.length
  }

  function updateBoidsSpecies(boids, inst, dt, time, camPos) {
    if (!inst) return
    const span = 2600
    for (const f of boids.flocks) {
      f.heading += f.turnRate * dt + Math.sin(time * 0.3 + f.alt) * 0.08 * dt
      f.cx += Math.sin(f.heading) * f.speed * dt
      f.cz -= Math.cos(f.heading) * f.speed * dt
      // Keep flocks recycled gently within visible sky around camera
      const dx = f.cx - camPos.x, dz = f.cz - camPos.z
      if (dx > span) f.cx -= span * 2
      if (dx < -span) f.cx += span * 2
      if (dz > span) f.cz -= span * 2
      if (dz < -span) f.cz += span * 2
    }
    for (let i = 0; i < boids.birds.length; i++) {
      const b = boids.birds[i]
      const f = boids.flocks[b.flock]
      const sh = Math.sin(f.heading), ch = -Math.cos(f.heading)
      const rx = -ch, rz = sh
      const wander = Math.sin(time * 1.4 + b.phase) * 1.35
      const bx = f.cx - sh * b.back + rx * (b.lat + wander)
      const bz = f.cz - ch * b.back + rz * (b.lat + wander)
      const ground = Math.max(0, height(bx, bz))
      const by = ground + f.alt + b.vert + Math.sin(time * 1.9 + b.phase) * 1.4

      dummy.position.set(bx, by, bz)
      // glTF Three.js birds face +Z natively
      lookAtVec.set(bx + sh * 10, by + Math.cos(time * 1.9 + b.phase) * 0.4, bz + ch * 10)
      dummy.lookAt(lookAtVec)
      dummy.rotateZ(-f.turnRate * 1.1) // natural bank into turns!
      dummy.scale.setScalar(b.sc)
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
    }
    inst.instanceMatrix.needsUpdate = true
  }

  function updateGroundList(agents, inst, dt, time, facePlusZ = false) {
    if (!inst || !agents.length) return
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i]
      if (a.spd > 0) {
        a.heading += Math.sin(time * 0.35 + i * 1.7) * 0.25 * dt
        const nx = a.x + Math.sin(a.heading) * a.spd * dt
        const nz = a.z - Math.cos(a.heading) * a.spd * dt
        const ny = height(nx, nz)
        if (a.water ? ny < -0.15 : ny > 0.15) { a.x = nx; a.z = nz } else a.heading += Math.PI * 0.65
      }
      const gy = a.water ? 0.02 + Math.sin(time * 2.2 + i) * 0.04 : Math.max(-0.05, height(a.x, a.z))
      dummy.position.set(a.x, gy, a.z)
      dummy.rotation.set(0, (facePlusZ ? Math.PI : 0) - a.heading, 0)
      dummy.scale.setScalar(a.sc)
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
    }
    inst.instanceMatrix.needsUpdate = true
  }

  function update(dt, time, cameraPos) {
    uTime.value = time

    // Sky Boids flocks always active across the sky
    updateBoidsSpecies(storkBoids, storkInst, dt, time, cameraPos)
    updateBoidsSpecies(flamingoBoids, flamingoInst, dt, time, cameraPos)
    updateBoidsSpecies(parrotBoids, parrotInst, dt, time, cameraPos)

    if (Math.hypot(cameraPos.x - lastGroundX, cameraPos.z - lastGroundZ) > 220) {
      respawnGroundWildlife(cameraPos.x, cameraPos.z)
    }

    const showGround = cameraPos.y < 520
    tigerPool.inst.visible = deerPool.inst.visible = crocPool.inst.visible = cattlePool.inst.visible = showGround
    if (horseInst) horseInst.visible = showGround
    if (duckInst) duckInst.visible = showGround
    if (foxInst) foxInst.visible = showGround
    if (!showGround) return

    updateGroundList(tigerPool.agents, tigerPool.inst, dt, time, false)
    updateGroundList(deerPool.agents, deerPool.inst, dt, time, false)
    updateGroundList(crocPool.agents, crocPool.inst, dt, time, false)
    updateGroundList(cattlePool.agents, cattlePool.inst, dt, time, false)
    updateGroundList(horseAgents, horseInst, dt, time, true)
    updateGroundList(duckAgents, duckInst, dt, time, true)
    updateGroundList(foxAgents, foxInst, dt, time, true)
  }

  return { group, update }
}
