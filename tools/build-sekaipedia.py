#!/usr/bin/env python3
"""重建練歌房的 Sekaipedia 歌詞資料：data/sp-index.js（索引）＋ data/sp-lyrics/<歌曲 id>.json（每首一檔，打開那首才載）。

資料來源：Sekaipedia（https://www.sekaipedia.org），內容授權 CC BY-SA 4.0。
注意：CC BY-SA 只涵蓋 Sekaipedia 編者的貢獻（羅馬拼音、英譯、分部標註與整理）；
日文原詞的著作權屬於作詞者與權利人。練歌房顯示時標出處並連回原頁。

輸入（可以給好幾個，--src 照順序、同一頁以先給的為準；舊備份只拿來補新檔缺的頁）：
  - Special:Export 匯出的 XML（每頁只有最新版本）
  - Miraheze 的官方備份 XML（.xml／.xml.gz／.xml.bz2，含歷史版本：每頁取時間最新的 revision）
  - tools/fetch-sekaipedia.py 用 MediaWiki API 抓回來後寫成的 XML（格式同 Special:Export）
  - 也收 JSON：{頁面標題: wikitext} 或 api.php 的 query 回應
  原始檔不進 repo（Vercel 會公開整個 repo），只提交解析後的資料。

每頁取的東西（只有 Infobox song 有 song id 的歌曲頁）：
  == Lyrics == 段落裡每個 {{Lyrics line}} 的 japanese／romaji／english，照換行拆成一句一句；
  分部：{{Lyric|Ichika, Miku|…}}、{{Color|Mmj, Miku|…}}（新寫法），或 {{Miku Ichika|…}} 這種以角色名當模板名的舊寫法；
        團名（Ln／Mmj／Vbs／Wxs／Niigo／VS／Unitleaders）展開成成員，前端再跟該演唱版本的歌手取交集；
        同一句裡分段標不同人就取聯集；沒標或認不出來（GUMI、Teto…）就留空＝全員。
  分頁：<tabber> 與 {{#tag:tabber|…}} 的分頁標題（Game Version／Full Version／SEKAI／VIRTUAL SINGER…）記成區塊名；
        有遊戲版就只留遊戲版的區塊（各演唱版本分開），沒有才留第一個完整版。愚人節等特別分頁略過。

輸出每首：{"src":…,"t":頁面標題,"b":[{"n":"Game Version/SEKAI","g":1,"l":[[原文,羅馬拼音,英譯,[角色 id…]],…]},…]}
（沒有分部的句子不寫第 4 欄）。內容沒變就不寫檔。

用法：
    python3 tools/build-sekaipedia.py --src 匯出.xml [--src 舊備份.xml.gz] [--date 2026-12-05]
"""
import argparse
import bz2
import gzip
import hashlib
import json
import pathlib
import re
import sys
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / 'data' / 'sp-lyrics'
INDEX = ROOT / 'data' / 'sp-index.js'
SITE = 'https://www.sekaipedia.org'

# 角色名（小寫、去掉空白與符號）→ 遊戲角色 id；團名展開成成員
NAMES = {
    'ichika': 1, 'saki': 2, 'honami': 3, 'shiho': 4, 'minori': 5, 'haruka': 6, 'airi': 7, 'shizuku': 8,
    'kohane': 9, 'an': 10, 'akito': 11, 'toya': 12, 'touya': 12, 'tsukasa': 13, 'emu': 14, 'nene': 15, 'rui': 16,
    'kanade': 17, 'mafuyu': 18, 'ena': 19, 'mizuki': 20, 'miku': 21, 'rin': 22, 'len': 23, 'luka': 24, 'meiko': 25, 'kaito': 26,
}
UNITS = {
    'ln': [1, 2, 3, 4], 'leoneed': [1, 2, 3, 4], 'mmj': [5, 6, 7, 8], 'moremorejump': [5, 6, 7, 8],
    'vbs': [9, 10, 11, 12], 'vividbadsquad': [9, 10, 11, 12], 'wxs': [13, 14, 15, 16], 'wonderlandsshowtime': [13, 14, 15, 16],
    'niigo': [17, 18, 19, 20], 'n25': [17, 18, 19, 20], '25ji': [17, 18, 19, 20], 'nightcord': [17, 18, 19, 20],
    'vs': [21, 22, 23, 24, 25, 26], 'virtualsinger': [21, 22, 23, 24, 25, 26], 'virtualsingers': [21, 22, 23, 24, 25, 26],
    'unitleaders': [1, 5, 9, 13, 17], 'leaders': [1, 5, 9, 13, 17],
}
SKIP_TAB = re.compile(r'april\s*fool|ensemble\s*stars|movie|anime', re.I)


def norm_tok(s):
    return re.sub(r'[^a-z0-9]', '', s.lower())


def who_ids(s):
    """'Ichika, Miku'／'Mmj, Miku'／'Miku Ichika'（舊模板名）→ 角色 id（排序、去重）；認不出來的名字丟掉"""
    ids = set()
    for tok in re.split(r'\s*(?:,|&|\band\b|＆|、)\s*', s or ''):
        t = norm_tok(tok)
        if not t:
            continue
        if t in NAMES:
            ids.add(NAMES[t])
        elif t in UNITS:
            ids.update(UNITS[t])
        else:   # 舊寫法的模板名用空白分隔多個人（Miku Ichika）
            for w in tok.split():
                w2 = norm_tok(w)
                if w2 in NAMES:
                    ids.add(NAMES[w2])
                elif w2 in UNITS:
                    ids.update(UNITS[w2])
    return sorted(ids)


def is_singer_template(name):
    """舊寫法：模板名就是角色名或團名（Miku、Miku Ichika、leo/need、Miku Mmj）"""
    ws = [norm_tok(w) for w in re.split(r'[\s,]+', name) if norm_tok(w)]
    return bool(ws) and all(w in NAMES or w in UNITS for w in ws) or norm_tok(name) in UNITS


# ---------------- 讀檔 ----------------
def open_any(path):
    p = str(path)
    if p.endswith('.gz'):
        return gzip.open(p, 'rb')
    if p.endswith('.bz2'):
        return bz2.open(p, 'rb')
    return open(p, 'rb')


def read_xml(path):
    """MediaWiki 匯出格式（Special:Export、Miraheze 備份都是）：每頁取時間最新的 revision；回 {標題: (wikitext, 時間)}（只收主命名空間）"""
    out = {}
    title = ns = None
    best = None   # (時間, 內容)
    rev_ts = rev_text = None
    with open_any(path) as f:
        for ev, el in ET.iterparse(f, events=('end',)):
            tag = el.tag.rsplit('}', 1)[-1]
            if tag == 'title':
                title = el.text or ''
            elif tag == 'ns':
                ns = (el.text or '').strip()
            elif tag == 'timestamp':
                rev_ts = el.text or ''
            elif tag == 'text':
                rev_text = el.text or ''
            elif tag == 'revision':
                if rev_text is not None and (best is None or (rev_ts or '') >= best[0]):
                    best = (rev_ts or '', rev_text)
                rev_ts = rev_text = None
                el.clear()
            elif tag == 'page':
                if ns in (None, '0') and title and best:
                    out[title] = (best[1], best[0])
                title = ns = None
                best = None
                el.clear()
    return out


def read_json(path):
    d = json.loads(pathlib.Path(path).read_text(encoding='utf-8'))
    out = {}
    def from_api(q):
        for pg in (q.get('query') or {}).get('pages') or []:
            revs = pg.get('revisions') or []
            if not revs:
                continue
            r = revs[-1]
            txt = ((r.get('slots') or {}).get('main') or {}).get('content') or r.get('content') or ''
            out[pg.get('title')] = (txt, r.get('timestamp') or '')
    if isinstance(d, list):
        for q in d:
            from_api(q)
    elif isinstance(d, dict) and 'query' in d:
        from_api(d)
    elif isinstance(d, dict):
        for k, v in d.items():
            out[k] = (v, '') if isinstance(v, str) else (v.get('text', ''), v.get('ts', ''))
    return out


def read_src(path):
    return read_json(path) if str(path).endswith('.json') else read_xml(path)


# ---------------- wikitext 小解析器 ----------------
def match_braces(s, i):
    """s[i:i+2] == '{{'：回傳對應的 '}}' 之後的位置（找不到回 len(s)）"""
    depth = 0
    j = i
    n = len(s)
    while j < n:
        if s.startswith('{{', j):
            depth += 1
            j += 2
        elif s.startswith('}}', j):
            depth -= 1
            j += 2
            if depth == 0:
                return j
        else:
            j += 1
    return n


def split_args(inner):
    """模板內容照最外層的 | 切開（[[ ]] 與 {{ }} 裡的 | 不算）"""
    out, cur, d1, d2, j = [], [], 0, 0, 0
    while j < len(inner):
        if inner.startswith('{{', j):
            d1 += 1; cur.append('{{'); j += 2; continue
        if inner.startswith('}}', j):
            d1 -= 1; cur.append('}}'); j += 2; continue
        if inner.startswith('[[', j):
            d2 += 1; cur.append('[['); j += 2; continue
        if inner.startswith(']]', j):
            d2 -= 1; cur.append(']]'); j += 2; continue
        c = inner[j]
        if c == '|' and d1 == 0 and d2 == 0:
            out.append(''.join(cur)); cur = []
        else:
            cur.append(c)
        j += 1
    out.append(''.join(cur))
    return out


def tname(raw):
    return re.sub(r'\s+', ' ', raw.replace('_', ' ')).strip()


def strip_markup(s):
    s = re.sub(r'<!--.*?-->', '', s, flags=re.S)
    s = re.sub(r'<ref[^>]*/>', '', s)
    s = re.sub(r'<ref[^>]*>.*?</ref>', '', s, flags=re.S)
    s = re.sub(r'<references\s*/?>(.*?</references>)?', '', s, flags=re.S)
    s = re.sub(r'<br\s*/?>', '\n', s, flags=re.I)
    s = re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]*)\]\]', r'\1', s)
    s = re.sub(r"'''?", '', s)
    s = re.sub(r'</?[a-zA-Z][^>]*>', '', s)
    s = s.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"')
    return s


def segments(s, who=None):
    """欄位內容 → [(歌手 id 清單或 None, 文字)]：展開 Lyric／Color／角色名模板與 ruby，其他模板丟掉"""
    out = []
    i = 0
    buf = []
    while i < len(s):
        if s.startswith('{{', i):
            if buf:
                out.append((who, ''.join(buf))); buf = []
            j = match_braces(s, i)
            args = split_args(s[i + 2:j - 2])
            name = tname(args[0])
            low = name.lower()
            if low in ('lyric', 'color', 'colour') and len(args) >= 3:
                out.extend(segments('|'.join(args[2:]), who_ids(args[1])))
            elif low in ('lyric', 'color', 'colour') and len(args) == 2:
                out.extend(segments(args[1], who))
            elif low == 'ruby' and len(args) >= 2:
                out.extend(segments(args[1], who))
            elif low == '!':
                out.append((who, '|'))
            elif len(args) >= 2 and is_singer_template(name):
                out.extend(segments('|'.join(args[1:]), who_ids(name)))
            i = j
            continue
        buf.append(s[i])
        i += 1
    if buf:
        out.append((who, ''.join(buf)))
    return out


def field_lines(value):
    """一個欄位 → [(文字, [角色 id])]，一行一句；同一行分段標不同人取聯集"""
    lines = [[]]
    for who, txt in segments(value):
        parts = strip_markup(txt).split('\n')
        for k, p in enumerate(parts):
            if k:
                lines.append([])
            lines[-1].append((who, p))
    out = []
    for segs in lines:
        text = re.sub(r'[ \t　]+', ' ', ''.join(p for _, p in segs)).strip()
        if not text:
            continue
        ids = set()
        for who, p in segs:
            if who and p.strip():
                ids.update(who)
        out.append((text, sorted(ids)))
    return out


def lyrics_section(text):
    m = re.search(r'^==\s*Lyrics\s*==\s*$', text, re.M)
    if not m:
        return ''
    rest = text[m.end():]
    m2 = re.search(r'^==[^=].*?==\s*$', rest, re.M)
    return rest[:m2.start()] if m2 else rest


def tab_events(sec):
    """分頁結構：回傳事件 (位置, 種類, 資料)，種類 open／close／label"""
    ev = []
    for m in re.finditer(r'<tabber>', sec):
        ev.append((m.end(), 'open', None))
    for m in re.finditer(r'</tabber>', sec):
        ev.append((m.start(), 'close', None))
    for m in re.finditer(r'\{\{\s*#tag:tabber\s*\|', sec):
        ev.append((m.end(), 'open', None))
        ev.append((match_braces(sec, m.start()) - 2, 'close', None))
    # 分頁標題：分頁開頭或分隔（|-|、{{!}}-{{!}}）後面的「標題 =」
    for m in re.finditer(r'(<tabber>|\{\{\s*#tag:tabber\s*\||\|-\||\{\{!\}\}-\{\{!\}\})\s*([^=\n{}|<>]{1,80}?)\s*=', sec):
        ev.append((m.end(1), 'label', m.group(2).strip()))
    order = {'close': 0, 'open': 1, 'label': 2}
    return sorted(ev, key=lambda e: (e[0], order[e[1]]))


def blocks(sec):
    """Lyrics 段落 → [(分頁路徑, [(原文, 拼音, 英譯, [角色 id])])]"""
    ev = tab_events(sec)
    out = []
    i = 0
    while True:
        m = re.search(r'\{\{\s*[Ll]yrics[ _]?line\s*\|', sec[i:])
        if not m:
            break
        st = i + m.start()
        en = match_braces(sec, st)
        stack = []
        for pos, kind, data in ev:
            if pos > st:
                break
            if kind == 'open':
                stack.append('')
            elif kind == 'close' and stack:
                stack.pop()
            elif kind == 'label' and stack:
                stack[-1] = data
        path = tuple(x for x in stack if x)
        args = split_args(sec[st + 2:en - 2])
        f = {}
        for a in args[1:]:
            k, eq, v = a.partition('=')
            if eq:
                f[norm_tok(k)] = v
        ja, ro, en_ = field_lines(f.get('japanese', '')), field_lines(f.get('romaji', '')), field_lines(f.get('english', ''))
        rows = []
        for k, (txt, ids) in enumerate(ja):
            r = ro[k][0] if k < len(ro) else ''
            e = en_[k][0] if k < len(en_) else ''
            ids = ids or (ro[k][1] if k < len(ro) else [])
            rows.append((txt, r, e, ids))
        if rows:
            if out and out[-1][0] == path:
                out[-1][1].extend(rows)
            else:
                out.append((path, rows))
        i = en
    return out


def song_id(text):
    m = re.search(r'\|\s*song id\s*=\s*(\d+)', text)
    return int(m.group(1)) if m else 0


def build_song(title, text):
    sec = lyrics_section(text)
    if not sec:
        return None
    bl = [(p, rows) for p, rows in blocks(sec) if not any(SKIP_TAB.search(x) for x in p)]
    if not bl:
        return None
    game = [(p, rows) for p, rows in bl if any(re.search(r'game', x, re.I) for x in p)]
    keep = game or [bl[0]]
    out = []
    for p, rows in keep:
        lines = [[t, r, e] + ([ids] if ids else []) for t, r, e, ids in rows]
        out.append({'n': '/'.join(p), 'g': 1 if game else 0, 'l': lines})
    return {'t': title, 'b': out}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', action='append', required=True, help='輸入檔（可給多個，先給的優先）')
    ap.add_argument('--date', default='', help='資料日期（預設取用到的頁面裡最新的編輯日期）')
    a = ap.parse_args()
    pages, sdate = {}, []
    for si, s in enumerate(a.src):
        got = read_src(s)
        n0 = len(pages)
        for k, v in got.items():
            if k not in pages:
                pages[k] = (v[0], v[1], si)
        sdate.append(max((v[1] or '' for v in got.values()), default='')[:10])   # 這個來源的資料日期（裡面最新的編輯時間）
        print(f'{s}：{len(got)} 頁（新增 {len(pages) - n0} 頁，資料日期 {sdate[-1] or "?"}）')
    songs, latest, from_src = {}, '', {}
    for title, (text, ts, si) in pages.items():
        sid = song_id(text)
        if not sid:
            continue
        s = build_song(title, text)
        if not s:
            continue
        if sid in songs:   # 同一個 id 有兩頁（改名留下的舊頁）：留句數多的
            if sum(len(b['l']) for b in songs[sid]['b']) >= sum(len(b['l']) for b in s['b']):
                continue
        songs[sid] = s
        from_src[sid] = si
        latest = max(latest, ts or '')
    if len(songs) < 50:
        raise SystemExit(f'解析出來的歌太少（{len(songs)} 首），輸入檔可能不對，不寫檔')
    date = a.date or (latest[:10] if latest else '')
    older = sorted(sid for sid, si in from_src.items() if si > 0)
    note = f'；其中 {len(older)} 首新資料裡沒有，用較舊的備份（{"、".join(sorted({sdate[from_src[x]] for x in older if sdate[from_src[x]]}))}）補' if older else ''
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    idx, changed, total = {}, 0, 0
    for sid in sorted(songs):
        d = (a.date if from_src[sid] == 0 and a.date else sdate[from_src[sid]]) or date
        body = json.dumps(dict({'src': f'Sekaipedia (www.sekaipedia.org), CC BY-SA 4.0, {d}'}, **songs[sid]), ensure_ascii=False, separators=(',', ':'))
        p = OUT_DIR / f'{sid}.json'
        if not p.exists() or p.read_text(encoding='utf-8') != body:
            p.write_text(body, encoding='utf-8'); changed += 1
        total += len(body.encode('utf-8'))
        idx[str(sid)] = hashlib.sha256(body.encode('utf-8')).hexdigest()[:8]
    removed = 0
    for p in OUT_DIR.glob('*.json'):
        if p.stem.isdigit() and p.stem not in idx:
            p.unlink(); removed += 1
    head = ('/* 由 tools/build-sekaipedia.py 產生，勿手改。練歌房的歌詞資料（原文、羅馬拼音、英譯、分部）索引：歌曲 id → 內容雜湊（頁面標題在每首的檔案裡）。\n'
            f'   資料來源：Sekaipedia（www.sekaipedia.org），CC BY-SA 4.0，{date} 的資料{note}。CC BY-SA 只涵蓋編者的貢獻（羅馬拼音、英譯、分部標註），\n'
            '   日文原詞的著作權屬於作詞者與權利人。每首的內容在 data/sp-lyrics/<id>.json（打開那首歌才載）。 */\n')
    text = head + f'export const SP_SRC = {json.dumps({"name": "Sekaipedia", "url": SITE, "license": "CC BY-SA 4.0", "date": date}, ensure_ascii=False)};\n' \
        + 'export const SP = ' + json.dumps(idx, ensure_ascii=False, separators=(',', ':')) + ';\n'
    if not INDEX.exists() or INDEX.read_text(encoding='utf-8') != text:
        INDEX.write_text(text, encoding='utf-8')
    multi = sum(1 for s in songs.values() if any(len(l) > 3 for b in s['b'] for l in b['l']))
    print(f'sp-lyrics：{len(songs)} 首（有分部 {multi} 首），寫入 {changed} 檔、刪除 {removed} 檔，合計 {total // 1024} KB；索引 {INDEX.stat().st_size // 1024} KB；資料日期 {date}{note}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
