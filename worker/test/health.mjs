/* 後台「系統健康」（dashboard.js 的 /admin/dash/health）的回歸測試。D1 用 node:sqlite 模擬。用法：node worker/test/health.mjs
   重點：ok 不能因為「沒設 Resend 所以通知沒寄」或「很久以前失敗過一筆任務」就永遠是 false；金鑰只回有／無。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { handleDashboard, health, migrationState, MIGRATIONS } from '../src/dashboard.js';
let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 400))); if (!c) fail++; };

const SCHEMA = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8');
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
/* deny：讓符合的語句丟錯（模擬 D1 不給讀 sqlite_master、或某張表不存在） */
const mkDb = (sq, deny) => {
  const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a),
    all: async () => { if (deny && deny.test(sql)) throw new Error('denied'); return { results: sq.prepare(sql).all(...norm(args)) }; },
    first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
    run: async () => { throw new Error('dashboard 不該寫入'); } });
  return { prepare: sql => mk(sql) };
};
const fresh = () => { const sq = new DatabaseSync(':memory:'); sq.exec(SCHEMA); return sq; };
const now = Math.floor(Date.now() / 1000);
const addUser = (sq, id) => sq.prepare("INSERT INTO users (id, email, name, status, created_at, updated_at) VALUES (?, ?, ?, 'approved', ?, ?)").run(id, id + '@example.com', id, now, now);
const addEvent = (sq, id, ago, o = {}) => sq.prepare('INSERT INTO events (id, watch_id, user_id, title, body, created_at, mailed_at, mail_error, no_mail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .run(id, 'w', 'u1', 't', 'b', now - ago, o.mailed_at ?? null, o.mail_error ?? null, o.no_mail ? 1 : 0);
const addTask = (sq, id, o) => sq.prepare('INSERT INTO tasks (id, user_id, title, action, params, run_at, repeat_s, status, attempts, last_error, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .run(id, 'u1', o.title || '', o.action || 'notify', '{"user_id":"secret-uid"}', o.run_at ?? now, o.repeat_s ?? null, o.status, o.attempts ?? 0, o.last_error ?? null, now - 999999, o.updated_at ?? now);

/* ---- 1. 空資料庫、只綁 D1：應該是正常的 ---- */
let sq = fresh();
let h = await health(mkDb(sq), { DB: {} });
ok(h.ok === true, '空資料庫＋只綁 D1：ok 為 true', h);
ok(typeof h.generated_at === 'number' && Math.abs(h.generated_at - now) < 5, 'generated_at 是秒');
ok(h.tables.users === 0 && h.tables.tasks === 0 && h.tables.tool_log === 0, '資料表列數都是 0（不是 null）', h.tables);
ok(h.migrations.checked && h.migrations.missing.length === 0 && h.migrations.items.length === MIGRATIONS.length, 'schema.sql 建的資料庫：migration 全部套用', h.migrations);
ok(h.migrations.tasks_tables === true, '舊欄位 tasks_tables 照樣回（相容）');
ok(Object.values(h.capabilities).every(v => typeof v === 'boolean'), 'capabilities 全部是布林值', h.capabilities);
ok(h.capabilities.db && !h.capabilities.ai && !h.capabilities.error_weekly, '只有 db 是 true');

/* ---- 2. 沒設 Resend：未寄出的通知很舊也不算積壓（以前這裡讓 ok 永遠是 false） ---- */
addUser(sq, 'u1');
addEvent(sq, 'e1', 86400 * 3);
addEvent(sq, 'e2', 60, { no_mail: true });
h = await health(mkDb(sq), { DB: {} });
ok(h.events.unmailed === 1 && h.events.oldest_unmailed_age_s >= 86400 * 3, '未寄出 1 筆、最舊三天前', h.events);
ok(h.events.backlog === false && h.events.mail_queue === false && h.ok === true, '沒設 RESEND_API_KEY：不算積壓、ok 仍為 true', h);

/* ---- 3. 有設 Resend（沒設 MAIL_FROM 也算，mail.js 有預設寄件人）：同樣的資料就是積壓 ---- */
const SECRET = 're_live_SHOULD_NEVER_LEAK_1234';
h = await health(mkDb(sq), { DB: {}, RESEND_API_KEY: SECRET });
ok(h.capabilities.mail === true, '只設 RESEND_API_KEY：mail 為 true（不再要求 MAIL_FROM）');
ok(h.events.backlog === true && h.ok === false, '有寄信佇列又卡超過 10 分鐘：backlog、ok 為 false', h.events);
sq.prepare('UPDATE events SET mailed_at = ? WHERE id = ?').run(now, 'e1');
h = await health(mkDb(sq), { DB: {}, RESEND_API_KEY: SECRET });
ok(h.events.backlog === false && h.ok === true, '寄掉之後恢復正常');

/* ---- 4. 任務：很久以前的失敗只列出、不讓 ok 變 false；最近的失敗才算 ---- */
addTask(sq, 't-old', { title: '申請自動審核', action: 'review_apply', status: 'failed', attempts: 1, last_error: 'AI 金鑰未設定', updated_at: now - 86400 * 10 });
h = await health(mkDb(sq), { DB: {} });
ok(h.tasks.failed === 1 && h.tasks.failed_recent === 0 && h.ok === true, '十天前失敗的一次性任務：累計 1、近期 0、ok 為 true', h.tasks);
const it = h.tasks.items.find(x => x.id === 't-old');
ok(it && it.title === '申請自動審核' && it.status === 'failed' && it.error === 'AI 金鑰未設定' && it.last_run_at === now - 86400 * 10, '失敗任務明細：名稱、狀態、錯誤、上次執行', it);
ok(!JSON.stringify(h.tasks.items).includes('secret-uid'), '任務明細不帶 params');
addTask(sq, 't-new', { title: '提醒', status: 'failed', attempts: 1, last_error: 'boom', updated_at: now - 600 });
h = await health(mkDb(sq), { DB: {} });
ok(h.tasks.failed_recent === 1 && h.ok === false, '十分鐘前失敗：近期 1、ok 為 false', h.tasks);
ok(h.tasks.items[0].status === 'failed' && h.tasks.items[0].id === 't-new', '明細失敗的排最前、新的在前', h.tasks.items.map(x => x.id));
sq.prepare("DELETE FROM tasks WHERE id = 't-new'").run();

/* ---- 5. 到期很久沒跑（cron 停了）才算卡住；剛到期的不算 ---- */
addTask(sq, 't-due', { status: 'pending', run_at: now - 60 });
h = await health(mkDb(sq), { DB: {} });
ok(h.tasks.overdue === 1 && h.tasks.stalled === 0 && h.ok === true, '剛到期一分鐘：overdue 1、stalled 0、ok 仍為 true', h.tasks);
addTask(sq, 't-stuck', { title: '每日提醒', status: 'pending', run_at: now - 7200, repeat_s: 86400 });
h = await health(mkDb(sq), { DB: {} });
ok(h.tasks.stalled === 1 && h.ok === false, '到期兩小時還沒跑：stalled 1、ok 為 false', h.tasks);
ok(h.tasks.items.some(x => x.id === 't-stuck' && x.repeat_s === 86400 && x.last_run_at === null), '卡住的任務也列出來（沒跑過的上次執行是 null）', h.tasks.items);
sq.prepare("DELETE FROM tasks WHERE id = 't-stuck'").run();

/* ---- 6. migration 偵測 ---- */
const ms = migrationState([
  { name: 'users', sql: 'CREATE TABLE users (id TEXT, status TEXT NOT NULL DEFAULT \'pending\')' },
  { name: 'tasks', sql: 'CREATE TABLE tasks (id TEXT, status TEXT)' },
  { name: 'admin_log', sql: 'CREATE TABLE admin_log (id TEXT, op_id TEXT, "kind" TEXT)' },
]);
const st = f => ms.find(m => m.file === f);
ok(st('002_approval.sql').applied && st('003_tasks.sql').applied, '有表、有欄位：已套用');
ok(!st('007_apply_review.sql').applied && st('007_apply_review.sql').marker === 'tasks.lease_until', '表在但欄位不在：缺少（記號寫出是哪一欄）', st('007_apply_review.sql'));
ok(st('012_admin_log_usage.sql').applied, '加引號的欄位名也認得');
ok(!st('017_session_ver.sql').applied, 'users 沒有 session_ver：017 缺少');
ok(!st('015_push.sql').applied && st('015_push.sql').auto, 'Worker 自己補的表標成 auto');
ok(!migrationState([{ name: 'users', sql: 'CREATE TABLE users (id TEXT, xstatus TEXT)' }])[0].applied, '欄位名要完整比對（xstatus 不算 status）');

const sq2 = new DatabaseSync(':memory:');
sq2.exec(SCHEMA.replace(/,\s*-- 017[^\n]*\n\s*session_ver[^\n]*\n/, '\n'));
h = await health(mkDb(sq2), { DB: {} });
ok(h.migrations.missing.length === 1 && h.migrations.missing[0] === '017_session_ver.sql' && h.ok === false, '少跑 017：missing 列出、ok 為 false', h.migrations.missing);

/* ---- 7. 讀不到 sqlite_master：migration 標成沒檢查，不影響 ok ---- */
h = await health(mkDb(sq, /sqlite_master/), { DB: {} });
ok(h.migrations.checked === false && h.migrations.missing.length === 0 && h.ok === true, '讀不到 sqlite_master：checked false、ok 不受影響', h.migrations);

/* ---- 8. 沒跑 003（沒有 tasks 表）：整頁不掛 ---- */
const sq3 = new DatabaseSync(':memory:');
sq3.exec(SCHEMA.replace(/CREATE TABLE IF NOT EXISTS tasks \([\s\S]*?\);\s*CREATE INDEX[^;]*;\s*CREATE INDEX[^;]*;/, ''));
h = await health(mkDb(sq3), { DB: {} });
ok(h.tables.tasks === null && h.migrations.tasks_tables === false && h.migrations.missing.includes('003_tasks.sql') && h.ok === false, '沒有 tasks 表：列數 null、003 缺少、ok 為 false', [h.tables, h.migrations.missing]);

/* ---- 9. 路由：包一層 {health}、只給管理員、金鑰值絕不出現 ---- */
const env = { DB: mkDb(sq), ANTHROPIC_API_KEY: 'sk-ant-SHOULD_NEVER_LEAK', ERROR_WEEKLY_TOKEN: 'ghp_SHOULD_NEVER_LEAK', RESEND_API_KEY: SECRET, SESSION_SECRET: 'x' };
const call = async (user) => {
  const req = new Request('https://games.example/admin/dash/health', { headers: { Origin: 'https://project-sekai-center.com' } });
  const r = await handleDashboard(req, env, new URL(req.url), user);
  return { s: r.status, text: await r.text() };
};
let r = await call({ id: 'u1', is_admin: 1 });
const body = JSON.parse(r.text);
ok(r.s === 200 && body.health && typeof body.health.ok === 'boolean' && body.health.capabilities, '回應是 {health:{...}}', body);
ok(body.health.capabilities.ai === true && body.health.capabilities.error_weekly === true, 'AI 金鑰、ERROR_WEEKLY_TOKEN 回 true');
ok(!/SHOULD_NEVER_LEAK/.test(r.text), '回應裡沒有任何金鑰的值');
ok((await call({ id: 'u2', is_admin: 0 })).s === 403 && (await call(null)).s === 403, '非管理員與未登入回 403');

/* ---- 10. 總覽的「未寄出」不含純站內通知（no_mail），跟健康頁同一個算法 ---- */
{
  const req = new Request('https://games.example/admin/dash/overview');
  const o = await (await handleDashboard(req, env, new URL(req.url), { id: 'u1', is_admin: 1 })).json();
  ok(o.overview && o.overview.events.total === 2 && o.overview.events.unmailed === 0, '總覽：no_mail 的事件不算未寄出', o.overview && o.overview.events);
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
