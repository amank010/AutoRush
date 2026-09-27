# Auto Rush — Gurugram Grand Prix

A browser racing game where you race an Indian auto-rickshaw against 7 CPU autos
through a stylised Gurugram: Cyber City glass towers, Rapid Metro and Yellow Line
stations, a flyover that crosses over its own start straight, and the old Sadar
Bazaar with the Sheetla Mata Mandir.

Built with **Three.js + Vite** (plain JavaScript). The auto-rickshaw is a Bajaj RE
style 3D model, simplified to ~15k triangles and stored as a compressed glTF
(`src/vehicles/models/auto-rickshaw.glb`, 220 KB); each livery repaints it in a
cel shader. Everything else — the city, trees, signage, textures, music and sound
effects — is generated in code.

## Run it

```bash
npm install
npm run dev        # opens on http://localhost:5173
```

`npm run build` produces a static site in `dist/` that can be hosted anywhere
(`npm run preview` serves the build locally). Best in a recent Chrome, Edge,
Safari or Firefox with WebGL2.

Browsers block sound until the visitor interacts with the page, so the music
starts on the first click, tap or key press anywhere (a hint shows until then).

## Controls

| Key | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake, then reverse |
| ← → / A D | Steer |
| Space / Shift | Nitro (fill the tank by driving through N₂O canisters) |
| H | Horn |
| C | Camera: chase / far / roof |
| P / Esc | Pause |
| M | Mute |
| R | Put the auto back on the road |

Touch devices get on-screen gas, brake and nitro buttons plus left/right steering zones.

Tips: press ↑ while the countdown shows **1** for a perfect-start boost, lift off
before the IFFCO Chowk hairpin, and save nitro for the flyover straight.

## What's in the game

- **8 autos, 8 liveries** — Dilli Classic, Mumbai Kaali-Peeli, Pink Rani, Bijli Blue,
  Raja Red, Neon Tuk, Chennai Sunshine, Bengal Tiger — each with slightly different
  speed / acceleration / grip and its own rear slogan.
- **CPU rivals** (Raju, Pappu, Bunty…) that follow a racing line, brake for corners,
  overtake, grab nitro, and honk at you. Easy / Normal / Hard.
- **Track**: a 2 km figure-8 with the flyover crossing over the start straight,
  four metro stations you drive under (Cyber City, Sikanderpur, IFFCO Chowk,
  M.G. Road), company signage on office towers, temples, trees, neon chevrons,
  direction gantries and bazaar fairy lights.
- **Sunset** and **Night** modes; 1, 3 or 5 laps; best lap saved in the browser.
- **Monsoon rain**: about one visit in three starts with a shower (a banner
  announces it), or switch it on from the menu's Weather row. Wet roads mirror
  tail lights and neon, tyres throw spray, grip drops a little, and thunder
  rolls in with the lightning.
- **Three original soundtracks** — Dilli Dhol Express, Cyber City Nights and
  Monsoon Tabla Groove — synthesised live in the browser (nothing to license);
  each race picks one at random.
- Comic ink outlines, cel shading with painted highlights, a hand-painted brush
  grain and weathering on the whole city, bloom, speed lines during nitro, and a
  synthesised auto engine that shifts through its gears.

## Project layout

```
src/
  Game.js            game loop, states (menu → countdown → race → results)
  track/             layout (control points, zones, stations), Track queries, road mesh
  world/             city builders: buildings, metro, temples, vegetation, props, signs, sky
  vehicles/          auto model (+ models/auto-rickshaw.glb), liveries, physics, CPU drivers
  race/Pickups.js    nitro canisters
  fx/                post-processing, particles, rain, speed ring
  core/              input, chase camera, audio + music tracks, geometry builder
  ui/hud.js          HUD, minimap, results helpers
```

To change the circuit, edit the control points in `src/track/layout.js`; the road,
city, metro and AI racing line are all regenerated from it.

## Dev helpers

- `?view=track&s=300` — static camera at 300 m along the track (also `view=auto`, `view=top`, `view=free`).
- `?time=night` — start in night mode. `?weather=rain` / `?weather=clear` — skip the
  random weather roll. `?dpr=1` — force the render resolution scale.
- In the console: `__game.debugAutopilot()` lets the AI drive your auto.
