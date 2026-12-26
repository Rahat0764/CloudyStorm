// Bengal Delta Fast Jet (S2-FJ7):
// Sleek delta-canard supersonic tactical/aerobatic jet with clearcoat metallic skin,
// Bangladesh emerald & crimson roundel livery, bubble canopy + cockpit HUD glass,
// articulated canards, elevons, twin canted rudders, automatic retractable tricycle
// landing gear, wingtip G-vapour ribbons, and glowing Mach-diamond afterburner plume!
import * as THREE from 'three/webgpu'

export function buildBengalJet(scene, craft) {
  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0xc2cedb, roughness: 0.17, metalness: 0.66, clearcoat: 0.90, clearcoatRoughness: 0.08, envMapIntensity: 1.48,
  })
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x222932, roughness: 0.36, metalness: 0.68, envMapIntensity: 1.25,
  })
  const accentGreen = new THREE.MeshPhysicalMaterial({
    color: 0x006a4e, roughness: 0.20, metalness: 0.38, clearcoat: 0.88, clearcoatRoughness: 0.08, envMapIntensity: 1.38,
  })
  const accentRed = new THREE.MeshPhysicalMaterial({
    color: 0xf42a41, roughness: 0.22, metalness: 0.28, clearcoat: 0.88, clearcoatRoughness: 0.08, envMapIntensity: 1.38,
  })
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x163044, roughness: 0.04, metalness: 0.18, transparent: true, opacity: 0.38,
    clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.65, side: THREE.DoubleSide,
  })
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.85 })

  const add = (geo, mat, x = 0, y = 0, z = 0, parent = craft) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = m.receiveShadow = true
    parent.add(m)
    return m
  }

  // ---------------- Fuselage, Ogive Radome & Intakes ----------------
  // Forward nose cone (-Z is nose!)
  const radomeGeo = new THREE.ConeGeometry(0.56, 2.85, 20)
  radomeGeo.scale(1.0, 0.82, 1.0)
  radomeGeo.rotateX(-Math.PI / 2)
  add(radomeGeo, darkMat, 0, -0.06, -5.05)

  // Forward cockpit fuselage blend
  const fwdGeo = new THREE.CylinderGeometry(0.56, 0.82, 2.9, 20)
  fwdGeo.scale(1.05, 0.84, 1.0)
  fwdGeo.rotateX(Math.PI / 2)
  add(fwdGeo, hullMat, 0, 0.0, -2.2)

  // Main center blended wing-body spine
  const midGeo = new THREE.CylinderGeometry(0.84, 0.78, 4.9, 20)
  midGeo.scale(1.22, 0.78, 1.0)
  midGeo.rotateX(Math.PI / 2)
  add(midGeo, hullMat, 0, 0.02, 1.65)

  // Twin side air intakes
  for (const s of [-1, 1]) {
    const intake = add(new THREE.BoxGeometry(0.62, 0.68, 3.6), hullMat, s * 0.92, -0.14, 0.75)
    intake.rotation.y = s * -0.04
    const mouth = add(new THREE.BoxGeometry(0.52, 0.56, 0.18), darkMat, s * 0.92, -0.14, -1.06)
    mouth.rotation.y = s * 0.15
  }

  // Titanium variable exhaust nozzle
  const nozGeo = new THREE.CylinderGeometry(0.60, 0.74, 1.15, 20, 1, true)
  nozGeo.rotateX(-Math.PI / 2)
  add(nozGeo, darkMat, 0, 0.02, 4.62)

  // ---------------- Bubble Canopy & 3D Cockpit Interior ----------------
  const canopyGeo = new THREE.SphereGeometry(0.62, 20, 14)
  canopyGeo.scale(0.86, 0.78, 2.55)
  const canopy = add(canopyGeo, canopyMat, 0, 0.50, -1.95)
  canopy.castShadow = false

  // Ejection seat, glare shield & glowing green holographic HUD combiner glass!
  add(new THREE.BoxGeometry(0.52, 0.78, 0.18), darkMat, 0, 0.36, -1.62)
  add(new THREE.BoxGeometry(0.64, 0.22, 0.65), darkMat, 0, 0.34, -2.72)
  const hudGlassMat = new THREE.MeshBasicMaterial({
    color: 0x55ffaa, transparent: true, opacity: 0.32, side: THREE.DoubleSide,
  })
  const hudGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.18), hudGlassMat)
  hudGlass.position.set(0, 0.56, -2.56)
  hudGlass.rotation.x = -0.52
  craft.add(hudGlass)

  // ---------------- Swept Clipped-Delta Wings & Bangladesh Roundels ----------------
  function makeHalfWing(side) {
    const shape = new THREE.Shape()
    shape.moveTo(0, -1.55)
    shape.lineTo(side * 4.55, 1.75)
    shape.lineTo(side * 4.55, 2.65)
    shape.lineTo(0, 2.95)
    shape.closePath()
    const extrude = new THREE.ExtrudeGeometry(shape, { depth: 0.085, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.04, bevelSegments: 2 })
    extrude.rotateX(Math.PI / 2)
    return extrude
  }
  add(makeHalfWing(1), hullMat, 0.65, -0.02, 0.45)
  add(makeHalfWing(-1), hullMat, -0.65, -0.02, 0.45)

  // Bangladesh Air Force style green/red roundels on upper wings + emerald dorsal spine stripe
  for (const s of [-1, 1]) {
    const rGreen = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.02, 18), accentGreen)
    rGreen.position.set(s * 2.65, 0.055, 1.95)
    craft.add(rGreen)
    const rRed = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.026, 16), accentRed)
    rRed.position.set(s * 2.62, 0.058, 1.95)
    craft.add(rRed)
    // Wingtip missile rail
    const rail = add(new THREE.CylinderGeometry(0.05, 0.05, 1.65, 8), darkMat, s * 5.22, -0.04, 2.45)
    rail.rotation.x = Math.PI / 2
  }
  add(new THREE.BoxGeometry(0.42, 0.08, 3.8), accentGreen, 0, 0.63, 1.4)

  // ---------------- Articulated Canards, Elevons & Twin Canted Tails ----------------
  const canards = []
  for (const s of [-1, 1]) {
    const piv = new THREE.Group()
    piv.position.set(s * 0.85, 0.06, -1.65)
    craft.add(piv)
    const sh = new THREE.Shape()
    sh.moveTo(0, -0.55); sh.lineTo(s * 1.25, 0.35); sh.lineTo(s * 1.25, 0.65); sh.lineTo(0, 0.55); sh.closePath()
    const cg = new THREE.ExtrudeGeometry(sh, { depth: 0.045, bevelEnabled: false })
    cg.rotateX(Math.PI / 2)
    add(cg, accentGreen, 0, 0, 0, piv)
    canards.push({ piv, s })
  }

  const elevons = []
  for (const s of [-1, 1]) {
    const piv = new THREE.Group()
    piv.position.set(s * 2.75, -0.05, 3.25)
    craft.add(piv)
    add(new THREE.BoxGeometry(2.65, 0.06, 0.55), darkMat, 0, 0, 0.28, piv)
    elevons.push({ piv, s })
  }

  const rudders = []
  for (const s of [-1, 1]) {
    const tailGroup = new THREE.Group()
    tailGroup.position.set(s * 0.92, 0.38, 3.35)
    tailGroup.rotation.z = s * -0.24 // outward canted twin tails!
    craft.add(tailGroup)

    const finShape = new THREE.Shape()
    finShape.moveTo(0, 0); finShape.lineTo(1.65, 0); finShape.lineTo(2.15, 1.65); finShape.lineTo(1.15, 1.65); finShape.closePath()
    const fg = new THREE.ExtrudeGeometry(finShape, { depth: 0.06, bevelEnabled: false })
    fg.rotateY(-Math.PI / 2)
    add(fg, accentGreen, 0.03, 0, -0.6, tailGroup)

    // Red sun disc on tail fin
    const sunDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 16), accentRed)
    sunDisc.rotation.z = Math.PI / 2
    sunDisc.position.set(0, 0.85, 0.55)
    tailGroup.add(sunDisc)

    const rPiv = new THREE.Group()
    rPiv.position.set(0, 0.82, 1.18)
    tailGroup.add(rPiv)
    add(new THREE.BoxGeometry(0.05, 1.35, 0.36), darkMat, 0, 0, 0.18, rPiv)
    rudders.push(rPiv)
  }

  // ---------------- Automatic Retractable Tricycle Landing Gear ----------------
  const gearGroup = new THREE.Group()
  craft.add(gearGroup)
  const makeWheel = (x, y, z, r = 0.32) => {
    const strut = add(new THREE.CylinderGeometry(0.055, 0.055, Math.abs(y) - 0.15, 8), darkMat, x, y * 0.5, z, gearGroup)
    const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.18, 14), tyreMat)
    w.rotation.z = Math.PI / 2
    w.position.set(x, y, z)
    w.castShadow = true
    gearGroup.add(w)
    return strut
  }
  makeWheel(0, -1.24, -3.35, 0.26)
  makeWheel(-1.45, -1.22, 0.95, 0.34)
  makeWheel(1.45, -1.22, 0.95, 0.34)
  let gearDeploy = 1

  // ---------------- Glowing Mach-Diamond Afterburner Plume & Navigation Lights ----------------
  const abGroup = new THREE.Group()
  abGroup.position.set(0, 0.02, 5.18)
  craft.add(abGroup)

  const abOuterMat = new THREE.MeshBasicMaterial({
    color: 0xff7b24, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  })
  const abCoreMat = new THREE.MeshBasicMaterial({
    color: 0x7ad7ff, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  })
  const coneOuter = new THREE.ConeGeometry(0.54, 4.4, 16, 1, true)
  coneOuter.rotateX(Math.PI / 2)
  coneOuter.translate(0, 0, 2.2)
  const abOuter = new THREE.Mesh(coneOuter, abOuterMat)
  abGroup.add(abOuter)

  const coneCore = new THREE.ConeGeometry(0.32, 2.8, 14, 1, true)
  coneCore.rotateX(Math.PI / 2)
  coneCore.translate(0, 0, 1.4)
  const abCore = new THREE.Mesh(coneCore, abCoreMat)
  abGroup.add(abCore)

  // Nav lights (port red, starboard green, dorsal strobe)
  const strobeL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2b2b }))
  strobeL.position.set(-5.25, -0.02, 2.65)
  const strobeR = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshBasicMaterial({ color: 0x2bff7a }))
  strobeR.position.set(5.25, -0.02, 2.65)
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }))
  beacon.position.set(0, 0.72, 1.2)
  craft.add(strobeL, strobeR, beacon)

  // ---------------- Smooth Wingtip Supersonic / High-G Vapour Ribbons ----------------
  const TRAIL_N = 34
  const trailGroup = new THREE.Group()
  scene.add(trailGroup)
  const vortices = [-1, 1].map((side) => {
    const arr = new Float32Array(TRAIL_N * 3)
    const cols = new Float32Array(TRAIL_N * 3)
    for (let i = 0; i < TRAIL_N; i++) {
      const f = Math.pow(1 - i / (TRAIL_N - 1), 1.6)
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

  function spawnTouchdownSmoke() {}

  function animate(s, dt, t) {
    for (const c of canards) c.piv.rotation.x = s.elevator * 0.42
    for (const e of elevons) e.piv.rotation.x = -s.elevator * 0.45 + e.s * s.aileron * 0.42
    for (const r of rudders) r.rotation.y = s.rudder * 0.45

    const wantGear = (s.onGround || s.agl < 28 || s.ias < 52) ? 1 : 0
    gearDeploy += THREE.MathUtils.clamp(wantGear - gearDeploy, -dt * 1.8, dt * 1.8)
    gearGroup.visible = gearDeploy > 0.03
    gearGroup.scale.y = Math.max(0.05, gearDeploy)

    const gas = s.boostActive ? 1.35 : s.gas
    abGroup.visible = gas > 0.18 && craft.visible
    if (abGroup.visible) {
      const flicker = 0.92 + Math.sin(t * 62) * 0.08
      const len = s.boostActive ? (1.25 + 0.18 * Math.sin(t * 45)) : THREE.MathUtils.clamp((gas - 0.18) * 0.72, 0.08, 0.55)
      abGroup.scale.set(s.boostActive ? 1.08 : 0.78, s.boostActive ? 1.08 : 0.78, len * flicker)
      abOuterMat.opacity = s.boostActive ? 0.82 : 0.36
      abCoreMat.opacity = s.boostActive ? 0.95 : 0.48
    }

    beacon.visible = (t % 1.1) < 0.09

    // Smooth high-G / transonic wingtip condensation ribbons (only during manoeuvres or boost)
    const wantOpacity = (craft.visible && s.airborne && (Math.abs(s.gload) > 1.85 || s.boostActive))
      ? THREE.MathUtils.clamp((Math.abs(s.gload) - 1.5) * 0.35 + (s.boostActive ? 0.26 : 0), 0, 0.55)
      : 0
    trailAcc += dt
    craft.updateMatrixWorld()
    for (const v of vortices) {
      tipTmp.set(v.side * 5.22, -0.02, 3.1).applyMatrix4(craft.matrixWorld)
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
      v.line.material.opacity += (wantOpacity - v.line.material.opacity) * Math.min(1, dt * 6)
      v.line.visible = craft.visible && v.line.material.opacity > 0.015
    }
    if (trailAcc >= 0.016) trailAcc = 0
  }

  return {
    animate,
    spawnTouchdownSmoke,
    trailMesh: trailGroup,
    setCockpit(on) { canopyMat.opacity = on ? 0.10 : 0.38 },
    cockpitEye: new THREE.Vector3(0, 0.58, -2.05),
  }
}
