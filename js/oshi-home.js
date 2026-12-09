/* ---------- 首頁的「推角」小卡（js/gx.js 有推角時開站閒下來才載，區塊 id＝oshi） ----------
   不改首頁排版：用 window.scHomeReg('oshi', '推角') 把區塊 id 註冊進 app.HOME_BLOCKS，「自訂首頁」就能排序／隱藏它；
   主程式 renderVals 算出的 homeOrd.oshi／homeShow.oshi 決定位置（CSS order）與顯示，卡片本身由這裡畫進首頁的直欄容器。
   內容：推角頭像（多位時一排）、最近的一個卡池／活動倒數、最近的生日倒數；點卡片打開「我的推角」（js/gx.js 的 [data-oshi] 委派）。
   只用開站就有的資料（卡池表 state.gachas；活動資料 state.evInfo 有載過才用），不為了這張小卡多抓檔案。 */
const DAY = 864e5, SEP = /[,，、\/\s]+/;
const BDAY = { 1: [8, 11], 2: [5, 9], 3: [10, 27], 4: [1, 8], 5: [4, 14], 6: [10, 5], 7: [3, 19], 8: [12, 6], 9: [3, 2], 10: [7, 26], 11: [11, 12], 12: [5, 25], 13: [5, 17],
  14: [9, 9], 15: [7, 20], 16: [6, 24], 17: [2, 10], 18: [1, 27], 19: [4, 30], 20: [8, 27], 21: [8, 31], 22: [12, 27], 23: [12, 27], 24: [1, 30], 25: [11, 5], 26: [2, 17] };   // 同 js/oshi.js
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
function ids() {
  const p = +get('sekai-oshi'); if (!(p >= 1 && p <= 26)) return [];
  let l = []; try { l = JSON.parse(get('sekai-oshi-list') || '[]'); } catch (e) {}
  return [...new Set([p].concat((Array.isArray(l) ? l : []).map(Number).filter(v => v >= 1 && v <= 26)))].slice(0, 5);
}
const CSS = `
.oh-card{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;border:1px solid var(--border);border-left:5px solid var(--oh-c,var(--accent));border-radius:var(--r-lg);background:var(--card);box-shadow:var(--sh-sm);color:var(--text);font:inherit;text-align:left;cursor:pointer;min-width:0}
.oh-card:hover{border-color:color-mix(in oklab,var(--oh-c,var(--accent)) 45%,var(--border))}
.oh-card:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.oh-sd{display:flex;flex:none}
.oh-sd img{width:44px;height:44px;object-fit:contain;border-radius:50%;background:color-mix(in oklab,var(--c) 22%,var(--card-2));border:2px solid var(--card);margin-left:-14px}
.oh-sd img:first-child{margin-left:0}
.oh-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.oh-t small{font-size:12px;font-weight:800;color:var(--text-3)}
.oh-t b{font-size:14px;font-weight:800;line-height:1.4;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.oh-t span{font-size:12.5px;color:var(--text-2);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.oh-go{flex:none;width:20px;height:20px;color:var(--text-3)}
`;
let A = null, node = null, sig = '', raf = 0, last = null;
const tr = s => { try { return A._introTr ? A._introTr(s) : s; } catch (e) { return s; } };
const F = (t, ...a) => A.fmt(tr(t), ...a);
const short = id => { try { return tr(A.chS ? A.chS(id) : A.charShort(id)) || '#' + id; } catch (e) { return '#' + id; } };
function left(ms) { const d = Math.floor(ms / DAY), h = Math.floor(ms % DAY / 36e5); return d ? F('{0} 天 {1} 小時', d, h) : F('{0} 小時', Math.max(1, h)); }

/* 最近的一件事：進行中的排前面（照結束時間），再來是即將開始的（照開始時間） */
function next(list, now) {
  const set = new Set(list), C = A.CHARA_ID || {}, out = [];
  ((A.state && A.state.gachas) || []).forEach(g => {
    const who = [...new Set(String(g.ch || '').split(SEP).map(x => C[x.trim()]).filter(c => set.has(c)))]; if (!who.length) return;
    const a = A.pd(g.s), b = A.pd(g.e); if (!a || !b || b.getFullYear() >= 2090) return;
    const s = a.getTime(), e = b.getTime() + DAY; if (e <= now) return;
    out.push({ s, e, who, n: A.gn ? A.gn(g.n) : g.n, k: tr('卡池') });
  });
  const ei = A.state && A.state.evInfo && A.state.evInfo.ev;
  (ei || []).forEach(r => {
    if (r[6] <= now) return;
    const who = [...new Set((r[12] || []).map(x => x[0]).concat((r[15] || []).map(x => x[1])))].filter(c => set.has(c)); if (!who.length) return;
    out.push({ s: r[5], e: r[6], who, n: r[1], k: tr('活動') });
  });
  const rank = x => (x.s <= now ? 0 : 1);
  out.sort((a, b) => rank(a) - rank(b) || (rank(a) ? a.s - b.s : a.e - b.e));
  return out[0] || null;
}
function bday(list, now) {
  const d = new Date(now), t0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  let best = null;
  list.forEach(id => {
    const b = BDAY[id]; if (!b) return;
    let t = new Date(d.getFullYear(), b[0] - 1, b[1]).getTime(); if (t < t0) t = new Date(d.getFullYear() + 1, b[0] - 1, b[1]).getTime();
    const days = Math.round((t - t0) / DAY);
    if (!best || days < best.days) best = { id, days };
  });
  return best;
}
function html(list, now) {
  const C = A.CHARA_COLOR || {}, x = next(list, now), b = bday(list, now);
  const what = x ? (x.s <= now ? F('{0}「{1}」剩 {2}', x.k, x.n, left(x.e - now)) : F('{0}「{1}」{2}後開始', x.k, x.n, left(x.s - now))) : tr('最近沒有推角的卡池或活動');
  const bd = b ? (b.days ? F('{0}的生日還有 {1} 天', short(b.id), b.days) : F('今天是{0}的生日', short(b.id))) : '';
  return '<button type="button" class="oh-card" data-oshi="1" style="--oh-c:' + (C[list[0]] || 'var(--accent)') + '" aria-label="' + esc(tr('打開我的推角')) + '">'
    + '<span class="oh-sd">' + list.slice(0, 3).map(id => '<img src="/img/gx/sd_' + id + '.webp" alt="" width="44" height="44" loading="lazy" style="--c:' + (C[id] || '#888') + '">').join('') + '</span>'
    + '<span class="oh-t"><small>' + esc(tr('我的推角') + ' · ' + list.map(short).join('、')) + '</small><b>' + esc(what) + '</b>' + (bd ? '<span>' + esc(bd) + '</span>' : '') + '</span>'
    + '<svg class="oh-go" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>';
}
/* 首頁的直欄容器：頂列（搜尋＋自訂首頁）的上一層 */
const box = () => { const s = document.querySelector('.home-search'); return s && s.parentElement && s.parentElement.parentElement; };
function sync() {
  raf = 0;
  const s = A.state || {}, o = last || {};
  if (s.page !== 'home') return;
  const c = box(); if (!c) return;
  const list = ids(), show = list.length > 0 && !(o.homeShow && o.homeShow.oshi === false);
  if (!node) { node = document.createElement('div'); node.id = 'oshi-home'; }
  if (node.parentElement !== c) c.appendChild(node);
  node.hidden = !show;
  node.style.order = o.homeOrd && o.homeOrd.oshi != null ? String(o.homeOrd.oshi) : '99';
  if (!show) return;
  const now = Date.now(), k = [list.join(), (s.gachas || []).length, s.evInfo ? 1 : 0, s.lang, s.srv, Math.floor(now / 6e4)].join('|');
  if (k === sig && node.firstChild) return;
  sig = k; node.innerHTML = html(list, now);
}
const kick = () => { if (!raf) raf = requestAnimationFrame(sync); };
export function mount(app) {
  if (!app || app.__oshiHome || typeof app.renderVals !== 'function') return;
  A = app; app.__oshiHome = true;
  try { const st = document.createElement('style'); st.id = 'oshi-home-css'; st.textContent = CSS; document.head.appendChild(st); } catch (e) {}
  const rv = app.renderVals;
  app.renderVals = function () { const o = rv.apply(this, arguments); last = o; kick(); return o; };   // render 之後再對位置（homeOrd／homeShow 是主程式算好的）
  if (window.scHomeReg) window.scHomeReg('oshi', '推角');
  addEventListener('sekai-oshi', () => { sig = ''; kick(); });
  setInterval(() => { if (!document.hidden) kick(); }, 60000);   // 倒數一分鐘對一次
  kick();
}
