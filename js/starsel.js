/* ---------- SEKAI 星圖：框選（starmap.html 第一次按「框選」才載） ----------
   開了框選之後，畫面上拉一個框（滑鼠或單指），框到的星（目前看得見的那些）列在底部：
   · 加入播放清單：網站播放器的「我的播放清單」（localStorage sekai-amp-pls，最多 10 個，同 js/amp.js），可選現有的或新建一個
   · 加入練習清單：localStorage sekai-practice（鍵＝難度首字母＋曲目 id，星圖看的是 MASTER 就加 MASTER 譜、看 APPEND 就加 APPEND 譜；
     B30 產生器的「推薦下一首」與歌曲清單的「只看練習清單」共用）
   Esc 或再按一次「框選」離開；框選時不能拖曳平移（先調好視角再框）。 */
const PLK = 'sekai-amp-pls', RK = 'sekai-practice', MAX_PL = 10;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ld = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return Array.isArray(v) ? v : d; } catch (e) { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const CSS = `.ssel-ov{position:fixed;inset:0;z-index:15;cursor:crosshair;touch-action:none}
.ssel-box{position:fixed;z-index:16;border:1.5px dashed var(--gold-2,#ecdcaa);background:color-mix(in oklab,var(--gold,#d4b673) 12%,transparent);border-radius:3px;pointer-events:none}
.ssel-hint{position:fixed;left:50%;top:calc(var(--bar-h,56px) + 18px);transform:translateX(-50%);z-index:21;padding:8px 16px;border-radius:var(--r-pill);font-size:13px;color:var(--ink-2,#ddd);white-space:nowrap;pointer-events:none}
.ssel-bar{position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:23;width:min(560px,calc(100vw - 24px));padding:12px 14px;border-radius:14px;color:var(--ink,#eee)}
.ssel-bar b{font-size:14px}
.ssel-bar .ls{margin:6px 0 10px;font-size:12px;color:var(--ink-3,#aaa);line-height:1.6;max-height:3.3em;overflow:hidden}
.ssel-bar .r{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.ssel-bar select,.ssel-bar button{height:38px;padding:0 14px;border-radius:999px;border:1px solid var(--line-2,#666);background:var(--glass,#222);color:var(--ink,#eee);font:inherit;font-size:13px;cursor:pointer}
.ssel-bar button.pri{border-color:var(--gold,#d4b673);color:var(--gold-2,#ecdcaa);font-weight:700}
.ssel-bar select{max-width:12em}`;
let on = false, ctx = null, ov = null, box = null, hint = null, bar = null, pick = [];

const visStars = () => ctx.stars.filter(s => s.ca >= .4 && s.ta >= .5);
function picked(x0, y0, x1, y1) {
  const r = ctx.rect(), lx = Math.min(x0, x1), rx = Math.max(x0, x1), ty = Math.min(y0, y1), by = Math.max(y0, y1);
  return visStars().filter(s => { const [sx, sy] = ctx.toScreen(s.cx, s.cy, r); return sx >= lx && sx <= rx && sy >= ty && sy <= by && sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h; });
}
function closeBar() { if (bar) { bar.remove(); bar = null; } if (box) { box.remove(); box = null; } }
function showBar() {
  if (bar) { bar.remove(); bar = null; }
  const pls = ld(PLK, []).filter(p => p && p.id && Array.isArray(p.ids)).slice(0, MAX_PL);
  const dk = ctx.diff() === 'A' ? 'a' : 'm', dn = dk === 'a' ? 'APPEND' : 'MASTER';
  bar = document.createElement('div'); bar.className = 'ssel-bar glass'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', '框選結果');
  const names = pick.slice(0, 12).map(s => s.tc || s.t).join('、') + (pick.length > 12 ? '…' : '');
  bar.innerHTML = `<b>框到 ${pick.length} 首</b><div class="ls" lang="ja">${esc(names)}</div>
    <div class="r"><select aria-label="加到哪個播放清單">${pls.map(p => `<option value="${esc(p.id)}">${esc(p.name)}（${p.ids.length}）</option>`).join('')}${pls.length < MAX_PL ? '<option value="+">＋ 新增播放清單…</option>' : ''}</select>
      <button type="button" class="pri" data-a="pl">加入播放清單</button><button type="button" data-a="pr">${dn} 譜加入練習清單</button><button type="button" data-a="x">取消</button></div>`;
  document.body.appendChild(bar);
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, ids = pick.map(s => s.id);
    if (a === 'x') return closeBar();
    if (a === 'pl') {
      const all = ld(PLK, []).slice(0, MAX_PL); let id = bar.querySelector('select').value, pl = all.find(p => p.id === id);
      if (!pl) {
        if (all.length >= MAX_PL) { ctx.toast('最多 10 個播放清單'); return; }
        const n = prompt('新播放清單的名稱', '星圖框選 ' + ids.length + ' 首'); if (n == null) return;
        pl = { id: 'p' + Date.now().toString(36), name: n.trim().slice(0, 30) || '星圖框選', ids: [] }; all.push(pl);
      }
      let k = 0; ids.forEach(x => { if (!pl.ids.includes(x)) { pl.ids.push(x); k++; } });
      if (put(PLK, all)) ctx.toast(k ? '已把 ' + k + ' 首加入「' + pl.name + '」' + (k < ids.length ? '（' + (ids.length - k) + ' 首本來就在）' : '') : '這些歌已經都在「' + pl.name + '」裡了');
      return closeBar();
    }
    if (a === 'pr') {
      const L = ld(RK, []).filter(x => /^[mae]\d+$/.test(x)); let k = 0;
      let full = 0; pick.forEach(s => { if (!(dk === 'a' ? s.lv.A : s.lv.M)) return; const key = dk + s.id; if (L.includes(key)) return; if (L.length >= 300) { full++; return; } L.push(key); k++; });
      if (put(RK, L)) ctx.toast((k ? '已把 ' + k + ' 譜加入練習清單（B30 產生器、歌曲清單看得到）' : '這些譜已經都在練習清單裡了') + (full ? '；練習清單最多 300 譜，有 ' + full + ' 譜沒加進去' : ''));
      return closeBar();
    }
  });
  try { bar.querySelector('button.pri').focus({ preventScroll: true }); } catch (e) {}
}
function onKey(e) { if (e.key === 'Escape' && on) { e.stopPropagation(); if (bar) closeBar(); else setOn(false); } }
function setOn(v) {
  on = v; ctx.btn.setAttribute('aria-pressed', String(on));
  if (!on) { closeBar(); if (ov) ov.remove(); if (hint) hint.remove(); ov = hint = null; document.removeEventListener('keydown', onKey, true); return; }
  ov = document.createElement('div'); ov.className = 'ssel-ov'; ov.setAttribute('aria-hidden', 'true');
  hint = document.createElement('div'); hint.className = 'ssel-hint glass'; hint.textContent = '拉一個框選歌（Esc 或再按一次「框選」離開）';
  document.body.append(ov, hint);
  document.addEventListener('keydown', onKey, true);
  let st = null;
  ov.addEventListener('pointerdown', e => { ov.setPointerCapture(e.pointerId); closeBar(); st = { x: e.clientX, y: e.clientY }; box = document.createElement('div'); box.className = 'ssel-box'; document.body.appendChild(box); });
  ov.addEventListener('pointermove', e => {
    if (!st || !box) return;
    const l = Math.min(st.x, e.clientX), t = Math.min(st.y, e.clientY);
    Object.assign(box.style, { left: l + 'px', top: t + 'px', width: Math.abs(e.clientX - st.x) + 'px', height: Math.abs(e.clientY - st.y) + 'px' });
  });
  const end = e => {
    if (!st) return; const s0 = st; st = null;
    if (Math.abs(e.clientX - s0.x) < 8 || Math.abs(e.clientY - s0.y) < 8) { if (box) { box.remove(); box = null; } return; }
    pick = picked(s0.x, s0.y, e.clientX, e.clientY);
    if (!pick.length) { if (box) { box.remove(); box = null; } ctx.toast('框裡沒有看得見的星，換個地方再框一次'); return; }
    showBar();
  };
  ov.addEventListener('pointerup', end); ov.addEventListener('pointercancel', () => { st = null; if (box) { box.remove(); box = null; } });
}
export function toggle(c) {
  ctx = c;
  if (!document.getElementById('ssel-css')) { const st = document.createElement('style'); st.id = 'ssel-css'; st.textContent = CSS; document.head.appendChild(st); }
  setOn(!on);
}
