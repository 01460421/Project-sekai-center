/* ---------- 播放器的附加功能（js/amp.js 掛上播放器時載入） ----------
   · 睡眠定時器：15／30／45／60／90 分鐘後，或「這首播完」就停。時間到先花 8 秒把音量淡出再暫停，音量再調回原本的。
     引擎接歌前會先問 A._stopEnd（有掛就不接下一首、停在這首結尾），所以剛好碰到換歌也一定會停，下一首不會先響一下。
     計時中「正在播放」頂端有一顆小膠囊顯示剩下的時間，點了可以取消；重新整理就不算了（不存）。
   · 播放清單分享連結：清單名稱與曲目 id 直接放在網址（app.html?pln=名稱&pli=1.2.1a…，id 用 36 進位），不經伺服器。
     開連結的人會看到「收到分享的播放清單」：匯入成自己的清單、直接播放，或不用了。
     網址參數由 js/app.js 開站時先收起來（_plShareQ），換頁改網址之前就拿到了。 */
let A = null, H = null;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tr = x => (H && H.tr ? H.tr(x) : x);
const CSS = `.amp-slp{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;margin:0 auto 0 8px;border:1px solid rgba(255,255,255,.28);border-radius:var(--r-pill);background:rgba(0,0,0,.22);color:#fff;font:700 12.5px/1 var(--font-num,ui-monospace,monospace);cursor:pointer;backdrop-filter:blur(8px)}
.amp-slp svg{width:14px;height:14px}
.amp-slp[hidden]{display:none}
.amp-slpm{position:fixed;z-index:2147483000;min-width:210px;padding:6px;border-radius:14px;background:rgba(28,30,40,.96);color:#fff;box-shadow:0 12px 40px rgba(0,0,0,.45);backdrop-filter:blur(14px)}
.amp-slpm .lbl{font-size:11.5px;font-weight:800;opacity:.65;padding:6px 10px 4px}
.amp-slpm button{display:block;width:100%;text-align:left;min-height:40px;padding:8px 12px;border:0;border-radius:9px;background:none;color:inherit;font:inherit;font-size:14px;cursor:pointer}
.amp-slpm button:hover,.amp-slpm button:focus-visible{background:rgba(255,255,255,.1)}
.amp-slpm button[aria-checked="true"]{color:#7fd6ff;font-weight:800}
.amp-shr{margin:0 0 14px;padding:12px;border-radius:14px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16)}
.amp-shr b{display:block;font-size:15px;margin-bottom:2px}
.amp-shr p{margin:0 0 10px;font-size:12.5px;opacity:.75}
.amp-shr .r{display:flex;gap:8px;flex-wrap:wrap}`;
const IC_MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>';

/* ================= 睡眠定時器 ================= */
let slp = null, slpT = 0, slpMenu = null;   // slp: { end: ms }、{ song: key }，或時間到正在淡出 { off: 音源 }
const curKey = () => { try { const q = A._queue, s = (q && q[A._qIdx]) || A._cur; return s ? String(s.id) : String((A._audio && A._audio._abn) || ''); } catch (e) { return ''; } };
const playingNow = () => !!(A && A.state && A.state.playAbn);
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
export const sleepOn = () => !!slp;
export function sleepLabel() {
  if (!slp) return tr('睡眠定時器');
  if (slp.off) return tr('正在淡出，馬上停止播放');
  return slp.song ? tr('睡眠定時器：這首播完就停') : tr('睡眠定時器：剩 {0}').replace('{0}', mmss(slp.end - Date.now()));
}
/* 收掉計時；引擎停好才呼叫 */
function done(msg) { slp = null; clearInterval(slpT); slpT = 0; A._stopEnd = null; paint(); if (msg) { try { window.__bgmHold = 1; } catch (e) {} } /* 定時器停的：全站背景音樂（js/bgm.js）不要接著響 */ if (msg && H.toast) H.toast(tr(msg)); }
function stopNow() {
  const a = A && A._audio;
  if (!a || !playingNow()) return done();
  const v0 = typeof a.volume === 'number' ? a.volume : 1, me = slp = { off: a };   // 淡出完、真的暫停了才算結束
  const fin = () => { if (slp !== me) return; if (playingNow()) { try { A._plCtl('pause'); } catch (e) {} } setTimeout(() => { try { a.volume = v0; } catch (e) {} }, 200); done('睡眠定時器時間到，已暫停播放'); };
  me.fin = fin; A._stopEnd = fin; paint();
  if (A._fadeTo) A._fadeTo(a, 0, 8, fin); else fin();
}
function tick() {
  if (!slp) return;
  if (slp.off) { if (!playingNow()) done(); else if (A._audio !== slp.off) slp.fin(); return; }   // 淡出中自己按了暫停就不用再管；淡出中換了歌，對新的那首也要停
  if (slp.end) { if (Date.now() >= slp.end) return stopNow(); }
  else slp.song = curKey();   // 自己換了歌：改成新的這首播完就停
  paint();
}
export function setSleep(v) {
  if (slp && slp.off && A._audio === slp.off && A._fadeTo) A._fadeTo(slp.off, (A._AC || {}).vol || .88, .4);   // 正在淡出時改設定：音量先拉回來
  clearInterval(slpT); slpT = 0; A._stopEnd = null;
  if (!v) { slp = null; paint(); if (H.toast) H.toast(tr('已取消睡眠定時器')); return; }
  slp = v === 'song' ? { song: curKey() } : { end: Date.now() + v * 60000 };
  if (slp.song) A._stopEnd = () => done('這首播完了，已暫停播放');
  slpT = setInterval(tick, 500);
  paint();
  if (H.toast) H.toast(v === 'song' ? tr('這首播完就停') : tr('{0} 分鐘後停止播放').replace('{0}', v));
}
/* 頂端的小膠囊：正在播放開著才有；amp.js 每次同步畫面也會叫 */
export function paint() {
  const f = document.querySelector('.amp-full'); if (!f) return;
  let p = f.querySelector('.amp-slp');
  if (!slp) { if (p) p.hidden = true; return; }
  if (!p) {
    const top = f.querySelector('.amp-top'); if (!top) return;
    p = document.createElement('button'); p.type = 'button'; p.className = 'amp-slp';
    p.addEventListener('click', e => { e.stopPropagation(); openSleepMenu(p); });
    const more = top.querySelector('.amp-more'); top.insertBefore(p, more || null);
  }
  p.hidden = false;
  const txt = slp.off ? '0:00' : slp.song ? tr('這首播完') : mmss(slp.end - Date.now());
  if (p._t !== txt) { p._t = txt; p.innerHTML = IC_MOON + '<span>' + esc(txt) + '</span>'; p.setAttribute('aria-label', sleepLabel() + '，' + tr('按一下調整或取消')); }
}
export function closeSleepMenu() { if (!slpMenu) return false; { slpMenu.remove(); slpMenu = null; document.removeEventListener('pointerdown', outside, true); } return true; }
const outside = e => { if (slpMenu && !slpMenu.contains(e.target)) closeSleepMenu(); };
export function openSleepMenu(anchor) {
  if (slpMenu) return closeSleepMenu();
  const r = anchor.getBoundingClientRect(), m = document.createElement('div');
  m.className = 'amp-slpm'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', tr('睡眠定時器'));
  const cur = !slp ? 0 : slp.song ? 'song' : null;
  const opts = [[15, tr('{0} 分鐘').replace('{0}', 15)], [30, tr('{0} 分鐘').replace('{0}', 30)], [45, tr('{0} 分鐘').replace('{0}', 45)], [60, tr('1 小時')], [90, tr('1.5 小時')], ['song', tr('這首播完就停')]];
  m.innerHTML = `<div class="lbl">${esc(slp ? sleepLabel() : tr('多久後停止播放？'))}</div>`
    + opts.map(([v, n]) => `<button type="button" role="menuitemradio" aria-checked="${cur === v}" data-v="${v}">${esc(n)}</button>`).join('')
    + (slp ? `<button type="button" role="menuitem" data-v="0">${esc(tr('取消定時'))}</button>` : '');
  (anchor.closest('.amp-full') || document.body).appendChild(m);
  const w = m.offsetWidth || 220, h = m.offsetHeight || 300;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
  m.style.top = (r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
  m.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); closeSleepMenu(); const v = b.dataset.v; setSleep(v === 'song' ? 'song' : +v); });
  m.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeSleepMenu(); try { anchor.focus(); } catch (er) {} } });
  slpMenu = m; setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  try { (m.querySelector('[aria-checked="true"]') || m.querySelector('button')).focus(); } catch (e) {}
}

/* ================= 播放清單分享連結 ================= */
export function shareUrl(pl) {
  const ids = (pl.ids || []).filter(id => +id > 0).slice(0, 200).map(id => (+id).toString(36)).join('.');
  const q = new URLSearchParams(); q.set('pln', String(pl.name || '').slice(0, 30)); q.set('pli', ids);
  return location.origin + '/app.html?' + q.toString();
}
export async function share(pl) {
  if (!pl || !(pl.ids || []).length) { if (H.toast) H.toast(tr('清單是空的，先加幾首歌再分享')); return; }
  let url = shareUrl(pl); if (pl.vo && H.io) { try { url = await H.io('urlOf', pl); } catch (e) {} } const title = tr('播放清單「{0}」').replace('{0}', pl.name);
  try { if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ title, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); if (H.toast) H.toast(tr('已複製分享連結，貼給朋友就能匯入')); }
  catch (e) { prompt(tr('複製這個連結分享給朋友：'), url); }
}
export function parseShare(q) {
  if (!q || !q.i) return null;
  const ids = String(q.i).split('.').map(x => parseInt(x, 36)).filter(n => n > 0 && n < 1e6);
  return ids.length ? { name: String(q.n || '').trim().slice(0, 30), ids: [...new Set(ids)].slice(0, 200) } : null;
}
/* 開了分享連結：曲庫載好後打開播放清單面板，最上面問要不要匯入 */
async function offerImport() {
  const q = A._plShareQ, got = parseShare(q); A._plShareQ = null; if (!got) return;
  try { await (A.loadSongs && A.loadSongs()); } catch (e) {}
  for (let i = 0; i < 40 && !((A.state.songs || []).length); i++) await new Promise(r => setTimeout(r, 250));
  let own = null; if (q.v && H.io) own = await H.io('openShared', q).catch(() => null);   // 有附演唱版本（js/ampio.js）；載不到就只帶歌
  const list = own ? own.songs : got.ids.map(H.songById).filter(Boolean);
  if (!list.length) { if (H.toast) H.toast(tr('分享的播放清單裡的歌這裡都找不到')); return; }
  H.openFull('pl');
  setTimeout(() => {
    const side = document.querySelector('.amp-full .amp-side'); if (!side) return;
    const box = document.createElement('div'); box.className = 'amp-shr'; box.setAttribute('role', 'region'); box.setAttribute('aria-label', tr('收到分享的播放清單'));
    const name = got.name || tr('分享的清單');
    box.innerHTML = `<b>${esc(tr('收到分享的播放清單'))}：${esc(name)}</b><p>${esc(tr('{0} 首').replace('{0}', list.length))}${list.length < got.ids.length ? ' · ' + esc(tr('有 {0} 首這裡找不到，已略過').replace('{0}', got.ids.length - list.length)) : ''}</p>
      <div class="r"><button type="button" class="amp-btn" data-s="imp" style="margin:0">${esc(tr('匯入成我的清單'))}</button><button type="button" class="amp-btn ghost" data-s="play" style="margin:0">${esc(tr('直接播放'))}</button><button type="button" class="amp-btn ghost" data-s="no" style="margin:0">${esc(tr('不用了'))}</button></div>`;
    side.prepend(box);
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-s]'); if (!b) return; e.stopPropagation();
      const a = b.dataset.s; box.remove();
      if (a === 'imp' && own) { const r = own.save(name); if (r) H.openPl(r[0]); }
      else if (a === 'imp') { const p = H.newPl(name); if (!p) return; H.addToPl(p.id, list.map(s => s.id)); H.openPl(p.id); }
      else if (a === 'play') H.playList(list, 0);
    });
    try { box.querySelector('button').focus({ preventScroll: true }); } catch (e) {}
  }, 350);
}

export function init(app, helpers) {
  A = app; H = helpers || {};
  if (!document.getElementById('amp-x-css')) { const st = document.createElement('style'); st.id = 'amp-x-css'; st.textContent = CSS; document.head.appendChild(st); }
  if (A._plShareQ) offerImport();
}
