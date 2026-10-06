# Auto Rush — Gurugram Grand Prix

A browser racing game where you race an Indian auto-rickshaw against 7 CPU autos
— or up to 7 friends online, with a 4-digit room PIN — through a stylised Gurugram: Cyber City glass towers, Rapid Metro and Yellow Line
stations, a flyover that crosses over its own start straight, and the old Sadar
Bazaar with the Sheetla Mata Mandir.

Built with **Three.js + Vite** (plain JavaScript). The auto-rickshaw is a Bajaj RE
style 3D model, simplified to ~15k triangles and stored as a compressed glTF
(`src/vehicles/models/auto-rickshaw.glb`, 220 KB); each livery repaints it in a
cel shader. Everything else — the city, trees, signage, textures and sound
effects — is generated in code. The music is three Creative Commons tracks
(see [Music credits](#music-credits)).

## Run it

```bash
npm install
npm run dev        # opens on http://localhost:5173
```

`npm run build` produces a static site in `dist/` that can be hosted anywhere
(`npm run preview` serves the build locally). Best in a recent Chrome, Edge,
Safari or Firefox with WebGL2.

`npm run build:portal` builds the zip for CrazyGames and itch.io instead. It
is the same game with everything that belongs only to autorush.autos taken
out — the AdSense code, the Google Ads tag, `ads.txt`, and the written pages
linked from the menu — because those portals run their own advertising and
forbid anyone else's. Google Analytics stays, so GA4 shows portal plays and
race events too (filter by hostname to separate them from the site).
Use it, not `npm run build`, for a portal submission.

For multiplayer, also run the race server (Python 3.11+, see
[server/README.md](server/README.md)):

```bash
cd server && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && cd ..
npm run server     # port 8000; `npm run dev` proxies /ws to it
```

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

**Controller** (Xbox / PlayStation names; anything in the browser's standard layout works):

| Xbox | PlayStation | Action |
| --- | --- | --- |
| RT or A | R2 or ✕ | Accelerate (analogue trigger) |
| LT or B | L2 or ○ | Brake, then reverse |
| Left stick or D-pad | same | Steer (analogue stick) |
| X or RB | □ or R1 | Nitro |
| LB | L1 | Horn |
| Y | △ | Camera |
| View | Create | Put the auto back on the road |
| Menu | Options | Pause (settings, on the home screen) |

In menus the D-pad / stick moves a focus ring between buttons, A selects, B goes
back, LB / RB change auto. Code: `src/core/gamepad.js` (reading the pads),
`src/ui/padnav.js` (menu focus), `Input.poll()`.

Rumble (`src/core/haptics.js`, Gamepad API `dual-rumble`; Chrome and Edge): bumps and
wall hits scaled by the impact, takedowns and flips at full strength, a held buzz
while nitro burns or the auto grinds along a wall, countdown ticks, and a light tick
on menu presses. Settings → Controller → Vibration: Off / Light / Full (saved).

Touch devices get on-screen gas, brake and nitro buttons plus left/right steering zones.

The gear on the home screen (and **Settings** in the pause menu) opens the settings:
music and effects volume (0–100%, 80% is the mix as designed; saved with the other
settings) and the controls for keyboard, controller and touch.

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
- **Takedowns**: ram an auto from behind at speed (75+ km/h, closing faster than
  ~23 km/h, nitro or not) and it flips: real tumbling physics, painted body panels,
  glass and parts flying, a fireball, black smoke and road dust. A few seconds
  later the driver heaves it back onto its wheels and races on. The first
  takedown of a race plays in slow motion, with the camera swinging round the
  flipping auto from behind to the front as everyone swerves past and your auto
  bursts out of the smoke; later ones are the crash alone. Online the flip
  happens in every friend's game (no slow motion: nobody's race can pause).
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
- **Soundtrack**: three CC BY tracks (below), streamed from `public/music/` and
  shuffled: every race starts a random song (never the one just heard) and the
  next random one follows when it ends. Each is turned down to the level of the
  synthesised music it replaced, so drops never rise over the engines.
- Comic ink outlines, cel shading with painted highlights, a hand-painted brush
  grain and weathering on the whole city, bloom, speed lines during nitro, and a
  synthesised auto engine that shifts through its gears.

## Play with friends

**PLAY WITH FRIENDS** on the main menu (shown when the build knows a race
server) opens the multiplayer screen:

1. Type a name and **CREATE A ROOM**. You get a 4-digit PIN (and a link to
   copy or share).
2. Friends open the link, or tap PLAY WITH FRIENDS and type the PIN — on
   their own phone or computer. Up to 8 racers; no sign-up.
3. Everyone picks one of their own autos. The host picks the track (or
   Random), laps, time of day and weather, and presses **START RACE**.
4. Everyone's city loads, the lights go green together, and you race. Names
   float over your friends' autos; horns are heard by whoever is near.
5. The leaderboard fills in as friends cross the line (the rest get a minute
   after the winner). **BACK TO ROOM** for a rematch.

Online races pay Rush points like any other race (difficulty ×1). Nobody can
pause an online race: P / Esc opens a menu while your auto coasts. A dropped
connection reconnects to the same seat, and reloading the page in a room
takes you back into it.

The game is served as before (Vercel); the race server runs separately — see
[server/README.md](server/README.md) for how it works and how to deploy it,
then set `VITE_MP_URL=wss://<server>/ws` in the game's build environment.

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

**Daily challenges.** Three a day (easy 200, medium 400, hard 750 points, plus
500 for finishing all three), new at local midnight and the same for everyone
on a given day, never repeating the day before's. They count finished races
only, like the points, and pay into that race's rewards. A banner says when a
race completes one. They are listed on the daily bonus, in a card on the home
screen (a target chip opens them on phones) and under the standings after a
race, next to a bar showing the points against the next auto to unlock (or,
once every auto is owned, the next upgrade). The pool and goals are in
`src/progress/Challenges.js`.

**The Gurugram Cup.** Every single-player race is part of a cup: three races,
one on each track in a shuffled order, against the same seven rivals. Each finish
scores cup points (10 / 8 / 6 / 5 / 4 / 3 / 2 / 1). After the third race the final
standing pays a bonus (1,500 / 1,000 / 700 / 400 / 300 / 200 / 150 / 100 for 3-lap
races, scaled with laps like the finishing bonus, times the difficulty). The
results screen adds a CUP column, and its main button becomes NEXT RACE 2/3 and
then NEW CUP. Going back to the menu keeps the cup (START reads RACE 2/3), and a
race that isn't finished doesn't count. The cup is not saved across visits. It
lives in `src/race/Cup.js`.

**Double the points (CrazyGames only).** After a single-player race, a ×2 AD pill
next to the total offers a rewarded ad that pays the race's points again, once.
It's offered only where ads can run: when the SDK says ads are off (Basic
Launch) or blocked, the pill hides, and after "Basic Launch" it stays hidden for
12 hours (`CG.rewardedAd`, `CG.canOfferRewarded` in `src/core/crazygames.js`).

The economy lives in `src/vehicles/liveries.js` (prices, stats, upgrade costs),
`src/progress/Profile.js` (wallet, unlocks, levels, streaks — saved through the
CrazyGames data module / localStorage), `src/progress/RaceRewards.js`
(what pays what during a race) and `src/progress/Challenges.js` (daily challenges).

## Project layout

```
src/
  Game.js            game loop, states (menu / garage → countdown → race → results)
  track/             layouts/ (one file per track + the TRACKS list), Track queries, road mesh
  world/             city builders: buildings, landmarks, expressway, metro, temples,
                     vegetation, props, lamp light pools, signs, sky
  vehicles/          auto model (+ models/auto-rickshaw.glb), liveries, physics, CPU drivers,
                     CrashBody.js (a flipped auto's rigid-body tumble)
  race/Pickups.js    nitro canisters
  race/Crashes.js    takedowns: when a hit flips an auto, its effects, the slow-motion cut scene
  fx/                post-processing, particles, rain, speed ring, crash debris
  core/              input, chase camera, audio + music tracks, geometry builder
  progress/          player profile (points, unlocks, upgrades, streaks), race rewards,
                     daily challenges
  net/               multiplayer: Multiplayer.js (connection, clock sync, room),
                     RemoteDriver.js (friends' autos from their streamed poses)
  ui/                hud.js (HUD, minimap, name tags), points.js (in-race points),
                     garage.js (upgrade garage), lobby.js (multiplayer screens),
                     challenges.js (challenge rows, next-goal bar)
server/              the multiplayer server (FastAPI + WebSockets) — see server/README.md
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
- `?room=1234` — open straight into multiplayer room 1234 (this is the invite link).
- `?time=night` — start in night mode. `?weather=rain` / `?weather=clear` — skip the
  random weather roll. `?dpr=1` — force the render resolution scale.
- In the console: `__game.debugAutopilot()` lets the AI drive your auto.

## Music credits

All three songs are licensed under
[Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/)
and re-encoded to 96 kbps AAC, otherwise unchanged. The game credits the
current song in its "now playing" banner and on the pause screen; the full
list ships with every build as `music/CREDITS.txt`.

- "Cyberpunk" by [Alex Productions](https://www.youtube.com/channel/UCx0_M61F81Nfb-BRXE-SeVA). Music powered by [BreakingCopyright](https://youtu.be/cqvwXeU6rCA)
- "Sound Architect" by [Glitch](https://soundcloud.com/glitch). Music powered by [BreakingCopyright](https://youtu.be/BlOa7tVJE0I)
- "Neon Underworld" by [Punch Deck](https://www.youtube.com/channel/UC3M9CX5HWSw25k5QL3FkDEA). Music powered by [BreakingCopyright](https://youtu.be/kbx2guA73N8)
