"""Minimum fingers needed to clear a chart (interval-graph colouring).
Every touch occupies one finger from its start until its release plus a recovery time r:
  tap / trace / flick  : [t, t + r)
  slide (incl. its start): [start, end + r)
The chart needs k fingers at moment x if k intervals overlap x; the minimum fingers for the
whole chart is the maximum overlap (interval graphs are perfect, so this is exact).
Chords are separate touches. Hand-position limits are NOT modelled (only finger count).
usage: min_fingers.py <charts_dir> <features.jsonl> <out.jsonl>"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from sus import parse
from chart_stats import split_slides, seconds

RECOVERY = (0.080, 0.100, 0.125)


def intervals(text):
    c = parse(text)
    key = lambda n: (n.lane, n.tick)
    slides = split_slides(c)
    on_slide = {key(n) for s in slides for n in s}
    bp = c.bpms or [(0, 120.0)]
    sec = lambda t: seconds(bp, c.tpb, t)
    taps = [sec(t.tick) for t in c.taps if 2 <= t.lane <= 13 and t.type in "1256" and key(t) not in on_slide]
    sl = [(sec(s[0].tick), sec(s[-1].tick)) for s in slides]
    return taps, sl


def need(taps, sl, r):
    ev = []
    for t in taps:
        ev += [(t, 1), (t + r, -1)]
    for a, b in sl:
        ev += [(a, 1), (b + r, -1)]
    ev.sort(key=lambda e: (e[0], e[1]))  # release before press at equal time
    cur = best = 0; time_ge = {3: 0.0, 4: 0.0}; prev = None; first3 = None
    for t, d in ev:
        if prev is not None:
            for k in time_ge:
                if cur >= k:
                    time_ge[k] += t - prev
        cur += d; prev = t
        if cur >= 3 and first3 is None:
            first3 = t
        best = max(best, cur)
    return best, time_ge, first3


def main(charts_dir, feats, out):
    F = [json.loads(l) for l in open(feats)]
    with open(out, "w") as o:
        for r in F:
            p = Path(charts_dir) / f"{r['music_id']:04d}_01" / f"{r['difficulty']}.sus"
            if not p.exists():
                continue
            taps, sl = intervals(p.read_text())
            rec = {"music_id": r["music_id"], "difficulty": r["difficulty"], "level": r["level"], "dur": r["dur"]}
            for rc in RECOVERY:
                b, tg, f3 = need(taps, sl, rc)
                ms = int(rc * 1000)
                rec[f"fingers_{ms}"] = b
                rec[f"sec_ge3_{ms}"] = round(tg[3], 3)
                rec[f"sec_ge4_{ms}"] = round(tg[4], 3)
                rec[f"first3_{ms}"] = None if f3 is None else round(f3, 2)
            o.write(json.dumps(rec) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:4])
