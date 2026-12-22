"""The real WebSocket endpoint, end to end through FastAPI's test client."""

import pytest
from fastapi.testclient import TestClient

from app import main
from app.rooms import PROTOCOL


@pytest.fixture()
def client():
    main.lobby.rooms.clear()
    main.lobby.fails.clear()
    main.lobby.creates.clear()
    with TestClient(main.app) as c:
        yield c


def recv_until(ws, t, limit=20):
    for _ in range(limit):
        msg = ws.receive_json()
        if msg["t"] == t:
            return msg
    raise AssertionError(f"no {t!r} message")


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["ok"] is True


def test_ping_pong_carries_the_server_clock(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"t": "ping", "c": 123.5})
        pong = ws.receive_json()
        assert pong["t"] == "pong" and pong["c"] == 123.5 and pong["s"] > 0


def test_two_players_race_over_real_sockets(client):
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a.send_json({"t": "create", "name": "Aman", "livery": "classic", "v": PROTOCOL})
        wa = recv_until(a, "welcome")
        pin = wa["room"]["pin"]
        b.send_json({"t": "join", "pin": pin, "name": "Raj", "livery": "neon", "v": PROTOCOL})
        wb = recv_until(b, "welcome")
        assert wb["room"]["pin"] == pin and len(wb["room"]["players"]) == 2
        room = recv_until(a, "room")["room"]
        assert [p["name"] for p in room["players"]] == ["Aman", "Raj"]

        a.send_json({"t": "settings", "laps": 1, "track": "nh48"})
        recv_until(b, "room")
        a.send_json({"t": "start"})
        prep = recv_until(b, "prepare")
        assert prep["track"] == "nh48" and prep["laps"] == 1
        recv_until(a, "prepare")
        a.send_json({"t": "loaded", "race": prep["race"]})
        b.send_json({"t": "loaded", "race": prep["race"]})
        go_a = recv_until(a, "go")
        go_b = recv_until(b, "go")
        assert go_a["at"] == go_b["at"]

        d = [go_a["at"], 10.25, 0, -3.5, 1.57, 20.0, 0.1, 20.0, 0.0, 0.2, 0.0, 1, 5.0, 0]
        a.send_json({"t": "s", "d": d})
        s = recv_until(b, "s")
        assert s["p"] == wa["pid"] and s["d"] == d
        a.send_json({"t": "horn"})
        assert recv_until(b, "horn")["p"] == wa["pid"]

        # NaN is not valid JSON for browsers: the server must never relay it
        a.send_text('{"t":"s","d":[NaN,1,2]}')
        a.send_json({"t": "ping", "c": 1})
        assert recv_until(a, "pong")
        b.send_json({"t": "ping", "c": 2})
        msg = b.receive_json()
        assert msg["t"] == "pong"  # nothing was relayed in between


def test_errors_are_reported_not_fatal(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"t": "join", "pin": "0000", "name": "x", "v": PROTOCOL})
        e = recv_until(ws, "err")
        assert e["code"] == "not_found"
        ws.send_json({"t": "start"})
        assert recv_until(ws, "err")["code"] == "no_room"
        ws.send_json({"t": "create", "name": "x", "v": PROTOCOL})
        assert recv_until(ws, "welcome")
        ws.send_json({"t": "start"})
        assert recv_until(ws, "err")["code"] == "alone"


def test_leave_then_create_again_on_the_same_socket(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"t": "create", "name": "x", "v": PROTOCOL})
        pin1 = recv_until(ws, "welcome")["room"]["pin"]
        ws.send_json({"t": "leave"})
        ws.send_json({"t": "create", "name": "x", "v": PROTOCOL})
        pin2 = recv_until(ws, "welcome")["room"]["pin"]
        assert pin1 != pin2 or len(main.lobby.rooms) == 1


def test_disconnect_keeps_the_seat_and_resume_restores_it(client):
    with client.websocket_connect("/ws") as a:
        a.send_json({"t": "create", "name": "Host", "v": PROTOCOL})
        pin = recv_until(a, "welcome")["room"]["pin"]
        with client.websocket_connect("/ws") as b:
            b.send_json({"t": "join", "pin": pin, "name": "Guest", "v": PROTOCOL})
            wb = recv_until(b, "welcome")
        # b's socket closed: still in the room, shown offline
        room = recv_until(a, "room")["room"]
        while len(room["players"]) != 2 or room["players"][1]["online"]:
            room = recv_until(a, "room")["room"]
        assert room["players"][1]["online"] is False
        with client.websocket_connect("/ws") as b2:
            b2.send_json({"t": "resume", "pin": pin, "pid": wb["pid"], "token": wb["token"], "v": PROTOCOL})
            w2 = recv_until(b2, "welcome")
            assert w2["pid"] == wb["pid"]
            room = recv_until(a, "room")["room"]
            assert room["players"][1]["online"] is True


def test_a_seat_asked_for_again_by_the_socket_that_has_it_gets_its_welcome_again(client):
    # (a browser that missed the answer asks until it has one, or gives the room up)
    with client.websocket_connect("/ws") as a:
        a.send_json({"t": "create", "name": "Host", "v": PROTOCOL})
        w = recv_until(a, "welcome")
        a.send_json({"t": "resume", "pin": w["room"]["pin"], "pid": w["pid"], "token": w["token"], "v": PROTOCOL})
        again = recv_until(a, "welcome")
        assert again["pid"] == w["pid"] and again["token"] == w["token"]
        # any other seat, or another room: leave this one first
        a.send_json({"t": "resume", "pin": w["room"]["pin"], "pid": "p99", "token": w["token"], "v": PROTOCOL})
        assert recv_until(a, "err")["code"] == "in_room"


def test_oversized_messages_close_the_socket(client):
    from starlette.websockets import WebSocketDisconnect

    with client.websocket_connect("/ws") as ws:
        ws.send_text('{"t":"ping","pad":"' + "x" * 5000 + '"}')
        with pytest.raises(WebSocketDisconnect) as e:
            ws.receive_json()
        assert e.value.code == 1009


def test_a_silent_socket_is_closed_and_marked_offline(client, monkeypatch):
    from starlette.websockets import WebSocketDisconnect

    monkeypatch.setattr(main, "IDLE_TIMEOUT_S", 0.3)
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a.send_json({"t": "create", "name": "Host", "v": PROTOCOL})
        pin = recv_until(a, "welcome")["room"]["pin"]
        b.send_json({"t": "join", "pin": pin, "name": "Frozen", "v": PROTOCOL})
        recv_until(b, "welcome")
        # a keeps talking, b goes quiet
        import time

        for _ in range(8):
            a.send_json({"t": "ping", "c": 1})
            time.sleep(0.1)
        room = main.lobby.rooms[pin]
        frozen = [p for p in room.players.values() if p.name == "Frozen"][0]
        assert frozen.online is False and len(room.players) == 2
        with pytest.raises(WebSocketDisconnect) as e:
            for _ in range(20):
                b.receive_json()
        assert e.value.code == 4002


def test_a_spoofed_forwarded_for_cannot_dodge_the_pin_limit(client, monkeypatch):
    from app.rooms import Lobby

    monkeypatch.setattr(main, "proxy_hops", 1)
    codes = []
    for i in range(Lobby.MAX_FAILS + 1):
        # the client makes up a new address each time; the proxy appends the real one
        headers = {"x-forwarded-for": f"10.0.0.{i}, 203.0.113.7"}
        with client.websocket_connect("/ws", headers=headers) as ws:
            ws.send_json({"t": "join", "pin": "4242", "name": "x", "v": PROTOCOL})
            codes.append(recv_until(ws, "err")["code"])
    assert codes[-1] == "slow_down"


def test_allowed_origins_take_wildcards(monkeypatch):
    monkeypatch.setattr(main, "allowed_origins", {"https://autorush.autos", "https://*.crazygames.com"})
    assert main.origin_allowed("https://autorush.autos")
    assert main.origin_allowed("https://games.crazygames.com")
    assert main.origin_allowed("https://abc.game-files.crazygames.com")
    assert not main.origin_allowed("https://evil.example.com")
    assert not main.origin_allowed("https://crazygames.com.evil.com")
    monkeypatch.setattr(main, "allowed_origins", set())
    assert main.origin_allowed("https://anything.example")


def test_a_flood_is_closed_with_its_code(client):
    from starlette.websockets import WebSocketDisconnect

    with client.websocket_connect("/ws") as ws:
        for _ in range(int(main.BURST) + main.FLOOD_DROPS + 50):
            ws.send_text('{"t":"ping","c":1}')
        with pytest.raises(WebSocketDisconnect) as e:
            for _ in range(1000):
                ws.receive_json()
        assert e.value.code == 1008  # policy violation, not a dropped socket


@pytest.mark.parametrize('payload', [
    '{"t":"ping","c":1e999}',
    '{"t":"ping","c":-1e999}',
    '[' * 1000 + '0' + ']' * 1000,
])
def test_invalid_numeric_or_deep_json_does_not_kill_the_connection(client, payload):
    with client.websocket_connect('/ws') as ws:
        ws.send_text(payload)
        ws.send_json({'t': 'ping', 'c': 123})
        assert recv_until(ws, 'pong')['c'] == 123


@pytest.mark.parametrize('city', [[], {}, 123, True])
def test_malformed_settings_keep_host_connected(client, city):
    with client.websocket_connect('/ws') as ws:
        ws.send_json({'t': 'create', 'name': 'Host', 'v': PROTOCOL})
        recv_until(ws, 'welcome')
        ws.send_json({'t': 'settings', 'city': city, 'laps': True})
        room = recv_until(ws, 'room')['room']
        assert room['settings']['city'] == 'gurugram'
        assert room['settings']['laps'] == 3
        ws.send_json({'t': 'ping', 'c': 456})
        assert recv_until(ws, 'pong')['c'] == 456


def test_message_limit_is_utf8_bytes_not_character_count(client):
    from starlette.websockets import WebSocketDisconnect
    with client.websocket_connect('/ws') as ws:
        ws.send_text('{"t":"ping","pad":"' + 'अ' * 800 + '"}')
        with pytest.raises(WebSocketDisconnect) as e:
            ws.receive_json()
        assert e.value.code == 1009


def test_a_searcher_moved_into_another_waiting_room_speaks_from_their_new_seat(client):
    """Play Online: two rooms waiting at once become one (Lobby._merge_public);
    the socket follows its player across (rooms.seat_of)."""
    caps = ["delhi", "roads2", "roads3", "cpc", "police", "mumbai", "guns", "lean"]
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a.send_json({"t": "find", "name": "Aman", "livery": "classic", "v": PROTOCOL, "caps": caps})
        pin_a = recv_until(a, "welcome")["room"]["pin"]
        room_a = main.lobby.rooms[pin_a]
        room_a.phase = "loading"  # (as if racing: B's search can't join it)
        b.send_json({"t": "find", "name": "Raj", "livery": "neon", "v": PROTOCOL, "caps": caps})
        pin_b = recv_until(b, "welcome")["room"]["pin"]
        assert pin_b != pin_a
        room_a.phase = "lobby"  # (its race over: the next tick brings the two together)
        moved = recv_until(b, "welcome", limit=40)
        assert moved["room"]["pin"] == pin_a and len(moved["room"]["players"]) == 2
        b.send_json({"t": "chat", "k": "q", "i": 3, "c": 1})
        said = recv_until(a, "chat", limit=40)
        assert said["p"] == moved["pid"]
        b.send_json({"t": "leave"})
        left = recv_until(a, "left", limit=40)
        assert left["p"] == moved["pid"]


def test_over_the_line_a_racer_goes_on_to_the_next_race_from_the_same_socket(client):
    """Play Online: `next` (Lobby.next_race) seats the player in another room
    while the race goes on; the socket speaks for the new seat at once."""
    caps = ["delhi", "roads2", "roads3", "cpc", "police", "mumbai", "guns", "lean"]
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a.send_json({"t": "find", "name": "Aman", "livery": "classic", "v": PROTOCOL, "caps": caps})
        pin = recv_until(a, "welcome")["room"]["pin"]
        b.send_json({"t": "find", "name": "Raj", "livery": "neon", "v": PROTOCOL, "caps": caps})
        assert recv_until(b, "welcome")["room"]["pin"] == pin
        main.lobby.rooms[pin].phase = "racing"  # (as if their race were on)
        a.send_json({"t": "next"})
        moved = recv_until(a, "welcome", limit=40)
        assert moved["room"]["pin"] != pin and moved["room"]["phase"] == "lobby"
        left = recv_until(b, "left", limit=40)
        assert left["reason"] == "next"
        a.send_json({"t": "chat", "k": "q", "i": 3, "c": 1})
        said = recv_until(a, "chat", limit=40)
        assert said["p"] == moved["pid"]
