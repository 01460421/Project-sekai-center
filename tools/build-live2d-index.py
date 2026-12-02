#!/usr/bin/env python3
"""Live2D 檢視器（live2d.html）的模型清單：data/live2d-models.js。

模型檔放在 Moesekai 的素材站（storage.pjsk.moe/sekai-{tw,jp}-assets/live2d/model/<資料夾>/），
它的完整目錄是一份 gzip JSON（台服約 4 MB、77 萬個檔）。前端不必每次下載整份目錄，這裡每天抽出 live2d/model 底下
每個資料夾的 model3.json 檔名與貼圖檔名，兩服各一份清單（每份幾十 KB）。

輸出：LIVE2D = { tw: [[資料夾, model3.json 檔名, [貼圖檔名…]]…], jp: [...] }
抓不到某一服就沿用舊檔那一服的清單；內容沒變就不寫檔。
"""
import gzip
import json
import pathlib
import re
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'live2d-models.js'
TREE = 'https://storage.pjsk.moe/trees/{srv}/storage'
UA = {'user-agent': 'pjsk-center-build/1.0 (+https://project-sekai-center.com)', 'Accept-Encoding': 'identity'}


def tree(srv):
    req = urllib.request.Request(TREE.format(srv=srv), headers=UA)
    with urllib.request.urlopen(req, timeout=180) as r:
        d = json.loads(gzip.decompress(r.read()))
    if d.get('format') != 'directory-tree':
        raise ValueError('目錄格式不對：%r' % d.get('format'))
    return d


def models(d):
    node = d['root']
    for part in ('live2d', 'model'):
        node = next((x for x in node.get('directories', []) if x['name'] == part), None)
        if node is None:
            return []
    out = []
    for m in node.get('directories', []):
        names = (m.get('files') or {}).get('names') or []
        model3 = next((n for n in names if n.endswith('.model3.json')), '')
        if not model3:
            continue
        tex = sorted(n for n in names if re.match(r'texture_\d+\.(png|webp)$', n) and n.endswith('.png'))
        if not tex:
            tex = sorted(n for n in names if re.match(r'texture_\d+\.webp$', n))
        if tex:
            out.append([m['name'], model3, tex])
    return sorted(out)


def main():
    old = {}
    if OUT.exists():
        m = re.search(r'LIVE2D=(\{.*\});', OUT.read_text(encoding='utf-8'), re.S)
        if m:
            old = json.loads(m.group(1))
    res = {}
    for srv in ('tw', 'jp'):
        try:
            res[srv] = models(tree(srv))
            if len(res[srv]) < 100:
                raise ValueError('只有 %d 個模型，不像完整清單' % len(res[srv]))
        except Exception as e:
            print('%s 模型清單更新失敗（%s），沿用舊的' % (srv, e), file=sys.stderr)
            res[srv] = old.get(srv, [])
    if not res['tw'] and not res['jp']:
        raise SystemExit('兩服都抓不到，保留舊檔')
    body = ('/* 由 tools/build-live2d-index.py 產生，勿手改。Live2D 檢視器的模型清單（素材在 storage.pjsk.moe）。\n'
            '   LIVE2D[服] = [[資料夾, model3.json, [貼圖…]]…] */\n'
            'export const LIVE2D=' + json.dumps(res, ensure_ascii=False, separators=(',', ':')) + ';\n')
    if OUT.exists() and OUT.read_text(encoding='utf-8') == body:
        print('Live2D 模型清單沒變（台服 %d、日服 %d）' % (len(res['tw']), len(res['jp'])))
        return
    OUT.write_text(body, encoding='utf-8')
    print('寫入 %s：台服 %d、日服 %d 個模型，%d KB' % (OUT.name, len(res['tw']), len(res['jp']), len(body.encode()) // 1024))


if __name__ == '__main__':
    main()
