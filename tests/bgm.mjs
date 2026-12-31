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
  g.window = g; g.top = g; vm.runInNewContext(src, g); w.b = g.__bgm; w.g = g; w.M = M; w.el = () => els[els.length - 1]; w.skin = c => { html.className = c; w.obs.forEach(f => f()); }; return w;
}
const id = w => w.b.state().id, tick = () => new Promise(r => setImmediate(r));
const SK = ['literary', 'stage', 'notebook', 'idol', 'street', 'park', 'void', 'track'];
{ const app = readFileSync(new URL('js/app.js', root), 'utf8'), k = /SKIN_KEYS = \[([^\]]+)\]/.exec(app)[1].match(/\w+/g); ok('外觀清單跟 app.js 一致', k.join() === SK.join(), k); }
const step = async w => { w.el().ended = true; w.el().paused = true; w.el().emit('ended'); await tick(); return id(w); };
const T = Object.fromEntries([...src.slice(src.indexOf('var T = {')).split('};')[0].matchAll(/(\w+|''): \[([^\]]+)\]/g)].map(m => [m[1] === "''" ? '' : m[1], m[2].match(/\d+/g)]));
const w = world(''); w.b.set(true); await tick();
ok('共 20 首，打開就播適合原版的一首', w.b.list.length === 20 && w.b.state().playing && T[''].includes(id(w)), id(w));
ok('八種外觀都有先接的歌，代號都存在', SK.concat('').every(k => T[k] && T[k].length >= 2 && T[k].every(x => w.b.list.some(r => r[0] === x))), T);
for (const s of [''].concat(SK)) {
  const x = world(s && 'skin-' + s); x.b.set(true); await tick(); const a = [id(x)]; for (let i = 0; i < 39; i++) a.push(await step(x));
  ok((s || '原版') + '：每輪 20 首各一次，不連播同一首', T[s].includes(a[0]) && new Set(a.slice(0, 20)).size === 20 && new Set(a.slice(20)).size === 20 && a.every((v, i) => !i || v !== a[i - 1]) && x.b.state().playing, a);
}
for (const s of SK) { w.skin(''); await tick(); w.skin('skin-' + s + (SK.indexOf(s) > 1 ? ' skin-sekai' : '')); await tick(); ok('換成 ' + s + ' 先接適合的歌', T[s].includes(id(w)) && w.b.state().playing, id(w)); }
{ const a = await step(w); w.skin('skin-track skin-sekai modal-open'); await tick(); ok('外觀沒變、只是別的 class 變了，不換歌', id(w) === a, [a, id(w)]); }
w.b.mode('07'); await tick(); ok('固定一首', id(w) === '07' && !w.b.state().many && w.ls['sekai-bgm-m'] === '07'); w.skin('skin-street'); await tick(); ok('固定時換外觀不換歌', id(w) === '07'); ok('固定的播完重播', await step(w) === '07' && w.b.state().playing);
w.b.mode('theme'); await tick(); ok('回到隨機', !('sekai-bgm-m' in w.ls) && w.b.state().many); { const a = new Set(); for (let i = 0; i < 40; i++) a.add(await step(w)); ok('回到隨機後 20 首都輪得到', a.size === 20, a.size); }
{ const x = world('', { 'sekai-bgm': '1', 'sekai-bgm-m': 'all' }); await tick(); ok('舊的選項（all、已移除的歌）當作隨機', x.b.state().mode === 'theme' && x.b.state().playing); x.el().emit('error'); await tick(); ok('一首抓不到先換下一首', !x.b.state().fail); const y = world('', { 'sekai-bgm': '1' }); y.el().play = () => new Promise(() => {}); for (let i = 0; i < 3; i++) y.el().emit('error'); ok('連三首抓不到才報錯', y.b.state().fail); }
{ const x = world(''); x.b.set(true); await tick(); x.b.set(false); x.skin('skin-park'); ok('關著時換外觀不會自己出聲', !x.b.state().playing); }
/* 睡眠定時器把播放器停下來（js/musicx.js 設 window.__bgmHold）：背景音樂不接回來；別的聲音再出聲或重新打開才恢復 */
{ const x = world(''); x.b.set(true); await tick(); const o = new x.M(), stop = () => { o.pause(); o.emit('pause'); };
  o.play(); ok('別的聲音出聲就讓開', !x.b.state().playing); stop(); await tick(); ok('別的聲音停了接回來', x.b.state().playing);
  o.play(); x.g.__bgmHold = 1; stop(); await tick(); ok('睡眠定時器停的不接回來', !x.b.state().playing && x.b.state().busy, x.b.state().playing);
  o.play(); ok('再出聲就解除', !x.g.__bgmHold); stop(); await tick(); ok('之後自己暫停照常接回來', x.b.state().playing);
  o.play(); x.g.__bgmHold = 1; stop(); await tick(); x.b.set(true); await tick(); ok('在設定重新打開背景音樂會響', x.b.state().playing && !x.g.__bgmHold);
  const m = new x.M(); m.muted = true; x.g.__bgmHold = 1; m.play(); ok('靜音的影片不算使用者又開始聽', x.g.__bgmHold === 1); }
{ const miss = w.b.list.filter(r => !existsSync(new URL('audio/bgm/s' + r[0] + '.mp3', root))), files = readdirSync(new URL('audio/bgm/', root)); ok('音檔都在，也沒有多的', !miss.length && files.length === w.b.list.length, [miss, files.length]); }
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
