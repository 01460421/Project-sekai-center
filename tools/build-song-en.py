#!/usr/bin/env python3
"""重建 data/song-en.js：英文介面在曲名旁邊加的「官方英文名」或「羅馬拼音」（js/pg-songs.js 在英文介面才載）。

規則（每首歌只給一個）：
  1. 英文服 master（Sekai-World sekai-master-db-en-diff 的 musics.json）有這首、而且英文名跟日文原名不同 → 官方英文名
  2. 英文服還沒有、曲名含假名或漢字 → 讀音（data/song-alias.js 第一欄的平假名）轉成平文式羅馬拼音，前面加 "~" 表示「不是官方名」
  3. 其他（曲名本來就是英文字母，或沒有讀音）→ 不收
輸出：export const SONG_EN = { id: '官方英文名' | '~romaji' }
英文服 master 抓不到就整個不寫（保留上一版）；內容沒變就不寫檔。
重跑：python3 tools/build-song-en.py && python3 tools/stamp-assets.py
"""
import json
import pathlib
import re
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'song-en.js'
EN_URL = 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-en-diff/main/musics.json'
JA = re.compile(r'[぀-ヿ㐀-鿿]')

# ---- 平假名 → 羅馬拼音（規則同 js/songsearch.js 的 romaji，平文式為主） ----
ROM = {}
for c, row in {'': 'あいうえお', 'k': 'かきくけこ', 's': 'さしすせそ', 't': 'たちつてと', 'n': 'なにぬねの', 'h': 'はひふへほ', 'm': 'まみむめも',
               'y': 'や ゆ よ', 'r': 'らりるれろ', 'w': 'わゐ ゑを', 'g': 'がぎぐげご', 'z': 'ざじずぜぞ', 'd': 'だぢづでど', 'b': 'ばびぶべぼ',
               'p': 'ぱぴぷぺぽ'}.items():
    for i, k in enumerate(row):
        if k != ' ':
            ROM[k] = c + 'aiueo'[i]
ROM.update({'し': 'shi', 'ち': 'chi', 'つ': 'tsu', 'ふ': 'fu', 'じ': 'ji', 'ぢ': 'ji', 'づ': 'zu', 'ゐ': 'i', 'ゑ': 'e', 'を': 'o', 'ん': 'n',
            'ゔ': 'vu', 'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o', 'ゎ': 'wa'})


def romaji(kana):
    s = ''.join(chr(ord(ch) - 0x60) if 'ァ' <= ch <= 'ヶ' else ch for ch in kana)
    out, dbl = '', False
    for ch in s:
        if ch == 'っ':
            dbl = True
            continue
        if ch == 'ー':
            m = re.search(r'[aeiou]$', out)
            if m:
                out += m.group(0)
            continue
        if ch in 'ゃゅょ':
            v = 'auo'['ゃゅょ'.index(ch)]
            if re.search(r'(sh|ch|j)i$', out):
                out = out[:-1] + v
            elif out.endswith('i'):
                out = out[:-1] + 'y' + v
            else:
                out += 'y' + v
            continue
        if ch in 'ぁぃぅぇぉ' and re.search(r'[^aeiou][aeiou]$', out):
            out = out[:-1] + ROM[ch]
            continue
        r = ROM.get(ch)
        if r is None:
            r = ch if re.match(r'[a-z0-9 ]', ch) else ''
        if dbl and re.match(r'[a-z]', r):
            out += 't' if r[0] == 'c' else r[0]
        dbl = False
        out += r
    return out


def main():
    try:
        req = urllib.request.Request(EN_URL, headers={'user-agent': 'sekai-center-build'})
        en = json.loads(urllib.request.urlopen(req, timeout=60).read().decode('utf-8'))
    except Exception as e:  # noqa: BLE001
        print('英文服 master 抓不到，保留上一版：', e)
        return 0
    en_t = {int(m['id']): (m.get('title') or '').strip() for m in en if m.get('id')}
    idx = (ROOT / 'data' / 'songs-index.js').read_text(encoding='utf-8')
    songs = [(int(m.group(1)), json.loads(m.group(2))) for m in re.finditer(r'^\[(\d+),("(?:[^"\\]|\\.)*")', idx, re.M)]
    al = (ROOT / 'data' / 'song-alias.js').read_text(encoding='utf-8')
    reading = {int(m.group(1)): json.loads(m.group(2)).split('|')[0] for m in re.finditer(r'^"(\d+)":("(?:[^"\\]|\\.)*")', al, re.M)}
    out = {}
    for sid, title in songs:
        t = en_t.get(sid)
        if t and t != title:
            out[sid] = t
        elif not t and JA.search(title) and reading.get(sid):
            r = romaji(reading[sid]).strip()
            if r:
                out[sid] = '~' + r[0].upper() + r[1:]
    if len(out) < 100:
        print('結果太少（%d），保留上一版' % len(out))
        return 0
    body = ',\n'.join('"%d":%s' % (k, json.dumps(v, ensure_ascii=False)) for k, v in sorted(out.items()))
    text = ('/* 由 tools/build-song-en.py 產生，勿手改。英文介面在曲名旁邊加的名稱（js/pg-songs.js 在英文介面才載）。\n'
            '   SONG_EN[曲目 id] = 英文服官方曲名；開頭是 "~" 的是英文服還沒有、由讀音轉的羅馬拼音（不是官方名）。 */\n'
            'export const SONG_EN = {\n' + body + '\n};\n')
    if OUT.is_file() and OUT.read_text(encoding='utf-8') == text:
        print('data/song-en.js 沒有變動（%d 首）' % len(out))
        return 0
    OUT.write_text(text, encoding='utf-8')
    print('寫入 data/song-en.js：%d 首（官方 %d、羅馬拼音 %d）' % (len(out), sum(1 for v in out.values() if not v.startswith('~')), sum(1 for v in out.values() if v.startswith('~'))))
    return 0


if __name__ == '__main__':
    sys.exit(main())
