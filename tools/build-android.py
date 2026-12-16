#!/usr/bin/env python3
"""產生 Android App（Trusted Web Activity）專案的資源檔：android/app/src/main/res/ 底下的圖示、捷徑、啟動畫面。

圖示直接從 icons/icon-maskable.svg 的幾何換成 Android 向量圖（VectorDrawable），
所以每個解析度都是銳利的，不必另外存 PNG；網站圖示改了，重跑這支就跟上。
捷徑圖示用 app.html 頁首的介面圖示（今天／活動／圖鑑／工具／我的）同一套線條。

用法：python3 tools/build-android.py        （產生後再到 android/ 編譯，見 android/README.md）
"""
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "android", "app", "src", "main", "res")

# ── 網站圖示的幾何（icons/icon-maskable.svg，512×512）────────────────
BG = "#141d33"


def read_icon_rects():
    """從 icons/icon-maskable.svg 讀出四條圓角長方形（x, y, w, h, rx, 顏色）。"""
    svg = open(os.path.join(ROOT, "icons", "icon-maskable.svg"), encoding="utf-8").read()
    out = []
    for m in re.finditer(r'<rect\s+([^>]*?)/?>', svg):
        a = dict(re.findall(r'(\w+)="([^"]*)"', m.group(1)))
        if "x" not in a:
            continue            # 第一個是滿版底色
        out.append((float(a["x"]), float(a["y"]), float(a["width"]), float(a["height"]),
                    float(a.get("rx", 0)), a["fill"]))
    assert len(out) == 4, out
    return out


def rr(x, y, w, h, r):
    """圓角長方形 → path data。"""
    r = min(r, w / 2, h / 2)
    f = lambda v: f"{v:g}"
    return (f"M{f(x + r)},{f(y)}h{f(w - 2 * r)}a{f(r)},{f(r)} 0 0 1 {f(r)},{f(r)}"
            f"v{f(h - 2 * r)}a{f(r)},{f(r)} 0 0 1 {f(-r)},{f(r)}"
            f"h{f(-(w - 2 * r))}a{f(r)},{f(r)} 0 0 1 {f(-r)},{f(-r)}"
            f"v{f(-(h - 2 * r))}a{f(r)},{f(r)} 0 0 1 {f(r)},{f(-r)}z")


def circle(cx, cy, r):
    return f"M{cx - r:g},{cy:g}a{r:g},{r:g} 0 1 0 {2 * r:g},0a{r:g},{r:g} 0 1 0 {-2 * r:g},0z"


HEAD = '<?xml version="1.0" encoding="utf-8"?>\n<!-- 由 tools/build-android.py 產生，不要手改 -->\n'


def vector(size_dp, viewport, body):
    return (HEAD + f'<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
            f'    android:width="{size_dp}dp" android:height="{size_dp}dp"\n'
            f'    android:viewportWidth="{viewport}" android:viewportHeight="{viewport}">\n{body}</vector>\n')


def bars_group(rects, scale, tx, ty, mono=None):
    """四條長方形放進一個縮放、平移過的 group。mono＝單色（主題圖示、通知圖示）。"""
    paths = "".join(
        f'        <path android:fillColor="{mono or c}" android:pathData="{rr(x, y, w, h, r)}"/>\n'
        for x, y, w, h, r, c in rects)
    return (f'    <group android:scaleX="{scale:g}" android:scaleY="{scale:g}"'
            f' android:translateX="{tx:g}" android:translateY="{ty:g}">\n{paths}    </group>\n')


def fit(rects, box, viewport):
    """讓四條長方形的外框最長邊＝box，置中在 viewport 裡 → (scale, tx, ty)。"""
    x0 = min(r[0] for r in rects); x1 = max(r[0] + r[2] for r in rects)
    y0 = min(r[1] for r in rects); y1 = max(r[1] + r[3] for r in rects)
    s = box / max(x1 - x0, y1 - y0)
    return s, viewport / 2 - (x0 + x1) / 2 * s, viewport / 2 - (y0 + y1) / 2 * s


def write(rel, text):
    p = os.path.join(RES, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


# ── 介面圖示（app.html 的 <symbol id="ic-…">，24×24 線條）──────────────
GLYPHS = {
    "today": [circle(12, 12, 8), "M12,7v5l3,2"],
    "event": ["M5,20V8m5,12V4m5,16v-9m5,9V6", "M3,20h18"],
    "db": [rr(4, 4, 7, 7, 1.5), rr(13, 4, 7, 7, 1.5), rr(4, 13, 7, 7, 1.5), rr(13, 13, 7, 7, 1.5)],
    "tool": [rr(5, 3, 14, 18, 2), "M8,7h8M8,12h2m3,0h3M8,16h2m3,0h3"],
    "me": [circle(12, 8.5, 3.5), "M5,20c1.2,-3.5 3.8,-5.5 7,-5.5s5.8,2 7,5.5"],
    "standby": ["M19,14.5A7.5,7.5 0 1,1 9.5,5a6,6 0 0,0 9.5,9.5z"],   # 待機畫面：月亮
    "chartsim": ["M9.5,3L5,21", "M14.5,3L19,21", "M8,10h8", "M5.5,17h13"],   # 譜面模擬器：往前收的兩條軌道＋落下的音符＋判定線
}
# 捷徑：(id, 網址路徑, 圖示, 底色＝底部導覽列那一格的顏色)
SHORTCUTS = [
    ("standby", "/?standby=1", "standby", "#a99bff"),   # 待機畫面（網站看到 ?standby=1 就直接打開）；放第一個，桌面只顯示 4 個時優先留著
    ("chartsim", "/tool/make/chartsim", "chartsim", "#5ec9f2"),   # 譜面模擬器（直接進選歌；顏色＝工具頁「製作」那一組）；常玩，排第二
    ("event", "/event", "event", "#ff9db4"),
    ("db", "/db", "db", "#7fb4f7"),
    ("tool", "/tool", "tool", "#3ee0a8"),
    ("me", "/me", "me", "#ffd94d"),
]


def glyph_group(name, scale, t, color, width):
    paths = "".join(
        f'        <path android:pathData="{d}" android:strokeColor="{color}" android:strokeWidth="{width:g}"\n'
        f'            android:strokeLineCap="round" android:strokeLineJoin="round" android:fillColor="#00000000"/>\n'
        for d in GLYPHS[name])
    return (f'    <group android:scaleX="{scale:g}" android:scaleY="{scale:g}"'
            f' android:translateX="{t:g}" android:translateY="{t:g}">\n{paths}    </group>\n')


def main():
    rects = read_icon_rects()

    # 自適應圖示（Android 8+）：108dp 畫布，安全區直徑 66dp → 圖案外框 50dp
    s, tx, ty = fit(rects, 50, 108)
    write("drawable/ic_launcher_foreground.xml", vector(108, 108, bars_group(rects, s, tx, ty)))
    write("drawable/ic_launcher_monochrome.xml", vector(108, 108, bars_group(rects, s, tx, ty, mono="#FFFFFFFF")))
    adaptive = (HEAD + '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
                '    <background android:drawable="@color/icon_background"/>\n'
                '    <foreground android:drawable="@drawable/ic_launcher_foreground"/>\n'
                '    <monochrome android:drawable="@drawable/ic_launcher_monochrome"/>\n'
                '</adaptive-icon>\n')
    write("mipmap-anydpi-v26/ic_launcher.xml", adaptive)
    write("mipmap-anydpi-v26/ic_launcher_round.xml", adaptive)

    # 舊版（Android 5–7）：跟網站 icon.svg 一樣的圓角方塊
    legacy = (f'    <path android:fillColor="{BG}" android:pathData="{rr(0, 0, 512, 512, 112)}"/>\n'
              + bars_group(rects, 1, 0, 0))
    write("mipmap/ic_launcher.xml", vector(48, 512, legacy))
    write("mipmap/ic_launcher_round.xml", vector(48, 512,
          f'    <path android:fillColor="{BG}" android:pathData="{circle(256, 256, 256)}"/>\n'
          + bars_group(rects, *fit(rects, 300, 512))))

    # 啟動畫面中間那顆（底色另外由 SPLASH_SCREEN_BACKGROUND_COLOR 給）
    write("drawable/splash.xml", vector(144, 512, legacy))

    # 通知小圖示：只能單色
    write("drawable/ic_notification.xml", vector(24, 108, bars_group(rects, *fit(rects, 80, 108), mono="#FFFFFFFF")))

    # 捷徑圖示：Android 8+ 自適應（底色＋線條），7.1 用圓形底的向量圖
    for sid, _path, g, col in SHORTCUTS:
        write(f"drawable/ic_sc_{sid}_fg.xml", vector(108, 108, glyph_group(g, 1.9, 54 - 12 * 1.9, BG, 2)))
        write(f"drawable-anydpi-v26/ic_sc_{sid}.xml",
              HEAD + '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
              f'    <background android:drawable="@color/sc_{sid}"/>\n'
              f'    <foreground android:drawable="@drawable/ic_sc_{sid}_fg"/>\n'
              '</adaptive-icon>\n')
        write(f"drawable/ic_sc_{sid}.xml", vector(48, 48,
              f'    <path android:fillColor="{col}" android:pathData="{circle(24, 24, 24)}"/>\n'
              + glyph_group(g, 1.1, 24 - 12 * 1.1, BG, 2)))

    # 捷徑清單（長按圖示跳出來的那幾個）
    items = "".join(
        f'    <shortcut android:shortcutId="{sid}" android:enabled="true" android:icon="@drawable/ic_sc_{sid}"\n'
        f'        android:shortcutShortLabel="@string/sc_{sid}" android:shortcutLongLabel="@string/sc_{sid}_long">\n'
        f'        <intent android:action="android.intent.action.VIEW"\n'
        f'            android:targetPackage="com.projectsekaicenter.app"\n'
        f'            android:targetClass="com.projectsekaicenter.app.LauncherActivity"\n'
        f'            android:data="https://project-sekai-center.com{path.replace("&", "&amp;")}{"&amp;" if "?" in path else "?"}src=twa-shortcut"/>\n'
        f'    </shortcut>\n' for sid, path, _g, _c in SHORTCUTS)
    write("xml/shortcuts.xml", HEAD + '<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">\n'
          + items + '</shortcuts>\n')
    write("values/colors_shortcuts.xml", HEAD + "<resources>\n"
          + "".join(f'    <color name="sc_{sid}">{col}</color>\n' for sid, _p, _g, col in SHORTCUTS)
          + "</resources>\n")
    print("android 資源已產生：", os.path.relpath(RES, ROOT))


if __name__ == "__main__":
    main()
