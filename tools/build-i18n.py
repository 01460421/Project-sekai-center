#!/usr/bin/env python3
"""把介面翻譯（tools/i18n/en.json、tools/i18n/ja.json：{繁中原文: 譯文}）編成網站載入用的 data/i18n-en.js、data/i18n-ja.js。
簡中（tools/i18n/zh-hans.json，由 tools/build-zh-hans.mjs 產生）只把跟執行時 OpenCC 自動轉換不同的條目編進 data/i18n-zh-hans.js。

鍵是原文（去掉前後空白）的 FNV-1a 32 位雜湊（以 UTF-16 碼元計算，跟 js/i18n.js 的 hashKey 一致），轉 36 進位：
六千多條原文本身就有幾百 KB，雜湊之後檔案只剩譯文；只有切到英文或日文的人才會下載。
原文裡的 {0}、{1}… 是執行時才填的數字，js/i18n.js 會先把畫面上的數字換成 {n} 再查一次。

用法：
    python3 tools/build-i18n.py            # 重建兩個語言檔
    python3 tools/build-i18n.py --missing  # 列出網站上有、詞典還沒有的字串（加新功能後補翻譯用）
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'tools' / 'i18n'
HAN = re.compile(r'[\u3400-\u9fff]')
PH = re.compile(r'\{\d+\}')
LIT = re.compile(r'\d|\u300c|\u300e')
TOK = re.compile(r'\{(\d+)\}|\u300c([^\u300c\u300d]*)\u300d|\u300e([^\u300e\u300f]*)\u300f|\d+(?:[.,:/]\d+)*')   # \u8ddf js/i18n.js look() \u7684\u63db\u6cd5\u540c\u4e00\u5957\uff08\u5148\u8a8d {n}\uff0c\u518d\u8a8d\u300c\u300d\u8207\u6578\u5b57\uff09


def fnv(s):
    h = 0x811c9dc5
    b = s.encode('utf-16-le')
    for i in range(0, len(b), 2):
        h ^= b[i] | (b[i + 1] << 8)
        h = (h * 0x01000193) & 0xffffffff
    return h


def b36(n):
    d = '0123456789abcdefghijklmnopqrstuvwxyz'
    out = ''
    while True:
        n, r = divmod(n, 36)
        out = d[r] + out
        if not n:
            return out


def build(lang):
    src = json.loads((SRC / f'{lang}.json').read_text(encoding='utf-8'))
    out, seen = {}, {}
    for zh, tr in src.items():
        k = zh.strip()
        if not k or not tr or not str(tr).strip():
            continue
        key = b36(fnv(k))
        if key in seen and seen[key] != k:
            raise SystemExit(f'雜湊碰撞：{seen[key]!r} 與 {k!r}，請改寫其中一條')
        seen[key] = k
        out[key] = str(tr).strip()
    # 句型鍵裡混著寫死的數字或「」（「{0} 抽：至少中 1 張 {1}%」）：執行時 js/i18n.js 會把畫面上「每一個」數字與「」都換成 {n}
    # （300 抽：至少中 1 張 70.0% → {0} 抽：至少中 {1} 張 {2}%），這種鍵永遠對不上。另外收一條照執行時規則重新編號的版本，
    # 譯文裡的 {n} 跟著改號，寫死的數字在譯文裡照原樣留著（它在原文裡本來就是那個數字）
    for zh, tr in src.items():
        k = zh.strip()
        if not k or not tr or not str(tr).strip() or not PH.search(k) or not LIT.search(PH.sub('', k)):
            continue
        n, remap = [0], {}
        def sub(m):
            i = n[0]; n[0] += 1
            if m.group(1) is not None:
                remap[m.group(1)] = str(i)
                return '{%d}' % i
            q = m.group(2) if m.group(2) is not None else m.group(3)
            if q is not None:
                inner = re.fullmatch(r'\{(\d+)\}', q)
                if inner:
                    remap[inner.group(1)] = str(i)
                return ('「{%d}」' if m.group(2) is not None else '『{%d}』') % i
            return '{%d}' % i
        k2 = TOK.sub(sub, k)
        if k2 == k or k2 in src:
            continue
        key = b36(fnv(k2))
        if key in seen:
            continue
        seen[key] = k2
        out[key] = re.sub(r'\{(\d+)\}', lambda m: '{' + remap.get(m.group(1), m.group(1)) + '}', str(tr).strip())
    # 要上網抓 master 才對得起來的名稱（tools/build-i18n-official.py）：素材的官方英文名／日服名蓋過人手翻譯（over），
    # 卡池的日服原名只補人手翻譯沒有的（fill）
    net = SRC / 'names-net.json'
    if net.exists():
        nd = json.loads(net.read_text(encoding='utf-8'))
        for zh, tr in nd.get('over', {}).get(lang, {}).items():
            k = zh.strip()
            if not k or not tr:
                continue
            key = b36(fnv(k))
            if key in seen and seen[key] != k:
                continue
            seen[key] = k
            out[key] = tr.strip()
        for zh, tr in nd.get('fill', {}).get(lang, {}).items():
            k = zh.strip()
            if not k or not tr or k in src:
                continue
            key = b36(fnv(k))
            if key in seen:
                continue
            seen[key] = k
            out[key] = tr.strip()
    # 遊戲內容名稱（卡、活動、家具）：台服名 → 日服原名，由 tools/build-i18n-names.py 產生。
    # 人手寫的翻譯優先；雜湊撞到別條就略過這個名稱（名稱少一條沒關係，不能蓋掉介面翻譯）
    names = SRC / 'names.json'
    if names.exists():
        for zh, jp in json.loads(names.read_text(encoding='utf-8')).items():
            k = zh.strip()
            if not k or not jp or k in src:
                continue
            key = b36(fnv(k))
            if key in seen:
                continue
            seen[key] = k
            out[key] = jp
    body = json.dumps(out, ensure_ascii=False, separators=(',', ':'), sort_keys=True)
    path = ROOT / 'data' / f'i18n-{lang}.js'
    text = (f'/* 由 tools/build-i18n.py 從 tools/i18n/{lang}.json（與 names.json 的遊戲名稱）產生，勿手改。鍵是原文的 FNV-1a 雜湊（36 進位）。 */\n'
            f'export const I18N={body};\n')
    if path.exists() and path.read_text(encoding='utf-8') == text:
        print(f'{path.name} 沒有變化')
        return
    path.write_text(text, encoding='utf-8')
    print(f'寫入 {path.name}：{len(out)} 條，{path.stat().st_size // 1024} KB')


def build_zh_hans():
    """簡中：執行時整站本來就用 OpenCC 轉（js/i18n.js），這裡只收逐句修過、跟自動轉換不一樣的條目（世界計畫用語）"""
    import subprocess, tempfile, os
    subprocess.run(['node', str(ROOT / 'tools' / 'build-zh-hans.mjs')], check=True)   # 先補上 en.json 新增的原文（手改過的條目保留）
    f = SRC / 'zh-hans.json'
    if not f.exists():
        return
    src = json.loads(f.read_text(encoding='utf-8'))
    keys = [k for k, v in src.items() if k.strip() and v and not PH.search(k)]   # 帶 {n} 的句型在畫面上已經填了數字，整句對不上
    with tempfile.TemporaryDirectory() as tmp:
        o = os.path.join(tmp, 'auto.json')
        subprocess.run(['node', str(ROOT / 'tools' / 'build-zh-hans.mjs'), '--auto', o], input=json.dumps(keys, ensure_ascii=False).encode('utf-8'), check=True)
        auto = json.loads(pathlib.Path(o).read_text(encoding='utf-8'))
    out, seen = {}, {}
    for k in keys:
        v = str(src[k])
        if v == auto.get(k):
            continue
        c = k.strip()
        key = b36(fnv(c))
        if key in seen and seen[key] != c:
            raise SystemExit(f'雜湊碰撞：{seen[key]!r} 與 {c!r}，請改寫其中一條')
        seen[key] = c
        out[key] = v.strip()
    body = json.dumps(out, ensure_ascii=False, separators=(',', ':'), sort_keys=True)
    path = ROOT / 'data' / 'i18n-zh-hans.js'
    text = ('/* 由 tools/build-i18n.py 從 tools/i18n/zh-hans.json 產生，勿手改。只收跟 OpenCC 自動轉換不同的條目；鍵是原文的 FNV-1a 雜湊（36 進位）。 */\n'
            f'export const I18N={body};\n')
    if path.exists() and path.read_text(encoding='utf-8') == text:
        print(f'{path.name} 沒有變化')
        return
    path.write_text(text, encoding='utf-8')
    print(f'寫入 {path.name}：{len(out)} 條，{path.stat().st_size // 1024} KB')


def strings():
    """網站上看得到的中文字串：app.html 標籤間文字與 placeholder／title／aria-label、js 字串常值、教學大全的文字段"""
    import html as H
    got = set()
    def add(t):
        t = H.unescape(t).strip()
        if t and HAN.search(t) and len(t) <= 2500 and t.count('|') < 3:
            got.add(t)
    h = '\n'.join(p.read_text(encoding='utf-8') for p in [ROOT / 'app.html', ROOT / 'hi.html', ROOT / 'api-keys.html'] + sorted((ROOT / 'templates').glob('*.html')))   # 殼層＋每一頁的模板；hi.html 是唯一有英日介面的獨立頁
    h = re.sub(r'<style[\s\S]*?</style>|<script[\s\S]*?</script>|<!--[\s\S]*?-->', '', h)
    for m in re.finditer(r'>([^<>]+)<', h):
        for seg in re.split(r'\{\{[^}]*\}\}', m.group(1)):
            add(seg)
    for m in re.finditer(r'(?:placeholder|title|aria-label)="([^"]*)"', h):
        for seg in re.split(r'\{\{[^}]*\}\}', m.group(1)):
            add(seg)
    # JS 字串交給 acorn（tools/i18n-strings.mjs）：正規式遇到樣板字串會失去同步而整段漏抓
    import subprocess, tempfile
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(['npm', 'i', '--silent', '--no-save', '--prefix', tmp, 'acorn@8', 'acorn-walk@8'], check=True)
        out = pathlib.Path(tmp) / 'js.json'
        subprocess.run(['node', str(ROOT / 'tools' / 'i18n-strings.mjs'), str(out)], check=True, env={**__import__('os').environ, 'ACORN_DIR': tmp})
        for t in json.loads(out.read_text(encoding='utf-8')):
            add(t)
    # app.html 裡「文字 {{ 值 }} 文字」→ 帶 {n} 的句型
    for m in re.finditer(r'>([^<>]*\{\{[^}]*\}\}[^<>]*)<', h):
        k = [0]
        def sub(_):
            k[0] += 1
            return '{%d}' % (k[0] - 1)
        tpl = re.sub(r'\{\{[^}]*\}\}', sub, m.group(1)).strip()
        if k[0] <= 4:
            add(tpl)
    tut = (ROOT / 'data' / 'tutorial-data.js').read_text(encoding='utf-8')
    tut = re.sub(r'export const TUT_MOVED[^\n]*', '', tut)   # 舊鍵值對照，不顯示在畫面上
    for m in re.finditer(r'"((?:[^"\\]|\\.)*)"', tut):
        for seg in re.split(r'<[^>]+>', json.loads('"' + m.group(1) + '"')):
            add(seg)
    return got


def main():
    if '--missing' in sys.argv:
        have = set(json.loads((SRC / 'en.json').read_text(encoding='utf-8'))) & set(json.loads((SRC / 'ja.json').read_text(encoding='utf-8')))
        allstr = strings()
        miss = sorted(s for s in allstr if s not in have)
        # I18N_HAVE_OUT＝檔名：另外寫出「站上有、詞典也有」的字串（tests/i18n-gap.mjs 用來認出已翻好的長句拆出來的串接片段）
        if __import__('os').environ.get('I18N_HAVE_OUT'):
            pathlib.Path(__import__('os').environ['I18N_HAVE_OUT']).write_text(json.dumps(sorted(s for s in allstr if s in have), ensure_ascii=False), encoding='utf-8')
        print(json.dumps(miss, ensure_ascii=False, indent=1))
        print(f'缺 {len(miss)} 條', file=sys.stderr)
        return 0
    for lang in ('en', 'ja'):
        build(lang)
    build_zh_hans()
    return 0


if __name__ == '__main__':
    sys.exit(main())
