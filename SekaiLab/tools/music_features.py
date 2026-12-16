"""Extract music-analysis features for every song that has a Master/Append chart.

usage: music_features.py <index_csv> <zip_url> <master_dir> <out_dir> [workers=6]

Per song: pick a vocal version from master musicVocals (non-instrumental first) whose bundle is in the
asset pack, fetch music/long/<abn> by HTTP Range, take the HCA stream out of the ACB (the archive's HCA
is unencrypted: ciph=0), decode with ffmpeg to 22050 Hz mono, and keep only features (no audio is stored):
  onset envelopes and onset times for: low band (kick/bass), mid band (snare/vocal body),
  high band (hats/cymbals) of the percussive part, and the harmonic part (melody/vocal note starts);
  beats and tempo, RMS loudness curve, coarse chroma (for repeated sections such as the chorus).
Times are seconds of the audio file; chart time t corresponds to audio time t + musics.fillerSec.
"""
import csv
import json
import subprocess
import sys
import traceback
import warnings
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import numpy as np

SR, HOP = 22050, 256
BANDS = {"low": (20, 150), "mid": (150, 2000), "high": (5000, 11000)}


def pick_bundles(index_csv, master_dir):
    idx = {r["name"].split("/music/long/")[1]: r for r in csv.DictReader(open(index_csv)) if "/music/long/" in r["name"]}
    master = Path(master_dir)
    diffs = json.loads((master / "musicDifficulties.json").read_text())
    want = sorted({d["musicId"] for d in diffs if d["musicDifficulty"] in ("master", "append")})
    vocals = sorted(json.loads((master / "musicVocals.json").read_text()), key=lambda v: (v["musicId"], v["seq"]))
    filler = {m["id"]: m.get("fillerSec") or 0.0 for m in json.loads((master / "musics.json").read_text())}
    jobs = []
    for mid in want:
        cands = [v for v in vocals if v["musicId"] == mid and v["assetbundleName"] in idx]
        cands.sort(key=lambda v: v["musicVocalType"] == "instrumental")
        if cands:
            v = cands[0]
            jobs.append({"music_id": mid, "abn": v["assetbundleName"], "vocal_type": v["musicVocalType"],
                         "filler": filler.get(mid, 0.0), "row": idx[v["assetbundleName"]]})
    return jobs


def hca_from_bundle(data):
    sys.path.insert(0, str(Path(__file__).parent))
    from sekai_decode import decode
    import UnityPy
    UnityPy.config.FALLBACK_UNITY_VERSION = "2022.3.21f1"
    env = UnityPy.load(decode(data))
    raw = next(o.read().m_Script for o in env.objects if o.type.name == "TextAsset")
    raw = raw.encode("utf-8", "surrogateescape") if isinstance(raw, str) else bytes(raw)
    i = raw.find(b"HCA\x00")
    if i < 0:
        raise ValueError("no HCA stream in ACB")
    j = raw.find(b"ciph", i, i + 256)
    if j >= 0 and int.from_bytes(raw[j + 4:j + 6], "big") != 0:
        raise ValueError("HCA stream is encrypted; not decoded")   # never bypass encryption
    return raw[i:]


def decode_pcm(hca):
    p = subprocess.run(["ffmpeg", "-v", "error", "-f", "hca", "-i", "pipe:0", "-ac", "1", "-ar", str(SR), "-f", "f32le", "pipe:1"],
                       input=hca, capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype=np.float32)


def features(y):
    import librosa
    S = np.abs(librosa.stft(y, n_fft=2048, hop_length=HOP))
    H, P = librosa.decompose.hpss(S, margin=2.0)
    freqs = librosa.fft_frequencies(sr=SR, n_fft=2048)
    out = {}
    for name, (lo, hi) in BANDS.items():
        sel = (freqs >= lo) & (freqs < hi)
        env = librosa.onset.onset_strength(S=librosa.amplitude_to_db(P[sel] + 1e-9), sr=SR, hop_length=HOP)
        out[f"env_{name}"] = env.astype(np.float16)
        out[f"on_{name}"] = librosa.onset.onset_detect(onset_envelope=env, sr=SR, hop_length=HOP, units="time").astype(np.float32)
    henv = librosa.onset.onset_strength(S=librosa.amplitude_to_db(H + 1e-9), sr=SR, hop_length=HOP)
    out["env_harm"] = henv.astype(np.float16)
    out["on_harm"] = librosa.onset.onset_detect(onset_envelope=henv, sr=SR, hop_length=HOP, units="time").astype(np.float32)
    full = librosa.onset.onset_strength(S=librosa.amplitude_to_db(S + 1e-9), sr=SR, hop_length=HOP)
    out["env_all"] = full.astype(np.float16)
    out["on_all"] = librosa.onset.onset_detect(onset_envelope=full, sr=SR, hop_length=HOP, units="time").astype(np.float32)
    tempo, beats = librosa.beat.beat_track(onset_envelope=full, sr=SR, hop_length=HOP, units="time")
    out["tempo"] = np.float32(np.atleast_1d(tempo)[0]); out["beats"] = beats.astype(np.float32)
    out["rms"] = librosa.feature.rms(S=S, hop_length=HOP)[0].astype(np.float16)
    out["chroma"] = librosa.feature.chroma_stft(S=S ** 2, sr=SR, hop_length=HOP)[:, ::8].astype(np.float16)  # ~93 ms frames
    out["dur"] = np.float32(len(y) / SR)
    return out


def work(job, url, out_dir):
    warnings.filterwarnings("ignore")
    sys.path.insert(0, str(Path(__file__).parent))
    from remote_fetch import read_member
    dst = Path(out_dir) / f"{job['music_id']:04d}.npz"
    if dst.exists():
        return job["music_id"], "cached"
    try:
        f = features(decode_pcm(hca_from_bundle(read_member(url, job["row"]))))
        np.savez_compressed(dst, sr=SR, hop=HOP, filler=np.float32(job["filler"]), abn=job["abn"], vocal_type=job["vocal_type"], **f)
        return job["music_id"], f"ok {float(f['dur']):.1f}s tempo {float(f['tempo']):.1f}"
    except Exception as e:
        return job["music_id"], "ERR " + "".join(traceback.format_exception_only(e)).strip()


def main(index_csv, url, master_dir, out_dir, workers="6"):
    Path(out_dir).mkdir(parents=True, exist_ok=True)
    jobs = pick_bundles(index_csv, master_dir)
    print("songs", len(jobs), flush=True)
    done = 0
    with ProcessPoolExecutor(int(workers)) as ex:
        futs = [ex.submit(work, j, url, out_dir) for j in jobs]
        for f in as_completed(futs):
            mid, msg = f.result(); done += 1
            print(f"[{done}/{len(jobs)}] {mid} {msg}", flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:6])
