"""SekaiLab private server: HTTP API + WebSocket multi-live rooms.

Run:  SEKAI_MASTER=assets/masterdata_681 SEKAI_DB=server.db SEKAI_ADMIN_TOKEN=... \
      .venv/bin/uvicorn --app-dir server sekai_server.main:app --host 0.0.0.0 --port 8000
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import secrets

from fastapi import Depends, FastAPI, Header, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .calc.power import PowerCalculator
from .calc.skill import SkillCalculator
from .calc.userdata import UserCard, UserCardEpisode, UserData
from .db import Database
from .master import MasterData
from .rooms import Member, Room, RoomError, RoomManager


log = logging.getLogger("sekai_server")


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


# ---- request models ------------------------------------------------------------------
class AccountIn(BaseModel):
    name: str = Field(min_length=1, max_length=20)

class ProfileIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=20)
    comment: str | None = Field(default=None, max_length=100)

class DeckIn(BaseModel):
    card_ids: list[int] = Field(min_length=1, max_length=5)

class RoomIn(BaseModel):
    lobby_id: int
    music_id: int
    difficulty: str
    max_players: int = 5
    private: bool = False

class MatchIn(BaseModel):
    lobby_id: int
    waited_ms: int = 0

class CardGrant(BaseModel):
    card_id: int
    level: int | None = None
    skill_level: int = 1
    master_rank: int = Field(default=0, ge=0, le=5)
    special_training: bool = False
    episodes_read: list[int] = []

class RankIn(BaseModel):
    character_id: int
    character_rank: int = Field(ge=1)

class AreaItemIn(BaseModel):
    area_item_id: int
    level: int = Field(ge=1)

class HonorIn(BaseModel):
    honor_id: int
    level: int = Field(default=1, ge=1)

class MysekaiIn(BaseModel):
    kind: str  # gate | canvas | fixture
    key: int
    value: int = 0


def create_app(master_dir: str, db_path: str, admin_token: str, start_delay: float = 3.0) -> FastAPI:
    master = MasterData(master_dir)
    db = Database(db_path)
    power = PowerCalculator(master)
    skills = SkillCalculator(master)

    def store_results(room: Room, ranking: list[dict]):
        for r in ranking:
            db.execute("""INSERT INTO live_results(room_id,user_id,music_id,difficulty,perfect,great,good,bad,miss,
                          max_combo,technical_score,score,rank_in_room,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                       (room.id, r["user_id"], room.music_id, room.difficulty, r["perfect"], r["great"], r["good"],
                        r["bad"], r["miss"], r["max_combo"], r["technical_score"], r["score"], r["rank"], db.now()))

    rooms = RoomManager(master, store_results, start_delay=start_delay)
    app = FastAPI(title="SekaiLab server", version="0.1.0")
    app.state.master, app.state.db, app.state.rooms = master, db, rooms

    # ---- auth -------------------------------------------------------------------------
    def user_by_token(token: str) -> dict:
        u = db.one("SELECT id,name,comment,created_at FROM users WHERE token_hash=?", (_hash(token),))
        if not u:
            raise HTTPException(401, "invalid token")
        return u

    def current_user(authorization: str = Header(default="")) -> dict:
        if not authorization.startswith("Bearer "):
            raise HTTPException(401, "missing bearer token")
        return user_by_token(authorization[7:])

    def require_admin(x_admin_token: str = Header(default="")):
        if not admin_token or not secrets.compare_digest(x_admin_token, admin_token):
            raise HTTPException(403, "admin only")

    def check_ng(text: str):
        for w in master.ng_words:
            if w and w in text:
                raise HTTPException(400, "text contains a prohibited word")

    # ---- user state -> calculator input ------------------------------------------------
    def load_userdata(uid: int) -> UserData:
        u = UserData()
        for r in db.query("SELECT * FROM user_cards WHERE user_id=?", (uid,)):
            eps = [UserCardEpisode(e, "already_read") for e in json.loads(r["episodes_read"])]
            u.cards[r["card_id"]] = UserCard(r["card_id"], r["level"], r["skill_level"], r["master_rank"],
                                             r["special_training"], eps)
        u.character_ranks = {r["character_id"]: r["character_rank"]
                             for r in db.query("SELECT * FROM user_characters WHERE user_id=?", (uid,))}
        u.area_items = {r["area_item_id"]: r["level"] for r in db.query("SELECT * FROM user_area_items WHERE user_id=?", (uid,))}
        u.honors = {r["honor_id"]: r["level"] for r in db.query("SELECT * FROM user_honors WHERE user_id=?", (uid,))}
        for r in db.query("SELECT * FROM user_mysekai WHERE user_id=?", (uid,)):
            if r["kind"] == "gate": u.mysekai_gates[r["key"]] = r["value"]
            elif r["kind"] == "canvas": u.mysekai_canvas_cards.add(r["key"])
            elif r["kind"] == "fixture": u.mysekai_fixture_bonus[r["key"]] = r["value"]
        return u

    def deck_detail(uid: int, deck_no: int) -> dict:
        d = db.one("SELECT card_ids FROM decks WHERE user_id=? AND deck_no=?", (uid, deck_no))
        if not d:
            raise HTTPException(404, "deck not found")
        ids = json.loads(d["card_ids"])
        ud = load_userdata(uid)
        return {"deck_no": deck_no, "card_ids": ids, "power": power.deck_power(ids, ud),
                "skills": skills.deck_skills(ids, ud, power.card_units)}

    def active_power(uid: int) -> int:
        a = db.one("SELECT deck_no FROM users_active_deck WHERE user_id=?", (uid,))
        if not a:
            raise HTTPException(400, "set an active deck first")
        return deck_detail(uid, a["deck_no"])["power"]["total"]

    # ---- public -----------------------------------------------------------------------
    @app.get("/api/versions")
    def versions():
        return master.versions

    @app.get("/api/master")
    def master_tables():
        return master.tables()

    @app.get("/api/master/{table}")
    def master_table(table: str, offset: int = 0, limit: int = Query(100, le=1000)):
        try:
            rows = master.table(table)
        except KeyError:
            raise HTTPException(404, "no such table")
        return rows[offset:offset + limit] if isinstance(rows, list) else rows

    @app.get("/api/master/{table}/{row_id}")
    def master_row(table: str, row_id: int):
        try:
            r = master.get(table, row_id)
        except KeyError:
            raise HTTPException(404, "no such table")
        if r is None:
            raise HTTPException(404, "no such row")
        return r

    # ---- account / profile ----------------------------------------------------------------
    @app.post("/api/accounts")
    def create_account(body: AccountIn):
        check_ng(body.name)
        token = secrets.token_urlsafe(32)
        uid = db.execute("INSERT INTO users(name,token_hash,created_at) VALUES(?,?,?)", (body.name, _hash(token), db.now()))
        for c in master.table("gameCharacters"):  # every account starts at character rank 1
            db.execute("INSERT INTO user_characters(user_id,character_id,character_rank) VALUES(?,?,1)", (uid, c["id"]))
        return {"user_id": uid, "token": token}

    @app.get("/api/me")
    def me(user=Depends(current_user)):
        return user

    @app.put("/api/me")
    def update_me(body: ProfileIn, user=Depends(current_user)):
        if body.name is not None:
            check_ng(body.name); db.execute("UPDATE users SET name=? WHERE id=?", (body.name, user["id"]))
        if body.comment is not None:
            check_ng(body.comment); db.execute("UPDATE users SET comment=? WHERE id=?", (body.comment, user["id"]))
        return user_by_id(user["id"])

    def user_by_id(uid: int) -> dict:
        u = db.one("SELECT id,name,comment,created_at FROM users WHERE id=?", (uid,))
        if not u:
            raise HTTPException(404, "user not found")
        return u

    @app.get("/api/users/{uid}")
    def public_profile(uid: int):
        return user_by_id(uid)

    # ---- inventory / decks ----------------------------------------------------------------
    @app.get("/api/me/cards")
    def my_cards(user=Depends(current_user)):
        rows = db.query("SELECT * FROM user_cards WHERE user_id=? ORDER BY card_id", (user["id"],))
        for r in rows:
            r["episodes_read"] = json.loads(r["episodes_read"])
        return rows

    @app.get("/api/me/characters")
    def my_characters(user=Depends(current_user)):
        return db.query("SELECT character_id,character_rank FROM user_characters WHERE user_id=?", (user["id"],))

    @app.put("/api/me/decks/{deck_no}")
    def put_deck(deck_no: int, body: DeckIn, user=Depends(current_user)):
        if not 1 <= deck_no <= 10:
            raise HTTPException(400, "deck_no must be 1..10")
        if len(set(body.card_ids)) != len(body.card_ids):
            raise HTTPException(400, "duplicate cards")
        owned = {r["card_id"] for r in db.query("SELECT card_id FROM user_cards WHERE user_id=?", (user["id"],))}
        missing = [c for c in body.card_ids if c not in owned]
        if missing:
            raise HTTPException(400, f"cards not owned: {missing}")
        chars = [master.get("cards", c)["characterId"] for c in body.card_ids]
        if len(set(chars)) != len(chars):
            raise HTTPException(400, "a deck cannot contain the same character twice")
        db.execute("INSERT OR REPLACE INTO decks(user_id,deck_no,card_ids) VALUES(?,?,?)",
                   (user["id"], deck_no, json.dumps(body.card_ids)))
        return deck_detail(user["id"], deck_no)

    @app.get("/api/me/decks/{deck_no}")
    def get_deck(deck_no: int, user=Depends(current_user)):
        return deck_detail(user["id"], deck_no)

    @app.put("/api/me/active_deck/{deck_no}")
    def set_active(deck_no: int, user=Depends(current_user)):
        deck_detail(user["id"], deck_no)
        db.execute("INSERT OR REPLACE INTO users_active_deck(user_id,deck_no) VALUES(?,?)", (user["id"], deck_no))
        return {"active_deck": deck_no}

    @app.get("/api/me/results")
    def my_results(user=Depends(current_user), limit: int = Query(50, le=500)):
        return db.query("SELECT * FROM live_results WHERE user_id=? ORDER BY id DESC LIMIT ?", (user["id"], limit))

    # ---- friends ------------------------------------------------------------------------
    @app.get("/api/friends")
    def friends(user=Depends(current_user)):
        uid = user["id"]
        acc = db.query("""SELECT u.id,u.name FROM friends f JOIN users u ON u.id=f.friend_id
                          WHERE f.user_id=? AND f.status='accepted'""", (uid,))
        inc = db.query("""SELECT u.id,u.name FROM friends f JOIN users u ON u.id=f.user_id
                          WHERE f.friend_id=? AND f.status='pending'""", (uid,))
        out = db.query("""SELECT u.id,u.name FROM friends f JOIN users u ON u.id=f.friend_id
                          WHERE f.user_id=? AND f.status='pending'""", (uid,))
        return {"friends": acc, "incoming": inc, "outgoing": out}

    @app.post("/api/friends/{fid}")
    def request_friend(fid: int, user=Depends(current_user)):
        uid = user["id"]
        if fid == uid:
            raise HTTPException(400, "cannot befriend yourself")
        user_by_id(fid)
        if db.one("SELECT 1 FROM friends WHERE user_id=? AND friend_id=?", (uid, fid)):
            raise HTTPException(409, "already requested or friends")
        if db.one("SELECT 1 FROM friends WHERE user_id=? AND friend_id=? AND status='pending'", (fid, uid)):
            return accept_friend(fid, user)
        db.execute("INSERT INTO friends(user_id,friend_id,status,created_at) VALUES(?,?, 'pending', ?)", (uid, fid, db.now()))
        return {"status": "pending"}

    @app.post("/api/friends/{fid}/accept")
    def accept_friend(fid: int, user=Depends(current_user)):
        uid = user["id"]
        if not db.one("SELECT 1 FROM friends WHERE user_id=? AND friend_id=? AND status='pending'", (fid, uid)):
            raise HTTPException(404, "no pending request")
        db.execute("UPDATE friends SET status='accepted' WHERE user_id=? AND friend_id=?", (fid, uid))
        db.execute("INSERT OR REPLACE INTO friends(user_id,friend_id,status,created_at) VALUES(?,?,'accepted',?)", (uid, fid, db.now()))
        return {"status": "accepted"}

    @app.delete("/api/friends/{fid}")
    def remove_friend(fid: int, user=Depends(current_user)):
        db.execute("DELETE FROM friends WHERE (user_id=? AND friend_id=?) OR (user_id=? AND friend_id=?)",
                   (user["id"], fid, fid, user["id"]))
        return {"status": "removed"}

    # ---- rooms / matchmaking -------------------------------------------------------------
    @app.get("/api/lobbies")
    def lobbies():
        return list(master.lobbies.values())

    @app.post("/api/rooms")
    def create_room(body: RoomIn, user=Depends(current_user)):
        active_power(user["id"])
        try:
            r = rooms.create(body.lobby_id, body.music_id, body.difficulty, body.max_players, body.private)
        except RoomError as e:
            raise HTTPException(400, str(e))
        return r.public()

    @app.get("/api/rooms")
    def list_rooms(lobby_id: int | None = None):
        return [r.public() for r in rooms.list(lobby_id)]

    @app.post("/api/matchmaking")
    def matchmaking(body: MatchIn, user=Depends(current_user)):
        p = active_power(user["id"])
        try:
            r = rooms.match(body.lobby_id, p, body.waited_ms)
        except RoomError as e:
            raise HTTPException(400, str(e))
        return {"room": r.public() if r else None, "power": p}

    @app.websocket("/ws/rooms/{room_id}")
    async def room_ws(ws: WebSocket, room_id: str):
        """First message must be {"type": "auth", "token": ...} (tokens are kept out of URLs and access logs)."""
        await ws.accept()
        try:
            first = await asyncio.wait_for(ws.receive_json(), 10)
            if not isinstance(first, dict) or first.get("type") != "auth":
                raise HTTPException(401, "first message must be auth")
            user = user_by_token(str(first.get("token", "")))
            p = active_power(user["id"])
        except (HTTPException, asyncio.TimeoutError, ValueError) as e:
            await ws.send_json({"type": "error", "error": getattr(e, "detail", "auth timeout")}); await ws.close(code=4401); return
        member = Member(user["id"], user["name"], p, ws.send_json)
        try:
            room = await rooms.join(room_id, member)
        except RoomError as e:
            await ws.send_json({"type": "error", "error": str(e)}); await ws.close(code=4400); return
        try:
            while True:
                msg = await ws.receive_json()
                try:
                    await rooms.handle(room, user["id"], msg)
                except (RoomError, KeyError, ValueError, TypeError) as e:
                    await ws.send_json({"type": "error", "error": str(e)})
                except Exception:
                    log.exception("unexpected error handling %r from user %s", msg, user["id"])
                    await ws.send_json({"type": "error", "error": "internal error"})
        except WebSocketDisconnect:
            pass
        finally:
            await rooms.leave(room, user["id"])

    # ---- administration -------------------------------------------------------------------
    def admin_log(action: str, detail: dict):
        db.execute("INSERT INTO admin_log(action,detail,created_at) VALUES(?,?,?)", (action, json.dumps(detail), db.now()))

    @app.get("/admin/stats", dependencies=[Depends(require_admin)])
    def stats():
        return {"users": db.one("SELECT COUNT(*) n FROM users")["n"],
                "results": db.one("SELECT COUNT(*) n FROM live_results")["n"],
                "rooms": len(rooms.rooms), "master": master.versions}

    @app.post("/admin/users/{uid}/cards", dependencies=[Depends(require_admin)])
    def grant_card(uid: int, body: CardGrant):
        user_by_id(uid)
        card = master.get("cards", body.card_id)
        if not card:
            raise HTTPException(404, "unknown card")
        levels = {p["cardLevel"] for p in card["cardParameters"]}
        level = body.level or min(levels)
        if level not in levels:
            raise HTTPException(400, f"level must be one of {min(levels)}..{max(levels)}")
        rarity = next(r for r in master.table("cardRarities") if r["cardRarityType"] == card["cardRarityType"])
        if not 1 <= body.skill_level <= rarity["maxSkillLevel"]:
            raise HTTPException(400, f"skill_level must be 1..{rarity['maxSkillLevel']}")
        # trainable iff the rarity defines trainingMaxLevel (same rule as sekai-calculator applyCardConfig)
        if body.special_training and rarity.get("trainingMaxLevel") is None:
            raise HTTPException(400, "card rarity cannot be special-trained")
        if not body.special_training and level > rarity["maxLevel"]:
            raise HTTPException(400, f"untrained cards are capped at level {rarity['maxLevel']}")
        valid_eps = {e["id"] for e in master.table("cardEpisodes") if e["cardId"] == body.card_id}
        if not set(body.episodes_read) <= valid_eps:
            raise HTTPException(400, f"episodes must be among {sorted(valid_eps)}")
        db.execute("""INSERT INTO user_cards(user_id,card_id,level,skill_level,master_rank,special_training,episodes_read)
                      VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,card_id) DO UPDATE SET level=excluded.level,
                      skill_level=excluded.skill_level, master_rank=excluded.master_rank,
                      special_training=excluded.special_training, episodes_read=excluded.episodes_read""",
                   (uid, body.card_id, level, body.skill_level, body.master_rank,
                    "done" if body.special_training else "not_doing", json.dumps(sorted(body.episodes_read))))
        admin_log("grant_card", {"uid": uid, **body.model_dump()})
        return {"ok": True}

    @app.put("/admin/users/{uid}/characters", dependencies=[Depends(require_admin)])
    def set_rank(uid: int, body: RankIn):
        if not any(r["characterId"] == body.character_id and r["characterRank"] == body.character_rank
                   for r in master.table("characterRanks")):
            raise HTTPException(400, "rank not defined in master characterRanks")
        db.execute("INSERT OR REPLACE INTO user_characters(user_id,character_id,character_rank) VALUES(?,?,?)",
                   (uid, body.character_id, body.character_rank))
        admin_log("set_rank", {"uid": uid, **body.model_dump()}); return {"ok": True}

    @app.put("/admin/users/{uid}/area_items", dependencies=[Depends(require_admin)])
    def set_area_item(uid: int, body: AreaItemIn):
        if not any(a["areaItemId"] == body.area_item_id and a["level"] == body.level for a in master.table("areaItemLevels")):
            raise HTTPException(400, "level not defined in master areaItemLevels")
        db.execute("INSERT OR REPLACE INTO user_area_items(user_id,area_item_id,level) VALUES(?,?,?)", (uid, body.area_item_id, body.level))
        admin_log("set_area_item", {"uid": uid, **body.model_dump()}); return {"ok": True}

    @app.put("/admin/users/{uid}/honors", dependencies=[Depends(require_admin)])
    def set_honor(uid: int, body: HonorIn):
        h = master.get("honors", body.honor_id)
        if not h or body.level not in {l["level"] for l in h["levels"]}:
            raise HTTPException(400, "honor/level not defined in master")
        db.execute("INSERT OR REPLACE INTO user_honors(user_id,honor_id,level) VALUES(?,?,?)", (uid, body.honor_id, body.level))
        admin_log("set_honor", {"uid": uid, **body.model_dump()}); return {"ok": True}

    @app.put("/admin/users/{uid}/mysekai", dependencies=[Depends(require_admin)])
    def set_mysekai(uid: int, body: MysekaiIn):
        if body.kind == "gate" and not any(g["mysekaiGateId"] == body.key and g["level"] == body.value for g in master.table("mysekaiGateLevels")):
            raise HTTPException(400, "gate level not defined in master")
        if body.kind not in ("gate", "canvas", "fixture"):
            raise HTTPException(400, "kind must be gate|canvas|fixture")
        db.execute("INSERT OR REPLACE INTO user_mysekai(user_id,kind,key,value) VALUES(?,?,?,?)", (uid, body.kind, body.key, body.value))
        admin_log("set_mysekai", {"uid": uid, **body.model_dump()}); return {"ok": True}

    # ---- web client (same origin as the API and the room WebSocket) -------------------------
    web_dir = os.path.join(os.path.dirname(__file__), "web")
    if os.path.isdir(web_dir):
        app.mount("/app", StaticFiles(directory=web_dir, html=True), name="web")

        @app.get("/", include_in_schema=False)
        def root():
            return RedirectResponse("/app/")

    return app


app = None
if os.environ.get("SEKAI_MASTER"):
    app = create_app(os.environ["SEKAI_MASTER"], os.environ.get("SEKAI_DB", "sekai.db"),
                     os.environ.get("SEKAI_ADMIN_TOKEN", ""))
