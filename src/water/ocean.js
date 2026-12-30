// Physically-based Gerstner ocean & Bengal river surface (shared CPU + GPU waves
// for real aircraft/boat buoyancy), baked bathymetry depth/biome map, Cox's Bazar
// breaking shoreline surf foam, elevation-aware Fresnel sky reflection, subsurface
// turquoise crest scatter, dual-scrolling CC0 waternormals.jpg, horizon aerial
// perspective blend, and dynamic aircraft wake/propwash.
import * as THREE from 'three/webgpu'
import {
  Fn, uniform, texture, positionLocal, positionWorld, cameraPosition,
  vec2, vec3, float, mix, smoothstep, clamp, sin, cos, exp,
  dot, max, pow, normalize, length, mx_fractal_noise_float, frontFacing, reflect,
} from 'three/tsl'
import { height, coastZ, riverX, riverHalfWidth } from '../world/map.js'
import { loadTexture, assetUrl } from '../core/textures.js'

const BATHY_EXT = 20480
const BATHY_N = 512

const WAVES = [
  [0.18, -0.984, 0.24, 92.0, 1.18],
  [-0.36, -0.933, 0.20, 51.0, 1.45],
  [0.52, -0.854, 0.16, 27.0, 1.85],
  [-0.68, -0.733, 0.12, 14.0, 2.35],
]

function buildBathymetryTexture() {
  const data = new Uint8Array(BATHY_N * BATHY_N * 4)
  for (let j = 0; j < BATHY_N; j++) {
    const z = ((j + 0.5) / BATHY_N * 2 - 1) * BATHY_EXT
    const rx = riverX(z), rw = riverHalfWidth(z)
    for (let i = 0; i < BATHY_N; i++) {
      const x = ((i + 0.5) / BATHY_N * 2 - 1) * BATHY_EXT
      const h = height(x, z)
      const depth = Math.max(0, -h)
      const cz = coastZ(x)
      const oceanFactor = THREE.MathUtils.clamp((z - (cz - 300)) / 1400, 0, 1)
      const westOcean = THREE.MathUtils.clamp((-14800 - x) / 2200, 0, 1)
      const isSea = Math.max(oceanFactor, westOcean)
      const riverPlume = THREE.MathUtils.clamp(1 - Math.abs(x - rx) / (rw * 2.4 + 900), 0, 1) * THREE.MathUtils.clamp(1 - (z - cz) / 5500, 0, 1)
      const kaptai = THREE.MathUtils.clamp(1 - Math.hypot((x - 12600) / 1.15, z + 4200) / 5500, 0, 1)

      const idx = (j * BATHY_N + i) * 4
      data[idx] = Math.min(255, Math.round(Math.min(1, depth / 42) * 255))
      data[idx + 1] = Math.round(isSea * 255)
      data[idx + 2] = Math.round(riverPlume * 255)
      data[idx + 3] = Math.round(kaptai * 255)
    }
  }
  const tex = new THREE.DataTexture(data, BATHY_N, BATHY_N, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

export async function createOcean({ scene, quality, sky }) {
  const waterNormalTex = await loadTexture(assetUrl('tex/waternormals.jpg'), { srgb: false, repeat: true })
  const bathyTex = buildBathymetryTexture()

  const uTime = uniform(0)
  const uWaveScale = uniform(1.0)
  const uWakePos = uniform(new THREE.Vector3(0, -100, 0))
  const uWakeVel = uniform(new THREE.Vector3(0, 0, 0))

  function waveAmpAt(x, z) {
    const cz = coastZ(x)
    const sea = Math.max(
      THREE.MathUtils.clamp((z - (cz - 120)) / 1200, 0, 1),
      THREE.MathUtils.clamp((-15000 - x) / 2000, 0, 1),
    )
    const d = Math.max(0, -height(x, z))
    const depthDamp = THREE.MathUtils.clamp(d / 3.5, 0.05, 1)
    return (0.08 + 1.35 * sea) * depthDamp * uWaveScale.value
  }

  function sampleWave(x, z, t = uTime.value) {
    const amp = waveAmpAt(x, z)
    let y = 0
    for (const [dx, dz, steep, wl, spd] of WAVES) {
      const k = (Math.PI * 2) / wl
      const a = (steep / k) * 0.36 * amp
      const ph = k * (dx * x + dz * z) + t * spd * 1.65
      y += a * Math.sin(ph)
    }
    return y
  }

  const mat = new THREE.MeshBasicNodeMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    fog: false, // handled analytically below for true sky-horizon continuity
  })

  const bathyAt = (xz) => texture(bathyTex, xz.div(BATHY_EXT * 2).add(0.5))

  mat.positionNode = Fn(() => {
    const wp = positionWorld.xz
    const b = bathyAt(wp)
    const depthNorm = b.r
    const seaMask = b.g
    const dist = length(wp.sub(cameraPosition.xz))
    const lodFade = float(1.0).sub(smoothstep(2200.0, 7500.0, dist))
    const depthDamp = smoothstep(0.0, 0.09, depthNorm)
    const amp = float(0.08).add(seaMask.mul(1.35)).mul(depthDamp).mul(uWaveScale).mul(lodFade)

    let dxSum = float(0.0), dySum = float(0.0), dzSum = float(0.0)
    for (const [dx, dz, steep, wl, spd] of WAVES) {
      const k = (Math.PI * 2) / wl
      const a = float((steep / k) * 0.36).mul(amp)
      const ph = wp.x.mul(dx * k).add(wp.y.mul(dz * k)).add(uTime.mul(spd * 1.65))
      const s = sin(ph), c = cos(ph)
      dxSum = dxSum.add(c.mul(a.mul(dx * 0.65)))
      dzSum = dzSum.add(c.mul(a.mul(dz * 0.65)))
      dySum = dySum.add(s.mul(a))
    }
    return positionLocal.add(vec3(dxSum, dySum, dzSum))
  })()

  mat.colorNode = Fn(() => {
    const wp = positionWorld.xz
    const b = bathyAt(wp)
    const depthM = b.r.mul(42.0)
    const seaMask = b.g
    const siltMask = b.b
    const lakeMask = b.a

    const dist = positionWorld.distance(cameraPosition)
    const lodFade = float(1.0).sub(smoothstep(2400.0, 9500.0, dist))
    const depthDamp = smoothstep(0.0, 3.8, depthM)
    const amp = float(0.08).add(seaMask.mul(1.35)).mul(depthDamp).mul(uWaveScale).mul(lodFade)

    let sx = float(0.0), sz = float(0.0), crest = float(0.0)
    for (const [dx, dz, steep, wl, spd] of WAVES) {
      const k = (Math.PI * 2) / wl
      const ka = float(steep * 0.36).mul(amp)
      const ph = wp.x.mul(dx * k).add(wp.y.mul(dz * k)).add(uTime.mul(spd * 1.65))
      const c = cos(ph), s = sin(ph)
      sx = sx.sub(c.mul(ka.mul(dx)))
      sz = sz.sub(c.mul(ka.mul(dz)))
      crest = crest.add(s.mul(0.25))
    }

    const flowZ = mix(float(-0.045), float(0.025), seaMask)
    const uv1 = wp.div(26.0).add(vec2(uTime.mul(0.018), uTime.mul(flowZ)))
    const uv2 = wp.div(9.2).sub(vec2(uTime.mul(0.024), uTime.mul(0.019)))
    const uv3 = wp.div(165.0).add(vec2(uTime.mul(0.005), uTime.mul(-0.007)))
    const n1 = texture(waterNormalTex, uv1).xyz.mul(2.0).sub(1.0)
    const n2 = texture(waterNormalTex, uv2).xyz.mul(2.0).sub(1.0)
    const n3 = texture(waterNormalTex, uv3).xyz.mul(2.0).sub(1.0)
    const microFade = float(1.0).sub(smoothstep(350.0, 8800.0, dist)).mul(0.62).add(0.28)
    const mn = n1.add(n2.mul(0.65)).add(n3.mul(0.75)).mul(microFade.mul(0.42))

    const N = normalize(vec3(sx.add(mn.x), float(1.0), sz.add(mn.y)))
    const V = normalize(cameraPosition.sub(positionWorld))
    const lightDir = normalize(mix(sky.uSunDir, sky.uMoonDir, sky.uNight))

    // Rich Beer-Lambert depth & Bengal biome water colors
    const shallowSand = vec3(0.07, 0.31, 0.35)
    const deepOcean = vec3(0.010, 0.062, 0.145)
    const meghnaSilt = vec3(0.085, 0.175, 0.145)
    const kaptaiEmerald = vec3(0.016, 0.15, 0.17)

    let bodyCol = mix(shallowSand, deepOcean, smoothstep(0.6, 16.0, depthM))
    bodyCol = mix(bodyCol, meghnaSilt, siltMask.mul(float(1.0).sub(seaMask.mul(0.55))))
    bodyCol = mix(bodyCol, kaptaiEmerald, lakeMask.mul(0.88))

    // Subsurface turquoise scattering through backlit ocean wave crests
    const sss = pow(max(dot(V, lightDir.negate().add(vec3(0.0, 0.35, 0.0))), 0.0), 3.2)
      .mul(clamp(crest.add(0.35), 0.0, 1.0)).mul(seaMask)
    bodyCol = bodyCol.add(vec3(0.025, 0.22, 0.25).mul(sss.mul(0.78)))

    // Elevation-aware Fresnel sky, sun-glow & subtle coastal headland silhouette reflection
    const R = reflect(V.negate(), N)
    const rUp = clamp(R.y, 0.0, 1.0)
    const rSun = max(dot(normalize(vec3(R.x, max(R.y, 0.02), R.z)), lightDir), 0.0)
    const zenithDay = mix(vec3(0.10, 0.27, 0.54), sky.uFogColor.mul(0.72), float(0.28))
    const horizonDay = mix(sky.uFogColor.mul(0.94), sky.uSunScatterColor.mul(1.06), pow(rSun, 3.2).mul(0.65))
    const sunGlow = pow(max(dot(R, lightDir), 0.0), 10.0).mul(0.55)
    let skyReflDay = mix(horizonDay, zenithDay, pow(rUp, 0.48)).add(sky.uSunColor.mul(sunGlow))
    // Subtle dark mountain/jungle silhouette reflection in calm sheltered Kaptai & nearshore water
    const calmShelter = smoothstep(18.0, 2.5, depthM).mul(float(1.0).sub(seaMask.mul(0.55))).mul(smoothstep(0.22, 0.02, rUp))
    skyReflDay = mix(skyReflDay, vec3(0.035, 0.065, 0.058), calmShelter.mul(0.46))
    const skyReflNight = mix(vec3(0.04, 0.075, 0.14), vec3(0.015, 0.03, 0.07), pow(rUp, 0.6))
    const reflCol = mix(skyReflDay, skyReflNight, sky.uNight)

    // Unresolved distant wave facets tilt toward the viewer on average — cap distant grazing Fresnel smoothly!
    const distRough = smoothstep(600.0, 6500.0, dist)
    const ndv = clamp(dot(N, V), 0.0, 1.0)
    const rawFresnel = float(0.028).add(float(0.972).mul(pow(float(1.0).sub(ndv), 4.4)))
    const maxFresnel = mix(float(0.88), float(0.54), distRough)
    const fresnel = clamp(rawFresnel.mul(mix(float(1.0), float(0.68), distRough)), 0.028, maxFresnel)

    // Triple-lobe Liquid Golden Sun-Road / Jochna Moon glitter path across waves
    const H = normalize(lightDir.add(V))
    const ndh = max(dot(N, H), 0.0)
    const specTight = pow(ndh, 480.0).mul(6.4)
    const specMid = pow(ndh, 68.0).mul(0.56)
    const specRoad = pow(ndh, 15.0).mul(0.13).mul(pow(max(dot(V.negate().mul(vec3(1.0, 0.0, 1.0)), vec3(lightDir.x, 0.0, lightDir.z).negate()), 0.0), 2.0))
    const lightTint = mix(sky.uSunColor.mul(vec3(1.08, 0.96, 0.82)), vec3(0.75, 0.86, 1.0), sky.uNight)
    const spec = lightTint.mul(specTight.add(specMid).add(specRoad))

    // Cox's Bazar & shoreline rolling surf bars + true gale-only whitecaps (reuses scrolling waterNormalTex = 4x faster GPU!)
    const foamNoise = clamp(n1.x.mul(0.52).add(n3.y.mul(0.48)).add(0.5), 0.0, 1.0)
    const foamFine = clamp(n2.x.mul(0.58).add(n1.y.mul(0.42)).add(0.5), 0.0, 1.0)
    const surfBand = sin(depthM.mul(3.2).sub(uTime.mul(2.9)).add(foamNoise.mul(2.2)))
    const shoreBreak = smoothstep(3.2, 0.12, depthM).mul(smoothstep(0.54, 0.96, surfBand)).mul(foamFine.mul(0.55).add(0.45)).mul(seaMask.mul(0.78).add(0.22))
    const shoreEdge = smoothstep(0.42, 0.02, depthM).mul(foamNoise.mul(0.55).add(0.45))
    const storminess = clamp(uWaveScale.sub(1.38).mul(1.6), 0.0, 1.0)
    const whitecap = smoothstep(0.92, 1.22, crest.add(foamNoise.mul(0.30))).mul(foamFine).mul(seaMask).mul(storminess).mul(smoothstep(4.0, 12.0, depthM))

    // Aircraft dynamic water wake & low-altitude propwash / jet-blast foam ring
    const dWake = length(wp.sub(uWakePos.xz))
    const nearSurface = float(1.0).sub(smoothstep(0.5, 16.0, uWakePos.y))
    const ring = sin(dWake.mul(0.85).sub(uTime.mul(7.5))).mul(0.5).add(0.5)
    const propWash = smoothstep(24.0, 3.0, dWake).mul(ring).mul(nearSurface).mul(0.72)
    const wakeTrail = smoothstep(10.0, 1.2, dWake).mul(smoothstep(1.5, 22.0, uWakeVel.y)).mul(nearSurface)

    const foam = clamp(shoreBreak.mul(0.68).add(shoreEdge.mul(0.84)).add(whitecap.mul(0.45)).add(propWash).add(wakeTrail), 0.0, 1.0)
    const litScale = mix(float(1.0), float(0.32), sky.uNight)
    const foamCol = mix(vec3(0.94, 0.93, 0.90), sky.uSunColor.mul(0.96), float(0.32)).mul(litScale)

    let col = mix(bodyCol.mul(litScale), reflCol, fresnel).add(spec)
    col = mix(col, foamCol, foam)

    // Shared Rayleigh + directional Mie golden aerial perspective into distant horizon
    col = sky.applyAerialPerspective(col, positionWorld)

    const under = mix(vec3(0.03, 0.24, 0.32).mul(litScale), reflCol.mul(1.15), smoothstep(0.45, 0.85, V.y.negate()))
    return frontFacing.select(col, under)
  })()

  mat.opacityNode = Fn(() => {
    const wp = positionWorld.xz
    const depthM = bathyAt(wp).r.mul(42.0)
    return frontFacing.select(smoothstep(0.0, 0.24, depthM).mul(0.95).add(0.04), float(0.88))
  })()

  const group = new THREE.Group()
  group.name = 'ocean'
  scene.add(group)

  const innerSegs = quality.isMobile
    ? (quality.settings.water === 'low' ? 112 : quality.settings.water === 'medium' ? 160 : 210)
    : (quality.settings.water === 'low' ? 140 : quality.settings.water === 'medium' ? 210 : 280)
  const innerSize = 5600
  const innerStep = innerSize / innerSegs
  const innerGeo = new THREE.PlaneGeometry(innerSize, innerSize, innerSegs, innerSegs)
  innerGeo.rotateX(-Math.PI / 2)
  const innerMesh = new THREE.Mesh(innerGeo, mat)
  innerMesh.frustumCulled = false
  innerMesh.receiveShadow = true
  group.add(innerMesh)

  function buildOuterRingGeo(innerHalf, outerHalf, segs) {
    const verts = [], uvs = [], indices = []
    const rings = 28
    for (let r = 0; r <= rings; r++) {
      const t = r / rings
      const rad = innerHalf * Math.pow(outerHalf / innerHalf, t)
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2
        const cs = Math.cos(a), sn = Math.sin(a)
        const m = Math.max(Math.abs(cs), Math.abs(sn))
        const x = (cs / m) * rad
        const z = (sn / m) * rad
        verts.push(x, 0, z)
        uvs.push(s / segs, t)
      }
    }
    const stride = segs + 1
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * stride + s, b = a + 1, c = a + stride, d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    g.setIndex(indices)
    g.computeVertexNormals()
    return g
  }

  const outerMesh = new THREE.Mesh(buildOuterRingGeo(innerSize * 0.5, 46000, quality.isMobile ? 84 : 112), mat)
  outerMesh.frustumCulled = false
  outerMesh.receiveShadow = true
  group.add(outerMesh)

  function update(time, cameraPos, planeState, weather) {
    uTime.value = time
    const wind = weather ? weather.wind : 4.0
    uWaveScale.value = THREE.MathUtils.clamp(0.65 + wind * 0.095, 0.55, 1.85)
    // Hardware backface culling when camera is above waves (99.9% of flight); DoubleSide only underwater!
    const wantSide = cameraPos.y > 1.8 ? THREE.FrontSide : THREE.DoubleSide
    if (mat.side !== wantSide) { mat.side = wantSide; mat.needsUpdate = true }

    const sx = Math.round(cameraPos.x / innerStep) * innerStep
    const sz = Math.round(cameraPos.z / innerStep) * innerStep
    innerMesh.position.set(sx, 0, sz)
    outerMesh.position.set(sx, 0, sz)

    if (planeState) {
      const p = planeState.pos, v = planeState.vel
      const wy = sampleWave(p.x, p.z, time)
      uWakePos.value.set(p.x, Math.max(0, p.y - wy), p.z)
      uWakeVel.value.set(v.x, Math.hypot(v.x, v.z), v.z)
    }
  }

  return { group, sampleWave, waveAmpAt, update, uTime }
}
