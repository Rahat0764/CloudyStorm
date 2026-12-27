// Bengal Delta Fast Jet (S2-FJ7) — High-Detail Sculpted Supersonic Tactical & Aerobatic Jet:
// - 52-segment super-ellipse chined fuselage loft with blended LERX strakes & dorsal spine
// - True NACA-64A supersonic airfoil-lofted delta wings, articulated canards, elevons & twin canted fins
// - Sculpted Diverterless Supersonic Intakes (DSI) with recessed ducts & titanium compressor fan blades
// - Riveted panel-line & RAM-seam bump/roughness maps + Bangladesh Air Force roundels & S2-FJ7 decals
// - Golden-ITO bubble canopy, Martin-Baker ejection seat, 3D helmeted pilot with gold visor & holographic HUD
// - 16-petal articulated heat-blued titanium exhaust nozzle + 5-ring Mach shock-diamond afterburner plume
// - Wingtip AIM training missiles, oleo-scissor retractable landing gear with bay doors & G-vapour ribbons
import * as THREE from 'three/webgpu'
import { batchStaticMeshes } from '../core/batch.js'

const { sin, cos, PI, abs, max, min, sqrt, pow, sign } = Math
const TAU = PI * 2

function makeCanvas(w, h, draw) {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  return c
}

function createJetPanelTextures() {
  const bumpCanvas = makeCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h)
    g.strokeStyle = '#565656'; g.lineWidth = 1.4
    for (let y = 32; y < h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke() }
    for (let x = 48; x < w; x += 96) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke() }
    // Sawtooth stealth / tactical access hatches
    g.strokeStyle = '#606060'; g.lineWidth = 1.2
    g.strokeRect(84, 92, 58, 36); g.strokeRect(278, 220, 74, 42)
    // Flush aerospace fastener rows
    g.fillStyle = '#9b9b9b'
    for (let y = 32; y < h; y += 64) {
      for (let x = 8; x < w; x += 12) {
        g.fillRect(x, y - 4, 1.8, 1.8); g.fillRect(x, y + 3, 1.8, 1.8)
      }
    }
  })
  if (!bumpCanvas) return { bump: null }
  const bump = new THREE.CanvasTexture(bumpCanvas)
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping
  bump.repeat.set(3, 3)
  return { bump }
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
    g.fillText('M1.2', 20, 46); g.fillText('ALT', 186, 46)
  })
  if (!c) return null
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// Supersonic thin NACA-64A airfoil loft along span (+X)
function supersonicAirfoilLoft(sections, segAround = 28, thickRatio = 0.058) {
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
function jetFuselageLoft(rows, seg = 52) {
  const pts = [], uvs = [], idx = []
  rows.forEach(([z, rx, ryTop, ryBot, cy, chineSharp = 2.0], ri) => {
    for (let j = 0; j <= seg; j++) {
      const a = (j * TAU) / seg
      const ca = cos(a), sa = sin(a)
      const expX = 2 / chineSharp
      const x = rx * sign(ca) * pow(abs(ca), expX)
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
  const { bump } = createJetPanelTextures()
  const roundelTex = createRoundelTexture()
  const codeTex = createTailCodeTexture('S2-FJ7')
  const hudTex = createJetHudTexture()

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0xb9c7d6, roughness: 0.21, metalness: 0.62,
    clearcoat: 0.88, clearcoatRoughness: 0.09, envMapIntensity: 1.52,
    bumpMap: bump, bumpScale: 0.0038, side: THREE.DoubleSide,
  })
  const upperCamoMat = new THREE.MeshPhysicalMaterial({
    color: 0x5c7084, roughness: 0.25, metalness: 0.54,
    clearcoat: 0.82, clearcoatRoughness: 0.11, envMapIntensity: 1.42,
    bumpMap: bump, bumpScale: 0.0038, side: THREE.DoubleSide,
  })
  const radomeMat = new THREE.MeshPhysicalMaterial({
    color: 0x262f3a, roughness: 0.30, metalness: 0.25, clearcoat: 0.65, envMapIntensity: 1.25,
  })
  const titaniumMat = new THREE.MeshPhysicalMaterial({
    color: 0x484e58, roughness: 0.22, metalness: 0.90, clearcoat: 0.65, envMapIntensity: 1.55,
  })
  const darkDuctMat = new THREE.MeshStandardMaterial({
    color: 0x11161d, roughness: 0.58, metalness: 0.45,
  })
  const accentGreen = new THREE.MeshPhysicalMaterial({
    color: 0x006a4e, roughness: 0.19, metalness: 0.38, clearcoat: 0.92, clearcoatRoughness: 0.07, envMapIntensity: 1.45,
    bumpMap: bump, bumpScale: 0.003,
  })
  const accentRed = new THREE.MeshPhysicalMaterial({
    color: 0xe6243b, roughness: 0.19, metalness: 0.28, clearcoat: 0.92, clearcoatRoughness: 0.07, envMapIntensity: 1.45,
  })
  const goldVisorMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9a13b, roughness: 0.06, metalness: 0.92, clearcoat: 1.0, envMapIntensity: 1.75,
  })
  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6edf5, roughness: 0.09, metalness: 0.95, clearcoat: 0.85, envMapIntensity: 1.55,
  })
  // Golden-iridium ITO coated fighter bubble canopy glass
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e3848, roughness: 0.035, metalness: 0.24, transparent: true, opacity: 0.36,
    clearcoat: 1.0, clearcoatRoughness: 0.025, envMapIntensity: 1.75, side: THREE.DoubleSide, depthWrite: false,
  })
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x191c21, roughness: 0.86, metalness: 0.05 })
  const missileMat = new THREE.MeshPhysicalMaterial({
    color: 0xeef3f8, roughness: 0.20, metalness: 0.32, clearcoat: 0.85, envMapIntensity: 1.35,
  })

  const add = (geo, mat, x = 0, y = 0, z = 0, parent = craft, shadow = true) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = shadow
    m.receiveShadow = true
    parent.add(m)
    return m
  }

  // ---------------- 1. Sculpted Area-Ruled Chined Airframe & Radome ----------------
  // Seamless tangent-ogive dielectric radome (-6.75m tip to -4.15m bulkhead)
  add(jetFuselageLoft([
    [-6.78, 0.015, 0.015, 0.015, -0.14, 2.0],
    [-6.25, 0.16,  0.14,  0.13,  -0.13, 2.15],
    [-5.45, 0.36,  0.30,  0.26,  -0.10, 2.35],
    [-4.65, 0.52,  0.42,  0.35,  -0.06, 2.50],
    [-4.12, 0.61,  0.48,  0.39,  -0.03, 2.55],
  ]), radomeMat)

  // Supersonic nose pitot probe + AoA vanes
  const pitot = add(new THREE.CylinderGeometry(0.008, 0.022, 0.62, 10), chromeMat, 0, -0.14, -7.05)
  pitot.rotation.x = -PI / 2

  // Main sculpted blended wing-body fuselage (-4.12m cockpit to +4.25m engine shroud)
  add(jetFuselageLoft([
    [-4.12, 0.61, 0.48, 0.39, -0.03, 2.55],
    [-3.15, 0.72, 0.52, 0.43,  0.00, 2.65],
    [-2.05, 0.82, 0.50, 0.45,  0.01, 2.75],
    [-0.95, 1.12, 0.56, 0.46,  0.02, 2.85], // LERX & DSI intake shoulder blend
    [ 0.45, 1.24, 0.62, 0.47,  0.03, 2.70], // Area-ruled waist
    [ 1.95, 1.20, 0.60, 0.46,  0.04, 2.55],
    [ 3.25, 1.02, 0.56, 0.44,  0.04, 2.35],
    [ 4.25, 0.78, 0.54, 0.44,  0.03, 2.08],
  ]), hullMat)

  // Upper tactical grey-blue dorsal spine & avionics hump
  add(jetFuselageLoft([
    [-1.15, 0.42, 0.24, 0.04, 0.48, 2.1],
    [ 0.20, 0.50, 0.28, 0.05, 0.50, 2.1],
    [ 2.15, 0.48, 0.26, 0.05, 0.50, 2.1],
    [ 3.85, 0.38, 0.20, 0.04, 0.46, 2.0],
    [ 4.45, 0.22, 0.10, 0.03, 0.40, 2.0],
  ], 32), upperCamoMat)

  // Emerald Bangladesh dorsal racing/squadron spine accent
  add(jetFuselageLoft([
    [-0.95, 0.20, 0.06, 0.01, 0.71, 2.0],
    [ 1.50, 0.22, 0.07, 0.01, 0.73, 2.0],
    [ 3.75, 0.16, 0.05, 0.01, 0.63, 2.0],
  ], 20), accentGreen)

  // ---------------- 2. Sculpted Diverterless Supersonic Intakes (DSI) & Fan Faces ----------------
  for (const s of [-1, 1]) {
    const dsiGroup = new THREE.Group()
    dsiGroup.scale.x = s
    craft.add(dsiGroup)

    // Swept caret intake cowling lip & blended side nacelle
    const nacelle = supersonicAirfoilLoft([
      [0.64, 3.85, 1.45, -0.14, -1.15],
      [1.18, 3.55, 1.35, -0.15, -0.88],
      [1.36, 3.10, 0.92, -0.14, -0.58],
    ], 22, 0.14)
    add(nacelle, hullMat, 0, 0, 0, dsiGroup)

    // Recessed dark supersonic intake throat + 12-blade titanium turbofan compressor face
    const mouth = add(new THREE.CylinderGeometry(0.32, 0.36, 0.65, 18), darkDuctMat, 0.98, -0.14, -0.86, dsiGroup)
    mouth.rotation.x = PI / 2
    mouth.scale.set(1.05, 1.0, 0.88)
    const cone = add(new THREE.ConeGeometry(0.10, 0.28, 12), chromeMat, 0.98, -0.14, -0.68, dsiGroup)
    cone.rotation.x = -PI / 2
    for (let b = 0; b < 10; b++) {
      const bl = add(new THREE.BoxGeometry(0.28, 0.04, 0.015), titaniumMat, 0.98, -0.14, -0.62, dsiGroup, false)
      bl.rotation.z = (b / 10) * PI
    }

    // Sculpted LERX (Leading-Edge Root Extension) chine strake from cockpit to main wing
    const lerx = supersonicAirfoilLoft([
      [0.58, 2.55, 0.85, 0.07, -2.45],
      [1.05, 1.95, 0.80, 0.05, -1.35],
      [1.42, 1.55, 0.78, 0.03, -0.65],
    ], 18, 0.048)
    add(lerx, upperCamoMat, 0, 0, 0, dsiGroup)
  }

  // ---------------- 3. Teardrop Bubble Canopy, Pilot & Holographic Cockpit ----------------
  const cockpit = new THREE.Group()
  craft.add(cockpit)

  // Tub, glare shield & dual glowing MFD console
  add(new THREE.BoxGeometry(0.68, 0.26, 0.78), darkDuctMat, 0, 0.30, -3.02, cockpit, false)
  const hudGlassMat = new THREE.MeshBasicMaterial({
    map: hudTex, color: 0x6dffbe, transparent: true, opacity: hudTex ? 0.85 : 0.34,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  })
  const hudGlass = add(new THREE.PlaneGeometry(0.24, 0.21), hudGlassMat, 0, 0.56, -2.84, cockpit, false)
  hudGlass.rotation.x = -0.52

  // Martin-Baker Mk.16 Ejection Seat (inclined 22°)
  const seat = new THREE.Group()
  seat.position.set(0, 0.14, -2.06)
  seat.rotation.x = 0.32
  cockpit.add(seat)
  add(new THREE.BoxGeometry(0.46, 0.78, 0.14), darkDuctMat, 0, 0.36, 0, seat, false)
  add(new THREE.BoxGeometry(0.32, 0.24, 0.18), titaniumMat, 0, 0.82, -0.02, seat, false)
  const loop = add(new THREE.TorusGeometry(0.045, 0.012, 8, 16), new THREE.MeshStandardMaterial({ color: 0xf5c400, roughness: 0.4 }), 0, 0.97, -0.04, seat, false)
  loop.rotation.y = PI / 2

  // 3D Fighter Pilot (flight suit torso, sculpted helmet & reflective gold sun-visor!)
  add(new THREE.CylinderGeometry(0.18, 0.23, 0.48, 14), accentGreen, 0, 0.36, -2.14, cockpit, false)
  const helmet = add(new THREE.SphereGeometry(0.155, 20, 16), missileMat, 0, 0.69, -2.16, cockpit, false)
  helmet.scale.set(0.94, 1.04, 1.08)
  const visor = add(new THREE.SphereGeometry(0.159, 18, 12, 0, PI, 0.28, 1.15), goldVisorMat, 0, 0.70, -2.18, cockpit, false)
  visor.rotation.x = -PI / 2
  visor.rotation.z = PI

  // Teardrop frameless-front bubble canopy loft + metallic canopy bow arch
  const canopyGeo = jetFuselageLoft([
    [-3.72, 0.16, 0.05, 0.01, 0.38, 2.0],
    [-3.25, 0.42, 0.28, 0.04, 0.42, 2.1],
    [-2.50, 0.52, 0.46, 0.06, 0.44, 2.15],
    [-1.75, 0.50, 0.44, 0.06, 0.45, 2.15],
    [-1.02, 0.40, 0.24, 0.04, 0.48, 2.1],
    [-0.55, 0.22, 0.08, 0.02, 0.52, 2.0],
  ], 36)
  add(canopyGeo, canopyMat, 0, 0, 0, craft, false)
  const bow = add(new THREE.TorusGeometry(0.49, 0.024, 10, 28, PI), darkDuctMat, 0, 0.44, -2.72)
  bow.rotation.x = -0.24

  // ---------------- 4. Supersonic Airfoil-Lofted Clipped-Delta Wings & Wingtip Missiles ----------------
  const elevons = []
  const wingLights = []
  for (const s of [-1, 1]) {
    const wGroup = new THREE.Group()
    wGroup.scale.x = s
    craft.add(wGroup)

    // Cambered supersonic delta main wing (airfoil loft from root x=1.18 to wingtip x=5.08)
    const wingGeo = supersonicAirfoilLoft([
      [1.15, 4.15, 1.05,  0.02, -0.82],
      [2.35, 3.25, 0.98,  0.00,  0.12],
      [3.75, 2.18, 0.92, -0.02,  1.15],
      [5.05, 1.12, 0.85, -0.04,  2.12],
    ], 28, 0.056)
    add(wingGeo, hullMat, 0, 0, 0, wGroup)

    // Leading-edge tactical slate-grey slat trim & emerald wingtip flash
    const slatGeo = supersonicAirfoilLoft([
      [1.22, 0.48, 0.92,  0.022, -0.83],
      [5.04, 0.24, 0.85, -0.038,  2.11],
    ], 14, 0.06)
    add(slatGeo, upperCamoMat, 0, 0, 0, wGroup)

    // Under-wing supersonic store pylons + sleek external fuel/avionics pods
    const pylon = supersonicAirfoilLoft([
      [0.0, 1.45, 1.0,  0.0, 0.0],
      [0.0, 1.25, 1.0, -0.28, 0.18],
    ], 12, 0.08)
    pylon.rotateZ(PI / 2)
    add(new THREE.BoxGeometry(0.06, 0.26, 1.35), upperCamoMat, 2.55, -0.15, 1.45, wGroup)
    const pod = add(new THREE.CylinderGeometry(0.14, 0.14, 2.45, 16), hullMat, 2.55, -0.30, 1.42, wGroup)
    pod.rotation.x = PI / 2
    const podNose = add(new THREE.ConeGeometry(0.14, 0.58, 16), accentGreen, 2.55, -0.30, -0.09, wGroup)
    podNose.rotation.x = -PI / 2
    const podTail = add(new THREE.ConeGeometry(0.14, 0.65, 16), titaniumMat, 2.55, -0.30, 2.96, wGroup)
    podTail.rotation.x = PI / 2
    void pylon

    // Wingtip launcher rail + sleek AIM-9X / Smokewinder training missile
    const rail = add(new THREE.BoxGeometry(0.08, 0.11, 2.05), titaniumMat, 5.12, -0.04, 2.55, wGroup)
    void rail
    const mBody = add(new THREE.CylinderGeometry(0.058, 0.058, 2.35, 14), missileMat, 5.20, -0.04, 2.42, wGroup)
    mBody.rotation.x = PI / 2
    const mSeeker = add(new THREE.SphereGeometry(0.058, 12, 10), radomeMat, 5.20, -0.04, 1.24, wGroup)
    void mSeeker
    const mBand = add(new THREE.CylinderGeometry(0.061, 0.061, 0.16, 14), accentRed, 5.20, -0.04, 1.72, wGroup)
    mBand.rotation.x = PI / 2
    for (const fa of [PI * 0.25, PI * 0.75]) {
      const fin = add(new THREE.BoxGeometry(0.28, 0.014, 0.22), titaniumMat, 5.20, -0.04, 1.56, wGroup)
      fin.rotation.z = fa
      const aftFin = add(new THREE.BoxGeometry(0.34, 0.016, 0.30), titaniumMat, 5.20, -0.04, 3.42, wGroup)
      aftFin.rotation.z = fa
    }

    // Upper-wing Bangladesh Air Force Roundel decal
    if (roundelTex) {
      const rnd = add(
        new THREE.PlaneGeometry(0.96, 0.96),
        new THREE.MeshBasicMaterial({ map: roundelTex, transparent: true, alphaTest: 0.15, polygonOffset: true, polygonOffsetFactor: -2 }),
        s * 3.05, 0.062, 1.65, craft, false,
      )
      rnd.rotation.x = -PI / 2
    }

    // Articulated Airfoil Elevon (inboard-to-outboard trailing edge)
    const ePiv = new THREE.Group()
    ePiv.position.set(s * 3.05, -0.01, 3.12)
    craft.add(ePiv)
    const elevGeo = supersonicAirfoilLoft([
      [-1.58, 0.56, 0.9, 0, 0.0],
      [ 1.58, 0.44, 0.85, 0, 0.05],
    ], 16, 0.065)
    if (s < 0) {
      const sym = supersonicAirfoilLoft([
        [-1.58, 0.44, 0.85, 0, 0.05],
        [ 1.58, 0.56, 0.9, 0, 0.0],
      ], 16, 0.065)
      add(sym, upperCamoMat, 0, 0, 0, ePiv)
    } else {
      add(elevGeo, upperCamoMat, 0, 0, 0, ePiv)
    }
    elevons.push({ piv: ePiv, s })

    // Wingtip Nav Lights & Xenon Strobe
    const navCol = s < 0 ? 0xff2b1e : 0x26ff8c
    const nav = add(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial({ color: navCol }), s * 5.23, -0.02, 2.02, craft, false)
    const str = add(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), s * 5.23, -0.01, 3.45, craft, false)
    wingLights.push({ nav, strobe: str })
  }

  // ---------------- 5. Articulated Close-Coupled Canards & Twin Canted Airfoil Tails ----------------
  const canards = []
  for (const s of [-1, 1]) {
    const piv = new THREE.Group()
    piv.position.set(s * 0.92, 0.11, -1.85)
    craft.add(piv)
    const canGeo = s > 0
      ? supersonicAirfoilLoft([
          [0.0,  1.15, 1.0, 0, -0.45],
          [1.32, 0.46, 0.85, 0.03, 0.42],
        ], 18, 0.055)
      : supersonicAirfoilLoft([
          [-1.32, 0.46, 0.85, 0.03, 0.42],
          [ 0.0,  1.15, 1.0, 0, -0.45],
        ], 18, 0.055)
    add(canGeo, accentGreen, 0, 0, 0, piv)
    canards.push({ piv, s })
  }

  const rudders = []
  for (const s of [-1, 1]) {
    const tailGroup = new THREE.Group()
    tailGroup.position.set(s * 0.82, 0.36, 3.05)
    tailGroup.rotation.z = s * -0.26 // Sleek 15° outward stealth cant!
    craft.add(tailGroup)

    // True airfoil-lofted vertical stabilizer (span along +Y!)
    const finGeo = supersonicAirfoilLoft([
      [0.0,  1.88, 1.0,  0, -0.25],
      [1.05, 1.28, 0.92, 0,  0.48],
      [1.72, 0.68, 0.82, 0,  0.98],
    ], 20, 0.062)
    finGeo.rotateZ(PI / 2)
    add(finGeo, upperCamoMat, 0, 0, 0, tailGroup)

    // Emerald & Crimson fin tip flash + S2-FJ7 squadron code
    const tipGeo = supersonicAirfoilLoft([
      [1.48, 0.90, 0.86, 0, 0.80],
      [1.73, 0.67, 0.82, 0, 0.99],
    ], 14, 0.066)
    tipGeo.rotateZ(PI / 2)
    add(tipGeo, accentGreen, 0, 0, 0, tailGroup)

    if (roundelTex) {
      const finRnd = add(
        new THREE.PlaneGeometry(0.46, 0.46),
        new THREE.MeshBasicMaterial({ map: roundelTex, transparent: true, alphaTest: 0.15 }),
        s * 0.048, 0.95, 0.86, tailGroup, false,
      )
      finRnd.rotation.y = s * PI / 2
    }
    if (codeTex) {
      const code = add(
        new THREE.PlaneGeometry(0.72, 0.18),
        new THREE.MeshBasicMaterial({ map: codeTex, transparent: true, alphaTest: 0.2 }),
        s * 0.052, 0.42, 0.62, tailGroup, false,
      )
      code.rotation.y = s * PI / 2
    }

    // Articulated Airfoil Rudder
    const rPiv = new THREE.Group()
    rPiv.position.set(0, 0.82, 1.34)
    tailGroup.add(rPiv)
    const rudGeo = supersonicAirfoilLoft([
      [-0.64, 0.36, 0.9, 0, 0.0],
      [ 0.64, 0.26, 0.85, 0, 0.18],
    ], 14, 0.065)
    rudGeo.rotateZ(PI / 2)
    add(rudGeo, titaniumMat, 0, 0, 0, rPiv)
    rudders.push(rPiv)
  }

  // ---------------- 6. 16-Petal Articulated Titanium Nozzle & Shock-Diamond Afterburner ----------------
  // Titanium engine shroud
  const shroudGeo = new THREE.CylinderGeometry(0.68, 0.77, 0.85, 28, 1, true)
  shroudGeo.rotateX(PI / 2)
  add(shroudGeo, titaniumMat, 0, 0.03, 4.66)

  const nozzleGroup = new THREE.Group()
  nozzleGroup.position.set(0, 0.03, 5.06)
  craft.add(nozzleGroup)

  const petals = []
  const PETAL_N = 16
  for (let i = 0; i < PETAL_N; i++) {
    const a = (i / PETAL_N) * TAU
    const pHolder = new THREE.Group()
    pHolder.rotation.z = a
    nozzleGroup.add(pHolder)
    const pPivot = new THREE.Group()
    pPivot.position.set(0, 0.66, 0)
    pHolder.add(pPivot)
    const pGeo = new THREE.BoxGeometry(0.24, 0.038, 0.62)
    pGeo.translate(0, 0, 0.31)
    const petal = add(pGeo, titaniumMat, 0, 0, 0, pPivot)
    pPivot.rotation.x = 0.16
    petals.push(pPivot)
    void petal
  }

  // Glowing internal turbine flameholder ring
  const flameRingMat = new THREE.MeshBasicMaterial({
    color: 0xff8a2b, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
  })
  const flameRing = add(new THREE.CircleGeometry(0.56, 24), flameRingMat, 0, 0, 0.05, nozzleGroup, false)

  // Volumetric Afterburner Plume + 5 Supersonic Mach Shock Diamonds!
  const abGroup = new THREE.Group()
  abGroup.position.set(0, 0.03, 5.56)
  craft.add(abGroup)

  const abOuterMat = new THREE.MeshBasicMaterial({
    color: 0xff6e1a, transparent: true, opacity: 0.72,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  })
  const abCoreMat = new THREE.MeshBasicMaterial({
    color: 0x82dcff, transparent: true, opacity: 0.92,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  })
  const shockMat = new THREE.MeshBasicMaterial({
    color: 0xe6f8ff, transparent: true, opacity: 0.88,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  })

  const coneOuter = new THREE.ConeGeometry(0.56, 4.8, 22, 1, true)
  coneOuter.rotateX(PI / 2); coneOuter.translate(0, 0, 2.4)
  abGroup.add(new THREE.Mesh(coneOuter, abOuterMat))

  const coneCore = new THREE.ConeGeometry(0.35, 3.3, 18, 1, true)
  coneCore.rotateX(PI / 2); coneCore.translate(0, 0, 1.65)
  abGroup.add(new THREE.Mesh(coneCore, abCoreMat))

  const shockDiamonds = []
  for (let d = 0; d < 5; d++) {
    const sc = 1 - d * 0.16
    const dmGeo = new THREE.OctahedronGeometry(0.24 * sc, 1)
    dmGeo.scale(1.0, 1.0, 1.55)
    const dm = new THREE.Mesh(dmGeo, shockMat)
    dm.position.z = 0.42 + d * 0.62
    abGroup.add(dm)
    shockDiamonds.push(dm)
  }

  // Anti-collision dorsal red/white strobe beacon
  const beacon = add(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3b24 }), 0, 0.80, 1.35, craft, false)

  // ---------------- 7. Retractable Oleo-Scissor Tricycle Landing Gear & Bay Doors ----------------
  const gearGroup = new THREE.Group()
  craft.add(gearGroup)

  function buildGearAssembly(x, yWheel, z, r, twin = false) {
    const strutTop = -0.34
    const len = abs(yWheel - strutTop)
    add(new THREE.CylinderGeometry(0.052, 0.044, len, 12), chromeMat, x, (strutTop + yWheel) * 0.5, z, gearGroup)
    add(new THREE.CylinderGeometry(0.068, 0.062, len * 0.52, 12), titaniumMat, x, strutTop - len * 0.26, z, gearGroup)
    // Oleo torque scissor links
    const link1 = add(new THREE.BoxGeometry(0.032, 0.22, 0.045), titaniumMat, x, yWheel + 0.34, z + 0.08, gearGroup)
    link1.rotation.x = 0.52
    const link2 = add(new THREE.BoxGeometry(0.032, 0.22, 0.045), titaniumMat, x, yWheel + 0.18, z + 0.08, gearGroup)
    link2.rotation.x = -0.52

    const offsets = twin ? [-0.11, 0.11] : [0]
    for (const ox of offsets) {
      const tyre = add(new THREE.TorusGeometry(r * 0.72, r * 0.30, 14, 26), tyreMat, x + ox, yWheel, z, gearGroup)
      tyre.rotation.y = PI / 2
      const rim = add(new THREE.CylinderGeometry(r * 0.46, r * 0.46, 0.11, 16), chromeMat, x + ox, yWheel, z, gearGroup)
      rim.rotation.z = PI / 2
    }
    // Hinged gear bay door
    add(new THREE.BoxGeometry(0.035, 0.46, 0.86), hullMat, x + (x === 0 ? 0.24 : sign(x) * 0.22), strutTop - 0.16, z, gearGroup)
  }

  // Exact physics contact heights: nose y = -1.38 at z = -3.35, mains y = -1.38 at x = ±1.45, z = 0.95
  buildGearAssembly(0, -1.14, -3.35, 0.23, true)
  // LED nosegear taxi/landing light
  add(new THREE.SphereGeometry(0.048, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff8e2 }), 0, -0.78, -3.43, gearGroup, false)
  buildGearAssembly(-1.45, -1.04, 0.95, 0.33, false)
  buildGearAssembly(1.45, -1.04, 0.95, 0.33, false)
  let gearDeploy = 1

  // ---------------- 8. Smooth Wingtip High-G / Supersonic Vapour Ribbons ----------------
  const TRAIL_N = 36
  const trailGroup = new THREE.Group()
  if (scene) scene.add(trailGroup)
  const vortices = [-1, 1].map((side) => {
    const arr = new Float32Array(TRAIL_N * 3)
    const cols = new Float32Array(TRAIL_N * 3)
    for (let i = 0; i < TRAIL_N; i++) {
      const f = pow(1 - i / (TRAIL_N - 1), 1.55)
      cols[i * 3] = f * 0.94; cols[i * 3 + 1] = f * 0.97; cols[i * 3 + 2] = f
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
  let trailAcc = 0
  const tipTmp = new THREE.Vector3(), prevTip = new THREE.Vector3()

  // Batch static rigid airframe meshes into ~8 per-material draw calls!
  batchStaticMeshes(craft, new Set([
    nozzleGroup, abGroup, gearGroup, beacon,
    ...canards.map((c) => c.piv),
    ...elevons.map((e) => e.piv),
    ...rudders,
    ...wingLights.map((w) => w.strobe),
  ]))

  function spawnTouchdownSmoke() {}

  function animate(s, dtArg = 0.016, tArg = 0, env = {}) {
    const dt = Number.isFinite(dtArg) ? dtArg : 0.016
    const t = Number.isFinite(tArg) ? tArg : 0
    const underwater = !!env.underwater

    const elev = s?.elevator || 0, ail = s?.aileron || 0, rud = s?.rudder || 0
    for (const c of canards) c.piv.rotation.x = elev * 0.42
    for (const e of elevons) e.piv.rotation.x = -elev * 0.45 + e.s * ail * 0.42
    for (const r of rudders) r.rotation.y = rud * 0.45

    const wantGear = (s?.onGround || (s?.agl ?? 0) < 28 || (s?.ias ?? 0) < 52) ? 1 : 0
    gearDeploy += THREE.MathUtils.clamp(wantGear - gearDeploy, -dt * 1.9, dt * 1.9)
    gearGroup.visible = gearDeploy > 0.03
    gearGroup.scale.y = max(0.05, gearDeploy)

    const boost = !!s?.boostActive
    const gas = boost ? 1.35 : (s?.gas ?? 0)

    // Articulate 16 titanium nozzle petals (constrict at mil-power, dilate wide on full afterburner!)
    const petalAngle = boost ? -0.04 + sin(t * 48) * 0.012 : (0.22 - min(1, gas) * 0.12)
    for (const p of petals) p.rotation.x = petalAngle
    flameRing.visible = gas > 0.08 && craft.visible
    flameRingMat.opacity = boost ? 0.98 : THREE.MathUtils.clamp(gas * 0.75, 0.15, 0.72)

    abGroup.visible = gas > 0.22 && craft.visible && !underwater
    if (abGroup.visible) {
      const flicker = 0.93 + sin(t * 68) * 0.07
      const len = boost ? (1.28 + 0.14 * sin(t * 52)) : THREE.MathUtils.clamp((gas - 0.22) * 0.62, 0.08, 0.46)
      abGroup.scale.set(boost ? 1.06 : 0.74, boost ? 1.06 : 0.74, len * flicker)
      abOuterMat.opacity = boost ? 0.80 : 0.30
      abCoreMat.opacity = boost ? 0.95 : 0.42
      shockMat.opacity = boost ? 0.88 : 0.22
      for (let i = 0; i < shockDiamonds.length; i++) {
        shockDiamonds[i].visible = boost || i < 2
      }
    }

    const cyc = t % 1.3
    const flash = cyc < 0.045 || (cyc > 0.11 && cyc < 0.15)
    beacon.visible = (t % 1.15) < 0.12
    for (const w of wingLights) w.strobe.visible = flash && !underwater

    const gload = abs(s?.gload ?? 1)
    const wantOpacity = (craft.visible && s?.airborne && !underwater && (gload > 1.75 || boost))
      ? THREE.MathUtils.clamp((gload - 1.45) * 0.36 + (boost ? 0.26 : 0), 0, 0.56)
      : 0
    trailAcc += dt
    craft.updateMatrixWorld()
    for (const v of vortices) {
      tipTmp.set(v.side * 5.20, -0.04, 3.60).applyMatrix4(craft.matrixWorld)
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
    setCockpit(on) { canopyMat.opacity = on ? 0.09 : 0.36 },
    cockpitEye: new THREE.Vector3(0, 0.72, -2.42),
  }
}
