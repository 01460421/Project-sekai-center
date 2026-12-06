#!/usr/bin/env python3
"""重建 data/song-videos.js：每首歌的官方影片 YouTube id（3D MV、2D MV、原版 MV），給全站的 YouTube 連結（js/ytlink.js）用。

資料來源：Sekaipedia（CC BY-SA 4.0）的 MediaWiki XML（export-0.11）。兩種都吃：
    · Special:Export 匯出的檔（每頁只有最新版本；每週排程 .github/workflows/sekaipedia-refresh.yml 抓回來後傳路徑進來）
    · Miraheze 的整站備份（含歷史版本，每頁取最後一個 revision）
歌曲頁的
    {{Infobox song | song id = 1 | ...}}
    {{Song video | type = 3d mv | link = UUaVUWCPv_Y | date = 2020/12/09 }}
type 收這四種（其他如 april fools' mv、hard preview 不收）：
    3d mv → d（遊戲 3DMV）　full 2d mv → f（完整版 2DMV）　game 2d mv → g（遊戲版 2DMV）　original mv → o（原版 MV）
這支不連網：XML 要先下載好（.xml 或 .xml.gz），只看主命名空間（ns=0）。原始 XML 不要 commit，只 commit 產生的 data/song-videos.js。

輸出：VIDEOS = { 歌曲 id: { d: 影片 id, f: …, g: …, o: … } }（沒有的種類不寫）；SRC：來源與日期。
內容沒變就不寫檔。
用法：python3 tools/build-song-videos.py <sekaipedia.xml 或 .xml.gz> && python3 tools/stamp-assets.py
"""
import gzip
import json
import pathlib
import re
import sys
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'song-videos.js'
KIND = {'3d mv': 'd', 'full 2d mv': 'f', 'game 2d mv': 'g', 'original mv': 'o'}
ORDER = 'dfgo'
YT_ID = re.compile(r'^[A-Za-z0-9_-]{11}$')


LAST = {'ts': ''}   # XML 裡最新的 revision 時間：當作資料日期


def pages(path):
    """(標題, 最後一個 revision 的 wikitext)，只有 ns=0"""
    op = gzip.open if str(path).endswith('.gz') else open
    with op(path, 'rb') as f:
        title = ns = text = None
        for ev, el in ET.iterparse(f, events=('end',)):
            tag = el.tag.rsplit('}', 1)[-1]
            if tag == 'title':
                title = el.text or ''
            elif tag == 'ns':
                ns = (el.text or '').strip()
            elif tag == 'timestamp':
                LAST['ts'] = max(LAST['ts'], el.text or '')
            elif tag == 'text':
                text = el.text or ''   # 依序覆蓋：留下的是最後一個 revision
            elif tag == 'revision':
                el.clear()
            elif tag == 'page':
                if ns == '0' and text:
                    yield title, text
                title = ns = text = None
                el.clear()


def templates(text, name):
    """把 {{name | k = v | ...}} 的參數拆成 dict（處理巢狀 {{ }}）"""
    out = []
    for m in re.finditer(r'\{\{\s*' + re.escape(name) + r'\s*\|', text, re.I):
        i, depth = m.start() + 2, 1
        while i < len(text) and depth:
            if text.startswith('{{', i):
                depth += 1
                i += 2
            elif text.startswith('}}', i):
                depth -= 1
                i += 2
            else:
                i += 1
        body = text[m.end():i - 2]
        parts, buf, d = [], '', 0
        for j, ch in enumerate(body):
            if body.startswith('{{', j) or body.startswith('[[', j):
                d += 1
            elif body.startswith('}}', j) or body.startswith(']]', j):
                d -= 1
            if ch == '|' and d <= 0:
                parts.append(buf)
                buf = ''
            else:
                buf += ch
        parts.append(buf)
        kv = {}
        for p in parts:
            if '=' in p:
                k, v = p.split('=', 1)
                kv[k.strip().lower()] = v.strip()
        out.append(kv)
    return out


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    dump = pathlib.Path(sys.argv[1])
    videos = {}
    for title, text in pages(dump):
        if '/' in title:
            continue
        info = templates(text, 'Infobox song')
        if not info:
            continue
        try:
            sid = int(re.sub(r'\D', '', info[0].get('song id', '')) or 0)
        except ValueError:
            sid = 0
        if not sid:
            continue
        got = videos.get(sid, {})
        for v in templates(text, 'Song video'):
            k = KIND.get(re.sub(r'\s+', ' ', v.get('type', '').lower()).strip())
            link = v.get('link', '').strip()
            m = re.search(r'(?:v=|youtu\.be/)([A-Za-z0-9_-]{11})', link)
            link = m.group(1) if m else link
            if k and YT_ID.match(link) and k not in got:   # 同一種有好幾支時取頁面上第一支
                got[k] = link
        if got:
            videos[sid] = got
    body = ',\n'.join(f'{sid}:' + json.dumps({k: videos[sid][k] for k in ORDER if k in videos[sid]}, separators=(',', ':')) for sid in sorted(videos))
    src = 'Sekaipedia（CC BY-SA 4.0）' + ('，資料至 ' + LAST['ts'][:10] if LAST['ts'] else '')
    text = ('/* 由 tools/build-song-videos.py 產生，勿手改。歌曲的官方影片 YouTube id，資料來源：Sekaipedia（CC BY-SA 4.0，https://www.sekaipedia.org/）。\n'
            '   VIDEOS：{ 歌曲 id: { d: 遊戲 3D MV, f: 完整版 2D MV, g: 遊戲版 2D MV, o: 原版 MV } }，沒有的種類不寫。js/ytlink.js 用。 */\n'
            f'export const VIDEOS = {{\n{body}\n}};\n'
            f'export const SRC = {json.dumps(src, ensure_ascii=False)};\n')
    if OUT.is_file() and OUT.read_text(encoding='utf-8') == text:
        print('song-videos.js：沒有變化')
        return 0
    OUT.write_text(text, encoding='utf-8')
    cnt = {k: sum(1 for v in videos.values() if k in v) for k in ORDER}
    print(f'song-videos.js：{len(videos)} 首（3D MV {cnt["d"]}、完整版 2D MV {cnt["f"]}、遊戲版 2D MV {cnt["g"]}、原版 MV {cnt["o"]}），{OUT.stat().st_size // 1024} KB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
