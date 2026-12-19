"""Per-chart pattern analysis of official Master / Append charts.

usage: chart_study.py <charts_dir> <master_dir> <out.jsonl> [difficulties=master,append]

For every chart it measures, from the SUS itself (official note semantics, see chart_stats.py):
  density curve and peak windows, note-type mix, chords, streams (fast runs), trills (left/right alternation),
  stairs, jacks, wide jumps, hold-and-tap (taps while a slide is held), simultaneous slides, slide shapes,
  flick chains, trace usage, BPM changes and hi-speed (TIL) gimmicks, guide lines, skill / fever placement.
Positions are reported as measure numbers (#mmm in the SUS) so every claim can be checked in the chart.
"""
import json
import re
import sys
from bisect import bisect_right
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sus import parse  # noqa: E402
from chart_stats import split_slides  # noqa: E402

CENTER = 7.0  # lanes 2..13 → screen centre between lanes 7 and 8 (lane index + width/2)


class Timing:
    def __init__(self, c, text):
        self.tpb = c.tpb
        self.bpms = sorted(c.bpms) or [(0, 120.0)]
        acc, self.cum = 0.0, []
        for i, (t, b) in enumerate(self.bpms):
            if i:
                pt, pb = self.bpms[i - 1]
                acc += (t - pt) / self.tpb * 60 / pb
            self.cum.append(acc)
        self.ticks = [t for t, _ in self.bpms]
        # measure starts (for reporting positions); measure lengths from #mmm02
        beats = {int(m): float(v) for m, v in re.findall(r"^#(\d{3})02:\s*([\d.]+)", text, re.M)}
        self.mstart, cur, b = [], 0, 4.0
        for m in range(1000):
            b = beats.get(m, b); self.mstart.append(cur); cur += int(round(b * self.tpb))

    def sec(self, tick):
        i = max(bisect_right(self.ticks, tick) - 1, 0)
        t, b = self.bpms[i]
        return self.cum[i] + (tick - t) / self.tpb * 60 / b

    def measure(self, tick):
        return bisect_right(self.mstart, tick) - 1


def til_changes(text):
    out = []
    for m in re.finditer(r'^#TIL\w\w:\s*"([^"]*)"', text, re.M):
        for part in m.group(1).split(","):
            p = part.strip()
            if p:
                try:
                    out.append(float(p.rsplit(":", 1)[1]))
                except (IndexError, ValueError):
                    pass
    return out


def runs(seq, ok):
    """Lengths and start indices of maximal runs where ok(i) holds for consecutive pairs (i-1, i)."""
    best, start, res = 1, 0, []
    for i in range(1, len(seq) + 1):
        if i < len(seq) and ok(i):
            continue
        res.append((i - start, start)); start = i
    return res


def analyse(text):
    c = parse(text)
    T = Timing(c, text)
    tpb = c.tpb
    key = lambda n: (n.lane, n.tick)
    flick = {key(a): a.type for a in c.airs if a.type in "134"}
    ease = {key(a) for a in c.airs if a.type in "256"}
    tapk = {key(t): t.type for t in c.taps}
    slides = split_slides(c)
    on_slide = {key(n) for s in slides for n in s}
    singles = [t for t in c.taps if 2 <= t.lane <= 13 and t.type in "1256" and key(t) not in on_slide]
    # head events: (tick, centre, width, kind)
    ev = []
    for t in singles:
        k = "flick" if key(t) in flick else "trace" if t.type in "56" else "tap"
        ev.append((t.tick, t.lane + t.width / 2, t.width, k, t.type in "26"))
    for s in slides:
        ev.append((s[0].tick, s[0].lane + s[0].width / 2, s[0].width, "slide", tapk.get(key(s[0])) in ("2",)))
    if not ev:
        return None
    ev.sort()
    # combo-ish judged points for density: heads + visible slide ends/steps
    judged = [e[0] for e in ev]
    for s in slides:
        for n in s[1:]:
            if n.type == "2" and tapk.get(key(n)) not in ("7", "8"):
                judged.append(n.tick)
            elif n.type == "3" and tapk.get(key(n)) != "3":
                judged.append(n.tick)
    judged.sort()
    secs = [T.sec(t) for t in judged]
    first, last = secs[0], secs[-1]
    dur = max(last - first, 1e-6)
    # peak density over sliding windows
    def peak(win):
        j, best, at = 0, 0, 0
        for i in range(len(secs)):
            while secs[i] - secs[j] > win:
                j += 1
            if i - j + 1 > best:
                best, at = i - j + 1, judged[j]
        return best / win, T.measure(at)
    p2, p2m = peak(2.0)
    p5, p5m = peak(5.0)
    # density by 8-measure block (notes/sec)
    nmeas = T.measure(judged[-1]) + 1
    blocks = []
    for b0 in range(0, nmeas, 8):
        t0, t1 = T.mstart[b0], T.mstart[min(b0 + 8, len(T.mstart) - 1)]
        n = sum(t0 <= t < t1 for t in judged)
        blocks.append(round(n / max(T.sec(t1) - T.sec(t0), 1e-6), 2))
    # instants (chords grouped)
    inst = {}
    for e in ev:
        inst.setdefault(e[0], []).append(e)
    I = sorted(inst.items())
    ticks = [t for t, _ in I]
    cen = [sum(e[1] for e in es) / len(es) for _, es in I]
    gap = lambda i: ticks[i] - ticks[i - 1]
    gsec = lambda i: T.sec(ticks[i]) - T.sec(ticks[i - 1])
    # streams: consecutive instants with gap <= 1/16 note (tpb/4) and <= 0.13 s
    st = runs(I, lambda i: gap(i) <= tpb / 4 + 1 and gsec(i) <= 0.13)
    st_long = max(st)
    streams16 = [r for r in st if r[0] >= 8]
    # 8th-note-or-faster runs
    st8 = runs(I, lambda i: gap(i) <= tpb / 2 + 1)
    # trills: fast and alternating sides with movement
    side = [1 if x > CENTER + 1 else -1 if x < CENTER - 1 else 0 for x in cen]
    tr = runs(I, lambda i: gap(i) <= tpb / 2 + 1 and side[i] != 0 and side[i] == -side[i - 1] and len(I[i][1]) == 1)
    tr_long = max(tr)
    # stairs: monotone moves of >=1 lane, same direction, fast
    def stair_ok(i):
        if i < 2 or gap(i) > tpb / 2 + 1:
            return gap(i) <= tpb / 2 + 1 and abs(cen[i] - cen[i - 1]) >= 1
        d0, d1 = cen[i - 1] - cen[i - 2], cen[i] - cen[i - 1]
        return abs(d1) >= 1 and d0 * d1 > 0
    sa = [r for r in runs(I, stair_ok) if r[0] >= 4]
    # jacks: same position repeated fast
    jk = runs(I, lambda i: gap(i) <= tpb / 2 + 1 and abs(cen[i] - cen[i - 1]) < .5 and len(I[i][1]) == 1)
    jk_long = max(jk)
    # wide jumps: centre moves >= 6 lanes within an 8th note
    jumps = [i for i in range(1, len(I)) if gap(i) <= tpb / 2 + 1 and abs(cen[i] - cen[i - 1]) >= 6]
    # chords
    chords = [es for _, es in I if len(es) >= 2]
    spread = [max(e[1] for e in es) - min(e[1] for e in es) for es in chords]
    chord_kinds = Counter("+".join(sorted(e[3] for e in es)) for es in chords)
    # slides: hold-and-tap, concurrency, shapes
    spans = [(s[0].tick, s[-1].tick) for s in slides]
    held_taps = sum(any(a < e[0] < b for a, b in spans) for e in ev if e[3] != "slide")
    conc = Counter()
    pts = sorted([(a, 1) for a, _ in spans] + [(b, -1) for _, b in spans], key=lambda x: (x[0], x[1]))
    cur, mx = 0, 0
    for _, d in pts:
        cur += d; mx = max(mx, cur)
    double_slides = sum(1 for i, (a, b) in enumerate(spans) if any(j != i and a2 < b and a < b2 for j, (a2, b2) in enumerate(spans)))
    def swings(s):
        """Direction reversals of the slide path, split by swing amplitude: >= 2 lanes the hand must follow,
        < 2 lanes is decorative sway (e.g. Tell Your World master m41-48: invisible points every 60 ticks, +-1 lane)."""
        E, d0 = [(s[0].lane + s[0].width / 2, s[0].tick)], 0   # turning points (x, tick) of the path
        for n in s[1:]:
            x = n.lane + n.width / 2
            d = (x > E[-1][0]) - (x < E[-1][0])
            if d == 0:
                continue
            if d == d0:
                E[-1] = (x, n.tick)             # still moving the same way: extend
            else:
                E.append((x, n.tick)); d0 = d
        big = small = 0
        for i in range(1, len(E) - 1):          # interior turning points = reversals
            amp = max(abs(E[i][0] - E[i - 1][0]), abs(E[i + 1][0] - E[i][0]))
            fast = min(E[i][1] - E[i - 1][1], E[i + 1][1] - E[i][1]) <= tpb / 4
            if amp <= 2 and fast:
                small += 1                      # decorative sway, a 16th note or faster
            else:
                big += 1
        return big, small
    sw = [swings(s) for s in slides]
    zz = [b for b, _ in sw]
    wavy = sum(1 for b, sm in sw if sm >= 8)
    span_l = [max(n.lane + n.width / 2 for n in s) - min(n.lane + n.width / 2 for n in s) for s in slides]
    slen = [(s[-1].tick - s[0].tick) / tpb for s in slides]
    # flick chains (consecutive instants all flick)
    fl = runs(I, lambda i: all(e[3] == "flick" for e in I[i][1]) and all(e[3] == "flick" for e in I[i - 1][1]))
    fl_long = max(fl)
    # trace blocks
    tc = runs(I, lambda i: all(e[3] == "trace" for e in I[i][1]) and all(e[3] == "trace" for e in I[i - 1][1]))
    tc_long = max(tc)
    skills = sorted(T.measure(t.tick) for t in c.taps if t.lane == 0 and t.type == "4")
    fever = sorted((t.type, T.measure(t.tick)) for t in c.taps if t.lane == 15 and t.type in "12")
    til = til_changes(text)
    bpmset = sorted({b for _, b in c.bpms})
    grid = Counter()
    for t in ticks:
        for d in (1, 2, 3, 4, 6, 8, 12, 16, 24, 32):
            if (t * d) % tpb == 0:
                grid[d] += 1; break
        else:
            grid[0] += 1
    m = lambda i: T.measure(ticks[i])
    return {
        "dur": round(dur, 2), "bpm": [round(b, 2) for b in bpmset][:12], "bpm_changes": len(c.bpms) - 1,
        "measures": nmeas, "judged": len(judged),
        "peak2": round(p2, 2), "peak2_at": p2m, "peak5": round(p5, 2), "peak5_at": p5m, "blocks": blocks,
        "heads": len(ev), "singles": len(singles), "slides": len(slides),
        "tap": sum(e[3] == "tap" for e in ev), "flick": sum(e[3] == "flick" for e in ev),
        "trace": sum(e[3] == "trace" for e in ev), "crit": sum(e[4] for e in ev),
        "flick_dir": dict(Counter({"1": "up", "3": "left", "4": "right"}[flick[key(t)]] for t in singles if key(t) in flick)),
        "slide_end_flick": sum(key(s[-1]) in flick for s in slides),
        "chords": len(chords), "chord_rate": round(len(chords) / len(I), 3), "max_chord": max((len(es) for es in chords), default=1),
        "chord_spread_med": sorted(spread)[len(spread) // 2] if spread else None,
        "chord_kinds": dict(chord_kinds.most_common(6)),
        "stream_long": st_long[0], "stream_long_at": m(st_long[1]), "streams16": len(streams16),
        "stream16_notes": sum(r[0] for r in streams16), "run8_long": max(st8)[0], "run8_long_at": m(max(st8)[1]),
        "trill_long": tr_long[0], "trill_long_at": m(tr_long[1]),
        "stairs": len(sa), "stair_long": max((r[0] for r in sa), default=0),
        "stair_long_at": m(max(sa)[1]) if sa else None,
        "jack_long": jk_long[0], "jack_long_at": m(jk_long[1]),
        "jumps": len(jumps), "jump_first_at": m(jumps[0]) if jumps else None,
        "held_taps": held_taps, "held_tap_share": round(held_taps / max(len(ev) - len(slides), 1), 3),
        "max_concurrent_slides": mx, "double_slides": double_slides,
        "slide_len_med": sorted(slen)[len(slen) // 2] if slen else None, "slide_len_max": max(slen, default=0),
        "slide_zigzag_max": max(zz, default=0), "slide_zigzag_total": sum(zz), "wavy_slides": wavy,
        "slide_span_max": max(span_l, default=0),
        "slide_eased": sum(any(key(n) in ease for n in s) for s in slides),
        "flick_chain_long": fl_long[0] if any(I[fl_long[1]][1][0][3] == "flick" for _ in [0]) else 0,
        "flick_chain_at": m(fl_long[1]),
        "trace_chain_long": tc_long[0] if I[tc_long[1]][1][0][3] == "trace" else 0, "trace_chain_at": m(tc_long[1]),
        "grid": {str(k): v for k, v in sorted(grid.items())},
        "skills": skills, "fever": fever, "til_changes": len(til),
        "til_extreme": [min(til), max(til)] if til else None,
        "guides": len(c.guides),
    }


def main(charts_dir, master_dir, out, diffs="master,append"):
    master = Path(master_dir)
    musics = {m["id"]: m for m in json.loads((master / "musics.json").read_text())}
    want = set(diffs.split(","))
    n = 0
    with open(out, "w", encoding="utf-8") as fo:
        for d in json.loads((master / "musicDifficulties.json").read_text()):
            if d["musicDifficulty"] not in want:
                continue
            f = Path(charts_dir) / f"{d['musicId']:04d}_01" / f"{d['musicDifficulty']}.sus"
            if not f.is_file():
                continue
            text = f.read_text(encoding="utf-8")
            try:
                a = analyse(text)
            except Exception as e:  # report, keep going
                print("ERR", d["musicId"], d["musicDifficulty"], repr(e)); continue
            if not a:
                continue
            mu = musics.get(d["musicId"], {})
            a.update({"music_id": d["musicId"], "difficulty": d["musicDifficulty"], "level": d["playLevel"],
                      "total": d["totalNoteCount"], "title": mu.get("title"), "composer": mu.get("composer"),
                      "arranger": mu.get("arranger"), "published": mu.get("publishedAt"),
                      "nps": round(d["totalNoteCount"] / a["dur"], 3)})
            fo.write(json.dumps(a, ensure_ascii=False) + "\n"); n += 1
    print("charts", n)


if __name__ == "__main__":
    main(*sys.argv[1:5])
