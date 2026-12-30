// CloudyStorm International Airport (Runway 36/18 with STRADA-grade wet monsoon
// asphalt puddle reflections, micro-aggregate bump map, taxiway markings, PAPI,
// approach strobes, ATC tower, terminal, hangars, windsock), Bangladeshi tin-roofed
// delta villages, river boats/launches, and the Bengal Grand Tour aerial ring route.
import * as THREE from 'three/webgpu'
import { AIRPORT, villages, height, riverX, riverHalfWidth, coastZ } from './map.js'

// Deterministic PRNG for procedural asphalt aggregate & monsoon rain puddles
function makeRng(seed = 24681357) {
  let s = seed >>> 0
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
}

function makeRunwayMaps() {
  const W = 512, H = 2048
  const colC = document.createElement('canvas'); colC.width = W; colC.height = H
  const rghC = document.createElement('canvas'); rghC.width = W; rghC.height = H
  const bmpC = document.createElement('canvas'); bmpC.width = W; bmpC.height = H
  const g = colC.getContext('2d')
  const gr = rghC.getContext('2d')
  const gb = bmpC.getContext('2d')
  const rng = makeRng(8082026)

  // 1. Base weathered asphalt color, dry aggregate roughness (~0.84 = #d6d6d6), neutral bump (#808080)
  g.fillStyle = '#262a30'
  g.fillRect(0, 0, W, H)
  gr.fillStyle = '#d4d4d4'
  gr.fillRect(0, 0, W, H)
  gb.fillStyle = '#808080'
  gb.fillRect(0, 0, W, H)

  // Center wheel-track darker wear corridor
  const wearGrad = g.createLinearGradient(96, 0, 416, 0)
  wearGrad.addColorStop(0, 'rgba(18,20,24,0)')
  wearGrad.addColorStop(0.28, 'rgba(14,16,20,0.34)')
  wearGrad.addColorStop(0.5, 'rgba(20,22,27,0.18)')
  wearGrad.addColorStop(0.72, 'rgba(14,16,20,0.34)')
  wearGrad.addColorStop(1, 'rgba(18,20,24,0)')
  g.fillStyle = wearGrad
  g.fillRect(96, 0, 320, H)

  // Coarse asphalt stone aggregate + longitudinal tar expansion seams
  for (let i = 0; i < 12000; i++) {
    const x = rng() * W, y = rng() * H
    const v = 28 + ((rng() * 32) | 0)
    const w = 1.5 + rng() * 3, h = 3 + rng() * 12
    g.fillStyle = `rgba(${v},${v + 2},${v + 4},0.32)`
    g.fillRect(x, y, w, h)
    const bv = 104 + ((rng() * 48) | 0)
    gb.fillStyle = `rgb(${bv},${bv},${bv})`
    gb.fillRect(x, y, w, Math.min(4, h))
  }
  g.strokeStyle = 'rgba(12,14,17,0.55)'
  g.lineWidth = 1.6
  for (const sx of [128, 256, 384]) {
    g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx, H); g.stroke()
    gr.fillStyle = '#484848'; gr.fillRect(sx - 1, 0, 2, H) // tarred joint gloss
  }

  // 2. STRADA-style wet monsoon rain puddles & damp patches!
  // Inside puddles: asphalt darkens slightly, roughness drops to ~0.06 (#101010) for mirror sky reflection,
  // and bump map flattens to glass-smooth water (#808080)!
  for (let p = 0; p < 88; p++) {
    const px = 28 + rng() * (W - 56)
    const py = 30 + rng() * (H - 60)
    const rx = 18 + rng() * 54
    const ry = 35 + rng() * 125

    const pg = g.createRadialGradient(px, py, rx * 0.1, px, py, Math.max(rx, ry))
    pg.addColorStop(0, 'rgba(11, 14, 19, 0.42)')
    pg.addColorStop(0.7, 'rgba(14, 18, 24, 0.24)')
    pg.addColorStop(1, 'rgba(14, 18, 24, 0)')
    g.save()
    g.translate(px, py); g.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry))
    g.fillStyle = pg; g.beginPath(); g.arc(0, 0, Math.max(rx, ry), 0, Math.PI * 2); g.fill()
    g.restore()

    const rg = gr.createRadialGradient(px, py, 2, px, py, 1)
    void rg
    gr.save()
    gr.translate(px, py); gr.scale(rx, ry)
    const rGrad = gr.createRadialGradient(0, 0, 0.08, 0, 0, 1)
    rGrad.addColorStop(0, 'rgba(14, 14, 14, 0.94)')   // mirror puddle core (~0.06 roughness)
    rGrad.addColorStop(0.62, 'rgba(36, 36, 36, 0.78)') // damp wet asphalt rim (~0.18 roughness)
    rGrad.addColorStop(1, 'rgba(180, 180, 180, 0)')
    gr.fillStyle = rGrad
    gr.beginPath(); gr.arc(0, 0, 1, 0, Math.PI * 2); gr.fill()
    gr.restore()

    gb.save()
    gb.translate(px, py); gb.scale(rx * 0.85, ry * 0.85)
    gb.fillStyle = 'rgba(128,128,128,0.88)'
    gb.beginPath(); gb.arc(0, 0, 1, 0, Math.PI * 2); gb.fill()
    gb.restore()
  }

  // 3. Crisp ICAO Runway Markings (36 / 18) + yellow taxiway lead-offs
  const paint = (x, y, w, h, col = '#ebe9e1') => {
    g.fillStyle = col; g.fillRect(x, y, w, h)
    gr.fillStyle = 'rgba(140,140,140,0.45)'; gr.fillRect(x, y, w, h)
  }
  // White side edge lines
  paint(20, 22, 10, H - 44)
  paint(W - 30, 22, 10, H - 44)
  // Centerline dashes
  for (let y = 245; y < 1805; y += 62) paint(251, y, 10, 36)
  // Threshold piano keys
  for (const ty of [36, 1940]) {
    for (let k = 0; k < 10; k++) {
      if (k === 4 || k === 5) continue
      paint(52 + k * 42, ty, 24, 72)
    }
  }
  // Aiming point blocks + touchdown zone bars
  for (const ay of [320, 1645]) {
    paint(88, ay, 48, 96)
    paint(376, ay, 48, 96)
  }
  for (const ty of [215, 445, 1525, 1765]) {
    paint(102, ty, 18, 46); paint(128, ty, 18, 46)
    paint(366, ty, 18, 46); paint(392, ty, 18, 46)
  }
  // Yellow curved taxiway turnoff lines to eastern apron
  g.strokeStyle = '#ebb838'
  g.lineWidth = 5
  for (const ty of [655, 1024, 1392]) {
    g.beginPath()
    g.moveTo(256, ty - 55)
    g.quadraticCurveTo(260, ty, W, ty)
    g.stroke()
  }

  // Runway designation numbers 36 & 18
  g.fillStyle = '#eeede6'
  g.font = 'bold 74px system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText('36', 256, 1906)
  g.save()
  g.translate(256, 144)
  g.rotate(Math.PI)
  g.fillText('18', 0, 0)
  g.restore()

  // 4. Touchdown rubber tyre skid streaks over paint & asphalt
  for (let i = 0; i < 320; i++) {
    const x = 104 + rng() * 304
    const south = rng() < 0.54
    const y = (south ? 1520 : 240) + rng() * 290
    const sw = 1.8 + rng() * 3.8, sh = 32 + rng() * 105
    g.fillStyle = 'rgba(11,12,15,0.34)'
    g.fillRect(x, y, sw, sh)
  }

  const map = new THREE.CanvasTexture(colC)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8

  const roughnessMap = new THREE.CanvasTexture(rghC)
  roughnessMap.anisotropy = 4

  const bumpMap = new THREE.CanvasTexture(bmpC)
  bumpMap.anisotropy = 4

  return { map, roughnessMap, bumpMap }
}

function makeApronMaps() {
  const S = 512
  const colC = document.createElement('canvas'); colC.width = colC.height = S
  const rghC = document.createElement('canvas'); rghC.width = rghC.height = S
  const g = colC.getContext('2d')
  const gr = rghC.getContext('2d')
  const rng = makeRng(515199)

  g.fillStyle = '#3b4149'; g.fillRect(0, 0, S, S)
  gr.fillStyle = '#cccccc'; gr.fillRect(0, 0, S, S)

  // Concrete expansion grid slabs
  g.strokeStyle = 'rgba(20,23,28,0.55)'; g.lineWidth = 2
  for (let k = 0; k <= S; k += 64) {
    g.beginPath(); g.moveTo(k, 0); g.lineTo(k, S); g.stroke()
    g.beginPath(); g.moveTo(0, k); g.lineTo(S, k); g.stroke()
  }
  for (let i = 0; i < 4500; i++) {
    const v = 46 + ((rng() * 26) | 0)
    g.fillStyle = `rgba(${v},${v + 2},${v + 4},0.25)`
    g.fillRect(rng() * S, rng() * S, 2 + rng() * 3, 2 + rng() * 3)
  }
  // Rain puddles across concrete apron
  for (let p = 0; p < 24; p++) {
    const px = rng() * S, py = rng() * S, r = 24 + rng() * 64
    const pg = g.createRadialGradient(px, py, 2, px, py, r)
    pg.addColorStop(0, 'rgba(18,22,28,0.36)')
    pg.addColorStop(1, 'rgba(18,22,28,0)')
    g.fillStyle = pg; g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill()

    const rg = gr.createRadialGradient(px, py, 2, px, py, r)
    rg.addColorStop(0, 'rgba(16,16,16,0.92)')
    rg.addColorStop(0.7, 'rgba(42,42,42,0.68)')
    rg.addColorStop(1, 'rgba(200,200,200,0)')
    gr.fillStyle = rg; gr.beginPath(); gr.arc(px, py, r, 0, Math.PI * 2); gr.fill()
  }

  const map = new THREE.CanvasTexture(colC)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(4, 14)
  map.anisotropy = 8

  const roughnessMap = new THREE.CanvasTexture(rghC)
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping
  roughnessMap.repeat.set(4, 14)
  return { map, roughnessMap }
}

export function createStructures({ scene }) {
  const group = new THREE.Group()
  group.name = 'structures'
  scene.add(group)

  const rw = AIRPORT.runway
  const y0 = AIRPORT.elev

  // ---------------- Runway, Taxiways & Apron (Wet Puddle Reflective PBR) ----------------
  const rwMaps = makeRunwayMaps()
  const rwGeo = new THREE.PlaneGeometry(rw.width, rw.length)
  rwGeo.rotateX(-Math.PI / 2)
  const rwMat = new THREE.MeshStandardMaterial({
    map: rwMaps.map,
    roughnessMap: rwMaps.roughnessMap,
    bumpMap: rwMaps.bumpMap,
    bumpScale: 0.014,
    roughness: 1.0,
    metalness: 0.06,
    envMapIntensity: 1.35,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const rwMesh = new THREE.Mesh(rwGeo, rwMat)
  rwMesh.position.set(rw.x, y0 + 0.07, rw.z)
  rwMesh.receiveShadow = true
  group.add(rwMesh)

  const apMaps = makeApronMaps()
  const apronMat = new THREE.MeshStandardMaterial({
    map: apMaps.map,
    roughnessMap: apMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.05,
    envMapIntensity: 1.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const ap = AIRPORT.apron
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(ap.w, ap.l).rotateX(-Math.PI / 2), apronMat)
  apron.position.set(ap.x, y0 + 0.05, ap.z)
  apron.receiveShadow = true
  group.add(apron)

  for (const tz of [-350, 0, 350]) {
    const tw = new THREE.Mesh(new THREE.PlaneGeometry(ap.x - rw.x, 26).rotateX(-Math.PI / 2), apronMat)
    tw.position.set((rw.x + ap.x) * 0.5, y0 + 0.055, rw.z + tz)
    tw.receiveShadow = true
    group.add(tw)
  }

  // Runway distance-remaining marker boards along western shoulder (roadside detail!)
  const signPostMat = new THREE.MeshStandardMaterial({ color: 0x20242a, roughness: 0.6, metalness: 0.4 })
  const signFaceMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.35 })
  for (let i = 1; i <= 8; i++) {
    const sz = rw.z + rw.length * 0.5 - i * 310
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.45, 2.2), signFaceMat)
    board.position.set(rw.x - rw.width * 0.5 - 7.5, y0 + 1.15, sz)
    board.castShadow = true
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 6), signPostMat)
    post.position.set(rw.x - rw.width * 0.5 - 7.5, y0 + 0.55, sz)
    group.add(board, post)
  }

  // ---------------- Terminal, ATC Tower & Arched Hangars ----------------
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.52, metalness: 0.12 })
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e4c63, roughness: 0.32, metalness: 0.48 })
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1a3b56, roughness: 0.08, metalness: 0.75, emissive: 0x0, emissiveIntensity: 1,
  })
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x74818f, roughness: 0.38, metalness: 0.68 })
  const redWhiteMat = new THREE.MeshStandardMaterial({ color: 0xd43525, roughness: 0.45 })

  const termX = ap.x + 158, termZ = ap.z - 40
  const termBody = new THREE.Mesh(new THREE.BoxGeometry(58, 15, 230), wallMat)
  termBody.position.set(termX, y0 + 7.5, termZ)
  termBody.castShadow = termBody.receiveShadow = true
  group.add(termBody)

  const termGlass = new THREE.Mesh(new THREE.BoxGeometry(60, 9.5, 216), glassMat)
  termGlass.position.set(termX - 1.2, y0 + 6.8, termZ)
  group.add(termGlass)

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
  wsPole.position.set(rw.x + 44, y0 + 4, rw.z + 980)
  wsPole.castShadow = true
  group.add(wsPole)
  const wsPivot = new THREE.Group()
  wsPivot.position.set(rw.x + 44, y0 + 7.8, rw.z + 980)
  group.add(wsPivot)
  const wsCone = new THREE.Mesh(new THREE.ConeGeometry(0.75, 4.2, 10, 1, true), redWhiteMat)
  wsCone.rotation.z = -Math.PI / 2
  wsCone.position.x = 2.2
  wsPivot.add(wsCone)

  // ---------------- Runway Edge Lights, PAPI & Approach Rabbit Strobes ----------------
  const edgeCount = 92
  const edgeGeo = new THREE.SphereGeometry(0.32, 6, 6)
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xffeec2 })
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

  const papiMeshes = []
  const papiZ = rw.z + rw.length * 0.5 - 310
  const papiBoxGeo = new THREE.BoxGeometry(0.65, 0.32, 0.55)
  for (let i = 0; i < 4; i++) {
    const px = rw.x - rw.width * 0.5 - 10 - i * 3.8
    const box = new THREE.Mesh(papiBoxGeo, signPostMat)
    box.position.set(px, y0 + 0.42, papiZ)
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.20, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    m.position.set(px, y0 + 0.44, papiZ + 0.26)
    group.add(box, m)
    papiMeshes.push(m)
  }

  const rabbits = []
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), new THREE.MeshBasicMaterial({ color: 0xd8f4ff }))
    const rz = rw.z + rw.length * 0.5 + 55 + i * 55
    m.position.set(rw.x, Math.max(height(rw.x, rz), 0) + 0.75, rz)
    group.add(m)
    rabbits.push(m)
  }

  // ---------------- Bangladeshi Tin-Roofed Delta Villages ----------------
  const vList = villages()
  const houseWalls = []
  const houseRoofs = []
  let seed = 918273
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }

  for (const v of vList) {
    const count = 22 + ((rnd() * 20) | 0)
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2
      const r = 18 + Math.sqrt(rnd()) * (v.r * 0.92)
      const hx = v.x + Math.cos(a) * r
      const hz = v.z + Math.sin(a) * r
      const hy = height(hx, hz)
      if (hy < 1.3) continue
      const w = 13 + rnd() * 11
      const d = 10 + rnd() * 8
      const h = 6.5 + rnd() * 3.5
      const yaw = a + (rnd() - 0.5) * 1.2
      const tint = rnd()
      houseWalls.push({ x: hx, y: hy, z: hz, w, h, d, yaw, tint })
      houseRoofs.push({ x: hx, y: hy + h, z: hz, w: w * 1.14, h: 1.35 + rnd() * 0.65, d: d * 1.16, yaw, tint })
    }
  }

  const hWallGeo = new THREE.BoxGeometry(1, 1, 1)
  hWallGeo.translate(0, 0.5, 0)
  const hWallMat = new THREE.MeshStandardMaterial({ color: 0xccbca0, roughness: 0.86, emissive: 0x0 })
  const wallInst = new THREE.InstancedMesh(hWallGeo, hWallMat, Math.max(1, houseWalls.length))
  wallInst.castShadow = wallInst.receiveShadow = true
  const col = new THREE.Color()
  houseWalls.forEach((h, i) => {
    dummy.position.set(h.x, h.y - 0.25, h.z)
    dummy.rotation.set(0, h.yaw, 0)
    dummy.scale.set(h.w, h.h + 0.25, h.d)
    dummy.updateMatrix()
    wallInst.setMatrixAt(i, dummy.matrix)
    col.setHSL(0.08 + h.tint * 0.04, 0.22 + h.tint * 0.16, 0.46 + (h.tint % 0.26))
    wallInst.setColorAt(i, col)
  })
  wallInst.instanceMatrix.needsUpdate = true
  if (wallInst.instanceColor) wallInst.instanceColor.needsUpdate = true
  group.add(wallInst)

  const roofGeo = new THREE.ConeGeometry(0.76, 1, 4)
  roofGeo.rotateY(Math.PI / 4)
  roofGeo.translate(0, 0.5, 0)
  const hRoofMat = new THREE.MeshStandardMaterial({ color: 0xb4bec8, roughness: 0.34, metalness: 0.58 })
  const roofInst = new THREE.InstancedMesh(roofGeo, hRoofMat, Math.max(1, houseRoofs.length))
  roofInst.castShadow = roofInst.receiveShadow = true
  houseRoofs.forEach((h, i) => {
    dummy.position.set(h.x, h.y, h.z)
    dummy.rotation.set(0, h.yaw, 0)
    dummy.scale.set(h.w, h.h, h.d)
    dummy.updateMatrix()
    roofInst.setMatrixAt(i, dummy.matrix)
    if (h.tint < 0.48) col.setRGB(0.64, 0.69, 0.74)
    else if (h.tint < 0.78) col.setRGB(0.52, 0.25, 0.17)
    else col.setRGB(0.18, 0.40, 0.30)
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
  const boatHullMat = new THREE.MeshStandardMaterial({ color: 0x352215, roughness: 0.72 })
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xbf7232, roughness: 0.78 })
  const launchMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f5, roughness: 0.46 })
  const launchTrimMat = new THREE.MeshStandardMaterial({ color: 0x17629a, roughness: 0.42 })

  for (let i = 0; i < 42; i++) {
    const isLaunch = i % 6 === 0
    const b = new THREE.Group()
    if (isLaunch) {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(32, 3.2, 8.2), launchTrimMat)
      hull.position.y = 0.8
      const deck1 = new THREE.Mesh(new THREE.BoxGeometry(26, 3.0, 7.4), launchMat)
      deck1.position.y = 3.6
      const deck2 = new THREE.Mesh(new THREE.BoxGeometry(20, 2.6, 6.6), launchMat)
      deck2.position.set(-1, 6.2, 0)
      hull.castShadow = deck1.castShadow = deck2.castShadow = true
      b.add(hull, deck1, deck2)
    } else {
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

  // ---------------- Monumental Meghna / Padma Golden Suspension Bridge ----------------
  {
    const bz = 4950
    const cx = riverX(bz)
    const halfW = riverHalfWidth(bz)
    const totalLen = halfW * 2 + 420
    const mainSpan = Math.min(980, halfW * 1.28)
    const sideSpan = (totalLen - mainSpan) * 0.5
    const deckY = 48.0    // 48 m navigation/barnstorming clearance above river waves!
    const towerTopY = 156.0
    const deckW = 24.0
    const cabZ = 10.6

    const bridgeGroup = new THREE.Group()
    bridgeGroup.name = 'meghnaSuspensionBridge'
    group.add(bridgeGroup)

    const pylonMat = new THREE.MeshStandardMaterial({ color: 0xc9623b, roughness: 0.42, metalness: 0.46 })
    const pierMat = new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: 0.82, metalness: 0.06 })
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x38424d, roughness: 0.48, metalness: 0.72 })
    const cableMat = new THREE.MeshStandardMaterial({ color: 0xd8c39e, roughness: 0.34, metalness: 0.82 })
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x262a31, roughness: 0.62, metalness: 0.10 })

    // Highway box-girder steel deck + asphalt roadway + approach embankments
    const deckBeam = new THREE.Mesh(new THREE.BoxGeometry(totalLen, 3.6, deckW + 2.4), trussMat)
    deckBeam.position.set(cx, deckY - 1.9, bz)
    deckBeam.castShadow = deckBeam.receiveShadow = true
    bridgeGroup.add(deckBeam)

    const roadDeck = new THREE.Mesh(new THREE.BoxGeometry(totalLen, 0.55, deckW - 1.6), roadMat)
    roadDeck.position.set(cx, deckY + 0.15, bz)
    roadDeck.receiveShadow = true
    bridgeGroup.add(roadDeck)

    // Approach viaduct piers on both banks
    for (const side of [-1, 1]) {
      for (let p = 1; p <= 3; p++) {
        const px = cx + side * (mainSpan * 0.5 + (sideSpan * p) / 3.4)
        const gy = Math.min(deckY - 4, height(px, bz) - 2)
        const ph = Math.max(8, deckY - 2 - gy)
        const pier = new THREE.Mesh(new THREE.BoxGeometry(7.5, ph, 18), pierMat)
        pier.position.set(px, gy + ph * 0.5, bz)
        pier.castShadow = pier.receiveShadow = true
        bridgeGroup.add(pier)
      }
    }

    // Twin 156m Golden-Gate / Padma style H-Pylons with deep river caissons & red aviation beacons
    for (const side of [-1, 1]) {
      const tx = cx + side * (mainSpan * 0.5)
      const caisson = new THREE.Mesh(new THREE.BoxGeometry(22, 34, 34), pierMat)
      caisson.position.set(tx, -8, bz)
      caisson.receiveShadow = true
      bridgeGroup.add(caisson)

      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(6.8, towerTopY - 6, 6.4), pylonMat)
        leg.position.set(tx, (towerTopY + 6) * 0.5, bz + sz * cabZ)
        leg.castShadow = leg.receiveShadow = true
        bridgeGroup.add(leg)
      }
      for (const by of [deckY - 5, 86, 122, towerTopY - 7]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(5.6, 5.2, cabZ * 2 + 5), pylonMat)
        brace.position.set(tx, by, bz)
        brace.castShadow = true
        bridgeGroup.add(brace)
      }
      const warn = new THREE.Mesh(new THREE.SphereGeometry(1.15, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3820 }))
      warn.position.set(tx, towerTopY + 2.2, bz)
      bridgeGroup.add(warn)
    }

    // Sweeping parabolic main suspension cables + vertical suspender hangers
    const cableSagY = deckY + 7.5
    const hangerPositions = []
    for (const sz of [-1, 1]) {
      const pts = []
      const N = 44
      const xStart = cx - totalLen * 0.5
      const xLeftT = cx - mainSpan * 0.5
      const xRightT = cx + mainSpan * 0.5
      const xEnd = cx + totalLen * 0.5
      for (let i = 0; i <= N; i++) {
        const x = xStart + (i / N) * totalLen
        let cy
        if (x < xLeftT) {
          const u = (x - xStart) / Math.max(1, xLeftT - xStart)
          cy = deckY + 3.0 + (towerTopY - (deckY + 3.0)) * (u * u * 0.65 + u * 0.35)
        } else if (x <= xRightT) {
          const u = ((x - cx) / (mainSpan * 0.5)) // -1..1
          cy = cableSagY + (towerTopY - cableSagY) * (u * u)
        } else {
          const u = 1 - (x - xRightT) / Math.max(1, xEnd - xRightT)
          cy = deckY + 3.0 + (towerTopY - (deckY + 3.0)) * (u * u * 0.65 + u * 0.35)
        }
        pts.push(new THREE.Vector3(x, cy, bz + sz * cabZ))
        if (i > 1 && i < N - 1) hangerPositions.push({ x, topY: cy, z: bz + sz * cabZ })
      }
      const curve = new THREE.CatmullRomCurve3(pts)
      const mainCable = new THREE.Mesh(new THREE.TubeGeometry(curve, 56, 0.82, 8, false), cableMat)
      mainCable.castShadow = true
      bridgeGroup.add(mainCable)
    }

    const hangerGeo = new THREE.CylinderGeometry(0.18, 0.18, 1, 5)
    const hangerInst = new THREE.InstancedMesh(hangerGeo, cableMat, hangerPositions.length)
    hangerPositions.forEach((hp, idx) => {
      const hLen = Math.max(1, hp.topY - deckY)
      dummy.position.set(hp.x, deckY + hLen * 0.5, hp.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, hLen, 1)
      dummy.updateMatrix()
      hangerInst.setMatrixAt(idx, dummy.matrix)
    })
    hangerInst.instanceMatrix.needsUpdate = true
    bridgeGroup.add(hangerInst)

    // Warm golden bridge deck highway lamps
    const lampCount = 38
    const lampInst = new THREE.InstancedMesh(edgeGeo, new THREE.MeshBasicMaterial({ color: 0xffd584 }), lampCount * 2)
    for (let i = 0; i < lampCount; i++) {
      const lx = cx - totalLen * 0.48 + (i / (lampCount - 1)) * totalLen * 0.96
      for (let s = 0; s < 2; s++) {
        dummy.position.set(lx, deckY + 4.2, bz + (s ? 1 : -1) * (deckW * 0.46))
        dummy.scale.setScalar(1.8)
        dummy.updateMatrix()
        lampInst.setMatrixAt(i * 2 + s, dummy.matrix)
      }
    }
    dummy.scale.setScalar(1)
    lampInst.instanceMatrix.needsUpdate = true
    bridgeGroup.add(lampInst)
  }

  // ---------------- Bengal Grand Tour Ring Route ----------------
  const gateCoords = [
    [2600, 95, -5600],
    [400, 130, -6800],
    [-1600, 110, -3200],
    [-5800, 125, 2800],
    [-8800, 95, 5800],
    [riverX(4950), 92, 4950],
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
    radarDish.rotation.y = time * 1.4
    beaconOrb.scale.setScalar(0.85 + 0.35 * Math.sin(time * 7.5))
    wsPivot.rotation.y = Math.sin(time * 0.45) * 0.25
    wsCone.rotation.x = Math.sin(time * 3.8) * 0.08

    glassMat.emissive.setRGB(isNight ? 0.38 : 0.02, isNight ? 0.52 : 0.04, isNight ? 0.68 : 0.06)
    hWallMat.emissive.setRGB(isNight ? 0.16 : 0, isNight ? 0.11 : 0, isNight ? 0.04 : 0)
    edgeLights.visible = true
    const rabbitIdx = Math.floor((time * 12) % (rabbits.length + 3))
    rabbits.forEach((r, idx) => {
      const hot = (rabbits.length - 1 - idx) === rabbitIdx
      r.scale.setScalar(hot ? 1.7 : 0.7)
      r.material.color.setHex(hot ? 0xffffff : (isNight ? 0x66aacc : 0x446677))
    })

    const dz = planePos.z - papiZ
    const dx = planePos.x - rw.x
    const dist = Math.max(1, Math.hypot(dx, dz))
    const gsDeg = THREE.MathUtils.radToDeg(Math.atan2(planePos.y - y0, dist))
    const thresholds = [2.5, 2.85, 3.15, 3.5]
    for (let i = 0; i < 4; i++) {
      papiMeshes[i].material.color.setHex(gsDeg > thresholds[i] ? 0xfff8ee : 0xff2418)
    }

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
