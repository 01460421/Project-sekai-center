#!/usr/bin/env python3
"""tools/build-b30.py 的解析測試：定數欄的讀法、難易度表分頁的欄位偵測（新舊版面）、試算表標題的版號。
不連網路：試算表用測試裡現做的小 xlsx。用法：python3 tests/b30-parse.py"""
import importlib.util
import io
import pathlib
import sys
import zipfile
from xml.sax.saxutils import escape

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
spec = importlib.util.spec_from_file_location('build_b30', ROOT / 'tools' / 'build-b30.py')
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)

fail = 0


def ok(name, cond, got=None):
    global fail
    print(('ok   ' if cond else 'FAIL ') + name + ('' if cond else f'  → {got!r}'))
    if not cond:
        fail += 1


# ---------- 定數欄 → (定數, 細分記號數) ----------
CASES = [
    # 一般等級：寫什麼就是什麼
    ('36.8', (36.8, 0)), ('33.9', (33.9, 0)), ('35.4', (35.4, 0)), ('31', (31.0, 0)),
    ('37.9♯', (37.9, 1)), ('33.9𝄪', (33.9, 2)),
    # 升降註記不影響數值
    ('36.8(⤴︎)', (36.8, 0)), ('37.9♯(↑)', (37.9, 1)), ('34.2(↓)', (34.2, 0)), ('33.9𝄪(⤴︎)', (33.9, 2)), ('25.8(⤵︎)', (25.8, 0)),
    ('28.4♯(~v35)', (28.4, 1)),
    # 官方 n+ 等級：羅馬數字 N ＝ .N；Ⅹ ＝ 下一個整數的 .0
    ('32+ Ⅶ♯', (32.7, 1)), ("32+ 'Ⅶ'♯", (32.7, 1)), ('32+ Ⅹ', (33.0, 0)), ("32+ 'Ⅹ'♯(⤴︎)", (33.0, 1)),
    ("37+ 'Ⅱ'(⤴︎)", (37.2, 0)), ("29+ 'Ⅰ'", (29.1, 0)), ("29+ 'Ⅸ'", (29.9, 0)), ("29+ 'Ⅹ'𝄪", (30.0, 2)),
    ('32+VII#', (32.7, 1)), ('32+ vii', (32.7, 0)), ('32+IV##', (32.4, 2)),
    # 帶引號與全形字
    ('３２＋ ’Ⅶ’♯', (32.7, 1)), ('３２．５＋', (32.5, 1)), ('32＋ "Ⅲ"', (32.3, 0)), ('３３．９＃＃', (33.9, 2)),
    # 舊寫法仍可讀
    ('32.5+', (32.5, 1)), ('32.5++', (32.5, 2)), ('32.5+++', (32.5, 2)), ('32.5#', (32.5, 1)), ('32.5 -', (32.5, 0)), ('31.6+(↑)', (31.6, 1)),
    # 看不懂的回 None
    ('32+', None), ('32 +', None), ('37+(⤴︎)', None), ('', None), (None, None), ('ー', None), ('曲名', None), ('32+ ⅡⅩⅩ', None), ('#N/A', None),
]
for raw, want in CASES:
    got = b.parse_const(raw)
    ok(f'parse_const({raw!r}) ＝ {want}', got == want, got)

# ---------- 給人看的標籤、升降註記 ----------
CELL = [
    ("37+ 'Ⅱ'(⤴︎)", '37+ Ⅱ', 2, ''), ("32+ 'Ⅶ'♯", '32+ Ⅶ♯', 0, ''), ('37.9♯(↑)', '37.9♯', 1, ''), ('34.2(↓)', '34.2', -1, ''),
    ("31+ 'Ⅴ'♯(⤵︎)", '31+ Ⅴ♯', -2, ''), ('33.9𝄪(⤴︎)', '33.9𝄪', 2, ''), ('36.8', '36.8', 0, ''), ('31', '31.0', 0, ''),
    ('28.4♯(~v35)', '28.4♯', 0, '~v35'), ('32.5++', '32.5++', 0, ''),
]
for raw, lab, mv, note in CELL:
    got = b.parse_cell(raw)
    ok(f'parse_cell({raw!r}) 標籤 {lab!r}、升降 {mv}', bool(got) and (got['l'], got['m'], got['a']) == (lab, mv, note), got)
ok('parse_cell 看不懂回 None', b.parse_cell('32+') is None and b.parse_cell('') is None)
ok('default_label：沒有另存標籤時的寫法', b.default_label(33.9, 2) == '33.9𝄪' and b.default_label(37.9, 1) == '37.9♯' and b.default_label(36.8, 0) == '36.8'
   and b.default_label(32.5, 1, ('+', '++')) == '32.5+')

# ---------- 試算表標題 → 版號與表名 ----------
ok('標題 v36β', b.sheet_version('<title>スプシ用AP難易度表EMERALD♯ v36β - Google Drive</title>') == (36, 'EMERALD♯ v36β'), b.sheet_version('スプシ用AP難易度表EMERALD♯ v36β'))
ok('標題 v34', b.sheet_version('スプシ用AP難易度表EMERALD v34 - Google スプレッドシート') == (34, 'EMERALD V34'), b.sheet_version('スプシ用AP難易度表EMERALD v34'))
ok('標題讀不到', b.sheet_version('別的東西') == (0, ''))


# ---------- 小 xlsx：新版面（v36）與舊版面（v34）都讀標題列找欄位 ----------
def xlsx(sheets):
    """sheets: {分頁名: [ {欄: 值 或 ('f', 公式屬性, 快取值) 或 ('b', 0/1)} ]}。字串走 sharedStrings，公式格是 t="str"＋<f>。"""
    ss, idx = [], {}

    def sid(v):
        if v not in idx:
            idx[v] = len(ss)
            ss.append(v)
        return idx[v]

    z = io.BytesIO()
    with zipfile.ZipFile(z, 'w') as f:
        wb, rels = [], []
        for i, (name, rows) in enumerate(sheets.items(), 1):
            out = []
            for ri, row in enumerate(rows, 1):
                cells = []
                for col, v in row.items():
                    ref = f'{col}{ri}'
                    if v is None:
                        cells.append(f'<c r="{ref}" s="9"/>')
                    elif isinstance(v, tuple) and v[0] == 'f':
                        cells.append(f'<c r="{ref}" s="126" t="str"><f {v[1]}>IF($H$1=TRUE,1,2)&amp;&quot;x&quot;</f><v>{escape(v[2])}</v></c>')
                    elif isinstance(v, tuple) and v[0] == 'b':
                        cells.append(f'<c r="{ref}" s="98" t="b"><v>{v[1]}</v></c>')
                    elif isinstance(v, (int, float)):
                        cells.append(f'<c r="{ref}" s="5"><v>{float(v)}</v></c>')
                    else:
                        cells.append(f'<c r="{ref}" s="5" t="s"><v>{sid(v)}</v></c>')
                out.append(f'<row r="{ri}" ht="18.0" customHeight="1">{"".join(cells)}</row>')
            f.writestr(f'xl/worksheets/sheet{i}.xml', f'<worksheet><sheetData>{"".join(out)}</sheetData></worksheet>')
            wb.append(f'<sheet state="visible" name="{escape(name)}" sheetId="{i}" r:id="rId{i}"/>')
            rels.append(f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>')
        f.writestr('xl/workbook.xml', f'<workbook><sheets>{"".join(wb)}</sheets></workbook>')
        f.writestr('xl/_rels/workbook.xml.rels', f'<Relationships>{"".join(rels)}</Relationships>')
        f.writestr('xl/sharedStrings.xml', '<sst>' + ''.join(f'<si><t>{escape(s)}</t></si>' for s in ss) + '</sst>')
    return z.getvalue()


ARR = 't="array" ref="G2"'
NEW_MAS = [
    {'A': '難易度', 'B': '曲名\u3000\u3000 (ギミック)  ', 'C': None, 'G': '新定数', 'H': ('b', 0), 'I': '元定数', 'J': '地', 'K': '密', 'L': '瞬', 'M': '究', 'N': '終', 'O': '技', 'P': '計', 'Q': '\u3000 BPM\u3000 (跳)', 'S': '演奏時間', 'T': 'ひとこと'},
    {'A': '37+', 'B': 'ヤミナベ!!!!', 'C': None, 'D': 'ソ', 'E': '敷', 'F': '交', 'G': ('f', ARR, "37+ 'Ⅱ'(⤴︎)"), 'I': 37.9, 'J': 9, 'K': 6, 'L': 5, 'M': 5, 'N': 5, 'O': 3, 'P': ('f', '', '33'), 'Q': '174-300', 'R': '▲', 'S': '2:06.47', 'T': '短評その1'},
    {'B': '人生', 'G': ('f', ARR, "37+ 'Ⅰ'(⤴︎)"), 'I': 37.8, 'J': 10, 'K': 6, 'L': 4, 'M': 4, 'N': 5, 'O': 3, 'P': 32, 'Q': 185, 'S': '2:22.81', 'T': '短評その2'},
    {'A': 37, 'B': "What's up? Pop!", 'E': '敷', 'F': '交', 'G': ('f', ARR, '37.9♯(↑)'), 'I': 37.8, 'J': 10, 'K': 6, 'L': '5↑', 'M': 4, 'N': 4, 'O': 3, 'P': 32, 'Q': '170-230', 'S': '2:35.54'},
    {'B': 39, 'G': ('f', ARR, '33.9𝄪(⤴︎)'), 'I': '32.9𝄪', 'J': 1, 'K': 1, 'L': 1, 'M': 1, 'N': 0, 'O': 1, 'P': 5},
    {'B': '定数なし', 'G': ('f', ARR, '37+'), 'I': 'ー'},
    {},
    {'A': 'Legacy', 'B': '旧い曲', 'G': ('f', ARR, '26.1(~v35)'), 'I': 26.1, 'J': 2, 'K': 1, 'L': 2, 'M': 2, 'N': 1, 'O': 1, 'P': 9, 'Q': 85},
]
NEW_APD = [
    {'A': '難易度', 'B': '曲名 (ギミック)', 'G': '定数', 'H': ('b', 0), 'I': '元定数', 'J': '鍵', 'K': '密', 'L': '瞬', 'M': '技', 'N': '拘', 'O': '究', 'P': '計', 'Q': ' BPM (跳)', 'S': '演奏時間', 'T': 'ひとこと'},
    {'A': 38, 'B': 'ULTIM@TE☆BE∀M!!', 'D': 'ソ', 'E': '敷', 'F': '多', 'G': ('f', ARR, '38.1'), 'I': 38.1, 'J': '10*', 'K': 7, 'L': 5, 'M': 3, 'N': 3, 'O': 2, 'P': 30, 'Q': '100-260', 'S': '1:56.56', 'T': '短評'},
    {'A': '33+', 'B': 'ヒバナ -Reloaded-', 'F': '敷', 'G': ('f', ARR, "33+ 'Ⅴ'(⤵︎)"), 'I': 34.5, 'J': "6'", 'K': 5, 'L': 4, 'M': 3, 'N': 3, 'O': 2, 'P': 23},
]
OLD_MAS = [
    {'A': '難易度', 'B': '曲名\u3000 (ギミック)', 'H': '定数', 'I': '地', 'J': '密', 'K': '瞬', 'L': '究', 'M': '終', 'N': '技', 'O': '計', 'P': '\u3000 BPM\u3000 (跳)', 'R': '演奏時間', 'S': 'ひとこと'},
    {'A': 37, 'B': ('b', 0), 'C': 'ヤミナベ!!!!', 'E': 'ソ', 'F': '敷', 'G': '交', 'H': 37.9, 'I': 9, 'J': 6, 'K': 5, 'L': 5, 'M': 5, 'N': 3, 'O': 33, 'P': '174-300', 'Q': '▲', 'R': '2:06.47', 'S': '短評'},
    {'B': ('b', 0), 'C': 'エゴイスト', 'H': '31.6+', 'I': 4, 'J': 4, 'K': 4, 'L': 3, 'M': 3, 'N': 2, 'O': 20, 'P': 180, 'R': '2:24.00'},
    {'B': ('b', 1), 'C': 3.4e-06, 'H': '34.6++', 'I': 4, 'J': 4, 'K': 4, 'L': 3, 'M': 3, 'N': 2, 'O': 20},
]
new = b.parse_sheet(xlsx({'注意事項': [{'A': '説明'}], '難易度表(MAS)': NEW_MAS, '難易度表(APD)': NEW_APD}))
M, A = new['master'], new['append']
ok('新版面：陣列公式的定數欄讀得到、看不懂的列跳過', [r[:3] for r in M] == [('ヤミナベ!!!!', 37.2, 0), ('人生', 37.1, 0), ("What's up? Pop!", 37.9, 1), ('39', 33.9, 2), ('旧い曲', 26.1, 0)], [r[:3] for r in M])
ok('新版面：參數名讀標題列', new['params'] == {'master': ['地', '密', '瞬', '究', '終', '技'], 'append': ['鍵', '密', '瞬', '技', '拘', '究']}, new['params'])
e = M[0][3]
ok('新版面：標籤、升降、元定数、等級、參數、合計、ギミック、BPM、跳、時間、短評',
   (e.get('l'), e.get('m'), e.get('o'), e.get('ol'), e.get('r'), e.get('s'), e.get('g'), e.get('b'), e.get('h'), e.get('t'), e.get('k'))
   == ('37+ Ⅱ', 2, '37.9', '37+', [9, 6, 5, 5, 5, 3], 33, 'ソ敷交', '174-300', '▲', '2:06.47', '短評その1'), e)
ok('新版面：官方難易度往下沿用，換帶就換', [r[3].get('ol') for r in M] == ['37+', '37+', '37', '37', None], [r[3].get('ol') for r in M])
ok('新版面：一般等級不另存標籤、♯ 記號與升降照收', 'l' not in M[2][3] and M[2][3].get('m') == 1 and M[2][3].get('r')[2] == '5↑' and M[2][3].get('g') == '敷交', M[2][3])
ok('新版面：Legacy 列不沿用上一帶的等級，括號註記另存', 'ol' not in M[4][3] and M[4][3].get('a') == '~v35' and M[4][3].get('b') == '85', M[4][3])
ok('新版面 APPEND：標題是「定数」也讀得到', [r[:3] for r in A] == [('ULTIM@TE☆BE∀M!!', 38.1, 0), ('ヒバナ -Reloaded-', 33.5, 0)] and A[0][3]['r'][0] == '10*' and A[1][3]['l'] == '33+ Ⅴ' and A[1][3]['m'] == -2 and A[1][3]['o'] == '34.5', A)
old = b.parse_sheet(xlsx({'難易度表(MAS)': OLD_MAS, '難易度表(APD)': []}))
ok('舊版面：曲名在 C、定數在 H、B 是勾選框', [r[:3] for r in old['master']] == [('ヤミナベ!!!!', 37.9, 0), ('エゴイスト', 31.6, 1), ('0.0000034', 34.6, 2)], [r[:3] for r in old['master']])
e = old['master'][0][3]
ok('舊版面：參數、ギミック、BPM、跳、短評；沒有元定数', (e.get('r'), e.get('s'), e.get('g'), e.get('b'), e.get('h'), e.get('k'), e.get('o'), e.get('l')) == ([9, 6, 5, 5, 5, 3], 33, 'ソ敷交', '174-300', '▲', '短評', None, None), e)
ok('舊版面：32.5+ 這種寫法不另存標籤', all('l' not in r[3] for r in old['master']))
ok('沒有難易度表分頁：回空表不丟例外', b.parse_sheet(xlsx({'別的': [{'A': 'x'}]}))['master'] == [])
ok('定數欄有字但看不懂的列另外回報；「ー」佔位不算', new['bad'] == {'master': ['定数なし'], 'append': []} and old['bad'] == {'master': [], 'append': []}, new['bad'])
bad1 = b.parse_sheet(xlsx({'難易度表(MAS)': NEW_MAS + [{'B': '未評定', 'G': ('f', ARR, 'ー'), 'I': 'ー'}, {'B': '新寫法', 'G': ('f', ARR, "32+ 'Ⅺ'"), 'I': 32.9}], '難易度表(APD)': NEW_APD}))
ok('新的羅馬數字（Ⅺ）看不懂：列進 bad，不當成別的數值', bad1['bad']['master'] == ['定数なし', '新寫法'] and not any(r[0] in ('未評定', '新寫法') for r in bad1['master']), bad1['bad'])


# ---------- 讀到的表像不像樣（check_sheet）----------
def raises(fn, exc=ValueError):
    try:
        fn()
    except exc as ex:
        return str(ex) or True
    return False


rows = lambda n: [('t%d' % i, 30.0, 0, {}) for i in range(n)]
ok('check_sheet：MAS、APD 都夠、沒有看不懂的列 → 通過', not raises(lambda: b.check_sheet({'master': rows(700), 'append': rows(150), 'bad': {}})))
ok('check_sheet：MAS 太少 → 失敗', raises(lambda: b.check_sheet({'master': rows(10), 'append': rows(150)})))
ok('check_sheet：APD 讀成 0 列（分頁改名、標題改字）→ 失敗', raises(lambda: b.check_sheet({'master': rows(700), 'append': []})))
ok('check_sheet：看不懂的列在容忍範圍內 → 通過', not raises(lambda: b.check_sheet({'master': rows(700), 'append': rows(150), 'bad': {'master': ['a', 'b'], 'append': ['c']}})))
ok('check_sheet：看不懂的列太多 → 失敗', raises(lambda: b.check_sheet({'master': rows(700), 'append': rows(150), 'bad': {'master': ['a', 'b', 'c'], 'append': ['d']}})))

# ---------- 釘選檔：舊格式（三格）與新格式（四格）都能合併 ----------
sheet = {'master': [('A', 30.1, 0, {'k': 'a'}), ('B', 30.2, 1, {'k': 'b', 'l': 'x'})], 'append': [], 'params': {}}
pin = {'version': 40, 'params': {}, 'master': [('B', 31.0, 0, {}), ('C', 32.0, 0, {})], 'append': []}
m, src = b.merge_pin(sheet, pin, 36, 'EMERALD♯ v36β')
ok('釘選版較新且有線上沒有的曲：釘選覆蓋並補上', [r[:3] for r in m['master']] == [('A', 30.1, 0), ('B', 31.0, 0), ('C', 32.0, 0)] and m['master'][1][3] == {'k': 'b'} and 'V40' in src, (m['master'], src))
m, src = b.merge_pin(sheet, dict(pin, version=33), 36, 'EMERALD♯ v36β')
ok('線上版不比釘選版舊：用線上版', m is sheet and src == 'EMERALD♯ v36β プロセカAP難易度表', src)
m, src = b.merge_pin(sheet, None, 34, 'EMERALD V34')
ok('沒有釘選檔', m is sheet and src == 'EMERALD V34 プロセカAP難易度表', src)
m, src = b.merge_pin(dict(sheet, master=sheet['master'] + [('C', 1.0, 0, {})]), dict(pin, version=40), 36, 'EMERALD♯ v36β')
ok('線上版已含釘選全部曲目：出處標線上表的名字，不寫成「V40+」', src == 'EMERALD♯ v36β プロセカAP難易度表', src)


# ---------- main() 整段（不連網路）：試算表、master、標題都用假的；資料檔寫到暫存目錄 ----------
import json
import tempfile

SID = b.SHEET_IDS[0]
TITLES = ['曲%02d' % i for i in range(1, 13)]
JP_M = [{'id': i, 'title': t, 'assetbundleName': 'jk%d' % i} for i, t in enumerate(TITLES, 1)]
TC_M = [dict(m, publishedAt=1) for m in JP_M[:10]] + [{'id': 90, 'title': '台服獨有', 'assetbundleName': 'jk90', 'publishedAt': 1}]
JP_D = [{'musicId': m['id'], 'musicDifficulty': d, 'playLevel': 30} for m in JP_M for d in ('expert', 'master', 'append')]
TC_D = [{'musicId': m['id'], 'musicDifficulty': d, 'playLevel': 30} for m in TC_M for d in ('master', 'append')]
HDR_M, HDR_A = NEW_MAS[0], NEW_APD[0]
mrow = lambda t, g: {'B': t, 'G': ('f', ARR, g), 'I': 30.1, 'J': 1, 'K': 1, 'L': 1, 'M': 1, 'N': 1, 'O': 1, 'P': 6, 'T': '短評'}
arow = lambda t, g: {'B': t, 'G': ('f', ARR, g), 'I': 30.1, 'J': 1, 'K': 1, 'L': 1, 'M': 1, 'N': 1, 'O': 1, 'P': 6}


def book(mas=None, apd=None, apd_name='難易度表(APD)'):
    M0 = [dict(mrow(t, "30+ 'Ⅹ'♯" if i == 0 else '30.%d' % (i % 10)), **({'A': '30+'} if i == 0 else {'A': 30} if i == 1 else {})) for i, t in enumerate(TITLES)]
    A0 = [dict(arow(t, '31.%d' % (i % 10)), **({'A': 31} if i == 0 else {})) for i, t in enumerate(TITLES[:6])]
    return xlsx({'難易度表(MAS)': [HDR_M] + (M0 if mas is None else mas(M0)), apd_name: [HDR_A] + (A0 if apd is None else apd(A0))})


def run_main(tmp, xb, title='スプシ用AP難易度表EMERALD♯ v36β - Google'):
    def get(url, binary=False):
        if 'export?format=xlsx' in url:
            if SID in url:
                return xb
            raise IOError('offline')
        for name, jp, tc in (('/musics.json', JP_M, TC_M), ('/musicDifficulties.json', JP_D, TC_D)):
            if url.endswith(name):
                return jp if url.startswith(b.JP) else tc
        raise IOError('offline')

    class Resp:
        def __enter__(self):
            return self

        def __exit__(self, *a):
            pass

        def read(self, n=-1):
            return title.encode()

    def urlopen(req, timeout=0):
        if title is None:
            raise IOError('htmlview offline')
        return Resp()

    keep = (b.get, b.urllib.request.urlopen, b.OUT, b.NOTES, b.PIN, dict(b.MIN_ROWS))
    b.get, b.urllib.request.urlopen = get, urlopen
    b.OUT, b.NOTES, b.PIN = tmp / 'b30-consts.js', tmp / 'ap-notes.js', tmp / 'no-pin.json'
    b.MIN_ROWS.update(master=10, append=5)
    err = None
    try:
        b.main()
    except SystemExit as ex:
        err = str(ex) or 'exit'
    finally:
        b.get, b.urllib.request.urlopen, b.OUT, b.NOTES, b.PIN = keep[:5]
        b.MIN_ROWS.update(keep[5])
    B = b.js_payload(tmp / 'b30-consts.js', 'B30_CONSTS')
    N = b.js_payload(tmp / 'ap-notes.js', 'AP_NOTES')
    return err, B, N


import contextlib
with tempfile.TemporaryDirectory() as td, contextlib.redirect_stdout(io.StringIO()):
    tmp = pathlib.Path(td)
    R = {}
    R['no-title-first'] = run_main(tmp, book(), title=None)                    # 還沒有資料檔、標題又讀不到
    R['ok'] = run_main(tmp, book())
    base = (tmp / 'b30-consts.js').read_text(encoding='utf-8'), (tmp / 'ap-notes.js').read_text(encoding='utf-8')
    same = lambda: ((tmp / 'b30-consts.js').read_text(encoding='utf-8'), (tmp / 'ap-notes.js').read_text(encoding='utf-8')) == base
    R['no-title'] = run_main(tmp, book(), title=None) + (same(),)
    R['odd-title'] = run_main(tmp, book(), title='Sign in - Google Accounts') + (same(),)
    R['apd-renamed'] = run_main(tmp, book(apd_name='難易度表(APPEND)')) + (same(),)
    R['apd-header'] = run_main(tmp, xlsx({'難易度表(MAS)': [HDR_M] + [mrow(t, '30.1') for t in TITLES], '難易度表(APD)': [dict(HDR_A, G='定数(新)')] + [arow(t, '31.1') for t in TITLES[:6]]})) + (same(),)
    R['many-bad'] = run_main(tmp, book(mas=lambda M0: [dict(r, G=('f', ARR, "30+ 'Ⅺ'")) if i < 4 else r for i, r in enumerate(M0)])) + (same(),)
    R['shrink'] = run_main(tmp, book(mas=lambda M0: M0[:10], apd=lambda A0: A0[:5])) + (same(),)   # 18 張 → 15 張（不到九成）
    R['one-bad'] = run_main(tmp, book(mas=lambda M0: [dict(M0[0], G=('f', ARR, "30+ 'Ⅺ'♯"))] + M0[1:], apd=lambda A0: A0[:5] + [dict(A0[5], G=('f', ARR, '??'))]))
    R['changed'] = run_main(tmp, book(mas=lambda M0: [dict(M0[0], G=('f', ARR, "30+ 'Ⅸ'"))] + M0[1:]))

err, B, N = R['no-title-first']
ok('main：沒有上一版資料檔、標題又讀不到 → 不寫檔', err and B is None and N is None, err)
err, B, N = R['ok']
by = {(c['id'], c['d']): c for c in (B or {}).get('charts', [])}
ok('main：正常建置（表名、連結、製作者、記號）', not err and B['source'] == 'EMERALD♯ v36β プロセカAP難易度表' and SID in B['url'] and B['author'] == b.AUTHOR and B['marks'] == ['♯', '𝄪'] and N['source'] == B['source'], (err, B and B['source']))
ok('main：n+ 寫法的數值與標籤、日服限定、台服獨有的推估', by[(1, 'master')]['c'] == 31.0 and by[(1, 'master')]['p'] == 1 and by[(1, 'master')]['l'] == '30+ Ⅹ♯' and by[(1, 'master')]['lv'] == 30
   and by[(11, 'master')].get('jp') == 1 and by[(90, 'master')].get('e') == 1 and (7, 'append') not in by or by[(7, 'append')].get('e') == 1, by.get((1, 'master')))
ok('main：評價檔有參數、短評、表上等級（跟台服等級不同才存）', N['n']['1:master'].get('r') == [1, 1, 1, 1, 1, 1] and N['n']['1:master'].get('k') == '短評' and N['n']['1:master'].get('ol') == '30+' and 'ol' not in N['n']['2:master'], N['n'].get('1:master'))
err, B, N, un = R['no-title']
ok('main：標題讀不到、站上已是同一張表 → 沿用原本的表名，不寫成「EMERALD V33+」', not err and un and B['source'] == 'EMERALD♯ v36β プロセカAP難易度表', (err, B['source'], un))
err, B, N, un = R['odd-title']
ok('main：標題不是試算表的名字（登入頁）→ 同樣沿用', not err and un and B['source'] == 'EMERALD♯ v36β プロセカAP難易度表', (err, B['source']))
for k, what in (('apd-renamed', 'APD 分頁改名'), ('apd-header', 'APD 的「定数」標題改字'), ('many-bad', '四列定數看不懂'), ('shrink', '表上譜面掉到不到九成')):
    err, B, N, un = R[k]
    ok(f'main：{what} → 這一輪不寫檔（不會變成等級 .0 的推估）', bool(err) and un, (err, un))
err, B, N = R['one-bad']
by = {(c['id'], c['d']): c for c in B['charts']}
ok('main：一兩列定數看不懂 → 那幾張沿用上一版的值與評價，其餘照常', not err and (by[(1, 'master')]['c'], by[(1, 'master')].get('p'), by[(1, 'master')].get('l'), by[(1, 'master')].get('e')) == (31.0, 1, '30+ Ⅹ♯', None)
   and by[(6, 'append')]['c'] == 31.5 and not by[(6, 'append')].get('e') and N['n']['1:master'].get('k') == '短評' and len(B['charts']) == len(R['ok'][1]['charts']), (err, by.get((1, 'master')), by.get((6, 'append'))))
err, B, N = R['changed']
by = {(c['id'], c['d']): c for c in B['charts']}
ok('main：下一輪讀得懂了 → 用新的值', not err and by[(1, 'master')]['c'] == 30.9 and by[(1, 'master')]['l'] == '30+ Ⅸ' and 'p' not in by[(1, 'master')], by.get((1, 'master')))

print(f'\n{fail} 項失敗' if fail else '\n全部通過')
sys.exit(1 if fail else 0)
