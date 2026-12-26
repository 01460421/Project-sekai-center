#!/usr/bin/env python3
"""重建 worker/src/hi-chars.js（PRO SEK"AI" 的 26 張角色設定卡）。

來源：每位角色一個 <代稱>.json（依官方劇本整理，含出處）。出處（facts[].src、evidence）只留在來源稿，不進輸出。
檢查：欄位、筆數、長度、編號與代稱對不對得上、有沒有表情符號；任何一項不合就不寫檔、離開碼 1。
劇透：facts 的出處如果是台服還沒開放的活動或卡片，那一條先不收（會印出來），等開放後重跑就會補上。
      asks（範例問題）每條可以是文字，或 {"text", "src"}。出處還沒開放、或文字裡寫到還沒開放的活動名稱時照收，另記開放時間（ask_at），
      由 hi-persona.js 的 publicChars 依現在時間過濾，時間到會自己出現。
內容沒變就不寫檔。

用法：python3 tools/build-hi-chars.py <來源資料夾> [--out 檔案] [--partial] [--check]
  --partial  還沒湊齊 26 位也產生（開發用）
  --check    只檢查，不寫檔；輸出跟現有檔案不同時離開碼 1
"""
import argparse
import json
import pathlib
import re
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
# 編號順序。[代稱, 全名, 短名, 團, 角色色（同 js/app.js 的 CHARA_COLOR）, 劇情開始時的年級（0＝虛擬歌手；奏是函授制，照同輩算）]
TABLE = [
    ['ichika', '星乃一歌', '一歌', 'ln', '#33aaee', 1], ['saki', '天馬咲希', '咲希', 'ln', '#ffdd44', 1],
    ['honami', '望月穗波', '穗波', 'ln', '#ee6666', 1], ['shiho', '日野森志步', '志步', 'ln', '#bbdd22', 1],
    ['minori', '花里實乃理', '實乃理', 'mmj', '#ffccaa', 1], ['haruka', '桐谷遙', '遙', 'mmj', '#99ccff', 1],
    ['airi', '桃井愛莉', '愛莉', 'mmj', '#ffaacc', 2], ['shizuku', '日野森雫', '雫', 'mmj', '#99eedd', 2],
    ['kohane', '小豆澤心羽', '心羽', 'vbs', '#ff6699', 1], ['an', '白石杏', '杏', 'vbs', '#00bbdd', 1],
    ['akito', '東雲彰人', '彰人', 'vbs', '#ff7722', 1], ['toya', '青柳冬彌', '冬彌', 'vbs', '#0077dd', 1],
    ['tsukasa', '天馬司', '司', 'wxs', '#ffbb00', 2], ['emu', '鳳笑夢', '笑夢', 'wxs', '#ff66bb', 1],
    ['nene', '草薙寧寧', '寧寧', 'wxs', '#33dd99', 1], ['rui', '神代類', '類', 'wxs', '#bb88ee', 2],
    ['kanade', '宵崎奏', '奏', 'n25', '#bb6688', 2], ['mafuyu', '朝比奈真冬', '真冬', 'n25', '#8888cc', 2],
    ['ena', '東雲繪名', '繪名', 'n25', '#ccaa88', 2], ['mizuki', '曉山瑞希', '瑞希', 'n25', '#ddaacc', 1],
    ['miku', '初音未來', '未來', 'vs', '#33ccbb', 0], ['rin', '鏡音鈴', '鈴', 'vs', '#ffcc11', 0],
    ['len', '鏡音連', '連', 'vs', '#ffee11', 0], ['luka', '巡音流歌', '流歌', 'vs', '#ffbbcc', 0],
    ['meiko', 'MEIKO', 'MEIKO', 'vs', '#dd4444', 0], ['kaito', 'KAITO', 'KAITO', 'vs', '#3366cc', 0],
]
# 清單欄位：[最少幾條, 最多幾條, 每條最長]；文字欄位：最長
LISTS = {'grades': (2, 2, 60), 'tone': (4, 7, 60), 'topics': (3, 8, 24), 'avoid': (2, 4, 50), 'asks': (4, 4, 24), 'samples': (2, 3, 80)}
TEXTS = {'unit': 24, 'self': 24, 'view': 70, 'hello': 24, 'decline': 60, 'error': 60}
MAX_FACTS, FACT_LEN, MAX_CALLS, MAX_CARD = 12, 60, 14, 1500
EMOJI = re.compile('[\U0001F000-\U0001FAFF\u2600-\u2604\u2607-\u2668\u2670-\u26FF\u2700-\u27BF\uFE0F]')   # ☆★♪ 是遊戲裡的用字，不算


def const(path, name):
    """讀 data/*.js 裡 export const 名稱=… 的 JSON"""
    s = path.read_text(encoding='utf-8')
    m = re.search(r'export const ' + name + r'\s*=\s*', s)
    if not m:
        raise ValueError(f'{path.name} 沒有 {name}')
    return json.JSONDecoder().raw_decode(s[m.end():])[0]


def unreleased():
    """回傳 文字 → 台服還沒開放的 (來源, 開放時間)；都開放了是 None。時間是 unix 秒，不知道是 0"""
    now = time.time()
    data = ROOT / 'data'
    ev = {e[0]: e[5] / 1000 for e in const(data / 'event-info.js', 'EVENT_INFO')['ev']}
    last = max(i for i, t in ev.items() if t <= now)
    sid_ev = {ep[2]: e[0] for f in ('stories-index-jp.js', 'stories-index.js') for e in const(data / f, 'ST_EVENTS') for ep in e[4]}
    names = {e[1]: e[0] for f in ('stories-index-jp.js', 'stories-index.js') for e in const(data / f, 'ST_EVENTS')}
    cards = {ep[1]: int(k) for f in ('stories-index-jp.js', 'stories-index.js') for k, eps in const(data / f, 'ST_CARDS').items() for ep in eps}
    src = (data / 'cards-extra.js').read_text(encoding='utf-8')
    rel = {int(a): int(b) for a, b in re.findall(r'(?:^|[{,\n])\s*"?(\d+)"?\s*:\s*\[\s*\d+\s*,\s*(\d+)', src)}
    if len(rel) < 1000:
        raise ValueError('cards-extra.js 的格式變了，讀不到上線日')

    def late_ev(i):
        return ev[i] > now if i in ev else i > last

    def check(text):
        for m in re.findall(r'event_(\d{1,4})_\d', text):
            if late_ev(int(m)):
                return 'event_' + m, int(ev.get(int(m), 0))
        for sid in re.findall(r'[A-Za-z0-9]+(?:_[A-Za-z0-9]+)+', text):
            if sid in sid_ev and late_ev(sid_ev[sid]):
                return sid, int(ev.get(sid_ev[sid], 0))
            if sid in cards and rel.get(cards[sid], now + 1) > now:
                return sid, rel.get(cards[sid], 0)
        for n, i in names.items():
            if n in text and late_ev(i):
                return n, int(ev.get(i, 0))
        return None
    return check


def card(raw, i, late, errs, notes):
    key, name, short, unit, color, first = TABLE[i]
    bad = lambda s: errs.append(f'{key}：{s}')
    if raw.get('id') != i + 1 or raw.get('key') != key or raw.get('name') != name:
        bad(f"id／key／name 應該是 {i + 1}／{key}／{name}")
    out = {'id': i + 1, 'key': key, 'name': name, 'short': short, 'team': unit, 'color': color, 'first': first}
    for k, top in TEXTS.items():
        v = raw.get(k)
        if not isinstance(v, str) or not v.strip():
            bad(f'缺 {k}')
        elif len(v) > top:
            bad(f'{k} 太長（{len(v)}／{top}）')
        else:
            out[k] = v.strip()
    asks, ask_at = raw.get('asks'), {}
    if isinstance(asks, list):
        srcs = [str(x.get('src') or '') if isinstance(x, dict) else '' for x in asks]
        asks = [x.get('text') if isinstance(x, dict) else x for x in asks]
        for n, (x, s) in enumerate(zip(asks, srcs)):
            hit = late(f'{x} {s}')
            if hit:
                ask_at[n] = hit[1]
                notes.append(f'{key}：台服還沒開放，範例問題先不顯示「{x}」（{hit[0]}）')
    for k, (lo, hi, top) in LISTS.items():
        v = asks if k == 'asks' else raw.get(k)
        if not isinstance(v, list) or not all(isinstance(x, str) and x.strip() for x in v):
            bad(f'{k} 要是文字清單')
            continue
        if not lo <= len(v) <= hi:
            bad(f'{k} 要 {lo}～{hi} 條（現在 {len(v)}）')
        for x in v:
            if len(x) > top:
                bad(f'{k} 太長（{len(x)}／{top}）：{x}')
        out[k] = [x.strip() for x in v]
    if ask_at:
        out['ask_at'] = ask_at
    c = raw.get('calls')
    if not isinstance(c, dict) or not c or len(c) > MAX_CALLS or not all(isinstance(x, str) and len(a) + len(x) <= 60 for a, x in c.items()):
        bad('calls 的格式或長度不對')
    else:
        out['calls'] = c
    facts = raw.get('facts')
    if not isinstance(facts, list) or not 3 <= len(facts) <= MAX_FACTS:
        bad(f'facts 要 3～{MAX_FACTS} 條')
    else:
        out['facts'] = []
        for f in facts:
            t, s = (f.get('text'), f.get('src')) if isinstance(f, dict) else (None, None)
            s = '；'.join(map(str, s)) if isinstance(s, list) else s   # 出處有人寫文字、有人寫清單
            if not t or not s:
                bad('facts 每條都要有 text 與 src')
            elif len(t) > FACT_LEN:
                bad(f'facts 太長（{len(t)}／{FACT_LEN}）：{t}')
            elif late(s):
                notes.append(f'{key}：台服還沒開放，先不收「{t}」（{late(s)[0]}）')
            else:
                out['facts'].append(t.strip())
    text = json.dumps(out, ensure_ascii=False)
    if EMOJI.search(text):
        bad('有表情符號：' + ' '.join(EMOJI.findall(text)))
    if re.search(r'https?://|<[a-z/]', text):
        bad('不能有網址或標籤')
    if len(text) > MAX_CARD:
        bad(f'整張卡太長（{len(text)}／{MAX_CARD}）')
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('--out', default=str(ROOT / 'worker/src/hi-chars.js'))
    ap.add_argument('--partial', action='store_true')
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args()
    src, errs, notes, cards = pathlib.Path(a.src), [], [], []
    late = unreleased()
    known = {t[0] for t in TABLE}
    notes += [f'{p.name}：不是角色代稱，略過' for p in sorted(src.glob('*.json')) if p.stem not in known]
    for i, t in enumerate(TABLE):
        p = src / (t[0] + '.json')
        if not p.exists():
            if not a.partial:
                errs.append(f'{t[0]}：缺檔')
            continue
        try:
            raw = json.loads(p.read_text(encoding='utf-8'))
        except ValueError as e:
            errs.append(f'{t[0]}：不是合法 JSON（{e}）')
            continue
        if isinstance(raw, dict):
            cards.append(card(raw, i, late, errs, notes))
        else:
            errs.append(f'{t[0]}：最外層要是物件')
    for n in notes:
        print('  ' + n)
    if errs or not cards:
        print('\n'.join('✕ ' + e for e in errs) or '✕ 沒有任何設定卡', file=sys.stderr)
        return 1
    body = ('/* 由 tools/build-hi-chars.py 產生，勿手改。PRO SEK"AI" 的角色設定卡，用法見 hi-persona.js。\n'
            '   first＝劇情開始時的年級（0＝虛擬歌手）；grades＝[升級前, 目前]；team＝ln mmj vbs wxs n25 vs；facts 只收台服已開放的劇情；\n'
            '   ask_at＝{第幾個 asks: 台服開放的 unix 秒，0＝不知道}，沒有這欄就是都能問。 */\n'
            'export const CHARS = {\n' + ''.join(f"  {c['key']}: {json.dumps(c, ensure_ascii=False)},\n" for c in cards) + '};\n')
    out = pathlib.Path(a.out)
    same = out.exists() and out.read_text(encoding='utf-8') == body
    if a.check:
        print('一致' if same else '跟現有檔案不同')
        return 0 if same else 1
    if not same:
        out.write_text(body, encoding='utf-8')
    print(f"{len(cards)} 位，{len(body.encode())} bytes{'（沒有變動）' if same else ''}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
