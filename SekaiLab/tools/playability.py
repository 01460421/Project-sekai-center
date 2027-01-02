"""Playability checks for a SUS chart. usage: playability.py <sus>"""
import sys
from pathlib import Path
from collections import Counter
sys.path.insert(0, str(Path(__file__).parent))
from sus import parse
from chart_stats import split_slides

c = parse(Path(sys.argv[1]).read_text())
key = lambda n: (n.lane, n.tick)
slides = split_slides(c)
on_slide = {key(n) for s in slides for n in s}
taps = [t for t in c.taps if 2 <= t.lane <= 13 and t.type in "1256" and key(t) not in on_slide]
problems = Counter(); examples = {}
def bad(kind, x):
    problems[kind] += 1; examples.setdefault(kind, x)
for t in c.taps:
    if 2 <= t.lane <= 13 and t.lane + t.width - 1 > 13:
        bad("lane out of range", (t.tick, t.lane, t.width))
for s in slides:
    for n in s:
        if n.lane < 2 or n.lane + n.width - 1 > 13:
            bad("slide out of range", (n.tick, n.lane, n.width))
    if s[-1].tick <= s[0].tick:
        bad("zero-length slide", s[0].tick)
# overlapping heads at the same tick
by = {}
for t in taps:
    by.setdefault(t.tick, []).append((t.lane, t.width))
for s in slides:
    by.setdefault(s[0].tick, []).append((s[0].lane, s[0].width))
for tick, xs in by.items():
    xs.sort()
    for (a, wa), (b, wb) in zip(xs, xs[1:]):
        if b < a + wa:
            bad("overlapping notes", (tick, a, b))
# taps landing on a slide that is being held (strictly inside its span), using linear interpolation
for s in slides:
    for t in taps:
        if s[0].tick < t.tick < s[-1].tick:
            for p, q in zip(s, s[1:]):
                if p.tick <= t.tick <= q.tick:
                    f = (t.tick - p.tick) / max(1, q.tick - p.tick)
                    lane = p.lane + (q.lane - p.lane) * f
                    w = p.width + (q.width - p.width) * f
                    if t.lane < lane + w and lane < t.lane + t.width:
                        bad("tap on a held slide", (t.tick, t.lane, round(lane, 1)))
                    break
print("taps", len(taps), "slides", len(slides))
print(dict(problems))
for k, v in examples.items():
    print(" e.g.", k, v)
