/* 語音助手：設定裡開了才載（js/gx.js 的 voSync），預設關。
   兩種叫法可以各自開：長駐（彩球一直在，點一下說話）、長按右下角的 AI 鈕約 0.5 秒（電腦另有快速鍵）。長駐還可以另外開「持續聆聽喚醒詞」。
   設定裡可以把「一問一答」換成「即時對話」（js/live.js，選了才載）：聲音即時送到後端轉給 Google，邊說邊答。下面說的是一問一答。
   流程：聽（js/mic.js）→ 即時文字 → 送進右下角小窗的同一個 AI 對話（js/hidock.js 的 voice，身分、額度、工具、確認卡都一樣）→ 唸出來（js/speak.js）。
   - 開某一頁、停止這類清楚的指令在這裡直接做，不花額度。
   - 會寫入或刪除資料的動作由確認卡把關，這裡沒有任何一條路可以替使用者按同意。
   - 在聽的時候一定看得到彩球與邊框（球被藏起來或蓋住，喚醒詞也跟著停）；切到背景、鎖定、離開頁面就停；多個分頁只有一個在聽（鎖在 js/mic.js）。
   - 等喚醒詞只用瀏覽器內建的辨識，聽到的字在這裡比對完就丟：不送本站、不送雲端辨識、不記錄。 */
import { createStage, el, isDark } from './voiceui.js?v=9c0b648d82';
import { listen, prime, why, hasSR, inApp, SAY, TAG, SR, hint, claim, letGo, onLost } from './mic.js?v=3b20ff77c4';
import { createSpeaker, prefs } from './speak.js?v=a1df10abcc';
import { ask, pickVoice, panel, NOTE } from './sayset.js?v=4b36d942fa';
import { STOP, WORD, heard, norm, opens } from './voicecmd.js?v=c48127b518';

const LS = 'sekai-voice', R = document.documentElement, FINE = (() => { try { return matchMedia('(hover:hover) and (pointer:fine)').matches; } catch (e) { return false; } })();
let app = null, sp = null, cfg = null, S = null;   // S：畫面（js/voiceui.js）

function load() { let c = null; try { c = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) {} c = c && typeof c === 'object' ? c : {}; return { ok: c.ok === 2 ? 2 : c.ok ? 1 : 0, stay: c.stay ? 1 : 0, hold: c.hold ? 1 : 0, wake: c.wake ? 1 : 0, live: c.live ? 1 : 0, lv: c.lv ? 1 : 0, key: c.key === 0 ? 0 : 1, more: c.more ? 1 : 0 }; }
function save(x) { cfg = Object.assign(load(), x); try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch (e) {} apply(); }
const lang = () => (/^(zh-CN|en|ja)$/.test(app.state.lang) ? app.state.lang : 'zh-TW');
const T = t => (app.tl ? app.tl(t) : t);   // 英、日先翻好；簡中由站上的 DOM 翻譯接手
const call = (p, o) => fetch(app.GAMES_API + p, Object.assign({ credentials: 'include' }, o));
const cardOn = () => !!(app._dock && app._dock.card);

/* ================= 一問一答：聽一句 → 送進聊天 → 唸 =================
   對外只有 CHAT 這幾件事；球、長按、快速鍵、喚醒詞都透過 talk 叫它。要換一種對話方式，做一個同樣形狀的物件換掉 talk 就好，畫面不用改 */
const CHAT = { start: f => wake(f), say: t => run(t), done() { if (H) H.stop(); }, again() { if (retry) wake('up'); }, stop() { quit(); halt(); }, get on() { return !!(H || opening || moreT); } };
let talk = CHAT;
/* 收著的時候重看一次現在該用哪一種；進行中不換（用完改成一問一答，就一直到收起來為止） */
const tk = () => { if (S.st === 'idle') talk = cfg.live && liveCan() && !blocked() ? LIVE : CHAT; return talk; };
/* turn、jobs：現在這一次「要聽」與「要做」的序號。每次等完都要比對，等的時候按了停止、切走了，就不可以再打開麥克風或送出 */
let H = null, retry = false, turn = 0, jobs = 0, opening = false, moreT = 0, hushed = null;
function quit() { turn++; jobs++; opening = retry = false; clearTimeout(moreT); moreT = 0; const x = H; H = null; if (x) x.cancel(); sp.stop(); }
async function wake(from) {
  if (document.hidden) return;
  if (cardOn()) { S.tip('請先在畫面上按「執行」或「取消」'); return; }
  if (app.state.page === 'karaoke') { S.tip('練歌房正在用麥克風，請離開練歌房再用語音助手'); return; }
  prime(); sp.unlock();   // iPhone 只有按下去的當下能解鎖聲音
  quit(); wakeOff(); halt();   // 開口就停掉上一則的朗讀與回答
  const my = turn, off = () => my !== turn || document.hidden, open = () => { opening = true; S.show('think', { h: '正在開啟麥克風' }); };
  open(); const z = await info(); if (off()) return;   // 等的時候又按了一次、按了停止或切走了
  const cloud = !!z.stt, w = why(cloud);
  if (w) { opening = false; fail(w); return; }   // 聽不了就先說原因，不必先問同意
  if (cfg.ok < (cloud ? 2 : 1)) {   // 同意的當時還沒有雲端辨識，後來才啟用：錄音要送去別的地方，重新說明一次
    opening = false; S.hide(); const yes = await intro(); if (off()) return; if (!yes) { wakeOn(); return; } open();
  }
  S.music(true); if (chatty) { await new Promise(ok => { hushed = ok; setTimeout(ok, 800); }); hushed = null; if (off()) return; }   // 聊天小窗正在唸：等它停好再聽，免得把自己的聲音錄進去
  const t = setTimeout(() => { if (opening && my === turn) S.show('think', { h: '等待麥克風權限', p: T('瀏覽器問能不能用麥克風時，請按「允許」'), dim: true }); }, 700);
  let me = null; const mine = () => my === turn && (!me || H === me);
  me = H = listen({ lang: lang(), cloud, max: z.stt && z.stt.sec, call, hint: songs(),
    onText: t => { if (mine()) S.text(t); }, onLevel: v => { if (mine()) S.level(v); },
    onState: s => { if (!mine()) return; opening = false; clearTimeout(t); if (s === 'wait') S.show('think', { h: '正在轉成文字', p: S.said }); else S.show('listen', { h: '聆聽中', p: T('請說，說完會自動停'), dim: true }); },   // 麥克風真的開了才說「請說」
    onEnd: r => {
      clearTimeout(t); if (!mine()) return; H = null; opening = false;
      const none = r.err === 'nospeech' || r.err === 'unclear';
      if (r.text) run(r.text); else if (r.err === 'denied' && from === 'hold' && pressing) { retry = true; S.show('think', { h: '放開後開始說', p: T('放開手指後就會開始聽'), dim: true }); } else if (!r.err || (none && from === 'more')) close(); else fail(r.err, none && from === 'word' ? 3500 : 0);   // 自己接著聽、喚醒詞叫來的：沒人說話就收起來，不要卡在錯誤卡
    } });
}
/* ================= 即時對話 =================
   主體在 js/live.js。這裡只決定要不要用它、用完了改回一問一答 */
let V = null, liveN = 0, LI = null, liAt = 0;
const LIVE = { start: f => live(f), say: t => live('word', t), done() { if (V) V.start('tap'); }, again() { if (retry) live('up'); }, stop() { liveN++; retry = false; if (V) V.stop(); }, get on() { return S.st === 'think' || !!(V && V.on); } };
const liveCan = () => !inApp() && window.isSecureContext !== false && !!(window.WebSocket && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext));
/* 能不能用。讀不到回 null */
function liveInfo(fresh) {
  if (LI && !fresh && Date.now() - liAt < 60000) return LI; liAt = Date.now();
  const get = call('/hi/live').then(r => (r.ok ? r.json() : null)).then(z => (z && z.v === 1 ? z : null)).catch(() => null);
  return (LI = Promise.race([get, new Promise(ok => setTimeout(() => ok(null), 5000))]).then(z => { if (!z) LI = null; else if (z.ok) unblock(); return z; }));
}
/* 用完、不能用的那一天不再連線，直接一問一答。換帳號、隔天、設定頁看到又能用了就恢復 */
const OFF = 'sekai-live-off', dayKey = () => new Date(Date.now() + 288e5).toISOString().slice(0, 10) + '|' + ((app.state.me && app.state.me.id) || '');
const blocked = () => { try { return localStorage.getItem(OFF) === dayKey(); } catch (e) { return false; } }, unblock = () => { try { localStorage.removeItem(OFF); } catch (e) {} };
async function live(from, text) {
  if (document.hidden) return; if (cardOn()) { S.tip('請先在畫面上按「執行」或「取消」'); return; }
  if (app.state.page === 'karaoke') { S.tip('練歌房正在用麥克風，請離開練歌房再用語音助手'); return; }
  prime(); sp.unlock(); if (V && V.on) { V.start(from, text); return; }
  quit(); wakeOff(); halt(); const my = ++liveN; S.show('think', { h: '連線中' });
  if (!V) {
    let m; try { m = await import('./live.js?v=db1e246053'); } catch (e) { if (my === liveN) S.show('error', { h: '即時對話暫時不能用', p: T('請檢查網路後再試一次。'), acts: [['再試一次', () => live('tap')], ['改用一般語音助手', () => plain('tap')]] }); return; }
    if (!V) V = m.createLive({ app, S, T, lang, url: app.GAMES_API.replace(/^http/, 'ws') + '/hi/live', info: () => liveInfo(), prime, agreed: () => !!cfg.lv, agree, vol: () => prefs().vol, chat: plain, close,
      dock: async () => { const d = await app.dockMod(); d.voice.on(onDock); return d; }, music: () => { if (app._audio && !app._audio.paused) played(); }, block: w => { LI = null; talk = CHAT; if (w !== 'off') try { localStorage.setItem(OFF, dayKey()); } catch (e) {} },
      wait: f => { if (f !== 'hold' || !pressing) return false; retry = true; S.show('think', { h: '放開後開始說', p: T('放開手指後就會開始聽'), dim: true }); return true; } });
    if (my !== liveN || document.hidden) return;
  }
  V.start(from, text);
}
/* 改用一般語音助手：到這次收起來為止 */
function plain(from, t) { if (V) V.stop(); talk = CHAT; if (t) run(t); else wake(from); }
const mins = s => String(Math.round(s / 6) / 10);
async function agree(z, off) {
  const v = await ask(T, { title: '即時對話怎麼處理你的聲音', off, body: [
    '開始後，你的聲音會即時傳到 Google 產生回答，直到你按停止、切到別的分頁或離開頁面。', '本站不存錄音，也不存對話內容。Google 會短期保留內容，用來檢查濫用。',
    T('聲音是 Google 合成的，不是角色本人。每人每天 {0} 分鐘。').replace('{0}', mins(z.day)), '需年滿 18 歲。建議戴耳機，比較不會有回音。'], opts: [['ok', '我已滿 18 歲，使用', 1], ['', '先不要']] });
  if (v !== 'ok') return false; save({ live: 1, lv: 1 }); return true;
}

/* 後端太慢就先當沒有雲端辨識，不讓使用者對著沒反應的球等 */
const info = () => Promise.race([sp.info(), new Promise(ok => setTimeout(() => ok({}), 3000))]);
const songs = () => { const l = [], n = app.state.playAbn && app.state.playerCur; if (n) l.push(String(n).slice(0, 40)); return l.concat(hint(document).split('\n')).filter((x, i, y) => x && y.indexOf(x) === i).slice(0, 6).join('\n'); };
function fail(code, ttl) {
  const m = SAY[code] || SAY.fail, again = !/^(inapp|insecure|nomedia|unsupported|stt_day|stt_site)$/.test(code);
  S.show('error', { h: m[0], p: T(m[1]), acts: again ? [['再說一次', () => wake('tap')]] : [], type: true, ttl });
}
function close() { talk.stop(); S.hide(); wakeOn(); }
/* 即時對話開始時音樂會停著，可以停好幾分鐘。途中又開始播，就是使用者想聽歌：結束對話，不要邊播邊收音 */
function played() { if (V && V.on && S.st !== 'idle') { close(); S.tip('開始播放音樂，已結束即時對話'); } }

/* ================= 做 ================= */
const NOPAGE = ['admin', 'botadm', 'hubCom'];
/* 「打開抽卡模擬」→ 頁面代號。要整個名字對得上才直接換頁，其他都交給 AI */
function pageOf(s) {
  const t = norm(s); let x = '';
  const m = opens(t);
  x = m ? m[1] : t; if (!x) return '';
  const ids = Object.keys(app.PAGES).filter(p => NOPAGE.indexOf(p) < 0), cn = app._cnOf || (v => v);
  const hit = ids.filter(p => { const n = app.PAGES[p][0]; return norm(n) === x || norm(T(n)) === x || norm(cn(n)) === x; })[0];
  if (hit) return hit; if (!m) return '';
  for (let i = 0; i < app.ALIASES.length; i++) { const r = app.ALIASES[i]; if (!Array.isArray(r) || typeof r[3] !== 'string') continue; const d = /^[a-zA-Z0-9_]+$/.exec(String(r[2] || '')); if (d && app._isPage(d[0]) && NOPAGE.indexOf(d[0]) < 0 && r[3].split('|').some(k => norm(k) === x)) return d[0]; }
  return '';
}
/* 簡中介面：說出來的是簡體，頁名是繁體，先轉一份再比 */
async function readyNames() { try { await app.loadAliases(); } catch (e) {} if (lang() === 'zh-CN' && !app._cnOf && window.OpenCC) try { const c = window.OpenCC.Converter({ from: 'twp', to: 'cn' }); app._cnOf = c; } catch (e) {} }

let Q = null;   // 現在這一題：{ id, q, chat, msg, list, end, state }
let sendT = 0, waitEnd = null, chatty = false;
function halt() { clearTimeout(sendT); if (Q && !Q.end && app._dock && app._dock.voice) app._dock.voice.stop(); if (Q) Q.dead = true; }
async function run(t) {
  t = String(t).trim().slice(0, 500); if (!t) { fail('unclear'); return; }
  if (STOP.indexOf(norm(t)) >= 0) { close(); return; }
  const my = ++jobs, off = () => my !== jobs || S.st !== 'think';
  S.show('think', { h: '想一下', p: t }); await readyNames(); if (off()) return;
  const p = pageOf(t);
  if (p) { const n = app.PAGES[p][0]; app.go(p); close(); S.tip(T('已打開') + '「' + T(n) + '」'); return; }
  let d; try { d = await app.dockMod(); } catch (e) { if (!off()) fail('fail'); return; } if (off()) return;
  d.voice.on(onDock);
  if (Q && !Q.end) { d.voice.stop(); await new Promise(ok => { waitEnd = ok; setTimeout(ok, 8000); }); waitEnd = null; if (off()) return; }   // 上一則還在收尾：等它停好再送，不然會被當成「正在回答」擋下
  const id = d.voice.send(t); Q = { id, q: t, list: [], end: false, dead: false, i: -1 };
  clearTimeout(sendT); sendT = setTimeout(() => { if (Q && Q.id === id && !Q.sent) { d.voice.stop(); Q.end = true; S.show('error', { h: 'AI 聊天載入太久', p: T('請檢查網路後再試一次，或打開聊天視窗。'), acts: [['再試一次', () => run(t)], ['打開聊天', openChat]] }); } }, 25000);
}
const openChat = () => { close(); app.loadHelp().then(() => app.hpToggle(true)).catch(() => S.tip('聊天視窗載入失敗，請檢查網路後再試')); };
/* 小窗回報的進度 */
function onDock(d) {
  if (d.type === 'card' && V && V.on) { V.card(!!d.on); return; }
  if (d.type === 'card') {   // 要改資料：停止收音與朗讀，讓使用者在畫面上按
    if (d.on) {
      if (Q && sp.cur) Q.from = sp.cur.i;   // 唸到第幾句：按完再接著唸
      const busy = S.st !== 'idle'; quit(); wakeOff(); if (busy) S.show('think', { h: '請在畫面上確認', p: T('這個動作要你親手按「執行」才會做'), dim: true });
    } else if (S.st === 'think' && Q && !Q.dead && !Q.over) { S.show('think', { h: '想一下', p: Q.q }); const l = Q.late; Q.late = null; if (l) onDock(l); else tell(); } else { if (S.st !== 'idle') S.hide(); wakeOn(); }   // 不是這一題的卡片（聊天那邊的）：收起來，不要停在「請確認」
    return;
  }
  if (d.type === 'user') { if (S.st === 'idle') return; clearTimeout(sendT); quit(); LIVE.stop(); if (Q) Q.dead = true; S.hide(); wakeOn(); return; }   // 使用者改在聊天視窗打字、按唸出來或用那邊的麥克風：這裡立刻停
  if (d.type === 'hush') { chatty = !!d.on; if (chatty) wakeOff(); else { if (hushed) hushed(); wakeOn(); } return; }   // 聊天視窗在唸或在聽：喚醒詞先停，免得把自己的聲音聽進去
  if (!Q || d.id !== Q.id) return;
  if (d.type === 'sent') { Q.sent = true; clearTimeout(sendT); if (!d.ok) { Q.end = true; openChat(); S.tip('這句先放進聊天的輸入框，請看聊天視窗的說明'); } else if (S.st !== 'idle') app._dock.voice.hold(true); return; }
  if (d.type !== 'ans') return;
  if (d.end) { Q.end = true; clearTimeout(sendT); if (waitEnd) waitEnd(); }
  if (Q.dead || S.st === 'idle' || S.st === 'listen') return;
  if (cardOn()) { Q.late = d; return; }   // 確認卡開著時不開口，按完再接
  if (Array.isArray(d.list) && d.list.length >= Q.list.length) Q.list = d.list.filter(x => x && typeof x.t === 'string' && typeof x.d === 'string'); Q.chat = String(d.chat || ''); Q.msg = String(d.msg || '');
  if (d.end && d.state !== 'done' && !(d.state === 'max' && Q.list.length)) {
    sp.stop();
    if (d.state === 'error') S.show('error', { h: '沒有拿到回答', p: String(d.note || T('請稍後再試一次。')), acts: [['再試一次', () => run(Q.q)], ['打開聊天', openChat]] });
    else if (d.state === 'refused') S.show('done', { h: '回答', p: String(d.note || T('這個問題沒有辦法回答，請換個方式問。')), q: Q.q, acts: END }); else S.hide();
    return;
  }
  tell();
}
/* 把現在有的句子唸出來（或顯示出來） */
function tell() {
  const reply = !!prefs().reply;
  if (reply && Q.list.length) {
    if (!Q.say || (Q.from >= 0 && !sp.cur)) { const i = Q.from > 0 ? Q.from : 0; Q.say = true; Q.from = -1; S.music(true); sp.start({ chat: Q.chat, msg: Q.msg, lang: lang(), i }); }
    if (sp.cur) sp.feed(Q.list, Q.end); else if (Q.end) finish();
  } else if (Q.end) finish(); else if (!reply && Q.list.length) S.show('think', { h: '回答中', p: gist(), q: Q.q });
}
/* 重點：前幾句，太長就到這裡；完整的在聊天視窗 */
const gist = () => { let s = ''; for (let i = 0; i < Q.list.length && s.length < 90; i++) s += (s && /[A-Za-z0-9.]$/.test(s) ? ' ' : '') + Q.list[i].d; return s; };
const END = [['再問一句', () => wake('tap')], ['看完整回答', openChat]];
function finish(note) {
  if (!Q || S.st === 'idle' || S.st === 'listen' || cardOn()) return; Q.over = true; const more = cfg.more && !note && !document.hidden;
  S.show('done', { h: '回答', p: gist() || T('做好了，請看畫面。'), q: note ? T(note) : Q.q, acts: END, keep: more });
  clearTimeout(moreT); moreT = more ? setTimeout(() => { moreT = 0; if (S.st === 'done') wake('more'); }, 350) : 0; if (!more) wakeOn();
}
function onSay(s, i, why2) {
  if (s === 'play') { if (Q && Q.say && S.st !== 'listen' && S.st !== 'idle' && !cardOn()) { const x = Q.list[i]; if (x) { Q.i = i; if (S.st === 'speak') S.text(x.d); else S.show('speak', { h: '回答', p: x.d, q: Q.note ? T(Q.note) : Q.q }); } } return; }
  if (s !== 'stop' || !Q || !Q.say || S.st === 'idle' || S.st === 'listen') return;
  if (why2 === 'end') finish(Q.note && Q.note !== NOTE.tap ? Q.note : ''); else if (why2 === 'blocked' || why2 === 'mute' || why2 === 'none') { if (Q.end) finish(Q.note); }
}

/* ================= 長按與快速鍵 ================= */
let lp = 0, sx = 0, sy = 0, eat = 0, pressing = false;
const fab = e => { const t = e.target; return t && t.closest && t.closest('.hp-fab'); };
function endPress() { clearTimeout(lp); lp = 0; const f = document.querySelector('.hp-fab.vo-hold'); if (f) f.classList.remove('vo-hold'); }
function bind() {
  document.addEventListener('pointerdown', e => {
    eat = 0;   // 又按了一次：不是長按放開的那一下
    const f = fab(e); if (!cfg.hold || !f || e.button || !e.isTrusted || app.state.hpOpen) return;
    sx = e.clientX; sy = e.clientY; endPress(); f.classList.add('vo-hold');
    lp = setTimeout(() => { endPress(); pressing = true; eat = Date.now(); if (app._haptic) app._haptic(15); tk().start('hold'); }, 500);
  }, true);
  document.addEventListener('pointermove', e => { if (lp && Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 10) endPress(); }, true);   // 手指滑開＝在捲動或反悔
  ['pointerup', 'pointercancel'].forEach(k => document.addEventListener(k, () => { if (lp) endPress(); if (!pressing) return; pressing = false; eat = Date.now(); prime(); sp.unlock(); talk.again(); }, true));   // 放開才算「使用者按過」：有的 iPhone 要等這一刻才准用麥克風
  /* 長按放開的那一下：AI 鈕這時已經藏起來，瀏覽器會改點到同一個位置上的別的東西（例如「停止」），所以不管點到誰都不算 */
  document.addEventListener('touchend', e => { if (eat && Date.now() - eat < 300 && e.cancelable) e.preventDefault(); }, { capture: true, passive: false });
  document.addEventListener('click', e => { if (eat && e.isTrusted && e.detail && Date.now() - eat < 900) { eat = 0; e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener('contextmenu', e => { if (cfg.hold && fab(e) && (lp || pressing)) e.preventDefault(); }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && S.st !== 'idle' && !cardOn() && !document.querySelector('.vq')) { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (cfg.hold && cfg.key && e.isTrusted && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyV' && !e.repeat) { e.preventDefault(); if (S.st === 'listen') talk.done(); else tk().start('key'); }
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { wakeOff(); if (talk.on) close(); } else wakeOn(); });   // 不看畫面是哪個樣子：正要開、正在錄、正在轉文字、等一下要接著聽，都停
  window.addEventListener('pagehide', () => { wakeOff(); close(); wakeOff(); });
  window.addEventListener('storage', e => { if (e.key === LS) { cfg = load(); apply(); } });
}

/* ================= 持續聆聽喚醒詞：只用瀏覽器內建的辨識 ================= */
let W = null, wT = 0, wBad = 0, wAt = 0, wN = 0, wSee = 0;
function wakeOff() { wN++; clearTimeout(wT); clearInterval(wSee); if (!W) return; const x = W; W = null; x.onresult = x.onerror = x.onend = null; try { x.abort(); } catch (e) {} letGo(1); S.pin(cfg.stay, W); }
function wakeOn() { clearTimeout(wT); if (W || !cfg.stay || !cfg.wake || !cfg.ok || !hasSR()) return; wT = setTimeout(wakeGo, 400); }
async function wakeGo() {
  if (W || !cfg.stay || !cfg.wake || document.hidden || S.st !== 'idle' || !S.seen() || sp.busy || chatty || cardOn() || app.state.page === 'karaoke' || navigator.onLine === false) { if (cfg.stay && cfg.wake && !document.hidden) wT = setTimeout(wakeGo, 3000); return; }
  const C = SR(), l = lang(), x = new C(), n = wN; let hit = null, t = 0;
  x.lang = TAG[l]; x.continuous = true; x.interimResults = true;
  if ('processLocally' in x && C.available) try { if (await C.available({ langs: [x.lang], processLocally: true }) === 'available') x.processLocally = true; } catch (e) {}   // 能在裝置上辨識就不要出去
  if (n !== wN || W) return; if (S.st !== 'idle' || document.hidden || !S.seen()) { wT = setTimeout(wakeGo, 3000); return; }
  if (!claim(1)) { wT = setTimeout(wakeGo, 5000); return; }   // 別的分頁在聽。上面的等待都做完才搶：搶到之後到開始聽，中間不可以再等
  const go = () => { clearTimeout(t); const r = hit; wakeOff(); hit = null; if (r && norm(r).length > 1) { prime(); tk().say(r); } else setTimeout(() => tk().start('word'), 150); };
  x.onresult = e => {
    for (let i = e.resultIndex || 0; i < e.results.length; i++) {
      const r = heard(e.results[i][0].transcript, l); if (r === null) continue;   // 沒聽到喚醒詞：這段字就此丟掉
      hit = r; clearTimeout(t); if (e.results[i].isFinal) { go(); return; } t = setTimeout(go, 1800);
    }
  };
  x.onerror = e => { const c = e && e.error; if (c === 'not-allowed' || c === 'service-not-allowed') { wBad = 99; } else if (c !== 'no-speech' && c !== 'aborted') wBad++; };
  x.onend = () => { if (W !== x) return; W = null; clearInterval(wSee); letGo(1); S.pin(cfg.stay, W); if (wBad >= 99) { save({ wake: 0 }); wBad = 0; S.tip('沒有麥克風權限，已關掉持續聆聽'); drawSet(); return; } if (Date.now() - wAt > 20000) wBad = 0; wT = setTimeout(wakeGo, Math.min(30000, 400 * Math.pow(2, wBad))); };
  W = x; wAt = Date.now(); try { x.start(); } catch (e) { W = null; letGo(1); return; } S.pin(cfg.stay, W);
  clearInterval(wSee); wSee = setInterval(() => { if (W && !S.seen()) { wakeOff(); wakeOn(); } }, 700);   // 球被視窗蓋住、藏起來：看不到就不聽，露出來再接著等
}
/* 小球旁的停止鈕：關掉持續聆聽，要使用者自己到設定再打開 */
function quietWake() { save({ wake: 0 }); drawSet(); S.tip('已停止持續聆聽，要再用請到設定打開'); }

/* ================= 設定頁 ================= */
async function intro() {
  const z = await sp.info(), v = await ask(T, { title: '語音助手怎麼處理你的聲音', body: [
    z.stt ? '點彩球、長按或說出喚醒詞之後才錄音，說完自動停。錄音會送到 Cloudflare 轉成文字，轉完就丟，本站不存檔。電腦上顯示即時文字時，聲音也會經過瀏覽器廠商的語音服務。' : '點彩球、長按或說出喚醒詞之後才開始聽。聲音由瀏覽器廠商的語音服務辨識，本站不會收到錄音，也不存檔。',
    '在聽的時候一定看得到彩球和發光的邊框，隨時可以按「停止」。切到別的分頁、鎖定螢幕或離開頁面就會停。', '你說的話會變成文字送進 PRO SEK“AI”，跟打字一樣算額度。會改動資料的動作，還是要你在畫面上親手按確認。'], opts: [['ok', '同意並開啟', 1], ['', '先不要']] });
  if (v !== 'ok') return false; save({ ok: z.stt ? 2 : 1 }); if (prefs().reply) await pickVoice(T, sp.info); return true;
}
const WHY_WAKE = '這個瀏覽器沒有內建的語音辨識，所以不能持續聆聽。等喚醒詞時的聲音不會上傳到本站或雲端，只能靠瀏覽器自己辨識。';
function drawSet() { const h = document.querySelector('#set-voice .vo-set'); if (h) { h.removeAttribute('data-l'); setRows(); } }
function setRows() {
  const host = document.querySelector('#set-voice .vo-set'); if (!host || host.getAttribute('data-l') === lang()) return; host.setAttribute('data-l', lang()); host.textContent = '';
  const box = el('div', 'vs'), voice = el('div');
  const row = (k, d, key, on, off) => {
    const r = el('div', 'vs-r'), n = el('div', 'vs-k', T(k)), b = el('button', 'vs-sw'); if (d) n.appendChild(el('small', '', T(d))); b.type = 'button'; b.setAttribute('role', 'switch'); b.setAttribute('aria-label', T(k)); b.setAttribute('aria-checked', String(!!cfg[key] && !off)); b.disabled = !!off; b.dataset.vo = key;
    /* 開麥克風的選擇只認使用者親手按的：AI 代按（程式觸發的點擊）不算 */
    b.addEventListener('click', async e => { if (!e.isTrusted) return; const v = cfg[key] ? 0 : 1; if (v && on && !(await on())) return; save({ [key]: v }); drawSet(); });
    r.appendChild(n); r.appendChild(b); box.appendChild(r); return r;
  };
  const okay = () => { prime(); sp.unlock(); return cfg.ok ? true : intro(); };
  row('彩球長駐', '彩球一直停在右下角，點一下就能說話', 'stay', okay);
  row('持續聆聽喚醒詞', !hasSR() ? WHY_WAKE : cfg.stay ? T('說「{0}」就會開始聽，不用碰螢幕').replace('{0}', WORD[lang()]) : '要先開啟「彩球長駐」', 'wake', async () => (await ask(T, { title: '持續聆聽喚醒詞', body: ['開著的時候，瀏覽器會一直用內建的語音辨識聽有沒有喚醒詞。依瀏覽器而定，聲音可能會送到瀏覽器廠商的伺服器。', '這段時間的聲音不會送到本站或 Cloudflare；沒聽到喚醒詞的內容，只在這個頁面比對後就丟掉。', '會比較耗電；切到別的分頁或鎖定螢幕就會停。'], opts: [['ok', '同意並開啟', 1], ['', '先不要']] })) === 'ok', !hasSR() || !cfg.stay);
  row('長按喚醒', '長按右下角的 AI 鈕約半秒開始說話；點一下還是打開聊天。右下角的 AI 鈕要開著才能用', 'hold', okay);
  if (FINE) row('快速鍵 Alt＋Shift＋V', cfg.hold ? '在電腦上按一下開始說話' : '要先開啟「長按喚醒」', 'key', null, !cfg.hold);
  const slot = box.appendChild(el('div')); modeRow(slot);
  row('答完接著聽', '唸完回答就自動再聽一句，不說話會自己結束', 'more');
  const w = why(true); if (w) box.appendChild(el('p', 'vs-n', T(SAY[w][0]) + '。' + T(SAY[w][1])));
  box.appendChild(voice); host.appendChild(box); panel(voice, { T, lang: lang(), speaker: sp, reply: true, stop: () => { if (S.st !== 'idle') close(); } });
}

/* ================= 開始 ================= */
/* 對話方式：全站有開即時對話才出現 */
const NOLIVE = { login: '登入後才能使用即時對話', qq: '請先綁定 Discord 或 Google 帳號，才能使用即時對話', region: '你目前的地區不能使用即時對話' };
async function modeRow(slot) {
  const z = await liveInfo(true); if (!z || !z.on || !slot.parentNode) return;
  const no = !liveCan() ? '這個瀏覽器不能即時對話，會用一般語音助手' : NOLIVE[z.why] || '', now = cfg.live && !no ? 1 : 0, r = el('div', 'vs-r wrap'), n = el('div', 'vs-k', T('對話方式')), seg = el('div', 'vs-seg');
  n.appendChild(el('small', '', no ? T(no) : T('即時對話可以隨時打斷。每天 {0} 分鐘，今天還剩 {1} 分鐘').replace('{0}', mins(z.day)).replace('{1}', mins(z.left)))); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', T('對話方式'));
  [[0, '一問一答'], [1, '即時對話']].forEach(([v, t]) => { const b = el('button', '', T(t)); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(v === now)); b.dataset.vo = 'live' + v; b.disabled = !!(v && no); b.addEventListener('click', async e => { if (!e.isTrusted) return; if (v && !cfg.lv) { if (!(await agree(z))) return; } else save({ live: v }); if (S.st !== 'idle') close(); drawSet(); }); seg.appendChild(b); });
  r.appendChild(n); r.appendChild(seg); slot.parentNode.replaceChild(r, slot);
}
let linked = false;
function apply() { R.classList.toggle('vo-lp', !!cfg.hold); if (!cfg.stay || !cfg.wake) wakeOff(); if (!cfg.stay && !cfg.hold && S.st !== 'idle') close(); S.pin(cfg.stay, W); wakeOn(); }
export function mount(a) {
  if (app || window.top !== window) return; app = a; cfg = load();   // 小窗、嵌入頁不需要
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/voice.css?v=c34caa7e46'; document.head.appendChild(l);
  S = createStage({ app, T, onOrb: s => { if (s === 'listen') talk.done(); else tk().start('tap'); }, onStop: close, onQuiet: quietWake, onType: t => { sp.unlock(); if (talk === LIVE && !(V && V.on)) plain('tap', t); else tk().say(t); } });
  sp = createSpeaker({ call, on: (s, i, w) => { if (s === 'play' && S.st === 'idle') S.music(true); onSay(s, i, w); if (s === 'stop' && S.st === 'idle') S.music(false); }, note: c => { if (Q && S.st !== 'idle') Q.note = NOTE[c] || ''; else if (NOTE[c]) S.tip(NOTE[c]); } });
  onLost(() => { if (W) { wakeOff(); wakeOn(); } });
  try { new MutationObserver(sync).observe(R, { attributes: true, attributeFilter: ['class'] }); } catch (e) {}   // 全螢幕打歌（cs-gaming）只改根元素的類別
  app._voPlay = played; bind(); if (cfg.ok || !(cfg.stay || cfg.hold)) l.onload = apply; else l.onload = () => { cfg.stay = cfg.hold = 0; apply(); };   // 設定被匯入但這台還沒看過說明：先不開
  l.onerror = l.onload; setRows(); if (cfg.ok && (cfg.stay || cfg.hold)) { sp.info(); if (cfg.live) liveInfo(); }
}
/* 站上每次重畫都會叫到這裡（js/gx.js）：設定頁被 React 換掉就補回來 */
export function sync() { if (!app) return; setRows(); if (app._dock && app._dock.voice && !linked) { linked = true; app._dock.voice.on(onDock); } const k = [app.state.hpOpen, app.state.page, isDark(), innerWidth <= 900, R.classList.contains('cs-gaming'), app.state.hpOpen && !!document.querySelector('.hp-panel')].join(); if (k !== sync.k) { sync.k = k; S.pin(cfg.stay, W); if (W && !S.seen()) wakeOff(); wakeOn(); if (V && V.on && app.state.page === 'karaoke') close(); } S.dodge(); }
