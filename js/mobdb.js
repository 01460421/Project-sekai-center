/* ---------- 手機精簡：圖鑑與內容組（js/gx.js 開站後載這支，主程式不加字） ----------
   樣式在 css/polish.css（「手機精簡：圖鑑與內容」那段），模板只放靜態外框，這支只管開關、計數與分頁：
   · 篩選面板：模板把每頁的篩選列包進 .mf-sheet，搜尋列旁有一顆 .mf-btn。手機按了開成底部面板（html.mf-open＋背景遮罩），
     按鈕上顯示「已套用幾個條件」，面板頂端「清除全部」一次清掉（排序、搜尋字不算條件、不清）；Esc、點遮罩、「完成」關閉
   · 長說明（.mf-note）：手機預設一行，前面標「說明」，點一下展開／收回
   · 詳情彈窗（圖鑑 #dbPickDlg、歌曲 #songDlg）：手機分頁籤（概要／數值／技能／相關、概要／資料／相關），預設只看概要；
     區塊在模板標 data-mts，卡片的表格列在這裡依欄名分到數值或技能；沒內容的分頁藏起來、只剩一頁就整條不顯示；長介紹收成 4 行
   · 只改 React 不管的屬性（data-*、aria-*、class 加減），不插節點到 React 的子樹裡（遮罩掛在 body 底下） */

let APP = null, raf = 0, bd = null, lastFocus = null, lastPage = '';
const PHONE = '(max-width:640px)';
const phone = () => { try { return matchMedia(PHONE).matches; } catch (e) { return false; } };
const tr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };
const setA = (n, k, v) => { if (!n) return; if (v == null || v === false) { if (n.hasAttribute(k)) n.removeAttribute(k); } else if (n.getAttribute(k) !== String(v)) n.setAttribute(k, v); };

/* 各頁算「已套用幾個條件」與「清除全部」要動的 state：排序、搜尋字、檢視方式不算 */
const F = {
  cards: { k: ['cdUnit', 'cdChar', 'cdAttr', 'cdRar', 'cdSup', 'cdFut', 'cdSk', 'cdYr', 'cdJp'], x: { dbN: 48 } },
  cardlib: { k: ['clRar', 'clAttr', 'clSk', 'clChar', 'clFut'], x: { clN: 48 } },
  costumes: { k: ['cosPart', 'cosSrc', 'cosRar', 'cosSex', 'cosChar', 'cosFut', 'cosImgOk'], x: { dbN: 48 } },
  fixtures: { k: ['fixGenre', 'fixSub', 'fixChar', 'fixAttr'], x: { dbN: 48 } },
  exchanges: { k: ['exCat', 'exStat', 'exMat'] },
  mstalk: { k: ['mstUnit', 'mstChar', 'mstStat', 'mstKind', 'mstOwnF'] },
  ost: { k: ['ostCat', 'ostUnit'] },
  songs: { k: ['su', 'sv', 'sdf', 'slv0', 'slv1', 'sc0', 'sc1', 'smv', 'sor', 'sul', 'syr', 'sch'], x: { sp: 1 } },
  gacha: { k: ['gt', 'gu', 'gLive'], d: { gt: '', gu: 'all', gLive: 'all' }, x: { gp: 0 } }
};
const defOf = (c, k) => c.d && k in c.d ? c.d[k] : (APP._urlDefaults || {})[k];
function active(c) { const s = APP.state; return c.k.filter(k => k in s && String(s[k] == null ? '' : s[k]) !== String(defOf(c, k) == null ? '' : defOf(c, k))); }
const cfg = () => F[APP && APP.state && APP.state.page] || null;

/* ---------- 篩選面板 ---------- */
const sheet = () => document.querySelector('#main .mf-sheet') || document.querySelector('.mf-sheet');
function open() {
  const sh = sheet(); if (!sh || !phone()) return;
  lastFocus = document.activeElement;
  if (!bd) { bd = document.createElement('div'); bd.className = 'mf-bd'; bd.addEventListener('click', close); }
  document.body.appendChild(bd);
  document.documentElement.classList.add('mf-open');
  setA(sh, 'role', 'dialog'); setA(sh, 'aria-modal', 'true'); setA(sh, 'aria-label', tr('篩選'));
  document.querySelectorAll('.mf-btn').forEach(b => setA(b, 'aria-expanded', 'true'));
  sh.scrollTop = 0;
  requestAnimationFrame(() => { const x = sh.querySelector('.mf-x'); try { x && x.focus({ preventScroll: true }); } catch (e) {} });
  sync();
}
function close() {
  if (!document.documentElement.classList.contains('mf-open')) return;
  document.documentElement.classList.remove('mf-open');
  if (bd && bd.parentNode) bd.parentNode.removeChild(bd);
  const sh = sheet(); setA(sh, 'role', null); setA(sh, 'aria-modal', null);
  document.querySelectorAll('.mf-btn').forEach(b => setA(b, 'aria-expanded', 'false'));
  try { if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true }); } catch (e) {}
}
function clear() {
  const c = cfg(); if (!c) return;
  const patch = Object.assign({}, c.x || {});
  c.k.forEach(k => { patch[k] = defOf(c, k); });
  if (APP.state.page === 'fixtures') patch.fixCharOpen = false;
  APP.setState(patch);
}

/* ---------- 詳情分頁 ---------- */
const STAT = /^(滿等綜合力|表演|劇情加成|專精|全開綜合力|Max-level|Performance|Side story bonus|Master rank|Fully upgraded|最大レベル|パフォーマンス|エピソードボーナス|マスターランク|フル育成)/i, SKILL = /^(技能|效果|特訓後技能|Skill|Effect|スキル|効果|特訓後スキル)/i;
function dlgTabs(D) {
  const tabs = D.querySelector('.md-tabs'); if (!tabs) return;
  const card = D.id === 'dbPickDlg' && APP.state.dbPick && APP.state.dbPick.kind === 'card';
  // 表格列：卡片的依欄名分到數值／技能，其他（角色檔案、Live 場次）都是概要
  const rows = D.querySelector('.pk-rows');
  if (rows) {
    const u = new Set();
    rows.querySelectorAll('.pk-row').forEach(r => { const l = (r.firstElementChild && r.firstElementChild.textContent || '').trim(), t = card && STAT.test(l) ? 'stat' : card && SKILL.test(l) ? 'skill' : 'sum'; setA(r, 'data-mts', t); u.add(t); });
    setA(rows, 'data-mts', [...u].join(' ') || 'sum');
  }
  const has = t => [...D.querySelectorAll('[data-mts]')].some(n => n !== rows && n.closest('.md-tabs') == null && (' ' + n.getAttribute('data-mts') + ' ').includes(' ' + t + ' ') && !n.hidden);
  const btns = [...tabs.querySelectorAll('[data-mt]')], on = [];
  btns.forEach(b => { const t = b.getAttribute('data-mt'), h = has(t); b.hidden = !h; if (h) on.push(t); });
  const more = tabs.querySelector('[data-mt="more"]');
  if (more) { const want = tr(card ? '取得與相關' : D.getAttribute('data-more') || '相關'); if (more.textContent !== want) more.textContent = want; }
  let cur = D.getAttribute('data-mt') || 'sum';
  if (!on.includes(cur)) cur = on[0] || 'sum';   // 沒有概要（例如只有清單）就落在第一個有內容的分頁
  setA(D, 'data-mt', cur); setA(D, 'data-mtn', on.length);
  btns.forEach(b => { setA(b, 'aria-selected', b.getAttribute('data-mt') === cur ? 'true' : 'false'); setA(b, 'tabindex', b.getAttribute('data-mt') === cur ? '0' : '-1'); });
  // 長介紹：超過 4 行先收起
  const tx = D.querySelector('.pk-text'), mb = D.querySelector('.pk-more');
  if (tx && mb) {
    if (tx._t !== tx.textContent) { tx._t = tx.textContent; tx.classList.add('mf-cl'); }
    const clamped = tx.classList.contains('mf-cl');
    const over = clamped ? tx.scrollHeight > tx.clientHeight + 4 : true;
    mb.hidden = !over || (!clamped && tx.scrollHeight < 120);
    const want = tr(clamped ? '展開全文' : '收起'); if (mb.textContent !== want) mb.textContent = want;
  }
}

/* ---------- 每次畫面更新後 ---------- */
function sync() {
  raf = 0;
  if (!APP) return;
  const ph = phone();
  if (!ph) { close(); ['#dbPickDlg', '#songDlg'].forEach(s => { const D = document.querySelector(s); if (D) setA(D, 'data-mtn', null); }); return; }
  if (APP.state.page !== lastPage) { lastPage = APP.state.page; close(); }
  const c = cfg(), n = c ? active(c).length : 0;
  document.querySelectorAll('.mf-btn').forEach(b => { setA(b, 'data-n', n ? String(n) : null); setA(b, 'aria-label', n ? tr('篩選（已套用 {0} 個）').replace('{0}', n) : tr('篩選')); });
  const sh = sheet();
  if (sh) { const cl = sh.querySelector('.mf-clr'); if (cl) cl.disabled = !n; const h = sh.querySelector('.mf-hd b'); if (h) { const want = n ? tr('篩選（已套用 {0} 個）').replace('{0}', n) : tr('篩選'); if (h.textContent !== want) h.textContent = want; } }
  else close();
  document.querySelectorAll('.mf-note').forEach(x => { setA(x, 'data-mfl', tr('說明')); setA(x, 'role', 'button'); setA(x, 'tabindex', '0'); setA(x, 'aria-expanded', x.classList.contains('on') ? 'true' : 'false'); });
  ['#dbPickDlg', '#songDlg'].forEach(s => { const D = document.querySelector(s); if (D) dlgTabs(D); });
}
const kick = () => { if (!raf) raf = requestAnimationFrame(sync); };

function onClick(e) {
  const t = e.target; if (!t || !t.closest) return;
  if (t.closest('.mf-btn')) { e.preventDefault(); open(); return; }
  if (t.closest('.mf-x')) { e.preventDefault(); close(); return; }
  if (t.closest('.mf-clr')) { e.preventDefault(); clear(); return; }
  const note = t.closest('.mf-note');
  if (note && phone() && !t.closest('a,button')) { note.classList.toggle('on'); kick(); return; }
  const tab = t.closest('.md-tabs [data-mt]');
  if (tab) { const D = tab.closest('[role="dialog"]'); if (D) { setA(D, 'data-mt', tab.getAttribute('data-mt')); D.scrollTop = 0; kick(); } return; }
  // 資料表裡的「相關」：展開「登場活動時間軸」並捲到那裡，焦點跟著過去；手機先切到相關分頁
  const go = t.closest('.pk-go');
  if (go) { const D = go.closest('[role="dialog"]'); if (!D) return;
    if (phone()) { setA(D, 'data-mt', 'more'); D.scrollTop = 0; sync(); }
    const tl = D.querySelector('.ch-tl'), to = tl || (phone() && D.querySelector('.md-tabs [data-mt="more"]')) || D.querySelector('.rel-btn');
    if (tl && tl.getAttribute('aria-expanded') !== 'true') tl.click();
    if (to) { try { to.focus({ preventScroll: true }); } catch (er) {} if (to === tl || !phone()) setTimeout(() => { if (to.isConnected) to.scrollIntoView({ block: tl ? 'start' : 'center' }); }, 60); }
    return; }
  const more = t.closest('.pk-more');
  if (more) { const D = more.closest('[role="dialog"]'), tx = D && D.querySelector('.pk-text'); if (tx) tx.classList.toggle('mf-cl'); kick(); }
}
function onKey(e) {
  if (e.key === 'Escape' && document.documentElement.classList.contains('mf-open')) { e.preventDefault(); e.stopPropagation(); close(); return; }
  const t = e.target;
  if ((e.key === 'Enter' || e.key === ' ') && t && t.classList && t.classList.contains('mf-note')) { e.preventDefault(); t.classList.toggle('on'); kick(); return; }
  if (t && t.closest && t.closest('.md-tabs') && /^(ArrowLeft|ArrowRight)$/.test(e.key)) {
    const list = [...t.closest('.md-tabs').querySelectorAll('[data-mt]:not([hidden])')], i = list.indexOf(t); if (i < 0) return;
    const nx = list[(i + (e.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length]; e.preventDefault(); nx.focus(); nx.click();
  }
}

export function mount(app) {
  if (APP) return; APP = app;
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey, true);
  const o = app.componentDidUpdate;
  app.componentDidUpdate = function () { const r = o ? o.apply(this, arguments) : undefined; kick(); return r; };
  // sc-if 分支在主元件更新之後才插進 DOM（見 js/app.js mountFrames 的說明），詳情彈窗打開時再盯一次
  try { new MutationObserver(() => { if (phone()) kick(); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  try { matchMedia(PHONE).addEventListener('change', kick); } catch (e) {}
  // 換頁（返回鍵）時面板要收
  window.addEventListener('popstate', close);
  kick();
}
