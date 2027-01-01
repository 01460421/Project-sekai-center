// 自備 API 金鑰在聊天頁的整套流程：前端是真的 hi.html，後端是真的 worker/src/hi.js（假 D1／DO／Claude），供應商是假的，金鑰是假的，不連外。
// 用法：node tests/hikeys-page.mjs（自己開伺服器。CHROME＝瀏覽器路徑，SHOTS＝截圖資料夾，ONLY＝只跑名稱含這個字的，BUILT=1＝清除資料那項改測壓縮檔）
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extname } from 'node:path';
import { handleHi, _resetHi } from '../worker/src/hi.js';
import { fakeD1, fakeDO, fakeTracker, fakeClaude } from '../worker/test/hi-fake.mjs';
import { _resetWho } from '../worker/src/hi-who.js';
import { _resetData } from '../worker/src/hi-data.js';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const ROOT = fileURLToPath(new URL('..', import.meta.url));
let bad = 0; const ok = (c, m, more) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m + (c || more === undefined ? '' : '\n     ' + JSON.stringify(more).slice(0, 700))); };

/* ---------- 後端 ---------- */
const KEY = 'sk-proj-FAKEzq7Wm3Xt9NOTREALvK5pQr8Ld2', G = 'https://games.project-sekai-center.com', BOB = { id: 'bob', name: 'Bob', google_sub: 'G', is_admin: 0, status: 'approved' };
let env, sq, claude, out, mode, old;
console.error = () => {};
function reset() {
  _resetHi(); _resetWho(); _resetData(); const d = fakeD1(); sq = d.sq; claude = fakeClaude(); claude.script = () => ({ blocks: [{ text: '本站的回答' }] }); out = []; mode = ''; old = '';
  env = { DB: d.db, ANTHROPIC_API_KEY: 'k-site', SITE_BASE: 'https://project-sekai-center.com', TRACKER: fakeTracker(), HI_ACCESS: 'open', SESSION_SECRET: 's'.repeat(40) }; env.HI_CHAT = fakeDO(env);
}
const FAIL = { bad_key: [401, 'invalid_api_key'], no_credit: [429, 'insufficient_quota'], region: [403, 'unsupported_country_region_territory'], busy: [503, 'overloaded'] };
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url)); if (u.hostname !== 'api.openai.com') return claude.fetch(url, init);
  const body = init.body ? JSON.parse(new TextDecoder().decode(init.body)) : null; if (!body) return new Response('{}');
  const s = JSON.stringify(body.input), last = JSON.stringify(body.input[body.input.length - 1]); out.push({ pics: s.split('"input_image"').length - 1, lastPics: last.split('"input_image"').length - 1, file: s.includes('FILE-BODY') });
  if (FAIL[mode]) return new Response(JSON.stringify({ error: { code: FAIL[mode][1], message: 'x' } }), { status: FAIL[mode][0] });
  const e = [{ type: 'response.output_text.delta', output_index: 0, delta: '供應商的回答' }, { type: 'response.completed', response: { usage: { input_tokens: 1000, output_tokens: 100 } } }];
  return new Response(e.map(x => 'data: ' + JSON.stringify(x) + '\n\n').join(''), { headers: { 'content-type': 'text/event-stream' } });
};
/* old：'1'＝舊後端（不認得 byok、沒有測試連線的路由、/hi/me 沒有旗標）；'late'＝開著頁面時退版（旗標還是新的） */
async function backend(q, origin) {
  const u = new URL(q.url()), h = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,x-file-name', 'access-control-allow-methods': '*' };
  if (q.method() === 'OPTIONS') return { status: 204, headers: h };
  if (!u.pathname.startsWith('/hi/')) return { status: 200, headers: h, contentType: 'application/json', body: '{}' };
  if (old && u.pathname === '/hi/byok/test') return { status: 404, headers: h, contentType: 'application/json', body: '{"error":"not_found","message":"沒有這個功能。"}' };
  let body = q.postDataBuffer(); if (old && body && /\/(send|retry)$/.test(u.pathname)) { const b = JSON.parse(body); delete b.byok; delete b.attach; body = JSON.stringify(b); }
  try { sq.exec('UPDATE hi_usage SET t0 = 0'); } catch (e) {}   // 不擋每分鐘次數；第一個請求時還沒有表
  const r = await handleHi(new Request(u, { method: q.method(), headers: { Origin: env.SITE_BASE, 'cf-connecting-ip': '203.0.113.9', 'content-type': q.headers()['content-type'] || '', ...(q.headers()['x-file-name'] ? { 'x-file-name': q.headers()['x-file-name'] } : {}) }, body: q.method() === 'GET' ? undefined : body || undefined }), env, u, async () => BOB);
  let t = await r.text(); if (old === '1' && u.pathname === '/hi/me') { const m = JSON.parse(t); delete m.byok; t = JSON.stringify(m); }
  return { status: r.status, headers: h, contentType: r.headers.get('content-type') || 'application/json', body: t };
}

/* ---------- 頁面 ---------- */
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]); let f = ROOT + (p === '/prosekai' ? 'hi.html' : p.slice(1));
  if (!existsSync(f) || statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  let b = readFileSync(f); if (p === '/js/app.min.js') b = String(process.env.BUILT ? b : readFileSync(ROOT + 'js/app.js')).replace(/componentDidUpdate\(\)\s*\{/, '$&window.__app=this;');
  r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); r.end(b);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + srv.address().port, launch = { headless: true, args: ['--no-sandbox'] }; if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const browser = await pw.chromium.launch(launch), saved = (on = 'openai', keys = { openai: { k: KEY, m: {} } }) => JSON.stringify({ on, keys });
async function open(byok, o = {}) {
  const c = await browser.newContext({ viewport: o.wide ? { width: 1280, height: 860 } : { width: 390, height: 844 }, locale: 'zh-TW', reducedMotion: 'reduce', serviceWorkers: 'block' });
  await c.addInitScript(v => { try { if (!sessionStorage.getItem('t-init')) { sessionStorage.setItem('t-init', '1'); if (v) localStorage.setItem('hi-byok', v); ['sekai-guide-hide', 'sekai-hp-tip', 'sekai-lang-hint', 'sekai-survey-later'].forEach(k => localStorage.setItem(k, '1')); localStorage.setItem('sekai-intro', 'off'); } } catch (e) {} }, byok || '');
  await c.route(u => u.origin !== BASE, async r => { if (new URL(r.request().url()).origin !== G) return r.abort(); try { await r.fulfill(await backend(r.request(), BASE)); } catch (e) { if (process.env.DEBUG) console.log('   後端', e); await r.abort().catch(() => {}); } });
  const p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(String(e))); if (process.env.DEBUG) p.on('console', m => console.log('   >', m.text().slice(0, 300))); await p.goto(BASE + (o.path || '/prosekai'), { waitUntil: 'domcontentloaded' });
  if (!o.path) await ready(p); return p;
}
const ready = async p => { await p.waitForFunction(() => document.getElementById('name').textContent === 'Bob', null, { timeout: 15000 }); await p.waitForTimeout(300); };
const idle = p => p.waitForFunction(() => !document.querySelector('[aria-busy=true]') && !document.querySelector('#send[aria-label="停止"]'), null, { timeout: 15000 }).then(() => p.waitForTimeout(250));
const ask = async (p, t) => { await p.fill('#text', t); await p.click('#send'); await p.waitForTimeout(150); await idle(p); };
const last = p => p.evaluate(() => { const l = document.getElementById('msgs').children, e = l[l.length - 1]; return e ? { text: e.innerText, btn: [...e.querySelectorAll('.note button')].map(b => b.textContent) } : { text: '', btn: [] }; });
const warnT = p => p.evaluate(() => (document.getElementById('warn').hidden ? '' : document.getElementById('warn').innerText.replace(/\n+/g, '|')));
const sheet = p => p.waitForSelector('.hk-sheet', { timeout: 8000 }), site = () => claude.calls.length;
const shot = async (p, n) => { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const FILES = [{ name: 'p.png', mimeType: 'image/png', buffer: PNG }, { name: 't.txt', mimeType: 'text/plain', buffer: Buffer.from('FILE-BODY') }];
const T = async (name, f) => { if (process.env.ONLY && name.indexOf(process.env.ONLY) < 0) return; console.log('— ' + name); reset(); let p = null; try { await f((...a) => open(...a).then(x => (p = x))); } catch (e) { ok(false, name + ' 沒有跑完', String(e && e.stack || e)); } if (p) { ok(!p.errs.length, '沒有 JS 錯誤', p.errs); await p.context().close(); } };

await T('附圖後重做與重試', async go => {
  const p = await go(saved()); await p.setInputFiles('#file', FILES); await p.waitForFunction(() => document.querySelectorAll('#up .fc').length === 2 && !document.querySelector('#up [aria-busy]')); await ask(p, '看附檔');
  ok(out.length === 1 && out[0].pics === 1 && out[0].file, '第一次有圖與文字檔', out);
  await p.click('#msgs [aria-label="重做"]'); await p.waitForTimeout(150); await idle(p); ok(out.length === 2 && out[1].lastPics === 1 && out[1].file, '答完後重做仍帶圖', out);
  mode = 'bad_key'; await p.setInputFiles('#file', FILES); await p.waitForTimeout(400); await ask(p, '會失敗'); const n = out.length; mode = '';
  await p.click('#msgs .note button:has-text("重試")'); await p.waitForTimeout(150); await idle(p); ok(out.length === n + 1 && out[n].lastPics === 1 && /供應商的回答/.test((await last(p)).text), '失敗後重試仍帶圖', out);
  await p.reload(); await ready(p); await p.waitForSelector('#msgs [aria-label="重做"]'); ok(await p.evaluate(() => /p\.png/.test(document.getElementById('msgs').innerText)), '重新整理後還看得到附過哪些檔');
  await p.click('#msgs [aria-label="重做"] >> nth=-1'); await p.waitForTimeout(500); ok(out.length === n + 1 && /請重新附加/.test(await warnT(p)) && await p.inputValue('#text') === '會失敗', '重新整理後重做：不默默少一張圖，請使用者重新附加', [out.length, await warnT(p)]); await shot(p, 'redo-lost'); ok(site() === 0, '站方金鑰沒有被用到');
});

await T('失敗的處理按鈕', async go => {
  const p = await go(saved());
  for (const [m, b] of [['bad_key', '檢查金鑰'], ['no_credit', '檢查金鑰'], ['region', '選其他供應商'], ['busy', '']]) {
    mode = m; await ask(p, '測 ' + m); const x = await last(p); ok(x.btn.join() === (b ? b + ',重試' : '重試'), m + '：' + (b || '只有重試'), x); ok(!/US\$|這次不能用/.test(x.text), m + '：不顯示花費與不能用的功能', x.text); await shot(p, 'err-' + m);
    if (m === 'bad_key') { await p.click('#msgs .note button:has-text("檢查金鑰")'); await sheet(p); ok(/GPT|OpenAI/.test(await p.innerText('.hk-sheet h2')) && !!(await p.$('.hk-k')), '檢查金鑰：直接開那一家', await p.innerText('.hk-sheet h2')); await p.click('.hk-go'); }
    if (m === 'region') {
      await p.reload(); await ready(p); await p.waitForSelector('#msgs .note'); await p.waitForTimeout(400); const y = await last(p); ok(y.btn[0] === b && !/US\$/.test(y.text), '重新整理後按鈕還在', y);
      await p.click('#msgs .note button:has-text("選其他供應商") >> nth=-1'); await sheet(p); ok(!!(await p.$('[role=radiogroup]')), '選其他供應商：開清單'); await p.click('.hk-go');
    }
  }
  mode = ''; await ask(p, '好了'); ok(/US\$/.test((await last(p)).text) && site() === 0, '成功的回答照常顯示估算花費', await last(p));
});

await T('不能附的檔', async go => {
  const p = await go(saved()); await p.setInputFiles('#file', [{ name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }]); await p.waitForSelector('#up .fc.bad');
  const x = await p.evaluate(() => { const s = document.querySelector('#up .fc.bad small'), r = s.getBoundingClientRect(), u = document.getElementById('up').getBoundingClientRect(); return { t: s.textContent, cut: s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1 || r.bottom > u.bottom, say: document.getElementById('say').textContent }; }); await shot(p, 'pdf');
  ok(/只能附圖片與文字檔/.test(x.t) && !x.cut, '390 寬：原因整句看得到', x);
});

await T('後端還是舊版', async go => {
  old = '1'; const p = await go(saved()); await p.fill('#text', '你好'); await p.click('#send'); await p.waitForTimeout(700);
  ok(/暫時不能用自己的金鑰/.test(await warnT(p)) && await p.inputValue('#text') === '你好' && site() === 0 && sq.prepare('SELECT COUNT(*) AS n FROM hi_chats').get().n === 0, '不送、不建對話、站方金鑰 0 次', [await warnT(p), site()]); await shot(p, 'old');
  await p.click('#menu'); await p.waitForTimeout(350); await p.click('#own'); await sheet(p); await p.click('.hk-add'); await p.click('.hk-p[data-id=mistral]'); await p.fill('#hk-k', 'FAKE-mistral-not-real-0123456789'); await p.click('.hk-go'); await p.waitForFunction(() => document.querySelector('.hk-err').textContent);
  ok(/暫時不能用/.test(await p.innerText('.hk-err')) && !/先存起來/.test(await p.innerText('.hk-sheet')), '測試連線：不給「先存起來」', await p.innerText('.hk-sheet')); await p.keyboard.press('Escape');
  await p.click('#warn .btn'); await p.waitForTimeout(200); await p.click('#send'); await p.waitForTimeout(150); await idle(p); ok(site() === 1 && /本站的回答/.test((await last(p)).text), '使用者自己按「改用本站額度」之後才用站方金鑰', await last(p));
  await p.evaluate(() => localStorage.removeItem('hi-byok')); await p.reload(); await ready(p); await p.click('#menu'); await p.waitForTimeout(350); await p.click('#own'); await p.waitForTimeout(500); ok(/暫時不能用自己的金鑰/.test(await warnT(p)) && !(await p.$('.hk-sheet')), '還沒有金鑰的人：不開放設定', await warnT(p));
});
await T('後端更新好了、開著頁面時退版', async go => {
  old = '1'; const p = await go(saved()); old = ''; await ask(p, '剛更新好'); ok(out.length === 1 && site() === 0, '再問一次 /hi/me，後端好了就直接能用', [out.length, await warnT(p)]);
  old = 'late'; await ask(p, '退版了'); ok(site() === 1 && /沒有用到你的金鑰/.test(await warnT(p)), '舊後端用了本站額度：要提醒', [site(), await warnT(p)]);
});

for (const [n, v] of [['清單上沒有的供應商', saved('oldco', { oldco: { k: 'OLDCO-FAKE-0123456789', m: {} } })], ['選著但沒有金鑰', saved('openai', {})], ['金鑰型別壞掉', saved('openai', { openai: { k: 5 } })], ['整段壞掉', '{"on":"openai","keys":{']]) await T('金鑰讀不出來：' + n, async go => {
  const p = await go(v); await p.waitForTimeout(300); await p.fill('#text', '你好'); await p.click('#send'); await p.waitForTimeout(600); ok(site() === 0 && out.length === 0 && /找不到你選的金鑰/.test(await warnT(p)) && /找不到金鑰/.test(await p.textContent('#use')), '擋下，沒有改用本站額度', [site(), await warnT(p), await p.textContent('#use')]);
  await p.click('#warn .btn'); await sheet(p); ok(/找不到你選的金鑰/.test(await p.innerText('.hk-sheet')) && !(await p.$('[aria-checked=true]')) && !!(await p.$('[role=radio][tabindex="0"]')), '面板說明原因，讓使用者自己選'); await shot(p, 'lost');
  await p.click('[role=radio]'); await p.click('.hk-go'); await p.click('#send'); await p.waitForTimeout(150); await idle(p); ok(site() === 1 && /本站的回答/.test((await last(p)).text), '選了本站額度之後照常', [site(), await warnT(p)]);
});

await T('換回本站額度時貼到金鑰', async go => {
  const p = await go(saved('')); await p.fill('#text', '我的金鑰 ' + KEY + ' 可以用嗎'); await p.click('#send'); await p.waitForTimeout(600);
  const dump = () => JSON.stringify(sq.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => sq.prepare(`SELECT * FROM "${t.name}"`).all()));
  ok(/有你的金鑰/.test(await warnT(p)) && site() === 0 && !/FAKEzq7/.test(dump()), '訊息：擋下，沒送出、D1 沒有', await warnT(p));
  await p.fill('#text', '前 ' + KEY.slice(0, 20) + ' 後 ' + KEY.slice(20)); await p.click('#send'); await p.waitForTimeout(400); ok(/有你的金鑰/.test(await warnT(p)) && site() === 0, '拆成兩段也擋');
  await p.setInputFiles('#file', [{ name: 'my.txt', mimeType: 'text/plain', buffer: Buffer.from('OPENAI_API_KEY=' + KEY) }]); await p.waitForSelector('#up .fc.bad'); ok(/有你的金鑰/.test(await p.innerText('#up')) && !/my\.txt/.test(dump()) && claude.calls.length === 0, '文字附檔：沒有上傳', await p.innerText('#up'));
  await p.click('#up .ib'); await ask(p, '一般的問題，OpenAI 的金鑰是不是 sk-proj- 開頭？'); ok(site() === 1, '一般訊息照常', await warnT(p));
});

await T('模型欄貼到金鑰', async go => {
  const p = await go(saved()); await p.click('#menu'); await p.waitForTimeout(350); await p.click('#own'); await sheet(p); await p.click('.hk-r .hk-ib');
  for (const v of [KEY.slice(0, 30), KEY.slice(12, 30), 'sk-ant-api03-Zq7Wm3Xt9']) { await p.fill('#hk-m2', v); ok(/不是金鑰/.test(await p.innerText('#hk-n2')), '擋下：' + v.slice(0, 7) + '…', await p.innerText('#hk-n2')); }
  ok(await p.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('hi-byok')).keys.openai.m)) === '{}', '沒有存起來'); await p.fill('#hk-m2', 'gpt-custom-1'); ok(/要支援工具/.test(await p.innerText('#hk-n2')), '一般名稱照常');
});

await T('主站清除本機資料', async go => {
  const p = await go(saved(), { path: '/app.html?page=settings', wide: true }); await p.waitForFunction(() => window.__app && window.__app.state.page, null, { timeout: 30000 }); await p.evaluate(v => sessionStorage.setItem('hi-byok', v), saved());
  p.on('dialog', d => d.accept()); await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded' }), p.evaluate(() => { window.__app.renderVals().onClearLocal(); })]); await p.waitForTimeout(500);
  const s = await p.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }])); ok(!/hi-byok|FAKEzq7/.test(s), 'localStorage、sessionStorage、復原留底都沒有金鑰', s.slice(0, 300));
});

await browser.close(); srv.close(); console.log(bad ? bad + ' 項不過' : 'hikeys-page OK'); process.exit(bad ? 1 : 0);
