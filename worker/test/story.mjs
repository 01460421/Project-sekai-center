/* 劇情閱讀器 AI 翻譯（story.js）的回歸測試。D1 用 node:sqlite 模擬，素材站與 AI 用假 fetch。
   用法：node worker/test/story.mjs   任何一項失敗就 exit 1。 */
import { DatabaseSync } from 'node:sqlite';
import { handleStoryTr, storyTexts, STORY_PATH, _resetStorySchema } from '../src/story.js';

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
_resetStorySchema();

const SITE = 'https://project-sekai-center.com';
const env = { DB, ANTHROPIC_API_KEY: 'test', SITE_BASE: SITE, STORY_CAP_DAY: '3', STORY_CAP_IP: '2' };
const SCRIPT = {
  TalkData: [
    { WindowDisplayName: '類', Body: 'やあ、司くん。\r\n今日も元気だね' },
    { WindowDisplayName: '司', Body: '当然だ！' },
    { WindowDisplayName: '類', Body: 'やあ、司くん。\r\n今日も元気だね' },
    { WindowDisplayName: '', Body: '' },
  ],
  SpecialEffectData: [{ EffectType: 8, StringVal: '類の部屋' }, { EffectType: 7, StringVal: 'bg_a001' }],
};
let aiCalls = 0, prompts = [], srcHits = [];
const fakeFetch = async (u, opt) => {
  u = String(u);
  if (u.startsWith('https://storage.sekai.best/')) { srcHits.push(u); return /missing|jsononly/.test(u) ? new Response('', { status: 404 }) : new Response(JSON.stringify(SCRIPT), { status: 200 }); }
  if (u.startsWith('https://storage.pjsk.moe/')) { srcHits.push(u); return /jsononly.*\.json$/.test(u) ? new Response(JSON.stringify(SCRIPT), { status: 200 }) : new Response('', { status: 404 }); }
  if (u === 'https://api.anthropic.com/v1/messages') {
    aiCalls++; const c = JSON.parse(opt.body).messages[0].content; prompts.push(c);
    const items = (c.match(/^\d+\. .*$/gm) || []).map(l => JSON.parse(l.replace(/^\d+\. /, '')));
    const arr = items.map(t => '中:' + t);
    return new Response(JSON.stringify({ content: [{ type: 'text', text: '```json\n' + JSON.stringify(arr) + '\n```' }] }), { status: 200 });
  }
  throw new Error('unexpected fetch ' + u);
};
const P = 'event_story/event_grotesque_2026/scenario/event_229_01.asset';
const call = async (path, o = {}) => {
  const rq = new Request('https://games.project-sekai-center.com/story/tr?path=' + encodeURIComponent(path), { method: o.method || 'GET', headers: Object.assign({ Origin: SITE, 'cf-connecting-ip': o.ip || '1.1.1.1' }, o.h || {}) });
  const r = await handleStoryTr(rq, o.env || env, new URL(rq.url), o.f || fakeFetch); let b = null; try { b = await r.json(); } catch (e) {} return { s: r.status, b, h: r.headers };
};

/* 1. 路徑檢查：只收閱讀器的六種劇本路徑 */
['event_story/event_grotesque_2026/scenario/event_229_01.asset', 'scenario/unitstory/piapro-story-chapter/vsleo_01_01.asset', 'character/member/res014_no059/014059_emu01.asset',
  'scenario/actionset/group30/areatalk_ev_wonder_28_003.asset', 'scenario/profile/self_ichika.asset', 'scenario/special/connect-live-awakerealpulse-story/story_connect_live_awakerealpulse_01.asset']
  .forEach(p => ok(STORY_PATH.test(p), '合法路徑：' + p.split('/')[0] + '/' + p.split('/')[1]));
['event_story/../secret/scenario/x.asset', 'event_story/a/scenario/x.json', 'music/long/x/x.asset', 'scenario/profile/a/b.asset', 'event_story/a/scenario/x.asset?x=1', 'https://evil/x.asset', 'scenario/actionset/groupx/a.asset']
  .forEach(p => ok(!STORY_PATH.test(p), '不合法路徑擋掉：' + p));

/* 2. 抽文字：去重、\r 拿掉、空台詞不送、字幕類特效也翻、名字去重 */
{ const t = storyTexts(SCRIPT);
  ok(JSON.stringify(t.lines) === JSON.stringify(['やあ、司くん。\n今日も元気だね', '当然だ！', '類の部屋']), '台詞去重＋字幕', t.lines);
  ok(JSON.stringify(t.names) === '["類","司"]', '說話者名字去重', t.names); }

/* 3. 第一次：抓日文劇本 → 名字一次、台詞一批 → 存起來 */
let r = await call(P);
ok(r.s === 200 && r.b.ok && r.b.cached === false, '第一次翻譯成功', r);
ok(aiCalls === 2, '名字一次、台詞一次', aiCalls);
ok(r.b.map['やあ、司くん。\n今日も元気だね'] === '中:やあ、司くん。\n今日も元気だね' && r.b.map['類の部屋'] === '中:類の部屋', '原文對回翻譯（含換行）', r.b.map);
ok(r.b.names['類'] === '中:類' && r.b.names['司'] === '中:司', '名字對照', r.b.names);
ok(/譯名對照/.test(prompts[1]) && /類＝中:類/.test(prompts[1]), '台詞那批附上譯名表', prompts[1]);
ok(srcHits[0] === 'https://storage.sekai.best/sekai-jp-assets/' + P, '劇本從日服素材站抓', srcHits);
ok(r.h.get('access-control-allow-origin') === SITE, '本站來源有 CORS 標頭');

/* 4. 第二次：快取 */
r = await call(P);
ok(r.s === 200 && r.b.cached === true && aiCalls === 2 && r.b.names['司'] === '中:司', '快取命中不再叫 AI', r);
ok(/max-age/.test(r.h.get('cache-control') || ''), '快取命中可以快取');

/* 5. sekai.best 沒有 → pjsk.moe 的 .json */
srcHits = [];
r = await call('scenario/special/x/jsononly_01.asset');
ok(r.s === 200 && srcHits[1] === 'https://storage.pjsk.moe/sekai-jp-assets/scenario/special/x/jsononly_01.json', '換 pjsk.moe 的 .json', srcHits);

/* 6. 擋掉的情況 */
ok((await call('event_story/../x/scenario/a.asset')).s === 400, '路徑有 .. 回 400');
ok((await call('anything')).s === 400, '路徑不合法回 400');
ok((await call(P, { h: { Origin: 'https://evil.example' } })).s === 403, '別的網站來源回 403');
ok((await call('scenario/profile/missing.asset', { ip: '5.5.5.5' })).s === 404, '劇本抓不到回 404');
ok((await call('scenario/profile/nokey.asset', { env: Object.assign({}, env, { ANTHROPIC_API_KEY: '' }) })).s === 503, '沒設 AI 金鑰回 503');

/* 7. 上限：同 IP 每天 2 份（1.1.1.1 已用 2 份），全站每天 3 份 */
r = await call('scenario/profile/a.asset'); ok(r.s === 429 && r.b.error === 'cap_ip', '同 IP 第 3 份被擋', r);
r = await call('scenario/profile/b.asset', { ip: '2.2.2.2' }); ok(r.s === 200, '換個 IP 還能翻（全站第 3 份）', r);
r = await call('scenario/profile/c.asset', { ip: '3.3.3.3' }); ok(r.s === 429 && r.b.error === 'cap_day', '全站滿 3 份後誰都被擋', r);
r = await call(P, { ip: '3.3.3.3' }); ok(r.s === 200 && r.b.cached, '額度用完時快取照樣能讀', r);
{ const envU = Object.assign({}, env, { STORY_CAP_DAY: '0', STORY_CAP_IP: '0' });
  r = await call('scenario/profile/c.asset', { ip: '3.3.3.3', env: envU }); ok(r.s === 200, '上限設 0：不限次數', r);
  const lg = sq.prepare("SELECT ok FROM lyrics_ai_log WHERE kind = 'story' AND src = 'scenario/profile/c.asset'").get();
  ok(lg && lg.ok === 1, '記進 AI 紀錄', lg); }

/* 8. 長劇本分批：200 句 → 名字 1 次＋台詞 3 批（80／80／40），全部對回 */
{ const big = { TalkData: Array.from({ length: 200 }, (_, i) => ({ WindowDisplayName: 'A', Body: '台詞' + i })) };
  const bf = async (u, opt) => String(u).startsWith('https://storage.sekai.best/') ? new Response(JSON.stringify(big), { status: 200 }) : fakeFetch(u, opt);
  const n0 = aiCalls;
  r = await call('scenario/profile/big.asset', { ip: '9.9.9.9', env: Object.assign({}, env, { STORY_CAP_DAY: '99' }), f: bf });
  ok(r.s === 200 && aiCalls - n0 === 4 && Object.keys(r.b.map).length === 200 && r.b.map['台詞199'] === '中:台詞199', '分批翻譯、全部對回', { s: r.s, n: aiCalls - n0, k: r.b && Object.keys(r.b.map || {}).length }); }

/* 9. AI 回的行數不對：不存、回 502 */
{ const bad = async (u, opt) => String(u).includes('anthropic') ? new Response(JSON.stringify({ content: [{ type: 'text', text: '["只有一行"]' }] }), { status: 200 }) : fakeFetch(u, opt);
  r = await call('scenario/profile/bad.asset', { ip: '8.8.8.8', env: Object.assign({}, env, { STORY_CAP_DAY: '99' }), f: bad });
  ok(r.s === 502 && /ai_len/.test(r.b.detail), 'AI 行數不對回 502', r.b);
  const row = sq.prepare("SELECT path FROM story_tr WHERE path = 'scenario/profile/bad.asset'").get();
  ok(!row, '失敗的不存進快取');
  /* 10. 失敗的 AI 呼叫也算次數（8.8.8.8 上面已經失敗 1 次，上限 2）：再失敗一次就被擋，不能靠一直失敗無限叫 AI */
  const envC = Object.assign({}, env, { STORY_CAP_DAY: '99' });
  r = await call('scenario/profile/bad2.asset', { ip: '8.8.8.8', env: envC, f: bad }); ok(r.s === 502, '同 IP 第 2 次失敗還會叫 AI', r);
  const n0 = aiCalls;
  r = await call('scenario/profile/good.asset', { ip: '8.8.8.8', env: envC }); ok(r.s === 429 && r.b.error === 'cap_ip' && aiCalls === n0, '失敗 2 次後同 IP 被擋（失敗也算次數）', r); }

/* 11. IP 雜湊加鹽（SESSION_SECRET）；換版當天已經存的舊雜湊（沒加鹽）照樣算進每日上限 */
{ const hx = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
  const envS = Object.assign({}, env, { STORY_CAP_DAY: '99', SESSION_SECRET: 'salt' });
  r = await call('scenario/profile/salt1.asset', { ip: '7.7.7.7', env: envS });
  const row = sq.prepare("SELECT ip FROM story_tr WHERE path = 'scenario/profile/salt1.asset'").get();
  ok(r.s === 200 && row && row.ip === await hx('story:salt:7.7.7.7') && row.ip !== await hx('story:7.7.7.7'), '新的一筆存加鹽的 IP 雜湊', row);
  sq.prepare("INSERT INTO story_tr (path, map, names, model, ip, created_at) VALUES ('scenario/profile/old1.asset', '{}', '{}', 'm', ?, ?)").run(await hx('story:7.7.7.7'), Date.now());
  r = await call('scenario/profile/salt2.asset', { ip: '7.7.7.7', env: envS }); ok(r.s === 429 && r.b.error === 'cap_ip', '舊雜湊的列＋新雜湊的列合起來算（1＋1 ≥ 2）', r); }

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
