/* hi.js（獨立 AI 聊天頁）回歸測試：串流事件、歷史原樣送回、權限、費用與上限、停止、接續、檔案、各種失敗。
   Claude API、D1、Durable Object 都是假的（hi-fake.mjs）。跑法：node worker/test/hi.mjs */
import { handleHi, usageCost, chunks, closeTurn, cleanName, _resetHi, MODEL, MAX_FILE } from '../src/hi.js';
import { priceOf } from '../src/pricing.js';
import { fakeD1, fakeDO, fakeTracker, fakeClaude } from './hi-fake.mjs';

let fail = 0;
const ok = (c, name, extra) => { if (c) console.log('  ✓ ' + name); else { fail++; console.log('  ✕ ' + name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 600)); } };
const near = (a, b) => Math.abs(a - b) < 1e-6;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async f => { for (let i = 0; i < 400; i++) { if (await f()) return true; await sleep(5); } return false; };
const logs = []; console.error = (...a) => logs.push(a.join(' '));

const ADMIN = { id: 'adm', name: '站長', is_admin: 1, status: 'approved' }, BOB = { id: 'bob', name: 'Bob', is_admin: 0, status: 'approved' }, NEW = { id: 'new', name: 'N', is_admin: 0, status: 'pending' };
let env, sq, api, dos;
function reset(vars = {}) {
  _resetHi();
  const d = fakeD1(); sq = d.sq; api = fakeClaude(); globalThis.fetch = api.fetch;
  env = { DB: d.db, ANTHROPIC_API_KEY: 'k-test', SITE_BASE: 'https://project-sekai-center.com', TRACKER: fakeTracker(), ...vars };
  dos = env.HI_CHAT = fakeDO(env);
}
async function call(user, method, path, body, o = {}) {
  const u = new URL('https://games.test' + path), headers = { Origin: o.origin === undefined ? env.SITE_BASE : o.origin, ...o.headers };
  if (o.origin === null) delete headers.Origin;
  return handleHi(new Request(u, { method, headers, body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body), ...(body ? { duplex: 'half' } : {}) }), env, u, async () => user);
}
const J = async p => { const r = await p; return [r.status, await r.json().catch(() => null)]; };
const parse = s => s.split('\n\n').filter(x => x.startsWith('event:')).map(x => { const [a, b] = x.split('\n'); return [a.slice(7), JSON.parse(b.slice(6))]; });
async function sse(p) { const r = await p; if (!/event-stream/.test(r.headers.get('content-type') || '')) return { status: r.status, json: await r.json() }; const ev = parse(await r.text()); return { status: r.status, ev, names: ev.map(e => e[0]), done: (ev.find(e => e[0] === 'done') || [])[1], text: ev.filter(e => e[0] === 'text').map(e => e[1].d).join('') }; }
const newChat = async (u = ADMIN) => (await J(call(u, 'POST', '/hi/chats', {})))[1].id;
const send = (id, text, o = {}, u = ADMIN) => sse(call(u, 'POST', `/hi/chats/${id}/send`, { text, ...o }));
const retry = (id, u = ADMIN) => sse(call(u, 'POST', `/hi/chats/${id}/retry`, {}));
const get = async (id, u = ADMIN) => (await J(call(u, 'GET', '/hi/chats/' + id)))[1];
const up = (name, data, u = ADMIN) => J(call(u, 'POST', '/hi/files', Buffer.isBuffer(data) ? new Uint8Array(data) : new TextEncoder().encode(data), { headers: { 'X-File-Name': encodeURIComponent(name), 'content-type': 'application/octet-stream' } }));
const seq = (...rs) => { let i = 0; api.script = () => rs[Math.min(i++, rs.length - 1)]; };
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(40)]);

console.log('價目');
{
  ok(JSON.stringify(priceOf('claude-opus-5-6')) === '[4,20,5,0.2]' && JSON.stringify(priceOf('claude-opus-5-5')) === '[4,20,5,0.2]' && priceOf('claude-opus-5')[0] === 5, 'opus-5-6／5-5 不再誤用 opus-5 的價，opus-5 不變');
  const u = { input_tokens: 1000, output_tokens: 1000, cache_read_input_tokens: 10000, cache_creation_input_tokens: 3000, cache_creation: { ephemeral_5m_input_tokens: 1000, ephemeral_1h_input_tokens: 2000 }, server_tool_use: { web_search_requests: 3 } };
  ok(near(usageCost(u, MODEL).usd, 0.004 + 0.02 + 0.002 + 0.005 + 0.016 + 0.03), '輸入＋輸出＋快取讀＋5 分鐘寫＋1 小時寫＋搜尋', usageCost(u, MODEL));
  const it = { input_tokens: 5, output_tokens: 5, iterations: [{ type: 'compaction', input_tokens: 100000, output_tokens: 1000 }, { type: 'message', model: 'claude-opus-5-6', input_tokens: 1000, output_tokens: 0 }, { type: 'fallback_message', model: 'claude-opus-4-8', input_tokens: 1000, output_tokens: 1000 }] };
  ok(near(usageCost(it, MODEL).usd, 0.4 + 0.02 + 0.004 + 0.005 + 0.025), '有 iterations 時逐筆照各自的模型計價（含壓縮與 fallback）', usageCost(it, MODEL));
  ok(usageCost({ input_tokens: 1e6 }, 'claude-unknown-9').usd === 4, '認不得的模型照主模型算，不會變成免費');
}

console.log('權限');
{
  reset();
  const id = await newChat();
  ok((await J(call(null, 'GET', '/hi/me')))[0] === 401 && (await J(call(null, 'GET', '/hi/me')))[1].error === 'not_signed_in', '未登入 401 not_signed_in');
  ok((await J(call(BOB, 'GET', '/hi/me')))[1].error === 'no_access', '預設只有管理員：已核准的一般帳號 403');
  env.HI_ACCESS = 'approved';
  ok((await J(call(BOB, 'GET', '/hi/me')))[0] === 200 && (await J(call(NEW, 'GET', '/hi/me')))[0] === 403, 'approved：已核准可用，未核准不行');
  env.HI_ACCESS = 'everyone';
  ok((await J(call(BOB, 'GET', '/hi/me')))[0] === 403, '認不得的 HI_ACCESS 當成 admin');
  env.HI_ACCESS = 'approved';
  await send(id, '站長的秘密');
  const rs = [];
  for (const [m, p, b] of [['GET', ''], ['PATCH', '', { title: 'x' }], ['DELETE', ''], ['POST', '/send', { text: 'x' }], ['POST', '/retry', {}], ['POST', '/stop', {}], ['GET', '/stream']]) rs.push((await call(BOB, m, `/hi/chats/${id}${p}`, b)).status);
  ok(rs.every(s => s === 404), '別人的對話：讀、改、刪、送、重做、停、接續一律 404', rs);
  ok((await J(call(BOB, 'GET', '/hi/chats')))[1].chats.length === 0 && (await get(id)).msgs.length === 2, '別人的清單看不到，原本的還在');
  ok((await J(call(ADMIN, 'POST', '/hi/chats', {}, { origin: 'https://evil.test' })))[0] === 403 && (await J(call(ADMIN, 'POST', '/hi/chats', {}, { origin: null })))[0] === 403, '寫入的 Origin 不是本站或沒帶：403');
  ok((await J(call(ADMIN, 'POST', '/hi/chats', {}, { origin: 'http://localhost:3000' })))[0] === 403, 'localhost 預設也不行');
  env.CAR_ALLOW_LOCALHOST = '1';
  ok((await J(call(ADMIN, 'POST', '/hi/chats', {}, { origin: 'http://localhost:3000' })))[0] === 200, 'CAR_ALLOW_LOCALHOST=1 才放行');
  env.HI_OFF = '1';
  ok((await J(call(ADMIN, 'GET', '/hi/me')))[0] === 503, 'HI_OFF=1 全關');
  env.HI_OFF = ''; delete env.ANTHROPIC_API_KEY;
  ok((await send(id, 'x')).json.error === 'no_key', '沒設金鑰：no_key');
}

console.log('串流事件與請求內容');
{
  reset(); const id = await newChat();
  api.script = () => ({ blocks: [{ think: 80 }, { search: '台北 天氣' }, { text: '今天**晴**，😀𠮷 ', cite: ['https://cwa.gov.tw/x', 'javascript:alert(1)'] }, { fetch: 'https://example.com/p' }, { text: '完畢。' }], usage: { input_tokens: 1000, output_tokens: 500, cache_creation_input_tokens: 2000, server_tool_use: { web_search_requests: 1 } } });
  const r = await send(id, '今天天氣如何', { effort: 'high' });
  ok(r.names[0] === 'start' && r.names[r.names.length - 1] === 'done' && r.names.includes('think') && r.names.includes('title'), '有 start、title、think、done', r.names);
  ok(r.text === '今天**晴**，😀𠮷 完畢。' && r.ev[0][1].msg_id === r.done.id, '文字完整（位元組切在半個字中間也不亂碼）、msg_id 對得上', r.text);
  const steps = r.ev.filter(e => e[0] === 'step').map(e => e[1]);
  ok(steps.some(s => s.k === 'search' && s.label === '台北 天氣' && !s.done) && steps.some(s => s.i === 0 && s.k === 'search' && s.done) && steps.some(s => s.k === 'fetch' && s.label === 'example.com/p' && s.done), '搜尋與讀網頁的步驟：先未完成、後完成', steps);
  ok(r.done.parts.map(p => p.t).join() === 'step,text,step,text' && r.done.state === 'done', 'done 的 parts 依序', r.done.parts);
  ok(JSON.stringify(r.done.sources.map(s => s.url)) === '["https://cwa.gov.tw/x","https://example.com/p"]', '來源：引用與讀過的頁，非 http 的丟掉', r.done.sources);
  ok(near(r.done.cost, 0.004 + 0.01 + 0.01 + 0.01), '這則的費用', r.done.cost);
  const b = api.calls[0].body;
  ok(b.model === 'claude-opus-5-6' && b.stream && b.fallbacks === 'default' && b.output_config.effort === 'high' && b.max_tokens === 64000 && b.thinking.type === 'adaptive' && b.cache_control && b.system[0].cache_control, '模型、強度、輸出上限、fallback、快取');
  ok(!/\d{4}-\d\d-\d\d/.test(b.system[0].text) && /<context>現在時間：\d{4}-\d\d-\d\d/.test(JSON.stringify(b.messages[0])), '日期不在 system，放在這則訊息裡');
  ok(b.tools.map(t => t.type || t.name).join() === 'web_search_20260318,web_fetch_20260318,code_execution_20260521,site_live,site_pages', '工具版本');
  ok(dos.opts.every(o => o && o.locationHint === 'wnam'), 'Durable Object 一律指定北美西部');
  await send(id, 'q'); ok(api.calls[1].body.max_tokens === 32000 && api.calls[1].body.output_config.effort === 'medium', '沒指定強度＝medium、32000');
  const c = await get(id);
  ok(c.title === '今天天氣如何' && !c.busy && c.msgs.length === 4 && c.msgs[1].sources.length === 2 && c.msgs[0].parts[0].text === '今天天氣如何' && !JSON.stringify(c).includes('<context>'), '重新讀取：標題、訊息、來源都在，看不到附上的時間', c);
}

console.log('歷史原樣送回（前綴逐位元組不變）');
{
  reset(); const id = await newChat();
  const big = 'Z'.repeat(1200) + '\u2028"\\\n';
  seq({ blocks: [{ think: 9 }, { search: 'a', enc: big }, { think: 5 }, { text: '一', cite: ['https://a.test'] }] },
    { blocks: [{ think: 9 }, { text: '我查一下' }, { tool: 'site_live' }, { tool: 'site_pages', input: { q: '榜線' } }], stop: 'tool_use' },
    { blocks: [{ think: 9 }, { code: 'python x.py' }], stop: 'pause_turn' },
    { blocks: [{ think: 9 }, { text: '好了' }] });
  await send(id, '問 1'); await send(id, '問 2');
  api.script = (n => body => {   // 先是伺服器工具在等自家工具，下一次回應先補它的結果
    if (n++ === 0) return { blocks: [{ think: 9 }, { search: 'b', pending: true }, { tool: 'site_live' }], stop: 'tool_use' };
    const w = body.messages[body.messages.length - 2].content.find(x => x.type === 'server_tool_use');
    return { blocks: w ? [{ result: w.id }, { text: '收到' }] : [{ text: '沒有等待中的' }] };
  })(0);
  const r3 = await send(id, '問 3'); const r4 = await send(id, '問 4');
  ok(r3.done.state === 'done' && r3.text === '收到' && r4.done.state === 'done' && !api.violations.length, '自家工具、續跑、伺服器工具等自家工具都合法', [r3.done, api.violations]);
  const hist = c => { const s = c.text; return s.slice(s.indexOf('"system"'), s.lastIndexOf(']', s.indexOf('"context_management"'))); };
  let same = true; for (let i = 1; i < api.calls.length; i++) if (!hist(api.calls[i]).startsWith(hist(api.calls[i - 1]))) same = false;
  ok(same && api.calls.length === 7, '每一次請求的 system＋tools＋messages 都是下一次的前綴', api.calls.length);
  const th = api.calls[6].body.messages.flatMap(m => m.content).filter(b => b.type === 'thinking');
  ok(th.length === 6 && th.every(b => b.thinking === '' && /^sig-/.test(b.signature)), '空的思考區塊也照樣送回');
  ok(JSON.stringify(api.calls[6].body.messages).includes(JSON.stringify(big).slice(1, -1)), '加密內容一字不差');
  const tr = api.calls[2].body.messages; const res = tr[tr.length - 1].content;
  ok(res.length === 2 && res.every(b => b.type === 'tool_result') && /測試活動/.test(res[0].content) && /第1000名/.test(res[0].content) && /project-sekai-center\.com\/event\/rank/.test(res[1].content) && res[0].content.length < 1500, '自家工具：活動榜線與頁面網址，結果只有 tool_result', res);
  ok(api.calls[3].body.container && api.calls[3].body.container === api.calls[6].body.container, '沙盒 id 續跑與下一輪都沿用');
  sq.prepare('UPDATE hi_chats SET sys = ? WHERE id = ?').run(JSON.stringify({ system: '舊的說明', tools: api.calls[0].body.tools }), id);
  api.strict = false; await send(id, 'x');
  ok(api.calls[7].body.system[0].text === '舊的說明', 'system 與 tools 用對話建立時凍結的那份');
}

console.log('沙盒過期、歷史對不上');
{
  reset(); const id = await newChat();
  await send(id, 'a'); api.containers.clear();
  const r = await send(id, 'b');
  ok(r.done.state === 'done' && api.calls.length === 3 && api.calls[1].body.container && !api.calls[2].body.container, '沙盒過期：不帶 id 重送一次就好', r.done);
  api.script = () => ({ blocks: [{ think: 1 }, { text: 'ok' }] }); await send(id, 'c');
  const row = sq.prepare("SELECT d.rowid AS i, d.data FROM hi_data d JOIN hi_msgs m ON m.id = d.msg_id WHERE d.kind = 'api' AND m.seq = 0").get();
  sq.prepare('UPDATE hi_data SET data = ? WHERE rowid = ?').run(row.data.replace('"a"', '"改過"'), row.i);
  const r2 = await send(id, 'd'), r3 = await send(id, 'e'), last = api.calls[api.calls.length - 1];
  ok(r2.done.state === 'done' && r3.done.state === 'done' && last.body.thinking.block_binding.prefix_mismatch_behavior === 'drop_block' && /thinking-binding-controls/.test(last.head.get('anthropic-beta')), '萬一對不上：改請 API 丟掉思考，之後都帶著，對話不會卡死', [r2.done, r3.done]);
}

console.log('壓縮');
{
  reset(); const id = await newChat();
  await send(id, '很久以前');
  seq({ blocks: [{ compact: '摘要：機密' }, { think: 3 }, { text: '接著說' }], usage: { input_tokens: 10, output_tokens: 10, iterations: [{ type: 'compaction', input_tokens: 100000, output_tokens: 0 }, { type: 'message', input_tokens: 0, output_tokens: 0 }] } }, { blocks: [{ text: 'ok' }] });
  const r = await send(id, '現在'); await send(id, '之後'); await send(id, '再之後');
  ok(near(r.done.cost, 0.4) && !JSON.stringify(r.ev).includes('摘要') && !JSON.stringify(await get(id)).includes('摘要'), '壓縮的花費算進去、摘要不給使用者看', r.done.cost);
  const m = api.calls[3].body.messages;
  ok(m[0].role === 'assistant' && m[0].content[0].type === 'compaction' && m[0].content[0].content === '摘要：機密' && !JSON.stringify(m).includes('很久以前') && !api.violations.length, '之後從摘要開始送，不再帶更早的訊息', [m[0], api.violations]);
}

console.log('拒答、換模型、到上限');
{
  reset(); const id = await newChat();
  await send(id, '一般問題');
  seq({ blocks: [{ think: 2 }, { text: '半截的危險內容' }], stop: 'refusal' });
  const r = await send(id, '危險問題');
  ok(r.done.state === 'refused' && !r.done.parts.length && r.done.note && !JSON.stringify(await get(id)).includes('半截'), '拒答：state refused、半截內容丟掉、有說明', r.done);
  seq({ blocks: [{ text: 'ok' }] }); await send(id, '別的');
  ok(!api.calls[2].text.includes('危險問題') && api.calls[2].text.includes('一般問題'), '被拒的那則不帶進後面的對話');
  seq({ blocks: [], stop: 'refusal' }, { blocks: [{ text: '重做成功' }] });
  await send(id, '可疑問題'); const rr = await retry(id);
  ok(rr.done.state === 'done' && api.calls[4].text.includes('可疑問題'), '被拒後重做：同一個問題重送');

  seq({ blocks: [{ think: 2 }, { text: '前半' }, { tool: 'site_live' }, { fallback: 'claude-opus-4-8' }, { text: '後半' }], usage: { input_tokens: 1, output_tokens: 1, iterations: [{ type: 'message', model: MODEL, input_tokens: 1000, output_tokens: 100 }, { type: 'fallback_message', model: 'claude-opus-4-8', input_tokens: 1000, output_tokens: 100 }] } }, { blocks: [{ text: 'ok' }] });
  const f = await send(id, '換模型'); await send(id, '然後');
  const fm = api.calls[6].body.messages.find(m => m.content.some(b => b.type === 'fallback'));
  ok(f.text === '前半後半' && near(f.done.cost, 0.006 + 0.0075), '中途換模型：文字接得上、兩家各自計價', [f.text, f.done.cost]);
  ok(fm.content.map(b => b.type).join() === 'text,fallback,text' && !api.violations.length, '換手前的思考與工具呼叫不送回，fallback 區塊留在原位', [fm, api.violations]);

  seq({ blocks: [{ think: 2 }, { text: '很長' }, { tool: 'site_live', raw: '{"q":"半' }], stop: 'max_tokens' }, { blocks: [{ text: '接著' }] });
  const mx = await send(id, '寫長文'), c2 = await send(id, '繼續');
  ok(mx.done.state === 'max' && mx.done.note && c2.done.state === 'done' && !api.violations.length, '到輸出上限：state max、可以繼續', [mx.done, api.violations]);
  seq({ blocks: [{ search: 'x' }], stop: 'pause_turn' });
  const n0 = api.calls.length, lp = await send(id, '沒完沒了');
  ok(lp.done.state === 'max' && api.calls.length - n0 === 12, '一直 pause_turn 最多 12 次就停', api.calls.length - n0);
}

console.log('失敗與重試');
{
  reset(); const id = await newChat();
  seq({ status: 529, type: 'overloaded_error', headers: { 'retry-after': '0.01' } }, { blocks: [{ text: '好' }] });
  let r = await send(id, 'a'); ok(r.done.state === 'done' && api.calls.length === 2, '529 自動重試後成功');
  seq({ throw: true }, { blocks: [{ text: '好' }] });
  const t0 = Date.now(); r = await send(id, 'a2'); ok(r.done.state === 'done' && Date.now() - t0 > 1000, '連線失敗：隔一下再試');
  const n = api.calls.length; seq({ status: 429, type: 'rate_limit_error', headers: { 'retry-after': '0.01' } });
  r = await send(id, 'b');
  const e = r.ev.find(x => x[0] === 'error')[1];
  ok(api.calls.length - n === 3 && e.error === 'rate_limited' && /重試/.test(e.message) && r.done.state === 'error' && r.names.slice(-2).join() === 'error,done', '一直 429：試 3 次後 error 再 done', [e, r.names]);
  ok(r.done.cost === 0, '沒有產生內容的失敗不算錢');
  seq({ blocks: [{ text: '好' }] }); r = await retry(id);
  ok(r.done.state === 'done' && (await get(id)).msgs.length === 6, '失敗的重做：換掉那則，不多一則', (await get(id)).msgs.length);
  seq({ status: 400, type: 'invalid_request_error', message: 'messages.2: secret internal detail' });
  r = await send(id, '壞訊息'); ok(r.done.state === 'error' && !JSON.stringify(r.ev).includes('secret') && api.violations.length === 0, '400：不外洩內部訊息', r.done);
  seq({ blocks: [{ text: '好' }] }); await send(id, '下一則');
  ok(!api.calls[api.calls.length - 1].text.includes('壞訊息'), '400 的那則不帶進後面，對話不會永遠壞掉');
  seq({ status: 400, type: 'invalid_request_error', message: 'Your credit balance is too low' }); r = await send(id, 'c'); ok(r.done.note.includes('餘額'), '餘額不足講清楚');
  seq({ status: 429, type: 'rate_limit_error', details: { error_code: 'enforced_spend_limit_reached' } }); const n2 = api.calls.length; r = await send(id, 'c'); ok(r.done.note.includes('餘額') && api.calls.length === n2 + 1, '花費上限不重試');
  seq({ status: 401, type: 'authentication_error' }); r = await send(id, 'c'); ok(r.ev.find(x => x[0] === 'error')[1].error === 'bad_key', '金鑰無效');

  for (const [name, tail] of [['連線中斷', { cut: true }], ['沒收到結尾就關閉', { cut: 'close' }], ['串流中的 overloaded 錯誤', { err: 'overloaded_error' }]]) {
    const n = api.calls.length; seq({ blocks: [{ think: 100 }, { search: 'k' }, { text: '寫到一半' }, { think: 5 }, tail] });
    r = await send(id, '斷線'); ok(r.done.state === 'error' && r.text === '寫到一半' && api.calls.length === n + 1 && r.done.cost > 0, name + '：保留已有內容、不重來、照估計算錢', r.done);
    seq({ blocks: [{ think: 1 }, { text: '好' }] }); r = await send(id, '繼續');
    ok(r.done.state === 'done' && api.calls[api.calls.length - 1].text.includes('寫到一半') && !api.violations.length, '　　之後可以繼續，歷史合法', [r.done, api.violations]);
  }
  seq({ blocks: [{ text: '前' }, { tool: 'site_live' }], stop: 'tool_use' }, { blocks: [{ search: 'q', pending: true }, { cut: true }] }, { blocks: [{ text: '好' }] });
  await send(id, '工具後斷線'); r = await send(id, '繼續'); ok(r.done.state === 'done' && !api.violations.length, '自家工具之後斷線，歷史仍合法', api.violations);
  api.script = b => ({ blocks: b.messages[b.messages.length - 1].content.some(x => x.type === 'tool_result') ? [{ text: '好' }] : [{ tool: 'site_pages', raw: '{"q": broken' }, { tool: 'site_pages', input: { q: 5 } }, { tool: 'nope' }], stop: b.messages[b.messages.length - 1].content.some(x => x.type === 'tool_result') ? 'end_turn' : 'tool_use' });
  r = await send(id, '壞參數'); const tr = api.calls[api.calls.length - 1].body.messages.slice(-1)[0].content;
  ok(r.done.state === 'done' && tr[1].is_error && tr[2].is_error, '工具參數不合格回 is_error，不當掉', tr);
}

console.log('closeTurn：停在任何地方都收成合法歷史');
{
  const A = (...c) => ({ role: 'assistant', content: c }), U = (...c) => ({ role: 'user', content: c });
  const th = { type: 'thinking', thinking: '', signature: 's' }, tx = t => ({ type: 'text', text: t }), tu = i => ({ type: 'tool_use', id: i, name: 'site_live', input: {} }), su = i => ({ type: 'server_tool_use', id: i, name: 'web_search', input: {} }), sr = i => ({ type: 'web_search_tool_result', tool_use_id: i, content: [] }), r = i => ({ type: 'tool_result', tool_use_id: i, content: 'x' });
  const T = (raw, want, name) => ok(JSON.stringify(closeTurn(raw).map(m => m.role[0] + ':' + m.content.map(b => b.type).join('+'))) === JSON.stringify(want), name, closeTurn(raw));
  T([A(th)], [], '只有思考 → 空');
  T([A(th, su('1'), sr('1'), th, su('2'))], ['a:thinking+server_tool_use+web_search_tool_result'], '沒結果的搜尋與結尾的思考拿掉');
  T([A(th, tx('a'), tu('1')), U(r('1'))], ['a:thinking+text+tool_use', 'u:tool_result'], '停在自家工具結果：合法，留著');
  T([A(tx('a'), su('s'), tu('1')), U(r('1'))], ['a:text'], '還有搜尋在等：結果與兩個呼叫都收掉');
  T([A(tx('a'), su('s'), tu('1')), U(r('1')), A(sr('s'), tx('b'))], ['a:text+server_tool_use+tool_use', 'u:tool_result', 'a:web_search_tool_result+text'], '搜尋已補上結果：整串保留');
  T([A(tx('  \n'))], [], '只有空白的文字拿掉');
}

console.log('停止');
{
  reset(); const id = await newChat();
  api.script = () => ({ blocks: [{ think: 400 }, { search: 'q' }, { text: '一二三四五六七八九十'.repeat(200), slow: 5 }] });
  const p = send(id, '慢慢寫');
  await until(() => { const t = dos.inst(id).turn; return t && t.view.parts.some(x => x.t === 'text' && x.text.length > 30); });
  ok((await J(call(ADMIN, 'GET', '/hi/chats')))[1].chats[0].busy === true && (await get(id)).busy, '進行中：busy');
  const dup = await send(id, '第二則'), rt = await retry(id);
  ok(dup.status === 409 && dup.json.error === 'busy' && rt.status === 409, '同一對話同時只能一輪');
  ok((await J(call(ADMIN, 'POST', `/hi/chats/${id}/stop`, {})))[1].ok, 'stop 成功');
  const r = await p, c = await get(id);
  ok(r.done.state === 'stopped' && !r.names.includes('error') && c.msgs.length === 2 && c.msgs[1].state === 'stopped' && c.msgs[1].parts.some(x => x.text && x.text.length > 30) && !c.busy, '已產生的保留、state stopped', c);
  ok(r.done.cost >= 0.004 + 400 * 20 / 1e6, '停止的也算錢（含看不到的思考）', r.done.cost);
  api.script = () => ({ blocks: [{ think: 1 }, { text: 'ok' }] }); const n = await send(id, '繼續');
  ok(n.done.state === 'done' && !api.violations.length, '停止後可以接著問', api.violations);
  api.script = () => ({ blocks: [{ hang: true }] });
  const q = send(id, '卡住'); await until(() => dos.inst(id).turn); await call(ADMIN, 'POST', `/hi/chats/${id}/stop`, {});
  ok((await q).done.state === 'stopped', '還沒有任何內容就停也可以');
  api.script = () => ({ blocks: [{ text: 'ok' }] }); await send(id, '再問'); ok(!api.violations.length, '　　之後歷史合法', api.violations);
  ok((await J(call(ADMIN, 'POST', `/hi/chats/${id}/stop`, {})))[0] === 200, '沒在跑時按停止不會出錯');
}

console.log('斷線與接續');
{
  reset(); const id = await newChat();
  ok((await call(ADMIN, 'GET', `/hi/chats/${id}/stream`)).status === 204, '沒有進行中：204');
  api.script = () => ({ blocks: [{ search: 'q' }, { text: '字'.repeat(300), slow: 5, cite: ['https://a.test'] }] });
  const res = await call(ADMIN, 'POST', `/hi/chats/${id}/send`, { text: '長' });
  const rd = res.body.getReader(); await rd.read(); await rd.cancel();   // 瀏覽器關掉
  await until(() => { const t = dos.inst(id).turn; return t && t.view.parts.length === 2; });
  const [a, b] = await Promise.all([sse(call(ADMIN, 'GET', `/hi/chats/${id}/stream`)), sse(call(ADMIN, 'GET', `/hi/chats/${id}/stream`))]);
  ok(a.names[0] === 'start' && a.text === '字'.repeat(300) && b.text === a.text && a.ev.some(e => e[0] === 'step' && e[1].i === 0) && a.done.state === 'done', '原連線斷了照樣答完；兩個分頁各自接續，文字完整不重複', [a.text.length, b.text.length]);
  ok((await call(ADMIN, 'GET', `/hi/chats/${id}/stream`)).status === 204 && (await get(id)).msgs.length === 2, '答完後 204，內容在紀錄裡');
}

console.log('主機被回收');
{
  reset(); const id = await newChat();
  await send(id, '先一輪');
  api.script = () => ({ blocks: [{ text: '寫了一些' }, { hang: true }] });
  const p = call(ADMIN, 'POST', `/hi/chats/${id}/send`, { text: '會當掉' }); await p;
  await until(() => { const t = dos.inst(id).turn; return t && t.view.parts.length; });
  await dos.ring(id);   // 心跳：把進度存起來
  ok(dos.storeOf(id).alarmAt > Date.now() && dos.storeOf(id).m.get('job').view.parts[0].text === '寫了一些', '進行中每次心跳存進度並排下一次');
  const hold = sq.prepare('SELECT hold FROM hi_usage WHERE hold > 0').get().hold;
  dos.kill(id); await dos.ring(id);
  const c = await get(id), m = c.msgs[c.msgs.length - 1];
  ok(!c.busy && c.msgs.length === 4 && m.state === 'error' && m.parts[0].text === '寫了一些' && /中斷/.test(m.note) && near(m.cost, hold), '重啟後補一則「中斷」，已有的字留著，花費照預留算', m);
  await dos.ring(id); ok((await get(id)).msgs.length === 4 && !dos.storeOf(id).m.has('job'), '再響一次不會重複');
  api.script = () => ({ blocks: [{ text: 'ok' }] }); ok((await retry(id)).done.state === 'done' && !api.violations.length, '可以重做', api.violations);
}

console.log('費用上限與併發');
{
  reset({ HI_ACCESS: 'approved' });
  const id = await newChat(BOB);
  api.script = () => ({ blocks: [{ text: 'ok' }], usage: { input_tokens: 1000, output_tokens: 1000 } });
  const r = await send(id, 'x', {}, BOB), me = (await J(call(BOB, 'GET', '/hi/me')))[1];
  ok(near(r.done.cost, 0.024) && near(me.spent_today, 0.024) && me.cap_today === 0.5 && me.cap_month === 30 && near(me.spent_month, 0.024) && me.admin === false, '/hi/me 的今日與本月', me);
  ok(me.reset_at > Date.now() && me.reset_at <= Date.now() + 86400e3 && (me.reset_at + 8 * 3600e3) % 86400e3 === 0, 'reset_at 是下一個台灣時間 0 點');
  ok(api.calls[0].body.max_tokens < 32000 && api.calls[0].body.max_tokens > 16000, '小額度的帳號：輸出上限縮到付得起', api.calls[0].body.max_tokens);
  sq.prepare('UPDATE hi_usage SET usd = 0.45').run();
  let q = await send(id, '沒額度', {}, BOB);
  ok(q.status === 429 && q.json.error === 'cap_day' && (await get(id, BOB)).msgs.length === 2, '今日額度不夠：開始前就擋，訊息沒寫進去', q);
  sq.prepare("UPDATE hi_usage SET day = '2020-01-01'").run();
  ok((await send(id, '隔天', {}, BOB)).done.state === 'done', '隔天恢復');
  sq.prepare('UPDATE hi_usage SET usd = 15').run(); sq.prepare("UPDATE hi_usage SET day = '2020-01-01'").run();
  q = await send(await newChat(), 'x'); ok(q.status === 429 && q.json.error === 'cap_month', '全站本月用完：管理員也擋', q);

  /* 併發：10 個對話同時開，每輪都花到預留的上限，總額不能超過 */
  reset(); const ids = []; for (let i = 0; i < 12; i++) ids.push(await newChat());
  api.script = b => ({ blocks: [{ wait: 60 }, { text: 'x' }], usage: { input_tokens: 5000, output_tokens: b.max_tokens } });
  const rs = await Promise.all(ids.map(i => send(i, 'x', { effort: 'high' })));
  const okN = rs.filter(x => x.done && x.done.state === 'done').length, sum = sq.prepare('SELECT SUM(usd) v, SUM(hold) h FROM hi_usage').get();
  ok(okN >= 3 && okN < 12 && sum.v <= 5 && sum.h === 0 && rs.filter(x => !x.done).every(x => x.status === 429), `同時開 12 輪深入：只過 ${okN} 輪，總額 ${sum.v.toFixed(2)}／5，預留都歸還`, [sum, rs.map(x => x.status)]);
  ok(rs.some(x => x.json && x.json.error === 'cap_busy'), '被別輪的預留擋住時說清楚', rs.map(x => x.json && x.json.error));

  reset({ HI_DAY_ADMIN: '1' }); const id2 = await newChat();   // 同一輪每次續呼叫前再檢查
  api.script = () => ({ blocks: [{ text: '段' }, { search: 'q' }], stop: 'pause_turn', usage: { input_tokens: 1000, output_tokens: 20000 } });
  const l = await send(id2, 'x'); ok(l.done.state === 'max' && api.calls.length === 2 && l.done.cost <= 1 && /額度/.test(l.done.note), '續跑到一半額度用完：停下來並說明', [api.calls.length, l.done]);
  reset({ HI_DAY_ADMIN: 'abc' }); ok((await J(call(ADMIN, 'GET', '/hi/me')))[1].cap_today === 5, '上限寫錯就用預設值');
  const old = await newChat(); await send(old, 'x'); sq.prepare('UPDATE hi_usage SET hold = 5, at = ?').run(Date.now() - 3600e3);
  ok((await send(old, 'y')).done.state === 'done', '當掉留下的舊預留半小時後不算');
}

console.log('檔案');
{
  reset({ HI_ACCESS: 'approved' }); const id = await newChat();
  const [s1, img] = await up('圖 片/1.png', PNG), [, csv] = await up('資料.csv', 'a,b\n1,2'), [, md] = await up('說明.md', '# 標題'), [, big5] = await up('舊檔.txt', Buffer.from([0xa4, 0x40, 0xff]));
  ok(s1 === 200 && img.name === '圖 片_1.png' && img.type === 'image/png' && !JSON.stringify(img).includes('file_'), '上傳回 FILE，不含 Anthropic 的 file_id', img);
  api.script = () => ({ blocks: [{ code: 'python r.py', files: [['../報告 "1".xlsx', 'XLSX', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']] }, { text: '做好了' }] });
  const r = await send(id, '', { files: [img.id, csv.id, md.id, big5.id] });
  ok(api.calls[0].body.messages[0].content.map(b => b.type).join() === 'image,container_upload,container_upload,document,container_upload,container_upload,text', '圖片與文字給模型看，全部放進程式環境；非 UTF-8 的只放程式環境', api.calls[0].body.messages[0]);
  const f = r.done.files[0], c = await get(id);
  ok(r.names.includes('file') && f.name === '_報告 _1_.xlsx' && f.size === 4 && c.msgs[0].files.length === 4 && c.msgs[1].files[0].id === f.id && c.title === '圖 片_1.png', '產生的檔案附在回答上，檔名清理過；沒打字時用檔名當標題', [f, c.title]);
  const d = await call(ADMIN, 'GET', '/hi/files/' + f.id);
  ok(d.status === 200 && await d.text() === 'XLSX' && /^attachment; filename="[\x20-\x7e]+"; filename\*=UTF-8''/.test(d.headers.get('content-disposition')) && d.headers.get('x-content-type-options') === 'nosniff', '下載：attachment、nosniff', d.headers.get('content-disposition'));
  ok((await call(BOB, 'GET', '/hi/files/' + f.id)).status === 404 && (await call(ADMIN, 'GET', '/hi/files/' + img.id)).status === 409, '別人的檔案 404；自己上傳的不能再下載（Anthropic 不給）');
  const bobChat = await newChat(BOB), [, own] = await up('x.txt', 'hi');
  ok((await send(bobChat, 'x', { files: [own.id] }, BOB)).json.error === 'bad_file' && (await send(id, 'x', { files: [img.id] })).json.error === 'bad_file', '不能附別人的檔案，也不能重複附已送出的');
  ok((await J(call(BOB, 'DELETE', '/hi/files/' + own.id)))[0] === 404 && (await J(call(ADMIN, 'DELETE', '/hi/files/' + img.id)))[0] === 404 && (await J(call(ADMIN, 'DELETE', '/hi/files/' + own.id)))[1].ok, '還沒送出的可以拿掉，送出過的與別人的不行');
  ok((await up('a.exe', 'MZ'))[0] === 415 && (await up('假.png', 'not png'))[0] === 415 && (await up('空.txt', ''))[0] === 400 && (await up('constructor', 'x'))[0] === 415, '不支援、內容不符、空檔都擋');
  ok((await up('大.csv', Buffer.alloc(MAX_FILE + 1, 97)))[0] === 413, '超過 20 MB：413');
  ok((await send(id, 'x', { files: Array(9).fill('a') })).json.error === 'too_many_files', '一則最多 8 個');
  ok(cleanName('a\u202egnp.exe') === 'a_gnp.exe' && cleanName('../../etc/passwd') === '_.._etc_passwd' && cleanName('') === 'file' && [...cleanName('長'.repeat(300) + '.pdf')].length === 104, '檔名清理', [cleanName('../../etc/passwd')]);

  seq({ status: 529, type: 'overloaded_error', headers: { 'retry-after': '0.01' } }); const [, t2] = await up('b.txt', 'b'); await send(id, 'x', { files: [t2.id] });
  api.script = () => ({ blocks: [{ code: 'x', files: [['新.csv', '1', 'text/csv']] }, { text: 'ok' }] });
  const rr = await retry(id); const again = await retry(id);
  ok(rr.done.state === 'done' && api.calls[api.calls.length - 1].text.includes('b.txt'), '重做時附檔還在');
  ok((await call(ADMIN, 'GET', '/hi/files/' + rr.done.files[0].id)).status === 404 && again.done.files.length === 1, '重做後舊回答的檔案不能再下載');
  await dos.ring(id); ok(api.deleted.length === 2, '　　並從 Anthropic 刪掉', api.deleted);

  api.fileDown = true;
  ok((await J(call(ADMIN, 'DELETE', '/hi/chats/' + id)))[1].ok, '刪對話');
  await dos.ring(id); const left = sq.prepare('SELECT COUNT(*) n FROM hi_files WHERE chat_id = ?').get(id).n;
  ok(left > 0 && dos.storeOf(id).alarmAt > Date.now() + 60e3, 'Anthropic 暫時連不上：留著，稍後再刪', left);
  api.fileDown = false; await dos.ring(id);
  ok(sq.prepare('SELECT COUNT(*) n FROM hi_files WHERE chat_id = ?').get(id).n === 0 && api.files.size === 0, 'Anthropic 端的檔案也刪乾淨', [...api.files.keys()]);
  ok(['hi_chats', 'hi_msgs', 'hi_data'].every(t => sq.prepare(`SELECT COUNT(*) n FROM ${t} WHERE user_id = 'adm'`).get().n === 0) && sq.prepare('SELECT SUM(usd) v FROM hi_usage').get().v > 0, '對話內容全刪，花費紀錄留著（刪對話不能洗掉額度）');
  ok((await call(ADMIN, 'GET', '/hi/chats/' + id)).status === 404, '刪掉後 404');

  const id3 = await newChat(); for (let i = 0; i < 90; i++) sq.prepare("INSERT INTO hi_files VALUES (?, 'adm', ?, 'ai', 'x', 1, 't', 'out', 0, ?, 'm', 0)").run('f' + i, api.addFile('x', 'x', 't', true), id3);
  await call(ADMIN, 'DELETE', '/hi/chats/' + id3); let rings = 0; while (dos.storeOf(id3).m.has('purge') && rings++ < 9) await dos.ring(id3);
  ok(api.files.size === 0 && rings === 3, '檔案很多時分批刪', [api.files.size, rings]);
  const id4 = await newChat(); api.script = () => ({ blocks: [{ hang: true }] }); const p = send(id4, 'x'); await until(() => dos.inst(id4).turn);
  await call(ADMIN, 'DELETE', '/hi/chats/' + id4); await p;
  ok(sq.prepare('SELECT COUNT(*) n FROM hi_msgs WHERE chat_id = ?').get(id4).n === 0, '回答中刪對話：先停再刪，不留殘列');
}

console.log('過大內容');
{
  const s = 'x'.repeat(499999) + '😀' + '字'.repeat(700000);
  const c = chunks(s); ok(c.join('') === s && c.length === 3 && c.every(x => Buffer.byteLength(x) < 2e6 && Buffer.from(x).toString() === x), '切塊：不切壞 emoji、每塊放得進一列', c.map(x => x.length));
  reset(); const id = await newChat();
  seq({ blocks: [{ search: 'q', enc: '加密😀'.repeat(400000) }, { text: '字'.repeat(1000) }] }, { blocks: [{ text: 'ok' }] });
  const r = await send(id, 'a'), r2 = await send(id, 'b');
  ok(r.done.state === 'done' && r2.done.state === 'done' && api.calls[1].text.includes('加密😀'.repeat(400000)), '單則超過 2 MB：分列存、原樣送回');
  ok((await send(id, 'x'.repeat(100001))).status === 413 && (await send(id, 'x'.repeat(1100000))).status === 413 && (await send(id, '  ')).json.error === 'empty', '太長 413、空白擋下');
  const n = api.calls.length; sq.prepare("UPDATE hi_data SET data = ? WHERE kind = 'api' AND n = 0 AND msg_id = (SELECT id FROM hi_msgs WHERE seq = 0)").run(JSON.stringify([{ role: 'user', content: [{ type: 'text', text: 'y'.repeat(29 * 1024 * 1024) }] }]));
  const r3 = await send(id, 'c'); ok(r3.done.state === 'error' && /新對話/.test(r3.done.note) && api.calls.length === n, '整段超過請求上限：不送出、請使用者開新對話', r3.done);

  reset(); const id2 = await newChat(); let hit = 0;
  env.DB.fail = (sql, a) => /INTO hi_data/.test(sql) && a[1] === 'api' && a[2] === 0 && String(a[5]).includes('E'.repeat(50)) && ++hit;
  seq({ blocks: [{ search: 'q' }, { text: '有存到' }] }, { blocks: [{ text: 'ok' }] });
  const w = await send(id2, 'a'); await send(id2, 'b');
  ok(hit === 2 && w.done.state === 'done' && api.calls[1].text.includes('有存到') && !api.violations.length, '完整紀錄存不進去：退成只存文字，對話接得下去', [hit, api.violations]);
}

console.log('其他輸入');
{
  reset(); const id = await newChat();
  ok((await J(call(ADMIN, 'PATCH', '/hi/chats/' + id, { title: ' 新 名稱 ' })))[1].ok && (await get(id)).title === '新 名稱' && (await J(call(ADMIN, 'PATCH', '/hi/chats/' + id, { title: '' })))[0] === 400, '改名');
  ok((await send(id, 'x', { effort: 'constructor' })).json.error === 'bad_effort' && (await send(id, 'x', { files: 'a' })).json.error === 'bad_file', '強度與附檔格式要對');
  ok((await J(call(ADMIN, 'PUT', '/hi/chats', {})))[0] === 405 && (await J(call(ADMIN, 'GET', '/hi/zzz')))[0] === 404 && (await retry(id)).json.error === 'nothing', '405／404／沒有可以重做的');
  await send(id, 'x'); ok((await get(id)).title === '新 名稱', '自己取的名稱不會被自動標題蓋掉');
  ok(!logs.some(l => /秘密|secret|k-test|危險|x{5}/.test(l)), 'log 裡沒有對話內容與金鑰', logs.slice(0, 5));
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
