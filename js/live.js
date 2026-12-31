/* 即時對話：設定裡選了才載（js/voice.js）。說話時聲音即時送到後端 worker/src/live.js，由它轉給 Google，回答的聲音直接播。
   這裡只有流程：連線、字幕、剩餘時間、工具、打斷、結束後怎麼說。收音與播放在 js/liveaudio.js，畫面在 js/voiceui.js。
   - 按了才連線；等喚醒詞時不連線、不送聲音。切到背景、離開頁面、按停止就關麥克風並斷線（js/voice.js 叫 stop）。
   - 時間與額度由後端算，這裡只顯示。
   - 會改資料的動作一律走站上的確認卡（js/hidock.js），這裡沒有任何一條路可以替使用者按。
   - 字幕與工具結果是外來文字：只當文字顯示，不寫紀錄、不存檔。 */
import { openAudio } from './liveaudio.js?v=768171d1fc';
import { claim, letGo, onLost, fromErr, SAY } from './mic.js?v=3b20ff77c4';

const BRIDGE = ['get_borders', 'get_my_status', 'get_songs', 'get_calendar', 'predict_card_rerun', 'search_tutorial', 'search_anything'], PAGE = ['page_read', 'page_act'];
const NOW = () => Date.now(), REFUSE = {
  login: ['登入後才能使用即時對話', ''], qq: ['QQ 帳號還不能使用即時對話', '請先綁定 Discord 或 Google 帳號。'], region: ['你目前的地區不能使用即時對話', ''],
  many: ['今天開始太多次了', '明天可以再用即時對話。'], other: ['另一個分頁正在即時對話', '一次只能有一個。要在這裡說話，再按一次。'], card: ['確認畫面開太久，已結束', ''],
};
const DOWN = ['即時對話暫時不能用', '請稍後再試，或先用一般語音助手。'], NONET = ['目前沒有網路', '連上網路後再試一次。'];
const HUSH = 18000, ZERO = 3000;   // 後端每 10 秒左右會報一次剩餘時間：這麼久沒收到任何東西就是斷了；倒數到 0 後再等多久

/* o：{ app, S 畫面, T, lang(), url, info() 能不能用, prime() 開聲音, agree(說明, 交出收掉視窗的方法) 問使用者, vol(), dock() 小窗, chat(從哪叫的, 字) 改用一般語音助手, close() 收起來, block(原因), wait(從哪叫的) 要不要等手指放開, music() 看看是不是又開始播音樂了 } */
export function createLive(o) {
  const S = o.S, T = o.T, app = o.app; let A = null, no = 0, seq = 0;   // A：現在這一次對話
  const again = () => start('tap'), say = m => { if (A && A.ws && A.ws.readyState === 1) A.ws.send(JSON.stringify(m)); };
  onLost(() => { if (A) { end(); refuse('other'); } });
  window.addEventListener('offline', () => { if (A) { end(); fail(NONET, 2); } });

  /* ---------- 開始 ---------- */
  async function start(from, text) {
    if (A) { if (A.ready && text) say({ t: 'say', text }); else tap(); return; }
    const my = ++no, off = () => my !== no || document.hidden, c = A = { text: text || '', me: '', ai: '', left: 0, at: NOW(), sent: NOW(), calls: {}, echo: 0, warn: 0 };
    let ctx = o.prime(); S.music(true); S.show('think', { h: '連線中' });
    if (navigator.onLine === false) { end(); fail(NONET, 2); return; }
    const z = await o.info(); if (off()) return;
    if (!z) { end(); lost(); return; }
    if (!z.on) { end(); o.chat(from, text); return; }
    if (!z.ok) { end(); if (z.why === 'day' || z.why === 'month') used(z.why); else refuse(z.why); return; }
    if (!o.agreed()) { S.hide(); const y = await o.agree(z, f => { c.unask = f; }); c.unask = null; if (off()) return; if (!y) { o.close(); return; } ctx = o.prime(); S.music(true); S.show('think', { h: '連線中' }); }
    claim(2); let au = null; const slow = setTimeout(() => { if (A === c) S.show('think', { h: '等待麥克風權限', p: T('瀏覽器問能不能用麥克風時，請按「允許」'), dim: true }); }, 900);
    try {
      au = await openAudio(ctx, { vol: o.vol(), half: () => c.half, off, onMic: f => { c.cut = f; }, onLevel: v => { if (A === c && c.ready) S.level(v); }, onIdle: () => { if (A === c && !c.card && !c.gen) listen(); },
        onLost: () => { if (A === c) { end(); fail(['麥克風中斷了', '可能有別的程式正在用，關掉後再試一次。']); } },
        onChunk: b => { if (A !== c || !c.ready || c.card || (c.half && au.busy) || c.ws.readyState !== 1 || c.ws.bufferedAmount > 1e5) return; c.ws.send(b); c.sent = NOW(); } });
    } catch (e) {
      clearTimeout(slow); if (off()) return; end();
      if (e && e.tap) S.show('error', { h: '再按一次就開始', p: T('瀏覽器要你親手按過才會開聲音。'), acts: [['開始', again]] });
      else { const k = fromErr(e); if (k === 'denied' && o.wait(from)) return; fail(SAY[k] || SAY.fail, 1); }
      return;
    }
    clearTimeout(slow); if (off()) { au.close(); return; }
    c.au = au; S.show('think', { h: '連線中' }); connect(c); let n = 0; c.beat = setInterval(() => { o.music(); if (++n % 4 === 0) beat(c); }, 250);
  }
  function connect(c) {
    const ws = c.ws = new WebSocket(o.url), mine = () => A === c && c.ws === ws; let bye = null; const slow = setTimeout(() => { if (mine() && !c.ready) over(c, null); }, c.back ? 12000 : 30000);   // 重連時麥克風還開著，不要等太久
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { if (!mine()) { ws.close(); return; } const p = app.state.page; ws.send(JSON.stringify({ t: 'start', v: 1, lang: o.lang(), char: char(), page: p ? { id: p, srv: app.SRV === 'jp' ? 'jp' : 'tw' } : undefined })); };
    ws.onmessage = e => {
      if (!mine()) return; c.got = NOW(); if (typeof e.data !== 'string') { voice(c, e.data); return; }
      let m = null; try { m = JSON.parse(e.data); } catch (x) {} if (!m || typeof m !== 'object') return;
      if (m.t === 'bye') { clearTimeout(slow); bye = m; over(c, m); } else hear(c, m);
    };
    ws.onclose = () => { clearTimeout(slow); if (mine() && !bye) over(c, null); };
  }
  const char = () => { let k = ''; try { k = localStorage.getItem('hi-char') || ''; } catch (e) {} return /^[\w-]{1,40}$/.test(k) ? k : ''; };

  /* ---------- 收到的訊息 ---------- */
  function hear(c, m) {
    const s = typeof m.s === 'string' ? m.s : '';
    if (m.t === 'ready') {
      c.ready = true; time(c, m.left);
      if (c.text) { c.me = c.text; say({ t: 'say', text: c.text.slice(0, 500) }); c.text = ''; c.heard = NOW(); }
      listen(); if (c.back) S.note('已重新連線，前面說的話接不回來');
    } else if (m.t === 'me') { c.me = s; c.ai = c.au.playing ? c.ai : ''; c.heard = NOW(); c.spoke = true; if (S.st === 'listen' && !c.shown) S.text(s, false, true); else if (S.st === 'listen') listen(); }
    else if (m.t === 'ai') { if (c.skip) return; c.ai = s; c.heard = 0; if (S.st === 'speak') S.text(s, false, true); }
    else if (m.t === 'cut') {
      /* 才剛開口就被打斷、又沒聽到使用者說什麼：多半是喇叭的聲音跑進麥克風。兩次就改成輪流說話 */
      const n = c.au.clear(); c.gen = c.skip = false; if (n >= 0 && n < 1500 && !c.spoke && ++c.echo >= 2 && !c.half) { c.half = true; S.note('喇叭聲音太大，改成按彩球打斷', 12000); } if (c.spoke) c.ai = ''; listen();
    } else if (m.t === 'end') { const p = c.gen; c.gen = c.skip = false; c.au.end(); if (p && !c.au.playing && !c.card) listen(); }
    else if (m.t === 'left') time(c, m.s);
    else if (m.t === 'call') run(c, m);
    else if (m.t === 'uncall') [].concat(m.ids || []).forEach(k => drop(c, String(k)));
  }
  function voice(c, b) {
    if (!c.ready || c.skip) return; if (!c.gen) c.spoke = false; c.gen = true; c.heard = 0; c.au.play(b);
    if (S.st !== 'speak' && !c.card) S.show('speak', { h: '回答中', p: c.ai, q: c.me });
  }
  function listen() {
    const c = A; if (!c || !c.ready || c.card) return; c.shown = !!c.ai;
    if (Object.keys(c.calls).length) { S.show('think', { h: '查資料中', p: c.me }); return; }
    S.show('listen', c.ai ? { h: '聆聽中，可以接著說', p: c.ai, q: c.me, orb: '聆聽中' } : { h: '聆聽中', p: c.me || T('請說，說完會自動回答'), dim: !c.me, orb: '聆聽中' });
  }
  /* 按彩球：正在回答就打斷。後端還在送的這一輪，剩下的也丟掉 */
  function tap() { const c = A; if (!c || !c.ready || c.card) return; if (c.au.playing || c.gen) { c.au.clear(); c.skip = c.gen; c.gen = false; c.ai = ''; listen(); } else S.note('直接說就可以，說完會自動回答'); }

  /* ---------- 剩餘時間 ---------- */
  function time(c, s) { c.left = Math.max(0, +s || 0); c.at = NOW(); c.zero = 0; show(c); }
  const rest = c => Math.max(0, Math.ceil(c.left - (c.card ? 0 : (NOW() - c.at) / 1000)));
  function show(c) { const s = rest(c), k = s <= 15 ? 2 : s <= 60 ? 1 : 0; S.left(s, k > 0); if (k > c.warn) { c.warn = k; S.note(k === 2 ? '剩 15 秒' : '剩 1 分鐘'); } }
  function beat(c) {
    if (A !== c || !c.ready) return; const n = NOW(); show(c);
    /* 線可能已經斷了，瀏覽器卻不知道：不可以讓使用者一直對著沒有人的麥克風說話 */
    if (n - c.got > HUSH) { over(c, null); return; }
    if (rest(c)) c.zero = 0; else if (!c.zero) c.zero = n; else if (n - c.zero >= ZERO) { end(); one(); return; }
    if (n - c.sent > 4000) { say({ t: 'hi' }); c.sent = n; }   // 沒在送聲音時也要讓後端知道還在
    if (c.heard && n - c.heard > 8000 && S.st === 'listen') { c.heard = 0; S.note('沒聽清楚的話，再說一次'); }
  }

  /* ---------- 工具 ---------- */
  async function run(c, m) {
    const id = String(m.id), name = String(m.name), x = c.calls[id] = { key: 'live' + no + '-' + (++seq), page: PAGE.indexOf(name) >= 0 }, on = () => A === c && c.calls[id] === x; let r;   // 後端的編號每次連線從頭算，小窗會記住做過的編號，所以另外編
    c.heard = 0; if (!c.au.playing && !c.card) listen();
    try {
      if (x.page) { const d = await o.dock(); if (!on()) return; r = await d.voice.run(name, m.input, x.key); } else if (BRIDGE.indexOf(name) >= 0) { const w = await bridge(); if (!on()) return; r = await w.run(name, m.input, x.key); } else throw new Error('unknown tool');
    } catch (e) { r = { output: JSON.stringify({ error: (e && e.message) || 'failed' }), is_error: true }; }
    if (!on()) return; delete c.calls[id];
    let out = String(r.output || ''), ok = !r.is_error; if (name === 'page_act') try { if (JSON.parse(out).stopped) ok = false; } catch (e) { ok = false; }   // 做到一半被取消也算沒做完
    let s = ''; for (let n = 7000; ; n = n >> 1) { s = JSON.stringify({ t: 'result', id, ok, out: out.length > n ? out.slice(0, n) + '…(truncated)' : out }); if (s.length < 16000) break; }   // 後端一則最多收 16 KB
    if (!c.ws || c.ws.readyState !== 1) return; c.ws.send(s); c.sent = NOW(); if (!c.au.playing && !c.card) listen();
  }
  function drop(c, id) { const x = c.calls[id]; if (!x) return; delete c.calls[id]; if (x.page && app._dock && app._dock.voice) app._dock.voice.cancel(x.key); if (A === c && !c.au.playing && !c.card) listen(); }
  /* 站上計算工具：跟聊天頁一樣用看不見的同源頁面跑（js/hibridge.js），第一次用到才開，結束就收掉 */
  let br = null;
  function bridge() {
    if (br) return br.p; const f = document.createElement('iframe'), wait = {}, b = br = { f, p: null, off() { window.removeEventListener('message', on); f.remove(); if (br === b) br = null; Object.keys(wait).forEach(k => wait[k]({ output: '{"error":"cancelled"}', is_error: true })); } }; let go = null;
    function on(e) { const d = e.data; if (e.origin !== location.origin || e.source !== f.contentWindow || !d || d.hi !== 1) return; if (d.type === 'ready') go({ run: (name, input, id) => new Promise(ok => { wait[id] = ok; f.contentWindow.postMessage({ hi: 1, type: 'run', id, name, input: input || {} }, location.origin); }) }); else if (d.type === 'result' && wait[d.id]) { const g = wait[d.id]; delete wait[d.id]; g(d); } }
    window.addEventListener('message', on); f.className = 'vo-br'; f.tabIndex = -1; f.title = T('站上工具'); f.setAttribute('aria-hidden', 'true'); f.src = '/app.html?hibridge=1'; document.body.appendChild(f);
    return (b.p = new Promise((ok, bad) => { go = ok; setTimeout(() => bad(new Error('timeout')), 25000); }));
  }
  /* 確認卡開關（js/voice.js 轉來）：開著時不送聲音、不播，時間也停 */
  function card(on) {
    const c = A; if (!c || !c.ready || !!c.card === !!on) return;
    if (on) c.left = Math.max(0, c.left - (NOW() - c.at) / 1000); c.at = NOW(); c.card = !!on; say({ t: 'card', on: !!on }); c.sent = NOW(); c.au.hold(!!on);
    if (on) S.show('think', { h: '請在畫面上確認', p: T('這個動作要你親手按「執行」才會做'), dim: true }); else if (c.au.playing) S.show('speak', { h: '回答中', p: c.ai, q: c.me }); else listen();
  }

  /* ---------- 結束 ---------- */
  function end() {
    no++; const c = A; A = null; if (!c) return; clearInterval(c.beat);
    if (c.unask) c.unask(); if (c.cut) c.cut(); if (c.au) c.au.close(); Object.keys(c.calls).forEach(k => drop(c, k)); if (br) br.off();
    if (c.ws) { try { if (c.ws.readyState === 1) c.ws.send('{"t":"bye"}'); c.ws.close(); } catch (e) {} } letGo(2);
  }
  /* 對方結束或斷線。只自動重連一次 */
  function over(c, m) {
    const why = m ? String(m.why) : 'net';
    if ((m ? m.retry === true : c.ready) && !c.back) {
      c.back = true; c.ready = c.gen = c.skip = c.card = false; c.me = c.ai = ''; c.heard = 0; c.au.clear(); c.au.hold(false); Object.keys(c.calls).forEach(k => drop(c, k)); try { c.ws.close(); } catch (e) {} c.ws = null;
      S.show('think', { h: '重新連線中' }); setTimeout(() => { if (A === c) connect(c); }, 1000); return;
    }
    end();
    if (why === 'stop') o.close(); else if (why === 'idle') { o.close(); S.tip('一段時間沒有說話，已自動結束'); }
    else if (why === 'day' || why === 'month') used(why); else if (why === 'one') one();
    else if (why === 'off') { o.block('off'); S.show('error', { h: '即時對話目前沒有開放', acts: [chatB] }); } else if (REFUSE[why]) refuse(why); else lost();
  }
  function one() { S.show('done', { h: '這次的即時對話到時間了', p: T('要接著說，再開始一次。'), acts: [['再說一次', again]] }); }
  function lost() { if (navigator.onLine === false) fail(NONET, 2); else fail(DOWN); }
  const chatB = ['改用一般語音助手', () => o.chat('tap')];
  /* only：1 麥克風的問題，給輸入框改用打字（js/voice.js 會送去一般語音助手）；2 沒有網路，換哪一種都不能用 */
  function fail(m, only) { S.show('error', { h: m[0], p: T(m[1]), acts: only ? [['再試一次', again]] : [['再試一次', again], chatB], type: only === 1 }); }
  function refuse(why) { if (/^(login|qq|region|many)$/.test(why)) o.block(why); const m = REFUSE[why] || DOWN; S.show('error', { h: m[0], p: m[1] && T(m[1]), acts: why === 'other' || why === 'card' ? [['再說一次', again]] : [chatB] }); }
  /* 用完：說清楚，要按了才打開麥克風 */
  function used(why) { o.block(why); S.show('done', { h: why === 'day' ? '今天的即時對話用完了' : '全站本月的即時對話用完了', p: T('已改用一般語音助手。'), acts: [['繼續說', () => o.chat('tap')]] }); }
  return { start, card, stop: end, get on() { return !!A; } };
}
