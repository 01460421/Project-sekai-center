/* QQ 車隊群名（carnames.js）的回歸測試。D1 用 node:sqlite 模擬。用法：node worker/test/carnames.mjs   任何一項失敗就 exit 1。 */
import { DatabaseSync } from 'node:sqlite';
import { cleanGroupName, applyGroupNames, groupNames, saveGroupName, QQ_GID, _resetCarNameSchema } from '../src/carnames.js';

let fail = 0;
const ok = (cond, name, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(extra === undefined ? '' : extra).slice(0, 300))); if (!cond) fail++; };

const sq = new DatabaseSync(':memory:');
const norm = a => a.map(v => (v === undefined ? null : v));
const mkStmt = (sql, args = []) => ({
  bind: (...a) => mkStmt(sql, a),
  first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }),
  run: async () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
});
const DB = { prepare: sql => mkStmt(sql) };
_resetCarNameSchema();

const A = 'qqg_AAAA1111', B = 'qqg_BBBB2222', C = 'qqg_CCCC3333', D = '123456789012345678';

/* 1. 清洗 */
ok(cleanGroupName('  世界計畫   台服  車隊 ') === '世界計畫 台服 車隊', '空白收成一個、去頭尾');
ok(cleanGroupName('a‮b​c\u0007d') === 'abcd', '去掉方向覆寫、零寬與控制字元');
ok(Array.from(cleanGroupName('一'.repeat(40))).length === 24, '最多 24 個字');
ok(cleanGroupName(null) === '' && cleanGroupName(undefined) === '', 'null／undefined 變空字串');
ok(QQ_GID.test(A) && !QQ_GID.test(D) && !QQ_GID.test('qqg_x') && !QQ_GID.test('qqg_a b c d'), 'QQ_GID 只認 qqg_ 代碼');

/* 2. 沒取名：自動編號、Discord 不動 */
const me = { ok: true, guilds: [
  { gid: A, name: 'QQ 群', role: 'admin' }, { gid: B, name: 'QQ 群', role: 'member' }, { gid: C, name: '', role: 'member' }, { gid: D, name: '某 Discord 伺服器', role: 'admin' },
] };
let r = applyGroupNames(me, new Map());
ok(r.guilds[0].name === 'QQ 群（未命名 1）' && r.guilds[1].name === 'QQ 群（未命名 2）', '同名的 QQ 車隊加編號', r.guilds.map(g => g.name));
ok(r.guilds[2].name === 'QQ 車隊（未命名 1）', '沒有名字的叫「QQ 車隊（未命名 n）」', r.guilds[2].name);
ok(r.guilds[3].name === '某 Discord 伺服器' && r.guilds[3].qq === undefined, 'Discord 車隊原樣');
ok(r.guilds.slice(0, 3).every(g => g.qq === true && g.name_set === false), 'QQ 車隊標 qq、name_set:false');
ok(me.guilds[0].name === 'QQ 群', '不改到原本的物件');
r = applyGroupNames({ guilds: [{ gid: A, name: 'qqg_AAAA1111' }] }, new Map());
ok(r.guilds[0].name === 'QQ 車隊（未命名 1）', '機器人把代碼當名字時不外露代碼', r.guilds[0].name);
r = applyGroupNames({ guilds: [{ gid: A, name: '台服跑者群' }] }, new Map());
ok(r.guilds[0].name === '台服跑者群', '機器人給的名字不重複就照用');

/* 3. 存與讀 */
ok(await saveGroupName(DB, A, '台服一車', 'u1') === '台服一車', '存群名');
await saveGroupName(DB, A, '台服一車改名', 'u2');
let m = await groupNames(DB, [A, B, D]);
ok(m.get(A) === '台服一車改名' && !m.has(B) && !m.has(D), '讀回最新的名字、只查 QQ 代碼', [...m]);
r = applyGroupNames(me, m);
ok(r.guilds[0].name === '台服一車改名' && r.guilds[0].name_set === true, '取過名字的顯示自訂名');
ok(r.guilds[1].name === 'QQ 群', '另一個同名的只剩一個沒取名，不用再編號', r.guilds[1].name);
ok(await saveGroupName(DB, A, '', 'u1') === '' && !(await groupNames(DB, [A])).has(A), '空名字＝清掉');
ok((await groupNames(DB, [])).size === 0 && (await groupNames(null, [A])).size === 0, '沒有 gid／沒有 DB 時回空表');

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
