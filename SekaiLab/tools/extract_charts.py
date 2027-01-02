"""Extract SUS charts from all music_score bundles of a remote asset zip.
usage: extract_charts.py <zip_url> <index_csv> <out_dir>"""
import sys, os, csv, json
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(__file__))
from sekai_decode import decode
from remote_fetch import read_member
import UnityPy, warnings; warnings.filterwarnings("ignore"); UnityPy.config.FALLBACK_UNITY_VERSION = "2022.3.21f1"
url, idx, out = sys.argv[1:4]
rows = [r for r in csv.DictReader(open(idx)) if "/music/music_score/" in r["name"]]
def work(r):
    bname = r["name"].rsplit("/", 1)[-1]; d = os.path.join(out, bname); got = []
    if os.path.isdir(d) and os.listdir(d): return bname, sorted(os.listdir(d)), None
    try:
        env = UnityPy.load(decode(read_member(url, r)))
        os.makedirs(d, exist_ok=True)
        for o in env.objects:
            if o.type.name == "TextAsset":
                t = o.read(); b = t.m_Script if isinstance(t.m_Script, bytes) else t.m_Script.encode("utf-8", "surrogateescape")
                open(os.path.join(d, t.m_Name + ".sus"), "wb").write(b); got.append(t.m_Name)
        return bname, sorted(got), None
    except Exception as e:
        return bname, got, f"{type(e).__name__}: {e}"
res = {}
with ThreadPoolExecutor(8) as ex:
    for i, (b, g, err) in enumerate(ex.map(work, rows)):
        res[b] = {"charts": g, "error": err}
        if err: print("ERR", b, err, flush=True)
json.dump(res, open(os.path.join(out, "_manifest.json"), "w"), indent=1)
print("bundles", len(res), "errors", sum(1 for v in res.values() if v["error"]), "charts", sum(len(v["charts"]) for v in res.values()))
