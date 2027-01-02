"""Write the per-chart study documents for the selected charts (Traditional Chinese).

usage: write_study.py <top50.json> <features.jsonl> <sections.json> <music.jsonl> <out_dir>

Every statement is generated from measured data (tools/chart_study.py, chart_sections.py, chart_music.py);
positions are SUS measure numbers (#mmm), lanes are 1..12 from the left. Advice paragraphs are general
technique notes attached to measured patterns, worded as suggestions.
"""
import json
import re
import statistics as st
import sys
from pathlib import Path

DIFF = {"master": "MASTER", "append": "APPEND"}
PAT_NOTE = {
    "高速長串": "連續 8 顆以上、間隔在 16 分音符以內（且 ≤0.13 秒）的單點串。打法上通常靠左右手輪流分擔，單手硬撐很快會跟不上。",
    "左右交互": "左半邊與右半邊一顆一顆輪流出現的快速交互。只要手的分工對了，比看起來好打；難的是長時間維持穩定節奏。",
    "兩兩交互": "同一側連續兩顆再換邊（右右左左…）。手若用一般交互的習慣去拆，很容易在換邊時亂掉；需要把『同側兩顆』當成一個單位處理。",
    "單手連打": "快速連續、而且都在同一側（位置還在移動）的單點，無法靠雙手輪流分擔，是讀不出來就會斷 combo 的典型處。",
    "同位連打": "同一位置快速重複（縱連）。建議用兩指輪流或雙手輪流，避免同一指高速連點。",
    "階梯": "位置朝同一方向一階一階移動的快速串（樓梯）。手跟著方向平移即可；方向反轉的瞬間最容易失誤。",
    "大跳": "8 分音符以內的間隔裡，位置中心移動 6 軌以上。考驗的是視線與手的大範圍移動。",
    "連續Flick": "連續 3 個以上的時間點都是 Flick。重點是每一下都要確實『撥出』，並在下一顆前把手指放回。",
    "Trace串": "連續 4 個以上的 Trace。Trace 只需要手指在範圍內，不必點擊；手指貼著畫面跟著位置走即可。",
    "和弦連打": "連續 3 個以上的時間點都是兩顆以上同時（和弦）。需要雙手同時落下，對節奏穩定度要求高。",
}


def pct_rank(x, xs):
    xs = [v for v in xs if v is not None]
    return 100 * sum(v <= x for v in xs) / len(xs) if xs and x is not None else None


def fmt_sec(s):
    return f"{int(s // 60)}:{s % 60:04.1f}"


def band_name(b):
    return {"low": "大鼓／低音", "mid": "小鼓／人聲主體", "high": "鈸／高頻打擊", "harm": "旋律／人聲音頭"}[b]


def write_chart(i, x, F, S, M, allF, allS, pair, out):
    L = []
    w = L.append
    title = f"{i:02d}. {x['title']}【{DIFF[x['difficulty']]} {x['level']}】"
    w(f"# {title}\n")
    act = F["judged"] / F["dur"]
    tapn = F["heads"] / F["dur"]
    w("## 基本資料\n")
    w("| 項目 | 數值 | 在這 50 首中 |")
    w("|---|---|---|")
    def row(name, val, key_vals, fmt="{:.2f}", higher="高"):
        r = pct_rank(val, key_vals)
        w(f"| {name} | {fmt.format(val) if isinstance(val, (int, float)) else val} | " + (f"比 {r:.0f}% 的譜{higher}或相同" if r is not None else "") + " |")
    w(f"| 作曲／編曲 | {F.get('composer') or '-'}／{F.get('arranger') or '-'} | |")
    bpm = S["bpm"]
    w(f"| BPM | {bpm[0] if len(bpm) == 1 else '、'.join(str(b) for b in bpm)}{'（有變速）' if F['bpm_changes'] else ''} | |")
    row("譜面長度（秒）", F["dur"], [a["dur"] for a in allF], "{:.1f}")
    row("官方 Combo 數", F["total"], [a["total"] for a in allF], "{:d}")
    row("Combo 密度（每秒）", F["nps"], [a["nps"] for a in allF])
    row("實際動作密度（每秒，單點＋長條起訖與可見中繼）", act, [a["judged"] / a["dur"] for a in allF])
    row("音符頭密度（每秒，單點與長條起點）", tapn, [a["heads"] / a["dur"] for a in allF])
    row("2 秒峰值密度", F["peak2"], [a["peak2"] for a in allF])
    w(f"| 2 秒峰值位置 | 第 {F['peak2_at']} 小節起 | |")
    row("5 秒峰值密度", F["peak5"], [a["peak5"] for a in allF])
    w(f"| 5 秒峰值位置 | 第 {F['peak5_at']} 小節起 | |")
    w("")
    # ---- summary: what stands out ----
    h = max(F["heads"], 1)
    metrics = {
        "Combo 密度": (F["nps"], [a["nps"] for a in allF]),
        "瞬間峰值": (F["peak2"], [a["peak2"] for a in allF]),
        "最長高速串": (F["stream_long"], [a["stream_long"] for a in allF]),
        "大跳頻率": (F["jumps"] / F["dur"] * 60, [a["jumps"] / a["dur"] * 60 for a in allF]),
        "押著長條打單點的比例": (F["held_tap_share"], [a["held_tap_share"] for a in allF]),
        "Trace 比例": (F["trace"] / h, [a["trace"] / max(a["heads"], 1) for a in allF]),
        "Flick 比例": (F["flick"] / h, [a["flick"] / max(a["heads"], 1) for a in allF]),
        "和弦率": (F["chord_rate"], [a["chord_rate"] for a in allF]),
        "長條比例": (F["slides"] / h, [a["slides"] / max(a["heads"], 1) for a in allF]),
        "最長同位連打": (F["jack_long"], [a["jack_long"] for a in allF]),
        "最長交互": (F["trill_long"], [a["trill_long"] for a in allF]),
        "鋸齒長條轉向": (F["slide_zigzag_total"] / F["dur"] * 60, [a["slide_zigzag_total"] / a["dur"] * 60 for a in allF]),
    }
    hi_, lo_ = [], []
    for k, (v, vs) in metrics.items():
        r = pct_rank(v, vs)
        if r is not None and r >= 85:
            hi_.append((r, k))
        elif r is not None and r <= 15:
            lo_.append((r, k))
    w("## 總評\n")
    s = []
    if hi_:
        s.append("在這 50 首最高難度譜面裡，這張譜特別突出的是：" + "、".join(k for _, k in sorted(hi_, reverse=True)) + "（都在前 15%）。")
    if lo_:
        s.append("相對偏少的是：" + "、".join(k for _, k in sorted(lo_)) + "（在後 15%）。")
    walls = [p for p in S["phrases"] if p["tap_nps"] >= 1.35 * st.median([q["tap_nps"] for q in S["phrases"]])]
    if F["peak2"] / max(act, 1e-9) >= 2.2:
        s.append(f"瞬間峰值是平均動作密度的 {F['peak2'] / act:.1f} 倍，屬於『平常還好、局部爆發』的類型，難點集中在少數段落。")
    elif F["peak2"] / max(act, 1e-9) <= 1.6:
        s.append(f"瞬間峰值只有平均動作密度的 {F['peak2'] / act:.1f} 倍，屬於『全曲都很滿』的耐力型。")
    if F["til_changes"]:
        s.append(f"譜面有 {F['til_changes']} 次音符速度（Hi-Speed）變化，屬於需要背譜的視覺技巧。")
    w("".join(s) + "\n")
    # ---- structure ----
    w("## 全曲結構\n")
    med = st.median([p["tap_nps"] for p in S["phrases"]])
    runs, cur = [], []
    for p in S["phrases"]:
        if p["tap_nps"] >= 1.35 * med:
            cur.append(p)
        else:
            if len(cur) >= 2:
                runs.append(cur)
            cur = []
    if len(cur) >= 2:
        runs.append(cur)
    w(f"全曲 {S['measures']} 小節。以『音符頭密度（每秒）』看，每小節的中位數是 {med:.2f}。")
    if runs:
        w("連續兩小節以上達到中位數 1.35 倍的『牆』：")
        for r in runs:
            w(f"- 第 {r[0]['measures'][0]}–{r[-1]['measures'][1]} 小節（{fmt_sec(r[0]['sec'][0])}–{fmt_sec(r[-1]['sec'][1])}），平均 {st.mean(p['tap_nps'] for p in r):.2f}／秒，最高 {max(p['tap_nps'] for p in r):.2f}／秒")
    rests = [p for p in S["phrases"] if p["tap_nps"] <= .5 * med and p["heads"] > 0]
    if rests:
        w(f"\n密度低於中位數一半的『喘息』小節有 {len(rests)} 個：" + "、".join(str(p["measures"][0]) for p in rests[:30]) + ("…" if len(rests) > 30 else ""))
    if F["fever"]:
        fv = [m for t, m in F["fever"]]
        w(f"\nFever 區間：第 {fv[0]}–{fv[-1]} 小節。技能判定點：第 " + "、".join(str(m) for m in F["skills"]) + " 小節。")
    sp = [(p["measures"][0], p["speed_changes"]) for p in S["phrases"] if p["speed_changes"]]
    if sp:
        w("\n音符速度變化出現在：" + "；".join(f"第 {m} 小節 ×{'、×'.join(str(v) for v in vs)}" for m, vs in sp[:20]) + ("…" if len(sp) > 20 else ""))
        if any(v >= 100 for _, vs in sp for v in vs):
            w("（倍率上千的是『瞬間出現』演出：那段音符幾乎不會從遠處流下來，必須靠記憶或極短的反應時間。）")
    bc = [(p["measures"][0], p["bpm_changes"]) for p in S["phrases"] if p["bpm_changes"]]
    if bc:
        w("\nBPM 變化：" + "；".join(f"第 {m} 小節 → {'、'.join(str(b) for b in bs)}" for m, bs in bc))
    w("")
    # ---- patterns ----
    w("## 配置特徵\n")
    tot = {}
    where = {}
    for p in S["phrases"]:
        for k, v in p["patterns"].items():
            tot[k] = tot.get(k, 0) + v
            where.setdefault(k, []).append((v, p["measures"][0]))
    if tot:
        for k, v in sorted(tot.items(), key=lambda t: -t[1]):
            ms = sorted(where[k], reverse=True)[:8]
            w(f"### {k}：共 {v} 個時間點，分布在 {len(where[k])} 個小節")
            w(f"最集中的小節：" + "、".join(f"第 {m} 小節（{n}）" for n, m in ms) + "。")
            w(PAT_NOTE.get(k, "") + "\n")
    w("### 音符組成")
    w(f"- 單點 {F['tap']}、關鍵 {F['crit']}、Flick {F['flick']}（{'、'.join(f'{d} {n}' for d, n in {'上': F['flick_dir'].get('up', 0), '左': F['flick_dir'].get('left', 0), '右': F['flick_dir'].get('right', 0)}.items() if n)}）、Trace {F['trace']}、長條 {F['slides']}（終點 Flick {F['slide_end_flick']}）")
    w(f"- 和弦（同時兩顆以上）佔時間點的 {F['chord_rate'] * 100:.1f}%，最多同時 {F['max_chord']} 顆，和弦兩端的距離中位數 {F['chord_spread_med']} 軌")
    w(f"- 押著長條同時打其他音符的比例 {F['held_tap_share'] * 100:.1f}%；最多同時 {F['max_concurrent_slides']} 條長條")
    w(f"- 長條長度中位數 {F['slide_len_med']:.2f} 拍，最長 {F['slide_len_max']:.1f} 拍；需要跟著轉向的鋸齒共 {F['slide_zigzag_total']} 次，裝飾性的波浪長條 {F.get('wavy_slides', 0)} 條")
    g = F["grid"]
    tg = sum(g.values())
    w(f"- 節奏格線：落在拍點／半拍的佔 {(g.get('1', 0) + g.get('2', 0)) / tg * 100:.1f}%，16 分 {g.get('4', 0) / tg * 100:.1f}%，3 連音系（12/24 分）{(g.get('3', 0) + g.get('6', 0) + g.get('12', 0) + g.get('24', 0)) / tg * 100:.1f}%，32 分以上 {(g.get('8', 0) + g.get('16', 0) + g.get('32', 0) + g.get('0', 0)) / tg * 100:.1f}%")
    w("")
    # ---- hardest measures ----
    w("## 難點拆解（音符頭密度最高的小節，逐顆列出）\n")
    w("拍數從 1 開始；軌道從左到右 1–12；『@3-5』表示這顆佔第 3 到第 5 軌。\n")
    ph = {str(p["measures"][0]): p for p in S["phrases"]}
    for m, lines in S["transcripts"].items():
        p = ph[m]
        pats = "、".join(f"{k}×{v}" for k, v in sorted(p["patterns"].items(), key=lambda t: -t[1])) or "無特定長串"
        w(f"### 第 {m} 小節（{fmt_sec(p['sec'][0])}）")
        w(f"音符頭 {p['heads']}（每秒 {p['tap_nps']:.2f}），最快間隔 {p['fastest']}；配置：{pats}；押著打 {p['held_taps']}，同時最多 {p['max_slides_at_once']} 條長條。")
        if p.get("follow"):
            best = max(p["follow"], key=p["follow"].get)
            w(f"這一小節的音符最常對上的是{band_name(best)}（{p['follow'][best] * 100:.0f}% 的時間點落在它的音頭 ±30ms 內）。")
        w("```")
        w("\n".join(lines))
        w("```\n")
    # ---- music ----
    w("## 音樂對應\n")
    if M:
        w(f"音檔對齊：譜面 0 秒 = 音檔 {S['music_offset']} 秒" + ("（這首歌的大鼓不在拍點上，偏移量改用全體中位數）" if M.get("offset_fallback") else "（由大鼓與拍點的相位實測）") + "。\n")
        w("| 音樂成分 | 音符頭落在該成分音頭 ±30ms 內 | 對照（整張譜前後錯開 1/32 音符） | 該成分的強音有被寫成音符的比例 |")
        w("|---|---|---|---|")
        for b in ("low", "mid", "high", "harm"):
            w(f"| {band_name(b)} | {M[f'follow_{b}'] * 100:.0f}% | {M[f'baseline_{b}'] * 100:.0f}% | {M.get(f'cover_{b}', 0) * 100:.0f}% |")
        w(f"\n不在任何音頭上的音符頭：{M['follow_none'] * 100:.0f}%。")
        lift = {b: M[f"follow_{b}"] - M[f"baseline_{b}"] for b in ("low", "mid", "high")}
        top = max(lift, key=lift.get)
        if lift[top] >= .15:
            w(f"扣掉對照後，提升最多的是{band_name(top)}（+{lift[top] * 100:.0f} 個百分點），可以視為這張譜主要『追』的聲音。")
        elif lift[top] >= .08:
            w(f"扣掉對照後，提升最多的是{band_name(top)}，但只有 +{lift[top] * 100:.0f} 個百分點：音符確實比隨機更貼音樂，但這首歌的音頭非常密，"
              f"對照組也有 {M[f'baseline_{top}'] * 100:.0f}% 對得上，分不太出音符在追哪一種聲音。")
        else:
            w(f"這首歌的打擊音頭密到幾乎每個 32 分位置都有（對照組也有 {max(M[f'baseline_{b}'] for b in lift) * 100:.0f}% 對得上），"
              "用音頭重合的方法無法判斷音符在追哪一種聲音，這裡不下結論。")
        w("（『旋律／人聲音頭』這一列僅供參考：在全部 165 張有音樂資料的譜裡，它都比對照組還低，表示偵測器抓到的多半是拍與拍之間的雜訊，不是真正的旋律起音。）")
        acc = {k: M.get(f"accent_{k}") for k in ("crit", "flick", "tap", "slide", "trace")}
        if acc["crit"] is not None and acc["tap"] is not None:
            d = acc["crit"] - acc["tap"]
            w(f"關鍵音符所在位置的音樂強度比一般單點{'高' if d > 0 else '低'} {abs(d):.2f} 個標準差；" +
              (f"Flick 則{'高' if acc['flick'] - acc['tap'] > 0 else '低'} {abs(acc['flick'] - acc['tap']):.2f}。" if acc["flick"] is not None else ""))
        if M.get("fever_measures") and M.get("fever_repeat_control") is not None:
            more = M["fever_repeat_vs_median"] > M["fever_repeat_control"]
            w(f"Fever（第 {M['fever_measures'][0]}–{M['fever_measures'][1]} 小節）的和聲與第 {M.get('fever_repeat_at_measure')} 小節附近最相似。"
              f"它和其他段落的重複程度是 +{M['fever_repeat_vs_median']:.3f}，同長度任意段落的中位數是 +{M['fever_repeat_control']:.3f}，"
              + ("Fever 比一般段落更像『會重複出現的段落』（例如副歌）。" if more else "沒有比一般段落更常重複，看不出 Fever 特別放在副歌上。"))
    else:
        w("（這首沒有音樂特徵資料。）")
    w("")
    # ---- pair ----
    if pair:
        PF, PS = pair
        w(f"## 與同曲 {DIFF[PF['difficulty']]} {PF['level']} 的比較\n")
        w("| | 本譜 | " + f"{DIFF[PF['difficulty']]} {PF['level']} |")
        w("|---|---|---|")
        for name, f in [("Combo 數", lambda a: a["total"]), ("Combo 密度", lambda a: a["nps"]), ("2 秒峰值", lambda a: a["peak2"]),
                        ("最長高速串", lambda a: a["stream_long"]), ("大跳數", lambda a: a["jumps"]), ("和弦率", lambda a: a["chord_rate"]),
                        ("Trace", lambda a: a["trace"]), ("Flick", lambda a: a["flick"]), ("長條", lambda a: a["slides"]),
                        ("押著打比例", lambda a: a["held_tap_share"]), ("最多同時長條", lambda a: a["max_concurrent_slides"])]:
            w(f"| {name} | {f(F)} | {f(PF)} |")
        w("")
    # ---- per-measure table ----
    w("## 逐小節資料\n")
    w("動作＝單點＋長條起訖與可見中繼；頭＝單點與長條起點。跟隨欄是該小節音符頭落在 低／中／高／旋律 音頭上的比例。\n")
    w("| 小節 | 時間 | 動作/秒 | 頭/秒 | 單點 | 關鍵 | Flick | Trace | 長條起點 | 押著打 | 同時長條 | 最快 | 配置 | 跟隨 低/中/高/旋 |")
    w("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for p in S["phrases"]:
        fl = sum(p["flick"].values())
        pats = "、".join(f"{k}{v}" for k, v in p["patterns"].items())
        fo = "/".join(f"{p['follow'][b] * 100:.0f}" for b in ("low", "mid", "high", "harm")) if p.get("follow") else ""
        extra = ""
        if p["speed_changes"]:
            extra += " 變速"
        if p["bpm_changes"]:
            extra += " BPM變"
        w(f"| {p['measures'][0]} | {fmt_sec(p['sec'][0])} | {p['action_nps']:.1f} | {p['tap_nps']:.1f} | {p['tap']} | {p['crit']} | {fl} | {p['trace']} | {p['slide_starts']} | {p['held_taps']} | {p['max_slides_at_once']} | {p['fastest'] or ''} | {pats}{extra} | {fo} |")
    name = re.sub(r'[\\/:*?"<>|]', "_", x["title"])
    (out / f"{i:02d}_{x['difficulty']}{x['level']}_{name}.md").write_text("\n".join(L) + "\n", encoding="utf-8")
    return len("\n".join(L))


def main(sel, feats, secs, music, out_dir):
    top = json.load(open(sel))
    F = {(r["music_id"], r["difficulty"]): r for r in map(json.loads, open(feats))}
    S = {(s["music_id"], s["difficulty"]): s for s in json.load(open(secs))}
    M = {(r["music_id"], r["difficulty"]): r for r in map(json.loads, open(music))} if Path(music).is_file() else {}
    out = Path(out_dir); out.mkdir(parents=True, exist_ok=True)
    allF = [F[(x["music_id"], x["difficulty"])] for x in top]
    total = 0
    for i, x in enumerate(top, 1):
        k = (x["music_id"], x["difficulty"])
        other = (x["music_id"], "append" if x["difficulty"] == "master" else "master")
        pair = (F[other], S.get(other)) if other in F else None
        n = write_chart(i, x, F[k], S[k], M.get(k), allF, None, pair, out)
        total += n
        print(f"{i:02d} {x['title']} {n} chars")
    print("total chars", total)


if __name__ == "__main__":
    main(*sys.argv[1:6])
