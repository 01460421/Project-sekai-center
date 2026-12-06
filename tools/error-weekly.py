#!/usr/bin/env python3
"""錯誤週報：把 Worker 的 GET /tele/weekly 回應（JSON）排成 Markdown，給 .github/workflows/error-weekly.yml 開 Issue 用。

用法：
    python3 tools/error-weekly.py report.json            # Markdown 印到 stdout
    python3 tools/error-weekly.py report.json --title    # 只印 Issue 標題「錯誤週報 YYYY-Www」

週次是資料期間正中間那一刻（台北時間）所在的 ISO 週：週一早上跑近 7 天，標的是剛過完的那一週。
錯誤訊息一律放在程式碼區塊裡：訊息裡若有 @某人 或 #123，GitHub 不會當成提及或連結。
"""
import datetime
import json
import sys

TPE = datetime.timezone(datetime.timedelta(hours=8))
KIND = {'err': 'JS 例外', 'dat': '資料載入失敗'}
CHANGE = {'new': '新出現', 'up': '上升', 'down': '下降', 'flat': '持平'}
MAX_BODY = 60000   # GitHub Issue 內文上限 65536 字元


def f(n):
    return f'{int(n or 0):,}'


def ts(t, fmt='%m/%d %H:%M'):
    return datetime.datetime.fromtimestamp(int(t or 0), TPE).strftime(fmt) if t else '—'


def week_label(rep):
    a, b = int(rep.get('from') or 0), int(rep.get('to') or 0)
    mid = datetime.datetime.fromtimestamp((a + b) // 2, TPE)
    y, w, _ = mid.isocalendar()
    return f'{y}-W{w:02d}'


def title(rep):
    return f'錯誤週報 {week_label(rep)}'


def code(s):
    """行內程式碼：反引號換成單引號、直線換成全形，放得進表格"""
    s = str(s or '').replace('`', "'").replace('|', '｜').replace('\n', ' ').strip()
    return f'`{s}`' if s else '—'


def delta(cur, prev):
    d = int(cur or 0) - int(prev or 0)
    if not prev:
        return '（上期沒有資料）' if cur else '—'
    pct = d / prev * 100
    return f'{d:+,}（{pct:+.0f}%）'


def dist(items, total=None):
    if not items:
        return '—'
    out = []
    for x in items:
        p = f'（{x["n"] / total * 100:.0f}%）' if total else ''
        out.append(f'{x["v"]} {f(x["n"])}{p}')
    return '、'.join(out)


def render(rep):
    t = rep.get('totals') or {}
    days = rep.get('days') or 7
    groups = rep.get('groups') or []
    L = [f'# {title(rep)}', '',
         f'期間：{ts(rep.get("from"), "%Y-%m-%d %H:%M")} ～ {ts(rep.get("to"), "%Y-%m-%d %H:%M")}（台北時間，近 {days} 天），'
         f'跟前 {days} 天比較。資料來源：網站前端回報的 JS 例外與資料載入失敗（Worker `/t` → D1 `tele_raw`）。', '']
    if rep.get('truncated'):
        L += ['> 注意：這一期的錯誤超過讀取上限，只統計了最近的一部分。', '']
    rate = t.get('rate')
    rate_prev = t.get('ratePrev')
    rate_d = f'{rate - rate_prev:+.1f}' if rate is not None and rate_prev is not None else '—'
    L += ['## 總覽', '',
          '| 項目 | 本期 | 上期 | 增減 |', '|---|---:|---:|---:|',
          f'| 錯誤總數 | {f(t.get("n"))} | {f(t.get("prev"))} | {delta(t.get("n"), t.get("prev"))} |',
          f'| JS 例外／資料載入失敗 | {f(t.get("js"))}／{f(t.get("dat"))} | | |',
          f'| 受影響人次（每日不重複訪客加總） | {f(t.get("users"))} | | |',
          f'| 頁面次數 | {f(t.get("pv"))} | {f(t.get("pvPrev"))} | {delta(t.get("pv"), t.get("pvPrev"))} |',
          f'| 每千次頁面的錯誤數 | {"—" if rate is None else rate} | {"—" if rate_prev is None else rate_prev} | {rate_d} |',
          f'| 不同問題（正規化分組後） | {f(t.get("sigs"))} | | |', '']
    if not groups:
        L += ['這一期沒有收到任何錯誤。', '']
    else:
        L += [f'## 最常發生的前 {len(groups)} 名', '',
              '| # | 種類 | 問題（正規化後） | 次數 | 上期 | 增減 | 人次 | 手機／桌機 | 主要瀏覽器 | 主要頁面 |',
              '|---:|---|---|---:|---:|---|---:|---|---|---|']
        for i, g in enumerate(groups, 1):
            d = g.get('dev') or {}
            ua = (g.get('ua') or [{}])[0]
            pg = (g.get('pages') or [{}])[0]
            chg = CHANGE.get(g.get('change'), '')
            dd = f'{int(g.get("delta") or 0):+,} {chg}' if g.get('change') != 'new' else chg
            L.append(f'| {i} | {KIND.get(g.get("kind"), g.get("kind"))} | {code(g.get("sig"))} | {f(g.get("n"))} | {f(g.get("prev"))} | {dd} | '
                     f'{f(g.get("users"))} | {f(d.get("m"))}／{f(d.get("d"))} | {ua.get("v", "—")} | {pg.get("v", "—")} |')
        L += ['', '## 各問題細節', '']
        for i, g in enumerate(groups, 1):
            d = g.get('dev') or {}
            n = g.get('n') or 0
            L += [f'<details><summary><b>{i}. {KIND.get(g.get("kind"), g.get("kind"))}・{f(n)} 次・分組 id {g.get("id", "")}</b></summary>', '',
                  '```', str(g.get('sig') or ''), '```', '',
                  f'- 次數：{f(n)}（上期 {f(g.get("prev"))}，{CHANGE.get(g.get("change"), "")}）・受影響 {f(g.get("users"))} 人次',
                  f'- 首次出現（近 {days * 2} 天內）：{ts(g.get("firstSeen"))}・本期第一次：{ts(g.get("first"))}・最後一次：{ts(g.get("last"))}',
                  f'- 裝置：手機 {f(d.get("m"))}・桌機 {f(d.get("d"))}' + (f'・不明 {f(d.get("other"))}' if d.get('other') else ''),
                  f'- 瀏覽器：{dist(g.get("ua"), n)}',
                  f'- 頁面：{dist(g.get("pages"), n)}',
                  f'- 程式版本：{dist(g.get("vers"), n)}',
                  '- 原始訊息範例：', '', '```']
            L += [str(s).replace('```', "'''") for s in (g.get('samples') or [])]
            L += ['```', '', '</details>', '']
    gone = rep.get('gone') or []
    if gone:
        L += [f'## 上期有、本期沒再出現（{f(rep.get("goneN"))} 組，可能已修好）', '']
        L += [f'- {KIND.get(x.get("kind"), x.get("kind"))} {code(x.get("sig"))}：上期 {f(x.get("prev"))} 次' for x in gone]
        L += ['']
    L += ['---', '問題文字已去掉數字、id、網址參數與檔名雜湊再分組；瀏覽器類別由 Worker 從 User-Agent 推（例如 ios17-safari），不含個資。',
          '由 `.github/workflows/error-weekly.yml` 每週自動產生；同一週重跑會更新這則 Issue。後台「流量與錯誤」分頁可以看即時的同一份週報。', '']
    body = '\n'.join(L)
    if len(body) > MAX_BODY:
        body = body[:MAX_BODY] + '\n\n（內容太長，後面截掉了）\n'
    return body


def main():
    if len(sys.argv) < 2:
        print(__doc__, file=sys.stderr)
        return 2
    rep = json.load(open(sys.argv[1], encoding='utf-8'))
    if not isinstance(rep, dict) or not rep.get('ok'):
        print('不是 /tele/weekly 的回應：' + json.dumps(rep, ensure_ascii=False)[:300], file=sys.stderr)
        return 1
    sys.stdout.write(title(rep) + '\n' if '--title' in sys.argv else render(rep))
    return 0


if __name__ == '__main__':
    sys.exit(main())
