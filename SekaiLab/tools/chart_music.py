"""Align official charts with their music and measure what the notes follow.

usage: chart_music.py <charts_dir> <master_dir> <features_dir> <out.jsonl> [difficulties=master,append]

Timing: chart time t (seconds from tick 0) plays at audio time t + fillerSec + residual. The residual is
measured per song, not assumed: the low-band (kick) onset strength is folded onto the chart's beat grid and
the phase of its peak gives the offset (Tell Your World: +65 ms). It is reported so the assumption can be checked.

Per chart:
  follow_<band>: share of note heads within +-TOL of an onset of that band (low=kick/bass, mid=snare/vocal body,
                 high=hats/cymbals, harm=melodic/vocal note starts); none = on no onset at all
  baseline_<band>: the same share with the chart moved +-1/32 note, i.e. half a 16th grid step (chance level)
  cover_<band>: share of strong onsets (top 30 % of that band, inside the charted span) that carry a note
  accent_crit / accent_flick / accent_tap: mean z-scored overall onset strength at those notes
  slide_perc_ratio: overall onset activity while a slide is held / while not
  density_loudness_r: Spearman r between note density and loudness over 2-measure blocks
  fever_vs_loudest: whether the fever span overlaps the loudest 8-measure block
"""
import json
import sys
from bisect import bisect_right
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from sus import parse  # noqa: E402
from chart_stats import split_slides  # noqa: E402
from chart_study import Timing  # noqa: E402

TOL = 0.03   # s; dense 16th charts at 200 BPM have 75 ms grid steps, so the window must stay well under half a step
BANDS = ("low", "mid", "high", "harm")
RESIDUAL_MEDIAN = 0.040   # s; median of measured residuals (first 38 charts); re-checked on the full set


def beat_of_sec(T, s):
    """Inverse of Timing.sec: beat index (ticks / tpb) at chart second s (handles BPM changes)."""
    i = max(bisect_right(T.cum, s) - 1, 0)
    t0, b = T.bpms[i]
    return (t0 + (s - T.cum[i]) * b / 60 * T.tpb) / T.tpb


def residual_offset(T, z, filler):
    hop = float(z["hop"]) / float(z["sr"])
    e = z["env_low"].astype(np.float32)
    t = np.arange(len(e)) * hop - filler
    sel = (t > 0) & (t < T.cum[-1] + 600)
    beats = np.array([beat_of_sec(T, x) for x in t[sel][::2]])
    ph = beats % 1.0
    ev = e[sel][::2]
    bins = np.linspace(0, 1, 49)
    m = np.array([ev[(ph >= a) & (ph < b)].mean() if np.any((ph >= a) & (ph < b)) else 0 for a, b in zip(bins, bins[1:])])
    k = int(np.argmax(m))
    phase = (bins[k] + bins[k + 1]) / 2
    if phase > .5:
        phase -= 1
    bpm0 = T.bpms[0][1]
    return phase * 60 / bpm0, float(m.max() / max(m.mean(), 1e-9))


def near(on, x):
    i = np.searchsorted(on, x)
    a = on[np.clip(i, 0, len(on) - 1)]
    b = on[np.clip(i - 1, 0, len(on) - 1)]
    return np.minimum(np.abs(a - x), np.abs(b - x))


def zenv(z, name):
    e = z["env_" + name].astype(np.float32)
    return (e - e.mean()) / (e.std() + 1e-9)


def analyse(text, z):
    c = parse(text)
    T = Timing(c, text)
    hop = float(z["hop"]) / float(z["sr"])
    filler = float(z["filler"])
    res, sharp = residual_offset(T, z, filler)
    # The kick fold fails on songs whose kick is not on the beat (seen: -188 ms, -72 ms). Measured residuals
    # cluster at +28..+62 ms, so outside 0..100 ms use the pack-wide median and flag it.
    fallback = not (0 <= res <= 0.1)
    if fallback:
        res = RESIDUAL_MEDIAN
    off = filler + res
    key = lambda n: (n.lane, n.tick)
    flick = {key(a) for a in c.airs if a.type in "134"}
    slides = split_slides(c)
    on_slide = {key(n) for s in slides for n in s}
    singles = [t for t in c.taps if 2 <= t.lane <= 13 and t.type in "1256" and key(t) not in on_slide]
    tapk = {key(t): t.type for t in c.taps}
    heads = [(t.tick, "flick" if key(t) in flick else "crit" if t.type in "26" else "trace" if t.type in "56" else "tap") for t in singles]
    heads += [(s[0].tick, "crit" if tapk.get(key(s[0])) == "2" else "slide") for s in slides]
    ticks = np.array(sorted({h[0] for h in heads}))
    if len(ticks) < 10:
        return None
    ts = np.array([T.sec(int(t)) for t in ticks]) + off
    shift = 60 / T.bpms[0][1] / 8   # control: chart moved by a 32nd note = half a 16th grid step
    out = {"offset_residual_ms": round(res * 1000, 1), "offset_sharpness": round(sharp, 2), "offset_fallback": fallback}
    hit_any = np.zeros(len(ts), bool)
    for b in BANDS:
        on = z["on_" + b]
        d = near(on, ts) <= TOL
        hit_any |= d
        out[f"follow_{b}"] = round(float(d.mean()), 3)
        out[f"baseline_{b}"] = round(float(((near(on, ts + shift) <= TOL).mean() + (near(on, ts - shift) <= TOL).mean()) / 2), 3)
        # coverage of strong onsets inside the charted span
        env = z["env_" + b].astype(np.float32)
        idx = np.clip(np.round(on / hop).astype(int), 0, len(env) - 1)
        strength = env[idx]
        inside = (on >= ts[0] - .1) & (on <= ts[-1] + .1)
        if inside.sum() >= 5:
            thr = np.quantile(strength[inside], .7)
            strong = on[inside & (strength >= thr)]
            out[f"cover_{b}"] = round(float((near(ts, strong) <= TOL).mean()), 3)
    out["follow_none"] = round(float(1 - hit_any.mean()), 3)
    # accents
    za = zenv(z, "all")
    at = lambda secs: za[np.clip(np.round(np.asarray(secs) / hop).astype(int), 0, len(za) - 1)]
    def win_max(secs):
        i = np.clip(np.round(np.asarray(secs) / hop).astype(int), 2, len(za) - 3)
        return np.max(np.stack([za[i + k] for k in range(-2, 3)]), axis=0)
    for kind in ("crit", "flick", "tap", "slide", "trace"):
        s = [T.sec(t) + off for t, k in heads if k == kind]
        out[f"accent_{kind}"] = round(float(win_max(s).mean()), 3) if s else None
    # slides held vs not: overall onset activity
    frames = np.arange(len(za)) * hop
    held = np.zeros(len(za), bool)
    for s in slides:
        a, b = T.sec(s[0].tick) + off, T.sec(s[-1].tick) + off
        held[int(a / hop):int(b / hop)] = True
    span = (frames >= ts[0]) & (frames <= ts[-1])
    if held[span].any() and (~held[span]).any():
        out["slide_perc_ratio"] = round(float(za[span & held].mean() - za[span & ~held].mean()), 3)
    # density vs loudness over 2-measure blocks
    rms = z["rms"].astype(np.float32)
    dens, loud, busy = [], [], []
    on_all = z["on_all"]
    allsec = np.array(sorted(T.sec(t) for t, _ in heads)) + off
    for m0 in range(0, len(T.mstart) - 2, 2):
        a, b = T.sec(T.mstart[m0]) + off, T.sec(T.mstart[m0 + 2]) + off
        if a < ts[0] or b > ts[-1]:
            continue
        if int(b / hop) > len(rms):
            continue
        dens.append(((allsec >= a) & (allsec < b)).sum() / (b - a))
        loud.append(float(rms[int(a / hop):int(b / hop)].mean()))
        busy.append(float(((on_all >= a) & (on_all < b)).sum() / (b - a)))
    r = lambda x: np.argsort(np.argsort(x))
    if len(dens) >= 6:
        # Masters are loudness-compressed (verse and chorus RMS within ~10 %), so loudness is a weak section signal;
        # "busyness" (overall onsets per second) tracks the arrangement instead. Both are reported.
        out["density_loudness_r"] = round(float(np.corrcoef(r(dens), r(loud))[0, 1]), 3)
        out["density_busy_r"] = round(float(np.corrcoef(r(dens), r(busy))[0, 1]), 3)
        out["loudness_spread"] = round(float(np.std(loud) / (np.mean(loud) + 1e-9)), 3)
    # Fever: is it on a repeated section (chorus-like)? chroma similarity of the fever span to the best-matching
    # other span of the same length, compared with the median similarity over all spans.
    fever = sorted(t.tick for t in c.taps if t.lane == 15 and t.type in "12")
    if len(fever) >= 2:
        fa, fb = T.measure(fever[0]), T.measure(fever[-1])
        out["fever_measures"] = [fa, fb]
        out["fever_pos"] = round((T.sec(fever[0]) + off - ts[0]) / max(ts[-1] - ts[0], 1e-9), 3)
        ch = z["chroma"].astype(np.float32)
        ch = ch / (np.linalg.norm(ch, axis=0, keepdims=True) + 1e-9)
        chop = hop * 8
        i0, i1 = int((T.sec(fever[0]) + off) / chop), int((T.sec(fever[-1]) + off) / chop)
        n = i1 - i0
        lo, hi = int(ts[0] / chop), min(int(ts[-1] / chop), ch.shape[1]) - n
        if n > 8 and hi > lo:
            F = ch[:, i0:i1]
            sims = np.array([float((F * ch[:, j:j + n]).sum(0).mean()) for j in range(lo, hi)])
            js = np.arange(lo, hi)
            other = sims[np.abs(js - i0) >= n]
            if len(other):
                out["fever_repeat"] = round(float(other.max()), 3)
                out["fever_repeat_vs_median"] = round(float(other.max() - np.median(sims)), 3)
                best = js[np.abs(js - i0) >= n][int(np.argmax(other))]
                out["fever_repeat_at_measure"] = T.measure(int(beat_of_sec(T, best * chop - off) * T.tpb))
                # control: the same statistic for 12 evenly spaced spans of the same length (pop songs repeat a lot,
                # so "fever repeats somewhere" only means something if it repeats more than an arbitrary span does)
                ctrl = []
                for k0 in np.linspace(lo, hi - 1, 12).astype(int):
                    G = ch[:, k0:k0 + n]
                    sg = np.array([float((G * ch[:, j:j + n]).sum(0).mean()) for j in range(lo, hi)])
                    o2 = sg[np.abs(js - k0) >= n]
                    if len(o2):
                        ctrl.append(float(o2.max() - np.median(sg)))
                if ctrl:
                    out["fever_repeat_control"] = round(float(np.median(ctrl)), 3)
    return out


def main(charts_dir, master_dir, feat_dir, out, diffs="master,append"):
    master = Path(master_dir)
    want = set(diffs.split(","))
    n = miss = 0
    with open(out, "w", encoding="utf-8") as fo:
        for d in json.loads((master / "musicDifficulties.json").read_text()):
            if d["musicDifficulty"] not in want:
                continue
            f = Path(charts_dir) / f"{d['musicId']:04d}_01" / f"{d['musicDifficulty']}.sus"
            fz = Path(feat_dir) / f"{d['musicId']:04d}.npz"
            if not (f.is_file() and fz.is_file()):
                miss += 1; continue
            try:
                a = analyse(f.read_text(encoding="utf-8"), np.load(fz))
            except Exception as e:
                print("ERR", d["musicId"], d["musicDifficulty"], repr(e)); continue
            if a:
                a.update({"music_id": d["musicId"], "difficulty": d["musicDifficulty"], "level": d["playLevel"]})
                fo.write(json.dumps(a, ensure_ascii=False) + "\n"); n += 1
    print("charts", n, "without features", miss)


if __name__ == "__main__":
    main(*sys.argv[1:6])
