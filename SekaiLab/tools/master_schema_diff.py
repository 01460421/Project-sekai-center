"""Diff two schema JSONs produced by master_schema.py. usage: master_schema_diff.py <old.json> <new.json> <out.md>"""
import json, sys
o, n = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])); out = sys.argv[3]
added = sorted(n.keys() - o.keys()); removed = sorted(o.keys() - n.keys())
md = ["# Master data schema diff 2.8.0 → 6.8.1", "", f"- tables: {len(o)} → {len(n)}; added {len(added)}, removed {len(removed)}", ""]
pre = {}
for t in added: pre.setdefault(t.split("_")[0][:8], 0)
groups = {}
for t in added:
    import re; g = re.match(r"[a-z]+", t).group(0); groups.setdefault(g, []).append(t)
md += ["## Added tables by prefix", ""] + [f"- **{g}** ({len(v)}): {', '.join(v)}" for g, v in sorted(groups.items(), key=lambda kv: -len(kv[1]))]
md += ["", "## Removed tables", "", ", ".join(removed) or "(none)", "", "## Field changes in common tables", "", "| table | rows old→new | added fields | removed fields |", "|---|---|---|---|"]
for t in sorted(o.keys() & n.keys()):
    fo, fn = set(o[t].get("fields", {})), set(n[t].get("fields", {}))
    if fo != fn or o[t].get("rows") != n[t].get("rows"):
        a, r = sorted(fn - fo), sorted(fo - fn)
        if a or r: md.append(f"| {t} | {o[t].get('rows')}→{n[t].get('rows')} | {', '.join(a)} | {', '.join(r)} |")
open(out, "w").write("\n".join(md) + "\n")
print(f"tables {len(o)}->{len(n)} added {len(added)} removed {len(removed)}")
