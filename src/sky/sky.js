// Physical Bengal Atmosphere (Rayleigh + Mie + Ozone + 3D volumetric slab clouds via Three.js r188 SkyMesh),
// highlight-shoulder tone control (zero horizon whiteout!), night Milky Way & twinkling starfield,
// 3D NASA-textured Moon with Jochna halo, fly-through cumulus wisps, GPU rain/snow/lightning,
// crisp dynamic-frustum / CSM shadows & HalfFloatType CC0 HDRI reflections.
import * as THREE from 'three/webgpu'
import { SkyMesh } from 'three/addons/objects/SkyMesh.js'
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import {
  Fn, uniform, attribute, uv, positionLocal, positionWorld, normalWorld,
  cameraPosition, vec3, float, mix, smoothstep, clamp, max, min, dot,
  normalize, fract, floor, sin, cos, atan, pow, abs, length, mx_fractal_noise_float, texture,
} from 'three/tsl'
import { loadTexture, loadCachedHDR, assetUrl } from '../core/textures.js'

export const TIME_PRESETS = [
  { name: 'Day cycle', cycle: true, hour: 15.8 }, // starts in dramatic golden afternoon light!
  { name: 'Golden Dawn', cycle: false, hour: 6.36 },
  { name: 'Tropical Noon', cycle: false, hour: 11.4 },
  { name: "Cox's Sunset", cycle: false, hour: 17.68 },
  { name: 'Jochna Night', cycle: false, hour: 22.4 },
]

export async function createSkySystem({ scene, renderer, camera, quality }) {
  const moonTex = await loadTexture(assetUrl('tex/moon_1024.jpg'), { srgb: true, repeat: false })

  // ---------------- Physical Sky Dome ----------------
  const skyMesh = new SkyMesh()
  skyMesh.scale.setScalar(48000)
  skyMesh.frustumCulled = false
  skyMesh.material.fog = false
  scene.add(skyMesh)

  const uNight = uniform(0)
  const uTime = uniform(0)
  const uMoonDir = uniform(new THREE.Vector3(0, 0.8, -0.6).normalize())
  const uSunDir = uniform(new THREE.Vector3(0.4, 0.7, -0.5).normalize())
  const uOvercast = uniform(0.15)
  const uLightning = uniform(0)
  const uFogColor = uniform(new THREE.Color(0x88b8de))

  // Compose rich highlight-controlled day sky + Milky Way, twinkling starfield & Jochna night glow
  const baseSkyNode = skyMesh.skyNode
  const nightNode = Fn(() => {
    const dir = normalize(positionLocal)
    const up = clamp(dir.y, 0.0, 1.0)
    const zenith = vec3(0.010, 0.022, 0.058)
    const horizon = vec3(0.045, 0.082, 0.152)
    let nightCol = mix(horizon, zenith, pow(up, 0.58))

    // Lunar atmospheric scatter glow around the 3D Moon
    const mDot = max(dot(dir, uMoonDir), 0.0)
    const moonGlow = pow(mDot, 7.0).mul(0.09).add(pow(mDot, 52.0).mul(0.24))
    nightCol = nightCol.add(vec3(0.55, 0.72, 1.0).mul(moonGlow))

    // Diagonal Milky Way galactic band
    const galPlane = abs(dir.x.mul(0.58).add(dir.y.mul(0.62)).sub(dir.z.mul(0.52)))
    const band = smoothstep(0.42, 0.0, galPlane).mul(smoothstep(0.04, 0.35, up))
    const dust = mx_fractal_noise_float(dir.mul(4.5), 4, 2.1, 0.5).mul(0.5).add(0.5)
    nightCol = nightCol.add(vec3(0.05, 0.07, 0.12).mul(band).mul(dust))

    // Crisp procedural starfield with gentle atmospheric scintillation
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

  // Smooth highlight shoulder prevents Preetham horizon radiance from ever washing out into white glare,
  // while keeping the concentrated solar disc bright and crisp!
  const skyColorControlled = Fn(() => {
    const raw = max(baseSkyNode.rgb, vec3(0.0))
    const dir = normalize(positionWorld.sub(cameraPosition))
    const sunDot = max(dot(dir, uSunDir), 0.0)
    const sunCore = smoothstep(0.9985, 0.99985, sunDot)
    const compressed = raw.div(raw.mul(0.56).add(vec3(1.0))).mul(1.22)
    const dayRgb = mix(compressed, min(raw, vec3(2.8)), sunCore)
    const flash = vec3(0.72, 0.84, 1.0).mul(uLightning.mul(1.4))
    return dayRgb.mul(float(1.0).sub(uNight.mul(0.90))).add(nightNode).add(flash)
  })()
  skyMesh.material.colorNode = skyColorControlled

  // ---------------- 3D Spherical Moon & Subtle Solar Corona ----------------
  const celestialGroup = new THREE.Group()
  scene.add(celestialGroup)

  const moonGeo = new THREE.SphereGeometry(520, 48, 36)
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

  // Compact delicate solar aperture corona (never washes out the horizon!)
  const sunHaloGeo = new THREE.PlaneGeometry(2200, 2200)
  const uSunColor = uniform(new THREE.Color(1, 0.94, 0.82))
  const uSunVis = uniform(1)
  const sunHaloMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  })
  sunHaloMat.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(2.0)
    const r = length(p)
    const core = smoothstep(0.075, 0.015, r).mul(1.35)
    const corona = pow(clamp(float(1.0).sub(r), 0.0, 1.0), 6.2).mul(0.28)
    const ang = sin(atan(p.y, p.x).mul(6.0)).mul(0.5).add(0.5)
    const rays = pow(ang, 12.0).mul(pow(clamp(float(1.0).sub(r), 0.0, 1.0), 3.4)).mul(0.12)
    return uSunColor.mul(core.add(corona).add(rays)).mul(uSunVis)
  })()
  sunHaloMat.opacityNode = Fn(() => {
    const r = length(uv().sub(0.5).mul(2.0))
    return clamp(float(1.0).sub(r), 0.0, 1.0).mul(uSunVis)
  })()
  const sunHalo = new THREE.Mesh(sunHaloGeo, sunHaloMat)
  sunHalo.frustumCulled = false
  celestialGroup.add(sunHalo)

  // ---------------- Directional Light + Crisp Shadows ----------------
  const dirLight = new THREE.DirectionalLight(0xfff5e4, 2.45)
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
      // Do NOT assign csm.camera here: CSMShadowNode.setup() only runs its
      // _init() (which builds the cascade shadow nodes) while camera is null.
      // Pre-assigning it left _shadowNodes empty and crashed material builds
      // ("reading 'oneMinus'"), turning every lit surface black.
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

  // Restrained ambient fill so tree canopies, wings, cliffs & runway buildings have deep 3D shadow contrast!
  const hemiLight = new THREE.HemisphereLight(0x8bc6f8, 0x2a3a22, 0.42)
  scene.add(hemiLight)

  // Clear near-field air + smooth distant aerial perspective
  const fog = new THREE.FogExp2(0x8cb8dc, 0.000018)
  scene.fog = fog

  // ---------------- Soft Fly-Through Cumulus Cloud Layer ----------------
  const cloudCount = quality.settings.clouds === 'low' ? 95 : quality.settings.clouds === 'medium' ? 170 : 250
  const puffGeo = new THREE.IcosahedronGeometry(1, 2)
  const seeds = new Float32Array(cloudCount * 3)
  for (let i = 0; i < cloudCount; i++) {
    seeds[i * 3] = Math.random() * 100
    seeds[i * 3 + 1] = 0.55 + Math.random() * 0.65
    seeds[i * 3 + 2] = Math.random()
  }
  puffGeo.setAttribute('cloudSeed', new THREE.InstancedBufferAttribute(seeds, 3))

  const uCloudTop = uniform(new THREE.Color(0.98, 0.96, 0.93))
  const uCloudBase = uniform(new THREE.Color(0.32, 0.40, 0.52))
  const uCloudAlpha = uniform(0.38)

  const cloudMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, side: THREE.FrontSide,
  })
  cloudMat.colorNode = Fn(() => {
    const cs = attribute('cloudSeed', 'vec3')
    const nrm = normalize(normalWorld)
    const hGrad = clamp(nrm.y.mul(0.5).add(0.52), 0.0, 1.0)
    const billow = mx_fractal_noise_float(positionWorld.mul(0.0032).add(vec3(cs.x, 0.0, uTime.mul(0.012))), 3, 2.0, 0.5).mul(0.5).add(0.5)
    let col = mix(uCloudBase, uCloudTop, smoothstep(0.14, 0.86, hGrad.mul(0.78).add(billow.mul(0.34))))
    const viewDir = normalize(positionWorld.sub(cameraPosition))
    const lightDir = normalize(mix(uSunDir, uMoonDir, uNight))
    const fwd = pow(max(dot(viewDir, lightDir), 0.0), 7.0).mul(float(1.0).sub(hGrad.mul(0.3)))
    col = col.add(uSunColor.mul(fwd.mul(0.32)))
    col = col.add(vec3(0.7, 0.82, 1.0).mul(uLightning.mul(1.1)))
    return col
  })()
  cloudMat.opacityNode = Fn(() => {
    const nrm = normalize(normalWorld)
    const viewDir = normalize(cameraPosition.sub(positionWorld))
    const rim = pow(clamp(abs(dot(nrm, viewDir)), 0.0, 1.0), 2.15)
    const dist = positionWorld.distance(cameraPosition)
    const nearFade = smoothstep(85.0, 340.0, dist)
    const farFade = float(1.0).sub(smoothstep(14000.0, 24000.0, dist))
    const noiseEdge = mx_fractal_noise_float(positionWorld.mul(0.0052), 3, 2.1, 0.5).mul(0.48).add(0.58)
    return clamp(rim.mul(noiseEdge).mul(uCloudAlpha), 0.0, 0.56).mul(nearFade).mul(farFade)
  })()

  const cloudInst = new THREE.InstancedMesh(puffGeo, cloudMat, cloudCount)
  cloudInst.frustumCulled = false
  scene.add(cloudInst)

  const cloudHome = []
  const dummy = new THREE.Object3D()
  const clusterCount = Math.max(20, Math.floor(cloudCount / 5))
  const clusters = []
  for (let c = 0; c < clusterCount; c++) {
    clusters.push({
      x: (Math.random() - 0.5) * 34000,
      y: 1380 + Math.random() * 1050,
      z: (Math.random() - 0.5) * 34000,
      r: 360 + Math.random() * 540,
    })
  }
  for (let i = 0; i < cloudCount; i++) {
    const cl = clusters[i % clusterCount]
    const sub = i % 5
    const ang = (sub / 5) * Math.PI * 2 + Math.random() * 0.9
    const rad = sub === 0 ? 0 : cl.r * (0.45 + Math.random() * 0.55)
    const h = {
      x: cl.x + Math.cos(ang) * rad,
      y: cl.y + (sub === 0 ? cl.r * 0.14 : -cl.r * 0.05 + Math.random() * 60),
      z: cl.z + Math.sin(ang) * rad,
      sx: cl.r * (sub === 0 ? 1.15 : 0.68 + Math.random() * 0.4),
      sy: cl.r * (sub === 0 ? 0.36 : 0.22 + Math.random() * 0.14),
      sz: cl.r * (sub === 0 ? 1.05 : 0.62 + Math.random() * 0.38),
      ry: Math.random() * Math.PI * 2,
    }
    cloudHome.push(h)
    dummy.position.set(h.x, h.y, h.z)
    dummy.rotation.set(0, h.ry, 0)
    dummy.scale.set(h.sx, h.sy, h.sz)
    dummy.updateMatrix()
    cloudInst.setMatrixAt(i, dummy.matrix)
  }
  cloudInst.instanceMatrix.needsUpdate = true

  // ---------------- GPU Weather Precipitation (Rain & Snow) ----------------
  const dropCount = 1600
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
  let lightningTimer = 2.5, lightningVal = 0
  let lastShadowExtent = 240

  function refreshEnvironment() {
    renderer.setRenderTarget(null)
  }

  function update(dt, time, targetPos, weather, rendererApi) {
    uTime.value = time
    const p = TIME_PRESETS[presetIdx]
    if (p.cycle) hour = (hour + dt * (24 / 480)) % 24 // 8-minute full 24h cycle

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
    const dayFactor = THREE.MathUtils.smoothstep(sunY, -0.08, 0.22)
    const twilight = THREE.MathUtils.smoothstep(sunY, -0.14, 0.05) * (1 - THREE.MathUtils.smoothstep(sunY, 0.05, 0.30))
    const nightFactor = 1 - THREE.MathUtils.smoothstep(sunY, -0.10, 0.06)
    uNight.value = nightFactor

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

    // Tuned SkyMesh parameters: rich cobalt sky + volumetric self-shadowed slab clouds
    skyMesh.position.copy(camera.position)
    skyMesh.sunPosition.value.copy(sunDir)
    skyMesh.rayleigh.value = THREE.MathUtils.lerp(0.92, 1.55, twilight) * (1 - overcast * 0.35)
    skyMesh.mieCoefficient.value = 0.0028 + twilight * 0.0065 + overcast * 0.011
    skyMesh.mieDirectionalG.value = 0.84 - overcast * 0.20
    skyMesh.sunSize.value = 1.1 + twilight * 0.35
    skyMesh.showSunDisc.value = sunY > -0.04 ? 1 - overcast * 0.85 : 0
    skyMesh.cloudCoverage.value = THREE.MathUtils.clamp(0.38 + overcast * 0.48, 0.18, 0.92)
    skyMesh.cloudDensity.value = THREE.MathUtils.clamp(0.44 + overcast * 0.42, 0.24, 0.90)
    skyMesh.cloudElevation.value = 0.52

    const skyDist = 21000
    moonMesh.position.copy(camera.position).addScaledVector(moonDir, skyDist)
    moonMesh.lookAt(camera.position)
    moonMesh.rotateY(Math.PI * 0.5)
    moonHalo.position.copy(camera.position).addScaledVector(moonDir, skyDist * 1.03)
    moonHalo.lookAt(camera.position)
    moonMesh.visible = moonHalo.visible = sunY < 0.26

    sunHalo.position.copy(camera.position).addScaledVector(sunDir, skyDist * 1.02)
    sunHalo.lookAt(camera.position)
    uSunVis.value = THREE.MathUtils.smoothstep(sunY, -0.02, 0.09) * (1 - overcast * 0.85)
    uSunColor.value.setRGB(
      1.0,
      THREE.MathUtils.lerp(0.56, 0.95, THREE.MathUtils.smoothstep(sunY, -0.02, 0.38)),
      THREE.MathUtils.lerp(0.30, 0.86, THREE.MathUtils.smoothstep(sunY, 0.0, 0.45)),
    )

    // Primary directional light + dynamic tight shadow frustum around aircraft for crisp runway/tree shadows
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
      dirLight.intensity = (0.48 + 2.05 * dayFactor + 0.85 * twilight) * (1 - overcast * 0.52) + lightningVal * 2.2
    }

    // Balanced atmospheric fog color (deep sapphire-cerulean day, golden dusk, deep indigo night)
    const dayFog = new THREE.Color().setRGB(
      THREE.MathUtils.lerp(0.80, 0.48, THREE.MathUtils.smoothstep(sunY, 0.02, 0.36)),
      THREE.MathUtils.lerp(0.52, 0.68, THREE.MathUtils.smoothstep(sunY, 0.0, 0.36)),
      THREE.MathUtils.lerp(0.42, 0.86, THREE.MathUtils.smoothstep(sunY, 0.0, 0.36)),
    )
    const nightFog = new THREE.Color(0.042, 0.075, 0.138)
    const stormFog = new THREE.Color(0.24, 0.29, 0.36)
    fog.color.copy(dayFog).lerp(nightFog, nightFactor).lerp(stormFog, overcast * 0.68)
    uFogColor.value.copy(fog.color)

    const altClear = Math.exp(-Math.max(0, camera.position.y) / 6000)
    fog.density = (0.000017 + overcast * 0.000032 + rain * 0.000042) * (0.35 + 0.65 * altClear)

    // Restrained hemisphere + HDRI ambient for dramatic STRADA-grade 3D shadow depth!
    hemiLight.color.copy(fog.color).offsetHSL(0, 0.06, 0.08)
    hemiLight.groundColor.setRGB(0.14, 0.18, 0.11).lerp(new THREE.Color(0.03, 0.05, 0.08), nightFactor)
    hemiLight.intensity = THREE.MathUtils.lerp(0.42, 0.24, nightFactor) + overcast * 0.14
    scene.environmentIntensity = THREE.MathUtils.lerp(0.54, 0.22, nightFactor)

    // Fly-through cloud shading
    uCloudTop.value.setRGB(0.97, 0.95, 0.92)
      .lerp(new THREE.Color(0.98, 0.62, 0.40), twilight * 0.8)
      .lerp(new THREE.Color(0.36, 0.46, 0.64), nightFactor)
      .lerp(new THREE.Color(0.42, 0.46, 0.52), overcast * 0.7)
    uCloudBase.value.setRGB(0.34, 0.42, 0.54)
      .lerp(new THREE.Color(0.30, 0.21, 0.27), twilight * 0.75)
      .lerp(new THREE.Color(0.10, 0.15, 0.24), nightFactor)
      .lerp(new THREE.Color(0.16, 0.19, 0.24), overcast * 0.85)
    uCloudAlpha.value = THREE.MathUtils.clamp(0.32 + overcast * 0.24, 0.26, 0.62)

    const span = 34000
    if ((Math.floor(time * 10) % 6) === 0) {
      for (let i = 0; i < cloudCount; i++) {
        const h = cloudHome[i]
        let wx = h.x + time * 7.5 - camera.position.x
        let wz = h.z + time * 2.8 - camera.position.z
        wx = ((((wx + span * 0.5) % span) + span) % span) - span * 0.5 + camera.position.x
        wz = ((((wz + span * 0.5) % span) + span) % span) - span * 0.5 + camera.position.z
        dummy.position.set(wx, h.y, wz)
        dummy.rotation.set(0, h.ry, 0)
        dummy.scale.set(h.sx, h.sy * (1 + overcast * 0.3), h.sz)
        dummy.updateMatrix()
        cloudInst.setMatrixAt(i, dummy.matrix)
      }
      cloudInst.instanceMatrix.needsUpdate = true
    }

    precipMesh.visible = rain > 0.03 || snow > 0.03
    if (precipMesh.visible) precipMesh.position.copy(camera.position)

    if (rendererApi) {
      const exp = THREE.MathUtils.lerp(0.86, 1.10, nightFactor)
      rendererApi.exposure.value = exp
      renderer.toneMappingExposure = exp
      rendererApi.bloomStrength.value = THREE.MathUtils.lerp(0.065, 0.14, nightFactor) + twilight * 0.03
    }

    refreshEnvironment(false)
  }

  quality.onChange(() => setupShadows())

  return {
    skyMesh, dirLight, hemiLight, fog, sunDir, moonDir, uSunDir, uMoonDir, uNight, uSunColor, uFogColor,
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
