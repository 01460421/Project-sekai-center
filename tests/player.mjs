/* 音樂播放器：接歌、提前緩衝、壞來源、暫停意圖、睡眠定時、佇列復原、接著聽、小手機版面，與 window.__player 的每個指令。
   node tests/player.mjs            用 js/app.min.js（要先跑 tools/build-min.py）
   node tests/player.mjs --src      改用 js/app.js（還沒重建 .min.js 時）
   node tests/player.mjs --only=字  只跑名稱有這幾個字的情境；--v 印出量到的數字
   不連正式站：音檔是這裡產生的 wav，由本機伺服器給，可以限速、延遲、不回應、404；曲庫也是假的。 */
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SRC = process.argv.includes('--src'), VB = process.argv.includes('--v'), ONLY = ((process.argv.find(a => a.startsWith('--only=')) || '').slice(7));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0, n = 0; const out = [], ok = (v, t, x) => { n++; if (!v) { bad++; out.push('FAIL ' + t + (x === undefined ? '' : ' ' + JSON.stringify(x))); } else if (VB) out.push('ok   ' + t + (x === undefined ? '' : ' ' + JSON.stringify(x))); };

/* 40 秒、16 kHz、8 位元單聲道＝每秒 128 kbit */
const SEC = 40, SR = 16000, WAV = (() => { const l = SEC * SR, b = Buffer.alloc(44 + l); b.write('RIFF', 0); b.writeUInt32LE(36 + l, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(l, 40); for (let i = 0; i < l; i++) b[44 + i] = 128 + Math.round(60 * Math.sin(i * .17)); return b; })();
const TY = { js: 'text/javascript', css: 'text/css', html: 'text/html; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };
const verOf = (f, m) => new RegExp("(/js/" + m + "\\.js\\?v=[^']+)'").exec(fs.readFileSync(path.join(ROOT, f), 'utf8'))[1];
const PGU = verOf('js/amp.js', 'playguard');
const br = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

async function open(o = {}) {
  const net = { bps: o.bps || 0, lat: o.lat || 0, rule: o.rule || null, log: [], down: false }, act = new Set();
  const iv = setInterval(() => { if (!act.size) return; const share = net.bps ? Math.ceil(net.bps / 8 * .05 / act.size) : 1e9; for (const c of [...act]) { if (net.down) { c.r.destroy(); act.delete(c); continue; } if (net.bps && c.r.writableLength > 16384) continue; const b = WAV.subarray(c.s, Math.min(c.s + share, c.e + 1)); c.s += b.length; c.r.write(b); if (c.s > c.e) { c.r.end(); act.delete(c); } } }, 50);
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]), m = /^\/aud\/(sb|mr)\/.*\/([^/]+)\.mp3$/.exec(p), H = { 'access-control-allow-origin': '*' };
    if (m) {
      const L = { h: m[1], k: m[2], t: Date.now() }; net.log.push(L); if (net.down) return q.socket.destroy();
      const a = net.rule && net.rule(L); if (a === 'hang') return;
      return void setTimeout(() => { if (a === 404) { r.writeHead(404, H); return r.end(); } const g = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), s = g ? +g[1] : 0, e = g && g[2] ? +g[2] : WAV.length - 1; r.writeHead(g ? 206 : 200, Object.assign({ 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'content-length': e - s + 1 }, g && { 'content-range': `bytes ${s}-${e}/${WAV.length}` }, H)); const c = { r, s, e }; act.add(c); r.on('close', () => act.delete(c)); r.on('error', () => {}); }, net.lat);
    }
    let f = p === '/' ? '/app.html' : p; if (SRC) f = f.replace('/js/app.min.js', '/js/app.js');
    fs.readFile(path.join(ROOT, f), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[f.split('.').pop()] || 'application/octet-stream' }); r.end(b); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const BASE = 'http://127.0.0.1:' + srv.address().port;
  const ctx = await br.newContext({ serviceWorkers: 'block', viewport: o.vp || { width: 1100, height: 800 }, userAgent: o.ua, hasTouch: !!o.touch, isMobile: !!o.touch });
  await ctx.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  await ctx.addInitScript(() => {
    try { ['sekai-guide-done', 'sekai-guide-hide', 'sekai-lang-ask', 'sekai-survey-done'].forEach(k => localStorage.setItem(k, '1')); } catch (e) {}
    const A0 = window.Audio; window.ELS = []; window.Audio = function (u) { const a = u === undefined ? new A0() : new A0(u); ELS.push(a); return a; }; window.Audio.prototype = A0.prototype;
    window.S = []; const last = new Map(); setInterval(() => { let on = ''; for (const a of ELS) { const p = last.get(a); if (!a.paused && !a.ended && p !== undefined && a.currentTime > p && a.volume > .03) on += (a._abn || '?') + ' '; last.set(a, a.currentTime); } S.push([performance.now(), on]); }, 20);
  });
  const p = await ctx.newPage(); p.err = []; p.on('pageerror', e => p.err.push(e.message));
  p.setup = async () => {
    await p.waitForSelector('.amp-mini', { state: 'attached', timeout: 40000 });
    await p.evaluate(async U => {
      const g = await import(U); for (let i = 0; i < 100 && !g._dbg().A; i++) await new Promise(r => setTimeout(r, 100)); const A = window.APP = g._dbg().A;
      window.SG = Array.from({ length: 300 }, (_, i) => ({ id: 9001 + i, title: (i === 7 ? 'ロキ' : '測試曲') + i, composer: 'p' + i % 5, units: [i % 2 ? 'ln' : 'vbs'], abnV: 'v' + i, abnS: i % 3 ? 's' + i : '', jkt: '', lv: { easy: 5, normal: 10, hard: 15, expert: 25, master: 30, append: 0 }, ac: {}, notes: {} }));
      A.loadSongs = () => Promise.resolve(); const ca = A._audioCands.bind(A); A._audioCands = u => ca(u).map(y => { const m = /^https:\/\/storage\.([^/]+)\/(.+)$/.exec(y); return m ? location.origin + '/aud/' + (/pjsk/.test(m[1]) ? 'mr' : 'sb') + '/' + m[2] : y; });
      const ss = A.setState.bind(A); A.setState = (o, f) => ss(o && o.songs && o.songs !== SG ? Object.assign({}, o, { songs: SG }) : o, f);   // 開站時已經在載的真曲庫可能晚到，不能把假的蓋掉
      A.setState({ songs: SG, plFull: true }); await new Promise(r => setTimeout(r, 100));
      window.ST = () => { const a = A._audio; return { i: A._qIdx, q: (A._queue || []).length, id: A._cur && A._cur.id, abn: a && a._abn, t: a ? a.currentTime : 0, paused: a ? a.paused : true, vol: a ? a.volume : 0, ui: A.state.playAbn, nx: A._nextA && A._nextA._abn, n: ELS.filter(x => !x.paused).length }; };
      window.PLAY = (ids, i) => { const l = ids.map(k => SG[k]); l._only = 1; A._queueFrom(l, l[i || 0]); };
    }, PGU);
  };
  await p.goto(BASE + '/app.html?page=settings', { waitUntil: 'domcontentloaded' }); await p.setup();
  p.st = () => p.evaluate(() => ST());
  p.until = async (f, ms = 15000) => { const z = Date.now(); while (Date.now() - z < ms) { if (await p.evaluate(f)) return Date.now() - z; await sleep(40); } return -1; };
  p.yes = async (f, ms = 4000) => (await p.until(f, ms)) >= 0;   // 等到成立為止（機器忙的時候固定秒數不準）；一直不成立就是真的壞
  p.live = () => p.until('APP._audio && APP._audio._live');
  p.play = async (ids, i) => { await p.evaluate(([a, b]) => PLAY(a, b), [ids, i || 0]); return p.live(); };
  p.seek = t => p.evaluate(x => { APP._audio.currentTime = x; }, t);
  p.cmd = (k, a) => p.evaluate(([x, y]) => __player.cmd(x, y), [k, a]);
  /* 開始出聲之後，連續 60ms 以上完全沒聲音的總長。用「沒聲音的取樣次數 × 20ms」算：機器忙到取樣自己晚到的那段不算（那時候聲音照樣在播） */
  p.gap = () => p.evaluate(() => { let c = 0, s = 0, on = false; for (const [, x] of S) { if (x) { if (c > 3) s += c * 20; c = 0; on = true; } else if (on) c++; } return s; });
  return { p, net, BASE, close: async () => { clearInterval(iv); await ctx.close(); srv.closeAllConnections && srv.closeAllConnections(); srv.close(); } };
}
const T = [];
const t = (name, opt, fn) => T.push({ name, opt, fn });

t('接歌與手動換歌', {}, async ({ p }) => {
  await p.play([0, 1, 2, 3]); await p.until('APP._nextA && APP._nextA.readyState > 2'); await p.evaluate(() => { S.length = 0; });
  await p.seek(36); ok(await p.until('APP._qIdx === 1', 8000) > 0, '自然接到下一首'); await sleep(3500); ok(await p.gap() < 150, '接歌沒有空白', await p.gap());
  await p.until('APP._nextA && APP._nextA.readyState > 2'); const els = await p.evaluate(() => ELS.length); await p.evaluate(() => APP._plCtl('next')); ok(await p.yes('ST().i === 2 && !ST().paused && ST().abn === "v2"', 2000), '按下一首', await p.st()); let s; await sleep(300);
  await p.evaluate(() => APP._plCtl('prev')); ok(await p.yes('ST().i === 1 && ST().abn === "v1" && !ST().paused && ST().n === 1', 2000), '按上一首', await p.st()); ok(await p.evaluate(() => ELS.length) - els <= 1, '下一首、上一首沿用已載好的，不重新下載');
  await p.evaluate(() => APP.setState({ plRepeat: 'one' })); await sleep(100); await p.evaluate(() => APP._plCtl('next')); ok(await p.yes('ST().i === 2 && ST().abn === "v2"'), '單曲循環時按下一首要前進');
  const e0 = await p.evaluate(() => { S.length = 0; return ELS.length; }); await p.live(); await p.seek(38.5); await sleep(3500); s = await p.st(); ok(s.i === 2 && s.t < 4 && !s.paused && await p.evaluate(() => ELS.length) === e0, '單曲循環用同一個音源接回開頭', s); ok(await p.gap() < 400, '單曲循環接回的空白', await p.gap());
});
t('連按下一首只載最後那首', { bps: 3e6, lat: 200 }, async ({ p, net }) => {
  await p.play([0, 1, 2, 3, 4, 5, 6, 7]); await sleep(300); net.log.length = 0;
  await p.evaluate(async () => { for (let i = 0; i < 5; i++) { APP._plCtl('next'); await new Promise(r => setTimeout(r, 120)); } }); await p.live(); const s = await p.st(); ok(s.i === 5 && !s.paused, '停在第 6 首', s);
  const k = net.log.map(l => l.k); ok(!k.includes('v2') && !k.includes('v3') && !k.includes('v4'), '中間的歌沒有下載', k);
  await p.evaluate(() => { APP._plCtl('next'); APP._plCtl('next'); APP._plCtl('pause'); }); await sleep(900); ok((await p.st()).ui === '' && (await p.st()).n === 0, '連按後馬上暫停：不會自己又播起來');
});
t('慢速網路：不跟下一首搶頻寬', { bps: 2e5, lat: 300 }, async ({ p, net }) => {
  await p.play([0, 1, 2]); await sleep(5000); ok(!net.log.some(l => l.k === 'v1'), '目前這首緩衝不夠時不抓下一首', net.log.map(l => l.k)); await sleep(9000); ok(await p.gap() < 300, '播放中沒有斷', await p.gap());
  // 等到「真的該抓了」為止再驗：慢的機器上這首可能晚十幾秒才開始播，用固定 20 秒會在條件剛成立時就逾時（CI 實測：逾時當下 _ahead() 已是 true）
  await p.until('APP._nextA || (APP._audio && APP._audio.duration - APP._audio.currentTime < 24)', 60000);
  ok(await p.until('APP._nextA', 30000) > 0, '緩衝夠了（或快播完）會開始抓下一首', await p.evaluate(() => [APP._ahead(), APP._hd, APP._bw, APP._audio.currentTime, APP._audio.duration, APP._audio.networkState, APP._pnT]));
});
t('來源壞掉', { rule: l => (l.h === 'sb' && l.k !== 'v0' ? 'hang' : 0) }, async ({ p, net }) => {
  await p.play([0, 1, 2]); await p.until("APP._nextA && APP._nextA.readyState > 2 && /\\/mr\\//.test(APP._nextA.src)", 15000); await p.evaluate(() => { S.length = 0; }); await p.seek(36); await p.until('APP._qIdx === 1', 8000); await sleep(3500);
  ok(await p.gap() < 150, '下一首主來源不回應：預載時就換好，沒有空白', await p.gap()); ok(net.log.some(l => l.k === 'v1' && l.h === 'mr'), '改走備用來源');
  net.rule = l => (l.k === 'v5' ? 404 : 0); await p.play([4, 5, 6]); await p.until('APP._dead && APP._dead[9006]', 8000); await p.evaluate(() => APP._plCtl('next')); ok(await p.yes('ST().i === 2'), '每個來源都壞的歌先跳過', await p.st());
});
t('第一首就不回應、暫停意圖', { rule: l => (l.h === 'sb' ? 'hang' : 0) }, async ({ p, net }) => {
  const ms = await p.play([0, 1]); ok(ms > 0 && ms < 7000, '不回應的來源幾秒內換掉', ms);
  net.lat = 500; net.rule = l => (l.h === 'sb' ? 404 : 0); await p.evaluate(() => { PLAY([8, 9]); }); await sleep(200); await p.evaluate(() => APP._plCtl('pause')); await sleep(4000); let s = await p.st(); ok(s.paused && s.ui === '', '載入失敗換來源時，按過暫停就不自己播', s);
  net.lat = 0; await p.evaluate(() => APP._plCtl('play')); ok(await p.live() >= 0, '再按播放就會播'); ok(await p.yes('ST().vol > .3', 8000), '有聲音', await p.st());
});
t('斷線幾秒再恢復', { bps: 4e5, lat: 200 }, async ({ p, net }) => { await p.play([0, 1]); await sleep(5000); net.down = true; await sleep(4000); net.down = false; await sleep(5000); const s = await p.st(); ok(!s.paused && s.i === 0 && s.t > 9 && await p.gap() < 300, '緩衝撐過斷線、之後續傳', [s.t, await p.gap()]); });
t('交叉淡入途中暫停、播完清單', {}, async ({ p }) => {
  await p.play([0, 1]); await p.until('APP._nextA && APP._nextA.readyState > 2'); await p.seek(36.5); await p.until('APP._qIdx === 1'); await sleep(500); await p.evaluate(() => APP._plCtl('pause')); await sleep(100); ok((await p.st()).n === 0, '兩首都要馬上停', await p.st());
  await p.evaluate(() => { APP._plCtl('play'); APP.setState({ plRepeat: 'off', plFull: false }); APP._AC.clip = 12; }); ok(await p.yes('ST().vol > .3'), '續播音量回得來'); await p.evaluate(() => { APP._playSong(APP._queue[1]); }); await p.live(); await p.until('!APP.state.playAbn', 16000); let s = await p.st(); ok(s.paused, '試聽清單播完停下', s);
  await p.evaluate(() => APP._plCtl('play')); await p.live(); await p.yes('ST().vol > .3'); s = await p.st(); ok(s.i === 0 && s.vol > .3 && !s.paused, '再按播放：從第一首、有聲音', s);
});
t('試聽切成完整後從頭播', {}, async ({ p }) => { await p.evaluate(() => APP.setState({ plFull: false })); await p.play([0, 1]); await p.until('APP._nextA && APP._nextA.readyState > 2'); ok(await p.evaluate(() => APP._nextA._st) === 10, '試聽從第 10 秒'); await p.evaluate(() => APP.renderVals().onPlayerFull()); await sleep(200); await p.seek(36); await p.until('APP._qIdx === 1'); await sleep(200); ok((await p.st()).t < 3, '下一首從頭播', await p.st()); });
t('睡眠定時碰到換歌', {}, async ({ p }) => {
  await p.play([0, 1, 2]); await p.cmd('sleep', 'song'); await p.seek(36); ok(await p.until('!APP.state.playAbn', 8000) > 0, '這首播完就停'); const s = await p.st(); ok(s.i === 0 && s.paused && !(await p.evaluate(() => S.some(x => /v1 /.test(x[1])))), '停在這首、下一首沒有響', s);
  await p.evaluate(() => APP._plCtl('play')); await p.live(); ok((await p.st()).i === 1, '之後按播放接下一首'); await p.seek(30); await p.cmd('sleep', .05); await sleep(12500); ok((await p.st()).ui === '' && (await p.st()).n === 0, '淡出時剛好換歌也會停', await p.st());
});
t('睡眠定時停了以後背景音樂不接著響', {}, async ({ p }) => {
  const wait = ms => p.evaluate(x => new Promise(r => setTimeout(r, x)), ms), bg = () => p.evaluate(() => { const s = __bgm.state(); return { playing: s.playing, busy: s.busy, hold: window.__bgmHold }; });   // 在頁面裡等：背景音樂的 1.5 秒也是頁面的計時器，一定排在前面
  await p.evaluate(async () => { (await APP._bgm()).set(true); }); ok(await p.yes('__bgm.state().playing', 8000), '背景音樂打開了', await bg());
  await p.play([0, 1, 2]); ok(await p.yes('!__bgm.state().playing'), '播放器出聲，背景音樂讓開', await bg());
  await p.cmd('sleep', 'song'); await p.seek(36); ok(await p.until('!APP.state.playAbn', 8000) > 0, '這首播完就停'); await wait(3000); ok(!(await bg()).playing, '「這首播完就停」之後背景音樂沒有自己響', await bg());
  await p.evaluate(() => APP._plCtl('play')); await p.live(); await p.until('!APP._audio.paused'); await p.evaluate(() => APP._plCtl('pause')); ok(await p.yes('__bgm.state().playing', 8000), '自己再按播放、暫停：背景音樂照常接回來', await bg());
  await p.evaluate(() => APP._plCtl('play')); await p.until('!APP._audio.paused && !__bgm.state().playing'); await p.cmd('sleep', .02); ok(await p.until('!APP.state.playAbn && !window.ELS.some(a => a._abn && !a.paused)', 20000) > 0, '分鐘定時時間到停下來'); await wait(3000); ok(!(await bg()).playing, '分鐘定時停了之後背景音樂也沒有自己響', await bg());
  await p.evaluate(() => { __bgm.set(false); __bgm.set(true); }); ok(await p.yes('__bgm.state().playing', 8000), '在設定重新打開背景音樂會響', await bg());
});
t('縮成圓鈕後鍵盤還操作得到', {}, async ({ p, BASE }) => {
  const at = () => p.evaluate(() => { const m = document.querySelector('.amp-mini'), a = document.activeElement; return { disc: m.classList.contains('disc'), tab: m.getAttribute('tabindex'), role: m.getAttribute('role'), label: m.getAttribute('aria-label'), on: a === m ? 'mini' : (a && a.className) || '', ring: getComputedStyle(m).outlineStyle, y: scrollY, paused: ST().paused }; });
  await p.play([0, 1]); await p.focus('.amp-mini .am-min'); await p.keyboard.press('Enter'); let s = await at(); ok(s.disc && s.tab === '0' && s.role === 'button' && s.label === '展開播放器' && s.on === 'mini' && s.ring !== 'none', '縮小後焦點留在圓鈕上、看得到外框、是一顆按鈕', s);
  await p.keyboard.press('Shift+Tab'); const away = (await at()).on; await p.keyboard.press('Tab'); ok(away !== 'mini' && (await at()).on === 'mini', 'Tab 走得到圓鈕', [away, (await at()).on]);
  await p.keyboard.press(' '); const e = await at(); ok(!e.disc && e.tab === null && e.role === 'region' && e.label === '播放器' && /am-pp/.test(e.on) && e.y === s.y && e.paused === s.paused, '空白鍵展開：焦點到播放鍵、頁面沒捲動、歌沒被動到', e);
  await p.keyboard.press('Enter'); ok(await p.yes('ST().paused') && !(await at()).disc, '展開後播放鍵的 Enter 只管暫停，不會又縮回去', await at());
  await p.focus('.amp-mini .am-min'); await p.keyboard.press('Enter'); await p.goto(BASE + '/app.html?page=settings', { waitUntil: 'domcontentloaded' }); await p.setup(); s = await at(); ok(s.disc && s.tab === '0' && s.role === 'button' && s.label === '展開播放器', '重新整理後還是圓鈕，鍵盤一樣走得到', s);
  await p.focus('.amp-mini'); await p.keyboard.press('Enter'); s = await at(); ok(!s.disc && s.tab === null && /am-pp/.test(s.on), '重新整理後 Enter 也能展開', s);
});
t('佇列：移除、清空、復原、插播', {}, async ({ p }) => {
  await p.play([0, 1, 2, 3]); await p.evaluate(() => APP._plCtl('pause')); await p.evaluate(() => APP.renderVals().onQueueRemove({ currentTarget: { dataset: { i: '0' } }, stopPropagation() {} })); await sleep(600); let s = await p.st(); ok(s.id === 9002 && s.paused && s.n === 0, '暫停中移除目前這首：不出聲', s);
  await p.evaluate(() => APP._undoFn()); await sleep(300); s = await p.st(); ok(s.q === 4 && s.id === 9001 && s.paused, '復原', s);
  await p.evaluate(() => APP.renderVals().onQueueClear()); await sleep(200); ok((await p.st()).q === 0 && !(await p.evaluate(() => APP._cur)), '清空'); await p.evaluate(() => APP._undoFn()); await sleep(200); ok((await p.st()).q === 4, '清空可以復原');
  await p.evaluate(() => { APP.setState({ sq: '' }); APP._qPut([SG[20]], 'now'); }); await p.live(); s = await p.st(); ok(s.id === 9021 && s.q === 5 && await p.evaluate(() => APP._queue[2].id) === 9002, '插播：原本的佇列接在後面', s);
  await p.evaluate(() => { APP._queue = null; APP._queueOrig = null; APP._queueFrom([SG[7]], SG[7]); }); ok((await p.st()).q >= 20 && await p.evaluate(() => new Set(APP._queue.map(x => x.id)).size === APP._queue.length), '只點一首：後面自動接歌，不重複', await p.st());
});
t('關掉再開：接著聽', {}, async ({ p, BASE }) => {
  await p.play([0, 1, 2, 3], 2); await p.seek(17); await sleep(500); await p.cmd('repeat', 'off'); await p.cmd('volume', 50); await sleep(600);
  await p.goto(BASE + '/privacy.html'); await p.goto(BASE + '/app.html?page=settings', { waitUntil: 'domcontentloaded' }); await p.setup(); await sleep(600);
  ok(/接著聽/.test(await p.textContent('.amp-mini .am-t')) && (await p.st()).n === 0, '迷你列提示接著聽、不自動出聲', await p.textContent('.amp-mini .am-t')); await p.click('.amp-mini .am-pp'); await p.live(); await sleep(3200); const s = await p.st(); ok(s.id === 9003 && s.t > 16 && s.q === 4 && Math.abs(s.vol - .44) < .05 && await p.evaluate(() => APP.state.plRepeat) === 'off', '從原本那首、那一秒接，音量與模式也記得', s);
});
for (const [w, h] of [[360, 640], [375, 667]]) t('小手機 ' + w + 'x' + h, { vp: { width: w, height: h }, touch: true }, async ({ p }) => {
  await p.play([7, 1, 2]); await p.click('.amp-mini .am-t'); await p.waitForSelector('.amp-full'); await sleep(700);
  const r = await p.evaluate(() => { const o = []; ['.amp-shuf', '.amp-prev', '.amp-pp', '.amp-next', '.amp-rep', '.amp-close', '.amp-more', '.amp-bot button'].forEach(s => { const e = document.querySelector('.amp-full ' + s), b = e.getBoundingClientRect(); [.12, .5, .88].forEach(k => { const x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height * k); if (!e.contains(x)) o.push(s + k); }); }); const a = document.querySelector('.amp-full .amp-art').getBoundingClientRect(), c = document.querySelector('.amp-close').getBoundingClientRect(); if (a.top < c.bottom - 2 && a.height) o.push('art'); return o; }); ok(!r.length, '每顆按鈕都點得到、封面不蓋到上方', r);
});
t('全螢幕播放器', {}, async ({ p }) => {
  await p.evaluate(() => PLAY(SG.map((x, i) => i), 5)); await p.live(); await p.click('.amp-mini .am-t'); await p.waitForSelector('.amp-full'); await sleep(500);
  await p.click('.amp-bot [data-p=queue]'); let c = await p.evaluate(() => document.querySelectorAll('.amp-side .amp-row').length); ok(c <= 62, '佇列先畫一部分', c); ok(/共 294 首/.test(await p.textContent('.amp-side')), '標出後面幾首'); await p.evaluate(() => { const l = document.querySelector('.amp-side .amp-list'); l.scrollTop = l.scrollHeight; }); ok(await p.yes(`document.querySelectorAll('.amp-side .amp-row').length > ${c}`), '捲到底再補');
  await p.evaluate(() => { document.querySelectorAll('.amp-side .hd')[0].focus(); }); await p.keyboard.press('ArrowDown'); await sleep(200); ok(await p.evaluate(() => APP._queue[7].id === 9007 && APP._queue[6].id === 9008), '鍵盤排序'); await p.evaluate(() => { document.querySelectorAll('.amp-side .amp-row .t')[3].focus(); }); await p.keyboard.press('Enter'); ok(await p.yes('ST().i === 8'), '鍵盤點歌', await p.st());
  await p.live(); await p.evaluate(() => APP._plCtl('pause')); const b = await (await p.$('.amp-prog input')).boundingBox(); await sleep(500); const v = await p.evaluate(() => +document.querySelector('.amp-prog input').value), x = b.x + 6 + (b.width - 12) * v / 1000; await p.mouse.move(x, b.y + 22); await p.mouse.down(); await p.mouse.move(x + 150, b.y + 22, { steps: 5 }); await p.mouse.move(x, b.y + 22, { steps: 5 }); await p.mouse.up(); await sleep(100); ok(!(await p.evaluate(() => document.querySelector('.amp-full')._dragging())), '拖出去再拖回來，進度條要恢復'); ok(/共/.test(await p.getAttribute('.amp-prog input', 'aria-valuetext')), '進度條報讀');
  await p.click('.amp-rep'); await sleep(200); ok(/單曲循環/.test(await p.getAttribute('.amp-rep', 'aria-label')) && /單曲循環/.test(await p.textContent('.amp-toast')), '重複模式看得出來'); await p.click('.amp-rep'); await p.click('.amp-rep');
  await p.click('.amp-more'); await p.click('[data-m=sleep]'); await p.waitForSelector('.amp-slpm'); await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('Escape'); ok(await p.$('.amp-full') && !(await p.$('.amp-slpm')), 'Esc 先關睡眠選單');
  await p.click('.amp-bot [data-p=lib]'); await p.fill('.amp-sq', 'ロキ'); ok(await p.until("document.querySelector('.amp-sres .amp-row')", 6000) >= 0, '面板裡搜尋'); await p.click('.amp-sres [data-act=snext]'); ok(await p.yes('APP._queue[APP._qIdx + 1].id === 9008'), '搜尋結果下一首播放');
  await p.evaluate(() => APP.renderVals().onQueueClear()); await sleep(300); ok(await p.$('.amp-toast.u button'), '全螢幕裡看得到復原'); await p.click('.amp-toast.u button'); ok(await p.yes('ST().q === 300'), '按復原', await p.st());
});
t('更多面板開播放器', { vp: { width: 390, height: 844 }, touch: true }, async ({ p }) => { await p.evaluate(() => APP.setState({ sheet: true })); await sleep(500); await p.evaluate(() => APP.renderVals().onDock({ currentTarget: { dataset: { p: 'music' } }, preventDefault() {}, stopPropagation() {} })); await sleep(1800); ok(await p.$('.amp-full:not(.closing)'), '打開後不會自己關掉'); });
t('__player 每個指令', {}, async ({ p }) => {
  let r = await p.cmd('now'); ok(r.ok && !r.now.playing && Array.isArray(r.now.next), 'now（沒歌）', r); r = await p.cmd('pause'); ok(!r.ok && r.code === 'none', 'pause（沒歌）', r); r = await p.cmd('resume'); ok(!r.ok, 'resume（沒歌）', r);
  r = await p.cmd('play', { ids: [9001, 9002, 9003], mode: 'now' }); ok(r.ok && r.now.playing && r.now.id === 9001 && r.now.next[0].id === 9002, 'play now', r); r = await p.cmd('play', { ids: [9010], mode: 'next' }); ok(r.ok && r.now.next[0].id === 9010 && r.now.id === 9001, 'play next', r); r = await p.cmd('play', { ids: [9011], mode: 'end' }); ok(r.ok && await p.evaluate(() => APP._queue[APP._queue.length - 1].id) === 9011, 'play end'); r = await p.cmd('undo'); ok(r.ok && r.now.total === 4, 'undo', r);
  r = await p.cmd('play', { ids: [9002], mode: 'now', vocal: 'sekai' }); ok(r.ok && (await p.st()).abn === 's1', 'play 指定版本', await p.st()); r = await p.cmd('play', { ids: [9005], abns: ['xx9'] }); ok(r.ok && (await p.st()).abn === 'xx9', 'play 指定音源'); r = await p.cmd('play', { ids: [1] }); ok(!r.ok, '沒有的歌');
  r = await p.cmd('pause'); ok(r.ok && (await p.st()).paused, 'pause'); r = await p.cmd('resume'); ok(r.ok && !(await p.st()).paused, 'resume', r); const i = (await p.st()).i; r = await p.cmd('next'); ok(r.ok && (await p.st()).i === i + 1, 'next', r); await sleep(600); r = await p.cmd('prev'); ok(r.ok && (await p.st()).i === i, 'prev', r);
  r = await p.cmd('volume', 30); ok(r.ok && r.now.volume === 30, 'volume', r); ok(await p.yes('Math.abs(ST().vol - .264) < .03'), '音量真的變了', await p.st()); ok(!(await p.cmd('volume', 300)).ok, 'volume 超出範圍'); r = await p.cmd('repeat', 'one'); ok(r.ok && r.now.repeat === 'one', 'repeat'); ok(!(await p.cmd('repeat', 'x')).ok, 'repeat 亂給'); await p.cmd('repeat', 'all');
  r = await p.cmd('shuffle', true); ok(r.ok && r.now.shuffle, 'shuffle', r); r = await p.cmd('shuffle', false); ok(r.ok && !r.now.shuffle, 'shuffle 關'); r = await p.cmd('sleep', 15); ok(r.ok && /15/.test(r.text), 'sleep', r); r = await p.cmd('sleep', 0); ok(r.ok, 'sleep 取消'); ok(!(await p.cmd('sleep', -3)).ok, 'sleep 亂給');
  r = await p.cmd('sfx', { surround: true, preset: 'bass' }); ok(r.ok && /開/.test(r.text), 'sfx', r); ok(!(await p.cmd('sfx', { preset: 'constructor' })).ok, 'sfx 亂給'); r = await p.cmd('sfx', { surround: false, preset: 'flat' }); ok(r.ok, 'sfx 關');
  r = await p.cmd('list', { name: '<img src=x onerror=alert(1)>', ids: [9001, 9002, 9001] }); ok(r.ok && await p.evaluate(() => JSON.parse(localStorage.getItem('sekai-playlists') || Object.entries(localStorage).find(e => /onerror/.test(e[1]))[1])[0].ids.length) === 2, 'list', r); await p.evaluate(() => dispatchEvent(new CustomEvent('sc-amp-open', { detail: { p: 'lib' } }))); await sleep(500); ok(!(await p.$('.amp-full img[src=x]')), '清單名稱不當 HTML');
  r = await p.cmd('source', 'sekai'); ok(r.ok && r.now.vocal === 'sekai', 'source 換版本', r); r = await p.cmd('source'); ok(r.ok, 'source 換音源', r); ok(!(await p.cmd('source', 'x')).ok, 'source 亂給'); r = await p.cmd('stop'); ok(r.ok && r.now.total === 0, 'stop', r); r = await p.cmd('constructor'); ok(!r.ok && r.code === 'unknown', '沒有的指令', r);
});
t('指令介面載不到、第一首按上一首、角色名字', {}, async ({ p }) => {
  await p.route('**/js/playerapi.js*', r => r.abort()); let r = await p.evaluate(() => __player.cmd('now').then(x => ['回了', x], e => ['丟出錯誤', String(e)])); ok(r[0] === '回了' && r[1] && r[1].ok === false && r[1].code === 'load' && /重新整理/.test(r[1].text), 'js/playerapi.js 載不到：照約定回 { ok:false }，不是丟出瀏覽器的錯誤', r);
  await p.unroute('**/js/playerapi.js*'); r = await p.cmd('now'); ok(r && r.ok && !r.now.playing, '之後載得到了，再叫一次就正常', r);
  /* 上一首：在頁面裡先回到開頭再按，跟「播超過 5 秒先回到開頭」那條規則分開，機器慢也一樣 */
  const prev = () => p.evaluate(() => { APP._audio.currentTime = APP._audio._st || 0; return __player.cmd('prev'); }), at = async () => { const s = await p.st(); return [s.i, s.id]; };
  await p.play([0, 1, 2]); await p.cmd('repeat', 'off'); r = await prev(); ok(r.ok && r.now.id === 9001 && (await at()).join() === '0,9001' && !(await p.st()).paused, '播完就停：第一首按上一首留在第一首，不繞到最後一首', [r.text, await at()]);
  await p.cmd('next'); await p.cmd('next'); r = await p.cmd('next'); ok(!r.ok && r.code === 'end' && (await at())[0] === 2, '播完就停：最後一首按下一首也不繞回去（兩邊一致）', [r.text, await at()]);
  await p.play([0, 1, 2]); await p.cmd('repeat', 'all'); r = await prev(); ok(r.ok && (await at()).join() === '2,9003', '清單循環：第一首按上一首照舊到最後一首', [r.text, await at()]);
  await p.play([0, 1, 2]); await p.cmd('repeat', 'off'); await p.cmd('next'); r = await prev(); ok(r.ok && (await at()).join() === '0,9001', '播完就停：第二首按上一首照常回第一首', [r.text, await at()]);
  await p.play([0, 1, 2]); await p.cmd('repeat', 'off'); await p.cmd('next'); await p.cmd('next'); await p.evaluate(() => { APP._audio.currentTime = APP._audio._st || 0; for (let i = 0; i < 3; i++) APP._plCtl('prev'); }); await sleep(900); ok((await at()).join() === '0,9001' && await p.yes('!ST().paused'), '播完就停：第三首連按三下上一首停在第一首，不繞回最後一首', await at());
  r = await p.evaluate(() => { const k = APP.state.rateChars; APP.state.rateChars = []; const o = [22, 1, 26, 0, 99].map(c => APP.charName(c)); APP.state.rateChars = [[22, '測試名']]; o.push(APP.charName(22)); APP.state.rateChars = k; return o; }); ok(r.join() === '鏡音鈴,星乃一歌,KAITO,#0,#99,測試名', '卡片資料沒載到：角色用內建的名字，不顯示成 #22；有資料時照資料', r);
});
t('iPhone', { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', vp: { width: 390, height: 844 }, touch: true }, async ({ p }) => { await p.play([0, 1, 2]); let r = await p.cmd('volume', 40); ok(!r.ok && r.code === 'ios_volume' && r.text, 'iPhone 調音量要說做不到', r); await p.cmd('next'); ok((await p.st()).i === 1 && !(await p.st()).paused, 'iPhone 下一首'); await p.evaluate(() => { APP._plCtl('next'); APP._plCtl('prev'); }); await p.live(); ok(!(await p.st()).paused, 'iPhone 連按'); });

const run = T.filter(x => !ONLY || x.name.includes(ONLY)); let k = 0;
await Promise.all(Array.from({ length: 3 }, async () => { while (k < run.length) { const x = run[k++]; let s; try { s = await open(x.opt); const n0 = bad; await x.fn(s); ok(!s.p.err.length, x.name + '：沒有程式錯誤', s.p.err); if (VB || bad > n0) out.push('---- ' + x.name); } catch (e) { bad++; out.push('FAIL ' + x.name + ' ' + String(e && e.message).slice(0, 300)); } if (s) await s.close().catch(() => {}); } }));
await br.close(); if (out.length) console.log(out.join('\n'));
console.log(bad ? `player：${bad} 項沒過（共 ${n}）` : `player：全部通過（${n}）`); process.exit(bad ? 1 : 0);
