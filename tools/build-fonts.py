#!/usr/bin/env python3
"""把網站用到的網路字型的 @font-face 表抓回來，存成本站的 css/fonts*.css（字型檔照舊從 fonts.gstatic.com 下載）。

設計系統 2.0 之後：
  css/fonts.css         Archivo（頁面標題的拉丁字）＋ JetBrains Mono（數字、ID、等寬標註）。兩個都只有拉丁字，表很小。
                        介面的中文改用各平台內建的黑體（PingFang TC／微軟正黑體／Noto Sans CJK），不用下載上 MB 的中文字型。
  css/fonts-rounded.css 粉圓 Huninn ＋ M PLUS Rounded 1c：只有貼圖製作頁用（js/app.js 進頁才載）。
                        中日文字型被 Google 切成上百個 unicode-range 子集，表本身就有 590 KB；放在本站走 brotli 只剩 40～60 KB。

用法（改了字重、或想跟上 Google 的字型更新時）：

    python3 tools/build-fonts.py && python3 tools/stamp-assets.py

抓不到或內容不對就不覆寫舊檔、照常結束（每日排程失敗不擋其他資料）。
Noto Sans JP 只有站內製作工具（追加圖、譜面預覽）用得到，由 js/maker.js 進頁時才向 Google 要。
"""
import pathlib
import re
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
# (輸出檔, Google Fonts 參數, 應有的字型家族, 最少幾條 @font-face, 每條都要有 unicode-range)
SETS = [
    ('fonts.css', 'family=Archivo:wght@700;800;900&family=JetBrains+Mono:wght@500;600&display=swap', {'Archivo', 'JetBrains Mono'}, 6),
    ('fonts-rounded.css', 'family=Huninn&family=M+PLUS+Rounded+1c:wght@400;500;700;800&display=swap', {'Huninn', 'M PLUS Rounded 1c'}, 300),
]
# 用現代瀏覽器的 UA：Google 會依 UA 決定給 woff2＋unicode-range（舊瀏覽器拿到的是整包 ttf）
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
NOTE = {'fonts.css': '標題與數字字型的 @font-face 表；js/app.js 在第一次畫面出來之後才載這個檔。',
        'fonts-rounded.css': '圓體（貼圖製作頁）的 @font-face 表；進那一頁才由 js/app.js 載入。'}


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'text/css,*/*;q=0.1'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode('utf-8')


def minify(css):
    css = re.sub(r'/\*[\s\S]*?\*/', '', css)          # Google 在每段前面標的 /* [12] */ 子集編號
    css = re.sub(r'\s+', ' ', css)
    css = re.sub(r'\s*([{};:,])\s*', r'\1', css)
    css = css.replace(';}', '}')
    return css.replace('}@font-face', '}\n@font-face').strip() + '\n'


def check(css, want, least):
    faces = re.findall(r'@font-face\{[^}]*\}', css)
    if len(faces) < least:
        return f'@font-face 只有 {len(faces)} 條（至少要 {least} 條），可能被擋或格式變了'
    for f in faces:
        if not re.search(r"src:url\(https://fonts\.gstatic\.com/[^)]+\.woff2\) ?format\('woff2'\)", f):
            return '有 @font-face 不是 fonts.gstatic.com 的 woff2：' + f[:120]
        if 'unicode-range:' not in f:
            return '有 @font-face 少了 unicode-range：' + f[:120]
    fams = set(re.findall(r"font-family:'([^']+)'", css))
    if fams != want:
        return f'字型家族不對：{sorted(fams)}'
    return None


def build(name, fam, want, least):
    out = ROOT / 'css' / name
    url = 'https://fonts.googleapis.com/css2?' + fam
    try:
        css = minify(fetch(url))
    except Exception as e:  # 網路問題：保留舊檔
        print(f'抓不到字型表，保留舊的 css/{name}：{e}', file=sys.stderr)
        return
    err = check(css, want, least)
    if err:
        print(f'字型表內容不對，保留舊的 css/{name}：{err}', file=sys.stderr)
        return
    text = '/* 由 tools/build-fonts.py 產生，勿手改。來源：' + url + '\n   ' + NOTE[name] + '字型檔照舊從 fonts.gstatic.com 下載。 */\n' + css
    if out.is_file() and out.read_text(encoding='utf-8') == text:
        print(f'css/{name} 已是最新')
        return
    out.write_text(text, encoding='utf-8')
    print(f'寫出 css/{name}：{len(text.encode()) // 1024} KB，{text.count("@font-face")} 條 @font-face')


# 數字字型 Num Mono（css/polish.css 的 @font-face，全站數字用）：JetBrains Mono 只留 unicode-range 列的那 17 個字，放在本站自己發。
# 以前直接指 fonts.gstatic.com 的整份拉丁字型（31.4 KB＋一條外站連線），可是只用得到數字與 % + , - . / : −。
# 子集保留 wght 400–800 的可變軸（規則寫 font-weight:400 800，做成單一字重的話粗體數字會變成瀏覽器硬加粗的）與連字規則，
# 所以畫面上的字形、字寬都跟原本一樣（tests/perf-guard.mjs 會看檔案大小與 @font-face）。授權是 OFL，全文在 css/num-mono-OFL.txt。
# 字型出新版才需要重做：pip install fonttools brotli 後跑 python3 tools/build-fonts.py --num-mono，再把 css/polish.css 那條的檔名改成新的。
NUM_SRC = 'https://fonts.gstatic.com/s/jetbrainsmono/v24/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPxDcwg.woff2'
NUM_OUT = 'num-mono-v24.woff2'
NUM_RANGE = 'U+0025,U+002B-002F,U+0030-003A,U+2212'   # 要跟 css/polish.css 那條 @font-face 的 unicode-range 一樣


def num_mono():
    import io
    from fontTools import subset
    from fontTools.ttLib import TTFont
    req = urllib.request.Request(NUM_SRC, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        font = TTFont(io.BytesIO(r.read()))
    opt = subset.Options()
    opt.layout_features = ['*']
    opt.name_IDs = ['*']
    opt.notdef_outline = True
    opt.flavor = 'woff2'
    sub = subset.Subsetter(opt)
    sub.populate(unicodes=subset.parse_unicodes(NUM_RANGE))
    sub.subset(font)
    if 'fvar' not in font:
        print('子集後沒有可變軸，不寫檔', file=sys.stderr)
        return 1
    font.flavor = 'woff2'
    out = ROOT / 'css' / NUM_OUT
    font.save(out)
    print(f'寫出 css/{NUM_OUT}：{out.stat().st_size} 位元組')
    return 0


def main():
    if '--num-mono' in sys.argv:
        return num_mono()
    for args in SETS:
        build(*args)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
