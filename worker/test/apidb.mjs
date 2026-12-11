/* api.js／db.js 的上限與歸屬回歸測試：每人每日 AI 操作、偵測訂閱數、未付款訂單、推播端點、提問所作者名。
   D1 用 node:sqlite 模擬（跟 social.mjs 同一套）。跑法：node worker/test/apidb.mjs */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { handleApi } from '../src/api.js';
import { createOp, aiOpsToday, createWatch, createOrder, addPushSub, upsertGoogleUser, listThreads, createThread } from '../src/db.js';
import { ensurePushSchema } from '../src/push.js';

let fail = 0;
const ok = (c, name, extra) => { if (c) console.log('  ✓ ' + name); else { fail++; console.log('  ✕ ' + name, extra === undefined ? '' : JSON.stringify(extra)); } };

const SCHEMA = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8');
const sq = new DatabaseSync(':memory:'); sq.exec(SCHEMA);
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
const mkStmt = (sql, args = []) => ({
  bind: (...a) => mkStmt(sql, a),
  first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }),
  run: async () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
  _exec: () => sq.prepare(sql).run(...norm(args)),
});
const DB = { prepare: sql => mkStmt(sql), batch: async sts => sts.map(s => s._exec()) };
const addUser = (id, o = {}) => sq.prepare("INSERT INTO users (id, google_sub, email, name, status, is_admin, created_at, updated_at) VALUES (?, ?, ?, ?, 'approved', ?, 1, 1)")
  .run(id, o.g || null, o.email || '', o.name == null ? id : o.name, o.admin ? 1 : 0);
const U = id => sq.prepare('SELECT * FROM users WHERE id = ?').get(id);
const api = async (env, user, path, body, method) => {
  const req = new Request('https://games.test' + path, body === undefined ? {} : { method: method || 'POST', headers: { Origin: 'https://games.test' }, body: JSON.stringify(body) });
  const res = await handleApi(req, env, new URL(req.url), user);
  return { status: res.status, j: await res.json() };
};
const env = { DB, ANTHROPIC_API_KEY: 'k', AI_OPS_USER: '3', CREDITS_BETA: '1', VAPID_PUBLIC: 'p', VAPID_PRIVATE: 'd' };

console.log('每人每日 AI 操作：同時送出也不會超過上限');
{
  addUser('a'); addUser('adm', { admin: 1 });
  const rs = await Promise.all(Array.from({ length: 8 }, () => api(env, U('a'), '/api/ai/op', { kind: 'chat' })));
  ok(rs.filter(r => r.status === 200).length === 3 && rs.filter(r => r.status === 429 && r.j.error === 'quota').length === 5, '8 個並行請求只開出 3 次', rs.map(r => r.status));
  ok(await aiOpsToday(DB, 'a') === 3, 'ai_ops 只有 3 列');
  ok(rs.find(r => r.status === 429).j.ops_used === 3, '429 回報的已用次數是上限');
  sq.prepare("INSERT INTO ai_credits (user_id, balance, lifetime, spent, updated_at) VALUES ('a', 1, 1, 0, 1)").run();
  const p2 = await Promise.all([api(env, U('a'), '/api/ai/op', {}), api(env, U('a'), '/api/ai/op', {})]);
  ok(p2.filter(r => r.status === 200 && r.j.quota.paid).length === 1 && p2.filter(r => r.status === 429).length === 1, '額度用完後 1 點只換到 1 次', p2.map(r => r.status));
  ok(sq.prepare("SELECT balance FROM ai_credits WHERE user_id='a'").get().balance === 0 && sq.prepare("SELECT COUNT(*) AS n FROM ai_ops WHERE user_id='a' AND paid=1").get().n === 1, '扣 1 點、記 1 筆 paid');
  const ad = await Promise.all(Array.from({ length: 5 }, () => api(env, U('adm'), '/api/ai/op', {})));
  ok(ad.every(r => r.status === 200 && r.j.quota.unlimited), '管理員不受限');
  ok((await createOp(DB, 'a', 'chat', 60, false, 3)) === null && !!(await createOp(DB, 'a', 'chat', 60, true)).id, 'createOp：freeCap 滿了回 null，不帶 freeCap 照寫');
}

console.log('偵測訂閱：上限寫在 INSERT 裡');
{
  const mk = () => api(env, U('a'), '/api/watches', { kind: 'border', params: { rank: 100 } });
  const rs = await Promise.all(Array.from({ length: 25 }, mk));
  ok(rs.filter(r => r.status === 201).length === 20 && rs.filter(r => r.status === 409 && r.j.error === 'watch_limit').length === 5, '25 個並行只建 20 筆', rs.map(r => r.status));
  ok(rs.find(r => r.status === 201).j.watch.params.rank === 100, '建立成功照樣回 watch');
  ok((await createWatch(DB, 'adm', { kind: 'border', params: {} })).kind === 'border', 'createWatch 不帶 max 照舊');
}

console.log('點數訂單：同時只會有一張未付款');
{
  const rs = await Promise.all([1, 2, 3].map(() => api(env, U('a'), '/api/credits/order', { plan: 'trial' })));
  ok(rs.filter(r => r.status === 200).length === 1 && rs.filter(r => r.status === 409 && r.j.error === 'order_open' && r.j.order && r.j.order.ref).length === 2, '連點三下只開一張，其餘回 order_open＋那張單', rs.map(r => r.status));
  ok((await createOrder(DB, 'a', { id: 'trial', points: 50, price: 300 })) === null, 'createOrder：已有未付款回 null');
  sq.prepare("UPDATE ai_orders SET status='cancelled'").run();
  ok((await api(env, U('a'), '/api/credits/order', { plan: 'trial' })).status === 200, '取消後可以再開');
}

console.log('推播端點：不能被別的帳號搶走');
{
  await ensurePushSchema(DB);
  const ep = 'https://fcm.googleapis.com/fcm/send/abcdefghij', sub = (k, a) => ({ endpoint: ep, keys: { p256dh: k, auth: a } });
  const owner = id => sq.prepare('SELECT user_id FROM push_subs WHERE endpoint = ?').get(ep).user_id;
  addUser('b');
  ok((await api(env, U('a'), '/api/push', sub('K', 'A'))).j.subs === 1, 'a 登記');
  const r = await api(env, U('b'), '/api/push', sub('X', 'Y'));
  ok(r.status === 409 && r.j.error === 'endpoint_taken' && owner() === 'a', '金鑰對不上：b 搶不走', r);
  ok((await api(env, U('a'), '/api/push', sub('K2', 'A2'))).status === 200 && owner() === 'a', '本人可以更新');
  ok((await api(env, U('b'), '/api/push', sub('K2', 'A2'))).j.subs === 1 && owner() === 'b', '同一台瀏覽器換帳號（金鑰相同）：接手');
  const bad = await api(env, U('a'), '/api/push', { endpoint: 'https://push.example.test/send/abcdefghij', keys: { p256dh: 'K', auth: 'A' } });
  ok(bad.status === 400 && bad.j.error === 'bad_endpoint' && sq.prepare("SELECT COUNT(*) n FROM push_subs WHERE endpoint LIKE '%example.test%'").get().n === 0, '不是推播服務的主機：登記時就回 bad_endpoint、不存', bad);
  ok(await addPushSub(DB, 'b', { endpoint: ep + '2' }) === true, '新端點回 true');
  ok(await addPushSub(DB, 'a', { endpoint: ep + '2' }) === false && await addPushSub(DB, 'b', { endpoint: ep + '2' }) === true, '兩邊都沒帶金鑰：不算對得上，本人仍可更新');
}

console.log('其他');
{
  addUser('nn', { name: '', email: 'secret@example.com' });
  await createThread(DB, 'nn', 'question', '標題', '內文');
  const t = (await listThreads(DB, 'question', 30, null))[0];
  ok(t.author === '（未命名）' && !/sec/.test(JSON.stringify(t)), '沒暱稱的作者不露出信箱開頭', t.author);
  const big = { title: 'x'.repeat(40 * 1024), body: 'y' };
  ok((await api(env, U('a'), '/api/qa', big)).status === 413, '提問所：本文過大回 413');
  const [u1, u2] = await Promise.all([upsertGoogleUser(DB, { sub: 'g1', email: 'g@example.com' }), upsertGoogleUser(DB, { sub: 'g1', email: 'g@example.com' })]);
  ok(u1 && u2 && u1.id === u2.id && sq.prepare("SELECT COUNT(*) AS n FROM users WHERE google_sub='g1'").get().n === 1, 'Google 首次登入並行：同一筆、不丟例外');
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
