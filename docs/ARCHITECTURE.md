# CloudyStorm — Modular Architecture

Single-file WebGL 2 flight simulator. `node build.mjs` bundles `src/main.js` (+ Three.js `0.170.0`) into a standalone `index.html` using `src/shell.html` as template (`/*GAME*/`), with zero external runtime assets or network calls.

## World Conventions

- **Units:** SI (`metres`, `seconds`, `radians`). `+Y` is up; water level is `y = 0`.
- **Compass:** Heading `0` points north (`-Z`). Forward horizontal vector for heading `h`: `(sin h, 0, -cos h)`.
- **Aircraft Body Axes:** `+X` right wing, `+Y` up, `-Z` forward (nose). Origin at centre of gravity.
- **Seamless Tile:** `height(x, z)` and world settlements repeat every `L = 32768` m.
- **Lakeshore Airport:** Centre `(865, 32.18, -3350)`, Runway `36/18` (`58 m × 1320 m` along `Z`), eastern paved apron & hangars.

## Source Modules (`src/`)

| Module | Responsibility |
|---|---|
| `src/main.js` | Scene assembly, atmospheric sky dome, dynamic PMREM sky/ground environment reflections, micro-normal PBR terrain + valley mist shader, Fresnel + downwash water shader, volumetric 3D clouds, 4-mode camera & main loop |
| `src/physics.js` | 100 Hz 6-DoF rigid-body aerodynamics, wind/gusts/thermals/ridge lift, smooth hydraulic flaps, amphibious hydroplaning, and Never-Crash Landing Guardian |
| `src/aircraft.js` | High-detail clearcoat STOL bush aircraft (`S2-CS1`) with procedural riveted bump textures, NACA-2412 wings, full 3D cockpit interior, articulated surfaces, strobes, landing spot, wingtip vortices & tyre smoke |
| `src/scenery.js` | Multi-crown broadleaf trees, 7-tier drooping alpine spruces, columnar poplars, root-flared forked trunks, backlit foliage translucency & bark shaders, meadow grass, wind turbines, chimney smoke, balloons & birds |
| `src/world.js` | Detailed Lakeshore Airport (textured runway `36/18`, ATC tower + rotating beacon/radar, arched hangars, fuel depot, parked planes, working 4-light PAPI glideslope, sequential rabbit strobes, animated windsock), two-way highway traffic & lake sailboats |
| `src/post.js` | Custom WebGL 2 MSAA `HalfFloatType` HDR composer: dual-stage 9-tap tent bloom, screen-space crepuscular sun god-rays, underwater caustic refraction, speed dispersion, natural cinema grade & ACES Filmic tonemapping |
| `src/hud.js` | Vector Primary Flight Display (`#pfd`: pitch ladder, bank scale, slip ball, live velocity flight-path vector `—○—`, ILS glideslope/localizer diamonds) & heading-up circular navigation radar (`#radar`) |
| `src/audio.js` | Multi-layer procedural WebAudio synthesizer: 4-cylinder boxer piston engine harmonics + firing pulse + exhaust filter, propeller sub-thrum, slipstream wind, high-G wing buffet, ground/water roll, tyre chirp & chimes |
| `src/daycycle.js` | Solar/lunar ephemeris, sky colour palettes, exposure & directional/hemisphere light intensities |
| `src/shell.html` | Responsive glassmorphic UI template, HUD overlays & mobile portrait/landscape touch controls |
