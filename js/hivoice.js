/* 聊天頁（整頁 /prosekai 與右下角小窗）的語音：每則回答的「唸出來」、自動唸、輸入框旁的麥克風鈕，
   以及語音助手（母頁 js/voice.js）送來的那一句要把回答一路報回去。hi.js 只留最少的掛點，主體在這裡。
   沒開語音助手也能用；沒給麥克風權限也能唸。
   v＝hi.js 的一則回答：v.m 內容、v.chat 對話、v.vo 語音助手那一句的編號（有值時由母頁負責唸，這裡不唸，免得兩邊一起出聲）。 */
import { sayParts } from './saytext.js?v=214a99afa2';
import { createSpeaker, prefs } from './speak.js?v=a1df10abcc';
import { ask, pickVoice, panel, NOTE } from './sayset.js?v=72423c6724';
import { listen, prime, why, SAY, hint } from './mic.js?v=006dc814af';

const I = { say: 'M4 10v4h4l5 4V6L8 10zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11', stop: 'M7 7h10v10H7z', mic: 'M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3zM6 11.500a6 6 0 0 0 12 0M12 17.500V21' };

/* X：hi.js 給的東西（見 hi.js 的 loadVoice） */
export function mount(X) {
  const T = X.T, h = X.h; let now = null, at = 0, vo = '', mic = null, playing = false, paused = false, quietOn = false, tell = 0, assist = false, freed = null, tn = 0, shut = null;
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/css/voice.css?v=c88e056391'; document.head.appendChild(css);

  /* ---------- 音樂讓開 ---------- */
  function quiet() {
    const on = sp.busy || !!mic; if (on !== quietOn) { quietOn = on; X.dock('hush', { on, mic: !!mic }); }
    tune(on || assist);
  }
  /* 母頁的語音助手開始用了：這裡的朗讀與收音先停，不然會邊唸邊收音；它結束前這裡也不自己開口 */
  function hold(on) { assist = on; if (on) stop(); else if (freed) freed(); quiet(); }
  function tune(on) { const M = X.music(); if (!M) return; if (on && playing) { paused = true; M.pause(); } else if (!on && paused) { paused = false; M.resume(); } }

  /* ---------- 唸 ---------- */
  const sp = createSpeaker({ call: X.raw, note: c => { if (NOTE[c]) X.warn(NOTE[c]); }, on: s => {
    if (s === 'stop') { const v = now; now = null; mark(v, false); bar(); } else { mark(now, true); bar(); }
    quiet();
  } });
  function mark(v, on) { const b = v && v.sayB; if (!b) return; const t = T(on ? '停止' : '唸出來'); b.setAttribute('aria-label', t); b.title = t; b.classList.toggle('vb-on', on); b.textContent = ''; b.appendChild(X.ic(on ? I.stop : I.say)); }
  const begin = v => { now = v; at = 0; sp.start({ chat: v.chat || X.cur(), msg: v.m.id, lang: X.lang() }); };
  async function speak(v) {
    sp.unlock(); if (now === v) { sp.stop(); return; }
    tn++; if (mic) mic.cancel(); X.dock('user');   // 語音助手正在唸的話，讓它先停
    if (assist) await new Promise(ok => { freed = ok; setTimeout(ok, 500); }); freed = null;
    const src = await pickVoice(T, sp.info); if (!src) return;
    const l = sayParts(v.m.parts, !v.live, X.lang()); if (!l.length && !v.live) { X.warn('這則回答沒有可以唸的文字'); return; }
    begin(v); sp.feed(l, !v.live); mark(v, true);
  }
  function out(v, end, o) {   // 報給母頁：句子只在變多、換狀態時送
    const l = sayParts(v.m.parts, !!end, X.lang()), k = l.length + '|' + v.act + '|' + (end ? 1 : 0); if (v.k0 === k || v.end0) return; v.k0 = k; if (end) v.end0 = 1;
    X.dock('ans', Object.assign({ id: v.vo, chat: v.chat, msg: v.m.id, list: l, act: v.act || 'think', end: end ? 1 : 0, state: end ? v.m.state || 'done' : '', note: end ? String(v.m.note || v.m.error || '').slice(0, 300) : '', code: end ? v.m.code || '' : '' }, o));
  }

  /* ---------- 輸入框上面的提示列：正在聽、正在唸 ---------- */
  const txt = h('span'), dot = h('i', { 'aria-hidden': 'true' }), set = h('button', { type: 'button', 'class': 'vs-btn', on: { click: openSet } }, '聲音設定'), halt = h('button', { type: 'button', 'class': 'vs-btn', on: { click: () => { if (mic) mic.stop(); else sp.stop(); } } }, '停止');
  const line = h('div', { 'class': 'vm', role: 'status', hidden: true }, dot, txt, set, halt), box = X.text.parentNode; box.parentNode.insertBefore(line, box);
  function bar(t, wait, open) { line.hidden = !(mic || now); if (line.hidden) return; dot.hidden = !mic; set.hidden = !!mic; line.classList.toggle('w', !!(wait || open)); txt.textContent = mic ? t || T('正在聽，說完會自動停') : T('正在唸回答'); halt.textContent = T(mic && !open ? '說完了' : '停止'); halt.disabled = !!wait; }

  /* ---------- 麥克風：文字填進輸入框，使用者看過再送 ---------- */
  const mb = h('button', { type: 'button', 'class': 'ib', id: 'mic', 'aria-label': '用說的輸入', title: '用說的輸入', on: { click: talk } }, X.ic(I.mic)); X.sw.parentNode.insertBefore(mb, X.sw);
  async function talk() {
    if (mic) { mic.stop(); return; }
    const my = ++tn, off = () => my !== tn || !X.shown();   // 每次等完都再看一次：小窗關了、切走了，就不可以再打開麥克風
    prime(); sp.stop(); X.dock('user');
    const z = await Promise.race([sp.info(), new Promise(ok => setTimeout(() => ok({}), 3000))]); if (off()) return;
    const w = why(!!z.stt); if (w) { X.warn(SAY[w][0] + '。' + SAY[w][1]); return; }
    let ok = ''; try { ok = localStorage.getItem('sekai-mic'); } catch (e) {}
    if (ok !== '3' && (z.stt || ok !== '1')) {   // 3＝說明過錄音會送雲端、電腦上也會經過瀏覽器廠商；1＝只說明過瀏覽器內建辨識。以前的 2 少說了後半，要重新說明
      const v = await ask(T, { title: '用說的輸入', off: f => { shut = f; }, body: z.stt ? ['按下麥克風後才會錄音，說完自動停。錄音會送到 Cloudflare 轉成文字，轉完就丟，本站不存檔。', '電腦上顯示即時文字時，聲音也會經過瀏覽器廠商的語音服務。', '文字會先填進輸入框，你看過再送出。'] : ['按下麥克風後才會聽。聲音由瀏覽器廠商的語音服務辨識，本站不會收到錄音，也不存檔。', '文字會先填進輸入框，你看過再送出。'], opts: [['ok', '開始', 1], ['', '先不要']] });
      shut = null; if (v !== 'ok' || off()) return; try { localStorage.setItem('sekai-mic', z.stt ? '3' : '1'); } catch (e) {} prime();
    }
    if (mic) return;
    let doc = document; if (X.DK) try { doc = parent.document; } catch (e) {}
    mic = listen({ lang: X.lang(), cloud: !!z.stt, max: z.stt && z.stt.sec, call: X.raw, hint: hint(doc),
      onText: t => { if (mic) bar(t); }, onLevel: v => { dot.style.transform = v === null ? '' : 'scale(' + (0.6 + v * 0.9).toFixed(2) + ')'; }, onState: s => { if (mic) bar(s === 'wait' ? T('正在轉成文字') : '', s === 'wait'); },
      onEnd: r => {
        mic = null; mb.classList.remove('vb-on'); mb.setAttribute('aria-pressed', 'false'); bar(); quiet();
        if (r.text) { const a = X.text, o = a.value; a.value = (o + (o && !/\s$/.test(o) ? ' ' : '') + r.text).slice(0, 100000); X.edited(); a.focus(); } else if (r.err) X.warn((SAY[r.err] || SAY.fail).join('。'));
      } });
    mb.classList.add('vb-on'); mb.setAttribute('aria-pressed', 'true'); X.warn(''); bar(T('正在開啟麥克風，瀏覽器問到時請按「允許」'), false, true); quiet();
  }

  /* ---------- 聲音設定 ---------- */
  function openSet() {
    const from = document.activeElement, w = h('div', { 'class': 'vq' }), b = h('button', { type: 'button', 'class': 'vs-btn pri' }, '完成'), host = h('div'), a = h('div', { 'class': 'vq-in', role: 'dialog', 'aria-modal': 'true', 'aria-label': '聲音設定' }, h('h2', null, '聲音設定'), host, h('div', { 'class': 'vq-b' }, b));
    const end = () => { document.removeEventListener('keydown', key, true); if (now === null) sp.stop(); w.parentNode.removeChild(w); try { from.focus(); } catch (e) {} }, key = e => { if (e.key === 'Escape' && !document.querySelector('.vq ~ .vq')) { e.stopPropagation(); end(); } };
    b.addEventListener('click', end); w.addEventListener('click', e => { if (e.target === w) end(); }); document.addEventListener('keydown', key, true);
    w.appendChild(a); document.body.appendChild(w); b.focus(); panel(host, { T, lang: X.lang(), speaker: sp, reply: false });
  }
  const sb = h('button', { type: 'button', id: 'sayset', on: { click: () => { X.drawer(false); openSet(); } } }, X.ic(I.say), h('span', null, '聲音設定')); X.side.parentNode.insertBefore(sb, X.side.nextSibling);

  const stop = () => { tn++; if (shut) shut(); sp.stop(); if (mic) mic.cancel(); };
  window.addEventListener('pagehide', stop); document.addEventListener('visibilitychange', () => { if (document.hidden) { tn++; if (mic) mic.cancel(); } });   // 看不到畫面就不收音
  return {
    stop, hold,
    /* 使用者送出新訊息：正在唸的都停。不是語音助手送的，也要通知它 */
    fresh() { stop(); if (!vo) X.dock('user'); sp.unlock(); },
    get want() { return vo; }, set want(id) { vo = id || ''; },
    take(v) { v.vo = vo; vo = ''; },
    tool(v, end, first) { const b = v.sayB = h('button', { type: 'button', 'class': 'ib', on: { click: () => speak(v) } }); end.insertBefore(b, first ? first.nextSibling : null); mark(v, now === v); },
    tick(v, end) {
      const t = Date.now(); if (!end && t - tell < 200) return; tell = t;
      if (v.vo) { out(v, end); return; }
      if (now !== v && (end ? !v.auto : true) && !(prefs().auto && !v.auto && (v.live || end))) return;
      const l = sayParts(v.m.parts, !!end, X.lang());
      if (now !== v) { if (assist) v.auto = 1; if (v.auto || !l.length || mic) return; v.auto = 1; begin(v); }
      sp.feed(l, !!end);
    },
    /* 沒等到串流的結尾，改用存檔 */
    settled(v, d) { const m = ((d && d.msgs) || []).filter(x => x.role === 'assistant').pop(); if (m) { v.m = m; if (v.vo) out(v, true); else if (now === v) sp.feed(sayParts(m.parts, true, X.lang()), true); } },
    off(v) { if (v && v.vo) out(v, true, { state: 'off' }); stop(); },
    fail(v, e) { const id = (v && v.vo) || vo; vo = ''; if (id && !(v && v.end0)) { if (v) v.end0 = 1; X.dock('ans', { id, list: [], act: '', end: 1, state: 'error', note: (e && e.message) || '', code: (e && e.code) || '' }); } },
    music(on) { playing = on; if (on && (quietOn || assist)) tune(true); },
  };
}
