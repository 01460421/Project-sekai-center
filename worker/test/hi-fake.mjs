/* hi.js 測試用的假環境：D1（node:sqlite）、Durable Object、假的 Claude API。
   假 API 會照官方規則檢查歷史，不合法就回 400：思考區塊之前的內容被改過、工具呼叫沒有結果、空文字、
   伺服器工具沒等到結果就混進文字、beta 標頭沒帶、檔案或沙盒不存在、網域清單含擋爬蟲的網站、
   沒搜尋就用延後載入的工具、Haiku 帶了 fallbacks。網站自己的資料檔直接讀 repo 裡的，劇本用 api.story 給的。測試因此抓得到「平常沒事、第二輪才壞」的錯。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HiChat } from '../src/hi.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

export function fakeD1() {
  const sq = new DatabaseSync(':memory:'); sq.exec(readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
  const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
  const db = { fail: null };
  const chk = (sql, args) => {
    // D1 的單列上限 2 MB；db.fail 讓測試指定哪一句要失敗
    if (args.some(a => typeof a === 'string' && Buffer.byteLength(a) > 2e6)) throw new Error('string or blob too big: SQLITE_TOOBIG');
    if (db.fail && db.fail(sql, args)) throw new Error('D1_ERROR: fake');
  };
  const mk = (sql, args = []) => ({
    bind: (...a) => mk(sql, a),
    first: async () => { chk(sql, args); return sq.prepare(sql).get(...norm(args)) ?? null; },
    all: async () => { chk(sql, args); return { results: sq.prepare(sql).all(...norm(args)) }; },
    run: async () => { chk(sql, args); return { meta: { changes: Number(sq.prepare(sql).run(...norm(args)).changes) } }; },
    _exec: () => { chk(sql, args); return { meta: { changes: Number(sq.prepare(sql).run(...norm(args)).changes) } }; },
  });
  db.prepare = sql => mk(sql);
  db.batch = async sts => {   // D1 的 batch 是一筆交易
    sq.exec('BEGIN');
    try { const r = sts.map(s => s._exec()); sq.exec('COMMIT'); return r; } catch (e) { sq.exec('ROLLBACK'); throw e; }
  };
  return { sq, db };
}

/* 假 Durable Object 命名空間。timers＝true 時 alarm 會自己響（開發伺服器用），測試則自己呼叫 ring() */
export function fakeDO(env, timers) {
  const live = new Map(), stores = new Map(), opts = [];
  const storeOf = n => {
    if (!stores.has(n)) {
      const m = new Map(); let tm = null;
      const s = {
        m, alarmAt: null,
        get: async k => (m.has(k) ? structuredClone(m.get(k)) : undefined), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async k => m.delete(k),
        setAlarm: async t => { s.alarmAt = +t; if (timers) { clearTimeout(tm); tm = setTimeout(() => ring(n).catch(e => console.error('alarm', e)), Math.max(0, t - Date.now())); } },
      };
      stores.set(n, s);
    }
    return stores.get(n);
  };
  const inst = n => { if (!live.has(n)) live.set(n, new HiChat({ storage: storeOf(n), waitUntil() {} }, env)); return live.get(n); };
  const ring = async n => { storeOf(n).alarmAt = null; await inst(n).alarm(); };
  return { idFromName: n => n, get: (n, o) => { opts.push(o); return { fetch: r => inst(n).fetch(r) }; }, inst, ring, storeOf, opts, kill: n => live.delete(n) };
}

/* 逐局追蹤器（site_live 讀的兩個端點） */
export const fakeTracker = () => ({ idFromName: n => n, get: () => ({ fetch: async r => {
  const p = new URL(r.url).pathname, now = Date.now();
  const o = p === '/status' ? { event: { id: 200, name: '測試活動', startAt: now - 86400e3, aggregateAt: now + 5 * 86400e3 } }
    : { ev: 200, snaps: [[Math.floor(now / 1000) - 60, [[100, 9000000], [200, 5000000], [1000, 3000000]], Array.from({ length: 100 }, (_, i) => 20000000 - i * 1000), []]] };
  return new Response(JSON.stringify(o));
} }) });

const err = (status, type, message, details, headers) => new Response(JSON.stringify({ type: 'error', error: { type, message, ...(details ? { details } : {}) } }), { status, headers });
const isResult = b => /_tool_result$/.test(b.type) && b.type !== 'tool_result';
const isThink = b => b.type === 'thinking';
const sha = o => createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 24);
/* 同角色連續的訊息視為同一則，跟官方一樣 */
const merge = ms => { const out = []; for (const m of ms) { const l = out[out.length - 1]; if (l && l.role === m.role) l.content.push(...m.content); else out.push({ role: m.role, content: [...m.content] }); } return out; };

/* 假 Claude：api.script(body, n) 回傳這次要串流的內容：
   { status, type, message, details, headers } 直接失敗；或
   { blocks: [...], stop, usage, start（開頭回報的用量，沒給就同 usage）, model, container, delay }，區塊寫法見 expand() */
export function fakeClaude() {
  const api = { calls: [], files: new Map(), containers: new Set(), script: () => ({ blocks: [{ text: 'ok' }] }), n: 0, violations: [], deleted: [], strict: true,
    blocked: new Set(), terms: [], term: () => ({ meanings: [] }), story: () => null, site: [], siteDown: false, counts: [], count: s => Math.ceil(s.length / 2) };
  let fid = 0, cid = 0;
  api.addFile = (name, data, type, out) => { const id = 'file_' + (++fid); api.files.set(id, { id, name, data: Buffer.from(data), type, out: !!out }); return id; };

  /* 思考區塊的簽章＝它之前所有內容的指紋（思考本身不算內容，只記前一個思考） */
  const prints = (body, extra) => {
    let ms = merge(body.messages.concat(extra ? [{ role: 'assistant', content: extra }] : []));
    let c = null; ms.forEach((m, i) => m.content.forEach((b, j) => { if (b.type === 'compaction' && b.content) c = [i, j]; }));
    if (c) ms = [{ role: 'assistant', content: ms[c[0]].content.slice(c[1]) }, ...ms.slice(c[0] + 1)];
    const out = [], seen = []; let prev = '';
    for (const m of ms) { seen.push(m.role); for (const b of m.content) { if (isThink(b)) { out.push([b, sha([body.system.map(s => s.text), body.tools, seen, prev])]); prev = b.signature; } else seen.push(b); } }
    return { out, next: () => sha([body.system.map(s => s.text), body.tools, seen, prev]) };
  };
  function check(body, head) {
    const beta = head.get('anthropic-beta') || '', bad = m => { api.violations.push(m); return err(400, 'invalid_request_error', m); };
    if (!head.get('x-api-key')) return err(401, 'authentication_error', 'no key');
    if (head.get('anthropic-version') !== '2026-10-21') return bad('version');
    if (body.temperature !== undefined || body.top_p !== undefined || body.tool_choice) return bad('removed parameter');
    if (!/^(adaptive)$/.test(body.thinking.type)) return bad('thinking');
    if (body.thinking.block_binding && !beta.includes('thinking-binding-controls-2026-08-01')) return bad('block_binding needs beta');
    if (body.fallbacks && /haiku/.test(body.model)) return bad('fallbacks is not supported on this model');
    if (body.fallbacks && !beta.includes('server-side-fallback-2026-07-01')) return bad('fallbacks needs beta');
    if (body.context_management && !beta.includes('compact-2026-01-12')) return bad('compact needs beta');
    if (body.container && !api.containers.has(body.container)) return err(400, 'invalid_request_error', 'container: Container expired or not found');
    const web = body.tools.filter(t => /^web_/.test(t.type || ''));
    if (web.some(t => !t.allowed_domains || !t.allowed_domains.length)) return bad('web tools need allowed_domains');
    const no = web.length ? web[0].allowed_domains.filter(d => api.blocked.has(d)) : [];
    if (no.length) return err(400, 'invalid_request_error', `tools.0: The following domains are not accessible to our user agent: [${no.map(d => `'${d}'`).join(', ')}].`);
    if (body.tools.some(t => t.defer_loading && t.cache_control) || body.tools.every(t => t.defer_loading)) return bad('defer_loading');
    const ms = merge(body.messages), later = new Set(body.tools.filter(t => t.defer_loading).map(t => t.name));
    ms.forEach(m => m.content.forEach(b => { if (b.type === 'tool_search_tool_result') b.content.tool_references.forEach(r => later.delete(r.tool_name)); if (b.type === 'tool_use' && later.has(b.name)) api.violations.push('沒搜尋就用 ' + b.name); }));
    if (ms[0].role !== 'user' && ms[0].content[0].type !== 'compaction') return bad('first message must be user');
    if (ms[ms.length - 1].role === 'assistant' && !ms[ms.length - 1].content.some(b => isResult(b) || b.type === 'server_tool_use')) return bad('prefill');
    const got = new Set(); ms.forEach(m => m.content.forEach(b => { if (isResult(b)) got.add(b.tool_use_id); }));
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i], next = ms[i + 1];
      for (const b of m.content) {
        if (b.type === 'text' && !b.text.trim()) return bad('text content blocks must be non-empty');
        if (b.type === 'server_tool_use' && !got.has(b.id)) {
          // 只有「最後一則助理訊息在等」才合法，而且後面只能是 tool_result
          const tail = i >= ms.length - 2 && (!next || next.content.every(x => x.type === 'tool_result'));
          if (!tail) return bad(`\`${b.name}\` tool use with id \`${b.id}\` was found without a corresponding result block`);
        }
        const fidOf = b.file_id || (b.source && b.source.file_id);
        if (fidOf && !api.files.has(fidOf)) return bad('File not found');
      }
      const uses = m.role === 'assistant' ? m.content.filter(b => b.type === 'tool_use').map(b => b.id) : [];
      const res = next ? next.content.filter(b => b.type === 'tool_result').map(b => b.tool_use_id) : [];
      if (uses.some(u => !res.includes(u)) || res.some(r => !uses.includes(r))) return bad('tool_use without tool_result');
      if (uses.length && next.content.slice(0, uses.length).some(b => b.type !== 'tool_result')) return bad('tool_result must come first');
      if (m.role === 'assistant') { const f = m.content.map(b => b.type).lastIndexOf('fallback'); if (f > 0 && m.content.slice(0, f).some(b => /thinking|^tool_use/.test(b.type))) return bad('thinking before fallback'); }
    }
    if (!body.thinking.block_binding) for (const [b, want] of prints(body).out) if (b.signature !== 'sig-' + want) { api.violations.push('binding'); return err(400, 'invalid_request_error', 'messages.1.content.0: Invalid `signature` in `thinking` block. The block is bound to a different conversation. Remove the block, or set `thinking.block_binding.prefix_mismatch_behavior` to "drop_block".'); }
    return null;
  }

  /* 簡寫 → 真正的內容區塊 */
  function expand(list, model) {
    const out = [], id = p => p + '_' + (++api.n);
    for (const x of list) {
      if (x.think !== undefined) out.push({ type: 'thinking', thinking: '', _est: x.think || 50 });
      else if (x.text !== undefined) out.push({ type: 'text', text: x.text, citations: x.cite && x.cite.map(u => ({ type: 'web_search_result_location', url: u, title: '來源 ' + u, encrypted_index: 'EI==', cited_text: 'x' })), _slow: x.slow });
      else if (x.search) { const i = id('srvtoolu'); out.push({ type: 'server_tool_use', id: i, name: 'web_search', input: { query: x.search } }); if (!x.pending) out.push({ type: 'web_search_tool_result', tool_use_id: i, content: x.fail ? { type: 'web_search_tool_result_error', error_code: x.fail } : (x.pages || [['https://example.com/a', null]]).map(p => ({ type: 'web_search_result', url: p[0], title: 'A', encrypted_content: x.enc || 'E'.repeat(50), page_age: p[1] })), _wait: x.wait }); }
      else if (x.fetch) { const i = id('srvtoolu'); out.push({ type: 'server_tool_use', id: i, name: 'web_fetch', input: { url: x.fetch } }, { type: 'web_fetch_tool_result', tool_use_id: i, content: { type: 'web_fetch_result', url: x.fetch, content: { type: 'document', title: '抓到的頁', source: { type: 'text', media_type: 'text/plain', data: '內文' } } } }); }
      else if (x.code) { const i = id('srvtoolu'); out.push({ type: 'server_tool_use', id: i, name: 'bash_code_execution', input: { command: x.code } }, { type: 'bash_code_execution_tool_result', tool_use_id: i, content: { type: 'bash_code_execution_result', stdout: x.stdout || 'ok', stderr: '', return_code: 0, content: (x.files || []).map(f => ({ type: 'bash_code_execution_output', file_id: api.addFile(f[0], f[1], f[2], true) })) }, _wait: x.wait }); }
      else if (x.find) { const i = id('srvtoolu'); out.push({ type: 'server_tool_use', id: i, name: 'tool_search_tool_regex', input: { pattern: x.find.join('|') } }, { type: 'tool_search_tool_result', tool_use_id: i, content: { type: 'tool_search_tool_search_result', tool_references: x.find.map(n => ({ type: 'tool_reference', tool_name: n })) } }); }
      else if (x.result) out.push({ type: 'web_search_tool_result', tool_use_id: x.result, content: [] });
      else if (x.tool) out.push({ type: 'tool_use', id: id('toolu'), name: x.tool, input: x.input || {}, ...(x.caller ? { caller: { type: 'code_execution_20260120', tool_id: x.caller } } : {}), _raw: x.raw });
      else if (x.fallback) out.push({ type: 'fallback', from: { model }, to: { model: x.fallback }, trigger: { type: 'refusal', category: 'cyber' } });
      else if (x.compact !== undefined) out.push({ type: 'compaction', content: x.compact });
      else out.push(x);   // cut／err／hang／wait
    }
    return out;
  }

  function stream(body, r, signal) {
    const e = new TextEncoder(), pace = () => (r.delay ? sleep(r.delay) : null);
    const sig = extra => 'sig-' + prints(body, extra).next();
    if (body.tools.some(t => /code_execution/.test(t.type)) && !r.noContainer) { const c = body.container || 'container_' + (++cid); api.containers.add(c); r.container = c; }
    return new Response(new ReadableStream({
      async start(c) {
        let dead = false;
        const send = o => { if (dead) return; const u = e.encode(`event: ${o.type}\r\ndata: ${JSON.stringify(o)}\r\n\r\n`); const k = Math.floor(u.length / 2); c.enqueue(u.slice(0, k)); c.enqueue(u.slice(k)); };   // 切在半個字中間，測解碼
        const kill = x => { if (!dead) { dead = true; try { c.error(x); } catch (q) {} } };
        if (signal) signal.addEventListener('abort', () => kill(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        const u = r.usage || { input_tokens: 1000, output_tokens: 200 };
        send({ type: 'message_start', message: { id: 'msg_x', role: 'assistant', model: r.model || body.model, content: [], usage: { ...(r.start || u), output_tokens: 1 } } });
        send({ type: 'ping' });
        const sent = []; let i = 0;
        for (const b0 of expand(r.blocks || [], body.model)) {
          if (dead) return;
          if (b0.wait) { await sleep(b0.wait); continue; }
          if (b0.cut) { await sleep(20); dead = true; return b0.cut === 'close' ? c.close() : c.error(new TypeError('terminated')); }   // 等前面的先被讀走：error() 會清掉還沒讀的
          if (b0.err) { send({ type: 'error', error: { type: b0.err, message: 'boom' } }); dead = true; return c.close(); }
          if (b0.hang) return;
          const { _est, _slow, _raw, _wait, ...b } = b0;
          if (b.citations === undefined) delete b.citations;
          const open = o => send({ type: 'content_block_start', index: i, content_block: o }), d = o => send({ type: 'content_block_delta', index: i, delta: o });
          if (_wait) await sleep(_wait);
          if (b.type === 'thinking') { open({ type: 'thinking', thinking: '', signature: '' }); d({ type: 'thinking_delta', thinking: '', estimated_tokens: _est }); await pace(); b.signature = sig(sent); d({ type: 'signature_delta', signature: b.signature }); }
          else if (b.type === 'text') { open({ type: 'text', text: '' }); for (let k = 0; k < b.text.length && !dead; k += 7) { d({ type: 'text_delta', text: b.text.slice(k, k + 7) }); if (_slow) await sleep(_slow); else await pace(); } (b.citations || []).forEach(x => d({ type: 'citations_delta', citation: x })); }
          else if (/tool_use$/.test(b.type)) { const j = _raw || JSON.stringify(b.input); open({ ...b, input: {} }); for (let k = 0; k < j.length; k += 9) d({ type: 'input_json_delta', partial_json: j.slice(k, k + 9) }); await pace(); }
          else if (b.type === 'compaction') { open({ type: 'compaction', content: null }); d({ type: 'compaction_delta', content: b.content, encrypted_content: null }); b.encrypted_content = null; }
          else { open(b); await pace(); }
          send({ type: 'content_block_stop', index: i++ });
          sent.push(b);
        }
        if (dead) return;
        send({ type: 'message_delta', delta: { stop_reason: r.stop || 'end_turn', ...(r.container ? { container: { id: r.container, expires_at: 'x' } } : {}) }, usage: u });
        send({ type: 'message_stop' });
        dead = true; c.close();
      },
    }), { headers: { 'content-type': 'text/event-stream' } });
  }

  api.fetch = async (url, init = {}) => {
    const u = new URL(String(url)), m = init.method || 'GET', head = new Headers(init.headers || {});
    if (u.hostname === 'project-sekai-center.com' && !api.siteDown) {
      api.site.push(u.pathname);
      try { return new Response(readFileSync(new URL('../..' + u.pathname, import.meta.url))); } catch (e) { return new Response('', { status: 404 }); }
    }
    if (/^storage\./.test(u.hostname)) { const d = api.story(u.pathname); return d ? new Response(JSON.stringify(d)) : new Response('', { status: 404 }); }
    if (u.hostname !== 'api.anthropic.com') throw new Error('不該連到 ' + u.hostname);
    if (u.pathname === '/v1/messages/count_tokens') {   // 官方：不收伺服器工具與 file_id，PDF 要 base64
      const body = JSON.parse(typeof init.body === 'string' ? init.body : new TextDecoder().decode(init.body)), c = body.messages[0].content, d = typeof c === 'string' ? null : c[0].source;
      api.counts.push(body);
      if (body.tools || (d && !/^(base64|text)$/.test(d.type))) { api.violations.push('count_tokens'); return err(400, 'invalid_request_error', 'not supported'); }
      const n = api.count(d ? d.data : c, d);
      return n ? new Response(JSON.stringify({ input_tokens: n })) : err(400, 'invalid_request_error', 'The PDF specified was not valid.');
    }
    if (u.pathname === '/v1/messages') {
      const text = typeof init.body === 'string' ? init.body : new TextDecoder().decode(init.body), body = JSON.parse(text);
      if (!body.stream) {   // 查詞的小請求：回一段 JSON
        api.terms.push({ text, body });
        if (init.signal && init.signal.aborted) throw new Error('aborted');
        const r = await api.term(body); if (r.status) return err(r.status, r.type, 'x');
        return new Response(JSON.stringify({ model: body.model, stop_reason: r.stop || 'end_turn', content: [{ type: 'web_search_tool_result', tool_use_id: 'x', content: [] }, { type: 'text', text: r.raw || JSON.stringify({ meanings: r.meanings }) }], usage: { input_tokens: 10000, output_tokens: 200, server_tool_use: { web_search_requests: 2 } } }));
      }
      api.calls.push({ text, body, head });
      const no = api.strict && check(body, head);
      if (no) return no;
      const r = await api.script(body, api.calls.length - 1);
      if (r.throw) throw new TypeError('fetch failed');
      return r.status ? err(r.status, r.type, r.message || 'secret internal detail', r.details, r.headers) : stream(body, r, init.signal);
    }
    if (u.pathname === '/v1/files' && m === 'POST') {
      const f = init.body.get('file');
      if (/[<>:"|?*\\/\x00-\x1f]/.test(f.name) || f.name.length > 255) return err(400, 'invalid_request_error', 'bad file name');
      const id = api.addFile(f.name, Buffer.from(await f.arrayBuffer()), f.type);
      return new Response(JSON.stringify({ id, filename: f.name, size_bytes: f.size, mime_type: f.type, downloadable: false }));
    }
    const k = /^\/v1\/files\/([\w-]+)(\/content)?$/.exec(u.pathname), f = k && api.files.get(k[1]);
    if (api.fileDown) return err(503, 'api_error', 'down');
    if (!f) return err(404, 'not_found_error', 'File not found');
    if (m === 'DELETE') { api.files.delete(f.id); api.deleted.push(f.id); return new Response('{}'); }
    if (k[2]) return f.out ? new Response(f.data, { headers: { 'content-type': f.type } }) : err(400, 'invalid_request_error', 'not downloadable');
    return new Response(JSON.stringify({ id: f.id, filename: f.name, size_bytes: f.data.length, mime_type: f.type, downloadable: f.out }));
  };
  return api;
}
