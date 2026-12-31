/* ---------- 播放器裡的整頁面板：聆聽回顧（js/amprecap.js）、智慧清單（js/ampsmart.js）共用 ----------
   open(H, { title, cls, paint(body, S) }) → S { el, body, paint(), close() }；重畫後焦點回到 data-k 相同的按鈕。蓋在全螢幕播放器上；Esc 或返回鈕關掉，焦點回到原本的按鈕。
   row(H, 歌, { sub, act, btns }) 一列歌；btn(字, 做什麼, ghost)；el(標籤, class, 字)。外來文字一律 textContent。 */
export const el = (t, c, s) => { const e = document.createElement(t); if (c) e.className = c; if (s != null) e.textContent = s; return e; };
export function btn(s, f, ghost) { const b = el('button', 'amp-btn' + (ghost ? ' ghost' : ''), s); b.type = 'button'; b.addEventListener('click', f); return b; }
export function icon(svg, label, f) { const b = el('button', 'x'); b.type = 'button'; b.innerHTML = svg; b.setAttribute('aria-label', label); b.title = label; b.addEventListener('click', e => { e.stopPropagation(); f(e); }); return b; }   // svg 只能是程式裡的圖示
export const cover = (H, s) => { try { return !s ? '' : s.jkt ? (/^(https?:|data:)/.test(s.jkt) ? s.jkt : H.A.ASSET + '/thumbnail/music_jacket/' + s.jkt + '.webp') : H.A.songJacket ? H.A.songJacket(s.id) : ''; } catch (e) { return ''; } };
export function img(H, s) { const u = cover(H, s); if (!u) return el('span', 'ph'); const i = el('img'); i.alt = ''; i.loading = 'lazy'; i.referrerPolicy = 'no-referrer'; i.onerror = () => { if (i.parentNode) i.parentNode.replaceChild(el('span', 'ph'), i); }; i.src = u; return i; }
export function row(H, s, o) {
  const r = el('div', 'amp-row'), b = el('button', 't'); b.type = 'button'; b.appendChild(el('b', '', s.title)); b.appendChild(el('span', '', o.sub || s.composer || '')); r.appendChild(img(H, s)); r.appendChild(b); r.addEventListener('click', o.act);
  if (o.btns && o.btns.length) { const a = el('span', 'acts'); o.btns.forEach(x => a.appendChild(x)); r.appendChild(a); } return r;
}
let cur = null;
export function css() {
  if (document.getElementById('amp-sh-css')) return; const s = el('style'); s.id = 'amp-sh-css';
  s.textContent = `.amp-sh{position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;background:#1b1a25;color:#fff;touch-action:pan-y}
.amp-sh-in{width:100%;max-width:760px;margin:0 auto;box-sizing:border-box;padding:0 16px}
.amp-sh header{display:flex;align-items:center;gap:8px;padding-top:calc(10px + env(safe-area-inset-top));padding-bottom:6px}.amp-sh header h2{flex:1;min-width:0;margin:0;font-size:19px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.amp-sh-sc{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}.amp-sh-b{padding-bottom:calc(28px + env(safe-area-inset-bottom))}
.amp-fl{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0 12px}.amp-fl .amp-btn{margin:0}
.amp-note{margin:6px 0 10px;font-size:13px;line-height:1.6;color:rgba(255,255,255,.72)}
.amp-tg{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:52px;padding:8px 0;border:0;border-top:1px solid rgba(255,255,255,.12);background:none;color:#fff;font:inherit;font-size:14.5px;text-align:left;cursor:pointer}.amp-tg small{display:block;font-size:12px;color:rgba(255,255,255,.65)}.amp-tg i{flex:none;font-style:normal;font-weight:800}
.amp-strip{display:flex;gap:10px;overflow-x:auto;padding:4px 2px 10px;scrollbar-width:thin}.amp-strip button{flex:none;width:92px;padding:0;border:0;background:none;color:#fff;font:inherit;text-align:left;cursor:pointer}.amp-strip img,.amp-strip .ph{display:block;width:92px;height:92px;border-radius:12px;object-fit:cover;background:rgba(255,255,255,.12)}.amp-strip b{display:block;margin-top:6px;font-size:12.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.amp-sh :focus-visible,.amp-strip button:focus-visible{outline:2px solid #fff;outline-offset:2px}`; document.head.appendChild(s);
}
const onKey = e => {
  if (!cur || !cur.el.isConnected || document.querySelector('.amp-xpop')) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cur.close(); return; }
  if (e.key !== 'Tab') return; e.stopPropagation();
  const l = [].slice.call(cur.el.querySelectorAll('button,input,select,summary')).filter(x => !x.disabled && x.offsetParent), a = l[0], z = l[l.length - 1], t = document.activeElement; if (!a) return;
  if (!cur.el.contains(t)) { e.preventDefault(); a.focus(); } else if (e.shiftKey && t === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && t === z) { e.preventDefault(); a.focus(); }
};
export function open(H, o) {
  css(); if (cur) cur.close(true); const f = H.full(); if (!f) return null; const from = document.activeElement, root = el('div', 'amp-sh ' + (o.cls || '')), hd = el('header', 'amp-sh-in'), sc = el('div', 'amp-sh-sc'), body = el('div', 'amp-sh-in amp-sh-b');
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', o.title); ['click', 'touchstart', 'touchmove', 'touchend'].forEach(k => root.addEventListener(k, e => e.stopPropagation(), { passive: true }));   // 播放器的點擊與下滑關閉不要動到這裡
  const S = { el: root, body, paint() { const y = sc.scrollTop, a = document.activeElement, k = a && body.contains(a) ? a.dataset.k : ''; body.textContent = ''; o.paint(body, S); sc.scrollTop = y; if (k) { const l = body.querySelectorAll('[data-k]'); for (let i = 0; i < l.length; i++) if (l[i].dataset.k === k) { l[i].focus({ preventScroll: true }); break; } } }, close(quiet) { if (cur !== S) return; cur = null; window.removeEventListener('keydown', onKey, true); root.remove(); if (o.closed) o.closed(); if (!quiet) { const b = from && from.isConnected && from !== document.body ? from : f.querySelector('.amp-bot [data-p=lib]'); try { b.focus(); } catch (e) {} } } };
  const x = icon(H.IC.down, H.tr('返回'), () => S.close()); x.className = 'amp-ib'; x.style.transform = 'rotate(90deg)'; hd.appendChild(x); hd.appendChild(el('h2', '', o.title)); sc.appendChild(body); root.appendChild(hd); root.appendChild(sc);
  cur = S; f.appendChild(root); S.paint(); window.addEventListener('keydown', onKey, true); x.focus(); return S;
}
