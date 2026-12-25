#!/usr/bin/env python3
"""產生 data/tw-pending.js：「台服尚未實裝」總覽頁（page=twpend）用的清單——日服已經有、台服還沒有的歌曲、卡片與活動（含活動劇情），
每一筆附預測的台服上線時間，依時間排序。

比對：兩服的歌曲、卡片、活動 id 共用，所以「日服 master 有、而且日服已經公開／開始」且「台服 master 沒有、或台服的時間還沒到」就是還沒實裝。
預測台服時間（每一筆標來源）：
  tw    台服 master 已經排好的時間（官方，已公布）
  ga    卡片：排程預測（data/schedule-forecast.js）裡含這張卡的台服卡池最早的預測開始
  ev    活動、活動卡：排程預測裡這一期的台服預測開始（逐期回測挑的規則＋分類修正，見 tools/build-schedule-forecast.py）
  rule  其他：日服時間「同一天、同一個當地時刻」加一年（台服 UTC+8、日服 UTC+9，同一個時刻＝台服晚一小時），排程預測的主規則
預測時間已經過了 30 天以上還沒上的（多半是台服不會實裝的合作曲、或順序被調過），前端另外列「預測日已過」。

輸出（epoch 毫秒）：
  TW_PENDING = { built, songs, cards, events, noCard }
    songs  [id, 曲名, 作曲, 日服公開, 預測台服, 來源, 曲繪素材名, 日文名?]
    cards  [id, 角色, 稀有度（1–4，生日 9）, 屬性, 卡名, 素材名, 日服釋出, 預測台服, 來源, 日文名?]
    events [id, 活動名, 類型, 團, 日服開始, 預測台服, 來源, 素材名, 日文名?]
    noCard [卡片 id]：data/cards-index-jp.js 還沒收（或素材還沒上架）的卡，卡片圖鑑開不了詳情，前端不給連結
  名稱：台服 master 已經有這個 id（已排定）就用台服的，跟日文不同時把日文名附在最後一欄；台服還沒有的用日文名。
內容沒變就不寫檔（built 不算）。

用法：
    python3 tools/build-tw-pending.py      # 日服 master 用 jp_master 抓（同一份快取）；台服用 tc_source
    python3 tools/stamp-assets.py
"""
import datetime
import json
import pathlib
import re
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from jp_master import get_jp  # noqa: E402
from tc_source import TC, tc_json  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'tw-pending.js'
JST = datetime.timezone(datetime.timedelta(hours=9))
TWT = datetime.timezone(datetime.timedelta(hours=8))
RAR = {'rarity_1': 1, 'rarity_2': 2, 'rarity_3': 3, 'rarity_4': 4, 'rarity_birthday': 9}


def plus_year(ms):
    """日服時間 → 台服預測：日本的當地日期時刻加一年，當成台灣的當地時刻（2/29 → 2/28）"""
    d = datetime.datetime.fromtimestamp(ms / 1000, JST)
    try:
        d2 = d.replace(year=d.year + 1)
    except ValueError:
        d2 = d.replace(year=d.year + 1, day=28)
    return int(d2.replace(tzinfo=TWT).timestamp() * 1000)


def forecast():
    p = ROOT / 'data' / 'schedule-forecast.js'
    if not p.exists():
        return {}, {}, {}
    s = p.read_text(encoding='utf-8')
    m = re.search(r'export const SCHED_FORECAST\s*=', s)
    d = json.JSONDecoder().raw_decode(s[m.end():].lstrip())[0]
    ev = {r[0]: r[3] for r in d.get('evFuture', []) if r[6] in ('tw', 'pred')}
    ga = {}
    for r in d.get('gaFuture', []):
        if r[9] not in ('tw', 'pred'):
            continue
        for c in r[6] or []:
            ga[c[0]] = min(ga.get(c[0], r[4]), r[4])
    evc = {}
    for eid, info in (d.get('evInfo') or {}).items():
        if int(eid) in ev:
            for c in (info[2] if len(info) > 2 else []) or []:
                evc[c[0]] = min(evc.get(c[0], ev[int(eid)]), ev[int(eid)])
    return ev, ga, evc


def indexed_cards():
    """卡片圖鑑開得了詳情的卡（日服索引，第 10 欄 0＝素材還沒上架，圖鑑不列）；讀不到索引回 None"""
    p = ROOT / 'data' / 'cards-index-jp.js'
    if not p.exists():
        return None
    s = p.read_text(encoding='utf-8')
    rows = [json.loads(x) for x in re.findall(r'^(\[\d+,.*\]),?$', s, re.M)]
    return {r[0] for r in rows if not (len(r) > 9 and r[9] == 0)} or None


def main():
    now = int(time.time() * 1000)
    try:
        jm, jc, je = get_jp('musics.json'), get_jp('cards.json'), get_jp('events.json')
        tm = {x['id']: x for x in tc_json(TC + '/musics.json')}
        tcards = {x['id']: x for x in tc_json(TC + '/cards.json')}
        tev = {x['id']: x for x in tc_json(TC + '/events.json')}
    except Exception as e:  # noqa: BLE001
        print(f'抓取失敗（{e}），tw-pending.js 維持上一版')
        return 0
    fev, fga, fevc = forecast()

    def pend(tw_row, key):
        """台服已有而且已經開始 → None（不是待實裝）；台服排好但還沒到 → 台服時間；台服沒有 → 0"""
        if not tw_row:
            return 0
        t = tw_row.get(key) or 0
        return t if t > now else None

    def named(row, i, tw_row, key):
        """台服已有正式名稱：第 i 欄換成台服的，日文名附在最後（搜尋兩種都要找得到）"""
        n = ((tw_row or {}).get(key) or '').strip()
        if n and n != row[i]:
            row.append(row[i])
            row[i] = n
        return row

    songs = []
    for m in jm:
        pub = m.get('publishedAt') or 0
        if not pub or pub > now or m['id'] >= 10000:
            continue
        t = pend(tm.get(m['id']), 'publishedAt')
        if t is None:
            continue
        pred, src = (t, 'tw') if t else (plus_year(pub), 'rule')
        songs.append(named([m['id'], m.get('title') or '', (m.get('composer') or '').strip(), pub, pred, src, m.get('assetbundleName') or ''], 1, tm.get(m['id']), 'title'))

    cards = []
    for c in jc:
        rel = c.get('releaseAt') or 0
        if not rel or rel > now or c.get('cardRarityType') not in RAR:
            continue
        t = pend(tcards.get(c['id']), 'releaseAt')
        if t is None:
            continue
        if t:
            pred, src = t, 'tw'
        elif c['id'] in fga:
            pred, src = fga[c['id']], 'ga'
        elif c['id'] in fevc:
            pred, src = fevc[c['id']], 'ev'
        else:
            pred, src = plus_year(rel), 'rule'
        cards.append(named([c['id'], c.get('characterId') or 0, RAR[c['cardRarityType']], c.get('attr') or '', c.get('prefix') or '', c.get('assetbundleName') or '', rel, pred, src], 4, tcards.get(c['id']), 'prefix'))

    events = []
    for e in je:
        st = e.get('startAt') or 0
        if not st or st > now or 'テスト' in (e.get('name') or ''):
            continue
        t = pend(tev.get(e['id']), 'startAt')
        if t is None:
            continue
        if t:
            pred, src = t, 'tw'
        elif e['id'] in fev:
            pred, src = fev[e['id']], 'ev'
        else:
            pred, src = plus_year(st), 'rule'
        events.append(named([e['id'], e.get('name') or '', e.get('eventType') or '', e.get('unit') or '', st, pred, src, e.get('assetbundleName') or ''], 1, tev.get(e['id']), 'name'))

    for L, k in ((songs, 4), (cards, 7), (events, 5)):
        L.sort(key=lambda r: (r[k], r[0]))
    if len(events) < 3 or len(cards) < 10:
        print(f'對到的太少（活動 {len(events)}、卡片 {len(cards)}），資料不對，不覆寫')
        return 0
    idx = indexed_cards()
    no_card = sorted(c[0] for c in cards if idx is not None and c[0] not in idx)
    body = {'songs': songs, 'cards': cards, 'events': events, 'noCard': no_card}
    head = '/* 由 tools/build-tw-pending.py 產生，勿手改。「台服尚未實裝」總覽：日服有、台服還沒有的歌曲、卡片、活動與預測的台服上線時間。 */\n'
    text = json.dumps(body, ensure_ascii=False, separators=(',', ':'))
    if OUT.exists():
        old = OUT.read_text(encoding='utf-8')
        m = re.search(r'"built":\d+,', old)
        if m and old.replace(m.group(0), '') == head + 'export const TW_PENDING={' + text[1:] + ';\n':
            print('tw-pending.js 沒有變化')
            return 0
    OUT.write_text(head + 'export const TW_PENDING={"built":' + str(now) + ',' + text[1:] + ';\n', encoding='utf-8')
    print(f'寫出 {OUT.name}：歌曲 {len(songs)}、卡片 {len(cards)}、活動 {len(events)}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
