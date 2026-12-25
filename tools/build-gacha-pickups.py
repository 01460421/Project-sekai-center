#!/usr/bin/env python3
"""卡池詳情用的 PU 卡資料。

data/sekai-data.js 的 GACHAS（台服預測卡池列表）每一期用 id 對到 master 的 gacha（台服 master 有就用台服、
沒有就日服——未來卡池只有日服有），取 gachaPickups 的卡：卡名（台服有這張卡就用台服卡名）、角色、星級、屬性、
素材名、滿等技能摘要，台服還沒有的卡另外標。輸出 data/gacha-pickups.js，App 的卡池詳情直接用，
不必再像經典版那樣在瀏覽器抓 34 MB 的日服 cards.json。內容沒變就不寫檔。

台服 master 會移除已結束的池，所以：
  ・台服有這期時，列表的 s／e 用 master 的時間（台灣時間）、名稱記在 mn；移除後保留最後一次的值。
  ・PU 卡取自台服的那幾期在輸出標 tw:1；master 移除後沿用舊檔的卡，不改用日服同 id 的池（兩服 PU 可能不同，例如 801）。
  ・台服有、列表沒有的池自動加列（新手、回歸、邀請朋友、Step-up、七彩通行證、生日歷年復刻不加）。
  ・箱活的團體欄（u）空白時，用伴生活動的團體補。
同一個 id 出現在兩列就停下來報錯，不寫檔。

MASTER_SRV=jp 時改照 data/gachas-jp.js（tools/build-gachas-jp.py 產生的日服卡池列表）的 id，全部吃日服 master，
輸出 data/gacha-pickups-jp.js（形狀相同；卡名是日文，沒有「台服未實裝」那一欄）。

    python3 tools/build-gacha-pickups.py
    python3 tools/build-gachas-jp.py && MASTER_SRV=jp python3 tools/build-gacha-pickups.py    # 日服版
    python3 tools/build-gacha-pickups.py --tw-history 檔案.json    # 補已移除的池：檔案是台服 gachas.json 歷史版本的合併（同格式陣列，每個 id 留最後一版）
    python3 tools/stamp-assets.py
"""
import datetime
import importlib
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from tc_source import SRV, TC, srv_out, tc_json
from jp_master import get_jp

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / srv_out('gacha-pickups.js')
LIST = ROOT / 'data' / ('gachas-jp.js' if SRV == 'jp' else 'sekai-data.js')   # 卡池列表（GACHAS）
ATTRS = ['cool', 'happy', 'mysterious', 'cute', 'pure']   # 與 cards-index.js 相同順序
RAR = {'rarity_1': 1, 'rarity_2': 2, 'rarity_3': 3, 'rarity_4': 4, 'rarity_birthday': 9}


def skill_summary(sk):
    """滿等技能摘要，照經典版 GachaDetail._skill：依 skillEffects 逐項標示（分數、持續、滿血、吸隊友、同團、角色等級、回血）。"""
    if not sk:
        return ''
    score = keep = cond = ref = unit = rank = life = 0
    for e in sk.get('skillEffects', []):
        t = str(e.get('skillEffectType') or '')
        dets = sorted(e.get('skillEffectDetails', []), key=lambda d: d.get('level') or 0)
        v = (dets[-1] if dets else {}).get('activateEffectValue') or 0
        if t == 'life_recovery':
            life = max(life, v)
        elif 'reference' in t:
            ref = max(ref, v)
        elif 'condition_life' in t:
            cond = max(cond, v)
        elif 'unit_count' in t:
            unit = max(unit, v)
        elif 'character_rank' in t:
            rank = max(rank, v)
        elif 'keep' in t:
            keep = max(keep, v)
        elif t.startswith('score_up'):
            score = max(score, v)
    parts = []
    if score: parts.append(f'分數+{score}%')
    if keep: parts.append(f'持續+{keep}%')
    if cond: parts.append(f'滿血+{cond}%')
    if ref: parts.append(f'吸隊友最高技能 {ref}%')
    if unit: parts.append(f'同團每人+{unit}%')
    if rank: parts.append(f'角色等級+{rank}%')
    if life: parts.append(f'回血{life}')
    return '・'.join(parts)


# 台服 master 偶爾混進簡體字的卡池名（「[欢迎回来]★4成员自选Step-up招募」）：用常見簡體字對照表轉繁體。
# 不用 OpenCC：它會把繁體名也改掉（「花里」→「花裏」、「周年」→「週年」）。表裡只放繁體不會出現的簡體字；
# js/app.js 的 S2T 是同一張表（抽卡模擬在瀏覽器直接讀台服 master）。
S2T = dict(zip('欢来员选择个们为这时间动乐团礼纪会场复满开发对环战声队际组级经验请让说语读写词刚还没虽从热门单买卖岁节庆运势钟终给绝专属优华丽梦镜铃连绘飞风长东车问闻听见观现实宝贝贵红绿蓝黄轻传达远进过园岛线条页题颜预顶顺须领头',
               '歡來員選擇個們為這時間動樂團禮紀會場復滿開發對環戰聲隊際組級經驗請讓說語讀寫詞剛還沒雖從熱門單買賣歲節慶運勢鐘終給絕專屬優華麗夢鏡鈴連繪飛風長東車問聞聽見觀現實寶貝貴紅綠藍黃輕傳達遠進過園島線條頁題顏預頂順須領頭'))
KANA = re.compile(r'[\u3040-\u30ff]')


def zh_name(n):
    """中文卡池名正規化（台服列表與台服 master 名稱都過一次）：簡體轉繁體、日文漢字「穂」改「穗」、
    【】改成遊戲內的 []、中文旁邊的半形括號改全形（「福財護符招募(大)」→「福財護符招募（大）」）。
    有假名的是日文原名（還沒有台服名稱的未來池），整串照原樣。"""
    n = str(n or '')
    if KANA.search(n):
        return n
    n = ''.join(S2T.get(ch, ch) for ch in n).replace('穂', '穗').replace('【', '[').replace('】', ']')
    return re.sub(r'(?<=[\u3400-\u9fff])\(([^()]*)\)', r'（\1）', n)


def same_day(s, ms, tol=3):
    """表上的開始日（台灣時間 YYYY/MM/DD）跟 master 的 startAt（毫秒）差不到 tol 天才算同一期。"""
    try:
        y, mo, d = (int(x) for x in str(s).split('/'))
        t = datetime.datetime(y, mo, d, tzinfo=datetime.timezone(datetime.timedelta(hours=8))).timestamp()
        return abs(t - (ms or 0) / 1000) <= tol * 86400
    except Exception:
        return False


TWT = datetime.timezone(datetime.timedelta(hours=8))
JST = datetime.timezone(datetime.timedelta(hours=9))
SKIP_NEW = re.compile(r'七彩通行證|Step-?up|新手|回歸|歡迎回來|邀請朋友', re.I)


def ymd(ms, tz=TWT):
    return datetime.datetime.fromtimestamp(ms / 1000, tz).strftime('%Y/%m/%d')


def name_key(n):
    """比對名稱用：去掉空白、方括號與「招募」。"""
    return re.sub(r'[\s\[\]（）()]|招募', '', zh_name(n)).lower()


def same_gacha(g, mg):
    """列表這一列跟 master 的池是不是同一期：開始日差 3 天內，或名稱相同且差 60 天內。"""
    if same_day(g.get('s'), mg.get('startAt')):
        return True
    keys = {name_key(x) for x in (g.get('n'), g.get('mn')) if x}
    return name_key(mg.get('name')) in keys and same_day(g.get('s'), mg.get('startAt'), 60)


def dup_ids(gachas):
    seen, dup = set(), []
    for g in gachas:
        for i in str(g.get('id', '')).split('\n'):
            if i and i in seen:
                dup.append(i)
            seen.add(i)
    return dup


def sync_tw_list(gachas, tw_by, jp_by, cards):
    """台服列表（GACHAS）跟台服 master 對齊：補 id、開關日期、箱活團體，並加上列表沒有的池。"""
    J = importlib.import_module('build-gachas-jp')   # 角色簡稱、團體代號、消耗種類的判斷共用一份
    events = {e['id']: e for e in tc_json(f'{TC}/events.json')}
    for e in get_jp('events.json'):   # 台服還沒排的期數看日服（兩服活動 id 共用）
        events.setdefault(e['id'], e)
    supply = {x['id']: x.get('cardSupplyType') or '' for x in tc_json(f'{TC}/cardSupplies.json')}
    ev_cards = {}
    for x in tc_json(f'{TC}/eventCards.json'):
        ev_cards.setdefault(x['eventId'], set()).add(x['cardId'])

    listed = {i for g in gachas for i in str(g.get('id', '')).split('\n') if i}
    rows = []
    for mg in sorted(tw_by.values(), key=lambda x: (x['startAt'], x['id'])):
        if str(mg['id']) in listed:
            continue
        name = zh_name(mg.get('name', ''))
        blank = next((g for g in gachas if not g.get('id') and same_gacha(g, mg) and name_key(g['n']) == name_key(name)), None)
        if blank:   # 手填時還沒有 id 的列：台服排定後補上
            blank['id'] = str(mg['id'])
            continue
        gt = mg.get('gachaType') or ''
        if (ymd(mg['startAt']) < min(g['s'] for g in gachas) or mg['endAt'] - mg['startAt'] >= 400 * 86400000 or gt not in ('ceil', 'normal', 'gift')
                or SKIP_NEW.search(name) or ('復刻' in name and re.search(r'HAPPY (BIRTHDAY|ANNIVERSARY)', name))):
            continue
        pk = [p['cardId'] for p in mg.get('gachaPickups', []) if p.get('cardId') in cards]
        kinds, paid = J.costs(mg)
        only_paid = gt == 'gift' or ('paid_jewel' in kinds and 'jewel' not in kinds)
        e = None
        if gt == 'ceil' and not only_paid and '復刻' not in name:
            e = next((x for x in events.values() if x['startAt'] - 2 * 86400000 <= mg['startAt'] < x['aggregateAt'] and set(pk) & ev_cards.get(x['id'], set())), None)
        lim = any(supply.get(cards[c].get('cardSupplyId')) in J.LIMITED for c in pk)
        t = ('有償池' if only_paid else '生日池' if re.search(r'HAPPY (BIRTHDAY|ANNIVERSARY)', name) else '其他' if gt != 'ceil' or 'jewel' not in kinds
             else 'FES池' if re.search(r'(絢爛|七彩)慶典', name) else '復刻限定池' if '復刻' in name
             else 'World Link池' if e and e['eventType'] == 'world_bloom' else '普通限定池' if lim else '常駐池' if e else '其他')
        ch, u = [], []
        if t not in ('有償池', '其他'):
            for c in pk:
                cid = cards[c]['characterId']
                if J.CH_SHORT.get(cid) and J.CH_SHORT[cid] not in ch:
                    ch.append(J.CH_SHORT[cid])
                if cid >= 21:
                    lab = J.UNIT_LABEL.get(cards[c].get('supportUnit'), '無副團')
                    if lab not in u:
                        u.append(lab)
        note = (f'{paid[0]}有償限定' + ('一次' if paid[1] == 1 else f'{paid[1]}次' if paid[1] else '')) if t == '有償池' and paid else ''
        et = '' if not e else 'World Link' if e['eventType'] == 'world_bloom' else '混活' if (e.get('unit') or 'none') == 'none' else '箱活'
        rows.append({'s': ymd(mg['startAt']), 'e': ymd(mg['endAt']), 'id': str(mg['id']), 'n': name, 't': t, 'note': note,
                     'ch': ', '.join(ch), 'u': ', '.join(u), 'eid': str(e['id']) if e else '', 'et': et, 'ech': ''})
        print(f'列表加入台服卡池 {mg["id"]} {name}（{rows[-1]["s"]}～{rows[-1]["e"]}，{t}）')
    gachas += rows

    for g in gachas:
        gid = str(g.get('id', ''))
        tw, jp = (tw_by.get(int(gid)), jp_by.get(int(gid))) if gid.isdigit() else (None, None)
        if tw and same_gacha(g, tw):
            g['s'], g['e'] = ymd(tw['startAt']), ymd(tw['endAt'])
        elif not tw and not g.get('mn') and jp:
            # 還沒排定的池照日服加一年：日服 0 點開始的池，台服也是當天 0 點，不因時差提早一天
            a = datetime.datetime.fromtimestamp(jp['startAt'] / 1000, JST)
            if a.hour == 0:
                day = datetime.date(a.year + 1, a.month, 28 if (a.month, a.day) == (2, 29) else a.day)
                if g['s'] == (day - datetime.timedelta(days=1)).strftime('%Y/%m/%d'):
                    g['s'] = day.strftime('%Y/%m/%d')
        if g.get('et') == '箱活' and not g.get('u') and str(g.get('eid', '')).isdigit():
            g['u'] = J.UNIT_LABEL.get((events.get(int(g['eid'])) or {}).get('unit'), '')
    gachas.sort(key=lambda g: g['s'])


def main():
    src = LIST.read_text(encoding='utf-8')
    m = re.search(r'export const GACHAS\s*=\s*(\[.*?\]);', src, re.S)
    gachas = json.loads(m.group(1))
    # 日服模式下 TC 就是日服 master：「本服」與「日服」是同一份，不必再抓一次 49 MB 的 gachas.json
    tw_g, tw_c, tw_s = tc_json(f'{TC}/gachas.json'), tc_json(f'{TC}/cards.json'), tc_json(f'{TC}/skills.json')
    if SRV == 'jp':
        jp_g, jp_c, jp_s = tw_g, tw_c, tw_s
    else:
        jp_g, jp_c, jp_s = get_jp('gachas.json'), get_jp('cards.json'), get_jp('skills.json')
    jp_by, tw_by = {g['id']: g for g in jp_g}, {g['id']: g for g in tw_g}
    if SRV != 'jp' and '--tw-history' in sys.argv:
        old = json.loads(pathlib.Path(sys.argv[sys.argv.index('--tw-history') + 1]).read_text(encoding='utf-8'))
        tw_by = {**{g['id']: g for g in old}, **tw_by}
    c_tw = {c['id']: c for c in tw_c}; c_jp = {c['id']: c for c in jp_c}
    s_by = {s['id']: s for s in jp_s}; s_by.update({s['id']: s for s in tw_s})
    prev = {}
    if SRV != 'jp':
        sync_tw_list(gachas, tw_by, jp_by, {**c_jp, **c_tw})
        if OUT.exists():
            prev = json.loads(re.search(r'GACHA_PICKUPS=(\{.*\});', OUT.read_text(encoding='utf-8'), re.S).group(1))
    dup = dup_ids(gachas)
    if dup:
        print(f'{LIST.name} 的卡池 id 重複：{", ".join(dup)}，不更新', file=sys.stderr)
        return 1
    out = {}
    for g in gachas:
        gid = str(g.get('id', ''))
        if not gid.isdigit():
            continue
        tw = tw_by.get(int(gid))
        if tw and SRV != 'jp' and not same_gacha(g, tw):
            tw = None   # 日期跟名稱都對不上：id 填錯，不套它的 PU
            print(f'卡池 {gid} 跟台服 master 對不上：{g["s"]} {g["n"]}', file=sys.stderr)
            continue
        mg = tw or jp_by.get(int(gid))
        kept = not tw and (prev.get(gid) or {}).get('tw')
        if not mg and not kept:
            continue
        ids = [c[0] for c in prev[gid]['cards']] if kept else [p['cardId'] for p in mg.get('gachaPickups', [])]
        if not ids:   # 沒標 pickup 的池（常駐、新手）：取 ★4／生日卡前 8 張
            ids = [d['cardId'] for d in (mg or {}).get('gachaDetails', [])
                   if (c_tw.get(d['cardId']) or c_jp.get(d['cardId']) or {}).get('cardRarityType') in ('rarity_4', 'rarity_birthday')][:8]
        cards = []
        for cid in ids:
            c = c_tw.get(cid) or c_jp.get(cid)
            if not c:
                continue
            sk = s_by.get(c.get('specialTrainingSkillId') or c.get('skillId'))
            row = [cid, c['characterId'], RAR.get(c['cardRarityType'], 0), ATTRS.index(c['attr']) if c.get('attr') in ATTRS else -1,
                   c['assetbundleName'], c.get('prefix', ''), skill_summary(sk)]
            if cid not in c_tw:
                row.append(1)   # 台服還沒有
            cards.append(row)
        out[gid] = {'n': prev[gid]['n'] if kept else zh_name(mg.get('name', '')) if SRV != 'jp' and tw else mg.get('name', ''), 'cards': cards}
        if SRV != 'jp' and (tw or kept):
            out[gid]['tw'] = 1
    if SRV != 'jp':
        # 台服列表的卡池名：人工整理表（n）先正規化；台服 master 有這期就把官方名稱記在 mn（前端拿它當主名稱），
        # 日服 master 的原名記在 jn（當副標，跟主名稱一樣就不記）。只動 GACHAS 這一段，DOLLS 等其他資料不碰。
        for g in gachas:
            g['n'] = zh_name(g.get('n', ''))
            gid = str(g.get('id', ''))
            tw, jp = (tw_by.get(int(gid)), jp_by.get(int(gid))) if gid.isdigit() else (None, None)
            if tw and not same_gacha(g, tw):
                tw = jp = None   # 表上的 id 填錯（例如 2026 新春那列填了 2027 新春的 878）：日期對不上就不套名稱
                g.pop('mn', None)
            mn = zh_name(tw.get('name', '')) if tw else g.get('mn', '')   # 台服 master 移除已結束的池後，保留原本的官方名稱
            jn = (jp or {}).get('name', '')
            g.pop('mn', None); g.pop('jn', None)
            if mn:
                g['mn'] = mn
            if jn and jn != (mn or g['n']):
                g['jn'] = jn
        new_src = src[:m.start(1)] + json.dumps(gachas, ensure_ascii=False) + src[m.end(1):]
        if new_src != src:
            LIST.write_text(new_src, encoding='utf-8')
            print(f'更新 {LIST.name} 的卡池名稱（正規化＋台服 master 名稱 {sum(1 for g in gachas if g.get("mn"))} 期）')
    body = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    if SRV == 'jp':
        head = '/* 由 tools/build-gacha-pickups.py 產生,勿手改。日服卡池（data/gachas-jp.js）id → PU 卡:[卡id, 角色, 星級(9=生日), 屬性索引, 素材名, 卡名, 技能摘要] */\n'
    else:
        head = '/* 由 tools/build-gacha-pickups.py 產生,勿手改。卡池 id → PU 卡:[卡id, 角色, 星級(9=生日), 屬性索引, 素材名, 卡名, 技能摘要, 台服未實裝?]；tw=1：PU 取自台服 master */\n'
    text = head + f'export const GACHA_PICKUPS={body};\n'
    if OUT.exists() and OUT.read_text(encoding='utf-8') == text:
        print(f'內容無變化,不更新 {OUT.name}（{len(out)} 期）')
        return 0
    OUT.write_text(text, encoding='utf-8')
    print(f'寫入 {OUT.name}:{OUT.stat().st_size // 1024} KB（{len(out)} 期卡池,{sum(len(v["cards"]) for v in out.values())} 張 PU 卡）')
    return 0


if __name__ == '__main__':
    sys.exit(main())
