"""Play Online: public rooms found by searching, filled with people and,
for the seats nobody takes in time, bots that look like people (only the
operator's view says which are bots), and the lean pose stream."""

import json
import os
import random

import pytest

from app import rooms as rooms_mod
from app.rooms import (
    BOT_FIRST_MS,
    BOT_STALL_MS,
    COUNTDOWN_MS,
    EVERY_FAR,
    PROTOCOL,
    PUBLIC_FULL_MS,
    PUBLIC_NEXT_MS,
    PUBLIC_WAIT_MS,
    GameError,
    Lobby,
)

CAPS = ["delhi", "roads2", "roads3", "cpc", "police", "mumbai", "guns", "lean"]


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


def find(lobby, name="Rani", size=4, now=0.0, caps=CAPS, ip="1.1.1.1"):
    conn = FakeConn()
    room, player = lobby.find({"t": "find", "size": size, "name": name, "livery": "pink", "v": PROTOCOL, "caps": caps}, conn, ip, now)
    return room, player, conn


def run(lobby, start, end, step=250.0):
    t = start
    while t <= end:
        lobby.tick(t)
        t += step
    return t


def fill_and_start(lobby, room, now=0.0):
    """Tick until the race is prepared (every seat taken, the moment to see who is in)."""
    t = now
    while room.phase == "lobby" and t < now + PUBLIC_WAIT_MS + 20_000:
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


# ------------------------------------------------------------------ finding
def test_a_room_whose_people_have_all_dropped_out_takes_nobody_new_and_frees_their_seats_soon():
    lobby = Lobby()
    old, a, _ = find(lobby, "A", 4)
    old.disconnect(a, 1000)  # (closed the tab: the seat is held a while)
    fresh, b, _ = find(lobby, "B", 4, now=2000)
    assert fresh is not old
    _, c, _ = find(lobby, "C", 4, now=3000)
    assert c.pid in fresh.players  # (with the one who is here, not with a held seat)
    lobby.tick(1000 + rooms_mod.PUBLIC_OFFLINE_MS + 500)
    assert old.pin not in lobby.rooms


def test_a_search_opens_a_public_room_with_no_pin_to_type_and_no_host():
    lobby = Lobby()
    room, player, conn = find(lobby)
    assert room.public and room.pin.startswith("Q") and not room.pin.isdigit()
    w = conn.last("welcome")
    assert w["room"]["public"] is True and w["room"]["max"] == 4 and w["room"]["host"] == ""
    assert w["room"]["deadline"] == pytest.approx(PUBLIC_WAIT_MS, abs=1)
    assert "public" in w["features"] and "lean" in w["features"]
    with pytest.raises(GameError) as e:
        lobby.join({"t": "join", "pin": room.pin, "name": "x", "v": PROTOCOL}, FakeConn(), "2.2.2.2", 0)
    assert e.value.code == "not_found"  # (only ever found by searching)


def test_people_asking_for_the_same_race_meet_and_others_do_not():
    lobby = Lobby()
    a, _, _ = find(lobby, "A", 4)
    b, _, _ = find(lobby, "B", 4, now=1000)
    c, _, _ = find(lobby, "C", 6, now=1000)
    d, _, _ = find(lobby, "D", 4, now=1000, caps=["delhi"])  # an older build
    assert a is b and a is not c and a is not d and c is not d
    assert [p.name for p in a.players.values()] == ["A", "B"]


def test_bad_sizes_and_names_strangers_should_not_see():
    lobby = Lobby()
    with pytest.raises(GameError):
        find(lobby, size=9)
    with pytest.raises(GameError):
        find(lobby, size=1)
    room, player, _ = find(lobby, name="fuck you")
    assert "fuck" not in player.name.lower() and player.name


def test_searches_are_limited_per_address():
    lobby = Lobby()
    for i in range(rooms_mod.MAX_FINDS):
        find(lobby, f"P{i}", 2 + i % 7, now=float(i))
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


# --------------------------------------------------------------------- bots
def test_bots_sit_down_one_by_one_and_look_like_everybody_else():
    lobby = Lobby()
    room, player, conn = find(lobby, size=6)
    run(lobby, 250, BOT_FIRST_MS - 250)
    assert len(room.players) == 1  # (people get the first seats)
    seen = []
    t = BOT_FIRST_MS
    while len(room.players) < 6 and t < PUBLIC_WAIT_MS + 5000:
        lobby.tick(t)
        seen.append((t, len(room.players)))
        t += 250
    counts = sorted({n for _, n in seen})
    assert counts[-1] == 6 and len(counts) >= 4  # (arriving over time, not all at once)
    assert t <= PUBLIC_WAIT_MS + 4000
    # nothing a player is sent marks a bot out
    snap = conn.last("room")["room"]
    assert len(snap["players"]) == 6
    for p in snap["players"]:
        assert set(p) == {"pid", "name", "livery", "online", "inRace", "voice", "mic", "color"}
        assert p["online"] is True
    assert len({p["name"].lower() for p in snap["players"]}) == 6
    assert "bot" not in json.dumps(conn.sent).lower()


def test_once_every_seat_is_taken_the_race_is_on_with_the_bots_in_it():
    lobby = Lobby()
    room, player, conn = find(lobby, size=4)
    t = fill_and_start(lobby, room)
    prep = conn.last("prepare")
    assert len(prep["grid"]) == 4 and player.pid in prep["grid"]
    assert all(set(p) == {"pid", "name", "livery"} for p in prep["players"])
    assert prep["laps"] == 3 and prep["time"] in ("morning", "sunset", "night") and prep["weather"] in ("clear", "rain")
    # the one person here drives all three, and is told so (only them)
    owned = conn.last("bots")
    assert owned["race"] == room.race_id and len(owned["own"]) == 3
    assert {b["pid"] for b in owned["own"]} == {p.pid for p in room.bots()}
    assert all(b["skill"] in ("easy", "normal", "hard") for b in owned["own"])
    # it doesn't wait for bots to load
    room.handle(player, {"t": "loaded", "race": room.race_id}, t)
    assert room.phase == "racing"


def test_a_person_takes_a_bots_seat_when_the_room_is_full_of_them():
    lobby = Lobby()
    room, a, ca = find(lobby, "A", size=3)
    t = BOT_FIRST_MS
    while len(room.players) < 3:
        lobby.tick(t)
        t += 250
    assert room.phase == "lobby" and room.start_at
    last_bot = max(room.bots(), key=lambda b: b.joined)
    room2, b, cb = find(lobby, "B", size=3, now=t)
    assert room2 is room and b.pid in room.players and last_bot.pid not in room.players
    assert ca.last("left")["p"] == last_bot.pid


def test_a_full_room_of_bots_still_takes_the_next_person_until_the_race_is_prepared():
    lobby = Lobby()
    room, a, ca = find(lobby, "A", size=2)
    t = BOT_FIRST_MS
    while len(room.players) < 2:
        lobby.tick(t)
        t += 250
    assert room.start_at  # (full: a moment to see who is in)
    room2, b, _ = find(lobby, "B", size=2, now=t)
    assert room2 is room and not room.bots() and len(room.humans()) == 2


def test_each_person_drives_some_of_the_bots_and_hears_of_them_alone():
    lobby = Lobby()
    room, a, ca = find(lobby, "A", size=6)
    _, b, cb = find(lobby, "B", size=6, now=10)
    fill_and_start(lobby, room)
    own_a = {x["pid"] for x in ca.last("bots")["own"]}
    own_b = {x["pid"] for x in cb.last("bots")["own"]}
    assert len(own_a) == len(own_b) == 2 and not own_a & own_b
    assert {bt.pid for bt in room.bots()} == own_a | own_b


# ----------------------------------------------------------------- racing
def start_two(size=4):
    lobby = Lobby()
    room, a, ca = find(lobby, "A", size=size)
    _, b, cb = find(lobby, "B", size=size, now=10)
    t = fill_and_start(lobby, room)
    go = load_all(room, [(a, ca), (b, cb)], t)
    return lobby, room, (a, ca), (b, cb), go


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
    lobby = Lobby()
    old = ["delhi", "roads2", "roads3", "cpc", "police", "mumbai", "guns"]
    room, a, ca = find(lobby, "A", size=2, caps=old)
    _, b, cb = find(lobby, "B", size=2, caps=old, now=10)
    t = fill_and_start(lobby, room)
    go = load_all(room, [(a, ca), (b, cb)], t)
    room.handle(a, {"t": "s", "d": pose(1, 1)}, go + 100)
    assert cb.last("s") == {"t": "s", "p": a.pid, "d": pose(1, 1)} and not cb.of("S")


def test_lean_poses_thin_out_with_distance_and_after_the_finish():
    lobby, room, (a, ca), (b, cb), go = start_two(size=2)
    t = go + 100
    room.handle(b, {"t": "s", "d": pose(0, 0)}, t)
    # far apart: one in EVERY_FAR
    cb.sent.clear()
    for k in range(24):
        room.handle(a, {"t": "s", "d": pose(400, 0, t=k)}, t + k * 50)
    far = sum(len(m["b"]) for m in cb.of("S"))
    assert far <= 24 // EVERY_FAR + 1
    # up close: every one
    cb.sent.clear()
    for k in range(24):
        room.handle(a, {"t": "s", "d": pose(10, 0, t=k)}, t + 2000 + k * 50)
    assert sum(len(m["b"]) for m in cb.of("S")) == 24


def test_poses_wait_a_moment_for_each_other_when_several_stream():
    held = []
    rooms_mod.schedule = lambda delay, fn: held.append((delay, fn))
    lobby = Lobby()
    room, a, ca = find(lobby, "A", size=3)
    _, b, cb = find(lobby, "B", size=3, now=5)
    _, c, cc = find(lobby, "C", size=3, now=6)
    t = fill_and_start(lobby, room)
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
    t = go + 3 * 15_000 + 1000
    # a hit on the bot goes to the browser driving it, with the bot named
    room.handle(b, {"t": "gun", "d": [t, 2, 5, 1, 0, 0, 0], "to": bot.pid}, t)
    assert ca.last("gun") == {"t": "gun", "p": b.pid, "to": bot.pid, "d": [t, 2, 5, 1, 0, 0, 0]}
    # the bot's own fire and wreck, sent as the bot
    room.handle(a, {"t": "gun", "as": bot.pid, "d": [t, 1, 0, 3, 1, 2, 3]}, t)
    assert cb.last("gun")["p"] == bot.pid
    crash = [t] + [0.0] * 13 + [10.0]
    room.handle(a, {"t": "crash", "as": bot.pid, "p": bot.pid, "d": crash}, t)
    assert cb.last("crash")["by"] == bot.pid and cb.last("crash")["p"] == bot.pid
    # …and nobody else may speak for it
    ca.sent.clear()
    room.handle(b, {"t": "gun", "as": bot.pid, "d": [t, 1, 0, 3, 1, 2, 3]}, t + 100)
    room.handle(b, {"t": "finish", "as": bot.pid, "race": room.race_id, "time": (t - go) / 1000}, t + 100)
    assert not ca.of("gun") and not ca.of("fin") and bot.status == "racing"
    room.handle(a, {"t": "finish", "as": bot.pid, "race": room.race_id, "time": (t - go) / 1000}, t)
    assert bot.status == "finished"
    assert cb.last("fin")["p"] == bot.pid


def test_a_leaving_driver_hands_their_bots_to_someone_still_racing():
    lobby, room, (a, ca), (b, cb), go = start_two(size=6)
    mine = {x["pid"] for x in ca.last("bots")["own"]}
    t = go + 1000
    room.handle(b, {"t": "s", "d": pose(1, 1)}, t - 100)  # (B streaming, as a racer does)
    room.remove(a, t)
    own_b = {x["pid"] for x in cb.last("bots")["own"]}
    assert mine <= own_b and len(own_b) == 4


def test_a_driver_gone_quiet_loses_their_bots():
    lobby, room, (a, ca), (b, cb), go = start_two(size=4)
    mine = {x["pid"] for x in ca.last("bots")["own"]}
    t = go + 100
    room.handle(a, {"t": "s", "d": pose(1, 1)}, t)
    room.handle(b, {"t": "s", "d": pose(1, 1)}, t)
    # A goes quiet (a phone put away); B keeps streaming
    for k in range(1, 16):
        room.handle(b, {"t": "s", "d": pose(1, 1)}, t + k * 250)
        lobby.tick(t + k * 250)
    assert ca.last("bots")["own"] == []
    assert mine <= {x["pid"] for x in cb.last("bots")["own"]}
    assert (t + 15 * 250) - t > BOT_STALL_MS


def test_a_driver_back_from_a_dropped_connection_hears_which_bots_it_drives_now():
    lobby, room, (a, ca), (b, cb), go = start_two(size=4)
    t = go + 100
    room.handle(a, {"t": "s", "d": pose(1, 1)}, t)
    room.handle(b, {"t": "s", "d": pose(1, 1)}, t)
    room.disconnect(a, t + 50)
    for k in range(1, 6):
        room.handle(b, {"t": "s", "d": pose(1, 1)}, t + k * 250)
        lobby.tick(t + k * 250)
    assert len(cb.last("bots")["own"]) == 2  # (B took A's on)
    ca2 = FakeConn()
    lobby.resume({"t": "resume", "pin": room.pin, "pid": a.pid, "token": a.token, "v": PROTOCOL}, ca2, "1.1.1.1", t + 2000)
    assert ca2.last("bots") == {"t": "bots", "race": room.race_id, "own": []}


def test_after_the_race_the_room_stays_together_and_the_next_one_starts_by_itself():
    lobby, room, (a, ca), (b, cb), go = start_two(size=4)
    t = go + 3 * 15_000 + 2000
    for p in (a, b):
        room.handle(p, {"t": "finish", "race": room.race_id, "time": (t - go) / 1000}, t)
    for x in ca.last("bots")["own"] + cb.last("bots")["own"]:
        driver = a if x in ca.last("bots")["own"] else b
        room.handle(driver, {"t": "finish", "as": x["pid"], "race": room.race_id, "time": (t - go) / 1000}, t)
    assert room.phase == "lobby" and ca.last("results")["final"]
    assert len(ca.last("results")["rows"]) == 4
    assert room.deadline == pytest.approx(t + PUBLIC_NEXT_MS)
    first = room.race_id
    end = fill_and_start(lobby, room, t)
    assert room.race_id == first + 1 and end <= t + PUBLIC_NEXT_MS + 8000
    assert len(cb.last("prepare")["grid"]) == 4


def test_a_bot_getting_up_from_a_full_room_between_races_is_replaced_and_the_race_still_starts():
    lobby, room, (a, ca), (b, cb), go = start_two(size=4)
    t = go + 3 * 15_000 + 2000
    for p in (a, b):
        room.handle(p, {"t": "finish", "race": room.race_id, "time": (t - go) / 1000}, t)
    for x in ca.last("bots")["own"] + cb.last("bots")["own"]:
        driver = a if x in ca.last("bots")["own"] else b
        room.handle(driver, {"t": "finish", "as": x["pid"], "race": room.race_id, "time": (t - go) / 1000}, t)
    assert room.phase == "lobby" and len(room.players) == 4
    leaving = room.bots()[0]
    room.remove(leaving, t + 100)  # (as BOT_LEAVE makes one do, with every seat taken)
    first = room.race_id
    fill_and_start(lobby, room, t + 100)
    assert room.race_id == first + 1 and len(room.race["racers"]) == 4


def test_the_last_person_leaving_takes_the_bots_and_the_room_with_them():
    lobby = Lobby()
    room, a, ca = find(lobby, size=4)
    run(lobby, 250, 12_000)
    assert room.bots()
    room.remove(a, 12_000)
    lobby.tick(12_250)
    assert room.pin not in lobby.rooms


def test_strangers_can_type_through_the_filter_but_have_no_voice():
    lobby = Lobby()
    room, a, ca = find(lobby, "A")
    _, b, cb = find(lobby, "B", now=5)
    room.handle(a, {"t": "chat", "k": "t", "x": "fuck yeah", "c": 1}, 10)
    assert cb.last("chat")["x"] == "**** yeah"
    room.handle(a, {"t": "chat", "k": "q", "i": 0, "c": 2}, 20)
    assert cb.last("chat")["i"] == 0
    room.handle(a, {"t": "voice", "on": True, "mic": True}, 30)
    assert a.voice is False


def test_every_bot_has_a_character_of_its_own_and_its_driver_is_told():
    lobby = Lobby()
    room, a, ca = find(lobby, "A", size=8)
    fill_and_start(lobby, room)
    personas = [b.persona for b in room.bots()]
    assert len(set(personas)) == 7 and all(p in rooms_mod.bots.PERSONAS for p in personas)
    own = ca.last("bots")["own"]
    assert {x["persona"] for x in own} == set(personas)
    pro = next((b for b in room.bots() if b.persona == "pro"), None)
    if pro is not None:
        assert pro.skill == "hard"
    # …and nothing anyone else is sent says so
    assert "persona" not in json.dumps([m for m in ca.sent if m["t"] != "bots"])


def test_bots_say_a_word_now_and_then_as_people_do():
    random.seed(3)
    lobby = Lobby()
    room, a, ca = find(lobby, "A", size=8)
    t = fill_and_start(lobby, room)
    room.handle(a, {"t": "loaded", "race": room.race_id}, t)
    go = room.race["go_at"]
    run(lobby, t + 250, go + 6000)
    lines = [m for m in ca.of("chat") if m["p"] in {b.pid for b in room.bots()}]
    assert lines and all(m["k"] in ("q", "e") and "x" not in m for m in lines)
    # the operator's view marks them
    chat = lobby.recent_chat(go + 6000)[0]["chat"]
    assert all(item.get("bot") for item in chat)


def test_a_driver_can_send_its_bots_quick_chat_and_police_but_never_typing():
    lobby, room, (a, ca), (b, cb), go = start_two(size=4)
    bot = room.players[ca.last("bots")["own"][0]["pid"]]
    t = go + 1000
    cb.sent.clear()
    room.handle(a, {"t": "chat", "k": "e", "i": 0, "as": bot.pid}, t)
    assert cb.last("chat")["p"] == bot.pid and cb.last("chat")["i"] == 0
    room.handle(a, {"t": "chat", "k": "t", "x": "hi", "as": bot.pid}, t + 10)
    assert len(cb.of("chat")) == 1  # (typed, as a bot: not passed on)
    unit = [1, 0, 10.0, 0.5, 20.0, 0.1, 5.0, 5.0, 0.0, 0.0, 1]
    room.handle(a, {"t": "cops", "d": [t, 1, *unit], "as": bot.pid}, t + 20)
    assert cb.last("cops")["p"] == bot.pid
    assert not ca.of("cops")  # (its driver runs them: nothing back)
    ca.sent.clear()
    room.handle(b, {"t": "cops", "d": [t, 1, *unit], "as": bot.pid}, t + 200)
    assert not ca.of("cops")  # (not B's bot to speak for)


def test_the_operator_sees_the_bots_and_health_counts_only_people():
    lobby = Lobby()
    room, a, ca = find(lobby, "A", size=4)
    fill_and_start(lobby, room)
    assert lobby.stats()["players"] == 1
    [pub] = lobby.public_rooms(30_000)
    assert pub["people"] == 1 and pub["bots"] == 3 and pub["size"] == 4
    assert sorted(s["bot"] for s in pub["seats"]) == [False, True, True, True]
    assert all(s.get("driver") == "A" for s in pub["seats"] if s["bot"])
    assert room.pin not in json.dumps(pub)


def test_over_the_lid_a_search_races_on_its_own_with_bots():
    lobby = Lobby()
    lobby.public_max = 2
    room, a, _ = find(lobby, "A", size=4)
    room2, b, _ = find(lobby, "B", size=4, now=5)
    assert room2 is room
    room3, c, _ = find(lobby, "C", size=4, now=6)
    assert room3 is not room
    room4, d, _ = find(lobby, "D", size=4, now=7)
    assert room4 is not room and room4 is not room3  # (still over: one each, nothing to carry)


def test_a_race_whose_people_are_all_gone_ends_without_waiting_for_bots():
    lobby, room, (a, ca), (b, cb), go = start_two(size=4)
    t = go + 5000
    room.handle(a, {"t": "retire"}, t)
    room.handle(b, {"t": "retire"}, t + 10)
    lobby.tick(t + 300)
    assert room.phase == "lobby"
    assert all(r["status"] in ("dnf",) for r in ca.last("results")["rows"])


def test_countdown_uses_the_usual_go():
    lobby, room, (a, ca), (b, cb), go = start_two(size=2)
    assert ca.last("go")["at"] == pytest.approx(go) and go - COUNTDOWN_MS >= 0


def test_a_page_reloaded_into_its_seat_with_a_lean_build_gets_packed_poses():
    lobby = Lobby()
    old = ["delhi", "roads2", "roads3", "cpc", "police", "mumbai", "guns"]
    room, a = lobby.create({"t": "create", "name": "A", "v": PROTOCOL, "caps": old}, FakeConn(), "1.1.1.1", 0)
    assert not a.lean
    lobby.resume({"t": "resume", "pin": room.pin, "pid": a.pid, "token": a.token, "v": PROTOCOL, "caps": CAPS}, FakeConn(), "1.1.1.1", 10)
    assert a.lean
