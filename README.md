# CloudyStorm · Alpine Passage

An original single-player WebGL 2 flying game. Cross eight golden gates or select **Free flight** before starting. There is no time limit and no hard ceiling: climb through the cloud deck and cruise above it with the ground hidden below, up to a soft ceiling near 13,000 m. The wide valley holds villages, a road, mixed forests, wind turbines, a river and a lake, with lower mountains far to the sides.

[Download the standalone game](https://github.com/Rahat0764/CloudyStorm/raw/refs/heads/main/index.html) and open the saved HTML in a WebGL 2 browser. No network requests or install step are needed in play. On Android, open the file in a browser that permits local scripts. Fullscreen requires browser support. For a local web server, run `python -m http.server 8000` and visit http://localhost:8000.

| Action | Keyboard | Touch | Standard gamepad |
|---|---|---|---|
| Climb / descend | W / S | Pull back / push forward | Pull back / push forward |
| Bank | A / D or left / right arrows | Left stick | Left stick |
| Rudder | Q / E | ◀ ▶ (assist off) | Right stick |
| Elevator trim (assist off) | Z / X | — | — |
| Assist on / off | T | Menu button | — |
| Throttle | Up / down arrows | Right slider | RT / LT |
| Boost | Shift | BOOST button | RB |
| Flaps | G | FLAP button | X |
| Brake / airbrake | B | — | LB |
| Start / pause | P or Space | Start / pause | A or Start |
| Camera | C | Circular view button | Y |
| Instruments | H | Dotted circle, double tap sky to restore | |
| Fullscreen | F | Corner icon | |

If a controller is not recognized, press a button in the focused window. Gamepad availability depends on browser and connection. Choose Eco for lower resolution and shorter cloud draw distance. Auto adapts resolution under load.

## Lakeside update
The time button offers a running day cycle, your real clock, or a fixed morning, noon, sunset or night. Cycle Ring route → Free flight → Landing to practice a lakeside approach. Flaps start down. Keep the runway centered, aim for a gentle descent with level wings and touch down gently. Brake with **B**, steer on the ground with the stick, and pull back at speed to take off again. Gentle field landings on flat ground work too; only hard impacts reset you.

Mobile fullscreen requests a landscape orientation lock. On portrait devices that decline rotation, the game rotates its layout and remaps the touch controls. If the browser declines fullscreen itself, its own browser bars can remain visible.

## Development

Use Node.js and run `npm install` followed by `npm run build`. The build combines flight.js and shell.html into index.html using esbuild and Three.js. See THREE-LICENSE.txt.

Flight uses a 100 Hz six degree of freedom rigid-body model (`physics.js`): lift, drag and side force from angle of attack and sideslip, stall and spin, ground effect, and spring-damper landing gear with tyre grip. Assist (on by default) adds stall protection, auto coordination and turbo boost; with it off you fly the raw aircraft. Wind, gusts, thermals and ridge lift move the air, and Natural weather has calm spells. `daycycle.js` drives sun, moon, sky and shadows; `scenery.js` holds the plants, windmills, smoke, balloons and birds. The terrain repeats every 32.768 km. Clouds are ray-marched in world space through voxel density and sunlight fields, above a broken cloud-sea deck near 2,480 m. Wind moves the cloud volumes and distorts their edges. Terrain shading includes cloud shadows, fields, a road and altitude-aware haze. Camera modes include chase, far chase and an unobstructed forward view.
