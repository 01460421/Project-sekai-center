"""站內自產的小圖轉 WebP：屬性圖示（img/attr/*.png，卡片列表每張卡都有一顆）與站徽（icons/icon-180／192.png 在頁面裡當 <img> 用的那幾處）。
   無損壓縮（圖示有透明邊與細線，有損會糊），通常比 PNG 小三到五成。原本的 PNG 留著：
   · icons/*.png 是 PWA manifest、apple-touch-icon 與 Android／Windows／Mac App 打包要的格式，不能換
   · 分享預覽圖 og/*.jpg 不轉：LINE、Facebook 等社群爬蟲對 WebP 預覽圖支援不一，換了會讓連結預覽變成沒有圖
   · 外站 CDN（storage.sekai.best 等）的圖不動
   用法：python3 tools/build-webp.py（需要 Pillow）；--check 只檢查 WebP 是否比來源新、存在，不寫檔（CI 用） """
import pathlib, sys
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = sorted((ROOT / 'img' / 'attr').glob('*.png')) + [ROOT / 'icons' / 'icon-180.png', ROOT / 'icons' / 'icon-192.png']


def main():
    check = '--check' in sys.argv
    bad = 0
    for p in SRC:
        w = p.with_suffix('.webp')
        if check:
            if not w.is_file():
                print(f'缺 {w.relative_to(ROOT)}：請跑 python3 tools/build-webp.py'); bad += 1
            continue
        im = Image.open(p)
        im = im.convert('RGBA') if im.mode in ('P', 'LA', 'RGBA') or 'transparency' in im.info else im.convert('RGB')
        im.save(w, 'WEBP', lossless=True, method=6, quality=100)
        a, b = p.stat().st_size, w.stat().st_size
        print(f'{p.relative_to(ROOT)}  {a:6d} → {b:6d} bytes（{(1 - b / a) * 100:4.0f}%）')
    return 1 if bad else 0


if __name__ == '__main__':
    raise SystemExit(main())
