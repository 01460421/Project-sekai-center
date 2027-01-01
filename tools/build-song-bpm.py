#!/usr/bin/env python3
"""重建 data/song-bpm.js(歌曲頁詳情用的 BPM)。

來源:社長 bot(t-wy)的公開資料庫 game-public-data/pjsk/song_bpm.json —
      遊戲內譜面製作功能用的 BPM 段落(每首 [{bpm, time, beats}, …]),691 首,曲目 id 同日服 master。
      歌長:同一資料庫的 song_duration_tc.json(台服預設音源);台服沒有的歌用 song_duration_jp.json。
輸出:export const SONG_BPM = { id: [主BPM, 最低, 最高, 歌長秒, 變速順序?] }(來源沒有 BPM 的歌主BPM 為 0,只有歌長)
      主BPM = 各段落依持續秒數加總後最長的那個;最低／最高不含 4 拍以下的過門段(time 差 < 1 秒的段落)。
      單一 BPM 的歌三個值相同。體積 ~10 KB,歌曲詳情打開時才載入。
內容沒變就不寫檔。重跑:python3 tools/build-song-bpm.py && python3 tools/stamp-assets.py
"""
import json
import pathlib
import re
import sys
import urllib.request

SRC = 'https://raw.githubusercontent.com/t-wy/game-public-data/main/pjsk/song_bpm.json'
DUR = 'https://raw.githubusercontent.com/t-wy/game-public-data/main/pjsk/song_duration_tc.json'   # 台服預設音源的歌長(秒)
DUR_JP = DUR.replace('_tc.json', '_jp.json')   # 日服的歌長:台服還沒有的歌用這份
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'song-bpm.js'


def get(url):
    req = urllib.request.Request(url, headers={'user-agent': 'project-sekai-center/1.0'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def summarize(segs, total=0):
    """total：歌長（秒）。最後一段算到歌曲結尾；沒有歌長才用開始後 30 秒。"""
    segs = sorted((s for s in segs if s.get('bpm')), key=lambda s: float(s.get('time') or 0))
    if not segs:
        return None
    fmt = lambda v: int(v) if float(v).is_integer() else v
    last = float(segs[-1].get('time') or 0)
    end = total if total > last else last + 30.0
    dur = {}
    for i, s in enumerate(segs):
        t0 = float(s.get('time') or 0)
        t1 = float(segs[i + 1]['time']) if i + 1 < len(segs) else end
        b = round(float(s['bpm']), 2)
        dur[b] = dur.get(b, 0) + max(0.0, t1 - t0)
    main = max(dur.items(), key=lambda kv: kv[1])[0]
    # 只有一瞬間的變速(小於 1 秒)不算進範圍,否則過門一個 400 就把範圍撐爆
    steady = [b for b, d in dur.items() if d >= 1.0] or [main]
    # 變速順序（歌曲詳情的「BPM 變化」）：照時間排，1 秒以下的過門不算，連續同 BPM 併成一段；只有一個 BPM 時不放
    seq = []
    for i, s in enumerate(segs):
        t0 = float(s.get('time') or 0)
        t1 = float(segs[i + 1]['time']) if i + 1 < len(segs) else end
        b = fmt(round(float(s['bpm']), 2))
        if t1 - t0 >= 1.0 and (not seq or seq[-1] != b):
            seq.append(b)
    out = [fmt(main), fmt(min(steady)), fmt(max(steady))]
    return out, (seq[:12] if len(seq) > 1 else None)


def main():
    d = get(SRC)
    rows = d['data'] if isinstance(d, dict) else d
    old = {}                             # 上一版檔案裡的歌長:來源抓不到時沿用,不能整批寫成 0
    try:
        o = json.loads(OUT.read_text(encoding='utf-8').split('export const SONG_BPM = ', 1)[1].rstrip().rstrip(';'))
        old = {k: v[3] for k, v in o.items() if len(v) > 3 and v[3]}
    except Exception:
        pass
    dur = {}
    for url in (DUR_JP, DUR):            # 台服有值的蓋過日服
        try:
            dur.update({k: v for k, v in get(url)['data'].items() if v})
        except Exception as e:
            print(f'歌長抓取失敗({url.rsplit("/", 1)[1]}:{e}),沿用上一版的歌長')
            dur = {**old, **dur} if url == DUR_JP else {**dur, **old}
    out = {}
    for row in rows:
        mid = row.get('id')
        r = summarize(row.get('bpm') or [], float(dur.get(str(mid)) or 0))
        if mid is not None and r:
            s, seq = r
            out[mid] = s + [int(round(float(dur.get(str(mid), 0))))] + ([seq] if seq else [])
    for k, v in dur.items():             # 只有歌長沒有 BPM 的(台服獨佔曲、來源還沒收錄 BPM 的日服曲):主BPM 0
        if int(k) not in out and v:
            out[int(k)] = [0, 0, 0, int(round(float(v)))]
    if len(out) < 300:
        sys.exit(f'BPM 資料只有 {len(out)} 首,來源可能有問題,中止')
    body = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    text = ('// 歌曲 BPM(由 tools/build-song-bpm.py 產生,勿手改)。\n'
            '// 來源:社長 bot(t-wy)game-public-data/pjsk/song_bpm.json(遊戲內譜面製作功能的 BPM 段落)\n'
            '// SONG_BPM[id] = [主BPM, 最低, 最高, 歌長秒(台服預設音源,台服沒有的歌用日服), 變速順序(有變速才有,最多 12 段)];曲目 id 同日服 master;來源沒有 BPM 的歌主BPM 為 0。\n'
            f'export const SONG_BPM = {body};\n')
    if OUT.exists() and OUT.read_text(encoding='utf-8') == text:
        print(f'內容無變化,不更新 {OUT.name}({len(out)} 首)')
        return
    OUT.write_text(text, encoding='utf-8')
    print(f'寫入 {OUT.name}:{len(out)} 首,{OUT.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
