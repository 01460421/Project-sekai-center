"""In-memory multi-live rooms, live synchronisation and matchmaking.

Room lifecycle:  waiting -> playing -> (results stored) -> waiting
Messages are JSON objects with a "type" field (see docs/PROTOCOL.md).
"""
from __future__ import annotations

import asyncio
import secrets
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

from .master import MasterData

JUDGES = ("perfect", "great", "good", "bad", "miss")

Send = Callable[[dict], Awaitable[None]]


class RoomError(Exception):
    pass


def technical_score(master: MasterData, j: dict[str, int], live_type: str = "rank_match") -> int:
    """Official technical score from master ingameNoteJudgeTechnicalScores (used by rank match)."""
    w = master.technical_scores(live_type)
    return sum(w[k] * j[k] for k in JUDGES)


def validate_result(msg: dict, total: int) -> tuple[dict[str, int], int]:
    """Server-side sanity checks; the chart's totalNoteCount comes from master data."""
    try:
        j = {k: int(msg[k]) for k in JUDGES}
        max_combo = int(msg["max_combo"])
    except (KeyError, TypeError, ValueError):
        raise RoomError("result needs integer perfect/great/good/bad/miss/max_combo")
    if any(v < 0 for v in j.values()) or max_combo < 0:
        raise RoomError("negative values")
    if sum(j.values()) != total:
        raise RoomError(f"judgement sum {sum(j.values())} != totalNoteCount {total}")
    if max_combo > total or max_combo > j["perfect"] + j["great"] + j["good"]:
        raise RoomError("max_combo exceeds combo-keeping judgements")
    return j, max_combo


@dataclass
class Member:
    user_id: int
    name: str
    power: int
    send: Send
    ready: bool = False
    progress: dict = field(default_factory=dict)
    result: dict | None = None


@dataclass
class Room:
    id: str
    lobby_id: int
    music_id: int
    difficulty: str
    max_players: int
    private: bool
    host_id: int | None = None
    state: str = "waiting"
    members: dict[int, Member] = field(default_factory=dict)
    started_at: float | None = None
    total_notes: int = 0
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    def public(self) -> dict[str, Any]:
        return {
            "id": self.id, "lobby_id": self.lobby_id, "music_id": self.music_id,
            "difficulty": self.difficulty, "max_players": self.max_players, "private": self.private,
            "state": self.state, "host_id": self.host_id, "total_notes": self.total_notes,
            "members": [{"user_id": m.user_id, "name": m.name, "power": m.power, "ready": m.ready}
                        for m in self.members.values()],
        }


class RoomManager:
    def __init__(self, master: MasterData, on_results: Callable[[Room, list[dict]], None],
                 start_delay: float = 3.0):
        self.master = master
        self.rooms: dict[str, Room] = {}
        self.on_results = on_results
        self.start_delay = start_delay
        cfg = master.configs
        # Matchmaking power window from master configs (interpretation of *_spread_second as milliseconds is an assumption)
        self.pw_init = int(cfg.get("multi_live_power_range_lower_limit_init", 10000))
        self.pw_spread = int(cfg.get("multi_live_power_range_lower_limit_spread", 5000))
        self.pw_spread_ms = int(cfg.get("multi_live_power_range_spread_second", 3000))

    # ---- room management ----------------------------------------------
    def create(self, lobby_id: int, music_id: int, difficulty: str, max_players: int = 5,
               private: bool = False) -> Room:
        if lobby_id not in self.master.lobbies:
            raise RoomError(f"unknown lobby {lobby_id}")
        total = self.master.total_notes(music_id, difficulty)
        if total is None:
            raise RoomError(f"no chart for music {music_id} {difficulty}")
        if not 1 <= max_players <= 5:
            raise RoomError("max_players must be 1..5")
        rid = secrets.token_hex(4)
        room = Room(rid, lobby_id, music_id, difficulty, max_players, private, total_notes=total)
        self.rooms[rid] = room
        return room

    def list(self, lobby_id: int | None = None) -> list[Room]:
        return [r for r in self.rooms.values()
                if not r.private and (lobby_id is None or r.lobby_id == lobby_id)]

    def match(self, lobby_id: int, power: int, waited_ms: int = 0) -> Room | None:
        """Pick an open room. 'random': any waiting room with space; 'power': user power must reach the
        lobby's totalPower, and rooms are preferred whose average power lies within a window that widens
        with waiting time (window parameters from master configs)."""
        lobby = self.master.lobbies.get(lobby_id)
        if not lobby:
            raise RoomError(f"unknown lobby {lobby_id}")
        if lobby["matchingLogic"] == "power" and power < lobby["totalPower"]:
            raise RoomError(f"power {power} below lobby requirement {lobby['totalPower']}")
        window = self.pw_init + self.pw_spread * (waited_ms // max(self.pw_spread_ms, 1))
        best, best_gap = None, None
        for r in self.list(lobby_id):
            if r.state != "waiting" or len(r.members) >= r.max_players or not r.members:
                continue
            avg = sum(m.power for m in r.members.values()) / len(r.members)
            gap = abs(avg - power)
            if lobby["matchingLogic"] == "power" and gap > window:
                continue
            if best is None or gap < best_gap:
                best, best_gap = r, gap
        return best

    # ---- realtime -------------------------------------------------------
    async def broadcast(self, room: Room, msg: dict, exclude: int | None = None):
        for m in list(room.members.values()):
            if m.user_id != exclude:
                try:
                    await m.send(msg)
                except Exception:
                    pass

    async def join(self, room_id: str, member: Member) -> Room:
        room = self.rooms.get(room_id)
        if not room:
            raise RoomError("room not found")
        async with room.lock:
            if member.user_id in room.members:
                raise RoomError("already in room")
            if room.state != "waiting":
                raise RoomError("live in progress")
            if len(room.members) >= room.max_players:
                raise RoomError("room full")
            room.members[member.user_id] = member
            if room.host_id is None:
                room.host_id = member.user_id
        await self.broadcast(room, {"type": "room_state", "room": room.public()})
        return room

    async def leave(self, room: Room, user_id: int):
        async with room.lock:
            room.members.pop(user_id, None)
            if not room.members:
                self.rooms.pop(room.id, None)
                return
            if room.host_id == user_id:
                room.host_id = next(iter(room.members))
            finish = room.state == "playing" and all(m.result for m in room.members.values())
        await self.broadcast(room, {"type": "member_left", "user_id": user_id, "room": room.public()})
        if finish:
            await self._finish(room)

    async def handle(self, room: Room, user_id: int, msg: dict):
        t = msg.get("type")
        me = room.members.get(user_id)
        if not me:
            raise RoomError("not in room")
        if t == "ready":
            if room.state != "waiting":
                raise RoomError("not waiting")
            me.ready = bool(msg.get("ready", True))
            await self.broadcast(room, {"type": "room_state", "room": room.public()})
        elif t == "select":
            self._host_only(room, user_id)
            if room.state != "waiting":
                raise RoomError("not waiting")
            mid, diff = int(msg["music_id"]), str(msg["difficulty"])
            total = self.master.total_notes(mid, diff)
            if total is None:
                raise RoomError(f"no chart for music {mid} {diff}")
            room.music_id, room.difficulty, room.total_notes = mid, diff, total
            for m in room.members.values():
                m.ready = False
            await self.broadcast(room, {"type": "room_state", "room": room.public()})
        elif t == "start":
            self._host_only(room, user_id)
            async with room.lock:
                if room.state != "waiting":
                    raise RoomError("not waiting")
                if not all(m.ready for m in room.members.values()):
                    raise RoomError("not everyone is ready")
                room.state = "playing"
                room.started_at = time.time() + self.start_delay
                for m in room.members.values():
                    m.progress, m.result = {}, None
            await self.broadcast(room, {"type": "start", "start_at": room.started_at,
                                        "music_id": room.music_id, "difficulty": room.difficulty,
                                        "total_notes": room.total_notes})
        elif t == "progress":
            if room.state != "playing":
                raise RoomError("not playing")
            p = {k: int(msg.get(k, 0)) for k in (*JUDGES, "combo")}
            if sum(p[k] for k in JUDGES) > room.total_notes:
                raise RoomError("progress exceeds totalNoteCount")
            me.progress = p
            await self.broadcast(room, {"type": "progress", "user_id": user_id, **p}, exclude=user_id)
        elif t == "finish":
            if room.state != "playing":
                raise RoomError("not playing")
            if me.result:
                raise RoomError("already finished")
            j, mc = validate_result(msg, room.total_notes)
            # "score" (per-note exact live score) is not computed yet: it needs the SUS -> ingameNotes
            # type mapping, which has no confirmed source (see UNKNOWN.md). It is reported as None.
            me.result = {**j, "max_combo": mc, "technical_score": technical_score(self.master, j), "score": None}
            await self.broadcast(room, {"type": "member_finished", "user_id": user_id})
            if all(m.result for m in room.members.values()):
                await self._finish(room)
        elif t == "chat":
            text = str(msg.get("text", ""))[:100]
            for w in self.master.ng_words:
                if w and w in text:
                    text = text.replace(w, "*" * len(w))
            await self.broadcast(room, {"type": "chat", "user_id": user_id, "text": text})
        else:
            raise RoomError(f"unknown message type {t!r}")

    def _host_only(self, room: Room, user_id: int):
        if room.host_id != user_id:
            raise RoomError("host only")

    async def _finish(self, room: Room):
        async with room.lock:
            if room.state != "playing":
                return
            ranking = sorted(({"user_id": m.user_id, "name": m.name, **m.result}
                              for m in room.members.values() if m.result),
                             key=lambda r: (-r["technical_score"], -r["max_combo"]))
            for i, r in enumerate(ranking, 1):
                r["rank"] = i
            room.state = "waiting"
            for m in room.members.values():
                m.ready, m.result = False, None
        self.on_results(room, ranking)
        await self.broadcast(room, {"type": "result", "ranking": ranking, "room": room.public()})
