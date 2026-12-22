"""Event prizes online: autos won in an event (src/progress/prizes.js), driven only by their winners.

The website's API records a win and answers with a pass, `<prize>.<win id>.<signature>`,
signed with PRIZE_KEY (api/src/routes/prizes.js). The game hands it over with its auto when it
creates, joins or finds a room, or changes auto in one. Here the same key checks it: a prize
without a good pass seats the racer in the first auto, so nobody who hasn't won drives a
prize online, whatever their save says, and everyone in the room sees the same. Without
PRIZE_KEY set, no prize is driven online. Bots never drive one (rooms.py picks theirs from
LIVERIES only). Older builds that don't know a prize draw the first auto for it themselves.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import re
from typing import Any

# (an event's autos go here as well as in src/progress/prizes.js PRIZES: Doomsday's, then Christmas's three)
PRIZE_LIVERIES = ("drd", "barasingha", "taara", "christmas-baba")
MIN_KEY = 16
PASS = re.compile(r"^([a-z0-9-]{1,24})\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{43})$")


def prize_key() -> str:
    key = os.environ.get("PRIZE_KEY", "").strip()
    return key if len(key) >= MIN_KEY else ""


def make_pass(key: str, prize: str, win_id: str) -> str:
    """The pass the API makes for a win (tests, and to check the two agree)."""
    sig = hmac.new(key.encode(), f"autorush-prize|{prize}|{win_id}".encode(), hashlib.sha256).digest()
    return f"{prize}.{win_id}.{base64.urlsafe_b64encode(sig).decode().rstrip('=')}"


def pass_ok(prize: str, raw: Any, key: str | None = None) -> bool:
    """Whether `raw` is a good pass for `prize`."""
    key = prize_key() if key is None else key
    if not key or prize not in PRIZE_LIVERIES or not isinstance(raw, str):
        return False
    m = PASS.match(raw)
    if not m or m.group(1) != prize:
        return False
    return hmac.compare_digest(make_pass(key, prize, m.group(2)), raw)
