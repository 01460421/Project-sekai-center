/* ---------- 離線播放清單：js/amp.js 掛上播放器時載入 ----------
   目標：把「我的播放清單」整份下載到這台裝置，沒有網路（飛機、捷運、地下室）也能照常播。
   · 下載：清單頁的「下載這個清單」。一次抓 2 首，每首照引擎的候選順序（_audioCands：sekai.best／鏡像、日服／台服目錄）逐一試，
     整輪都失敗隔 1.5 秒再試一輪，還是不行就跳過、最後告訴使用者幾首沒下載成功。預抓快取（sekai-audio-v1）裡已經有的直接複製，不再走網路。
     進度顯示「N / M 首・MB」，可以取消（已下載的保留）；斷網（offline 事件）時暫停、恢復連線（online）自動接著抓。
     開始前用 navigator.storage.estimate() 估空間：估計大小超過剩餘空間就先問「仍要下載？」；按下下載時呼叫 navigator.storage.persist()，
     請瀏覽器不要在空間緊時自動清掉。
   · 會不會被清掉（persist）：Chrome／Edge 不跳詢問，自己判斷——裝成 App（網址列安裝、加到主畫面）、加了書籤、允許通知（Android App 的通知也算）、
     常來（互動分數中等以上）就給；沒給的叫 best-effort，只有磁碟快滿時才會被清，沒有「幾天沒開就清」。Safari 才有「7 天沒開本站就清」。
     所以：拿到就不顯示提醒；沒拿到依平台給一句建議（keepNote）。Windows／Mac App（html 的 in-win-app／in-mac-app）用自己的資料夾、
     不跟瀏覽器共用空間，不顯示提醒。沒拿到時在 appinstalled（剛裝成 App）與下次開站（已有下載）再要一次；Firefox 的 persist() 會跳詢問，開站時不要。
   · 存放：獨立的 Cache Storage「sekai-audio-offline-v1」，鍵跟預抓一樣與音檔站無關（https://sekai-audio/music/long/<abn>/<abn>.mp3）。
     預抓那邊最多留 6 首、會自己刪，跟這裡無關；預抓的安全閥（sekai-pf=0）也只清預抓快取。
     索引（哪個清單下載了哪些鍵、每個鍵幾個位元組、什麼時候）放 localStorage「sekai-off-v1」；真正有沒有以快取為準，索引只是記帳。
   · sw.js：音檔請求先查這個快取，再查預抓快取，最後才走網路；有 Range 就回 206（iPhone Safari 一定要）。
     SW 閒置會被收掉，所以每次建 audio 前把「有哪些鍵」postMessage 過去（跟 js/prefetch.js 同一招）。
   · 離線播放（navigator.onLine 是 false）：
       - 包住引擎的 _nextIdx：往後數時跳過還沒下載的歌（下載的、或剛好在預抓快取裡的才算能播），自然播完、按下一首、交叉淡入都走這裡；
       - 包住 _playSong：使用者直接點一首沒下載的，改播它後面第一首有下載的；整個佇列都沒有就停下來；
       - 包住 _recover：離線時音檔抓不到、而且快取裡也沒有，不再重試／換來源（那只會一路失敗），直接跳下一首；
       - 跳過時只出一行提示（「離線中：已跳過 N 首還沒下載的歌」），同一句 4 秒內不重複。離線膠囊是 js/errmsg.js 的，這裡不再出一個。
   · 跟其他包裝共存：amp.js 的 guardEnded（_onEnded）、bgReuse（_playAbnDirect、_newAudio）、prefetch.js（_newAudio、_playAbnDirect、_preloadNext）
     都是「包一層、呼叫原本的」；這裡也一樣，誰先誰後都行。 */

const OCN = 'sekai-audio-offline-v1', PCN = 'sekai-audio-v1', KEY = 'https://sekai-audio/', IDX = 'sekai-off-v1';
const RE = /^https:\/\/(?:storage\.(?:sekai\.best|pjsk\.moe)\/[^/?#]+|[^/?#]+\/audio)\/(music\/long\/([^/?#]+)\/\2\.mp3)(?:[?#]|$)/;
const AVG = 5 * 1048576;   // 還沒下載過任何一首時，用來估清單大小的每首平均（完整版 mp3 大約 3～6 MB）
const SV = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const IC = {
  dl: SV('<path d="M12 4v10.5M7.5 10.5 12 15l4.5-4.5M5 19.5h14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'),
  ok: SV('<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.2 12.3l2.6 2.6 5-5.3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'),
  warn: SV('<path d="M12 4.2 2.9 19.5h18.2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 10v4.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="16.9" r="1.1" fill="currentColor"/>'),
  wait: SV('<path d="M4.5 9.5a11 11 0 0 1 15 0M7.3 12.6a7 7 0 0 1 9.4 0M10.1 15.6a3 3 0 0 1 3.8 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M4 4l16 16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  badge: SV('<circle cx="12" cy="12" r="9" fill="currentColor"/><path d="M12 7.2v7M8.8 11.4 12 14.6l3.2-3.2M8 17.2h8" fill="none" stroke="#111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
};
const CSS = `
.amp-off:empty{display:none}
.amp-off{margin:0 0 12px}
.amp-offc{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.1);font-size:13.5px;line-height:1.4}
.amp-offc>svg{width:22px;height:22px;flex:none}
.amp-offc .t{flex:1;min-width:0}.amp-offc .t b{display:block;font-weight:800}.amp-offc .t span{display:block;font-size:12px;opacity:.75}
.amp-offc .acts{display:flex;gap:8px;flex:none}.amp-offc .amp-btn{margin:0;padding:8px 14px}
.amp-offc .amp-btn:disabled{opacity:.45;cursor:not-allowed}
.amp-offc.ok>svg{color:#7ee2a8}.amp-offc.warn{background:rgba(255,190,80,.16)}.amp-offc.warn>svg{color:#ffc861}
.amp-offp{height:4px;border-radius:2px;background:rgba(255,255,255,.2);overflow:hidden;margin-top:7px}.amp-offp i{display:block;height:100%;width:0;background:#fff;transition:width .3s}
.amp-offb{display:inline-grid;place-items:center;vertical-align:-2px;width:15px;height:15px;margin-right:5px;color:#7ee2a8}.amp-offb svg{width:15px;height:15px}
.amp-pl .amp-offb{margin:0 0 0 4px}
@media (max-width:560px){.amp-offc{flex-wrap:wrap}.amp-offc .acts{width:100%;justify-content:flex-end}}
@media (prefers-reduced-motion:reduce){.amp-offp i{transition:none}}
`;

let A = null, H = {}, idx = { pl: {}, sz: {} }, persisted = null, rpT = 0, noteAt = {}, adv = 0, frame = null, preSkip = null;
const have = new Set(), pfHave = new Set();   // 離線快取裡有的鍵；預抓快取裡有的鍵（離線時一樣能播）
const jobs = new Map(), pend = new Map();      // 清單 id → 下載工作；清單 id → 等使用者確認的空間警告
const tr = s => { try { return H.tr ? H.tr(s) : s; } catch (e) { return s; } };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/* 用函式填：清單名、歌名是使用者／外部的字，裡面有 $&、$' 時直接當取代字串會被 replace 展開成亂碼 */
const f1 = (s, a) => tr(s).replace('{0}', () => a);
const f2 = (s, a, b) => tr(s).replace('{0}', () => a).replace('{1}', () => b);
const mb = b => (b / 1048576).toFixed(b >= 104857600 ? 0 : 1);
const online = () => { try { return navigator.onLine !== false; } catch (e) { return true; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const keyOf = abn => abn && !/^ost:/.test(abn) ? 'music/long/' + abn + '/' + abn + '.mp3' : '';
const songKey = s => { try { return keyOf(A.songAbn(s)); } catch (e) { return ''; } };
const avail = s => { const k = songKey(s); return !!k && (have.has(k) || pfHave.has(k)); };
const ctlr = () => { try { return navigator.serviceWorker && navigator.serviceWorker.controller; } catch (e) { return null; } };
const post = () => { const c = ctlr(); if (c) { try { c.postMessage({ sekaiOff: [...have] }); } catch (e) {} } };
const haptic = k => { try { window.sekaiHaptic && window.sekaiHaptic[k] && window.sekaiHaptic[k](); } catch (e) {} };
const toast = m => { try { H.toast ? H.toast(m) : A._toast && A._toast(m); } catch (e) {} };
const pls = () => { try { return (H.loadPls && H.loadPls()) || []; } catch (e) { return []; } };
const plSongs = pl => { try { return (pl ? H.plSongs(pl) : []).filter(s => songKey(s)); } catch (e) { return []; } };   // 跟播放用同一份（js/amp.js）：清單有指定演唱版本就下載那一版

function loadIdx() {
  try { const o = JSON.parse(localStorage.getItem(IDX) || 'null'); if (o && typeof o === 'object') { idx = { pl: o.pl || {}, sz: o.sz || {} }; return; } } catch (e) {}
  idx = { pl: {}, sz: {} };
}
function saveIdx() { try { localStorage.setItem(IDX, JSON.stringify(idx)); } catch (e) {} }
/* 以快取為準重讀一次。讀的期間畫面照用舊的清單（不先清空，免得重畫時閃成「已被清掉」）；讀的期間剛下載好的（fresh）不要被當成不在 */
const fresh = new Set();
const keysOf = async cn => { const s = new Set(); if (await caches.has(cn)) for (const r of await (await caches.open(cn)).keys()) s.add(r.url.slice(KEY.length)); return s; };
async function refresh() {
  fresh.clear();
  try {
    const k1 = await keysOf(OCN);
    for (const k of k1) have.add(k);
    for (const k of [...have]) if (!k1.has(k) && !fresh.has(k)) have.delete(k);
  } catch (e) {}
  try { const k2 = await keysOf(PCN); pfHave.clear(); for (const k of k2) pfHave.add(k); } catch (e) {}
  for (const k of Object.keys(idx.sz)) if (!have.has(k)) delete idx.sz[k];
  saveIdx(); post();
}
const inCaches = async k => { try { return !!(await caches.match(KEY + k, { ignoreSearch: true })); } catch (e) { return false; } };

/* ---- 掛上 ---- */
export function init(app, helpers) {
  if (A || !app || typeof app._newAudio !== 'function') return;
  A = app; H = helpers || {};
  if (!document.getElementById('amp-off-css')) { const st = document.createElement('style'); st.id = 'amp-off-css'; st.textContent = CSS; document.head.appendChild(st); }
  loadIdx();
  hook();
  if ('caches' in self) refresh().then(() => { gc(); repaint(); });
  try {
    navigator.storage && navigator.storage.persisted && navigator.storage.persisted().then(p => {
      persisted = !!p;
      if (!p && Object.keys(idx.pl).length && !/Firefox\//.test(navigator.userAgent || '')) keep(); else repaint();
    }, () => {});
  } catch (e) {}
  addEventListener('appinstalled', keep);   // 剛在網址列裝成 App／加到主畫面：Chrome 這時才會給
  addEventListener('offline', () => { for (const j of jobs.values()) pause(j); repaint(); refresh().then(repaint); });
  addEventListener('online', () => { for (const j of jobs.values()) resume(j); repaint(); });
  try { navigator.serviceWorker.addEventListener('controllerchange', post); } catch (e) {}
  document.addEventListener('click', onClick, true);
}
/* 測試與除錯用 */
export function stats() {
  return { have: [...have], pf: [...pfHave], idx: JSON.parse(JSON.stringify(idx)), jobs: [...jobs.values()].map(j => ({ id: j.id, total: j.total, done: j.ok, fail: j.fail.length, bytes: j.bytes + live(j), paused: j.paused })), persisted };
}

/* ---- 引擎包裝：離線時只播下載了的歌 ---- */
function hook() {
  const mk = A._newAudio.bind(A);
  A._newAudio = function (abn) {
    if (have.size) post();   // 叫醒 SW、補上清單（SW 剛被收掉時記憶體裡是空的）
    const a = mk(abn);
    if (a && !a.__offG) {
      a.__offG = 1;
      /* 下載的檔案解不開（壞檔）：從離線快取刪掉，引擎重試時改走網路；離線時就會被當成沒下載而跳過。
         鍵在出錯當下才算：iPhone 背景換歌（bgReuse）會沿用同一個元素、只換 src 和 _abn */
      a.addEventListener('error', () => { const e = a.error, k = keyOf(a._abn); if (e && e.code === 3 && k && have.has(k)) evict(k); });
    }
    return a;
  };
  const ni = A._nextIdx.bind(A);
  A._nextIdx = function (dir) {
    const r = ni(dir), q = A._queue;
    if (online() || r < 0 || !q || !q.length || avail(q[r])) return mark(r, 0);
    if (dir > 0 && A.state.plRepeat === 'one') return mark(-1, 1, q[r]);   // 單曲循環的這首沒下載：停下來（不能一直重試同一首）
    let i = r, n = 1;
    for (let s = 1; s < q.length; s++) {
      i += dir > 0 ? 1 : -1;
      if (i >= q.length) { if (A.state.plRepeat === 'off') return mark(-1, n, q[r]); i = 0; }
      if (i < 0) i = q.length - 1;
      if (avail(q[i])) return mark(i, n, q[r]);
      n++;
    }
    return mark(-1, n, q[r]);
  };
  /* 自然播完／下一首（_onEnded）與交叉淡入（_crossfade）裡第一次問 _nextIdx 的結果才算「這次跳過了幾首」；
     同一段裡 _preloadNext 再問的是下下首，不算 */
  const wrapAdv = name => {
    const f = A[name]; if (typeof f !== 'function') return;
    const fn = f.bind(A);
    A[name] = function (...x) {
      const top = !adv; if (top) { frame = { n: -1, r: 0, s: null, pre: preSkip }; preSkip = null; }
      adv++;
      try { return fn(...x); } finally {
        adv--;
        if (top) {
          const fr = frame; frame = null;
          const n = Math.max(0, fr.n) + (fr.pre ? 1 : 0), first = fr.pre || fr.s;
          if (fr.n >= 0 && fr.r < 0 && n) note(tr('離線中：這裡的歌都還沒下載，連上網路後再播'));
          else if (n === 1) note(f1('離線中：「{0}」還沒下載，已跳過', (first && first.title) || ''));
          else if (n > 1) note(f1('離線中：已跳過 {0} 首還沒下載的歌', n));
        }
      }
    };
  };
  wrapAdv('_onEnded'); wrapAdv('_crossfade');
  const ps = A._playSong.bind(A);
  A._playSong = function (song, ...x) {
    if (!song || online() || adv || avail(song)) return ps(song, ...x);
    const q = A._queue, i0 = q ? q.indexOf(song) : -1;
    if (q && i0 >= 0) {
      for (let s = 1; s < q.length; s++) {
        const i = (i0 + s) % q.length;
        if (avail(q[i])) { A._qIdx = i; note(f1('離線中：「{0}」還沒下載，已跳過', song.title)); try { A._bumpQ(); } catch (e) {} return ps(q[i], ...x); }
      }
    }
    try { A._killAudio(); } catch (e) {}
    try { A.setState({ playAbn: '' }); } catch (e) {}
    note(tr(have.size || pfHave.size ? '離線中：這裡的歌都還沒下載，連上網路後再播' : '離線中：還沒有下載任何歌，連上網路後再播'));
  };
  /* 離線時音檔抓不到：快取裡也沒有就不要重試、換來源（只會一路失敗再停在「沒播起來」），直接跳下一首 */
  const rc = A._recover && A._recover.bind(A);
  if (rc) A._recover = function (a, why) {
    if (!a || a._rec || a.__offRc || online()) return rc(a, why);
    const k = keyOf(a._abn), tok = a._tok;
    a.__offRc = 1;
    Promise.resolve(k ? inCaches(k) : false).then(hit => {
      a.__offRc = 0;
      if (hit || online() || a !== A._audio || a._tok !== tok || a._rec) return rc(a, why);
      a._rec = true;
      if (A._queue && A._queue.length > 1) { preSkip = A._cur || { title: '' }; A._onEnded(); }
      else { try { a.pause(); } catch (e) {} try { A.setState({ playAbn: '' }); } catch (e) {} note(tr('離線中：這首還沒下載，連上網路後再播')); }
    });
  };
}
function mark(r, n, s) { if (adv && frame && frame.n < 0) { frame.n = n; frame.r = r; frame.s = s || null; } return r; }
/* 一行提示：同一句 4 秒內不重複 */
function note(m) {
  const t = Date.now(); if (t - (noteAt[m] || 0) < 4000) return; noteAt[m] = t;
  toast(m); haptic('warning');
}

/* 請瀏覽器不要清掉（Chrome／Edge 不會跳詢問，符合條件就給；Firefox 按下載時才會問） */
function keep() { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(p => { persisted = !!p; repaint(); }, () => {}); } catch (e) {} }
/* 沒拿到 persist 時的一句建議（拿到、還不知道、或在 Windows／Mac App 裡都不顯示） */
export function keepNote() {
  if (persisted !== false) return '';
  let c, ua = '', sa = false, twa = false;
  try { c = document.documentElement.classList; ua = navigator.userAgent || ''; sa = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return ''; }
  if (c.contains('in-win-app') || c.contains('in-mac-app') || /SEKAICenter(Win|Mac)\//.test(ua)) return '';
  try { twa = !!localStorage.getItem('sekai-in-twa') || /[?&]src=twa/.test(location.search); } catch (e) {}
  if (/Android/i.test(ua)) {
    // ; wv) 是 WebView：Android App 在沒有 Chrome 的手機改用 WebView 開（從 App 開過會記 sekai-in-twa），資料在 App 自己的資料夾；
    // 其他 WebView 是 LINE、Facebook 之類的內建瀏覽器，關掉就可能沒了，建議改用 App
    if (/; wv\)/.test(ua)) return twa ? tr('只有手機空間快滿時才可能被清掉') : tr('安裝 Android App 或加到主畫面，下載比較不會被清掉');
    return twa || sa ? tr('允許本站通知，下載就不會被清掉；不然只有手機空間快滿時才可能被清掉') : tr('安裝 Android App 或加到主畫面，下載比較不會被清掉');
  }
  if (c.contains('os-ios')) return sa ? tr('只有手機空間快滿時才可能被清掉') : tr('Safari 太久沒開本站會清掉下載；加到主畫面比較保險');
  if (sa) return tr('只有電腦空間快滿時才可能被清掉');
  const win = /Windows/.test(ua), mac = /Macintosh/.test(ua);
  // Chrome／Edge（有 userAgentData）可以在網址列安裝；Mac 的 Safari 有「7 天沒開就清」；其他（Firefox）只有磁碟快滿才清
  if (navigator.userAgentData) return tr(win ? '在網址列按「安裝」或改用 Windows App，下載就不會被清掉' : mac ? '在網址列按「安裝」或改用 Mac App，下載就不會被清掉' : '在網址列按「安裝」把本站裝成 App，下載就不會被清掉');
  if (mac && /Version\/[\d.]+ Safari\//.test(ua)) return tr('Safari 太久沒開本站會清掉下載；改用 Mac App 比較保險');
  return tr(win ? '電腦空間快滿時可能被清掉；改用 Windows App 比較保險' : mac ? '電腦空間快滿時可能被清掉；改用 Mac App 比較保險' : '電腦空間快滿時瀏覽器可能清掉下載');
}

/* ---- 下載 ---- */
const live = j => { let n = 0; for (const v of j.live.values()) n += v; return n; };
function plBytes(keys) { let n = 0; for (const k of keys) if (have.has(k)) n += idx.sz[k] || 0; return n; }
async function quota() {
  try { const e = await navigator.storage.estimate(); if (e && e.quota) return { free: Math.max(0, e.quota - (e.usage || 0)) }; } catch (e) {}
  return null;
}
function avgSize() { const v = Object.values(idx.sz).filter(x => x > 0); return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : AVG; }
const starting = new Set();
async function start(id, force) {
  if (jobs.has(id) || starting.has(id)) return;
  const pl = pls().find(p => p.id === id); if (!pl) return;
  if (!online()) { note(tr('離線中，連上網路後才能下載')); return; }
  if (!('caches' in self)) { toast(tr('這個瀏覽器不支援離線下載')); return; }
  const list = plSongs(pl), keys = [...new Set(list.map(songKey))];
  if (!keys.length) return;
  /* jobs 要等下面兩個 await（讀快取、估空間）之後才登記：這段時間再按一次「下載」以前會開出第二份工作，同一批歌抓兩遍 */
  starting.add(id);
  let j;
  try {
    await refresh();
    const todo = [];
    for (const s of list) { const k = songKey(s); if (!have.has(k) && !todo.some(t => t.k === k)) todo.push({ id: s.id, title: s.title, k }); }
    pend.delete(id);
    if (!force && todo.length) {
      const est = Math.round(todo.length * avgSize() * 1.05), q = await quota();
      if (q && est > q.free) { pend.set(id, { est, free: q.free }); haptic('warning'); repaint(); return; }
    }
    keep();
    const rec = idx.pl[id] = idx.pl[id] || { keys: [], at: 0, fail: [] };
    rec.keys = [...new Set((rec.keys || []).concat(keys.filter(k => have.has(k))))]; rec.fail = []; saveIdx();
    j = { id, name: pl.name, total: keys.length, ok: keys.length - todo.length, bytes: plBytes(keys), fail: [], todo, live: new Map(), ctls: new Set(), stop: false, paused: !online(), wake: [], err: '' };
    jobs.set(id, j);
  } finally { starting.delete(id); }
  repaint();
  await Promise.all([worker(j), worker(j)]);
  finish(j);
}
async function worker(j) {
  for (;;) {
    if (j.stop) return;
    await waitOnline(j);
    if (j.stop) return;
    const it = j.todo.shift(); if (!it) return;
    let r = '';
    for (let round = 0; round < 2 && !j.stop; round++) {
      r = await one(j, it);
      if (r === 'paused') { await waitOnline(j); round--; continue; }   // 中途斷網：等連上再從這首重抓，不算失敗
      if (r !== 'fail') break;
      if (round === 0) await sleep(1500);
    }
    if (r === 'fail' && !j.stop) j.fail.push(it);
  }
}
function waitOnline(j) {
  if (!j.paused && online()) return Promise.resolve();
  j.paused = true; repaint();
  return new Promise(res => j.wake.push(res));
}
function pause(j) { j.paused = true; for (const c of j.ctls) { try { c.abort(); } catch (e) {} } }
function resume(j) { j.paused = false; const w = j.wake.splice(0); w.forEach(f => f()); }
function isMp3(h) { return (h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33) || (h[0] === 0xff && (h[1] & 0xe0) === 0xe0); }   // ID3 或 MPEG 同步字
async function save(j, it, b) {
  if (b.size < 65536 || !isMp3(new Uint8Array(await b.slice(0, 3).arrayBuffer()))) return false;
  if (j.stop) return 'stop';
  try {
    const c = await caches.open(OCN);
    await c.put(KEY + it.k, new Response(b, { headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(b.size) } }));
    /* 寫入途中按了「移除下載」（清單的紀錄已經刪掉）：這首不屬於任何清單，以前會留在快取裡佔空間、之後也沒有地方能刪 */
    if (!idx.pl[j.id] && !have.has(it.k)) { await c.delete(KEY + it.k).catch(() => {}); return 'stop'; }
  } catch (e) {
    if (e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message || ''))) { j.err = 'quota'; stop(j); return 'stop'; }
    return false;
  }
  have.add(it.k); fresh.add(it.k); idx.sz[it.k] = b.size;
  // 舊版或壞掉的索引紀錄沒有 keys 陣列：補一個空的再記，不然這裡丟例外、整首歌存完卻沒記進清單
  const rec = idx.pl[j.id]; if (rec) { if (!Array.isArray(rec.keys)) rec.keys = []; if (!rec.keys.includes(it.k)) rec.keys.push(it.k); }
  saveIdx(); post();
  j.ok++; j.bytes += b.size; repaint();
  return true;
}
/* 一首：預抓快取裡有就直接複製；否則照引擎的候選順序逐一試，拿到完整的 mp3 才存 */
async function one(j, it) {
  try {
    if (await caches.has(PCN)) {
      const r = await (await caches.open(PCN)).match(KEY + it.k);
      if (r) { const ok = await save(j, it, await r.blob()); if (ok === true) return 'ok'; if (ok === 'stop') return 'stop'; }
    }
  } catch (e) {}
  let cands = [];
  try { cands = A._audioCands('https://storage.sekai.best/sekai-jp-assets/' + it.k); } catch (e) {}
  for (const u of cands) {
    if (j.stop) return 'stop';
    if (!online()) return 'paused';
    const ctl = new AbortController(); j.ctls.add(ctl);
    /* 連線卡住（沒斷網、也沒有資料進來）時以前會永遠等下去，進度停在「下載中」；30 秒沒有新資料就放棄這個來源、換下一個 */
    let wd = 0; const arm = () => { clearTimeout(wd); wd = setTimeout(() => { try { ctl.abort(); } catch (e) {} }, 30000); };
    try {
      arm();
      const r = await fetch(u, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal });
      if (r.status !== 200 || /text|xml|html|json/.test(r.headers.get('content-type') || '')) continue;
      const parts = [];
      const rd = r.body && r.body.getReader ? r.body.getReader() : null;
      if (rd) {
        let got = 0;
        for (;;) { arm(); const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; j.live.set(it.k, got); tickRepaint(); }
      } else { clearTimeout(wd); parts.push(await r.arrayBuffer()); }
      clearTimeout(wd);
      j.live.delete(it.k);
      const ok = await save(j, it, new Blob(parts, { type: 'audio/mpeg' }));
      if (ok === true) return 'ok';
      if (ok === 'stop') return 'stop';
    } catch (e) {
      if (j.stop) return 'stop';
      if (!online() || j.paused) return 'paused';
    } finally { clearTimeout(wd); j.ctls.delete(ctl); j.live.delete(it.k); }
  }
  return j.stop ? 'stop' : !online() ? 'paused' : 'fail';
}
function stop(j) { j.stop = true; for (const c of j.ctls) { try { c.abort(); } catch (e) {} } resume(j); }
function finish(j) {
  if (jobs.get(j.id) !== j) return;
  jobs.delete(j.id);
  const rec = idx.pl[j.id];
  if (rec) { rec.at = Date.now(); rec.fail = j.fail.map(x => x.id); saveIdx(); }
  repaint();
  if (j.err === 'quota') { toast(tr('儲存空間不夠，已停止下載（下載好的歌會保留）')); haptic('error'); return; }
  if (j.cancel) return;
  if (j.fail.length) { toast(f2('「{0}」下載完成，{1} 首沒下載成功', j.name, j.fail.length)); haptic('warning'); }
  else { toast(f1('「{0}」已可離線播放', j.name)); haptic('success'); }
}
/* 移除：只刪沒有其他已下載清單用到的歌 */
async function remove(id) {
  const j = jobs.get(id); if (j) { j.cancel = true; stop(j); jobs.delete(id); }
  pend.delete(id);
  const rec = idx.pl[id], pl = pls().find(p => p.id === id);
  // 紀錄沒有 keys 陣列（舊版／壞掉）時以前在這裡丟 TypeError，那張歌單就永遠移不掉
  const mine = new Set(((rec && rec.keys) || []).concat(pl ? plSongs(pl).map(songKey) : []));
  delete idx.pl[id];
  const keep = new Set(); for (const r of Object.values(idx.pl)) for (const k of r.keys || []) keep.add(k);
  const del = [...mine].filter(k => have.has(k) && !keep.has(k));
  for (const k of del) { have.delete(k); delete idx.sz[k]; }
  saveIdx(); post();
  try { const c = await caches.open(OCN); for (const k of del) await c.delete(KEY + k); } catch (e) {}
  repaint();
}
async function evict(k) {
  have.delete(k); delete idx.sz[k]; post(); saveIdx();
  try { await (await caches.open(OCN)).delete(KEY + k); } catch (e) {}
  repaint();
}
/* 清單被刪掉了：它的下載也一起清（別的清單還在用的歌留著） */
function gc() {
  const ids = new Set(pls().map(p => p.id));
  for (const id of Object.keys(idx.pl)) if (!ids.has(id)) remove(id);
}

/* ---- 畫面 ---- */
function state(pl) {
  const list = plSongs(pl), keys = [...new Set(list.map(songKey))], n = keys.filter(k => have.has(k)).length, rec = idx.pl[pl.id];
  return { list, keys, total: keys.length, n, rec, bytes: plBytes(keys), job: jobs.get(pl.id), pend: pend.get(pl.id) };
}
const card = (cls, ic, title, sub, acts, extra) => `<div class="amp-offc${cls ? ' ' + cls : ''}" role="status">${ic}<div class="t"><b>${esc(title)}</b>${sub.map(x => `<span>${esc(x)}</span>`).join('')}${extra || ''}</div>${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;
const btn = (act, label, ghost, dis) => `<button type="button" class="amp-btn${ghost ? ' ghost' : ''}" data-off="${act}"${dis ? ' disabled' : ''}>${esc(label)}</button>`;
function html(pl) {
  const s = state(pl);
  if (!s.total) return '';
  if (s.job) {
    const j = s.job, by = j.bytes + live(j), pct = Math.min(100, (j.ok + (live(j) ? .5 : 0)) / Math.max(1, j.total) * 100);
    return card('', j.paused ? IC.wait : IC.dl, j.paused ? tr('已暫停：等待網路連線') : f2('下載中 {0} / {1} 首', j.ok, j.total),
      [j.paused ? f2('已下載 {0} / {1} 首 · 恢復連線後自動繼續', j.ok, j.total) : mb(by) + ' MB'], btn('cancel', tr('取消'), true),
      `<div class="amp-offp" role="progressbar" aria-valuemin="0" aria-valuemax="${j.total}" aria-valuenow="${j.ok}"><i style="width:${pct.toFixed(1)}%"></i></div>`);
  }
  if (s.pend) return card('warn', IC.warn, tr('空間可能不夠'), [f2('這個清單約 {0} MB，瀏覽器目前約剩 {1} MB，可能下載到一半就停下來。', mb(s.pend.est), mb(s.pend.free))], btn('force', tr('仍要下載')) + btn('nope', tr('取消'), true));
  const off = !online(), left = s.total - s.n, kn = keepNote();
  if (s.n === s.total) {
    return card('ok', IC.ok, tr('已可離線播放'), [f2('{0} 首 · {1} MB', s.total, mb(s.bytes))].concat(kn ? [kn] : []), btn('rm', tr('移除下載'), true));
  }
  if (s.rec && s.rec.keys && s.rec.keys.length && !s.n && !s.rec.keys.some(k => have.has(k))) {   // 別的版本還在＝換過演唱版本，不是被清掉
    return card('warn', IC.warn, tr('下載的歌已被瀏覽器清掉'), [tr('太久沒開本站或空間不夠時，瀏覽器會自動清掉；重新下載就好')], btn('dl', tr('重新下載'), false, off) + btn('rm', tr('移除下載'), true));
  }
  if (s.rec) {
    const fail = (s.rec.fail || []).length;
    return card('', IC.dl, f2('已下載 {0} / {1} 首', s.n, s.total), [mb(s.bytes) + ' MB' + (fail ? ' · ' + f1('{0} 首沒下載成功', fail) : '')].concat(off ? [tr('離線中，連上網路後才能下載')] : kn ? [kn] : []),
      btn('dl', f1('下載其餘 {0} 首', left), false, off) + btn('rm', tr('移除下載'), true));
  }
  return card('', IC.dl, tr('下載這個清單'), [off ? tr('離線中，連上網路後才能下載') : f1('約 {0} MB · 下載後沒有網路也能播', mb(left * avgSize()))], btn('dl', tr('下載'), false, off));
}
/* amp.js 畫清單頁時呼叫：side 裡的 .amp-off 換成目前的狀態，歌曲列加上「已下載」小標 */
export function paint(side, pl) {
  if (!A || !side) return;
  const slot = side.querySelector('.amp-off'); if (slot && pl) { slot.dataset.pl = pl.id; slot.innerHTML = html(pl); }
  deco(side);
}
export function deco(side) {
  if (!A || !side) return;
  if (side.querySelector('.amp-plg')) gc();   // 清單總覽：順便清掉已刪清單的下載
  const at = side.querySelector('.amp-off[data-pl]'), pl = at && pls().find(p => p.id === at.dataset.pl), own = {}; if (pl) plSongs(pl).forEach(s => { own[s.id] = s; });   // 清單頁的列照清單指定的版本看
  side.querySelectorAll('.amp-row[data-id]').forEach(r => {
    const s = own[r.dataset.id] || (H.songById && H.songById(r.dataset.id)), on = !!s && have.has(songKey(s)), b = r.querySelector('.t b'), cur = b && b.querySelector('.amp-offb');
    if (!b || !!cur === on) return;
    if (on) b.insertAdjacentHTML('afterbegin', `<i class="amp-offb" title="${esc(tr('已下載，可離線播放'))}" aria-label="${esc(tr('已下載，可離線播放'))}">${IC.badge}</i>`); else cur.remove();
  });
  side.querySelectorAll('.amp-pl[data-id]').forEach(t => {
    const pl = pls().find(p => p.id === t.dataset.id), sp = t.querySelector('span'); if (!pl || !sp) return;
    const s = state(pl), on = !!s.rec && s.total > 0 && s.n === s.total, cur = sp.querySelector('.amp-offb');
    if (on && !cur) sp.insertAdjacentHTML('beforeend', `<i class="amp-offb" title="${esc(tr('已可離線播放'))}" aria-label="${esc(tr('已可離線播放'))}">${IC.badge}</i>`);
    else if (!on && cur) cur.remove();
  });
}
export function repaint() {
  clearTimeout(rpT); rpT = 0;
  const side = document.querySelector('.amp-full .amp-side'); if (!side) return;
  const slot = side.querySelector('.amp-off[data-pl]');
  if (slot) { const pl = pls().find(p => p.id === slot.dataset.pl); if (pl) slot.innerHTML = html(pl); }
  deco(side);
}
function tickRepaint() { if (!rpT) rpT = setTimeout(repaint, 250); }
function onClick(e) {
  const b = e.target && e.target.closest && e.target.closest('[data-off]'); if (!b) return;
  const slot = b.closest('.amp-off[data-pl]'); if (!slot) return;
  e.stopPropagation();
  const id = slot.dataset.pl, act = b.dataset.off;
  if (act === 'dl') start(id, false);
  else if (act === 'force') start(id, true);
  else if (act === 'nope') { pend.delete(id); repaint(); }
  else if (act === 'cancel') { const j = jobs.get(id); if (j) { j.cancel = true; stop(j); } }
  else if (act === 'rm') {
    const pl = pls().find(p => p.id === id), s = pl && state(pl);
    if (!confirm(f2('移除「{0}」的下載？（{1} MB）', pl ? pl.name : '', mb(s ? s.bytes : 0)))) return;
    remove(id);
  }
}
