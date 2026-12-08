#!/usr/bin/env python3
"""卡池詳情用的 PU 卡資料。

data/sekai-data.js 的 GACHAS（台服預測卡池列表）每一期用 id 對到 master 的 gacha（台服 master 有就用台服、
沒有就日服——未來卡池只有日服有），取 gachaPickups 的卡：卡名（台服有這張卡就用台服卡名）、角色、星級、屬性、
素材名、滿等技能摘要，台服還沒有的卡另外標。輸出 data/gacha-pickups.js，App 的卡池詳情直接用，
不必再像經典版那樣在瀏覽器抓 34 MB 的日服 cards.json。內容沒變就不寫檔。

MASTER_SRV=jp 時改照 data/gachas-jp.js（tools/build-gachas-jp.py 產生的日服卡池列表）的 id，全部吃日服 master，
輸出 data/gacha-pickups-jp.js（形狀相同；卡名是日文，沒有「台服未實裝」那一欄）。

    python3 tools/build-gacha-pickups.py
    python3 tools/build-gachas-jp.py && MASTER_SRV=jp python3 tools/build-gacha-pickups.py    # 日服版
    python3 tools/stamp-assets.py
"""
import datetime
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
    g_by = {g['id']: g for g in jp_g}; g_by.update({g['id']: g for g in tw_g})
    tw_by0 = {g['id']: g for g in tw_g}
    c_tw = {c['id']: c for c in tw_c}; c_jp = {c['id']: c for c in jp_c}
    s_by = {s['id']: s for s in jp_s}; s_by.update({s['id']: s for s in tw_s})
    out = {}
    for g in gachas:
        gid = str(g.get('id', ''))
        if not gid.isdigit():
            continue
        mg = g_by.get(int(gid))
        if not mg:
            continue
        ids = [p['cardId'] for p in mg.get('gachaPickups', [])]
        if not ids:   # 沒標 pickup 的池（常駐、新手）：取 ★4／生日卡前 8 張
            ids = [d['cardId'] for d in mg.get('gachaDetails', [])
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
        out[gid] = {'n': zh_name(mg.get('name', '')) if SRV != 'jp' and mg is tw_by0.get(int(gid)) else mg.get('name', ''), 'cards': cards}
    if SRV != 'jp':
        # 台服列表的卡池名：人工整理表（n）先正規化；台服 master 有這期就把官方名稱記在 mn（前端拿它當主名稱），
        # 日服 master 的原名記在 jn（當副標，跟主名稱一樣就不記）。只動 GACHAS 這一段，DOLLS 等其他資料不碰。
        tw_by = {g['id']: g for g in tw_g}
        jp_by = {g['id']: g for g in jp_g}
        for g in gachas:
            g['n'] = zh_name(g.get('n', ''))
            gid = str(g.get('id', ''))
            tw, jp = (tw_by.get(int(gid)), jp_by.get(int(gid))) if gid.isdigit() else (None, None)
            if tw and not same_day(g.get('s'), tw.get('startAt')):
                tw = jp = None   # 表上的 id 填錯（例如 2026 新春那列填了 2027 新春的 878）：日期對不上就不套名稱
            mn = zh_name(tw.get('name', '')) if tw else ''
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
        head = '/* 由 tools/build-gacha-pickups.py 產生,勿手改。卡池 id → PU 卡:[卡id, 角色, 星級(9=生日), 屬性索引, 素材名, 卡名, 技能摘要, 台服未實裝?] */\n'
    text = head + f'export const GACHA_PICKUPS={body};\n'
    if OUT.exists() and OUT.read_text(encoding='utf-8') == text:
        print(f'內容無變化,不更新 {OUT.name}（{len(out)} 期）')
        return 0
    OUT.write_text(text, encoding='utf-8')
    print(f'寫入 {OUT.name}:{OUT.stat().st_size // 1024} KB（{len(out)} 期卡池,{sum(len(v["cards"]) for v in out.values())} 張 PU 卡）')
    return 0


if __name__ == '__main__':
    sys.exit(main())
