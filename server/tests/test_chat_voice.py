"""Room chat, quick chat and voice chat: the server's half (rooms.py)."""

import json

from app.rooms import CHAT_BURST, CHAT_KEEP, CHAT_REFILL_MS, FEATURES, PROTOCOL, Lobby
from test_rooms import FakeConn, make_room, start_race


def chats(conn):
    return [m for m in conn.sent if m["t"] == "chat"]


def test_the_welcome_lists_chat_and_voice():
    assert {"chat", "voice"} <= set(FEATURES)
    _, _, _, conns = make_room(1)
    assert {"chat", "voice"} <= set(conns[0].last("welcome")["features"])


def test_a_message_reaches_everyone_in_the_room_and_comes_back_to_the_sender_as_its_receipt():
    _, room, players, conns = make_room(3)
    room.handle(players[1], {"t": "chat", "k": "t", "x": "  wait   for me  ", "c": 7}, 10)
    for c in conns:
        m = chats(c)[-1]
        assert m == {"t": "chat", "n": 1, "p": players[1].pid, "name": "P1", "lv": "mumbai", "co": players[1].color, "k": "t", "x": "wait for me", "c": 7}


def test_messages_are_numbered_across_the_room_in_order():
    _, room, players, conns = make_room(2)
    room.handle(players[0], {"t": "chat", "k": "q", "i": 0, "c": 1}, 10)
    room.handle(players[1], {"t": "chat", "k": "e", "i": 3, "c": 1}, 11)
    room.handle(players[0], {"t": "chat", "k": "t", "x": "gg", "c": 2}, 12)
    assert [(m["n"], m["k"]) for m in chats(conns[1])] == [(1, "q"), (2, "e"), (3, "t")]


def test_quick_chat_is_an_id_never_text():
    _, room, players, conns = make_room(2)
    room.handle(players[0], {"t": "chat", "k": "q", "i": 5, "x": "sneaky text"}, 10)
    m = chats(conns[1])[-1]
    assert m["i"] == 5 and "x" not in m
    for bad in (-1, 64, 1.5, "3", None, True):
        room.handle(players[0], {"t": "chat", "k": "e", "i": bad}, 20)
    assert len(chats(conns[1])) == 1
    room.handle(players[0], {"t": "chat", "k": "html", "x": "<b>"}, 30)
    assert len(chats(conns[1])) == 1


def test_typed_text_is_cleaned_and_filtered_on_the_server():
    _, room, players, conns = make_room(2)
    room.handle(players[0], {"t": "chat", "k": "t", "x": "\u202enice\u0000 drift  you b3nch0d\n"}, 10)
    assert chats(conns[1])[-1]["x"] == "nice drift you *******"
    room.handle(players[0], {"t": "chat", "k": "t", "x": "x" * 500}, 20)
    assert len(chats(conns[1])[-1]["x"]) == 120


def test_an_empty_or_rate_limited_message_is_refused_to_the_sender_only():
    _, room, players, conns = make_room(2)
    room.handle(players[0], {"t": "chat", "k": "t", "x": " \u200b\u202e ", "c": 3}, 10)
    assert conns[0].last("chatno") == {"t": "chatno", "c": 3, "why": "empty"}
    assert chats(conns[1]) == []
    for i in range(int(CHAT_BURST)):
        room.handle(players[0], {"t": "chat", "k": "e", "i": 0, "c": 10 + i}, 100)
    room.handle(players[0], {"t": "chat", "k": "e", "i": 0, "c": 99}, 100)
    assert conns[0].last("chatno") == {"t": "chatno", "c": 99, "why": "slow"}
    assert conns[1].of("chatno") == []
    assert len(chats(conns[1])) == CHAT_BURST
    # (and a moment later it can talk again)
    room.handle(players[0], {"t": "chat", "k": "e", "i": 0, "c": 100}, 100 + CHAT_REFILL_MS)
    assert chats(conns[1])[-1]["c"] == 100


def test_chat_works_in_the_lobby_and_during_a_race_for_everyone_in_the_room():
    lobby, room, players, conns = make_room(2)
    start_race(room, players, conns)
    late = FakeConn()
    _, p3 = lobby.join({"t": "join", "pin": room.pin, "name": "Late", "v": PROTOCOL}, late, "5.5.5.5", 2000)
    room.handle(players[0], {"t": "chat", "k": "q", "i": 2}, 2100)
    room.handle(p3, {"t": "chat", "k": "q", "i": 1}, 2200)
    assert [m["p"] for m in chats(late)] == [players[0].pid, p3.pid]
    assert [m["p"] for m in chats(conns[0])] == [players[0].pid, p3.pid]


def test_the_room_keeps_recent_chat_for_anyone_joining_or_coming_back():
    lobby, room, players, conns = make_room(2)
    for i in range(CHAT_KEEP + 5):
        players[i % 2].chat_limit.tokens = 5
        room.handle(players[i % 2], {"t": "chat", "k": "t", "x": f"m{i}", "c": i}, 10 + i)
    newcomer = FakeConn()
    lobby.join({"t": "join", "pin": room.pin, "name": "New", "v": PROTOCOL}, newcomer, "6.6.6.6", 100)
    history = newcomer.last("welcome")["chat"]
    assert len(history) == CHAT_KEEP and history[0]["x"] == "m5" and history[-1]["x"] == f"m{CHAT_KEEP + 4}"
    # a dropped connection resumes with what it missed, its own messages' receipts included
    room.disconnect(players[1], 200)
    room.handle(players[0], {"t": "chat", "k": "t", "x": "while you were away"}, 210)
    back = FakeConn()
    lobby.resume({"t": "resume", "pin": room.pin, "pid": players[1].pid, "token": players[1].token, "v": PROTOCOL}, back, "1.2.3.4", 220)
    history = back.last("welcome")["chat"]
    assert history[-1]["x"] == "while you were away"
    assert any(m["p"] == players[1].pid and m["c"] == CHAT_KEEP + 3 for m in history)
    # (a room nobody has spoken in sends no chat at all)
    _, _, _, quiet = make_room(1)
    assert "chat" not in quiet[0].last("welcome")


def test_a_message_carries_its_senders_name_so_it_still_reads_after_they_leave():
    _, room, players, conns = make_room(3)
    room.handle(players[2], {"t": "chat", "k": "q", "i": 0}, 10)
    room.remove(players[2], 20)
    assert room.chat[-1]["name"] == "P2" and room.chat[-1]["lv"] == "mumbai"


# ------------------------------------------------------------------ voice
def voice_of(conn, pid):
    room = conn.last("room")["room"]
    p = next(p for p in room["players"] if p["pid"] == pid)
    return p["voice"], p["mic"]


def test_joining_voice_and_muting_show_in_the_room():
    _, room, players, conns = make_room(2)
    me = players[1].pid
    assert voice_of(conns[0], me) == (False, False)
    room.handle(players[1], {"t": "voice", "on": True, "mic": True}, 10)
    assert voice_of(conns[0], me) == (True, True)
    room.handle(players[1], {"t": "voice", "on": True, "mic": False}, 20)
    assert voice_of(conns[0], me) == (True, False)
    room.handle(players[1], {"t": "voice", "on": False, "mic": True}, 30)
    assert voice_of(conns[0], me) == (False, False)  # (out of voice: no mic either)


def test_an_unchanged_voice_state_is_not_broadcast_again():
    _, room, players, conns = make_room(2)
    room.handle(players[1], {"t": "voice", "on": True, "mic": True}, 10)
    n = len(conns[0].of("room"))
    room.handle(players[1], {"t": "voice", "on": True, "mic": True, "ice": True}, 20)
    assert len(conns[0].of("room")) == n


def test_flicking_voice_on_and_off_cannot_flood_the_room_but_leaving_and_muting_always_work():
    _, room, players, conns = make_room(2)
    p = players[1]
    before = len(conns[0].of("room"))
    for i in range(200):
        room.handle(p, {"t": "voice", "on": i % 2 == 0, "mic": True}, 1000)  # all in one instant
    sent = len(conns[0].of("room")) - before
    assert sent <= 20, sent
    room.handle(p, {"t": "voice", "on": True, "mic": True}, 1000)
    room.handle(p, {"t": "voice", "on": False}, 1000)
    assert voice_of(conns[0], p.pid) == (False, False)


def test_a_reloaded_page_is_out_of_voice_until_it_joins_again():
    lobby, room, players, conns = make_room(2)
    p = players[1]
    room.handle(p, {"t": "voice", "on": True, "mic": True}, 10)
    room.disconnect(p, 20)
    assert p.voice  # (offline a moment: the seat, and its voice, are kept)
    seat = {"t": "resume", "pin": room.pin, "pid": p.pid, "token": p.token, "v": PROTOCOL}
    lobby.resume(seat, FakeConn(), "1.2.3.4", 30)  # a reload: the new page says nothing about voice
    assert (p.voice, p.mic) == (False, False)
    room.handle(p, {"t": "voice", "on": True, "mic": False}, 40)
    room.disconnect(p, 50)
    lobby.resume({**seat, "voice": True, "mic": False}, FakeConn(), "1.2.3.4", 60)  # back from a dropped connection
    assert (p.voice, p.mic) == (True, False)


def test_voice_setup_messages_go_only_to_their_player_and_only_between_players_in_voice():
    _, room, players, conns = make_room(3)
    a, b, c = players
    offer = {"k": "offer", "s": 1, "sdp": "v=0..."}
    room.handle(a, {"t": "rtc", "to": b.pid, "d": offer}, 10)
    assert conns[1].of("rtc") == []  # (nobody in voice yet)
    room.handle(a, {"t": "voice", "on": True, "mic": True}, 20)
    room.handle(a, {"t": "rtc", "to": b.pid, "d": offer}, 30)
    assert conns[1].of("rtc") == []  # (b isn't)
    room.handle(b, {"t": "voice", "on": True, "mic": False}, 40)
    room.handle(a, {"t": "rtc", "to": b.pid, "d": offer}, 50)
    assert conns[1].of("rtc") == [{"t": "rtc", "p": a.pid, "d": offer}]
    assert conns[0].of("rtc") == [] and conns[2].of("rtc") == []
    for bad in ({"t": "rtc", "to": a.pid, "d": offer}, {"t": "rtc", "to": "p99", "d": offer}, {"t": "rtc", "to": b.pid, "d": "x"}, {"t": "rtc", "to": b.pid, "d": [1, 2]}):
        room.handle(a, bad, 60)
    assert len(conns[1].of("rtc")) == 1 and conns[0].of("rtc") == []


def test_voice_setup_is_never_sent_to_a_player_in_another_room():
    lobby, room, players, conns = make_room(2)
    other_conn = FakeConn()
    other, stranger = lobby.create({"t": "create", "name": "X", "v": PROTOCOL}, other_conn, "8.8.8.8", 0)
    room.handle(players[0], {"t": "voice", "on": True}, 10)
    other.handle(stranger, {"t": "voice", "on": True}, 10)
    # (pids are per room: "p1" here is someone else's p1 there)
    room.handle(players[0], {"t": "rtc", "to": stranger.pid, "d": {"k": "offer"}}, 20)
    assert other_conn.of("rtc") == []


def test_health_counts_players_in_voice():
    lobby = Lobby()
    room, host = lobby.create({"t": "create", "name": "A", "v": PROTOCOL}, FakeConn(), "1.1.1.1", 0)
    assert lobby.stats()["voice"] == 0
    room.handle(host, {"t": "voice", "on": True}, 1)
    assert lobby.stats()["voice"] == 1


def test_chat_and_voice_messages_stay_under_the_socket_limit():
    from app.main import MAX_MESSAGE

    _, room, players, conns = make_room(2)
    players[0].name = "W" * 20
    room.handle(players[0], {"t": "chat", "k": "t", "x": "😂" * 200, "c": 999_999_999}, 10)
    assert len(json.dumps(chats(conns[1])[-1]).encode()) < MAX_MESSAGE


def test_every_player_in_a_room_has_a_colour_of_their_own():
    lobby, room, players, conns = make_room(8)
    assert sorted(p.color for p in players) == list(range(8))
    snapshot = conns[0].last("room")["room"]
    assert [p["color"] for p in snapshot["players"]] == [p.color for p in players]
    # someone leaves: the next one to join takes the colour that became free, never one in use
    gone = players[3]
    room.remove(gone, 10)
    _, newcomer = lobby.join({"t": "join", "pin": room.pin, "name": "New", "v": PROTOCOL}, FakeConn(), "7.7.7.7", 20)
    assert newcomer.color == gone.color
    assert len({p.color for p in room.players.values()}) == 8
    # and chat messages say whose colour they are in
    room.handle(newcomer, {"t": "chat", "k": "q", "i": 0}, 30)
    assert conns[0].last("chat")["co"] == newcomer.color
