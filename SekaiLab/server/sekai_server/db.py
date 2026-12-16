"""SQLite persistence. One connection per call; a process-wide lock serialises writes."""
from __future__ import annotations

import sqlite3
import threading
import time
from contextlib import contextmanager

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    comment TEXT NOT NULL DEFAULT '',
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS user_cards (
    user_id INTEGER NOT NULL REFERENCES users(id),
    card_id INTEGER NOT NULL,
    level INTEGER NOT NULL DEFAULT 1,
    skill_level INTEGER NOT NULL DEFAULT 1,
    master_rank INTEGER NOT NULL DEFAULT 0,
    special_training TEXT NOT NULL DEFAULT 'not_doing',
    episodes_read TEXT NOT NULL DEFAULT '[]',     -- JSON list of cardEpisodeId already read
    copies INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (user_id, card_id)
);
CREATE TABLE IF NOT EXISTS user_characters (
    user_id INTEGER NOT NULL REFERENCES users(id),
    character_id INTEGER NOT NULL,
    character_rank INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (user_id, character_id)
);
CREATE TABLE IF NOT EXISTS user_area_items (
    user_id INTEGER NOT NULL REFERENCES users(id),
    area_item_id INTEGER NOT NULL,
    level INTEGER NOT NULL,
    PRIMARY KEY (user_id, area_item_id)
);
CREATE TABLE IF NOT EXISTS user_honors (
    user_id INTEGER NOT NULL REFERENCES users(id),
    honor_id INTEGER NOT NULL,
    level INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (user_id, honor_id)
);
CREATE TABLE IF NOT EXISTS user_mysekai (
    user_id INTEGER NOT NULL REFERENCES users(id),
    kind TEXT NOT NULL,          -- 'gate' (key=gateId,value=level) | 'canvas' (key=cardId) | 'fixture' (key=characterId,value=totalBonusRate)
    key INTEGER NOT NULL,
    value INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, kind, key)
);
CREATE TABLE IF NOT EXISTS user_items (
    user_id INTEGER NOT NULL REFERENCES users(id),
    item TEXT NOT NULL,
    amount INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, item)
);
CREATE TABLE IF NOT EXISTS decks (
    user_id INTEGER NOT NULL REFERENCES users(id),
    deck_no INTEGER NOT NULL,
    card_ids TEXT NOT NULL,
    PRIMARY KEY (user_id, deck_no)
);
CREATE TABLE IF NOT EXISTS users_active_deck (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    deck_no INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL, detail TEXT NOT NULL, created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS friends (
    user_id INTEGER NOT NULL REFERENCES users(id),
    friend_id INTEGER NOT NULL REFERENCES users(id),
    status TEXT NOT NULL,               -- 'pending' (user -> friend) or 'accepted'
    created_at REAL NOT NULL,
    PRIMARY KEY (user_id, friend_id)
);
CREATE TABLE IF NOT EXISTS live_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_id TEXT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    music_id INTEGER NOT NULL,
    difficulty TEXT NOT NULL,
    perfect INTEGER, great INTEGER, good INTEGER, bad INTEGER, miss INTEGER,
    max_combo INTEGER NOT NULL,
    technical_score INTEGER NOT NULL,
    score INTEGER,                       -- NULL until the exact per-note calculator is available
    rank_in_room INTEGER,
    created_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_results_user ON live_results(user_id);
"""


class Database:
    def __init__(self, path: str):
        self.path = path
        self._lock = threading.Lock()
        with self.conn() as c:
            c.executescript(SCHEMA)

    @contextmanager
    def conn(self):
        c = sqlite3.connect(self.path, timeout=30)
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA foreign_keys=ON")
        try:
            with self._lock:
                yield c
                c.commit()
        finally:
            c.close()

    def query(self, sql: str, args=()) -> list[dict]:
        with self.conn() as c:
            return [dict(r) for r in c.execute(sql, args).fetchall()]

    def one(self, sql: str, args=()) -> dict | None:
        rows = self.query(sql, args)
        return rows[0] if rows else None

    def execute(self, sql: str, args=()) -> int:
        with self.conn() as c:
            cur = c.execute(sql, args)
            return cur.lastrowid

    @staticmethod
    def now() -> float:
        return time.time()
