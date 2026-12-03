"""Blocking and reporting players: the server's half (the game's: src/ui/players.js).

Block: a player hides someone's chat and voice for themselves, in this room
and whenever they meet again. Each browser makes a random device id once and
sends it when it joins (src/net/device.js). The server keeps only a hash of
it (`dev`), never sends it to anyone, and answers a block with a key made
from both players' hashes (block_key). The browser keeps its keys and hands
them back in every room it joins; the server tells it which of the players
there they match. A key means nothing to anyone else: making one takes both
devices' hashes, which only the server has.

Report: the reported player's recent messages in the room, as they typed
them, go to the operator (Reports.add): in memory for /admin, and, with
REPORTS_KEY set, to the website's API, which keeps them for 90 days
(api/src/routes/reports.js). Reports from two different devices in one room
switch the reported player's typed chat off for the rest of their time
online (and a name reported by both becomes one of the game's own).
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import secrets
import time
import urllib.request
from collections import deque
from typing import Any, Callable

DEVICE_ID = re.compile(r"^[A-Za-z0-9_-]{16,64}$")  # what a browser makes: 16 random bytes, base64url
KEY_CHARS = 12  # a block key: 72 bits of a hash, plenty for a list of a hundred
KEY = re.compile(r"^[A-Za-z0-9_-]{%d}$" % KEY_CHARS)
MAX_BLOCKS = 100  # keys one browser hands back (one `blocks` message stays under the 2 KB limit)
REASONS = ("abuse", "sexual", "spam", "name", "other")
REPORTS_TO_ACT = 2  # different devices reporting one player in a room: their typed chat goes off
REPORT_LINES = 10  # the reported player's latest messages that go with a report
REPORT_GONE_MS = 10 * 60_000  # someone who has left the room can still be reported (or blocked) this long
REPORTS_KEPT = 200  # in memory, for /admin
REPORTS_URL = "https://autorush.autos/api/reports"
POST_TIMEOUT_S = 8.0


def device_hash(raw: Any) -> str:
    """A device's id as the server keeps it: a hash, never the id itself. A
    browser that sends none (an older build) gets a random one: its blocks
    last as long as its seat."""
    if isinstance(raw, str) and DEVICE_ID.match(raw):
        return hashlib.sha256(f"autorush-dev|{raw}".encode()).hexdigest()[:24]
    return secrets.token_hex(12)


def block_key(blocker: str, blocked: str) -> str:
    """The key one device keeps for having blocked another (by their hashes)."""
    digest = hashlib.sha256(f"autorush-block|{blocker}|{blocked}".encode()).digest()
    return base64.urlsafe_b64encode(digest).decode()[:KEY_CHARS]


def clean_keys(raw: Any) -> dict[str, None]:
    """Block keys a browser handed back (an ordered set): well-formed ones only, the newest MAX_BLOCKS."""
    if not isinstance(raw, list):
        return {}
    keys = [k for k in raw[-MAX_BLOCKS * 2 :] if isinstance(k, str) and KEY.match(k)]
    return dict.fromkeys(keys[-MAX_BLOCKS:])


def clean_reason(raw: Any) -> str:
    return raw if raw in REASONS else "other"


class Reports:
    """Reports as they come in: the latest REPORTS_KEPT in memory (for /admin),
    each also sent to the website's API when REPORTS_KEY is set (in a thread:
    the event loop never waits on it). `post` is swappable for tests."""

    def __init__(self, url: str = "", key: str = "", run: Callable[[Callable[[], None]], Any] | None = None):
        self.url = url
        self.key = key
        self.run = run  # how to run a send off the event loop (main.py: the loop's executor); None: at once
        self.recent: deque[dict] = deque(maxlen=REPORTS_KEPT)
        self.count = 0
        self.sent = 0
        self.failed = 0

    @classmethod
    def from_env(cls) -> "Reports":
        key = os.environ.get("REPORTS_KEY", "").strip()
        url = os.environ.get("REPORTS_URL", "").strip() or REPORTS_URL
        return cls(url, key if len(key) >= 16 else "")

    @property
    def forwarding(self) -> bool:
        return bool(self.url and self.key)

    def add(self, report: dict) -> None:
        self.count += 1
        item = {**report, "forwarded": None}
        self.recent.append(item)
        if not self.forwarding:
            return

        def send() -> None:
            ok = self.post(report)
            item["forwarded"] = ok
            if ok:
                self.sent += 1
            else:
                self.failed += 1

        if self.run is None:
            send()
        else:
            self.run(send)

    def post(self, report: dict) -> bool:
        """One report to the API (blocking). Tried twice; False if it never got there."""
        body = json.dumps(report, separators=(",", ":")).encode()
        for attempt in range(2):
            req = urllib.request.Request(
                self.url,
                data=body,
                method="POST",
                headers={"Authorization": f"Bearer {self.key}", "Content-Type": "application/json", "User-Agent": "autorush-race-server"},
            )
            try:
                with urllib.request.urlopen(req, timeout=POST_TIMEOUT_S) as r:
                    if 200 <= r.status < 300:
                        return True
            except Exception as err:  # (offline, a 5xx, a timeout: once more, then give up)
                print("report not sent:", repr(err), flush=True)
            if attempt == 0:
                time.sleep(1.0)
        return False

    def for_admin(self, now_unix_ms: float) -> list[dict]:
        """Newest first, with how long ago (s)."""
        out = []
        for r in reversed(self.recent):
            out.append({**r, "ago": round(max(0.0, now_unix_ms - r["at"]) / 1000)})
        return out
