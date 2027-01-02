package com.cloudystorm.bengaldelta

object RustEngineBridge {
    init {
        System.loadLibrary("cloudystorm")
    }

    @JvmStatic
    external fun nativeInit(width: Int, height: Int, initialTier: Int): String

    @JvmStatic
    external fun nativeResize(width: Int, height: Int)

    @JvmStatic
    external fun nativeUploadTerrainLayer(layer: Int, size: Int, rgba: ByteArray)

    @JvmStatic
    external fun nativeUploadWaterNormal(size: Int, rgba: ByteArray)

    @JvmStatic
    external fun nativeStepAndRender(
        dt: Float,
        pitch: Float,
        roll: Float,
        yaw: Float,
        throttle: Float,
        flags: Int,
        telemetryOut: FloatArray
    )

    // Actions:
    // 0: spawnAt(arg), 1: toggleAircraft, 2: cycleCamera, 3: cycleTime,
    // 4: cycleWeather, 5: cycleQuality, 6: toggleAssist, 7: toggleRaceMode,
    // 8: setPaused(arg), 9: currentRegionName, 10: qualityLabel
    @JvmStatic
    external fun nativeAction(action: Int, arg: Int): String
}
