"""Audio-driven SUS chart generator (Append-style), built on the official-chart study.

Inputs (from audio_analyze.py / tempo_map.py / slots.py): beats.npy, slots.npz.
Section plan: JSON (start/end beat, target actions per second, style weights). The plan is where
the charting decisions live; this module realises them on the music:
  * rhythm   : notes go on triplet slots that carry onsets; sextuplet bursts only where planned.
  * hands    : every note is assigned to the left or right hand; same-hand repeats are kept
               >= MIN_SAME_HAND apart unless the pattern deliberately uses two fingers of one hand.
  * patterns : stream (alternate), stair, trill, jump, chord, hold+tap (one hand holds a slide,
               the other plays), double slide with middle taps (3+ fingers), trace chain, burst.
  * accents  : critical on strong downbeats, flicks on phrase ends and strong backbeats.
Density per section is tuned by bisection on the onset threshold to hit the planned actions/s.

usage: chart_gen.py <song_dir> <plan.json> <out.sus> [seed]
"""
import json, math, random, sys
from pathlib import Path
import numpy as np

TPB = 480
SUB = 6                      # grid: sextuplets
TPS = TPB // SUB             # ticks per slot
MIN_SAME_HAND = 0.105        # s; faster same-hand repeats need two fingers (handled explicitly)
B36 = "0123456789abcdefghijklmnopqrstuvwxyz"


class Timeline:
    def __init__(self, beats):
        self.B = beats
        self.N = len(beats)

    def sec(self, s):                       # s = slot index (beat*6 + sub)
        k, j = divmod(s, SUB)
        k = min(k, self.N - 2)
        j = s - k * SUB
        return self.B[k] + (self.B[k + 1] - self.B[k]) * j / SUB

    @staticmethod
    def tick(s):                            # measure 0 is a 1-beat pickup from t=0 to beat 0
        return TPB + s * TPS


class Chart:
    def __init__(self):
        self.taps = []      # (tick, lane, width, type)  lane = display lane 1..12
        self.airs = []      # (tick, lane, width, type)
        self.slides = []    # dict(points=[(tick, lane, width, kind)], crit, end_flick)
        self.guides = []    # list of points
        self.til = []       # (tick, speed)
        self.skills = []    # ticks
        self.fever = None   # (tick_start, tick_end)
        self.occupied = {}  # tick -> list of (lane, width)

    def free(self, tick, lane, width):
        for l, w in self.occupied.get(tick, []):
            if lane < l + w and l < lane + width:
                return False
        return True

    def occupy(self, tick, lane, width):
        self.occupied.setdefault(tick, []).append((lane, width))

    def occupy_slide(self, pts):
        """Block every slot tick along a slide's body (interpolated lane/width) so taps avoid it."""
        for (t0, l0, w0, _), (t1, l1, w1, _) in zip(pts, pts[1:]):
            for tk in range(t0, t1 + 1, TPS):
                f = (tk - t0) / max(1, t1 - t0)
                # interpolated position; a fractional lane blocks both lanes it straddles
                a = l0 + (l1 - l0) * f; w = w0 + (w1 - w0) * f
                lane = int(a); width = int(round(a + w)) - lane + (1 if a % 1 else 0)
                self.occupy(tk, lane, max(1, width))

    def actions(self):
        n = sum(1 for t in self.taps if t[3] in "1256")
        for s in self.slides:
            n += 1 + sum(1 for p in s["points"][1:] if p[3] in ("step", "end"))
        return n


class Hand:
    """A hand with `fingers` fingers. `last` reads the time the most-rested finger was last used,
    so `t - hand.last < MIN_SAME_HAND` means no finger of this hand is ready; assigning `last`
    marks that most-rested finger as used at that time."""
    def __init__(self, side, fingers=2):
        self.side = side                    # 'L' or 'R'
        self.f = [-9.0] * fingers
        self.pos = 2 if side == "L" else 8  # left edge of a width-3 note
        self.lo, self.hi = (1, 6) if side == "L" else (5, 10)

    @property
    def last(self):
        return min(self.f)

    @last.setter
    def last(self, t):
        i = self.f.index(min(self.f))
        self.f[i] = t


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


class Generator:
    def __init__(self, song_dir, plan, seed=7):
        d = Path(song_dir)
        self.T = Timeline(np.load(d / "beats.npy"))
        z = np.load(d / "slots.npz")
        self.S = {k: z[k] for k in z.files}
        self.plan = plan
        self.seed = seed

    # ---- music ------------------------------------------------------------------------------
    def sal(self, s):
        i = s
        if i >= len(self.S["onset"]):
            return 0.0, 0.0, 0.0
        strength = max(self.S["onset"][i], 0.8 * self.S["kick"][i], 0.8 * self.S["snare"][i], 0.6 * self.S["hat"][i])
        return float(strength), float(self.S["kick"][i]), float(self.S["snare"][i])

    # ---- section realisation -----------------------------------------------------------------
    def rhythm(self, sec, thr, rnd):
        """Slots to play in [start, end) beats. Triplet slots by salience; bursts fill sextuplets."""
        a, b = sec["start"] * SUB, sec["end"] * SUB
        out = []
        burst_beats = set()
        for k in range(sec["start"], sec["end"]):
            if rnd.random() < sec.get("burst", 0.0):
                burst_beats.add(k)
        for s in range(a, b):
            k, j = divmod(s, SUB)
            st, kick, sn = self.sal(s)
            if k in burst_beats:
                out.append(s)
            elif j % 2 == 0:
                floor = sec.get("floor", 0.0)
                if j == 0 and (st > thr * 0.5 or rnd.random() < floor):
                    out.append(s)
                elif st > thr:
                    out.append(s)
            elif sec.get("sext", 0) and st > 0.04 and rnd.random() < sec["sext"]:
                out.append(s)
        return out, burst_beats

    def build_section(self, C, sec, thr, rnd):
        T = self.T
        slots, bursts = self.rhythm(sec, thr, rnd)
        nf = sec.get("fingers", 2)
        L, R = Hand("L", nf), Hand("R", nf)
        hands = {"L": L, "R": R}
        style = sec["style"]
        names = list(style)
        weights = [style[n] for n in names]
        # group by half bar (2 beats); each group gets one pattern
        groups = {}
        for s in slots:
            groups.setdefault((s // SUB - sec["start"]) // 2, []).append(s)
        prev_hand = "R"
        for g in sorted(groups):
            ss = groups[g]
            pat = rnd.choices(names, weights)[0]
            if any(s // SUB in bursts for s in ss) and pat in ("hold_tap", "double_slide") and rnd.random() < 0.5:
                pat = "stream"
            phrase_end = ((g + 1) * 2) % 8 == 0
            prev_hand = getattr(self, "p_" + pat)(C, sec, ss, hands, prev_hand, rnd, phrase_end)

    # helpers
    def place(self, C, s, hand, rnd, width=3, kind="tap", crit=False, lane=None, force=False):
        tick = self.T.tick(s)
        lane = hand.pos if lane is None else lane
        lane = clamp(lane, 1, 13 - width)
        if not C.free(tick, lane, width):
            for d in (1, -1, 2, -2, 3, -3):
                if C.free(tick, clamp(lane + d, 1, 13 - width), width):
                    lane = clamp(lane + d, 1, 13 - width)
                    break
            else:
                return False
        typ = {"tap": "2" if crit else "1", "trace": "6" if crit else "5"}[kind]
        C.taps.append((tick, lane, width, typ))
        C.occupy(tick, lane, width)
        hand.last = self.T.sec(s)
        hand.pos = lane
        return (tick, lane, width)

    def flick(self, C, note, direction):
        tick, lane, width = note
        C.airs.append((tick, lane, width, {"up": "1", "left": "3", "right": "4"}[direction]))

    def accent(self, sec, s, rnd):
        st, kick, sn = self.sal(s)
        crit = (s % SUB == 0 and (s // SUB) % 2 == 0 and st > 0.5 and rnd.random() < sec.get("crit", 0.3)) or rnd.random() < sec.get("crit_any", 0.05)
        return crit

    def step_pos(self, hand, mode, rnd, d=None):
        if mode == "stair":
            d = d or 1
            nxt = hand.pos + d
            if nxt < hand.lo or nxt > hand.hi:
                d = -d; nxt = hand.pos + d
            hand.pos = nxt
            return d
        if mode == "jump":
            hand.pos = hand.lo if hand.pos > (hand.lo + hand.hi) // 2 else hand.hi
            return d
        hand.pos = clamp(hand.pos + rnd.choice((-2, -1, 0, 1, 2)), hand.lo, hand.hi)
        return d

    # ---- patterns ---------------------------------------------------------------------------
    def _alternate(self, C, sec, ss, hands, prev, rnd, phrase_end, mode):
        dirs = {"L": rnd.choice((1, -1)), "R": rnd.choice((1, -1))}
        last = None
        for i, s in enumerate(ss):
            t = self.T.sec(s)
            # alternate when fast, otherwise keep the stronger side (right) for single beats
            h = "L" if prev == "R" else "R"
            if t - hands[h].last < MIN_SAME_HAND:
                h = prev
                if t - hands[h].last < MIN_SAME_HAND:
                    continue
            hand = hands[h]
            dirs[h] = self.step_pos(hand, mode, rnd, dirs[h])
            st, kick, sn = self.sal(s)
            chord = s % 2 == 0 and st > sec.get("chord_gate", 0.55) and rnd.random() < sec.get("chord", 0.3)
            crit = self.accent(sec, s, rnd)
            width = 2 if sec.get("narrow") and rnd.random() < 0.5 else 3
            n = self.place(C, s, hand, rnd, width=width, crit=crit)
            if n and not chord and st > 0.3 and rnd.random() < sec.get("flick_note", 0.0):
                self.flick(C, n, rnd.choice(("up", "left" if h == "L" else "right")))
            if chord:
                other = hands["R" if h == "L" else "L"]
                if t - other.last >= MIN_SAME_HAND:
                    self.step_pos(other, "walk", rnd)
                    self.place(C, s, other, rnd, width=width, crit=crit)
                    if sec.get("quad", 0) and rnd.random() < sec["quad"] and st > sec.get("chord_gate", 0.55) + 0.2:
                        # four-finger chord: two narrow notes per hand
                        for hh in (hand, other):
                            lane = hh.pos + 3 if hh.side == "L" else hh.pos - 2
                            self.place(C, s, hh, rnd, width=2, crit=crit, lane=lane)
            last = n or last
            prev = h
        if last and (phrase_end or rnd.random() < sec.get("flick", 0.2)):
            self.flick(C, last, rnd.choice(("up", "up", "left", "right")))
        return prev

    def p_stream(self, *a):
        return self._alternate(*a, mode="walk")

    def p_stair(self, *a):
        return self._alternate(*a, mode="stair")

    def p_jump(self, *a):
        return self._alternate(*a, mode="jump")

    def p_trill(self, C, sec, ss, hands, prev, rnd, phrase_end):
        # fixed pair of positions, alternating hands
        pl, pr = rnd.randint(2, 5), rnd.randint(6, 9)
        hands["L"].pos, hands["R"].pos = pl, pr
        last = None
        for s in ss:
            t = self.T.sec(s)
            h = "L" if prev == "R" else "R"
            if t - hands[h].last < MIN_SAME_HAND:
                continue
            crit = self.accent(sec, s, rnd)
            last = self.place(C, s, hands[h], rnd, crit=crit, lane=pl if h == "L" else pr) or last
            prev = h
        if last and phrase_end:
            self.flick(C, last, "up")
        return prev

    def p_chord(self, C, sec, ss, hands, prev, rnd, phrase_end):
        last = None
        for i, s in enumerate(ss):
            t = self.T.sec(s)
            st, kick, sn = self.sal(s)
            both = (i % 2 == 0 or st > 0.6)
            if both and all(t - hands[x].last >= MIN_SAME_HAND for x in "LR"):
                spread = rnd.choice((0, 1, 2))
                l = clamp(1 + spread + rnd.randint(0, 2), 1, 6)
                r = clamp(10 - spread - rnd.randint(0, 2), 6, 10)
                crit = self.accent(sec, s, rnd)
                a = self.place(C, s, hands["L"], rnd, crit=crit, lane=l)
                last = self.place(C, s, hands["R"], rnd, crit=crit, lane=r) or a
                if a and last and rnd.random() < sec.get("flick_note", 0.0):
                    self.flick(C, a, "left"); self.flick(C, last, "right")
            else:
                h = "L" if prev == "R" else "R"
                if t - hands[h].last < MIN_SAME_HAND:
                    continue
                self.step_pos(hands[h], "walk", rnd)
                last = self.place(C, s, hands[h], rnd, crit=self.accent(sec, s, rnd)) or last
                prev = h
        if last and (phrase_end or rnd.random() < sec.get("flick", 0.2)):
            self.flick(C, last, rnd.choice(("left", "right", "up")))
        return prev

    def _slide(self, C, s0, s1, lane0, lane1, width, crit, rnd, end_flick=None, step_every=SUB, visible=True):
        lane0 = clamp(lane0, 1, 13 - width); lane1 = clamp(lane1, 1, 13 - width)
        pts = [(self.T.tick(s0), lane0, width, "start")]
        n = max(1, (s1 - s0) // step_every)
        for i in range(1, n):
            s = s0 + i * step_every
            if s >= s1:
                break
            f = i / n
            lane = round(lane0 + (lane1 - lane0) * f)
            pts.append((self.T.tick(s), lane, width, "step" if visible else "hidden"))
        pts.append((self.T.tick(s1), lane1, width, "end"))
        ease = rnd.choice((None, "in", "out"))
        C.slides.append({"points": pts, "crit": crit, "end_flick": end_flick, "ease": ease})
        C.occupy_slide(pts)
        return pts

    def p_hold_tap(self, C, sec, ss, hands, prev, rnd, phrase_end):
        if len(ss) < 3:
            return self.p_stream(C, sec, ss, hands, prev, rnd, phrase_end)
        h = rnd.choice("LR")
        H, O = hands[h], hands["R" if h == "L" else "L"]
        s0, s1 = ss[0], ss[-1]
        if self.T.sec(s1) - self.T.sec(s0) < 0.5:
            return self.p_stream(C, sec, ss, hands, prev, rnd, phrase_end)
        lane0 = clamp(H.pos, H.lo, H.hi)
        lane1 = clamp(lane0 + rnd.choice((-2, -1, 0, 1, 2)), H.lo, H.hi)
        crit = rnd.random() < sec.get("crit_slide", 0.25)
        ef = rnd.choice(("up", "left", "right")) if (phrase_end or rnd.random() < sec.get("slide_flick", 0.2)) else None
        self._slide(C, s0, s1, lane0, lane1, 3, crit, rnd, end_flick=ef, visible=rnd.random() < sec.get("visible_steps", 0.5),
                    step_every=2 if sec.get("dense_steps") else SUB)
        H.last = self.T.sec(s1); H.pos = lane1
        # the free hand plays everything in between; when it is too fast for one finger,
        # it alternates two fingers 3 lanes apart (genuine multi-finger)
        base = O.lo + 1 if O.side == "L" else O.hi - 1
        alt = 0
        lastn = None
        for s in ss[:-1]:
            t = self.T.sec(s)
            fast = t - O.last < MIN_SAME_HAND
            if fast and not sec.get("two_finger", True):
                continue
            alt = 1 - alt if fast else 0
            lane = base + (3 if O.side == "L" else -3) * alt
            st, kick, sn = self.sal(s)
            crit = self.accent(sec, s, rnd)
            lastn = self.place(C, s, O, rnd, crit=crit, lane=lane) or lastn
            if (s % 2 == 0 and rnd.random() < sec.get("hold_chord", 0.0)) or (st > 0.7 and rnd.random() < sec.get("chord", 0.3) * 0.5):
                self.place(C, s, O, rnd, width=2, crit=crit, lane=lane + (3 if alt == 0 else -3))
            elif lastn and st > 0.35 and rnd.random() < sec.get("flick_note", 0.0):
                self.flick(C, lastn, "up")
            O.last = t
        return h

    def p_zig(self, C, sec, ss, hands, prev, rnd, phrase_end):
        """One hand follows a zigzag slide (visible step every triplet, +-2 lanes); the other hand taps."""
        if len(ss) < 3 or self.T.sec(ss[-1]) - self.T.sec(ss[0]) < 0.6:
            return self.p_stream(C, sec, ss, hands, prev, rnd, phrase_end)
        h = rnd.choice("LR")
        H, O = hands[h], hands["R" if h == "L" else "L"]
        s0, s1 = ss[0], ss[-1]
        base = clamp(H.pos, H.lo + 1, H.hi - 1)
        amp = rnd.choice((2, 3))
        pts = [(self.T.tick(s0), base, 3, "start")]
        k = 1
        for s in range(s0 + 2, s1, 2):
            pts.append((self.T.tick(s), clamp(base + (amp if k % 2 else 0), 1, 10), 3, "step"))
            k += 1
        pts.append((self.T.tick(s1), clamp(base + (amp if k % 2 else 0), 1, 10), 3, "end"))
        crit = rnd.random() < sec.get("crit_slide", 0.25)
        ef = rnd.choice(("up", "left", "right")) if (phrase_end or rnd.random() < sec.get("slide_flick", 0.2)) else None
        C.slides.append({"points": pts, "crit": crit, "end_flick": ef, "ease": None})
        C.occupy_slide(pts)
        H.last = self.T.sec(s1)
        for s in ss[1:-1]:
            st, kick, sn = self.sal(s)
            if s % 2 or st < 0.15:
                continue
            t = self.T.sec(s)
            if t - O.last < MIN_SAME_HAND:
                continue
            self.step_pos(O, "walk", rnd)
            n = self.place(C, s, O, rnd, crit=self.accent(sec, s, rnd))
            if n and st > 0.4 and rnd.random() < sec.get("flick_note", 0.0):
                self.flick(C, n, "up")
        return h

    def p_slide_chain(self, C, sec, ss, hands, prev, rnd, phrase_end):
        """Short one-beat slides alternating hands; the free hand taps the strong slots."""
        by_beat = {}
        for s in ss:
            by_beat.setdefault(s // SUB, []).append(s)
        h = "L" if prev == "R" else "R"
        for k in sorted(by_beat):
            s0 = k * SUB; s1 = s0 + SUB - 2
            H, O = hands[h], hands["R" if h == "L" else "L"]
            t0 = self.T.sec(s0)
            if t0 - H.last < MIN_SAME_HAND or not C.free(self.T.tick(s0), clamp(H.pos, 1, 10), 3):
                h = "R" if h == "L" else "L"
                continue
            l0 = clamp(H.pos + rnd.choice((-1, 0, 1)), H.lo, H.hi)
            l1 = clamp(l0 + rnd.choice((-3, -2, 2, 3)), H.lo, H.hi)
            ef = rnd.choice(("up", "left", "right")) if rnd.random() < sec.get("slide_flick", 0.2) else None
            self._slide(C, s0, s1, l0, l1, 3, rnd.random() < sec.get("crit_slide", 0.25), rnd, end_flick=ef, visible=False)
            H.last = self.T.sec(s1); H.pos = l1
            for s in by_beat[k]:
                if s == s0 and rnd.random() > sec.get("chord", 0.3):
                    continue
                t = self.T.sec(s)
                if t - O.last < MIN_SAME_HAND:
                    continue
                self.step_pos(O, "walk", rnd)
                self.place(C, s, O, rnd, crit=self.accent(sec, s, rnd))
            h = "R" if h == "L" else "L"
        return h

    def p_double_slide(self, C, sec, ss, hands, prev, rnd, phrase_end):
        if len(ss) < 4 or self.T.sec(ss[-1]) - self.T.sec(ss[0]) < 0.6:
            return self.p_chord(C, sec, ss, hands, prev, rnd, phrase_end)
        s0, s1 = ss[0], ss[-1]
        crit = rnd.random() < sec.get("crit_slide", 0.25)
        l0 = rnd.randint(1, 2); r0 = rnd.randint(9, 10)
        self._slide(C, s0, s1, l0, clamp(l0 + rnd.choice((0, 1, 2)), 1, 4), 2, crit, rnd, visible=False)
        self._slide(C, s0, s1, r0, clamp(r0 - rnd.choice((0, 1, 2)), 8, 11), 2, crit, rnd,
                    end_flick=("up" if phrase_end else None), visible=False)
        hands["L"].last = self.T.sec(s1)
        hands["R"].last = self.T.sec(s1)
        # middle taps: thumbs / third finger, alternating two middle positions
        mid = Hand("M"); mid.lo, mid.hi = 4, 7
        alt = 0
        for s in ss[1:-1]:
            if s % 2:
                continue
            alt = 1 - alt
            self.place(C, s, mid, rnd, width=2, crit=self.accent(sec, s, rnd), lane=5 if alt else 7)
        return prev

    def p_trace(self, C, sec, ss, hands, prev, rnd, phrase_end):
        # sweep of traces across the screen on every sextuplet between the group's first and last slot
        s0, s1 = ss[0], ss[-1]
        n = s1 - s0
        if n < 4:
            return self.p_stream(C, sec, ss, hands, prev, rnd, phrase_end)
        lane = rnd.choice((1, 10)); d = 1 if lane == 1 else -1
        crit = rnd.random() < 0.3
        for i, s in enumerate(range(s0, s1 + 1, 1 if n <= 8 else 2)):
            self.place(C, s, hands["L" if lane < 6 else "R"], rnd, kind="trace", crit=crit, lane=lane)
            lane += d
            if lane < 1 or lane > 10:
                d = -d; lane += 2 * d
        return prev

    def p_rest(self, C, sec, ss, hands, prev, rnd, phrase_end):
        # sparse: one note per beat on the strongest slot, slides under sustained harmony
        by_beat = {}
        for s in ss:
            by_beat.setdefault(s // SUB, []).append(s)
        for k, xs in sorted(by_beat.items()):
            s = max(xs, key=lambda x: self.sal(x)[0])
            h = "L" if prev == "R" else "R"
            self.step_pos(hands[h], "walk", rnd)
            self.place(C, s, hands[h], rnd, crit=self.accent(sec, s, rnd))
            prev = h
        return prev

    def p_long_slide(self, C, sec, ss, hands, prev, rnd, phrase_end):
        s0, s1 = ss[0], ss[-1]
        if s1 - s0 < SUB:
            return self.p_rest(C, sec, ss, hands, prev, rnd, phrase_end)
        h = "L" if prev == "R" else "R"
        H = hands[h]
        l0 = clamp(H.pos, 1, 10); l1 = clamp(l0 + rnd.choice((-4, -3, 3, 4)), 1, 10)
        self._slide(C, s0, s1, l0, l1, rnd.choice((3, 4)), rnd.random() < 0.3, rnd,
                    end_flick=("up" if phrase_end else None), step_every=SUB * 2, visible=True)
        H.last = self.T.sec(s1); H.pos = l1
        return h

    # ---- whole chart ------------------------------------------------------------------------
    @staticmethod
    def knob(sec, x):
        """x in [0, 1]: lower the onset threshold; x in (1, 3]: add chords, bursts, off-triplet notes."""
        e = dict(sec)
        thr = max(0.0, 1.0 - x)
        extra = max(0.0, x - 1.0)
        e["chord"] = min(0.95, sec.get("chord", 0.3) + 0.35 * extra)
        e["burst"] = min(0.8, sec.get("burst", 0.0) + 0.12 * extra)
        e["sext"] = min(0.9, 0.25 * extra)
        e["chord_gate"] = max(0.05, 0.55 - 0.25 * extra)
        e["quad"] = min(0.6, sec.get("quad", 0.0) + 0.1 * extra) if sec.get("quad") else 0.0
        return e, thr

    def section_actions_per_sec(self, sec, x):
        C = Chart()
        e, thr = self.knob(sec, x)
        self.build_section(C, e, thr, random.Random(self.seed * 1000 + sec["start"]))
        dur = self.T.sec(sec["end"] * SUB) - self.T.sec(sec["start"] * SUB)
        return C.actions() / dur

    def tune(self, sec):
        lo, hi = 0.0, 4.5
        target = sec["density"]
        best = None
        for _ in range(18):
            mid = (lo + hi) / 2
            v = self.section_actions_per_sec(sec, mid)
            if best is None or abs(v - target) < abs(best[1] - target):
                best = (mid, v)
            if v > target:
                hi = mid
            else:
                lo = mid
        return best

    def generate(self):
        C = Chart()
        report = []
        for sec in self.plan["sections"]:
            x, v = self.tune(sec)
            e, thr = self.knob(sec, x)
            before = C.actions()
            self.build_section(C, e, thr, random.Random(self.seed * 1000 + sec["start"]))
            dur = self.T.sec(sec["end"] * SUB) - self.T.sec(sec["start"] * SUB)
            report.append({"name": sec["name"], "beats": [sec["start"], sec["end"]], "target": sec["density"],
                           "got": round(float((C.actions() - before) / dur), 2), "knob": round(x, 3)})
        for b in self.plan.get("skills", []):
            C.skills.append(self.T.tick(b * SUB))
        f = self.plan.get("fever")
        if f:
            C.fever = (self.T.tick(f[0] * SUB), self.T.tick(f[1] * SUB))
        for b, sp in self.plan.get("speed", []):
            C.til.append((self.T.tick(round(b * SUB)), sp))
        for g in self.plan.get("guides", []):
            s0, s1, l0, l1 = g
            pts = [(self.T.tick(s0 * SUB), l0, 2, "start"), (self.T.tick(s1 * SUB), l1, 2, "end")]
            C.guides.append(pts)
        return C, report


# ---- SUS writer ---------------------------------------------------------------------------------
def measures_for(T, two_beat_at=(0, 82)):
    """Measure list: (start_tick, n_beats, bpm). Measure 0 = 1-beat pickup from t=0 to beat 0."""
    B = T.B
    ms = [(0, 1, 60 / B[0])]
    k = 0
    while k < T.N - 1:
        n = 2 if k in two_beat_at else 4
        e = min(k + n, T.N - 1)
        bpm = 60 * (e - k) / (B[e] - B[k]) if e > k else ms[-1][2]
        ms.append((TPB + k * TPB, n, bpm))
        k += n
    return ms


def write_sus(C, T, meta, path):
    ms = measures_for(T)
    starts = [m[0] for m in ms]

    def loc(tick):
        i = max(0, np.searchsorted(starts, tick, side="right") - 1)
        return i, tick - starts[i], ms[i][1] * TPB

    lines = ["This file was generated by SekaiLab chart_gen.py", f'#TITLE "{meta["title"]}"', f'#ARTIST "{meta.get("artist", "")}"',
             f'#DESIGNER "{meta.get("designer", "")}"', f'#DIFFICULTY {meta.get("difficulty", 4)}', f'#PLAYLEVEL {meta["level"]}',
             '#SONGID ""', f'#WAVE "{meta.get("wave", "")}"', "#WAVEOFFSET 0", '#JACKET ""', "", '#REQUEST "ticks_per_beat 480"', ""]
    # measure lengths (only where they change)
    prev = None
    for i, (st, n, bpm) in enumerate(ms):
        if n != prev:
            lines.append(f"#{i:03d}02: {n}")
            prev = n
    lines.append("")
    # BPM table (dedupe to 3 decimals)
    ids = {}
    bpm_lines, use = [], []
    for i, (st, n, bpm) in enumerate(ms):
        key = f"{bpm:.3f}"
        if key not in ids:
            ids[key] = B36[(len(ids) + 1) // 36] + B36[(len(ids) + 1) % 36]
            bpm_lines.append(f"#BPM{ids[key]}: {key}")
        use.append((i, ids[key]))
    lines += bpm_lines
    lines += [f"#{i:03d}08: {bid}" for i, bid in use]
    lines.append("")
    if C.til:
        def tl(tick):
            i, off, _ = loc(tick)
            return i, off
        parts = ", ".join(f"{m}'{o}:{sp:g}" for m, o, sp in sorted((*tl(t), sp) for t, sp in C.til))
        lines += [f'#TIL00: "{parts}"', "#HISPEED 00", "#MEASUREHS 00", ""]
    # collect cells: (measure, channel) -> {offset: value}
    cells = {}

    def put(tick, channel, value):
        i, off, _ = loc(tick)
        cells.setdefault((i, channel), {})[off] = value

    lc = lambda lane: B36[lane + 1]                     # display lane 1..12 -> SUS lane 2..13
    for tick, lane, width, typ in C.taps:
        put(tick, "1" + lc(lane), typ + B36[width])
    for tick, lane, width, typ in C.airs:
        put(tick, "5" + lc(lane), typ + B36[width])
    for tick in C.skills:
        put(tick, "10", "41")
    if C.fever:
        put(C.fever[0], "1f", "11")
        put(C.fever[1], "1f", "21")
    # slide channel ids: reuse an id only after its previous slide ended
    busy = {}
    for sl in sorted(C.slides, key=lambda s: s["points"][0][0]):
        t0, t1 = sl["points"][0][0], sl["points"][-1][0]
        cid = next(c for c in B36 if busy.get(c, -1) < t0)
        busy[cid] = t1
        for tick, lane, width, kind in sl["points"]:
            v = {"start": "1", "end": "2", "step": "3", "hidden": "5"}[kind]
            put(tick, "3" + lc(lane) + cid, v + B36[width])
        st = sl["points"][0]
        if sl["crit"]:
            put(st[0], "1" + lc(st[1]), "2" + B36[st[2]])
        if sl.get("ease"):
            put(st[0], "5" + lc(st[1]), ("2" if sl["ease"] == "in" else "5") + B36[st[2]])
        if sl["end_flick"]:
            e = sl["points"][-1]
            put(e[0], "5" + lc(e[1]), {"up": "1", "left": "3", "right": "4"}[sl["end_flick"]] + B36[e[2]])
    gbusy = {}
    for g in C.guides:
        t0, t1 = g[0][0], g[-1][0]
        cid = next(c for c in B36 if gbusy.get(c, -1) < t0)
        gbusy[cid] = t1
        for tick, lane, width, kind in g:
            put(tick, "9" + lc(lane) + cid, {"start": "1", "end": "2"}[kind] + B36[width])
    for (i, ch), d in sorted(cells.items()):
        tpm = ms[i][1] * TPB
        g = tpm
        for off in d:
            g = math.gcd(g, off)
        n = tpm // g
        data = ["00"] * n
        for off, v in d.items():
            data[off // g] = v
        lines.append(f"#{i:03d}{ch}:{''.join(data)}")
    Path(path).write_text("\n".join(lines) + "\n")


def main(song_dir, plan_path, out, seed=7):
    plan = json.load(open(plan_path))
    G = Generator(song_dir, plan, int(seed))
    C, rep = G.generate()
    write_sus(C, G.T, plan["meta"], out)
    for r in rep:
        print(r)
    print("total actions", C.actions(), "per sec", round(C.actions() / G.T.B[-1], 2))


if __name__ == "__main__":
    main(*sys.argv[1:5])
