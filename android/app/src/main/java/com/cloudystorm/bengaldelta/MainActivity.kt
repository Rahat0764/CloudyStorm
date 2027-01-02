package com.cloudystorm.bengaldelta

import android.app.ActivityManager
import android.app.GameManager
import android.app.GameState
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.opengl.GLSurfaceView
import android.os.Build
import android.os.Bundle
import android.os.PerformanceHintManager
import android.os.PowerManager
import android.os.Process
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.Surface
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.nio.ByteBuffer
import java.util.Locale
import java.util.concurrent.ConcurrentLinkedQueue
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

class MainActivity : AppCompatActivity(), SensorEventListener {

    private lateinit var glView: GLSurfaceView
    private lateinit var hudView: NativeHudOverlayView

    private var sensorManager: SensorManager? = null
    private var gameRotationSensor: Sensor? = null

    @Volatile private var activeRefreshHz: Float = 60f
    @Volatile private var totalRamGb: Double = 6.0
    @Volatile private var cpuCores: Int = Runtime.getRuntime().availableProcessors().coerceAtLeast(4)

    // Flight control state shared lock-free with Native Rust GLThread
    @Volatile var ctrlPitch: Float = 0f
    @Volatile var ctrlRoll: Float = 0f
    @Volatile var ctrlYaw: Float = 0f
    @Volatile var ctrlThrottle: Float = 0.78f
    @Volatile var ctrlBoost: Boolean = false
    @Volatile var ctrlBrake: Boolean = false
    @Volatile var ctrlFlaps: Boolean = false

    @Volatile var gyroEnabled: Boolean = false
    @Volatile private var gyroRollDeg: Float = 0f
    @Volatile private var gyroPitchDeg: Float = 0f
    @Volatile private var gyroZeroPitch: Float = 0f
    private val rotMat = FloatArray(9)
    private val remappedMat = FloatArray(9)
    private val orientationAngles = FloatArray(3)

    // Live telemetry written by Native Rust GLThread (zero heap allocations!)
    val telemetry = FloatArray(16)
    @Volatile var gpuLabel: String = "OpenGL ES 3.2"
    @Volatile var regionLabel: String = "Chittagong Supersonic Canyon Gorge"
    @Volatile var qualityLabel: String = "Auto (High)"
    @Volatile var bannerText: String = "Native Rust ARM64 • Supersonic Canyon Run"
    @Volatile var bannerUntilMs: Long = 0L
    @Volatile var spawnIdx: Int = 0
    @Volatile var isPaused: Boolean = false

    val pendingActions = ConcurrentLinkedQueue<Pair<Int, Int>>()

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
        detectHardwareMemory()
        unlockHighRefreshDisplayAndGameMode()

        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        gameRotationSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR)
            ?: sensorManager?.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)

        glView = GLSurfaceView(this).apply {
            setEGLContextClientVersion(3)
            setEGLConfigChooser(8, 8, 8, 8, 24, 0)
            preserveEGLContextOnPause = true
            setRenderer(NativeRustRenderer())
            renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
        }

        hudView = NativeHudOverlayView(this)

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.rgb(8, 18, 34))
            addView(
                glView,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            )
            addView(
                hudView,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            )
        }
        setContentView(root)
        bannerUntilMs = System.currentTimeMillis() + 3400L

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                isPaused = !isPaused
                enqueueAction(8, if (isPaused) 1 else 0)
                showBanner(if (isPaused) "Paused — Tap PAUSE or Back to Resume" else "Flight Resumed")
                hudView.postInvalidateOnAnimation()
            }
        })
    }

    fun enqueueAction(code: Int, arg: Int = 0) {
        pendingActions.add(code to arg)
        vibrateTap(12L)
    }

    fun showBanner(msg: String, durationMs: Long = 2400L) {
        bannerText = msg
        bannerUntilMs = System.currentTimeMillis() + durationMs
    }

    fun toggleGyro(): Boolean {
        gyroEnabled = !gyroEnabled
        if (gyroEnabled) {
            gyroZeroPitch = gyroPitchDeg
            registerGyroListener()
            showBanner("120Hz Native Gyro Tilt: ON")
        } else {
            sensorManager?.unregisterListener(this)
            showBanner("Touch Thumbstick Mode")
        }
        vibrateTap(16L)
        return gyroEnabled
    }

    private fun detectHardwareMemory() {
        cpuCores = Runtime.getRuntime().availableProcessors().coerceAtLeast(2)
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        if (am != null) {
            val memInfo = ActivityManager.MemoryInfo()
            am.getMemoryInfo(memInfo)
            if (memInfo.totalMem > 0L) {
                totalRamGb = memInfo.totalMem.toDouble() / (1024.0 * 1024.0 * 1024.0)
            }
        }
    }

    private fun initialHardwareTier(glRenderer: String): Int {
        val r = glRenderer.lowercase(Locale.US)
        if (r.contains("immortalis") || r.contains("xclipse 9")) return 2
        val adreno = Regex("adreno[^0-9]*([0-9]{3,4})").find(r)?.groupValues?.getOrNull(1)?.toIntOrNull()
        if (adreno != null) {
            return when {
                adreno >= 730 || adreno in 660..699 -> 2
                adreno in 710..729 || adreno in 630..659 -> 1
                else -> 0
            }
        }
        val mali = Regex("mali-g([0-9]{2,3})").find(r)?.groupValues?.getOrNull(1)?.toIntOrNull()
        if (mali != null) {
            return when {
                mali >= 710 || mali in 78..99 -> 2
                mali in 610..709 || mali in 68..77 -> 1
                else -> 0
            }
        }
        return if (totalRamGb >= 7.5 && cpuCores >= 8) 2 else if (totalRamGb >= 4.5) 1 else 0
    }

    private fun unlockHighRefreshDisplayAndGameMode() {
        var batterySaver = false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                val gm = getSystemService(GameManager::class.java)
                if (gm?.gameMode == GameManager.GAME_MODE_BATTERY) {
                    batterySaver = true
                }
            } catch (_: Throwable) {}
        }

        @Suppress("DEPRECATION")
        val disp = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) display else windowManager.defaultDisplay
        if (disp != null) {
            val modes = disp.supportedModes
            if (!modes.isNullOrEmpty()) {
                val cur = disp.mode
                val best = if (batterySaver) {
                    modes.minByOrNull { abs(it.refreshRate - 60f) } ?: cur
                } else {
                    modes.filter { it.physicalWidth == cur.physicalWidth && it.physicalHeight == cur.physicalHeight }
                        .maxByOrNull { it.refreshRate } ?: cur
                }
                activeRefreshHz = best.refreshRate.coerceIn(60f, 165f)
                window.attributes = window.attributes.apply {
                    preferredDisplayModeId = best.modeId
                    preferredRefreshRate = best.refreshRate
                }
            } else {
                activeRefreshHz = disp.refreshRate.coerceIn(60f, 165f)
            }
        }

        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        if (pm?.isSustainedPerformanceModeSupported == true && !batterySaver) {
            try { window.setSustainedPerformanceMode(true) } catch (_: Throwable) {}
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            try {
                val gm = getSystemService(GameManager::class.java)
                gm?.setGameState(GameState(false, GameState.MODE_GAMEPLAY_UNINTERRUPTIBLE))
            } catch (_: Throwable) {}
        }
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
        glView.onResume()
        if (gyroEnabled) registerGyroListener()
    }

    override fun onPause() {
        sensorManager?.unregisterListener(this)
        glView.onPause()
        super.onPause()
    }

    private fun registerGyroListener() {
        val sensor = gameRotationSensor ?: return
        sensorManager?.unregisterListener(this)
        sensorManager?.registerListener(this, sensor, SensorManager.SENSOR_DELAY_GAME)
    }

    override fun onSensorChanged(event: SensorEvent?) {
        if (event == null || !gyroEnabled) return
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
            else -> System.arraycopy(rotMat, 0, remappedMat, 0, 9)
        }
        SensorManager.getOrientation(remappedMat, orientationAngles)
        gyroPitchDeg = Math.toDegrees(orientationAngles[1].toDouble()).toFloat()
        gyroRollDeg = Math.toDegrees(orientationAngles[2].toDouble()).toFloat()
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    fun vibrateTap(ms: Long = 10L) {
        try {
            val vib = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            } ?: return
            if (vib.hasVibrator()) {
                vib.vibrate(VibrationEffect.createOneShot(ms.coerceIn(4L, 80L), VibrationEffect.DEFAULT_AMPLITUDE))
            }
        } catch (_: Throwable) {}
    }

    // Physical Hardware Keyboard / Bluetooth Controller Support
    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        when (keyCode) {
            KeyEvent.KEYCODE_W, KeyEvent.KEYCODE_DPAD_UP -> { ctrlPitch = 1f; return true }
            KeyEvent.KEYCODE_S, KeyEvent.KEYCODE_DPAD_DOWN -> { ctrlPitch = -1f; return true }
            KeyEvent.KEYCODE_A, KeyEvent.KEYCODE_DPAD_LEFT -> { ctrlRoll = -1f; return true }
            KeyEvent.KEYCODE_D, KeyEvent.KEYCODE_DPAD_RIGHT -> { ctrlRoll = 1f; return true }
            KeyEvent.KEYCODE_Q -> { ctrlYaw = -1f; return true }
            KeyEvent.KEYCODE_E -> { ctrlYaw = 1f; return true }
            KeyEvent.KEYCODE_SHIFT_LEFT, KeyEvent.KEYCODE_BUTTON_R2 -> { ctrlBoost = true; return true }
            KeyEvent.KEYCODE_B, KeyEvent.KEYCODE_BUTTON_L2 -> { ctrlBrake = true; return true }
            KeyEvent.KEYCODE_C, KeyEvent.KEYCODE_BUTTON_Y -> { enqueueAction(2, 0); return true }
            KeyEvent.KEYCODE_V, KeyEvent.KEYCODE_BUTTON_X -> { enqueueAction(1, 0); return true }
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onKeyUp(keyCode: Int, event: KeyEvent?): Boolean {
        when (keyCode) {
            KeyEvent.KEYCODE_W, KeyEvent.KEYCODE_S, KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN -> { ctrlPitch = 0f; return true }
            KeyEvent.KEYCODE_A, KeyEvent.KEYCODE_D, KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT -> { ctrlRoll = 0f; return true }
            KeyEvent.KEYCODE_Q, KeyEvent.KEYCODE_E -> { ctrlYaw = 0f; return true }
            KeyEvent.KEYCODE_SHIFT_LEFT, KeyEvent.KEYCODE_BUTTON_R2 -> { ctrlBoost = false; return true }
            KeyEvent.KEYCODE_B, KeyEvent.KEYCODE_BUTTON_L2 -> { ctrlBrake = false; return true }
        }
        return super.onKeyUp(keyCode, event)
    }

    // ========================================================================
    // Dedicated Hardware OpenGL ES 3.2 Native Rust Render Thread (GLThread)
    // ========================================================================
    private inner class NativeRustRenderer : GLSurfaceView.Renderer {
        private var lastTimeNs: Long = 0L
        private var frameCounter: Int = 0
        private var glThreadHintSession: PerformanceHintManager.Session? = null

        override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
            // Pin THIS exact native Rust GLThread onto Android Big/Prime CPU cores via ADPF!
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                try {
                    glThreadHintSession?.close()
                    val phm = getSystemService(PerformanceHintManager::class.java)
                    val targetNs = (1_000_000_000.0 / activeRefreshHz.coerceAtLeast(60f)).toLong()
                    glThreadHintSession = phm?.createHintSession(intArrayOf(Process.myTid()), targetNs)
                } catch (_: Throwable) {
                    glThreadHintSession = null
                }
            }

            val w = glView.width.coerceAtLeast(640)
            val h = glView.height.coerceAtLeast(360)
            val rawGpu = gl?.glGetString(GL10.GL_RENDERER) ?: ""
            val tier = initialHardwareTier(rawGpu)
            val detected = RustEngineBridge.nativeInit(w, h, tier)
            gpuLabel = detected
                .replace(Regex("\\(TM\\)|\\(R\\)|Qualcomm|ARM", RegexOption.IGNORE_CASE), "")
                .trim()
                .ifEmpty { "GLES 3.2 GPU" }
            qualityLabel = RustEngineBridge.nativeAction(10, 0)

            // Stream bundled offline CC0 PBR textures straight from APK mmap assets into GPU Texture2DArray!
            val texRes = if (tier >= 2) 1024 else 512
            val layers = arrayOf(
                "tex/sand_diff.jpg",
                "tex/grass_diff.jpg",
                "tex/mud_diff.jpg",
                "tex/rock_diff.jpg",
                "tex/forest_diff.jpg",
                "tex/snow_diff.jpg",
                "tex/dirt_diff.jpg"
            )
            for (i in layers.indices) {
                decodeAssetRgba(layers[i], texRes)?.let { rgba ->
                    RustEngineBridge.nativeUploadTerrainLayer(i, texRes, rgba)
                }
            }
            decodeAssetRgba("tex/waternormals.jpg", 512)?.let { rgba ->
                RustEngineBridge.nativeUploadWaterNormal(512, rgba)
            }
            lastTimeNs = System.nanoTime()
        }

        override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
            RustEngineBridge.nativeResize(width.coerceAtLeast(64), height.coerceAtLeast(64))
        }

        override fun onDrawFrame(gl: GL10?) {
            val tStartNs = System.nanoTime()
            val dt = if (lastTimeNs == 0L) 0.016f else ((tStartNs - lastTimeNs) * 1e-9f).coerceIn(0.001f, 0.05f)
            lastTimeNs = tStartNs

            while (true) {
                val act = pendingActions.poll() ?: break
                val reply = RustEngineBridge.nativeAction(act.first, act.second)
                if (act.first == 5) qualityLabel = reply
                else if (reply.isNotEmpty() && act.first != 9) showBanner(reply)
            }

            var p = ctrlPitch
            var r = ctrlRoll
            if (gyroEnabled && abs(r) < 0.05f && abs(p) < 0.05f) {
                r = (gyroRollDeg / 28f).coerceIn(-1f, 1f)
                p = ((gyroPitchDeg - gyroZeroPitch) / 22f).coerceIn(-1f, 1f)
            }

            var flags = 0
            if (ctrlBoost) flags = flags or 1
            if (ctrlBrake) flags = flags or 2
            if (ctrlFlaps) flags = flags or 4

            RustEngineBridge.nativeStepAndRender(dt, p, r, ctrlYaw, ctrlThrottle, flags, telemetry)

            frameCounter++
            if ((frameCounter and 15) == 0) {
                regionLabel = RustEngineBridge.nativeAction(9, 0)
            }
            if ((frameCounter and 1) == 0) {
                hudView.postInvalidateOnAnimation()
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val workNs = (System.nanoTime() - tStartNs).coerceIn(300_000L, 50_000_000L)
                try { glThreadHintSession?.reportActualWorkDuration(workNs) } catch (_: Throwable) {}
            }
        }

        private fun decodeAssetRgba(assetPath: String, targetSize: Int): ByteArray? {
            return try {
                assets.open(assetPath).use { stream ->
                    val raw = BitmapFactory.decodeStream(stream) ?: return null
                    val scaled = if (raw.width == targetSize && raw.height == targetSize && raw.config == Bitmap.Config.ARGB_8888) {
                        raw
                    } else {
                        val b = Bitmap.createScaledBitmap(raw, targetSize, targetSize, true)
                        if (b !== raw) raw.recycle()
                        b
                    }
                    val argb8888 = if (scaled.config == Bitmap.Config.ARGB_8888) {
                        scaled
                    } else {
                        val copy = scaled.copy(Bitmap.Config.ARGB_8888, false)
                        scaled.recycle()
                        copy
                    }
                    val buf = ByteBuffer.allocate(targetSize * targetSize * 4)
                    argb8888.copyPixelsToBuffer(buf)
                    argb8888.recycle()
                    buf.array()
                }
            } catch (_: Throwable) {
                null
            }
        }
    }

    // ========================================================================
    // Ultra-Fast Native Skia Hardware HUD & Multi-Touch Flight Control Overlay
    // ========================================================================
    private inner class NativeHudOverlayView(context: Context) : View(context) {
        private val dp = resources.displayMetrics.density
        private val pillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(172, 10, 20, 34)
            style = Paint.Style.FILL
        }
        private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(95, 135, 206, 250)
            style = Paint.Style.STROKE
            strokeWidth = 1.2f * dp
        }
        private val accentPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.rgb(72, 226, 255)
            style = Paint.Style.FILL
        }
        private val burnerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.rgb(190, 118, 255)
            style = Paint.Style.FILL
        }
        private val textMain = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = 14.5f * dp
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        private val textSub = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(210, 182, 214, 240)
            textSize = 11.2f * dp
            typeface = Typeface.DEFAULT_BOLD
        }
        private val textBtn = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = 11.5f * dp
            textAlign = Paint.Align.CENTER
            typeface = Typeface.DEFAULT_BOLD
        }

        private val rectTmp = RectF()
        private var stickPointerId = -1
        private var stickOriginX = 0f
        private var stickOriginY = 0f
        private var stickCurX = 0f
        private var stickCurY = 0f

        private var thrPointerId = -1
        private var burnerPointerId = -1
        private var rollBtnPointerId = -1

        private val topButtons = ArrayList<Pair<RectF, Int>>() // rect -> button id

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            val w = width.toFloat()
            val h = height.toFloat()
            if (w < 64f || h < 64f) return

            val kmh = telemetry[0].roundToInt()
            val knots = telemetry[1].roundToInt()
            val altM = telemetry[2].roundToInt()
            val mach = telemetry[3]
            val thrPct = telemetry[4].roundToInt()
            val bankDeg = telemetry[6]
            val fps = telemetry[9].roundToInt().coerceAtLeast(1)
            val rank = telemetry[10].roundToInt().coerceIn(1, 6)
            val raceMode = telemetry[11] > 0.5f
            val isStol = telemetry[12] > 0.5f

            // 1. Top-Left Flight Telemetry Pill
            val pad = 14f * dp
            rectTmp.set(pad, pad, pad + 245f * dp, pad + 48f * dp)
            canvas.drawRoundRect(rectTmp, 14f * dp, 14f * dp, pillPaint)
            canvas.drawRoundRect(rectTmp, 14f * dp, 14f * dp, borderPaint)
            val machTxt = if (!isStol) String.format(Locale.US, " · M%.2f", mach) else ""
            canvas.drawText(
                "$kmh KM/H$machTxt   $altM M",
                pad + 13f * dp,
                pad + 21f * dp,
                textMain
            )
            canvas.drawText(regionLabel, pad + 13f * dp, pad + 38f * dp, textSub)

            // 2. Top-Center FPS + Native Rust ARM64 Hardware GPU Pill
            val fpsLabel = "$fps FPS • Rust • $gpuLabel"
            val fw = textSub.measureText(fpsLabel) + 26f * dp
            val fx0 = (w - fw) * 0.46f
            rectTmp.set(fx0, pad, fx0 + fw, pad + 32f * dp)
            canvas.drawRoundRect(rectTmp, 16f * dp, 16f * dp, pillPaint)
            canvas.drawRoundRect(rectTmp, 16f * dp, 16f * dp, borderPaint)
            textSub.color = Color.rgb(112, 245, 184)
            canvas.drawText(fpsLabel, fx0 + 13f * dp, pad + 20.5f * dp, textSub)
            textSub.color = Color.argb(210, 182, 214, 240)

            // 3. Top-Right Quick Action Pills (SPAWN, JET/STOL, CAM, TIME, QUAL, GYRO)
            topButtons.clear()
            val labels = arrayOf(
                if (isStol) "✈ STOL" else "🚀 JET",
                "📍 MAP",
                "🎥 CAM",
                "☀ SKY",
                qualityLabel,
                if (gyroEnabled) "GYRO ON" else "GYRO"
            )
            var bx = w - pad
            for (i in labels.indices.reversed()) {
                val bw = (textBtn.measureText(labels[i]) + 22f * dp).coerceAtLeast(52f * dp)
                val r = RectF(bx - bw, pad, bx, pad + 34f * dp)
                canvas.drawRoundRect(r, 17f * dp, 17f * dp, pillPaint)
                canvas.drawRoundRect(r, 17f * dp, 17f * dp, borderPaint)
                canvas.drawText(labels[i], r.centerX(), r.centerY() + 4f * dp, textBtn)
                topButtons.add(r to i)
                bx -= (bw + 7f * dp)
            }

            // 4. Bottom-Center Cinematic Race & Attitude Horizon Pill (Emric Reel Style!)
            val bPillW = 290f * dp
            val bPillH = 38f * dp
            val bx0 = (w - bPillW) * 0.5f
            val by0 = h - pad - bPillH
            rectTmp.set(bx0, by0, bx0 + bPillW, by0 + bPillH)
            canvas.drawRoundRect(rectTmp, 19f * dp, 19f * dp, pillPaint)
            canvas.drawRoundRect(rectTmp, 19f * dp, 19f * dp, borderPaint)

            val rankSuffix = when (rank) {
                1 -> "1st"
                2 -> "2nd"
                3 -> "3rd"
                else -> "${rank}th"
            }
            val modeTag = if (raceMode) rankSuffix else "WING"
            canvas.drawText(modeTag, bx0 + 15f * dp, by0 + 24f * dp, textMain)

            // 6-Jet Squadron Progress Icons
            val mySlot = (7 - rank).coerceIn(1, 6)
            for (s in 1..6) {
                val jx = bx0 + 56f * dp + (s - 1) * 14.5f * dp
                val jy = by0 + 23f * dp
                textSub.color = if (s == mySlot) Color.rgb(98, 218, 255) else Color.argb(120, 200, 215, 230)
                canvas.drawText("✈", jx, jy, textSub)
            }
            textSub.color = Color.argb(210, 182, 214, 240)

            // Artificial Bank Horizon Line inside bottom pill
            val hx = bx0 + 178f * dp
            val hy = by0 + 19f * dp
            val rad = Math.toRadians(bankDeg.toDouble()).toFloat()
            val hl = 19f * dp
            borderPaint.strokeWidth = 2.0f * dp
            borderPaint.color = Color.rgb(96, 196, 255)
            canvas.drawLine(
                hx - cos(rad) * hl,
                hy - sin(rad) * hl * 0.65f,
                hx + cos(rad) * hl,
                hy + sin(rad) * hl * 0.65f,
                borderPaint
            )
            borderPaint.strokeWidth = 1.2f * dp
            borderPaint.color = Color.argb(95, 135, 206, 250)

            // Knots Airspeed Readout on right of bottom pill
            canvas.drawText("$knots kts", bx0 + 214f * dp, by0 + 24f * dp, textMain)

            // 5. Left Virtual Flight Thumbstick
            val defStickX = pad + 82f * dp
            val defStickY = h - pad - 82f * dp
            val sx = if (stickPointerId != -1) stickOriginX else defStickX
            val sy = if (stickPointerId != -1) stickOriginY else defStickY
            val kx = if (stickPointerId != -1) stickCurX else defStickX
            val ky = if (stickPointerId != -1) stickCurY else defStickY
            val outerR = 56f * dp
            canvas.drawCircle(sx, sy, outerR, pillPaint)
            canvas.drawCircle(sx, sy, outerR, borderPaint)
            canvas.drawCircle(kx, ky, 23f * dp, accentPaint)

            // 6. Right Controls: Supersonic BURNER Button, ROLL 90° Knife-Edge Button & Throttle Bar
            val thrX = w - pad - 24f * dp
            val thrTop = h * 0.34f
            val thrBot = h - pad - 18f * dp
            rectTmp.set(thrX - 13f * dp, thrTop, thrX + 13f * dp, thrBot)
            canvas.drawRoundRect(rectTmp, 13f * dp, 13f * dp, pillPaint)
            canvas.drawRoundRect(rectTmp, 13f * dp, 13f * dp, borderPaint)

            val fillFrac = ctrlThrottle.coerceIn(0f, 1f)
            val fillTop = thrBot - (thrBot - thrTop) * fillFrac
            rectTmp.set(thrX - 10f * dp, fillTop, thrX + 10f * dp, thrBot)
            canvas.drawRoundRect(
                rectTmp,
                10f * dp,
                10f * dp,
                if (ctrlBoost) burnerPaint else accentPaint
            )
            canvas.drawText(
                if (ctrlBoost) "MAX" else "$thrPct%",
                thrX,
                thrTop - 8f * dp,
                textBtn
            )

            // AFTERBURNER / BOOST circular button
            val burnCx = w - pad - 104f * dp
            val burnCy = h - pad - 62f * dp
            val burnR = 40f * dp
            canvas.drawCircle(burnCx, burnCy, burnR, if (ctrlBoost) burnerPaint else pillPaint)
            canvas.drawCircle(burnCx, burnCy, burnR, borderPaint)
            canvas.drawText(if (isStol) "BOOST" else "BURNER", burnCx, burnCy + 4f * dp, textBtn)

            // 90° Canyon Knife-Edge ROLL button above Burner
            val rollCx = w - pad - 104f * dp
            val rollCy = h - pad - 154f * dp
            val rollR = 30f * dp
            canvas.drawCircle(rollCx, rollCy, rollR, if (rollBtnPointerId != -1) accentPaint else pillPaint)
            canvas.drawCircle(rollCx, rollCy, rollR, borderPaint)
            canvas.drawText("ROLL", rollCx, rollCy + 4f * dp, textBtn)

            // 7. Center Toast Banner
            if (System.currentTimeMillis() < bannerUntilMs && bannerText.isNotEmpty()) {
                val tw = textMain.measureText(bannerText) + 34f * dp
                val tx0 = (w - tw) * 0.5f
                val ty0 = pad + 44f * dp
                rectTmp.set(tx0, ty0, tx0 + tw, ty0 + 34f * dp)
                canvas.drawRoundRect(rectTmp, 17f * dp, 17f * dp, pillPaint)
                canvas.drawRoundRect(rectTmp, 17f * dp, 17f * dp, borderPaint)
                canvas.drawText(bannerText, (w - tw) * 0.5f + 17f * dp, ty0 + 22f * dp, textMain)
            }
        }

        override fun onTouchEvent(ev: MotionEvent): Boolean {
            val w = width.toFloat()
            val h = height.toFloat()
            val pad = 14f * dp
            val maxStickR = 56f * dp

            val burnCx = w - pad - 104f * dp
            val burnCy = h - pad - 62f * dp
            val rollCx = w - pad - 104f * dp
            val rollCy = h - pad - 154f * dp
            val thrX = w - pad - 24f * dp
            val thrTop = h * 0.34f
            val thrBot = h - pad - 18f * dp

            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                    val idx = ev.actionIndex
                    val pid = ev.getPointerId(idx)
                    val x = ev.getX(idx)
                    val y = ev.getY(idx)

                    // Check top bar buttons first
                    for ((rect, btnId) in topButtons) {
                        if (rect.contains(x, y)) {
                            when (btnId) {
                                0 -> enqueueAction(1, 0) // Toggle Jet / STOL
                                1 -> {
                                    spawnIdx = (spawnIdx + 1) % 6
                                    enqueueAction(0, spawnIdx)
                                }
                                2 -> enqueueAction(2, 0) // Cycle Camera
                                3 -> enqueueAction(3, 0) // Cycle Time of Day
                                4 -> enqueueAction(5, 0) // Cycle Quality
                                5 -> toggleGyro()
                            }
                            invalidate()
                            return true
                        }
                    }

                    // Bottom race/wingman pill tap toggles 6-Jet Race vs Wingman Free Flight
                    if (y > h - pad - 44f * dp && abs(x - w * 0.5f) < 150f * dp) {
                        enqueueAction(7, 0)
                        invalidate()
                        return true
                    }

                    if (hypot(x - burnCx, y - burnCy) <= 46f * dp) {
                        burnerPointerId = pid
                        ctrlBoost = true
                        ctrlThrottle = max(ctrlThrottle, 0.95f)
                        vibrateTap(18L)
                    } else if (hypot(x - rollCx, y - rollCy) <= 36f * dp) {
                        rollBtnPointerId = pid
                        ctrlRoll = 1.0f
                        vibrateTap(12L)
                    } else if (x >= thrX - 34f * dp && y >= thrTop - 20f * dp) {
                        thrPointerId = pid
                        ctrlThrottle = ((thrBot - y) / (thrBot - thrTop)).coerceIn(0f, 1f)
                    } else if (x < w * 0.52f && stickPointerId == -1) {
                        stickPointerId = pid
                        stickOriginX = x
                        stickOriginY = y
                        stickCurX = x
                        stickCurY = y
                        ctrlRoll = 0f
                        ctrlPitch = 0f
                    }
                    invalidate()
                }

                MotionEvent.ACTION_MOVE -> {
                    for (i in 0 until ev.pointerCount) {
                        val pid = ev.getPointerId(i)
                        val x = ev.getX(i)
                        val y = ev.getY(i)
                        if (pid == stickPointerId) {
                            var dx = x - stickOriginX
                            var dy = y - stickOriginY
                            val dist = hypot(dx, dy)
                            if (dist > maxStickR) {
                                dx = dx / dist * maxStickR
                                dy = dy / dist * maxStickR
                            }
                            stickCurX = stickOriginX + dx
                            stickCurY = stickOriginY + dy
                            ctrlRoll = (dx / maxStickR).coerceIn(-1f, 1f)
                            // Drag down = pull back on stick (climb +pitch); drag up = dive (-pitch);
                            // Also intuitive direct climb: let's examine — pulling down or pushing up?
                            // Standard mobile flight thumbstick: UP = climb (+pitch), DOWN = descend (-pitch)
                            // so users who said "upore utha nama easy koro" push UP to go UP and DOWN to go DOWN!
                            ctrlPitch = (-dy / maxStickR).coerceIn(-1f, 1f)
                        } else if (pid == thrPointerId) {
                            ctrlThrottle = ((thrBot - y) / (thrBot - thrTop)).coerceIn(0f, 1f)
                        }
                    }
                    invalidate()
                }

                MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP, MotionEvent.ACTION_CANCEL -> {
                    val idx = ev.actionIndex
                    val pid = ev.getPointerId(idx)
                    val isCancel = ev.actionMasked == MotionEvent.ACTION_CANCEL
                    if (isCancel || pid == stickPointerId) {
                        stickPointerId = -1
                        ctrlRoll = 0f
                        ctrlPitch = 0f
                    }
                    if (isCancel || pid == thrPointerId) {
                        thrPointerId = -1
                    }
                    if (isCancel || pid == burnerPointerId) {
                        burnerPointerId = -1
                        ctrlBoost = false
                    }
                    if (isCancel || pid == rollBtnPointerId) {
                        rollBtnPointerId = -1
                        if (stickPointerId == -1) ctrlRoll = 0f
                    }
                    invalidate()
                }
            }
            return true
        }
    }
}
