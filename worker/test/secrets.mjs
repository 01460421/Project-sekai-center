/* 後台設定金鑰（secrets.js）的回歸測試。D1 用 node:sqlite 模擬。用法：node worker/test/secrets.mjs */
import { DatabaseSync } from 'node:sqlite';
import { injectSecrets, listSecrets, setSecret, _resetSecrets } from '../src/secrets.js';

let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 300))); if (!c) fail++; };
const sq = new DatabaseSync(':memory:');
const norm = a => a.map(v => (v === undefined ? null : v));
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a), first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }), run: async () => { sq.prepare(sql).run(...norm(args)); return {}; } });
const DB = { prepare: sql => mk(sql) };

_resetSecrets();
const env = { DB, SESSION_SECRET: 's3cret' };
await injectSecrets(env);
ok(!env.GEMINI_API_KEY, '沒設時 env 沒有金鑰');
ok((await setSecret(env, 'GEMINI_API_KEY', 'AIzaTEST-key-1234', 'u1')).ok, '後台存金鑰');
ok(env.GEMINI_API_KEY === 'AIzaTEST-key-1234', '存完立刻補進 env');
const row = sq.prepare('SELECT * FROM app_secrets').get();
ok(row && !String(row.ct).includes('AIza') && row.last4 === '1234', 'D1 裡是加密過的，只留末四碼', row);
let l = await listSecrets(env);
ok(l[0].set && l[0].source === 'admin' && l[0].last4 === '1234' && !JSON.stringify(l).includes('AIza'), '狀態不含原文', l);

// 另一個執行個體（快取清空）也讀得到
_resetSecrets(); const env2 = { DB, SESSION_SECRET: 's3cret' }; await injectSecrets(env2);
ok(env2.GEMINI_API_KEY === 'AIzaTEST-key-1234', '新執行個體從 D1 解密讀回');
// SESSION_SECRET 不同就解不開
_resetSecrets(); const env3 = { DB, SESSION_SECRET: 'other' }; await injectSecrets(env3);
ok(!env3.GEMINI_API_KEY, 'SESSION_SECRET 不對就解不開');
// Cloudflare 有設時優先
_resetSecrets(); const env4 = { DB, SESSION_SECRET: 's3cret', GEMINI_API_KEY: 'from-cf-xxxx' }; await injectSecrets(env4);
ok(env4.GEMINI_API_KEY === 'from-cf-xxxx', 'Cloudflare 設的優先');
l = await listSecrets(env4); ok(l[0].source === 'cloudflare' && l[0].overridden, '狀態顯示來源是 Cloudflare', l);
// 格式檢查、刪除
ok((await setSecret(env, 'GEMINI_API_KEY', 'has space inside', 'u1')).error === 'bad_value', '有空白拒絕');
ok((await setSecret(env, 'OTHER', 'abcdefghijkl', 'u1')).error === 'bad_name', '不在清單的名稱拒絕');
ok((await setSecret(env, 'GEMINI_API_KEY', '', 'u1')).ok && !env.GEMINI_API_KEY, '刪除後 env 也拿掉');

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
