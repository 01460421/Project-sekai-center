"""Path/content diff between two asset indexes (from remote_zip_index.py).
Content equality uses the zip CRC32 + size (SHA-256 would need a full download; see UNKNOWN.md).
usage: version_diff.py <old.csv> <new.csv> <out_prefix>"""
import csv, sys, json, collections
old_p, new_p, out = sys.argv[1:4]
def load(p):
    d = {}
    for r in csv.DictReader(open(p)):
        if r["name"].endswith("/"): continue
        d[r["name"].split("/assets/android/", 1)[-1]] = (int(r["size"]), r["crc"])
    return d
def cat(p): return p.split("/")[0] if "/" in p else "(root)"
o, n = load(old_p), load(new_p)
added, removed = n.keys() - o.keys(), o.keys() - n.keys()
common = o.keys() & n.keys()
same = {p for p in common if o[p] == n[p]}
changed = common - same
stats = collections.defaultdict(lambda: collections.Counter())
for p in added: stats[cat(p)]["added"] += 1; stats[cat(p)]["added_bytes"] += n[p][0]
for p in removed: stats[cat(p)]["removed"] += 1
for p in same: stats[cat(p)]["unchanged"] += 1
for p in changed: stats[cat(p)]["changed"] += 1
summary = {"old_files": len(o), "new_files": len(n), "added": len(added), "removed": len(removed),
           "unchanged": len(same), "changed": len(changed),
           "by_category": {c: dict(v) for c, v in sorted(stats.items())}}
json.dump(summary, open(out + ".json", "w"), indent=1)
with open(out + ".csv", "w", newline="") as f:
    w = csv.writer(f); w.writerow(["status", "path", "old_size", "new_size"])
    for s, ps in (("added", added), ("removed", removed), ("changed", changed)):
        for p in sorted(ps): w.writerow([s, p, o.get(p, ("",))[0], n.get(p, ("",))[0]])
md = ["# Version diff: 2.8.0 → 6.8.1 (Android, base pack)", "",
      f"- old files: {len(o)}, new files: {len(n)}",
      f"- added: {len(added)}, removed: {len(removed)}, changed (size/CRC): {len(changed)}, unchanged: {len(same)}", "",
      "Content equality = zip CRC32 + size. 6.8.1 Base does not include 3D/MV/voice packs, so 'removed' includes files moved to other 6.8.1 packs.", "",
      "| category | added | removed | changed | unchanged |", "|---|---|---|---|---|"]
for c, v in sorted(stats.items(), key=lambda kv: -(kv[1]["added"] + kv[1]["removed"] + kv[1]["changed"])):
    md.append(f"| {c} | {v['added']} | {v['removed']} | {v['changed']} | {v['unchanged']} |")
open(out + ".md", "w").write("\n".join(md) + "\n")
print(json.dumps({k: v for k, v in summary.items() if k != "by_category"}))
