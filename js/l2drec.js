/* ---------- Live2D 檢視器（live2d.html）的錄影：短 WebM／GIF ----------
   按「錄影」才載（live2d.html 用 import() 延遲載入）。做法：
   · 另開一張 2D 畫布（最長邊 maxSide），每一格把 Live2D 的 WebGL 畫布（preserveDrawingBuffer）連同底色畫上去；
   · WebM：這張 2D 畫布 captureStream() 交給 MediaRecorder（Chrome／Edge／Firefox 是 WebM，Safari 只錄得出 MP4，副檔名照實際格式）；
   · GIF：同一張畫布每 1/fps 秒取一格 ImageData，錄完再用 gifenc（MIT，jsDelivr，按了 GIF 才載）逐格量化成 256 色編碼，
     透明背景用 1 位元透明（GIF 只有全透明或不透明，邊緣會有鋸齒；要乾淨的邊緣請選綠幕或白底）。
   錄影期間照常更新模型（動作、物理、視線），所以錄到的就是畫面上正在動的樣子。 */
const GIFENC = 'https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js';

/* 這個瀏覽器能錄的影片格式（沒有就回空字串） */
export function videoType(alpha) {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return '';
  const want = alpha ? ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'] : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1', 'video/mp4'];
  for (const t of want) { try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (e) {} }
  return '';
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* 錄影：src＝Live2D 的畫布；o = { fmt: 'webm'|'gif', sec, bg（'' 透明）, maxSide, fps, onTick(剩幾秒), onStage(文字), stop()→true 提前結束 }
   回傳 { blob, ext, w, h } */
export async function record(src, o) {
  const fmt = o.fmt === 'gif' ? 'gif' : 'webm', sec = Math.max(1, Math.min(10, +o.sec || 3));
  const fps = fmt === 'gif' ? Math.max(5, Math.min(20, o.fps || 15)) : 30;
  const max = o.maxSide || (fmt === 'gif' ? 480 : 1080);
  const k = Math.min(1, max / Math.max(src.width, src.height, 1));
  const w = Math.max(2, Math.round(src.width * k / 2) * 2), h = Math.max(2, Math.round(src.height * k / 2) * 2);   // 影片編碼器要偶數邊長
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const x = cv.getContext('2d', { willReadFrequently: fmt === 'gif' });
  const paint = () => { x.clearRect(0, 0, w, h); if (o.bg) { x.fillStyle = o.bg; x.fillRect(0, 0, w, h); } x.drawImage(src, 0, 0, w, h); };
  const lib = fmt === 'gif' ? import(GIFENC) : null;   // 先開始下載編碼器，錄完就能直接用
  if (lib) lib.catch(() => {});
  paint();

  if (fmt === 'webm') {
    const type = videoType(!o.bg);
    if (!type) throw new Error('這個瀏覽器不能錄影片，請改選 GIF');
    const stream = cv.captureStream(30), chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6 });
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    /* 編碼器中途出錯時 onstop 不一定會來，以前 await done 永遠等不到、「錄影」按鈕就卡住；rec.stop() 對已停止的錄影器會丟例外，
       丟出去之後每格重畫的 rAF 迴圈與畫布串流也沒人收。現在出錯也算結束，收尾放 finally */
    const done = new Promise(r => { rec.onstop = r; rec.onerror = r; });
    let alive = true;
    const loop = () => { if (!alive) return; paint(); requestAnimationFrame(loop); };
    try {
      rec.start(250); loop();
      const t0 = performance.now();
      while (rec.state !== 'inactive' && performance.now() - t0 < sec * 1000) { if (o.stop && o.stop()) break; o.onTick && o.onTick(Math.ceil(sec - (performance.now() - t0) / 1000)); await sleep(100); }
      if (rec.state !== 'inactive') { rec.stop(); await done; }
    } finally { alive = false; stream.getTracks().forEach(t => t.stop()); }
    if (!chunks.length) throw new Error('沒有錄到畫面');
    const blob = new Blob(chunks, { type: type.split(';')[0] });
    return { blob, ext: /mp4/.test(type) ? 'mp4' : 'webm', w, h };
  }

  /* GIF：先收格子，再編碼 */
  const frames = [], step = 1000 / fps, t0 = performance.now();
  let next = t0;
  while (performance.now() - t0 < sec * 1000) {
    if (o.stop && o.stop()) break;
    await new Promise(r => requestAnimationFrame(r));
    const now = performance.now(); if (now < next) continue;
    next += step; if (next < now) next = now + step;
    paint(); frames.push(x.getImageData(0, 0, w, h).data);
    o.onTick && o.onTick(Math.ceil(sec - (now - t0) / 1000));
  }
  if (!frames.length) throw new Error('沒有錄到畫面');
  let G;
  try { G = await Promise.race([lib, sleep(20000).then(() => { throw new Error('timeout'); })]); } catch (e) {   // import() 沒有逾時：jsDelivr 連線卡住時以前會一直停在錄完之後 throw new Error('GIF 編碼器載不到（jsDelivr），請稍後再試或改錄 WebM'); }
  const { GIFEncoder, quantize, applyPalette } = G, gif = GIFEncoder(), alpha = !o.bg, delay = Math.round(1000 / fps);
  for (let i = 0; i < frames.length; i++) {
    const px = frames[i];
    const pal = alpha ? quantize(px, 256, { format: 'rgba4444', oneBitAlpha: true }) : quantize(px, 256);
    const idx = applyPalette(px, pal, alpha ? 'rgba4444' : 'rgb565');
    const ti = alpha ? pal.findIndex(c => c[3] === 0) : -1;
    gif.writeFrame(idx, w, h, { palette: pal, delay, transparent: ti >= 0, transparentIndex: Math.max(0, ti), dispose: alpha ? 2 : -1 });
    frames[i] = null;
    if (i % 3 === 2) { o.onStage && o.onStage('編碼 GIF ' + (i + 1) + ' / ' + frames.length); await sleep(0); }
  }
  gif.finish();
  return { blob: new Blob([gif.bytes()], { type: 'image/gif' }), ext: 'gif', w, h };
}
