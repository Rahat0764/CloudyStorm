// Renderer bootstrap: WebGPU first, automatic WebGL2 fallback (same node
// materials / TSL shaders on both backends), HDR post pipeline, resizing and
// dynamic resolution driven by the quality manager.
import * as THREE from 'three/webgpu'
import { pass, renderOutput, uniform } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { fxaa } from 'three/addons/tsl/display/FXAANode.js'

export async function createRenderer(canvas, quality) {
  let hasWebGPU = false
  if (navigator.gpu && !new URLSearchParams(location.search).has('webgl')) {
    try { hasWebGPU = !!(await navigator.gpu.requestAdapter()) } catch { hasWebGPU = false }
  }
  const forceWebGL = !hasWebGPU
  const renderer = new THREE.WebGPURenderer({
    canvas, antialias: false, alpha: false, forceWebGL,
    powerPreference: 'high-performance', logarithmicDepthBuffer: false,
  })
  await renderer.init()
  renderer.setClearColor(0x0b233a, 1)
  const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2'
  let isSoftware = false
  if (!renderer.backend.isWebGPUBackend) {
    try {
      const gl = renderer.backend.gl
      const dbg = gl?.getExtension('WEBGL_debug_renderer_info')
      const gpuName = (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER)) || ''
      if (/SwiftShader|llvmpipe|Software|lavapipe/i.test(gpuName)) {
        isSoftware = true
        if (quality.auto) {
          quality.tier = 'low'
          quality.scale = 0.45
        }
      }
    } catch { /* ignore */ }
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = !isSoftware
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const api = {
    renderer, backend, isSoftware, pipeline: null,
    exposure: uniform(1), bloomStrength: uniform(0.18),
    width: 1, height: 1,
  }

  api.buildPipeline = (scene, camera) => {
    if (isSoftware) {
      api.pipeline = null
      return null
    }
    const s = quality.settings
    const pipeline = new THREE.RenderPipeline(renderer)
    const scenePass = pass(scene, camera)
    let color = scenePass.getTextureNode('output')
    let out = color
    if (s.bloom) {
      const b = bloom(color, 0.18, 0.35, 0.92)
      b.strength = api.bloomStrength
      out = out.add(b)
    }
    if (s.aa === 'fxaa' || s.aa === 'traa') {
      // FXAA runs on tone-mapped sRGB colour, so convert first and disable the auto transform
      pipeline.outputColorTransform = false
      out = fxaa(renderOutput(out, renderer.toneMapping, renderer.outputColorSpace))
    }
    pipeline.outputNode = out
    api.pipeline = pipeline
    api.scenePass = scenePass
    return pipeline
  }

  api.resize = (camera) => {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight)
    const dpr = Math.min(window.devicePixelRatio || 1, quality.settings.maxDpr) * quality.scale
    renderer.setPixelRatio(Math.max(0.5, dpr))
    renderer.setSize(w, h, false)
    api.width = w; api.height = h
    if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix() }
  }

  api.render = (scene, camera) => {
    if (api.pipeline) {
      try { api.pipeline.render() }
      catch (err) {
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
