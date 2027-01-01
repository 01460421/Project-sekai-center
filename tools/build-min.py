#!/usr/bin/env python3
"""把 js/app.js 壓成 js/app.min.js（app.html 載的是這一支）。

改完 js/app.js 之後跑：

    python3 tools/build-min.py && python3 tools/stamp-assets.py

stamp-assets 會核對 app.min.js 檔頭記的來源雜湊，對不上就直接失敗 ——
壓縮檔過期是會靜靜壞掉的那種問題（新程式碼就是不出現），寧可紅掉。
雜湊算的是去掉 ?v= 戳記後的 app.js，所以每日排程重戳資料檔不會讓它過期。
需要 node；terser 用 TERSER 環境變數指定，沒有就 npx --yes terser@5。
"""
import hashlib
import os
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
# (來源, 輸出, 是否 ES module)。ai.js 是 export function，terser 要加 --module 才會保留 export。
TARGETS = [
    (ROOT / 'js' / 'app.js', ROOT / 'js' / 'app.min.js', False),
    (ROOT / 'js' / 'ai.js', ROOT / 'js' / 'ai.min.js', True),
    (ROOT / 'js' / 'car.js', ROOT / 'js' / 'car.min.js', True),
    (ROOT / 'js' / 'sharecharts.js', ROOT / 'js' / 'sharecharts.min.js', True),   # 分享專區的圖表引擎（js/pg-sharezone.js 進頁才載）
    (ROOT / 'js' / 'wallart.js', ROOT / 'js' / 'wallart.min.js', True),   # 桌布專區的繪圖引擎（js/pg-wallpaper.js 進頁才載）
    (ROOT / 'js' / 'wallart2.js', ROOT / 'js' / 'wallart2.min.js', True),   # 桌布專區的後六種設計（選到才載）
    (ROOT / 'js' / 'stkclean.js', ROOT / 'js' / 'stkclean.min.js', True),   # 貼圖製作器的「去掉原本的字」與筆刷（按了才載）
    (ROOT / 'js' / 'csplay.js', ROOT / 'js' / 'csplay.min.js', True),   # 全模擬譜面預覽的遊玩模式（關掉 AUTO 才載）
    (ROOT / 'js' / 'csdiag.js', ROOT / 'js' / 'csdiag.min.js', True),   # 遊玩模式的診斷記錄（設定「錄製診斷記錄」打開才載）
    (ROOT / 'js' / 'csfun.js', ROOT / 'js' / 'csfun.min.js', True),   # 譜面模擬器的趣味模式（練習分頁打開才載）
    (ROOT / 'js' / 'chartsim.js', ROOT / 'js' / 'chartsim.min.js', True),   # 全模擬譜面預覽的引擎（js/pg-chartsim.js 進頁才載）
    (ROOT / 'js' / 'mine.js', ROOT / 'js' / 'mine.min.js', True),   # 收藏延伸（js/gx.js 開站後載）
    (ROOT / 'js' / 'cdgrow.js', ROOT / 'js' / 'cdgrow.min.js', True),   # 卡片詳情的培育試算、同一期與同角色的卡（js/gx.js 開站後載）
    (ROOT / 'js' / 'social.js', ROOT / 'js' / 'social.min.js', True),   # 設定跨裝置同步、公開個人頁、年度回顧（登入後或進「我的帳號」才載）
    (ROOT / 'js' / 'race.js', ROOT / 'js' / 'race.min.js', True),   # 衝榜與活動工具：時速監控、目標線、控分精準 P、持卡組隊、車隊試算與班表匯出（js/gx.js 進相關頁才載）
    (ROOT / 'js' / 'racex.js', ROOT / 'js' / 'racex.min.js', True),   # 衝榜補強：名次變化、每小時場數熱力圖、活動 P 疊圖（js/race.js 掛上後才載）
    (ROOT / 'js' / 'honor.js', ROOT / 'js' / 'honor.min.js', True),   # 稱號合成：底圖＋稀有度外框＋等級菱形＋名次圖（收集室、Haruki、活動資料用到才載）
    (ROOT / 'js' / 'pcard.js', ROOT / 'js' / 'pcard.min.js', True),   # 帳號分析的「個人檔案」分頁：檔案卡、自訂樣式、下載成圖片（切到那一頁才載）
]
# 首頁冷開一定會下載的那批（2026/12 量到原樣上線，註解也一起送）。一支模組只能有一個網址：
# 這裡列了誰，所有載入點就都要指 .min.js（tests/dyn-import.mjs 會擋同時出現 x.js 與 x.min.js 兩種寫法）。
TARGETS += [
    (ROOT / 'support.js', ROOT / 'support.min.js', False),   # 範本引擎（app.html 的 <script>，阻擋渲染）。傳統 script：頂層名稱是全域，不能加 --module／--toplevel。
    # 輸出一定要跟 support.js 同一層（站根）：js/app.js 是它用 new Function 跑的，裡面 import('./js/x.js') 的相對路徑從它的網址算，放進 js/ 會變成 /js/js/x.js（404）。vercel.json 的 builds／routes 與 sw.js 的 STATIC_RE 都有列它
    (ROOT / 'js' / 'gx.js', ROOT / 'js' / 'gx.min.js', True),   # 開站後的延伸載入器（js/app.js 載）
    (ROOT / 'js' / 'gsearch.js', ROOT / 'js' / 'gsearch.min.js', True),   # 全站搜尋（js/gx.js 開站後載）
    (ROOT / 'js' / 'overlay.js', ROOT / 'js' / 'overlay.min.js', True),   # 浮動層協調（js/gx.js、js/rate.js、js/tips.js 載）
    (ROOT / 'js' / 'haptics.js', ROOT / 'js' / 'haptics.min.js', True),   # 震動回饋（js/gx.js 開站後載）
    (ROOT / 'js' / 'tips.js', ROOT / 'js' / 'tips.min.js', True),   # 新功能小提示（js/gx.js 開站後載）
    (ROOT / 'js' / 'errmsg.js', ROOT / 'js' / 'errmsg.min.js', True),   # 錯誤訊息（js/gx.js 載；amp／radio／report／drama／pet／playguard／oshi／rate 也 import 它）
]
# 頁面模組（js/pg-*.js，app.js 的 PM／loadPm 進頁才載）：一樣壓成 .min.js，換頁時少下載、少解析
TARGETS += [(p, p.with_name(p.stem + '.min.js'), True) for p in sorted((ROOT / 'js').glob('pg-*.js')) if not p.name.endswith('.min.js')]


def src_hash(src):
    text = src.read_text(encoding='utf-8')
    return hashlib.sha256(re.sub(r'\?v=[0-9a-f]+', '', text).encode('utf-8')).hexdigest()[:10]


def main():
    terser = os.environ.get('TERSER') or shutil.which('terser')
    base = [terser] if terser else ['npx', '--yes', 'terser@5']
    for src, out, is_module in TARGETS:
        cmd = base + [str(src), '-o', str(out), '--compress', 'passes=2', '--mangle', '--format', 'comments=false,ascii_only=false'] + (['--module'] if is_module else [])
        print('執行：' + ' '.join(cmd))
        r = subprocess.run(cmd)
        if r.returncode != 0:
            print('terser 失敗', file=sys.stderr)
            return r.returncode
        code = out.read_text(encoding='utf-8')
        out.write_text(f'/*! src={src_hash(src)} */\n' + code, encoding='utf-8')
        print(f'{src.name} {src.stat().st_size // 1024} KB → {out.name} {out.stat().st_size // 1024} KB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
