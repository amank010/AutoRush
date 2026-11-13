"""Auto Rush multiplayer server: FastAPI + WebSockets.

Run locally:   uvicorn app.main:app --reload --port 8000   (from server/)
Endpoints:     GET /health     room/player counts (for uptime checks)
               WS  /ws         the game protocol (see rooms.py and README)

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
  TURN_KEY_ID      optional: a Cloudflare Realtime TURN key, so voice chat
  TURN_KEY_API_TOKEN  also works on networks with no direct path between
                   players (see ice.py). Without them: STUN only.
"""

from __future__ import annotations

import asyncio
import json
import math
import os
from fnmatch import fnmatchcase
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles

from .ice import IceServers
from .rooms import GameError, Lobby, Player, Room, dumps, now_ms

MAX_MESSAGE = 2048  # bytes; a pose update is ~150 (voice setup is sent in parts below this)
SEND_QUEUE = 400  # messages waiting for one slow client before we give up on it
RATE = 60.0  # messages per second a client may send (poses are 20/s)
BURST = 120.0
FLOOD_DROPS = 600  # dropped messages before the connection is closed
TICK_S = 0.25
IDLE_TIMEOUT_S = 20.0  # clients ping every 2 s; silence means a frozen or vanished page

lobby = Lobby()
ice = IceServers()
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


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(_ticker())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


app = FastAPI(title="Auto Rush multiplayer", lifespan=lifespan, docs_url=None, redoc_url=None)


@app.get("/health")
async def health():
    return {"ok": True, **lobby.stats(), "turn": ice.turn}


async def _send_ice(conn: Connection, room: Room) -> None:
    """The STUN/TURN servers for a player who has just joined voice."""
    servers = await ice.for_room(room)
    conn.send(dumps({"t": "ice", "servers": servers}))


def _spawn(coro) -> None:
    task = asyncio.create_task(coro)
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


def _client_ip(ws: WebSocket) -> str:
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
            # kicked, or timed out and replaced: this socket no longer speaks for anyone
            if player is not None and (room is None or room.players.get(player.pid) is not player or player.conn is not conn):
                room = player = None
            now = now_ms()
            try:
                if player is None:
                    if t == "create":
                        room, player = lobby.create(msg, conn, ip, now)
                    elif t == "join":
                        room, player = lobby.join(msg, conn, ip, now)
                    elif t == "resume":
                        room, player = lobby.resume(msg, conn, ip, now)
                    elif t != "leave":
                        err("no_room", "Join a room first")
                elif t in ("create", "join", "resume"):
                    err("in_room", "Leave this room first")
                elif t == "leave":
                    room.remove(player, now)
                    room = player = None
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
