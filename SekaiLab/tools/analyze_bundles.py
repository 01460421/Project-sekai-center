"""Stratified remote analysis of a GridlessSekai asset zip.
usage: analyze_bundles.py <zip_url> <index_csv> <out_prefix> [per_category] [max_size]
Reads only sampled entries via HTTP Range; decodes in memory; never writes asset bytes to disk."""
import sys, csv, json, random, collections, os, hashlib
sys.path.insert(0, os.path.dirname(__file__))
from sekai_decode import decode
from remote_fetch import read_member
import UnityPy, warnings
warnings.filterwarnings('ignore')
UnityPy.config.FALLBACK_UNITY_VERSION = '2022.3.21f1'  # bundles strip version; TypeTrees are embedded

url, idx, out = sys.argv[1:4]
per = int(sys.argv[4]) if len(sys.argv) > 4 else 3
maxsz = int(sys.argv[5]) if len(sys.argv) > 5 else 2_000_000

rows = [r for r in csv.DictReader(open(idx)) if not r["name"].endswith("/")]
def cat(n):
    p = n.split("/assets/android/", 1)[-1].split("/")
    return p[0] if len(p) > 1 else "(root)"
groups = collections.defaultdict(list)
for r in rows: groups[cat(r["name"])].append(r)

random.seed(0)
results = []
if True:
    for c in sorted(groups):
        cand = [r for r in groups[c] if int(r["size"]) <= maxsz] or sorted(groups[c], key=lambda r: int(r["size"]))[:1]
        for r in random.sample(cand, min(per, len(cand))):
            rec = {"category": c, "path": r["name"].split("/assets/android/", 1)[-1], "size": int(r["size"])}
            if rec["size"] > 20_000_000:
                rec["status"] = "skipped_too_large"; results.append(rec); continue
            try:
                raw = read_member(url, r); d = decode(raw)
                rec["sha256"] = hashlib.sha256(raw).hexdigest()
                rec["raw_magic"] = raw[:8].hex(); rec["obfuscated"] = raw[:4] == b"\x10\x00\x00\x00"
                rec["decoded_magic"] = d[:8].decode("latin1")
                env = UnityPy.load(d)
                types = collections.Counter(o.type.name for o in env.objects)
                rec["types"] = dict(types)
                rec["unity_version"] = next((f.version_engine for f in env.files.values() if hasattr(f, "version_engine")), None)
                names, scripts = [], set()
                for o in env.objects:
                    if o.type.name in ("TextAsset", "MonoBehaviour", "AssetBundle"):
                        try:
                            data = o.read()
                            nm = getattr(data, "m_Name", None) or getattr(data, "name", None)
                            if nm: names.append(f"{o.type.name}:{nm}")
                            if o.type.name == "MonoBehaviour":
                                s = data.m_Script.read() if data.m_Script else None
                                if s: scripts.add(f"{getattr(s,'m_Namespace','')}.{s.m_ClassName}".strip("."))
                            if o.type.name == "AssetBundle":
                                rec["deps"] = list(getattr(data, "m_Dependencies", []))[:20]
                        except Exception as e:
                            names.append(f"{o.type.name}:<err {type(e).__name__}>")
                rec["named"] = names[:15]; rec["mono_scripts"] = sorted(scripts)
                rec["status"] = "ok"
            except Exception as e:
                rec["status"] = f"error:{type(e).__name__}:{str(e)[:80]}"
            results.append(rec)
            print(rec["category"], rec["path"][-50:], rec["status"], rec.get("types", ""), flush=True)

json.dump(results, open(out + ".json", "w"), ensure_ascii=False, indent=1)
with open(out + ".csv", "w", newline="") as f:
    w = csv.writer(f); w.writerow(["category", "path", "size", "status", "obfuscated", "unity_version", "types", "mono_scripts"])
    for r in results:
        w.writerow([r["category"], r["path"], r["size"], r["status"], r.get("obfuscated"), r.get("unity_version"),
                    json.dumps(r.get("types", {})), ";".join(r.get("mono_scripts", []))])
# category summary
cat_count = collections.Counter(cat(r["name"]) for r in rows)
cat_size = collections.Counter()
for r in rows: cat_size[cat(r["name"])] += int(r["size"])
md = [f"# Bundle analysis: {os.path.basename(out)}", "", f"source: {url}", f"entries: {len(rows)}, sampled: {len(results)}", "",
      "| category | files | MB | sampled object types | MonoScripts |", "|---|---|---|---|---|"]
for c in sorted(cat_count, key=lambda c: -cat_size[c]):
    ts = collections.Counter(); ms = set()
    for r in results:
        if r["category"] == c: ts.update(r.get("types", {})); ms.update(r.get("mono_scripts", []))
    md.append(f"| {c} | {cat_count[c]} | {cat_size[c]/1e6:.0f} | {', '.join(f'{k}:{v}' for k,v in ts.most_common(5))} | {', '.join(sorted(ms))[:120]} |")
open(out + ".md", "w").write("\n".join(md) + "\n")
print("done", len(results))
