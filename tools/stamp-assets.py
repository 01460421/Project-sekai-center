#!/usr/bin/env python3
"""為靜態資源加上內容雜湊版本戳。

用途：讓 js/ css/ data/ vendor/ 底下的檔案可以用 immutable 長快取，
同時保證檔案一改、URL 就變，不會出現「新 HTML 配舊 JS」的錯配。

改完 js/core.js、css/core.css 或 data/*.js 之後跑一次：

    python3 tools/stamp-assets.py

冪等：重複執行結果相同。內容沒變就不會動到檔案。

資料檔（data/*.js）的戳記不寫進程式碼，改寫進 data/stamps.js（SC_DATA_V 對照表，走 must-revalidate）：
程式用 scData('ep-songs.js') 組網址。每日排程重建資料只會改到這個小檔，
js/app.min.js 與 app.html 不必跟著換戳記，回訪的人不用每天重抓 700 KB 的主程式。
"""
import hashlib
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
HTML = ['index.html', 'app.html', 'ep-calculator.html', 'tutorial.html', 'starmap.html', 'theater.html', 'soundprint.html', 'echoes.html', 'mystudio.html', 'profile.html', 'plan.html', 'namecard.html', 'manual.html', 'pick.html', 'ep-calc.html', 'assets.html', 'live2d.html', 'botdemo.html', 'hi.html', 'api-keys.html']   # botdemo.html 用 import('./data/….js') 動態載資料檔，以前沒列進來就一直沒戳記，回訪的人黏在一年期快取的舊歌單
ASSET_DIRS = ['js', 'css', 'data', 'vendor']
ASSET_FILES = ['support.js']
# js/*.js 內部也會用 import('./data/xxx.js?v=…') 動態載入資料檔,那些戳記
# 以前是手改的,改完資料忘記改戳記,瀏覽器就會用一年期 immutable 快取黏住舊資料。
# 這些檔案要先被改寫,改完之後它們自己的雜湊才算得準,所以分兩輪。
CODE = ['js/hcfg.js', 'js/offlv.js', 'js/csplay.js', 'js/csplay.min.js', 'js/csdiag.js', 'js/csdiag.min.js', 'js/sus.js', 'js/chartsim.js', 'js/chartsim.min.js', 'js/pg-chartsim.js', 'js/pg-chartsim.min.js', 'js/pg-songs.js', 'js/pg-songs.min.js', 'js/musicx.js', 'js/b30plus.js', 'js/starsel.js', 'js/stkclean.js', 'js/stkclean.min.js', 'js/sharecharts.js', 'js/sharecharts.min.js', 'js/pg-sharezone.js', 'js/pg-sharezone.min.js', 'js/wallart2.js', 'js/wallart2.min.js', 'js/wallart.js', 'js/wallart.min.js', 'js/pg-wallpaper.js', 'js/pg-wallpaper.min.js', 'js/pg-teampower.js', 'js/pg-teampower.min.js', 'js/pg-quiz.js', 'js/pg-quiz.min.js', 'js/pg-gachasim.js', 'js/pg-gachasim.min.js', 'js/pg-calc.js', 'js/pg-calc.min.js', 'js/pg-admin.js', 'js/pg-admin.min.js', 'js/pg-borderdb.js', 'js/pg-borderdb.min.js', 'js/pg-analysis.js', 'js/pg-analysis.min.js', 'js/pg-wlsup.js', 'js/pg-wlsup.min.js', 'js/pg-ratecalc.js', 'js/pg-ratecalc.min.js', 'js/pg-bot.js', 'js/pg-bot.min.js', 'js/pg-botadm.js', 'js/pg-botadm.min.js', 'js/pg-story.js', 'js/pg-story.min.js', 'js/pg-db.js', 'js/pg-db.min.js', 'js/haruki.js', 'js/i18n.js', 'js/help.js', 'js/maker.js', 'js/recap.js', 'js/wl3pow.js', 'js/car.js', 'js/car.min.js', 'js/mailset.js', 'js/app.js', 'js/app.min.js', 'js/ai.js', 'js/ai.min.js', 'js/core.js', 'js/gsearch.js', 'js/tips.js', 'js/haptics.js', 'js/admrate.js', 'js/rate.js', 'js/uxfix.js', 'js/swup.js', 'js/vitals.js', 'js/offdex.js', 'js/oshi-home.js', 'js/gx.js', 'js/overlay.js', 'js/ytlink.js', 'js/songsearch.js', 'js/songpick.js', 'js/colframe.js', 'js/radio.js', 'js/viz.js', 'js/prefetch.js', 'js/offline.js', 'js/playguard.js', 'js/amp.js', 'js/gloss.js', 'js/hires.js', 'js/drama.js', 'js/storylog.js', 'js/krkana.js', 'js/karaoke.js', 'js/ktvscore.js', 'js/krparts.js', 'js/krsp.js', 'js/l2dclip.js', 'js/pet.js', 'js/oshi-share.js', 'js/oshi.js', 'js/audiotest.js', 'js/report.js', 'js/admhealth.js', 'js/whatsnew.js', 'js/tabbar.js', 'support.js', 'js/a11y.js', 'js/l2danim.js', 'js/artdl.js', 'js/pg-twpend.js', 'js/pg-twpend.min.js', 'js/pg-profile.js', 'js/pg-profile.min.js', 'js/pg-story2.js', 'js/pg-story2.min.js', 'js/mine.js', 'js/mine.min.js', 'js/social.js', 'js/social.min.js', 'js/admann.js', 'js/siteann.js', 'js/guide.js', 'js/listnav.js', 'js/race.js', 'js/race.min.js', 'js/stkexp.js', 'js/mkguide.js', 'js/l2drec.js', 'js/mobdb.js', 'js/honor.js', 'js/honor.min.js', 'js/pcard.js', 'js/pcard.min.js']
CODE = ['js/hcfg.js', 'js/offlv.js', 'js/csplay.js', 'js/csplay.min.js', 'js/csdiag.js', 'js/csdiag.min.js', 'js/csfun.js', 'js/csfun.min.js', 'js/sus.js', 'js/chartsim.js', 'js/chartsim.min.js', 'js/pg-chartsim.js', 'js/pg-chartsim.min.js', 'js/pg-songs.js', 'js/pg-songs.min.js', 'js/musicx.js', 'js/b30plus.js', 'js/starsel.js', 'js/stkclean.js', 'js/stkclean.min.js', 'js/sharecharts.js', 'js/sharecharts.min.js', 'js/pg-sharezone.js', 'js/pg-sharezone.min.js', 'js/wallart2.js', 'js/wallart2.min.js', 'js/wallart.js', 'js/wallart.min.js', 'js/pg-wallpaper.js', 'js/pg-wallpaper.min.js', 'js/pg-teampower.js', 'js/pg-teampower.min.js', 'js/pg-quiz.js', 'js/pg-quiz.min.js', 'js/pg-gachasim.js', 'js/pg-gachasim.min.js', 'js/pg-calc.js', 'js/pg-calc.min.js', 'js/pg-admin.js', 'js/pg-admin.min.js', 'js/pg-borderdb.js', 'js/pg-borderdb.min.js', 'js/pg-analysis.js', 'js/pg-analysis.min.js', 'js/pg-wlsup.js', 'js/pg-wlsup.min.js', 'js/pg-bot.js', 'js/pg-bot.min.js', 'js/pg-botadm.js', 'js/pg-botadm.min.js', 'js/pg-story.js', 'js/pg-story.min.js', 'js/pg-db.js', 'js/pg-db.min.js', 'js/haruki.js', 'js/i18n.js', 'js/help.js', 'js/maker.js', 'js/recap.js', 'js/wl3pow.js', 'js/car.js', 'js/car.min.js', 'js/mailset.js', 'js/app.js', 'js/app.min.js', 'js/ai.js', 'js/ai.min.js', 'js/core.js', 'js/gsearch.js', 'js/tips.js', 'js/haptics.js', 'js/admrate.js', 'js/rate.js', 'js/uxfix.js', 'js/swup.js', 'js/vitals.js', 'js/offdex.js', 'js/oshi-home.js', 'js/gx.js', 'js/overlay.js', 'js/ytlink.js', 'js/songsearch.js', 'js/songpick.js', 'js/colframe.js', 'js/radio.js', 'js/viz.js', 'js/prefetch.js', 'js/offline.js', 'js/playguard.js', 'js/amp.js', 'js/gloss.js', 'js/hires.js', 'js/drama.js', 'js/storylog.js', 'js/krkana.js', 'js/karaoke.js', 'js/ktvscore.js', 'js/krparts.js', 'js/krsp.js', 'js/l2dclip.js', 'js/pet.js', 'js/oshi-share.js', 'js/oshi.js', 'js/audiotest.js', 'js/report.js', 'js/admhealth.js', 'js/whatsnew.js', 'js/tabbar.js', 'support.js', 'js/a11y.js', 'js/l2danim.js', 'js/artdl.js', 'js/pg-twpend.js', 'js/pg-twpend.min.js', 'js/pg-profile.js', 'js/pg-profile.min.js', 'js/pg-story2.js', 'js/pg-story2.min.js', 'js/mine.js', 'js/mine.min.js', 'js/social.js', 'js/social.min.js', 'js/admann.js', 'js/siteann.js', 'js/guide.js', 'js/listnav.js', 'js/race.js', 'js/race.min.js', 'js/stkexp.js', 'js/mkguide.js', 'js/l2drec.js', 'js/mobdb.js', 'js/honor.js', 'js/honor.min.js', 'js/pcard.js', 'js/pcard.min.js']
CODE = ['js/hcfg.js', 'js/offlv.js', 'js/csplay.js', 'js/csplay.min.js', 'js/csdiag.js', 'js/csdiag.min.js', 'js/sus.js', 'js/chartsim.js', 'js/chartsim.min.js', 'js/pg-chartsim.js', 'js/pg-chartsim.min.js', 'js/pg-songs.js', 'js/pg-songs.min.js', 'js/musicx.js', 'js/b30plus.js', 'js/starsel.js', 'js/stkclean.js', 'js/stkclean.min.js', 'js/sharecharts.js', 'js/sharecharts.min.js', 'js/pg-sharezone.js', 'js/pg-sharezone.min.js', 'js/wallart2.js', 'js/wallart2.min.js', 'js/wallart.js', 'js/wallart.min.js', 'js/pg-wallpaper.js', 'js/pg-wallpaper.min.js', 'js/pg-teampower.js', 'js/pg-teampower.min.js', 'js/pg-quiz.js', 'js/pg-quiz.min.js', 'js/pg-gachasim.js', 'js/pg-gachasim.min.js', 'js/pg-calc.js', 'js/pg-calc.min.js', 'js/pg-admin.js', 'js/pg-admin.min.js', 'js/pg-borderdb.js', 'js/pg-borderdb.min.js', 'js/pg-analysis.js', 'js/pg-analysis.min.js', 'js/pg-wlsup.js', 'js/pg-wlsup.min.js', 'js/pg-bot.js', 'js/pg-bot.min.js', 'js/pg-botadm.js', 'js/pg-botadm.min.js', 'js/pg-story.js', 'js/pg-story.min.js', 'js/pg-db.js', 'js/pg-db.min.js', 'js/haruki.js', 'js/i18n.js', 'js/help.js', 'js/maker.js', 'js/recap.js', 'js/wl3pow.js', 'js/car.js', 'js/car.min.js', 'js/mailset.js', 'js/app.js', 'js/app.min.js', 'js/ai.js', 'js/ai.min.js', 'js/core.js', 'js/gsearch.js', 'js/tips.js', 'js/haptics.js', 'js/admrate.js', 'js/rate.js', 'js/uxfix.js', 'js/swup.js', 'js/vitals.js', 'js/offdex.js', 'js/oshi-home.js', 'js/gx.js', 'js/overlay.js', 'js/ytlink.js', 'js/songsearch.js', 'js/songpick.js', 'js/colframe.js', 'js/radio.js', 'js/viz.js', 'js/prefetch.js', 'js/offline.js', 'js/playguard.js', 'js/amp.js', 'js/gloss.js', 'js/hires.js', 'js/drama.js', 'js/storylog.js', 'js/krkana.js', 'js/karaoke.js', 'js/ktvscore.js', 'js/krparts.js', 'js/krsp.js', 'js/l2dclip.js', 'js/pet.js', 'js/oshi-share.js', 'js/oshi.js', 'js/audiotest.js', 'js/report.js', 'js/admhealth.js', 'js/whatsnew.js', 'js/tabbar.js', 'support.js', 'js/a11y.js', 'js/l2danim.js', 'js/artdl.js', 'js/pg-twpend.js', 'js/pg-twpend.min.js', 'js/pg-profile.js', 'js/pg-profile.min.js', 'js/pg-story2.js', 'js/pg-story2.min.js', 'js/mine.js', 'js/mine.min.js', 'js/social.js', 'js/social.min.js', 'js/admann.js', 'js/siteann.js', 'js/guide.js', 'js/listnav.js', 'js/race.js', 'js/race.min.js', 'js/stkexp.js', 'js/mkguide.js', 'js/l2drec.js', 'js/mobdb.js', 'js/honor.js', 'js/honor.min.js', 'js/pcard.js', 'js/pcard.min.js', 'js/isv.js']
CODE = ['js/hcfg.js', 'js/offlv.js', 'js/csplay.js', 'js/csplay.min.js', 'js/csdiag.js', 'js/csdiag.min.js', 'js/sus.js', 'js/chartsim.js', 'js/chartsim.min.js', 'js/pg-chartsim.js', 'js/pg-chartsim.min.js', 'js/pg-songs.js', 'js/pg-songs.min.js', 'js/musicx.js', 'js/b30plus.js', 'js/starsel.js', 'js/stkclean.js', 'js/stkclean.min.js', 'js/sharecharts.js', 'js/sharecharts.min.js', 'js/pg-sharezone.js', 'js/pg-sharezone.min.js', 'js/wallart2.js', 'js/wallart2.min.js', 'js/wallart.js', 'js/wallart.min.js', 'js/pg-wallpaper.js', 'js/pg-wallpaper.min.js', 'js/pg-teampower.js', 'js/pg-teampower.min.js', 'js/pg-quiz.js', 'js/pg-quiz.min.js', 'js/pg-gachasim.js', 'js/pg-gachasim.min.js', 'js/pg-calc.js', 'js/pg-calc.min.js', 'js/pg-admin.js', 'js/pg-admin.min.js', 'js/pg-borderdb.js', 'js/pg-borderdb.min.js', 'js/pg-analysis.js', 'js/pg-analysis.min.js', 'js/pg-wlsup.js', 'js/pg-wlsup.min.js', 'js/pg-bot.js', 'js/pg-bot.min.js', 'js/pg-botadm.js', 'js/pg-botadm.min.js', 'js/pg-story.js', 'js/pg-story.min.js', 'js/pg-db.js', 'js/pg-db.min.js', 'js/haruki.js', 'js/i18n.js', 'js/help.js', 'js/maker.js', 'js/recap.js', 'js/wl3pow.js', 'js/car.js', 'js/car.min.js', 'js/mailset.js', 'js/app.js', 'js/app.min.js', 'js/ai.js', 'js/ai.min.js', 'js/core.js', 'js/gsearch.js', 'js/tips.js', 'js/haptics.js', 'js/admrate.js', 'js/rate.js', 'js/uxfix.js', 'js/swup.js', 'js/vitals.js', 'js/offdex.js', 'js/oshi-home.js', 'js/gx.js', 'js/overlay.js', 'js/ytlink.js', 'js/songsearch.js', 'js/songpick.js', 'js/colframe.js', 'js/radio.js', 'js/viz.js', 'js/prefetch.js', 'js/offline.js', 'js/playguard.js', 'js/amp.js', 'js/gloss.js', 'js/hires.js', 'js/drama.js', 'js/storylog.js', 'js/krkana.js', 'js/karaoke.js', 'js/ktvscore.js', 'js/krparts.js', 'js/krsp.js', 'js/l2dclip.js', 'js/pet.js', 'js/oshi-share.js', 'js/oshi.js', 'js/audiotest.js', 'js/report.js', 'js/admhealth.js', 'js/whatsnew.js', 'js/tabbar.js', 'support.js', 'js/a11y.js', 'js/l2danim.js', 'js/artdl.js', 'js/pg-twpend.js', 'js/pg-twpend.min.js', 'js/pg-profile.js', 'js/pg-profile.min.js', 'js/pg-story2.js', 'js/pg-story2.min.js', 'js/mine.js', 'js/mine.min.js', 'js/social.js', 'js/social.min.js', 'js/admann.js', 'js/siteann.js', 'js/guide.js', 'js/listnav.js', 'js/race.js', 'js/race.min.js', 'js/racex.js', 'js/racex.min.js', 'js/stkexp.js', 'js/mkguide.js', 'js/l2drec.js', 'js/mobdb.js', 'js/honor.js', 'js/honor.min.js', 'js/pcard.js', 'js/pcard.min.js', 'js/himusic.js', 'js/himusicback.js', 'js/hichar.js', 'js/hi.js', 'js/hikeys.js', 'js/hikeys-guide.js', 'js/hibridge.js', 'js/hichart-build.js', 'js/hichart-more.js', 'js/hiview.js', 'js/hidock.js', 'js/hifb.js', 'js/hicar.js', 'js/hipage.js', 'js/hientry.js', 'js/nameic.js', 'js/bgm.js', 'js/speak.js', 'js/sayset.js', 'js/hivoice.js', 'js/voiceui.js', 'js/voice.js']



STAMPS = 'data/stamps.js'
# 每一頁的模板（templates/<頁>.html）：殼層 app.html 用 <sc-tpl src="templates/x.html?v=…"> 進頁才抓。
# 模板裡引用的資源跟 HTML 一樣要戳記；模板自己的雜湊再戳進 app.html
TPL_DIR = 'templates'


def templates():
    return sorted((ROOT / TPL_DIR).glob('*.html')) if (ROOT / TPL_DIR).is_dir() else []


def stamps_text():
    """data/ 底下（第一層）每個 .js 的雜湊，給前端的 scData() 查。
    另附 SC_DATA_AT：每個檔內容最近一次變動的日期（台北）——雜湊跟上次一樣就沿用上次的日期，變了才寫今天。
    「系統狀態」頁用它顯示資料多久沒更新，不必再抓任何東西。"""
    m = {p.name: digest(p) for p in sorted((ROOT / 'data').glob('*.js')) if p.relative_to(ROOT).as_posix() != STAMPS}
    old_v, old_at = {}, {}
    st = ROOT / STAMPS
    if st.is_file():
        import json
        txt = st.read_text(encoding='utf-8')
        mv = re.search(r'self\.SC_DATA_V=(\{.*?\});', txt)
        ma = re.search(r'self\.SC_DATA_AT=(\{.*?\});', txt)
        try:
            old_v = json.loads(mv.group(1)) if mv else {}
            old_at = json.loads(ma.group(1)) if ma else {}
        except ValueError:
            old_v, old_at = {}, {}
    import datetime
    today = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=8)).strftime('%Y-%m-%d')
    at = {k: (old_at.get(k) if old_v.get(k) == v and old_at.get(k) else today) for k, v in m.items()}
    body = ','.join(f'"{k}":"{v}"' for k, v in m.items())
    body_at = ','.join(f'"{k}":"{v}"' for k, v in at.items())
    return ('/* 由 tools/stamp-assets.py 產生，勿手改。資料檔的內容雜湊：程式用 scData(檔名) 組出帶 ?v= 的網址。\n'
            '   這個檔走 must-revalidate（vercel.json），每日資料更新只改這裡，主程式與 app.html 不用換戳記。\n'
            '   SC_DATA_AT：各檔內容最近一次變動的日期（台北），給「系統狀態」頁看資料多久沒更新。 */\n'
            f'self.SC_DATA_V={{{body}}};\n'
            f'self.SC_DATA_AT={{{body_at}}};\n')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()[:10]


def collect(only=None):
    """回傳 {相對路徑: 雜湊}。only 給定時只收那些目錄。"""
    out = {}
    for d in (only or ASSET_DIRS):
        base = ROOT / d
        if not base.is_dir():
            continue
        for p in sorted(base.rglob('*')):
            if p.is_file() and p.suffix in ('.js', '.css') and p.relative_to(ROOT).as_posix() != STAMPS:
                out[p.relative_to(ROOT).as_posix()] = digest(p)
    if only is None:
        for f in ASSET_FILES:
            p = ROOT / f
            if p.is_file():
                out[f] = digest(p)
    return out


REF = re.compile(r'(["\'])((?:\./|/)?([A-Za-z0-9._][A-Za-z0-9._/-]*))(\?v=[0-9a-f]+)?\1')


def restamp(path, assets, only_existing=False, dry=False):
    """把 path 裡對這些資源的引用重新戳上版本。有改到回 True。

    only_existing=True 時「只更新已經有 ?v= 的地方,絕不替沒戳記的網址加上戳記」。
    程式碼檔一定要用這個模式,因為裡面的裸網址是刻意的:
      - data/billing.js 與 data/b30-consts.js 走 vercel.json 的 must-revalidate,
        每天重建,加了一年期 immutable 的戳記反而會讓瀏覽器黏住舊資料
      - data/cards-index.js 自己接了 12 小時的時間桶,再加一個 ?v= 會變成
        「?v=雜湊?v=時間」這種壞掉的網址
    HTML 那邊則是所有引用本來就都該有戳記,可以直接補。
    """
    if not path.is_file():
        return False
    src = path.read_text(encoding='utf-8')
    in_js = only_existing and path.parent == ROOT / 'js'

    def put(m):
        rel = m.group(3)
        h = assets.get(rel)
        # js/ 裡的檔案用 './mic.js?v=…' 引用同資料夾的檔：一樣要換戳記，不然瀏覽器會一年都拿舊檔
        if h is None and in_js and m.group(2).startswith('./') and '/' not in rel:
            h = assets.get('js/' + rel)
        if h is None or (only_existing and not m.group(4)):
            return m.group(0)
        return f'{m.group(1)}{m.group(2)}?v={h}{m.group(1)}'

    # 一次掃完整份檔，不要每個資源各掃一遍（資源有幾百個、檔案有 1 MB，逐一掃要一分鐘）
    new = REF.sub(put, src)
    if new != src:
        if not dry:
            path.write_text(new, encoding='utf-8')
        return True
    return False


def check_min():
    """app.html 載 js/app.min.js、app.js 動態載 js/ai.min.js、js/car.min.js 與頁面模組 js/pg-*.min.js；每個壓縮檔的檔頭都記著來源的雜湊
    （去掉 ?v= 戳記算的）。對不上代表改了來源沒重新壓縮 —— 直接失敗，別讓舊程式碼上線。"""
    pg = tuple(sorted(p.stem for p in (ROOT / 'js').glob('pg-*.js') if not p.name.endswith('.min.js')))   # 頁面模組（js/pg-*.js）
    for name in ('app', 'ai', 'car', 'stkclean', 'csplay', 'csdiag', 'csfun', 'chartsim', 'racex') + pg:
        src, out = ROOT / 'js' / f'{name}.js', ROOT / 'js' / f'{name}.min.js'
        if not out.is_file():
            continue
        want = hashlib.sha256(re.sub(r'\?v=[0-9a-f]+', '', src.read_text(encoding='utf-8')).encode('utf-8')).hexdigest()[:10]
        m = re.match(r'/\*! src=([0-9a-f]+) \*/', out.read_text(encoding='utf-8', errors='ignore')[:64])
        if not m or m.group(1) != want:
            return f'js/{name}.min.js 不是由目前的 js/{name}.js 壓出來的（檔頭 {m.group(1) if m else "缺"} != {want}），請先跑 python3 tools/build-min.py'
    return None


def main():
    check_only = '--check' in sys.argv
    err = check_min()
    if err:
        print(err, file=sys.stderr)
        return 1
    # 第一輪:先把 data / css / vendor 的戳記寫進程式碼檔。
    # 這一輪會改動 js/app.js 之類的檔案,所以它們的雜湊要等這輪做完才算得準。
    # 也要含 js:js/app.js 會用 ?v= 引用 js/core.js。core.js 不反過來引用 app.js,
    # 所以先算 core.js 的雜湊再改 app.js 不會有循環。
    st_path, st_new = ROOT / STAMPS, stamps_text()
    stamps_changed = not st_path.is_file() or st_path.read_text(encoding='utf-8') != st_new
    if stamps_changed and not check_only:
        st_path.write_text(st_new, encoding='utf-8')
    # 程式碼檔之間會一層套一層引用（js/radio.js ← js/amp.js ← js/gx.js ← js/app.js），每一輪只能往上傳一層，
    # 所以重複到沒有檔案再變為止（--check 不改檔，跑一輪就好）
    code_changed = []
    for _ in range(8):
        data_assets = collect(['data', 'css', 'vendor', 'js'])
        ch = [f for f in CODE if restamp(ROOT / f, data_assets, only_existing=True, dry=check_only)]
        code_changed += [f for f in ch if f not in code_changed]
        if check_only or not ch:
            break

    # 第二輪:所有資源(含剛被改過的程式碼檔)的戳記寫進 HTML。
    assets = collect()
    if not assets:
        print('找不到任何資源檔', file=sys.stderr)
        return 1
    tpl_changed = [p.relative_to(ROOT).as_posix() for p in templates() if restamp(p, assets, dry=check_only)]
    # 模板改完再算它們的雜湊，連同其他資源一起戳進 HTML（app.html 的 <sc-tpl src>）
    assets.update({p.relative_to(ROOT).as_posix(): digest(p) for p in templates()})
    # 模板裡也可能引用別的模板（彈窗模板 m-song.html 裡的 song-more.html）：帶著模板雜湊再戳幾輪，直到不再變
    for _ in range(3):
        more = [p.relative_to(ROOT).as_posix() for p in templates() if restamp(p, assets, dry=check_only)]
        if not more:
            break
        tpl_changed += [x for x in more if x not in tpl_changed]
        assets.update({p.relative_to(ROOT).as_posix(): digest(p) for p in templates()})
        if check_only:
            break
    changed = tpl_changed + [n for n in HTML if restamp(ROOT / n, assets, dry=check_only)]
    # sw.js 的 BUILD＝app.html 的雜湊：殼層引用了主程式、樣式、模板的戳記，任何一個換了它就變，
    # sw.js 跟著變，瀏覽器才會裝新的 SW，開著的分頁收到 controllerchange 後提示「有新版本」（js/swup.js）
    swf = ROOT / 'sw.js'
    if swf.is_file() and (ROOT / 'app.html').is_file():
        txt = swf.read_text(encoding='utf-8')
        new = re.sub(r"const BUILD = '[^']*';", "const BUILD = '" + digest(ROOT / 'app.html') + "';", txt, count=1)
        if new != txt:
            changed.append('sw.js')
            if not check_only:
                swf.write_text(new, encoding='utf-8')

    print(f'資源 {len(assets)} 個：')
    for rel, h in assets.items():
        print(f'  {rel:32s} v={h}')
    print(f'更新的程式碼檔：{", ".join(code_changed) if code_changed else "無（已是最新）"}')
    print(f'更新的 HTML：{", ".join(changed) if changed else "無（已是最新）"}')
    print(f'{STAMPS}：{"已更新" if stamps_changed else "已是最新"}')

    # 收尾驗證:掃過所有帶戳記的引用,對不上就讓這支失敗。
    # 戳記過期是會靜靜壞掉的那種問題 —— 使用者拿到一年期快取裡的舊檔,
    # 畫面上看起來一切正常,只是新功能就是不出現。寧可在這裡紅掉。
    stale = []
    for name in HTML + CODE + [p.relative_to(ROOT).as_posix() for p in templates()]:
        f = ROOT / name
        if not f.is_file():
            continue
        for m in re.finditer(r'((?:data|js|css|vendor)/[A-Za-z0-9._-]+\.(?:js|css)|templates/[A-Za-z0-9._-]+\.html)\?v=([0-9a-f]+)', f.read_text(encoding='utf-8')):
            rel, ver = m.group(1), m.group(2)
            t = ROOT / rel
            if not t.is_file():
                stale.append(f'{name}: 引用了不存在的 {rel}')
            elif digest(t) != ver:
                stale.append(f'{name}: {rel} 戳記 {ver} != 實際 {digest(t)}')
    if stale:
        print('\n還有對不上的戳記：', file=sys.stderr)
        for line in sorted(set(stale)):
            print('  ' + line, file=sys.stderr)
        return 1
    # 資料檔不再把戳記寫死在程式碼裡（改用 scData()），寫死的會讓每日重建時主程式跟著換新，擋下來
    for name in CODE:
        f = ROOT / name
        if f.is_file() and name.endswith('.js') and not name.endswith('.min.js'):
            for m in re.finditer(r'["\'](?:\./|/)?(data/[A-Za-z0-9._-]+\.js)\?v=[0-9a-f]+["\']', f.read_text(encoding='utf-8')):
                if m.group(1) == 'data/ai-providers.js':   # 手動查證、不是每天重建；要靜態 import，不能用 scData()
                    continue
                stale.append(f'{name}: {m.group(1)} 的戳記寫死在程式碼裡，請改用 scData(\'{m.group(1)[5:]}\')')
    if stale:
        print('\n資料檔戳記寫死：', file=sys.stderr)
        for line in sorted(set(stale)):
            print('  ' + line, file=sys.stderr)
        return 1
    if check_only and (code_changed or changed or stamps_changed):
        print('戳記過期（--check 模式不改檔）：請跑 python3 tools/stamp-assets.py 後再提交', file=sys.stderr)
        return 1
    print('戳記一致性檢查：通過')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
