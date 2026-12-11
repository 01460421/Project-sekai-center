/* 首頁問卷（survey.js）的回歸測試。D1 用 node:sqlite 模擬。用法：node worker/test/survey.mjs */
import { DatabaseSync } from 'node:sqlite';
import { handleSurvey, surveyReport, cleanAnswers, _resetSurvey } from '../src/survey.js';
let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 300))); if (!c) fail++; };
const sq = new DatabaseSync(':memory:');
const norm = a => a.map(v => (v === undefined ? null : v));
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a), first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }), run: async () => { sq.prepare(sql).run(...norm(args)); return {}; } });
const env = { DB: { prepare: sql => mk(sql) }, SITE_BASE: 'https://project-sekai-center.com' };
_resetSurvey();
const SITE = 'https://project-sekai-center.com';
const post = async (body, o = {}) => {
  const req = new Request('https://games.project-sekai-center.com/survey', { method: o.method || 'POST', headers: Object.assign({ 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '1.1.1.1' }, o.origin === null ? {} : { Origin: o.origin || SITE }), body: o.method === 'GET' ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
  const r = await handleSurvey(req, env); let b = null; try { b = await r.json(); } catch (e) {} return { s: r.status, b };
};

ok(JSON.stringify(cleanAnswers({ theme: 1, srv: 0, BAD: 1, x: 1, ok2: 2, longnamelongname99: 1 })) === '{"theme":1,"srv":0}', '題目代號與答案都要合格，不合格的整題丟掉', cleanAnswers({ theme: 1, srv: 0, BAD: 1, x: 1, ok2: 2 }));
let r = await post({ v: 1, a: { theme: 1, srv: 0, find: 1 }, note: '  很好用\u0001  ', dev: 'm' });
ok(r.s === 200 && r.b.ok, '收一份', r);
ok((await post({ v: 1, a: { theme: 1 } }, { origin: 'https://evil.example' })).s === 403, '別的網站送來的不收');
ok((await post({ v: 1, a: { theme: 1 } }, { origin: null })).s === 403, '沒有 Origin（非瀏覽器）不收');
ok((await post({ v: 1, a: { BAD: 3 } })).s === 400, '沒有任何合格答案回 400');
ok((await post('{bad json')).s === 400, 'JSON 壞掉回 400');
ok((await post('x'.repeat(9000))).s === 413, '太大回 413');
await post({ v: 1, a: { theme: 0, srv: 0 }, dev: 'd' }); await post({ v: 1, a: { theme: 0 } });
r = await post({ v: 1, a: { theme: 0 } }); ok(r.s === 429, '同一個來源每天最多 3 份', r);
r = await post({ v: 1, a: { theme: 0, srv: 1 }, note: 'x'.repeat(500) }, { ip: '2.2.2.2' }); ok(r.s === 200, '換來源可以再送', r);
const row = sq.prepare('SELECT note, ip FROM survey_resp ORDER BY id LIMIT 1').get();
ok(row.note === '很好用' && row.ip && !row.ip.includes('1.1.1.1'), '留言去掉控制字元與空白；不存 IP 原文', row);
ok(sq.prepare('SELECT length(note) AS n FROM survey_resp ORDER BY id DESC LIMIT 1').get().n === 300, '留言最多 300 字');
const rep = await surveyReport(env);
const theme = rep.q.find(x => x[0] === 'theme'), srv = rep.q.find(x => x[0] === 'srv');
ok(rep.n === 4 && theme[1] === 3 && theme[2] === 1 && srv[1] === 2 && srv[2] === 1 && rep.dev.m === 1 && rep.dev.d === 1, '後台統計：每題兩個選項的票數、裝置', rep);
ok(rep.notes.length === 2 && rep.notes.some(n => n.note === '很好用'), '後台看得到留言', rep.notes);
/* 題目代號 constructor 合格：統計表不能讀到繼承來的函式 */
r = await post({ v: 1.7, a: { constructor: 1 }, note: { x: 1 } }, { ip: '6.6.6.6' });
const rep2 = await surveyReport(env), cq = rep2.q.find(x => x[0] === 'constructor');
ok(r.s === 200 && cq && cq[1] === 0 && cq[2] === 1 && Object[1] === undefined, '題目代號叫 constructor 也照樣計票，不污染 Object', rep2.q);
const lastRow = sq.prepare('SELECT ver, note FROM survey_resp ORDER BY id DESC LIMIT 1').get();
ok(lastRow.ver === 1 && lastRow.note === null, '版本取整；留言不是字串當沒寫', lastRow);
{ /* D1 壞掉：回帶 CORS 的 JSON 500，不是丟例外 */
  const bad = { DB: { prepare: () => { throw new Error('D1 down'); } }, SITE_BASE: SITE };
  _resetSurvey();
  const q = new Request('https://games.project-sekai-center.com/survey', { method: 'POST', headers: { Origin: SITE }, body: JSON.stringify({ a: { theme: 1 } }) });
  const x = await handleSurvey(q, bad);
  ok(x.status === 500 && x.headers.get('access-control-allow-origin') === SITE && (await x.json()).error === 'server_error', 'D1 出錯回 500 JSON（帶 CORS）');
  _resetSurvey();
}
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
