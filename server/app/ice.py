"""How players' browsers find each other for voice chat.

The sound goes straight from browser to browser (WebRTC); this server
carries only the few setup messages. To find a direct path through home
and mobile routers, each browser asks a STUN server for its public address
(Cloudflare's is free and unlimited). Some networks allow no direct path
at all (strict mobile carriers, offices, some school Wi-Fi): there the
sound has to go through a TURN relay.

With TURN_KEY_ID and TURN_KEY_API_TOKEN set (a Cloudflare Realtime TURN
key, made in the dashboard's Realtime section; see server/README.md), each room gets
its own short-lived TURN credentials, minted on the first voice join.
Browsers still use a direct path whenever there is one; the relay only
carries the pairs that can't connect any other way. Without the key, voice
works wherever a direct path exists, which is most networks.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import time
import urllib.request
from typing import Any, Callable

STUN = [{"urls": ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"]}]
TURN_API = "https://rtc.live.cloudflare.com/v1/turn/keys/{key}/credentials/generate-ice-servers"
TURN_TTL_S = 24 * 3600  # Cloudflare allows up to 48 hours
TURN_REFRESH_S = 2 * 3600  # a room's credentials are renewed when they have less than this left
RETRY_S = 60.0  # after a failed fetch, STUN only for this long before trying again
FETCH_TIMEOUT_S = 5.0


def _fetch(key_id: str, token: str, ttl: int) -> Any:
    """Cloudflare's credential call (blocking: run in a thread)."""
    req = urllib.request.Request(
        TURN_API.format(key=key_id),
        data=json.dumps({"ttl": ttl}).encode(),
        method="POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=FETCH_TIMEOUT_S) as r:
        return json.loads(r.read().decode())


def _port(url: str) -> int | None:
    m = re.match(r"^(?:stuns?|turns?):(?:\[[^\]]*\]|[^:?]*):(\d+)", url)
    return int(m.group(1)) if m else None


def tidy(answer: Any) -> list[dict] | None:
    """Cloudflare's answer as a browser's iceServers: STUN first, then one
    TURN address each over UDP, TCP and TLS (on 443 when offered: it gets
    through the strictest firewalls). Port 53 goes: browsers block it, and
    an address that never answers only delays finding a path. None if the
    answer has no usable TURN in it."""
    servers = answer.get("iceServers") if isinstance(answer, dict) else None
    if not isinstance(servers, list):
        return None
    stun: list[str] = []
    turn: dict[str, tuple[str, str, str]] = {}  # udp / tcp / tls -> (url, username, credential)
    for s in servers:
        if not isinstance(s, dict):
            continue
        urls = s.get("urls")
        urls = [urls] if isinstance(urls, str) else urls if isinstance(urls, list) else []
        for url in urls:
            if not isinstance(url, str) or _port(url) == 53:
                continue
            if url.startswith("stun:"):
                stun.append(url)
            elif url.startswith(("turn:", "turns:")):
                user, cred = s.get("username"), s.get("credential")
                if not isinstance(user, str) or not isinstance(cred, str):
                    continue
                kind = "tls" if url.startswith("turns:") else "tcp" if "transport=tcp" in url else "udp"
                better = kind not in turn or (kind == "tls" and _port(url) == 443)
                if better:
                    turn[kind] = (url, user, cred)
    if not turn:
        return None
    out: list[dict] = [{"urls": stun[:1] or STUN[0]["urls"][:1]}]
    for kind in ("udp", "tcp", "tls"):
        if kind in turn:
            url, user, cred = turn[kind]
            out.append({"urls": [url], "username": user, "credential": cred})
    return out


class IceServers:
    """The iceServers a room's players get when they join voice."""

    def __init__(self, key_id: str | None = None, token: str | None = None, fetch: Callable | None = None):
        self.key_id = (os.environ.get("TURN_KEY_ID", "") if key_id is None else key_id).strip()
        self.token = (os.environ.get("TURN_KEY_API_TOKEN", "") if token is None else token).strip()
        self.fetch = fetch or _fetch
        self.minted = 0  # credentials fetched (shown on /health)

    @property
    def turn(self) -> bool:
        return bool(self.key_id and self.token)

    async def for_room(self, room: Any) -> list[dict]:
        if not self.turn:
            return STUN
        now = time.monotonic()
        if room.ice_cache and now < room.ice_cache[0]:
            return room.ice_cache[1]
        task = room.ice_task
        if task is None or task.done():
            task = room.ice_task = asyncio.ensure_future(self._mint(room))
        # (several players joining at once share one fetch)
        return await asyncio.shield(task)

    async def _mint(self, room: Any) -> list[dict]:
        try:
            answer = await asyncio.to_thread(self.fetch, self.key_id, self.token, TURN_TTL_S)
            servers = tidy(answer)
            if servers is None:
                raise ValueError("no TURN servers in the answer")
            self.minted += 1
            room.ice_cache = (time.monotonic() + TURN_TTL_S - TURN_REFRESH_S, servers)
            return servers
        except Exception as err:  # Cloudflare down or the key revoked: voice still works where it can
            print("TURN credentials failed:", repr(err)[:200])
            room.ice_cache = (time.monotonic() + RETRY_S, STUN)
            return STUN
