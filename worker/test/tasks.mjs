/* 排程任務與 index.js 最外層的回歸測試：
   - db.js finishTask：週期任務失敗一次不會被永久標成 failed；listAdminLog 的筆數下限
   - index.js fetch()：handler 拋錯時回帶 CORS 的 JSON 500；/auth/ 的 D1 錯誤回 HTML 500
   - index.js scheduled()：伴奏搜尋拋錯後有往後排、資料管線檢查中途拋錯後有寫 pipeline:error
   D1 用 node:sqlite 模擬、對外連線全部用假 fetch。跑法：node worker/test/tasks.mjs */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createTask, dueTasks, claimTask, finishTask, listAdminLog, logAdmin } from '../src/db.js';
import { validateChat } from '../src/admin.js';
import { stateGet } from '../src/telemetry.js';
import { signToken } from '../src/auth.js';
import worker from '../src/index.js';

let fail = 0;
const ok = (c, name, extra) => { if (c) console.log('  ✓ ' + name); else { fail++; console.log('  ✕ ' + name, extra === undefined ? '' : JSON.stringify(extra)); } };

const sq = new DatabaseSync(':memory:'); sq.exec(readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
let boom = null;   // (sql, args) => true 就讓這一句丟錯，模擬 D1 暫時故障
const guard = (sql, args) => { if (boom && boom(sql, args)) throw new Error('D1_ERROR: 模擬故障'); };
const mkStmt = (sql, args = []) => ({
  bind: (...a) => mkStmt(sql, a),
  first: async () => { guard(sql, args); return sq.prepare(sql).get(...norm(args)) ?? null; },
  all: async () => { guard(sql, args); return { results: sq.prepare(sql).all(...norm(args)) }; },
  run: async () => { guard(sql, args); const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
  _exec: () => { guard(sql, args); return sq.prepare(sql).run(...norm(args)); },
});
const DB = { prepare: sql => mkStmt(sql), batch: async sts => sts.map(s => s._exec()) };
const task = id => sq.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
const nowS = () => Math.floor(Date.now() / 1000);

console.log('finishTask：週期任務失敗');
{
  const t = await createTask(DB, 'u1', { title: '每小時提醒', action: 'notify', params: { message: 'hi' }, repeat_s: 3600 });
  ok(await claimTask(DB, t.id, 300), '搶到租約');
  await finishTask(DB, t, true, 'queued');
  let r = task(t.id);
  ok(r.status === 'pending' && r.result === 'queued' && r.last_error === null && r.run_at >= nowS() + 3590, '成功：排到下一次', r);

  await claimTask(DB, t.id, 300);
  await finishTask(DB, t, false, 'D1_ERROR: 暫時連不上');
  r = task(t.id);
  ok(r.status === 'pending' && r.lease_until === null, '失敗一次：仍是 pending、租約清掉（不是 failed）', r);
  ok(r.run_at >= nowS() + 3590 && r.run_at <= nowS() + 3610, '照原本的週期排下一次，不提早重試', r.run_at - nowS());
  ok(r.last_error === 'D1_ERROR: 暫時連不上' && r.result === 'queued' && r.attempts === 2, '錯誤記在 last_error、上次成功的 result 保留、attempts 有加', r);
  ok((await dueTasks(DB, 10)).every(x => x.id !== t.id), '還沒到時間，這一輪撈不到');
  sq.prepare('UPDATE tasks SET run_at = ? WHERE id = ?').run(nowS() - 1, t.id);
  ok((await dueTasks(DB, 10)).some(x => x.id === t.id), '到時間後會再被撈到');

  await claimTask(DB, t.id, 300);
  await finishTask(DB, t, true, 'queued2');
  r = task(t.id);
  ok(r.status === 'pending' && r.last_error === null && r.result === 'queued2', '之後成功：last_error 清掉', r);

  await claimTask(DB, t.id, 300);
  await finishTask(DB, t, false, '未知的 action：x', { permanent: true });
  r = task(t.id);
  ok(r.status === 'failed' && r.last_error === '未知的 action：x', 'permanent：重跑也不會好的錯誤照舊標 failed', r);
}

console.log('finishTask：一次性任務照舊');
{
  const a = await createTask(DB, 'u1', { title: '一次', action: 'notify', params: {} });
  await claimTask(DB, a.id, 300); await finishTask(DB, a, false, '壞了');
  let r = task(a.id);
  ok(r.status === 'failed' && r.last_error === '壞了' && r.result === null && r.lease_until === null, '失敗：failed', r);
  const b = await createTask(DB, 'u1', { title: '一次', action: 'notify', params: {} });
  await claimTask(DB, b.id, 300); await finishTask(DB, b, true, 'queued');
  r = task(b.id);
  ok(r.status === 'done' && r.result === 'queued' && r.last_error === null, '成功：done', r);
}

console.log('listAdminLog／validateChat');
{
  for (let i = 0; i < 40; i++) await logAdmin(DB, 'adm', 'q' + i, 'a' + i, 1, 1);
  ok((await listAdminLog(DB, -1)).length === 1, '負數夾成 1（以前 LIMIT -1 等於不限）');
  ok((await listAdminLog(DB)).length === 30 && (await listAdminLog(DB, NaN)).length === 30 && (await listAdminLog(DB, 0)).length === 30, '沒給／NaN／0 用預設 30');
  ok((await listAdminLog(DB, 5)).length === 5 && (await listAdminLog(DB, 9999)).length === 40, '正常值照給，上限 100');
  ok([null, undefined, 'x', 3, []].every(b => validateChat(b).error === '缺少 messages'), 'validateChat：body 不是物件時回錯誤而不是丟例外');
  ok(!validateChat({ messages: [{ role: 'user', content: 'hi' }] }).error, 'validateChat：正常內容照過');
}

console.log('fetch()：最外層的例外');
{
  /* 帶一張簽章有效的 session：currentUser 驗過簽章後才會去讀 D1，而那裡沒有 try/catch，
     所以 DB.prepare 丟錯會一路拋到 fetch() 的最外層。 */
  const errLog0 = console.error; console.error = () => {};   // 這一段的例外是故意的，不要洗版
  const SECRET = 'test-secret';
  const tok = await signToken(SECRET, { u: 'u1', v: 0, e: Math.floor(Date.now() / 1000) + 600 });
  const bad = { SITE_BASE: 'https://site.test', SESSION_SECRET: SECRET, DB: { prepare() { throw new Error('D1_ERROR: secret detail'); }, batch() { throw new Error('D1_ERROR'); } } };
  const withCookie = (path, o) => new Request('https://w.test' + path, { headers: { Origin: o || 'https://site.test', Cookie: 'sekai_session=' + tok } });
  let r = await worker.fetch(withCookie('/api/me'), bad, null);
  let j = await r.json().catch(() => null);
  ok(r.status === 500 && j && j.error === 'server_error', '/api：JSON 500 而不是往外丟', [r.status, j]);
  ok(r.headers.get('access-control-allow-origin') === 'https://site.test' && r.headers.get('access-control-allow-credentials') === 'true', '帶本站的 CORS 標頭（瀏覽器讀得到錯誤內容）');
  ok(!JSON.stringify(j).includes('secret detail'), '例外訊息不回給前端');
  r = await worker.fetch(withCookie('/api/me', 'https://evil.test'), bad, null);
  ok(r.status === 500 && !r.headers.get('access-control-allow-origin'), '別站的 Origin 不會因為出錯就拿到 Allow-Origin');

  // 公開路由：轉給 DO 時 stub 丟錯
  const noDo = { TRACKER: { idFromName: () => 'x', get: () => ({ fetch: async () => { throw new Error('DO down'); } }) } };
  r = await worker.fetch(new Request('https://w.test/games?uid=1'), noDo, null);
  j = await r.json().catch(() => null);
  ok(r.status === 500 && j && j.error === 'server_error' && r.headers.get('access-control-allow-origin') === '*', '公開路由：JSON 500＋萬用字元 CORS', [r.status, j]);

  // /auth/：handleAuth 丟錯回 HTML
  r = await worker.fetch(withCookie('/auth/discord?link=1'), { ...bad, DISCORD_CLIENT_ID: 'x', DISCORD_CLIENT_SECRET: 'y' }, null);
  const txt = await r.text();
  ok(r.status === 500 && /text\/html/.test(r.headers.get('content-type') || '') && txt.includes('請稍後再試') && !txt.includes('secret detail'), '/auth/ 的 D1 錯誤：HTML 500、不含例外訊息', [r.status, txt.slice(0, 80)]);
  console.error = errLog0;
}

console.log('scheduled()：失敗後往後排');
{
  const realFetch = globalThis.fetch;
  const seen = [];
  const runs = { workflow_runs: [{ id: 1, path: '.github/workflows/ci.yml', name: 'CI', status: 'completed', conclusion: 'success', updated_at: new Date().toISOString(), html_url: 'https://github.test/1' }] };
  globalThis.fetch = async (u) => {
    const s = String((u && u.url) || u); seen.push(s);
    if (s.startsWith('https://api.github.com/')) return new Response(JSON.stringify(runs), { status: 200 });
    return new Response('down', { status: 503 });   // 其餘（主站歌單、YouTube、HiSekai…）全部當掉
  };
  const env = { DB, YOUTUBE_API_KEY: 'k', TRACKER: { idFromName: () => 'x', get: () => ({ fetch: async () => new Response('{}') }) } };
  const tick = async () => { const ps = []; await worker.scheduled({}, env, { waitUntil: p => ps.push(p) }); await Promise.allSettled(ps); };
  const errLog = console.error; console.error = () => {};
  try {
    boom = (sql, args) => args.includes('pipeline:states');   // GitHub 抓到之後、寫狀態時 D1 壞掉
    await tick();
    const yt = await stateGet(DB, 'ytinst:next');
    const left = yt ? +yt.val - Date.now() : null;
    ok(yt && left > 9 * 60e3 && left <= 10 * 60e3 + 1000, '伴奏搜尋拋錯（非額度）：ytinst:next 往後排 10 分鐘', left);
    const pe = await stateGet(DB, 'pipeline:error');
    ok(pe && pe.val && !/D1_ERROR/.test(pe.val), 'checkPipeline 中途拋錯：有寫 pipeline:error（固定文字，不含例外訊息）', pe);
    ok(!(await stateGet(DB, 'pipeline:summary')), 'summary 沒被寫入（確實是中途斷掉）');

    const gh = () => seen.filter(s => s.startsWith('https://api.github.com/')).length;
    const yts = () => seen.filter(s => !s.startsWith('https://api.github.com/')).length;
    const g1 = gh(); seen.length = 0;
    boom = null;
    await tick();
    ok(g1 === 1 && gh() === 0, '下一分鐘不會再打 GitHub（10 分鐘間隔生效）', [g1, gh()]);
    const y2 = (await stateGet(DB, 'ytinst:next')).val;
    ok(y2 === yt.val, '下一分鐘也不會再跑伴奏搜尋', [yt.val, y2, yts()]);
  } finally { console.error = errLog; globalThis.fetch = realFetch; boom = null; }
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
