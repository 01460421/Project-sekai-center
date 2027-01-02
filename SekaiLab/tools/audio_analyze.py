"""Analyse a song for charting: tempo/beat grid, downbeats, sections, band onsets, sustained tones.
usage: audio_analyze.py <audio> <out_dir>"""
import json, sys
from pathlib import Path
import numpy as np
import librosa

SR, HOP = 22050, 256


def band_env(S_db_lin, freqs, lo, hi):
    m = (freqs >= lo) & (freqs < hi)
    x = np.log1p(S_db_lin[m]).sum(0)
    d = np.maximum(0, np.diff(x, prepend=x[0]))
    return d / (d.max() + 1e-9)


def main(path, out):
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    y, _ = librosa.load(path, sr=SR, mono=True)
    dur = len(y) / SR
    yh, yp = librosa.effects.hpss(y)
    S = np.abs(librosa.stft(y, n_fft=2048, hop_length=HOP))
    Sp = np.abs(librosa.stft(yp, n_fft=2048, hop_length=HOP))
    Sh = np.abs(librosa.stft(yh, n_fft=2048, hop_length=HOP))
    freqs = librosa.fft_frequencies(sr=SR, n_fft=2048)
    env = {
        "kick": band_env(Sp, freqs, 20, 150),
        "snare": band_env(Sp, freqs, 150, 2000),
        "hat": band_env(Sp, freqs, 5000, 11000),
        "harm": band_env(Sh, freqs, 150, 4000),
    }
    oenv = librosa.onset.onset_strength(y=y, sr=SR, hop_length=HOP)
    tempo, beats = librosa.beat.beat_track(onset_envelope=oenv, sr=SR, hop_length=HOP, tightness=200)
    bt = librosa.frames_to_time(beats, sr=SR, hop_length=HOP)
    ibi = np.diff(bt)
    # fit constant tempo grid by linear regression of beat index -> time
    idx = np.arange(len(bt)); A = np.vstack([idx, np.ones_like(idx)]).T
    (period, t0), *_ = np.linalg.lstsq(A, bt, rcond=None)
    resid = bt - (idx * period + t0)
    bpm = 60 / period
    # refine phase/period with kick+snare onset fold on a fine search
    times = librosa.frames_to_time(np.arange(len(oenv)), sr=SR, hop_length=HOP)
    def score(p, ph):
        g = np.arange(ph, dur, p / 2)
        fr = np.clip(np.round(g * SR / HOP).astype(int), 0, len(oenv) - 1)
        return (env["kick"][fr] + env["snare"][fr]).mean()
    best = (score(period, t0 % period), period, t0 % period)
    for p in np.linspace(period * 0.998, period * 1.002, 41):
        for ph in np.linspace(0, p, 96, endpoint=False):
            s = score(p, ph)
            if s > best[0]:
                best = (s, p, ph)
    _, period, phase = best
    bpm = 60 / period
    # downbeat: which of 4 beat phases has strongest kick
    grid = np.arange(phase, dur, period)
    fr = np.clip(np.round(grid * SR / HOP).astype(int), 0, len(oenv) - 1)
    kick_at = env["kick"][fr]
    db_phase = int(np.argmax([kick_at[i::4].mean() for i in range(4)]))
    first_down = grid[db_phase]
    # sections: beat-synchronous chroma+mfcc, agglomerative on bars
    bar_starts = np.arange(first_down, dur, period * 4)
    bf = np.clip(np.round(bar_starts * SR / HOP).astype(int), 0, S.shape[1] - 1)
    chroma = librosa.feature.chroma_stft(S=Sh ** 2, sr=SR)
    mfcc = librosa.feature.mfcc(S=librosa.power_to_db(librosa.feature.melspectrogram(S=S ** 2, sr=SR)), n_mfcc=13)
    rms = librosa.feature.rms(S=S)[0]
    feat = np.vstack([librosa.util.sync(chroma, bf, aggregate=np.median), librosa.util.sync(mfcc, bf, aggregate=np.median)])
    nb = feat.shape[1]
    # novelty on bar features (checkerboard)
    F = (feat - feat.mean(1, keepdims=True)) / (feat.std(1, keepdims=True) + 1e-9)
    Ssm = np.corrcoef(F.T)
    k = 4; nov = np.zeros(nb)
    ker = np.kron(np.array([[1, -1], [-1, 1]]), np.ones((k, k)))
    for i in range(k, nb - k):
        nov[i] = (Ssm[i - k:i + k, i - k:i + k] * ker).sum()
    # per-bar descriptors
    bars = []
    for i in range(len(bar_starts)):
        a = bar_starts[i]; b = a + period * 4
        fa, fb = int(a * SR / HOP), min(int(b * SR / HOP), len(oenv))
        if fb <= fa: continue
        def cnt(e, thr=0.25):
            seg = e[fa:fb]; pk = librosa.util.peak_pick(seg, pre_max=3, post_max=3, pre_avg=5, post_avg=5, delta=0.05, wait=3)
            return int((seg[pk] > thr).sum()) if len(pk) else 0
        bars.append({"i": i, "t": round(float(a), 3), "rms": float(rms[fa:fb].mean()),
                     "kick": cnt(env["kick"]), "snare": cnt(env["snare"]), "hat": cnt(env["hat"]), "harm": cnt(env["harm"]),
                     "novelty": float(nov[i]) if i < nb else 0.0})
    np.savez_compressed(out / "env.npz", times=times, **env, oenv=oenv / (oenv.max() + 1e-9), rms=rms)
    info = {"duration": dur, "bpm": bpm, "period": period, "phase": phase, "first_downbeat": first_down,
            "beat_track_bpm": float(np.atleast_1d(tempo)[0]), "beat_resid_ms_std": float(resid.std() * 1000),
            "n_bars": len(bars), "bars": bars}
    json.dump(info, open(out / "analysis.json", "w"), indent=1)
    print(json.dumps({k: v for k, v in info.items() if k != "bars"}, indent=1))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
