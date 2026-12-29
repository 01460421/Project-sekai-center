// 背景音樂的選歌：在 Node 裡用假的 Audio 與 DOM 跑 js/bgm.js，檢查歌單、輪播、換外觀、固定一首、抓不到檔
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
let fail = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : x === undefined ? '' : JSON.stringify(x)); if (!c) fail++; };
const root = new URL('..', import.meta.url), src = readFileSync(new URL('js/bgm.js', root), 'utf8');
function world(cls = '', ls = {}) {
  const store = o => ({ getItem: k => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, removeItem: k => { delete o[k]; } });
  class M { constructor() { this.paused = true; this.ended = false; this.L = {}; this._v = 1; this.currentTime = 0; this.duration = 60; }
    addEventListener(k, f) { (this.L[k] = this.L[k] || []).push(f); } emit(k) { (this.L[k] || []).slice().forEach(f => f({})); }
    set src(v) { this._s = v; this.paused = true; this.ended = false; } get src() { return this._s; } get volume() { return this._v; } set volume(v) { this._v = v; }
    play() { this.paused = false; this.emit('playing'); return Promise.resolve(); } pause() { this.paused = true; } }
  const els = [], w = { obs: [], ss: {}, ls }; const html = { className: cls };
  const doc = { documentElement: html, hidden: false, createElement: () => new M(), addEventListener() {}, querySelectorAll: () => [] };
  const g = { document: doc, localStorage: store(ls), sessionStorage: store(w.ss), navigator: {}, HTMLMediaElement: M, Audio: class extends M { constructor() { super(); els.push(this); } },
    addEventListener() {}, dispatchEvent() {}, CustomEvent: class {}, setInterval: f => { for (let i = 0; i < 20; i++) f(); return 0; }, clearInterval() {}, setTimeout: f => { f(); return 0; }, clearTimeout() {}, Math, parseFloat, String, console,
    MutationObserver: class { constructor(f) { w.obs.push(f); } observe() {} } };
  g.window = g; g.top = g; vm.runInNewContext(src, g); w.b = g.__bgm; w.el = () => els[els.length - 1]; w.skin = c => { html.className = c; w.obs.forEach(f => f()); }; return w;
}
const id = w => w.b.state().id, tick = () => new Promise(r => setImmediate(r));
const SK = ['literary', 'stage', 'notebook', 'idol', 'street', 'park', 'void', 'track'];
{ const app = readFileSync(new URL('js/app.js', root), 'utf8'), k = /SKIN_KEYS = \[([^\]]+)\]/.exec(app)[1].match(/\w+/g); ok('外觀清單跟 app.js 一致', k.join() === SK.join(), k); }
const w = world(''); w.b.set(true); await tick();
ok('打開就播原版的歌', w.b.state().playing && ['01', '02', '00'].includes(id(w)), w.b.state().id);
{ const seen = new Set(), rep = []; let last = id(w); for (let i = 0; i < 60; i++) { w.el().ended = true; w.el().paused = true; w.el().emit('ended'); await tick(); rep.push(id(w) === last); last = id(w); seen.add(last); } ok('播完接下一首，不連播同一首，三首都輪得到', !rep.includes(true) && seen.size === 3 && w.b.state().playing, [...seen]); }
for (const s of SK) { w.skin('skin-' + s + (SK.indexOf(s) > 1 ? ' skin-sekai' : '')); await tick(); const a = new Set([id(w)]); for (let i = 0; i < 40; i++) { w.b.next(); await tick(); a.add(id(w)); } ok('換成 ' + s + ' 就換歌單', a.size >= 2 && w.b.state().playing, [...a]); w['_' + s] = [...a].sort().join(); }
ok('每種外觀的歌單都不同', new Set(SK.map(s => w['_' + s])).size === SK.length, SK.map(s => w['_' + s]));
w.b.mode('07'); await tick(); ok('固定一首', id(w) === '07' && !w.b.state().many && w.ls['sekai-bgm-m'] === '07'); w.skin('skin-street'); await tick(); ok('固定時換外觀不換歌', id(w) === '07'); w.el().ended = true; w.el().paused = true; w.el().emit('ended'); await tick(); ok('固定的播完重播', id(w) === '07' && w.b.state().playing);
w.b.mode('all'); { const a = new Set(); for (let i = 0; i < 400; i++) { w.b.next(); a.add(id(w)); } ok('全部隨機會輪到每一首', a.size === w.b.list.length, a.size); }
w.b.mode('theme'); await tick(); ok('回到跟著外觀', ['13', '14'].includes(id(w)) && !('sekai-bgm-m' in w.ls), id(w));
{ const x = world('', { 'sekai-bgm': '1', 'sekai-bgm-m': '不存在' }); await tick(); ok('舊的選項不見了就跟著外觀', x.b.state().mode === 'theme' && x.b.state().playing); x.el().emit('error'); await tick(); ok('一首抓不到先換下一首', !x.b.state().fail); const y = world('', { 'sekai-bgm': '1' }); y.el().play = () => new Promise(() => {}); for (let i = 0; i < 3; i++) y.el().emit('error'); ok('連三首抓不到才報錯', y.b.state().fail); }
{ const x = world(''); x.b.set(true); await tick(); x.b.set(false); const a = id(x); x.skin('skin-park'); ok('關著時換外觀不會自己出聲', !x.b.state().playing, a); }
{ const miss = w.b.list.filter(r => !existsSync(new URL('audio/bgm/' + (r[2] || 's' + r[0]) + '.mp3', root))), files = readdirSync(new URL('audio/bgm/', root)); ok('音檔都在，也沒有多的', !miss.length && files.length === w.b.list.length, [miss, files.length]); }
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
