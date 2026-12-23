# CloudyStorm v2 — Modular Architecture

## Overview

CloudyStorm v2 uses **Three.js `0.188` (`three/webgpu` + TSL Node Materials)** bundled with **Vite**. The renderer automatically runs on **WebGPU** where supported and falls back seamlessly to **WebGL 2** using the exact same TSL shader graph.

## Directory Layout

- `index.html` — Entry shell, responsive glassmorphic HUD, quick-spawn bar, customizable multi-touch cockpit controls, and native `<dialog>` Touch/Gyro/Haptics customizer.
- `public/assets/` — CC0 photo-scanned 2K PBR textures (`tex/`), 2K sky HDRI (`hdri/`), and 3D glTF models (`models/`: `Stork.glb`, `Flamingo.glb`, `Parrot.glb`, `BarramundiFish.glb`, `Duck.glb`, `Fox.glb`, `Horse.glb`, `fern_02.glb`, `calathea_orbifolia_01.glb`).
- `tools/fetch-assets.mjs` — Reproducible downloader & atlas builder for all CC0 Poly Haven, Khronos & Three.js assets.
- `src/core/`
  - `quality.js` — Device tier detection (`Low / Medium / High / Ultra`) and runtime FPS-driven dynamic resolution scaling.
  - `renderer.js` — WebGPU/WebGL2 initialization, HDR Bloom + FXAA `RenderPipeline`, and resize handling.
  - `textures.js` — `DataArrayTexture` and PBR texture loaders.
  - `batch.js` — Lossless static rigid-mesh geometry batcher.
- `src/world/`
  - `map.js` — Pure deterministic Bengal world map (`32.7 km × 32.7 km` playable core + continuous ocean/mountain horizon): Bay of Bengal, Sundarbans, Cox's Bazar, Meghna River, Chittagong Hill Tracts, Kaptai Lake, Sylhet Tea Gardens, Haor Wetlands, Villages & Airport.
  - `terrain.js` & `terrain.worker.js` — Multi-worker streaming quadtree LOD terrain with crack-free skirts and 2K `DataArrayTexture` TSL biome splatting (including procedural paddy plots & wet shorelines).
  - `jungle.js` — 4-layer Bangladeshi forest (emergent Banyan/Garjan, Sundari mangroves with stilt roots & pneumatophores, Mango/Jackfruit, Coconut palms, Tea gardens, 3D scanned fern/calathea undergrowth, and far-distance canopy impostor carpet).
  - `structures.js` — CloudyStorm International Airport (Runway `36/18`, PAPI, sequential approach strobes, terminal, ATC tower, hangars, windsock), tin-roofed delta villages, river launches/boats, and Bengal Grand Tour aerial ring route.
- `src/water/`
  - `ocean.js` — Shared CPU + GPU 4-wave Gerstner ocean & river surface, baked `512×512` bathymetry depth/biome map, Cox's Bazar surf bars & whitecap foam, Fresnel sky reflection, and dynamic aircraft wake/propwash.
  - `underwater.js` — Swaying kelp forests, seagrass meadows, staghorn coral reefs, glTF Barramundi (*Bhetki*) & Hilsa (*Ilish*) Boids schools, arcing dolphins, sea turtles, pulsing jellyfish, bubbles & underwater god-ray shafts.
- `src/sky/`
  - `sky.js` — Physical Rayleigh/Mie/Ozone `SkyMesh`, Milky Way & twinkling starfield, 3D NASA-textured Moon with silver Jochna night lighting, solar corona, 3D fly-through cumulus cloud sea, GPU rain/snow/lightning, and `CSMShadowNode` cascaded shadows.
- `src/fauna/`
  - `wildlife.js` — GPU morph-animated 3D Boids bird flocks (`Stork`, `Flamingo`, `Parrot`) and terrestrial/river wildlife (`Royal Bengal Tiger`, `Chital Spotted Deer`, `Saltwater Crocodile`, `Duck`, `Fox`, `Horse`, `Cattle`).
- `src/sim/physics.js` — 100 Hz 6-DoF aerodynamics, dual aircraft profiles (`bush` & `jet`), Gerstner ocean wave buoyancy, `L1/R1` zero-skid flat turn, and Never-Crash Landing Guardian.
- `src/vehicles/` — `bushplane.js` (`S2-CS1` Turbo-STOL) and `jet.js` (`S2-FJ7` Bengal Delta Fast Jet with retractable gear & Mach-diamond afterburner).
- `src/input/controls.js` — Multi-touch joystick & throttle, Gyro tilt steering, Haptic feedback, layout customizer, Gamepad & Keyboard/Mouse orbit.
- `src/ui/hud.js` & `src/audio/audio.js` — Telemetry HUD, pre-baked cartographic Bengal radar minimap, and procedural WebAudio flight synthesizer.
