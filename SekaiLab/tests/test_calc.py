"""Power/skill calculator checks: hand-computed case, float32 reference and invariants."""
import math
import os
import random
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "server"))
sys.path.insert(0, os.path.join(ROOT, "tools"))
MASTER = os.path.join(ROOT, "assets", "masterdata_681")
pytestmark = pytest.mark.skipif(not os.path.isfile(os.path.join(MASTER, "versions.json")), reason="no master data")

from sekai_server.calc.f32 import fround  # noqa: E402


def test_fround_matches_numpy():
    np = pytest.importorskip("numpy")
    rnd = random.Random(1)
    for _ in range(10000):
        x = rnd.uniform(-1e7, 1e7)
        assert fround(x) == float(np.float32(x))


@pytest.fixture(scope="module")
def calc():
    from sekai_server.master import MasterData
    from sekai_server.calc.power import PowerCalculator
    from sekai_server.calc.skill import SkillCalculator
    m = MasterData(MASTER)
    return m, PowerCalculator(m), SkillCalculator(m)


def test_hand_computed_card(calc):
    from sekai_server.calc.userdata import UserCard, UserCardEpisode, UserData
    m, pc, _ = calc
    card = m.get("cards", 1)
    p = {x["cardParameterType"]: x["power"] for x in card["cardParameters"] if x["cardLevel"] == 20}
    ep = next(e for e in m.table("cardEpisodes") if e["cardId"] == 1)
    ml = [x for x in m.table("masterLessons") if x["cardRarityType"] == "rarity_1" and x["masterRank"] <= 2]
    base = [p[f"param{i}"] + ep[f"power{i}BonusFixed"] + sum(x[f"power{i}BonusFixed"] for x in ml) for i in (1, 2, 3)]
    cr = next(r for r in m.table("characterRanks") if r["characterId"] == 1 and r["characterRank"] == 10)
    al = next(a for a in m.table("areaItemLevels") if a["areaItemId"] == 1 and a["level"] == 5)
    rb = lambda rate, b: math.floor(fround(fround(fround(rate) * fround(0.01)) * b))
    exp_char = sum(rb(cr[f"power{i}BonusRate"], base[i - 1]) for i in (1, 2, 3))
    exp_area = sum(rb(al[f"power{i}BonusRate"], base[i - 1]) for i in (1, 2, 3))
    u = UserData(cards={1: UserCard(1, 20, 1, 2, "not_doing", [UserCardEpisode(ep["id"], "already_read")])},
                 character_ranks={c["id"]: 1 for c in m.table("gameCharacters")} | {1: 10}, area_items={1: 5})
    d = pc.deck_power([1], u)
    assert (d["base"], d["characterBonus"], d["areaItemBonus"]) == (sum(base), exp_char, exp_area)
    assert d["total"] == sum(base) + exp_char + exp_area   # 9071 with the 6.8.1 snapshot


def test_random_deck_invariants(calc):
    from sekai_server.calc.userdata import UserCard, UserCardEpisode, UserData
    m, pc, sc = calc
    rnd = random.Random(7)
    cards = m.table("cards")
    ranks = {c["id"]: rnd.randint(1, 120) for c in m.table("gameCharacters")}
    for _ in range(200):
        deck = rnd.sample(cards, 5); u = UserData(character_ranks=ranks)
        for c in deck:
            lv = max(x["cardLevel"] for x in c["cardParameters"])
            eps = [UserCardEpisode(e["id"], "already_read") for e in m.table("cardEpisodes") if e["cardId"] == c["id"]]
            u.cards[c["id"]] = UserCard(c["id"], rnd.randint(1, lv), rnd.randint(1, 4), rnd.randint(0, 5), "done", eps)
        for a in rnd.sample(m.table("areaItems"), 20):
            u.area_items[a["id"]] = rnd.randint(1, 15)
        d = pc.deck_power([c["id"] for c in deck], u)
        assert d["total"] == sum(x["total"] for x in d["cards"]) + d["honorBonus"]
        assert all(x["areaItemBonus"] >= 0 and x["characterBonus"] >= 0 for x in d["cards"])
        assert all(s["scoreUp"] >= 0 for s in sc.deck_skills([c["id"] for c in deck], u, pc.card_units))


def test_sus_combo_rule_on_sample():
    from sus import parse, combo_count
    charts = os.path.join(ROOT, "assets", "charts_681", "0001_01")
    if not os.path.isdir(charts):
        pytest.skip("charts not extracted")
    from sekai_server.master import MasterData
    m = MasterData(MASTER)
    for diff in ("easy", "normal", "hard", "expert", "master"):
        c = parse(open(os.path.join(charts, diff + ".sus"), encoding="utf-8").read())
        assert combo_count(c) == m.total_notes(1, diff)
