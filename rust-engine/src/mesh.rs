use glam::Vec3;
use std::f32::consts::{PI, TAU};

pub struct MeshData {
    pub vertices: Vec<f32>,
    pub indices: Vec<u32>,
}

// 2/12 GPU Geometry Clipmaps: 7 concentric levels (L0 solid 64x64 patch + L1..L6 hollow rings)
// Vertex layout: [gx: f32, gz: f32, level: f32] (3 floats/vertex). Zero CPU chunk meshing ever!
pub fn build_clipmap_mesh(levels: usize) -> MeshData {
    const N: i32 = 64; // -32 .. +32 grid cells per level
    const HALF: i32 = N / 2;
    const HOLE: i32 = HALF / 2; // -16 .. +16 covered by finer child level

    let mut vertices = Vec::with_capacity(levels * 4500 * 3);
    let mut indices = Vec::with_capacity(levels * 4500 * 6);

    for lvl in 0..levels {
        let base_v = (vertices.len() / 3) as u32;
        let stride = (N + 1) as u32;
        for j in -HALF..=HALF {
            for i in -HALF..=HALF {
                vertices.push(i as f32);
                vertices.push(j as f32);
                vertices.push(lvl as f32);
            }
        }
        for j in -HALF..HALF {
            for i in -HALF..HALF {
                // Skip inner hole on levels > 0 (leaving 1-cell overlap margin for seamless geomorph!)
                if lvl > 0 && i >= -HOLE + 1 && i < HOLE - 1 && j >= -HOLE + 1 && j < HOLE - 1 {
                    continue;
                }
                let ci = (i + HALF) as u32;
                let cj = (j + HALF) as u32;
                let a = base_v + cj * stride + ci;
                let b = a + 1;
                let c = a + stride;
                let d = c + 1;
                if ((ci + cj) & 1) == 0 {
                    indices.extend_from_slice(&[a, c, b, b, c, d]);
                } else {
                    indices.extend_from_slice(&[a, c, d, a, d, b]);
                }
            }
        }
    }

    MeshData { vertices, indices }
}

// Nested high-density inner Gerstner wave grid + exponential 45km horizon skirt
// Vertex layout: [x: f32, z: f32] (2 floats/vertex)
pub fn build_ocean_mesh(inner_segs: usize) -> MeshData {
    let inner_half = 2600.0f32;
    let mut vertices = Vec::new();
    let mut indices = Vec::new();

    let n = inner_segs as u32;
    let stride = n + 1;
    for j in 0..=n {
        let tz = (j as f32 / n as f32) * 2.0 - 1.0;
        for i in 0..=n {
            let tx = (i as f32 / n as f32) * 2.0 - 1.0;
            vertices.push(tx * inner_half);
            vertices.push(tz * inner_half);
        }
    }
    for j in 0..n {
        for i in 0..n {
            let a = j * stride + i;
            let b = a + 1;
            let c = a + stride;
            let d = c + 1;
            indices.extend_from_slice(&[a, c, b, b, c, d]);
        }
    }

    // Exponential outer ring from 2600m to 44000m
    let rings = 26u32;
    let segs = 96u32;
    let outer_half = 44000.0f32;
    let base_v = (vertices.len() / 2) as u32;
    let r_stride = segs + 1;
    for r in 0..=rings {
        let t = r as f32 / rings as f32;
        let rad = inner_half * (outer_half / inner_half).powf(t);
        for s in 0..=segs {
            let ang = (s as f32 / segs as f32) * TAU;
            let (sn, cs) = ang.sin_cos();
            let m = cs.abs().max(sn.abs()).max(1e-4);
            vertices.push((cs / m) * rad);
            vertices.push((sn / m) * rad);
        }
    }
    for r in 0..rings {
        for s in 0..segs {
            let a = base_v + r * r_stride + s;
            let b = a + 1;
            let c = a + r_stride;
            let d = c + 1;
            indices.extend_from_slice(&[a, c, b, b, c, d]);
        }
    }

    MeshData { vertices, indices }
}

// Sculpted 3D Tropical Mangrove / Rainforest Tree Prototype
// Vertex layout: [px, py, pz, nx, ny, nz, ao, mat_kind] (8 floats/vertex; mat_kind: 0=bark, 1=canopy)
pub fn build_tree_prototype() -> MeshData {
    let mut v = Vec::new();
    let mut idx = Vec::new();

    // Helper: add tapered cylinder / root segment
    let mut add_limb = |p0: Vec3, p1: Vec3, r0: f32, r1: f32, sides: usize, ao0: f32, ao1: f32| {
        let base = (v.len() / 8) as u32;
        let axis = (p1 - p0).try_normalize().unwrap_or(Vec3::Y);
        let ref_v = if axis.y.abs() < 0.9 { Vec3::Y } else { Vec3::X };
        let t1 = axis.cross(ref_v).normalize();
        let t2 = axis.cross(t1).normalize();
        for ring in 0..=1 {
            let p = if ring == 0 { p0 } else { p1 };
            let r = if ring == 0 { r0 } else { r1 };
            let ao = if ring == 0 { ao0 } else { ao1 };
            for s in 0..sides {
                let a = (s as f32 / sides as f32) * TAU;
                let n = t1 * a.cos() + t2 * a.sin();
                let wp = p + n * r;
                v.extend_from_slice(&[wp.x, wp.y, wp.z, n.x, n.y, n.z, ao, 0.0]);
            }
        }
        let s_u = sides as u32;
        for s in 0..s_u {
            let ns = (s + 1) % s_u;
            let a = base + s;
            let b = base + ns;
            let c = base + s_u + s;
            let d = base + s_u + ns;
            idx.extend_from_slice(&[a, b, c, b, d, c]);
        }
    };

    // Main trunk + 4 Sundarbans stilt roots + 3 upper boughs
    add_limb(Vec3::new(0.0, -0.8, 0.0), Vec3::new(0.15, 7.2, 0.08), 0.56, 0.28, 6, 0.38, 0.72);
    for k in 0..4 {
        let a = (k as f32 / 4.0) * TAU + 0.4;
        add_limb(
            Vec3::new(a.cos() * 1.65, -0.9, a.sin() * 1.65),
            Vec3::new(a.cos() * 0.28, 2.4, a.sin() * 0.28),
            0.18,
            0.22,
            4,
            0.32,
            0.55,
        );
    }
    for k in 0..3 {
        let a = (k as f32 / 3.0) * TAU + 0.9;
        add_limb(
            Vec3::new(0.1, 5.5, 0.05),
            Vec3::new(a.cos() * 2.6, 8.6, a.sin() * 2.6),
            0.24,
            0.12,
            4,
            0.60,
            0.85,
        );
    }

    // Helper: add organic sculpted canopy crown dome (perturbed icosa/lat-lon dome with lush AO)
    let mut add_crown = |center: Vec3, rx: f32, ry: f32, rz: f32, seed: f32| {
        let base = (v.len() / 8) as u32;
        let lat_n = 5usize;
        let lon_n = 9usize;
        let stride = (lon_n + 1) as u32;
        for la in 0..=lat_n {
            let phi = (la as f32 / lat_n as f32) * PI * 0.86; // dome open slightly underneath
            let sp = phi.sin();
            let cp = phi.cos();
            for lo in 0..=lon_n {
                let th = (lo as f32 / lon_n as f32) * TAU;
                let lobe = 1.0
                    + 0.16 * (th * 3.0 + seed).sin() * sp
                    + 0.11 * (phi * 4.0 + th * 2.0 + seed * 1.7).cos();
                let dir = Vec3::new(sp * th.cos(), cp, sp * th.sin());
                let pos = center + Vec3::new(dir.x * rx, dir.y * ry, dir.z * rz) * lobe;
                let nrm = Vec3::new(dir.x / rx, (dir.y / ry).max(-0.25), dir.z / rz).normalize_or_zero();
                let ao = (0.38 + 0.62 * (dir.y * 0.5 + 0.5)).clamp(0.28, 1.0);
                v.extend_from_slice(&[pos.x, pos.y, pos.z, nrm.x, nrm.y, nrm.z, ao, 1.0]);
            }
        }
        for la in 0..(lat_n as u32) {
            for lo in 0..(lon_n as u32) {
                let a = base + la * stride + lo;
                let b = a + 1;
                let c = a + stride;
                let d = c + 1;
                idx.extend_from_slice(&[a, b, c, b, d, c]);
            }
        }
    };

    // Multi-layered tropical closed-canopy crown
    add_crown(Vec3::new(0.0, 10.2, 0.0), 4.9, 3.4, 4.8, 0.0);
    add_crown(Vec3::new(2.4, 8.7, 1.5), 3.6, 2.5, 3.5, 2.1);
    add_crown(Vec3::new(-2.3, 8.5, -1.4), 3.7, 2.6, 3.4, 4.3);
    add_crown(Vec3::new(-0.4, 8.9, 2.3), 3.4, 2.4, 3.5, 5.7);

    MeshData {
        vertices: v,
        indices: idx,
    }
}

// Static toroidal grid offsets [ox: f32, oz: f32, tier: f32] sorted radially outward!
// Tier 0 = near high-density 3D trees (18m cell spacing), Tier 1 = far closed-canopy carpet (56m spacing)
pub fn build_forest_instance_offsets(near_half: i32, far_half: i32) -> Vec<f32> {
    let mut cells: Vec<(i32, i32, i32, i32)> = Vec::new();
    let near_r2 = near_half * near_half;
    for j in -near_half..=near_half {
        for i in -near_half..=near_half {
            let d2 = i * i + j * j;
            if d2 <= near_r2 {
                cells.push((i, j, 0, d2));
            }
        }
    }
    let far_r2 = far_half * far_half;
    // Far tier starts just inside near radius (in 56m units) for seamless canopy overlap!
    let inner_hole = ((near_half as f32 * 18.0 / 56.0) as i32 - 2).max(4);
    let inner_r2 = inner_hole * inner_hole;
    for j in -far_half..=far_half {
        for i in -far_half..=far_half {
            let d2 = i * i + j * j;
            if d2 >= inner_r2 && d2 <= far_r2 {
                cells.push((i, j, 1, d2 + 100_000));
            }
        }
    }
    cells.sort_by_key(|c| c.3);
    let mut out = Vec::with_capacity(cells.len() * 3);
    for (i, j, tier, _) in cells {
        out.push(i as f32);
        out.push(j as f32);
        out.push(tier as f32);
    }
    out
}

// Unit cube [-1..+1]^3 with outward normals & face UVs for WFC City + 3D Interior Mapping
// Vertex layout: [px, py, pz, nx, ny, nz, u, v] (8 floats/vertex)
pub fn build_unit_box() -> MeshData {
    let faces: [([f32; 3], [[f32; 3]; 4]); 6] = [
        // +Z Front
        ([0.0, 0.0, 1.0], [[-1.0, -1.0, 1.0], [1.0, -1.0, 1.0], [1.0, 1.0, 1.0], [-1.0, 1.0, 1.0]]),
        // -Z Back
        ([0.0, 0.0, -1.0], [[1.0, -1.0, -1.0], [-1.0, -1.0, -1.0], [-1.0, 1.0, -1.0], [1.0, 1.0, -1.0]]),
        // +X Right
        ([1.0, 0.0, 0.0], [[1.0, -1.0, 1.0], [1.0, -1.0, -1.0], [1.0, 1.0, -1.0], [1.0, 1.0, 1.0]]),
        // -X Left
        ([-1.0, 0.0, 0.0], [[-1.0, -1.0, -1.0], [-1.0, -1.0, 1.0], [-1.0, 1.0, 1.0], [-1.0, 1.0, -1.0]]),
        // +Y Roof
        ([0.0, 1.0, 0.0], [[-1.0, 1.0, 1.0], [1.0, 1.0, 1.0], [1.0, 1.0, -1.0], [-1.0, 1.0, -1.0]]),
        // -Y Base
        ([0.0, -1.0, 0.0], [[-1.0, -1.0, -1.0], [1.0, -1.0, -1.0], [1.0, -1.0, 1.0], [-1.0, -1.0, 1.0]]),
    ];
    let uvs = [[0.0f32, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]];
    let mut vertices = Vec::with_capacity(24 * 8);
    let mut indices = Vec::with_capacity(36);
    for (f_idx, (n, corners)) in faces.iter().enumerate() {
        let base = (f_idx * 4) as u32;
        for (c, uv) in corners.iter().zip(uvs.iter()) {
            vertices.extend_from_slice(&[c[0], c[1], c[2], n[0], n[1], n[2], uv[0], uv[1]]);
        }
        indices.extend_from_slice(&[base, base + 1, base + 2, base, base + 2, base + 3]);
    }
    MeshData { vertices, indices }
}

// ============================================================================
// Sculpted Aircraft Meshes (Vertex layout: [px, py, pz, nx, ny, nz, r, g, b, roughness, metallic])
// 11 floats/vertex — supports full PBR Image-Based Lighting (5/12 IBL)!
// ============================================================================

struct MeshBuilder {
    v: Vec<f32>,
    i: Vec<u32>,
}

impl MeshBuilder {
    fn new() -> Self {
        Self {
            v: Vec::new(),
            i: Vec::new(),
        }
    }

    fn push_quad(&mut self, p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, col: Vec3, rough: f32, metal: f32) {
        let n = (p1 - p0).cross(p2 - p0).try_normalize().unwrap_or(Vec3::Y);
        let base = (self.v.len() / 11) as u32;
        for p in [p0, p1, p2, p3] {
            self.v.extend_from_slice(&[p.x, p.y, p.z, n.x, n.y, n.z, col.x, col.y, col.z, rough, metal]);
        }
        self.i.extend_from_slice(&[base, base + 1, base + 2, base, base + 2, base + 3]);
    }

    // Double-sided aerodynamic surface (wing, strake, tail fin, stabilizer) with thickness!
    fn push_airfoil(
        &mut self,
        root_le: Vec3,
        root_te: Vec3,
        tip_le: Vec3,
        tip_te: Vec3,
        thick: f32,
        col: Vec3,
        rough: f32,
        metal: f32,
    ) {
        let n = (root_te - root_le)
            .cross(tip_le - root_le)
            .try_normalize()
            .unwrap_or(Vec3::Y);
        let h_root = n * (thick * 0.5);
        let h_tip = n * (thick * 0.28);
        let u0 = root_le + h_root;
        let u1 = root_te + h_root * 0.25;
        let u2 = tip_te + h_tip * 0.25;
        let u3 = tip_le + h_tip;

        let l0 = root_le - h_root;
        let l1 = root_te - h_root * 0.25;
        let l2 = tip_te - h_tip * 0.25;
        let l3 = tip_le - h_tip;

        self.push_quad(u0, u1, u2, u3, col, rough, metal);
        self.push_quad(l3, l2, l1, l0, col * 0.88, rough, metal);
        // Leading & tip caps
        self.push_quad(l0, u0, u3, l3, col * 1.04, rough * 0.85, metal);
        self.push_quad(l3, u3, u2, l2, col * 0.94, rough, metal);
    }

    // Smooth lofted cross-section fuselage / nacelle / canopy / missile tube
    fn push_loft(
        &mut self,
        rings: &[(f32, f32, f32, f32)], // (z, center_y, radius_x, radius_y)
        offset_x: f32,
        segs: usize,
        col: Vec3,
        rough: f32,
        metal: f32,
        top_flatten: f32,
    ) {
        let base = (self.v.len() / 11) as u32;
        let stride = (segs + 1) as u32;
        let mut pts = Vec::with_capacity(rings.len() * (segs + 1));
        for &(z, cy, rx, ry) in rings {
            for s in 0..=segs {
                let a = (s as f32 / segs as f32) * TAU;
                let (sn, cs) = a.sin_cos();
                let mut y_local = sn * ry;
                if y_local < 0.0 {
                    y_local *= top_flatten;
                }
                pts.push(Vec3::new(offset_x + cs * rx, cy + y_local, z));
            }
        }
        // Compute smooth vertex normals
        let nr = rings.len();
        for r in 0..nr {
            for s in 0..=segs {
                let p = pts[r * (segs + 1) + s];
                let s_prev = if s == 0 { segs - 1 } else { s - 1 };
                let s_next = if s >= segs { 1 } else { s + 1 };
                let dp_s = pts[r * (segs + 1) + s_next] - pts[r * (segs + 1) + s_prev];
                let r_prev = r.saturating_sub(1);
                let r_next = (r + 1).min(nr - 1);
                let dp_r = pts[r_next * (segs + 1) + s] - pts[r_prev * (segs + 1) + s];
                let mut n = dp_s.cross(dp_r).try_normalize().unwrap_or(Vec3::Y);
                if n.dot(Vec3::new(p.x - offset_x, p.y - rings[r].1, 0.0)) < 0.0 {
                    n = -n;
                }
                self.v.extend_from_slice(&[p.x, p.y, p.z, n.x, n.y, n.z, col.x, col.y, col.z, rough, metal]);
            }
        }
        for r in 0..(nr as u32 - 1) {
            for s in 0..(segs as u32) {
                let a = base + r * stride + s;
                let b = a + 1;
                let c = a + stride;
                let d = c + 1;
                self.i.extend_from_slice(&[a, b, c, b, d, c]);
            }
        }
    }
}

#[inline]
fn srgb(r: f32, g: f32, b: f32) -> Vec3 {
    Vec3::new(r.powf(2.2), g.powf(2.2), b.powf(2.2))
}

pub fn build_bengal_jet_mesh() -> MeshData {
    let mut b = MeshBuilder::new();
    // Forward is -Z, Aft nozzles are at +Z! True linear-light PBR albedos:
    let slate = srgb(0.46, 0.52, 0.60);
    let dark_nose = srgb(0.17, 0.19, 0.24);
    let titanium = srgb(0.24, 0.26, 0.31);
    let gold_canopy = srgb(0.82, 0.66, 0.28);
    let baf_green = srgb(0.04, 0.46, 0.26);
    let baf_red = srgb(0.88, 0.15, 0.17);
    let missile_white = srgb(0.90, 0.92, 0.95);

    // Chined stealth radome nose (-8.4m .. -4.6m)
    b.push_loft(
        &[
            (-8.45, -0.05, 0.02, 0.02),
            (-7.30, -0.03, 0.28, 0.22),
            (-5.90, 0.01, 0.56, 0.42),
            (-4.60, 0.04, 0.78, 0.56),
        ],
        0.0,
        16,
        dark_nose,
        0.34,
        0.45,
        0.82,
    );

    // Blended main tactical fuselage (-4.6m .. +4.8m) — glossy metallic IBL airframe!
    b.push_loft(
        &[
            (-4.60, 0.04, 0.78, 0.56),
            (-2.40, 0.08, 1.05, 0.68),
            (0.20, 0.10, 1.24, 0.70),
            (2.80, 0.08, 1.18, 0.62),
            (4.85, 0.06, 0.92, 0.48),
        ],
        0.0,
        18,
        slate,
        0.24,
        0.82,
        0.72,
    );

    // Twin engine nacelles & variable-iris titanium exhaust nozzles (+0.5m .. +5.95m)
    for side in [-0.62f32, 0.62f32] {
        b.push_loft(
            &[
                (0.40, 0.02, 0.44, 0.40),
                (2.80, 0.03, 0.52, 0.48),
                (4.85, 0.04, 0.49, 0.46),
                (5.88, 0.04, 0.40, 0.40),
                (5.96, 0.04, 0.34, 0.34),
            ],
            side,
            14,
            titanium,
            0.28,
            0.90,
            1.0,
        );
    }

    // Gold-tinted Fighter Bubble Canopy (-4.9m .. -1.1m) — mirror-like IBL sky reflection!
    b.push_loft(
        &[
            (-4.95, 0.36, 0.08, 0.06),
            (-4.05, 0.54, 0.38, 0.34),
            (-2.85, 0.62, 0.42, 0.40),
            (-1.55, 0.52, 0.32, 0.28),
            (-0.85, 0.40, 0.12, 0.10),
        ],
        0.0,
        14,
        gold_canopy,
        0.07,
        0.95,
        0.35,
    );

    // Cropped Delta Main Wings + Leading-Edge Root Extensions (LERX) + Canted Twin Vertical Tails
    for side in [-1.0f32, 1.0f32] {
        // LERX Strake
        b.push_airfoil(
            Vec3::new(side * 0.72, 0.10, -4.15),
            Vec3::new(side * 1.12, 0.12, -1.20),
            Vec3::new(side * 1.65, 0.11, -1.45),
            Vec3::new(side * 1.55, 0.11, -0.60),
            0.10,
            slate * 1.05,
            0.24,
            0.84,
        );
        // Main swept delta wing (span = ±5.35m)
        b.push_airfoil(
            Vec3::new(side * 1.10, 0.08, -1.35),
            Vec3::new(side * 1.12, 0.06, 3.15),
            Vec3::new(side * 5.32, 0.02, 1.85),
            Vec3::new(side * 5.32, 0.02, 3.35),
            0.17,
            slate,
            0.23,
            0.84,
        );
        // BAF Green-Red Wing Roundel Insignia on upper wing!
        let rx = side * 3.05;
        b.push_quad(
            Vec3::new(rx - 0.42, 0.125, 1.25),
            Vec3::new(rx + 0.42, 0.125, 1.25),
            Vec3::new(rx + 0.42, 0.125, 2.09),
            Vec3::new(rx - 0.42, 0.125, 2.09),
            baf_green,
            0.35,
            0.3,
        );
        b.push_quad(
            Vec3::new(rx - 0.21, 0.132, 1.46),
            Vec3::new(rx + 0.21, 0.132, 1.46),
            Vec3::new(rx + 0.21, 0.132, 1.88),
            Vec3::new(rx - 0.21, 0.132, 1.88),
            baf_red,
            0.35,
            0.3,
        );

        // Horizontal all-moving stabilator
        b.push_airfoil(
            Vec3::new(side * 1.02, 0.05, 3.55),
            Vec3::new(side * 0.95, 0.05, 5.45),
            Vec3::new(side * 3.15, -0.02, 4.75),
            Vec3::new(side * 2.95, -0.02, 5.75),
            0.11,
            titanium * 1.4,
            0.26,
            0.85,
        );

        // Canted Twin Vertical Tail Fin (canted outward 22 degrees!)
        b.push_airfoil(
            Vec3::new(side * 0.88, 0.34, 2.55),
            Vec3::new(side * 0.86, 0.32, 5.25),
            Vec3::new(side * 1.66, 2.28, 4.25),
            Vec3::new(side * 1.62, 2.24, 5.48),
            0.12,
            slate * 0.92,
            0.25,
            0.82,
        );

        // Wingtip Launch Rail + Air-to-Air Missile
        b.push_loft(
            &[
                (0.55, 0.02, 0.02, 0.02),
                (0.95, 0.02, 0.085, 0.085),
                (3.45, 0.02, 0.085, 0.085),
                (3.60, 0.02, 0.06, 0.06),
            ],
            side * 5.42,
            8,
            missile_white,
            0.25,
            0.65,
            1.0,
        );

        // Aviation Navigation Strobe Light on Wingtip (Port Left = Ruby Red, Starboard Right = Emerald Green!)
        let nav_col = if side < 0.0 {
            Vec3::new(1.0, 0.12, 0.08)
        } else {
            Vec3::new(0.08, 1.0, 0.36)
        };
        let wx = side * 5.36;
        b.push_quad(
            Vec3::new(wx - 0.06, 0.07, 1.82),
            Vec3::new(wx + 0.06, 0.07, 1.82),
            Vec3::new(wx + 0.06, 0.07, 2.04),
            Vec3::new(wx - 0.06, 0.07, 2.04),
            nav_col,
            -2.6, // HDR emissive!
            0.0,
        );
    }

    // Recessed glowing orange-amber turbine flameholder iris inside both twin exhaust nozzles!
    for side in [-0.62f32, 0.62f32] {
        // Dark soot interior sleeve + bright glowing amber-orange flameholder core disc at z = +5.86m
        let segs = 14usize;
        let center_idx = (b.v.len() / 11) as u32;
        b.v.extend_from_slice(&[side, 0.04, 5.84, 0.0, 0.0, 1.0, 1.0, 0.62, 0.18, -3.2, 0.0]);
        for s in 0..=segs {
            let a = (s as f32 / segs as f32) * TAU;
            let px = side + a.cos() * 0.31;
            let py = 0.04 + a.sin() * 0.31;
            b.v.extend_from_slice(&[px, py, 5.90, 0.0, 0.0, 1.0, 0.92, 0.28, 0.05, -1.7, 0.0]);
        }
        for s in 0..(segs as u32) {
            b.i.extend_from_slice(&[center_idx, center_idx + 1 + s, center_idx + 2 + s]);
        }
    }

    MeshData {
        vertices: b.v,
        indices: b.i,
    }
}

pub fn build_bush_stol_mesh() -> MeshData {
    let mut b = MeshBuilder::new();
    let cream = Vec3::new(0.94, 0.91, 0.83);
    let crimson = Vec3::new(0.78, 0.14, 0.16);
    let navy = Vec3::new(0.11, 0.22, 0.36);
    let glass = Vec3::new(0.20, 0.34, 0.46);
    let alum = Vec3::new(0.68, 0.72, 0.76);

    // Cabin & tailcone (-3.2m .. +4.1m)
    b.push_loft(
        &[
            (-3.35, 0.05, 0.12, 0.12),
            (-3.00, 0.08, 0.48, 0.46),
            (-1.60, 0.16, 0.66, 0.68),
            (0.35, 0.18, 0.64, 0.66),
            (2.40, 0.15, 0.34, 0.36),
            (4.15, 0.18, 0.12, 0.16),
        ],
        0.0,
        14,
        cream,
        0.30,
        0.35,
        0.85,
    );
    // Windshield glass
    b.push_loft(
        &[
            (-2.15, 0.46, 0.42, 0.22),
            (-1.35, 0.66, 0.56, 0.34),
            (-0.15, 0.68, 0.54, 0.30),
        ],
        0.0,
        10,
        glass,
        0.08,
        0.90,
        0.5,
    );

    // High STOL Main Wing (span ±5.75m, y = 0.86m) + crimson wingtips + struts + twin amphibious floats
    b.push_airfoil(
        Vec3::new(-5.75, 0.92, -1.15),
        Vec3::new(-5.75, 0.90, 0.42),
        Vec3::new(5.75, 0.92, -1.15),
        Vec3::new(5.75, 0.90, 0.42),
        0.20,
        cream,
        0.28,
        0.35,
    );
    for side in [-1.0f32, 1.0f32] {
        // Crimson wingtip accent
        b.push_airfoil(
            Vec3::new(side * 4.55, 0.93, -1.16),
            Vec3::new(side * 4.55, 0.91, 0.43),
            Vec3::new(side * 5.78, 0.94, -1.10),
            Vec3::new(side * 5.78, 0.92, 0.38),
            0.21,
            crimson,
            0.26,
            0.40,
        );
        // Diagonal wing lift strut
        b.push_airfoil(
            Vec3::new(side * 0.58, -0.22, -0.45),
            Vec3::new(side * 0.58, -0.22, -0.28),
            Vec3::new(side * 3.25, 0.88, -0.45),
            Vec3::new(side * 3.25, 0.88, -0.28),
            0.06,
            navy,
            0.35,
            0.65,
        );
        // Amphibious float pontoon (y = -1.08m)
        b.push_loft(
            &[
                (-3.30, -1.05, 0.05, 0.05),
                (-2.35, -1.04, 0.28, 0.26),
                (0.25, -1.05, 0.30, 0.28),
                (2.35, -1.08, 0.14, 0.16),
            ],
            side * 1.18,
            10,
            alum,
            0.26,
            0.80,
            0.75,
        );
        // Float strut
        b.push_airfoil(
            Vec3::new(side * 0.48, -0.24, -0.85),
            Vec3::new(side * 0.48, -0.24, 0.65),
            Vec3::new(side * 1.15, -0.96, -0.85),
            Vec3::new(side * 1.15, -0.96, 0.65),
            0.05,
            navy,
            0.35,
            0.6,
        );
    }

    // Tail stabilizer & crimson rudder
    b.push_airfoil(
        Vec3::new(-1.95, 0.28, 3.35),
        Vec3::new(-1.85, 0.28, 4.25),
        Vec3::new(1.95, 0.28, 3.35),
        Vec3::new(1.85, 0.28, 4.25),
        0.10,
        crimson,
        0.28,
        0.35,
    );
    b.push_airfoil(
        Vec3::new(0.0, 0.22, 3.05),
        Vec3::new(0.0, 0.22, 4.28),
        Vec3::new(0.0, 1.65, 3.65),
        Vec3::new(0.0, 1.62, 4.32),
        0.11,
        crimson,
        0.28,
        0.35,
    );

    MeshData {
        vertices: b.v,
        indices: b.i,
    }
}

// ============================================================================
// 8/12 Shock Diamonds + 9/12 Transonic Mach-1 Prandtl-Glauert Vapor Cone Mesh
// Vertex layout: [px, py, pz, u, v, kind] (6 floats/vertex; kind: 0=afterburner plume, 1=vapor cone)
// ============================================================================
pub fn build_jet_vfx_mesh() -> MeshData {
    let mut v = Vec::new();
    let mut idx = Vec::new();

    // Twin crossed volumetric shock-diamond plumes behind left (-0.62) & right (+0.62) nozzles (z = +5.90 .. +12.8)
    for &nx in &[-0.62f32, 0.62f32] {
        for &ang in &[0.0f32, std::f32::consts::FRAC_PI_4, std::f32::consts::FRAC_PI_2, 2.3561945f32] {
            let base = (v.len() / 6) as u32;
            let dx = ang.cos() * 0.36;
            let dy = ang.sin() * 0.36;
            let z0 = 5.90f32;
            let z1 = 12.80f32;
            let cy = 0.04f32;
            v.extend_from_slice(&[
                nx - dx, cy - dy, z0, 0.0, 0.0, 0.0,
                nx + dx, cy + dy, z0, 1.0, 0.0, 0.0,
                nx + dx * 1.12, cy + dy * 1.12, z1, 1.0, 1.0, 0.0,
                nx - dx * 1.12, cy - dy * 1.12, z1, 0.0, 1.0, 0.0,
            ]);
            idx.extend_from_slice(&[base, base + 1, base + 2, base, base + 2, base + 3]);
        }
    }

    // 9/12 Mach-1 Transonic Prandtl-Glauert Vapor Cone (3D swept shock condensation skirt around wings!)
    // Concentric double-layered shock cone from z = -1.2m (apex) flaring out to z = +3.6m (radius 5.8m)
    for &(z_apex, z_skirt, r_apex, r_skirt) in &[(-1.35f32, 3.65f32, 0.95f32, 5.95f32), (-0.55f32, 2.95f32, 1.15f32, 4.45f32)] {
        let segs = 28usize;
        let rings = 6usize;
        let base = (v.len() / 6) as u32;
        let stride = (segs + 1) as u32;
        for r in 0..=rings {
            let t = r as f32 / rings as f32;
            let z = z_apex + (z_skirt - z_apex) * t;
            let rad = r_apex + (r_skirt - r_apex) * t.powf(0.88);
            for s in 0..=segs {
                let u = s as f32 / segs as f32;
                let a = u * TAU;
                // Slightly flattened oval matching delta-wing shock pressure field!
                let px = a.cos() * rad;
                let py = 0.08 + a.sin() * rad * 0.62;
                v.extend_from_slice(&[px, py, z, u, t, 1.0]);
            }
        }
        for r in 0..(rings as u32) {
            for s in 0..(segs as u32) {
                let a = base + r * stride + s;
                let b = a + 1;
                let c = a + stride;
                let d = c + 1;
                idx.extend_from_slice(&[a, b, c, b, d, c]);
            }
        }
    }

    MeshData {
        vertices: v,
        indices: idx,
    }
}

// Build dynamic ribbon vertices for 7/12 Wingtip Vortices from recorded samples
// Vertex layout: [px, py, pz, u_side, age, alpha] (6 floats/vertex, triangle list)
pub fn build_vortex_ribbon_vertices(
    samples: &[crate::flight::VortexSample],
    out_verts: &mut Vec<f32>,
) -> i32 {
    out_verts.clear();
    let n = samples.len();
    if n < 2 {
        return 0;
    }

    let mut tri_verts = 0i32;
    for wing in 0..2 {
        for i in 0..(n - 1) {
            let s0 = &samples[i];
            let s1 = &samples[i + 1];
            if s0.strength < 0.02 && s1.strength < 0.02 {
                continue;
            }
            let age0 = 1.0 - (i as f32 / (n - 1) as f32); // 0 = newest at wingtip, 1 = oldest tail
            let age1 = 1.0 - ((i + 1) as f32 / (n - 1) as f32);
            let p0 = if wing == 0 { s0.left } else { s0.right };
            let p1 = if wing == 0 { s1.left } else { s1.right };

            // Vortex core starts razor-thin (0.09m) at wingtip and expands slightly as it dissipates
            let w0 = 0.09 + age0 * 0.34;
            let w1 = 0.09 + age1 * 0.34;
            let a0 = s0.strength * (1.0 - age0).powf(1.35);
            let a1 = s1.strength * (1.0 - age1).powf(1.35);

            // Two crossed perpendicular ribbons (horizontal + vertical) so vortex is visible at any roll angle!
            let ax0 = s0.right_axis;
            let ax1 = s1.right_axis;
            let seg_dir = (p1 - p0).try_normalize().unwrap_or(Vec3::NEG_Z);
            let up0 = seg_dir.cross(ax0).try_normalize().unwrap_or(Vec3::Y);
            let up1 = seg_dir.cross(ax1).try_normalize().unwrap_or(Vec3::Y);

            for (off0, off1) in [(ax0 * w0, ax1 * w1), (up0 * w0, up1 * w1)] {
                let q0 = p0 - off0;
                let q1 = p0 + off0;
                let q2 = p1 + off1;
                let q3 = p1 - off1;
                for (pt, u, age, al) in [
                    (q0, 0.0, age0, a0),
                    (q1, 1.0, age0, a0),
                    (q2, 1.0, age1, a1),
                    (q0, 0.0, age0, a0),
                    (q2, 1.0, age1, a1),
                    (q3, 0.0, age1, a1),
                ] {
                    out_verts.extend_from_slice(&[pt.x, pt.y, pt.z, u, age, al]);
                    tri_verts += 1;
                }
            }
        }
    }
    tri_verts
}

pub fn make_procedural_noise_rgba8(size: usize) -> Vec<u8> {
    let mut data = vec![0u8; size * size * 4];
    for j in 0..size {
        let v = j as f32 / size as f32;
        for i in 0..size {
            let u = i as f32 / size as f32;
            // Periodic tileable multi-octave noise across 3 channels
            let tile = |freq: i32, seed: i32| -> f32 {
                let x = u * freq as f32;
                let y = v * freq as f32;
                let xi = x.floor() as i32;
                let yi = y.floor() as i32;
                let xf = x - xi as f32;
                let yf = y - yi as f32;
                let sx = xf * xf * (3.0 - 2.0 * xf);
                let sy = yf * yf * (3.0 - 2.0 * yf);
                let h = |px: i32, py: i32| -> f32 {
                    let wx = px.rem_euclid(freq) + seed * 37;
                    let wy = py.rem_euclid(freq) + seed * 91;
                    let mut n = wx.wrapping_mul(374761393) ^ wy.wrapping_mul(668265263);
                    n = (n ^ (n >> 13)).wrapping_mul(1274126177);
                    ((n ^ (n >> 16)) as u32 & 0xffff) as f32 / 65535.0
                };
                let a = h(xi, yi);
                let b = h(xi + 1, yi);
                let c = h(xi, yi + 1);
                let d = h(xi + 1, yi + 1);
                a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
            };
            let r = tile(4, 1) * 0.55 + tile(8, 2) * 0.30 + tile(16, 3) * 0.15;
            let g = tile(8, 5) * 0.50 + tile(16, 6) * 0.32 + tile(32, 7) * 0.18;
            let b = tile(16, 9) * 0.52 + tile(32, 10) * 0.30 + tile(64, 11) * 0.18;
            let k = (j * size + i) * 4;
            data[k] = (r.clamp(0.0, 1.0) * 255.0) as u8;
            data[k + 1] = (g.clamp(0.0, 1.0) * 255.0) as u8;
            data[k + 2] = (b.clamp(0.0, 1.0) * 255.0) as u8;
            data[k + 3] = 255;
        }
    }
    data
}
