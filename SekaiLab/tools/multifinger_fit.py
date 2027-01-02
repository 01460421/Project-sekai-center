"""Does multi-finger load explain Append levels? Leave-one-out linear fits, baseline vs +multi-finger."""
import json, sys
import numpy as np
from scipy.stats import spearmanr

F = {(r["music_id"], r["difficulty"]): r for r in map(json.loads, open("reports/chart_study_features.jsonl"))}
M = {(r["music_id"], r["difficulty"]): r for r in map(json.loads, open("reports/multifinger.jsonl"))}

def base(r):
    return {"action_nps": r["judged"] / r["dur"], "nps": r["nps"], "slide_share": r["slides"] / max(r["heads"], 1),
            "peak2": r["peak2"], "chord_rate": r["chord_rate"]}
MF = ["mf_mean", "mf_ge3", "mf_ge4", "mf_load_nps", "mf_load_peak2", "mf_held_heads_nps", "mf_held2_share", "mf_max"]

def loo(X, y):
    X = np.column_stack([np.ones(len(y)), X]); err = []
    for i in range(len(y)):
        m = np.ones(len(y), bool); m[i] = False
        b, *_ = np.linalg.lstsq(X[m], y[m], rcond=None)
        err.append(X[i] @ b - y[i])
    e = np.array(err)
    return round(float(np.sqrt((e ** 2).mean())), 3), round(float((np.abs(e) <= 1).mean()), 3)

out = {}
for d in ("master", "append"):
    ks = [k for k in F if k[1] == d and k in M]
    y = np.array([F[k]["level"] for k in ks], float)
    B = [base(F[k]) for k in ks]
    res = {"n": len(ks), "spearman": {}}
    for name in list(B[0]) + MF:
        v = [b[name] for b in B] if name in B[0] else [M[k][name] for k in ks]
        res["spearman"][name] = round(float(spearmanr(v, y)[0]), 3)
    Xb = np.array([[b[n] for n in B[0]] for b in B])
    Xm = np.array([[M[k][n] for n in MF] for k in ks])
    res["loo_baseline"] = loo(Xb, y)
    res["loo_baseline_plus_mf"] = loo(np.hstack([Xb, Xm]), y)
    res["loo_mf_only"] = loo(Xm, y)
    res["loo_load_nps_only"] = loo(Xm[:, [MF.index("mf_load_nps")]], y)
    res["loo_action_nps_only"] = loo(Xb[:, [0]], y)
    out[d] = res
json.dump(out, open("reports/multifinger_fit.json", "w"), indent=1, ensure_ascii=False)
print(json.dumps(out, indent=1, ensure_ascii=False))
