// Bengal Delta Twin-Engine Supersonic Fighter Jet (S2-FJ7) + Tactical Wingman Formation:
// - 52-segment super-ellipse chined fuselage loft with blended LERX strakes, dorsal spine & twin engine nacelles
// - Worn-metal PBR roughnessMap + riveted panel-seam bumpMap (airflow streaks, weathered gunmetal & titanium sheen)
// - True NACA-64A supersonic airfoil-lofted wings, articulated canards, elevons & twin outward-canted tails
// - Sculpted Diverterless Supersonic Intakes (DSI) with recessed ducts & titanium compressor fan blades
// - Golden-ITO bubble canopy, Martin-Baker ejection seat, 3D helmeted pilot with gold visor & holographic HUD
// - TWIN 14-petal articulated titanium exhaust nozzles + TWIN HDR blazing golden-orange shock-diamond afterburners
// - Underwing missiles + external tanks + wingtip AIM-9X missiles, retractable oleo gear & 2 AI Formation Wingmen!
import * as THREE from 'three/webgpu'
import { batchStaticMeshes } from '../core/batch.js'

const { sin, cos, PI, abs, max, min, sqrt, pow, sign } = Math
const TAU = PI * 2

function makeRng(seed = 70719) {
  let s = seed >>> 0
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
}

function makeCanvas(w, h, draw) {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  return c
}

function createJetWornMetalTextures() {
  const rng = makeRng(90421)
  const bumpCanvas = makeCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h)
    g.strokeStyle = '#505050'; g.lineWidth = 1.5
    for (let y = 32; y < h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke() }
    for (let x = 48; x < w; x += 96) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke() }
    g.strokeStyle = '#5e5e5e'; g.lineWidth = 1.2
    g.strokeRect(84, 92, 58, 36); g.strokeRect(278, 220, 74, 42); g.strokeRect(160, 358, 86, 44)
    g.fillStyle = '#9e9e9e'
    for (let y = 32; y < h; y += 64) {
      for (let x = 8; x < w; x += 12) {
        g.fillRect(x, y - 4, 1.8, 1.8); g.fillRect(x, y + 3, 1.8, 1.8)
      }
    }
  })

  // Worn-metal roughness + albedo maps (burnished panel seams, airflow wear streaks & tactical gunmetal patina)
  const roughCanvas = makeCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#5c5c5c'; g.fillRect(0, 0, w, h) // base ~0.36 satin metallic roughness
    // Subtle panel-to-panel metallurgy variation
    for (let py = 0; py < h; py += 64) {
      for (let px = 0; px < w; px += 96) {
        const v = 76 + ((rng() * 42) | 0)
        g.fillStyle = `rgb(${v},${v},${v})`
        g.fillRect(px + 2, py + 2, 92, 60)
      }
    }
    // Burnished bare-metal edge polish along panel seams (lower roughness = bright golden-hour specular rim!)
    g.strokeStyle = '#2d2d2d'; g.lineWidth = 4.5
    for (let y = 32; y < h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke() }
    for (let x = 48; x < w; x += 96) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke() }
    // High-speed supersonic airflow streaks & operational weathering
    for (let i = 0; i < 420; i++) {
      const x = rng() * w, y = rng() * h
      const len = 18 + rng() * 85
      const v = rng() > 0.45 ? 118 + ((rng() * 45) | 0) : 34 + ((rng() * 24) | 0)
      g.fillStyle = `rgba(${v},${v},${v},0.22)`
      g.fillRect(x, y, 1.5 + rng() * 2.5, len)
    }
  })

  const albedoCanvas = makeCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#c8d2dc'; g.fillRect(0, 0, w, h)
    for (let py = 0; py < h; py += 64) {
      for (let px = 0; px < w; px += 96) {
        const d = ((rng() - 0.5) * 16) | 0
        g.fillStyle = `rgb(${196 + d},${206 + d},${216 + d})`
        g.fillRect(px + 1, py + 1, 94, 62)
      }
    }
    // Subtle dark panel-line pre-shading & oil/exhaust airflow streaking
    g.strokeStyle = 'rgba(42, 50, 60, 0.34)'; g.lineWidth = 3.2
    for (let y = 32; y < h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke() }
    for (let x = 48; x < w; x += 96) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke() }
    for (let i = 0; i < 280; i++) {
      const x = rng() * w, y = rng() * h
      g.fillStyle = rng() > 0.35 ? 'rgba(38,44,52,0.09)' : 'rgba(238,244,250,0.12)'
      g.fillRect(x, y, 1.6 + rng() * 2.2, 22 + rng() * 74)
    }
  })

  if (!bumpCanvas) return { bump: null, rough: null, albedo: null }
  const bump = new THREE.CanvasTexture(bumpCanvas)
  const rough = new THREE.CanvasTexture(roughCanvas)
  const albedo = new THREE.CanvasTexture(albedoCanvas)
  albedo.colorSpace = THREE.SRGBColorSpace
  for (const t of [bump, rough, albedo]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(3, 3)
  }
  return { bump, rough, albedo }
}

function createRoundelTexture() {
  const c = makeCanvas(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h)
    g.fillStyle = '#006a4e'
    g.beginPath(); g.arc(w * 0.5, h * 0.5, 114, 0, TAU); g.fill()
    g.strokeStyle = 'rgba(220,235,245,0.45)'; g.lineWidth = 5
    g.beginPath(); g.arc(w * 0.5, h * 0.5, 114, 0, TAU); g.stroke()
    g.fillStyle = '#f42a41'
    g.beginPath(); g.arc(w * 0.47, h * 0.5, 52, 0, TAU); g.fill()
  })
  if (!c) return null
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function createTailCodeTexture(text) {
  const c = makeCanvas(512, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h)
    g.fillStyle = '#e8f1f8'
    g.font = 'italic 800 84px system-ui, sans-serif'
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(text, w / 2, h / 2 + 2)
  })
  if (!c) return null
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function createJetHudTexture() {
  const c = makeCanvas(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h)
    g.strokeStyle = 'rgba(95, 255, 176, 0.88)'; g.lineWidth = 3
    g.beginPath(); g.moveTo(42, 128); g.lineTo(98, 128); g.moveTo(158, 128); g.lineTo(214, 128); g.stroke()
    g.beginPath(); g.arc(128, 128, 16, 0, TAU); g.stroke()
    for (const dy of [-48, -24, 24, 48]) {
      g.beginPath(); g.moveTo(84, 128 + dy); g.lineTo(110, 128 + dy); g.moveTo(146, 128 + dy); g.lineTo(172, 128 + dy); g.stroke()
    }
    g.fillStyle = 'rgba(95, 255, 176, 0.92)'; g.font = 'bold 20px monospace'
    g.fillText('M1.4', 20, 46); g.fillText('ALT', 186, 46)
  })
  if (!c) return null
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function createAfterburnerGlowTexture() {
  const c = makeCanvas(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62)
    gr.addColorStop(0.0, 'rgba(255, 250, 225, 1.0)')
    gr.addColorStop(0.26, 'rgba(255, 175, 55, 0.88)')
    gr.addColorStop(0.58, 'rgba(255, 92, 14, 0.36)')
    gr.addColorStop(1.0, 'rgba(255, 60, 0, 0.0)')
    g.fillStyle = gr
    g.fillRect(0, 0, w, h)
  })
  if (!c) return null
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// Supersonic thin NACA-64A airfoil loft along span (+X)
function supersonicAirfoilLoft(sections, segAround = 26, thickRatio = 0.058) {
  const pts = [], uvs = [], idx = []
  const profile = []
  for (let j = 0; j <= segAround; j++) {
    const theta = (j * TAU) / segAround
    const xc = 0.5 * (1 + cos(theta))
    const upper = theta <= PI
    const yt = 5 * thickRatio * (0.2969 * sqrt(max(xc, 0)) - 0.126 * xc - 0.3516 * xc * xc + 0.2843 * pow(xc, 3) - 0.1015 * pow(xc, 4))
    const yc = xc < 0.45 ? 0.008 * sin((xc / 0.45) * PI * 0.5) : 0.008 * cos(((xc - 0.45) / 0.55) * PI * 0.5)
    profile.push([xc, yc + (upper ? yt : -yt), j / segAround])
  }
  const ring = profile.length
  sections.forEach(([x, chord, thick, yOff, zLE], si) => {
    for (const [xc, vy, u] of profile) {
      pts.push(x, yOff + vy * chord * thick, zLE + xc * chord)
      uvs.push(abs(x) * 0.28, u)
    }
    if (si < sections.length - 1) {
      const base = si * ring
      for (let j = 0; j < ring - 1; j++) {
        const a = base + j, b = base + j + 1
        if (sections[si + 1][0] >= sections[si][0]) {
          idx.push(a, b, a + ring, a + ring, b, b + ring)
        } else {
          idx.push(a, a + ring, b, a + ring, b + ring, b)
        }
      }
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// Chined tactical jet fuselage super-ellipse loft along Z (-Z is nose, +Z is tail nozzle)
function jetFuselageLoft(rows, seg = 48, xOffset = 0) {
  const pts = [], uvs = [], idx = []
  rows.forEach(([z, rx, ryTop, ryBot, cy, chineSharp = 2.0], ri) => {
    for (let j = 0; j <= seg; j++) {
      const a = (j * TAU) / seg
      const ca = cos(a), sa = sin(a)
      const expX = 2 / chineSharp
      const x = xOffset + rx * sign(ca) * pow(abs(ca), expX)
      const ry = sa >= 0 ? ryTop : ryBot
      const y = cy + ry * sign(sa) * pow(abs(sa), 0.88)
      pts.push(x, y, z)
      uvs.push(j / seg, (z + 6.8) / 12.0)
    }
    if (ri < rows.length - 1) {
      const ring = seg + 1, base = ri * ring
      for (let j = 0; j < seg; j++) {
        const a = base + j, b = a + 1
        idx.push(a, b, a + ring, a + ring, b, b + ring)
      }
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export function buildBengalJet(scene, craft) {
  const { bump, rough, albedo } = createJetWornMetalTextures()
  const roundelTex = createRoundelTexture()
  const codeTex = createTailCodeTexture('S2-FJ7')
  const hudTex = createJetHudTexture()
  const glowTex = createAfterburnerGlowTexture()

  // Worn-metal tactical gunmetal & weathered aerospace titanium PBR materials
  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0x9aa9b8, map: albedo, roughnessMap: rough, roughness: 0.72, metalness: 0.76,
    clearcoat: 0.42, clearcoatRoughness: 0.24, envMapIntensity: 1.65,
    bumpMap: bump, bumpScale: 0.0046, side: THREE.DoubleSide,
  })
  const upperCamoMat = new THREE.MeshPhysicalMaterial({
    color: 0x56687a, map: albedo, roughnessMap: rough, roughness: 0.76, metalness: 0.72,
    clearcoat: 0.38, clearcoatRoughness: 0.26, envMapIntensity: 1.58,
    bumpMap: bump, bumpScale: 0.0048, side: THREE.DoubleSide,
  })
  const radomeMat = new THREE.MeshPhysicalMaterial({
    color: 0x242c36, roughness: 0.34, metalness: 0.32, clearcoat: 0.55, envMapIntensity: 1.30,
  })
  const titaniumMat = new THREE.MeshPhysicalMaterial({
    color: 0x444b55, roughnessMap: rough, roughness: 0.48, metalness: 0.94,
    clearcoat: 0.52, envMapIntensity: 1.72, bumpMap: bump, bumpScale: 0.003,
  })
  const heatTitaniumMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b3842, roughnessMap: rough, roughness: 0.38, metalness: 0.96,
    clearcoat: 0.62, envMapIntensity: 1.80,
  })
  const darkDuctMat = new THREE.MeshStandardMaterial({
    color: 0x10151c, roughness: 0.58, metalness: 0.48,
  })
  const accentGreen = new THREE.MeshPhysicalMaterial({
    color: 0x0b5c46, roughnessMap: rough, roughness: 0.46, metalness: 0.48,
    clearcoat: 0.68, clearcoatRoughness: 0.14, envMapIntensity: 1.48,
    bumpMap: bump, bumpScale: 0.003,
  })
  const accentRed = new THREE.MeshPhysicalMaterial({
    color: 0xd92638, roughness: 0.24, metalness: 0.32, clearcoat: 0.85, envMapIntensity: 1.45,
  })
  const goldVisorMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9a13b, roughness: 0.06, metalness: 0.94, clearcoat: 1.0, envMapIntensity: 1.8,
  })
  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6edf5, roughness: 0.09, metalness: 0.96, clearcoat: 0.85, envMapIntensity: 1.6,
  })
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x263844, roughness: 0.04, metalness: 0.28, transparent: true, opacity: 0.38,
    clearcoat: 1.0, clearcoatRoughness: 0.025, envMapIntensity: 1.85, side: THREE.DoubleSide, depthWrite: false,
  })
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x191c21, roughness: 0.86, metalness: 0.05 })
  const missileMat = new THREE.MeshPhysicalMaterial({
    color: 0xe8eef4, roughness: 0.24, metalness: 0.38, clearcoat: 0.78, envMapIntensity: 1.38,
  })

  // Shared HDR Afterburner materials (>1.0 HDR values trigger cinematic selective bloom!)
  const flameRingMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.8, 1.35, 0.32), transparent: true, opacity: 0.92, side: THREE.DoubleSide,
  })
  const abOuterMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.45, 0.88, 0.16), transparent: true, opacity: 0.82,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  })
  const abCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.6, 2.05, 1.25), transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  })
  const shockMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 2.25, 1.85), transparent: true, opacity: 0.90,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  })
  const abHaloMat = new THREE.MeshBasicMaterial({
    map: glowTex, color: new THREE.Color(2.5, 1.15, 0.28), transparent: true, opacity: 0.86,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  })

  const ENGINE_X = 0.54 // Twin side-by-side turbofan spacing (Su-30 / F/A-18 twin-tail layout!)

  // Helper that populates a twin-engine fighter airframe (isWingman=true builds lightweight static wingman)
  function populateTwinFighter(root, { isWingman = false } = {}) {
    const add = (geo, mat, x = 0, y = 0, z = 0, parent = root, shadow = !isWingman) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y, z)
      m.castShadow = shadow
      m.receiveShadow = true
      parent.add(m)
      return m
    }

    // 1. Nose Radome & Blended Wing-Body Forward/Mid Fuselage
    add(jetFuselageLoft([
      [-6.82, 0.015, 0.015, 0.015, -0.14, 2.0],
      [-6.25, 0.16,  0.14,  0.13,  -0.13, 2.15],
      [-5.45, 0.36,  0.30,  0.26,  -0.10, 2.35],
      [-4.65, 0.52,  0.42,  0.35,  -0.06, 2.50],
      [-4.12, 0.61,  0.48,  0.39,  -0.03, 2.55],
    ], isWingman ? 24 : 44), radomeMat)

    const pitot = add(new THREE.CylinderGeometry(0.008, 0.022, 0.62, 8), chromeMat, 0, -0.14, -7.08)
    pitot.rotation.x = -PI / 2

    add(jetFuselageLoft([
      [-4.12, 0.61, 0.48, 0.39, -0.03, 2.55],
      [-3.15, 0.72, 0.52, 0.43,  0.00, 2.65],
      [-2.05, 0.84, 0.50, 0.45,  0.01, 2.75],
      [-0.95, 1.14, 0.56, 0.46,  0.02, 2.85],
      [ 0.45, 1.28, 0.60, 0.45,  0.03, 2.80],
      [ 1.95, 1.26, 0.56, 0.42,  0.04, 2.75],
      [ 3.25, 1.18, 0.48, 0.38,  0.04, 2.70],
      [ 4.22, 1.04, 0.38, 0.32,  0.03, 2.60],
    ], isWingman ? 26 : 48), hullMat)

    // Upper gunmetal dorsal spine + central tail stinger between twin engine nozzles
    add(jetFuselageLoft([
      [-1.15, 0.44, 0.24, 0.04, 0.48, 2.1],
      [ 0.35, 0.54, 0.28, 0.05, 0.50, 2.1],
      [ 2.25, 0.48, 0.24, 0.05, 0.48, 2.1],
      [ 4.05, 0.24, 0.16, 0.10, 0.22, 2.0],
      [ 5.22, 0.11, 0.09, 0.07, 0.08, 2.0],
    ], isWingman ? 18 : 30), upperCamoMat)

    add(jetFuselageLoft([
      [-0.95, 0.20, 0.06, 0.01, 0.71, 2.0],
      [ 1.50, 0.22, 0.07, 0.01, 0.73, 2.0],
      [ 3.55, 0.15, 0.05, 0.01, 0.58, 2.0],
    ], 16), accentGreen)

    // Twin sculpted side-by-side rear engine nacelles & heat-blued titanium shrouds (x = ±0.54)
    for (const s of [-1, 1]) {
      add(jetFuselageLoft([
        [1.55, 0.52, 0.44, 0.42, 0.02, 2.15],
        [2.95, 0.54, 0.48, 0.46, 0.03, 2.05],
        [4.28, 0.51, 0.48, 0.47, 0.03, 2.00],
      ], isWingman ? 18 : 28, s * ENGINE_X), upperCamoMat)

      const shroudGeo = new THREE.CylinderGeometry(0.45, 0.50, 0.76, isWingman ? 16 : 24, 1, true)
      shroudGeo.rotateX(PI / 2)
      add(shroudGeo, heatTitaniumMat, s * ENGINE_X, 0.03, 4.64)
    }

    // 2. Twin DSI Supersonic Intakes & LERX Strakes
    for (const s of [-1, 1]) {
      const dsiGroup = new THREE.Group()
      dsiGroup.scale.x = s
      root.add(dsiGroup)

      const nacelle = supersonicAirfoilLoft([
        [0.64, 3.85, 1.45, -0.14, -1.15],
        [1.20, 3.55, 1.35, -0.15, -0.88],
        [1.38, 3.10, 0.92, -0.14, -0.58],
      ], isWingman ? 14 : 22, 0.14)
      add(nacelle, hullMat, 0, 0, 0, dsiGroup)

      const mouth = add(new THREE.CylinderGeometry(0.32, 0.36, 0.65, isWingman ? 12 : 18), darkDuctMat, 0.98, -0.14, -0.86, dsiGroup)
      mouth.rotation.x = PI / 2
      mouth.scale.set(1.05, 1.0, 0.88)
      if (!isWingman) {
        const cone = add(new THREE.ConeGeometry(0.10, 0.28, 12), chromeMat, 0.98, -0.14, -0.68, dsiGroup)
        cone.rotation.x = -PI / 2
        for (let b = 0; b < 10; b++) {
          const bl = add(new THREE.BoxGeometry(0.28, 0.04, 0.015), titaniumMat, 0.98, -0.14, -0.62, dsiGroup, false)
          bl.rotation.z = (b / 10) * PI
        }
      }

      const lerx = supersonicAirfoilLoft([
        [0.58, 2.55, 0.85, 0.07, -2.50],
        [1.08, 1.95, 0.80, 0.05, -1.35],
        [1.46, 1.55, 0.78, 0.03, -0.65],
      ], isWingman ? 12 : 18, 0.048)
      add(lerx, upperCamoMat, 0, 0, 0, dsiGroup)
    }

    // 3. Bubble Canopy & Pilot
    if (!isWingman) {
      const cockpit = new THREE.Group()
      root.add(cockpit)
      add(new THREE.BoxGeometry(0.68, 0.26, 0.78), darkDuctMat, 0, 0.30, -3.02, cockpit, false)
      const hudGlassMat = new THREE.MeshBasicMaterial({
        map: hudTex, color: 0x6dffbe, transparent: true, opacity: hudTex ? 0.85 : 0.34,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      })
      const hudGlass = add(new THREE.PlaneGeometry(0.24, 0.21), hudGlassMat, 0, 0.56, -2.84, cockpit, false)
      hudGlass.rotation.x = -0.52

      const seat = new THREE.Group()
      seat.position.set(0, 0.14, -2.06)
      seat.rotation.x = 0.32
      cockpit.add(seat)
      add(new THREE.BoxGeometry(0.46, 0.78, 0.14), darkDuctMat, 0, 0.36, 0, seat, false)
      add(new THREE.BoxGeometry(0.32, 0.24, 0.18), titaniumMat, 0, 0.82, -0.02, seat, false)
      const loop = add(new THREE.TorusGeometry(0.045, 0.012, 8, 16), new THREE.MeshStandardMaterial({ color: 0xf5c400, roughness: 0.4 }), 0, 0.97, -0.04, seat, false)
      loop.rotation.y = PI / 2

      add(new THREE.CylinderGeometry(0.18, 0.23, 0.48, 14), accentGreen, 0, 0.36, -2.14, cockpit, false)
      const helmet = add(new THREE.SphereGeometry(0.155, 18, 14), missileMat, 0, 0.69, -2.16, cockpit, false)
      helmet.scale.set(0.94, 1.04, 1.08)
      const visor = add(new THREE.SphereGeometry(0.159, 16, 12, 0, PI, 0.28, 1.15), goldVisorMat, 0, 0.70, -2.18, cockpit, false)
      visor.rotation.x = -PI / 2
      visor.rotation.z = PI
    }

    const canopyGeo = jetFuselageLoft([
      [-3.72, 0.16, 0.05, 0.01, 0.38, 2.0],
      [-3.25, 0.42, 0.28, 0.04, 0.42, 2.1],
      [-2.50, 0.52, 0.46, 0.06, 0.44, 2.15],
      [-1.75, 0.50, 0.44, 0.06, 0.45, 2.15],
      [-1.02, 0.40, 0.24, 0.04, 0.48, 2.1],
      [-0.55, 0.22, 0.08, 0.02, 0.52, 2.0],
    ], isWingman ? 20 : 34)
    add(canopyGeo, isWingman ? goldVisorMat : canopyMat, 0, 0, 0, root, false)
    const bow = add(new THREE.TorusGeometry(0.49, 0.024, 8, 24, PI), darkDuctMat, 0, 0.44, -2.72)
    bow.rotation.x = -0.24

    // 4. Swept Supersonic Wings, Underwing Missiles & Wingtip Launchers
    const elevons = []
    const wingLights = []
    for (const s of [-1, 1]) {
      const wGroup = new THREE.Group()
      wGroup.scale.x = s
      root.add(wGroup)

      const wingGeo = supersonicAirfoilLoft([
        [1.18, 4.18, 1.05,  0.02, -0.82],
        [2.38, 3.25, 0.98,  0.00,  0.14],
        [3.78, 2.16, 0.92, -0.02,  1.18],
        [5.12, 1.12, 0.85, -0.04,  2.14],
      ], isWingman ? 16 : 26, 0.056)
      add(wingGeo, hullMat, 0, 0, 0, wGroup)

      const slatGeo = supersonicAirfoilLoft([
        [1.22, 0.48, 0.92,  0.022, -0.83],
        [5.10, 0.24, 0.85, -0.038,  2.13],
      ], 12, 0.06)
      add(slatGeo, upperCamoMat, 0, 0, 0, wGroup)

      // Inboard pylon + supersonic drop tank
      add(new THREE.BoxGeometry(0.06, 0.26, 1.35), upperCamoMat, 2.42, -0.15, 1.42, wGroup)
      const pod = add(new THREE.CylinderGeometry(0.14, 0.14, 2.45, 14), hullMat, 2.42, -0.30, 1.40, wGroup)
      pod.rotation.x = PI / 2
      const podNose = add(new THREE.ConeGeometry(0.14, 0.58, 14), titaniumMat, 2.42, -0.30, -0.11, wGroup)
      podNose.rotation.x = -PI / 2
      const podTail = add(new THREE.ConeGeometry(0.14, 0.65, 14), titaniumMat, 2.42, -0.30, 2.94, wGroup)
      podTail.rotation.x = PI / 2

      // Mid-wing BVR tactical missile pylon (x = 3.68)
      add(new THREE.BoxGeometry(0.05, 0.22, 1.05), titaniumMat, 3.68, -0.13, 1.92, wGroup)
      const bvr = add(new THREE.CylinderGeometry(0.068, 0.068, 2.65, 12), missileMat, 3.68, -0.27, 1.88, wGroup)
      bvr.rotation.x = PI / 2
      const bvrNose = add(new THREE.ConeGeometry(0.068, 0.42, 12), radomeMat, 3.68, -0.27, 0.35, wGroup)
      bvrNose.rotation.x = -PI / 2

      // Wingtip launcher rail + AIM-9X missile
      add(new THREE.BoxGeometry(0.08, 0.11, 2.05), titaniumMat, 5.18, -0.04, 2.55, wGroup)
      const mBody = add(new THREE.CylinderGeometry(0.058, 0.058, 2.35, 12), missileMat, 5.26, -0.04, 2.42, wGroup)
      mBody.rotation.x = PI / 2
      add(new THREE.SphereGeometry(0.058, 10, 8), radomeMat, 5.26, -0.04, 1.24, wGroup)
      const mBand = add(new THREE.CylinderGeometry(0.061, 0.061, 0.16, 12), accentRed, 5.26, -0.04, 1.72, wGroup)
      mBand.rotation.x = PI / 2
      if (!isWingman) {
        for (const fa of [PI * 0.25, PI * 0.75]) {
          const fin = add(new THREE.BoxGeometry(0.28, 0.014, 0.22), titaniumMat, 5.26, -0.04, 1.56, wGroup)
          fin.rotation.z = fa
          const aftFin = add(new THREE.BoxGeometry(0.34, 0.016, 0.30), titaniumMat, 5.26, -0.04, 3.42, wGroup)
          aftFin.rotation.z = fa
        }
      }

      if (roundelTex && !isWingman) {
        const rnd = add(
          new THREE.PlaneGeometry(0.96, 0.96),
          new THREE.MeshBasicMaterial({ map: roundelTex, transparent: true, alphaTest: 0.15, polygonOffset: true, polygonOffsetFactor: -2 }),
          s * 3.05, 0.062, 1.65, root, false,
        )
        rnd.rotation.x = -PI / 2
      }

      if (!isWingman) {
        const ePiv = new THREE.Group()
        ePiv.position.set(s * 3.08, -0.01, 3.14)
        root.add(ePiv)
        const elevGeo = s < 0
          ? supersonicAirfoilLoft([[-1.58, 0.44, 0.85, 0, 0.05], [1.58, 0.56, 0.9, 0, 0.0]], 14, 0.065)
          : supersonicAirfoilLoft([[-1.58, 0.56, 0.9, 0, 0.0], [1.58, 0.44, 0.85, 0, 0.05]], 14, 0.065)
        add(elevGeo, upperCamoMat, 0, 0, 0, ePiv)
        elevons.push({ piv: ePiv, s })
      }

      const navCol = s < 0 ? 0xff2b1e : 0x26ff8c
      const nav = add(new THREE.SphereGeometry(0.055, 8, 6), new THREE.MeshBasicMaterial({ color: navCol }), s * 5.28, -0.02, 2.02, root, false)
      if (!isWingman) {
        const str = add(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), s * 5.28, -0.01, 3.45, root, false)
        wingLights.push({ nav, strobe: str })
      }
    }

    // 5. Close-Coupled Canards & Twin Outward-Canted Vertical Stabilizers (over twin nacelles!)
    const canards = []
    for (const s of [-1, 1]) {
      const piv = isWingman ? root : new THREE.Group()
      if (!isWingman) {
        piv.position.set(s * 0.94, 0.11, -1.85)
        root.add(piv)
      }
      const canGeo = s > 0
        ? supersonicAirfoilLoft([[0.0, 1.15, 1.0, 0, -0.45], [1.32, 0.46, 0.85, 0.03, 0.42]], 16, 0.055)
        : supersonicAirfoilLoft([[-1.32, 0.46, 0.85, 0.03, 0.42], [0.0, 1.15, 1.0, 0, -0.45]], 16, 0.055)
      add(canGeo, upperCamoMat, isWingman ? s * 0.94 : 0, isWingman ? 0.11 : 0, isWingman ? -1.85 : 0, piv)
      if (!isWingman) canards.push({ piv, s })
    }

    const rudders = []
    for (const s of [-1, 1]) {
      const tailGroup = new THREE.Group()
      tailGroup.position.set(s * 0.92, 0.36, 3.02)
      tailGroup.rotation.z = s * -0.30 // Dramatic 17° twin-tail cant like F/A-18 / Su-30!
      root.add(tailGroup)

      const finGeo = supersonicAirfoilLoft([
        [0.0,  1.96, 1.0,  0, -0.25],
        [1.10, 1.32, 0.92, 0,  0.50],
        [1.82, 0.68, 0.82, 0,  1.04],
      ], isWingman ? 14 : 20, 0.062)
      finGeo.rotateZ(PI / 2)
      add(finGeo, upperCamoMat, 0, 0, 0, tailGroup)

      const tipGeo = supersonicAirfoilLoft([
        [1.56, 0.90, 0.86, 0, 0.84],
        [1.83, 0.67, 0.82, 0, 1.05],
      ], 12, 0.066)
      tipGeo.rotateZ(PI / 2)
      add(tipGeo, accentGreen, 0, 0, 0, tailGroup)

      if (!isWingman) {
        if (roundelTex) {
          const finRnd = add(
            new THREE.PlaneGeometry(0.46, 0.46),
            new THREE.MeshBasicMaterial({ map: roundelTex, transparent: true, alphaTest: 0.15 }),
            s * 0.05, 0.98, 0.88, tailGroup, false,
          )
          finRnd.rotation.y = s * PI / 2
        }
        if (codeTex) {
          const code = add(
            new THREE.PlaneGeometry(0.72, 0.18),
            new THREE.MeshBasicMaterial({ map: codeTex, transparent: true, alphaTest: 0.2 }),
            s * 0.054, 0.42, 0.64, tailGroup, false,
          )
          code.rotation.y = s * PI / 2
        }
        const rPiv = new THREE.Group()
        rPiv.position.set(0, 0.86, 1.38)
        tailGroup.add(rPiv)
        const rudGeo = supersonicAirfoilLoft([[-0.66, 0.36, 0.9, 0, 0.0], [0.66, 0.26, 0.85, 0, 0.18]], 12, 0.065)
        rudGeo.rotateZ(PI / 2)
        add(rudGeo, titaniumMat, 0, 0, 0, rPiv)
        rudders.push(rPiv)
      }
    }

    // 6. TWIN Articulated Titanium Exhaust Nozzles & TWIN Blazing Golden-Orange Afterburners!
    const nozzleGroup = new THREE.Group()
    nozzleGroup.position.set(0, 0.03, 4.98)
    root.add(nozzleGroup)

    const petals = []
    const flameRings = []
    const PETAL_N = isWingman ? 10 : 14
    for (const s of [-1, 1]) {
      const engNoz = new THREE.Group()
      engNoz.position.x = s * ENGINE_X
      nozzleGroup.add(engNoz)

      for (let i = 0; i < PETAL_N; i++) {
        const a = (i / PETAL_N) * TAU
        const pHolder = new THREE.Group()
        pHolder.rotation.z = a
        engNoz.add(pHolder)
        const pPivot = new THREE.Group()
        pPivot.position.set(0, 0.43, 0)
        pHolder.add(pPivot)
        const pGeo = new THREE.BoxGeometry(0.18, 0.034, 0.54)
        pGeo.translate(0, 0, 0.27)
        add(pGeo, heatTitaniumMat, 0, 0, 0, pPivot)
        pPivot.rotation.x = isWingman ? 0.05 : 0.16
        if (!isWingman) petals.push(pPivot)
      }
      const fr = add(new THREE.CircleGeometry(0.39, 20), flameRingMat, 0, 0, 0.06, engNoz, false)
      flameRings.push(fr)
    }

    const abGroup = new THREE.Group()
    abGroup.position.set(0, 0.03, 5.44)
    root.add(abGroup)

    const shockDiamonds = []
    for (const s of [-1, 1]) {
      const plume = new THREE.Group()
      plume.position.x = s * ENGINE_X
      abGroup.add(plume)

      if (glowTex) {
        const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), abHaloMat)
        halo.position.z = 0.12
        plume.add(halo)
      }

      const coneOuter = new THREE.ConeGeometry(0.42, 4.9, 20, 1, true)
      coneOuter.rotateX(PI / 2); coneOuter.translate(0, 0, 2.45)
      plume.add(new THREE.Mesh(coneOuter, abOuterMat))

      const coneCore = new THREE.ConeGeometry(0.26, 3.3, 16, 1, true)
      coneCore.rotateX(PI / 2); coneCore.translate(0, 0, 1.65)
      plume.add(new THREE.Mesh(coneCore, abCoreMat))

      const dCount = isWingman ? 3 : 5
      for (let d = 0; d < dCount; d++) {
        const sc = 1 - d * 0.16
        const dmGeo = new THREE.OctahedronGeometry(0.18 * sc, 1)
        dmGeo.scale(1.0, 1.0, 1.55)
        const dm = new THREE.Mesh(dmGeo, shockMat)
        dm.position.z = 0.38 + d * 0.60
        plume.add(dm)
        if (!isWingman) shockDiamonds.push({ mesh: dm, idx: d })
      }
    }

    return { add, canards, elevons, rudders, wingLights, nozzleGroup, petals, flameRings, abGroup, shockDiamonds }
  }

  // Build Hero Player Twin-Engine Fighter
  const hero = populateTwinFighter(craft, { isWingman: false })
  const beacon = hero.add(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3b24 }), 0, 0.80, 1.35, craft, false)

  // 7. Retractable Oleo-Scissor Tricycle Landing Gear & Bay Doors (Hero Jet)
  const gearGroup = new THREE.Group()
  craft.add(gearGroup)

  function buildGearAssembly(x, yWheel, z, r, twin = false) {
    const strutTop = -0.34
    const len = abs(yWheel - strutTop)
    hero.add(new THREE.CylinderGeometry(0.052, 0.044, len, 12), chromeMat, x, (strutTop + yWheel) * 0.5, z, gearGroup)
    hero.add(new THREE.CylinderGeometry(0.068, 0.062, len * 0.52, 12), titaniumMat, x, strutTop - len * 0.26, z, gearGroup)
    const link1 = hero.add(new THREE.BoxGeometry(0.032, 0.22, 0.045), titaniumMat, x, yWheel + 0.34, z + 0.08, gearGroup)
    link1.rotation.x = 0.52
    const link2 = hero.add(new THREE.BoxGeometry(0.032, 0.22, 0.045), titaniumMat, x, yWheel + 0.18, z + 0.08, gearGroup)
    link2.rotation.x = -0.52

    const offsets = twin ? [-0.11, 0.11] : [0]
    for (const ox of offsets) {
      const tyre = hero.add(new THREE.TorusGeometry(r * 0.72, r * 0.30, 14, 24), tyreMat, x + ox, yWheel, z, gearGroup)
      tyre.rotation.y = PI / 2
      const rim = hero.add(new THREE.CylinderGeometry(r * 0.46, r * 0.46, 0.11, 14), chromeMat, x + ox, yWheel, z, gearGroup)
      rim.rotation.z = PI / 2
    }
    hero.add(new THREE.BoxGeometry(0.035, 0.46, 0.86), hullMat, x + (x === 0 ? 0.24 : sign(x) * 0.22), strutTop - 0.16, z, gearGroup)
  }

  buildGearAssembly(0, -1.14, -3.35, 0.23, true)
  hero.add(new THREE.SphereGeometry(0.048, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff8e2 }), 0, -0.78, -3.43, gearGroup, false)
  buildGearAssembly(-1.45, -1.04, 0.95, 0.33, false)
  buildGearAssembly(1.45, -1.04, 0.95, 0.33, false)
  let gearDeploy = 1

  // Batch static rigid airframe meshes into ~8 per-material draw calls!
  batchStaticMeshes(craft, new Set([
    hero.nozzleGroup, hero.abGroup, gearGroup, beacon,
    ...hero.canards.map((c) => c.piv),
    ...hero.elevons.map((e) => e.piv),
    ...hero.rudders,
    ...hero.wingLights.map((w) => w.strobe),
  ]))

  // 8. Smooth Wingtip High-G / Supersonic Vapour Ribbons
  const TRAIL_N = 36
  const trailGroup = new THREE.Group()
  if (scene) scene.add(trailGroup)
  const vortices = [-1, 1].map((side) => {
    const arr = new Float32Array(TRAIL_N * 3)
    const cols = new Float32Array(TRAIL_N * 3)
    for (let i = 0; i < TRAIL_N; i++) {
      const f = pow(1 - i / (TRAIL_N - 1), 1.55)
      cols[i * 3] = f * 0.96; cols[i * 3 + 1] = f * 0.95; cols[i * 3 + 2] = f * 0.92
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3))
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0, depthWrite: false,
    }))
    line.frustumCulled = false
    trailGroup.add(line)
    return { side, arr, g, line, init: false }
  })

  // 9. Tactical Formation Wingmen (2 Twin-Engine Escort Fighter Jets — S2-FJ8 & S2-FJ9!)
  const wingmanGroup = new THREE.Group()
  wingmanGroup.visible = false
  if (scene) scene.add(wingmanGroup)
  const wingmen = [
    { off: new THREE.Vector3(-12.5, 2.2, -26), phase: 0.0, jet: null, ab: null, qSmooth: new THREE.Quaternion(), posSmooth: new THREE.Vector3(), init: false },
    { off: new THREE.Vector3( 14.5, 3.6, -34), phase: 2.2, jet: null, ab: null, qSmooth: new THREE.Quaternion(), posSmooth: new THREE.Vector3(), init: false },
  ]
  if (scene) {
    for (const wm of wingmen) {
      const g = new THREE.Group()
      const parts = populateTwinFighter(g, { isWingman: true })
      batchStaticMeshes(g, new Set([parts.abGroup]))
      wm.jet = g
      wm.ab = parts.abGroup
      wingmanGroup.add(g)
    }
  }

  let trailAcc = 0
  const tipTmp = new THREE.Vector3(), prevTip = new THREE.Vector3()
  const wmTargetPos = new THREE.Vector3(), wmWeave = new THREE.Vector3(), wmEuler = new THREE.Euler(), wmRollQ = new THREE.Quaternion()

  function spawnTouchdownSmoke() {}

  function animate(s, dtArg = 0.016, tArg = 0, env = {}) {
    const dt = Number.isFinite(dtArg) ? dtArg : 0.016
    const t = Number.isFinite(tArg) ? tArg : 0
    const underwater = !!env.underwater

    const elev = s?.elevator || 0, ail = s?.aileron || 0, rud = s?.rudder || 0
    for (const c of hero.canards) c.piv.rotation.x = elev * 0.42
    for (const e of hero.elevons) e.piv.rotation.x = -elev * 0.45 + e.s * ail * 0.42
    for (const r of hero.rudders) r.rotation.y = rud * 0.45

    const wantGear = (s?.onGround || (s?.agl ?? 0) < 28 || (s?.ias ?? 0) < 52) ? 1 : 0
    gearDeploy += THREE.MathUtils.clamp(wantGear - gearDeploy, -dt * 1.9, dt * 1.9)
    gearGroup.visible = gearDeploy > 0.03
    gearGroup.scale.y = max(0.05, gearDeploy)

    const boost = !!s?.boostActive
    const gas = boost ? 1.35 : (s?.gas ?? 0)

    // Articulate twin 14-petal titanium nozzles & blazing twin orange-gold afterburners
    const petalAngle = boost ? -0.04 + sin(t * 48) * 0.012 : (0.20 - min(1, gas) * 0.12)
    for (const p of hero.petals) p.rotation.x = petalAngle
    const showFlame = gas > 0.06 && craft.visible
    for (const fr of hero.flameRings) fr.visible = showFlame
    flameRingMat.opacity = boost ? 0.99 : THREE.MathUtils.clamp(gas * 0.85, 0.22, 0.85)

    hero.abGroup.visible = gas > 0.16 && craft.visible && !underwater
    if (hero.abGroup.visible) {
      const flicker = 0.94 + sin(t * 72) * 0.06
      const len = boost ? (1.32 + 0.14 * sin(t * 54)) : THREE.MathUtils.clamp((gas - 0.14) * 0.78, 0.18, 0.66)
      const rad = boost ? 1.12 : (0.78 + min(1, gas) * 0.16)
      hero.abGroup.scale.set(rad, rad, len * flicker)
      abOuterMat.opacity = boost ? 0.88 : THREE.MathUtils.clamp(gas * 0.62, 0.24, 0.58)
      abCoreMat.opacity = boost ? 0.98 : THREE.MathUtils.clamp(gas * 0.76, 0.34, 0.72)
      abHaloMat.opacity = boost ? 0.92 : THREE.MathUtils.clamp(gas * 0.58, 0.20, 0.55)
      shockMat.opacity = boost ? 0.92 : 0.34
      for (const d of hero.shockDiamonds) {
        d.mesh.visible = boost || d.idx < 3
      }
    }

    const cyc = t % 1.3
    const flash = cyc < 0.045 || (cyc > 0.11 && cyc < 0.15)
    beacon.visible = (t % 1.15) < 0.12
    for (const w of hero.wingLights) w.strobe.visible = flash && !underwater

    // Update 2 AI Formation Wingman Jets when airborne in the Bengal Jet!
    const showWingmen = !!(scene && craft.visible && env.playing && s?.airborne && (s?.agl ?? 0) > 20 && !underwater)
    wingmanGroup.visible = showWingmen
    if (showWingmen) {
      craft.updateMatrixWorld()
      const followRate = 1 - Math.exp(-dt * 4.8)
      const rotRate = 1 - Math.exp(-dt * 5.4)
      for (const wm of wingmen) {
        if (!wm.jet) continue
        wmWeave.set(
          wm.off.x + sin(t * 0.75 + wm.phase) * 1.8,
          wm.off.y + sin(t * 1.05 + wm.phase * 1.3) * 1.1,
          wm.off.z + cos(t * 0.62 + wm.phase) * 2.2,
        )
        wmTargetPos.copy(wmWeave).applyQuaternion(craft.quaternion).add(craft.position)
        if (!wm.init || wm.posSmooth.distanceToSquared(wmTargetPos) > 40000) {
          wm.posSmooth.copy(wmTargetPos)
          wm.qSmooth.copy(craft.quaternion)
          wm.init = true
        } else {
          wm.posSmooth.lerp(wmTargetPos, followRate)
          wm.qSmooth.slerp(craft.quaternion, rotRate)
        }
        wm.jet.position.copy(wm.posSmooth)
        wmRollQ.setFromEuler(wmEuler.set(0, 0, sin(t * 0.9 + wm.phase) * 0.045))
        wm.jet.quaternion.copy(wm.qSmooth).multiply(wmRollQ)
        if (wm.ab) {
          const wLen = boost ? 1.24 : 0.56
          wm.ab.scale.set(boost ? 1.05 : 0.84, boost ? 1.05 : 0.84, wLen * (0.94 + 0.06 * sin(t * 64 + wm.phase)))
        }
      }
    } else {
      for (const wm of wingmen) wm.init = false
    }

    const gload = abs(s?.gload ?? 1)
    const wantOpacity = (craft.visible && s?.airborne && !underwater && (gload > 1.65 || boost))
      ? THREE.MathUtils.clamp((gload - 1.35) * 0.38 + (boost ? 0.28 : 0), 0, 0.58)
      : 0
    trailAcc += dt
    craft.updateMatrixWorld()
    for (const v of vortices) {
      tipTmp.set(v.side * 5.26, -0.04, 3.60).applyMatrix4(craft.matrixWorld)
      prevTip.set(v.arr[0], v.arr[1], v.arr[2])
      if (!v.init || craft.position.distanceToSquared(prevTip) > 1600) {
        for (let i = 0; i < TRAIL_N; i++) {
          v.arr[i * 3] = tipTmp.x; v.arr[i * 3 + 1] = tipTmp.y; v.arr[i * 3 + 2] = tipTmp.z
        }
        v.init = true
      } else if (trailAcc >= 0.016) {
        for (let i = TRAIL_N - 1; i > 0; i--) {
          v.arr[i * 3] = v.arr[(i - 1) * 3]
          v.arr[i * 3 + 1] = v.arr[(i - 1) * 3 + 1] - 0.01
          v.arr[i * 3 + 2] = v.arr[(i - 1) * 3 + 2]
        }
        v.arr[0] = tipTmp.x; v.arr[1] = tipTmp.y; v.arr[2] = tipTmp.z
      }
      v.g.attributes.position.needsUpdate = true
      v.line.material.opacity += (wantOpacity - v.line.material.opacity) * min(1, dt * 6)
      v.line.visible = craft.visible && v.line.material.opacity > 0.015
    }
    if (trailAcc >= 0.016) trailAcc = 0
  }

  return {
    animate,
    spawnTouchdownSmoke,
    trailMesh: trailGroup,
    wingmanMesh: wingmanGroup,
    setCockpit(on) { canopyMat.opacity = on ? 0.09 : 0.38 },
    cockpitEye: new THREE.Vector3(0, 0.72, -2.42),
  }
}
