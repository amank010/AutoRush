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
  Raja Red, Neon Tuk, Chennai Sunshine, Bengal Tiger — each with its own speed /
  acceleration / grip and rear slogan. Three (Dilli Classic, Mumbai Kaali-Peeli,
  Chennai Sunshine) are yours from the start; the better ones are unlocked with points.
- **Points, upgrades and streaks** (see below).
- **CPU rivals** (Raju, Pappu, Bunty…) that follow a racing line, brake for corners,
  overtake, grab nitro, and honk at you. Easy / Normal / Hard.
- **Three tracks**, one picked at random for every race (all three come round
  before any repeats), each with its own minimap:
  - **Cyber City Circuit**: a 2 km figure-8 with the flyover crossing over the
    start straight, the DLF Gateway Tower and WeWork on the start boulevard,
    four metro stations you drive under (Cyber City, Sikanderpur, IFFCO Chowk,
    M.G. Road), temples and the old Gurgaon bazaar.
  - **NH-48 Expressway**: up one service road of the Delhi–Gurgaon highway, over
    all its lanes on a U-turn flyover, back down the other side through the toll
    plaza, and over again at the far end.
  - **Mahipalpur Junction**: Aerocity's hotel boulevard, a green-belt sweeper,
    a long elevated NH-48 arc that passes over the start straight, then down
    into the lanes of Mahipalpur village.
- Company signage on office towers, trees, neon chevrons, direction gantries and
  fairy lights.
- **Sunset** and **Night** modes; 1, 3 or 5 laps; best lap per track saved in the browser.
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

## Points and upgrades

Points ("Rush points") are earned during a race and shown live under the minimap;
they are banked only when you cross the finish line (quitting mid-race pays nothing).

| Earned for | Points |
| --- | --- |
| Overtaking a rival (each rival once per lap) | 50, +25 per extra pass chained within 3.5 s |
| 1 km at full throttle (accelerator held; a lift under 0.3 s is forgiven, braking resets) | 100 |
| Finishing position (3 laps; ×0.5 for 1 lap, ×1.5 for 5) | 500 / 300 / 200 / 120 / 80 / 60 / 40 / 20 |
| No scratch (no hard wall or rival hits, scales with laps) | 150 |
| Beating your lap record on a track | 100 |
| Leading a lap | 50 |
| Perfect start | 50 |
| N₂O canister | 10 |
| 3 wins in a row (and every 3rd after) | 750 |

Rival difficulty multiplies everything: Easy ×0.8, Normal ×1, Hard ×1.5. A daily
bonus pops up on the first visit each day and grows with the streak
(100 → 150 → 200 → 300 → 400 → 500 → 1,000 on day 7 and after); missing a day starts it over.

Spend points in the **Upgrade garage** (the UPGRADE button on the auto card, or
the pop-up after a race when something is affordable): five levels each of Speed
(engine), Accel (exhaust) and Grip (tyres). Every auto has its own upgrade
prices and price growth per level, and premium autos go further when fully
tuned. CPU rivals always race the stock autos. Locked autos cost 2,500 (Pink Rani)
up to 15,000 (Raja Red).

The economy lives in `src/vehicles/liveries.js` (prices, stats, upgrade costs),
`src/progress/Profile.js` (wallet, unlocks, levels, streaks — saved through the
CrazyGames data module / localStorage) and `src/progress/RaceRewards.js`
(what pays what during a race).

## Project layout

```
src/
  Game.js            game loop, states (menu / garage → countdown → race → results)
  track/             layouts/ (one file per track + the TRACKS list), Track queries, road mesh
  world/             city builders: buildings, landmarks, expressway, metro, temples,
                     vegetation, props, lamp light pools, signs, sky
  vehicles/          auto model (+ models/auto-rickshaw.glb), liveries, physics, CPU drivers
  race/Pickups.js    nitro canisters
  fx/                post-processing, particles, rain, speed ring
  core/              input, chase camera, audio + music tracks, geometry builder
  progress/          player profile (points, unlocks, upgrades, streaks) and race rewards
  ui/                hud.js (HUD, minimap), points.js (in-race points), garage.js (upgrade garage)
```

Each track is a layout in `src/track/layouts/` (control points, elevation keys,
zones, landmarks and roadside dressing); the road, city, flyover piers, lamps and
AI racing line are all generated from it. The city is rebuilt whenever a race
switches track. To add a track, write a layout and add it to
`src/track/layouts/index.js`.

## Dev helpers

- `?view=track&s=300` — static camera at 300 m along the track (also `view=auto`, `view=top`, `view=free`).
- `?track=cyber` / `nh48` / `mahipalpur` — always race that track.
- `?nodaily=1` — don't show the daily bonus pop-up.
- `?time=night` — start in night mode. `?weather=rain` / `?weather=clear` — skip the
  random weather roll. `?dpr=1` — force the render resolution scale.
- In the console: `__game.debugAutopilot()` lets the AI drive your auto.
