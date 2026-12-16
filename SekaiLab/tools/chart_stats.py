"""Measure official chart design statistics per difficulty and play level.

usage: chart_stats.py <charts_dir> <master_dir> <out.json>

Note semantics follow the official SUS conventions (same as the site's js/sus.js buildChart):
  taps (#mmm1x) type 1 normal, 2 critical, 3 hides a slide step, 4 skill marker (lane 0),
           5 trace, 6 critical trace, 7/8 hide a slide end (8 = critical); lane 15 type 1/2 = fever start/end
  airs (#mmm5x) type 1 up flick, 3 left flick, 4 right flick, 2 ease-in, 5/6 ease-out
  slides (#mmm3xy) type 1 start, 2 end, 3 visible step, 5 invisible step
The statistics are the reference the chart generator (tools/chartgen) is tuned against.
"""
import json
import statistics as stx
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sus import parse  # noqa: E402

GRIDS = (1, 2, 3, 4, 6, 8, 12, 16, 24, 32)


def seconds(bpms, tpb, tick):
    t, pt, pb = 0.0, 0, bpms[0][1] if bpms else 120.0
    for bt, b in sorted(bpms):
        if bt >= tick:
            break
        t += (bt - pt) / tpb * 60 / pb
        pt, pb = bt, b
    return t + (tick - pt) / tpb * 60 / pb


def grid_of(tick, tpb):
    for d in GRIDS:
        if (tick * d) % tpb == 0:
            return d
    return 0


def split_slides(c):
    """Channel letters are reused: cut each channel's note list into slides at start/end markers."""
    out = []
    for notes in c.slides:
        cur = []
        # at equal ticks an end ("2") must close the previous slide before a start ("1") opens the next
        for n in sorted(notes, key=lambda n: (n.tick, 0 if n.type == "2" else 2 if n.type == "1" else 1)):
            if n.type == "1":
                cur = [n]
            elif cur:
                cur.append(n)
                if n.type == "2":
                    out.append(cur); cur = []
    return out


def chart_features(c):
    tpb = c.tpb
    key = lambda n: (n.lane, n.tick)
    flick = {key(a): a.type for a in c.airs if a.type in "134"}
    ease = {key(a) for a in c.airs if a.type in "256"}
    slides = split_slides(c)
    on_slide = {key(n) for s in slides for n in s}
    tapk = {key(t): t.type for t in c.taps}
    singles = [t for t in c.taps if 2 <= t.lane <= 13 and t.type in "1256" and key(t) not in on_slide]
    skills = sorted(t.tick for t in c.taps if t.lane == 0 and t.type == "4")
    fever = [t for t in c.taps if t.lane == 15 and t.type in "12"]
    heads = [(t.tick, t.lane, t.width) for t in singles] + [(s[0].tick, s[0].lane, s[0].width) for s in slides]
    if not heads:
        return None
    last = max([h[0] for h in heads] + [s[-1].tick for s in slides])
    first = min(h[0] for h in heads)
    by_tick = Counter(h[0] for h in heads)
    iois = sorted(b - a for a, b in zip(sorted(by_tick), sorted(by_tick)[1:]))
    sl_len = [(s[-1].tick - s[0].tick) / tpb for s in slides]
    return {
        "dur": seconds(c.bpms, tpb, last) - seconds(c.bpms, tpb, first),
        "bpm": c.bpms[0][1] if c.bpms else None,
        "bpm_changes": len({b for _, b in c.bpms}) - 1,
        "singles": len(singles),
        "crit": sum(t.type in "26" for t in singles),
        "flick": sum(key(t) in flick for t in singles),
        "flick_dir": Counter(flick[key(t)] for t in singles if key(t) in flick),
        "trace": sum(t.type in "56" for t in singles),
        "slides": len(slides),
        "slide_len_beats": sl_len,
        "slide_visible_steps": sum(sum(n.type == "3" and tapk.get(key(n)) != "3" for n in s) for s in slides),
        "slide_crit": sum(tapk.get(key(s[0])) == "2" for s in slides),
        "slide_end_flick": sum(key(s[-1]) in flick for s in slides),
        "slide_eased": sum(any(key(n) in ease for n in s) for s in slides),
        "chord_ticks": sum(v >= 2 for v in by_tick.values()), "head_ticks": len(by_tick),
        "widths": Counter(h[2] for h in heads),
        "centers": Counter(round(h[1] + h[2] / 2 - 2, 1) for h in heads),
        "grid": Counter(grid_of(h[0], tpb) for h in heads),
        "ioi_p10_beats": iois[len(iois) // 10] / tpb if iois else None,
        "skills": [(s - first) / max(last - first, 1) for s in skills],
        "fever": sorted((t.type, (t.tick - first) / max(last - first, 1)) for t in fever),
    }


def main(charts_dir, master_dir, out):
    master = Path(master_dir)
    diffs = json.loads((master / "musicDifficulties.json").read_text())
    groups = defaultdict(list)
    for d in diffs:
        f = Path(charts_dir) / f"{d['musicId']:04d}_01" / f"{d['musicDifficulty']}.sus"
        if not f.is_file():
            continue
        x = chart_features(parse(f.read_text(encoding="utf-8")))
        if not x or x["dur"] <= 0:
            continue
        x["total"] = d["totalNoteCount"]
        groups[(d["musicDifficulty"], d["playLevel"])].append(x)

    def agg(xs):
        S = lambda k: sum(x[k] for x in xs)
        heads = S("singles") + S("slides")
        sl = [v for x in xs for v in x["slide_len_beats"]]
        cnt = lambda k: sum((x[k] for x in xs), Counter())
        g, w = cnt("grid"), cnt("widths")
        return {
            "charts": len(xs),
            "nps_median": round(stx.median(x["total"] / x["dur"] for x in xs), 3),
            "heads_per_sec_median": round(stx.median((x["singles"] + x["slides"]) / x["dur"] for x in xs), 3),
            "single_share": round(S("singles") / heads, 4),
            "crit_of_singles": round(S("crit") / max(S("singles"), 1), 4),
            "flick_of_singles": round(S("flick") / max(S("singles"), 1), 4),
            "trace_of_singles": round(S("trace") / max(S("singles"), 1), 4),
            "flick_dir": dict(cnt("flick_dir")),
            "slide_len_beats_median": round(stx.median(sl), 3) if sl else None,
            "slide_visible_steps_per_slide": round(S("slide_visible_steps") / max(S("slides"), 1), 3),
            "slide_crit": round(S("slide_crit") / max(S("slides"), 1), 4),
            "slide_end_flick": round(S("slide_end_flick") / max(S("slides"), 1), 4),
            "slide_eased": round(S("slide_eased") / max(S("slides"), 1), 4),
            "chord_rate": round(S("chord_ticks") / max(S("head_ticks"), 1), 4),
            "width_dist": {k: round(v / sum(w.values()), 4) for k, v in sorted(w.items())},
            "grid_dist": {k: round(v / sum(g.values()), 4) for k, v in sorted(g.items())},
            "ioi_p10_beats_median": stx.median(x["ioi_p10_beats"] for x in xs if x["ioi_p10_beats"]),
            "skill_count": Counter(len(x["skills"]) for x in xs).most_common(1)[0][0],
            "skill_pos_median": [round(stx.median(x["skills"][i] for x in xs if len(x["skills"]) > i), 3)
                                 for i in range(max(len(x["skills"]) for x in xs))],
            "fever_median": [round(stx.median(f[1] for x in xs for f in x["fever"] if f[0] == t), 3)
                             if any(f[0] == t for x in xs for f in x["fever"]) else None for t in "12"],
        }

    res = {}
    for (diff, lv), xs in sorted(groups.items()):
        res.setdefault(diff, {})[str(lv)] = agg(xs)
    Path(out).write_text(json.dumps(res, ensure_ascii=False, indent=1))
    for diff in res:
        for lv, a in res[diff].items():
            print(f"{diff:7} Lv{lv:>2} n={a['charts']:3} nps={a['nps_median']:5} heads/s={a['heads_per_sec_median']:5} "
                  f"single={a['single_share']:.2f} crit={a['crit_of_singles']:.2f} flick={a['flick_of_singles']:.2f} "
                  f"trace={a['trace_of_singles']:.2f} chord={a['chord_rate']:.2f} slideLen={a['slide_len_beats_median']} "
                  f"grid8+={sum(v for k, v in a['grid_dist'].items() if int(k) >= 8 or int(k) in (3, 6, 12, 24)):.2f} "
                  f"skills={a['skill_count']}")


if __name__ == "__main__":
    main(*sys.argv[1:4])
