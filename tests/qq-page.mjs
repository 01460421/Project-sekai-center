/* QQ 群新版的成員網頁（qq.html）。
   node tests/qq-page.mjs         純函式、對比、缺字、舊 iPad 相容、不用 innerHTML（CI 跑這個）
   node tests/qq-page.mjs --web   另外開瀏覽器，機器人是假的：報班、取消、過期、載入失敗、權限、兩個版本互轉
   node tests/qq-page.mjs --web2  第二批：混合身分撤回、換車後的撤回、真實形狀的排名資料、舊裝置沒有 webp、打字中不重畫、奇怪的資料
   環境變數 QQ_SCH＝sch.html 的替代檔；QQ_SHOT＝截圖資料夾（結尾要有 /） */
import fs from 'node:fs'; import vm from 'node:vm'; import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let bad = 0, n = 0; const ok = (v, t) => { n++; if (!v) { bad++; console.log('FAIL ' + t); } };
const js = rd('js/qq.js'), css = rd('css/qq.css'), html = rd('qq.html'), box = {}; box.globalThis = box; vm.runInNewContext(js, box); const K = box.QQKit, J = JSON.stringify;

/* 配色 */
const okAll = (t, tag) => {
  const v = K.vars(t), P = [['ink', 'b1'], ['ink', 'b2'], ['ink', 'b3'], ['ink', 'h1'], ['ink', 'h2'], ['ink', 'h3'], ['ink', 'g1'], ['ink', 'g2'], ['ink', 'm1'], ['ink', 'm2'], ['ink', 'soft'], ['sub', 'soft'], ['sub', 'b1'], ['sub', 'b2'], ['sub', 'b3'], ['sub', 'm1'], ['sub', 'm2'], ['hsub', 'h1'], ['hsub', 'h2'], ['hsub', 'h3']];
  for (const z of [1, 2, 3, 4]) for (const x of 'ab') P.push(['z' + z + 'i', 'z' + z + x], ['ink', 'z' + z + x], ['sub', 'z' + z + x]);
  const w = P.map(([a, b]) => [K.contrast(v[a], v[b]), a, b]).sort((a, b) => a[0] - b[0])[0]; ok(w[0] >= 4.5, `${tag} 對比 ${w[0].toFixed(2)} ${w[1]}/${w[2]}`); return w[0];
};
let low = 99; for (const p of K.PRE) { ok(K.idOf(K.fix(p)) === p.id && J(K.fix(p).hero) === J(p.hero) && J(K.fix(p).bg) === J(p.bg), p.name + ' 不該被夾動'); low = Math.min(low, okAll(K.fix(p), p.name)); }
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, rc = () => '#' + ('00000' + Math.floor(rnd() * 16777216).toString(16)).slice(-6);
for (let i = 0; i < 400; i++) { const t = K.fix({ bg: [rc(), rc(), rc()], hero: [rc(), rc(), rc()], hues: [1, 2, 3, 4].map(() => rnd() * 900 - 300) }); low = Math.min(low, okAll(t, '亂數 ' + i)); ok(J(K.fix(t)) === J(t) || K.fix(t).hero.every((c, j) => Math.abs(K.toHsl(c)[2] - K.toHsl(t.hero[j])[2]) < .01), '夾過一次再夾不能跑掉'); low = Math.min(low, okAll(K.pale(t), '淡 ' + i), okAll(K.turn(t, 47), '換 ' + i)); }
for (const x of [null, 3, 'red', {}, [], { bg: ['#fff', '#fff', '#fff'], hero: ['#ffffff', '#ffffff', '#ffffff'], hues: [1, 2, 3, 4] }, { bg: null, hero: ['url(x)', '#ffffff', '#ffffff'], hues: [1, 2, 3, 4] }, { bg: null, hero: ['#ffffff', '#ffffff', '#ffffff'], hues: [1, NaN, 3, 4] }]) ok(K.fix(x) === null, '壞的配色要不收 ' + J(x));
ok(K.fix('sea').name === '海边' && K.fix({ bg: null, hero: K.PRE[0].hero, hues: K.PRE[0].hues }).name === '糖果', '代號與沒給背景');
for (const [t, w] of [['海边，清爽一点', '海边'], ['晚霞', '晚霞'], ['抹茶', '薄荷'], ['推kaito', 'kaito'], ['真冬', '真冬'], ['随便', null], ['', null]]) ok((K.guess(t) || { name: null }).name === w, `「${t}」→ ${w}`);
ok(K.fromAi({ unsure: true }) === null && K.fromAi({ color: 'mint' }).name === '薄荷' && K.fromAi({ theme: { bg: K.PRE[1].bg, hero: K.PRE[1].hero, hues: K.PRE[1].hues } }).name === '海边', 'AI 回來的東西');

/* 時段、周回 */
ok(J(K.ranges(['23:00', '20:00', '21:00'])) === '[[20,22],[23,24]]' && K.span(23, 24) === '23-24', '時段合併');
const T0 = 1.8e9, tr = (dt, ds) => K.points({ t0: T0, s0: 0, dt, ds }), rep = (n, v) => Array(n).fill(v), H12 = rep(360, 120), M12 = rep(360, 70000);
/* 數字要跟機器人 rank_sources.analyze() 一樣（2026-12-30 用 321 組真實與亂數軌跡逐項比過，全部相同） */
const day = K.loops(tr(rep(780, 120), rep(780, 70000)), T0 + 780 * 120); ok(day.h1.n === 30 && day.h24.n === 720 && day.h1.sp === 2100000 && day.avg === 70000 && day.bars.every(v => v === 30), '一小時 30 場 ' + J([day.h1, day.h24]));
const dbl = K.loops(tr(H12.concat([240, 120]), M12.concat([140000, 500])), T0 + 360 * 120 + 360); ok(dbl.last === 70000 && dbl.max === 70000 && dbl.h1.n === 29, '兩場併一次要拆開、太小的不算 ' + J([dbl.last, dbl.max, dbl.h1]));
const gap = K.loops(tr(H12.concat([10800], rep(10, 120)), M12.concat([6300000], rep(10, 70000))), T0 + 360 * 120 + 12000); ok(gap.h1.sp === null && gap.h1.n === null && gap.bars.filter(v => v === null).length >= 3 && Math.max(...gap.bars) <= 31, '記錄斷三小時：那段不知道，不能全算進一小時 ' + J(gap));
const few = K.loops(tr(rep(20, 120), rep(20, 70000)), T0 + 2400); ok(few.h1.sp === null && few.h24.sp === null, '記錄不夠長就不給時速'); ok(K.loops(tr(H12, M12), T0 + 43200 + 9000).late === T0 + 43200 && K.loops(tr(H12, M12), T0 + 43200 + 9000).h1.n === null, '太舊的記錄不能當成休息');
ok(K.points({ t0: T0 * 1000, s0: 1, dt: [120000], ds: [5] })[1][0] === T0 + 120 && !K.points({ t0: 'x', s0: 1, dt: [1], ds: [1] }).length && !K.points({ t0: 1, s0: 1, dt: [1, 2], ds: [1] }).length, '毫秒、壞的軌跡');
const pe = K.person({ rankData: { rank: 2, score: 9, userId: 'a' }, userData: { name: 'Aoi' } }); ok(pe.rank === 2 && pe.score === 9 && pe.uid === 'a' && pe.name === 'Aoi' && K.person(null).rank === 0, '玩家資料的形狀'); ok(K.wan(2089000) === '208.9万' && K.wan(12345678) === '1235万', '萬');

/* 檔案規矩 */
ok(!/innerHTML|outerHTML|insertAdjacent|document\.write|\beval\(/.test(js), '不能用 innerHTML'); ok(!/\?\?|\?\.[a-zA-Z(\[]|\(\?<[=!]|\.at\(|findLast|structuredClone|replaceAll|=>|\blet \b|\bconst \b|`/.test(js), '舊 iPad 不認得的寫法');
ok(!/\p{Extended_Pictographic}/u.test((js + html + css).replace(/[0-9#*©®™]/g, '')), '不能有 emoji'); ok(/name="robots" content="noindex/.test(html) && /name="referrer" content="no-referrer"/.test(html) && !/<script(?![^>]*src=)/.test(html) && !/ on\w+=/.test(html), 'noindex、referrer、沒有行內程式');
ok(!/qqg_[A-Za-z0-9]{6}|sk-|\b\d{9,}\b/.test(js.replace(/0123456789|'1234567890'/g, '')), '沒有寫死群號或金鑰'); for (const m of js.matchAll(/pig\('([^']+)'/g)) ok(fs.existsSync(path.join(ROOT, 'img/pig', m[1] + '.webp')), '小豬 ' + m[1]);
const cover = new Set(); for (const m of rd('img/helper/NekoHand.css').matchAll(/unicode-range:([^;}]+)/g)) for (const x of m[1].split(',')) { const [a, b] = x.trim().replace(/^U\+/i, '').split('-'); for (let c = parseInt(a, 16); c <= parseInt(b || a, 16); c++) cover.add(c); }
const words = [...js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\/\/ .*$/gm, '').replace(/re: \/[^/]*\//g, '').replace(/var (CHAR|LIKE|NOCAR)[\s\S]*?;\n/g, '')].filter(c => /[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/.test(c)), miss = [...new Set(words)].filter(c => !cover.has(c.codePointAt(0)));
console.log('最低對比 ' + low.toFixed(2) + '；NekoHand 沒有的字：' + (miss.join('') || '無'));

if (process.argv.some(a => /^--web2?$/.test(a))) await web(process.argv.includes('--web2'));
console.log(bad ? `qq-page：${bad} 項沒過（共 ${n}）` : `qq-page：全部通過（${n}）`); process.exit(bad ? 1 : 0);

async function web(second) {
  const { chromium } = createRequire(import.meta.url)('playwright'), TY = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', woff2: 'font/woff2', svg: 'image/svg+xml' }, SHOT = process.env.QQ_SHOT || '';
  let F, log; const day = i => new Date(Date.now() + 288e5 + i * 864e5).toISOString().slice(0, 10);
  const reset = o => { log = []; const seat = k => [2, 3, 4, 5].map(i => ({ pos: 'p' + i, name: i - 2 < k ? 'Aoi ' + i : null, role: 'pusher', bonus: i - 2 < k ? 3.88 : 0 })); F = Object.assign({ role: 'member', style: 'neko', full: false, fail: {}, mine: {}, rows: { 18: seat(2), 19: seat(3), 20: seat(4), 21: seat(1) }, lock: [], theme: null, open: true }, o); };
  const state = () => { const d = day(1), me = []; const rows = Object.keys(F.rows).map(h => { const s = JSON.parse(J(F.rows[h])), m = F.mine[h]; if (m === 'wait') me.push({ hour: h + ':00', seat: null, waitlist: true }); else if (m) { me.push({ hour: h + ':00', seat: m }); s.find(x => x.pos === m).name = 'Aoi'; } return { hour: h + ':00', car_type: '蝦', locked: F.lock.includes(+h), seats: s, applicants: 0, waitlist: m === 'wait' ? ['Aoi'] : [], p1: { name: 'Aoi 1' } }; });
    const st = { guild: '猪窝', today: day(0), role: F.role, days: [{ date: d, rows }], me: { [d]: me }, cars: F.cars || [{ no: 1, name: '一車' }], car: 1, schedule_open: F.open, signup_admin_only: false, runner_self_signup: !!F.run, me_runner: !!F.run, runner_same_slot: 'ask', settings: {}, settings_meta: [], sections: [] }; if (F.style) st.settings.qq_bot_style = F.style; if (F.theme) st.settings.qq_bot_theme = F.theme; if (F.name) st.settings.qq_bot_name = F.name; if (F.badDays) st.days = [{ date: d, rows: [null] }]; return st; };
  const srv = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'), p = u.pathname; let body = ''; q.on('data', c => body += c); q.on('end', () => {
    const send = (s, o, t) => { r.writeHead(s, { 'content-type': t || 'application/json', 'access-control-allow-origin': '*' }); r.end(typeof o === 'string' || Buffer.isBuffer(o) ? o : J(o)); };
    if (/^\/(car|nekoai|haruki)/.test(p)) {
      const b = body ? JSON.parse(body) : null; log.push({ p, q: u.search, b, t: q.headers['x-car-link'] }); if (F.fail[p]) return F.fail[p] === 'drop' ? q.socket.destroy() : send(F.fail[p][0], { error: F.fail[p][1], message: F.fail[p][2] });
      if (p === '/car/link/car/me') return send(200, { guilds: [{ gid: 'g-test', name: '猪窝', role: F.role, cars: [{ no: 1, name: '一車' }] }] }); if (p === '/car/link/state') return send(200, state()); if (p === '/car/link/me') return send(200, { name: 'Aoi' }); if (p === '/car/link/members') return send(200, { members: [{ name: 'Aoi', bonus: 3.88 }] });
      if (p === '/car/link/signup') { const o = { ok: true, done: [], skip: [], why: [], name: 'Aoi' }; for (const x of b.hours) { const h = parseInt(x); if (b.action === 'cancel') { if (F.mine[h] && !F.lock.includes(h)) { delete F.mine[h]; o.done.push(x); } else o.skip.push(x); } else { const s = F.rows[h].find(y => !y.name); F.mine[h] = s ? s.pos : 'wait'; o.done.push(x); } } return send(200, o); }
      if (p === '/car/link/cmd') return send(200, { ok: true, text: '收到 ' + b.cmd }); if (p === '/car/api/sheet') return F.sheet ? send(200, { sheet_id: 'x', url: F.sheet }) : send(403, { error: 'forbidden' });
      if (p === '/car/api/neko') { F.theme = b.data.color; return send(200, { ok: true, style: { base: { color: F.theme } } }); }
      const ru = /^\/haruki\/event\/live\/(top100|border|user\/(.+))$/.exec(p); if (ru && F.rank) return ru[1] === 'top100' ? send(200, F.rank.top) : ru[1] === 'border' ? send(200, { player_border_rankings: [] }) : F.rank.users[ru[2]] ? send(200, F.rank.users[ru[2]]) : send(404, { error: 'not_tracked' });
      if (p === '/nekoai') return send(200, `event: look\ndata: ${J({ set: F.ai || { unsure: true } })}\n\nevent: done\ndata: {}\n\n`, 'text/event-stream'); return send(404, { error: 'not_found' });
    }
    try { const f = p === '/sch.html' && process.env.QQ_SCH ? process.env.QQ_SCH : path.join(ROOT, decodeURIComponent(p)); send(200, fs.readFileSync(f), TY[f.split('.').pop()] || 'application/octet-stream'); } catch (e) { send(404, ''); }
  }); }).listen(0); await new Promise(f => srv.once('listening', f));
  const B = 'http://127.0.0.1:' + srv.address().port, A = '?api=' + encodeURIComponent(B), tok = e => Buffer.from(J({ n: 'Aoi', c: 1, g: 'x', e: Math.floor(Date.now() / 1000) + (e == null ? 3600 : e) })).toString('base64url') + '.sig';
  const br = await chromium.launch(); const open = async (page, o = {}) => { const c = await br.newContext({ viewport: { width: o.w || 390, height: 844 } }), p = await c.newPage(); p.errs = []; p.nav = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('framenavigated', f => p.nav.push(f.url())); if (o.block) await p.addInitScript(() => { Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('blocked'); } }); Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); }); await p.route(u => !u.href.startsWith(B) && /^http/.test(u.href), r => r.abort()); await p.goto(B + page + (page.includes('?') ? '&' + A.slice(1) : A) + (o.tok === null ? '' : '#t=' + (o.tok || tok()))); return p; };
  const has = (p, t) => p.waitForFunction(x => document.body.innerText.includes(x), t, { timeout: 6000 }).then(() => true, () => false), shot = (p, k) => SHOT ? p.evaluate(() => document.fonts.ready).then(() => p.screenshot({ path: SHOT + 'q_' + k + '_390.png' })) : null, end = async (p, t) => { ok(!p.errs.length, t + ' 頁面錯誤 ' + p.errs); await p.context().close(); };
  const tile = (p, h) => p.click(`.t[data-k$="|${h}:00"]`), posts = u => log.filter(x => x.p === u);
  try {
    if (second) await more(); else await main();
  } catch (e) { ok(false, '中斷：' + String(e.stack || e).slice(0, 900)); } finally { await br.close(); srv.close(); }

  async function more() {
    let p; const two = [{ no: 1, name: '一車' }, { no: 2, name: '二車' }], txt = q => q.innerText('#app'), until = async f => { for (let i = 0; i < 60; i++) { if (await f()) return true; await p.waitForTimeout(100); } return false; };
    /* 一次取消推手與 S6 兩種班，撤回要兩種都報回去、身分不變 */
    reset({ mine: { 18: 'p4', 21: 'p3' } }); F.rows[18][2].role = 's6'; p = await open('/qq.html'); await has(p, '下一班'); await tile(p, 18); await tile(p, 21); await p.click('[data-k=cut]'); await has(p, '取消好了'); log.length = 0; await p.click('[data-k=undo]');
    ok(await until(() => posts('/car/link/signup').length === 2), '混合身分撤回要送兩次 ' + posts('/car/link/signup').length); ok(posts('/car/link/signup').map(x => x.b.role + x.b.hours).sort().join() === 'pusher21:00,s618:00', '撤回的身分 ' + J(posts('/car/link/signup').map(x => x.b))); await p.waitForTimeout(400); ok(F.mine[18] && F.mine[21], '兩班都回來'); await end(p, '混合撤回');
    /* 有一種身分報不回去：不能說撤回好了 */
    reset({ mine: { 18: 'p4' } }); p = await open('/qq.html'); await has(p, '下一班'); await tile(p, 18); await p.click('[data-k=cut]'); await has(p, '取消好了'); F.fail['/car/link/signup'] = [502, 'bot_timeout']; await p.click('[data-k=undo]'); ok(await has(p, '没有成功'), '撤回失敗要說'); ok(!/撤回好了/.test(await p.innerText('body')), '撤回失敗不能說好了'); await end(p, '撤回失敗');
    /* 報完就換車：撤回不能送到另一台車 */
    reset({ cars: two }); p = await open('/qq.html'); await has(p, '还没有班'); await tile(p, 18); await p.click('[data-k=go]'); await has(p, '报好了'); await p.click('[data-k=car2]'); await p.waitForTimeout(500); log.length = 0; if (await p.isVisible('[data-k=undo]')) { await p.click('[data-k=undo]'); await p.waitForTimeout(500); } ok(!posts('/car/link/signup').some(x => x.b.car === 2), '換車後的撤回送到別台車'); await end(p, '換車撤回');
    /* 排名：跟本站 /haruki/event/live/user 一樣的形狀（current.rankData／userData，沒有 prev） */
    const now = Math.floor(Date.now() / 1000), id = 'ab'.repeat(32), who = (rank, score, uid) => ({ rankData: { timestamp: now, userId: uid, score, rank }, userData: { userId: uid, name: 'Aoi ' + rank } }), N = 780, dt = Array(N).fill(120), ds = Array(N).fill(70000), sc = 1000 + N * 70000, at = h => new Date((now + h * 3600) * 1000).toISOString();
    const mk = (end, trace, cur) => ({ top: { id: 1, name: '活动', start_at: at(-90), aggregate_at: at(end), player_top_100_rankings: [1, 2, 3].map(r => ({ rank: r, score: sc + (2 - r) * 500000, name: 'Aoi ' + r, user_id: r === 2 ? id : 'cd'.repeat(31) + '0' + r })) }, users: { 7654321: { id: 1, start_at: at(-90), aggregate_at: at(end), tracked: true, ranked: true, fetched_at: now, current: cur || who(2, sc, id), next: who(3, sc - 500000, 'x'), trace, profile: { name: 'Aoi 2' } } } });
    const go = async (R, w) => { reset({ rank: R }); p = await open('/qq.html', { w }); await has(p, '还没有班'); await p.click('[data-k=n-rank]'); await p.fill('[data-k=pid]', '7654321'); await p.click('button:has-text("看排名")'); await p.waitForSelector('.hero'); await p.waitForTimeout(500); return txt(p); };
    let t = await go(mk(20, { t0: now - N * 120, s0: 1000, dt, ds }), 360); ok(/T2/.test(t) && !/榜外/.test(t) && t.includes('54,601,000'), '名次與分數'); ok(/离 T1/.test(t) && /领先 T3/.test(t) && (t.match(/50\.0万/g) || []).length === 2, '前後名次 ' + t.slice(0, 400)); ok(/210\.0万/.test(t) && /近 12 小时周回/.test(t), '時速'); ok(await p.$('.rk.me'), '榜上標出自己'); await shot(p, '排名真实形状'); await end(p, '排名');
    t = await go(mk(-20, { t0: now - N * 120, s0: 1000, dt, ds })); ok(/T2/.test(t) && /离 T1/.test(t) && !/时速/.test(t), '結算後只留分數與前後名次'); await end(p, '結算後');
    t = await go(mk(20, { t0: now - 600 * 120 - 10800, s0: 1000, dt: Array(590).fill(120).concat([10800], Array(10).fill(120)), ds: Array(590).fill(70000).concat([6300000], Array(10).fill(70000)) })); ok(await p.innerText('.k.bl span b') === '—', '中間斷了三小時，不能把那段算進一小時 ' + t.slice(0, 200)); await end(p, '斷線的軌跡');
    t = await go(mk(20, null, null)); ok(/T2/.test(t) && /算不出来/.test(t), '沒有軌跡'); await end(p, '沒有軌跡');
    /* 打中文打到一半，資料更新不能把輸入框換掉 */
    reset(); p = await open('/qq.html'); await has(p, '还没有班'); await p.click('[data-k=n-me]'); await p.click('.card .go.alt'); await p.focus('[data-k=gn]'); await p.evaluate(() => { const i = document.querySelector('[data-k=gn]'); i.__keep = 1; i.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })); }); F.mine[18] = 'p4'; await p.waitForTimeout(3700); ok(await p.evaluate(() => !!document.querySelector('[data-k=gn]').__keep), '選字時不重畫'); await p.evaluate(() => document.querySelector('[data-k=gn]').dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))); ok(await until(async () => /P4/.test(await txt(p))), '選完字補畫'); await end(p, '選字');
    /* 讀不了 webp 的舊 iPad：不能出現破圖框 */
    reset(); { const c = await br.newContext({ viewport: { width: 390, height: 844 } }); p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.route(/\.webp$/, r => r.fulfill({ status: 200, contentType: 'image/webp', body: 'x' })); await p.goto(B + '/qq.html' + A + '#t=' + tok()); await has(p, '还没有班'); await p.waitForTimeout(400); ok(await p.evaluate(() => [...document.images].every(i => i.naturalWidth || getComputedStyle(i).visibility === 'hidden' || getComputedStyle(i).display === 'none')), '圖讀不了要藏起來'); await end(p, '沒有 webp'); }
    /* 群名：設定頁與圖用的名字優先，危險字元只當文字 */
    reset(); F.name = '<img src=x onerror=alert(1)>猪窝' + '很长'.repeat(20); p = await open('/qq.html', { w: 360 }); ok(await has(p, '<img src=x') && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '長群名、像標籤的群名'); await end(p, '群名');
    /* 機器人給了看不懂的班表：畫面要說，之後正常了要能自己恢復 */
    reset({ badDays: true }); p = await open('/qq.html'); ok(await until(async () => /没加载出来|还没开班|再试|接下来没有时段了/.test(await txt(p))), '壞資料要有畫面'); F.badDays = false; if (await p.isVisible('.gate .go')) await p.click('.gate .go'); ok(await until(async () => /18-19/.test(await txt(p))), '恢復'); F.badDays = true; await p.waitForTimeout(3600); F.badDays = false; F.mine[18] = 'p4'; ok(await until(async () => /P4/.test(await txt(p))), '中途一次壞資料之後還會繼續更新'); await end(p, '壞資料');
  }

  async function main() {
    reset(); let p = await open('/qq.html'); ok(await has(p, '下一班') || await has(p, '还没有班'), '載入'); ok(!/#|sig/.test(p.url()), 'token 要從網址拿掉 ' + p.url()); ok(log.every(x => /^\/haruki/.test(x.p) || /\.sig$/.test(x.t || '')), '每個請求都帶連結');
    ok(!(await p.innerText('body')).includes('设置'), '成員沒有設置'); await tile(p, 18); await tile(p, 19); await p.click('[data-k=go]'); ok(await has(p, '报好了'), '報班成功'); ok(J(posts('/car/link/signup')[0].b.hours) === '["18:00","19:00"]' && posts('/car/link/signup')[0].b.role === 'pusher', '報班送出的內容'); await shot(p, '报好了');
    await p.click('[data-k=undo]'); ok(await has(p, '撤回好了') && !F.mine[18], '撤回'); await tile(p, 20); await p.click('[data-k=rs6]'); await p.click('[data-k=go]'); ok(await has(p, '先候补') && F.mine[20] === 'wait', '滿了排候補'); ok(posts('/car/link/signup').slice(-1)[0].b.role === 's6', 'S6 身分');
    await p.click('[data-k=n-me]'); await p.click('.mine button'); await p.click('.dlg .cut'); ok(await has(p, '取消好了') && !F.mine[20], '我的頁取消'); await shot(p, '取消好了'); ok(!(await p.innerText('#app')).includes('设置'), '成員「我的」沒有設置'); await end(p, '報班');

    reset({ mine: { 18: 'p4' }, lock: [18, 21] }); p = await open('/qq.html'); await has(p, '锁'); ok(await p.isDisabled('.t[data-k$="|21:00"]') && await p.isDisabled('.t[data-k$="|18:00"]'), '鎖住的不能點'); await tile(p, 19); F.fail['/car/link/signup'] = 'drop'; await p.click('[data-k=go]'); ok(await has(p, '不确定有没有送到'), '送出斷線'); await shot(p, '送出断线'); F.fail = { '/car/link/signup': [400, '找不到成員'] }; await p.click('[data-k=go]'); ok(await has(p, '登记倍率'), '沒登記的提示');
    F.fail = {}; F.rows[19] = F.rows[20]; await p.waitForTimeout(3600); ok(!(await p.$('[data-k=go]')), '被報滿就取消勾選'); F.fail['/car/link/state'] = [502, 'bot_unreachable']; ok(await has(p, '更新没成功') && await p.$('.grid'), '更新失敗保留舊班表'); F.fail['/car/link/state'] = [401, 'link_expired']; ok(await p.waitForFunction(() => /过期/.test(document.body.innerText), 0, { timeout: 12000 }).then(() => 1, () => 0), '用到一半過期'); await end(p, '鎖定與失敗');

    reset(); p = await open('/qq.html', { tok: tok(-9) }); ok(await has(p, '链接过期了') && !log.length, '過期的連結不送請求'); await shot(p, '过期'); await end(p, '過期'); p = await open('/qq.html', { tok: null }); ok(await has(p, '没有带到'), '沒有連結'); await end(p, '沒連結'); p = await open('/qq.html', { tok: 'abc' }); ok(await has(p, '不能用'), '壞連結'); await end(p, '壞連結');
    reset({ fail: { '/car/link/state': [502, 'bot_timeout'] } }); p = await open('/qq.html'); ok(await has(p, '班表没加载出来') && await has(p, '用原本的网页'), '載入失敗'); await shot(p, '载入失败'); F.fail = {}; await p.click('.gate .go'); ok(await has(p, '还没有班'), '再試一次'); await end(p, '載入失敗');
    reset({ rows: {} }); p = await open('/qq.html', { block: true }); ok(await has(p, '还没有班'), 'storage 被擋也能用'); await end(p, '擋 storage');

    reset({ role: 'admin', ai: { theme: { bg: ['#101010', '#ffffff', '#dff3f8'], hero: ['#000080', '#a9ccff', '#ffd2b8'], hues: [200, 175, 35, 215] } } }); p = await open('/qq.html'); await p.click('[data-k=n-me]'); ok(await has(p, '设置'), '管理員有設置'); await shot(p, '管理员'); await p.click('[data-k="s换颜色"]'); await p.fill('[data-k=ask]', '深海'); await p.click('[data-k=send]'); ok(await has(p, '配好了'), 'AI 配色'); ok(posts('/nekoai')[0].b.look.step === 'theme', 'AI 的請求');
    await p.click('[data-k=use]'); ok(await has(p, '换好了'), '套用'); const sv = posts('/car/api/neko')[0].b; ok(sv.action === 'style' && sv.gid === 'g-test' && K.toHsl(sv.data.color.hero[0])[2] >= .77, '存進去的是修正過的 ' + J(sv)); await p.click('[data-k="s换颜色"]'); F.fail['/nekoai'] = [503, 'ai_off']; await p.fill('[data-k=ask]', '薄荷'); await p.click('[data-k=send]'); ok(await has(p, '连不上 AI'), 'AI 不能用'); await shot(p, 'AI不能用'); F.fail['/car/api/neko'] = [403, 'forbidden']; await p.click('[data-k=use]'); ok(await has(p, '没有存成功'), '存失敗'); await p.click('button.badge'); await p.click('.dlg .cut');
    await p.click('[data-k="s图片与文字"]'); await p.waitForURL(/helper\.html/); ok(/helper\.html/.test(p.url()), '連到設定頁'); await p.context().close();

    reset({ run: true, cars: [{ no: 1, name: '一車' }, { no: 2, name: '二車' }], sheet: 'https://docs.google.com/spreadsheets/d/x' }); const cmd = () => (posts('/car/link/cmd').slice(-1)[0] || { b: {} }).b.cmd, wait = async t => { for (let i = 0; i < 40 && cmd() !== t; i++) await p.waitForTimeout(100); ok(cmd() === t, '指令 ' + t + ' 實際 ' + cmd()); }, D = day(1);
    p = await open('/qq.html'); await tile(p, 18); await tile(p, 19); await p.click('[data-k=rsup]'); await p.click('[data-k=go]'); await wait('/外援 18-20 ' + D); ok(await has(p, '外援报好了'), '外援'); await p.click('[data-k=undo]'); await wait('/x 18-20 ' + D); await has(p, '撤回好了');
    await tile(p, 18); await tile(p, 21); await p.click('[data-k=rrun]'); await p.selectOption('[data-k=mode]', '同车'); await p.click('[data-k=go]'); await wait('/r 18-19,21-22 ' + D + ' 同车'); await has(p, '你开车');
    await p.click('[data-k=n-board]'); ok(await p.waitForFunction(() => /docs\.google/.test((document.querySelector('a.go') || {}).href || ''), 0, { timeout: 4000 }).then(() => 1, () => 0), '表格連結'); for (const [k, c] of [['还缺谁', '/缺 ' + D], ['我的班表', '/我的班表 文字'], ['我的时数', '/时数 我的'], ['排班规则', '/排班规则']]) { await p.click('[data-k="q' + k + '"]'); await wait(c); ok(await has(p, '收到 ' + c), '查詢結果 ' + c); await p.keyboard.press('Escape'); }
    await p.click('[data-k=n-me]'); await p.click('.card .go.alt'); await p.fill('[data-k=gh]', '9'); ok(await p.isDisabled('.card .two .go:not(.alt)') && await has(p, '1.18'), '倍率太大不能存'); await p.fill('[data-k=gh]', '3.88'); await p.fill('[data-k=gs]', '3.7'); await p.fill('[data-k=gp]', '40'); await p.click('.card .two .go:not(.alt)'); await wait('/登记 Aoi h3.88/s3.7/p40万'); ok(await has(p, '登记好了'), '登記');
    await p.click('[data-k=n-sign]'); await p.click('[data-k=car2]'); await p.waitForTimeout(600); ok(log.some(x => x.p === '/car/link/state' && /car=2/.test(x.q)), '換車'); await end(p, '指令');

    const sch = process.env.QQ_SCH ? fs.readFileSync(process.env.QQ_SCH, 'utf8') : rd('sch.html');
    if (!/function toNeko\(/.test(sch)) console.log('sch.html 還沒貼分流，互轉只測 qq.html 這一半');
    for (const [style, role] of [['classic', 'admin'], ['', 'member']]) { reset({ style, role }); p = await open('/qq.html'); await p.waitForURL(/sch\.html/); await p.waitForTimeout(3500); ok(/sch\.html/.test(p.url()) && p.nav.filter(u => /\.html/.test(u)).length <= 5, `原版群（${role}）回 sch.html 並停住 ` + p.nav.length); ok(log.filter(x => x.p === '/car/link/state').slice(-1)[0].t, 'token 有帶過去'); await shot(p, '原版群_' + role); await end(p, '原版群'); }
    if (/function toNeko\(/.test(sch)) {
      for (const block of [false, true]) { reset(); p = await open('/sch.html', { block }); ok(await p.waitForURL(/qq\.html/, { timeout: 6000 }).then(() => 1, () => 0) && await has(p, '还没有班'), 'neko 群轉到 qq.html' + (block ? '（storage 被擋）' : '')); await end(p, 'sch→qq'); }
      reset({ style: 'classic' }); p = await open('/sch.html'); await p.waitForTimeout(3600); ok(/sch\.html/.test(p.url()), '原版群留在 sch.html'); F.style = 'neko'; ok(await p.waitForURL(/qq\.html/, { timeout: 8000 }).then(() => 1, () => 0), '開著時換成新版'); await has(p, '还没有班'); F.style = 'classic'; ok(await p.waitForURL(/sch\.html/, { timeout: 8000 }).then(() => 1, () => 0), '開著時換回原版'); await p.waitForTimeout(3600); ok(/sch\.html/.test(p.url()) && !/stay/.test(p.url()), '停在 sch.html，網址沒有 stay ' + p.url()); await end(p, '切換');
      reset({ fail: { '/car/link/state': [502, 'bot_unreachable'] } }); p = await open('/sch.html'); await p.waitForTimeout(3000); ok(/sch\.html/.test(p.url()), '讀取失敗留在 sch.html'); await end(p, '讀取失敗');
      reset({ role: 'admin' }); p = await open('/qq.html'); await p.click('[data-k=n-me]'); await p.click('[data-k="s排座位"]'); await p.waitForURL(/sch\.html/); await p.waitForTimeout(3600); ok(/manage=1/.test(p.url()) && await p.isVisible('#mgBox'), '辦管理：留在 sch.html 並開在排座位'); await shot(p, '管理入口'); await end(p, '管理');
      /* 兩邊看法不一致（sch 讀到 neko、qq 讀到 classic）也不能一直跳 */
      reset(); let k = 0; const real = state; p = await open('/sch.html'); F.style = 'classic'; await p.waitForTimeout(7000); ok(p.nav.filter(u => /\.html/.test(u)).length <= 8, '不一致時不會一直跳 ' + p.nav.length); await p.context().close();
    }
  }
}
