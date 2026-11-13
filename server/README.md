# Auto Rush — multiplayer server

A small **FastAPI + WebSocket** server that lets friends race each other in
Auto Rush. Someone creates a room and gets a **4-digit PIN**; friends type it
(or open the invite link) on their own phone or computer. Up to 8 racers,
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
- Poses are relayed untouched apart from dropping absurd numbers; every
  browser also validates what it receives (`RemoteDriver.push`), so one
  broken or hostile client can't wreck the others.

Protocol (JSON over one WebSocket, `/ws`):

| Client → server | |
| --- | --- |
| `create` / `join {pin}` / `resume {pin, pid, token}` | enter a room (`name`, `livery`, protocol `v`) |
| `ping {c}` | clock sync / heartbeat (every 2 s) |
| `livery`, `settings` (host), `start` (host), `kick` (host) | lobby |
| `loaded {race}` | track built; the lights wait for everyone (25 s max) |
| `s {d: [...]}` | a pose, relayed as is |
| `horn`, `finish {race, time, best}`, `retire`, `leave` | race |
| `crash {p, d}` | I flipped racer `p`'s auto: `d` = [server time, its starting state (13 numbers), closing speed]; one every 0.4 s at most |
| `chat {k, x \| i, c}` | a message to the room: `k` `t` (typed text `x`, ≤ 120 characters, cleaned and filtered here), `q` (quick phrase number `i`) or `e` (emoji number `i`); `c` is the sender's own number for it (5 at once, then one every 1.2 s) |
| `voice {on, mic, ice?}` | into / out of voice chat, mic on or muted; `ice: true` asks for the STUN/TURN servers |
| `rtc {to, d}` | a voice setup message (offer / answer in parts, network candidates, `retry`) for player `to`; passed on only if both are in voice |

| Server → client | |
| --- | --- |
| `welcome {pid, token, room, features}`, `room {room}`, `err {code, msg}` | lobby state (`features`: extras this server relays, e.g. `crash`; clients only send what is listed) |
| `pong {c, s}` | server clock |
| `prepare {race, track, laps, time, weather, grid, players}` | build this track |
| `go {race, at}` | green light at server time `at` |
| `s {p, d}`, `horn {p}`, `crash {p, by, d}`, `fin {p, time, place}`, `left {p, reason}` | during the race (`crash`: every browser plays the same flip) |
| `results {rows, final}`, `kicked` | after |
| `chat {n, p, name, lv, k, x \| i, c}` | a room message, numbered `n` in the room's order, to everyone including its sender (that copy is the sender's receipt); `welcome.chat` has the last 30 |
| `chatno {c, why}` | one of yours refused: `slow` (too many at once) or `empty` |
| `ice {servers}` | STUN/TURN servers for voice (after `voice` with `ice: true`) |
| `rtc {p, d}` | a voice setup message from player `p` |

The rules and limits are in `app/rooms.py`; the socket handling (send
queues, rate limit, idle timeout) in `app/main.py`.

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

### Environment variables

| Variable | Default | |
| --- | --- | --- |
| `ALLOWED_ORIGINS` | any | Comma-separated page origins allowed to connect; `*` wildcards work. With the game on CrazyGames too: `https://autorush.autos,https://www.autorush.autos,https://*.crazygames.com` (add `https://*.itch.zone` for itch). A game page whose origin isn't listed gets HTTP 403 and no multiplayer. Empty permits any origin; room PINs and per-seat resume tokens remain the access controls. |
| `PROXY_HOPS` | `1` | Number of trusted reverse proxies in front of the server, used to find each player's address for rate limiting. Match the actual deployment chain; use `0` if clients connect directly. |
| `STATIC_DIR` | — | Also serve a built game from `/` (single-service deployment: build with `VITE_MP_URL=/ws`). |
| `ADMIN_TOKEN` | — | A password (16+ characters) that turns on `/admin`: a live view of the chat messages the open rooms hold in memory (their last 30 each), refreshed every 4 s. Rooms are shown by number, never PIN, and no addresses; nothing is written anywhere. Unset, `/admin` is a 404. The privacy page says the operator can see this. |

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
lobby size to min 2, max 8. Zip the contents of `dist-portal/`, with `index.html`
at the archive root; the build script does not create a zip itself.

## Limits

8 racers per room, 4,000 rooms, 2 KB per message, 60 messages/s per
client, 12 wrong PINs per address per minute, 10 new rooms per address per
minute and 20 open rooms per address (generous, since schools and mobile
networks put many players behind one address). These are configured limits,
not measured hosting capacity. Benchmark the intended host before sizing
production traffic; scaling out would require sharding or shared room state.
