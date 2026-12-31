/* ---------- 最近播放與聆聽回顧的畫面：打開曲庫面板才載（js/ampext.js 登記），資料在 js/amphist.js ----------
   init(H, hist)、strip(el) 曲庫裡的「最近播放」、openRecap() 回顧、openRecent() 完整紀錄、summary(期間) 給指令用。 */
import { el, btn, icon, img, row, css, open, cover } from '/js/ampsheet.js?v=2bb7533bfa';
let H = null, A = null, C = null, tr = x => x, VOC = null, range = 'month';
const RG = { week: '本週', month: '本月', year: '今年', all: '全部' }, HUMAN = ['ln', 'mmj', 'vbs', 'wxs', 'n25'];
const imp = f => import(new URL('/data/' + f + '?v=' + ((window.SC_DATA_V || {})[f] || new Date().toISOString().slice(0, 10)), location.origin).href);
const f1 = (s, ...v) => { let t = tr(s); v.forEach((x, i) => { t = t.replace('{' + i + '}', () => String(x)); }); return t; };
/* 秒 → 幾分鐘／幾小時 */
export const dur = s => { const m = Math.round(s / 60); return s < 60 ? f1('{0} 秒', Math.round(s)) : m < 60 ? f1('{0} 分鐘', m) : m % 60 ? f1('{0} 小時 {1} 分', Math.floor(m / 60), m % 60) : f1('{0} 小時', m / 60); };
const when = t => { const d = new Date(t * 1000), n = new Date(), k = C.dayKey(d), hm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2), y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1); return k === C.dayKey(n) ? tr('今天') + ' ' + hm : k === C.dayKey(y) ? tr('昨天') + ' ' + hm : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm; };
const uName = u => { const o = A.UNITS && A.UNITS[u]; return o ? tr(o.full || o.n) : u; }, cName = c => tr((A.charShort && A.charShort(c)) || '#' + c);
/* 回顧要的排行（純計算） */
export function ranks(o, songs, voc) {
  const by = {}, u = {}, cp = {}, ch = {}, add = (m, k, s) => { if (k) m[k] = (m[k] || 0) + s; }, top = (m, n) => Object.keys(m).map(k => [k, m[k]]).sort((a, b) => b[1] - a[1]).slice(0, n), idx = {}; songs.forEach(s => { idx[s.id] = s; });
  Object.keys(o.songs).forEach(a => {
    const v = o.songs[a], s = idx[v[0]], b = by[v[0]] || (by[v[0]] = [0, 0]); b[0] += v[1]; b[1] += v[2]; if (!s) return;
    const hu = (s.units || []).filter(x => HUMAN.indexOf(x) >= 0); (hu.length ? hu : ['vs']).forEach(x => add(u, x, v[1])); add(cp, s.composer && s.composer !== '-' ? s.composer : '', v[1]);
    const r = ((voc || {})[v[0]] || []).filter(x => x[0] === a)[0]; if (r) (r[3] || []).forEach(c => add(ch, c, v[1]));
  });
  return { count: Object.keys(by).length, songs: Object.keys(by).filter(k => idx[k] && by[k][1] > 0).sort((a, b) => by[b][1] - by[a][1] || by[b][0] - by[a][0]).slice(0, 10).map(k => ({ s: idx[k], sec: by[k][0], n: by[k][1] })), units: top(u, 5), comps: top(cp, 5), chars: top(ch, 5) };
}
async function calc(r) { if (!VOC) try { VOC = (await imp('karaoke-index.js')).VOC || {}; } catch (e) {} const o = C.sum(r); return Object.assign(o, ranks(o, H.songs(), VOC), { streak: C.streak() }); }

/* 指令與 AI 用：只有彙總與歌名 */
export async function summary(r) { const o = await calc(RG[r] ? r : 'month'); return { range: RG[r] ? r : 'month', minutes: Math.round(o.sec / 60), plays: o.n, songs: o.n ? o.songs.slice(0, 5).map(x => ({ id: x.s.id, title: x.s.title, plays: x.n })) : [], units: o.units.slice(0, 3).map(x => uName(x[0])), composers: o.comps.slice(0, 3).map(x => x[0]), singers: o.chars.slice(0, 3).map(x => cName(+x[0])), days: o.streak.now }; }
/* 從紀錄挑出來的歌都帶 _h：使用者沒允許時，交給 AI 的狀態不附歌名（js/aplay.js 的 veil） */
const mark = l => l.map(s => Object.assign({}, s, { _h: 1 }));
export const topSongs = async (r, n) => mark((await calc(r || 'month')).songs.slice(0, n || 10).map(x => x.s));
export const recentSongs = n => mark(C.recent(n || 40).map(x => H.songById(x.id)).filter(s => s && H.playable(s)));

/* ---- 曲庫裡的一排 ---- */
export function strip(box) {
  css(); const l = recentSongs(12), h = el('div', 'amp-h'); h.style.marginTop = '22px'; h.appendChild(el('b', '', tr('最近播放'))); const r = btn(tr('我的聆聽回顧'), () => openRecap(), true); r.style.margin = '0'; r.dataset.k = 'recap'; h.appendChild(r); box.appendChild(h);
  if (!l.length) { box.appendChild(el('p', 'amp-note', tr(C.isOn() ? '聽過的歌會出現在這裡，只存在這台裝置。' : '聆聽紀錄關著，可以在「我的聆聽回顧」打開。'))); return; }
  const g = el('div', 'amp-strip'); l.forEach((s, i) => { const b = el('button'); b.type = 'button'; b.appendChild(img(H, s)); b.appendChild(el('b', '', s.title)); b.setAttribute('aria-label', f1('播放《{0}》', s.title)); b.addEventListener('click', () => H.playList(l, i)); g.appendChild(b); }); box.appendChild(g);
  const a = el('div', 'amp-fl'); a.appendChild(btn(tr('照順序再聽一次'), () => H.playList(recentSongs(40), 0), true)); a.appendChild(btn(tr('全部紀錄'), () => openRecent(), true)); box.appendChild(a);
}
/* ---- 每一筆，可以單筆刪除 ---- */
export function openRecent() {
  let n = 50;
  return open(H, { title: tr('播放紀錄'), paint(b, sh) {
    const l = C.recent(n + 1, true); if (!l.length) { b.appendChild(el('p', 'amp-note', tr('還沒有紀錄'))); return; }
    l.slice(0, n).forEach((x, i) => { const s = H.songById(x.id) || { id: x.id, title: '#' + x.id }, d = icon(H.IC.x, f1('刪除《{0}》這筆紀錄', s.title), () => { const u = C.del(x.t, x.id); sh.paint(); H.toast(tr('已刪除這筆紀錄'), 6000, () => { u(); if (sh.el.isConnected) sh.paint(); }); }); d.dataset.k = 'd' + i;
      b.appendChild(row(H, s, { sub: when(x.t) + ' · ' + dur(x.sec) + (x.flag === 2 ? ' · ' + tr('跳過') : ''), act: () => { if (H.playable(s)) H.playList(mark([s]), 0); }, btns: [d] })); });
    if (l.length > n) { const m = btn(tr('看更多'), () => { n += 100; sh.paint(); }, true); m.dataset.k = 'more'; b.appendChild(m); }
  } });
}
/* ---- 回顧 ---- */
const CSS = `.amp-rcs{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:4px 0 8px}.amp-rcs div{padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.09)}.amp-rcs b{display:block;font-size:21px;font-weight:800;line-height:1.25}.amp-rcs span{font-size:12.5px;color:rgba(255,255,255,.75)}
.amp-rcb{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;padding:7px 0;font-size:14px}.amp-rcb b{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.amp-rcb span{font-size:12.5px;color:rgba(255,255,255,.75)}.amp-rcb i{grid-column:1/-1;height:6px;border-radius:0 3px 3px 0;background:#8fb4ff}
.amp-rch{display:flex;align-items:flex-end;gap:2px;height:96px;margin-top:6px;border-bottom:1px solid rgba(255,255,255,.3)}.amp-rch i{flex:1;min-width:0;border-radius:3px 3px 0 0;background:#8fb4ff}.amp-rcx{display:flex;justify-content:space-between;margin-top:4px;font-size:12px;color:rgba(255,255,255,.7)}`;
const DP = [[5, '清晨'], [11, '中午'], [14, '下午'], [18, '晚上'], [23, '深夜']];
function part(h) { let m = 0; h.forEach((v, i) => { if (v > h[m]) m = i; }); return m < 5 ? '深夜' : m < 11 ? '早上' : (DP.filter(x => m >= x[0]).pop() || DP[0])[1]; }
export function openRecap(r) {
  if (RG[r]) range = r; if (!document.getElementById('amp-rc-css')) { const s = el('style'); s.id = 'amp-rc-css'; s.textContent = CSS; document.head.appendChild(s); }
  let o = null, tok = 0, ask = false;
  const go = async sh => { const k = ++tok, x = await calc(range); if (k === tok && sh.el.isConnected) { o = x; sh.paint(); } };
  const sh = open(H, { title: tr('我的聆聽回顧'), cls: 'amp-rcw', paint(b, sh) {
    const g = el('div', 'amp-fl'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', tr('期間')); Object.keys(RG).forEach(k => { const x = btn(tr(RG[k]), () => { range = k; go(sh); }, range !== k); x.setAttribute('aria-pressed', String(range === k)); x.dataset.k = 'r-' + k; g.appendChild(x); }); b.appendChild(g);
    if (!o) b.appendChild(el('p', 'amp-note', tr('整理中…')));
    else if (o.sec < 1) b.appendChild(el('p', 'amp-note', tr(C.isOn() ? '這段時間還沒有紀錄，多聽幾首就會出現。' : '聆聽紀錄關著，打開後才會開始累積。')));
    else full(b, o);
    b.appendChild(el('div', 'amp-sub', tr('紀錄與隱私'))); b.appendChild(el('p', 'amp-note', tr('紀錄只存在這台裝置，不會上傳，也不會跟著備份或同步。')));
    tog(b, 'on', tr('記錄我聽的歌'), '', C.isOn(), v => { C.setOn(v); sh.paint(); });
    tog(b, 'ai', tr('讓 AI 看我的回顧'), tr('打開後，你問 AI 時會把歌名和次數放進對話'), C.aiOk(), v => { C.setAi(v); sh.paint(); });
    const c = el('div', 'amp-fl'), a = btn(tr('看全部紀錄'), () => openRecent(), true); a.dataset.k = 'all'; c.appendChild(a);
    if (ask) { c.appendChild(el('span', 'amp-note', tr('確定清除全部紀錄？'))); const y = btn(tr('清除'), () => { ask = false; const u = C.clear(); go(sh); H.toast(tr('已清除聆聽紀錄'), 8000, () => { u(); if (sh.el.isConnected) go(sh); }); }), n = btn(tr('取消'), () => { ask = false; sh.paint(); }, true); y.dataset.k = 'clr'; c.appendChild(y); c.appendChild(n); }
    else { const x = btn(tr('清除全部紀錄'), () => { ask = true; sh.paint(); }, true); x.dataset.k = 'clr'; c.appendChild(x); } b.appendChild(c);
  } });
  if (sh) go(sh); return sh;
}
function tog(b, k, t, note, v, f) { const x = el('button', 'amp-tg'), s = el('span', '', t); x.type = 'button'; x.dataset.k = k; x.setAttribute('role', 'switch'); x.setAttribute('aria-checked', String(v)); if (note) s.appendChild(el('small', '', note)); x.appendChild(s); x.appendChild(el('i', '', tr(v ? '開' : '關'))); x.addEventListener('click', () => f(!v)); b.appendChild(x); }
const stats = o => [[dur(o.sec), tr('聽了多久')], [f1('{0} 次', o.n), tr('播放次數')], [f1('{0} 首', o.count), tr('不同的歌')], [f1('{0} 天', o.streak.now), f1('連續聽歌（最長 {0} 天）', o.streak.best)]];
function full(b, o) {
  const g = el('div', 'amp-rcs'); stats(o).forEach(x => { const d = el('div'); d.appendChild(el('b', '', x[0])); d.appendChild(el('span', '', x[1])); g.appendChild(d); }); b.appendChild(g);
  const a = el('div', 'amp-fl'), l = o.songs.filter(x => H.playable(x.s)).map(x => x.s); if (l.length) { a.appendChild(btn(tr('播放最常聽的'), () => H.playList(mark(l), 0))); } const sv = btn(tr('存成圖片'), async () => { sv.disabled = true; try { await save(o); } catch (e) { H.toast(tr('圖片存不了，請再試一次')); } sv.disabled = false; }, true); sv.dataset.k = 'save'; a.appendChild(sv); b.appendChild(a);
  if (o.songs.length) { b.appendChild(el('div', 'amp-sub', tr('最常聽的歌'))); o.songs.slice(0, 5).forEach((x, i) => b.appendChild(row(H, x.s, { sub: f1('{0} 次', x.n) + ' · ' + dur(x.sec), act: () => H.playList(mark(o.songs.map(y => y.s)), i) }))); }
  const bars = (t, l, nm) => { if (!l.length) return; b.appendChild(el('div', 'amp-sub', t)); l.forEach(x => { const d = el('div', 'amp-rcb'), i = el('i'); i.style.width = Math.max(2, x[1] / l[0][1] * 100) + '%'; d.appendChild(el('b', '', nm(x[0]))); d.appendChild(el('span', '', dur(x[1]))); d.appendChild(i); b.appendChild(d); }); };
  bars(tr('最常聽的團體'), o.units, uName); bars(tr('最常聽的作曲家'), o.comps, x => x); bars(tr('最常聽的歌手'), o.chars, x => cName(+x));
  const m = Math.max.apply(null, o.h); if (m > 0) { b.appendChild(el('div', 'amp-sub', tr('什麼時候聽'))); b.appendChild(el('p', 'amp-note', f1('你最常在{0}聽歌', tr(part(o.h))))); const c = el('div', 'amp-rch'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', o.h.map((v, i) => (v >= 60 ? f1('{0} 點', i) + ' ' + dur(v) : '')).filter(Boolean).join('、')); o.h.forEach((v, i) => { const x = el('i'); x.style.height = (v ? Math.max(3, v / m * 100) : 0) + '%'; x.title = f1('{0} 點', i) + ' ' + dur(v); c.appendChild(x); }); b.appendChild(c); const ax = el('div', 'amp-rcx'); ['0', '6', '12', '18', '24'].forEach(x => ax.appendChild(el('span', '', f1('{0} 點', x)))); b.appendChild(ax); }
}
/* ---- 存成圖片：封面抓不到就用色塊 ---- */
const load = u => new Promise(r => { if (!u) return r(null); const i = new Image(), t = setTimeout(() => r(null), 4000); i.crossOrigin = 'anonymous'; i.onload = () => { clearTimeout(t); r(i); }; i.onerror = () => { clearTimeout(t); r(null); }; i.src = u; });
export async function draw(o) {
  const W = 1080, n = Math.min(5, o.songs.length), HH = 560 + n * 136 + 150, cv = document.createElement('canvas'), g = cv.getContext('2d'), F = 'system-ui,-apple-system,"Noto Sans TC","PingFang TC","Hiragino Sans",sans-serif'; cv.width = W; cv.height = HH;
  const im = await Promise.all(o.songs.slice(0, n).map(x => load(cover(H, x.s)))), t = (s, x, y, z, w, c, mw) => { g.font = w + ' ' + z + 'px ' + F; g.fillStyle = c; s = String(s); if (mw && g.measureText(s).width > mw) { while (s && g.measureText(s + '…').width > mw) s = s.slice(0, -1); s += '…'; } g.fillText(s, x, y); };
  g.fillStyle = '#1b1a25'; g.fillRect(0, 0, W, HH); t(tr('我的聆聽回顧'), 64, 112, 52, 800, '#fff', W - 128); t(tr(RG[range]) + '　' + new Date().toLocaleDateString(), 64, 164, 30, 500, 'rgba(255,255,255,.75)');
  stats(o).forEach((x, i) => { const X = 64 + (i % 2) * 486, Y = 200 + Math.floor(i / 2) * 142; g.fillStyle = '#2b2a38'; g.fillRect(X, Y, 466, 122); t(x[0], X + 26, Y + 58, 42, 800, '#fff', 416); t(x[1], X + 26, Y + 98, 26, 500, 'rgba(255,255,255,.75)', 416); });
  t(tr('最常聽的歌'), 64, 536, 34, 800, '#fff'); const col = ['#5b7fd6', '#3f9d8a', '#c77a3a', '#a65fb8', '#c65770'];
  o.songs.slice(0, n).forEach((x, i) => { const Y = 560 + i * 136; if (im[i]) { try { g.drawImage(im[i], 64, Y, 116, 116); } catch (e) {} } else { g.fillStyle = col[i]; g.fillRect(64, Y, 116, 116); t(String(i + 1), 104, Y + 78, 54, 800, '#fff'); } t(x.s.title, 208, Y + 52, 36, 800, '#fff', W - 272); t(f1('{0} 次', x.n) + ' · ' + dur(x.sec), 208, Y + 94, 27, 500, 'rgba(255,255,255,.75)'); });
  t([o.units[0] && uName(o.units[0][0]), o.comps[0] && o.comps[0][0], o.chars[0] && cName(+o.chars[0][0])].filter(Boolean).join('　'), 64, HH - 88, 30, 700, '#fff', W - 128); t('SEKAI CENTER', 64, HH - 42, 24, 700, 'rgba(255,255,255,.6)'); return cv;
}
async function save(o) {
  const cv = await draw(o), blob = await new Promise((r, j) => { try { cv.toBlob(b => (b ? r(b) : j(new Error('blob'))), 'image/png'); } catch (e) { j(e); } }), name = 'my-music-' + range + '.png', dl = () => { const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); H.toast(tr('已存成圖片')); };
  let f = null; try { f = new File([blob], name, { type: 'image/png' }); } catch (e) {}
  if (f && matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e && e.name === 'AbortError') return; } } dl();
}
export function init(h, hist) { if (H) return; H = h; A = h.A; tr = h.tr; C = hist; }
