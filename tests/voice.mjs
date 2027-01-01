// 語音助手（js/voice.js）、聊天頁的語音（js/hivoice.js）：開關、彩球、長按、快速鍵、聽、送進同一個對話、唸、打斷、確認卡、喚醒詞、隱私、錯誤說明。
// 用假的 SpeechRecognition、speechSynthesis、後端；錄音用 Chromium 內建的假麥克風。真的語音服務與真機不在這裡測。
// 用法：node tests/voice.mjs（自己開伺服器；用原始的 js/app.js。BUILT=1 改測壓縮檔。CHROME＝瀏覽器路徑，SHOTS＝截圖資料夾，ONLY＝只跑名稱含這個字的）
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extname } from 'node:path';
import { heard, opens, norm, STOP } from '../js/voicecmd.js';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const ROOT = fileURLToPath(new URL('..', import.meta.url)), read = f => readFileSync(ROOT + f, 'utf8'), wait = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (c, m, more) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m + (c || more === undefined ? '' : '\n     ' + String(typeof more === 'string' ? more : JSON.stringify(more)).slice(0, 700))); };

/* ---------- 不用瀏覽器 ---------- */
{
  const files = ['voice', 'voiceui', 'voicecmd', 'voice-orb', 'mic', 'speak', 'sayset', 'saytext', 'hivoice', 'voicehold'];
  const old = files.filter(f => /\(\?<[=!]|\.at\(|findLast|structuredClone|\?\?|\|\|=|&&=|\?\.[a-zA-Z(\[]/.test(read('js/' + f + '.js').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
  ok(!old.length, '沒有舊 iPad 不支援的寫法', old);
  const all = files.map(f => read('js/' + f + '.js')).join('\n');
  ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(all.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), '辨識結果與回答不會當成 HTML');
  ok(!/console\.(log|info|warn|error)/.test(all), '不記錄對話內容');
  ok(!/card\.end|hd-yes/.test(all), '語音沒有替使用者按同意的路');
  ok(!/v=0{10}/.test(all + read('js/hidock.js')), '互相載入的檔案都有內容版本（不然瀏覽器會一直用一年期快取裡的舊檔）');
  ok(!/GOOGLE_TTS_KEY|AIza/.test(all), '前端沒有金鑰');
  ok(heard('嘿 SEKAI，這期活動幾號結束', 'zh-TW') === '這期活動幾號結束' && heard('hey sekai', 'zh-TW') === '' && heard('Hey, Sekai! open songs', 'en') === 'open songs' && heard('ねえ、セカイ 今のイベントは', 'ja') === '今のイベントは', '喚醒詞與後面接的話');
  ok(['世界計畫好好玩', '我們去吃飯', '嘿你好'].every(s => heard(s, 'zh-TW') === null) && heard('the world is fine', 'en') === null, '沒有喚醒詞就不算');
  ok([['我覺得這個語音助手很煩我等等要去醫院', 'zh-TW'], ['这个语音助手很烦', 'zh-CN'], ['嗨世界計畫很好玩', 'zh-TW'], ['嗨，世界計畫很好玩', 'zh-TW'], ['ねえ世界の終わりって曲', 'ja'], ['I met a Delhi psychiatrist about my anxiety', 'en'], ['she said hi psychiatrist my name is Bob', 'en'], ['hi psychiatrist my name is Bob', 'en'], ['oh sekai', 'en']].every(x => heard(x[0], x[1]) === null), '平常的談話不會被當成喚醒詞');
  ok(opens(norm('幫我打開歌曲頁面吧'))[1] === '歌曲' && opens(norm('Open the songs page'))[1] === 'songs' && opens(norm('カードを開いて'))[1] === 'カード' && !opens(norm('這期活動加成怎麼算')), '「打開 X」');
  ok(STOP.every(s => norm(s) === s), '停止的說法都是比對後的樣子', STOP.filter(s => norm(s) !== s));
  const v = JSON.parse(read('vercel.json')), mic = {}; v.routes.forEach(r => { const p = r.headers && r.headers['permissions-policy']; if (p && /microphone/.test(p) && r.dest) (mic[r.dest] = mic[r.dest] || []).push(/microphone=\(self\)/.test(p) ? 1 : 0); });
  ok(mic['/app.html'].every(Boolean) && !(mic['/helper.html'] || []).some(Boolean) && !(mic['/qq.html'] || []).some(Boolean) && !(mic['/sch.html'] || []).some(Boolean), '麥克風只開給主站與聊天頁', mic);
}

/* ---------- 伺服器與假環境 ---------- */
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]); let f = ROOT + p.slice(1);
  if (p === '/prosekai') f = ROOT + 'hi.html'; else if (p === '/' || !existsSync(f) || statSync(f).isDirectory()) { if (extname(p)) { r.writeHead(404); r.end(); return; } f = ROOT + 'app.html'; }
  let b = readFileSync(f); if (p === '/js/app.min.js' && !process.env.BUILT) b = readFileSync(ROOT + 'js/app.js');
  if (p === '/js/app.min.js') b = String(b).replace(/componentDidUpdate\(\)\s*\{/, '$&window.__app=this;');
  r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'permissions-policy': 'camera=(), microphone=(self)' }); r.end(b);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + srv.address().port, G = 'https://games.project-sekai-center.com';
const launch = { headless: true, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] }; if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const browser = await pw.chromium.launch(launch);
/* 裝進每個視窗（母頁與小窗）的假語音 */
function fakes(o) {
  const top = window.top; const S = window === top ? (window.__v = { sr: [], said: [], gum: 0, cancel: 0 }) : top.__v; if (!S) return;
  if (o.sr) { window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { this.on = true; S.sr.push(this); setTimeout(() => this.on && !this.dead && this.onstart && this.onstart(), 5); } stop() { this.on = false; setTimeout(() => this.onend && this.onend(), 10); } abort() { this.on = false; this.dead = true; } };
    window.SpeechRecognition.prototype.say = function (t, fin) { const r = [{ transcript: t }]; r.isFinal = !!fin; this.onresult && this.onresult({ resultIndex: 0, results: [r] }); if (fin && !this.continuous) this.stop(); };
    window.SpeechRecognition.prototype.fail = function (c) { this.onerror && this.onerror({ error: c }); this.stop(); };
  } else { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; try { Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true }); } catch (e) {} }
  const V = [['中文', 'zh-TW'], ['日本語', 'ja-JP'], ['English', 'en-US']].map(x => ({ name: x[0], lang: x[1], voiceURI: x[0], localService: true })); let timer = 0;
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => V, resume() {}, cancel() { S.cancel++; clearTimeout(timer); }, speak(u) { if (!u.text.trim()) return; S.said.push(u.text); setTimeout(() => u.onstart && u.onstart(), 5); timer = setTimeout(() => u.onend && u.onend(), o.slow || 250); } } });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const g = navigator.mediaDevices && navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  if (g) navigator.mediaDevices.getUserMedia = c => { S.gum++; return o.gumWait ? new Promise(ok => { S.allow = () => g(c).then(s => { S.stream = s; ok(s); }); }) : o.deny ? Promise.reject(new DOMException('x', 'NotAllowedError')) : o.tone ? tone() : g(c).then(s => { S.stream = s; return s; }); };
  /* 有聲音一秒、然後安靜：測「說完自動停」 */
  const tone = () => { const c = new AudioContext(), a = c.createOscillator(), v = c.createGain(), d = c.createMediaStreamDestination(); v.gain.value = 0.4; a.connect(v); v.connect(d); a.start(); S.t0 = Date.now(); setTimeout(() => { v.gain.value = 0; }, 1000); return Promise.resolve(S.stream = d.stream); };
  if (o.nogum) try { Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true }); } catch (e) {}
  /* 回答用真的串流一段一段給：才測得到「邊產生邊唸」 */
  const f0 = window.fetch.bind(window); let asked = 0;
  window.fetch = (u, i) => {
    const url = String(u && u.url || u); if (!/\/hi\/chats\/[^/]+\/send$/.test(url)) return f0(u, i);
    top.__sent = (top.__sent || []).concat(JSON.parse(i.body).text); const e = new TextEncoder(), A = o.answer || ['這期活動在 5 月 3 日結束。', '你的隊伍加成是 215%，', '再換一張卡會更高。'], id = 'a' + (++asked);
    return Promise.resolve(new Response(new ReadableStream({ start(c) {
      const ev = (n, d) => { try { c.enqueue(e.encode('event: ' + n + '\ndata: ' + JSON.stringify(d) + '\n\n')); } catch (x) {} }; ev('start', { msg_id: id }); let k = 0;
      top.__end = () => { ev('done', { id, role: 'assistant', state: 'done', parts: [{ t: 'text', text: A.slice(0, k).join('') }], files: [], sources: [], at: Date.now(), grade: 1 }); try { c.close(); } catch (x) {} };
      const step = () => { if (k < A.length) { ev('text', { d: A[k++] }); setTimeout(step, o.gap || 200); } else if (!o.hang) { top.__done = Date.now(); top.__end(); } }; setTimeout(step, o.first || 100);
    } }), { status: 200, headers: { 'content-type': 'text/event-stream' } }));
  };
}
/* 半秒的安靜 wav，當成後端回的語音 */
const WAV = (() => { const n = 4000, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; })();
async function open(path, o) {
  o = Object.assign({ sr: 1 }, o); const net = []; const w = o.w || 1440;
  const ctx = o.ctx0 || await browser.newContext(Object.assign({ viewport: { width: w, height: w < 600 ? 844 : 900 }, hasTouch: w < 1000, isMobile: w < 600, locale: 'zh-TW', serviceWorkers: 'block', permissions: ['microphone'], reducedMotion: o.rm ? 'reduce' : 'no-preference', colorScheme: o.dark ? 'dark' : 'light' }, o.ctx));
  if (!o.ctx0) {
    await ctx.addInitScript(x => { try { ['sekai-intro:off', 'sekai-guide-hide:1', 'sekai-hp-tip:1', 'sekai-car-guide-hide:1', 'sekai-lang-hint:1', 'sekai-survey-later:1'].concat(x.ls || []).forEach(s => { const i = s.indexOf(':'), k = s.slice(0, i); if (localStorage.getItem(k) === null) localStorage.setItem(k, s.slice(i + 1)); }); sessionStorage.setItem('sekai-rate-s', '1'); } catch (e) {} }, { ls: o.ls });
    await ctx.addInitScript(fakes, { sr: o.sr, deny: o.deny, nogum: o.nogum, slow: o.slow, hang: o.hang, gap: o.gap, answer: o.answer, first: o.first, tone: o.tone, gumWait: o.gumWait });
    await ctx.route(u => u.origin !== BASE, async r => {
      const q = r.request(), u = new URL(q.url()); if (u.origin !== G) return r.abort();
      const k = q.method() + ' ' + u.pathname, J = (b, s) => r.fulfill({ status: s || 200, headers: { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,x-voice-hint', 'access-control-allow-methods': 'GET,POST,DELETE,PATCH' }, contentType: 'application/json', body: JSON.stringify(b) });
      if (/^\/hi\//.test(u.pathname) && q.method() !== 'OPTIONS') net.push({ k, type: q.headers()['content-type'], n: (q.postDataBuffer() || '').length, q: u.search });
      if (k === 'GET /hi/me') return o.guest ? J({ error: 'login', message: '請先登入' }, 401) : J({ kind: 'user', name: '小明', left_pct: 80, max_text: 100000, upload: true, default_grade: 1 });
      if (k === 'GET /hi/voice' && o.voiceMs) await wait(o.voiceMs); if (k === 'POST /hi/stt' && o.sttMs) await wait(o.sttMs);
      if (k === 'GET /hi/voice') return J({ tts: o.tts ? { 'zh-TW': [['cmn-TW-Wavenet-A', 'f']], 'zh-CN': [['cmn-CN-Wavenet-A', 'f']], ja: [['ja-JP-Wavenet-A', 'f']], en: [['en-US-Wavenet-A', 'f']] } : null, stt: o.stt ? { sec: 30 } : null });
      if (k === 'POST /hi/stt') return o.sttBad ? J({ error: 'stt_day' }, 429) : J({ text: '這期活動什麼時候結束' });
      if (/^POST \/hi\/chats\/.*\/say$/.test(k)) { net[net.length - 1].body = q.postDataJSON(); if (o.ttsBad) return J({ error: 'tts_day' }, 429); return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true' }, contentType: 'audio/wav', body: WAV }); }
      if (k === 'GET /hi/chats') return J({ chats: [] }); if (k === 'POST /hi/chats') return J({ id: '00000000-0000-4000-8000-000000000001', char: 'miku', grade: 1 });
      if (/^GET \/hi\/chats\//.test(k)) return J({ id: 'x', title: '活動', busy: false, char: 'miku', grade: 1, msgs: [{ id: 'u', role: 'user', at: 1, parts: [{ t: 'text', text: '舊問題' }], files: [], state: 'done' }, { id: 'a', role: 'assistant', at: 2, parts: [{ t: 'text', text: '第一句話。第二句話。' }], files: [], sources: [], state: 'done', grade: 1 }] });
      return J({});
    });
  }
  const page = await ctx.newPage(); page.errs = []; page.net = net; page.on('pageerror', e => page.errs.push(String(e))); if (process.env.DEBUG) page.on('console', m => { if (/error|warn/.test(m.type())) console.log('   >', m.text().slice(0, 300)); });
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' }); if (!/prosekai/.test(path)) await page.waitForFunction(() => window.__app && window.__app.state.page, null, { timeout: 30000 });
  return page;
}
const ON = x => 'sekai-voice:' + JSON.stringify(Object.assign({ ok: 2, stay: 1 }, x)), DEV = 'sekai-say:{"src":"device"}';
const shot = async (p, n) => { if (process.env.SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); } };
const state = p => p.evaluate(() => { const a = document.querySelector('.vo-at'), e = document.querySelector('.vo-at [data-s]'), c = document.querySelector('.vo-card'), g = [...document.querySelectorAll('body>[data-s]')].pop(); return { on: !!a && !a.hidden, s: e && e.getAttribute('data-s'), edge: g && g.getAttribute('data-s'), h: c && !c.hidden ? c.querySelector('h3').textContent : '', p: c && c.querySelector('p').textContent, stop: !!document.querySelector('.vo-stop') && !document.querySelector('.vo-stop').hidden, pin: !!document.querySelector('.vo-pin') && !document.querySelector('.vo-pin').hidden }; });
/* 自己輪詢，不用 waitForFunction：舊版 Playwright 會在頁面裡 eval，聊天頁的 CSP 會擋掉 */
const until = async (p, f, a, ms) => { const end = Date.now() + (ms || 9000); for (;;) { let r = false; try { r = await p.evaluate(f, a); } catch (e) { if (p.isClosed()) return false; } if (r) return true; if (Date.now() > end) return false; await new Promise(z => setTimeout(z, 60)); } };
const orb = p => p.click('.vo-pin [data-s]'), sr = p => until(p, () => window.__v.sr.some(x => x.on && !x.continuous && !x.dead)), say = (p, t, fin) => p.evaluate(a => window.__v.sr.filter(x => x.on && !x.dead).pop().say(a[0], a[1]), [t, fin !== false]);
const st = (p, s, ms) => until(p, x => { const a = document.querySelector('.vo-at'), e = document.querySelector('.vo-at [data-s]'); return x === 'off' ? !a || a.hidden : a && !a.hidden && e.getAttribute('data-s') === x; }, s, ms);
const pressStop = async p => { await wait(450); await p.click('.vo-stop'); };   // 剛打開的 0.4 秒內不收停止（防連點、長按放開）
const hide = (p, v) => p.evaluate(x => { Object.defineProperty(document, 'hidden', { value: x, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v !== false);
/* 現在有沒有任何東西在收音（喚醒詞也算） */
const recording = p => p.evaluate(() => ({ sr: window.__v.sr.filter(x => x.on && !x.dead).length, live: !!(window.__v.stream && window.__v.stream.getTracks().some(t => t.readyState === 'live')), gum: window.__v.gum }));
const none = x => !x.sr && !x.live;
/* 真的觸控事件（滑鼠模擬測不到「放開後改點到別的東西」） */
const touch = async (p, x, y, ms) => { const c = p.__c || (p.__c = await p.context().newCDPSession(p)); await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await wait(ms); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
const dock = p => p.frames().find(x => /prosekai/.test(x.url()));
const openDock = async p => { await p.evaluate(() => window.__app.loadHelp().then(() => window.__app.hpToggle(true))); for (let i = 0; i < 80 && !dock(p); i++) await wait(100); await dock(p).waitForSelector('#mic'); await wait(600); };
const only = process.env.ONLY;
const T = async (n, f) => { if (only && n.indexOf(only) < 0) return; console.log('— ' + n); try { await f(); } catch (e) { ok(false, n + '：' + String(e && e.stack || e).slice(0, 600)); } };
const end = async p => { ok(!p.errs.length, '沒有 JS 錯誤', p.errs); await p.context().close(); };

await T('預設關與設定', async () => {
  const p = await open('/app.html'); await wait(1500);
  ok(await p.evaluate(() => !performance.getEntriesByType('resource').some(r => /\/js\/voice\.js/.test(r.name)) && !document.querySelector('.vo-pin')), '沒開的人不載語音主體、沒有彩球');
  await p.evaluate(() => window.__app.go('settings')); ok(await until(p, () => document.querySelectorAll('#set-voice .vs-sw').length >= 5), '設定頁有語音助手');
  await until(p, () => /聲音來源/.test(document.querySelector('#set-voice').textContent));
  ok(await p.evaluate(() => ['stay', 'wake', 'hold', 'key', 'more'].every(k => { const b = document.querySelector('[data-vo=' + k + ']'); return b.getAttribute('aria-checked') === 'false'; })), '開關預設都是關');
  ok(await p.evaluate(() => document.querySelector('[data-vo=wake]').disabled && [...document.querySelectorAll('#set-voice button,#set-voice select')].every(b => b.getBoundingClientRect().height >= 43.5)), '喚醒詞要先開長駐；觸控目標 44px', await p.evaluate(() => [...document.querySelectorAll('#set-voice button,#set-voice select')].filter(b => b.getBoundingClientRect().height < 43.5).map(b => b.className + b.textContent)));
  await p.evaluate(() => document.querySelector('[data-vo=stay]').click()); await wait(300); ok(!(await p.$('.vq')) && !(await p.evaluate(() => localStorage.getItem('sekai-voice'))), '程式代按開關無效');
  await p.evaluate(() => document.querySelector('#set-voice').scrollIntoView()); await p.click('[data-vo=stay]'); await p.waitForSelector('.vq');
  ok(/瀏覽器廠商/.test(await p.textContent('.vq')) && /不存檔/.test(await p.textContent('.vq')), '第一次開啟先說明聲音去哪裡', await p.textContent('.vq')); await shot(p, 'intro-1440');
  await p.click('.vq .vs-btn:not(.pri)'); await wait(200); ok(await p.evaluate(() => !document.querySelector('.vo-pin')), '選「先不要」就不開');
  await p.click('[data-vo=stay]'); await p.click('.vq .pri'); ok(await until(p, () => { const e = document.querySelector('.vo-pin'); return e && !e.hidden; }), '同意後彩球出現');
  ok(await p.evaluate(() => window.__v.gum === 0 && !window.__v.sr.length), '只是開啟，沒有開始收音'); await shot(p, 'settings-1440');
  await p.click('[data-vo=stay]'); ok(await until(p, () => document.querySelector('.vo-pin').hidden), '關掉就收起來'); await end(p);
});
await T('聽、直接指令', async () => {
  const p = await open('/app.html', { ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await shot(p, 'pin-1440');
  ok(await until(p, () => { const r = document.querySelector('.vo-pin [data-s]').getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && !document.querySelector('.vo-pin [data-s]').getAnimations({ subtree: true }).some(a => a.playState === 'running'); }), '待命的球夠大、沒有動畫在跑');
  await orb(p); ok(await sr(p) && await st(p, 'listen'), '點球開始聽'); let s = await state(p); ok(s.edge === 'listen' && s.stop && s.h === '聆聽中' && !s.pin, '聽的時候有球、邊框、停止鈕', s); await shot(p, 'listen-1440');
  await say(p, '打開', false); ok((await state(p)).p === '打開', '即時文字'); const pg = await p.evaluate(() => ['songs', window.__app.PAGES.songs[0]]);
  await say(p, '打開' + pg[1]);
  ok(await until(p, () => window.__app.state.page === 'songs') && await st(p, 'off'), '「打開頁名」直接換頁', pg); ok(!(await p.evaluate(() => (window.__sent || []).length)), '不花額度');
  await wait(300); await orb(p); await sr(p); await say(p, '停止'); ok(await st(p, 'off') && await p.evaluate(() => !(window.__sent || []).length), '說「停止」就關'); 
  await orb(p); await sr(p); await pressStop(p); ok(await st(p, 'off') && await p.evaluate(() => window.__v.sr.every(x => !x.on)) && (await state(p)).edge === 'idle', '一鍵停止：收音關掉、邊框收起');
  await orb(p); await sr(p); await p.keyboard.press('Escape'); ok(await st(p, 'off'), 'Esc 停止');
  await orb(p); await sr(p); await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); ok(await st(p, 'off') && await p.evaluate(() => window.__v.sr.every(x => !x.on)), '切到背景就停止收音'); await end(p);
});
await T('問答與朗讀', async () => {
  const p = await open('/app.html', { ls: [ON(), DEV], gap: 900 }); await p.waitForSelector('.vo-pin [data-s]');
  await p.evaluate(() => { const a = window.__app; window.__pl = []; a._plCtl = () => { const on = !!a.state.playAbn; window.__pl.push(on ? 'pause' : 'play'); a._audio.paused = on; a.setState({ playAbn: on ? '' : 'x' }); }; a._audio = { paused: false, pause() {}, play() { return Promise.resolve(); } }; a.setState({ playAbn: 'x' }); });
  await wait(100); await orb(p); await sr(p); ok(await p.evaluate(() => window.__pl.join() === 'pause'), '聽的時候音樂暫停', await p.evaluate(() => window.__pl)); await say(p, '這期活動什麼時候結束');
  ok(await st(p, 'think'), '思考'); await shot(p, 'think-1440'); ok(await st(p, 'speak', 15000), '開始唸'); const s = await state(p); ok(await p.evaluate(() => !window.__done), '還在產生就開始唸'); ok(s.edge === 'speak' && /5 月 3 日/.test(s.p), '說話時有邊框，畫面顯示正在唸的那句', s); await shot(p, 'speak-1440');
  ok(await until(p, () => /回答/.test(document.querySelector('.vo-card h3').textContent) && !!document.querySelector('.vo-acts button')), '唸完顯示重點'); await shot(p, 'done-1440');
  const r = await p.evaluate(() => ({ said: window.__v.said, sent: window.__sent, pl: window.__pl, p: document.querySelector('.vo-card p').textContent }));
  ok(r.sent.join() === '這期活動什麼時候結束' && r.said.length === new Set(r.said).size && /215/.test(r.said.join('')), '送出一次、每句唸一次', r); ok(/再換一張卡/.test(r.p), '重點', r.p); ok(r.pl.join() === 'pause,play', '結束後音樂恢復', r.pl);
  ok(p.net.filter(x => x.k === 'POST /hi/chats').length === 1, '進同一個聊天'); const f = p.frames().find(x => /prosekai/.test(x.url())); ok(/這期活動什麼時候結束/.test(await f.textContent('#msgs')) && /再換一張卡/.test(await f.textContent('#msgs')), '聊天視窗裡有這段對話');
  /* 打斷 */
  await p.click('.vo-acts button'); await sr(p); await say(p, '再說一次'); ok(await st(p, 'speak', 15000), '接著問'); const c0 = await p.evaluate(() => window.__v.cancel); await p.click('.vo-at [data-s]'); ok(await st(p, 'listen') && await p.evaluate(c => window.__v.cancel > c, c0), '唸到一半點球：停止朗讀、開始聽');
  for (let i = 0; i < 20 && !p.net.some(x => /\/stop$/.test(x.k)); i++) await wait(100); ok(p.net.some(x => /\/stop$/.test(x.k)), '沒答完的也停掉'); await pressStop(p); await end(p);
});
await T('確認卡', async () => {
  const p = await open('/app.html?page=settings', { ls: [ON(), DEV], hang: 1, answer: ['我來幫你按。'] }); await p.waitForSelector('.vo-pin [data-s]');
  await p.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<button type="button" id="pb">安全的按鈕</button>'; document.getElementById('main').prepend(d); window.hits = 0; document.getElementById('pb').onclick = () => { window.hits++; }; });
  await orb(p); await sr(p); await say(p, '幫我按安全的按鈕'); await until(p, () => (window.__sent || []).length > 0, null, 15000); const f = p.frames().find(x => /prosekai/.test(x.url()));
  await f.evaluate(async () => { const run = (id, name, input) => new Promise(ok => { const on = e => { if (e.data && e.data.type === 'result' && e.data.id === id) { removeEventListener('message', on); ok(JSON.parse(e.data.output)); } }; addEventListener('message', on); parent.postMessage({ hi: 2, type: 'run', id, name, input }, location.origin); }); const o = await run('r1', 'page_read', { q: '安全的按鈕' }); run('r2', 'page_act', { steps: [{ do: 'click', id: o.items[0].id }] }); });
  ok(await until(p, () => !!document.querySelector('.hd-cf')), '跳出確認卡'); await wait(700); const s = await state(p); ok(s.h === '請在畫面上確認' && await p.evaluate(() => !window.__v.sr.some(x => x.on)), '停止收音，提示在畫面上按', s);
  ok(await p.evaluate(() => { const b = document.querySelector('.hd-yes').getBoundingClientRect(); return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === document.querySelector('.hd-yes'); }), '確認卡沒被球或字幕卡蓋住'); await shot(p, 'confirm-1440');
  await p.keyboard.press('Alt+Shift+KeyV'); ok(await p.evaluate(() => window.hits === 0 && !window.__v.sr.some(x => x.on)), '確認卡開著時不聽，也沒有執行');
  await p.click('.hd-no'); await wait(300); ok(await p.evaluate(() => window.hits === 0), '取消就不做'); await end(p);
});
await T('長按', async () => {
  const p = await open('/app.html', { w: 390, ls: [ON({ stay: 0, hold: 1 }), DEV] }); ok(await until(p, () => document.documentElement.classList.contains('vo-lp')), '開了長按'); await wait(300);
  const b = await p.evaluate(() => { const r = document.querySelector('.hp-fab').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; }); ok(b[2] >= 44, '手機看得到 AI 鈕', b); await shot(p, 'hold-390');
  await p.mouse.move(b[0], b[1]); await p.mouse.down(); await wait(250); await p.mouse.move(b[0] - 30, b[1] - 30); await wait(500); ok(!(await state(p)).on, '手指滑開不會觸發'); await p.mouse.up(); await wait(200);
  await p.mouse.move(b[0], b[1]); await p.mouse.down(); await wait(650); ok((await state(p)).on || await st(p, 'listen'), '按住約半秒開始聽'); await p.mouse.up(); await wait(400); ok((await state(p)).s === 'listen' && !(await p.evaluate(() => window.__app.state.hpOpen)), '放開後繼續聽，不會打開聊天', await state(p)); await shot(p, 'listen-390');
  await pressStop(p); await wait(1000); await p.mouse.move(b[0], b[1]); await p.mouse.down(); await wait(60); await p.mouse.up(); ok(await until(p, () => window.__app.state.hpOpen) && !(await state(p)).on, '短按還是打開聊天'); await end(p);
});
await T('快速鍵', async () => {
  let p = await open('/app.html', { ls: [ON({ stay: 0, hold: 1 }), DEV] }); await until(p, () => document.documentElement.classList.contains('vo-lp')); await p.keyboard.press('Alt+Shift+KeyV'); ok(await st(p, 'listen'), 'Alt＋Shift＋V 開始聽'); await end(p);
  p = await open('/app.html', { ls: [ON({ stay: 0, hold: 1, key: 0 }), DEV] }); await until(p, () => document.documentElement.classList.contains('vo-lp')); await p.keyboard.press('Alt+Shift+KeyV'); await wait(400); ok(!(await state(p)).on, '快速鍵可以關'); await end(p);
});
await T('錯誤說明', async () => {
  let p = await open('/app.html', { w: 390, ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]');
  for (const [c, h] of [['not-allowed', '沒有麥克風權限'], ['no-speech', '沒聽到聲音'], ['audio-capture', '找不到麥克風'], ['network', '語音辨識暫時不能用']]) {
    if (await p.$('.vo-pin:not([hidden])')) await orb(p); else { await wait(420); await p.click('.vo-at [data-s]'); } await sr(p); await p.evaluate(x => window.__v.sr.filter(y => y.on).pop().fail(x), c); ok(await st(p, 'error') && (await state(p)).h === h, c + ' → ' + h, await state(p)); if (c === 'not-allowed') await shot(p, 'error-390'); }
  await p.fill('.vo-form input', '改用打字問'); await p.click('.vo-form button'); ok(await until(p, () => (window.__sent || []).includes('改用打字問'), null, 15000), '改用打字也送得出去'); await end(p);
  p = await open('/app.html', { sr: 0, ls: [ON({ wake: 1 }), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); ok(await st(p, 'error') && (await state(p)).h === '這個瀏覽器沒有語音辨識' && !(await p.evaluate(() => document.querySelector('.vo-form').hidden)) && await p.evaluate(() => window.__v.gum === 0), '沒有語音辨識：說清楚、給輸入框、不開麥克風', await state(p));
  await p.evaluate(() => window.__app.go('settings')); await until(p, () => !!document.querySelector('[data-vo=wake]')); ok(await p.evaluate(() => document.querySelector('[data-vo=wake]').disabled && /沒有內建的語音辨識/.test(document.querySelector('#set-voice').textContent)), '不能持續聆聽時說明原因'); await end(p);
  p = await open('/app.html', { ls: [ON(), DEV], ctx: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Line/13.0' } }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); ok(await st(p, 'error') && /App 內建/.test((await state(p)).h) && await p.evaluate(() => !window.__v.sr.length), 'App 內建瀏覽器', await state(p)); await end(p);
  p = await open('/app.html', { ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await p.context().setOffline(true); await orb(p); ok(await st(p, 'error') && (await state(p)).h === '目前沒有網路', '離線', await state(p)); await end(p);
  p = await open('/app.html', { guest: 1, ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); await sr(p); await say(p, '這期活動加成'); ok(await until(p, () => window.__app.state.hpOpen, null, 15000), '沒登入：打開聊天視窗，不會繞過'); ok(!(await p.evaluate(() => (window.__sent || []).length)), '沒有送出'); await end(p);
});
await T('喚醒詞', async () => {
  const p = await open('/app.html', { stt: 1, ls: [ON({ wake: 1 }), DEV] }); ok(await until(p, () => window.__v.sr.some(x => x.continuous && x.on)), '開始等喚醒詞'); await wait(200); let s = await state(p); ok(s.edge === 'wake' && s.pin, '等的時候看得到球與邊框', s); await shot(p, 'wake-1440');
  ok(await p.evaluate(() => window.__v.gum === 0), '沒有錄音'); await say(p, '今天晚餐吃什麼好呢', true); await wait(500); ok(!(await state(p)).on && !p.net.some(x => /^POST/.test(x.k)) && !(await p.evaluate(() => (window.__sent || []).length)), '沒聽到喚醒詞：什麼都不送');
  ok(await p.evaluate(() => !Object.keys(localStorage).some(k => /晚餐/.test(localStorage.getItem(k))) && !/晚餐/.test(document.body.textContent)), '也沒留下來');
  await say(p, '嘿 SEKAI 這期活動什麼時候結束', true); ok(await until(p, () => (window.__sent || []).join() === '這期活動什麼時候結束', null, 15000), '喚醒詞後面接著說的直接送'); ok(!p.net.some(x => x.k === 'POST /hi/stt') && await p.evaluate(() => window.__v.gum === 0), '全程沒有上傳聲音');
  await pressStop(p); ok(await until(p, () => window.__v.sr.filter(x => x.continuous && x.on && !x.dead).length === 1), '關掉後回到等喚醒詞');
  await say(p, '嘿 SEKAI', true); ok(await st(p, 'listen') && await until(p, () => window.__v.gum === 1), '只說喚醒詞：開始聽下一句'); await pressStop(p); await end(p);
});
await T('長按觸控', async () => {
  for (const ms of [600, 1500]) {
    const p = await open('/app.html', { w: 390, ls: [ON({ stay: 0, hold: 1 }), DEV] }); await until(p, () => document.documentElement.classList.contains('vo-lp')); await wait(300);
    const b = await p.evaluate(() => { const r = document.querySelector('.hp-fab').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await touch(p, b[0], b[1], ms); await wait(900); const s = await state(p); ok(s.s === 'listen' && s.on && (await recording(p)).sr === 1 && !(await p.evaluate(() => window.__app.state.hpOpen)), '真的觸控按住 ' + ms + ' 毫秒後放開：繼續聽', s);
    await p.touchscreen.tap(...await p.evaluate(() => { const r = document.querySelector('.vo-stop').getBoundingClientRect(); return [r.left + 20, r.top + 20]; })); ok(await st(p, 'off'), '之後按停止有用');
    if (ms === 600) { await wait(300); await touch(p, b[0], b[1], 60); ok(await until(p, () => window.__app.state.hpOpen), '觸控短按還是打開聊天'); }
    await end(p);
  }
  const p = await open('/app.html', { w: 390, ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await wait(300); const b = await p.evaluate(() => { const r = document.querySelector('.vo-pin [data-s]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await touch(p, b[0], b[1], 30); await wait(150); await touch(p, b[0], b[1], 30); await wait(500); ok((await state(p)).s === 'listen', '彩球連點兩下不會開了又關', await state(p)); await end(p);
});
await T('切到背景', async () => {
  for (const stt of [0, 1]) { const p = await open('/app.html', { stt, voiceMs: 2600, ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); await hide(p); await wait(4200); const r = await recording(p); ok(none(r) && r.gum === 0 && await st(p, 'off'), '還在準備就切到背景：之後不會開始收音（雲端 ' + stt + '）', r); await hide(p, false); await wait(900); ok(none(await recording(p)), '回來也不會自己開始'); await end(p); }
  let p = await open('/app.html', { ls: [ON({ more: 1 }), DEV], answer: ['好。'] }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); await sr(p); await say(p, '問題一'); await until(p, () => /^回答$/.test(document.querySelector('.vo-card h3').textContent) && !!document.querySelector('.vo-acts button'), null, 15000); await hide(p); await wait(1500); let r = await recording(p); ok(none(r), '答完正要接著聽時切到背景：不聽', r); await end(p);
  p = await open('/app.html', { stt: 1, sttMs: 3000, ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); await st(p, 'listen'); await say(p, '說到一半', false); await wait(500); await p.click('.vo-at [data-s]'); ok(await until(p, () => /正在轉成文字/.test(document.querySelector('.vo-card h3').textContent)), '說完了：轉文字中'); r = await recording(p); ok(none(r), '按「說完了」的當下，錄音與瀏覽器辨識都停', r);
  await p.evaluate(() => { const x = window.__v.sr[window.__v.sr.length - 1]; x.say('說完後又講的私事', false); }); ok(!/私事/.test(await p.textContent('.vo-card')), '之後說的話不會出現'); await hide(p); ok(await st(p, 'off'), '轉文字時切到背景也收掉'); await end(p);
  p = await open('/app.html', { gumWait: 1, stt: 1, ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); await wait(1100); let s = await state(p); ok(s.s === 'think' && s.h === '等待麥克風權限' && s.edge !== 'listen', '還沒允許：不說「請說」', s); await hide(p); await p.evaluate(() => window.__v.allow()); await wait(500); r = await recording(p); ok(none(r), '切到背景後才允許：馬上關掉麥克風', r); await hide(p, false);
  await orb(p); await wait(300); await p.evaluate(() => window.__v.allow()); ok(await st(p, 'listen') && (await state(p)).h === '聆聽中', '允許之後才開始聽'); await end(p);
});
await T('小窗的麥克風', async () => {
  const p = await open('/app.html', { stt: 1, voiceMs: 2000, ls: [DEV, 'sekai-mic:3'] }); await openDock(p); const f = dock(p); await wait(2500); await p.evaluate(() => 0);
  await f.evaluate(() => { const t = Date.now; Date.now = () => t() + 400000; }); await f.click('#mic'); await wait(200); await p.evaluate(() => window.__app.hpToggle(false)); await wait(3500); let r = await recording(p); ok(none(r) && r.gum === 0, '/hi/voice 很慢時關掉小窗：之後不會打開麥克風', r); await end(p);
  const q = await open('/app.html', { stt: 1, ls: [DEV, 'sekai-mic:2'] }); await openDock(q); const g = dock(q); await g.click('#mic'); await g.waitForSelector('.vq'); const t = await g.textContent('.vq'); ok(/Cloudflare/.test(t) && /瀏覽器廠商/.test(t), '以前同意過的人重新說明一次，並寫明會經過瀏覽器廠商', t);
  await q.evaluate(() => window.__app.hpToggle(false)); await wait(600); ok(!(await g.$('.vq')) && (await recording(q)).gum === 0, '說明還開著就關小窗：收掉、不開麥克風'); await q.evaluate(() => window.__app.hpToggle(true)); await wait(500); await g.click('#mic'); await g.waitForSelector('.vq'); await g.click('.vq .pri'); ok(await until(q, () => window.__v.gum === 1) && await q.evaluate(() => localStorage.getItem('sekai-mic')) === '3', '同意後才錄音'); await wait(300); await q.evaluate(() => window.__app.hpToggle(false)); await wait(600); r = await recording(q); ok(none(r), '錄音中關小窗：停', r); await end(q);
});
await T('小窗與語音助手', async () => {
  let p = await open('/app.html', { slow: 1500, ls: [ON({ hold: 1 }), 'sekai-say:{"src":"device","auto":1}'] }); await openDock(p); let f = dock(p); await f.fill('#text', '打字問'); await f.click('#sw'); ok(await until(p, () => window.__v.said.length >= 1, null, 15000), '小窗自動唸回答'); const c0 = await p.evaluate(() => window.__v.cancel);
  await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.mouse.click(300, 5); await p.keyboard.press('Alt+Shift+KeyV'); ok(await st(p, 'listen'), '叫語音助手'); const n = await p.evaluate(() => window.__v.said.length); ok(await p.evaluate(c => window.__v.cancel > c, c0) && await f.evaluate(() => document.querySelector('.vm').hidden), '小窗先停止朗讀'); await wait(2500); ok(await p.evaluate(n => window.__v.said.length === n, n), '聽的時候小窗不會再唸下一句'); await end(p);
  p = await open('/app.html', { slow: 4000, ls: [ON({ hold: 1 }), DEV] }); await openDock(p); f = dock(p); await p.mouse.click(300, 5); await p.keyboard.press('Alt+Shift+KeyV'); await sr(p); await say(p, '問題一'); ok(await st(p, 'speak', 15000), '用說的問，正在唸'); await until(p, () => !!window.__done); await wait(400); const c1 = await p.evaluate(() => window.__v.cancel); await f.fill('#text', '打字問二'); await f.click('#sw'); ok(await until(p, () => (window.__sent || []).includes('打字問二')) && await st(p, 'off', 1500) && await p.evaluate(c => window.__v.cancel > c, c1), '改用打字送出：語音立刻停'); await end(p);
});
await T('確認卡之後', async () => {
  const card = async (p, n) => { const f = dock(p); await f.evaluate(async i => { const run = (id, name, input) => new Promise(ok => { const on = e => { if (e.data && e.data.type === 'result' && e.data.id === id) { removeEventListener('message', on); ok(JSON.parse(e.data.output)); } }; addEventListener('message', on); parent.postMessage({ hi: 2, type: 'run', id, name, input }, location.origin); }); const o = await run('r' + i, 'page_read', { q: '安全的按鈕' }); run('q' + i, 'page_act', { steps: [{ do: 'click', id: o.items[0].id }] }); }, n); return until(p, () => !!document.querySelector('.hd-cf')); };
  const setup = async o => { const p = await open('/app.html?page=settings', Object.assign({ ls: [ON({ hold: 1 }), DEV] }, o)); await p.waitForSelector('.vo-pin [data-s]'); await p.evaluate(() => { const d = document.createElement('div'), b = document.createElement('button'); b.type = 'button'; b.id = 'pb'; b.textContent = '安全的按鈕'; d.appendChild(b); document.getElementById('main').prepend(d); window.hits = 0; b.onclick = () => { window.hits++; }; }); return p; };
  let p = await setup({ slow: 1200, gap: 300, answer: ['我先唸這一句話。', '已經幫你改好了喔。', '還有別的需要嗎？'] }); await orb(p); await sr(p); await say(p, '幫我按安全的按鈕'); await until(p, () => window.__v.said.length === 1, null, 15000); ok(await card(p, 1), '唸第一句時跳出確認卡'); await wait(1600); ok(await p.evaluate(() => window.__v.said.length === 1), '卡片開著時不唸'); await p.click('.hd-yes'); ok(await until(p, () => window.hits === 1), '按執行才做');
  ok(await until(p, () => /已經幫你改好了/.test(window.__v.said.join('')) && /還有別的/.test(window.__v.said.join('')), null, 12000), '按完接著唸剩下的句子', await p.evaluate(() => window.__v.said)); ok(await until(p, () => /^回答$/.test(document.querySelector('.vo-card h3').textContent) && !!document.querySelector('.vo-acts button')), '唸完正常結束'); await end(p);
  p = await setup({}); await openDock(p); await p.mouse.click(300, 5); await p.keyboard.press('Alt+Shift+KeyV'); await sr(p); ok(await card(p, 1), '聽的時候，聊天那邊跳出確認卡'); await wait(700); await p.click('.hd-no'); ok(await st(p, 'off', 2000), '卡片關掉後，語音跟著收起來', await state(p)); await end(p);
});
await T('沒說話就收起來', async () => {
  let p = await open('/app.html', { ls: [ON({ more: 1, wake: 1 }), DEV], answer: ['好。'] }); await until(p, () => window.__v.sr.some(x => x.continuous && x.on)); await orb(p); await sr(p); await say(p, '問題一'); await until(p, () => window.__v.said.length === 1, null, 15000); ok(await until(p, () => window.__v.sr.some(x => x.on && !x.dead && !x.continuous), null, 8000), '答完接著聽'); await p.evaluate(() => window.__v.sr.filter(x => x.on && !x.dead).pop().fail('no-speech')); ok(await st(p, 'off', 1500) && await until(p, () => window.__v.sr.some(x => x.continuous && x.on && !x.dead)), '不說話：自己結束，回到等喚醒詞');
  await say(p, '嘿 SEKAI', true); await sr(p); await st(p, 'listen'); await p.evaluate(() => window.__v.sr.filter(x => x.on && !x.dead).pop().fail('no-speech')); ok(await st(p, 'error') && await st(p, 'off', 6000) && await until(p, () => window.__v.sr.some(x => x.continuous && x.on && !x.dead)), '只喊喚醒詞不說話：短暫提示後恢復等待'); await end(p);
});
await T('喚醒詞看得到才聽', async () => {
  const waiting = p => until(p, () => window.__v.sr.some(x => x.continuous && x.on && !x.dead)), quiet = p => until(p, () => !window.__v.sr.some(x => x.on && !x.dead));
  let p = await open('/app.html', { ls: [ON({ wake: 1 }), DEV] }); await waiting(p); const b = await p.evaluate(() => { const r = document.querySelector('.vo-off').getBoundingClientRect(); return [r.width, r.height, document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('.vo-off') !== null]; }); ok(b[0] >= 44 && b[1] >= 44 && b[2], '等喚醒詞時旁邊有停止鈕', b); await shot(p, 'wakestop-1440');
  await openDock(p); await wait(900); ok(await p.evaluate(() => { const r = document.querySelector('.vo-pin [data-s]').getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e.closest('.vo-pin') && r.right <= document.querySelector('.hp-panel').getBoundingClientRect().left; }) && await waiting(p), '電腦上打開小窗：球讓到旁邊，沒被蓋住'); await shot(p, 'wakedock-1440');
  await p.evaluate(() => { const d = document.createElement('div'); d.id = 'cov'; d.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:5000;background:#fff'; document.body.appendChild(d); }); ok(await quiet(p), '球被視窗蓋住：停止等喚醒詞'); await p.evaluate(() => document.getElementById('cov').remove()); ok(await waiting(p), '露出來再接著等');
  await p.click('.vo-off'); ok(await quiet(p), '按停止就停'); await wait(1500); const r = await recording(p); ok(none(r) && await p.evaluate(() => JSON.parse(localStorage.getItem('sekai-voice')).wake === 0 && document.querySelector('.vo-off').hidden), '不會自己又打開', r); await end(p);
  p = await open('/app.html', { w: 390, ls: [ON({ wake: 1 }), DEV] }); await waiting(p); await shot(p, 'wakestop-390'); await openDock(p); ok(await quiet(p) && !(await state(p)).pin, '手機開聊天、球藏起來：一起停'); await p.evaluate(() => window.__app.hpToggle(false)); ok(await waiting(p), '關掉聊天再接著等'); await p.evaluate(() => document.documentElement.classList.add('cs-gaming')); ok(await quiet(p), '全螢幕打歌時停'); await end(p);
  p = await open('/app.html', { ls: [ON({ wake: 1 }), DEV] }); await waiting(p); await p.evaluate(() => { window.SpeechRecognition.prototype.processLocally = false; window.SpeechRecognition.available = () => new Promise(ok => setTimeout(() => ok('available'), 1500)); window.__v.sr.filter(x => x.on).forEach(x => x.stop()); }); await wait(700);
  await p.evaluate(() => { const f = document.createElement('iframe'); f.src = '/tests/none.txt'; document.body.appendChild(f); return new Promise(ok => { f.onload = ok; setTimeout(ok, 1500); }).then(() => { const w = f.contentWindow, m = () => w.localStorage.setItem('sekai-voice-lock', JSON.stringify({ id: 'B', t: Date.now(), p: 2 })); m(); window.__b = setInterval(m, 500); }); }); await wait(3000); ok(none(await recording(p)) && await p.evaluate(() => JSON.parse(localStorage.getItem('sekai-voice-lock')).id === 'B'), '等待時被別的分頁搶走麥克風：不會兩邊一起聽', await recording(p)); await end(p);
});
await T('播歌不會被接回來的音樂蓋掉', async () => {
  const p = await open('/app.html', { ls: [ON(), DEV], first: 1500 }); await p.waitForSelector('.vo-pin [data-s]');
  await p.evaluate(() => { const a = window.__app; window.__pl = []; a._plCtl = () => { const on = !!a.state.playAbn; window.__pl.push(on ? 'pause' : 'play'); a._audio.paused = on; a.setState({ playAbn: on ? '' : 'x' }); }; a._audio = { paused: false, pause() {}, play() { return Promise.resolve(); } }; a.setState({ playAbn: 'x' }); });
  await wait(100); await orb(p); await sr(p); await say(p, '播放一首歌'); await until(p, () => (window.__sent || []).length === 1, null, 15000); await dock(p).evaluate(() => parent.postMessage({ hi: 2, type: 'music', on: true }, location.origin)); await until(p, () => /^回答$/.test(document.querySelector('.vo-card h3').textContent) && !!document.querySelector('.vo-acts button'), null, 15000); await wait(300); ok(await p.evaluate(() => window.__pl.join() === 'pause' && !window.__app.state.playAbn), '小窗播了新的歌：原本的不接回來', await p.evaluate(() => window.__pl)); await end(p);
});
await T('鍵盤與小螢幕', async () => {
  let p = await open('/app.html', { ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await p.focus('.vo-pin [data-s]'); await p.keyboard.press('Enter'); await sr(p); ok(await until(p, () => !!document.activeElement.closest('.vo-at')), '鍵盤打開：焦點在大彩球'); await p.keyboard.press('Escape'); ok(await st(p, 'off') && await p.evaluate(() => !!document.activeElement.closest('.vo-pin')), '關閉後焦點還給原本的球');
  await p.keyboard.press('Enter'); await sr(p); await p.evaluate(() => window.__v.sr.filter(y => y.on && !y.dead).pop().fail('not-allowed')); await st(p, 'error'); ok(await p.evaluate(() => { const e = document.querySelector('.vo-card p'); return e.getAttribute('aria-live') === 'polite' && /允許麥克風/.test(e.textContent); }), '錯誤的下一步會報讀'); await end(p);
  for (const v of [[667, 375], [568, 320], [926, 428]]) { p = await open('/app.html', { w: 820, ctx: { viewport: { width: v[0], height: v[1] }, hasTouch: true, isMobile: true }, ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); await sr(p); await p.evaluate(() => window.__v.sr.filter(y => y.on).pop().fail('not-allowed')); await st(p, 'error'); const g = await p.evaluate(() => { const c = document.querySelector('.vo-card').getBoundingClientRect(), o = document.querySelector('.vo-at').getBoundingClientRect(); return { top: c.top, gap: o.top - c.bottom, vh: innerHeight }; }); ok(g.top >= 4 && g.gap >= 0, v.join('x') + ' 橫放：錯誤卡在畫面內、不壓到球', g); await shot(p, 'land-' + v[0]); await end(p); }
});
await T('設定頁截圖', async () => {
  for (const w of [390, 820]) { const p = await open('/app.html?page=settings', { w, dark: w === 820, stt: 1, tts: 1, ls: [ON({ hold: 1 }), DEV] }); await until(p, () => /英文的聲音/.test((document.querySelector('#set-voice') || document.head).textContent)); await p.evaluate(() => document.querySelector('#set-voice').scrollIntoView()); const o = await p.evaluate(() => { const s = document.querySelector('#set-voice').getBoundingClientRect(); return [...document.querySelectorAll('#set-voice *')].filter(e => e.getBoundingClientRect().right > s.right + 1).length + (document.documentElement.scrollWidth > innerWidth ? 100 : 0); }); ok(o === 0, w + '：設定沒有超出畫面', o); if (process.env.SHOTS) await (await p.$('#set-voice')).screenshot({ path: process.env.SHOTS + '/settings-' + w + '.png' });
    if (w === 390) { await p.click('#set-voice .vs-seg button:first-child'); await until(p, () => document.querySelector('#set-voice .vs-seg button:first-child').getAttribute('aria-checked') === 'true'); ok(await p.evaluate(() => JSON.parse(localStorage.getItem('sekai-say')).src === 'google' && /Google/.test(document.querySelector('#set-voice').textContent)), '可以選自然語音，說明會送到 Google'); }
    await end(p); }
});
await T('雲端辨識', async () => {
  let p = await open('/app.html', { stt: 1, ls: [ON({ ok: 1 }), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); await p.waitForSelector('.vq'); ok(/Cloudflare/.test(await p.textContent('.vq')) && await p.evaluate(() => window.__v.gum === 0), '後來才啟用雲端辨識：先重新說明，同意前不錄音'); await p.click('.vq .pri'); ok(await until(p, () => window.__v.gum === 1), '同意後才錄音'); await end(p);
  p = await open('/app.html', { stt: 1, ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); ok(await until(p, () => window.__v.gum === 1) && await st(p, 'listen'), '開始錄音'); await sr(p); await say(p, '這七活動', false); ok(await until(p, () => { const e = document.querySelector('.vo-card p'); return !!e && e.textContent === '這七活動'; }), '電腦同時有即時文字'); await wait(1500);
  ok(await p.evaluate(() => { const c = [...document.querySelectorAll('.vo-at *,.vo-at')].some(e => /scale|--/.test(e.getAttribute('style') || '')); return c; }), '球跟著音量動'); if ((await state(p)).s === 'listen') await p.click('.vo-at [data-s]'); ok(await until(p, () => (window.__sent || []).join() === '這期活動什麼時候結束', null, 15000), '以雲端的結果為準', await p.evaluate(() => window.__sent));
  const u = p.net.filter(x => x.k === 'POST /hi/stt'); ok(u.length === 1 && /^audio\//.test(u[0].type) && u[0].n > 1000 && /lang=zh-TW/.test(u[0].q), '只送一次錄音', u); ok(await p.evaluate(() => window.__v.stream.getTracks().every(t => t.readyState === 'ended')), '麥克風關掉了'); await end(p);
  p = await open('/app.html', { stt: 1, deny: 1, ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); ok(await st(p, 'error') && (await state(p)).h === '沒有麥克風權限', '拒絕麥克風', await state(p)); await end(p);
  p = await open('/app.html', { stt: 1, sttBad: 1, sr: 0, tone: 1, ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); await st(p, 'listen'); ok(await until(p, () => window.__v.stream && window.__v.stream.getTracks().every(t => t.readyState === 'ended'), null, 6000) && p.net.filter(x => x.k === 'POST /hi/stt').length <= 1, '說完自動停、自動送'); ok(await st(p, 'error') && /用完了/.test((await state(p)).h), '額度用完', await state(p)); await end(p);
});
await T('自然語音', async () => {
  for (const ttsBad of [0, 1]) {
    const p = await open('/app.html', { tts: 1, ttsBad, ls: [ON(), 'sekai-say:{"src":"google"}'] }); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); await sr(p); await say(p, '這期活動什麼時候結束'); ok(await st(p, 'speak', 15000), ttsBad ? '額度用完：改用裝置語音接著唸' : '播後端給的聲音');
    ok(await until(p, () => !!document.querySelector('.vo-acts button') && !document.querySelector('.vo-card').hidden, null, 15000), '唸完'); const n = p.net.filter(x => /\/say$/.test(x.k)), said = await p.evaluate(() => window.__v.said.length);
    if (ttsBad) ok(said >= 2 && /用完了/.test(await p.textContent('.vo-card')), '每句都有唸，並簡短說明', [said, await p.textContent('.vo-card')]); else ok(said === 0 && n.length >= 2 && new Set(n.map(x => x.body.i)).size === n.length && n.every(x => x.body.msg && x.body.text === undefined && !/活動/.test(JSON.stringify(x.body))), '每句要一次，只送代號不送文字', n);
    await end(p);
  }
});
await T('兩個分頁', async () => {
  const a = await open('/app.html', { ls: [ON(), DEV] }); await a.waitForSelector('.vo-pin [data-s]'); const b = await open('/app.html', { ctx0: a.context() }); await b.waitForSelector('.vo-pin [data-s]');
  await a.evaluate(() => document.querySelector('.vo-pin [data-s]').click()); await sr(a); await b.evaluate(() => document.querySelector('.vo-pin [data-s]').click()); ok(await sr(b) && await st(a, 'error') && /另一個分頁/.test((await state(a)).h), '後開的在聽，前一個停下並說明', await state(a)); ok(await a.evaluate(() => window.__v.sr.every(x => !x.on)), '只有一個在收音'); await end(a);
});
await T('減少動態與語言', async () => {
  let p = await open('/app.html', { rm: 1, dark: 1, w: 820, ls: [ON(), DEV] }); await p.waitForSelector('.vo-pin [data-s]'); await shot(p, 'pin-820-dark'); await orb(p); await sr(p); await st(p, 'listen'); await wait(300);
  ok(await p.evaluate(() => { const e = [...document.querySelectorAll('body>[data-s]')].pop(); return e.getAttribute('data-s') === 'listen' && getComputedStyle(e).opacity > 0 && ![e, document.querySelector('.vo-at')].some(x => x.getAnimations({ subtree: true }).some(a => a.playState === 'running' && a.effect.getComputedTiming().iterations === Infinity)); }), '減少動態：亮邊是靜止的'); await shot(p, 'listen-820-dark'); await end(p);
  for (const l of ['en', 'ja', 'zh-CN']) { p = await open('/app.html', { w: 820, ls: [ON(), DEV, 'sekai-lang:' + l, 'sekai-ui-lang:' + l] }); await p.evaluate(x => window.__app.setState({ lang: x }), l); await p.waitForSelector('.vo-pin [data-s]'); await orb(p); await sr(p); const t = { en: 'en-US', ja: 'ja-JP', 'zh-CN': 'zh-CN' }[l]; await shot(p, 'lang-' + l); ok(await p.evaluate(() => window.__v.sr.filter(x => x.on).pop().lang) === t && (l === 'zh-CN' || !/聆聽中/.test((await state(p)).h)), l + '：辨識語言與介面', await state(p)); await end(p); }
});
await T('聊天頁', async () => {
  for (const w of [390, 1440]) {
    const p = await open('/prosekai#c=00000000-0000-4000-8000-000000000001', { w, slow: 700, ls: [DEV] }); await p.waitForSelector('#mic'); await until(p, () => document.querySelectorAll('[aria-label="唸出來"]').length === 1);
    const g = await p.evaluate(() => { const m = document.querySelector('#mic').getBoundingClientRect(), s = document.querySelector('#sw').getBoundingClientRect(); return { m: [m.width, m.height], gap: s.left - m.right, over: document.documentElement.scrollWidth - innerWidth, inside: m.left >= 0 && s.right <= innerWidth }; }); ok(g.m[0] >= 44 && g.m[1] >= 44 && g.gap >= 0 && g.over <= 0 && g.inside, w + '：麥克風鈕的大小與位置', g); await shot(p, 'chat-' + w);
    await p.click('[aria-label="唸出來"]'); ok(await until(p, () => window.__v.said.length >= 1 && !!document.querySelector('.vm:not([hidden])') && !!document.querySelector('.vb-on')), w + '：唸出來'); await shot(p, 'chat-say-' + w); await p.click('.vb-on'); await wait(900); ok(await p.evaluate(() => window.__v.said.length === 1 && document.querySelector('.vm').hidden), w + '：再按一次就停', await p.evaluate(() => window.__v.said));
    await p.click('#mic'); await p.waitForSelector('.vq'); ok(/先填進輸入框/.test(await p.textContent('.vq')), '第一次先說明'); ok(/瀏覽器廠商/.test(await p.textContent('.vq')), '說明聲音會經過瀏覽器廠商'); await p.click('.vq .pri'); await sr(p); await shot(p, 'chat-mic-' + w); await say(p, '加成怎麼算'); ok(await until(p, () => document.querySelector('#text').value === '加成怎麼算') && !(await p.evaluate(() => (window.__sent || []).length)), w + '：文字填進輸入框，不會自己送');
    await p.evaluate(() => { localStorage.setItem('sekai-say', JSON.stringify({ src: 'device', auto: 1 })); window.__v.said.length = 0; }); await p.click('#sw'); await until(p, () => window.__v.said.length >= 2); const sd = await p.evaluate(() => window.__v.said); ok(sd.length >= 2 && sd.length === new Set(sd).size, w + '：自動唸', sd);
    ok(!p.errs.length, '沒有 JS 錯誤', p.errs); await p.context().close();
  }
});
await browser.close(); srv.close();
console.log(bad ? `\n${bad} 項失敗` : '\n全部通過'); process.exit(bad ? 1 : 0);
