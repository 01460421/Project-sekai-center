#!/usr/bin/env python3
"""貼圖製作器（/tool/make/stickers）的日文台詞索引：data/sticker-ja.js。

台服 master 的 stamps.json 只有中文名稱（「[貼圖]一歌：謝謝」），可是貼圖圖片上印的是日文（ありがとう），
繪師打日文或羅馬拼音（arigatou）會找不到。這裡從日服 master（Sekai-World）抓同一張貼圖（assetbundleName 相同）的日文名稱，
去掉「[スタンプ]」前綴，輸出 STICKER_JA = { stamp0001: 'ミク：よろしく', … }。
前端搜尋時把日文名稱轉成平假名與羅馬拼音一起比對（js/songsearch.js 的 norm／romaji／loose），所以這裡只存原文。
抓不到就保留舊檔；內容沒變就不寫檔。
"""
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from jp_master import get_jp  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'sticker-ja.js'


def main():
    try:
        rows = get_jp('stamps.json')
    except Exception as e:
        print('日服 stamps.json 抓不到（%s），保留舊檔' % e, file=sys.stderr)
        return
    out = {}
    for s in rows:
        abn, name = s.get('assetbundleName') or '', (s.get('name') or '').strip()
        if not abn or not name or abn in out:
            continue
        out[abn] = re.sub(r'^\[スタンプ\]\s*', '', name)
    if len(out) < 500:
        raise SystemExit('只有 %d 張，不像完整清單，保留舊檔' % len(out))
    body = ('/* 由 tools/build-sticker-ja.py 產生，勿手改。貼圖製作器的日文台詞（日服 master stamps.json，以素材名對應）。 */\n'
            'export const STICKER_JA=' + json.dumps(dict(sorted(out.items())), ensure_ascii=False, separators=(',', ':')) + ';\n')
    if OUT.exists() and OUT.read_text(encoding='utf-8') == body:
        print('貼圖日文台詞沒變（%d 張）' % len(out))
        return
    OUT.write_text(body, encoding='utf-8')
    print('寫入 %s：%d 張，%d KB' % (OUT.name, len(out), len(body.encode()) // 1024))


if __name__ == '__main__':
    main()
