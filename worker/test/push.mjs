/* push.js 的回歸測試：端點白名單、逾時算失敗、不回應的端點不拖住其他訂閱、成功歸零 fail_n。
   D1 用 node:sqlite 模擬（跟 apidb.mjs 同一套），fetch 換成假的，不連任何外部服務。跑法：node worker/test/push.mjs */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { pushEndpointOk, sendTickle, flushPush, ensurePushSchema } from '../src/push.js';

let fail = 0;
const ok = (c, name, extra) => { if (c) console.log('  ✓ ' + name); else { fail++; console.log('  ✕ ' + name, extra === undefined ? '' : JSON.stringify(extra)); } };

console.log('端點白名單');
ok(['https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-by3p.notify.windows.com/w/?token=1',
  'https://web.push.apple.com/Qx', 'https://jmt17.google.com/fcm/send/abc'].every(pushEndpointOk), '四家推播服務都收');
ok(!['https://push.example.test/send/abcdefghij', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://evil.test/fcm.googleapis.com',
  'https://notify.windows.com.evil.test/x', 'https://fcm.googleapis.com:8443/x', 'https://u:p@fcm.googleapis.com/x', 'https://127.0.0.1/x', 'nope', '', null].some(pushEndpointOk), '其他主機、http、帶埠號或帳密的都不收');

const sq = new DatabaseSync(':memory:'); sq.exec(readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
const mkStmt = (sql, args = []) => ({
  bind: (...a) => mkStmt(sql, a),
  first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }),
  run: async () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
  _exec: () => sq.prepare(sql).run(...norm(args)),
});
const DB = { prepare: sql => mkStmt(sql), batch: async sts => sts.map(s => s._exec()) };
await ensurePushSchema(DB);

const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const b64u = buf => Buffer.from(buf).toString('base64url');
const env = { DB, VAPID_PUBLIC: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)), VAPID_PRIVATE: (await crypto.subtle.exportKey('jwk', kp.privateKey)).d };

const nowS = Math.floor(Date.now() / 1000);
const subRow = (id, ep, failN) => sq.prepare('INSERT INTO push_subs (id, user_id, endpoint, created_at, fail_n) VALUES (?, ?, ?, ?, ?)').run(id, 'u1', ep, nowS, failN || 0);
subRow('good', 'https://fcm.googleapis.com/fcm/send/good', 3);
subRow('hang', 'https://fcm.googleapis.com/fcm/send/hang');
subRow('gone', 'https://web.push.apple.com/gone');
subRow('evil', 'https://internal.example.test/admin');
subRow('redir', 'https://updates.push.services.mozilla.com/redir');
const evCols = sq.prepare('PRAGMA table_info(events)').all().filter(c => c.notnull && c.dflt_value == null && !c.pk).map(c => c.name);
const evVal = { user_id: 'u1', watch_id: 'w', title: 't', body: 'b', created_at: nowS };
sq.prepare(`INSERT INTO events (id, ${evCols.join(',')}) VALUES ('e1', ${evCols.map(() => '?').join(',')})`).run(...evCols.map(c => evVal[c] ?? ''));

const hits = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, init) => {
  const url = String(u); hits.push({ url, init });
  if (/hang$/.test(url)) return new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(init.signal.reason)));
  return new Response(null, { status: /gone$/.test(url) ? 410 : /redir$/.test(url) ? 302 : 201 });
};

console.log('flushPush');
const realTimeout = AbortSignal.timeout;
/* 測試不必真的等 8 秒；node 的 AbortSignal.timeout 計時器是 unref 的，單獨等它行程會先結束，所以用 setTimeout 做 */
AbortSignal.timeout = () => { const c = new AbortController(); setTimeout(() => c.abort(new DOMException('timeout', 'TimeoutError')), 80); return c.signal; };
const t0 = Date.now();
const r = await flushPush(env);
AbortSignal.timeout = realTimeout;
ok(r.events === 1 && r.sent === 1 && r.gone === 1 && r.failed === 3, '一個成功、一個失效、逾時／白名單外／轉址各算一次失敗', r);
ok(Date.now() - t0 < 3000, '不回應的端點有逾時，不會卡住整輪', Date.now() - t0);
ok(!hits.some(h => /internal\.example/.test(h.url)), '白名單外的端點完全不發請求', hits.map(h => h.url));
ok(hits.every(h => h.init && h.init.signal && h.init.redirect === 'manual'), '每個請求都帶逾時、不跟轉址');
const fn = id => { const x = sq.prepare('SELECT fail_n FROM push_subs WHERE id = ?').get(id); return x ? x.fail_n : null; };
ok(fn('good') === 0, '成功就把 fail_n 歸零', fn('good'));
ok(fn('hang') === 1 && fn('evil') === 1 && fn('redir') === 1, '失敗各記一次');
ok(fn('gone') === null, '410 的訂閱刪掉');
ok(sq.prepare("SELECT pushed_at FROM events WHERE id = 'e1'").get().pushed_at > 0, '事件標成已推');
ok((await flushPush(env)).events === 0, '下一輪沒有待推的事件');

console.log('sendTickle／金鑰');
ok(await sendTickle(env, { endpoint: 'https://internal.example.test/x' }) === 0, '白名單外回 0');
sq.prepare("UPDATE events SET pushed_at = NULL WHERE id = 'e1'").run();
let threw = false;
try { await flushPush({ DB, VAPID_PUBLIC: 'AAAA', VAPID_PRIVATE: 'x' }); } catch (e) { threw = true; }
ok(threw && fn('hang') === 1 && sq.prepare("SELECT pushed_at FROM events WHERE id = 'e1'").get().pushed_at == null, '金鑰壞掉：丟錯、不記在訂閱頭上、事件留著');

globalThis.fetch = realFetch;
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
