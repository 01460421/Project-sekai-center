#!/usr/bin/env python3
"""重建 data/hi-vocals.js：聊天頁播歌用的演唱版本表（js/himusic.js 的面板、worker/src/hi-music.js 的比對都讀它）。

為什麼不用 data/karaoke-index.js：那份含日服還沒到台服的版本、沒有歌名，也分不出音檔在哪個目錄。
來源：台服 master（tools/tc_source.py）的 musics／musicVocals／outsideCharacters；日服同三張表補「台服還沒有、日服已公布」的歌與版本，並判斷音檔目錄；
      BPM 取自 data/song-bpm.js（先跑 tools/build-song-bpm.py）。
輸出（純字面值，Worker 端是用 hi-data.js 的 readConst 當文字解析，不執行）：
  HI_OUTSIDE = { 101: 'GUMI', … }                       場外歌手，角色 id = 100 + master 的 id
  HI_VOCALS  = [[歌曲 id, 歌名, 封面素材名（0＝jacket_s_{id 三位}）, BPM（0＝沒有）, 完整版開頭留白秒數,
                 [[音源名, 類型, [演唱角色 id], 上線時間（小時；0＝建檔時已上線）, 1＝音檔只在台服目錄、2＝日服先行], …]], …]
  日服先行（2）：台服沒有這個版本，或台服已公布但還沒到時間而日服已上線；上線時間是日服的。同一首歌裡排在台服版本後面。
  類型：a Another Vocal、s SEKAI ver.、v VIRTUAL SINGER ver.（含原唱）、f 愚人節、i 伴奏、l 演唱會。
已公布、還沒到時間的也會列，但帶上線時間；用的人要自己擋（時間到了不必等重建就會出現）。版本尾端的 0 省略。
內容沒變就不寫檔。重跑：python3 tools/build-hi-vocals.py && python3 tools/stamp-assets.py
"""
import json
import pathlib
import re
import time
import urllib.request

from tc_source import JP, TC, UA, tc_json

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'hi-vocals.js'
TYPE = {'another_vocal': 'a', 'sekai': 's', 'virtual_singer': 'v', 'original_song': 'v', 'april_fool_2022': 'f', 'instrumental': 'i', 'streaming_live': 'l'}
HOUR = 3600000


def dump(v):
    return json.dumps(v, ensure_ascii=False, separators=(',', ':'))


def jp_json(name):
    with urllib.request.urlopen(urllib.request.Request(f'{JP}/{name}.json', headers=UA), timeout=300) as r:
        return json.load(r)


def main():
    musics, vocals = tc_json(f'{TC}/musics.json'), tc_json(f'{TC}/musicVocals.json')
    outside = {100 + c['id']: c['name'] for c in tc_json(f'{TC}/outsideCharacters.json')}
    jp_musics, jp_vocals = jp_json('musics'), jp_json('musicVocals')
    for c in jp_json('outsideCharacters'):
        outside.setdefault(100 + c['id'], c['name'])
    jp = {v.get('assetbundleName') for v in jp_vocals}
    bpm = json.loads(re.search(r'SONG_BPM\s*=\s*(\{.*\})', (ROOT / 'data' / 'song-bpm.js').read_text(encoding='utf-8')).group(1))
    now, by, used = time.time() * 1000, {}, set()
    song, jp_song = {m['id']: m for m in musics}, {m['id']: m for m in jp_musics}
    when = lambda m, v: max((m or {}).get('publishedAt') or 0, v.get('archivePublishedAt') or 0)
    live_tw = {v.get('assetbundleName') for v in vocals if v['musicId'] in song and when(song[v['musicId']], v) <= now}
    seen_tw = {v.get('assetbundleName') for v in vocals if v['musicId'] in song}
    # 日服先行：台服完全沒有的，或台服還沒到時間但日服已經上線的
    ahead = [v for v in jp_vocals if v['musicId'] in jp_song and v.get('assetbundleName') not in live_tw
             and (v.get('assetbundleName') not in seen_tw or when(jp_song[v['musicId']], v) <= now)]
    first = {v['assetbundleName'] for v in ahead if v.get('assetbundleName')}
    order = lambda v: (v['musicId'], v.get('seq') or 0, v['id'])
    for v in sorted((v for v in vocals if v.get('assetbundleName') not in first), key=order) + sorted(ahead, key=order):
        if v.get('assetbundleName'):
            by.setdefault(v['musicId'], []).append(v)
    rows = []
    for m in sorted({**jp_song, **song}.values(), key=lambda m: m['id']):
        vs = []
        for v in by.get(m['id'], []):
            chars = [(100 if c['characterType'] == 'outside_character' else 0) + c['characterId'] for c in sorted(v.get('characters') or [], key=lambda c: c.get('seq') or 0)
                     if c.get('characterType') in ('game_character', 'outside_character')]
            used.update(c for c in chars if c > 100)
            is_jp = v['assetbundleName'] in first
            at = when(jp_song[m['id']] if is_jp else m, v)
            row = [v['assetbundleName'], TYPE.get(v['musicVocalType'], 'l'), chars, -(-at // HOUR) if at > now else 0, 2 if is_jp else 0 if v['assetbundleName'] in jp else 1]
            while row[-1] == 0:
                row.pop()
            vs.append(row)
        if vs:
            jk, fil = m.get('assetbundleName') or '', m.get('fillerSec') or 0
            rows.append([m['id'], m['title'], 0 if jk == f"jacket_s_{m['id']:03d}" else jk, (bpm.get(str(m['id'])) or [0])[0], int(fil) if fil == int(fil) else round(fil, 3), vs])
    av = sum(v[1] == 'a' for r in rows for v in r[5])
    if len(rows) < 600 or av < 500:
        raise SystemExit(f'資料太少，不寫檔（{len(rows)} 首、Another Vocal {av} 個）')
    body = ('export const HI_OUTSIDE = ' + dump({str(k): outside.get(k, '') for k in sorted(used)}) + ';\n'
            + 'export const HI_VOCALS = [\n' + ',\n'.join(dump(r) for r in rows) + '\n];\n')
    head = ('/* 由 tools/build-hi-vocals.py 產生，勿手改。聊天頁播歌用的演唱版本，含日服先行（欄位說明見產生程式）。\n'
            '   [歌曲 id, 歌名, 封面（0＝預設）, BPM, 完整版開頭留白秒, [[音源名, 類型, [角色 id], 上線時間（小時）, 1＝只在台服目錄、2＝日服先行]]] */\n')
    if OUT.exists() and OUT.read_text(encoding='utf-8') == head + body:
        print('hi-vocals.js：沒有變化')
        return
    OUT.write_text(head + body, encoding='utf-8')
    print(f'hi-vocals.js：{len(rows)} 首、{sum(len(r[5]) for r in rows)} 個版本（Another Vocal {av}、日服先行 {sum(len(v) > 4 and v[4] == 2 for r in rows for v in r[5])}），{OUT.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
