#!/usr/bin/env python3
"""重建 data/karaoke-yt.js：練歌房（js/karaoke.js）播「完整版」用的 YouTube 影片對照。

遊戲內的音檔（music/long）與 MV 都只有約兩分鐘的 game size；完整版改嵌 YouTube。
影片從 VocaDB 公開 API 找（https://vocadb.net/api，免登入，每秒最多問一次）：
  1. 用日服 master 的曲名查 VocaDB，挑「作曲／作詞／編曲者對得上」或「演唱者有遊戲角色」的條目，
     順著 originalVersionId 往上找到原曲條目，再把原曲的所有衍生版本（/derived）一起拿來比對。
  2. m：原曲的完整版 MV（原曲條目上 pvType = Original 的 YouTube 影片；作者本人上傳優先，
     其次其他上傳、「- Topic」音軌、轉載）。原曲本身就是 SEKAI 版（書き下ろし）時不拿 Topic 音軌充當 MV。
  3. v：每個遊戲演唱版本（VOC 的音檔名）對應的完整版，通常是 SEKAI ver. CD 的「<團體> - Topic」音軌。
     VocaDB 條目演唱者（星乃一歌、初音ミク NT…）換成角色 id，跟 VOC 那列的角色集合「完全一樣」才配對。
完整版的門檻：長度 ≥ 150 秒、且比遊戲版（musics.secForMusicScoreMaker）長 20 秒以上；
標題寫 game size／ゲームサイズ／short／2DMV／3DMV 的一律不收。每支選中的影片都先問 YouTube oEmbed，
回 200（可嵌入）才收，401／403／404 就換下一支。

輸出：YT = { 歌曲 id: { m: [影片 id, 秒數], v: { 音檔名: [影片 id, 秒數] } } }；
      NONE = 查過但什麼都沒找到的歌曲 id（下次不再查）。
預設只查「YT 與 NONE 都還沒有」的新歌，外加最近 90 天上線、結果還不完整的歌（CD 常在幾個月後才發，VocaDB 也晚登）。
  --refresh        全部重查（約 750 首，每首 4～6 次 VocaDB 請求加幾次 oEmbed，要兩小時上下；中途存檔，被中斷就不帶參數再跑補完）
  --budget 360     最多跑 360 秒就存檔收工（每日排程用，剩下的隔天接著查）
  --ids 1,2,18     只重查這幾首（除錯用，會印出挑選過程）
內容沒變就不寫檔。GitHub 的 ep-songs-refresh 每天跑一次（失敗不影響其他步驟）。
重跑：python3 tools/build-karaoke-yt.py && python3 tools/stamp-assets.py
"""
import argparse
import datetime
import json
import pathlib
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

JDB = 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main'
VDB = 'https://vocadb.net/api'
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'karaoke-yt.js'
VOC_JS = ROOT / 'data' / 'karaoke-index.js'
UA = {'user-agent': 'pjsk-center-build/1.0 (+https://project-sekai-center.com)'}
# 跟 js/karaoke.js 的 CH_JP 同序（索引 = 角色 id）
CH_JP = ['', '星乃一歌', '天馬咲希', '望月穂波', '日野森志歩', '花里みのり', '桐谷遥', '桃井愛莉', '日野森雫', '小豆沢こはね', '白石杏',
         '東雲彰人', '青柳冬弥', '天馬司', '鳳えむ', '草薙寧々', '神代類', '宵崎奏', '朝比奈まふゆ', '東雲絵名', '暁山瑞希',
         '初音ミク', '鏡音リン', '鏡音レン', '巡音ルカ', 'MEIKO', 'KAITO']
VS = set(range(21, 27))
# 可以當「完整版歌曲」的 VocaDB 條目類型（ShortVersion、Instrumental、Karaoke、MusicPV 之類不要）
SONG_TYPES = {'Original', 'Remaster', 'Remix', 'Cover', 'Arrangement', 'Rearrangement', 'Other', 'Unspecified'}
BAD_TITLE = re.compile(r'game\s*-?\s*size|ゲーム\s*(サイズ|size|ver)|short\s*ver|\bshort\b|ショート|[23]D\s*MV|\btrailer\b|クロスフェード|xfd|試聴', re.I)
OFFICIAL = re.compile(r'プロジェクトセカイ|project\s*sekai|colorful\s*stage|カラフルステージ', re.I)
RECENT_DAYS = 90
MIN_LEN = 150


# ---------- 網路 ----------
_last = {'vdb': 0.0, 'yt': 0.0}
_lock = threading.Lock()
YT_GAP = 0.3
VDB_GAP = 1.05   # 兩次 VocaDB 請求的最小間隔（全部執行緒共用）；--workers 多開時調成 0.25（每秒 4 次）


def _wait(kind, gap):
    with _lock:   # 多執行緒時排隊領「下一個可以發請求的時間」，整體速率不超過 1/gap
        at = max(time.time(), _last[kind] + gap)
        _last[kind] = at
    d = at - time.time()
    if d > 0:
        time.sleep(d)


def get(url, kind=None, gap=0.0, tries=3):
    for i in range(tries):
        if kind:
            _wait(kind, gap)
        try:
            req = urllib.request.Request(url, headers=dict(UA, accept='application/json'))
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code < 500 and e.code != 429:
                raise
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))


def vdb(path, **q):
    q = {k: v for k, v in q.items() if v is not None}
    url = VDB + path + ('?' + urllib.parse.urlencode(q, doseq=True) if q else '')
    return json.loads(get(url, 'vdb', VDB_GAP))


_embed = {}


def embeddable(vid):
    """YouTube oEmbed 回 200 才算可以嵌入；401（禁止嵌入）、403、404（下架／私人）都不收。回傳 (可否, 標題)"""
    if vid not in _embed:
        url = 'https://www.youtube.com/oembed?format=json&url=' + urllib.parse.quote('https://www.youtube.com/watch?v=' + vid, safe='')
        try:
            j = json.loads(get(url, 'yt', YT_GAP))
            _embed[vid] = (True, j.get('title') or '')
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403, 404):
                _embed[vid] = (False, '')
            else:
                raise
    return _embed[vid]


# ---------- 比對工具 ----------
def norm(s):
    s = unicodedata.normalize('NFKC', s or '').lower()
    return re.sub(r'[\s\W_]+', '', s)


def name_keys(s):
    """「Orangestar(蜜柑星P)」→ {orangestar蜜柑星p, orangestar, 蜜柑星p}；拆掉括號、正規化"""
    s = unicodedata.normalize('NFKC', s or '')
    out = {norm(s)}
    for part in re.split(r'[()（）\[\]【】]', s):
        if norm(part):
            out.add(norm(part))
    return {k for k in out if k}


def credit_keys(m):
    """作曲／作詞／編曲者拆成一個個名字（多人用・、&×,／ 分隔）"""
    keys = set()
    for f in ('composer', 'lyricist', 'arranger'):
        for p in re.split(r'[、,，&＆×/／・]| feat\.? | and ', m.get(f) or ''):
            keys |= name_keys(p)
    return {k for k in keys if len(k) >= 2}


def same_name(a, b):
    if a == b:
        return True
    return (len(a) >= 3 and a in b) or (len(b) >= 3 and b in a)


def artist_keys(a):
    art = a.get('artist') or {}
    keys = name_keys(a.get('name')) | name_keys(art.get('name'))
    for n in (art.get('additionalNames') or '').split(','):
        keys |= name_keys(n)
    return keys


def credited(song, ck):
    """VocaDB 條目的製作者（非演唱者）有沒有跟日服 master 的作曲／作詞／編曲對上"""
    for a in song.get('artists') or []:
        cats = a.get('categories') or ''
        if 'Vocalist' in cats and 'Producer' not in cats:
            continue
        if any(same_name(x, y) for x in artist_keys(a) for y in ck):
            return True
    return False


def chars_of(name):
    n = unicodedata.normalize('NFKC', name or '')
    if '鏡音リン・レン' in n or '鏡音リンレン' in n:
        return {22, 23}
    return {i for i, c in enumerate(CH_JP) if c and c in n}


def vocal_set(song):
    """條目演唱者 → 角色 id 集合；有認不出來的演唱者就回 None（不拿來配對）。兼任作曲的演唱者（Producer）不算"""
    got, unknown = set(), False
    for a in song.get('artists') or []:
        cats = a.get('categories') or ''
        if 'Vocalist' not in cats or 'Producer' in cats:
            continue
        ids = chars_of(a.get('name')) | chars_of((a.get('artist') or {}).get('name'))
        if ids:
            got |= ids
        else:
            unknown = True
    return None if unknown else frozenset(got)


def has_game_chars(song):
    s = vocal_set(song)
    return bool(s and (s - VS))


# ---------- 選影片 ----------
def full_len(pv_len, entry_len, game):
    n = pv_len or 0
    if not n:
        return 0
    if n < MIN_LEN:
        return 0
    if game and n < game + 20:
        return 0
    if entry_len and abs(n - entry_len) > 40 and n < entry_len:   # 明顯比條目登記的歌短，多半是剪過的
        return 0
    return n


def pick(song, game, prefer_keys=(), allow_topic=True, used=()):
    """條目上的 YouTube 影片照優先序排好，回傳第一支「完整、可嵌入」的 [id, 秒數]"""
    cands = []
    for p in song.get('pvs') or song.get('pVs') or []:
        if p.get('service') != 'Youtube' or p.get('disabled'):
            continue
        typ, author, title = p.get('pvType'), p.get('author') or '', p.get('name') or ''
        if typ not in ('Original', 'Reprint'):
            continue
        if BAD_TITLE.search(title) or OFFICIAL.search(author):
            continue
        topic = author.endswith('- Topic')
        if topic and not allow_topic:
            continue
        n = full_len(p.get('length'), song.get('lengthSeconds'), game)
        if not n or p['pvId'] in used:
            continue
        ak = name_keys(author.replace('- Topic', ''))
        own = any(same_name(x, y) for x in ak for y in prefer_keys)
        rank = (0 if typ == 'Original' else 2) + (1 if topic else 0) + (0 if own and not topic else 0.5)
        cands.append((rank, p['pvId'], n, author))
    return choose(sorted(cands))


def pick_inst(song, ref_len):
    """伴奏條目上的 YouTube 影片：≥150 秒、跟對應的完整版長度差 8 秒以內、可嵌入"""
    cands = []
    for p in song.get('pvs') or song.get('pVs') or []:
        if p.get('service') != 'Youtube' or p.get('disabled') or p.get('pvType') not in ('Original', 'Reprint'):
            continue
        n = p.get('length') or 0
        if n < MIN_LEN or abs(n - ref_len) > 8 or BAD_TITLE.search(p.get('name') or '') or OFFICIAL.search(p.get('author') or ''):
            continue
        cands.append(((0 if p.get('pvType') == 'Original' else 1, abs(n - ref_len)), p['pvId'], n, p.get('author') or ''))
    return choose(sorted(cands))


def choose(cands):
    """cands 已照優先序排好：(排序鍵, 影片 id, 秒數, 上傳者)。回傳 [主影片, 秒數, 備用1, 備用2]：
    主影片是第一支可嵌入的；備用是同一條目上長度差 3 秒以內、也可嵌入的其他上傳（不同上傳者優先），
    前端遇到播放器錯誤 100／101／150 就依序換備用。"""
    def ok(vid):
        e, t = embeddable(vid)
        return e and not BAD_TITLE.search(t)
    first = None
    for c in cands:
        if ok(c[1]):
            first = c
            break
    if not first:
        return None
    rest = [c for c in cands if c[1] != first[1] and abs(c[2] - first[2]) <= 3]
    rest.sort(key=lambda c: (norm(c[3]) == norm(first[3]),))   # 穩定排序：先換不同上傳者，同序保留原優先序
    alts, authors = [], {norm(first[3])}
    for c in rest:
        if len(alts) >= 2:
            break
        if norm(c[3]) in authors and any(norm(x[3]) not in authors for x in rest if x[1] not in alts and x is not c):
            continue
        if ok(c[1]):
            alts.append(c[1])
            authors.add(norm(c[3]))
    return [first[1], int(first[2])] + alts


# ---------- 單首歌 ----------
SONG_FIELDS = 'PVs,Artists'


def search(title, mode):
    r = vdb('/songs', query=title, fields=SONG_FIELDS, maxResults=50, nameMatchMode=mode, sort='RatingScore', lang='Japanese')
    return r.get('items') or []


def lookup(m, rows, log=None):
    say = log or (lambda *a: None)
    title, game = m['title'], m.get('secForMusicScoreMaker') or 0
    if m.get('isFullLength'):
        game = 0   # 遊戲內本來就是完整版（例：初音ミクの激唱），只用 150 秒門檻
    ck = credit_keys(m)
    tnorm = norm(title)
    hits = []
    for mode in ('Exact', 'Auto'):
        items = search(title, mode)
        hits = [s for s in items if s.get('songType') in SONG_TYPES and norm(s.get('name')) == tnorm or
                s.get('songType') in SONG_TYPES and mode == 'Auto' and tnorm and tnorm in norm(s.get('name'))]
        hits = [s for s in hits if credited(s, ck) or has_game_chars(s)]
        if hits:
            break
    say(f'  搜尋命中 {len(hits)} 條')
    if not hits:
        return None
    # 原曲：順著 originalVersionId 往上
    # 往上走到「短版」（例：Tell Your World 的原始條目是 61 秒的 Google 廣告版）就停，完整版才是要找的原曲
    byid = {s['id']: s for s in hits}
    roots, count = [], {}
    for s in hits:
        cur, seen = s, set()
        while cur.get('originalVersionId') and cur['id'] not in seen and len(seen) < 5:
            seen.add(cur['id'])
            oid = cur['originalVersionId']
            if oid not in byid:
                try:
                    byid[oid] = vdb(f'/songs/{oid}', fields=SONG_FIELDS, lang='Japanese')
                except urllib.error.HTTPError:
                    break
            up = byid[oid]
            ul = up.get('lengthSeconds') or 0
            if up.get('songType') == 'ShortVersion' or (ul and ul < MIN_LEN and (cur.get('lengthSeconds') or 0) >= MIN_LEN):
                break
            cur = up
        if cur['id'] not in count:
            roots.append(cur)
        count[cur['id']] = count.get(cur['id'], 0) + 1
    # 原曲要對得上作曲者（或本身就是 SEKAI 角色唱的書き下ろし）；多個就取最多命中條目指向的、同數取搜尋排序前面的
    roots = [r for r in roots if credited(r, ck) or has_game_chars(r)] or roots
    root = sorted(roots, key=lambda r: -count[r['id']])[0]
    say(f'  原曲 #{root["id"]} {root.get("name")} / {root.get("artistString")}')
    pool = {root['id']: root}
    for s in hits:
        if credited(s, ck) or has_game_chars(s):
            pool.setdefault(s['id'], s)
    try:
        for s in vdb(f'/songs/{root["id"]}/derived', fields=SONG_FIELDS, lang='Japanese'):
            pool.setdefault(s['id'], s)
    except urllib.error.HTTPError:
        pass
    pool_all = list(pool.values())
    pool = {k: s for k, s in pool.items() if s.get('songType') in SONG_TYPES}

    res = {}
    prod = set()
    for a in root.get('artists') or []:
        if 'Producer' in (a.get('categories') or ''):
            prod |= artist_keys(a)
    prod |= ck
    sekai_root = has_game_chars(root)
    mv = pick(root, game, prod, allow_topic=not sekai_root)
    if mv:
        res['m'] = mv
    # v：角色集合完全一樣才配
    by_set = {}
    for s in pool.values():
        if s['id'] != root['id'] and not credited(s, ck):
            continue   # 別人翻唱的（例：某 P 用初音ミク翻唱）不算遊戲版本
        vs = vocal_set(s)
        if vs:
            by_set.setdefault(vs, []).append(s)
    v, chosen = {}, []   # chosen：(類型, 條目, 選中的影片) —— 找伴奏要用
    for abn, typ, _cap, ch in rows:
        if typ not in ('o', 'v', 's', 'a') or not ch:
            continue
        key = frozenset(ch)
        same = [r for r in rows if r[1] in ('o', 'v', 's', 'a') and frozenset(r[3]) == key]
        if len(same) > 1 and typ != 'o':
            continue   # 同一組歌手有兩個版本（例：SEKAI 版和另一版），分不出哪個是哪個
        cands = by_set.get(key, [])
        if typ != 'o':
            cands = [s for s in cands if s['id'] != root['id'] or not sekai_root or len(cands) == 1]
        # 原曲那列：原曲條目優先；其他列：衍生條目優先、有 Topic 音軌的優先
        cands.sort(key=lambda s: (0 if (typ == 'o') == (s['id'] == root['id']) else 1, -(s.get('ratingScore') or 0)))
        for s in cands:
            got = pick(s, game, prod)
            if got:
                v[abn] = got
                chosen.append((typ, s, got))
                say(f'  v {abn} {sorted(ch)} ← #{s["id"]} {s.get("artistString")}')
                break
    if v:
        res['v'] = v
    # i：完整版伴奏（off vocal）。SEKAI 版的伴奏優先，其次原曲的；長度要跟那個完整版差 8 秒以內，歌詞時間軸才對得上
    refs = [(s, got[1]) for typ, s, got in chosen if typ == 's']
    refs += [(root, (mv or [0, root.get('lengthSeconds') or 0])[1])]
    refs += [(s, got[1]) for typ, s, got in chosen if typ in ('v', 'a', 'o') and s['id'] != root['id']]
    insts = [s for s in pool_all if s.get('songType') == 'Instrumental']
    try:
        insts += [s for s in vdb('/songs', query=title, fields=SONG_FIELDS, maxResults=50, nameMatchMode='Auto',
                                 songTypes='Instrumental', lang='Japanese').get('items') or []]
    except urllib.error.HTTPError:
        pass
    for ref, ref_len in refs:
        if not ref_len:
            continue
        for s in insts:
            if s.get('originalVersionId') != ref['id']:
                continue
            got = pick_inst(s, ref_len)
            if got:
                res['i'] = got
                say(f'  i ← #{s["id"]} {s.get("name")}（對 #{ref["id"]} {ref_len} 秒）')
                break
        if 'i' in res:
            break
    return res or None


# ---------- 讀寫 ----------
def load_voc():
    voc = {}
    for line in VOC_JS.read_text(encoding='utf-8').split('export const VOC = {', 1)[1].split('\n};', 1)[0].splitlines():
        mm = re.match(r'^(\d+):(\[.*\]),?$', line.strip())
        if mm:
            voc[int(mm.group(1))] = json.loads(mm.group(2))
    return voc


def load_old():
    if not OUT.exists():
        return {}, []
    s = OUT.read_text(encoding='utf-8')
    yt = {}
    for line in s.split('export const YT = {', 1)[1].split('\n};', 1)[0].splitlines():
        mm = re.match(r'^(\d+):(\{.*\}),?$', line.strip())
        if mm:
            yt[int(mm.group(1))] = json.loads(mm.group(2))
    mm = re.search(r'export const NONE = (\[[^\]]*\]);', s)
    return yt, (json.loads(mm.group(1)) if mm else [])


HEAD = ('/* 由 tools/build-karaoke-yt.py 產生，勿手改。練歌房（js/karaoke.js）播完整版用的 YouTube 影片（資料來源 VocaDB）。\n'
        '   YT：{ 歌曲 id: { m: [原曲完整版 MV 影片 id, 秒數], v: { 演唱版本音檔名: [影片 id, 秒數] }, i: [完整版伴奏影片 id, 秒數] } }，三者都可能沒有；\n'
        '   NONE：查過但沒找到的歌曲 id（每日排程不再重查；python3 tools/build-karaoke-yt.py --refresh 全部重查）。 */\n')


def render(yt, none):
    return (HEAD + 'export const YT = {\n'
            + ',\n'.join(f'{k}:{json.dumps(v, ensure_ascii=False, separators=(",", ":"))}' for k, v in sorted(yt.items()))
            + '\n};\n'
            + 'export const NONE = ' + json.dumps(sorted(set(none)), separators=(',', ':')) + ';\n')


def save(yt, none, final=False):
    body = render(yt, none)
    old = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
    if old and old.split('export const BUILT')[0] == body:
        if final:
            print('karaoke-yt.js：沒有變化')
        return False
    OUT.write_text(body + "export const BUILT = '" + datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%MZ') + "';\n", encoding='utf-8')
    return True


def incomplete(entry, rows):
    # Another Vocal 版 VocaDB 多半不會登，不列入「還不完整」，免得每天白查
    want = [r[0] for r in rows if r[1] in ('o', 'v', 's') and r[3]]
    return not entry.get('m') or any(a not in (entry.get('v') or {}) for a in want)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--refresh', action='store_true', help='全部重查')
    ap.add_argument('--ids', help='只重查這些歌曲 id（逗號分隔），會印出挑選過程')
    ap.add_argument('--limit', type=int, default=0, help='這一輪最多查幾首（0 = 不限）')
    ap.add_argument('--budget', type=int, default=0, help='這一輪最多跑幾秒，時間到就存檔收工、剩下的下次再查（0 = 不限）')
    ap.add_argument('--workers', type=int, default=1, help='同時查幾首（每日排程用預設 1）')
    ap.add_argument('--rate', type=float, default=0, help='VocaDB 整體每秒最多幾次（預設：1 個執行緒 1 次、多個執行緒 4 次）')
    args = ap.parse_args()
    global VDB_GAP, YT_GAP
    if args.workers > 1:
        YT_GAP = 0.05   # oEmbed 只是問「能不能嵌入」，多執行緒時放寬到每秒 20 次
    if args.rate > 0:
        VDB_GAP = 1 / args.rate
    elif args.workers > 1:
        VDB_GAP = 0.25

    voc = load_voc()
    if len(voc) < 300:
        raise SystemExit(f'karaoke-index.js 的 VOC 太少（{len(voc)}），先跑 tools/build-karaoke.py')
    musics = {m['id']: m for m in json.loads(get(JDB + '/musics.json'))}
    yt, none = load_old()
    none = set(none)
    now_ms = time.time() * 1000
    if args.ids:
        todo = [int(x) for x in args.ids.split(',') if x.strip()]
    elif args.refresh:
        todo = sorted(voc)
    else:
        todo, again = [], []   # 新歌先查，最近上線、還不完整的再查一次的排後面
        for i in sorted(voc):
            m = musics.get(i)
            if i not in yt and i not in none:
                todo.append(i)
            elif m and now_ms - (m.get('publishedAt') or 0) < RECENT_DAYS * 86400000 and (i in none or incomplete(yt[i], voc[i])):
                again.append(i)
        todo += again
    todo = [i for i in todo if i in musics and i in voc]
    if args.limit:
        todo = todo[:args.limit]
    print(f'要查 {len(todo)} 首')
    verbose = bool(args.ids)
    fails, t0 = 0, time.time()
    stop = threading.Event()

    def one(i):
        if stop.is_set() or (args.budget and time.time() - t0 > args.budget):
            return i, None, 'skip'
        m = musics[i]
        try:
            if verbose:
                print(f'#{i} {m["title"]}（{m.get("composer")}）遊戲版 {m.get("secForMusicScoreMaker")} 秒')
            return i, lookup(m, voc[i], print if verbose else None), None
        except Exception as e:
            return i, None, e

    pool = ThreadPoolExecutor(max_workers=max(1, args.workers))
    n = 0
    for i, r, err in pool.map(one, todo):
        if err == 'skip':
            continue
        n += 1
        m = musics[i]
        if err is not None:   # 單首失敗（網路、VocaDB 暫時掛掉）就跳過，不寫進 NONE，下一輪再查
            print(f'#{i} {m["title"]} 查詢失敗：{err!r}', file=sys.stderr)
            fails += 1
            if fails >= 8:
                print('連續失敗太多次，先停下來', file=sys.stderr)
                stop.set()
            continue
        fails = 0
        if r:
            yt[i] = r
            none.discard(i)
        else:
            yt.pop(i, None)
            none.add(i)
        if verbose:
            print('  →', json.dumps(r, ensure_ascii=False))
        if n % 10 == 0:
            save(yt, none)   # 長跑途中定期存檔，中斷也不會白跑
            print(f'{n}/{len(todo)}…', flush=True)
    changed = save(yt, none, final=True)
    nv = sum(len(e.get('v') or {}) for e in yt.values())
    if changed:
        print(f'karaoke-yt.js：{len(yt)} 首有影片（原曲 MV {sum(1 for e in yt.values() if e.get("m"))}、'
              f'演唱版本 {sum(1 for e in yt.values() if e.get("v"))} 首 {nv} 個）、沒找到 {len(none)} 首')


if __name__ == '__main__':
    main()
