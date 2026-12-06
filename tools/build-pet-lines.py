#!/usr/bin/env python3
"""Live2D 桌寵（js/pet.js）的台詞：data/pet-lines.js。

來源是台服 master 的 systemLive2ds.json（遊戲首頁點角色時說的話）：每一句有中文台詞、語音檔、動作與表情。
語音在素材站 sound/system_live2d/voice/<語音包>/<語音>.mp3（storage.pjsk.moe 台服、storage.sekai.best 日服都有）。

桌寵用的是舊版（非 v2_）模型配 live2d/motion/v1 的動作檔；2024 年以後的台詞動作名稱改成新版（w-normal03-nod 這種），
v1 動作檔裡找不到，這裡換成 v1 裡同一種動作（點頭、歪頭…）的檔名，找不到就留空（前端改用通用動作）。

每位角色挑：
  · 季節台詞（春夏秋冬各最多 PER_SEASON 句，新的優先）；虛擬歌手沒有季節台詞，用一般服（piapro）的 partvoice，一樣依季節分
  · 自己生日（虛擬歌手是紀念日）當天的台詞
  · 節日台詞（新年、情人節、萬聖節、聖誕節…），記開始～結束日期（月日），每個節日最多 PER_DAY 句

輸出：PET = { c: { 角色id: [[台詞, 語音包(空字串＝voicepack_<id>), 語音, 動作, 表情, 標記]…] } }
標記：sp／su／au／wi 季節、b 生日、dMMDD-MMDD 節日期間（含頭不含尾）。
抓不到就保留舊檔；內容沒變就不寫檔（不依今天日期挑句子，每天重建不會白改）。
"""
import json
import pathlib
import re
import sys
import time
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from tc_source import TC, tc_json  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'pet-lines.js'
MOTION = 'https://storage.sekai.best/sekai-jp-assets/live2d/motion/v1/main/{nn}_{nm}/{nn}{nm}_motion_base/buildmotiondata.asset'
UA = {'user-agent': 'pjsk-center-build/1.0 (+https://project-sekai-center.com)', 'Accept-Encoding': 'identity'}
NAMES = ['', 'ichika', 'saki', 'honami', 'shiho', 'minori', 'haruka', 'airi', 'shizuku', 'kohane', 'an', 'akito', 'touya',
         'tsukasa', 'emu', 'nene', 'rui', 'kanade', 'mafuyu', 'ena', 'mizuki', 'miku', 'rin', 'len', 'luka', 'meiko', 'kaito']
# 生日（虛擬歌手是紀念日），月日
BDAY = ['', '0811', '0509', '1027', '0108', '0414', '1005', '0319', '1206', '0302', '0726', '1112', '0525',
        '0517', '0909', '0720', '0624', '0210', '0127', '0430', '0827', '0831', '1227', '1227', '0130', '1105', '0217']
PER_SEASON, PER_DAY, PER_BDAY = 5, 1, 5
DAY = 86400


def get(url, timeout=120):
    req = urllib.request.Request(url, headers=UA)
    for i in range(3):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception:
            if i == 2:
                raise
            time.sleep(3)


def motion_set(cid):
    nn = '%02d' % cid
    d = json.loads(get(MOTION.format(nn=nn, nm=NAMES[cid])))
    return {x['ClipAssetName'] for x in d.get('Motions') or []}, {x['ClipAssetName'] for x in d.get('Facials') or []}


def jst(ms):
    return time.gmtime(ms / 1000 + 9 * 3600)


def season(ms):
    m = jst(ms + 10 * DAY * 1000).tm_mon   # 季節台詞從季初前一天開放（05-31、08-31…），往後推幾天再看月份
    return 'sp' if m in (3, 4, 5) else 'su' if m in (6, 7, 8) else 'au' if m in (9, 10, 11) else 'wi'


def map_motion(mo, have):
    """新版動作名（w-normal03-nod、w-cute01-glad03）換成 v1 裡同類的動作；本來就有的照用"""
    if not mo or mo in have:
        return mo
    p = mo.split('-')
    if len(p) < 3:
        return ''
    g, style, act = p[0], re.sub(r'\d+', '', p[1]), re.sub(r'\d+$', '', p[2]).rstrip('_')
    for cand in (f'{g}-{style}-{act}01', f'{g}-normal-{act}01', f'{g}-{style}-{act}02'):
        if cand in have:
            return cand
    same = sorted(x for x in have if x.split('-')[-1].rstrip('0123456789r') == act and not re.search(r'armescape|_nb', x))
    return same[0] if same else ''


def main():
    try:
        rows = tc_json(TC + '/systemLive2ds.json')
        sets = {cid: motion_set(cid) for cid in range(1, 27)}
    except Exception as e:
        print('抓不到 systemLive2ds 或動作清單，保留舊檔：', e, file=sys.stderr)
        return 0
    out = {}
    for cid in range(1, 27):
        mv, fc = sets[cid]
        mine = [x for x in rows if x.get('characterId') == cid and x.get('serif') and x.get('voice') and x.get('publishedAt')]
        if cid >= 21:
            mine = [x for x in mine if x.get('unit') == 'piapro']   # 虛擬歌手：一般服那一套
        mine.sort(key=lambda x: (-x['publishedAt'], x.get('id', 0)))
        seen, buckets = set(), {}
        for x in mine:
            text = x['serif'].strip()
            if text in seen:
                continue
            st, en = x['publishedAt'], x.get('closedAt') or 0
            span = (en - st) / 1000 / DAY if en else 999
            md = time.strftime('%m%d', jst(st))
            v = x['voice']
            if span <= 3:
                if md == BDAY[cid]:
                    tag = 'b'
                elif v.startswith('system_holiday') or v.startswith('partvoice'):
                    tag = 'd' + md + '-' + time.strftime('%m%d', jst(en))
                else:
                    continue   # 別人的生日、周年紀念這類只限一天又跟桌寵無關的
            elif span >= 60 and (re.match(r'system_(spring|summer|autumn|winter)_', v) or v.startswith('partvoice')):
                tag = season(st)
            else:
                continue
            cap = PER_BDAY if tag == 'b' else PER_SEASON if len(tag) == 2 else PER_DAY
            b = buckets.setdefault(tag, [])
            if len(b) >= cap:
                continue
            seen.add(text)
            pack = x.get('assetbundleName') or ''
            ex = x.get('expression') or ''
            b.append([text, '' if pack == 'voicepack_%d' % cid else pack, v, map_motion(x.get('motion') or '', mv), ex if ex in fc else '', tag])
        lines = [r for k in sorted(buckets) for r in buckets[k]]
        if len(lines) < 8:
            print(f'角色 {cid} 只有 {len(lines)} 句，資料可能壞了，保留舊檔', file=sys.stderr)
            return 0
        out[str(cid)] = lines
    body = json.dumps({'c': out}, ensure_ascii=False, separators=(',', ':'))
    head = ('/* 由 tools/build-pet-lines.py 產生，勿手改。Live2D 桌寵（js/pet.js）的台詞：台服 systemLive2ds（遊戲首頁點角色說的話）。\n'
            '   PET.c[角色id] = [[台詞, 語音包(空＝voicepack_<id>), 語音, 動作(v1), 表情, 標記(sp/su/au/wi 季節、b 生日、dMMDD-MMDD 節日)]…] */\n')
    text = head + 'export const PET=' + body + ';\n'
    if OUT.exists() and OUT.read_text(encoding='utf-8') == text:
        print('pet-lines.js 沒有變動')
        return 0
    OUT.write_text(text, encoding='utf-8')
    print('寫入', OUT.relative_to(ROOT), '%.1f KB' % (len(text.encode()) / 1024), sum(len(v) for v in out.values()), '句')
    return 0


if __name__ == '__main__':
    sys.exit(main())
