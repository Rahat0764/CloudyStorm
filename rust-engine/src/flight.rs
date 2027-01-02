use glam::{Quat, Vec3};

use crate::world::{
    canyon_center_z, coast_z, height_at, river_x, wave_height_at, AIRPORT_ELEV, AIRPORT_X,
    AIRPORT_Z, BRIDGE_Z, CITY_X, CITY_Z,
};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum AircraftKind {
    BengalJet = 0,
    BushStol = 1,
}

#[derive(Clone, Copy, Default)]
pub struct FlightInput {
    pub pitch: f32, // +1 = climb (pull up), -1 = dive (push down)
    pub roll: f32,  // +1 = roll right, -1 = roll left
    pub yaw: f32,   // +1 = yaw right, -1 = yaw left
    pub throttle: f32,
    pub boost: bool,
    pub brake: bool,
    pub flaps: bool,
}

#[derive(Clone)]
pub struct VortexSample {
    pub left: Vec3,
    pub right: Vec3,
    pub right_axis: Vec3,
    pub strength: f32,
}

#[derive(Clone)]
pub struct AiJet {
    pub pos: Vec3,
    pub quat: Quat,
    pub speed: f32,
    pub track_t: f32,
    pub lane_offset: Vec3,
    pub burner: f32,
}

pub struct FlightSim {
    pub kind: AircraftKind,
    pub pos: Vec3,
    pub vel: Vec3,
    pub quat: Quat,
    pub ang_vel: Vec3, // local pitch(x), yaw(y), roll(z) rad/s
    pub gas: f32,
    pub boost_active: bool,
    pub flaps: f32,
    pub assist: bool,
    pub on_ground: bool,
    pub on_water: bool,
    pub tas: f32,
    pub mach: f32,
    pub g_load: f32,
    pub aoa_deg: f32,
    pub stall: f32,
    pub prop_phase: f32,
    pub race_mode: bool,
    pub race_rank: u8, // 1..=6
    pub player_progress: f32,
    pub vortex_ring: Vec<VortexSample>,
    pub vortex_accum: f32,
    pub ai_jets: Vec<AiJet>,
    pub spawn_index: usize,
}

pub const SPAWN_NAMES: [&str; 6] = [
    "Supersonic Canyon Gorge",
    "Airport Runway 36",
    "Sundarbans Mangrove Jungle",
    "WFC Metropolis & Tower Gate",
    "Meghna Suspension Bridge",
    "Cox's Bazar & Bay of Bengal",
];

// Closed 24-km supersonic race & sightseeing spline circuit connecting Canyon -> Kaptai -> Bridge -> Sundarbans -> City -> Airport
const CIRCUIT_PTS: [(f32, f32, f32); 10] = [
    (8350.0, 145.0, -2450.0),  // 0: Canyon West Entrance
    (10450.0, 118.0, -2450.0), // 1: Narrow Canyon Slot Gorge!
    (12450.0, 130.0, -3750.0), // 2: Kaptai Emerald Lake Sweep
    (8900.0, 210.0, 1650.0),   // 3: Chittagong Foothills Ridge
    (5200.0, 140.0, 7900.0),   // 4: Cox's Bazar Surf Run
    (180.0, 62.0, 5600.0),     // 5: Meghna Suspension Bridge Underpass Approach
    (-20.0, 42.0, 4250.0),     // 6: North of Meghna Bridge
    (-4800.0, 88.0, 2100.0),   // 7: Sundarbans Tidal Creek Canopy Skim
    (-1550.0, 115.0, -3100.0), // 8: WFC Riverfront Metropolis Boulevard
    (2600.0, 95.0, -2480.0),   // 9: Airport Runway 36 Flyby
];

fn sample_circuit(t: f32) -> (Vec3, Vec3) {
    let n = CIRCUIT_PTS.len();
    let wrapped = t.rem_euclid(n as f32);
    let i1 = wrapped.floor() as usize % n;
    let i0 = (i1 + n - 1) % n;
    let i2 = (i1 + 1) % n;
    let i3 = (i1 + 2) % n;
    let u = wrapped - wrapped.floor();

    let p = |idx: usize| -> Vec3 {
        let (x, y, z) = CIRCUIT_PTS[idx];
        // Follow canyon curve accurately inside the gorge
        let adj_z = if (8600.0..=11900.0).contains(&x) && (z - (-2450.0)).abs() < 400.0 {
            canyon_center_z(x)
        } else {
            z
        };
        let ground = height_at(x, adj_z).max(0.0);
        Vec3::new(x, y.max(ground + 34.0), adj_z)
    };
    let p0 = p(i0);
    let p1 = p(i1);
    let p2 = p(i2);
    let p3 = p(i3);

    // Catmull-Rom spline position & tangent
    let u2 = u * u;
    let u3 = u2 * u;
    let pos = 0.5
        * ((2.0 * p1)
            + (-p0 + p2) * u
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * u2
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * u3);
    let tan = 0.5
        * ((-p0 + p2)
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * (2.0 * u)
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * (3.0 * u2));
    let dir = tan.try_normalize().unwrap_or(Vec3::NEG_Z);
    (pos, dir)
}

impl FlightSim {
    pub fn new() -> Self {
        let mut sim = Self {
            kind: AircraftKind::BengalJet,
            pos: Vec3::new(8200.0, 148.0, -2450.0),
            vel: Vec3::new(220.0, 0.0, 0.0),
            quat: Quat::IDENTITY,
            ang_vel: Vec3::ZERO,
            gas: 0.78,
            boost_active: false,
            flaps: 0.0,
            assist: true,
            on_ground: false,
            on_water: false,
            tas: 220.0,
            mach: 220.0 / 340.3,
            g_load: 1.0,
            aoa_deg: 1.5,
            stall: 0.0,
            prop_phase: 0.0,
            race_mode: true,
            race_rank: 4,
            player_progress: 0.0,
            vortex_ring: Vec::with_capacity(96),
            vortex_accum: 0.0,
            ai_jets: Vec::with_capacity(5),
            spawn_index: 0,
        };
        sim.spawn_at(0);
        sim
    }

    pub fn spawn_at(&mut self, index: usize) {
        let idx = index % SPAWN_NAMES.len();
        self.spawn_index = idx;
        let is_jet = self.kind == AircraftKind::BengalJet;
        let cruise = if is_jet { 245.0 } else { 96.0 };

        // Forward in aircraft local coordinates is -Z!
        let (pos, heading_rad, speed, race) = match idx {
            0 => {
                // Supersonic Canyon Gorge entrance facing East (+X -> yaw = -PI/2) straight into the sunlit canyon slot!
                let x = 8250.0;
                let z = canyon_center_z(x);
                let y = height_at(x, z).max(0.0) + 128.0;
                (Vec3::new(x, y, z), -std::f32::consts::FRAC_PI_2, cruise * 1.12, true)
            }
            1 => {
                // Airport Runway 36 facing North (-Z -> yaw = 0)
                (
                    Vec3::new(AIRPORT_X, AIRPORT_ELEV + 1.45, AIRPORT_Z + 1180.0),
                    0.0,
                    0.0,
                    false,
                )
            }
            2 => {
                // Sundarbans Mangrove Jungle low creek run
                let (x, z) = (-5200.0, 2600.0);
                let y = height_at(x, z).max(0.0) + 74.0;
                (Vec3::new(x, y, z), 0.35, cruise * 0.92, false)
            }
            3 => {
                // WFC Riverfront Metropolis facing North along central grand boulevard
                (
                    Vec3::new(CITY_X - 184.0, 92.0, CITY_Z + 1180.0),
                    0.0,
                    cruise * 0.95,
                    false,
                )
            }
            4 => {
                // Meghna Suspension Bridge high-speed low river approach facing South (+Z -> yaw = PI)
                let z = BRIDGE_Z - 1350.0;
                let x = river_x(z);
                (Vec3::new(x, 38.0, z), std::f32::consts::PI, cruise * 1.05, false)
            }
            _ => {
                // Cox's Bazar Golden Coast surf run
                let x = 4200.0;
                let z = coast_z(x) + 140.0;
                (
                    Vec3::new(x, 66.0, z),
                    -std::f32::consts::FRAC_PI_2 + 0.16,
                    cruise,
                    false,
                )
            }
        };

        self.pos = pos;
        self.quat = Quat::from_rotation_y(heading_rad);
        let fwd = self.quat * Vec3::NEG_Z;
        self.vel = fwd * speed;
        self.ang_vel = Vec3::ZERO;
        self.tas = speed;
        self.mach = speed / 340.3;
        self.gas = if speed < 1.0 { 0.0 } else { 0.78 };
        self.on_ground = speed < 1.0;
        self.on_water = false;
        self.g_load = 1.0;
        self.stall = 0.0;
        self.race_mode = race;
        self.player_progress = 0.0;
        self.vortex_ring.clear();
        self.init_ai_jets(race);
    }

    fn init_ai_jets(&mut self, race: bool) {
        self.ai_jets.clear();
        let offsets = [
            Vec3::new(-14.0, 3.0, -34.0),
            Vec3::new(15.0, 4.5, -42.0),
            Vec3::new(-28.0, 8.0, -78.0),
            Vec3::new(26.0, 6.0, -105.0),
            Vec3::new(0.0, 11.0, -145.0),
        ];
        for (i, off) in offsets.iter().enumerate() {
            let t0 = 0.16 + i as f32 * 0.19;
            let (cpos, cdir) = sample_circuit(t0);
            let q = quat_looking_along(cdir, Vec3::Y);
            let pos = if race {
                cpos + Vec3::new((i as f32 - 2.0) * 8.5, (i % 3) as f32 * 5.0, 0.0)
            } else {
                self.pos + self.quat * (*off)
            };
            self.ai_jets.push(AiJet {
                pos,
                quat: if race { q } else { self.quat },
                speed: 248.0 + (i as f32) * 7.5,
                track_t: t0,
                lane_offset: *off,
                burner: 0.72 + (i % 2) as f32 * 0.25,
            });
        }
    }

    pub fn toggle_aircraft(&mut self) -> AircraftKind {
        self.kind = match self.kind {
            AircraftKind::BengalJet => AircraftKind::BushStol,
            AircraftKind::BushStol => AircraftKind::BengalJet,
        };
        if self.kind == AircraftKind::BengalJet && !self.on_ground && self.vel.length() < 110.0 {
            let fwd = self.quat * Vec3::NEG_Z;
            self.vel = fwd * 145.0;
            self.gas = self.gas.max(0.74);
        }
        self.kind
    }

    pub fn step(&mut self, dt: f32, input: FlightInput, time: f32) {
        let dt = dt.clamp(0.0005, 0.05);
        let substeps = ((dt / 0.01).ceil() as usize).clamp(1, 5);
        let h = dt / substeps as f32;

        for _ in 0..substeps {
            self.substep(h, input, time);
        }

        self.update_ai_jets(dt);
        self.record_vortex(dt);
    }

    fn substep(&mut self, dt: f32, input: FlightInput, time: f32) {
        let is_jet = self.kind == AircraftKind::BengalJet;
        self.boost_active = input.boost;
        let target_flaps = if input.flaps { 1.0 } else { 0.0 };
        self.flaps += (target_flaps - self.flaps) * (1.0 - (-dt * 3.5).exp());

        // Auto-throttle climb assist: pulling up from low gas automatically spools engine smoothly!
        let mut desired_gas = input.throttle.clamp(0.0, 1.0);
        if self.assist && input.pitch > 0.18 {
            desired_gas = desired_gas.max(0.45 + input.pitch * 0.42);
        }
        if input.boost {
            desired_gas = 1.0;
        }
        self.gas += (desired_gas - self.gas) * (1.0 - (-dt * 5.2).exp());

        let fwd = (self.quat * Vec3::NEG_Z).normalize_or_zero();
        let up = (self.quat * Vec3::Y).normalize_or_zero();
        let right = (self.quat * Vec3::X).normalize_or_zero();

        let speed = self.vel.length();
        self.tas = speed;
        self.mach = speed / 340.3;
        self.prop_phase = (self.prop_phase + dt * (18.0 + self.gas * 62.0)) % std::f32::consts::TAU;

        // 12/12 True 6-DOF Quaternion Angular Kinematics (zero gimbal lock — roll 90° through narrow canyon/tower gaps!)
        let ctrl_auth = (speed / if is_jet { 55.0 } else { 24.0 }).clamp(0.28, 1.25);
        let max_pitch_rate = if is_jet { 1.65 } else { 1.35 };
        let max_roll_rate = if is_jet { 3.35 } else { 2.20 }; // crisp fighter roll rate!
        let max_yaw_rate = if is_jet { 0.92 } else { 1.05 };

        let mut target_pitch = input.pitch * max_pitch_rate * ctrl_auth;
        let mut target_roll = -input.roll * max_roll_rate * ctrl_auth;
        let mut target_yaw = -input.yaw * max_yaw_rate * ctrl_auth;

        // Assist gentle bank-leveling & pitch horizon guard ONLY when stick is released (never fights barrel rolls!)
        if self.assist && !self.on_ground && !self.on_water {
            if input.roll.abs() < 0.08 {
                // Bank angle around forward axis: self-level smoothly when below 65° bank
                let bank_sin = right.y.clamp(-1.0, 1.0);
                if up.y > 0.15 {
                    target_roll += bank_sin * 1.35;
                }
                // Coordinated turn yaw into bank
                target_yaw += bank_sin * 0.34;
            }
            if input.pitch.abs() < 0.08 && up.y > 0.2 {
                // Gently trim toward level flight (pitch ~ +1.8 deg) when hands-off
                let pitch_err = 0.032 - fwd.y;
                target_pitch += (pitch_err * 1.45).clamp(-0.55, 0.65);
            }
        }

        let resp = if is_jet { 9.5 } else { 7.8 };
        self.ang_vel.x += (target_pitch - self.ang_vel.x) * (1.0 - (-dt * resp).exp());
        self.ang_vel.y += (target_yaw - self.ang_vel.y) * (1.0 - (-dt * (resp * 0.8)).exp());
        self.ang_vel.z += (target_roll - self.ang_vel.z) * (1.0 - (-dt * (resp * 1.25)).exp());

        // Integrate quaternion in local body frame: dq = q * Quat::from_scaled_axis(w * dt)
        let d_rot = Quat::from_scaled_axis(self.ang_vel * dt);
        self.quat = (self.quat * d_rot).normalize();

        let fwd = self.quat * Vec3::NEG_Z;
        let up = self.quat * Vec3::Y;
        let right = self.quat * Vec3::X;

        // Aerodynamics: Thrust, Lift, Induced/Parasitic Drag, Side-slip Weathervane, Gravity
        let max_thrust_accel = if is_jet {
            if input.boost {
                44.5 // Supersonic twin afterburner -> punches cleanly past Mach 1.0 up to Mach 1.42 (~1740 km/h)!
            } else {
                22.0
            }
        } else if input.boost {
            17.5 // Turbo-STOL boost (~740 km/h)
        } else {
            11.2
        };

        let thrust = fwd * (self.gas * max_thrust_accel);

        // Velocity alignment + responsive flight-path vector steering
        let v_fwd = self.vel.dot(fwd);
        let v_up = self.vel.dot(up);
        let v_side = self.vel.dot(right);
        let aoa = if v_fwd.abs() > 1.0 {
            (-v_up).atan2(v_fwd.max(4.0))
        } else {
            0.0
        };
        self.aoa_deg = aoa.to_degrees();

        let min_fly_spd = if is_jet { 48.0 } else { 21.0 };
        let lift_factor = (speed / min_fly_spd).clamp(0.0, 1.45);
        self.stall = if !self.on_ground && !self.on_water && speed < min_fly_spd * 0.85 {
            ((min_fly_spd * 0.85 - speed) / (min_fly_spd * 0.4)).clamp(0.0, 1.0)
        } else {
            0.0
        };

        // Direct aerodynamic flight-path coupling makes climbing, diving & knife-edge canyon turns crisp!
        let gravity = Vec3::new(0.0, -9.81, 0.0);
        let base_lift = up * (9.81 * lift_factor.min(1.05) * up.y.max(0.15) + aoa.clamp(-0.38, 0.44) * speed * 0.52 + self.flaps * 3.4);
        let side_damp = -right * (v_side * 2.8);
        let drag_k = if is_jet {
            // Smooth transonic wave-drag bump around Mach 0.98 that afterburner punches cleanly past!
            let wave_drag = (-((self.mach - 0.99) / 0.11).powi(2)).exp() * 0.000032;
            0.000086 + wave_drag + self.flaps * 0.00018 + if input.brake { 0.00045 } else { 0.0 }
        } else {
            0.000205 + self.flaps * 0.00025 + if input.brake { 0.00055 } else { 0.0 }
        };
        let drag = -self.vel * (speed * drag_k + 0.012);

        let accel = thrust + base_lift + side_damp + drag + gravity;
        self.g_load = ((accel - gravity).dot(up) / 9.81).clamp(-3.0, 9.5);
        self.vel += accel * dt;

        // Smooth velocity vector alignment toward nose during active flight
        if !self.on_ground && !self.on_water && speed > 18.0 {
            let align = (if is_jet { 2.4 } else { 2.9 } * dt).min(0.25);
            let new_spd = self.vel.length();
            let blended_dir = self.vel.normalize_or_zero().lerp(fwd, align).normalize_or_zero();
            self.vel = blended_dir * new_spd;
        }

        self.pos += self.vel * dt;

        // Keep inside world Play Box softly
        let bound = 19200.0;
        if self.pos.x.abs() > bound {
            self.pos.x = self.pos.x.clamp(-bound, bound);
            self.vel.x *= -0.5;
        }
        if self.pos.z.abs() > bound {
            self.pos.z = self.pos.z.clamp(-bound, bound);
            self.vel.z *= -0.5;
        }
        if self.pos.y > 4800.0 {
            self.pos.y = 4800.0;
            self.vel.y = self.vel.y.min(0.0);
        }

        // Terrain & Amphibious Gerstner Wave Contact / Landing Gear
        let terr_h = height_at(self.pos.x, self.pos.z);
        let wave_y = if terr_h < -0.15 {
            wave_height_at(self.pos.x, self.pos.z, time)
        } else {
            -1e6
        };
        let gear_h = if is_jet { 1.45 } else { 1.38 };
        let surface_y = terr_h.max(wave_y) + gear_h;

        if self.pos.y <= surface_y {
            self.pos.y = surface_y;
            let on_water_now = wave_y > terr_h;
            self.on_water = on_water_now;
            self.on_ground = !on_water_now;
            if self.vel.y < 0.0 {
                self.vel.y = 0.0;
            }
            // Wheel / float rolling friction + braking
            let friction = if input.brake {
                1.8
            } else if on_water_now {
                0.38
            } else {
                0.08
            };
            self.vel *= (1.0 - friction * dt).max(0.0);
            // Gently level roll on ground/water while allowing pitch rotation for takeoff!
            let (yaw, pitch, _roll) = self.quat.to_euler(glam::EulerRot::YXZ);
            let clamped_pitch = pitch.clamp(-0.08, 0.35);
            let target_q = Quat::from_euler(glam::EulerRot::YXZ, yaw, clamped_pitch, 0.0);
            self.quat = self.quat.slerp(target_q, (dt * 8.0).min(1.0));
        } else {
            self.on_ground = false;
            self.on_water = false;
        }
    }

    fn update_ai_jets(&mut self, dt: f32) {
        let n_pts = CIRCUIT_PTS.len() as f32;
        if self.race_mode {
            // Advance 5 rival fighter jets along the supersonic canyon-bridge-city spline
            // Rubber-band slightly so the pack stays an exciting dogfight/race around Mach 0.7..1.15!
            self.player_progress = nearest_circuit_t(self.pos, self.player_progress);
            let mut ahead_count = 0u8;
            for (i, ai) in self.ai_jets.iter_mut().enumerate() {
                let base_rate = 0.068 + (i as f32) * 0.0038;
                let diff = signed_circuit_delta(self.player_progress, ai.track_t, n_pts);
                // diff > 0 means AI is ahead of player; diff < 0 means AI is behind
                let rubber = (-diff * 0.14).clamp(-0.022, 0.026);
                ai.track_t = (ai.track_t + (base_rate + rubber) * dt).rem_euclid(n_pts);
                let (p0, dir0) = sample_circuit(ai.track_t);
                let (_, dir_ahead) = sample_circuit(ai.track_t + 0.06);
                let turn = dir0.cross(dir_ahead).y.clamp(-1.0, 1.0);
                let bank = (-turn * 4.2).clamp(-1.15, 1.15);
                let base_q = quat_looking_along(dir0, Vec3::Y);
                let banked_q = base_q * Quat::from_rotation_z(bank);
                ai.quat = ai.quat.slerp(banked_q, (dt * 5.0).min(1.0));
                let lane_x = (i as f32 - 2.0) * 9.5;
                let lane_y = ((i % 3) as f32) * 4.5;
                let target_pos = p0 + (base_q * Vec3::X) * lane_x + Vec3::Y * lane_y;
                ai.pos = ai.pos.lerp(target_pos, (dt * 6.5).min(1.0));
                ai.burner = (0.70 + turn.abs() * 0.45).clamp(0.55, 1.0);

                if signed_circuit_delta(self.player_progress, ai.track_t, n_pts) > 0.0 {
                    ahead_count += 1;
                }
            }
            self.race_rank = 1 + ahead_count;
        } else {
            // Formation Wingmen mode: 2 tight delta wingmen + 3 high-cover patrol jets!
            let player_spd = self.tas.max(95.0);
            for (i, ai) in self.ai_jets.iter_mut().enumerate() {
                if i < 2 {
                    let desired = self.pos + self.quat * ai.lane_offset;
                    ai.pos = ai.pos.lerp(desired, (dt * 6.0).min(1.0));
                    ai.quat = ai.quat.slerp(self.quat, (dt * 5.5).min(1.0));
                    ai.speed = player_spd;
                    ai.burner = if self.boost_active { 1.0 } else { self.gas * 0.85 };
                } else {
                    ai.track_t = (ai.track_t + 0.065 * dt).rem_euclid(n_pts);
                    let (p0, dir0) = sample_circuit(ai.track_t);
                    ai.pos = ai.pos.lerp(p0 + Vec3::Y * (20.0 * i as f32), (dt * 3.5).min(1.0));
                    ai.quat = ai.quat.slerp(quat_looking_along(dir0, Vec3::Y), (dt * 4.0).min(1.0));
                    ai.burner = 0.78;
                }
            }
            self.race_rank = 1;
        }
    }

    fn record_vortex(&mut self, dt: f32) {
        self.vortex_accum += dt;
        if self.vortex_accum < 0.022 {
            return;
        }
        self.vortex_accum = 0.0;

        let span = match self.kind {
            AircraftKind::BengalJet => 5.35,
            AircraftKind::BushStol => 5.75,
        };
        let back = match self.kind {
            AircraftKind::BengalJet => 2.15,
            AircraftKind::BushStol => 0.35,
        };
        let right = self.quat * Vec3::X;
        let fwd = self.quat * Vec3::NEG_Z;
        let up = self.quat * Vec3::Y;

        let left_tip = self.pos - right * span - fwd * back + up * 0.12;
        let right_tip = self.pos + right * span - fwd * back + up * 0.12;

        // 7/12 Wingtip Vortices intensify with airspeed, G-load, roll rate & high humidity!
        let spd_f = ((self.tas - 42.0) / 140.0).clamp(0.0, 1.0);
        let maneuver = ((self.g_load - 1.0).abs() * 0.35 + self.ang_vel.z.abs() * 0.22).clamp(0.0, 0.85);
        let strength = if self.on_ground || self.on_water {
            0.0
        } else {
            (spd_f * (0.48 + maneuver)).clamp(0.0, 1.0)
        };

        if self.vortex_ring.len() >= 84 {
            self.vortex_ring.remove(0);
        }
        self.vortex_ring.push(VortexSample {
            left: left_tip,
            right: right_tip,
            right_axis: right,
            strength,
        });
    }
}

fn quat_looking_along(forward: Vec3, world_up: Vec3) -> Quat {
    let f = forward.try_normalize().unwrap_or(Vec3::NEG_Z);
    let r = f.cross(world_up).try_normalize().unwrap_or(Vec3::X);
    let u = r.cross(f).normalize_or_zero();
    // Columns of rotation matrix where local -Z maps to `f`: X = r, Y = u, Z = -f
    Quat::from_mat3(&glam::Mat3::from_cols(r, u, -f)).normalize()
}

fn nearest_circuit_t(pos: Vec3, hint: f32) -> f32 {
    let n = CIRCUIT_PTS.len() as f32;
    let mut best_t = hint;
    let mut best_d2 = f32::MAX;
    // Coarse scan + local refinement
    for k in 0..80 {
        let t = (k as f32 / 80.0) * n;
        let (p, _) = sample_circuit(t);
        let d2 = p.distance_squared(pos);
        if d2 < best_d2 {
            best_d2 = d2;
            best_t = t;
        }
    }
    for step in -6..=6 {
        let t = (best_t + step as f32 * 0.02).rem_euclid(n);
        let (p, _) = sample_circuit(t);
        let d2 = p.distance_squared(pos);
        if d2 < best_d2 {
            best_d2 = d2;
            best_t = t;
        }
    }
    best_t
}

fn signed_circuit_delta(from: f32, to: f32, period: f32) -> f32 {
    let mut d = (to - from).rem_euclid(period);
    if d > period * 0.5 {
        d -= period;
    }
    d
}
