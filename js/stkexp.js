/* ---------- 貼圖製作器：輸出尺寸預設（LINE、Discord） ----------
   選了預設才在按「下載 PNG／複製」時載（js/app.js 的 stkExport）。規格照各平台公開的上架說明（2026/12 查證），會變動，以官方說明為準：
   · LINE Creators Market 貼圖：最大 370×320、長寬都要偶數、四周留約 10px、PNG 透明背景、每張 1 MB 以內；主要圖片 240×240；聊天室標籤 96×74；
     表情貼 180×180。
   · Discord：伺服器貼圖 320×320、PNG／APNG、512 KB 以內；表情符號建議 128×128、256 KB 以內。
   做法：先把透明的空白邊裁掉（背景是白色就不裁），等比縮放放進框內（不變形），再照規格補邊。
   fit＝畫布貼著內容（LINE 貼圖：寬高各自不超過上限、湊偶數）；box＝固定大小、內容置中。 */
export const PRESETS = [
  // [id, 名稱, 寬, 高, fit|box, 留邊, 上限 KB]
  ['line', 'LINE 貼圖（最大 370×320）', 370, 320, 'fit', 10, 1024],
  ['linemain', 'LINE 主要圖片（240×240）', 240, 240, 'box', 4, 1024],
  ['linetab', 'LINE 聊天室標籤（96×74）', 96, 74, 'box', 2, 1024],
  ['lineemoji', 'LINE 表情貼（180×180）', 180, 180, 'box', 4, 1024],
  ['dcsticker', 'Discord 貼圖（320×320）', 320, 320, 'box', 0, 512],
  ['dcemoji', 'Discord 表情符號（128×128）', 128, 128, 'box', 0, 256],
];

/* 不透明像素的範圍（全透明回整張） */
function bounds(cv) {
  const x = cv.getContext('2d', { willReadFrequently: true }), d = x.getImageData(0, 0, cv.width, cv.height).data, W = cv.width, H = cv.height;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let i = (y * W) * 4 + 3, xx = 0; xx < W; xx++, i += 4) if (d[i] > 8) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < x0 ? [0, 0, W, H] : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

/* src：貼圖製作器畫好的畫布；回傳 { cv, p }（p＝規格那一列） */
export function make(src, id, opaque) {
  const p = PRESETS.find(r => r[0] === id); if (!p) return { cv: src, p: null };
  const [, , W, H, mode, pad] = p;
  const [bx, by, bw, bh] = opaque ? [0, 0, src.width, src.height] : bounds(src);
  const k = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
  const dw = Math.max(1, Math.round(bw * k)), dh = Math.max(1, Math.round(bh * k));
  const even = n => n % 2 ? n + 1 : n;
  const cw = mode === 'fit' ? Math.min(W, even(dw + pad * 2)) : W, ch = mode === 'fit' ? Math.min(H, even(dh + pad * 2)) : H;
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const x = cv.getContext('2d');
  if (opaque) { x.fillStyle = '#fff'; x.fillRect(0, 0, cw, ch); }
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(src, bx, by, bw, bh, Math.round((cw - dw) / 2), Math.round((ch - dh) / 2), dw, dh);
  return { cv, p };
}
