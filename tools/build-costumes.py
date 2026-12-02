#!/usr/bin/env python3
"""服裝圖鑑的資料檔：data/costumes.js（台服）。

台服 master 的 costume3ds.json 有 12 萬筆，大部分欄位是空的（名稱、角色、稀有度只有幾百筆有），
直接拿來拼不出正確的「一套服裝」。Moesekai（pjsk.moe）公開了整理好的台服服裝表 moe_costume.json：
每套服裝一筆，含部位、配色、可穿角色、來源（卡片／商店／其他）、設計者、上線日。這裡讀那份，
只留網站要顯示的欄位、配色名稱改成代號，壓成約四分之一大小。頁面上標明資料來源。

輸出（每筆一套服裝）：
  COSTUMES = [[編號, 名稱, 稀有(1)／一般(0), 性別(0 女 1 男), 來源(0 卡片 1 商店 2 其他), 設計者('' 表示未標),
               上線日(秒,0=未知), 可穿角色id[], 部位{body|head|hair: [[配色代號, 素材名]…]},
               相關卡id[], 角色專屬部位[[角色id, 部位, [[配色代號, 素材名]…]]…], 商店[消耗[[類型,id,數量]…], 開賣(秒)] 或 0]]
  COS_COLORS = 配色名稱表（代號就是索引）

抓不到或內容不對就不動舊檔（排程失敗只略過）。內容沒變就不寫檔。
"""
import json
import pathlib
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'costumes.js'
SRC = ['https://metadata.pjsk.moe/tw/master/moe_costume.json',
       'https://metadata.exmeaning.com/tw/master/moe_costume.json']
UA = {'user-agent': 'pjsk-center-build/1.0 (+https://project-sekai-center.com)', 'Accept-Encoding': 'identity'}
SRC_N = {'card': 0, 'shop': 1, 'other': 2}


def fetch():
    err = None
    for u in SRC:
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120) as r:
                return json.loads(r.read().decode('utf-8'))
        except Exception as e:  # 換下一個來源
            err = e
    raise SystemExit('抓不到服裝表：%s' % err)


def main():
    d = fetch()
    rows = d.get('costumes') if isinstance(d, dict) else None
    if not rows or len(rows) < 500:
        raise SystemExit('服裝表內容不對（%s 筆），保留舊檔' % (len(rows) if rows else 0))
    colors = []
    cidx = {}

    def col(name):
        name = (name or '').replace('其他顏色 ', '其他顏色').strip() or '原版顏色'
        if name not in cidx:
            cidx[name] = len(colors)
            colors.append(name)
        return cidx[name]

    def variants(vs):
        return [[col(v.get('colorName')), v.get('assetbundleName') or ''] for v in vs if v.get('assetbundleName')]

    out = []
    for c in sorted(rows, key=lambda x: x.get('costumeNumber') or 0):
        parts = {}
        for k in ('body', 'head', 'hair'):
            v = variants((c.get('parts') or {}).get(k) or [])
            if v:
                parts[k] = v
        extra = [[e.get('characterId'), e.get('partType'), variants(e.get('variants') or [])]
                 for e in (c.get('extraParts') or []) if e.get('variants')]
        shop = c.get('shopInfo')
        shop_out = 0
        if shop:
            shop_out = [[[x.get('resourceType'), x.get('resourceId'), x.get('quantity', 0)] for x in (shop.get('costs') or [])],
                        int((shop.get('startAt') or 0) // 1000)]
        pub = c.get('publishedAt') or c.get('archivePublishedAt') or 0
        designer = c.get('designer') or ''
        out.append([
            c.get('costumeNumber'), c.get('name') or '',
            1 if c.get('costume3dRarity') == 'rare' else 0,
            1 if c.get('gender') == 'male' else 0,
            SRC_N.get(c.get('source'), 2),
            '' if designer == '-' else designer,
            int(pub // 1000),
            c.get('characterIds') or [],
            parts,
            c.get('cardIds') or [],
            extra,
            shop_out,
        ])
    body = ('/* 由 tools/build-costumes.py 產生，勿手改。資料來源：Moesekai（pjsk.moe）整理的台服服裝表。\n'
            '   COSTUMES 欄位：[編號, 名稱, 稀有1/一般0, 性別(0女1男), 來源(0卡片1商店2其他), 設計者, 上線日(秒), 可穿角色[], '
            '部位{body|head|hair:[[配色,素材]]}, 相關卡[], 角色專屬部位[[角色,部位,[[配色,素材]]]], 商店[消耗[[類型,id,數量]],開賣(秒)]或0] */\n'
            'export const COS_COLORS=' + json.dumps(colors, ensure_ascii=False, separators=(',', ':')) + ';\n'
            'export const COSTUMES=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
    old = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
    if old == body:
        print('服裝表沒變（%d 套）' % len(out))
        return
    OUT.write_text(body, encoding='utf-8')
    print('寫入 %s：%d 套，%d KB' % (OUT.name, len(out), len(body.encode('utf-8')) // 1024))


if __name__ == '__main__':
    sys.exit(main())
