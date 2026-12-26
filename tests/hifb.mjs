// 聊天頁的「給站長」、頁面工具與小窗模式（js/hifb.js、js/hipage.js、js/hi.js）。後端全部是假的，不花額度。
// 本機：python3 -m http.server 8765 之後 node tests/hifb.mjs（需要 playwright 與 Chromium）。SHOT=資料夾 會另存截圖。
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { try { pw = require('playwright-core'); } catch (x) { pw = require('/opt/node22/lib/node_modules/playwright'); } }
const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:8765', G = 'https://games.project-sekai-center.com', SHOT = process.env.SHOT;
const b = await pw.chromium.launch({ args: ['--no-sandbox'], ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
let fail = 0; const ok = (n, v, x) => { console.log((v ? 'ok   ' : 'FAIL ') + n + (v || x === undefined ? '' : ' → ' + JSON.stringify(x).slice(0, 700))); if (!v) fail++; };
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise(r => setTimeout(r, 50)); } return false; };
const ev = l => l.map(([n, d]) => `event: ${n}\ndata: ${JSON.stringify(d)}\n\n`).join('');

async function open(size, path, S) {   // S：這一頁的假後端狀態
  Object.assign(S, { log: [], results: [], threads: S.threads || [], user: S.user !== false });
  const c = await b.newContext({ viewport: size, serviceWorkers: 'block' }), p = await c.newPage(); S.errs = []; p.on('pageerror', e => S.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && /Content Security|TypeError/.test(m.text())) S.errs.push(m.text()); });
  await c.route(G + '/**', async r => {
    const q = r.request(), u = new URL(q.url()), body = q.postData() && /json/.test(q.headers()['content-type'] || '') ? JSON.parse(q.postData()) : null, k = q.method() + ' ' + u.pathname; S.log.push([k, body, u.search]);
    const H = { 'access-control-allow-origin': ORIGIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': '*' }, J = (o, status = 200) => r.fulfill({ status, headers: H, contentType: 'application/json', body: JSON.stringify(o) }), E = l => r.fulfill({ headers: H, contentType: 'text/event-stream', body: ev(l) });
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    if (k === 'GET /hi/me') return J(S.user ? { kind: 'user', name: '小明', left_pct: S.block ? 0 : 80, max_text: 100000, upload: true, default_grade: 2, block: S.block, block_reset: S.block && Date.now() + 864e5 } : { kind: 'guest', left_pct: 80, max_text: 8000, upload: false, default_grade: 1 });
    if (k === 'GET /hi/chars') return J({ chars: {} });
    if (k === 'GET /hi/chats') return J({ chats: [{ id: 'old', title: '舊對話', updated_at: Date.now(), busy: false, char: 'miku', grade: 2 }] });
    if (k === 'GET /hi/chats/old') return J({ id: 'old', title: '舊對話', busy: false, char: 'miku', grade: 2, msgs: [{ id: 'u', role: 'user', at: 1, parts: [{ t: 'text', text: '舊問題' }], files: [], state: 'done' }, { id: 'a', role: 'assistant', at: 2, parts: [{ t: 'step', i: 's1', k: 'site', label: '操作頁面', done: true }, { t: 'text', text: '舊回答' }], files: [], sources: [], state: 'done', grade: 2 }] });
    if (k === 'POST /hi/chats') return J({ id: 'new', char: 'miku', grade: 2 });
    if (/\/send$/.test(k)) return E([['start', { msg_id: 'm1' }], ...(S.calls || []).map(x => ['call', x]), ...(S.calls ? [] : [['text', { d: '好' }], ['done', { id: 'm1', role: 'assistant', parts: [{ t: 'text', text: '好' }], files: [], sources: [], state: 'done' }]])]);
    if (/\/result$/.test(k)) { S.results.push(Object.assign({}, body, { out: JSON.parse(body.output) })); return J({ ok: true }); }
    if (/\/stream$/.test(k)) return S.results.length >= (S.calls || []).length ? E([['start', { msg_id: 'm1' }], ['done', { id: 'm1', role: 'assistant', parts: [{ t: 'text', text: '做完了' }], files: [], sources: [], state: 'done' }]]) : E([['start', { msg_id: 'm1' }], ...S.calls.map(x => ['call', x])]);
    if (k === 'GET /api/qa') return J(S.user ? { threads: S.threads, can_post: true, is_admin: false } : { threads: [], can_post: false });
    if (k === 'POST /api/qa') { if (!S.user) return J({ error: 'not_signed_in', message: '請先登入' }, 401); if (S.cool) return J({ error: 'cooldown', message: '發文間隔至少 60 秒' }, 429); S.threads = [{ id: 't9', title: body.title, body: body.body, mine: true, created_at: 1766700000, reply_count: 0 }].concat(S.threads); return J({ ok: true, id: 't9' }); }
    const m = /^(GET|POST) \/api\/qa\/(\w+)(\/reply)?$/.exec(k); if (m) { const t = S.threads.find(x => x.id === m[2]); if (m[3]) t.reply_count++; return J(m[3] ? { ok: true } : { thread: t, can_post: true, posts: t.reply_count ? [{ id: 'p1', body: '<b>收到</b>', author_admin: true, author: 'omega', created_at: 1766700100 }] : [] }); }
    return J({ error: 'x' }, 404);
  });
  await p.goto(ORIGIN + path); return { c, p };
}
const T1 = () => ({ id: 't1', title: '【問題回報】先前那則', body: '先前的內容', mine: true, created_at: 1766600000, last_reply_at: 1766700100, reply_count: 1 }), hi = S => S.log.filter(x => / \/hi\/(?!me|chars|chats$)/.test(x[0]) || /^POST \/hi/.test(x[0]));
const act = { id: 'c1', name: 'page_act', input: { steps: [{ do: 'click', id: 'e1' }] } }, fbc = { id: 'c2', name: 'open_feedback', input: { category: 'bug', text: 'AI 寫的草稿' } };
const ask = async (f, t) => { await f.fill('#text', t); await f.click('#send'); };
const shot = (p, n) => SHOT && p.screenshot({ path: SHOT + '/' + n + '.png' });

/* ---------- 全頁 ---------- */
{
  const S = { threads: [T1()] }, { c, p } = await open({ width: 1200, height: 800 }, '/hi.html', S);
  await p.waitForSelector('.news', { timeout: 10000 }).catch(() => {}); ok('全頁：有新回覆時入口有紅點', await p.evaluate(() => document.documentElement.classList.contains('news') && /有新回覆/.test(document.getElementById('fbB').getAttribute('aria-label'))));
  await shot(p, 'full-home'); await p.click('#fbS'); await p.waitForSelector('.fb textarea'); await p.waitForSelector('.fb-t');
  ok('寫明不使用 AI 額度', /不使用 AI 額度/.test(await p.innerText('.fb')));
  await p.fill('.fb textarea', '班表頁打不開'); await p.click('.fb .pri'); ok('沒選分類會提醒', /分類/.test(await p.innerText('.fb-e')));
  await p.reload(); await p.waitForSelector('#fbS'); await p.click('#fbS'); await p.waitForSelector('.fb textarea'); ok('重新整理後草稿還在', await p.inputValue('.fb textarea') === '班表頁打不開');
  await p.click('.fb-c button:nth-child(2)'); S.cool = true; await p.click('.fb .pri'); await until(async () => /60 秒/.test(await p.innerText('.fb-e'))); ok('太快：說明間隔，字留著', /60 秒/.test(await p.innerText('.fb-e')) && await p.inputValue('.fb textarea') === '班表頁打不開');
  await shot(p, 'full-fb'); S.cool = false; await p.click('.fb .pri'); await p.waitForSelector('.fb-p'); const post = S.log.filter(x => x[0] === 'POST /api/qa').pop()[1];
  ok('送出的格式跟原本的小幫手一樣', post.kind === 'support' && post.title === '【問題回報】班表頁打不開' && /^班表頁打不開\n\n——\n來自：PRO SEK"AI" · 電腦 · /.test(post.body), post);
  ok('送出成功才清草稿', !JSON.parse(await p.evaluate(() => sessionStorage.getItem('hi-fb')) || '{}').text);
  await p.click('.fb-h .ib'); await p.waitForSelector('.fb-t'); await p.click('.fb-t:last-child'); await until(async () => /收到/.test(await p.innerText('.fb')));
  ok('看回覆：內容當純文字；看過紅點就消失', /<b>收到<\/b>/.test(await p.innerText('.fb')) && await p.evaluate(() => JSON.parse(localStorage.getItem('sekai-hp-seen')).t1 === 1 && !document.documentElement.classList.contains('news')));
  await p.fill('.fb textarea', '謝謝'); await p.click('.fb .pri'); await until(() => S.log.some(x => x[0] === 'POST /api/qa/t1/reply')); ok('回覆送得出去', S.log.find(x => x[0] === 'POST /api/qa/t1/reply')[1].body === '謝謝');
  ok('整個過程沒有任何送到 AI 的請求', !hi(S).length, hi(S)); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); ok('Esc 先回列表再關', !await p.$('.fb'));

  await p.click('.row .go'); await until(async () => /舊回答/.test(await p.innerText('#msgs'))); ok('舊對話照常打開', /舊問題/.test(await p.innerText('#msgs')));
  S.calls = [act, fbc]; await ask(p, '幫我按'); await until(() => S.results.length > 1); const r1 = S.results.find(x => x.id === 'c1'), r2 = S.results.find(x => x.id === 'c2');
  ok('全頁叫 page_act：得到說明，不執行', r1 && r1.is_error && r1.out.code === 'not_dock' && /小窗/.test(r1.out.error), r1);
  ok('AI 打開表單：放了草稿、沒有替使用者送出', r2 && r2.out.opened && !r2.is_error && await p.inputValue('.fb textarea') === 'AI 寫的草稿' && S.log.filter(x => x[0] === 'POST /api/qa').length === 2, [r2, S.log.filter(x => x[0] === 'POST /api/qa').length]);
  await until(() => S.log.some(x => /stream$/.test(x[0]))); const sent = S.log.find(x => /send$/.test(x[0]))[1], st = S.log.find(x => /stream$/.test(x[0])); ok('送出時帶分頁代號，全頁不帶頁面；接續也帶', /^[0-9a-f]{32}$/.test(sent.tab) && !sent.page && st && st[2] === '?tab=' + sent.tab, [sent, st]);
  await until(async () => /做完了/.test(await p.innerText('#msgs'))); await p.fill('.fb textarea', '我自己打的'); S.results = []; S.calls = [Object.assign({}, fbc, { id: 'c3' })]; await p.keyboard.press('Escape'); await ask(p, '回報'); await until(() => S.results.length);
  ok('使用者已經在寫：不覆蓋', S.results[0].out.kept && await p.inputValue('.fb textarea') === '我自己打的', S.results[0]); ok('沒有程式錯誤', !S.errs.length, S.errs); await c.close();
}
{
  const S = { user: false }, { c, p } = await open({ width: 360, height: 740 }, '/hi.html', S); await p.waitForSelector('#eg button'); await shot(p, 'phone-home');
  ok('手機 360：標頭放得下、不重疊', await p.evaluate(() => { const l = [].slice.call(document.querySelector('header').children).filter(e => e.offsetWidth > 1 && !e.classList.contains('sr')).map(e => (e.firstElementChild || e).closest('#pick') ? e.lastElementChild.getBoundingClientRect() : e.getBoundingClientRect()); return l.every((r, i) => r.right <= innerWidth && (!i || r.left >= l[i - 1].right - 1)); }));
  await p.click('#fbB'); await p.fill('.fb textarea', '還沒登入先寫'); await until(async () => /用 Discord 登入/.test(await p.innerText('.fb'))); ok('沒登入：給登入鈕，沒有送出鈕', /用 Discord 登入/.test(await p.innerText('.fb')) && !/^送出$/m.test(await p.innerText('.fb'))); await shot(p, 'phone-fb');
  await c.route(G + '/auth/**', r => r.fulfill({ contentType: 'text/html', body: 'login' })); await p.click('.fb .pri'); await p.waitForURL(/auth\/discord/); ok('導去登入，回來的網址對', /\?r=%2Fhi\.html/.test(p.url()), p.url());
  S.user = true; await p.goto(ORIGIN + '/hi.html'); await p.waitForSelector('.fb textarea'); ok('登入回來：表單自己打開，字還在', await p.inputValue('.fb textarea') === '還沒登入先寫'); await c.close();
}

/* ---------- 小窗：母頁用假的，只看協定 ---------- */
{
  const S = { threads: [T1()] }, c0 = await open({ width: 420, height: 720 }, '/robots.txt', S), { c, p } = c0;
  await c.route('**/mother.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name=viewport content="width=device-width"><body style="margin:0"><input id=out><iframe id=f style="border:0;width:100vw;height:calc(100vh - 30px)"></iframe>' }));
  await p.goto(ORIGIN + '/mother.html');
  await p.evaluate(() => { window.got = []; const f = document.getElementById('f'); window.tell = (type, d, hi) => f.contentWindow.postMessage(Object.assign({ hi: hi || 2, type }, d), location.origin);
    addEventListener('message', e => { if (e.data && e.data.hi === 2) { got.push(e.data); if (e.data.type === 'ready') { tell('env', window.E = { page: 'songs', name: '歌曲', srv: 'jp', theme: 'dark', lang: 'zh-TW', me: 1, unread: 2 }); tell('open', { view: 'chat', focus: 1 }); } } }); f.src = '/hi.html?dock=1'; });
  const f = await (await p.$('#f')).contentFrame(), got = t => p.evaluate(t => got.filter(x => x.type === t), t); await f.waitForSelector('#eg button');
  ok('小窗：先報到，套用母頁的深色與未讀', (await got('ready')).length === 1 && await f.evaluate(() => { const k = document.documentElement.classList; return k.contains('dk') && k.contains('theme-dark') && k.contains('news'); }));
  ok('一列標頭：沒有回本站鈕與第二個標題', await f.evaluate(() => ['.home', '.home2', '.pro'].every(q => !document.querySelector(q).offsetWidth) && ['fbB', 'big', 'x', 'menu'].every(q => document.getElementById(q).offsetWidth) && document.querySelector('header').scrollWidth <= innerWidth)); await shot(p, 'dock-home');
  await p.focus('#out'); await p.evaluate(() => tell('hide')); await f.evaluate(() => document.getElementById('new1').click); const n0 = await p.evaluate(() => history.length);
  S.calls = [act, { id: 'c5', name: 'page_read', input: {} }]; await p.evaluate(() => tell('open', { view: 'chat', focus: 1 })); await ask(f, '幫我按這頁'); await until(async () => (await got('run')).length > 1);
  const run = await got('run'), sent = S.log.find(x => /send$/.test(x[0]))[1]; ok('頁面工具轉給母頁', run[0].name === 'page_act' && run[0].input.steps[0].id === 'e1' && !S.results.length, run); ok('每則訊息帶目前頁面的代號與伺服器，不帶文字', JSON.stringify(sent.page) === '{"id":"songs","srv":"jp"}', sent);
  await p.evaluate(() => { tell('result', { id: 'c1', output: '{"x":1}' }, 1); document.getElementById('f').contentWindow.postMessage({ hi: 2, type: 'result', id: 'c9', output: '{}' }, location.origin); tell('result', { id: 'c1', output: '{"done":[]}', is_error: false }); tell('result', { id: 'c5', output: '{"error":"x","code":"forbidden_page"}', is_error: true }); }); await until(() => S.results.length > 1);
  ok('只收對的信封與編號，結果交回後端', S.results.length === 2 && S.results[0].out.done && S.results[1].is_error, S.results); await until(async () => /做完了/.test(await f.innerText('#msgs')));
  ok('換對話不增加歷史；記住目前的對話', await p.evaluate(() => history.length) === n0 && await f.evaluate(() => sessionStorage.getItem('hi-dock-c') === 'new' && location.hash === '#c=new')); await shot(p, 'dock-chat');
  await f.click('#menu'); await f.waitForSelector('.open aside .row'); await p.waitForTimeout(400); await shot(p, 'dock-list'); ok('清單是抽屜', await until(() => f.evaluate(() => document.getElementById('side').getBoundingClientRect().left === 0))); await f.press('body', 'Escape'); ok('Esc 先關清單，不關小窗', !(await got('esc')).length); await f.press('body', 'Escape'); await until(async () => (await got('esc')).length); ok('沒有東西開著才交給母頁', (await got('esc')).length === 1);
  await f.click('#big'); await f.click('#x'); await until(async () => (await got('close')).length); ok('放大帶著同一個對話；關閉交給母頁', (await got('expand'))[0].chat === 'new' && (await got('close')).length === 1);
  await p.evaluate(() => tell('ask', { text: '本期榜線' })); await until(async () => await f.inputValue('#text') === '本期榜線'); await p.evaluate(() => tell('ask', { text: '別的' })); await p.waitForTimeout(100); ok('母頁帶來的字當草稿、不自動送、不覆蓋已經打的', await f.inputValue('#text') === '本期榜線' && S.log.filter(x => /send$/.test(x[0])).length === 1);
  S.calls = [Object.assign({}, act, { id: 'c6' })]; S.results = []; await ask(f, '再按'); await until(async () => (await got('run')).some(x => x.id === 'c6')); await p.waitForTimeout(700); await f.click('#send'); await until(async () => (await got('cancel')).length); ok('按停止：通知母頁收掉確認卡', (await got('cancel'))[0].id === 'c6'); await p.evaluate(() => tell('result', { id: 'c6', output: '{"error":"x","code":"cancelled"}', is_error: true }));
  await p.evaluate(() => tell('open', { view: 'fb', focus: 1 })); await f.waitForSelector('.fb .fb-t'); await shot(p, 'dock-fb'); await f.click('.fb-t'); await until(async () => (await got('fb')).some(x => x.seen)); ok('讀過回覆：告訴母頁更新紅點', (await got('fb')).filter(x => x.seen)[0].n === 0);
  await p.evaluate(() => tell('env', Object.assign({}, E, { theme: 'light', lang: 'en', unread: 0 }))); await until(() => f.evaluate(() => document.documentElement.lang === 'en')); ok('母頁換語言、換主題，小窗跟著換', await f.evaluate(() => document.documentElement.lang === 'en' && document.documentElement.classList.contains('theme-light') && !document.documentElement.classList.contains('news')));
  await p.evaluate(() => tell('env', Object.assign({}, E, { theme: 'light', lang: 'zh-TW', unread: 0 }))); ok('換回繁中', await until(() => f.evaluate(() => /TW/.test(document.documentElement.lang))));
  S.user = false; await p.evaluate(() => tell('env', Object.assign({}, E, { me: 0, unread: 0 }))); await until(async () => /用 Discord 登入/.test(await f.innerText('.fb'))); await f.click('.fb .pri'); await until(async () => (await got('auth')).length); ok('小窗裡登入：交給母頁整頁導走', (await got('auth'))[0].p === 'discord' && f.url().includes('/hi.html'));
  S.user = true; S.block = 'cap_user'; await f.evaluate(() => location.reload()); await p.waitForTimeout(1500); const f2 = await (await p.$('#f')).contentFrame(); await f2.waitForSelector('#lim:not([hidden])'); await shot(p, 'dock-limit');
  if (await f2.$('.fb')) await f2.click('.fb-h .ib:first-child'); await f2.fill('#text', '現在什麼活動'); await f2.click('#lim .btn:has-text("快速回答")'); await until(async () => (await got('quick')).length); ok('額度用完：可以改用快速回答', (await got('quick'))[0].q === '現在什麼活動', await got('quick')); ok('小窗沒有程式錯誤', !S.errs.length, S.errs); await c.close();
}
/* 標頭放得下：最長的角色名、對話中（多一顆新對話）、各種寬度。小窗與全頁都看 */
{
  const S = {}, { c, p } = await open({ width: 900, height: 760 }, '/robots.txt', S);
  const fits = f => f.evaluate(() => {
    const r = e => e.getBoundingClientRect(), H = document.querySelector('header'), B = H.querySelector('.hc-btn'); B.querySelector('b').textContent = 'shizuku';
    const kids = [...H.children].filter(e => r(e).width > 1 && r(e).height > 1), bad = []; kids.forEach((e, i) => { if (i && r(e).left < r(kids[i - 1]).right - .5) bad.push([e.id || e.className, r(e).left, r(kids[i - 1]).right]); });
    if (r(kids[kids.length - 1]).right > innerWidth + .5) bad.push('超出右邊'); const b = r(B); if (b.right > r(H.querySelector('#pick')).right + .5) bad.push('按鈕超出'); [...B.children].forEach(e => { if (r(e).right > b.right + .5) bad.push('按鈕裡的字超出 ' + (e.textContent || 'icon') + Math.round(r(e).right - b.right)); });
    const n = B.querySelector('b'); if (n.scrollWidth > n.clientWidth + 1 && n.clientWidth) bad.push('名字被切'); return bad;
  });
  await p.evaluate(() => { document.body.innerHTML = '<iframe id="f" style="width:398px;height:700px;border:0"></iframe>'; const f = document.getElementById('f'); window.tell = (type, d) => f.contentWindow.postMessage(Object.assign({ hi: 2, type }, d), location.origin); addEventListener('message', e => { if (e.data && e.data.type === 'ready') { tell('env', window.E = { page: 'car', name: '私車排班', srv: 'tw', theme: 'light', lang: 'zh-TW', me: 1, unread: 0 }); tell('open', { view: 'chat', focus: 0 }); } }); f.src = '/hi.html?dock=1'; });
  const f = await (await p.waitForSelector('#f')).contentFrame(); await f.waitForSelector('#eg .here'); const eg = () => f.evaluate(() => [...document.querySelectorAll('#eg button')].map(x => x.textContent));
  ok('小窗的範例最前面跟目前這一頁有關', (await eg())[0] === '我接下來的班' && (await eg())[1] === '這一頁怎麼用' && (await eg()).length > 2, await eg()); await shot(p, 'dock-here');
  await p.evaluate(() => tell('env', Object.assign({}, E, { page: 'cards' }))); ok('換頁後範例跟著換', await until(async () => (await eg())[1] === '幫我在這一頁篩選')); await f.click('#eg .here'); ok('按範例只放進輸入框，不送出', await f.inputValue('#text') === '這一頁怎麼用' && !S.log.some(x => /send$|^POST \/hi/.test(x[0]))); await f.fill('#text', '');
  await f.evaluate(() => { location.hash = '#c=old'; }); await until(() => f.evaluate(() => /舊回答/.test(document.getElementById('msgs').innerText)));
  for (const w of [318, 338, 358, 373, 388, 398]) { await p.evaluate(x => { document.getElementById('f').style.width = x + 'px'; }, w); await p.waitForTimeout(80); const x = await fits(f); ok('小窗寬 ' + w + '：標頭沒有重疊', !x.length, x); }
  ok('步驟名稱不加多餘的前綴', (await f.evaluate(() => document.querySelector('.steps').textContent)).includes('操作頁面') && !/查站上資料/.test(await f.evaluate(() => document.querySelector('.steps').textContent)));
  for (const [l, t] of [['en', 'Operating the page'], ['ja', 'ページを操作'], ['zh-CN', '操作页面']]) { await p.evaluate(x => tell('env', Object.assign({}, E, { lang: x })), l); await until(() => f.evaluate(x => document.documentElement.lang.toLowerCase().indexOf(x.slice(0, 2)) === 0, l)); await f.evaluate(() => { location.hash = ''; }); await p.waitForTimeout(150); await f.evaluate(() => { location.hash = '#c=old'; }); const got1 = await until(() => f.evaluate(x => { const e = document.querySelector('.steps'); return !!e && e.textContent.includes(x); }, t)); ok('步驟名稱翻譯 ' + l, got1, await f.evaluate(() => (document.querySelector('.steps') || {}).textContent)); }
  ok('沒有程式錯誤', !S.errs.length, S.errs); await c.close();
  const S2 = {}, q = await open({ width: 320, height: 640 }, '/hi.html#c=old', S2); await until(() => q.p.evaluate(() => /舊回答/.test(document.getElementById('msgs').innerText)));
  for (const w of [320, 360, 390]) { await q.p.setViewportSize({ width: w, height: 640 }); await q.p.waitForTimeout(80); const x = await fits(q.p); ok('全頁寬 ' + w + '：標頭沒有重疊', !x.length, x); } await q.c.close();
}
await b.close(); console.log(fail ? fail + ' 項沒過' : '全部通過'); process.exit(fail ? 1 : 0);
