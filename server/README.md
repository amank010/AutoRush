# Auto Rush — multiplayer server

A small **FastAPI + WebSocket** server that lets friends race each other in
Auto Rush. Someone creates a room and gets a **4-digit PIN**; friends type it
(or open the invite link) on their own phone or computer. Up to 12 racers,
no accounts, nothing stored: rooms live in memory and vanish when everyone
has left.

## How it works

The server is a referee and a relay, not a physics engine:

- **Every browser drives its own auto** and streams its pose (position,
  heading, velocity, a few flags) 20 times a second. The server relays each
  pose to the other racers after checking its numeric bounds and shape.
- **Friends' autos are dead-reckoned to the present** in each browser (last
  pose + velocity × age) and eased onto each correction, so they are drawn
  where they really are, not ~100 ms behind (see `src/net/RemoteDriver.js`).
- **The server owns everything players must agree on**: who is in the room,
  who is host, the race settings, the grid order, the moment the lights go
  green (on the server clock, which every browser syncs to with pings), the
  finishing order and the results. Finish times are checked against the
  server clock.
- Dropped connections keep their seat for 2 minutes and resume it (same
  player, same place in the race); a page reload in a room takes the seat
  back too. An offline host hands the room to someone who is there. A racer
  offline for 15 s mid-race no longer holds up everybody else's results
  (they are DNF if they don't make it back in time).
- **When a race is over.** In a friends' room, `FINISH_GRACE_MS` (60 s) after
  the first racer crosses the line: `fin` carries `ends`, that moment on the
  server clock, so the others are told how long they have. Play Online has no
  such moment (see below). Either way `RACE_CAP_MS_PER_LAP` (4 min a lap from
  the green light) is the most a race can last. A browser still racing when
  the final results come shows TIME UP and those results (`Game._netTimeUp`),
  so nobody is driven on into the next race.
- Poses are relayed untouched apart from dropping absurd numbers; every
  browser also validates what it receives (`RemoteDriver.push`), so one
  broken or hostile client can't wreck the others.

Protocol (JSON over one WebSocket, `/ws`):

| Client → server | |
| --- | --- |
| `create` / `join {pin}` / `resume {pin, pid, token, race?}` | enter a room (`name`, `livery`, protocol `v`, `caps`, `tracks`: the track ids this player owns, `dev`: the device's own random id, kept here only as a hash, see "Blocking and reporting") |
| `find` | Play Online: a seat in the public room everyone searching on the same build (`caps`) goes into (see below); same fields as `create` |
| `next` | Play Online, over the line (or out of the race) while others race on: a seat in the next race now, not once they are all home (the room waiting for its race, or a new one); answered with that room's `welcome` (a room already between races answers with its own again). Only with the `next` feature |
| `ping {c}` | clock sync / heartbeat (every 2 s) |
| `livery`, `settings` (host), `start` (host), `kick` (host) | lobby |
| `owned {tracks}` | the tracks I own changed (I bought one): as host, my Random races pick from them |
| `loaded {race}` | track built; the lights wait for everyone (25 s max; Play Online: `PUBLIC_GRID_MS`, 5 s, after the first person is there). Meanwhile the room has `goBy` (the latest the lights go, server clock) and, in a friends' room, `loading` (who is still building the city) |
| `s {d: [...], b?}` | a pose, relayed as is; Play Online: `b` = [[pid, pose], …] for the bots this browser drives |
| `horn`, `finish {race, time, best}`, `retire`, `leave` | race (`horn`, `finish`, `crash` and `gun` may carry `as`: a bot this browser drives, which the message is for) |
| `crash {p, d}` | I flipped racer `p`'s auto: `d` = [server time, its starting state (13 numbers), closing speed]; one every 0.4 s at most |
| `cops {d, to?}` | the police after me (my browser runs my chase): `d` = [server time, state (heat level 0-5, +8 when I was just caught), then 11 numbers a unit: id, look, x, y, z, heading, vx, vz, yaw rate, steer, flags]; ~10 a second while I have units, to the racers in `to` (the ones near enough to see them) or everyone; one with no units (chase over, caught) always goes to everyone |
| `gun {d, to?}` | my gunfire (weapons/Combat.js): `d` = [server time, kind, numbers…] (1 rounds fired, 2 a hit, 3 my health, 4 a rocket or grenade launched, 5 one going off), at most 12 numbers; a hit goes only to its victim `to`, the rest to every other racer; a burst of 14, then one every 45 ms |
| `chat {k, x \| i, c}` | a message to the room: `k` `t` (typed text `x`, ≤ 120 characters, cleaned and filtered here), `q` (quick phrase number `i`) or `e` (emoji number `i`); `c` is the sender's own number for it (5 at once, then one every 1.2 s) |
| `voice {on, mic, ice?}` | into / out of voice chat, mic on or muted; `ice: true` asks for the STUN/TURN servers |
| `rtc {to, d}` | a voice setup message (offer / answer in parts, network candidates, `retry`) for player `to`; passed on only if both are in voice |
| `block {p, on}` | block (`on: true`) or unblock player `p` (in the room, or gone from it in the last 10 minutes), for me only; answered with `blocked` and the key to keep. Only with the `report` feature |
| `blocks {k: [...]}` | my block keys (≤ 100), after every `welcome`: answered with `blocked` (who here they match) |
| `report {p, r}` | report player `p`: `r` = `abuse`, `sexual`, `spam`, `name` or `other`; 3 at once, then one every 20 s |

| Server → client | |
| --- | --- |
| `welcome {pid, token, room, features}`, `room {room}`, `err {code, msg}` | lobby state (`features`: extras this server relays, e.g. `crash`; clients only send what is listed) |
| `pong {c, s}` | server clock |
| `prepare {race, track, laps, time, weather, grid, players}` | build this track |
| `go {race, at}` | green light at server time `at`. Said once, and again to anyone who resumes with the race on (the room has it too, `goAt`); a `resume` that gives `race`, the last race it was told to prepare, also gets the `prepare` it missed |
| `S {b: [[p, d], …]}` | lean builds (`caps` has `lean`): several poses in one message, fewer from autos far off (see below) |
| `bots {race, own: [{pid, skill}]}` | Play Online: the bots this browser drives (its AI races them and streams them with its own pose); sent again when that changes |
| `s {p, d}`, `horn {p}`, `crash {p, by, d}`, `cops {p, d}`, `gun {p, to?, d}`, `fin {p, time, place, ends?}`, `left {p, reason}` | during the race (`crash`: every browser plays the same flip; `cops`: racer `p`'s police, drawn as they are in `p`'s browser; `gun`: racer `p`'s gunfire, or with `to` a hit on that racer; `left`: `reason` `left`, `timeout` (seat gone with the connection), `kicked`, `retired` (back to a friends' room) or `next` (Play Online: over the line and on to the next race)) |
| `results {rows, final}`, `kicked` | after |
| `chat {n, p, name, lv, k, x \| i, c}` | a room message, numbered `n` in the room's order, to everyone including its sender (that copy is the sender's receipt); `welcome.chat` has the last 30 (Play Online: only those said by people still in the room) |
| `blocked {pids, p?, k?, on?}` | the players here I have blocked (sent when that changes); after a `block`, also the key for `p` to keep (`on: true`) or forget (`on: false`) |
| `reported {p, ok, why?}` | the answer to a report (`ok: false, why: "slow"`: too many at once) |
| `chatoff` | other players' reports switched my typed chat off (quick chat and emoji still go; a typed message gets `chatno {why: "off"}`) |
| `chatno {c, why}` | one of yours refused: `slow` (too many at once) or `empty` |
| `ice {servers}` | STUN/TURN servers for voice (after `voice` with `ice: true`) |
| `rtc {p, d}` | a voice setup message from player `p` |

The rules and limits are in `app/rooms.py`; the socket handling (send
queues, rate limit, idle timeout) in `app/main.py`.

### Play Online

`find` puts a player in the **public room** everyone searching on the
same build goes into (the one with most people waiting, or a new one), up to
`PUBLIC_SEATS` (8) people. (`wait` and `size`, which builds from when players
chose them send, count for nothing.) A public room has no PIN anyone can type
(`Q…`; `join` refuses it), no host and no settings: the server picks the race
(any track every racer's build has, 2 laps, any time of day, sometimes rain).

Each room has one clock, `PUBLIC_WAIT_MS` (10 s) from the first person in:
someone joining gets it as it is (it is never put back up, nor cut short), and
the race starts when it runs out, or at once with eight people. Two rooms
waiting at the same time (someone searched while the other raced, and that
race is now over) become one (`Lobby._merge_public`, every tick): the people
of the one with fewer move to the other (as many: to the one that has just
raced), on the sooner of the two clocks, with a fresh seat and `welcome`
there; the socket follows them (`Player.moved`, `rooms.seat_of`). Not over
eight, not once a room is about to race, not past `PUBLIC_MAX`.
When the clock runs out, **bots** top the race up to `PUBLIC_RACERS` (4)
racers, sitting down one by one at the last moment: three for someone alone,
two for two people, one for three, none for four or more. Bots look like people: a name like the ones
players pick (`app/bots.py`), a livery, nothing in any message that marks
them. After the results the room stays together on a fresh 10 s clock (never
less than `PUBLIC_PAUSE_MS`, 5 s, after the race: a look at the results, even
when a merge brings a sooner clock), while a newcomer takes an empty seat, or
a bot's first, so rooms fill up with people.

**Everyone races their laps to the end.** Nobody over the line first (a
person or a bot) cuts a person's race short: the race is over once every
person has finished or left. `FINISH_GRACE_MS` after the first finish only the
bots stop holding it up (any still racing are DNF once the people are done).
Someone who has stopped racing doesn't hold the room up either: not moved
`PUBLIC_MOVE_M` (10 m) round the race, forwards or back to the start, in
`PUBLIC_IDLE_MS` (30 s), going by their poses (away from the game, the game in
the background, the connection gone). Their browser shows TIME UP.

**Nobody waits for the rest either.** Over the line while others race on,
a player's browser shows the results for a few seconds, then sends `next`
(sooner if they tap NEXT RACE): `Lobby.next_race` seats them in the room
taking searchers (as `find` would) or a new one on a fresh clock (`_move`,
the same fresh seat and `welcome` as a merge). The race they leave goes on;
their time stays in its results (`Room.remove` keeps finishers in
`race["gone"]`), and the others hear `left` with reason `next` (no "left"
banner for someone who finished). Finish close together and the merge puts
you back in one room. Whoever leaves a public room takes what they said with
them: `welcome.chat` holds only what the people still there said (`/admin`
still has all of it), and browsers drop a leaver's lines from the chat.

The server runs no physics: each bot is driven by one of the people in the
race (`bots`, sent to that browser alone), which runs the single-player AI
for it and streams it in its own `s` (`b`), speaking for it with `as`. If that
browser leaves, retires, or goes quiet for 2.5 s, another person's takes the
bot on. A race whose people are all gone ends at once.

Each bot has a character (`bots.PERSONAS`: a fully upgraded pro, a noob, a
bully, a nitro fiend, a gunner, a plain one, a hitter, a drifter, a reckless
one; a room gets a spread), sent to its driver in `bots` with its skill; the
browser turns it into how the AI races, how far its auto is upgraded and how
it fires (`src/net/personas.js`). A bot is never quicker than a person could
be in the same auto: the AI's skill and grip are capped at a person's (1:
`AIDriver.applyPersona`, `maxSkill`), so a pro's pace is its upgrades, not the
single-player catch-up. Bots go at each other a little and at the
people most; they never take each other down, but one on a run at its
driver's player may flip them (`crash` `as` the bot), and then the police come
after it: its driver runs that case and streams its units (`cops` `as` the
bot), caught it goes back to the start as anyone online. Bots say a word now
and then in quick chat: the server at the start, the finish and after the
results (`bots.LINES`), its driver after a takedown, a bump, a pass, a wreck
or an arrest (`chat` `as` the bot: quick chat only).

Strangers chat as friends do (typed messages through the filter) but have no
voice and no kick; names with a word the chat filter hides are swapped for
one of the game's own. `/admin` lists every public room,
seat by seat, with the bots marked; `/health` counts people only.

**A lid on the bill:** `PUBLIC_MAX` (env, default none) caps the people in
public races together with others; past it, a search gets a room of its own
with bots, which the server carries nothing for.

### Lean poses

A build listing `lean` in `caps` gets the poses packed into one `S` message,
held up to 30 ms for the others when more than one person streams to it, and
thinned by distance: every pose of an auto within 40 m, every other one out
to 250 m, one in six beyond, one in ten from an auto that has finished. Other
builds get every pose in its own `s`, as before. Measured on the room code
with autos spread round a loop (bytes out per hour of racing, counting about
78 bytes of packet overhead a message): 2 racers 26 → 16-18 MB, 4 racers
155 → 43-49 MB, 8 racers 720 → 160-200 MB.

### Chat and voice chat

**Chat** goes through this server: it is tiny next to the poses (a message is
about 100 bytes to each player; a room racing sends tens of kilobytes a
second of poses). Typed text is cleaned and filtered in `app/chatfilter.py`
(English and Hindi abuse, in Latin letters and Devanagari, with the usual
disguises; careful with innocent words like *class*, *Scunthorpe*, *Niger* or
*chhod do*). Quick chat is a number, so it needs no filter. The last 30
messages of a room are kept in memory for anyone joining or reconnecting.

**Voice never passes through this server.** Every two players in voice talk
over their own WebRTC connection; the server only passes their setup messages
(`rtc`, a few kilobytes per pair, in parts under the 2 KB message limit) and
only between two players who are both in voice. While people talk, the race
server sees nothing but the usual pings.

Browsers find a direct path with a STUN server (Cloudflare's, free and
unlimited). Some networks allow no direct path; for those, set a **Cloudflare
Realtime TURN key** and the server hands each room short-lived TURN
credentials (24 h; see `app/ice.py`):

1. Create a TURN key in the Cloudflare dashboard's Realtime (formerly Calls)
   section, <https://dash.cloudflare.com/?to=/:account/calls>, and copy the
   key's ID and its API token. The token is a secret: it goes only into the
   server's environment, never into the game or the repo.
2. On Render: the service → **Environment** → add `TURN_KEY_ID` and
   `TURN_KEY_API_TOKEN`. Render ignores `sync: false` variables in
   `render.yaml` for a service that already exists, so they have to be set
   here. **Save only** before deploying new code (one restart instead of two),
   or **Save and deploy**.
3. `https://<service>/health` then shows `"turn": true`.

Cost: Cloudflare's pricing page gives the first 1,000 GB a month free, shared
between TURN and its SFU, then $0.05/GB; the TURN page itself only lists
$0.05/GB for TURN used without the SFU, so check the account's billing page.
Only pairs that can't connect directly use the relay; one relayed pair talking
for an hour is roughly 30 MB (about $0.0015 at $0.05/GB). Without the key,
voice works on every network that allows a direct path (most home Wi-Fi and
mobile data).

**Deploy this server before the game build that has chat:** the welcome lists
`chat` and `voice` in `features`, and the game shows chat and voice only to a
server that has them. Old game builds ignore the new messages.

## Run it locally

```bash
cd server
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/uvicorn app.main:app --reload --port 8000     # or: npm run server (from auto-rush/)
.venv/bin/python -m pytest
```

From the repository root, `npm run server` and `npm run test:server` select
the virtual environment's Python on macOS, Linux and Windows. On Windows,
create and install it with:

```powershell
py -3 -m venv server/.venv
server/.venv/Scripts/python.exe -m pip install -r server/requirements-dev.txt
npm run server
```

On Apple Silicon, use matching Node/Python architectures. `AUTORUSH_PYTHON`
can override the executable used by the npm scripts. Tests run entirely
against in-memory rooms and local sockets, with no production credentials.

Then `npm run dev` in `auto-rush/`: the Vite dev server proxies `/ws` to
port 8000, so **PLAY WITH FRIENDS** appears in the menu. To try it alone,
open the game in two browser windows (or a normal and a private window —
each needs its own profile), or on your phone on the same Wi-Fi via the
Network URL Vite prints.

## Deploy

**The game stays on Vercel; the server goes on a host that runs one
long-lived process.** Rooms are kept in the server's memory, so it must be a
single instance that doesn't restart between messages.

The relay's in-memory rooms require all participants to reach the same
long-lived process. A deployment that distributes connections across isolated
workers would need shared room state and pub/sub first. Do not run multiple
Uvicorn workers or independently scaled instances with this implementation.

### Cities (Delhi)

Rooms race in one city at a time (`settings.city`: `gurugram` or `delhi`;
`random` picks from that city's tracks). Clients list what their build can race
in `caps` on create/join/resume; a room can't switch to Delhi, or start a Delhi
race, while anyone in it has a build without `delhi` — they get a "refresh the
game" message. The welcome lists `cities` in `features`, so the game only shows
the City row (and the Morning time) to servers that have it. Old clients keep
working on Gurugram. **Deploy this server before (or with) the game build that
has Delhi**: against an older server the new game just hides Delhi online.

### Tracks a host owns

Players buy tracks one by one in the game, and a host can only pick tracks
they own (the game enforces that, as it does for cities); friends race them
whether they own them or not. Clients send their owned track ids as `tracks`
on create/join/resume and again with `owned` after buying one in the room.
`random` then picks only from the host's tracks (`Player.tracks`, `_random_pool`;
the shuffled bag starts again when that set changes, e.g. a new host). A client
that sends no `tracks` (a build from before) counts as owning them all. The
welcome lists `tracks` in `features`; against an older server the game picks a
random one of the host's tracks itself before START.

### Updating while people play

A new version of this server must not drop anyone mid-race. On SIGTERM (what
Render, Docker and most hosts send the old process during a deploy) the server
doesn't stop at once (`main.py` `_drain`, `Room.drain`):

- every room hears `{"t": "update", ...}`: a room between races gets a 15 s
  countdown (`in`) and then closes; a room in a race is told the server goes
  after the race (`race: true`) and closes 15 s after its results, or gets a
  last 20 s countdown if the race can't finish in the time left;
- nobody can create or join a room, and no race starts (error `updating`);
- each socket closes with code `4012` (`UPDATE_CLOSE`) after a last
  `{"t": "update", "now": true}`. The game takes that as "reload into the new
  version", not "reconnect", and says so (`src/ui/update.js`);
- once no room is left (at once if there are none) or `SHUTDOWN_GRACE_S` runs
  out, uvicorn shuts down as usual. A second SIGTERM stops it at once.

The host has to wait for that: **set its shutdown delay above
`SHUTDOWN_GRACE_S`**. On Render that is `maxShutdownDelaySeconds` (default 30,
maximum 300; `render.yaml` asks for 300 with `SHUTDOWN_GRACE_S` 290). Render
sends the old instance SIGTERM 60 s after the new one starts taking
connections, and SIGKILL once the delay is up.

A service created by hand in the dashboard doesn't read `render.yaml`, and the
dashboard has no field for the delay: set it through the Render API (an API key
from **Account Settings → API Keys**; the service id is the `srv-…` in its
dashboard address), then add `SHUTDOWN_GRACE_S` = `290` under the service's
**Environment**. The delay applies from the next deploy.

```sh
curl -X PATCH "https://api.render.com/v1/services/srv-XXXX" \
  -H "Authorization: Bearer $RENDER_API_KEY" -H "Content-Type: application/json" \
  -d '{"serviceDetails": {"maxShutdownDelaySeconds": 300}}'
```

Left at the defaults (delay 30 s, grace 25 s) it still works: everyone is told
and nobody is dropped without the box, but a race in progress then mostly ends
with the last countdown instead of at the line. Never set `SHUTDOWN_GRACE_S`
above the delay: the kill would come first (the game then still shows the box
and restarts, from the dropped connection, but without the countdown).

The game also checks the site for a new build (`version.json`, written by
`vite.config.js`), so a new version of the game itself is announced the same
way: after the race on screen, a countdown and a restart.

Deploy order stays **server first, then the game**. Players already in a game
from before this feature can't be warned the first time (their game doesn't know
the message): from the next deploy on, they are.

### Render blueprint

1. Push this repo to GitHub (it already deploys to Vercel from there).
2. Render dashboard → **New → Blueprint** → pick the repo. It reads
   `render.yaml` at the repo root and creates the `auto-rush-mp` service
   from `server/`.
3. Check `https://<service>.onrender.com/health` returns `{"ok": true, …}`.
4. In **Vercel → Project → Settings → Environment Variables** add
   `VITE_MP_URL` = `wss://<service>.onrender.com/ws`, then redeploy the game.
   Builds without `VITE_MP_URL` simply don't show the multiplayer button.

If the selected service plan suspends idle instances, the first connection
must wait for a cold start. Check the hosting plan's current behavior when
choosing it; restarting the process also clears its in-memory rooms.

### Anywhere else (Railway, Fly.io, Cloud Run, Koyeb, a VPS)

Use `server/Dockerfile`. It listens on `$PORT` (default 8000). Point
`VITE_MP_URL` at `wss://<host>/ws`. On Cloud Run set max instances to 1 and a
long request timeout (WebSockets count as requests).

### Blocking and reporting (`app/moderation.py`, feature `report`)

Each browser makes a random device id once (`src/net/device.js`) and sends it
as `dev` when it enters a room. The server keeps only a hash of it
(`Player.dev`) and never sends it to anyone. Blocking someone answers with a
key made from both players' hashes (`block_key`): the browser keeps its keys
(`src/net/blocks.js`) and hands them back after every `welcome`, and the
server says which players in the room they match. A key means nothing to
anyone else, so nobody can follow a player from room to room with it. Blocks
go with a player moved to the next Play Online race.

A report goes to `report_sink`: `Reports.add` keeps the latest 200 in memory
for `/admin` and, with `REPORTS_KEY`, posts each one (in a thread, tried
twice) to the website's API. It carries the reason, both names, the reported
player's last 10 messages in the room as typed (`said`) and as shown, the
room's number (never its PIN), whether it was Play Online, and the first 10
characters of both device hashes, so repeat offenders show up. One report
per reporting device per player per room. Reports from two different
devices switch the reported player's typed chat off (`chatoff`) for the rest
of their time online (it goes with them to the next race), and a name both
reported becomes one of the game's own. Bots are reported like anyone (the
operator sees `BOT`) but never acted on, and nothing in the answer says it
was a bot.

### Environment variables

| Variable | Default | |
| --- | --- | --- |
| `ALLOWED_ORIGINS` | any | Comma-separated page origins allowed to connect; `*` wildcards work. With the game on CrazyGames too: `https://autorush.autos,https://www.autorush.autos,https://*.crazygames.com` (add `https://*.itch.zone` for itch). A game page whose origin isn't listed gets HTTP 403 and no multiplayer. Empty permits any origin; room PINs and per-seat resume tokens remain the access controls. |
| `PROXY_HOPS` | `1` | Number of trusted reverse proxies in front of the server, used to find each player's address for rate limiting. Match the actual deployment chain; use `0` if clients connect directly. |
| `STATIC_DIR` | — | Also serve a built game from `/` (single-service deployment: build with `VITE_MP_URL=/ws`). |
| `SHUTDOWN_GRACE_S` | `25` | Seconds a deploy (SIGTERM) gives the rooms: everyone is told an update is coming, races may finish, then the rooms close and the server stops. Keep it a little under the host's shutdown delay (Render: `maxShutdownDelaySeconds`, 30 by default, up to 300). See "Updating while people play". |
| `ADMIN_TOKEN` | — | A password (16+ characters) that turns on `/admin`: a live view of the chat messages the open rooms hold in memory (their last 30 each), refreshed every 4 s, and the players' reports since the server started. Rooms are shown by number, never PIN, and no addresses; nothing is written anywhere. Unset, `/admin` is a 404. The privacy page says the operator can see this. |
| `REPORTS_KEY` | — | A password (16+ characters) shared with the website's API (the `REPORTS_KEY` secret of the `autorush` Worker): each player report is then also sent to `REPORTS_URL`, which keeps it for 90 days and lists it on `https://autorush.autos/api/admin`. Unset (or short): reports are kept in memory only, for `/admin`, until the next restart. |
| `REPORTS_URL` | `https://autorush.autos/api/reports` | Where reports go when `REPORTS_KEY` is set. |
| `PRIZE_KEY` | — | A password (16+ characters) shared with the website's API (the `PRIZE_KEY` secret of the `autorush` Worker). An event's auto (Dr. D's, `drd`) is seated online only with its winner's pass, which the API signs with this key (`app/prizes.py`); a racer without one gets the first auto, and everyone sees that. Unset (or short): nobody races an event auto online. Bots never drive one. |

### One service for everything (optional)

```bash
VITE_MP_URL=/ws npm run build
STATIC_DIR=../dist uvicorn app.main:app --port 8000     # from server/
```

## CrazyGames

The game follows the [multiplayer requirements](https://docs.crazygames.com/requirements/multiplayer/)
through the SDK (`src/core/crazygames.js`, `Game._platformRoom`):

- **Update Room**: the room's PIN is reported with `updateRoom`, joinable
  while it waits in the lobby with a free seat, not during a race; the
  invite button shows exactly while it is joinable; `leftRoom` on leaving.
- **Invite link**: COPY LINK / SHARE use the SDK's `inviteLink({ room })`;
  a friend who opens it (`getInviteParam('room')`) goes straight in.
- **Instant multiplayer**: with `isInstantMultiplayer` the game opens
  straight into a new room (no daily-bonus pop-up in the way).
- **Room join listener**: accepting an invite while playing switches rooms
  without a reload.
- **Usernames**: a logged-in player's CrazyGames username is their name in
  rooms, on name tags and on the results.
- **Next round**: after a race everyone goes back to the same room.
- The SDK's `muteAudio` setting silences the game.

Build the portal directory with the server's URL: `npm run build:portal` reads `VITE_MP_URL` from
`.env.production` (local only, gitignored). In the developer portal set the
lobby size to min 2, max 12. Zip the contents of `dist-portal/`, with `index.html`
at the archive root; the build script does not create a zip itself.

## Limits

12 racers per friends' room (8 while anyone in it has an older build, one
without the `room12` cap; 8 in Play Online), 8 in voice at once, 4,000 rooms, 2 KB per message, 60 messages/s per
client, 12 wrong PINs per address per minute, 10 new rooms per address per
minute and 20 open rooms per address (generous, since schools and mobile
networks put many players behind one address). These are configured limits,
not measured hosting capacity. Benchmark the intended host before sizing
production traffic; scaling out would require sharding or shared room state.
