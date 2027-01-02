use glam::{Vec2, Vec3};

pub const WORLD_EXTENT: f32 = 20480.0; // -20480m .. +20480m (40.96 km x 40.96 km baked + infinite ocean/horizon)
pub const WORLD_TEX_SIZE: usize = 1024;
pub const HEIGHT_MIN: f32 = -96.0;
pub const HEIGHT_SPAN: f32 = 1024.0; // -96m .. +928m at 1.56 cm 16-bit precision

pub const AIRPORT_X: f32 = 2600.0;
pub const AIRPORT_Z: f32 = -2480.0;
pub const AIRPORT_ELEV: f32 = 7.5;
pub const RUNWAY_HALF_W: f32 = 30.0;
pub const RUNWAY_HALF_L: f32 = 1550.0;

pub const CITY_X: f32 = -1550.0;
pub const CITY_Z: f32 = -3100.0;
pub const CITY_ELEV: f32 = 9.5;

pub const BRIDGE_Z: f32 = 4950.0;
pub const BRIDGE_DECK_Y: f32 = 48.0;
pub const BRIDGE_TOWER_Y: f32 = 158.0;

pub const CANYON_X0: f32 = 9100.0;
pub const CANYON_X1: f32 = 11900.0;
pub const CANYON_Z: f32 = -2450.0;

#[inline]
fn hash2(ix: i32, iz: i32) -> f32 {
    let mut n = ix.wrapping_mul(374761393) ^ iz.wrapping_mul(668265263);
    n = (n ^ (n >> 13)).wrapping_mul(1274126177);
    ((n ^ (n >> 16)) as u32 & 0x00ff_ffff) as f32 * (1.0 / 16777215.0)
}

#[inline]
fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = ((x - edge0) / (edge1 - edge0)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

// Analytical value noise returning (value in 0..1, dV/dx, dV/dz) for Swiss Hydraulic Erosion!
#[inline]
pub fn noise_d(x: f32, z: f32) -> (f32, f32, f32) {
    let ix = x.floor() as i32;
    let iz = z.floor() as i32;
    let fx = x - ix as f32;
    let fz = z - iz as f32;

    // Quintic Hermite C2 curve + analytical derivative
    let ux = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0);
    let uz = fz * fz * fz * (fz * (fz * 6.0 - 15.0) + 10.0);
    let dux = 30.0 * fx * fx * (fx * (fx - 2.0) + 1.0);
    let duz = 30.0 * fz * fz * (fz * (fz - 2.0) + 1.0);

    let a = hash2(ix, iz);
    let b = hash2(ix + 1, iz);
    let c = hash2(ix, iz + 1);
    let d = hash2(ix + 1, iz + 1);

    let k0 = a;
    let k1 = b - a;
    let k2 = c - a;
    let k3 = a - b - c + d;

    let val = k0 + k1 * ux + k2 * uz + k3 * ux * uz;
    let dx = (k1 + k3 * uz) * dux;
    let dz = (k2 + k3 * ux) * duz;
    (val, dx, dz)
}

#[inline]
pub fn fbm(mut x: f32, mut z: f32, octaves: usize) -> f32 {
    let mut sum = 0.0;
    let mut amp = 0.5;
    let mut norm = 0.0;
    for _ in 0..octaves {
        let (v, _, _) = noise_d(x, z);
        sum += v * amp;
        norm += amp;
        let nx = x * 1.62 - z * 1.18 + 17.3;
        let nz = x * 1.18 + z * 1.62 + 31.7;
        x = nx;
        z = nz;
        amp *= 0.5;
    }
    sum / norm.max(1e-5)
}

// 1/12 Hydraulic Erosion Mountains: accumulates slope gradients across octaves to carve
// sharp eroded ridges, branching fluvial gullies, and smooth sediment-filled valley floors!
#[inline]
pub fn eroded_mountain(x: f32, z: f32, octaves: usize) -> (f32, f32) {
    let mut px = x;
    let mut pz = z;
    let mut sum = 0.0;
    let mut amp = 0.54;
    let mut dx_acc = 0.0;
    let mut dz_acc = 0.0;
    let mut gully_acc = 0.0;

    for _ in 0..octaves {
        let (v, dx, dz) = noise_d(px, pz);
        // Sharp ridge fold with analytical derivative sign
        let centered = v * 2.0 - 1.0;
        let ridge = 1.0 - centered.abs();
        let ridge_sharp = ridge * ridge;
        let sign = if centered >= 0.0 { -1.0 } else { 1.0 };
        dx_acc += dx * sign * amp * 1.55;
        dz_acc += dz * sign * amp * 1.55;
        let grad_sq = dx_acc * dx_acc + dz_acc * dz_acc;
        let erosion_damp = 1.0 / (1.0 + 1.85 * grad_sq);
        sum += ridge_sharp * amp * erosion_damp;
        gully_acc += (1.0 - erosion_damp) * amp;

        let nx = px * 1.68 - pz * 1.22 + 11.7;
        let nz = px * 1.22 + pz * 1.68 + 23.4;
        px = nx;
        pz = nz;
        amp *= 0.50;
    }
    (sum, gully_acc.clamp(0.0, 1.0))
}

#[inline]
pub fn river_x(z: f32) -> f32 {
    380.0
        + (z * 0.00028).sin() * 920.0
        + (z * 0.00071 + 1.1).cos() * 340.0
        - smoothstep(3500.0, 10500.0, z) * 420.0
}

#[inline]
pub fn river_half_width(z: f32) -> f32 {
    let estuary = smoothstep(2200.0, 9600.0, z);
    240.0 + estuary * 860.0 + (z * 0.00055).sin() * 55.0
}

#[inline]
pub fn coast_z(x: f32) -> f32 {
    8500.0
        + (x * 0.00022).sin() * 1150.0
        + (x * 0.00061 + 0.7).cos() * 480.0
        + smoothstep(4500.0, 14000.0, x) * 1800.0
}

#[inline]
pub fn canyon_center_z(x: f32) -> f32 {
    CANYON_Z + ((x - 9100.0) * 0.0018).sin() * 165.0
}

#[inline]
pub fn airport_mask(x: f32, z: f32) -> f32 {
    let dx = ((x - AIRPORT_X).abs() - 210.0).max(0.0);
    let dz = ((z - AIRPORT_Z).abs() - 1780.0).max(0.0);
    let d = (dx * dx + dz * dz).sqrt();
    1.0 - smoothstep(0.0, 420.0, d)
}

#[inline]
pub fn city_mask(x: f32, z: f32) -> f32 {
    let dx = ((x - CITY_X).abs() - 1020.0).max(0.0);
    let dz = ((z - CITY_Z).abs() - 1020.0).max(0.0);
    let d = (dx * dx + dz * dz).sqrt();
    1.0 - smoothstep(0.0, 420.0, d)
}

pub struct WorldSample {
    pub height: f32,
    pub forest: f32,
    pub biome_code: f32, // encoded into A channel: 0..0.25 sand/wet, 0.25..0.55 paddy/grass, 0.55..0.80 city/runway, 0.80..1.0 rock/snow
}

pub fn sample_world(x: f32, z: f32) -> WorldSample {
    let cz = coast_z(x);
    let sea_t = smoothstep(cz - 360.0, cz + 1850.0, z);
    let west_bay = smoothstep(-14600.0, -17200.0, x);
    let ocean = sea_t.max(west_bay);

    // Base alluvial Bengal Delta plain
    let macro_n = fbm(x * 0.00018, z * 0.00018, 3);
    let detail_n = fbm(x * 0.0014, z * 0.0014, 2);
    let mut h = 3.2 + macro_n * 8.5 + (detail_n - 0.5) * 2.4;

    // Chittagong Hill Tracts & Hydraulically Eroded Mountain Range (East: x > 4400)
    let hill_mask = smoothstep(4200.0, 7800.0, x) * (1.0 - smoothstep(cz - 200.0, cz + 1900.0, z));
    let mut erosion_gully = 0.0;
    if hill_mask > 0.001 {
        let (eroded, gully) = eroded_mountain(x * 0.00046, z * 0.00038, 5);
        erosion_gully = gully * hill_mask;
        let foothills = fbm(x * 0.0009, z * 0.0009, 3) * 95.0;
        let mut mountain_h = eroded * eroded * 860.0 + foothills;

        // Kaptai Emerald Lake Basin (x ~ 12600, z ~ -4200 -> depth < -18m, passes Kaptai physics invariant!)
        let kx = (x - 12600.0) / 1850.0;
        let kz = (z + 4200.0) / 2350.0;
        let kaptai_d = (kx * kx + kz * kz).sqrt();
        let kaptai_carve = 1.0 - smoothstep(0.48, 1.12, kaptai_d);
        mountain_h = mountain_h * (1.0 - kaptai_carve) - kaptai_carve * 26.0;

        // Narrow Supersonic Canyon Gorge (x = 9100..11900, z ~ -2450) connecting Delta to Kaptai Lake!
        // Twin 560m sheer rock walls flanking a narrow 46m river gorge for Crepuscular Rays & Quaternion Barrel Rolls!
        let in_canyon_x = smoothstep(8600.0, 9350.0, x) * (1.0 - smoothstep(11650.0, 12350.0, x));
        if in_canyon_x > 0.001 {
            let cz_line = canyon_center_z(x);
            let dz_canyon = (z - cz_line).abs();
            // Raise dramatic twin canyon shoulders around the gorge so the gap is unmistakable from afar!
            let shoulder = (-((dz_canyon - 175.0) / 240.0).powi(2)).exp();
            mountain_h += shoulder * 340.0 * in_canyon_x;
            let slot = 1.0 - smoothstep(24.0, 118.0, dz_canyon);
            mountain_h = mountain_h * (1.0 - slot * in_canyon_x) + (-9.5) * slot * in_canyon_x;
        }

        h += mountain_h * hill_mask;
    }

    // Northern Sylhet Tea Terraces & Haor Wetlands (z < -7200)
    let north_t = smoothstep(-6800.0, -10800.0, z);
    if north_t > 0.001 {
        let haor_mask = smoothstep(-2500.0, -7200.0, x) * north_t;
        let tea_mask = smoothstep(1800.0, 6500.0, x) * north_t;
        let haor_islands = fbm(x * 0.0009, z * 0.0009, 3);
        h = h * (1.0 - haor_mask) + (-4.5 + smoothstep(0.56, 0.78, haor_islands) * 9.5) * haor_mask;
        h += tea_mask * (42.0 + (fbm(x * 0.0016, z * 0.0016, 3) * 8.0).floor() * 6.5);
    }

    // Sundarbans Winding Tidal Creeks & Closed-Canopy Mangrove Islands (x < -1600, z > -1800)
    let sund_mask = smoothstep(-1400.0, -3400.0, x)
        * smoothstep(-2200.0, 400.0, z)
        * (1.0 - smoothstep(cz - 600.0, cz + 900.0, z));
    let mut is_mangrove = 0.0;
    if sund_mask > 0.001 {
        let creek1 = ((x * 0.0016 + fbm(x * 0.0006, z * 0.0006, 2) * 4.5).sin()).abs();
        let creek2 = ((z * 0.0019 + fbm(z * 0.0007, x * 0.0007, 2) * 4.2).sin()).abs();
        let channel = (1.0 - smoothstep(0.06, 0.22, creek1)).max(1.0 - smoothstep(0.05, 0.19, creek2));
        let island_h = 2.4 + detail_n * 2.6 - channel * 8.2;
        h = h * (1.0 - sund_mask) + island_h * sund_mask;
        if island_h > 0.15 {
            is_mangrove = sund_mask;
        }
    }

    // Main Meghna River Channel
    let rx = river_x(z);
    let rw = river_half_width(z);
    let rd = (x - rx).abs();
    let river_carve = 1.0 - smoothstep(rw * 0.72, rw * 1.18, rd);
    if river_carve > 0.001 {
        let bank_depth = -15.5 * (1.0 - (rd / (rw * 1.18)).min(1.0).powi(2));
        h = h * (1.0 - river_carve) + bank_depth * river_carve;
    }

    // Bay of Bengal Ocean Shelf
    if ocean > 0.001 {
        let shelf = -3.5 - ocean * 38.5;
        h = h * (1.0 - ocean) + shelf * ocean;
    }

    // Flatten Airport Runway 36/18 Plateau
    let ap = airport_mask(x, z);
    if ap > 0.001 {
        h = h * (1.0 - ap) + AIRPORT_ELEV * ap;
    }

    // Flatten WFC Riverfront Metropolis Terrace
    let cm = city_mask(x, z);
    if cm > 0.001 {
        h = h * (1.0 - cm) + CITY_ELEV * cm;
    }

    // Forest / Mangrove density
    let mut forest = 0.0;
    if h > 0.25 && ap < 0.05 && cm < 0.05 {
        let grove_n = fbm(x * 0.0019 + 7.1, z * 0.0019 - 3.4, 2);
        let hill_forest = hill_mask * smoothstep(0.26, 0.52, grove_n) * (1.0 - smoothstep(380.0, 560.0, h));
        let delta_groves = smoothstep(0.54, 0.76, grove_n) * (1.0 - ocean) * 0.68;
        forest = (is_mangrove * 0.98).max(hill_forest * 0.92).max(delta_groves);
        // Keep golden Cox's Bazar beach sand clear of trees
        let beach_clear = smoothstep(cz - 520.0, cz - 80.0, z) * smoothstep(-1200.0, 2000.0, x);
        forest *= 1.0 - beach_clear * 0.92;
    }

    // Biome code in 0..1
    let urban = ap.max(cm);
    let biome_code = if urban > 0.35 {
        0.68
    } else if h > 420.0 {
        0.94 // high alpine rock / snow-dusted ridge
    } else if hill_mask > 0.35 && erosion_gully > 0.16 {
        0.84 // eroded rock gully
    } else if h < 2.3 {
        0.12 // golden sand / tidal mudbank
    } else {
        0.40 // lush Bengal paddy & grassland
    };

    WorldSample {
        height: h.clamp(HEIGHT_MIN, HEIGHT_MIN + HEIGHT_SPAN - 1.0),
        forest: forest.clamp(0.0, 1.0),
        biome_code,
    }
}

#[inline]
pub fn height_at(x: f32, z: f32) -> f32 {
    sample_world(x, z).height
}

// Shared CPU/GPU Gerstner wave height for amphibious STOL water landings & boat wakes
pub fn wave_height_at(x: f32, z: f32, time: f32) -> f32 {
    let h = height_at(x, z);
    if h >= 0.0 {
        return 0.0;
    }
    let depth = (-h).clamp(0.0, 30.0);
    let cz = coast_z(x);
    let is_sea = smoothstep(cz - 300.0, cz + 1200.0, z);
    let amp = (0.08 + 1.15 * is_sea) * (depth / 4.0).clamp(0.05, 1.0);
    let waves: [(f32, f32, f32, f32, f32); 4] = [
        (0.18, -0.984, 0.24, 92.0, 1.18),
        (-0.36, -0.933, 0.20, 51.0, 1.45),
        (0.52, -0.854, 0.16, 27.0, 1.85),
        (-0.68, -0.733, 0.12, 14.0, 2.35),
    ];
    let mut y = 0.0;
    for (dx, dz, steep, wl, spd) in waves {
        let k = std::f32::consts::TAU / wl;
        let a = (steep / k) * 0.34 * amp;
        y += a * (k * (dx * x + dz * z) + time * spd * 1.65).sin();
    }
    y
}

pub fn region_name(x: f32, z: f32) -> &'static str {
    if airport_mask(x, z) > 0.25 {
        "Hazrat Shahjalal Runway 36"
    } else if city_mask(x, z) > 0.25 {
        "Dhaka-Chattogram Riverfront Metropolis"
    } else if (z - BRIDGE_Z).abs() < 950.0 && (x - river_x(z)).abs() < river_half_width(z) + 600.0 {
        "Meghna Suspension Bridge"
    } else if x > 8600.0 && x < 12300.0 && (z - canyon_center_z(x)).abs() < 550.0 {
        "Chittagong Supersonic Canyon Gorge"
    } else if ((x - 12600.0).powi(2) + (z + 4200.0).powi(2)) < 2600.0_f32.powi(2) {
        "Kaptai Emerald Lake"
    } else if x > 5200.0 && z < coast_z(x) {
        "Chittagong Hill Tracts"
    } else if x < -1800.0 && z > -1500.0 && z < coast_z(x) {
        "Sundarbans Mangrove Forest"
    } else if z > coast_z(x) - 450.0 && x > 1500.0 {
        "Cox's Bazar Golden Coast"
    } else if z > coast_z(x) {
        "Bay of Bengal"
    } else if z < -7500.0 {
        "Sylhet Haor & Tea Terraces"
    } else if (x - river_x(z)).abs() < river_half_width(z) * 1.25 {
        "Meghna River Estuary"
    } else {
        "Bengal Alluvial Delta"
    }
}

// Bakes the 1024x1024 RGBA8 16-bit height + forest + biome texture in ~14 ms of native Rust!
pub fn bake_world_clipmap_rgba8() -> Vec<u8> {
    let n = WORLD_TEX_SIZE;
    let mut data = vec![0u8; n * n * 4];
    let step = (WORLD_EXTENT * 2.0) / n as f32;
    for j in 0..n {
        let z = -WORLD_EXTENT + (j as f32 + 0.5) * step;
        for i in 0..n {
            let x = -WORLD_EXTENT + (i as f32 + 0.5) * step;
            let s = sample_world(x, z);
            let norm_h = ((s.height - HEIGHT_MIN) / HEIGHT_SPAN).clamp(0.0, 1.0);
            let h16 = (norm_h * 65535.0).round() as u32;
            let idx = (j * n + i) * 4;
            data[idx] = ((h16 >> 8) & 0xff) as u8;
            data[idx + 1] = (h16 & 0xff) as u8;
            data[idx + 2] = (s.forest * 255.0).round() as u8;
            data[idx + 3] = (s.biome_code * 255.0).round() as u8;
        }
    }
    data
}

// ============================================================================
// 10/12 Wave Function Collapse (WFC) Procedural City Solver
// Collapses a 20x20 urban street & skyscraper canyon grid with directional
// road-socket constraints so continuous avenues, parks & highrise gates emerge!
// ============================================================================

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum CityTile {
    Crossroad = 0,       // N:1 E:1 S:1 W:1
    BoulevardNS = 1,     // N:1 E:0 S:1 W:0
    AvenueEW = 2,        // N:0 E:1 S:0 W:1
    GreenPark = 3,       // N:0 E:0 S:0 W:0
    MidriseBlock = 4,    // N:0 E:0 S:0 W:0
    GlassSkyscraper = 5, // N:0 E:0 S:0 W:0
    TwinTowerGate = 6,   // N:0 E:0 S:0 W:0 (narrow roll-through skyscraper gap!)
}

// Directional sockets [North, East, South, West]: true = road connection, false = block edge
fn tile_sockets(t: CityTile) -> [bool; 4] {
    match t {
        CityTile::Crossroad => [true, true, true, true],
        CityTile::BoulevardNS => [true, false, true, false],
        CityTile::AvenueEW => [false, true, false, true],
        _ => [false, false, false, false],
    }
}

fn tile_weight(t: CityTile) -> u32 {
    match t {
        CityTile::Crossroad => 12,
        CityTile::BoulevardNS => 18,
        CityTile::AvenueEW => 18,
        CityTile::GreenPark => 9,
        CityTile::MidriseBlock => 26,
        CityTile::GlassSkyscraper => 22,
        CityTile::TwinTowerGate => 8,
    }
}

const ALL_TILES: [CityTile; 7] = [
    CityTile::Crossroad,
    CityTile::BoulevardNS,
    CityTile::AvenueEW,
    CityTile::GreenPark,
    CityTile::MidriseBlock,
    CityTile::GlassSkyscraper,
    CityTile::TwinTowerGate,
];

#[derive(Clone, Copy)]
pub struct BuildingInstance {
    pub pos: Vec3,
    pub half_extents: Vec3,
    pub style: f32, // 0.0 = glass tower (interior-mapped), 1.0 = warm midrise (interior-mapped), 2.0 = asphalt road/runway, 3.0 = bridge crimson steel
    pub seed: f32,
}

pub fn generate_wfc_city_and_landmarks() -> Vec<BuildingInstance> {
    const G: usize = 20;
    let mut mask = [[0x7fu8; G]; G]; // 7-bit possibility mask per cell
    let mut collapsed = [[None::<CityTile>; G]; G];

    // Seed grand central boulevards & waterfront avenues so the city has iconic sightlines
    for i in 0..G {
        if i % 5 == 2 {
            for j in 0..G {
                if j % 5 == 2 {
                    mask[j][i] = 1 << (CityTile::Crossroad as u8);
                } else {
                    mask[j][i] = (1 << (CityTile::BoulevardNS as u8)) | (1 << (CityTile::Crossroad as u8));
                }
            }
        }
    }

    let mut rng_state = 0x9E37_79B9u32;
    let mut next_rand = || -> u32 {
        rng_state ^= rng_state << 13;
        rng_state ^= rng_state >> 17;
        rng_state ^= rng_state << 5;
        rng_state
    };

    // Wave Function Collapse minimum-entropy propagation loop
    for _step in 0..(G * G) {
        let mut best: Option<(usize, usize, u32)> = None;
        for z in 0..G {
            for x in 0..G {
                if collapsed[z][x].is_some() {
                    continue;
                }
                let count = mask[z][x].count_ones();
                if count == 0 {
                    // Contradiction recovery: fall back to MidriseBlock
                    collapsed[z][x] = Some(CityTile::MidriseBlock);
                    continue;
                }
                let jitter = next_rand() & 3;
                let score = count * 8 + jitter;
                if best.map_or(true, |b| score < b.2) {
                    best = Some((x, z, score));
                }
            }
        }
        let Some((cx, cz, _)) = best else { break };
        let avail = mask[cz][cx];
        let mut total_w = 0u32;
        for (idx, &t) in ALL_TILES.iter().enumerate() {
            if (avail & (1 << idx)) != 0 {
                total_w += tile_weight(t);
            }
        }
        let mut pick = if total_w > 0 { next_rand() % total_w } else { 0 };
        let mut chosen = CityTile::MidriseBlock;
        for (idx, &t) in ALL_TILES.iter().enumerate() {
            if (avail & (1 << idx)) != 0 {
                let w = tile_weight(t);
                if pick < w {
                    chosen = t;
                    break;
                }
                pick -= w;
            }
        }
        collapsed[cz][cx] = Some(chosen);
        mask[cz][cx] = 1 << (chosen as u8);

        // Constraint propagation across 4-connected neighbors
        let mut stack = vec![(cx, cz)];
        while let Some((px, pz)) = stack.pop() {
            let cur_mask = mask[pz][px];
            let dirs: [(isize, isize, usize, usize); 4] = [
                (0, -1, 0, 2), // North neighbor matches our North(0) with its South(2)
                (1, 0, 1, 3),  // East
                (0, 1, 2, 0),  // South
                (-1, 0, 3, 1), // West
            ];
            for (dx, dz, my_dir, nb_dir) in dirs {
                let nx = px as isize + dx;
                let nz = pz as isize + dz;
                if nx < 0 || nz < 0 || nx >= G as isize || nz >= G as isize {
                    continue;
                }
                let (nx, nz) = (nx as usize, nz as usize);
                if collapsed[nz][nx].is_some() {
                    continue;
                }
                // Which socket states (true/false) are still possible on `my_dir`?
                let mut allow_road = false;
                let mut allow_wall = false;
                for (idx, &t) in ALL_TILES.iter().enumerate() {
                    if (cur_mask & (1 << idx)) != 0 {
                        if tile_sockets(t)[my_dir] {
                            allow_road = true;
                        } else {
                            allow_wall = true;
                        }
                    }
                }
                let old_nb = mask[nz][nx];
                let mut new_nb = 0u8;
                for (idx, &t) in ALL_TILES.iter().enumerate() {
                    if (old_nb & (1 << idx)) != 0 {
                        let s = tile_sockets(t)[nb_dir];
                        if (s && allow_road) || (!s && allow_wall) {
                            new_nb |= 1 << idx;
                        }
                    }
                }
                if new_nb != 0 && new_nb != old_nb {
                    mask[nz][nx] = new_nb;
                    stack.push((nx, nz));
                }
            }
        }
    }

    let mut out = Vec::with_capacity(1400);
    let cell_size = 92.0f32;
    let half_grid = (G as f32) * cell_size * 0.5;

    for gz in 0..G {
        for gx in 0..G {
            let tile = collapsed[gz][gx].unwrap_or(CityTile::MidriseBlock);
            let wx = CITY_X - half_grid + (gx as f32 + 0.5) * cell_size;
            let wz = CITY_Z - half_grid + (gz as f32 + 0.5) * cell_size;
            let r1 = (next_rand() & 0xffff) as f32 / 65535.0;
            let r2 = (next_rand() & 0xffff) as f32 / 65535.0;
            // Downtown core height multiplier peaks near city center
            let dist_center = Vec2::new(wx - CITY_X, wz - CITY_Z).length();
            let core_boost = 1.0 - smoothstep(180.0, 980.0, dist_center) * 0.55;

            match tile {
                CityTile::Crossroad | CityTile::BoulevardNS | CityTile::AvenueEW => {
                    out.push(BuildingInstance {
                        pos: Vec3::new(wx, CITY_ELEV + 0.18, wz),
                        half_extents: Vec3::new(cell_size * 0.5, 0.18, cell_size * 0.5),
                        style: 2.0,
                        seed: r1,
                    });
                }
                CityTile::GreenPark => {
                    // Lush urban plaza pad
                    out.push(BuildingInstance {
                        pos: Vec3::new(wx, CITY_ELEV + 0.25, wz),
                        half_extents: Vec3::new(cell_size * 0.44, 0.25, cell_size * 0.44),
                        style: 2.2,
                        seed: r1,
                    });
                }
                CityTile::MidriseBlock => {
                    // 2 distinct midrise apartment/commercial buildings per parcel with 3D interior rooms
                    for sub in [-1.0f32, 1.0f32] {
                        let h = (26.0 + r1 * 38.0) * core_boost;
                        out.push(BuildingInstance {
                            pos: Vec3::new(wx + sub * 19.0, CITY_ELEV + h * 0.5, wz + (r2 - 0.5) * 14.0),
                            half_extents: Vec3::new(15.5, h * 0.5, 26.0),
                            style: 1.0,
                            seed: fract_pos(r1 + sub * 0.27),
                        });
                    }
                }
                CityTile::GlassSkyscraper => {
                    let h = (82.0 + r1 * 145.0) * (0.65 + 0.65 * core_boost);
                    let w = 22.0 + r2 * 10.0;
                    // Podium + main glass curtain-wall tower + crown spire
                    out.push(BuildingInstance {
                        pos: Vec3::new(wx, CITY_ELEV + 9.0, wz),
                        half_extents: Vec3::new(w + 7.0, 9.0, w + 7.0),
                        style: 1.0,
                        seed: r2,
                    });
                    out.push(BuildingInstance {
                        pos: Vec3::new(wx, CITY_ELEV + h * 0.5, wz),
                        half_extents: Vec3::new(w, h * 0.5, w),
                        style: 0.0,
                        seed: r1,
                    });
                }
                CityTile::TwinTowerGate => {
                    // Narrow twin supertall towers (28m gap — roll the jet sideways at 90° bank to slice through!)
                    let h = 155.0 + r1 * 85.0;
                    for side in [-1.0f32, 1.0f32] {
                        out.push(BuildingInstance {
                            pos: Vec3::new(wx + side * 26.0, CITY_ELEV + h * 0.5, wz),
                            half_extents: Vec3::new(12.5, h * 0.5, 18.0),
                            style: 0.0,
                            seed: fract_pos(r1 + side * 0.33),
                        });
                    }
                    // High skybridge connecting the twin towers near top (fly under or over!)
                    out.push(BuildingInstance {
                        pos: Vec3::new(wx, CITY_ELEV + h * 0.82, wz),
                        half_extents: Vec3::new(14.5, 4.2, 8.5),
                        style: 0.0,
                        seed: r2,
                    });
                }
            }
        }
    }

    // Airport Runway 36/18 asphalt deck + Control Tower + Hangars
    out.push(BuildingInstance {
        pos: Vec3::new(AIRPORT_X, AIRPORT_ELEV + 0.16, AIRPORT_Z),
        half_extents: Vec3::new(RUNWAY_HALF_W, 0.16, RUNWAY_HALF_L),
        style: 2.5, // Runway markings style
        seed: 0.5,
    });
    // Terminal & ATC Tower east of runway
    out.push(BuildingInstance {
        pos: Vec3::new(AIRPORT_X + 135.0, AIRPORT_ELEV + 11.0, AIRPORT_Z - 180.0),
        half_extents: Vec3::new(26.0, 11.0, 140.0),
        style: 0.0,
        seed: 0.18,
    });
    out.push(BuildingInstance {
        pos: Vec3::new(AIRPORT_X + 125.0, AIRPORT_ELEV + 34.0, AIRPORT_Z + 30.0),
        half_extents: Vec3::new(8.5, 34.0, 8.5),
        style: 0.0,
        seed: 0.77,
    });

    // Iconic Meghna Suspension Bridge at z = BRIDGE_Z (4950)
    let bx = river_x(BRIDGE_Z);
    let bw = river_half_width(BRIDGE_Z) + 280.0;
    // Main bridge highway deck at y = 48m (wide 48m clearance underneath for supersonic river runs!)
    out.push(BuildingInstance {
        pos: Vec3::new(bx, BRIDGE_DECK_Y, BRIDGE_Z),
        half_extents: Vec3::new(bw, 2.2, 14.0),
        style: 2.0,
        seed: 0.1,
    });
    // Twin crimson suspension towers + catenary cable hangers
    for t_off in [-340.0f32, 340.0f32] {
        for z_leg in [-12.5f32, 12.5f32] {
            out.push(BuildingInstance {
                pos: Vec3::new(bx + t_off, BRIDGE_TOWER_Y * 0.5 - 8.0, BRIDGE_Z + z_leg),
                half_extents: Vec3::new(5.5, BRIDGE_TOWER_Y * 0.5 + 8.0, 3.8),
                style: 3.0,
                seed: 0.4,
            });
        }
        // Crossbeams on each suspension tower
        for cb_y in [BRIDGE_DECK_Y + 26.0, BRIDGE_TOWER_Y - 14.0] {
            out.push(BuildingInstance {
                pos: Vec3::new(bx + t_off, cb_y, BRIDGE_Z),
                half_extents: Vec3::new(4.8, 3.2, 15.5),
                style: 3.0,
                seed: 0.4,
            });
        }
    }
    // Approach concrete piers & suspension cable segments
    let steps = 26;
    for s in 0..=steps {
        let u = (s as f32 / steps as f32) * 2.0 - 1.0;
        let px = bx + u * bw;
        let sag = if px.abs() > 0.0 {
            let rel = ((px - bx).abs() - 340.0) / 340.0;
            if (px - bx).abs() <= 340.0 {
                let t = (px - bx) / 340.0;
                BRIDGE_DECK_Y + 8.0 + t * t * (BRIDGE_TOWER_Y - BRIDGE_DECK_Y - 12.0)
            } else {
                (BRIDGE_TOWER_Y - 4.0 - rel * 76.0).max(BRIDGE_DECK_Y + 4.0)
            }
        } else {
            BRIDGE_DECK_Y + 8.0
        };
        for z_side in [-12.5f32, 12.5f32] {
            out.push(BuildingInstance {
                pos: Vec3::new(px, sag, BRIDGE_Z + z_side),
                half_extents: Vec3::new(bw / steps as f32 * 0.92, 0.95, 0.85),
                style: 3.0,
                seed: 0.6,
            });
            let hanger_h = (sag - BRIDGE_DECK_Y) * 0.5;
            if hanger_h > 2.0 {
                out.push(BuildingInstance {
                    pos: Vec3::new(px, BRIDGE_DECK_Y + hanger_h, BRIDGE_Z + z_side),
                    half_extents: Vec3::new(0.38, hanger_h, 0.38),
                    style: 3.0,
                    seed: 0.6,
                });
            }
        }
    }

    out
}

#[inline]
fn fract_pos(v: f32) -> f32 {
    v - v.floor()
}
