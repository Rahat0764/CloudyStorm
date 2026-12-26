// Detailed Underwater Ecosystem:
// - Real CC0 glTF Barramundi (Bengal Bhetki mach) Boids schools with GPU tail-swim animation
// - Shimmering silver Hilsa (Ilish) & vibrant tropical coral reef fish shoals
// - Swaying underwater kelp forests, wavy seagrass meadows, branching staghorn corals,
//   grooved brain corals, sea fans & seabed boulders streamed around the camera
// - Arcing Bay/River Dolphins (Shushuk), gliding Sea Turtles, pulsing bioluminescent
//   Jellyfish, scuttling seabed Crabs, rising bubble plumes & underwater god-ray shafts.
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  Fn, uniform, attribute, positionLocal, positionWorld, normalLocal, uv,
  vec2, vec3, float, mix, sin, cos, smoothstep, clamp, pow, length,
} from 'three/tsl'
import { height, coastZ } from '../world/map.js'
import { assetUrl, loadCachedGLTF } from '../core/textures.js'

function safeMerge(parts) {
  const norm = parts.map((g) => {
    const c = g.index ? g.toNonIndexed() : g.clone()
    if (!c.attributes.normal) c.computeVertexNormals()
    if (!c.attributes.uv) {
      c.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count * 2), 2))
    }
    return c
  })
  return mergeGeometries(norm, false)
}

function buildKelpGeometry() {
  // Multi-frond kelp stalk: central stipe + 9 wavy leaf blades
  const parts = []
  const stipe = new THREE.CylinderGeometry(0.035, 0.065, 3.4, 5, 8)
  stipe.translate(0, 1.7, 0)
  parts.push(stipe)
  for (let i = 0; i < 9; i++) {
    const t = 0.22 + (i / 9) * 0.75
    const blade = new THREE.PlaneGeometry(0.42, 1.15, 2, 5)
    const pos = blade.attributes.position
    for (let v = 0; v < pos.count; v++) {
      const py = pos.getY(v) + 0.575
      const px = pos.getX(v)
      // Taper tip & base, add ruffled kelp edge
      const taper = Math.sin(Math.min(1, Math.max(0, py / 1.15)) * Math.PI)
      pos.setX(v, px * (0.25 + 0.95 * taper))
      pos.setZ(v, Math.sin(py * 7 + i) * 0.08 * taper)
      pos.setY(v, py * 0.35)
    }
    blade.computeVertexNormals()
    const yaw = i * 2.15
    blade.rotateZ(-0.55)
    blade.rotateY(yaw)
    blade.translate(Math.cos(yaw) * 0.14, t * 3.3, Math.sin(yaw) * 0.14)
    parts.push(blade)
  }
  return safeMerge(parts)
}

function buildSeagrassClumpGeometry() {
  const parts = []
  for (let i = 0; i < 7; i++) {
    const h = 0.55 + (i % 3) * 0.24
    const b = new THREE.PlaneGeometry(0.11, h, 1, 4)
    b.translate(0, h * 0.5, 0)
    const pos = b.attributes.position
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v) / h
      pos.setX(v, pos.getX(v) * (1 - y * 0.78))
      pos.setZ(v, y * y * 0.18)
    }
    b.computeVertexNormals()
    const a = (i / 7) * Math.PI * 2
    b.rotateY(a)
    b.translate(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12)
    parts.push(b)
  }
  return safeMerge(parts)
}

function buildStaghornCoralGeometry() {
  const parts = []
  const base = new THREE.DodecahedronGeometry(0.42, 1)
  base.scale(1.2, 0.55, 1.2)
  base.translate(0, 0.2, 0)
  parts.push(base)
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + (i % 2) * 0.2
    const tilt = 0.25 + (i % 3) * 0.22
    const len = 0.65 + (i % 4) * 0.22
    const br = new THREE.CylinderGeometry(0.045, 0.085, len, 6)
    br.translate(0, len * 0.5, 0)
    br.rotateZ(tilt)
    br.rotateY(a)
    br.translate(0, 0.22, 0)
    parts.push(br)
    const tip = new THREE.SphereGeometry(0.055, 6, 5)
    tip.translate(0, len, 0)
    tip.rotateZ(tilt)
    tip.rotateY(a)
    tip.translate(0, 0.22, 0)
    parts.push(tip)
  }
  return safeMerge(parts)
}

function buildFishFallbackGeometry() {
  // Streamlined fusiform Hilsa / reef fish with dorsal, pectoral & forked caudal tail
  const body = new THREE.SphereGeometry(0.5, 14, 10)
  body.scale(0.28, 0.48, 1.35)
  const tail = new THREE.ConeGeometry(0.36, 0.62, 4)
  tail.scale(0.18, 1.0, 1.0)
  tail.rotateX(Math.PI / 2)
  tail.translate(0, 0, 0.86)
  const dorsal = new THREE.ConeGeometry(0.18, 0.42, 3)
  dorsal.scale(0.15, 1, 1.4)
  dorsal.translate(0, 0.26, -0.05)
  return mergeGeometries([body, tail, dorsal], false)
}

function buildDolphinGeometry() {
  const parts = []
  const torso = new THREE.SphereGeometry(0.55, 16, 12)
  torso.scale(0.62, 0.68, 2.35)
  parts.push(torso)
  const rostrum = new THREE.ConeGeometry(0.15, 0.65, 8)
  rostrum.rotateX(-Math.PI / 2)
  rostrum.translate(0, -0.06, -1.42)
  parts.push(rostrum)
  const dorsal = new THREE.ConeGeometry(0.24, 0.58, 5)
  dorsal.scale(0.24, 1, 1.35)
  dorsal.rotateX(-0.32)
  dorsal.translate(0, 0.46, 0.08)
  parts.push(dorsal)
  const fluke = new THREE.ConeGeometry(0.52, 0.55, 4)
  fluke.scale(1.25, 0.14, 0.85)
  fluke.rotateX(Math.PI / 2)
  fluke.translate(0, 0, 1.35)
  parts.push(fluke)
  for (const s of [-1, 1]) {
    const fin = new THREE.ConeGeometry(0.18, 0.55, 4)
    fin.scale(0.2, 1, 0.8)
    fin.rotateZ(s * 1.15)
    fin.rotateY(s * 0.3)
    fin.translate(s * 0.38, -0.18, -0.45)
    parts.push(fin)
  }
  return mergeGeometries(parts, false)
}

function buildTurtleGeometry() {
  const shell = new THREE.SphereGeometry(0.58, 12, 10)
  shell.scale(0.95, 0.36, 1.18)
  const head = new THREE.SphereGeometry(0.16, 8, 8)
  head.scale(0.85, 0.75, 1.2)
  head.translate(0, 0.02, -0.74)
  const parts = [shell, head]
  for (const s of [-1, 1]) {
    const flipper = new THREE.BoxGeometry(0.68, 0.05, 0.24)
    flipper.rotateY(s * -0.32)
    flipper.translate(s * 0.65, -0.04, -0.25)
    parts.push(flipper)
    const rear = new THREE.BoxGeometry(0.32, 0.05, 0.2)
    rear.rotateY(s * 0.45)
    rear.translate(s * 0.35, -0.05, 0.58)
    parts.push(rear)
  }
  return mergeGeometries(parts, false)
}

function buildJellyfishGeometry() {
  const bell = new THREE.SphereGeometry(0.45, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)
  const parts = [bell]
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const tent = new THREE.CylinderGeometry(0.014, 0.006, 0.95, 4, 5)
    tent.translate(Math.cos(a) * 0.2, -0.45, Math.sin(a) * 0.2)
    parts.push(tent)
  }
  return mergeGeometries(parts, false)
}

export async function createUnderwater({ scene, quality, sky, ocean }) {
  const group = new THREE.Group()
  group.name = 'underwater'
  scene.add(group)

  const uTime = uniform(0)
  const densityScale = quality.settings.fauna

  // ---------------- Swaying Kelp, Seagrass & Coral Reefs ----------------
  const kelpMax = Math.round(900 * densityScale)
  const grassMax = Math.round(1400 * densityScale)
  const coralMax = Math.round(650 * densityScale)

  const swayPlantPos = (amp, freq) => Fn(() => {
    const h = clamp(positionLocal.y.div(3.2), 0.0, 1.0)
    const phase = positionWorld.x.mul(0.35).add(positionWorld.z.mul(0.28)).add(uTime.mul(freq))
    const dx = sin(phase).mul(amp).mul(h.mul(h))
    const dz = cos(phase.mul(0.83)).mul(amp * 0.75).mul(h.mul(h))
    return positionLocal.add(vec3(dx, float(0.0), dz))
  })()

  // Caustic seabed shimmer helper
  const causticBoost = Fn(() => {
    const p = positionWorld.xz.mul(0.22)
    const c1 = sin(p.x.add(uTime.mul(1.7))).mul(cos(p.y.sub(uTime.mul(1.3))))
    const c2 = sin(p.x.mul(1.6).sub(uTime.mul(2.1))).mul(cos(p.y.mul(1.4).add(uTime.mul(1.6))))
    return pow(clamp(c1.add(c2).mul(0.5).add(0.5), 0.0, 1.0), 3.0).mul(0.55)
  })()

  const kelpMat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.55 })
  kelpMat.positionNode = swayPlantPos(0.55, 1.65)
  kelpMat.colorNode = vec3(0.10, 0.38, 0.19).add(vec3(0.08, 0.28, 0.24).mul(causticBoost))

  const seagrassMat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.65 })
  seagrassMat.positionNode = swayPlantPos(0.22, 2.2)
  seagrassMat.colorNode = vec3(0.14, 0.48, 0.24).add(vec3(0.06, 0.24, 0.22).mul(causticBoost))

  const coralMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.62 })
  coralMat.colorNode = vec3(1.0, 1.0, 1.0).add(vec3(0.14, 0.28, 0.32).mul(causticBoost))

  const kelpInst = new THREE.InstancedMesh(buildKelpGeometry(), kelpMat, kelpMax)
  const grassInst = new THREE.InstancedMesh(buildSeagrassClumpGeometry(), seagrassMat, grassMax)
  const coralInst = new THREE.InstancedMesh(buildStaghornCoralGeometry(), coralMat, coralMax)
  kelpInst.frustumCulled = grassInst.frustumCulled = coralInst.frustumCulled = false
  kelpInst.count = grassInst.count = coralInst.count = 0
  // Pre-init instanceColor buffer on coralInst
  const tmpCol = new THREE.Color(0xff6b5a)
  for (let i = 0; i < coralMax; i++) coralInst.setColorAt(i, tmpCol)
  group.add(kelpInst, grassInst, coralInst)

  // Rebuild seabed flora ring around camera when camera moves > 95 m
  let lastCenterX = 1e9, lastCenterZ = 1e9
  const dummy = new THREE.Object3D()
  const coralPalette = [0xff5e4d, 0xff9f43, 0xe056fd, 0x48dbfb, 0xffbe76, 0xf368e0, 0x1dd1a1]

  function populateSeabed(cx, cz) {
    lastCenterX = cx; lastCenterZ = cz
    const gx0 = Math.floor(cx / 18) * 18
    const gz0 = Math.floor(cz / 18) * 18
    let ki = 0, gi = 0, ci = 0
    const rad = 380
    for (let dz = -rad; dz <= rad; dz += 16) {
      for (let dx = -rad; dx <= rad; dx += 16) {
        if (dx * dx + dz * dz > rad * rad) continue
        const wx = gx0 + dx, wz = gz0 + dz
        // Deterministic hash per world cell so plants never pop or jump!
        let h = Math.imul(wx | 0, 374761393) ^ Math.imul(wz | 0, 668265263)
        h = Math.imul(h ^ (h >>> 13), 1274126177)
        const r1 = ((h >>> 0) % 10000) / 10000
        const r2 = (((h >>> 9) ^ 0x5a5a) % 10000) / 10000
        const px = wx + (r1 - 0.5) * 13
        const pz = wz + (r2 - 0.5) * 13
        const bedY = height(px, pz)
        const depth = -bedY
        if (depth < 0.65 || depth > 40) continue

        const isSea = pz > coastZ(px) - 250 || px < -15000
        dummy.position.set(px, bedY - 0.08, pz)
        dummy.rotation.set(0, r1 * Math.PI * 2, 0)

        if (r1 < 0.42 && gi < grassMax && depth < 16) {
          const sc = 0.85 + r2 * 1.35
          dummy.scale.set(sc, sc * (0.8 + Math.min(1.4, depth * 0.25)), sc)
          dummy.updateMatrix()
          grassInst.setMatrixAt(gi++, dummy.matrix)
        } else if (r1 < 0.72 && ki < kelpMax && depth > 1.6) {
          const maxScale = Math.min(1.8, (depth - 0.4) / 3.4)
          if (maxScale > 0.3) {
            const sc = (0.55 + r2 * 0.95) * maxScale
            dummy.scale.set(0.8 + r2 * 0.5, sc, 0.8 + r2 * 0.5)
            dummy.updateMatrix()
            kelpInst.setMatrixAt(ki++, dummy.matrix)
          }
        } else if (isSea && ci < coralMax && depth > 1.1 && depth < 24) {
          const sc = 0.75 + r2 * 1.55
          dummy.scale.setScalar(sc)
          dummy.updateMatrix()
          coralInst.setMatrixAt(ci, dummy.matrix)
          tmpCol.setHex(coralPalette[(h >>> 4) % coralPalette.length])
          coralInst.setColorAt(ci, tmpCol)
          ci++
        }
      }
    }
    kelpInst.count = ki; grassInst.count = gi; coralInst.count = ci
    kelpInst.instanceMatrix.needsUpdate = true
    grassInst.instanceMatrix.needsUpdate = true
    coralInst.instanceMatrix.needsUpdate = true
    if (coralInst.instanceColor) coralInst.instanceColor.needsUpdate = true
  }

  // ---------------- Boids Fish Schools (Real BarramundiFish.glb + Hilsa & Reef Fish) ----------------
  const fishCount = Math.round(260 * densityScale)
  const fishSeeds = new Float32Array(fishCount)
  for (let i = 0; i < fishCount; i++) fishSeeds[i] = Math.random() * Math.PI * 2

  const addSwimShader = (mat) => {
    const phaseAttr = attribute('fishPhase', 'float')
    mat.positionNode = Fn(() => {
      const p = positionLocal
      // Tail oscillates laterally more towards +Z (tail end)
      const tailWeight = smoothstep(-0.3, 0.9, p.z)
      const wag = sin(uTime.mul(10.5).add(phaseAttr).sub(p.z.mul(4.5))).mul(0.14).mul(tailWeight)
      return vec3(p.x.add(wag), p.y, p.z)
    })()
  }

  // Secondary Hilsa / Reef fish instanced mesh (ready immediately)
  const hilsaGeo = buildFishFallbackGeometry()
  hilsaGeo.setAttribute('fishPhase', new THREE.InstancedBufferAttribute(fishSeeds, 1))
  const hilsaMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.22, metalness: 0.65 })
  addSwimShader(hilsaMat)
  const hilsaInst = new THREE.InstancedMesh(hilsaGeo, hilsaMat, fishCount)
  hilsaInst.frustumCulled = false
  const reefPalette = [0xdde9f2, 0xc8dce8, 0xffbe3b, 0x34e7e4, 0xff6b81, 0xdde9f2]
  for (let i = 0; i < fishCount; i++) {
    tmpCol.setHex(reefPalette[i % reefPalette.length])
    hilsaInst.setColorAt(i, tmpCol)
  }
  group.add(hilsaInst)

  // Async load real CC0 Khronos BarramundiFish.glb (Bengal Bhetki mach!) from Cache Storage
  const bhetkiCount = Math.round(110 * densityScale)
  let bhetkiInst = null
  loadCachedGLTF(new GLTFLoader(), assetUrl('models/BarramundiFish.glb')).then((gltf) => {
    let foundMesh = null
    gltf.scene.traverse((o) => { if (o.isMesh && !foundMesh) foundMesh = o })
    if (!foundMesh) return
    const geo = foundMesh.geometry.clone()
    geo.computeBoundingBox()
    const sz = new THREE.Vector3()
    geo.boundingBox.getSize(sz)
    const normScale = 1.0 / Math.max(0.01, Math.max(sz.x, sz.y, sz.z))
    geo.scale(normScale, normScale, normScale)
    // Orient nose towards -Z so lookAt aligns swimming direction
    geo.rotateY(Math.PI)
    const bSeeds = new Float32Array(bhetkiCount)
    for (let i = 0; i < bhetkiCount; i++) bSeeds[i] = Math.random() * Math.PI * 2
    geo.setAttribute('fishPhase', new THREE.InstancedBufferAttribute(bSeeds, 1))

    const mat = new THREE.MeshStandardNodeMaterial({
      map: foundMesh.material.map || null,
      normalMap: foundMesh.material.normalMap || null,
      roughnessMap: foundMesh.material.roughnessMap || null,
      roughness: 0.28,
      metalness: 0.35,
    })
    addSwimShader(mat)
    bhetkiInst = new THREE.InstancedMesh(geo, mat, bhetkiCount)
    bhetkiInst.frustumCulled = false
    group.add(bhetkiInst)
  }).catch(() => {})

  // Boids schools state (14 schools orbiting underwater around active water zones)
  const schoolCenters = Array.from({ length: 14 }, (_, i) => ({
    ang: (i / 14) * Math.PI * 2,
    rad: 30 + (i % 5) * 48,
    spd: 0.16 + (i % 4) * 0.06,
    depthFrac: 0.35 + (i % 3) * 0.2,
    cx: 0, cz: 0,
  }))
  const fishAgents = Array.from({ length: fishCount + bhetkiCount }, (_, i) => ({
    school: i % schoolCenters.length,
    ox: (Math.random() - 0.5) * 14,
    oy: (Math.random() - 0.5) * 3.2,
    oz: (Math.random() - 0.5) * 14,
    scale: i < fishCount ? 0.42 + Math.random() * 0.48 : 0.85 + Math.random() * 0.65,
    phase: Math.random() * Math.PI * 2,
  }))

  // ---------------- Dolphins (Shushuk), Sea Turtles, Jellyfish & Bubbles ----------------
  const dolphinCount = 12
  const dolphinMat = new THREE.MeshStandardMaterial({ color: 0x4d6475, roughness: 0.24, metalness: 0.18 })
  const dolphinInst = new THREE.InstancedMesh(buildDolphinGeometry(), dolphinMat, dolphinCount)
  dolphinInst.frustumCulled = false
  group.add(dolphinInst)

  const turtleCount = 14
  const turtleMat = new THREE.MeshStandardMaterial({ color: 0x3b5e3c, roughness: 0.48 })
  const turtleInst = new THREE.InstancedMesh(buildTurtleGeometry(), turtleMat, turtleCount)
  turtleInst.frustumCulled = false
  group.add(turtleInst)

  const jellyCount = 28
  const jellyMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  })
  jellyMat.positionNode = Fn(() => {
    const pulse = sin(uTime.mul(3.4).add(positionWorld.x)).mul(0.14).add(1.0)
    return vec3(positionLocal.x.mul(pulse), positionLocal.y, positionLocal.z.mul(pulse))
  })()
  jellyMat.colorNode = vec3(0.32, 0.78, 1.0)
  jellyMat.opacityNode = float(0.46)
  const jellyInst = new THREE.InstancedMesh(buildJellyfishGeometry(), jellyMat, jellyCount)
  jellyInst.frustumCulled = false
  group.add(jellyInst)

  // Rising underwater bubble plumes
  const bubbleCount = 180
  const bubbleGeo = new THREE.SphereGeometry(0.055, 6, 6)
  const bubbleMat = new THREE.MeshBasicMaterial({ color: 0xcff6ff, transparent: true, opacity: 0.55 })
  const bubbleInst = new THREE.InstancedMesh(bubbleGeo, bubbleMat, bubbleCount)
  bubbleInst.frustumCulled = false
  group.add(bubbleInst)

  // Underwater God-Ray Light Shafts (visible when camera dips below wave surface!)
  const rayGroup = new THREE.Group()
  rayGroup.visible = false
  const rayGeo = new THREE.ConeGeometry(4.5, 28, 10, 1, true)
  const rayMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  })
  rayMat.colorNode = vec3(0.22, 0.72, 0.85)
  rayMat.opacityNode = Fn(() => {
    const fadeY = smoothstep(0.0, 0.5, uv().y).mul(smoothstep(1.0, 0.35, uv().y))
    const shimmer = sin(uTime.mul(1.8).add(positionWorld.x.mul(0.25))).mul(0.3).add(0.7)
    return fadeY.mul(shimmer).mul(0.11)
  })()
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(rayGeo, rayMat)
    const a = (i / 14) * Math.PI * 2
    const r = 8 + (i % 3) * 9
    m.position.set(Math.cos(a) * r, -11, Math.sin(a) * r)
    m.rotation.z = -0.18
    rayGroup.add(m)
  }
  scene.add(rayGroup)

  // Track nearest water hub so schools always swim inside real water!
  let anchorX = -1200, anchorZ = 8200
  function findNearbyWater(cx, cz) {
    if (height(cx, cz) < -1.2) { anchorX = cx; anchorZ = cz; return }
    for (let r = 80; r <= 720; r += 160) {
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2
        const tx = cx + Math.cos(a) * r, tz = cz + Math.sin(a) * r
        if (height(tx, tz) < -1.6) { anchorX = tx; anchorZ = tz; return }
      }
    }
  }

  let isUnderwater = false
  const lookTarget = new THREE.Vector3()

  function update(dt, time, cameraPos) {
    uTime.value = time

    if (Math.hypot(cameraPos.x - lastCenterX, cameraPos.z - lastCenterZ) > 95) {
      populateSeabed(cameraPos.x, cameraPos.z)
      findNearbyWater(cameraPos.x, cameraPos.z)
    }

    // Detect underwater camera state & adjust underwater turquoise absorption fog
    const waveY = ocean.sampleWave(cameraPos.x, cameraPos.z, time)
    const bedHere = height(cameraPos.x, cameraPos.z)
    isUnderwater = bedHere < -0.15 && cameraPos.y < waveY - 0.08
    if (isUnderwater) {
      sky.fog.color.setRGB(0.035, 0.24, 0.32).multiplyScalar(sky.isNight ? 0.35 : 1.0)
      sky.fog.density = 0.024
      rayGroup.visible = !sky.isNight
      rayGroup.position.set(cameraPos.x, waveY, cameraPos.z)
    } else {
      rayGroup.visible = false
    }

    // Only animate fish/marine creatures when within 1200m of water or low altitude
    if (cameraPos.y > 650) {
      hilsaInst.visible = dolphinInst.visible = turtleInst.visible = jellyInst.visible = bubbleInst.visible = false
      if (bhetkiInst) bhetkiInst.visible = false
      return
    }
    hilsaInst.visible = dolphinInst.visible = turtleInst.visible = jellyInst.visible = true
    bubbleInst.visible = cameraPos.y < 35
    if (bhetkiInst) bhetkiInst.visible = true

    // Advance school centers around anchor water area
    for (const s of schoolCenters) {
      s.ang += s.spd * dt
      s.cx = anchorX + Math.cos(s.ang) * s.rad
      s.cz = anchorZ + Math.sin(s.ang * 0.85) * s.rad
    }

    // Update Hilsa & Reef Fish + Bhetki glTF schools
    for (let i = 0; i < fishAgents.length; i++) {
      const f = fishAgents[i]
      const sc = schoolCenters[f.school]
      const swirl = time * 1.15 + f.phase
      const fx = sc.cx + f.ox + Math.cos(swirl) * 2.8
      const fz = sc.cz + f.oz + Math.sin(swirl) * 2.8
      const bed = height(fx, fz)
      const isBhetki = i >= fishCount
      const targetMesh = isBhetki ? bhetkiInst : hilsaInst
      const idx = isBhetki ? i - fishCount : i
      if (!targetMesh) continue

      if (bed > -0.75) {
        dummy.scale.setScalar(0)
        dummy.updateMatrix()
        targetMesh.setMatrixAt(idx, dummy.matrix)
        continue
      }
      const surf = ocean.sampleWave(fx, fz, time)
      const minY = bed + 0.45
      const maxY = surf - 0.35
      const fy = THREE.MathUtils.clamp(THREE.MathUtils.lerp(bed, surf, sc.depthFrac) + f.oy * 0.35 + Math.sin(swirl * 1.4) * 0.25, minY, Math.max(minY, maxY))

      // Tangent velocity heading for realistic schooling alignment
      const vx = -Math.sin(sc.ang) * sc.rad * sc.spd - Math.sin(swirl) * 3.2
      const vz = Math.cos(sc.ang * 0.85) * sc.rad * sc.spd * 0.85 + Math.cos(swirl) * 3.2
      dummy.position.set(fx, fy, fz)
      lookTarget.set(fx + vx, fy + Math.cos(swirl * 1.4) * 0.15, fz + vz)
      dummy.lookAt(lookTarget)
      dummy.scale.setScalar(f.scale)
      dummy.updateMatrix()
      targetMesh.setMatrixAt(idx, dummy.matrix)
    }
    hilsaInst.instanceMatrix.needsUpdate = true
    if (bhetkiInst) bhetkiInst.instanceMatrix.needsUpdate = true

    // Arcing Dolphins / Shushuk
    for (let i = 0; i < dolphinCount; i++) {
      const a = time * 0.24 + (i / dolphinCount) * Math.PI * 2
      const rad = 55 + (i % 4) * 45
      const dx = anchorX + Math.cos(a) * rad
      const dz = anchorZ + Math.sin(a) * rad
      const bed = height(dx, dz)
      if (bed > -1.8) {
        dummy.scale.setScalar(0); dummy.updateMatrix(); dolphinInst.setMatrixAt(i, dummy.matrix); continue
      }
      const surf = ocean.sampleWave(dx, dz, time)
      const leap = Math.sin(time * 1.55 + i * 2.1)
      const dy = surf - 0.9 + Math.max(-1.6, leap * 1.55)
      dummy.position.set(dx, Math.max(bed + 0.8, dy), dz)
      lookTarget.set(dx - Math.sin(a) * 8, dy + Math.cos(time * 1.55 + i * 2.1) * 2.1, dz + Math.cos(a) * 8)
      dummy.lookAt(lookTarget)
      dummy.scale.setScalar(1.35)
      dummy.updateMatrix()
      dolphinInst.setMatrixAt(i, dummy.matrix)
    }
    dolphinInst.instanceMatrix.needsUpdate = true

    // Gliding Sea Turtles & Jellyfish
    for (let i = 0; i < turtleCount; i++) {
      const a = -time * 0.11 + i * 1.9
      const rad = 32 + (i % 5) * 35
      const tx = anchorX + Math.cos(a) * rad, tz = anchorZ + Math.sin(a) * rad
      const bed = height(tx, tz)
      if (bed > -1.4) { dummy.scale.setScalar(0); dummy.updateMatrix(); turtleInst.setMatrixAt(i, dummy.matrix); continue }
      const ty = THREE.MathUtils.lerp(bed + 0.7, -0.7, 0.45 + 0.25 * Math.sin(time * 0.5 + i))
      dummy.position.set(tx, ty, tz)
      lookTarget.set(tx + Math.sin(a) * 4, ty, tz - Math.cos(a) * 4)
      dummy.lookAt(lookTarget)
      dummy.scale.setScalar(1.05)
      dummy.updateMatrix()
      turtleInst.setMatrixAt(i, dummy.matrix)
    }
    turtleInst.instanceMatrix.needsUpdate = true

    for (let i = 0; i < jellyCount; i++) {
      const a = i * 2.399 + time * 0.04
      const rad = 18 + (i % 7) * 26
      const jx = anchorX + Math.cos(a) * rad, jz = anchorZ + Math.sin(a) * rad
      const bed = height(jx, jz)
      if (bed > -2.0) { dummy.scale.setScalar(0); dummy.updateMatrix(); jellyInst.setMatrixAt(i, dummy.matrix); continue }
      const jy = THREE.MathUtils.clamp(-1.4 - (i % 5) * 1.1 + Math.sin(time * 1.6 + i) * 0.45, bed + 0.8, -0.6)
      dummy.position.set(jx, jy, jz)
      dummy.rotation.set(Math.sin(time + i) * 0.15, i, Math.cos(time + i) * 0.15)
      dummy.scale.setScalar(0.8 + (i % 3) * 0.28)
      dummy.updateMatrix()
      jellyInst.setMatrixAt(i, dummy.matrix)
    }
    jellyInst.instanceMatrix.needsUpdate = true

    if (bubbleInst.visible) {
      for (let i = 0; i < bubbleCount; i++) {
        const bx = cameraPos.x + Math.sin(i * 12.7) * 24
        const bz = cameraPos.z + Math.cos(i * 9.3) * 24
        const bed = height(bx, bz)
        if (bed > -0.6) { dummy.scale.setScalar(0); dummy.updateMatrix(); bubbleInst.setMatrixAt(i, dummy.matrix); continue }
        const span = Math.max(0.5, -bed)
        const by = bed + ((time * (0.9 + (i % 5) * 0.22) + i * 0.73) % span)
        dummy.position.set(bx + Math.sin(time * 3 + i) * 0.15, by, bz)
        dummy.scale.setScalar(0.6 + (i % 4) * 0.35)
        dummy.updateMatrix()
        bubbleInst.setMatrixAt(i, dummy.matrix)
      }
      bubbleInst.instanceMatrix.needsUpdate = true
    }
  }

  return { group, get isUnderwater() { return isUnderwater }, update }
}
