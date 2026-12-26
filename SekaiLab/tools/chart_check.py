"""Check a generated SUS against official Append statistics and a level model.
usage: chart_check.py <sus> <difficulty>"""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from sus import parse, combo_count
import chart_study as cs
import multifinger as mf
import min_fingers as mfg

sus, diff = sys.argv[1], sys.argv[2]
text = Path(sus).read_text()
c = parse(text)
a = cs.analyse(text)
a["total"] = combo_count(c)
a["nps"] = a["total"] / a["dur"]
m = mf.load(text)
taps, sl = mfg.intervals(text)
fing = mfg.need(taps, sl, 0.100)
a.update({k: v for k, v in m.items()})
out = {"combo": combo_count(c), "dur": round(a["dur"], 1), "judged/s": round(a["judged"] / a["dur"], 2),
       "nps(combo/s)": round(a["nps"], 2), "peak2": a["peak2"], "peak5": a["peak5"], "chord_rate": round(a["chord_rate"], 3),
       "held_tap_share": round(a["held_tap_share"], 3), "max_chord": a["max_chord"], "max_concurrent_slides": a["max_concurrent_slides"],
       "crit/s": round(a["crit"] / a["dur"], 2), "flick/s": round(a["flick"] / a["dur"], 2), "trace/s": round(a["trace"] / a["dur"], 2),
       "slides/s": round(a["slides"] / a["dur"], 2), "til_changes": a["til_changes"], "guides": a["guides"],
       "min_fingers": fing[0], "sec_ge3_share": round(fing[1][3] / a["dur"], 3), "sec_ge4_share": round(fing[1][4] / a["dur"], 3),
       "stream_long": a["stream_long"], "jumps": a["jumps"], "zigzag": a["slide_zigzag_total"], "grid": a["grid"]}
# level model on official charts of the same difficulty (leave nothing out: this chart is not in the set)
F = [json.loads(l) for l in open("reports/chart_study_features.jsonl")]
R = {(r["music_id"], r["difficulty"]): r for r in map(json.loads, open("reports/min_fingers.jsonl"))}
ref = [f for f in F if f["difficulty"] == diff]
def vec(f, r):
    return [f["judged"] / f["dur"], f["nps"], f["slides"] / max(f["heads"], 1), f["peak2"], f["chord_rate"],
            f["til_changes"] or 0, f["flick"] / f["dur"], f["slide_zigzag_total"], r["sec_ge3_100"] / r["dur"], r["sec_ge4_100"] / r["dur"]]
X = np.array([vec(f, R[(f["music_id"], diff)]) for f in ref]); y = np.array([f["level"] for f in ref], float)
X1 = np.column_stack([np.ones(len(y)), X]); b = np.linalg.lstsq(X1, y, rcond=None)[0]
mine = np.array([1] + vec(a, {"sec_ge3_100": fing[1][3], "sec_ge4_100": fing[1][4], "dur": a["dur"]}))
res = y - X1 @ b
out["predicted_level"] = round(float(mine @ b), 2)
out["model_rmse"] = round(float(np.sqrt((res ** 2).mean())), 2)
# density-only model
X2 = np.column_stack([np.ones(len(y)), X[:, 0]]); b2 = np.linalg.lstsq(X2, y, rcond=None)[0]
out["predicted_level_density_only"] = round(float(b2[0] + b2[1] * a["judged"] / a["dur"]), 2)
print(json.dumps(out, ensure_ascii=False, indent=1))
