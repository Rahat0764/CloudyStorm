# CloudyStorm · Alpine Passage

A self-contained WebGL 2 procedural alpine flight simulator built with Three.js (`0.170.0`). Cross eight golden valley rings, practice precision PAPI approaches in **Landing** mode, or select **Free flight** to explore an endless alpine valley with mixed forests, lakeshore airport, villages, two-way highway traffic, wind turbines, sailboats, and ray-marched volumetric clouds above a cloud-sea deck near 2,480 m.

**Never-Crash Landing Guardian:** Every descent—on the paved lakeshore runway, mountain meadows, sloped hillsides, or amphibious hydroplaning across the clear alpine lake—becomes a survivable, graded landing. Deliberate steep nose-down dives into the lake transition smoothly into underwater exploration among schools of fish.

[Download the standalone game](https://github.com/Rahat0764/CloudyStorm/raw/refs/heads/main/index.html) and open `index.html` directly in any WebGL 2 browser—zero network requests or external image/audio files are used at runtime.

| Action | Keyboard | Touch | Standard Gamepad |
|---|---|---|---|
| Climb / descend | `W` / `S` | Left stick vertical | Left stick vertical |
| Bank left / right | `A` / `D` or `←` / `→` | Left stick horizontal | Left stick horizontal |
| Fast flat turn (wings-level, zero skid) | `Q` / `E` | `◀` `▶` | `L1` / `R1` (`LB` / `RB`) |
| Free-look camera orbit | Drag sky (`R` reset) | Drag open sky | Right stick |
| Elevator trim (Assist Off) | `Z` / `X` | — | — |
| Flight Assist toggle | `T` | Menu `Assist` button | — |
| Throttle | `↑` / `↓` | Right throttle slider | `RT` / `LT` |
| Turbo Boost | `Shift` | `BOOST` button | `RB` |
| Flaps (32° STOL Fowler) | `G` | `FLAP` button | `X` |
| Wheel / airbrake | `B` | `BRAKE` button | `LB` |
| Camera (Chase / 3D Cockpit / Wide / Wing-Strut) | `C` | `◉` button | `Y` |
| Clean view (hide HUD) | `H` | `◌` or double-tap sky | — |
| Start / pause | `Space`, `P`, or `Enter` | `Ⅱ` / `Resume` | `A` or `Start` |
| Fullscreen | `F` | `⛶` button | — |

## Highlights

- **Bespoke Procedural STOL Bush Aircraft (`src/aircraft.js`):** Clearcoat PBR livery with riveted aluminium panel bump textures, NACA-2412 cambered wings with drooped Hoerner STOL tips, articulated Fowler flaps, ailerons, elevators, rudder, steerable tailwheel, 3-blade scimitar propeller with motion-blur disc, full 3D glass-cockpit interior with live-moving yokes & throttle, aviation xenon strobes, night landing beam, wingtip condensation vortices, and touchdown tyre smoke.
- **Organic Alpine Forests (`src/scenery.js`):** Multi-crown broadleaf oaks, 7-tier drooping alpine spruces, spiraling Lombardy poplars, and root-flared forked trunks with wind sway, backlit solar leaf translucency, and fissured mossy bark.
- **HDR Graphics & Atmosphere (`src/post.js`, `src/main.js`, `src/daycycle.js`):** Multisampled linear HDR pipeline with dual-stage bloom, screen-space crepuscular sun god-rays, real-time dynamic PMREM sky/ground reflections, micro-normal stratified rock & biome roughness terrain shader, height-layered valley mist, and Schlick-Fresnel lake water with aircraft downwash ripples.
- **Living Lakeshore Airport & World (`src/world.js`):** Textured touchdown-skid runway `36/18`, paved apron & taxiways, live 4-light PAPI glideslope boxes, sequential "rabbit" approach strobes, ATC control tower with rotating beacon & radar, arched hangars, animated segmented windsock, two-way highway traffic with night headlights/taillights, and lake sailboats.
- **Vector Aviation HUD & Multi-Layer Audio (`src/hud.js`, `src/audio.js`):** Pitch ladder, bank roll scale, live velocity flight-path vector (`—○—`), ILS localizer/glideslope diamonds, heading-up navigation radar minimap, and procedural WebAudio 4-cylinder boxer engine, blade-pass thrum, aerodynamic buffet, and tyre chirp synthesis.

## Development

```bash
npm install
npm test        # Runs headless 6-DoF never-crash & amphibious guardian verification
npm run build   # Bundles src/main.js + Three.js into standalone index.html
```
