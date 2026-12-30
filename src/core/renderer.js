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

// Backend policy:
// - Android APK: prefer WebGPU, which Chromium runs on the phone's native **Vulkan** driver
//   (Dawn → Vulkan). If the WebView has no WebGPU, use WebGL2, which Chromium runs through
//   ANGLE on the native OpenGL ES / Vulkan driver. Either way all drawing runs on the real GPU.
// - Crash guard: `cs2.vkPending` is set before WebGPU init and cleared after the first
//   few seconds of stable rendering (see `markBackendStable`). If the app died during that
//   window, the next launch falls back to WebGL2 automatically.
// - Browser: WebGL2 by default (most stable); `?webgpu=1` opts in, `?webgl=1` forces GL.
const LS_PENDING = 'cs2.vkPending'
const LS_FAILED = 'cs2.vkFailed'

export async function createRenderer(canvas, quality) {
  const params = new URLSearchParams(location.search)
  let failedBefore = false
  try {
    if (localStorage.getItem(LS_PENDING) === '1') localStorage.setItem(LS_FAILED, '1')
    failedBefore = localStorage.getItem(LS_FAILED) === '1'
    localStorage.removeItem(LS_PENDING)
  } catch { /* ignore */ }
  const wantWebGPU = params.get('webgl') !== '1' && (
    params.get('webgpu') === '1' || (quality.isNative && !failedBefore)
  )
  let useWebGPU = false
  if (wantWebGPU && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
      useWebGPU = !!adapter && !adapter.isFallbackAdapter
    } catch { useWebGPU = false }
  }
  if (useWebGPU) { try { localStorage.setItem(LS_PENDING, '1') } catch { /* ignore */ } }

  const make = (forceWebGL) => new THREE.WebGPURenderer({
    canvas,
    antialias: false,
    alpha: false,
    forceWebGL,
    powerPreference: 'high-performance',
    logarithmicDepthBuffer: false,
  })
  let renderer = make(!useWebGPU)
  try {
    await renderer.init()
  } catch (err) {
    console.warn('WebGPU/Vulkan init failed, falling back to WebGL2:', err)
    try { localStorage.setItem(LS_FAILED, '1'); localStorage.removeItem(LS_PENDING) } catch { /* ignore */ }
    renderer = make(true)
    await renderer.init()
  }
  renderer.setClearColor(0x122234, 1)
  const isGPU = !!renderer.backend.isWebGPUBackend
  if (!isGPU) { try { localStorage.removeItem(LS_PENDING) } catch { /* ignore */ } }
  if (isGPU) {
    renderer.backend.device?.lost?.then((info) => {
      if (info?.reason === 'destroyed') return
      try { localStorage.setItem(LS_FAILED, '1') } catch { /* ignore */ }
      location.reload()
    })
  }

  let isSoftware = false
  let rawGpuName = ''
  try {
    const b = typeof window !== 'undefined' ? window.CloudyStormNative : null
    if (b && typeof b.getGpuRenderer === 'function') {
      rawGpuName = String(b.getGpuRenderer() || '').trim()
    }
  } catch { /* ignore */ }

  if (!renderer.backend.isWebGPUBackend) {
    try {
      const gl = renderer.backend.gl
      const dbg = gl?.getExtension('WEBGL_debug_renderer_info')
      const glName = ((dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '') + ' ' + (gl?.getParameter(gl.RENDERER) || '')).trim()
      if (!rawGpuName) rawGpuName = glName
      if (/SwiftShader|llvmpipe|Software|lavapipe|Subzero|Basic Render Driver/i.test(glName)) {
        isSoftware = true
        if (quality.auto) {
          quality.tier = 'low'
          quality.scale = 0.48
        }
      }
    } catch { /* ignore */ }
  }

  const shortGpu = rawGpuName
    .replace(/ANGLE \(([^)]+)\)/i, '$1')
    .replace(/\(TM\)|\(R\)|Qualcomm|ARM|Vulkan|OpenGL ES[^,]*/gi, '')
    .replace(/[,/].*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  const apiLabel = isGPU
    ? (quality.isNative ? 'Vulkan' : 'WebGPU')
    : (quality.isNative ? 'OpenGL ES 3.2' : 'WebGL2')
  const backend = (quality.isNative && shortGpu && !/Hardware GPU|WebKit/i.test(shortGpu))
    ? `${apiLabel} • ${shortGpu}`
    : apiLabel

  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.98
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = !isSoftware
  renderer.shadowMap.type = THREE.PCFShadowMap

  const api = {
    renderer,
    backend,
    gpuName: shortGpu || rawGpuName,
    isSoftware,
    pipeline: null,
    exposure: uniform(0.98),
    bloomStrength: uniform(0.14),
    vignetteStrength: uniform(0.16),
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

    // 1. Speed-proportional Radial Velocity Motion Blur (desktop Medium+ & mobile High/Ultra)
    let out = color
    if (quality.tier !== 'low' && (!quality.isMobile || quality.tier === 'high' || quality.tier === 'ultra')) {
      const uvRel = uv().sub(vec2(0.5, 0.5))
      const edgeMask = smoothstep(0.18, 0.74, length(uvRel))
      const radialVel = uvRel.mul(edgeMask).mul(api.motionBlurAmount)
      const taps = quality.isMobile || quality.tier === 'medium' ? 4 : 6
      out = motionBlur(color, radialVel, int(taps))
    }

    // 2. Selective HDR Bloom (downsampled mip pyramid — makes twin afterburners & golden sun road pop!)
    if (s.bloom) {
      const b = bloom(color, 0.14, 0.30, 1.15)
      b.strength = api.bloomStrength
      out = out.add(b)
    }

    // 3. Cinematic Rich Filmic Color Grading & Natural Optical Vignette
    const uvCentered = screenUV.sub(0.5)
    const r2 = dot(uvCentered, uvCentered)
    const vig = clamp(float(1.0).sub(r2.mul(api.vignetteStrength.mul(1.6))), 0.78, 1.0)
    const rgb = out.rgb
    const luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722))
    const saturated = mix(vec3(luma), rgb, float(1.22))
    // Crisp deep shadow tone + warm golden sunlight split-tone
    const shadowWeight = float(1.0).sub(smoothstep(0.0, 0.40, luma))
    const highlightWeight = smoothstep(0.34, 1.15, luma)
    const splitToned = saturated
      .add(vec3(-0.006, 0.004, 0.014).mul(shadowWeight))
      .mul(mix(vec3(1.0), vec3(1.045, 0.996, 0.94), highlightWeight))
    // Rich cinema S-curve contrast
    const contrasted = splitToned.mul(splitToned.mul(0.18).add(0.89))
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

  // Crisp mobile render pixel budget (HD+ on Low/Medium, ~1080p on High, full FHD+ on Ultra)
  // prevents 1440p DPR-3.5 fill-rate overload WITHOUT ever turning blurry like 540p!
  const MOBILE_MP = { low: 0.92, medium: 1.38, high: 1.88, ultra: 2.38 }
  api.resize = (camera) => {
    const w = Math.max(1, window.innerWidth)
    const h = Math.max(1, window.innerHeight)
    let dpr = Math.min(window.devicePixelRatio || 1, quality.settings.maxDpr)
    if (quality.isMobile) {
      const budget = (MOBILE_MP[quality.tier] || 1.38) * 1e6
      dpr = Math.min(dpr, Math.sqrt(budget / (w * h)))
    }
    dpr *= quality.scale
    renderer.setPixelRatio(Math.max(isSoftware ? 0.36 : 0.65, dpr))
    renderer.setSize(w, h, false)
    api.width = w
    api.height = h
    if (camera) {
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
  }

  // Called by main after a few seconds of stable flight: WebGPU/Vulkan path is proven safe.
  api.markStable = () => {
    try { localStorage.removeItem(LS_PENDING); if (isGPU) localStorage.removeItem(LS_FAILED) } catch { /* ignore */ }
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
