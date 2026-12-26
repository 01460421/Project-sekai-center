#!/usr/bin/env python3
"""排程預測（app.html?page=sched）：把日服的活動與卡池排程換算成台服預測，並逐期回測。

官方沒明說、但資料裡很乾淨的規律：台服的活動與卡池 id、素材名都跟日服一模一樣，開放時間是日服「同一天、同一個當地時刻」
再加一年（所以跨 2/29 那一年差 366 天、其他年差 365 天；台灣比日本慢一小時，換成 UTC 就是多 1 小時）。
這支不把規律寫死：每一期拿「之前幾期」的命中率在四條候選規則裡挑一條（同一天加一年／加 365 天／加 366 天／照上一期的延遲），
用它預測這一期，再跟台服 master 的實際時間比——這就是逐期回測；最近的規則就拿來算未來。卡池另外依名稱分類（生日、周年、
新春、復刻、FES、WL、通行證、免費、禮物、選擇清單、PU、一般），每一類從過去的偏差學一個修正量（周年類台服會提早幾天之類）。

輸出 data/schedule-forecast.js，內容沒變就不寫檔：
  SCHED_FORECAST = { built, rule, eras, evBack, evFuture, gaBack, gaFuture, gaNow, cats, anomalies, manual }
  evBack 每列 [台服 id, 名稱, 類型, 日服開始, 台服實際開始, 預測開始, 用的規則, 偏差小時, 命中, 長度差小時]
  evFuture 每列 [id, 名稱, 類型, 開始, 結算, 結束, 來源 tw|pred, 日服 id, 模型是否同意]
  gaBack 每列 [id, 名稱, 池型, 分類, 日服開始, 台服實際開始, 預測開始, 偏差小時, 命中]
  gaFuture 每列 [id, 名稱, 池型, 分類, 開始, 結束, [[卡 id, 角色, 星級, 素材名]…], 活動 id, 站上列表差幾天|null, 來源 tw|pred|jp, 信心（台服沒有同類卡池可回測時為 null）, 日服開始（pred 實際、jp 推估；tw 為 null）, (jp) 規則名, (jp) 提示, 扣費規則, 天井貼紙]
  gaNow：台服已經開始、還沒結束的卡池，欄位同 gaFuture（存石規劃填「已抽」用；排程預測頁只看 gaFuture）；
    已經結束但跟還沒結束的池共用天井貼紙的也留著（絢爛慶典池結束後，貼紙接著算進下一期活動池）
  最後一欄是天井可用的交換券（master 的 gachaCeilExchangeSummaries）：L 限定招募貼紙交換券（粉券）、N 招募貼紙交換券（綠券）、
    B 兩種都收、- 都不收、空字串＝沒有天井或還沒公布（tickets_of）
  天井貼紙：gachaCeilItemId，同一個值的池共用天井進度（同角色的生日池與 Memories 池等）；沒有天井是 0。推估的生日池沒有 id，用「角色-月份」
  扣費規則 [j 一般|p 有償池|f 免費|t 專用券, 每抽水晶, 最多幾抽(0=不限), 推估?]（cost_of；日服還沒公布的照同類卡池推估）
  evFuture 來源 jp（日服還沒公布、用日服自己的規律推估）的列多 [日服推估開始, 團體候選1, 候選2, 混活比例, 規則名]
  evInfo：已知期數的活動 {id: [加成屬性, [[角色, 團]…], [[卡 id, 角色, 稀有度, 屬性, 技能分類, 素材名]…]]}；
  gaFuture 的 PU 卡每張 [卡 id, 角色, 稀有度, 素材名, 屬性, 技能分類]；第二層卡池第 14 欄 [角色, 屬性候選, birthday|event]；
  第二層活動列再多 [屬性候選, 4★ 可能輪空的團員]；jp.cards：屬性輪替、4★ 輪空、4★ 技能出現率、生日卡屬性的回測。
  jp：第二層的回測與規則；jpBack 每列 [日服 id, 名稱, 類型, 實際開始, 預測開始, 規則, 偏差小時, 命中, 預測類型, 類型命中, 實際團體, 候選1, 候選2]

第二層（日服自己的規律，推估日服還沒公布的）：日服的排程本身一年一年很像（10/11、10/21、10/31…），所以「去年同日的下一期」是主規則，
「結算後隔兩天 15:00」是節奏規則，一樣逐期挑；類型照模板（嘉年華已停辦）；團體用「最久沒輪到的團」給前兩名候選（屬性查過沒有規律，不猜）。
卡池每一類在「去年同日／活動開始日 12:00／每月第一個週一 04:00（通行證）／每月 12 日 12:00（復刻）／WL 前 7 天」裡挑回測最高的規則。

    python3 tools/build-schedule-forecast.py        # 日服 master 用 jp_master 抓；離線測試可設 SCHED_JP_DIR 指向放 jp_events.json/jp_gachas.json 的資料夾
    python3 tools/stamp-assets.py
"""
import collections
import datetime
import json
import os
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from tc_source import TC, tc_json
from jp_master import get_jp
from card_facts import SKILL_CAT, ATTR5, UNIT_MEMBERS, EV_OWN_SUPPLY, card_facts, event_facts

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'schedule-forecast.js'
EPOCH = datetime.datetime(1970, 1, 1)
H = 3600000
D = 86400000
WINDOW = 10        # 挑規則時回看幾期
TOL = H            # 命中容許：一小時內
CAT_MIN = 2        # 分類修正量至少要幾個樣本

CATS = [  # 依日服名稱分類；順序有意義，先符合的先算
    ('birthday', re.compile(r'HAPPY BIRTHDAY|HAPPY ANNIVERSARY', re.I)),
    ('anniv', re.compile(r'周年|週年|ANNIVERSARY', re.I)),
    ('newyear', re.compile(r'新春|お正月|初夢|年末|年始')),
    ('wl', re.compile(r'ワールドリンク|World Link|WL', re.I)),
    ('fes', re.compile(r'フェス|FES', re.I)),
    ('rerun', re.compile(r'復刻')),
    ('pass', re.compile(r'カラフルパス|通行證')),
    ('free', re.compile(r'無料|免費')),
    ('gift', re.compile(r'プレゼント|パッケージ|禮物|ギフト')),
    ('select', re.compile(r'セレクト|選擇|選択')),
    ('beginner', re.compile(r'初心者|新手|スタート')),
]
CAT_NAME = {'birthday': '生日池', 'anniv': '周年', 'newyear': '新春', 'wl': 'World Link', 'fes': 'FES', 'rerun': '復刻', 'pass': '通行證', 'free': '免費', 'gift': '禮物', 'select': '選擇清單', 'beginner': '新手', 'pickup': 'PU 池', 'normal': '一般'}
RULE_NAME = {'calendar': '同一天加一年', 'd365': '加 365 天', 'd366': '加 366 天', 'last': '照上一期的延遲'}
EV_NAME = {'marathon': '馬拉松', 'cheerful_carnival': '嘉年華', 'world_bloom': 'World Link'}


def load_jp(name):
    d = os.environ.get('SCHED_JP_DIR')
    if d:
        return json.load(open(pathlib.Path(d) / f'jp_{name}.json', encoding='utf-8'))
    return get_jp(name + '.json')


def shift_year(ms, years=1):
    """日服時刻（日本牆上時間）→ 台服同一天同一時刻（台灣時間）：加 years 年；2/29 落到 3/1。"""
    d = datetime.datetime.utcfromtimestamp(ms / 1000) + datetime.timedelta(hours=9)
    try:
        d2 = d.replace(year=d.year + years)
    except ValueError:
        d2 = d.replace(year=d.year + years, month=3, day=1)
    return int((d2 - datetime.timedelta(hours=8) - EPOCH).total_seconds() * 1000)


RULES = {
    'calendar': lambda ms, prev: shift_year(ms),
    'd365': lambda ms, prev: ms + 365 * D + H,
    'd366': lambda ms, prev: ms + 366 * D + H,
    'last': lambda ms, prev: (ms + prev) if prev is not None else shift_year(ms),
}
RULE_ORDER = ['calendar', 'last', 'd365', 'd366']


def pick_rule(history):
    """history：之前幾期的 {rule: hit?}；回看 WINDOW 期，命中最多的規則；平手照 RULE_ORDER。"""
    recent = history[-WINDOW:]
    if not recent:
        return 'calendar'
    score = {r: sum(1 for h in recent if h[r]) for r in RULE_ORDER}
    return max(RULE_ORDER, key=lambda r: (score[r], -RULE_ORDER.index(r)))


def is_test(name):
    """日服 master 裡的內部測試活動／卡池（台服不會開）"""
    return bool(re.search(r'テスト|test', name or '', re.I))


def category(name, gtype):
    for cat, rx in CATS:
        if rx.search(name or ''):
            return cat
    return 'pickup' if gtype == 'ceil' else 'beginner' if gtype == 'beginner' else 'gift' if gtype == 'gift' else 'normal'


def cost_of(g):
    """卡池的扣費規則（存石規劃 plan.html 用），照 master 的 gachaBehaviors：
    [種類, 每抽水晶, 最多幾抽(0=不限), 是否推估]；種類 j=一般（免費＋付費水晶都能用、招募券也能用）、
    p=有償池（只能用付費水晶）、f=免費池（每週一次之類，不花水晶）、t=只能用專用券（不花水晶）。
    每天一次的付費單抽（paid_jewel 100、once_a_day）與每日免費單抽不算：一般池幾乎都有，不影響這池怎麼付。"""
    bs = [b for b in (g.get('gachaBehaviors') or []) if b.get('gachaBehaviorType') not in ('once_a_day', 'once_a_week')]
    spin = lambda b: max(1, b.get('spinCount') or 1)
    jw = [b for b in bs if b.get('costResourceType') == 'jewel' and (b.get('costResourceQuantity') or 0) > 0]
    if jw:
        return ['j', round(min(b['costResourceQuantity'] / spin(b) for b in jw)), 0, 0]
    pj = [b for b in bs if b.get('costResourceType') == 'paid_jewel' and (b.get('costResourceQuantity') or 0) > 0]
    if pj:
        if all(b.get('executeLimit') for b in pj):   # 每段都有次數限制（一次性的確定池、階梯池）：算總價／總抽數
            n = sum(spin(b) * b['executeLimit'] for b in pj)
            return ['p', round(sum(b['costResourceQuantity'] * b['executeLimit'] for b in pj) / n), n, 0]
        return ['p', round(min(b['costResourceQuantity'] / spin(b) for b in pj if not b.get('executeLimit'))), 0, 0]
    if any(b.get('costResourceType') == 'gacha_ticket' for b in bs):
        return ['t', 0, 0, 0]
    return ['f', 0, 0, 0]


def tickets_of(ex):
    """gachaCeilExchangeSummaries → {gachaCeilItemId: 天井可用的交換券}：L＝限定（material 48）、N＝常駐（47）、B＝都收、-＝都不收。
    台服與日服的欄位名稱不同；同編號的池兩服內容可能不同，各用各的。"""
    got = {}
    for x in ex or []:
        t = got.setdefault(x.get('gachaCeilItemId'), set())
        for e in x.get('gachaCeilExchanges') or []:
            for s in (e.get('substituteCosts') or []) + (e.get('gachaCeilExchangeSubstituteCosts') or []):
                if s.get('resourceType') == 'material':
                    t.add(s.get('resourceId'))
    return {k: 'B' if {47, 48} <= t else 'L' if 48 in t else 'N' if 47 in t else '-' for k, t in got.items()}


def cost_guess(jp_ga, now):
    """日服還沒公布的卡池沒有 master：用最近兩年同分類、同池型的日服卡池最常見的扣費規則（第 4 欄標 1＝推估）。"""
    c = collections.defaultdict(collections.Counter)
    for g in jp_ga:
        if g['startAt'] > now - 730 * D and not is_test(g.get('name')):
            c[(category(g.get('name'), g.get('gachaType')), g.get('gachaType'))][tuple(cost_of(g)[:3])] += 1
    def guess(cat, gtype, name=''):
        if re.search(r'無料|免費', name):   # 日服近兩年的無料池都只能用專用券，不能照分類猜成有償池
            return ['t', 0, 0, 1]
        k = c.get((cat, gtype))
        if k:
            return list(k.most_common(1)[0][0]) + [1]
        return ['j', 300, 0, 1] if gtype == 'ceil' else ['f', 0, 0, 1] if cat in ('pass', 'free') else ['p', 300, 10, 1]
    return guess


def rh(x):
    return round(x / H, 1)


def cat_corr(offs):
    """分類修正量：過去同類卡池「實際 − 基本規則」的眾數；至少 CAT_MIN 個樣本、而且要占一半以上才採用，否則 0。"""
    if len(offs) < CAT_MIN:
        return 0
    c = collections.Counter(offs)
    off, n = c.most_common(1)[0]
    return off if n >= CAT_MIN and n * 2 >= len(offs) else 0


# ---------- 日服自己的規律（推估日服還沒公布的期數） ----------
JP_WIN = 6 * D          # 年度模板：找一年前 ±6 天內最接近的那期
JP_TOL = 36 * H         # 日服推估的命中容許：差一天以內
JP_HORIZON = 366 * D    # 往後推估一年
JP_CHAIN = 36           # 連鎖回測往後推幾期
GA_RECENT = 24          # 卡池挑規則只看每一類最近幾個樣本（排程改制後舊規律不算數）
JP_SINCE = 2022         # 回測從哪一年起（之前排程還沒定型）
UNITS5 = ['light_sound', 'idol', 'street', 'theme_park', 'school_refusal']
UNIT_KEY = {'light_sound': 'ln', 'idol': 'mmj', 'street': 'vbs', 'theme_park': 'wxs', 'school_refusal': 'n25'}
JP_RULES = ['tpl', 'cad']
JP_RULE_NAME = {'tpl': '去年同日的下一期', 'cad': '結算後隔兩天 15:00'}
GA_RULE_NAME = {'yearly': '去年同日', 'bday4': '生日前 4 天 00:00', 'evday': '活動開始日 12:00', 'mon1': '每月第一個週一 04:00', 'd12': '每月 12 日 12:00', 'wl7': 'World Link 開始前 7 天 12:00', 'yearly7': '去年同日前後一週'}
BDAY_LEAD = 4           # 生日池：生日前幾天 00:00 開


def jst(ms):
    return datetime.datetime.utcfromtimestamp(ms / 1000) + datetime.timedelta(hours=9)


def from_jst(d):
    return int((d - datetime.timedelta(hours=9) - EPOCH).total_seconds() * 1000)


def shift_year_jp(ms, years=1):
    """日服時刻 → 日服同一天同一時刻再加 years 年（2/29 落到 3/1）"""
    d = jst(ms)
    try:
        d2 = d.replace(year=d.year + years)
    except ValueError:
        d2 = d.replace(year=d.year + years, month=3, day=1)
    return from_jst(d2)


def jp_template(prev_start, hist):
    """年度模板：一年前最接近 prev_start 的那期（±JP_WIN），回傳它的下一期；找不到回 None"""
    best = None
    for i, e in enumerate(hist):
        d = abs(shift_year_jp(e['startAt']) - prev_start)
        if d <= JP_WIN and (best is None or d < best[0]):
            best = (d, i)
    if best is None or best[1] + 1 >= len(hist):
        return None
    return hist[best[1] + 1]


def jp_cadence(prev):
    """節奏規則：上一期結算日再隔兩天 15:00（馬拉松 8.25 天＋10 天一期、World Link 12 天＋14 天一期都符合）"""
    return from_jst(jst(prev['aggregateAt']).replace(hour=15, minute=0, second=0, microsecond=0) + datetime.timedelta(days=2))


def median(xs, default=0):
    xs = sorted(xs)
    return xs[len(xs) // 2] if xs else default


def bump_year(name):
    """卡池名稱裡的年份、周年數往後推一年：HAPPY BIRTHDAY2026 → 2027、5周年 → 6周年、5.5周年 → 6.5周年"""
    name = re.sub(r'20(\d\d)', lambda m: '20%02d' % (int(m.group(1)) + 1), name or '')
    return re.sub(r'(\d+(?:\.\d)?)(周年|週年)', lambda m: ('%g' % (float(m.group(1)) + 1)) + m.group(2), name)


def first_monday(y, m):
    d = datetime.datetime(y, m, 1, 4, 0)
    return d + datetime.timedelta(days=(7 - d.weekday()) % 7)


def pick_jp_rule(history):
    recent = history[-WINDOW:]
    if not recent:
        return 'tpl'
    score = {r: sum(1 for h in recent if h[r]) for r in JP_RULES}
    return max(JP_RULES, key=lambda r: (score[r], -JP_RULES.index(r)))


def jp_self_events(jp_ev):
    """用日服自己的規律逐期回測，再往後推估一年。回 (back_rows, future, stats)。
    back_rows 每列 [id, 名稱, 類型, 實際開始, 預測開始, 規則, 偏差小時, 命中, 預測類型, 類型命中, 實際團體, 候選1, 候選2]
    future 每列 {id, type, start, aggregate, closed, unit1, unit2, mixed, rule}"""
    ev = [e for e in sorted(jp_ev, key=lambda x: x['startAt']) if not is_test(e.get('name'))]
    hits_hist, back = [], []
    unit_n = unit1 = unit2 = 0

    def lru(hist):
        last = {u: -1 for u in UNITS5}
        for i, e in enumerate(hist):
            if e.get('unit') in last:
                last[e['unit']] = i
        return sorted(UNITS5, key=lambda u: last[u])

    def predict(prev, hist, rule):
        tpl = jp_template(prev['startAt'], hist)
        cand = {'tpl': shift_year_jp(tpl['startAt']) if tpl else None, 'cad': jp_cadence(prev)}
        if tpl and not (5 * D <= cand['tpl'] - prev['startAt'] <= 20 * D):
            cand['tpl'] = None   # 模板算出來的間隔離譜（去年這時候的排程跟今年對不上）就不用
        use = rule if cand.get(rule) else 'cad'
        typ = tpl['eventType'] if tpl else 'marathon'
        if typ == 'cheerful_carnival' and not any(e['eventType'] == 'cheerful_carnival' for e in hist[-20:]):
            typ = 'marathon'   # 嘉年華已停辦，去年模板若是嘉年華就當馬拉松
        start = cand[use]
        if use == 'cad' or not tpl:
            start = from_jst(jst(start).replace(hour=20 if typ == 'world_bloom' else 15))
        same = [e for e in hist[-40:] if e['eventType'] == typ]
        length = (tpl['aggregateAt'] - tpl['startAt']) if tpl else median([e['aggregateAt'] - e['startAt'] for e in same], 8 * D + 6 * H)
        close = median([e['closedAt'] - e['aggregateAt'] for e in same if e.get('closedAt')], 34 * H)
        order = lru([e for e in hist if e['eventType'] != 'world_bloom'])
        wl_unit = next((e.get('unit') for e in reversed(hist) if e['eventType'] == 'world_bloom'), 'none')
        return {'type': typ, 'start': start, 'aggregate': start + length, 'closed': start + length + close, 'rule': use, 'cand': cand,
                'unit1': wl_unit if typ == 'world_bloom' else order[0], 'unit2': '' if typ == 'world_bloom' else order[1]}

    for i in range(1, len(ev)):
        cur, prev, hist = ev[i], ev[i - 1], ev[:i]
        if jst(cur['startAt']).year < JP_SINCE:
            continue
        rule = pick_jp_rule(hits_hist)
        p = predict(prev, hist, rule)
        hits_hist.append({r: p['cand'][r] is not None and abs(p['cand'][r] - cur['startAt']) <= JP_TOL for r in JP_RULES})
        err = cur['startAt'] - p['start']
        type_hit = p['type'] == cur['eventType']
        u = cur.get('unit') or 'none'
        if cur['eventType'] != 'world_bloom' and u in UNITS5:
            unit_n += 1; unit1 += p['unit1'] == u; unit2 += u in (p['unit1'], p['unit2'])
        back.append([cur['id'], cur.get('name') or '', cur['eventType'], cur['startAt'], p['start'], p['rule'], rh(err), abs(err) <= JP_TOL, p['type'], type_hit,
                     UNIT_KEY.get(u, u), UNIT_KEY.get(p['unit1'], p['unit1']), UNIT_KEY.get(p['unit2'], p['unit2'])])
    active = pick_jp_rule(hits_hist)
    non_wl = [e for e in ev[-60:] if e['eventType'] != 'world_bloom']
    mixed = round(100 * sum(1 for e in non_wl if (e.get('unit') or 'none') == 'none') / max(1, len(non_wl)))
    # 往後推估：從最後一期實際的往下接，推估出來的期也接著當「上一期」
    future, prev, hist, nid = [], ev[-1], list(ev), max(e['id'] for e in jp_ev)
    while True:
        p = predict(prev, hist, active)
        if p['start'] > ev[-1]['startAt'] + JP_HORIZON:
            break
        nid += 1
        future.append({'id': nid, 'type': p['type'], 'start': p['start'], 'aggregate': p['aggregate'], 'closed': p['closed'], 'rule': p['rule'],
                       'unit1': UNIT_KEY.get(p['unit1'], p['unit1']), 'unit2': UNIT_KEY.get(p['unit2'], p['unit2']), 'mixed': mixed})
        prev = {'id': nid, 'name': '', 'eventType': p['type'], 'startAt': p['start'], 'aggregateAt': p['aggregate'], 'closedAt': p['closed'], 'unit': p['unit1']}
        hist.append(prev)
    # 連鎖回測：從 2024 年起的每一期當起點，只用它之前的資料往後連推 JP_CHAIN 期（推估的期接著當上一期），逐期跟實際比
    chain = collections.defaultdict(lambda: [0, 0, 0, 0])   # 第 k 步 → [期數, 日期命中（一天內）, 類型命中, 三天內]
    for a in range(len(ev)):
        if jst(ev[a]['startAt']).year < 2024 or a + 1 >= len(ev):
            continue
        prev_c, hist_c = ev[a], ev[:a + 1]
        for k in range(1, JP_CHAIN + 1):
            if a + k >= len(ev):
                break
            p = predict(prev_c, hist_c, active)
            act = ev[a + k]
            c = chain[k]
            c[0] += 1; c[1] += abs(p['start'] - act['startAt']) <= JP_TOL; c[2] += p['type'] == act['eventType']; c[3] += abs(p['start'] - act['startAt']) <= 3 * D + 12 * H
            prev_c = {'id': 0, 'name': '', 'eventType': p['type'], 'startAt': p['start'], 'aggregateAt': p['aggregate'], 'closedAt': p['closed'], 'unit': p['unit1']}
            hist_c = hist_c + [prev_c]
    chain_rows = [[k, c[0], c[1], c[2], c[3]] for k, c in sorted(chain.items())]
    bucket = lambda lo, hi: [sum(c[i] for k, c in chain.items() if lo <= k <= hi) for i in (0, 1, 2, 3)]
    stats = {'since': JP_SINCE, 'chain': chain_rows, 'chainBuckets': [[1, 12] + bucket(1, 12), [13, 24] + bucket(13, 24), [25, JP_CHAIN] + bucket(25, JP_CHAIN)], 'n': len(back), 'hit': sum(1 for r in back if r[7]), 'hit60': sum(1 for r in back if abs(r[6]) <= 60), 'n30': len(back[-30:]), 'hit30': sum(1 for r in back[-30:] if r[7]),
             'typeHit': sum(1 for r in back if r[9]), 'unitN': unit_n, 'unit1': unit1, 'unit2': unit2, 'mixed': mixed, 'active': active, 'activeName': JP_RULE_NAME[active],
             'ruleHits': {r: sum(1 for h in hits_hist if h[r]) for r in JP_RULES}, 'tolHours': JP_TOL / H, 'horizonDays': JP_HORIZON // D, 'latestStart': ev[-1]['startAt'], 'futureN': len(future)}
    return back, future, stats


def jp_self_gachas(jp_ga, jp_ev, future_ev, bdays, cnames, jp_cards):
    """卡池：每一類在幾條規則裡挑回測命中最高的，再用它往後推估一年。回 (rules, future, 日服最後一池開始)。
    future 每列 {name, gtype, cat, start, end, evId, conf, rule, chara, cost（去年同名池的扣費規則，沒有就 None）}"""
    ev = [e for e in sorted(jp_ev, key=lambda x: x['startAt']) if not is_test(e.get('name'))]
    ga = [g for g in sorted(jp_ga, key=lambda x: x['startAt']) if g['endAt'] - g['startAt'] < 400 * D and not is_test(g.get('name'))]
    ev_days = {jst(e['startAt']).date(): e for e in ev}
    wl_days = {jst(e['startAt']).date() for e in ev if e['eventType'] == 'world_bloom'}
    since = from_jst(datetime.datetime(2024, 1, 1))

    def is_evday(g):
        t = jst(g['startAt'])
        return g['gachaType'] == 'ceil' and t.date() in ev_days and t.hour == 12 and not re.search(r'復刻|BIRTHDAY|ANNIVERSARY', g['name'], re.I)

    def cat_of(g):
        return 'pickup' if is_evday(g) else category(g['name'], g['gachaType'])

    def chara_of(g):
        for pk in g.get('gachaPickups', []):
            c = jp_cards.get(pk.get('cardId'))
            if c:
                return c[0]
        return 0

    def bday_start(cid, year):
        b = bdays.get(cid)
        if not b:
            return None
        try:
            return from_jst(datetime.datetime(year, b[0], b[1]) - datetime.timedelta(days=BDAY_LEAD))
        except ValueError:
            return None

    samples = collections.defaultdict(list)   # cat → [{rule: hit?}]（照時間）
    for g in ga:
        if g['startAt'] < since:
            continue
        cat = cat_of(g)
        t = jst(g['startAt'])
        older = [h for h in ga if h['startAt'] < g['startAt'] - 300 * D and cat_of(h) == cat]
        samples[cat].append({
            'yearly': any(abs(shift_year_jp(h['startAt']) - g['startAt']) <= JP_TOL for h in older),
            'yearly7': any(abs(shift_year_jp(h['startAt']) - g['startAt']) <= 7 * D + JP_TOL for h in older),
            'bday4': cat == 'birthday' and bday_start(chara_of(g), t.year) is not None and abs(bday_start(chara_of(g), t.year) - g['startAt']) <= H,
            'evday': is_evday(g),
            'mon1': abs((t - first_monday(t.year, t.month)).total_seconds()) <= 3600,
            'd12': t.day == 12 and t.hour == 12,
            'wl7': t.hour == 12 and any((d - t.date()).days in (6, 7, 8) for d in wl_days)})
    rules = {}
    for cat, rows in samples.items():
        recent = rows[-GA_RECENT:]
        score = {r: sum(1 for x in recent if x[r]) for r in GA_RULE_NAME}
        strict = [r for r in GA_RULE_NAME if r != 'yearly7']
        best = max(strict, key=lambda r: (score[r], -strict.index(r)))
        if score[best] * 10 < len(recent) * 3 and score['yearly7'] * 2 >= len(recent):
            best = 'yearly7'   # 嚴格規則都不行、但「前後一週」有一半以上：用寬鬆版（FES 這類）
        rules[cat] = {'rule': best, 'name': GA_RULE_NAME[best], 'hit': score[best], 'n': len(recent), 'all': len(rows)}
    # 活動池這條改用「每期活動有沒有池」算命中，比用池算更貼切
    ev_recent = [e for e in ev if e['startAt'] >= since]
    if 'pickup' in rules:
        evday_hit = sum(1 for e in ev_recent if any(is_evday(g) and jst(g['startAt']).date() == jst(e['startAt']).date() for g in ga))
        rules['pickup'].update({'rule': 'evday', 'name': GA_RULE_NAME['evday'], 'hit': evday_hit, 'n': len(ev_recent), 'all': len(ev_recent)})
    last = max(g['startAt'] for g in ga)
    horizon = last + JP_HORIZON

    def dur(cat):
        return median([g['endAt'] - g['startAt'] for g in ga[-300:] if cat_of(g) == cat], 10 * D)

    future = []
    for cat, r in rules.items():
        if r['n'] < 3 or r['hit'] * 10 < r['n'] * 3:
            continue   # 樣本太少、或最好的規則也只中不到三成：不推估
        conf = round(r['hit'] / r['n'], 2)
        row = lambda name, gtype, s, e, ev_id, chara=0: {'name': name, 'gtype': gtype, 'cat': cat, 'start': s, 'end': e, 'evId': ev_id, 'conf': conf, 'rule': r['name'], 'chara': chara, 'cost': None}
        if r['rule'] in ('yearly', 'yearly7'):
            seen = {}
            for g in ga:
                if last - 366 * D < g['startAt'] <= last and cat_of(g) == cat:
                    s = shift_year_jp(g['startAt'])
                    if last < s <= horizon:
                        if cat == 'rerun':   # 復刻池明年同一天也會有，但標題不會一樣：同一天壓成一列
                            if s in seen:
                                seen[s]['name'] = '復刻ガチャ ×%d' % (int(seen[s]['name'].split('×')[1]) + 1)
                            else:
                                seen[s] = row('復刻ガチャ ×1', 'ceil', s, shift_year_jp(g['endAt']), 0)
                                future.append(seen[s])
                        else:
                            future.append(row(bump_year(g['name']), g['gachaType'], s, shift_year_jp(g['endAt']), 0))
                            future[-1]['cost'] = cost_of(g)[:3] + [1]   # 由去年同名的池推來的：扣費方式沿用那一池
        elif r['rule'] == 'bday4':
            d = dur(cat)
            for cid, b in bdays.items():
                for y in (jst(last).year, jst(last).year + 1):
                    s = bday_start(cid, y)
                    if s and last < s <= horizon:
                        kind = 'ANNIVERSARY' if cid > 20 else 'BIRTHDAY'
                        nm = cnames.get(cid, '#%d' % cid)
                        future.append(row('[%s]HAPPY %s %d招募' % (nm, kind, jst(s).year + 1), 'ceil', s, s + d, 0, cid))
                        future.append(row('[%s]HAPPY %s Memories招募' % (nm, kind), 'ceil', s, s + d, 0))
        elif r['rule'] == 'evday':
            for e in future_ev:
                s = from_jst(jst(e['start']).replace(hour=12, minute=0))
                if last < s <= horizon:
                    future.append(row('第 %d 期活動卡池' % e['id'], 'ceil', s, s + dur(cat), e['id']))
        elif r['rule'] in ('mon1', 'd12'):
            t = jst(last)
            y, m = t.year, t.month
            for _ in range(14):
                d = first_monday(y, m) if r['rule'] == 'mon1' else datetime.datetime(y, m, 12, 12, 0)
                s = from_jst(d)
                if last < s <= horizon:
                    name = 'カラフルパスガチャ' if cat == 'pass' else '復刻ガチャ ×2' if cat == 'rerun' else CAT_NAME.get(cat, cat)
                    future.append(row(name, 'normal' if cat == 'pass' else 'ceil', s, s + dur(cat), 0))
                m += 1
                if m > 12:
                    y, m = y + 1, 1
        elif r['rule'] == 'wl7':
            for e in future_ev:
                if e['type'] == 'world_bloom':
                    s = from_jst(jst(e['start']).replace(hour=12, minute=0) - datetime.timedelta(days=7))
                    if last < s <= horizon:
                        future.append(row('ワールドリンクイベント サポートガチャ', 'normal', s, s + dur(cat), e['id']))
    future.sort(key=lambda g: g['start'])
    return rules, future, last


# ---------- 角色、屬性、技能（日服 master：活動加成、活動卡、卡片技能；共用的整理在 tools/card_facts.py） ----------
ATTR_SINCE = 30                # 屬性回測從第幾期開始（前面不夠當歷史）
SKILL_WINDOW = 40              # 4★ 技能出現率看最近幾期


def own4(info):
    return [c for c in info.get('cards', []) if c[2] == 4 and c[6] in EV_OWN_SUPPLY]


def attr_rank(hist):
    """屬性輪替：最久沒當加成屬性的排前面。"""
    last = {a: -1 for a in ATTR5}
    for i, a in enumerate(hist):
        if a in last:
            last[a] = i
    return sorted(ATTR5, key=lambda a: last[a])


def card_rules(jp_ev, facts, cards):
    """逐期回測（只用之前的資料）：屬性輪替、單團活動哪位團員輪空 4★、4★ 技能出現率、生日卡屬性。
    回 (統計, 生日卡屬性預測 {角色: [候選屬性…]}, 推估要接著用的歷史狀態)。"""
    ev = [e for e in sorted(jp_ev, key=lambda x: x['startAt']) if not is_test(e.get('name')) and e['eventType'] != 'world_bloom']
    seq = [facts[e['id']]['attr'] for e in ev if facts.get(e['id'], {}).get('attr') in ATTR5]   # 全屬性（回憶活 'all'）不算輪替
    a = {'n': 0, 'top1': 0, 'top2': 0, 'top3': 0}
    for i in range(ATTR_SINCE, len(seq)):
        r = attr_rank(seq[:i])
        a['n'] += 1
        for k in (1, 2, 3):
            a['top%d' % k] += seq[i] in r[:k]
    last4, sit = {}, {'n': 0, 'hit': 0}
    for i, e in enumerate(ev):
        got = {c[1] for c in own4(facts.get(e['id'], {}))}
        mem = UNIT_MEMBERS.get(e.get('unit'))
        if mem and got and i > 40:
            miss = [m for m in mem if m not in got]
            if len(miss) == 1:
                sit['n'] += 1
                sit['hit'] += max(mem, key=lambda m: last4.get(m, -1)) == miss[0]
        for ch in got:
            last4[ch] = i
    pres, n_sk = collections.Counter(), 0
    for e in ev[-SKILL_WINDOW:]:
        s = {c[4] for c in own4(facts.get(e['id'], {}))}
        if s:
            n_sk += 1
            pres.update(s)
    # 生日卡：每個角色五年一輪，五種屬性各一次；第六年起照上一輪同一年
    bd = collections.defaultdict(list)
    for c in cards or []:
        if c.get('cardRarityType') == 'rarity_birthday':
            bd[int(c['characterId'])].append((c.get('releaseAt') or 0, c.get('attr')))
    cyc = {'cycles': 0, 'ok': 0, 'repN': 0, 'repHit': 0}
    bday_next = {}
    for ch, v in bd.items():
        v.sort()
        at = [x for _, x in v]
        for k in range(0, len(at) - 4, 5):
            cyc['cycles'] += 1
            cyc['ok'] += len(set(at[k:k + 5])) == 5
        for i in range(5, len(at)):
            cyc['repN'] += 1
            cyc['repHit'] += at[i] == at[i - 5]
        n = len(at)
        if n % 5 == 0 and n >= 5:
            bday_next[ch] = [[at[n - 5]], 'cycle']            # 新一輪第一年：照上一輪第一年
        else:
            used = at[(n // 5) * 5:]
            unused = [x for x in ATTR5 if x not in used]
            prev = at[n - 5] if n >= 5 else None
            if prev in unused:
                bday_next[ch] = [[prev] + [x for x in unused if x != prev], 'repeat']   # 照上一輪同一年，其他是這一輪還沒用過的
            else:
                bday_next[ch] = [unused, 'unused']
    stats = {'attr': a, 'attrSince': ATTR_SINCE, 'sitOut': sit,
             'skills': [[k, v, n_sk] for k, v in pres.most_common()], 'skillWindow': SKILL_WINDOW, 'bday': cyc}
    state = {'attrs': seq, 'last4': last4, 'idx': len(ev)}
    return stats, bday_next, state


def main():
    tw_ev = tc_json(f'{TC}/events.json')
    tw_ga = tc_json(f'{TC}/gachas.json')
    jp_ev = load_jp('events')
    jp_ga = load_jp('gachas')
    def tickets(load):   # 抓不到就當還沒公布，不擋整份排程
        try:
            return tickets_of(load())
        except Exception as e:
            print('gachaCeilExchangeSummaries 抓不到：', e, file=sys.stderr)
            return {}
    tw_tk = tickets(lambda: tc_json(f'{TC}/gachaCeilExchangeSummaries.json'))
    jp_tk = tickets(lambda: load_jp('gachaCeilExchangeSummaries'))
    if not tw_ev or not jp_ev:
        print('events 抓不到，不更新', file=sys.stderr)
        return 1
    now = int(datetime.datetime.utcnow().timestamp() * 1000)
    jpe = {e['id']: e for e in jp_ev}
    jpg = {g['id']: g for g in jp_ga}
    twe = {e['id']: e for e in tw_ev}
    twg = {g['id']: g for g in tw_ga}

    # ---------- 活動：逐期回測 ----------
    ev_rows = sorted([e for e in tw_ev if e['id'] in jpe and jpe[e['id']].get('assetbundleName') == e.get('assetbundleName')], key=lambda e: e['startAt'])
    history, ev_back, prev_lag = [], [], None
    for e in ev_rows:
        j = jpe[e['id']]
        rule = pick_rule(history)
        preds = {r: RULES[r](j['startAt'], prev_lag) for r in RULE_ORDER}
        hits = {r: abs(preds[r] - e['startAt']) <= TOL for r in RULE_ORDER}
        pred = preds[rule]
        err = e['startAt'] - pred
        len_diff = (e['aggregateAt'] - e['startAt']) - (j['aggregateAt'] - j['startAt'])
        ev_back.append([e['id'], e.get('name') or j.get('name') or '', e.get('eventType') or '', j['startAt'], e['startAt'], pred, rule, rh(err), abs(err) <= TOL, rh(len_diff)])
        history.append(hits)
        prev_lag = e['startAt'] - j['startAt']
    active_rule = pick_rule(history)
    # 延遲歷史：連續相同延遲（小時）的期數壓成一段
    eras = []
    for e in ev_rows:
        lag = round((e['startAt'] - jpe[e['id']]['startAt']) / H)
        if eras and eras[-1][2] == lag:
            eras[-1][1] = e['id']; eras[-1][3] += 1
        else:
            eras.append([e['id'], e['id'], lag, 1, e['startAt']])
    done = [r for r in ev_back if r[4] <= now]
    hit_all = sum(1 for r in done if r[8]); hit30 = sum(1 for r in done[-30:] if r[8])
    sched = [r for r in ev_back if r[4] > now]     # 台服 master 已排、還沒開的：也算一次「預告驗證」
    hit_sched = sum(1 for r in sched if r[8])

    # ---------- 活動：未來 ----------
    ev_future = []
    for e in sorted(tw_ev, key=lambda x: x['startAt']):
        if e['startAt'] > now:
            j = jpe.get(e['id'])
            agree = bool(j) and abs(RULES[active_rule](j['startAt'], prev_lag) - e['startAt']) <= TOL
            ev_future.append([e['id'], e.get('name') or '', e.get('eventType') or '', e['startAt'], e['aggregateAt'], e.get('closedAt') or 0, 'tw', e['id'] if j else 0, agree])
    tw_max_ev = max(e['id'] for e in tw_ev)
    for j in sorted(jp_ev, key=lambda x: x['startAt']):
        if j['id'] in twe or j['id'] <= tw_max_ev or is_test(j.get('name')):
            continue   # 台服已排／台服跳過（期數比台服已排的還小）／日服內部測試活動
        s = RULES[active_rule](j['startAt'], prev_lag)
        if s <= now:
            continue
        ev_future.append([j['id'], j.get('name') or '', j.get('eventType') or '', s, RULES[active_rule](j['aggregateAt'], prev_lag), RULES[active_rule](j.get('closedAt') or j['aggregateAt'], prev_lag), 'pred', j['id'], True])
    ev_future.sort(key=lambda r: r[3])

    # ---------- 卡池：分類修正量 + 逐池回測 ----------
    ga_rows = sorted([g for g in tw_ga if g['id'] in jpg], key=lambda g: g['startAt'])
    cat_off = collections.defaultdict(list)   # cat → [actual - base]（小時）
    ga_back, cat_stat = [], collections.defaultdict(lambda: {'n': 0, 'hit': 0})
    for g in ga_rows:
        j = jpg[g['id']]
        cat = category(j.get('name') or g.get('name'), j.get('gachaType'))
        base = RULES[active_rule](j['startAt'], prev_lag)
        corr = cat_corr(cat_off[cat])
        pred = base + corr
        err = g['startAt'] - pred
        hit = abs(err) <= TOL
        ga_back.append([g['id'], g.get('name') or j.get('name') or '', j.get('gachaType') or '', cat, j['startAt'], g['startAt'], pred, rh(err), hit])
        cat_stat[cat]['n'] += 1; cat_stat[cat]['hit'] += 1 if hit else 0
        cat_off[cat].append(round((g['startAt'] - base) / H) * H)
    cats = {}
    for cat, offs in cat_off.items():
        c = collections.Counter(int(o / H) for o in offs)
        cats[cat] = {'name': CAT_NAME.get(cat, cat), 'n': cat_stat[cat]['n'], 'hit': cat_stat[cat]['hit'],
                     'corr': int(cat_corr(offs) / H),
                     'offsets': [[k, v] for k, v in sorted(c.items())]}
    for cat in CAT_NAME:
        cats.setdefault(cat, {'name': CAT_NAME[cat], 'n': 0, 'hit': 0, 'corr': 0, 'offsets': []})

    # ---------- 卡池：未來 ----------
    jp_cards = {}          # 卡 id → (角色, 稀有度, 素材名, 屬性, 技能分類)
    jp_card_list, edb, ecards, gcu = [], [], [], []
    try:
        jp_card_list = load_jp('cards') or []
        edb, ecards, gcu = load_jp('eventDeckBonuses') or [], load_jp('eventCards') or [], load_jp('gameCharacterUnits') or []
    except Exception as e:
        print('日服卡片／活動加成讀不到，角色屬性技能這次略過：' + str(e), file=sys.stderr)
    cf = card_facts(jp_card_list)
    for cid, c in cf.items():
        jp_cards[cid] = (c[0], c[1], c[4], c[2], c[3])
    if not jp_cards:
        try:
            for line in (ROOT / 'data' / 'cards-index-jp.js').read_text(encoding='utf-8').splitlines():
                m = re.match(r'\[(\d+),(\d+),(\d+),(-?\d+),(-?\d+),(-?\d+),(-?\d+),"(?:[^"\\]|\\.)*","([^"]*)"', line)
                if m:
                    at = int(m.group(4))
                    jp_cards[int(m.group(1))] = (int(m.group(2)), int(m.group(3)), m.group(8), ATTR5[at] if 0 <= at < 5 else '', '')
        except Exception as e:
            print('cards-index-jp 讀不到：' + str(e), file=sys.stderr)
    facts = event_facts(jp_ev, edb, ecards, cf, gcu) if cf and edb else {}
    for e in jp_ev:   # 團體：master 寫 none 但加成角色只有一團的（回憶活 Memories、一週年前的團活）算那團的團活，不算混活
        u = (facts.get(e['id']) or {}).get('unit')
        if u:
            e['unit'] = u
    manual = {}
    try:
        t = (ROOT / 'data' / 'sekai-data.js').read_text(encoding='utf-8')
        m = re.search(r'GACHAS\s*=\s*(\[.*?\]);', t, re.S)
        for g in json.loads(m.group(1)):
            if str(g.get('id', '')).isdigit():
                manual[int(g['id'])] = g
    except Exception as e:
        print('sekai-data GACHAS 讀不到：' + str(e), file=sys.stderr)
    jp_ev_sorted = sorted(jp_ev, key=lambda x: x['startAt'])

    def event_of(ms):
        for j in jp_ev_sorted:
            if j['startAt'] <= ms < j['aggregateAt']:
                return j['id']
        return 0

    def manual_diff(gid, start):
        g = manual.get(gid)
        if not g:
            return None
        try:
            d = datetime.datetime.strptime(g['s'], '%Y/%m/%d')
            p = datetime.datetime.utcfromtimestamp(start / 1000) + datetime.timedelta(hours=8)
            return (d - p.replace(hour=0, minute=0, second=0, microsecond=0)).days
        except Exception:
            return None

    ga_future, ga_now = [], []
    ceil_item = lambda g: (g.get('gachaCeilItemId') or 0) if g.get('gachaType') == 'ceil' else 0
    ceil_live = {ceil_item(g) for g in tw_ga if g['endAt'] > now} - {0}
    for g in sorted(tw_ga, key=lambda x: x['startAt']):
        if (g['endAt'] > now or ceil_item(g) in ceil_live) and g['endAt'] - g['startAt'] < 400 * D:
            j = jpg.get(g['id']) or {}
            cat = category(j.get('name') or g.get('name'), g.get('gachaType'))
            pk = [[c, *jp_cards.get(c, (0, 0, '', '', ''))] for c in [p.get('cardId') for p in g.get('gachaPickups', [])] if c][:6]
            (ga_future if g['startAt'] > now else ga_now).append([g['id'], g.get('name') or '', g.get('gachaType') or '', cat, g['startAt'], g['endAt'], pk, event_of(j['startAt']) if j else 0, manual_diff(g['id'], g['startAt']), 'tw', 1.0, None, None, None, cost_of(g), ceil_item(g), tw_tk.get(ceil_item(g), '')])
    for j in sorted(jp_ga, key=lambda x: x['startAt']):
        if j['id'] in twg or (j['endAt'] - j['startAt']) >= 400 * D or is_test(j.get('name')):
            continue
        cat = category(j.get('name'), j.get('gachaType'))
        corr = cats[cat]['corr'] * H
        s = RULES[active_rule](j['startAt'], prev_lag) + corr
        if s <= now or s > now + 400 * D:
            continue
        e = RULES[active_rule](j['endAt'], prev_lag) + corr
        pk = [[c, *jp_cards.get(c, (0, 0, '', '', ''))] for c in [p.get('cardId') for p in j.get('gachaPickups', [])] if c][:6]
        conf = round(cats[cat]['hit'] / cats[cat]['n'], 2) if cats[cat]['n'] else None   # 台服還沒開過這一類：沒有回測樣本，不借活動的命中率
        ga_future.append([j['id'], j.get('name') or '', j.get('gachaType') or '', cat, s, e, pk, event_of(j['startAt']), manual_diff(j['id'], s), 'pred', conf, j['startAt'], None, None, cost_of(j), ceil_item(j), jp_tk.get(ceil_item(j), '')])
    ga_future.sort(key=lambda r: (r[4], r[0]))

    # ---------- 第二層：日服還沒公布的期數，用日服自己的規律推估，再照台服規則換算 ----------
    jp_back, jp_future, jp_stats = jp_self_events(jp_ev)
    c_stats, bday_next, st = card_rules(jp_ev, facts, jp_card_list) if facts else ({}, {}, {'attrs': [], 'last4': {}, 'idx': 0})
    key2unit = {v: k for k, v in UNIT_KEY.items()}
    ev_pred = {}            # 推估活動 id → (屬性候選, 輪空角色)
    for f in jp_future:
        attrs, sit = [], 0
        if f['type'] != 'world_bloom' and st['attrs']:
            attrs = attr_rank(st['attrs'])[:3]
            st['attrs'].append(attrs[0])              # 接著往下推：假設這期就是第一候選
            mem = UNIT_MEMBERS.get(key2unit.get(f['unit1'], ''))
            if mem:
                sit = max(mem, key=lambda m: st['last4'].get(m, -1))
                st['idx'] += 1
                for m in mem:
                    if m != sit:
                        st['last4'][m] = st['idx']
        ev_pred[f['id']] = (attrs, sit)
        s = RULES[active_rule](f['start'], prev_lag)
        ev_future.append([f['id'], '', f['type'], s, RULES[active_rule](f['aggregate'], prev_lag), RULES[active_rule](f['closed'], prev_lag), 'jp', 0, True, f['start'], f['unit1'], f['unit2'], f['mixed'], JP_RULE_NAME[f['rule']], attrs, sit])
    ev_future.sort(key=lambda r: r[3])
    bdays, cnames = {}, {}
    try:
        for c in tc_json(f'{TC}/characterProfiles.json'):
            m = re.match(r'(\d+)月(\d+)日', c.get('birthday') or '')
            if m:
                bdays[c['characterId']] = (int(m.group(1)), int(m.group(2)))
        for c in tc_json(f'{TC}/gameCharacters.json'):
            cnames[c['id']] = (c.get('firstName') or '') + (c.get('givenName') or '')
    except Exception as e:
        print('角色生日讀不到：' + str(e), file=sys.stderr)
    guess_cost = cost_guess(jp_ga, now)
    ga_rules, jp_ga_future, jp_ga_last = jp_self_gachas(jp_ga, jp_ev, jp_future, bdays, cnames, jp_cards)
    jp_last_ev = min([f['id'] for f in jp_future], default=1) - 1

    def chain_rate(k):
        """往後連推第 k 期的日期命中率（差一天內），用「延遲與規律」同一組分段；超出範圍用最後一段。"""
        b = next((x for x in jp_stats['chainBuckets'] if x[0] <= k <= x[1]), jp_stats['chainBuckets'][-1])
        return b[3] / b[2] if b[2] else 0

    for f in jp_ga_future:
        corr = cats.get(f['cat'], {}).get('corr', 0) * H
        hint = []
        if f.get('chara') and 'Memories' not in f['name']:
            bn = bday_next.get(f['chara']) or [[], 'unused']
            hint = [f['chara'], bn[0], 'birthday', bn[1]]
        elif f['cat'] == 'pickup' and f['evId'] in ev_pred:
            hint = [0, ev_pred[f['evId']][0], 'event']
        conf = f['conf']
        if f['evId']:   # 跟著推估活動走的池（活動池、World Link 池）：日期還要活動推得準，乘上該期距的連鎖回測命中率
            conf = round(conf * chain_rate(f['evId'] - jp_last_ev), 2)
        if not cats.get(f['cat'], {}).get('n'):
            conf = None
        who = re.match(r'\[(.+?)\]', f['name']) if f['cat'] == 'birthday' else None
        ceil_key = f"{who.group(1)}-{datetime.datetime.utcfromtimestamp(f['start'] / 1000):%Y%m}" if who else 0
        ga_future.append([0, f['name'], f['gtype'], f['cat'], RULES[active_rule](f['start'], prev_lag) + corr, RULES[active_rule](f['end'], prev_lag) + corr, [], f['evId'], None, 'jp', conf, f['start'], f['rule'], hint, f['cost'] or guess_cost(f['cat'], f['gtype'], f['name']), ceil_key, ''])
    ga_future.sort(key=lambda r: (r[4], r[0]))
    jp_stats['gaRules'] = {c: dict(r, catName=CAT_NAME.get(c, c)) for c, r in ga_rules.items()}
    jp_stats['gaFutureN'] = len(jp_ga_future); jp_stats['gaLatestStart'] = jp_ga_last
    jp_stats['cards'] = c_stats
    for cat in {f['cat'] for f in jp_ga_future}:
        cats.setdefault(cat, {'name': CAT_NAME.get(cat, cat), 'n': 0, 'hit': 0, 'corr': 0, 'offsets': []})

    anomalies = [['event', r[0], r[1], r[4], r[5], r[7], ('長度差 %+g 小時' % r[9]) if r[9] else ''] for r in ev_back if not r[8] or r[9]] + \
                [['gacha', r[0], r[1], r[5], r[6], r[7], CAT_NAME.get(r[3], r[3])] for r in ga_back if not r[8]]
    rule = {'active': active_rule, 'activeName': RULE_NAME[active_rule], 'lagHours': round(prev_lag / H, 2) if prev_lag is not None else None,
            'evN': len(done), 'evHit': hit_all, 'ev30N': len(done[-30:]), 'ev30Hit': hit30, 'schedN': len(sched), 'schedHit': hit_sched,
            'gaN': len(ga_back), 'gaHit': sum(1 for r in ga_back if r[8]), 'window': WINDOW, 'tolHours': TOL / H,
            'startHours': sorted({(e.get('eventType'), (datetime.datetime.utcfromtimestamp(e['startAt'] / 1000) + datetime.timedelta(hours=8)).hour) for e in tw_ev}),
            'jpLatestEvent': max(j['id'] for j in jp_ev), 'twLatestEvent': max(e['id'] for e in tw_ev), 'twGachaN': len(tw_ga), 'jpGachaN': len(jp_ga)}
    out = {'built': now, 'rule': rule, 'eras': eras, 'evBack': list(reversed(ev_back)), 'evFuture': ev_future, 'gaBack': list(reversed(ga_back)),
           'gaFuture': ga_future, 'gaNow': ga_now, 'cats': cats, 'anomalies': anomalies, 'manual': len(manual), 'jp': jp_stats, 'jpBack': list(reversed(jp_back)),
           'evInfo': {str(r[0]): [facts[r[0]]['attr'], facts[r[0]]['chars'], [c[:6] for c in facts[r[0]]['cards']][:12]]
                      for r in ev_future if r[6] != 'jp' and r[0] in facts}}
    body = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    text = ('/* 由 tools/build-schedule-forecast.py 產生,勿手改。排程預測頁用：台服照日服同一天加一年的規律，逐期回測與未來活動／卡池預測。 */\n'
            f'export const SCHED_FORECAST={body};\n')
    old = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
    # built 每次都不同，只比對 built 以外的內容
    strip = lambda s: re.sub(r'"built":\d+', '"built":0', s)
    if strip(old) == strip(text):
        print(f'內容無變化,不更新 {OUT.name}')
        return 0
    OUT.write_text(text, encoding='utf-8')
    print(f'寫入 {OUT.name}:{OUT.stat().st_size // 1024} KB（活動回測 {len(ev_back)} 期命中 {hit_all}/{len(done)}、預告 {hit_sched}/{len(sched)}；卡池回測 {rule["gaHit"]}/{rule["gaN"]}；未來活動 {len(ev_future)}、未來卡池 {len(ga_future)}；規則 {RULE_NAME[active_rule]}；日服推估 活動 {jp_stats["futureN"]} 期（日期回測 {jp_stats["hit"]}/{jp_stats["n"]}、團體前兩名 {jp_stats["unit2"]}/{jp_stats["unitN"]}）、卡池 {jp_stats["gaFutureN"]}）')
    return 0


if __name__ == '__main__':
    sys.exit(main())
