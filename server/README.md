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
  pose to the other racers without looking inside.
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

| Server → client | |
| --- | --- |
| `welcome {pid, token, room, features}`, `room {room}`, `err {code, msg}` | lobby state (`features`: extras this server relays, e.g. `crash`; clients only send what is listed) |
| `pong {c, s}` | server clock |
| `prepare {race, track, laps, time, weather, grid, players}` | build this track |
| `go {race, at}` | green light at server time `at` |
| `s {p, d}`, `horn {p}`, `crash {p, by, d}`, `fin {p, time, place}`, `left {p, reason}` | during the race (`crash`: every browser plays the same flip) |
| `results {rows, final}`, `kicked` | after |

The rules and limits are in `app/rooms.py`; the socket handling (send
queues, rate limit, idle timeout) in `app/main.py`.

## Run it locally

```bash
cd server
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/uvicorn app.main:app --reload --port 8000     # or: npm run server (from auto-rush/)
.venv/bin/python -m pytest                              # 26 tests
```

Then `npm run dev` in `auto-rush/`: the Vite dev server proxies `/ws` to
port 8000, so **PLAY WITH FRIENDS** appears in the menu. To try it alone,
open the game in two browser windows (or a normal and a private window —
each needs its own profile), or on your phone on the same Wi-Fi via the
Network URL Vite prints.

## Deploy

**The game stays on Vercel; the server goes on a host that runs one
long-lived process.** Rooms are kept in the server's memory, so it must be a
single instance that doesn't restart between messages.

Why not Vercel for the server too? Vercel Functions do accept WebSockets
now (public beta), but each connection lands on whichever function instance
is free, so two friends in one room can end up on different instances that
can't see each other's memory. Every room and every pose would have to go
through Redis pub/sub instead. Connections are also cut at the function's
maximum duration (5 minutes on Hobby), which is shorter than a lobby plus a
5-lap race. That is a lot of cost and moving parts for a 20-updates-a-second
relay that a single small process does for free.

### Render (free tier, easiest)

1. Push this repo to GitHub (it already deploys to Vercel from there).
2. Render dashboard → **New → Blueprint** → pick the repo. It reads
   `render.yaml` at the repo root and creates the `auto-rush-mp` service
   from `server/`.
3. Check `https://<service>.onrender.com/health` returns `{"ok": true, …}`.
4. In **Vercel → Project → Settings → Environment Variables** add
   `VITE_MP_URL` = `wss://<service>.onrender.com/ws`, then redeploy the game.
   Builds without `VITE_MP_URL` simply don't show the multiplayer button.

The free plan sleeps after 15 idle minutes; the first player to create a
room then waits ~30–60 s while it wakes (the game says so). A paid instance
(or any always-on host) avoids that.

### Anywhere else (Railway, Fly.io, Cloud Run, Koyeb, a VPS)

Use `server/Dockerfile`. It listens on `$PORT` (default 8000). Point
`VITE_MP_URL` at `wss://<host>/ws`. On Cloud Run set max instances to 1 and a
long request timeout (WebSockets count as requests).

### Environment variables

| Variable | Default | |
| --- | --- | --- |
| `ALLOWED_ORIGINS` | any | Comma-separated page origins allowed to connect; `*` wildcards work. With the game on CrazyGames too: `https://autorush.autos,https://www.autorush.autos,https://*.crazygames.com` (add `https://*.itch.zone` for itch). A game page whose origin isn't listed gets HTTP 403 and no multiplayer. Empty = any origin, which is safe here (no cookies or accounts). |
| `PROXY_HOPS` | `1` | Reverse proxies in front of the server, used to find each player's real address for rate limiting. `1` for Render/Railway/Fly; `0` if clients connect directly. |
| `STATIC_DIR` | — | Also serve a built game from `/` (single-service deployment: build with `VITE_MP_URL=/ws`). |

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

Build the zip with the server's URL: `npm run build` reads `VITE_MP_URL` from
`.env.production` (local only, gitignored). In the developer portal set the
lobby size to min 2, max 8.

## Limits

8 racers per room, 4,000 rooms, 2 KB per message, 60 messages/s per
client, 12 wrong PINs per address per minute, 10 new rooms per address per
minute and 20 open rooms per address (generous, since schools and mobile
networks put many players behind one address). One instance comfortably
handles hundreds of simultaneous racers; beyond that, rooms would need
sharding by PIN across instances.
