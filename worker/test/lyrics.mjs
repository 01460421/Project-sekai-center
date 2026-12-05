/* 練歌房歌詞翻譯（lyrics.js）的回歸測試。D1 用 node:sqlite 模擬，LRCLIB 與 AI 用假 fetch。
   用法：node worker/test/lyrics.mjs   任何一項失敗就 exit 1。 */
import { DatabaseSync } from 'node:sqlite';
import { handleLyrics, handleAsr, handleAlign, handleAsrList, lyricLines, pickAudioModel, mp3Duration, mp3Chunks, timeWindows, _resetYtList, _resetLyricsSchema, _resetAsrSchema, _resetAlignSchema, _resetAudioModel } from '../src/lyrics.js';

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
_resetLyricsSchema();

const SITE = 'https://project-sekai-center.com';
const env = { DB, ANTHROPIC_API_KEY: 'test', SITE_BASE: SITE, LYRICS_CAP_DAY: '3', LYRICS_CAP_IP: '2' };
const REC = { id: 101, syncedLyrics: '[00:01.00]セカイはまだ\n[00:03.50]始まってすらいない\n[00:05.00]\n[00:06.00]セカイはまだ\n[00:08.00]Hello world' };
let aiCalls = 0, lastPrompt = '';
const fakeFetch = async (u, opt) => {
  u = String(u);
  if (u.startsWith('https://lrclib.net/api/get/')) {
    const id = u.split('/').pop();
    if (id === '404') return new Response('{}', { status: 404 });
    if (id === '999') return new Response(JSON.stringify({ id: 999, plainLyrics: '' }), { status: 200 });
    return new Response(JSON.stringify(Object.assign({}, REC, { id: +id })), { status: 200 });
  }
  if (u === 'https://api.anthropic.com/v1/messages') {
    aiCalls++; lastPrompt = JSON.parse(opt.body).messages[0].content;
    const n = (lastPrompt.match(/^\d+\. /gm) || []).length;
    const arr = Array.from({ length: n }, (_, i) => ['譯' + (i + 1), 'ro' + (i + 1)]);
    return new Response(JSON.stringify({ content: [{ type: 'text', text: '```json\n' + JSON.stringify(arr) + '\n```' }] }), { status: 200 });
  }
  throw new Error('unexpected fetch ' + u);
};
const req = (id, o = {}) => new Request('https://games.project-sekai-center.com/lyrics/tr?id=' + id,
  { method: o.method || 'GET', headers: Object.assign({ Origin: SITE, 'cf-connecting-ip': o.ip || '1.1.1.1' }, o.h || {}) });
const call = async (id, o) => { const rq = req(id, o); const r = await handleLyrics(rq, o && o.env || env, new URL(rq.url), fakeFetch); let b = null; try { b = await r.json(); } catch (e) {} return { s: r.status, b, h: r.headers }; };

/* 1. 切行規則 */
ok(JSON.stringify(lyricLines(REC)) === JSON.stringify(['セカイはまだ', '始まってすらいない', '', 'セカイはまだ', 'Hello world']), 'LRC 時間標記拿掉、空行保留', lyricLines(REC));
ok(JSON.stringify(lyricLines({ plainLyrics: 'a\r\nb' })) === '["a","b"]', '沒有同步歌詞時用純文字');

/* 2. 第一次：抓 LRCLIB → AI 翻譯（重複的行只送一次）→ 存起來 */
let r = await call(101);
ok(r.s === 200 && r.b.ok && r.b.cached === false, '第一次翻譯成功', r);
ok(aiCalls === 1 && (lastPrompt.match(/^\d+\. /gm) || []).length === 3, '重複行與空行不送給 AI（3 行）', lastPrompt);
ok(r.b.map['セカイはまだ'][0] === '譯1' && r.b.map['Hello world'][1] === 'ro3', '用原文那一行對回翻譯與拼音', r.b.map);
ok(r.h.get('access-control-allow-origin') === SITE, '本站來源有 CORS 標頭');

/* 3. 第二次：直接用快取，不再叫 AI、可被 CDN 快取 */
r = await call(101);
ok(r.s === 200 && r.b.cached === true && aiCalls === 1, '快取命中不再叫 AI', r);
ok(/max-age/.test(r.h.get('cache-control') || ''), '快取命中可以快取');

/* 4. 擋掉的情況 */
ok((await call('abc')).s === 400, 'id 不是數字回 400');
ok((await call(101, { h: { Origin: 'https://evil.example' } })).s === 403, '別的網站來源回 403');
ok((await call(404)).s === 404, 'LRCLIB 沒有這份歌詞回 404');
ok((await call(999)).s === 422, '歌詞是空的回 422');
ok((await call(102, { env: Object.assign({}, env, { ANTHROPIC_API_KEY: '' }) })).s === 503, '沒設 AI 金鑰回 503');

/* 5. 上限：同一個 IP 每天 2 份（101 已用 1 份），全站每天 3 份 */
r = await call(102); ok(r.s === 200, '同 IP 第 2 份還可以', r);
r = await call(103); ok(r.s === 429 && r.b.error === 'cap_ip', '同 IP 第 3 份被擋', r);
r = await call(104, { ip: '2.2.2.2' }); ok(r.s === 200, '換個 IP 還能翻（全站第 3 份）', r);
r = await call(105, { ip: '4.4.4.4' }); ok(r.s === 429 && r.b.error === 'cap_day', '全站滿 3 份後誰都被擋', r);
r = await call(101, { ip: '3.3.3.3' }); ok(r.s === 200 && r.b.cached, '額度用完時快取照樣能讀', r);
{ const envU = Object.assign({}, env); delete envU.LYRICS_CAP_DAY; delete envU.LYRICS_CAP_IP;
  r = await call(105, { ip: '4.4.4.4', env: envU }); ok(r.s === 200, '沒設上限（預設）：一般用戶不限次數翻譯', r);
  const lg = sq.prepare("SELECT ok FROM lyrics_ai_log WHERE kind = 'tr' AND src = '105'").get();
  ok(lg && lg.ok === 1, '翻譯也記進 AI 歌詞紀錄', lg); }

/* 6. AI 回的行數不對：不存、回 502 */
_resetLyricsSchema();
const env2 = Object.assign({}, env, { LYRICS_CAP_DAY: '99', LYRICS_CAP_IP: '99' });
const badFetch = async (u, opt) => String(u).includes('anthropic')
  ? new Response(JSON.stringify({ content: [{ type: 'text', text: '[["只有一行","x"]]' }] }), { status: 200 })
  : fakeFetch(u, opt);
{ const rq = req(201); const res = await handleLyrics(rq, env2, new URL(rq.url), badFetch); const b = await res.json();
  ok(res.status === 502 && /ai_len/.test(b.detail), 'AI 行數不對回 502', b);
  const row = await DB.prepare('SELECT id FROM lyrics_tr WHERE id = ?').bind(201).first();
  ok(!row, '失敗的不存進快取'); }

/* 7. 沒有歌詞的歌：AI 聽遊戲版音檔辨識（sekai.best 404 → 換鏡像；依時間排序、空白與不合理的秒數丟掉；連同翻譯一起存；第二次走快取） */
_resetAsrSchema();
let gCalls = 0, gBody = null, gModel = '';
_resetAudioModel();
const asrFetch = async (u, opt) => {
  u = String(u);
  if (u.startsWith('https://storage.sekai.best/')) return new Response('', { status: 404 });
  if (u.startsWith('https://storage.pjsk.moe/')) return new Response(new Uint8Array(60_000), { status: 200 });
  if (u.includes('/v1beta/models?')) return new Response(JSON.stringify({ models: ['gemini-2.5-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-preview-0901', 'gemini-3.5-pro', 'gemini-3.5-flash-image'].map(n => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) }), { status: 200 });
  if (u.includes('generativelanguage.googleapis.com')) {
    gCalls++; gBody = JSON.parse(opt.body); gModel = u.split('/models/')[1].split(':')[0];
    const txt = JSON.stringify([{ t: 30.5, text: 'Hello world' }, { t: 2.25, text: 'セカイはまだ' }, { t: 6, text: '始まってすらいない' }, { t: 40, text: 'セカイはまだ' }, { t: -1, text: 'x' }, { t: 9, text: '  ' }]);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: txt }] } }] }), { status: 200 });
  }
  return fakeFetch(u, opt);
};
const envA = Object.assign({}, env, { GEMINI_API_KEY: 'g', LYRICS_CAP_DAY: '99', LYRICS_CAP_IP: '99', LYRICS_ASR_CAP_DAY: '5', LYRICS_ASR_CAP_IP: '5' });
const callA = async (q, o = {}) => { const rq = new Request('https://games.project-sekai-center.com/lyrics/asr?' + q, { headers: { Origin: SITE, 'cf-connecting-ip': '9.9.9.9' } });
  const r = await handleAsr(rq, o.env || envA, new URL(rq.url), o.f || asrFetch); let b = null; try { b = await r.json(); } catch (e) {} return { s: r.status, b }; };
r = await callA('abn=0018_01');
ok(r.s === 200 && r.b.cached === false, '辨識成功', r);
ok(r.b.lines.map(l => l.t).join() === '2.25,6,30.5,40' && r.b.lines[0].text === 'セカイはまだ', '依時間排序、空白與負秒數丟掉、重複的句子保留', r.b.lines);
ok(r.b.map && r.b.map['Hello world'], '辨識完順便翻譯＋拼音', r.b.map);
ok(gModel === 'gemini-3.5-flash', '模型自動挑：flash 優先、最新版，不挑 lite／image／preview', gModel);
ok(gBody && gBody.contents[0].parts[0].inline_data.mime_type === 'audio/mpeg' && gBody.contents[0].parts[0].inline_data.data.length > 1000, '音檔有送給 Gemini（sekai.best 404 時換鏡像）');
r = await callA('abn=0018_01'); ok(r.s === 200 && r.b.cached && gCalls === 1, '第二次走快取', r);
ok((await callA('abn=../x')).s === 400, '音檔名不合法回 400');
ok((await callA('abn=0019_01', { env: Object.assign({}, envA, { GEMINI_API_KEY: '' }) })).s === 503, '沒設 Gemini 金鑰回 503');
{ const tooFew = async (u, opt) => String(u).includes('generativelanguage') ? new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '[{"t":1,"text":"a"}]' }] } }] }), { status: 200 }) : asrFetch(u, opt);
  r = await callA('abn=0020_01', { f: tooFew }); ok(r.s === 502 && /too_few/.test(r.b.detail), '辨識到的句子太少就不存', r); }
{ const noAudio = async (u, opt) => /storage\./.test(String(u)) ? new Response('', { status: 404 }) : asrFetch(u, opt);
  r = await callA('abn=0021_01', { f: noAudio }); ok(r.s === 404 && r.b.error === 'no_audio', '音檔都抓不到回 404', r); }

/* 8. 自動對齊：LRCLIB 完整版歌詞＋遊戲版音檔 → 遊戲版實際唱的行與秒數；行號對回原文、依時間排序、不存在的行號丟掉；第二次走快取 */
_resetAlignSchema();
let aCalls = 0, aPrompt = '';
const alFetch = async (u, opt) => {
  if (String(u).includes('generativelanguage.googleapis.com') && !String(u).includes('/models?')) {
    aCalls++; aPrompt = JSON.parse(opt.body).contents[0].parts[1].text;
    const txt = JSON.stringify([{ n: 4, t: 30.5 }, { n: 1, t: 2.25 }, { n: 2, t: 6 }, { n: 1, t: 40 }, { n: 99, t: 5 }]);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: txt }] } }] }), { status: 200 });
  }
  return asrFetch(u, opt);
};
const callL = async (q, o = {}) => { const rq = new Request('https://games.project-sekai-center.com/lyrics/align?' + q, { headers: { Origin: SITE, 'cf-connecting-ip': '8.8.8.8' } });
  const r = await handleAlign(rq, o.env || envA, new URL(rq.url), o.f || alFetch); let b = null; try { b = await r.json(); } catch (e) {} return { s: r.status, b }; };
r = await callL('id=101&abn=0018_01');
ok(r.s === 200 && r.b.cached === false, '對齊成功', r);
ok(r.b.lines.map(l => l.t).join() === '2.25,6,30.5,40' && r.b.lines[0].text === 'セカイはまだ' && r.b.lines[2].text === 'Hello world' && r.b.lines[3].text === 'セカイはまだ', '依時間排序、行號對回原文、唱兩次的保留、不存在的行號丟掉', r.b.lines);
ok(/^1\. セカイはまだ$/m.test(aPrompt) && /^4\. Hello world$/m.test(aPrompt), '送出去的歌詞有編號（空行不編號）', aPrompt.slice(-120));
r = await callL('id=101&abn=0018_01'); ok(r.s === 200 && r.b.cached && aCalls === 1, '第二次走快取', r);
ok((await callL('id=abc&abn=0018_01')).s === 400 && (await callL('id=101&abn=../x')).s === 400, '參數不合法回 400');
ok((await callL('id=102&abn=0018_01', { env: Object.assign({}, envA, { GEMINI_API_KEY: '' }) })).s === 503, '沒設 Gemini 金鑰回 503');

/* 9. 模型下架（404）就重新查一次可用的模型再試；有設 AI_ASR_MODEL 就照用 */
{ _resetAudioModel(); let tries = [], listed = 0;
  const f404 = async (u, opt) => { u = String(u);
    if (u.includes('/v1beta/models?')) { listed++; return new Response(JSON.stringify({ models: [{ name: 'models/' + (listed === 1 ? 'gemini-9-flash' : 'gemini-8-flash'), supportedGenerationMethods: ['generateContent'] }] }), { status: 200 }); }
    if (u.includes(':generateContent')) { const m = u.split('/models/')[1].split(':')[0]; tries.push(m);
      if (m === 'gemini-9-flash') return new Response('{"error":{"code":404}}', { status: 404 });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '[{"t":1,"text":"a"},{"t":2,"text":"b"},{"t":3,"text":"c"},{"t":4,"text":"d"}]' }] } }] }), { status: 200 }); }
    return asrFetch(u, opt); };
  r = await callA('abn=0030_01', { f: f404 });
  ok(r.s === 200 && tries.join() === 'gemini-9-flash,gemini-8-flash', '模型 404 → 重新挑模型再試一次', { s: r.s, tries });
  ok(await pickAudioModel({ AI_ASR_MODEL: 'x-model', GEMINI_API_KEY: 'g' }) === 'x-model', '有設 AI_ASR_MODEL 就照用'); }

/* 10. 分段辨識：合成 70 秒的 MP3（128kbps／44.1kHz 空白音框）→ 切成 3 段（0–36、28–64、56–70）；
   每段回「相對片段開頭」的秒數 → 換成絕對秒數、每段只收自己擁有的區間、接縫重複的同一句去掉 */
{ const FR = 417, n = Math.ceil(70 * 44100 / 1152), mp3 = new Uint8Array(FR * n);
  for (let i = 0; i < n; i++) { mp3[i * FR] = 0xff; mp3[i * FR + 1] = 0xfb; mp3[i * FR + 2] = 0x90; mp3[i * FR + 3] = 0x64; }
  ok(Math.abs(mp3Duration(mp3.buffer) - 70) < 0.2, 'MP3 長度解析（CBR）', mp3Duration(mp3.buffer));
  const ch = mp3Chunks(mp3.buffer);
  ok(ch.length === 3 && Math.round(ch[1].start) === 28 && Math.round(ch[2].start) === 56, '切成 3 段、每 28 秒一段', ch.map(c => [c.start, c.end]));
  _resetAsrSchema(); _resetAudioModel();
  let calls = 0;
  const fch = async (u, opt) => { u = String(u);
    if (u.includes('/v1beta/models?')) return new Response(JSON.stringify({ models: [{ name: 'models/gemini-9-pro', supportedGenerationMethods: ['generateContent'] }] }), { status: 200 });
    if (u.includes(':generateContent')) { calls++;
      const txt = JSON.parse(opt.body).contents[0].parts[1].text, st = +txt.match(/從第 ([\d.]+) 秒/)[1];
      // 每段都回同一組相對秒數：2 秒、27.5 秒（接近擁有區間的尾巴）、30 秒（落在下一段擁有的區間，應丟掉）
      const rel = st < 1 ? [[2, 'A'], [27.5, 'B'], [30, 'X0']] : st < 40 ? [[0.2, 'B'], [5, 'C'], [30, 'X1']] : [[1, 'D'], [10, 'E']];
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(rel.map(([t, text]) => ({ t, text }))) }] } }] }), { status: 200 }); }
    if (u.startsWith('https://storage.sekai.best/')) return new Response(mp3, { status: 200 });
    return asrFetch(u, opt); };
  r = await callA('abn=0040_01', { f: fch });
  ok(r.s === 200 && calls === 3, '三段同時問', { s: r.s, calls, b: r.b });
  ok(r.b.lines.map(l => (Math.round(l.t * 10) / 10) + l.text).join() === '2A,27.5B,33C,57D,66E', '絕對秒數＋各段擁有區間＋接縫重複去掉', r.b.lines); }

/* 11. 完整版（YouTube）辨識：只收站上清單裡的影片；照清單長度切區段送 video_metadata；
   有一段回「從影片開頭算」的秒數也能換對；限流 429 會退避重試；一段失敗、其他成功仍採用 */
{ _resetAsrSchema(); _resetAudioModel(); _resetYtList();
  ok(timeWindows(100).map(w => w.start + '-' + w.end).join() === '0-36,28-64,56-92,84-100', '時間區段切法');
  let calls = 0, saw429 = false; const offs = [];
  const fy = async (u, opt) => { u = String(u);
    if (u.endsWith('/data/karaoke-yt.js')) return new Response('export const YT = {\n18:{"m":["XogSflwXgpw",100]}\n};\n', { status: 200 });
    if (u.includes('/v1beta/models?')) return new Response(JSON.stringify({ models: [{ name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }] }), { status: 200 });
    if (u.includes(':generateContent')) { calls++;
      const part = JSON.parse(opt.body).contents[0].parts[0], st = parseInt(part.video_metadata.start_offset);
      offs.push(part.file_data.file_uri.slice(-11) + '@' + part.video_metadata.start_offset + '-' + part.video_metadata.end_offset);
      if (st === 28 && !saw429) { saw429 = true; return new Response('{}', { status: 429 }); }        // 第一次被限流
      if (st === 84) return new Response('{}', { status: 400 });                                    // 最後一段一直失敗
      const rel = st === 56 ? [{ t: 60, text: 'ABS' }] : [{ t: 3, text: 'S' + st }];              // 56 那段回絕對秒數
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(rel) }] } }] }), { status: 200 }); }
    return asrFetch(u, opt); };
  const envY = Object.assign({}, envA, { LYRICS_ASR_CAP_DAY: '99', LYRICS_ASR_CAP_IP: '99' });
  const callY = async (q) => { const rq = new Request('https://games.project-sekai-center.com/lyrics/asr?' + q, { headers: { Origin: SITE, 'cf-connecting-ip': '7.7.7.7' } });
    const res = await handleAsr(rq, envY, new URL(rq.url), fy); return { s: res.status, b: await res.json() }; };
  ok((await callY('yt=AAAAAAAAAAA')).s === 404, '不在清單的影片回 404');
  ok((await callY('yt=bad')).s === 400, '影片 id 格式不對回 400');
  // 一段 400 失敗 → 3/4 成功（≥ 6 成）照樣採用；但結果太少（< 4 句）會被擋，所以先看 transcribe 結果：
  r = await callY('yt=XogSflwXgpw');
  ok(saw429 && offs.some(o => o === 'XogSflwXgpw@0s-36s') && offs.some(o => o === 'XogSflwXgpw@84s-100s'), '照清單長度切區段送 video_metadata、429 有重試', offs);
  ok(r.s === 502 && /too_few_3/.test(r.b.detail), '少一段仍合併（3 句），句數太少才擋', r.b); }

/* 12. 每次叫 AI 都有紀錄（成功、失敗都記），預設不限次數 */
{ const rows = sq.prepare('SELECT kind, ok, src FROM lyrics_ai_log').all();
  ok(rows.some(x => x.kind === 'asr' && x.ok === 1) && rows.some(x => x.kind === 'asr-yt' && x.ok === 0) && rows.some(x => x.kind === 'align' && x.ok === 1), 'AI 紀錄有寫進去（辨識／完整版／對齊）', rows.slice(0, 8));
  _resetAsrSchema(); let n = 0;
  const many = async (u, opt) => String(u).includes(':generateContent') ? (n++, new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '[{"t":1,"text":"a"},{"t":2,"text":"b"},{"t":3,"text":"c"},{"t":4,"text":"d"}]' }] } }] }), { status: 200 })) : asrFetch(u, opt);
  const envU = Object.assign({}, env, { GEMINI_API_KEY: 'g' });   // 沒設上限
  let all200 = true;
  for (let i = 0; i < 6; i++) { const rq = new Request('https://games.project-sekai-center.com/lyrics/asr?abn=0050_0' + i, { headers: { Origin: SITE, 'cf-connecting-ip': '6.6.6.6' } });
    if ((await handleAsr(rq, envU, new URL(rq.url), many)).status !== 200) all200 = false; }
  ok(all200, '沒設上限時同一個 IP 連續辨識 6 首都可以'); }

/* 14. 已辨識清單：只回鍵（音檔名／影片 id），不含歌詞 */
{ const rq = new Request('https://games.project-sekai-center.com/lyrics/asr-list', { headers: { Origin: SITE } });
  const res = await handleAsrList(rq, env); const b = await res.json();
  ok(res.status === 200 && b.abn.includes('0018_01') && Array.isArray(b.yt) && !JSON.stringify(b).includes('セカイ'), '已辨識清單：有辨識過的音檔名、不含歌詞內容', b);
  ok(res.headers.get('access-control-allow-origin') === SITE && /max-age=300/.test(res.headers.get('cache-control') || ''), '已辨識清單：本站可讀、快取 5 分鐘'); }

/* 13. 模型挑選：辨識只用 flash（不用 pro，2.5-pro 已不開放給新金鑰）；問不到清單時退回 flash，不沿用助手的 AI_GEMINI_MODEL */
{ const { rankGeminiModels } = await import('../src/gemini.js');
  const list = names => async u => String(u).includes('/v1beta/models?') ? new Response(JSON.stringify({ models: names.map(n => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) }), { status: 200 }) : new Response('', { status: 500 });
  _resetAudioModel();
  ok(await pickAudioModel({ GEMINI_API_KEY: 'g', AI_GEMINI_MODEL: 'gemini-2.5-pro' }, list(['gemini-2.5-pro', 'gemini-9.5-pro', 'gemini-3.8-flash']), true) === 'gemini-3.8-flash', '辨識只挑 flash，不挑 pro');
  _resetAudioModel();
  const down = async () => { throw new Error('net'); };
  ok(await pickAudioModel({ GEMINI_API_KEY: 'g', AI_GEMINI_MODEL: 'gemini-2.5-pro' }, down, true) === 'gemini-3.8-flash', '問不到模型清單時退回 flash，不用 AI_GEMINI_MODEL 的 2.5-pro');
  ok(!rankGeminiModels(['gemini-2.5-pro', 'gemini-3.8-flash']).includes('gemini-2.5-pro'), '助手自動挑模型也跳過 2.5-pro'); }

/* 15. 英文照日式英文的發音還原（ENG_RULE）；升到 v5 後舊的 v4 結果先頂著用；重做時沿用舊翻譯、只翻新句子 */
{ _resetAsrSchema();
  const sq2 = sq;
  sq2.prepare("INSERT OR REPLACE INTO lyrics_asr (abn, lines, map, model, ip, created_at) VALUES ('v4:0077_01', ?, ?, 'old', 'x', 1)").run(JSON.stringify([{ t: 1, text: '舊的歌詞' }]), JSON.stringify({ '舊的歌詞': ['舊翻譯', 'furui'] }));
  let gem = 0;
  const g0 = async (u, opt) => String(u).includes(':generateContent') ? (gem++, new Response('{}', { status: 500 })) : asrFetch(u, opt);
  const rq = new Request('https://games.project-sekai-center.com/lyrics/asr?abn=0077_01', { headers: { Origin: SITE, 'cf-connecting-ip': '7.7.7.7' } });
  const r = await (await handleAsr(rq, Object.assign({}, envA, { LYRICS_ASR_CAP_DAY: '99', LYRICS_ASR_CAP_IP: '99' }), new URL(rq.url), g0)).json();
  ok(r.ok && r.cached && r.lines[0].text === '舊的歌詞' && gem === 0, 'v5 還沒做好時先回 v4 的結果、不叫 AI', r);
  // 重做：送給 Gemini 的提示詞要有日式英文規則；同一句沿用 v4 的翻譯，只把新句子送去翻
  sq2.prepare("INSERT OR REPLACE INTO lyrics_asr (abn, lines, map, model, ip, created_at) VALUES ('v4:0078_01', '[]', ?, 'old', 'x', 1)").run(JSON.stringify({ 'セカイはまだ': ['世界還沒', 'sekai wa mada'] }));
  let prompt = '', trSent = '';
  const g1 = async (u, opt) => {
    u = String(u);
    if (u.includes(':generateContent')) { const b = JSON.parse(opt.body); prompt += b.contents[0].parts.map(x => x.text || '').join(''); }
    if (u === 'https://api.anthropic.com/v1/messages') trSent += JSON.parse(opt.body).messages[0].content;
    return asrFetch(u, opt);
  };
  const { asrOne } = await import('../src/lyrics.js');
  const o = await asrOne(Object.assign({}, envA), { abn: '0078_01' }, g1);
  const row = sq2.prepare("SELECT map FROM lyrics_asr WHERE abn = 'v5:0078_01'").get();
  const map = row && row.map ? JSON.parse(row.map) : {};
  ok(/日式腔調唱的英文/.test(prompt) && /you are my dream/.test(prompt), '辨識提示詞有「日式英文還原成正確英文」的規則', prompt.slice(0, 120));
  ok(o.ok && map['セカイはまだ'] && map['セカイはまだ'][0] === '世界還沒' && !trSent.includes('セカイはまだ') && trSent.includes('Hello world'), '重做時同一句沿用舊翻譯、只翻新句子', { o, map, trSent: trSent.slice(0, 120) });
  const lst = await (await handleAsrList(new Request('https://games.project-sekai-center.com/lyrics/asr-list', { headers: { Origin: SITE } }), env)).json();
  ok(lst.abn.includes('0077_01') && lst.abn.includes('0078_01') && lst.abn.filter(x => x === '0078_01').length === 1, '已辨識清單：v4、v5 都算，不重複', lst); }

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
