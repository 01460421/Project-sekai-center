"""Per-bar descriptors on the tempo map. usage: bar_table.py <out_dir>"""
import json, sys
from pathlib import Path
import numpy as np
import librosa

SR, HOP = 22050, 256


def main(out):
    out = Path(out)
    z = np.load(out / "env.npz"); beats = np.load(out / "beats.npy")
    t = z["times"]; fr = lambda x: np.clip(np.searchsorted(t, x), 0, len(t) - 1)
    k = z["kick"]; s = z["snare"]
    # downbeat phase: beat position mod 4 with strongest kick, and with lowest snare (backbeat on 2/4)
    kb = np.array([k[fr(b)] for b in beats]); sb = np.array([s[fr(b)] for b in beats])
    score = [kb[i::4].mean() - 0.5 * sb[i::4].mean() for i in range(4)]
    ph = int(np.argmax(score))
    bars = []
    ts, ws = np.load(out / "onsets.npy")
    for i in range(ph, len(beats) - 4, 4):
        a, b = beats[i], beats[i + 4]
        m = (t >= a) & (t < b)
        on = (ts >= a) & (ts < b)
        bars.append({"bar": len(bars), "t": round(float(a), 2), "beat_idx": i,
                     "rms": round(float(z["rms"][m].mean()), 4),
                     "kick": round(float(k[m].mean()), 3), "snare": round(float(s[m].mean()), 3),
                     "hat": round(float(z["hat"][m].mean()), 3), "harm": round(float(z["harm"][m].mean()), 3),
                     "onsets": int(on.sum()), "strong": int((ws[on] > np.quantile(ws, 0.6)).sum())})
    json.dump({"downbeat_phase": ph, "phase_scores": [float(x) for x in score], "bars": bars}, open(out / "bars.json", "w"), indent=1)
    print("downbeat phase", ph, np.round(score, 3))
    rmsmax = max(b["rms"] for b in bars)
    for b in bars:
        bar = "#" * int(b["rms"] / rmsmax * 30)
        print(f"{b['bar']:3d} {b['t']:7.2f} on{b['onsets']:3d} st{b['strong']:3d} k{b['kick']:.2f} s{b['snare']:.2f} h{b['hat']:.2f} hm{b['harm']:.2f} {bar}")


if __name__ == "__main__":
    main(sys.argv[1])
