#!/usr/bin/env python3
"""卡片各等級數值：data/card-params.js（台服）／data/card-params-jp.js（MASTER_SRV=jp）。

卡片詳情的「等級」滑桿用：master 的 cardParameters 是每張卡三項數值（表演、技巧、體力）各 20～60 個等級的值，
整份 cards.json 4～34 MB，前端不可能整份抓。每一項改存成「Lv1 的值:差值[x連續次數],…」：
等級之間的差值大多一樣（偶爾差 1），連續相同的差值合併，全部卡片壓完約 400 KB、gzip 約 24 KB。

輸出：CARD_PARAMS[卡片id] = [表演, 技巧, 體力]，每項是上面那種字串（沒有資料是 0）。
前端 cardParamAt(字串, 等級) 解開。內容沒變就不寫檔；抓不到就保留舊檔。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from tc_source import TC, tc_json, srv_out, SRV_LABEL  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / srv_out('card-params.js')


def enc(v):
    if not v:
        return 0
    runs = []
    for a, b in zip(v, v[1:]):
        d = b - a
        if runs and runs[-1][0] == d:
            runs[-1][1] += 1
        else:
            runs.append([d, 1])
    return str(v[0]) + ':' + ','.join(str(d) + ('x' + str(n) if n > 1 else '') for d, n in runs)


def dec(s):
    """與前端 cardParamAt 相同的解法（自我檢查用）"""
    if not s:
        return []
    head, _, rest = s.partition(':')
    out = [int(head)]
    for part in filter(None, rest.split(',')):
        d, _, n = part.partition('x')
        for _ in range(int(n or 1)):
            out.append(out[-1] + int(d))
    return out


def main():
    cards = tc_json(TC + '/cards.json')
    if not isinstance(cards, list) or len(cards) < 500:
        raise SystemExit('cards.json 內容不對，保留舊檔')
    out = {}
    for c in cards:
        cp = c.get('cardParameters')
        if isinstance(cp, list):   # 舊格式：[{cardLevel, cardParameterType, power}]
            by = {}
            for p in cp:
                by.setdefault(p.get('cardParameterType'), {})[p.get('cardLevel')] = p.get('power')
            cp = {k: [v[l] for l in sorted(v)] for k, v in by.items()}
        cp = cp or {}
        row = [enc(cp.get(k) or []) for k in ('param1', 'param2', 'param3')]
        for k, s in zip(('param1', 'param2', 'param3'), row):
            assert dec(s) == list(cp.get(k) or []), (c.get('id'), k)
        if any(row):
            out[str(c['id'])] = row
    body = ('/* 由 tools/build-card-params.py 產生，勿手改。' + SRV_LABEL + '卡片各等級的表演／技巧／體力。\n'
            '   CARD_PARAMS[卡片id] = [表演, 技巧, 體力]，每項「Lv1 值:差值[x連續次數],…」，前端 cardParamAt() 解開。 */\n'
            'export const CARD_PARAMS=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
    old = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
    if old == body:
        print('卡片數值沒變（%d 張）' % len(out))
        return
    OUT.write_text(body, encoding='utf-8')
    print('寫入 %s：%d 張，%d KB' % (OUT.name, len(out), len(body.encode('utf-8')) // 1024))


if __name__ == '__main__':
    main()
