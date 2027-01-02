import csv, sys, random, collections, os
from remotezip import RemoteZip
url, idx, outdir, n = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
os.makedirs(outdir, exist_ok=True)
rows=[r for r in csv.DictReader(open(idx)) if not r["name"].endswith("/") and 200<int(r["size"])<300_000]
random.seed(1); pick=random.sample(rows,n)
magics=collections.Counter()
import UnityPy
with RemoteZip(url) as z:
    for r in pick:
        b=z.read(r["name"]); m=b[:8]
        kind="UnityFS" if b.startswith(b"UnityFS") else "SQLite" if b.startswith(b"SQLite") else "ELF" if b.startswith(b"\x7fELF") else "JSON?" if b[:1] in b"{[" else "other:"+m.hex()
        info=""
        if kind=="UnityFS":
            try:
                env=UnityPy.load(b); t=collections.Counter(o.type.name for o in env.objects); info=dict(t.most_common(4))
            except Exception as e: info="ERR "+str(e)[:60]
        magics[kind]+=1
        print(kind, r["name"].split("/assets/android/")[-1][:60], r["size"], info)
print(magics)
