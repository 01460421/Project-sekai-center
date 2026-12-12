#!/usr/bin/env python3
"""2.0 網址（/<空間>/<家族>/<頁>）的 vercel.json 路由：從 js/app.js 的 NAV_SECTIONS、SPACE_SLUG、SPACE_HUB、FAM_SLUG 算出每一頁的新路徑，
然後在 vercel.json 補兩種路由（舊的同名路由會先拿掉再重產，跑幾次結果都一樣）：

  1. 分享預覽：連結預覽的爬蟲（Discord、Twitter…）開新路徑時回 share/<頁>.html（跟舊的 /<頁> 同一套 has/missing 條件）。
  2. 舊網址導向：/<頁>（例如 /songs、/borderdb）308 到新路徑（例如 /db/songs、/event/rank/borderdb）。
     /profile、/plan、/mystudio、/namecard 這幾個同名的獨立頁不導（它們有自己的 HTML 路由，排在前面）。

用法：python3 tools/build-routes.py（改了 NAV_SECTIONS 或 FAM_SLUG 之後跑一次）；tools/build-sitemap.py 也用這裡的 paths()。
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = ROOT / 'js' / 'app.js'
VERCEL = ROOT / 'vercel.json'
SW = ROOT / 'sw.js'
SPACES_RE = 'today|event|db|tool|me'


def _lit(src, name, end):
    i = src.index('  ' + name + ' = ')
    j = src.index(end, i)
    txt = src[i + len(name) + 5:j + len(end)]
    txt = re.sub(r'//[^\n]*', '', txt)
    txt = re.sub(r"'", '"', txt)
    txt = re.sub(r'([{,]\s*)([A-Za-z_]\w*)\s*:', r'\1"\2":', txt)
    txt = re.sub(r',(\s*[\]}])', r'\1', txt)
    return json.loads(txt.rstrip().rstrip(';'))


def tables():
    src = APP.read_text(encoding='utf-8')
    nav = _lit(src, 'NAV_SECTIONS', '\n  ];')
    spaces = _lit(src, 'SPACE_SLUG', '];')
    hubs = _lit(src, 'SPACE_HUB', '};')
    slug = _lit(src, 'FAM_SLUG', '};')
    block = src[src.index('  PAGES = {'):]
    pages = re.findall(r'^\s{4}(\w+):\s*\[', block[:block.index('\n  };')], re.M)
    return nav, spaces, hubs, slug, pages


# 不做分享預覽的頁（同 tools/build-og.mjs）：管理後台不該有公開預覽，爬蟲照一般頁面拿 app.html
NO_SHARE = ('admin', 'botadm', 'hubCom')   # botadm＝機器人管理（要登入、內容因人而異）


def paths():
    """{頁 id: 新路徑}，跟 js/app.js 的 pathOf() 同一套規則"""
    nav, spaces, hubs, slug, pages = tables()
    out = {'home': '/'}
    for sp, h in hubs.items():
        out[h] = '/' + sp
    for gi, (_, fams) in enumerate(nav):
        for f in fams:
            fid, kids = f[0], f[3]
            base = '/' + spaces[gi] + '/' + slug.get(fid, fid)
            for p in [fid] + kids:
                if p in pages:
                    out.setdefault(p, base if p == fid else base + '/' + p)
    return out


def sw_nav():
    """sw.js 的 NAV 字串（空間>家族[=入口頁 id],子頁,…；家族之間用 ;、空間之間用 |），從同一份表算出來。
    以前那一行是手寫的，加了新分頁要記得另外補，漏了只有 tests/routes.mjs 會抓到"""
    nav, spaces, hubs, slug, pages = tables()
    P = paths()
    by = {}
    for gi, (_, fams) in enumerate(nav):
        for f in fams:
            fid, kids = f[0], f[3]
            sl = slug.get(fid, fid)
            base = '/' + spaces[gi] + '/' + sl
            if P.get(fid) != base:   # 首頁（home 的路徑是 /）這種不在 /<空間>/<家族> 底下的入口不列
                continue
            by.setdefault(spaces[gi], []).append(sl + ('=' + fid if sl != fid else '') + ''.join(',' + k for k in sorted(k for k in kids if P.get(k) == base + '/' + k)))
    return '|'.join(s + '>' + ';'.join(sorted(v)) for s, v in sorted(by.items()))


def _sw_shell(nav):
    """跟 sw.js 展開 NAV 的規則一樣，回傳它會當成殼層的路徑集合（比對用）"""
    out = set()
    for sp in nav.split('|'):
        s, fams = sp.split('>')
        out.add('/' + s)
        for f in fams.split(';'):
            h, *kids = f.split(',')
            sl, _, pid = h.partition('=')
            base = '/' + s + '/' + sl
            out.update((base, '/' + (pid or sl)))
            for k in kids:
                out.update((base + '/' + k, '/' + k))
    return out


def sync_sw():
    """殼層路徑有變才改 sw.js 的 NAV 那一行（BUILD 與其他行不動）。集合一樣就不寫檔：寫法不同但意思相同時不要白白產生差異"""
    if not SW.is_file():
        return False
    src = SW.read_text(encoding='utf-8')
    m = re.search(r"^const NAV = '([^'\n]*)';$", src, re.M)
    if not m:
        print('sw.js 找不到 const NAV 那一行，沒有同步', file=sys.stderr)
        return False
    new = sw_nav()
    if _sw_shell(new) == _sw_shell(m.group(1)):
        return False
    SW.write_text(src[:m.start(1)] + new + src[m.end(1):], encoding='utf-8')
    return True


def labels():
    """{頁 id: '空間 / 家族'}（分享圖卡的等寬標註用）"""
    nav, spaces, hubs, slug, pages = tables()
    out = {'home': nav[0][0]}
    for sp, h in hubs.items():
        out[h] = next(n for (n, _), s in zip(nav, spaces) if s == sp)
    for gi, (space, fams) in enumerate(nav):
        for f in fams:
            for p in [f[0]] + f[3]:
                out.setdefault(p, space + ' / ' + f[1])
    return out


UA_KEY = 'user-agent'
NOT_BROWSER = {'type': 'header', 'key': UA_KEY, 'value': '.*Mozilla.*'}


def _is_ua_has(h):
    return h.get('type') == 'header' and h.get('key') == UA_KEY


def plain_twin(r):
    """分享預覽路由的「非瀏覽器」版：UA 裡沒有 Mozilla 的（curl、wget、各種 HTTP 函式庫、不跑 JS 的小爬蟲）也拿 share/<頁>.html。
    瀏覽器（含 Discord／LINE 這些冒充瀏覽器的爬蟲，它們由原本的 has 條件接）UA 都有 Mozilla，不受影響。"""
    t = json.loads(json.dumps(r))
    t['has'] = [h for h in t.get('has', []) if not _is_ua_has(h)]
    if not t['has']:
        del t['has']
    t['missing'] = [m for m in t.get('missing', []) if not _is_ua_has(m)] + [dict(NOT_BROWSER)]
    return t


def _alt(xs):
    return '(?:' + '|'.join(sorted(xs, key=lambda x: (-len(x), x))) + ')'


def app_routes(P, page_ids, legacy_skip, headers):
    """主站認得的網址 → app.html（其他一律 404，見 main）。
    每個空間一條：/<空間>、/<空間>/<家族>、/<空間>/<家族>/<家族裡的頁>，不認得的子路徑（/db/cards/99999）不算；
    另外一條是舊的 /<頁>（大多已經 308 到新路徑，剩下沒導的照舊開 app.html）。"""
    tree = {}
    for path in P.values():
        seg = path.strip('/').split('/') if path != '/' else []
        if not seg:
            continue
        fam = tree.setdefault(seg[0], {})
        if len(seg) >= 2:
            fam.setdefault(seg[1], set())
        if len(seg) == 3:
            fam[seg[1]].add(seg[2])
    out = []
    for sp in SPACES_RE.split('|'):
        fams = tree.get(sp, {})
        parts = [f + ('(?:/' + _alt(kids) + ')?' if kids else '') for f, kids in fams.items()]
        src = '/' + sp + ('(?:/' + _alt(parts) + ')?' if parts else '')
        out.append({'src': src, 'dest': '/app.html', 'headers': dict(headers)})
    legacy = sorted(p for p in page_ids if p not in legacy_skip)
    if legacy:
        out.append({'src': '/' + _alt(legacy), 'dest': '/app.html', 'headers': dict(headers)})
    return out


NOT_FOUND = {'src': '/(.*)', 'status': 404, 'dest': '/404.html',
             'headers': {'cache-control': 'public, max-age=0, must-revalidate', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex'}}
SLASH_DEEP = {'src': '/((?:' + SPACES_RE + ')(?:/[A-Za-z0-9_]+){1,2})/', 'status': 308, 'headers': {'Location': '/$1'}}


def main():
    d = json.loads(VERCEL.read_text(encoding='utf-8'))
    routes = d['routes']
    # 上一輪產生的「非瀏覽器」分享預覽、主站路徑白名單、深層尾斜線導向先拿掉，下面重產
    routes = [r for r in routes if not any(_is_ua_has(m) for m in r.get('missing', []))]
    routes = [r for r in routes if not (r.get('dest') == '/app.html' and re.match('/(?:' + SPACES_RE + r'|\(\?:)', r.get('src', '')) and r.get('src') != '/(?:app(?:\\.html)?)?')]
    routes = [r for r in routes if r.get('src') != SLASH_DEEP['src']]
    bot = next(r for r in routes if r.get('src') == '/(?<pg>[A-Za-z0-9_]+)' and r.get('has'))
    standalone = {m.group(1) for r in routes for m in [re.fullmatch(r'/([a-z0-9-]+)', r.get('src', ''))] if m and r.get('dest', '').endswith('.html')}
    gen = lambda r: (r.get('has') and re.match('/(?:' + SPACES_RE + ')(?:/|$)', r.get('src', ''))) or (r.get('status') == 308 and re.match('/(?:' + SPACES_RE + ')(?:/|$)', r.get('headers', {}).get('Location', '')))
    routes = [r for r in routes if not gen(r)]
    P = paths()
    # 1. 分享預覽：新路徑的最後一段是頁 id（家族入口頁與空間首頁另外對照）
    share = []
    by_path = {}
    for p, path in P.items():
        if p in NO_SHARE:
            continue
        if path != '/' and path != '/' + p:
            by_path[path] = p
    for path, p in sorted(by_path.items(), key=lambda x: -len(x[0])):
        r = json.loads(json.dumps(bot)); r['src'] = path; r['dest'] = '/share/' + p + '.html'
        share.append(r)
    # 2. 舊網址導向
    redir = [{'src': '/' + p, 'status': 308, 'headers': {'Location': path}} for p, path in sorted(P.items())
             if path not in ('/', '/' + p) and p not in standalone and p not in SPACES_RE.split('|')]   # /event 現在是「活動」空間首頁，不導
    # 放在通用的 /(?<pg>…) 爬蟲路由前面：/event、/db 這種空間首頁要拿 hubEvent／hubDb 的預覽，不是被通用那條當成 /<頁> 拿到同名頁
    i = routes.index(bot)
    routes[i:i] = share
    j = routes.index(next(r for r in routes if r.get('src') == '/(?:%7[Bb]|\\{).*'))
    routes[j:j] = redir
    # 3. 非瀏覽器（curl 之類）也拿得到每頁自己的 title／og：每條爬蟲分享路由後面接一條「UA 沒有 Mozilla」的雙胞胎
    out = []
    for r in routes:
        out.append(r)
        if any(_is_ua_has(h) for h in r.get('has', [])) and str(r.get('dest', '')).startswith('/share/'):
            out.append(plain_twin(r))
    routes = out
    # 4. 不存在的網址回真的 404（以前最後一條 /(.*) 一律給 app.html，打錯網址也是 200、默默落回首頁）：
    #    主站認得的路徑列成白名單給 app.html，其餘走 404.html。深層路徑的尾斜線（/db/cards/）308 拿掉。
    last = next(r for r in reversed(routes) if r.get('src') == '/(.*)')
    shell = next((r for r in routes if r.get('src') == '/' and r.get('dest') == '/app.html'), None) or last
    k = routes.index(last)
    legacy_skip = set(standalone) | {r['src'][1:] for r in routes if r.get('status') == 308 and re.fullmatch(r'/\w+', r.get('src', ''))}
    page_ids = set(tables()[4]) | {'home'}
    routes[k:k + 1] = [SLASH_DEEP] + app_routes(P, page_ids, legacy_skip, shell.get('headers', {})) + [dict(NOT_FOUND)]
    d['routes'] = routes
    VERCEL.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'vercel.json：{len(share)} 條分享預覽（另有非瀏覽器版）、{len(redir)} 條舊網址導向、主站白名單 {len(SPACES_RE.split("|")) + 1} 條（{len(P)} 頁），其餘 404')
    if sync_sw():
        print('sw.js：殼層白名單（NAV）已照新的分頁表更新，記得跑 node tests/routes.mjs')


if __name__ == '__main__':
    if '--labels' in sys.argv:
        for k, v in labels().items():
            print(k + '\t' + v)
    elif '--print' in sys.argv:
        for k, v in sorted(paths().items(), key=lambda x: x[1]):
            print(f'{v:34} {k}')
    else:
        main()
