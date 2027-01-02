"""Inspect a music_score bundle: list TextAssets and show the head of each chart (decoded in memory)."""
import sys, csv
sys.path.insert(0, __import__("os").path.dirname(__file__))
from sekai_decode import decode
from remote_fetch import read_member
import UnityPy, warnings; warnings.filterwarnings("ignore"); UnityPy.config.FALLBACK_UNITY_VERSION = "2022.3.21f1"
url, idx, suffix = sys.argv[1:4]
r = [r for r in csv.DictReader(open(idx)) if r["name"].endswith(suffix)][0]
env = UnityPy.load(decode(read_member(url, r)))
for o in env.objects:
    if o.type.name == "TextAsset":
        t = o.read(); b = t.m_Script if isinstance(t.m_Script, bytes) else t.m_Script.encode("utf-8", "surrogateescape")
        lines = b.decode("utf-8", "replace").splitlines()
        print(f"--- {t.m_Name}: {len(b)} bytes, {len(lines)} lines; head:")
        print("\n".join(l[:100] for l in lines[:14]))
