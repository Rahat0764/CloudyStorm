# CloudyStorm · Alpine Passage

An original single-player WebGL 2 flying game. Cross eight golden gates or select **Free flight** before starting. There is no time limit. Terrain contact and the 4,600 m ceiling return you to the start.

[Download the standalone game](https://github.com/Rahat0764/CloudyStorm/raw/refs/heads/main/index.html) and open the saved HTML in a WebGL 2 browser. No network requests or install step are needed in play. On Android, open the file in a browser that permits local scripts. Fullscreen requires browser support. For a local web server, run `python -m http.server 8000` and visit http://localhost:8000.

| Action | Keyboard | Touch | Standard gamepad |
|---|---|---|---|
| Climb / descend | W / S | Left stick up / down | Left stick up / down |
| Bank | A / D or left / right arrows | Left stick | Left stick |
| Throttle | Up / down arrows | Right slider | RT / LT |
| Start / pause | P or Space | Start / pause | A or Start |
| Camera | C | Circular view button | Y |
| Instruments | H | Dotted circle, double tap sky to restore | |
| Fullscreen | F | Corner icon | |

If a controller is not recognized, press a button in the focused window. Gamepad availability depends on browser and connection. Choose Eco for lower resolution and shorter cloud draw distance. Auto adapts resolution under load.

## Development

Use Node.js and run `npm install` followed by `npm run build`. The build combines flight.js and shell.html into index.html using esbuild and Three.js. See THREE-LICENSE.txt.

Flight uses a 100 Hz point-mass model with banked lift, air density, drag, stall falloff and assisted pitch. It is designed for relaxed play. The terrain repeats every 16.384 km. The cloud textures are generated from self-shaded fractal relief at startup and layered on camera-facing planes. Terrain shading approximates cloud cover. Camera modes include chase, far chase and an unobstructed forward view.
