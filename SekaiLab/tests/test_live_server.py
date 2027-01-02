"""Multi-player tests against a real uvicorn server with real WebSocket clients."""
import asyncio
import os
import socket
import sys
import threading
import time

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "server"))
sys.path.insert(0, os.path.join(ROOT, "client"))
MASTER = os.path.join(ROOT, "assets", "masterdata_681")
pytestmark = pytest.mark.skipif(not os.path.isfile(os.path.join(MASTER, "versions.json")), reason="no master data")
ADMIN = "live-admin"


@pytest.fixture(scope="module")
def server(tmp_path_factory):
    import uvicorn
    from sekai_server.main import create_app
    app = create_app(MASTER, str(tmp_path_factory.mktemp("db") / "live.db"), ADMIN, start_delay=0.0)
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    srv = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    t = threading.Thread(target=srv.run, daemon=True); t.start()
    for _ in range(100):
        if srv.started:
            break
        time.sleep(0.05)
    yield app, f"http://127.0.0.1:{port}"
    srv.should_exit = True; t.join(5)


def run(coro):
    return asyncio.run(asyncio.wait_for(coro, 120))


def test_three_player_room(server):
    from sekai_client import run_room
    app, url = server
    out = run(run_room(url, ADMIN, players=3, music=1, difficulty="expert"))
    m = app.state.master
    total = m.total_notes(1, "expert")
    assert out["total_notes"] == total
    assert out["all_clients_same_ranking"]
    tech = m.technical_scores("rank_match")
    by_user = {r["user_id"]: r for r in out["ranking"]}
    assert len(by_user) == 3
    for sent, r in zip(out["sent"], sorted(out["ranking"], key=lambda r: r["user_id"])):
        assert {k: r[k] for k in sent} == sent                    # server echoes exactly what was validated
        assert r["technical_score"] == sum(tech[k] * sent[k] for k in ("perfect", "great", "good", "bad", "miss"))
        assert r["score"] is None
    scores = [r["technical_score"] for r in out["ranking"]]
    assert scores == sorted(scores, reverse=True) and [r["rank"] for r in out["ranking"]] == [1, 2, 3]


def test_protocol_errors_and_relay(server):
    from sekai_client import SekaiClient, setup_player

    async def scenario():
        app, url = server
        m = app.state.master
        pool = [c for c in m.table("cards") if c["cardRarityType"] == "rarity_4"]
        rar = {r["cardRarityType"]: r for r in m.table("cardRarities")}
        a = await setup_player(url, ADMIN, "pa", pool, rar)
        b = await setup_player(url, ADMIN, "pb", pool, rar)
        room = await a.post("/api/rooms", {"lobby_id": 1, "music_id": 1, "difficulty": "master"})
        await a.join(room["id"])
        found = await b.post("/api/matchmaking", {"lobby_id": 1})
        assert found["room"]["id"] == room["id"]
        await b.join(room["id"])
        await b.send({"type": "start"}); assert (await b.recv_until("error"))["error"] == "host only"
        await a.send({"type": "start"}); assert "ready" in (await a.recv_until("error"))["error"]
        await a.send({"type": "select", "music_id": 1, "difficulty": "nope"})
        assert "no chart" in (await a.recv_until("error"))["error"]
        await a.send({"type": "chat", "text": "よろしく"}); assert (await b.recv_until("chat"))["text"] == "よろしく"
        ng = m.ng_words[0]
        await a.send({"type": "chat", "text": ng}); assert (await b.recv_until("chat"))["text"] == "*" * len(ng)
        for c in (a, b):
            await c.send({"type": "ready"})
        await asyncio.sleep(0.1)
        await a.send({"type": "start"})
        total = (await b.recv_until("start"))["total_notes"]
        await a.send({"type": "progress", "perfect": 5, "combo": 5})
        p = await b.recv_until("progress"); assert p["user_id"] == a.user_id and p["perfect"] == 5
        await b.send({"type": "progress", "perfect": total + 1})
        assert "exceeds" in (await b.recv_until("error"))["error"]
        await b.send({"type": "finish", "perfect": total, "great": 0, "good": 0, "bad": 0, "miss": 0, "max_combo": total + 1})
        assert "max_combo" in (await b.recv_until("error"))["error"]
        # host leaves mid-live: host migrates and the remaining player can still finish
        await a.close()
        left = await b.recv_until("member_left"); assert left["room"]["host_id"] == b.user_id
        await b.send({"type": "finish", "perfect": total, "great": 0, "good": 0, "bad": 0, "miss": 0, "max_combo": total})
        res = await b.recv_until("result"); assert res["ranking"][0]["user_id"] == b.user_id
        await b.close()
        return True

    assert run(scenario())


def test_ws_requires_auth_message(server):
    import json
    import websockets

    async def scenario():
        app, url = server
        ws_url = url.replace("http", "ws", 1) + "/ws/rooms/doesnotexist"
        async with websockets.connect(ws_url) as ws:
            await ws.send(json.dumps({"type": "ready"}))
            assert json.loads(await ws.recv())["type"] == "error"
        async with websockets.connect(ws_url) as ws:
            await ws.send(json.dumps({"type": "auth", "token": "bogus"}))
            assert json.loads(await ws.recv())["error"] == "invalid token"
        return True

    assert run(scenario())
