# CloudyStorm v2 — Bengal Delta & Bay of Bengal Flight Simulator

Realistic WebGPU + WebGL2-fallback 3D browser flight simulator set across an organized, hand-crafted **Bangladesh** world—powered by Three.js (`r188` TSL Node Materials), **83 MB of 2K CC0 PBR textures, 2K HDRI & 3D glTF models**, Web Worker quadtree terrain streaming, Gerstner ocean physics, dense multi-layer jungles, Boids wildlife, and dual selectable aircraft.

## Highlights

- **WebGPU-First + Automatic WebGL2 Fallback (`src/core/renderer.js`, `src/core/quality.js`):** Unified Three.js Shading Language (TSL) materials, ACES Filmic HDR pipeline (Bloom + FXAA), Cascaded Shadow Maps (`CSMShadowNode`), 2K Poly Haven HDRI environment IBL, and an automatic **Quality Manager** (`Low / Medium / High / Ultra`) with dynamic resolution scaling across phones and desktop GPUs.
- **Organized Bangladesh World (`src/world/map.js`, `src/world/terrain.js`, `src/world/structures.js`):**
  - **Bay of Bengal** open ocean & **Cox's Bazar** breaking surf beach
  - **Sundarbans Mangrove Forest** with labyrinthine tidal khals, Sundari stilt roots & breathing pneumatophores (*শ্বাসমূল*)
  - **Meghna River & Tributaries** with sand chars, double-deck passenger launches & wooden *Nouka* country boats
  - **Chittagong Hill Tracts** (`650 m+` ridges) & flooded **Kaptai Lake** islands
  - **Sylhet Tea Gardens**, **Haor Wetlands**, **Delta Paddy Fields & Tin-Roofed Villages**, and **CloudyStorm International Airport** (Runway `36/18`, PAPI glideslope, sequential rabbit strobes, terminal, ATC tower & hangars)
- **Realistic Gerstner Ocean & Underwater Ecosystem (`src/water/ocean.js`, `src/water/underwater.js`):** Shared CPU/GPU multi-directional Gerstner swells for true multi-point amphibious wave buoyancy, Beer-Lambert bathymetry color absorption, shoreline surf foam, dynamic aircraft wake/propwash, underwater god-ray shafts, swaying kelp forests, seagrass meadows, staghorn coral reefs, Boids schools of real glTF **Barramundi (*Bhetki*)** & **Hilsa (*Ilish*)** fish, arcing **Dolphins (*Shushuk*)**, **Sea Turtles**, and **Jellyfish**.
- **Dense Multi-Layer Jungle & Living Fauna (`src/world/jungle.js`, `src/fauna/wildlife.js`):** 2K photo-scanned bark trunks, 1K RGBA photo-scanned tropical leaf-bough spray crowns with backlit sun translucency, scanned 3D `fern_02` & `calathea` forest-floor undergrowth, far-distance canopy carpet, 3D Boids flocks of animated glTF **Storks (*Bok*)**, **Flamingos**, and **Parrots (*Tia*)**, plus **Royal Bengal Tigers**, **Chital Spotted Deer**, **Saltwater Crocodiles**, **Swimming Ducks**, **Golden Jackals/Foxes**, **Horses**, and **Village Cattle**.
- **Dual High-Speed Aircraft (`src/sim/physics.js`, `src/vehicles/bushplane.js`, `src/vehicles/jet.js`):**
  1. **Turbo-STOL Amphibious Bush Plane (`S2-CS1`)** — upgraded high-output cruise & `650+ km/h` supercharged boost with effortless water & short-field landings.
  2. **Bengal Delta Fast Jet (`S2-FJ7`)** — delta-canard tactical/aerobatic jet with retractable gear, Mach-diamond afterburner plume, wingtip G-vapour trails & `1,250–1,700+ km/h` supersonic boost.
- **Customizable Touch, Gyro, Haptics, Controller & Keyboard (`src/input/controls.js`):** Multi-touch virtual joystick + throttle slider, phone tilt (**Gyroscope**) steering with one-tap calibration, **Haptic vibration** feedback, live `<dialog>` button size/position/opacity/hand-swap customizer, PlayStation/Xbox gamepad support (with `L1/R1` zero-skid flat turn), and keyboard/mouse flight.

## Development

```bash
npm install
npm run fetch-assets   # Downloads/updates CC0 2K PBR textures, HDRI & glTF models into public/assets
npm test               # Runs headless 6-DoF physics, jet speed, wave buoyancy & Bengal biome tests
npm run dev            # Starts local Vite dev server
npm run build          # Builds production bundle into dist/
```
