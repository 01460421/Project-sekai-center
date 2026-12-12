/* 機器人管理核心（botadm-core.js）的回歸測試。D1 用 node:sqlite 模擬。用法：node worker/test/botadm_core.mjs
   重點：擁有者只看 is_admin＋approved（＋選填的 BOT_OWNER_UIDS）；簽章與 DESIGN 的測試向量一致（機器人端用同一組）；
   稽核表第一次用到才建、寫不進去要丟錯（呼叫端據此不去呼叫機器人）；只轉一次 started → 結束；
   非擁有者只看得到自己那個伺服器的列、看不到 IP、看不到封鎖理由；超過 400 天的列會被清掉。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import {
  isBotOwner, ownerUids, rateTake, RATE, signAdmin, verifyAdmin, parseAdminAuth, adminSignString, adminSecretOk,
  confirmOk, confirmMode, validGid, ensureBotAudit, _resetBotAudit, auditStart, auditFinish, auditList, pruneBotAudit,
} from '../src/botadm-core.js';
import { migrationState } from '../src/dashboard.js';
let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 400))); if (!c) fail++; };
const throws = async (f, code) => { try { await f(); return false; } catch (e) { return code ? (e.code || e.message) === code : true; } };

/* ---------- 假 D1 ---------- */
let sq = new DatabaseSync(':memory:');
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
let deny = null;   // 符合的語句丟錯（模擬 D1 寫入失敗）
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a),
  first: async () => { if (deny && deny.test(sql)) throw new Error('denied'); return sq.prepare(sql).get(...norm(args)) ?? null; },
  all: async () => { if (deny && deny.test(sql)) throw new Error('denied'); return { results: sq.prepare(sql).all(...norm(args)) }; },
  run: async () => { if (deny && deny.test(sql)) throw new Error('denied'); const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
  _exec: () => sq.prepare(sql).run(...norm(args)) });
const batch = async sts => { sq.exec('BEGIN'); try { const out = sts.map(s => s._exec()); sq.exec('COMMIT'); return out; } catch (e) { sq.exec('ROLLBACK'); throw e; } };
const db = { prepare: sql => mk(sql), batch };
const hasTable = () => !!sq.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bot_audit'").get();

/* ---- 1. isBotOwner ---- */
const adm = { id: 'u-adm', is_admin: 1, status: 'approved' };
ok(isBotOwner({}, adm) === true, '已核准的站台管理員：沒設 BOT_OWNER_UIDS 就是擁有者');
ok(isBotOwner({}, { id: 'x', is_admin: 0, status: 'approved' }) === false, '不是管理員：不是擁有者');
ok(isBotOwner({}, { id: 'x', is_admin: 1, status: 'pending' }) === false && isBotOwner({}, { id: 'x', is_admin: 1, status: 'rejected' }) === false, '管理員但沒核准：不是擁有者');
ok(isBotOwner({}, null) === false && isBotOwner({}, undefined) === false, '沒登入：不是擁有者');
ok(isBotOwner({}, { id: 'x', is_admin: true, status: 'approved' }) === true && isBotOwner({}, { id: 'x', is_admin: '1', status: 'approved' }) === true, 'is_admin 是 true／"1" 也算（D1 回 1）');
ok(isBotOwner({}, { id: 'x', is_admin: 2, status: 'approved' }) === false, 'is_admin 不是 1 不算');
const pinned = { BOT_OWNER_UIDS: ' u-adm, u-2  u-3 ' };
ok(ownerUids(pinned).size === 3 && ownerUids({}) === null && ownerUids({ BOT_OWNER_UIDS: '  ' }) === null, 'BOT_OWNER_UIDS 逗號／空白分隔；空字串＝沒設');
ok(isBotOwner(pinned, adm) === true && isBotOwner(pinned, { id: 'u-9', is_admin: 1, status: 'approved' }) === false, '設了名單：名單外的管理員不是擁有者');
ok(isBotOwner(pinned, { id: 'u-2', is_admin: 0, status: 'approved' }) === false, '在名單裡但不是管理員：不是擁有者');

/* ---- 2. 簽章：DESIGN 2.1 的測試向量（機器人端 admin-auth.test.mjs 用同一組） ---- */
const SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
const BODY = '{"actor":{"uid":"u1","name":"A","dc":"111111111111111111","own":0},"gid":"222222222222222222"}';
const v = await signAdmin(SECRET, 'guild', BODY, { ts: 1700000000000, nonce: '00112233445566778899aabbccddeeff' });
ok(v.bodyHash === '0a78619af17ee0916f2927d7ff7cdbf07f38711740ffde984fe69a88487d48d8', '向量：body 雜湊', v);
ok(v.sig === 'eca00322607b8219733effc14eb418ad21a7e957a477464dd7c792a58880465c', '向量：簽章', v);
ok(v.authorization === 'SekaiAdmin ts=1700000000000,nonce=00112233445566778899aabbccddeeff,sig=eca00322607b8219733effc14eb418ad21a7e957a477464dd7c792a58880465c', '向量：Authorization 標頭', v.authorization);
ok(adminSignString({ path: '/admin/guild', ts: 1, nonce: 'n', bodyHash: 'h' }) === 'sekai-admin-v1\nPOST\n/admin/guild\n1\nn\nh', '被簽字串格式（\\n 分隔、沒有結尾換行）');
ok((await signAdmin('  ' + SECRET + '\n', 'guild', BODY, { ts: 1700000000000, nonce: '00112233445566778899aabbccddeeff' })).sig === v.sig, '密鑰去頭尾空白（wrangler secret put 多吃的換行）');
ok(await throws(() => signAdmin('short', 'guild', BODY), 'admin_not_configured') && await throws(() => signAdmin('', 'guild', BODY)), '密鑰沒設或不足 32 字：拒絕簽');
ok(adminSecretOk('x'.repeat(32)) && !adminSecretOk('x'.repeat(31)), '密鑰最短 32 字');
ok(await throws(() => signAdmin(SECRET, 'guild', { a: 1 })), 'body 必須是要送出的字串');
const fresh = await signAdmin(SECRET, 'info', '{}');
ok(/^[0-9a-f]{32}$/.test(fresh.nonce) && Math.abs(fresh.ts - Date.now()) < 5000, '沒指定時 nonce 是 32 hex 亂數、ts 是現在（毫秒）');
ok((await signAdmin(SECRET, 'info', '{}')).nonce !== fresh.nonce, '每次 nonce 不同');
let vr = await verifyAdmin(SECRET, v.authorization, '/admin/guild', BODY, 1700000000000 + 59000);
ok(vr.ok === true && vr.nonce === '00112233445566778899aabbccddeeff', '驗證：原封不動通過', vr);
ok((await verifyAdmin(SECRET, v.authorization, '/admin/guild', BODY.replace('"own":0', '"own":1'), 1700000000000)).why === 'sig', '驗證：改 body（例如 own）就不過');
ok((await verifyAdmin(SECRET, v.authorization, '/admin/action', BODY, 1700000000000)).why === 'sig', '驗證：換 op 就不過');
ok((await verifyAdmin(SECRET, v.authorization, '/admin/guild', BODY, 1700000000000 + 61000)).why === 'skew', '驗證：時間差超過 60 秒');
ok((await verifyAdmin(SECRET, 'Bearer x', '/admin/guild', BODY, 1700000000000)).why === 'format' && parseAdminAuth('SekaiAdmin ts=1,nonce=zz,sig=00') === null, '驗證：格式不對');
ok((await verifyAdmin('', v.authorization, '/admin/guild', BODY)).why === 'no_secret', '驗證：沒密鑰');

/* ---- 3. 限流（login_fail 表） ---- */
sq.exec(readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
ok(RATE.write.kind === 'baw' && RATE.destructive.kind === 'bad', '限流 kind：baw／bad');
let n = 0;
for (let i = 0; i < 12; i++) if (await rateTake(db, 'destructive', 'u-rl')) n++;
ok(n === RATE.destructive.max, '危險動作一小時 ' + RATE.destructive.max + ' 次，之後擋', n);
ok(await rateTake(db, 'destructive', 'u-other') === true, '別人不受影響');
ok(sq.prepare("SELECT COUNT(*) AS n FROM login_fail WHERE kind='bad' AND k='u-rl'").get().n === RATE.destructive.max, '被擋的那幾次不再記');
sq.prepare("UPDATE login_fail SET at = at - 3601 WHERE kind='bad'").run();
ok(await rateTake(db, 'destructive', 'u-rl') === true, '過了一小時又可以');
n = 0;
for (let i = 0; i < 61; i++) if (await rateTake(db, 'write', 'u-rl')) n++;
ok(n === 60, '寫入十分鐘 60 次', n);
ok(await throws(() => rateTake(db, 'nope', 'u')), '不認得的限流種類丟錯');

/* ---- 4. 確認文字、gid ---- */
ok(confirmOk('  測試伺服器 ', { name: '測試伺服器', gid: '222222222222123456' }), '確認：名稱（去頭尾空白）');
ok(confirmOk('123456', { name: '測試伺服器', gid: '222222222222123456' }), '確認：gid 末 6 碼');
ok(!confirmOk('測試', { name: '測試伺服器', gid: '222222222222123456' }) && !confirmOk('', { name: '', gid: '' }) && !confirmOk('23456', { name: 'x', gid: '222222222222123456' }), '確認：其他都不行（含空的）');
ok(confirmOk('Café', { name: 'Café', gid: '1' }), '確認：NFC 正規化後比對');
ok(confirmMode('測試 Server 1') === 'name' && confirmMode('🎮 game') === 'last6' && confirmMode('x'.repeat(33)) === 'last6' && confirmMode('') === 'last6', '要求輸入名稱還是末 6 碼');
ok(validGid('sekai', '123456789012345678') && !validGid('sekai', 'qqg_abcd') && validGid('caigen', 'qqg_abcd') && validGid('caigen', '12345') && !validGid('caigen', '1234') && !validGid('x', '12345') && !validGid('sekai', 12345), 'gid 格式');

/* ---- 5. 稽核：第一次用到才建表 ---- */
sq = new DatabaseSync(':memory:');   // 沒有 schema.sql 的空資料庫（＝忘了跑 021）
_resetBotAudit();
ok(!hasTable(), '一開始沒有 bot_audit');
const row = { user_id: 'u-adm', user_name: '管理員', dc_id: '111111111111111111', as_role: 'owner', bot: 'sekai', gid: '222222222222222222',
  guild_name: '測試伺服器', action: 'setting', key: 'xp', before: true, after: false, ip: '2001:db8:1:2:3:4:5:6' };
const id1 = await auditStart(db, row, { prune: false });
ok(hasTable() && typeof id1 === 'string' && id1.length >= 32, '第一次寫入時自己建表，回 id', id1);
let r1 = sq.prepare('SELECT * FROM bot_audit WHERE id = ?').get(id1);
ok(r1.status === 'started' && r1.before_json === 'true' && r1.after_json === 'false' && r1.ip === '2001:db8:1:2::/64' && Math.abs(r1.at - Date.now() / 1000) < 5, '先寫 started；值存 JSON；IPv6 只存 /64；at 是秒', r1);
ok(sq.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='index' AND name IN ('idx_bot_audit_at','idx_bot_audit_g')").get().n === 2, '兩個索引也建了');
await ensureBotAudit(db); await ensureBotAudit(db);
ok(true, 'ensureBotAudit 重複呼叫沒事（記住同一個 promise）');

/* 建表失敗不記住，下一次再試 */
sq = new DatabaseSync(':memory:'); _resetBotAudit();
deny = /CREATE TABLE/;
ok(await throws(() => auditStart(db, row)), '建表失敗：auditStart 丟錯');
deny = null;
ok(typeof (await auditStart(db, row, { prune: false })) === 'string' && hasTable(), '建表失敗不記住：下一次成功');

/* ---- 6. 寫入失敗一定丟錯（呼叫端據此回 audit_failed、不呼叫機器人） ---- */
deny = /INSERT INTO bot_audit/;
ok(await throws(() => auditStart(db, row)), 'INSERT 失敗：丟錯');
deny = null;
ok(await throws(() => auditStart(db, Object.assign({}, row, { action: 'drop_table' })), 'bad_audit_row'), '不認得的 action：丟錯');
ok(await throws(() => auditStart(db, Object.assign({}, row, { bot: 'other' })), 'bad_audit_row') && await throws(() => auditStart(db, Object.assign({}, row, { as_role: 'god' })), 'bad_audit_row') && await throws(() => auditStart(db, Object.assign({}, row, { user_id: '' })), 'bad_audit_row'), '不認得的 bot／as_role、沒有 user_id：丟錯');
const before = sq.prepare('SELECT COUNT(*) AS n FROM bot_audit').get().n;
ok(before === 1, '失敗的都沒有寫進去', before);

/* 截斷 */
const big = await auditStart(db, Object.assign({}, row, { action: 'car', bot: 'caigen', key: '/car/x'.repeat(100), after: '{"a":"' + 'x'.repeat(5000) + '"}', reason: 'r'.repeat(500), before: { s: '"\\'.repeat(3000) } }), { prune: false });
const rb = sq.prepare('SELECT * FROM bot_audit WHERE id = ?').get(big);
ok(rb.after_json.length <= 2000 && rb.before_json.length <= 2000 && rb.reason.length === 200 && rb.key.length === 200, '長的值截到 2000、理由 200、key 200', [rb.after_json.length, rb.before_json.length]);
ok(typeof JSON.parse(rb.after_json) === 'string' && JSON.parse(rb.after_json).endsWith('…') && typeof JSON.parse(rb.before_json) === 'string', '截短後仍是讀得回來的 JSON');

/* ---- 7. auditFinish：只轉一次 ---- */
ok(await auditFinish(db, id1, { status: 'ok' }) === false, '前一個資料庫的 id 不存在：回 false（不丟錯）');
const id2 = (sq.prepare("SELECT id FROM bot_audit WHERE action='setting' LIMIT 1").get()).id;
ok(await auditFinish(db, id2, { status: 'ok', after: { value: false } }) === true, 'started → ok');
let r2 = sq.prepare('SELECT * FROM bot_audit WHERE id = ?').get(id2);
ok(r2.status === 'ok' && r2.after_json === '{"value":false}' && r2.error === null, 'after 更新為機器人回的值', r2);
ok(await auditFinish(db, id2, { status: 'fail', error: 'x' }) === false && sq.prepare('SELECT status FROM bot_audit WHERE id = ?').get(id2).status === 'ok', '已經結束的不會被改寫');
const id3 = await auditStart(db, row, { prune: false });
ok(await auditFinish(db, id3, { status: 'unknown', error: 'bot_timeout' }) === true, 'started → unknown（逾時）');
r2 = sq.prepare('SELECT * FROM bot_audit WHERE id = ?').get(id3);
ok(r2.status === 'unknown' && r2.error === 'bot_timeout' && r2.after_json === 'false', '沒給 after 就保留開始時的值', r2);
const id4 = await auditStart(db, row, { prune: false });
ok(await auditFinish(db, id4, { status: 'started' }) === false && await auditFinish(db, id4, { status: 'bogus' }) === false, '只接受 ok／fail／unknown');
deny = /UPDATE bot_audit/;
ok(await auditFinish(db, id4, { status: 'fail', error: 'e' }) === false, 'UPDATE 失敗：回 false、不丟錯（機器人那邊已經做完了）');
deny = null;
ok(await auditFinish(db, id4, { status: 'fail', error: 'e'.repeat(999) }) === true && sq.prepare('SELECT error FROM bot_audit WHERE id = ?').get(id4).error.length === 300, 'started → fail；錯誤訊息截 300');

/* ---- 8. auditList：範圍 ---- */
sq = new DatabaseSync(':memory:'); _resetBotAudit();
const G = '333333333333333333', G2 = '444444444444444444';
const mkRow = o => Object.assign({ user_id: 'u-a', user_name: 'A', as_role: 'admin', bot: 'sekai', gid: G, guild_name: 'G', action: 'setting', key: 'xp', before: 1, after: 2, ip: '1.2.3.4' }, o);
const ids = [];
ids.push(await auditStart(db, mkRow({}), { prune: false }));
ids.push(await auditStart(db, mkRow({ as_role: 'owner', user_id: 'u-adm', action: 'block', reason: '洗版', key: null }), { prune: false }));
ids.push(await auditStart(db, mkRow({ as_role: 'owner', user_id: 'u-adm', action: 'unblock', reason: '已改善', key: null }), { prune: false }));
ids.push(await auditStart(db, mkRow({ action: 'leave', reason: '不用了', key: null }), { prune: false }));
ids.push(await auditStart(db, mkRow({ gid: G2 }), { prune: false }));
ids.push(await auditStart(db, mkRow({ bot: 'caigen' }), { prune: false }));
ids.push(await auditStart(db, mkRow({ as_role: 'owner', gid: null, action: 'presence', key: null }), { prune: false }));
/* 讓時間有先後（同一秒寫的） */
ids.forEach((id, i) => sq.prepare('UPDATE bot_audit SET at = ? WHERE id = ?').run(1000 + i, id));

let L = await auditList(db, { bot: 'sekai', gid: G, owner: false });
ok(L.log.length === 4 && L.log.every(x => x.gid === G && x.bot === 'sekai') && L.more === false, '非擁有者：只有這個 bot＋gid 的列', L.log.map(x => x.action));
ok(L.log[0].action === 'leave' && L.log[3].action === 'setting', '新的在前');
ok(L.log.every(x => !('ip' in x) && !('user_id' in x) && !('dc_id' in x)), '非擁有者：沒有 ip、站上 id、Discord id', L.log[0]);
ok(L.log.find(x => x.action === 'block').reason === null && L.log.find(x => x.action === 'unblock').reason === null, '非擁有者：封鎖／解除封鎖的理由清空');
ok(L.log.find(x => x.action === 'leave').reason === '不用了', '其他動作的理由照給');
ok(L.log.find(x => x.action === 'setting').before === 1 && L.log.find(x => x.action === 'setting').after === 2 && L.log[0].who === 'A' && L.log[0].status === 'started', 'before／after 讀回原本的型別；who 是當時的名稱', L.log[0]);
ok(!L.log.some(x => x.action === 'presence'), '非擁有者：全域動作（presence）永遠不會出現');
ok(await throws(() => auditList(db, { bot: 'sekai', owner: false }), 'bad_request') && await throws(() => auditList(db, { gid: G, owner: false }), 'bad_request') && await throws(() => auditList(db, { bot: 'x', gid: G, owner: false }), 'bad_request'), '非擁有者：bot 與 gid 都必填');
ok((await auditList(db, { bot: 'sekai', gid: '%', owner: false })).log.length === 0, '非擁有者：gid 是精確比對（不是 LIKE）');

L = await auditList(db, { owner: true });
ok(L.log.length === 7 && L.log[0].action === 'presence' && L.log[0].gid === null, '擁有者：不篩選就是全部');
ok(L.log.find(x => x.action === 'block').reason === '洗版' && L.log[0].ip === '1.2.3.4' && L.log[0].user_id === 'u-a', '擁有者：看得到理由、IP、站上 id');
L = await auditList(db, { owner: true, bot: 'caigen' });
ok(L.log.length === 1 && L.log[0].bot === 'caigen', '擁有者：用 bot 篩選');
L = await auditList(db, { owner: true, gid: G2 });
ok(L.log.length === 1 && L.log[0].gid === G2, '擁有者：用 gid 篩選');
ok(await throws(() => auditList(db, { owner: true, bot: 'evil' }), 'bad_request'), '擁有者：bot 不認得也擋');

/* 分頁 */
let p1 = await auditList(db, { owner: true, limit: 3 });
ok(p1.log.length === 3 && p1.more === true, '分頁：第一頁 3 筆、還有更多');
let p2 = await auditList(db, { owner: true, limit: 3, before: p1.log[2].id });
let p3 = await auditList(db, { owner: true, limit: 3, before: p2.log[2].id });
const all = [...p1.log, ...p2.log, ...p3.log].map(x => x.id);
ok(p2.more === true && p3.log.length === 1 && p3.more === false && new Set(all).size === 7, '分頁：三頁剛好 7 筆不重複', all.length);
ok((await auditList(db, { owner: true, before: 'nope' })).log.length === 0, 'before 不存在：空的');
ok((await auditList(db, { owner: true, limit: 9999 })).log.length === 7 && (await auditList(db, { owner: true, limit: 0 })).log.length === 7, 'limit 夾在 1～100（0 當預設）');
/* 同一秒的列靠 id 排序，分頁也不漏 */
sq.prepare('UPDATE bot_audit SET at = 5000').run();
p1 = await auditList(db, { owner: true, limit: 4 }); p2 = await auditList(db, { owner: true, limit: 4, before: p1.log[3].id });
ok(new Set([...p1.log, ...p2.log].map(x => x.id)).size === 7 && p2.more === false, '同一秒的列分頁不漏不重複');

/* 表還不存在時列表是空的（第一次列表也會建表） */
sq = new DatabaseSync(':memory:'); _resetBotAudit();
L = await auditList(db, { owner: true });
ok(L.log.length === 0 && L.more === false && hasTable(), '還沒有任何紀錄：空列表');

/* ---- 9. 清掉 400 天前的列 ---- */
const oldId = await auditStart(db, mkRow({}), { prune: false });
const keepId = await auditStart(db, mkRow({}), { prune: false });
sq.prepare('UPDATE bot_audit SET at = ? WHERE id = ?').run(Math.floor(Date.now() / 1000) - 401 * 86400, oldId);
sq.prepare('UPDATE bot_audit SET at = ? WHERE id = ?').run(Math.floor(Date.now() / 1000) - 399 * 86400, keepId);
await auditStart(db, mkRow({}), { prune: true });
ok(!sq.prepare('SELECT 1 FROM bot_audit WHERE id = ?').get(oldId) && !!sq.prepare('SELECT 1 FROM bot_audit WHERE id = ?').get(keepId), '寫入時順手清掉 400 天前的（399 天的留著）');
deny = /DELETE FROM bot_audit/;
ok(typeof (await auditStart(db, mkRow({}), { prune: true })) === 'string', '清舊列失敗不影響這次寫入');
deny = null;
await pruneBotAudit(db, Math.floor(Date.now() / 1000) + 2 * 86400);
ok(sq.prepare('SELECT COUNT(*) AS n FROM bot_audit').get().n === 2 && !sq.prepare('SELECT 1 FROM bot_audit WHERE id = ?').get(keepId), 'pruneBotAudit 可以單獨呼叫（以給定時間為準：兩天後 399 天的那筆也到期）');

/* ---- 10. schema.sql／021／MIGRATIONS 一致 ---- */
const SCHEMA = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8');
const M021 = readFileSync(new URL('../sql/021_bot_audit.sql', import.meta.url), 'utf8');
const s1 = new DatabaseSync(':memory:'); s1.exec(SCHEMA);
const s2 = new DatabaseSync(':memory:'); s2.exec(M021); s2.exec(M021);
const cols = s => s.prepare('PRAGMA table_info(bot_audit)').all().map(c => c.name + ':' + c.type + ':' + c.notnull + ':' + c.pk).join(',');
ok(cols(s1) === cols(s2) && cols(s1).split(',').length === 17, 'schema.sql 與 021 的欄位相同（021 可重跑）', [cols(s1), cols(s2)]);
sq = new DatabaseSync(':memory:'); _resetBotAudit(); await ensureBotAudit(db);
ok(cols(sq) === cols(s1), 'Worker 自己建的表與 021 相同', [cols(sq), cols(s1)]);
const ms = migrationState(s1.prepare("SELECT name, sql FROM sqlite_master WHERE type='table'").all()).find(m => m.file === '021_bot_audit.sql');
ok(ms && ms.applied && ms.auto, 'MIGRATIONS 有 021，標 auto', ms);

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
