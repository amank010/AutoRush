"""STUN/TURN servers for voice chat (ice.py) and how a socket gets them."""

import asyncio

import pytest
from fastapi.testclient import TestClient

from app import ice as ice_mod
from app import main
from app.ice import STUN, IceServers, tidy
from app.rooms import PROTOCOL

CLOUDFLARE = {
    "iceServers": [
        {"urls": ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:53"]},
        {
            "urls": [
                "turn:turn.cloudflare.com:3478?transport=udp",
                "turn:turn.cloudflare.com:53?transport=udp",
                "turn:turn.cloudflare.com:443?transport=udp",
                "turn:turn.cloudflare.com:3478?transport=tcp",
                "turn:turn.cloudflare.com:80?transport=tcp",
                "turns:turn.cloudflare.com:5349?transport=tcp",
                "turns:turn.cloudflare.com:443?transport=tcp",
            ],
            "username": "u" * 64,
            "credential": "c" * 64,
        },
    ]
}


class FakeRoom:
    ice_cache = None
    ice_task = None


def test_cloudflares_answer_becomes_a_short_list_without_port_53():
    servers = tidy(CLOUDFLARE)
    assert servers[0] == {"urls": ["stun:stun.cloudflare.com:3478"]}
    urls = [s["urls"][0] for s in servers[1:]]
    assert urls == ["turn:turn.cloudflare.com:3478?transport=udp", "turn:turn.cloudflare.com:3478?transport=tcp", "turns:turn.cloudflare.com:443?transport=tcp"]
    assert all(s["username"] == "u" * 64 and s["credential"] == "c" * 64 for s in servers[1:])
    assert not any(":53" in u for s in servers for u in s["urls"])


@pytest.mark.parametrize("answer", [None, {}, {"iceServers": "x"}, {"iceServers": [{"urls": ["stun:a:3478"]}]}, {"iceServers": [{"urls": "turn:a:3478"}]}])
def test_an_answer_without_usable_turn_is_none(answer):
    assert tidy(answer) is None


def test_without_a_key_it_is_stun_only():
    servers = asyncio.run(IceServers("", "").for_room(FakeRoom()))
    assert servers == STUN and all(u.startswith("stun:") for s in servers for u in s["urls"])


def test_with_a_key_each_room_mints_once_and_shares_it():
    calls = []

    def fetch(key, token, ttl):
        calls.append((key, token, ttl))
        return CLOUDFLARE

    provider = IceServers("key123", "tok456", fetch)

    async def run():
        room = FakeRoom()
        many = await asyncio.gather(*(provider.for_room(room) for _ in range(6)))  # a room joining voice at once
        again = await provider.for_room(room)
        other = await provider.for_room(FakeRoom())
        return many, again, other

    many, again, other = asyncio.run(run())
    assert len(calls) == 2  # one per room
    assert calls[0] == ("key123", "tok456", ice_mod.TURN_TTL_S) and ice_mod.TURN_TTL_S <= 48 * 3600
    assert all(m == many[0] for m in many) and again == many[0] and other == many[0]
    assert any(u.startswith("turns:") for s in again for u in s["urls"])


def test_when_cloudflare_fails_voice_falls_back_to_stun_and_tries_again_later(monkeypatch):
    def fetch(key, token, ttl):
        raise OSError("no route")

    provider = IceServers("key", "tok", fetch)
    room = FakeRoom()
    assert asyncio.run(provider.for_room(room)) == STUN
    assert room.ice_cache[1] == STUN
    # (after the retry pause it asks again)
    room.ice_cache = (0, STUN)
    provider.fetch = lambda *a: CLOUDFLARE
    assert asyncio.run(provider.for_room(room)) != STUN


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


def test_joining_voice_over_a_socket_brings_the_servers_and_chat_round_trips(client, monkeypatch):
    monkeypatch.setattr(main, "ice", IceServers("", ""))
    with client.websocket_connect("/ws") as a, client.websocket_connect("/ws") as b:
        a.send_json({"t": "create", "name": "Aman", "livery": "classic", "v": PROTOCOL})
        pin = recv_until(a, "welcome")["room"]["pin"]
        b.send_json({"t": "join", "pin": pin, "name": "Raj", "livery": "neon", "v": PROTOCOL})
        recv_until(b, "welcome")
        a.send_json({"t": "voice", "on": True, "mic": True, "ice": True})
        got = recv_until(a, "ice")
        assert got["servers"] == STUN
        for _ in range(5):  # (the room as it was when b joined comes first)
            room = recv_until(b, "room")["room"]
            if room["players"][0]["voice"]:
                break
        assert [(p["voice"], p["mic"]) for p in room["players"]] == [(True, True), (False, False)]
        b.send_json({"t": "chat", "k": "t", "x": "hello", "c": 1})
        assert recv_until(a, "chat")["x"] == "hello"
        assert recv_until(b, "chat")["c"] == 1
        # an rtc message to someone who isn't in voice goes nowhere; once they are, it arrives
        b.send_json({"t": "voice", "on": True, "mic": False, "ice": True})
        recv_until(b, "ice")
        a.send_json({"t": "rtc", "to": "p2", "d": {"k": "offer", "s": 5, "part": 0, "of": 1, "sdp": "v=0"}})
        assert recv_until(b, "rtc") == {"t": "rtc", "p": "p1", "d": {"k": "offer", "s": 5, "part": 0, "of": 1, "sdp": "v=0"}}


def test_health_says_whether_turn_is_set_up(client, monkeypatch):
    monkeypatch.setattr(main, "ice", IceServers("", ""))
    assert client.get("/health").json()["turn"] is False
    monkeypatch.setattr(main, "ice", IceServers("k", "t"))
    assert client.get("/health").json()["turn"] is True
