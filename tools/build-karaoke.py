#!/usr/bin/env python3
"""重建 data/karaoke-index.js：練歌房（js/karaoke.js）用的演唱版本與 MV 清單。

為什麼要預先整理：musicVocals.json 原檔 1.2 MB，練歌房只要「每首歌有哪些演唱版本」；
哪些歌有 MV 也要先知道，不然每選一首就要對素材站多問兩次。
  - VOC：{ 歌曲 id: [[音檔名, 類型, 版本名, [角色 id…]], …] }，台服 master 為主、日服補台服沒有的版本。
    類型：o 原曲、v 虛擬歌手、s SEKAI、a 另一位歌手、i 伴奏（Inst.）、l 連線演唱會、f 愚人節。
  - MV_O：有「原版 MV」的歌曲 id（素材站 live/2dmode/original_mv/）
  - MV_S：有「2D MV」的歌曲 id（素材站 live/2dmode/sekai_mv/）
MV 影片沒有聲音、長度跟 music/long 的遊戲版音檔一樣，練歌房從 0 秒開始同步播。
內容沒變就不寫檔。GitHub 的 ep-songs-refresh 每天跑一次。重跑：python3 tools/build-karaoke.py && python3 tools/stamp-assets.py
"""
import datetime
import json
import pathlib
import re
import urllib.request

from tc_source import TC, tc_json

JDB = 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main'
S3 = 'https://storage.sekai.best/sekai-jp-assets/'
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'karaoke-index.js'
UA = {'user-agent': 'pjsk-center-build/1.0 (+https://project-sekai-center.com)'}
TYPE = {'original_song': 'o', 'virtual_singer': 'v', 'sekai': 's', 'another_vocal': 'a', 'instrumental': 'i',
        'streaming_live': 'l', 'april_fool_2022': 'f'}


def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()


def mv_ids(prefix):
    """素材站是 S3 相容的：用 list-type=2＋delimiter 列出 live/2dmode/<種類>/ 底下的資料夾（每首一個，名稱是 4 位數歌曲 id）"""
    ids, token = set(), None
    for _ in range(20):
        url = S3 + '?list-type=2&delimiter=/&max-keys=1000&prefix=' + prefix + ('&continuation-token=' + urllib.request.quote(token) if token else '')
        x = get(url).decode('utf-8')
        ids |= {int(m) for m in re.findall(r'<Prefix>' + re.escape(prefix) + r'(\d+)/</Prefix>', x)}
        m = re.search(r'<NextContinuationToken>([^<]+)</NextContinuationToken>', x)
        if not m:
            break
        token = m.group(1)
    return sorted(ids)


def vocals():
    out = {}
    def add(lst):
        for v in sorted(lst, key=lambda v: (v.get('musicId', 0), v.get('seq', 0), v.get('id', 0))):
            abn = v.get('assetbundleName')
            if not abn:
                continue
            rows = out.setdefault(v['musicId'], [])
            if any(r[0] == abn for r in rows):
                continue
            chars = [c['characterId'] for c in (v.get('characters') or []) if c.get('characterType') == 'game_character']
            rows.append([abn, TYPE.get(v.get('musicVocalType'), 'x'), v.get('caption') or '', chars])
    try:
        add(tc_json(TC + '/musicVocals.json'))
    except Exception as e:   # 台服來源掛了就只用日服
        print('台服 musicVocals 讀不到：', e)
    add(json.loads(get(JDB + '/musicVocals.json')))
    return out


def main():
    voc = vocals()
    mo, ms = mv_ids('live/2dmode/original_mv/'), mv_ids('live/2dmode/sekai_mv/')
    if len(voc) < 300 or len(mo) < 50 or len(ms) < 100:
        raise SystemExit(f'資料太少，不寫檔（VOC {len(voc)}、MV_O {len(mo)}、MV_S {len(ms)}）')
    body = ('export const VOC = {\n' + ',\n'.join(f'{k}:{json.dumps(v, ensure_ascii=False, separators=(",", ":"))}' for k, v in sorted(voc.items())) + '\n};\n'
            + 'export const MV_O = ' + json.dumps(mo, separators=(',', ':')) + ';\n'
            + 'export const MV_S = ' + json.dumps(ms, separators=(',', ':')) + ';\n')
    head = ('/* 由 tools/build-karaoke.py 產生，勿手改。練歌房（js/karaoke.js）的演唱版本與 MV 清單。\n'
            '   VOC：{ 歌曲 id: [[音檔名, 類型, 版本名, [角色 id]]] }（o 原曲 v 虛擬歌手 s SEKAI a 另一位歌手 i 伴奏 l 連線演唱會 f 愚人節）；\n'
            '   MV_O／MV_S：有原版 MV／2D MV 的歌曲 id。 */\n')
    old = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
    if old and old.split('export const BUILT')[0] == head + body:
        print('karaoke-index.js：沒有變化')
        return
    OUT.write_text(head + body + "export const BUILT = '" + datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%MZ') + "';\n", encoding='utf-8')
    print(f'karaoke-index.js：{len(voc)} 首、{sum(len(v) for v in voc.values())} 個版本、原版 MV {len(mo)}、2D MV {len(ms)}')


if __name__ == '__main__':
    main()
