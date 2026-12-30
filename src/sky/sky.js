// Physical Bengal Cinematic Atmosphere & Volumetric Cloud Engine:
// - Physical Rayleigh + Mie + Ozone sky dome (Three.js r188 SkyMesh) starting in Golden Hour
// - Shared Directional Mie + Rayleigh Aerial Perspective (`applyAerialPerspective`) filling
//   mountain valleys, jungle horizons & rivers with warm sun-scattered golden haze ("real air"!)
// - 100% GPU-driven Fly-Through Volumetric Cumulus Clouds across low canyon/coastal altitudes
//   (155m – 560m) & upper decks (1050m – 1850m) with Henyey-Greenstein golden silver-lining glow
// - Night Milky Way, twinkling starfield, 3D NASA Moon, GPU rain/lightning & HalfFloat HDRI IBL.
import * as THREE from 'three/webgpu'
import { SkyMesh } from 'three/addons/objects/SkyMesh.js'
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import {
  Fn, uniform, attribute, uv, positionLocal, positionWorld, normalWorld,
  cameraPosition, vec2, vec3, float, mix, smoothstep, clamp, max, min, dot,
  normalize, fract, floor, sin, cos, atan, pow, abs, length, sqrt, exp,
  mx_fractal_noise_float, texture,
} from 'three/tsl'
import { loadTexture, loadCachedHDR, assetUrl } from '../core/textures.js'

export const TIME_PRESETS = [
  { name: 'Golden Hour', cycle: true, hour: 17.10 }, // Low golden-amber sun + valley atmospheric scatter!
  { name: "Cox's Sunset", cycle: false, hour: 17.64 },
  { name: 'Golden Dawn', cycle: false, hour: 6.38 },
  { name: 'Tropical Noon', cycle: false, hour: 11.4 },
  { name: 'Jochna Night', cycle: false, hour: 22.4 },
]

// Build a 256x256 2x2 Procedural Volumetric Cumulus Billow Atlas once at startup (<4ms):
// R,G = 3D cauliflower lobe normal (nx, ny), B = internal self-lighting gradient, A = fluffy cumulus density!
function createCumulusAtlasTexture() {
  const S = 256, H = 128
  const data = new Uint8Array(S * S * 4)
  // 4 distinct multi-lobe cumulus cauliflower cloud formations (one per 128x128 quadrant)
  const presets = [
    [ [0.0, 0.08, 0.56], [-0.36, -0.12, 0.42], [0.38, -0.08, 0.44], [-0.18, 0.34, 0.38], [0.22, 0.28, 0.36], [0.0, -0.22, 0.46] ],
    [ [0.04, 0.04, 0.54], [-0.40, -0.14, 0.40], [0.34, -0.16, 0.44], [-0.24, 0.24, 0.40], [0.26, 0.26, 0.35], [-0.04, 0.38, 0.32] ],
    [ [-0.05, 0.06, 0.55], [-0.38, -0.06, 0.43], [0.40, -0.12, 0.41], [-0.12, 0.32, 0.39], [0.18, -0.24, 0.44], [0.28, 0.20, 0.36] ],
    [ [0.0, 0.02, 0.58], [-0.42, -0.16, 0.39], [0.42, -0.14, 0.39], [-0.22, 0.28, 0.37], [0.22, 0.30, 0.37], [0.0, 0.38, 0.31] ],
  ]
  const fbm2 = (x, y, seed) => {
    const n1 = Math.sin(x * 7.3 + seed) * Math.cos(y * 6.9 - seed * 0.7)
    const n2 = Math.sin(x * 15.1 - y * 11.7 + seed * 1.9) * 0.5
    const n3 = Math.cos(x * 29.3 + y * 24.1 - seed * 2.7) * 0.25
    return (n1 + n2 + n3) / 1.75
  }
  for (let py = 0; py < S; py++) {
    const qy = py >= H ? 1 : 0
    const ly = ((py % H) + 0.5) / H * 2 - 1 // -1 (top) .. +1 (bottom) in image Y -> invert so +Y is cloud top!
    const cy = -ly
    for (let px = 0; px < S; px++) {
      const qx = px >= H ? 1 : 0
      const cx = ((px % H) + 0.5) / H * 2 - 1
      const qIdx = qy * 2 + qx
      const lobes = presets[qIdx]
      const seed = qIdx * 17.3 + 4.1

      const turb = fbm2(cx, cy, seed) * 0.16
      let maxD = 0, wNx = 0, wNy = 0, wSum = 0.0001
      for (let i = 0; i < lobes.length; i++) {
        const [lx0, ly0, lr] = lobes[i]
        const dx = cx - lx0, dy = cy - ly0
        const d = Math.hypot(dx, dy) / lr
        const lobeD = Math.max(0, 1 - d * d)
        if (lobeD > 0) {
          maxD = Math.max(maxD, lobeD)
          wNx += (dx / lr) * lobeD
          wNy += (dy / lr) * lobeD
          wSum += lobeD
        }
      }
      // Flat cumulus condensation base below cy = -0.52 + fluffy FBM cauliflower rim
      const baseCut = THREE.MathUtils.clamp((cy + 0.68) / 0.26, 0, 1)
      let dens = THREE.MathUtils.clamp((maxD + turb) * 1.32, 0, 1) * baseCut
      dens = dens * dens * (3 - 2 * dens)

      const nx = THREE.MathUtils.clamp((wNx / wSum) * 0.78 + fbm2(cx * 1.8, cy * 1.8, seed + 9) * 0.24, -1, 1)
      const ny = THREE.MathUtils.clamp((wNy / wSum) * 0.78 + 0.18 + turb * 0.9, -1, 1)
      const selfLit = THREE.MathUtils.clamp(0.46 + cy * 0.48 + turb * 0.75 + (1 - dens) * 0.14, 0, 1)

      const o = (py * S + px) * 4
      data[o] = Math.round((nx * 0.5 + 0.5) * 255)
      data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255)
      data[o + 2] = Math.round(selfLit * 255)
      data[o + 3] = Math.round(dens * 255)
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

export async function createSkySystem({ scene, renderer, camera, quality, isSoftware = false }) {
  const moonTex = await loadTexture(assetUrl('tex/moon_1024.jpg'), { srgb: true, repeat: false })
  const cumulusAtlas = createCumulusAtlasTexture()

  // ---------------- Physical Sky Dome ----------------
  const skyMesh = new SkyMesh()
  skyMesh.scale.setScalar(48000)
  skyMesh.frustumCulled = false
  skyMesh.material.fog = false
  scene.add(skyMesh)

  const uNight = uniform(0)
  const uTwilight = uniform(0.65)
  const uTime = uniform(0)
  const uMoonDir = uniform(new THREE.Vector3(0, 0.8, -0.6).normalize())
  const uSunDir = uniform(new THREE.Vector3(-0.72, 0.19, -0.66).normalize())
  const uOvercast = uniform(0.12)
  const uLightning = uniform(0)
  const uFogColor = uniform(new THREE.Color(0x6e8fb2))
  const uSunColor = uniform(new THREE.Color(1.0, 0.72, 0.42))
  const uSunScatterColor = uniform(new THREE.Color(1.0, 0.64, 0.30))
  const uHazeDensity = uniform(0.000072)

  // Shared Directional Atmospheric Scattering (4/6 Atmospheric Scattering):
  // Blends cool Rayleigh sky scatter away from the sun with warm Henyey-Greenstein Mie golden
  // valley haze toward the low sun, giving mountains, rivers & forests true 3D atmospheric air!
  function applyAerialPerspective(col, worldPos = positionWorld) {
    const toFrag = worldPos.sub(cameraPosition)
    const dist = length(toFrag)
    const viewDir = toFrag.div(max(dist, float(0.001)))
    // Crisp near-field clarity (< 280m) + gentle warm mist pooled in distant valleys
    const effDist = max(float(0.0), dist.sub(260.0))
    const avgAlt = max(float(0.0), worldPos.y.mul(0.65).add(cameraPosition.y.mul(0.35)))
    const valleyDensity = exp(avgAlt.mul(-0.0016)).mul(0.72).add(0.28)
    const opticalDepth = effDist.mul(uHazeDensity).mul(valleyDensity)
    const haze = clamp(float(1.0).sub(exp(opticalDepth.negate())), 0.0, 0.82)

    const lightDir = normalize(mix(uSunDir, uMoonDir, uNight))
    const mu = max(dot(viewDir, lightDir), 0.0)
    const mieBroad = pow(mu, 3.6).mul(0.52)
    const mieCore = pow(mu, 16.0).mul(0.60)
    const sunAmount = clamp(mieBroad.add(mieCore), 0.0, 0.92).mul(float(1.0).sub(uNight.mul(0.75)))
    // Horizon golden band warmth
    const horizonWarm = smoothstep(0.34, -0.04, abs(viewDir.y)).mul(uTwilight.mul(0.30))
    const scatterTint = mix(uFogColor, uSunScatterColor, clamp(sunAmount.add(horizonWarm), 0.0, 0.92))
    return mix(col, scatterTint, haze)
  }

  // Compose highlight-controlled day/golden-hour sky + Milky Way, twinkling stars & Jochna night glow
  const baseSkyNode = skyMesh.skyNode
  const nightNode = Fn(() => {
    const dir = normalize(positionLocal)
    const up = clamp(dir.y, 0.0, 1.0)
    const zenith = vec3(0.010, 0.022, 0.058)
    const horizon = vec3(0.045, 0.082, 0.152)
    let nightCol = mix(horizon, zenith, pow(up, 0.58))

    const mDot = max(dot(dir, uMoonDir), 0.0)
    const moonGlow = pow(mDot, 7.0).mul(0.09).add(pow(mDot, 52.0).mul(0.24))
    nightCol = nightCol.add(vec3(0.55, 0.72, 1.0).mul(moonGlow))

    const galPlane = abs(dir.x.mul(0.58).add(dir.y.mul(0.62)).sub(dir.z.mul(0.52)))
    const band = smoothstep(0.42, 0.0, galPlane).mul(smoothstep(0.04, 0.35, up))
    const dust = sin(dir.x.mul(11.0).add(dir.z.mul(7.3))).mul(cos(dir.y.mul(13.0).sub(dir.x.mul(5.1)))).mul(0.32).add(0.68)
    nightCol = nightCol.add(vec3(0.05, 0.07, 0.12).mul(band).mul(dust))

    const starGrid = dir.mul(195.0)
    const cell = floor(starGrid)
    const f = fract(starGrid).sub(0.5)
    const h1 = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))).mul(43758.5453))
    const h2 = fract(sin(dot(cell, vec3(269.5, 183.3, 246.1))).mul(29431.8137))
    const jitter = vec3(h1.sub(0.5), h2.sub(0.5), fract(h1.add(h2)).sub(0.5)).mul(0.55)
    const d = length(f.sub(jitter))
    const bright = smoothstep(0.95, 0.9995, h1)
    const twinkle = sin(uTime.mul(2.3).add(h2.mul(40.0))).mul(0.22).add(0.78)
    const star = smoothstep(0.16, 0.015, d).mul(bright).mul(twinkle).mul(smoothstep(0.02, 0.22, up))
    const starTint = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.93, 0.80), h2)
    nightCol = nightCol.add(starTint.mul(star.mul(2.2)))

    const cloudVeil = float(1.0).sub(uOvercast.mul(0.75))
    return nightCol.mul(uNight).mul(cloudVeil)
  })()

  const skyColorControlled = Fn(() => {
    const raw = max(baseSkyNode.rgb, vec3(0.0))
    const dir = normalize(positionWorld.sub(cameraPosition))
    const sunDot = max(dot(dir, uSunDir), 0.0)
    const sunCore = smoothstep(0.9982, 0.99985, sunDot)
    // Smooth highlight shoulder + rich golden-amber Mie aureole around low sun
    const compressed = raw.div(raw.mul(0.52).add(vec3(1.0))).mul(1.24)
    const mieAureole = uSunScatterColor.mul(pow(sunDot, 7.5).mul(0.36).add(pow(sunDot, 36.0).mul(0.45))).mul(float(1.0).sub(uNight))
    const dayRgb = mix(compressed.add(mieAureole), min(raw.add(uSunColor.mul(1.4)), vec3(3.2)), sunCore)
    const flash = vec3(0.72, 0.84, 1.0).mul(uLightning.mul(1.4))
    return dayRgb.mul(float(1.0).sub(uNight.mul(0.90))).add(nightNode).add(flash)
  })()
  skyMesh.material.colorNode = skyColorControlled

  // ---------------- 3D Spherical Moon & Golden Solar Corona ----------------
  const celestialGroup = new THREE.Group()
  scene.add(celestialGroup)

  const moonGeo = new THREE.SphereGeometry(520, 40, 30)
  const moonMat = new THREE.MeshBasicNodeMaterial({ fog: false })
  moonMat.colorNode = Fn(() => {
    const tex = texture(moonTex, uv()).rgb
    const nrm = normalWorld
    const sunLit = clamp(dot(nrm, uSunDir).mul(1.15).add(0.22), 0.0, 1.0)
    const jochnaBoost = uNight.mul(0.64)
    const lit = max(sunLit, jochnaBoost)
    const earthshine = vec3(0.08, 0.12, 0.18)
    const surface = mix(earthshine, tex.mul(vec3(1.12, 1.15, 1.22)).mul(1.55), smoothstep(0.0, 0.45, lit))
    const viewDir = normalize(cameraPosition.sub(positionWorld))
    const limb = pow(clamp(dot(nrm, viewDir), 0.0, 1.0), 0.35)
    return surface.mul(limb)
  })()
  const moonMesh = new THREE.Mesh(moonGeo, moonMat)
  moonMesh.frustumCulled = false
  celestialGroup.add(moonMesh)

  const haloGeo = new THREE.PlaneGeometry(2800, 2800)
  const haloMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  })
  haloMat.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(2.0)
    const r = length(p)
    const glow = pow(clamp(float(1.0).sub(r), 0.0, 1.0), 3.8).mul(0.32)
    return vec3(0.68, 0.82, 1.0).mul(glow).mul(uNight.mul(0.85).add(0.15))
  })()
  haloMat.opacityNode = Fn(() => {
    const r = length(uv().sub(0.5).mul(2.0))
    return pow(clamp(float(1.0).sub(r), 0.0, 1.0), 2.8).mul(0.52)
  })()
  const moonHalo = new THREE.Mesh(haloGeo, haloMat)
  moonHalo.frustumCulled = false
  celestialGroup.add(moonHalo)

  // Cinematic Anamorphic + Radial Solar Corona
  const sunHaloGeo = new THREE.PlaneGeometry(3400, 3400)
  const uSunVis = uniform(1)
  const sunHaloMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  })
  sunHaloMat.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(2.0)
    const r = length(p)
    const core = smoothstep(0.065, 0.010, r).mul(1.75)
    const corona = pow(clamp(float(1.0).sub(r), 0.0, 1.0), 4.8).mul(0.46)
    // Subtle horizontal anamorphic cinema lens streak
    const streak = exp(abs(p.y).mul(-26.0)).mul(pow(clamp(float(1.0).sub(abs(p.x)), 0.0, 1.0), 2.6)).mul(0.28)
    const ang = sin(atan(p.y, p.x).mul(6.0)).mul(0.5).add(0.5)
    const rays = pow(ang, 12.0).mul(pow(clamp(float(1.0).sub(r), 0.0, 1.0), 3.4)).mul(0.12)
    return uSunColor.mul(core.add(corona).add(streak).add(rays)).mul(uSunVis)
  })()
  sunHaloMat.opacityNode = Fn(() => {
    const r = length(uv().sub(0.5).mul(2.0))
    return clamp(float(1.0).sub(r), 0.0, 1.0).mul(uSunVis)
  })()
  const sunHalo = new THREE.Mesh(sunHaloGeo, sunHaloMat)
  sunHalo.frustumCulled = false
  celestialGroup.add(sunHalo)

  // ---------------- Directional Light + Crisp Shadows ----------------
  const dirLight = new THREE.DirectionalLight(0xffe6c2, 2.55)
  dirLight.castShadow = true
  scene.add(dirLight)
  scene.add(dirLight.target)

  let csm = null
  function setupShadows() {
    const s = quality.settings
    dirLight.shadow.mapSize.set(s.shadowMapSize, s.shadowMapSize)
    dirLight.shadow.bias = -0.00028
    dirLight.shadow.normalBias = 0.028
    if (csm) { csm.dispose?.(); csm = null }
    const useCsm = s.cascades > 1 && !quality.isMobile
    if (useCsm) {
      csm = new CSMShadowNode(dirLight, {
        cascades: s.cascades,
        maxFar: s.shadowFar,
        mode: 'practical',
        lightMargin: 280,
      })
      csm.fade = true
      dirLight.shadow.shadowNode = csm
    } else {
      dirLight.shadow.shadowNode = null
      const cam = dirLight.shadow.camera
      cam.left = -240; cam.right = 240; cam.top = 240; cam.bottom = -240
      cam.near = 10; cam.far = 2200
      cam.updateProjectionMatrix()
    }
  }
  setupShadows()

  const hemiLight = new THREE.HemisphereLight(0x8bc6f8, 0x26341e, 0.44)
  scene.add(hemiLight)

  // Scene fallback fog for simple MeshStandardMaterial structures (airport buildings/villages/wildlife)
  const fog = new THREE.FogExp2(0x8cb8dc, 0.000038)
  scene.fog = fog

  // ---------------- 100% GPU Fly-Through Volumetric Cumulus Clouds (5/6 Volumetric Clouds) ----------------
  // Two altitude decks wrapped seamlessly around cameraPosition:
  // 1) Low canyon / coastal fly-through cloud banks (145m – 560m) you actually fly right through!
  // 2) Upper volumetric cumulus deck (1050m – 1850m) for grand sky depth.
  const cloudBase = isSoftware ? 56 : (quality.settings.clouds === 'low' ? 140 : quality.settings.clouds === 'medium' ? 230 : 320)
  // Alpha-blended cloud billboards are pure overdraw; phones get ~60% of the count.
  const cloudCount = quality.isMobile && !isSoftware ? Math.round(cloudBase * 0.6) : cloudBase
  const billowGeo = new THREE.PlaneGeometry(1, 1, 1, 1)
  const cloudPosAttr = new Float32Array(cloudCount * 4) // homeX, homeY, homeZ, radius
  const cloudMetaAttr = new Float32Array(cloudCount * 4) // atlasOffX, atlasOffY, aspectX, rotOffset

  const CLOUD_SPAN = 16500
  const clusterCount = Math.max(16, Math.floor(cloudCount / 4))
  const clusters = []
  let cSeed = 73199
  const cRnd = () => { cSeed = (Math.imul(cSeed, 1664525) + 1013904223) >>> 0; return cSeed / 4294967296 }
  for (let c = 0; c < clusterCount; c++) {
    const lowDeck = c % 3 !== 2 // 67% low fly-through canyon/sea clouds, 33% high cumulus deck!
    clusters.push({
      x: (cRnd() - 0.5) * CLOUD_SPAN,
      y: lowDeck ? (150 + cRnd() * 360) : (980 + cRnd() * 760),
      z: (cRnd() - 0.5) * CLOUD_SPAN,
      r: lowDeck ? (260 + cRnd() * 310) : (540 + cRnd() * 620),
    })
  }
  for (let i = 0; i < cloudCount; i++) {
    const cl = clusters[i % clusterCount]
    const sub = i % 4
    const ang = (sub / 4) * Math.PI * 2 + cRnd() * 0.9
    const rad = sub === 0 ? 0 : cl.r * (0.36 + cRnd() * 0.48)
    cloudPosAttr[i * 4] = cl.x + Math.cos(ang) * rad
    cloudPosAttr[i * 4 + 1] = cl.y + (sub === 0 ? cl.r * 0.10 : (cRnd() - 0.5) * cl.r * 0.20)
    cloudPosAttr[i * 4 + 2] = cl.z + Math.sin(ang) * rad
    cloudPosAttr[i * 4 + 3] = cl.r * (sub === 0 ? 1.28 : 0.84 + cRnd() * 0.42)

    const qIdx = (i + ((cRnd() * 4) | 0)) & 3
    cloudMetaAttr[i * 4] = (qIdx & 1) * 0.5
    cloudMetaAttr[i * 4 + 1] = (qIdx >> 1) * 0.5
    cloudMetaAttr[i * 4 + 2] = 1.42 + cRnd() * 0.54 // wide cumulus aspect
    cloudMetaAttr[i * 4 + 3] = (cRnd() - 0.5) * 0.50
  }
  billowGeo.setAttribute('cloudHome', new THREE.InstancedBufferAttribute(cloudPosAttr, 4))
  billowGeo.setAttribute('cloudMeta', new THREE.InstancedBufferAttribute(cloudMetaAttr, 4))

  const uCamRight = uniform(new THREE.Vector3(1, 0, 0))
  const uCamUp = uniform(new THREE.Vector3(0, 1, 0))
  const uCloudTop = uniform(new THREE.Color(1.0, 0.95, 0.86))
  const uCloudBase = uniform(new THREE.Color(0.25, 0.30, 0.43))
  const uCloudAlpha = uniform(0.76)

  const cloudMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  })

  cloudMat.positionNode = Fn(() => {
    const ch = attribute('cloudHome', 'vec4')
    const cm = attribute('cloudMeta', 'vec4')
    const span = float(CLOUD_SPAN)
    const driftX = ch.x.add(uTime.mul(11.5)).sub(cameraPosition.x)
    const driftZ = ch.z.add(uTime.mul(4.2)).sub(cameraPosition.z)
    const relX = fract(driftX.div(span).add(0.5)).sub(0.5).mul(span)
    const relZ = fract(driftZ.div(span).add(0.5)).sub(0.5).mul(span)

    const ca = cos(cm.w), sa = sin(cm.w)
    const px = positionLocal.x.mul(ca).sub(positionLocal.y.mul(sa)).mul(ch.w.mul(cm.z))
    const py = positionLocal.x.mul(sa).add(positionLocal.y.mul(ca)).mul(ch.w.mul(0.84))
    const worldBillboard = uCamRight.mul(px).add(uCamUp.mul(py))
    // Wrap X/Z seamlessly around cameraPosition while keeping exact world altitude ch.y!
    return vec3(cameraPosition.x.add(relX), ch.y, cameraPosition.z.add(relZ)).add(worldBillboard)
  })()

  const sampleCumulus = () => {
    const cm = attribute('cloudMeta', 'vec4')
    const localUv = clamp(uv(), vec2(0.015, 0.015), vec2(0.985, 0.985))
    return texture(cumulusAtlas, cm.xy.add(localUv.mul(0.5)))
  }

  cloudMat.colorNode = Fn(() => {
    const s = sampleCumulus()
    const nx = s.r.mul(2.0).sub(1.0)
    const ny = s.g.mul(2.0).sub(1.0)
    const nz = sqrt(max(float(1.0).sub(nx.mul(nx)).sub(ny.mul(ny)), 0.04))

    const toFrag = positionWorld.sub(cameraPosition)
    const dist = max(length(toFrag), float(0.001))
    const viewDir = toFrag.div(dist)
    const billowN = normalize(uCamRight.mul(nx).add(uCamUp.mul(ny)).sub(viewDir.mul(nz)))

    const lightDir = normalize(mix(uSunDir, uMoonDir, uNight))
    const ndl = clamp(dot(billowN, lightDir).mul(0.58).add(0.48), 0.0, 1.0)
    let col = mix(uCloudBase, uCloudTop, clamp(s.b.mul(0.58).add(ndl.mul(0.56)), 0.0, 1.0))

    // Henyey-Greenstein Golden Silver-Lining Mie Scattering when flying toward the sun!
    const mu = max(dot(viewDir, lightDir), 0.0)
    const edgeThin = float(1.0).sub(smoothstep(0.18, 0.86, s.a))
    const silver = pow(mu, 3.8).mul(0.76).add(pow(mu, 14.0).mul(0.95)).mul(edgeThin)
    col = col.add(uSunColor.mul(silver))
    col = col.add(vec3(0.7, 0.82, 1.0).mul(uLightning.mul(1.1)))
    return applyAerialPerspective(col, positionWorld)
  })()

  cloudMat.opacityNode = Fn(() => {
    const s = sampleCumulus()
    const dist = positionWorld.distance(cameraPosition)
    const nearFade = smoothstep(6.0, 54.0, dist)
    const farFade = float(1.0).sub(smoothstep(6800.0, 8250.0, dist))
    return clamp(s.a.mul(uCloudAlpha), 0.0, 0.86).mul(nearFade).mul(farFade)
  })()

  const cloudInst = new THREE.InstancedMesh(billowGeo, cloudMat, cloudCount)
  cloudInst.frustumCulled = false
  const dummy = new THREE.Object3D()
  dummy.position.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix()
  for (let i = 0; i < cloudCount; i++) cloudInst.setMatrixAt(i, dummy.matrix)
  cloudInst.instanceMatrix.needsUpdate = true
  scene.add(cloudInst)

  // ---------------- GPU Weather Precipitation (Rain & Snow) ----------------
  const dropCount = isSoftware ? 220 : 1200
  const dropGeo = new THREE.PlaneGeometry(0.016, 0.85)
  const dropSeeds = new Float32Array(dropCount * 3)
  for (let i = 0; i < dropCount; i++) {
    dropSeeds[i * 3] = (Math.random() - 0.5) * 90
    dropSeeds[i * 3 + 1] = Math.random() * 50
    dropSeeds[i * 3 + 2] = (Math.random() - 0.5) * 90
  }
  dropGeo.setAttribute('dropOff', new THREE.InstancedBufferAttribute(dropSeeds, 3))
  const uRain = uniform(0)
  const uSnow = uniform(0)
  const precipMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  })
  precipMat.positionNode = Fn(() => {
    const off = attribute('dropOff', 'vec3')
    const box = float(84.0)
    const fallSpeed = mix(float(28.0), float(3.4), uSnow)
    const relX = fract(off.x.sub(cameraPosition.x).div(box).add(0.5)).sub(0.5).mul(box)
    const relZ = fract(off.z.sub(cameraPosition.z).div(box).add(0.5)).sub(0.5).mul(box)
    const relY = fract(off.y.sub(uTime.mul(fallSpeed)).sub(cameraPosition.y).div(44.0).add(0.5)).sub(0.5).mul(44.0)
    const drift = sin(uTime.mul(1.8).add(off.x)).mul(uSnow.mul(0.8))
    const scaleY = mix(float(1.0), float(0.09), uSnow)
    const scaleX = mix(float(1.0), float(3.2), uSnow)
    const local = vec3(positionLocal.x.mul(scaleX), positionLocal.y.mul(scaleY), positionLocal.z)
    return vec3(relX.add(drift), relY, relZ).add(local)
  })()
  precipMat.colorNode = mix(vec3(0.76, 0.86, 0.98), vec3(0.96, 0.98, 1.0), uSnow)
  precipMat.opacityNode = clamp(uRain.mul(0.2).add(uSnow.mul(0.55)), 0.0, 0.6)

  const precipMesh = new THREE.InstancedMesh(dropGeo, precipMat, dropCount)
  precipMesh.frustumCulled = false
  precipMesh.visible = false
  for (let i = 0; i < dropCount; i++) {
    dummy.position.set(0, 0, 0); dummy.rotation.set(0, (i % 7) * 0.45, 0); dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    precipMesh.setMatrixAt(i, dummy.matrix)
  }
  precipMesh.instanceMatrix.needsUpdate = true
  scene.add(precipMesh)

  // ---------------- CC0 Poly Haven HalfFloat HDRI Environment Reflections ----------------
  try {
    const envMap = await loadCachedHDR(new HDRLoader(), assetUrl('hdri/sky_1k.hdr'))
    scene.environment = envMap
  } catch (err) {
    console.warn('HDRI environment fallback:', err)
  }

  // ---------------- Ephemeris & Update Loop ----------------
  let presetIdx = 0
  let hour = TIME_PRESETS[0].hour
  const sunDir = new THREE.Vector3()
  const moonDir = new THREE.Vector3()
  const dayFogTmp = new THREE.Color()
  const nightFogColor = new THREE.Color(0.042, 0.075, 0.138)
  const stormFogColor = new THREE.Color(0.24, 0.29, 0.36)
  let lightningTimer = 2.5, lightningVal = 0
  let lastShadowExtent = 240

  function refreshEnvironment() {
    renderer.setRenderTarget(null)
  }

  function update(dt, time, targetPos, weather, rendererApi) {
    uTime.value = time
    const p = TIME_PRESETS[presetIdx]
    // Gentle 16-minute cycle so Golden Hour lingers long enough to enjoy!
    if (p.cycle) hour = (hour + dt * (24 / 960)) % 24

    // Solar ephemeris for Bangladesh latitude (~23.7° N)
    const ha = ((hour - 12) / 12) * Math.PI
    const lat = 23.7 * (Math.PI / 180)
    const dec = 14.0 * (Math.PI / 180)
    const sinEl = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)
    const el = Math.asin(Math.max(-1, Math.min(1, sinEl)))
    const az = Math.atan2(-Math.sin(ha) * Math.cos(dec), Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(ha))
    const cosEl = Math.cos(el)
    sunDir.set(Math.sin(az) * cosEl, Math.sin(el), -Math.cos(az) * cosEl).normalize()

    moonDir.set(-sunDir.x * 0.85 + 0.18, Math.max(0.42, -sunDir.y * 0.92 + 0.25), -sunDir.z * 0.85 - 0.15).normalize()
    uSunDir.value.copy(sunDir)
    uMoonDir.value.copy(moonDir)

    const sunY = sunDir.y
    const dayFactor = THREE.MathUtils.smoothstep(sunY, -0.06, 0.24)
    const goldenHour = THREE.MathUtils.smoothstep(sunY, -0.10, 0.06) * (1 - THREE.MathUtils.smoothstep(sunY, 0.14, 0.44))
    const nightFactor = 1 - THREE.MathUtils.smoothstep(sunY, -0.10, 0.05)
    uNight.value = nightFactor
    uTwilight.value = goldenHour

    const overcast = weather ? weather.overcast : 0.12
    const rain = weather ? weather.rain : 0
    const snow = weather ? weather.snow : 0
    const thunder = weather ? weather.thunder : 0
    uOvercast.value = overcast
    uRain.value = rain
    uSnow.value = snow

    if (thunder > 0.25) {
      lightningTimer -= dt
      if (lightningTimer <= 0) {
        lightningVal = 0.85 + Math.random() * 0.5
        lightningTimer = 1.6 + Math.random() * 4.2
      }
    }
    lightningVal = Math.max(0, lightningVal - dt * 5.2)
    uLightning.value = lightningVal

    // SkyMesh Rayleigh + Mie scattering tuned for rich golden-hour atmosphere
    skyMesh.position.copy(camera.position)
    skyMesh.sunPosition.value.copy(sunDir)
    skyMesh.rayleigh.value = THREE.MathUtils.lerp(1.05, 1.85, goldenHour) * (1 - overcast * 0.35)
    skyMesh.mieCoefficient.value = 0.0038 + goldenHour * 0.0095 + overcast * 0.011
    skyMesh.mieDirectionalG.value = 0.86 - overcast * 0.18
    skyMesh.sunSize.value = 1.25 + goldenHour * 0.45
    skyMesh.showSunDisc.value = sunY > -0.04 ? 1 - overcast * 0.85 : 0
    skyMesh.cloudCoverage.value = THREE.MathUtils.clamp(0.36 + overcast * 0.48, 0.18, 0.92)
    skyMesh.cloudDensity.value = THREE.MathUtils.clamp(0.42 + overcast * 0.42, 0.24, 0.90)
    skyMesh.cloudElevation.value = 0.48

    const skyDist = 21000
    moonMesh.position.copy(camera.position).addScaledVector(moonDir, skyDist)
    moonMesh.lookAt(camera.position)
    moonMesh.rotateY(Math.PI * 0.5)
    moonHalo.position.copy(camera.position).addScaledVector(moonDir, skyDist * 1.03)
    moonHalo.lookAt(camera.position)
    moonMesh.visible = moonHalo.visible = sunY < 0.26

    sunHalo.position.copy(camera.position).addScaledVector(sunDir, skyDist * 1.02)
    sunHalo.lookAt(camera.position)
    uSunVis.value = THREE.MathUtils.smoothstep(sunY, -0.03, 0.08) * (1 - overcast * 0.82)
    uSunColor.value.setRGB(
      1.0,
      THREE.MathUtils.lerp(0.54, 0.95, THREE.MathUtils.smoothstep(sunY, -0.02, 0.40)),
      THREE.MathUtils.lerp(0.24, 0.86, THREE.MathUtils.smoothstep(sunY, 0.02, 0.46)),
    )
    uSunScatterColor.value.setRGB(
      1.0,
      THREE.MathUtils.lerp(0.50, 0.86, THREE.MathUtils.smoothstep(sunY, 0.0, 0.42)),
      THREE.MathUtils.lerp(0.20, 0.72, THREE.MathUtils.smoothstep(sunY, 0.04, 0.48)),
    ).lerp(stormFogColor, overcast * 0.65)

    // Primary directional light + dynamic shadow frustum
    const activeDir = nightFactor > 0.65 ? moonDir : sunDir
    dirLight.target.position.set(targetPos.x, Math.max(0, Math.min(targetPos.y, 450)), targetPos.z)
    dirLight.target.updateMatrixWorld()
    dirLight.position.copy(dirLight.target.position).addScaledVector(activeDir, 1100)

    if (!csm) {
      const wantExt = Math.round(THREE.MathUtils.clamp(190 + Math.max(0, camera.position.y) * 0.85, 190, 680))
      if (Math.abs(wantExt - lastShadowExtent) > 28) {
        lastShadowExtent = wantExt
        const cam = dirLight.shadow.camera
        cam.left = -wantExt; cam.right = wantExt; cam.top = wantExt; cam.bottom = -wantExt
        cam.updateProjectionMatrix()
      }
    }

    if (nightFactor > 0.65) {
      dirLight.color.setRGB(0.72, 0.84, 1.0)
      dirLight.intensity = (0.95 + lightningVal * 2.1) * (1 - overcast * 0.42)
    } else {
      dirLight.color.copy(uSunColor.value)
      dirLight.intensity = (0.62 + 2.05 * dayFactor + 1.05 * goldenHour) * (1 - overcast * 0.50) + lightningVal * 2.2
    }

    // Rich deep azure Rayleigh anti-solar atmosphere color + warm golden Mie scatter density
    const sunElevT = THREE.MathUtils.smoothstep(sunY, 0.02, 0.42)
    dayFogTmp.setRGB(
      THREE.MathUtils.lerp(0.42, 0.30, sunElevT),
      THREE.MathUtils.lerp(0.48, 0.56, sunElevT),
      THREE.MathUtils.lerp(0.70, 0.88, sunElevT),
    )
    fog.color.copy(dayFogTmp).lerp(nightFogColor, nightFactor).lerp(stormFogColor, overcast * 0.68)
    uFogColor.value.copy(fog.color)

    const altClear = Math.exp(-Math.max(0, camera.position.y) / 5500)
    // Crisp, vivid air: distant mountains & jungle keep true color instead of pale grey washout!
    const hazeBase = 0.000025 + goldenHour * 0.000014 + overcast * 0.000042 + rain * 0.000048
    uHazeDensity.value = hazeBase * (0.35 + 0.65 * altClear)
    fog.density = uHazeDensity.value * 0.58

    hemiLight.color.copy(fog.color).offsetHSL(0, 0.08, 0.08)
    hemiLight.groundColor.setRGB(0.15, 0.18, 0.11).lerp(new THREE.Color(0.03, 0.05, 0.08), nightFactor)
    hemiLight.intensity = THREE.MathUtils.lerp(0.48, 0.24, nightFactor) + overcast * 0.14
    scene.environmentIntensity = THREE.MathUtils.lerp(0.64, 0.24, nightFactor)

    // Update GPU camera basis uniforms for zero-CPU volumetric cloud billboards!
    camera.updateMatrixWorld()
    const me = camera.matrixWorld.elements
    uCamRight.value.set(me[0], me[1], me[2]).normalize()
    uCamUp.value.set(me[4], me[5], me[6]).normalize()
    cloudInst.position.copy(camera.position)

    uCloudTop.value.setRGB(0.99, 0.97, 0.94)
      .lerp(new THREE.Color(1.0, 0.72, 0.46), goldenHour * 0.85)
      .lerp(new THREE.Color(0.36, 0.46, 0.64), nightFactor)
      .lerp(new THREE.Color(0.44, 0.48, 0.54), overcast * 0.7)
    uCloudBase.value.setRGB(0.36, 0.44, 0.56)
      .lerp(new THREE.Color(0.34, 0.24, 0.30), goldenHour * 0.80)
      .lerp(new THREE.Color(0.10, 0.15, 0.24), nightFactor)
      .lerp(new THREE.Color(0.16, 0.19, 0.24), overcast * 0.85)
    uCloudAlpha.value = THREE.MathUtils.clamp(0.48 + overcast * 0.22, 0.38, 0.72)

    precipMesh.visible = rain > 0.03 || snow > 0.03
    if (precipMesh.visible) precipMesh.position.copy(camera.position)

    if (rendererApi) {
      const exp = THREE.MathUtils.lerp(0.90, 1.12, nightFactor) + goldenHour * 0.04
      rendererApi.exposure.value = exp
      renderer.toneMappingExposure = exp
      rendererApi.bloomStrength.value = THREE.MathUtils.lerp(0.085, 0.15, nightFactor) + goldenHour * 0.045
    }

    refreshEnvironment(false)
  }

  quality.onChange(() => setupShadows())

  return {
    skyMesh, dirLight, hemiLight, fog, sunDir, moonDir,
    uSunDir, uMoonDir, uNight, uTwilight, uSunColor, uSunScatterColor, uFogColor, uHazeDensity,
    applyAerialPerspective,
    get hour() { return hour },
    get isNight() { return uNight.value > 0.45 },
    presetName() { return TIME_PRESETS[presetIdx].name },
    cyclePreset() {
      presetIdx = (presetIdx + 1) % TIME_PRESETS.length
      hour = TIME_PRESETS[presetIdx].hour
      refreshEnvironment(true)
      return TIME_PRESETS[presetIdx].name
    },
    update,
    refreshEnvironment,
  }
}
