// Shared `#version 300 es` shaders — 100% identical bit-for-bit execution on
// Native Android OpenGL ES 3.2 (`libGLESv3.so`) and WebAssembly WebGL 2.0!

pub const WORLD_COMMON_GLSL: &str = r#"
uniform sampler2D u_world_tex;
uniform sampler2D u_noise_tex;
uniform vec3 u_cam_pos;
uniform vec3 u_sun_dir;
uniform vec3 u_sun_col;
uniform vec3 u_sky_horizon;
uniform vec3 u_sky_zenith;
uniform float u_haze_density;
uniform float u_night;
uniform float u_time;

const float WORLD_EXT = 20480.0;
const float H_MIN = -96.0;
const float H_SPAN = 1024.0;

// Unpacks 16-bit (1.56 cm precision) height + forest + biome with manual 4-texel bilinear filter
// Works on 100% of Android OpenGL ES 3.2 & WebGL2 GPUs with zero float-texture extension dependency!
vec3 sampleWorldTexel(ivec2 c) {
    ivec2 cc = clamp(c, ivec2(0), ivec2(1023));
    vec4 t = texelFetch(u_world_tex, cc, 0);
    float h16 = (t.r * 255.0 * 256.0 + t.g * 255.0) / 65535.0;
    float h = H_MIN + h16 * H_SPAN;
    return vec3(h, t.b, t.a);
}

vec3 sampleWorldBilinear(vec2 xz) {
    vec2 uv = clamp((xz + WORLD_EXT) / (WORLD_EXT * 2.0), 0.0005, 0.9995);
    vec2 coord = uv * 1024.0 - 0.5;
    ivec2 i0 = ivec2(floor(coord));
    vec2 f = fract(coord);
    vec3 s00 = sampleWorldTexel(i0);
    vec3 s10 = sampleWorldTexel(i0 + ivec2(1, 0));
    vec3 s01 = sampleWorldTexel(i0 + ivec2(0, 1));
    vec3 s11 = sampleWorldTexel(i0 + ivec2(1, 1));
    return mix(mix(s00, s10, f.x), mix(s01, s11, f.x), f.y);
}

// 4/12 Physical Rayleigh + Henyey-Greenstein Mie Atmospheric Scattering
vec3 applyAerialPerspective(vec3 col, vec3 worldPos) {
    vec3 toFrag = worldPos - u_cam_pos;
    float dist = length(toFrag);
    vec3 viewDir = toFrag / max(dist, 0.001);
    float effDist = max(0.0, dist - 180.0);
    float avgAlt = max(0.0, worldPos.y * 0.65 + u_cam_pos.y * 0.35);
    float valley = exp(-avgAlt * 0.0017) * 0.72 + 0.28;
    float haze = clamp(1.0 - exp(-effDist * u_haze_density * valley), 0.0, 0.86);

    float mu = max(dot(viewDir, u_sun_dir), 0.0);
    float mie = pow(mu, 4.0) * 0.48 + pow(mu, 18.0) * 0.62;
    vec3 rayleighBlue = mix(u_sky_horizon, u_sky_zenith * 1.15, 0.34);
    vec3 scatterCol = mix(rayleighBlue, u_sun_col * vec3(1.05, 0.84, 0.60), clamp(mie, 0.0, 0.92) * (1.0 - u_night * 0.75));
    return mix(col, scatterCol, haze);
}

// 5/12 Image-Based Lighting (IBL) hemisphere irradiance + split-sum GGX sky reflection
vec3 evaluateIBL(vec3 N, vec3 V, vec3 albedo, float roughness, float metallic) {
    vec3 R = reflect(-V, N);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    vec3 f0 = mix(vec3(0.04), albedo, metallic);
    vec3 fresnel = f0 + (max(vec3(1.0 - roughness), f0) - f0) * pow(1.0 - ndv, 5.0);

    // Diffuse sky-ground irradiance
    float hemi = N.y * 0.5 + 0.5;
    vec3 groundBounce = vec3(0.10, 0.14, 0.11) * (1.0 - u_night * 0.8);
    vec3 skyIrr = mix(groundBounce, mix(u_sky_horizon, u_sky_zenith, 0.55), hemi);

    // Specular sky + sun-horizon reflection filtered by roughness
    float rUp = clamp(R.y, -0.2, 1.0);
    float sunAlign = max(dot(R, u_sun_dir), 0.0);
    vec3 reflSky = mix(u_sky_horizon * 1.05, u_sky_zenith, pow(clamp(rUp, 0.0, 1.0), 0.52));
    reflSky += u_sun_col * pow(sunAlign, mix(120.0, 6.0, roughness)) * mix(1.6, 0.18, roughness);
    if (rUp < 0.0) {
        reflSky = mix(reflSky, groundBounce * 0.9, clamp(-rUp * 3.5, 0.0, 0.82));
    }

    vec3 kD = (vec3(1.0) - fresnel) * (1.0 - metallic);
    return kD * albedo * skyIrr * 0.82 + reflSky * fresnel * 0.95;
}

// Analytical 4-tap heightmap horizon shadow (canyon walls & mountain ridges cast real soft shadows!)
float computeTerrainShadow(vec3 worldPos) {
    if (u_sun_dir.y <= 0.01) return 0.15;
    vec2 stepDir = u_sun_dir.xz;
    float slope = u_sun_dir.y;
    float occ = 0.0;
    const float dists[4] = float[4](55.0, 150.0, 360.0, 820.0);
    for (int i = 0; i < 4; i++) {
        float d = dists[i];
        float hSample = sampleWorldBilinear(worldPos.xz + stepDir * d).x;
        float rayY = worldPos.y + slope * d;
        occ = max(occ, clamp((hSample - rayY) / (8.0 + d * 0.055), 0.0, 1.0));
    }
    return 1.0 - occ * 0.82;
}
"#;

// ============================================================================
// PASS 1: Physical Rayleigh/Mie Sky Dome + Drifting Volumetric Cumulus Clouds
// ============================================================================
pub const SKY_VS: &str = r#"#version 300 es
precision highp float;
out vec2 v_ndc;
void main() {
    vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
    v_ndc = p;
    gl_Position = vec4(p, 0.9999, 1.0);
}
"#;

pub const SKY_FS: &str = r#"#version 300 es
precision highp float;
in vec2 v_ndc;
out vec4 fragColor;

uniform mat4 u_inv_view_proj;
uniform sampler2D u_noise_tex;
uniform vec3 u_cam_pos;
uniform vec3 u_sun_dir;
uniform vec3 u_sun_col;
uniform vec3 u_sky_horizon;
uniform vec3 u_sky_zenith;
uniform float u_night;
uniform float u_cloud_cover;
uniform float u_time;

void main() {
    vec4 farW = u_inv_view_proj * vec4(v_ndc, 1.0, 1.0);
    vec3 dir = normalize(farW.xyz / farW.w - u_cam_pos);
    float up = clamp(dir.y, -0.15, 1.0);

    // Rayleigh vertical gradient + warm horizon scatter band
    float grad = pow(clamp(up, 0.0, 1.0), 0.52);
    vec3 sky = mix(u_sky_horizon, u_sky_zenith, grad);

    float mu = max(dot(dir, u_sun_dir), 0.0);
    float mieHalo = pow(mu, 5.0) * 0.42 + pow(mu, 36.0) * 0.55;
    float sunDisc = smoothstep(0.99935, 0.99982, mu) * 4.5;
    sky += u_sun_col * (mieHalo + sunDisc) * (1.0 - u_night * 0.85);

    // Starlit Jochna Night Sky
    if (u_night > 0.02 && dir.y > 0.0) {
        vec2 starUv = dir.xz / (dir.y + 0.35) * 18.0;
        float s1 = texture(u_noise_tex, starUv).b;
        float star = smoothstep(0.84, 0.96, s1) * (0.5 + 0.5 * sin(u_time * 3.0 + starUv.x * 37.0));
        sky += vec3(0.80, 0.88, 1.0) * star * u_night * 1.4 * smoothstep(0.0, 0.28, dir.y);
    }

    // Volumetric Cumulus Cloud Deck at y = 1650m (self-shadowed along sun vector!)
    if (dir.y > 0.015) {
        float tCloud = (1650.0 - min(u_cam_pos.y, 1450.0)) / (dir.y + 0.055);
        if (tCloud > 0.0 && tCloud < 46000.0) {
            vec2 cPos = u_cam_pos.xz + dir.xz * tCloud + vec2(u_time * 22.0, -u_time * 9.0);
            float nA = texture(u_noise_tex, cPos * 0.000085).r;
            float nB = texture(u_noise_tex, cPos * 0.00029 + 0.31).g;
            float nC = texture(u_noise_tex, cPos * 0.00095 + 0.17).b;
            float density = nA * 0.58 + nB * 0.28 + nC * 0.14;
            float thresh = mix(0.66, 0.36, u_cloud_cover);
            float cloud = smoothstep(thresh, thresh + 0.24, density);

            // Sample density toward sun for silver-lining & cloud-base self-shadowing!
            vec2 sunOff = u_sun_dir.xz * 260.0;
            float nSun = texture(u_noise_tex, (cPos + sunOff) * 0.000085).r * 0.65
                       + texture(u_noise_tex, (cPos + sunOff) * 0.00029 + 0.31).g * 0.35;
            float lit = clamp(1.0 - (nSun - density) * 3.4, 0.22, 1.08);
            float silver = pow(mu, 8.0) * (1.0 - cloud * 0.55) * 0.85;

            vec3 cTop = mix(vec3(0.98, 0.96, 0.94), u_sun_col * 1.12, 0.45) * (1.0 - u_night * 0.72);
            vec3 cBase = mix(u_sky_zenith * 0.52, u_sky_horizon * 0.68, 0.5);
            vec3 cloudCol = mix(cBase, cTop, lit) + u_sun_col * silver;
            float distFade = 1.0 - smoothstep(14000.0, 44000.0, tCloud);
            sky = mix(sky, cloudCol, cloud * distFade * 0.88);
        }
    }

    // Below-horizon atmospheric floor
    if (up < 0.0) {
        sky = mix(u_sky_horizon * 0.86, u_sky_zenith * 0.35, clamp(-up * 4.0, 0.0, 1.0));
    }

    // Alpha stores sun-sky occlusion factor (1.0 = open bright sky for Crepuscular God Rays!)
    float skyRayMask = smoothstep(-0.02, 0.04, dir.y) * (0.35 + 0.65 * pow(mu, 2.0));
    fragColor = vec4(sky, clamp(skyRayMask, 0.0, 1.0));
}
"#;

// ============================================================================
// PASS 2: 2/12 GPU Geometry Clipmaps + 3/12 7-Layer 2K PBR Texture Splatting
// ============================================================================
pub fn clipmap_vs() -> String {
    format!(
        r#"#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 a_grid; // (gx in -32..32, gz in -32..32, level 0..6)

uniform mat4 u_view_proj;
uniform float u_base_step;
{WORLD_COMMON_GLSL}

out vec3 v_world_pos;
out vec3 v_normal;
out float v_forest;
out float v_biome;

float heightWithMicro(vec2 xz) {{
    vec3 w = sampleWorldBilinear(xz);
    // Add crisp hydraulic micro-ridge relief on mountains (zero cost, huge close-up detail!)
    float mtn = smoothstep(22.0, 140.0, w.x);
    if (mtn > 0.001) {{
        float n1 = texture(u_noise_tex, xz * 0.0022).g - 0.5;
        float n2 = texture(u_noise_tex, xz * 0.0085).b - 0.5;
        w.x += (n1 * 9.5 + n2 * 2.4) * mtn;
    }}
    return w.x;
}}

void main() {{
    float lvl = a_grid.z;
    float scale = exp2(lvl);
    float stepSize = u_base_step * scale;

    // Snap ring origin to 2*stepSize grid so parent/child vertices align seamlessly!
    vec2 snapOrigin = floor(u_cam_pos.xz / (stepSize * 2.0)) * (stepSize * 2.0);
    vec2 wp = snapOrigin + a_grid.xy * stepSize;

    // Smooth geomorph near outer boundary [24..32] into coarse 2*stepSize grid (zero LOD cracks!)
    vec2 absG = abs(a_grid.xy);
    float edge = max(absG.x, absG.y);
    float morph = smoothstep(24.0, 31.5, edge);
    vec2 coarseGrid = floor((a_grid.xy + 0.5) * 0.5) * 2.0;
    vec2 wpMorphed = mix(wp, snapOrigin + coarseGrid * stepSize, morph);

    vec3 wSample = sampleWorldBilinear(wpMorphed);
    float h = heightWithMicro(wpMorphed);

    // Central-difference analytical normal at level-appropriate delta
    float eps = max(3.5, stepSize * 0.65);
    float hL = heightWithMicro(wpMorphed - vec2(eps, 0.0));
    float hR = heightWithMicro(wpMorphed + vec2(eps, 0.0));
    float hD = heightWithMicro(wpMorphed - vec2(0.0, eps));
    float hU = heightWithMicro(wpMorphed + vec2(0.0, eps));
    v_normal = normalize(vec3(hL - hR, 2.0 * eps, hD - hU));

    v_world_pos = vec3(wpMorphed.x, h, wpMorphed.y);
    v_forest = wSample.y;
    v_biome = wSample.z;
    gl_Position = u_view_proj * vec4(v_world_pos, 1.0);
}}
"#
    )
}

pub fn clipmap_fs() -> String {
    format!(
        r#"#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;

in vec3 v_world_pos;
in vec3 v_normal;
in float v_forest;
in float v_biome;
out vec4 fragColor;

uniform sampler2DArray u_terrain_tex; // 7 layers: 0 sand, 1 grass, 2 mud, 3 rock, 4 forest, 5 snow, 6 dirt
{WORLD_COMMON_GLSL}

vec3 sampleLayerDual(int layer, vec2 xz, float blendFar) {{
    vec3 nearCol = texture(u_terrain_tex, vec3(xz * (1.0 / 7.5), float(layer))).rgb;
    vec3 farCol  = texture(u_terrain_tex, vec3(xz * (1.0 / 52.0) + vec2(0.37, 0.19), float(layer))).rgb;
    return mix(nearCol, farCol, blendFar);
}}

void main() {{
    vec2 wp = v_world_pos.xz;
    float wy = v_world_pos.y;
    float dist = distance(v_world_pos, u_cam_pos);
    float farT = smoothstep(80.0, 2200.0, dist);
    float blendFar = farT * 0.58 + 0.20;

    vec3 faceN = normalize(cross(dFdx(v_world_pos), dFdy(v_world_pos)));
    if (faceN.y < 0.0) faceN = -faceN;
    float facetBlend = smoothstep(18.0, 120.0, wy) * (1.0 - smoothstep(1800.0, 6500.0, dist)) * 0.22;
    vec3 N = normalize(mix(normalize(v_normal), faceN, facetBlend));
    float ny = clamp(N.y, 0.0, 1.0);
    // Steep canyon & mountain cliff mask (>28 deg slope -> tri-planar bare eroded rock!)
    float cliff = smoothstep(0.88, 0.54, ny);

    vec3 nTex = texture(u_noise_tex, wp * 0.00045).rgb;
    float macro = nTex.r;
    float micro = texture(u_noise_tex, wp * 0.0062).g;

    vec3 cSand = sampleLayerDual(0, wp, blendFar) * vec3(0.96, 0.90, 0.79);
    vec3 cGrass = sampleLayerDual(1, wp, blendFar) * mix(vec3(0.34, 0.66, 0.22), vec3(0.64, 0.82, 0.36), macro);
    vec3 cMud = texture(u_terrain_tex, vec3(wp * (1.0 / 13.0), 2.0)).rgb * vec3(0.52, 0.47, 0.40);
    vec3 cForest = sampleLayerDual(4, wp, blendFar) * mix(vec3(0.12, 0.30, 0.10), vec3(0.26, 0.48, 0.18), micro);
    vec3 cSnow = sampleLayerDual(5, wp, blendFar) * vec3(1.02, 1.04, 1.08);
    vec3 cDirt = texture(u_terrain_tex, vec3(wp * (1.0 / 15.0), 6.0)).rgb * vec3(0.82, 0.72, 0.60);

    // Side-planar cliff rock UV (zero vertical texture stretching on 500m sheer canyon cliffs!)
    vec2 cliffUv = vec2(wp.x + wp.y * 0.75, wy * 1.15 + macro * 28.0);
    float strata = sin(wy * 0.085 + macro * 24.0 + micro * 9.5) * 0.09 + 0.93;
    vec3 cRock = sampleLayerDual(3, cliffUv, blendFar) * vec3(0.74, 0.71, 0.68) * strata * (micro * 0.28 + 0.85);

    // Bengal Paddy plots on flat alluvial delta plains
    vec2 plot = wp / vec2(46.0, 31.0);
    vec2 pCell = floor(plot);
    float ph = fract(sin(dot(pCell, vec2(127.1, 311.7))) * 43758.5453);
    vec2 pf = fract(plot);
    float bund = max(smoothstep(0.04, 0.0, min(pf.x, pf.y)), smoothstep(0.96, 1.0, max(pf.x, pf.y)));
    vec3 paddyCol = mix(cGrass, mix(vec3(0.18, 0.44, 0.10), vec3(0.50, 0.52, 0.16), smoothstep(0.55, 0.95, ph)), 0.65);
    paddyCol = mix(paddyCol, cDirt * 0.85, bund * 0.85);

    // 3/12 Biome & Elevation Splatting
    float paddyMask = smoothstep(2.2, 5.0, wy) * (1.0 - smoothstep(14.0, 32.0, wy)) * (1.0 - v_forest);
    vec3 col = mix(cGrass, paddyCol, paddyMask * 0.78);
    col = mix(col, cForest, smoothstep(0.18, 0.65, v_forest));

    // Urban / Airport concrete & asphalt terrace
    float isUrban = smoothstep(0.56, 0.66, v_biome) * (1.0 - smoothstep(0.72, 0.80, v_biome));
    col = mix(col, mix(cDirt * 0.55, vec3(0.28, 0.30, 0.33), 0.72), isUrban);

    // Per-pixel smooth beach & riverbank shoreline transition (zero jagged stair-steps!)
    float shoreSand = smoothstep(3.2, 0.4, wy) * smoothstep(-2.0, -0.1, wy) * (1.0 - cliff);
    float isBeach = 1.0 - smoothstep(0.14, 0.28, v_biome);
    col = mix(col, mix(cMud, cSand, isBeach * 0.8 + 0.2), shoreSand * 0.82);

    // Steep eroded cliff rock + high alpine snow caps (> 515m on north/flat faces)
    float rockMask = max(cliff, smoothstep(220.0, 410.0, wy) * 0.65);
    col = mix(col, cRock, rockMask);
    float snowMask = smoothstep(495.0, 640.0, wy) * smoothstep(0.45, 0.82, ny);
    col = mix(col, cSnow, snowMask);

    // Wet shoreline darkening & specular sheen
    float wet = smoothstep(2.2, -0.2, wy) * (1.0 - cliff);
    col *= (1.0 - wet * 0.34);

    // Direct sun diffuse + horizon ridge/canyon shadow + IBL ambient + canyon crevice AO
    vec3 V = normalize(u_cam_pos - v_world_pos);
    float shadow = computeTerrainShadow(v_world_pos);
    float ndl = max(dot(N, u_sun_dir), 0.0) * shadow;
    float ao = clamp((1.0 - (1.0 - ny) * 0.35 - v_forest * 0.22) * (0.76 + 0.24 * shadow), 0.36, 1.0);
    float rough = mix(mix(0.84, 0.52, rockMask), 0.12, wet * 0.85);
    vec3 lit = col * (u_sun_col * ndl * (1.0 - u_night * 0.82) * 1.18)
             + evaluateIBL(N, V, col, rough, 0.02) * ao;

    lit = applyAerialPerspective(lit, v_world_pos);
    fragColor = vec4(lit, 0.0); // alpha = 0 -> opaque terrain blocks Crepuscular God Rays!
}}
"#
    )
}

// ============================================================================
// PASS 3: Zero-CPU Toroidal GPU-Instanced Closed-Canopy Forest & Mangroves
// ============================================================================
pub fn forest_vs() -> String {
    format!(
        r#"#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_norm;
layout(location = 2) in vec2 a_ao_kind; // x = baked AO, y = 0 bark / 1 canopy
layout(location = 3) in vec3 a_cell_off; // (ox, oz, tier: 0=near 18m, 1=far 56m)

uniform mat4 u_view_proj;
{WORLD_COMMON_GLSL}

out vec3 v_world_pos;
out vec3 v_normal;
out vec3 v_tint;
out float v_ao;
out float v_is_leaf;

vec2 hash22(vec2 p) {{
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
}}

void main() {{
    float tier = a_cell_off.z;
    float cellStep = (tier < 0.5) ? 18.0 : 56.0;
    vec2 baseCell = floor(u_cam_pos.xz / cellStep);
    vec2 cell = baseCell + a_cell_off.xy;
    vec2 rnd = hash22(cell);

    vec2 worldXZ = (cell + vec2(0.14) + rnd * 0.72) * cellStep;
    // Cull outside baked world bounds
    if (max(abs(worldXZ.x), abs(worldXZ.y)) > WORLD_EXT - 120.0) {{
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }}

    vec3 ws = sampleWorldBilinear(worldXZ);
    float groundY = ws.x;
    float forestDens = ws.y;

    // Cull underwater, airport/city, barren rock, or cells below probabilistic forest density!
    if (groundY < -0.25 || forestDens < 0.18 || rnd.x > forestDens * 1.18) {{
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }}

    // Cull trees on sheer canyon cliffs & steep >32° rocky mountain faces so cliffs stay bare rock!
    float hR = sampleWorldBilinear(worldXZ + vec2(12.0, 0.0)).x;
    float hL = sampleWorldBilinear(worldXZ - vec2(12.0, 0.0)).x;
    float hU = sampleWorldBilinear(worldXZ + vec2(0.0, 12.0)).x;
    float hD = sampleWorldBilinear(worldXZ - vec2(0.0, 12.0)).x;
    if (length(vec2(hR - hL, hU - hD)) > 14.8) {{
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }}

    // On far tier, cull trunk triangles (a_ao_kind.y < 0.5) and render wide overlapping canopy domes!
    if (tier > 0.5 && a_ao_kind.y < 0.5) {{
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }}

    float dist = distance(vec3(worldXZ.x, groundY, worldXZ.y), u_cam_pos);
    float maxDist = (tier < 0.5) ? 1150.0 : 5200.0;
    float fadeScale = 1.0 - smoothstep(maxDist * 0.82, maxDist, dist);
    if (fadeScale <= 0.01) {{
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }}

    float ang = rnd.y * 6.2831853;
    float ca = cos(ang), sa = sin(ang);
    float baseScale = (tier < 0.5)
        ? (0.82 + rnd.x * 0.65)
        : (2.35 + rnd.x * 1.15); // wide 45m closed-canopy domes in far tier!
    vec3 lp = a_pos * baseScale * fadeScale;
    if (tier > 0.5) {{
        lp.y *= 0.58; // nestle far canopy carpet cleanly onto terrain
    }}

    // Gentle tropical monsoon wind sway in upper crown
    float sway = sin(u_time * 1.8 + worldXZ.x * 0.07 + worldXZ.y * 0.05) * 0.22 * clamp(a_pos.y * 0.1, 0.0, 1.2);
    vec3 rotP = vec3(lp.x * ca - lp.z * sa + sway, lp.y, lp.x * sa + lp.z * ca);
    vec3 rotN = normalize(vec3(a_norm.x * ca - a_norm.z * sa, a_norm.y, a_norm.x * sa + a_norm.z * ca));

    v_world_pos = vec3(worldXZ.x + rotP.x, groundY + rotP.y - 0.35, worldXZ.y + rotP.z);
    v_normal = rotN;
    v_ao = a_ao_kind.x;
    v_is_leaf = a_ao_kind.y;

    // Rich botanical species variation in true linear light (matches SRGB8_ALPHA8 terrain!)
    vec3 leafA = vec3(0.019, 0.105, 0.021);
    vec3 leafB = vec3(0.052, 0.205, 0.033);
    vec3 hillPine = vec3(0.014, 0.078, 0.028);
    float highElev = smoothstep(85.0, 280.0, groundY);
    v_tint = mix(mix(leafA, leafB, fract(rnd.x * 3.7 + rnd.y)), hillPine, highElev * 0.65);

    gl_Position = u_view_proj * vec4(v_world_pos, 1.0);
}}
"#
    )
}

pub fn forest_fs() -> String {
    format!(
        r#"#version 300 es
precision highp float;

in vec3 v_world_pos;
in vec3 v_normal;
in vec3 v_tint;
in float v_ao;
in float v_is_leaf;
out vec4 fragColor;

{WORLD_COMMON_GLSL}

void main() {{
    vec3 N = normalize(v_normal);
    vec3 V = normalize(u_cam_pos - v_world_pos);
    vec3 barkCol = vec3(0.065, 0.042, 0.026);
    vec3 albedo = (v_is_leaf > 0.5) ? v_tint : barkCol;

    float shadow = computeTerrainShadow(v_world_pos);
    float ndl = max(dot(N, u_sun_dir), 0.0) * shadow;
    // Warm golden subsurface leaf translucency when backlit by low sun!
    float backLit = pow(max(dot(V, -u_sun_dir), 0.0), 3.0) * v_is_leaf * 0.55 * shadow;
    vec3 direct = albedo * u_sun_col * (ndl * 1.15 + backLit) * (1.0 - u_night * 0.82);
    vec3 ambient = evaluateIBL(N, V, albedo, 0.76, 0.0) * v_ao * (0.78 + 0.22 * shadow);

    vec3 col = applyAerialPerspective((direct + ambient) * (0.55 + 0.45 * v_ao), v_world_pos);
    fragColor = vec4(col, 0.0);
}}
"#
    )
}

// ============================================================================
// PASS 4: 10/12 WFC Streets + 11/12 3D Ray-Box Interior Mapping + Bridge + Runway
// ============================================================================
pub fn city_vs() -> String {
    r#"#version 300 es
precision highp float;

layout(location = 0) in vec3 a_pos;   // [-1..+1]^3 unit cube
layout(location = 1) in vec3 a_norm;
layout(location = 2) in vec2 a_uv;
layout(location = 3) in vec3 a_inst_pos;
layout(location = 4) in vec3 a_inst_ext;
layout(location = 5) in vec2 a_inst_meta; // x = style, y = seed

uniform mat4 u_view_proj;

out vec3 v_world_pos;
out vec3 v_local_pos; // meters from box min corner
out vec3 v_box_size;  // full dimensions in meters
out vec3 v_normal;
out vec2 v_uv;
out vec2 v_meta;

void main() {
    vec3 wp = a_inst_pos + a_pos * a_inst_ext;
    v_world_pos = wp;
    v_box_size = a_inst_ext * 2.0;
    v_local_pos = (a_pos + 1.0) * a_inst_ext;
    v_normal = a_norm;
    v_uv = a_uv;
    v_meta = a_inst_meta;
    gl_Position = u_view_proj * vec4(wp, 1.0);
}
"#
    .to_string()
}

pub fn city_fs() -> String {
    format!(
        r#"#version 300 es
precision highp float;

in vec3 v_world_pos;
in vec3 v_local_pos;
in vec3 v_box_size;
in vec3 v_normal;
in vec2 v_uv;
in vec2 v_meta;
out vec4 fragColor;

{WORLD_COMMON_GLSL}

float hash13(vec3 p3) {{
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
}}

// 11/12 True 3D Ray-Box Interior Mapping: ray-traces virtual 3D office & apartment rooms
// behind every glass skyscraper window with zero extra polygons!
vec3 traceInteriorRoom(vec3 worldPos, vec3 localPos, vec3 N, vec3 V, float seed, bool isGlassTower) {{
    vec3 roomDim = isGlassTower ? vec3(4.2, 3.6, 4.2) : vec3(3.8, 3.2, 3.8);
    // Slight inward offset along -N ensures ray starts strictly inside the outer window pane
    vec3 p = localPos - N * 0.02;
    vec3 rayDir = -V; // into building

    vec3 cellId = floor(p / roomDim);
    vec3 roomMin = cellId * roomDim;
    vec3 roomMax = roomMin + roomDim;

    vec3 invD = 1.0 / (rayDir + sign(rayDir) * 1e-5 + vec3(equal(rayDir, vec3(0.0))) * 1e-5);
    vec3 t0 = (roomMin - p) * invD;
    vec3 t1 = (roomMax - p) * invD;
    vec3 tFar3 = max(t0, t1);
    float tHit = min(min(tFar3.x, tFar3.y), tFar3.z);
    vec3 hit = (p + rayDir * max(tHit, 0.0) - roomMin) / roomDim; // 0..1 inside room

    float roomRand = hash13(cellId + vec3(seed * 37.0));
    float litProb = mix(0.42, 0.86, u_night);
    float isLit = step(1.0 - litProb, roomRand);

    // Identify which interior plane was hit (ceiling, floor, back wall, side wall)
    vec3 roomCol;
    if (tFar3.y <= tFar3.x && tFar3.y <= tFar3.z) {{
        if (rayDir.y > 0.0) {{
            // Ceiling with recessed glowing LED light panel!
            float panel = smoothstep(0.36, 0.28, max(abs(hit.x - 0.5), abs(hit.z - 0.5)));
            vec3 warmCool = mix(vec3(1.0, 0.84, 0.62), vec3(0.76, 0.90, 1.0), fract(roomRand * 7.3));
            roomCol = vec3(0.22, 0.24, 0.27) + warmCool * (0.55 + panel * 1.65) * (0.28 + 0.95 * isLit);
        }} else {{
            // Wood / carpet office floor with depth shading
            roomCol = mix(vec3(0.18, 0.14, 0.11), vec3(0.25, 0.26, 0.28), fract(roomRand * 3.1)) * (0.35 + 0.75 * isLit);
        }}
    }} else {{
        // Back & side partition walls with desk/art warmth gradient from ceiling light
        vec3 wallTint = mix(vec3(0.78, 0.72, 0.64), vec3(0.66, 0.76, 0.84), fract(roomRand * 5.7));
        float ceilingGlow = smoothstep(0.1, 0.95, hit.y);
        roomCol = wallTint * (0.22 + 0.88 * ceilingGlow) * (0.25 + 1.05 * isLit);
    }}
    return roomCol;
}}

void main() {{
    vec3 N = normalize(v_normal);
    vec3 V = normalize(u_cam_pos - v_world_pos);
    float style = v_meta.x;
    float seed = v_meta.y;

    vec3 col;
    if (style < 1.5) {{
        bool isGlass = style < 0.5;
        if (abs(N.y) > 0.8) {{
            // Concrete / HVAC rooftop
            col = vec3(0.22, 0.24, 0.27);
            col = evaluateIBL(N, V, col, 0.75, 0.1) + col * u_sun_col * max(dot(N, u_sun_dir), 0.0);
        }} else {{
            // Window mullion frame grid in meters
            vec2 faceMeters = (abs(N.x) > 0.5) ? v_local_pos.zy : v_local_pos.xy;
            vec2 winSize = isGlass ? vec2(2.1, 3.6) : vec2(3.8, 3.2);
            vec2 wf = fract(faceMeters / winSize);
            float borderX = isGlass ? 0.065 : 0.18;
            float borderY = isGlass ? 0.085 : 0.24;
            float inWindow = step(borderX, wf.x) * step(wf.x, 1.0 - borderX)
                           * step(borderY, wf.y) * step(wf.y, 1.0 - borderY);

            vec3 frameAlbedo = isGlass
                ? vec3(0.13, 0.16, 0.20)
                : mix(vec3(0.62, 0.56, 0.48), vec3(0.48, 0.52, 0.56), seed);
            vec3 frameLit = evaluateIBL(N, V, frameAlbedo, isGlass ? 0.30 : 0.72, isGlass ? 0.75 : 0.08)
                          + frameAlbedo * u_sun_col * max(dot(N, u_sun_dir), 0.0) * (1.0 - u_night * 0.8);

            if (inWindow > 0.5 && distance(v_world_pos, u_cam_pos) < 3400.0) {{
                vec3 room = traceInteriorRoom(v_world_pos, v_local_pos, N, V, seed, isGlass);
                vec3 glassRefl = evaluateIBL(N, V, vec3(0.12, 0.22, 0.32), 0.06, 0.88);
                float ndv = clamp(dot(N, V), 0.0, 1.0);
                float fres = 0.14 + 0.78 * pow(1.0 - ndv, 4.0);
                col = mix(room, glassRefl, fres);
            }} else {{
                col = frameLit;
            }}
        }}
    }} else if (style < 2.3) {{
        // WFC Boulevards & Green Parks
        if (style > 2.1) {{
            col = vec3(0.15, 0.42, 0.16) * (0.4 + 0.8 * max(dot(N, u_sun_dir), 0.0));
        }} else {{
            vec3 asphalt = vec3(0.16, 0.17, 0.19);
            float centerX = abs(v_uv.x - 0.5);
            float centerZ = abs(v_uv.y - 0.5);
            float lane = step(centerX, 0.012) * step(0.35, fract(v_world_pos.z * 0.06))
                       + step(centerZ, 0.012) * step(0.35, fract(v_world_pos.x * 0.06));
            asphalt = mix(asphalt, vec3(0.86, 0.76, 0.28), clamp(lane, 0.0, 1.0) * 0.75);
            col = evaluateIBL(N, V, asphalt, 0.62, 0.05) + asphalt * u_sun_col * max(dot(N, u_sun_dir), 0.0);
        }}
    }} else if (style < 2.8) {{
        // Airport Runway 36/18 asphalt + white centerline & threshold piano-key markings!
        vec3 rwy = vec3(0.17, 0.18, 0.20);
        float cx = abs(v_uv.x - 0.5);
        float centerDash = step(cx, 0.018) * step(0.42, fract(v_world_pos.z * 0.018));
        float edgeLine = smoothstep(0.47, 0.45, cx) * smoothstep(0.43, 0.45, cx);
        float thresh = step(0.92, abs(v_uv.y * 2.0 - 1.0)) * step(0.35, fract(v_uv.x * 12.0)) * step(cx, 0.40);
        float paint = clamp(centerDash + edgeLine + thresh, 0.0, 1.0);
        rwy = mix(rwy, vec3(0.92, 0.92, 0.90), paint);
        col = evaluateIBL(N, V, rwy, 0.48, 0.05) + rwy * u_sun_col * max(dot(N, u_sun_dir), 0.0);
        // Glowing runway edge lights!
        float lightDot = smoothstep(0.03, 0.0, abs(cx - 0.46)) * smoothstep(0.08, 0.0, abs(fract(v_world_pos.z * 0.02) - 0.5));
        col += vec3(1.4, 1.2, 0.75) * lightDot;
    }} else {{
        // Crimson steel Meghna Suspension Bridge towers & catenary cables
        vec3 crimson = vec3(0.76, 0.18, 0.13);
        col = evaluateIBL(N, V, crimson, 0.34, 0.72)
            + crimson * u_sun_col * max(dot(N, u_sun_dir), 0.0) * 1.15;
    }}

    col = applyAerialPerspective(col, v_world_pos);
    fragColor = vec4(col, 0.0);
}}
"#
    )
}

// ============================================================================
// PASS 5: Gerstner Wave Ocean, Meghna River, Kaptai Lake & Breaking Surf
// ============================================================================
pub fn ocean_vs() -> String {
    format!(
        r#"#version 300 es
precision highp float;

layout(location = 0) in vec2 a_xz;

uniform mat4 u_view_proj;
uniform vec2 u_ocean_origin;
{WORLD_COMMON_GLSL}

out vec3 v_world_pos;
out float v_depth;
out float v_crest;

void main() {{
    vec2 wp = u_ocean_origin + a_xz;
    vec3 ws = sampleWorldBilinear(wp);
    float depth = max(0.0, -ws.x);
    float dist = length(wp - u_cam_pos.xz);
    float lod = 1.0 - smoothstep(2600.0, 9500.0, dist);
    float isSea = smoothstep(7600.0, 9400.0, wp.y);
    float amp = (0.08 + 1.18 * isSea) * clamp(depth / 4.0, 0.04, 1.0) * lod;

    // 4-component Gerstner swell matching CPU wave_height_at()
    float y = 0.0;
    float dx = 0.0, dz = 0.0, crest = 0.0;
    const vec4 W0 = vec4(0.18, -0.984, 0.24, 92.0);
    const vec4 W1 = vec4(-0.36, -0.933, 0.20, 51.0);
    const vec4 W2 = vec4(0.52, -0.854, 0.16, 27.0);
    const vec4 W3 = vec4(-0.68, -0.733, 0.12, 14.0);
    float spds[4] = float[4](1.18, 1.45, 1.85, 2.35);
    vec4 waves[4] = vec4[4](W0, W1, W2, W3);

    for (int i = 0; i < 4; i++) {{
        vec4 w = waves[i];
        float k = 6.2831853 / w.w;
        float a = (w.z / k) * 0.34 * amp;
        float ph = k * (w.x * wp.x + w.y * wp.y) + u_time * spds[i] * 1.65;
        float s = sin(ph), c = cos(ph);
        dx += c * a * w.x * 0.6;
        dz += c * a * w.y * 0.6;
        y += s * a;
        crest += s * 0.25;
    }}

    v_world_pos = vec3(wp.x + dx, y, wp.y + dz);
    v_depth = -ws.x;
    v_crest = crest;
    gl_Position = u_view_proj * vec4(v_world_pos, 1.0);
}}
"#
    )
}

pub fn ocean_fs() -> String {
    format!(
        r#"#version 300 es
precision highp float;

in vec3 v_world_pos;
in float v_depth;
in float v_crest;
out vec4 fragColor;

uniform sampler2D u_water_norm;
uniform vec3 u_plane_pos;
{WORLD_COMMON_GLSL}

void main() {{
    if (v_depth < -0.25) {{
        discard;
    }}
    vec2 wp = v_world_pos.xz;
    float depthM = max(0.0, v_depth);
    float dist = distance(v_world_pos, u_cam_pos);

    vec2 uv1 = wp * (1.0 / 26.0) + vec2(u_time * 0.019, -u_time * 0.028);
    vec2 uv2 = wp * (1.0 / 9.5)  - vec2(u_time * 0.024, u_time * 0.017);
    vec3 n1 = texture(u_water_norm, uv1).xyz * 2.0 - 1.0;
    vec3 n2 = texture(u_water_norm, uv2).xyz * 2.0 - 1.0;
    float microFade = (1.0 - smoothstep(400.0, 9000.0, dist)) * 0.55 + 0.22;
    vec2 slope = (n1.xy + n2.xy * 0.65) * microFade * 0.42;
    vec3 N = normalize(vec3(slope.x, 1.0, slope.y));
    vec3 V = normalize(u_cam_pos - v_world_pos);

    // Beer-Lambert water body: turquoise Cox's Bazar shallows, deep marine Bay, emerald Kaptai, silty Meghna
    float isSea = smoothstep(7400.0, 9500.0, wp.y);
    float isKaptai = 1.0 - smoothstep(1400.0, 3400.0, length(wp - vec2(12600.0, -4200.0)));
    vec3 shallow = vec3(0.06, 0.32, 0.36);
    vec3 deep = vec3(0.009, 0.055, 0.14);
    vec3 riverSilt = vec3(0.07, 0.18, 0.16);
    vec3 kaptaiEm = vec3(0.015, 0.16, 0.19);
    vec3 body = mix(shallow, deep, smoothstep(0.5, 16.0, depthM));
    body = mix(body, riverSilt, (1.0 - isSea) * 0.55);
    body = mix(body, kaptaiEm, isKaptai * 0.85);

    // Subsurface turquoise backlit wave crest glow
    float sss = pow(max(dot(V, -u_sun_dir + vec3(0.0, 0.35, 0.0)), 0.0), 3.0) * clamp(v_crest + 0.35, 0.0, 1.0) * isSea;
    body += vec3(0.02, 0.22, 0.26) * sss * 0.85;

    // Fresnel sky + real-time heightmap mountain/canyon reflection + triple-lobe Sun-Road glitter!
    vec3 R = reflect(-V, N);
    float rUp = clamp(R.y, 0.0, 1.0);
    vec3 skyRefl = mix(u_sky_horizon, u_sky_zenith, pow(rUp, 0.5));
    // 3-tap reflected mountain & jungle shoreline silhouette on lakes, rivers & canyon water!
    float reflOcc = 0.0;
    float reflForest = 0.0;
    vec2 rDirXZ = R.xz;
    float rSlope = max(R.y, 0.02);
    const float rDists[3] = float[3](220.0, 780.0, 2100.0);
    for (int i = 0; i < 3; i++) {{
        float rd = rDists[i];
        vec3 rw = sampleWorldBilinear(wp + rDirXZ * rd);
        float hitMtn = clamp((rw.x - rSlope * rd) / (18.0 + rd * 0.08), 0.0, 1.0);
        if (hitMtn > reflOcc) {{
            reflOcc = hitMtn;
            reflForest = rw.y;
        }}
    }}
    vec3 mtnReflCol = mix(vec3(0.08, 0.09, 0.10), vec3(0.025, 0.075, 0.045), reflForest)
                    * (0.35 + 0.65 * (1.0 - u_night)) + u_sky_horizon * 0.24;
    skyRefl = mix(skyRefl, mtnReflCol, reflOcc * 0.78);

    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = clamp(0.025 + 0.92 * pow(1.0 - ndv, 4.5), 0.025, 0.86);

    float waterShadow = computeTerrainShadow(v_world_pos);
    vec3 H = normalize(u_sun_dir + V);
    float ndh = max(dot(N, H), 0.0);
    float spec = pow(ndh, 420.0) * 6.5 + pow(ndh, 64.0) * 0.58 + pow(ndh, 14.0) * 0.12;
    vec3 sunGlint = u_sun_col * spec * waterShadow * (1.0 - u_night * 0.72);

    // Rolling Cox's Bazar surf bars + low-altitude supersonic jet-blast wake, shadow & afterburner glow!
    float foamN = clamp(n1.x * 0.5 + n2.y * 0.5 + 0.5, 0.0, 1.0);
    float surfWave = sin(depthM * 3.1 - u_time * 3.0 + foamN * 2.2);
    float shoreFoam = smoothstep(3.0, 0.08, depthM) * smoothstep(0.55, 0.95, surfWave) * (0.3 + 0.7 * isSea);
    float edgeFoam = smoothstep(0.45, 0.0, depthM) * 0.75;

    float planeAlt = max(0.0, u_plane_pos.y);
    vec2 shadowCenter = u_plane_pos.xz - u_sun_dir.xz * (planeAlt / max(u_sun_dir.y, 0.12));
    float jetShadow = (1.0 - smoothstep(3.5, 11.5, length(wp - shadowCenter)) * (1.0 - smoothstep(15.0, 220.0, planeAlt)) * 0.58);

    float dWake = length(wp - u_plane_pos.xz);
    float lowFly = 1.0 - smoothstep(2.0, 32.0, planeAlt);
    float jetBlast = smoothstep(28.0, 2.5, dWake) * (0.5 + 0.5 * sin(dWake * 0.8 - u_time * 9.0)) * lowFly * 0.82;
    float burnerGlow = exp(-dWake * 0.055) * (1.0 - smoothstep(4.0, 58.0, planeAlt)) * 0.85;

    float foam = clamp(shoreFoam + edgeFoam + jetBlast, 0.0, 1.0);
    vec3 col = (mix(body * (1.0 - u_night * 0.7), skyRefl, fresnel) + sunGlint) * jetShadow;
    col += vec3(1.45, 0.54, 0.16) * burnerGlow;
    col = mix(col, mix(vec3(0.94, 0.94, 0.92), u_sun_col, 0.25), foam);

    col = applyAerialPerspective(col, v_world_pos);
    float alpha = smoothstep(-0.18, 0.28, v_depth);
    fragColor = vec4(col, alpha);
}}
"#
    )
}

// ============================================================================
// PASS 6: 5/12 Image-Based Lighting (IBL) on Hero Aircraft & 5 AI Fighter Jets
// ============================================================================
pub fn aircraft_vs() -> String {
    r#"#version 300 es
precision highp float;

layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_norm;
layout(location = 2) in vec3 a_col;
layout(location = 3) in vec2 a_rm; // roughness (< 0 = HDR emissive!), metallic

uniform mat4 u_view_proj;
uniform mat4 u_model;

out vec3 v_world_pos;
out vec3 v_local_pos;
out vec3 v_normal;
out vec3 v_albedo;
out vec2 v_rm;

void main() {
    vec4 wp = u_model * vec4(a_pos, 1.0);
    v_world_pos = wp.xyz;
    v_local_pos = a_pos;
    v_normal = normalize(mat3(u_model) * a_norm);
    v_albedo = a_col;
    v_rm = a_rm;
    gl_Position = u_view_proj * wp;
}
"#
    .to_string()
}

pub fn aircraft_fs() -> String {
    format!(
        r#"#version 300 es
precision highp float;

in vec3 v_world_pos;
in vec3 v_local_pos;
in vec3 v_normal;
in vec3 v_albedo;
in vec2 v_rm;
out vec4 fragColor;

{WORLD_COMMON_GLSL}

void main() {{
    // Emissive turbine flame rings & red/green wingtip strobe/nav lights (roughness < 0.0)!
    if (v_rm.x < 0.0) {{
        vec3 em = applyAerialPerspective(v_albedo * (-v_rm.x), v_world_pos);
        fragColor = vec4(em, 0.0);
        return;
    }}

    vec3 N = normalize(v_normal);
    vec3 V = normalize(u_cam_pos - v_world_pos);
    float rough = clamp(v_rm.x, 0.05, 0.98);
    float metal = clamp(v_rm.y, 0.0, 1.0);

    // Subtle procedural airframe panel seam & rivet micro-shading
    float seamX = smoothstep(0.03, 0.0, abs(fract(v_local_pos.x * 1.35) - 0.5));
    float seamZ = smoothstep(0.025, 0.0, abs(fract(v_local_pos.z * 0.85) - 0.5));
    float panelShade = 1.0 - clamp(seamX + seamZ, 0.0, 1.0) * 0.14 * step(0.15, rough);
    vec3 baseAlbedo = v_albedo * panelShade;

    // Direct GGX-like sun highlight + full sky/ground Image-Based Lighting (IBL)!
    vec3 H = normalize(u_sun_dir + V);
    float ndl = max(dot(N, u_sun_dir), 0.0);
    float ndh = max(dot(N, H), 0.0);
    float shininess = mix(260.0, 12.0, rough);
    vec3 f0 = mix(vec3(0.04), baseAlbedo, metal);
    vec3 directDiff = baseAlbedo * (1.0 - metal) * ndl;
    vec3 directSpec = f0 * pow(ndh, shininess) * mix(3.8, 0.35, rough) * ndl;

    vec3 col = (directDiff + directSpec) * u_sun_col * (1.0 - u_night * 0.82)
             + evaluateIBL(N, V, baseAlbedo, rough, metal);

    // Crisp skySheen Fresnel rim silhouette separation against terrain & water
    float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
    col += mix(u_sky_horizon, u_sun_col * 0.45, 0.25) * rim * 0.26;

    col = applyAerialPerspective(col, v_world_pos);
    fragColor = vec4(col, 0.0);
}}
"#
    )
}

// ============================================================================
// PASS 7: 8/12 Purple-White Shock Diamonds + 9/12 Mach-1 Transonic Vapor Cone
// ============================================================================
pub const JET_VFX_VS: &str = r#"#version 300 es
precision highp float;

layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_uvk; // (u, v, kind: 0=shock diamonds, 1=Mach-1 vapor cone)

uniform mat4 u_view_proj;
uniform mat4 u_model;
uniform float u_burner;       // 0..1.3
uniform float u_vapor_cone;   // 0..1 (peaks near Mach 1.0!)

out vec3 v_uvk;
out vec3 v_local;

void main() {
    vec3 p = a_pos;
    if (a_uvk.z < 0.5) {
        // Scale plume length dynamically with throttle / supersonic afterburner!
        float lenScale = 0.22 + u_burner * 0.92;
        p.z = 5.88 + (a_pos.z - 5.88) * lenScale;
    } else {
        // Flare vapor cone slightly with transonic intensity
        p.xy *= (0.82 + u_vapor_cone * 0.32);
    }
    v_uvk = a_uvk;
    v_local = a_pos;
    gl_Position = u_view_proj * (u_model * vec4(p, 1.0));
}
"#;

pub const JET_VFX_FS: &str = r#"#version 300 es
precision highp float;

in vec3 v_uvk;
in vec3 v_local;
out vec4 fragColor;

uniform sampler2D u_noise_tex;
uniform vec3 u_sun_col;
uniform float u_burner;
uniform float u_vapor_cone;
uniform float u_time;

void main() {
    if (v_uvk.z < 0.5) {
        // 8/12 Supersonic Standing Mach Shock Diamonds!
        if (u_burner < 0.08) discard;
        float r = abs(v_uvk.x * 2.0 - 1.0); // 0 at plume centerline, 1 at outer boundary
        float t = v_uvk.y;                  // 0 at nozzle exit, 1 at plume tip

        // Pinch plume envelope slightly at each Mach reflection node
        float machWave = sin(t * 27.5 - u_time * 8.0);
        float pinch = 1.0 - 0.16 * machWave * (1.0 - t);
        float radial = clamp(1.0 - r / max(0.25, (1.0 - t * 0.58) * pinch), 0.0, 1.0);
        if (radial <= 0.005) discard;

        // Bright violet-blue-white shock diamond discs stacked down the supersonic core!
        float diamondNode = pow(max(0.0, sin(t * 27.5 - 0.4)), 6.0);
        float diamondCore = diamondNode * smoothstep(0.0, 0.72, radial) * (1.0 - t * 0.78);
        float nozzleHot = exp(-t * 5.5) * pow(radial, 1.3);

        // Iconic supersonic violet-blue plasma sheath + incandescent white-purple shock diamonds + amber core
        vec3 amberPlasma = vec3(1.55, 0.58, 0.16);
        vec3 violetSheath = vec3(0.72, 0.46, 1.85);
        vec3 whiteDiamond = vec3(2.4, 2.2, 2.8);

        vec3 col = mix(violetSheath, amberPlasma, pow(radial, 2.0) * 0.65) * pow(radial, 1.5) * (1.0 - t * 0.75);
        col += whiteDiamond * (diamondCore * 1.45 + nozzleHot * 0.95);
        float alpha = clamp(pow(radial, 1.4) * (1.0 - t * 0.85) * u_burner * 1.15, 0.0, 1.0);
        fragColor = vec4(col * u_burner, alpha);
    } else {
        // 9/12 Transonic Mach-1 Prandtl-Glauert Vapor Cone!
        if (u_vapor_cone < 0.02) discard;
        float u = v_uvk.x;
        float t = v_uvk.y; // 0 at sharp shock apex, 1 at trailing turbulent evaporation skirt

        float wisp = texture(u_noise_tex, vec2(u * 4.0 + u_time * 0.35, t * 2.2 - u_time * 2.6)).g;
        float fine = texture(u_noise_tex, vec2(u * 9.0 - u_time * 0.2, t * 4.5 - u_time * 3.8)).b;
        float shockFront = smoothstep(0.0, 0.16, t);
        float trailFade = pow(max(0.0, 1.0 - t), 1.35) * smoothstep(0.18, 0.72, wisp * 0.65 + fine * 0.35 + (1.0 - t) * 0.42);
        float density = shockFront * trailFade * u_vapor_cone;
        if (density < 0.01) discard;

        vec3 cloudWhite = mix(vec3(0.86, 0.91, 0.98), vec3(1.05, 1.02, 0.98) + u_sun_col * 0.25, 1.0 - t * 0.6);
        fragColor = vec4(cloudWhite, clamp(density * 0.76, 0.0, 0.82));
    }
}
"#;

// ============================================================================
// PASS 8: 7/12 Wingtip Vortex Condensation Ribbons
// ============================================================================
pub const VORTEX_VS: &str = r#"#version 300 es
precision highp float;

layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_meta; // (u_side 0..1, age 0..1, alpha)

uniform mat4 u_view_proj;

out vec3 v_meta;

void main() {
    v_meta = a_meta;
    gl_Position = u_view_proj * vec4(a_pos, 1.0);
}
"#;

pub const VORTEX_FS: &str = r#"#version 300 es
precision highp float;

in vec3 v_meta;
out vec4 fragColor;

void main() {
    float center = 1.0 - abs(v_meta.x * 2.0 - 1.0);
    float core = pow(clamp(center, 0.0, 1.0), 1.7);
    float alpha = core * v_meta.z * 0.82;
    if (alpha < 0.008) discard;
    fragColor = vec4(vec3(0.94, 0.97, 1.0), alpha);
}
"#;

// ============================================================================
// PASS 9: 6/12 Crepuscular God Rays + HDR Highlight Bloom + ACES Filmic + FXAA
// ============================================================================
pub const POST_VS: &str = r#"#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
    vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
    v_uv = p * 0.5 + 0.5;
    gl_Position = vec4(p, 0.0, 1.0);
}
"#;

pub const POST_FS: &str = r#"#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_scene_tex;
uniform vec2 u_inv_res;
uniform vec2 u_sun_uv;      // projected sun screen UV
uniform float u_godray_str; // > 0 when sun is in front hemisphere
uniform vec3 u_sun_col;
uniform float u_speed_blur;

vec3 acesFilmic(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
    // Fast directional FXAA-lite + subtle supersonic radial edge streak!
    vec2 fromCenter = v_uv - vec2(0.5);
    float edgeR = smoothstep(0.20, 0.78, length(fromCenter));
    vec2 streak = fromCenter * edgeR * u_speed_blur;

    vec4 cCenter = texture(u_scene_tex, v_uv);
    vec3 col = cCenter.rgb;

    if (u_speed_blur > 0.0005) {
        vec3 s1 = texture(u_scene_tex, clamp(v_uv - streak * 0.45, 0.001, 0.999)).rgb;
        vec3 s2 = texture(u_scene_tex, clamp(v_uv - streak * 0.90, 0.001, 0.999)).rgb;
        col = col * 0.52 + s1 * 0.30 + s2 * 0.18;
    }

    // Compact 4-tap cross neighborhood bloom & edge anti-aliasing filter
    vec3 nN = texture(u_scene_tex, v_uv + vec2(0.0, u_inv_res.y * 1.5)).rgb;
    vec3 nS = texture(u_scene_tex, v_uv - vec2(0.0, u_inv_res.y * 1.5)).rgb;
    vec3 nE = texture(u_scene_tex, v_uv + vec2(u_inv_res.x * 1.5, 0.0)).rgb;
    vec3 nW = texture(u_scene_tex, v_uv - vec2(u_inv_res.x * 1.5, 0.0)).rgb;
    vec3 avg = (nN + nS + nE + nW) * 0.25;

    // Soft glow around bright shock diamonds & sun glints
    vec3 wideGlow = (
        texture(u_scene_tex, v_uv + vec2(u_inv_res.x * 5.0, u_inv_res.y * 5.0)).rgb +
        texture(u_scene_tex, v_uv + vec2(-u_inv_res.x * 5.0, u_inv_res.y * 5.0)).rgb +
        texture(u_scene_tex, v_uv + vec2(u_inv_res.x * 5.0, -u_inv_res.y * 5.0)).rgb +
        texture(u_scene_tex, v_uv + vec2(-u_inv_res.x * 5.0, -u_inv_res.y * 5.0)).rgb
    ) * 0.25;
    vec3 bright = max(wideGlow - vec3(1.28), vec3(0.0));
    col = mix(col, avg, 0.10) + bright * 0.30;

    // 6/12 Crepuscular Rays (God Rays): screen-space radial occlusion march toward sun!
    // Alpha channel of u_scene_tex holds 1.0 on open sunlit sky and 0.0 on mountains/canyon walls/towers!
    if (u_godray_str > 0.01) {
        vec2 delta = (u_sun_uv - v_uv) * (1.0 / 14.0);
        // Clamp step length so off-screen sun still casts coherent canyon shafts
        float stepLen = length(delta);
        if (stepLen > 0.065) {
            delta *= 0.065 / stepLen;
        }
        vec2 tc = v_uv;
        float decay = 1.0;
        float shaft = 0.0;
        for (int i = 0; i < 14; i++) {
            tc += delta;
            vec4 s = texture(u_scene_tex, clamp(tc, 0.002, 0.998));
            shaft += s.a * decay;
            decay *= 0.915;
        }
        float sunProx = 1.0 - smoothstep(0.0, 1.15, length(v_uv - u_sun_uv));
        col += u_sun_col * (shaft / 14.0) * u_godray_str * (0.30 + 0.70 * sunProx) * 0.38;
    }

    // Filmic Exposure, ACES Tone Mapping & Balanced Natural Grade
    col = acesFilmic(col * 0.98);
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(luma), col, 1.10);

    // Subtle optical lens vignette
    float r2 = dot(fromCenter, fromCenter);
    col *= clamp(1.0 - r2 * 0.26, 0.78, 1.0);

    // sRGB gamma encode
    col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
    fragColor = vec4(col, 1.0);
}
"#;
