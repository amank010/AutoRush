# Auto Rush — Gurugram Grand Prix

A browser racing game where you race an Indian auto-rickshaw against 7 CPU autos
— or up to 11 friends online, with a 4-digit room PIN — through a stylised Gurugram whose tracks follow the real roads (traced from
OpenStreetMap): Cyber City's glass towers, MG Road under the Yellow Line, the
IFFCO Chowk flyover, NH-48 and its U-turn flyovers, the Rapid Metro, and the
lanes of Mahipalpur village — and through Delhi: Jantar Mantar to Parliament,
Connaught Place and New Delhi station, Kartavya Path and India Gate, and the Red Fort;
Mumbai's Marine Drive; Bengaluru's Indiranagar, under the Purple Line; in
Manali, up the Dhundi hairpins in the snow, through the Atal Tunnel and over the
Chandra into Lahaul, and back; and abroad, Bandung's Jalan Asia-Afrika and
Bangkok's Yaowarat Road.

Built with **Three.js + Vite** (plain JavaScript). The auto-rickshaw is a Bajaj RE
style 3D model, simplified to ~15k triangles and stored as a compressed glTF
(`src/vehicles/models/auto-rickshaw.glb`, 220 KB); each livery repaints it in a
cel shader. People and a few props are compressed models too (see *People and
converted models* below). The rest of the city, trees, signage and textures are
generated in code.
Audio combines synthesised engines and ambience with recorded tyre, nitro and
coin effects. The music is six Creative Commons songs (see the credits below).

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

For Google sign-in and cloud saves, also run the accounts API (a Cloudflare
Worker with its own local database, see [api/README.md](api/README.md)):

```bash
npm run api        # port 8787; `npm run dev` proxies /api to it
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
| F (hold) | Fire: the guns on both sides of the cab, at what's ahead (see *Guns* below) |
| H | Horn |
| C | Camera: low / normal / high / roof (also in Settings) |
| B (hold) | Look behind, at what's chasing you |
| P / Esc | Pause |
| M | Mute |
| Q | Next song (in a race; also the ♪ button beside pause) |
| R | Put the auto back on the road |
| T (or Enter in a race) | Chat, in an online room |
| V | Voice chat: mic on / off (joins voice if not in it) |

**Controller** (Xbox / PlayStation names; anything in the browser's standard layout works):

| Xbox | PlayStation | Action |
| --- | --- | --- |
| RT or A | R2 or ✕ | Accelerate (analogue trigger) |
| LT or B | L2 or ○ | Brake, then reverse |
| Left stick or D-pad | same | Steer (analogue stick) |
| X | □ | Nitro |
| RB (hold) | R1 (hold) | Drift |
| LB (hold) | L1 (hold) | Fire |
| Left stick click or D-pad up | L3 or D-pad up | Horn |
| D-pad down | D-pad down | Next song |
| Y | △ | Camera |
| Right stick: pull back or click (hold) | same | Look behind |
| View | Create | Put the auto back on the road |
| Menu | Options | Pause (settings, on the home screen) |

In menus the D-pad / stick moves a focus ring between buttons, A selects, B goes
back, LB / RB change auto. Code: `src/core/gamepad.js` (reading the pads),
`src/ui/padnav.js` (menu focus), `Input.poll()`.

Rumble (`src/core/haptics.js`, Gamepad API `dual-rumble`; Chrome and Edge): bumps and
wall hits scaled by the impact, takedowns and flips at full strength, a held buzz
while nitro burns or the auto grinds along a wall, countdown ticks, and a light tick
on menu presses. Settings → Controller → Vibration: Off / Light / Full (saved).

Touch devices get on-screen gas, brake, nitro and drift buttons plus left/right steering pads,
with FIRE above the steering pads (the user's pick from mockups: the right thumb keeps the gas).

The gear on the home screen (and **Settings** in the pause menu) opens the settings:
music and effects volume (0–100%, 80% is the mix as designed; saved with the other
settings) and the controls for keyboard, controller and touch.

Tips: a canister or a weapon? They lie side by side and you get one; lift off before
the IFFCO Chowk hairpin, and save nitro for the long NH-48 straights. (Online, ↑ while
the countdown shows **1** is a perfect-start boost; single player has none.)

## What's in the game

- **8 autos, 8 liveries** — Dilli Classic, Mumbai Kaali-Peeli, Pink Rani, Bijli Blue,
  Raja Red, Neon Tuk, Chennai Sunshine, Bengal Tiger — each with its own speed /
  acceleration / grip and rear slogan. Three (Dilli Classic, Mumbai Kaali-Peeli,
  Chennai Sunshine) are yours from the start; the better ones are unlocked with points.
- **Points, upgrades and streaks** (see below).
- **CPU rivals** (Raju, Pappu, Bunty…) that follow a racing line, brake for corners,
  overtake, grab nitro and weapons, and honk at you. Easy / Normal / Hard. They hold lanes
  across the whole road, and on two-way roads they race both carriageways, crossing through
  the gaps in the median (`vehicles/lanes.js`), now and then for the nitro on the far side.
  How sharp they are about what lies in the road goes by the difficulty (`RIVAL.seek` in
  `AIDriver.js`, `_seekPickup`): on Easy they take a can or a weapon only if it's nearly in
  their way; on Hard they spot one 110 m off, cross the road for it, and want a weapon most;
  at a station they take whichever of the two they can use that nobody else is going for.
- **Pickup stations** (`race/nitroSpots.js` `stations`, the user's design): a nitro canister
  and a weapon side by side across the race road, 6.4 m apart, so you get one or the other;
  one station every 420 m on straights and gentle bends, the can on alternate sides, the
  weapons round in turn. 4 to 6 a lap (11 on Marine Drive's long one): few, far apart, and
  worth no points (nitro is its own reward). A planted median has proper U-turn gaps
  (`markOpenings` in `world/corridor.js`), and past one roughly midway between two
  stations the far carriageway has a canister of its own (none within 200 m of another),
  so going over can pay.
  A can goes only where the asphalt plainly leads: none on NH-48's expressway, which has
  a kerb, a footpath and a strip of grass between it and the race road, with no gap.
- **Takedowns**: ram an auto from behind at speed (75+ km/h, closing faster than
  ~23 km/h, nitro or not) and it flips: real tumbling physics, painted body panels,
  glass and parts flying, a fireball, black smoke and road dust. A few seconds
  later the driver heaves it back onto its wheels and races on. The first
  takedown of a race plays in slow motion, with the camera swinging round the
  flipping auto from behind to the front as everyone swerves past and your auto
  bursts out of the smoke; later ones are the crash alone. Online the flip
  happens in every friend's game (no slow motion: nobody's race can pause).
- **Guns** (`src/weapons/`): every auto, and every police jeep, has a mounted
  machine gun on each side, pointing forward (models built in Blender by
  `scripts/models/build-guns.py` into `src/weapons/models/guns.glb`: generic designs, no real
  maker's gun copied). On an auto each one is clamped to the rod beside the driver's seat,
  low enough to leave a clear gap under the mirror (`gunModels.js` `rodMount`: a split
  clamp, an arm out to the pad the gun is bolted to, a lower clamp and a brace; only the gun
  recoils). Hold F / LB / FIRE: they fire left and right in turn at whatever is in a narrow
  cone ahead, out to 45 m (aim by steering; red brackets show the lock), and overheat if
  held too long. Every vehicle has health (the bar under the speed);
  badly damaged ones smoke and burn; at none an auto flips and lies burning
  (`CrashBody.hold`): a rival is patched up after a few seconds and races on, the player's
  race is over (last place, points kept, no finishing bonus, the cup waits; online: back to
  the start line, patched up). Your auto going over costs health too, however it happened
  (rammed over by the police, nose first into something at speed, flipped by a friend):
  about 20 at city speed, 35 flat out, less with armour (`FLIP_DAMAGE`). Repair kits on the
  road (`RepairPickups.js`, halfway between two stations) mend some of it, and the ARMOUR upgrade makes it last. Pickups in the road like the nitro
  (`WeaponPickups.js`): rifle, shotgun, grenades (thrown back) and rockets (forward, homing a
  little). Get in front of a CPU rival and it opens fire, for as long as you stay in its
  sights (`RIVAL_GUNS` by difficulty: how quick to react, how long its bursts, its aim, its
  punch, how readily it spends a rocket on you). With you locked on, rounds land, from
  rivals and police alike (fewer far off or across a fast crossing): no tracers flying past
  from right behind. Each does little, so it's how long you stay in their sights that
  counts. A rival holding a picked-up weapon fires it at you whenever you're in its sights;
  a rocket goes even with you well off its nose, aimed where you'll be, and steers after
  you. What you leave at a station (taking the can or the weapon), the rivals behind go
  for at once (`Game._leftOver`). In single player every rival's gun is
  turned on the player: they never shoot each other, and their blasts don't hurt each other.
  The police open fire as soon as a chase is on, whoever fired first, from further off than
  an auto's guns reach (55–70 m by difficulty) and near enough non-stop (the user's rules): a jeep's guns fire forward and its officer leans out of a window with a
  rifle (`policeModel.js` gunner); a motorbike has no guns of its own: its rider takes his
  right hand off the bars and raises a pistol at you, as far round as his arm reaches
  from the saddle (`buildRiderGun`; Blender-built pistol). Police vehicles have the most health and take a fraction of
  each hit (`TOUGH`); shot out, a unit spins to a stop, smoking, and drops out of the chase.
  **A hit that lands** (`weapons/HitFeel.js`): the vehicle struck blinks white and is squashed on
  its springs; a heavy blow (a shotgun close up, a rocket, a hard ram) holds the action for three
  frames or so, swings a crescent of light across what it hit, throws faster sparks and crunches low; hits
  that keep coming climb in pitch; the health bar leaves a white trail that catches up, and what
  the run has taken off adds up in one small number at its end. It is only seen and heard: health,
  aim and shoves are the same without it. A stream of rounds blinks fewer than three times a second
  (safe for people whom flashing lights harm), and online the action never holds.
  GUNS and ARMOUR upgrades in the garage's WEAPONS tab. Numbers in `src/weapons/arsenal.js`;
  balance measured with whole-race runs (no-render, virtual clock, see *Gun balance* below).
- **Police chases** (single-player): cross a stop line on red (0.5 s after it turned)
  or flip a rival and a chase starts. The light ahead can turn against you as you come up
  to it (`Police._signals`, `LURE`: 45 / 65 / 80 % of the time on Easy / Normal / Hard,
  2.8–5 s out, never the first lap's start-area greens): a green that would have stayed
  green turns amber, a red about to go green stays red, so you meet far more reds; smashed props and hard shunts into rivals build
  heat until one does. A takedown during a chase (flipped, shot to pieces, blown up)
  always takes the case up a level, as far as the top one (`Police.takedown`).
  Four-wheel-drive jeeps (a white and a navy livery) and big yellow motorbikes, all painted on canvases at load (`src/vehicles/policeLivery.js`, generic:
  POLICE / पुलिस / 112, no real crest or maker's badge; sirens, flashing light bars),
  come from behind, pull out of side streets, shove, swipe and cut in and brake, work
  together in a rolling block, and park across the road with one gap at high heat. They
  outrun an auto flat out (1.12 / 1.22 / 1.32 x, Easy / Normal / Hard), though not one on
  nitro, and work as a squad (`Police._formation`), in waves with a breather between.
  What they dare rises with the heat (`TACTICS` in `src/race/Police.js`): they aim where
  you are going, slide through corners, burn nitro and come sideways across your road;
  bikes wheelie and stoppie. All on their wheels: they never jump or flip. Heat also rises the longer they have you in sight. Out of sight for 3.5 / 4.5 / 5.5 s
  (Easy / Normal / Hard): escaped, 150 × (heat + 1) points. Stopped with police on you
  for 3 s: BUSTED, the race ends, the race's points lost and a fine of
  150 / 250 / 400 × heat off the wallet. A busted race doesn't count for the cup: no cup
  points, and the button is RETRY RACE (the same track) until it is finished. Rivals
  ignore the signals. On a two-way road up to half the squad runs the other carriageway
  alongside you, in turns (`Police._sides`), and comes back over the median at you.
  Upgrades don't leave them behind: their engine, tyres, sight and catch-up distances follow your
  auto's (`PoliceUnit.tuneTo`, `paceOf`), and on Normal and Hard a tuned auto has backup from the
  start (`tuned` in `POLICE`). A stock auto gets none of that.
  Tuning is `POLICE`, `TACTICS` and `HEAT` in `src/race/Police.js`.
- **Traffic signals** stand where the real map has them: OpenStreetMap's traffic lights within
  50 real metres of the race road, at street level, one to a junction
  (`src/world/realSignals.js`). OpenStreetMap maps few of them around Gurugram, so those tracks
  have 1 or 2 a lap, Delhi's 3 to 8.
- **People** stand where there's a reason to: round a fruit or panipuri cart, a food stall or a
  bus stop, at a metro station, waiting at a signal's crossing (`src/world/streetProps.js`), or at
  Delhi's set pieces. Nobody just stands about on the footpath.
- **Where an auto can drive**: the road's edge is a wall (no driving onto the
  footpath). On a two-way road (the service roads beside the NH-48 expressway too, over their
  grass strip onto the expressway's lanes, up to its crash barrier) an auto can cross the planted median, slower on the
  grass and with a kerb to bump over each side, to the far carriageway and back; red
  and white barriers ease it back over where that carriageway ends. Everything in
  reach is solid (median trees, metro piers, gantry legs), and nobody standing about
  can be reached. Tuning is in `src/world/corridor.js`.
- **Things to knock down**: lamp posts (they go dark in a shower of sparks),
  chevron boards, road signs, twin dustbins, fruit carts (fruit everywhere),
  traffic signals, hoardings, road works'
  water barriers and cones, plastic posts on median noses. Each stands up to a
  nudge and goes down to a real hit, costing you some speed; a copy of it falls
  over, lies there a while and then sinks away (fewer at once on phones).
- **Wrecks**: run nose first into something that doesn't give way (a pier, a
  tree, a bollard) at 72+ km/h into it, and the auto goes over, tumbles and is
  heaved back onto its wheels, as a rammed one is. Online, friends see it too
  (with a server that lists the `wreck` feature).
- **Every knock sounds like what was hit**: recorded metal, concrete, wood,
  glass and plastic knocks and breaks, and autos' tin bodies, louder and
  heavier the harder the hit, several takes of each.
- **Camera**: Low (the old view), Normal (higher, the default), High and Roof,
  picked in Settings or cycled with C / Y.
- **Drifting** (hold Shift / RB / DRIFT): the auto slides at the angle the steering
  asks for (up to ~40°), carves round tighter than it can grip, and scrubs a
  little speed. Dust and tyre smoke roll off the rear wheels, rubber marks are
  left on the road, and the tyres squeal. Every drift over 20 m pays points when
  it ends (MEGA DRIFT past 100 m); hit a wall mid-slide and it's lost.
- **Jumps**: real vertical physics. Where a road crests faster than gravity can
  pull an auto after it (the top of a flyover's down-ramp, an underpass's
  mouth) a fast auto leaves the ground for a moment. In the air the wheels
  hang off the body, the nose follows the flight down, the engine revs out on
  the throttle and the camera's height lags the auto's. The landing is taken
  by `vehicles/Suspension.js`, a half-car drawn on top of the physics: the
  body heaves and pitches on the front spring and the rear pair's, with bump
  stops and squashing tyres. Nose first, the front lands and the rear slams
  down after. A big drop bottoms the frame out (a clang, sparks), and the body
  bounces and settles. The camera dips, nods and shakes with it, and a hard
  landing costs a little speed and grip (`LAND` in Vehicle.js). The same
  springs squat the body under the throttle, dive it on the brakes, squeeze it
  in a dip taken fast and let it out over a crest. Air time over half a second pays.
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
- **Seven cities in three countries**, picked with the tabs over START (saved). India:
  **Gurugram** (three tracks), **Delhi** (five), **Mumbai** (one), **Bengaluru** (one) and
  **Manali** (one). Indonesia: **Bandung** (one). Thailand: **Bangkok** (one). A first visit
  starts in the player's own country (`core/homeCountry.js`: the device's time zone, else its
  language). Under the cities, a **track row** shows every track of the
  city: START races the one picked there (saved), and after each race it moves on
  to the cup's next suggestion. Tracks are bought one by one (see *Track unlocks*).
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
  - **What stands along them** is `src/world/gurugram*.js` (`gurugram.js` builds it, the tables of
    what stands where are in `gurugramPlan.js`, by metres along the lap and side): the towers, malls,
    hotels and shops in their real order, made after Street View, photographs and drives of the roads
    (looked at, never used as textures) with invented names. `gurugramMap.js` holds the map's own
    building outlines for what fills in behind. The laps' shape, widths, medians and shortcut
    are not touched by any of it.
  - **Direction boards** (`gurugramSigns.js`) are the kinds that stand there: a straight mast of three
    steel tubes, a pipe portal, boards on flyover edges and foot bridges. Whatever road an arrow on a board or on the
    asphalt names is built (`ROADS` in the plan, `gurugramWays.js` sets it out, `gurugramRoads.js` builds
    it): its lanes, kerbs, median and trees run on as on the map, behind the race's barriers.
    `gurugramWays.test.js` checks that every arrow has its road and that none lies on the lap.
- **Five Delhi tracks** (`src/track/layouts/sansad.js`, `cp.js`, `cpc.js`, `kartavya.js`,
  `redfort.js`), traced the same way; the set pieces are in `src/world/delhi.js`:
  - **Jantar Mantar – Sansad Marg**: from the dharna site on Jantar Mantar Road
    (shamianas, a crowd behind Delhi Police barricades with placards and tricolours,
    a stage) down the march route to Parliament (the new triangular building and
    the old round one), up Sansad Marg through Patel Chowk, and a hairpin at the
    police lines by the observatory (Samrat, Misra, Ram and Jai Prakash Yantras).
    Placards and banners are generic on purpose: no party, person or cause.
    It comes free with Delhi (the first Delhi track a player owns).
  - **New Delhi Station** (`cp.js`): round the Outer and Inner Circles between the white
    colonnaded blocks, past Palika Bazar and the flag in Central Park, up
    Chelmsford Road to New Delhi station, over the station flyover above the
    platforms and back by Bhavbhuti and Vivekanand Marg.
  - **Connaught Place** (`cpc.js`, the blocks in `cpReal.js`): the circles alone, at their real size.
  - **Kartavya Path**: east down Kartavya Path to India Gate (canopy and War
    Memorial behind it), round the C-Hexagon, back past Parliament with
    Rashtrapati Bhavan and North and South Block ahead. The canals along the lawns and Vijay
    Chowk's fountains are where the map has them.
  - **Lal Qila Circuit**: Netaji Subhash Marg past Chandni Chowk and the Lahori
    Gate, under the railway viaduct, along the Ring Road behind the fort walls,
    past Shantivan and the Delhi Gate; Jama Masjid over Old Delhi's roofs. The fort (`delhiFort.js`)
    stands on its real line, both gates behind their barbicans, the palaces' marble over the river wall;
    `layout.delhi.redFort` holds the line, the palaces and the open forecourt (`world.courts`). The same file
    has the Ajmeri Gate, on the New Delhi Station lap.
  - **What stands along them** is written as Gurugram's is, by metres along the lap and side: the
    tables in `src/world/delhiPlan.js`, the ministries, bungalows and old houses in `delhiBlocks.js`,
    the map's own outlines for what fills in behind in `delhiMap.js`, the painted windows, name boards and
    shop signs in `delhiSheet.js`, street-name plates, carts and cycle rickshaws in `delhiThings.js`.
    After photographs, the map and Street View (looked at, never used as textures); shops' names are
    invented. Google has no Street View of Connaught Place and next to none of Sansad Marg and the Red Fort's
    roads, so those are from photographs and drives. The laps themselves are unchanged.
  - **Delhi Metro** runs underground there, so a station shows as its ways in (`delhiMetro.js`): granite steps
    up, a canopy, stairs either side of two escalators going down between lit walls to the ticket gates,
    and the gate's number, the station's name and its lines on the front. Three builds, as the real ones are:
    red sandstone (Central Secretariat, Patel Chowk, Seva Teerth), steel and glass (Lal Quila, Jama
    Masjid), a glazed vault (Rajiv Chowk, Barakhambha Road, New Delhi). The roundel is the game's own.
  - The sign atlas holds one city's signs at a time (World rebuilds it on a city change).
- **Indiranagar, Bengaluru** (`src/track/layouts/indiranagar.js`, the city in
  `src/world/bengaluru.js` and `src/world/indiranagarStreet.js`): 4.0 km at real
  size, every corner a left turn: from the start under Indiranagar station on CMH
  Road (`layout.startGantry.hang`: the banner hangs from its concourse, no posts),
  down Double Road to Domlur, up 100 Feet Road and west under the Purple Line
  back to the station. The old start on 100 Feet Road keeps the mark `review`:
  the review's distances, and the tables in `indiranagarStreet.js`, count from it. Each
  street has its own widths stretch by stretch (`layout.sections`, `Track.warpD`),
  and what stands on each stretch of median, the walls, temples, kiosks, murals
  and buildings the captures single out are tables in `indiranagarStreet.js`
  (s from the review mark, side). Real median openings (`layout.openings`), no lane
  lines or cat's eyes (zone style `worn`, `env.studs: false`). Shop names are
  invented; the road boards are in Kannada and English.
- **Atal Tunnel, Manali** (`src/track/layouts/atal.js`, the world in
  `src/world/manali.js`, `atalPortal.js`, `chandraBridge.js` and `terrain.js`): a
  **shuttle** (`layout.shuttle`, `Track.shuttle`): a lap is one way along the
  road, up to the end in Lahaul (laps 1, 3, 5) or back down to the start (2, 4),
  `Track.lapMarks` / `progressAtLap` / `lapsAt`. Past each end the lap goes round
  a turning bay with a snow island (`Track.bay`; END board, chevrons, barricades
  across the closed road beyond) and comes back on the same full-width road: the
  way back's samples that run over the way up are `Track.mirror` (not drawn nor
  dressed twice; `mate` / `mateD` pair them, edges copied sides swapped), it goes
  through the gate's right bay (`ATAL_ROAD.shiftDownAt`), and an auto meeting one
  from the other way keeps left (AIDriver, `Track.wayAt`). The field parks past
  the Lahaul end at the finish (`layout.finishGrid`). One way is 5.9 km: up NH-3's
  last two hairpins above Dhundi (widened), the South Portal, 1.6 km of tunnel
  (9.02 km for real: Lahaul's side of the map is brought closer, `geo.shift`,
  and `scripts/geo/build-geo.mjs` cuts map features at the seam), the North
  Portal, the Chandra bridge, and west along NH-3 to the finish. The road's
  height is the real profile (`layout.heightAt`); the mountains round it are
  the real ground (`scripts/geo/build-dem.mjs` bakes `src/track/geo/atal.dem`
  from the open Terrain Tiles), drawn as nested grids with a fine one along
  every road (`world/terrain.js`; the coarse grid is cut away under the
  asphalt by a distance-to-the-edge field). Snow banks an auto can run up
  onto a little (`corridor.js` EDGE), crash barriers over the drops, the bore
  hides the outside world when deep inside it. Rain is snowfall on this track
  (`env.snow`, `fx/Snow.js`).
- **Yaowarat, Bangkok** (`src/track/layouts/yaowarat.js`, the world in
  `src/world/bangkok*.js`: `bangkok.js` says which file does what): 3.34 km at real size,
  all of it in the streets' own one-way direction: down Yaowarat Road under the neon, over
  the Ong Ang canal, up Maha Chai Road, back along Charoen Krung under two Chinese gates and
  round the Odeon Circle's. Each street has its own widths (`layout.sections`), the race line
  is fitted between the real fronts, and every house, sign and stall is placed once for the
  phone and the computer alike (only fine detail is the computer's). It opens at night until
  the player picks an hour there (`env.firstTime`, kept track by track in `settings.hours`).
  Near the temples and under the two gates nobody shoots: `layout.holdFire`, applied in
  `race/holdFire.js` (guns, pickups, roadblocks, grenades, wreck scenes). Shop names are
  invented, and the gates' name panels are blank. The shop signs' Thai and Chinese is drawn
  into textures with the device's own fonts at build time of the city, and in Latin letters
  where the device has no Thai (`vehicles/thai.js`).
- **The tuk-tuk** (`src/vehicles/tuktukKit.js`): a whole body of its own, drawn in code, on
  the auto's physics; 14,400 coins, and the home turns to it on the way into Bangkok once the
  player has them (`Game._suggestAuto`, as Indonesia's). Rivals there
  drive it in seven colours (`THAI_RIVALS`), with a three-cylinder engine note
  (`core/audio.js` `ENGINES`). A lighter one with the same shapes is built for phones. The
  police have Thai cars, a traffic bike and uniforms, and crashes say KHROM! (`race/bangs.js`).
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
- **Soundtrack**: Creative Commons songs (below), streamed from `public/music/`.
  Races play them in rounds: the newest songs in a shuffled order, then one of
  the older ones (they take turns), so no song comes twice in a row and three
  in four are new. Every race starts the next song in the round, and the ♪
  button beside pause (`Q`, or the D-pad's ▼) skips to the next one mid-race.
  Outside races (home, garage, a room's lobby) one menu song loops, picking up
  where it was left after each race. Each song's `gain` brings its loud parts
  to the level of the synthesised music the first soundtrack replaced, so
  drops never rise over the engines.
- Comic ink outlines, cel shading with painted highlights, a hand-painted brush
  grain and weathering on the whole city, bloom, speed lines during nitro, and a
  synthesised auto engine that shifts through its gears.
- **Night**: street lamps both sides of the road throw pools of light across it,
  road studs shine back, and the auto's headlight lights the road ahead.
- **Sound**: the engines, impacts, horn and ambience are synthesised; the drift
  squeal, the nitro flame and the coins for points are recordings (credits
  below and in `sfx/CREDITS.txt`).

## People and converted models

Crowds and pedestrians are real body shapes
(`src/people/models/people.glb`, 7 bodies with 3 levels of detail each). Only a
reference model's shape is kept: its textures, UVs and face are thrown away, hidden
surfaces are cut, hair and shoes are rebuilt as solids, and the game paints everything
itself (`faces.js`: 16 faces drawn in canvas strokes; `material.js`: clothes, skin, hair).

- **Cloth that can't tear.** A sari and a long skirt are one solid surface (`solid` in `bodies.js`: no layers left to
  poke through), nothing under them but feet. Only men sit on the ground.
- **Heads** are one smooth closed surface (no slits for mouth or eyelids), lit nearly as a ball (`shadeHead`), with the
  face painted on (`faces.js`). Skin and cloth take the light softly, and which side of a surface you see goes by its normal,
  not its triangle's winding (`material.js`): simplifying a mesh flips the odd triangle.
- **Poses** are set by where things should be, not by joint angles (`Rig.js`, `clips.js`),
  so the same clip fits a body standing in a T or in an A.
- **Walking**: arms swing from the shoulder with the opposite leg, elbows all but straight, and a foot on the ground
  stays where it is (`stride` in `clips.js`). `HANG` there is how far out each body's arms hang, so that no hand sinks
  into a hip or a skirt.
- **Crowds** (`Crowd.js`) play those clips on the GPU from a texture of skin matrices,
  each person with their own colours, face and phase; they cast real shadows.
- **People in vehicles** aren't these bodies: they are modelled sitting down, from solid parts (`seatedPeople` in
  `autoModel.js`, used by the police too), so nothing has to bend to fit a seat. A standing body forced into a seat loses
  its thighs in the cushion and tears at the lap.
- **Who stands where:** nobody on ground an auto can drive over (`person` in
  `streetProps.js`): the corridor walls people off, which would close the road there.
- **Phones draw about half of them** (`Crowd.add`), but everyone still counts where they
  stand, and crowds roll their own dice. A phone and a desktop must lay out the same
  street: online, each browser knocks down what a friend's auto runs into on its own
  copy. So nothing `lite` decides may touch a city builder's shared `rnd`.

Props and buildings work the same way (`src/world/models/props.glb`, `propModels.js`):
the panipuri cart, the office tower and the office block, in vertex colours.

To change them, put the reference files in `../People:NPC` and `../Environment`, then:

```bash
cd scripts/assets && npm i
node people/build.mjs     # src/people/models/people.glb (people/mend.mjs, run at its end, puts right what the simplifier broke)
node props/build.mjs      # src/world/models/props.glb
```

**Check a model's licence before adding it.** Sketchfab writes it into the GLB's
`asset.extras`. Restyling a model doesn't clear its licence: CC-BY needs a credit
(`public/model-credits.txt`, `about.html`, the Settings note), and NC or ND models
can't be used on this site at all, however much they're changed.

## How the picture is made

`fx/PostFX.js` runs the scene through camera passes, by tier (`TIER`). Phones start at
the bottom; `Game._adaptQuality` steps down if frames run long, the extras first, then
resolution.

| Tier | What runs |
| --- | --- |
| 2 | Ambient shading from depth, focus blur, everything in tier 1 |
| 1 | Per-pixel motion blur, light shafts round the sun, haze that thins with height |
| 0 | The plain renderer: radial speed blur and bloom |

Measured on an M3 Pro at 2400x1350, GPU included: 9.7 ms a frame at tier 2, 7.9 ms at tier 0.

**On a phone** the auto is what the screen is for, so a phone frames it closer and tighter
than a laptop (`setScreen` in `core/ChaseCamera.js`: portrait about 60% wider on screen, and
it keeps the kick of speed and nitro). There's no MSAA on phones (too much memory traffic for
their GPUs); a last pass over the finished picture smooths the edges instead (`setEdges` in
`fx/PostFX.js`), ink lines included. Ink is drawn thinner there too, in proportion to what's on
screen. To see what a real phone is doing, open the dev server with `?stats=1`: its GPU, frame
rate, render resolution and draw calls in the corner (dev builds only).

- **Motion blur** reprojects each pixel with last frame's camera. What rides along with
  the camera (`setCameraRiders`: the player's auto, those beside it) stays sharp.
- **Focus blur** softens by distance alone, so a wall and the skyline behind it blur alike:
  half then quarter size, each sample weighted by how far out of focus it is. The skyline
  writes depth for this. Ink fades with focus, or a crisp line would give the blur away.
- **City ambient** (`world/cityAmbient.js`, all tiers): one top-down height render per
  track, blurred into a map of how much sky each spot sees. Paint reads it per pixel, autos
  and people per vertex: one lookup a pixel, no measurable cost on the frame.
- **The sky** (`world/sky.js`) is painted into a texture a strip per frame: clouds with
  light marched towards the sun, soft by nature. Glass reflects the same texture.
- **Lamp light** (`world/roadLight.js`): the nearest street lamps, headlights and tail lamps
  light the walls, trees and people near them inside the shared world shader, with no
  three.js lights added (one that can be hidden recompiles every lit material). On a wet
  road each stretches into a streak. The same lamps light the air: ground mist and halos are
  worked out in the lens pass from depth, on phones in the final composite.
- **A city's own lamps**: a preset's `lampHue` (`world/looks.js`) is the colour of the lamp heads, their pools
  and streaks, what they light and the glow of the air; Gurugram's are its white LEDs. Without one they are the old warm ones.
- **Look per track** (`world/looks.js`, `world/palette.js`): mist, colour grade and how much
  the lamps show, by time of day, the events' tracks included.
- **Fallen leaves** (`world/leafLitter.js`) lie under the trees and lift in an auto's wake; one in five is still coming down.
- **Dust** (`fx/AirDust.js`): fine specks lit by whatever lamp they float through, and a soft
  shaft under each street lamp and ahead of each headlamp. Both are brightest towards the light
  (forward scattering). At night, and by day only in tunnels and underpasses. Two draw calls.
- **Canopies** (`vehicles/autoModel.js`, `canopyPars` in `world/roadLight.js`): a dull sheen of the
  cloth's own from the lamps, the sky and the sun, whatever its dye, so a black one isn't flat black.
- **Light trails** (`fx/LightTrails.js`): the tail lamps' red lines at speed, one draw call.
  The last ¾ s of driving drawn at a third of its length with its sideways movement kept,
  so a change of direction shows in the few metres the camera sees.
  They go with the Motion blur setting.
- **Corner arrows** (`fx/CornerGuide.js`): on the rivals' own line and speed profile
  (`RacingData`), coloured by the player's speed against the safe one; on Easy and in a player's first
  ten races. `?guides=on|off` for tests.
- **Facades** (`RELIEF` in `world/materials.js`) have depth without triangles: the window
  set back behind the wall, a reveal that catches the sun, the room behind the glass in
  true perspective, blinds, each window different. Off on phones.
- **Stations** stand where they really are, once to a track, and no name goes up without a
  station under it. Gurugram's lines run overhead: a station within 80 m of the race road on
  the map stands over it (`stationHall` in `world/metro.js`): you drive in under a deck on rows
  of columns with the name on a band across it; with the platform off to one side the hall
  has its own terracotta floor, ribbon of windows and arched roof, and a bridge across to the
  platform. Delhi's run underground, so there it's the entrance on the pavement, turned towards
  a driver coming up to it (`metroEntrances` in `world/delhi.js`, built by `world/delhiMetro.js`).
- **Buildings** get real geometry near the road (`dress`, `towerFrame`, `balconies` in
  `buildings.js`), and metro stations are built in layers (`stationBody` in `metro.js`).
- **Water** (`world/water.js`: canals, ponds, fountains; the sea is `mumbai.js`'s) is worked out in the shader
  with nothing to load: ripples tilting a mirror of the painted sky, more of a mirror the flatter it's
  looked at (Fresnel), the sun's glitter, and in a shallow pool the net of light on its floor (caustics).
  What stands beside it shows in it through the same screen-space mirror as a wet road. No tree is
  planted in it, no crossing road drowned by it.
- **Wind** (`windy` in `world/vegetation.js`) moves the crowns and leaves in the vertex shader, more in the rain.
- **Skin** (`people/material.js`) turns warm where the light goes round into its shade.
- **The nimbu-mirchi** (`vehicles/Charm.js`): the lemon and chillies at the back of the Indian autos hang on a
  thread worked out by Verlet integration, so they trail at speed, swing out in a bend and jump on a landing.

### Only what can be seen

Down a street most of a city is behind the fronts along it. For every ten metres of a lap it is
worked out ahead of time which of the city's pieces and which stretches of the road show at all
(`world/sightBake.js`, with the graphics card's occlusion queries, from everywhere on the road a camera follows an
auto), and kept in one small file per track and build (`src/world/sight/<track>-<lite|high|full>.bin`: a phone's
city, a phone's with High detail, a computer's; 10 to 20 KB, 80 for the Atal Tunnel's 12 km; a player loads one).
`World._cullFogged` leaves the rest undrawn, along with what the haze has hidden: a quarter to a third fewer draw calls
on most tracks (15 to 58 %), with the picture the same to a few pixels.
What still throws a shadow into view is drawn into the shadow map alone. Safari rounds sines otherwise than
Chrome and so draws other curtains: the file says whose arithmetic it was made with, and in another's a piece is
known by its name and place.

**After changing anything that stands on a track, run `npm run sight <track>`** (every track: `npm run sight`;
about two minutes each). Until then the game finds its file out of date and draws the whole city, which looks
the same and costs more; `tests/browser/sight.spec.js` says which tracks need it. It hides
nothing it isn't sure of: a piece the file doesn't know is drawn, and off the race road (a
shortcut, a long jump, a photo) everything is. `?sight=off` draws everything, to compare.

## Play online

**Online** on the main menu (shown when the build knows a race server) opens
the multiplayer screen.

**Play Online** (`LobbyUI._find`, the server's `Lobby.find`): **FIND RACE**.
Everyone searching on the same build shares one public room, up to 8 people
(no PIN, no host, no settings), on the room's 10 s clock (a newcomer gets it
as it is; two rooms waiting at once merge onto the sooner one); the race
starts when it runs out, or at once with 8, and the server picks it (2 laps). Bots top every race up to 4 racers (`PUBLIC_RACERS`). On the grid the lights wait at most 5 s after the first person is there (`PUBLIC_GRID_MS`; anyone still building the city starts late), and the middle of the screen says GET READY with the seconds to the lights (`hud.gridWait`). Everyone races their laps to the end (nobody waits for someone who has stopped racing for 30 s), and nobody waits for the rest: over the line, the results' NEXT RACE counts down 8 s (held while an upgrade is offered) and the server's `next` seats the player in the next race while the others race on (`Game._moveOn`, `Lobby.next_race`). Finish close together and you stay together; newcomers join between races. A racer leaving mid-race gets one banner for everyone who goes at once (`Game._racerOut`, `ui/departures.js`), and their chat lines go with them. Strangers chat (quick, emoji
and typed, filtered) but have no voice, and their seats have no mute button. How the seats are filled, the bots'
characters, and the `PUBLIC_MAX` lid on the bandwidth are in
`server/README.md` (Play Online).

**With friends:**

1. Type a name and **CREATE A ROOM**. You get a 4-digit PIN (and a link to
   copy or share).
2. Friends open the link, or tap PLAY WITH FRIENDS and type the PIN — on
   their own phone or computer. Up to 12 racers (8 while
   anyone in the room has a build from before 22 Dec 2026); no sign-up.
3. Everyone picks one of their own autos. The host picks the track (or
   Random), laps, time of day and weather, and presses **START RACE**.
4. Everyone's city loads, the lights go green together, and you race. Names
   float over your friends' autos; horns are heard by whoever is near.
5. The leaderboard fills in as friends cross the line (the rest get a minute
   after the winner). **BACK TO ROOM** for a rematch.

**Chat** (`src/ui/comms.js`, `src/net/chatlog.js`): docked beside the room on
wide screens, a sheet from the CHAT pill on phones and after a race, a
drop-down under the HUD's chat button in a race. Quick chat (8 phrases, 8
emoji) is sent as a number, never as text; typed messages (120 characters) are
cleaned and filtered on the server (`server/app/chatfilter.py`: English and
Hindi, Latin and Devanagari, with the usual disguises). Each message comes back
to its sender as its receipt; one sent while the connection was down is matched
against the history the server sends on reconnecting and resent only if it
never arrived. In a race, messages show in a feed under the race info and as a
bubble over the sender's auto; the race's chat box shows the first four
phrases and the emoji, and grows taller on big screens. Each player has a
colour slot from the server (`color`, the lowest free of 12), used for names in
the chat and the racers list. On screens too small to dock it the chat opens
as a panel (right side when landscape, a bottom sheet when upright) over a
dimmed, blurred screen. The room's top row turns CHAT, then Leave, into icons
when it doesn't fit (`LobbyUI.fitHead`, measured, so zoom is covered). In a
room the music uses its own level, `settings.musicVolMp` (3, 30%, to start). The mid-race buttons read taps from pointer
events, so they work with the other thumb on GAS (phones send no click for a
second finger).

**Voice chat** (`src/net/Voice.js`): opt-in (JOIN VOICE asks for the mic), then
a WebRTC mesh: each pair of players in voice has its own connection, so sound
goes straight between browsers and never through the race server, which only
passes the setup messages (`rtc`) and hands out STUN/TURN servers
(`server/app/ice.py`). The lower player number makes the offer, so two browsers
never call each other at once; a failed connection is rebuilt by that player
with backoff. Opus mono at up to 32 kbit/s with DTX and in-band FEC, echo
cancelling and noise suppression on, playback through plain `<audio>`
elements. Who is talking comes from RTP audio levels; the game's world sound
dips while a friend talks (`AudioEngine.talkDuck`). A player without a mic
joins to listen. Anyone can mute a player for themselves (their chat and
voice).

**Blocking and reporting** (`src/ui/players.js`, `src/net/blocks.js`, the server's
`app/moderation.py`, feature `report`): the ⋯ on every other racer's row, or a tap on one
of their messages, opens BLOCK / REPORT. Blocking hides their chat, emoji, bubbles and
voice for this player, and the race server hands back a key, kept in localStorage
`autorush.blocks`, that brings the block back in any later room (it is made from both
devices' hashed ids, `autorush.device`, so nobody else can use it). REPORT asks why (abuse,
sexual, spam, name, other), blocks them too unless unticked, and the server sends the
operator their recent messages (relay `/admin`, and with `REPORTS_KEY` the API's admin
page, kept 90 days). Two devices reporting one player in a room switch that player's typed
chat off. "Unblock all" is on the Multiplayer screen.

**Guns online** (`Combat.onNet`, the server's `gun` relay, feature `guns`): each racer's
browser shoots for its own auto and tells the room: the rounds it fired (in one message
every 0.1 s, so friends see the tracers from its guns), rockets and grenades launched and
where they went off, and its own health when it changes. A hit on a friend is sent to that
friend alone (`to`), whose browser takes it off their own health with their own armour and,
at none, wrecks their auto (sent to the room as their own wreck, feature `wreck`), then puts
it back on the start line patched up. Shooting somebody else's police is a case of your own.
A friend whose health goes to nothing within 3 s of a hit of ours (their `hp` message) was
shot to pieces by us: it pays as a rival's wreck and counts as our takedown, so our police
come (`Combat._wreckedFriend`).
`guns` is also a build cap: a build with guns and one without can't race together (the
server says who must refresh). With a server that doesn't list `guns` nothing is sent, and
shots can't hurt a friend. Needs the Render redeploy.

**Gun balance** (`src/weapons/arsenal.js`), measured with whole races run with no rendering
on a virtual clock, the autopilot driving the player (it leads on Easy and Normal, never
escapes the police and runs every red light), stock armour, never firing back:
- Locked on, a round lands (acc 0.88–1 for the rivals, 0.8–0.95 for the police; fewer far
  off or across a fast crossing), so each one does little (`damage` 0.04–0.06 x a round's for
  the rivals, 0.03–0.1 for the police). Every rival with you in its sights fires, but the
  pack shares `RIVAL_GUNS.shooters` (1, 1, 2) rivals' worth of damage; only the nearest
  police units fire (`POLICE_GUNS.shooters`: 1, 2, 2). Rockets and grenades: `blast`.
- An auto's guns reach 45 m (rifle 70, shotgun 25); the police's 55, 62 and 70 m, in long
  bursts with short breathers. A chase costs about 0.1, 0.3 and 0.9 health a second; a rival
  with you in its sights about 0.3, 0.5 and 1. A flip costs 10–28 (`FLIP_DAMAGE`).
- Three Gurugram tracks, police on: Easy finished first on 53–96 health; Normal finished on
  17–63 after chases of one and a half to two and a half minutes; Hard wrecked a stock auto
  in two of three. Leading on Hard, or a long chase there, needs the ARMOUR upgrade. (The
  autopilot finishes near last on Hard however sharp the rivals are about pickups:
  Normal's pickup sense gave 8th, 6th, 8th.)

Online races pay Rush points like any other race (difficulty ×1). Nobody can
pause an online race: P / Esc opens a menu while your auto coasts. A dropped
connection reconnects to the same seat, and reloading the page in a room
takes you back into it.

The game is served by Cloudflare Workers (static assets, see `wrangler.jsonc`);
the race server runs separately — see
[server/README.md](server/README.md) for how it works and how to deploy it,
then set `VITE_MP_URL=wss://<server>/ws` in the game's build environment.

**Deploys while people play** (`src/core/updates.js`, `src/ui/update.js`): a
new version never drops anyone without warning. Each build writes
`version.json` (its build id, from `vite.config.js`; never cached, see
`public/_headers`), and the game on autorush.autos checks it every 2 minutes
and on coming back to the tab; one of its own lazily loaded files going
missing counts too. A newer build gets the "NEW UPDATE INCOMING!" box with a
10 s countdown and RESTART NOW, but never in a race: there a banner says it's
ready and the countdown waits for the finish. A new race server (SIGTERM on
the old one) tells every room first: races may finish, a race out of time
gets a last 20 s countdown in the race banner, then the rooms close (socket
code 4012) and the game restarts into the new version with an "UPDATED!"
banner. Portals ship their own copy and are not checked. `?updates=1` makes a
dev or test build check at once.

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
| Escaping the police | 150 × (heat level + 1) |
| Perfect start (online only) | 50 |
| A rival shot to pieces (WRECKED!) | 120 |
| A police unit shot out of the chase | 250 |
| A stunt chain of n links, 3 or more (`race/StuntChain.js`) | 5 × n(n+1)/2, 300 at most |
| 3 wins in a row (and every 3rd after) | 750 |

Rival difficulty multiplies everything: Easy ×0.8, Normal ×1, Hard ×1.5. A daily
bonus pops up on the first visit each day and grows with the streak
(100 → 150 → 200 → 300 → 400 → 500 → 1,000 on day 7 and after); missing a day starts it over.

Spend points in the **Upgrade garage** (the UPGRADE button on the auto card, or
the pop-up after a race when something is affordable): five levels each of Speed
(engine), Accel (exhaust) and Grip (tyres) on the DRIVING tab, and Guns (damage, up to
+60%) and Armour (hits take less, up to 75% more to wreck) on the WEAPONS tab. Every auto has its own upgrade
prices and price growth per level, and premium autos go further when fully
tuned. CPU rivals always race the stock autos. Locked autos cost 6,000 (Pink Rani)
up to 36,000 (Raja Red).

**City unlocks.** Gurugram is free from the start. Delhi costs **12,000
coins** (Mumbai 14,400, Bengaluru 48,000, Manali 84,000; the first city of
each country is free), paid once from the same wallet as autos and upgrades. Selecting a
locked city opens a price/balance dialog; browsing never spends points. City
ownership is saved with an explicit paid-purchase receipt in the profile. Old
race records, previously selected cities, and accumulated earnings never grant
a paid city. Unverified automatic grants from the earlier city migration are
removed while the player keeps their points, autos, upgrades and race records. A locked
city cannot be selected through `?city=` / `?track=` or started in single player.
In multiplayer, the host must own the selected city; friends can join that room
without purchasing it, and their own permanent ownership stays unchanged.
Future entries in `CITIES` are locked by default at 12,000 coins; set a positive
`unlockPrice` in `src/track/layouts/index.js` to configure a different price.
Only Gurugram is free. Run the profile/economy regressions with `npm test`.

**Track unlocks.** Each city's first track comes with it (Cyber City for
everyone, Jantar Mantar with Delhi); the rest are bought with Rush points one by
one, in the city's `TRACKS` order: NH-48 750, Mahipalpur 1,500 (the new player's
route); New Delhi Station 4,800, India Gate 6,000, Red Fort 7,200, Connaught Place 8,400
(`TRACK_PRICES` in `src/track/layouts/index.js`). Only the next one in line is for
sale; tapping a later one opens its box, which names the track to buy first and
leads to it. Purchases are receipts in the profile (`trackPurchases`, save `v: 4`).
A save from before this (v3 and older) that had bought a city keeps every track
of that city, since its unlock promised them; Gurugram's were free, so older
players buy NH-48 and Mahipalpur like everyone else and are told so once.
In multiplayer the host can pick only tracks they own, and **Random** races one of
the host's own (clients send their track ids; the server's `Player.tracks`,
feature `tracks`); friends race the host's track whether they own it or not.
`?track=` pins any track of an owned city only in dev and test builds.

**Daily challenges.** Three a day (easy 200, medium 400, hard 750 points, plus
500 for finishing all three), new at local midnight and the same for everyone
on a given day, never repeating the day before's. They count finished races
only, like the points, and pay into that race's rewards. A banner says when a
race completes one. They are listed on the daily bonus, in a card on the home
screen (a target chip opens them on phones) and under the standings after a
race, next to a bar showing the points against the next auto, city or track to
unlock (or, once everything is owned, the next upgrade). The pool and goals are in
`src/progress/Challenges.js`.

**The Gurugram Cup and the Delhi Cup.** Every single-player race is part of its
city's cup: a race for each track the player owns there, never fewer than three
(`cupLength`), against the same seven rivals. The player picks each race's track;
after a race the track row moves on to an owned track this cup hasn't raced yet,
going round from the last one (`suggestTrack`), so a new player's cup is three
races of Cyber City. Picking the other city on the menu starts that city's cup.
Each finish scores cup points (10 / 8 / 6 / 5 / 4 / 3 / 2 / 1). After the cup's
final race, the final standing pays a bonus (1,500 / 1,000 / 700 / 400 / 300 / 200 / 150 / 100 for 3-lap
races, scaled with laps like the finishing bonus, times the difficulty). The
results screen adds a CUP column, and its main button becomes NEXT RACE 2/3 (with
the track it goes to under it) and then NEW CUP. Going back to the menu keeps the cup (START reads RACE 2/3), and a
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
npm test                         # every src/**/*.test.js and api/**/*.test.js suite, including simulated laps
npm run test:server              # requires server/.venv and requirements-dev.txt
npx playwright install chromium firefox webkit
npm run test:browser             # production build + local relay + browser matrix
npm run test:browser:report      # opens the last HTML report
npm run test:build               # builds site + portal; validates links and assets
npm run sight                    # not a test: after changing what stands along a track (see *Only what can be seen*)
npm audit
```

The browser suite starts isolated servers on ports **4175**, **8765** and
**8788** (the accounts API, with a fresh database and a test key standing in
for Google's), with fresh browser profiles. It does not use your gameplay save,
a production multiplayer server or a real Google account. Desktop Chromium, Firefox and WebKit, Chromium phone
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
                     vegetation, props, street furniture (streetProps.js), lamp
                     light pools, signs, sky; corridor.js (where an auto can drive:
                     walls, kerbs, footpaths), solids.js (what it can hit, and the
                     props it can knock down), sight.js (which of it shows from where)
  vehicles/          auto model (+ models/auto-rickshaw.glb), liveries, physics, CPU drivers,
                     lanes.js (lanes, carriageways, the way over a median),
                     CrashBody.js (a flipped auto's rigid-body tumble)
  people/            NPC bodies: Rig (poses), clips, faces, Crowd (GPU crowds)
  race/Pickups.js    nitro canisters (race/nitroSpots.js: where, far carriageways included)
  race/Crashes.js    takedowns: when a hit flips an auto, its effects, the slow-motion cut scene
  weapons/           guns: arsenal.js (the numbers), Combat.js (aiming, firing, damage, wrecks,
                     rivals' and police's shooting, online), GunFx.js (muzzle flashes, tracers),
                     HitFeel.js (what makes a hit land: blink, squash, hold, crunch),
                     gunModels.js (the GLB, mounting a pair on a vehicle), WeaponPickups.js
  race/Police.js     police chases: heat, units, roadblocks, line of sight, escape and arrest
                     (vehicles/PoliceUnit.js, PoliceDriver.js, policeModel.js, policeLights.js;
                     ui/police.js the siren pill; world/signals.js the traffic signals,
                     world/realSignals.js where they stand)
  fx/                post-processing, particles, rain, speed ring, crash debris,
                     Wreckage.js (knocked-down props falling)
  core/              input, chase camera, audio + music tracks, geometry builder
  progress/          player profile (points, unlocks, upgrades, streaks), race rewards,
                     daily challenges
  account/           Google sign-in and cloud saves, the game's side: api.js (requests),
                     session.js (who is signed in), saveData.js (what a cloud save holds,
                     merging two copies), CloudSave.js (keeping device and account in step),
                     googleIdentity.js (Google's button); our own site only
  core/storage.js    the game's saves on the device (store()), which account/ listens to
  net/               multiplayer: Multiplayer.js (connection, clock sync, room),
                     RemoteDriver.js (friends' autos from their streamed poses),
                     chatlog.js (room chat, receipts, quick chat), Voice.js
                     (voice chat: WebRTC between the players)
  ui/                hud.js (HUD, minimap, name tags), points.js (in-race points),
                     garage.js (upgrade garage), lobby.js (multiplayer screens),
                     comms.js (chat panel, race chat feed, voice buttons),
                     challenges.js (challenge rows, next-goal bar),
                     account/ (the top-right account button and its dialog)
server/              the multiplayer server (FastAPI + WebSockets) — see server/README.md
api/                 the accounts API (a Cloudflare Worker + D1 database, served at /api
                     on autorush.autos): Google sign-in and cloud saves — see api/README.md
```

## Accounts and cloud saves

Players can sign in with Google from the button in the home screen's top right
corner; their progress (points, autos, upgrades, cities, tracks, streaks,
today's challenges, last race setup, online name) is then kept in their account
and comes back on any device. The game stays local-first: it saves on the
device as before, and `src/account/CloudSave.js` copies changes up a moment
later. Two devices that changed apart are merged (gains on both kept), never
overwritten. It is offered only on autorush.autos: the portal builds compile it
out (`AUTORUSH_ACCOUNTS=off`), as CrazyGames asks games to keep other logins
off its platform.

Signed-in players can start and join **crews** (`src/ui/crew/`, rules in
`src/progress/crewRules.js`): a group with a crest, an invite link, a table of
who has earned, raced and won the most, a weekly goal and a weekly ranking. The
API does all the counting ([api/README.md](api/README.md)). `?crew=<code>` is an
invite link. The menu's Crew button shows only when `/api/config` says `crews`.

An account's first sign-in brings 500 bonus points (once per account: the API
records it, `bonus_at`). For a player who isn't signed in, the sign-in box also
opens by itself (`src/ui/account/prompt.js`), at most once a day and five times
in all: on the home screen at the start of a visit for a player who has raced
before (the "new update" card waits until it is closed), and for a new player on
the results of a finished single-player race, in place of the upgrade pop-up.

The server side is `api/`, deployed with the site by the same `wrangler deploy`.
Until its one-time setup is done (a Google OAuth client, a D1 database and a
session secret: [api/README.md](api/README.md), "Going live"), the API answers
"not set up" and the game shows no sign-in button.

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
- `?track=cyber` / `nh48` / `mahipalpur` … — always race that track (one you own; else Cyber City).
- `?sight=off` — draw the whole city, seen or not (see *Only what can be seen*).
- `?nodaily=1` — don't show the daily bonus pop-up.
- `?room=1234` — open straight into multiplayer room 1234 (this is the invite link).
- `?time=night` — start in night mode. `?weather=rain` / `?weather=clear` — skip the
  random weather roll. `?dpr=1` — force the render resolution scale.
- `?police=off` — no police (tests of whole autopilot races use it: an autopilot that
  runs a red light can get itself arrested).
- In the console: `__game.debugAutopilot()` lets the AI drive your auto.

## 3D model credits

Adapted (simplified, textures removed, repainted) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/);
credited on the About page, in Settings and in `public/model-credits.txt`:

- [South Indian Women](https://sketchfab.com/3d-models/south-indian-women-b41952593518455cb17a996d1428d760) by alnmathew
- [Panipuri Cart (indian appetizers)](https://sketchfab.com/3d-models/panipuri-cart-indian-appetizers-b037fdaefe0546f6b485c16253e9429a) by Bongblender
- [[FREE] Atlanta, Corperate Office Building](https://sketchfab.com/3d-models/free-atlanta-corperate-office-building-d96380fb001345cca9a9be121f3e43d5) by 99.Miles
- [Office building](https://sketchfab.com/3d-models/office-building-af9782245c134c21ae0c8df7f57077e6) by Nikitos & 3130
- [Indian Overweight Man Striped Shirt](https://sketchfab.com/3d-models/indian-overweight-man-striped-shirt-0a6adb6858464e3eb4ffcd2a99d7ba91) and [Indian Teenager](https://sketchfab.com/3d-models/indian-teenager-b2804b40f671431ca7b5cc53b239175e) by Nodeaxis Interactive

Two more bodies ("Indian Man In Kurta", "Indian Woman in Saree", Nodeaxis Interactive) are under Sketchfab's
Standard licence, which asks for no credit. The CC BY credits above are the licence's condition: they stay.

## Sound effect credits

Trimmed, looped and levelled for the game.

- Tyre squeal: "car tire squeal skid loop" by [audible-edge (Tom Haigh)](https://opengameart.org/content/car-tire-squeal-skid-loop),
  [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) — credited on the About page and in `sfx/CREDITS.txt`
- Nitro flame: "thrusterFire" from [Sci-Fi Sounds](https://kenney.nl/assets/sci-fi-sounds) by Kenney (CC0)
- Coins: "handleCoins" from [RPG Audio](https://kenney.nl/assets/rpg-audio) by Kenney (CC0)
- Impacts (`sfx/impacts.wav`: metal, concrete, wood, glass and plastic knocks, and things
  breaking): [Impact Sounds](https://kenney.nl/assets/impact-sounds) by Kenney (CC0) and
  [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx)
  by rubberduck (CC0)

- Gunfire: "The Free Firearm Sound Library" by Ben Jaszczak et al.
  ([OpenGameArt](https://opengameart.org/content/the-free-firearm-sound-library), CC0)
- Explosions: "Grenade Explosion SFX (medium-sized, meaty, realistic)" by
  [unfa](https://freesound.org/people/unfa/sounds/609587/) (CC0)

## Music credits

Every song is used under the Creative Commons licence named with it and is
re-encoded to 96 kbps AAC, otherwise unchanged. The game credits the current
song in its "now playing" banner and on the pause screen; the full list ships
with every build as `music/CREDITS.txt`.

In races:

- "Meta Demon Disorder" by [Hozgram](https://soundcloud.com/hozgram), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Music promoted by [BreakingCopyright](https://youtu.be/bun9E1TIo48)
- "Lord Of The Riffs" by [Alexander Nakarada](https://creatorchords.com), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Music powered by [BreakingCopyright](https://youtu.be/rLc8fjBip4E)
- "Cyberpunk" by [jiglr](https://soundcloud.com/jiglrmusic), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) (the file stays under BY-SA; the game is not an adaptation of it). Music powered by [BreakingCopyright](https://youtu.be/b8n_3QVfWAE)
- "Sound Architect" by [Glitch](https://soundcloud.com/glitch), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Music powered by [BreakingCopyright](https://youtu.be/BlOa7tVJE0I)
- "Neon Underworld" by [Punch Deck](https://www.youtube.com/channel/UC3M9CX5HWSw25k5QL3FkDEA), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Music powered by [BreakingCopyright](https://youtu.be/kbx2guA73N8)

In races during the Christmas event (Jingle Rush, 24 Dec – 3 Jan), and on Park Street:

- "Carol of the Bells (Metal Version)", "Jingle Bells", "God Rest Ye Merry Metalmen", "We Wish You a Merry Christmas", "Deck the Halls" and "Twelve Days of Christmas" by [Alexander Nakarada](https://creatorchords.com), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

Outside races:

- "Overlove (feat. Tellingbass)" by [John Tasoulas](https://soundcloud.com/john-tasoulas), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Music powered by [BreakingCopyright](https://youtu.be/Sy6UPrGHGJg)

Left out after a licence check (Nov 2026): Ghostrifter Official "Deflector" and
Kerosyn "Six Coffin Nails" (CC BY-NC: no commercial use, and the game carries
ads); Alex Productions "Rebel" and "Reset", plus his "Cyberpunk" and "Racing
Sport Gaming" that were in the game before (his own terms say video games and
apps need a paid licence from onsound.eu).
