"""Fit combo-counting rules against master musicDifficulties.totalNoteCount."""
import sys, os, json, collections
sys.path.insert(0, os.path.dirname(__file__))
from sus import parse
charts_dir, mdir = sys.argv[1:3]
diffs = {(d["musicId"], d["musicDifficulty"]): d for d in json.load(open(f"{mdir}/musicDifficulties.json"))}
def features(c):
    pos = lambda n: (n.tick, n.lane, n.width)
    slide_pts = {pos(n) for s in c.slides for n in s}
    f = collections.Counter()
    for t in c.taps:
        if not 2 <= t.lane <= 13: f["marker"] += 1; continue   # lane 0 = skill, lane 15 = fever
        f[f"tap{t.type}" + ("_onslide" if pos(t) in slide_pts else "")] += 1
    for s in c.slides:
        f["s_start"] += sum(n.type == "1" for n in s); f["s_end"] += sum(n.type == "2" for n in s)
        f["s_vis"] += sum(n.type == "3" for n in s); f["s_hid"] += sum(n.type == "5" for n in s)
        a, b = s[0].tick, s[-1].tick
        half = c.tpb // 2
        f["half_grid"] += sum(1 for k in range((a // half) + 1, -(-b // half)) )   # global 8th grid strictly inside
        f["half_rel"] += max(0, (b - a - 1) // half)                             # relative to start
    return f
rows = []
for d in sorted(os.listdir(charts_dir)):
    if not d.endswith("_01") or not d[:4].isdigit(): continue
    for fn in os.listdir(os.path.join(charts_dir, d)):
        diff = fn[:-4]; key = (int(d[:4]), diff)
        if key not in diffs: continue
        c = parse(open(os.path.join(charts_dir, d, fn), encoding="utf-8", errors="replace").read())
        rows.append((key, features(c), diffs[key]["totalNoteCount"]))
print("charts matched to master:", len(rows))
tapkeys = sorted({k for _, f, _ in rows for k in f if k.startswith("tap")})
print("tap feature keys:", tapkeys)
# candidate formulas
def F(f, taps, grid):
    return sum(f[k] for k in taps) + f["s_start"] + f["s_end"] + f["s_vis"] + f[grid]
results = {}
import itertools
base_taps = [k for k in tapkeys if not k.endswith("_onslide")]
for r in range(len(base_taps) + 1):
    for taps in itertools.combinations(base_taps, r):
        for grid in ("half_grid", "half_rel"):
            ok = sum(F(f, taps, grid) == t for _, f, t in rows)
            results[(taps, grid)] = ok
best = sorted(results.items(), key=lambda kv: -kv[1])[:5]
for (taps, grid), ok in best: print(f"{ok}/{len(rows)} ({ok/len(rows):.1%})  taps={taps} grid={grid}")
(taps, grid), _ = best[0]
bad = [(k, F(f, taps, grid), t) for k, f, t in rows if F(f, taps, grid) != t]
print("mismatch sample:", bad[:10])
json.dump({"best_taps": taps, "grid": grid, "match": best[0][1], "total": len(rows), "mismatches": bad[:200]}, open("reports/sus_combo_fit.json", "w"), default=str, indent=1)
