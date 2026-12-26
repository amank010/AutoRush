"""Play Online: one queue for everyone, up to eight people a race, on one
10 s clock per room that nobody joining puts back up; two rooms waiting at
once become one, on the sooner clock; bots, that look like people (only the
operator's /admin view says which are bots), only for someone alone; the
room stays together race after race, newcomers taking bots' seats first;
and the lean pose stream."""

import json
import os
import random
from contextlib import contextmanager

import pytest

from app import rooms as rooms_mod
from app.rooms import (
    BOT_STALL_MS,
    COUNTDOWN_MS,
    EVERY_FAR,
    PROTOCOL,
    PUBLIC_FULL_MS,
    PUBLIC_GRID_MS,
    PUBLIC_PAUSE_MS,
    PUBLIC_RACERS,
    PUBLIC_SEATS,
    PUBLIC_WAIT_MS,
    GameError,
    Lobby,
    seat_of,
)

CAPS = ["delhi", "roads2", "roads3", "cpc", "police", "mumbai", "guns", "lean"]
OLD = ["delhi", "roads2", "roads3", "cpc", "police", "mumbai", "guns"]


class FakeConn:
    def __init__(self):
        self.sent = []
        self.closed = None

    def send(self, text):
        self.sent.append(json.loads(text))

    def close(self, code=1000):
        self.closed = code

    def of(self, t):
        return [m for m in self.sent if m["t"] == t]

    def last(self, t):
        msgs = self.of(t)
        return msgs[-1] if msgs else None


@pytest.fixture(autouse=True)
def _seeded():
    random.seed(int(os.environ.get("PUBLIC_SEED", "7")))  # (PUBLIC_SEED=n: the same tests, other draws)
    rooms_mod.schedule = None
    yield
    rooms_mod.schedule = None


def find(lobby, name="Rani", wait=None, now=0.0, caps=CAPS, ip="1.1.1.1"):
    conn = FakeConn()
    msg = {"t": "find", "name": name, "livery": "pink", "v": PROTOCOL, "caps": caps}
    if wait is not None:
        msg["wait"] = wait
    room, player = lobby.find(msg, conn, ip, now)
    return room, player, conn


def run(lobby, start, end, step=250.0):
    t = start
    while t <= end:
        lobby.tick(t)
        t += step
    return t


def start(lobby, room, now=0.0, limit=60_000):
    """Tick until the race is prepared."""
    t = now
    while room.phase == "lobby" and t < now + limit:
        t += 250.0
        lobby.tick(t)
    assert room.phase == "loading"
    return t


def load_all(room, conns_players, t):
    for p, _ in conns_players:
        room.handle(p, {"t": "loaded", "race": room.race_id}, t)
    assert room.phase == "racing"
    return room.race["go_at"]


def pose(x=0.0, z=0.0, t=1, progress=0.0, lap=0):
    return [t, x, 0.0, z, 0.1, 0.0, 10.0, 10.0, 0.0, 0.0, 0.0, 1, progress, lap]


@contextmanager
def racers(n):
    """Bots top a race up to `n` racers (PUBLIC_RACERS) meanwhile."""
    keep = rooms_mod.PUBLIC_RACERS
    rooms_mod.PUBLIC_RACERS = n
    try:
        yield
    finally:
        rooms_mod.PUBLIC_RACERS = keep


def start_two(bots=2, caps=CAPS):
    """Two people and exactly `bots` bots (as a room can be once newcomers have
    taken some of a racer's bots' seats, or with the top-up held at that), racing."""
    lobby = Lobby()
    room, a, ca = find(lobby, "A", caps=caps)
    _, b, cb = find(lobby, "B", now=10, caps=caps)
    for _ in range(bots):
        room.add_bot(20)
    with racers(2 + bots):
        t = start(lobby, room, 20)
    go = load_all(room, [(a, ca), (b, cb)], t)
    return lobby, room, (a, ca), (b, cb), go


def finish_all(room, people, go, t):
    for p, c in people:
        room.handle(p, {"t": "finish", "race": room.race_id, "time": (t - go) / 1000}, t)
    for p, c in people:
        for x in c.last("bots")["own"] if c.last("bots") else []:
            room.handle(p, {"t": "finish", "as": x["pid"], "race": room.race_id, "time": (t - go) / 1000}, t)
    assert room.phase == "lobby"


# ------------------------------------------------------------------ finding
def test_a_search_opens_a_public_room_with_no_pin_to_type_and_no_host():
    lobby = Lobby()
    room, player, conn = find(lobby)
    assert room.public and room.pin.startswith("Q") and not room.pin.isdigit()
    w = conn.last("welcome")
    assert w["room"]["public"] is True and w["room"]["max"] == PUBLIC_SEATS == 8 and w["room"]["host"] == ""
    assert w["room"]["deadline"] == pytest.approx(PUBLIC_WAIT_MS, abs=1) and PUBLIC_WAIT_MS == 10_000
    assert "public" in w["features"] and "lean" in w["features"]
    with pytest.raises(GameError) as e:
        lobby.join({"t": "join", "pin": room.pin, "name": "x", "v": PROTOCOL}, FakeConn(), "2.2.2.2", 0)
    assert e.value.code == "not_found"  # (only ever found by searching)


def test_everyone_searching_meets_in_one_room_whatever_wait_an_older_build_sends():
    lobby = Lobby()
    a, _, _ = find(lobby, "A", wait=20)
    b, _, _ = find(lobby, "B", wait=5, now=1000)
    c, _, _ = find(lobby, "C", wait=10, now=1500)
    d, _, _ = find(lobby, "D", now=1600, caps=["delhi"])  # (an older build: a race of its own)
    assert a is b is c and d is not a
    assert [p.name for p in a.players.values()] == ["A", "B", "C"]


def test_someone_joining_gets_the_rooms_clock_as_it_is_and_three_get_one_bot():
    lobby = Lobby()
    room, a, ca = find(lobby, "A")
    _, b, cb = find(lobby, "B", wait=5, now=3000)  # (an older build's choice of wait: nothing)
    # the room's clock runs on: never put back up for B, never cut short by B either
    assert ca.last("room")["room"]["deadline"] == pytest.approx(10_000, abs=1)
    assert cb.last("welcome")["room"]["deadline"] == pytest.approx(10_000, abs=1)
    _, c, cc = find(lobby, "C", now=9000)
    assert cc.last("welcome")["room"]["deadline"] == pytest.approx(10_000, abs=1)
    run(lobby, 3250, 9750)
    assert room.phase == "lobby"
    t = start(lobby, room, 9750)
    assert t <= 10_000 + 700 + PUBLIC_FULL_MS + 250
    assert len(room.bots()) == 1 and len(cb.last("prepare")["grid"]) == PUBLIC_RACERS == 4  # (topped up to four)


def test_someone_alone_when_the_wait_is_up_gets_three_bots_one_by_one():
    for seed in range(12):
        random.seed(seed)
        lobby = Lobby()
        room, a, ca = find(lobby, "Solo")
        run(lobby, 250, 9750)
        assert len(room.players) == 1  # (nobody before the wait is up)
        seen, t = set(), 9750
        while room.phase == "lobby":
            t += 250
            lobby.tick(t)
            seen.add(len(room.players))
        bots = len(room.bots())
        assert bots == PUBLIC_RACERS - 1 == 3 and t < 10_000 + bots * 700 + PUBLIC_FULL_MS + 1000
        assert len(seen) > 1  # (one by one)
        snap = ca.last("room")["room"]
        for p in snap["players"]:
            assert set(p) == {"pid", "name", "livery", "online", "inRace", "voice", "mic", "color"}
        # (but for the seat's token: random letters, which now and then spell it)
        assert "bot" not in json.dumps([{**m, "token": ""} for m in ca.sent if m["t"] != "bots"]).lower()


def test_eight_people_start_at_once():
    lobby = Lobby()
    room, *_ = find(lobby, "P0")
    for i in range(1, 8):
        find(lobby, f"P{i}", now=100.0 * i, ip=f"1.1.1.{i}")
    assert len(room.humans()) == 8 and room.start_at == pytest.approx(700 + PUBLIC_FULL_MS)
    t = start(lobby, room, 700)
    assert t < 5000 and not room.bots()
    room9, ninth, _ = find(lobby, "P8", now=t + 10, ip="1.1.2.1")
    assert room9 is not room  # (racing: a room of their own)


def test_any_wait_a_build_sends_counts_for_nothing_and_names_strangers_should_not_see_are_swapped():
    lobby = Lobby()
    room, p, conn = find(lobby, name="fuck you", wait=99)
    assert "fuck" not in p.name.lower() and p.name
    assert conn.last("welcome")["room"]["deadline"] == pytest.approx(PUBLIC_WAIT_MS, abs=1)
    # (the builds with a choice of 5, 10, 15 or 20 s: the room's clock all the same)
    for wait in (5, 20, "x"):
        _, _, c = find(Lobby(), wait=wait)
        assert c.last("welcome")["room"]["deadline"] == pytest.approx(PUBLIC_WAIT_MS, abs=1)


def test_searches_are_limited_per_address():
    lobby = Lobby()
    for i in range(rooms_mod.MAX_FINDS):
        find(lobby, f"P{i}", now=float(i), caps=CAPS if i % 2 else OLD)
    with pytest.raises(GameError) as e:
        find(lobby, "late", now=100.0)
    assert e.value.code == "slow_down"
    find(lobby, "other", ip="5.5.5.5", now=100.0)


def test_host_only_requests_are_refused_in_a_public_room():
    lobby = Lobby()
    room, player, conn = find(lobby)
    for msg in ({"t": "settings", "laps": 5}, {"t": "start"}, {"t": "kick", "pid": "p9"}):
        with pytest.raises(GameError) as e:
            room.handle(player, msg, 10)
        assert e.value.code == "public"


def test_a_room_whose_people_have_all_dropped_out_takes_nobody_new_and_frees_their_seats_soon():
    lobby = Lobby()
    old, a, _ = find(lobby, "A")
    old.disconnect(a, 1000)  # (closed the tab: the seat is held a while)
    fresh, b, _ = find(lobby, "B", now=2000)
    assert fresh is not old
    _, c, _ = find(lobby, "C", now=3000)
    assert c.pid in fresh.players  # (with the one who is here, not with a held seat)
    lobby.tick(1000 + rooms_mod.PUBLIC_OFFLINE_MS + 500)
    assert old.pin not in lobby.rooms


# ----------------------------------------------------------- race after race
def test_the_room_stays_together_and_a_newcomer_takes_a_bots_seat_first():
    random.seed(1)
    lobby = Lobby()
    room, a, ca = find(lobby, "A")
    t = start(lobby, room)
    assert len(room.bots()) == 3
    go = load_all(room, [(a, ca)], t)
    t = go + 2 * 15_000 + 2000
    finish_all(room, [(a, ca)], go, t)
    # a fresh clock for the next race (the results to look at meanwhile)
    assert room.deadline == pytest.approx(t + PUBLIC_WAIT_MS)
    # someone searching meanwhile joins this room, in a bot's seat, on its clock
    bots_before = {x.pid for x in room.bots()}
    _, b, cb = find(lobby, "B", now=t + 3000)
    assert cb.last("welcome")["room"]["deadline"] == pytest.approx(t + PUBLIC_WAIT_MS, abs=1)
    assert b.pid in room.players and len(room.bots()) == 2 and len(bots_before - {x.pid for x in room.bots()}) == 1
    assert ca.last("left")["p"] in bots_before
    nxt = start(lobby, room, t + 3000)
    assert nxt == pytest.approx(t + PUBLIC_WAIT_MS + PUBLIC_FULL_MS, abs=500)
    assert len(room.bots()) == 2  # (two people and two bots: four, no more needed)
    assert len(cb.last("prepare")["grid"]) == 4


def test_bots_top_every_race_up_to_four():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=0)
    t = go + 2 * 15_000 + 2000
    finish_all(room, [(a, ca), (b, cb)], go, t)
    # two people: two bots sit down when the wait is up
    t = start(lobby, room, t)
    assert len(room.bots()) == 2 and len(ca.last("prepare")["grid"]) == 4
    go = load_all(room, [(a, ca), (b, cb)], t)
    t = go + 2 * 15_000 + 2000
    finish_all(room, [(a, ca), (b, cb)], go, t)
    room.remove(b, t + 100)  # (B leaves: A and two bots)
    start(lobby, room, t + 100)
    assert len(room.bots()) == 3 and len(ca.last("prepare")["grid"]) == 4
    # four people or more: no bots at all
    lobby = Lobby()
    room, *_ = find(lobby, "P0")
    for i in range(1, 4):
        find(lobby, f"P{i}", now=100.0 * i, ip=f"1.1.1.{i}")
    start(lobby, room, 400)
    assert not room.bots() and len(room.race["racers"]) == 4


# ------------------------------------------------------- rooms coming together
def alone_racing(lobby, name="A", now=0.0):
    """Someone who searched alone, racing their bots."""
    room, a, ca = find(lobby, name, now=now)
    t = start(lobby, room, now)
    assert room.bots()
    go = load_all(room, [(a, ca)], t)
    return room, a, ca, go


def test_someone_searching_while_a_race_is_on_joins_that_room_when_it_is_over_on_the_sooner_clock():
    lobby = Lobby()
    room1, a, ca, go = alone_racing(lobby)
    end = go + 2 * 15_000 + 2000
    # B searches while A races: a room of their own, its clock 7 s from A's finish
    room2, b, cb = find(lobby, "B", now=end - 3000, ip="2.2.2.2")
    assert room2 is not room1
    finish_all(room1, [(a, ca)], go, end)
    assert room1.deadline == pytest.approx(end + PUBLIC_WAIT_MS)
    lobby.tick(end + 250)
    # B moves into A's room (it has just raced: A may be reading the results), in a bot's seat
    assert room2.pin not in lobby.rooms and b.moved is not None
    into, seat = seat_of(room2, b)
    assert into is room1 and seat.pid in room1.players and seat.name == "B" and seat.conn is cb
    w = cb.last("welcome")
    assert w["room"]["pin"] == room1.pin and w["pid"] == seat.pid and w["token"] == seat.token
    # one clock for both: the sooner, B's (7 s), not A's fresh 10 s
    assert ca.last("room")["room"]["deadline"] == pytest.approx(end + 7000, abs=1)
    assert w["room"]["deadline"] == pytest.approx(end + 7000, abs=1)
    t = start(lobby, room1, end + 250)
    assert t <= end + 7000 + PUBLIC_FULL_MS + 250
    assert set(ca.last("prepare")["grid"]) >= {a.pid, seat.pid}
    # what B's browser sends now speaks for the new seat
    room1.handle(seat, {"t": "loaded", "race": room1.race_id}, t + 10)
    assert seat.loaded


def test_rooms_come_together_into_the_one_with_more_people_but_never_before_a_look_at_the_results():
    lobby = Lobby()
    room1, a, ca, go = alone_racing(lobby)
    end = go + 2 * 15_000 + 2000
    room2, b, cb = find(lobby, "B", now=end - 8000, ip="2.2.2.2")
    _, c, cc = find(lobby, "C", now=end - 7000, ip="3.3.3.3")
    assert c.pid in room2.players
    finish_all(room1, [(a, ca)], go, end)
    lobby.tick(end + 250)
    # A goes to B and C (two people), A's bots go with A's old room
    assert room1.pin not in lobby.rooms
    into, seat = seat_of(room1, a)
    assert into is room2 and not room2.bots() and ca.last("welcome")["room"]["pin"] == room2.pin
    # B's clock (2 s from A's finish) is the sooner, but A gets a look at the results first
    assert room2.deadline == pytest.approx(end + PUBLIC_PAUSE_MS, abs=1)
    t = start(lobby, room2, end + 250)
    assert t >= end + PUBLIC_PAUSE_MS
    assert len(cb.last("prepare")["grid"]) == 4 and len(room2.bots()) == 1  # (three people, one bot)


def test_rooms_stay_apart_when_they_would_be_more_than_eight_or_one_is_about_to_race():
    lobby = Lobby()
    room1, a, ca, go = alone_racing(lobby)
    end = go + 2 * 15_000 + 2000
    room2, *_ = find(lobby, "P0", now=end - 5000, ip="2.2.2.0")
    for i in range(1, 8):
        find(lobby, f"P{i}", now=end - 5000 + i, ip=f"2.2.2.{i}")
    assert len(room2.humans()) == 8 and room2.start_at
    finish_all(room1, [(a, ca)], go, end)
    lobby.tick(end + 250)
    assert a.moved is None and len(room2.humans()) == 8


def test_over_the_lid_rooms_of_one_stay_apart():
    lobby = Lobby()
    lobby.public_max = 1
    room1, a, ca, go = alone_racing(lobby)
    end = go + 2 * 15_000 + 2000
    room2, b, cb = find(lobby, "B", now=end - 3000, ip="2.2.2.2")
    finish_all(room1, [(a, ca)], go, end)
    lobby.tick(end + 250)
    assert a.moved is None and b.moved is None


def test_a_race_is_two_laps():
    lobby = Lobby()
    room, a, ca = find(lobby)
    start(lobby, room)
    assert ca.last("prepare")["laps"] == 2


def test_each_person_drives_some_of_the_bots_and_hears_of_them_alone():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=4)
    own_a = {x["pid"] for x in ca.last("bots")["own"]}
    own_b = {x["pid"] for x in cb.last("bots")["own"]}
    assert len(own_a) == len(own_b) == 2 and not own_a & own_b
    assert {bt.pid for bt in room.bots()} == own_a | own_b


# ----------------------------------------------------------------- racing
def test_a_bots_pose_comes_from_its_driver_and_goes_out_with_theirs():
    lobby, room, (a, ca), (b, cb), go = start_two()
    mine = [x["pid"] for x in ca.last("bots")["own"]]
    theirs = [x["pid"] for x in cb.last("bots")["own"]]
    t = go + 100
    room.handle(a, {"t": "s", "d": pose(1, 1), "b": [[mine[0], pose(2, 2)]]}, t)
    batch = cb.last("S")
    assert batch and [e[0] for e in batch["b"]] == [a.pid, mine[0]]
    assert batch["b"][1][1][1] == 2
    # nobody may move a bot their browser doesn't drive
    cb.sent.clear()
    room.handle(a, {"t": "s", "d": pose(1, 1), "b": [[theirs[0], pose(9, 9)]]}, t + 50)
    assert [e[0] for e in cb.last("S")["b"]] == [a.pid]


def test_an_older_build_gets_each_pose_as_before():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=0, caps=OLD)
    room.handle(a, {"t": "s", "d": pose(1, 1)}, go + 100)
    assert cb.last("s") == {"t": "s", "p": a.pid, "d": pose(1, 1)} and not cb.of("S")


def test_lean_poses_thin_out_with_distance_and_after_the_finish():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=0)
    t = go + 100
    room.handle(b, {"t": "s", "d": pose(0, 0)}, t)
    cb.sent.clear()
    for k in range(24):
        room.handle(a, {"t": "s", "d": pose(400, 0, t=k)}, t + k * 50)
    far = sum(len(m["b"]) for m in cb.of("S"))
    assert far <= 24 // EVERY_FAR + 1
    cb.sent.clear()
    for k in range(24):
        room.handle(a, {"t": "s", "d": pose(10, 0, t=k)}, t + 2000 + k * 50)
    assert sum(len(m["b"]) for m in cb.of("S")) == 24


def test_poses_wait_a_moment_for_each_other_when_several_stream():
    held = []
    rooms_mod.schedule = lambda delay, fn: held.append((delay, fn))
    lobby = Lobby()
    room, a, ca = find(lobby, "A")
    _, b, cb = find(lobby, "B", now=5)
    _, c, cc = find(lobby, "C", now=6)
    t = start(lobby, room)
    go = load_all(room, [(a, ca), (b, cb), (c, cc)], t)
    room.handle(a, {"t": "s", "d": pose(1, 0)}, go + 10)
    room.handle(b, {"t": "s", "d": pose(2, 0)}, go + 20)
    assert not cc.of("S") and held  # (C's message waits for the others)
    for _, fn in held:
        fn()
    [msg] = cc.of("S")
    assert [e[0] for e in msg["b"]] == [a.pid, b.pid]


def test_a_bot_finishes_crashes_and_shoots_through_its_driver():
    lobby, room, (a, ca), (b, cb), go = start_two()
    bot = room.players[ca.last("bots")["own"][0]["pid"]]
    t = go + 2 * 15_000 + 1000
    room.handle(b, {"t": "gun", "d": [t, 2, 5, 1, 0, 0, 0], "to": bot.pid}, t)
    assert ca.last("gun") == {"t": "gun", "p": b.pid, "to": bot.pid, "d": [t, 2, 5, 1, 0, 0, 0]}
    room.handle(a, {"t": "gun", "as": bot.pid, "d": [t, 1, 0, 3, 1, 2, 3]}, t)
    assert cb.last("gun")["p"] == bot.pid
    crash = [t] + [0.0] * 13 + [10.0]
    room.handle(a, {"t": "crash", "as": bot.pid, "p": bot.pid, "d": crash}, t)
    assert cb.last("crash")["by"] == bot.pid and cb.last("crash")["p"] == bot.pid
    ca.sent.clear()
    room.handle(b, {"t": "gun", "as": bot.pid, "d": [t, 1, 0, 3, 1, 2, 3]}, t + 100)
    room.handle(b, {"t": "finish", "as": bot.pid, "race": room.race_id, "time": (t - go) / 1000}, t + 100)
    assert not ca.of("gun") and not ca.of("fin") and bot.status == "racing"
    room.handle(a, {"t": "finish", "as": bot.pid, "race": room.race_id, "time": (t - go) / 1000}, t)
    assert bot.status == "finished"
    assert cb.last("fin")["p"] == bot.pid


def test_a_leaving_driver_hands_their_bots_to_someone_still_racing():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=4)
    mine = {x["pid"] for x in ca.last("bots")["own"]}
    t = go + 1000
    room.handle(b, {"t": "s", "d": pose(1, 1)}, t - 100)
    room.remove(a, t)
    own_b = {x["pid"] for x in cb.last("bots")["own"]}
    assert mine <= own_b and len(own_b) == 4


def test_a_driver_gone_quiet_loses_their_bots():
    lobby, room, (a, ca), (b, cb), go = start_two()
    mine = {x["pid"] for x in ca.last("bots")["own"]}
    t = go + 100
    room.handle(a, {"t": "s", "d": pose(1, 1)}, t)
    room.handle(b, {"t": "s", "d": pose(1, 1)}, t)
    for k in range(1, 16):
        room.handle(b, {"t": "s", "d": pose(1, 1)}, t + k * 250)
        lobby.tick(t + k * 250)
    assert ca.last("bots")["own"] == []
    assert mine <= {x["pid"] for x in cb.last("bots")["own"]}
    assert (t + 15 * 250) - t > BOT_STALL_MS


def test_a_driver_back_from_a_dropped_connection_hears_which_bots_it_drives_now():
    lobby, room, (a, ca), (b, cb), go = start_two()
    t = go + 100
    room.handle(a, {"t": "s", "d": pose(1, 1)}, t)
    room.handle(b, {"t": "s", "d": pose(1, 1)}, t)
    room.disconnect(a, t + 50)
    for k in range(1, 6):
        room.handle(b, {"t": "s", "d": pose(1, 1)}, t + k * 250)
        lobby.tick(t + k * 250)
    assert len(cb.last("bots")["own"]) == 2
    ca2 = FakeConn()
    lobby.resume({"t": "resume", "pin": room.pin, "pid": a.pid, "token": a.token, "v": PROTOCOL}, ca2, "1.1.1.1", t + 2000)
    assert ca2.last("bots") == {"t": "bots", "race": room.race_id, "own": []}


def test_the_last_person_leaving_takes_the_bots_and_the_room_with_them():
    lobby = Lobby()
    room, a, ca = find(lobby)
    start(lobby, room)
    assert room.bots()
    room.remove(a, 30_000)
    lobby.tick(30_250)
    assert room.pin not in lobby.rooms


def test_strangers_can_type_through_the_filter_but_have_no_voice():
    lobby = Lobby()
    room, a, ca = find(lobby, "A", wait=20)
    _, b, cb = find(lobby, "B", wait=20, now=5)
    room.handle(a, {"t": "chat", "k": "t", "x": "fuck yeah", "c": 1}, 10)
    assert cb.last("chat")["x"] == "**** yeah"
    room.handle(a, {"t": "chat", "k": "q", "i": 0, "c": 2}, 20)
    assert cb.last("chat")["i"] == 0
    room.handle(a, {"t": "voice", "on": True, "mic": True}, 30)
    assert a.voice is False


def test_every_bot_has_a_character_of_its_own_and_its_driver_is_told():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=6)
    personas = [x.persona for x in room.bots()]
    assert len(set(personas)) == 6 and all(p in rooms_mod.bots.PERSONAS for p in personas)
    told = {x["persona"] for x in ca.last("bots")["own"] + cb.last("bots")["own"]}
    assert told == set(personas)
    pro = next((x for x in room.bots() if x.persona == "pro"), None)
    if pro is not None:
        assert pro.skill == "hard"
    assert "persona" not in json.dumps([m for m in ca.sent if m["t"] != "bots"])


def test_bots_say_a_word_now_and_then_as_people_do():
    # (over a few races: any one of them may well start without a word)
    spoke = 0
    for seed in range(8):
        random.seed(seed)
        lobby, room, (a, ca), (b, cb), go = start_two(bots=6)
        run(lobby, go - 3000, go + 6000)
        lines = [m for m in ca.of("chat") if m["p"] in {x.pid for x in room.bots()}]
        assert all(m["k"] in ("q", "e") and "x" not in m for m in lines)
        if not lines:
            continue
        spoke += 1
        chat = lobby.recent_chat(go + 6000)[0]["chat"]
        assert all(item.get("bot") for item in chat)
    assert spoke >= 2


def test_a_driver_can_send_its_bots_quick_chat_and_police_but_never_typing():
    lobby, room, (a, ca), (b, cb), go = start_two()
    bot = room.players[ca.last("bots")["own"][0]["pid"]]
    t = go + 1000
    cb.sent.clear()
    room.handle(a, {"t": "chat", "k": "e", "i": 0, "as": bot.pid}, t)
    assert cb.last("chat")["p"] == bot.pid and cb.last("chat")["i"] == 0
    room.handle(a, {"t": "chat", "k": "t", "x": "hi", "as": bot.pid}, t + 10)
    assert len(cb.of("chat")) == 1
    unit = [1, 0, 10.0, 0.5, 20.0, 0.1, 5.0, 5.0, 0.0, 0.0, 1]
    room.handle(a, {"t": "cops", "d": [t, 1, *unit], "as": bot.pid}, t + 20)
    assert cb.last("cops")["p"] == bot.pid
    assert not ca.of("cops")
    ca.sent.clear()
    room.handle(b, {"t": "cops", "d": [t, 1, *unit], "as": bot.pid}, t + 200)
    assert not ca.of("cops")


def test_the_operator_sees_the_bots_and_health_counts_only_people():
    random.seed(2)
    lobby = Lobby()
    room, a, ca = find(lobby, "A")
    start(lobby, room)
    n = len(room.bots())
    assert lobby.stats()["players"] == 1
    [pub] = lobby.public_rooms(30_000)
    assert pub["people"] == 1 and pub["bots"] == n >= 1 and pub["size"] == 8
    assert sorted(s["bot"] for s in pub["seats"]) == [False] + [True] * n
    assert all(s.get("driver") == "A" for s in pub["seats"] if s["bot"])
    assert room.pin not in json.dumps(pub)


def test_over_the_lid_a_search_races_on_its_own_with_bots():
    lobby = Lobby()
    lobby.public_max = 2
    room, a, _ = find(lobby, "A", wait=20)
    room2, b, _ = find(lobby, "B", wait=20, now=5)
    assert room2 is room
    room3, c, _ = find(lobby, "C", wait=20, now=6)
    assert room3 is not room
    room4, d, _ = find(lobby, "D", wait=20, now=7)
    assert room4 is not room and room4 is not room3


def drive(lobby, room, who, t, secs, step=1000.0, start=0.0, metres=30.0):
    """`who` racing on for `secs`, a pose a second, `metres` further round each time."""
    now = t
    for k in range(1, int(secs * 1000 / step) + 1):
        now = t + k * step
        room.handle(who, {"t": "s", "d": pose(progress=start + k * metres)}, now)
        lobby.tick(now)
    return now


def finish(room, who, go, now, as_pid=None):
    msg = {"t": "finish", "race": room.race_id, "time": (now - go) / 1000}
    if as_pid:
        msg["as"] = as_pid
    room.handle(who, msg, now)


def test_everyone_races_their_laps_to_the_end_nobody_over_the_line_first_cuts_a_person_short():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=2)
    t = go + 2 * 15_000 + 2000
    drive(lobby, room, b, go, (t - go) / 1000)
    # A and both bots over the line; B a long way behind, racing on
    finish(room, a, go, t)
    for c, p in ((ca, a), (cb, b)):
        for x in c.last("bots")["own"]:
            finish(room, p, go, t, x["pid"])
    assert "ends" not in cb.last("fin")  # (no moment the race is called: B finishes their laps)
    race = room.race_id
    now = drive(lobby, room, b, t, 4 * 60, start=b.progress)
    assert room.phase == "racing" and room.race_id == race and b.status == "racing"
    assert cb.last("results")["final"] is False
    # over the line, four minutes after A: the race is over, and nobody was cut
    finish(room, b, go, now + 500)
    assert room.phase == "lobby"
    assert [r["status"] for r in ca.last("results")["rows"]] == ["finished"] * 4


def test_a_bot_over_the_line_first_never_ends_a_lone_racers_race():
    lobby = Lobby()
    room, a, ca, go = alone_racing(lobby)
    t = go + 2 * 15_000 + 2000
    drive(lobby, room, a, go, (t - go) / 1000)
    for x in ca.last("bots")["own"]:
        finish(room, a, go, t, x["pid"])
    race = room.race_id
    now = drive(lobby, room, a, t, 2 * 60, start=a.progress)
    assert room.phase == "racing" and room.race_id == race
    finish(room, a, go, now + 500)
    last = ca.last("results")["rows"][-1]
    assert room.phase == "lobby" and last["pid"] == a.pid and last["status"] == "finished"


def test_someone_who_stops_racing_does_not_hold_the_room_up():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=0)
    t = go + 2 * 15_000 + 2000
    drive(lobby, room, b, go, (t - go) / 1000)  # (B racing, a long way behind)
    finish(room, a, go, t)
    # B stops: poses still come, the auto goes nowhere
    stopped, at = t, b.progress
    for k in range(1, 40):
        now = stopped + k * 1000
        room.handle(b, {"t": "s", "d": pose(progress=at)}, now)
        lobby.tick(now)
        if now - stopped < rooms_mod.PUBLIC_IDLE_MS:
            assert room.phase == "racing", f"{now - stopped} ms after stopping"
        if room.phase == "lobby":
            break
    assert room.phase == "lobby" and now - stopped <= rooms_mod.PUBLIC_IDLE_MS + 1000
    assert [r["status"] for r in ca.last("results")["rows"]] == ["finished", "dnf"]


def test_sent_back_to_the_start_counts_as_racing_and_the_cap_still_ends_a_race():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=0)
    t = go + 2 * 15_000 + 2000
    drive(lobby, room, b, go, (t - go) / 1000)
    finish(room, a, go, t)
    # B is caught: back on the start line (round the race backwards, all at once), racing on
    race = room.race_id
    now = drive(lobby, room, b, t, 20, start=b.progress)
    room.handle(b, {"t": "s", "d": pose(progress=0.0)}, now + 1000)
    now = drive(lobby, room, b, now + 1000, 25, start=0.0, metres=0.2)  # (the arrest: a few metres in 25 s)
    assert room.phase == "racing" and room.race_id == race
    # … and however long it goes on, the cap (RACE_CAP_MS_PER_LAP a lap) calls it
    cap = go + room.race["laps"] * rooms_mod.RACE_CAP_MS_PER_LAP
    now = drive(lobby, room, b, now, (cap - now) / 1000 + 2)
    assert room.phase == "lobby" and [r["status"] for r in ca.last("results")["rows"]] == ["finished", "dnf"]


def test_a_race_whose_people_are_all_gone_ends_without_waiting_for_bots():
    lobby, room, (a, ca), (b, cb), go = start_two()
    t = go + 5000
    room.handle(a, {"t": "retire"}, t)
    room.handle(b, {"t": "retire"}, t + 10)
    lobby.tick(t + 300)
    assert room.phase == "lobby"
    assert all(r["status"] in ("dnf",) for r in ca.last("results")["rows"])


def test_countdown_uses_the_usual_go():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=0)
    assert ca.last("go")["at"] == pytest.approx(go) and go - COUNTDOWN_MS >= 0


def test_a_page_reloaded_into_its_seat_with_a_lean_build_gets_packed_poses():
    lobby = Lobby()
    room, a = lobby.create({"t": "create", "name": "A", "v": PROTOCOL, "caps": OLD}, FakeConn(), "1.1.1.1", 0)
    assert not a.lean
    lobby.resume({"t": "resume", "pin": room.pin, "pid": a.pid, "token": a.token, "v": PROTOCOL, "caps": CAPS}, FakeConn(), "1.1.1.1", 10)
    assert a.lean


# ------------------------------------------- over the line: on to the next race
def test_over_the_line_someone_goes_on_to_the_next_race_while_the_rest_race_on():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=0)
    t = go + 2 * 15_000 + 2000
    drive(lobby, room, b, go, (t - go) / 1000)  # (B a long way behind, racing on)
    finish(room, a, go, t)
    race = room.race_id
    into, seat = lobby.next_race(room, a, "1.1.1.1", t + 3000)
    # A: a seat in a room of its own, waiting for its race on a fresh clock
    assert into is not room and into.public and into.phase == "lobby"
    assert seat.conn is ca and seat.name == "A" and seat_of(room, a) == (into, seat)
    w = ca.last("welcome")
    assert w["room"]["pin"] == into.pin and w["pid"] == seat.pid and "next" in w["features"]
    assert w["room"]["deadline"] == pytest.approx(t + 3000 + PUBLIC_WAIT_MS, abs=1)
    # B races on, told A went (as someone done with the race), A's time on the board
    assert room.phase == "racing" and room.race_id == race and b.status == "racing"
    assert cb.last("left") == {"t": "left", "p": a.pid, "reason": "next"}
    now = drive(lobby, room, b, t + 3000, 5, start=b.progress)
    finish(room, b, go, now + 500)
    assert room.phase == "lobby"
    assert [(r["name"], r["status"]) for r in cb.last("results")["rows"]] == [("A", "finished"), ("B", "finished")]
    assert not [m for m in ca.sent[ca.sent.index(w):] if m["t"] == "results"]  # (A's page has moved on)


def test_over_the_line_someone_joins_the_room_waiting_for_its_race_on_its_clock():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=0)
    t = go + 2 * 15_000 + 2000
    drive(lobby, room, b, go, (t - go) / 1000)  # (B racing on behind)
    waiting, c, cc = find(lobby, "C", now=t - 4000, ip="3.3.3.3")  # (searched while A and B raced)
    assert waiting is not room
    finish(room, a, go, t)
    into, seat = lobby.next_race(room, a, "1.1.1.1", t + 1000)
    assert into is waiting and seat.pid in waiting.players and len(waiting.humans()) == 2
    assert ca.last("welcome")["room"]["deadline"] == pytest.approx(t - 4000 + PUBLIC_WAIT_MS, abs=1)
    assert cc.last("room")["room"]["deadline"] == pytest.approx(t - 4000 + PUBLIC_WAIT_MS, abs=1)


def test_two_over_the_line_close_together_race_the_next_one_together():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=0)
    t = go + 2 * 15_000 + 2000
    drive(lobby, room, b, go, (t - go) / 1000)
    finish(room, a, go, t)
    into, seat = lobby.next_race(room, a, "1.1.1.1", t + 1000)
    finish(room, b, go, t + 4000)  # (B over the line before A's room has raced: the race is over)
    assert room.phase == "lobby"
    lobby.tick(t + 4250)
    # two rooms waiting at once: one again, on the sooner clock (A's)
    homes = {r.pin for r in lobby.rooms.values() for p in r.humans() if p.name in ("A", "B")}
    assert len(homes) == 1
    [home] = [lobby.rooms[pin] for pin in homes]
    assert home.deadline == pytest.approx(max(t + 1000 + PUBLIC_WAIT_MS, t + 4000 + PUBLIC_PAUSE_MS), abs=1)
    start(lobby, home, t + 4250)
    assert len(home.bots()) == 2 and len(home.race["racers"]) == 4


def test_a_lone_racer_going_on_leaves_the_bots_behind_and_the_old_room_goes():
    lobby = Lobby()
    room, a, ca, go = alone_racing(lobby)
    t = go + 2 * 15_000 + 2000
    finish(room, a, go, t)
    assert room.phase == "racing"  # (its bots still on the road)
    into, seat = lobby.next_race(room, a, "1.1.1.1", t + 2000)
    assert into is not room and not into.bots() and list(into.players) == [seat.pid]
    lobby.tick(t + 2250)
    assert room.pin not in lobby.rooms and into.pin in lobby.rooms
    # alone when its clock runs out: bots of its own, then the race
    start(lobby, into, t + 2250)
    assert into.bots() and set(ca.last("prepare")["grid"]) >= {seat.pid}


def test_between_races_the_next_race_is_the_rooms_own():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=0)
    t = go + 2 * 15_000 + 2000
    finish_all(room, [(a, ca), (b, cb)], go, t)
    n = len(ca.of("welcome"))
    assert lobby.next_race(room, a, "1.1.1.1", t + 500) == (room, a)
    assert len(ca.of("welcome")) == n + 1 and ca.last("welcome")["room"]["pin"] == room.pin
    assert a.pid in room.players and not cb.of("left")


def test_only_play_online_moves_on_by_itself_and_not_while_the_server_is_updating():
    lobby = Lobby()
    friends, f = lobby.create({"t": "create", "name": "F", "v": PROTOCOL, "caps": CAPS}, FakeConn(), "1.1.1.1", 0)
    with pytest.raises(GameError) as e:
        lobby.next_race(friends, f, "1.1.1.1", 10)
    assert e.value.code == "public"
    lobby, room, (a, ca), (b, cb), go = start_two(bots=0)
    t = go + 2 * 15_000 + 2000
    drive(lobby, room, b, go, (t - go) / 1000)
    finish(room, a, go, t)
    assert room.phase == "racing"
    lobby.drain(t, t + 25_000)
    with pytest.raises(GameError) as e:
        lobby.next_race(room, a, "1.1.1.1", t + 100)
    assert e.value.code == "updating" and a.pid in room.players


def test_whoever_leaves_play_online_takes_what_they_said_with_them():
    lobby = Lobby()
    room, a, ca = find(lobby, "A")
    _, b, cb = find(lobby, "B", now=5)
    room.handle(a, {"t": "chat", "k": "q", "i": 3, "c": 1}, 10)
    room.handle(b, {"t": "chat", "k": "e", "i": 0, "c": 2}, 20)
    room.handle(b, {"t": "chat", "k": "e", "i": 0, "c": 3}, 21)
    room.remove(b, 30)
    _, c, cc = find(lobby, "C", now=40)
    assert [m["p"] for m in cc.last("welcome")["chat"]] == [a.pid]
    assert len(lobby.recent_chat(50)[0]["chat"]) == 3  # (the operator's view still has every word)
    # a friends' room keeps all of it, as before
    froom, fa = lobby.create({"t": "create", "name": "F", "v": PROTOCOL, "caps": CAPS}, FakeConn(), "1.1.1.1", 0)
    _, fb = lobby.join({"t": "join", "pin": froom.pin, "name": "G", "v": PROTOCOL}, FakeConn(), "2.2.2.2", 1)
    froom.handle(fb, {"t": "chat", "k": "q", "i": 0, "c": 1}, 2)
    froom.remove(fb, 3)
    fc = FakeConn()
    lobby.join({"t": "join", "pin": froom.pin, "name": "H", "v": PROTOCOL}, fc, "3.3.3.3", 4)
    assert [m["p"] for m in fc.last("welcome")["chat"]] == [fb.pid]


# --------------------------------------------------------------- on the grid
def two_on_the_grid(caps=CAPS):
    """A and B in a public race that has just been prepared (topped up with bots), nobody loaded yet."""
    lobby = Lobby()
    room, a, ca = find(lobby, "A", caps=caps)
    _, b, cb = find(lobby, "B", now=10, caps=caps)
    t = start(lobby, room, 20)
    return lobby, room, (a, ca), (b, cb), t


def test_play_online_lights_wait_a_few_seconds_at_most_for_someone_still_building_the_city():
    lobby, room, (a, ca), (b, cb), t = two_on_the_grid()
    assert room.phase == "loading" and all(x.loaded for x in room.bots())
    room.handle(a, {"t": "loaded", "race": room.race_id}, t + 1000)
    # A on the grid: the room says until when it waits (but not who for: bots are on it at once)
    snap = ca.last("room")["room"]
    assert snap["goBy"] == pytest.approx(t + 1000 + PUBLIC_GRID_MS, abs=1) and PUBLIC_GRID_MS == 5000
    assert "loading" not in snap
    run(lobby, t + 1250, t + 1000 + PUBLIC_GRID_MS - 250)
    assert room.phase == "loading"
    run(lobby, t + 1000 + PUBLIC_GRID_MS, t + 1000 + PUBLIC_GRID_MS + 250)
    # B still building the city: the lights go anyway, B starts when B gets there
    assert room.phase == "racing" and not b.loaded
    assert cb.last("go")["at"] == pytest.approx(t + 1000 + PUBLIC_GRID_MS + COUNTDOWN_MS, abs=300)


def test_everyone_on_the_grid_at_once_goes_at_once_and_someone_leaving_it_holds_nobody_up():
    lobby, room, (a, ca), (b, cb), t = two_on_the_grid()
    room.handle(a, {"t": "loaded", "race": room.race_id}, t + 500)
    room.handle(b, {"t": "loaded", "race": room.race_id}, t + 900)
    assert room.phase == "racing" and room.race["go_at"] == pytest.approx(t + 900 + COUNTDOWN_MS)
    for gone in ("leave", "drop"):
        lobby, room, (a, ca), (b, cb), t = two_on_the_grid()
        room.handle(a, {"t": "loaded", "race": room.race_id}, t + 500)
        if gone == "leave":
            room.remove(b, t + 700)
        else:
            room.disconnect(b, t + 700)
        assert room.phase == "racing", gone


def test_friends_wait_longer_for_each_other_and_see_who_is_still_on_the_way():
    lobby = Lobby()
    room, host = lobby.create({"t": "create", "name": "Host", "v": PROTOCOL, "caps": CAPS}, FakeConn(), "1.1.1.1", 0)
    hc = host.conn
    _, guest = lobby.join({"t": "join", "pin": room.pin, "name": "Guest", "v": PROTOCOL, "caps": CAPS}, FakeConn(), "2.2.2.2", 10)
    room.handle(host, {"t": "start"}, 100)
    room.handle(host, {"t": "loaded", "race": room.race_id}, 1100)
    snap = hc.last("room")["room"]
    assert snap["loading"] == [guest.pid] and snap["goBy"] == pytest.approx(100 + rooms_mod.LOAD_TIMEOUT_MS, abs=1)
    run(lobby, 1250, 1100 + PUBLIC_GRID_MS + 2000)
    assert room.phase == "loading"  # (a friend's slow phone is worth waiting for)
    room.handle(guest, {"t": "loaded", "race": room.race_id}, 9000)
    assert room.phase == "racing" and "loading" not in hc.last("room")["room"]


def ticks(lobby, t0, t1, keep=(), step=500.0):
    """The lobby's clock from t0 to t1, everyone in `keep` ((room, person)) driving
    on meanwhile: a pose 5 m further round each step (racing, and driving their bots)."""
    t = t0
    while t <= t1:
        for room, who in keep:
            if who.in_race and room.phase == "racing":
                room.handle(who, {"t": "s", "d": pose(progress=who.progress + 5.0)}, t)
        lobby.tick(t)
        t += step
    return t


def test_before_every_race_people_take_the_bots_seats_searching_just_finished_or_moving_on():
    """One person racing three bots: before their next race the server keeps
    looking for people (every tick of the wait). Someone searching, someone whose
    own race has just ended and someone moving on from a race still going each
    take a bot's seat; bots only top up what is left (the user's question, 24 Nov)."""
    lobby = Lobby()
    room1, a, ca = find(lobby, "A")
    t = start(lobby, room1)
    go1 = load_all(room1, [(a, ca)], t)
    # B and then C search while the others race: a race of their own each, with three bots
    room2, b, cb = find(lobby, "B", now=go1 + 1000, ip="2.2.2.2")
    t = go1 + 1000
    while room2.phase == "lobby":
        t = ticks(lobby, t, t, keep=[(room1, a)])
    go2 = load_all(room2, [(b, cb)], t)
    room3, c, cc = find(lobby, "C", now=go2 + 1000, ip="3.3.3.3")
    t = go2 + 1000
    while room3.phase == "lobby":
        t = ticks(lobby, t, t, keep=[(room1, a), (room2, b)])
    go3 = load_all(room3, [(c, cc)], t)
    assert len({room1.pin, room2.pin, room3.pin}) == 3
    assert [len(r.bots()) for r in (room1, room2, room3)] == [3, 3, 3]
    end = go3 + 31_000
    ticks(lobby, t, end - 500, keep=[(room1, a), (room2, b), (room3, c)])
    # A's and B's races end together: the two rooms waiting at once become one, B in a bot's seat
    finish_all(room1, [(a, ca)], go1, end)
    finish_all(room2, [(b, cb)], go2, end)
    ticks(lobby, end + 250, end + 1750, keep=[(room3, c)])
    [home] = [r for r in lobby.rooms.values() if {"A", "B"} <= {p.name for p in r.humans()}]
    assert len(home.bots()) == 2
    # someone searching meanwhile: into that room, in a bot's seat
    _, s, sc = find(lobby, "S", now=end + 2000, ip="4.4.4.4")
    assert s.pid in home.players and len(home.bots()) == 1
    ticks(lobby, end + 2000, end + 2750, keep=[(room3, c)])
    # C over the line, C's bots still racing: NEXT RACE takes C there too, in the last bot's seat
    finish(room3, c, go3, end + 3000)
    assert room3.phase == "racing" and c.status == "finished"
    into, _ = lobby.next_race(room3, c, "3.3.3.3", end + 3000)
    assert into is home and not home.bots()
    # the next race: four people, no bots
    start(lobby, home, end + 3000)
    assert sorted(p.name for p in home.humans()) == ["A", "B", "C", "S"] and not home.bots()
    assert len(home.race["racers"]) == 4 and room3.pin not in lobby.rooms
