"""Minimal SUS parser for Project SEKAI charts (as found in music_score bundles).
Semantics of note types are determined empirically (see reports/sus_combo_fit.md)."""
import re
from dataclasses import dataclass, field

@dataclass
class Note:
    tick: int; lane: int; width: int; type: str; channel: str; slide: str | None = None

@dataclass
class Chart:
    meta: dict = field(default_factory=dict)
    tpb: int = 480
    bpms: list = field(default_factory=list)          # (tick, bpm)
    taps: list = field(default_factory=list)          # channel 1
    airs: list = field(default_factory=list)          # channel 5
    slides: list = field(default_factory=list)        # list[list[Note]] channel 3
    guides: list = field(default_factory=list)        # channel 9
    holds: list = field(default_factory=list)         # channel 2

_LINE = re.compile(r"#(\d{3})(\w+):\s*(.*)")

def parse(text: str) -> Chart:
    c = Chart(); bpmdef = {}; beats = {}; raw = []
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("#"): continue
        m = _LINE.match(line)
        if m:
            meas, ch, data = int(m.group(1)), m.group(2), m.group(3).replace(" ", "")
            if ch == "02": beats[meas] = float(data)
            else: raw.append((meas, ch, data))
            continue
        key, _, val = line[1:].partition(" ")
        if key.startswith("BPM") and ":" in line:
            k, v = line[1:].split(":", 1); bpmdef[k[3:]] = float(v)
        else:
            c.meta[key] = val.strip().strip('"')
            if key == "REQUEST" and "ticks_per_beat" in val:
                c.tpb = int(re.search(r"ticks_per_beat\s+(\d+)", val).group(1))
    # measure start ticks
    maxm = max([m for m, _, _ in raw] + [0]) + 2
    starts, cur, b = [], 0, 4.0
    for m in range(maxm):
        b = beats.get(m, b); starts.append((cur, b)); cur += int(round(b * c.tpb))
    slides, guides, holds = {}, {}, {}
    for meas, ch, data in raw:
        st, b = starts[meas]; n = len(data) // 2
        for i in range(n):
            v = data[2 * i:2 * i + 2]
            if v == "00": continue
            tick = st + int(round(b * c.tpb * i / n))
            if ch == "08": c.bpms.append((tick, bpmdef.get(v, 0.0))); continue
            kind = ch[0]; lane = int(ch[1], 36); width = int(v[1], 36)
            note = Note(tick, lane, width, v[0], kind)
            if kind == "1": c.taps.append(note)
            elif kind == "5": c.airs.append(note)
            elif kind in "392" and len(ch) == 3:
                note.slide = ch[2]
                {"3": slides, "9": guides, "2": holds}[kind].setdefault(ch[2], []).append(note)
    for src, dst in ((slides, c.slides), (guides, c.guides), (holds, c.holds)):
        for _, notes in sorted(src.items()):
            notes.sort(key=lambda n: (n.tick, n.type != "1"))
            seq = []
            for n in notes:              # split a channel into individual slides at start/end markers
                seq.append(n)
                if n.type == "2": dst.append(seq); seq = []
            if seq: dst.append(seq)
    c.bpms.sort(); c.taps.sort(key=lambda n: n.tick); c.airs.sort(key=lambda n: n.tick)
    return c

PLAY_LANES = range(2, 14)          # lane 0 = skill marker (type 4), lane 15 = fever start/end

def combo_count(c: Chart) -> int:
    """Combo count rule fitted against master musicDifficulties.totalNoteCount
    (6.8.1: 3662/3727 = 98.3% exact; see reports/sus_combo_fit.md).
    - free taps (not on a slide node) of type 1,2,5,6 count 1; types 3,4,7,8 do not
    - slide: start counts unless its tap modifier is 7/8; end likewise;
      each visible step (type 3) counts; plus every 8th-note grid point strictly inside (start, end)"""
    pos = lambda n: (n.tick, n.lane, n.width)
    taps = {pos(t): t.type for t in c.taps if t.lane in PLAY_LANES}
    nodes = {pos(n) for s in c.slides for n in s}
    n = sum(1 for p, t in taps.items() if p not in nodes and t in "1256")
    half = c.tpb // 2
    for s in c.slides:
        a, b = s[0].tick, s[-1].tick
        n += 0 if taps.get(pos(s[0])) in ("7", "8") else 1
        n += 0 if taps.get(pos(s[-1])) in ("7", "8") else 1
        n += sum(1 for m in s[1:-1] if m.type == "3")
        n += len(range(a // half + 1, -(-b // half)))
    return n

def duration_sec(c: Chart) -> float:
    """Time of the last note, integrating BPM changes."""
    last = max([t.tick for t in c.taps if t.lane in PLAY_LANES] + [n.tick for s in c.slides for n in s] + [0])
    bpms = c.bpms or [(0, 120.0)]; t = 0.0
    for i, (tk, bpm) in enumerate(bpms):
        nxt = bpms[i + 1][0] if i + 1 < len(bpms) else last
        if tk >= last: break
        t += (min(nxt, last) - tk) / c.tpb * 60.0 / bpm
    return round(t, 3)
