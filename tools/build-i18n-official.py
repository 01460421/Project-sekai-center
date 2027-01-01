#!/usr/bin/env python3
"""產生 tools/i18n/names-net.json：要上網抓 master 才對得起來的名稱對照（素材、卡池），給英文與日文介面用。

  素材（materials、mysekaiMaterials）  台服名 → 英文服官方名（en）／日服名（ja）。
      英文服 master 還沒有的（台服獨有、或英文服還沒上的）：同一組名稱裡有別的角色已有官方英文名時，照同一個句型換角色名
      （「志步的慶典之花」照「穗波的慶典之花 → Honami's Celebration Flower」），其餘用下面 EN_HAND 手寫的。
      素材名是「物品名」不是作品名，英文介面直接用官方英文（Cute Charm、Wish Piece）；這一類蓋過 en.json 的人手翻譯，
      以前人手翻的「Cute Piece／Pure shard」大小寫與用詞不一致。
  英文服官方名  活動、卡名、曲名、卡池（台服名與日服原名都對）→ 英文服（Global）master 同一個 id 的名稱，英文介面用（fill）。
      英文服還沒有的維持日服原名（names.json）；英文服的名稱裡有漢字的不收（那是沒翻的日文）。
  卡池名  台服名（data/sekai-data.js 的 GACHAS：畫面顯示的官方名 mn 與表上原名 n；以及台服 master gachas.json）→ 日服原名（兩服卡池 id 共用）。
      英文與日文介面都用日服原名（站上活動名、卡名的慣例，見 tools/build-i18n-names.py）；台服比日服晚一年，
      名稱裡的年份（[2026新春]、HAPPY BIRTHDAY 2026）換成台服的年份，不然台服 2026 的池會寫成 2025。
      人手寫的翻譯優先（不蓋 en.json／ja.json）。

輸出：{"over": {"en": {...}, "ja": {...}}, "fill": {"en": {...}, "ja": {...}}}
  over 蓋過人手翻譯，fill 只補人手翻譯沒有的；tools/build-i18n.py 併進兩個語言檔。
任一來源抓不到就整個不寫（保留上一版），不會因為網路問題把對照弄丟。

用法：python3 tools/build-i18n-official.py   之後再跑 python3 tools/build-i18n.py
"""
import json
import pathlib
import re
import sys
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from tc_source import TC, tc_json  # noqa: E402
from jp_master import get_jp  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'tools' / 'i18n' / 'names-net.json'
EDB = 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-en-diff/main'
HAN = re.compile(r'[㐀-鿿]')
YEAR = re.compile(r'20\d\d')
# 台服 master 自己混進的簡體字：網站讀進來就換成正體（js/app.js 的 TC_FIX），鍵也要用換過的
TC_FIX = [('回响点数', '回響點數'), ('欢迎回来', '歡迎回來'), ('成员自选', '成員自選')]


def tcfix(t):
    for a, b in TC_FIX:
        t = t.replace(a, b)
    return t

# 英文服沒有、也套不到句型的素材：手寫（照官方同類物品的用詞）
EN_HAND = {
    '珍愛氣球': 'Fave Balloon',
    '福運紙籤': 'Fortune Paper Slip', '財運紙籤': 'Wealth Paper Slip',
    '福運靈籤': 'Fortune Charm Slip', '福運靈籤（大）': 'Fortune Charm Slip (L)', '福運靈籤（特）': 'Fortune Charm Slip (XL)', '福運靈籤（極）': 'Fortune Charm Slip (Max)',
    '財運靈籤': 'Wealth Charm Slip', '財運靈籤（大）': 'Wealth Charm Slip (L)', '財運靈籤（特）': 'Wealth Charm Slip (XL)', '財運靈籤（極）': 'Wealth Charm Slip (Max)',
    '白金票券': 'Platinum Ticket', '太空零件': 'Space Component',
    '七彩通行證～BASIC～交換券': 'Colorful Pass ~BASIC~ Voucher', '七彩通行證～PRECIOUS～交換券': 'Colorful Pass ~PRECIOUS~ Voucher',
    '高階任務通行證交換券': 'Premium Mission Pass Voucher', '高階任務通行證交換券（進階版）': 'Premium Mission Pass Voucher (Advanced)',
    '高階任務通行證交換券（升級包）': 'Premium Mission Pass Voucher (Upgrade)', '我的「世界」任務通行證交換券': 'MySekai Mission Pass Voucher',
    '通行證組合包交換券': 'Pass Bundle Voucher', '世界通行證交換券': 'SEKAI Pass Voucher',
    '回響點數': 'Echo Points', '派對徽章': 'Party Badge', '應援徽章': 'Cheer Badge',
    '[劇場版]交換幣': '[Movie] Exchange Coin', '「摩爾加納像」設計圖的兌換券': 'Morgana Figure Blueprint Voucher',
    '新手限定選擇券': 'Beginner Select Voucher',
}
# 日服 master 沒有的台服獨有素材：日文介面手寫（照日服同類物品的叫法）
JA_HAND = {
    '七彩通行證～BASIC～交換券': 'カラフルパス～BASIC～交換券', '七彩通行證～PRECIOUS～交換券': 'カラフルパス～PRECIOUS～交換券',
    '高階任務通行證交換券': 'プレミアムミッションパス交換券', '高階任務通行證交換券（進階版）': 'プレミアムミッションパス交換券（アドバンス）',
    '高階任務通行證交換券（升級包）': 'プレミアムミッションパス交換券（アップグレード）', '我的「世界」任務通行證交換券': 'マイセカイミッションパス交換券',
    '通行證組合包交換券': 'パスセット交換券', '世界通行證交換券': 'セカイパス交換券', '回響點數': 'エコーポイント',
    '派對徽章': 'パーティーバッジ', '應援徽章': '応援バッジ', '[劇場版]交換幣': '[劇場版]交換コイン', '「摩爾加納像」設計圖的兌換券': '「モルガナ像」設計図の引換券',
}
EN_HAND_RE = [   # 帶括號的一族：顏色、角色名照對照換
    (re.compile(r'^慶典露水（(.+)）$'), lambda m, c: (COLOR.get(m.group(1)) and COLOR[m.group(1)] + ' Festivity Dewdrops')),
    (re.compile(r'^(高雅|皇家)珍愛氣球（(.+)）$'), lambda m, c: c.get(m.group(2)) and ({'高雅': 'Noble', '皇家': 'Royal'}[m.group(1)] + ' Fave Balloon (' + c[m.group(2)] + ')')),
    (re.compile(r'^訪談協助邀請'), lambda m, c: 'Interview Request (sent only to players who agreed in the February survey)'),
    (re.compile(r'^「連線LIVE (.+)」連線LIVE ver\. Vocal兌換卡$'), lambda m, c: None if HAN.search(m.group(1)) else '“Connect Live ' + m.group(1) + '” Connect Live ver. Vocal Voucher'),
]
COLOR = {'黃綠色': 'Yellow Green', '杏黃色': 'Apricot', '甜美粉': 'Lovely Pink', '櫻桃紅': 'Cerise', '紫康乃馨': 'Farida', '紫藤色': 'Wisteria', '駝色': 'Camel',
         '橙色': 'Orange', '黃色': 'Yellow', '粉色': 'Pink', '藍色': 'Blue', '紅色': 'Red', '綠色': 'Green', '紫色': 'Purple'}


def get(url):
    req = urllib.request.Request(url, headers={'user-agent': 'pjsk-center-build/1.0'})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.load(r)


def const(name, var):
    s = (ROOT / 'data' / name).read_text(encoding='utf-8')
    m = re.search(r'export const ' + var + r'\s*=', s)
    return json.JSONDecoder().raw_decode(s[m.end():].lstrip())[0]


def materials(over, chars):
    """台服素材 → 英文官方名／日服名；回傳 (官方英文數, 句型套用數, 手寫數, 沒有英文名的清單)"""
    n_off = n_pat = n_hand = 0
    miss = []
    for f in ('materials', 'mysekaiMaterials'):
        tw = tc_json(TC + '/' + f + '.json')
        jp = {x['id']: x.get('name') for x in get_jp(f + '.json')}
        en = {x['id']: x.get('name') for x in get(EDB + '/' + f + '.json')}
        # 句型：官方英文名裡有角色名的，記下「台服句型 → 英文句型」
        pat = {}
        for x in tw:
            t, e = (x.get('name') or '').strip(), (en.get(x['id']) or '').strip()
            if not t or not e:
                continue
            for zc, ec in chars.items():
                if zc in t and re.search(r'\b' + re.escape(ec) + r'\b', e):
                    pat.setdefault(t.replace(zc, '{c}'), e.replace(ec, '{c}'))
                    break
        for x in tw:
            t = tcfix((x.get('name') or '').strip())
            if not t or not HAN.search(t):
                continue
            j = (jp.get(x['id']) or '').strip()
            if not j:
                j = JA_HAND.get(t, '')
            if j and j != t:
                over['ja'][t] = j
            e = re.sub(r'^JP\s+', '', (en.get(x['id']) or '').strip())   # 英文服把日服專屬的票券標成「JP 3.5Y Ticket」：台服站上不用這個前綴
            if e:
                n_off += 1
            else:
                for zc, ec in sorted(chars.items(), key=lambda kv: -len(kv[0])):
                    if zc in t and t.replace(zc, '{c}', 1) in pat:
                        e = pat[t.replace(zc, '{c}', 1)].replace('{c}', ec)
                        n_pat += 1
                        break
            if not e:
                e = EN_HAND.get(t) or ''
                if not e:
                    for rx, fn in EN_HAND_RE:
                        m = rx.match(t)
                        if m:
                            e = fn(m, chars) or ''
                            break
                if e:
                    n_hand += 1
            if e:
                over['en'][t] = e
            else:
                miss.append(t)
    return n_off, n_pat, n_hand, miss


def gachas(fill):
    """台服卡池名 → 日服原名（年份換成台服的）"""
    jp = {x['id']: (x.get('name') or '').strip() for x in get_jp('gachas.json')}
    tw = {}
    for g in const('sekai-data.js', 'GACHAS'):
        if str(g.get('id', '')).isdigit():
            tw.setdefault(int(g['id']), set()).update(x.strip() for x in (g.get('mn'), g.get('n')) if x)
    for g in tc_json(TC + '/gachas.json'):
        tw.setdefault(g['id'], set()).add(tcfix((g.get('name') or '').strip()))
    seen, n = {}, 0
    for i, names in tw.items():
        j = jp.get(i)
        if not j:
            continue
        for t in names:
            if len(t) < 2 or not HAN.search(t) or t == j:
                continue
            yt, yj = YEAR.findall(t), YEAR.findall(j)
            v = YEAR.sub(yt[0], j) if len(yt) == 1 and len(set(yj)) == 1 else j
            if t in seen and seen[t] != v:
                seen[t] = None          # 同一個台服名對到兩個日服名（常駐池年年同名）：不收
                continue
            seen[t] = v
    for t, v in seen.items():
        if v:
            fill['ja'][t] = v
            fill['en'][t] = v
            n += 1
    return n


def en_titles(fill):
    """英文介面用英文服（Global）的官方名稱：活動、卡名（prefix）、曲名、卡池。
    兩服 id 共用，所以台服名與日服原名都對到英文服同一個 id 的名稱；英文服還沒有的（英文服也比日服晚）維持日服原名（names.json）。
    放在 fill：人手寫的翻譯優先，但排在 names.json 的日服原名前面。回傳 {類別: 筆數}"""
    n = {}
    for f, key in (('events', 'name'), ('cards', 'prefix'), ('musics', 'title'), ('gachas', 'name')):
        en = {x['id']: (x.get(key) or '').strip() for x in get(EDB + '/' + f + '.json')}
        srcs = [tc_json(TC + '/' + f + '.json'), get_jp(f + '.json')]
        if f == 'gachas':   # 已結束的池不在台服 master 裡：畫面顯示的 mn（與表上原名 n）從站上資料補
            srcs.append([{'id': int(g['id']), key: g[k]} for g in const('sekai-data.js', 'GACHAS') for k in ('mn', 'n')
                         if str(g.get('id', '')).isdigit() and g.get(k)])
        c = 0
        for rows in srcs:
            for x in rows:
                t, e = tcfix((x.get(key) or '').strip()), en.get(x['id'])
                if not e or len(t) < 2 or not HAN.search(t) or t == e or HAN.search(e):
                    continue
                if f == 'gachas':
                    e = re.sub(r'^(\[?)JP\s+', r'\1', e)   # 英文服把照日服週年的池標成「JP 4.5 Year …」：跟素材一樣不用這個前綴
                    yt, ye = YEAR.findall(t), YEAR.findall(e)
                    if len(yt) == 1 and len(set(ye)) == 1:
                        e = YEAR.sub(yt[0], e)     # 台服晚一年：名稱裡的年份換成台服的
                if t in fill['en'] and fill['en'][t] != e and f != 'gachas':
                    continue
                fill['en'][t] = e
                c += 1
        n[f] = c
    return n


def main():
    over, fill = {'en': {}, 'ja': {}}, {'en': {}, 'ja': {}}
    try:
        twc = tc_json(TC + '/gameCharacters.json')
        enc = {x['id']: x for x in get(EDB + '/gameCharacters.json')}
        chars = {}
        for x in twc:
            e = enc.get(x['id'])
            if not e:
                continue
            chars[x['givenName']] = e['givenName']
            if x.get('firstName'):
                chars[x['firstName'] + x['givenName']] = e['givenName']   # 「初音未來的慶典之花」「皇家珍愛氣球（巡音流歌）」寫全名
        a = materials(over, chars)
        b = gachas(fill)
        en_n = en_titles(fill)
    except Exception as e:
        print(f'抓取失敗（{e}），names-net.json 維持上一版')
        return 0
    if a[0] < 150 or b < 50:
        print(f'對到的太少（素材官方英文 {a[0]}、卡池 {b}），資料不對，不覆寫')
        return 0
    text = json.dumps({'over': over, 'fill': fill}, ensure_ascii=False, indent=0, sort_keys=True)
    if OUT.exists() and OUT.read_text(encoding='utf-8') == text:
        print('names-net.json 沒有變化')
    else:
        OUT.write_text(text, encoding='utf-8')
        print(f'寫出 {OUT.name}：素材英文名 官方 {a[0]}、照句型 {a[1]}、手寫 {a[2]}；卡池日服名 {b}；英文服官方名 {en_n}')
    if a[3]:
        print('還沒有英文名的素材（補進 EN_HAND）：' + '、'.join(a[3]))
    return 0


if __name__ == '__main__':
    sys.exit(main())
