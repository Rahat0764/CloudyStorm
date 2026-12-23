// CloudyStorm International Airport (Runway 36/18, PAPI, approach strobes, ATC tower,
// terminal, hangars, windsock), Bangladeshi tin-roofed delta villages, river boats/launches,
// and the Bengal Grand Tour aerial ring route.
import * as THREE from 'three/webgpu'
import { AIRPORT, villages, height, riverX, riverHalfWidth, coastZ } from './map.js'

function makeRunwayTexture() {
  const c = document.createElement('canvas')
  c.width = 512; c.height = 2048
  const g = c.getContext('2d')
  // Asphalt base + subtle grain
  g.fillStyle = '#2b2f35'
  g.fillRect(0, 0, 512, 2048)
  for (let i = 0; i < 9000; i++) {
    const v = 34 + ((Math.random() * 26) | 0)
    g.fillStyle = `rgba(${v},${v + 2},${v + 4},0.28)`
    g.fillRect(Math.random() * 512, Math.random() * 2048, 2 + Math.random() * 3, 4 + Math.random() * 14)
  }
  // Edge lines
  g.fillStyle = '#ecebe4'
  g.fillRect(22, 24, 10, 2000)
  g.fillRect(480, 24, 10, 2000)
  // Centreline dashes
  for (let y = 250; y < 1800; y += 64) g.fillRect(251, y, 10, 36)
  // Threshold piano keys (both ends)
  for (const ty of [38, 1938]) {
    for (let k = 0; k < 10; k++) {
      const x = 52 + k * 42
      if (k === 4 || k === 5) continue
      g.fillRect(x, ty, 24, 72)
    }
  }
  // Aiming point blocks
  for (const ay of [320, 1650]) {
    g.fillRect(92, ay, 48, 95)
    g.fillRect(372, ay, 48, 95)
  }
  // Runway numbers 36 (south threshold, heading north) & 18 (north threshold, heading south)
  g.fillStyle = '#f0efe8'
  g.font = 'bold 74px system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText('36', 256, 1905)
  g.save()
  g.translate(256, 145)
  g.rotate(Math.PI)
  g.fillText('18', 0, 0)
  g.restore()
  // Touchdown rubber skid streaks
  for (let i = 0; i < 240; i++) {
    const x = 115 + Math.random() * 282
    const south = Math.random() < 0.5
    const y = (south ? 1560 : 260) + Math.random() * 240
    g.fillStyle = 'rgba(14,15,18,0.28)'
    g.fillRect(x, y, 2 + Math.random() * 4, 35 + Math.random() * 95)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

export function createStructures({ scene }) {
  const group = new THREE.Group()
  group.name = 'structures'
  scene.add(group)

  const rw = AIRPORT.runway
  const y0 = AIRPORT.elev

  // ---------------- Runway, Taxiways & Apron ----------------
  const rwGeo = new THREE.PlaneGeometry(rw.width, rw.length)
  rwGeo.rotateX(-Math.PI / 2)
  const rwMat = new THREE.MeshStandardMaterial({
    map: makeRunwayTexture(), roughness: 0.84, metalness: 0.04,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  const rwMesh = new THREE.Mesh(rwGeo, rwMat)
  rwMesh.position.set(rw.x, y0 + 0.07, rw.z)
  rwMesh.receiveShadow = true
  group.add(rwMesh)

  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x565c64, roughness: 0.86, metalness: 0.05,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })
  const ap = AIRPORT.apron
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(ap.w, ap.l).rotateX(-Math.PI / 2), apronMat)
  apron.position.set(ap.x, y0 + 0.05, ap.z)
  apron.receiveShadow = true
  group.add(apron)

  // 3 connecting taxiways between runway & eastern apron
  for (const tz of [-350, 0, 350]) {
    const tw = new THREE.Mesh(new THREE.PlaneGeometry(ap.x - rw.x, 26).rotateX(-Math.PI / 2), apronMat)
    tw.position.set((rw.x + ap.x) * 0.5, y0 + 0.055, rw.z + tz)
    tw.receiveShadow = true
    group.add(tw)
  }

  // ---------------- Terminal, ATC Tower & Arched Hangars ----------------
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe4e9ef, roughness: 0.55, metalness: 0.12 })
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x24566e, roughness: 0.38, metalness: 0.42 })
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x224866, roughness: 0.12, metalness: 0.65, emissive: 0x0, emissiveIntensity: 1,
  })
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x7b8794, roughness: 0.45, metalness: 0.62 })
  const redWhiteMat = new THREE.MeshStandardMaterial({ color: 0xd93b2b, roughness: 0.5 })

  // Modern Terminal Building (east of apron)
  const termX = ap.x + 158, termZ = ap.z - 40
  const termBody = new THREE.Mesh(new THREE.BoxGeometry(58, 15, 230), wallMat)
  termBody.position.set(termX, y0 + 7.5, termZ)
  termBody.castShadow = termBody.receiveShadow = true
  group.add(termBody)

  const termGlass = new THREE.Mesh(new THREE.BoxGeometry(60, 9.5, 216), glassMat)
  termGlass.position.set(termX - 1.2, y0 + 6.8, termZ)
  group.add(termGlass)

  // Curved wave canopy roof inspired by Dhaka / Cox's Bazar modern terminals
  const termRoof = new THREE.Mesh(new THREE.CylinderGeometry(36, 36, 244, 20, 1, false, -0.75, 1.5), roofMat)
  termRoof.rotation.x = Math.PI / 2
  termRoof.scale.set(1.15, 0.35, 1)
  termRoof.position.set(termX - 3, y0 + 4.2, termZ)
  termRoof.castShadow = true
  group.add(termRoof)

  // ATC Control Tower
  const towX = ap.x + 125, towZ = ap.z + 185
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 6.2, 34, 12), wallMat)
  shaft.position.set(towX, y0 + 17, towZ)
  shaft.castShadow = shaft.receiveShadow = true
  group.add(shaft)

  const cab = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 6.8, 6.2, 12), glassMat)
  cab.position.set(towX, y0 + 36.5, towZ)
  cab.castShadow = true
  group.add(cab)

  const cabRoof = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 9.2, 1.2, 12), roofMat)
  cabRoof.position.set(towX, y0 + 40.2, towZ)
  cabRoof.castShadow = true
  group.add(cabRoof)

  const radarDish = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.6, 0.7), redWhiteMat)
  radarDish.position.set(towX, y0 + 43.2, towZ)
  group.add(radarDish)

  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x88ffbb })
  const beaconOrb = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), beaconMat)
  beaconOrb.position.set(towX, y0 + 45.2, towZ)
  group.add(beaconOrb)

  // 3 Arched Hangars south of terminal
  for (let i = 0; i < 3; i++) {
    const hz = ap.z + 275 + i * 74, hx = ap.x + 135
    const hBase = new THREE.Mesh(new THREE.BoxGeometry(48, 8.5, 54), wallMat)
    hBase.position.set(hx, y0 + 4.25, hz)
    hBase.castShadow = hBase.receiveShadow = true
    group.add(hBase)
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(27, 27, 49, 18, 1, false, 0, Math.PI), steelMat)
    arch.rotation.z = Math.PI / 2
    arch.rotation.y = Math.PI / 2
    arch.scale.set(1, 0.42, 1)
    arch.position.set(hx, y0 + 8.5, hz)
    arch.castShadow = true
    group.add(arch)
  }

  // Animated Windsock near south touchdown zone
  const wsPole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 8, 8), steelMat)
  wsPole.position.set(rw.x + 48, y0 + 4, rw.z + 980)
  group.add(wsPole)
  const wsPivot = new THREE.Group()
  wsPivot.position.set(rw.x + 48, y0 + 7.8, rw.z + 980)
  group.add(wsPivot)
  const wsCone = new THREE.Mesh(new THREE.ConeGeometry(0.75, 4.2, 10, 1, true), redWhiteMat)
  wsCone.rotation.z = -Math.PI / 2
  wsCone.position.x = 2.2
  wsPivot.add(wsCone)

  // ---------------- Runway Edge Lights, PAPI & Approach Rabbit Strobes ----------------
  const edgeCount = 92
  const edgeGeo = new THREE.SphereGeometry(0.38, 6, 6)
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xfff2cc })
  const edgeLights = new THREE.InstancedMesh(edgeGeo, edgeMat, edgeCount * 2)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < edgeCount; i++) {
    const z = rw.z - rw.length * 0.5 + (i / (edgeCount - 1)) * rw.length
    for (let s = 0; s < 2; s++) {
      dummy.position.set(rw.x + (s ? 1 : -1) * (rw.width * 0.5 + 1.8), y0 + 0.42, z)
      dummy.updateMatrix()
      edgeLights.setMatrixAt(i * 2 + s, dummy.matrix)
    }
  }
  edgeLights.instanceMatrix.needsUpdate = true
  group.add(edgeLights)

  // 4-box PAPI lights beside South Runway 36 touchdown zone
  const papiMeshes = []
  const papiZ = rw.z + rw.length * 0.5 - 310
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    m.position.set(rw.x - rw.width * 0.5 - 12 - i * 5.5, y0 + 0.9, papiZ)
    group.add(m)
    papiMeshes.push(m)
  }

  // Sequential approach "rabbit" strobes leading to Runway 36
  const rabbits = []
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), new THREE.MeshBasicMaterial({ color: 0xd8f4ff }))
    const rz = rw.z + rw.length * 0.5 + 55 + i * 55
    m.position.set(rw.x, Math.max(height(rw.x, rz), 0) + 1.1, rz)
    group.add(m)
    rabbits.push(m)
  }

  // ---------------- Bangladeshi Tin-Roofed Delta Villages ----------------
  const vList = villages()
  const houseWalls = []
  const houseRoofs = []
  const ghatList = []
  let seed = 918273
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }

  for (const v of vList) {
    const count = 12 + ((rnd() * 14) | 0)
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2
      const r = 18 + Math.sqrt(rnd()) * (v.r * 0.92)
      const hx = v.x + Math.cos(a) * r
      const hz = v.z + Math.sin(a) * r
      const hy = height(hx, hz)
      if (hy < 1.3) continue
      const w = 5.5 + rnd() * 5.5
      const d = 4.2 + rnd() * 3.8
      const h = 3.0 + rnd() * 1.8
      const yaw = a + (rnd() - 0.5) * 1.2
      const tint = rnd()
      houseWalls.push({ x: hx, y: hy, z: hz, w, h, d, yaw, tint })
      houseRoofs.push({ x: hx, y: hy + h, z: hz, w: w * 1.14, h: 1.35 + rnd() * 0.65, d: d * 1.16, yaw, tint })
    }
    // Pond ghat steps
    const ga = (v.seed % 628) / 100
    const px = v.x + Math.cos(ga) * (v.r + 40), pz = v.z + Math.sin(ga) * (v.r + 40)
    ghatList.push({ x: px, y: Math.max(0.2, height(px, pz)), z: pz, yaw: ga })
  }

  const hWallGeo = new THREE.BoxGeometry(1, 1, 1)
  hWallGeo.translate(0, 0.5, 0)
  const hWallMat = new THREE.MeshStandardMaterial({ color: 0xd5c7ad, roughness: 0.85, emissive: 0x0 })
  const wallInst = new THREE.InstancedMesh(hWallGeo, hWallMat, Math.max(1, houseWalls.length))
  wallInst.castShadow = wallInst.receiveShadow = true
  const col = new THREE.Color()
  houseWalls.forEach((h, i) => {
    dummy.position.set(h.x, h.y - 0.25, h.z)
    dummy.rotation.set(0, h.yaw, 0)
    dummy.scale.set(h.w, h.h + 0.25, h.d)
    dummy.updateMatrix()
    wallInst.setMatrixAt(i, dummy.matrix)
    // Mud/bamboo/brick homestead palette
    col.setHSL(0.08 + h.tint * 0.04, 0.22 + h.tint * 0.16, 0.52 + (h.tint % 0.3))
    wallInst.setColorAt(i, col)
  })
  wallInst.instanceMatrix.needsUpdate = true
  if (wallInst.instanceColor) wallInst.instanceColor.needsUpdate = true
  group.add(wallInst)

  // Pitched corrugated-tin (dheutin) & terracotta roofs (4-sided hip prism via ConeGeometry)
  const roofGeo = new THREE.ConeGeometry(0.76, 1, 4)
  roofGeo.rotateY(Math.PI / 4)
  roofGeo.translate(0, 0.5, 0)
  const hRoofMat = new THREE.MeshStandardMaterial({ color: 0xbac4cc, roughness: 0.42, metalness: 0.52 })
  const roofInst = new THREE.InstancedMesh(roofGeo, hRoofMat, Math.max(1, houseRoofs.length))
  roofInst.castShadow = roofInst.receiveShadow = true
  houseRoofs.forEach((h, i) => {
    dummy.position.set(h.x, h.y, h.z)
    dummy.rotation.set(0, h.yaw, 0)
    dummy.scale.set(h.w, h.h, h.d)
    dummy.updateMatrix()
    roofInst.setMatrixAt(i, dummy.matrix)
    if (h.tint < 0.48) col.setRGB(0.68, 0.73, 0.77) // shiny galvanized tin
    else if (h.tint < 0.78) col.setRGB(0.58, 0.29, 0.20) // rusted red tin / terracotta
    else col.setRGB(0.22, 0.45, 0.34) // painted green Bangla tin roof
    roofInst.setColorAt(i, col)
  })
  roofInst.instanceMatrix.needsUpdate = true
  if (roofInst.instanceColor) roofInst.instanceColor.needsUpdate = true
  group.add(roofInst)

  // ---------------- Bangladeshi River Boats (Nouka) & Passenger Launches ----------------
  const boats = []
  const hullGeo = new THREE.ConeGeometry(1, 5.6, 7)
  hullGeo.rotateZ(Math.PI / 2)
  hullGeo.scale(1.8, 0.42, 0.58)
  const boatHullMat = new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.75 })
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xc97a38, roughness: 0.8 })
  const launchMat = new THREE.MeshStandardMaterial({ color: 0xf0f4f8, roughness: 0.5 })
  const launchTrimMat = new THREE.MeshStandardMaterial({ color: 0x1b6ca8, roughness: 0.45 })

  for (let i = 0; i < 42; i++) {
    const isLaunch = i % 6 === 0
    const b = new THREE.Group()
    if (isLaunch) {
      // Iconic Bangladeshi white & blue double-deck river launch
      const hull = new THREE.Mesh(new THREE.BoxGeometry(32, 3.2, 8.2), launchTrimMat)
      hull.position.y = 0.8
      const deck1 = new THREE.Mesh(new THREE.BoxGeometry(26, 3.0, 7.4), launchMat)
      deck1.position.y = 3.6
      const deck2 = new THREE.Mesh(new THREE.BoxGeometry(20, 2.6, 6.6), launchMat)
      deck2.position.set(-1, 6.2, 0)
      hull.castShadow = deck1.castShadow = deck2.castShadow = true
      b.add(hull, deck1, deck2)
    } else {
      // Traditional wooden country Nouka with curved bamboo chhai canopy
      const hull = new THREE.Mesh(hullGeo, boatHullMat)
      hull.position.y = 0.35
      const chhai = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 4.2, 10, 1, false, 0, Math.PI), canopyMat)
      chhai.rotation.z = Math.PI / 2
      chhai.position.y = 0.75
      hull.castShadow = chhai.castShadow = true
      b.add(hull, chhai)
    }
    const coastal = i >= 30
    const z0 = coastal ? coastZ((i - 35) * 2200) + 600 + (i % 5) * 550 : -13000 + i * 700
    const lane = ((i % 5) - 2) * 0.28
    const dir = i % 2 === 0 ? 1 : -1
    const speed = isLaunch ? 7.5 : 3.2 + (i % 4) * 0.8
    boats.push({ mesh: b, z: z0, xOff: coastal ? (i - 35) * 2200 : lane, coastal, dir, speed, phase: i * 1.7 })
    group.add(b)
  }

  // ---------------- Bengal Grand Tour Ring Route ----------------
  const gateCoords = [
    [2600, 95, -5600],
    [400, 130, -6800],
    [-1600, 110, -3200],
    [-5800, 125, 2800],
    [-8800, 95, 5800],
    [-3200, 85, 9600],
    [4600, 95, 8900],
    [9400, 135, 7200],
    [11400, 340, 1200],
    [12200, 210, -4200],
    [6600, 190, -10800],
    [2600, 120, -6600],
  ]
  const gateGroup = new THREE.Group()
  gateGroup.visible = false
  scene.add(gateGroup)
  const torusGeo = new THREE.TorusGeometry(34, 2.1, 10, 36)
  const gates = gateCoords.map(([gx, gy, gz], idx) => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffcf48, emissive: 0xff9a1f, emissiveIntensity: 0.75, roughness: 0.25, metalness: 0.8,
    })
    const m = new THREE.Mesh(torusGeo, mat)
    const groundY = Math.max(0, height(gx, gz))
    m.position.set(gx, Math.max(gy, groundY + 65), gz)
    const next = gateCoords[(idx + 1) % gateCoords.length]
    m.lookAt(next[0], m.position.y, next[2])
    gateGroup.add(m)
    return m
  })
  let activeGate = 0
  let routeActive = false

  function update(dt, time, planePos, isNight, sampleWave) {
    // Rotate radar & beacon
    radarDish.rotation.y = time * 1.4
    beaconOrb.scale.setScalar(0.85 + 0.35 * Math.sin(time * 7.5))
    wsPivot.rotation.y = Math.sin(time * 0.45) * 0.25
    wsCone.rotation.x = Math.sin(time * 3.8) * 0.08

    // Night illumination on terminal, village homes & runway strobes
    glassMat.emissive.setRGB(isNight ? 0.38 : 0.02, isNight ? 0.52 : 0.04, isNight ? 0.68 : 0.06)
    hWallMat.emissive.setRGB(isNight ? 0.16 : 0, isNight ? 0.11 : 0, isNight ? 0.04 : 0)
    edgeLights.visible = true
    const rabbitIdx = Math.floor((time * 12) % (rabbits.length + 3))
    rabbits.forEach((r, idx) => {
      const hot = (rabbits.length - 1 - idx) === rabbitIdx
      r.scale.setScalar(hot ? 1.7 : 0.7)
      r.material.color.setHex(hot ? 0xffffff : (isNight ? 0x66aacc : 0x446677))
    })

    // Live 4-box PAPI glideslope relative to aircraft approaching Runway 36
    const dz = planePos.z - papiZ
    const dx = planePos.x - rw.x
    const dist = Math.max(1, Math.hypot(dx, dz))
    const gsDeg = THREE.MathUtils.radToDeg(Math.atan2(planePos.y - y0, dist))
    const thresholds = [2.5, 2.85, 3.15, 3.5]
    for (let i = 0; i < 4; i++) {
      papiMeshes[i].material.color.setHex(gsDeg > thresholds[i] ? 0xfff8ee : 0xff2418)
    }

    // Sail river launches & country boats
    for (const b of boats) {
      if (b.coastal) {
        b.xOff += b.dir * b.speed * dt
        if (b.xOff > 14000) b.xOff = -14000
        if (b.xOff < -14000) b.xOff = 14000
        const bx = b.xOff, bz = b.z
        const wy = sampleWave ? sampleWave(bx, bz, time) : 0
        b.mesh.position.set(bx, wy, bz)
        b.mesh.rotation.set(Math.sin(time * 1.4 + b.phase) * 0.04, b.dir > 0 ? 0 : Math.PI, Math.cos(time * 1.1 + b.phase) * 0.05)
      } else {
        b.z += b.dir * b.speed * dt
        if (b.z > 7400) b.z = -14500
        if (b.z < -14500) b.z = 7400
        const rx = riverX(b.z)
        const rxNext = riverX(b.z + b.dir * 25)
        const rwNow = riverHalfWidth(b.z)
        const bx = rx + b.xOff * rwNow * 1.2
        const wy = sampleWave ? sampleWave(bx, b.z, time) : 0
        b.mesh.position.set(bx, wy, b.z)
        const heading = Math.atan2(rxNext - rx, b.dir * 25)
        b.mesh.rotation.set(Math.sin(time * 1.5 + b.phase) * 0.025, heading - Math.PI * 0.5, Math.sin(time * 1.2 + b.phase) * 0.03)
      }
    }

    // Ring route check
    let passedGate = false
    if (routeActive) {
      gates.forEach((g, idx) => {
        const cur = idx === activeGate
        g.scale.setScalar(cur ? 1.12 + 0.08 * Math.sin(time * 4) : 0.78)
        g.material.emissiveIntensity = cur ? 1.4 : 0.25
        g.material.color.setHex(cur ? 0x6effb8 : 0xffcf48)
      })
      const target = gates[activeGate]
      if (target && planePos.distanceTo(target.position) < 52) {
        activeGate = (activeGate + 1) % gates.length
        passedGate = true
      }
    }
    return passedGate
  }

  return {
    group,
    gates,
    get activeGate() { return activeGate },
    get routeActive() { return routeActive },
    setRouteActive(on) { routeActive = on; gateGroup.visible = on; activeGate = 0 },
    nextGatePos() { return routeActive ? gates[activeGate]?.position : null },
    update,
  }
}
