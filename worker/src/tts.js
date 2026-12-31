/* 把 AI 的回答唸出來：Google Cloud Text-to-Speech（POST /hi/chats/<id>/say，路由與身分在 hi.js）。
   - 不收任意文字：前端只送「哪則回答、第幾句、那一句的指紋」，文字由後端自己從對話取出、用 js/saytext.js 切句。
   - 金鑰只從 env.GOOGLE_TTS_KEY 讀（後台「金鑰」區更新後由 injectSecrets 帶進來）。每次請求現讀，不放模組變數，
     換掉或刪掉才會跟著生效；也不寫進記錄與錯誤訊息。沒設定時回 tts_off，前端改用裝置語音。
   - 先扣額度再打 Google，失敗退回。快取命中不扣。
   要換別家服務：換掉 google() 就好，前面的取文字、額度、快取都不用動。 */
import { sayParts, pick, pageLang } from '../../js/saytext.js';
import { VoiceErr, claim, refund, cap, days, mine, within } from './voiceuse.js';

const URL_ = 'https://texttospeech.googleapis.com/v1/text:synthesize', TIMEOUT = 9e3, KEEP = 7 * 86400;
/* 只開放 WaveNet（每月免費 400 萬字；更貴的等級免費量少很多）。名稱照官方清單：https://cloud.google.com/text-to-speech/docs/list-voices-and-types
   每種語言第一個是預設。[名稱, f 女聲／m 男聲] */
export const VOICES = {
  'zh-TW': [['cmn-TW-Wavenet-A', 'f'], ['cmn-TW-Wavenet-B', 'm'], ['cmn-TW-Wavenet-C', 'm']],
  'zh-CN': [['cmn-CN-Wavenet-A', 'f'], ['cmn-CN-Wavenet-D', 'f'], ['cmn-CN-Wavenet-B', 'm'], ['cmn-CN-Wavenet-C', 'm']],
  ja: [['ja-JP-Wavenet-B', 'f'], ['ja-JP-Wavenet-A', 'f'], ['ja-JP-Wavenet-C', 'm'], ['ja-JP-Wavenet-D', 'm']],
  en: [['en-US-Wavenet-F', 'f'], ['en-US-Wavenet-C', 'f'], ['en-US-Wavenet-D', 'm'], ['en-US-Wavenet-J', 'm']],
};
/* 試聽用的固定句子：試聽也不收任意文字 */
const SAMPLE = { 'zh-TW': '你好，這是自然語音的試聽。', 'zh-CN': '你好，这是自然语音的试听。', ja: 'こんにちは。自然音声の試し聞きです。', en: 'Hello, this is a preview of the natural voice.' };

export const ttsOn = env => !!env.GOOGLE_TTS_KEY && String(env.TTS_OFF || '') !== '1';
const off = () => new VoiceErr(503, 'tts_off', '自然語音目前沒有啟用。');
const voiceOf = (l, v) => (VOICES[l].find(x => x[0] === v) || VOICES[l][0])[0];

async function keyOf(env, name, text) {   // 快取的鍵帶密鑰算雜湊：從外面猜不到，鍵裡也看不出內容
  if (!env.SESSION_SECRET || typeof caches === 'undefined' || !caches.default) return null;
  const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(env.SESSION_SECRET + '|tts'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const d = new Uint8Array(await crypto.subtle.sign('HMAC', k, e.encode(name + '\n' + text)));
  return 'https://tts.invalid/' + Array.from(d, b => b.toString(16).padStart(2, '0')).join('');
}

async function google(env, name, text) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), TIMEOUT);
  try {
    let r;
    try {
      r = await fetch(URL_, { method: 'POST', signal: c.signal, headers: { 'content-type': 'application/json; charset=utf-8', 'x-goog-api-key': env.GOOGLE_TTS_KEY },
        body: JSON.stringify({ input: { text }, voice: { languageCode: name.split('-').slice(0, 2).join('-'), name }, audioConfig: { audioEncoding: 'MP3' } }) });
    } catch (e) { throw new VoiceErr(504, 'tts_down', '自然語音暫時連不上。'); }
    if (!r.ok) {   // Google 的錯誤內容可能帶專案資訊：只記狀態碼
      console.error('tts', r.status); if (r.body) await r.body.cancel().catch(() => {});
      throw r.status === 429 ? new VoiceErr(503, 'tts_busy', '自然語音目前太忙。') : new VoiceErr(502, r.status === 400 || r.status === 401 || r.status === 403 ? 'tts_key' : 'tts_down', '自然語音暫時不能用。');
    }
    const o = await within(r.json(), TIMEOUT, () => new Error('slow')).catch(() => null);
    let bin = ''; try { bin = atob((o && o.audioContent) || ''); } catch (e) {}
    if (!bin) throw new VoiceErr(502, 'tts_down', '自然語音暫時不能用。');
    return Uint8Array.from(bin, x => x.charCodeAt(0));
  } finally { clearTimeout(t); }
}

/* 一句 → mp3。u＝whoIs() 的身分 */
async function speak(env, u, lang, voice, text) {
  const name = voiceOf(lang, voice), key = await keyOf(env, name, text), store = key && caches.default;
  if (store) { const hit = await store.match(key).catch(() => null); if (hit) return new Uint8Array(await hit.arrayBuffer()); }
  /* Google 照字元計費（空白、換行、標點都算，一個中文字算一個），用碼位數才跟帳單一致 */
  const n = [...text].length, d = days(), rows = [['tts:m:' + d.month, cap(env.TTS_MONTH_SITE, 3500000)], ...mine('tts', u, d.tw, cap(env.TTS_DAY_USER, 6000), cap(env.TTS_DAY_GUEST, 1500))];
  const c = await claim(env.DB, rows, n);
  if (!c.ok) throw new VoiceErr(429, c.k.indexOf('tts:m:') === 0 ? 'tts_month' : 'tts_day', c.k.indexOf('tts:m:') === 0 ? '這個月的自然語音用完了。' : '今天的自然語音用完了。');
  let u8;
  try { u8 = await google(env, name, text); } catch (e) { await refund(env.DB, rows, n); throw e; }
  if (store) await store.put(key, new Response(u8, { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'max-age=' + KEEP } })).catch(() => {});
  return u8;
}
const audio = (u8, h) => new Response(u8, { headers: Object.assign({}, h, { 'content-type': 'audio/mpeg', 'cache-control': 'private, no-store' }) });

/* load()：這則回答目前的片段 { parts, done }；不是這個人的、找不到的回 null */
export async function say(env, u, b, h, load) {
  if (!ttsOn(env)) throw off();
  const miss = () => new VoiceErr(404, 'not_found', '找不到這一句。');
  if (!Number.isInteger(b.i) || b.i < 0 || typeof b.h !== 'string' || typeof b.msg !== 'string') throw new VoiceErr(400, 'bad_say', '格式不正確。');
  const v = await load(b.msg); if (!v) throw miss();
  const s = pick(sayParts(v.parts, v.done, b.lang), b.i, b.h); if (!s) throw miss();
  return audio(await speak(env, u, s.l, b.voice, s.t), h);
}
export async function sample(env, u, b, h) {
  if (!ttsOn(env)) throw off();
  const l = pageLang(b.lang); return audio(await speak(env, u, l, b.voice, SAMPLE[l]), h);
}
