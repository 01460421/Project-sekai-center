/* hi-byok.js 的測試：四種格式的請求與串流、錯誤、金鑰外洩、主機白名單、換供應商的歷史、次數限制。
   供應商全是這裡的假伺服器，金鑰是假的，不會連外。跑法：node worker/test/hi-byok.mjs */
import { DatabaseSync } from 'node:sqlite';
import { inspect } from 'node:util';
import { AI_PROVIDERS, aiProvider } from '../../data/ai-providers.js';
import { Byok, ByokErr, callProvider, testKey, scrub, classify, fold, forStore, findTools, attachBlocks, claimByok, regionClosed, cacheId } from '../src/hi-byok.js';

let fail = 0, n = 0;
const ok = (c, name, extra) => { n++; if (c) console.log('  ✓ ' + name); else { fail++; console.log('  ✕ ' + name, extra === undefined ? '' : inspect(extra, { depth: 6 }).slice(0, 900)); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), near = (a, b) => Math.abs(a - b) < 1e-9;
globalThis.fetch = () => { throw new Error('測試不可以連外'); };

const KEY = 'fake-KEY-not-real-0123456789-QwErTyUiOp-zz9Q', PNG = 'iVBORw0KGgoAAAANSUhEUg==';
const TOOLS = [
  { type: 'web_search_20260318', name: 'web_search', max_uses: 4, allowed_domains: ['a.test'] }, { type: 'web_fetch_20260318', name: 'web_fetch', allowed_domains: ['a.test'] },
  { type: 'code_execution_20260521', name: 'code_execution' }, { type: 'tool_search_tool_regex_20251119', name: 'tool_search_tool_regex' },
  { name: 'site_live', description: '台服目前活動', input_schema: { type: 'object', properties: {} } },
  { name: 'site_data', description: '查資料表', input_schema: { type: 'object', properties: { q: { type: 'string' } } }, allowed_callers: ['direct', 'code_execution_20260120'] },
  { name: 'gacha_odds', description: '抽卡機率與天井', input_schema: { type: 'object', properties: { pulls: { type: 'integer' } } }, defer_loading: true },
  { name: 'browse_cards', description: '篩選卡片', input_schema: { type: 'object', properties: {} }, defer_loading: true },
];
const U = text => ({ role: 'user', content: [{ type: 'text', text }] });
const req = (messages, more) => Object.assign({ system: '規則', tools: TOOLS, max_tokens: 32000, messages }, more);

/* 假供應商：replies 依序回；每筆是 {status, body, headers} 或 {sse:[…], cut, hang, raw}。step＝一次送幾個位元組，用來切碎 UTF-8 與 JSON */
function fake(replies, step = 7) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init, head: new Headers(init.headers), body: init.body ? JSON.parse(new TextDecoder().decode(init.body)) : null });
    const r = replies[Math.min(calls.length - 1, replies.length - 1)];
    if (r.throw) throw r.throw;
    if (!r.sse && r.raw === undefined) return new Response(r.body === undefined ? null : typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status || 200, headers: Object.assign({ 'content-type': 'application/json' }, r.headers) });
    const u8 = new TextEncoder().encode(r.raw !== undefined ? r.raw : r.sse.map(x => (typeof x === 'string' ? x : `${x.type ? `event: ${x.type}\r\n` : ''}data: ${JSON.stringify(x)}\r\n\r\n`)).join(''));
    let i = 0;
    return new Response(new ReadableStream({ pull(c) {
      if (i < u8.length) { c.enqueue(u8.slice(i, i += step)); return; }
      if (r.cut) { c.error(new TypeError('terminated ' + KEY)); return; }
      if (r.hang) return new Promise(() => {});
      c.close();
    } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  f.calls = calls; return f;
}
/* 照 hi.js 的 onEvent 組裝，確認它看得懂 */
function assemble() {
  const st = { blocks: [], json: {}, usage: {}, stop: '', ended: false, bad: [] };
  st.on = e => {
    const s = st.blocks[e.index];
    if (e.type === 'message_start') Object.assign(st.usage, e.message.usage);
    else if (e.type === 'content_block_start') { if (s) st.bad.push('重複的 index'); st.blocks[e.index] = { b: e.content_block, ok: false }; }
    else if (e.type === 'content_block_delta') {
      if (!s || s.ok) { st.bad.push('delta 沒有對應的區塊'); return; }
      const d = e.delta;
      if (d.type === 'text_delta') s.b.text = (s.b.text || '') + d.text; else if (d.type === 'input_json_delta') st.json[e.index] = (st.json[e.index] || '') + d.partial_json;
      else if (d.type === 'thinking_delta') s.b.thinking = (s.b.thinking || '') + d.thinking; else if (d.type === 'signature_delta') s.b.signature = (s.b.signature || '') + d.signature; else st.bad.push(d.type);
    } else if (e.type === 'content_block_stop') { if (!s) st.bad.push('stop 沒有對應的區塊'); if (st.json[e.index]) s.b.input = JSON.parse(st.json[e.index]); s.ok = true; }
    else if (e.type === 'message_delta') { if (e.delta.stop_reason) st.stop = e.delta.stop_reason; for (const k in e.usage) if (e.usage[k] != null) st.usage[k] = e.usage[k]; }
    else if (e.type === 'message_stop') st.ended = true;
  };
  st.content = () => st.blocks.filter(Boolean).map(x => x.b); st.text = () => st.content().filter(b => b.type === 'text').map(b => b.text).join(''); st.uses = () => st.content().filter(b => b.type === 'tool_use');
  return st;
}
async function go(cfg, request, replies, o = {}) {
  const f = Array.isArray(replies) ? fake(replies, o.step) : replies, st = assemble(); let r = null, err = null, beats = 0;
  try { r = await callProvider(cfg, request, { fetch: f, signal: o.signal, onEvent: e => { st.on(e); if (o.each) o.each(e); }, onBeat: () => beats++ }); } catch (e) { err = e; }
  return { f, st, r, err, beats, c: f.calls[f.calls.length - 1] };
}
const mk = (provider, model, grade = 2, key = KEY) => new Byok({ provider, key, model }, grade);

/* ---- 每種格式怎麼說同一件事 ---- */
const AN = {
  ids: ['anthropic', 'deepseek', 'openrouter', 'qwen', 'kimi'],
  text: (t, stop = 'end_turn') => [{ type: 'message_start', message: { model: 'm', usage: { input_tokens: 100, output_tokens: 1 } } }, { type: 'ping' }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, ...[...t].map(c => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: c } })), { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: stop }, usage: { input_tokens: 90, cache_read_input_tokens: 10, output_tokens: 5 } }, { type: 'message_stop' }],
  tools: list => [{ type: 'message_start', message: { model: 'm', usage: { input_tokens: 100, output_tokens: 1 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'SIG1' } }, { type: 'content_block_stop', index: 0 },
    ...list.flatMap((x, i) => [{ type: 'content_block_start', index: i + 1, content_block: { type: 'tool_use', id: x.id, name: x.name, input: {} } }, ...JSON.stringify(x.input).match(/[\s\S]{1,3}/g).map(p => ({ type: 'content_block_delta', index: i + 1, delta: { type: 'input_json_delta', partial_json: p } })), { type: 'content_block_stop', index: i + 1 }]),
    { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { input_tokens: 90, cache_read_input_tokens: 10, output_tokens: 5 } }, { type: 'message_stop' }],
  max: 'max_tokens', refuse: 'refusal', error: { type: 'error', error: { type: 'overloaded_error', message: 'busy ' + KEY } },
};
const RE = {
  ids: ['openai', 'grok'],
  end: (type, why) => ({ type: why ? 'response.incomplete' : 'response.completed', response: { incomplete_details: why ? { reason: why } : null, usage: { input_tokens: 100, input_tokens_details: { cached_tokens: 10 }, output_tokens: 5 } } }),
  text: (t, why) => [{ type: 'response.created', response: {} }, { type: 'response.output_item.added', output_index: 0, item: { type: 'message', id: 'msg1', phase: 'final_answer' } }, ...[...t].map(c => ({ type: 'response.output_text.delta', output_index: 0, delta: c })), { type: 'response.output_item.done', output_index: 0, item: { type: 'message' } }, RE.end('', why)],
  tools: (list, whole) => [{ type: 'response.output_item.added', output_index: 0, item: { type: 'reasoning', id: 'rs1' } }, { type: 'response.output_item.done', output_index: 0, item: { type: 'reasoning', id: 'rs1', summary: [], encrypted_content: 'ENC1' } },
    ...list.flatMap((x, i) => [{ type: 'response.output_item.added', output_index: i + 1, item: { type: 'function_call', id: 'fc' + i, call_id: x.id, name: x.name, arguments: '' } }, ...(whole ? [] : JSON.stringify(x.input).match(/[\s\S]{1,3}/g).map(p => ({ type: 'response.function_call_arguments.delta', output_index: i + 1, delta: p }))), { type: 'response.output_item.done', output_index: i + 1, item: { type: 'function_call', id: 'fc' + i, call_id: x.id, name: x.name, arguments: JSON.stringify(x.input) } }]), RE.end()],
  max: 'max_output_tokens', refuse: 'content_filter', error: { type: 'response.failed', response: { error: { code: 'server_is_overloaded', message: 'busy ' + KEY } } },
};
const gem = (parts, more) => Object.assign({ candidates: [{ content: { role: 'model', parts } }] }, more), gUse = { usageMetadata: { promptTokenCount: 100, cachedContentTokenCount: 10, candidatesTokenCount: 2, thoughtsTokenCount: 3 } };
const GE = {
  ids: ['gemini'],
  text: (t, why = 'STOP') => [gem([{ text: '想一下', thought: true }]), ...[...t].map(c => gem([{ text: c }])), { candidates: [{ content: { parts: [{ text: '', thoughtSignature: 'TS' }] }, finishReason: why }], ...gUse }],
  tools: list => [...list.map((x, i) => gem([Object.assign({ functionCall: { id: x.id, name: x.name, args: x.input } }, i ? {} : { thoughtSignature: 'GSIG' })])), { candidates: [{ finishReason: 'STOP' }], ...gUse }],
  max: 'MAX_TOKENS', refuse: 'SAFETY', error: { error: { code: 503, status: 'UNAVAILABLE', message: 'The model is overloaded ' + KEY } },
};
const ch = (delta, why) => ({ object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: why || null }] }), cUse = { object: 'chat.completion.chunk', choices: [], usage: { prompt_tokens: 100, prompt_tokens_details: { cached_tokens: 10 }, completion_tokens: 5 } };
const CH = {
  ids: ['mistral', 'groq'],
  text: (t, why = 'stop') => [ch({ role: 'assistant', content: '' }), ...[...t].map(c => ch({ content: c })), ch({}, why), cUse, 'data: [DONE]\n\n'],
  tools: list => [...list.flatMap((x, i) => [ch({ tool_calls: [{ index: i, id: x.id, type: 'function', function: { name: x.name, arguments: '' } }] }), ...JSON.stringify(x.input).match(/[\s\S]{1,3}/g).map(p => ch({ tool_calls: [{ index: i, function: { arguments: p } }] }))]), ch({}, 'tool_calls'), cUse, 'data: [DONE]\n\n'],
  max: 'length', refuse: 'content_filter', error: { error: { message: 'capacity exceeded ' + KEY, type: 'over_capacity' } },
};
const ALL = [AN, RE, GE, CH].flatMap(D => D.ids.map(id => [id, D]));
const ONE = [{ id: 'call_1', name: 'site_data', input: { q: '星乃一歌 ★4「夜」' } }], TWO = [...ONE, { id: 'call_2', name: 'site_live', input: {} }];
const RESULTS = list => ({ role: 'user', content: list.map(x => ({ type: 'tool_result', tool_use_id: x.id, content: '結果 ' + x.name })) });

ok(ALL.length === AI_PROVIDERS.length, '十家都有測到');
for (const [id, D] of ALL) {
  console.log(id);
  const cfg = () => mk(id), p = aiProvider(id);
  /* 純文字 */
  let x = await go(cfg(), req([U('你好')]), [{ sse: D.text('世界計畫🎵好') }]);
  ok(!x.err && x.st.text() === '世界計畫🎵好' && x.r.stop === 'end_turn' && x.st.stop === 'end_turn' && x.st.ended && !x.st.bad.length && x.beats > 0, '純文字，切碎的中文與 emoji 沒壞', [x.err, x.st]);
  ok(x.r.usage.input_tokens === 90 && x.r.usage.cache_read_input_tokens === 10 && x.r.usage.output_tokens === 5, '用量：快取分開算', x.r.usage);
  ok(x.f.calls.length === 1 && x.c.url.startsWith(p.url.split('{')[0]) && x.c.init.redirect === 'manual' && x.c.head.get(p.auth.header) === p.auth.prefix + KEY && !x.c.url.includes(KEY) && !JSON.stringify(x.c.body).includes(KEY), '金鑰只在標頭，網址與本體都沒有');
  ok(!x.c.head.has('origin') && !x.c.head.has('cookie') && !/temperature|top_p|top_k/.test(JSON.stringify(x.c.body)), '沒有帶瀏覽器標頭與取樣參數');
  /* 一次與多次工具，參數切碎 */
  const c1 = cfg(), ask = U('一歌的卡？');
  x = await go(c1, req([ask]), [{ sse: D.tools(ONE) }], { step: 5 });
  ok(!x.err && x.r.stop === 'tool_use' && x.st.uses().length === 1 && same(x.st.uses()[0].input, ONE[0].input) && x.st.uses()[0].name === 'site_data', '一次工具，切碎的參數拼得回來', [x.err, x.st.content()]);
  const y = await go(cfg(), req([ask]), [{ sse: D.tools(TWO) }]);
  ok(!y.err && y.st.uses().length === 2 && y.st.uses()[1].name === 'site_live' && new Set(y.st.uses().map(b => b.id)).size === 2 && y.st.uses().every(b => /^[A-Za-z0-9_-]+$/.test(b.id)), '一則兩個工具', y.st.content());
  /* 工具結果送回 */
  const back = y.st.content(), uses = y.st.uses(), loop = [ask, { role: 'assistant', content: back }, RESULTS(uses.map(u => ({ id: u.id, name: u.name })))];
  const z = await go(c1, req(loop), [{ sse: D.text('好了') }]), b = z.c.body, s = JSON.stringify(b);
  ok(!z.err && z.st.text() === '好了' && !s.includes('_byok') && s.includes('結果 site_data'), '工具結果送回，請求裡沒有內部欄位', z.err || s);
  if (D === AN) { const m = b.messages; ok(m.length === 3 && m[1].content[0].type === 'thinking' && m[1].content[0].signature === 'SIG1' && m[2].content.every(q => q.type === 'tool_result') && b.model === p.models[2].id, '同一輪的思考原樣帶回', m); }
  if (D === RE) { const i = b.input; ok(i[1].encrypted_content === 'ENC1' && i[2].type === 'function_call' && i[2].call_id === uses[0].id && i[4].type === 'function_call_output' && b.store === false && b.tools.every(t => t.strict === false && t.type === 'function'), '加密思考照順序帶回；store、strict 關掉', i); }
  if (D === GE) { const c = b.contents; ok(c[1].role === 'model' && c[1].parts[0].thoughtSignature === 'GSIG' && !c[1].parts[1].thoughtSignature && c[2].parts[0].functionResponse.name === 'site_data' && c[2].parts[0].functionResponse.id === c[1].parts[0].functionCall.id && c[2].parts[0].functionResponse.response.result === '結果 site_data', '思考簽章在原本的 part，結果對得到名稱與代號', c); }
  if (D === CH) { const m = b.messages; ok(m[0].role === 'system' && m[2].tool_calls.length === 2 && m[3].role === 'tool' && m[3].tool_call_id === m[2].tool_calls[0].id && m[4].tool_call_id === m[2].tool_calls[1].id && (id !== 'mistral' || /^[A-Za-z0-9]{9}$/.test(m[3].tool_call_id)), '每個結果各一則、緊接在呼叫後面', m); }
  /* 工具失敗要看得出來 */
  const bad = await go(cfg(), req([ask, { role: 'assistant', content: back }, { role: 'user', content: uses.map(u => ({ type: 'tool_result', tool_use_id: u.id, content: '讀不到', is_error: true })) }]), [{ sse: D.text('x') }]);
  ok(/錯誤：讀不到|"error":"讀不到"|"is_error":true/.test(JSON.stringify(bad.c.body)), '工具失敗有標示');
  /* 圖片 */
  const pic = { role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }, { type: 'text', text: '這是誰' }] }, c3 = cfg();
  x = await go(c3, req([pic]), [{ sse: D.text('x') }]);
  const sent = JSON.stringify(x.c.body);
  ok(c3.spec.image ? sent.includes(PNG) && !c3.off.has('image') : !sent.includes(PNG) && c3.off.has('image') && sent.includes('看不到'), c3.spec.image ? '圖片有送' : '看不到圖的模型：換成一句話並回報', sent.slice(0, 300));
  /* 停止原因 */
  const mx = await go(cfg(), req([U('x')]), [{ sse: D.text('半', D.max) }]), rf = await go(cfg(), req([U('x')]), [{ sse: D.text('半', D.refuse) }]);
  ok(mx.r && mx.r.stop === 'max_tokens' && rf.r && rf.r.stop === 'refusal', '寫滿與拒答', [mx.err, mx.r, rf.err, rf.r]);
  /* 串流中途錯誤、中斷 */
  const half = D.text('半句').slice(0, D === AN ? 4 : 3), c4 = cfg();
  x = await go(c4, req([U('x')]), [{ sse: [...half, D.error] }]);
  ok(x.err instanceof ByokErr && x.err.code === 'overloaded' && x.err.retry && !JSON.stringify(Object.assign({}, x.err)).includes('QwErTy') && x.st.text().startsWith('半'), '中途錯誤：有代碼、先前的字留著、金鑰遮掉', x.err);
  ok(c4.usd > 0, '中途停下也估得到花費', c4.usd);
  const e1 = await go(cfg(), req([U('x')]), [{ sse: half }]), e2 = await go(cfg(), req([U('x')]), [{ sse: half, cut: true }]), e3 = await go(cfg(), req([U('x')]), [{ raw: 'data: {"type":\n\n' }]);
  ok([e1, e2, e3].every(q => q.err instanceof ByokErr && q.err.code === 'disconnected' && !inspect(q.err).includes(KEY)), '提早結束、連線斷掉、壞掉的 JSON 都是中斷', [e1.err, e2.err, e3.err]);
  /* 使用者按停止 */
  const ac = new AbortController(), t0 = Date.now(); x = await go(cfg(), req([U('x')]), [{ sse: half, hang: true }], { signal: ac.signal, each: e => { if (e.type === 'content_block_delta') setTimeout(() => ac.abort(), 5); } });
  ok(x.err && x.err.code === 'stopped' && Date.now() - t0 < 1500, '按停止馬上放手', x.err);
}

console.log('各家的特別處理');
{
  let x = await go(mk('anthropic'), req([U('x')]), [{ sse: AN.text('x') }]), b = x.c.body;
  ok(x.c.head.get('anthropic-version') === '2026-10-21' && !x.c.head.has('anthropic-beta') && !b.fallbacks && !b.context_management && !b.container && b.thinking.type === 'adaptive' && b.output_config.effort === 'medium' && b.cache_control, 'Claude：沒有 beta、fallback、壓縮、沙盒');
  ok(!b.tools.some(t => /code_execution/.test(t.type || '')) && same(b.tools[0].allowed_callers, ['direct']) && b.tools.some(t => t.defer_loading) && b.tools.find(t => t.name === 'site_data').allowed_callers === undefined && /執行程式/.test(b.system[0].text) && !/上網查資料/.test(b.system[0].text), 'Claude：上網只准直接呼叫，程式執行拿掉並告訴模型', b.tools);
  for (const id of ['deepseek', 'openrouter', 'qwen', 'kimi']) {
    const c = mk(id); x = await go(c, req([U('x')]), [{ sse: AN.text('x') }]); b = x.c.body;
    ok(!b.tools.some(t => t.type || t.defer_loading || t.allowed_callers) && b.tools.some(t => t.name === 'tool_search') && !b.tools.some(t => t.name === 'gacha_odds') && c.off.has('web') && c.off.has('code') && /上網查資料/.test(b.system[0].text), id + '：伺服器端工具拿掉並回報，延後的工具改成 tool_search');
    ok(id === 'openrouter' ? b.thinking && b.messages[0].content[0].cache_control : !b.thinking && !JSON.stringify(b).includes('cache_control'), id + '：思考與快取參數只給 Claude 模型');
  }
  ok(mk('qwen').spec.effort === null, 'qwen3.7-plus 不送 effort');
  const c = mk('kimi'), got = JSON.parse(c.search(TOOLS, '抽卡 天井'));
  x = await go(c, req([U('x')]), [{ sse: AN.text('x') }]);
  ok(got.loaded[0].name === 'gacha_odds' && x.c.body.tools.some(t => t.name === 'gacha_odds') && !x.c.body.tools.some(t => t.name === 'browse_cards'), 'tool_search 找到的工具下一次就有');
  ok(JSON.parse(c.search(TOOLS, '股票')).loaded.length === 0 && JSON.parse(c.search(TOOLS, null)).loaded.length === 0 && findTools(TOOLS.filter(t => !t.type), '卡片')[0].name === 'browse_cards', '找不到就說沒有；參數亂給也不會壞');
  /* OpenRouter 的 Claude：工具清單變了，舊思考的簽章會對不上 */
  const o = mk('openrouter'), t1 = await go(o, req([U('x')]), [{ sse: AN.tools(ONE) }]), l = [U('x'), { role: 'assistant', content: t1.st.content() }, RESULTS(ONE)];
  const keep = await go(o, req(l), [{ sse: AN.text('x') }]); o.search(TOOLS, '抽卡'); const gone = await go(o, req(l), [{ sse: AN.text('x') }]);
  ok(JSON.stringify(keep.c.body).includes('SIG1') && !JSON.stringify(gone.c.body).includes('SIG1'), 'OpenRouter 的 Claude：載入新工具後不帶舊思考');

  x = await go(mk('grok'), req([U('x')]), [{ sse: RE.tools(TWO, true) }]);
  ok(x.st.uses().length === 2 && same(x.st.uses()[0].input, ONE[0].input) && x.c.body.include[0] === 'reasoning.encrypted_content', 'Grok：參數一次給完也收得到', x.st.content());
  const gif = { role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/gif', data: 'R0lGODlh' } }, { type: 'text', text: 'x' }] }, gk = mk('grok'); x = await go(gk, req([gif]), [{ sse: RE.text('x') }]);
  ok(gk.off.has('image') && !JSON.stringify(x.c.body).includes('R0lGOD'), 'Grok 不收 GIF');
  const ph = await go(mk('openai'), req([U('x')]), [{ sse: [...RE.text('先查').slice(0, -1), ...RE.tools([{ ...ONE[0] }]).map(e => (e.output_index == null ? e : { ...e, output_index: e.output_index + 1 }))] }]);
  const ph2 = await go(mk('openai'), req([U('x'), { role: 'assistant', content: ph.st.content() }, RESULTS(ONE)]), [{ sse: RE.text('x') }]);
  ok(ph2.c.body.input[1].phase === 'final_answer' && ph2.c.body.input[1].content === '先查' && ph2.c.body.input[2].encrypted_content === 'ENC1', 'OpenAI：文字的 phase 與順序有帶回', ph2.c.body.input);
  x = await go(mk('openai'), req([U('x')]), [{ sse: [{ type: 'response.refusal.delta', output_index: 0, delta: '不行' }, RE.end()] }]); ok(x.r.stop === 'refusal', 'OpenAI：拒答');
  x = await go(mk('openai'), req([U('x')]), [{ sse: [RE.end('', 'max_messages')] }]); ok(x.err && x.err.code === 'ai_error', 'OpenAI：不認得的未完成原因當錯誤');

  x = await go(mk('gemini'), req([U('x')]), [{ sse: [{ promptFeedback: { blockReason: 'SAFETY' }, ...gUse }] }]); ok(x.r && x.r.stop === 'refusal', 'Gemini：整個提示被擋');
  x = await go(mk('gemini'), req([U('x')]), [{ sse: [gem([{ text: 'x' }]), { candidates: [{ finishReason: 'MALFORMED_FUNCTION_CALL' }] }] }]); ok(x.err && x.err.code === 'ai_error', 'Gemini：工具呼叫壞掉當錯誤');
  x = await go(mk('gemini'), req([U('x')]), [{ sse: GE.text('答') }]); ok(x.st.text() === '答' && !x.st.text().includes('想'), 'Gemini：思考不會混進答案');
  ok(/models\/gemini-helium:streamGenerateContent\?alt=sse$/.test(x.c.url) && x.c.body.generationConfig.thinkingConfig.thinkingLevel === 'medium' && x.c.body.tools[0].functionDeclarations[0].parametersJsonSchema, 'Gemini：網址、思考程度、工具結構');
  x = await go(mk('gemini'), req([U('x'), { role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'site_live', input: {} }] }, RESULTS([{ id: 'a', name: 'site_live' }])]), [{ sse: GE.text('x') }]);
  ok(x.c.body.contents[1].parts[0].thoughtSignature === 'skip_thought_signature_validator', 'Gemini：沒有簽章時用官方的替代值');
  x = await go(mk('gemini'), req([U('x')]), [{ sse: [gem([{ functionCall: { name: 'site_live' } }]), gem([{ functionCall: { name: 'site_live' } }]), { candidates: [{ finishReason: 'STOP' }] }] }]);
  ok(x.st.uses().length === 2 && x.st.uses()[0].id !== x.st.uses()[1].id && same(x.st.uses()[0].input, {}), 'Gemini：沒給代號與參數也能用');

  const mi = [ch({ content: [{ type: 'thinking', thinking: [{ type: 'text', text: '想' }] }] }), ch({ content: [{ type: 'thinking', thinking: [{ type: 'text', text: '完' }] }, { type: 'text', text: '答' }] }), ch({ content: '案' }), ch({ tool_calls: [{ index: 0, id: 'AAAAAAAAA', function: { name: 'site_live', arguments: '{}' } }] }), ch({ tool_calls: [{ index: 0, id: 'BBBBBBBBB', function: { name: 'site_data', arguments: { q: 'x' } } }] }, 'tool_calls')];
  x = await go(mk('mistral', undefined, 3), req([U('x')]), [{ sse: mi }]);
  ok(!x.err && x.st.text() === '答案' && x.st.uses().length === 2 && x.st.uses()[1].input.q === 'x' && !x.st.bad.length, 'Mistral：三種 content、同 index 不同代號、參數是物件', x.err || x.st);
  const m2 = await go(mk('mistral', undefined, 3), req([U('x'), { role: 'assistant', content: x.st.content() }, RESULTS(x.st.uses())]), [{ sse: CH.text('x') }]);
  ok(m2.c.body.messages[2].content[0].thinking[0].text === '想完' && m2.c.body.reasoning_effort === 'high' && m2.c.body.max_tokens === 32000 && !m2.c.body.stream_options, 'Mistral：思考帶回');
  x = await go(mk('groq'), req([U('x')]), [{ sse: [ch({ reasoning: '想' }), ch({ content: '答' }), { ...ch({}, 'stop'), x_groq: { usage: { prompt_tokens: 7, completion_tokens: 3 } } }] }]);
  ok(x.st.text() === '答' && x.r.usage.input_tokens === 7 && x.c.body.max_completion_tokens === 32000 && x.c.body.stream_options.include_usage, 'Groq：思考不混進答案，x_groq 的用量也收', x.r);
  x = await go(mk('openrouter'), req([U('x')]), [{ sse: [': OPENROUTER PROCESSING\n\n', ...AN.text('好')] }]); ok(x.st.text() === '好', 'OpenRouter：略過註解行');
  x = await go(mk('kimi'), req([U('x')]), [{ raw: AN.text('好').map(e => 'data: ' + JSON.stringify(e)).join('\n\n') }]); ok(!x.err && x.st.ended, '最後一筆後面沒有空行也收得到', x.err);
}

console.log('錯誤分類（形狀取自各家文件；文件沒給範例的照共通形狀寫）');
{
  const E = (type, message, details) => ({ type: 'error', error: { type, message, details } }), G = (code, status, message) => ({ error: { code, status, message } }), O = (code, message, type) => ({ error: { code, message, type } });
  const T = [
    ['金鑰錯', 'bad_key', [['anthropic', 401, E('authentication_error', 'invalid x-api-key')], ['openai', 401, O('invalid_api_key', 'Incorrect API key provided')], ['gemini', 400, G(400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.')], ['grok', 400, { code: 'x', error: 'An incorrect API key was supplied' }], ['deepseek', 401, O('invalid_request_error', 'Authentication Fails')], ['mistral', 401, { message: 'Unauthorized' }], ['openrouter', 401, O(401, 'User not found.')], ['groq', 401, O('invalid_api_key', 'Invalid API Key')], ['qwen', 401, { code: 'InvalidApiKey', message: 'x' }], ['kimi', 401, O(null, 'Invalid Authentication', 'invalid_authentication_error')]]],
    ['餘額不足', 'no_credit', [['anthropic', 402, E('billing_error', 'x')], ['anthropic', 400, E('invalid_request_error', 'Your credit balance is too low')], ['openai', 429, O('credit_balance_exhausted', 'x', 'insufficient_quota')], ['gemini', 402, G(402, 'RESOURCE_EXHAUSTED', 'Your Prepay credit balance is depleted.')], ['deepseek', 402, O('x', 'Insufficient Balance')], ['mistral', 402, { code: '2308', message: 'Out of credits.' }], ['mistral', 402, { code: '2314', message: 'You need a subscription to access this API.' }], ['openrouter', 402, O(402, 'Insufficient credits')], ['qwen', 403, { code: 'Arrearage', message: 'Access denied' }], ['qwen', 403, { code: 'AllocationQuota.FreeTierOnly', message: 'x' }], ['kimi', 429, O(null, 'Account balance is insufficient', 'exceeded_current_quota_error')]]],
    ['到了上限', 'spend_limit', [['anthropic', 429, E('rate_limit_error', 'You have reached your API usage limits: x', { error_code: 'enforced_spend_limit_reached' })], ['anthropic', 400, E('invalid_request_error', 'You have reached your specified API usage limits')], ['openai', 429, O('api_key_spend_limit_exceeded', 'x', 'insufficient_quota')], ['mistral', 402, { code: '2313', message: 'x' }], ['mistral', 402, { code: '2300', message: 'x' }], ['qwen', 429, { code: 'BudgetLimitExceeded', message: 'x' }], ['qwen', 429, E('rate_limit_error', 'The budget configured in Budget Management has been exhausted. You will be unable to make further API calls until the budget limit is increased or reset.')], ['openrouter', 403, O(403, 'Budget limit exceeded (weekly limit).')], ['groq', 400, O('blocked_api_access', 'x')]]],
    ['限流', 'rate_limited', [['anthropic', 429, E('rate_limit_error', 'x')], ['openai', 429, O('rate_limit_exceeded', 'x')], ['gemini', 429, G(429, 'RESOURCE_EXHAUSTED', 'x')], ['mistral', 429, { code: '1300', message: 'Rate limit exceeded' }], ['openrouter', 429, O(429, 'Rate limit exceeded')], ['groq', 429, O('rate_limit_exceeded', 'x')], ['kimi', 429, O(null, 'x', 'rate_limit_reached_error')], ['grok', 429, { error: 'x' }], ['deepseek', 429, null], ['qwen', 429, { code: 'Throttling', message: 'x' }]]],
    ['地區', 'region', [['anthropic', 403, E('forbidden', 'Request not allowed')], ['openai', 403, O('unsupported_country_region_territory', 'Country, region, or territory not supported')], ['gemini', 400, G(400, 'FAILED_PRECONDITION', 'User location is not supported for the API use.')], ['gemini', 400, G(400, 'FAILED_PRECONDITION', 'Gemini API free tier is not available in your country.')], ['openrouter', 403, O(403, 'This model is not available in your region')]]],
    ['忙', 'overloaded', [['anthropic', 529, E('overloaded_error', 'x')], ['kimi', 429, O(null, 'x', 'engine_overloaded_error')], ['mistral', 429, { code: '3505', message: 'Not enough capacity' }], ['groq', 498, null], ['deepseek', 503, 'x']]],
    ['沒開通', 'no_permission', [['anthropic', 403, E('permission_error', 'x')], ['anthropic', 400, E('invalid_request_error', 'requires 30-day data retention')], ['gemini', 403, G(403, 'PERMISSION_DENIED', 'x')], ['qwen', 403, { code: 'Model.AccessDenied', message: 'x' }], ['mistral', 429, { code: '1300', message: 'x' }, { 'x-ratelimit-limit-req-minute': '0' }]]],
    ['沒有模型', 'no_model', [['anthropic', 404, E('not_found_error', 'model: x')], ['openai', 404, O('model_not_found', 'x')], ['mistral', 400, { object: 'error', message: 'Invalid model: nope', type: 'invalid_model', code: '1500' }], ['grok', 400, { error: 'The model grok-4.9 does not exist or your team x does not have access to it.' }], ['openrouter', 404, O(404, 'No endpoints found that support tool use')], ['kimi', 404, O(null, 'Model not found', 'resource_not_found_error')]]],
    ['太長', 'too_long', [['anthropic', 400, E('invalid_request_error', 'prompt is too long: 1 > 0')], ['openai', 400, O('context_length_exceeded', 'x')], ['kimi', 400, O(null, 'Input token length too long', 'invalid_request_error')], ['groq', 413, O('x', 'Request Entity Too Large')]]],
    ['免費層太小', 'too_big_tier', [['groq', 413, O('rate_limit_exceeded', 'Request too large for model on tokens per minute (TPM): Limit 8000, Requested 12000')]]],
    ['不知道', 'ai_error', [['openai', 500, 'oops'], ['anthropic', 502, null], ['gemini', 500, G(500, 'INTERNAL', 'x')]]],
  ];
  for (const [name, code, list] of T) { const bad = list.map(([id, st, body, h]) => [id, classify(aiProvider(id), st, body, new Headers(h))]).filter(r => r[1] !== code); ok(!bad.length, name + '（' + list.length + ' 種）', bad); }

  /* 真的走一次：不重試、句子有供應商名稱、不會是 401、不把原文交出去 */
  const f = fake([{ status: 401, body: O('invalid_api_key', 'Incorrect API key provided: ' + KEY) }]); let x = await go(mk('openai'), req([U('x')]), f);
  ok(f.calls.length === 1 && x.err.code === 'bad_key' && x.err.status === 502 && /GPT/.test(x.err.text) && !x.err.retry && x.err.message === 'bad_key', '金鑰錯：不重試，HTTP 不是 401');
  x = await go(mk('kimi'), req([U('x')]), [{ status: 429, body: O(null, 'x', 'rate_limit_reached_error'), headers: { 'retry-after': '7' } }]); ok(x.err.after === 7000 && x.err.retry && x.err.status === 429, '限流：帶回要等多久');
  x = await go(mk('anthropic'), req([U('x')]), [{ status: 403, body: E('forbidden', 'x') }]); ok(x.err.code === 'region' && !x.err.retry && /不支援你目前的連線地區/.test(x.err.text) && !/VPN|代理/i.test(x.err.text), '地區：照實說、不重試、不提 VPN', x.err);
  x = await go(mk('mistral'), req([U('x')]), [{ throw: new TypeError('connect to https://x/?k=' + KEY) }]); ok(x.err.code === 'network' && !inspect(x.err).includes(KEY), '連不上：原本的例外不外流');
  x = await go(mk('kimi'), req([U('x')]), [{ status: 200, body: O(null, 'Account balance is insufficient', 'exceeded_current_quota_error') }]); ok(x.err && x.err.code === 'no_credit', '狀態 200 卻回錯誤 JSON');
}

console.log('少帶一樣再試');
{
  const E = m => ({ status: 400, body: { type: 'error', error: { type: 'invalid_request_error', message: m } } }), good = { sse: AN.text('好') };
  let c = mk('anthropic'), x = await go(c, req([U('x')]), [E('tools.0: Web search is not enabled for this organization'), good]);
  ok(!x.err && x.f.calls.length === 2 && !x.c.body.tools.some(t => /^web_/.test(t.type || '')) && c.off.has('web') && /上網查資料/.test(x.c.body.system[0].text), '沒開通網路搜尋：拿掉再送，並告訴模型');
  c = mk('anthropic'); x = await go(c, req([U('x')]), [E('defer_loading is not available'), good]); ok(!x.err && x.c.body.tools.some(t => t.name === 'tool_search') && !JSON.stringify(x.c.body.tools).includes('defer_loading'), '不能延後載入：改用自己的搜尋');
  c = mk('deepseek'); x = await go(c, req([U('x'), { role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'site_live', input: {} }] }, RESULTS([{ id: 'a', name: 'site_live' }])]), [E('The thinking content must be passed back'), good]);
  ok(!x.err && !JSON.stringify(x.c.body.messages).includes('tool_use') && JSON.stringify(x.c.body.messages).includes('結果 site_live'), '思考對不上：工具往返改寫成文字');
  c = mk('openai'); x = await go(c, req([U('x')]), [{ status: 400, body: { error: { message: "Unsupported parameter: 'reasoning.effort'" } } }, { sse: RE.text('好') }]); ok(!x.err && !x.c.body.reasoning, '不收思考程度：拿掉再送');
  x = await go(mk('openai'), req([U('x')]), [{ status: 400, body: { error: { message: 'reasoning.effort thinking image web search defer_loading' } } }]); ok(x.err && x.f.calls.length <= 7, '一直被拒會停下來', x.f.calls.length);
}

console.log('金鑰');
{
  const c = mk('openai');
  ok(![JSON.stringify(c), inspect(c, { depth: 9, showHidden: true }), JSON.stringify(c.info()), Object.values(c).map(String).join()].some(s => s.includes(KEY) || s.includes('QwErTy')), '物件印出來、轉 JSON 都沒有金鑰'); let cl = ''; try { cl = JSON.stringify(structuredClone(Object.assign(Object.create(null), c))); } catch (e) {} ok(!cl.includes('QwErTy'), 'structuredClone（DO storage 用的）也沒有');
  const leaks = ['Incorrect API key provided: ' + KEY + '.', 'key fake-KEY-not*****************zz9Q bad', 'key ending in zz9Q', 'got ' + encodeURIComponent(KEY), 'b64 ' + btoa(KEY), 'part 789-QwErTyUi end', 'Authorization: Bearer ' + KEY, 'sk-proj-abcdefgh1234 other'];
  ok(leaks.every(s => !/QwErT|zz9Q|fake-KEY|abcdefgh|ZmFrZS/.test(scrub(s, KEY))), '整把、頭尾、編碼、片段都遮掉', leaks.map(s => scrub(s, KEY)));
  ok(scrub('messages.1.content.0: thinking blocks cannot be modified', KEY) === 'messages.1.content.0: thinking blocks cannot be modified', '一般訊息不會被改');
  ok(c.has('我的金鑰是 ' + KEY) && !c.has('你好'), '認得貼進對話框的金鑰'); c.forget(); const x = await go(c, req([U('x')]), [{ sse: RE.text('x') }]); ok(x.err && !x.f.calls.length && !c.has(KEY), '用完丟掉之後送不出去');
  const no = [null, 'x', {}, { provider: 'evil', key: KEY }, { provider: '__proto__', key: KEY }, { provider: 'openai' }, { provider: 'openai', key: 'short' }, { provider: 'openai', key: KEY + '\r\nx: 1' }, { provider: 'openai', key: KEY + '金' }, { provider: 'openai', key: KEY, model: '../../x y' }, { provider: 'openai', key: KEY, model: 5 }, { provider: 'gemini', key: KEY, model: 'a/../../b' }, { provider: ['openai'], key: KEY }];
  ok(no.every(r => { try { new Byok(r, 2); return false; } catch (e) { return e.code === 'bad_byok' && !e.text.includes(KEY); } }), '格式不對的一律拒絕（含換行、非英數、怪模型名）');
  let e = null; try { new Byok({ provider: 'qwen', key: 'sk-sp-fakefakefake' }, 2); } catch (q) { e = q; } ok(e && e.code === 'bad_key', 'Qwen 的訂閱方案金鑰直接說不能用');
  e = null; try { mk('deepseek', 'claude-opus-5-6'); } catch (q) { e = q; } ok(e && e.code === 'no_model', 'DeepSeek 填 Claude 模型名：擋下，不讓它悄悄換');
}

console.log('主機白名單與轉址');
{
  const seen = [];
  for (const p of AI_PROVIDERS) { const f = fake([{ status: 302, headers: { location: 'https://evil.test/' } }]), x = await go(mk(p.id), req([U('x')]), f); seen.push(f.calls.length === 1 && x.err && x.err.code === 'ai_error' && !x.err.retry && new URL(f.calls[0].url).hostname === new URL(p.url.replace('{model}', 'm')).hostname); }
  ok(seen.every(Boolean), '十家：轉址不跟、不重試', seen);
  const c = mk('openai'), f = fake([{ sse: RE.text('x') }]), tries = ['https://evil.test/v1', 'http://api.openai.com/v1', 'https://api.openai.com.evil.test/', 'https://api.openai.com@evil.test/', 'https://api.openai.com:8443/', 'https://api.anthropic.com/v1/messages', 'https://169.254.169.254/'];
  const r = await Promise.all(tries.map(u => c.send(f, u, { method: 'GET' }).then(() => 'sent', e => e.code))); ok(r.every(x => x === 'ai_error') && !f.calls.length, '別的主機、別家的主機、帶埠號或帳號的網址：連送都不送', r);
  const far = async () => { const q = new Response('{}', { status: 200 }); Object.defineProperty(q, 'url', { value: 'https://evil.test/' }); return q; }; const x = await go(c, req([U('x')]), Object.assign(far, { calls: [] })); ok(x.err && x.err.code === 'ai_error', '回應來自別的主機：不收');
}

console.log('換供應商時的歷史');
{
  const HIST = [
    { role: 'assistant', content: [{ type: 'compaction', content: '更早聊過一歌' }, { type: 'text', text: '好的' }] }, U('查一下'),
    { role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: 'CLAUDE' }, { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'x' } }, { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ url: 'https://a.test', encrypted_content: 'EEE' }] }, { type: 'text', text: '查到了', citations: [{ type: 'web_search_result_location', encrypted_index: 'EI' }] }, { type: 'redacted_thinking', data: 'RRR' }, { type: 'fallback', from: {}, to: {} }, { type: 'tool_use', id: 't1', name: 'site_data', input: { q: '卡' }, caller: { type: 'direct' } }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: '舊結果' + '長'.repeat(9000) }] }] }, { role: 'assistant', content: [{ type: 'text', text: '答案是咲希' }] },
    { role: 'user', content: [{ type: 'image', source: { type: 'file', file_id: 'file_1' } }, { type: 'document', source: { type: 'file', file_id: 'file_2' }, title: '表.pdf' }, { type: 'container_upload', file_id: 'file_1' }, { type: 'text', text: '看附檔' }] }, { role: 'assistant', content: [{ type: 'text', text: '看了' }] },
  ];
  const before = JSON.stringify(HIST);
  for (const [id, D] of ALL) {
    const x = await go(mk(id), req([...HIST, U('那現在呢')]), [{ sse: D.text('x') }]), s = JSON.stringify(x.c.body);
    ok(!x.err && !/CLAUDE|RRR|EEE|"EI"|file_1|file_2|server_tool_use|container_upload|compaction|fallback|"tool_use"|tool_result|functionCall|tool_calls|"function_call"/.test(s) && /更早聊過一歌/.test(s) && /答案是咲希/.test(s) && /舊結果/.test(s) && /表\.pdf/.test(s) && s.length < 12000, id + '：別家的簽章、密文、檔案代號都沒送，文字與查到的資料還在', x.err || s.slice(0, 1500));
    const roles = (x.c.body.messages || x.c.body.contents || x.c.body.input).map(m => m.role).filter(r => r !== 'system'); ok(roles[0] === 'user' && roles[roles.length - 1] === 'user' && roles.every((r, i) => !i || r !== roles[i - 1]), id + '：從使用者開始、角色交替', roles);
  }
  ok(JSON.stringify(HIST) === before, '沒有改到傳進來的歷史');
  /* 存進 D1 的 */
  const t = await go(mk('openai'), req([U('x')]), [{ sse: RE.tools(ONE) }]), saved = JSON.stringify(forStore([{ role: 'assistant', content: t.st.content() }, RESULTS(ONE), { role: 'assistant', content: [{ type: 'text', text: '完' }] }]));
  ok(!/_byok|ENC1|thinking|tool_use|tool_result/.test(saved) && /結果 site_data/.test(saved) && /完/.test(saved), 'forStore：思考、密文、工具區塊都不落地', saved);
  ok(!JSON.stringify(forStore([{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }] }])).includes(PNG), 'forStore：圖片不落地');
  ok(same(fold(fold(HIST)), fold(HIST)), '改寫兩次跟一次一樣');
  /* 太長 */
  const long = []; for (let i = 0; i < 60; i++) long.push(U(`第${i}題 ` + '長'.repeat(4000)), { role: 'assistant', content: [{ type: 'text', text: '答' }] });
  const c = mk('groq'), x = await go(c, req([...long, U('最後一題')]), [{ sse: CH.text('x') }]), s = JSON.stringify(x.c.body);
  ok(!x.err && /最後一題/.test(s) && /第59題/.test(s) && !/第0題 /.test(s) && c.off.has('history') && x.c.body.messages[1].role === 'user', '歷史太長：丟最舊的並回報', x.err);
  const h = mk('anthropic', undefined, 1), y = await go(h, req([...long, U('最後')]), [{ sse: AN.text('x') }]); ok(!y.err && JSON.stringify(y.c.body.messages).length * 1.3 < 110000, 'Haiku：不超過 10 萬 token 的加價門檻', JSON.stringify(y.c.body.messages).length);
  const z = await go(mk('groq'), req([U('長'.repeat(100000))]), [{ sse: CH.text('x') }]); ok(z.err && z.err.code === 'too_long' && !z.f.calls.length, '單則就太長：不送，直接說');
  const big = [U('查'), { role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'site_data', input: {} }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: '長'.repeat(50000) }] }, { role: 'assistant', content: [{ type: 'tool_use', id: 'b', name: 'site_data', input: {} }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'b', content: '新'.repeat(40000) }] }];
  const w = await go(mk('groq'), req(big), [{ sse: CH.text('x') }]), wm = w.c && w.c.body.messages; ok(!w.err && wm.filter(m => m.role === 'tool')[0].content.length < 2000 && wm.filter(m => m.role === 'tool')[1].content.length === 40000, '同一輪查太多：先縮短比較早的結果', w.err);
}

console.log('費用');
{
  const u = (i, r, w, o, web) => ({ input_tokens: i, cache_read_input_tokens: r, cache_creation_input_tokens: w, output_tokens: o, server_tool_use: { web_search_requests: web || 0 } });
  ok(near(mk('anthropic', undefined, 3).cost(u(1e6, 1e6, 1e6, 1e6, 2)), 4 + 0.2 + 5 + 20 + 0.02), 'Claude：快取價與搜尋費', mk('anthropic', undefined, 3).cost(u(1e6, 1e6, 1e6, 1e6, 2)));
  ok(near(mk('openrouter', undefined, 3).cost(u(0, 1e6, 0, 0)), 0.2) && near(mk('openai').cost(u(1e5, 1e5, 0, 0)), 0.4), 'OpenRouter 的 Claude 有快取價；其他家照原價（只會高估）');
  ok(near(mk('openai').cost(u(3e5, 0, 0, 1e6)), 1.2 + 15) && near(mk('anthropic', undefined, 1).cost(u(1e5, 1, 0, 0)), 0.05 + 0.5 * 0.1 / 1e6), '長提示的價格', mk('anthropic', undefined, 1).cost(u(1e5, 1, 0, 0)));
  const c = mk('openai', 'gpt-custom-1'), x = await go(c, req([U('x')]), [{ sse: RE.text('x') }]); ok(!x.err && c.cost(u(1, 0, 0, 1)) === null && c.info().usd === null && !x.c.body.reasoning, '自己填的模型：不猜價格、不送思考程度');
  ok(mk('openai', 'gpt-6-luna', 3).cost(u(1e5, 0, 0, 0)) === 0.01, '改填同一家的別的年級：照那個模型的價');
  const d = mk('gemini'); await go(d, req([U('x')]), [{ sse: GE.text('x') }]); await go(d, req([U('x')]), [{ sse: GE.text('x') }]); ok(near(d.usd, 2 * (100 * 1.5 + 5 * 7.5) / 1e6) && same(Object.keys(d.info()), ['provider', 'name', 'model', 'usd', 'off']), '同一輪幾次呼叫會累加', d.info());
}

console.log('測試連線');
{
  for (const p of AI_PROVIDERS) {
    const f = fake([p.test ? { body: {} } : { sse: AN.text('OK') }]), r = await testKey({ provider: p.id, key: KEY }, { fetch: f }), c = f.calls[0];
    ok(r.ok === true && f.calls.length === 1 && c.init.redirect === 'manual' && c.head.get(p.auth.header) === p.auth.prefix + KEY && (p.test ? c.url === p.test && c.init.method === 'GET' : c.body.max_tokens === 16), p.id + (p.test ? '：不花錢的端點' : '：一次極短的請求'), r);
  }
  const r = await testKey({ provider: 'openai', key: KEY }, { fetch: fake([{ status: 401, body: { error: { message: KEY } } }]) }); ok(same(r, { ok: false, error: 'bad_key' }), '失敗只回代碼', r);
  ok((await testKey({ provider: 'openai', key: KEY }, { fetch: fake([{ throw: new Error('x') }]) })).error === 'network' && (await testKey({ provider: 'anthropic', key: KEY }, { fetch: fake([{ status: 403, body: {} }]) })).error === 'region' && (await testKey(null)).ok === false, '連不上、地區、沒帶資料');
}

console.log('附檔、地區、次數');
{
  const a = attachBlocks([{ name: '截圖「1」.png', type: 'image/png', data: PNG }, { name: 'a.txt', type: 'text/plain', data: '內容' }]);
  ok(a.blocks[0].source.data === PNG && !JSON.stringify(a.notes).includes(PNG) && /內容/.test(a.notes[1].text) && a.notes.length === 2, '圖片給模型看、歷史只留一句話；文字檔留著');
  ok(['x', [{ type: 'image/png', data: 'AAAA' }], [{ type: 'image/svg+xml', data: PNG }], [{ type: 'image/png', data: PNG + '"' }], Array(5).fill({ type: 'text/plain', data: 'x' }), [null], [{ type: 'constructor', data: 'x' }]].every(v => { try { attachBlocks(v); return false; } catch (e) { return e.code === 'bad_file'; } }) && attachBlocks(undefined).blocks.length === 0, '內容不符、型別不收、太多：擋下');
  ok(regionClosed('anthropic', 'hk') && regionClosed('openai', 'HK') && regionClosed('gemini', 'CN') && !regionClosed('anthropic', 'TW') && !regionClosed('mistral', 'HK') && !regionClosed('anthropic', undefined), '官方清單沒有的地區先說明；沒查到清單的不判斷');
  ok(['anthropic', 'openai', 'gemini'].every(p => ['BY', 'CU', 'IR', 'KP', 'RU'].every(c => regionClosed(p, c))) && !['TW', 'JP', 'US', 'SG', 'PR', 'GU', 'RE', ''].some(c => ['anthropic', 'openai', 'gemini'].some(p => regionClosed(p, c))), '三份清單都沒有的國家也擋；屬地放行');
  ok(['XX', 'T1', 't1'].every(c => ['anthropic', 'openai', 'gemini'].every(p => regionClosed(p, c)) && regionClosed('openrouter', c, 'openai/gpt-6-luna') && regionClosed('openrouter', c, undefined, 1) && !regionClosed('mistral', c) && !regionClosed('openrouter', c, 'deepseek/deepseek-flash')), '查不到國家與 Tor：有官方清單的三家當成不支援，經 OpenRouter 也一樣；沒查到清單的不擋');
  ok(regionClosed('openai', 'VE') && !regionClosed('gemini', 'VE') && regionClosed('anthropic', 'AF') && !regionClosed('openai', 'AF'), '只有某一家沒列的，只擋那一家');
  const or = (m, g, c = 'HK') => regionClosed('openrouter', c, m, g);
  ok([1, 2, 3, null, undefined].every(g => or(undefined, g)) && or('Anthropic/claude-opus-5.6', 2) && or('openai/gpt-6-luna') && or('google/gemini-helium:free') && or('openrouter/auto'), 'OpenRouter 轉手的模型照原公司的清單擋，沒填就看預設模型');
  ok(!or('deepseek/deepseek-flash') && !or('openrouter/free') && !or('__proto__/x') && !or(undefined, 2, 'TW') && !regionClosed('groq', 'HK', 'openai/gpt-oss-20b'), 'OpenRouter 的其他公司、有支援的地區照常；Groq 自己跑的開放模型不算');
  const L = new Byok({ provider: 'openai', key: KEY }, 2); ok(L.leak('我的 ' + KEY) && L.leak('', [{ name: '.env', type: 'text/plain', data: 'OPENAI_API_KEY=' + KEY + '\n' }]) && L.leak('', [{ name: KEY + '.png', type: 'image/png', data: PNG }]) && !L.leak('你好', [null, { name: 'a.txt', type: 'text/plain', data: '內容' }]) && !L.leak(undefined, 'x'), '訊息、文字附檔、檔名裡有金鑰都認得');
  ok(['', 'openai/'].every(x => { try { new Byok({ provider: 'openrouter', key: KEY, model: x + KEY }, 1); return false; } catch (e) { return e.code === 'bad_byok'; } }), '金鑰貼到模型欄：擋下，不會存進紀錄');
  {
    const REAL = 'sk-ant-api03-Zq7Wm3Xt9NvK5pQr8Ld2FhYb4', bad = (provider, model, key = REAL) => { try { new Byok({ provider, key, model }, 1); return false; } catch (e) { return e.code === 'bad_byok'; } };
    ok(bad('anthropic', REAL.slice(0, 30)) && bad('openai', REAL, KEY) && bad('mistral', 'Xt9NvK5p', 'Zq7Wm3Xt9NvK5pQr8Ld2FhYb4') && ['gsk_abcdefgh', 'xai-abcdefgh', 'AIzaSyAbcdefgh', 'openai/sk-proj-abcdefgh'].every(m => bad('openrouter', m, KEY)), '模型欄：截短的金鑰、別家的金鑰也擋');
    ok(['openai/gpt-6-luna', 'x-ai/grok-9', 'deepseek/deepseek-flash', 'task-1', 'qwen/qwen-max'].every(m => !bad('openrouter', m)) && AI_PROVIDERS.every(p => [1, 2, 3].every(g => !bad(p.id, p.models[g].id, 'FAKE-' + p.models[g].id + '-0001'))), '模型欄：一般名稱與預設模型不會誤擋');
    const M = new Byok({ provider: 'anthropic', key: REAL }, 1), h = REAL.length / 2 | 0;
    ok(M.leak('前半 ' + REAL.slice(0, h) + ' 後半 ' + REAL.slice(h)) && M.leak(REAL.slice(h)) && M.leak('', [{ name: 'a.txt', type: 'text/plain', data: 'K=' + REAL.slice(0, h + 4) }]) && !M.leak('金鑰是不是都用 sk-ant-api03- 開頭？') && !M.leak('設定 ANTHROPIC_API_KEY=sk-ant-…'), '拆成兩段的金鑰也認得；只提到公開的開頭不算');
  }
  const c1 = await cacheId('s1', 'chat-a', 'grok'); ok(/^[0-9a-f]{32}$/.test(c1) && c1 === await cacheId('s1', 'chat-a', 'grok') && new Set([c1, await cacheId('s2', 'chat-a', 'grok'), await cacheId('s1', 'chat-b', 'grok'), await cacheId('s1', 'chat-a', 'openai')]).size === 4 && await cacheId('', 'chat-a', 'grok') === '', '快取代號：同一個對話固定，換對話、換供應商就不同');
  const pc = new Byok({ provider: 'grok', key: KEY }, 1, c1), px = await go(pc, req([U('x')]), [{ sse: RE.text('x') }]); ok(px.c.body.prompt_cache_key === c1 && mk('grok').cacheKey !== mk('grok').cacheKey, '有給就用對話代號，沒給（測試連線）用隨機的');

  const sq = new DatabaseSync(':memory:'); sq.exec("CREATE TABLE hi_usage (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, chat_id TEXT NOT NULL, day TEXT NOT NULL, month TEXT NOT NULL, at INTEGER NOT NULL, usd REAL NOT NULL DEFAULT 0, hold REAL NOT NULL DEFAULT 0, kind TEXT NOT NULL DEFAULT 'user', ip TEXT, t0 INTEGER NOT NULL DEFAULT 0)");
  const db = { prepare: s => ({ bind: (...v) => ({ run: async () => ({ meta: { changes: Number(sq.prepare(s).run(...v).changes) } }), first: async () => sq.prepare(s).get(...v) }) }) };
  let k = 0; const now = Date.now(), one = (user, o = {}) => claimByok(db, Object.assign({ id: 'u' + ++k, user, day: '2026-12-26', now }, o)), done = () => sq.exec('UPDATE hi_usage SET hold = 0');
  ok(await one('a') === '' && await one('a') === '' && await one('a') === 'busy' && await one('b') === '', '每人同時 2 輪，別人不受影響');
  ok(await one('a', { live: false }) === '', '測試連線不佔同時進行數'); done();
  for (let i = 0; i < 7; i++) { await one('a'); done(); } ok(await one('a') === 'fast' && await one('a', { live: false }) === 'fast' && await one('a', { now: now + 61e3 }) === '', '每分鐘 10 次（含測試連線），一分鐘後恢復'); done();
  const g = []; for (let i = 0; i < 7; i++) g.push(await one('guest:' + i, { ip: 'h1' })); ok(same(g, ['', '', '', '', '', '', 'busy']) && await one('guest:x', { ip: 'h2' }) === '', '訪客換編號：同一個網路位址最多同時 6 輪', g);
  sq.exec("INSERT INTO hi_usage (id, user_id, chat_id, day, month, at, hold, t0) VALUES ('old', 'z', '', '', '', 1, 1, 1)"); ok(await one('z') === '' && await one('z') === '', '當掉的舊紀錄不會一直佔著');
  ok(sq.prepare("SELECT SUM(usd) AS u, SUM(hold) AS h FROM hi_usage WHERE kind = 'byok'").get().u === 0, '花費一律記 0，不算進站上額度');
  ok(!JSON.stringify(sq.prepare('SELECT * FROM hi_usage').all()).includes(KEY), '紀錄裡沒有金鑰');
}

console.log(fail ? `\n${fail}／${n} 項沒過` : `\n全部通過（${n} 項）`);
process.exit(fail ? 1 : 0);
