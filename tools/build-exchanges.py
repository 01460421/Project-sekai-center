#!/usr/bin/env python3
"""兌換所總覽的資料檔：data/exchanges.js（台服）。

台服 master 的 materialExchangeSummaries 有每個兌換所、每個兌換項目的價格、上限與期間，
但 resourceBoxes（「換到什麼」）在台服公開的 master 裡只剩外殼、沒有 details（Haruki、Sekai-World、Moesekai 三份都一樣）。
兌換項目的 resourceBoxId 兩服共用：同編號的項目價格完全相同（2026-12 實測 2963 項全部一致），
所以獎勵內容改用日服 resourceBoxes 同編號那一盒；名稱一律查台服的表（卡片、素材、票券……），台服沒有的才留編號。
日服也沒有的（台服獨有的兌換所）就只列價格，頁面上標「獎勵內容未公開」。

輸出：
  EX_SHOPS = [[兌換所id, 分類, 名稱, 開始(秒), 結束(秒,0=常駐), 素材名, [[項目id, 價格[[類型,id,數量,組序?]…], 獎勵[[類型,id,數量]…] 或 0, 上限(0=無), 刷新週期, 開始(秒), 結束(秒), 組合包名稱?]…]]…]
  價格的組序：master 的 costGroupId 不只一組時才有（1、2、3…），不同組是「任選一組付」，同一組要全部付。
  組合包名稱：獎勵不只一件、台服 master 有 displayName（不含日文假名）時才有；整包都是服裝（週年服裝組合包 208 件）時獎勵只存一筆 ["costume_3d",0,件數]。
  EX_NAMES = { 類型: { id: 名稱 } }      ← 價格與獎勵用到的東西的台服名稱；台服還沒上架的藍圖放在 mysekai_blueprint_jp（日服名），台服有名稱後就會換過去
內容沒變就不寫檔；抓不到就保留舊檔。
"""
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from tc_source import TC, only_404, tc_json  # noqa: E402
from jp_master import get_jp  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'exchanges.js'
sec = lambda ms: int((ms or 0) // 1000)
KANA = re.compile('[\u3041-\u3096\u30a1-\u30fa]')


def cost_list(costs):
    """價格：只有一組時是 [類型,id,數量]；不同 costGroupId 代表擇一付，多一欄組序（主唱卡二擇一、七彩記憶 21 擇一）。"""
    costs = sorted(costs or [], key=lambda c: (c.get('costGroupId') or 0))
    gid = {}
    for c in costs:
        gid.setdefault(c.get('costGroupId') or 0, len(gid) + 1)
    return [[c.get('resourceType'), c.get('resourceId'), c.get('quantity', 0)] + ([gid[c.get('costGroupId') or 0]] if len(gid) > 1 else []) for c in costs]


def table(name, key='id', val='name'):
    try:
        return {str(x[key]): x.get(val) or '' for x in tc_json(TC + '/' + name + '.json') if x.get(key) is not None}
    except Exception as e:
        print('讀不到 %s：%s' % (name, e), file=sys.stderr)
        only_404(e)   # 逾時、5xx 不當成「沒有這張表」：否則名稱整批變成編號還照樣寫檔
        return {}


def main():
    shops = tc_json(TC + '/materialExchangeSummaries.json')
    if not isinstance(shops, list) or len(shops) < 10:
        raise SystemExit('materialExchangeSummaries 內容不對，保留舊檔')
    boxes = {b['id']: b.get('details') or [] for b in get_jp('resourceBoxes.json') if b.get('resourceBoxPurpose') == 'material_exchange'}

    out, used = [], {}
    def use(t, i):
        used.setdefault(t, set()).add(str(i))
    for s in sorted(shops, key=lambda x: (x.get('seq') or 0, x['id'])):
        items = []
        for m in sorted(s.get('materialExchanges') or [], key=lambda x: (x.get('seq') or 0, x['id'])):
            costs = cost_list(m.get('costs'))
            det = boxes.get(m.get('resourceBoxId'))
            rew = [[d.get('resourceType'), d.get('resourceId') or 0, d.get('resourceQuantity', 0)] for d in det] if det else 0
            pack = (m.get('displayName') or '').replace('\n', '') if rew and len(rew) > 1 else ''
            if KANA.search(pack):   # 有些 displayName 還是日文（心願小瓶子交換），不用
                pack = ''
            if pack and all(r[0] == 'costume_3d' for r in rew):
                rew = [['costume_3d', 0, len(rew)]]
            for c in costs + (rew or []):
                if c[1]:
                    use(c[0], c[1])
            items.append([m['id'], costs, rew, m.get('exchangeLimit') or 0, m.get('refreshCycle') or 'none', sec(m.get('startAt')), sec(m.get('endAt'))] + ([pack] if pack else []))
        out.append([s['id'], s.get('exchangeCategory') or '', (s.get('name') or '').replace('\n', ''), sec(s.get('startAt')), sec(s.get('endAt')),
                    s.get('assetbundleName') or '', items])

    # 名稱：只留有用到的
    src = {
        'material': table('materials'), 'mysekai_material': table('mysekaiMaterials'),
        'practice_ticket': table('practiceTickets'), 'skill_practice_ticket': table('skillPracticeTickets'),
        'gacha_ticket': table('gachaTickets'), 'boost_item': table('boostItems'), 'mysekai_tool': table('mysekaiTools'),
        'mysekai_fixture': table('mysekaiFixtures'), 'mysekai_item': table('mysekaiItems'),
        'card': {str(c['id']): (c.get('prefix') or '') for c in tc_json(TC + '/cards.json')},
    }
    # 藍圖 → 家具名
    try:
        fx = src['mysekai_fixture']
        src['mysekai_blueprint'] = {str(b['id']): fx.get(str(b.get('craftTargetId')), '') for b in tc_json(TC + '/mysekaiBlueprints.json') if b.get('mysekaiCraftType') == 'mysekai_fixture'}
    except Exception as e:
        print('藍圖名稱讀不到：%s' % e, file=sys.stderr)
        only_404(e)
    if used.get('costume_3d'):
        src['costume_3d'] = table('costume3ds')
    # 台服還沒有的藍圖（白金票券 2027/03/30 開始，1286 起 78 筆）：先用日服同編號的家具名
    miss = [i for i in used.get('mysekai_blueprint', ()) if not src.get('mysekai_blueprint', {}).get(i)]
    if miss:
        jfx = {x['id']: x.get('name') or '' for x in get_jp('mysekaiFixtures.json')}
        src['mysekai_blueprint_jp'] = {str(b['id']): jfx.get(b.get('craftTargetId'), '') for b in get_jp('mysekaiBlueprints.json') if b.get('mysekaiCraftType') == 'mysekai_fixture'}
        used['mysekai_blueprint_jp'] = set(miss)
    names = {t: {i: src[t][i] for i in sorted(ids, key=lambda x: int(x) if x.isdigit() else 0) if src.get(t, {}).get(i)} for t, ids in used.items() if t in src}

    body = ('/* 由 tools/build-exchanges.py 產生，勿手改。兌換所總覽：台服的兌換所、價格與期間；獎勵內容取日服同編號的 resourceBox（兩服共用編號），名稱查台服。\n'
            '   EX_SHOPS=[[id,分類,名稱,開始秒,結束秒,素材名,[[項目id,價格[[類型,id,數量,組序?]],獎勵[[類型,id,數量]]或0,上限,刷新,開始秒,結束秒,組合包名稱?]]]]（組序不同＝任選一組付）  EX_NAMES={類型:{id:名稱}} */\n'
            'export const EX_SHOPS=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n'
            'export const EX_NAMES=' + json.dumps(names, ensure_ascii=False, separators=(',', ':')) + ';\n')
    old = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
    n_items = sum(len(x[6]) for x in out); n_rew = sum(1 for x in out for i in x[6] if i[2])
    if old == body:
        print('兌換所資料沒變（%d 個兌換所、%d 項）' % (len(out), n_items))
        return
    OUT.write_text(body, encoding='utf-8')
    print('寫入 %s：%d 個兌換所、%d 項（%d 項有獎勵內容），%d KB' % (OUT.name, len(out), n_items, n_rew, len(body.encode('utf-8')) // 1024))


if __name__ == '__main__':
    main()
