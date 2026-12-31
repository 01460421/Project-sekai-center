#!/usr/bin/env python3
"""記錄當期榜線快照，累積成全時間軸資料。

台服沒有任何現成的榜線時序來源:
  - HiSekai API 只給當下數值,/history、/graph、/trend 全是 404
  - api.sekai.best 有完整時序,但 region=tw 回空(它只追日服)
所以只能自己定時記。這支由 .github/workflows/border-snapshot.yml 的排程(cron */30,GitHub 實際間隔常是 1.5～3.5 小時)
觸發:每次先把自家 Worker 每 5 分鐘記的快照補進來、再記當下這一筆(Worker 沒在記時 workflow 才退回每 5 分鐘連續取樣),
把結果 append 進 data/history/{eventId}.json,
網站再從 raw.githubusercontent.com 讀,所有訪客都看得到同一份完整曲線。

檔案格式(刻意壓扁:含 Worker 補進來的每 5 分鐘一筆,一天最多約 288 筆):
{
  "eventId": 175,
  "name": "...",
  "startAt": "...", "aggregateAt": "...",
  "tiers": [100, 200, ..., 50000],          # 欄位順序
  "samples": [[unix秒, 分數1, 分數2, ...], ...],
  "top1": [[unix秒, 分數], ...],
  "ranks": [[unix秒, 第1名分數, 第2名分數, ..., 第100名分數], ...],
  "users": ["7013511661659167489", ...],   # 出現過的玩家(字串,避免大整數失精)
  "roster": [[unix秒, 第1名的users索引, ..., 第100名], ...],  # 追特定玩家用
  "wl": {"1": {"chapter":1,"character":5,"tiers":[...],"samples":[[unix秒, 各段分數...]]}}  # World Link 各章獨立榜線
}
"""
import json
import os
import pathlib
import sys
import time
import urllib.request

API = 'https://api.hisekai.org/tw'
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'history'


def write_atomic(path, text):
    """先寫暫存檔再 rename。直接覆寫的話,程式中途被砍或磁碟寫到一半,
    就會留下一個截斷的檔案,整期歷史一次報銷。"""
    tmp = path.with_suffix(path.suffix + '.tmp')
    tmp.write_text(text, encoding='utf-8')
    os.replace(tmp, path)


# HiSekai 讀不到時改問自家 Worker 的 Haruki 備援（已轉成 HiSekai 同樣的欄位，下面的程式不必分兩套）
HARUKI_FALLBACK = 'https://games.project-sekai-center.com/haruki'
# 自家 Worker 的追蹤器每 5 分鐘也記一筆快照（GitHub 排程實測 4～5 小時才跑一次，中間全靠它）；
# 每次執行先把上一筆之後的快照補進來，再記當下這一筆
SNAPS = 'https://games.project-sekai-center.com/snaps'
# 給 workflow 判斷「Worker 有沒有在記」用：設了 BORDER_STATUS 就把這次的狀態寫成一小份 JSON（路徑由 workflow 給）。
#   event   進行中的期數（抓不到 API 時 None）
#   live    活動是否還在進行（結算前）；抓不到 API 時 None（workflow 當成「不知道」處理）
#   latest  backfill 之後、記自己這一筆之前，檔案裡最新一筆的 unix 秒。Worker 連得上但回空的 200（STALE／上游失敗）
#           也不會補進任何東西，所以這個值自然就會落後，不必另外判斷連線成功與否
#   merged  這次從 Worker 補進幾筆；added 這次自己有沒有記到一筆（1／0）
STATUS_PATH = os.environ.get('BORDER_STATUS')
STATUS = {'event': None, 'live': None, 'latest': None, 'merged': 0, 'added': 0}


def write_status(rc):
    if not STATUS_PATH:
        return
    try:
        pathlib.Path(STATUS_PATH).write_text(json.dumps({**STATUS, 'now': int(time.time()), 'rc': rc}) + '\n', encoding='utf-8')
    except Exception as e:
        print(f'取樣狀態寫入失敗（{e}）', file=sys.stderr)


def _get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'project-sekai-center/1.0'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def get(path):
    try:
        return _get(API + path)
    except Exception as e:
        print(f'HiSekai {path} 失敗（{e}），改用 Haruki 備援', file=sys.stderr)
        return _get(HARUKI_FALLBACK + path)


def iso_to_unix(s):
    if not s:
        return None
    from datetime import datetime
    return int(datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp())


TOP_N = 100     # ranks／roster 每列固定 1 + 100 欄：第 i 欄就是第 i 名（前端與 validate-data.mjs 都照位置讀）


def fit_top(scores, uids, ranks=None):
    """把前百整理成剛好 TOP_N 格，第 i 格＝第 i 名。

    2026-11 起（第 185 期開始）上游回的前百常常不是剛好 100 筆：同分並列會多出來、換期或來源切換時會少幾筆。
    原本照收，ranks／roster 的列就不是 101 欄，validate-data.mjs 擋下整次提交，185、187、188 三期因此一筆都沒進 git。
    有名次（即時取樣）就照名次放；沒有名次（Worker 快照只存排好序的 [分數, uid]）就照順序放。
    多的截掉、少的補 None（前端遇到 None 本來就略過）。"""
    out_s, out_u = [None] * TOP_N, [''] * TOP_N
    if ranks:
        for r, sc, u in zip(ranks, scores, uids):
            try:
                i = int(r) - 1
            except (TypeError, ValueError):
                continue
            if 0 <= i < TOP_N and out_s[i] is None:
                out_s[i], out_u[i] = sc, u or ''
    else:
        for i, (sc, u) in enumerate(zip(scores, uids)):
            if i >= TOP_N:
                break
            out_s[i], out_u[i] = sc, u or ''
    return out_s, out_u


def fit_row(row, fill=None):
    """既有的 ranks／roster 列修成 1 + TOP_N 欄（只截尾或補尾，不動前面的資料）。"""
    row = list(row[:1 + TOP_N])
    return row + [fill] * (1 + TOP_N - len(row))


def repair_rows(data):
    """讀進來的檔案若已經有不是 101 欄的列（舊版程式寫的），就地修好。回傳修了幾列。"""
    n = 0
    for key in ('ranks', 'roster'):
        rows = data.get(key) or []
        for i, r in enumerate(rows):
            if isinstance(r, list) and len(r) != 1 + TOP_N:
                rows[i] = fit_row(r)
                n += 1
    return n


def pad_rows(data):
    """samples 每一列補 None 到跟 tiers 一樣長（主榜與 WL 各章）。只在列尾補,既有的值與欄位順序不動。回傳補了幾列。"""
    n = 0
    for slot in [data] + list((data.get('wl') or {}).values()):
        want = 1 + len(slot.get('tiers') or [])
        for row in slot.get('samples') or []:
            if isinstance(row, list) and 0 < len(row) < want:
                row.extend([None] * (want - len(row)))
                n += 1
    return n


def add_sample(data, now, tiers, by_rank, rank_scores, rank_uids, wl, rank_nos=None):
    """把一筆快照接到 data 後面。tiers 是這筆的段位順序，by_rank 是 {名次: 分數}，rank_scores／rank_uids 是前百
    （名次由小到大；rank_nos 是對應的名次，沒有就照順序），wl 是 HiSekai 格式的 World Link 章節列表。距上一筆不足 4 分鐘就不記，回 False。"""
    last = data['samples'][-1] if data['samples'] else None
    if last and now - last[0] < 4 * 60:
        return False
    # 段位組成會變 —— 實測官方在活動中途加開了 T100000(17 → 18 段)。
    # 不能重排欄位順序,那會讓所有既有列錯位;但也不該直接中止,
    # 否則整期就再也記不到任何東西(這次就是這樣卡了兩天)。
    # 做法:既有順序原封不動,新段位往後追加。舊列因此比新列短,
    # 寫入前由 pad_rows 補 None 對齊（讀取端查到 None 就略過）。以前留著短列,
    # 分析中心的走勢圖讀到 undefined 當成數字,整張圖變 NaN（第 191 期 T100）。
    if not data.get('tiers'):
        data['tiers'] = list(tiers)
    known = list(data['tiers'])
    added = [r for r in tiers if r not in known]
    if added:
        print(f'新增段位 {added},往後追加')
        known = known + added
        data['tiers'] = known
    scores = [by_rank.get(r) for r in known]        # 一律照既有欄位順序輸出

    # World Link:每章有獨立角色與榜線,分開存成 wl[章節]
    # 章節結構(角色、期程)不會變,榜線段位可能隨開章才出現,
    # 一樣採「既有順序不動、新段位往後追加」。
    if wl:
        data.setdefault('wl', {})
        for c in wl:
            # 2026-09 HiSekai 把章節欄位改名：player_borders → player_border_rankings、
            # closed_at → ranking_announce_at。只認舊名的話每章都被當成「未開章」跳過，
            # 第 179 期整期的 WL 章節榜線就是這樣一筆都沒記到。新名在前、舊名當後備。
            pb = c.get('player_border_rankings') or c.get('player_borders') or []
            if not pb:
                continue                      # 未開章的章節官方回空,跳過
            key = str(c.get('chapter'))
            slot = data['wl'].setdefault(key, {
                'chapter': c.get('chapter'), 'character': c.get('character'),
                'startAt': c.get('start_at') or '',
                'aggregateAt': c.get('aggregate_at') or c.get('ranking_announce_at') or c.get('closed_at') or '',
                'tiers': [], 'samples': []
            })
            wk = list(slot['tiers'])
            for r in pb:
                if r['rank'] not in wk:
                    wk.append(r['rank'])
            slot['tiers'] = wk
            by = {r['rank']: r.get('score') for r in pb}
            slot['samples'].append([now] + [by.get(r) for r in wk])

    data['samples'].append([now] + scores)
    pad_rows(data)
    if rank_scores:
        rank_scores, rank_uids = fit_top(rank_scores, rank_uids, rank_nos)
        if rank_scores[0] is not None:
            data['top1'].append([now, rank_scores[0]])
        data['ranks'].append([now] + list(rank_scores))
    if any(rank_uids):
        idx = {u: i for i, u in enumerate(data['users'])}
        row = []
        for u in rank_uids:
            if not u:
                row.append(None)          # 這個名次沒資料：留空，不要把空字串當成一位玩家
                continue
            if u not in idx:
                idx[u] = len(data['users'])
                data['users'].append(u)
            row.append(idx[u])
        data['roster'].append([now] + row)
    return True


def backfill(data, ev_id):
    """把 Worker 追蹤器在上一筆之後記的快照補進 data，回傳補了幾筆。讀不到就當沒有（不影響本次取樣）。"""
    since = data['samples'][-1][0] if data['samples'] else 0
    try:
        d = _get(f'{SNAPS}?ev={ev_id}&since={since}')
    except Exception as e:
        print(f'Worker 快照讀取失敗（{e}），本次不補', file=sys.stderr)
        return 0
    n = 0
    # 回來的不是物件（錯誤頁被當成 JSON 陣列／字串）時 d.get 會丟例外、連當下這一筆都記不到：當成沒有可補的
    for snap in ((d.get('snaps') if isinstance(d, dict) else None) or []):
        try:
            ts, rows, tops, wl = snap[0], snap[1] or [], snap[2] or [], snap[3] or []
            tiers = [r[0] for r in rows]
            by_rank = {r[0]: r[1] for r in rows}
            rank_scores = [t[0] if isinstance(t, list) else t for t in tops]
            rank_uids = [str(t[1]) if isinstance(t, list) and len(t) > 1 else '' for t in tops]
            wl_list = [{'chapter': c[0], 'character': c[1], 'start_at': c[2], 'aggregate_at': c[3],
                        'player_border_rankings': [{'rank': r[0], 'score': r[1]} for r in c[4]]} for c in wl]
            if add_sample(data, int(ts), tiers, by_rank, rank_scores, rank_uids, wl_list):
                n += 1
        except Exception as e:
            print(f'略過一筆格式不對的 Worker 快照（{e}）', file=sys.stderr)
    return n


def event_meta_local(ev_id):
    """從 data/event-info.js 找這一期的名稱、開始、結算時間（Worker 沒存到 snapMeta 時的後備）。"""
    import re
    from datetime import datetime, timezone
    try:
        txt = (ROOT / 'data' / 'event-info.js').read_text(encoding='utf-8')
    except Exception:
        return {}
    m = re.search(r'\[' + str(int(ev_id)) + r',("(?:[^"\\]|\\.)*"),"[^"]*","[^"]*","[^"]*",(\d{12,}),(\d{12,})', txt)
    if not m:
        return {}
    iso = lambda ms: datetime.fromtimestamp(int(ms) / 1000, tz=timezone.utc).isoformat().replace('+00:00', 'Z')
    return {'name': json.loads(m.group(1)), 'startAt': iso(m.group(2)), 'aggregateAt': iso(m.group(3))}


def recover(ev_id):
    """補救已結束、但從沒進 git 的一期：把 Worker 留著的快照（保留 45 天）整期拉回來寫成 data/history/{ev}.json。
    既有檔案就只接在最後一筆之後（只增不減）。回傳 0／1。"""
    ev_id = int(ev_id)
    f = OUT / f'{ev_id}.json'
    if f.is_file():
        try:
            data = json.loads(f.read_text(encoding='utf-8'))
        except Exception as e:
            print(f'第 {ev_id} 期既有紀錄無法解析，中止以免覆蓋：{e}', file=sys.stderr)
            return 1
    else:
        meta = {}
        try:
            meta = _get(f'{SNAPS}?ev={ev_id}&since={2**31 - 1}').get('meta') or {}
        except Exception as e:
            print(f'讀不到 Worker 的第 {ev_id} 期資訊（{e}），改用 event-info', file=sys.stderr)
        local = event_meta_local(ev_id)
        data = {
            'eventId': ev_id,
            'name': meta.get('name') or local.get('name') or '',
            'startAt': meta.get('startAt') or local.get('startAt') or '',
            'aggregateAt': meta.get('aggregateAt') or local.get('aggregateAt') or '',
            'tiers': [], 'samples': [], 'top1': [], 'ranks': [], 'users': [], 'roster': [],
        }
    for k in ('top1', 'ranks', 'users', 'roster'):
        data.setdefault(k, [])
    repair_rows(data)
    before_n = len(data['samples'])
    merged = backfill(data, ev_id)
    if len(data['samples']) <= before_n:
        print(f'第 {ev_id} 期：Worker 沒有可補的快照（已過 45 天保留期、或本來就沒記到），不寫檔')
        return 0 if before_n else 1
    OUT.mkdir(parents=True, exist_ok=True)
    write_atomic(f, json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    ids = sorted({int(q.stem) for q in OUT.glob('*.json') if q.stem.isdigit()})
    write_atomic(OUT / 'index.json', json.dumps(ids, separators=(',', ':')) + '\n')
    print(f'第 {ev_id} 期：從 Worker 補回 {merged} 筆，共 {len(data["samples"])} 筆'
          f'（{data["samples"][0][0]} ～ {data["samples"][-1][0]}）')
    return 0


def recover_gaps(cur_id):
    """自動補洞：data/history 裡最早一期到這一期之間缺的期數（例如 185、187 那陣子提交被擋，從沒進 git），
    趁 Worker 還留著（45 天）自己補回來，不必再等人手動觸發 --recover。
    Worker 連這一期的資訊都沒有（meta 是 null：台服本來就沒有這一期，例如 186）就安靜跳過。
    以前缺的期數會一直缺：預測準確度（build-border-accuracy.py）與模型重擬只讀 data/history，回測就停在缺口前一期。"""
    try:
        have = {int(q.stem) for q in OUT.glob('*.json') if q.stem.isdigit()}
        if not have or cur_id is None:
            return 0
        n = 0
        for ev in range(min(have) + 1, int(cur_id)):
            if ev in have:
                continue
            try:
                meta = _get(f'{SNAPS}?ev={ev}&since={2**31 - 1}').get('meta')
            except Exception as e:
                print(f'第 {ev} 期缺紀錄，但讀不到 Worker（{e}），下次再補', file=sys.stderr)
                continue
            if not meta:
                continue
            if recover(ev) == 0 and (OUT / f'{ev}.json').is_file():
                n += 1
        return n
    except Exception as e:
        print(f'自動補洞失敗（{e}），不影響本次取樣', file=sys.stderr)
        return 0


def main():
    try:
        top = get('/event/live/top100')
    except Exception as e:
        print(f'API 讀取失敗: {e}', file=sys.stderr)
        return 1
    # 段位端點壞掉時照樣記前百（Haruki Event Tracker 也是這樣處理）：
    # 2026-09 第 180 期 WL 終章，官方榜線段位端點整期出錯，HiSekai /event/live/border 回 500、
    # Haruki 也沒有段位；前百仍正常。這時用前百第 100 名當 T100，其餘段位留空。
    try:
        brd = get('/event/live/border')
    except Exception as e:
        print(f'榜線段位讀取失敗（{e}），本次只記前百', file=sys.stderr)
        brd = None

    meta = brd or top
    ev_id = meta.get('id')
    if ev_id is None:
        print('沒有進行中的活動,跳過')
        STATUS['live'] = False
        return 0
    STATUS['event'] = ev_id
    now = int(time.time())
    end = iso_to_unix(meta.get('aggregate_at') or meta.get('closed_at'))
    STATUS['live'] = end is None or now < end       # 結算後分數不再變，workflow 不必再連續取樣

    if brd:
        rows = brd.get('player_border_rankings') or []
    else:
        t100 = [t for t in (top.get('player_top_100_rankings') or []) if t.get('rank') == 100]
        rows = [{'rank': 100, 'score': t100[0].get('score')}] if t100 else []
    if not rows:
        print('榜線為空,跳過')
        return 0

    if end and now > end + 3 * 3600:
        print(f'第 {ev_id} 期已結算超過 3 小時,跳過')
        return 0

    tiers = [r['rank'] for r in rows]
    scores = [r.get('score') for r in rows]

    # 前 100 名逐名次的分數曲線。API 只公開前百與這 17 段，
    # 其餘名次(例如第 137 名、第 8500 名)沒有任何端點拿得到。
    tops = top.get('player_top_100_rankings') or []
    tops = sorted([t for t in tops if t.get('rank')], key=lambda t: t['rank'])
    rank_scores = [t.get('score') for t in tops]
    rank_nos = [t.get('rank') for t in tops]
    # 每個名次當下是誰。用字串存 —— userId 是 19 位數,
    # 存成 JSON 數字的話瀏覽器 JSON.parse 會把尾數四捨五入。
    rank_uids = [str((t.get('last_player_info') or {}).get('profile', {}).get('id')
                     or t.get('userId') or t.get('user_id') or '') for t in tops]

    OUT.mkdir(parents=True, exist_ok=True)
    f = OUT / f'{ev_id}.json'
    if f.is_file():
        # 紀錄是只增不減的:讀不出來就中止,絕不用新檔覆蓋既有檔案,
        # 否則一次解析失敗就會把整期歷史洗掉(時間過了永遠補不回來)。
        try:
            data = json.loads(f.read_text(encoding='utf-8'))
        except Exception as e:
            print(f'既有紀錄無法解析,中止以免覆蓋:{e}', file=sys.stderr)
            return 1
        if not isinstance(data, dict) or not isinstance(data.get('samples'), list):
            print('既有紀錄結構異常,中止以免覆蓋', file=sys.stderr)
            return 1
    else:
        data = {
            'eventId': ev_id,
            'name': meta.get('name') or '',
            'startAt': meta.get('start_at') or '',
            'aggregateAt': meta.get('aggregate_at') or '',
            'tiers': tiers,
            'samples': [],
            'top1': [],
            'ranks': [],
            'users': [],      # 出現過的 userId(字串),roster 存的是這裡的索引
            'roster': [],     # 每筆 = [unix秒, 第1名的users索引, ..., 第100名]
        }
    data.setdefault('ranks', [])
    data.setdefault('users', [])
    data.setdefault('roster', [])
    fixed = repair_rows(data)
    if fixed:
        print(f'修正 {fixed} 列不是 {1 + TOP_N} 欄的 ranks／roster')
    before_n = len(data['samples'])

    # 先補 Worker 記的快照（上一筆之後的每 5 分鐘一筆），再記當下這一筆
    merged = backfill(data, ev_id)
    if merged:
        print(f'從 Worker 補進 {merged} 筆快照')
    STATUS['merged'] = merged
    STATUS['latest'] = data['samples'][-1][0] if data['samples'] else None

    by_rank = {r['rank']: r.get('score') for r in rows}
    absent = [r for r in (data.get('tiers') or []) if r not in by_rank]
    if absent:
        print(f'這次沒回傳的段位 {absent},該欄位留空')
    wl = (brd or {}).get('world_link_border_rankings') or []
    if add_sample(data, now, tiers, by_rank, rank_scores, rank_uids, wl, rank_nos):
        STATUS['added'] = 1
    else:
        print('距上一筆不足 4 分鐘,跳過')
        if not merged:
            return 0

    # 寫入前最後一道防線:樣本只能變多
    if len(data['samples']) <= before_n:
        print(f'樣本數沒有增加({before_n} → {len(data["samples"])}),中止', file=sys.stderr)
        return 1

    write_atomic(f, json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')

    idx = OUT / 'index.json'
    ids = sorted({int(p.stem) for p in OUT.glob('*.json') if p.stem.isdigit()})
    write_atomic(idx, json.dumps(ids, separators=(',', ':')) + '\n')

    wln = sum(len(v['samples']) for v in (data.get('wl') or {}).values())
    print(f'第 {ev_id} 期:第 {len(data["samples"])} 筆快照,'
          f'榜線 {len(scores)} 段 + 前百 {len(rank_scores)} 名'
          + (f' + WL {len(data.get("wl") or {})} 章(累計 {wln} 筆)' if data.get('wl') else '')
          + (f',T100={scores[0]:,}' if scores and scores[0] is not None else '')
          + ('' if brd else '（段位端點失敗，只有前百）'))
    return 0


if __name__ == '__main__':
    # tools/record-border.py --recover 185 187：補救沒進 git 的舊期（border-snapshot.yml 手動觸發時可帶）
    if len(sys.argv) > 1 and sys.argv[1] == '--recover':
        raise SystemExit(max([recover(e) for e in sys.argv[2:]] or [0]))
    rc = 1
    try:
        rc = main()
        if STATUS.get('event') is not None and recover_gaps(STATUS['event']):
            print('已自動補回缺漏的舊期（見上方輸出）')
    finally:
        write_status(rc)     # 中途炸掉也要留下狀態（event／live 會是 None，workflow 當「不知道」處理）
    raise SystemExit(rc)
