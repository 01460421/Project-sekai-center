/* 把字唸出來。聊天頁（js/hivoice.js）與語音助手（js/voice.js）共用。
   發聲分兩層，呼叫的人只認 createSpeaker()：
   - 自然語音：後端 worker/src/tts.js（Google）。只送「哪則回答、第幾句」，不送文字。
   - 裝置語音：瀏覽器的 speechSynthesis。自然語音沒啟用、額度用完、斷線時接手，同一則回答從那一句接著唸。
   邊產生邊唸：句子一到就排進來，先抓下一句，中間才不會停頓。
   iPhone／iPad 要在使用者按下去的當下播過一次才能出聲，所以每個按鈕都先叫 unlock()。 */
const LS = 'sekai-say', LANGS = { 'zh-TW': /^(zh|cmn)[-_](hant[-_])?tw/i, 'zh-CN': /^(zh|cmn)[-_](hans[-_])?cn/i, ja: /^ja/i, en: /^en/i }, TAG = { 'zh-TW': 'zh-TW', 'zh-CN': 'zh-CN', ja: 'ja-JP', en: 'en-US' };

/* src：google 自然語音／device 裝置語音／''＝還沒問過；auto：打字聊天自動唸；reply：用說的問時自動唸 */
export function prefs() {
  let p = null; try { p = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) {}
  p = p && typeof p === 'object' ? p : {}; const n = (v, a, b, d) => (typeof v === 'number' && v >= a && v <= b ? v : d), o = v => (v && typeof v === 'object' ? v : {});
  return { src: p.src === 'google' || p.src === 'device' ? p.src : '', auto: p.auto === 1 ? 1 : 0, reply: p.reply === 0 ? 0 : 1, rate: n(p.rate, 0.5, 2, 1), vol: n(p.vol, 0, 1, 1), g: o(p.g), d: o(p.d) };
}
export function setPrefs(x) { const p = Object.assign(prefs(), x); try { localStorage.setItem(LS, JSON.stringify(p)); } catch (e) {} return p; }

/* ---------- 裝置語音 ---------- */
const syn = () => { try { return window.speechSynthesis && window.SpeechSynthesisUtterance ? window.speechSynthesis : null; } catch (e) { return null; } };
/* 清單常常要等一下才有；等不到就當沒有，不可以假裝會唸 */
export function voices() {
  const s = syn(); if (!s) return Promise.resolve([]);
  const get = () => { try { return Array.prototype.slice.call(s.getVoices() || []); } catch (e) { return []; } };
  if (get().length) return Promise.resolve(get());
  return new Promise(ok => { let n = 0; const t = setInterval(() => { if (get().length || ++n > 15) { clearInterval(t); ok(get()); } }, 100); });
}
/* 同一種語言裡挑比較自然的：名字帶「增強、高品質、自然、線上」的優先，搞怪聲與老式合成聲放最後 */
const good = v => { const n = v.name + ' ' + (v.voiceURI || ''); return (/natural|neural|premium|siri/i.test(n) ? 8 : /enhanced|增強|优化|高品質|高质量|拡張/i.test(n) ? 6 : /google|online/i.test(n) ? 4 : 0) - (/eloquence|espeak|compact|albert|bad news|bells|boing|bubbles|cellos|jester|organ|superstar|trinoids|whisper|wobble|zarvox|\b(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i.test(n) ? 5 : 0) + (v.default ? 1 : 0); };
export function voicesFor(list, lang) { return list.filter(v => LANGS[lang].test(v.lang || '')).sort((a, b) => good(b) - good(a)); }
function choose(list, lang, p) {
  const l = voicesFor(list, lang), kept = l.filter(v => v.voiceURI === p.d[lang])[0]; if (kept || l[0]) return kept || l[0];
  return lang === 'zh-TW' || lang === 'zh-CN' ? voicesFor(list, lang === 'zh-TW' ? 'zh-CN' : 'zh-TW')[0] || null : null;   // 都是國語，沒有對應的聲音時互相代替；廣東話不行
}

/* 試聽的句子 */
export const TRY = { 'zh-TW': '你好，這是裝置語音的試聽。', 'zh-CN': '你好，这是设备语音的试听。', ja: 'こんにちは。端末の音声の試し聞きです。', en: 'Hello, this is a preview of the device voice.' };

let hush = null;
function silence() {
  if (hush) return hush;
  const n = 400, b = new ArrayBuffer(44 + n), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return (hush = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })));
}

/* o.call(path, 選項)：帶登入身分的 fetch；o.on(狀態, 第幾句)：wait 準備中／play 唸這一句／stop 停了或唸完了；o.note(代號)：要跟使用者說的事 */
export function createSpeaker(o) {
  const A = new Audio(); let info = null, infoAt = 0, cur = null, gen = 0, unlocked = false, cloudOff = 0, mine = false;
  A.preload = 'auto';
  const getInfo = () => { if (info && Date.now() - infoAt < 300000) return info; infoAt = Date.now(); return (info = o.call('/hi/voice', {}).then(r => (r.ok ? r.json() : {})).catch(() => { infoAt = 0; return {}; })); };
  function quiet() {
    A.onended = A.onerror = A.onplaying = null; try { A.pause(); } catch (e) {}
    const s = syn(); if (s && mine) { mine = false; try { s.cancel(); } catch (e) {} }   // 別的視窗正在唸的不要一起停掉
  }
  function end(why) { const c = cur; if (!c) return; cur = null; gen++; quiet(); if (c.ctl) c.ctl.abort(); Object.keys(c.got).forEach(k => c.got[k].then(u => { if (u) URL.revokeObjectURL(u); }, () => {})); o.on('stop', -1, why || 'stop'); }
  async function fetchSay(c, i) {
    const x = c.list[i], p = prefs(), r = await o.call(c.path || '/hi/chats/' + c.chat + '/say', { method: 'POST', signal: c.ctl && c.ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c.path ? { lang: x.l, voice: p.g[x.l] } : { msg: c.msg, i, h: x.h, lang: c.lang, voice: p.g[x.l] }) });
    if (!r.ok) { const e = await r.json().catch(() => null); throw Object.assign(new Error('say'), { code: (e && e.error) || 'http', status: r.status }); }
    return URL.createObjectURL(await r.blob());
  }
  const want = (c, i) => { if (!c.got[i] && c.list[i]) { c.got[i] = fetchSay(c, i); c.got[i].catch(() => {}); } return c.got[i]; };
  const next = c => { if (cur !== c) return; c.i++; c.on = false; pump(); };
  function pump() {
    const c = cur; if (!c || c.on || !c.ready) return;
    if (c.i >= c.list.length) { if (c.done) end('end'); return; }
    c.on = true; if (c.cloud) byCloud(c, c.i); else byDevice(c, c.i);
  }
  async function byCloud(c, i) {
    const g = gen; let u = null, err = null;
    if (!c.said) o.on('wait', i);
    try { u = await want(c, i); } catch (e) { err = e; }
    if (g !== gen || cur !== c) return;
    if (err) {
      if (err.status === 404) { byDevice(c, i); return; }   // 只有這一句後端對不上，下一句再試
      c.cloud = false; cloudOff = Date.now() + (/^tts_(day|month|off|key)$/.test(err.code) ? 600000 : 30000);
      if (/^tts_(day|month)$/.test(err.code)) o.note(err.code);   // 沒啟用、壞掉都安靜換裝置語音；額度用完才說一聲
      byDevice(c, i); return;
    }
    want(c, i + 1);
    const p = prefs(); let t = 0;
    const fin = ok => { clearTimeout(t); if (g !== gen || cur !== c) return; A.onended = A.onerror = A.onplaying = null; URL.revokeObjectURL(u); delete c.got[i]; if (ok) next(c); else { c.cloud = false; byDevice(c, i); } };
    A.onended = () => fin(true); A.onerror = () => fin(false); A.onplaying = () => { clearTimeout(t); if (g === gen) { c.said = true; o.on('play', i); } };
    A.src = u; A.volume = p.vol; A.defaultPlaybackRate = A.playbackRate = p.rate; A.muted = false;
    t = setTimeout(() => fin(false), 6000);
    const r = A.play(); if (r && r.catch) r.catch(e => { if (e && e.name === 'NotAllowedError' && g === gen && cur === c) { clearTimeout(t); o.note('tap'); end('blocked'); } else if (e && e.name !== 'AbortError') fin(false); });
  }
  async function byDevice(c, i) {
    const g = gen, s = syn(), x = c.list[i], p = prefs(), v = s && choose(await voices(), x.l, p);
    if (g !== gen || cur !== c) return;
    if (!v) { if (c.none !== x.l) { c.none = x.l; o.note('none:' + x.l); } if (c.i + 1 >= c.list.length && c.done) end('none'); else next(c); return; }   // 沒有這種語言的聲音：說清楚、跳過，字都在畫面上
    const u = new SpeechSynthesisUtterance(x.t); let t = 0, on = false;
    u.voice = v; u.lang = v.lang || TAG[x.l]; u.rate = p.rate; u.volume = p.vol;
    const fin = ok => { clearTimeout(t); if (g !== gen || cur !== c || c.i !== i) return; if (ok) next(c); else { o.note('mute'); end('mute'); } };
    u.onstart = () => { on = true; clearTimeout(t); if (g === gen) { c.said = true; o.on('play', i); t = setTimeout(() => fin(true), 4000 + x.t.length * 600 / p.rate); } };   // 有的裝置唸完不會通知
    u.onend = () => fin(true); u.onerror = e => { if (!/interrupted|canceled/.test((e && e.error) || '')) fin(on); };
    c.u = u;   // 留著參照：Chrome 會把唸到一半的物件回收，結果收不到結束通知
    mine = true; try { s.resume(); s.speak(u); } catch (e) { fin(false); return; }
    t = setTimeout(() => fin(false), 4000);
  }
  return {
    info: getInfo,
    /* 一定要在 click／pointerup 的當下叫 */
    unlock() {
      if (unlocked || cur) return; unlocked = true;
      try { A.src = silence(); const p = A.play(); if (p && p.catch) p.catch(() => { unlocked = false; }); } catch (e) { unlocked = false; }
      const s = syn(); if (s) try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; s.speak(u); s.getVoices(); } catch (e) {}
    },
    /* c＝{ chat, msg, lang }；path 有給就是試聽 */
    start(c) {
      end('new'); const x = cur = { chat: c.chat, msg: c.msg, lang: c.lang, path: c.path, list: [], i: c.i || 0, got: {}, done: false, on: false, ready: false, cloud: false, said: false, ctl: window.AbortController ? new AbortController() : null };
      const p = prefs(), want1 = c.src || p.src;
      (want1 === 'google' && Date.now() > cloudOff ? getInfo() : Promise.resolve({})).then(z => { if (cur !== x) return; x.cloud = !!z.tts; x.ready = true; pump(); });
      return x;
    },
    /* 句子只會變多；done＝不會再有了 */
    feed(list, done) { const c = cur; if (!c) return; if (list.length >= c.list.length) c.list = list; c.done = !!done; if (c.ready && c.cloud && c.on) want(c, c.i + 1); pump(); },
    stop() { end('stop'); },
    get cur() { return cur; }, get busy() { return !!cur; },
  };
}
