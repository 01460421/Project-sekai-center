/* ---------- 衝榜補強（js/race.js 掛上之後再載這支；只在台服的排名頁、分析中心動作） ----------
   一、排名頁「即時排名」：每位玩家跟 1 小時前比的名次變化。資料是追蹤器每 5 分鐘一筆的前百快照（Worker /snaps），
       「1 小時前」從畫面上那份排名的資料時間往回推，不用裝置時鐘：來源暫停更新時也不會拿舊名次跟「現在」比。
       算好的對照表放在 APP._rkMv，排名列（js/app.js 的 mkRankRow）自己讀。
   二、分析中心「活躍分析」：每小時場數熱力圖。逐局紀錄（Worker /games）只要分數往上跳一次就算一場，算在追蹤器第一次
       看到新分數的那個小時；追蹤器中斷的時段、玩家當時不在前百的時段分別標示，不把「沒資料」畫成「沒打」。
   三、分析中心「玩家分析」：活動 P 走勢疊圖。玩家與幾條榜線畫在同一張圖，快照中斷超過 5 分鐘的區段畫虛線，
       刻度用 K／M／B，World Link 可以切到各章節的榜線。
   計法參考 RoboNene、seka.ing 與 SYSbuga（只借規則與概念，程式自己寫）。 */

let APP = null;
const tr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };
const fill = (t, ...a) => tr(t).replace(/\{(\d)\}/g, (_, i) => (a[i] == null ? '' : a[i]));
const S = () => (APP && APP.state) || {};
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const jp = () => !!(APP && APP.SRV === 'jp');
const API = () => (APP && APP.GAMES_API) || 'https://games.project-sekai-center.com';
const TRACK_FROM = 176;            // 追蹤器從這一期開始記（templates/rank.html 的說明同一個數字）
const GAP_S = 450;                 // 快照每 5 分鐘一筆：相鄰兩點超過 7.5 分鐘＝至少漏了一筆，畫虛線
const H = 3600e3;
const p2 = v => ('0' + v).slice(-2);
/* K／M／B：小數最多兩位、去掉尾巴的 0（1.20M → 1.2M，120K 不動） */
const kmb = v => {
  const a = Math.abs(v), f = (x, u) => { let t = x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2); if (t.indexOf('.') >= 0) t = t.replace(/0+$/, '').replace(/\.$/, ''); return (v < 0 ? '-' : '') + t + u; };
  return a >= 1e9 ? f(a / 1e9, 'B') : a >= 1e6 ? f(a / 1e6, 'M') : a >= 1e3 ? f(a / 1e3, 'K') : String(Math.round(v));
};
const N = v => (APP ? APP.n(v) : String(Math.round(v)));
const ms = v => (v == null || v === '' ? NaN : typeof v === 'number' ? v : new Date(v).getTime());
/* 畫面上這份排名的資料時間（毫秒）：來源暫停時是最後一份好資料的時間，否則是這次抓到的時間 */
const dataNow = () => { const s = S(), st = ms(s.liveStaleAt); return isFinite(st) && st > 0 ? st : (APP._liveAt || Date.now()); };
async function getJSON(url, t) {
  const r = await (APP.fetchT ? APP.fetchT(url, {}, t || 20000) : fetch(url));
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

const CSS = `
.rx-hm{border-collapse:separate;border-spacing:2px;font-size:11px;font-family:var(--font-num)}
.rx-hm th{font-weight:800;color:var(--text-3);padding:2px 0;text-align:center;min-width:24px}
.rx-hm th.rx-d,.rx-hm td.rx-d{position:sticky;left:0;z-index:1;background:var(--card);text-align:left;padding:0 6px 0 0;white-space:nowrap;color:var(--text-2);font-weight:700}
.rx-hm td{height:26px;min-width:24px;text-align:center;border-radius:5px;background:var(--card-2);color:var(--ink);line-height:1.05;padding:0 1px;cursor:default}
.rx-hm td.rx-o{background:transparent;color:var(--text-3);opacity:.5}
.rx-hm td.rx-z{color:var(--text-3)}
.rx-hm td.rx-x{box-shadow:inset 0 0 0 1.5px var(--warn,#b45309)}
.rx-hm td.rx-n{background:repeating-linear-gradient(135deg,var(--card-2) 0 4px,transparent 4px 7px);color:var(--text-3)}
.rx-hm td small{display:block;font-size:8px;font-weight:800;letter-spacing:-.2px;color:inherit;opacity:.85}
.rx-hm td.rx-t{background:transparent;font-weight:800;color:var(--text-2);padding-left:4px}
.rx-key{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;color:var(--text-2);margin-top:8px}
.rx-key b{font-family:var(--font-num);font-weight:800;color:var(--ink)}
.rx-sw{display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-2px;margin-right:4px;background:var(--card-2)}
.rx-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}
.rx-chip{height:30px;padding:0 11px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card-2);color:var(--text-2);font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:5px}
.rx-chip.on{background:var(--cta);border-color:transparent;color:#fff}
.rx-chip i{width:10px;height:3px;border-radius:2px;flex:none}
.rx-svg{display:block;width:100%;height:auto;margin-top:8px;touch-action:pan-y;user-select:none;-webkit-user-select:none}
.rx-svg text{font-size:11px;fill:var(--text-3);font-family:var(--font-num)}
.rx-out{min-height:17px;font-size:12px;color:var(--text-2);font-family:var(--font-num);margin-top:4px;line-height:1.6}
.rx-out b{font-weight:800}
.rx-ref{font-size:11px;color:var(--text-3);margin-top:8px;line-height:1.6}
@media (max-width:600px){.rx-hm th,.rx-hm td{min-width:22px}.rx-hm td{height:24px}}
`;

/* ---------- 追蹤器的前百快照（/snaps 不帶 lite：每筆有前百的玩家 ID） ---------- */
const SN = { ev: 0, from: 0, list: [], at: 0, busy: null };
/* 每筆存成 [秒, [第1名…的 uid], [第1名…的分數]]。最多 2 分鐘問一次；真的抓到新的才呼叫 cb（呼叫端在 cb 裡重畫，不會繞圈） */
function ensureSnaps(ev, fromSec, cb) {
  if (SN.ev !== ev || SN.from > fromSec + 60) { SN.ev = ev; SN.from = fromSec; SN.list = []; SN.at = 0; SN.busy = null; }
  if (cb && SN.cbs) SN.cbs.push(cb);
  if (SN.busy || Date.now() - SN.at < 120000) return;
  const last = SN.list.length ? SN.list[SN.list.length - 1][0] : fromSec;
  const ev0 = ev;
  SN.cbs = cb ? [cb] : [];
  SN.busy = getJSON(API() + '/snaps?ev=' + encodeURIComponent(ev) + '&since=' + Math.floor(last), 20000).then(d => {
    if (SN.ev !== ev0) return;
    let n = 0;
    (d && Array.isArray(d.snaps) ? d.snaps : []).forEach(x => {
      if (!Array.isArray(x) || !(x[0] > last) || !Array.isArray(x[2])) return;
      SN.list.push([x[0], x[2].map(t => String(Array.isArray(t) ? t[1] : '')), x[2].map(t => (Array.isArray(t) && t[0] != null ? +t[0] : null))]); n++;
    });
    SN.at = Date.now(); SN.busy = null;
    const cbs = SN.cbs || []; SN.cbs = null;
    if (n) cbs.forEach(f => { try { f(); } catch (e) {} });
  }).catch(() => { SN.at = Date.now() - 60000; SN.busy = null; SN.cbs = null; });   // 失敗：1 分鐘後再試
}

/* ======================= 一、名次變化 ======================= */
let mvSig = '';
function rankMv(s) {
  if (jp() || (s.rankTab || 'live') !== 'live' || !s.live) return;
  const ev = +APP.eventOf(s.live).id; if (!ev) return;
  const now = Math.floor(dataNow() / 1000);
  ensureSnaps(ev, now - 80 * 60, () => rankMv(S()));
  if (SN.ev !== ev) return;
  {
    const tgt = now - 3600;
    let best = null, bd = Infinity;
    SN.list.forEach(x => { const d = Math.abs(x[0] - tgt); if (d < bd) { bd = d; best = x; } });
    const m = {};
    if (best && bd <= 600) best[1].forEach((uid, i) => { if (uid) m[uid] = i + 1; });
    const ok = best && bd <= 600 && Object.keys(m).length > 0;
    const sig = ok ? ev + ':' + best[0] : '';
    if (sig === mvSig) return;
    mvSig = sig;
    APP._rkMv = ok ? { m, at: best[0] * 1000 } : null;
    APP.setState(st => ({ rkMvV: (st.rkMvV || 0) + 1 }));
  }
}

/* ======================= 放置（同 js/race.js：模板內容後面自己的容器，不動 React 的節點） ======================= */
function slot(id, anchor) {
  let el = document.getElementById(id);
  if (!anchor) { if (el) el.remove(); return null; }
  if (!el) { el = document.createElement('div'); el.id = id; el.className = 'rc-wrap'; }
  if (anchor.nextElementSibling !== el) anchor.after(el);
  return el;
}
const pageRoot = () => document.querySelector('.sc-page > .u-a3');
function card(wrap, key, build, upd) {
  let el = wrap.querySelector(':scope > [data-rx="' + key + '"]');
  if (!el) { el = document.createElement('section'); el.className = 'rc-card'; el.dataset.rx = key; wrap.appendChild(el); build(el); }
  try { upd(el); } catch (e) {}
  return el;
}
const $ = (el, q) => el.querySelector(q);

/* ======================= 二、每小時場數熱力圖 ======================= */
const TZS = [['8', 'Asia/Taipei（UTC+8）'], ['9', 'Asia/Tokyo（UTC+9）'], ['0', 'UTC'], ['dev', '']];
const tzOff = (k, t) => k === 'dev' ? -new Date(t).getTimezoneOffset() * 60000 : (+k || 0) * H;
const HM = { cache: {}, at: {}, hist: {}, busy: {} };
function hmPrefs() { const p = lsGet('sekai-rx-hm', {}) || {}; return { ev: p.ev || '', who: p.who || '', tz: p.tz || '8' }; }
function hmSave(el) { lsSet('sekai-rx-hm', { ev: $(el, '[data-k=ev]').value, who: $(el, '[data-k=who]').value, tz: $(el, '[data-k=tz]').value }); }
function buildHeat(el) {
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('每小時場數熱力圖'))}</b><span class="rc-sub" data-k="st"></span></div>
    <div class="rc-sub">${esc(tr('以日期為列、一天 24 小時為欄。追蹤器每 15 秒看一次前百，分數往上跳一次就算一場，算在第一次看到新分數的那個小時。'))}</div>
    <div class="rc-row"><label class="rc-f">${esc(tr('期數'))}<select class="rc-sel" data-k="ev"></select></label>
      <label class="rc-f" style="flex:1 1 180px">${esc(tr('對象'))}<select class="rc-sel" data-k="who"></select></label>
      <label class="rc-f">${esc(tr('時區'))}<select class="rc-sel" data-k="tz">${TZS.map(z => `<option value="${z[0]}">${esc(z[1] || tr('這台裝置的時區'))}</option>`).join('')}</select></label></div>
    <div class="rc-tw" data-k="tbl"></div>
    <div class="rx-key">
      <span><span class="rx-sw" style="background:rgba(51,132,230,.85)"></span>${esc(tr('越深＝場數越多'))}</span>
      <span><b>PD</b> ${esc(tr('部分缺漏（追蹤器中斷不到半小時）'))}</span>
      <span><b>MD</b> ${esc(tr('大部分缺漏（中斷半小時以上）'))}</span>
      <span><b>ND</b> ${esc(tr('玩家這一小時都不在前 100 名'))}</span>
      <span><b>N+</b> ${esc(tr('只有部分時間在前 100 名，實際場數至少這麼多'))}</span>
      <span><span class="rx-sw" style="opacity:.5"></span>${esc(tr('活動期間以外'))}</span></div>
    <div class="rc-note" data-k="note"></div>
    <div class="rx-ref">${esc(tr('計法參考 RoboNene／seka.ing／SYSbuga'))}</div>`;
  const p = hmPrefs();
  $(el, '[data-k=tz]').value = p.tz;
  el.addEventListener('change', e => { if (!e.target.closest('select')) return; if (e.target.dataset.k === 'ev') $(el, '[data-k=who]').dataset.v = ''; hmSave(el); updHeat(el); });
}
function evOptions(el) {
  const s = S(), cur = +APP.eventOf(s.live).id || 0, sel = $(el, '[data-k=ev]');
  const list = s.evList || [];
  if (!list.length && APP.loadEvList) APP.loadEvList();
  const top = Math.max(cur, ...list.filter(e => ms(e.start_at) <= Date.now()).map(e => +e.id || 0));
  const sig = top + ':' + list.length;
  if (sel.dataset.sig === sig) return;
  sel.dataset.sig = sig;
  const want = sel.value || hmPrefs().ev || String(top);
  const nm = {}; list.forEach(e => { nm[e.id] = e.name; });
  let h = '';
  for (let i = top; i >= TRACK_FROM; i--) h += `<option value="${i}">${esc(fill('第 {0} 期', i) + (nm[i] ? ' ' + nm[i] : ''))}</option>`;
  sel.innerHTML = h;
  sel.value = [...sel.options].some(o => o.value === want) ? want : String(top);
}
function evWin(ev) {
  const e = (S().evList || []).find(x => +x.id === +ev);
  const l = APP.eventOf(S().live);
  if (e) return { st: ms(e.start_at), en: ms(e.aggregate_at || e.closed_at) };
  if (+l.id === +ev) return { st: ms(l.start_at || l.startAt), en: ms(l.aggregate_at || l.closed_at || l.aggregateAt) };
  return null;
}
/* 抓一次、記在記憶體：key 是「期數|對象」 */
/* maxAge 毫秒：舊資料超過這麼久就在背景重抓（畫面先留著舊的）；失敗的 1 分鐘後才再試 */
/* inc：重抓時只要上次最後一局之後的（/games 的 since＝距開跑秒數，回 t >= since 的局），前百合計整期約 2 MB，不用每 5 分鐘整包重下 */
function load(key, url, cb, maxAge, inc) {
  const c = HM.cache[key], age = Date.now() - (HM.at[key] || 0);
  if (HM.busy[key] || (c && !(c.err ? age > 60000 : maxAge && age > maxAge))) return;
  HM.busy[key] = 1;
  const old = inc && c && !c.err && Array.isArray(c.games) && c.games.length ? c.games : null, since = old ? old[old.length - 1][1] : 0;
  getJSON(url + (old ? '&since=' + since : ''), 30000).then(d => {
    d = d || {};
    if (old && Array.isArray(d.games)) d.games = old.filter(g => g[1] < since).concat(d.games);
    HM.cache[key] = d;
  }).catch(() => { if (!c || c.err) HM.cache[key] = { err: 1 }; })
    .then(() => { HM.at[key] = Date.now(); HM.busy[key] = 0; cb(); });
}
/* 名單時序（誰在前百）：當期用主程式已經載好的 data/history，舊期自己抓同一份檔；之後的空檔用 /snaps 補 */
function rosterOf(ev, cb) {
  const h = S().hist;
  if (h && +h.eventId === +ev && Array.isArray(h.roster)) return h;
  if (+APP.eventOf(S().live).id === +ev) return null;   // 當期：等主程式自己載 data/history（分析頁一定會載），不重複抓
  if (HM.hist[ev]) return HM.hist[ev].roster ? HM.hist[ev] : null;
  if (!HM.busy['h' + ev] && APP.HIST) {
    HM.busy['h' + ev] = 1;
    getJSON(APP.HIST + '/' + ev + '.json', 45000).then(d => { HM.hist[ev] = d || {}; }).catch(() => { HM.hist[ev] = {}; }).then(() => { HM.busy['h' + ev] = 0; cb(); });
  }
  return null;
}
function updHeat(el) {
  if (jp()) { $(el, '[data-k=tbl]').innerHTML = ''; $(el, '[data-k=note]').textContent = tr('每小時場數熱力圖只有台服：日服沒有本站追蹤器的逐局紀錄。'); return; }
  evOptions(el);
  const s = S(), ev = +$(el, '[data-k=ev]').value, tz = $(el, '[data-k=tz]').value, redo = () => updHeat(el);
  const tbl = $(el, '[data-k=tbl]'), note = $(el, '[data-k=note]'), st = $(el, '[data-k=st]');
  if (!ev) { tbl.innerHTML = ''; note.textContent = tr('等待活動清單…'); return; }
  const win = evWin(ev);
  /* 對象清單：追蹤器記到的所有人（當期前百排前面） */
  const uk = 'u' + ev;
  const liveEv = +APP.eventOf(s.live).id === ev && win && Date.now() < win.en + H;
  load(uk, API() + '/games?ev=' + ev + '&uidx=-1', redo, liveEv ? 600000 : 0);
  const ud = HM.cache[uk];
  const whoSel = $(el, '[data-k=who]');
  if (ud && !ud.err && whoSel.dataset.ev !== String(ev)) {
    whoSel.dataset.ev = String(ev);
    const users = (Array.isArray(ud.users) ? ud.users : []).filter(Array.isArray).map(u => ({ uid: String(u[1] || ''), name: String(u[2] || '') })).filter(u => u.uid);
    const live = +APP.eventOf(s.live).id === ev ? (APP.ranksOf(s.live) || []) : [];
    const rk = {}; live.forEach(r => { if (r.uid) rk[String(r.uid)] = r.rank; });
    users.sort((a, b) => (rk[a.uid] || 999) - (rk[b.uid] || 999) || a.name.localeCompare(b.name));
    const cur = users.filter(u => rk[u.uid]), old = users.filter(u => !rk[u.uid]);
    const opt = u => `<option value="${esc(u.uid)}">${esc((rk[u.uid] ? '#' + rk[u.uid] + ' ' : '') + (u.name || u.uid))}</option>`;
    whoSel.innerHTML = `<option value="all">${esc(tr('前百合計（所有人加總）'))}</option>`
      + (cur.length ? `<optgroup label="${esc(tr('目前在前百'))}">${cur.map(opt).join('')}</optgroup>` : '')
      + (old.length ? `<optgroup label="${esc(tr('這期曾進前百'))}">${old.map(opt).join('')}</optgroup>` : '');
    const p = hmPrefs(), pid = String(s.pid || '');
    const want = whoSel.dataset.v || (p.ev === String(ev) && p.who) || (users.some(u => APP.sameUid(u.uid, pid)) ? users.find(u => APP.sameUid(u.uid, pid)).uid : 'all');
    whoSel.value = [...whoSel.options].some(o => o.value === want) ? want : 'all';
    whoSel.dataset.v = whoSel.value;
  }
  if (!ud || !win || !isFinite(win.st)) { tbl.innerHTML = ''; note.textContent = ud && ud.err ? tr('追蹤器暫時連不上，稍後會自動再試。') : tr('讀取追蹤器紀錄…'); return; }
  if (!(ud.users || []).length) { tbl.innerHTML = ''; note.textContent = fill('追蹤器第 {0} 期沒有任何紀錄（測試活動或當期沒記到）。', ev); return; }
  whoSel.dataset.v = whoSel.value;
  const who = whoSel.value || 'all', one = who !== 'all';
  const gk = ev + '|' + who;
  load(gk, API() + '/games?ev=' + ev + (one ? '&uid=' + encodeURIComponent(who) : ''), redo, liveEv ? 300000 : 0, true);   // 進行中的那期：5 分鐘後在背景重抓
  const gd = HM.cache[gk];
  if (!gd) { tbl.innerHTML = ''; note.textContent = tr('讀取逐局紀錄…'); return; }
  if (gd.err) { tbl.innerHTML = ''; note.textContent = tr('逐局紀錄載入失敗，稍後會自動再試。'); return; }
  const end = Math.min(win.en, Date.now());
  const games = (Array.isArray(gd.games) ? gd.games : []).filter(g => Array.isArray(g) && g[2] > 0).map(g => win.st + g[1] * 1000);
  const gaps = (Array.isArray(gd.gaps) ? gd.gaps : []).filter(g => Array.isArray(g) && g[1] > g[0]).map(g => [win.st + g[0] * 1000, win.st + g[1] * 1000]);
  /* 玩家在不在前百：名單時序（5 分鐘一筆）＋最近的 /snaps */
  let pres = null;
  if (one) {
    const hh = rosterOf(ev, redo);
    pres = [];
    let lastTs = 0;
    if (hh) {
      const ui = (hh.users || []).findIndex(u => APP.sameUid(u, who));
      (hh.roster || []).forEach(r => { pres.push([r[0] * 1000, ui >= 0 && r.indexOf(ui, 1) > 0]); lastTs = r[0]; });
    }
    if (+APP.eventOf(s.live).id === ev && Date.now() < win.en + H) {
      if (hh) ensureSnaps(ev, lastTs || Math.floor(win.st / 1000), () => { if (el.isConnected) redo(); });
      if (SN.ev === ev) SN.list.forEach(x => { if (x[0] > lastTs) pres.push([x[0] * 1000, x[1].some(u => APP.sameUid(u, who))]); });
    }
    if (!pres.length) pres = null;
  }
  /* 格子 */
  const off = tzOff(tz, win.st), day0 = Math.floor((win.st + off) / 864e5), day1 = Math.floor((Math.max(win.st, end - 1) + off) / 864e5);
  const cells = [];
  let max = 0, gi = 0, pi = 0;
  games.sort((a, b) => a - b);
  for (let d = day0; d <= day1; d++) {
    const row = [];
    for (let h = 0; h < 24; h++) {
      const hs = d * 864e5 + h * H - off, he = hs + H;   // 這一格的真實時間（裝置時區遇到日光節約時用活動開始那刻的偏移，整張表一致）
      const a = Math.max(hs, win.st), b = Math.min(he, end);
      if (b <= a) { row.push(null); continue; }
      let n = 0;
      while (gi < games.length && games[gi] < hs) gi++;
      let k = gi; while (k < games.length && games[k] < he) { n++; k++; }
      let miss = 0;
      gaps.forEach(g => { const x = Math.max(a, g[0]), y = Math.min(b, g[1]); if (y > x) miss += y - x; });
      const fr = miss / (b - a);
      let inN = 0, tot = 0;
      if (pres) { while (pi < pres.length && pres[pi][0] < hs) pi++; let j = pi; while (j < pres.length && pres[j][0] < he) { tot++; if (pres[j][1]) inN++; j++; } }
      const c = { hs, n, gap: fr >= 0.5 ? 'MD' : fr > 0 ? 'PD' : '', pr: !pres || !tot ? '' : !inN ? 'ND' : inN < tot ? 'N+' : '' };
      if (n > max) max = n;
      row.push(c);
    }
    cells.push([d, row]);
  }
  /* 顏色刻度用第 95 百分位：開跑第一小時、中斷後補記的那一格常常特別大，拿最大值當滿格整張表會變很淡 */
  const nz = []; cells.forEach(([, row]) => row.forEach(c => { if (c && c.n) nz.push(c.n); }));
  nz.sort((x, y) => x - y);
  if (nz.length) max = nz[Math.min(nz.length - 1, Math.floor(nz.length * 0.95))];
  const lab = d => { const x = new Date(d * 864e5); return p2(x.getUTCMonth() + 1) + '/' + p2(x.getUTCDate()); };
  const tip = c => { const x = new Date(c.hs + off); return lab(Math.floor((c.hs + off) / 864e5)) + ' ' + p2(x.getUTCHours()) + ':00　' + fill('{0} 場', c.n) + (c.gap === 'MD' ? '　' + tr('大部分缺漏（中斷半小時以上）') : c.gap === 'PD' ? '　' + tr('部分缺漏（追蹤器中斷不到半小時）') : '') + (c.pr === 'ND' ? '　' + tr('玩家這一小時都不在前 100 名') : c.pr === 'N+' ? '　' + tr('只有部分時間在前 100 名，實際場數至少這麼多') : ''); };
  let tot = 0;
  const body = cells.map(([d, row]) => {
    let sum = 0;
    const tds = row.map(c => {
      if (!c) return '<td class="rx-o">·</td>';
      sum += c.n;
      if (c.pr === 'ND') return `<td class="rx-n" title="${esc(tip(c))}">ND</td>`;
      const al = max ? Math.min(0.92, 0.12 + 0.8 * Math.min(1, c.n / max)) : 0, dark = al > 0.55;
      const st2 = c.n ? ` style="background:rgba(51,132,230,${al.toFixed(2)});color:${dark ? '#fff' : 'var(--ink)'}"` : '';
      const flag = c.pr === 'N+' ? 'N+' : c.gap;
      return `<td class="${c.n ? '' : 'rx-z'}${c.gap ? ' rx-x' : ''}"${st2} title="${esc(tip(c))}">${c.n}${c.pr === 'N+' ? '+' : ''}${flag ? `<small>${flag}</small>` : ''}</td>`;
    }).join('');
    tot += sum;
    return `<tr><td class="rx-d">${lab(d)}</td>${tds}<td class="rx-t">${sum}</td></tr>`;
  }).join('');
  let head = '';
  for (let h = 0; h < 24; h++) head += `<th>${h}</th>`;
  tbl.innerHTML = `<table class="rx-hm"><thead><tr><th class="rx-d"></th>${head}<th>${esc(tr('合計'))}</th></tr></thead><tbody>${body}</tbody></table>`;
  st.textContent = fill('這期共 {0} 場', N(tot)) + (gaps.length ? '　' + fill('追蹤中斷 {0} 段', gaps.length) : '');
  note.textContent = (one ? tr('只算得到玩家在前 100 名時的場數；中斷之後的第一筆可能是幾場合併成一筆，所以缺漏的格子是下限。') : tr('前百合計是每一小時所有在前百的玩家加總；名單會隨時間換人。'))
    + (one && !pres ? ' ' + tr('這一期的前百名單時序還沒載到，暫時不標 ND／N+。') : '');
}

/* ======================= 三、活動 P 走勢疊圖 ======================= */
const COLS = ['#e0802a', '#2a9d8f', '#9b6ad6', '#d64f6a', '#5a8f29', '#8a8f9c'];
const OV = { sel: lsGet('sekai-rx-ov', null), ch: 'main' };
function buildOver(el) {
  el.innerHTML = `<div class="rc-h"><b>${esc(tr('活動 P 走勢疊圖'))}</b><span class="rc-sub" data-k="st"></span></div>
    <div class="rc-sub">${esc(tr('玩家與榜線畫在同一張圖。快照每 5 分鐘一筆，中斷超過 5 分鐘的區段畫虛線；刻度 K＝千、M＝百萬、B＝十億。'))}</div>
    <div class="rx-chips" data-k="ch"></div>
    <div class="rx-chips chips-scroll" data-k="tiers"></div>
    <div data-k="svg"></div>
    <div class="rx-out" data-k="out"></div>
    <div class="rc-leg" data-k="leg"></div>
    <div class="rx-out" data-k="gain"></div>
    <div class="rc-note" data-k="note"></div>
    <div class="rx-ref">${esc(tr('計算方式參考 SYSbuga'))}</div>`;
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-t],[data-c]'); if (!b) return;
    if (b.dataset.c) { OV.ch = b.dataset.c; OV.sel = null; }
    else { const t = +b.dataset.t, cur = (OV.cur || []).slice(), i = cur.indexOf(t); if (i >= 0) cur.splice(i, 1); else if (cur.length < 5) cur.push(t); OV.sel = cur; if (OV.ch === 'main') lsSet('sekai-rx-ov', cur); }
    updOver(el);
  });
  const svgBox = $(el, '[data-k=svg]');
  const show = e => {
    const svg = svgBox.querySelector('svg'), G = OV.g; if (!svg || !G) return;
    const r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * G.W;
    const t = G.t0 + (vx - G.PL) / (G.W - G.PL - G.PR) * (G.t1 - G.t0);
    if (t < G.t0 - 6e5 || t > G.t1 + 6e5) return;
    const parts = [];
    G.series.forEach(se => {
      let best = null, bd = Infinity;
      se.pts.forEach(p => { const d = Math.abs(p[0] - t); if (d < bd) { bd = d; best = p; } });
      if (best && bd <= 15 * 60000) parts.push(`<span style="color:${se.c}">■</span> ${esc(se.n)} <b>${esc(N(best[1]))}</b>`);
    });
    const ln = svg.querySelector('.rx-cx'); if (ln) { const x = G.X(Math.max(G.t0, Math.min(G.t1, t))).toFixed(1); ln.setAttribute('x1', x); ln.setAttribute('x2', x); ln.style.opacity = '1'; }
    $(el, '[data-k=out]').innerHTML = esc(APP.srvT(t)) + '　' + parts.join('　');
  };
  svgBox.addEventListener('pointermove', show);
  svgBox.addEventListener('pointerdown', show);
  svgBox.addEventListener('pointerleave', () => { const ln = svgBox.querySelector('.rx-cx'); if (ln) ln.style.opacity = '0'; });
}
/* 主榜：玩家（名單時序＋最近快照＋即時一點）、各榜線（主程式合併好的 snapList） */
function mainSeries(uid) {
  const s = S(), ev = +APP.eventOf(s.live).id, h = s.hist;
  const lines = {}, tiers = [];
  (APP.snapList(ev) || []).forEach(x => (x[1] || []).forEach(([r, v]) => { if (v == null) return; if (!lines[r]) { lines[r] = []; tiers.push(r); } lines[r].push([x[0], v]); }));
  let me = null;
  if (uid && h && +h.eventId === ev && Array.isArray(h.roster)) {
    const ui = (h.users || []).findIndex(u => APP.sameUid(u, uid)), at = {};
    (h.ranks || []).forEach(r => { at[r[0]] = r; });
    me = [];
    let last = 0;
    if (ui >= 0) h.roster.forEach(row => { const pos = row.indexOf(ui, 1), sr = at[row[0]]; last = row[0]; if (pos > 0 && sr && sr[pos] != null) me.push([row[0] * 1000, sr[pos]]); });
    else h.roster.forEach(row => { last = row[0]; });
    ensureSnaps(ev, last || Math.floor(Date.now() / 1000) - 6 * 3600, () => { const el = document.querySelector('[data-rx="over"]'); if (el) updOver(el); });
    if (SN.ev === ev) SN.list.forEach(x => { if (x[0] <= last) return; const i = x[1].findIndex(u => APP.sameUid(u, uid)); if (i >= 0 && x[2][i] != null) me.push([x[0] * 1000, x[2][i]]); });
  }
  const lv = uid ? (APP.ranksOf(s.live) || []).find(r => APP.sameUid(r.uid, uid)) : null;
  if (lv && lv.score != null) { me = me || []; const t = dataNow(); if (!me.length || t - me[me.length - 1][0] > 60000) me.push([t, +lv.score]); }
  return { lines, tiers: tiers.sort((a, b) => a - b), me, meName: lv ? lv.name : '' };
}
function wlSeries(ch, uid) {
  const w = APP.wlSnap ? APP.wlSnap(ch) : null, lines = {}, tiers = [];
  if (w && Array.isArray(w.samples)) (w.tiers || []).forEach((r, i) => { const l = w.samples.map(x => [x[0] * 1000, x[i + 1]]).filter(x => x[1] != null); if (l.length) { lines[r] = l; tiers.push(+r); } });
  const c = (APP.wlChapters() || []).find(x => +x.chapter === +ch);
  const lv = c && uid ? (c.ranks || []).find(r => APP.sameUid(r.uid, uid)) : null;
  return { lines, tiers: tiers.sort((a, b) => a - b), me: lv && lv.score != null ? [[dataNow(), +lv.score]] : null, meName: lv ? lv.name : '' };
}
/* 預設的榜線：玩家目前分數上下各一條＋T100；沒有玩家就 T100、T1000 */
function autoTiers(D) {
  const last = D.me && D.me.length ? D.me[D.me.length - 1][1] : null, cur = r => { const l = D.lines[r]; return l && l.length ? l[l.length - 1][1] : null; };
  if (last == null) return D.tiers.filter(r => r === 100 || r === 1000).slice(0, 2);
  const above = D.tiers.filter(r => cur(r) != null && cur(r) >= last).pop(), below = D.tiers.find(r => cur(r) != null && cur(r) < last);
  const out = [];
  [100, above, below].forEach(r => { if (r != null && out.indexOf(r) < 0) out.push(r); });
  return out;
}
function updOver(el) {
  const s = S(), note = $(el, '[data-k=note]'), box = $(el, '[data-k=svg]');
  $(el, '[data-k=gain]').textContent = '';
  if (jp()) { box.innerHTML = ''; note.textContent = tr('疊圖只有台服：日服沒有本站的榜線時序。'); return; }
  const uid = s.anaUid || s.pid || '';
  const chs = APP.isWL && APP.isWL() ? APP.wlChapters() : [];
  if (OV.ch !== 'main' && !chs.some(c => String(c.chapter) === OV.ch)) OV.ch = 'main';
  $(el, '[data-k=ch]').innerHTML = chs.length ? [`<button type="button" class="rx-chip${OV.ch === 'main' ? ' on' : ''}" data-c="main">${esc(tr('主榜'))}</button>`]
    .concat(chs.map(c => `<button type="button" class="rx-chip${OV.ch === String(c.chapter) ? ' on' : ''}" data-c="${c.chapter}">${esc(fill('第 {0} 章', c.chapter) + (c.name ? ' ' + c.name : ''))}</button>`)).join('') : '';
  const D = OV.ch === 'main' ? mainSeries(uid) : wlSeries(OV.ch, uid);
  let sel = (OV.sel || autoTiers(D)).filter(r => D.lines[r]);
  if (!OV.sel && !sel.length) sel = D.tiers.slice(0, 2);
  OV.cur = sel;
  $(el, '[data-k=tiers]').innerHTML = D.tiers.map(r => { const i = sel.indexOf(r); return `<button type="button" class="rx-chip${i >= 0 ? ' on' : ''}" data-t="${r}" aria-pressed="${i >= 0}">${i >= 0 ? `<i style="background:${COLS[i % COLS.length]}"></i>` : ''}${esc(APP.tier(r))}</button>`; }).join('');
  const series = sel.map((r, i) => ({ n: APP.tier(r), c: COLS[i % COLS.length], pts: D.lines[r], w: 1.6 }));
  if (D.me && D.me.length) series.unshift({ n: D.meName || tr('玩家'), c: 'var(--accent)', pts: D.me, w: 2.6, me: true });
  const all = series.filter(se => se.pts && se.pts.length);
  if (!all.some(se => se.pts.length >= 2)) { box.innerHTML = ''; OV.g = null; $(el, '[data-k=leg]').innerHTML = ''; $(el, '[data-k=st]').textContent = ''; note.textContent = s.hist ? tr('這一段還沒有足夠的時序資料。') : tr('讀取榜線時序…'); return; }
  /* 座標 */
  /* viewBox 跟著容器寬度：固定 640 寬在手機上會縮到一半，刻度字只剩 6px */
  const W = Math.round(Math.max(300, Math.min(720, box.clientWidth || 640))), Hh = W < 480 ? 220 : 250, PL = 46, PR = 10, PT = 10, PB = 24;
  let t0 = Infinity, t1 = -Infinity, lo = Infinity, hi = -Infinity;
  all.forEach(se => se.pts.forEach(p => { if (p[0] < t0) t0 = p[0]; if (p[0] > t1) t1 = p[0]; if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }));
  if (t1 <= t0) t1 = t0 + H;
  const pad = (hi - lo) * 0.06 || Math.max(1, hi * 0.02); lo = Math.max(0, lo - pad); hi += pad;
  const X = t => PL + (t - t0) / (t1 - t0) * (W - PL - PR), Y = v => PT + (1 - (v - lo) / (hi - lo || 1)) * (Hh - PT - PB);
  OV.g = { W, PL, PR, t0, t1, X, series: all };
  let g = '';
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, y = Y(v).toFixed(1); g += `<line x1="${PL}" x2="${W - PR}" y1="${y}" y2="${y}" stroke="var(--border)" stroke-width="1"${i ? ' stroke-dasharray="3 4"' : ''}></line><text x="${PL - 6}" y="${(+y + 4).toFixed(1)}" text-anchor="end">${kmb(v)}</text>`; }
  const nT = W < 480 ? 2 : 3;   // 窄的只標頭、中、尾三個時間，不然字會疊在一起
  for (let i = 0; i <= nT; i++) { const t = t0 + (t1 - t0) * i / nT; g += `<text x="${X(t).toFixed(1)}" y="${Hh - 6}" text-anchor="${i === 0 ? 'start' : i === nT ? 'end' : 'middle'}">${esc(APP.srvT(t))}</text>`; }
  /* 實線、虛線分兩條 path：相鄰兩點相隔超過 GAP_S 秒就歸到虛線那條 */
  let gapN = 0;
  const paths = all.map(se => {
    let solid = '', dash = '';
    const P = se.pts.map(p => [X(p[0]).toFixed(1), Y(p[1]).toFixed(1), p[0]]);
    for (let i = 0; i < P.length; i++) {
      if (!i) { solid += 'M' + P[0][0] + ' ' + P[0][1]; continue; }
      const gap = P[i][2] - P[i - 1][2] > GAP_S * 1000;
      if (gap) { dash += 'M' + P[i - 1][0] + ' ' + P[i - 1][1] + 'L' + P[i][0] + ' ' + P[i][1]; solid += 'M' + P[i][0] + ' ' + P[i][1]; if (se.me || se === all[0]) gapN++; }
      else solid += 'L' + P[i][0] + ' ' + P[i][1];
    }
    const dot = P.length === 1 ? `<circle cx="${P[0][0]}" cy="${P[0][1]}" r="4" fill="${se.c}"></circle>` : '';
    return `<path d="${solid}" fill="none" stroke="${se.c}" stroke-width="${se.w}" stroke-linejoin="round" stroke-linecap="round"></path>`
      + (dash ? `<path d="${dash}" fill="none" stroke="${se.c}" stroke-width="${se.w}" stroke-dasharray="4 4" opacity=".75"></path>` : '') + dot;
  }).reverse().join('');
  box.innerHTML = `<svg class="rx-svg" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(tr('活動 P 走勢疊圖'))}">${g}${paths}<line class="rx-cx" x1="0" x2="0" y1="${PT}" y2="${Hh - PB}" stroke="var(--text-3)" stroke-width="1" stroke-dasharray="2 3" style="opacity:0"></line></svg>`;
  $(el, '[data-k=leg]').innerHTML = all.map(se => `<span><i style="background:${se.c}"></i>${esc(se.n)}</span>`).join('')
    + `<span><i style="background:repeating-linear-gradient(90deg,var(--text-3) 0 4px,transparent 4px 7px)"></i>${esc(tr('資料中斷（超過 5 分鐘）'))}</span>`;
  if (D.me && D.me.length > 1) $(el, '[data-k=gain]').innerHTML = `${esc(D.meName || tr('玩家'))}　${esc(tr('期間增加'))} <b>+${esc(N(D.me[D.me.length - 1][1] - D.me[0][1]))}</b>`;
  $(el, '[data-k=st]').textContent = (OV.ch === 'main' ? '' : fill('第 {0} 章', OV.ch) + '　') + fill('縱軸 {0} ～ {1}', kmb(lo), kmb(hi));
  note.textContent = (!uid ? tr('在上方挑一位玩家（或綁定玩家 ID），就會把他的分數疊上來。') + ' '
    : !(D.me && D.me.length) ? tr('這位玩家目前不在這個榜的前 100 名，只畫榜線。') + ' ' : '')
    + (OV.ch !== 'main' ? tr('World Link 章節只有榜線時序；玩家在章節裡的分數只有目前這一點。') + ' ' : tr('玩家的分數只涵蓋他在前 100 名的時段。') + ' ')
    + (gapN ? fill('有 {0} 段資料中斷。', gapN) : '');
}

/* ======================= 每頁 ======================= */
let lastSig = '', tickT = 0;
function tick() {
  tickT = 0;
  if (!APP) return;
  const s = S();
  if (s.page === 'rank') { rankMv(s); slot('rx-ana', null); return; }
  if (s.page !== 'analysis') { slot('rx-ana', null); return; }
  const tab = s.anaTab || 'border';
  const anchor = tab === 'active' ? pageRoot() : tab === 'player' ? (document.getElementById('ana-detail') || pageRoot()) : null;
  const wrap = slot('rx-ana', anchor);
  if (!wrap) return;
  const key = tab === 'active' ? 'heat' : 'over';
  [...wrap.children].forEach(c => { if (c.dataset.rx !== key) c.remove(); });
  const sig = [tab, s.anaUid, s.pid, s.live && s.live.id, APP._liveAt, s.hist && s.hist.eventId, s.hist && (s.hist.samples || []).length, (s.evList || []).length, s.lang, s.liveStaleAt].join('|');
  const fresh = !wrap.querySelector('[data-rx="' + key + '"]');
  if (!fresh && sig === lastSig) return;
  lastSig = sig;
  if (key === 'heat') card(wrap, 'heat', buildHeat, updHeat); else card(wrap, 'over', buildOver, updOver);
}
const kick = () => { if (!tickT) tickT = setTimeout(tick, 120); };

export function mount(app) {
  if (APP) return; APP = app;
  const st = document.createElement('style'); st.id = 'rx-css'; st.textContent = CSS; document.head.appendChild(st);
  new MutationObserver(kick).observe(document.body, { childList: true, subtree: true });
  setInterval(() => { if (!document.hidden) { lastSig = ''; kick(); } }, 60000);
  kick();
}
