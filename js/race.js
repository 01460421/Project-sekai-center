/* ---------- 衝榜與活動工具（js/gx.js 進到排名、分析、活動、計算、車隊頁才載這支；主程式沒有預算） ----------
   畫面全部自己畫（原生 DOM），放在各頁模板內容的後面，不動 React 管的節點；讀的是主程式現成的狀態與算式：
   · 排名頁「即時排名」：時速監控（釘選 3～5 位對手，近 1／3 小時時速差、預估多久追上）、跟上一期同時間點比較
   · 排名頁「分段榜線」：歷屆同類型活動的終線疊在本期榜線上（日服、台服都有；資料是榜線資料庫 BORDERS_DB）
   · 排名頁：結算前 N 小時提醒，可只在推角當加成角色時提醒、附上自己段位的榜線（沿用帳號頁的偵測訂閱：推播／Email）
   · 分析中心「榜線分析」與活動總覽：我的目標線（目前 P＋可跑時數 → 需要的時速、被擠出的風險）＋用回測誤差估的 80% 區間
   · 計算中心「控分速查」：輸入單局「目標精準 P」，反推哪一首（曲目係數）、吃幾火、分數要落在哪
   · 計算中心「摸魚表」：只用自己持有的卡（sekai-cards-own）排出加成最高的五張，一鍵帶入加成
   · 活動總覽：這期加成角色／屬性的持卡缺口
   · 車隊頁：車隊試算（每位成員的綜合力、加成、實效值 → 整車每局 P、時速、要排幾班）、班表匯出 CSV／貼進試算表、唯讀範例班表
   時間一律用伺服器時區（台服 UTC+8、日服 UTC+9），裝置時區不同時括號附本地時間（同 js/app.js 的 srvT／srvTL）。 */
import '/js/rar.js?v=237d8eb4f5';   // 稀有度圖示（window.SekaiRar）

let APP = null;
const tr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };
const fill = (t, ...a) => tr(t).replace(/\{(\d)\}/g, (_, i) => (a[i] == null ? '' : a[i]));
const S = () => (APP && APP.state) || {};
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const N = v => (APP ? APP.n(v) : String(Math.round(v)));
const SH = (v, u) => (APP ? APP.short(v, u) : String(Math.round(v)));
const TIER = r => (APP ? APP.tier(r) : 'T' + r);
const jp = () => !!(APP && APP.SRV === 'jp');
const srvT = (ms, noDate) => APP.srvT(ms, noDate);
const srvTL = (ms, noDate) => APP.srvTL(ms, noDate);
const hrs = h => (h == null || !isFinite(h) ? '—' : h < 1 ? fill('{0} 分鐘', Math.max(1, Math.round(h * 60))) : h < 48 ? fill('{0} 小時', h.toFixed(1)) : fill('{0} 天', (h / 24).toFixed(1)));

const CSS = `
.rc-wrap{display:flex;flex-direction:column;gap:13px;margin:13px 0 4px}
.rc-card{border:1px solid var(--border);border-radius:var(--r-lg,16px);background:var(--card);box-shadow:var(--sh-xs,none);padding:14px 16px;min-width:0}
.rc-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px}
.rc-h b{font-size:16px;font-weight:800;color:var(--ink)}
.rc-sub{font-size:12px;color:var(--text-3);line-height:1.65}
.rc-note{font-size:12px;color:var(--text-2);line-height:1.7;margin-top:8px}
.rc-warn{color:var(--warn,#9a6400);font-weight:700}
.rc-row{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin:10px 0}
.rc-f{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:700;color:var(--text-2);min-width:0}
.rc-f input,.rc-f select,.rc-sel{height:44px;padding:0 10px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);color:var(--ink);font:inherit;font-size:14px;min-width:0;max-width:100%}
.rc-f input{width:9.5em;font-family:var(--font-num);text-align:right}
.rc-f input.rc-w6{width:6.5em}
.rc-btn{height:36px;padding:0 14px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--ink);font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}
.rc-btn:hover{background:var(--bg-soft,var(--card-2))}
.rc-btn.on,.rc-btn.pri{background:var(--cta);border-color:transparent;color:#fff}
.rc-btn:disabled{opacity:.5;cursor:default}
.rc-x{border:none;background:none;color:var(--text-3);cursor:pointer;font-size:16px;line-height:1;padding:4px 6px;border-radius:8px}
.rc-x:hover{color:var(--ink);background:var(--card-2)}
.rc-tw{overflow-x:auto;margin-top:8px;-webkit-overflow-scrolling:touch}
.rc-t{width:100%;border-collapse:collapse;font-size:13px}
.rc-t th{font-size:11px;font-weight:800;color:var(--text-3);text-align:right;padding:7px 8px;background:var(--card-2);white-space:nowrap}
.rc-t th:first-child,.rc-t td:first-child{text-align:left}
.rc-t td{padding:8px;border-top:1px solid var(--border);text-align:right;font-family:var(--font-num);color:var(--ink);white-space:nowrap}
.rc-t td.rc-l{text-align:left;font-family:inherit;white-space:normal;min-width:7em}
.rc-t td small{display:block;font-size:11px;color:var(--text-3);font-family:inherit}
.rc-card .rc-up{color:#1b8a4a}.rc-card .rc-dn{color:#c53030}.rc-card .rc-warn{color:var(--warn,#9a6400);font-weight:700}
:root.theme-dark .rc-card .rc-up{color:#5ad48a}:root.theme-dark .rc-card .rc-dn{color:#ff7b7b}
@media (prefers-color-scheme:dark){:root:not(.theme-light) .rc-card .rc-up{color:#5ad48a}:root:not(.theme-light) .rc-card .rc-dn{color:#ff7b7b}}
.rc-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.rc-chip{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:var(--r-pill);border:1px solid var(--border);background:var(--card-2);font-size:12px;font-weight:700;color:var(--text-2)}
.rc-chip.gap{border-color:color-mix(in oklab,#d14343 45%,var(--border));color:var(--ink)}
.rc-chip i{width:8px;height:8px;border-radius:50%;flex:none}
.rc-kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr));gap:8px;margin-top:10px}
.rc-kpi div{border:1px solid var(--border);border-radius:12px;background:var(--card-2);padding:9px 11px;min-width:0}
.rc-kpi span{display:block;font-size:11px;font-weight:700;color:var(--text-3)}
.rc-kpi b{display:block;font-size:18px;font-weight:800;color:var(--ink);font-family:var(--font-num);overflow-wrap:anywhere}
.rc-kpi small{display:block;font-size:11px;color:var(--text-3)}
.rc-chart svg{display:block;width:100%;height:auto;margin-top:8px}
.rc-leg{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;color:var(--text-2);margin-top:6px}
.rc-leg span{display:inline-flex;align-items:center;gap:5px}
.rc-leg i{width:14px;height:3px;border-radius:2px;flex:none}
.rc-tag{display:inline-block;padding:1px 7px;border-radius:var(--r-pill);font-size:11px;font-weight:800;background:var(--card-2);border:1px solid var(--border);color:var(--text-2)}
.rc-tog{display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:700;color:var(--ink);cursor:pointer}
.rc-tog input{width:16px;height:16px;accent-color:var(--cta)}
.rc-sample{border:1px dashed var(--border-2,var(--border));border-radius:12px;padding:10px 12px;margin-top:10px;background:var(--card-2)}
.rc-in{width:5.5em;text-align:right;font-family:var(--font-num)}.rc-in.rc-inp{width:8.5em}
@media (max-width:600px){.rc-in{width:3.6em;padding:0 6px}.rc-in.rc-inp{width:6.2em}.rc-card{padding:12px 12px}.rc-f input{width:7.5em}.rc-t{font-size:12px}.rc-t td,.rc-t th{padding:7px 6px}}
`;

/* ---------- 放置：每頁一個容器，放在模板內容（.sc-page 底下第一個 .u-a3）後面，或指定的錨點後面 ---------- */
function slot(id, anchor) {
  let el = document.getElementById(id);
  if (!anchor) { if (el) el.remove(); return null; }
  if (!el) { el = document.createElement('div'); el.id = id; el.className = 'rc-wrap'; }
  if (anchor.nextElementSibling !== el) anchor.after(el);
  return el;
}
const pageRoot = () => document.querySelector('.sc-page > .u-a3');
/* 卡片：第一次建立時呼叫 build(el) 畫骨架（輸入框只畫一次，免得打字打到一半被重畫）；之後每次 tick 呼叫 upd(el) 更新結果區 */
function card(wrap, key, build, upd) {
  if (!wrap) return;
  let el = wrap.querySelector(':scope > [data-rc="' + key + '"]');
  if (!el) { el = document.createElement('section'); el.className = 'rc-card'; el.dataset.rc = key; wrap.appendChild(el); try { build(el); } catch (e) { el.textContent = ''; } if (key === 'crew' || (FOLD.test(key) && innerWidth <= 900)) fold(el); }
  try { upd && upd(el); } catch (e) {}
  el._seen = tickN;
}
/* 手機：次要工具卡預設只留標題列，點標題展開（主要結果與輸入不收）；車隊試算不分裝置都先收起 */
const FOLD = /^(pins|ovl|remind|goal|gap|exp)$/;
function fold(el) {
  const h = $(el, '.rc-h'); if (!h) return;
  el.classList.add('rc-min'); h.setAttribute('role', 'button'); h.tabIndex = 0; h.setAttribute('aria-expanded', 'false');
  /* 只聽 click：Enter／空白鍵由 js/app.js 的全域處理（role=button）轉成 click，這裡再聽 keydown 會一次切換兩下 */
  h.addEventListener('click', () => { h.setAttribute('aria-expanded', String(!el.classList.toggle('rc-min'))); });
}
function sweep(wrap) { if (wrap) [...wrap.children].forEach(c => { if (c._seen !== tickN) c.remove(); }); }
const $ = (el, q) => el.querySelector(q);
const num = (el, q, d) => { const x = $(el, q); const v = x ? +String(x.value).replace(/[,\s]/g, '') : NaN; return isFinite(v) && x.value !== '' ? v : d; };

let tickN = 0, raf = 0, lastSig = '';
function kick() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; tick(); }); }

function tick() {
  if (!APP) return;
  const s = S(), sig = [s.page, s.rankTab, s.anaTab, s.ctab, s.srv, s.live && s.live.id, s.borders && (s.borders.player_border_rankings || []).length, s.pid, s.rOwnV, s.evInfo ? 1 : 0, (s.rateCards || []).length, (s.epSongs || []).length, s.bonus, s.power, s.skill, s.mode, s.songKey, s.diff, s.energy, s.interval, s.carStates ? Object.keys(s.carStates).length : 0, s.car, s.carTab, s.me ? 1 : 0, s.accData ? 1 : 0, s.bdbReady, s.lang, s._liveAt, s.liveStaleAt, s.epErr, s.bmReady ? 1 : 0, /^(event|analysis)$/.test(s.page) && APP._baLast ? APP._baLast.rows.map(r => Math.round(r.proj)).join() : ''].join('|') + '|' + (APP._liveAt || 0) + '|' + (document.querySelector('.cv-brow') ? 1 : 0) + (pageRoot() ? 1 : 0);
  /* DOM 換了（換頁、模板重畫掉我們的容器）或狀態換了才重算 */
  /* 簽章裡要有 epErr：曲庫載入失敗／按了重試時 epSongs 的長度沒變，少了它 epWait() 那句「載入失敗，點此重試」根本不會被畫出來 */
  const lost = ['rc-rank', 'rc-ana', 'rc-ev', 'rc-evg', 'rc-calc', 'rc-car'].some(id => { const e = document.getElementById(id); return e && !e.isConnected; });
  const want = { rank: 'rc-rank', analysis: 'rc-ana', event: 'rc-ev', calc: 'rc-calc', car: 'rc-car' }[s.page];
  const missing = want && (!document.getElementById(want) || (want === 'rc-ev' && document.getElementById('ev-goal') && !document.getElementById('rc-evg') && ((APP.eventClock() || {}).leftH > 0)));
  if (sig === lastSig && !lost && !missing && !force) return;
  lastSig = sig; force = false; tickN++;
  ['rc-rank', 'rc-ana', 'rc-ev', 'rc-evg', 'rc-calc', 'rc-car'].forEach(id => { if (id !== want && !(id === 'rc-evg' && want === 'rc-ev')) { const e = document.getElementById(id); if (e) e.remove(); } });
  try {
    if (s.page === 'rank') rankPage(s);
    else if (s.page === 'analysis') anaPage(s);
    else if (s.page === 'event') evPage(s);
    else if (s.page === 'calc') calcPage(s);
    else if (s.page === 'car') carPage(s);
  } catch (e) { /* 單一面板出錯不影響主程式 */ }
}
let force = false;
const refresh = () => { force = true; kick(); };

/* ======================= 排名頁 ======================= */
function rankPage(s) {
  const tab = s.rankTab || 'live';
  const rowsEl = document.querySelector('.cv-brow');
  const anchor = (tab === 'live' || tab === 'border') && rowsEl ? rowsEl.parentElement : null;
  const wrap = slot('rc-rank', anchor);
  if (!wrap) return;
  if (tab === 'live') { card(wrap, 'pins', buildPins, updPins); card(wrap, 'prev', buildPrev, updPrev); }
  if (tab === 'border') card(wrap, 'ovl', buildOvl, updOvl);
  card(wrap, 'remind', buildRemind, updRemind);
  sweep(wrap);
}

/* ---- 時速監控：釘選對手 ---- */
const PIN_KEY = () => 'sekai-race-pins' + (jp() ? '-jp' : '');
const pins = () => (lsGet(PIN_KEY(), []) || []).map(String).slice(0, 5);
const savePins = a => lsSet(PIN_KEY(), a.slice(0, 5));
const spd = (r, k) => {
  if (!r) return null;
  if (jp()) return k === 'h1' ? (r.speed1h != null ? r.speed1h : null) : null;   // 日服追蹤器只有近 1 小時
  const o = r.stats && r.stats[k]; return o && o.speed != null ? o.speed : null;
};
function liveRows() { return APP.ranksOf(S().live) || []; }
function meRow() { const s = S(); return s.pid ? liveRows().find(r => APP.sameUid(r.uid, s.pid)) || null : null; }

function buildPins(el) {
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('時速監控 · 釘選對手'))}</b><span class="rc-sub">${esc(tr('最多 5 位，存在這台裝置'))}</span></div>
    <div class="rc-sub">${esc(tr('比較近 1 小時與近 3 小時的時速，估算照目前速度多久追上（或被追上）。只看得到前 100 名。'))}</div>
    <div class="rc-row"><select class="rc-sel" data-k="pick" aria-label="${esc(tr('選一位玩家'))}" style="flex:1 1 220px"></select>
      <button type="button" class="rc-btn pri" data-a="pin">${esc(tr('釘選'))}</button>
      <button type="button" class="rc-btn" data-a="near">${esc(tr('釘選我前後兩名'))}</button></div>
    <div data-k="me"></div><div class="rc-tw" data-k="tbl"></div><div class="rc-note" data-k="note"></div>`;
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, cur = pins();
    if (a === 'pin') { const v = $(el, '[data-k=pick]').value; if (v && !cur.includes(v)) { if (cur.length >= 5) { APP._toast(tr('最多釘選 5 位，先移除一位')); return; } savePins(cur.concat(v)); } }
    else if (a === 'near') {
      const me = meRow(); if (!me) { APP._toast(tr('先綁定玩家 ID，而且你要在前 100 名')); return; }
      const rows = liveRows(), i = rows.findIndex(r => r === me), add = [rows[i - 2], rows[i - 1], rows[i + 1], rows[i + 2]].filter(Boolean).map(r => String(r.uid));
      savePins(cur.concat(add.filter(u => !cur.includes(u))).slice(0, 5));
    } else if (a === 'rm') savePins(cur.filter(u => u !== b.dataset.u));
    refresh();
  });
  el.addEventListener('input', e => { if (e.target.dataset.me) { const o = lsGet('sekai-race-me', {}) || {}; o[e.target.dataset.me] = e.target.value; lsSet('sekai-race-me', o); updPins(el); } });
}
function updPins(el) {
  const s = S(), rows = liveRows(), cur = pins(), me = meRow(), ck = APP.eventClock(), ended = !!(ck && ck.leftH <= 0);
  const sel = $(el, '[data-k=pick]'), opts = rows.filter(r => r.uid != null && !cur.includes(String(r.uid))).map(r => `<option value="${esc(r.uid)}">#${r.rank} ${esc(r.name || '—')} · ${SH(r.score)}</option>`).join('');
  const keep = sel.value; sel.innerHTML = `<option value="">${esc(tr('選一位前百玩家…'))}</option>` + opts; if (keep) sel.value = keep;
  const man = lsGet('sekai-race-me', {}) || {};
  const myScore = me ? me.score : +String(man.score || '').replace(/,/g, '') || null;
  const my1 = me ? spd(me, 'h1') : (+String(man.speed || '').replace(/,/g, '') || null), my3 = me ? spd(me, 'h3') : my1;
  const meBox = $(el, '[data-k=me]');
  if (me) meBox.innerHTML = `<div class="rc-sub">${esc(fill('我：#{0} · {1} P · 近 1 小時 {2} · 近 3 小時 {3}', me.rank, N(me.score), my1 != null ? SH(my1, '/h') : '—', my3 != null ? SH(my3, '/h') : '—'))}</div>`;
  else if (!meBox.querySelector('input')) meBox.innerHTML = `<div class="rc-sub">${esc(tr('你不在前百或還沒綁定玩家 ID：填自己的分數與時速就能比。'))}</div>
      <div class="rc-row"><label class="rc-f">${esc(tr('我的活動 P'))}<input inputmode="numeric" data-me="score" value="${esc(man.score || '')}"></label>
      <label class="rc-f">${esc(tr('我的時速（P／小時）'))}<input inputmode="numeric" data-me="speed" value="${esc(man.speed || '')}"></label></div>`;
  const tb = $(el, '[data-k=tbl]');
  if (!cur.length) { tb.innerHTML = ''; $(el, '[data-k=note]').textContent = tr('還沒有釘選的對手：從上面的清單挑，或按「釘選我前後兩名」。'); return; }
  const eta = (gap, mine, his) => {
    if (gap == null || mine == null || his == null || ended) return '—';
    if (gap > 0) { const d = mine - his; if (d <= 0) return tr('照目前速度追不上'); const h = gap / d; return ck && !ended && h > ck.leftH ? fill('約 {0}（結算前追不上）', hrs(h)) : fill('約 {0} 追上', hrs(h)); }
    const d = his - mine; if (d <= 0) return tr('差距拉大中'); const h = -gap / d; return ck && !ended && h > ck.leftH ? fill('結算前追不到你（{0}）', hrs(h)) : fill('約 {0} 後被追上', hrs(h));
  };
  const dcls = v => (v == null ? '' : v > 0 ? 'rc-up' : v < 0 ? 'rc-dn' : '');
  const sd = (a, b) => (a == null || b == null ? '' : `<small class="${dcls(b - a)}">${b - a >= 0 ? '+' : ''}${SH(b - a, '/h')}</small>`);
  const body = cur.map(u => {
    const r = rows.find(x => APP.sameUid(x.uid, u));
    if (!r) return `<tr><td class="rc-l">${esc(tr('已不在前百'))}<small>${esc(u.slice(0, 6))}…</small></td><td colspan="4">—</td><td><button type="button" class="rc-x" data-a="rm" data-u="${esc(u)}" aria-label="${esc(tr('移除'))}">×</button></td></tr>`;
    const h1 = spd(r, 'h1'), h3 = spd(r, 'h3'), gap = myScore != null ? r.score - myScore : null;
    return `<tr><td class="rc-l">#${r.rank} ${esc(r.name || '—')}</td><td>${N(r.score)}${gap != null ? `<small class="${dcls(-gap)}">${gap > 0 ? fill('領先我 {0}', SH(gap)) : fill('落後我 {0}', SH(-gap))}</small>` : ''}</td>
      <td>${h1 != null ? SH(h1, '/h') : '—'}${sd(h1, my1)}</td><td>${jp() ? '—' : h3 != null ? SH(h3, '/h') : '—'}${jp() ? '' : sd(h3, my3)}</td>
      <td class="rc-l">${esc(eta(gap, my1, h1))}${jp() ? '' : `<small>${esc(fill('照 3 小時：{0}', eta(gap, my3, h3)))}</small>`}</td>
      <td><button type="button" class="rc-x" data-a="rm" data-u="${esc(r.uid)}" aria-label="${esc(tr('移除'))}">×</button></td></tr>`;
  }).join('');
  tb.innerHTML = `<table class="rc-t"><thead><tr><th>${esc(tr('對手'))}</th><th>${esc(tr('活動 P'))}</th><th>${esc(tr('近 1 小時'))}</th><th>${esc(tr('近 3 小時'))}</th><th>${esc(tr('預估'))}</th><th></th></tr></thead><tbody>${body}</tbody></table>`;
  $(el, '[data-k=note]').textContent = (ended ? tr('活動已結算：時速是結算前的最後統計，追上時間不再有意義。') + ' ' : '')
    + tr('小字是我的時速減去對手的時速（綠色＝我比較快）。追上時間＝分數差 ÷ 時速差，假設雙方都維持目前速度。') + (jp() ? ' ' + tr('日服追蹤器沒有近 3 小時時速。') : '');
}

/* ---- 跟上一期同時間點比較 ---- */
const prevCache = {};
async function prevHist(curId) {
  if (prevCache[curId]) return prevCache[curId];
  /* 加逾時；網路失敗（不是真的沒有那一期）只記 60 秒：以前連線卡住就一直停在「載入上一期的時序…」，
     失敗一次也會整個分頁都顯示「找不到上一期的時序資料」，要重新整理才會好 */
  prevCache[curId] = (async () => {
    let ids = [], bad = false;
    try { ids = await APP.fetchT(APP.HIST + '/index.json', { cache: 'no-cache' }, 15000).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); } catch (e) { bad = true; }
    const cand = (Array.isArray(ids) ? ids : []).map(Number).filter(x => x < +curId).sort((a, b) => b - a).slice(0, 3);
    for (const id of cand) {
      try { const d = await APP.fetchT(APP.HIST + '/' + id + '.json', {}, 45000).then(r => { if (r.ok) return r.json(); if (r.status >= 500) bad = true; return null; }); if (d && Array.isArray(d.samples) && d.samples.length) return d; } catch (e) { bad = true; }
    }
    if (bad) setTimeout(() => { delete prevCache[curId]; }, 60000);
    return null;
  })().catch(() => null);
  return prevCache[curId];
}
function buildPrev(el) {
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('跟上一期同時間點比較'))}</b><label class="rc-tog"><input type="checkbox" data-k="on">${esc(tr('開啟'))}</label></div>
    <div class="rc-sub" data-k="sub">${esc(tr('把本期的名次線與榜線，對齊到上一期開跑後的同一個時間點。'))}</div><div data-k="out"></div>`;
  $(el, '[data-k=on]').checked = !!lsGet('sekai-race-prev', false);
  $(el, '[data-k=on]').addEventListener('change', e => { lsSet('sekai-race-prev', !!e.target.checked); updPrev(el); });
}
function updPrev(el) {
  const out = $(el, '[data-k=out]');
  if (!$(el, '[data-k=on]').checked) { out.innerHTML = ''; return; }
  if (jp()) { out.innerHTML = `<div class="rc-note">${esc(tr('日服沒有逐時的歷史時序，暫時只支援台服。'))}</div>`; return; }
  const ck = APP.eventClock(); if (!ck) { out.innerHTML = `<div class="rc-note">${esc(tr('等待即時排名資料…'))}</div>`; return; }
  out.innerHTML = `<div class="rc-note">${esc(tr('載入上一期的時序…'))}</div>`;
  prevHist(ck.id).then(h => {
    if (!el.isConnected || !$(el, '[data-k=on]').checked) return;   // 等資料時把開關關掉：以前回來照樣把表格畫出來
    if (!h) { out.innerHTML = `<div class="rc-note">${esc(tr('找不到上一期的時序資料。'))}</div>`; return; }
    const pst = new Date(h.startAt).getTime(), pen = new Date(h.aggregateAt).getTime();
    const el0 = Math.min(ck.now, ck.en) - ck.st, at = Math.min(pst + el0, pen) / 1000;
    const pick = arr => { let best = null; for (const x of arr || []) { if (x[0] <= at + 60) best = x; else break; } return best; };
    const smp = pick(h.samples), rk = pick(h.ranks);
    const now = liveRows(), brd = APP.bordersOf(S().borders);
    const lines = [];
    [1, 2, 3, 10, 50, 100].forEach(p => { const c = now.find(r => +r.rank === p), v = rk && rk[p]; if (c && v != null) lines.push([fill('第 {0} 名', p), c.score, v]); });
    (h.tiers || []).forEach((t, i) => { if (t <= 100) return; const c = brd.find(b => +b.rank === t), v = smp && smp[i + 1]; if (c && v != null && c.score > 0) lines.push([TIER(t), c.score, v]); });
    const DB = typeof BORDERS_DB !== 'undefined' ? BORDERS_DB : null, typ = id => { const e = DB && (DB.events || []).find(x => +x.id === +id); return e ? e.type : ''; };
    const t0 = typ(ck.id), t1 = typ(h.eventId);
    const dh = el0 / 36e5;
    out.innerHTML = `<div class="rc-sub">${esc(fill('對齊到第 {0} 期開跑後第 {1} 天 {2} 小時（上一期的 {3}）', h.eventId, Math.floor(dh / 24) + 1, Math.floor(dh % 24), srvT(at * 1000)))}${t0 && t1 && t0 !== t1 ? ' · <span class="rc-warn">' + esc(fill('上一期是{0}、本期是{1}，型態不同只能當參考', t1, t0)) + '</span>' : ''}</div>
      <div class="rc-tw"><table class="rc-t"><thead><tr><th>${esc(tr('名次／段位'))}</th><th>${esc(tr('本期'))}</th><th>${esc(fill('第 {0} 期同時', h.eventId))}</th><th>${esc(tr('差'))}</th></tr></thead><tbody>
      ${lines.map(([n, a, b]) => { const d = b ? a / b - 1 : 0; return `<tr><td class="rc-l">${esc(n)}</td><td>${N(a)}</td><td>${N(b)}</td><td class="${d >= 0 ? 'rc-up' : 'rc-dn'}">${d >= 0 ? '+' : ''}${(d * 100).toFixed(1)}%</td></tr>`; }).join('')}
      </tbody></table></div><div class="rc-note">${esc(tr('上一期的數字來自本站的榜線時序（每 5 分鐘一筆），取對齊時間點之前最近的一筆；活動天數不同時，超過上一期結算的部分用上一期的終線。'))}</div>`;
  });
}

/* ---- 歷屆同類型終線疊圖（分段榜線） ---- */
function buildOvl(el) {
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('歷屆同類型活動的終線'))}</b><span class="rc-sub" data-k="ty"></span></div>
    <div class="rc-sub">${esc(tr('粗線是本期目前的榜線，細線是同型態、同天數的前幾期最終榜線；本期線越接近哪一期，終線多半也落在那附近。'))}</div>
    <div class="rc-chart" data-k="ch"></div><div class="rc-tw" data-k="tbl"></div>`;
}
function updOvl(el) {
  if (typeof BORDERS_DB === 'undefined') { if (APP.loadBorderDB) APP.loadBorderDB(); $(el, '[data-k=ch]').innerHTML = `<div class="rc-note">${esc(tr('載入歷屆榜線…'))}</div>`; return; }
  const DB = BORDERS_DB, ev = APP.eventOf(S().live);
  /* 進行中的這一期多半還沒進榜線資料庫（日服尤其如此）：型態從活動資料（event-info）來，天數用開始到結算的時間 */
  let me = (DB.events || []).find(e => +e.id === +ev.id);
  if (!me && ev.start_at && ev.aggregate_at) {
    if (!S().evInfo && APP.loadEvInfo) APP.loadEvInfo();
    const row = (APP.eiRows ? APP.eiRows() : []).find(x => +x.id === +ev.id);
    const TY = { marathon: '馬拉松', cheerful_carnival: '歡樂嘉年華', world_bloom: 'World Link' };
    if (row && TY[row.type]) me = { id: ev.id, type: TY[row.type], days: Math.round((new Date(ev.aggregate_at) - new Date(ev.start_at)) / 864e5 * 4) / 4 };
  }
  const cur = APP.bordersOf(S().borders).filter(b => b.score > 0);
  if (!me || !cur.length) { el.style.display = 'none'; return; }
  el.style.display = '';
  const T = DB.tiers || [];
  const same = (DB.borders || []).filter(b => +b.id < +ev.id && b.type === me.type && Math.abs((+b.days || 0) - (+me.days || 0)) < 0.6).sort((a, b) => b.id - a.id).slice(0, 5);
  $(el, '[data-k=ty]').textContent = fill('{0} · {1} 天 · 對照 {2} 期', me.type || '', me.days || '', same.length);
  if (!same.length) { $(el, '[data-k=ch]').innerHTML = `<div class="rc-note">${esc(tr('榜線資料庫裡沒有同型態、同天數的前幾期。'))}</div>`; $(el, '[data-k=tbl]').innerHTML = ''; return; }
  const tiers = T.filter(t => cur.some(c => +c.rank === t)).filter(t => same.some(b => b.t[T.indexOf(t)] != null));
  if (tiers.length < 2) { $(el, '[data-k=ch]').innerHTML = ''; $(el, '[data-k=tbl]').innerHTML = ''; return; }   // 表格也清掉：以前圖沒了，下面還留著上一次的數字
  const narrow = (el.clientWidth || 720) < 560, W = narrow ? 400 : 720, H = narrow ? 260 : 300, L = narrow ? 58 : 70, R = narrow ? 18 : 26, TP = 14, B = 30;
  const vals = []; tiers.forEach(t => { const c = cur.find(x => +x.rank === t); if (c) vals.push(c.score); same.forEach(b => { const v = b.t[T.indexOf(t)]; if (v) vals.push(v); }); });
  const lo = Math.log10(Math.max(1, Math.min(...vals))), hi = Math.log10(Math.max(...vals));
  const x = i => L + (W - L - R) * (tiers.length === 1 ? 0.5 : i / (tiers.length - 1));
  const y = v => TP + (H - TP - B) * (1 - (Math.log10(v) - lo) / Math.max(1e-6, hi - lo));
  const path = get => { let d = '', pen = false; tiers.forEach((t, i) => { const v = get(t); if (v) { d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; } else pen = false; }); return d; };
  const COLS = ['#9aa6bf', '#b39ddb', '#80cbc4', '#ffcc80', '#ef9a9a'];
  const grid = []; for (let e = Math.ceil(lo); e <= Math.floor(hi); e++) [1, 3].forEach(m => { const v = m * Math.pow(10, e); if (Math.log10(v) >= lo && Math.log10(v) <= hi) grid.push(v); });
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(tr('本期榜線與歷屆同類型終線'))}">
    ${grid.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--border)" stroke-width="1"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" font-size="13" fill="var(--text-3)">${esc(SH(v))}</text>`).join('')}
    ${tiers.map((t, i) => (i % Math.max(1, Math.ceil(tiers.length / (narrow ? 5 : 9))) && i !== tiers.length - 1) ? '' : `<text x="${x(i).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="13" fill="var(--text-3)">${esc(TIER(t))}</text>`).join('')}
    ${same.map((b, k) => `<path d="${path(t => b.t[T.indexOf(t)])}" fill="none" stroke="${COLS[k % COLS.length]}" stroke-width="1.6" opacity=".9"><title>#${b.id}</title></path>`).join('')}
    <path d="${path(t => { const c = cur.find(q => +q.rank === t); return c && c.score; })}" fill="none" stroke="var(--accent)" stroke-width="3.2" stroke-linejoin="round"/>
    ${tiers.map((t, i) => { const c = cur.find(q => +q.rank === t); return c ? `<circle cx="${x(i).toFixed(1)}" cy="${y(c.score).toFixed(1)}" r="3.4" fill="var(--accent)"/>` : ''; }).join('')}
  </svg>`;
  const nm = id => { const e = (DB.events || []).find(q => +q.id === +id); return e ? e.name : ''; };
  $(el, '[data-k=ch]').innerHTML = svg + `<div class="rc-leg"><span><i style="background:var(--accent);height:4px"></i>${esc(fill('第 {0} 期（本期，目前）', ev.id))}</span>${same.map((b, k) => `<span title="${esc(nm(b.id))}"><i style="background:${COLS[k % COLS.length]}"></i>#${b.id}</span>`).join('')}</div>`;
  const med = t => { const v = same.map(b => b.t[T.indexOf(t)]).filter(Boolean).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };
  $(el, '[data-k=tbl]').innerHTML = `<table class="rc-t"><thead><tr><th>${esc(tr('段位'))}</th><th>${esc(tr('本期目前'))}</th><th>${esc(tr('歷屆終線（最低～最高）'))}</th><th>${esc(tr('中位數'))}</th><th>${esc(tr('目前／中位數'))}</th></tr></thead><tbody>
    ${tiers.map(t => { const c = cur.find(q => +q.rank === t), v = same.map(b => b.t[T.indexOf(t)]).filter(Boolean), m = med(t); return `<tr><td class="rc-l">${esc(TIER(t))}</td><td>${narrow ? SH(c.score) : N(c.score)}</td><td>${SH(Math.min(...v))}～${SH(Math.max(...v))}</td><td>${m ? SH(m) : '—'}</td><td>${m ? Math.round(c.score / m * 100) + '%' : '—'}</td></tr>`; }).join('')}
  </tbody></table>`;
}

/* ---- 結算前提醒（推角／段位） ---- */
const OSHI = () => { try { return +localStorage.getItem('sekai-oshi') || 0; } catch (e) { return 0; } };
function buildRemind(el) {
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('結算前提醒'))}</b><span class="rc-sub">${esc(tr('推播或 Email，跟帳號頁的偵測訂閱同一套'))}</span></div>
    <div class="rc-row"><label class="rc-f">${esc(tr('提前幾小時'))}<select data-k="h">${[1, 3, 6, 12, 24].map(h => `<option value="${h}"${h === 3 ? ' selected' : ''}>${esc(fill('{0} 小時', h))}</option>`).join('')}</select></label>
      <label class="rc-f">${esc(tr('附上我的段位'))}<select data-k="t"><option value="">${esc(tr('不附'))}</option>${[100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000, 20000, 50000, 100000].map(t => `<option value="${t}">${esc(TIER(t))}</option>`).join('')}</select></label></div>
    <label class="rc-tog" style="margin:2px 0 8px"><input type="checkbox" data-k="oshi"><span data-k="oshiL"></span></label>
    <div class="rc-row" style="margin-top:4px"><button type="button" class="rc-btn pri" data-a="go">${esc(tr('建立提醒'))}</button><span class="rc-sub" data-k="msg"></span></div>`;
  const pd = S().pdata || {}, myR = pd.myRank;
  if (myR) { const t = [100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000, 20000, 50000, 100000].find(t => t >= myR); if (t) $(el, '[data-k=t]').value = String(t); }
  el.addEventListener('click', e => {
    if (!e.target.closest('[data-a=go]')) return;
    if (jp()) { APP._toast(tr('日服的結算提醒還沒有接上，目前只支援台服')); return; }
    const h = +$(el, '[data-k=h]').value || 3, t = +$(el, '[data-k=t]').value || 0, oshi = $(el, '[data-k=oshi]').checked ? OSHI() : 0;
    const vals = { what: 'event_end', before_h: h, end_kind: 'aggregate' };
    if (oshi) vals.chara = oshi;
    if (t) vals.tier = t;
    const name = fill('活動結算前 {0} 小時', h) + (oshi ? ' · ' + fill('只限{0}當加成角色', APP.charName(oshi)) : '') + (t ? ' · ' + TIER(t) : '');
    const P = { kind: 'schedule', mode: 'event_end', vals, name };
    if (!S().me) { try { sessionStorage.setItem('sekai-wform-pending', JSON.stringify(P)); } catch (er) {} }
    APP.setState({ wForm: P, wBusy: S().me ? tr('已帶入預設，確認後按建立') : tr('登入後就能建立這條訂閱（表單已帶好）') });
    APP._toast(S().me ? tr('訂閱表單已帶好，確認後按建立') : tr('先登入，表單已帶好'));
    APP.go('account');
    setTimeout(() => { const x = document.getElementById('ac-watch'); if (x) x.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 450);
  });
}
function updRemind(el) {
  const o = OSHI(), cb = $(el, '[data-k=oshi]');
  cb.disabled = !o;
  $(el, '[data-k=oshiL]').textContent = o ? fill('只在推角（{0}）是加成角色的活動提醒', APP.charName(o)) : tr('只在推角是加成角色時提醒（先在快速開關的「推角專屬頁」選推角）');
  $(el, '[data-k=msg]').textContent = jp() ? tr('日服的結算提醒還沒有接上，目前只支援台服') : S().me ? '' : tr('需要登入；按下後先帶你去登入，表單會留著');
}

/* ======================= 分析中心／活動總覽：我的目標線＋80% 區間 ======================= */
function anaPage(s) {
  const wrap = slot('rc-ana', (s.anaTab || 'border') === 'border' ? pageRoot() : null);
  if (!wrap) return;
  card(wrap, 'goal', buildGoal, updGoal);
  sweep(wrap);
}
/* 回測誤差：border-accuracy.json 每期、每段位在 25／50／75／90% 進度的預測 vs 官方終線 → 實際／預測 的比值分布，
   取最接近目前進度那一欄的第 10 與第 90 百分位，乘回本期的預測，就是「照過去的準度，80% 會落在這裡」 */
function ciOf(spec, frac) {
  const D = S().accData; if (!D || !D.events || jp()) return null;
  const taus = (D.taus || [0.25, 0.5, 0.75, 0.9]).slice().sort((a, b) => Math.abs(a - frac) - Math.abs(b - frac));
  const key = String(taus[0]);
  const r = [];
  D.events.forEach(e => (e.tiers || []).concat(e.ranks || []).forEach(t => { if (t.spec !== spec) return; const a = t.at && t.at[key]; if (a && a.pred && t.final) r.push(t.final / a.pred); }));
  if (r.length < 5) return null;
  r.sort((a, b) => a - b);
  const q = p => { const i = (r.length - 1) * p, f = Math.floor(i); return r[f] + (r[Math.min(r.length - 1, f + 1)] - r[f]) * (i - f); };
  return { lo: q(0.1), hi: q(0.9), n: r.length, tau: taus[0], all: r };
}
const GOAL_T = [100, 500, 1000, 2000, 5000, 10000, 20000, 50000];
function buildGoal(el) {
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('我的目標線'))}</b><span class="rc-sub" data-k="ci"></span></div>
    <div class="rc-sub">${esc(tr('填目前的活動 P 和結算前還能跑幾小時，算出每條線需要的時速，並用預測的 80% 區間估被擠出的風險。'))}</div>
    <div class="rc-row"><label class="rc-f">${esc(tr('目前活動 P'))}<input inputmode="numeric" data-k="cur"></label>
      <label class="rc-f">${esc(tr('還能跑幾小時'))}<input inputmode="decimal" class="rc-w6" data-k="h"></label>
      <label class="rc-f">${esc(tr('我的時速（選填）'))}<input inputmode="numeric" data-k="spd"></label></div>
    <div class="rc-tw" data-k="tbl"></div><div class="rc-note" data-k="note"></div>`;
  const g = lsGet('sekai-race-goal', {}) || {};
  ['cur', 'h', 'spd'].forEach(k => { if (g[k] != null) $(el, '[data-k=' + k + ']').value = g[k]; });
  el.addEventListener('input', () => { const o = {}; ['cur', 'h', 'spd'].forEach(k => { o[k] = $(el, '[data-k=' + k + ']').value; }); lsSet('sekai-race-goal', o); updGoal(el); });
  el.addEventListener('click', e => { if (e.target.closest('[data-a=all]')) { el._all = !el._all; updGoal(el); const b = $(el, '[data-a=all]'); if (b) b.focus(); } });
}
function updGoal(el) {
  // accData.failed＝上次是連線失敗（不是沒有這份檔案）：再試一次；loadAccData 自己有 60 秒冷卻，不會每按一個字就打一次
  const a = S().accData; if ((!a || a.failed) && APP.loadAccData) APP.loadAccData();
  const ba = APP._baLast || APP.borderAnalysis(), tb = $(el, '[data-k=tbl]'), note = $(el, '[data-k=note]');
  const ck = ba && ba.clock;
  if (!ba || !ck) { tb.innerHTML = ''; note.textContent = tr('等待即時排名資料…'); return; }
  if (ck.leftH <= 0) { tb.innerHTML = ''; $(el, '[data-k=ci]').textContent = ''; note.textContent = tr('這一期已結算；下一期開跑後，這裡會依你的分數與可跑時數算出需要的時速。'); return; }
  const pd = S().pdata || {};
  const curIn = $(el, '[data-k=cur]'), hIn = $(el, '[data-k=h]'), spIn = $(el, '[data-k=spd]');
  curIn.placeholder = pd.myScore != null ? N(pd.myScore) : '0';
  hIn.placeholder = ck.leftH.toFixed(1);
  spIn.placeholder = pd.mySpeed ? N(pd.mySpeed) : '';
  const cur = num(el, '[data-k=cur]', pd.myScore != null ? pd.myScore : 0), H = Math.max(0.1, Math.min(ck.leftH, num(el, '[data-k=h]', ck.leftH)));
  const mySp = num(el, '[data-k=spd]', pd.mySpeed || 0);
  const reach = mySp > 0 ? cur + mySp * H : null;
  let ciN = 0, ciTau = 0;
  /* 手機與活動總覽的窄欄用三欄：區間、保險、風險疊在第二行；預設只列活動總覽榜線表的段位，其餘按「全部段位」 */
  const nar = (tb.clientWidth || innerWidth) < 600, cut = ba.rows.filter(r => GOAL_T.includes(r.rank)), short = cut.length > 0 && cut.length < ba.rows.length;
  const rows = (short && !el._all ? cut : ba.rows).map(r => {
    const ci = ciOf('T' + r.rank, ck.frac);
    let lo = r.lo, hi = r.hi, src = 'model';
    if (ci) { lo = r.proj * ci.lo; hi = r.proj * ci.hi; src = 'bt'; ciN = ci.n; ciTau = ci.tau; }
    const need = Math.max(0, r.proj - cur) / H, needHi = hi != null ? Math.max(0, hi - cur) / H : null;
    let risk = '', cls = '';
    if (reach != null) {
      if (ci) { const p = ci.all.filter(x => r.proj * x > reach).length / ci.all.length; risk = p <= 0.1 ? tr('安全') : fill('約 {0}% 會被擠出', Math.round(p * 100)); cls = p <= 0.1 ? 'rc-up' : p >= 0.5 ? 'rc-dn' : 'rc-warn'; }
      else if (hi != null) { risk = reach >= hi ? tr('安全') : reach >= r.proj ? tr('有風險') : reach >= lo ? tr('高風險') : tr('很可能被擠出'); cls = reach >= hi ? 'rc-up' : reach >= r.proj ? 'rc-warn' : 'rc-dn'; }
      else { risk = reach >= r.proj ? tr('照預測可達') : tr('照預測不夠'); cls = reach >= r.proj ? 'rc-up' : 'rc-dn'; }
    }
    if (nar) return `<tr><td class="rc-l">${esc(TIER(r.rank))}${risk ? `<small class="${cls}">${esc(risk)}</small>` : ''}</td><td>${SH(r.proj)}${lo != null ? `<small>${SH(lo)}～${SH(hi)}</small>` : ''}</td>
      <td>${need > 0 ? SH(need, '/h') : esc(tr('已達'))}${needHi != null ? `<small>${esc(tr('保險'))} ${needHi > 0 ? SH(needHi, '/h') : esc(tr('已達'))}</small>` : ''}</td></tr>`;
    return `<tr><td class="rc-l">${esc(TIER(r.rank))}</td><td>${SH(r.proj)}</td><td>${lo != null ? SH(lo) + '～' + SH(hi) : '—'}${src === 'model' && lo != null ? `<small>${esc(tr('模型區間'))}</small>` : ''}</td>
      <td>${need > 0 ? SH(need, '/h') : esc(tr('已達'))}</td><td>${needHi != null ? (needHi > 0 ? SH(needHi, '/h') : esc(tr('已達'))) : '—'}</td>${reach != null ? `<td class="${cls}">${esc(risk)}</td>` : ''}</tr>`;
  }).join('');
  $(el, '[data-k=ci]').textContent = ciN ? fill('80% 區間：{0} 期回測、進度 {1}% 時的誤差', ciN, Math.round(ciTau * 100)) : jp() ? tr('日服：區間是模型自己的 P10～P90（回測只有台服）') : '';
  const more = short ? `<button type="button" class="rc-btn" data-a="all" aria-expanded="${!!el._all}" style="margin-top:8px">${esc(el._all ? tr('收起') : tr('全部段位'))}</button>` : '';
  if (nar) tb.innerHTML = `<table class="rc-t rc-goal"><thead><tr><th>${esc(tr('段位'))}</th><th>${esc(tr('預測終線'))}</th><th>${esc(tr('需要時速'))}</th></tr></thead><tbody>${rows}</tbody></table>${more}`;
  else tb.innerHTML = `<table class="rc-t"><thead><tr><th>${esc(tr('段位'))}</th><th>${esc(tr('預測終線'))}</th><th>${esc(tr('80% 落在'))}</th><th>${esc(tr('需要時速'))}</th><th>${esc(tr('保險（區間上緣）'))}</th>${reach != null ? `<th>${esc(tr('被擠出風險'))}</th>` : ''}</tr></thead><tbody>${rows}</tbody></table>${more}`;
  note.textContent = fill('以 {0} 小時計（結算前還有 {1}）。', H.toFixed(1), hrs(ck.leftH)) + (reach != null ? fill('照你的時速，結算時約 {0} P。', N(reach)) + ' ' : tr('填「我的時速」會多一欄被擠出的風險。') + ' ')
    + tr('需要時速＝（預測終線 − 目前 P）÷ 可跑時數；要穩一點就看「保險」（區間上緣）。');
}

/* ======================= 活動總覽：目標線＋持卡缺口 ======================= */
function evPage(s) {
  const wrap = slot('rc-ev', document.getElementById('ev-gap') || pageRoot());
  if (!wrap) return;
  card(wrap, 'gap', buildGap, updGap);
  sweep(wrap);
  /* 目標線放在榜線卡片後面（templates/event.html 的 #ev-goal） */
  const ck = APP.eventClock(), g = slot('rc-evg', ck && ck.leftH > 0 ? document.getElementById('ev-goal') : null);
  if (g) { card(g, 'goal', buildGoal, updGoal); sweep(g); }
}

/* ---- 持卡與加成：這期加成角色／屬性 ---- */
const ATTRS = ['cool', 'happy', 'mysterious', 'cute', 'pure'];
const UNITS = ['ln', 'mmj', 'vbs', 'wxs', 'n25', 'vs'];
function needCards() {
  const s = S();
  if (!(s.rateCards || []).length && !s.rateLoad && APP.loadCards) APP.loadCards();
  if (!s.evInfo && APP.loadEvInfo) APP.loadEvInfo();
  if (!APP._own && APP.ownLoad) APP.ownLoad();
}
/* 目前（或下一期）活動的加成：角色（虛擬歌手要看支援團）、屬性、卡面額外加成 */
function curBonus() {
  const rows = APP.eiRows ? APP.eiRows() : []; if (!rows.length) return null;
  const live = APP.eventOf(S().live), e = rows.find(x => +x.id === +live.id && Date.now() < x.c) || APP.eiAuto(rows);
  if (!e) return null;
  const extra = {}; (e.cards || []).forEach(c => { if (+c[6] > 0) extra[c[0]] = +c[6]; });
  return { e, attr: e.attr, chars: e.chars || [], extra, wl: e.type === 'world_bloom' };
}
function cardBonus(c, B) {
  const cid = c[1], sup = c[5], unit = cid >= 21 ? (sup >= 0 ? UNITS[sup] : 'vs') : null;
  const chOk = B.chars.some(([id, u]) => +id === cid && (cid < 21 || !u || u === unit));
  const atOk = B.attr === 'all' || ATTRS[c[3]] === B.attr;
  return { ch: chOk, at: atOk, v: (chOk ? 25 : 0) + (atOk ? 25 : 0) + (B.extra[c[0]] || 0) };
}
function bestTeam(cards, B) {
  const scored = cards.map(c => Object.assign({ c }, cardBonus(c, B))).sort((a, b) => b.v - a.v || b.c[2] - a.c[2]);
  const team = [], used = new Set();
  for (const x of scored) { if (used.has(x.c[1])) continue; team.push(x); used.add(x.c[1]); if (team.length === 5) break; }
  return { team, sum: team.reduce((a, x) => a + x.v, 0) };
}
function ownedCards() { const own = APP._own; const all = S().rateCards || []; return own && own.size ? all.filter(c => own.has(c[0])) : []; }
function buildGap(el) {
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('這期加成的持卡缺口'))}</b><span class="rc-sub" data-k="ev"></span></div><div data-k="out"></div>`;
  el.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) APP.go(b.dataset.go); });
}
function updGap(el) {
  needCards();
  const B = curBonus(), out = $(el, '[data-k=out]');
  if (!B || !(S().rateCards || []).length) { out.innerHTML = `<div class="rc-note">${esc(tr('載入活動與卡片資料…'))}</div>`; return; }
  $(el, '[data-k=ev]').textContent = fill('第 {0} 期 · {1}', B.e.id, B.e.name);
  if (B.wl) { out.innerHTML = `<div class="rc-note">${esc(tr('World Link 每章的加成角色不同，請看 WL 專區的配隊建議。'))}</div>`; return; }
  const own = ownedCards();
  if (!own.length) { out.innerHTML = `<div class="rc-note">${esc(tr('還沒有持卡紀錄：到「收集率」勾選持有的卡，或用玩家 ID 匯入，這裡就會列出缺哪些角色、哪個屬性。'))}</div><div class="rc-row"><button type="button" class="rc-btn" data-go="collect">${esc(tr('去收集率'))}</button></div>`; return; }
  const ids = [...new Set(B.chars.map(x => +x[0]))];
  const AZ = APP.ATTR_ZH || {};
  const attrN = B.attr === 'all' ? own.length : own.filter(c => ATTRS[c[3]] === B.attr).length;
  const chips = ids.map(id => {
    const mine = own.filter(c => cardBonus(c, B).ch && c[1] === id), both = mine.filter(c => cardBonus(c, B).at).length;
    return `<span class="rc-chip${mine.length ? '' : ' gap'}"><i style="background:${esc((APP.CHARA_COLOR || {})[id] || '#888')}"></i>${esc(APP.chS(id) || APP.charName(id))} ${mine.length ? esc(fill('{0} 張（同屬性 {1}）', mine.length, both)) : esc(tr('沒有'))}</span>`;
  }).join('');
  const bt = bestTeam(own, B), full = bestTeam((S().rateCards || []), B);
  const miss = ids.filter(id => !own.some(c => c[1] === id && cardBonus(c, B).ch));
  const extraOwn = Object.keys(B.extra).filter(id => APP._own.has(+id)).length, extraN = Object.keys(B.extra).length;
  out.innerHTML = `<div class="rc-sub">${esc(fill('加成屬性：{0}　·　加成角色 {1} 位', B.attr === 'all' ? tr('全屬性') : (AZ[B.attr] || B.attr), ids.length))}</div>
    <div class="rc-chips">${chips}</div>
    <div class="rc-kpi"><div><span>${esc(tr('我能湊到的加成'))}</span><b>+${bt.sum}%</b><small>${esc(fill('滿配（全卡池）+{0}%', full.sum))}</small></div>
      <div><span>${esc(tr('同屬性的卡'))}</span><b>${attrN}</b><small>${esc(B.attr === 'all' ? tr('全屬性都算') : fill('屬性 {0}', AZ[B.attr] || B.attr))}</small></div>
      <div><span>${esc(tr('當期加成卡'))}</span><b>${extraOwn}／${extraN}</b><small>${esc(tr('有卡面額外加成的卡'))}</small></div></div>
    <div class="rc-note">${miss.length ? '<span class="rc-warn">' + esc(fill('缺口：沒有 {0} 的卡。', miss.map(id => APP.chS(id) || APP.charName(id)).join('、'))) + '</span> ' : ''}${esc(tr('加成照「角色 +25%、屬性 +25%、卡面額外另計」估，不含專精加成；同一隊不能放同一位角色。'))}</div>
    ${bt.sum < full.sum ? `<div class="rc-row"><button type="button" class="rc-btn" data-go="bonuscards">${esc(tr('看加成卡參考'))}</button></div>` : ''}`;
}

/* ======================= 計算中心：控分精準 P、摸魚表持卡組隊 ======================= */
function calcPage(s) {
  const wrap = slot('rc-calc', (s.ctab === 'ctrl' || s.ctab === 'moyu') ? pageRoot() : null);
  if (!wrap) return;
  if (s.ctab === 'ctrl') card(wrap, 'exact', buildExact, updExact);
  if (s.ctab === 'moyu') card(wrap, 'own', buildOwn, updOwn);
  sweep(wrap);
}
function buildExact(el) {
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('目標精準 P（單局）'))}</b><span class="rc-sub" data-k="mode"></span></div>
    <div class="rc-sub">${esc(tr('想讓這一局剛好拿到某個數字（例如保持排名的整數尾數）：填單局活動 P，列出哪一首（看曲目係數）、吃幾火、分數要打在哪個區間。'))}</div>
    <div class="rc-row"><label class="rc-f">${esc(tr('單局目標活動 P'))}<input inputmode="numeric" data-k="t" placeholder="1234"></label>
      <label class="rc-f">${esc(tr('最多吃幾火'))}<select data-k="f">${[0, 1, 2, 3, 5, 7, 10].map(f => `<option value="${f}"${f === 10 ? ' selected' : ''}>${f}</option>`).join('')}</select></label></div>
    <div class="rc-tw" data-k="out"></div><div class="rc-note" data-k="note"></div>`;
  const v = lsGet('sekai-race-exact', null); if (v) { $(el, '[data-k=t]').value = v.t || ''; if (v.f != null) $(el, '[data-k=f]').value = String(v.f); }
  const on = () => { lsSet('sekai-race-exact', { t: $(el, '[data-k=t]').value, f: +$(el, '[data-k=f]').value }); updExact(el); };
  el.addEventListener('input', on); el.addEventListener('change', on);
}
/* 曲庫還沒載到：以前一律寫「載入曲庫…」，載入失敗（state.epErr）也看不出來、沒得重試。失敗時改顯示那句錯誤，點一下重抓 */
function epWait(note) {
  const er = S().epErr;
  if (!er && APP.loadEpSongs) APP.loadEpSongs();
  note.textContent = er ? tr(er) : tr('載入曲庫…');
  note.style.cursor = er ? 'pointer' : ''; note.onclick = er && APP.loadEpSongs ? () => APP.loadEpSongs(true) : null;
}
function updExact(el) {
  const s = S(), multi = (APP.ctrlModeOf ? APP.ctrlModeOf(s) : (s.mode === 'multi' || s.mode === 'cheer' ? 'multi' : 'solo')) === 'multi';
  $(el, '[data-k=mode]').textContent = fill('{0} · 加成 {1}%', multi ? tr('協力') : tr('單人'), +s.bonus || 0);
  const T = num(el, '[data-k=t]', 0), fmax = +$(el, '[data-k=f]').value, out = $(el, '[data-k=out]'), note = $(el, '[data-k=note]');
  if (!(s.epSongs || []).length) { out.innerHTML = ''; epWait(note); return; }
  note.style.cursor = ''; note.onclick = null;   // 曲庫有了：收掉「點此重試」
  if (!(T > 0)) { out.innerHTML = ''; note.textContent = tr('填一個正整數，例如 1234。'); return; }
  if (T > 60000) { out.innerHTML = ''; note.textContent = tr('單局活動 P 最多幾萬，這個數字一局打不到；總量請用上面的「目前／目標活動 P」。'); return; }
  const bo = +s.bonus || 0, pw = +s.power || 0, step = multi ? 17000 : 20000, B0 = multi ? 123 : 100, C = multi ? 0.075 * pw * 5 : 0;
  const EM = APP.EM || {}, ENERGY = [0, 1, 2, 3, 5, 7, 10].filter(f => f <= fmax);
  /* 同一個曲目係數的歌，可打出的分數上限依歌而異：用目前隊伍算每首的上限，挑「上限最高」的那首當代表，另列同係數的其他歌數 */
  const byRate = {};
  (s.epSongs || []).forEach(song => {
    const d = song.d && (song.d[s.diff] || song.d.M || song.d.X); if (!d || !song.rate) return;
    const mx = Math.floor(APP.calcSongScore(d, multi ? 'multi' : 'solo', +s.power || 0, +s.skill || 0, +s.s6 || 0) * 1.08);
    const o = byRate[song.rate]; if (!o || mx > o.max) byRate[song.rate] = { rate: song.rate, song, max: mx, n: (o ? o.n : 0) + 1 }; else o.n++;
  });
  const sols = [];
  Object.values(byRate).forEach(R => {
    for (const f of ENERGY) {
      const m = EM[f] || 1; if (T % m) continue;
      const per = T / m;
      for (let base = B0; base <= B0 + Math.floor((R.max + C) / step) + 1; base++) {
        const s1 = Math.max(0, Math.ceil((base - B0) * step - C)), s2 = Math.min(R.max, Math.ceil((base - B0 + 1) * step - C) - 1);
        if (s2 < s1) continue;
        if (APP.calcEPValue(multi ? 'multi' : 'solo', s1, R.rate, bo, 1, pw, 0) !== per) continue;   // 跟計算中心同一條式子（含浮點捨去的順序）
        sols.push({ R, f, m, base, s1, s2, easy: s2 >= 500000 });
      }
    }
  });
  sols.sort((a, b) => (b.easy - a.easy) || (a.f - b.f) || (b.s2 - a.s2));
  if (!sols.length) { out.innerHTML = ''; note.textContent = fill('目前加成 {0}% 下，沒有任何一首、任何火數能剛好打出 {1} P。試試加減 1～2 P，或調整加成。', +s.bonus || 0, N(T)); return; }
  out.innerHTML = `<table class="rc-t"><thead><tr><th>${esc(tr('歌曲（曲目係數）'))}</th><th>${esc(tr('火'))}</th><th>${esc(tr('分數要落在'))}</th><th>${esc(tr('單局 P'))}</th></tr></thead><tbody>
    ${sols.slice(0, 12).map(x => `<tr><td class="rc-l">${esc(x.R.song.t)}<small>${esc(fill('係數 {0}％ · 同係數 {1} 首', x.R.rate, x.R.n))}</small></td><td>${x.f}${esc(fill('（×{0}）', x.m))}</td><td>${N(x.s1)}～${N(x.s2)}${x.easy ? '' : `<small class="rc-warn">${esc(tr('要壓到 50 萬以下'))}</small>`}</td><td>${N(T)}</td></tr>`).join('')}
  </tbody></table>`;
  note.textContent = (multi ? tr('協力：分數區間用共用設定的綜合力算。') + ' ' : '') + fill('共 {0} 種組合，好打（分數 50 萬以上）、少火的排前面。分數上限照目前隊伍估，打不到的區間不列。', sols.length);
}

function buildOwn(el) {
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('只看我持有的卡：組隊建議'))}</b><span class="rc-sub" data-k="ev"></span></div>
    <div class="rc-sub">${esc(tr('從你的持卡紀錄挑出這期加成最高的五張（同一位角色只放一張），把加成帶進摸魚表重新排序。'))}</div><div data-k="out"></div>`;
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'apply') { APP.setState({ bonus: +b.dataset.v }); APP._toast(fill('已把活動加成改成 {0}%', b.dataset.v)); }
    else if (b.dataset.a === 'go') APP.go('collect');
  });
}
function updOwn(el) {
  needCards();
  const B = curBonus(), out = $(el, '[data-k=out]');
  if (!B || !(S().rateCards || []).length) { out.innerHTML = `<div class="rc-note">${esc(tr('載入活動與卡片資料…'))}</div>`; return; }
  $(el, '[data-k=ev]').textContent = fill('第 {0} 期 · {1}', B.e.id, B.e.name);
  if (B.wl) { out.innerHTML = `<div class="rc-note">${esc(tr('World Link 每章的加成角色不同，請看 WL 專區的配隊建議。'))}</div>`; return; }
  const own = ownedCards();
  if (!own.length) { out.innerHTML = `<div class="rc-note">${esc(tr('還沒有持卡紀錄：到「收集率」勾選，或用玩家 ID 匯入。'))}</div><div class="rc-row"><button type="button" class="rc-btn" data-a="go">${esc(tr('去收集率'))}</button></div>`; return; }
  const bt = bestTeam(own, B), AZ = APP.ATTR_ZH || {};
  out.innerHTML = `<div class="rc-tw"><table class="rc-t"><thead><tr><th>${esc(tr('卡片'))}</th><th>${esc(tr('角色'))}</th><th>${esc(tr('屬性'))}</th><th>${esc(tr('加成'))}</th></tr></thead><tbody>
    ${bt.team.map(x => `<tr><td class="rc-l">${esc(x.c[7])}<small>${window.SekaiRar.html(x.c[2])}</small></td><td class="rc-l">${esc(APP.chS(x.c[1]) || APP.charName(x.c[1]))}${x.ch ? '' : `<small>${esc(tr('非加成角色'))}</small>`}</td><td class="rc-l">${esc(AZ[ATTRS[x.c[3]]] || '')}${x.at ? '' : `<small>${esc(tr('非加成屬性'))}</small>`}</td><td>+${x.v}%</td></tr>`).join('')}
  </tbody></table></div>
  <div class="rc-row"><button type="button" class="rc-btn pri" data-a="apply" data-v="${bt.sum}">${esc(fill('帶入摸魚表（加成 {0}%）', bt.sum))}</button><span class="rc-sub">${esc(fill('目前共用設定的加成：{0}%', +S().bonus || 0))}</span></div>
  <div class="rc-note">${esc(tr('加成照「角色 +25%、屬性 +25%、卡面額外另計」估，不含專精加成；綜合力請另外在共用設定填。'))}</div>`;
}

/* ======================= 車隊頁：車隊試算、班表匯出、唯讀範例班表 ======================= */
function carPage(s) {
  const wrap = slot('rc-car', pageRoot());
  if (!wrap) return;
  /* 有班表：試算只放在班表、統計分頁，範例班表不放；沒有班表（未登入、連不上、沒有車隊）：範例排在試算前面 */
  const has = !!(s.carStates && Object.keys(s.carStates).length), tab = s.carTab || 'sched';
  if (has) card(wrap, 'exp', buildExp, updExp);
  else card(wrap, 'sample', buildSample, null);
  if (!has || tab === 'sched' || tab === 'stats') card(wrap, 'crew', buildCrew, updCrew);
  sweep(wrap);
}
const SEATS = ['P1', 'P2', 'P3', 'P4', 'P5'];
function buildCrew(el) {
  const saved = lsGet('sekai-race-crew', null), s = S();
  const def = SEATS.map(() => ({ p: +s.power || 250000, b: +s.bonus || 250, e: Math.round((+s.skill || 2.5) * 100) }));
  const M = Array.isArray(saved && saved.m) && saved.m.length === 5 ? saved.m : def, L = [tr('綜合力'), tr('活動加成 %'), tr('實效值 %'), tr('每局 P')];
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('車隊試算'))}</b><span class="rc-sub" data-k="song"></span></div>
    <div class="rc-sub">${esc(tr('填每位成員的綜合力、活動加成與實效值，算整車每局活動 P、時速，再依目標反推要排幾班。'))}<span data-k="nologin"> ${esc(tr('不用登入。'))}</span></div>
    <div class="rc-tw"><table class="rc-t rc-crew"><thead><tr><th>${esc(tr('位置'))}</th><th>${esc(L[0])}</th><th>${esc(L[1])}</th><th>${esc(L[2])}</th><th>${esc(L[3])}</th></tr></thead><tbody>
    ${M.map((m, i) => `<tr><td class="rc-l">${SEATS[i]}<small>${esc(i === 0 ? tr('跑者') : i === 1 ? tr('S6 位') : tr('推手'))}</small></td>
      <td data-l="${esc(L[0])}"><input class="rc-sel rc-in rc-inp" inputmode="numeric" data-m="${i}" data-f="p" value="${esc(m.p)}" aria-label="${esc(SEATS[i] + ' ' + L[0])}"></td>
      <td data-l="${esc(L[1])}"><input class="rc-sel rc-in" inputmode="decimal" data-m="${i}" data-f="b" value="${esc(m.b)}" aria-label="${esc(SEATS[i] + ' ' + L[1])}"></td>
      <td data-l="${esc(L[2])}"><input class="rc-sel rc-in" inputmode="decimal" data-m="${i}" data-f="e" value="${esc(m.e)}" aria-label="${esc(SEATS[i] + ' ' + L[2])}"></td>
      <td data-ep="${i}" data-l="${esc(L[3])}">—</td></tr>`).join('')}
    </tbody></table></div>
    <div class="rc-row"><label class="rc-f">${esc(tr('吃幾火'))}<select data-k="fire">${[0, 1, 2, 3, 5, 7, 10].map(f => `<option value="${f}"${f === (saved && saved.fire != null ? saved.fire : 3) ? ' selected' : ''}>${f}</option>`).join('')}</select></label>
      <label class="rc-f">${esc(tr('跑者目前 P'))}<input inputmode="numeric" data-k="cur" value="${esc(saved && saved.cur || '')}"></label>
      <label class="rc-f">${esc(tr('目標 P'))}<input inputmode="numeric" data-k="goal" value="${esc(saved && saved.goal || '')}" placeholder="${esc(tr('例：30000000'))}"></label>
      <label class="rc-f">${esc(tr('每班幾小時'))}<input inputmode="decimal" class="rc-w6" data-k="shift" value="${esc(saved && saved.shift || 1)}"></label></div>
    <div class="rc-kpi" data-k="kpi"></div><div class="rc-note" data-k="note"></div>`;
  const save = () => {
    const m = SEATS.map((_, i) => ({ p: +($(el, `[data-m="${i}"][data-f=p]`).value) || 0, b: +($(el, `[data-m="${i}"][data-f=b]`).value) || 0, e: +($(el, `[data-m="${i}"][data-f=e]`).value) || 0 }));
    lsSet('sekai-race-crew', { m, fire: +$(el, '[data-k=fire]').value, cur: $(el, '[data-k=cur]').value, goal: $(el, '[data-k=goal]').value, shift: $(el, '[data-k=shift]').value });
    updCrew(el);
  };
  el.addEventListener('input', save); el.addEventListener('change', save);
}
function updCrew(el) {
  const s = S();
  const note = $(el, '[data-k=note]');
  $(el, '[data-k=nologin]').hidden = !!(s.me || APP._carLinkOn);
  if (!(s.epSongs || []).length) { epWait(note); return; }
  note.style.cursor = ''; note.onclick = null;
  const song = APP.songById(s.songKey) || (s.epSongs || [])[0], d = song && song.d && (song.d[s.diff] || song.d.M);
  if (!song || !d) return;
  $(el, '[data-k=song]').textContent = fill('{0} · 曲目係數 {1}% · {2} 秒＋間隔 {3} 秒（計算中心的共用設定）', song.t, song.rate, song.time, APP.ivOf());
  const m = SEATS.map((_, i) => ({ p: Math.max(0, num(el, `[data-m="${i}"][data-f=p]`, 0)), b: Math.max(0, num(el, `[data-m="${i}"][data-f=b]`, 0)), e: Math.max(0, Math.min(288, num(el, `[data-m="${i}"][data-f=e]`, 0))) }));
  /* 協力：五個技能格各由一位成員的隊長觸發 → 技能取五人實效值平均；第 6 個（安可）技能照車隊慣例由 P2（S6 位）觸發。
     分數照各人自己的綜合力算（calcSongScore），活動 P 的協力加分用五人綜合力合計（calcEPValue 的 0.075×綜合力×5 傳平均）。 */
  const avgE = m.reduce((a, x) => a + x.e, 0) / 5 / 100, s6 = m[1].e / 100, sumP = m.reduce((a, x) => a + x.p, 0);
  const fire = +$(el, '[data-k=fire]').value, F = (APP.EM || {})[fire] || 1;
  const eps = m.map(x => APP.calcEPValue('multi', APP.calcSongScore(d, 'multi', x.p, avgE, s6), song.rate, x.b, F, sumP / 5, 0));
  eps.forEach((v, i) => { const c = el.querySelector(`[data-ep="${i}"]`); if (c) c.textContent = N(v); });
  const cycle = song.time + APP.ivOf(), gph = 3600 / cycle, run = eps[0] * gph, all = eps.reduce((a, b) => a + b, 0);
  const cur = num(el, '[data-k=cur]', 0), goal = num(el, '[data-k=goal]', 0), sh = Math.max(0.25, num(el, '[data-k=shift]', 1));
  const ck = APP.eventClock(), need = goal > cur && run > 0 ? (goal - cur) / run : null, shifts = need != null ? Math.ceil(need / sh) : null;
  const left = ck && ck.leftH > 0 ? ck.leftH : null;
  $(el, '[data-k=kpi]').innerHTML = `<div><span>${esc(tr('跑者每局 P'))}</span><b>${N(eps[0])}</b><small>${esc(fill('{0} 火（×{1}）', fire, F))}</small></div>
    <div><span>${esc(tr('整車每局 P（五人合計）'))}</span><b>${N(all)}</b></div>
    <div><span>${esc(tr('跑者時速'))}</span><b>${SH(run, '/h')}</b><small>${esc(fill('每小時約 {0} 局', gph.toFixed(1)))}</small></div>
    <div><span>${esc(tr('整車時速'))}</span><b>${SH(all * gph, '/h')}</b></div>
    <div><span>${esc(tr('要排幾班'))}</span><b>${shifts != null ? fill('{0} 班', shifts) : '—'}</b><small>${need != null ? esc(fill('約 {0}，每班 {1} 小時', hrs(need), sh)) : esc(tr('填目前 P 與目標 P'))}</small></div>
    ${left && need != null ? `<div><span>${esc(tr('結算前每天'))}</span><b>${esc(hrs(need / Math.max(1, left / 24)))}</b><small>${esc(fill('還剩 {0}', hrs(left)))}</small></div>` : ''}`;
  const warn = left && need != null && need > left ? fill('需要 {0}，但結算前只剩 {1}：要換更快的歌、多吃火或加強隊伍。', hrs(need), hrs(left)) + ' ' : '';
  $(el, '[data-k=note]').innerHTML = (warn ? '<span class="rc-warn">' + esc(warn) + '</span>' : '') + esc(tr('估算：分數依各人綜合力與五人平均實效值（S6 用 P2）算，是近似值；歌曲、難度、每場間隔跟計算中心的共用設定同步。'));
}

/* ---- 班表匯出 ---- */
function schedRows(st, carName) {
  const out = [];
  (st && st.days || []).forEach(day => (day.rows || []).forEach(r => {
    const p1 = r.p1 && typeof r.p1 === 'object' ? r.p1.name : (r.p1 || st.p1 || '');
    const seat = p => { const x = (r.seats || []).find(q => q.pos === p); return x && x.name ? String(x.name).replace(/<[^>]+>/g, '') + (x.bonus ? ' ' + x.bonus : '') + ((x.tags || []).length ? '（' + x.tags.map(t => t.label).join('、') + '）' : '') : ''; };
    const h = String(r.hour || ''), hh = parseInt(h, 10);
    out.push([carName || '', day.date, isFinite(hh) ? String(hh % 24).padStart(2, '0') + '-' + String((hh + 1) % 24).padStart(2, '0') : h, String(p1 || '').replace(/<[^>]+>/g, ''), seat('p2'), seat('p3'), seat('p4'), seat('p5'), r.locked ? tr('已鎖') : '', (r.waitlist || []).join('、'), r.applicants ? String(r.applicants) : '']);
  }));
  return out;
}
const HEAD = () => [tr('車'), tr('日期'), tr('時段'), tr('跑者'), 'P2（S6）', 'P3', 'P4', 'P5', tr('鎖定'), tr('候補'), tr('報班人數')];
const csvCell = v => { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
function download(name, text) {
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
async function copyTsv(rows) {
  const t = rows.map(r => r.map(v => String(v == null ? '' : v).replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
  try { await navigator.clipboard.writeText(t); APP._toast(tr('已複製：到 Google 試算表點 A1 貼上')); }
  catch (e) { APP._toast(tr('瀏覽器不讓複製，改下載 CSV')); download('schedule.csv', rows.map(r => r.map(csvCell).join(',')).join('\r\n')); }
}
function exportAll(kind, data) {
  const rows = [HEAD()].concat(data);
  if (kind === 'csv') download('schedule-' + new Date().toISOString().slice(0, 10) + '.csv', rows.map(r => r.map(csvCell).join(',')).join('\r\n'));
  else copyTsv(rows);
}
function liveSchedData() {
  const s = S(), st = s.carStates || {};
  return Object.keys(st).sort().flatMap(no => schedRows(st[no], (APP.CAR_NAMES && APP.CAR_NAMES[+no]) || fill('{0} 車', no)));
}
function buildExp(el) {
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('班表匯出'))}</b><span class="rc-sub" data-k="n"></span></div>
    <div class="rc-sub">${esc(tr('把目前載入的班表（每一車、每一天）存成 CSV，或複製成可以直接貼進 Google 試算表的格式。'))}</div>
    <div class="rc-row"><button type="button" class="rc-btn pri" data-a="csv">${esc(tr('下載 CSV'))}</button><button type="button" class="rc-btn" data-a="tsv">${esc(tr('複製到試算表'))}</button></div>`;
  el.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) exportAll(b.dataset.a, liveSchedData()); });
}
function updExp(el) { $(el, '[data-k=n]').textContent = fill('{0} 列', liveSchedData().length); }

/* ---- 唯讀範例班表（假資料，不用登入） ---- */
const SAMPLE = (() => {
  const M = [['小葵', 3.92, 4.10], ['阿澄', 3.85, 0], ['米亞', 3.70, 0], ['小林', 3.62, 0], ['棉花', 3.55, 3.40], ['夜貓', 3.48, 0], ['阿光', 3.80, 3.95], ['小雨', 3.66, 0]];
  const seat = (i, tag) => (i == null ? null : { name: M[i][0], bonus: M[i][1].toFixed(2), tags: tag ? [{ label: tag }] : [] });
  const car = (runner, plan) => ({ p1: runner, days: [{ date: tr('範例日'), rows: plan.map(([h, a, w, ap, lock]) => ({ hour: h + ':00', seats: ['p2', 'p3', 'p4', 'p5'].map((p, k) => Object.assign({ pos: p }, seat(a[k], a[k] === 3 && k === 3 ? tr('新手') : a[k] === 5 ? tr('遲到') : '') || { name: null })), waitlist: w, applicants: ap, locked: lock })) }] });
  return [
    [tr('一車'), car(tr('跑者A'), [[20, [0, 1, 2, 3], [], 0, false], [21, [0, 1, 2, 3], [tr('夜貓')], 1, false], [22, [6, 1, 4, null], [], 2, false], [23, [6, 7, 4, null], [], 0, true]])],
    [tr('二車'), car(tr('跑者B'), [[19, [4, 5, 7, 2], [], 0, false], [20, [4, 5, 7, null], [], 1, false]])],
    [tr('三車'), car(tr('跑者C'), [[21, [6, 3, null, null], [tr('米亞')], 3, false]])],
  ];
})();
function buildSample(el) {
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('範例班表（唯讀）'))}</b><span class="rc-tag">${esc(tr('假資料'))}</span></div>
    <div class="rc-sub">${esc(tr('還沒加入車隊也能先看看班表長怎樣：三台車、每個時段的跑者與四位推手（後面是倍率）、推手標記、候補與報班人數。'))}</div>
    <div class="rc-row"><button type="button" class="rc-btn" data-a="show" aria-expanded="false">${esc(tr('展開範例班表'))}</button><button type="button" class="rc-btn" data-a="csv">${esc(tr('範例 CSV'))}</button><button type="button" class="rc-btn" data-a="tsv">${esc(tr('範例複製到試算表'))}</button></div>
    <div class="rc-sample" data-k="body" hidden></div>`;
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const data = SAMPLE.flatMap(([n, st]) => schedRows(st, n));
    if (b.dataset.a === 'show') {
      const box = $(el, '[data-k=body]'), open = box.hidden; box.hidden = !open; b.setAttribute('aria-expanded', String(open)); b.textContent = open ? tr('收起範例班表') : tr('展開範例班表');
      if (open && !box.firstChild) {
        box.innerHTML = SAMPLE.map(([n, st]) => `<div style="font-size:13px;font-weight:800;color:var(--ink);margin:6px 0 2px">${esc(n)} <span class="rc-sub">${esc(fill('預設跑者 {0}', st.p1))}</span></div>
          <div class="rc-tw"><table class="rc-t"><thead><tr><th>${esc(tr('時段'))}</th><th>${esc(tr('跑者'))}</th><th>P2（S6）</th><th>P3</th><th>P4</th><th>P5</th><th>${esc(tr('候補／報班'))}</th></tr></thead><tbody>
          ${schedRows(st, n).map(r => `<tr><td class="rc-l">${esc(r[2])}${r[8] ? `<small>${esc(r[8])}</small>` : ''}</td><td class="rc-l">${esc(r[3])}</td>${[4, 5, 6, 7].map(i => `<td class="rc-l">${r[i] ? esc(r[i]) : `<small>${esc(tr('缺'))}</small>`}</td>`).join('')}<td class="rc-l">${esc(r[9] || '—')}<small>${esc(fill('報班 {0} 人', r[10] || 0))}</small></td></tr>`).join('')}
          </tbody></table></div>`).join('') + `<div class="rc-note">${esc(tr('這是唯讀範例，按鈕不會改到任何車隊。真正的班表要用 Discord／Google 或 QQ 帳號登入。'))}</div>`;
      }
    } else exportAll(b.dataset.a, data);
  });
}

/* ======================= 掛載 ======================= */
export function mount(app) {
  if (APP) return; APP = app;
  const st = document.createElement('style'); st.id = 'rc-css'; st.textContent = CSS; document.head.appendChild(st);
  new MutationObserver(kick).observe(document.body, { childList: true, subtree: true });
  setInterval(() => { if (!document.hidden) kick(); }, 4000);   // 即時排名每分鐘更新：狀態簽章換了才會重算
  kick();
  /* 名次變化、每小時場數熱力圖、活動 P 疊圖（js/racex.js）：另一支，掛在這支之後才載 */
  import(new URL('/js/racex.min.js?v=ca209efd61', location.origin).href).then(m => m.mount(app)).catch(() => {});
}
