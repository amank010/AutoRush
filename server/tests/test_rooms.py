"""Room logic, driven directly with fake connections and a fake clock."""

import json

import pytest

from app.rooms import (
    COUNTDOWN_MS,
    FINISH_GRACE_MS,
    LOAD_TIMEOUT_MS,
    MAX_PLAYERS,
    OFFLINE_GRACE_MS,
    OLD_MAX_PLAYERS,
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
    # (this host's build is from before twelve-player rooms: eight, as it always was)
    assert conns[0].last("welcome")["room"]["max"] == OLD_MAX_PLAYERS == 8
    for i in range(OLD_MAX_PLAYERS - 1):
        lobby.join({"t": "join", "pin": room.pin, "name": f"n{i}", "v": PROTOCOL}, FakeConn(), "9.9.9.9", 0)
    with pytest.raises(GameError) as e:
        lobby.join({"t": "join", "pin": room.pin, "name": "late", "v": PROTOCOL, "caps": ["room12"]}, FakeConn(), "9.9.9.9", 0)
    assert e.value.code == "full"


def room_of(n, caps=("room12",)):
    lobby = Lobby()
    conns = [FakeConn() for _ in range(n)]
    room, host = lobby.create({"t": "create", "name": "Aman", "v": PROTOCOL, "caps": list(caps)}, conns[0], "9.9.9.9", 0)
    players = [host]
    for i in range(1, n):
        players.append(lobby.join({"t": "join", "pin": room.pin, "name": f"P{i}", "v": PROTOCOL, "caps": list(caps)}, conns[i], "1.2.3.4", 0)[1])
    return lobby, room, players, conns


def test_twelve_friends_race_in_one_room():
    lobby, room, players, conns = room_of(12)
    assert MAX_PLAYERS == 12
    assert conns[0].last("room")["room"]["max"] == 12
    assert len({p.color for p in players}) == 12
    with pytest.raises(GameError) as e:
        lobby.join({"t": "join", "pin": room.pin, "name": "late", "v": PROTOCOL, "caps": ["room12"]}, FakeConn(), "9.9.9.9", 0)
    assert e.value.code == "full" and "12/12" in str(e.value)
    race_id, go_at = start_race(room, players, conns)
    prepare = conns[11].last("prepare")
    assert len(prepare["grid"]) == 12 and len(set(prepare["grid"])) == 12
    room.tick(go_at)
    # a pose from the last one reaches the other eleven
    room.handle(players[11], {"t": "s", "d": [go_at + 50] + [1.0] * 15}, go_at + 50)
    assert all(c.of("s") for c in conns[:11]) and not conns[11].of("s")


def test_a_build_from_before_twelve_keeps_the_room_at_eight():
    lobby, room, players, conns = room_of(7)
    old, _ = lobby.join({"t": "join", "pin": room.pin, "name": "Old app", "v": PROTOCOL}, FakeConn(), "3.3.3.3", 0)[1], None
    assert room.seats == 8
    with pytest.raises(GameError) as e:
        lobby.join({"t": "join", "pin": room.pin, "name": "Ninth", "v": PROTOCOL, "caps": ["room12"]}, FakeConn(), "9.9.9.9", 0)
    assert e.value.code == "full"
    # it leaves: twelve again; and once there are more than eight, an old build is told to refresh, not shown a broken room
    room.remove(old, 10)
    assert room.seats == 12
    for i in range(2):
        lobby.join({"t": "join", "pin": room.pin, "name": f"More{i}", "v": PROTOCOL, "caps": ["room12"]}, FakeConn(), "9.9.9.9", 0)
    assert len(room.players) == 9
    with pytest.raises(GameError) as e:
        lobby.join({"t": "join", "pin": room.pin, "name": "Old app", "v": PROTOCOL}, FakeConn(), "3.3.3.3", 0)
    assert e.value.code == "update"


def test_voice_holds_eight_at_once():
    _, room, players, conns = room_of(10)
    for p in players[:8]:
        room.handle(p, {"t": "voice", "on": True}, 10)
    room.handle(players[8], {"t": "voice", "on": True}, 10)
    assert not players[8].voice and conns[8].last("err")["code"] == "voice_full"
    room.handle(players[0], {"t": "voice", "on": False}, 20)
    room.handle(players[8], {"t": "voice", "on": True}, 30)
    assert players[8].voice and sum(p.voice for p in players) == 8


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
    # (and when the race is called for the rest, on the server clock: the game counts down to it)
    assert fin["ends"] == go_at + 61_300 + FINISH_GRACE_MS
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


def seat(room, p, **more):
    return {"t": "resume", "pin": room.pin, "pid": p.pid, "token": p.token, "v": PROTOCOL, **more}


def test_someone_cut_off_as_the_lights_go_hears_of_them_when_they_are_back():
    # (the operator, 22 Dec 2026: two laptops in one race, one of them left on the grid for good)
    lobby, room, players, conns = make_room(2)
    room.handle(players[0], {"t": "start"}, 1000)
    room.handle(players[0], {"t": "loaded", "race": 1}, 2000)
    room.disconnect(players[1], 2500)  # still building the city: the others don't wait for them
    go = conns[0].last("go")
    assert room.phase == "racing" and go and not conns[1].of("go")
    assert conns[0].last("room")["room"]["goAt"] == go["at"]
    back = FakeConn()
    lobby.resume(seat(room, players[1], race=1), back, "1.1.1.1", 3500)
    assert back.last("welcome")["room"]["goAt"] == go["at"]
    assert back.of("go") == [go]
    assert not back.of("prepare")  # (they have it: said again, their race would start over)
    # a build from before (the Android app) says nothing of its race: the lights are what it needs
    older = FakeConn()
    lobby.resume(seat(room, players[1]), older, "1.1.1.1", 4000)
    assert older.of("go") == [go] and not older.of("prepare")
    # between races there are no lights to tell of
    room.handle(players[0], {"t": "retire"}, 5000)
    room.handle(players[1], {"t": "retire"}, 5000)
    assert room.phase == "lobby" and "goAt" not in conns[0].last("room")["room"]
    after = FakeConn()
    lobby.resume(seat(room, players[1], race=1), after, "1.1.1.1", 6000)
    assert not after.of("go") and not after.of("prepare")


def test_someone_who_never_heard_the_race_start_is_told_when_they_are_back():
    lobby, room, players, conns = make_room(2)
    room.handle(players[0], {"t": "start"}, 1000)
    # its connection was dead, unnoticed on either side: `prepare` went nowhere
    back = FakeConn()
    lobby.resume(seat(room, players[1], race=0), back, "1.1.1.1", 4000)
    assert back.of("prepare") == conns[0].of("prepare") and not back.of("go")
    room.handle(players[0], {"t": "loaded", "race": 1}, 5000)
    assert room.phase == "loading"
    room.handle(players[1], {"t": "loaded", "race": 1}, 6000)
    assert room.phase == "racing" and back.last("go") == conns[0].last("go")
    # with the race on: the start and the lights; done with it: neither start again
    late = FakeConn()
    lobby.resume(seat(room, players[1], race=0), late, "1.1.1.1", 7000)
    assert [m["t"] for m in late.sent if m["t"] in ("welcome", "prepare", "go")] == ["welcome", "prepare", "go"]
    room.handle(players[1], {"t": "retire"}, 8000)
    done = FakeConn()
    lobby.resume(seat(room, players[1], race=0), done, "1.1.1.1", 9000)
    assert not done.of("prepare") and not done.of("go")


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


# ------------------------------------------------------------------ police
# one unit: id, look, x, y, z, heading, vx, vz, yaw rate, steer, flags
JEEP = [0, 0, 120.5, 0.3, -40.25, 1.571, 22.5, 0.4, 0.12, -0.2, 33]
BIKE = [7, 1, 118.0, 0.3, -43.5, 1.6, 23.1, 0.2, 0.0, 0.1, 97]


def cops_msg(at, *units, state=1, to=None):
    """A racer's police: [time, state], then each unit's numbers."""
    d = [at, state]
    for u in units:
        d += u
    msg = {"t": "cops", "d": d}
    if to is not None:
        msg["to"] = to
    return msg


def test_welcome_lists_online_police():
    lobby, room, players, conns = make_room(2)
    assert "police" in conns[0].last("welcome")["features"]


def test_police_units_go_to_the_racers_near_them_or_to_everyone():
    lobby, room, players, conns = make_room(4)
    race_id, go_at = start_race(room, players, conns)
    t = go_at + 3000
    room.handle(players[0], cops_msg(t, JEEP, BIKE, to=[players[2].pid]), t)
    assert conns[2].last("cops") == {"t": "cops", "p": players[0].pid, "d": cops_msg(t, JEEP, BIKE)["d"]}
    assert conns[1].last("cops") is None and conns[3].last("cops") is None
    assert conns[0].last("cops") is None, "never back to the sender"
    room.handle(players[0], cops_msg(t + 100, JEEP), t + 100)  # (no list: everyone)
    assert [len(c.of("cops")) for c in conns] == [0, 1, 2, 1]
    # (a list can't reach outside the race, or name the sender)
    room.handle(players[0], cops_msg(t + 200, JEEP, to=[players[0].pid, "p99", 5]), t + 200)
    assert [len(c.of("cops")) for c in conns] == [0, 1, 2, 1]


def test_a_chase_ending_reaches_everyone_whoever_was_near():
    lobby, room, players, conns = make_room(3)
    race_id, go_at = start_race(room, players, conns)
    t = go_at + 3000
    room.handle(players[1], cops_msg(t, JEEP, to=[players[2].pid]), t)
    # caught (state 8 + level 3): no units, and every racer hears of it at once
    room.handle(players[1], cops_msg(t + 10, state=11, to=[players[2].pid]), t + 10)
    for i in (0, 2):
        assert conns[i].last("cops") == {"t": "cops", "p": players[1].pid, "d": [t + 10, 11]}


def test_police_need_a_race_and_sane_numbers():
    lobby, room, players, conns = make_room(2)
    room.handle(players[0], cops_msg(10, JEEP), 10)  # still in the lobby
    race_id, go_at = start_race(room, players, conns)
    t = go_at + 3000
    for i, bad in enumerate([
        {"t": "cops", "d": [t]},  # no state
        {"t": "cops", "d": [t, 1] + JEEP[:-1]},  # a unit short of a number
        cops_msg(t, *([JEEP] * 7)),  # more units than anyone has
        cops_msg(t, [JEEP[0], "x"] + JEEP[2:]),  # not numbers
        cops_msg(t, [JEEP[0], True] + JEEP[2:]),  # booleans aren't numbers
        cops_msg(t, [JEEP[0], 0, 1e20] + JEEP[3:]),  # absurd
        {"t": "cops", "d": "nope"},
    ]):
        room.handle(players[0], bad, t + i * 1000)
    assert conns[1].last("cops") is None
    room.handle(players[0], {"t": "retire"}, t + 9000)
    room.handle(players[0], cops_msg(t + 10_000, JEEP), t + 10_000)
    assert conns[1].last("cops") is None, "out of the race, no police to show"


def test_police_are_rate_limited_per_racer_but_never_lose_the_chase_ending():
    lobby, room, players, conns = make_room(2)
    race_id, go_at = start_race(room, players, conns)
    t = go_at + 3000
    room.handle(players[0], cops_msg(t, JEEP), t)
    room.handle(players[0], cops_msg(t + 20, JEEP), t + 20)  # too soon
    assert len(conns[1].of("cops")) == 1
    room.handle(players[0], cops_msg(t + 100, JEEP), t + 100)
    assert len(conns[1].of("cops")) == 2
    room.handle(players[0], cops_msg(t + 110, state=9), t + 110)  # (caught, straight after)
    assert conns[1].last("cops")["d"] == [t + 110, 9]
    room.handle(players[0], cops_msg(t + 120, state=0), t + 120)  # (and no spamming those)
    assert len(conns[1].of("cops")) == 3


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
    room.handle(players[0], {"t": "settings", "city": "chennai"}, 0)  # (no such city)
    assert room.settings["city"] == "gurugram"


ALL_CAPS = ["delhi", "mumbai", "bengaluru", "manali", "bandung", "bangkok", "parkstreet", "cpc"]
XMAS = 1_798_050_600_000  # 00:00 on 24 Dec 2026, India


def test_park_street_only_while_the_christmas_event_is_on(monkeypatch):
    import app.rooms as rooms

    assert rooms.event_open("kolkata", XMAS - 1) is False
    assert rooms.event_open("kolkata", XMAS) is True
    assert rooms.event_open("kolkata", 1_799_001_000_000) is False  # 00:00 on 4 Jan: put away
    assert rooms.event_open("delhi", 0) is True
    # (EVENTS_OPEN=1: a race server on a developer's own computer, open any day; a given time never is)
    monkeypatch.setenv("EVENTS_OPEN", "1")
    assert rooms.event_open("kolkata") is True
    assert rooms.event_open("kolkata", XMAS - 1) is False
    monkeypatch.delenv("EVENTS_OPEN")
    # before it: a room can't pick it
    monkeypatch.setattr(rooms.time, "time", lambda: (XMAS - 60_000) / 1000)
    lobby, room, players, conns = make_city_room([ALL_CAPS, ALL_CAPS])
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "settings", "city": "kolkata"}, 0)
    assert e.value.code == "closed"
    assert room.settings["city"] == "gurugram"
    # on Christmas Eve it can, and its one track is the race
    monkeypatch.setattr(rooms.time, "time", lambda: (XMAS + 3_600_000) / 1000)
    room.handle(players[0], {"t": "settings", "city": "kolkata"}, 0)
    assert room.settings["city"] == "kolkata" and room.settings["track"] == "parkstreet"
    # a build without it can't race it
    lobby, room, players, conns = make_city_room([ALL_CAPS, ["delhi"]])
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "settings", "city": "kolkata"}, 0)
    assert e.value.code == "update"


def test_a_room_left_on_park_street_goes_back_to_gurugram_when_the_event_ends(monkeypatch):
    import app.rooms as rooms

    monkeypatch.setattr(rooms.time, "time", lambda: (XMAS + 3_600_000) / 1000)
    lobby, room, players, conns = make_city_room([ALL_CAPS, ALL_CAPS])
    room.handle(players[0], {"t": "settings", "city": "kolkata"}, 0)
    monkeypatch.setattr(rooms.time, "time", lambda: 1_799_001_000_000 / 1000 + 60)
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "start"}, 0)
    assert e.value.code == "closed"
    assert room.settings["city"] == "gurugram" and room.settings["track"] == "random"


def test_play_online_never_races_park_street():
    import app.rooms as rooms

    assert "parkstreet" in rooms.TRACKS and "parkstreet" in rooms.EVENT_TRACKS
    assert "parkstreet" in rooms.FEATURES


def test_mumbai_needs_every_racer_on_a_build_that_has_it():
    lobby, room, players, conns = make_city_room([["delhi", "mumbai"], ["delhi"]])
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "settings", "city": "mumbai"}, 0)
    assert e.value.code == "update" and "P1" in e.value.msg and "Mumbai" in e.value.msg
    assert room.settings["city"] == "gurugram"
    lobby, room, players, conns = make_city_room([["delhi", "mumbai"], ["mumbai"]])
    room.handle(players[0], {"t": "settings", "city": "mumbai", "track": "marine"}, 0)
    assert room.settings["city"] == "mumbai" and room.settings["track"] == "marine"


def test_bangkok_needs_every_racer_on_a_build_that_has_it():
    import app.rooms as rooms

    assert "bangkok" in rooms.FEATURES and "tuktuk" in rooms.LIVERIES
    lobby, room, players, conns = make_city_room([["delhi", "bangkok"], ["delhi", "bandung"]])
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "settings", "city": "bangkok"}, 0)
    assert e.value.code == "update" and "P1" in e.value.msg and "Bangkok" in e.value.msg
    assert room.settings["city"] == "gurugram"
    lobby, room, players, conns = make_city_room([["bangkok"], ["bangkok"]])
    # (its night comes with it in one message, as the lobby sends it)
    room.handle(players[0], {"t": "settings", "city": "bangkok", "time": "night"}, 0)
    assert room.settings["city"] == "bangkok" and room.settings["track"] == "yaowarat" and room.settings["time"] == "night"


def test_a_city_with_one_track_has_no_random():
    lobby, room, players, conns = make_city_room([["mumbai"], ["mumbai"]])
    room.handle(players[0], {"t": "settings", "city": "mumbai"}, 0)  # (from Gurugram's Random)
    assert room.settings["track"] == "marine"
    room.handle(players[0], {"t": "settings", "track": "random"}, 0)
    assert room.settings["track"] == "marine"
    room.handle(players[0], {"t": "settings", "city": "gurugram"}, 0)  # (a city of three: Random again)
    assert room.settings["track"] == "random"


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


def test_builds_without_online_police_cannot_race_with_ones_that_have_them():
    lobby, room, players, conns = make_city_room([["delhi", "roads2", "roads3", "cpc", "police"], ["delhi", "roads2", "roads3", "cpc"]])
    assert players[0].caps == frozenset({"delhi", "roads2", "roads3", "cpc", "police"})
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "start"}, 0)
    assert e.value.code == "update" and "P1" in e.value.msg and "police" in e.value.msg and room.phase == "lobby"
    lobby, room, players, conns = make_city_room([["delhi", "roads2", "roads3", "cpc", "police"]] * 2)
    room.handle(players[0], {"t": "start"}, 0)
    assert room.phase == "loading"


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


# ---- tracks bought one by one: a host's Random race is on a track they own

ALL = ["delhi", "roads2", "roads3", "cpc", "police"]


def make_track_room(tracks_per_player):
    """A room of new builds; each player says which tracks they own (None: an older build that doesn't say)."""
    lobby = Lobby()
    conns = [FakeConn() for _ in tracks_per_player]
    players = []
    room = None
    for i, tracks in enumerate(tracks_per_player):
        msg = {"t": "join" if i else "create", "name": f"P{i}", "livery": "classic", "v": PROTOCOL, "caps": ALL}
        if tracks is not None:
            msg["tracks"] = tracks
        if i:
            msg["pin"] = room.pin
            players.append(lobby.join(msg, conns[i], "1.2.3.4", 0)[1])
        else:
            room, host = lobby.create(msg, conns[0], "9.9.9.9", 0)
            players.append(host)
    return lobby, room, players, conns


def random_races(room, host, n, t0=0):
    seen = []
    for i in range(n):
        now = t0 + i * 1e7
        room.handle(host, {"t": "start"}, now)
        seen.append(room.race["track"])
        room.tick(now + LOAD_TIMEOUT_MS + 1)  # nobody loads: start anyway
        room.tick(now + 5e6)  # and time the race out
        assert room.phase == "lobby"
    return seen


def test_the_server_says_random_uses_the_hosts_tracks():
    lobby, room, players, conns = make_track_room([["cyber"], ["cyber"]])
    assert "tracks" in conns[0].last("welcome")["features"]


def test_random_races_only_tracks_the_host_owns():
    # (the friend owning more makes no difference: the host's are the ones on offer)
    lobby, room, players, conns = make_track_room([["cyber", "nh48"], ["cyber", "nh48", "mahipalpur"]])
    seen = random_races(room, players[0], 10)
    assert set(seen) == {"cyber", "nh48"}
    assert all(a != b for a, b in zip(seen, seen[1:]))


def test_a_host_with_one_track_always_races_it():
    lobby, room, players, conns = make_track_room([["cyber"], None])
    assert random_races(room, players[0], 4) == ["cyber"] * 4


def test_a_track_bought_in_the_room_joins_the_random_races():
    lobby, room, players, conns = make_track_room([["cyber"], ["cyber"]])
    assert random_races(room, players[0], 2) == ["cyber", "cyber"]
    room.handle(players[0], {"t": "owned", "tracks": ["cyber", "nh48"]}, 0)
    seen = random_races(room, players[0], 6, t0=1e9)
    assert set(seen) == {"cyber", "nh48"}
    assert all(a != b for a, b in zip(seen, seen[1:]))


def test_the_new_hosts_tracks_count_once_the_host_leaves():
    lobby, room, players, conns = make_track_room([["cyber", "nh48", "mahipalpur"], ["cyber"], ["cyber", "nh48"]])
    room.remove(players[0], 0, reason="left")
    assert room.host == players[1].pid
    assert random_races(room, players[1], 4) == ["cyber"] * 4


def test_delhi_random_races_only_the_hosts_delhi_tracks():
    lobby, room, players, conns = make_track_room([["cyber", "sansad", "cp"], ["cyber"]])
    room.handle(players[0], {"t": "settings", "city": "delhi"}, 0)
    assert set(random_races(room, players[0], 6)) == {"sansad", "cp"}


def test_a_host_owning_none_of_the_city_races_its_first_track():
    # (the game never lets this happen: Delhi's first track comes with Delhi)
    lobby, room, players, conns = make_track_room([["cyber"], ["cyber"]])
    room.handle(players[0], {"t": "settings", "city": "delhi"}, 0)
    assert random_races(room, players[0], 3) == ["sansad"] * 3


def test_a_track_picked_by_name_is_raced_whoever_owns_it():
    # (the host's game only offers the ones they own; friends race them whether they own them or not)
    lobby, room, players, conns = make_track_room([["cyber", "nh48", "mahipalpur"], ["cyber"]])
    room.handle(players[0], {"t": "settings", "track": "mahipalpur"}, 0)
    room.handle(players[0], {"t": "start"}, 0)
    assert room.race["track"] == "mahipalpur"


def test_owned_tracks_are_cleaned_and_resume_can_update_them():
    from app.rooms import clean_tracks

    assert clean_tracks("cyber") is None
    assert clean_tracks(None) is None
    assert clean_tracks(["cyber", "x" * 5000, 7, "atlantis", "nh48"]) == frozenset({"cyber", "nh48"})
    assert clean_tracks([]) == frozenset()
    lobby, room, players, conns = make_track_room([["cyber", "bogus"], None])
    assert players[0].tracks == frozenset({"cyber"}) and players[1].tracks is None
    room.handle(players[0], {"t": "owned", "tracks": "nope"}, 0)  # not a list: ignored
    assert players[0].tracks == frozenset({"cyber"})
    room.disconnect(players[0], 0)
    lobby.resume({"t": "resume", "pin": room.pin, "pid": players[0].pid, "token": players[0].token, "v": PROTOCOL, "tracks": ["cyber", "nh48"]}, FakeConn(), "9.9.9.9", 1)
    assert players[0].tracks == frozenset({"cyber", "nh48"})


# ------------------------------------------------------------------- guns
def gun_msg(at, kind=1, *nums, to=None):
    """Gunfire: [time, kind, numbers…]; to: the victim of a hit."""
    msg = {"t": "gun", "d": [at, kind, *(nums or (0, 3, 12.5, 1.2, -40.0))]}
    if to is not None:
        msg["to"] = to
    return msg


def test_welcome_lists_the_guns():
    lobby, room, players, conns = make_room(2)
    assert "guns" in conns[0].last("welcome")["features"]


def test_shots_go_to_the_rest_of_the_race_and_a_hit_to_its_victim_alone():
    lobby, room, players, conns = make_room(3)
    race_id, go_at = start_race(room, players, conns)
    t = go_at + 3000
    room.handle(players[0], gun_msg(t), t)
    for c in conns[1:]:
        assert c.last("gun") == {"t": "gun", "p": players[0].pid, "d": gun_msg(t)["d"]}
    assert conns[0].last("gun") is None
    hit = gun_msg(t + 50, 2, 6.6, 0, 10.0, 1.0, -4.0, to=players[2].pid)
    room.handle(players[0], hit, t + 50)
    assert conns[2].last("gun") == {"t": "gun", "p": players[0].pid, "to": players[2].pid, "d": hit["d"]}
    assert len(conns[1].of("gun")) == 1, "the bystander never hears of the hit"


def test_gunfire_needs_a_race_sane_numbers_and_a_real_victim():
    lobby, room, players, conns = make_room(3)
    room.handle(players[0], gun_msg(10), 10)  # still in the lobby
    race_id, go_at = start_race(room, players, conns)
    t = go_at + 3000
    bad = [
        {"t": "gun", "d": [t, 1]},  # too short
        {"t": "gun", "d": [t, 1] + [0] * 11},  # too long
        {"t": "gun", "d": [t, 1, "x", 0]},  # not numbers
        {"t": "gun", "d": [t, 1, 1e20, 0]},  # absurd
        {"t": "gun", "d": [t, True, 0, 0]},  # booleans aren't numbers
        gun_msg(t, 2, 5, 0, 0, 0, 0, to="p99"),  # nobody
        gun_msg(t, 2, 5, 0, 0, 0, 0, to=players[0].pid),  # yourself
        {"t": "gun", "d": "nope"},
    ]
    for i, msg in enumerate(bad):
        room.handle(players[0], msg, t + i * 1000)
    assert all(c.last("gun") is None for c in conns)


def test_gunfire_is_rate_limited_per_racer():
    lobby, room, players, conns = make_room(2)
    race_id, go_at = start_race(room, players, conns)
    t = go_at + 3000
    for i in range(40):
        room.handle(players[0], gun_msg(t), t)  # all at once: a burst gets through, then no more
    burst = len(conns[1].of("gun"))
    assert 5 <= burst <= 20
    room.handle(players[0], gun_msg(t + 1000), t + 1000)  # a second on: the bucket has refilled
    assert len(conns[1].of("gun")) == burst + 1


def test_a_build_with_guns_and_one_without_cannot_race_together():
    lobby = Lobby()
    conns = [FakeConn(), FakeConn()]
    caps = ["delhi", "roads2", "roads3", "cpc", "police", "mumbai"]
    room, host = lobby.create({"t": "create", "name": "New", "livery": "classic", "v": PROTOCOL, "caps": caps + ["guns"]}, conns[0], "9.9.9.9", 0)
    _, old = lobby.join({"t": "join", "pin": room.pin, "name": "Old", "livery": "mumbai", "v": PROTOCOL, "caps": caps}, conns[1], "1.2.3.4", 0)
    with pytest.raises(GameError) as err:
        room.handle(host, {"t": "start"}, 1000)
    assert "guns" in str(err.value)
    assert room.race is None
