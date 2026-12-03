"""Blocking and reporting players (moderation.py and its part of rooms.py)."""

import json

import pytest

from app import bots
from app import rooms as rooms_mod
from app.moderation import KEY_CHARS, MAX_BLOCKS, REPORT_GONE_MS, REPORT_LINES, Reports, block_key, clean_keys, device_hash
from app.rooms import FEATURES, PROTOCOL, Lobby, seat_of
from test_public import CAPS, finish, drive, start_two
from test_rooms import FakeConn

DEV = {name: f"{name}-device-id-0123456789abc" for name in ("aman", "rohit", "priya", "neha", "kabir")}


@pytest.fixture(autouse=True)
def sink():
    """Every report the rooms hand to the operator, in order."""
    got = []
    rooms_mod.report_sink = got.append
    yield got
    rooms_mod.report_sink = None


def room_of(*names, now=0.0):
    """A friends' room with these players (each on their own device), and their connections."""
    lobby = Lobby()
    conns = {n: FakeConn() for n in names}
    room, first = lobby.create({"t": "create", "name": names[0], "v": PROTOCOL, "dev": DEV[names[0]]}, conns[names[0]], "9.9.9.9", now)
    players = {names[0]: first}
    for n in names[1:]:
        _, p = lobby.join({"t": "join", "pin": room.pin, "name": n, "v": PROTOCOL, "dev": DEV[n]}, conns[n], f"1.2.3.{len(players)}", now)
        players[n] = p
    return lobby, room, players, conns


def say(room, p, text, now=10.0):
    room.handle(p, {"t": "chat", "k": "t", "x": text}, now)


def test_the_server_says_it_can_block_and_report():
    assert "report" in FEATURES
    _, _, _, conns = room_of("aman")
    assert "report" in conns["aman"].last("welcome")["features"]


def test_a_device_is_known_by_a_hash_that_nobody_is_ever_sent():
    lobby, room, p, conns = room_of("aman", "rohit")
    assert p["aman"].dev == device_hash(DEV["aman"]) and DEV["aman"] not in p["aman"].dev
    room.handle(p["aman"], {"t": "block", "p": p["rohit"].pid}, 20)
    room.handle(p["aman"], {"t": "report", "p": p["rohit"].pid, "r": "abuse"}, 30)
    for c in conns.values():
        text = json.dumps(c.sent)
        assert DEV["aman"] not in text and DEV["rohit"] not in text
        assert p["aman"].dev not in text and p["rohit"].dev not in text
    # (a build that sends none, or junk, still gets one of its own: random)
    assert device_hash(None) != device_hash(None) and device_hash("short") != device_hash("short")
    assert len(device_hash("x" * 70)) == 24


def test_blocking_someone_answers_with_a_key_for_the_browser_to_keep():
    _, room, p, conns = room_of("aman", "rohit", "priya")
    room.handle(p["aman"], {"t": "block", "p": p["rohit"].pid}, 20)
    m = conns["aman"].last("blocked")
    assert m == {"t": "blocked", "pids": [p["rohit"].pid], "p": p["rohit"].pid, "k": block_key(p["aman"].dev, p["rohit"].dev), "on": True}
    assert len(m["k"]) == KEY_CHARS
    # (nobody else hears of it, Rohit least of all)
    assert conns["rohit"].of("blocked") == [] and conns["priya"].of("blocked") == []
    # unblocking: the same key, to forget
    room.handle(p["aman"], {"t": "block", "p": p["rohit"].pid, "on": False}, 30)
    assert conns["aman"].last("blocked") == {"t": "blocked", "pids": [], "p": p["rohit"].pid, "k": m["k"], "on": False}
    # (yourself, nobody, or junk: nothing)
    n = len(conns["aman"].sent)
    for bad in (p["aman"].pid, "p99", None, 5, ["p2"]):
        room.handle(p["aman"], {"t": "block", "p": bad}, 40)
    assert len(conns["aman"].sent) == n


def test_a_block_comes_back_in_any_room_the_two_meet_again():
    lobby, room, p, conns = room_of("aman", "rohit", "priya")
    room.handle(p["aman"], {"t": "block", "p": p["rohit"].pid}, 20)
    key = conns["aman"].last("blocked")["k"]
    # another day, another room: Rohit (same device, another name) and Priya
    lobby2, room2, q, conns2 = room_of("priya", "rohit", "aman", now=1e6)
    room2.handle(q["aman"], {"t": "blocks", "k": [key]}, 1e6 + 10)
    assert conns2["aman"].last("blocked") == {"t": "blocked", "pids": [q["rohit"].pid]}
    # the key is Aman's alone: on anyone else's device it matches nobody
    room2.handle(q["priya"], {"t": "blocks", "k": [key]}, 1e6 + 20)
    assert conns2["priya"].last("blocked") == {"t": "blocked", "pids": []}


def test_someone_blocked_coming_in_later_or_leaving_is_told_to_the_blocker():
    lobby, room, p, conns = room_of("aman", "rohit")
    room.handle(p["aman"], {"t": "block", "p": p["rohit"].pid}, 20)
    key = conns["aman"].last("blocked")["k"]
    # Aman in a new room first, with the key; Rohit walks in afterwards
    lobby2 = Lobby()
    ca, cr = FakeConn(), FakeConn()
    room2, a = lobby2.create({"t": "create", "name": "Aman", "v": PROTOCOL, "dev": DEV["aman"]}, ca, "9.9.9.9", 100)
    room2.handle(a, {"t": "blocks", "k": [key]}, 110)
    assert ca.last("blocked") == {"t": "blocked", "pids": []}
    _, r = lobby2.join({"t": "join", "pin": room2.pin, "name": "Rohit", "v": PROTOCOL, "dev": DEV["rohit"]}, cr, "1.1.1.1", 120)
    assert ca.last("blocked") == {"t": "blocked", "pids": [r.pid]}
    room2.remove(r, 130)
    assert ca.last("blocked") == {"t": "blocked", "pids": []}


def test_block_keys_are_checked_and_kept_to_a_hundred():
    keys = [block_key("a", f"b{i}") for i in range(MAX_BLOCKS + 30)]
    kept = clean_keys(keys + ["bad key!!!!!", 7, None, "x" * KEY_CHARS * 2])
    assert list(kept) == keys[-MAX_BLOCKS:]
    assert clean_keys("nope") == {} and clean_keys(None) == {}
    # (a whole list of them still fits one message under the socket's limit)
    assert len(json.dumps({"t": "blocks", "k": keys[:MAX_BLOCKS]}, separators=(",", ":")).encode()) < 2048


def test_blocks_go_with_someone_moving_on_to_the_next_play_online_race():
    lobby, room, (a, ca), (b, cb), go = start_two(bots=0)
    room.handle(a, {"t": "block", "p": b.pid}, go + 100)
    t = go + 2 * 15_000 + 2000
    drive(lobby, room, b, go, (t - go) / 1000)
    finish(room, a, go, t)
    into, seat = lobby.next_race(room, a, "1.1.1.1", t + 1000)
    assert seat.block_keys == a.block_keys and seat.dev == a.dev
    finish(room, b, go, t + 4000)
    lobby.tick(t + 4250)  # (the two rooms come together: B walks into A's)
    home, a2 = seat_of(into, seat)
    b2 = next(p for p in home.humans() if p.name == "B")
    assert ca.last("blocked")["pids"] == [b2.pid]


def test_a_report_sends_what_they_said_lately_to_the_operator_once(sink):
    _, room, p, conns = room_of("aman", "rohit", "priya")
    say(room, p["rohit"], "you b3nch0d", 10)
    room.handle(p["rohit"], {"t": "chat", "k": "q", "i": 1}, 11)
    say(room, p["priya"], "gg", 12)
    room.handle(p["aman"], {"t": "report", "p": p["rohit"].pid, "r": "abuse"}, 2000)
    assert conns["aman"].last("reported") == {"t": "reported", "p": p["rohit"].pid, "ok": True}
    [r] = sink
    assert r["reason"] == "abuse" and r["room"] == room.serial and r["public"] is False
    assert r["reporter"] == {"name": "aman", "dev": p["aman"].dev[:10]}
    assert r["reported"] == {"name": "rohit", "dev": p["rohit"].dev[:10], "bot": False, "left": False}
    # only Rohit's lines, as typed and as the others saw them
    assert r["lines"] == [{"k": "t", "ago": 2, "x": "you *******", "said": "you b3nch0d"}, {"k": "q", "ago": 2, "i": 1}]
    assert r["reports"] == 1 and r["action"] == ""
    # the same device again (with another reason): no second report
    room.handle(p["aman"], {"t": "report", "p": p["rohit"].pid, "r": "spam"}, 3000)
    assert len(sink) == 1 and conns["aman"].last("reported")["ok"] is True
    # an unknown reason counts as "other"
    room.handle(p["priya"], {"t": "report", "p": p["aman"].pid, "r": "<script>"}, 3100)
    assert sink[-1]["reason"] == "other"


def test_a_report_takes_only_the_latest_lines(sink):
    _, room, p, _ = room_of("aman", "rohit")
    for i in range(REPORT_LINES + 5):
        room.handle(p["rohit"], {"t": "chat", "k": "e", "i": 0}, 10 + i * 2000)
    room.handle(p["aman"], {"t": "report", "p": p["rohit"].pid, "r": "spam"}, 99_000)
    assert len(sink[0]["lines"]) == REPORT_LINES


def test_two_devices_reporting_someone_switch_their_typed_chat_off(sink):
    _, room, p, conns = room_of("aman", "rohit", "priya")
    room.handle(p["aman"], {"t": "report", "p": p["rohit"].pid, "r": "abuse"}, 100)
    say(room, p["rohit"], "still talking", 200)
    assert [m["x"] for m in conns["priya"].of("chat")] == ["still talking"]
    room.handle(p["priya"], {"t": "report", "p": p["rohit"].pid, "r": "sexual"}, 300)
    assert conns["rohit"].last("chatoff") == {"t": "chatoff"}
    assert sink[-1]["reports"] == 2 and sink[-1]["action"] == "chat off"
    room.handle(p["rohit"], {"t": "chat", "k": "t", "x": "and more", "c": 5}, 400)
    assert conns["rohit"].last("chatno") == {"t": "chatno", "c": 5, "why": "off"}
    assert len(conns["priya"].of("chat")) == 1
    # quick chat and emoji still go (nobody can be abusive with them)
    room.handle(p["rohit"], {"t": "chat", "k": "q", "i": 6}, 500)
    assert conns["priya"].last("chat")["i"] == 6
    # one device reporting twice is still one
    _, room2, q, conns2 = room_of("aman", "rohit")
    for t in (100, 200, 300):
        room2.handle(q["aman"], {"t": "report", "p": q["rohit"].pid, "r": "abuse"}, t)
    assert conns2["rohit"].of("chatoff") == []


def test_a_name_two_devices_report_becomes_one_of_the_games_own(sink):
    _, room, p, conns = room_of("aman", "rohit", "priya")
    p["rohit"].name = "Bad Name"
    room.handle(p["aman"], {"t": "report", "p": p["rohit"].pid, "r": "name"}, 100)
    assert p["rohit"].name == "Bad Name"
    room.handle(p["priya"], {"t": "report", "p": p["rohit"].pid, "r": "name"}, 200)
    assert p["rohit"].name in bots.NAMES
    seen = {x["pid"]: x["name"] for x in conns["aman"].last("room")["room"]["players"]}
    assert seen[p["rohit"].pid] == p["rohit"].name
    assert sink[-1]["reported"]["name"] == "Bad Name" and "renamed from Bad Name" in sink[-1]["action"]


def test_someone_who_has_just_left_can_still_be_reported_and_blocked(sink):
    lobby, room, p, conns = room_of("aman", "rohit")
    say(room, p["rohit"], "bye losers", 10)
    room.remove(p["rohit"], 20)
    room.handle(p["aman"], {"t": "report", "p": p["rohit"].pid, "r": "abuse"}, 1000)
    assert sink[-1]["reported"]["left"] is True and sink[-1]["lines"][0]["x"] == "bye losers"
    room.handle(p["aman"], {"t": "block", "p": p["rohit"].pid}, 1100)
    assert conns["aman"].last("blocked")["k"] == block_key(p["aman"].dev, p["rohit"].dev)
    # …for ten minutes
    room.tick(20 + REPORT_GONE_MS + 1)
    room.handle(p["aman"], {"t": "report", "p": p["rohit"].pid, "r": "spam"}, 20 + REPORT_GONE_MS + 2)
    assert len(sink) == 1


def test_reports_are_limited_per_player(sink):
    _, room, p, conns = room_of("aman", "rohit", "priya", "neha", "kabir")
    for name in ("rohit", "priya", "neha"):
        room.handle(p["aman"], {"t": "report", "p": p[name].pid, "r": "spam"}, 100)
    room.handle(p["aman"], {"t": "report", "p": p["kabir"].pid, "r": "spam"}, 100)
    assert conns["aman"].last("reported") == {"t": "reported", "p": p["kabir"].pid, "ok": False, "why": "slow"}
    assert len(sink) == 3


def test_a_bot_reported_goes_to_the_operator_marked_and_is_never_acted_on(sink):
    lobby, room, (a, ca), (b, cb), go = start_two(bots=1)
    bot = room.bots()[0]
    room.handle(a, {"t": "report", "p": bot.pid, "r": "name"}, go + 10)
    room.handle(b, {"t": "report", "p": bot.pid, "r": "name"}, go + 20)
    assert [r["reported"]["bot"] for r in sink] == [True, True]
    assert not bot.chat_off and bot.name in bots.NAMES
    # (and its answer to the reporter is a person's: nothing tells them it was a bot)
    assert ca.last("reported") == {"t": "reported", "p": bot.pid, "ok": True}


def test_a_reloaded_page_hands_its_keys_back_and_hears_who_is_blocked_again():
    lobby, room, p, conns = room_of("aman", "rohit")
    room.handle(p["aman"], {"t": "block", "p": p["rohit"].pid}, 20)
    key = conns["aman"].last("blocked")["k"]
    fresh = FakeConn()
    a = p["aman"]
    lobby.resume({"t": "resume", "pin": room.pin, "pid": a.pid, "token": a.token, "v": PROTOCOL}, fresh, "9.9.9.9", 30)
    room.handle(a, {"t": "blocks", "k": [key]}, 40)
    assert fresh.last("blocked") == {"t": "blocked", "pids": [p["rohit"].pid]}


def test_reports_are_kept_for_the_operator_and_sent_on_with_a_key():
    posted = []

    class Recording(Reports):
        def post(self, report):
            posted.append(report)
            return len(posted) == 1

    off = Recording()  # (no key: memory only)
    off.add({"at": 1000, "reason": "spam"})
    assert posted == [] and off.recent[0]["forwarded"] is None and not off.forwarding
    on = Recording("https://example.test/api/reports", "k" * 20)
    on.add({"at": 1000, "reason": "abuse"})
    on.add({"at": 2000, "reason": "name"})
    assert [r["reason"] for r in posted] == ["abuse", "name"]
    assert [r["forwarded"] for r in on.recent] == [True, False]
    assert (on.count, on.sent, on.failed) == (2, 1, 1)
    assert [r["reason"] for r in on.for_admin(5000)] == ["name", "abuse"] and on.for_admin(5000)[0]["ago"] == 3


def test_a_short_reports_key_counts_as_none(monkeypatch):
    monkeypatch.setenv("REPORTS_KEY", "short")
    assert not Reports.from_env().forwarding
    monkeypatch.setenv("REPORTS_KEY", "x" * 24)
    r = Reports.from_env()
    assert r.forwarding and r.url == "https://autorush.autos/api/reports"


def test_reports_reach_the_api_as_json_with_the_key(monkeypatch):
    sent = {}

    class Answer:
        status = 201

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def fake_urlopen(req, timeout):
        sent["url"] = req.full_url
        sent["auth"] = req.get_header("Authorization")
        sent["body"] = json.loads(req.data)
        return Answer()

    monkeypatch.setattr("app.moderation.urllib.request.urlopen", fake_urlopen)
    r = Reports("https://autorush.autos/api/reports", "s" * 20)
    assert r.post({"reason": "spam", "lines": []}) is True
    assert sent == {"url": "https://autorush.autos/api/reports", "auth": "Bearer " + "s" * 20, "body": {"reason": "spam", "lines": []}}
