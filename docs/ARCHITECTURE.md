# CloudyStorm 2 — architecture

Single-file WebGL2 game. `node build.mjs` bundles `src/main.js` (+ three 0.170) into
`index.html` using `src/shell.html` as template (the literal `/*GAME*/` is replaced
by the bundled script). No network requests at runtime, no image/audio assets:
every texture, mesh and sound is generated procedurally in code.

## World conventions (must be respected by every module)

* Units: metres, seconds, radians. `Y` is up. Water level is `y = 0`.
* Heading 0 points north = `-Z`. Forward vector for heading `h`: `(sin h, 0, -cos h)`.
* Aircraft body axes: `+X` right wing, `+Y` up, `-Z` forward (nose). Origin = centre of gravity.
* Terrain: `height(x, z)` (from `src/terrain.js`) repeats every `L = 32768` m.
* Main runway: centre `(865, 32.18, -3350)`, 58 m wide, 1320 m long, along Z.
* three.js import style: `import * as THREE from 'three'`; examples from
  `three/examples/jsm/...`. Version 0.170 (WebGL2 only, `THREE.ColorManagement` on,
  output sRGB, physically-correct light units).

## Shared environment — `src/env.js`

```js
import { env, patchMaterial, ENV_GLSL } from './env.js'
env.time      // {value: seconds}            – game clock
env.sunDir    // {value: Vector3}            – unit vector towards sun (or moon at night)
env.sunColor  // {value: Color}  linear
env.zenith, env.horizon, env.ground  // {value: Color} linear sky palette
env.night, env.dusk                  // {value: 0..1}
env.wind      // {value: Vector3}  m/s world wind (x,z used for sway)
env.fogDensity, env.fogHeight        // {value: number}
patchMaterial(material)   // adds height fog + aerial perspective matching the sky.
                          // Chains existing onBeforeCompile safely. main.js calls it
                          // for every material in the scene, modules do not need to.
```
Built-in materials (`MeshStandardMaterial`, `MeshLambertMaterial`, …) with `fog:true`
automatically get the atmosphere. Custom `ShaderMaterial`s can paste `ENV_GLSL`
(declares the uniforms above + `vec3 skyColor(vec3 dir)` and
`vec3 applyFog(vec3 col, vec3 worldPos)`).

## Modules

| file | owner | exports |
|---|---|---|
| `env.js` | core | shared uniforms, day cycle palette, fog patch |
| `sky.js` | core | sky dome, stars, moon, PMREM environment map |
| `terrain.js` | core | `height()`, GPU clipmap terrain mesh, procedural ground textures |
| `water.js` | core | lake/sea surface |
| `clouds.js` | core | volumetric cloud boxes + cloud deck |
| `world.js` | core | airport, villages, wind turbines, roads |
| `forest.js` | subagent | instanced trees with LOD |
| `aircraft.js` | subagent | detailed procedural aircraft model + animation |
| `physics.js` | core | 6-DoF flight model, never-crash guardian, landing assist |
| `camera.js` | core | chase / cockpit / cinematic cameras |
| `ui.js`, `shell.html` | subagent | menus, HUD, minimap, touch/keyboard/gamepad input |
| `audio.js` | subagent | WebAudio engine/wind/tyre/warning synthesis |
| `post.js` | core | MSAA HDR composer, bloom, colour grade, vignette |
| `main.js` | core | wiring + render loop |

## Quality tiers
`quality` is an integer `0..3` = Low, Medium, High, Ultra. Modules accept it at creation
and should scale instance counts / geometry detail / shadow casting with it.
