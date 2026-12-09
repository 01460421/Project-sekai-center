/* ---------- 自訂首頁：拖曳排序（js/gx.js 開站後載；模板 templates/m-homecfg.html 的 .cfg-row／.cfg-drag） ----------
   按住每列左邊的把手上下拖，放開就照新順序存（js/app.js 的 layoutSave：存本機 sekai-layout，登入後同步雲端）。
   鍵盤與螢幕報讀照舊用 ↑／↓ 按鈕；這支只多一種方式，不改主程式。 */
let APP = null, drag = null;

function rows(list) { return [...list.querySelectorAll('.cfg-row[data-id]')]; }

function start(e) {
  const h = e.target.closest && e.target.closest('.cfg-drag');
  if (!h || !APP || (e.button != null && e.button !== 0)) return;
  const row = h.closest('.cfg-row'), list = row && row.parentElement;
  if (!row || !list) return;
  e.preventDefault();
  const all = rows(list), rects = all.map(r => r.getBoundingClientRect());
  drag = { row, all, rects, from: all.indexOf(row), to: all.indexOf(row), y0: e.clientY, id: e.pointerId, h: rects[all.indexOf(row)].height };
  try { h.setPointerCapture(e.pointerId); } catch (x) {}
  row.classList.add('cfg-dragging');
  all.forEach(r => { r.style.transition = r === row ? 'none' : 'transform .15s ease'; });
}

function move(e) {
  if (!drag || e.pointerId !== drag.id) return;
  e.preventDefault();
  const { row, all, rects, from, h } = drag, dy = e.clientY - drag.y0;
  row.style.transform = 'translateY(' + dy + 'px)';
  const mid = rects[from].top + rects[from].height / 2 + dy;
  let to = from;
  rects.forEach((r, i) => { const m = r.top + r.height / 2; if (i < from && mid < m) to = Math.min(to, i); if (i > from && mid > m) to = Math.max(to, i); });
  drag.to = to;
  all.forEach((r, i) => { if (r === row) return; const sh = from < to && i > from && i <= to ? -h : from > to && i >= to && i < from ? h : 0; r.style.transform = sh ? 'translateY(' + sh + 'px)' : ''; });
}

function end(e) {
  if (!drag || (e && e.pointerId !== drag.id)) return;
  const { row, all, from, to } = drag; drag = null;
  all.forEach(r => { r.style.transform = ''; r.style.transition = ''; });
  row.classList.remove('cfg-dragging');
  if (from === to) return;
  const ids = all.map(r => r.dataset.id); const [m] = ids.splice(from, 1); ids.splice(to, 0, m);
  const lay = Object.assign({}, APP.state.layout || {});
  lay.home = Object.assign({}, APP.layoutOf('home'), { order: ids });
  APP.layoutSave(lay);
  try { if (APP._haptic) APP._haptic('select'); } catch (x) {}
}

export function mount(app) {
  if (APP) return; APP = app;
  document.addEventListener('pointerdown', start);
  document.addEventListener('pointermove', move, { passive: false });
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
}
