use glam::{Mat4, Vec2, Vec3, Vec4};
use glow::HasContext;

use crate::flight::{AircraftKind, FlightInput, FlightSim, SPAWN_NAMES};
use crate::mesh::{
    build_bengal_jet_mesh, build_bush_stol_mesh, build_clipmap_mesh,
    build_forest_instance_offsets, build_jet_vfx_mesh, build_ocean_mesh, build_tree_prototype,
    build_unit_box, build_vortex_ribbon_vertices, make_procedural_noise_rgba8, MeshData,
};
use crate::shaders::{
    aircraft_fs, aircraft_vs, city_fs, city_vs, clipmap_fs, clipmap_vs, forest_fs, forest_vs,
    ocean_fs, ocean_vs, JET_VFX_FS, JET_VFX_VS, POST_FS, POST_VS, SKY_FS, SKY_VS, VORTEX_FS,
    VORTEX_VS,
};
use crate::world::{
    bake_world_clipmap_rgba8, generate_wfc_city_and_landmarks, height_at, region_name,
    WORLD_TEX_SIZE,
};

struct GpuMesh {
    vao: glow::VertexArray,
    _vbo: glow::Buffer,
    _ibo: Option<glow::Buffer>,
    index_count: i32,
    instance_count: i32,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum QualityTier {
    Low = 0,
    Medium = 1,
    High = 2,
    Ultra = 3,
}

pub struct CloudyStormEngine {
    pub gl: glow::Context,
    pub sim: FlightSim,
    pub screen_w: i32,
    pub screen_h: i32,
    pub render_w: i32,
    pub render_h: i32,
    pub render_scale: f32,
    pub quality: QualityTier,
    pub auto_quality: bool,
    pub time_preset: usize,    // 0: Golden Hour, 1: High Noon, 2: Crimson Dusk, 3: Jochna Night
    pub weather_preset: usize, // 0: Clear Mach, 1: Cumulus Deck, 2: Monsoon Haze
    pub cam_mode: usize,       // 0: Dynamic Chase, 1: Cockpit, 2: Wide Cinema
    pub paused: bool,
    pub time_sec: f32,
    pub fps_smooth: f32,
    fps_acc: f32,
    fps_frames: u32,
    low_fps_timer: f32,

    // Camera state
    pub cam_pos: Vec3,
    pub cam_look: Vec3,
    cam_up: Vec3,
    cam_initialized: bool,

    // GPU programs
    prog_sky: glow::Program,
    prog_clipmap: glow::Program,
    prog_forest: glow::Program,
    prog_city: glow::Program,
    prog_ocean: glow::Program,
    prog_aircraft: glow::Program,
    prog_jet_vfx: glow::Program,
    prog_vortex: glow::Program,
    prog_post: glow::Program,

    // GPU geometry
    empty_vao: glow::VertexArray,
    clipmap_gpu: GpuMesh,
    ocean_gpu: GpuMesh,
    forest_gpu: GpuMesh,
    forest_max_instances: i32,
    city_gpu: GpuMesh,
    jet_gpu: GpuMesh,
    stol_gpu: GpuMesh,
    jet_vfx_gpu: GpuMesh,
    vortex_vao: glow::VertexArray,
    vortex_vbo: glow::Buffer,
    vortex_scratch: Vec<f32>,

    // GPU textures & offscreen HDR/Scene FBO
    tex_world: glow::Texture,
    tex_noise: glow::Texture,
    tex_terrain_arr: glow::Texture,
    terrain_tex_size: i32,
    tex_water_norm: glow::Texture,
    fbo_scene: Option<glow::Framebuffer>,
    tex_scene_color: Option<glow::Texture>,
    rbo_scene_depth: Option<glow::Renderbuffer>,
    pub gpu_renderer_str: String,
}

impl CloudyStormEngine {
    pub fn new(gl: glow::Context, width: i32, height: i32, initial_tier: QualityTier) -> Result<Self, String> {
        unsafe {
            let gpu_renderer_str = gl.get_parameter_string(glow::RENDERER);

            let prog_sky = compile_program(&gl, "sky", SKY_VS, SKY_FS)?;
            let prog_clipmap = compile_program(&gl, "clipmap", &clipmap_vs(), &clipmap_fs())?;
            let prog_forest = compile_program(&gl, "forest", &forest_vs(), &forest_fs())?;
            let prog_city = compile_program(&gl, "city", &city_vs(), &city_fs())?;
            let prog_ocean = compile_program(&gl, "ocean", &ocean_vs(), &ocean_fs())?;
            let prog_aircraft = compile_program(&gl, "aircraft", &aircraft_vs(), &aircraft_fs())?;
            let prog_jet_vfx = compile_program(&gl, "jet_vfx", JET_VFX_VS, JET_VFX_FS)?;
            let prog_vortex = compile_program(&gl, "vortex", VORTEX_VS, VORTEX_FS)?;
            let prog_post = compile_program(&gl, "post", POST_VS, POST_FS)?;

            let empty_vao = gl.create_vertex_array().map_err(|e| e.to_string())?;

            // 1. Upload 1024x1024 16-bit baked hydraulic-erosion world height + forest + biome map
            let world_bytes = bake_world_clipmap_rgba8();
            let tex_world = gl.create_texture().map_err(|e| e.to_string())?;
            gl.bind_texture(glow::TEXTURE_2D, Some(tex_world));
            gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_MIN_FILTER, glow::NEAREST as i32);
            gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_MAG_FILTER, glow::NEAREST as i32);
            gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_WRAP_S, glow::CLAMP_TO_EDGE as i32);
            gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_WRAP_T, glow::CLAMP_TO_EDGE as i32);
            gl.tex_image_2d(
                glow::TEXTURE_2D,
                0,
                glow::RGBA8 as i32,
                WORLD_TEX_SIZE as i32,
                WORLD_TEX_SIZE as i32,
                0,
                glow::RGBA,
                glow::UNSIGNED_BYTE,
                glow::PixelUnpackData::Slice(Some(&world_bytes)),
            );

            // 2. Tileable 3-channel fBm noise texture
            let noise_bytes = make_procedural_noise_rgba8(256);
            let tex_noise = gl.create_texture().map_err(|e| e.to_string())?;
            gl.bind_texture(glow::TEXTURE_2D, Some(tex_noise));
            gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_MIN_FILTER, glow::LINEAR_MIPMAP_LINEAR as i32);
            gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_MAG_FILTER, glow::LINEAR as i32);
            gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_WRAP_S, glow::REPEAT as i32);
            gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_WRAP_T, glow::REPEAT as i32);
            gl.tex_image_2d(
                glow::TEXTURE_2D,
                0,
                glow::RGBA8 as i32,
                256,
                256,
                0,
                glow::RGBA,
                glow::UNSIGNED_BYTE,
                glow::PixelUnpackData::Slice(Some(&noise_bytes)),
            );
            gl.generate_mipmap(glow::TEXTURE_2D);

            // 3. Default procedural 7-layer PBR terrain texture array (upgraded seamlessly when 2K JPGs stream in!)
            let terrain_tex_size = 512;
            let tex_terrain_arr = create_default_terrain_array(&gl, terrain_tex_size, &noise_bytes)?;

            // 4. Default procedural scrolling water normal map (upgraded when waternormals.jpg streams in!)
            let tex_water_norm = create_default_water_normal(&gl, &noise_bytes)?;

            // 5. Static GPU Meshes (zero per-frame VBO uploads except tiny wingtip vortex ribbon!)
            let clipmap_gpu = upload_indexed_mesh(&gl, &build_clipmap_mesh(7), &[(0, 3, 0)], 3)?;
            let ocean_gpu = upload_indexed_mesh(&gl, &build_ocean_mesh(112), &[(0, 2, 0)], 2)?;
            let tree_proto = build_tree_prototype();
            let forest_offsets = build_forest_instance_offsets(48, 72);
            let forest_max_instances = (forest_offsets.len() / 3) as i32;
            let forest_gpu = upload_instanced_mesh(
                &gl,
                &tree_proto,
                &[(0, 3, 0), (1, 3, 3), (2, 2, 6)],
                8,
                &forest_offsets,
                &[(3, 3, 0)],
                3,
            )?;

            // WFC Metropolis + Runway 36 + Meghna Suspension Bridge in 1 instanced draw call!
            let buildings = generate_wfc_city_and_landmarks();
            let mut city_inst_data = Vec::with_capacity(buildings.len() * 8);
            for b in &buildings {
                city_inst_data.extend_from_slice(&[
                    b.pos.x,
                    b.pos.y,
                    b.pos.z,
                    b.half_extents.x,
                    b.half_extents.y,
                    b.half_extents.z,
                    b.style,
                    b.seed,
                ]);
            }
            let city_gpu = upload_instanced_mesh(
                &gl,
                &build_unit_box(),
                &[(0, 3, 0), (1, 3, 3), (2, 2, 6)],
                8,
                &city_inst_data,
                &[(3, 3, 0), (4, 3, 3), (5, 2, 6)],
                8,
            )?;

            let ac_attrs = [(0, 3, 0), (1, 3, 3), (2, 3, 6), (3, 2, 9)];
            let jet_gpu = upload_indexed_mesh(&gl, &build_bengal_jet_mesh(), &ac_attrs, 11)?;
            let stol_gpu = upload_indexed_mesh(&gl, &build_bush_stol_mesh(), &ac_attrs, 11)?;
            let jet_vfx_gpu = upload_indexed_mesh(
                &gl,
                &build_jet_vfx_mesh(),
                &[(0, 3, 0), (1, 3, 3)],
                6,
            )?;

            // Dynamic wingtip vortex ribbon VAO/VBO
            let vortex_vao = gl.create_vertex_array().map_err(|e| e.to_string())?;
            let vortex_vbo = gl.create_buffer().map_err(|e| e.to_string())?;
            gl.bind_vertex_array(Some(vortex_vao));
            gl.bind_buffer(glow::ARRAY_BUFFER, Some(vortex_vbo));
            gl.buffer_data_size(glow::ARRAY_BUFFER, 96 * 24 * 6 * 4, glow::DYNAMIC_DRAW);
            gl.enable_vertex_attrib_array(0);
            gl.vertex_attrib_pointer_f32(0, 3, glow::FLOAT, false, 24, 0);
            gl.enable_vertex_attrib_array(1);
            gl.vertex_attrib_pointer_f32(1, 3, glow::FLOAT, false, 24, 12);
            gl.bind_vertex_array(None);

            let sim = FlightSim::new();
            let mut engine = Self {
                gl,
                sim,
                screen_w: width.max(64),
                screen_h: height.max(64),
                render_w: width.max(64),
                render_h: height.max(64),
                render_scale: Self::tier_default_scale(initial_tier),
                quality: initial_tier,
                auto_quality: true,
                time_preset: 0,
                weather_preset: 0,
                cam_mode: 0,
                paused: false,
                time_sec: 0.0,
                fps_smooth: 60.0,
                fps_acc: 0.0,
                fps_frames: 0,
                low_fps_timer: 0.0,
                cam_pos: Vec3::new(8220.0, 154.0, -2450.0),
                cam_look: Vec3::new(8300.0, 148.0, -2450.0),
                cam_up: Vec3::Y,
                cam_initialized: false,
                prog_sky,
                prog_clipmap,
                prog_forest,
                prog_city,
                prog_ocean,
                prog_aircraft,
                prog_jet_vfx,
                prog_vortex,
                prog_post,
                empty_vao,
                clipmap_gpu,
                ocean_gpu,
                forest_gpu,
                forest_max_instances,
                city_gpu,
                jet_gpu,
                stol_gpu,
                jet_vfx_gpu,
                vortex_vao,
                vortex_vbo,
                vortex_scratch: Vec::with_capacity(4096),
                tex_world,
                tex_noise,
                tex_terrain_arr,
                terrain_tex_size,
                tex_water_norm,
                fbo_scene: None,
                tex_scene_color: None,
                rbo_scene_depth: None,
                gpu_renderer_str,
            };
            engine.resize(width, height);
            Ok(engine)
        }
    }

    fn tier_default_scale(tier: QualityTier) -> f32 {
        match tier {
            QualityTier::Low => 0.72,
            QualityTier::Medium => 0.85,
            QualityTier::High => 0.96,
            QualityTier::Ultra => 1.0,
        }
    }

    pub fn set_quality(&mut self, tier_code: i32) {
        if tier_code < 0 {
            self.auto_quality = true;
            self.quality = QualityTier::High;
        } else {
            self.auto_quality = false;
            self.quality = match tier_code {
                0 => QualityTier::Low,
                1 => QualityTier::Medium,
                2 => QualityTier::High,
                _ => QualityTier::Ultra,
            };
        }
        self.render_scale = Self::tier_default_scale(self.quality);
        self.rebuild_scene_fbo();
    }

    pub fn resize(&mut self, width: i32, height: i32) {
        self.screen_w = width.max(64);
        self.screen_h = height.max(64);
        self.rebuild_scene_fbo();
    }

    fn rebuild_scene_fbo(&mut self) {
        // Pixel budget cap ensures even 1440p QHD+ phones stay silky-fast while remaining razor sharp!
        let max_mp = match self.quality {
            QualityTier::Low => 1.05e6,
            QualityTier::Medium => 1.55e6,
            QualityTier::High => 2.25e6,
            QualityTier::Ultra => 3.60e6,
        };
        let raw_pixels = (self.screen_w as f32) * (self.screen_h as f32);
        let budget_scale = (max_mp / raw_pixels.max(1.0)).sqrt().min(1.0);
        let eff_scale = (self.render_scale * budget_scale).clamp(0.55, 1.0);

        let rw = ((self.screen_w as f32 * eff_scale).round() as i32).max(64);
        let rh = ((self.screen_h as f32 * eff_scale).round() as i32).max(64);
        if self.fbo_scene.is_some() && rw == self.render_w && rh == self.render_h {
            return;
        }
        self.render_w = rw;
        self.render_h = rh;

        unsafe {
            if let Some(fbo) = self.fbo_scene.take() {
                self.gl.delete_framebuffer(fbo);
            }
            if let Some(tex) = self.tex_scene_color.take() {
                self.gl.delete_texture(tex);
            }
            if let Some(rbo) = self.rbo_scene_depth.take() {
                self.gl.delete_renderbuffer(rbo);
            }

            // Try HDR RGBA16F first (core in OpenGL ES 3.2, extension on WebGL2); clean fallback to RGBA8!
            for &(internal_fmt, pixel_type) in &[
                (glow::RGBA16F as i32, glow::HALF_FLOAT),
                (glow::RGBA8 as i32, glow::UNSIGNED_BYTE),
            ] {
                let Ok(fbo) = self.gl.create_framebuffer() else { break };
                let Ok(tex) = self.gl.create_texture() else {
                    self.gl.delete_framebuffer(fbo);
                    break;
                };
                let Ok(rbo) = self.gl.create_renderbuffer() else {
                    self.gl.delete_texture(tex);
                    self.gl.delete_framebuffer(fbo);
                    break;
                };

                self.gl.bind_texture(glow::TEXTURE_2D, Some(tex));
                self.gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_MIN_FILTER, glow::LINEAR as i32);
                self.gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_MAG_FILTER, glow::LINEAR as i32);
                self.gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_WRAP_S, glow::CLAMP_TO_EDGE as i32);
                self.gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_WRAP_T, glow::CLAMP_TO_EDGE as i32);
                self.gl.tex_image_2d(
                    glow::TEXTURE_2D,
                    0,
                    internal_fmt,
                    rw,
                    rh,
                    0,
                    glow::RGBA,
                    pixel_type,
                    glow::PixelUnpackData::Slice(None),
                );

                self.gl.bind_renderbuffer(glow::RENDERBUFFER, Some(rbo));
                self.gl.renderbuffer_storage(glow::RENDERBUFFER, glow::DEPTH_COMPONENT24, rw, rh);

                self.gl.bind_framebuffer(glow::FRAMEBUFFER, Some(fbo));
                self.gl.framebuffer_texture_2d(
                    glow::FRAMEBUFFER,
                    glow::COLOR_ATTACHMENT0,
                    glow::TEXTURE_2D,
                    Some(tex),
                    0,
                );
                self.gl.framebuffer_renderbuffer(
                    glow::FRAMEBUFFER,
                    glow::DEPTH_ATTACHMENT,
                    glow::RENDERBUFFER,
                    Some(rbo),
                );

                let status = self.gl.check_framebuffer_status(glow::FRAMEBUFFER);
                self.gl.bind_framebuffer(glow::FRAMEBUFFER, None);
                if status == glow::FRAMEBUFFER_COMPLETE {
                    self.fbo_scene = Some(fbo);
                    self.tex_scene_color = Some(tex);
                    self.rbo_scene_depth = Some(rbo);
                    break;
                } else {
                    self.gl.delete_renderbuffer(rbo);
                    self.gl.delete_texture(tex);
                    self.gl.delete_framebuffer(fbo);
                }
            }
        }
    }

    // Stream real 2K CC0 PBR diffuse layer (0..=6) into GL_TEXTURE_2D_ARRAY
    pub fn upload_terrain_layer(&mut self, layer: i32, size: i32, rgba: &[u8]) {
        if !(0..7).contains(&layer) || rgba.len() < (size * size * 4) as usize {
            return;
        }
        unsafe {
            // Reallocate array if incoming real texture resolution differs from bootstrap 512 (pre-seeded so zero uninitialized black slices!)
            if size != self.terrain_tex_size {
                let noise_bytes = make_procedural_noise_rgba8(256);
                if let Ok(new_tex) = create_default_terrain_array(&self.gl, size, &noise_bytes) {
                    self.gl.delete_texture(self.tex_terrain_arr);
                    self.tex_terrain_arr = new_tex;
                    self.terrain_tex_size = size;
                }
            }
            self.gl.bind_texture(glow::TEXTURE_2D_ARRAY, Some(self.tex_terrain_arr));
            self.gl.tex_sub_image_3d(
                glow::TEXTURE_2D_ARRAY,
                0,
                0,
                0,
                layer,
                self.terrain_tex_size,
                self.terrain_tex_size,
                1,
                glow::RGBA,
                glow::UNSIGNED_BYTE,
                glow::PixelUnpackData::Slice(Some(rgba)),
            );
            self.gl.generate_mipmap(glow::TEXTURE_2D_ARRAY);
        }
    }

    pub fn upload_water_normal(&mut self, size: i32, rgba: &[u8]) {
        if rgba.len() < (size * size * 4) as usize {
            return;
        }
        unsafe {
            self.gl.bind_texture(glow::TEXTURE_2D, Some(self.tex_water_norm));
            self.gl.tex_image_2d(
                glow::TEXTURE_2D,
                0,
                glow::RGBA8 as i32,
                size,
                size,
                0,
                glow::RGBA,
                glow::UNSIGNED_BYTE,
                glow::PixelUnpackData::Slice(Some(rgba)),
            );
            self.gl.generate_mipmap(glow::TEXTURE_2D);
        }
    }

    pub fn spawn_at(&mut self, idx: usize) {
        self.sim.spawn_at(idx);
        self.cam_initialized = false;
    }

    pub fn step_and_render(&mut self, dt_raw: f32, input: FlightInput) {
        let dt = dt_raw.clamp(0.0005, 0.1);
        self.update_fps_governor(dt);

        if !self.paused {
            self.time_sec += dt;
            self.sim.step(dt, input, self.time_sec);
        } else {
            // Gentle idle preview drift on pause/menu
            self.time_sec += dt * 0.25;
        }

        self.update_camera(dt);
        self.render_frame();
    }

    fn update_fps_governor(&mut self, dt: f32) {
        self.fps_acc += dt;
        self.fps_frames += 1;
        if self.fps_acc < 0.5 {
            return;
        }
        let fps = self.fps_frames as f32 / self.fps_acc;
        self.fps_smooth = self.fps_smooth * 0.35 + fps * 0.65;
        self.fps_acc = 0.0;
        self.fps_frames = 0;

        if !self.auto_quality || self.paused {
            return;
        }
        if self.fps_smooth < 47.0 {
            self.low_fps_timer += 0.5;
            if self.low_fps_timer >= 1.5 {
                self.low_fps_timer = 0.0;
                if self.render_scale > 0.68 {
                    self.render_scale = (self.render_scale - 0.07).max(0.66);
                    self.rebuild_scene_fbo();
                } else {
                    self.quality = match self.quality {
                        QualityTier::Ultra => QualityTier::High,
                        QualityTier::High => QualityTier::Medium,
                        _ => QualityTier::Low,
                    };
                    self.rebuild_scene_fbo();
                }
            }
        } else if self.fps_smooth > 57.5 && self.render_scale < 0.96 {
            self.low_fps_timer = 0.0;
            self.render_scale = (self.render_scale + 0.04).min(0.96);
            self.rebuild_scene_fbo();
        }
    }

    fn update_camera(&mut self, dt: f32) {
        let p = self.sim.pos;
        let q = self.sim.quat;
        let fwd = q * Vec3::NEG_Z;
        let up = q * Vec3::Y;

        match self.cam_mode % 3 {
            1 => {
                // Cockpit HUD view
                self.cam_pos = p + up * 0.88 + fwd * 1.95;
                self.cam_look = self.cam_pos + fwd * 120.0;
                self.cam_up = up;
                self.cam_initialized = true;
            }
            2 => {
                // Dramatic Wide Cinema Chase (great for Mach-1 Vapor Cone & Canyon vista!)
                let desired = p - fwd * 26.5 + up * 6.4 + Vec3::Y * 1.8;
                let terr = height_at(desired.x, desired.z).max(0.2) + 2.2;
                let safe_desired = Vec3::new(desired.x, desired.y.max(terr), desired.z);
                if !self.cam_initialized {
                    self.cam_pos = safe_desired;
                    self.cam_up = Vec3::Y;
                    self.cam_initialized = true;
                } else {
                    let k = 1.0 - (-dt * 11.0).exp();
                    self.cam_pos = self.cam_pos.lerp(safe_desired, k);
                    self.cam_up = self.cam_up.lerp(up.lerp(Vec3::Y, 0.55).normalize_or_zero(), k).normalize_or_zero();
                }
                self.cam_look = p + fwd * 18.0 + up * 1.0;
            }
            _ => {
                // Dynamic Fighter Chase Camera: rolls partially with aircraft during 90° canyon knife-edge rolls!
                let is_jet = self.sim.kind == AircraftKind::BengalJet;
                let dist = if is_jet {
                    15.8 + (self.sim.mach * 2.6).min(3.8)
                } else {
                    13.8
                };
                let elev = if is_jet { 3.55 } else { 3.25 };
                let desired = p - fwd * dist + up * (elev * 0.65) + Vec3::Y * (elev * 0.45);
                let terr = height_at(desired.x, desired.z).max(0.1) + 1.8;
                let safe_desired = Vec3::new(desired.x, desired.y.max(terr), desired.z);
                let desired_up = up.lerp(Vec3::Y, 0.42).try_normalize().unwrap_or(Vec3::Y);
                if !self.cam_initialized {
                    self.cam_pos = safe_desired;
                    self.cam_up = desired_up;
                    self.cam_initialized = true;
                } else {
                    let k = 1.0 - (-dt * 15.5).exp();
                    self.cam_pos = self.cam_pos.lerp(safe_desired, k);
                    self.cam_up = self.cam_up.lerp(desired_up, (dt * 9.0).min(1.0)).normalize_or_zero();
                }
                self.cam_look = p + fwd * 14.0 + up * 0.85;
            }
        }
    }

    fn atmosphere_params(&self) -> (Vec3, Vec3, Vec3, Vec3, f32, f32, f32) {
        // Returns (sun_dir, sun_col_linear, sky_horizon_linear, sky_zenith_linear, haze_density, night, cloud_cover)
        let (sun_dir, sun_col, horizon, zenith, night) = match self.time_preset % 4 {
            0 => (
                // Golden Hour (aligned east-southeast so sunbeams pour straight through Chittagong Canyon Gorge!)
                Vec3::new(0.84, 0.19, -0.50).normalize(),
                Vec3::new(2.35, 1.38, 0.62),
                Vec3::new(0.46, 0.34, 0.30),
                Vec3::new(0.028, 0.115, 0.44),
                0.0,
            ),
            1 => (
                // Crisp High Noon
                Vec3::new(0.38, 0.82, -0.42).normalize(),
                Vec3::new(2.20, 2.08, 1.88),
                Vec3::new(0.26, 0.46, 0.72),
                Vec3::new(0.024, 0.125, 0.54),
                0.0,
            ),
            2 => (
                // Dramatic Sunset / Dusk (makes violet-white Shock Diamonds & Vapor Cone glow!)
                Vec3::new(0.88, 0.085, 0.46).normalize(),
                Vec3::new(2.45, 0.96, 0.36),
                Vec3::new(0.44, 0.19, 0.22),
                Vec3::new(0.016, 0.052, 0.24),
                0.22,
            ),
            _ => (
                // Jochna Starlit Full-Moon Night
                Vec3::new(-0.55, 0.52, 0.65).normalize(),
                Vec3::new(0.38, 0.52, 0.78),
                Vec3::new(0.018, 0.036, 0.082),
                Vec3::new(0.003, 0.008, 0.028),
                1.0,
            ),
        };

        let (haze_mult, cloud_cover) = match self.weather_preset % 3 {
            0 => (1.0, 0.36),
            1 => (1.25, 0.58),
            _ => (2.10, 0.80),
        };

        let base_haze = 0.000036 * haze_mult;
        (sun_dir, sun_col, horizon, zenith, base_haze, night, cloud_cover)
    }

    fn render_frame(&mut self) {
        let aspect = self.render_w as f32 / self.render_h.max(1) as f32;
        let fov = if self.cam_mode % 3 == 1 {
            66.0f32.to_radians()
        } else {
            (58.0 + (self.sim.mach * 9.5).min(14.0)).to_radians()
        };
        let proj = Mat4::perspective_rh_gl(fov, aspect, 0.8, 56000.0);
        let view = Mat4::look_at_rh(self.cam_pos, self.cam_look, self.cam_up);
        let view_proj = proj * view;
        let inv_view_proj = view_proj.inverse();

        let (sun_dir, sun_col, sky_horizon, sky_zenith, haze_density, night, cloud_cover) =
            self.atmosphere_params();

        // Project sun into screen UV for Crepuscular God Rays
        let sun_world = self.cam_pos + sun_dir * 10000.0;
        let sun_clip = view_proj * Vec4::new(sun_world.x, sun_world.y, sun_world.z, 1.0);
        let cam_fwd = (self.cam_look - self.cam_pos).normalize_or_zero();
        let sun_facing = cam_fwd.dot(sun_dir).clamp(0.0, 1.0);
        let (sun_uv, godray_str) = if sun_clip.w > 0.001 {
            let ndc = sun_clip.truncate() / sun_clip.w;
            (
                Vec2::new(ndc.x * 0.5 + 0.5, ndc.y * 0.5 + 0.5),
                sun_facing.powf(1.3) * (1.0 - night * 0.75) * if self.quality == QualityTier::Low { 0.45 } else { 1.0 },
            )
        } else {
            (Vec2::splat(0.5), 0.0)
        };

        let use_fbo = self.fbo_scene.is_some() && self.tex_scene_color.is_some();

        unsafe {
            let gl = &self.gl;
            if use_fbo {
                gl.bind_framebuffer(glow::FRAMEBUFFER, self.fbo_scene);
                gl.viewport(0, 0, self.render_w, self.render_h);
            } else {
                gl.bind_framebuffer(glow::FRAMEBUFFER, None);
                gl.viewport(0, 0, self.screen_w, self.screen_h);
            }

            gl.depth_mask(true);
            gl.disable(glow::BLEND);
            gl.clear_color(0.04, 0.09, 0.18, 1.0);
            gl.clear(glow::COLOR_BUFFER_BIT | glow::DEPTH_BUFFER_BIT);

            // Bind shared global textures to fixed texture units 0 & 1
            gl.active_texture(glow::TEXTURE0);
            gl.bind_texture(glow::TEXTURE_2D, Some(self.tex_world));
            gl.active_texture(glow::TEXTURE1);
            gl.bind_texture(glow::TEXTURE_2D, Some(self.tex_noise));

            // 1. Sky Dome + Volumetric Cumulus Clouds
            gl.disable(glow::DEPTH_TEST);
            gl.depth_mask(false);
            gl.use_program(Some(self.prog_sky));
            set_mat4(gl, self.prog_sky, "u_inv_view_proj", &inv_view_proj);
            set_i32(gl, self.prog_sky, "u_noise_tex", 1);
            set_vec3(gl, self.prog_sky, "u_cam_pos", self.cam_pos);
            set_vec3(gl, self.prog_sky, "u_sun_dir", sun_dir);
            set_vec3(gl, self.prog_sky, "u_sun_col", sun_col);
            set_vec3(gl, self.prog_sky, "u_sky_horizon", sky_horizon);
            set_vec3(gl, self.prog_sky, "u_sky_zenith", sky_zenith);
            set_f32(gl, self.prog_sky, "u_night", night);
            set_f32(gl, self.prog_sky, "u_cloud_cover", cloud_cover);
            set_f32(gl, self.prog_sky, "u_time", self.time_sec);
            gl.bind_vertex_array(Some(self.empty_vao));
            gl.draw_arrays(glow::TRIANGLES, 0, 3);

            // Enable depth & backface culling for 3D world passes
            gl.enable(glow::DEPTH_TEST);
            gl.depth_func(glow::LEQUAL);
            gl.depth_mask(true);
            gl.enable(glow::CULL_FACE);
            gl.cull_face(glow::BACK);

            // 2. GPU Geometry Clipmaps + 7-Layer 2K PBR Splatting (1 single draw call!)
            gl.use_program(Some(self.prog_clipmap));
            self.set_world_common_uniforms(self.prog_clipmap, sun_dir, sun_col, sky_horizon, sky_zenith, haze_density, night);
            set_mat4(gl, self.prog_clipmap, "u_view_proj", &view_proj);
            let base_step = match self.quality {
                QualityTier::Low => 8.0,
                QualityTier::Medium => 6.0,
                QualityTier::High | QualityTier::Ultra => 4.5,
            };
            set_f32(gl, self.prog_clipmap, "u_base_step", base_step);
            gl.active_texture(glow::TEXTURE2);
            gl.bind_texture(glow::TEXTURE_2D_ARRAY, Some(self.tex_terrain_arr));
            set_i32(gl, self.prog_clipmap, "u_terrain_tex", 2);
            gl.bind_vertex_array(Some(self.clipmap_gpu.vao));
            gl.draw_elements(glow::TRIANGLES, self.clipmap_gpu.index_count, glow::UNSIGNED_INT, 0);

            // 3. Zero-CPU GPU-Instanced Sundarbans & Hill Forest (1 single instanced draw call!)
            gl.use_program(Some(self.prog_forest));
            self.set_world_common_uniforms(self.prog_forest, sun_dir, sun_col, sky_horizon, sky_zenith, haze_density, night);
            set_mat4(gl, self.prog_forest, "u_view_proj", &view_proj);
            let tree_budget = match self.quality {
                QualityTier::Low => (self.forest_max_instances * 42) / 100,
                QualityTier::Medium => (self.forest_max_instances * 72) / 100,
                QualityTier::High => (self.forest_max_instances * 90) / 100,
                QualityTier::Ultra => self.forest_max_instances,
            };
            gl.bind_vertex_array(Some(self.forest_gpu.vao));
            gl.draw_elements_instanced(
                glow::TRIANGLES,
                self.forest_gpu.index_count,
                glow::UNSIGNED_INT,
                0,
                tree_budget.max(1024),
            );

            // 4. WFC Metropolis + 3D Interior Mapping + Runway 36 + Meghna Bridge (1 instanced draw call!)
            gl.use_program(Some(self.prog_city));
            self.set_world_common_uniforms(self.prog_city, sun_dir, sun_col, sky_horizon, sky_zenith, haze_density, night);
            set_mat4(gl, self.prog_city, "u_view_proj", &view_proj);
            gl.bind_vertex_array(Some(self.city_gpu.vao));
            gl.draw_elements_instanced(
                glow::TRIANGLES,
                self.city_gpu.index_count,
                glow::UNSIGNED_INT,
                0,
                self.city_gpu.instance_count,
            );

            // 5. Hero Aircraft + 5 AI Rival / Wingman Jets with IBL!
            gl.disable(glow::CULL_FACE);
            gl.use_program(Some(self.prog_aircraft));
            self.set_world_common_uniforms(self.prog_aircraft, sun_dir, sun_col, sky_horizon, sky_zenith, haze_density, night);
            set_mat4(gl, self.prog_aircraft, "u_view_proj", &view_proj);

            if self.cam_mode % 3 != 1 {
                let hero_model = Mat4::from_rotation_translation(self.sim.quat, self.sim.pos);
                set_mat4(gl, self.prog_aircraft, "u_model", &hero_model);
                let hero_mesh = match self.sim.kind {
                    AircraftKind::BengalJet => &self.jet_gpu,
                    AircraftKind::BushStol => &self.stol_gpu,
                };
                gl.bind_vertex_array(Some(hero_mesh.vao));
                gl.draw_elements(glow::TRIANGLES, hero_mesh.index_count, glow::UNSIGNED_INT, 0);
            }

            // 5 AI Fighter Jets
            gl.bind_vertex_array(Some(self.jet_gpu.vao));
            for ai in &self.sim.ai_jets {
                let m = Mat4::from_rotation_translation(ai.quat, ai.pos);
                set_mat4(gl, self.prog_aircraft, "u_model", &m);
                gl.draw_elements(glow::TRIANGLES, self.jet_gpu.index_count, glow::UNSIGNED_INT, 0);
            }

            // 6. Gerstner Wave Ocean, Rivers, Kaptai Lake & Breaking Surf
            gl.enable(glow::CULL_FACE);
            gl.enable(glow::BLEND);
            gl.blend_func_separate(
                glow::SRC_ALPHA,
                glow::ONE_MINUS_SRC_ALPHA,
                glow::ZERO,
                glow::ONE,
            );
            gl.use_program(Some(self.prog_ocean));
            self.set_world_common_uniforms(self.prog_ocean, sun_dir, sun_col, sky_horizon, sky_zenith, haze_density, night);
            set_mat4(gl, self.prog_ocean, "u_view_proj", &view_proj);
            let snap_ocean = 46.0f32;
            let ox = (self.cam_pos.x / snap_ocean).round() * snap_ocean;
            let oz = (self.cam_pos.z / snap_ocean).round() * snap_ocean;
            set_vec2(gl, self.prog_ocean, "u_ocean_origin", Vec2::new(ox, oz));
            let ground_under_plane = height_at(self.sim.pos.x, self.sim.pos.z);
            let agl_water = if ground_under_plane < 0.0 {
                self.sim.pos.y
            } else {
                999.0
            };
            set_vec3(
                gl,
                self.prog_ocean,
                "u_plane_pos",
                Vec3::new(self.sim.pos.x, agl_water, self.sim.pos.z),
            );
            gl.active_texture(glow::TEXTURE3);
            gl.bind_texture(glow::TEXTURE_2D, Some(self.tex_water_norm));
            set_i32(gl, self.prog_ocean, "u_water_norm", 3);
            gl.bind_vertex_array(Some(self.ocean_gpu.vao));
            gl.draw_elements(glow::TRIANGLES, self.ocean_gpu.index_count, glow::UNSIGNED_INT, 0);

            // 7. Transparent Volumetric VFX: Wingtip Vortices + Shock Diamonds + Mach-1 Vapor Cone!
            gl.disable(glow::CULL_FACE);
            gl.depth_mask(false);

            // 7a. Wingtip Vortices
            let vortex_count = build_vortex_ribbon_vertices(&self.sim.vortex_ring, &mut self.vortex_scratch);
            if vortex_count > 0 {
                gl.blend_func_separate(
                    glow::SRC_ALPHA,
                    glow::ONE_MINUS_SRC_ALPHA,
                    glow::ZERO,
                    glow::ONE,
                );
                gl.use_program(Some(self.prog_vortex));
                set_mat4(gl, self.prog_vortex, "u_view_proj", &view_proj);
                gl.bind_vertex_array(Some(self.vortex_vao));
                gl.bind_buffer(glow::ARRAY_BUFFER, Some(self.vortex_vbo));
                let byte_slice = bytemuck_f32_slice(&self.vortex_scratch);
                gl.buffer_sub_data_u8_slice(glow::ARRAY_BUFFER, 0, byte_slice);
                gl.draw_arrays(glow::TRIANGLES, 0, vortex_count);
            }

            // 7b. Supersonic Purple-White Shock Diamonds & Mach-1 Transonic Vapor Cone
            gl.use_program(Some(self.prog_jet_vfx));
            set_mat4(gl, self.prog_jet_vfx, "u_view_proj", &view_proj);
            set_i32(gl, self.prog_jet_vfx, "u_noise_tex", 1);
            set_vec3(gl, self.prog_jet_vfx, "u_sun_col", sun_col);
            set_f32(gl, self.prog_jet_vfx, "u_time", self.time_sec);
            gl.bind_vertex_array(Some(self.jet_vfx_gpu.vao));

            // Additive glow blend for Shock Diamonds + soft alpha for Vapor Cone
            gl.blend_func_separate(glow::SRC_ALPHA, glow::ONE, glow::ZERO, glow::ONE);

            if self.sim.kind == AircraftKind::BengalJet && self.cam_mode % 3 != 1 {
                let hero_model = Mat4::from_rotation_translation(self.sim.quat, self.sim.pos);
                let burner = if self.sim.boost_active {
                    1.25
                } else {
                    (self.sim.gas - 0.25).max(0.0) * 1.05
                };
                // Transonic Prandtl-Glauert Vapor Cone peaks sharply near Mach 0.94..1.08!
                let transonic = (-((self.sim.mach - 0.99) / 0.13).powi(2)).exp()
                    * smoothstep_f(0.76, 0.90, self.sim.mach);
                set_mat4(gl, self.prog_jet_vfx, "u_model", &hero_model);
                set_f32(gl, self.prog_jet_vfx, "u_burner", burner);
                set_f32(gl, self.prog_jet_vfx, "u_vapor_cone", transonic);
                gl.draw_elements(glow::TRIANGLES, self.jet_vfx_gpu.index_count, glow::UNSIGNED_INT, 0);
            }

            for ai in &self.sim.ai_jets {
                let m = Mat4::from_rotation_translation(ai.quat, ai.pos);
                set_mat4(gl, self.prog_jet_vfx, "u_model", &m);
                set_f32(gl, self.prog_jet_vfx, "u_burner", ai.burner);
                set_f32(gl, self.prog_jet_vfx, "u_vapor_cone", 0.0);
                gl.draw_elements(glow::TRIANGLES, self.jet_vfx_gpu.index_count, glow::UNSIGNED_INT, 0);
            }

            // 8. Composite Post-Process: Crepuscular God Rays + HDR Bloom + Speed Blur + ACES Filmic!
            if use_fbo {
                gl.bind_framebuffer(glow::FRAMEBUFFER, None);
                gl.viewport(0, 0, self.screen_w, self.screen_h);
                gl.disable(glow::DEPTH_TEST);
                gl.disable(glow::BLEND);
                gl.depth_mask(true);

                gl.use_program(Some(self.prog_post));
                gl.active_texture(glow::TEXTURE0);
                gl.bind_texture(glow::TEXTURE_2D, self.tex_scene_color);
                set_i32(gl, self.prog_post, "u_scene_tex", 0);
                set_vec2(
                    gl,
                    self.prog_post,
                    "u_inv_res",
                    Vec2::new(1.0 / self.render_w as f32, 1.0 / self.render_h as f32),
                );
                set_vec2(gl, self.prog_post, "u_sun_uv", sun_uv);
                set_f32(gl, self.prog_post, "u_godray_str", godray_str);
                set_vec3(gl, self.prog_post, "u_sun_col", sun_col);
                let speed_blur = if self.paused || self.sim.on_ground {
                    0.0
                } else {
                    ((self.sim.mach - 0.55).clamp(0.0, 1.0) * 0.022)
                        + if self.sim.boost_active { 0.010 } else { 0.0 }
                };
                set_f32(gl, self.prog_post, "u_speed_blur", speed_blur);
                gl.bind_vertex_array(Some(self.empty_vao));
                gl.draw_arrays(glow::TRIANGLES, 0, 3);
            }

            gl.bind_vertex_array(None);
        }
    }

    unsafe fn set_world_common_uniforms(
        &self,
        prog: glow::Program,
        sun_dir: Vec3,
        sun_col: Vec3,
        sky_horizon: Vec3,
        sky_zenith: Vec3,
        haze_density: f32,
        night: f32,
    ) {
        let gl = &self.gl;
        set_i32(gl, prog, "u_world_tex", 0);
        set_i32(gl, prog, "u_noise_tex", 1);
        set_vec3(gl, prog, "u_cam_pos", self.cam_pos);
        set_vec3(gl, prog, "u_sun_dir", sun_dir);
        set_vec3(gl, prog, "u_sun_col", sun_col);
        set_vec3(gl, prog, "u_sky_horizon", sky_horizon);
        set_vec3(gl, prog, "u_sky_zenith", sky_zenith);
        set_f32(gl, prog, "u_haze_density", haze_density);
        set_f32(gl, prog, "u_night", night);
        set_f32(gl, prog, "u_time", self.time_sec);
    }

    // Fast 16-float zero-allocation telemetry packet for Native Android JNI & Web WASM HUDs!
    pub fn write_telemetry(&self, out: &mut [f32; 16]) {
        let fwd = self.sim.quat * Vec3::NEG_Z;
        let right = self.sim.quat * Vec3::X;
        let up = self.sim.quat * Vec3::Y;
        let bank_rad = (-right.y).atan2(up.y);
        let pitch_rad = fwd.y.clamp(-1.0, 1.0).asin();
        let heading_deg = fwd.x.atan2(-fwd.z).to_degrees().rem_euclid(360.0);

        out[0] = self.sim.tas * 3.6;        // km/h
        out[1] = self.sim.tas * 1.94384;    // knots
        out[2] = self.sim.pos.y.max(0.0);   // altitude m
        out[3] = self.sim.mach;             // Mach
        out[4] = if self.sim.boost_active { 110.0 } else { self.sim.gas * 100.0 };
        out[5] = self.sim.g_load;
        out[6] = bank_rad.to_degrees();
        out[7] = pitch_rad.to_degrees();
        out[8] = heading_deg;
        out[9] = self.fps_smooth;
        out[10] = self.sim.race_rank as f32;
        out[11] = if self.sim.race_mode { 1.0 } else { 0.0 };
        out[12] = self.sim.kind as u8 as f32;
        out[13] = self.sim.pos.x;
        out[14] = self.sim.pos.z;
        out[15] = if self.sim.on_water {
            2.0
        } else if self.sim.on_ground {
            1.0
        } else if self.sim.stall > 0.45 {
            3.0
        } else {
            0.0
        };
    }

    pub fn current_region_name(&self) -> &'static str {
        region_name(self.sim.pos.x, self.sim.pos.z)
    }

    pub fn current_spawn_name(&self) -> &'static str {
        SPAWN_NAMES[self.sim.spawn_index % SPAWN_NAMES.len()]
    }

    pub fn time_preset_name(&self) -> &'static str {
        match self.time_preset % 4 {
            0 => "Golden Hour",
            1 => "High Noon",
            2 => "Supersonic Dusk",
            _ => "Jochna Night",
        }
    }

    pub fn weather_preset_name(&self) -> &'static str {
        match self.weather_preset % 3 {
            0 => "Clear Mach",
            1 => "Cumulus Deck",
            _ => "Monsoon Haze",
        }
    }

    pub fn quality_label(&self) -> &'static str {
        match (self.auto_quality, self.quality) {
            (true, QualityTier::Low) => "Auto (Low)",
            (true, QualityTier::Medium) => "Auto (Med)",
            (true, QualityTier::High) => "Auto (High)",
            (true, QualityTier::Ultra) => "Auto (Ultra)",
            (false, QualityTier::Low) => "Low",
            (false, QualityTier::Medium) => "Medium",
            (false, QualityTier::High) => "High",
            (false, QualityTier::Ultra) => "Ultra",
        }
    }
}

#[inline]
fn smoothstep_f(e0: f32, e1: f32, x: f32) -> f32 {
    let t = ((x - e0) / (e1 - e0)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

#[inline]
fn bytemuck_f32_slice(v: &[f32]) -> &[u8] {
    unsafe { std::slice::from_raw_parts(v.as_ptr() as *const u8, v.len() * 4) }
}

#[inline]
fn bytemuck_u32_slice(v: &[u32]) -> &[u8] {
    unsafe { std::slice::from_raw_parts(v.as_ptr() as *const u8, v.len() * 4) }
}

unsafe fn compile_program(
    gl: &glow::Context,
    label: &str,
    vs_src: &str,
    fs_src: &str,
) -> Result<glow::Program, String> {
    let prog = gl.create_program().map_err(|e| format!("{label} prog: {e}"))?;
    let vs = gl
        .create_shader(glow::VERTEX_SHADER)
        .map_err(|e| format!("{label} vs: {e}"))?;
    gl.shader_source(vs, vs_src);
    gl.compile_shader(vs);
    if !gl.get_shader_compile_status(vs) {
        let log = gl.get_shader_info_log(vs);
        gl.delete_shader(vs);
        gl.delete_program(prog);
        return Err(format!("{label} VS compile error: {log}"));
    }

    let fs = gl
        .create_shader(glow::FRAGMENT_SHADER)
        .map_err(|e| format!("{label} fs: {e}"))?;
    gl.shader_source(fs, fs_src);
    gl.compile_shader(fs);
    if !gl.get_shader_compile_status(fs) {
        let log = gl.get_shader_info_log(fs);
        gl.delete_shader(vs);
        gl.delete_shader(fs);
        gl.delete_program(prog);
        return Err(format!("{label} FS compile error: {log}"));
    }

    gl.attach_shader(prog, vs);
    gl.attach_shader(prog, fs);
    gl.link_program(prog);
    gl.delete_shader(vs);
    gl.delete_shader(fs);

    if !gl.get_program_link_status(prog) {
        let log = gl.get_program_info_log(prog);
        gl.delete_program(prog);
        return Err(format!("{label} link error: {log}"));
    }
    Ok(prog)
}

unsafe fn upload_indexed_mesh(
    gl: &glow::Context,
    mesh: &MeshData,
    attrs: &[(u32, i32, i32)], // (location, size_floats, offset_floats)
    stride_floats: i32,
) -> Result<GpuMesh, String> {
    let vao = gl.create_vertex_array().map_err(|e| e.to_string())?;
    let vbo = gl.create_buffer().map_err(|e| e.to_string())?;
    let ibo = gl.create_buffer().map_err(|e| e.to_string())?;

    gl.bind_vertex_array(Some(vao));
    gl.bind_buffer(glow::ARRAY_BUFFER, Some(vbo));
    gl.buffer_data_u8_slice(
        glow::ARRAY_BUFFER,
        bytemuck_f32_slice(&mesh.vertices),
        glow::STATIC_DRAW,
    );
    gl.bind_buffer(glow::ELEMENT_ARRAY_BUFFER, Some(ibo));
    gl.buffer_data_u8_slice(
        glow::ELEMENT_ARRAY_BUFFER,
        bytemuck_u32_slice(&mesh.indices),
        glow::STATIC_DRAW,
    );

    let stride_bytes = stride_floats * 4;
    for &(loc, comps, off) in attrs {
        gl.enable_vertex_attrib_array(loc);
        gl.vertex_attrib_pointer_f32(loc, comps, glow::FLOAT, false, stride_bytes, off * 4);
    }
    gl.bind_vertex_array(None);

    Ok(GpuMesh {
        vao,
        _vbo: vbo,
        _ibo: Some(ibo),
        index_count: mesh.indices.len() as i32,
        instance_count: 1,
    })
}

unsafe fn upload_instanced_mesh(
    gl: &glow::Context,
    mesh: &MeshData,
    v_attrs: &[(u32, i32, i32)],
    v_stride_floats: i32,
    inst_data: &[f32],
    i_attrs: &[(u32, i32, i32)],
    i_stride_floats: i32,
) -> Result<GpuMesh, String> {
    let vao = gl.create_vertex_array().map_err(|e| e.to_string())?;
    let vbo = gl.create_buffer().map_err(|e| e.to_string())?;
    let ibo = gl.create_buffer().map_err(|e| e.to_string())?;
    let inst_vbo = gl.create_buffer().map_err(|e| e.to_string())?;

    gl.bind_vertex_array(Some(vao));
    gl.bind_buffer(glow::ARRAY_BUFFER, Some(vbo));
    gl.buffer_data_u8_slice(
        glow::ARRAY_BUFFER,
        bytemuck_f32_slice(&mesh.vertices),
        glow::STATIC_DRAW,
    );
    let v_stride = v_stride_floats * 4;
    for &(loc, comps, off) in v_attrs {
        gl.enable_vertex_attrib_array(loc);
        gl.vertex_attrib_pointer_f32(loc, comps, glow::FLOAT, false, v_stride, off * 4);
    }

    gl.bind_buffer(glow::ARRAY_BUFFER, Some(inst_vbo));
    gl.buffer_data_u8_slice(
        glow::ARRAY_BUFFER,
        bytemuck_f32_slice(inst_data),
        glow::STATIC_DRAW,
    );
    let i_stride = i_stride_floats * 4;
    for &(loc, comps, off) in i_attrs {
        gl.enable_vertex_attrib_array(loc);
        gl.vertex_attrib_pointer_f32(loc, comps, glow::FLOAT, false, i_stride, off * 4);
        gl.vertex_attrib_divisor(loc, 1);
    }

    gl.bind_buffer(glow::ELEMENT_ARRAY_BUFFER, Some(ibo));
    gl.buffer_data_u8_slice(
        glow::ELEMENT_ARRAY_BUFFER,
        bytemuck_u32_slice(&mesh.indices),
        glow::STATIC_DRAW,
    );
    gl.bind_vertex_array(None);
    // Keep inst_vbo alive inside VAO binding (not deleted)
    let _ = inst_vbo;

    Ok(GpuMesh {
        vao,
        _vbo: vbo,
        _ibo: Some(ibo),
        index_count: mesh.indices.len() as i32,
        instance_count: (inst_data.len() / i_stride_floats as usize) as i32,
    })
}

unsafe fn create_default_terrain_array(
    gl: &glow::Context,
    size: i32,
    noise_256: &[u8],
) -> Result<glow::Texture, String> {
    let tex = gl.create_texture().map_err(|e| e.to_string())?;
    gl.bind_texture(glow::TEXTURE_2D_ARRAY, Some(tex));
    let levels = ((size as f32).log2().floor() as i32 + 1).max(1);
    gl.tex_storage_3d(glow::TEXTURE_2D_ARRAY, levels, glow::SRGB8_ALPHA8, size, size, 7);
    gl.tex_parameter_i32(
        glow::TEXTURE_2D_ARRAY,
        glow::TEXTURE_MIN_FILTER,
        glow::LINEAR_MIPMAP_LINEAR as i32,
    );
    gl.tex_parameter_i32(glow::TEXTURE_2D_ARRAY, glow::TEXTURE_MAG_FILTER, glow::LINEAR as i32);
    gl.tex_parameter_i32(glow::TEXTURE_2D_ARRAY, glow::TEXTURE_WRAP_S, glow::REPEAT as i32);
    gl.tex_parameter_i32(glow::TEXTURE_2D_ARRAY, glow::TEXTURE_WRAP_T, glow::REPEAT as i32);

    // Rich sRGB fallback palettes for 0:sand, 1:grass, 2:mud, 3:rock, 4:forest, 5:snow, 6:dirt
    let palettes: [(u8, u8, u8); 7] = [
        (214, 196, 158),
        (112, 148, 74),
        (124, 108, 90),
        (136, 132, 126),
        (74, 114, 58),
        (236, 240, 246),
        (152, 126, 98),
    ];
    let mut layer_buf = vec![0u8; (size * size * 4) as usize];
    for (layer, &(br, bg, bb)) in palettes.iter().enumerate() {
        for j in 0..size {
            let nj = ((j * 3) as usize) & 255;
            for i in 0..size {
                let ni = ((i * 3) as usize) & 255;
                let n = noise_256[(nj * 256 + ni) * 4 + (layer % 3)] as f32 / 255.0;
                let m = 0.78 + n * 0.44;
                let k = ((j * size + i) * 4) as usize;
                layer_buf[k] = ((br as f32 * m).clamp(0.0, 255.0)) as u8;
                layer_buf[k + 1] = ((bg as f32 * m).clamp(0.0, 255.0)) as u8;
                layer_buf[k + 2] = ((bb as f32 * m).clamp(0.0, 255.0)) as u8;
                layer_buf[k + 3] = 255;
            }
        }
        gl.tex_sub_image_3d(
            glow::TEXTURE_2D_ARRAY,
            0,
            0,
            0,
            layer as i32,
            size,
            size,
            1,
            glow::RGBA,
            glow::UNSIGNED_BYTE,
            glow::PixelUnpackData::Slice(Some(&layer_buf)),
        );
    }
    gl.generate_mipmap(glow::TEXTURE_2D_ARRAY);
    Ok(tex)
}

unsafe fn create_default_water_normal(
    gl: &glow::Context,
    noise_256: &[u8],
) -> Result<glow::Texture, String> {
    let mut norm = vec![0u8; 256 * 256 * 4];
    for j in 0..256usize {
        for i in 0..256usize {
            let h_l = noise_256[(j * 256 + ((i + 255) & 255)) * 4 + 1] as f32;
            let h_r = noise_256[(j * 256 + ((i + 1) & 255)) * 4 + 1] as f32;
            let h_d = noise_256[(((j + 255) & 255) * 256 + i) * 4 + 1] as f32;
            let h_u = noise_256[(((j + 1) & 255) * 256 + i) * 4 + 1] as f32;
            let v = Vec3::new((h_l - h_r) * 0.03, (h_d - h_u) * 0.03, 1.0).normalize();
            let k = (j * 256 + i) * 4;
            norm[k] = ((v.x * 0.5 + 0.5) * 255.0) as u8;
            norm[k + 1] = ((v.y * 0.5 + 0.5) * 255.0) as u8;
            norm[k + 2] = ((v.z * 0.5 + 0.5) * 255.0) as u8;
            norm[k + 3] = 255;
        }
    }
    let tex = gl.create_texture().map_err(|e| e.to_string())?;
    gl.bind_texture(glow::TEXTURE_2D, Some(tex));
    gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_MIN_FILTER, glow::LINEAR_MIPMAP_LINEAR as i32);
    gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_MAG_FILTER, glow::LINEAR as i32);
    gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_WRAP_S, glow::REPEAT as i32);
    gl.tex_parameter_i32(glow::TEXTURE_2D, glow::TEXTURE_WRAP_T, glow::REPEAT as i32);
    gl.tex_image_2d(
        glow::TEXTURE_2D,
        0,
        glow::RGBA8 as i32,
        256,
        256,
        0,
        glow::RGBA,
        glow::UNSIGNED_BYTE,
        glow::PixelUnpackData::Slice(Some(&norm)),
    );
    gl.generate_mipmap(glow::TEXTURE_2D);
    Ok(tex)
}

#[inline]
unsafe fn set_i32(gl: &glow::Context, prog: glow::Program, name: &str, v: i32) {
    if let Some(loc) = gl.get_uniform_location(prog, name) {
        gl.uniform_1_i32(Some(&loc), v);
    }
}

#[inline]
unsafe fn set_f32(gl: &glow::Context, prog: glow::Program, name: &str, v: f32) {
    if let Some(loc) = gl.get_uniform_location(prog, name) {
        gl.uniform_1_f32(Some(&loc), v);
    }
}

#[inline]
unsafe fn set_vec2(gl: &glow::Context, prog: glow::Program, name: &str, v: Vec2) {
    if let Some(loc) = gl.get_uniform_location(prog, name) {
        gl.uniform_2_f32(Some(&loc), v.x, v.y);
    }
}

#[inline]
unsafe fn set_vec3(gl: &glow::Context, prog: glow::Program, name: &str, v: Vec3) {
    if let Some(loc) = gl.get_uniform_location(prog, name) {
        gl.uniform_3_f32(Some(&loc), v.x, v.y, v.z);
    }
}

#[inline]
unsafe fn set_mat4(gl: &glow::Context, prog: glow::Program, name: &str, m: &Mat4) {
    if let Some(loc) = gl.get_uniform_location(prog, name) {
        gl.uniform_matrix_4_f32_slice(Some(&loc), false, &m.to_cols_array());
    }
}
