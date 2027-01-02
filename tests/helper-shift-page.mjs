// 設定頁的「班表」「時數」兩頁：每個排班動作的成功與失敗、唯讀（成員、接了對方的班表）、舊版機器人不顯示、時數的排序與範圍、首頁跳轉、QQ 群、示範模式、三種寬度。
// 真的瀏覽器＋假的機器人（攔截 games.project-sekai-center.com，用示範資料回答），不連正式站。名字都是編的。
// 本機：python3 -m http.server 8765 之後 node tests/helper-shift-page.mjs [段落…]（不給就全部跑；段落：home act fail ro old hours qq demo wide fix）
// BASE 可改網址、CHROME 指定瀏覽器、SHOT＝截圖資料夾（結尾要有 /）
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const BASE = process.env.BASE || 'http://127.0.0.1:8765', SHOT = process.env.SHOT || '', ONLY = process.argv.slice(2), on = k => !ONLY.length || ONLY.includes(k);
for (const f of ['helper-mods', 'helper-demo-texts', 'helper-demo']) vm.runInThisContext(readFileSync(new URL('../js/' + f + '.js', import.meta.url), 'utf8'));
let fail = 0; const ok = (c, n, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 700))); if (!c) fail++; };
const launch = { headless: true, args: ['--no-sandbox'] }; if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const br = await pw.chromium.launch(launch), G = '123456789012345678';
const tok = (e, qq) => Buffer.from(JSON.stringify(Object.assign({ v: 1, g: qq ? '987654' : G, m: '2234567890', c: 1, e: Math.floor(Date.now() / 1000) + e, n: 'Aoi' }, qq ? {} : { k: 'dc' }))).toString('base64url') + '.' + 'A'.repeat(43);
const z2 = n => (n < 10 ? '0' : '') + n, dAdd = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()); }, TD = dAdd(0), TM = dAdd(1), YD = dAdd(-1);
const wait = (p, f, a) => p.waitForFunction(f, a, { timeout: 6000 }).then(() => true, () => false);
const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: SHOT + n + '.png', fullPage: true }); };
const over = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const low = (p, sel) => p.evaluate(s => Array.prototype.filter.call(document.querySelectorAll(s), e => e.offsetHeight && (e.offsetHeight < 44 || (e.tagName === 'BUTTON' && e.offsetWidth < 44))).map(e => (e.innerText || e.getAttribute('aria-label') || e.tagName) + ' ' + e.offsetWidth + 'x' + e.offsetHeight), sel);
const TAP = '.main button, .main input, .main select, .dlg button, .dlg input, .dlg select';
/* who：示範資料的身分（admin／member／pig／qq）。hook(body, 網址) → undefined 照常由假機器人回答｜[狀態碼, 物件]；edit(回應, body, 網址) 可以改回應；path 有給就是示範網址（不該連出去） */
async function open(o = {}) {
  const ctx = await br.newContext({ viewport: { width: o.w || 390, height: 844 }, hasTouch: true, locale: 'zh-TW', serviceWorkers: 'block' }), p = await ctx.newPage(), bot = globalThis.HelperDemo(o.who || 'admin');
  const st = { p, ctx, errs: [], log: [], gets: [], net: [], hook: o.hook, edit: o.edit }; p.on('pageerror', e => st.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) st.errs.push(m.text()); });
  await ctx.route(u => !u.href.startsWith(BASE), async r => {
    const q = r.request(), Ux = new URL(q.url()); if (Ux.hostname !== 'games.project-sekai-center.com') { if (!/^(fonts\.|storage\.)/.test(Ux.hostname) && Ux.protocol !== 'data:' && Ux.protocol !== 'blob:') st.net.push(q.url()); return r.abort(); }
    st.net.push(q.url()); const H = { 'access-control-allow-origin': new URL(BASE).origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'Content-Type, X-Car-Link', 'content-type': 'application/json' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const path = Ux.pathname.replace(/^\/car\/api/, ''); let b = null; try { b = q.method() === 'POST' ? q.postDataJSON() : null; } catch (e) {}
    if (b) st.log.push(Object.assign({ _p: path }, b)); else st.gets.push(path + Ux.search);
    if (Ux.pathname === '/nekoai') return r.fulfill({ status: 200, headers: H, body: '{"ok":true,"role":"admin"}' });
    const f = st.hook && await st.hook(b, Ux, path); if (f) return r.fulfill({ status: f[0], headers: H, body: JSON.stringify(f[1]) });
    try {
      const part = Ux.searchParams.get('part'); let d = path !== '/neko' ? await bot({ path, body: b, q: Ux.search }) : part && part !== 'all' && !b ? await bot({ get: part, q: Object.fromEntries(Ux.searchParams) }) : await bot(b);
      if (st.edit) d = st.edit(d, b, Ux) || d; return await r.fulfill({ status: 200, headers: H, body: JSON.stringify(d) });
    } catch (e) { return r.fulfill({ status: e.status || 500, headers: H, body: JSON.stringify(Object.assign({ error: e.msg }, e.body)) }); }
  });
  await p.goto(BASE + (o.path || '/helper.html#t=' + tok(1800, o.who === 'qq'))); await p.waitForSelector(o.sel || '.tile, [data-fk=akskip]'); if (await p.$('[data-fk=akskip]')) { await p.click('[data-fk=akskip]'); await p.waitForSelector('.tile'); }
  if (!o.noboot) await p.waitForSelector(o.ready || '[data-sec=shift], .sf-tabs', { timeout: 6000 }).catch(() => {});
  st.sec = async x => { await p.evaluate(h => { location.hash = '#/' + h; }, x); await p.waitForTimeout(150); };
  st.posts = a => st.log.filter(b => (b.action === a && b._p === '/neko') || b._p === a).map(b => { const c = Object.assign({}, b); delete c.gid; delete c.car; delete c.batch; delete c._p; return c; });
  st.txt = sel => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText : null; }, sel);
  st.toast = re => wait(p, s => { const t = document.getElementById('toast'); return !t.hidden && new RegExp(s).test(t.innerText); }, re.source);
  st.opt = async t => { await p.locator('.dlg .sf-o', { hasText: t }).first().click(); await p.waitForTimeout(120); };   // 對話框裡的一個選項
  st.yes = async () => { await p.locator('.dlg .ft .btn.pri, .dlg .ft .btn.bad').last().click(); await p.waitForTimeout(120); };   // 對話框的主要按鈕
  st.shift = async d => { await st.sec(d ? 'shift/' + d : 'shift'); await p.waitForSelector('.sf-d'); };
  return st;
}
const names = (p, h) => p.evaluate(x => Array.prototype.map.call(document.querySelectorAll('#sf-' + x + ' .sf-c'), c => { const n = c.querySelector('.n'); return n ? n.innerText : ''; }), h);
const S = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, q) => { o[q] = v[q]; return o; }, {}) : v);   // 比內容，不管鍵的順序

if (on('home')) { // 首頁：兩張卡、「要看的事」點進去落在對的日期與時段
  const s = await open(), { p } = s;
  ok(/還缺 \d+ 位/.test(await s.txt('[data-sec=shift]')) && !!await p.$('[data-sec=hours]'), '首頁有「班表」「時數」兩張卡，班表那張寫還缺幾位', await s.txt('[data-sec=shift]'));
  const notes = await p.$$eval('button.note', L => L.map(e => e.innerText));
  ok(notes.some(t => /接下來有 6 個時段缺人，共缺 9 位。最近的是 今天/.test(t)) && notes.some(t => /有 2 筆報名還沒排上。最近的是 今天/.test(t)) && /件事要看/.test(await s.txt('#pill')), '「要看的事」有缺人的時段與還沒排上的報名', notes);
  ok(s.gets.filter(u => /part=board/.test(u)).length === 1, '進設定頁只多讀一次今天的班表', s.gets);
  await p.locator('button.note', { hasText: '缺人' }).click(); await p.waitForSelector('.sf-r.hit');
  ok(await p.evaluate(() => location.hash) === '#/shift/' + TD + '/gap' && await p.$eval('.sf-r.hit', e => e.id) === 'sf-21' && await p.$eval('.sf-d [aria-pressed=true]', e => e.innerText).then(t => /今天/.test(t)), '點「缺人」→ 班表頁，停在今天第一個缺人的時段', await p.evaluate(() => location.hash));
  await p.click('.back'); await p.waitForSelector('.tile'); await p.locator('button.note', { hasText: '還沒排上' }).click(); await p.waitForSelector('.sf-r.hit');
  ok(await p.$eval('.sf-r.hit', e => e.id) === 'sf-22' && /待確認/.test(await s.txt('#sf-22')), '點「還沒排上」→ 停在有待確認報名的時段', await s.txt('#sf-22'));
  await p.click('.back'); await p.waitForSelector('.tile'); await p.click('[data-sec=shift]'); await p.waitForSelector('.sf-d');
  const t = await s.txt('.main');
  ok(/20–21/.test(t) && /滿了/.test(t) && /缺 1 位/.test(t) && /候補/.test(t) && /待確認/.test(t) && /跑者/.test(t) && (await p.$$('.sf-r')).length === 4 && (await p.$$('#sf-20 .sf-c')).length === 5, '班表頁：每個時段有跑者、P2–P5、候補、待確認、缺幾人', t);
  ok(await over(p) <= 0 && !(await low(p, TAP)).length && !s.errs.length, '390：不溢出、可以點的至少 44、沒有錯誤', [await over(p), await low(p, TAP), s.errs]); await shot(p, 'shift-390');
  await p.click('[data-fk=d' + TM + ']'); await wait(p, () => document.querySelectorAll('.sf-r').length === 3);
  ok(await p.evaluate(() => location.hash) === '#/shift/' + TM && /明天/.test(await p.$eval('.sf-d [aria-pressed=true]', e => e.innerText)), '日期列可以換到明天', await p.evaluate(() => location.hash));
  await s.shift(YD); await wait(p, () => /已結束/.test(document.querySelector('.main').innerText));
  ok(!await p.$('button.sf-c') && !await p.$('.sf-m') && /已結束/.test(await s.txt('.main')) && /已經過了/.test(await s.txt('.sf-d')), '過去的日期只能看', await s.txt('.main')); await shot(p, 'shift-past-390');
  await s.shift(dAdd(5)); await wait(p, () => /還沒有開班/.test(document.querySelector('.main').innerText));
  ok(/這一天還沒有開班/.test(await s.txt('.none')) && /按上面的「開班」/.test(await s.txt('.none')), '沒開班的日子有說明', await s.txt('.main')); await shot(p, 'shift-empty-390');
  await s.ctx.close();
}

if (on('act')) { // 管理員：每個動作送出去的內容、做完的樣子、復原
  const s = await open(), { p } = s; await s.shift();
  // 開班（一段時間）
  await p.click('#sf-open'); await p.waitForSelector('.dlg select'); await p.selectOption('.dlg [aria-label="從幾點"]', '17'); await p.selectOption('.dlg [aria-label="到幾點"]', '19');
  ok(/會開 2 個時段/.test(await s.txt('.dlg')) && !(await low(p, TAP)).length, '開班：選一段時間，先說會開幾個', [await s.txt('.dlg'), await low(p, TAP)]); await shot(p, 'shift-open-dlg-390'); await s.yes();
  ok(await s.toast(/開好了/) && S(s.posts('run_open')) === S([{ action: 'run_open', by_date: { [TD]: ['17:00', '18:00'] } }]) && await wait(p, () => !!document.getElementById('sf-17') && !!document.getElementById('sf-18')), '開班：一次送一段，做完班表上多兩個時段', s.posts('run_open'));
  // 排進空位 → 復原
  await p.click('[data-fk=c21p5]'); await p.waitForSelector('.dlg input[type=search]');
  ok(/排進 P5/.test(await s.txt('.dlg h2')) && !/星野|米糕/.test(await s.txt('.dlg .sf-l')) && /白川/.test(await s.txt('.dlg .sf-l')), '點空位：選成員，已經坐在這一班的不列', await s.txt('.dlg')); await shot(p, 'shift-pick-390');
  await p.fill('.dlg input[type=search]', '白'); ok((await p.$$('.dlg .sf-o')).length === 1, '可以打字找名字'); await s.opt('白川');
  ok(/把 白川 排到 今天 .* 21–22 的 P5/.test(await s.txt('.dlg')), '排位前先問一次', await s.txt('.dlg')); await s.yes();
  ok(await s.toast(/排好了/) && S(s.posts('seat_put')) === S([{ action: 'seat_put', date: TD, hour: '21:00', pos: 'p5', uid: 'p7' }]) && await wait(p, () => /白川/.test(document.getElementById('sf-21').innerText)) && /滿了/.test(await s.txt('#sf-21')), '排位：送 seat_put，位子上出現他，這一班變成滿了', s.posts('seat_put'));
  ok(/復原/.test(await s.txt('#toast')), '排位做完有「復原」'); await p.click('#toast button');
  ok(await s.toast(/復原好了/) && s.posts('undo').length === 1 && /^u\d/.test(s.posts('undo')[0].id) && await wait(p, () => /空位/.test(document.getElementById('sf-21').innerText)), '復原：位子空回來', s.posts('undo'));
  // 對調
  await p.click('[data-fk=c20p3]'); await p.waitForSelector('.dlg .sf-o'); ok(/P3/.test(await s.txt('.dlg h2')) && /星野/.test(await s.txt('.dlg .sf-who')) && (await p.$$('.dlg .sf-o')).length === 3, '點有人的位子：換成別人、對調、移除', await s.txt('.dlg')); await shot(p, 'shift-seat-dlg-390');
  await s.opt('跟別格對調'); ok(!/P1|P2/.test(await s.txt('.dlg .sf-l')) && /P4/.test(await s.txt('.dlg .sf-l')), '對調只列推手的位子（跑者不列）', await s.txt('.dlg')); await s.opt('P4');
  ok(/星野 從 P3 換到 P4，米糕 換到 P3/.test(await s.txt('.dlg')), '對調前先問一次', await s.txt('.dlg')); await s.yes();
  ok(await s.toast(/換好了/) && S(s.posts('seat_put').slice(-1)[0]) === S({ action: 'seat_put', date: TD, hour: '20:00', pos: 'p4', uid: 'p3' }) && await wait(p, () => { const c = document.querySelectorAll('#sf-20 .sf-c .n'); return c[2].innerText === '米糕' && c[3].innerText === '星野'; }), '對調：兩格互換', [s.posts('seat_put'), await names(p, 20)]);
  // 換人
  await p.click('[data-fk=c20p5]'); await s.opt('換成別人'); await p.waitForSelector('.dlg input[type=search]'); ok(/候補/.test(await p.locator('.dlg .sf-o').first().innerText()) && /白川/.test(await p.locator('.dlg .sf-o').first().innerText()), '選人時這一班的候補排最前面', await s.txt('.dlg .sf-l')); await s.opt('白川'); await s.yes();
  ok(await s.toast(/換好了/) && S(s.posts('seat_swap')) === S([{ action: 'seat_swap', date: TD, hour: '20:00', old: 'p5', uid: 'p7' }]) && await wait(p, () => document.querySelectorAll('#sf-20 .sf-c .n')[4].innerText === '白川'), '換人：送 seat_swap', s.posts('seat_swap'));
  // 移除
  await p.click('[data-fk=c20p5]'); await s.opt('移除'); ok(/白川 在 .*20–21 的報名會取消/.test(await s.txt('.dlg')), '移除前先問一次', await s.txt('.dlg')); await s.yes();
  ok(await s.toast(/移除了/) && S(s.posts('shift_cancel')) === S([{ action: 'shift_cancel', by_date: { [TD]: ['20:00'] }, uid: 'p7' }]) && await wait(p, () => /缺 1 位/.test(document.getElementById('sf-20').innerText)), '移除：送 shift_cancel 帶那個人', s.posts('shift_cancel'));
  // 代報
  await p.click('[data-fk=m23]'); await p.waitForSelector('.dlg .sf-o'); ok((await p.$$('.dlg .sf-o')).length === 3 && /鎖起來/.test(await s.txt('.dlg')) && /代成員報班/.test(await s.txt('.dlg')) && /砍掉這一班/.test(await s.txt('.dlg')), '「更多」：鎖、代報、砍班（沒有待確認就沒有確認報名）', await s.txt('.dlg')); await shot(p, 'shift-menu-390');
  await s.opt('代成員報班'); await p.waitForSelector('.dlg input[type=search]'); await s.opt('柚子'); ok(/幫 柚子 報/.test(await s.txt('.dlg')) && (await p.$$('.dlg .ft .btn')).length === 3, '代報：可以報成推手或 S6', await s.txt('.dlg')); await s.yes();
  ok(await s.toast(/報好了/) && S(s.posts('shift_add')) === S([{ action: 'shift_add', by_date: { [TD]: ['23:00'] }, uid: 'p6', role: 'pusher' }]) && await wait(p, () => /柚子/.test(document.getElementById('sf-23').innerText)), '代報：送 shift_add 帶那個人', s.posts('shift_add'));
  // 鎖、解鎖、復原
  await p.click('[data-fk=m23]'); await s.opt('鎖起來'); await s.yes();
  ok(await s.toast(/鎖好了/) && S(s.posts('lock')) === S([{ action: 'lock', date: TD, hours: ['23:00'], on: true }]) && await wait(p, () => /已鎖/.test(document.getElementById('sf-23').innerText)) && /復原/.test(await s.txt('#toast')), '鎖班：送 lock，時段標成已鎖，可以復原', s.posts('lock'));
  await p.click('[data-fk=m23]'); await s.opt('解鎖'); await p.fill('.dlg input[aria-label="解鎖的原因"]', '換人'); await s.yes();
  ok(await s.toast(/解鎖了/) && S(s.posts('lock').slice(-1)[0]) === S({ action: 'lock', date: TD, hours: ['23:00'], on: false, reason: '換人' }) && await wait(p, () => !/已鎖/.test(document.getElementById('sf-23').innerText)), '解鎖：可以寫原因', s.posts('lock'));
  // 候補 → 排進空位
  await s.shift(TM); await wait(p, () => document.querySelectorAll('.sf-r').length === 3); await p.click('[data-fk=w20p7]'); await p.waitForSelector('.dlg .sf-o');
  ok(/候補/.test(await s.txt('.dlg h2')) && /排進 P5/.test(await s.txt('.dlg')) && /取消他的報名/.test(await s.txt('.dlg')), '點候補的名字：排進空位或取消報名', await s.txt('.dlg')); await s.opt('排進 P5'); await s.yes();
  ok(await s.toast(/排好了/) && S(s.posts('seat_put').slice(-1)[0]) === S({ action: 'seat_put', date: TM, hour: '20:00', pos: 'p5', uid: 'p7' }), '候補排進空位', s.posts('seat_put').slice(-1));
  // 確認報名
  await p.click('[data-fk=m22]'); ok(/確認報名/.test(await s.txt('.dlg')) && /待確認的 1 筆/.test(await s.txt('.dlg')), '有待確認的時段，「更多」多一個確認報名', await s.txt('.dlg')); await s.opt('確認報名');
  ok(/22–23 待確認的 1 筆會確認，然後照規則排一次/.test(await s.txt('.dlg')), '確認報名：先問一次，說清楚會發生什麼', await s.txt('.dlg')); await shot(p, 'shift-confirm-390'); await s.yes();
  ok(await s.toast(/確認好了/) && S(s.posts('seat_ok')) === S([{ action: 'seat_ok', date: TM, hours: ['22:00'] }]) && await wait(p, () => /小滿/.test(document.getElementById('sf-22').innerText) && !/待確認/.test(document.getElementById('sf-22').innerText)) && /復原/.test(await s.txt('#toast')), '確認報名：送 seat_ok（只這個時段），排上去，可以復原', s.posts('seat_ok'));
  // 砍一班、砍一段
  await p.click('[data-fk=m21]'); await s.opt('砍掉這一班'); ok(/座位、報名和候補會一起清掉，不能復原/.test(await s.txt('.dlg')), '砍班前說清楚不能復原', await s.txt('.dlg')); await s.yes();
  ok(await s.toast(/砍掉了/) && S(s.posts('run_close')) === S([{ action: 'run_close', by_date: { [TM]: ['21:00'] } }]) && await wait(p, () => !document.getElementById('sf-21')) && !/復原/.test(await s.txt('#toast')), '砍一班：送 run_close，時段不見，沒有復原', s.posts('run_close'));
  await p.click('#sf-close'); await p.waitForSelector('.dlg select'); await p.selectOption('.dlg [aria-label="從幾點"]', '22'); await p.selectOption('.dlg [aria-label="到幾點"]', '24'); ok(/會砍掉 2 個時段。座位、報名和候補會一起清掉，不能復原/.test(await s.txt('.dlg')), '砍班（一段）：先說會砍幾個', await s.txt('.dlg')); await s.yes(); ok(/要砍班嗎/.test(await s.txt('.dlg h2')), '砍一段還會再問一次'); await s.yes();
  ok(await s.toast(/沒有成功|砍掉了/) && S(s.posts('run_close').slice(-1)[0]) === S({ action: 'run_close', by_date: { [TM]: ['22:00', '23:00'] } }) && /砍掉了。有 1 個沒有成功：23:00 本來就沒有/.test(await s.txt('#toast')), '砍一段：有的成功有的沒有，兩邊都說', await s.txt('#toast'));
  // 跨過午夜
  await p.click('#sf-open'); await p.selectOption('.dlg [aria-label="從幾點"]', '23'); await p.selectOption('.dlg [aria-label="到幾點"]', '2'); ok(/會開 3 個時段（跨過午夜，後半是隔天的）/.test(await s.txt('.dlg')), '開班跨過午夜：說明後半是隔天', await s.txt('.dlg')); await s.yes();
  for (let i = 0; i < 40 && s.posts('run_open').length < 3; i++) await p.waitForTimeout(100);
  ok(S(s.posts('run_open').slice(-2)) === S([{ action: 'run_open', by_date: { [TM]: ['23:00'] } }, { action: 'run_open', by_date: { [dAdd(2)]: ['00:00', '01:00'] } }]), '跨過午夜：前半送當天、後半送隔天', s.posts('run_open').slice(-2));
  ok(!s.errs.length && await over(p) <= 0, '整段做完沒有錯誤、不溢出', [s.errs, await over(p)]); await s.ctx.close();
}

if (on('fail')) { // 失敗：顯示機器人給的原因，畫面不亂動
  const why = { seat_put: [400, { error: '這一班已經結束了', code: 'past' }], lock: [400, { error: '解鎖要先填原因', code: 'reason' }], shift_add: [200, { ok: false, done: [], skip: [{ slot: TD + ' 23:00', why: '倍率沒有到門檻 3.80' }] }], run_close: [403, { error: '開班要管理員或排班身分' }], seat_ok: [400, { error: '這一天沒有待確認的報名', code: 'none' }] };
  const s = await open({ hook: b => b && why[b.action] }), { p } = s; await s.shift();
  await p.click('[data-fk=c21p5]'); await p.waitForSelector('.dlg input[type=search]'); await s.opt('白川'); await s.yes();
  ok(await s.toast(/沒有成功：這一班已經結束了/) && /空位/.test(await s.txt('#sf-21')) && /知道了/.test(await s.txt('#toast')), '排位失敗：顯示機器人說的原因，位子沒變', await s.txt('#toast')); await shot(p, 'shift-fail-390'); await p.click('#toast button');
  await p.click('[data-fk=m23]'); await s.opt('鎖起來'); await s.yes(); ok(await s.toast(/沒有成功：解鎖要先填原因/), '鎖班失敗：顯示原因', await s.txt('#toast'));
  await p.click('[data-fk=m23]'); await s.opt('代成員報班'); await p.waitForSelector('.dlg input[type=search]'); await s.opt('柚子'); await s.yes(); ok(await s.toast(/沒有成功：23:00 倍率沒有到門檻 3\.80/), '代報被規則擋下：顯示是哪個時段、為什麼', await s.txt('#toast'));
  await p.click('[data-fk=m23]'); await s.opt('砍掉這一班'); await s.yes(); ok(await s.toast(/沒有成功：開班要管理員或排班身分/) && !!await p.$('#sf-23'), '砍班失敗：顯示原因，時段還在', await s.txt('#toast'));
  await p.click('[data-fk=m22]'); await s.opt('確認報名'); await s.yes(); ok(await s.toast(/沒有成功：這一天沒有待確認的報名/), '確認報名失敗：顯示原因', await s.txt('#toast'));
  s.hook = b => b && b.action === 'seat_ok' ? [400, { error: 'bad_action' }] : undefined; await p.click('#toast button'); await p.click('[data-fk=m22]'); await s.opt('確認報名'); await s.yes(); ok(await s.toast(/機器人還沒更新，還不能在這裡確認報名/) && !!await p.$('button.sf-c'), '機器人不認得確認報名：說明，排位照常', await s.txt('#toast'));
  s.hook = (b, U) => !b && /part=board/.test(U.search) ? [503, { error: '主機忙不過來，等一下再試一次' }] : undefined; await p.click('#sf-re'); ok(await s.toast(/./), '重新整理失敗：有說'); await s.sec('shift/' + TM);
  ok(await wait(p, () => /班表讀不出來/.test(document.querySelector('.main').innerText)) && /主機忙不過來/.test(await s.txt('.none')) && !!await p.locator('.main .btn', { hasText: '再試一次' }).count(), '班表讀不到：顯示原因與「再試一次」', await s.txt('.main')); await shot(p, 'shift-error-390');
  s.hook = null; await p.locator('.main .btn', { hasText: '再試一次' }).click(); ok(await wait(p, () => document.querySelectorAll('.sf-r').length === 3), '再試一次讀得回來');
  ok(!s.errs.length, '失敗的情況沒有程式錯誤', s.errs); await s.ctx.close();
}

if (on('ro')) { // 唯讀：成員、隱藏名字、接了對方的班表
  { const s = await open({ who: 'member', sel: '.sf-tabs, .main' }), { p } = s; await p.waitForSelector('.sf-tabs');
    ok(S(await p.$$eval('.sf-tabs button', L => L.map(e => e.innerText))) === S(['我的', '班表', '時數']) && await p.$eval('.sf-tabs [aria-pressed=true]', e => e.innerText) === '我的', '成員：最上面有「我的／班表／時數」', await s.txt('.sf-tabs'));
    await p.click('[data-fk=tabshift]'); await p.waitForSelector('.sf-d'); const t = await s.txt('.main');
    ok(/這一頁只能看/.test(await s.txt('#sf-ro')) && !await p.$('#sf-open') && !await p.$('#sf-close') && !await p.$('button.sf-c:not(.run):not(:first-child)') && !await p.$('.sf-m') && !await p.$('.sf-w button') && (await p.$$('.sf-r')).length === 4 && /小海/.test(t), '成員：看得到班表，沒有開班、排位、更多這些按鈕（他登記過跑者倍率，P1 的「我來跑」另外在 tests/helper-roster-page.mjs 測）', t);
    ok(await over(p) <= 0 && !(await low(p, TAP)).length, '成員 390：不溢出、可以點的至少 44', [await over(p), await low(p, TAP)]); await shot(p, 'shift-member-390');
    await p.click('[data-fk=tabhours]'); await p.waitForSelector('.hr-t');
    ok((await p.$$('.hr-r:not(.hr-h)')).length === 1 && /小海/.test(await s.txt('.hr-t')) && /成員只看得到自己的時數/.test(await s.txt('#hr-w')), '成員：時數只有自己那一列，也寫明', await s.txt('.main')); await shot(p, 'hours-member-390');
    ok(!s.log.length && !s.errs.length, '成員：什麼都沒送出去、沒有錯誤', [s.log, s.errs]); await s.ctx.close(); }
  { const s = await open({ who: 'member', sel: '.sf-tabs', edit: d => { if (d && d.board) { d.board.hidden = true; d.board.rows.forEach(r => { r.cells.forEach(c => { if (c && c.uid !== 'p1') { c.uid = ''; c.name = '已報名'; c.bonus = null; } }); r.wait.forEach(c => { c.uid = ''; c.name = '已報名'; c.pending = false; }); }); } } }), { p } = s;
    await s.shift(); const t = await s.txt('.main'); ok(/隱藏名字，別人會顯示成「已報名」/.test(await s.txt('#sf-ro')) && /已報名/.test(t) && /小海/.test(t) && !/星野|米糕|阿月|白川/.test(t), '隱藏名字：成員只看得到自己，頁面也說明', t); await shot(p, 'shift-hidden-390'); await s.ctx.close(); }
  { const s = await open({ who: 'pig' }), { p } = s; await s.shift(); ok(!!await p.$('button.sf-c') && await p.$eval('#sf-open', e => !e.disabled), '還沒接手對方的班表：照常可以排');
    await s.sec('sheet'); await p.waitForSelector('#sh-adopt'); await p.click('#sh-adopt'); await p.click('.dlg .btn.pri'); await wait(p, () => !document.getElementById('sh-adopt')); await s.shift(); await wait(p, () => !!document.getElementById('sf-two') && /等排班/.test(document.querySelector('.main').innerText));
    const t = await s.txt('#sf-two'); ok(/接了對方的班表，這裡只能看/.test(t) && /請到對方的班表改/.test(t) && await p.$eval('#sf-open', e => e.disabled) && await p.$eval('#sf-close', e => e.disabled) && !await p.$('button.sf-c') && !await p.$('.sf-m') && !await p.$('.sf-w button') && /等排班/.test(await s.txt('.main')), '接了對方的班表：動作全部停用，寫明去哪裡改，待確認改叫等排班', [t, await s.txt('.main')]);
    ok(!s.log.some(b => /^(run_|seat_|shift_|lock|sim)/.test(b.action)) && await over(p) <= 0 && !s.errs.length, '兩表模式：沒有送出任何排班動作', s.log.map(b => b.action)); await shot(p, 'shift-two-390'); await s.ctx.close(); }
}

if (on('old')) { // 舊版機器人：沒有這兩塊就不顯示；只缺排位就收起排位
  { const s = await open({ noboot: true, hook: (b, U) => !b && /part=(board|hourlist)/.test(U.search) ? [200, { ok: true, role: 'admin', uid: '1' }] : undefined }), { p } = s; await p.waitForTimeout(500);
    ok(!await p.$('[data-sec=shift]') && !await p.$('[data-sec=hours]') && !(await p.$$eval('button.note', L => L.map(e => e.innerText))).some(t => /缺人|還沒排上/.test(t)) && !!await p.$('[data-sec=sign]'), '舊版機器人：沒有班表、時數兩張卡，其他照常', await s.txt('.main'));
    await s.sec('shift'); ok(!await p.$('.sf-d') && !!await p.$('.tile'), '舊版機器人：直接打網址也只會回到首頁'); await s.sec('hours'); ok(!await p.$('.hr-t') && !!await p.$('.tile') && !s.errs.length, '舊版機器人：時數也一樣、沒有錯誤', s.errs); await s.ctx.close(); }
  { const s = await open({ hook: b => b && /^seat_/.test(b.action) ? [400, { error: 'bad_action' }] : undefined }), { p } = s; await s.shift(); await p.click('[data-fk=c21p5]'); await p.waitForSelector('.dlg input[type=search]'); await s.opt('白川'); await s.yes();
    ok(await s.toast(/機器人還沒更新，還不能在這裡排位/) && await wait(p, () => !document.querySelector('button.sf-c:not(.run):not(:first-child)')) && /這裡還不能排位；開班、代報、鎖班可以用/.test(await s.txt('.main')) && !!await p.$('#sf-open') && !!await p.$('.sf-m'), '機器人不認得排位：收起排位，開班、代報、鎖班留著', [await s.txt('#toast'), await s.txt('.main')]); await shot(p, 'shift-noseat-390'); await s.ctx.close(); }
}

if (on('hours')) { // 時數：欄位、排序、已完成與含預計、日期範圍、點成員看他的班、空的、錯誤
  const s = await open({ w: 1280 }), { p } = s; await p.click('[data-sec=hours]'); await p.waitForSelector('.hr-t');
  const col = i => p.$$eval('.hr-r:not(.hr-h)', (L, j) => L.map(r => r.children[j].innerText.replace(/\s*(看他的班|收起來)$/, '')), i);
  ok(S(await p.$$eval('.hr-r.hr-h button', L => L.map(e => e.innerText))) === S(['名字', '推車', 'S6', '開車', '加權合計 ↓']) && /目前的倍率：S6 ×2｜00–08 ×1\.5/.test(await s.txt('#hr-w')) && /跑完的班才算已完成/.test(await s.txt('#hr-w')), '時數頁：五欄、寫明目前的倍率', await s.txt('.main'));
  let w = (await col(4)).map(Number); ok(w.length >= 6 && w.every((x, i) => !i || w[i - 1] >= x) && (await col(0))[0] === '星野', '預設照加權合計由多到少', w); await shot(p, 'hours-1280');
  await p.click('[data-fk=hcpush]'); let a = (await col(1)).map(Number); ok(a.every((x, i) => !i || a[i - 1] >= x) && /推車 ↓/.test(await s.txt('.hr-r.hr-h')), '點「推車」照推車排', a);
  await p.click('[data-fk=hcpush]'); a = (await col(1)).map(Number); ok(a.every((x, i) => !i || a[i - 1] <= x) && /推車 ↑/.test(await s.txt('.hr-r.hr-h')) && await p.$eval('.hr-r.hr-h [aria-sort=ascending]', e => /推車/.test(e.innerText)), '再點一次反過來排', a);
  await p.click('[data-fk=hcname]'); const nm = await col(0); ok(S(nm) === S(nm.slice().sort()), '點「名字」照名字排', nm);
  await p.click('[data-fk=hcrun]'); ok((await col(0))[0] === '小海' && +(await col(3))[0] > 0, '點「開車」跑者排最前面', await col(0));
  const d0 = S(await col(4)); await p.click('[data-fk=hm1]'); await wait(p, () => /含預計＝連還沒跑的班一起算/.test(document.getElementById('hr-w').innerText)); ok(S(await col(4)) !== d0 && (await col(4)).map(Number).reduce((x, y) => x + y, 0) > JSON.parse(d0).map(Number).reduce((x, y) => x + y, 0), '切到「含預計」數字變多', [d0, await col(4)]);
  // 點成員
  await p.click('[data-fk=hcweighted]'); await p.click('[data-fk=hup3]'); await p.waitForSelector('.hr-s li');
  ok(s.gets.some(u => /part=hourlist/.test(u) && /uid=p3/.test(u)) && /P3 推車/.test(await s.txt('.hr-s')) && /已完成/.test(await s.txt('.hr-s')) && /預計/.test(await s.txt('.hr-s')) && await p.$eval('[data-fk=hup3]', e => e.getAttribute('aria-expanded')) === 'true', '點成員：展開他的班（哪天、幾點、位子、算哪一種）', await s.txt('.hr-s')); await shot(p, 'hours-open-1280');
  await p.click('[data-fk=hm0]'); ok(await wait(p, () => !/預計/.test(document.querySelector('.hr-s').innerText)), '切回「已完成」他的班也只列跑完的'); await p.click('[data-fk=hup3]'); ok(!await p.$('.hr-s'), '再點一次收起來');
  // 日期範圍
  await p.click('[data-fk=hr1]'); await p.waitForSelector('#hr-go'); ok(await p.$eval('[data-fk=hf]', e => e.value) === dAdd(-3) && await p.$eval('[data-fk=ht]', e => e.value) === TM, '選日期：先帶出整期的頭尾', [await p.$eval('[data-fk=hf]', e => e.value)]);
  await p.fill('[data-fk=hf]', TD); await p.fill('[data-fk=ht]', YD); await p.click('#hr-go'); ok(/起迄顛倒了/.test(await s.txt('.sf-bar')) && !s.gets.some(u => u.includes('from=' + TD)), '起迄顛倒：擋下來、不送', await s.txt('.sf-bar'));
  await p.fill('[data-fk=hf]', YD); await p.fill('[data-fk=ht]', YD); await p.click('#hr-go'); await wait(p, () => document.querySelectorAll('.hr-r:not(.hr-h)').length > 0 && document.querySelector('[data-fk=hf]').value === document.querySelector('[data-fk=ht]').value);
  ok(s.gets.some(u => u.includes('from=' + YD + '&to=' + YD)) && (await col(1)).map(Number).every(x => x <= 4), '選一天：帶 from、to 去問，數字只算那一天', [s.gets.slice(-2), await col(1)]); await shot(p, 'hours-range-1280');
  await p.fill('[data-fk=hf]', dAdd(-30)); await p.fill('[data-fk=ht]', dAdd(-20)); await p.click('#hr-go'); ok(await wait(p, () => /這段時間還沒有時數/.test(document.querySelector('.main').innerText)) && /換一段日期看看/.test(await s.txt('.none')), '沒有紀錄的範圍：說明是空的', await s.txt('.main')); await shot(p, 'hours-empty-1280');
  await p.click('[data-fk=hr0]'); ok(await wait(p, () => document.querySelectorAll('.hr-r:not(.hr-h)').length >= 6), '切回整期');
  ok(await over(p) <= 0 && !(await low(p, TAP)).length && !s.errs.length, '1280：不溢出、可以點的至少 44、沒有錯誤', [await over(p), await low(p, TAP), s.errs]);
  s.hook = (b, U) => !b && /part=hourlist/.test(U.search) ? [503, { error: '主機忙不過來，等一下再試一次' }] : undefined; await p.click('[data-fk=hr1]'); await p.fill('[data-fk=hf]', dAdd(-2)); await p.fill('[data-fk=ht]', TD); await p.click('#hr-go');
  ok(await wait(p, () => /時數讀不出來/.test(document.querySelector('.main').innerText)) && /主機忙不過來/.test(await s.txt('.none')), '時數讀不到：顯示原因', await s.txt('.main')); s.hook = null; await p.locator('.main .btn', { hasText: '再試一次' }).click(); ok(await wait(p, () => !!document.querySelector('.hr-t')), '再試一次讀得回來'); await s.ctx.close();
  { const s2 = await open(), p2 = s2.p; await s2.sec('hours'); await p2.waitForSelector('.hr-t'); ok(await p2.$eval('.hr-r.hr-h', e => getComputedStyle(e).display === 'none') && await p2.$eval('.hr-so', e => getComputedStyle(e).display !== 'none') && /推車/.test(await p2.$eval('.hr-r:not(.hr-h) [data-l]', e => getComputedStyle(e, ':before').content)), '390：改成每人一張卡，欄名寫在數字上面，排序用選單');
    await p2.selectOption('[data-fk=hs]', 'name'); const n2 = await p2.$$eval('.hr-r:not(.hr-h) .nm span', L => L.map(e => e.innerText)); ok(S(n2) === S(n2.slice().sort()), '390：選單可以換排序', n2);
    ok(await over(p2) <= 0 && !(await low(p2, TAP)).length && !s2.errs.length, '390（時數）：不溢出、可以點的至少 44', [await over(p2), await low(p2, TAP)]); await shot(p2, 'hours-390'); await s2.ctx.close(); }
}

if (on('qq')) { // QQ 群：班表走原本那組 API（一格一次），字是簡體，沒有復原
  const s = await open({ who: 'qq' }), { p } = s;
  ok(!!await p.$('[data-sec=shift]') && !!await p.$('[data-sec=hours]') && s.gets.some(u => /^\/state\?gid=qqg_987654&car=1/.test(u)) && !s.gets.some(u => /part=board/.test(u)), 'QQ 群：班表讀 /state（帶自己的群），不問 part=board', s.gets);
  await p.click('[data-sec=shift]'); await p.waitForSelector('.sf-d'); let t = await s.txt('.main');
  ok(/候补/.test(t) && /还没排上/.test(t) && /1 人/.test(t) && /开班/.test(t) && /满了/.test(t) && !/候補|滿了|開班|還沒/.test(t), 'QQ 群：字是簡體；還沒排上的只有人數', t); await shot(p, 'shift-qq-390');
  await p.click('#sf-open'); await p.selectOption('.dlg select >> nth=0', '17'); await p.selectOption('.dlg select >> nth=1', '19'); await s.yes();
  ok(await s.toast(/开好了/) && S(s.posts('/run')) === S([{ date: TD, hour: '17:00', action: 'mark' }, { date: TD, hour: '18:00', action: 'mark' }]) && s.log.every(b => b.gid === 'qqg_987654' && b.car === 1) && !/复原|復原/.test(await s.txt('#toast')), 'QQ 群開班：一格送一次，沒有復原', s.posts('/run'));
  await p.click('[data-fk=c21p5]'); await p.waitForSelector('.dlg input[type=search]'); ok(s.gets.some(u => /^\/members\?/.test(u)), 'QQ 群：選人時才讀名冊'); await s.opt('Nana'); ok(/这个动作不能复原/.test(await s.txt('.dlg')), 'QQ 群：確認框寫明不能復原', await s.txt('.dlg')); await shot(p, 'shift-qq-sure-390'); await s.yes();
  ok(await s.toast(/排好了/) && S(s.posts('/swap')) === S([{ hour: '21:00', pos: 'p5', new: 'Nana', date: TD }]) && await wait(p, () => /Nana/.test(document.getElementById('sf-21').innerText)), 'QQ 群排位：/swap 帶名字', s.posts('/swap'));
  await p.click('[data-fk=c21p5]'); ok((await p.$$('.dlg .sf-o')).length === 4 && /清空位子/.test(await s.txt('.dlg')), 'QQ 群：有人的位子多一個「清空位子」', await s.txt('.dlg')); await s.opt('跟别格对调'); await s.opt('P3'); await s.yes();
  ok(await s.toast(/换好了/) && S(s.posts('/swap').slice(-1)[0]) === S({ hour: '21:00', pos: 'p3', new: 'Nana', swap_from: 'p5', date: TD }), 'QQ 群對調：/swap 帶 swap_from', s.posts('/swap').slice(-1));
  await p.click('[data-fk=c21p3]'); await s.opt('清空位子'); await s.yes(); ok(await s.toast(/位子空出来了/) && S(s.posts('/swap').slice(-1)[0]) === S({ hour: '21:00', pos: 'p3', new: '', date: TD }) && await wait(p, () => /候补/.test(document.getElementById('sf-21').innerText)), 'QQ 群清空位子：/swap 送空的名字', s.posts('/swap').slice(-1));
  await p.click('[data-fk=w21Nana]'); await s.opt('取消他的报名'); await s.yes(); ok(await s.toast(/移除了/) && S(s.posts('/signup')) === S([{ hours: ['21:00'], uid: 'p7', action: 'cancel', role: 'pusher', date: TD }]), 'QQ 群取消報名：用名冊對回是誰再送', s.posts('/signup'));
  await p.click('[data-fk=m21]'); await s.opt('锁起来'); await s.yes(); ok(await s.toast(/锁好了/) && S(s.posts('/batch')) === S([{ action: 'lock', hours: ['21:00'], value: true, date: TD }]) && await wait(p, () => /已锁/.test(document.getElementById('sf-21').innerText)), 'QQ 群鎖班：/batch', s.posts('/batch'));
  await p.click('[data-fk=m22]'); await s.opt('确认报名'); ok(/这个动作不能复原/.test(await s.txt('.dlg')), 'QQ 群確認報名：先問、寫明不能復原', await s.txt('.dlg')); await s.yes(); ok(await s.toast(/排好了/) && S(s.posts('/cmd')) === S([{ cmd: '/确认 ' + (new Date().getMonth() + 1) + '/' + new Date().getDate(), date: TD }]) && await wait(p, () => !/还没排上/.test(document.getElementById('sf-22').innerText)), 'QQ 群確認報名：送管理指令', s.posts('/action'));
  s.hook = (b, U, path) => path === '/run' ? [400, { error: 'two_sheet', message: '兩表模式：班表以對方的表為準，這裡不能改' }] : undefined; await p.click('[data-fk=m23]'); await s.opt('砍掉这一班'); await s.yes(); ok(await s.toast(/没有成功：.*班表以对方的表为准/) && !!await p.$('#sf-23'), 'QQ 群失敗：顯示機器人的原因', await s.txt('#toast')); s.hook = null;
  ok(await wait(p, () => !!document.getElementById('sf-two') && !document.querySelector('button.sf-c') && !document.querySelector('.sf-m') && document.getElementById('sf-open').disabled), 'QQ 群：機器人說接了對方的班表之後，這一頁馬上改成只能看', await s.txt('.main'));
  await s.sec('hours'); await p.waitForSelector('.hr-t'); t = await s.txt('.main'); ok(/加权合计/.test(t) && /推车/.test(t) && /开车/.test(t) && /Ren/.test(t) && s.gets.some(u => /^\/neko\?gid=qqg_987654&car=1&part=hourlist$/.test(u)), 'QQ 群時數：跟機器人要 hourlist，字是簡體', t); await shot(p, 'hours-qq-390');
  ok(await over(p) <= 0 && !(await low(p, TAP)).length && !s.errs.length, 'QQ 群 390：不溢出、可以點的至少 44、沒有錯誤', [await over(p), await low(p, TAP), s.errs]); await s.ctx.close();
  { const s2 = await open({ who: 'qq', noboot: true, hook: (b, U, path) => path === '/state' ? [404, { error: 'not_found' }] : !b && /part=hourlist/.test(U.search) ? [200, { ok: true, platform: 'qq', role: 'admin' }] : undefined }); await s2.p.waitForTimeout(500);
    ok(!await s2.p.$('[data-sec=shift]') && !await s2.p.$('[data-sec=hours]') && !s2.errs.length, 'QQ 群的舊機器人：兩張卡都不顯示', await s2.txt('.main')); await s2.ctx.close(); }
}

if (on('demo')) { // 示範模式：三種都看得到班表與時數，能操作，不連網
  for (const [q, word, who] of [['1', '排好了', '白川'], ['pig', '排好了', 'Nana'], ['qq', '排好了', 'Nana']]) {
    const s = await open({ path: '/helper.html?demo=' + q, who: q === '1' ? 'admin' : q }), { p } = s; await p.click('[data-sec=shift]'); await p.waitForSelector('.sf-r');
    await p.click('[data-fk=c21p5]'); await p.waitForSelector('.dlg input[type=search]'); await s.opt(who); await s.yes(); const a = await s.toast(new RegExp(word)) && await wait(p, n => new RegExp(n).test(document.getElementById('sf-21').innerText), who);
    await s.sec('hours'); await p.waitForSelector('.hr-t'); ok(a && (await p.$$('.hr-r:not(.hr-h)')).length >= 5 && !s.net.length && !s.errs.length && await over(p) <= 0, '示範（' + q + '）：班表排得動、時數看得到、不連網、沒有錯誤', [a, s.net, s.errs]); if (q !== '1') await shot(p, 'hours-demo-' + q + '-390'); await s.ctx.close();
  }
  { const s = await open({ path: '/helper.html?demo=member', who: 'member', sel: '.sf-tabs' }), { p } = s; await p.click('[data-fk=tabshift]'); await p.waitForSelector('.sf-r'); ok(!await p.$('button.sf-c:not(.run):not(:first-child)') && !await p.$('#sf-open') && !s.net.length && !s.errs.length, '示範（成員）：班表只能看、不連網', [s.net, s.errs]); await s.ctx.close(); }
}

if (on('wide')) { // 360 與 1280、名字只當成字
  const evil = '<img src=x onerror=window.__x=1>', ed = d => { if (d && d.board) { d.board.rows[0].cells[2].name = evil; d.board.rows[0].wait[0].name = evil + '2'; d.board.members[6].name = evil; } if (d && d.hourlist) d.hourlist.rows[0].name = evil; };
  { const s = await open({ w: 360, edit: ed }), { p } = s; await s.shift(); ok(await over(p) <= 0 && !(await low(p, TAP)).length, '360（班表）：不溢出、可以點的至少 44', [await over(p), await low(p, TAP)]); await shot(p, 'shift-360');
    ok((await s.txt('#sf-20')).includes(evil) && !await p.$('.main img[src="x"]') && !await p.evaluate(() => window.__x), '名字裡有 HTML：當成字顯示，不會執行', await s.txt('#sf-20'));
    await p.click('[data-fk=c21p5]'); await p.waitForSelector('.dlg input[type=search]'); ok((await s.txt('.dlg')).includes(evil) && !await p.$('.dlg img') && await over(p) <= 0 && !(await low(p, TAP)).length, '360（選人）：名字當成字、不溢出', [await over(p), await low(p, TAP)]); await p.click('.dlg .x');
    await p.click('[data-fk=c20p4]'); ok(await over(p) <= 0 && !(await low(p, TAP)).length, '360（位子的動作）：不溢出', [await over(p), await low(p, TAP)]); await p.click('.dlg .x');
    await s.sec('hours'); await p.waitForSelector('.hr-t'); ok((await s.txt('.hr-t')).includes(evil) && !await p.$('.hr-t img') && !await p.evaluate(() => window.__x) && await over(p) <= 0 && !(await low(p, TAP)).length && !s.errs.length, '360（時數）：名字當成字、不溢出、沒有錯誤', [await over(p), await low(p, TAP), s.errs]); await shot(p, 'hours-360'); await s.ctx.close(); }
  { const s = await open({ w: 1280 }), { p } = s; await s.shift(); ok(await over(p) <= 0 && !(await low(p, TAP)).length && !s.errs.length && await p.$eval('.side [aria-current=page]', e => e.innerText.trim()) === '班表' && await p.$eval('#sf-20 .sf-s', e => e.children[0].offsetTop === e.children[4].offsetTop), '1280（班表）：五個位子排成一列、側欄標在「班表」、不溢出', [await over(p), await low(p, TAP), s.errs]); await shot(p, 'shift-1280');
    await p.click('[data-fk=c20p3]'); await p.waitForSelector('.dlg .sf-o'); await shot(p, 'shift-seat-dlg-1280'); await p.click('.dlg .x'); await s.sec('base'); await p.waitForSelector('#m-hide');
    if (!await p.$('#m-hide .seg, #m-hide .sg')) await p.click('#m-hide .mo'); await p.locator('#m-hide button', { hasText: '只看得到自己' }).click(); await p.click('#save'); await wait(p, () => /已儲存|馬上生效|都正常/.test(document.getElementById('pill').innerText));
    ok(S(s.posts('set_many').slice(-1)[0]) === S({ action: 'set_many', values: { schedule_hidden_mode: 'full' } }), '「基本」多一個班表隱藏名字的開關，存得進去', s.posts('set_many')); await shot(p, 'base-hide-1280'); await s.ctx.close(); }
}

if (on('fix')) { // 審查後補的：同時按兩個動作、跨午夜、首頁跟著更新、重複的時段、多車、QQ 排班身分
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  { // 上一個還在處理就按第二個：要說，不能默默丟掉
    const s = await open({ hook: async b => { if (b && b.action === 'seat_put') await sleep(1500); } }), { p } = s; await s.shift();
    await p.click('[data-fk=c21p5]'); await p.waitForSelector('.dlg input[type=search]'); await s.opt('白川'); await s.yes();
    await p.click('[data-fk=m20]'); await s.opt('鎖起來'); await s.yes();
    ok(await s.toast(/上一個動作還在處理/), '送出中再按第二個動作：提示還在處理', await s.txt('#toast'));
    ok(await s.toast(/排好了/) && s.posts('lock').length === 0 && s.posts('seat_put').length === 1 && !/已鎖/.test(await s.txt('#sf-20')), '第一個做完照常回報，第二個沒有送出', [s.posts('lock'), await s.txt('#toast')]);
    await p.click('[data-fk=m20]'); await s.opt('鎖起來'); await s.yes(); ok(await s.toast(/鎖好了/) && s.posts('lock').length === 1, '等它做完再按就送得出去', s.posts('lock')); await s.ctx.close(); }
  { // 跨午夜：兩天的結果合成一次說；砍班的確認框分兩天寫
    const s = await open({ hook: b => b && b.action === 'run_open' && b.by_date[TD] ? [400, { error: '這個時段不能開（測試用原因）' }] : undefined }), { p } = s; await s.shift();
    await p.click('#sf-open'); await p.waitForSelector('.dlg select'); await p.selectOption('.dlg [aria-label="從幾點"]', '23'); await p.selectOption('.dlg [aria-label="到幾點"]', '2'); await s.yes();
    ok(await s.toast(/開好了。有 1 個沒有成功：這個時段不能開（測試用原因）/) && S(s.posts('run_open')) === S([{ action: 'run_open', by_date: { [TD]: ['23:00'] } }, { action: 'run_open', by_date: { [TM]: ['00:00', '01:00'] } }]), '跨午夜開班：今天那段失敗的原因留在最後的提示裡', [await s.txt('#toast'), s.posts('run_open')]);
    await p.click('#toast button'); await p.click('#sf-close'); await p.waitForSelector('.dlg select'); await p.selectOption('.dlg [aria-label="從幾點"]', '22'); await p.selectOption('.dlg [aria-label="到幾點"]', '2'); await s.yes(); await p.waitForTimeout(150);
    const t = await s.txt('.dlg'); ok(/今天 \S+ 22–24 和 明天 \S+ 00–02 的座位、報名和候補會一起清掉，不能復原/.test(t), '跨午夜砍班：確認框分成今天與明天兩段', t); await shot(p, 'shift-close-sure-390'); await s.ctx.close(); }
  { // 首頁的提醒跟著別天的改動更新；同一則提醒點第二次也會捲到
    const s = await open(), { p } = s; const n0 = await s.txt('[data-sec=shift]'), note0 = await p.$$eval('button.note', L => L.map(e => e.innerText).join('|'));
    await s.shift(TM); await wait(p, () => document.querySelectorAll('.sf-r').length === 3);
    const id = await p.$$eval('.sf-r', L => L.filter(e => /缺 \d 位/.test(e.innerText))[0].id.replace('sf-', '')); await p.click('[data-fk=m' + id + ']'); await s.opt('砍掉這一班'); await s.yes(); await s.toast(/砍掉了/);
    const g0 = s.gets.length; await p.click('.back'); await p.waitForSelector('.tile'); await wait(p, () => /還缺 [1-8] 位/.test(document.querySelector('[data-sec=shift]').innerText));
    const n1 = await s.txt('[data-sec=shift]'), note1 = await p.$$eval('button.note', L => L.map(e => e.innerText).join('|'));
    ok(/還缺 9 位/.test(n0) && /還缺 [1-8] 位/.test(n1) && note1 !== note0 && /接下來有 5 個時段缺人/.test(note1) && !s.gets.slice(g0).some(u => /part=board/.test(u) && !u.includes('date=' + TM)), '砍掉明天一班後回首頁：卡片與提醒的數字馬上是新的（不用重讀今天）', [n0, n1, note1]);
    await p.locator('button.note', { hasText: '缺人' }).click(); await p.waitForSelector('.sf-r.hit'); const y1 = await p.evaluate(() => window.scrollY); await p.click('.back'); await p.waitForSelector('.tile');
    await p.locator('button.note', { hasText: '缺人' }).click(); ok(await wait(p, () => !!document.querySelector('.sf-r.hit')) && await p.$eval('.sf-r.hit', e => e.id) === 'sf-21' && (y1 === 0 || await p.evaluate(() => window.scrollY) > 0), '同一則提醒點第二次：一樣標出那個時段', await p.evaluate(() => [location.hash, window.scrollY])); await s.ctx.close(); }
  { // 同一張表有今天 00 點（已結束）和隔天 00 點：id 不重複，提醒標到還沒結束的那一列；還沒指定跑者的 P1
    const ed = d => { if (d && d.board && d.board.date === TD) { const r = d.board.rows, m = JSON.parse(JSON.stringify(r[0])); r.forEach(x => { x.need = 0; }); r.unshift(Object.assign(JSON.parse(JSON.stringify(m)), { hour: 0, past: true, need: 0 })); r.push(Object.assign(m, { date: TM, hour: 0, past: false, need: 2, cells: [{ uid: '', name: 'P1', bonus: null, role: 'runner', pending: false }, m.cells[1], m.cells[2], null, null], wait: [] })); d.board.days.forEach(x => { if (x.date === TD) { x.gap = 1; x.miss = 2; } }); } };
    const s = await open({ edit: ed }), { p } = s; await p.locator('button.note', { hasText: '缺人' }).click(); await p.waitForSelector('.sf-r.hit');
    const ids = await p.$$eval('.sf-r', L => L.map(e => e.id)), fks = await p.$$eval('[data-fk]', L => L.map(e => e.getAttribute('data-fk')));
    ok(ids.length === new Set(ids).size && ids[0] === 'sf-0' && ids.includes('sf-n0') && fks.length === new Set(fks).size && fks.includes('mn0') && !fks.includes('m0'), '今天 00 點與隔天 00 點：id 與按鈕代號都不重複', [ids, fks.filter(x => /0/.test(x))]);
    ok(await p.$eval('.sf-r.hit', e => e.id) === 'sf-n0' && /隔天/.test(await s.txt('.sf-r.hit')) && !/已結束/.test(await s.txt('.sf-r.hit')), '提醒標到隔天還缺人的那一列，不是已結束的那一列', await s.txt('.sf-r.hit'));
    const c0 = await p.$eval('#sf-n0 .sf-c', e => e.innerText.replace(/\s+/g, ' ')); ok(/P1 沒有跑者/.test(c0) && !/跑者$/.test(c0.replace('沒有跑者', '')), '還沒指定跑者：P1 顯示「沒有跑者」，不是名字 P1', c0);
    await p.click('[data-fk=mn0]'); await s.opt('鎖起來'); await s.yes(); ok(await s.toast(/./) && S(s.posts('lock').slice(-1)[0]) === S({ action: 'lock', date: TM, hours: ['00:00'], on: true }), '隔天那一列的動作送的是隔天的日期', s.posts('lock'));
    const cr = await p.$eval('.sf-t', e => { const f = c => { const m = c.match(/[\d.]+/g).map(Number), l = m.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * l[0] + .7152 * l[1] + .0722 * l[2]; }, cs = getComputedStyle(e), a = f(cs.color), b = f(cs.backgroundColor); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); });
    ok(cr >= 4.5, '車種小標籤的對比至少 4.5', cr); await shot(p, 'shift-dup-390'); await s.ctx.close(); }
  { // 多車：選車、讀與寫都帶車號；只有一台車不出現
    const ed = (d, b, U) => { if (d && d.board) { d.board.car = +U.searchParams.get('car') || 1; d.board.cars = [{ no: 1, name: '1車' }, { no: 2, name: '<b>2車</b>' }]; } if (d && d.hourlist) { d.hourlist.cars = 2; (d.hourlist.shifts || []).forEach((x, i) => { x.car = i % 2 + 1; }); } };
    const s = await open({ edit: ed }), { p } = s; await s.shift(); const cars = await p.$$eval('[aria-label="哪一台車"] button', L => L.map(e => e.innerText + '|' + e.getAttribute('aria-pressed')));
    ok(S(cars) === S(['1車|true', '<b>2車</b>|false']) && !await p.$('[aria-label="哪一台車"] b'), '開了兩台車：班表頁可以選車，車名只當成字', cars);
    await p.locator('[aria-label="哪一台車"] button').nth(1).click(); ok(await wait(p, () => { const b = document.querySelectorAll('[aria-label="哪一台車"] button')[1]; return b && b.getAttribute('aria-pressed') === 'true' && !!document.querySelector('.sf-r'); }) && s.gets.some(u => /[?&]car=2&part=board/.test(u) && !/car=1/.test(u)), '選第 2 車：帶 car=2 去讀', s.gets.slice(-2));
    await p.click('[data-fk=c21p5]'); await p.waitForSelector('.dlg input[type=search]'); await s.opt('白川'); await s.yes(); await s.toast(/排好了/); const sp = s.log.filter(b => b.action === 'seat_put').slice(-1)[0];
    await p.click('[data-fk=m23]'); await s.opt('砍掉這一班'); await s.yes(); await s.toast(/砍掉了/); const rc = s.log.filter(b => b.action === 'run_close').slice(-1)[0];
    ok(sp && sp.car === 2 && rc && rc.car === 2, '第 2 車的排位、砍班都帶 car=2', [sp, rc]); await shot(p, 'shift-cars-390');
    ok(await over(p) <= 0 && !(await low(p, TAP)).length, '選車那一列 390：不溢出、至少 44', [await over(p), await low(p, TAP)]);
    await p.click('.back'); await p.waitForSelector('.tile'); ok(/還缺 9 位/.test(await s.txt('[data-sec=shift]')), '首頁的數字仍是第 1 車的（沒有被第 2 車蓋掉）', await s.txt('[data-sec=shift]'));
    await s.sec('hours'); await p.waitForSelector('.hr-t'); await p.click('[data-fk=hm1]'); await p.click('[data-fk=hup3]'); await p.waitForSelector('.hr-s li'); ok(/第 1 車 /.test(await s.txt('.hr-s')) && /第 2 車 /.test(await s.txt('.hr-s')), '時數頁他的班：多車時標出是第幾車', await s.txt('.hr-s')); await s.ctx.close();
    const s1 = await open(); await s1.shift(); ok(!await s1.p.$('[aria-label="哪一台車"]') && s1.gets.every(u => !/car=2/.test(u)), '只有一台車：不出現選車'); await s1.sec('hours'); await s1.p.waitForSelector('.hr-t'); await s1.p.click('[data-fk=hup3]'); await s1.p.waitForSelector('.hr-s li'); ok(!/第 \d 車/.test(await s1.txt('.hr-s')), '只有一台車：他的班不寫第幾車'); await s1.ctx.close(); }
  { // 時數：已完成下點開只有預計班的人要有說明；改過班表回來，他的班要重讀；名字排序的箭頭
    const s = await open({ w: 1280, edit: d => { if (d && d.hourlist && d.hourlist.uid === 'p5') d.hourlist.shifts.forEach(x => { x.done = false; }); } }), { p } = s; await s.sec('hours'); await p.waitForSelector('.hr-t');
    await p.click('[data-fk=hup5]'); ok(await wait(p, () => /還沒有跑完的班。切到「含預計」可以看已經排上的班/.test((document.querySelector('.hr-x') || {}).innerText || '')) && !await p.$('.hr-s'), '已完成下點開只有預計班的人：有說明，不是一條空白', await s.txt('.hr-x')); await shot(p, 'hours-onlyplan-1280');
    await p.click('[data-fk=hm1]'); ok(await wait(p, () => !!document.querySelector('.hr-s li')), '切到含預計就看得到他的班');
    await p.click('[data-fk=hcname]'); const nm = await p.$$eval('.hr-r:not(.hr-h) .nm span', L => L.map(e => e.innerText));
    ok(S(nm) === S(nm.slice().sort()) && /名字 ↑/.test(await s.txt('.hr-r.hr-h')) && await p.$eval('.hr-r.hr-h [aria-sort=ascending]', e => /名字/.test(e.innerText)), '名字由小到大時箭頭朝上、aria-sort 是 ascending', await s.txt('.hr-r.hr-h'));
    await p.click('[data-fk=hcname]'); const nm2 = await p.$$eval('.hr-r:not(.hr-h) .nm span', L => L.map(e => e.innerText)); ok(S(nm2) === S(nm.slice().reverse()) && /名字 ↓/.test(await s.txt('.hr-r.hr-h')), '名字再點一次：反過來、箭頭朝下', nm2);
    const c1 = s.gets.filter(u => /part=hourlist/.test(u) && /uid=p5/.test(u)).length; await s.shift(); await s.sec('hours'); await p.waitForSelector('.hr-t'); await p.click('[data-fk=hup5]'); await p.waitForSelector('.hr-x');
    ok(await wait(p, () => !/載入中/.test(document.querySelector('.hr-x').innerText)) && s.gets.filter(u => /part=hourlist/.test(u) && /uid=p5/.test(u)).length === c1 + 1, '離開再回來：他的班重新讀，不留舊的', [c1, s.gets.filter(u => /uid=p5/.test(u)).length]); await s.ctx.close(); }
  { // QQ 群的排班身分：接了對方的班表一進來就是唯讀；沒接時看不到「確認報名」（那是管理員的）
    const sch = two => (d, b, U) => { if (d && d.role === 'admin' && !b) d.role = 'scheduler'; if (d && d.sheet) delete d.sheet; if (d && d.hourlist) d.hourlist.two = two; };
    const s = await open({ who: 'qq', sel: '.sf-tabs, .tile', edit: sch(true) }), { p } = s; await s.shift(); const t = await s.txt('#sf-two');
    ok(/接了对方的班表，这里只能看/.test(t || '') && /请到对方的班表改/.test(t || '') && await p.$eval('#sf-open', e => e.disabled) && await p.$eval('#sf-close', e => e.disabled) && !await p.$('button.sf-c') && !await p.$('.sf-m') && !await p.$('.sf-w button'), 'QQ 群排班身分＋接了對方的班表：一進來就只能看，寫明去哪裡改', [t, await s.txt('.main')]);
    ok(!s.log.some(b => /^\/(run|swap|signup|batch|cmd)/.test(b._p)) && !s.errs.length && await over(p) <= 0, 'QQ 群排班身分＋兩表：沒有送出任何排班動作', s.log.map(b => b._p)); await shot(p, 'shift-qq-sched-two-390'); await s.ctx.close();
    const s2 = await open({ who: 'qq', sel: '.sf-tabs, .tile', edit: sch(false) }), p2 = s2.p; await s2.shift(); ok(!await p2.$('#sf-two') && !!await p2.$('button.sf-c'), 'QQ 群排班身分、沒接對方的班表：照常可以排');
    await p2.click('[data-fk=m22]'); await p2.waitForSelector('.dlg .sf-o'); const menu = await s2.txt('.dlg'); ok(!/确认报名/.test(menu) && /锁起来/.test(menu) && /代成员报班/.test(menu), 'QQ 群排班身分：沒有「確認報名」（機器人只給管理員）', menu); await p2.click('.dlg .x');
    s2.hook = (b, U, path) => path === '/run' ? [400, { error: '兩表模式：班表以對方的表為準，這裡不能改，請到對方的表改', code: 'two_sheet' }] : undefined;   // 真機器人回的形狀
    await p2.click('#sf-open'); await p2.selectOption('.dlg select >> nth=0', '14'); await p2.selectOption('.dlg select >> nth=1', '18'); await s2.yes(); await s2.toast(/没有成功/); const tt = await s2.txt('#toast');
    ok(s2.posts('/run').length === 1 && (tt.match(/两表模式/g) || []).length === 1 && await wait(p2, () => !!document.getElementById('sf-two') && !document.querySelector('button.sf-c')), '機器人回兩表模式：剩下的不再送、原因只說一次、這一頁改成只能看', [s2.posts('/run').length, tt]); await s2.ctx.close(); }
}

await br.close();
console.log(fail ? '\n' + fail + ' 項失敗' : '\n班表與時數：全部通過'); process.exit(fail ? 1 : 0);
