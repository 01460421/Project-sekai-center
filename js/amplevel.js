/* ---------- 每首音量自動拉平（播放器第一次有歌時由 js/ampext.js 載入；開關在「⋯」→「音效」） ----------
   數值是 data/song-edge.js 的第三欄（整首的平均響度 LUFS）。目標 -9：比它大聲的調小，比它小聲的不動，所以不會破音。
   沒量過的當 -8.2（全部的中位數）；原聲帶沒有量，不動。
   · 電腦與 Android：乘在換歌模組（js/ampmix.js 的 onGain）算的目標音量上，淡入淡出、使用者音量、睡眠定時都照拉平後的走。
   · iPhone／iPad：網頁不能改音量。開著音效而且畫面亮著時，聲音走 js/soundfx.js 的分身，倍率寫在 audio._gl 給它乘；其他時候放原音。 */
export const KEY = 'sekai-amp-level', TARGET = -9, GUESS = -8.2;
/* 響度 → 音量倍率 0～1（純函式） */
export const gainOf = lufs => { const l = typeof lufs === 'number' && lufs < 0 && lufs > -60 ? lufs : GUESS; return Math.min(1, Math.pow(10, (TARGET - l) / 20)); };
let H = null, on = true;
const ios = () => { try { return !!H.A._one(); } catch (e) { return false; } };
const gain = (abn, a) => { if (!on || !abn || /^ost:/.test(abn) || (a && a._full)) return 1; const e = H.mix.edgeOf(abn); return gainOf(e ? e[2] : NaN); };
function put() { if (!ios()) return; const a = H.A._audio; if (!a) return; const g = gain(a._abn, a); if (a._gl === g) return; a._gl = g; try { a.dispatchEvent(new Event('volumechange')); } catch (e) {} }
export const enabled = () => on;
export function set(v) { on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {} put(); H.mix.regain(.5); return on; }
export const note = () => (ios() ? H.tr('iPhone 只有開啟音效、而且畫面開著時才會拉平') : H.tr('特別大聲的歌會調小一點，換歌時不會突然變大聲'));
export function init(h) {
  if (H) return; H = h; try { on = localStorage.getItem(KEY) !== '0'; } catch (e) {}
  H.mix.onGain(gain); H.mix.on('song', put); const go = () => { put(); H.mix.regain(.5); }; go(); H.mix.ready().then(go).catch(() => {});
}
/* 音效面板裡的一段（樣子用 js/soundfx.js 面板的） */
export function paint(el) {
  const T = H.tr, s = document.createElement('section'), r = document.createElement('div'), h = document.createElement('h3'), b = document.createElement('button'), p = document.createElement('p');
  s.className = 'sfx-s'; r.className = 'sfx-r'; h.textContent = T('音量自動拉平'); b.type = 'button'; b.className = 'sw'; b.setAttribute('role', 'switch'); b.setAttribute('aria-label', T('音量自動拉平')); b.setAttribute('aria-checked', String(on)); p.className = 'sfx-n'; p.textContent = note();
  b.addEventListener('click', () => { b.setAttribute('aria-checked', String(set(!on))); }); r.appendChild(h); r.appendChild(b); s.appendChild(r); s.appendChild(p); el.appendChild(s);
}
