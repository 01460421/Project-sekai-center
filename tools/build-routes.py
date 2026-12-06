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
NO_SHARE = ('admin', 'hubCom')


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


def main():
    d = json.loads(VERCEL.read_text(encoding='utf-8'))
    routes = d['routes']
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
    i = routes.index(next(r for r in routes if r.get('src') == '/share/(.*)'))
    routes[i:i] = share
    j = routes.index(next(r for r in routes if r.get('src') == '/(?:%7[Bb]|\\{).*'))
    routes[j:j] = redir
    d['routes'] = routes
    VERCEL.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'vercel.json：{len(share)} 條分享預覽、{len(redir)} 條舊網址導向（{len(P)} 頁）')


if __name__ == '__main__':
    if '--labels' in sys.argv:
        for k, v in labels().items():
            print(k + '\t' + v)
    elif '--print' in sys.argv:
        for k, v in sorted(paths().items(), key=lambda x: x[1]):
            print(f'{v:34} {k}')
    else:
        main()
