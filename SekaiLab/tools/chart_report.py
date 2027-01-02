"""Chart metadata for all extracted SUS + cross-version comparison.
usage: chart_report.py <charts_old> <charts_new> <master_dir> <out_prefix>"""
import sys, os, json, csv, hashlib, collections
sys.path.insert(0, os.path.dirname(__file__))
from sus import parse, combo_count, duration_sec, PLAY_LANES
old, new, mdir, out = sys.argv[1:5]
master = {(d["musicId"], d["musicDifficulty"]): d for d in json.load(open(f"{mdir}/musicDifficulties.json"))}
titles = {m["id"]: m["title"] for m in json.load(open(f"{mdir}/musics.json"))}
def scan(root):
    res = {}
    for d in sorted(os.listdir(root)):
        p = os.path.join(root, d)
        if not os.path.isdir(p): continue
        for fn in sorted(os.listdir(p)):
            if not fn.endswith(".sus"): continue
            raw = open(os.path.join(p, fn), "rb").read()
            c = parse(raw.decode("utf-8", "replace"))
            res[(d, fn[:-4])] = {"sha256": hashlib.sha256(raw).hexdigest(), "combo": combo_count(c),
                "slides": len(c.slides), "guides": len(c.guides), "bpm_changes": len(c.bpms),
                "bpm_first": c.bpms[0][1] if c.bpms else None, "duration_sec": duration_sec(c)}
    return res
O, N = scan(old), scan(new)
rows = []; stat = collections.Counter()
for key in sorted(N.keys() | O.keys()):
    d, diff = key; mid = int(d[:4]) if d[:4].isdigit() else None
    m = master.get((mid, diff)) if mid else None
    n, o = N.get(key), O.get(key)
    status = "only_new" if not o else "only_old" if not n else ("identical" if n["sha256"] == o["sha256"] else "modified")
    stat[status] += 1
    r = n or o
    ok = (m is not None and n is not None and n["combo"] == m["totalNoteCount"])
    if m and n: stat["combo_match" if ok else "combo_mismatch"] += 1
    rows.append({"bundle": d, "difficulty": diff, "title": titles.get(mid, ""), "status_280_to_681": status,
        "playLevel": m and m.get("playLevel"), "master_totalNoteCount": m and m.get("totalNoteCount"),
        "parsed_combo": r["combo"], "combo_ok": ok, "slides": r["slides"], "guides": r["guides"],
        "bpm": r["bpm_first"], "bpm_changes": r["bpm_changes"], "duration_sec": r["duration_sec"]})
with open(out + ".csv", "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
json.dump({"summary": dict(stat), "rows": rows}, open(out + ".json", "w"), ensure_ascii=False, indent=1)
md = ["# Chart report (SUS)", "", f"- 2.8.0 charts: {len(O)}, 6.8.1 charts: {len(N)}"]
md += [f"- {k}: {v}" for k, v in sorted(stat.items())]
mods = [r for r in rows if r["status_280_to_681"] == "modified"][:30]
md += ["", "## Modified between versions (first 30)", "", "| bundle | diff | title |", "|---|---|---|"]
md += [f"| {r['bundle']} | {r['difficulty']} | {r['title']} |" for r in mods]
open(out + ".md", "w", encoding="utf-8").write("\n".join(md) + "\n")
print(dict(stat))
