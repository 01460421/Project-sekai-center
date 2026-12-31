// 即時對話（js/live.js、js/liveaudio.js、js/voice.js 的切換、js/voiceui.js 的剩餘時間與彩球讓開）。
// 後端的 WebSocket、麥克風的聲音是假的（麥克風是自己做的音，要大聲才大聲）；真的 Google、真的 Worker、真機、回音不在這裡測。
// 用法：node tests/live.mjs（自己開伺服器；用原始的 js/app.js。CHROME＝瀏覽器路徑，SHOTS＝截圖資料夾，ONLY＝只跑名稱含這個字的）
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extname } from 'node:path';
import { down } from '../js/liveaudio.js';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const ROOT = fileURLToPath(new URL('..', import.meta.url)), read = f => readFileSync(ROOT + f, 'utf8'), wait = ms => new Promise(r => setTimeout(r, ms)), only = process.env.ONLY;
let bad = 0; const ok = (c, m, more) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m + (c || more === undefined ? '' : '\n     ' + String(typeof more === 'string' ? more : JSON.stringify(more)).slice(0, 700))); };

/* ---------- 不用瀏覽器 ---------- */
{
  const files = ['live', 'liveaudio', 'liveworklet'], bare = s => s.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), all = files.map(f => bare(read('js/' + f + '.js'))).join('\n');
  ok(!/\(\?<[=!]|\.at\(|findLast|structuredClone|\?\?|\|\|=|&&=|\?\.[a-zA-Z(\[]/.test(all), '沒有舊 iPad 不支援的寫法');
  ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(all), '字幕與工具結果不會當成 HTML');
  ok(!/console\.|localStorage\.setItem|sessionStorage|indexedDB|MediaRecorder|sendBeacon|fetch\(/.test(all), '對話與聲音不寫紀錄、不存檔、不走別的路送出');
  ok(!/hd-yes|\.click\(/.test(all), '沒有替使用者按同意的路');
  ok(!/v=0{10}/.test(files.map(f => read('js/' + f + '.js')).join('') + read('js/voice.js')), '互相載入的檔案都有內容版本');
  ok(!/AIza|x-goog|googleapis/.test(all), '前端沒有金鑰，也不直接連 Google');
  /* 降到 16 kHz：音高不變、長度對、超過 8 kHz 的要濾掉、分段接得上 */
  const conv = (rate, hz) => { const out = []; const f = down(rate, b => out.push(...new Int16Array(b))); const n = rate; for (let i = 0; i < n; i += 1024) { const a = new Float32Array(Math.min(1024, n - i)); for (let k = 0; k < a.length; k++) a[k] = 0.5 * Math.sin(2 * Math.PI * hz * (i + k) / rate); f(a); } return out; };
  for (const rate of [48000, 44100, 16000]) {
    const o = conv(rate, 440), rms = a => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length) / 32768; let z = 0, jump = 0; for (let i = 1; i < o.length; i++) { if (o[i - 1] < 0 && o[i] >= 0) z++; jump = Math.max(jump, Math.abs(o[i] - o[i - 1])); }
    ok(Math.abs(o.length - 16000) <= 700 && o.length % 640 === 0 && Math.abs(z / (o.length / 16000) - 440) < 4 && Math.abs(rms(o) - 0.354) < 0.02 && jump < 3200, rate + ' Hz 轉成 16 kHz：長度、音高、音量對，段落之間沒有斷點', { n: o.length, hz: z / (o.length / 16000), rms: rms(o), jump });
    if (rate > 16000) ok(rms(conv(rate, 12000).slice(640)) < 0.01, rate + ' Hz：太高的聲音有濾掉', rms(conv(rate, 12000).slice(640)));
  }
}

/* ---------- 伺服器與假環境 ---------- */
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
let slowWk = 0;   // 收音處理器晚幾毫秒才回
const srv = createServer(async (q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]); if (slowWk && p === '/js/liveworklet.js') await wait(slowWk); let f = ROOT + p.slice(1);
  if (p === '/prosekai') f = ROOT + 'hi.html'; else if (p === '/' || !existsSync(f) || statSync(f).isDirectory()) { if (extname(p)) { r.writeHead(404); r.end(); return; } f = ROOT + 'app.html'; }
  let b = readFileSync(f); if (p === '/js/app.min.js') b = read('js/app.js').replace(/componentDidUpdate\(\)\s*\{/, '$&window.__app=this;');
  r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'permissions-policy': 'camera=(), microphone=(self)' }); r.end(b);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + srv.address().port, G = 'https://games.project-sekai-center.com';
const launch = { headless: true, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] }; if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const browser = await pw.chromium.launch(launch);
function fakes(o) {
  if (window !== window.top) return; const S = window.__v = { ws: [], sr: 0, gum: 0, srcs: new Set(), streams: [] };
  window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { S.sr++; setTimeout(() => this.onstart && this.onstart(), 5); } stop() { setTimeout(() => this.onend && this.onend(), 5); } abort() {} };
  if (o.nogum) try { Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true }); } catch (e) {}
  if (o.noworklet) delete window.AudioWorkletNode;
  /* 麥克風：小聲的底噪音；window.__v.loud(true) 變大聲 */
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async c => {
    S.gum++; S.want = c; if (o.deny) throw new DOMException('x', o.deny === 1 ? 'NotAllowedError' : o.deny); if (o.slowgum) await new Promise(r => setTimeout(r, o.slowgum));
    const x = new AudioContext(), a = x.createOscillator(), g = x.createGain(), d = x.createMediaStreamDestination(); g.gain.value = 0.004; a.connect(g); g.connect(d); a.start(); S.loud = v => { g.gain.value = v ? 0.5 : 0.004; }; S.streams.push(d.stream); return d.stream;
  };
  /* 正在出聲的來源：只算播放用的 */
  const st = AudioBufferSourceNode.prototype.start, sp = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start = function () { S.srcs.add(this); this.addEventListener('ended', () => S.srcs.delete(this)); return st.apply(this, arguments); };
  AudioBufferSourceNode.prototype.stop = function () { S.srcs.delete(this); return sp.apply(this, arguments); };
  window.WebSocket = class {
    constructor(u) { this.url = u; this.readyState = 0; this.bufferedAmount = 0; this.sent = []; this.audio = 0; S.ws.push(this); setTimeout(() => { if (this.readyState) return; this.readyState = 1; this.onopen && this.onopen({}); }, 30); }
    send(d) { if (this.readyState !== 1) throw new Error('not open'); if (typeof d !== 'string') { this.audio++; this.last = d.byteLength; this.lastAt = Date.now(); return; } const m = JSON.parse(d); this.sent.push(m); if (m.t === 'start' && !o.mute && !(o.dead && S.ws.length > 1)) setTimeout(() => (o.first ? this.get(o.first) : this.get({ t: 'ready', left: o.left || 300, max: 300 })), 30); }
    /* 後端每 10 秒左右會報剩餘時間；o.dead＝線斷了但瀏覽器不知道，什麼都不會再來 */
    get(m) { if (m.t === 'ready' || m.t === 'left') { this.l = m.left === undefined ? m.s : m.left; this.lt = Date.now(); if (!this.hb && !o.dead) this.hb = setInterval(() => { if (this.readyState === 1) this.get({ t: 'left', s: Math.max(1, Math.floor(this.l - (Date.now() - this.lt) / 1000)) }); }, 8000); } this.onmessage && this.onmessage({ data: JSON.stringify(m) }); if (m.t === 'bye') this.drop(); }
    pcm(ms) { const a = new Int16Array(24 * ms); for (let i = 0; i < a.length; i++) a[i] = 6000 * Math.sin(i / 8); this.onmessage && this.onmessage({ data: a.buffer }); }
    drop() { if (this.readyState === 3) return; this.readyState = 3; setTimeout(() => this.onclose && this.onclose({ code: 1006 }), 5); }
    close() { this.closed = true; this.drop(); }
  };
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
}
const LIVE = { on: true, ok: true, why: '', message: '', left: 300, day: 300, one: 300, v: 1 };
async function open(path, o) {
  o = Object.assign({}, o); const w = o.w || 1440, net = [];
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : w < 1000 ? 1180 : 900 }, hasTouch: w < 1000, isMobile: w < 600, locale: 'zh-TW', serviceWorkers: 'block', reducedMotion: o.rm ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(l => { try { ['sekai-intro:off', 'sekai-guide-hide:1', 'sekai-hp-tip:1', 'sekai-car-guide-hide:1', 'sekai-lang-hint:1', 'sekai-survey-later:1'].concat(l).forEach(s => { const i = s.indexOf(':'), k = s.slice(0, i); if (localStorage.getItem(k) === null) localStorage.setItem(k, s.slice(i + 1)); }); sessionStorage.setItem('sekai-rate-s', '1'); } catch (e) {} }, o.ls || []);
  await ctx.addInitScript(fakes, { nogum: o.nogum, deny: o.deny, noworklet: o.noworklet, first: o.first, left: o.left, mute: o.mute, dead: o.dead, slowgum: o.slowgum });
  await ctx.route(u => u.origin !== BASE, async r => {
    const q = r.request(), u = new URL(q.url()); if (u.origin !== G) return r.abort(); const k = q.method() + ' ' + u.pathname;
    const J = (b, s) => r.fulfill({ status: s || 200, headers: { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST' }, contentType: 'application/json', body: JSON.stringify(b) });
    if (q.method() !== 'OPTIONS') net.push({ k, body: q.postData() });
    if (k === 'GET /hi/live') return o.info === null ? J({ error: 'x' }, 500) : J(Object.assign({}, LIVE, o.info)); if (k === 'GET /hi/voice') return J({ tts: null, stt: null });
    if (k === 'GET /hi/me') return J({ kind: 'user', name: '小明', left_pct: 80, max_text: 100000, default_grade: 1 }); if (k === 'GET /hi/chats') return J({ chats: [] });
    if (o.api) { const x = o.api(k, q); if (x) return J(x[0], x[1]); } return J({});
  });
  const page = await ctx.newPage(); page.errs = []; page.net = net; page.on('pageerror', e => page.errs.push(String(e))); if (process.env.DEBUG) page.on('console', m => { if (/error|warn/.test(m.type())) console.log('   >', m.text().slice(0, 300)); });
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' }); await until(page, () => window.__app && window.__app.state.page, null, 30000); return page;
}
/* 自己輪詢，不用 waitForFunction（聊天頁的 CSP 會擋） */
const until = async (p, f, a, ms) => { const end = Date.now() + (ms || 9000); for (;;) { let r = false; try { r = await p.evaluate(f, a); } catch (e) { if (p.isClosed()) return false; } if (r) return true; if (Date.now() > end) return false; await wait(50); } };
const ON = x => 'sekai-voice:' + JSON.stringify(Object.assign({ ok: 2, stay: 1, live: 1, lv: 1 }, x)), DEV = 'sekai-say:{"src":"device"}';
const shot = async (p, n) => { if (process.env.SHOTS) { await wait(300); await p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); } };
const st = (p, s, ms) => until(p, x => { const a = document.querySelector('.vo-at'), e = document.querySelector('.vo-at [data-s]'); return x === 'off' ? !a || a.hidden : a && !a.hidden && e.getAttribute('data-s') === x; }, s, ms);
const state = p => p.evaluate(() => { const c = document.querySelector('.vo-card'), g = s => { const e = c && c.querySelector(s); return e && !e.hidden ? e.textContent : ''; }, w = window.__v.ws[window.__v.ws.length - 1], a = document.querySelector('.vo-at [data-s]'); return { s: a && !document.querySelector('.vo-at').hidden ? a.getAttribute('data-s') : 'off', card: c && !c.hidden ? c.textContent : '', h: g('h3'), left: g('.vo-left'), note: g('.vo-note'), n: window.__v.ws.length, open: w ? w.readyState === 1 : false, audio: w ? w.audio : 0, sent: w ? w.sent : [], live: window.__v.streams.some(x => x.getTracks().some(t => t.readyState === 'live')), gum: window.__v.gum, srcs: window.__v.srcs.size, sr: window.__v.sr }; });
const ws = (p, f, a) => p.evaluate(([f, a]) => { const w = window.__v.ws[window.__v.ws.length - 1]; w[f](a); }, [f, a]);
const orb = async p => { await until(p, () => !!document.querySelector('.vo-pin [data-s]')); await p.click('.vo-pin [data-s]'); }, big = p => p.click('.vo-at [data-s]');
const go = async o => { const p = await open(o && o.path || '/app.html?page=settings', Object.assign({ ls: [ON(o && o.cfg), DEV] }, o)); await orb(p); return p; };
const begin = async o => { const p = await go(o); ok(await st(p, 'listen', 15000), '連上、開始聽', await state(p)); await wait(450); return p; };   // 剛打開的 0.4 秒內，停止鈕刻意不理點擊（js/voiceui.js 的 early），太快按會沒反應
const act = (p, t) => p.click('.vo-acts button:has-text("' + t + '")');
const loaded = (p, f) => p.evaluate(x => performance.getEntriesByType('resource').some(r => r.name.indexOf('/js/' + x) >= 0), f);
const T = async (n, f) => { if (only && n.indexOf(only) < 0) return; console.log('— ' + n); try { await f(); } catch (e) { ok(false, n + '：' + String(e && e.stack || e).slice(0, 600)); } };
const end = async p => { ok(!p.errs.length, '沒有 JS 錯誤', p.errs); await p.context().close(); };
const small = p => p.evaluate(() => [...document.querySelectorAll('.vo-card button,.vo-stop,.vq button,#set-voice button')].filter(b => b.getClientRects().length && (b.getBoundingClientRect().height < 43.5 || b.getBoundingClientRect().width < 43.5)).map(b => b.textContent + b.className));

await T('設定與說明', async () => {
  let p = await open('/app.html?page=settings', { ls: [ON({ live: 0, lv: 0 }), DEV], w: 390 });
  ok(await until(p, () => !!document.querySelector('[data-vo=live1]')), '設定頁有「對話方式」'); ok(await p.evaluate(() => document.querySelector('[data-vo=live0]').getAttribute('aria-checked') === 'true'), '預設是一問一答'); ok(!(await small(p)).length, '觸控目標 44px', await small(p));
  await p.evaluate(() => document.querySelector('[data-vo=live1]').click()); await wait(300); ok(!(await p.$('.vq')), '程式代按無效');
  await p.click('[data-vo=live1]'); await p.waitForSelector('.vq'); const t = await p.textContent('.vq'); ok(/即時傳到 Google/.test(t) && /不存錄音/.test(t) && /短期保留/.test(t) && /不是角色本人/.test(t) && /每天 5 分鐘/.test(t) && /18 歲/.test(t), '開始前說清楚聲音去哪裡、不是角色本人、時間、年齡', t); ok(!(await small(p)).length, '說明的按鈕 44px'); await shot(p, 'consent-390');
  await p.click('.vq .vs-btn:not(.pri)'); await wait(200); ok(await p.evaluate(() => JSON.parse(localStorage.getItem('sekai-voice')).live !== 1), '先不要：不改'); await p.click('[data-vo=live1]'); await p.click('.vq .pri');
  ok(await until(p, () => { const b = document.querySelector('[data-vo=live1]'); return b && b.getAttribute('aria-checked') === 'true' && JSON.parse(localStorage.getItem('sekai-voice')).live === 1; }), '同意後選了即時對話'); await p.evaluate(() => document.querySelector('[data-vo=live1]').scrollIntoView({ block: 'center' })); await shot(p, 'settings-390');
  const s = await state(p); ok(!s.n && !s.gum && !(await loaded(p, 'live.js')), '選了也還沒連線、沒開麥克風、沒載主體', s); await end(p);
  p = await open('/app.html?page=settings', { ls: [ON({ live: 0 }), DEV], info: { on: false, ok: false, why: 'off' } }); await until(p, () => document.querySelectorAll('#set-voice .vs-sw').length >= 5); await wait(500); ok(!(await p.$('[data-vo=live1]')), '全站沒開時不出現'); await end(p);
  p = await open('/app.html?page=settings', { ls: [ON({ live: 0 }), DEV], info: { ok: false, why: 'login', left: 0 } }); ok(await until(p, () => { const b = document.querySelector('[data-vo=live1]'); return b && b.disabled && /登入後/.test(document.querySelector('#set-voice').textContent); }), '沒登入：說明，不能選'); await end(p);
});
await T('不支援的裝置', async () => {
  const p = await go({ nogum: 1 }); await wait(1500); const s = await state(p); ok(!s.n && !(await loaded(p, 'live.js')), '不連線、不載主體', s); ok(await until(p, () => /會用一般語音助手/.test(document.querySelector('#set-voice').textContent)), '設定頁說明會用一般語音助手'); await end(p);
});
await T('對話', async () => {
  const p = await go({ mute: 1 }); await until(p, () => window.__v.ws.length === 1 && window.__v.ws[0].sent.length === 1); let s = await state(p);
  ok(s.s === 'think' && s.h === '連線中' && !s.audio && s.sent[0].t === 'start' && s.sent[0].v === 1 && s.sent[0].lang === 'zh-TW' && s.sent[0].page.id === 'settings', '還沒好之前顯示「連線中」，不送聲音', s);
  ok(await p.evaluate(() => window.__v.ws[0].url === 'wss://games.project-sekai-center.com/hi/live'), '連的是自己的後端，網址沒有別的資料'); await ws(p, 'get', { t: 'ready', left: 252, max: 300 });
  ok(await st(p, 'listen'), '好了才說「請說」'); await wait(400); s = await state(p); ok(/^剩 4:1\d$/.test(s.left) && s.audio > 5 && await p.evaluate(() => window.__v.ws[0].last === 1280), '顯示剩餘時間；每段 40 毫秒', s); ok(await p.evaluate(() => { const a = window.__v.want.audio; return a.echoCancellation && a.noiseSuppression; }), '有開回音消除'); await shot(p, 'live-listen-1440');
  await ws(p, 'get', { t: 'me', s: '這期活動什麼時候結束' }); await wait(80); ok(/這期活動什麼時候結束/.test((await state(p)).card), '看得到自己說的話'); await ws(p, 'pcm', 600); await ws(p, 'get', { t: 'ai', s: '這期活動在 <b>5 月 3 日</b> 結束，' }); await ws(p, 'pcm', 900);
  ok(await st(p, 'speak'), '一邊收一邊播'); s = await state(p); ok(s.h === '回答中' && s.card.indexOf('<b>5 月 3 日</b>') >= 0 && s.srcs > 0, '字幕當成純文字', s); await shot(p, 'live-speak-1440'); await ws(p, 'get', { t: 'end' });
  ok(await st(p, 'listen', 4000), '播完自動接著聽'); s = await state(p); ok(/可以接著說/.test(s.h) && /5 月 3 日/.test(s.card) && s.gum === 1, '剛才的回答還看得到；麥克風沒有重開', s);
  await ws(p, 'get', { t: 'left', s: 60 }); await wait(80); s = await state(p); ok(/剩 1 分鐘/.test(s.note) && s.left === '剩 1:00' && await p.evaluate(() => document.querySelector('.vo-left').classList.contains('warn')), '剩一分鐘會提醒', s);
  await wait(200); await p.click('.vo-stop'); ok(await st(p, 'off'), '停止就收起來'); s = await state(p); ok(!s.live && !s.open && s.sent[s.sent.length - 1].t === 'bye' && !s.srcs, '麥克風關了、線斷了', s); const n = s.audio; await wait(500); ok((await state(p)).audio === n, '之後沒有再送聲音'); await end(p);
});
await T('打斷', async () => {
  const p = await begin(); await ws(p, 'pcm', 6000); await st(p, 'speak'); await wait(500); ok((await state(p)).srcs > 0, '正在播');
  await p.evaluate(() => { const w = window.__v.ws[0]; w.get({ t: 'me', s: '等一下' }); const t = performance.now(); w.get({ t: 'cut' }); window.__gap = [performance.now() - t, window.__v.srcs.size]; }); const g = await p.evaluate(() => window.__gap); ok(g[0] < 100 && g[1] === 0, '後端說被打斷：0.1 秒內沒聲音', g); ok(await st(p, 'listen'), '回到聆聽'); await wait(600); ok(!(await state(p)).srcs, '丟掉的不會再播');
  await ws(p, 'pcm', 6000); await st(p, 'speak'); await wait(700); await p.evaluate(() => window.__v.loud(true)); ok(await until(p, () => window.__v.srcs.size === 0, null, 1500), '開口就先停，不等後端'); await p.evaluate(() => window.__v.loud(false)); ok(await until(p, () => window.__v.srcs.size > 0, null, 2500), '後端沒說打斷（誤判）就接著播');
  await wait(450); await big(p); ok(await st(p, 'listen', 1500) && !(await state(p)).srcs, '按彩球也能打斷'); await ws(p, 'pcm', 400); await wait(200); ok(!(await state(p)).srcs, '同一輪剩下的聲音不播'); await ws(p, 'get', { t: 'end' }); await ws(p, 'pcm', 800); ok(await st(p, 'speak'), '下一輪正常播'); await ws(p, 'get', { t: 'end' }); await st(p, 'listen');
  await wait(450); await big(p); await wait(100); let s = await state(p); ok(s.s === 'listen' && /直接說就可以/.test(s.note) && s.open, '聽的時候按彩球不會斷線', s); await end(p);
});
await T('回音', async () => {
  const p = await begin(); for (let i = 0; i < 2; i++) { await ws(p, 'pcm', 4000); await st(p, 'speak'); await wait(200); await ws(p, 'get', { t: 'cut' }); await st(p, 'listen'); }
  ok(/改成按彩球打斷/.test((await state(p)).note), '兩次一開口就被自己打斷：改成輪流說並說明', await state(p)); await shot(p, 'live-echo-1440'); await ws(p, 'pcm', 6500); await st(p, 'speak'); await wait(200); const a = (await state(p)).audio; await wait(1000); ok((await state(p)).audio === a, '播放時不送麥克風'); await wait(4500); ok((await state(p)).sent.some(m => m.t === 'hi'), '這段時間有報「還在」'); await wait(450); await big(p); await until(p, x => window.__v.ws[0].audio > x, a, 2000); ok((await state(p)).audio > a, '打斷後恢復送'); await end(p);
});
await T('舊裝置收音', async () => { const p = await begin({ noworklet: 1 }); await wait(500); const s = await state(p); ok(s.audio > 5 && await p.evaluate(() => window.__v.ws[0].last === 1280), '沒有 AudioWorklet 也能收音', s); await end(p); });
await T('背景', async () => {
  for (const how of ['hidden', 'pagehide', 'karaoke']) {
    const p = await begin(); await wait(300); await p.evaluate(h => { if (h === 'hidden') { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } else if (h === 'pagehide') window.dispatchEvent(new Event('pagehide')); else window.__app.go('karaoke'); }, how);
    ok(await until(p, () => !window.__v.streams.some(x => x.getTracks().some(t => t.readyState === 'live')) && window.__v.ws[0].readyState === 3, null, 3000), how + '：麥克風關、斷線', await state(p)); await p.context().close();
  }
  const p = await go({ mute: 1 }); await until(p, () => window.__v.ws.length === 1); await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await wait(300); const s = await state(p); ok(!s.live && !s.open && s.s === 'off', '還在連線時切走也會停', s); await end(p);
});
const button = p => p.evaluate(() => { const d = document.createElement('div'), b = document.createElement('button'); b.type = 'button'; b.id = 'pb'; b.textContent = '安全的按鈕'; d.appendChild(b); document.getElementById('main').prepend(d); window.hits = 0; b.onclick = () => { window.hits++; }; });
const call = async (p, id, name, input) => { await ws(p, 'get', { t: 'call', id, name, input }); }, res = async (p, id, ms) => { await until(p, i => { const w = window.__v.ws[window.__v.ws.length - 1]; return w.sent.some(m => m.t === 'result' && m.id === i); }, id, ms || 9000); return (await state(p)).sent.filter(m => m.t === 'result' && m.id === id); };
await T('工具與確認卡', async () => {
  const p = await begin(); await button(p); await call(p, 'c1', 'page_read', { q: '安全的按鈕' }); let r = await res(p, 'c1'); ok(r.length === 1 && r[0].ok && /安全的按鈕/.test(r[0].out), '讀得到目前頁面', r); const id = JSON.parse(r[0].out).items[0].id;
  await ws(p, 'pcm', 5000); await st(p, 'speak'); await wait(200); await call(p, 'c2', 'page_act', { steps: [{ do: 'click', id }] }); ok(await until(p, () => !!document.querySelector('.hd-cf')), '跳出確認卡'); await wait(300); let s = await state(p); ok(s.h === '請在畫面上確認' && !s.srcs && s.sent.some(m => m.t === 'card' && m.on), '停止播放並告訴後端', s);
  const a = s.audio; await wait(900); s = await state(p); ok(s.audio === a, '確認卡開著時不送聲音'); await ws(p, 'get', { t: 'me', s: '好，執行' }); await p.evaluate(() => document.querySelector('.hd-yes').click()); await wait(300); ok(await p.evaluate(() => window.hits === 0 && !!document.querySelector('.hd-cf')), '說「好」、程式代按都不算'); await shot(p, 'live-confirm-1440');
  ok(await p.evaluate(() => { const b = document.querySelector('.hd-yes').getBoundingClientRect(); return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === document.querySelector('.hd-yes'); }), '確認卡沒被蓋住');
  await p.click('.hd-yes'); r = await res(p, 'c2'); ok(await p.evaluate(() => window.hits === 1) && r.length === 1 && r[0].ok, '親手按才做', r); ok(await until(p, () => window.__v.srcs.size > 0, null, 2000) && (await state(p)).sent.some(m => m.t === 'card' && m.on === false), '接著播剛才的話'); await ws(p, 'get', { t: 'cut' }); await st(p, 'listen');
  await call(p, 'c3', 'page_act', { steps: [{ do: 'click', id }] }); await until(p, () => !!document.querySelector('.hd-cf')); await wait(500); await p.click('.hd-no'); r = await res(p, 'c3'); ok(r[0].ok === false && await p.evaluate(() => window.hits === 1), '取消就不做，回報沒做', r); ok(await st(p, 'listen'), '回到聆聽，沒有斷線', await state(p));
  await call(p, 'c4', 'page_act', { steps: [{ do: 'click', id }] }); await until(p, () => !!document.querySelector('.hd-cf')); await ws(p, 'get', { t: 'uncall', ids: ['c4'] }); ok(await until(p, () => !document.querySelector('.hd-cf')), '後端取消時確認卡會收起來');
  await call(p, 'c5', 'page_act', { steps: [{ do: 'click', id }] }); await until(p, () => !!document.querySelector('.hd-cf')); await wait(400); await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); ok(await until(p, () => !document.querySelector('.hd-cf')) && await st(p, 'off') && await p.evaluate(() => window.hits === 1), '確認卡開著時結束對話：卡片收掉、沒有執行'); await end(p);
});
await T('換一次對話', async () => {
  const p = await begin(); await button(p); await call(p, 'c1', 'page_read', { q: '安全的按鈕' }); await res(p, 'c1'); await p.click('.vo-stop'); await st(p, 'off'); await wait(200); await orb(p); await st(p, 'listen'); await p.evaluate(() => { document.getElementById('pb').textContent = '換了名字'; }); await call(p, 'c1', 'page_read', { q: '換了名字' }); const r = await res(p, 'c1'); ok(r.length === 1 && /換了名字/.test(r[0].out), '編號重來時不會拿到上一次的結果', r); await end(p);
});
await T('站上計算', async () => {
  const p = await begin(); await call(p, 'c1', 'search_tutorial', { q: '活動加成' }); let s = await state(p); ok(s.s === 'think' && s.h === '查資料中', '顯示「查資料中」', s); const r = await res(p, 'c1', 40000); ok(r.length === 1 && r[0].out.length > 20 && JSON.stringify(r[0]).length < 16000, '拿得到結果，長度有限制', r); await call(p, 'c2', 'rm_all', {}); ok((await res(p, 'c2'))[0].ok === false, '名單外的工具不做');
  await p.click('.vo-stop'); await st(p, 'off'); ok(await p.evaluate(() => !document.querySelector('iframe[src*=hibridge]')), '結束就收掉'); await end(p);
});
await T('用完', async () => {
  let p = await begin(); await ws(p, 'get', { t: 'bye', why: 'day', message: 'x', retry: false, left: 0 }); await wait(200); let s = await state(p); ok(/今天的即時對話用完了/.test(s.h) && /已改用一般語音助手/.test(s.card) && !s.live && !s.sr, '沒有自己打開麥克風', s); ok(!(await small(p)).length, '按鈕 44px', await small(p)); await shot(p, 'live-used-1440');
  await act(p, '繼續說'); ok(await st(p, 'listen') && (await state(p)).sr === 1 && (await state(p)).n === 1, '按了改用一問一答'); await wait(450); await p.click('.vo-stop'); await st(p, 'off'); await wait(300); await orb(p); await st(p, 'listen'); s = await state(p); ok(s.sr === 2 && s.n === 1, '今天之後都直接一問一答', s); await end(p);
  p = await go({ info: { ok: false, why: 'month', left: 0 } }); ok(await until(p, () => /全站本月/.test((document.querySelector('.vo-card h3') || {}).textContent || '')) && !(await state(p)).n, '本月用完：不連線'); await end(p);
});
await T('連線問題', async () => {
  let p = await begin(); await ws(p, 'drop'); ok(await until(p, () => window.__v.ws.length === 2, null, 4000) && await st(p, 'listen'), '斷線自動重連一次'); await until(p, () => /已重新連線/.test(document.querySelector('.vo-note').textContent), null, 3000); let s = await state(p); ok(/接不回來/.test(s.note) && s.gum === 1, '說明前面的話接不回來', s); await ws(p, 'drop'); ok(await st(p, 'error'), '第二次就停下來說明'); await wait(1500); s = await state(p); ok(s.n === 2 && !s.live && /暫時不能用/.test(s.h), '沒有一直重連', s); await shot(p, 'live-error-1440'); await act(p, '改用一般語音助手'); ok(await st(p, 'listen') && (await state(p)).sr === 1, '可以改用一般語音助手'); await end(p);
  const says = [['other', /另一個分頁/], ['one', /到時間/], ['google', /暫時不能用/], ['card', /確認畫面/], ['off', /沒有開放/], ['login', /登入後/], ['region', /地區/], ['zzz', /暫時不能用/]];
  p = await begin(); for (const [why, re] of says) { await ws(p, 'get', { t: 'bye', why, message: '伺服器的原文', retry: false, left: 0 }); await wait(150); s = await state(p); ok(re.test(s.h) && s.card.indexOf('伺服器的原文') < 0 && !s.live && s.s !== 'listen', why + '：說明原因，麥克風關了', s); await wait(1200); ok((await state(p)).n === s.n, why + '：沒有自動重連'); await p.evaluate(() => localStorage.removeItem('sekai-live-off')); await p.keyboard.press('Escape'); if ((await state(p)).s !== 'off') { await wait(300); await p.click('.vo-stop').catch(() => {}); } await st(p, 'off', 2000); await wait(200); await orb(p); if (!(await st(p, 'listen', 6000))) { ok(false, why + ' 之後不能再開始', await state(p)); break; } }
  await ws(p, 'get', { t: 'bye', why: 'idle', message: '', retry: false, left: 100 }); ok(await st(p, 'off') && !(await state(p)).live, '太久沒說話：收起來'); await end(p);
  p = await go({ info: null }); ok(await st(p, 'error', 12000) && !(await state(p)).gum, '讀不到狀態：說明，不開麥克風'); await end(p);
  p = await go({ deny: 1 }); ok(await st(p, 'error') && !(await state(p)).n && /麥克風/.test((await state(p)).card), '沒有麥克風權限：說明，不連線', await state(p)); await end(p);
  p = await go({ info: { on: false, ok: false, why: 'off' } }); ok(await st(p, 'listen') && (await state(p)).sr === 1, '全站關掉：直接用一般語音助手'); await end(p);
});
await T('第一次按彩球', async () => {
  const p = await go({ cfg: { lv: 0 } }); await p.waitForSelector('.vq'); let s = await state(p); ok(!s.gum && !s.n, '沒同意前不開麥克風、不連線', s); await p.click('.vq .vs-btn:not(.pri)'); await wait(300); s = await state(p); ok(!s.gum && s.s === 'off', '先不要就收起來', s); await orb(p); await p.click('.vq .pri'); ok(await st(p, 'listen'), '同意後開始'); await end(p);
});
const vis = (p, h) => p.evaluate(v => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h), micOn = () => window.__v.streams.some(x => x.getTracks().some(t => t.readyState === 'live'));
await T('還沒連上就停', async () => {
  slowWk = 3500; try {
    for (const how of ['stop', 'hidden']) {
      const p = await go(); ok(await until(p, micOn), how + '：麥克風開了，處理器還沒載好'); await wait(600); const ms = await p.evaluate(h => new Promise(done => { const t = performance.now(), on = () => window.__v.streams.some(x => x.getTracks().some(k => k.readyState === 'live')); if (h === 'stop') document.querySelector('.vo-stop').click(); else { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } const k = setInterval(() => { if (!on() || performance.now() - t > 6000) { clearInterval(k); done(performance.now() - t); } }, 10); }), how);
      ok(ms < 300, how + '：0.3 秒內關掉麥克風', ms); await wait(3500); const s = await state(p); ok(!s.live && !s.n && s.s === 'off', how + '：之後也不會自己連線', s); await end(p);
    }
  } finally { slowWk = 0; }
  const p = await go({ slowgum: 1500 }); await until(p, () => window.__v.gum === 1); await wait(500); await p.click('.vo-stop'); await wait(2000); const s = await state(p); ok(!s.live && !s.n && s.s === 'off', '問權限時按停止：之後才拿到的麥克風馬上關', s); await end(p);
});
await T('斷網', async () => {
  let p = await begin(); await p.context().setOffline(true); ok(await st(p, 'error', 2000), '瀏覽器說沒有網路：馬上停'); let s = await state(p); ok(/沒有網路/.test(s.h) && !s.live && !s.open, '說明沒有網路，麥克風關了', s); await wait(1500); ok((await state(p)).n === 1, '沒有一直重連'); await act(p, '再試一次'); await wait(300); s = await state(p); ok(/沒有網路/.test(s.h) && s.gum === 1, '還沒有網路時再試：不開麥克風', s); await p.context().setOffline(false); await act(p, '再試一次'); ok(await st(p, 'listen'), '有網路了就能再開始'); await end(p);
  p = await begin({ dead: 1 }); const t = Date.now(); ok(await until(p, () => window.__v.ws.length === 2, null, 24000), '很久沒收到任何訊息：當成斷線，重連一次', Date.now() - t); ok(await st(p, 'error', 16000) && !(await state(p)).live, '還是連不上：關麥克風並說明', [Date.now() - t, await state(p)]); await end(p);
  p = await begin({ dead: 1, left: 3 }); ok(await st(p, 'idle', 9000), '倒數到 0 之後沒有回音：自己結束'); s = await state(p); ok(/到時間了/.test(s.h) && !s.live && !s.open && s.n === 1, '麥克風關了、線斷了', s); await end(p);
});
await T('麥克風不能用', async () => {
  for (const [deny, re] of [['NotAllowedError', /沒有麥克風權限/], ['NotFoundError', /找不到麥克風/], ['NotReadableError', /正在被別的程式使用/]]) {
    const p = await go({ deny, w: 360 }); await st(p, 'error'); let s = await state(p); ok(re.test(s.h) && /打字/.test(s.card) && await p.evaluate(() => { const f = document.querySelector('.vo-form'), r = f.getBoundingClientRect(); return !f.hidden && r.height > 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }), deny + '：說可以打字，就有輸入框', s); ok(!(await small(p)).length, deny + '：觸控目標 44px', await small(p)); await shot(p, 'live-mic-' + deny + '-360');
    await p.fill('.vo-form input', '這期活動加成誰'); await p.click('.vo-form button'); ok(await until(p, () => { const c = document.querySelector('.vo-card'); return c && /這期活動加成誰/.test(c.textContent); }), deny + '：打字送得出去'); ok(await until(p, () => !!(window.__app._dock && window.__app._dock.voice), null, 15000), deny + '：交給一般語音助手'); s = await state(p); ok(s.gum === 1 && !s.n, deny + '：沒有再開麥克風、沒有連即時對話', s); await end(p);
  }
});
await T('對話中播歌', async () => {
  const p = await open('/app.html?page=settings', { ls: [ON(), DEV] }); await p.evaluate(() => { const a = window.__app; a._audio = { _abn: 'x', paused: false, currentTime: 9, volume: 1, pause() { this.paused = true; }, play() { this.paused = false; return Promise.resolve(); }, addEventListener() {}, removeEventListener() {} }; a.setState({ playAbn: 'x' }); }); await wait(300); const music = () => p.evaluate(() => [!window.__app._audio.paused, !!window.__app.state.playAbn].join());
  await orb(p); ok(await st(p, 'listen') && await music() === 'false,false', '開始時音樂停下來', await music()); await wait(1200); ok((await state(p)).open && await music() === 'false,false', '對話中一直停著'); await p.evaluate(() => window.__app._plCtl('toggle')); ok(await st(p, 'off', 2000), '按播放：結束對話'); await wait(300); const s = await state(p); ok(!s.live && !s.open && await music() === 'true,true', '麥克風關了，音樂照使用者的意思播', [s, await music()]); ok(await p.evaluate(() => /已結束即時對話/.test((document.querySelector('.vo-tip') || {}).textContent || '')), '有說明');
  await orb(p); ok(await st(p, 'listen') && await music() === 'false,false', '再開始一次'); await wait(450); await p.click('.vo-stop'); await st(p, 'off'); await wait(200); ok(await music() === 'true,true', '按停止：音樂接回來', await music()); await end(p);
});
await T('說明視窗', async () => {
  const p = await go({ cfg: { lv: 0 } }); await p.waitForSelector('.vq'); await vis(p, true); ok(await until(p, () => !document.querySelector('.vq'), null, 1500), '切走時說明視窗一起收掉'); await vis(p, false); await wait(300); let s = await state(p); ok(s.s === 'off' && !s.gum && await p.evaluate(() => JSON.parse(localStorage.getItem('sekai-voice')).lv !== 1), '回來時沒有留下沒反應的視窗，也沒有當成同意', s); await orb(p); await p.waitForSelector('.vq'); await p.click('.vq .pri'); ok(await st(p, 'listen'), '再按一次彩球就能同意並開始'); await p.click('.vo-stop').catch(() => {}); await end(p);
  const q = await open('/app.html?page=settings', { ls: [ON({ lv: 0 }), DEV] }); await until(q, () => !!document.querySelector('.vo-pin [data-s]')); await wait(500); await q.focus('.vo-pin [data-s]'); await q.keyboard.press('Enter'); await q.waitForSelector('.vq'); await wait(200); const at = () => q.evaluate(() => [...document.querySelectorAll('.vq .vs-btn')].indexOf(document.activeElement)), seq = [await at()]; for (const k of ['Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab']) { await q.keyboard.press(k); seq.push(await at()); } ok(seq.join() === '0,1,0,1,0,1', '用 Tab 可以在兩顆按鈕之間來回', seq); await q.keyboard.press('Escape'); ok(await until(q, () => !document.querySelector('.vq')), 'Esc 關掉'); await end(q);
});
await T('等喚醒詞', async () => { const p = await open('/app.html?page=settings', { ls: [ON({ wake: 1 }), DEV] }); await until(p, () => window.__v.sr > 0); await wait(1500); const s = await state(p); ok(!s.n && !s.gum && !(await loaded(p, 'live.js')), '等喚醒詞時沒有連線、沒有送聲音', s); await end(p); });
await T('一問一答的人', async () => { const p = await go({ cfg: { live: 0 } }); ok(await st(p, 'listen') && (await state(p)).sr === 1 && !(await loaded(p, 'live')) && !(await state(p)).n, '沒選的人不載即時對話的程式'); await end(p); });
await T('版面', async () => {
  for (const w of [360, 390, 820]) {
    const p = await begin({ w, left: 45 }); await ws(p, 'get', { t: 'me', s: '幫我看看這期活動的加成卡有哪些，還有我的隊伍要怎麼換比較好' }); await ws(p, 'pcm', 3000); await ws(p, 'get', { t: 'ai', s: '這期活動的加成角色是初音未來、星乃一歌、天馬咲希、望月穗波跟日野森志步。'.repeat(6) }); await st(p, 'speak'); await wait(200); const s = await state(p);
    ok(await p.evaluate(() => { const b = [...document.querySelectorAll('.vo-card,.vo-stop,.vo-at')].map(e => e.getBoundingClientRect()); return document.documentElement.scrollWidth <= innerWidth && b.every(r => r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1); }) && s.left && s.note, w + '：不破版，看得到剩餘時間與提醒', s); ok(!(await small(p)).length, w + '：觸控目標 44px', await small(p));
    ok(await p.evaluate(() => { const e = document.querySelectorAll('.vo-card>p')[0]; return e.scrollHeight <= e.clientHeight + 1 || e.scrollTop > 0; }), w + '：字幕看得到最新的字'); await shot(p, 'live-speak-' + w); await ws(p, 'get', { t: 'cut' }); await st(p, 'listen'); await shot(p, 'live-listen-' + w); await end(p);
  }
});
await T('翻譯', async () => {
  for (const [l, re] of [['en', /live talk/i], ['ja', /リアルタイム会話/]]) {
    const p = await go({ w: 360, cfg: { lv: 0 }, ls: ['sekai-lang:' + l, ON({ lv: 0 }), DEV] }); await p.waitForSelector('.vq'); await wait(300); let t = await p.textContent('.vq'); ok(re.test(t) && !/即時|聲音|需年滿/.test(t) && (l !== 'en' || !/[一-鿿]/.test(t)), l + '：說明有翻譯', t); ok(!(await small(p)).length && await p.evaluate(() => { const r = document.querySelector('.vq').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && r.bottom <= innerHeight + 1; }), l + '：360 不破版'); await shot(p, 'consent-' + l + '-360');
    await p.click('.vq .pri'); await st(p, 'listen'); await wait(300); t = (await state(p)).card; ok(l !== 'en' || !/[一-鿿]/.test(t), l + '：聆聽畫面有翻譯', t); await ws(p, 'get', { t: 'bye', why: 'day', message: 'x', retry: false, left: 0 }); await wait(400); t = (await state(p)).card; ok(re.test(t) && !/即時/.test(t), l + '：用完的說明有翻譯', t); await shot(p, 'used-' + l + '-360'); await end(p);
  }
});
await T('彩球讓開', async () => {
  for (const w of [360, 390, 820, 1440]) {
    const p = await open('/app.html', { ls: [ON({ live: 0 }), DEV], w }); await until(p, () => !!document.querySelector('.vo-pin [data-s]') && !!document.querySelector('.hic')); await wait(1200);
    const hit = () => p.evaluate(() => { const b = document.querySelector('.vo-pin').getBoundingClientRect(); return [...document.querySelectorAll('.hic button')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top; }).length; }), ty = () => p.evaluate(() => { const m = /-?\d+/.exec(document.querySelector('.vo-pin').style.transform || ''); return m ? +m[0] : 0; });
    const at = await p.evaluate(() => { const go = document.querySelector('.hic-go').getBoundingClientRect(), pin = document.querySelector('.vo-pin').getBoundingClientRect(); return go.top + go.height / 2 + scrollY - (pin.top + pin.height / 2); }); let bads = 0, moved = 0; const was = await ty();
    await p.evaluate(y => { document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, y); }, at); await wait(40); ok(await ty() === was, w + '：捲動當下不動'); await wait(700); if (w < 600) { ok(await ty() < 0 && !(await hit()), w + '：停下來後讓開送出鈕', await ty()); await shot(p, 'dodge-' + w); }
    for (let d = -140; d <= 140; d += 35) { await p.evaluate(y => scrollTo(0, y), at + d); await wait(520); if (await hit()) bads++; if (await ty()) moved++; } ok(!bads, w + '：卡片捲到任何位置都不蓋住按鈕', { bads, moved });
    await p.evaluate(() => { window.__mv = 0; new MutationObserver(() => window.__mv++).observe(document.querySelector('.vo-pin'), { attributes: true, attributeFilter: ['style'] }); }); for (let i = 0; i < 12; i++) { await p.evaluate(y => scrollTo(0, y), at + 400 - i * 30); await wait(40); } ok(await p.evaluate(() => window.__mv === 0), w + '：一路捲動時不會跟著跳', await p.evaluate(() => window.__mv));
    await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await wait(600); ok(await ty() === 0, w + '：卡片離開就回原位'); await end(p);
  }
});
await T('後台', async () => {
  const me = { id: 'u1', name: '站長', is_admin: true }; let A = { on: false, day_min: 5, one_min: 5, month_usd: 10, hard_off: false, key: true, model: 'gemini-live-1', used_usd: 1.234, month: '2026-12' }; const posts = [];
  const api = (k, q) => { if (k === 'GET /admin/live') return [A]; if (k === 'POST /admin/live') { const b = q.postDataJSON(); posts.push(b); if (b.day_min > 60) return [{ error: 'bad_value', message: '每天分鐘要在 1 到 60' }, 400]; A = Object.assign({}, A, b); return [A]; } if (k === 'POST /admin/diag/live') return [{ ok: true, model: 'gemini-live-1', ms: 850 }]; if (k === 'GET /admin/dash/health') return [{ health: { ok: true, generated_at: 1, tables: {}, migrations: {}, events: {}, tasks: {}, capabilities: {} } }]; return null; };
  const p = await open('/app.html?page=settings', { w: 390, api }); for (let i = 0; i < 20 && !(await p.$('#adm-live input[data-k=day_min]')); i++) { await p.evaluate(m => { const a = window.__app; a.setState({ me: m, dashTab: 'health' }); if (a.state.page !== 'admin') a.go('admin'); a.loadDash('health'); }, me); await wait(1000); }   // 開頁時查登入的回應可能晚到，把管理員蓋掉，所以多設幾次
  ok(await until(p, () => !!document.querySelector('#adm-live input[data-k=day_min]'), null, 15000), '後台有即時對話的卡片', await p.evaluate(() => (document.getElementById('adm-live') || {}).textContent)); const txt = () => p.evaluate(() => document.getElementById('adm-live').textContent); ok(/已關閉/.test(await txt()) && /\$1\.23 \/ \$10/.test(await txt()) && /18 歲/.test(await txt()), '看得到狀態、已用金額、年齡限制', await txt());
  await p.click('#adm-live [role=switch]'); ok(await until(p, () => document.querySelector('#adm-live [role=switch]').getAttribute('aria-checked') === 'true') && posts.length === 1 && posts[0].on === true && Object.keys(posts[0]).length === 1, '開關只送開關', posts);
  await p.fill('#adm-live input[data-k=day_min]', '8'); await p.click('#adm-live button:has-text("儲存")'); await until(p, () => /已儲存/.test(document.getElementById('adm-live').textContent)); ok(posts.length === 2 && posts[1].day_min === 8 && Object.keys(posts[1]).length === 1, '只送有改的數值', posts); await p.fill('#adm-live input[data-k=day_min]', '99'); await p.click('#adm-live button:has-text("儲存")'); ok(await until(p, () => /1 到 60/.test(document.getElementById('adm-live').textContent)), '超出範圍會說明');
  await p.click('#adm-live button:has-text("測試連線")'); ok(await until(p, () => /連線正常[\s\S]*850/.test(document.getElementById('adm-live').textContent)), '測試連線'); ok(await p.evaluate(() => [...document.querySelectorAll('#adm-live button,#adm-live input')].every(b => b.getBoundingClientRect().height >= 43.5) && document.documentElement.scrollWidth <= innerWidth), '44px、不破版'); await p.evaluate(() => document.getElementById('adm-live').scrollIntoView({ block: 'start' })); await shot(p, 'admin-390'); await end(p);
});
await browser.close(); srv.close();
console.log(bad ? `\n${bad} 項失敗` : '\n全部通過'); process.exit(bad ? 1 : 0);
