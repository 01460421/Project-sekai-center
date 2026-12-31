/* 語音的畫面：彩球、螢幕邊框、字幕卡、停止鈕、長駐的小球，以及音樂讓開。
   這裡不管「怎麼聽、怎麼回答、怎麼唸」：誰要用就告訴它現在是哪個狀態、音量多少、顯示什麼字。換一種對話方式時這支不用改。
   狀態：listen 聆聽、think 思考、speak 說話、done 答完、error 錯誤、idle 收起來。從 listen 開始到 done／error／收起來，站上的音樂都停著。 */
import { Orb, Edge } from './voice-orb.js?v=865cdc6333';
import { hold, release } from './voicehold.js?v=e613b77222';

const R = document.documentElement, FINE = (() => { try { return matchMedia('(hover:hover) and (pointer:fine)').matches; } catch (e) { return false; } })();
export const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
export const isDark = () => { if (R.classList.contains('theme-dark')) return true; if (R.classList.contains('theme-light')) return false; try { return matchMedia('(prefers-color-scheme:dark)').matches; } catch (e) { return false; } };

/* o：{ app, T 翻譯, onOrb(目前狀態) 按了球, onStop() 按了停止／關閉, onType(字) 改用打字 } */
export function createStage(o) {
const app = o.app, T = o.T;
let U = null, pin = null, edge = null, st = 'idle', tipT = 0, tipE = null, waiting = false, pinned = false;
function ui() {
  if (U) return U;
  const u = U = { scrim: el('div', 'vo-scrim'), card: el('section', 'vo-card'), h: el('h3'), p: el('p'), q: el('q'), acts: el('div', 'vo-acts'), form: el('form', 'vo-form'), at: el('div', 'vo-at'), stop: el('button', 'vo-stop') };
  u.card.setAttribute('aria-label', T('語音助手')); u.h.setAttribute('aria-live', 'polite'); u.q.setAttribute('translate', 'no');   // 說的話與回答不翻譯；介面的字（dim、錯誤說明）才翻
  const i = u.inp = el('input'), b = el('button', 'vs-btn pri', T('送出')); i.type = 'text'; i.maxLength = 500; i.setAttribute('aria-label', T('輸入訊息')); i.placeholder = T('輸入訊息'); b.type = 'submit'; u.form.appendChild(i); u.form.appendChild(b);
  u.form.addEventListener('submit', e => { e.preventDefault(); const t = i.value.trim(); if (!t) return; i.value = ''; o.onType(t); });
  [u.h, u.p, u.q, u.acts, u.form].forEach(x => u.card.appendChild(x));
  u.stop.type = 'button'; const ns = 'http://www.w3.org/2000/svg', g = document.createElementNS(ns, 'svg'), k = document.createElementNS(ns, 'rect'); g.setAttribute('viewBox', '0 0 14 14'); g.setAttribute('aria-hidden', 'true'); [['x', 1], ['y', 1], ['width', 12], ['height', 12], ['rx', 3], ['fill', 'currentColor']].forEach(a => k.setAttribute(a[0], a[1])); g.appendChild(k);
  u.stop.appendChild(g); u.stopT = el('span', '', T('停止')); u.stop.appendChild(u.stopT); u.stop.addEventListener('click', o.onStop);
  [u.scrim, u.card, u.at, u.stop].forEach(x => { x.hidden = true; document.body.appendChild(x); });
  u.orb = Orb(u.at, { size: 124, dark: isDark(), tag: 'button' }); u.orb.el.type = 'button'; u.orb.el.addEventListener('click', () => o.onOrb(st));
  return u;
}
function ring(s) { if (!edge && s !== 'idle') edge = Edge({ dark: isDark() }); if (edge) { edge.theme(isDark()); edge.set(s); } }
/* s：listen think speak done error。o：{ h 標題, p 內容, dim, q 小字, acts [[字, 做什麼]], type 顯示輸入框 } */
function show(s, x) {
  const u = ui(), was = st; st = s; x = x || {}; clearTimeout(idleT);
  R.classList.add('vo-on'); u.scrim.hidden = u.card.hidden = u.at.hidden = u.stop.hidden = false; if (pin) pin.host.hidden = true;
  const look = s === 'done' ? 'idle' : s; u.orb.theme(isDark()); if (was !== s) { u.orb.set(look); ring(look === 'think' || look === 'error' ? 'idle' : look); }
  u.orb.el.setAttribute('aria-label', T(s === 'listen' ? '說完了' : s === 'speak' ? '打斷，再說一句' : '按一下說話'));
  u.stopT.textContent = T(s === 'done' || s === 'error' ? '關閉' : '停止');
  u.h.textContent = T(x.h || ''); text(x.p, x.dim); u.q.textContent = x.q || ''; u.q.hidden = !x.q;
  u.acts.textContent = ''; (x.acts || []).forEach(a => { const b = el('button', 'vs-btn', T(a[0])); b.type = 'button'; b.addEventListener('click', a[1]); u.acts.appendChild(b); });
  if (s === 'listen') hold(app, 'voice');
  if (s === 'error' || (s === 'done' && !x.keep)) release(app, 'voice');   // 從開始聽到唸完都讓音樂停著，中間不斷斷續續
  u.form.hidden = !x.type; if (x.type && FINE) u.inp.focus();
  if (s === 'done') idleT = setTimeout(() => { if (st === 'done' && !u.card.contains(document.activeElement)) o.onStop(); }, 25000);
}
function text(t, dim) { const p = U.p; p.hidden = !t; p.textContent = t || ''; p.classList.toggle('dim', !!dim); p.setAttribute('translate', dim || st === 'error' ? 'yes' : 'no'); p.scrollTop = 0; }
let idleT = 0;
function hide() { R.classList.remove('vo-on'); release(app, 'voice'); st = 'idle'; clearTimeout(idleT); if (U) { U.scrim.hidden = U.card.hidden = U.at.hidden = U.stop.hidden = true; U.orb.set('idle'); } ring('idle'); pinSync(); }
function tip(t) { if (!tipE) { tipE = el('div', 'vo-tip'); tipE.setAttribute('role', 'status'); } tipE.textContent = T(t); document.body.appendChild(tipE); clearTimeout(tipT); tipT = setTimeout(() => tipE.remove(), 3600); }

/* ---------- 長駐的小球 ---------- */
/* stay：設定有開長駐；wait：正在等喚醒詞 */
function pinSync(stay, wait) {
  if (stay !== undefined) { pinned = !!stay; waiting = !!wait; }
  const on = pinned && !(app.state.hpOpen && innerWidth <= 900) && !R.classList.contains('cs-gaming');
  if (on && !pin) { const host = el('div', 'vo-pin'); document.body.appendChild(host); pin = { host, orb: Orb(host, { size: 52, dark: isDark(), tag: 'button' }) }; const b = pin.orb.el; b.type = 'button'; b.addEventListener('click', () => o.onOrb('idle')); }
  if (!pin) return; pin.host.hidden = !on || st !== 'idle';
  pin.orb.theme(isDark()); pin.orb.set(waiting ? 'wake' : 'idle'); const t = T(waiting ? '語音助手（正在等喚醒詞），按一下說話' : '語音助手，按一下說話'); if (pin.t !== t) { pin.t = t; pin.orb.el.setAttribute('aria-label', t); pin.orb.el.title = t; }
  if (st === 'idle') ring(waiting ? 'wake' : 'idle');
}

/* 音量 0～1；量不到給 null，球自己維持一個中間的樣子 */
function level(v) { if (!U || st !== 'listen') return; const x = v === null ? 0.35 : v; U.orb.level(x); if (edge) edge.level(x); }
return {
  get st() { return st; }, show, hide, text, level, tip, pin: pinSync,
  get said() { return U && !U.p.classList.contains('dim') ? U.p.textContent : ''; },
  music(on) { (on ? hold : release)(app, 'voice'); },
};
}
