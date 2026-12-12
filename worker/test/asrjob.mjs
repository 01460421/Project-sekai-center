/* 練歌房 AI 歌詞預先辨識排程（asrjob.js）的回歸測試：假站上清單＋假 Gemini＋node:sqlite。用法：node worker/test/asrjob.mjs */
import { DatabaseSync } from 'node:sqlite';
import { runAsrJob, asrJobReport, setAsrJobPaused, asrTargets, _resetAsrJob } from '../src/asrjob.js';
import { _resetAsrSchema, _resetLogSchema, _resetYtList, _resetAudioModel } from '../src/lyrics.js';
let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 400))); if (!c) fail++; };
const sq = new DatabaseSync(':memory:');
const norm = a => a.map(v => (v === undefined ? null : v));
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a), first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }), run: async () => { sq.prepare(sql).run(...norm(args)); return {}; } });
const DB = { prepare: sql => mk(sql) };
_resetAsrJob(); _resetAsrSchema(); _resetLogSchema(); _resetYtList(); _resetAudioModel();

const KYT = 'export const YT = {\n30:{"m":["MV30aaaaaaa",100]},\n31:{"m":["MV31aaaaaaa",100]}\n};\n';
const KI = 'export const VOC = {\n30:[["0030_01","v","虛擬歌手ver.",[21]],["0030_02","s","「世界」ver.",[1]],["0030_03","i","Inst.",[]]],\n31:[["0031_01","i","Inst.",[]]],\n32:[["0032_01","o","原曲",[]]]\n};\n';
let gem = 0, failNext = 0;
const sent = [];
const f = async (u, opt) => { u = String(u);
  if (u.endsWith('/data/karaoke-yt.js')) return new Response(KYT);
  if (u.endsWith('/data/karaoke-index.js')) return new Response(KI);
  if (u.includes('/music/long/')) return u.includes('0032_01') ? new Response('', { status: 404 }) : new Response(new Uint8Array(60_000));
  if (u.includes('/v1beta/models?')) return new Response(JSON.stringify({ models: [{ name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }] }));
  if (u.includes(':generateContent')) { gem++;
    const part = JSON.parse(opt.body).contents[0].parts[0];
    sent.push(part.file_data ? 'yt:' + part.file_data.file_uri.slice(-11) : 'audio');
    if (failNext) { failNext--; return new Response('{}', { status: 400 }); }
    const lines = [{ t: 2, text: 'あ' + gem }, { t: 8, text: 'い' + gem }, { t: 14, text: 'う' + gem }, { t: 20, text: 'え' + gem }];
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(lines) }] } }] })); }
  throw new Error('unexpected ' + u); };
const env = { DB, GEMINI_API_KEY: 'g', SITE_BASE: 'https://site' };
const T0 = 1_800_000_000_000;

ok((await runAsrJob({ DB }, f, T0)).skipped === 'no_ai', '沒有 Gemini 金鑰就不跑');
const items = await asrTargets(env, f);
ok(items.map(x => x.key).join() === 'v5:0032_01,yt5:MV31aaaaaaa,v5:0030_02,yt5:MV30aaaaaaa', '清單：新歌先、遊戲版挑 SEKAI ver.、只有伴奏的歌不辨識遊戲版', items.map(x => x.key));

let r = await runAsrJob(env, f, T0);
ok(r.key === 'v5:0032_01' && !r.ok && r.final, '沒有音檔 → 不再試', r);
r = await runAsrJob(env, f, T0);
ok(r.key === 'yt5:MV31aaaaaaa' && r.ok && sent.includes('yt:MV31aaaaaaa'), '原版：影片網址交給 Gemini 讀（不下載）', { r, sent });
ok(!!sq.prepare("SELECT 1 FROM lyrics_asr WHERE abn = 'yt5:MV31aaaaaaa'").get(), '存進 lyrics_asr（跟練歌房同一個快取鍵）');
const before = gem; r = await runAsrJob(env, f, T0);
ok(r.key === 'v5:0030_02' && r.ok && sent[sent.length - 1] === 'audio' && gem > before, '遊戲版：聽音檔辨識', r);

failNext = 99; r = await runAsrJob(env, f, T0); failNext = 0;
ok(r.key === 'yt5:MV30aaaaaaa' && !r.ok && !r.final, '其他錯誤先記一次', r);
r = await runAsrJob(env, f, T0 + 60e3);
ok(r.idle, '失敗的 6 小時內不重試；沒有可做的就休息', r);
r = await runAsrJob(env, f, T0 + 3600e3); ok(r.skipped === 'wait', '休息中', r);
r = await runAsrJob(env, f, T0 + 7 * 3600e3);
ok(r.key === 'yt5:MV30aaaaaaa' && r.ok, '時間到再試一次就成功', r);
ok(!sq.prepare("SELECT 1 FROM lyrics_asr_job WHERE key = 'yt5:MV30aaaaaaa'").get(), '成功後清掉失敗紀錄');

sq.prepare("INSERT OR REPLACE INTO lyrics_asr_job (key, song, tries, err, at) VALUES ('#lock', NULL, 0, NULL, ?)").run(T0 + 99e9);
r = await runAsrJob(env, f, T0 + 8 * 3600e3); ok(r.skipped === 'busy', '上一輪還在跑（租約沒過期）就不疊上去', r);
sq.prepare("UPDATE lyrics_asr_job SET at = 0 WHERE key = '#lock'").run();
await setAsrJobPaused(env, true);
ok((await runAsrJob(env, f, T0 + 9 * 3600e3)).skipped === 'paused', '後台暫停');
const rep = await asrJobReport(env, f);
ok(rep.paused && rep.game.total === 2 && rep.game.done === 1 && rep.yt.total === 2 && rep.yt.done === 2 && rep.failed === 1 && rep.fails[0].key === 'v5:0032_01', '後台進度', rep);
await setAsrJobPaused(env, false);
ok(!(await asrJobReport(env, f)).paused, '繼續');
/* 升到 v5：舊結果英文少於 20 個字的直接沿用（不叫 AI），20 個以上的優先用新規則重做 */
{ const { engWords, ENG_MIN } = await import('../src/asrjob.js');
  ok(ENG_MIN === 20 && engWords([{ text: "You're my dream 夢" }, { text: 'Fight! セカイ fight' }]) === 5, '英文字數：連續英文字母算一個字（含 you\'re）');
  const eng = Array.from({ length: 6 }, (_, i) => ({ t: i * 5, text: 'one two three four' }));          // 24 個英文字
  const few = [{ t: 1, text: 'Hello セカイ' }, { t: 5, text: 'まだ始まって' }, { t: 9, text: 'すらいない' }, { t: 13, text: 'yeah' }];
  const put = (k, lines) => sq.prepare("INSERT OR REPLACE INTO lyrics_asr (abn, lines, map, model, ip, created_at) VALUES (?, ?, '{}', 'old', 'x', 1)").run(k, JSON.stringify(lines));
  sq.prepare("DELETE FROM lyrics_asr").run(); sq.prepare("DELETE FROM lyrics_asr_job").run();
  put('v4:0030_02', eng); put('yt4:MV30aaaaaaa', few); put('yt4:MV31aaaaaaa', few);
  const g0 = gem;
  const r1 = await runAsrJob(env, f, T0 + 20 * 3600e3);
  ok(!!sq.prepare("SELECT 1 FROM lyrics_asr WHERE abn = 'yt5:MV30aaaaaaa'").get() && !!sq.prepare("SELECT 1 FROM lyrics_asr WHERE abn = 'yt5:MV31aaaaaaa'").get(), '英文少於 20 個字：v4 直接抄成 v5，不重做');
  ok(r1.key === 'v5:0030_02' && r1.ok && gem === g0 + 1, '英文 20 個字以上：優先用新規則重做（比還沒辨識過的新歌先）', { r1, gem, g0 });
  const rep2 = await asrJobReport(env, f);
  ok(rep2.redo === 0 && rep2.yt.done === 2, '後台：待重做數字跟著減少', rep2);
  // 只抄一次：之後就算還有 v4 也不再掃
  put('yt4:MVzzzzzzzzz', few);
  await runAsrJob(env, f, T0 + 21 * 3600e3);
  ok(!sq.prepare("SELECT 1 FROM lyrics_asr WHERE abn = 'yt5:MVzzzzzzzzz'").get(), '抄舊結果整批只做一次'); }
const log = sq.prepare("SELECT COUNT(*) AS n FROM lyrics_ai_log WHERE ip = 'cron'").get();
ok(log.n >= 4, '每次叫 AI 都記在 AI 歌詞紀錄（來源標 cron）', log);
/* 清單過期（> 1 小時）要重抓時網站剛好抓不到：先照舊清單做，不要整輪丟錯；完全沒有清單時才報錯 */
{ const real = Date.now, fresh = await asrTargets(env, f); let got = null, msg = '';
  Date.now = () => real() + 2 * 3600e3;
  try { got = await asrTargets(env, async () => new Response('', { status: 503 })); } catch (e) {}
  Date.now = real; _resetAsrJob();
  try { await asrTargets(env, async () => new Response('', { status: 503 })); } catch (e) { msg = e.message; }
  ok(got === fresh && msg === 'site_503', '清單重抓失敗時沿用舊清單；沒有舊清單才報錯', { n: got && got.length, msg }); }
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
