#!/usr/bin/env python3
"""從「プロセカAP難易度表」(EMERALD;v32 以前叫 PENTATONIC,v33 起作者改名並搬到新試算表。線上試算表＋repo 內釘選版 tools/src/pentatonic-pin.json 取較新者)產生 data/b30-consts.js(B30 產生器用定數表)。

資料源:
  - 難易度表試算表(公開 Google Sheet,xlsx 匯出):難易度表(MAS)/難易度表(APD) 兩分頁
    定數為 AP 難度基準(注意事項原文),曲名為日文原名
  - JP master musics.json:曲名 → musicId/封面 assetbundleName(台服曲名同日服)
  - TC master musics.json + musicDifficulties.json:過濾台服已實裝曲池、取遊戲內 Lv

輸出 window.B30_CONSTS = { builtAt, source, url, author, marks, charts:[{id,d,lv,c,jkt,t}] }
  source/url/author = 表名、實際採用的試算表網址、製作者(作者要求參照時三樣都要標示;頁面的來源連結用這三欄)
  marks = 細分記號的寫法:v35 起 ['♯','𝄪'],v34 以前 ['+','++'](前端照這個顯示)
  at = 台服上線時間(毫秒),只有還沒上線的譜面才有;前端比現在時間,到了就自動算已上線
  d = master|append,c = 定數(float,排序與計算用),p = 細分記號數,lv = 台服遊戲內表記 Lv(整數,不是表上的日服新等級)
  l = 給人看的標籤,只有作者的寫法跟「c 一位小數＋記號」不一樣時才有(官方 n+ 等級的「32+ Ⅶ♯」)

另外輸出 data/ap-notes.js(ES module,export const AP_NOTES;開歌曲詳情才載):每張譜的六項參數、合計、ギミック、BPM、演奏時間、
ひとこと(作者短評,日文原文)、元定数、相對上一版的升降註記、表上的日服新等級。欄位說明見 write_notes。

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
# 版號從試算表標題(「スプシ用AP難易度表EMERALD v34」「…EMERALD♯ v36β」)讀。舊表 18HtlXNRxPrTMFMGfUnrLAiF3k1UjjkedSmlRX2GmLzU(PENTATONIC)停在 V32。
SHEET_IDS = [
    '1PV8j4nn3JH537zPZ7tRHzscP3HI1tEiJEA44au6_QB0',   # EMERALD♯ v36β(2027/01;定數改新表記,元定數另一欄)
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
NOTES = ROOT / 'data' / 'ap-notes.js'
AUTHOR = '腐食'   # 難易度表製作者(@MaengZombie);注意事項要求參照時標示表名、連結、製作者名
# 釘選版:作者釋出新版 xlsx 時線上試算表往往還停在舊版(V32 時線上仍是 V31),
# 把本機 xlsx 解析成小 JSON 釘在 repo 裡,線上版追上(含所有釘選曲目)前以釘選版為準。
# 更新方式:python3 tools/build-b30.py --pin '/path/to/スプシ用AP難易度表EMERALD v34.xlsx'
# 線上版的版號已經不比釘選版舊時一律用線上版(v36 起線上表就是最新版,釘選檔留著當備援,不必每版更新)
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
# 官方 n+ 等級的羅馬數字 N 換成小數的方式:N ＝ .N(Ⅶ ＝ .7;Ⅹ ＝ 下一整數的 .0)。
# 要改成別種對法(例如作者表內「旧表記用」的 N ＝ .(N−1))只要改這個位移。
ROMAN_SHIFT = 0
# 細分記號:♯(舊版寫 + 或 #)算一個、𝄪(舊版寫 ++ 或 ##)算兩個
MARK_RE = r'((?:[#+♯]|𝄪)*)'
# 這一版相對上一版的升降註記:(↑)(↓) ＝ 同一個官方等級裡定數升降;(⤴︎)(⤵︎) ＝ 連官方等級一起升降
MOVE_RE = re.compile(r'[(（]\s*([↑↓⤴⤵])[︎️]?\s*[)）]')
MOVE = {'↑': 1, '↓': -1, '⤴': 2, '⤵': -2}
QUOTES = '\'’‘＇"”“`´'


def _marks(s):
    return min(2, sum(2 if ch == '𝄪' else 1 for ch in s))


def parse_const(raw):
    """定數欄 → (定數, 細分記號數) 或 None(看不懂)。
    一般等級(官方難易度沒有「+」):寫什麼就是什麼 —— 36.8、33.9、37.9♯、33.9𝄪。
      細分記號 ♯ 是同一個 0.1 帶內「更難一點」、𝄪 再更難(v34 以前寫成 32.5+、32.5++,v35 寫成 #,都照樣讀)。
    官方 n+ 等級(v36 起):寫成「n+ 'Ⅶ'♯」——官方等級加羅馬數字,羅馬數字 N ＝ .N:
      32+ Ⅶ ＝ 32.7、32+ Ⅶ♯ ＝ 32.7 加一個記號、32+ Ⅹ ＝ 33.0(下一個整數的 .0)。
    後面的 (↑)(↓)(⤴︎)(⤵︎) 是相對上一版的升降註記,不影響數值(parse_cell 另外收)。
    羅馬數字收半形 I/V/X 與全形 Ⅰ～Ⅹ(NFKC 會轉成半形),有沒有引號都可以;全形「＋」「＃」數字也一樣。
    「32+」這種只有官方等級、沒有羅馬數字的寫法無法換算成定數,回 None(跳過)。"""
    s = unicodedata.normalize('NFKC', str(raw or '')).strip()
    q = '[' + re.escape(QUOTES) + r']?'
    m = re.match(r'^(\d{1,2})\s*\+?\s*' + q + r'\s*([IVX]+)(?![A-Za-z])\s*' + q + r'\s*' + MARK_RE, s, re.I)
    if m:
        n = ROMAN.get(m.group(2).upper())
        if not n:
            return None
        return round(int(m.group(1)) + (n + ROMAN_SHIFT) / 10, 1), _marks(m.group(3))
    if re.match(r'^\d+\s*\+', s):          # 「32+」:官方等級本身,沒有細分數字
        return None
    m = re.match(r'^(\d+(?:\.\d+)?)\s*' + MARK_RE, s)
    if not m:
        return None
    return float(m.group(1)), _marks(m.group(2))


def parse_cell(raw):
    """定數欄 → {'c': 定數, 'p': 記號數, 'l': 給人看的標籤, 'm': 升降註記} 或 None。
    標籤保留作者的寫法(「32+ Ⅶ♯」「33.9𝄪」「36.8」),只拿掉升降註記與羅馬數字外面的引號;
    數值(c、p)只拿來排序與計算,不要把 32+ Ⅶ 顯示成 32.7 讓人以為是作者寫的。"""
    s = str(raw or '').strip()
    pc = parse_const(s)
    if not pc:
        return None
    mv = MOVE_RE.search(s)
    lab = MOVE_RE.sub('', s)
    # 其他括號註記(例「28.4♯(~v35)」)不算定數的一部分,另外放 a 欄
    notes = [x.strip() for x in re.findall(r'[(（]([^()（）]*)[)）]', lab) if x.strip()]
    lab = re.sub(r'[(（][^()（）]*[)）]', '', lab)
    lab = re.sub('[' + re.escape(QUOTES) + ']', '', lab)
    lab = re.sub(r'[\s　]+', ' ', lab).strip()
    lab = re.sub(r'\s*[-ー－]+$', '', lab)          # 舊表偶有的結尾「-」註記
    if re.match(r'^\d+$', lab):                    # 作者偶爾把 31.0 寫成「31」:照一位小數顯示
        lab = default_label(pc[0], pc[1])
    return {'c': pc[0], 'p': pc[1], 'l': lab, 'm': MOVE.get(mv.group(1), 0) if mv else 0, 'a': ' '.join(notes)}


def default_label(c, p, marks=('♯', '𝄪')):
    """沒有另外存標籤時前端會顯示的寫法(定數一位小數＋細分記號)。"""
    return f'{c:.1f}' + ('', marks[0], marks[1])[p]


def _num(v):
    """xlsx 把整數存成浮點字串(「9.0」):還原成整數;其他(「10*」「5'」「174-300」)原樣。"""
    s = str(v if v is not None else '').strip()
    if re.match(r'^-?\d+\.0+$', s):
        return int(float(s))
    if re.match(r'^-?\d+$', s):
        return int(s)
    if re.match(r'^-?\d+\.\d+$', s):
        return float(s)
    return s


def _col_idx(col):
    n = 0
    for ch in col:
        n = n * 26 + ord(ch) - 64
    return n


def read_xlsx(xlsx_bytes):
    """xlsx → {分頁名: [ {欄字母: 顯示值字串} ]}(每個分頁的每一列;空列保留成 {} 讓列號對得上)。
    公式格讀快取值(<v>):v36 的定數欄是陣列公式(<f t="array" …>)＋ t="str",舊的解析只認沒有屬性的 <f> 所以整欄讀成空的。
    勾選框(t="b")與錯誤值(t="e")不算內容。"""
    import html as _h
    z = zipfile.ZipFile(io.BytesIO(xlsx_bytes))
    ss = []
    try:
        sx = z.read('xl/sharedStrings.xml').decode('utf-8')
        for m in re.finditer(r'<si>(.*?)</si>', sx, re.S):
            body = re.sub(r'<rPh\b.*?</rPh>', '', m.group(1), flags=re.S)   # 注音(ふりがな)不是內容
            ss.append(_h.unescape(re.sub(r'<[^>]+>', '', body)))
    except KeyError:
        pass
    wb = z.read('xl/workbook.xml').decode('utf-8')
    rels = z.read('xl/_rels/workbook.xml.rels').decode('utf-8')
    rid2file = dict(re.findall(r'Id="(rId\d+)" Type="[^"]*worksheet" Target="(worksheets/sheet\d+\.xml)"', rels))
    name2rid = dict(re.findall(r'<sheet [^>]*name="([^"]+)"[^>]*r:id="(rId\d+)"', wb))
    out = {}
    for name, rid in name2rid.items():
        if rid not in rid2file:
            continue
        xml = z.read('xl/' + rid2file[rid]).decode('utf-8')
        rows = []
        for rm in re.finditer(r'<row\b[^>]*?(?:/>|>(.*?)</row>)', xml, re.S):
            cells = {}
            for cm in re.finditer(r'<c r="([A-Z]+)\d+"([^>]*?)(?:/>|>(.*?)</c>)', rm.group(1) or '', re.S):
                col, attrs, body = cm.group(1), cm.group(2), cm.group(3)
                if not body:
                    continue
                t = re.search(r'\bt="(\w+)"', attrs)
                t = t.group(1) if t else ''
                if t in ('b', 'e'):
                    continue
                if t == 'inlineStr':
                    v = re.sub(r'<[^>]+>', '', re.sub(r'<rPh\b.*?</rPh>', '', body, flags=re.S))
                else:
                    vm = re.search(r'<v>(.*?)</v>', body, re.S)
                    if not vm:
                        continue
                    v = vm.group(1)
                    if t == 's' and v.isdigit() and int(v) < len(ss):
                        cells[col] = ss[int(v)]
                        continue
                cells[col] = _h.unescape(v)
            rows.append(cells)
        out[_h.unescape(name)] = rows
    return out


def _title(v):
    """數字曲名被 xlsx 存成浮點:「39」→39.0、「0.0000034」→3.4E-6,還原成原字串。"""
    t = str(v or '').strip()
    if re.match(r'^\d+\.0$', t):
        return t[:-2]
    if re.match(r'^[\d.]+E-?\d+$', t, re.I):
        from decimal import Decimal
        return format(Decimal(t), 'f')
    return t


# 六項參數的一般上限(「ギミックパラメータ表記詳細」分頁的說明;瞬、技有例外多給一級的情形:前端長條畫滿加框,提示寫「超過一般上限」)
PARAM_MAX = {
    'master': {'地': 10, '密': 7, '瞬': 5, '究': 5, '終': 5, '技': 3},
    'append': {'鍵': 10, '密': 7, '瞬': 5, '技': 5, '拘': 5, '究': 3},
}


def parse_table(rows, dkey):
    """一個難易度表分頁 → ([(曲名, 定數, 記號數, 其餘欄位 dict)], 參數名稱列表, [定數欄有字但看不懂的曲名])。
    欄位位置讀標題列(曲名／新定数 或 定数／元定数／各參數／計／BPM／演奏時間／ひとこと),不寫死欄位字母:
    v34 以前曲名在 C、定數在 H;v36 曲名在 B、定數在 G、多一欄元定数。"""
    hdr = None
    for i, r in enumerate(rows[:10]):
        names = {re.sub(r'[\s　]+', '', str(v)): k for k, v in r.items()}
        if any(n.startswith('曲名') for n in names) and ('定数' in names or '新定数' in names):
            hdr = (i, names)
            break
    if not hdr:
        return [], [], []
    hi, names = hdr
    ci = lambda k: _col_idx(k)
    cols = sorted({k for r in rows for k in r}, key=ci)
    c_title0 = next(k for n, k in names.items() if n.startswith('曲名'))
    c_const = names.get('新定数') or names.get('定数')
    c_old = names.get('元定数')
    c_lv = names.get('難易度')
    c_sum = names.get('計')
    c_bpm = next((k for n, k in names.items() if 'BPM' in n.upper()), None)
    c_time = names.get('演奏時間')
    c_note = next((k for n, k in names.items() if n.startswith('ひとこと')), None)
    body = rows[hi + 1:]
    # 曲名欄:標題「曲名」到定數欄之間,有字的列最多的那一欄(舊表 B 是勾選框、曲名在 C;其餘是ギミック標記)
    mid = [k for k in cols if ci(c_title0) <= ci(k) < ci(c_const)]
    c_title = max(mid, key=lambda k: sum(1 for r in body if str(r.get(k) or '').strip() not in ('', '0', '1')))
    gim = [k for k in mid if ci(k) > ci(c_title)]
    # 參數欄:「計」前面那幾欄裡,標題是單一個字的(地/密/瞬/究/終/技 或 鍵/密/瞬/技/拘/究)
    pcols = []
    if c_sum:
        lo = max(ci(c_const), ci(c_old) if c_old else 0)
        pcols = [(n, k) for n, k in names.items() if len(n) == 1 and lo < ci(k) < ci(c_sum)]
        pcols.sort(key=lambda x: ci(x[1]))
    c_hane = None
    if c_bpm:
        nxt = next((k for k in cols if ci(k) == ci(c_bpm) + 1), None)
        if nxt and nxt not in names.values():
            c_hane = nxt
    out, bad, lv = [], [], ''
    for r in body:
        a = str(r.get(c_lv) or '').strip() if c_lv else ''
        if a:
            a2 = unicodedata.normalize('NFKC', a)
            m = re.match(r'^(\d{1,2})(?:\.0+)?\s*(\+?)$', a2)
            # 不是等級的字(v36 表尾的「Legacy」:官方等級掉出表的範圍、定數停在舊版的譜面)→ 不沿用上一帶的等級
            lv = m.group(1) + m.group(2) if m else ''
        title = _title(r.get(c_title))
        raw = str(r.get(c_const) or '')
        pc = parse_cell(raw)
        if not title or title.startswith('曲名') or not pc:
            # 定數欄有字但看不懂(作者換了新寫法?):記下來,main 不讓它安靜掉進「等級 .0 推估」。「ー」這類佔位(還沒評定)不算
            if title and not title.startswith('曲名') and raw.strip() and raw.strip() not in NO_CONST:
                print(f'  看不懂的定數:{title} {raw!r}')
                bad.append(title)
            continue
        ex = {}
        if pc['l'] != default_label(pc['c'], pc['p']) and pc['l'] != default_label(pc['c'], pc['p'], ('+', '++')):
            ex['l'] = pc['l']
        if pc['m']:
            ex['m'] = pc['m']
        if pc['a']:
            ex['a'] = pc['a']
        if lv:
            ex['ol'] = lv
        if c_old:
            o = re.sub(r'\.0+$', '.0', str(r.get(c_old) or '').strip())
            if o and o not in ('ー', '-', '－', '—'):
                ex['o'] = o
        pr = [_num(r.get(k)) for _, k in pcols]
        if pr and any(v != '' for v in pr):
            ex['r'] = pr
            s = _num(r.get(c_sum))
            if s != '':
                ex['s'] = s
        g = ''.join(str(r.get(k) or '').strip() for k in gim)
        if g:
            ex['g'] = g
        for key, col in (('b', c_bpm), ('h', c_hane), ('t', c_time), ('k', c_note)):
            v = str(_num(r.get(col))).strip() if col else ''
            if v:
                ex[key] = v
        out.append((title, pc['c'], pc['p'], ex))
    return out, [n for n, _ in pcols], bad


SHEET_TABS = [('master', '難易度表(MAS)'), ('append', '難易度表(APD)')]
NO_CONST = ('ー', '-', '－', '—', '?', '？', '未', '未定')   # 定數欄的佔位字:這張譜還沒評定
# 讀取結果的下限與容忍度(低於就當這一輪讀取失敗、不寫檔):
MIN_ROWS = {'master': 300, 'append': 100}   # 分頁改名、標題改字時整個分頁會讀成 0 列;v33 以來 MAS 700 上下、APD 150 上下
BAD_MAX = 3          # 定數看不懂的列最多容忍幾列(沿用上一版資料檔的值);更多就是作者換了寫法,要先改解析
SHRINK_MIN = 0.9     # 表上收錄的譜面數不得少於上一版資料檔的九成
EST_JUMP = 20        # 「表上沒有、以等級 .0 推估」的譜面一次最多增加幾張(台服一次實裝的新曲不會這麼多)


def parse_sheet(xlsx_bytes):
    """回傳 {'master': [(title, const, plus, extra)], 'append': [...], 'params': {'master': [參數名], 'append': [...]},
    'bad': {'master': [定數看不懂的曲名], 'append': [...]}}"""
    book = read_xlsx(xlsx_bytes)
    res = {'params': {}, 'bad': {}}
    for key, sheet_name in SHEET_TABS:
        lst, pn, bad = parse_table(book.get(sheet_name, []), key)
        res[key] = lst
        res['params'][key] = pn
        res['bad'][key] = bad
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
        for c in (js_payload(OUT, 'B30_CONSTS') or {}).get('charts', []):
            if c.get('d') == 'expert' and c.get('x') is not None:
                old[c['id']] = c['x']
        return old


def write_pin(xlsx_path):
    """把本機 xlsx 解析成釘選 JSON(版本號取檔名裡的 v 加數字,例如 v32)。"""
    xp = pathlib.Path(xlsx_path)
    m = re.search(r'[vV](\d+)', xp.stem)
    ver = int(m.group(1)) if m else 0
    sheet = parse_sheet(xp.read_bytes())
    PIN.parent.mkdir(parents=True, exist_ok=True)
    PIN.write_text(json.dumps({'version': ver, 'file': xp.name, 'params': sheet.get('params', {}),
                               'master': sheet['master'], 'append': sheet['append']},
                              ensure_ascii=False, indent=0), encoding='utf-8')
    print(f'釘選 V{ver}:{xp.name} → {PIN.relative_to(ROOT)}(MAS {len(sheet["master"])}/APD {len(sheet["append"])})')


def load_pin():
    if not PIN.exists():
        return None
    try:
        d = json.loads(PIN.read_text(encoding='utf-8'))
        # 舊釘選檔每列是 [曲名, 定數, 記號數];新的多第四格(其餘欄位)。沒有就補空的
        row = lambda x: (x[0], x[1], x[2], x[3] if len(x) > 3 and isinstance(x[3], dict) else {})
        return {'version': int(d.get('version') or 0), 'params': d.get('params') or {},
                'master': [row(x) for x in d.get('master', [])],
                'append': [row(x) for x in d.get('append', [])]}
    except Exception as ex:
        print(f'釘選檔讀取失敗({ex}),改用線上版')
        return None


def sheet_version(text):
    """試算表標題 → (版號, 表名)。「EMERALD v34」→ (34, 'EMERALD V34');「EMERALD♯ v36β」→ (36, 'EMERALD♯ v36β')。
    v34 以前沿用本站一直寫的大寫 V;名字裡多了 ♯／β 的新版照作者的寫法。"""
    m = re.search(r'EMERALD(\S{0,2}?)\s*[vV](\d+)\s*([βα]?)', text or '')
    if not m:
        return 0, ''
    if m.group(1) or m.group(3):
        return int(m.group(2)), f'EMERALD{m.group(1)} v{m.group(2)}{m.group(3)}'
    return int(m.group(2)), f'EMERALD V{m.group(2)}'


def load_online():
    """由新到舊試 SHEET_IDS,回傳 (難易度表, 版號或 0, 試算表 id, 表名)。
    版號與表名讀試算表標題(「スプシ用AP難易度表EMERALD♯ v36β」→ 36、'EMERALD♯ v36β'),讀不到就是 0 與空字串。"""
    last = None
    # 站上的資料已經來自較新的表時不退回舊表:新表這一輪剛好抓不到(網路、Google 暫時擋)就整輪略過,
    # 不然定數會整批跳回上一版、隔天又跳回來
    cur = (js_payload(OUT, 'B30_CONSTS') or {}).get('url', '')
    cur_i = next((i for i, x in enumerate(SHEET_IDS) if x in cur), None)
    for i, sid in enumerate(SHEET_IDS):
        if cur_i is not None and i > cur_i:
            raise SystemExit(f'較新的難易度表這一輪讀不到({last}),站上已是那一版,不退回舊表')
        try:
            sheet = parse_sheet(get(SHEET_URL.format(sid), binary=True))
            check_sheet(sheet)
        except Exception as ex:
            print(f'試算表 {sid[:10]}… 讀取失敗({ex}),改試下一張')
            last = ex
            continue
        ver, name = 0, ''
        try:
            req = urllib.request.Request(f'https://docs.google.com/spreadsheets/d/{sid}/htmlview', headers={'user-agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(req, timeout=30) as r:
                ver, name = sheet_version(r.read(200000).decode('utf-8', 'ignore'))
        except Exception as ex:
            print(f'試算表標題讀取失敗({ex})')
        if not name:
            # 標題(版號、表名)這一輪讀不到:站上的資料已經來自同一張試算表就沿用它的表名;
            # 不然會落到釘選檔的版號,把出處寫成「EMERALD V33+」——作者要求參照時標示表名,不能標錯
            prev = js_payload(OUT, 'B30_CONSTS') or {}
            if sid in (prev.get('url') or ''):
                ver, name = sheet_version(prev.get('source') or '')
            if not name:
                raise SystemExit(f'試算表 {sid[:10]}… 的標題(版號、表名)讀不到,這一輪略過(不寫檔)')
            print(f'沿用上一版資料檔的表名:{name}')
        print(f'線上難易度表:{name or "EMERALD v?"}({sid[:10]}…)')
        return sheet, ver, sid, name
    raise SystemExit(f'所有難易度表都讀不到:{last}')


def check_sheet(sheet):
    """讀到的難易度表像不像樣:不像就丟 ValueError(load_online 當成這張表讀取失敗,不寫檔)。
    MAS、APD 各自要有下限(以前只看 MAS:APD 分頁改名時 155 張 APPEND 會安靜變成「等級 .0 推估」或消失);
    定數看不懂的列超過 BAD_MAX 也算失敗(作者換了寫法,例如新的羅馬數字)。"""
    for k, name in SHEET_TABS:
        n = len(sheet.get(k, []))
        if n < MIN_ROWS[k]:
            raise ValueError(f'{name} 只有 {n} 譜面(下限 {MIN_ROWS[k]})')
    bad = [t for k, _ in SHEET_TABS for t in (sheet.get('bad') or {}).get(k, [])]
    if len(bad) > BAD_MAX:
        raise ValueError(f'有 {len(bad)} 列的定數看不懂(容忍 {BAD_MAX} 列):{bad[:8]}')


def merge_pin(sheet, pin, online_ver=0, online_name=''):
    """線上版的版號不比釘選版舊,或線上版已涵蓋釘選版全部曲目 → 用線上版;
    否則線上版還是舊版 → 以線上版為底、釘選版覆蓋並補上新曲。回傳 (sheet, 來源標籤)。"""
    label = (online_name or (f'EMERALD V{online_ver}' if online_ver else 'EMERALD')) + ' プロセカAP難易度表'
    if not pin or not pin['version']:
        return sheet, label
    ver = f"V{pin['version']}"
    if online_ver >= pin['version']:
        print(f'線上版 v{online_ver} 不比釘選 {ver} 舊,採線上版')
        return sheet, label
    online_has = {k: {norm(r[0]) for r in sheet.get(k, [])} for k in ('master', 'append')}
    covered = all({norm(r[0]) for r in pin[k]} <= online_has[k] for k in ('master', 'append'))
    if covered:
        print(f'線上版已含釘選 {ver} 全部曲目,採線上版')
        # 用的是線上那張表:讀得到表名就標線上表的名字;讀不到才退回「釘選版號+」
        return sheet, label if online_name else f'EMERALD {ver}+ プロセカAP難易度表'
    merged = {'params': sheet.get('params') or pin.get('params') or {}, 'bad': sheet.get('bad') or {}}
    n_over = n_add = 0
    for k in ('master', 'append'):
        by = {norm(r[0]): r for r in sheet.get(k, [])}
        for r in pin[k]:
            key = norm(r[0])
            if key in by:
                if by[key][1:3] != r[1:3]:
                    n_over += 1
                if not r[3]:                       # 舊釘選檔沒有參數/短評:沿用線上版那一列的
                    r = (r[0], r[1], r[2], {k2: v for k2, v in by[key][3].items() if k2 not in ('l', 'm', 'o', 'a')})
            else:
                n_add += 1
            by[key] = r
        merged[k] = list(by.values())
    print(f'線上版落後釘選 {ver}:覆蓋 {n_over} 筆定數、新增 {n_add} 譜面')
    return merged, f'EMERALD {ver} プロセカAP難易度表'


def js_payload(path, var):
    """讀回上一版資料檔裡的 JSON(window.X={...}; 或 export const X={...};),讀不到回 None。"""
    if not path.exists():
        return None
    m = re.search(r'(?:window\.|export const )' + var + r'\s*=\s*(\{.*\});?\s*$', path.read_text(encoding='utf-8'), re.S)
    if not m:
        return None
    try:
        return json.loads(m.group(1))
    except Exception:
        return None


def write_notes(notes, params, source, url):
    """data/ap-notes.js:歌曲詳情用的逐譜資料(內容沒變就不寫檔)。
    export const AP_NOTES = { source, url, author, P:{master:[[參數名,滿分]…], append:[…]}, n:{'曲id:難度': {…}} }
      r = 六項參數(順序同 P;數字,或帶記號的字串如 "10*"、"5'"、"3↑")、s = 合計
      g = ギミック標記(ソ／敷／交／多／終)、b = BPM、h = ハネリズム記號(◎◯△▲)、t = 演奏時間、k = ひとこと(作者短評,日文原文)
      o = 元定数(上一版的定數,作者的寫法)、m = 升降註記(1 ↑、-1 ↓:定數升降;2 ⤴︎、-2 ⤵︎:連官方等級一起升降)
      ol = 表上的官方難易度(日服新等級,可帶 +;台服遊戲內等級在 b30-consts 的 lv)、a = 定數欄的其他括號註記"""
    P = {k: [[n, PARAM_MAX.get(k, {}).get(n, 5)] for n in (params or {}).get(k, [])] for k in ('master', 'append')}
    data = {'source': source, 'url': url, 'author': AUTHOR, 'P': P, 'n': notes}
    old = js_payload(NOTES, 'AP_NOTES')
    if old is not None:
        old.pop('builtAt', None)
        if old == data:
            print(f'內容無變化,不更新 {NOTES.name}')
            return
    data['builtAt'] = int(time.time() * 1000)
    body = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    NOTES.write_text(f'// 由 tools/build-b30.py 產生,勿手改。{source}(製作:{AUTHOR},非官方)的逐譜參數與短評;歌曲詳情才載\n'
                     f'export const AP_NOTES={body};\n', encoding='utf-8')
    print(f'寫入 {NOTES.name}:{NOTES.stat().st_size // 1024} KB、{len(notes)} 譜面')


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
    sheet, online_ver, sid, online_name = load_online()
    sheet, source = merge_pin(sheet, load_pin(), online_ver, online_name)
    # 細分記號的寫法跟著表走:表上有 ♯／𝄪(v35 起)就用新記號,否則沿用 +／++
    new_marks = any(re.search('[♯𝄪]', (r[3].get('l') or '') + (r[3].get('o') or '')) for k in ('master', 'append') for r in sheet[k]) \
        or bool(re.search(r'[♯β]', source)) or online_ver >= 35
    marks = ['♯', '𝄪'] if new_marks else ['+', '++']
    notes = {}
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

    def resolve(title, dkey):
        """表上的曲名 → (歌曲, 是否日服限定);對不到回 (None, 0)。"""
        cands = by_norm.get(norm(title))
        if not cands:
            return None, 0
        # 同名多筆時挑「台服真的有這個難度」的那一筆;台服沒有 → 收成日服限定(jp=1)
        mu = next((m for m in cands if m['id'] in tc_ids and (m['id'], dkey) in lv), None)
        if mu:
            return mu, 0
        # 台服先行曲:id 對不到,但曲名在台服曲池且有這個難度 → 台服玩得到,用台服那筆
        mu = next((m for m in tc_by_norm.get(norm(title), []) if (m['id'], dkey) in lv), None)
        if mu:
            return mu, 0
        mu = next((m for m in cands if (m['id'], dkey) in jp_lv), None)
        return (mu, 1) if mu else (None, 0)

    prev = js_payload(OUT, 'B30_CONSTS') or {}
    prev_tbl = {(c['id'], c['d']): c for c in prev.get('charts', []) if c.get('d') in ('master', 'append') and not c.get('e')}
    prev_est = sum(1 for c in prev.get('charts', []) if c.get('e'))
    charts = []
    unmatched, jp_only = [], 0
    for dkey in ('master', 'append'):
        for title, const, plus, ex in sheet[dkey]:
            mu, jp_mark = resolve(title, dkey)
            if not mu:
                unmatched.append(title)
                continue
            jp_only += jp_mark
            row = {
                'id': mu['id'], 'd': dkey,
                'lv': lv[(mu['id'], dkey)] if not jp_mark else jp_lv[(mu['id'], dkey)],
                'c': const,
                'jkt': mu['assetbundleName'], 't': mu['title'],
            }
            if jp_mark:
                row['jp'] = 1   # 日服限定(台服未實裝):前端標示,可切換顯示
            if plus:
                row['p'] = plus   # 細分記號數(1 ＝ ♯/+、2 ＝ 𝄪/++):數值計算時 +0.05／約 +0.1
            if ex.get('l'):
                row['l'] = ex['l']   # 作者的寫法(官方 n+ 等級的「32+ Ⅶ♯」);沒有就照 c 一位小數＋記號顯示
            nt = {k: v for k, v in ex.items() if k != 'l' and v not in ('', None, [])}
            if nt.get('ol') == str(row['lv']):
                nt.pop('ol')          # 表上等級跟台服遊戲內等級一樣就不重複存
            if nt:
                notes[f"{mu['id']}:{dkey}"] = nt
            tr = zh.get(mu['id'])
            if tr and tr.strip() and tr.strip() != mu['title']:
                row['tc'] = tr.strip()   # 社群中文譯名(顯示用;搜尋中日皆可)
            charts.append(row)

    # 定數看不懂的少數幾列(check_sheet 已擋掉超過 BAD_MAX 的情形):沿用上一版資料檔的值與評價,
    # 不讓它掉進下面的「等級 .0 推估」(33.0 會安靜變成 32.0)或整張消失(日服限定)
    prev_notes = (js_payload(NOTES, 'AP_NOTES') or {}).get('n', {}) if sheet.get('bad') else {}
    have0 = {(c['id'], c['d']) for c in charts}
    for dkey in ('master', 'append'):
        for title in (sheet.get('bad') or {}).get(dkey, []):
            mu, _ = resolve(title, dkey)
            oc = prev_tbl.get((mu['id'], dkey)) if mu else None
            if not oc or (mu['id'], dkey) in have0:
                print(f'  定數看不懂、上一版也沒有:{title}({dkey})')
                continue
            charts.append(dict(oc))
            have0.add((mu['id'], dkey))
            jp_only += 1 if oc.get('jp') else 0
            if f"{mu['id']}:{dkey}" in prev_notes:
                notes[f"{mu['id']}:{dkey}"] = prev_notes[f"{mu['id']}:{dkey}"]
            print(f'  定數看不懂,沿用上一版:{title}({dkey})＝{oc.get("l") or oc.get("c")}')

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

    # 跟上一版資料檔比:表上收錄的譜面大幅減少、或「推估」暴增,多半是分頁或欄位讀壞了(不是作者真的刪了一百張),這一輪不寫檔。
    # 真的要接受(作者大改版)時設環境變數 B30_ALLOW_SHRINK=1 手動跑一次
    import os
    n_tbl = sum(1 for c in charts if c['d'] in ('master', 'append') and not c.get('e'))
    if prev_tbl and not os.environ.get('B30_ALLOW_SHRINK'):
        if n_tbl < len(prev_tbl) * SHRINK_MIN:
            raise SystemExit(f'表上收錄的譜面從 {len(prev_tbl)} 掉到 {n_tbl}(不到九成),疑似讀壞,這一輪不寫檔')
        if len(est) > prev_est + EST_JUMP:
            raise SystemExit(f'以等級 .0 推估的譜面從 {prev_est} 增加到 {len(est)},疑似讀壞,這一輪不寫檔')

    url = f'https://docs.google.com/spreadsheets/d/{sid}/'
    write_notes(notes, sheet.get('params'), source, url)
    data = {'source': source, 'url': url, 'author': AUTHOR, 'marks': marks, 'charts': charts}
    if xmap:
        data['xsource'] = X_SOURCE   # x 欄的出處(前端署名用)
    old = js_payload(OUT, 'B30_CONSTS')
    if old is not None:
        old.pop('builtAt', None)
        if old == data:
            print(f'內容無變化,不更新 {OUT.name}')
            return
    data['builtAt'] = int(time.time() * 1000)
    body = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    OUT.write_text(f'// 由 tools/build-b30.py 產生,勿手改。定數:{source}(製作:{AUTHOR};AP 基準,非官方)\n'
                   f'window.B30_CONSTS={body};\n', encoding='utf-8')
    print(f'寫入 {OUT.name}:{OUT.stat().st_size // 1024} KB')


if __name__ == '__main__':
    if len(sys.argv) >= 3 and sys.argv[1] == '--pin':
        write_pin(sys.argv[2])
    main()
