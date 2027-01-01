#!/usr/bin/env python3
"""產生 data/team-power.js（台服）與 data/team-power-jp.js（日服）：「組隊綜合力與倍率」頁（page=teampower）的加成表。

卡片本身的數值不在這裡：各等級三維用 data/card-params(-jp).js、特訓加成與技能 id 用 data/cards-extra(-jp).js、
卡名與角色用 data/cards-index(-jp).js（都是現成的）。這裡只放「卡片以外」算綜合力與技能倍率要的表：

  TP = {
    built, srv,
    rank:    [Lv1 的 %, Lv2 的 %, …]          角色等級加成（26 位都一樣；封頂後不再列，Lv50 起固定 5%）
    rankMax: 角色等級上限（master 有到幾級）
    gates:   [[大門 id, 團體, 名稱, [Lv1 的 %, …]], …]   MySekai 大門（有等級表的才列；VS 卡看支援團體，沒有的取最高的一扇）
    doll:    [S, M, L]                         一隻玩偶給那位角色多少 %（mysekaiFixtureGameCharacterGroupPerformanceBonuses ÷ 10）
    area:    [[id, 名稱, 區域, 種類, 目標, [每級 %], [全隊同團／同色時每級 %], [混團時另加的每級 %], 日服原名, 日服區域名, 道具圖名], …]
               種類 char／unit／vs／attr／tree，跟 data/wl3-power.js 同一個形狀（js/teampow.js 的 tpItemPct 照這個算）
    mr:      {稀有度: [[MR0 三維], [MR1 累計], …, [MR5]]}   稀有度 1～4、9＝生日
    ep:      {稀有度: [[前篇三維], [後篇三維]]}, noEp: [沒有前後篇的卡號]   （前後篇的加值同稀有度都一樣，2026/12 兩服皆然）
    canvas:  {稀有度: [三維]}                  MySekai 畫布（cardMysekaiCanvasBonuses）
    lv:      {稀有度: [未特訓上限, 特訓後上限（不能特訓＝0）]}
    sk:      {技能 id: [基本 %×4, 團分 [每人 %, 團體]|0, 吸技 [[比率×4], [上限×4]]|0, 角色等級 [[等級, [%×4]], …]|0, 混團 [[異團數, [%×4]], …]|0]}
               ×4 是技能等級 1～4。規則照 tools/build-skill-table.py 的 skill_parts／team_values（理論技能倍率表同一套）。
  }

用法：python3 tools/build-team-power.py          兩服都產（台服走 Haruki 台服 master，日服走 jp_master 快取）
      python3 tools/build-team-power.py tw|jp    只產一服
"""
import json
import pathlib
import re
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from tc_source import TC, only_404, tc_json  # noqa: E402
from jp_master import get_jp  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
RK = {'rarity_1': '1', 'rarity_2': '2', 'rarity_3': '3', 'rarity_4': '4', 'rarity_birthday': '9'}
FILES = ('areaItems', 'areaItemLevels', 'areas', 'characterRanks', 'masterLessons', 'cardEpisodes', 'mysekaiGates', 'mysekaiGateLevels',
         'mysekaiFixtureGameCharacterGroupPerformanceBonuses', 'cardMysekaiCanvasBonuses', 'cardRarities', 'skills', 'cards')
SCORE = ('score_up', 'score_up_condition_life', 'score_up_keep')


def r2(v):
    return round(float(v or 0), 2)


def load(srv):
    if srv == 'jp':
        return {n: get_jp(n + '.json') for n in FILES}
    if not TC.startswith('https://raw.githubusercontent.com/Team-Haruki/'):
        raise SystemExit('台服要在沒有設 MASTER_SRV 的情況下跑（現在 TC 指向 ' + TC + '）')
    return {n: tc_json(f'{TC}/{n}.json') for n in FILES}


def skill_parts(x):
    """技能拆成跟隊伍無關／有關的部分（每個技能等級一個值）：基本、團分、吸技、角色等級、混團。"""
    def at(e, lv):
        dets = e.get('skillEffectDetails') or []
        return next((d for d in dets if d.get('level') == lv), dets[-1] if dets else {}) or {}
    basic, enh, ab, cr, uc = [0] * 4, 0, 0, {}, {}
    for e in x.get('skillEffects') or []:
        t = e.get('skillEffectType')
        vals = [at(e, lv).get('activateEffectValue') or 0 for lv in (1, 2, 3, 4)]
        if t in SCORE:
            basic = [max(a, b) for a, b in zip(basic, vals)]
            se = e.get('skillEnhance') or {}
            unit = (se.get('skillEnhanceCondition') or {}).get('unit')
            if unit:
                enh = [se.get('activateEffectValue') or 0, unit]
        elif t == 'score_up_character_rank' and e.get('activateCharacterRank') is not None:
            k = e['activateCharacterRank']
            cr[k] = [max(a, b) for a, b in zip(cr.get(k, [0] * 4), vals)]
        elif t == 'other_member_score_up_reference_rate':
            ab = [vals, [at(e, lv).get('activateEffectValue2') or 0 for lv in (1, 2, 3, 4)]]
        elif t == 'score_up_unit_count':
            k = e.get('activateUnitCount') or 0
            uc[k] = [max(a, b) for a, b in zip(uc.get(k, [0] * 4), vals)]
    return [basic, enh, ab, [[k, cr[k]] for k in sorted(cr)] or 0, [[k, uc[k]] for k in sorted(uc)] or 0]


def build(srv, M, tw_names):
    # 角色等級：26 位同一張表（不同就停，前端假設同一張）
    by = {}
    for r in M['characterRanks']:
        by.setdefault(r['characterId'], {})[r['characterRank']] = r2(r['power1BonusRate'])
        if r['power2BonusRate'] != r['power1BonusRate'] or r['power3BonusRate'] != r['power1BonusRate']:
            raise SystemExit(f'角色等級 {r["characterId"]} Lv{r["characterRank"]} 三維加成不同，計算要改')
    tabs = {tuple(sorted(v.items())) for v in by.values()}
    if len(tabs) != 1:
        raise SystemExit('各角色的角色等級加成表不一樣，計算要改')
    t1 = by[1]
    rank_max = max(t1)
    rank = [t1.get(i, 0) for i in range(1, rank_max + 1)]
    while len(rank) > 1 and rank[-1] == rank[-2]:
        rank.pop()

    # 大門：有等級表的才列（日服 7.0 起有第 6 扇「交わるセカイ」，2026/12 還沒有等級表）
    gl = {}
    for g in M['mysekaiGateLevels']:
        gl.setdefault(g['mysekaiGateId'], {})[g['level']] = r2(g['powerBonusRate'])
    gates = []
    for g in sorted(M['mysekaiGates'], key=lambda g: g['id']):
        lv = gl.get(g['id'])
        if not lv or g.get('unit') in (None, 'none'):
            continue
        gates.append([g['id'], g['unit'], tw_names['gate'].get(g['id']) or g.get('name') or '', [lv.get(i, 0) for i in range(1, max(lv) + 1)]])

    doll = sorted({r2(x['bonusRate'] / 10) for x in M['mysekaiFixtureGameCharacterGroupPerformanceBonuses']})

    # 區域道具（同 tools/build-wl3-power.py）
    area_name = {a['id']: a['name'] for a in M['areas']}
    rows = {}
    for x in M['areaItemLevels']:
        mixed = '2種類以上のユニット' in (x.get('sentence') or '') or x.get('targetUnit') == 'multi_unit'
        it = rows.setdefault(x['areaItemId'], {'b': {}, 'a': {}, 'm': {}, 'row': x})
        if mixed:
            it['m'][x['level']] = r2(x['power1BonusRate'])
        else:
            it['b'][x['level']] = r2(x['power1BonusRate'])
            it['a'][x['level']] = r2(x['power1AllMatchBonusRate'])
            it['row'] = x
        for i in (2, 3):
            if x[f'power{i}BonusRate'] != x['power1BonusRate'] or x[f'power{i}AllMatchBonusRate'] != x['power1AllMatchBonusRate']:
                raise SystemExit(f'區域道具 {x["areaItemId"]} Lv{x["level"]} 三維加成不同，計算要改')
    area = []
    for a in sorted(M['areaItems'], key=lambda a: a['id']):
        it = rows.get(a['id'])
        if not it or not it['b']:
            continue
        x = it['row']
        mx = max(it['b'])
        seq = lambda d: [d.get(lv, 0) for lv in range(1, mx + 1)]
        if x.get('targetGameCharacterId'):
            kind, target = 'char', x['targetGameCharacterId']
        elif x['targetUnit'] == 'piapro':
            kind, target = 'vs', 'piapro'
        elif x['targetUnit'] != 'any':
            kind, target = 'unit', x['targetUnit']
        elif x['targetCardAttr'] != 'any':
            kind, target = 'attr', x['targetCardAttr']
        else:
            kind, target = 'tree', ''
        an = area_name.get(a['areaId'], '')
        nm, tn = tw_names['item'].get(a['id']) or a['name'], tw_names['area'].get(a['areaId']) or an
        area.append([a['id'], nm, tn, kind, target, seq(it['b']), seq(it['a']), seq(it['m']) if it['m'] else [],
                     '' if a['name'] == nm else a['name'], '' if an == tn else an, a.get('assetbundleName') or ''])   # 最後一欄：道具圖（thumbnail/areaitem/<名>.webp）

    # 專精：每稀有度 MR0～5 的累計三維
    mr = {}
    for m in sorted(M['masterLessons'], key=lambda m: m['masterRank']):
        k = RK.get(m['cardRarityType'])
        if not k or m['masterRank'] > 5:
            continue
        cum = mr.setdefault(k, [[0, 0, 0]])
        while len(cum) < m['masterRank']:
            cum.append(cum[-1][:])
        cum.append([cum[-1][i] + (m.get(f'power{i + 1}BonusFixed') or 0) for i in range(3)])

    # 前後篇：同稀有度一樣（不一樣就停，前端假設同稀有度同值）
    rar_of = {c['id']: RK.get(c['cardRarityType']) for c in M['cards']}
    ep, has = {}, set()
    for e in M['cardEpisodes']:
        k = rar_of.get(e['cardId'])
        if not k:
            continue
        part = 0 if e.get('cardEpisodePartType') == 'first_part' else 1
        v = [e.get(f'power{i + 1}BonusFixed') or 0 for i in range(3)]
        row = ep.setdefault(k, [None, None])
        if row[part] is None:
            row[part] = v
        elif row[part] != v:
            raise SystemExit(f'卡 {e["cardId"]} 的前後篇加值跟同稀有度的其他卡不同，計算要改')
        has.add(e['cardId'])
    ep = {k: [p or [0, 0, 0] for p in v] for k, v in ep.items()}
    no_ep = sorted(c['id'] for c in M['cards'] if c['id'] not in has and rar_of.get(c['id']))

    canvas = {RK[x['cardRarityType']]: [x.get(f'power{i + 1}BonusFixed') or 0 for i in range(3)]
              for x in M['cardMysekaiCanvasBonuses'] if x['cardRarityType'] in RK}
    lv = {RK[x['cardRarityType']]: [x.get('maxLevel') or 0, x.get('trainingMaxLevel') or 0] for x in M['cardRarities'] if x['cardRarityType'] in RK}
    sk = {str(x['id']): skill_parts(x) for x in sorted(M['skills'], key=lambda x: x['id'])}

    return {'built': int(time.time() * 1000), 'srv': srv, 'rank': rank, 'rankMax': rank_max, 'gates': gates, 'doll': doll,
            'dollMax': 10, 'area': area, 'mr': mr, 'ep': ep, 'noEp': no_ep, 'canvas': canvas, 'lv': lv, 'sk': sk}


def write(srv, out):
    path = ROOT / 'data' / ('team-power-jp.js' if srv == 'jp' else 'team-power.js')
    body = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    label = '日服' if srv == 'jp' else '台服'
    text = (f'/* 由 tools/build-team-power.py 產生，勿手改。{label}「組隊綜合力與倍率」的加成表：角色等級、大門、玩偶、區域道具、'
            '專精、前後篇、畫布、等級上限與技能拆解（格式見該腳本）。 */\n' f'export const TP={body};\n')
    old = path.read_text(encoding='utf-8') if path.exists() else ''
    strip = lambda s: re.sub(r'"built":\d+', '"built":0', s)
    if strip(old) == strip(text):
        print(f'內容無變化，不更新 {path.name}')
        return
    path.write_text(text, encoding='utf-8')
    print(f'寫入 {path.name}：{path.stat().st_size // 1024} KB（區域道具 {len(out["area"])} 個、大門 {len(out["gates"])} 扇、'
          f'技能 {len(out["sk"])} 種、角色等級上限 {out["rankMax"]}）')


def main():
    want = [a for a in sys.argv[1:] if a in ('tw', 'jp')] or ['tw', 'jp']
    # 日服那份的道具、區域與大門名稱：台服有的用台服名（網站介面是繁中），日服原名另存
    tw_names = {'item': {}, 'area': {}, 'gate': {}}
    try:
        tw_names = {'item': {a['id']: a['name'] for a in tc_json(f'{TC}/areaItems.json')},
                    'area': {a['id']: a['name'] for a in tc_json(f'{TC}/areas.json')},
                    'gate': {g['id']: g['name'] for g in tc_json(f'{TC}/mysekaiGates.json')}}
    except Exception as e:   # 台服沒有這些表（404）：日服那份就用日文名；逾時、5xx 不算，免得繁中名那一輪整批變日文
        print(f'台服名稱抓不到（{e}），日服那份用日文名', file=sys.stderr)
        only_404(e)
    for srv in want:
        M = load(srv)
        names = tw_names if srv == 'jp' else {'item': {}, 'area': {}, 'gate': {}}
        write(srv, build(srv, M, names))


if __name__ == '__main__':
    main()
