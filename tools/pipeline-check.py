#!/usr/bin/env python3
"""資料管線檢查（給 .github/workflows/canary.yml 用）：從 stdin 讀 GitHub Actions 的 runs JSON，
排程工作最新一次失敗、或太久沒成功就印出原因並以非零結束，讓探針工作變紅（GitHub 會寄信給 repo 擁有者）。

規則跟 worker/src/pipeline.js 的 summarize() 一樣（改一邊要改另一邊）；這裡多一道是因為 Worker 向 GitHub
查詢偶爾會被共用出口 IP 的限流擋下，而 Actions 裡用 GITHUB_TOKEN 查永遠查得到。
另外直接看 data/ 裡的卡片索引有沒有落後（check_cards，只有這裡有）。

    { gh api "repos/<owner>/<repo>/actions/runs?per_page=100"; for f in <每個排程工作>; do gh api "repos/<owner>/<repo>/actions/workflows/$f/runs?per_page=10"; done; } | python3 tools/pipeline-check.py
"""
import json
import pathlib
import re
import sys
import time

SCHED = {
    'billing-refresh.yml': ('儲值商品與每日資料更新', 36),
    'ep-songs-refresh.yml': ('EP 曲庫與圖鑑索引更新', 36),
    'bot-deploy.yml': ('機器人部署', 36),
    # None = 不看「多久沒成功」，只看最新一次有沒有失敗：GitHub 的 */30 排程常延遲數小時到一兩天（12/17 前 19 天
    # 34 個間隔有 13 個超過 12 小時），任何門檻都會常常誤報；快照本身由 Worker 每 5 分鐘記一筆，repo 檔案晚了不會缺資料
    'border-snapshot.yml': ('榜線快照', None),
}
BAD = {'failure', 'timed_out', 'startup_failure'}


def parse_ts(s):
    return time.mktime(time.strptime(s, '%Y-%m-%dT%H:%M:%SZ')) - time.timezone


def check(runs, now=None):
    now = time.time() if now is None else now
    by = {}
    for r in runs:
        f = (r.get('path') or '').split('/')[-1]
        if not f:
            continue
        t = parse_ts(r.get('updated_at') or r.get('created_at'))
        w = by.setdefault(f, {'done': None, 'ok': None})
        if r.get('status') == 'completed' and (not w['done'] or t > w['done'][0]):
            w['done'] = (t, r.get('conclusion'), r.get('html_url'))
        if r.get('status') == 'completed' and r.get('conclusion') == 'success' and (not w['ok'] or t > w['ok']):
            w['ok'] = t
    lines, bad = [], []
    for f, (label, max_h) in SCHED.items():
        w = by.get(f, {'done': None, 'ok': None})
        age = (now - w['ok']) / 3600 if w['ok'] else None
        problems = []
        if w['done'] and w['done'][1] in BAD:
            problems.append('最新一次 ' + str(w['done'][1]) + '：' + (w['done'][2] or ''))
        if max_h is not None and (age is None or age > max_h):
            problems.append('已 %s 沒成功（門檻 %d 小時）' % (('%.0f 小時' % age) if age is not None else '從未', max_h))
        lines.append('%-14s 上次成功 %-12s %s' % (label, ('%.1f 小時前' % age) if age is not None else '無', '；'.join(problems) or '正常'))
        if problems:
            bad.append(label + '：' + '；'.join(problems))
    return lines, bad


def check_cards(root, now=None):
    """日服／台服卡片索引有沒有卡住：排程步驟失敗只 echo、整體仍是 success，看 runs 看不出來（2026/12/13～24 連續 13 次沒更新都沒告警），
    所以直接比 repo 裡的資料檔。data/ 不在（只取了 tools/）就略過。回傳異常清單。"""
    now = time.time() if now is None else now
    bad = []
    for label, suf in (('台服', ''), ('日服', '-jp')):
        fs = [root / 'data' / f'{n}{suf}.js' for n in ('card-params', 'cards-index', 'cards-extra')]
        if not all(f.is_file() for f in fs):
            continue
        par, idx, ext = (f.read_text(encoding='utf-8') for f in fs)
        ids = {int(x) for x in re.findall(r'"(\d+)":\["', par)}
        rows = {int(r[0]): r[1] for r in re.findall(r'^\[(\d+),.*"([^"]*)?\],$', idx, re.M)}
        rel = {int(a): int(b) for a, b in re.findall(r'"(\d+)":\[\d+,(\d+),', ext)}
        lost = sorted(i for i in ids if i not in rows or i not in rel)
        if lost:
            bad.append(f'{label}卡片索引少 {len(lost)} 張（{lost[:5]}…），build-cards-index.py 沒有更新')
        # 第 10 欄 0＝素材未上架：釋出超過 3 天還是 0，就是素材檢查出了問題（例：1458～1463 被藏了三個月）
        hid = sorted(i for i, tail in rows.items() if tail.split(',')[1:2] == ['0'] and 0 < rel.get(i, 0) < now - 3 * 86400)
        if hid:
            bad.append(f'{label}有 {len(hid)} 張已釋出超過 3 天的卡仍標成素材未上架（{hid[:5]}…）')
    return bad


def main():
    try:
        # stdin 可以接好幾份 runs JSON（全 repo 一份＋每個排程工作各一份），照 id 合併去重
        dec, txt, i, runs, seen = json.JSONDecoder(), sys.stdin.read(), 0, [], set()
        while True:
            while i < len(txt) and txt[i].isspace():
                i += 1
            if i >= len(txt):
                break
            doc, i = dec.raw_decode(txt, i)
            for r in doc.get('workflow_runs', []):
                if r.get('id') in seen:
                    continue
                seen.add(r.get('id'))
                runs.append(r)
    except Exception as e:
        print('::error::讀不到 runs JSON：' + str(e))
        return 1
    lines, bad = check(runs)
    print('\n'.join(lines))
    cards = check_cards(pathlib.Path(__file__).resolve().parent.parent)
    print('卡片索引：' + ('；'.join(cards) or '正常'))
    bad += cards
    if bad:
        print('::error::資料管線異常：' + '；'.join(bad))
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
