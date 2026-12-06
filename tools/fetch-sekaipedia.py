#!/usr/bin/env python3
"""抓 Sekaipedia 最新的歌曲頁，寫成一個 MediaWiki 匯出格式的 XML，給 tools/build-sekaipedia.py（以及 tools/build-song-videos.py）讀。
GitHub 排程 .github/workflows/sekaipedia-refresh.yml 每週跑一次。

依序試三種來源，前一種失敗才試下一種：
  a. MediaWiki API（https://www.sekaipedia.org/w/api.php）：generator=categorymembers 列出歌曲分類，
     prop=revisions&rvprop=content|timestamp&rvslots=main 每批 50 頁。
     User-Agent 照實寫（SekaiCenter-LyricsSync/1.0），每秒最多 1 個請求，帶 maxlag=5、遵守 Retry-After。
  b. 回 403 或拿到防機器人的檢查頁：不做任何繞過（不偽裝瀏覽器、不解 challenge），
     改去 archive.org 找 Miraheze 官方的備份（miraheze-wiki-projectsekaiwiki-YYYYMMDD），比目前資料新才下載。
  c. 都沒有更新的來源：什麼都不寫，印一行說明，正常結束（exit 0）。

結果寫到 --out，另外在 $GITHUB_OUTPUT 寫 found=true／false 與 src=api／archive。

用法：python3 tools/fetch-sekaipedia.py --out /tmp/sekaipedia/sekaipedia.xml
"""
import argparse
import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from xml.sax.saxutils import escape

ROOT = pathlib.Path(__file__).resolve().parent.parent
API = 'https://www.sekaipedia.org/w/api.php'
UA = 'SekaiCenter-LyricsSync/1.0 (+https://project-sekai-center.com)'
CATS = ['Category:Songs', 'Category:VIRTUAL SINGER songs', 'Category:Leo/need songs', 'Category:MORE MORE JUMP! songs',
        'Category:Vivid BAD SQUAD songs', 'Category:Wonderlands×Showtime songs', 'Category:25-ji, Nightcord de. songs', 'Category:Other songs']
CHALLENGE = re.compile(r'checking your connection|unusual activity|captcha|challenge|anubis|cf-chl|just a moment', re.I)


class Blocked(Exception):
    """被擋（403、防機器人頁）：換下一種來源，不要繞過"""


def log(*a):
    print('[sekaipedia]', *a, flush=True)


_last = [0.0]


def get(url, timeout=60, binary=False):
    """GET，每秒最多 1 個請求；429／503 照 Retry-After 等；403 或防機器人頁丟 Blocked"""
    for attempt in range(5):
        wait = 1.0 - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json' if not binary else '*/*'})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                body = r.read()
                ctype = r.headers.get('content-type', '')
        except urllib.error.HTTPError as e:
            if e.code == 403:
                raise Blocked(f'HTTP 403')
            if e.code in (429, 503) and attempt < 4:
                ra = e.headers.get('Retry-After') or '10'
                time.sleep(min(120, int(ra) if ra.isdigit() else 10))
                continue
            raise
        # API 回的一定是 JSON：拿到 HTML（或不是 JSON 又像檢查頁）就是被防機器人擋了。歌詞內容裡也可能有 challenge 這種字，所以只看非 JSON 的回應
        if not binary and ('text/html' in ctype or (not body.lstrip().startswith(b'{') and CHALLENGE.search(body[:3000].decode('utf-8', 'ignore')))):
            raise Blocked('拿到 HTML／防機器人檢查頁')
        return body
    raise RuntimeError('重試太多次')


def api_pages():
    """a. MediaWiki API：歌曲分類裡的每一頁（主命名空間）→ {標題: (wikitext, 時間)}"""
    pages = {}
    for cat in CATS:
        cont = {}
        while True:
            q = {'action': 'query', 'format': 'json', 'formatversion': '2', 'maxlag': '5',
                 'generator': 'categorymembers', 'gcmtitle': cat, 'gcmnamespace': '0', 'gcmlimit': '50',
                 'prop': 'revisions', 'rvprop': 'content|timestamp', 'rvslots': 'main'}
            q.update(cont)
            d = json.loads(get(API + '?' + urllib.parse.urlencode(q)).decode('utf-8'))
            err = d.get('error') or {}
            if err.get('code') == 'maxlag':
                log('伺服器忙（maxlag），等 10 秒'); time.sleep(10); continue
            if err:
                raise RuntimeError('API 錯誤：' + str(err.get('code')) + ' ' + str(err.get('info', ''))[:120])
            for pg in (d.get('query') or {}).get('pages') or []:
                revs = pg.get('revisions') or []
                if revs and pg.get('title') not in pages:
                    r = revs[0]
                    pages[pg['title']] = ((r.get('slots') or {}).get('main', {}).get('content') or r.get('content') or '', r.get('timestamp') or '')
            if 'continue' in d:
                cont = {k: v for k, v in d['continue'].items()}
            else:
                break
        log(f'{cat}：累計 {len(pages)} 頁')
        if cat == 'Category:Songs' and len(pages) >= 300:
            break   # 總分類夠完整就不必再翻各團的分類
    return pages


def write_xml(pages, out):
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, 'w', encoding='utf-8') as f:
        f.write('<mediawiki xmlns="http://www.mediawiki.org/xml/export-0.11/" version="0.11" xml:lang="en">\n'
                '  <siteinfo><sitename>Sekaipedia</sitename><base>https://www.sekaipedia.org/wiki/Main_Page</base></siteinfo>\n')
        for title, (text, ts) in sorted(pages.items()):
            f.write(f'  <page><title>{escape(title)}</title><ns>0</ns><revision><timestamp>{escape(ts)}</timestamp>'
                    f'<text xml:space="preserve">{escape(text)}</text></revision></page>\n')
        f.write('</mediawiki>\n')


def current_date():
    """目前 repo 裡的資料日期（data/sp-index.js 的 SP_SRC.date），沒有就回空字串"""
    p = ROOT / 'data' / 'sp-index.js'
    m = re.search(r'"date":\s*"(\d{4}-\d\d-\d\d)"', p.read_text(encoding='utf-8')) if p.exists() else None
    return m.group(1) if m else ''


def archive_dump(out):
    """b. archive.org 上 Miraheze 的官方備份（每月一次）：找比目前資料新的，下載可以直接解析的 .xml.gz／.xml.bz2"""
    have = current_date().replace('-', '')
    q = {'q': 'identifier:miraheze-wiki-projectsekaiwiki-*', 'fl[]': 'identifier', 'sort[]': 'identifier desc', 'rows': '10', 'output': 'json'}
    d = json.loads(get('https://archive.org/advancedsearch.php?' + urllib.parse.urlencode(q, doseq=True)).decode('utf-8'))
    ids = [x['identifier'] for x in (d.get('response') or {}).get('docs') or [] if re.search(r'-(\d{8})$', x.get('identifier', ''))]
    ids.sort(key=lambda s: s[-8:], reverse=True)
    for ident in ids:
        day = ident[-8:]
        if have and day <= have:
            log(f'archive.org 最新的備份 {ident} 沒有比目前的資料（{have}）新')
            return None
        meta = json.loads(get('https://archive.org/metadata/' + urllib.parse.quote(ident)).decode('utf-8'))
        files = [f.get('name', '') for f in meta.get('files') or []]
        xmls = [f for f in files if re.search(r'\.xml\.(gz|bz2)$', f) and not re.search(r'image|file', f, re.I)]
        pick = next((f for f in xmls if f.endswith('.gz')), None) or next(iter(xmls), None)   # .gz 優先：tools/build-song-videos.py 只吃 .xml／.xml.gz
        if not pick:
            log(f'{ident} 沒有能直接解析的 XML 備份（.xml.gz／.xml.bz2），試下一個')
            continue
        dest = out.with_name(out.stem + '-' + day + pick[pick.rfind('.xml'):])
        log(f'下載 {ident}/{pick}')
        body = get('https://archive.org/download/' + urllib.parse.quote(ident) + '/' + urllib.parse.quote(pick), timeout=600, binary=True)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(body)
        return dest
    return None


def output(**kv):
    gh = os.environ.get('GITHUB_OUTPUT')
    if gh:
        with open(gh, 'a', encoding='utf-8') as f:
            for k, v in kv.items():
                f.write(f'{k}={v}\n')
    for k, v in kv.items():
        print(f'{k}={v}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    out = pathlib.Path(a.out)
    try:
        pages = api_pages()
        if len(pages) >= 300:
            write_xml(pages, out)
            log(f'API：{len(pages)} 頁 → {out}')
            output(found='true', src='api', path=str(out))
            return 0
        log(f'API 只拿到 {len(pages)} 頁，太少，改試 archive.org')
    except Blocked as e:
        log(f'API 被擋（{e}），不繞過，改試 archive.org 的官方備份')
    except Exception as e:
        log(f'API 失敗（{str(e)[:160]}），改試 archive.org 的官方備份')
    try:
        p = archive_dump(out)
        if p:
            output(found='true', src='archive', path=str(p))
            return 0
    except Exception as e:
        log(f'archive.org 也失敗（{str(e)[:160]}）')
    log('沒有比目前更新的 Sekaipedia 資料來源，這一輪不更新（正常結束）')
    output(found='false', src='none', path='')
    return 0


if __name__ == '__main__':
    sys.exit(main())
