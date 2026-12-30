package com.cloudystorm.bengaldelta

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.GameManager
import android.app.GameState
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.AssetManager
import android.graphics.Color
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.GLES20
import android.os.Build
import android.os.Bundle
import android.os.PerformanceHintManager
import android.os.PowerManager
import android.os.Process
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.Choreographer
import android.view.Surface
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.io.ByteArrayInputStream
import java.io.File
import java.util.Locale
import kotlin.math.roundToInt

class MainActivity : AppCompatActivity(), SensorEventListener, Choreographer.FrameCallback {

    companion object {
        private const val OFFLINE_HOST = "appassets.androidplatform.net"
        private const val ENTRY_URL = "https://$OFFLINE_HOST/index.html"
    }

    private lateinit var webView: WebView
    private var hintSession: PerformanceHintManager.Session? = null
    private var sensorManager: SensorManager? = null
    private var gameRotationSensor: Sensor? = null

    @Volatile private var activeRefreshHz: Float = 60f
    @Volatile private var activeGameModeName: String = "Performance"
    @Volatile private var totalRamGb: Double = 6.0
    @Volatile private var cpuCores: Int = Runtime.getRuntime().availableProcessors().coerceAtLeast(4)
    @Volatile private var gpuRendererName: String = "Hardware GPU"
    @Volatile private var gpuVendorName: String = ""
    @Volatile private var gpuGlVersion: String = "OpenGL ES 3.2"
    @Volatile private var vulkanVersionLabel: String = ""
    @Volatile private var gpuTierHint: String = "medium"

    @Volatile private var gyroActive: Boolean = false
    @Volatile private var gyroRollDeg: Float = 0f
    @Volatile private var gyroPitchDeg: Float = 0f
    private val rotMat = FloatArray(9)
    private val remappedMat = FloatArray(9)
    private val orientationAngles = FloatArray(3)

    private var lastFrameVsyncNs: Long = 0L
    private var choreographerRunning: Boolean = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        applyImmersiveFullscreen()
        detectHardwareCapabilities()
        unlockHighRefreshDisplayAndGameMode()
        initAdpfPerformanceSession()

        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        gameRotationSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR)
            ?: sensorManager?.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)

        webView = WebView(this).apply {
            setBackgroundColor(Color.rgb(12, 34, 56))
            // NOTE: no LAYER_TYPE_HARDWARE here — an extra offscreen View layer forces one more
            // full-screen copy per frame on top of Chromium's own GPU compositor (costly on
            // mobile fill-rate). The WebView already draws through the hardware-accelerated
            // window. Keep only the high renderer-process priority.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
            }
            isFocusable = true
            isFocusableInTouchMode = true
            overScrollMode = View.OVER_SCROLL_NEVER
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = false
                allowContentAccess = false
                cacheMode = WebSettings.LOAD_NO_CACHE
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
                useWideViewPort = true
                loadWithOverviewMode = true
                textZoom = 100
            }

            addJavascriptInterface(CloudyStormHardwareBridge(), "CloudyStormNative")
            webChromeClient = WebChromeClient()
            webViewClient = OfflineAssetWebViewClient(applicationContext.assets)
        }

        setContentView(webView)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(typeof window.__csBackPressed === 'function') ? Boolean(window.__csBackPressed()) : false"
                ) { result ->
                    if (result != "true") {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                    }
                }
            }
        })

        webView.loadUrl(ENTRY_URL)
    }

    private fun detectHardwareCapabilities() {
        cpuCores = Runtime.getRuntime().availableProcessors().coerceAtLeast(2)
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        if (am != null) {
            val memInfo = ActivityManager.MemoryInfo()
            am.getMemoryInfo(memInfo)
            if (memInfo.totalMem > 0L) {
                totalRamGb = (memInfo.totalMem.toDouble() / (1024.0 * 1024.0 * 1024.0))
            }
        }
        probeNativeVulkanAndOpenGlEsGpu()
        gpuTierHint = classifyHardwareGpuTier(gpuRendererName, totalRamGb, cpuCores)
    }

    // Queries the real Android SoC GPU silicon via native EGL14 / OpenGL ES 3.x + PackageManager Vulkan HAL
    private fun probeNativeVulkanAndOpenGlEsGpu() {
        try {
            val features = packageManager.systemAvailableFeatures
            var vkVer = 0
            if (features != null) {
                for (f in features) {
                    if (f.name == PackageManager.FEATURE_VULKAN_HARDWARE_VERSION && f.version > vkVer) {
                        vkVer = f.version
                    }
                }
            }
            if (vkVer > 0) {
                val major = (vkVer ushr 22) and 0x3ff
                val minor = (vkVer ushr 12) and 0x3ff
                vulkanVersionLabel = "Vulkan $major.$minor"
            }
        } catch (_: Throwable) {}

        var disp = EGL14.EGL_NO_DISPLAY
        var surf = EGL14.EGL_NO_SURFACE
        var ctx = EGL14.EGL_NO_CONTEXT
        val prevDisp = EGL14.eglGetCurrentDisplay()
        val prevDraw = EGL14.eglGetCurrentSurface(EGL14.EGL_DRAW)
        val prevRead = EGL14.eglGetCurrentSurface(EGL14.EGL_READ)
        val prevCtx = EGL14.eglGetCurrentContext()
        try {
            disp = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
            if (disp == EGL14.EGL_NO_DISPLAY) return
            val ver = IntArray(2)
            if (!EGL14.eglInitialize(disp, ver, 0, ver, 1)) return
            val cfgAttribs = intArrayOf(
                EGL14.EGL_RENDERABLE_TYPE, 0x0040, // EGL_OPENGL_ES3_BIT_KHR
                EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT,
                EGL14.EGL_RED_SIZE, 8,
                EGL14.EGL_GREEN_SIZE, 8,
                EGL14.EGL_BLUE_SIZE, 8,
                EGL14.EGL_NONE
            )
            val configs = arrayOfNulls<EGLConfig>(1)
            val numCfg = IntArray(1)
            if (!EGL14.eglChooseConfig(disp, cfgAttribs, 0, configs, 0, 1, numCfg, 0) || numCfg[0] == 0) return
            val cfg = configs[0] ?: return
            surf = EGL14.eglCreatePbufferSurface(disp, cfg, intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE), 0)
            ctx = EGL14.eglCreateContext(disp, cfg, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE), 0)
            if (ctx == EGL14.EGL_NO_CONTEXT) {
                ctx = EGL14.eglCreateContext(disp, cfg, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
            }
            if (ctx != EGL14.EGL_NO_CONTEXT && surf != EGL14.EGL_NO_SURFACE && EGL14.eglMakeCurrent(disp, surf, surf, ctx)) {
                GLES20.glGetString(GLES20.GL_RENDERER)?.trim()?.takeIf { it.isNotEmpty() }?.let { gpuRendererName = it }
                GLES20.glGetString(GLES20.GL_VENDOR)?.trim()?.takeIf { it.isNotEmpty() }?.let { gpuVendorName = it }
                GLES20.glGetString(GLES20.GL_VERSION)?.trim()?.takeIf { it.isNotEmpty() }?.let { gpuGlVersion = it }
            }
        } catch (_: Throwable) {
        } finally {
            try {
                if (disp != EGL14.EGL_NO_DISPLAY) {
                    if (prevCtx != EGL14.EGL_NO_CONTEXT && prevDisp != EGL14.EGL_NO_DISPLAY) {
                        EGL14.eglMakeCurrent(prevDisp, prevDraw, prevRead, prevCtx)
                    } else {
                        EGL14.eglMakeCurrent(disp, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
                    }
                    if (surf != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(disp, surf)
                    if (ctx != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(disp, ctx)
                }
            } catch (_: Throwable) {}
        }
    }

    // Classifies real Android GPU silicon (prevents 8GB RAM budget Mali-G57 / Adreno 610 phones from choking on flagship High)
    private fun classifyHardwareGpuTier(renderer: String, ramGb: Double, cores: Int): String {
        val r = renderer.lowercase(Locale.US)
        if (r.contains("immortalis") || r.contains("xclipse 9")) return "high"
        val adrenoMatch = Regex("adreno[^0-9]*([0-9]{3,4})").find(r)
        if (adrenoMatch != null) {
            val num = adrenoMatch.groupValues[1].toIntOrNull() ?: 0
            return when {
                num >= 730 || num in 660..699 -> if (ramGb >= 5.5) "high" else "medium"
                num in 710..729 || num in 640..659 -> "medium"
                num in 618..639 -> if (ramGb >= 5.5) "medium" else "low"
                else -> "low"
            }
        }
        val maliGMatch = Regex("mali-g([0-9]{2,3})").find(r)
        if (maliGMatch != null) {
            val num = maliGMatch.groupValues[1].toIntOrNull() ?: 0
            return when {
                num >= 710 || num in 78..99 -> if (ramGb >= 6.5) "high" else "medium"
                num in 610..709 || num in 76..77 || num == 68 -> "medium"
                else -> "low"
            }
        }
        if (r.contains("powervr") || r.contains("ge8") || r.contains("rogue")) return "low"
        if (ramGb >= 10.5 && cores >= 8) return "high"
        return if (ramGb >= 5.2 && cores >= 6) "medium" else "low"
    }

    private fun setNativeGameplayState(isLoading: Boolean, isPlaying: Boolean) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            try {
                val gm = getSystemService(GameManager::class.java)
                val mode = when {
                    isLoading -> GameState.MODE_NONE
                    isPlaying -> GameState.MODE_GAMEPLAY_UNINTERRUPTIBLE
                    else -> GameState.MODE_GAMEPLAY_INTERRUPTIBLE
                }
                gm?.setGameState(GameState(isLoading, mode))
            } catch (_: Throwable) {}
        }
        if (isPlaying) {
            // Re-pin ADPF thread group once Chromium GPU & Renderer threads are live!
            initAdpfPerformanceSession()
        }
    }

    private fun unlockHighRefreshDisplayAndGameMode() {
        var batterySaverGameMode = false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                val gm = getSystemService(GameManager::class.java)
                when (gm?.gameMode) {
                    GameManager.GAME_MODE_PERFORMANCE -> activeGameModeName = "Performance"
                    GameManager.GAME_MODE_BATTERY -> {
                        activeGameModeName = "Battery"
                        batterySaverGameMode = true
                    }
                    else -> activeGameModeName = "Performance"
                }
            } catch (_: Throwable) {
                activeGameModeName = "Performance"
            }
        }

        // Keep current panel resolution (never force QHD+ 1440p) while unlocking max refresh rate (90/120/144Hz!)
        @Suppress("DEPRECATION")
        val disp = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) display else windowManager.defaultDisplay
        if (disp != null) {
            val modes = disp.supportedModes
            if (!modes.isNullOrEmpty()) {
                val bestMode = if (batterySaverGameMode) {
                    modes.minByOrNull { kotlin.math.abs(it.refreshRate - 60f) } ?: disp.mode
                } else {
                    val cur = disp.mode
                    modes.filter { it.physicalWidth == cur.physicalWidth && it.physicalHeight == cur.physicalHeight }
                        .maxByOrNull { it.refreshRate } ?: cur
                }
                activeRefreshHz = bestMode.refreshRate.coerceIn(60f, 165f)
                window.attributes = window.attributes.apply {
                    preferredDisplayModeId = bestMode.modeId
                    preferredRefreshRate = bestMode.refreshRate
                }
            } else {
                activeRefreshHz = disp.refreshRate.coerceIn(60f, 165f)
            }
        }

        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        if (pm?.isSustainedPerformanceModeSupported == true && !batterySaverGameMode) {
            try {
                window.setSustainedPerformanceMode(true)
            } catch (_: Throwable) {}
        }
        setNativeGameplayState(isLoading = true, isPlaying = false)
    }

    private fun discoverHotEngineThreadIds(): IntArray {
        val mainTid = Process.myTid()
        val picked = LinkedHashSet<Int>()
        picked.add(mainTid)
        try {
            val taskDir = File("/proc/self/task")
            val dirs = taskDir.listFiles()
            if (dirs != null) {
                for (d in dirs) {
                    if (picked.size >= 5) break
                    val tid = d.name.toIntOrNull() ?: continue
                    val comm = try { File(d, "comm").readText().trim() } catch (_: Throwable) { "" }
                    if (comm.startsWith("CrGpuMain") ||
                        comm.startsWith("CrRendererMain") ||
                        comm.startsWith("Compositor") ||
                        comm.startsWith("VizCompositor") ||
                        comm.startsWith("RenderThread")
                    ) {
                        picked.add(tid)
                    }
                }
            }
        } catch (_: Throwable) {}
        return picked.toIntArray()
    }

    private fun initAdpfPerformanceSession() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                hintSession?.close()
                val phm = getSystemService(PerformanceHintManager::class.java)
                val targetDurationNs = (1_000_000_000.0 / activeRefreshHz.coerceAtLeast(60f)).toLong()
                val tids = discoverHotEngineThreadIds()
                hintSession = try {
                    phm?.createHintSession(tids, targetDurationNs)
                } catch (_: Throwable) {
                    phm?.createHintSession(intArrayOf(Process.myTid()), targetDurationNs)
                }
            } catch (_: Throwable) {
                hintSession = null
            }
        }
    }

    override fun doFrame(frameTimeNanos: Long) {
        if (!choreographerRunning) return
        // Real per-frame work durations come from JS (`reportFrameNs`); reporting vsync deltas
        // here would always equal the target and tell ADPF that no boost is needed.
        lastFrameVsyncNs = frameTimeNanos
        Choreographer.getInstance().postFrameCallback(this)
    }

    private fun applyImmersiveFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.hide(WindowInsetsCompat.Type.systemBars())
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            applyImmersiveFullscreen()
            unlockHighRefreshDisplayAndGameMode()
        }
    }

    override fun onResume() {
        super.onResume()
        applyImmersiveFullscreen()
        webView.onResume()
        webView.resumeTimers()
        if (gyroActive) registerGyroListener()
        if (!choreographerRunning) {
            choreographerRunning = true
            lastFrameVsyncNs = 0L
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    override fun onPause() {
        choreographerRunning = false
        Choreographer.getInstance().removeFrameCallback(this)
        sensorManager?.unregisterListener(this)
        webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        choreographerRunning = false
        Choreographer.getInstance().removeFrameCallback(this)
        sensorManager?.unregisterListener(this)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try { hintSession?.close() } catch (_: Throwable) {}
        }
        hintSession = null
        webView.destroy()
        super.onDestroy()
    }

    private fun registerGyroListener() {
        val sensor = gameRotationSensor ?: return
        sensorManager?.unregisterListener(this)
        sensorManager?.registerListener(this, sensor, SensorManager.SENSOR_DELAY_GAME)
    }

    override fun onSensorChanged(event: SensorEvent?) {
        if (event == null || !gyroActive) return
        SensorManager.getRotationMatrixFromVector(rotMat, event.values)
        @Suppress("DEPRECATION")
        val rot = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            display?.rotation ?: Surface.ROTATION_90
        } else {
            windowManager.defaultDisplay.rotation
        }
        when (rot) {
            Surface.ROTATION_90 -> SensorManager.remapCoordinateSystem(
                rotMat, SensorManager.AXIS_Y, SensorManager.AXIS_MINUS_X, remappedMat
            )
            Surface.ROTATION_270 -> SensorManager.remapCoordinateSystem(
                rotMat, SensorManager.AXIS_MINUS_Y, SensorManager.AXIS_X, remappedMat
            )
            Surface.ROTATION_180 -> SensorManager.remapCoordinateSystem(
                rotMat, SensorManager.AXIS_MINUS_X, SensorManager.AXIS_MINUS_Y, remappedMat
            )
            else -> System.arraycopy(rotMat, 0, remappedMat, 0, 9)
        }
        SensorManager.getOrientation(remappedMat, orientationAngles)
        // orientationAngles[1] = pitch (rad), orientationAngles[2] = roll (rad)
        gyroPitchDeg = Math.toDegrees(orientationAngles[1].toDouble()).toFloat()
        gyroRollDeg = Math.toDegrees(orientationAngles[2].toDouble()).toFloat()
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private fun triggerVibration(ms: Long) {
        val duration = ms.coerceIn(4L, 250L)
        try {
            val vib = getVibratorInstance() ?: return
            if (!vib.hasVibrator()) return
            vib.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE))
        } catch (_: Throwable) {}
    }

    private fun triggerPatternVibration(csv: String) {
        try {
            val parts = csv.split(",").mapNotNull { it.trim().toLongOrNull()?.coerceIn(4L, 300L) }
            if (parts.isEmpty()) return
            val vib = getVibratorInstance() ?: return
            if (!vib.hasVibrator()) return
            val timings = LongArray(parts.size + 1)
            timings[0] = 0L
            for (i in parts.indices) timings[i + 1] = parts[i]
            vib.vibrate(VibrationEffect.createWaveform(timings, -1))
        } catch (_: Throwable) {}
    }

    private fun getVibratorInstance(): Vibrator? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            vm?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
    }

    // JavaScript <-> Android Native Hardware Bridge (`window.CloudyStormNative`)
    inner class CloudyStormHardwareBridge {
        @JavascriptInterface
        fun isOfflineApk(): Boolean = true

        @JavascriptInterface
        fun getCpuCores(): Int = cpuCores

        @JavascriptInterface
        fun getDeviceRamGb(): Double = (totalRamGb * 10.0).roundToInt() / 10.0

        @JavascriptInterface
        fun getRefreshRate(): Int = activeRefreshHz.roundToInt()

        @JavascriptInterface
        fun getGameMode(): String = activeGameModeName

        @JavascriptInterface
        fun getGpuRenderer(): String = gpuRendererName

        @JavascriptInterface
        fun getGpuApiInfo(): String {
            return if (vulkanVersionLabel.isNotEmpty()) "$vulkanVersionLabel • $gpuGlVersion" else gpuGlVersion
        }

        @JavascriptInterface
        fun getGpuTierHint(): String = gpuTierHint

        @JavascriptInterface
        fun setGameplayState(isLoading: Boolean, isPlaying: Boolean) {
            runOnUiThread {
                setNativeGameplayState(isLoading, isPlaying)
            }
        }

        @JavascriptInterface
        fun reportFrameNs(workNs: Long) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val clamped = workNs.coerceIn(500_000L, 60_000_000L)
                try { hintSession?.reportActualWorkDuration(clamped) } catch (_: Throwable) {}
            }
        }

        @JavascriptInterface
        fun vibrate(ms: Int) {
            triggerVibration(ms.toLong())
        }

        @JavascriptInterface
        fun vibratePattern(csv: String) {
            triggerPatternVibration(csv)
        }

        @JavascriptInterface
        fun setGyroEnabled(enabled: Boolean) {
            gyroActive = enabled
            runOnUiThread {
                if (enabled) registerGyroListener()
                else sensorManager?.unregisterListener(this@MainActivity)
            }
        }

        @JavascriptInterface
        fun getGyroAxes(): String {
            return String.format(Locale.US, "%.3f,%.3f", gyroRollDeg, gyroPitchDeg)
        }
    }

    // Zero-copy mmap APK Asset Interceptor: serves 100% of game engine & 86.4 MB assets offline!
    private class OfflineAssetWebViewClient(private val assetManager: AssetManager) : WebViewClient() {

        private val corsHeaders = mapOf(
            "Access-Control-Allow-Origin" to "https://$OFFLINE_HOST",
            "Cache-Control" to "public, max-age=31536000, immutable"
        )

        override fun shouldInterceptRequest(
            view: WebView?,
            request: WebResourceRequest?
        ): WebResourceResponse? {
            val uri = request?.url ?: return null
            if (uri.host != OFFLINE_HOST) {
                // Strictly offline — zero external network dependency!
                return WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    204,
                    "Offline",
                    corsHeaders,
                    ByteArrayInputStream(ByteArray(0))
                )
            }

            val rawPath = (uri.path ?: "/").trimStart('/')
            val assetRelPath = if (rawPath.isEmpty()) "www/index.html" else "www/$rawPath"

            return try {
                val stream = assetManager.open(assetRelPath, AssetManager.ACCESS_RANDOM)
                val mime = mimeTypeFor(assetRelPath)
                val encoding = if (mime.startsWith("text/") || mime == "application/json" || mime == "application/manifest+json") "UTF-8" else null
                WebResourceResponse(mime, encoding, 200, "OK", corsHeaders, stream)
            } catch (_: Throwable) {
                WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    404,
                    "Not Found",
                    corsHeaders,
                    ByteArrayInputStream(ByteArray(0))
                )
            }
        }

        private fun mimeTypeFor(path: String): String {
            val lower = path.lowercase(Locale.US)
            return when {
                lower.endsWith(".html") || lower.endsWith(".htm") -> "text/html"
                lower.endsWith(".js") || lower.endsWith(".mjs") -> "text/javascript"
                lower.endsWith(".css") -> "text/css"
                lower.endsWith(".json") -> "application/json"
                lower.endsWith(".webmanifest") -> "application/manifest+json"
                lower.endsWith(".wasm") -> "application/wasm"
                lower.endsWith(".glb") -> "model/gltf-binary"
                lower.endsWith(".gltf") -> "model/gltf+json"
                lower.endsWith(".hdr") || lower.endsWith(".bin") -> "application/octet-stream"
                lower.endsWith(".png") -> "image/png"
                lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
                lower.endsWith(".webp") -> "image/webp"
                lower.endsWith(".svg") -> "image/svg+xml"
                lower.endsWith(".mp3") -> "audio/mpeg"
                lower.endsWith(".ogg") -> "audio/ogg"
                lower.endsWith(".wav") -> "audio/wav"
                else -> "application/octet-stream"
            }
        }
    }
}
