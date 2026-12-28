/* 聊天頁的圖表：驗格式與組 spec（純函式）。圖由瀏覽器畫（js/hichart.js），這裡決定什麼可以存進訊息。
   cleanSpec(v)          瀏覽器算好的 spec：只收認得的版型、有限的數字與短字串，圖片路徑只准站內與素材庫的固定格式，按鈕只准「/」指令
   customSpec(input, pics) make_chart 的參數 → spec；看不懂丟 Error（訊息給模型看）
   noteSpec(title, text, next)  只有文字也要給圖時用（查不到資料、AI 沒畫圖）
   emptySpec(title, a, b, next) 查無資料
   helpSpec(cat)          主題目錄；給類名就是那一類的指令 */
import { HI_CHARTS, ZONE_CHARTS, MORE_CHARTS, CATS } from '../../js/hicmd.js';

const TYPES = ['stats', 'heat', 'line', 'bars', 'cols', 'table', 'gantt', 'clock', 'tiles', 'range', 'prog', 'chips', 'pairs', 'steps', 'pics', 'mats', 'text', 'hero', 'cards', 'cal', 'tl', 'radar', 'donut', 'wall', 'vs', 'empty'], MAX = 90000;
const PIC = /^(?:\/img\/[\w/-]+\.(?:webp|png)|(?:thumbnail|music\/jacket|mysekai\/thumbnail|stamp|event|home\/banner)\/[\w/-]+\.(?:webp|png)|character\/member\/[\w-]+\/card_(?:normal|after_training)\.(?:webp|png))$/;
const str = (v, n) => String(v == null || typeof v === 'object' ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]+/g, ' ').slice(0, n), one = (v, n) => str(v, n + 60).replace(/\s+/g, ' ').trim().slice(0, n);
function plain(x, d) {
  if (x == null || typeof x === 'boolean') return x == null ? null : x;
  if (typeof x === 'number') return Number.isFinite(x) ? x : 0;
  if (typeof x === 'string') return str(x, 1200);
  if (d > 6 || typeof x !== 'object') return null;
  if (Array.isArray(x)) return x.slice(0, 600).map(y => plain(y, d + 1));
  const o = {}; Object.keys(x).slice(0, 24).forEach(k => { if (/^[a-z][a-z0-9]{0,7}$/i.test(k)) o[k] = plain(x[k], d + 1); }); return o;
}
const pic = v => (typeof v === 'string' && PIC.test(v) ? v : '');
/* 圖上與圖下按了會送出的指令：只准「/」開頭的一行短字。站內連結只准站內路徑 */
export const cmdOk = c => typeof c === 'string' && /^\/[^\u0000-\u001f\u007f\u2028\u2029]{1,59}$/.test(c);
const cmd = c => (cmdOk(c) ? c : ''), GO = /^\/(?!\/)[\w\-/?=&:.%#]{1,100}$/;
const fin = v => (typeof v === 'number' && Number.isFinite(v) ? v : null), int = (v, a, b) => (Number.isInteger(v) && v >= a && v <= b ? v : 0), arr = v => (Array.isArray(v) ? v : []);
const col = v => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 9 ? v : typeof v === 'string' && /^(?:[rbgyn0-9]|#[0-9a-f]{6})$/i.test(v) ? v : '');
const RAR = [1, 2, 3, 4, 9], put = (o, k, v) => { if (v !== '' && v != null && v !== 0) o[k] = v; return o; };
const extra = (o, v) => {
  const n = arr(v.next).filter(x => Array.isArray(x) && cmdOk(x[1]) && one(x[0], 16)).slice(0, 6).map(x => [one(x[0], 16), x[1]]), g = arr(v.go).filter(x => Array.isArray(x) && typeof x[1] === 'string' && GO.test(x[1]) && one(x[0], 16)).slice(0, 2).map(x => [one(x[0], 16), x[1]]);
  if (n.length) o.next = n; if (g.length) o.go = g; if (v.src) o.src = str(v.src, 60); if (cmdOk(v.q)) o.q = v.q; return o;
};
/* 各版型的把關。回 null＝這一塊不能用 */
const pair3 = (l, max, a, b) => arr(l).filter(Array.isArray).slice(0, max).map(x => { const o = [str(x[0], a), str(x[1], b)]; if (col(x[2]) !== '') o.push(col(x[2])); return o; });
const side = x => { x = x && typeof x === 'object' ? x : {}; return { img: pic(x.img), a: str(x.a, 40), b: str(x.b, 60), k: col(x.k) }; };
const CHECK = {
  pics: b => { b.v = arr(b.v).filter(Array.isArray).map(x => { const o = [pic(x[0]), str(x[1], 40), str(x[2], 40)]; if (cmd(x[3])) o.push(x[3]); return o; }); if ('n' in b && !int(b.n, 1, 10)) delete b.n; return b.v.length ? b : null; },
  mats: b => { b.rows = arr(b.rows).filter(Array.isArray).map(r => [str(r[0], 12), arr(r[1]).slice(0, 8).map(q => [pic(q && q[0]), str(q && q[1], 10)]), str(r[2], 12)]); return b.rows.length ? b : null; },
  chips: b => { b.v = arr(b.v).filter(x => Array.isArray(x) && x[0] >= 1 && x[0] <= 26).map(x => { if (x.length > 2 && !cmdOk(x[2]) && typeof x[2] === 'string' && x[2][0] === '/') x[2] = ''; return x; }); return b.v.length ? b : null; },
  bars: b => { b.v = arr(b.v).filter(x => x && typeof x === 'object' && !Array.isArray(x)); b.v.forEach(x => { if ('q' in x && !cmd(x.q)) delete x.q; }); return b.v.length ? b : null; },
  range: b => { b.v = arr(b.v).filter(x => x && fin(x.now) != null && fin(x.a) != null && fin(x.b) != null); return b.v.length ? b : null; },
  /* 下面幾種只驗畫圖一定要有的形狀：陣列是陣列、數字是數字。時間軸的 x 要是 2020～2035 年的秒數，單位弄錯會畫出幾十萬個刻度 */
  stats: b => { b.v = arr(b.v).filter(Array.isArray); return b.v.length ? b : null; },
  cols: b => { b.v = arr(b.v).filter(x => Array.isArray(x) && fin(x[1]) != null); return b.v.length ? b : null; },
  clock: b => { b.v = arr(b.v).filter(x => fin(x) != null); return b.v.length ? b : null; },
  pairs: b => { b.v = arr(b.v).filter(Array.isArray); return b.v.length ? b : null; },
  steps: b => { b.v = arr(b.v).filter(Array.isArray); return b.v.length ? b : null; },
  prog: b => (fin(b.v) != null ? b : null),
  heat: b => { b.rows = arr(b.rows).filter(r => r && Array.isArray(r.c)); b.rows.forEach(r => { r.c = r.c.map(c => (Array.isArray(c) && fin(c[0]) != null ? c : null)); }); return b.rows.length && arr(b.cols).length ? b : null; },
  gantt: b => { b.rows = arr(b.rows).filter(r => r && Array.isArray(r.s)); b.rows.forEach(r => { r.s = r.s.filter(s => Array.isArray(s) && fin(s[0]) != null && fin(s[1]) != null); }); return b.rows.length ? b : null; },
  line: b => {
    b.s = arr(b.s).filter(s => s && Array.isArray(s.p)); b.s.forEach(s => { s.p = s.p.filter(p => Array.isArray(p) && fin(p[0]) != null && fin(p[1]) != null); }); if (!b.s.length) return null;
    const ok = x => x >= 1577808000 && x <= 2082729600; if (b.x === 'time' && b.s.some(s => s.p.some(p => !ok(p[0])))) return null;
    ['brk', 'band'].forEach(k => { if (k in b) b[k] = arr(b[k]).filter(q => Array.isArray(q) && fin(q[0]) != null && fin(q[1]) != null && (b.x !== 'time' || ok(q[0]))); }); if ('now' in b && fin(b.now) == null) delete b.now; return b;
  },
  tiles: b => { b.v = arr(b.v).filter(Array.isArray); b.v.forEach(x => { if (x.length > 3) x[3] = cmd(x[3]); }); if ('n' in b && !int(b.n, 1, 10)) delete b.n; return b.v.length ? b : null; },
  table: b => {
    if (!arr(b.head).length || !arr(b.rows).length) return null; b.rows = b.rows.filter(Array.isArray); if (!b.rows.length) return null;
    if (b.rq) { b.rq = b.rows.map((_, i) => cmd(arr(b.rq)[i])); if (!b.rq.some(Boolean)) delete b.rq; }
    if (b.m) { b.m = [...new Set(arr(b.m))].filter(i => Number.isInteger(i) && i >= 0 && i < b.head.length).slice(0, 4); if (!b.m.length) delete b.m; }
    return b;
  },
  hero: b => { const o = { t: 'hero', img: pic(b.img), a: str(b.a, 40), b: str(b.b, 90), v: pair3(b.v, 6, 24, 24) }; if (RAR.includes(b.r)) o.r = b.r; if (b.wide) o.wide = 1; return o.a || o.v.length ? o : null; },
  cards: b => {
    const v = arr(b.v).filter(x => x && typeof x === 'object' && !Array.isArray(x)).slice(0, 24).map(x => { const o = { img: pic(x.img), a: str(x.a, 60), b: str(x.b, 60), c: arr(x.c).filter(Array.isArray).slice(0, 4).map(y => [str(y[0], 8), str(y[1], 16)]) }; put(o, 'k', col(x.k)); if (col(x.k) === 0) o.k = 0; if (RAR.includes(x.r)) o.r = x.r; return put(o, 'q', cmd(x.q)); });
    const o = { t: 'cards', v }; if (b.h) o.h = str(b.h, 40); if (int(b.n, 1, 3)) o.n = b.n; return v.length ? o : null;
  },
  cal: b => {
    if (!int(b.y, 2020, 2035) || !int(b.m, 1, 12)) return null; const last = new Date(Date.UTC(b.y, b.m, 0)).getUTCDate();
    const v = arr(b.v).filter(x => Array.isArray(x) && Number.isInteger(x[0])).map(x => { const e = Number.isInteger(x[3]) ? x[3] : x[0]; return e < x[0] || e < 1 || x[0] > last ? null : [Math.max(1, x[0]), str(x[1], 24), col(x[2]), Math.min(last, e), cmd(x[4])]; }).filter(Boolean).slice(0, 40);
    const o = { t: 'cal', y: b.y, m: b.m, v }, k = pair3(b.key, 6, 16, 16); if (int(b.now, 1, last)) o.now = b.now; if (b.h) o.h = str(b.h, 40); if (k.length) o.key = arr(b.key).filter(Array.isArray).slice(0, 6).map(x => [col(x[0]) !== '' ? col(x[0]) : str(x[0], 16), col(x[0]) !== '' ? str(x[1], 16) : col(x[1])]); return o;
  },
  tl: b => {
    const v = arr(b.v).filter(x => Array.isArray(x) && fin(x[0]) != null && fin(x[1]) != null && x[0] > 0 && x[0] < x[1]).slice(0, 24).map(x => [x[0], x[1], str(x[2], 40), str(x[3], 40), col(x[4]), cmd(x[5])]); if (!v.length) return null;
    const o = { t: 'tl', tz: fin(b.tz) || 0, v }; if (b.h) o.h = str(b.h, 40); ['now', 'a', 'b'].forEach(k => { if (fin(b[k])) o[k] = b[k]; });
    const lo = o.a || Math.min(...v.map(x => x[0])), hi = o.b || Math.max(...v.map(x => x[1])); return hi > lo && hi - lo <= 400 * 86400 ? o : null;
  },
  radar: b => {
    const ax = arr(b.ax).slice(0, 8).map(x => str(x, 16)); if (ax.length < 3) return null;
    const s = arr(b.s).filter(x => x && Array.isArray(x.p) && x.p.length === ax.length && x.p.every(y => fin(y) != null)).slice(0, 2).map(x => ({ n: str(x.n, 20), c: col(x.c), p: x.p.map(y => Math.min(1, Math.max(0, y))) })); if (!s.length) return null;
    const o = { t: 'radar', ax, s }; if (b.h) o.h = str(b.h, 40); if (arr(b.lab).length === ax.length) o.lab = b.lab.map(x => str(x, 16)); return o;
  },
  donut: b => { const v = arr(b.v).filter(x => Array.isArray(x) && fin(x[1]) != null && x[1] >= 0).slice(0, 8).map(x => [str(x[0], 16), x[1], col(x[2])]); return v.length ? put(put(put({ t: 'donut', v }, 'mid', str(b.mid, 12)), 'cap', str(b.cap, 16)), 'h', str(b.h, 40)) : null; },
  wall: b => {
    let left = 120; const v = arr(b.v).filter(x => x && typeof x === 'object' && Array.isArray(x.p)).slice(0, 20).map(g => { const p = g.p.filter(Array.isArray).slice(0, Math.min(60, left)).map(x => [pic(x[0]), str(x[1], 8), cmd(x[2])]); left -= p.length; return { h: str(g.h, 12), p }; }).filter(g => g.p.length);
    return v.length ? put({ t: 'wall', v }, 'h', str(b.h, 40)) : null;
  },
  vs: b => { const v = arr(b.v).filter(Array.isArray).slice(0, 12).map(x => [str(x[0], 24), str(x[1], 24), str(x[2], 24), x[3] === 1 || x[3] === -1 ? x[3] : 0]); return v.length ? put({ t: 'vs', l: side(b.l), r: side(b.r), v }, 'h', str(b.h, 40)) : null; },
  empty: b => { const o = { t: 'empty', a: str(b.a, 60), b: str(b.b, 120) }; if (int(b.c, 1, 26)) o.c = b.c; return o.a ? o : null; },
};
const TW_ONLY = ['upcoming', 'gachas', 'saving'];   // 只有台服資料的站上圖表：查日服時不可以畫成台服的（同 js/pg-sharezone.js 的 ONLY）
export function cleanSpec(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  if (v.kind === 'zone') { const z = ZONE_CHARTS.find(x => x[0] === v.zone); return z && !(v.srv === 'jp' && TW_ONLY.includes(z[0])) ? extra({ kind: 'zone', zone: z[0], srv: v.srv === 'jp' ? 'jp' : 'tw', title: z[1] }, v) : null; }
  if (!Array.isArray(v.blocks)) return null;
  const blocks = v.blocks.slice(0, 12).filter(b => b && TYPES.includes(b.t)).map(b => { const p = plain(b, 0); return CHECK[b.t] ? CHECK[b.t](p) : p; }).filter(Boolean); if (!blocks.length) return null;
  const o = { kind: str(v.kind, 16), title: str(v.title, 60), sub: str(v.sub, 90), left: str(v.left, 40), at: str(v.at, 50), foot: str(v.foot, 300), blocks };
  if (v.head && typeof v.head === 'object') { const h = v.head; o.head = { rank: +h.rank || 0, name: str(h.name, 40), score: str(h.score, 20), img: pic(h.img), sub: str(h.sub, 40), ago: str(h.ago, 40) }; if (cmd(h.q)) o.head.q = h.q; }
  extra(o, v); return JSON.stringify(o).length <= MAX ? o : null;
}

const now = () => { const d = new Date(Date.now() + 288e5); return d.getUTCFullYear() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + ' ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + '（台灣時間）'; };
export function customSpec(a, pics) {
  const bad = m => { throw new Error(m); }, n = v => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v.replace(/,/g, '')) ? +v.replace(/,/g, '') : NaN), list = Array.isArray(a.blocks) ? a.blocks : [];
  if (!list.length) bad('blocks 是空的'); if (list.length > 6) bad('一張圖最多 6 個區塊，請分成幾張');
  const blocks = list.map((b, i) => {
    const w = '第 ' + (i + 1) + ' 個區塊（' + b.type + '）', it = b.items || [], h = b.heading ? { h: str(b.heading, 40) } : {}, some = (l, m) => { if (!l || !l.length) bad(w + '沒有 ' + m); return l; };
    if (b.type === 'stats') return Object.assign({ t: 'stats', v: some(it, 'items').slice(0, 8).map((x, k) => [str(x.label, 24), str(typeof x.value === 'number' ? x.value.toLocaleString('en-US') : x.value == null ? x.text : x.value, 24), k ? '' : 'b']) }, h);
    if (b.type === 'bars') { const v = some(it, 'items').slice(0, 30).map(x => ({ t: str(x.label, 40), v: n(x.value), x: str(x.text || (typeof x.value === 'number' ? x.value.toLocaleString('en-US') : x.value), 20), s: str(x.note, 40), c: 'b' })); if (v.some(x => !(x.v >= 0))) bad(w + '的 value 要是 0 以上的數字'); return Object.assign({ t: 'bars', v }, h); }
    if (b.type === 'cols') { const v = some(it, 'items').slice(0, 31).map(x => [str(x.label, 12), n(x.value)]); if (v.some(x => !(x[1] >= 0))) bad(w + '的 value 要是 0 以上的數字'); return Object.assign({ t: 'cols', v }, h); }
    if (b.type === 'line') { const s = some(b.series, 'series').slice(0, 8).map((x, k) => ({ n: str(x.name, 20), c: k, p: (x.points || []).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).slice(0, 400).map(p => [b.x_time && p[0] > 1e11 ? p[0] / 1000 : p[0], p[1]]).sort((p, q) => p[0] - q[0]) })); if (s.some(x => x.p.length < 2)) bad(w + '每條線至少要兩個點'); if (b.x_time && s.some(x => x.p.some(p => !(p[0] >= 1577808000 && p[0] <= 2082729600)))) bad(w + '的 x 要是 unix 秒，範圍 2020～2035 年'); return Object.assign({ t: 'line', x: b.x_time ? 'time' : '', tz: 28800, h2: 400, s }, h); }
    if (b.type === 'table') { const c = some(b.head, 'head').slice(0, 7).map(x => str(x, 24)), r = some(b.rows, 'rows').slice(0, 30).map(x => c.map((_, k) => str(x[k], 60))), num = c.map((_, k) => k > 0 && r.every(x => !x[k] || x[k] === '—' || /^[-+~約]?[\d$￥]/.test(x[k]))); return Object.assign({ t: 'table', head: c, rows: r, al: num.map(x => (x ? 'r' : 'l')).join('') }, h); }
    if (b.type === 'steps') return Object.assign({ t: 'steps', v: some(it, 'items').slice(0, 12).map(x => [str(x.label, 40), str(x.note || x.text, 260)]) }, h);
    if (b.type === 'pics') { const v = some(b.ids, 'ids').slice(0, 24).map(id => pics(b.pic || 'card', id)).filter(Boolean); if (!v.length) bad(w + '的編號都查不到'); return Object.assign(Array.isArray(v[0]) ? { t: 'pics', v } : { t: 'cards', v }, h); }
    return Object.assign({ t: 'text', v: str(b.text, 900) || bad(w + '沒有 text') }, h);
  });
  return cleanSpec({ kind: 'custom', title: str(a.title, 40), sub: a.sub, at: now(), foot: a.source ? '資料：' + str(a.source, 200) : '', blocks });
}
const NEXT0 = [['目錄', '/目錄'], ['今天', '/今天'], ['榜線', '/榜線']];
export function noteSpec(title, text, next) {
  const t = str(String(text || '').replace(/[*_`#>|]+/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\n{2,}/g, '\n').trim(), 1800), l = t.split('\n').filter(x => x.trim());
  const one = l.length < 2 || l.length > 14; return cleanSpec({ kind: 'note', title: str(title, 40), at: now(), next: next || NEXT0, blocks: one ? [{ t: 'text', v: str(t, 1100) }] : [{ t: 'steps', v: l.map(x => { const m = /^(?:[-•・]|\d+[.、])?\s*([^：:]{1,24})[：:]\s*(.+)$/.exec(x); return m ? [m[1], str(m[2], 260)] : [str(x.replace(/^(?:[-•・]|\d+[.、])\s*/, ''), 60), Array.from(x).length > 40 ? str(x, 260) : '']; }) }] });
}
export function emptySpec(title, a, b, next) {
  return cleanSpec({ kind: 'note', title: str(title, 40), at: now(), next: next && next.length ? next : NEXT0, blocks: [{ t: 'empty', a, b, c: 21 }] });
}
/* 目錄：由三張清單產生，不手寫第二份 */
const listOf = c => c[2].split(' ').map(k => {
  if (k.slice(0, 2) === 'z:') { const z = ZONE_CHARTS.find(x => x[0] === k.slice(2)); return z && [z[1], '', '/' + (z[1].length > 8 ? z[2].split('|')[0] : z[1])]; }
  const h = HI_CHARTS.find(x => x[0] === k); if (h) return k === 'ranks' ? [h[2], h[3], '/e83-90'] : [h[2], h[3], '/' + h[1] + (/^(who)$/.test(h[4]) && k !== 'me' ? ' 1' : h[4] === 'two' ? ' 1 2' : h[4] === 'tier' ? ' 1000' : '')];
  const m = MORE_CHARTS.find(x => x[0] === k); return m && [m[2], m[3], m[8]];
}).filter(Boolean);
export function helpSpec(cat) {
  const c = cat && CATS.find(x => x[0] === cat);
  if (!c) return cleanSpec({ kind: 'help', title: '可以查什麼', sub: '輸入「/」加上想看的內容就會出圖，也可以直接按下面的主題', at: now(), q: '/目錄', next: CATS.slice(0, 6).map(x => [x[0], '/目錄 ' + x[0]]), blocks: [
    { t: 'cards', n: 2, v: CATS.filter(x => x[2] !== 'menu').map((x, i) => { const l = listOf(x); return { img: '', a: x[0], b: '例 ' + l[0][2], c: [['主題', l.length + ' 個']], k: i % 8, q: '/目錄 ' + x[0] }; }) },
    { t: 'steps', h: '直接用說的', v: [['加條件', '奏的四星卡、MASTER 30-31、2025年的活動、VBS 藍色四星'], ['加期數或名次', '第189期榜線、T1000、83 時速、/e83-90'], ['看日服', '最後加「日服」，例如 /榜線 日服'], ['查不到時', '會交給 AI 查資料後畫成圖，會用到對話額度']] }] });
  const l = listOf(c), near = CATS.filter(x => x[2] !== 'menu'), k = near.indexOf(c);
  return cleanSpec({ kind: 'help', title: c[0], sub: c[1] + '・共 ' + l.length + ' 個主題，按一列就會畫出來', at: now(), q: '/目錄 ' + c[0], next: [['全部主題', '/目錄'], ...[near[(k + 1) % near.length], near[(k + 2) % near.length]].map(x => [x[0], '/目錄 ' + x[0]])], blocks: [
    { t: 'table', head: ['主題', '輸入', ''], al: 'lll', m: [0, 1], rows: l.map(x => [x[0], x[2], x[1]]), rq: l.map(x => x[2]) }] });
}
