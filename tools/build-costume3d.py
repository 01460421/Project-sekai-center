#!/usr/bin/env python3
"""3D 試衣間的對照表：data/costume3d.js。

服裝圖鑑（data/costumes.js）每個部位只有「素材名」（例如 cos0001_body_01）。3D 模型放在 sekai.best 的公開素材站
（storage.sekai.best/sekai-jp-assets/live_pv/model/characterv2/…，ASCII FBX＋貼圖，允許跨站讀取），
資料夾名稱要靠遊戲 master 的 costume3dModels 對回來：
  · 服裝（body）    assetbundleName '99/0001'＝characterv2/body/99/0001/<體型>/fbx/model.fbx；
                    colorAssetbundleName '01'＝color_variation/body/99/0001/<體型>/01/tex_body_*.png（只換貼圖）
  · 髮型（head_and_hair、head_all 以外的整顆頭）'22/0184n'＝characterv2/face/22/0184n/fbx/model.fbx（整顆頭換掉）
  · 頭飾（head_only／head_front／head_back／head_all）'0019/a03'＝head_optional/0019/a03/fbx/model.fbx，
                    掛在頭部骨架的 part（a01～a10）上
體型＝gameCharacters 的 figure＋breastSize（ladies_m、ladies_ss、mens、boys）。

用日服 master（sekai-world/sekai-master-db-diff）：素材站只有日服那一份，台服的服裝素材名跟日服一樣。
只留 data/costumes.js 裡出現的素材名，壓成幾十 KB。抓不到或內容不對就不動舊檔；內容沒變就不寫檔。

輸出：
  C3_BT  = {角色: 體型資料夾}
  C3_DEF = {角色: [預設頭（face 路徑）, 預設身體（body 路徑）]}
  C3     = {素材名: [種類 b|h|a, 路徑, 配色('' 表示原色), 掛點('' 表示不用)]，
            或 {角色: [...], '_': [...]}（各角色不一樣時；'_' 是大多數角色用的那一個）}
"""
import collections
import json
import pathlib
import re
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'costume3d.js'
COS = ROOT / 'data' / 'costumes.js'
BASES = ['https://sekai-world.github.io/sekai-master-db-diff/',
         'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main/']
UA = {'user-agent': 'pjsk-center-build/1.0 (+https://project-sekai-center.com)', 'Accept-Encoding': 'identity'}
VS = set(range(21, 27))


def fetch(name):
    err = None
    for b in BASES:
        try:
            with urllib.request.urlopen(urllib.request.Request(b + name + '.json', headers=UA), timeout=300) as r:
                return json.loads(r.read().decode('utf-8'))
        except Exception as e:
            err = e
    raise SystemExit('抓不到 %s：%s' % (name, err))


def wanted_names():
    """data/costumes.js 裡出現的全部素材名（服裝、頭飾、髮型、角色專屬部位）"""
    txt = COS.read_text(encoding='utf-8')
    return set(re.findall(r'"(cos\d+[a-z0-9_]*)"', txt))


def body_type(c):
    fig = c.get('figure') or 'ladies'
    if fig != 'ladies':
        return fig                       # mens、boys：素材站的資料夾就叫這個
    return 'ladies_' + (c.get('breastSize') or 'm')


def main():
    names = wanted_names()
    if len(names) < 500:
        raise SystemExit('data/costumes.js 的素材名太少（%d），先跑 tools/build-costumes.py' % len(names))
    chars = fetch('gameCharacters')
    c3 = {x['id']: x for x in fetch('costume3ds')}
    models = fetch('costume3dModels')
    ch3 = fetch('character3ds')
    unit_of = {c['id']: c['unit'] for c in chars}

    # 同一個 costume3d 有好幾筆（虛擬歌手每個團各一份）：本團 → piapro → 第一筆
    by_id = collections.defaultdict(list)
    for m in models:
        by_id[m['costume3dId']].append(m)

    def pick(cid, char):
        ms = by_id.get(cid) or []
        for want in (unit_of.get(char), 'piapro'):
            for m in ms:
                if m.get('unit') == want:
                    return m
        return ms[0] if ms else None

    def entry(c, m):
        t = m.get('headCostume3dAssetbundleType')
        path = m.get('assetbundleName') or ''
        if not path:
            return None
        if c['partType'] == 'body':
            kind = 'b'
        elif t == 'head_and_hair' or (c['partType'] == 'hair' and not m.get('part')):
            kind = 'h'
        else:
            kind = 'a'
        return [kind, path, m.get('colorAssetbundleName') or '', m.get('part') or '']

    per = collections.defaultdict(dict)          # 素材名 → {角色: entry}
    for cid, c in c3.items():
        nm = c.get('assetbundleName') or ''
        if nm not in names:
            continue
        m = pick(cid, c.get('characterId'))
        e = m and entry(c, m)
        if e:
            per[nm][c.get('characterId') or 0] = e

    out = {}
    for nm, d in sorted(per.items()):
        vals = collections.Counter(json.dumps(v) for v in d.values())
        top = json.loads(vals.most_common(1)[0][0])
        if len(vals) == 1:
            out[nm] = top
        else:
            o = {'_': top}
            for ch, v in sorted(d.items()):
                if v != top:
                    o[str(ch)] = v
            out[nm] = o

    bt = {c['id']: body_type(c) for c in chars if c['id'] <= 26}
    dflt = {}
    for c in ch3:
        if c.get('characterType') != 'game_character' or c['characterId'] > 26:
            continue
        cid = c['characterId']
        # 每位角色第一筆、本團（虛擬歌手用 piapro）那一筆才是預設造型；後面的是活動造型
        if cid in dflt or c.get('unit') != (unit_of.get(cid) if cid not in VS else 'piapro'):
            continue
        h = pick(c.get('hairCostume3dId'), cid)
        b = pick(c.get('bodyCostume3dId'), cid)
        dflt[cid] = [(h or {}).get('assetbundleName') or ('%02d/0001' % cid), (b or {}).get('assetbundleName') or ('%02d/0001' % cid)]

    if len(out) < 500 or len(dflt) < 26:
        raise SystemExit('對照表太小（素材 %d、角色 %d），不更新' % (len(out), len(dflt)))
    miss = sorted(names - set(out))
    body = ('/* 由 tools/build-costume3d.py 產生，勿手改。資料來源：日服遊戲 master（Sekai-World/sekai-master-db-diff）的\n'
            '   costume3ds／costume3dModels／character3ds／gameCharacters；模型檔在 sekai.best 的公開素材站。\n'
            '   C3 = {素材名: [種類 b 服裝|h 整顆頭|a 頭飾, 路徑, 配色, 掛點]} 或 {角色: [...], "_": 大多數角色用的}；\n'
            '   C3_BT = {角色: 體型資料夾}；C3_DEF = {角色: [預設頭, 預設身體]} */\n'
            'export const C3_BT=' + json.dumps(bt, separators=(',', ':')) + ';\n'
            'export const C3_DEF=' + json.dumps(dflt, separators=(',', ':')) + ';\n'
            'export const C3=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
    old = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
    if old == body:
        print('data/costume3d.js：沒有變動')
        return
    OUT.write_text(body, encoding='utf-8')
    print('data/costume3d.js：%d 個素材、%d 位角色、%.1f KB（服裝表裡對不到 3D 的 %d 個，例：%s）'
          % (len(out), len(dflt), len(body) / 1024, len(miss), '、'.join(miss[:5])))


if __name__ == '__main__':
    main()
