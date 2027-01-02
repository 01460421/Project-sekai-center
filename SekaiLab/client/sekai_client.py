"""Test client for the SekaiLab server (real network: HTTP via httpx, rooms via WebSocket).

Library use:
    c = SekaiClient("http://127.0.0.1:8000"); await c.register("alice")
    await c.join(room_id); await c.send({"type": "ready"}); msg = await c.recv_until("start")

CLI (simulate several players in one room against a running server):
    python client/sekai_client.py --server http://127.0.0.1:8000 --admin-token X --players 3 --music 1 --difficulty expert
"""
from __future__ import annotations

import argparse
import asyncio
import json
import random

import httpx
import websockets


class SekaiClient:
    def __init__(self, base_url: str, admin_token: str | None = None):
        self.base = base_url.rstrip("/")
        self.http = httpx.AsyncClient(base_url=self.base, timeout=30)
        self.admin = {"X-Admin-Token": admin_token} if admin_token else {}
        self.token = self.user_id = None
        self.ws = None

    @property
    def auth(self):
        return {"Authorization": f"Bearer {self.token}"}

    async def _ok(self, r: httpx.Response):
        if r.status_code >= 400:
            raise RuntimeError(f"{r.request.method} {r.request.url.path} -> {r.status_code} {r.text}")
        return r.json()

    async def register(self, name: str):
        d = await self._ok(await self.http.post("/api/accounts", json={"name": name}))
        self.token, self.user_id = d["token"], d["user_id"]
        return d

    async def get(self, path, **kw):
        return await self._ok(await self.http.get(path, headers=self.auth, **kw))

    async def post(self, path, body=None):
        return await self._ok(await self.http.post(path, headers=self.auth, json=body))

    async def put(self, path, body=None):
        return await self._ok(await self.http.put(path, headers=self.auth, json=body))

    async def admin_post(self, path, body):
        return await self._ok(await self.http.post(path, headers=self.admin, json=body))

    async def admin_put(self, path, body):
        return await self._ok(await self.http.put(path, headers=self.admin, json=body))

    # ---- rooms ----------------------------------------------------------------------
    async def join(self, room_id: str):
        url = self.base.replace("http", "ws", 1) + f"/ws/rooms/{room_id}"
        self.ws = await websockets.connect(url)
        await self.send({"type": "auth", "token": self.token})
        return await self.recv_until("room_state")

    async def send(self, msg: dict):
        await self.ws.send(json.dumps(msg))

    async def recv(self, timeout: float = 10) -> dict:
        return json.loads(await asyncio.wait_for(self.ws.recv(), timeout))

    async def recv_until(self, t: str, timeout: float = 10, max_msgs: int = 200) -> dict:
        for _ in range(max_msgs):
            m = await self.recv(timeout)
            if m["type"] == t:
                return m
            if m["type"] == "error" and t != "error":
                raise RuntimeError(m["error"])
        raise RuntimeError(f"no {t} message")

    async def close(self):
        if self.ws:
            await self.ws.close()
        await self.http.aclose()


async def setup_player(server: str, admin: str, name: str, card_pool: list[dict], rarities: dict) -> SekaiClient:
    """Register a player, grant five max-trained cards of distinct characters, activate deck 1."""
    c = SekaiClient(server, admin)
    await c.register(name)
    chosen, chars = [], set()
    for card in random.sample(card_pool, len(card_pool)):
        if card["characterId"] not in chars:
            chosen.append(card); chars.add(card["characterId"])
        if len(chosen) == 5:
            break
    for card in chosen:
        rar = rarities[card["cardRarityType"]]
        await c.admin_post(f"/admin/users/{c.user_id}/cards", {
            "card_id": card["id"], "level": rar.get("trainingMaxLevel") or rar["maxLevel"],
            "skill_level": rar["maxSkillLevel"], "special_training": rar.get("trainingMaxLevel") is not None})
    await c.put("/api/me/decks/1", {"card_ids": [x["id"] for x in chosen]})
    await c.put("/api/me/active_deck/1")
    return c


def simulate_judgements(total: int, rng: random.Random, skill: float) -> list[str]:
    """Per-note judgements for a bot with the given accuracy (0..1)."""
    out = []
    for _ in range(total):
        x = rng.random()
        out.append("perfect" if x < skill else "great" if x < skill + (1 - skill) * .6
                   else "good" if x < skill + (1 - skill) * .8 else "miss")
    return out


async def play(c: SekaiClient, total: int, skill: float, seed: int, steps: int = 10) -> dict:
    """Send progress updates while 'playing', then the final result."""
    rng = random.Random(seed)
    judges = simulate_judgements(total, rng, skill)
    counts = dict.fromkeys(("perfect", "great", "good", "bad", "miss"), 0)
    combo = max_combo = 0
    for i, j in enumerate(judges, 1):
        counts[j] += 1
        combo = combo + 1 if j in ("perfect", "great", "good") else 0
        max_combo = max(max_combo, combo)
        if i % max(1, total // steps) == 0:
            await c.send({"type": "progress", **counts, "combo": combo})
    await c.send({"type": "finish", **counts, "max_combo": max_combo})
    return {**counts, "max_combo": max_combo}


async def run_room(server: str, admin: str, players: int, music: int, difficulty: str, lobby: int = 1) -> dict:
    boot = SekaiClient(server, admin)
    cards = []
    off = 0
    while True:
        page = (await boot._ok(await boot.http.get("/api/master/cards", params={"offset": off, "limit": 1000})))
        cards += page; off += len(page)
        if len(page) < 1000:
            break
    rarities = {r["cardRarityType"]: r for r in await boot._ok(await boot.http.get("/api/master/cardRarities"))}
    await boot.close()
    pool = [c for c in cards if c["cardRarityType"] in ("rarity_3", "rarity_4")]
    clients = [await setup_player(server, admin, f"bot{i}", pool, rarities) for i in range(players)]
    host = clients[0]
    room = await host.post("/api/rooms", {"lobby_id": lobby, "music_id": music, "difficulty": difficulty})
    for c in clients:
        await c.join(room["id"])
    for c in clients:
        await c.send({"type": "ready"})
    await asyncio.sleep(0.2)
    await host.send({"type": "start"})
    starts = await asyncio.gather(*(c.recv_until("start") for c in clients))
    total = starts[0]["total_notes"]
    sent = await asyncio.gather(*(play(c, total, skill=0.6 + 0.08 * i, seed=i) for i, c in enumerate(clients)))
    results = await asyncio.gather(*(c.recv_until("result", timeout=30) for c in clients))
    for c in clients:
        await c.close()
    return {"room": room["id"], "total_notes": total, "sent": sent, "ranking": results[0]["ranking"],
            "all_clients_same_ranking": all(r["ranking"] == results[0]["ranking"] for r in results)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--server", default="http://127.0.0.1:8000")
    ap.add_argument("--admin-token", required=True)
    ap.add_argument("--players", type=int, default=3)
    ap.add_argument("--music", type=int, default=1)
    ap.add_argument("--difficulty", default="expert")
    a = ap.parse_args()
    out = asyncio.run(run_room(a.server, a.admin_token, a.players, a.music, a.difficulty))
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
