// 聊天頁圖表的繪圖：用假畫布量測，不需要瀏覽器。用法：node tests/hidraw.mjs [另外要驗的 specs.json]
// 量字寬用全形＝字級、半形＝字級 × 0.58 的近似值，跟真字型差幾個百分點；驗的是版面規則，不是像素。
import { readFileSync } from 'node:fs';
let fail = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x).slice(0, 600))); if (!c) fail++; };

/* 假畫布：記下每段文字的位置（扣掉 scale） */
let LOG = [];
const wide = c => c.codePointAt(0) > 0x2e7f && !(c.codePointAt(0) >= 0xff61 && c.codePointAt(0) <= 0xff9f), size = f => +/([\d.]+)px/.exec(f)[1];
class Ctx {
  constructor() { this.font = '500 10px x'; this.textAlign = 'left'; this.m = [1, 1, 0, 0]; this.st = []; }
  measureText(t) { const z = size(this.font); return { width: Array.from(String(t)).reduce((a, c) => a + (wide(c) ? z : z * .58), 0) }; }
  fillText(t, x, y) { const [a, d, e, f] = this.m, w = this.measureText(t).width * a / d, X = (e + x * a) / d; if (![x, y].every(Number.isFinite)) throw new Error('座標不是數字：' + t); LOG.push({ t: String(t), s: size(this.font), x: X - (this.textAlign === 'center' ? w / 2 : this.textAlign === 'right' ? w : 0), y: f / d + y, w, c: this.fillStyle }); }
  save() { this.st.push(this.m.slice()); } restore() { this.m = this.st.pop(); } scale(a, d) { this.m[0] *= a; this.m[1] *= d; } translate(x, y) { this.m[2] += x * this.m[0]; this.m[3] += y * this.m[1]; }
  drawImage(...a) { if (!a.slice(1).every(Number.isFinite)) throw new Error('圖片座標不是數字'); }
  fillRect(...a) { if (!a.every(Number.isFinite)) throw new Error('方塊座標不是數字：' + a); } arc(...a) { if (!a.slice(0, 5).every(Number.isFinite) || a[2] < 0) throw new Error('圓弧座標不對：' + a); } arcTo(...a) { if (!a.every(Number.isFinite)) throw new Error('圓角座標不對：' + a); } moveTo(...a) { if (!a.every(Number.isFinite)) throw new Error('線段座標不對：' + a); } lineTo(...a) { this.moveTo(...a); }
  beginPath() {} closePath() {} fill() {} stroke() {} clip() {} setLineDash() {}
}
globalThis.document = { createElement: () => { const c = { width: 0, height: 0, x: new Ctx(), getContext() { return this.x; } }; return c; } };
let net = true, busy = 0, peak = 0, asked = []; globalThis.Image = class { set src(u) { asked.push(u); busy++; peak = Math.max(peak, busy); setTimeout(() => { busy--; if (net) { this.width = 128; this.height = 128; this.onload && this.onload(); } else this.onerror && this.onerror(); }, 1); } };
const { drawSpec, specSize } = await import('../js/hichart.js');

const J = 'thumbnail/music_jacket/jacket_s_', T0 = 1798387200, at = '12/28 09:20（台灣時間）', L20 = '一二三四五六七八九十一二三四五六七八九十', R = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const head = { rank: 83, name: '<#36C>サフィ</color>', score: '848.4萬', img: '/img/gx/sd_1.webp', sub: 'Lv.60', ago: '最後得分 8 小時 17 分前' };
/* 舊格式：之前的對話存的 spec，要一直畫得出來 */
const OLD = {
  周回: { title: '每小時周回數', sub: '台服 第 190 期', left: '距離結算 1 天 11 小時 ', head, blocks: [{ t: 'stats', v: [['總周回', '308', 'b'], ['停車次數', '51'], ['停車總時長', '4 天 3 小時 '], ['平常一局', '5 分']] }, { t: 'heat', h: '每小時分數變動次數', note: '* 這個小時有停車或沒被追蹤到', cols: R(24, String), rows: [{ t: '12/21', c: R(24, i => (i < 22 ? null : [i % 13, 1])) }, { t: '12/22', c: R(24, i => [i, i % 2]) }] }, { t: 'pairs', h: '停車區間', note: '只列最近 24 段', v: R(24, i => ['12/25 21:23～12/25 21:42', i + ' 分', '', i % 2 ? 'r' : '']) }] },
  走勢: { title: '分數與名次走勢', blocks: [{ t: 'line', x: 'time', tz: 28800, h2: 460, brk: [[T0 + 3600, T0 + 20000]], s: [{ n: '分數', c: 'b', fill: 1, p: R(50, i => [T0 + i * 3600, i * 20000]) }, { n: '名次', c: 'g', ax: 'r', step: 1, p: R(50, i => [T0 + i * 3600, 80 + i % 9]) }] }] },
  八條線: { title: 'T83～T90 比較', blocks: [{ t: 'line', x: 'time', tz: 28800, h2: 460, s: R(8, k => ({ n: 'T' + (83 + k), c: k, p: R(9, i => [T0 + i * 86400, i * 1e6 + k])})) }, { t: 'line', x: 'rank', log: 1, h2: 460, s: [{ n: '分數', c: 'b', p: R(100, i => [i + 1, 2e8 / (i + 1)]) }] }] },
  停車: { title: '停車', head, blocks: [{ t: 'gantt', h: '一天 24 小時', rows: [{ t: '12/22', s: [[0, 24, 'b'], [19.38, 20.02, 'r'], [0, 18.43, 'n'], [22.16, 24, 'n']] }], key: [['在跑', 'b'], ['停車', 'r'], ['沒被追蹤', 'n']] }, { t: 'clock', v: R(24, i => i / 4) }, { t: 'cols', h: '每小時', now: 1, v: R(24, i => [String((i + 10) % 24), i * 1000]) }] },
  排行: { title: '前百', blocks: [{ t: 'bars', v: R(25, i => ({ t: 'T' + (i + 1), n: i === 3 ? '　' : L20, v: 100 - i, x: '2.400億', c: i < 3 ? 'y' : 'r' })) }, { t: 'bars', v: [{ t: '12/21', v: 5, x: '16.20萬', s: '8 局・場均 2.02萬', c: 'b' }, { t: '#189 ' + L20, v: 9, x: '1152萬', s: '馬拉松', c: 'r' }] }, { t: 'tiles', n: 10, key: [['在跑', 'g'], ['休息', 'n']], v: R(100, i => [String(i + 1), '名字…', 'gyn'[i % 3]]) }] },
  表格: { title: '追趕', head, blocks: [{ t: 'table', w: [90, 300, 160, 150, 148], head: ['名次', '玩家', '分差', '近 3 小時時速', '交會'], al: 'llrrr', me: 1, rows: [['T19', L20, '+48.39萬', '0', '—'], ['T20', '我', '—', '0', '—'], ['T21', '', '-34.74萬', '2,163', '1 天 3 小時']] }, { t: 'table', hm: 1, head: ['活動', 'T100', 'T500', 'T1000', 'T2000', 'T5000', 'T1萬'], raw: [[1, 2, 3, 4, 5, 6]], rows: [['#189 攜手，奔赴圓滿路線', '1152萬', '534.6萬', '416.5萬', '300.6萬', '222.8萬', '134.6萬']] }, { t: 'table', tone: 'r', hot: [0], head: ['名次', '近 1 小時', '近 3 小時', '差'], rows: [['T13', '36.88萬', '12.29萬', '+24.59萬']] }, { t: 'table', head: ['輸入', '會畫出'], al: 'll', w: [320, 0], rows: [['/e83', '第 83 名的周回與走勢']] }] },
  活動: { title: '活動總覽', blocks: [{ t: 'prog', v: .82, a: '12/21 15:00', b: '12/29 20:59', x: '還有 1 天 11 小時 ' }, { t: 'chips', h: '加成角色', v: [[5, '花里實乃理'], [6, '桐谷遙'], [21, '初音未來'], [25, 'MEIKO'], [26, 'KAITO']] }, { t: 'range', key: [['目前', 'n']], v: [{ t: 'T100', now: 7619737, a: 10036547, m: 10926960, b: 11942556, x: '1093萬', s: '1004萬～1194萬' }] }] },
  素材: { title: '大門', blocks: [{ t: 'mats', note: '右邊是加成', rows: R(40, i => ['Lv ' + (i + 1), R(5, k => ['mysekai/thumbnail/material/item_wood_' + (k + 1) + '.webp', String(i * 9)]), '+0.1%']) }, { t: 'pics', n: 8, h: '總共', v: R(9, i => ['mysekai/thumbnail/material/item_wood_1.webp', '×351', '心願木材']) }, { t: 'steps', v: [['一', '內文'.repeat(80)], ['二', '']] }, { t: 'text', h: '說明', v: '一段話\n第二段' }] },
};
/* 新版型與新的選填欄位 */
const NEW = {
  主角: { title: 'ロキ', sub: '歌曲・みきとP', src: '站上歌曲資料', blocks: [{ t: 'hero', img: J + '002.webp', a: 'ロキ', b: '星乃一歌、初音未來', r: 4, v: [['EXPERT', '24', 'r'], ['屬性', '純真', 'g'], ['長度', '1:47'], ['BPM', '150'], ['物量', '975']] }, { t: 'hero', wide: 1, img: 'event/event_hope_2025/logo/logo.webp', a: L20 + L20, b: L20.repeat(4), v: [] }, { t: 'hero', a: '沒有圖', v: [['x', '1']] }] },
  卡片: { title: '宵崎奏的 ★4', blocks: [24, 6, 1].map(n => ({ t: 'cards', v: R(n, i => ({ img: J + '00' + i % 9 + '.webp', a: i % 2 ? L20 : 'ロキ', b: '期間限定・2026-10-31', c: [['屬性', '純真'], ['綜合力', '31,742'], ['技能', '+120%'], ['角色', '宵崎奏']].slice(0, 1 + i % 4), k: '#13a06f', r: [1, 2, 3, 4, 9][i % 5], q: '/卡 ' + i })) })).concat([{ t: 'cards', n: 2, v: R(3, i => ({ img: '', a: '主題', b: '說明', c: [['主題', '12']], q: '/目錄 即時' })) }]) },
  月曆: { title: '2026 年 12 月', blocks: [{ t: 'cal', y: 2026, m: 12, now: 28, key: [['活動', 'r'], ['卡池', 'b']], v: [[21, '這則故事乘載著希望', 'r', 29, '/活動 190'], [1, '整月的通行證', 'b', 31, ''], [31, '跨年', 'g', 31, '/今天']].concat(R(9, i => [10, '同一天 ' + i, i, 12, '/卡池 ' + i])) }] },
  時間軸: { title: '今天', blocks: [{ t: 'tl', tz: 28800, now: T0 + 40000, a: T0, b: T0 + 86400, v: [[T0 + 36000, T0 + 37800, '第一場', '', 'b', '/虛擬Live'], [T0 + 1, T0 + 2, L20 + L20, '20:00～22:00', 'g', '']] }, { t: 'tl', tz: 28800, v: [[T0, T0 + 86400 * 60, '跨年檔期', '', 2, '/活動']] }] },
  比例: { title: '分布', blocks: [{ t: 'donut', cap: '首', v: R(8, i => ['項目' + i, 8 - i, i]) }, { t: 'donut', v: [['沒有', 0]] }, { t: 'donut', mid: '1,234,569', v: [['水晶', 1234567, 'b'], ['金幣', 2, '']] }].concat([3, 5, 8].map(n => ({ t: 'radar', ax: R(n, i => '軸' + i), lab: R(n, i => '31,742'), s: [{ n: '甲', c: 0, p: R(n, i => i / n) }, { n: '乙', c: 1, p: R(n, () => 1) }] }))) },
  封面牆: { title: 'MASTER 32', blocks: [{ t: 'wall', v: [{ h: '32.9', p: R(13, i => [J + '006.webp', '32.9', '/歌 6']) }, { h: '無定數', p: [['', '32', '']] }] }] },
  比較: { title: '奏與真冬', blocks: [{ t: 'vs', l: { img: '/img/gx/sd_17.webp', a: '宵崎奏', b: '25時', k: 'b' }, r: { img: '/img/gx/sd_18.webp', a: L20, b: '', k: '' }, v: [['★4 張數', '25', '24', -1], ['生日卡', '0', '0', 0], ['最近的 ★4', '2026/10/31', '2026/12/01', 1], ['下次登場', '還沒有公布', '2027 年 2 月（推估，日期可能變動）', 0]] }] },
  空白: { title: '查無資料', next: [['目錄', '/目錄']], blocks: [{ t: 'empty', a: '站上資料沒有「測試」', b: '查過卡片、歌曲、活動', c: 21 }] },
  段位: { title: 'T100', blocks: [{ t: 'line', ylab: '活動 P', x: 'time', tz: 28800, h2: 300, now: T0 + 90000, band: [[T0 + 90000, 50, 50], [T0 + 200000, 60, 90]], s: [{ n: '實際', c: 'b', p: [[T0, 1], [T0 + 90000, 50]] }, { n: '預測', c: 'y', d: 1, p: [[T0 + 90000, 50], [T0 + 200000, 80]] }] }, { t: 'line', lab: 1, x: 'time', s: R(4, k => ({ n: 'T' + k, c: k, p: [[T0, 1], [T0 + 90000, 100 + k]] })) }, { t: 'line', s: [{ n: '', p: [] }] }, { t: 'line', s: [{ n: '一點', c: 0, p: [[1, 5]] }] }] },
  補回: { title: '每日', blocks: [{ t: 'bars', me: 0, v: [{ t: '12/26', v: 12, v2: 3, x: '150萬', s: '28 局', c: 'b', q: '/每日 83' }] }, { t: 'cols', mk: [1, '中位數 22,850'], v: [['a', 5, 2], ['b', 1], ['c', 0]] }, { t: 'cols', v: [['1', 0]] }, { t: 'bars', v: [{ t: 'a', v: 0, x: '0' }] }, { t: 'heat', cols: R(24, String), rows: [{ t: '12/28', c: R(24, i => (i < 3 ? [0, 2] : [i, 0])) }] }, { t: 'gantt', rows: [{ t: '12/28', s: [[0, 6, 'n'], [6, 9, 'b'], [7, 7.2, 'y'], [8, 9, 'r']] }] }] },
  新表格: { title: '追趕', blocks: [{ t: 'table', m: [0, 1, 2], rq: ['/玩家 19', ''], head: ['名次', '玩家', '分差', '時速', '交會', '周回'], al: 'llrrrr', rows: [['T19', '<#36C>倪*</color>', '落後 48.39萬', '0', '—', '100'], ['T21', '   ', '領先 34.74萬', '2.5萬', '1 天', '300'], ['休息 3 小時 6 分']] }] },
  貼圖: { title: L20 + L20, sub: L20.repeat(4), left: '距離結算 1 天', foot: L20.repeat(6), src: '站上資料', head: Object.assign({}, head, { name: L20 + L20, q: '/玩家 83' }), blocks: [{ t: 'pics', n: 4, v: R(9, i => ['stamp/stamp0001/stamp0001.webp', '', 'よろしく', '/貼圖 初音']) }, { t: 'tiles', v: R(20, i => [String(i + 1), i % 3 ? '' : '玩家', 'gyn'[i % 3], '/玩家 ' + (i + 1)]) }, { t: 'stats', v: [['標籤', L20], ['b', '2']] }] },
};
const draw = async (S, o) => { LOG = []; const c = await drawSpec(Object.assign({ at }, S), Object.assign({ scale: 1 }, o)); return { c, log: LOG, h: specSize(Object.assign({ at }, S)).h }; };
const hit2 = l => { const o = []; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const a = l[i], b = l[j]; if (!a.t.trim() || !b.t.trim()) continue; const oy = Math.min(a.y, b.y) - Math.max(a.y - a.s * .8, b.y - b.s * .8), ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x); if (ox > 2 && oy > 3) o.push(a.t.slice(0, 12) + '×' + b.t.slice(0, 12)); } return o; };
const src = readFileSync(new URL('../js/hichart.js', import.meta.url), 'utf8'), TYPES = [...readFileSync(new URL('../worker/src/hi-chart.js', import.meta.url), 'utf8').match(/const TYPES = \[([^\]]+)/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);
const all = Object.assign({}, OLD, NEW), used = new Set(Object.values(all).flatMap(s => s.blocks.map(b => b.t)));
ok('每種版型都有畫法，也都有樣本', TYPES.every(t => new RegExp('\\n  ' + t + '\\(g, b\\)').test(src) && used.has(t)), TYPES.filter(t => !used.has(t)));
const extra = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : {};
for (const [n, S] of Object.entries(Object.assign({}, all, extra))) {
  try {
    const { c, log, h } = await draw(S), small = log.filter(q => q.s < 22), out = log.filter(q => q.x < 18 || q.x + q.w > 702 || q.y > c.height), over = hit2(log);
    ok('「' + n + '」畫得出來：高度一致、字 ≥22、不出界、不重疊', c.height === h && !small.length && !out.length && !over.length, { h: [c.height, h], small: small.slice(0, 2), out: out.slice(0, 3).map(q => [q.t, Math.round(q.x), Math.round(q.w), Math.round(q.y)]), over: over.slice(0, 5) });
  } catch (e) { ok('「' + n + '」畫得出來', false, e.stack.slice(0, 500)); }
}
const txt = async S => (await draw(S)).log.map(q => q.t);
let t = await txt(OLD.表格); ok('名稱的色碼標記拿掉、空名字寫明', t.includes('サフィ') && t.includes('（無名稱）') && !t.join().includes('<#'), t.slice(0, 12)); ok('五欄以上併到第二行', t.some(q => /^近 3 小時時速 2,163/.test(q)));
t = await txt(NEW.主角); ok('標題跟主角同名時只寫一次', t.filter(q => q === 'ロキ').length === 1); t = await txt(NEW.補回); ok('全部是 0 用一句話', t.includes('這段時間都是 0') && t.includes('目前都是 0'));
let r = await draw(NEW.卡片); ok('點擊格：指令、名稱、比例都對', r.c._hits.length === 34 && r.c._hits.every(q => q.slice(0, 4).every(v => v >= 0 && v <= 1) && q[1] + q[3] <= 1 && /^\//.test(q[4]) && q[5])); ok('沒帶指令就沒有點擊格', !(await draw(OLD.表格)).c._hits.length && (await draw(NEW.新表格)).c._hits.length === 1 && (await draw(NEW.貼圖)).c._hits.length === 30);
const long = { title: '很長', blocks: R(12, () => ({ t: 'mats', rows: R(100, i => ['Lv ' + i, [['', '1']], '']) })) }; r = await draw(long, { scale: 2 }); ok('很長的圖自動縮小倍率：面積與邊長都在上限內', r.c.width * r.c.height <= 16.1e6 && r.c.height <= 16000, [r.c.width, r.c.height]);
r = await draw(NEW.空白, { scale: 2 }); ok('一般的圖輸出寬 1440', r.c.width === 1440);
asked = []; peak = 0; await draw({ title: 'a', blocks: [{ t: 'pics', v: R(24, i => [J + 'only' + i + '.webp', 'x']) }, { t: 'pics', v: [['https://evil.test/a.webp', 'x'], ['//evil.test/a.png', 'x'], ['thumbnail/../../a.webp', 'x']] }] }); ok('同時最多載 8 張圖、外部網址不載', peak <= 8 && asked.length === 24 && asked.every(u => /^https:\/\/storage\./.test(u)), [peak, asked.length]);
asked = []; await draw({ title: 'a', blocks: [{ t: 'pics', v: [['mysekai/thumbnail/material/zz.webp', 'x']] }] }); ok('豆森的圖先試台服來源', /tw-assets/.test(asked[0]) && asked.length === 1, asked);
net = false; t = await txt({ title: 'a', blocks: [{ t: 'cards', v: [{ img: J + '999.webp', a: 'x' }] }, { t: 'wall', v: [{ h: '1', p: [[J + '998.webp', '', '']] }] }] }); ok('圖片載不到寫「無圖」，照樣出圖', t.filter(q => q === '無圖').length === 2); net = true;
ok('不認得的版型略過；全部不認得才算失敗', (await txt({ title: 'a', blocks: [{ t: 'future' }, { t: 'constructor' }, { t: 'text', v: '還在' }] })).includes('還在') && await drawSpec({ title: 'a', blocks: [{ t: 'future' }] }).then(() => false, () => true));
t = await txt({ title: 'a', blocks: [{ t: 'heat', rows: 5, cols: 1 }, { t: 'stats', v: 3 }, { t: 'text', v: '還在' }] }); ok('一塊資料壞掉只略過那一塊', t.includes('還在'));
{ const t0 = Date.now(); t = await txt({ title: 'a', blocks: [{ t: 'line', x: 'time', s: [{ n: '', p: [[0, 1], [1e300, 2]] }] }, { t: 'line', x: 'time', s: [{ n: '', p: [[1798000000, 1], [1798003600000, 2]] }] }] }); ok('時間軸範圍離譜也畫得完，刻度有上限', Date.now() - t0 < 1500 && t.length < 200, [Date.now() - t0, t.length]); }
t = await txt({ title: 'a', blocks: [{ t: 'heat', cols: R(24, i => String(i)), rows: [{ t: '12/21', c: R(24, i => [28, 0]) }] }] }); ok('每小時周回表：24 小時分上午、下午兩列', t.includes('12/21 上午') && t.includes('下午') && t.filter(q => q === '28').length === 24);
{ /* 圖元件：站上圖表（zone）沒有版面資料可算點擊層，帶著 run 也要畫得出來 */
  const mk = () => { const e = { kids: [], style: {}, classList: { add() {} }, on: {}, setAttribute() {}, removeAttribute() {}, remove() {}, insertBefore: x => x, addEventListener(k, f) { e.on[k] = f; }, appendChild(x) { e.kids.push(x); x.parentNode = e; return x; }, set src(u) { setTimeout(() => e.onload && e.onload(), 0); } }; return e; }, old = globalThis.document.createElement;
  globalThis.window = globalThis; globalThis.document = { createElement: t => (t === 'canvas' ? old() : mk()), createElementNS: mk, head: mk(), body: mk(), getElementById: () => null }; URL.createObjectURL = () => 'blob:x';
  const { chartEl } = await import('../js/hichart.js'), el = chartEl({ spec: { kind: 'zone', zone: 'fes', srv: 'tw', title: 'Fes', q: '/Fes', next: [['倍率', '/倍率對照']] } }, { run: () => true, zone: async () => new Blob(['x']), settle: () => 0 }); await new Promise(o => setTimeout(o, 60));
  const all = e => [e.textContent || '', ...(e.kids || []).flatMap(all)].join('|'); const had = !!el._blob; el._free(); ok('離開畫面時放掉圖片', had && el._blob === null);
  ok('站上圖表的圖元件：有接續按鈕也不會報失敗', had && !/畫不出來/.test(all(el)) && /倍率/.test(all(el)), all(el));
}
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
