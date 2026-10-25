# Auto Rush QA report

Audit date: 25 October 2026. Scope: the local working tree, including the existing Gurugram and Delhi work. This report separates automated results, visual inspection and checks requiring external hardware or services. Existing unrelated edits were preserved; nothing was deployed.

## Reproducible checks

| Check | Result |
| --- | --- |
| JavaScript unit and simulated gameplay suites, `npm test` | 111 passed |
| Python relay tests, `npm run test:server` | 54 passed |
| Production site and portal packaging, `npm run test:build` | 7 passed; both builds succeeded |
| Chromium/WebKit desktop and emulated phone/tablet | 41 passed in 9.1 minutes; 35 intentional project-specific skips |
| Complete game-scene races | All seven tracks reached a natural finish, banked rewards and displayed the matching final total; additional Chromium gameplay test passed |
| npm dependency audit | 0 known vulnerabilities after compatible dependency updates |
| Python dependency consistency, `python -m pip check` | No broken requirements |

The browser suite uses a production Vite build and a separate local FastAPI relay, with fresh saves. It suppresses advertising/analytics requests. Most interaction tests keep the simulation, DOM and audio live and render WebGL at screenshot checkpoints; separate tests run the continuous renderer. This makes the suite usable on software GPUs without presenting its timings as a device performance benchmark.

The cup UI tests advance the player to the finish to check every transition and payout. Separately, physics tests drive complete laps on every map and difficulty, run eight-auto packs in dry/wet conditions, and trace both shortcut routes through vehicle projection over three laps. A further browser test drives every map with the game's autopilot through the actual scene update loop, without teleporting or forcing a finish: all seven races reached results, recorded valid lap times and paid rewards matching the animated results total. One-lap finish times were about 90 simulated seconds. These are complementary checks, not a claim that every browser test manually drives an entire race.

## Feature coverage

| Area | Checks performed | Evidence |
| --- | --- | --- |
| Home, player flow and dialogs | Boot → setup → garage → countdown → race → pause → settings → results → next race/menu; keyboard activation, dialog focus/wrapping/restoration, controller menu navigation | `tests/browser/game.spec.js`, `systems.spec.js` |
| Autos and upgrades | All eight liveries cycle/render; all auto unlock costs; three starter autos; all 15 upgrade steps per auto; ownership, affordability, caps and persistence | `src/progress/Economy.test.js`, browser garage and livery tests |
| Cities and cups | Paid Delhi unlock, migration receipts, locked-city bypass prevention, complete three-race Gurugram/four-race Delhi cups, unique tracks, rankings, bonus once, new cup | `Profile.test.js`, `Cup.test.js`, browser cup test |
| Rewards and saves | Overtakes/combos, throttle distance, drift/air/perfect-start rewards, finish rewards, streaks, daily claims/challenges, duplicate claims, malformed saves and numeric bounds | `Economy.test.js`, `Profile.test.js`, browser daily/results tests |
| Driving and rivals | Acceleration, steering, braking/reverse, nitro, drift, rescue, wet grip, collision separation, elevation/deck separation, crash tumble/recovery, rear-hit takedowns; every map × three AI difficulties and every map × dry/wet full packs; complete natural-finish races on all seven maps in the actual scene | `Physics.test.js`, `Tracks.test.js`, `Pack.test.js`, `tests/browser/gameplay.spec.js` |
| Tracks and shortcuts | Finite continuous projection, lap boundaries, every road corridor, shortcut entry/exit and multi-lap finish behavior; Mahipalpur and Red Fort shortcuts | `Tracks.test.js`, `mahipalpur.test.js`, `Placement.test.js` |
| Buildings and environment | All seven generated worlds, valid geometry/transforms, road/building clearance, rotated footprints, overhead structures, city disposal on map changes, landmarks, metro, side streets, vegetation, signs and major sightlines | `Placement.test.js`, browser world matrix, visual checkpoints |
| Lighting and visual effects | Morning/sunset/night × clear/rain on all seven maps; bloom/cel style, night lamps/headlights, rain transition, skid buffer, pickups/particles/debris, takedown camera, all three driving cameras; GPU asphalt depth regression | `rendering.spec.js`, `systems.spec.js`, `Rain.test.js`, `SkidMarks.test.js` |
| Keyboard, touch and controller | Keyboard actions, native button activation, pointer release/cancel/capture, blur/hidden-page clearing, analog deadzone, menu repeat, disconnection/permission loss, simulated standard controller end to end, haptic scaling/stop/fallback | `Controls.test.js`, browser input tests |
| Responsive layout | 320×568, 390×844, 568×320, 844×390, 768×1024, 1024×768 and 1920×1080; phone/tablet portrait/landscape controls, home, dialogs, race HUD, garage and results checkpoints | `game.spec.js`, screenshot archive |
| Audio | Four recorded sounds decode, three-track music rotation, autoplay retry, unavailable media, mute persistence, volume bounds, platform mute, hidden-page behavior, pause/resume | `Audio.test.js`, `Music.test.js`, `systems.spec.js` |
| Multiplayer client and flow | Two real browser clients create/join, literal hostile-looking names, settings, prepare/countdown, poses, horn, reconnect to same seat, finish/results/rematch, kick/leave, invalid PIN recovery; remote pose smoothing/teleports | `multiplayer.spec.js`, `Multiplayer.test.js`, `RemoteDriver.test.js` |
| Relay correctness and defensive checks | Eight-player room capacity, host authority/handoff, protocol/city compatibility, PIN/room/flood limits, WebSocket origin handling, slow/offline clients, resume/replacement, timeouts, DNF, malformed JSON/settings, nonfinite poses, Unicode token/byte limits, crash relay and rate limits | `server/tests/test_rooms.py`, `test_ws.py` |
| Platform integration | Mocked SDK initialization/storage fallback, provider consistency, ad completion deduplication/timeouts, gameplay lifecycle, invite handling; optional audio/service failure and visible WebGL failure | `Platform.test.js`, `systems.spec.js` |
| Website and distribution | All six informational pages and local links, narrow-screen overflow, manifest icons/scope under nested hosting, vehicle/map/music/SFX assets, attribution, portal ad removal and navigation cleanup | Browser public-page test, `tests/build.test.mjs` |
| Developer setup and documentation | Portable test discovery/server launcher/portal builder, Node/Python prerequisites, server test setup, build directory vs ZIP, single-worker relay limitation, saved settings and cup behavior | Root/server READMEs and scripts |

## Issues fixed during the audit

- **Roads hidden by ground:** a single 6 km ground plane caused GPU depth artifacts over nearby asphalt. Subdividing the ground into 100 m sections restores the visible road without changing road geometry or driving physics. GPU readback compares the road with ground shown/hidden on Chromium and WebKit.
- **Mute lost after reload:** applying saved volume silently unmuted audio at startup. Startup volume restoration now preserves mute; explicit volume changes retain their intended unmute behavior.
- **Stuck driving inputs:** blur, hidden documents, pointer cancellation/lost capture, pause and controller permission loss now clear held inputs. Touch buttons capture their pointers.
- **Keyboard and dialog usability:** Enter/Space retain native button behavior instead of also invoking driving actions. Settings trap focus and make the background inert. Settings and race setup restore their opener on Safari as well as Chromium.
- **Corrupt progress/settings:** normalize saved settings, counters, ownership arrays, upgrade keys/levels, daily/challenge state and render ratio inputs; reject invalid reward/upgrade amounts and saturate the wallet safely.
- **Unbanked finish drift:** a valid drift that continues through the finish now pays; a crash/wall still cancels it.
- **Multiplayer malformed messages:** reject invalid envelopes/clock values, clear stale rooms on kicked/replaced sockets, validate exact integer fields/city types, reject nonfinite/deep JSON, count WebSocket limits in UTF-8 bytes, handle invalid resume tokens, and await relay task cancellation.
- **Portal packaging:** remove links to omitted site pages at build time; use relative manifest URLs so nested hosting works. Validate both distributions and all local asset links.
- **Dependency/tooling problems:** update compatible vulnerable npm dependencies, discover all JS tests portably, launch server/tests through the appropriate virtual environment, and build the portal with the running Node executable.

## Reference and visual review

Reviewed all 57 supplied reference images across `Delhi`, `GameDesignStyle`, `Gurugaon`, `IndianAuto`, `RacingView` and `Raining Weather`. Compared the intended cel/painted style, Indian auto silhouette and liveries, chase framing, monsoon mood, glass/metro districts, Delhi landmarks and road layout against generated screenshots.

The visual matrix covers Cyber City, NH-48, Mahipalpur, Sansad Marg, Connaught Place, Kartavya Path and Red Fort. Bird's-eye inspection removes atmospheric fog solely in the test camera so road shapes are visible. Driving screenshots keep the game's normal lighting/fog. Landmark close-ups supplement road-level views. Layouts remain stylised/scaled interpretations; this review is not a geographic survey or a pixel-exact reference match.

Evidence is local and Git-ignored: `qa-artifacts/checkpoints/`, `qa-artifacts/review/`, `qa-artifacts/world-matrix.json`, `qa-artifacts/full-races.json`, `qa-artifacts/final-unit.log`, `qa-artifacts/final-server.log`, `qa-artifacts/build-check.log`, `qa-artifacts/final-browser.log`, `qa-artifacts/full-gameplay.log`, and `playwright-report/`. Failed browser tests retain traces/screenshots under `test-results/`. The HTML report retains the 41-pass browser matrix; the later complete-race test and refreshed landmark captures are recorded in `full-gameplay.log`.

## Limits and remaining external checks

- **Firefox could not launch in this environment:** Playwright exited with “Could not find profile folder” before loading the game. Retries with a separate temporary directory and native Apple Silicon Node had the same result. Firefox remains configured for a working host; it is not marked passed.
- Chromium phone and WebKit tablet are **emulations**, not physical Android/iOS device certification. Actual touch latency, orientation/safe areas, thermals, battery use, GPU performance, Safari/Chrome/Edge OS-specific behavior and physical controller rumble still need device testing.
- No production CrazyGames/itch.io submission or live ad/cloud-save session was available. SDK contracts and failures were mocked, and the local portal artifact was validated. This is not portal certification.
- The relay was tested locally with real WebSockets and browser clients, plus deterministic room/protocol tests. Production TLS/proxy configuration, high-concurrency load, mobile network handoff and long-running soak behavior were not certified. The in-memory relay requires one worker, as documented.
- Builds retain a warning for the approximately 1.224 MB main JS chunk (about 365 KB gzip); map data is split by track. No frame-rate or low-end-device performance guarantee is inferred from headless software rendering.
- This is a broad functional and defensive-input audit, not a formal penetration test, screen-reader accessibility certification or proof that no undiscovered defect exists.
