/* 聽一句話 → 文字。聊天頁的麥克風鈕（js/hivoice.js）與語音助手（js/voice.js）共用。
   兩條路：
   - 雲端：錄音機錄一句，偵測說完就停，送後端 worker/src/stt.js（Cloudflare 上的 Whisper）。電腦上同時開瀏覽器內建辨識，
     只拿來顯示即時文字；最後以雲端為準。手機不同時開：Android 與 iPhone 的麥克風一次只給一邊，另一邊會錄到空白。
   - 瀏覽器內建辨識：雲端沒啟用或失敗時用。
   兩條都不行就回報原因，讓畫面改成打字，不可以假裝在聽。
   錄音只放在記憶體，送出後就丟。沒偵測到人聲就不送。
   看不到頁面（切到背景、鎖定）就一律停止收音，不管進行到哪一步；使用者說完了，錄音與瀏覽器辨識也同時停。 */
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
export const TAG = { 'zh-TW': 'zh-TW', 'zh-CN': 'zh-CN', ja: 'ja-JP', en: 'en-US' };
const UA = navigator.userAgent, MOBILE = /Android|iPhone|iPad|iPod/i.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
/* App 裡開的瀏覽器常常不給麥克風，或給了卻永遠沒結果 */
export const inApp = () => /\bLine\/|FBAN|FBAV|Instagram|MicroMessenger|Threads|Twitter|BytedanceWebview|musical_ly|; wv\)/i.test(UA);
export const hasSR = () => !!SR() && !inApp();
export const hasRec = () => !!(window.isSecureContext !== false && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder && TYPE());
let type = null;
function TYPE() { if (type === null) { type = ''; ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4'].some(t => { try { if (MediaRecorder.isTypeSupported(t)) { type = t; return true; } } catch (e) {} return false; }); } return type; }
/* 不能聽的原因；可以聽回 '' */
export function why(cloud) {
  if (cloud && hasRec()) return ''; if (hasSR()) return '';
  return window.isSecureContext === false ? 'insecure' : inApp() ? 'inapp' : cloud && !(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) ? 'nomedia' : 'unsupported';
}
/* 給人看的說明：[發生什麼事, 下一步] */
export const SAY = {
  denied: ['沒有麥克風權限', '請到瀏覽器的網站設定允許麥克風，再試一次；也可以直接打字。'],
  nomic: ['找不到麥克風', '請接上麥克風再試，或直接打字。'],
  busy: ['麥克風正在被別的程式使用', '關掉通話或錄音程式再試，或直接打字。'],
  other: ['另一個分頁正在使用麥克風', '一次只能有一個在聽。要在這裡說話，再按一次。'],
  offline: ['目前沒有網路', '語音辨識需要網路，連上後再試一次。'],
  nospeech: ['沒聽到聲音', '靠近麥克風再說一次，或改用打字。'],
  unclear: ['沒聽清楚', '再說一次，或改用打字。'],
  inapp: ['這個 App 內建的瀏覽器不能用語音', '請用 Safari 或 Chrome 開啟本站，或直接打字。'],
  insecure: ['這個連線不能用麥克風', '請用 https 開頭的網址開啟本站，或直接打字。'],
  nomedia: ['這個瀏覽器不能錄音', '請更新系統或改用 Safari、Chrome，或直接打字。'],
  unsupported: ['這個瀏覽器沒有語音辨識', '請改用 Safari 或 Chrome，或直接打字。'],
  stt_day: ['今天的語音辨識用完了', '明天恢復，現在可以打字。'],
  stt_site: ['今天全站的語音辨識用完了', '明天恢復，現在可以打字。'],
  fail: ['語音辨識暫時不能用', '請稍後再試，或直接打字。'],
};

/* 目前頁面看得到的歌名（曲繪的替代文字），給辨識當提示 */
export function hint(doc) {
  const out = [];
  try {
    const w = doc.defaultView, l = doc.querySelectorAll('img[src*="jacket"][alt]');
    for (let i = 0; i < l.length && i < 80 && out.length < 6; i++) { const r = l[i].getBoundingClientRect(), t = (l[i].alt || '').trim(); if (r.width && r.bottom > 0 && r.top < w.innerHeight && t && t.length < 40 && out.indexOf(t) < 0) out.push(t); }
  } catch (e) {}
  return out.join('\n');
}

/* 同一時間只有一個分頁（或小窗）在聽。p：2 使用者按的，搶得過來；1 等喚醒詞，看到別人在聽就讓開。
   用 localStorage 的 storage 事件通知：母頁與小窗的 iframe 之間也收得到 */
const LOCK = 'sekai-voice-lock', ME = Math.random().toString(36).slice(2); let own = 0, beat = 0; const lost = [];
const peek = () => { try { const x = JSON.parse(localStorage.getItem(LOCK) || 'null'); return x && x.id !== ME && Date.now() - x.t < 5000 ? x : null; } catch (e) { return null; } };
const mark = () => { try { localStorage.setItem(LOCK, JSON.stringify({ id: ME, t: Date.now(), p: own })); } catch (e) {} };
export function claim(p) { const x = peek(); if (x && p < 2) return false; own = p; mark(); clearInterval(beat); beat = setInterval(mark, 2000); return true; }
export function letGo(p) { if (p && p !== own) return; if (!own) return; own = 0; clearInterval(beat); try { localStorage.removeItem(LOCK); } catch (e) {} }
export const onLost = f => { lost.push(f); };
window.addEventListener('storage', e => { if (e.key !== LOCK || !own) return; const x = peek(); if (x && x.p >= own) { own = 0; clearInterval(beat); lost.forEach(f => f()); } });

let ctx = null;
/* 按下去的當下先叫：iPhone 的聲音分析器要這時候才開得起來。回傳開好的那個（即時對話 js/live.js 也用它收音與播放） */
export function prime() { try { const C = window.AudioContext || window.webkitAudioContext; if (!ctx && C) ctx = new C(); if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); } catch (e) {} return ctx; }

export const fromErr = e => { const n = (e && e.name) || ''; return n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError' ? 'denied' : n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError' ? 'nomic' : n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError' ? 'busy' : 'fail'; };
const fromSR = c => (c === 'not-allowed' || c === 'service-not-allowed' ? 'denied' : c === 'audio-capture' ? 'nomic' : c === 'network' ? (navigator.onLine === false ? 'offline' : 'fail') : c === 'no-speech' ? 'nospeech' : 'fail');

/* o：{ lang, cloud（後端有沒有啟用）, call(path, 選項), hint, max 秒, onText(字, 是不是最後), onLevel(0~1 或 null), onState('listen' 麥克風真的開了|'wait' 轉文字中), onEnd({ text } 或 { err }) }
   回 { stop()：說完了，拿結果, cancel()：不要了 }。onEnd 只叫一次。 */
export function listen(o) {
  let over = false, stream = null, rec = null, sr = null, srText = '', srErr = '', srEnd = false, timer = 0, src = null, an = null, chunks = [], voiced = false, meter = false, sent = false, cap = 0, useRec = !!o.cloud && hasRec();
  const max = Math.min(o.max || 30, 30) * 1000 - 700;
  const quitSR = () => { if (!sr) return; const x = sr; sr = null; x.onresult = x.onerror = x.onend = x.onstart = x.onaudiostart = null; try { x.abort(); } catch (e) {} };
  const free = () => {
    clearInterval(timer); clearTimeout(cap); try { if (src) src.disconnect(); } catch (e) {} src = null;
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }   // 麥克風的指示燈要跟著熄
    quitSR(); chunks = [];
  };
  const done = r => { if (over) return; over = true; document.removeEventListener('visibilitychange', away); letGo(2); lost.splice(lost.indexOf(taken), 1); free(); o.onEnd(r); };
  const cancel = () => { if (rec && rec.state !== 'inactive') { rec.onstop = null; try { rec.stop(); } catch (e) {} } done({ err: '' }); }, away = () => { if (document.hidden) cancel(); };
  const taken = () => done({ err: 'other' }); lost.push(taken); claim(2); document.addEventListener('visibilitychange', away);
  if (document.hidden) { setTimeout(cancel, 0); return { stop() {}, cancel }; }
  if (navigator.onLine === false) { setTimeout(() => done({ err: 'offline' }), 0); return { stop() {}, cancel }; }

  function startSR(only) {
    const C = SR(); if (!C || inApp()) return false; let live = false;
    const go = () => { if (live || over || !only) return; live = true; o.onState('listen'); o.onLevel(null); cap = setTimeout(stop, max); loud(); };   // 使用者按了允許、真的開始收音才算在聽
    try {
      sr = new C(); sr.lang = TAG[o.lang] || 'zh-TW'; sr.interimResults = true; sr.continuous = false; sr.maxAlternatives = 1;
      sr.onstart = sr.onaudiostart = go; sr.onresult = e => { go(); let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; srText = t.trim(); if (srText) { voiced = true; o.onText(srText, false); } };
      sr.onerror = e => { srErr = (e && e.error) || 'x'; };
      sr.onend = () => { srEnd = true; if (only) done(srText ? { text: srText } : { err: srErr === 'aborted' ? 'nospeech' : srErr ? fromSR(srErr) : 'nospeech' }); };
      sr.start(); return true;
    } catch (e) { sr = null; return false; }
  }
  async function upload() {
    if (over || sent) return; sent = true; clearInterval(timer); quitSR();
    const mime = (rec && rec.mimeType) || TYPE(), blob = new Blob(chunks, { type: mime.split(';')[0] }); chunks = [];
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    if (meter && !voiced) { done({ err: 'nospeech' }); return; }   // 沒有人聲就不送：省額度，也避免辨識憑空編字
    o.onState('wait'); let r = null, code = '';
    try {
      const c = window.AbortController ? new AbortController() : null, t = c && setTimeout(() => c.abort(), 25000);
      const q = await o.call('/hi/stt?lang=' + encodeURIComponent(o.lang), { method: 'POST', signal: c ? c.signal : undefined, headers: Object.assign({ 'Content-Type': blob.type }, o.hint ? { 'X-Voice-Hint': encodeURIComponent(o.hint) } : {}), body: blob });
      clearTimeout(t); r = await q.json().catch(() => null); if (!q.ok) { code = (r && r.error) || 'fail'; r = null; }
    } catch (e) { code = navigator.onLine === false ? 'offline' : 'fail'; }
    if (over) return;
    if (r && r.text) { o.onText(r.text, true); done({ text: r.text }); } else if (srText) done({ text: srText }); else done({ err: r ? 'unclear' : SAY[code] ? code : 'fail' });   // 雲端失敗時，電腦上還有瀏覽器辨識的結果可用
  }
  function meterOn() {
    if (!ctx || ctx.state !== 'running') return;
    try { src = ctx.createMediaStreamSource(stream); an = ctx.createAnalyser(); an.fftSize = 1024; src.connect(an); meter = true; } catch (e) { an = null; }
  }
  function watch() {
    const t0 = Date.now(), b = new Uint8Array(1024); let floor = 0.01, up = 0, last = 0, seen = false, dead = false;
    timer = setInterval(() => {
      const now = Date.now(), ms = now - t0; let v = null;
      if (!an && !dead) meterOn();
      if (an) {
        an.getByteTimeDomainData(b); let s = 0, any = false; for (let i = 0; i < b.length; i++) { const x = (b[i] - 128) / 128; if (x) any = true; s += x * x; } if (any) seen = true;
        const r = Math.sqrt(s / b.length); v = Math.min(1, Math.pow(r * 6, 0.8));
        if (r < floor) floor = Math.max(0.002, r); else floor += (r - floor) * 0.004;   // 慢慢跟著環境音走
        if (r > Math.max(0.014, floor * 2.6)) { up++; last = now; if (up >= 3) voiced = true; } else if (now - last > 250) up = 0;
        if (!seen && ms > 1500) { dead = true; an = null; meter = false; }   // 一直是全零：分析器沒接上，不能拿來判斷有沒有說話
      }
      o.onLevel(v);
      if (voiced && last && now - last > 1200) stop();
      else if (meter && !voiced && ms > 8000) stop();
      else if (ms > (meter ? max : Math.min(max, 15000))) stop();   // 量不到音量時不會自己停，縮短上限
    }, 66);
  }
  /* 說完了：錄音與瀏覽器辨識都在這一刻停，後面說的話不收。已經收到的即時文字留著當備援 */
  function stop() {
    if (over) return;
    if (useRec) { if (!rec) { cancel(); return; } quitSR(); if (rec.state !== 'inactive') { clearInterval(timer); try { rec.stop(); } catch (e) { upload(); } } return; }   // 還沒拿到麥克風就按：當成不要了
    if (!sr) return; if (!cap) { cancel(); return; }
    clearTimeout(cap); clearInterval(timer); if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    cap = setTimeout(() => done(srText ? { text: srText } : { err: 'nospeech' }), 5000); try { sr.stop(); } catch (e) {}
  }
  /* 電腦上另外開麥克風只為了量音量；手機會搶麥克風，改用不靠音量的動畫 */
  function loud() {
    if (MOBILE || !(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) return;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(s => {
      if (over || document.hidden || stream) { s.getTracks().forEach(t => t.stop()); return; } stream = s; meterOn(); if (!an) return; const b = new Uint8Array(an.fftSize);
      timer = setInterval(() => { an.getByteTimeDomainData(b); let q = 0; for (let i = 0; i < b.length; i++) { const x = (b[i] - 128) / 128; q += x * x; } o.onLevel(Math.min(1, Math.pow(Math.sqrt(q / b.length) * 6, 0.8))); }, 66);
    }, () => {});
  }

  if (useRec) {
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(s => {
      if (over || document.hidden) { s.getTracks().forEach(t => t.stop()); cancel(); return; }
      stream = s; s.getAudioTracks().forEach(t => { t.onended = () => { if (!over && !sent) stop(); }; });
      try { rec = new MediaRecorder(s, { mimeType: TYPE(), audioBitsPerSecond: 32000 }); } catch (e) { free(); useRec = false; if (!startSR(true)) done({ err: 'fail' }); return; }
      rec.ondataavailable = e => { if (e.data && e.data.size && !over) chunks.push(e.data); };
      rec.onstop = () => { upload(); }; rec.onerror = () => done({ err: 'fail' });
      rec.start(); meterOn(); if (!MOBILE) startSR(false);
      o.onState('listen'); watch();
    }, e => done({ err: fromErr(e) }));
  } else if (!startSR(true)) setTimeout(() => done({ err: why(o.cloud) || 'unsupported' }), 0);
  return { stop, cancel };
}
export { SR };
