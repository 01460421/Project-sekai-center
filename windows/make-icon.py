#!/usr/bin/env python3
"""從網站圖示（icons/icon.svg 的圓角方塊與四條色塊）畫出 Windows App 的 windows/AppIcon.ico。

SVG 只有幾個圓角長方形，所以直接照幾何用 Pillow 畫（先放大 4 倍再縮小，邊緣才平滑），不需要 SVG 轉檔工具。
ICO 裡放 16～256 各尺寸：工作列、開始功能表、通知區域、檔案總管各取各的。小尺寸（≤ 32）圓角收小一點，看起來才不會糊成圓形。
網站圖示改了就重跑：python3 windows/make-icon.py（需要 Pillow），再把 AppIcon.ico 一起 commit。
"""
import os
import re

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SVG = os.path.join(ROOT, "icons", "icon.svg")
OUT = os.path.join(ROOT, "windows", "AppIcon.ico")
SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]


def rects():
    svg = open(SVG, encoding="utf-8").read()
    out = []
    for m in re.finditer(r"<rect\s+([^>]*?)/?>", svg):
        a = dict(re.findall(r'(\w+)="([^"]*)"', m.group(1)))
        out.append((float(a.get("x", 0)), float(a.get("y", 0)), float(a["width"]), float(a["height"]),
                    float(a.get("rx", 0)), a["fill"]))
    assert len(out) == 5, out   # 底板＋四條色塊
    return out


def draw(size):
    ss = 4
    big = size * ss
    k = big / 512
    im = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for i, (x, y, w, h, rx, fill) in enumerate(rects()):
        if i == 0 and size <= 32:
            rx = 80   # 小圖示的圓角收小
        d.rounded_rectangle([x * k, y * k, (x + w) * k - 1, (y + h) * k - 1], radius=rx * k, fill=fill)
    return im.resize((size, size), Image.LANCZOS)


def main():
    imgs = [draw(s) for s in SIZES]
    imgs[-1].save(OUT, format="ICO", sizes=[(s, s) for s in SIZES], append_images=imgs[:-1])
    print("windows/AppIcon.ico：" + "、".join(str(s) for s in SIZES) + f"（{os.path.getsize(OUT) // 1024} KB）")


if __name__ == "__main__":
    main()
