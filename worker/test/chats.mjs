/* chats.js（AI 助手的對話紀錄）回歸測試：並行追加時 seq 不重複不跳號、每段對話的訊息上限、每人對話數上限，
   以及 auth.js 簽章 token 的幾個邊界。D1 用 node:sqlite 模擬（跟 apidb.mjs 同一套）。跑法：node worker/test/chats.mjs */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { handleChats } from '../src/chats.js';
import { verifyToken, signToken } from '../src/auth.js';

let fail = 0;
const ok = (c, name, extra) => { if (c) console.log('  ✓ ' + name); else { fail++; console.log('  ✕ ' + name, extra === undefined ? '' : JSON.stringify(extra)); } };

const sq = new DatabaseSync(':memory:'); sq.exec(readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
const mkStmt = (sql, args = []) => ({
  bind: (...a) => mkStmt(sql, a),
  first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }),
  run: async () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
  _exec: () => sq.prepare(sql).run(...norm(args)),
});
const env = { DB: { prepare: sql => mkStmt(sql), batch: async sts => sts.map(s => s._exec()) } };
const user = { id: 'u1', status: 'approved' };
const call = async (m, path, body) => {
  const u = new URL('https://w.test' + path);
  const r = await handleChats(new Request(u, { method: m, body: body ? JSON.stringify(body) : undefined }), env, u, user);
  return [r.status, await r.json()];
};
const msgs = n => ({ messages: Array.from({ length: n }, () => ({ role: 'user', content: 'x' })) });

console.log('對話：建立與並行追加');
let [s, d] = await call('POST', '/api/chats', { messages: [{ role: 'user', content: 'hello' }] });
ok(s === 201 && d.chat.msg_count === 1 && d.chat.title === 'hello', '建立時帶第一則訊息、標題取自內容', d);
const id = d.chat.id;
{
  const rs = await Promise.all([1, 2, 3, 4].map(i => call('POST', '/api/chats/' + id + '/messages', { messages: [{ role: 'user', content: 'a' + i }, { role: 'assistant', content: 'b' + i }] })));
  ok(rs.every(r => r[0] === 200), '四個並行追加都成功', rs.map(r => r[0]));
  [s, d] = await call('GET', '/api/chats/' + id);
  ok(d.chat.messages.length === 9 && d.chat.messages.every((m, i) => m.seq === i), 'seq 連續、不重複');
  ok(d.chat.msg_count === 9, 'msg_count 跟實際筆數一致');
}

console.log('對話：訊息上限 400 則');
{
  /* 一次最多 50 則。9 則之後補 7 批是 359；再一批 50 會超過上限，整批退回、計數不動 */
  for (let i = 0; i < 7; i++) await call('POST', '/api/chats/' + id + '/messages', msgs(50));
  [s, d] = await call('POST', '/api/chats/' + id + '/messages', msgs(50));
  ok(s === 413 && d.error === 'message_limit' && d.have === 359, '超過上限的整批退回、已有的則數不變', [s, d]);
  [s] = await call('POST', '/api/chats/' + id + '/messages', msgs(41));
  ok(s === 200, '剛好補滿到 400 可以', s);
  [s, d] = await call('POST', '/api/chats/' + id + '/messages', msgs(1));
  ok(s === 413 && d.error === 'message_limit' && d.have === 400, '滿了之後再一則：message_limit', [s, d]);
  ok(sq.prepare('SELECT COUNT(*) n FROM chat_messages WHERE chat_id = ?').get(id).n === 400, '資料表裡確實是 400 筆');
  [s] = await call('POST', '/api/chats/nope/messages', msgs(1));
  ok(s === 404, '不存在的對話回 404', s);
}

console.log('對話：每人上限 50 段');
{
  const cs = await Promise.all(Array.from({ length: 55 }, () => call('POST', '/api/chats', {})));
  ok(cs.filter(r => r[0] === 201).length === 49 && cs.filter(r => r[0] === 409).length === 6, '並行開 55 段：只多 49 段，其餘 409', cs.filter(r => r[0] === 201).length);
  ok(sq.prepare('SELECT COUNT(*) n FROM chats').get().n === 50, '資料表裡剛好 50 段');
}

console.log('簽章 token');
{
  ok(await verifyToken('', 'a.b') === null && await verifyToken(undefined, 'a.b') === null, '沒有密鑰一律驗不過');
  ok(await verifyToken('k', await signToken('k', null)) === null, '內容是 null 的 token 不算有效');
  ok((await verifyToken('k', await signToken('k', { u: 1 }))).u === 1, '簽了再驗讀得回來');
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
