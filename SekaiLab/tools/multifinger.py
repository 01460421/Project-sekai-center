"""Multi-finger load per chart: how many fingers must be on the screen at each judged head.
fingers(t) = heads starting at tick t + slides already being held across t (start < t <= end).
usage: multifinger.py <charts_dir> <features.jsonl> <out.jsonl>"""
import json, sys, bisect
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from sus import parse
from chart_stats import split_slides, seconds


def load(text):
    c = parse(text)
    key = lambda n: (n.lane, n.tick)
    slides = split_slides(c)
    on_slide = {key(n) for s in slides for n in s}
    heads = [t.tick for t in c.taps if 2 <= t.lane <= 13 and t.type in "1256" and key(t) not in on_slide]
    heads += [s[0].tick for s in slides]
    spans = [(s[0].tick, s[-1].tick) for s in slides]
    bp = c.bpms or [(0, 120.0)]
    sec = lambda t: seconds(bp, c.tpb, t)
    by = {}
    for t in heads:
        by[t] = by.get(t, 0) + 1
    ticks = sorted(by)
    fingers = []
    for t in ticks:
        held = sum(1 for a, b in spans if a < t <= b)
        fingers.append((t, by[t], held, by[t] + held))
    dur = sec(max(b for _, b in spans) if spans else ticks[-1]) - sec(ticks[0]) if ticks else 0
    dur = max(dur, sec(ticks[-1]) - sec(ticks[0]), 1e-6)
    n = len(fingers)
    f = [x[3] for x in fingers]
    # 2-second window peak of finger-weighted load
    times = [sec(x[0]) for x in fingers]
    peak = 0
    for i in range(n):
        j = bisect.bisect_right(times, times[i] + 2.0)
        peak = max(peak, sum(f[i:j]) / 2.0)
    held_tap = [x for x in fingers if x[2] >= 1]
    return {
        "mf_ticks": n,
        "mf_mean": sum(f) / n,
        "mf_max": max(f),
        "mf_ge3": sum(1 for v in f if v >= 3) / n,
        "mf_ge4": sum(1 for v in f if v >= 4) / n,
        "mf_load_nps": sum(f) / dur,               # finger-weighted density
        "mf_load_peak2": peak,
        "mf_held_heads_nps": sum(x[1] for x in held_tap) / dur,  # heads hit while holding something
        "mf_held2_share": sum(1 for x in fingers if x[2] >= 2) / n,
    }


def main(charts_dir, feats, out):
    F = [json.loads(l) for l in open(feats)]
    with open(out, "w") as o:
        for r in F:
            p = Path(charts_dir) / f"{r['music_id']:04d}_01" / f"{r['difficulty']}.sus"
            if not p.exists():
                continue
            m = load(p.read_text())
            m.update(music_id=r["music_id"], difficulty=r["difficulty"], level=r["level"])
            o.write(json.dumps(m) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:4])
