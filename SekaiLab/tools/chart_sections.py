"""Phrase-by-phrase breakdown of a chart (every 4 measures), optionally aligned with its music features.

usage: chart_sections.py <top50.json> <charts_dir> <features_dir> <out.json>

Each phrase gets: time span, action density (notes you hit per second), heads / chords / max chord,
note-type counts (tap, critical, flick by direction, trace, slide starts), taps while a slide is held,
simultaneous slides, the fastest gap (as a note value at the chart's BPM), pattern events found in it
(16th streams, trills, stairs, jacks, wide jumps, zig-zag slides, decorative wave slides, flick chains),
BPM / hi-speed changes, and, when music features exist, which band the phrase's notes follow.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from sus import parse  # noqa: E402
from chart_stats import split_slides  # noqa: E402
from chart_study import Timing, CENTER  # noqa: E402
import chart_music as cm  # noqa: E402

PHRASE = 4


def note_value(gap_ticks, tpb):
    if gap_ticks <= 0:
        return "同時"
    q = 4 * tpb / gap_ticks           # 1/q note
    for v in (4, 6, 8, 12, 16, 24, 32, 48, 64):
        if abs(q - v) < .25 * v / 8 + .01:
            return f"{v}分"
    if q > 64:
        return f"相隔 {gap_ticks} tick（視覺上幾乎同時）"
    return f"約{q:.1f}分"


def til_events(text, T):
    out = []
    for m in re.finditer(r'^#TIL\w\w:\s*"([^"]*)"', text, re.M):
        for part in m.group(1).split(","):
            p = part.strip()
            mm = re.match(r"(\d+)'(\d+):([\d.]+)", p)
            if mm:
                meas, tick, sp = int(mm.group(1)), int(mm.group(2)), float(mm.group(3))
                out.append((T.mstart[meas] + tick, sp))
    return sorted(out)


def breakdown(text, z=None, phrase=PHRASE, transcribe_top=6):
    c = parse(text)
    T = Timing(c, text)
    tpb = c.tpb
    key = lambda n: (n.lane, n.tick)
    flick = {key(a): {"1": "上", "3": "左", "4": "右"}[a.type] for a in c.airs if a.type in "134"}
    ease = {key(a) for a in c.airs if a.type in "256"}
    tapk = {key(t): t.type for t in c.taps}
    slides = split_slides(c)
    on_slide = {key(n) for s in slides for n in s}
    ev = []   # (tick, centre, width, kind, crit, flickdir)
    for t in c.taps:
        if 2 <= t.lane <= 13 and t.type in "1256" and key(t) not in on_slide:
            k = "flick" if key(t) in flick else "trace" if t.type in "56" else "tap"
            ev.append((t.tick, t.lane + t.width / 2, t.width, k, t.type in "26", flick.get(key(t))))
    for s in slides:
        ev.append((s[0].tick, s[0].lane + s[0].width / 2, s[0].width, "slide", tapk.get(key(s[0])) == "2", None))
    ev.sort()
    action = sorted([e[0] for e in ev] + [n.tick for s in slides for n in s[1:]
                     if (n.type == "2" and tapk.get(key(n)) not in ("7", "8")) or (n.type == "3" and tapk.get(key(n)) != "3")])
    spans = [(s[0].tick, s[-1].tick) for s in slides]
    inst = {}
    for e in ev:
        inst.setdefault(e[0], []).append(e)
    I = sorted(inst.items())
    ticks = [t for t, _ in I]
    cen = [sum(e[1] for e in es) / len(es) for _, es in I]
    til = til_events(text, T)
    bpm_ev = sorted(c.bpms)
    # music alignment
    off = None
    if z is not None:
        res, _ = cm.residual_offset(T, z, float(z["filler"]))
        if not (0 <= res <= .1):
            res = cm.RESIDUAL_MEDIAN
        off = float(z["filler"]) + res
    # per-instant pattern flags
    fast = lambda i: i > 0 and ticks[i] - ticks[i - 1] <= tpb / 2 + 1
    flags = [set() for _ in I]
    def mark_runs(ok, label, minlen):
        i = 1
        while i < len(I):
            if ok(i):
                j = i
                while j + 1 < len(I) and ok(j + 1):
                    j += 1
                if j - i + 2 >= minlen:
                    for k in range(i - 1, j + 1):
                        flags[k].add(label)
                i = j + 1
            else:
                i += 1
    side = [1 if x > CENTER + 1 else -1 if x < CENTER - 1 else 0 for x in cen]
    mark_runs(lambda i: ticks[i] - ticks[i - 1] <= tpb / 4 + 1 and T.sec(ticks[i]) - T.sec(ticks[i - 1]) <= .13, "高速長串", 8)
    mark_runs(lambda i: fast(i) and side[i] and side[i] == -side[i - 1] and len(I[i][1]) == 1, "左右交互", 6)
    # pairs alternating (RR LL RR LL): sign pattern with period 4 -> side[i] == -side[i-2]
    mark_runs(lambda i: i >= 2 and fast(i) and side[i] and side[i] == -side[i - 2] and len(I[i][1]) == 1, "兩兩交互", 8)
    mark_runs(lambda i: fast(i) and abs(cen[i] - cen[i - 1]) < .5 and len(I[i][1]) == 1, "同位連打", 3)
    mark_runs(lambda i: i >= 2 and fast(i) and abs(cen[i] - cen[i - 1]) >= 1 and (cen[i] - cen[i - 1]) * (cen[i - 1] - cen[i - 2]) > 0, "階梯", 4)
    mark_runs(lambda i: all(e[3] == "flick" for e in I[i][1]) and all(e[3] == "flick" for e in I[i - 1][1]), "連續Flick", 3)
    mark_runs(lambda i: all(e[3] == "trace" for e in I[i][1]) and all(e[3] == "trace" for e in I[i - 1][1]), "Trace串", 4)
    mark_runs(lambda i: fast(i) and side[i] and side[i] == side[i - 1] and abs(cen[i] - cen[i - 1]) >= .5 and len(I[i][1]) == 1, "單手連打", 4)
    mark_runs(lambda i: fast(i) and len(I[i][1]) >= 2 and len(I[i - 1][1]) >= 2, "和弦連打", 3)
    for i in range(1, len(I)):
        if fast(i) and abs(cen[i] - cen[i - 1]) >= 6:
            flags[i].add("大跳")
    # slides: shapes
    def swings(s):
        E, d0 = [(s[0].lane + s[0].width / 2, s[0].tick)], 0
        for n in s[1:]:
            x = n.lane + n.width / 2
            d = (x > E[-1][0]) - (x < E[-1][0])
            if d == 0:
                continue
            if d == d0:
                E[-1] = (x, n.tick)
            else:
                E.append((x, n.tick)); d0 = d
        big = small = 0
        for i in range(1, len(E) - 1):
            amp = max(abs(E[i][0] - E[i - 1][0]), abs(E[i + 1][0] - E[i][0]))
            if amp <= 2 and min(E[i][1] - E[i - 1][1], E[i + 1][1] - E[i][1]) <= tpb / 4:
                small += 1
            else:
                big += 1
        return big, small
    sl_info = [(s[0].tick, s[-1].tick, *swings(s), any(key(n) in ease for n in s)) for s in slides]
    nmeas = T.measure(max(action)) + 1
    phrases = []
    for m0 in range(0, nmeas, phrase):
        a, b = T.mstart[m0], T.mstart[min(m0 + phrase, len(T.mstart) - 1)]
        sa, sb = T.sec(a), T.sec(b)
        idx = [i for i, t in enumerate(ticks) if a <= t < b]
        es = [e for i in idx for e in I[i][1]]
        nact = sum(a <= t < b for t in action)
        if not es and not nact:
            continue
        pat = {}
        for i in idx:
            for f in flags[i]:
                pat[f] = pat.get(f, 0) + 1
        gaps = [ticks[i] - ticks[i - 1] for i in idx if i > 0 and ticks[i - 1] >= a]
        held = sum(1 for e in es if e[3] != "slide" and any(x < e[0] < y for x, y in spans))
        conc = 0
        for t in range(a, b, tpb // 4):
            conc = max(conc, sum(x <= t < y for x, y in spans))
        zig = sum(bg for st, en, bg, sm, _ in sl_info if a <= st < b)
        wave = sum(1 for st, en, bg, sm, _ in sl_info if a <= st < b and sm >= 8)
        p = {
            "measures": [m0, min(m0 + phrase, nmeas) - 1], "sec": [round(sa, 1), round(sb, 1)],
            "action_nps": round(nact / max(sb - sa, 1e-6), 2),
            "tap_nps": round(sum(e[3] in ("tap", "flick", "slide") for e in es) / max(sb - sa, 1e-6), 2),
            "heads": len(es),
            "chords": sum(1 for i in idx if len(I[i][1]) >= 2), "max_chord": max((len(I[i][1]) for i in idx), default=0),
            "tap": sum(e[3] == "tap" for e in es), "crit": sum(e[4] for e in es),
            "flick": dict(sorted({d: sum(1 for e in es if e[5] == d) for d in ("上", "左", "右") if any(e[5] == d for e in es)}.items())),
            "trace": sum(e[3] == "trace" for e in es), "slide_starts": sum(e[3] == "slide" for e in es),
            "held_taps": held, "max_slides_at_once": conc, "zigzag_turns": zig, "wave_slides": wave,
            "fastest": note_value(min(gaps), tpb) if gaps else None,
            "patterns": pat,
            "bpm_changes": [round(bb, 2) for tt, bb in bpm_ev if a <= tt < b and tt > 0],
            "speed_changes": [sp for tt, sp in til if a <= tt < b],
        }
        if z is not None and es:
            secs = np.array(sorted({T.sec(e[0]) for e in es})) + off
            fol = {bd: round(float((cm.near(z["on_" + bd], secs) <= cm.TOL).mean()), 2) for bd in cm.BANDS}
            p["follow"] = fol
        phrases.append(p)
    def lanes(e):
        lo = e[1] - e[2] / 2 - 1          # display lanes 1..12 (SUS lane 2 = display 1)
        a_, b_ = int(round(lo)), int(round(lo + e[2] - 1))
        return f"{a_}" if a_ == b_ else f"{a_}-{b_}"
    KIND = {"tap": "單點", "flick": "Flick", "trace": "Trace", "slide": "長條起點"}
    def transcribe(m0):
        a, b = T.mstart[m0], T.mstart[m0 + 1]
        lines = []
        for t, es in I:
            if not a <= t < b:
                continue
            beat = (t - a) / tpb
            held_now = sum(x < t < y for x, y in spans)
            items = []
            for e in sorted(es, key=lambda e: e[1]):
                k = KIND[e[3]] + (e[5] or "") if e[3] == "flick" else KIND[e[3]]
                items.append(("關鍵" if e[4] else "") + k + "@" + lanes(e))
            lines.append(f"第{beat + 1:.3f}拍 " + "、".join(items) + (f"（同時押著 {held_now} 條長條）" if held_now else ""))
        return lines
    hardest = sorted((p for p in phrases if p["measures"][0] == p["measures"][1]), key=lambda p: -p["tap_nps"])[:transcribe_top]
    transcripts = {str(p["measures"][0]): transcribe(p["measures"][0]) for p in hardest}
    return {"tpb": tpb, "bpm": sorted({round(b, 2) for _, b in c.bpms}), "phrases": phrases, "measures": nmeas,
            "transcripts": transcripts,
            "music_offset": round(off, 3) if off is not None else None}


def main(sel, charts_dir, feat_dir, out):
    res = []
    for x in json.load(open(sel)):
        f = Path(charts_dir) / f"{x['music_id']:04d}_01" / f"{x['difficulty']}.sus"
        fz = Path(feat_dir) / f"{x['music_id']:04d}.npz"
        z = np.load(fz) if fz.is_file() else None
        b = breakdown(f.read_text(encoding="utf-8"), z, phrase=1)
        b.update(x); res.append(b)
        print(x["difficulty"], x["level"], x["title"], "phrases", len(b["phrases"]), "music" if z is not None else "no-music")
    Path(out).write_text(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:5])
