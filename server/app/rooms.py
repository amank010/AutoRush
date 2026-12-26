"""Rooms, players and the race flow for Auto Rush multiplayer.

The server is a referee and a relay, not a physics engine: every browser
simulates its own auto and streams its pose to the others at ~20 Hz. The
server owns everything the players have to agree on: who is in the room,
the race settings, the grid, the moment the lights go green (on the server
clock, which every client syncs to), finishing order and results.

Everything here is plain synchronous code driven by one asyncio event loop,
so it needs no locks. Messages leave through Player.send(), which only
queues them; each connection's writer task does the socket I/O, so a slow
phone never holds up anybody else's updates.
"""

from __future__ import annotations

import json
import math
import os
import random
import secrets
import time
from collections import deque
from typing import Any, Callable, Protocol

from . import bots, chatfilter, moderation, prizes

PROTOCOL = 1
PIN_DIGITS = 4
MAX_PLAYERS = 12  # a friends' room: six rows of two on the grid (22 Dec; eight before)
OLD_MAX_PLAYERS = 8  # …while anyone in it has a build whose grid stops at eight (WIRE_CAPS "room12")
VOICE_SEATS = 8  # in voice at once: each hears every other over a connection of their own (a mesh)
MIN_PLAYERS = 2
MAX_ROOMS = 4000

# every city's tracks; a room races in one city at a time
CITIES = {
    "gurugram": ("cyber", "nh48", "mahipalpur"),
    "delhi": ("sansad", "cp", "kartavya", "redfort", "cpc"),
    "mumbai": ("marine",),
    "bengaluru": ("indiranagar",),
    "manali": ("atal",),
    "bandung": ("asiaafrika",),
    "bangkok": ("yaowarat",),
    # the Christmas event's (Jingle Rush): rooms pick it only while it's on (EVENT_CITIES), and
    # Play Online never does (its pool leaves event tracks out)
    "kolkata": ("parkstreet",),
}
TRACKS = tuple(t for tracks in CITIES.values() for t in tracks)
# an event's city: open from, until (ms since the epoch: 00:00 on 24 Dec to 00:00 on 4 Jan, India's
# time; the game's race/christmas.js has the same dates), then put away till next year
EVENT_CITIES = {"kolkata": (1_798_050_600_000, 1_799_001_000_000)}
EVENT_TRACKS = frozenset(t for c in EVENT_CITIES for t in CITIES[c])


def event_open(city: str, at_ms: float | None = None) -> bool:
    """Whether a city a room may race in is open now (every city that isn't an event's always is)."""
    span = EVENT_CITIES.get(city)
    if span is None:
        return True
    # (a race server on your own computer, to try an event before its day: EVENTS_OPEN=1. Never
    # on Render: it would open the event early for everyone)
    if at_ms is None and os.environ.get("EVENTS_OPEN") == "1":
        return True
    now = at_ms if at_ms is not None else time.time() * 1000
    return span[0] <= now < span[1]

# a client lists what its build can race; Gurugram needs nothing (every build has it)
CITY_CAP = {"gurugram": None, "delhi": "delhi", "mumbai": "mumbai", "bengaluru": "bengaluru", "manali": "manali", "bandung": "bandung", "bangkok": "bangkok", "kolkata": "parkstreet"}
# builds that changed what a race is: roads2 (road widths, underpasses,
# jumps), roads3 (footpaths an auto can drive up onto, solid scenery):
# one with a change and one without would race different roads; police
# (police chases online): one would have the police after them and the
# other wouldn't, nor see them. So they can't share a race (builds from
# before a change never send it). Each with what the racer still on the
# old build is told.
BUILD_CAPS = {
    "roads2": "the roads have changed",
    "roads3": "the roads have changed",
    "police": "police chases are online now",
    "guns": "the autos have guns now",
}
# tracks added after the builds already out there: only a room whose every
# racer's build lists the track's cap races it (cpc: Connaught Place at 1:1)
TRACK_CAP = {"cpc": "cpc"}
TRACK_NAMES = {"cpc": "Connaught Place"}
LIVERIES = ("classic", "mumbai", "pink", "electric", "raja", "neon", "sunshine", "tiger", "oranye", "tuktuk")
LAPS = (1, 3, 5)
TIMES = ("morning", "sunset", "night")
WEATHERS = ("clear", "rain")
DEFAULT_SETTINGS = {"city": "gurugram", "track": "random", "laps": 3, "time": "sunset", "weather": "clear"}

COUNTDOWN_MS = 4000  # "go" message -> green light (the 3-2-1 plays in the last 3 s)
LOAD_TIMEOUT_MS = 25_000  # anyone still building the city after this starts late
FINISH_GRACE_MS = 60_000  # after the winner crosses the line, the rest get this long
RACE_CAP_MS_PER_LAP = 240_000  # hard stop for a race nobody finishes
MIN_LAP_S = 15.0  # no lap of any track is faster than this, even flat out on nitro
FINISH_SLACK_S = 3.0  # a reported finish time must be this close to the server's clock
OFFLINE_GRACE_MS = 120_000  # a dropped connection keeps its seat this long (long enough to go and share the PIN)
RACE_OFFLINE_MS = 15_000  # a racer offline this long mid-race no longer holds up everybody else's results
HOST_AWAY_MS = 10_000  # an offline host hands the room to someone who is there
MAX_NAME = 20  # CrazyGames usernames are 6-20 characters
STATE_FIELDS = 16  # numbers in one pose update
STATE_LIMIT = 1e6  # no pose field but the time stamp (d[0]) is ever this big
CRASH_FIELDS = 15  # a takedown: [time, the flipped auto's starting state (13), closing speed]
CRASH_EVERY_MS = 400  # one racer can't flip autos faster than this
# police: every racer's own browser runs the police chasing them (as it drives
# their auto) and streams the units to the room, `cops`: [time, state, then
# COPS_UNIT numbers for each unit]
COPS_HEAD = 2
COPS_UNIT = 11
COPS_MAX = 6  # units in one message (nobody has more than four after them)
COPS_EVERY_MS = 60  # one racer's units, at most this often (they're sent ~10 a second)
COPS_NOTE_MS = 200  # … and a message with none (the chase over, or caught) this often
# beyond the original protocol; clients only use what is listed ("wreck": a
# racer's own auto going over after hitting something solid, sent as a crash
# whose victim is the sender; "tracks": a host's Random race is on one of the
# tracks they own, see Player.tracks; "mumbai": this server has the city, so
# the game offers it; "bengaluru" and "manali" the same; Manali's Atal Tunnel
# is a sprint, one run whatever the room's laps: each browser races it once,
# and a finish there is longer than laps x MIN_LAP_S anyway)
# "guns": gunfire passed round the room (`gun`: [time, kind, numbers…], a hit
# sent to its victim alone; each racer's browser keeps its own auto's health)
# "next": Play Online, someone over the line while others race on asks for the
# next race now (Lobby.next_race) rather than waiting for them all to finish
# "report": players can block and report each other (moderation.py; the game
# shows its ⋯ menu only on a server that lists it)
FEATURES = ("crash", "cities", "wreck", "cpc", "chat", "voice", "police", "tracks", "mumbai", "guns", "public", "lean", "next", "bengaluru", "manali", "report", "bandung", "parkstreet", "room12", "bangkok")
# what a client's build can take beyond the original protocol, that doesn't
# change the race (so builds with and without it share one): "lean", poses
# packed into one message (`S`) and thinned out by distance, see _relay_state;
# "room12", a grid, a lobby and a name colour for up to twelve in a friends' room
WIRE_CAPS = frozenset({"lean", "room12"})
# lean: how often an auto's poses go to someone, by how far apart they are
# (every pose within NEAR_M: bumps and drafting need them all; every other one
# out to FAR_M; one in six beyond, a dot on the minimap), and for an auto that
# has finished (cruising home, nothing to race), one in ten
NEAR_M = 40.0
FAR_M = 250.0
EVERY_MID = 2
EVERY_FAR = 6
EVERY_DONE = 10
# lean: a pose for someone with more than one auto streaming to them waits this
# long for the others, so they go together in one message (fewer packets)
POSE_HOLD_S = 0.03
# Play Online (Lobby.find): a public room, strangers matched by the number of
# racers they asked for. It has no PIN anyone can type ("Q…"), no host and no
# settings: the server fills it (people as they come, bots for the seats left,
# bots.py), picks the race and starts it.
# (the operator's rules, 23 Nov: one queue for everyone, up to eight people a race;
# one clock per room, never more than 10 s, that nobody joining puts back up;
# two rooms waiting at once become one, on the sooner clock; bots only for someone alone)
PUBLIC_SEATS = 8  # people in one public race, at most (a friends' room takes MAX_PLAYERS)
PUBLIC_WAIT_MS = 10_000  # a room's clock: from the first person in (or the last race's end) to the race
PUBLIC_PAUSE_MS = 5_000  # …and never sooner than this after a race (its final results)
PUBLIC_FULL_MS = 1_500  # eight people in, or the wait over: a moment to see who is in, then the race
# when the wait is up, bots top the race up to this many racers (the operator's rule,
# 24 Nov: three for someone alone, two for two people, one for three, none for four;
# before, only someone alone got bots). A person still takes a bot's seat first.
PUBLIC_RACERS = 4
# the lights wait at most this long after the first person is on the grid for anyone
# still building the city (a slow phone, a tab in the background): they start late
# (the operator's rule, 24 Nov: the grid must never look frozen). Friends: LOAD_TIMEOUT_MS
PUBLIC_GRID_MS = 5_000
BOT_JOIN_MS = (300.0, 700.0)  # … one by one, this far apart (as if at the last moment)
BOT_STALL_MS = 2_500  # the browser driving a bot silent this long mid-race: another takes over
PUBLIC_OFFLINE_MS = 30_000  # a dropped seat in a public room is kept this long (not OFFLINE_GRACE_MS: nobody shares a PIN)
# everyone races their laps to the end (the operator's rule, 24 Nov): nobody over
# the line first cuts a person's race short (FINISH_GRACE_MS runs out on bots
# only); someone who has stopped racing, though, doesn't hold the room up: not
# moved PUBLIC_MOVE_M round the race in PUBLIC_IDLE_MS (away from the game, the
# game in the background, the connection gone). RACE_CAP_MS_PER_LAP still ends it.
# Nor does anyone over the line wait for the rest (the operator's rule, later the
# same day): they go on to the next race at once (`next`, Lobby.next_race), into the
# room waiting for its race or a new one; the race they leave goes on without them.
PUBLIC_IDLE_MS = 30_000
PUBLIC_MOVE_M = 10.0
PUBLIC_LAPS = 2
PUBLIC_TIMES = (("sunset", 0.4), ("night", 0.3), ("morning", 0.3))
# (a street known for its night: Bangkok's Yaowarat and its neon, mostly after dark)
TRACK_TIMES = {"yaowarat": (("night", 0.7), ("sunset", 0.2), ("morning", 0.1))}
PUBLIC_RAIN = 0.2
MAX_FINDS = 20  # Play Online searches per address per minute
# a timer for lean batching: (delay s, fn) -> None. main.py sets the event loop's
# call_later; with none (tests), a held pose goes out at once
schedule: Callable[[float, Callable[[], None]], Any] | None = None
GUN_FIELDS = 12  # numbers in one `gun` message, at most
GUN_BURST = 14.0  # `gun` messages a racer can send at once…
GUN_REFILL_MS = 45.0  # …then one more each this often (shots go ~10 a second, in batches)
# chat: typed messages (cleaned and filtered here, see chatfilter.py) and quick
# chat (a preset phrase or emoji, sent as an id: clients show the ones they know)
CHAT_KEEP = 30  # recent messages a room keeps for anyone joining or coming back
CHAT_BURST = 5.0  # messages a player can send at once…
CHAT_REFILL_MS = 1200.0  # …then one more each this often
CHAT_IDS = 64  # quick-chat ids are 0..63
REPORT_BURST = 3.0  # reports a player can send at once…
REPORT_REFILL_MS = 20_000.0  # …then one more each this often
# where each report goes (main.py: moderation.Reports.add, which keeps it for
# /admin and sends it on to the website's API); None in tests that don't look
report_sink: Callable[[dict], None] | None = None
# voice: the audio goes straight between browsers (WebRTC). The server only
# keeps who is in voice and passes the setup messages ("rtc") between two
# players who both are; it never carries a byte of sound.
VOICE_BURST = 8.0  # joining voice / unmuting, at once…
VOICE_REFILL_MS = 500.0  # …then once each this often (leaving and muting always go through)
# a new version of this server is starting (a deploy: the host stops this one,
# main.py _drain): everyone is told first. A room between races closes after
# this long to read it; a race on runs to its finish first if it can, else this
# long before the end everyone in it gets a last warning
UPDATE_NOTICE_MS = 15_000
UPDATE_LAST_MS = 20_000
UPDATE_CLOSE = 4012  # the socket's close code: "updated, reload" (not "dropped, reconnect")


def now_ms() -> float:
    return time.monotonic() * 1000.0


def dumps(msg: dict) -> str:
    return json.dumps(msg, separators=(",", ":"), allow_nan=False)


def clean_name(raw: Any) -> str:
    """Printable, single-spaced, at most MAX_NAME characters."""
    text = raw if isinstance(raw, str) else ""
    text = "".join(ch for ch in text if ch.isprintable())
    text = " ".join(text.split())[:MAX_NAME].strip()
    return text or "Racer"


def clean_livery(raw: Any, prize_pass: Any = None) -> str:
    """The auto a racer is seated in: one of LIVERIES, an event's prize with its winner's
    pass (prizes.py), else the first."""
    if raw in LIVERIES:
        return raw
    if raw in prizes.PRIZE_LIVERIES and prizes.pass_ok(raw, prize_pass):
        return raw
    return LIVERIES[0]


def clean_tracks(raw: Any) -> frozenset[str] | None:
    """The tracks a player owns (bought in their game), or None from a build that doesn't say (it owns them all)."""
    if not isinstance(raw, list):
        return None
    return frozenset(t for t in raw[: len(TRACKS) * 2] if isinstance(t, str) and t in TRACKS)


def clean_caps(raw: Any) -> frozenset[str]:
    """What a client's build can do (e.g. race Delhi); unknown words are kept out."""
    known = {c for c in CITY_CAP.values() if c} | set(BUILD_CAPS) | set(TRACK_CAP.values()) | WIRE_CAPS
    return frozenset(c for c in raw if isinstance(c, str) and c in known) if isinstance(raw, list) else frozenset()


def public_name(name: str) -> str:
    """A name strangers will see: one with a word the chat filter hides becomes one of the game's own."""
    return name if chatfilter.mask(name) == name else random.choice(bots.NAMES[:10])


def _pick(weighted: tuple[tuple[str, float], ...]) -> str:
    roll = random.random()
    for value, share in weighted:
        roll -= share
        if roll < 0:
            return value
    return weighted[-1][0]


def _valid_pose(d: Any) -> bool:
    if not isinstance(d, list) or not 0 < len(d) <= STATE_FIELDS:
        return False
    if not all(type(x) in (int, float) for x in d):
        return False
    return not any(abs(x) > STATE_LIMIT for x in d[1:])  # nothing a real browser sends


class Conn(Protocol):
    """What a Player needs from its connection (see main.Connection)."""

    def send(self, text: str) -> None: ...

    def close(self, code: int = 1000) -> None: ...


class Bucket:
    """A token bucket: `size` at once, then one more every `refill_ms`."""

    def __init__(self, size: float, refill_ms: float, now: float):
        self.size = size
        self.refill_ms = refill_ms
        self.tokens = size
        self.stamp = now

    def take(self, now: float) -> bool:
        self.tokens = min(self.size, self.tokens + max(0.0, now - self.stamp) / self.refill_ms)
        self.stamp = now
        if self.tokens >= 1:
            self.tokens -= 1
            return True
        return False


class GameError(Exception):
    """A request the server refuses; `code` is for the client, `msg` for people."""

    def __init__(self, code: str, msg: str):
        super().__init__(msg)
        self.code = code
        self.msg = msg


class Player:
    def __init__(self, pid: str, name: str, livery: str, conn: Conn | None, now: float, caps: frozenset[str] = frozenset(), tracks: frozenset[str] | None = None):
        self.pid = pid
        self.name = name
        self.livery = livery
        self.caps = caps  # what this player's build of the game can race (see CITY_CAP)
        # the tracks they own in their game (None: a build from before tracks
        # were bought, which has them all); as host, Random picks from these
        self.tracks = tracks
        self.token = secrets.token_urlsafe(18)
        self.conn = conn
        self.online = True
        self.offline_since = 0.0
        self.joined = now
        self.voice = False  # in the room's voice chat
        self.mic = False  # …with the microphone on (others see who is muted)
        self.color = 0  # the player's colour in the room (chat names): unique among those in it, 0..MAX_PLAYERS-1
        self.chat_limit = Bucket(CHAT_BURST, CHAT_REFILL_MS, now)
        self.report_limit = Bucket(REPORT_BURST, REPORT_REFILL_MS, now)
        # blocking and reporting (moderation.py): a hash of the device's own id
        # (never sent to anyone); the block keys its browser handed back, oldest
        # first; which players here they match, as last told; and whether its
        # typed chat is off after reports from two other devices
        self.dev = moderation.device_hash(None)
        self.block_keys: dict[str, None] = {}
        self.told_blocked: tuple[str, ...] | None = None
        self.chat_off = False
        self.gun_limit = Bucket(GUN_BURST, GUN_REFILL_MS, now)
        self.voice_limit = Bucket(VOICE_BURST, VOICE_REFILL_MS, now)
        # a bot (Play Online, bots.py): no connection, always "online"; the
        # human whose browser drives it in a race, and how it drives
        self.bot = False
        self.owner = ""
        self.skill = "normal"
        self.persona = ""  # (a bot's character at the wheel: bots.PERSONAS)
        # Play Online: when this person's wait for others runs out (the room's
        # clock is the soonest of those in it); `moved`: their seat now, in the
        # room theirs was merged into (Lobby._merge_public; main.py follows it)
        self.start_by = 0.0
        self.moved: tuple[Room, Player] | None = None
        # lean (WIRE_CAPS): poses for this player packed into one message, held
        # POSE_HOLD_S for the others; `flushing`: a send is already planned
        self.lean = "lean" in caps
        self.out: list[str] = []
        self.flushing = False
        self.reset_race()

    def reset_race(self) -> None:
        self.in_race = False
        self.loaded = False
        self.status = ""  # racing | finished | dnf | left
        self.finish_time: float | None = None
        self.best_lap: float | None = None
        self.progress = 0.0
        self.last_crash = -1e12
        self.last_cops = -1e12
        self.last_cops_note = -1e12
        # the latest pose: where this auto is (x, z), how many have come, when the last did
        self.pos: tuple[float, float] | None = None
        self.seq = 0
        self.last_pose = 0.0
        # Play Online: when the auto last got PUBLIC_MOVE_M further round the race (or
        # back: sent to the start), and from where (a racer who stops doesn't hold the room)
        self.moved_at = 0.0
        self.moved_from = 0.0

    def send(self, text: str) -> None:
        if self.conn is not None and self.online:
            self.conn.send(text)

    def flush(self) -> None:
        """The poses held for this player (lean), in one message."""
        self.flushing = False
        if not self.out:
            return
        text = '{"t":"S","b":[' + ",".join(self.out) + "]}"
        self.out = []
        self.send(text)

    def public(self) -> dict:
        # (a bot's is exactly like a person's: nothing in it says which it is)
        return {
            "pid": self.pid,
            "name": self.name,
            "livery": self.livery,
            "online": self.online,
            "inRace": self.in_race,
            "voice": self.voice,
            "mic": self.mic,
            "color": self.color,
        }


class Room:
    def __init__(self, pin: str, now: float):
        self.pin = pin
        self.players: dict[str, Player] = {}  # insertion order = join order
        self.host = ""
        self.phase = "lobby"  # lobby | loading | racing
        self.settings = dict(DEFAULT_SETTINGS)
        self.race_id = 0
        self.race: dict | None = None
        self.last_results: dict | None = None
        self.next_pid = 1
        self.track_bag: list[str] = []
        self.bag_pool: frozenset[str] = frozenset()  # the tracks the bag was filled from
        self.last_track = ""
        self.touched = now
        self.owner_ip = ""  # the address that opened it (see Lobby.MAX_ROOMS_PER_IP)
        self.chat: deque[dict] = deque(maxlen=CHAT_KEEP)
        self.chat_at: deque[float] = deque(maxlen=CHAT_KEEP)  # when each of those was said (now_ms)
        # (and each typed one as it was typed, before the filter: for /admin only, never sent to players)
        self.chat_said: deque[str | None] = deque(maxlen=CHAT_KEEP)
        self.chat_bot: deque[bool] = deque(maxlen=CHAT_KEEP)  # (said by a bot: for /admin only)
        self.chat_seq = 0
        # reports in this room: the reported device -> {reporting device: reason};
        # and who left lately, still reportable (and blockable) for a while: pid -> (player, when)
        self.reports: dict[str, dict[str, str]] = {}
        self.left_recent: dict[str, tuple[Player, float]] = {}
        # Play Online: what bots are about to say (quick chat): (at, pid, kind, number)
        self.bot_chat: list[tuple[float, str, str, int]] = []
        self.serial = 0  # a number for the operator's chat view (Lobby.recent_chat), not the PIN
        # voice: TURN credentials for this room's players, when the server has a
        # TURN key (see ice.py): (good until, servers), and a fetch in flight
        self.ice_cache: tuple[float, list] | None = None
        self.ice_task: Any = None
        # this server being replaced (drain): until when it can stay, when this room closes
        self.update_by: float | None = None
        self.close_at: float | None = None
        # Play Online (Lobby.find): open to strangers with this build (`key`,
        # their caps), PUBLIC_SEATS at most. The race starts at `deadline`:
        # PUBLIC_WAIT_MS after the first person in sat down (or the last race
        # ended), the soonest `start_by` of the people in it (never before
        # `not_before`, the look at the last race's results), or at once with eight;
        # by then bots top it up to PUBLIC_RACERS (one by one, the next at
        # `next_bot`); `start_at`: the moment it is prepared
        self.public = False
        self.size = PUBLIC_SEATS
        self.key: frozenset[str] = frozenset()
        self.opened = now
        self.deadline = 0.0
        self.not_before = 0.0
        self.start_at = 0.0
        self.next_bot = 0.0

    @property
    def seats(self) -> int:
        if self.public:
            return self.size
        # (one old build in it, the Android app before its update or a page not reloaded, and the room
        # stays at the eight that build can show and put on its grid)
        return MAX_PLAYERS if all("room12" in p.caps for p in self.humans()) else OLD_MAX_PLAYERS

    def humans(self) -> list[Player]:
        return [p for p in self.players.values() if not p.bot]

    def bots(self) -> list[Player]:
        return [p for p in self.players.values() if p.bot]

    # ------------------------------------------------------------ messaging
    def snapshot(self) -> dict:
        snap = {
            "pin": self.pin,
            "host": self.host,
            "phase": self.phase,
            "race": self.race_id,
            "settings": self.settings,
            "players": [p.public() for p in self.players.values()],
            "max": self.seats,
        }
        if self.public:
            # (the seat list's countdown, on the server clock: every seat taken
            # by `deadline`, the race prepared at `startAt` once they are)
            snap["public"] = True
            snap["deadline"] = round(self.deadline, 1)
            if self.start_at:
                snap["startAt"] = round(self.start_at, 1)
        if self.phase == "loading" and self.race:
            # (on the grid: the lights go once everyone has built the city, or at
            # `goBy`; a friends' room also says who is still building it. Play Online
            # doesn't: bots are on the grid at once, so the list would say who is one)
            snap["goBy"] = round(self.race["load_deadline"], 1)
            if not self.public:
                snap["loading"] = [p.pid for p in self.players.values() if p.in_race and p.online and not p.loaded]
        elif self.phase == "racing" and self.race:
            # (when the lights go, or went: a browser cut off as `go` was said reads it here)
            snap["goAt"] = round(self.race["go_at"], 1)
        return snap

    def broadcast(self, msg: dict, *, exclude: Player | None = None, racers_only: bool = False) -> None:
        text = dumps(msg)
        for p in self.players.values():
            if p is exclude or (racers_only and not p.in_race):
                continue
            p.send(text)

    def broadcast_room(self) -> None:
        self.broadcast({"t": "room", "room": self.snapshot()})

    # -------------------------------------------------------------- members
    def add(self, name: str, livery: str, conn: Conn | None, now: float, caps: frozenset[str] = frozenset(), tracks: frozenset[str] | None = None, bot: bool = False, dev: str | None = None) -> Player:
        # (Play Online: a person takes a bot's seat first, as if it had left: the room
        # fills up with people, race by race, the operator's rule)
        spare = self._spare_bot() if self.public and not bot else None
        if spare is not None:
            self.remove(spare, now)
        if len(self.players) >= self.seats:
            raise GameError("full", f"Room {self.pin} is full ({self.seats}/{self.seats})")
        if not self.public and not bot and "room12" not in caps and len(self.players) >= OLD_MAX_PLAYERS:
            raise GameError("update", f"Refresh the game to join: room {self.pin} has more than {OLD_MAX_PLAYERS} racers")
        taken = {p.name.lower() for p in self.players.values()}
        base, n = name, 2
        while name.lower() in taken:
            suffix = f" {n}"
            name = base[: MAX_NAME - len(suffix)] + suffix
            n += 1
        pid = f"p{self.next_pid}"
        self.next_pid += 1
        player = Player(pid, name, livery, conn, now, caps, tracks)
        player.bot = bot
        if dev:
            player.dev = dev
        # (the first colour nobody in the room has: everyone in it reads differently in the chat)
        taken_colors = {p.color for p in self.players.values()}
        player.color = next(c for c in range(MAX_PLAYERS) if c not in taken_colors)
        self.players[pid] = player
        if not self.host and not self.public:
            self.host = pid
        self.touched = now
        return player

    def _spare_bot(self) -> Player | None:
        """The bot to stand down for a person who wants the seat: the one who sat down last (none mid-race)."""
        if self.phase != "lobby":
            return None
        spare = [p for p in self.players.values() if p.bot and not p.in_race]
        return max(spare, key=lambda p: p.joined) if spare else None

    def add_bot(self, now: float) -> Player:
        """A bot sits down (Play Online): a name like a player's, any livery, a character of its own."""
        name = bots.pick_name({p.name.lower() for p in self.players.values()})
        bot = self.add(name, random.choice(LIVERIES), None, now, self.key, None, bot=True)
        bot.persona = bots.pick_persona([b.persona for b in self.bots() if b is not bot])
        bot.skill = bots.PERSONA_SKILL.get(bot.persona) or bots.pick_skill()
        return bot

    def bot_says(self, bot: Player, event: str, at: float) -> None:
        """Maybe a quick-chat line from a bot, at `at` (bots.line: by event and persona)."""
        said = bots.line(event, bot.persona)
        if said:
            self.bot_chat.append((at, bot.pid, said[0], said[1]))

    def _bot_chat_tick(self, now: float) -> None:
        due = [c for c in self.bot_chat if c[0] <= now]
        if not due:
            return
        self.bot_chat = [c for c in self.bot_chat if c[0] > now]
        for _, pid, kind, i in due:
            bot = self.players.get(pid)
            if bot is not None and bot.bot:
                self._chat(bot, {"k": kind, "i": i}, now)

    def welcome(self, player: Player) -> None:
        msg = {"t": "welcome", "pid": player.pid, "token": player.token, "room": self.snapshot(), "features": list(FEATURES)}
        # what was said before (or while the connection was down); in Play Online
        # only by those still here: whoever has left took their words with them (the
        # operator's rule, 24 Nov; /admin still has them, Lobby.recent_chat)
        said = [m for m in self.chat if not self.public or m.get("p") in self.players]
        if said:
            msg["chat"] = said
        player.send(dumps(msg))
        # someone rejoining after the race ended still gets to see how it went
        if self.last_results and player.pid in {r["pid"] for r in self.last_results["rows"]}:
            player.send(dumps(self.last_results))

    def disconnect(self, player: Player, now: float) -> None:
        """The socket dropped: keep the seat for a while in case they come back."""
        player.online = False
        player.conn = None
        player.offline_since = now
        self.broadcast_room()
        self._check_grid(now)  # (the one still building the city, gone: no need to wait for them)

    def resume(self, player: Player, conn: Conn, now: float, prepared: int | None = None) -> None:
        """Back in their seat. `prepared`: the last race this browser was told to get
        ready for (None: a reloaded page, which has lost its race, or an older build)."""
        old = player.conn
        player.conn = conn
        player.online = True
        player.offline_since = 0.0
        if old is not None and old is not conn:
            old.close(4000)  # the half-dead socket this one replaces
        self.touched = now
        self.welcome(player)
        if self.race and player.in_race:
            # what was said once, while their connection was down or its messages lost with
            # it: the race to get ready for, and the lights. (Without them the browser sat on
            # the grid, "Waiting for the others…", for good: the operator's report, 22 Dec 2026)
            if prepared is not None and prepared != self.race_id and player.status == "racing":
                player.send(self.race["prepare"])
            if self.phase == "racing":
                player.send(self._go_msg())
        if self.public and self.race and player.in_race:
            # (its bots went to someone else while it was away: it must stop driving them)
            self._own_bots(now)
            self._tell_bots(player)
        self.broadcast_room()

    def remove(self, player: Player, now: float, reason: str = "left") -> None:
        if self.players.pop(player.pid, None) is None:
            return
        if not player.bot:
            self.left_recent[player.pid] = (player, now)  # (what they said can still be reported)
        if player.in_race and self.race and player.status == "racing":
            player.status = "left"
        if self.race and player.pid in self.race["racers"]:
            self.race["gone"][player.pid] = player
        if self.host == player.pid:
            # the longest-serving player still connected takes over
            rest = sorted(self.players.values(), key=lambda p: (not p.online, p.joined))
            self.host = rest[0].pid if rest else ""
        self.broadcast({"t": "left", "p": player.pid, "reason": reason})
        if self.public:
            if not self.humans():
                # nobody left to race with them: the bots go too (and the room with them)
                for b in self.bots():
                    self.players.pop(b.pid, None)
                    if self.race and b.pid in self.race["racers"]:
                        self.race["gone"][b.pid] = b
            elif not player.bot:
                self._own_bots(now)  # (whatever this player was driving, someone else does now)
        self.broadcast_room()
        self._update_blocks()
        self._check_grid(now)
        if self.race:
            self._check_race_over(now)

    # ------------------------------------------------------------- requests
    def _actor(self, player: Player, msg: dict) -> Player | None:
        """Who a race message speaks for: the sender, or with `as` one of the bots its browser drives."""
        as_pid = msg.get("as")
        if as_pid is None:
            return player
        bot = self.players.get(as_pid) if isinstance(as_pid, str) else None
        return bot if bot is not None and bot.bot and bot.owner == player.pid else None

    def handle(self, player: Player, msg: dict, now: float) -> None:
        t = msg.get("t")
        self.touched = now
        if t == "s":
            self._relay_state(player, msg.get("d"), msg.get("b"), now)
        elif t == "horn":
            actor = self._actor(player, msg)
            if actor is not None and actor.in_race and self.phase == "racing":
                self.broadcast({"t": "horn", "p": actor.pid}, exclude=player, racers_only=True)
        elif t == "crash":
            actor = self._actor(player, msg)
            if actor is not None:
                self._relay_crash(actor, msg.get("p"), msg.get("d"), now, sender=player)
        elif t == "cops":
            actor = self._actor(player, msg)
            if actor is not None:
                self._relay_cops(actor, msg.get("d"), msg.get("to"), now, sender=player)
        elif t == "gun":
            actor = self._actor(player, msg)
            if actor is not None:
                self._relay_gun(actor, msg.get("d"), msg.get("to"), now, sender=player)
        elif t == "livery":
            player.livery = clean_livery(msg.get("livery"), msg.get("pass"))
            self.broadcast_room()
        elif t == "settings":
            self._set_settings(player, msg)
        elif t == "owned":
            # (a track bought in the room: what this player could pick from as host)
            if isinstance(msg.get("tracks"), list):
                player.tracks = clean_tracks(msg["tracks"])
        elif t == "start":
            self._start(player, now)
        elif t == "loaded":
            self._loaded(player, msg.get("race"), now)
        elif t == "finish":
            actor = self._actor(player, msg)
            if actor is not None:
                self._finish(actor, msg, now)
        elif t == "retire":
            self._retire(player, now)
        elif t == "kick":
            self._kick(player, msg.get("pid"), now)
        elif t == "chat":
            actor = self._actor(player, msg)
            # (a bot's line, sent by the browser driving it: quick chat only, never typed)
            if actor is not None and (actor is player or msg.get("k") in ("q", "e")):
                self._chat(actor, msg, now)
        elif t == "voice":
            self._voice(player, msg, now)
        elif t == "block":
            self._block(player, msg.get("p"), msg.get("on") is not False)
        elif t == "blocks":
            self._set_blocks(player, msg.get("k"))
        elif t == "report":
            self._report(player, msg.get("p"), msg.get("r"), now)
        elif t == "rtc":
            self._relay_rtc(player, msg.get("to"), msg.get("d"))
        else:
            raise GameError("bad_request", f"Unknown message {t!r}")

    def _require_host(self, player: Player) -> None:
        if self.public:
            raise GameError("public", "Play Online races are set up by the server")
        if player.pid != self.host:
            raise GameError("not_host", "Only the host can do that")

    def _set_settings(self, player: Player, msg: dict) -> None:
        self._require_host(player)
        if self.phase != "lobby":
            raise GameError("busy", "Wait for this race to finish")
        s = self.settings
        city = msg.get("city")
        if isinstance(city, str) and city in CITIES and city != s["city"]:
            if not event_open(city):
                raise GameError("closed", "That event isn't on right now")
            self._check_city(city, [p for p in self.players.values()])
            s["city"] = city
            if s["track"] not in CITIES[city]:
                s["track"] = "random"
            self.track_bag = []
        if msg.get("track") in (*CITIES[s["city"]], "random"):
            s["track"] = msg["track"]
        # (a city with one track has no Random: it races that track)
        if s["track"] == "random" and len(CITIES[s["city"]]) == 1:
            s["track"] = CITIES[s["city"]][0]
        if type(msg.get("laps")) is int and msg["laps"] in LAPS:
            s["laps"] = msg["laps"]
        if msg.get("time") in TIMES:
            s["time"] = msg["time"]
        if msg.get("weather") in WEATHERS:
            s["weather"] = msg["weather"]
        self.broadcast_room()

    def _kick(self, player: Player, pid: Any, now: float) -> None:
        self._require_host(player)
        target = self.players.get(pid) if isinstance(pid, str) else None
        if target is None or target is player:
            return
        conn = target.conn
        target.send(dumps({"t": "kicked"}))
        self.remove(target, now, reason="kicked")
        if conn is not None:
            conn.close(4001)

    @staticmethod
    def _check_city(city: str, players: list[Player]) -> None:
        """Everyone has to be able to build the city (an old build can't race Delhi)."""
        cap = CITY_CAP[city]
        stale = [p.name for p in players if cap and cap not in p.caps]
        if stale:
            who = stale[0] if len(stale) == 1 else f"{len(stale)} racers"
            raise GameError("update", f"{who} must refresh the game to race in {city.title()}")

    @staticmethod
    def _check_build(players: list[Player]) -> None:
        """Everyone races the same race: no mixing builds from before and after a change (BUILD_CAPS)."""
        for cap, why in BUILD_CAPS.items():
            stale = [p.name for p in players if cap not in p.caps]
            if stale and len(stale) < len(players):
                who = stale[0] if len(stale) == 1 else f"{len(stale)} racers"
                raise GameError("update", f"{who} must refresh the game: {why}")

    @staticmethod
    def _can_race(track: str, players: list[Player]) -> bool:
        cap = TRACK_CAP.get(track)
        return not cap or all(cap in p.caps for p in players)

    @classmethod
    def _check_track(cls, track: str, players: list[Player]) -> None:
        """A track newer than some racer's build can't be picked for them."""
        if track == "random" or cls._can_race(track, players):
            return
        stale = [p.name for p in players if TRACK_CAP[track] not in p.caps]
        who = stale[0] if len(stale) == 1 else f"{len(stale)} racers"
        raise GameError("update", f"{who} must refresh the game to race {TRACK_NAMES.get(track, track)}")

    # ----------------------------------------------------------------- race
    def _random_pool(self, racers: list[Player]) -> list[str]:
        """What a Random race can be on: the city's tracks that every racer's build has and the host owns."""
        city = CITIES[self.settings["city"]]
        host = self.players.get(self.host)
        owned = host.tracks if host is not None else None
        pool = [t for t in city if self._can_race(t, racers) and (owned is None or t in owned)]
        if not pool and owned is not None:
            # (a host with none of the city's: its first track, which comes with the city)
            pool = [t for t in city[:1] if self._can_race(t, racers)]
        return pool

    def _pick_track(self, racers: list[Player] | None = None) -> str:
        choice = self.settings["track"]
        if choice != "random":
            return choice
        racers = racers if racers is not None else [p for p in self.players.values() if p.online]
        pool = self._random_pool(racers)
        if not pool:
            return CITIES[self.settings["city"]][0]
        # (a shuffled bag of the pool: every one before any repeats; a fresh bag
        # once the pool changes: another city, host or build, a track bought)
        if frozenset(pool) != self.bag_pool:
            self.track_bag, self.bag_pool = [], frozenset(pool)
        if not self.track_bag:
            bag = list(pool)
            random.shuffle(bag)
            if len(bag) > 1 and bag[0] == self.last_track:
                bag[0], bag[1] = bag[1], bag[0]
            self.track_bag = bag
        return self.track_bag.pop(0)

    def _start(self, player: Player, now: float) -> None:
        self._require_host(player)
        if self.update_by is not None:
            raise GameError("updating", "A new version is on its way: this room closes in a moment")
        if self.phase != "lobby":
            raise GameError("busy", "A race is already on")
        racers = [p for p in self.players.values() if p.online]
        if len(racers) < MIN_PLAYERS:
            raise GameError("alone", "You need at least one friend in the room to race")
        if not event_open(self.settings["city"]):
            # (a room set to an event's city when the event ended: back to Gurugram)
            self.settings.update(city="gurugram", track="random")
            self.track_bag = []
            self.broadcast_room()
            raise GameError("closed", "That event is over: the room is back in Gurugram")
        self._check_city(self.settings["city"], racers)
        self._check_build(racers)
        self._check_track(self.settings["track"], racers)
        random.shuffle(racers)  # the grid
        self._launch(racers, self._pick_track(racers), now)

    def _launch(self, racers: list[Player], track: str, now: float) -> None:
        """The race is on: everyone in `racers` (in grid order) builds `track`."""
        self.last_track = track
        self.race_id += 1
        for p in self.players.values():
            p.reset_race()
        for p in racers:
            p.in_race = True
            p.status = "racing"
        s = self.settings
        self.race = {
            "id": self.race_id,
            "track": track,
            "laps": s["laps"],
            "racers": [p.pid for p in racers],
            "gone": {},  # pid -> Player, racers who left mid-race (for the results)
            "load_deadline": now + LOAD_TIMEOUT_MS,
            "go_at": 0.0,
            "first_finish": 0.0,
        }
        self.phase = "loading"
        self.last_results = None
        self.start_at = self.deadline = self.not_before = 0.0
        for p in racers:
            if p.bot:
                p.loaded = True  # (nothing to build: its driver's browser does that)
        prepare = {
            "t": "prepare",
            "race": self.race_id,
            "track": track,
            "laps": s["laps"],
            "time": s["time"],
            "weather": s["weather"],
            "grid": [p.pid for p in racers],
            "players": [{"pid": p.pid, "name": p.name, "livery": p.livery} for p in racers],
        }
        self.race["prepare"] = dumps(prepare)  # (kept for someone who comes back having missed it: resume)
        self.broadcast(prepare, racers_only=True)
        if any(p.bot for p in racers):
            self._own_bots(now)
        self.broadcast_room()

    # ---------------------------------------------------------- Play Online
    def _public_tick(self, now: float) -> None:
        """Waiting for the race: people as they come, up to eight; when the room's
        clock runs out, bots top it up to PUBLIC_RACERS racers, then the race."""
        if self.phase != "lobby" or self.update_by is not None:
            return
        people = [p for p in self.humans() if p.online]
        if not people:
            return  # (seats held for people reconnecting: nobody here to race yet)
        if self.start_at:
            if now >= self.start_at:
                self._start_public(now)
            return
        if self._plan_start():
            self.broadcast_room()
        if len(people) >= PUBLIC_SEATS:
            self._starting(max(now, self.not_before) + PUBLIC_FULL_MS)
            return
        if now < self.deadline:
            return
        # (the wait is up: a bot sits down, then another BOT_JOIN_MS later, as if
        # at the last moment, until there are PUBLIC_RACERS; then the race)
        if len(people) + len(self.bots()) < PUBLIC_RACERS and len(self.players) < self.seats:
            if now >= self.next_bot:
                self.add_bot(now)
                self.next_bot = now + random.uniform(*BOT_JOIN_MS)
                self.broadcast_room()
            if len(people) + len(self.bots()) < PUBLIC_RACERS and len(self.players) < self.seats:
                return
        self._starting(now + PUBLIC_FULL_MS)

    def _starting(self, at: float) -> None:
        """The race is prepared at `at` (the seat list's clock shows it)."""
        self.start_at = at
        self.deadline = at
        self.broadcast_room()

    def join_public(self, player: Player, now: float, start_by: float | None = None) -> None:
        """A person sat down (Lobby.find): the room's clock runs on as it was (theirs,
        PUBLIC_WAIT_MS from now, only ends later), or, merged in from a room of their
        own, the sooner of the two."""
        player.start_by = start_by if start_by is not None else now + PUBLIC_WAIT_MS
        if not self.start_at:
            self._plan_start()

    def _plan_start(self) -> bool:
        """When the race starts: the soonest any of the people here has waited long
        enough (never before the look at the last results). Returns whether that changed."""
        people = [p for p in self.humans() if p.online]
        if not people or self.start_at:
            return False
        deadline = max(self.not_before, min(p.start_by for p in people))
        if deadline == self.deadline:
            return False
        self.deadline = deadline
        return True

    def _start_public(self, now: float) -> None:
        racers = [p for p in self.players.values() if p.online]
        if not any(not p.bot for p in racers):
            return
        random.shuffle(racers)  # the grid
        # any track every person's build can race (in a friends' room, the host's
        # own; here someone in the room is as good as bound to have it), each in
        # turn before one comes round again; the city it is in, three laps, any
        # time of day, now and then rain
        humans = [p for p in racers if not p.bot]

        def buildable(track: str) -> bool:
            cap = CITY_CAP[next(c for c, ts in CITIES.items() if track in ts)]
            return (not cap or all(cap in p.caps for p in humans)) and self._can_race(track, humans)

        # (never an event's track: Play Online stays as it is, the user's pick for Christmas 2026)
        pool = [t for t in TRACKS if t not in EVENT_TRACKS and buildable(t)] or [CITIES["gurugram"][0]]
        if frozenset(pool) != self.bag_pool:
            self.track_bag, self.bag_pool = [], frozenset(pool)
        if not self.track_bag:
            bag = list(pool)
            random.shuffle(bag)
            if len(bag) > 1 and bag[0] == self.last_track:
                bag[0], bag[1] = bag[1], bag[0]
            self.track_bag = bag
        track = self.track_bag.pop(0)
        s = self.settings
        s["city"] = next(c for c, ts in CITIES.items() if track in ts)
        s["track"] = track
        s["laps"] = PUBLIC_LAPS
        s["time"] = _pick(TRACK_TIMES.get(track, PUBLIC_TIMES))
        s["weather"] = "rain" if random.random() < PUBLIC_RAIN else "clear"
        self._launch(racers, track, now)

    def _drivers(self, now: float) -> list[Player]:
        """The people whose browsers can drive bots: in the race, connected, and
        streaming (once the lights are green, a pose in the last BOT_STALL_MS)."""
        racing = self.phase == "racing" and now >= self.race["go_at"] if self.race else False
        return [
            p
            for p in self.humans()
            if p.in_race and p.online and p.status in ("racing", "finished") and (not racing or now - p.last_pose < BOT_STALL_MS)
        ]

    def _own_bots(self, now: float) -> None:
        """Every bot in the race gets a driver (the browser that runs its AI and
        streams it): its own if that one can still, else whoever drives fewest.
        Each driver whose list changed is told (`bots`, to it alone)."""
        if not self.race:
            return
        drivers = self._drivers(now)
        load = {p.pid: 0 for p in drivers}
        before = {b.pid: b.owner for b in self.bots()}
        racing_bots = [b for b in self.bots() if b.in_race and b.status in ("racing", "finished")]
        for b in racing_bots:
            if b.owner in load:
                load[b.owner] += 1
        random.shuffle(racing_bots)
        for b in racing_bots:
            if b.owner in load:
                continue
            if not load:
                b.owner = ""
                continue
            fewest = min(load.values())
            b.owner = random.choice([pid for pid, n in load.items() if n == fewest])
            load[b.owner] += 1
        for b in self.bots():
            if b not in racing_bots:
                b.owner = ""
        changed = {pid for b in self.bots() for pid in (before.get(b.pid, ""), b.owner) if before.get(b.pid, "") != b.owner}
        for pid in changed:
            p = self.players.get(pid)
            if p is not None and not p.bot:
                self._tell_bots(p)

    def _tell_bots(self, p: Player) -> None:
        """Which bots this person's browser drives now (maybe none)."""
        own = [{"pid": b.pid, "skill": b.skill, "persona": b.persona} for b in self.bots() if b.owner == p.pid]
        p.send(dumps({"t": "bots", "race": self.race_id, "own": own}))

    def _after_race(self, now: float) -> None:
        """Results are in (Play Online): the room stays together for the next race
        (the operator's rule), on a fresh clock, while whoever searches takes an
        empty seat, or a bot's."""
        self.not_before = now + PUBLIC_PAUSE_MS
        self.start_at = 0.0
        for p in self.humans():
            p.start_by = now + PUBLIC_WAIT_MS
        self.deadline = now + PUBLIC_WAIT_MS
        for b in self.bots():
            b.owner = ""
            self.bot_says(b, "after", now + random.uniform(1500.0, 9000.0))

    def _loaded(self, player: Player, race_id: Any, now: float) -> None:
        if self.phase != "loading" or race_id != self.race_id or not player.in_race:
            return
        player.loaded = True
        if self.public:
            # (someone on the grid: the lights wait PUBLIC_GRID_MS at most for the rest)
            self.race["load_deadline"] = min(self.race["load_deadline"], now + PUBLIC_GRID_MS)
        if not self._check_grid(now):
            self.broadcast_room()  # (until when the grid waits, and for whom: shown there)

    def _check_grid(self, now: float) -> bool:
        """On the grid: once every racer still here and connected has built the
        city, the lights (someone leaving or dropping out counts too). Whether they went."""
        if self.phase != "loading" or not self.race:
            return False
        racers = [self.players[pid] for pid in self.race["racers"] if pid in self.players]
        if not all(p.loaded or not p.online or not p.in_race for p in racers):
            return False
        self._go(now)
        return True

    def _go_msg(self) -> str:
        return dumps({"t": "go", "race": self.race_id, "at": round(self.race["go_at"], 1)})

    def _go(self, now: float) -> None:
        self.phase = "racing"
        self.race["go_at"] = now + COUNTDOWN_MS
        for p in self.players.values():
            if p.in_race:
                p.send(self._go_msg())
        for b in self.bots():
            if b.in_race:
                self.bot_says(b, "start", self.race["go_at"] + random.uniform(-2500.0, 4000.0))
        self.broadcast_room()

    def _relay_state(self, player: Player, d: Any, b: Any = None, now: float = 0.0) -> None:
        """A racer's pose, `d`, and with `b` ([[pid, pose], …]) those of the bots
        its browser drives: to every other racer. A lean one (WIRE_CAPS) gets
        them packed into one message (`S`), held a moment for anyone else's,
        and fewer of them the further off an auto is; anyone else, each in its
        own `s`, every one of them, as before."""
        if not player.in_race or self.phase not in ("loading", "racing"):
            return
        entries: list[tuple[Player, list]] = []
        if _valid_pose(d):
            entries.append((player, d))
        if isinstance(b, list):
            for item in b[: self.seats]:
                if not isinstance(item, list) or len(item) != 2 or not isinstance(item[0], str):
                    continue
                bot = self.players.get(item[0])
                if bot is not None and bot.bot and bot.owner == player.pid and bot.in_race and _valid_pose(item[1]):
                    entries.append((bot, item[1]))
        if not entries:
            return
        for who, pose in entries:
            who.seq += 1
            who.last_pose = now
            if len(pose) > 3:
                who.pos = (float(pose[1]), float(pose[3]))
            if len(pose) > 12:
                who.progress = float(pose[12])
                if abs(who.progress - who.moved_from) >= PUBLIC_MOVE_M:
                    who.moved_from = who.progress
                    who.moved_at = now
        player.last_pose = now  # (a driver streaming its bots is there, even while its own pose waits)
        texts = [(who, dumps([who.pid, pose]), dumps({"t": "s", "p": who.pid, "d": pose})) for who, pose in entries]
        sources = sum(1 for p in self.players.values() if p.in_race and not p.bot)
        for r in self.players.values():
            if r is player or r.bot or not r.in_race or not r.online:
                continue
            if not r.lean:
                for _, _, old in texts:
                    r.send(old)
                continue
            for who, text, _ in texts:
                if self._due(who, r):
                    r.out.append(text)
            if not r.out or r.flushing:
                continue
            if sources <= 2 or schedule is None:
                r.flush()  # (one auto streaming to them, or no timer: nothing to wait for)
            else:
                r.flushing = True
                schedule(POSE_HOLD_S, r.flush)

    @staticmethod
    def _due(who: Player, to: Player) -> bool:
        """Lean: does this pose of `who` go to `to`? All of them up close, fewer further off."""
        every = 1
        if who.pos is not None and to.pos is not None:
            gap = math.hypot(who.pos[0] - to.pos[0], who.pos[1] - to.pos[1])
            every = 1 if gap < NEAR_M else EVERY_MID if gap < FAR_M else EVERY_FAR
        if who.status == "finished":
            every = max(every, EVERY_DONE)
        return who.seq % every == 0 or who.seq <= 1

    # ------------------------------------------------------- chat and voice
    def _chat(self, player: Player, msg: dict, now: float) -> None:
        """A message to everyone in the room, the sender too (that echo is
        its receipt: `c`, the sender's own number for the message, comes
        back with it). Numbered `n` across the room, in the order sent."""
        c = msg.get("c")
        cid = c if type(c) is int and 0 <= c < 1_000_000_000 else None
        kind = msg.get("k")
        out: dict = {"t": "chat", "n": 0, "p": player.pid, "name": player.name, "lv": player.livery, "co": player.color, "k": kind}
        said = None
        if kind == "t" and player.chat_off:
            # (reported by two other devices: quick chat and emoji only, moderation.py)
            player.send(dumps({"t": "chatno", "c": cid, "why": "off"}))
            return
        if kind == "t":
            said = chatfilter.tidy(msg.get("x"))
            text = chatfilter.mask(said) if said else ""
            if not text:
                player.send(dumps({"t": "chatno", "c": cid, "why": "empty"}))
                return
            out["x"] = text
        elif kind in ("q", "e"):  # a quick phrase or an emoji, by number
            i = msg.get("i")
            if type(i) is not int or not 0 <= i < CHAT_IDS:
                return
            out["i"] = i
        else:
            return
        if not player.chat_limit.take(now):
            player.send(dumps({"t": "chatno", "c": cid, "why": "slow"}))
            return
        self.chat_seq += 1
        out["n"] = self.chat_seq
        if cid is not None:
            out["c"] = cid
        self.chat.append(out)
        self.chat_at.append(now)
        self.chat_said.append(said)
        self.chat_bot.append(player.bot)
        self.broadcast(out)

    # ------------------------------------------------- blocking and reporting
    def _reportable(self, pid: Any, now: float | None = None) -> Player | None:
        """Someone in the room, or who left it lately (REPORT_GONE_MS)."""
        if not isinstance(pid, str):
            return None
        here = self.players.get(pid)
        if here is not None:
            return here
        gone = self.left_recent.get(pid)
        return gone[0] if gone is not None else None

    def _blocked_here(self, player: Player) -> tuple[str, ...]:
        """The players in the room this player has blocked (their keys match)."""
        if not player.block_keys:
            return ()
        return tuple(q.pid for q in self.players.values() if q is not player and moderation.block_key(player.dev, q.dev) in player.block_keys)

    def _tell_blocked(self, player: Player, extra: dict | None = None) -> None:
        pids = self._blocked_here(player)
        player.told_blocked = pids
        player.send(dumps({"t": "blocked", "pids": list(pids), **(extra or {})}))

    def _update_blocks(self) -> None:
        """Someone came or went: everyone with blocks hears which of the players here
        they have blocked, when that changes."""
        for p in self.players.values():
            if p.bot or (not p.block_keys and not p.told_blocked):
                continue
            if self._blocked_here(p) != p.told_blocked:
                self._tell_blocked(p)

    def _block(self, player: Player, pid: Any, on: bool) -> None:
        """Block (or unblock) someone for this player: the answer carries the key
        their browser keeps, which brings the block back in any room they meet."""
        target = self._reportable(pid)
        if target is None or target is player or player.bot:
            return
        key = moderation.block_key(player.dev, target.dev)
        player.block_keys.pop(key, None)
        if on:
            player.block_keys[key] = None  # (the newest last)
            while len(player.block_keys) > moderation.MAX_BLOCKS:
                player.block_keys.pop(next(iter(player.block_keys)))
        self._tell_blocked(player, {"p": target.pid, "k": key, "on": on})

    def _set_blocks(self, player: Player, keys: Any) -> None:
        """A browser's block keys (after every welcome): who here they match, always answered."""
        if player.bot:
            return
        player.block_keys = moderation.clean_keys(keys)
        self._tell_blocked(player)

    def _report(self, player: Player, pid: Any, reason: Any, now: float) -> None:
        """A report on someone in the room (or just gone from it): what they said
        lately goes to the operator (report_sink), once per reporting device. Two
        different devices reporting them: their typed chat goes off, and a name
        both reported becomes one of the game's own."""
        target = self._reportable(pid)
        if target is None or target is player or player.bot or target.dev == player.dev:
            return
        if not player.report_limit.take(now):
            player.send(dumps({"t": "reported", "p": target.pid, "ok": False, "why": "slow"}))
            return
        reason = moderation.clean_reason(reason)
        by = self.reports.setdefault(target.dev, {})
        first = player.dev not in by
        by[player.dev] = reason
        action: list[str] = []
        record = self._report_record(player, target, reason, len(by), action, now) if first else None  # (as they were when reported)
        if not target.bot and target.pid in self.players and len(by) >= moderation.REPORTS_TO_ACT:
            if not target.chat_off:
                target.chat_off = True
                target.send(dumps({"t": "chatoff"}))
                action.append("chat off")
            if sum(1 for r in by.values() if r == "name") >= moderation.REPORTS_TO_ACT and target.name not in bots.NAMES:
                old = target.name
                target.name = bots.pick_name({p.name.lower() for p in self.players.values()})
                action.append(f"renamed from {old}")
                self.broadcast_room()
        if record is not None and report_sink is not None:
            record["action"] = ", ".join(action)
            report_sink(record)
        player.send(dumps({"t": "reported", "p": target.pid, "ok": True}))

    def _report_record(self, player: Player, target: Player, reason: str, count: int, action: list[str], now: float) -> dict:
        """What the operator gets: who, why, and the reported player's latest
        messages in the room, as typed (`said`: before the filter hid words)."""
        lines = []
        for m, at, said in zip(self.chat, self.chat_at, self.chat_said):
            if m.get("p") != target.pid:
                continue
            line: dict = {"k": m.get("k"), "ago": round(max(0.0, now - at) / 1000)}
            if m.get("k") == "t":
                line["x"] = m.get("x", "")
                if said and said != line["x"]:
                    line["said"] = said
            else:
                line["i"] = m.get("i")
            lines.append(line)
        return {
            "at": round(time.time() * 1000),
            "room": self.serial,
            "public": self.public,
            "phase": self.phase,
            "track": (self.race or {}).get("track") or self.settings.get("track"),
            "reason": reason,
            "reporter": {"name": player.name, "dev": player.dev[:10]},
            "reported": {"name": target.name, "dev": target.dev[:10], "bot": target.bot, "left": target.pid not in self.players},
            "lines": lines[-moderation.REPORT_LINES :],
            "reports": count,
            "action": ", ".join(action),
        }

    def _voice(self, player: Player, msg: dict, now: float) -> None:
        """Into or out of the room's voice chat, with the mic on or muted."""
        on = msg.get("on") is True and not self.public  # (no voice between strangers)
        mic = on and msg.get("mic") is True
        if (on, mic) == (player.voice, player.mic):
            return
        # (joining and unmuting are limited; leaving and muting always go through)
        if ((on and not player.voice) or (mic and not player.mic)) and not player.voice_limit.take(now):
            return  # the client sees its state in the room and asks again
        if on and not player.voice and sum(p.voice for p in self.players.values()) >= VOICE_SEATS:
            player.send(dumps({"t": "err", "code": "voice_full", "msg": f"Voice chat is full: {VOICE_SEATS} at a time"}))
            self.broadcast_room()  # (its button back to "off")
            return
        player.voice = on
        player.mic = mic
        self.broadcast_room()

    def _relay_rtc(self, player: Player, to: Any, d: Any) -> None:
        """A voice setup message (offer, answer, network candidates) for one
        player, who has to be in voice too: nobody else ever sees it (it
        holds the sender's network addresses)."""
        target = self.players.get(to) if isinstance(to, str) else None
        if target is None or target is player or not player.voice or not target.voice:
            return
        if not isinstance(d, dict):
            return
        target.send(dumps({"t": "rtc", "p": player.pid, "d": d}))

    def _driver_of(self, p: Player) -> Player | None:
        """Who gets what is meant for `p`: p itself, or for a bot the browser driving it."""
        if not p.bot:
            return p
        return self.players.get(p.owner) if p.owner else None

    def _relay_crash(self, player: Player, victim_pid: Any, d: Any, now: float, sender: Player | None = None) -> None:
        """
        A racer rammed another's auto and flipped it, or wrecked their own on
        something solid: every browser plays the same flip. (`player` may be a
        bot, its driver the `sender`: a bot's own wreck, sent as the bot.)
        """
        sender = sender or player
        if not player.in_race or self.phase != "racing" or player.status != "racing":
            return
        victim = self.players.get(victim_pid) if isinstance(victim_pid, str) else None
        if victim is None or not victim.in_race:
            return
        if not isinstance(d, list) or len(d) != CRASH_FIELDS:
            return
        if not all(type(x) in (int, float) for x in d) or any(abs(x) > STATE_LIMIT for x in d[1:]):
            return
        if now - player.last_crash < CRASH_EVERY_MS:
            return
        player.last_crash = now
        self.broadcast({"t": "crash", "p": victim.pid, "by": player.pid, "d": d}, exclude=sender, racers_only=True)

    def _relay_gun(self, player: Player, d: Any, to: Any, now: float, sender: Player | None = None) -> None:
        """
        A racer's gunfire, for the others to see (shots, rockets, blasts, their
        own health) or, with `to`, a hit on that racer's auto, which only they
        are sent (their browser takes it off their health); a hit on a bot goes
        to the browser driving it. (`player` may be a bot, `sender` its driver.)
        """
        sender = sender or player
        if not player.in_race or self.phase != "racing" or player.status != "racing":
            return
        if not isinstance(d, list) or not 3 <= len(d) <= GUN_FIELDS:
            return
        if not all(type(x) in (int, float) for x in d) or any(abs(x) > STATE_LIMIT for x in d[1:]):
            return
        if not player.gun_limit.take(now):
            return
        if to is not None:
            victim = self.players.get(to) if isinstance(to, str) else None
            if victim is None or victim is player or not victim.in_race:
                return
            target = self._driver_of(victim)
            if target is not None and target is not sender:
                target.send(dumps({"t": "gun", "p": player.pid, "to": victim.pid, "d": d}))
            return
        self.broadcast({"t": "gun", "p": player.pid, "d": d}, exclude=sender, racers_only=True)

    def _relay_cops(self, player: Player, d: Any, to: Any, now: float, sender: Player | None = None) -> None:
        """
        The police after this racer (their browser runs the chase, as it drives
        their auto), for the others to see: to the racers listed in `to` (the
        ones near enough to), or to every racer. One with no units in it (the
        chase is over, or they were caught: `state` says which) goes to every
        racer, so nobody is left looking at police that have gone.
        """
        if not player.in_race or self.phase != "racing":
            return
        if not isinstance(d, list) or len(d) < COPS_HEAD or len(d) > COPS_HEAD + COPS_MAX * COPS_UNIT:
            return
        if (len(d) - COPS_HEAD) % COPS_UNIT:
            return
        if not all(type(x) in (int, float) for x in d) or any(abs(x) > STATE_LIMIT for x in d[1:]):
            return
        units = len(d) > COPS_HEAD
        if units:
            if now - player.last_cops < COPS_EVERY_MS:
                return
            player.last_cops = now
        else:
            if now - player.last_cops_note < COPS_NOTE_MS:
                return
            player.last_cops_note = now
        targets = None
        if units and isinstance(to, list):
            targets = {pid for pid in to[:MAX_PLAYERS] if isinstance(pid, str)}
        text = dumps({"t": "cops", "p": player.pid, "d": d})
        for p in self.players.values():
            # (a bot's police: from the browser driving it, which has them already)
            if p is player or p is sender or not p.in_race or (targets is not None and p.pid not in targets):
                continue
            p.send(text)

    def _finish(self, player: Player, msg: dict, now: float) -> None:
        race = self.race
        if self.phase != "racing" or not race or msg.get("race") != race["id"] or player.status != "racing":
            return
        go_at = race["go_at"]
        if now < go_at:
            return
        elapsed = (now - go_at) / 1000.0
        reported = msg.get("time")
        # trust the client's own timing (it excludes network lag) only when it
        # agrees with the server's clock; otherwise the server's clock wins
        t = float(reported) if type(reported) in (int, float) and abs(reported - elapsed) <= FINISH_SLACK_S else elapsed
        if t < race["laps"] * MIN_LAP_S:
            return  # faster than physically possible
        best = msg.get("best")
        player.finish_time = round(t, 3)
        player.best_lap = round(float(best), 3) if type(best) in (int, float) and 0 < best < t + 1e-6 else None
        player.status = "finished"
        if not race["first_finish"]:
            race["first_finish"] = now
        place = 1 + sum(
            1
            for p in self._racers()
            if p is not player and p.status == "finished" and p.finish_time is not None and p.finish_time < t
        )
        fin = {"t": "fin", "p": player.pid, "time": player.finish_time, "best": player.best_lap, "place": place}
        if not self.public:
            # (when the race is called for whoever is still racing, on the server clock:
            # Play Online has no such moment, everyone races their laps to the end)
            fin["ends"] = round(race["first_finish"] + FINISH_GRACE_MS, 1)
        self.broadcast(fin, racers_only=True)
        if player.bot:
            self.bot_says(player, "won" if place == 1 else "done", now + random.uniform(800.0, 2600.0))
        self._check_race_over(now)
        if self.race:
            self._send_results(final=False)

    def _retire(self, player: Player, now: float) -> None:
        """Back to the room before the race is over (the auto is out of the race)."""
        if not player.in_race:
            return
        if player.status == "racing":
            player.status = "dnf"
        player.in_race = False
        self.broadcast({"t": "left", "p": player.pid, "reason": "retired"}, racers_only=True)
        if self.public and self.race:
            self._own_bots(now)  # (its bots race on, driven by someone still in it)
        self.broadcast_room()
        if self.race:
            self._check_race_over(now)

    def _racers(self) -> list[Player]:
        """Everyone who started this race, including those who have since left."""
        race = self.race
        out = []
        for pid in race["racers"]:
            p = self.players.get(pid) or race["gone"].get(pid)
            if p is not None:
                out.append(p)
        return out

    def _results(self, final: bool) -> dict:
        racers = self._racers()
        rank = {"finished": 0, "racing": 1, "dnf": 2, "left": 3}
        racers.sort(
            key=lambda p: (
                rank.get(p.status, 3),
                p.finish_time if p.finish_time is not None else 0.0,
                -p.progress,
            )
        )
        rows = []
        for i, p in enumerate(racers):
            status = p.status
            if final and status == "racing":
                status = "dnf"
            rows.append(
                {
                    "pid": p.pid,
                    "name": p.name,
                    "livery": p.livery,
                    "place": i + 1,
                    "status": status,
                    "time": p.finish_time,
                    "best": p.best_lap,
                }
            )
        return {"t": "results", "race": self.race["id"], "track": self.race["track"], "final": final, "rows": rows}

    def _send_results(self, final: bool) -> None:
        msg = self._results(final)
        if final:
            self.last_results = msg
            self.broadcast(msg)  # also to anyone who went back to the room early
        else:
            self.broadcast(msg, racers_only=True)

    def _check_race_over(self, now: float) -> None:
        race = self.race
        if not race or self.phase == "lobby":
            return
        racers = self._racers()
        # offline for a while mid-race: counts as out (the seat is still kept);
        # a bot is still racing only while somebody's browser drives it
        still = [
            p
            for p in racers
            if p.status == "racing"
            and p.pid in self.players
            and (p.online or now - p.offline_since < RACE_OFFLINE_MS)
            and (not p.bot or p.owner in self.players)
        ]
        timed_out = False
        if self.phase == "racing":
            graced = bool(race["first_finish"]) and now - race["first_finish"] > FINISH_GRACE_MS
            if self.public:
                # Play Online: people race their laps to the end; the grace ends the
                # bots' race, and anyone who has stopped racing doesn't hold it up
                since = race["go_at"]
                still = [p for p in still if (not graced if p.bot else now - max(p.moved_at, since) < PUBLIC_IDLE_MS)]
            elif graced:
                timed_out = True
            if now - race["go_at"] > race["laps"] * RACE_CAP_MS_PER_LAP:
                timed_out = True
        if still and not timed_out:
            return
        for p in racers:
            if p.status == "racing":
                p.status = "dnf"
        self._send_results(final=True)
        self.phase = "lobby"
        self.race = None
        for p in self.players.values():
            p.in_race = False
            p.loaded = False
        if self.public:
            self._after_race(now)
        self.broadcast_room()

    # ----------------------------------------------------------------- time
    def tick(self, now: float) -> bool:
        """Timeouts. Returns False once the room is empty and can be dropped."""
        for pid, (_, at) in list(self.left_recent.items()):
            if now - at > moderation.REPORT_GONE_MS:
                del self.left_recent[pid]
        grace = PUBLIC_OFFLINE_MS if self.public else OFFLINE_GRACE_MS
        for p in list(self.players.values()):
            if not p.online and now - p.offline_since > grace:
                self.remove(p, now, reason="timeout")
        host = self.players.get(self.host)
        if host is not None and not host.online and now - host.offline_since > HOST_AWAY_MS:
            here = [p for p in self.players.values() if p.online]
            if here:
                self.host = min(here, key=lambda p: p.joined).pid
                self.broadcast_room()
        if self.phase == "loading" and self.race and now > self.race["load_deadline"]:
            self._go(now)
        elif self.phase == "racing":
            if self.public:
                # a bot's driver gone quiet (a phone put away, a tab in the
                # background): someone else's browser takes the bot on
                drivers = {p.pid for p in self._drivers(now)}
                if any(b.owner not in drivers for b in self.bots() if b.in_race and b.status in ("racing", "finished")):
                    self._own_bots(now)
            if self.race:
                self._check_race_over(now)
        if self.public:
            self._public_tick(now)
            self._bot_chat_tick(now)
        if self.update_by is not None:
            self._drain_tick(now)
        return bool(self.humans())

    # --------------------------------------------------------------- update
    def drain(self, now: float, by: float) -> None:
        """This server is being replaced by a new version, and has to be gone by
        `by`: everyone in the room is told now. Between races the room closes
        after a moment to read it; a race on runs to its finish first."""
        self.update_by = by
        if self.phase == "lobby":
            self._closing(now)
        else:
            self.close_at = None
            self.broadcast({"t": "update", "race": True, "in": self._secs(by - now)})

    @staticmethod
    def _secs(ms: float) -> int:
        return max(1, math.ceil(ms / 1000))

    def _closing(self, now: float, at: float | None = None) -> None:
        self.close_at = min(self.update_by, at if at is not None else now + UPDATE_NOTICE_MS)
        self.broadcast({"t": "update", "in": self._secs(self.close_at - now)})

    def _drain_tick(self, now: float) -> None:
        if self.close_at is None:
            if self.phase == "lobby":
                self._closing(now)  # (the race is over: its results, then the countdown)
            elif now >= self.update_by - UPDATE_LAST_MS:
                self._closing(now, self.update_by)  # (no time to finish it: a last warning)
        if self.close_at is not None and now >= self.close_at:
            self.close_for_update()

    def close_for_update(self) -> None:
        """Closed for the new version: a last word, then each socket shut with
        UPDATE_CLOSE (the game reloads on it, rather than trying to get back in)."""
        last = dumps({"t": "update", "now": True})
        for p in list(self.players.values()):
            p.send(last)
            if p.conn is not None:
                p.conn.close(UPDATE_CLOSE)
        self.players.clear()
        self.race = None
        self.phase = "lobby"


def seat_of(room: Room | None, player: Player | None) -> tuple[Room | None, Player | None]:
    """Where a connection's player sits now: moved with their room's people into
    another (Lobby._merge_public), the seat there."""
    while player is not None and player.moved is not None:
        room, player = player.moved
    return room, player


class Lobby:
    """All rooms, by PIN, plus a little protection against PIN guessing."""

    FAIL_WINDOW_MS = 60_000
    MAX_FAILS = 12  # wrong PINs per address per minute
    # one script must not be able to fill the server with rooms; generous,
    # since a school or a mobile network can put many players on one address
    MAX_CREATES = 10  # new rooms per address per minute
    MAX_ROOMS_PER_IP = 20  # rooms opened from one address that are still open

    def __init__(self) -> None:
        self.rooms: dict[str, Room] = {}
        self.fails: dict[str, deque] = {}
        self.creates: dict[str, deque] = {}
        self.finds: dict[str, deque] = {}
        self.update_by: float | None = None  # being replaced by a new version: gone by then (drain)
        self.serials = 0
        # Play Online: past this many people in public races at once, a search
        # gets a room of its own (with bots), which the server carries nothing
        # for. The operator's lid on the bandwidth bill (env PUBLIC_MAX, 0: none)
        self.public_max = 0

    def find(self, msg: dict, conn: Conn, ip: str, now: float) -> tuple[Room, Player]:
        """Play Online: a seat in the public room with most people waiting (on this
        build), taking a bot's seat if it has any, on that room's clock; or a new
        room, its clock PUBLIC_WAIT_MS. Room._public_tick starts the race. (`wait`,
        which the builds with a choice of waits send, counts for nothing now.)"""
        self._check_open()
        self._check_version(msg)
        q = self.finds.setdefault(ip, deque())
        while q and now - q[0] > self.FAIL_WINDOW_MS:
            q.popleft()
        if len(q) >= MAX_FINDS:
            raise GameError("slow_down", "Too many searches from your network — wait a minute and try again")
        q.append(now)
        caps = clean_caps(msg.get("caps"))
        room = self._open_public(caps) or self._new_public(caps, ip, now)
        name = public_name(clean_name(msg.get("name")))
        player = room.add(name, clean_livery(msg.get("livery"), msg.get("pass")), conn, now, caps, clean_tracks(msg.get("tracks")), dev=moderation.device_hash(msg.get("dev")))
        room.join_public(player, now)
        if room.bots():
            room.bot_says(random.choice(room.bots()), "hello", now + random.uniform(1500.0, 5000.0))
        room.welcome(player)
        room._public_tick(now)  # (eight people now: the race; its own update to the room)
        room.broadcast_room()
        room._update_blocks()  # (someone here may be blocked by someone else here)
        return room, player

    def _open_public(self, caps: frozenset[str]) -> Room | None:
        """A public room taking searchers: on this build, waiting for its race, with
        an empty seat or a bot's to take; the one with most people in it."""
        if self.public_max and self.public_humans() >= self.public_max:
            return None  # (over the lid: a room of its own, which costs nothing to carry)

        def here(r: Room) -> int:
            return sum(1 for h in r.humans() if h.online)

        # (a room whose people have all dropped out, seats held for them, is nobody to race)
        open_rooms = [
            r
            for r in self.rooms.values()
            if r.public and r.key == caps and r.phase == "lobby" and r.update_by is None and here(r) and (len(r.players) < r.seats or r._spare_bot() is not None)
        ]
        if not open_rooms:
            return None
        return max(open_rooms, key=lambda r: (here(r), -r.deadline))

    def _new_public(self, caps: frozenset[str], ip: str, now: float) -> Room:
        """A public room of its own for a searcher on this build (its clock starts with them)."""
        if len(self.rooms) >= MAX_ROOMS:
            raise GameError("busy", "The server is full right now — try again in a minute")
        self.serials += 1
        room = Room(f"Q{self.serials}", now)
        room.serial = self.serials
        room.owner_ip = ip
        room.public = True
        room.size = PUBLIC_SEATS
        room.key = caps
        room.opened = now
        room.settings = dict(DEFAULT_SETTINGS)
        self.rooms[room.pin] = room
        return room

    @staticmethod
    def _move(src: Room, h: Player, into: Room, now: float, start_by: float | None = None, reason: str = "left") -> Player:
        """A person from one public room to another: a fresh seat there, its `welcome`
        taking the browser across (Player.moved: main.py follows it), gone from `src`
        (as anyone leaving, with `reason`: what `src` hears)."""
        seat = into.add(h.name, h.livery, h.conn, now, h.caps, h.tracks, dev=h.dev)
        # (their blocks go with them, and chat switched off after reports stays off)
        seat.block_keys = dict(h.block_keys)
        seat.chat_off = h.chat_off
        h.moved = (into, seat)
        src.remove(h, now, reason=reason)
        h.conn = None
        into.join_public(seat, now, start_by=start_by)
        into.welcome(seat)
        into._update_blocks()
        return seat

    def next_race(self, room: Room, player: Player, ip: str, now: float) -> tuple[Room, Player]:
        """Play Online, over the line while others race on (or out of the race): a
        seat in the next race now, not once they are all over the line (the
        operator's rule, 24 Nov). The room taking searchers, as a search would find
        it, or a new one on a fresh clock; the race goes on for those still in it,
        this player's time kept in its results (Room.remove). A room between races
        is the next race already: nobody moves, its welcome again is the answer the
        browser waits for."""
        if not room.public:
            raise GameError("public", "Only Play Online races move on by themselves")
        if room.phase == "lobby":
            room.welcome(player)
            return room, player
        self._check_open()
        into = self._open_public(player.caps) or self._new_public(player.caps, ip, now)
        seat = self._move(room, player, into, now, reason="next")
        if into.bots():
            into.bot_says(random.choice(into.bots()), "hello", now + random.uniform(1500.0, 5000.0))
        into._public_tick(now)  # (eight people now: the race; its own update to the room)
        into.broadcast_room()
        return into, seat

    def _merge_public(self, now: float) -> None:
        """Two public rooms waiting for their race at once (someone searched while
        the other raced, and that race is over now; or seats were full): the people
        in one move to the other, on the sooner of the two clocks (the operator's
        rule: nobody waits longer than their own clock, no room races alone while
        another waits). Into the room with most people; with as many, the one that
        has just raced (its people may still be reading the results). A move is a
        fresh seat there: its `welcome` takes the browser across (Player.moved)."""

        def here(r: Room) -> list[Player]:
            return [h for h in r.humans() if h.online]

        waiting: dict[frozenset[str], list[Room]] = {}
        for r in self.rooms.values():
            if r.public and r.phase == "lobby" and r.update_by is None and not r.start_at and here(r):
                waiting.setdefault(r.key, []).append(r)
        for rooms in waiting.values():
            if len(rooms) < 2:
                continue
            rooms.sort(key=lambda r: (-len(here(r)), -r.race_id, r.opened))
            into = rooms[0]
            for room in rooms[1:]:
                movers = here(room)
                if len(into.humans()) + len(movers) > into.seats:
                    continue
                if self.public_max:
                    # (over the operator's lid, the rooms of one person stay that way:
                    # public_humans counts only rooms of two or more)
                    a, b = len(into.humans()), len(room.humans())
                    grows = a + b - (a if a > 1 else 0) - (b if b > 1 else 0)
                    if self.public_humans() + grows > self.public_max:
                        continue
                into.not_before = max(into.not_before, room.not_before)
                for h in movers:
                    self._move(room, h, into, now, start_by=h.start_by)
                if into.bots():
                    into.bot_says(random.choice(into.bots()), "hello", now + random.uniform(1500.0, 5000.0))
                into.broadcast_room()

    def public_humans(self) -> int:
        """People in public rooms with somebody else to race (a room of one person and bots carries nothing)."""
        return sum(len(h) for r in self.rooms.values() if r.public for h in [r.humans()] if len(h) > 1)

    def _new_pin(self) -> str:
        lo, hi = 10 ** (PIN_DIGITS - 1), 10**PIN_DIGITS - 1
        for _ in range(200):
            pin = str(random.randint(lo, hi))
            if pin not in self.rooms:
                return pin
        raise GameError("busy", "The server is full right now — try again in a minute")

    def _throttle(self, ip: str, now: float) -> None:
        q = self.fails.get(ip)
        if q is None:
            return
        while q and now - q[0] > self.FAIL_WINDOW_MS:
            q.popleft()
        if len(q) >= self.MAX_FAILS:
            raise GameError("slow_down", "Too many wrong PINs — wait a minute and try again")

    def _failed(self, ip: str, now: float) -> None:
        self.fails.setdefault(ip, deque()).append(now)

    @staticmethod
    def _check_version(msg: dict) -> None:
        if type(msg.get("v")) is not int or msg["v"] != PROTOCOL:
            raise GameError("version", "The game has been updated — refresh the page to play online")

    def _limit_creates(self, ip: str, now: float) -> None:
        q = self.creates.setdefault(ip, deque())
        while q and now - q[0] > self.FAIL_WINDOW_MS:
            q.popleft()
        open_here = sum(1 for r in self.rooms.values() if r.owner_ip == ip)
        if len(q) >= self.MAX_CREATES or open_here >= self.MAX_ROOMS_PER_IP:
            raise GameError("slow_down", "Too many new rooms from your network — wait a minute and try again")

    def drain(self, now: float, by: float) -> None:
        """A new version of the server is starting (main.py _drain): every room hears
        so, and closes once its race is over (or by `by`); nobody new comes in."""
        self.update_by = by
        for room in self.rooms.values():
            room.drain(now, by)

    def close_all_for_update(self) -> None:
        for room in self.rooms.values():
            room.close_for_update()
        self.rooms.clear()

    def _check_open(self) -> None:
        if self.update_by is not None:
            raise GameError("updating", "The race server is updating — reload the game in a moment")

    def create(self, msg: dict, conn: Conn, ip: str, now: float) -> tuple[Room, Player]:
        self._check_open()
        self._check_version(msg)
        self._limit_creates(ip, now)
        if len(self.rooms) >= MAX_ROOMS:
            raise GameError("busy", "The server is full right now — try again in a minute")
        room = Room(self._new_pin(), now)
        room.owner_ip = ip
        self.serials += 1
        room.serial = self.serials
        self.creates[ip].append(now)
        self.rooms[room.pin] = room
        player = room.add(clean_name(msg.get("name")), clean_livery(msg.get("livery"), msg.get("pass")), conn, now, clean_caps(msg.get("caps")), clean_tracks(msg.get("tracks")), dev=moderation.device_hash(msg.get("dev")))
        room.welcome(player)
        return room, player

    def join(self, msg: dict, conn: Conn, ip: str, now: float) -> tuple[Room, Player]:
        self._check_open()
        self._check_version(msg)
        self._throttle(ip, now)
        pin = msg.get("pin")
        room = self.rooms.get(pin) if isinstance(pin, str) else None
        if room is None or room.public:  # (a public room is only ever found by searching)
            self._failed(ip, now)
            raise GameError("not_found", f"No room with PIN {pin}" if isinstance(pin, str) else "No such room")
        player = room.add(clean_name(msg.get("name")), clean_livery(msg.get("livery"), msg.get("pass")), conn, now, clean_caps(msg.get("caps")), clean_tracks(msg.get("tracks")), dev=moderation.device_hash(msg.get("dev")))
        room.welcome(player)
        room.broadcast_room()
        room._update_blocks()
        return room, player

    def resume(self, msg: dict, conn: Conn, ip: str, now: float) -> tuple[Room, Player]:
        self._check_version(msg)
        self._throttle(ip, now)
        room = self.rooms.get(msg.get("pin")) if isinstance(msg.get("pin"), str) else None
        player = room.players.get(msg.get("pid")) if room and isinstance(msg.get("pid"), str) else None
        token = msg.get("token")
        if player is None or not isinstance(token, str) or not token.isascii() or not secrets.compare_digest(token, player.token):
            self._failed(ip, now)
            raise GameError("gone", "Your seat in that room has gone")
        if "caps" in msg:  # a refreshed page can resume with a newer build
            player.caps = clean_caps(msg.get("caps"))
            player.lean = "lean" in player.caps
        if "tracks" in msg:  # (and has maybe bought a track since)
            player.tracks = clean_tracks(msg.get("tracks"))
        # a page reloaded into its seat is out of voice until it joins again;
        # one back from a dropped connection says whether it still is
        player.voice = msg.get("voice") is True
        player.mic = player.voice and msg.get("mic") is True
        prepared = msg.get("race")
        room.resume(player, conn, now, prepared if type(prepared) is int else None)
        return room, player

    def tick(self, now: float) -> None:
        self._merge_public(now)
        for pin, room in list(self.rooms.items()):
            if not room.tick(now):
                del self.rooms[pin]
        for book in (self.fails, self.creates, self.finds):
            for ip, q in list(book.items()):
                while q and now - q[0] > self.FAIL_WINDOW_MS:
                    q.popleft()
                if not q:
                    del book[ip]

    def recent_chat(self, now: float) -> list[dict]:
        """What is being said right now, for the operator (main.py, /admin): the
        messages each open room already keeps in memory (CHAT_KEEP, for late
        joiners), nothing more; a typed one also as it was typed (`said`) when
        the filter hid words in it. A room is shown by its number, never its PIN
        (the view can't be used to walk into a private room), and nobody's
        address is in it. Rooms with the latest messages first."""
        out = []
        for room in self.rooms.values():
            if not room.chat:
                continue
            msgs = []
            for m, at, said, bot in zip(room.chat, room.chat_at, room.chat_said, room.chat_bot):
                item = {"ago": round((now - at) / 1000.0), "name": m.get("name", ""), "k": m.get("k")}
                if bot:
                    item["bot"] = True
                if m.get("k") == "t":
                    item["x"] = m.get("x", "")
                    if said and said != item["x"]:
                        item["said"] = said
                else:
                    item["i"] = m.get("i")
                msgs.append(item)
            out.append({
                "room": room.serial,
                "public": room.public,
                "phase": room.phase,
                "track": room.settings.get("track"),
                "players": len(room.humans()),
                "online": sum(1 for p in room.humans() if p.online),
                "chat": msgs,
            })
        out.sort(key=lambda r: r["chat"][-1]["ago"])
        return out

    def public_rooms(self, now: float) -> list[dict]:
        """Play Online right now, for the operator (/admin): every public room
        and who is in each seat, the bots marked (and whose browser drives each
        in a race). Names only: no PIN, no address. Fullest rooms first."""
        out = []
        for room in self.rooms.values():
            if not room.public:
                continue
            seats = []
            for p in room.players.values():
                seat = {"name": p.name, "bot": p.bot, "online": p.online, "status": "waiting" if room.phase == "lobby" else p.status}
                if p.bot:
                    seat["skill"] = p.skill
                    driver = room.players.get(p.owner) if p.owner else None
                    if driver is not None:
                        seat["driver"] = driver.name
                seats.append(seat)
            waiting = room.start_at or room.deadline
            out.append({
                "room": room.serial,
                "phase": room.phase,
                "size": room.size,
                "track": room.race["track"] if room.race else None,
                "people": len(room.humans()),
                "bots": len(room.bots()),
                "startsIn": round(max(0.0, waiting - now) / 1000) if room.phase == "lobby" and waiting else None,
                "seats": seats,
            })
        out.sort(key=lambda r: (-r["people"], r["room"]))
        return out

    def stats(self) -> dict:
        # (people only: the bots are in public_rooms, for the operator)
        return {
            "rooms": len(self.rooms),
            "players": sum(len(r.humans()) for r in self.rooms.values()),
            "racing": sum(1 for r in self.rooms.values() if r.phase != "lobby"),
            "voice": sum(1 for r in self.rooms.values() for p in r.players.values() if p.voice),
        }
