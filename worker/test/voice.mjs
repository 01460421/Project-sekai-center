/* 語音後端（tts.js 唸出來、stt.js 聽寫、js/saytext.js 切句）。Google 與 Workers AI 都是假的，沒有用真的金鑰與服務。
   錄音樣本是 ffmpeg 產生的一秒單音（fixtures/voice-1s.*）。跑法：node worker/test/voice.mjs */
import { readFileSync } from 'node:fs';
import { handleHi, _resetHi, hiMaintain } from '../src/hi.js';
import { _resetWho } from '../src/hi-who.js';
import { claim } from '../src/voiceuse.js';
import { audioInfo, ghost, promptOf } from '../src/stt.js';
import { VOICES } from '../src/tts.js';
import { toTrad } from '../src/s2t.js';
import { sayParts, speakable, langOf } from '../../js/saytext.js';
import { fakeD1, fakeDO, fakeTracker, fakeClaude } from './hi-fake.mjs';

let fail = 0;
const ok = (c, n, x) => { if (c) console.log('  ✓ ' + n); else { fail++; console.log('  ✕ ' + n, x === undefined ? '' : JSON.stringify(x).slice(0, 500)); } };
const logs = []; console.error = (...a) => logs.push(a.join(' '));
const KEY = 'AIza-fake-key-for-test', ADMIN = { id: 'adm', name: 'A', is_admin: 1, status: 'approved' }, BOB = { id: 'bob', name: 'B', google_sub: 'g', is_admin: 0, status: 'approved' };
const WEBM = readFileSync(new URL('./fixtures/voice-1s.webm', import.meta.url)), MP4 = readFileSync(new URL('./fixtures/voice-1s.mp4', import.meta.url));

let env, sq, api, g, ai;
function reset(vars = {}) {
  _resetHi(); _resetWho(); logs.length = 0;
  const d = fakeD1(); sq = d.sq; api = fakeClaude();
  g = { calls: [], reply: () => new Response(JSON.stringify({ audioContent: Buffer.from('mp3!').toString('base64') })) };
  globalThis.fetch = async (u, o) => { if (String(u).indexOf('texttospeech') < 0) return api.fetch(u, o); const c = { url: String(u), key: new Headers(o.headers).get('x-goog-api-key'), body: JSON.parse(o.body), signal: o.signal }; g.calls.push(c); return g.reply(c); };
  const store = new Map(); g.store = store;
  globalThis.caches = { default: { match: async k => (store.has(k) ? new Response(store.get(k).b, { headers: store.get(k).h }) : undefined), put: async (k, r) => { store.set(k, { b: await r.arrayBuffer(), h: r.headers }); } } };
  ai = { calls: [], reply: () => ({ text: '现在的榜线是多少' }) };
  env = { DB: d.db, ANTHROPIC_API_KEY: 'k', SITE_BASE: 'https://project-sekai-center.com', TRACKER: fakeTracker(), SESSION_SECRET: 's3cret', HI_ACCESS: 'open', GOOGLE_TTS_KEY: KEY, AI: { run: async (m, o) => { ai.calls.push([m, o]); return ai.reply(o); } }, ...vars };
  env.HI_CHAT = fakeDO(env);
}
let cookie = '';
async function call(u, method, path, body, o = {}) {
  const url = new URL('https://games.test' + path), h = { Origin: o.origin || env.SITE_BASE, 'cf-connecting-ip': '1.2.3.4', ...(u ? {} : { cookie }), ...o.headers };
  const r = await handleHi(new Request(url, { method, headers: h, body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body) }), env, url, async () => u);
  const c = r.headers.get('set-cookie'); if (c && !u) cookie = c.split(';')[0];
  return r;
}
const J = async p => { const r = await p; return [r.status, await r.json().catch(() => null)]; };
const used = k => (sq.prepare('SELECT COALESCE(SUM(n), 0) n FROM voice_use WHERE k LIKE ?').get(k + '%') || {}).n;
async function chatWith(u, text) {
  api.script = () => ({ blocks: [{ text }] });
  const id = (await J(call(u, 'POST', '/hi/chats', {})))[1].id;
  await (await call(u, 'POST', `/hi/chats/${id}/send`, { text: '問題' })).text();
  const m = (await J(call(u, 'GET', '/hi/chats/' + id)))[1].msgs.pop();
  return { id, msg: m.id, list: sayParts(m.parts, true, 'zh-TW') };
}
const say = (u, c, i, o = {}) => call(u, 'POST', `/hi/chats/${c.id}/say`, { msg: c.msg, i, h: c.list[i] && c.list[i].h, lang: 'zh-TW', ...o });
const TEXT = '目前 **T100** 是 12,480,331 分。\n\n比昨天多了 38 萬。詳見 https://example.com/a 。';

console.log('切句');
{
  const src = '## 榜線\n**T100** 是 1,234,567 分！活動 12/21 15:00～12/28 21:00。看[這裡。啊](https://a.b/c)。\n\n| 名次 | 分數 |\n|---|---|\n| T1 | 1 |\n| T2 | 2 |\n| T3 | 3 |\n| T4 | 4 |\n\n```js\nfoo();\n```\n- ★4 初音未來\n《ワールドイズマイン》很好打。\nテルユアワールドは人気の曲です。\nThis is a test sentence of Mr. Smith.';
  const all = sayParts([{ t: 'text', text: src }, { t: 'chart', spec: { title: '走勢' } }], true, 'zh-TW'), T = all.map(x => x.t).join('\n');
  ok(/T 100 是 1234567 分/.test(T) && /12月21日 15點整到12月28日 21點整/.test(T) && /四星/.test(T), '數字、日期、T100、★4 換成唸得對的寫法', T);
  ok(!/[*#|`]|https?:|foo\(\)/.test(T), '不唸 Markdown 符號、網址、表格線、程式碼', T);
  ok(/表格還有 1 列，畫面上有完整內容/.test(T) && /圖表「走勢」，畫面上有完整內容/.test(T) && /程式碼，畫面上有完整內容/.test(T), '長表格、圖、程式碼只說重點');
  let bad = 0; for (let i = 1; i <= src.length; i++) sayParts([{ t: 'text', text: src.slice(0, i) }], false, 'zh-TW').forEach((x, k) => { if (!all[k] || all[k].h !== x.h) bad++; });
  ok(!bad, '邊產生邊切：任何長度切出來的句子，之後都不會變', bad);
  ok(all.find(x => /ワールドイズ/.test(x.t)).l === 'zh-TW' && all.find(x => /テルユア/.test(x.t)).l === 'ja' && all.find(x => /Smith/.test(x.t)).l === 'en', '依文字挑語言，引號裡的日文歌名不算');
  ok(langOf('现在的分数是多少', 'en') === 'zh-CN' && langOf('全曲一覧', 'ja') === 'ja', '簡中與日文漢字');
  ok(speakable('3/4 的人選 5/10', 'zh-TW') === '3/4 的人選 5/10', '分數不會被當成日期');
}

console.log('唸出來');
{
  reset(); const c = await chatWith(ADMIN, TEXT);
  let r = await say(ADMIN, c, 0), b = Buffer.from(await r.arrayBuffer()).toString();
  ok(r.status === 200 && b === 'mp3!' && r.headers.get('content-type') === 'audio/mpeg' && /no-store/.test(r.headers.get('cache-control')), '回傳 mp3，瀏覽器不留公開快取');
  ok(g.calls[0].body.input.text === '目前 T 100 是 12480331 分。' && g.calls[0].body.voice.name === 'cmn-TW-Wavenet-A' && g.calls[0].key === KEY && g.calls[0].url.indexOf(KEY) < 0, '後端自己取文字；金鑰只在標頭', g.calls[0]);
  const n = [...g.calls[0].body.input.text].length;
  ok(used('tts:m:') === n && used('tts:u:adm') === n, '照字數扣額度');
  r = await say(ADMIN, c, 0); ok(r.status === 200 && g.calls.length === 1 && used('tts:m:') === n, '同一句同一聲音用快取，不再扣');
  ok([...g.store.keys()].every(k => /^https:\/\/tts\.invalid\/[0-9a-f]{64}$/.test(k)), '快取的鍵只有雜湊');
  await say(ADMIN, c, 0, { voice: 'cmn-TW-Wavenet-B' }); ok(g.calls[1].body.voice.name === 'cmn-TW-Wavenet-B', '可以換聲音');
  await say(ADMIN, c, 1, { voice: 'cmn-TW-Chirp3-HD-Kore' }); ok(g.calls[2].body.voice.name === 'cmn-TW-Wavenet-A', '清單外（較貴）的聲音一律換回預設');
  ok((await say(ADMIN, c, 9, { h: c.list[1].h })).status === 200, '位置對不上時用指紋找得到');
  ok((await J(say(ADMIN, c, 0, { h: 'zzz' })))[0] === 404 && (await J(say(ADMIN, c, 0, { text: '任意文字', h: undefined })))[0] === 400, '指紋不對、想塞任意文字都不行');
  const k = g.calls.length;
  ok((await say(BOB, c, 0)).status === 404 && (await say(null, c, 0)).status === 404 && g.calls.length === k, '別人的對話與訊息代號：404，沒打 Google');
  const c2 = await chatWith(BOB, '我的回答。'); ok((await say(BOB, { ...c2, msg: c.msg, list: c.list }, 0)).status === 404, '自己的對話配別人的訊息代號：404');
  ok((await J(call(ADMIN, 'POST', `/hi/chats/${c.id}/say`, {}, { origin: 'https://evil.test' })))[0] === 403, '別的網站呼叫：403');
  r = await call(ADMIN, 'POST', '/hi/voice', { lang: 'ja', text: '任意' }); ok(r.status === 200 && /試し聞き/.test(g.calls[g.calls.length - 1].body.input.text), '試聽是固定句子');
  const me = (await J(call(ADMIN, 'GET', '/hi/voice')))[1]; ok(me.tts['zh-TW'].length === 3 && me.stt.sec === 30 && JSON.stringify(me).indexOf(KEY) < 0, '狀態端點', me);
  ok(Object.values(VOICES).every(l => l.every(v => /-Wavenet-[A-J]$/.test(v[0]))), '只開放 WaveNet');
}
{
  reset({ GOOGLE_TTS_KEY: undefined }); const c = await chatWith(ADMIN, TEXT);
  let r = await J(say(ADMIN, c, 0)); ok(r[0] === 503 && r[1].error === 'tts_off' && (await J(call(ADMIN, 'GET', '/hi/voice')))[1].tts === null, '沒金鑰：未啟用（不是 401／403）', r);
  env.GOOGLE_TTS_KEY = KEY; ok((await say(ADMIN, c, 0)).status === 200, '後台補上金鑰後立刻能用');
  env.GOOGLE_TTS_KEY = 'AIza-second'; await say(ADMIN, c, 1); ok(g.calls[1].key === 'AIza-second', '換金鑰立刻生效');
  delete env.GOOGLE_TTS_KEY; ok((await say(ADMIN, c, 0)).status === 503, '刪掉金鑰立刻停用');
}
{
  reset(); const c = await chatWith(ADMIN, TEXT);
  for (const [st, code] of [[403, 'tts_key'], [400, 'tts_key'], [429, 'tts_busy'], [500, 'tts_down']]) {
    g.reply = () => new Response(JSON.stringify({ error: { message: 'secret-project-name ' + KEY } }), { status: st });
    const r = await J(say(ADMIN, c, 0)); ok(r[1].error === code && r[0] >= 500 && !/secret-project|AIza/.test(JSON.stringify(r)), `Google ${st}：${code}，不洩漏內容`, r);
  }
  g.reply = () => { throw new Error('net'); }; ok((await J(say(ADMIN, c, 0)))[1].error === 'tts_down', '連不上');
  g.reply = () => new Response('{}'); ok((await J(say(ADMIN, c, 0)))[1].error === 'tts_down', '沒有音檔');
  const st = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => st(f, ms > 5000 ? 5 : ms, ...a);
  g.reply = q => new Promise((_, no) => q.signal.addEventListener('abort', () => no(new Error('abort')))); ok((await J(say(ADMIN, c, 0)))[0] === 504, '逾時'); globalThis.setTimeout = st;
  ok(used('tts:') === 0 && g.store.size === 0, '失敗都有退回額度，也不進快取', used('tts:'));
  ok(!logs.some(l => /AIza|T 100|secret/.test(l)), '記錄裡沒有金鑰與內容', logs);
}
{
  reset({ TTS_DAY_USER: '30', TTS_DAY_GUEST: '20', TTS_MONTH_SITE: '60' }); const c = await chatWith(BOB, '一二三四五六七八九十一二三四五六七八九。甲乙丙丁戊己庚辛壬癸子丑寅卯。');
  ok((await say(BOB, c, 0)).status === 200, '額度內'); const r = await J(say(BOB, c, 1)); ok(r[0] === 429 && r[1].error === 'tts_day' && g.calls.length === 1, '超過每天的字數：不打 Google', r);
  cookie = ''; const d = await chatWith(null, '一二三四五六七八九十。甲乙丙丁戊己庚辛壬癸。'); ok((await say(null, d, 0)).status === 200 && (await J(say(null, d, 1)))[1].error === 'tts_day', '訪客的上限比較低');
  const e = await chatWith(ADMIN, '春夏秋冬春夏秋冬春夏秋冬春夏秋冬春夏秋冬春夏秋冬春夏。東西南北東西。'); ok((await say(ADMIN, e, 0)).status === 200 && (await J(say(ADMIN, e, 1)))[1].error === 'tts_month', '全站每月上限', used('tts:m:'));
  reset(); const rs = await Promise.all(Array.from({ length: 20 }, () => claim(env.DB, [['a', 50], ['b', 1000]], 10)));
  ok(rs.filter(x => x.ok).length === 5 && used('a') === 50 && used('b') === 50, '同時二十個請求也不會超過', rs.length);
  sq.exec("UPDATE voice_use SET at = 1 WHERE k = 'a'"); await hiMaintain(env); ok(used('a') === 0 && used('b') === 50, '舊的計數會清掉');
}
{   // 還在回答時就能唸
  reset(); const id = (await J(call(ADMIN, 'POST', '/hi/chats', {})))[1].id; let go; const wait = new Promise(r => { go = r; });
  api.script = () => ({ blocks: [{ text: '第一句已經完整了。第二句還沒' }, { wait }] });
  const s = await call(ADMIN, 'POST', `/hi/chats/${id}/send`, { text: 'x' }), rd = s.body.getReader(); let buf = '', msg = '';
  for (let i = 0; i < 50 && buf.indexOf('第二句') < 0; i++) buf += Buffer.from((await rd.read()).value || []).toString();
  msg = (/"id":"([0-9a-f-]{36})"/.exec(buf.slice(buf.indexOf('event: start'))) || [])[1]; const inst = env.HI_CHAT.inst(id); if (inst.turn) msg = inst.turn.view.id;
  const list = sayParts([{ t: 'text', text: '第一句已經完整了。第二句還沒' }], false, 'zh-TW');
  ok(list.length === 1 && (await say(ADMIN, { id, msg, list }, 0)).status === 200, '回答還沒結束就能唸第一句', msg);
  ok((await say(BOB, { id, msg, list }, 0)).status === 404, '進行中的回答，別人也拿不到');
  go(); await rd.cancel().catch(() => {});
}

console.log('聽寫');
const rec = (u, b, type = 'audio/webm', o = {}) => J(call(u, 'POST', '/hi/stt?lang=' + (o.lang || 'zh-TW'), new Uint8Array(b), { headers: { 'content-type': type, ...(o.hint ? { 'x-voice-hint': encodeURIComponent(o.hint) } : {}) }, origin: o.origin }));
{
  reset(); let r = await rec(BOB, WEBM, 'audio/webm', { hint: '群青讚歌\nTell Your World' }); const a = ai.calls[0];
  ok(r[0] === 200 && r[1].text === '現在的榜線是多少', 'webm：繁體頁面輸出繁體', r);
  ok(a[0] === '@cf/openai/whisper-large-v3-turbo' && a[1].language === 'zh' && a[1].vad_filter === true && Buffer.from(a[1].audio, 'base64').equals(WEBM) && /烤森/.test(a[1].initial_prompt) && /群青讚歌/.test(a[1].initial_prompt), '參數照官方：語言、去靜音、專有名詞與這一頁的歌名');
  ok(used('stt:u:bob') === 2 && used('stt:d:') === 2, '用後端算出的秒數扣（1.02 秒算 2 秒）', used('stt:u:bob'));
  r = await rec(BOB, MP4, 'audio/mp4', { lang: 'ja' }); ok(r[0] === 200 && ai.calls[1][1].language === 'ja', 'mp4（iPhone）也能送', r);
  ok((await rec(BOB, WEBM, 'audio/webm', { origin: 'https://evil.test' }))[0] === 403, '別的網站呼叫：403');
  for (const t of ['', '。', '謝謝觀看', '字幕由 Amara.org 社群提供', '嗯嗯嗯', '哈囉哈囉哈囉哈囉哈囉哈囉哈囉', '台服，日服，榜線，周回，烤森']) { ai.reply = () => ({ text: t }); r = await rec(BOB, WEBM); if (r[0] !== 200 || r[1].text !== '') ok(false, '憑空的句子要丟掉：' + t, r); }
  ok(true, '空白、常見的憑空句子、照抄提示詞、一直重複：當成沒聽到');
  ai.reply = () => ({ text: '嗯 你好', segments: [{ text: '嗯', no_speech_prob: 0.95 }, { text: '你好', no_speech_prob: 0.01 }] }); ok((await rec(BOB, WEBM))[1].text === '你好', '模型判斷沒人說話的段落不要');
  ok(!ghost('謝謝觀看的人數有多少', promptOf('zh-TW')) && !ghost('T100 多少分', promptOf('zh-TW')) && !ghost('好', promptOf('zh-TW')), '正常的話不會被誤丟');
  ok(!logs.length && !sq.prepare('SELECT name FROM sqlite_master').all().some(t => /stt|audio/.test(t.name)), '沒有記錄、沒有存檔');
}
{
  reset({ AI: undefined }); let r = await rec(BOB, WEBM); ok(r[0] === 503 && r[1].error === 'stt_off' && (await J(call(BOB, 'GET', '/hi/voice')))[1].stt === null, '沒有綁定：未啟用', r);
  reset({ _sttMs: 20 }); ai.reply = () => new Promise(() => {}); r = await rec(BOB, WEBM); ok(r[0] === 502 && r[1].error === 'stt_down' && used('stt:') === 0, '逾時：退回額度', r);
  ai.reply = () => { throw new Error('5007: secret'); }; r = await rec(BOB, WEBM); ok(r[1].error === 'stt_down' && !/secret/.test(JSON.stringify(r) + logs.join()) && used('stt:') === 0, '服務出錯：退回額度，不洩漏內容', r);
  ai.reply = () => ({ text: '好的' });
  r = await rec(BOB, Buffer.concat([WEBM, Buffer.alloc(1024 * 1024)])); ok(r[0] === 413 && r[1].error === 'too_big', '太大', r);
  /* 把同一段聲音的區塊一直接下去：真的長度 60 秒，不管前端怎麼說 */
  const at = WEBM.indexOf(Buffer.from([0x1F, 0x43, 0xB6, 0x75])), long = Buffer.concat([WEBM.subarray(0, at), ...Array.from({ length: 60 }, () => WEBM.subarray(at))]);
  ok(audioInfo(long)[1] > 55, '後端自己算長度', audioInfo(long)); const k = ai.calls.length; r = await rec(BOB, long); ok(r[0] === 413 && r[1].error === 'stt_long' && ai.calls.length === k, '假的長度：檔頭寫 1 秒、實際 60 秒，擋掉', r);
  const m = Buffer.from(MP4), z = m.indexOf('stsz'); m.writeUInt32BE(5000, z + 12); r = await rec(BOB, m, 'audio/mp4'); ok(r[1].error === 'stt_long', 'mp4 也用實際格數算', r);
  /* 在 ES_ID 塞假的「設定」（96 kHz）想把錄音報短：照結構解析，長度不變 */
  const real = audioInfo(MP4)[1], es = MP4.indexOf(Buffer.from('esds')) + 8, fake = Buffer.from(MP4); let q = es + 1; while (fake[q] & 128) q++; q++; fake[q] = 5; fake[q + 1] = 2; fake[q + 2] = 0x10;
  ok(MP4[es] === 3 && (audioInfo(fake)[1] === real || audioInfo(fake)[1] === 0), 'mp4 檔頭塞假的取樣率：不會變短', [real, audioInfo(fake)]);
  const id2 = Buffer.from(MP4); id2[q] = 5; id2[q + 1] = 2; ok(audioInfo(id2)[1] === real, 'ES_ID 剛好是 0x0502 的正常檔案照樣算對', audioInfo(id2));
  const asc = Buffer.from(MP4), d5 = asc.indexOf(Buffer.from([5, 0x80, 0x80, 0x80]), es) + 5; asc[d5] = 0x10; asc[d5 + 1] = 0x08; ok(audioInfo(asc)[1] === 0, '設定裡的取樣率跟檔案寫的不一致：拒收', audioInfo(asc));
  const big = Buffer.concat([MP4, Buffer.alloc(300 * 1024, 7)]); ok((await rec(BOB, big, 'audio/mp4'))[0] === 415, '一秒的錄音卻有 300 KB：拒收');
  for (const [n, b] of [['不是錄音', Buffer.alloc(3000, 65)], ['空的', Buffer.alloc(0)], ['只有檔頭', WEBM.subarray(0, 60)]]) { r = await rec(BOB, b); ok(r[0] === 415, n + '：415', r); }
}
{
  reset({ STT_DAY_USER_MIN: '0.05', STT_DAY_GUEST_MIN: '0.03', STT_DAY_SITE_MIN: '0.1' });
  ok((await rec(BOB, WEBM))[0] === 200 && (await rec(BOB, WEBM))[1].error === 'stt_day', '每人每天上限'); cookie = '';
  ok((await rec(null, WEBM))[1].error === 'stt_day', '訪客上限比較低（1.8 秒）'); ok((await rec(ADMIN, WEBM))[0] === 200, '別人還能用');
  ok((await rec({ ...BOB, id: 'c1' }, WEBM))[0] === 200 && (await rec({ ...BOB, id: 'c2' }, WEBM))[1].error === 'stt_site', '全站每天上限');
}
ok(toTrad('发型后面几张卡，关系，重复制作') === '髮型後面幾張卡，關係，重複製作', '簡轉繁的詞組', toTrad('发型后面几张卡，关系，重复制作'));
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
