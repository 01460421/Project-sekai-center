/* ---------- B30 產生器的附加區塊（js/core.js 的 B30Maker.render 第一次畫完才載） ----------
   · 從帳號帶入 FC／AP：上方填了台服玩家 ID，就先看這台瀏覽器有沒有「帳號分析」匯入過的 Haruki 存檔（IndexedDB sekai-haruki），
     沒有或太舊再問 Haruki 工具箱的公開 API（經自家 Worker /haruki/public 轉送）。只往上升（FC→AP），不把手動標過的降下來。
     讀不到（沒上傳、沒公開、連不上）就照舊手動勾選，不會清掉任何標記。6 小時內不重複讀，可以按「重新讀取」。
   · 推薦下一首：定數略高於目前 B30 第 30 名（最低那首）、還沒 AP 的譜面，算出 AP 之後 B30 會加多少；可加入練習清單
   · 練習清單：localStorage sekai-practice（鍵跟 B30 一樣：難度首字母＋曲目 id），歌曲清單、星圖框選共用 */
const HK_KEY = 'sekai-b30-hk', RK = 'sekai-practice', JPK = 'sekai-b30-recjp', TTL = 6 * 3600e3;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ld = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const pracList = () => { const a = ld(RK, []); return Array.isArray(a) ? a.filter(k => /^[mae]\d+$/.test(k)) : []; };
const DAB = { master: 'MAS', append: 'APD', expert: 'EXP' };
const CSS = `.b30p .bp-hk{font-size:12px;line-height:1.7;color:var(--text-light,var(--text-2));margin:0 0 10px;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}
.b30p .bp-hk b{color:var(--text,inherit)}
.b30p .bp-row{display:grid;grid-template-columns:62px 70px minmax(0,1fr) auto auto;gap:8px;align-items:center;padding:7px 4px;border-top:1px solid var(--border)}
.b30p .bp-row:first-child{border-top:0}
.b30p .bp-c{font-family:var(--font-num,ui-monospace,monospace);font-weight:800;font-size:13.5px}
.b30p .bp-d{font-size:11px;font-weight:800;padding:2px 7px;border-radius:var(--r-pill);color:#fff;text-align:center;white-space:nowrap}
.b30p .bp-d.master{background:#9b3fdc}.b30p .bp-d.append{background:#c2367f}.b30p .bp-d.expert{background:#d93a63}
.b30p .bp-t{min-width:0;font-size:13px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.b30p .bp-t small{display:block;font-size:11px;font-weight:600;color:var(--text-light,var(--text-3));overflow:hidden;text-overflow:ellipsis}
.b30p .bp-g{font-family:var(--font-num,ui-monospace,monospace);font-size:12px;font-weight:800;color:#1f9d6b;white-space:nowrap;text-align:right}
.b30p .bp-b{min-height:34px;padding:4px 11px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card,transparent);color:var(--text-2,inherit);font:inherit;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}
.b30p .bp-b[aria-pressed="true"]{background:var(--accent,#5ec9f2);border-color:var(--accent,#5ec9f2);color:#fff}
.b30p .bp-list{border:1px solid var(--border);border-radius:12px;padding:2px 10px;margin:6px 0 4px}
.b30p .bp-note{font-size:11.5px;color:var(--text-light,var(--text-3));line-height:1.65;margin:6px 0}
.b30p h5{font-size:13px;margin:14px 0 4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
@media (max-width:560px){.b30p .bp-row{grid-template-columns:54px minmax(0,1fr) auto;grid-template-areas:"c t b" "d g b"}.b30p .bp-c{grid-area:c}.b30p .bp-d{grid-area:d;justify-self:start}.b30p .bp-t{grid-area:t}.b30p .bp-g{grid-area:g;text-align:left}.b30p .bp-row>button{grid-area:b}}`;

/* Haruki 的 compact 欄式表（{ __ENUM__, 欄: [值…] }）展開成列；規則同 js/app.js 的 hkExpandCompact */
function expand(v) {
  if (!v || typeof v !== 'object') return [];
  if (Array.isArray(v)) return v;
  const en = (v.__ENUM__ && typeof v.__ENUM__ === 'object') ? v.__ENUM__ : {};
  const cols = Object.keys(v).filter(k => k !== '__ENUM__' && Array.isArray(v[k]));
  if (!cols.length) return [];
  const n = Math.min.apply(null, cols.map(k => v[k].length)), rows = [];
  for (let i = 0; i < n; i++) { const r = {}; cols.forEach(k => { const x = v[k][i], d = en[k]; r[k] = Array.isArray(d) && x != null && Number.isInteger(+x) && d[+x] !== undefined ? d[+x] : x; }); rows.push(r); }
  return rows;
}
/* 純函式：Haruki suite → B30 成績 { m123: 2, a45: 1 }（2＝AP、1＝FC）；同 js/app.js 的 hkParse */
export function parseMarks(suite) {
  const marks = {}, D = { expert: 'e', master: 'm', append: 'a' };
  if (!suite || typeof suite !== 'object') return marks;
  const set = (mid, diff, res) => {
    const k = D[diff]; if (!k || !mid) return;
    const m = res === 'full_perfect' ? 2 : res === 'full_combo' ? 1 : 0;
    if (m > (marks[k + mid] || 0)) marks[k + mid] = m;
  };
  const res = r => r.playResult || (r.fullPerfectFlg ? 'full_perfect' : r.fullComboFlg ? 'full_combo' : '');
  const umr = (Array.isArray(suite.userMusicResults) && suite.userMusicResults.length) ? suite.userMusicResults : expand(suite.compactUserMusicResults || suite.userMusicResults);
  umr.forEach(r => set(r.musicId, r.musicDifficultyType || r.musicDifficulty, res(r)));
  (Array.isArray(suite.userMusics) ? suite.userMusics : []).forEach(m => (m.userMusicDifficultyStatuses || []).forEach(st => (st.userMusicResults || []).forEach(r =>
    set(m.musicId, st.musicDifficulty || st.musicDifficultyType, res(r)))));
  return marks;
}
/* 帳號分析匯入時存的整份 suite（js/app.js 的 hkIdb：資料庫 sekai-haruki、表 kv、台服鍵 suite） */
function idbSuite() {
  return new Promise(resolve => {
    let req; try { req = indexedDB.open('sekai-haruki', 1); } catch (e) { resolve(null); return; }
    req.onupgradeneeded = () => { try { req.result.createObjectStore('kv'); } catch (e) {} };
    req.onerror = () => resolve(null);
    req.onsuccess = () => {
      const db = req.result;
      try { const g = db.transaction('kv', 'readonly').objectStore('kv').get('suite'); g.onsuccess = () => { db.close(); resolve(g.result || null); }; g.onerror = () => { db.close(); resolve(null); }; }
      catch (e) { db.close(); resolve(null); }
    };
  });
}
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? '剛剛' : m < 60 ? m + ' 分鐘前' : Math.round(m / 60) + ' 小時前'; };

export function init(B) {
  if (B._plusOn) return; B._plusOn = true;
  if (!document.getElementById('b30plus-css')) { const st = document.createElement('style'); st.id = 'b30plus-css'; st.textContent = CSS; document.head.appendChild(st); }
  const list = document.getElementById('b30List'), sec3 = list && list.closest('.calc-section');
  if (!sec3) return;
  const box = document.createElement('div');
  box.className = 'calc-section b30p'; box.id = 'b30Plus'; box.style.marginTop = '14px';
  box.innerHTML = `<h4>推薦下一首<span style="font-weight:400;font-size:11px;color:var(--text-light);">　定數略高於你 B30 最低那首、還沒 AP 的譜面</span></h4>
    <div id="bpRec"></div><div id="bpPrac"></div>`;
  sec3.parentNode.insertBefore(box, sec3.nextSibling);   // 先勾成績、產圖，推薦與練習清單排在後面
  /* 「帶入 FC／AP」放在 01 的玩家 ID 下面 */
  const hk = document.createElement('div'), prof = document.getElementById('b30ProfMsg');
  hk.className = 'b30p'; hk.innerHTML = '<div class="bp-hk" id="bpHk" role="status" style="margin:8px 0 0"></div>';
  if (prof) prof.insertAdjacentElement('afterend', hk); else box.insertBefore(hk, box.children[1]);
  let busy = false, showJp = !!ld(JPK, false), recN = 12;

  /* ---- 從 Haruki 帶入 ---- */
  const hkShow = (html, btn) => {
    const el = document.getElementById('bpHk'); if (!el) return;
    el.innerHTML = '<span>' + html + '</span>' + (btn ? ` <button type="button" class="bp-b" data-bp="hk">${esc(btn)}</button>` : '');
  };
  const uidNow = () => String(((document.getElementById('b30Pid') || {}).value || B.pid || '')).trim();
  async function hkSync(force) {
    if (busy) return;
    const uid = uidNow();
    if (!/^\d{6,20}$/.test(uid)) { hkShow('填台服玩家 ID：有 Haruki 工具箱公開資料時自動帶入 FC／AP。', '帶入 FC／AP'); return; }
    const last = ld(HK_KEY, null);
    if (!force && last && last.uid === uid && Date.now() - last.at < TTL) { hkReport(last); return; }
    busy = true; hkShow('向 Haruki 讀取 ' + esc(uid) + ' 的成績…');
    let suite = null, src = '';
    try { const rec = await idbSuite(); if (rec && String(rec.uid) === uid && rec.suite && Date.now() - (+rec.at || 0) < TTL) { suite = rec.suite; src = 'local'; } } catch (e) {}
    if (!suite) {
      try {
        // 20 秒逾時：以前連線卡住時 busy 一直是 true，「重新讀取」按了沒反應，只能重新整理
        const o = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(20000) } : {};
        const r = await fetch((B.GAMES_API || 'https://games.project-sekai-center.com') + '/haruki/public/tw/suite/' + uid, o);
        if (r.status === 404) { const v = { uid, at: Date.now(), none: 1 }; put(HK_KEY, v); busy = false; hkReport(v); return; }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const p = await r.json(); suite = p && p.updatedData !== undefined ? p.updatedData : p; src = 'public';
      } catch (e) { busy = false; hkShow('Haruki 暫時連不上（' + esc(e && e.name === 'TimeoutError' ? '逾時' : e && e.message || e) + '），照舊手動勾選；稍後可以再試。', '重新讀取'); return; }
    }
    const got = parseMarks(suite);
    if (uidNow() !== uid) { busy = false; return hkSync(false); }   // 等的時候改了玩家 ID：別把上一個人的 FC／AP 併進來
    let up = 0, ap = 0, fc = 0;
    Object.keys(got).forEach(k => { if (got[k] === 2) ap++; else fc++; if ((B.marks[k] | 0) < got[k]) { B.marks[k] = got[k]; up++; } });
    if (up) { B.save(); B.renderList(); }
    const v = { uid, at: Date.now(), ap, fc, up, src };
    put(HK_KEY, v); busy = false; hkReport(v); B.renderStats();
  }
  function hkReport(v) {
    if (v.none) { hkShow('玩家 ' + esc(v.uid) + ' 在 Haruki 工具箱沒有公開資料（沒上傳或沒開「允許公開 API」），照舊手動勾選或用截圖匯入。', '重新讀取'); return; }
    hkShow('已從 Haruki ' + (v.src === 'local' ? '（帳號分析匯入的存檔）' : '公開資料') + '帶入：AP <b>' + v.ap + '</b>、FC <b>' + v.fc + '</b>'
      + (v.up ? '，這次新增或升級 <b>' + v.up + '</b> 譜' : '，沒有新的') + ' · ' + ago(v.at) + '。只會往上升，手動標的不會被降。', '重新讀取');
  }

  /* ---- 推薦下一首 ---- */
  function recRows() {
    const D = B.D(); if (!D) return null;
    const top = B.top30(), vals = top.map(x => x.v), full = top.length >= 30;
    const floor = top.length ? vals[vals.length - 1] : 0, sum = vals.reduce((a, b) => a + b, 0);
    const inTop = {}; top.forEach(x => { inTop[B.key(x.c)] = x.v; });
    const gainOf = (c) => {
      const v = B.cval(c), k = B.key(c);
      let arr = vals.slice();
      if (inTop[k] != null) arr.splice(arr.indexOf(inTop[k]), 1);
      arr.push(v); arr.sort((a, b) => b - a); arr = arr.slice(0, 30);
      return arr.reduce((a, b) => a + b, 0) / 30 - sum / 30;
    };
    const base = top.length ? floor : 28;
    const pool = D.charts.filter(c => (B.marks[B.key(c)] | 0) < 2 && (showJp || (!c.jp && !B.wait(c))));
    let hi = base + 1.2, rows = pool.filter(c => { const v = B.cval(c); return v > base && v <= hi; });
    if (rows.length < 6) { hi = base + 2.2; rows = pool.filter(c => { const v = B.cval(c); return v > base && v <= hi; }); }
    rows.sort((a, b) => B.cval(a) - B.cval(b));
    return { rows: rows.map(c => ({ c, g: gainOf(c) })).filter(r => r.g > 0.00005), floor, full, n: top.length, base, hi };
  }
  function rowHtml(c, right) {
    const m = B.marks[B.key(c)] | 0;
    return `<div class="bp-row"><span class="bp-c">${esc(B.cTxt(c))}</span><span class="bp-d ${c.d}">${DAB[c.d] || c.d} ${esc(B.lvT ? B.lvT(c) : c.lv)}</span>
      <span class="bp-t" title="${esc((c.tc ? c.tc + ' / ' : '') + c.t)}">${esc(B.name(c))}<small>${m === 2 ? '已 AP' : m === 1 ? '已 FC，還沒 AP' : '還沒 FC'}${c.jp ? ' · 日服限定' : B.wait(c) ? ' · 未上線' : ''}</small></span>${right}</div>`;
  }
  function renderRec() {
    const el = document.getElementById('bpRec'); if (!el) return;
    const R = recRows(); if (!R) return;
    if (!R.n) { el.innerHTML = '<p class="bp-note">標記成績後顯示。</p>'; return; }
    const P = new Set(pracList());
    const head = R.full
      ? `你的 B30 第 30 名（最低那首）是 <b>${esc(B.bTxt(R.floor))}</b>。下面是定數在 ${esc(B.bTxt(R.base))}～${esc(B.bTxt(R.hi))}、還沒 AP 的譜面，由易到難；右邊是 AP 之後 B30 會加多少。`
      : `B30 還沒滿 30 首（目前 ${R.n} 首），任何 FC／AP 都會加分；先列定數比你最低那首（${esc(B.bTxt(R.floor))}）略高、還沒 AP 的譜面。`;
    const rows = R.rows.slice(0, recN);
    el.innerHTML = `<p class="bp-note">${head}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:4px 0">
        <button type="button" class="bp-b" data-bp="jp" aria-pressed="${showJp}">含日服限定曲</button>
        ${rows.length ? '<button type="button" class="bp-b" data-bp="addall">這幾譜全加入練習清單</button>' : ''}</div>
      ${rows.length ? `<div class="bp-list">${rows.map(r => rowHtml(r.c, `<span class="bp-g" title="AP 之後 B30 実効值的增加量">+${r.g.toFixed(3)}</span><button type="button" class="bp-b" data-bp="pr" data-k="${B.key(r.c)}" aria-pressed="${P.has(B.key(r.c))}">${P.has(B.key(r.c)) ? '在練習清單' : '加入練習'}</button>`)).join('')}</div>`
        : '<p class="bp-note">這個定數範圍的譜都 AP 了，厲害！</p>'}
      ${R.rows.length > recN ? `<button type="button" class="bp-b" data-bp="more">再多列一些（還有 ${R.rows.length - recN}）</button>` : ''}`;
  }
  function renderPrac() {
    const el = document.getElementById('bpPrac'); if (!el) return;
    const D = B.D(); if (!D) return;
    const L = pracList(), by = {}; D.charts.forEach(c => { by[B.key(c)] = c; });
    const rows = L.map(k => by[k]).filter(Boolean);
    const apN = rows.filter(c => (B.marks[B.key(c)] | 0) === 2).length;
    el.innerHTML = `<h5>我的練習清單 <span style="font-weight:400;font-size:11px;color:var(--text-light)">${rows.length ? rows.length + ' 譜' : ''}　歌曲清單、星圖框選也能加</span>
        ${apN ? `<button type="button" class="bp-b" data-bp="clrap">移除已 AP 的 ${apN} 譜</button>` : ''}</h5>
      ${rows.length ? `<div class="bp-list">${rows.map(c => rowHtml(c, `<span class="bp-g">${(B.marks[B.key(c)] | 0) === 2 ? 'AP!' : ''}</span><button type="button" class="bp-b" data-bp="rm" data-k="${B.key(c)}">移除</button>`)).join('')}</div>`
        : '<p class="bp-note">還沒有譜面。按上面的「加入練習」，或在歌曲詳情、星圖框選加入。</p>'}`;
  }
  const renderAll = () => { try { renderRec(); renderPrac(); } catch (e) { console.warn('[b30plus]', e); } };
  const rs = B.renderStats.bind(B);
  B.renderStats = function () { rs(); renderAll(); };   // 標記、批次、匯入、切格式都會叫 renderStats：推薦跟著更新

  const onBp = e => {
    const b = e.target.closest('[data-bp]'); if (!b) return;
    const a = b.dataset.bp, L = pracList();
    if (a === 'hk') return hkSync(true);
    if (a === 'jp') { showJp = !showJp; put(JPK, showJp); return renderRec(); }
    if (a === 'more') { recN += 20; return renderRec(); }
    if (a === 'pr') { const k = b.dataset.k, i = L.indexOf(k); if (i >= 0) L.splice(i, 1); else L.unshift(k); put(RK, L.slice(0, 300)); return renderAll(); }
    if (a === 'addall') { const R = recRows(); (R ? R.rows.slice(0, recN) : []).forEach(r => { const k = B.key(r.c); if (!L.includes(k)) L.push(k); }); put(RK, L.slice(0, 300)); return renderAll(); }
    if (a === 'rm') { put(RK, L.filter(k => k !== b.dataset.k)); return renderAll(); }
    if (a === 'clrap') { put(RK, L.filter(k => (B.marks[k] | 0) !== 2)); return renderAll(); }
  };
  box.addEventListener('click', onBp); hk.addEventListener('click', onBp);
  /* 名片區改了玩家 ID：讀名片時順便帶入 */
  const lp = B.loadProfile.bind(B);
  B.loadProfile = async function () { const r = await lp(); hkSync(false); return r; };
  renderAll();
  hkSync(false);
}
