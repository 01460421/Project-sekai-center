import csv, sys, collections, os
for p in sys.argv[1:]:
    rows=list(csv.DictReader(open(p)))
    ext=collections.Counter(); sz=collections.Counter(); top=collections.Counter(); tsz=collections.Counter()
    for r in rows:
        n=r["name"]
        if n.endswith("/"): continue
        e=os.path.splitext(n)[1].lower() or "(none)"; s=int(r["size"])
        ext[e]+=1; sz[e]+=s
        t="/".join(n.split("/")[:2]); top[t]+=1; tsz[t]+=s
    print("##",os.path.basename(p),"files",sum(ext.values()),"GB",round(sum(sz.values())/1e9,2))
    print("ext:",[(e,c,round(sz[e]/1e6)) for e,c in ext.most_common(10)])
    print("top dirs:",[(t,c,round(tsz[t]/1e9,2)) for t,c in top.most_common(12)])
    print("sample:",[r["name"] for r in rows[:4]])
