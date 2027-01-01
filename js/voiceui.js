/* 語音的畫面：彩球、螢幕邊框、字幕卡、停止鈕、長駐的小球，以及音樂讓開。
   這裡不管「怎麼聽、怎麼回答、怎麼唸」：誰要用就告訴它現在是哪個狀態、音量多少、顯示什麼字。換一種對話方式時這支不用改。
   狀態：listen 聆聽、think 思考、speak 說話、done 答完、error 錯誤、idle 收起來。從 listen 開始到 done／error／收起來，站上的音樂都停著。 */
import { Orb, Edge } from './voice-orb.js?v=865cdc6333';
import { hold, release } from './voicehold.js?v=ea032740a1';

const R = document.documentElement, FINE = (() => { try { return matchMedia('(hover:hover) and (pointer:fine)').matches; } catch (e) { return false; } })();
export const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
export const isDark = () => { if (R.classList.contains('theme-dark')) return true; if (R.classList.contains('theme-light')) return false; try { return matchMedia('(prefers-color-scheme:dark)').matches; } catch (e) { return false; } };

/* o：{ app, T 翻譯, onOrb(目前狀態) 按了球, onStop() 按了停止／關閉, onType(字) 改用打字, onQuiet() 停止等喚醒詞 } */
export function createStage(o) {
const app = o.app, T = o.T;
let U = null, pin = null, edge = null, st = 'idle', tipT = 0, tipE = null, waiting = false, pinned = false, kb = false, from = null, openAt = 0;
/* 最後一次操作是不是鍵盤：是的話要把焦點帶到球上，收起來再還回去 */
document.addEventListener('keydown', () => { kb = true; }, true); document.addEventListener('pointerdown', () => { kb = false; }, true);
const early = () => Date.now() - openAt < 400;   // 剛打開時，停止鈕可能就長在手指底下（連點兩下、長按剛放開）：先不收
function square() { const ns = 'http://www.w3.org/2000/svg', g = document.createElementNS(ns, 'svg'), k = document.createElementNS(ns, 'rect'); g.setAttribute('viewBox', '0 0 14 14'); g.setAttribute('aria-hidden', 'true'); [['x', 1], ['y', 1], ['width', 12], ['height', 12], ['rx', 3], ['fill', 'currentColor']].forEach(a => k.setAttribute(a[0], a[1])); g.appendChild(k); return g; }
function ui() {
  if (U) return U;
  const u = U = { scrim: el('div', 'vo-scrim'), card: el('section', 'vo-card'), top: el('div', 'vo-top'), h: el('h3'), left: el('span', 'vo-left'), note: el('p', 'vo-note'), p: el('p'), q: el('q'), acts: el('div', 'vo-acts'), form: el('form', 'vo-form'), at: el('div', 'vo-at'), stop: el('button', 'vo-stop') };
  u.card.setAttribute('aria-label', T('語音助手')); u.h.setAttribute('aria-live', 'polite'); u.q.setAttribute('translate', 'no');   // 說的話與回答不翻譯；介面的字（dim、錯誤說明）才翻
  const i = u.inp = el('input'), b = el('button', 'vs-btn pri', T('送出')); i.type = 'text'; i.maxLength = 500; i.setAttribute('aria-label', T('輸入訊息')); i.placeholder = T('輸入訊息'); b.type = 'submit'; u.form.appendChild(i); u.form.appendChild(b);
  u.form.addEventListener('submit', e => { e.preventDefault(); const t = i.value.trim(); if (!t) return; i.value = ''; o.onType(t); });
  u.top.appendChild(u.h); u.top.appendChild(u.left); u.left.hidden = u.note.hidden = true; u.note.setAttribute('role', 'status');
  [u.top, u.p, u.q, u.note, u.acts, u.form].forEach(x => u.card.appendChild(x));
  ['pointerdown', 'keydown', 'input'].forEach(k => u.card.addEventListener(k, arm));   // 還在看、還在打字就不要自己收起來
  u.stop.type = 'button'; u.stop.appendChild(square()); u.stopT = el('span', '', T('停止')); u.stop.appendChild(u.stopT); u.stop.addEventListener('click', () => { if (!early()) o.onStop(); });
  [u.scrim, u.card, u.at, u.stop].forEach(x => { x.hidden = true; document.body.appendChild(x); });
  u.orb = Orb(u.at, { size: 124, dark: isDark(), tag: 'button' }); u.orb.el.type = 'button'; u.orb.el.addEventListener('click', () => { if (!early()) o.onOrb(st); });
  return u;
}
function ring(s) { if (!edge && s !== 'idle') edge = Edge({ dark: isDark() }); if (edge) { edge.theme(isDark()); edge.set(s); } }
/* s：listen think speak done error。o：{ h 標題, p 內容, dim, q 小字, acts [[字, 做什麼]], type 顯示輸入框, ttl 幾毫秒後自己收起來, orb 球的名稱 } */
function show(s, x) {
  const u = ui(), was = st; st = s; x = x || {}; const act = document.activeElement, inside = u.card.contains(act);
  if (was === 'idle') { openAt = Date.now(); from = act && act !== document.body ? act : null; }
  R.classList.add('vo-on'); u.scrim.hidden = u.card.hidden = u.at.hidden = u.stop.hidden = false; if (pin) pin.host.hidden = true;
  const look = s === 'done' ? 'idle' : s; u.orb.theme(isDark()); if (was !== s) { u.orb.set(look); ring(look === 'think' || look === 'error' ? 'idle' : look); }
  u.orb.el.setAttribute('aria-label', T(x.orb || (s === 'listen' ? '說完了' : s === 'speak' ? '打斷，再說一句' : '按一下說話')));
  u.stopT.textContent = T(s === 'done' || s === 'error' ? '關閉' : '停止');
  u.h.textContent = T(x.h || ''); text(x.p, x.dim); u.q.textContent = x.q || ''; u.q.hidden = !x.q;
  u.acts.textContent = ''; (x.acts || []).forEach(a => { const b = el('button', 'vs-btn', T(a[0])); b.type = 'button'; b.addEventListener('click', a[1]); u.acts.appendChild(b); });
  if (s === 'listen') hold(app, 'voice');
  if (s === 'error' || s === 'done') { left(null); note(''); }
  if (s === 'error' || (s === 'done' && !x.keep)) release(app, 'voice');   // 從開始聽到唸完都讓音樂停著，中間不斷斷續續
  u.form.hidden = !x.type; if (x.type && FINE) u.inp.focus();
  if (kb && !(x.type && FINE) && (was === 'idle' || inside)) u.orb.el.focus({ preventScroll: true });
  ttl = s === 'done' ? 25000 : s === 'error' ? x.ttl || 25000 : 0; arm();
}
/* 答完與錯誤的卡片，一段時間沒人理就自己收起來，喚醒詞才接得回去 */
let ttl = 0;
function arm() {
  clearTimeout(idleT); if (!ttl) return;
  idleT = setTimeout(() => { if (st !== 'done' && st !== 'error') return; if ((st === 'done' && U.card.contains(document.activeElement)) || (!U.form.hidden && U.inp.value)) arm(); else o.onStop(); }, ttl);
}
/* tail：逐字字幕，一直看得到最新的字 */
function text(t, dim, tail) { const p = U.p; p.setAttribute('aria-live', dim || st === 'error' ? 'polite' : 'off'); p.hidden = !t; p.textContent = t || ''; p.classList.toggle('dim', !!dim); p.setAttribute('translate', dim || st === 'error' ? 'yes' : 'no'); p.scrollTop = tail ? p.scrollHeight : 0; }
/* 即時對話的剩餘時間（秒；null＝不顯示）與一行提醒 */
function left(s, warn) { const e = ui().left; e.hidden = s === null; if (s === null) return; const t = T('剩') + ' ' + Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); if (e.textContent !== t) e.textContent = t; e.classList.toggle('warn', !!warn); }
let noteT = 0;
function note(t, ms) { const e = ui().note; clearTimeout(noteT); e.textContent = t ? T(t) : ''; e.hidden = !t; if (t) noteT = setTimeout(() => note(''), ms || 7000); }
let idleT = 0;
function hide() { const act = document.activeElement, back = from; from = null; if (st !== 'idle') { R.classList.remove('vo-on'); release(app, 'voice'); } st = 'idle'; ttl = 0; clearTimeout(idleT);
  const mine = !!U && (!act || act === document.body || [U.card, U.at, U.stop].some(x => x.contains(act)));
  if (U) { left(null); note(''); U.scrim.hidden = U.card.hidden = U.at.hidden = U.stop.hidden = true; U.orb.set('idle'); } ring('idle'); pinSync();
  if (back && mine && back.isConnected) try { back.focus({ preventScroll: true }); } catch (e) {}
}
function tip(t) { if (!tipE) { tipE = el('div', 'vo-tip'); tipE.setAttribute('role', 'status'); } tipE.textContent = T(t); document.body.appendChild(tipE); clearTimeout(tipT); tipT = setTimeout(() => tipE.remove(), 3600); }

/* ---------- 長駐的小球 ---------- */
/* stay：設定有開長駐；wait：正在等喚醒詞。等的時候旁邊多一顆停止鈕 */
function pinSync(stay, wait) {
  if (stay !== undefined) { pinned = !!stay; waiting = !!wait; }
  const on = pinned && !(app.state.hpOpen && innerWidth <= 900) && !R.classList.contains('cs-gaming');
  if (on && !pin) { const host = el('div', 'vo-pin'); document.body.appendChild(host); pin = { host, orb: Orb(host, { size: 52, dark: isDark(), tag: 'button' }) }; const b = pin.orb.el; b.type = 'button'; b.addEventListener('click', () => o.onOrb('idle')); const q = pin.off = el('button', 'vo-off'); q.type = 'button'; q.appendChild(square()); q.addEventListener('click', o.onQuiet); host.appendChild(q); }
  if (!pin) return; pin.host.hidden = !on || st !== 'idle'; pin.off.hidden = !waiting; const qt = T('停止持續聆聽'); pin.off.title = qt; pin.off.setAttribute('aria-label', qt);
  const p = app.state.hpOpen && document.querySelector('.hp-panel'); pin.host.style.right = p && p.offsetLeft > 160 && p.offsetLeft + p.offsetWidth > innerWidth - 80 ? innerWidth - p.offsetLeft + 14 + 'px' : '';   // 電腦上聊天小窗開在右下角：球讓到它左邊，不要被蓋住
  pin.orb.theme(isDark()); pin.orb.set(waiting ? 'wake' : 'idle'); const t = T(waiting ? '語音助手（正在等喚醒詞），按一下說話' : '語音助手，按一下說話'); if (pin.t !== t) { pin.t = t; pin.orb.el.setAttribute('aria-label', t); pin.orb.el.title = t; }
  if (st === 'idle') ring(waiting ? 'wake' : 'idle'); dodge();
}
/* 首頁「問世界計畫」那張卡的按鈕剛好捲到球底下時，球往上讓開。捲動停下來才看，所以不會跟著捲動跳來跳去；位置還是空的就不動 */
let lift = 0, dodgeT = 0;
function dodge(e) { if (e) clearTimeout(dodgeT); else if (dodgeT) return; dodgeT = setTimeout(() => { dodgeT = 0; place(); }, 140); }
function place() {
  if (!pin || pin.host.hidden) return; const b = pin.host, x0 = b.offsetLeft - (waiting ? 54 : 0), x1 = b.offsetLeft + b.offsetWidth, y0 = b.offsetTop, h = b.offsetHeight, hits = [];
  const add = r => { if (r.width && r.right > x0 - 6 && r.left < x1 + 6) hits.push(r); }, inl = R.classList.contains('hi-inl') && document.querySelector('.hd-panel');
  if (inl) { const r = inl.getBoundingClientRect(); add({ width: 1, left: r.left, right: r.right, top: r.bottom - 76, bottom: r.bottom }); } else document.querySelectorAll('.hic button').forEach(k => add(k.getBoundingClientRect()));
  let up = 0; for (let i = 0; i < 12; i++) { const r = hits.filter(q => q.top < y0 - up + h + 6 && q.bottom > y0 - up - 6)[0]; if (!r) break; up = Math.ceil(y0 + h + 8 - r.top); }
  if (y0 - up < 72) up = 0; if (up === lift) return; lift = up; b.style.transform = up ? 'translateY(' + -up + 'px)' : '';
}
addEventListener('scroll', dodge, { passive: true }); addEventListener('resize', dodge);

/* 小球現在真的看得到、按得到嗎（藏起來、被視窗蓋住都不算）。看不到就不可以繼續等喚醒詞 */
function seen() { if (!pin || pin.host.hidden) return false; const r = pin.orb.el.getBoundingClientRect(), e = r.width && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && pin.host.contains(e); }

/* 音量 0～1；量不到給 null，球自己維持一個中間的樣子 */
function level(v) { if (!U || (st !== 'listen' && st !== 'speak')) return; const x = v === null ? 0.35 : v; U.orb.level(x); if (edge) edge.level(x); }
return {
  get st() { return st; }, left, note, dodge, show, hide, text, level, tip, pin: pinSync, seen,
  get said() { return U && !U.p.classList.contains('dim') ? U.p.textContent : ''; },
  music(on) { (on ? hold : release)(app, 'voice'); },
};
}
