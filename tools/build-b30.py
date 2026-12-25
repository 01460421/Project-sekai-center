#!/usr/bin/env python3
"""從「プロセカAP難易度表」(EMERALD;v32 以前叫 PENTATONIC,v33 起作者改名並搬到新試算表。線上試算表＋repo 內釘選版 tools/src/pentatonic-pin.json 取較新者)產生 data/b30-consts.js(B30 產生器用定數表)。

資料源:
  - 難易度表試算表(公開 Google Sheet,xlsx 匯出):難易度表(MAS)/難易度表(APD) 兩分頁
    定數為 AP 難度基準(注意事項原文),曲名為日文原名
  - JP master musics.json:曲名 → musicId/封面 assetbundleName(台服曲名同日服)
  - TC master musics.json + musicDifficulties.json:過濾台服已實裝曲池、取遊戲內 Lv

輸出 window.B30_CONSTS = { builtAt, source, url, charts:[{id,d,lv,c,jkt,t}] }
  url = 實際採用的試算表網址(頁面的來源連結)
  at = 台服上線時間(毫秒),只有還沒上線的譜面才有;前端比現在時間,到了就自動算已上線
  d = master|append,c = 定數(float),lv = 遊戲內表記 Lv

內容沒變就不寫檔(builtAt 除外),CI 才不會空提交。重跑:

    python3 tools/build-b30.py
    python3 tools/stamp-assets.py
"""
import json
import pathlib
import re
import sys
import time
import unicodedata
import urllib.request
import zipfile
import io

# 作者每出一版就開一張新試算表(EMERALD v33 → v34 …)。由新到舊依序試,抓到第一張能用的就用;
# 版號從試算表標題(「スプシ用AP難易度表EMERALD v34」)讀。舊表 18HtlXNRxPrTMFMGfUnrLAiF3k1UjjkedSmlRX2GmLzU(PENTATONIC)停在 V32。
SHEET_IDS = [
    '1SJTwjOtlwrXkF2DfVuefgnWLPl7HW6ak6VTEEfzJAck',   # EMERALD v34(2026/11)
    '1MU1FlzTZ8mX91kjyHBFTIIP7s3oFSRGpvgLjZLP1BUw',   # EMERALD v33
]
SHEET_URL = 'https://docs.google.com/spreadsheets/d/{}/export?format=xlsx'
SHEET = SHEET_URL.format(SHEET_IDS[0])
JP = 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main'
from tc_source import TC, TC_SW, tc_json  # 台服 master：Haruki 為主，缺檔退回 Sekai-World
# 台服官方不翻譯曲名(master title=日文原名);中文譯名採 Sekai Viewer 社群翻譯(非官方)
I18N = 'https://raw.githubusercontent.com/Sekai-World/sekai-i18n/main'
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'b30-consts.js'
# 釘選版:作者釋出新版 xlsx 時線上試算表往往還停在舊版(V32 時線上仍是 V31),
# 把本機 xlsx 解析成小 JSON 釘在 repo 裡,線上版追上(含所有釘選曲目)前以釘選版為準。
# 更新方式:python3 tools/build-b30.py --pin '/path/to/スプシ用AP難易度表EMERALD v34.xlsx'
# (檔名沿用 pentatonic-pin.json,內容是 EMERALD 版;版號取檔名裡的 v 加數字)
PIN = ROOT / 'tools' / 'src' / 'pentatonic-pin.json'
# EXPERT(紅譜)定數:英語圈社群的「39s Chart Constants」試算表(JP 分頁),pjskb30、Unibot 系的 B30 都用這張。
# 本站的 EXPERT 定數規則仍是「遊戲等級 .0」(c 欄);這張表的值另外放在 x 欄,前端給使用者自選要不要採用。
X_SHEET = 'https://docs.google.com/spreadsheets/d/1B8tX9VL2PcSJKyuHFVd2UT_8kYlY4ZdwHwg9MfWOPug/export?format=csv&gid=1855810409'
X_SOURCE = '39s Chart Constants (JP)'


def get(url, binary=False):
    if not binary and url.startswith((TC, TC_SW)):
        return tc_json(url, 60)
    req = urllib.request.Request(url, headers={'user-agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
    return data if binary else json.loads(data)


def norm(t):
    """曲名正規化:全半形/大小寫/空白/常見異體符號差異都吃掉。"""
    t = unicodedata.normalize('NFKC', str(t)).lower()
    t = re.sub(r'[\s　]+', '', t)
    for a, b in [('’', "'"), ('‘', "'"), ('”', '"'), ('“', '"'), ('〜', '~'), ('～', '~'),
                 ('！', '!'), ('？', '?'), ('（', '('), ('）', ')'), ('。', '.'), ('、', ','),
                 ('×', 'x'), ('☆', ''), ('★', ''), ('♪', ''), ('・', ''), ('･', ''),
                 ('=', ''), ('＝', ''), ('-', ''), ('－', ''), ('—', ''), ('ー', 'ー')]:
        t = t.replace(a, b)
    return t


ROMAN = {'I': 1, 'II': 2, 'III': 3, 'IV': 4, 'V': 5, 'VI': 6, 'VII': 7, 'VIII': 8, 'IX': 9, 'X': 10}


def parse_const(raw):
    """定數欄 → (定數, 細分記號數) 或 None(看不懂)。
    舊表記:32.5、32.5+、32.5++(+ 是同一個 0.1 帶內的細分,++ 更難),後面可能帶 (↑)(↓)、- 之類註記。
    新表記(官方加入「XX+」等級之後,作者的說明):
      ・原本的細分記號「+」改成「#」(因為 + 被官方等級用掉了)
      ・官方 XX+ 等級的定數寫成「XX+羅馬數字N」,代表原本的 XX.(N-1)
      例:32+VI# = 32.5+、32+VI = 32.5、32+X## = 32.9++、32+I = 32.0
    羅馬數字收半形 I/V/X 與全形 Ⅰ～Ⅹ(NFKC 會轉成半形);全形「＋」「＃」也一樣。
    「32+」這種只有官方等級、沒有羅馬數字的寫法無法換算成定數,回 None(跳過)。"""
    s = unicodedata.normalize('NFKC', str(raw or '')).strip()
    m = re.match(r'^(\d{1,2})\s*\+?\s*([IVX]+)(?![A-Za-z])\s*([#+]*)', s, re.I)
    if m:
        n = ROMAN.get(m.group(2).upper())
        if not n:
            return None
        return round(int(m.group(1)) + (n - 1) / 10, 1), min(2, len(m.group(3)))
    if re.match(r'^\d+\s*\+', s):          # 「32+」:新表記的官方等級本身,沒有細分數字
        return None
    m = re.match(r'^(\d+(?:\.\d+)?)\s*([#+]*)', s)
    if not m:
        return None
    return float(m.group(1)), min(2, len(m.group(2)))


def parse_sheet(xlsx_bytes):
    """回傳 {'master': [(title, const)], 'append': [...]}"""
    z = zipfile.ZipFile(io.BytesIO(xlsx_bytes))
    ss = []
    try:
        sx = z.read('xl/sharedStrings.xml').decode('utf-8')
        for m in re.finditer(r'<si>(.*?)</si>', sx, re.S):
            import html as _h
            ss.append(_h.unescape(re.sub(r'<[^>]+>', '', m.group(1))))
    except KeyError:
        pass
    wb = z.read('xl/workbook.xml').decode('utf-8')
    rels = z.read('xl/_rels/workbook.xml.rels').decode('utf-8')
    rid2file = dict(re.findall(r'Id="(rId\d+)" Type="[^"]*worksheet" Target="(worksheets/sheet\d+\.xml)"', rels))
    name2rid = dict(re.findall(r'<sheet [^>]*name="([^"]+)"[^>]*r:id="(rId\d+)"', wb))

    def rows_of(sheet_name):
        rid = name2rid.get(sheet_name)
        if not rid:
            return []
        xml = z.read('xl/' + rid2file[rid]).decode('utf-8')
        out = []
        for rm in re.finditer(r'<row[^>]*>(.*?)</row>', xml, re.S):
            cells = {}
            for cm in re.finditer(r'<c r="([A-Z]+)\d+"(?:[^>]* t="(\w+)")?[^>]*>(?:<f>.*?</f>)?(?:<v>([^<]*)</v>)?</c>', rm.group(1), re.S):
                col, t, v = cm.group(1), cm.group(2), cm.group(3)
                if v is None:
                    continue
                cells[col] = ss[int(v)] if t == 's' and v.isdigit() else v
            out.append(cells)
        return out

    res = {}
    for key, sheet_name in [('master', '難易度表(MAS)'), ('append', '難易度表(APD)')]:
        lst = []
        for r in rows_of(sheet_name):
            title = (r.get('C') or '').strip()
            raw = str(r.get('H') or '')
            # 定數欄是文字:舊表記 32.5+/32.5++,新表記 32+VI#(見 parse_const)
            pc = parse_const(raw)
            if not title or not pc or title == '曲名':
                if title and title != '曲名' and raw.strip():
                    print(f'  看不懂的定數:{title} {raw!r}')
                continue
            # 數字曲名被 xlsx 存成浮點:「39」→39.0、「0.0000034」→3.4E-6,還原成原字串
            if re.match(r'^\d+\.0$', title):
                title = title[:-2]
            elif re.match(r'^[\d.]+E-?\d+$', title, re.I):
                from decimal import Decimal
                title = format(Decimal(title), 'f')
            lst.append((title, pc[0], pc[1]))
        res[key] = lst
        print(f'{sheet_name}:{len(lst)} 譜面')
    return res


def load_x_consts():
    """39s 表的 EXPERT 定數:回傳 {日服 musicId: 定數}。
    抓不到或格式變了就沿用上一版 data 檔裡的 x,連上一版都沒有才回空表(前端的開關會顯示沒資料)。"""
    try:
        import csv
        raw = get(X_SHEET, binary=True).decode('utf-8-sig')
        out = {}
        for r in csv.DictReader(io.StringIO(raw)):
            if (r.get('Difficulty') or '').strip() != 'Expert':
                continue
            try:
                out[int(float(r['Song ID']))] = round(float(r['Constant']), 1)
            except (KeyError, ValueError, TypeError):
                continue
        if len(out) < 300:
            raise ValueError(f'Expert 列只有 {len(out)} 筆,欄位可能變了')
        print(f'39s 定數表:EXPERT {len(out)} 筆')
        return out
    except Exception as ex:
        print(f'39s 定數表抓取失敗({ex}),沿用上一版的 x')
        old = {}
        if OUT.exists():
            m = re.search(r'window\.B30_CONSTS\s*=\s*(\{.*\});?\s*$', OUT.read_text(encoding='utf-8'), re.S)
            if m:
                try:
                    for c in json.loads(m.group(1)).get('charts', []):
                        if c.get('d') == 'expert' and c.get('x') is not None:
                            old[c['id']] = c['x']
                except Exception:
                    pass
        return old


def write_pin(xlsx_path):
    """把本機 xlsx 解析成釘選 JSON(版本號取檔名裡的 v 加數字,例如 v32)。"""
    xp = pathlib.Path(xlsx_path)
    m = re.search(r'[vV](\d+)', xp.stem)
    ver = int(m.group(1)) if m else 0
    sheet = parse_sheet(xp.read_bytes())
    PIN.parent.mkdir(parents=True, exist_ok=True)
    PIN.write_text(json.dumps({'version': ver, 'file': xp.name,
                               'master': sheet['master'], 'append': sheet['append']},
                              ensure_ascii=False, indent=0), encoding='utf-8')
    print(f'釘選 V{ver}:{xp.name} → {PIN.relative_to(ROOT)}(MAS {len(sheet["master"])}/APD {len(sheet["append"])})')


def load_pin():
    if not PIN.exists():
        return None
    try:
        d = json.loads(PIN.read_text(encoding='utf-8'))
        return {'version': int(d.get('version') or 0),
                'master': [tuple(x) for x in d.get('master', [])],
                'append': [tuple(x) for x in d.get('append', [])]}
    except Exception as ex:
        print(f'釘選檔讀取失敗({ex}),改用線上版')
        return None


def load_online():
    """由新到舊試 SHEET_IDS,回傳 (難易度表, 版號或 0, 試算表 id)。版號讀試算表標題,讀不到就是 0。"""
    last = None
    for sid in SHEET_IDS:
        try:
            sheet = parse_sheet(get(SHEET_URL.format(sid), binary=True))
            if len(sheet.get('master', [])) < 300:
                raise ValueError(f"MAS 只有 {len(sheet.get('master', []))} 譜面")
        except Exception as ex:
            print(f'試算表 {sid[:10]}… 讀取失敗({ex}),改試下一張')
            last = ex
            continue
        ver = 0
        try:
            req = urllib.request.Request(f'https://docs.google.com/spreadsheets/d/{sid}/htmlview', headers={'user-agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(req, timeout=30) as r:
                m = re.search(r'EMERALD\s*[vV](\d+)', r.read(200000).decode('utf-8', 'ignore'))
            ver = int(m.group(1)) if m else 0
        except Exception:
            pass
        print(f'線上難易度表:EMERALD v{ver or "?"}({sid[:10]}…)')
        return sheet, ver, sid
    raise SystemExit(f'所有難易度表都讀不到:{last}')


def merge_pin(sheet, pin, online_ver=0):
    """線上版已涵蓋釘選版全部曲目 → 線上版較新或相同,用線上版;
    否則線上版還是舊版 → 以線上版為底、釘選版覆蓋並補上新曲。回傳 (sheet, 來源標籤)。"""
    if not pin or not pin['version']:
        return sheet, (f'EMERALD V{online_ver} プロセカAP難易度表' if online_ver else 'EMERALD プロセカAP難易度表')
    ver = f"V{pin['version']}"
    online_has = {k: {norm(t) for t, _, _ in sheet.get(k, [])} for k in ('master', 'append')}
    covered = all({norm(t) for t, _, _ in pin[k]} <= online_has[k] for k in ('master', 'append'))
    if covered:
        print(f'線上版已含釘選 {ver} 全部曲目,採線上版')
        if online_ver >= pin['version']:
            return sheet, f'EMERALD V{online_ver} プロセカAP難易度表'
        return sheet, f'EMERALD {ver}+ プロセカAP難易度表'
    merged = {}
    n_over = n_add = 0
    for k in ('master', 'append'):
        by = {norm(t): (t, c, p) for t, c, p in sheet.get(k, [])}
        for t, c, p in pin[k]:
            key = norm(t)
            if key in by:
                if by[key][1:] != (c, p):
                    n_over += 1
            else:
                n_add += 1
            by[key] = (t, c, p)
        merged[k] = list(by.values())
    print(f'線上版落後釘選 {ver}:覆蓋 {n_over} 筆定數、新增 {n_add} 譜面')
    return merged, f'EMERALD {ver} プロセカAP難易度表'


def zh_titles(tw, cn):
    """中文譯名(B30 曲名、星圖、歌曲清單共用):網站是繁中,不能出現簡體字。
    繁中社群譯名優先;只有簡中譯名的曲目用 OpenCC(簡→繁,台灣用字)轉成繁體。
    沒裝 OpenCC(pip install opencc-python-reimplemented)時,只有簡中的曲目不給譯名 → 前端顯示日文原名;
    繁中譯名也過一次轉換,因為社群繁中檔偶爾混了簡體字(「火花 -重制版-」)。"""
    try:
        from opencc import OpenCC
        cc = OpenCC('s2tw').convert
    except Exception:
        cc = None
        print('沒有 OpenCC:只有簡中譯名的曲目改顯示日文原名')
    out = {}
    for src, conv in ((cn, True), (tw, False)):
        for k, v in (src or {}).items():
            v = (v or '').strip()
            if not v:
                continue
            if cc:
                v = cc(v)
            elif conv:
                continue
            out[int(k)] = v
    return out


def main():
    sheet, online_ver, sid = load_online()
    sheet, source = merge_pin(sheet, load_pin(), online_ver)
    jp_musics = get(f'{JP}/musics.json')
    jp_diffs = get(f'{JP}/musicDifficulties.json')
    tc_musics = get(f'{TC}/musics.json')
    tc_diffs = get(f'{TC}/musicDifficulties.json')
    # 中文譯名:繁中優先、簡中補缺(皆為社群翻譯,簡中一律轉繁體,見 zh_titles);抓不到就全部保留日文
    zh = {}
    try:
        zh = zh_titles(get(f'{I18N}/zh-TW/music_titles.json'), get(f'{I18N}/zh-CN/music_titles.json'))
    except Exception as ex:
        zh = {}
        print(f'譯名抓取失敗({ex}),曲名保留日文')

    # 同名曲要保留全部候選:「初音ミクの激唱」JP 有 id 131(MAS)與 388(APD)兩筆,
    # 只留第一筆會讓 APPEND 那張永遠對不到,譜面就此消失
    by_norm = {}
    for mu in jp_musics:
        by_norm.setdefault(norm(mu['title']), []).append(mu)
    # 台服先行實裝曲在台服 master 是另一組獨立 id(11xxx),與日服 id 對不起來,
    # 只靠 id 比對會把它誤判成「日服限定」,而且 est 路徑又會把台服那筆補進來 → 同譜面兩列。
    # 所以 fallback 前先用曲名查台服曲池。
    tc_by_norm = {}
    for mu in tc_musics:
        tc_by_norm.setdefault(norm(mu['title']), []).append(mu)
    tc_ids = {mu['id'] for mu in tc_musics}
    lv = {}
    for d in tc_diffs:
        lv[(d['musicId'], d['musicDifficulty'])] = d['playLevel']
    jp_lv = {}
    for d in jp_diffs:
        jp_lv[(d['musicId'], d['musicDifficulty'])] = d['playLevel']

    charts = []
    unmatched, jp_only = [], 0
    for dkey in ('master', 'append'):
        for title, const, plus in sheet[dkey]:
            cands = by_norm.get(norm(title))
            if not cands:
                unmatched.append(title)
                continue
            # 同名多筆時挑「台服真的有這個難度」的那一筆;台服沒有 → 收成日服限定(jp=1)
            mu = next((m for m in cands if m['id'] in tc_ids and (m['id'], dkey) in lv), None)
            jp_mark = 0
            if not mu:
                # 台服先行曲:id 對不到,但曲名在台服曲池且有這個難度 → 台服玩得到,用台服那筆
                mu = next((m for m in tc_by_norm.get(norm(title), []) if (m['id'], dkey) in lv), None)
            if not mu:
                mu = next((m for m in cands if (m['id'], dkey) in jp_lv), None)
                if not mu:
                    unmatched.append(title)
                    continue
                jp_mark = 1
                jp_only += 1
            row = {
                'id': mu['id'], 'd': dkey,
                'lv': lv[(mu['id'], dkey)] if not jp_mark else jp_lv[(mu['id'], dkey)],
                'c': const,
                'jkt': mu['assetbundleName'], 't': mu['title'],
            }
            if jp_mark:
                row['jp'] = 1   # 日服限定(台服未實裝):前端標示,可切換顯示
            if plus:
                row['p'] = plus   # 「+」數(1 或 2):三位小數模式換算 +p/30
            tr = zh.get(mu['id'])
            if tr and tr.strip() and tr.strip() != mu['title']:
                row['tc'] = tr.strip()   # 社群中文譯名(顯示用;搜尋中日皆可)
            charts.append(row)

    # EXPERT 高難度(Lv28~32):EMERALD 難易度表只收 MASTER/APPEND,沒有 EXPERT 定數。
    # 本站規則「定數用 .0」—— 直接拿遊戲內等級當定數(Lv29 → 29.0),不做任何推估,
    # 所以不標 e=1(那是「推估」的意思,這裡是明確規則)。
    # x 欄＝39s 表的 EXPERT 定數(有就放),前端開關決定 B30 用 c 還是 x。
    tc_by_id = {mu['id']: mu for mu in tc_musics}
    xmap = load_x_consts()
    EXP_MIN, EXP_MAX = 28, 32
    exp_n = exp_x = 0
    for d in tc_diffs:
        if d['musicDifficulty'] != 'expert':
            continue
        if not (EXP_MIN <= d['playLevel'] <= EXP_MAX):
            continue
        mu = tc_by_id.get(d['musicId'])
        if not mu:
            continue
        row = {
            'id': mu['id'], 'd': 'expert', 'lv': d['playLevel'],
            'c': float(d['playLevel']),           # 定數＝等級，整數 .0
            'jkt': mu['assetbundleName'], 't': mu['title'],
        }
        if mu['id'] in xmap:
            row['x'] = xmap[mu['id']]
            exp_x += 1
        tr = zh.get(mu['id'])
        if tr and tr.strip() and tr.strip() != mu['title']:
            row['tc'] = tr.strip()
        charts.append(row)
        exp_n += 1

    # 39s 表有、台服還沒實裝的 EXPERT(日服新 31 等):Lv28~32 也收進來,標 jp=1。
    # 台服先行曲在台服是另一組 id,先用曲名查台服曲池,查得到就不算日服限定。
    jp_by_id = {mu['id']: mu for mu in jp_musics}
    exp_jp = 0
    for mid, xv in xmap.items():
        mu = jp_by_id.get(mid)
        if not mu or mid in tc_ids or tc_by_norm.get(norm(mu['title'])):
            continue
        lvl = jp_lv.get((mid, 'expert'))
        if lvl is None or not (EXP_MIN <= lvl <= EXP_MAX):
            continue
        row = {
            'id': mu['id'], 'd': 'expert', 'lv': lvl, 'c': float(lvl),
            'jkt': mu['assetbundleName'], 't': mu['title'], 'jp': 1, 'x': xv,
        }
        tr = zh.get(mu['id'])
        if tr and tr.strip() and tr.strip() != mu['title']:
            row['tc'] = tr.strip()
        charts.append(row)
        exp_jp += 1
    print(f'EXPERT{EXP_MIN}-{EXP_MAX}:台服 {exp_n} 張(39s 有定數 {exp_x})、日服限定 {exp_jp} 張')

    # 台服有、但難易度表沒有的譜面(英服來源曲等:日服未實裝,EMERALD 表自然不會收)
    # → 用遊戲內等級（.0）推估（日服沒有的歌慣例視作 .0）,標 e=1 讓前端顯示「推估」並可排除
    have = {(c['id'], c['d']) for c in charts}
    est = []
    for d in tc_diffs:
        key = (d['musicId'], d['musicDifficulty'])
        if d['musicDifficulty'] not in ('master', 'append') or key in have:
            continue
        mu = tc_by_id.get(d['musicId'])
        if not mu:
            continue
        row = {
            'id': mu['id'], 'd': d['musicDifficulty'], 'lv': d['playLevel'],
            'c': round(d['playLevel'] + 0.0, 1), 'jkt': mu['assetbundleName'],
            't': mu['title'], 'e': 1,
        }
        tr = zh.get(mu['id'])
        if tr and tr.strip() and tr.strip() != mu['title']:
            row['tc'] = tr.strip()
        charts.append(row)
        est.append(f"{mu['title']}({d['musicDifficulty'][:3].upper()} Lv{d['playLevel']})")

    # 台服 master 會先收錄還沒上線的曲子:每張譜取「歌曲、難度」兩個時間較晚的,晚於現在就寫進 at
    now = int(time.time() * 1000)
    song_at = {mu['id']: mu.get('publishedAt') or 0 for mu in tc_musics}
    diff_at = {(d['musicId'], d['musicDifficulty']): d.get('publishedAt') or d.get('releasedAt') or 0 for d in tc_diffs}
    wait = 0
    for c in charts:
        if c.get('jp'):
            continue
        t = max(song_at.get(c['id'], 0), diff_at.get((c['id'], c['d']), 0))
        if t > now:
            c['at'] = t
            wait += 1
    print(f'台服未上線(master 已收錄、publishedAt 還沒到): {wait} 譜面')

    PLUS_ADD = [0, 0.05, 0.09999999]
    charts.sort(key=lambda x: (-(x['c'] + PLUS_ADD[x.get('p', 0)]), x.get('e', 0)))
    print(f'共 {len(charts)} 譜面(含日服限定 {jp_only + exp_jp}、EXPERT{EXP_MIN}-{EXP_MAX} {exp_n + exp_jp})、曲名比對失敗 {len(unmatched)}')
    print(f'難易度表未收錄、以等級 .0 推估: {len(est)} 譜面 {est}')
    if unmatched:
        print('比對失敗(前 15):', unmatched[:15])

    data = {'source': source, 'url': f'https://docs.google.com/spreadsheets/d/{sid}/', 'charts': charts}
    if xmap:
        data['xsource'] = X_SOURCE   # x 欄的出處(前端署名用)
    if OUT.exists():
        m = re.search(r'window\.B30_CONSTS\s*=\s*(\{.*\});?\s*$', OUT.read_text(), re.S)
        if m:
            try:
                old = json.loads(m.group(1))
                old.pop('builtAt', None)
                if old == data:
                    print(f'內容無變化,不更新 {OUT.name}')
                    return
            except Exception:
                pass
    data['builtAt'] = int(time.time() * 1000)
    body = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    OUT.write_text(f'// 由 tools/build-b30.py 產生,勿手改。定數:{source}(AP 基準,非官方)\n'
                   f'window.B30_CONSTS={body};\n')
    print(f'寫入 {OUT.name}:{OUT.stat().st_size // 1024} KB')


if __name__ == '__main__':
    if len(sys.argv) >= 3 and sys.argv[1] == '--pin':
        write_pin(sys.argv[2])
    main()
