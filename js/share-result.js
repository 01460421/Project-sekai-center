/* ---------- 結果分享圖卡（設計系統 2.0 的 ShareResult，1080×1080） ----------
   用在「算出一個答案」的頁：EP 精算、活動名次、抽卡模擬、收集率、豆森進度、活動回顧、帳號分析、存石規劃。
   版型：上半部是音遊軌道裝飾（點陣、長押音符、團體色點擊音符、判定線），下半部是
   overline（功能 · 期數）→ 一句小標 → 超大的答案數字（等寬）→ 三格補充數據 → 底部 Logo、站名、網址。
   答案數字永遠是畫面上最大的東西；放不下就縮字，不截斷。
   隱私：預設不放暱稱與 Player ID，spec.who 有值時才出現「放上暱稱與 ID」的勾選框，預設不勾。
   按「分享」先跳出預覽：下載圖片、用手機的分享面板傳出去（裝置支援才出現）、複製連結（開啟會帶回同一組設定）。
   用法：const m = await import('./js/share-result.js'); m.openShareResult({ ov, label, big, unit, kv: [[名, 值]×3], who, file, url, tr })
   app.js（含帳號分析 js/pg-profile.js）與 plan.html 共用，按下按鈕才載入，不算進首屏。 */

const W = 1080, H = 1080;
const C = { inv: '#141d33', on: '#f2f5fb', accent: '#0eb3c5', units: ['#4455dd', '#88cc44', '#ee6644', '#ffbb33', '#aa66cc', '#ff6699'] };
const MONO = "'JetBrains Mono',ui-monospace,Menlo,Consolas,monospace";
const SANS = "'Noto Sans TC','PingFang TC','Microsoft JhengHei',system-ui,sans-serif";
const asset = p => new URL('../' + p, import.meta.url).href;

let fontsP = null;
function fonts() {
  if (fontsP) return fontsP;
  if (![...document.styleSheets].some(s => /fonts\.css/.test(s.href || ''))) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = asset('css/fonts.css'); document.head.appendChild(l);
  }
  // 字型檔連線卡住時 fonts.load 不會自己結束：以前預覽一直空白、下載與複製連結也沒反應。最多等 5 秒，到時用系統等寬字先畫
  fontsP = Promise.race([Promise.all(['600 200px "JetBrains Mono"', '600 28px "JetBrains Mono"'].map(f => document.fonts.load(f, '0123456789#%').catch(() => {}))), new Promise(r => setTimeout(r, 5000))])
    .then(() => new Promise(r => setTimeout(r, 50)));
  return fontsP;
}
let logoP = null;
function logo() {
  if (!logoP) logoP = new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = asset('icons/icon-192.png'); });
  return logoP;
}

function rr(x, X, Y, w, h, r) { x.beginPath(); x.roundRect(X, Y, w, h, r); x.fill(); }
/* 字太長就縮到放得下（最小縮到 min） */
function fit(x, text, font, size, maxW, min) {
  let s = size; x.font = font(s);
  while (s > min && x.measureText(text).width > maxW) { s -= 4; x.font = font(s); }
  return s;
}
function seed(k) { return [...String(k || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7); }

export async function drawShareResult(spec, withWho) {
  await fonts();
  const img = await logo();
  const tr = spec.tr || (t => t);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = C.inv; x.fillRect(0, 0, W, H);
  // 軌道：點陣（上半部比較明顯）
  for (let yy = 36; yy < H; yy += 72) for (let xx = 36; xx < W; xx += 72) {
    x.fillStyle = yy < 440 ? 'rgba(242,245,251,.16)' : 'rgba(242,245,251,.06)';
    x.beginPath(); x.arc(xx, yy, 2.5, 0, Math.PI * 2); x.fill();
  }
  // 長押音符＋點擊音符（團體色照 kind 算，同一種結果每次一樣）
  const h = seed(spec.file);
  x.fillStyle = C.accent; rr(x, W - 96 - 72, 96, 72, 300, 16);
  x.fillStyle = C.units[h % 6]; rr(x, W - 200 - 72, 180, 72, 32, 12);
  x.fillStyle = C.units[(h + 2) % 6]; rr(x, W - 304 - 72, 300, 72, 32, 12);
  x.fillStyle = C.units[(h + 4) % 6]; rr(x, W - 408 - 72, 120, 72, 32, 12);
  x.fillStyle = C.accent; rr(x, 0, 440, W, 6, 3);
  // overline
  x.textBaseline = 'alphabetic'; x.fillStyle = C.accent;
  const ov = [].concat(spec.ov || '').map(t => tr(t)).join(' · ');   // 「功能 · 期數」分段翻：功能名與「第 N 期」各自有詞條
  fit(x, ov, s => '600 ' + s + 'px ' + MONO + ',' + SANS, 28, W - 144 - 420, 18);
  x.fillText(ov, 72, 112);
  if (withWho && spec.who) {
    x.fillStyle = 'rgba(242,245,251,.82)';
    fit(x, spec.who, s => '600 ' + s + 'px ' + SANS, 30, W - 144 - 420, 18);
    x.fillText(spec.who, 72, 164);
  }
  // 小標＋答案數字
  x.fillStyle = 'rgba(242,245,251,.7)'; x.font = '600 30px ' + MONO + ',' + SANS;
  x.fillText(tr(spec.label || ''), 72, 548);
  const big = String(spec.big == null ? '—' : spec.big), unit = spec.unit ? tr(spec.unit) : '';
  x.font = '600 64px ' + SANS; const uw = unit ? x.measureText(unit).width + 16 : 0;
  const bs = fit(x, big, s => '600 ' + s + 'px ' + MONO + ',' + SANS, 220, W - 144 - uw, 72);
  x.fillStyle = C.on; x.fillText(big, 72, 548 + 24 + bs * .78);
  if (unit) { const bw = x.measureText(big).width; x.font = '600 64px ' + SANS; x.fillStyle = 'rgba(242,245,251,.8)'; x.fillText(unit, 72 + bw + 16, 548 + 24 + bs * .78); }
  // 三格補充數據
  const kv = (spec.kv || []).slice(0, 3), cw = (W - 144 - 2 * 24) / 3;
  kv.forEach((r, i) => {
    const X = 72 + i * (cw + 24), Y = 812;
    x.fillStyle = 'rgba(242,245,251,.08)'; rr(x, X, Y, cw, 132, 20);
    x.fillStyle = 'rgba(242,245,251,.68)'; fit(x, tr(String(r[0])), s => '500 ' + s + 'px ' + SANS, 24, cw - 48, 16); x.fillText(tr(String(r[0])), X + 24, Y + 46);
    x.fillStyle = C.on; fit(x, String(r[1]), s => '600 ' + s + 'px ' + MONO + ',' + SANS, 44, cw - 48, 20); x.fillText(String(r[1]), X + 24, Y + 104);
  });
  // 底部 Logo、站名、網址
  if (img) { x.save(); x.beginPath(); x.roundRect(72, 990, 48, 48, 11); x.clip(); x.drawImage(img, 72, 990, 48, 48); x.restore(); }
  x.fillStyle = 'rgba(242,245,251,.88)'; x.font = '700 26px ' + SANS; x.fillText(tr('SEKAI 資源中心'), 136, 1023);
  x.font = '600 24px ' + MONO; x.fillStyle = 'rgba(242,245,251,.6)';
  const u = 'project-sekai-center.com'; x.fillText(u, W - 72 - x.measureText(u).width, 1023);
  return c;
}

const CSS = `
.srx-bg{position:fixed;inset:0;z-index:250;background:rgba(10,14,26,.55);display:flex;align-items:center;justify-content:center;padding:16px}
.srx{width:min(440px,100%);max-height:calc(100dvh - 32px);overflow:auto;background:var(--surface,var(--card,#fff));color:var(--text,#141d33);border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,.35);padding:16px;display:flex;flex-direction:column;gap:12px;font-family:var(--font-sans,system-ui,sans-serif)}
.srx-h{display:flex;align-items:center;gap:8px}.srx-h b{flex:1;font-size:16px}
.srx-x{width:32px;height:32px;border:0;border-radius:8px;background:transparent;color:inherit;font-size:20px;cursor:pointer}
.srx img{width:100%;aspect-ratio:1;border-radius:12px;display:block;background:#141d33}
.srx label{display:flex;gap:8px;align-items:center;font-size:13px;cursor:pointer}
.srx-row{display:flex;gap:8px;flex-wrap:wrap}
.srx-row button{flex:1 1 120px;min-height:40px;border-radius:10px;border:1px solid var(--border,#ccd);background:var(--surface,#fff);color:inherit;font:600 14px/1 var(--font-sans,system-ui);cursor:pointer}
.srx-row button.pri{background:var(--accent-fill,#0b7f8c);border-color:transparent;color:#fff}
.srx-row button:focus-visible,.srx-x:focus-visible{outline:2px solid var(--focus,#0eb3c5);outline-offset:2px}
.srx-note{font-size:12px;color:var(--text-muted,#556)}`;

/* 預覽＋下載／分享／複製連結（整段寫死，沒有的功能再拿掉：字串掃描才拿得到整句） */
const DLG = `<div class="srx" role="dialog" aria-modal="true" aria-labelledby="srx-t"><div class="srx-h"><b id="srx-t">分享結果</b><button type="button" class="srx-x" aria-label="關閉">×</button></div>
<img alt="分享圖卡預覽"><label><input type="checkbox" class="srx-who"> 放上暱稱與 Player ID</label>
<div class="srx-row"><button type="button" class="pri srx-dl">下載圖片</button><button type="button" class="srx-sh">傳送…</button><button type="button" class="srx-cp">複製連結</button></div>
<div class="srx-note">連結打開會帶回同一組設定；圖卡預設不放暱稱與 Player ID</div></div>`;
export async function openShareResult(spec) {
  const tr = spec.tr || (t => t), toast = spec.toast || (() => {});
  if (!document.getElementById('srx-css')) { const st = document.createElement('style'); st.id = 'srx-css'; st.textContent = CSS; document.head.appendChild(st); }
  const prev = document.activeElement;
  const bg = document.createElement('div'); bg.className = 'srx-bg';
  bg.innerHTML = DLG;
  if (!spec.who) bg.querySelector('label').remove();
  if (!navigator.share) bg.querySelector('.srx-sh').remove();
  document.body.appendChild(bg);
  const $ = q => bg.querySelector(q), im = $('img');
  let blob = null;
  const close = () => { bg.remove(); document.removeEventListener('keydown', key); if (/^blob:/.test(im.src)) URL.revokeObjectURL(im.src); try { prev && prev.focus(); } catch (e) {} };   // 預覽圖的 blob 網址關掉時要還，不然每開一次分享就留一張 PNG 在記憶體
  const key = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  bg.addEventListener('click', e => { if (e.target === bg) close(); });
  $('.srx-x').onclick = close;
  const render = async () => {
    const c = await drawShareResult(spec, !!(bg.querySelector('.srx-who') || {}).checked);
    blob = await new Promise(r => c.toBlob(r, 'image/png'));
    if (blob) { if (im.src) URL.revokeObjectURL(im.src); im.src = URL.createObjectURL(blob); }
  };
  await render();
  const who = $('.srx-who'); if (who) who.onchange = render;
  const name = 'sekai-' + (spec.file || 'result') + '.png';
  $('.srx-dl').onclick = () => { if (!blob) return; const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); toast(tr('已下載圖卡 PNG')); };
  const sh = $('.srx-sh');
  if (sh) sh.onclick = async () => {
    const url = spec.url || location.href, file = blob && new File([blob], name, { type: 'image/png' });
    try { await navigator.share(file && navigator.canShare && navigator.canShare({ files: [file] }) ? { files: [file], url } : { url, title: document.title }); } catch (e) {}
  };
  $('.srx-cp').onclick = () => { const url = spec.url || location.href; try { navigator.clipboard.writeText(url).then(() => toast(tr('已複製連結')), () => prompt(tr('複製連結'), url)); } catch (e) { prompt(tr('複製連結'), url); } };
  $('.srx-dl').focus();
  return close;
}
