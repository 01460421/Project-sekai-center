/* 語音轉文字：Cloudflare Workers AI 的 Whisper（POST /hi/stt，路由與身分在 hi.js）。
   - 錄音只在記憶體裡轉一次文字就丟：不存檔、不寫記錄，也不記錄辨識出來的字。
   - 長度由後端拆開檔案自己算，不看前端說多長；先扣額度再辨識，失敗退回。
   - Whisper 遇到雜音會憑空編字（「謝謝觀看」「字幕由…提供」），結果是這類句子就當沒聽到。
   要換別家服務：換掉 whisper() 就好。 */
import { VoiceErr, claim, refund, cap, days, mine, within, b64 } from './voiceuse.js';
import { toTrad } from './s2t.js';

const MODEL = '@cf/openai/whisper-large-v3-turbo', TIMEOUT = 20e3;
export const sttOn = env => !!(env.AI && typeof env.AI.run === 'function') && String(env.STT_OFF || '') !== '1';
export const sttMax = env => ({ sec: cap(env.STT_MAX_SEC, 30), bytes: cap(env.STT_MAX_KB, 1024) * 1024 });

/* ---------- 錄音有多長 ---------- */
const u32 = (b, i) => b[i] * 16777216 + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
/* Opus 封包的第一個位元組寫了每格多長、有幾格（RFC 6716 3.1） */
function opusMs(b, i, end) {
  if (i >= end) return 0;
  const t = b[i], c = t >> 3, ms = c < 12 ? [10, 20, 40, 60][c & 3] : c < 16 ? [10, 20][c & 1] : [2.5, 5, 10, 20][c & 3], n = t & 3;
  return ms * (n === 0 ? 1 : n < 3 ? 2 : i + 1 < end ? b[i + 1] & 63 : 0);
}
const DIVE = new Set([0x18538067, 0x1F43B675, 0x1654AE6B, 0xAE, 0xA0]);   // Segment、Cluster、Tracks、TrackEntry、BlockGroup
function webmSec(b) {
  const vint = (i, keep) => { let n = 1, m = 0x80; while (n <= 8 && !(b[i] & m)) { n++; m >>= 1; } if (n > 8 || i + n > b.length) return null; let v = keep ? b[i] : b[i] & (m - 1), all = (b[i] & (m - 1)) === m - 1; for (let k = 1; k < n; k++) { v = v * 256 + b[i + k]; if (b[i + k] !== 255) all = false; } return { v, n, all }; };
  let i = 0, sum = 0, tc = 0, first = null, last = 0, opus = false, tracks = 0;
  while (i < b.length) {
    const id = vint(i, true); if (!id) break;
    const z = vint(i + id.n); if (!z) break;
    const at = i + id.n + z.n;
    if (DIVE.has(id.v)) { if (id.v === 0xAE) tracks++; i = at; continue; }   // 錄音機邊錄邊寫，外層大小常常是「未知」：直接往裡面走
    if (z.all) break;
    const end = Math.min(b.length, at + z.v);
    if (id.v === 0x86) opus = String.fromCharCode(...b.subarray(at, Math.min(end, at + 12))).indexOf('A_OPUS') === 0;
    else if (id.v === 0xE7) { tc = 0; for (let k = at; k < end; k++) tc = tc * 256 + b[k]; } else if (id.v === 0xA3 || id.v === 0xA1) {
      const t = vint(at); if (!t || at + t.n + 3 > end || b[at + t.n + 2] & 6) return 0;   // 多格包在一起的寫法錄音機不會用，算不準就不收
      const p = at + t.n, rel = (b[p] << 24 >> 16) + b[p + 1], ms = opusMs(b, p + 3, end);
      sum += ms; if (first === null) first = tc + rel; last = Math.max(last, tc + rel + ms - first);
    }
    i = end;
  }
  return opus && tracks === 1 ? Math.max(sum, last) / 1000 : 0;
}
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const BOX = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'moof', 'traf']);
const str4 = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
/* esds 盒子的內容照描述子的結構一層一層走：ES(3) → DecoderConfig(4) → DecoderSpecificInfo(5)，回 AAC 的取樣率；結構不對回 0。
   不可以用「找到值是 5 的位元組」這種找法：前面的欄位可以塞假的設定，把錄音報得比實際短。 */
function esdsRate(b, i, end) {
  const desc = (p, tag, to) => { if (p >= to || b[p] !== tag) return null; let n = 0, k = 0, q = p + 1; do { if (q >= to || k++ > 3) return null; n = n * 128 + (b[q] & 127); } while (b[q++] & 128); return q + n <= to ? [q, q + n] : null; };
  const es = desc(i + 4, 3, end); if (!es || es[1] - es[0] < 3) return 0;
  const fl = b[es[0] + 2]; let p = es[0] + 3; if (fl & 0x80) p += 2; if (fl & 0x40) p += 1 + b[p]; if (fl & 0x20) p += 2;
  const dc = desc(p, 4, es[1]); if (!dc || dc[1] - dc[0] < 13 || (b[dc[0]] !== 0x40 && b[dc[0]] !== 0x67)) return 0;   // 0x40 MPEG-4 AAC、0x67 MPEG-2 AAC-LC
  const si = desc(dc[0] + 13, 5, dc[1]); if (!si || si[1] - si[0] < 2) return 0;
  const aot = b[si[0]] >> 3, fi = ((b[si[0]] & 7) << 1) | (b[si[0] + 1] >> 7);
  return (aot === 2 || aot === 5 || aot === 29) && RATES[fi] ? RATES[fi] : 0;
}
/* 取樣設定裡的 AAC 取樣率；只收一種設定，而且要跟盒子外寫的取樣率一致（HE-AAC 外面寫的是兩倍） */
function mp4Rate(b, at, e) {
  if (u32(b, at + 4) !== 1) return 0;
  const s = at + 8, to = Math.min(e, s + u32(b, s)); if (to - s < 44 || str4(b, s + 4) !== 'mp4a' || b[s + 16] || b[s + 17]) return 0;
  const out = b[s + 32] * 256 + b[s + 33]; let r = 0, n = 0;
  for (let i = s + 36; i + 8 <= to;) { const z = u32(b, i); if (z < 8 || i + z > to) return 0; if (str4(b, i + 4) === 'esds') { n++; r = esdsRate(b, i + 8, i + z); } i += z; }
  return n === 1 && r && (out === r || out === r * 2) ? r : 0;
}
function mp4Sec(b) {
  let frames = 0, rate = 0, tracks = 0, scale = 0, ticks = 0, bad = false;
  const walk = (i, end, deep) => {
    while (i + 8 <= end) {
      let n = u32(b, i), at = i + 8; const t = str4(b, i + 4);
      if (n === 1) { n = u32(b, i + 8) * 4294967296 + u32(b, i + 12); at = i + 16; } else if (n === 0) n = end - i;
      if (n < 8) return;
      const e = Math.min(end, i + n);
      if (t === 'trak') tracks++;
      if (BOX.has(t)) { if (deep < 8) walk(at, e, deep + 1); } else if (t === 'stsz') frames += u32(b, at + 8);
      else if (t === 'trun') frames += u32(b, at + 4);
      else if (t === 'mdhd') scale = u32(b, at + (b[at] === 1 ? 20 : 12));
      else if (t === 'stts') { for (let k = u32(b, at + 4), p = at + 8; k > 0 && p + 8 <= e; k--, p += 8) ticks += u32(b, p) * u32(b, p + 4); }
      else if (t === 'stsd') { if (rate) bad = true; rate = mp4Rate(b, at, e); if (!rate) bad = true; }
      i += n;
    }
  };
  walk(0, b.length, 0);
  if (tracks !== 1 || bad || !(rate > 0)) return 0;
  return Math.max(frames * 1024 / rate, scale ? ticks / scale : 0);   // 格數算的與時間表寫的，取長的那個
}
/* 檔案大小跟秒數對不上（每秒超過 512 kbps，錄音機不會錄成這樣）：多半是長度被動過手腳 */
const fits = (b, sec) => (sec > 0 && (b.length - 16384) * 8 <= sec * 512000 ? sec : 0);
/* 回 [格式, 秒數]；認不得回 null */
export function audioInfo(b) {
  if (b.length > 40 && b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return ['webm', fits(b, webmSec(b))];
  if (b.length > 40 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return ['mp4', fits(b, mp4Sec(b))];
  return null;
}

/* ---------- 提示詞與結果過濾 ---------- */
const LANG = { 'zh-TW': 'zh', 'zh-CN': 'zh', ja: 'ja', en: 'en' };
/* Whisper 只看提示的最後兩百多個 token（中文大約一字一到兩個），所以放短名，最容易聽錯的放後面 */
const WORDS = {
  'zh-TW': '以下是繁體中文。世界計畫，台服，日服，榜線，周回，烤森，倍率，推手，跑者，內線，水晶，卡池，天井，World Link，初音未來，鏡音鈴，鏡音連，巡音流歌，MEIKO，KAITO，一歌，咲希，穗波，志步，實乃理，遙，愛莉，雫，心羽，杏，彰人，冬彌，司，笑夢，寧寧，類，奏，真冬，繪名，瑞希，25時，Leo/need。',
  'zh-CN': '以下是简体中文。世界计划，台服，日服，榜线，周回，烤森，倍率，推手，跑者，水晶，卡池，天井，World Link，初音未来，镜音铃，镜音连，巡音流歌，一歌，咲希，穗波，志步，实乃理，遥，爱莉，雫，心羽，杏，彰人，冬弥，司，笑梦，宁宁，类，奏，真冬，绘名，瑞希，25时，Leo/need。',
  ja: 'プロセカ、ボーダー、周回、倍率、推し、ガチャ、天井、ワールドリンク、初音ミク、鏡音リン、鏡音レン、巡音ルカ、一歌、咲希、穂波、志歩、みのり、遥、愛莉、雫、こはね、杏、彰人、冬弥、司、えむ、寧々、類、奏、まふゆ、絵名、瑞希、ニーゴ、レオニ、モモジャン、ビビバス、ワンダショ。',
  en: 'Project SEKAI, border, event points, bonus, gacha, spark, World Link, Hatsune Miku, Kagamine Rin, Len, Luka, MEIKO, KAITO, Ichika, Saki, Honami, Shiho, Minori, Haruka, Airi, Shizuku, Kohane, An, Akito, Toya, Tsukasa, Emu, Nene, Rui, Kanade, Mafuyu, Ena, Mizuki, Leo/need, MORE MORE JUMP, Vivid BAD SQUAD.',
};
export function promptOf(lang, hint) {
  const l = String(hint || '').split('\n').map(s => s.replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 40)).filter(Boolean).slice(0, 6);
  return WORDS[lang] + (l.length ? ' ' + l.join('，') + '。' : '');
}
const norm = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/* 靜音或雜音時常見的憑空句子（整句就是這些才丟，句子裡提到不算） */
const GHOST = /^(?:(?:謝謝|谢谢|感謝|感谢)(?:大家|您|你)?(?:的)?(?:觀看|观看|收看|收聽|收听|支持|聆聽|聆听)?(?:下次再見|下次再见|我們下次見)?|請(?:不吝)?點贊訂閱.*|请(?:不吝)?点赞.*|(?:明鏡|明镜).{0,20}|.{0,12}(?:字幕|subtitles?|transcri).{0,30}|(?:訂閱|订阅)(?:我的)?(?:頻道|频道)?|ご視聴(?:いただき)?ありがとうございま(?:した|す)|最後までご視聴.*|チャンネル登録.*|おやすみなさい|thankyou(?:somuch)?(?:forwatching|forlistening)?|thanksforwatching|pleasesubscribe.*|you|bye|嗯+|啊+|呃+|以下是(?:繁體|简体|普通话|普通話).*)$/iu;
export function ghost(text, prompt) {
  const t = norm(text); if (!t) return true;
  if (GHOST.test(t)) return true;
  if (t.length >= 8 && norm(prompt).indexOf(t) >= 0) return true;   // 把提示詞照抄出來
  const m = /^(.{1,12}?)\1{4,}/u.exec(t); return !!m && m[0].length > t.length * 0.6;   // 同一小段一直重複
}

async function whisper(env, u8, lang, prompt) {
  const r = await env.AI.run(MODEL, { audio: b64(u8), task: 'transcribe', language: LANG[lang], vad_filter: true, initial_prompt: prompt, condition_on_previous_text: false });
  const seg = r && Array.isArray(r.segments) ? r.segments : null;
  /* 模型自己覺得「多半沒人在說話」的段落不要 */
  if (seg && seg.length) return seg.filter(s => !(s.no_speech_prob > 0.85 || (s.no_speech_prob > 0.6 && s.avg_logprob < -0.8))).map(s => s.text || '').join('');
  if (!r || typeof r.text !== 'string') throw new Error('empty');
  return r.text;
}

export async function stt(env, u, u8, lang, hint) {
  if (!sttOn(env)) throw new VoiceErr(503, 'stt_off', '雲端語音辨識目前沒有啟用。');
  const max = sttMax(env), a = audioInfo(u8);
  if (!a || !(a[1] > 0)) throw new VoiceErr(415, 'stt_format', '這種錄音格式不支援。');
  if (a[1] > max.sec + 1.5) throw new VoiceErr(413, 'stt_long', `一次最多說 ${max.sec} 秒。`);
  if (a[1] < 0.3) return { text: '' };
  const n = Math.ceil(a[1]), d = days(), rows = [['stt:d:' + d.utc, cap(env.STT_DAY_SITE_MIN, 200) * 60], ...mine('stt', u, d.tw, cap(env.STT_DAY_USER_MIN, 20) * 60, cap(env.STT_DAY_GUEST_MIN, 5) * 60)];
  const c = await claim(env.DB, rows, n);
  if (!c.ok) throw new VoiceErr(429, c.k.indexOf('stt:d:') === 0 ? 'stt_site' : 'stt_day', c.k.indexOf('stt:d:') === 0 ? '今天全站的語音辨識用完了。' : '今天的語音辨識用完了。');
  const prompt = promptOf(lang, hint); let t;
  try { t = await within(whisper(env, u8, lang, prompt), +env._sttMs || TIMEOUT, () => new Error('slow')); } catch (e) {
    console.error('stt', e && e.name); await refund(env.DB, rows, n);
    throw new VoiceErr(502, 'stt_down', '語音辨識暫時不能用。');
  }
  t = String(t).replace(/\s+/g, ' ').trim().slice(0, 1000);
  if (ghost(t, prompt)) return { text: '' };
  return { text: lang === 'zh-TW' ? toTrad(t) : t };
}
