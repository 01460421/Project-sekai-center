#!/usr/bin/env python3
"""從 js/app.js 的 PAGES 表產 sitemap.xml（2.0 網址 /db/songs、/event/rank/borderdb，路徑由 tools/build-routes.py 的 paths() 算；
舊的 /songs、?page= 只是相容），再加上獨立頁面。新增分頁後跑一次。"""
import pathlib, re, datetime, importlib.util
ROOT = pathlib.Path(__file__).resolve().parent.parent
_spec = importlib.util.spec_from_file_location('build_routes', ROOT / 'tools' / 'build-routes.py'); _br = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(_br)
PATHS = _br.paths()
src = (ROOT / 'js' / 'app.js').read_text(encoding='utf-8')
block = src[src.index('  PAGES = {'):]
block = block[:block.index('\n  };')]
keys = re.findall(r'^\s{4}(\w+):\s*\[', block, re.M)
today = datetime.date.today().isoformat()
BASE = 'https://project-sekai-center.com/'
STANDALONE = ['ep-calculator.html', 'tutorial.html', 'starmap.html', 'theater.html', 'soundprint.html', 'echoes.html', 'mystudio.html', 'profile.html', 'plan.html', 'manual.html', 'botdemo.html', 'live2d.html', 'assets.html', 'namecard.html', 'ep-calc.html']   # 不在 PAGES 表裡的獨立頁面（以前漏了名片拼圖與摸魚表）


def loc(f):
    """獨立頁的網址：頁面自己宣告了 canonical 就用它。以前一律寫 <檔名>.html，/assets、/live2d、/botdemo 這幾頁的 canonical 是沒有副檔名的網址，
    sitemap 卻送 .html 那個，搜尋引擎看到的是「sitemap 列的網址不是正規網址」。canonical 不在本站的不採用。"""
    m = re.search(r'<link rel="canonical" href="([^"]+)"', (ROOT / f).read_text(encoding='utf-8'))
    return m.group(1) if m and m.group(1).startswith(BASE) else BASE + f


SA = {loc(f): BASE + f for f in STANDALONE if (ROOT / f).exists()}   # 網址 → 原本的 .html 網址（沿用 lastmod 用）；檔案不在就不列
urls = list(dict.fromkeys([BASE] + [BASE + PATHS.get(k, '/' + k).lstrip('/') for k in keys if k not in ('home', 'admin', 'account', 'botadm')] + list(SA)))
# 已經在 sitemap 裡的網址沿用原本的 lastmod，只有新頁面記今天：每日排程跑這支時，頁面沒增減就不會產生變更
out = ROOT / 'sitemap.xml'
old = dict(re.findall(r'<loc>([^<]+)</loc><lastmod>([^<]+)</lastmod>', out.read_text(encoding='utf-8'))) if out.exists() else {}
esc = lambda u: u.replace('&', '&amp;')
xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(
    f'  <url><loc>{esc(u)}</loc><lastmod>{old.get(esc(u)) or old.get(esc(SA.get(u, u)), today)}</lastmod><changefreq>daily</changefreq></url>\n' for u in urls) + '</urlset>\n'
added = [u for u in urls if esc(u) not in old]
out.write_text(xml, encoding='utf-8')
print(f'sitemap.xml：{len(urls)} 筆' + (f'，新增 {len(added)} 筆：' + '、'.join(u.rsplit('/', 1)[-1] for u in added) if added else ''))
