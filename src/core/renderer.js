// Renderer bootstrap:
// - Uses rock-solid WebGL2 by default across mobile & desktop (eliminating
//   Android WebGPU Compatibility Mode pipeline drops on lit PBR/shadow meshes,
//   matching STRADA-grade universal browser reliability); opt-in WebGPU via `?webgpu=1`.
// - High-threshold selective HDR bloom (threshold 1.42 so sky/clouds NEVER whiteout),
//   subtle cinema color contrast + optical vignette, ACES Filmic tone mapping, and FXAA.
import * as THREE from 'three/webgpu'
import { pass, renderOutput, uniform, screenUV, vec3, float, dot, mix, clamp, length } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { fxaa } from 'three/addons/tsl/display/FXAANode.js'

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
  renderer.setClearColor(0x0c2238, 1)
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
  renderer.toneMappingExposure = 0.90
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = !isSoftware
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const api = {
    renderer,
    backend,
    isSoftware,
    pipeline: null,
    exposure: uniform(0.90),
    bloomStrength: uniform(0.075),
    vignetteStrength: uniform(0.16),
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
    const msaaSamples = s.msaa ?? 2
    const scenePass = pass(scene, camera, { samples: msaaSamples })
    const color = scenePass.getTextureNode('output')
    let out = color

    if (s.bloom) {
      // High threshold (1.42) ensures ONLY true HDR emissives & specular sun glints glow — ZERO sky whiteout!
      const b = bloom(color, 0.075, 0.25, 1.42)
      b.strength = api.bloomStrength
      out = out.add(b)
    }

    // Subtle cinema color saturation & natural optical lens vignette (STRADA-style framing)
    const uvCentered = screenUV.sub(0.5)
    const r2 = dot(uvCentered, uvCentered)
    const vig = clamp(float(1.0).sub(r2.mul(api.vignetteStrength.mul(1.85))), 0.76, 1.0)
    const luma = dot(out.rgb, vec3(0.2126, 0.7152, 0.0722))
    const graded = mix(vec3(luma), out.rgb, float(1.08)).mul(vig)
    out = graded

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
    renderer.setPixelRatio(Math.max(0.55, dpr))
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
  void length
  return api
}
