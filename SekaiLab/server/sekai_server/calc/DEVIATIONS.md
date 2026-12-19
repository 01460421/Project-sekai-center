# Deviations from upstream sekai-calculator (commit a68c8fa)

| # | upstream | here | reason |
|---|---|---|---|
| 1 | `card-skill-calculator.ts` `score_up_unit_count`: `current = min(selfFixed + value, selfFixed)` | `min(selfFixed + value, scoreUpLimit)` | Upstream cap makes the branch unreachable (value can never exceed selfFixed); every other branch caps with `scoreUpLimit` ("强制封顶"). Treated as a typo. **Unverified against the game.** |
| 2 | play-level factor computed as `1 + (level-5)*0.005` | (not used yet) master `ingamePlayLevels.scoreCoefficient` will be used | formula disagrees with master for levels 1–4 (formula 0.98–0.995, master 1.0) |
| 3 | event bonus / World Link support deck | not ported yet | out of current scope; not a simplification of power/skill |

Ported faithfully (including float32 rounding via `Math.fround` semantics):
card base power (level params, special training, read episodes, master lessons, MySEKAI canvas),
area item bonus (unit/attr/character targeting, all-match rates), character rank bonus, MySEKAI fixture and gate bonuses,
honor bonus, deck unit/attribute counting, card skill map (fixed / same-unit enhance / reference / unit-count), deck skill resolution incl. reference skills.

Not ported on purpose: `LiveCalculator` expected-value scoring (it averages multi-live skills as "leader 100%, others 20%",
an approximation for deck recommendation, not the in-game rule).
