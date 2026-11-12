"""Room logic, driven directly with fake connections and a fake clock."""

import json

import pytest

from app.rooms import (
    COUNTDOWN_MS,
    FINISH_GRACE_MS,
    LOAD_TIMEOUT_MS,
    MAX_PLAYERS,
    OFFLINE_GRACE_MS,
    PROTOCOL,
    GameError,
    Lobby,
    clean_name,
)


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


def make_room(n=3, now=0.0):
    lobby = Lobby()
    conns = [FakeConn() for _ in range(n)]
    room, host = lobby.create({"t": "create", "name": "Aman", "livery": "classic", "v": PROTOCOL}, conns[0], "9.9.9.9", now)
    players = [host]
    for i in range(1, n):
        _, p = lobby.join({"t": "join", "pin": room.pin, "name": f"P{i}", "livery": "mumbai", "v": PROTOCOL}, conns[i], "1.2.3.4", now)
        players.append(p)
    return lobby, room, players, conns


def start_race(room, players, conns, now=1000.0, laps=1):
    room.handle(players[0], {"t": "settings", "laps": laps, "track": "cyber"}, now)
    room.handle(players[0], {"t": "start"}, now)
    race_id = room.race_id
    for p in players:
        room.handle(p, {"t": "loaded", "race": race_id}, now)
    return race_id, room.race["go_at"]


def test_create_gives_a_four_digit_pin_and_a_welcome():
    lobby, room, players, conns = make_room(1)
    assert len(room.pin) == 4 and room.pin.isdigit() and room.pin[0] != "0"
    w = conns[0].last("welcome")
    assert w["pid"] == players[0].pid and w["token"] and w["room"]["host"] == players[0].pid
    assert lobby.rooms[room.pin] is room


def test_join_by_pin_and_everyone_sees_the_new_player():
    lobby, room, players, conns = make_room(3)
    for c in conns:
        m = c.last("room")
        room_now = m["room"] if m else c.last("welcome")["room"]
        assert [p["name"] for p in room_now["players"]] == ["Aman", "P1", "P2"]


def test_wrong_pin_and_version_and_full_room():
    lobby, room, players, conns = make_room(1)
    wrong = "1000" if room.pin != "1000" else "1001"
    with pytest.raises(GameError) as e:
        lobby.join({"t": "join", "pin": wrong, "name": "x", "v": PROTOCOL}, FakeConn(), "9.9.9.9", 0)
    assert e.value.code == "not_found"
    with pytest.raises(GameError) as e:
        lobby.join({"t": "join", "pin": room.pin, "name": "x", "v": PROTOCOL + 1}, FakeConn(), "9.9.9.9", 0)
    assert e.value.code == "version"
    for i in range(MAX_PLAYERS - 1):
        lobby.join({"t": "join", "pin": room.pin, "name": f"n{i}", "v": PROTOCOL}, FakeConn(), "9.9.9.9", 0)
    with pytest.raises(GameError) as e:
        lobby.join({"t": "join", "pin": room.pin, "name": "late", "v": PROTOCOL}, FakeConn(), "9.9.9.9", 0)
    assert e.value.code == "full"


def test_pin_guessing_is_throttled_per_address():
    lobby = Lobby()
    codes = []
    for _ in range(Lobby.MAX_FAILS + 2):
        try:
            lobby.join({"t": "join", "pin": "4321", "name": "x", "v": PROTOCOL}, FakeConn(), "6.6.6.6", 0)
        except GameError as e:
            codes.append(e.code)
    assert codes[: Lobby.MAX_FAILS] == ["not_found"] * Lobby.MAX_FAILS
    assert codes[-1] == "slow_down"
    lobby.tick(Lobby.FAIL_WINDOW_MS + 1)  # a minute later it lets them try again
    with pytest.raises(GameError) as e:
        lobby.join({"t": "join", "pin": "4321", "name": "x", "v": PROTOCOL}, FakeConn(), "6.6.6.6", Lobby.FAIL_WINDOW_MS + 1)
    assert e.value.code == "not_found"


def test_names_are_cleaned_and_made_unique():
    assert clean_name("  Raju\u0000   bhai\n ") == "Raju bhai"
    assert clean_name("Bunty the fastest auto rickshaw") == "Bunty the fastest au"  # 20 characters
    assert clean_name("") == "Racer" and clean_name(None) == "Racer"
    lobby, room, players, conns = make_room(1)
    _, p2 = lobby.join({"t": "join", "pin": room.pin, "name": "aman", "v": PROTOCOL}, FakeConn(), "1.1.1.1", 0)
    assert p2.name == "aman 2"


def test_only_the_host_changes_settings_and_starts():
    lobby, room, players, conns = make_room(2)
    with pytest.raises(GameError) as e:
        room.handle(players[1], {"t": "settings", "laps": 5}, 0)
    assert e.value.code == "not_host"
    room.handle(players[0], {"t": "settings", "laps": 5, "track": "nh48", "time": "night", "weather": "rain"}, 0)
    room.handle(players[0], {"t": "settings", "laps": 7, "track": "moon"}, 0)  # invalid values are ignored
    assert room.settings == {"city": "gurugram", "track": "nh48", "laps": 5, "time": "night", "weather": "rain"}
    assert conns[1].last("room")["room"]["settings"]["laps"] == 5
    with pytest.raises(GameError):
        room.handle(players[1], {"t": "start"}, 0)


def test_cannot_race_alone():
    lobby, room, players, conns = make_room(1)
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "start"}, 0)
    assert e.value.code == "alone"


def test_full_race_flow():
    lobby, room, players, conns = make_room(3)
    room.handle(players[0], {"t": "settings", "laps": 1, "track": "random"}, 0)
    room.handle(players[0], {"t": "start"}, 1000)
    prep = conns[1].last("prepare")
    assert prep["track"] in ("cyber", "nh48", "mahipalpur") and prep["laps"] == 1
    assert sorted(prep["grid"]) == sorted(p.pid for p in players)
    assert room.phase == "loading"
    # the lights wait for everyone to load the track
    room.handle(players[0], {"t": "loaded", "race": prep["race"]}, 1500)
    room.handle(players[1], {"t": "loaded", "race": prep["race"]}, 1600)
    assert not conns[0].of("go")
    room.handle(players[2], {"t": "loaded", "race": prep["race"]}, 2000)
    go = conns[0].last("go")
    assert go["at"] == 2000 + COUNTDOWN_MS and room.phase == "racing"
    go_at = go["at"]

    # poses are relayed to the other racers only, as sent
    d = [go_at + 10, 1.5, 0, 2.5, 0.1, 0, 0, 0, 0, 0, 0, 1, 12.5, 0]
    room.handle(players[1], {"t": "s", "d": d}, go_at + 10)
    assert conns[0].last("s") == {"t": "s", "p": players[1].pid, "d": d}
    assert conns[2].last("s")["p"] == players[1].pid
    assert not conns[1].of("s")
    room.handle(players[1], {"t": "s", "d": ["x"]}, go_at + 20)  # junk is dropped
    room.handle(players[1], {"t": "s", "d": list(range(40))}, go_at + 20)
    assert len(conns[0].of("s")) == 1

    # finishing: times are checked against the server clock
    room.handle(players[2], {"t": "finish", "race": prep["race"], "time": 5.0, "best": 5.0}, go_at + 5000)
    assert players[2].status == "racing"  # a 5 s lap is impossible
    room.handle(players[2], {"t": "finish", "race": prep["race"], "time": 61.2, "best": 61.2}, go_at + 61_300)
    fin = conns[0].last("fin")
    assert fin["p"] == players[2].pid and fin["place"] == 1 and fin["time"] == 61.2
    # a claimed time far from the server clock is replaced by the server's
    room.handle(players[0], {"t": "finish", "race": prep["race"], "time": 20.0, "best": 20.0}, go_at + 64_000)
    assert players[0].finish_time == 64.0 and conns[1].last("fin")["place"] == 2
    partial = conns[1].last("results")
    assert partial["final"] is False and [r["status"] for r in partial["rows"]] == ["finished", "finished", "racing"]

    room.handle(players[1], {"t": "finish", "race": prep["race"], "time": 70.0, "best": 69.0}, go_at + 70_050)
    final = conns[0].last("results")
    assert final["final"] is True
    assert [r["pid"] for r in final["rows"]] == [players[2].pid, players[0].pid, players[1].pid]
    assert [r["place"] for r in final["rows"]] == [1, 2, 3]
    assert room.phase == "lobby" and room.race is None
    assert not any(p.in_race for p in players)


def test_stragglers_do_not_hold_up_the_start_or_the_end():
    lobby, room, players, conns = make_room(3)
    room.handle(players[0], {"t": "start"}, 0)
    room.handle(players[0], {"t": "loaded", "race": room.race_id}, 100)
    room.tick(LOAD_TIMEOUT_MS - 1)
    assert room.phase == "loading"
    room.tick(LOAD_TIMEOUT_MS + 1)
    assert room.phase == "racing"  # the slow loaders start late
    go_at = room.race["go_at"]
    laps = room.race["laps"]
    t = laps * 30.0
    room.handle(players[0], {"t": "finish", "race": room.race_id, "time": t, "best": 30.0}, go_at + t * 1000)
    room.tick(go_at + t * 1000 + FINISH_GRACE_MS - 10)
    assert room.phase == "racing"
    room.tick(go_at + t * 1000 + FINISH_GRACE_MS + 10)
    final = conns[1].last("results")
    assert final["final"] and [r["status"] for r in final["rows"]] == ["finished", "dnf", "dnf"]
    assert room.phase == "lobby"


def test_retire_and_leave_mid_race_end_the_race_when_nobody_is_left_racing():
    lobby, room, players, conns = make_room(3)
    race_id, go_at = start_race(room, players, conns)
    room.handle(players[1], {"t": "retire"}, go_at + 1000)
    assert conns[0].last("left") == {"t": "left", "p": players[1].pid, "reason": "retired"}
    assert room.phase == "racing"
    room.remove(players[2], go_at + 2000)
    assert room.phase == "racing"
    room.handle(players[0], {"t": "finish", "race": race_id, "time": 40.0, "best": 40.0}, go_at + 40_000)
    final = conns[0].last("results")
    assert final["final"] and [(r["pid"], r["status"]) for r in final["rows"]] == [
        (players[0].pid, "finished"),
        (players[1].pid, "dnf"),
        (players[2].pid, "left"),
    ]
    # the retired player went back to the room and sees the final results too
    assert conns[1].last("results")["final"]


def test_host_leaving_hands_the_room_over_and_an_empty_room_is_dropped():
    lobby, room, players, conns = make_room(2)
    room.remove(players[0], 10)
    assert room.host == players[1].pid
    assert conns[1].last("room")["room"]["host"] == players[1].pid
    room.remove(players[1], 20)
    lobby.tick(30)
    assert room.pin not in lobby.rooms


def test_a_dropped_connection_can_resume_its_seat_within_the_grace_period():
    lobby, room, players, conns = make_room(2)
    p1 = players[1]
    room.disconnect(p1, 100)
    assert conns[0].last("room")["room"]["players"][1]["online"] is False
    new = FakeConn()
    with pytest.raises(GameError):
        lobby.resume({"t": "resume", "pin": room.pin, "pid": p1.pid, "token": "nope", "v": PROTOCOL}, new, "1.1.1.1", 200)
    lobby.resume({"t": "resume", "pin": room.pin, "pid": p1.pid, "token": p1.token, "v": PROTOCOL}, new, "1.1.1.1", 300)
    assert p1.online and p1.conn is new and new.last("welcome")["pid"] == p1.pid
    # after the grace period the seat is given up
    room.disconnect(p1, 1000)
    lobby.tick(1000 + OFFLINE_GRACE_MS + 1)
    assert p1.pid not in room.players
    with pytest.raises(GameError) as e:
        lobby.resume({"t": "resume", "pin": room.pin, "pid": p1.pid, "token": p1.token, "v": PROTOCOL}, FakeConn(), "1.1.1.1", 2000)
    assert e.value.code == "gone"


def test_resuming_replaces_the_old_socket():
    lobby, room, players, conns = make_room(2)
    old = conns[1]
    new = FakeConn()
    lobby.resume({"t": "resume", "pin": room.pin, "pid": players[1].pid, "token": players[1].token, "v": PROTOCOL}, new, "1.1.1.1", 5)
    assert old.closed == 4000 and players[1].conn is new


def test_kick():
    lobby, room, players, conns = make_room(3)
    with pytest.raises(GameError):
        room.handle(players[1], {"t": "kick", "pid": players[2].pid}, 0)
    room.handle(players[0], {"t": "kick", "pid": players[2].pid}, 0)
    assert conns[2].last("kicked") and conns[2].closed == 4001
    assert players[2].pid not in room.players
    assert conns[1].last("left") == {"t": "left", "p": players[2].pid, "reason": "kicked"}


def test_joining_mid_race_waits_in_the_room():
    lobby, room, players, conns = make_room(2)
    race_id, go_at = start_race(room, players, conns)
    late_conn = FakeConn()
    _, late = lobby.join({"t": "join", "pin": room.pin, "name": "Late", "v": PROTOCOL}, late_conn, "1.1.1.1", go_at + 100)
    assert late_conn.last("welcome")["room"]["phase"] == "racing" and not late.in_race
    room.handle(players[0], {"t": "s", "d": [1, 2, 3]}, go_at + 200)
    assert not late_conn.of("s")  # spectators don't get the pose stream
    with pytest.raises(GameError):
        room.handle(players[0], {"t": "start"}, go_at + 300)


def test_random_track_bag_never_repeats_back_to_back():
    lobby, room, players, conns = make_room(2)
    seen = []
    for i in range(12):
        now = i * 1e7
        room.handle(players[0], {"t": "start"}, now)  # settings.track is "random"
        seen.append(room.race["track"])
        room.tick(now + LOAD_TIMEOUT_MS + 1)  # nobody loads: start anyway
        room.tick(now + 5e6)  # and time the race out
        assert room.phase == "lobby"
    assert all(a != b for a, b in zip(seen, seen[1:]))
    assert set(seen) == {"cyber", "nh48", "mahipalpur"}


def test_an_offline_host_hands_the_room_over():
    from app.rooms import HOST_AWAY_MS

    lobby, room, players, conns = make_room(3)
    room.disconnect(players[0], 1000)
    room.tick(1000 + HOST_AWAY_MS - 1)
    assert room.host == players[0].pid  # a moment away is fine
    room.tick(1000 + HOST_AWAY_MS + 1)
    assert room.host == players[1].pid
    assert conns[2].last("room")["room"]["host"] == players[1].pid
    # coming back doesn't take it back
    lobby.resume({"t": "resume", "pin": room.pin, "pid": players[0].pid, "token": players[0].token, "v": PROTOCOL}, FakeConn(), "1.1.1.1", 20_000)
    assert room.host == players[1].pid and players[0].online


def test_one_address_cannot_fill_the_server_with_rooms():
    lobby = Lobby()
    msg = {"t": "create", "name": "bot", "v": PROTOCOL}
    for _ in range(Lobby.MAX_CREATES):
        lobby.create(msg, FakeConn(), "6.6.6.6", 0)
    with pytest.raises(GameError) as e:
        lobby.create(msg, FakeConn(), "6.6.6.6", 10)
    assert e.value.code == "slow_down"
    lobby.create(msg, FakeConn(), "7.7.7.7", 10)  # somebody else is unaffected
    # a minute later the rate allows more, up to the cap on open rooms
    t = 0.0
    while sum(1 for r in lobby.rooms.values() if r.owner_ip == "6.6.6.6") < Lobby.MAX_ROOMS_PER_IP:
        t += Lobby.FAIL_WINDOW_MS + 1
        lobby.tick(t)
        for _ in range(min(Lobby.MAX_CREATES, Lobby.MAX_ROOMS_PER_IP - sum(1 for r in lobby.rooms.values() if r.owner_ip == "6.6.6.6"))):
            lobby.create(msg, FakeConn(), "6.6.6.6", t)
    t += Lobby.FAIL_WINDOW_MS + 1
    with pytest.raises(GameError) as e:
        lobby.create(msg, FakeConn(), "6.6.6.6", t)
    assert e.value.code == "slow_down"
    # once one of those rooms closes, the address may open another
    room = next(r for r in lobby.rooms.values() if r.owner_ip == "6.6.6.6")
    room.remove(next(iter(room.players.values())), t)
    lobby.tick(t)
    lobby.create(msg, FakeConn(), "6.6.6.6", t)


def test_a_racer_who_drops_out_stops_holding_up_the_results():
    from app.rooms import RACE_OFFLINE_MS

    lobby, room, players, conns = make_room(2)
    race_id, go_at = start_race(room, players, conns)
    room.disconnect(players[1], go_at + 5_000)  # their phone lost signal
    room.handle(players[0], {"t": "finish", "race": race_id, "time": 40.0, "best": 40.0}, go_at + 40_000)
    assert room.phase == "lobby"  # offline for 35 s already: nobody waits for them
    final = conns[0].last("results")
    assert final["final"] and [r["status"] for r in final["rows"]] == ["finished", "dnf"]
    assert players[1].pid in room.players  # the seat itself is still kept

    # a short blip does not knock anybody out of the race
    room.resume(players[1], FakeConn(), 99_000)  # back online before the next race
    race_id, go_at = start_race(room, players, conns, now=100_000)
    room.disconnect(players[1], go_at + 30_000)
    room.handle(players[0], {"t": "finish", "race": race_id, "time": 35.0, "best": 35.0}, go_at + 35_000)
    assert room.phase == "racing"
    room.tick(go_at + 30_000 + RACE_OFFLINE_MS - 10)
    assert room.phase == "racing"
    room.tick(go_at + 30_000 + RACE_OFFLINE_MS + 10)
    assert room.phase == "lobby"


def test_absurd_pose_numbers_are_not_relayed():
    lobby, room, players, conns = make_room(2)
    race_id, go_at = start_race(room, players, conns)
    before = len(conns[1].of("s"))
    room.handle(players[0], {"t": "s", "d": [go_at, 1.0, 0.0, 2.0, 1e20, 0, 0, 0, 0, 0, 0, 0, 10, 0]}, go_at + 100)
    room.handle(players[0], {"t": "s", "d": [go_at, 1e9, 0.0, 2.0, 0.5, 0, 0, 0, 0, 0, 0, 0, 10, 0]}, go_at + 150)
    assert len(conns[1].of("s")) == before
    room.handle(players[0], {"t": "s", "d": [go_at + 1e12, 1.0, 0.0, 2.0, 0.5, 3, 4, 5, 0.1, 0, 0, 1, 10, 0]}, go_at + 200)
    assert len(conns[1].of("s")) == before + 1  # a big time stamp is fine (server clock, ms)


def crash_msg(victim, at, closing=11.5):
    # [time, COM x y z, quaternion x y z w, velocity x y z, spin x y z, closing speed]
    return {"t": "crash", "p": victim, "d": [at, 10.0, 0.9, -4.0, 0, 0.38, 0, 0.92, 18.0, 4.2, 6.0, 1.9, -0.4, 5.1, closing]}


def test_welcome_lists_the_crash_relay():
    lobby, room, players, conns = make_room(2)
    assert "crash" in conns[0].last("welcome")["features"]
    assert "crash" in conns[1].last("welcome")["features"]


def test_a_racers_own_wreck_is_relayed_too():
    lobby, room, players, conns = make_room(3)
    assert "wreck" in conns[0].last("welcome")["features"]
    race_id, go_at = start_race(room, players, conns)
    t = go_at + 4000
    me = players[0].pid
    room.handle(players[0], crash_msg(me, t), t)  # nose first into a pier
    for c in conns[1:]:
        assert c.last("crash") == {"t": "crash", "p": me, "by": me, "d": crash_msg(me, t)["d"]}
    assert conns[0].last("crash") is None
    room.handle(players[0], crash_msg(me, t + 100), t + 100)  # (no faster than any other crash)
    assert len(conns[1].of("crash")) == 1


def test_a_takedown_is_relayed_to_the_whole_race_but_the_sender():
    lobby, room, players, conns = make_room(3)
    race_id, go_at = start_race(room, players, conns)
    t = go_at + 5000
    room.handle(players[0], crash_msg(players[1].pid, t), t)
    for c in conns[1:]:
        got = c.last("crash")
        assert got == {"t": "crash", "p": players[1].pid, "by": players[0].pid, "d": crash_msg(players[1].pid, t)["d"]}
    assert conns[0].last("crash") is None


def test_takedowns_need_a_race_a_real_victim_and_sane_numbers():
    lobby, room, players, conns = make_room(3)
    victim = players[1].pid
    room.handle(players[0], crash_msg(victim, 10), 10)  # still in the lobby
    race_id, go_at = start_race(room, players, conns)
    t = go_at + 3000
    bad = [
        crash_msg("p99", t),  # nobody
        {"t": "crash", "p": victim, "d": [t, 1, 2]},  # too short
        {"t": "crash", "p": victim, "d": crash_msg(victim, t)["d"] + [1]},  # too long
        {"t": "crash", "p": victim, "d": [t] + ["x"] * 14},  # not numbers
        {"t": "crash", "p": victim, "d": [t, 1e20] + [0] * 13},  # absurd
        {"t": "crash", "p": victim, "d": [t, True] + [0] * 13},  # booleans aren't numbers
        {"t": "crash", "p": 3, "d": crash_msg(victim, t)["d"]},  # pid not a string
    ]
    for i, msg in enumerate(bad):
        room.handle(players[0], msg, t + i * 1000)
    assert all(c.last("crash") is None for c in conns)


def test_takedowns_are_rate_limited_per_racer():
    lobby, room, players, conns = make_room(3)
    race_id, go_at = start_race(room, players, conns)
    t = go_at + 3000
    room.handle(players[0], crash_msg(players[1].pid, t), t)
    room.handle(players[0], crash_msg(players[2].pid, t + 100), t + 100)  # too soon
    assert len(conns[1].of("crash")) == 1
    room.handle(players[0], crash_msg(players[2].pid, t + 500), t + 500)
    assert len(conns[1].of("crash")) == 2
    # a different racer has their own allowance
    room.handle(players[2], crash_msg(players[1].pid, t + 510), t + 510)
    assert len(conns[1].of("crash")) == 3


def test_a_finished_or_retired_racer_cannot_flip_anyone():
    lobby, room, players, conns = make_room(3)
    race_id, go_at = start_race(room, players, conns)
    room.handle(players[0], {"t": "retire"}, go_at + 1000)
    room.handle(players[0], crash_msg(players[1].pid, go_at + 2000), go_at + 2000)
    assert conns[1].last("crash") is None


# ------------------------------------------------------------------ cities
def make_city_room(caps_per_player):
    """A room whose players' builds can race what caps_per_player lists."""
    lobby = Lobby()
    conns = [FakeConn() for _ in caps_per_player]
    room, host = lobby.create({"t": "create", "name": "Aman", "livery": "classic", "v": PROTOCOL, "caps": caps_per_player[0]}, conns[0], "9.9.9.9", 0)
    players = [host]
    for i, caps in enumerate(caps_per_player[1:], 1):
        msg = {"t": "join", "pin": room.pin, "name": f"P{i}", "livery": "mumbai", "v": PROTOCOL}
        if caps is not None:
            msg["caps"] = caps
        players.append(lobby.join(msg, conns[i], "1.2.3.4", 0)[1])
    return lobby, room, players, conns


def test_welcome_lists_cities():
    lobby, room, players, conns = make_room(1)
    assert "cities" in conns[0].last("welcome")["features"]


def test_delhi_random_races_only_delhi_tracks():
    lobby, room, players, conns = make_city_room([["delhi"], ["delhi"]])
    room.handle(players[0], {"t": "settings", "city": "delhi"}, 0)
    assert room.settings["city"] == "delhi" and room.settings["track"] == "random"
    seen = []
    for i in range(12):
        now = i * 1e7
        room.handle(players[0], {"t": "start"}, now)
        seen.append(room.race["track"])
        room.tick(now + LOAD_TIMEOUT_MS + 1)
        room.tick(now + 5e6)
    assert set(seen) == {"sansad", "cp", "kartavya", "redfort"}
    assert all(a != b for a, b in zip(seen, seen[1:]))


def test_a_track_must_belong_to_the_room_city():
    lobby, room, players, conns = make_city_room([["delhi"], ["delhi"]])
    room.handle(players[0], {"t": "settings", "track": "sansad"}, 0)  # still Gurugram: ignored
    assert room.settings["track"] == "random"
    room.handle(players[0], {"t": "settings", "city": "delhi", "track": "sansad"}, 0)
    assert room.settings["track"] == "sansad"
    room.handle(players[0], {"t": "settings", "city": "gurugram"}, 0)  # a Delhi track can't stay picked
    assert room.settings == {**room.settings, "city": "gurugram", "track": "random"}
    room.handle(players[0], {"t": "settings", "city": "mumbai"}, 0)
    assert room.settings["city"] == "gurugram"


def test_an_old_build_in_the_room_keeps_it_out_of_delhi():
    lobby, room, players, conns = make_city_room([["delhi"], None])
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "settings", "city": "delhi"}, 0)
    assert e.value.code == "update" and "P1" in e.value.msg
    assert room.settings["city"] == "gurugram"


def test_an_old_build_joining_a_delhi_room_cannot_start_it():
    lobby, room, players, conns = make_city_room([["delhi"], ["delhi"]])
    room.handle(players[0], {"t": "settings", "city": "delhi"}, 0)
    _, old = lobby.join({"t": "join", "pin": room.pin, "name": "Old", "livery": "pink", "v": PROTOCOL}, FakeConn(), "5.6.7.8", 0)
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "start"}, 0)
    assert e.value.code == "update" and room.phase == "lobby"
    room.remove(old, 0, reason="left")
    room.handle(players[0], {"t": "start"}, 0)
    assert room.race["track"] in ("sansad", "cp", "kartavya", "redfort")


def test_unknown_caps_are_dropped():
    lobby, room, players, conns = make_city_room([["delhi", "x" * 5000, 7], None])
    assert players[0].caps == frozenset({"delhi"})


def test_builds_from_before_and_after_a_road_change_cannot_race_together():
    lobby, room, players, conns = make_city_room([["delhi", "roads2"], None])
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "start"}, 0)
    assert e.value.code == "update" and "P1" in e.value.msg and room.phase == "lobby"


def test_old_builds_together_still_race_gurugram():
    lobby, room, players, conns = make_city_room([None, None])
    room.handle(players[0], {"t": "start"}, 0)
    assert room.race["track"] in ("cyber", "nh48", "mahipalpur")


def test_builds_without_the_solid_footpaths_cannot_race_with_ones_that_have_them():
    lobby, room, players, conns = make_city_room([["delhi", "roads2", "roads3"], ["delhi", "roads2"]])
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "start"}, 0)
    assert e.value.code == "update" and "P1" in e.value.msg and room.phase == "lobby"


def test_new_builds_together_race():
    lobby, room, players, conns = make_city_room([["delhi", "roads2", "roads3"], ["delhi", "roads2", "roads3"]])
    assert players[1].caps == frozenset({"delhi", "roads2", "roads3"})
    room.handle(players[0], {"t": "settings", "city": "delhi"}, 0)
    room.handle(players[0], {"t": "start"}, 0)
    assert room.race["track"] in ("sansad", "cp", "kartavya", "redfort")


NEW = ["delhi", "roads2", "roads3", "cpc"]
OLD = ["delhi", "roads2", "roads3"]


def test_the_real_cp_track_races_only_with_builds_that_have_it():
    lobby, room, players, conns = make_city_room([NEW, OLD])
    room.handle(players[0], {"t": "settings", "city": "delhi", "track": "cpc"}, 0)
    assert room.settings["track"] == "cpc"
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "start"}, 0)
    assert e.value.code == "update" and "P1" in e.value.msg and "Connaught Place" in e.value.msg and room.phase == "lobby"


def test_new_builds_race_the_real_cp_track():
    lobby, room, players, conns = make_city_room([NEW, NEW])
    room.handle(players[0], {"t": "settings", "city": "delhi", "track": "cpc"}, 0)
    room.handle(players[0], {"t": "start"}, 0)
    assert room.race["track"] == "cpc"


def test_random_leaves_out_a_track_someone_cannot_build():
    lobby, room, players, conns = make_city_room([NEW, OLD])
    room.handle(players[0], {"t": "settings", "city": "delhi"}, 0)
    seen = []
    for i in range(12):
        now = i * 1e7
        room.handle(players[0], {"t": "start"}, now)
        seen.append(room.race["track"])
        room.tick(now + LOAD_TIMEOUT_MS + 1)
        room.tick(now + 5e6)
    assert set(seen) == {"sansad", "cp", "kartavya", "redfort"}


def test_random_includes_the_real_cp_track_when_everyone_has_it():
    lobby, room, players, conns = make_city_room([NEW, NEW])
    room.handle(players[0], {"t": "settings", "city": "delhi"}, 0)
    seen = []
    for i in range(10):
        now = i * 1e7
        room.handle(players[0], {"t": "start"}, now)
        seen.append(room.race["track"])
        room.tick(now + LOAD_TIMEOUT_MS + 1)
        room.tick(now + 5e6)
    assert set(seen) == {"sansad", "cp", "kartavya", "redfort", "cpc"}
    assert all(a != b for a, b in zip(seen, seen[1:]))


def test_the_server_says_it_knows_the_real_cp_track():
    lobby, room, players, conns = make_city_room([NEW, NEW])
    welcome = next(m for m in conns[0].sent if m["t"] == "welcome")
    assert "cpc" in welcome["features"]


def test_morning_is_a_time_of_day():
    lobby, room, players, conns = make_room(2)
    room.handle(players[0], {"t": "settings", "time": "morning"}, 0)
    assert room.settings["time"] == "morning"
