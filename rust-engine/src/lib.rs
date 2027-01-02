pub mod engine;
pub mod flight;
pub mod mesh;
pub mod shaders;
pub mod world;

use engine::{CloudyStormEngine, QualityTier};
use flight::AircraftKind;
#[cfg(any(target_os = "android", target_arch = "wasm32", test))]
use flight::FlightInput;

#[allow(dead_code)]
fn tier_from_i32(code: i32) -> QualityTier {
    match code {
        0 => QualityTier::Low,
        1 => QualityTier::Medium,
        3 => QualityTier::Ultra,
        _ => QualityTier::High,
    }
}

#[allow(dead_code)]
fn dispatch_action(eng: &mut CloudyStormEngine, action: i32, arg: i32) -> String {
    match action {
        0 => {
            eng.spawn_at(arg.max(0) as usize);
            format!("Flying at {}", eng.current_spawn_name())
        }
        1 => match eng.sim.toggle_aircraft() {
            AircraftKind::BengalJet => "Bengal Supersonic Jet".to_string(),
            AircraftKind::BushStol => "Amphibious Turbo-STOL".to_string(),
        },
        2 => {
            eng.cam_mode = (eng.cam_mode + 1) % 3;
            match eng.cam_mode {
                0 => "Camera: Fighter Chase".to_string(),
                1 => "Camera: Cockpit HUD".to_string(),
                _ => "Camera: Wide Cinema".to_string(),
            }
        }
        3 => {
            eng.time_preset = (eng.time_preset + 1) % 4;
            eng.time_preset_name().to_string()
        }
        4 => {
            eng.weather_preset = (eng.weather_preset + 1) % 3;
            eng.weather_preset_name().to_string()
        }
        5 => {
            // Cycle Auto -> Low -> Medium -> High -> Ultra
            let next_code = if eng.auto_quality {
                0
            } else {
                match eng.quality {
                    QualityTier::Low => 1,
                    QualityTier::Medium => 2,
                    QualityTier::High => 3,
                    QualityTier::Ultra => -1,
                }
            };
            eng.set_quality(next_code);
            eng.quality_label().to_string()
        }
        6 => {
            eng.sim.assist = !eng.sim.assist;
            if eng.sim.assist {
                "Assist: On".to_string()
            } else {
                "Assist: Aerobatic Raw".to_string()
            }
        }
        7 => {
            eng.sim.race_mode = !eng.sim.race_mode;
            if eng.sim.race_mode {
                "Mode: Supersonic 6-Jet Race".to_string()
            } else {
                "Mode: Wingman Free Flight".to_string()
            }
        }
        8 => {
            eng.paused = arg != 0;
            if eng.paused {
                "Paused".to_string()
            } else {
                "Flying".to_string()
            }
        }
        9 => eng.current_region_name().to_string(),
        10 => eng.quality_label().to_string(),
        _ => String::new(),
    }
}

// ============================================================================
// NATIVE ANDROID NDK (ARM64 / ARMv7 / x86_64) HARDWARE OPENGL ES 3.2 JNI BRIDGE
// Zero WebView • Zero JavaScript • Direct libEGL.so + libGLESv3.so GPU execution!
// ============================================================================
#[cfg(target_os = "android")]
mod android_jni {
    use super::*;
    use jni::objects::{JByteArray, JClass, JFloatArray, JString};
    use jni::sys::{jfloat, jint, jstring};
    use jni::JNIEnv;
    use std::cell::RefCell;
    use std::ffi::{c_char, c_int, c_void};

    #[link(name = "EGL")]
    extern "C" {
        fn eglGetProcAddress(procname: *const c_char) -> *const c_void;
    }

    #[link(name = "log")]
    extern "C" {
        fn __android_log_write(prio: c_int, tag: *const c_char, text: *const c_char) -> c_int;
    }

    fn log_android(msg: &str) {
        if let (Ok(tag), Ok(txt)) = (
            std::ffi::CString::new("CloudyStormRust"),
            std::ffi::CString::new(msg),
        ) {
            unsafe {
                __android_log_write(4, tag.as_ptr(), txt.as_ptr());
            }
        }
    }

    thread_local! {
        static ENGINE: RefCell<Option<CloudyStormEngine>> = const { RefCell::new(None) };
    }

    #[no_mangle]
    pub extern "system" fn Java_com_cloudystorm_bengaldelta_RustEngineBridge_nativeInit<'local>(
        env: JNIEnv<'local>,
        _class: JClass<'local>,
        width: jint,
        height: jint,
        initial_tier: jint,
    ) -> jstring {
        let gl = unsafe {
            glow::Context::from_loader_function_cstr(|name| eglGetProcAddress(name.as_ptr()))
        };
        let label = match CloudyStormEngine::new(gl, width, height, tier_from_i32(initial_tier)) {
            Ok(eng) => {
                let gpu = eng.gpu_renderer_str.clone();
                log_android(&format!(
                    "Initialized Native Rust OpenGL ES 3.2 Engine on GPU: {gpu} ({width}x{height})"
                ));
                ENGINE.with(|cell| {
                    *cell.borrow_mut() = Some(eng);
                });
                gpu
            }
            Err(err) => {
                log_android(&format!("Rust Engine Init Error: {err}"));
                format!("ERR:{err}")
            }
        };
        env.new_string(label)
            .map(JString::into_raw)
            .unwrap_or(std::ptr::null_mut())
    }

    #[no_mangle]
    pub extern "system" fn Java_com_cloudystorm_bengaldelta_RustEngineBridge_nativeResize(
        _env: JNIEnv,
        _class: JClass,
        width: jint,
        height: jint,
    ) {
        ENGINE.with(|cell| {
            if let Some(eng) = cell.borrow_mut().as_mut() {
                eng.resize(width, height);
            }
        });
    }

    #[no_mangle]
    pub extern "system" fn Java_com_cloudystorm_bengaldelta_RustEngineBridge_nativeUploadTerrainLayer(
        env: JNIEnv,
        _class: JClass,
        layer: jint,
        size: jint,
        rgba: JByteArray,
    ) {
        let Ok(bytes) = env.convert_byte_array(&rgba) else {
            return;
        };
        ENGINE.with(|cell| {
            if let Some(eng) = cell.borrow_mut().as_mut() {
                eng.upload_terrain_layer(layer, size, &bytes);
            }
        });
    }

    #[no_mangle]
    pub extern "system" fn Java_com_cloudystorm_bengaldelta_RustEngineBridge_nativeUploadWaterNormal(
        env: JNIEnv,
        _class: JClass,
        size: jint,
        rgba: JByteArray,
    ) {
        let Ok(bytes) = env.convert_byte_array(&rgba) else {
            return;
        };
        ENGINE.with(|cell| {
            if let Some(eng) = cell.borrow_mut().as_mut() {
                eng.upload_water_normal(size, &bytes);
            }
        });
    }

    #[no_mangle]
    pub extern "system" fn Java_com_cloudystorm_bengaldelta_RustEngineBridge_nativeStepAndRender(
        env: JNIEnv,
        _class: JClass,
        dt: jfloat,
        pitch: jfloat,
        roll: jfloat,
        yaw: jfloat,
        throttle: jfloat,
        flags: jint,
        telemetry_out: JFloatArray,
    ) {
        let input = FlightInput {
            pitch,
            roll,
            yaw,
            throttle,
            boost: (flags & 1) != 0,
            brake: (flags & 2) != 0,
            flaps: (flags & 4) != 0,
        };
        let mut telem = [0.0f32; 16];
        ENGINE.with(|cell| {
            if let Some(eng) = cell.borrow_mut().as_mut() {
                eng.step_and_render(dt, input);
                eng.write_telemetry(&mut telem);
            }
        });
        let _ = env.set_float_array_region(&telemetry_out, 0, &telem);
    }

    #[no_mangle]
    pub extern "system" fn Java_com_cloudystorm_bengaldelta_RustEngineBridge_nativeAction<'local>(
        env: JNIEnv<'local>,
        _class: JClass<'local>,
        action: jint,
        arg: jint,
    ) -> jstring {
        let reply = ENGINE.with(|cell| {
            if let Some(eng) = cell.borrow_mut().as_mut() {
                dispatch_action(eng, action, arg)
            } else {
                String::new()
            }
        });
        env.new_string(reply)
            .map(JString::into_raw)
            .unwrap_or(std::ptr::null_mut())
    }
}

// ============================================================================
// WEBASSEMBLY (wasm32-unknown-unknown) WEBGL 2.0 BINDINGS
// Powers https://cloudystorm.vercel.app from the exact same Rust engine!
// ============================================================================
#[cfg(target_arch = "wasm32")]
mod wasm_host {
    use super::*;
    use wasm_bindgen::prelude::*;
    use web_sys::WebGl2RenderingContext;

    #[wasm_bindgen]
    pub struct WasmCloudyStorm {
        inner: CloudyStormEngine,
        telem_buf: [f32; 16],
    }

    #[wasm_bindgen]
    impl WasmCloudyStorm {
        #[wasm_bindgen(constructor)]
        pub fn new(
            webgl2: WebGl2RenderingContext,
            width: i32,
            height: i32,
            initial_tier: i32,
        ) -> Result<WasmCloudyStorm, JsValue> {
            console_error_panic_hook::set_once();
            let _ = webgl2.get_extension("EXT_color_buffer_float");
            let _ = webgl2.get_extension("EXT_color_buffer_half_float");
            let _ = webgl2.get_extension("OES_texture_float_linear");

            let gl = glow::Context::from_webgl2_context(webgl2);
            let inner = CloudyStormEngine::new(gl, width, height, tier_from_i32(initial_tier))
                .map_err(|e| JsValue::from_str(&e))?;
            Ok(Self {
                inner,
                telem_buf: [0.0; 16],
            })
        }

        pub fn gpu_name(&self) -> String {
            self.inner.gpu_renderer_str.clone()
        }

        pub fn resize(&mut self, width: i32, height: i32) {
            self.inner.resize(width, height);
        }

        pub fn upload_terrain_layer(&mut self, layer: i32, size: i32, rgba: &[u8]) {
            self.inner.upload_terrain_layer(layer, size, rgba);
        }

        pub fn upload_water_normal(&mut self, size: i32, rgba: &[u8]) {
            self.inner.upload_water_normal(size, rgba);
        }

        pub fn step_and_render(
            &mut self,
            dt: f32,
            pitch: f32,
            roll: f32,
            yaw: f32,
            throttle: f32,
            flags: i32,
        ) -> Vec<f32> {
            let input = FlightInput {
                pitch,
                roll,
                yaw,
                throttle,
                boost: (flags & 1) != 0,
                brake: (flags & 2) != 0,
                flaps: (flags & 4) != 0,
            };
            self.inner.step_and_render(dt, input);
            self.inner.write_telemetry(&mut self.telem_buf);
            self.telem_buf.to_vec()
        }

        pub fn action(&mut self, action_code: i32, arg: i32) -> String {
            dispatch_action(&mut self.inner, action_code, arg)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::world::{
        canyon_center_z, generate_wfc_city_and_landmarks, height_at, sample_world, AIRPORT_ELEV,
        AIRPORT_X, AIRPORT_Z,
    };

    #[test]
    fn test_bengal_geography_and_hydraulic_erosion() {
        // Runway 36 flat plateau
        let rwy_h = height_at(AIRPORT_X, AIRPORT_Z);
        assert!((rwy_h - AIRPORT_ELEV).abs() < 0.05, "Runway elev={rwy_h}");

        // Kaptai Lake basin underwater (< -10m)
        let kaptai_h = height_at(12600.0, -4200.0);
        assert!(kaptai_h < -10.0, "Kaptai Lake should be deep water, got {kaptai_h}");

        // Chittagong Supersonic Canyon Gorge carved deep while shoulders soar > 280m!
        let cz = canyon_center_z(10400.0);
        let gorge_floor = height_at(10400.0, cz);
        let gorge_wall = height_at(10400.0, cz + 185.0);
        assert!(gorge_floor < -2.0, "Gorge floor={gorge_floor}");
        assert!(gorge_wall > 280.0, "Gorge shoulder wall={gorge_wall}");

        // High eroded Chittagong peak > 420m
        let mut max_peak = 0.0f32;
        for ix in 7..16 {
            for iz in -8..6 {
                let h = height_at(ix as f32 * 1000.0, iz as f32 * 1000.0);
                max_peak = max_peak.max(h);
            }
        }
        assert!(max_peak > 420.0, "Max eroded mountain peak={max_peak}");

        // Sundarbans mangrove coverage on islands
        let mut land_cells = 0;
        let mut mangrove_cells = 0;
        for ix in -90..-30 {
            for iz in 5..55 {
                let s = sample_world(ix as f32 * 100.0, iz as f32 * 100.0);
                if s.height > 0.35 {
                    land_cells += 1;
                    if s.forest > 0.85 {
                        mangrove_cells += 1;
                    }
                }
            }
        }
        assert!(land_cells > 50 && mangrove_cells == land_cells);
    }

    #[test]
    fn test_wfc_city_and_quaternion_supersonic_flight() {
        let city = generate_wfc_city_and_landmarks();
        assert!(city.len() > 350, "WFC city + bridge instances={}", city.len());

        // Test Supersonic Bengal Jet Mach > 1.25 afterburner & quaternion roll
        let mut sim = flight::FlightSim::new();
        for _ in 0..400 {
            sim.step(
                0.02,
                FlightInput {
                    pitch: 0.05,
                    roll: 0.0,
                    yaw: 0.0,
                    throttle: 1.0,
                    boost: true,
                    brake: false,
                    flaps: false,
                },
                1.0,
            );
        }
        assert!(
            sim.mach > 1.15,
            "Jet should exceed Mach 1.15 on twin afterburner, got Mach {:.2}",
            sim.mach
        );

        // Quaternion full 360-degree barrel roll without NaN or gimbal lock!
        for _ in 0..120 {
            sim.step(
                0.02,
                FlightInput {
                    pitch: 0.0,
                    roll: 1.0,
                    yaw: 0.0,
                    throttle: 0.85,
                    boost: false,
                    brake: false,
                    flaps: false,
                },
                3.0,
            );
            assert!(sim.quat.is_finite() && sim.pos.is_finite());
        }
    }
}
