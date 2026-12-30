// Renderer bootstrap & Cinematic Post-Processing (6/6 Motion Blur + Color Grading):
// - Rock-solid WebGL2 by default across mobile & desktop; opt-in WebGPU via `?webgpu=1`.
// - Speed/afterburner-driven Radial Velocity Motion Blur (keeps central aircraft sharp
//   while streaking peripheral clouds, cliffs & waves at supersonic speed!).
// - Selective HDR bloom (threshold 1.15 for twin afterburners & golden ocean glints),
//   Golden-Teal Filmic Color Grading, optical lens vignette, ACES Filmic, and FXAA.
// - Tiled-GPU mobile optimization: disables costly offscreen MSAA resolve on mobile in
//   favor of native DPR + FXAA for locked 60 FPS throughput.
import * as THREE from 'three/webgpu'
import {
  pass, renderOutput, uniform, screenUV, uv, vec2, vec3, float, int,
  dot, mix, clamp, length, smoothstep,
} from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { fxaa } from 'three/addons/tsl/display/FXAANode.js'
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js'

export async function createRenderer(canvas, quality) {
  const params = new URLSearchParams(location.search)
  const wantWebGPU = params.get('webgpu') === '1'
  let useWebGPU = false
  if (wantWebGPU && navigator.gpu) {
    try { useWebGPU = !!(await navigator.gpu.requestAdapter()) } catch { useWebGPU = false }
  }
  const forceWebGL = !useWebGPU

  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: false,
    alpha: false,
    forceWebGL,
    powerPreference: 'high-performance',
    logarithmicDepthBuffer: false,
  })
  await renderer.init()
  renderer.setClearColor(0x122234, 1)
  const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2'

  let isSoftware = false
  if (!renderer.backend.isWebGPUBackend) {
    try {
      const gl = renderer.backend.gl
      const dbg = gl?.getExtension('WEBGL_debug_renderer_info')
      const gpuName = ((dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '') + ' ' + (gl?.getParameter(gl.RENDERER) || '')).trim()
      if (/SwiftShader|llvmpipe|Software|lavapipe|Subzero|Basic Render Driver/i.test(gpuName)) {
        isSoftware = true
        if (quality.auto) {
          quality.tier = 'low'
          quality.scale = 0.48
        }
      }
    } catch { /* ignore */ }
  }

  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.94
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = !isSoftware
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const api = {
    renderer,
    backend,
    isSoftware,
    pipeline: null,
    exposure: uniform(0.94),
    bloomStrength: uniform(0.14),
    vignetteStrength: uniform(0.18),
    motionBlurAmount: uniform(0.0),
    width: 1,
    height: 1,
  }

  api.buildPipeline = (scene, camera) => {
    if (isSoftware) {
      api.pipeline = null
      return null
    }
    const s = quality.settings
    const pipeline = new THREE.RenderPipeline(renderer)
    // Mobile tile GPUs run dramatically faster with samples=0 + FXAA (zero offscreen MSAA resolve stall!)
    const msaaSamples = quality.isMobile ? 0 : Math.min(2, s.msaa ?? 0)
    const scenePass = pass(scene, camera, { samples: msaaSamples })
    const color = scenePass.getTextureNode('output')

    // 1. Speed-proportional Radial Velocity Motion Blur (central 20% screen sharp around aircraft!)
    let out = color
    if (quality.tier !== 'low') {
      const uvRel = uv().sub(vec2(0.5, 0.5))
      const edgeMask = smoothstep(0.18, 0.74, length(uvRel))
      const radialVel = uvRel.mul(edgeMask).mul(api.motionBlurAmount)
      const taps = quality.isMobile || quality.tier === 'medium' ? 5 : 6
      out = motionBlur(color, radialVel, int(taps))
    }

    // 2. Selective HDR Bloom (twin orange afterburners, golden sun corona & wave glitter road)
    if (s.bloom) {
      const b = bloom(color, 0.14, 0.32, 1.16)
      b.strength = api.bloomStrength
      out = out.add(b)
    }

    // 3. Cinematic Golden-Teal Filmic Color Grading & Natural Optical Vignette
    const uvCentered = screenUV.sub(0.5)
    const r2 = dot(uvCentered, uvCentered)
    const vig = clamp(float(1.0).sub(r2.mul(api.vignetteStrength.mul(1.75))), 0.75, 1.0)
    const rgb = out.rgb
    const luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722))
    const saturated = mix(vec3(luma), rgb, float(1.13))
    // Subtle cool-teal shadow depth + warm golden-amber highlight split-tone
    const shadowWeight = float(1.0).sub(smoothstep(0.0, 0.42, luma))
    const highlightWeight = smoothstep(0.32, 1.15, luma)
    const splitToned = saturated
      .add(vec3(-0.008, 0.006, 0.016).mul(shadowWeight))
      .mul(mix(vec3(1.0), vec3(1.045, 0.995, 0.935), highlightWeight))
    // Gentle cinema S-curve contrast toe
    const contrasted = splitToned.mul(splitToned.mul(0.10).add(0.93))
    out = contrasted.mul(vig)

    if (s.aa === 'fxaa' || s.aa === 'traa') {
      pipeline.outputColorTransform = false
      out = fxaa(renderOutput(out))
    }
    pipeline.outputNode = out
    api.pipeline = pipeline
    api.scenePass = scenePass
    return pipeline
  }

  api.resize = (camera) => {
    const w = Math.max(1, window.innerWidth)
    const h = Math.max(1, window.innerHeight)
    const dpr = Math.min(window.devicePixelRatio || 1, quality.settings.maxDpr) * quality.scale
    renderer.setPixelRatio(Math.max(isSoftware ? 0.36 : 0.55, dpr))
    renderer.setSize(w, h, false)
    api.width = w
    api.height = h
    if (camera) {
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
  }

  api.render = (scene, camera) => {
    if (api.pipeline) {
      try {
        api.pipeline.render()
      } catch (err) {
        console.error('RenderPipeline fallback to direct render:', err)
        window.__renderError = String(err?.message || err)
        api.pipeline = null
        renderer.setRenderTarget(null)
        renderer.render(scene, camera)
      }
    } else {
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
    }
  }
  return api
}
