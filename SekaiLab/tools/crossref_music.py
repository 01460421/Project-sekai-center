"""Cross-reference master musics/musicDifficulties against music_score bundles in an asset index."""
import json, csv, sys, collections
mdir, idx = sys.argv[1:3]
musics = json.load(open(f"{mdir}/musics.json")); diffs = json.load(open(f"{mdir}/musicDifficulties.json"))
names = {r["name"].split("/assets/android/", 1)[-1] for r in csv.DictReader(open(idx))}
scores = {n.split("/")[-1] for n in names if n.startswith("music/music_score/")}
ids = {m["id"] for m in musics}
have = {i for i in ids if f"{i:04d}_01" in scores}
orphan = sorted(s for s in scores if not s.split("_")[0].isdigit() or int(s.split("_")[0]) not in ids)
print("musics in master:", len(ids), "| with score bundle:", len(have), "| missing:", sorted(ids - have)[:20])
print("score bundles:", len(scores), "| not in master:", len(orphan), orphan[:10])
print("difficulties:", collections.Counter(d["musicDifficulty"] for d in diffs))
print("music fields:", list(musics[0].keys()))
