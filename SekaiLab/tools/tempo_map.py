"""Beat-time map for a song whose tempo drifts.
1. Track beats on the kick+snare envelope (no skips allowed: every IBI checked).
2. Snap each beat to the nearest sub-frame percussive onset within 20 ms (removes the 11.6 ms frame grid).
3. Smooth beat time vs beat index with a spline (tempo changes slowly), extend both ends at the local period.
usage: tempo_map.py <out_dir>   (reads env.npz and onsets.npy from audio_analyze.py)"""
import json, sys
from pathlib import Path
import numpy as np
import librosa
from scipy.interpolate import UnivariateSpline

SR, HOP = 22050, 256


def main(out):
    out = Path(out)
    z = np.load(out / "env.npz")
    env = z["kick"] + 0.7 * z["snare"]
    dur = float(z["times"][-1])
    _, b = librosa.beat.beat_track(onset_envelope=env, sr=SR, hop_length=HOP, start_bpm=134, tightness=400)
    bt = librosa.frames_to_time(b, sr=SR, hop_length=HOP)
    ibi = np.diff(bt)
    assert ((ibi > 0.40) & (ibi < 0.50)).all(), "tracked beats skip; fix before charting"
    ts, ws = np.load(out / "onsets.npy")
    snapped = bt.copy()
    for i, t in enumerate(bt):
        j = np.searchsorted(ts, t)
        cand = [k for k in (j - 1, j) if 0 <= k < len(ts) and abs(ts[k] - t) < 0.02]
        if cand:
            snapped[i] = ts[max(cand, key=lambda k: ws[k])]
    idx = np.arange(len(bt), dtype=float)
    sp = UnivariateSpline(idx, snapped, k=3, s=len(bt) * 0.012 ** 2)
    beats = sp(idx)
    # extend ends using the local period
    p0 = beats[1] - beats[0]; p1 = beats[-1] - beats[-2]
    pre = []
    t = beats[0] - p0
    while t > 0.05:
        pre.insert(0, t); t -= p0
    post = []
    t = beats[-1] + p1
    while t < dur:
        post.append(t); t += p1
    allb = np.concatenate([pre, beats, post])
    def near(x, g):
        j = np.clip(np.searchsorted(g, x), 1, len(g) - 1)
        return np.minimum(np.abs(x - g[j - 1]), np.abs(x - g[j]))
    sub = lambda d: np.sort(np.concatenate([allb[:-1] + (allb[1:] - allb[:-1]) * k / d for k in range(d)]))
    strong = ws > np.quantile(ws, 0.6)
    rep = {"n_beats": len(allb), "first_beat": float(allb[0]),
           "bpm_first": float(60 / p0), "bpm_last": float(60 / p1),
           "resid_ms_std": float((snapped - beats).std() * 1000),
           "strong_onsets_within_20ms": {}}
    for d in (1, 2, 4, 3, 6):
        g = sub(d)
        rep["strong_onsets_within_20ms"][f"div{d}"] = round(float((near(ts[strong], g) < 0.02).mean()), 3)
        rep["strong_onsets_within_20ms"][f"div{d}_control"] = round(float((near(ts[strong], g + (allb[1] - allb[0]) / d / 2) < 0.02).mean()), 3)
    np.save(out / "beats.npy", allb)
    json.dump(rep, open(out / "tempo_map.json", "w"), indent=1)
    print(json.dumps(rep, indent=1))


if __name__ == "__main__":
    main(sys.argv[1])
