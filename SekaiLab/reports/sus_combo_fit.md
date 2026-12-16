# SUS combo rule — empirical fit

Method: parse every SUS chart (tools/sus.py) and compare computed combo with master `musicDifficulties.totalNoteCount`.
Candidate rules searched by brute force (scratch scripts; final rule in `sus.combo_count`).

| step | rule change | 6.8.1 exact match |
|---|---|---|
| 1 | count all taps 1/2/5/7 + slide start/end/visible steps + half-beat ticks | 2.4% |
| 2 | exclude non-play lanes (lane 0 type 4 = skill marker; lane 15 type 1/2 = fever start/end) | 76.2% |
| 3 | 8th-note ticks on global grid; visible steps counted separately (not de-duplicated) | 84.2% |
| 4 | slide start/end carrying tap type 7/8 do not count (hidden endpoints); 7/8 free taps do not count | **98.3% (3662/3727)** |

Holdout: same rule on 2.8.0 charts vs 2.8.0 master (never used for fitting): **98.9% (1725/1745)**.

Observed semantics (inferred, not official):
- channel 1 tap types: 1 normal, 2 critical, 5/6 count (trace-like), 3 on slide step = step modifier, 4 only on lane 0 (skill), 7/8 = no-combo endpoint/marker
- channel 3xy slide: 1 start, 2 end, 3 visible step (combo), 5 invisible step (no combo)
- channel 9xy: guide (no combo); channel 5: air/flick modifiers (no extra combo)
- channel 02 measure length, 08 BPM change, #BPMxx definitions, ticks_per_beat 480

Residual 65 mismatches: 44 are off by +1 (likely overlapping/duplicate notes); a few large ones (0138 hard +20, 0186 hard +35) unexplained.
