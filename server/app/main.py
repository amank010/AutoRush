"""Auto Rush multiplayer server: FastAPI + WebSockets.

Run locally:   uvicorn app.main:app --reload --port 8000   (from server/)
Endpoints:     GET /health     room/player counts (for uptime checks)
               WS  /ws         the game protocol (see rooms.py and README)
               GET /admin      the operator's look at what is being said in
                               the rooms right now (only with ADMIN_TOKEN)

Environment:
  ALLOWED_ORIGINS  comma-separated list of page origins allowed to connect,
                   `*` wildcards allowed, e.g.
                   https://autorush.autos,https://*.crazygames.com
                   (default: any; nothing here relies on cookies, so an open
                   policy is safe, but you can pin it to your domains)
  STATIC_DIR       serve a built game (the Vite dist/ folder) from / as
                   well, for a single-service deployment
  PROXY_HOPS       reverse proxies in front of the server (default 1, as on
                   Render, Railway or Fly); 0 when clients connect directly.
                   Used to find the player's real address for rate limits.
  ADMIN_TOKEN      optional: a password (16+ characters) for /admin, a live
                   view of the chat messages the rooms hold in memory (their
                   last 30 each, see rooms.py). Unset: /admin doesn't exist.
                   Nothing is written anywhere: it shows what is in memory.
  TURN_KEY_ID      optional: a Cloudflare Realtime TURN key, so voice chat
  TURN_KEY_API_TOKEN  also works on networks with no direct path between
                   players (see ice.py). Without them: STUN only.
  REPORTS_KEY      optional: a password (16+ characters) shared with the
                   website's API (its REPORTS_KEY secret). Each player report
                   (moderation.py) is then also sent to the API, which keeps
                   it for 90 days and lists it on its admin page. Without it,
                   reports are kept in memory only (/admin, until a restart).
  REPORTS_URL      optional: where they go (default
                   https://autorush.autos/api/reports)
  PRIZE_KEY        a password (16+ characters) shared with the website's API
                   (its PRIZE_KEY secret): it checks the passes that let an
                   event's winners drive its auto online (prizes.py). Unset:
                   nobody drives an event's auto online (they get the first).
  PUBLIC_MAX       optional: at most this many people in Play Online races
                   with other people at once (unset or 0: no limit). Past it,
                   a search gets a race of its own with bots, which the
                   server carries nothing for: a lid on the bandwidth bill.
"""

from __future__ import annotations

import asyncio
import json
import math
import os
import secrets
import signal
import threading
import time
from collections import deque
from fnmatch import fnmatchcase
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from . import rooms as rooms_mod
from .ice import IceServers
from .moderation import Reports
from .rooms import GameError, Lobby, Player, Room, dumps, now_ms, seat_of

MAX_MESSAGE = 2048  # bytes; a pose update is ~150 (voice setup is sent in parts below this)
SEND_QUEUE = 400  # messages waiting for one slow client before we give up on it
RATE = 60.0  # messages per second a client may send (poses are 20/s)
BURST = 120.0
FLOOD_DROPS = 600  # dropped messages before the connection is closed
TICK_S = 0.25
IDLE_TIMEOUT_S = 20.0  # clients ping every 2 s; silence means a frozen or vanished page
# a deploy: the host starts the new version, then sends this one SIGTERM and
# waits its shutdown delay before killing it (Render: 30 s unless the service's
# Shutdown Delay / render.yaml maxShutdownDelaySeconds says more, up to 300).
# This long, a little under that delay, everyone is told and races may finish
SHUTDOWN_GRACE_S = float(os.environ.get("SHUTDOWN_GRACE_S", "25"))

lobby = Lobby()
lobby.public_max = max(0, int(os.environ.get("PUBLIC_MAX", "0") or 0))
ice = IceServers()
reports = Reports.from_env()  # players' reports: kept for /admin, sent on to the API with REPORTS_KEY
_tasks: set[asyncio.Task] = set()  # (asyncio keeps only weak references to running tasks)
allowed_origins = {o.strip().rstrip("/") for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()}
proxy_hops = int(os.environ.get("PROXY_HOPS", "1"))


def _reject_constant(name: str):
    raise ValueError(f"{name} is not allowed")  # NaN/Infinity would break the browsers' JSON.parse


def origin_allowed(origin: str) -> bool:
    if not allowed_origins:
        return True
    return any(fnmatchcase(origin, pattern) for pattern in allowed_origins)


def parse(text: str):
    def finite_float(value: str) -> float:
        number = float(value)
        if not math.isfinite(number):
            raise ValueError('Non-finite number')
        return number

    return json.loads(text, parse_constant=_reject_constant, parse_float=finite_float)


class Connection:
    """One socket: a queue drained by a writer task, and a token-bucket rate limit."""

    def __init__(self, ws: WebSocket):
        self.ws = ws
        self.queue: asyncio.Queue = asyncio.Queue(maxsize=SEND_QUEUE)
        self.closed = False
        self.tokens = BURST
        self.stamp = now_ms()
        self.drops = 0
        self.writer = asyncio.create_task(self._write())

    def send(self, text: str) -> None:
        if self.closed:
            return
        try:
            self.queue.put_nowait(text)
        except asyncio.QueueFull:
            self.close(1013)  # hopelessly behind: let it reconnect and catch up

    def close(self, code: int = 1000) -> None:
        if self.closed:
            return
        self.closed = True
        try:
            self.queue.put_nowait(code)  # after anything already queued (e.g. "kicked")
        except asyncio.QueueFull:
            self.writer.cancel()
            asyncio.create_task(self._close_now(code))

    async def _close_now(self, code: int) -> None:
        with suppress(Exception):
            await self.ws.close(code)

    async def _write(self) -> None:
        try:
            while True:
                item = await self.queue.get()
                if isinstance(item, int):
                    await self.ws.close(item)
                    return
                await self.ws.send_text(item)
        except Exception:
            self.closed = True

    def allow(self) -> bool:
        """Token bucket: False when the client sends faster than RATE."""
        now = now_ms()
        self.tokens = min(BURST, self.tokens + (now - self.stamp) / 1000.0 * RATE)
        self.stamp = now
        if self.tokens >= 1:
            self.tokens -= 1
            return True
        self.drops += 1
        return False


async def _ticker() -> None:
    while True:
        await asyncio.sleep(TICK_S)
        try:
            lobby.tick(now_ms())
        except Exception as err:  # a bug in one room must not stop the clock for all
            print("tick failed:", repr(err))


def _watch_shutdown(loop: asyncio.AbstractEventLoop) -> None:
    """The first SIGTERM (a deploy replacing this server) doesn't shut it at once:
    uvicorn would close every socket right away, and racers would just drop out.
    Everyone is told first and races may finish (_drain); then uvicorn's own
    handler takes over. A second SIGTERM, or Ctrl+C, stops it at once."""
    if threading.current_thread() is not threading.main_thread():
        return
    uvicorns = signal.getsignal(signal.SIGTERM)
    if not callable(uvicorns):
        return  # (not under uvicorn's signal handling: nothing to hand back to)
    started = False

    def on_term(sig, frame):
        nonlocal started
        if started:
            uvicorns(sig, frame)
            return
        started = True
        loop.call_soon_threadsafe(lambda: loop.create_task(_drain(lambda: uvicorns(sig, frame))))

    signal.signal(signal.SIGTERM, on_term)


async def _drain(done) -> None:
    """Tell every room a new version is starting, close each one once its race is
    over (Room.drain), and all of them by SHUTDOWN_GRACE_S; then `done` (uvicorn
    shuts down). With nobody in a room it is over at once."""
    now = now_ms()
    by = now + SHUTDOWN_GRACE_S * 1000
    print(f"updating: telling {len(lobby.rooms)} room(s), {SHUTDOWN_GRACE_S:.0f} s at most", flush=True)
    lobby.drain(now, by)
    while lobby.rooms and now_ms() < by:
        await asyncio.sleep(TICK_S)
        lobby.tick(now_ms())
    lobby.close_all_for_update()
    await asyncio.sleep(0.6)  # (each socket's writer sends the last word and the close)
    done()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(_ticker())
    loop = asyncio.get_running_loop()
    _watch_shutdown(loop)
    # (lean poses wait a moment for each other, then go together: rooms.POSE_HOLD_S)
    rooms_mod.schedule = loop.call_later
    # (a report reaches the API from a worker thread: the rooms never wait for it)
    reports.run = lambda send: loop.run_in_executor(None, send)
    rooms_mod.report_sink = reports.add
    yield
    rooms_mod.schedule = None
    rooms_mod.report_sink = None
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


app = FastAPI(title="Auto Rush multiplayer", lifespan=lifespan, docs_url=None, redoc_url=None)


@app.get("/health")
async def health():
    return {"ok": True, **lobby.stats(), "turn": ice.turn}


# ---------------------------------------------------------------- the operator
# /admin: what is being said in the rooms right now, for whoever runs the
# server. Off unless ADMIN_TOKEN is set (16+ characters). It reads only what
# the rooms already keep in memory for late joiners (rooms.py, CHAT_KEEP) and
# writes nothing: no log, no file. Rooms are shown by number, never by PIN,
# and no addresses. The password goes in a header (a query string would end
# up in the host's request logs).
ADMIN_FAILS = 10  # wrong passwords per address per minute
_admin_fails: dict[str, deque] = {}
_PRIVATE = {"Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY"}


def _admin_token() -> str:
    token = os.environ.get("ADMIN_TOKEN", "").strip()
    return token if len(token) >= 16 else ""


@app.get("/admin")
async def admin_page():
    if not _admin_token():
        return Response(status_code=404)
    return HTMLResponse(ADMIN_PAGE, headers={**_PRIVATE, "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"})


@app.get("/admin/chat")
async def admin_chat(request: Request):
    token = _admin_token()
    if not token:
        return Response(status_code=404)
    ip = _client_ip(request)
    now = now_ms()
    q = _admin_fails.setdefault(ip, deque())
    while q and now - q[0] > 60_000:
        q.popleft()
    if not q:
        _admin_fails.pop(ip, None)
    if len(q) >= ADMIN_FAILS:
        return Response(status_code=429, headers=_PRIVATE)
    given = request.headers.get("authorization", "").removeprefix("Bearer ").strip()
    if not secrets.compare_digest(given.encode(), token.encode()):
        _admin_fails.setdefault(ip, deque()).append(now)
        return Response(status_code=401, headers=_PRIVATE)
    # (everything /health shows, plus how many of the seats have someone connected right now)
    online = sum(1 for room in lobby.rooms.values() for p in room.humans() if p.online)
    public = lobby.public_rooms(now)
    stats = {
        **lobby.stats(),
        "online": online,
        "turn": ice.turn,
        "publicRooms": len(public),
        "publicPeople": sum(r["people"] for r in public),
        "bots": sum(r["bots"] for r in public),
        "publicMax": lobby.public_max,
        "reports": reports.count,
        "reportsForwarding": reports.forwarding,
    }
    return JSONResponse({"rooms": lobby.recent_chat(now), "public": public, "reports": reports.for_admin(time.time() * 1000), "stats": stats}, headers=_PRIVATE)


# (the quick-chat phrases and emoji, by number, as src/net/chatlog.js has them: keep in step)
ADMIN_PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Auto Rush · right now</title>
<style>
  :root { color-scheme: dark; --bg: #14121a; --card: #1f1c28; --line: #332e40; --text: #ece8f4; --dim: #9b93ad; --accent: #ffd23f; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.45 system-ui, sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 16px; }
  h1 { font-size: 18px; margin: 4px 0 2px; } .dim { color: var(--dim); font-size: 13px; }
  form { display: flex; gap: 8px; margin: 16px 0; } input { flex: 1; min-width: 0; padding: 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--card); color: var(--text); font: inherit; }
  button { padding: 10px 14px; border-radius: 8px; border: 0; background: var(--accent); color: #1b1b22; font-weight: 700; font: inherit; cursor: pointer; }
  .room { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; margin: 12px 0; }
  .room h2 { font-size: 14px; margin: 0 0 6px; color: var(--dim); font-weight: 600; }
  .msg { display: grid; grid-template-columns: 52px 110px 1fr; gap: 8px; padding: 3px 0; border-top: 1px solid var(--line); }
  .msg:first-of-type { border-top: 0; } .ago { color: var(--dim); font-size: 12px; } .name { color: var(--accent); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 8px; margin: 14px 0 4px; }
  .stat { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 8px 12px; }
  .stat b { display: block; font-size: 24px; line-height: 1.2; font-variant-numeric: tabular-nums; } .stat span { color: var(--dim); font-size: 12px; }
  .text { overflow-wrap: anywhere; } .hid { display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 6px; background: #4a2230; color: #ff9db0; font-size: 11px; vertical-align: 1px; } .quick { color: var(--dim); font-style: italic; } [hidden] { display: none !important; }
  h3 { font-size: 15px; margin: 22px 0 4px; }
  .seats { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 4px 10px; }
  .seat { display: flex; gap: 6px; align-items: baseline; min-width: 0; } .seat .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bot { flex: none; padding: 0 6px; border-radius: 6px; background: #22344a; color: #9dd0ff; font-size: 11px; } .person { flex: none; padding: 0 6px; border-radius: 6px; background: #2a3d2a; color: #a8e6a1; font-size: 11px; }
  .seat small { color: var(--dim); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .rep h2 { color: var(--text); } .why { display: inline-block; padding: 0 6px; border-radius: 6px; background: #4a2230; color: #ff9db0; font-size: 11px; font-weight: 700; letter-spacing: .04em; margin-right: 6px; }
  .act { color: #ffcf7a; font-size: 13px; margin: 2px 0 6px; } .fw { float: right; font-size: 12px; color: var(--dim); }
  @media (max-width: 480px) { .msg { grid-template-columns: 44px 1fr; } .msg .text { grid-column: 1 / -1; } }
</style></head>
<body><main>
  <h1>Multiplayer right now</h1>
  <p class="dim">Live counts, and the last 30 messages each open room keeps in memory. Nothing here is saved; it's gone when the room empties. Updates every 4 seconds.</p>
  <form id="f"><input id="pw" type="password" placeholder="ADMIN_TOKEN" autocomplete="current-password"><button>Show</button></form>
  <div id="stats" class="stats" hidden></div>
  <div id="reports" hidden><h3>Reports</h3><p class="dim" id="reportsNote"></p><div id="reportList"></div></div>
  <div id="public" hidden><h3>Play Online</h3><p class="dim">Public rooms and who is in each seat. Bots are marked BOT here only: players see them as people.</p><div id="publicRooms"></div></div>
  <h3 id="chatHead" hidden>Chat</h3>
  <p id="status" class="dim"></p>
  <div id="rooms"></div>
</main>
<script>
const PHRASES = ['GG', 'Nice drift!', 'Wait for me!', 'Let’s go!', 'Rematch?', 'Ready!', 'Sorry!', 'Catch me!'];
const EMOJI = ['😂', '🔥', '👍', '😮', '😎', '🙏', '👏', '🏁'];
const $ = (id) => document.getElementById(id);
let token = '';
try { token = sessionStorage.getItem('ar_admin') || ''; } catch (e) {}
const ago = (s) => (s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm' : Math.floor(s / 3600) + 'h');
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
async function load() {
  if (!token) return;
  let r;
  try { r = await fetch('/admin/chat', { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' }); } catch (e) { $('status').textContent = 'Server not reachable'; return; }
  if (r.status === 401) { $('status').textContent = 'Wrong password'; token = ''; try { sessionStorage.removeItem('ar_admin'); } catch (e) {} return; }
  if (r.status === 429) { $('status').textContent = 'Too many wrong tries: wait a minute'; return; }
  if (!r.ok) { $('status').textContent = 'Error ' + r.status; return; }
  const d = await r.json();
  $('f').hidden = true;
  const n = (k, one) => k + ' ' + one + (k === 1 ? '' : 's');
  const s = d.stats;
  const tiles = [
    [s.rooms, 'rooms open'],
    [s.players, 'players', s.online === s.players ? 'all connected' : s.online + ' connected, ' + (s.players - s.online) + ' seat' + (s.players - s.online === 1 ? '' : 's') + ' held'],
    [s.racing, 'rooms racing', 'the rest are in the lobby'],
    [s.voice, 'in voice chat'],
    [s.turn ? 'on' : 'off', 'TURN relay', 'voice fallback for strict networks'],
    [s.publicRooms ?? 0, 'Play Online rooms'],
    [s.publicPeople ?? 0, 'people in them', s.publicMax ? 'lid: ' + s.publicMax + ' racing with others at once' : 'no lid (PUBLIC_MAX unset)'],
    [s.bots ?? 0, 'bots in them', 'seats the server filled'],
  ];
  $('stats').replaceChildren(...tiles.map(([v, label, sub]) => {
    const t = el('div', 'stat');
    t.append(el('b', null, String(v)), el('span', null, label));
    if (sub) t.title = sub;
    if (label === 'players' && s.online !== s.players) t.append(el('div', 'dim', sub));
    return t;
  }));
  $('stats').hidden = false;
  // players' reports (newest first): who, why, and what the reported player said lately
  const reps = d.reports || [];
  $('reports').hidden = false;
  $('reportsNote').textContent = s.reportsForwarding
    ? 'Since this server started. Each one is also sent to the website’s API, which keeps them for 90 days (its admin page).'
    : 'Since this server started, in memory only: REPORTS_KEY is not set, so they are gone after a restart.';
  const WHY = { abuse: 'ABUSE / HATE', sexual: 'SEXUAL', spam: 'SPAM', name: 'NAME', other: 'OTHER' };
  $('reportList').replaceChildren(...(reps.length ? reps.map((r) => {
    const c = el('section', 'room rep');
    const fw = r.forwarded === true ? 'sent to API' : r.forwarded === false ? 'NOT sent to API' : '';
    const h = el('h2');
    if (fw) h.append(el('span', 'fw', fw));
    h.append(el('span', 'why', WHY[r.reason] || r.reason), document.createTextNode(r.reported.name + (r.reported.bot ? ' · BOT' : '') + (r.reported.left ? ' (left)' : '') + ' · reported by ' + r.reporter.name + ' · ' + ago(r.ago) + ' ago · ' + (r.public ? 'Play Online' : 'friends') + ' room ' + r.room + (r.reports > 1 ? ' · ' + r.reports + ' reports' : '')));
    c.append(h);
    if (r.action) c.append(el('div', 'act', 'Done automatically: ' + r.action));
    for (const m of r.lines || []) {
      const row = el('div', 'msg');
      row.append(el('span', 'ago', ago(m.ago)), el('span', 'name', r.reported.name));
      if (m.k === 't') { const t = el('span', 'text', m.said || m.x); if (m.said) t.append(el('span', 'hid', 'players saw: ' + m.x)); row.append(t); }
      else row.append(el('span', 'text quick', m.k === 'e' ? (EMOJI[m.i] || 'emoji #' + m.i) : (PHRASES[m.i] || 'quick #' + m.i)));
      c.append(row);
    }
    if (!(r.lines || []).length) c.append(el('p', 'dim', 'No messages from them in the room’s recent chat (a name report, or older than the last 30 messages).'));
    return c;
  }) : [el('p', 'dim', 'No reports.')]));
  const pub = d.public || [];
  $('public').hidden = false;
  $('chatHead').hidden = false;
  $('publicRooms').replaceChildren(...(pub.length ? pub.map((r) => {
    const c = el('section', 'room');
    const when = r.phase === 'lobby' ? (r.startsIn != null ? 'filling, starts in ~' + r.startsIn + 's' : 'filling') : r.phase + (r.track ? ' · ' + r.track : '');
    c.append(el('h2', null, 'Room ' + r.room + ' · ' + when + ' · ' + n(r.people, 'person').replace('persons', 'people') + ', ' + n(r.bots, 'bot') + ' (up to ' + r.size + ')'));
    const grid = el('div', 'seats');
    for (const seat of r.seats) {
      const row = el('div', 'seat');
      row.append(el('span', seat.bot ? 'bot' : 'person', seat.bot ? 'BOT' : 'PERSON'), el('span', 'nm', seat.name));
      const bits = [];
      if (seat.bot) { bits.push(seat.skill); if (seat.driver) bits.push('run by ' + seat.driver); }
      else if (!seat.online) bits.push('offline');
      if (seat.status && seat.status !== 'waiting') bits.push(seat.status);
      if (bits.length) row.append(el('small', null, bits.join(' · ')));
      grid.append(row);
    }
    c.append(grid);
    return c;
  }) : [el('p', 'dim', 'Nobody is in Play Online right now.')]));
  $('status').textContent = n(d.rooms.length, 'room') + ' with chat · updated ' + new Date().toLocaleTimeString();
  const box = $('rooms');
  box.replaceChildren();
  for (const room of d.rooms) {
    const c = el('section', 'room');
    c.append(el('h2', null, 'Room ' + room.room + (room.public ? ' (Play Online)' : '') + ' · ' + room.phase + ' · ' + room.track + ' · ' + room.online + '/' + room.players + ' here'));
    for (const m of room.chat.slice().reverse()) {
      const row = el('div', 'msg');
      row.append(el('span', 'ago', ago(m.ago)), el('span', 'name', m.name + (m.bot ? ' · BOT' : '')));
      if (m.k === 't') {
        const t = el('span', 'text', m.said || m.x);
        if (m.said) { const tag = el('span', 'hid', 'players saw: ' + m.x); t.append(tag); }
        row.append(t);
      }
      else row.append(el('span', 'text quick', m.k === 'e' ? (EMOJI[m.i] || 'emoji #' + m.i) : (PHRASES[m.i] || 'quick #' + m.i)));
      c.append(row);
    }
    box.append(c);
  }
  if (!d.rooms.length) box.append(el('p', 'dim', 'No messages in any open room.'));
}
$('f').addEventListener('submit', (e) => {
  e.preventDefault();
  token = $('pw').value.trim();
  try { sessionStorage.setItem('ar_admin', token); } catch (e2) {}
  $('pw').value = '';
  load();
});
load();
setInterval(load, 4000);
</script></body></html>
"""


async def _send_ice(conn: Connection, room: Room) -> None:
    """The STUN/TURN servers for a player who has just joined voice."""
    servers = await ice.for_room(room)
    conn.send(dumps({"t": "ice", "servers": servers}))


def _spawn(coro) -> None:
    task = asyncio.create_task(coro)
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


def _client_ip(ws: WebSocket | Request) -> str:
    """The player's address. Behind a proxy the socket peer is the proxy, and
    each proxy appends the address it saw to X-Forwarded-For: count PROXY_HOPS
    from the right. (The leftmost entries are whatever the client sent, so
    trusting them would let anyone dodge the PIN-guessing limit.)"""
    peer = ws.client.host if ws.client else "?"
    fwd = [p.strip() for p in ws.headers.get("x-forwarded-for", "").split(",") if p.strip()]
    if proxy_hops <= 0 or not fwd:
        return peer
    return fwd[-proxy_hops] if len(fwd) >= proxy_hops else fwd[0]


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    origin = (ws.headers.get("origin") or "").rstrip("/")
    if not origin_allowed(origin):
        await ws.close(4003)
        return
    await ws.accept()
    conn = Connection(ws)
    ip = _client_ip(ws)
    room: Room | None = None
    player: Player | None = None

    def err(code: str, msg: str) -> None:
        conn.send(dumps({"t": "err", "code": code, "msg": msg}))

    try:
        while True:
            try:
                # a page frozen in the background (or the back/forward cache)
                # keeps its socket open but stops talking: treat it as gone
                text = await asyncio.wait_for(ws.receive_text(), IDLE_TIMEOUT_S)
            except asyncio.TimeoutError:
                conn.close(4002)
                break
            if len(text.encode('utf-8')) > MAX_MESSAGE:
                conn.close(1009)
                break
            if not conn.allow():
                if conn.drops > FLOOD_DROPS:
                    conn.close(1008)
                    break
                continue
            try:
                msg = parse(text)
            except (ValueError, RecursionError):
                continue
            if not isinstance(msg, dict):
                continue
            t = msg.get("t")
            if t == "ping":
                c = msg.get("c")
                conn.send(dumps({"t": "pong", "c": c if type(c) in (int, float) else 0, "s": round(now_ms(), 1)}))
                continue
            # (moved into another room with everyone in theirs: speaks for that seat)
            room, player = seat_of(room, player)
            # kicked, or timed out and replaced: this socket no longer speaks for anyone
            if player is not None and (room is None or room.players.get(player.pid) is not player or player.conn is not conn):
                room = player = None
            now = now_ms()
            try:
                if player is None:
                    if t == "create":
                        room, player = lobby.create(msg, conn, ip, now)
                    elif t == "find":
                        room, player = lobby.find(msg, conn, ip, now)
                    elif t == "join":
                        room, player = lobby.join(msg, conn, ip, now)
                    elif t == "resume":
                        room, player = lobby.resume(msg, conn, ip, now)
                    elif t != "leave":
                        err("no_room", "Join a room first")
                elif t == "resume" and msg.get("pin") == room.pin and msg.get("pid") == player.pid:
                    # (the seat this socket already has: the browser missed the answer, and asks
                    # until it gets one or gives the room up. Builds up to 22 Dec 2026, the Android
                    # app's 1.2.0 with them, do when they reconnect while their first race loads)
                    room.welcome(player)
                elif t in ("create", "join", "resume", "find"):
                    err("in_room", "Leave this room first")
                elif t == "leave":
                    room.remove(player, now)
                    room = player = None
                elif t == "next":
                    # (Play Online, done with a race still on: a seat in the next one)
                    room, player = lobby.next_race(room, player, ip, now)
                else:
                    room.handle(player, msg, now)
                    # (on joining voice, and again when a connection failed: fresh servers)
                    if t == "voice" and player.voice and msg.get("ice") is True:
                        _spawn(_send_ice(conn, room))
            except GameError as e:
                err(e.code, e.msg)
    except WebSocketDisconnect:
        pass
    except Exception as e:  # never let one bad socket take the process down
        print("socket error:", repr(e))
    finally:
        room, player = seat_of(room, player)
        if room is not None and player is not None and room.players.get(player.pid) is player and player.conn is conn:
            room.disconnect(player, now_ms())
        conn.close()
        # let the writer flush what is queued and send the close code (1008,
        # 1009, 4002…): returning first would drop the socket without either
        await asyncio.wait({conn.writer}, timeout=2.0)
        if not conn.writer.done():
            conn.writer.cancel()
            with suppress(asyncio.CancelledError):
                await conn.writer


# Optional: serve the built game from the same service (single deployment).
static_dir = os.environ.get("STATIC_DIR")
if static_dir and Path(static_dir).is_dir():
    app.mount("/", StaticFiles(directory=static_dir, html=True), name="game")
