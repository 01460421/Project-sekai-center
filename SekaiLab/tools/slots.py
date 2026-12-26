"""Per-slot musical salience on a 1/6-beat grid of the tempo map.
usage: slots.py <out_dir>  -> slots.npz (beat, sub, time, kick, snare, hat, harm, onset, sustain)"""
import sys
from pathlib import Path
import numpy as np


def main(out):
    out = Path(out)
    z = np.load(out / "env.npz"); beats = np.load(out / "beats.npy"); t = z["times"]
    ts, ws = np.load(out / "onsets.npy")
    rows = []
    harm_lvl = np.convolve(z["harm"], np.ones(9) / 9, mode="same")
    for k in range(len(beats) - 1):
        a, b = beats[k], beats[k + 1]
        for j in range(6):
            x = a + (b - a) * j / 6
            m = (t >= x - 0.025) & (t <= x + 0.025)
            j0 = np.searchsorted(ts, x - 0.025); j1 = np.searchsorted(ts, x + 0.025)
            on = ws[j0:j1].max() if j1 > j0 else 0.0
            # sustain: harmonic onset at x but little new harmonic onset over the next beat
            nxt = (t > x + 0.05) & (t < x + (b - a))
            sus = float(z["harm"][m].max() - z["harm"][nxt].max() if nxt.any() else 0.0)
            rows.append((k, j, x, z["kick"][m].max(), z["snare"][m].max(), z["hat"][m].max(), z["harm"][m].max(), on, sus))
    A = np.array(rows)
    np.savez_compressed(out / "slots.npz", beat=A[:, 0].astype(int), sub=A[:, 1].astype(int), time=A[:, 2],
                        kick=A[:, 3], snare=A[:, 4], hat=A[:, 5], harm=A[:, 6], onset=A[:, 7] / A[:, 7].max(), sustain=A[:, 8])
    # summary: average salience by sub position
    for j in range(6):
        s = A[A[:, 1] == j]
        print(j, "kick %.3f snare %.3f hat %.3f harm %.3f onset %.3f" % tuple(s[:, 3:8].mean(0) / np.array([1, 1, 1, 1, A[:, 7].max()])))


if __name__ == "__main__":
    main(sys.argv[1])
