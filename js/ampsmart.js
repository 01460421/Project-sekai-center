/* ---------- 智慧清單：打開曲庫面板才載（js/ampext.js 登記） ----------
   只存條件、不存歌：打開或播放時重新挑，新歌上線、收藏變了、聽過了，內容自動跟著變。
   規則 { all: [{ f, v }], sort, limit }，欄位與值都走白名單（clean），存在 localStorage 'sekai-amp-smart'（最多 10 個）。
   欄位：unit [團體…] 任一　ch [角色…] 任一　oshi 1 推角唱的　comp 作曲家含這幾個字　bpm／len（秒）／mas（MASTER 等級）／year [從, 到]（0＝不限）
         orig 1 原創 0 既有曲　av 1 有 0 沒有 Another Vocal　fav 1 收藏　n [次數從, 到]　idle 幾天沒聽了（要聽過）
   上半段（到「畫面」）是純函式，node 直接測。 */
const KEY = 'sekai-amp-smart', MAX = 10, LIM = 200, UN = ['ln', 'mmj', 'vbs', 'wxs', 'n25', 'vs'], HUMAN = UN.slice(0, 5);
export const SORT = { new: '最新的在前', old: '最舊的在前', most: '聽最多次在前', idle: '最久沒聽在前', bpm: '由慢到快', bpmd: '由快到慢', lv: '簡單的在前', lvd: '難的在前', name: '照歌名', rand: '每次隨機' };
const RANGE = { bpm: 400, len: 900, mas: 40, year: 2100, n: 99999 }, FLAG = { orig: 1, av: 1, fav: 1, oshi: 1 };
export const BUILT = [
  { id: 'new', name: '最近新增', c: '#3f7fd6', rule: { all: [], sort: 'new', limit: 30 }, none: '' },
  { id: 'most', name: '最常聽', c: '#c65770', rule: { all: [{ f: 'n', v: [1, 0] }], sort: 'most', limit: 50 }, none: '多聽幾首就會出現' },
  { id: 'idle', name: '好久沒聽', c: '#8a63c4', rule: { all: [{ f: 'idle', v: 14 }], sort: 'idle', limit: 50 }, none: '兩週沒聽的歌會出現在這裡' },
  { id: 'fav', name: '我的收藏', c: '#b9791c', rule: { all: [{ f: 'fav', v: 1 }], sort: 'new', limit: 200 }, none: '在播放器按星號收藏歌曲' },
  { id: 'oshi', name: '推角唱的', c: '#2a8f86', rule: { all: [{ f: 'oshi', v: 1 }], sort: 'new', limit: 200 }, none: '先到「我的推角」選一位' },
  { id: 'never', name: '還沒聽過', c: '#5a6b85', rule: { all: [{ f: 'n', v: [0, 0] }], sort: 'rand', limit: 50 }, none: '全部都聽過了' }
];
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k), int = (x, hi) => Math.max(0, Math.min(hi, Math.floor(+x || 0)));
/* n 的 [0, 0]＝一次都沒有；其他範圍的 0＝不限 */
export function clean(r) {
  const o = { all: [], sort: 'new', limit: 50 }, seen = {}; if (!r || typeof r !== 'object') return o;
  (Array.isArray(r.all) ? r.all : []).slice(0, 20).forEach(c => {
    if (!c || typeof c !== 'object' || seen[c.f]) return; const f = c.f, v = c.v; let x = null;
    if (f === 'unit') { x = [].concat(v).filter((u, i, a) => UN.indexOf(u) >= 0 && a.indexOf(u) === i); if (!x.length) x = null; }
    else if (f === 'ch') { x = [].concat(v).map(Number).filter((u, i, a) => u >= 1 && u <= 26 && u % 1 === 0 && a.indexOf(u) === i); if (!x.length) x = null; }
    else if (f === 'comp') { x = typeof v === 'string' ? v.trim().slice(0, 40) : ''; if (!x) x = null; }
    else if (f === 'idle') { x = int(v, 3650); if (!x) x = null; }
    else if (typeof f === 'string' && has(RANGE, f)) { if (Array.isArray(v)) { x = [int(v[0], RANGE[f]), int(v[1], RANGE[f])]; if (x[1] && x[0] > x[1]) x.reverse(); if (f !== 'n' && !x[0] && !x[1]) x = null; } }
    else if (typeof f === 'string' && has(FLAG, f)) { x = v ? 1 : 0; if (!x && (f === 'fav' || f === 'oshi')) x = null; }
    if (x !== null) { seen[f] = 1; o.all.push({ f, v: x }); }
  });
  if (typeof r.sort === 'string' && has(SORT, r.sort)) o.sort = r.sort; o.limit = Math.max(1, int(r.limit, LIM) || 50); return o;
}
/* 要載哪些資料：b＝速度與長度、a＝演唱角色與原創、v＝演唱版本 */
export function needs(r) { const o = {}; r.all.forEach(c => { if (c.f === 'bpm' || c.f === 'len') o.b = 1; if (c.f === 'ch' || c.f === 'orig' || c.f === 'oshi') o.a = 1; if (c.f === 'av') o.v = 1; }); if (/^bpm/.test(r.sort)) o.b = 1; return o; }
const within = (x, v) => x >= v[0] && (!v[1] || x <= v[1]);
/* D＝{ songs, bpm, attr, voc, stat（{id:[次數, 最後聽的秒, 跳過]}）, fav(id), oshi, now（毫秒） } → 符合的歌（還沒截斷） */
export function pick(rule, D) {
  const S = D.stat || {}, now = D.now || Date.now(), st = s => S[s.id] || [0, 0, 0], ch = s => { const a = (D.attr || {})[s.id]; return a ? String(a).slice(3) : ''; }, sung = (s, c) => ch(s).indexOf(String.fromCharCode(96 + c)) >= 0, bp = s => ((D.bpm || {})[s.id] || [0])[0] || 0;
  const T = {
    unit: (s, v) => { const h = (s.units || []).filter(u => HUMAN.indexOf(u) >= 0); return v.some(u => (u === 'vs' ? !h.length : h.indexOf(u) >= 0)); }, ch: (s, v) => v.some(c => sung(s, c)), oshi: s => !!D.oshi && sung(s, D.oshi),
    comp: (s, v) => String(s.composer || '').toLowerCase().indexOf(v.toLowerCase()) >= 0, bpm: (s, v) => { const b = bp(s); return b > 0 && within(b, v); }, len: (s, v) => { const l = ((D.bpm || {})[s.id] || [])[3] || 0; return l > 0 && within(l, v); },
    mas: (s, v) => { const m = (s.lv && s.lv.master) || 0; return m > 0 && within(m, v); }, year: (s, v) => { const y = s.published ? new Date(s.published).getFullYear() : 0; return y > 0 && within(y, v); },
    orig: (s, v) => { const a = (D.attr || {})[s.id]; return !!a && (a[1] === '1') === !!v; }, av: (s, v) => ((D.voc || {})[s.id] || []).some(x => x[1] === 'a') === !!v, fav: s => !!(D.fav && D.fav(s.id)),
    n: (s, v) => (!v[0] && !v[1] ? !st(s)[0] : within(st(s)[0], v)), idle: (s, v) => st(s)[0] > 0 && now / 1000 - st(s)[1] >= v * 86400
  };
  const by = {}; D.songs.forEach(s => { if (!rule.all.every(c => T[c.f](s, c.v))) return; const k = String(s.title || s.id).toLowerCase(), o = by[k]; if (!o || (o.jp && !s.jp)) by[k] = s; });
  const l = Object.keys(by).map(k => by[k]), pb = s => +s.published || 0, m = s => (s.lv && s.lv.master) || 0, F = { new: (a, b) => pb(b) - pb(a) || b.id - a.id, old: (a, b) => pb(a) - pb(b) || a.id - b.id, most: (a, b) => st(b)[0] - st(a)[0] || st(b)[1] - st(a)[1], idle: (a, b) => st(a)[1] - st(b)[1], bpm: (a, b) => (bp(a) || 999) - (bp(b) || 999), bpmd: (a, b) => bp(b) - bp(a), lv: (a, b) => (m(a) || 99) - (m(b) || 99), lvd: (a, b) => m(b) - m(a), name: (a, b) => String(a.title).localeCompare(String(b.title), 'ja') };
  if (rule.sort === 'rand') { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = l[i]; l[i] = l[j]; l[j] = t; } return l; } return l.sort(F[rule.sort]);
}

/* ---------- 畫面 ---------- */
let H = null, A = null, U = null, C = null, tr = x => x; const D = {};
const f1 = (s, ...v) => { let t = tr(s); v.forEach((x, i) => { t = t.replace('{' + i + '}', () => String(x)); }); return t; };
const imp = f => import(new URL('/data/' + f + '?v=' + ((window.SC_DATA_V || {})[f] || new Date().toISOString().slice(0, 10)), location.origin).href);
async function data(r) { const n = needs(r); await Promise.all([n.b && !D.bpm ? H.loadBpm().then(m => { if (Object.keys(m).length) D.bpm = m; else throw 0; }) : 0, n.a && !D.attr ? imp('song-attr.js').then(m => { D.attr = m.SONG_ATTR; }) : 0, n.v && !D.voc ? imp('karaoke-index.js').then(m => { D.voc = m.VOC; }) : 0]); }
const oshi = () => { let n = 0; try { const v = localStorage.getItem('sekai-oshi') || '', o = /^\s*\{/.test(v) ? JSON.parse(v) : v; n = +(o && typeof o === 'object' ? o.id || o.cid || o.ch || o.chara : o); } catch (e) {} return n >= 1 && n <= 26 ? Math.floor(n) : 0; };
const now = r => { D.songs = H.songs().filter(H.playable); D.stat = C.stats(); D.fav = id => { try { return A.isFav('song', id); } catch (e) { return false; } }; D.oshi = oshi(); D.now = 0; return pick(r, D); };
/* 回 { list 截到上限, total } */
/* 條件或排序用到聆聽紀錄的：歌帶 _h，使用者沒允許時交給 AI 的狀態不附歌名（js/aplay.js 的 veil） */
export const usesHist = r => r.all.some(c => c.f === 'n' || c.f === 'idle') || r.sort === 'most' || r.sort === 'idle';
export async function resolve(r) { r = clean(r); await data(r); const l = now(r), o = l.slice(0, r.limit); return { list: usesHist(r) ? o.map(s => Object.assign({}, s, { _h: 1 })) : o, total: l.length }; }
export const load = () => { let a = []; try { a = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) {} return (Array.isArray(a) ? a : []).filter(x => x && typeof x === 'object' && x.id != null).slice(0, MAX).map(x => ({ id: String(x.id), name: String(x.name == null ? '' : x.name).slice(0, 30), rule: clean(x.rule) })); };
const store = l => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, MAX))); return true; } catch (e) { H.toast(tr('存不下了，請先刪掉一些清單')); return false; } };
/* 新增或改寫；滿了回 null */
export function put(o) { const l = load(), i = l.findIndex(x => x.id === o.id), x = { id: i >= 0 ? o.id : 's' + Date.now().toString(36), name: String(o.name || '').trim().slice(0, 30) || tr('智慧清單'), rule: clean(o.rule) }; if (i >= 0) l[i] = x; else { if (l.length >= MAX) return null; l.push(x); } return store(l) ? x : null; }
const all = () => BUILT.map(b => ({ id: b.id, name: tr(b.name), raw: b.name, c: b.c, rule: b.rule, none: tr(b.none), own: 0 })).concat(load().map(x => Object.assign({ own: 1, c: '#4b4a63', none: tr('目前沒有符合的歌') }, x)));
/* 指令用：代號、名稱都可以 */
export const find = k => { k = String(k == null ? '' : k).trim().toLowerCase(); return all().filter(x => x.id.toLowerCase() === k || x.name.toLowerCase() === k || (x.raw && x.raw.toLowerCase() === k))[0] || null; };
export const names = () => all().map(x => ({ id: x.id, name: x.name }));

export function shelf(box) {
  U.css(); const h = U.el('div', 'amp-h'); h.style.marginTop = '22px'; h.appendChild(U.el('b', '', tr('智慧清單'))); h.appendChild(U.el('span', 'n', tr('內容會自動更新'))); box.appendChild(h); const g = U.el('div', 'amp-rdg'); box.appendChild(g);
  all().forEach(x => {
    const b = U.el('button', 'amp-rd'), n = U.el('span', '', ''); b.type = 'button'; b.dataset.sm = x.id; b.style.setProperty('--c', x.c); b.appendChild(U.el('b', '', x.name)); b.appendChild(n); b.addEventListener('click', () => view(x.id)); g.appendChild(b);
    const c = () => { const k = Math.min(now(x.rule).length, x.rule.limit); n.textContent = k ? f1('{0} 首', k) : tr('還沒有歌'); }, w = needs(x.rule); if ((w.b && !D.bpm) || (w.a && !D.attr) || (w.v && !D.voc)) data(x.rule).then(c, () => {}); else c();
  });
  if (load().length < MAX) { const b = U.el('button', 'amp-rd'); b.type = 'button'; b.dataset.sm = '+'; b.style.setProperty('--c', '#33323f'); b.appendChild(U.el('b', '', tr('建立智慧清單'))); b.appendChild(U.el('span', '', tr('自己選條件'))); b.addEventListener('click', () => edit()); g.appendChild(b); }
}
/* 打開一個清單 */
export function view(id) {
  const x = find(id); if (!x) return null; let r = null, bad = 0, ask = false;
  const go = async sh => { try { r = await resolve(x.rule); bad = 0; } catch (e) { bad = 1; } if (sh.el.isConnected) sh.paint(); };
  const sh = U.open(H, { title: x.name, closed: () => H.refresh(), paint(b, sh) {
    b.appendChild(U.el('p', 'amp-note', say(x.rule)));
    if (bad) { b.appendChild(U.el('p', 'amp-note', tr('資料載不到，請再試一次'))); b.appendChild(U.btn(tr('重試'), () => go(sh))); return; } if (!r) { b.appendChild(U.el('p', 'amp-note', tr('整理中…'))); return; }
    const l = r.list, a = U.el('div', 'amp-fl'), add = (t, f, gh, k) => { const y = U.btn(t, f, gh); y.dataset.k = k; a.appendChild(y); };
    if (l.length) { add(tr('播放'), () => H.playList(l, 0), 0, 'play'); add(tr('隨機播放'), () => H.playList(l, 0, true), 1, 'shuf'); add(tr('轉成一般清單'), () => { const p = H.newPl(x.name); if (p) H.addToPl(p.id, l.map(s => s.id)); }, 1, 'fix'); }
    if (x.own) { add(tr('改條件'), () => { sh.close(true); edit(x); }, 1, 'edit'); add(tr(ask ? '確定刪除？' : '刪除'), () => { if (!ask) { ask = true; sh.paint(); return; } const old = load(), at = old.findIndex(y => y.id === x.id), was = old[at]; store(old.filter(y => y.id !== x.id)); sh.close(); H.toast(f1('已刪除「{0}」', x.name), 8000, () => { const l = load(); if (!was || l.some(y => y.id === was.id)) return; if (l.length >= MAX) { H.toast(tr('最多 10 個智慧清單')); return; } l.splice(at, 0, was); store(l); H.refresh(); }); }, 1, 'del'); } b.appendChild(a);
    if (!l.length) { b.appendChild(U.el('p', 'amp-note', x.none)); return; } b.appendChild(U.el('div', 'amp-sub', r.total > l.length ? f1('符合 {0} 首，取前 {1} 首', r.total, l.length) : f1('共 {0} 首', l.length)));
    const st = C.stats(); l.forEach((s, i) => { const n = (st[s.id] || [0])[0]; b.appendChild(U.row(H, s, { sub: [s.composer, n ? f1('聽過 {0} 次', n) : ''].filter(Boolean).join(' · '), act: () => H.playList(l, i) })); });
  } }); if (sh) go(sh); return sh;
}
const uN = u => { const o = A.UNITS && A.UNITS[u]; return o ? tr(o.n) : u; }, cN = c => tr((A.charShort && A.charShort(c)) || '#' + c);
const FL = { bpm: 'BPM', len: '長度（秒）', mas: 'MASTER 等級', year: '發行年', n: '聽過次數' }, YN = { orig: ['原創或既有曲', '原創', '既有曲'], av: ['Another Vocal', '有', '沒有'], fav: ['收藏', '只要收藏的'] };
const rg = v => (v[0] && v[1] ? v[0] + '～' + v[1] : v[0] ? f1('{0} 以上', v[0]) : f1('{0} 以下', v[1]));
/* 條件說成人話 */
function say(r) { const o = r.all.map(c => (c.f === 'unit' ? c.v.map(uN).join('、') : c.f === 'ch' ? c.v.map(cN).join('、') : c.f === 'comp' ? tr('作曲家') + '：' + c.v : c.f === 'idle' ? f1('{0} 天沒聽', c.v) : c.f === 'oshi' ? tr('推角唱的') + (oshi() ? '：' + cN(oshi()) : '') : c.f === 'fav' ? tr('收藏的歌') : c.f === 'orig' ? tr(c.v ? '原創' : '既有曲') : c.f === 'av' ? tr(c.v ? '有 Another Vocal' : '沒有 Another Vocal') : c.f === 'n' && !c.v[0] && !c.v[1] ? tr('還沒聽過') : tr(FL[c.f]) + ' ' + rg(c.v))); return (o.length ? o : [tr('全部歌曲')]).concat(tr(SORT[r.sort])).join(' · '); }

const CSS = `.amp-sf{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:10px 20px}.amp-sf label,.amp-sf fieldset{display:flex;align-items:center;gap:8px;min-height:44px;margin:0;padding:0;border:0;min-width:0;font-size:14px;font-weight:700}.amp-sf .k{flex:0 0 104px}.amp-sf input,.amp-sf select{flex:1;min-width:0;height:44px;box-sizing:border-box;padding:0 12px;border:0;border-radius:12px;background:rgba(255,255,255,.14);color:#fff;font:inherit;font-size:16px}.amp-sf option{color:#111;background:#fff}
.amp-sc .amp-btn{padding:10px 14px;font-size:13.5px}.amp-sft{position:sticky;bottom:0;display:flex;align-items:center;gap:10px;padding:10px 0;background:#1b1a25}.amp-sft b{flex:1;font-size:15px}.amp-sft .amp-btn{margin:0}`;
/* 建立／修改；底下即時顯示符合幾首 */
export function edit(x) {
  if (!x && load().length >= MAX) { H.toast(tr('最多 10 個智慧清單')); return null; } if (!document.getElementById('amp-sm-css')) { const s = U.el('style'); s.id = 'amp-sm-css'; s.textContent = CSS; document.head.appendChild(s); }
  const v = {}, r = x ? x.rule : clean({}); r.all.forEach(c => { v[c.f] = c.v; }); let name = x ? x.name : '', sort = r.sort, limit = r.limit, cnt = null, T = 0, tok = 0, more = !!v.ch, saved = 0;
  const rule = () => clean({ all: Object.keys(v).map(f => ({ f, v: v[f] })), sort, limit });
  const count = () => { clearTimeout(T); T = setTimeout(async () => { const k = ++tok; let t; try { const n = (await resolve(rule())).total; t = n > limit ? f1('符合 {0} 首，取前 {1} 首', n, limit) : f1('符合 {0} 首', n); } catch (e) { t = tr('資料載不到，請再試一次'); } if (k === tok && cnt) cnt.textContent = t; }, 200); };
  const sh = U.open(H, { title: tr(x ? '改條件' : '建立智慧清單'), closed: () => { clearTimeout(T); tok++; if (!saved) H.refresh(); }, paint(b, sh) {
    const g = U.el('div', 'amp-sf'), line = (t, e, tag) => { const l = U.el(tag || 'label'); l.appendChild(U.el('span', 'k', t)); (Array.isArray(e) ? e : [e]).forEach(y => l.appendChild(y)); g.appendChild(l); return l; };
    const nm = U.el('input'); nm.type = 'text'; nm.maxLength = 30; nm.value = name; nm.placeholder = tr('例：通勤快歌'); nm.addEventListener('input', () => { name = nm.value; }); line(tr('名稱'), nm);
    const chips = (t, l, f, lab) => { const w = U.el('div', 'amp-fl amp-sc'); w.setAttribute('role', 'group'); w.setAttribute('aria-label', t); l.forEach(k => { const on = (v[f] || []).indexOf(k) >= 0, c = U.btn(lab(k), () => { const s = (v[f] || []).slice(), i = s.indexOf(k); if (i >= 0) s.splice(i, 1); else s.push(k); if (s.length) v[f] = s; else delete v[f]; sh.paint(); count(); }, !on); c.setAttribute('aria-pressed', String(on)); c.dataset.k = f + k; w.appendChild(c); }); return w; };
    const sel = (t, opts, val, f) => { const s = U.el('select'); opts.forEach(o => { const p = U.el('option', '', o[1]); p.value = o[0]; s.appendChild(p); }); s.value = String(val); s.addEventListener('change', () => { f(s.value); count(); }); line(t, s); };
    b.appendChild(g); const cp = U.el('input'); cp.type = 'text'; cp.maxLength = 40; cp.value = v.comp || ''; cp.placeholder = tr('不限'); cp.addEventListener('input', () => { if (cp.value.trim()) v.comp = cp.value; else delete v.comp; count(); }); line(tr('作曲家'), cp);
    Object.keys(FL).forEach(f => { const a = v[f] || [], io = [0, 1].map(i => { const n = U.el('input'); n.type = 'number'; n.inputMode = 'numeric'; n.min = 0; n.max = RANGE[f]; n.value = a[i] || (f === 'n' && v[f] && !a[0] && !a[1] ? 0 : ''); n.placeholder = tr(i ? '最多' : '最少'); n.setAttribute('aria-label', tr(FL[f]) + ' ' + tr(i ? '最多' : '最少')); return n; }), up = () => { const p = io.map(n => n.value.trim()); if (!p[0] && !p[1]) delete v[f]; else if (f === 'n' && p[1] === '0') v[f] = [0, 0]; else if (f === 'n' && +p[0] === 0 && !p[1]) delete v[f]; else v[f] = [+p[0] || 0, +p[1] || 0]; count(); }; io.forEach(n => n.addEventListener('input', up)); line(tr(FL[f]), io, 'fieldset'); });
    Object.keys(YN).forEach(f => { const y = YN[f]; sel(tr(y[0]), [['', tr('不限')], ['1', tr(y[1])]].concat(y[2] ? [['0', tr(y[2])]] : []), v[f] == null ? '' : v[f], s => { if (s === '') delete v[f]; else v[f] = +s; }); });
    sel(tr('多久沒聽'), [['0', tr('不限')], ['7', f1('{0} 天', 7)], ['14', f1('{0} 天', 14)], ['30', f1('{0} 天', 30)], ['90', f1('{0} 天', 90)]].concat(v.idle && [7, 14, 30, 90].indexOf(v.idle) < 0 ? [[String(v.idle), f1('{0} 天', v.idle)]] : []), v.idle || 0, s => { if (+s) v.idle = +s; else delete v.idle; });
    sel(tr('排序'), Object.keys(SORT).map(k => [k, tr(SORT[k])]), sort, s => { sort = s; }); sel(tr('最多幾首'), [20, 30, 50, 100, 200].concat([20, 30, 50, 100, 200].indexOf(limit) < 0 ? [limit] : []).map(n => [String(n), f1('{0} 首', n)]), limit, s => { limit = +s; });
    b.appendChild(U.el('div', 'amp-sub', tr('團體'))); b.appendChild(chips(tr('團體'), UN, 'unit', uN)); const ct = U.el('div', 'amp-sub', tr('演唱角色')), m = U.el('button', '', tr(more ? '收合' : '展開 26 位角色')); m.type = 'button'; m.dataset.k = 'more'; m.setAttribute('aria-expanded', String(more)); m.addEventListener('click', () => { more = !more; sh.paint(); }); ct.appendChild(m); b.appendChild(ct);
    if (more) b.appendChild(chips(tr('演唱角色'), Array.from({ length: 26 }, (_, i) => i + 1), 'ch', cN));
    const t = U.el('div', 'amp-sft'), old = cnt; cnt = U.el('b', '', old ? old.textContent : ''); cnt.setAttribute('role', 'status'); t.appendChild(cnt); t.appendChild(U.btn(tr('儲存'), () => { const o = put({ id: x ? x.id : '', name, rule: rule() }); if (!o) return; saved = 1; sh.close(true); H.refresh(); H.toast(f1('已儲存「{0}」', o.name)); view(o.id); })); b.appendChild(t);
  } }); if (sh) count(); return sh;
}
export function init(h, hist, sheet) { if (H) return; H = h; A = h.A; tr = h.tr; C = hist; U = sheet; }
