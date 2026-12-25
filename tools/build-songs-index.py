#!/usr/bin/env python3
"""重建 data/songs-index.js：歌曲清單（js/app.js 的 loadSongs 用）的預先整理版。

為什麼：loadSongs 以前每次都即時抓台服＋日服 master 的 musics／musicDifficulties／musicVocals 六個檔
（約 360 KB），手機慢速網路下歌曲頁要等兩三秒才有東西，日曆頁也會觸發同一批下載。
這裡用同一套規則先整理好（壓縮後約 30 KB）：網站先用它立刻畫出清單，
進歌曲頁之後瀏覽器閒下來，再照舊即時抓一次 master，有新歌就換上（不會因為每日建置而落後）。

規則與 js/app.js 的 loadSongs 完全一樣（改一邊要改另一邊）：
  台服 master 為主（tools/tc_source.py：Haruki 為主、缺檔退回 Sekai-World），
  日服 master（Sekai-World sekai-master-db-diff）補台服還沒實裝的曲目，標 jp:1。
  units：各版本演唱角色所屬團體（依 musicVocals 出現順序、去重；愚人節版、演唱會版不算），
    官方標籤（musicTags）是 vocaloid 而沒有 vs 的補上 vs（原唱是六位虛擬歌手以外的歌手，例：トキヲ・ファンカ）；
  lv／nt：各難度的等級與 Notes 數；abnV＝虛擬歌手版（original_song 也算）、abnS＝SEKAI 版、abn＝abnV||abnS||任一版本。
jpp：台服曲在日服的上線時間（日服 musics.publishedAt；日服沒有這首就不放）。日服模式的「最新加入」照這個排，跟首頁日服新曲區同一個來源。
jpa：台服曲在日服的 APPEND 等級（日服 musicDifficulties；沒有 APPEND 就不放）：歌曲詳情的「各伺服器收錄」比對兩服的 APPEND。
jpn：日服 APPEND 的音符數，只在台服還沒有 APPEND 時放：單曲評分計算（js/pg-ratecalc.js）帶入總音符數用。
輸出：export const SONGS = [{ id, title, composer, published, units, lv, nt, abn, abnV, abnS, jkt, jp?, jpp?, jpa?, jpn? }]、export const BUILT
內容沒變就不寫檔。重跑：python3 tools/build-songs-index.py && python3 tools/stamp-assets.py
"""
import datetime
import json
import pathlib
import sys
import urllib.request

from tc_source import TC, tc_json

JDB = 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main'
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'songs-index.js'
ATTR = ROOT / 'data' / 'song-attr.js'
DIFFS = ['easy', 'normal', 'hard', 'expert', 'master', 'append']
UA = {'user-agent': 'pjsk-center-build/1.0 (+https://project-sekai-center.com)'}


def jp_json(name):
    req = urllib.request.Request(JDB + '/' + name, headers=UA)
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.loads(r.read())


def cu(c):
    return 'ln' if c <= 4 else 'mmj' if c <= 8 else 'vbs' if c <= 12 else 'wxs' if c <= 16 else 'n25' if c <= 20 else 'vs'


UNIT_SKIP = {'april_fool_2022', 'streaming_live'}   # 只在這兩種版本出現的團體不算（伴奏版要算：有 12 首的 VS 只來自伴奏版）


def build(mlist, dlist, vlist, jp, tags):
    """跟 loadSongs 裡的 build() 一行對一行"""
    lv, nt = {}, {}
    for d in dlist:
        lv.setdefault(d['musicId'], {})[d['musicDifficulty']] = d.get('playLevel')
        nt.setdefault(d['musicId'], {})[d['musicDifficulty']] = d.get('totalNoteCount')
    um, vV, vS, vAny = {}, {}, {}, {}
    for v in vlist:
        u = um.setdefault(v['musicId'], [])
        for c in (v.get('characters') or []) if v.get('musicVocalType') not in UNIT_SKIP else []:
            cid = c.get('characterId')
            # 只有遊戲角色算團體；outside_character（原唱者等）的編號跟角色編號是兩套，以前 9 號原唱被當成心羽 → 誤標 VBS
            if c.get('characterType', 'game_character') != 'game_character':
                continue
            if cid and cu(cid) not in u:
                u.append(cu(cid))
        abn = v.get('assetbundleName')
        if not abn:
            continue
        vAny.setdefault(v['musicId'], abn)
        t = v.get('musicVocalType')
        if t in ('virtual_singer', 'original_song') and v['musicId'] not in vV:
            vV[v['musicId']] = abn
        if t == 'sekai' and v['musicId'] not in vS:
            vS[v['musicId']] = abn
    for t in tags:
        if t.get('musicTag') == 'vocaloid' and 'vs' not in um.setdefault(t['musicId'], []):
            um[t['musicId']].append('vs')
    out = []
    for x in mlist:
        i = x['id']
        abnV, abnS = vV.get(i, ''), vS.get(i, '')
        rec = {'id': i, 'title': x.get('title') or '', 'composer': x.get('composer') or x.get('arranger') or '',
               'published': x.get('publishedAt') or 0, 'units': um.get(i, []),
               'lv': lv.get(i, {}), 'nt': nt.get(i, {}), 'abn': abnV or abnS or vAny.get(i, ''),
               'abnV': abnV, 'abnS': abnS, 'jkt': x.get('assetbundleName') or ''}
        if jp:
            rec['jp'] = 1
        out.append(rec)
    return out


def tw_json(name):
    """loadSongs 的 tdbJson(...).catch(() => [])：抓不到就當空的"""
    try:
        d = tc_json(TC + '/' + name)
        return d if isinstance(d, list) else []
    except Exception as e:
        print(f'台服 {name} 抓取失敗：{e}', file=sys.stderr)
        return []


def compact(songs):
    """縮成陣列（主要省掉重複的鍵名）；lv／nt 依 DIFFS 排、沒有的難度記 null。
    難度出現順序跟 DIFFS 不一樣的歌（理論上沒有）就原樣保留物件，展開結果才會一模一樣。"""
    rows = []
    for s in songs:
        def arr(o):
            if list(o) != [k for k in DIFFS if k in o]:
                return o
            a = [o.get(k) if k in o else None for k in DIFFS]
            while a and a[-1] is None and DIFFS[len(a) - 1] not in o:
                a.pop()
            return a
        dflt = 'jacket_s_%03d' % s['id']
        anyabn = s['abn'] if not (s['abnV'] or s['abnS']) else ''
        row = [s['id'], s['title'], s['composer'], s['published'], ','.join(s['units']), arr(s['lv']), arr(s['nt']),
               s['abnV'], s['abnS'], anyabn, '' if s['jkt'] == dflt else (s['jkt'] or None), 1 if s.get('jp') else 0]
        if s.get('jpp') or s.get('jpa'):
            row.append(s['jpp'] // 3600000 if s.get('jpp') else 0)   # 日服上線時間（小時，省位元組；前端乘回毫秒）
        if s.get('jpa'):
            row.append(s['jpa'])   # 日服 APPEND 等級（台服曲才放；台服 APPEND 常比日服晚實裝）
        if s.get('jpn'):
            row.append(s['jpn'])
        rows.append(row)
    return rows


RC_KIND = {'music_shop': 's', 'present_receive': 'g', 'unit_story': 't'}
SKIP_VOCAL = {'april_fool_2022', 'instrumental', 'streaming_live'}


def attr_of(m, vocals, cats, rc):
    """歌曲頁篩選用的屬性字串：MV 種類（位元 1＝3D、2＝2D、4＝原曲 MV、8＝靜態圖，十六進位一碼）＋書き下ろし（1／0）
    ＋解鎖方式（i 一開始就有、s 唱片行交換、g 領取禮物（活動獎勵等）、t 看主線劇情、x 無法取得、o 其他）＋演唱角色（角色編號 1–26 → a–z，去重排序）。"""
    cs = {(c.get('musicCategoryName') if isinstance(c, dict) else c) for c in (cats or [])}
    mv = (1 if 'mv' in cs else 0) | (2 if 'mv_2d' in cs else 0) | (4 if 'original' in cs else 0) | (8 if 'image' in cs else 0)
    rid = m.get('releaseConditionId')
    r = rc.get(rid) or {}
    kind = 'i' if rid == 1 else RC_KIND.get(r.get('releaseConditionType'), 'x' if r.get('releaseConditionType') == 'none' else 'o')
    ch = set()
    for v in vocals:
        if v.get('musicVocalType') in SKIP_VOCAL:
            continue
        for c in v.get('characters') or []:
            cid = c.get('characterId')
            if c.get('characterType', 'game_character') == 'game_character' and cid and 1 <= cid <= 26:
                ch.add(cid)
    return '%x' % mv + ('1' if m.get('isNewlyWrittenMusic') else '0') + kind + ''.join(chr(96 + c) for c in sorted(ch))


def write_attr(ms, mv, jms, jmv):
    """data/song-attr.js：歌曲頁的 MV／原創／解鎖方式／演唱角色篩選與歌曲詳情的「類別」「解鎖方式」用（台服為主、日服補台服未實裝曲）"""
    rc = {r['id']: r for r in tw_json('releaseConditions.json')}
    try:
        jrc = {r['id']: r for r in jp_json('releaseConditions.json')}
        jcat = {}
        for row in jp_json('musicCategories.json'):
            jcat.setdefault(row.get('musicId'), []).append(row.get('musicCategoryName'))
    except Exception as e:
        print(f'日服解鎖條件／分類抓取失敗：{e}', file=sys.stderr)
        jrc, jcat = {}, {}
    if not rc:
        print('台服解鎖條件表是空的，不更新 song-attr.js', file=sys.stderr)
        return
    vt, vj = {}, {}
    for v in mv:
        vt.setdefault(v['musicId'], []).append(v)
    for v in jmv:
        vj.setdefault(v['musicId'], []).append(v)
    out = {}
    for m in ms:
        out[m['id']] = attr_of(m, vt.get(m['id']) or vj.get(m['id']) or [], m.get('categories'), rc)
    for m in jms:
        if m['id'] not in out:
            out[m['id']] = attr_of(m, vj.get(m['id']) or [], m.get('categories') or jcat.get(m['id']), jrc)
    body = json.dumps({str(k): out[k] for k in sorted(out)}, ensure_ascii=False, separators=(',', ':'))
    js = ('/* 由 tools/build-songs-index.py 產生，勿手改。歌曲頁篩選（MV、原創／既有曲、解鎖方式、演唱角色）與歌曲詳情用。\n'
          '   SONG_ATTR[id] = 第 1 碼 MV 種類（十六進位位元：1＝3D、2＝2D、4＝原曲 MV、8＝靜態圖）、第 2 碼書き下ろし（1／0）、\n'
          '   第 3 碼解鎖方式（i 一開始就有、s 唱片行交換、g 領取禮物、t 看主線劇情、x 無法取得、o 其他）、其後為演唱角色（1–26 → a–z） */\n'
          f'export const SONG_ATTR = {body};\n')
    if ATTR.is_file() and ATTR.read_text(encoding='utf-8') == js:
        print(f'data/song-attr.js 已是最新（{len(out)} 首）')
        return
    ATTR.write_text(js, encoding='utf-8')
    print(f'寫出 data/song-attr.js：{len(out)} 首，{ATTR.stat().st_size // 1024} KB')


def main():
    ms, md, mv, mt = tw_json('musics.json'), tw_json('musicDifficulties.json'), tw_json('musicVocals.json'), tw_json('musicTags.json')
    try:
        jms, jmd, jmv, jmt = jp_json('musics.json'), jp_json('musicDifficulties.json'), jp_json('musicVocals.json'), jp_json('musicTags.json')
    except Exception as e:
        print(f'日服 master 抓取失敗，不更新：{e}', file=sys.stderr)
        return 0
    if len(ms) < 300 or len(jms) < 300:
        print(f'曲目數不對（台服 {len(ms)}、日服 {len(jms)}），不更新', file=sys.stderr)
        return 0
    # 難度表／演唱版本表抓不到時 tw_json 回空陣列：以前只驗曲目數，照寫會讓台服每首歌的等級、Notes 數、團體與音源名整批變空
    if not all((md, mv, mt, jmd, jmv, jmt)):
        print(f'難度、演唱版本或標籤表是空的（台服 {len(md)}／{len(mv)}／{len(mt)}、日服 {len(jmd)}／{len(jmv)}／{len(jmt)}），不更新', file=sys.stderr)
        return 0
    tw = build(ms, md, mv, 0, mt)
    jpub = {x['id']: x.get('publishedAt') or 0 for x in jms}
    jan = {d['musicId']: d.get('totalNoteCount') for d in jmd if d.get('musicDifficulty') == 'append' and d.get('playLevel')}
    japp = {d['musicId']: d.get('playLevel') for d in jmd if d.get('musicDifficulty') == 'append' and d.get('playLevel')}
    for x in tw:
        if jpub.get(x['id']):
            x['jpp'] = jpub[x['id']]
        if japp.get(x['id']):
            x['jpa'] = japp[x['id']]
        if jan.get(x['id']) and not x['nt'].get('append'):
            x['jpn'] = jan[x['id']]
    have = {x['id'] for x in tw}
    songs = tw + build([x for x in jms if x['id'] not in have], jmd, jmv, 1, jmt)
    rows = compact(songs)
    write_attr(ms, mv, jms, jmv)
    body = ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows)
    js = ('/* 由 tools/build-songs-index.py 產生，勿手改。歌曲清單的預先整理版（規則同 js/app.js 的 loadSongs）：\n'
          '   台服 master 為主、日服補台服未實裝曲（jp:1）。網站先用這份畫清單，進歌曲頁閒下來再即時抓 master 對一次。 */\n'
          f"const D = {json.dumps(DIFFS)};\n"
          'const L = a => Array.isArray(a) ? a.reduce((o, v, i) => { if (v !== null) o[D[i]] = v; return o; }, {}) : a;\n'
          f'const R = [\n{body}\n];\n'
          "export const SONGS = R.map(r => { const o = { id: r[0], title: r[1], composer: r[2], published: r[3], units: r[4] ? r[4].split(',') : [],\n"
          "  lv: L(r[5]), nt: L(r[6]), abn: r[7] || r[8] || r[9], abnV: r[7], abnS: r[8], jkt: r[10] === null ? '' : (r[10] || 'jacket_s_' + String(r[0]).padStart(3, '0')) };\n"
          '  if (r[11]) o.jp = 1; if (r[12]) o.jpp = r[12] * 3600000; if (r[13]) o.jpa = r[13]; if (r[14]) o.jpn = r[14]; return o; });\n')
    old = OUT.read_text(encoding='utf-8') if OUT.is_file() else ''
    strip = lambda t: '\n'.join(l for l in t.split('\n') if not l.startswith('export const BUILT'))
    if strip(old) == js.rstrip('\n') + '\n' or strip(old) == js:
        print(f'data/songs-index.js 已是最新（{len(songs)} 首）')
        return 0
    built = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')
    OUT.write_text(js + f"export const BUILT = '{built}';\n", encoding='utf-8')
    print(f'寫出 data/songs-index.js：{len(songs)} 首（台服 {len(tw)}、日服限定 {len(songs) - len(tw)}），{OUT.stat().st_size // 1024} KB')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
