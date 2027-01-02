"""Card and deck power. Port of sekai-calculator card-power-calculator.ts / deck-calculator.ts (power part)."""
from __future__ import annotations

import math
from dataclasses import dataclass

from ..master import MasterData
from .f32 import fround as f
from .userdata import UserCard, UserData


@dataclass(frozen=True)
class PowerDetail:
    base: int
    areaItemBonus: int
    characterBonus: int
    fixtureBonus: int
    gateBonus: int

    @property
    def total(self) -> int:
        return self.base + self.areaItemBonus + self.characterBonus + self.fixtureBonus + self.gateBonus


class PowerCalculator:
    def __init__(self, master: MasterData):
        self.m = master
        self._episodes = {e["id"]: e for e in master.table("cardEpisodes")}
        self._lessons = master.table("masterLessons")
        self._canvas = {c["cardRarityType"]: c for c in master.table("cardMysekaiCanvasBonuses")}
        self._char_ranks = {(r["characterId"], r["characterRank"]): r for r in master.table("characterRanks")}
        self._area_levels = {(a["areaItemId"], a["level"]): a for a in master.table("areaItemLevels")}
        self._chars = {c["id"]: c for c in master.table("gameCharacters")}
        self._gates = {g["id"]: g for g in master.table("mysekaiGates")}
        self._gate_levels = {(g["mysekaiGateId"], g["level"]): g for g in master.table("mysekaiGateLevels")}
        self._honors = {h["id"]: h for h in master.table("honors")}

    # ---- card level ---------------------------------------------------------------
    def card_units(self, card: dict) -> list[str]:
        units = []
        if card["supportUnit"] != "none":
            units.append(card["supportUnit"])
        units.append(self._chars[card["characterId"]]["unit"])
        return units

    def base_powers(self, uc: UserCard, card: dict, has_canvas: bool) -> list[int]:
        params = {p["cardParameterType"]: p["power"] for p in card["cardParameters"] if p["cardLevel"] == uc.level}
        try:
            ret = [params["param1"], params["param2"], params["param3"]]
        except KeyError:
            raise ValueError(f"card {card['id']} has no parameters for level {uc.level}")
        if uc.specialTrainingStatus == "done":
            ret[0] += card["specialTrainingPower1BonusFixed"]
            ret[1] += card["specialTrainingPower2BonusFixed"]
            ret[2] += card["specialTrainingPower3BonusFixed"]
        for ep in uc.episodes:
            if ep.scenarioStatus == "already_read":
                e = self._episodes[ep.cardEpisodeId]
                ret[0] += e["power1BonusFixed"]; ret[1] += e["power2BonusFixed"]; ret[2] += e["power3BonusFixed"]
        for ml in self._lessons:
            if ml["cardRarityType"] == card["cardRarityType"] and ml["masterRank"] <= uc.masterRank:
                ret[0] += ml["power1BonusFixed"]; ret[1] += ml["power2BonusFixed"]; ret[2] += ml["power3BonusFixed"]
        if has_canvas:
            c = self._canvas[card["cardRarityType"]]
            ret[0] += c["power1BonusFixed"]; ret[1] += c["power2BonusFixed"]; ret[2] += c["power3BonusFixed"]
        return ret

    @staticmethod
    def _rate_bonus(rates: list[float], base: list[int]) -> int:
        return sum(math.floor(f(f(f(r) * f(0.01)) * base[i])) for i, r in enumerate(rates))

    def character_bonus(self, base: list[int], character_id: int, user: UserData) -> int:
        rank = user.character_ranks[character_id]
        cr = self._char_ranks[(character_id, rank)]
        return self._rate_bonus([cr["power1BonusRate"], cr["power2BonusRate"], cr["power3BonusRate"]], base)

    @staticmethod
    def fixture_bonus(base: list[int], character_id: int, user: UserData, limit: int | None = None) -> int:
        if character_id not in user.mysekai_fixture_bonus:
            return 0
        bonus = user.mysekai_fixture_bonus[character_id]
        if limit is not None:
            bonus = min(bonus, limit)
        return math.floor(f(sum(base) * f(f(f(bonus) / f(10)) / f(100))))

    def gate_bonuses(self, user: UserData) -> list[tuple[str, float]]:
        out = []
        for gid, lv in user.mysekai_gates.items():
            g, gl = self._gates.get(gid), self._gate_levels.get((gid, lv))
            if g and gl:
                out.append((g["unit"], gl["powerBonusRate"]))
        return out

    @staticmethod
    def gate_bonus(base: list[int], gates: list[tuple[str, float]], units: list[str]) -> int:
        only_piapro = units == ["piapro"]
        rate = 0.0
        for unit, r in gates:
            if only_piapro or unit in units:
                rate = max(rate, r)
        return math.floor(f(sum(base) * f(f(rate) * f(0.01))))

    def area_item_levels(self, user: UserData) -> list[dict]:
        return [self._area_levels[(aid, lv)] for aid, lv in user.area_items.items()]

    def area_item_bonus(self, levels: list[dict], base: list[int], character_id: int, unit: str,
                        same_unit: bool, attr: str, same_attr: bool) -> int:
        acc = [0.0, 0.0, 0.0]
        for a in levels:
            if not (a["targetUnit"] in ("any", unit) and a["targetCardAttr"] in ("any", attr)
                    and a.get("targetGameCharacterId") in (None, character_id)):
                continue
            all_match = (a["targetUnit"] != "any" and same_unit) or (a["targetCardAttr"] != "any" and same_attr)
            rates = [a["power1AllMatchBonusRate"] if all_match else a["power1BonusRate"],
                     a["power2AllMatchBonusRate"] if all_match else a["power2BonusRate"],
                     a["power3AllMatchBonusRate"] if all_match else a["power3BonusRate"]]
            for i, r in enumerate(rates):
                acc[i] = f(acc[i] + f(r))
        return sum(math.floor(f(f(f(v) * f(0.01)) * base[i])) for i, v in enumerate(acc))

    def card_power_map(self, uc: UserCard, user: UserData,
                       fixture_limit: int | None = None) -> dict[tuple[str, bool, bool], PowerDetail]:
        """Power for every (unit, sameUnit, sameAttr) case, as CardDetailMapPower."""
        card = self.m.get("cards", uc.cardId)
        if card is None:
            raise ValueError(f"unknown card {uc.cardId}")
        units = self.card_units(card)
        base = self.base_powers(uc, card, uc.cardId in user.mysekai_canvas_cards)
        cb = self.character_bonus(base, card["characterId"], user)
        fb = self.fixture_bonus(base, card["characterId"], user, fixture_limit)
        gb = self.gate_bonus(base, self.gate_bonuses(user), units)
        levels = self.area_item_levels(user)
        out = {}
        for unit in units:
            for same_unit in (False, True):
                for same_attr in (False, True):
                    ab = self.area_item_bonus(levels, base, card["characterId"], unit, same_unit, card["attr"], same_attr)
                    out[(unit, same_unit, same_attr)] = PowerDetail(sum(base), ab, cb, fb, gb)
        return out

    # ---- deck level ---------------------------------------------------------------
    def honor_bonus(self, user: UserData) -> int:
        total = 0
        for hid, lv in user.honors.items():
            levels = {l["level"]: l for l in self._honors[hid]["levels"]}
            total += levels[lv]["bonus"]
        return total

    def deck_power(self, deck: list[int], user: UserData) -> dict:
        """deck: up to 5 cardIds, leader first. Returns per-card and total power breakdown."""
        if not 1 <= len(deck) <= 5 or len(set(deck)) != len(deck):
            raise ValueError("deck must contain 1..5 distinct cards")
        cards = [self.m.get("cards", cid) for cid in deck]
        counts: dict[str, int] = {}
        for card in cards:
            counts[card["attr"]] = counts.get(card["attr"], 0) + 1
            for u in self.card_units(card):
                counts[u] = counts.get(u, 0) + 1
        per_card = []
        for cid, card in zip(deck, cards):
            pm = self.card_power_map(user.cards[cid], user)
            units = self.card_units(card)
            same_attr = counts[card["attr"]] == 5
            best = pm[(units[0], counts[units[0]] == 5, same_attr)]
            for u in units:
                cur = pm[(u, counts[u] == 5, same_attr)]
                if cur.total > best.total:
                    best = cur
            per_card.append((cid, best))
        hb = self.honor_bonus(user)
        sums = {k: sum(getattr(p, k) for _, p in per_card)
                for k in ("base", "areaItemBonus", "characterBonus", "fixtureBonus", "gateBonus")}
        return {"cards": [{"cardId": c, **p.__dict__, "total": p.total} for c, p in per_card],
                **sums, "honorBonus": hb, "total": sum(p.total for _, p in per_card) + hb}
