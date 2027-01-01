/* 接歌：跳過頭尾空白、三種接歌方式、對拍、單曲循環、播完就停、iPhone 緊接、登記介面。
   node tests/ampmix.mjs            用 js/app.min.js（要先跑 tools/build-min.py）
   node tests/ampmix.mjs --src      改用 js/app.js　　--only=字　只跑名稱有這幾個字的　　--v　印出量到的數字
   音檔是這裡產生的 wav（前 9 秒、後 3 秒空白）；用 AudioWorklet 錄每個 audio 實際出來的聲音，量兩首有聲部分差幾毫秒，不是看 currentTime。 */
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SRC = process.argv.includes('--src'), VB = process.argv.includes('--v'), ONLY = ((process.argv.find(a => a.startsWith('--only=')) || '').slice(7));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0, n = 0; const out = [], ok = (v, t, x) => { n++; if (!v) bad++; if (!v || VB) out.push((v ? 'ok   ' : 'FAIL ') + t + (x === undefined ? '' : ' ' + JSON.stringify(x))); };

/* 前 9 秒、後 3 秒空白；bpm＝0 是連續的音，有 bpm 就是每拍一聲 60 毫秒的短音（第一拍剛好在 9 秒） */
const SR = 48000, HEAD = 9, TAIL = 3;
function wav(body, bpm, hz) {
  const l = Math.round((HEAD + body + TAIL) * SR), b = Buffer.alloc(44 + l, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + l, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(l, 40);
  for (let i = HEAD * SR; i < (HEAD + body) * SR; i++) { const t = i / SR - HEAD; if (!bpm || t % (60 / bpm) < .06) b[44 + i] = 128 + Math.round(90 * Math.sin(2 * Math.PI * hz * t)); }
  return b;
}
const FILES = {}; for (let i = 0; i < 4; i++) FILES['v' + i] = wav(16, 0, 300 + i * 60); FILES.b0 = wav(24, 150, 500); FILES.b1 = wav(24, 154, 700); FILES.b2 = wav(24, 76, 700); FILES.b3 = wav(24, 180, 700); FILES.f0 = wav(22, 0, 300); FILES.f1 = wav(22, 0, 400);
const TY = { js: 'text/javascript', css: 'text/css', html: 'text/html; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };
const verOf = m => new RegExp("(/js/" + m + "\\.js\\?v=[^']+)'").exec(fs.readFileSync(path.join(ROOT, 'js/amp.js'), 'utf8'))[1];
const U = { pg: verOf('playguard'), mix: verOf('ampmix'), ext: verOf('ampext') };
const srv = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]), m = /^\/aud\/.*\/([^/]+)\.mp3$/.exec(p);
  if (m) { const w = FILES[m[1]]; if (!w) { r.writeHead(404); return r.end(); } const g = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), s = g ? +g[1] : 0, e = g && g[2] ? +g[2] : w.length - 1; r.writeHead(g ? 206 : 200, Object.assign({ 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'content-length': e - s + 1 }, g && { 'content-range': `bytes ${s}-${e}/${w.length}` })); return r.end(w.subarray(s, e + 1)); }
  let f = p === '/' ? '/app.html' : p; if (SRC) f = f.replace('/js/app.min.js', '/js/app.js');
  fs.readFile(path.join(ROOT, f), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[f.split('.').pop()] || 'application/octet-stream' }); r.end(b); });
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const BASE = 'http://127.0.0.1:' + srv.address().port;
const br = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

async function open(o = {}) {
  const ctx = await br.newContext({ serviceWorkers: 'block', viewport: o.vp || { width: 1100, height: 800 }, userAgent: o.ua, hasTouch: !!o.touch, isMobile: !!o.touch });
  await ctx.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  await ctx.addInitScript(() => {
    try { ['sekai-guide-done', 'sekai-guide-hide', 'sekai-lang-ask', 'sekai-survey-done'].forEach(k => localStorage.setItem(k, '1')); localStorage.setItem('sekai-amp-level', '0'); /* 每首音量拉平另有 tests/ampio.mjs，這裡驗的是原本的音量 */ } catch (e) {}
    const A0 = window.Audio, C = new AudioContext(), code = `registerProcessor('env', class extends AudioWorkletProcessor { constructor() { super(); this.b = []; } process(i) { const x = i[0][0]; let p = 0; if (x) for (const v of x) { const a = Math.abs(v); if (a > p) p = a; } this.b.push([currentFrame, p]); if (this.b.length >= 32) { this.port.postMessage(this.b); this.b = []; } return true; } });`;
    const rdy = C.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))); window.ENV = []; window.RATE = C.sampleRate; window.CTX = C;
    window.Audio = function (u) { const a = u === undefined ? new A0() : new A0(u), src = C.createMediaElementSource(a), rec = { a, e: [] }; ENV.push(rec); src.connect(C.destination); rdy.then(() => { const w = new AudioWorkletNode(C, 'env'); w.port.onmessage = m => { for (const x of m.data) if (x[1] > .004) rec.e.push(x); }; src.connect(w); w.connect(C.destination); }); C.resume(); return a; }; window.Audio.prototype = A0.prototype;
    /* 全部 audio 合起來：有聲的區塊（128 取樣）排好，找最大的空檔 */
    window.GAP = (from, skip) => { const s = new Set(); for (const r of ENV) for (const x of r.e) if (x[0] >= from) s.add(x[0]); const l = [...s].sort((a, b) => a - b); let g = 0, at = 0; for (let i = 1; i < l.length; i++) { const d = l[i] - l[i - 1] - 128; if (d > g) { g = d; at = l[i]; } } return { ms: Math.round(g / RATE * 1000), n: l.length, at }; };
    window.ON = k => { const r = ENV.filter(x => x.a._abn === k).pop(), l = r ? r.e : [], o = []; for (let i = 0; i < l.length; i++) if (!i || l[i][0] - l[i - 1][0] > RATE * .05) o.push(l[i][0] / RATE); return o; };
  });
  const p = await ctx.newPage(); p.err = []; p.on('pageerror', e => p.err.push(e.message));
  await p.goto(BASE + '/app.html?page=settings', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('.amp-mini', { state: 'attached', timeout: 40000 });
  await p.evaluate(async ([U, FS]) => {
    const g = await import(U.pg); for (let i = 0; i < 100 && !(g._dbg().A && g._dbg().A._mix); i++) await new Promise(r => setTimeout(r, 100)); const A = window.APP = g._dbg().A; window.MIX = await import(U.mix); window.EXT = await import(U.ext);
    window.SG = FS.map((k, i) => ({ id: 9001 + i, title: '測試曲' + i, composer: 'p', units: ['ln'], abnV: k, abnS: '', jkt: '', lv: { master: 30 }, ac: {}, notes: {} }));
    A.loadSongs = () => Promise.resolve(); const ca = A._audioCands.bind(A); A._audioCands = u => ca(u).map(y => { const m = /^https:\/\/storage\.([^/]+)\/(.+)$/.exec(y); return m ? location.origin + '/aud/' + m[2] : y; });
    const ss = A.setState.bind(A); A.setState = (o, f) => ss(o && o.songs && o.songs !== SG ? Object.assign({}, o, { songs: SG }) : o, f);
    const edge = {}, fil = {}; FS.forEach((k, i) => { if (k[0] === 'f') fil[k] = [9, 'x']; else { edge[k] = [9, k[0] === 'b' ? 33 : 25, -8]; fil[k] = [9, k]; } });
    MIX.setData({ edge, fil, bpm: { b0: [150, 150, 150, 36], b1: [154, 154, 154, 36], b2: [76, 76, 76, 36], b3: [180, 180, 180, 36] } });
    A.setState({ songs: SG, plFull: true }); await new Promise(r => setTimeout(r, 100));
    window.ID = k => SG.find(s => s.abnV === k); window.PLAY = (ks, i) => { const l = ks.map(ID); l._only = 1; A._queueFrom(l, l[i || 0]); };
    window.ST = () => { const a = A._audio; return { i: A._qIdx, abn: a && a._abn, t: a ? +a.currentTime.toFixed(2) : 0, st: a && a._st, paused: a ? a.paused : true, vol: a ? a.volume : 0, rate: a ? a.playbackRate : 0, ui: A.state.playAbn, nx: A._nextA && A._nextA._abn, n: ENV.filter(x => !x.a.paused).length }; };
    window.EV = []; ['song', 'live', 'pause', 'seek', 'leave', 'listend'].forEach(k => MIX.on(k, o => EV.push(k + ':' + o.abn + (o.why ? ':' + o.why : ''))));
  }, [U, Object.keys(FILES)]);
  p.st = () => p.evaluate(() => ST());
  p.until = async (f, ms = 15000) => { const z = Date.now(); while (Date.now() - z < ms) { if (await p.evaluate(f)) return Date.now() - z; await sleep(40); } return -1; };
  p.yes = async (f, ms = 4000) => (await p.until(f, ms)) >= 0;
  p.play = async (ks, i) => { await p.evaluate(([a, b]) => PLAY(a, b), [ks, i || 0]); return p.until('APP._audio && APP._audio._live && !APP._audio.paused'); };
  p.seek = t => p.evaluate(x => { APP._audio.currentTime = x; }, t);
  p.mark = () => p.evaluate(() => Math.round(CTX.currentTime * RATE));
  p.gap = m => p.evaluate(x => GAP(x), m);
  return { p, close: () => ctx.close() };
}
const T = [], t = (name, opt, fn) => T.push({ name, opt, fn });
const next = p => p.until('APP._nextA && APP._nextA.readyState > 2');

for (const [mode, lim] of [['cut', 120], ['fade', 60]]) t('接歌 ' + mode, {}, async ({ p }) => {
  await p.evaluate(m => MIX.setMode(m), mode); await p.play(['v0', 'v1', 'v2']); let s = await p.st(); ok(s.t >= 8.8 && s.st === 8.85, '第一首從有聲音的地方開始', s); ok(await p.yes('ENV.some(x => x.e.length > 20)', 2500), '一秒多就聽得到');
  ok(await next(p) >= 0 && Math.abs(await p.evaluate(() => APP._nextA.currentTime) - 8.85) < .05, '預載的下一首也停在起點'); await p.seek(20); await sleep(300); const m = await p.mark();
  ok(await p.until('APP._qIdx === 1 && APP._audio.currentTime > 12', 12000) > 0, '接到下一首', await p.st()); const g = await p.gap(m); ok(g.n > 500 && g.ms < lim, '兩首有聲部分的間隔（毫秒）', g); ok(await p.evaluate(() => MIX.lastMix().how) === mode, '實際用的方式', await p.evaluate(() => MIX.lastMix()));
  ok(await p.evaluate(() => EV.join(' ').includes('leave:v0:end song:v1')), '事件：離開與換歌', await p.evaluate(() => EV)); ok(await p.yes('ST().n === 1'), '淡出完只剩一個在播');
});
t('只有留白秒數', {}, async ({ p }) => {
  await p.evaluate(() => MIX.setMode('cut')); await p.play(['f0', 'f1']); const s = await p.st(); ok(s.st === 6.5 && s.t >= 6.5, '往前多留 2.5 秒，不切前奏', s); ok(await p.evaluate(() => APP._endOf(APP._audio) === APP._audio.duration), '結尾照原本');
});
t('對拍', {}, async ({ p }) => {
  await p.evaluate(() => MIX.setMode('beat')); await p.play(['b0', 'b1', 'b3']); await next(p); await p.seek(22); await sleep(300); const m = await p.mark();
  ok(await p.until('APP._qIdx === 1', 15000) > 0, '接到下一首'); const l = await p.evaluate(() => MIX.lastMix()); ok(l.how === 'beat' && l.err < .025, '對到拍才接', l); let s = await p.st(); ok(Math.abs(s.rate - 150 / 154) < .001, '下一首先用前一首的速度', s);
  await sleep(3000); const d = await p.evaluate(() => { const a = ON('b0'), b = ON('b1').filter(t => t <= a[a.length - 1] + .05); return b.map(t => a.map(x => t - x).sort((x, y) => Math.abs(x) - Math.abs(y))[0]); }); if (VB) out.push('拍差 ' + d.map(x => Math.round(x * 1000))); d.forEach((x, i) => { d[i] = Math.abs(x); }); d.sort((a, b) => a - b); ok(d.length >= 4 && d[Math.floor(d.length / 2)] < .03, '實際錄到的拍點重疊（秒，中位數）', [d.length, d[Math.floor(d.length / 2)], d[d.length - 1]]);
  const g = await p.gap(m); ok(g.ms < 420, '接歌時拍子沒有斷（一拍 400 毫秒）', g); ok(await p.until('Math.abs(ST().rate - 1) < .0005', 14000) > 0, '接完回到原速', await p.st());
  await p.seek(24); await next(p); ok(await p.until('APP._qIdx === 2', 15000) > 0 && (await p.evaluate(() => MIX.lastMix().how)) === 'fade' && (await p.st()).rate === 1, '速度差太多：改成淡入淡出', await p.evaluate(() => [MIX.lastMix(), ST()]));
  const r = await p.evaluate(() => [MIX.match({ f: 9, b: 150 }, { f: 9, b: 76 }), MIX.match({ f: 9, b: 150 }, { f: 9, b: 180 }), MIX.match({ f: 9, b: 90 }, { f: 9, b: 181 })]); ok(r[0] && r[0].r > .98 && !r[1] && r[2], '一半與兩倍速度也算相近', r);
});
t('對拍準備到一半改變主意', {}, async ({ p }) => {
  await p.evaluate(() => MIX.setMode('beat')); await p.play(['b0', 'b1', 'b2']); await next(p); await p.seek(25); ok(await p.until('APP._nextA && !APP._nextA.paused', 8000) > 0, '開始準備'); await p.evaluate(() => APP._plCtl('pause')); await sleep(400); let s = await p.st(); ok(s.n === 0 && s.i === 0, '按暫停：兩個都停', s);
  await p.evaluate(() => APP._plCtl('play')); await sleep(300); await p.evaluate(() => APP._plCtl('next')); ok(await p.yes('ST().abn === "b1" && !ST().paused && ST().rate === 1 && ST().t < 11 && ST().n === 1'), '按下一首：從頭、原速', await p.st());
});
t('對拍準備到一半才設段落循環', {}, async ({ p }) => {
  await p.evaluate(() => MIX.setMode('beat'));
  for (const ab of ['27-33', '26.4-32.8']) {
    await p.cmd('loop', 'off'); await p.play(['b0', 'b1', 'b2']); await next(p); await p.seek(25); ok(await p.until('APP._nextA && !APP._nextA.paused', 8000) > 0, '開始準備 ' + ab); await p.evaluate(() => { EV.length = 0; }); const r = await p.cmd('loop', ab); ok(r.ok && /循環/.test(r.text), '準備中設循環', r);
    ok(await p.yes('ST().n === 1', 1500), '準備中的下一首停下來', await p.st()); await sleep(9000); const s = await p.st(); ok(s.i === 0 && !s.paused && s.t < 33.3 && !(await p.evaluate(() => EV.join())).includes('leave'), '9 秒後還在循環，沒有接到下一首', [s, await p.evaluate(() => EV)]);
  }
  await p.cmd('loop', 'off'); await p.seek(22); ok(await p.until('ST().i === 1', 15000) > 0, '取消循環：照常接下一首');
});
t('單曲循環、播完就停、拖到空白處', {}, async ({ p }) => {
  await p.evaluate(() => APP.setState({ plRepeat: 'one' })); await p.play(['v0', 'v1']); await sleep(1500); await p.seek(22.5); await sleep(300); let m = await p.mark(); ok(await p.until('ST().t < 14 && ST().t > 11', 9000) > 0 && (await p.st()).i === 0, '單曲循環回到有聲處', await p.st()); let g = await p.gap(m); ok(g.ms < 500, '單曲循環的空白（毫秒）', g);
  await p.evaluate(() => APP.setState({ plRepeat: 'all' })); await p.seek(25.5); await sleep(1200); let s = await p.st(); ok(s.abn === 'v0' && s.t > 26, '拖到結尾空白：照播不跳走', s); await p.seek(3); await sleep(1200); s = await p.st(); ok(s.t > 3.5 && s.t < 6, '拖到開頭空白：照播不跳走', s);
  await p.seek(20); await p.cmd('sleep', 'song'); ok(await p.until('!APP.state.playAbn', 9000) > 0, '這首播完就停'); s = await p.st(); ok(s.i === 0 && s.t > 24.7 && s.t < 25.6, '停在有聲音結束的地方', s);
  await p.evaluate(() => { APP._plCtl('play'); APP.setState({ plRepeat: 'off' }); MIX.setMode('fade'); }); ok(await p.yes('ST().i === 1 && !ST().paused'), '再按播放接下一首'); await p.until('APP._audio._live && ST().t >= 8.8', 12000); /* 真的出聲、跳過開頭空白之後才拖：還沒載好就設位置會被起點蓋掉 */ await p.seek(23); ok(await p.until('!APP.state.playAbn', 9000) > 0 && await p.evaluate(() => EV.includes('listend:v1')), '清單播完', await p.st());
});
t('iPhone 緊接', { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', vp: { width: 360, height: 640 }, touch: true }, async ({ p }) => {
  await p.play(['v0', 'v1']); ok(await p.yes('ST().t > 8.8'), '出聲後跳過開頭空白', await p.st()); await p.seek(23); await sleep(300); const m = await p.mark(); ok(await p.until('APP._qIdx === 1 && ST().t > 10', 9000) > 0, '接到下一首', await p.st()); const g = await p.gap(m); ok(g.n > 100 && g.ms < 900, 'iPhone 模擬的間隔（毫秒，下一首是新載的）', g);
  await p.click('.amp-mini .am-t'); await p.waitForSelector('.amp-full'); await p.click('.amp-more'); const x = await p.$('[data-xi=mix]'); ok(/緊接/.test(await x.textContent()), '選單寫緊接'); await x.click(); ok(/iPhone 會直接緊接下一首/.test(await p.textContent('.amp-xpop')) && await p.evaluate(() => { const b = document.querySelector('.amp-xpop').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }), '說明看得到、不破版'); ok(!(await p.cmd('mix', 'beat')).ok, '指令也老實說做不到');
});
t('選單、指令、登記', {}, async ({ p }) => {
  await p.play(['v0', 'v1', 'v2']); await p.click('.amp-mini .am-t'); await p.waitForSelector('.amp-full'); await p.click('.amp-more'); await p.click('[data-xi=mix]'); ok(await p.evaluate(() => [...document.querySelectorAll('.amp-xpop button')].every(b => b.offsetHeight >= 44) && document.activeElement.getAttribute('aria-checked') === 'true'), '每項 44px、焦點在目前的選項');
  { /* 鍵盤：上下移動、不會快轉、Tab 收起、選完焦點回「⋯」 */
    const f = () => p.evaluate(() => { const a = document.activeElement; return a.dataset.v || (a.classList.contains('amp-more') ? 'more' : a.tagName); }), l = [await f()]; for (const k of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'Home', 'End']) { await p.keyboard.press(k); l.push(await f()); } ok(l.join() === 'fade,beat,cut,beat,cut,beat', '上下鍵、Home、End 移動焦點', l);
    const t0 = (await p.st()).t; await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); const t1 = (await p.st()).t; ok(t1 - t0 < 3 && await f() === 'beat', '左右鍵不會快轉', [t0, t1]); await p.keyboard.press('Tab'); ok(!(await p.$('.amp-xpop')), 'Tab 收起選單'); await p.focus('.amp-more'); await p.keyboard.press('Enter'); await p.focus('[data-xi=mix]'); await p.keyboard.press('Enter'); await p.waitForSelector('.amp-xpop'); await p.keyboard.press('ArrowDown'); await p.keyboard.press(' ');
    ok(await f() === 'more' && !(await p.$('.amp-xpop')) && await p.evaluate(() => MIX.getMode()) === 'beat' && !(await p.st()).paused, '空白鍵選了，焦點回到「⋯」、歌沒停', await f()); await p.evaluate(() => MIX.setMode('fade')); await p.click('.amp-more'); await p.click('[data-xi=mix]');
  }
  await p.keyboard.press('Escape'); ok(await p.$('.amp-full') && !(await p.$('.amp-xpop')) && await p.evaluate(() => document.activeElement.classList.contains('amp-more')), 'Esc 只關選單，焦點回「⋯」'); await p.click('.amp-more'); await p.click('[data-xi=mix]'); await p.click('.amp-xpop button:nth-of-type(3)'); ok(await p.evaluate(() => MIX.getMode() === 'beat' && localStorage.getItem('sekai-amp-mix') === 'beat'), '選了會記住');
  let r = await p.cmd('mix', 'cut'); ok(r.ok && r.now.mix === 'cut' && /緊接/.test(r.text), '指令', r); ok(!(await p.cmd('mix', 'constructor')).ok, '亂給的值'); r = await p.cmd('nope'); ok(!r.ok && r.code === 'unknown', '沒有的指令', r);
  r = await p.evaluate(async () => {
    PLAY(['v0', 'v1', 'v2']); await new Promise(r => setTimeout(r, 1200)); /* 前面點選單慢的時候，第一首可能已經播完 */ const o = {}; const off = EXT.slot('lib-top', { id: 'tst', paint(el) { el.textContent = '<img src=x>試'; } }); EXT.command('tst', (v, T) => T.say('好' + v)); o.cmd = await __player.cmd('tst', 3); document.querySelector('.amp-bot [data-p=lib]').click(); await new Promise(r => setTimeout(r, 200)); o.slot = document.querySelector('.amp-side [data-id=tst]').textContent; off(); o.off = !document.querySelector('.amp-side [data-id=tst]');
    const near = async v => { for (let i = 0; i < 60 && Math.abs(APP._audio.volume - v) >= .02; i++) await new Promise(r => setTimeout(r, 50)); return APP._audio.volume; }; /* 等音量到位（最多 3 秒）再讀，不是固定等 400 毫秒；容許的差不變 */ const u = MIX.onGain(() => .5); MIX.regain(.1); o.vol = await near(.44); u(); MIX.regain(.1); o.vol2 = await near(.88);
    MIX.setSpeed(1.5); o.rate = APP._audio.playbackRate; o.pitch = APP._audio.preservesPitch; APP._plCtl('next'); await new Promise(r => setTimeout(r, 300)); o.rate2 = APP._audio.playbackRate; o.why = EV.includes('leave:v0:skip'); return o;
  }); ok(r.cmd.ok && r.cmd.text === '好3' && r.slot === '<img src=x>試' && r.off, '登記指令與位置', r); ok(Math.abs(r.vol - .44) < .02 && Math.abs(r.vol2 - .88) < .02, '每首音量倍率'); ok(r.rate === 1.5 && r.pitch && r.rate2 === 1 && r.why, '速度換歌後回到 1、跳過的事件', r);
  r = await p.evaluate(async () => {   // 段落循環：hold 擋住結束點；補歌；對切
    const o = {}; const w = ms => new Promise(r => setTimeout(r, ms)); PLAY(['v0', 'v1']); await w(800); const u = MIX.onHold(a => { if (a.currentTime > 24.5) a.currentTime = 22; return true; }); APP._audio.currentTime = 22; await w(5000); o.hold = ST(); u();
    const v = MIX.onNeed(x => (x.left < 1 ? MIX.append([ID('v2')]) > 0 : false)); APP._plCtl('next'); await w(400); o.need = APP._queue.length; v(); PLAY(['b0', 'b1']); await w(1500); const n = APP._newAudio('b2'), L = MIX.aligner(n, () => APP._audio.currentTime, 1); n.play(); for (let i = 0; i < 140 && !L.ok(.02); i++) { L.step(); await w(100); } o.al = L.err(); const q = APP._qIdx; o.sw = MIX.swap(n, 120); await w(500); o.now = ST(); o.q = APP._qIdx === q; return o;
  }); ok(r.hold.i === 0 && r.hold.t < 25, '登記的段落循環擋得住接歌', r.hold); ok(r.need === 3, '佇列快沒了可以同步補歌', r.need); ok(r.al < .02 && r.sw && r.now.abn === 'b2' && r.now.t > 9.5 && r.now.vol > .8 && r.now.n === 1 && r.q, '同一秒換成另一個音源', r);
});

const br0 = T.filter(x => !ONLY || x.name.includes(ONLY)); let k = 0;
await Promise.all(Array.from({ length: 2 }, async () => { while (k < br0.length) { const x = br0[k++]; let s; if (VB) out.push('---- ' + x.name); try { s = await open(x.opt); s.p.cmd = (a, b) => s.p.evaluate(([c, d]) => __player.cmd(c, d), [a, b]); await x.fn(s); ok(!s.p.err.length, x.name + '：沒有程式錯誤', s.p.err); } catch (e) { bad++; out.push('FAIL ' + x.name + ' ' + String(e && e.message).slice(0, 300)); } if (s) await s.close().catch(() => {}); } }));
await br.close(); srv.closeAllConnections && srv.closeAllConnections(); srv.close(); if (out.length) console.log(out.join('\n'));
console.log(bad ? `ampmix：${bad} 項沒過（共 ${n}）` : `ampmix：全部通過（${n}）`); process.exit(bad ? 1 : 0);
