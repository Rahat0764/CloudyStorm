// Physical atmosphere (Rayleigh + Mie + Ozone via Three.js r188 SkyMesh),
// night Milky Way & twinkling starfield, 3D NASA-textured Moon with Jochna halo,
// sun lens corona, 3D fly-through cumulus cloud sea, GPU rain/snow/lightning,
// Cascaded Shadow Maps (CSMShadowNode) & dynamic PMREM environment reflections.
import * as THREE from 'three/webgpu'
import { SkyMesh } from 'three/addons/objects/SkyMesh.js'
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import {
  Fn, uniform, attribute, uv, positionLocal, positionWorld, normalLocal, normalWorld,
  cameraPosition, vec2, vec3, vec4, float, mix, smoothstep, clamp, max, min, dot,
  normalize, fract, floor, sin, cos, atan, pow, abs, length, mx_fractal_noise_float, texture,
} from 'three/tsl'
import { loadTexture, assetUrl } from '../core/textures.js'

export const TIME_PRESETS = [
  { name: 'Day cycle', cycle: true, hour: 9.2 },
  { name: 'Golden Dawn', cycle: false, hour: 6.28 },
  { name: 'Tropical Noon', cycle: false, hour: 11.6 },
  { name: "Cox's Sunset", cycle: false, hour: 17.78 },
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

  // Compose Milky Way, twinkling starfield & silver Jochna night glow onto SkyNode
  const baseSkyNode = skyMesh.skyNode
  const nightNode = Fn(() => {
    const dir = normalize(positionLocal)
    const up = clamp(dir.y, 0.0, 1.0)
    // Deep Bengal Jochna night sky gradient
    const zenith = vec3(0.012, 0.026, 0.068)
    const horizon = vec3(0.055, 0.095, 0.175)
    let nightCol = mix(horizon, zenith, pow(up, 0.58))

    // Lunar atmospheric scatter glow around the 3D Moon
    const mDot = max(dot(dir, uMoonDir), 0.0)
    const moonGlow = pow(mDot, 6.0).mul(0.11).add(pow(mDot, 48.0).mul(0.28))
    nightCol = nightCol.add(vec3(0.55, 0.72, 1.0).mul(moonGlow))

    // Diagonal Milky Way galactic band
    const galPlane = abs(dir.x.mul(0.58).add(dir.y.mul(0.62)).sub(dir.z.mul(0.52)))
    const band = smoothstep(0.42, 0.0, galPlane).mul(smoothstep(0.04, 0.35, up))
    const dust = mx_fractal_noise_float(dir.mul(4.5), 4, 2.1, 0.5).mul(0.5).add(0.5)
    nightCol = nightCol.add(vec3(0.055, 0.075, 0.13).mul(band).mul(dust))

    // Two-tier crisp procedural starfield with gentle atmospheric scintillation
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
    nightCol = nightCol.add(starTint.mul(star.mul(3.8)))

    const cloudVeil = float(1.0).sub(uOvercast.mul(0.75))
    return nightCol.mul(uNight).mul(cloudVeil)
  })()

  const flashNode = vec3(0.75, 0.85, 1.0).mul(uLightning.mul(1.8))
  skyMesh.material.colorNode = baseSkyNode.rgb.mul(float(0.2).sub(uNight.mul(0.08))).add(nightNode).add(flashNode)

  // ---------------- 3D Spherical Moon & Sun Corona ----------------
  const celestialGroup = new THREE.Group()
  scene.add(celestialGroup)

  const moonGeo = new THREE.SphereGeometry(520, 48, 36)
  const moonMat = new THREE.MeshBasicNodeMaterial({ fog: false })
  moonMat.colorNode = Fn(() => {
    const tex = texture(moonTex, uv()).rgb
    // Crater contrast & realistic lunar phase + Jochna radiance
    const nrm = normalWorld
    const sunLit = clamp(dot(nrm, uSunDir).mul(1.15).add(0.22), 0.0, 1.0)
    // Ensure at night the moon always exhibits a luminous gibbous/full Jochna face
    const jochnaBoost = uNight.mul(0.62)
    const lit = max(sunLit, jochnaBoost)
    const earthshine = vec3(0.09, 0.13, 0.20)
    const surface = mix(earthshine, tex.mul(vec3(1.22, 1.24, 1.30)).mul(2.15), smoothstep(0.0, 0.45, lit))
    // Subtle limb darkening
    const viewDir = normalize(cameraPosition.sub(positionWorld))
    const limb = pow(clamp(dot(nrm, viewDir), 0.0, 1.0), 0.35)
    return surface.mul(limb)
  })()
  const moonMesh = new THREE.Mesh(moonGeo, moonMat)
  moonMesh.frustumCulled = false
  celestialGroup.add(moonMesh)

  // Soft silver halo billboard around the 3D Moon
  const haloGeo = new THREE.PlaneGeometry(3400, 3400)
  const haloMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  })
  haloMat.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(2.0)
    const r = length(p)
    const glow = pow(clamp(float(1.0).sub(r), 0.0, 1.0), 3.4).mul(0.45)
    return vec3(0.68, 0.82, 1.0).mul(glow).mul(uNight.mul(0.85).add(0.15))
  })()
  haloMat.opacityNode = Fn(() => {
    const r = length(uv().sub(0.5).mul(2.0))
    return pow(clamp(float(1.0).sub(r), 0.0, 1.0), 2.6).mul(0.65)
  })()
  const moonHalo = new THREE.Mesh(haloGeo, haloMat)
  moonHalo.frustumCulled = false
  celestialGroup.add(moonHalo)

  // Warm solar corona / lens bloom disc around the Sun
  const sunHaloGeo = new THREE.PlaneGeometry(4600, 4600)
  const uSunColor = uniform(new THREE.Color(1, 0.94, 0.82))
  const uSunVis = uniform(1)
  const sunHaloMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  })
  sunHaloMat.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(2.0)
    const r = length(p)
    const core = smoothstep(0.085, 0.02, r).mul(2.8)
    const corona = pow(clamp(float(1.0).sub(r), 0.0, 1.0), 4.2).mul(0.32)
    // subtle 6-ray aperture star
    const ang = sin(atan(p.y, p.x).mul(6.0)).mul(0.5).add(0.5)
    const rays = pow(ang, 10.0).mul(pow(clamp(float(1.0).sub(r), 0.0, 1.0), 2.4)).mul(0.22)
    return uSunColor.mul(core.add(corona).add(rays)).mul(uSunVis)
  })()
  sunHaloMat.opacityNode = Fn(() => {
    const r = length(uv().sub(0.5).mul(2.0))
    return clamp(float(1.0).sub(r), 0.0, 1.0).mul(uSunVis)
  })()
  const sunHalo = new THREE.Mesh(sunHaloGeo, sunHaloMat)
  sunHalo.frustumCulled = false
  celestialGroup.add(sunHalo)

  // ---------------- Directional Light + Cascaded Shadow Maps ----------------
  const dirLight = new THREE.DirectionalLight(0xfff6e5, 3.2)
  dirLight.castShadow = true
  scene.add(dirLight)
  scene.add(dirLight.target)

  let csm = null
  function setupShadows() {
    const s = quality.settings
    dirLight.shadow.mapSize.set(s.shadowMapSize, s.shadowMapSize)
    dirLight.shadow.bias = -0.00035
    dirLight.shadow.normalBias = 0.035
    if (csm) { csm.dispose?.(); csm = null }
    if (s.cascades > 1) {
      csm = new CSMShadowNode(dirLight, {
        cascades: s.cascades,
        maxFar: s.shadowFar,
        mode: 'practical',
        lightMargin: 320,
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
      cam.left = -450; cam.right = 450; cam.top = 450; cam.bottom = -450
      cam.near = 10; cam.far = 2200
      cam.updateProjectionMatrix()
    }
  }
  setupShadows()

  const hemiLight = new THREE.HemisphereLight(0x9bd2ff, 0x3f5634, 0.85)
  scene.add(hemiLight)

  // Aerial perspective exponential fog
  const fog = new THREE.FogExp2(0x9ec8e8, 0.000036)
  scene.fog = fog

  // ---------------- 3D Fly-Through Cumulus Cloud Sea ----------------
  const cloudCount = quality.settings.clouds === 'low' ? 120 : quality.settings.clouds === 'medium' ? 220 : 340
  const puffGeo = new THREE.IcosahedronGeometry(1, 2)
  // Pack per-cloud seed & puff height ratio
  const seeds = new Float32Array(cloudCount * 3)
  for (let i = 0; i < cloudCount; i++) {
    seeds[i * 3] = Math.random() * 100
    seeds[i * 3 + 1] = 0.55 + Math.random() * 0.65
    seeds[i * 3 + 2] = Math.random()
  }
  puffGeo.setAttribute('cloudSeed', new THREE.InstancedBufferAttribute(seeds, 3))

  const uCloudTop = uniform(new THREE.Color(1, 0.98, 0.95))
  const uCloudBase = uniform(new THREE.Color(0.54, 0.63, 0.75))
  const uCloudAlpha = uniform(0.72)

  const cloudMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, side: THREE.FrontSide,
  })
  cloudMat.colorNode = Fn(() => {
    const cs = attribute('cloudSeed', 'vec3')
    const nrm = normalize(normalWorld)
    const hGrad = clamp(nrm.y.mul(0.5).add(0.52), 0.0, 1.0)
    const billow = mx_fractal_noise_float(positionWorld.mul(0.0035).add(vec3(cs.x, 0.0, uTime.mul(0.015))), 3, 2.0, 0.5).mul(0.5).add(0.5)
    let col = mix(uCloudBase, uCloudTop, smoothstep(0.12, 0.88, hGrad.mul(0.8).add(billow.mul(0.32))))
    // Silver-lining forward scatter towards sun/moon
    const viewDir = normalize(positionWorld.sub(cameraPosition))
    const lightDir = normalize(mix(uSunDir, uMoonDir, uNight))
    const fwd = pow(max(dot(viewDir, lightDir), 0.0), 6.0).mul(float(1.0).sub(hGrad.mul(0.3)))
    col = col.add(uSunColor.mul(fwd.mul(0.45)))
    col = col.add(vec3(0.7, 0.82, 1.0).mul(uLightning.mul(1.4)))
    return col
  })()
  cloudMat.opacityNode = Fn(() => {
    const nrm = normalize(normalWorld)
    const viewDir = normalize(cameraPosition.sub(positionWorld))
    const rim = pow(clamp(abs(dot(nrm, viewDir)), 0.0, 1.0), 1.45)
    const dist = positionWorld.distance(cameraPosition)
    const nearFade = smoothstep(45.0, 220.0, dist)
    const farFade = float(1.0).sub(smoothstep(16000.0, 26000.0, dist))
    const noiseEdge = mx_fractal_noise_float(positionWorld.mul(0.0055), 3, 2.1, 0.5).mul(0.35).add(0.75)
    return clamp(rim.mul(noiseEdge).mul(uCloudAlpha), 0.0, 0.88).mul(nearFade).mul(farFade)
  })()

  const cloudInst = new THREE.InstancedMesh(puffGeo, cloudMat, cloudCount)
  cloudInst.frustumCulled = false
  scene.add(cloudInst)

  // Arrange clouds into natural cumulus clusters across a 36 km ring
  const cloudHome = []
  const dummy = new THREE.Object3D()
  const clusterCount = Math.max(24, Math.floor(cloudCount / 5))
  const clusters = []
  for (let c = 0; c < clusterCount; c++) {
    clusters.push({
      x: (Math.random() - 0.5) * 34000,
      y: 1220 + Math.random() * 1050,
      z: (Math.random() - 0.5) * 34000,
      r: 320 + Math.random() * 520,
    })
  }
  for (let i = 0; i < cloudCount; i++) {
    const cl = clusters[i % clusterCount]
    const sub = i % 5
    const ang = (sub / 5) * Math.PI * 2 + Math.random() * 0.9
    const rad = sub === 0 ? 0 : cl.r * (0.45 + Math.random() * 0.55)
    const h = {
      x: cl.x + Math.cos(ang) * rad,
      y: cl.y + (sub === 0 ? cl.r * 0.16 : -cl.r * 0.06 + Math.random() * 70),
      z: cl.z + Math.sin(ang) * rad,
      sx: cl.r * (sub === 0 ? 0.95 : 0.58 + Math.random() * 0.35),
      sy: cl.r * (sub === 0 ? 0.46 : 0.28 + Math.random() * 0.18),
      sz: cl.r * (sub === 0 ? 0.85 : 0.52 + Math.random() * 0.35),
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

  // ---------------- CC0 Poly Haven HDRI Environment Reflections ----------------
  try {
    const envMap = await new HDRLoader().loadAsync(assetUrl('hdri/sky_1k.hdr'))
    envMap.mapping = THREE.EquirectangularReflectionMapping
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

  function refreshEnvironment() {
    renderer.setRenderTarget(null)
  }

  function update(dt, time, targetPos, weather, rendererApi) {
    uTime.value = time
    const p = TIME_PRESETS[presetIdx]
    if (p.cycle) hour = (hour + dt * (24 / 420)) % 24 // 7-minute full 24h cycle

    // Solar ephemeris for Bangladesh latitude (~23.7° N)
    const ha = ((hour - 12) / 12) * Math.PI
    const lat = 23.7 * (Math.PI / 180)
    const dec = 14.0 * (Math.PI / 180)
    const sinEl = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)
    const el = Math.asin(Math.max(-1, Math.min(1, sinEl)))
    const az = Math.atan2(-Math.sin(ha) * Math.cos(dec), Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(ha))
    const cosEl = Math.cos(el)
    sunDir.set(Math.sin(az) * cosEl, Math.sin(el), -Math.cos(az) * cosEl).normalize()

    // Moon sits high and luminous opposite the sun (elevated for gorgeous Jochna nights)
    moonDir.set(-sunDir.x * 0.85 + 0.18, Math.max(0.42, -sunDir.y * 0.92 + 0.25), -sunDir.z * 0.85 - 0.15).normalize()
    uSunDir.value.copy(sunDir)
    uMoonDir.value.copy(moonDir)

    const sunY = sunDir.y
    const dayFactor = THREE.MathUtils.smoothstep(sunY, -0.08, 0.18)
    const twilight = THREE.MathUtils.smoothstep(sunY, -0.14, 0.04) * (1 - THREE.MathUtils.smoothstep(sunY, 0.04, 0.26))
    const nightFactor = 1 - THREE.MathUtils.smoothstep(sunY, -0.10, 0.06)
    uNight.value = nightFactor

    const overcast = weather ? weather.overcast : 0.12
    const rain = weather ? weather.rain : 0
    const snow = weather ? weather.snow : 0
    const thunder = weather ? weather.thunder : 0
    uOvercast.value = overcast
    uRain.value = rain
    uSnow.value = snow

    // Thunderstorm lightning pulses
    if (thunder > 0.25) {
      lightningTimer -= dt
      if (lightningTimer <= 0) {
        lightningVal = 0.9 + Math.random() * 0.6
        lightningTimer = 1.4 + Math.random() * 4.2
      }
    }
    lightningVal = Math.max(0, lightningVal - dt * 5.2)
    uLightning.value = lightningVal

    // Update SkyMesh parameters
    skyMesh.position.copy(camera.position)
    skyMesh.sunPosition.value.copy(sunDir)
    skyMesh.rayleigh.value = THREE.MathUtils.lerp(2.1, 2.6, twilight) * (1 - overcast * 0.45)
    skyMesh.mieCoefficient.value = 0.0016 + twilight * 0.01 + overcast * 0.016
    skyMesh.mieDirectionalG.value = 0.82 - overcast * 0.22
    skyMesh.sunSize.value = 1.25 + twilight * 0.55
    skyMesh.showSunDisc.value = sunY > -0.04 ? 1 - overcast * 0.85 : 0
    skyMesh.cloudCoverage.value = THREE.MathUtils.clamp(0.1 + overcast * 0.56, 0.05, 0.94)
    skyMesh.cloudDensity.value = THREE.MathUtils.clamp(0.27 + overcast * 0.50, 0.16, 0.92)

    // Position 3D Moon, Moon Halo & Sun Corona relative to camera
    const skyDist = 21000
    moonMesh.position.copy(camera.position).addScaledVector(moonDir, skyDist)
    moonMesh.lookAt(camera.position)
    moonMesh.rotateY(Math.PI * 0.5)
    moonHalo.position.copy(camera.position).addScaledVector(moonDir, skyDist * 1.03)
    moonHalo.lookAt(camera.position)
    moonMesh.visible = moonHalo.visible = sunY < 0.28

    sunHalo.position.copy(camera.position).addScaledVector(sunDir, skyDist * 1.02)
    sunHalo.lookAt(camera.position)
    uSunVis.value = THREE.MathUtils.smoothstep(sunY, -0.03, 0.08) * (1 - overcast * 0.82)
    uSunColor.value.setRGB(
      1.0,
      THREE.MathUtils.lerp(0.54, 0.96, THREE.MathUtils.smoothstep(sunY, -0.02, 0.38)),
      THREE.MathUtils.lerp(0.28, 0.88, THREE.MathUtils.smoothstep(sunY, 0.0, 0.45)),
    )

    // Primary directional light transitions seamlessly from Sun (day) to silver Jochna Moon (night)
    const activeDir = nightFactor > 0.65 ? moonDir : sunDir
    dirLight.target.position.set(targetPos.x, Math.max(0, targetPos.y * 0.3), targetPos.z)
    dirLight.target.updateMatrixWorld()
    dirLight.position.copy(dirLight.target.position).addScaledVector(activeDir, 1200)

    if (nightFactor > 0.65) {
      // Radiant Bangladeshi Jochna moonlight
      dirLight.color.setRGB(0.74, 0.85, 1.0)
      dirLight.intensity = (0.34 + lightningVal * 2.5) * (1 - overcast * 0.45)
    } else {
      dirLight.color.copy(uSunColor.value)
      dirLight.intensity = (0.55 + 3.15 * dayFactor + 1.1 * twilight) * (1 - overcast * 0.58) + lightningVal * 2.8
    }

    // Hemisphere fill + Aerial Fog color
    const dayFog = new THREE.Color().setRGB(
      THREE.MathUtils.lerp(0.82, 0.42, THREE.MathUtils.smoothstep(sunY, 0.02, 0.35)),
      THREE.MathUtils.lerp(0.52, 0.66, THREE.MathUtils.smoothstep(sunY, 0.0, 0.35)),
      THREE.MathUtils.lerp(0.46, 0.93, THREE.MathUtils.smoothstep(sunY, 0.0, 0.35)),
    )
    const nightFog = new THREE.Color(0.055, 0.095, 0.165)
    const stormFog = new THREE.Color(0.28, 0.33, 0.40)
    fog.color.copy(dayFog).lerp(nightFog, nightFactor).lerp(stormFog, overcast * 0.68)
    // Clearer air at high altitude, mistier in monsoon rain
    const altClear = Math.exp(-Math.max(0, camera.position.y) / 5500)
    fog.density = (0.000017 + overcast * 0.000038 + rain * 0.000048) * (0.35 + 0.65 * altClear)

    hemiLight.color.copy(fog.color).offsetHSL(0, 0.06, 0.12)
    hemiLight.groundColor.setRGB(0.22, 0.28, 0.18).lerp(new THREE.Color(0.06, 0.09, 0.14), nightFactor)
    hemiLight.intensity = THREE.MathUtils.lerp(0.95, 0.12, nightFactor) + overcast * 0.25
    scene.environmentIntensity = THREE.MathUtils.lerp(0.9, 0.14, nightFactor)

    // Cloud sea shading & slow drift wrap around camera
    uCloudTop.value.setRGB(1, 0.98, 0.95)
      .lerp(new THREE.Color(1.0, 0.65, 0.42), twilight * 0.8)
      .lerp(new THREE.Color(0.16, 0.21, 0.32), nightFactor)
      .lerp(new THREE.Color(0.46, 0.50, 0.56), overcast * 0.7)
    uCloudBase.value.setRGB(0.55, 0.64, 0.76)
      .lerp(new THREE.Color(0.38, 0.26, 0.32), twilight * 0.75)
      .lerp(new THREE.Color(0.05, 0.07, 0.12), nightFactor)
      .lerp(new THREE.Color(0.19, 0.22, 0.27), overcast * 0.85)
    uCloudAlpha.value = THREE.MathUtils.clamp(0.56 + overcast * 0.34, 0.45, 0.92)

    // Drift cloud ring smoothly every few seconds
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
        dummy.scale.set(h.sx, h.sy * (1 + overcast * 0.35), h.sz)
        dummy.updateMatrix()
        cloudInst.setMatrixAt(i, dummy.matrix)
      }
      cloudInst.instanceMatrix.needsUpdate = true
    }

    // Precipitation follows camera origin (GPU shader wraps individual drops seamlessly)
    precipMesh.visible = rain > 0.03 || snow > 0.03
    if (precipMesh.visible) precipMesh.position.copy(camera.position)

    // Exposure & bloom strength adaptation
    if (rendererApi) {
      const exp = THREE.MathUtils.lerp(0.5, 0.95, nightFactor)
      rendererApi.exposure.value = exp
      renderer.toneMappingExposure = exp
      rendererApi.bloomStrength.value = THREE.MathUtils.lerp(0.16, 0.28, nightFactor) + twilight * 0.08
    }

    refreshEnvironment(false)
  }

  quality.onChange(() => setupShadows())

  return {
    skyMesh, dirLight, hemiLight, fog, sunDir, moonDir, uSunDir, uMoonDir, uNight, uSunColor,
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
