#!/usr/bin/env python3
"""重建 data/song-alias.js（歌曲搜尋用的別名、譯名與讀音；js/songsearch.js 載）。

為什麼：曲名幾乎都是日文，沒有日文輸入法的人搜不到（例：搜「lost」找不到ロストワンの号哭）。
這份把每首歌的其他叫法收在一起，搜尋時一起比對；讀音（平假名）在前端即時轉成羅馬拼音，
漢字曲名（号哭、千本桜）也能用羅馬拼音搜。

來源：
  讀音     日服 master musics.json 的 pronunciation（Sekai-World sekai-master-db-diff）
  英文名   英文服 master musics.json 的 title（Sekai-World sekai-master-db-en-diff）＋ sekai-i18n en
  中文譯名 sekai-i18n 的 zh-TW（繁體社群譯名）與 zh-CN（簡體）
  台服曲名 台服 master（tools/tc_source.py：Haruki 為主、缺檔退回 Sekai-World），跟日文原名不同時才收
  社群暱稱 data/aliases.js 的「歌曲中文譯名（社群譯名）」那一條（譯名←原名），加上下面 NICK 手寫的幾條
輸出：export const SONG_ALIAS = { id: '讀音|別名|別名…' }
      第一欄是平假名讀音（可能是空字串）；之後是別名，跟曲名相同或重複的不收。
任一個來源抓不到就略過那個來源（讀音來源抓不到才中止）；內容沒變就不寫檔。
重跑：python3 tools/build-song-alias.py && python3 tools/stamp-assets.py
"""
import json
import pathlib
import re
import sys
import unicodedata
import urllib.request

from tc_source import TC, tc_json

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'song-alias.js'
ALIASES = ROOT / 'data' / 'aliases.js'
SW = 'https://raw.githubusercontent.com/Sekai-World'
JDB = SW + '/sekai-master-db-diff/main'
EDB = SW + '/sekai-master-db-en-diff/main'
I18N = SW + '/sekai-i18n/main'

# 手寫的社群暱稱：{曲目 id: [暱稱, …]}。只放大家真的會這樣叫、而且上面的來源沒有的。
NICK = {
    1: ['TYW'],
}


def get(url):
    req = urllib.request.Request(url, headers={'user-agent': 'project-sekai-center/1.0'})
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.load(r)


def soft(name, fn, default):
    try:
        return fn()
    except Exception as e:
        print(f'{name} 抓取失敗（{e}），略過這個來源')
        return default


def key(t):
    """比對重複用：NFKC、小寫、去空白與常見標點（跟前端 js/songsearch.js 的 norm 同一套規則的簡化版）"""
    t = unicodedata.normalize('NFKC', str(t or '')).lower()
    return re.sub(r'[\s・·\'’"“”!?.,、。:;~〜\-‐–—_()\[\]「」『』【】]', '', t)


def community():
    """data/aliases.js 的「譯名←原名」：回傳 {日文原名: [譯名…]}"""
    out = {}
    try:
        src = ALIASES.read_text(encoding='utf-8')
    except OSError:
        return out
    for m in re.finditer(r"\['歌曲中文譯名[^']*',\s*'[^']*',\s*'[^']*',\s*'([^']*)'\]", src):
        for pair in m.group(1).split('|'):
            if '←' in pair:
                zh, jp = pair.split('←', 1)
                out.setdefault(jp.strip(), []).append(zh.strip())
    return out


def main():
    jm = get(JDB + '/musics.json')
    if not isinstance(jm, list) or len(jm) < 600:
        sys.exit(f'日服 musics 只有 {len(jm) if isinstance(jm, list) else "?"} 筆，來源可能有問題，中止')
    em = soft('英文服 musics', lambda: get(EDB + '/musics.json'), [])
    tm = soft('台服 musics', lambda: tc_json(f'{TC}/musics.json'), [])
    i18n = {l: soft('sekai-i18n ' + l, lambda l=l: get(f'{I18N}/{l}/music_titles.json'), {}) for l in ('zh-TW', 'zh-CN', 'en')}
    comm = community()
    en = {m['id']: m.get('title') or '' for m in em if m.get('id')}
    tw = {m['id']: m.get('title') or '' for m in tm if m.get('id')}

    out = {}
    for m in sorted(jm, key=lambda x: x.get('id') or 0):
        mid = m.get('id')
        if not mid:
            continue
        title = m.get('title') or ''
        kana = (m.get('pronunciation') or '').strip()
        cands = [tw.get(mid), en.get(mid), i18n['en'].get(str(mid)), i18n['zh-TW'].get(str(mid)), i18n['zh-CN'].get(str(mid))]
        cands += comm.get(title, []) + comm.get(tw.get(mid) or '', []) + NICK.get(mid, [])
        seen, alias = {key(title), key(kana), ''}, []
        for a in cands:
            a = re.sub(r'\s+', ' ', str(a or '')).replace('|', '／').strip()
            k = key(a)
            if k in seen:
                continue
            seen.add(k)
            alias.append(a)
        if kana or alias:
            out[str(mid)] = '|'.join([kana.replace('|', '')] + alias)

    if len(out) < 600:
        sys.exit(f'只整理出 {len(out)} 首，比預期少很多，中止（不覆寫舊檔）')
    body = ',\n'.join(json.dumps(k) + ':' + json.dumps(v, ensure_ascii=False) for k, v in out.items())
    text = ('/* 由 tools/build-song-alias.py 產生，勿手改。歌曲搜尋用的讀音與別名（js/songsearch.js 載；歌曲清單、封面選歌、摸魚表共用）。\n'
            '   SONG_ALIAS[曲目 id] = \'讀音（平假名，拿來算羅馬拼音）|別名|別名…\'；別名：台服曲名、英文名、中文譯名（繁／簡）、社群暱稱。 */\n'
            'export const SONG_ALIAS = {\n' + body + '\n};\n')
    if OUT.is_file() and OUT.read_text(encoding='utf-8') == text:
        print(f'data/song-alias.js 沒有變動（{len(out)} 首）')
        return
    OUT.write_text(text, encoding='utf-8')
    print(f'寫入 data/song-alias.js：{len(out)} 首，{len(text.encode("utf-8")) // 1024} KB')


if __name__ == '__main__':
    main()
