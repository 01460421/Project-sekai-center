/* 播放器新功能測試共用：假曲庫、假音檔、開好播放器的頁面（tests/ampver.mjs、tests/amploop.mjs）。
   音檔前 9 秒、後 3 秒空白；用 AudioWorklet 錄每個 audio 真正出來的聲音，不是看 currentTime。
   參數：--src 用 js/app.js（不必先壓縮）　--only=字　--v 印出量到的數字 */
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SRC = process.argv.includes('--src'), VB = process.argv.includes('--v'), ONLY = ((process.argv.find(a => a.startsWith('--only=')) || '').slice(7));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const IPHONE = { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', vp: { width: 360, height: 640 }, touch: true };
let bad = 0, n = 0; const out = [], SR = 48000;
export const ok = (v, t, x) => { n++; if (!v) bad++; if (!v || VB) out.push((v ? 'ok   ' : 'FAIL ') + t + (x === undefined ? '' : ' ' + JSON.stringify(x))); };
/* bpm 0＝連續的音；有 bpm＝每拍一聲 60 毫秒的短音，第一拍在 9 秒 */
export function wav(body, bpm, hz) {
  const l = Math.round((12 + body) * SR), b = Buffer.alloc(44 + l, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + l, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(l, 40);
  for (let i = 9 * SR; i < (9 + body) * SR; i++) { const t = i / SR - 9; if (!bpm || t % (60 / bpm) < .06) b[44 + i] = 128 + Math.round(90 * Math.sin(2 * Math.PI * hz * t)); } return b;
}
const TY = { js: 'text/javascript', css: 'text/css', html: 'text/html; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };
/* o：{ files: { 音源名: wav }, songs: [{ id, abnV, abnS, title }], edge: { 音源名: [頭, 尾] }, data: { '檔名': 內容 } } */
export async function kit(o) {
  const hold = {};   // 這些音源先不給（測載不到）
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]), m = /^\/aud\/.*\/([^/]+)\.mp3$/.exec(p);
    if (m) { if (hold[m[1]] === 'hang') return; const w = !hold[m[1]] && o.files[m[1]]; if (!w) { r.writeHead(404); return r.end(); } const g = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), s = g ? +g[1] : 0, e = g && g[2] ? +g[2] : w.length - 1; r.writeHead(g ? 206 : 200, Object.assign({ 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'content-length': e - s + 1 }, g && { 'content-range': `bytes ${s}-${e}/${w.length}` })); return r.end(w.subarray(s, e + 1)); }
    const d = /^\/data\/(.+)$/.exec(p); if (d && o.data && o.data[d[1]]) { r.writeHead(200, { 'content-type': TY.js }); return r.end(o.data[d[1]]); }
    let f = p === '/' ? '/app.html' : p; if (SRC) f = f.replace('/js/app.min.js', '/js/app.js');
    fs.readFile(path.join(ROOT, f), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[f.split('.').pop()] || 'application/octet-stream' }); r.end(b); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const BASE = 'http://127.0.0.1:' + srv.address().port, amp = fs.readFileSync(path.join(ROOT, 'js/amp.js'), 'utf8'), U = {}; ['playguard', 'ampmix', 'ampext'].forEach(m => { U[m] = new RegExp('(/js/' + m + "\\.js\\?v=[^']+)'").exec(amp)[1]; });
  const br = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  async function open(x = {}) {
    const ctx = await br.newContext({ serviceWorkers: 'block', viewport: x.vp || { width: 1100, height: 800 }, userAgent: x.ua, hasTouch: !!x.touch, isMobile: !!x.touch, locale: 'zh-TW' });
    await ctx.route(u => u.hostname !== '127.0.0.1', r => r.abort());
    await ctx.addInitScript(raw => {
      try { ['sekai-guide-done', 'sekai-guide-hide', 'sekai-lang-ask', 'sekai-survey-done'].forEach(k => localStorage.setItem(k, '1')); } catch (e) {}
      if (raw) return;   // 要用等化器時不能錄音：同一個 audio 只能接一次
      const A0 = window.Audio, C = new AudioContext(), code = `registerProcessor('env', class extends AudioWorkletProcessor { constructor() { super(); this.b = []; } process(i) { const x = i[0][0]; let p = 0; if (x) for (const v of x) { const a = Math.abs(v); if (a > p) p = a; } this.b.push([currentFrame, p]); if (this.b.length >= 32) { this.port.postMessage(this.b); this.b = []; } return true; } });`;
      const rdy = C.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))); window.ENV = []; window.RATE = C.sampleRate; window.CTX = C;
      window.Audio = function (u) { const a = u === undefined ? new A0() : new A0(u), src = C.createMediaElementSource(a), rec = { a, e: [] }; ENV.push(rec); src.connect(C.destination); rdy.then(() => { const w = new AudioWorkletNode(C, 'env'); w.port.onmessage = m => { for (const x of m.data) if (x[1] > .02) rec.e.push(x); }; src.connect(w); w.connect(C.destination); }); C.resume(); return a; }; window.Audio.prototype = A0.prototype;
      /* 全部 audio 合起來最長的空白（毫秒） */
      window.GAP = from => { const s = new Set(); for (const r of ENV) for (const x of r.e) if (x[0] >= from) s.add(x[0]); const l = [...s].sort((a, b) => a - b); let g = 0; for (let i = 1; i < l.length; i++) g = Math.max(g, l[i] - l[i - 1] - 128); return Math.round(g / RATE * 1000); };
      /* 全部 audio 合起來每一聲開始的時間（秒） */
      window.HITS = from => { const s = new Set(); for (const r of ENV) for (const x of r.e) if (x[0] >= from) s.add(x[0]); const l = [...s].sort((a, b) => a - b), h = []; for (let i = 0; i < l.length; i++) if (!i || l[i] - l[i - 1] > RATE * .05) h.push(l[i] / RATE); return h; };
    }, !!x.raw);
    const p = await ctx.newPage(); p.err = []; p.on('pageerror', e => p.err.push(e.message));
    await p.goto(BASE + '/app.html?page=settings', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('.amp-mini', { state: 'attached', timeout: 40000 });
    await p.evaluate(async ([U, SS, edge]) => {
      const g = await import(U.playguard); for (let i = 0; i < 100 && !(g._dbg().A && g._dbg().A._mix && g._dbg().A._ver); i++) await new Promise(r => setTimeout(r, 100)); const A = window.APP = g._dbg().A; window.MIX = await import(U.ampmix); window.EXT = await import(U.ampext);
      window.SG = SS.map(s => Object.assign({ composer: 'p', units: ['ln'], abnV: '', abnS: '', jkt: '', lv: { master: 30 }, ac: {}, notes: {} }, s));
      A.loadSongs = () => Promise.resolve(); const ca = A._audioCands.bind(A); A._audioCands = u => ca(u).map(y => { const m = /^https:\/\/storage\.([^/]+)\/(.+)$/.exec(y); return m ? location.origin + '/aud/' + m[2] : y; });
      const ss = A.setState.bind(A); A.setState = (o, f) => ss(o && o.songs && o.songs !== SG ? Object.assign({}, o, { songs: SG }) : o, f); MIX.setData({ edge, fil: {}, bpm: {} });
      A.setState({ songs: SG, plFull: true }); await new Promise(r => setTimeout(r, 100));
      window.PLAY = (ids, i) => { const l = ids.map(d => SG.find(s => s.id === d)); l._only = 1; A._queueFrom(l, l[i || 0]); };
      window.ST = () => { const a = A._audio; return { i: A._qIdx, abn: a && a._abn, t: a ? +a.currentTime.toFixed(2) : 0, paused: a ? a.paused : true, vol: a ? +a.volume.toFixed(2) : 0, muted: a ? a.muted : false, rate: a ? a.playbackRate : 0, ui: A.state.playAbn, pref: A._pref || A.state.vocalPref }; };
      window.EV = []; ['song', 'leave', 'listend'].forEach(k => MIX.on(k, o => EV.push(k + ':' + o.abn + (o.why ? ':' + o.why : ''))));
    }, [U, o.songs, o.edge]);
    p.st = () => p.evaluate(() => ST()); p.cmd = (a, b) => p.evaluate(([c, d]) => __player.cmd(c, d), [a, b]); p.seek = t => p.evaluate(v => { APP._audio.currentTime = v; }, t); p.mark = () => p.evaluate(() => Math.round(CTX.currentTime * RATE));
    p.until = async (f, ms = 12000) => { const z = Date.now(); while (Date.now() - z < ms) { if (await p.evaluate(f)) return Date.now() - z; await sleep(40); } return -1; }; p.yes = async (f, ms = 5000) => (await p.until(f, ms)) >= 0;
    p.play = async (ids, i) => { await p.evaluate(([a, b]) => PLAY(a, b), [ids, i || 0]); return p.yes('APP._audio && APP._audio._live && !APP._audio.paused', 12000); };
    p.full = async () => { await p.click('.amp-mini .am-t'); await p.waitForSelector('.amp-full'); await sleep(300); };
    /* 不破版：沒有東西超出畫面，也沒有互相蓋住 */
    p.fits = () => p.evaluate(() => { const f = document.querySelector('.amp-full'), bot = f.querySelector('.amp-bot').getBoundingClientRect(), ctl = f.querySelector('.amp-ctl').getBoundingClientRect(), top = f.querySelector('.amp-top').getBoundingClientRect(), t = f.querySelector(f.classList.contains('panel') && innerWidth < 900 ? '.amp-mctl' : '.amp-now > .amp-meta').getBoundingClientRect(), w = [...f.querySelectorAll('button,.hd')].filter(b => b.getClientRects().length).every(b => { const r = b.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; }); return { ok: w && ctl.bottom <= bot.top + 1 && t.top >= top.bottom - 1 && bot.bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth, w, ctl: ctl.bottom, bot: bot.top, t: t.top, top: top.bottom }; });
    return { p, close: () => ctx.close() };
  }
  return { hold, async run(name, T) {
    for (const x of T.filter(y => !ONLY || y.name.includes(ONLY))) { let s; if (VB) out.push('---- ' + x.name); try { s = await open(x.opt); await x.fn(s.p); ok(!s.p.err.length, x.name + '：沒有程式錯誤', s.p.err); } catch (e) { bad++; out.push('FAIL ' + x.name + ' ' + String(e && e.message).slice(0, 400)); } if (s) await s.close().catch(() => {}); Object.keys(hold).forEach(k => delete hold[k]); }
    await br.close(); if (srv.closeAllConnections) srv.closeAllConnections(); srv.close(); if (out.length) console.log(out.join('\n')); console.log(bad ? `${name}：${bad} 項沒過（共 ${n}）` : `${name}：全部通過（${n}）`); process.exit(bad ? 1 : 0);
  } };
}
