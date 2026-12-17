/* 練歌房「手動修正歌詞＋自動對齊」（lyrics.js 的 handleLyricsFix）回歸測試。D1 用 node:sqlite。用法：node worker/test/lyricsfix.mjs */
import { DatabaseSync } from 'node:sqlite';
import { handleLyricsFix, handleAsr, parseFixSrc, _resetFixSchema, _resetAsrSchema, _resetLogSchema, _resetYtList, _resetAudioModel } from '../src/lyrics.js';
let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 400))); if (!c) fail++; };
const sq = new DatabaseSync(':memory:');
const norm = a => a.map(v => (v === undefined ? null : v));
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a), first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }), run: async () => { sq.prepare(sql).run(...norm(args)); return {}; } });
const DB = { prepare: sql => mk(sql) };
_resetFixSchema(); _resetAsrSchema(); _resetLogSchema(); _resetYtList(); _resetAudioModel();
const SITE = 'https://project-sekai-center.com', API = 'https://games.project-sekai-center.com';
const env = { DB, SITE_BASE: SITE, GEMINI_API_KEY: 'g', ANTHROPIC_API_KEY: 'a' };
const ADMIN = { id: 'u1', name: '管理員', is_admin: 1 }, MEMBER = { id: 'u2', name: '小明', is_admin: 0, email: 'x@example.com' }, M2 = { id: 'u3', name: '小華', is_admin: 0 };
let geminiReply = null, trSent = [], gemBody = null;
const f = async (u, opt) => { u = String(u);
  if (u.includes('/music/long/')) return new Response(new Uint8Array(60_000));
  if (u.endsWith('/data/karaoke-yt.js')) return new Response('export const YT = {\n30:{"m":["MV30aaaaaaa",120]}\n};\n');
  if (u.includes('/v1beta/models?')) return new Response(JSON.stringify({ models: [{ name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }] }));
  if (u.includes(':generateContent')) { gemBody = JSON.parse(opt.body); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(geminiReply) }] } }] })); }
  if (u === 'https://api.anthropic.com/v1/messages') { const m = JSON.parse(opt.body).messages[0].content; const ls = m.split('\n').slice(1).map(l => l.replace(/^\d+\. /, '')); trSent.push(...ls);
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(ls.map(l => ['譯:' + l, 'ro:' + l])) }] })); }
  throw new Error('unexpected ' + u); };
const call = async (method, path, body, user, o = {}) => {
  const req = new Request(API + path, { method, headers: Object.assign({ 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '1.1.1.1' }, o.origin === null ? {} : { Origin: o.origin || SITE }), body: body == null ? undefined : JSON.stringify(body) });
  const r = await handleLyricsFix(req, env, new URL(req.url), f, async () => user || null);
  let b = null; try { b = await r.json(); } catch (e) {} return { s: r.status, b, h: r.headers };
};
// 原本的 AI 歌詞（v5）＋翻譯
sq.exec(`CREATE TABLE IF NOT EXISTS lyrics_asr (abn TEXT PRIMARY KEY, lines TEXT NOT NULL, map TEXT, model TEXT, ip TEXT, created_at INTEGER NOT NULL)`);
sq.prepare("INSERT INTO lyrics_asr VALUES ('v5:0030_02', ?, ?, 'gemini', 'cron', 1)").run(JSON.stringify([{ t: 1, text: 'セカイはまだ' }, { t: 5, text: 'はじまってすらいない' }, { t: 9, text: 'ゆーあーまいどりーむ' }]),
  JSON.stringify({ 'セカイはまだ': ['世界還沒', 'sekai wa mada'], 'はじまってすらいない': ['甚至還沒開始', 'hajimatte'] }));

ok(parseFixSrc('abn:0030_02').key === 'v5:0030_02' && parseFixSrc('yt:MV30aaaaaaa').key === 'yt5:MV30aaaaaaa' && !parseFixSrc('abn:../x') && !parseFixSrc('yt:short'), '來源格式：遊戲音檔名／YouTube id，其他不收');

// 1. 一般會員只改字（保留時間）→ 送審，不動共用的歌詞；沒改的句子沿用翻譯，只翻新句
let r = await call('POST', '/lyrics/fix', { src: 'abn:0030_02', lines: [{ t: 1, text: 'セカイはまだ' }, { t: 5, text: '始まってすらいない' }, { t: 9, e: 12, text: 'You are my dream' }] }, MEMBER);
ok(r.s === 200 && r.b.pending && !r.b.shared && r.b.lines.length === 3 && r.b.lines[2].e === 12, '會員只改字：回修正後的歌詞、標記送審', r.b);
ok(r.b.map['セカイはまだ'][0] === '世界還沒' && r.b.map['You are my dream'][0] === '譯:You are my dream' && !trSent.includes('セカイはまだ'), '沒改的句子沿用翻譯、只翻新句', { map: r.b.map, trSent });
ok(JSON.parse(sq.prepare("SELECT lines FROM lyrics_asr WHERE abn = 'v5:0030_02'").get().lines)[2].text === 'ゆーあーまいどりーむ', '送審不會改到大家看到的歌詞');
const row = sq.prepare("SELECT user_name, status, user_id FROM lyrics_fix ORDER BY id DESC LIMIT 1").get();
ok(row.status === 'pending' && row.user_name === '小明' && !JSON.stringify(row).includes('example.com'), '待審紀錄：記名字、不存 email', row);
ok(r.h.get('access-control-allow-credentials') === 'true' && r.h.get('access-control-allow-origin') === SITE, '帶登入 cookie 的跨網域請求標頭');

ok((await call('POST', '/lyrics/fix', { src: 'abn:0030_02', lines: [{ t: 1, text: 'a' }, { t: 2, text: 'b' }] }, null)).s === 401, '沒登入不能送（要登入才存帳號、送審）');
let g0 = await call('GET', '/lyrics/fix?src=abn:0030_02', null, MEMBER);
ok(g0.b.login && !g0.b.admin && g0.b.mine && g0.b.mine.lines[2].text === 'You are my dream' && g0.b.mine.status === 'pending' && !g0.b.pending, '會員自己的修正套用在帳號上（換裝置也拿得到），看不到別人的待審', g0.b);
ok((await call('GET', '/lyrics/fix?src=abn:0030_02', null, M2)).b.mine === undefined, '別人的修正不會套到我身上');

// 2. 時間倒退、別的網站、空的都不收
ok((await call('POST', '/lyrics/fix', { src: 'abn:0030_02', lines: [{ t: 5, text: 'a' }, { t: 1, text: 'b' }] }, MEMBER)).b.error === 'bad_times', '只改字時時間倒退不收');
ok((await call('POST', '/lyrics/fix', { src: 'abn:0030_02', lines: [{ t: 1, text: 'a' }, { t: 2, text: 'b' }] }, MEMBER, { origin: 'https://evil.example' })).s === 403, '別的網站送來的不收');
ok((await call('POST', '/lyrics/fix', { src: 'abn:0030_02', lines: ['  '] }, MEMBER)).b.error === 'empty', '沒有內容不收');

// 3. 改字後自動對齊（行數變了）：AI 回的時間照行號排、漏的行補上、倒退的往後推
geminiReply = [{ n: 1, t: 1.2, e: 4 }, { n: 2, t: 5.1, e: 8.5 }, { n: 4, t: 12.3 }, { n: 5, t: 11 }];
r = await call('POST', '/lyrics/fix', { src: 'abn:0030_02', align: true, lines: ['セカイはまだ', '始まってすらいない', 'You are my dream', 'Fight', 'もう一度'] }, MEMBER);
const ts = (r.b.lines || []).map(x => x.t);
ok(r.s === 200 && ts.length === 5 && ts[0] === 1.2 && ts[2] > 5.1 && ts[2] < 12.3 && ts[4] > ts[3], '自動對齊：每行都有時間、漏的平均補上、不會倒退', r.b);
const prompt = gemBody.contents[0].parts[1].text;
ok(gemBody.contents[0].parts[0].inline_data && /照演唱順序排好/.test(prompt) && /5\. もう一度/.test(prompt), '遊戲版：音檔＋編號好的歌詞一起送 AI', prompt.slice(0, 80));
geminiReply = [{ n: 1, t: 3 }];
ok((await call('POST', '/lyrics/fix', { src: 'abn:0030_02', align: true, lines: ['a1', 'a2', 'a3', 'a4'] }, MEMBER)).b.error === 'ai', 'AI 對到的行太少 → 回錯誤，不亂補');

// 4. 完整版（YouTube）對齊：直接讓 AI 讀影片
geminiReply = [{ n: 1, t: 10 }, { n: 2, t: 20 }];
r = await call('POST', '/lyrics/fix', { src: 'yt:MV30aaaaaaa', align: true, lines: ['一行目', '二行目'] }, MEMBER);
ok(r.s === 200 && gemBody.contents[0].parts[0].file_data.file_uri.endsWith('MV30aaaaaaa'), '完整版：YouTube 影片網址交給 AI 讀', r.b);

// 5. 管理員看待審、採用 → 蓋掉共用歌詞
let g = await call('GET', '/lyrics/fix?src=abn:0030_02', null, MEMBER);
ok(g.b && g.b.admin === false && !g.b.pending, '一般人看不到待審清單');
await call('POST', '/lyrics/fix', { src: 'abn:0030_02', lines: [{ t: 1, text: '小華版' }, { t: 2, text: 'b' }] }, M2);
g = await call('GET', '/lyrics/fix?src=abn:0030_02', null, ADMIN);
ok(g.b.admin && g.b.pending.length === 2 && g.b.pending.some(p => p.by === '小明' && p.lines.length === 5) && g.b.pending.some(p => p.by === '小華'), '管理員看得到待審；同一人新送的取代自己舊的那份', g.b);
const pid = g.b.pending.find(p => p.by === '小明').id;
ok((await call('POST', '/lyrics/fix/review', { id: pid, act: 'approve' }, MEMBER)).s === 403, '一般人不能審核');
ok((await call('POST', '/lyrics/fix/review', { id: pid, act: 'approve' }, ADMIN)).b.ok, '管理員採用');
const shared = sq.prepare("SELECT lines, model FROM lyrics_asr WHERE abn = 'v5:0030_02'").get();
ok(JSON.parse(shared.lines).length === 5 && /^manual:u1/.test(shared.model), '採用後大家看到的歌詞換成修正版', shared);
ok(sq.prepare("SELECT prev FROM lyrics_fix WHERE id = ?").get(pid).prev.includes('ゆーあーまいどりーむ'), '舊版本留在紀錄裡');
{ _resetAsrSchema(); const rq = new Request(API + '/lyrics/asr?abn=0030_02', { headers: { Origin: SITE } });
  const a = await (await handleAsr(rq, env, new URL(rq.url), f)).json();
  ok(a.fixBy === '小明' && a.lines.length === 5, '採用後公開，練歌房拿得到修正者名字（顯示感謝）', a); }
const other = (await call('GET', '/lyrics/fix?src=abn:0030_02', null, ADMIN)).b.pending[0];
ok((await call('POST', '/lyrics/fix/review', { id: other.id, act: 'reject' }, ADMIN)).b.ok && !(await call('GET', '/lyrics/fix?src=abn:0030_02', null, ADMIN)).b.pending.length, '捨棄後待審清空');

// 6. 管理員自己改：直接套用
r = await call('POST', '/lyrics/fix', { src: 'abn:0030_02', lines: [{ t: 1, text: 'A' }, { t: 2, text: 'B' }] }, ADMIN);
ok(r.b.shared && !r.b.pending && JSON.parse(sq.prepare("SELECT lines FROM lyrics_asr WHERE abn = 'v5:0030_02'").get().lines)[0].text === 'A', '管理員改的直接給大家用');

// 7. 收回自己的修正 → 回到公開版
ok((await call('POST', '/lyrics/fix/mine', { src: 'abn:0030_02', act: 'revert' }, M2)).b.ok && (await call('GET', '/lyrics/fix?src=abn:0030_02', null, M2)).b.mine === undefined, '會員可以收回自己的修正');

// 8. 手動修正（不叫 AI）不限次數；只有自動對齊每天 20 次
let last = null;
for (let i = 0; i < 25; i++) last = await call('POST', '/lyrics/fix', { src: 'abn:0031_01', lines: [{ t: 1, text: 'x' + i }, { t: 2, text: 'y' }] }, { id: 'u9', name: 'spam', is_admin: 0 });
ok(last.s === 200 && last.b.ok, '手動修正第 25 份也收（不限次數）', last.b);
sq.prepare("UPDATE lyrics_fix SET aligned = 1 WHERE user_id = 'u9'").run();
last = await call('POST', '/lyrics/fix', { src: 'abn:0031_01', align: true, lines: ['a', 'b'] }, { id: 'u9', name: 'spam', is_admin: 0 });
ok(last.s === 429 && last.b.error === 'too_many', '自動對齊（叫 AI）一天超過 20 次 → 429', last.b);
// 9. 長歌：手動修正可以到 400 行
r = await call('POST', '/lyrics/fix', { src: 'abn:0031_02', lines: Array.from({ length: 300 }, (_, i) => ({ t: i, text: 'L' + i })) }, ADMIN);
ok(r.s === 200 && r.b.lines.length === 300, '手動修正 300 行也收', r.b);
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
