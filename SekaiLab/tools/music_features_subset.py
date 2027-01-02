"""Run music_features for a subset of songs: music_features_subset.py <top50.json> <index_csv> <zip_url> <master_dir> <out_dir> [workers]"""
import json, sys
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import music_features as mf

def main(sel, index_csv, url, master_dir, out_dir, workers="6"):
    want = {x["music_id"] for x in json.load(open(sel))}
    jobs = [j for j in mf.pick_bundles(index_csv, master_dir) if j["music_id"] in want]
    print("songs", len(jobs), flush=True)
    with ProcessPoolExecutor(int(workers)) as ex:
        for i, f in enumerate(as_completed([ex.submit(mf.work, j, url, out_dir) for j in jobs]), 1):
            mid, msg = f.result(); print(f"[{i}/{len(jobs)}] {mid} {msg}", flush=True)

if __name__ == "__main__":
    main(*sys.argv[1:7])
