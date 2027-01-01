/* 自備金鑰接進 hi.js 之後的整合測試（單看模組的在 hi-byok.mjs）。供應商與 Claude 都是假的，金鑰是假的，不連網。
   用法：node worker/test/hi-byok-chat.mjs */
import { handleHi, _resetHi, toolset } from '../src/hi.js';
import { fakeD1, fakeDO, fakeTracker, fakeClaude } from './hi-fake.mjs';
import { _resetWho } from '../src/hi-who.js';
import { _resetData } from '../src/hi-data.js';
let fail = 0; const ok = (c, n, x) => { if (!c) fail++; console.log((c ? '  ✓ ' : '  ✕ ') + n, c || x === undefined ? '' : JSON.stringify(x).slice(0, 700)); };
const KEY = 'fake-KEY-not-real-0123456789-QwErTyUiOp-zz9Q', PNG = 'iVBORw0KGgoAAAANSUhEUgFAKEPIC', logs = []; console.error = (...a) => logs.push(a.join(' '));
const BOB = { id: 'bob', name: 'Bob', google_sub: 'G', is_admin: 0, status: 'approved' }, AMY = { id: 'amy', name: 'Amy', google_sub: 'H', is_admin: 0, status: 'approved' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let env, sq, api, out, script;
function reset(v = {}) {
  _resetHi(); _resetWho(); _resetData(); const d = fakeD1(); sq = d.sq; api = fakeClaude(); out = []; script = () => say('好');
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url)), h = new Headers(init.headers);
    if (u.hostname === 'api.openai.com' || u.hostname === 'openrouter.ai') {
      const body = init.body ? JSON.parse(new TextDecoder().decode(init.body)) : null; out.push({ url: u.href, auth: h.get('authorization'), site: JSON.stringify([...h]).includes('k-site'), body });
      if (!body) return new Response('{}'); const r = await script(body, out.length); if (r instanceof Response) return r;
      const e = new TextEncoder(); return new Response(new ReadableStream({ async start(c) { let dead = false; if (init.signal) init.signal.addEventListener('abort', () => { dead = true; try { c.error(new Error('aborted')); } catch (q) {} }); for (const x of r) { if (dead) return; if (x === 'hang') return; if (x.wait) { await sleep(x.wait); continue; } c.enqueue(e.encode('data: ' + JSON.stringify(x) + '\n\n')); } if (!dead) c.close(); } }), { headers: { 'content-type': 'text/event-stream' } });
    }
    if (h.get('x-api-key') === KEY) throw new Error('金鑰送錯主機'); return api.fetch(url, init);
  };
  env = { DB: d.db, ANTHROPIC_API_KEY: 'k-site', SITE_BASE: 'https://project-sekai-center.com', TRACKER: fakeTracker(), HI_ACCESS: 'open', SESSION_SECRET: 's'.repeat(40), ...v }; env.HI_CHAT = fakeDO(env);
}
const end = { type: 'response.completed', response: { usage: { input_tokens: 1000, output_tokens: 100 } } };
const say = t => [{ type: 'response.output_text.delta', output_index: 0, delta: t }, end];
const use = (name, input) => [{ type: 'response.output_item.done', output_index: 0, item: { type: 'reasoning', id: 'r', encrypted_content: 'ENC-SECRET' } }, { type: 'response.output_item.done', output_index: 1, item: { type: 'function_call', call_id: 'c' + Math.random().toString(36).slice(2), name, arguments: JSON.stringify(input) } }, end];
let jar = '';
async function call(user, method, path, body, headers = {}, cf) {
  const u = new URL('https://games.test' + path), q = new Request(u, { method, headers: { Origin: env.SITE_BASE, 'cf-connecting-ip': '203.0.113.9', ...(user ? {} : { cookie: jar }), ...headers }, body: body && JSON.stringify(body) }); if (cf) Object.defineProperty(q, 'cf', { value: cf }); const r = await handleHi(q, env, u, async () => user);
  if (!user && r.headers.get('set-cookie')) jar = r.headers.get('set-cookie').split(';')[0]; return r;
}
const J = async p => { const r = await p; return [r.status, await r.json().catch(() => null)]; };
const SSE = async p => { const r = await p; if (!/event-stream/.test(r.headers.get('content-type'))) return { status: r.status, json: await r.json() }; const raw = await r.text(); const ev = raw.split('\n\n').filter(x => x.startsWith('event:')).map(x => { const [a, b] = x.split('\n'); return [a.slice(7), JSON.parse(b.slice(6))]; }); return { raw, ev, done: (ev.find(e => e[0] === 'done') || [])[1], err: (ev.find(e => e[0] === 'error') || [])[1] }; };
const chat = async (u = BOB, grade = 2) => (await J(call(u, 'POST', '/hi/chats', { char: 'miku', grade })))[1].id;
const calm = () => sq.exec('UPDATE hi_usage SET t0 = 0'), mine = { provider: 'openai', key: KEY };
const send = (id, text, o = {}, u = BOB, h) => (calm(), SSE(call(u, 'POST', `/hi/chats/${id}/send`, { text, byok: mine, ...o }, h)));
const text = v => v.parts.filter(p => p.t === 'text').map(p => p.text).join('');
const dump = () => JSON.stringify(sq.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => sq.prepare(`SELECT * FROM "${t.name}"`).all()));
const clean = extra => ![dump(), logs.join(), extra || ''].some(s => s.includes(KEY) || /QwErTy|zz9Q/.test(s));

reset({ ANTHROPIC_API_KEY: '' });
let id = await chat(), r = await send(id, '你好'); ok(r.done && r.done.state === 'done' && text(r.done) === '好', '沒有站方金鑰也能用', r);
reset(); id = await chat(); r = await send(id, '你好');
ok(r.done.byok.provider === 'openai' && r.done.byok.usd > 0 && r.done.model === 'gpt-6.2-sol' && r.done.cost === undefined, '畫面資料：供應商、模型、估計花費', r.done);
let u = sq.prepare('SELECT * FROM hi_usage').get(); ok(u.kind === 'byok' && u.usd === 0 && u.hold === 0 && u.tin === 1000 && !(sq.prepare('SELECT COALESCE(SUM(usd),0) AS s FROM hi_total').get().s > 0), '用量：金額 0、沒有殘留預留、全站合計沒動', u);
ok(out.every(x => x.auth === 'Bearer ' + KEY && !x.site) && api.calls.length === 0 && api.counts.length === 0, '站方金鑰沒有被用到（含 count_tokens）');
ok(clean(r.raw), 'D1、日誌、回給瀏覽器的都沒有金鑰');

script = b => (b.input.some(x => x.type === 'function_call_output') ? say('查好了') : use('site_pages', { q: '卡片' })); r = await send(id, '有哪些頁面');
ok(text(r.done) === '查好了' && out[out.length - 1].body.input.some(x => x.encrypted_content === 'ENC-SECRET') && r.done.parts.some(p => p.t === 'step' && p.done), '站上工具來回一次', r.done);
ok(!/ENC-SECRET|_byok/.test(dump()) && /先前查到的資料/.test(dump()), '思考密文與內部欄位不落地，查到的資料留著');
const n0 = out.length; script = (b, n) => (n === n0 + 1 ? use('tool_search', { query: '抽卡 天井' }) : say('有了')); r = await send(id, '抽卡工具');
const t1 = out[n0].body.tools.map(t => t.name), t2 = out[n0 + 1].body.tools.map(t => t.name); const core = toolset([], null).filter(t => !t.type && !t.defer_loading).length; ok(core > 10 && t1.length === core + 1 && t2.length > t1.length, `一開始是常用的 ${core} 支加 tool_search，搜尋之後變多`, [t1.length, t2.filter(x => !t1.includes(x))]);
script = b => (b.input.some(x => x.type === 'function_call_output') ? say('不懂') : use('lookup_term', { term: '某個不存在的詞qq' })); await send(id, 'qq 是什麼'); ok(api.terms.length === 0, '查詞不會動用站方金鑰上網');

script = () => say('圖'); r = await send(id, '這是誰', { attach: [{ name: 'a.png', type: 'image/png', data: PNG }] });
ok(JSON.stringify(out[out.length - 1].body).includes(PNG) && !dump().includes(PNG) && /a\.png/.test(dump()), '附圖送給供應商、不存進 D1', r);
let v = await SSE((calm(), call(BOB, 'POST', `/hi/chats/${id}/retry`, { byok: mine }))); ok(v.done && v.done.byok, '重做也走自己的金鑰', v);
{ // 重做時附檔再帶一次：內容只能送一遍，也不能同時說「看不到」
  const att = [{ name: 'a.png', type: 'image/png', data: PNG }, { name: 't.txt', type: 'text/plain', data: 'UNIQUE-FILE-BODY' }], c = await chat(), times = (s, x) => s.split(x).length - 1, last = () => JSON.stringify(out[out.length - 1].body.input);
  await send(c, '看附檔', { attach: att }); const s1 = last(); await SSE((calm(), call(BOB, 'POST', `/hi/chats/${c}/retry`, { byok: mine, attach: att }))); const s2 = last();
  ok([s1, s2].every(s => times(s, 'UNIQUE-FILE-BODY') === 1 && times(s, PNG) === 1 && !s.includes('之後看不到了') && times(s, '看附檔') === 1), '送出與重做帶同一份附檔，內容都只出現一次', s2);
  await SSE((calm(), call(BOB, 'POST', `/hi/chats/${c}/retry`, { byok: mine }))); const s3 = last(); ok(times(s3, 'UNIQUE-FILE-BODY') === 1 && !s3.includes(PNG) && s3.includes('之後看不到了'), '重做沒帶附檔：文字還在，圖片說明看不到');
  ok(times(dump(), 'UNIQUE-FILE-BODY') === 1, 'D1 裡也只有一份');
}
{ // 快取代號：同一個對話固定，看不出是誰
  const c = await chat(), k = () => out[out.length - 1].body.prompt_cache_key; await send(c, '1'); const a = k(); await send(c, '2'); const b2 = k(); await send(id, '3'); ok(a && a === b2 && k() !== a && !a.includes(c) && !a.includes('bob'), '快取代號：同一個對話每輪相同，別的對話不同', [a, b2, k()]);
}
{ // 小窗：操作頁面的工具仍然只送到發問的那個分頁
  const c = await chat(), TAB = 'a'.repeat(32), S = o => o.some(x => x.type === 'function_call_output'); script = b => (S(b.input) ? say('看到了') : use('page_read', {})); calm();
  const r0 = await call(BOB, 'POST', `/hi/chats/${c}/send`, { text: '這頁寫什麼', byok: mine, tab: TAB, page: { id: 'songs', srv: 'tw' } }), other = await call(BOB, 'GET', `/hi/chats/${c}/stream?tab=${'b'.repeat(32)}`), d = new TextDecoder(), rd = r0.body.getReader(); let raw = '', sent = 0;
  for (;;) { const x = await rd.read(); if (x.done) break; raw += d.decode(x.value); const m = /event: call\ndata: (.*)\n/.exec(raw); if (m && !sent) { const j = JSON.parse(m[1]); sent = j.name === 'page_read' && (await J(call(BOB, 'POST', `/hi/chats/${c}/result`, { id: j.id, output: JSON.stringify({ title: '歌曲頁' }) })))[0]; } }
  const o2 = await other.text(), first = JSON.stringify(out[out.length - 2].body.input);
  ok(sent === 200 && /看到了/.test(raw) && !/event: call/.test(o2) && /目前頁面/.test(first), '自備金鑰時 page_read 送到發問的分頁，別的分頁收不到', [sent, raw.slice(-400), o2.slice(0, 200)]);
  await SSE((calm(), call(BOB, 'POST', `/hi/chats/${c}/retry`, { byok: mine, tab: 'x y' }))); ok(JSON.stringify(out[out.length - 1].body.input).includes('reload'), '沒有分頁代號時照原本的規則說要重新整理');
  script = () => say('好');
}
{ // 金鑰在附檔裡：不送、不存；之後換回本站額度也不會帶出去
  const c = await chat(), n = out.length, site = api.calls.length, env1 = [{ name: '.env', type: 'text/plain', data: 'A=1\nOPENAI_API_KEY=' + KEY + '\n' }];
  const x = await send(c, '幫我看這個檔', { attach: env1 }), y = await send(c, '看檔名', { attach: [{ name: KEY + '.txt', type: 'text/plain', data: 'x' }] }), z = await send(c, '看 ' + KEY), w0 = await send(c, 'x', { byok: { ...mine, model: KEY } });
  await send(c, '先問一句'); const n2 = out.length, w = await SSE((calm(), call(BOB, 'POST', `/hi/chats/${c}/retry`, { byok: mine, attach: env1 })));
  ok([x, y, z, w].every(q => q.status === 400 && q.json.error === 'key_in_text') && w0.json.error === 'bad_byok' && n2 === n + 1 && out.length === n2 && api.calls.length === site && clean(), '訊息、檔名、文字附檔、模型欄含金鑰，重做也一樣：沒有送出、D1 沒有金鑰', [x, y, z, w, w0].map(q => q.json || q));
}

/* 換回本站額度：假 Claude 會照官方規則檢查歷史 */
api.script = () => ({ blocks: [{ text: '本站' }] }); r = await SSE((calm(), call(BOB, 'POST', `/hi/chats/${id}/send`, { text: '換回來' })));
ok(text(r.done) === '本站' && !api.violations.length && !r.done.byok && JSON.stringify(api.calls[0].body.messages).includes('查好了'), '同一個對話換回本站額度，歷史合法而且接得上', [r.done || r, api.violations]);
const spent = sq.prepare("SELECT SUM(usd) AS s FROM hi_usage WHERE kind='user'").get().s; script = () => say('再換'); r = await send(id, '再換'); ok(text(r.done) === '再換' && spent > 0 && !JSON.stringify(out[out.length - 1].body).includes('signature'), '再換成自己的也接得上');

/* 額度用完 */
sq.exec("INSERT INTO hi_usage (id,user_id,chat_id,day,month,at,usd,kind) SELECT 'x','bob','c',day,month,at,999,'user' FROM hi_usage LIMIT 1");
r = await send(id, '還能問嗎'); const s2 = await SSE((calm(), call(BOB, 'POST', `/hi/chats/${id}/send`, { text: '本站' }))); ok(r.done && s2.status === 429, '站上額度用完：自己的照樣能用、本站的照樣擋', s2);

/* 失敗不補 */
const before = api.calls.length;
for (const [st, body, code] of [[401, { error: { code: 'invalid_api_key', message: 'Incorrect API key provided: ' + KEY } }, 'bad_key'], [429, { error: { code: 'credit_balance_exhausted', message: KEY.slice(0, 20) } }, 'no_credit'], [403, { error: { code: 'unsupported_country_region_territory', message: 'x' } }, 'region']]) {
  const n = out.length; script = () => new Response(JSON.stringify(body), { status: st }); r = await send(id, '失敗 ' + code); const m = (await J(call(BOB, 'GET', '/hi/chats/' + id)))[1].msgs.pop(); ok(r.err && r.err.error === code && r.done.state === 'error' && m.byok.err === code && m.byok.usd === 0 && out.length === n + 1 && clean(r.raw), code + '：只試一次、代碼正確（重新整理後也還在）、沒有外洩', r.err || r);
}
ok(api.calls.length === before && sq.prepare("SELECT COUNT(*) AS n FROM hi_fail WHERE code LIKE 'byok:%'").get().n === 3, '沒有改用站方金鑰；失敗紀錄只有代碼', sq.prepare('SELECT * FROM hi_fail').all());
let k = 0; script = () => (k++ ? say('第二次') : new Response('{}', { status: 503 })); r = await send(id, '忙'); ok(text(r.done) === '第二次', '太忙會再試一次');

/* 次數與同時 */
reset(); const a = await chat(), b = await chat(), c = await chat(); script = () => [{ type: 'response.output_text.delta', output_index: 0, delta: '等' }, 'hang'];
const p1 = send(a, '1'), p2 = send(b, '2'); await sleep(120); r = await send(c, '3'); ok(r.status === 429 && r.json.error === 'cap_busy', '第三輪同時進行被擋', r);
const store = JSON.stringify([...env.HI_CHAT.storeOf(a).m]); await env.HI_CHAT.inst(a).alarm(); ok(!/QwErTy/.test(store + JSON.stringify([...env.HI_CHAT.storeOf(a).m])) && [...env.HI_CHAT.storeOf(a).m].length > 0, 'DO storage 裡沒有金鑰');
await call(BOB, 'POST', `/hi/chats/${a}/stop`, {}); const q1 = await p1; ok(q1.done.state === 'stopped' && text(q1.done) === '等' && q1.done.byok.usd > 0 && env.HI_CHAT.inst(a).turn === null, '停止：留住寫到一半的字，花費有估', q1.done);
env.HI_CHAT.kill(b); await env.HI_CHAT.inst(b).alarm(); const g = (await J(call(BOB, 'GET', '/hi/chats/' + b)))[1]; ok(/沒有保留你的金鑰/.test(g.msgs[1].note) && g.msgs[1].byok.usd === null && g.msgs[1].byok.err === 'interrupted', '主機回收：請使用者重送，花費寫未知（不是 0）', g.msgs[1]); void p2;
script = () => say('x'); sq.exec('UPDATE hi_usage SET hold = 0'); calm(); let last; for (let i = 0; i < 11; i++) last = await SSE(call(BOB, 'POST', `/hi/chats/${a}/send`, { text: 'r' + i, byok: mine })); ok(last.status === 429 && last.json.error === 'too_fast', '一分鐘第 11 次被擋', last.json);

/* 入口檢查 */
calm(); const bad = async (o, h) => { calm(); const x = await J(call(BOB, 'POST', `/hi/chats/${a}/send`, { text: 'x', ...o }, h)); return x[1] && x[1].error; };
ok(await bad({ byok: '' }) === 'bad_byok' && await bad({ byok: {} }) === 'bad_byok' && await bad({ byok: mine, files: ['x'] }) === 'bad_file' && await bad({ byok: mine, text: '金鑰 ' + KEY }) === 'key_in_text' && await bad({ byok: mine, attach: [{ type: 'image/png', data: 'x' }] }) === 'bad_file' && api.calls.length === 0, '空的、格式錯、附檔代號、訊息含金鑰：都擋下，也沒有改用站方金鑰');
const n1 = out.length; ok(await bad({ byok: mine }, { 'cf-ipcountry': 'HK' }) === 'region' && out.length === n1, '官方清單沒有的地區：直接說明，不送出');
{ const or = m => ({ provider: 'openrouter', key: KEY, ...(m ? { model: m } : {}) }), hk = { 'cf-ipcountry': 'HK' }, n = out.length, rt = async o => (calm(), (await J(call(BOB, 'POST', `/hi/chats/${a}/retry`, o, hk)))[1].error), ts = async o => (calm(), (await J(call(BOB, 'POST', '/hi/byok/test', o, hk)))[1]);
  ok(await bad({ byok: or() }, hk) === 'region' && await bad({ byok: or('openai/gpt-6-luna'), grade: 1 }, hk) === 'region' && await rt({ byok: or() }) === 'region' && (await ts(or())).error === 'region' && await bad({ byok: mine }, { 'cf-ipcountry': 'RU' }) === 'region' && out.length === n, '經 OpenRouter 轉手也一樣擋：提問、重做、測試連線都沒有送出');
  ok((await ts(or('deepseek/deepseek-flash'))).ok === true && out.length === n + 1 && out[n].url.endsWith('/api/v1/key'), 'OpenRouter 上有開放的模型照常能用'); }
calm(); let t = await J(call(BOB, 'POST', '/hi/byok/test', mine)); ok(t[0] === 200 && t[1].ok === true && out[out.length - 1].url.endsWith('/v1/models'), '測試連線', t);
t = await J(call(BOB, 'POST', '/hi/byok/test', { provider: 'x', key: KEY })); ok(t[0] === 200 && t[1].error === 'bad_key', '測試連線：不認得的供應商', t);
jar = ''; const gid = await chat(null, 1); r = await send(gid, '訪客', {}, null); ok(r.done && r.done.byok, '訪客也能用', r); calm(); ok((await J(call(null, 'POST', '/hi/byok/test', mine)))[1].ok, '訪客也能測試連線');
const other = await SSE(call(AMY, 'POST', `/hi/chats/${a}/send`, { text: 'x', byok: mine })); ok(other.status === 404, '別人的對話還是 404');
{ // 前端靠這個旗標知道後端認得自備金鑰；沒有就不送
  const me = async (u, h) => (await J(call(u, 'GET', '/hi/me', undefined, h)))[1]; ok((await me(BOB)).byok === 1 && (await me(null)).byok === 1 && (await me({ ...BOB, id: 'adm', is_admin: 1 })).byok === 1, '/hi/me 有 byok: 1（登入者、訪客、管理員）');
}
{ // 附檔只留名稱：重新整理後畫面要知道這則附過圖
  script = () => say('好'); const c = await chat(); await send(c, '', { attach: [{ name: 'a.png', type: 'image/png', data: PNG }, { name: 't.txt', type: 'text/plain', data: '內容' }] }); const m = (await J(call(BOB, 'GET', '/hi/chats/' + c)))[1];
  ok(JSON.stringify(m.msgs[0].files.map(f => [f.id, f.name, f.type, f.gone, f.size > 0])) === '[["","a.png","image/png",1,true],["","t.txt","text/plain",1,true]]' && m.title === 'a.png' && !dump().includes(PNG), '附檔的名稱與大小留在畫面資料，內容不留', m);
}
{ // 看不出地區的連線；自帶的標頭與本體不算數
  const n = out.length, t = async (cf, h, o = {}) => (calm(), (await J(call(BOB, 'POST', '/hi/byok/test', { ...mine, ...o }, h, cf)))[1]);
  ok((await t({ country: 'T1' })).error === 'region' && (await t({ country: 'XX' })).error === 'region' && (await t({})).error === 'region' && (await t({}, { 'cf-ipcountry': 'TW' })).error === 'region' && (await t({ country: 'HK' }, { 'cf-ipcountry': 'TW' }, { country: 'TW' })).error === 'region' && out.length === n, 'Tor、查不到、沒有國家代碼、偽造標頭：都不送出');
  ok((await t({ country: 'TW' })).ok === true && out.length === n + 1, '台灣照常');
}
{ // 模型欄：截短的、別家的金鑰都不會寫進紀錄
  const c = await chat(), n = out.length, OTHER = 'sk-ant-api03-Zq7Wm3Xt9NvK5pQr8Ld2'; const e = []; for (const model of [KEY.slice(0, 30), OTHER]) e.push((await send(c, 'x', { byok: { ...mine, model } })).json.error);
  const half = await send(c, '前半 ' + KEY.slice(0, 22) + ' 後半 ' + KEY.slice(22)); ok(e.join() === 'bad_byok,bad_byok' && half.json.error === 'key_in_text' && out.length === n && !dump().includes(OTHER) && !dump().includes(KEY.slice(0, 22)), '截短、別家、拆成兩段：擋下，D1 沒有片段', [e, half]);
}
ok(clean(), '全部跑完：D1 與日誌裡沒有金鑰'); console.log(fail ? fail + ' 項沒過' : '全部通過'); process.exit(fail ? 1 : 0);
