"""Event prizes online (prizes.py): Dr. D's auto only with its winner's pass."""

import pytest

from app import prizes
from app.rooms import LIVERIES, PROTOCOL, Lobby, clean_livery
from tests.test_rooms import FakeConn

KEY = "prize-key-for-the-tests-0123456789"
WIN = "AbCdEfGhIjKlMnOp"  # a win's id (16 base64url characters, as the API makes them)


@pytest.fixture
def key(monkeypatch):
    monkeypatch.setenv("PRIZE_KEY", KEY)
    return KEY


def test_the_api_and_the_server_sign_alike():
    # (the same pass node makes in api/test/prizes.test.js for this key and win)
    good = prizes.make_pass(KEY, "drd", WIN)
    assert good == "drd.AbCdEfGhIjKlMnOp.o5Amf6aWuhSyXNWKt-P9ehANW-baKUPBmvI1jFD7pfw"
    assert prizes.PASS.match(good)
    assert prizes.pass_ok("drd", good, KEY)
    assert not prizes.pass_ok("drd", good, "another-key-0123456789")
    assert not prizes.pass_ok("drd", good[:-1] + ("A" if good[-1] != "A" else "B"), KEY)
    assert not prizes.pass_ok("drd", prizes.make_pass(KEY, "drd", "XbCdEfGhIjKlMnOp")[:-43] + good[-43:], KEY)
    assert not prizes.pass_ok("drd", None, KEY)
    assert not prizes.pass_ok("drd", "drd", KEY)
    # (a pass for one prize isn't one for another, nor for a sold auto)
    assert not prizes.pass_ok("classic", prizes.make_pass(KEY, "classic", WIN), KEY)
    assert not prizes.pass_ok("drd", prizes.make_pass(KEY, "xmas", WIN), KEY)


def test_a_prize_needs_its_pass_and_the_key(key, monkeypatch):
    good = prizes.make_pass(key, "drd", WIN)
    assert clean_livery("drd", good) == "drd"
    assert clean_livery("drd") == LIVERIES[0]
    assert clean_livery("drd", "drd.AbCdEfGhIjKlMnOp." + "x" * 43) == LIVERIES[0]
    assert clean_livery("mumbai", "anything") == "mumbai"
    assert clean_livery("<script>", good) == LIVERIES[0]
    # without the key set (or a short one), nobody drives a prize online
    monkeypatch.setenv("PRIZE_KEY", "short")
    assert clean_livery("drd", good) == LIVERIES[0]
    monkeypatch.delenv("PRIZE_KEY")
    assert clean_livery("drd", good) == LIVERIES[0]


def test_in_a_room_everyone_sees_the_winner_in_it_and_a_faker_in_the_first_auto(key):
    lobby = Lobby()
    conns = [FakeConn() for _ in range(3)]
    good = prizes.make_pass(key, "drd", WIN)
    room, winner = lobby.create({"t": "create", "name": "Winner", "livery": "drd", "pass": good, "v": PROTOCOL}, conns[0], "9.9.9.9", 0.0)
    _, faker = lobby.join({"t": "join", "pin": room.pin, "name": "Faker", "livery": "drd", "v": PROTOCOL}, conns[1], "1.2.3.4", 0.0)
    _, copier = lobby.join({"t": "join", "pin": room.pin, "name": "Copier", "livery": "drd", "pass": "drd.AbCdEfGhIjKlMnOp." + good[-43:-1] + "Q", "v": PROTOCOL}, conns[2], "1.2.3.5", 0.0)
    assert (winner.livery, faker.livery, copier.livery) == ("drd", LIVERIES[0], LIVERIES[0])
    seen = {p["name"]: p["livery"] for p in conns[1].last("room")["room"]["players"]}
    assert seen == {"Winner": "drd", "Faker": LIVERIES[0], "Copier": LIVERIES[0]}
    # changing auto in the room: the same rule
    room.handle(faker, {"t": "livery", "livery": "drd"}, 1.0)
    assert faker.livery == LIVERIES[0]
    room.handle(faker, {"t": "livery", "livery": "drd", "pass": good}, 2.0)
    assert faker.livery == "drd"  # (a real pass: the server can't tell whose; the game keeps its own)
    room.handle(winner, {"t": "livery", "livery": "pink"}, 3.0)
    assert winner.livery == "pink"


def test_play_online_and_its_bots(key):
    lobby = Lobby()
    good = prizes.make_pass(key, "drd", WIN)
    conn = FakeConn()
    room, me = lobby.find({"t": "find", "name": "Winner", "livery": "drd", "pass": good, "v": PROTOCOL, "wait": 10, "size": 8}, conn, "9.9.9.9", 0.0)
    assert me.livery == "drd"
    # bots never drive an event's auto
    bots = [room.add_bot(0.0) for _ in range(3)]
    for _ in range(200):
        bots[0].livery = None
        room.players.pop(bots[0].pid, None)
        bots[0] = room.add_bot(0.0)
        assert bots[0].livery in LIVERIES
    assert "drd" not in LIVERIES
