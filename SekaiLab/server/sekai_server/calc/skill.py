"""Card skill values and deck skill resolution.
Port of sekai-calculator card-skill-calculator.ts, card-detail-map-skill.ts and deck-calculator.ts (skill part)."""
from __future__ import annotations

import math
from dataclasses import dataclass

from ..master import MasterData
from .userdata import UserCard, UserData

INF = 2 ** 53 - 1


@dataclass
class SkillPrepare:
    scoreUpFixed: int
    scoreUpToReference: int
    lifeRecovery: int
    scoreUpReference: dict | None = None  # {"base", "rate", "max"}


class SkillMap:
    """Mirror of CardDetailMapSkill: keyed by (unit, unitMember)."""

    def __init__(self):
        self.values: dict[tuple[str, int], SkillPrepare] = {}
        self.fixed: SkillPrepare | None = None

    def set_fixed(self, v: SkillPrepare):
        self.values[("any", 1)] = v; self.fixed = v

    def set_reference(self, v: SkillPrepare):
        self.values[("any", 1)] = v; self.fixed = v

    def set_same_unit(self, unit: str, member: int, v: SkillPrepare):
        self.values[(unit, member)] = v; self.fixed = None

    def set_diff_unit(self, member: int, v: SkillPrepare):
        self.set_same_unit("diff", member, v)

    def get(self, unit: str, member: int) -> SkillPrepare:
        if self.fixed is not None:
            return self.fixed
        if (unit, member) in self.values:
            return self.values[(unit, member)]
        if unit == "diff" and ("diff", min(2, member)) in self.values:
            return self.values[("diff", min(2, member))]
        if ("any", 1) in self.values:
            return self.values[("any", 1)]
        raise KeyError("case not found")


class SkillCalculator:
    def __init__(self, master: MasterData):
        self.m = master
        self._skills = {s["id"]: s for s in master.table("skills")}

    def _skills_of(self, uc: UserCard, card: dict) -> list[dict]:
        ids = [card["skillId"]]
        if card.get("specialTrainingSkillId") is not None and uc.specialTrainingStatus == "done":
            ids.append(card["specialTrainingSkillId"])
        return [self._skills[i] for i in sorted(set(ids)) if i in self._skills]

    @staticmethod
    def _detail(uc: UserCard, skill: dict, character_rank: int) -> dict:
        ret = {"scoreUpBasic": 0, "scoreUpCharacterRank": 0, "lifeRecovery": 0,
               "scoreUpSameUnit": None, "scoreUpReference": None, "scoreUpDifferentUnit": None}
        for eff in skill["skillEffects"]:
            d = next(x for x in eff["skillEffectDetails"] if x["level"] == uc.skillLevel)
            t = eff["skillEffectType"]
            if t in ("score_up", "score_up_condition_life", "score_up_keep"):
                if eff.get("skillEnhance") is not None:
                    ret["scoreUpSameUnit"] = {"unit": eff["skillEnhance"]["skillEnhanceCondition"]["unit"],
                                              "value": eff["skillEnhance"]["activateEffectValue"]}
                ret["scoreUpBasic"] = max(ret["scoreUpBasic"], d["activateEffectValue"])
            elif t == "life_recovery":
                ret["lifeRecovery"] += d["activateEffectValue"]
            elif t == "score_up_character_rank":
                if eff.get("activateCharacterRank") is not None and eff["activateCharacterRank"] <= character_rank:
                    ret["scoreUpCharacterRank"] = max(ret["scoreUpCharacterRank"], d["activateEffectValue"])
            elif t == "other_member_score_up_reference_rate":
                ret["scoreUpReference"] = {"rate": d["activateEffectValue"], "max": d.get("activateEffectValue2") or 0}
            elif t == "score_up_unit_count":
                if ret["scoreUpDifferentUnit"] is None:
                    ret["scoreUpDifferentUnit"] = {}
                if eff.get("activateUnitCount") is not None:
                    ret["scoreUpDifferentUnit"][eff["activateUnitCount"]] = d["activateEffectValue"]
        return ret

    def card_skill(self, uc: UserCard, user: UserData, score_up_limit: int = INF) -> SkillMap:
        card = self.m.get("cards", uc.cardId)
        rank = user.character_ranks[card["characterId"]]
        details = [self._detail(uc, s, rank) for s in self._skills_of(uc, card)]
        self_fixed = lambda d: d["scoreUpBasic"] + d["scoreUpCharacterRank"]
        max_basic = min(max([self_fixed(d) for d in details] + [0]), score_up_limit)
        max_life = max([d["lifeRecovery"] for d in details] + [0])
        sm = SkillMap()
        sm.set_fixed(SkillPrepare(max_basic, max_basic, max_life))
        for d in details:
            sf = self_fixed(d)
            if d["scoreUpSameUnit"] is not None:
                for i in range(1, 6):
                    v = min(sf + (5 if i == 5 else i - 1) * d["scoreUpSameUnit"]["value"], score_up_limit)
                    sm.set_same_unit(d["scoreUpSameUnit"]["unit"], i, SkillPrepare(v, v, d["lifeRecovery"]))
            if d["scoreUpReference"] is not None:
                max_value = min(sf + d["scoreUpReference"]["max"], score_up_limit)
                if max_value > max_basic:
                    sm.set_reference(SkillPrepare(max_basic, max_value, d["lifeRecovery"],
                                                  {"base": sf, "rate": d["scoreUpReference"]["rate"], "max": max_value}))
            if d["scoreUpDifferentUnit"] is not None:
                for key, value in d["scoreUpDifferentUnit"].items():
                    # DEVIATION (see DEVIATIONS.md #1): upstream caps with scoreUpSelfFixed, which makes this branch dead.
                    cur = min(sf + value, score_up_limit)
                    if cur > max_basic:
                        sm.set_diff_unit(key, SkillPrepare(cur, cur, d["lifeRecovery"]))
        return sm

    def deck_skills(self, deck: list[int], user: UserData, units_of, score_up_limit: int = INF) -> list[dict]:
        """Effective skill of each deck card (leader first), incl. reference ('吸') skills."""
        cards = [self.m.get("cards", cid) for cid in deck]
        counts: dict[str, int] = {}
        for card in cards:
            counts[card["attr"]] = counts.get(card["attr"], 0) + 1
            for u in units_of(card):
                counts[u] = counts.get(u, 0) + 1
        prepared = []
        for cid, card in zip(deck, cards):
            sm = self.card_skill(user.cards[cid], user, score_up_limit)
            best = sm.get("diff", len(counts) - 1)
            for u in units_of(card):
                cur = sm.get(u, counts[u])
                if cur.scoreUpFixed > best.scoreUpFixed:
                    best = cur
            prepared.append((cid, best))
        out = []
        for cid, sp in prepared:
            score_up = sp.scoreUpFixed
            if sp.scoreUpReference is not None:
                other_max = max([o.scoreUpToReference for c, o in prepared if c != cid] + [0])
                ref = sp.scoreUpReference
                new = min(ref["base"] + math.floor(other_max * ref["rate"] / 100), ref["max"])
                score_up = max(score_up, new)
            out.append({"cardId": cid, "scoreUp": score_up, "lifeRecovery": sp.lifeRecovery})
        return out
