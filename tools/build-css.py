#!/usr/bin/env python3
"""把 css/polish.css 去掉註解與縮排，產出 css/polish.min.css（每一頁 <link> 載的是這一支）。

改完 css/polish.css 之後跑：

    python3 tools/build-css.py && python3 tools/stamp-assets.py

polish.css 會擋住第一次繪製，而它有一半以上是說明註解（2026/12 量到 gzip 34.9 KB，去註解 19.4 KB）。
註解留在原始檔給人看，上線的那份不帶。只拿掉註解、行首行尾空白與空行：選擇器、宣告、順序一個字都不動，
所以瀏覽器解析出來的規則跟原始檔完全相同（tests/perf-guard.mjs 會逐條比對）。
stamp-assets 會核對檔頭記的來源雜湊，對不上就失敗（同 js/app.min.js 的做法）。不需要 node。
"""
import hashlib
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
TARGETS = [
    (ROOT / 'css' / 'polish.css', ROOT / 'css' / 'polish.min.css'),
]
# 字串（'…'、"…"，裡面可以有跳脫字元）原樣留著；字串外的 /* … */ 才是註解
TOKEN = re.compile(r'''("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|/\*.*?\*/''', re.S)


def src_hash(src):
    return hashlib.sha256(src.read_bytes()).hexdigest()[:10]


def strip(text):
    text = TOKEN.sub(lambda m: m.group(1) or '', text)
    return '\n'.join(s for s in (line.strip() for line in text.split('\n')) if s) + '\n'


def build(src):
    return f'/*! src={src_hash(src)} */\n' + strip(src.read_text(encoding='utf-8'))


def stale():
    """回傳過期或不存在的輸出檔（相對路徑）。tools/stamp-assets.py 用。"""
    return [out.relative_to(ROOT).as_posix() for src, out in TARGETS
            if not out.is_file() or out.read_text(encoding='utf-8') != build(src)]


def main():
    for src, out in TARGETS:
        new = build(src)
        if not out.is_file() or out.read_text(encoding='utf-8') != new:
            out.write_text(new, encoding='utf-8')
        print(f'{src.name} {src.stat().st_size / 1024:.1f} KB → {out.name} {out.stat().st_size / 1024:.1f} KB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
