/* 聊天頁的圖表：驗格式與組 spec（純函式）。圖由瀏覽器畫（js/hichart.js），這裡決定什麼可以存進訊息。
   cleanSpec(v)          瀏覽器算好的 spec：只收認得的版型、有限的數字與短字串，圖片路徑只准站內與素材庫的固定格式
   customSpec(input, pics) make_chart 的參數 → spec；看不懂丟 Error（訊息給模型看）
   noteSpec(title, text)  只有文字也要給圖時用（查不到資料、AI 沒畫圖）
   helpSpec()             指令一覽 */
import { HI_CHARTS, ZONE_CHARTS } from '../../js/hicmd.js';

const TYPES = ['stats', 'heat', 'line', 'bars', 'cols', 'table', 'gantt', 'clock', 'tiles', 'range', 'prog', 'chips', 'pairs', 'steps', 'pics', 'mats', 'text'], MAX = 90000;
const PIC = /^(?:\/img\/[\w/-]+\.(?:webp|png)|(?:thumbnail|music\/jacket|mysekai\/thumbnail|stamp|event|home\/banner)\/[\w/-]+\.(?:webp|png))$/;
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f]+/g, ' ').slice(0, n);
function plain(x, d) {
  if (x == null || typeof x === 'boolean') return x == null ? null : x;
  if (typeof x === 'number') return Number.isFinite(x) ? x : 0;
  if (typeof x === 'string') return str(x, 1200);
  if (d > 6 || typeof x !== 'object') return null;
  if (Array.isArray(x)) return x.slice(0, 600).map(y => plain(y, d + 1));
  const o = {}; Object.keys(x).slice(0, 24).forEach(k => { if (/^[a-z][a-z0-9]{0,7}$/i.test(k)) o[k] = plain(x[k], d + 1); }); return o;
}
const pic = v => (typeof v === 'string' && PIC.test(v) ? v : '');
export function cleanSpec(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  if (v.kind === 'zone') { const z = ZONE_CHARTS.find(x => x[0] === v.zone); return z ? { kind: 'zone', zone: z[0], srv: v.srv === 'jp' ? 'jp' : 'tw', title: z[1] } : null; }
  if (!Array.isArray(v.blocks)) return null;
  const blocks = v.blocks.slice(0, 12).filter(b => b && TYPES.includes(b.t)).map(b => plain(b, 0)); if (!blocks.length) return null;
  blocks.forEach(b => { if (b.t === 'pics') b.v = (b.v || []).map(x => [pic(x && x[0]), str(x && x[1], 40), str(x && x[2], 40)]); if (b.t === 'mats') b.rows = (b.rows || []).filter(Array.isArray).map(r => [str(r[0], 12), (Array.isArray(r[1]) ? r[1] : []).slice(0, 8).map(q => [pic(q && q[0]), str(q && q[1], 10)]), str(r[2], 12)]); if (b.t === 'chips') b.v = (b.v || []).filter(x => x && x[0] >= 1 && x[0] <= 26); });
  const o = { kind: str(v.kind, 16), title: str(v.title, 60), sub: str(v.sub, 90), left: str(v.left, 40), at: str(v.at, 50), foot: str(v.foot, 300), blocks };
  if (v.head && typeof v.head === 'object') { const h = v.head; o.head = { rank: +h.rank || 0, name: str(h.name, 40), score: str(h.score, 20), img: pic(h.img), sub: str(h.sub, 40), ago: str(h.ago, 40) }; }
  return JSON.stringify(o).length <= MAX ? o : null;
}

const now = () => { const d = new Date(Date.now() + 288e5); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + ' ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + '（台灣時間）'; };
export function customSpec(a, pics) {
  const bad = m => { throw new Error(m); }, n = v => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v.replace(/,/g, '')) ? +v.replace(/,/g, '') : NaN), list = Array.isArray(a.blocks) ? a.blocks : [];
  if (!list.length) bad('blocks 是空的'); if (list.length > 6) bad('一張圖最多 6 個區塊，請分成幾張');
  const blocks = list.map((b, i) => {
    const w = '第 ' + (i + 1) + ' 個區塊（' + b.type + '）', it = b.items || [], h = b.heading ? { h: str(b.heading, 40) } : {}, some = (l, m) => { if (!l || !l.length) bad(w + '沒有 ' + m); return l; };
    if (b.type === 'stats') return Object.assign({ t: 'stats', v: some(it, 'items').slice(0, 8).map((x, k) => [str(x.label, 24), str(typeof x.value === 'number' ? x.value.toLocaleString('en-US') : x.value == null ? x.text : x.value, 24), k ? '' : 'b']) }, h);
    if (b.type === 'bars') { const v = some(it, 'items').slice(0, 30).map(x => ({ t: str(x.label, 40), v: n(x.value), x: str(x.text || (typeof x.value === 'number' ? x.value.toLocaleString('en-US') : x.value), 20), s: str(x.note, 40), c: 'b' })); if (v.some(x => !(x.v >= 0))) bad(w + '的 value 要是 0 以上的數字'); return Object.assign({ t: 'bars', v }, h); }
    if (b.type === 'cols') { const v = some(it, 'items').slice(0, 31).map(x => [str(x.label, 12), n(x.value)]); if (v.some(x => !(x[1] >= 0))) bad(w + '的 value 要是 0 以上的數字'); return Object.assign({ t: 'cols', v }, h); }
    if (b.type === 'line') { const s = some(b.series, 'series').slice(0, 8).map((x, k) => ({ n: str(x.name, 20), c: k, p: (x.points || []).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).slice(0, 400).map(p => [p[0], p[1]]).sort((p, q) => p[0] - q[0]) })); if (s.some(x => x.p.length < 2)) bad(w + '每條線至少要兩個點'); return Object.assign({ t: 'line', x: b.x_time ? 'time' : '', tz: 28800, h2: 400, s }, h); }
    if (b.type === 'table') { const c = some(b.head, 'head').slice(0, 7).map(x => str(x, 24)), r = some(b.rows, 'rows').slice(0, 30).map(x => c.map((_, k) => str(x[k], 60))), num = c.map((_, k) => k > 0 && r.every(x => !x[k] || x[k] === '—' || /^[-+~約]?[\d$￥]/.test(x[k]))); return Object.assign({ t: 'table', head: c, rows: r, al: num.map(x => (x ? 'r' : 'l')).join('') }, h); }
    if (b.type === 'steps') return Object.assign({ t: 'steps', v: some(it, 'items').slice(0, 12).map(x => [str(x.label, 40), str(x.note || x.text, 260)]) }, h);
    if (b.type === 'pics') { const v = some(b.ids, 'ids').slice(0, 24).map(id => pics(b.pic || 'card', id)).filter(Boolean); if (!v.length) bad(w + '的編號都查不到'); return Object.assign({ t: 'pics', v }, h); }
    return Object.assign({ t: 'text', v: str(b.text, 900) || bad(w + '沒有 text') }, h);
  });
  return cleanSpec({ kind: 'custom', title: str(a.title, 40), sub: a.sub, at: now(), foot: a.source ? '資料：' + str(a.source, 200) : '', blocks });
}
export function noteSpec(title, text) {
  const t = str(String(text || '').replace(/[*_`#>|]+/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\n{2,}/g, '\n').trim(), 1800), l = t.split('\n').filter(x => x.trim());
  const one = l.length < 2 || l.length > 14; return cleanSpec({ kind: 'note', title: str(title, 40), at: now(), blocks: one ? [{ t: 'text', v: str(t, 1100) }] : [{ t: 'steps', v: l.map(x => { const m = /^(?:[-•・]|\d+[.、])?\s*([^：:]{1,24})[：:]\s*(.+)$/.exec(x); return m ? [m[1], str(m[2], 260)] : [str(x.replace(/^(?:[-•・]|\d+[.、])\s*/, ''), 60), Array.from(x).length > 40 ? str(x, 260) : '']; }) }] });
}
export function helpSpec() {
  const two = l => l.map(x => [x[0], x[1]]);
  return cleanSpec({ kind: 'help', title: '圖表指令', sub: '輸入「/」加上想看的內容就會出圖，可以一次要好幾張', at: now(), blocks: [
    { t: 'table', h: '名次', head: ['輸入', '會畫出'], al: 'll', w: [320, 0], rows: [['/e83', '第 83 名的周回與走勢'], ['/e83-90', '第 83～90 名的比較，每人一張周回'], ['/e83 189', '第 189 期的第 83 名'], ['/周回 玩家名字', '用名字找前百玩家'], ['/時速 日服 10', '日服第 10 名']] },
    { t: 'pairs', h: '即時圖表', v: two(HI_CHARTS.filter(x => x[4] !== 'ranks').map(x => ['/' + x[1], x[3]])) },
    { t: 'pairs', h: '站上圖表', v: two(ZONE_CHARTS.map(x => ['/' + x[1], ''])) },
    { t: 'steps', h: '其他主題', v: [['直接說想看什麼', '例如「/奏的四星卡有哪些」「/比較三首效率曲」「/一月有哪些活動」，由 AI 查資料後畫成圖，會用到對話額度']] }] });
}
