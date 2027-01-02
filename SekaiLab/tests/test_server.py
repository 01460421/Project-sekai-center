"""End-to-end tests for the SekaiLab server (in-process, FastAPI TestClient)."""
import os
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "server"))
MASTER = os.path.join(ROOT, "assets", "masterdata_681")
pytestmark = pytest.mark.skipif(not os.path.isfile(os.path.join(MASTER, "versions.json")),
                                reason="master data snapshot not present (see README)")

from fastapi.testclient import TestClient  # noqa: E402

ADMIN = {"X-Admin-Token": "test-admin"}


@pytest.fixture(scope="module")
def ctx(tmp_path_factory):
    from sekai_server.main import create_app
    app = create_app(MASTER, str(tmp_path_factory.mktemp("db") / "t.db"), "test-admin", start_delay=0.0)
    return app, TestClient(app)


def new_user(client, name):
    r = client.post("/api/accounts", json={"name": name}); assert r.status_code == 200
    d = r.json(); return d["user_id"], {"Authorization": f"Bearer {d['token']}"}, d["token"]


def give_deck(client, app, uid, auth, level_max=True):
    """Grant five cards of different characters, build deck 1 and activate it."""
    m = app.state.master
    picked, chars = [], set()
    for c in m.table("cards"):
        if c["cardRarityType"] == "rarity_4" and c["characterId"] not in chars:
            picked.append(c); chars.add(c["characterId"])
        if len(picked) == 5:
            break
    for c in picked:
        rarity = next(r for r in m.table("cardRarities") if r["cardRarityType"] == c["cardRarityType"])
        r = client.post(f"/admin/users/{uid}/cards", headers=ADMIN, json={
            "card_id": c["id"], "level": rarity["trainingMaxLevel"] if level_max else 1, "skill_level": 4,
            "master_rank": 5, "special_training": level_max,
            "episodes_read": [e["id"] for e in m.table("cardEpisodes") if e["cardId"] == c["id"]]})
        assert r.status_code == 200, r.text
    r = client.put("/api/me/decks/1", headers=auth, json={"card_ids": [c["id"] for c in picked]})
    assert r.status_code == 200, r.text
    assert client.put("/api/me/active_deck/1", headers=auth).status_code == 200
    return r.json()


def test_versions_and_master(ctx):
    app, c = ctx
    assert c.get("/api/versions").json()["appVersion"] == "6.8.1"
    assert c.get("/api/master/musics/1").json()["title"] == "Tell Your World"
    assert c.get("/api/master/nope").status_code == 404


def test_account_profile_ngword(ctx):
    app, c = ctx
    uid, auth, _ = new_user(c, "alice")
    assert c.get("/api/me", headers=auth).json()["name"] == "alice"
    assert c.get("/api/me", headers={"Authorization": "Bearer bad"}).status_code == 401
    ng = app.state.master.ng_words[0]
    assert c.put("/api/me", headers=auth, json={"comment": f"hi {ng}"}).status_code == 400
    assert c.put("/api/me", headers=auth, json={"comment": "よろしく"}).json()["comment"] == "よろしく"
    assert len(c.get("/api/me/characters", headers=auth).json()) == len(app.state.master.table("gameCharacters"))


def test_admin_required_and_validation(ctx):
    app, c = ctx
    uid, auth, _ = new_user(c, "bob")
    assert c.post(f"/admin/users/{uid}/cards", json={"card_id": 1}).status_code == 403
    assert c.post(f"/admin/users/{uid}/cards", headers=ADMIN, json={"card_id": 1, "level": 999}).status_code == 400
    assert c.post(f"/admin/users/{uid}/cards", headers=ADMIN, json={"card_id": 1, "special_training": True}).status_code == 400
    assert c.put(f"/admin/users/{uid}/characters", headers=ADMIN, json={"character_id": 1, "character_rank": 99999}).status_code == 400


def test_deck_power_matches_calculator(ctx):
    app, c = ctx
    uid, auth, _ = new_user(c, "carol")
    c.put(f"/admin/users/{uid}/characters", headers=ADMIN, json={"character_id": 1, "character_rank": 50})
    c.put(f"/admin/users/{uid}/area_items", headers=ADMIN, json={"area_item_id": 1, "level": 10})
    deck = give_deck(c, app, uid, auth)
    p = deck["power"]
    assert p["total"] == sum(x["total"] for x in p["cards"]) + p["honorBonus"]
    assert len(deck["skills"]) == 5 and all(s["scoreUp"] > 0 for s in deck["skills"])
    # duplicate character in deck is rejected
    ids = deck["card_ids"]
    assert c.put("/api/me/decks/2", headers=auth, json={"card_ids": [ids[0], ids[0]]}).status_code == 400


def test_friends(ctx):
    app, c = ctx
    a, auth_a, _ = new_user(c, "f1"); b, auth_b, _ = new_user(c, "f2")
    assert c.post(f"/api/friends/{b}", headers=auth_a).json()["status"] == "pending"
    assert c.get("/api/friends", headers=auth_b).json()["incoming"][0]["id"] == a
    assert c.post(f"/api/friends/{a}/accept", headers=auth_b).json()["status"] == "accepted"
    assert c.get("/api/friends", headers=auth_a).json()["friends"][0]["id"] == b
    assert c.delete(f"/api/friends/{b}", headers=auth_a).json()["status"] == "removed"
    assert c.get("/api/friends", headers=auth_b).json()["friends"] == []


# Multi-player room flows are tested against a real uvicorn server in test_live_server.py
# (Starlette's TestClient runs each WebSocket on its own event loop, so cross-socket broadcasts are not representative).


def test_power_lobby_requirement(ctx):
    app, c = ctx
    uid, auth, _ = new_user(c, "weak"); give_deck(c, app, uid, auth, level_max=False)
    power = c.get("/api/me/decks/1", headers=auth).json()["power"]["total"]
    lobby = app.state.master.lobbies[2]
    r = c.post("/api/matchmaking", headers=auth, json={"lobby_id": 2})
    if power < lobby["totalPower"]:
        assert r.status_code == 400 and "below lobby requirement" in r.json()["detail"]
    else:
        assert r.status_code == 200
