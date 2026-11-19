"""A new version of the server being deployed: everyone is told first, races
may finish, and only then do the sockets close (with UPDATE_CLOSE, which the
game takes as "reload", not "reconnect")."""

import asyncio
import json
import os
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path

import pytest

from app.rooms import FINISH_GRACE_MS, LOAD_TIMEOUT_MS, PROTOCOL, UPDATE_CLOSE, UPDATE_LAST_MS, UPDATE_NOTICE_MS, GameError

from test_rooms import FakeConn, make_room, start_race


def updates(conn):
    return [m for m in conn.sent if m["t"] == "update"]


def test_a_room_between_races_hears_of_the_update_and_closes_after_a_moment_to_read_it():
    lobby, room, players, conns = make_room(2)
    lobby.drain(1000, 1000 + 25_000)
    for c in conns:
        assert updates(c) == [{"t": "update", "in": UPDATE_NOTICE_MS // 1000}]
        assert c.closed is None
    lobby.tick(1000 + UPDATE_NOTICE_MS - 100)
    assert conns[0].closed is None, "not before the countdown is over"
    lobby.tick(1000 + UPDATE_NOTICE_MS)
    for c in conns:
        assert updates(c)[-1] == {"t": "update", "now": True}
        assert c.closed == UPDATE_CLOSE
    assert room.pin not in lobby.rooms


def test_a_race_on_runs_to_its_finish_first_then_the_results_get_their_moment():
    lobby, room, players, conns = make_room(2)
    race_id, go_at = start_race(room, players, conns, now=1000.0, laps=1)
    lobby.drain(go_at + 1000, go_at + 1000 + 290_000)
    assert updates(conns[0]) == [{"t": "update", "race": True, "in": 290}]
    # racing on: nothing closes
    lobby.tick(go_at + 60_000)
    assert conns[0].closed is None and room.phase == "racing"
    # both finish: the results, then the countdown
    for p in players:
        room.handle(p, {"t": "finish", "race": race_id, "time": 61.0, "best": 61.0}, go_at + 61_000)
    lobby.tick(go_at + 61_100)
    assert room.phase == "lobby"
    assert updates(conns[1])[-1] == {"t": "update", "in": UPDATE_NOTICE_MS // 1000}
    assert any(m["t"] == "results" for m in conns[1].sent)
    lobby.tick(go_at + 61_100 + UPDATE_NOTICE_MS)
    assert conns[1].closed == UPDATE_CLOSE


def test_a_race_that_cannot_finish_in_time_gets_a_last_warning_and_closes_at_the_deadline():
    lobby, room, players, conns = make_room(2)
    race_id, go_at = start_race(room, players, conns, now=1000.0, laps=1)
    by = go_at + 30_000
    lobby.drain(go_at, by)
    lobby.tick(by - UPDATE_LAST_MS - 100)
    assert updates(conns[0]) == [{"t": "update", "race": True, "in": 30}]
    lobby.tick(by - UPDATE_LAST_MS)
    assert updates(conns[0])[-1] == {"t": "update", "in": UPDATE_LAST_MS // 1000}
    lobby.tick(by)
    assert conns[0].closed == UPDATE_CLOSE and room.pin not in lobby.rooms


def test_the_countdown_never_runs_past_the_deadline():
    lobby, room, players, conns = make_room(2)
    lobby.drain(1000, 1000 + 6_000)  # (a host's short shutdown delay)
    assert updates(conns[0]) == [{"t": "update", "in": 6}]
    lobby.tick(1000 + 6_000)
    assert conns[0].closed == UPDATE_CLOSE


def test_nobody_new_comes_in_and_no_new_race_starts_while_it_updates():
    lobby, room, players, conns = make_room(2)
    lobby.drain(1000, 1000 + 25_000)
    with pytest.raises(GameError) as e:
        lobby.create({"t": "create", "name": "Late", "livery": "classic", "v": PROTOCOL}, FakeConn(), "5.5.5.5", 1000)
    assert e.value.code == "updating"
    with pytest.raises(GameError) as e:
        lobby.join({"t": "join", "pin": room.pin, "name": "Late", "livery": "classic", "v": PROTOCOL}, FakeConn(), "5.5.5.5", 1000)
    assert e.value.code == "updating"
    with pytest.raises(GameError) as e:
        room.handle(players[0], {"t": "start"}, 1000)
    assert e.value.code == "updating" and room.phase == "lobby"


# ----------------------------------------------- the real thing: SIGTERM to uvicorn

def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def run_server(port, grace):
    """The server as Render starts it (render.yaml startCommand), in its own process."""
    env = {**os.environ, "SHUTDOWN_GRACE_S": str(grace), "PROXY_HOPS": "0"}
    return subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port), "--ws-max-size", "4096", "--no-server-header"],
        cwd=Path(__file__).resolve().parents[1],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
    )


def wait_up(port, proc):
    for _ in range(100):
        if proc.poll() is not None:
            raise AssertionError(proc.stdout.read().decode())
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                return
        except OSError:
            time.sleep(0.1)
    raise AssertionError("the server didn't start")


def test_sigterm_tells_a_room_first_then_closes_it_as_updated():
    websockets = pytest.importorskip("websockets")
    port = free_port()
    proc = run_server(port, grace=4)
    try:
        wait_up(port, proc)

        async def player():
            async with websockets.connect(f"ws://127.0.0.1:{port}/ws") as ws:
                await ws.send(json.dumps({"t": "create", "name": "Racer", "livery": "classic", "v": PROTOCOL}))
                while json.loads(await ws.recv())["t"] != "welcome":
                    pass
                t0 = time.monotonic()
                proc.send_signal(signal.SIGTERM)
                seen = []
                try:
                    while True:
                        seen.append(json.loads(await ws.recv()))
                except websockets.ConnectionClosed as closed:
                    return seen, closed.rcvd.code if closed.rcvd else None, time.monotonic() - t0

        seen, code, took = asyncio.run(player())
        updates_seen = [m for m in seen if m["t"] == "update"]
        assert updates_seen[0] == {"t": "update", "in": 4}, seen
        assert updates_seen[-1] == {"t": "update", "now": True}
        assert code == UPDATE_CLOSE
        assert 3 < took < 8, f"closed after {took:.1f} s: told first, then the countdown"
        assert proc.wait(timeout=10) is not None
    finally:
        if proc.poll() is None:
            proc.kill()


def test_sigterm_with_nobody_in_a_room_stops_at_once():
    port = free_port()
    proc = run_server(port, grace=20)
    try:
        wait_up(port, proc)
        t0 = time.monotonic()
        proc.send_signal(signal.SIGTERM)
        proc.wait(timeout=10)
        assert time.monotonic() - t0 < 3
    finally:
        if proc.poll() is None:
            proc.kill()
