# Auto Rush — Gurugram Grand Prix

A browser racing game where you race an Indian auto-rickshaw against 7 CPU autos
— or up to 7 friends online, with a 4-digit room PIN — through a stylised Gurugram whose tracks follow the real roads (traced from
OpenStreetMap): Cyber City's glass towers, MG Road under the Yellow Line, the
IFFCO Chowk flyover, NH-48 and its U-turn flyovers, the Rapid Metro, and the
lanes of Mahipalpur village — and through Delhi: Jantar Mantar to Parliament,
Connaught Place and New Delhi station, Kartavya Path and India Gate, and the Red Fort.

Built with **Three.js + Vite** (plain JavaScript). The auto-rickshaw is a Bajaj RE
style 3D model, simplified to ~15k triangles and stored as a compressed glTF
(`src/vehicles/models/auto-rickshaw.glb`, 220 KB); each livery repaints it in a
cel shader. The city, trees, signage and textures are generated in code.
Audio combines synthesised engines and ambience with recorded tyre, nitro and
coin effects. The music is three Creative Commons tracks (see the credits below).

## Run it

Use Node.js 22.17 or later (an LTS release is recommended), npm, and a browser
with WebGL2 enabled. Python 3.11+ is needed for multiplayer and server tests.

```bash
npm ci
npm run dev        # opens on http://localhost:5173
```

`npm run build` produces a static site in `dist/` that can be hosted anywhere
(`npm run preview` serves the build locally). Best in a recent Chrome, Edge,
Safari or Firefox with WebGL2.

`npm run build:portal` produces `dist-portal/` for CrazyGames and itch.io. Zip
the **contents** of that directory, with `index.html` at the archive root. It
is the same game with everything that belongs only to autorush.autos taken
out — the AdSense code, the Google Ads tag, `ads.txt`, and the written pages
linked from the menu. This keeps the portal package free of the site's advertising
and navigation. Google Analytics stays, so GA4 shows portal plays and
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

## Home screen and HUD

The home screen keeps **START RACE** prominent. Choose an auto and city, then
start directly; **Race setup** holds laps, rivals, time and weather. Laps,
difficulty and time are saved; weather is rolled again on each visit unless
overridden by `?weather=clear` or `?weather=rain`. Friends is a secondary action. Daily challenges appear on the right
on desktop, with a target chip opening them on smaller screens. Mobile wallets are centered; mobile sound prompts sit below the logo and
notices directly above the auto card. Desktop sound prompts and notices stay
top centered. Both prompts are overlays with stable positions: showing or
dismissing them never shifts the controls or showroom framing. In a race
the HUD keeps to the corners: position and lap top-left with the time under them, a
small map top-right with the points under it, the points news as a short ticker at
the top, and your position and speed riding beside the auto. With a keyboard there are no pedals on screen, just the N₂O gauge
and the drift light in the bottom corners; touch screens keep their pads.

## Controls

| Key | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake, then reverse |
| ← → / A D | Steer |
| Space / N | Nitro (fill the tank by driving through N₂O canisters) |
| Shift (hold) | Drift: the rear lets go and the auto slides; steer to hold the slide angle |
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
| X | □ | Nitro |
| RB (hold) | R1 (hold) | Drift |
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

Touch devices get on-screen gas, brake, nitro and drift buttons plus left/right steering pads.

The gear on the home screen (and **Settings** in the pause menu) opens the settings:
music and effects volume (0–100%, 80% is the mix as designed; saved with the other
settings) and the controls for keyboard, controller and touch.

Tips: press ↑ while the countdown shows **1** for a perfect-start boost, lift off
before the IFFCO Chowk hairpin, and save nitro for the long NH-48 straights.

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
- **Drifting** (hold Shift / RB / DRIFT): the auto slides at the angle the steering
  asks for (up to ~40°), carves round tighter than it can grip, and scrubs a
  little speed. Dust and tyre smoke roll off the rear wheels, rubber marks are
  left on the road, and the tyres squeal. Every drift over 20 m pays points when
  it ends (MEGA DRIFT past 100 m); hit a wall mid-slide and it's lost.
- **Jumps**: real vertical physics. Where a road crests faster than gravity can
  pull an auto after it (the top of a flyover's down-ramp, an underpass's
  mouth) a fast auto leaves the ground for a moment and lands with a thump,
  a squash of its springs and a puff of dust. Air time over half a second pays.
- **Real roads**: each track is as wide as the real road (Kartavya Path and NH-48
  widest), with lane markings and road studs to match. Real side streets open
  off the race road at their junctions — you can see down them, but Delhi Police
  barricades (water-filled barriers in Gurugram) and a NO ENTRY sign close them.
- **Underpasses** where the map has them: the Sikanderpur Underpass on Golf
  Course Road (Cyber City) and Minto Bridge on the way back to Connaught Place,
  where the road dips under the railway. Retaining walls, a lit ceiling, the
  crossing road or the railway on the roof, and the engine echoing off the walls.
- **Shortcuts** through real lanes (yellow SHORTCUT boards, dashed yellow on the
  minimap): the galis of Mahipalpur village and a lane across the lawns by the
  Red Fort. Shorter, but tight. Rivals keep to the race road.
- **Two cities**, picked with the switch over START (saved): **Gurugram** (three tracks)
  and **Delhi** (four). Each race is the next track of that city's cup.
- **Three Gurugram tracks** on real Gurugram roads. Each is traced from OpenStreetMap
  and scaled down uniformly, so its shape matches the real map while a lap stays
  about 2.4 km; the side streets, parks, metro lines and stations around it are
  real too:
  - **Cyber City Circuit**: down Sector Road through Cyber City (Gateway Tower on
    the corner), along DLF Phase 2 under the Rapid Metro, round the Sikanderpur
    bend onto MG Road under the Yellow Line (Sikanderpur and M.G. Road stations),
    up the IFFCO Chowk hairpin flyover onto NH-48, and back up the expressway to
    the Cyber City turn.
  - **NH-48 Expressway**: the real alignment from Shankar Chowk to the Sirhaul
    toll at the Delhi border. Up one service road past Cyber City and the Rapid
    Metro, over all the lanes on a U-turn flyover, back down the other side
    through the toll plaza, and over again at Shankar Chowk.
  - **Mahipalpur Junction**: out of the Rangpuri hairpin onto the elevated
    Mahipalpur Flyover, down to Abdul Gaffar Khan Marg, and back through the
    lanes of Mahipalpur village beside the airport.
- **Four Delhi tracks** (`src/track/layouts/sansad.js`, `cp.js`, `kartavya.js`,
  `redfort.js`), traced the same way; the set pieces are in `src/world/delhi.js`:
  - **Jantar Mantar – Sansad Marg**: from the dharna site on Jantar Mantar Road
    (shamianas, a crowd behind Delhi Police barricades with placards and tricolours,
    a stage) down the march route to Parliament (the new triangular building and
    the old round one), up Sansad Marg through Patel Chowk, and a hairpin at the
    police lines by the observatory (Samrat, Misra, Ram and Jai Prakash Yantras).
    Placards and banners are generic on purpose: no party, person or cause.
    A Delhi cup always opens on this track.
  - **Connaught Place**: round the Outer and Inner Circles between the white
    colonnaded blocks, past Palika Bazar and the flag in Central Park, up
    Chelmsford Road to New Delhi station, over the station flyover above the
    platforms and back by Bhavbhuti and Vivekanand Marg.
  - **Kartavya Path**: east down Kartavya Path to India Gate (canopy and War
    Memorial behind it), round the C-Hexagon, back past Parliament with
    Rashtrapati Bhavan and North and South Block ahead.
  - **Lal Qila Circuit**: Netaji Subhash Marg past Chandni Chowk and the Lahori
    Gate, under the railway viaduct, along the Ring Road behind the fort walls,
    past Shantivan and the Delhi Gate; Jama Masjid over Old Delhi's roofs.
  - Delhi Metro runs underground there: stations show as entrances with their boards.
  - The sign atlas holds one city's signs at a time (World rebuilds it on a city change).
- **Real places**: malls, hotels and hospitals stand where the real ones are on
  the map (with made-up names), and the Rapid Metro runs its real loop round
  Cyber City with its stations.
- **Minimap**: a small real map, north up — streets, expressway, metro lines,
  stations, parks and water — with the race route drawn over it.
- Company signage on office towers, trees, neon chevrons, direction gantries and
  fairy lights.
- **Morning**, **Sunset** and **Night** modes (morning: clear blue sky, cumulus clouds,
  a low eastern sun, street lights off); 1, 3 or 5 laps; best lap per track saved in the browser.
- **Monsoon rain**: about one visit in three starts with a shower (a banner
  announces it), or switch it on in Race setup. Wet roads mirror
  tail lights and neon, tyres throw spray, grip drops a little, and thunder
  rolls in with the lightning.
- **Soundtrack**: three CC BY tracks (below), streamed from `public/music/` and
  shuffled: every race starts a random song (never the one just heard) and the
  next random one follows when it ends. Each is turned down to the level of the
  synthesised music it replaced, so drops never rise over the engines.
- Comic ink outlines, cel shading with painted highlights, a hand-painted brush
  grain and weathering on the whole city, bloom, speed lines during nitro, and a
  synthesised auto engine that shifts through its gears.
- **Night**: street lamps both sides of the road throw pools of light across it,
  road studs shine back, and the auto's headlight lights the road ahead.
- **Sound**: the engines, impacts, horn and ambience are synthesised; the drift
  squeal, the nitro flame and the coins for points are recordings (credits
  below and in `sfx/CREDITS.txt`).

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

The game is served by Cloudflare Workers (static assets, see `wrangler.jsonc`);
the race server runs separately — see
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

**City unlocks.** Gurugram is free from the start. Delhi costs **5,000 Rush
points**, paid once from the same wallet as autos and upgrades. Selecting a
locked city opens a price/balance dialog; browsing never spends points. City
ownership is saved with an explicit paid-purchase receipt in the profile. Old
race records, previously selected cities, and accumulated earnings never grant
a paid city. Unverified automatic grants from the earlier city migration are
removed while the player keeps their points, autos, upgrades and race records. A locked
city cannot be selected through `?city=` / `?track=` or started in single player.
In multiplayer, the host must own the selected city; friends can join that room
without purchasing it, and their own permanent ownership stays unchanged.
Future entries in `CITIES` are locked by default at 5,000 points; set a positive
`unlockPrice` in `src/track/layouts/index.js` to configure a different price.
Only Gurugram is free. Run the profile/economy regressions with `npm test`.

**Daily challenges.** Three a day (easy 200, medium 400, hard 750 points, plus
500 for finishing all three), new at local midnight and the same for everyone
on a given day, never repeating the day before's. They count finished races
only, like the points, and pay into that race's rewards. A banner says when a
race completes one. They are listed on the daily bonus, in a card on the home
screen (a target chip opens them on phones) and under the standings after a
race, next to a bar showing the points against the next auto or city to unlock (or,
once every auto and city is owned, the next upgrade). The pool and goals are in
`src/progress/Challenges.js`.

**The Gurugram Cup and the Delhi Cup.** Every single-player race is part of its
city's cup: one race on each of the city's tracks (three in Gurugram, four in
Delhi) in a shuffled order, against the same seven rivals. Picking the other city
on the menu starts that city's cup. Each finish
scores cup points (10 / 8 / 6 / 5 / 4 / 3 / 2 / 1). After the city's final race
(third in Gurugram, fourth in Delhi), the final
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

## Testing

```bash
npm test                         # every src/**/*.test.js suite, including simulated laps
npm run test:server              # requires server/.venv and requirements-dev.txt
npx playwright install chromium firefox webkit
npm run test:browser             # production build + local relay + browser matrix
npm run test:browser:report      # opens the last HTML report
npm run test:build               # builds site + portal; validates links and assets
npm audit
```

The browser suite starts isolated servers on ports **4175** and **8765**, with
fresh browser profiles. It does not use your gameplay save or a production
multiplayer server. Desktop Chromium, Firefox and WebKit, Chromium phone
emulation and WebKit tablet emulation are configured. To select engines:
`npm run test:browser -- --project=chromium --project=webkit --project=phone --project=tablet`.

Most interaction tests keep simulation and UI running while drawing WebGL at
screenshot checkpoints, to accommodate slow software GPUs. Separate tests
exercise the continuous renderer. Screenshots and world inventories go into
`qa-artifacts/`; failures include traces in `test-results/`. These directories,
`playwright-report/` and `dist-test/` are ignored by Git.

`TEST_PYTHON` overrides the browser suite's Python command. Use matching Node
and Python architectures on Apple Silicon; if Node runs under Rosetta and the
venv is native, prefix the browser command with
`TEST_PYTHON='arch -arm64 server/.venv/bin/python'`. The standalone server
scripts accept an `AUTORUSH_PYTHON` executable path.

See [QA_REPORT.md](QA_REPORT.md) for the tested feature matrix, fixes, evidence
and remaining real-device/platform checks. Browser emulation is not a claim
that every physical phone, GPU, operating system or portal has been certified.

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

Each track is a layout in `src/track/layouts/`: real waypoints (metres east and
south of IFFCO Chowk, see `src/track/route.js`) with a scale and an origin,
elevation keys, zones, landmarks and roadside dressing, all placed by named
marks on the route. The road, city, flyover piers, lamps and AI racing line are
generated from it. The city is rebuilt whenever a race switches track. To add a
track, write a layout, add it to `src/track/layouts/index.js`, and bake its map.

### Map data

The streets, metro lines, stations, parks and places round each track come from
OpenStreetMap, baked into `src/track/geo/<track>.json` (loaded on demand, about
20–110 KB each) by two scripts:

```bash
node scripts/geo/fetch-osm.mjs   # Overpass downloads into scripts/geo/cache (gitignored)
node scripts/geo/build-geo.mjs   # bake src/track/geo/*.json for every track
```

Re-run `build-geo.mjs` after changing a track's route, scale or city bounds.
Overpass often answers 504 when busy; the fetch script retries. Map data
© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL;
the minimap carries the credit and `map-data-credits.txt` ships with every build.
A layout's `rev` versions its lap records (`bestLap.cyber@2`), so times from the
old hand-drawn layouts are kept apart.

## Dev helpers

- `?view=track&s=300` — static camera at 300 m along the track (also `view=auto`, `view=top`, `view=free`).
- `?track=cyber` / `nh48` / `mahipalpur` — always race that track.
- `?nodaily=1` — don't show the daily bonus pop-up.
- `?room=1234` — open straight into multiplayer room 1234 (this is the invite link).
- `?time=night` — start in night mode. `?weather=rain` / `?weather=clear` — skip the
  random weather roll. `?dpr=1` — force the render resolution scale.
- In the console: `__game.debugAutopilot()` lets the AI drive your auto.

## Sound effect credits

Trimmed, looped and levelled for the game.

- Tyre squeal: "car tire squeal skid loop" by [audible-edge (Tom Haigh)](https://opengameart.org/content/car-tire-squeal-skid-loop),
  [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) — credited on the About page and in `sfx/CREDITS.txt`
- Nitro flame: "thrusterFire" from [Sci-Fi Sounds](https://kenney.nl/assets/sci-fi-sounds) by Kenney (CC0)
- Coins: "handleCoins" from [RPG Audio](https://kenney.nl/assets/rpg-audio) by Kenney (CC0)

## Music credits

All three songs are licensed under
[Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/)
and re-encoded to 96 kbps AAC, otherwise unchanged. The game credits the
current song in its "now playing" banner and on the pause screen; the full
list ships with every build as `music/CREDITS.txt`.

- "Cyberpunk" by [Alex Productions](https://www.youtube.com/channel/UCx0_M61F81Nfb-BRXE-SeVA). Music powered by [BreakingCopyright](https://youtu.be/cqvwXeU6rCA)
- "Sound Architect" by [Glitch](https://soundcloud.com/glitch). Music powered by [BreakingCopyright](https://youtu.be/BlOa7tVJE0I)
- "Neon Underworld" by [Punch Deck](https://www.youtube.com/channel/UC3M9CX5HWSw25k5QL3FkDEA). Music powered by [BreakingCopyright](https://youtu.be/kbx2guA73N8)
