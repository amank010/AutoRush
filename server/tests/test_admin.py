"""The operator's live look at the chat (/admin): off without ADMIN_TOKEN,
locked by it, and never showing a room's PIN or anyone's address."""

import pytest
from fastapi.testclient import TestClient

from app import main
from app.rooms import PROTOCOL

TOKEN = "a-long-enough-test-password"


@pytest.fixture()
def client():
    main.lobby.rooms.clear()
    main.lobby.fails.clear()
    main.lobby.creates.clear()
    main._admin_fails.clear()
    main.reports.recent.clear()
    main.reports.count = 0
    with TestClient(main.app) as c:
        yield c


def recv_until(ws, t, limit=20):
    for _ in range(limit):
        msg = ws.receive_json()
        if msg["t"] == t:
            return msg
    raise AssertionError(f"no {t!r} message")


def test_off_without_a_token(client, monkeypatch):
    monkeypatch.delenv("ADMIN_TOKEN", raising=False)
    assert client.get("/admin").status_code == 404
    assert client.get("/admin/chat", headers={"Authorization": "Bearer x"}).status_code == 404
    # (a token too short to be safe counts as none)
    monkeypatch.setenv("ADMIN_TOKEN", "short")
    assert client.get("/admin").status_code == 404


def test_the_password_is_needed(client, monkeypatch):
    monkeypatch.setenv("ADMIN_TOKEN", TOKEN)
    page = client.get("/admin")
    assert page.status_code == 200 and TOKEN not in page.text and page.headers["cache-control"] == "no-store"
    assert client.get("/admin/chat").status_code == 401
    assert client.get("/admin/chat", headers={"Authorization": "Bearer wrong-password-here"}).status_code == 401


def test_it_shows_what_is_said_but_not_the_pin(client, monkeypatch):
    monkeypatch.setenv("ADMIN_TOKEN", TOKEN)
    with client.websocket_connect("/ws") as a:
        a.send_json({"t": "create", "name": "Aman", "livery": "classic", "v": PROTOCOL})
        pin = recv_until(a, "welcome")["room"]["pin"]
        a.send_json({"t": "chat", "k": "t", "x": "race me", "c": 1})
        recv_until(a, "chat")
        a.send_json({"t": "chat", "k": "q", "i": 0, "c": 2})
        recv_until(a, "chat")
        r = client.get("/admin/chat", headers={"Authorization": "Bearer " + TOKEN})
    assert r.status_code == 200
    d = r.json()
    assert d["stats"] == {"rooms": 1, "players": 1, "online": 1, "racing": 0, "voice": 0, "turn": False, "publicRooms": 0, "publicPeople": 0, "bots": 0, "publicMax": 0, "reports": 0, "reportsForwarding": False}
    assert d["public"] == [] and d["reports"] == []
    [room] = d["rooms"]
    assert [(m["name"], m["k"], m.get("x"), m.get("i")) for m in room["chat"]] == [("Aman", "t", "race me", None), ("Aman", "q", None, 0)]
    assert pin not in r.text and "testclient" not in r.text  # (no PIN, no address)


def test_it_shows_hidden_words_to_the_operator_only(client, monkeypatch):
    monkeypatch.setenv("ADMIN_TOKEN", TOKEN)
    with client.websocket_connect("/ws") as a:
        a.send_json({"t": "create", "name": "Aman", "livery": "classic", "v": PROTOCOL})
        pin = recv_until(a, "welcome")["room"]["pin"]
        a.send_json({"t": "chat", "k": "t", "x": "fuck   this\u202e lap", "c": 1})
        seen = recv_until(a, "chat")["x"]
        a.send_json({"t": "chat", "k": "t", "x": "nice lap", "c": 2})
        recv_until(a, "chat")
        with client.websocket_connect("/ws") as b:
            b.send_json({"t": "join", "pin": pin, "name": "Riya", "livery": "classic", "v": PROTOCOL})
            late = recv_until(b, "welcome")
            r = client.get("/admin/chat", headers={"Authorization": "Bearer " + TOKEN})
    assert seen == "**** this lap"
    assert "**** this lap" in str(late) and "fuck" not in str(late)  # (a late joiner gets the room's chat as players saw it)
    [first, second] = r.json()["rooms"][0]["chat"]
    assert first["x"] == "**** this lap" and first["said"] == "fuck this lap"  # (tidied, words left in)
    assert second["x"] == "nice lap" and "said" not in second


def test_guessing_the_password_is_limited(client, monkeypatch):
    monkeypatch.setenv("ADMIN_TOKEN", TOKEN)
    for _ in range(main.ADMIN_FAILS):
        assert client.get("/admin/chat", headers={"Authorization": "Bearer nope-nope-nope"}).status_code == 401
    # (even the right one waits out the minute)
    assert client.get("/admin/chat", headers={"Authorization": "Bearer " + TOKEN}).status_code == 429


def test_a_players_report_shows_on_the_page_with_what_they_said(client, monkeypatch):
    monkeypatch.setenv("ADMIN_TOKEN", TOKEN)
    monkeypatch.setattr(main.reports, "key", "")  # (memory only: nothing sent anywhere from a test)
    with client.websocket_connect("/ws") as a:
        a.send_json({"t": "create", "name": "Aman", "livery": "classic", "v": PROTOCOL, "dev": "aman-device-id-0123456789"})
        pin = recv_until(a, "welcome")["room"]["pin"]
        with client.websocket_connect("/ws") as b:
            b.send_json({"t": "join", "pin": pin, "name": "Riya", "livery": "classic", "v": PROTOCOL, "dev": "riya-device-id-0123456789"})
            riya = recv_until(b, "welcome")["pid"]
            b.send_json({"t": "chat", "k": "t", "x": "you suck lol", "c": 1})
            recv_until(a, "chat")
            a.send_json({"t": "report", "p": riya, "r": "abuse"})
            assert recv_until(a, "reported") == {"t": "reported", "p": riya, "ok": True}
            r = client.get("/admin/chat", headers={"Authorization": "Bearer " + TOKEN})
    d = r.json()
    assert d["stats"]["reports"] == 1 and d["stats"]["reportsForwarding"] is False
    [rep] = d["reports"]
    assert rep["reason"] == "abuse" and rep["reporter"]["name"] == "Aman" and rep["reported"]["name"] == "Riya"
    assert [line.get("said") or line["x"] for line in rep["lines"]] == ["you suck lol"]
    assert rep["forwarded"] is None and pin not in r.text and "device-id" not in r.text
