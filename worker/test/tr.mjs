/* 「翻譯這段」（tr.js）的回歸測試：驗證、快取、速率限制、只收本站 Origin、AI 失敗。D1 用 node:sqlite 模擬、AI 用假 fetch。
   用法：node worker/test/tr.mjs   任何一項失敗就 exit 1。 */
import { DatabaseSync } from 'node:sqlite';
import { handleTr, checkTr, _resetTr, MAX_TEXTS } from '../src/tr.js';

let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 300))); if (!c) fail++; };
const sq = new DatabaseSync(':memory:');
const norm = a => a.map(v => (v === undefined ? null : v));
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a), first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }), run: async () => { sq.prepare(sql).run(...norm(args)); return {}; } });
const SITE = 'https://project-sekai-center.com';
const env = { DB: { prepare: sql => mk(sql) }, SITE_BASE: SITE, GEMINI_API_KEY: 'g', TR_CAP_IP_HOUR: '3', TR_CAP_DAY: '4' };
_resetTr();

let calls = 0, lastBody = null, mode = 'ok';
const fake = async (u, opt) => {
  calls++; lastBody = JSON.parse(opt.body);
  if (mode === 'down') return new Response('{}', { status: 500 });
  const src = JSON.parse(String(u).includes('anthropic') ? lastBody.messages[0].content : lastBody.contents[0].parts[0].text);
  const arr = src.map(t => (mode === 'short' ? null : 'EN:' + t)).filter(x => x != null);
  if (String(u).includes('anthropic')) return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(arr) }] }), { status: 200 });
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(arr) }] } }] }), { status: 200 });
};
let t0 = Date.UTC(2026, 11, 9, 4);
const post = async (body, o = {}) => {
  const req = new Request('https://games.project-sekai-center.com/tr', { method: o.method || 'POST',
    headers: Object.assign({ 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '1.1.1.1' }, o.origin === null ? {} : { Origin: o.origin || SITE }),
    body: o.method === 'GET' ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
  const r = await handleTr(req, o.env || env, fake, o.now || t0); let b = null; try { b = await r.json(); } catch (e) {} return { s: r.status, b };
};

ok(checkTr({ to: 'fr', texts: ['x'] }).error === 'bad_lang', '只翻英文與日文');
ok(checkTr({ to: 'en', texts: [] }).error === 'bad_texts', '空陣列不收');
ok(checkTr({ to: 'en', texts: Array(MAX_TEXTS + 1).fill('一') }).error === 'bad_texts', '一次最多 ' + MAX_TEXTS + ' 段');
ok(checkTr({ to: 'en', texts: ['一'.repeat(1501)] }).error === 'too_long', '單段太長不收');
ok(checkTr({ to: 'en', texts: ['一'.repeat(1000), '二'.repeat(1000), '三'.repeat(1000), '四'.repeat(1001)] }).error === 'too_long', '合計太長不收');

let r = await post({ to: 'en', texts: ['一歌在屋頂唱歌。', 'Hello', '一歌在屋頂唱歌。'] });
ok(r.s === 200 && r.b.ok && r.b.out[0] === 'EN:一歌在屋頂唱歌。' && r.b.out[1] === 'Hello' && r.b.out[2] === r.b.out[0], '翻譯：沒有中文的原樣回，同一段只送一次', r);
ok(calls === 1 && JSON.parse(lastBody.contents[0].parts[0].text).length === 1, '重複的段落合併成一次 AI 請求', lastBody);
ok(/Japanese|English/.test(lastBody.systemInstruction.parts[0].text), '系統提示有目標語言');
r = await post({ to: 'en', texts: ['一歌在屋頂唱歌。'] });
ok(r.s === 200 && r.b.cached === 1 && calls === 1, '第二次直接讀快取、不叫 AI', r);
r = await post({ to: 'ja', texts: ['一歌在屋頂唱歌。'] });
ok(r.s === 200 && calls === 2, '換語言是另一份快取', r);
ok((await post({ to: 'en', texts: ['x'] }, { origin: 'https://evil.example' })).s === 403, '別的網站送來的不收');
ok((await post({ to: 'en', texts: ['x'] }, { origin: null })).s === 403, '沒有 Origin 不收');
ok((await post({}, { method: 'GET' })).s === 405, 'GET 回 405');
ok((await post('{bad')).s === 400, 'JSON 壞掉回 400');
ok((await post('x'.repeat(30000))).s === 413, '太大回 413');
r = await post({ to: 'en', texts: ['第三段。'] });
ok(r.s === 200, '同一個來源一小時內第 3 次還可以', r);
r = await post({ to: 'en', texts: ['第四段。'] });
ok(r.s === 429 && r.b.error === 'rate_ip', '同一個來源一小時超過 3 次回 429', r);
r = await post({ to: 'en', texts: ['一歌在屋頂唱歌。'] });
ok(r.s === 200 && r.b.cached === 1, '超過限制時快取命中照樣回', r);
r = await post({ to: 'en', texts: ['第四段。'] }, { now: t0 + 3601e3 });
ok(r.s === 200, '一小時後又可以', r);
r = await post({ to: 'en', texts: ['第五段。'] }, { ip: '2.2.2.2', now: t0 + 3602e3 });
ok(r.s === 429 && r.b.error === 'rate_day', '全站每天上限', r);
const row = sq.prepare('SELECT ip FROM text_tr_log LIMIT 1').get();
ok(row && !row.ip.includes('1.1.1.1'), '不存 IP 原文');
sq.exec('DELETE FROM text_tr_log');
mode = 'down';
r = await post({ to: 'en', texts: ['壞掉的段落。'] });
ok(r.s === 502 && r.b.error === 'ai', 'AI 失敗回 502、不寫快取', r);
mode = 'short';
r = await post({ to: 'en', texts: ['長度不對。'] });
ok(r.s === 502, 'AI 回的段數不對回 502', r);
ok(!sq.prepare("SELECT 1 FROM text_tr WHERE out LIKE '%壞掉%' OR out LIKE '%長度%'").get(), '失敗的不進快取');
mode = 'ok';
const envC = Object.assign({}, env, { GEMINI_API_KEY: '', ANTHROPIC_API_KEY: 'a' });
r = await post({ to: 'en', texts: ['用 Claude 翻。'] }, { env: envC, ip: '3.3.3.3' });
ok(r.s === 200 && r.b.out[0] === 'EN:用 Claude 翻。' && lastBody.model, '沒有 Gemini 金鑰就用 Claude', r);
const envN = Object.assign({}, env, { GEMINI_API_KEY: '', ANTHROPIC_API_KEY: '' });
r = await post({ to: 'en', texts: ['沒有金鑰。'] }, { env: envN, ip: '4.4.4.4' });
ok(r.s === 503 && r.b.error === 'no_ai', '兩把金鑰都沒有回 503', r);
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
