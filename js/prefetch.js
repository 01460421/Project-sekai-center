/* ---------- 歌曲預抓：js/amp.js 掛上播放器時載入 ----------
   目標：換下一首（自然播完、按下一首、電台補歌）時幾乎不用等緩衝，iPhone／iPad 也有效。
   · 預抓：目前這首開始出聲 1.5 秒後，把佇列接下來的 2 首（省流量模式、2g／3g 只抓 1 首）整首抓進 Cache Storage（sekai-audio-v1），
     一次抓一首（先抓最可能播到的下一首，不跟目前這首搶頻寬）。鍵跟音檔站無關：https://sekai-audio/music/long/<abn>/<abn>.mp3，
     sekai.best 與鏡像 storage.pjsk.moe、日服與台服目錄共用。最多留 6 首，最久沒用到的先刪（目前這首與預抓目標不刪）。
     佇列一變（換歌、洗牌、加歌、刪歌、電台補歌、切原版／世界版）就重算目標，不再需要的請求直接中止（AbortController）。
   · sw.js 只在「確定快取裡有」時接手這兩個音檔站的 music/long/*.mp3（依 Range 回 206），其他一律不碰、照原本走網路。
     SW 閒置會被系統收掉、記憶體裡的清單跟著消失，所以每次建 audio 前先把快取清單 postMessage 過去（訊息會比音檔請求先到）。
   · 電腦、Android（不是 iOS）：按下一首／自然播完時，引擎預載好的下一首（_nextA）正好是要播的那首就直接沿用，不丟掉重建。
     _nextA 那首還沒進快取時先只載 metadata，等預抓完成再改回 auto 重載（改從快取拿），同一首不會抓兩次。
   · iPhone／iPad：播放方式完全不動（每首新建、背景時 bgReuse 沿用元素），只是新建的 audio 會直接從快取拿資料。
   · 安全閥：localStorage 'sekai-pf' = '0' 時整個停用（刪掉快取、通知 SW 清空清單、不沿用 _nextA），行為跟以前一樣。
     從快取播的歌出錯就把那首從快取刪掉（引擎重試時改走網路）；同一台瀏覽器累積 3 次就自動關掉預抓。
     沒有 SW 接管（第一次開站、不支援）就不抓：快取用不到，抓了只是浪費流量。
   · 跟其他包裝共存：amp.js 的 bgReuse（_playAbnDirect、_newAudio，只管 iOS 背景）、viz.js 的 crossOrigin（_newAudio）、radio.js（_preloadNext）
     都是「包一層、呼叫原本的」；這裡也一樣，誰先誰後都行。只有沿用 _nextA 時不往內呼叫 _newAudio（元素是預載時建的，crossOrigin 當時已經設好）。 */

const CN = 'sekai-audio-v1', KEY = 'https://sekai-audio/', MAX = 6, LRU = 'sekai-pf-lru', ERR = 'sekai-pf-err';
const RE = /^https:\/\/(?:storage\.(?:sekai\.best|pjsk\.moe)\/[^/?#]+|[^/?#]+\/audio)\/(music\/long\/([^/?#]+)\/\2\.mp3)(?:[?#]|$)/;
let A = null, timer = 0, gen = 0, pre = false, take = null, known = [], hooked = false;
const jobs = new Map(), bad = new Map();   // 鍵 → { ctl, p }；抓不到的鍵 → 時間（10 分鐘內不再試）
const st = { done: 0, fail: 0, reuse: 0, abort: 0 };

const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; };
const off = () => ls('sekai-pf') === '0';
const ctlr = () => { try { return navigator.serviceWorker && navigator.serviceWorker.controller; } catch (e) { return null; } };
const ios = () => { try { return !!(A._one && A._one()); } catch (e) { return true; } };
const keyOf = abn => abn && !/^ost:/.test(abn) ? 'music/long/' + abn + '/' + abn + '.mp3' : '';
const urlKey = u => { const m = RE.exec(u || ''); return m ? m[1] : ''; };
const lim = () => { try { const c = navigator.connection; return c && (c.saveData || /2g|3g/.test(c.effectiveType || '')) ? 1 : 2; } catch (e) { return 2; } };
const post = keys => { const c = ctlr(); if (c) { try { c.postMessage({ sekaiPf: keys }); } catch (e) {} } };
const lru = () => { try { return JSON.parse(ls(LRU) || '{}') || {}; } catch (e) { return {}; } };
const touch = k => { const m = lru(); m[k] = Date.now(); ls(LRU, JSON.stringify(m)); };

export function init(app) {
  if (A || !app || typeof app._newAudio !== 'function') return;
  A = app;
  if (!('caches' in self)) return;
  if (off()) { disable(); return; }
  if (ctlr()) hook();
  else { try { navigator.serviceWorker.addEventListener('controllerchange', () => { if (!off()) hook(); }, { once: true }); } catch (e) {} }
}
/* 測試與除錯用 */
export function stats() { return Object.assign({ on: hooked && !off(), known: known.slice(), jobs: [...jobs.keys()], targets: A ? targets().map(t => t.k) : [] }, st); }

function disable() {
  if (A) wake('', false);
  for (const j of jobs.values()) { try { j.ctl.abort(); } catch (e) {} }
  jobs.clear(); gen++; known = [];
  post([]);
  try { caches.delete(CN).catch(() => {}); } catch (e) {}
}

function hook() {
  if (hooked) return; hooked = true;
  /* 引擎每換一首、佇列有變（加歌、刪歌、洗牌、循環模式）都會呼叫 _preloadNext；電台也包了它（先補歌再交回來） */
  const pn = A._preloadNext.bind(A);
  A._preloadNext = function (...x) { pre = true; try { return pn(...x); } finally { pre = false; kick(); } };
  const bq = A._bumpQ.bind(A);
  A._bumpQ = function (...x) { const r = bq(...x); kick(); return r; };
  /* 沿用預載好的下一首（不是 iOS）：引擎的 _playAbnDirect 會先 _killAudio（把 _nextA 清掉）再 _newAudio；
     這裡先把 _nextA 拿走，等引擎要 new 的時候交給它。沒用上（引擎提早 return）就照原本丟掉 */
  const pd = A._playAbnDirect.bind(A);
  A._playAbnDirect = function (abn, ...x) {
    const n = A._nextA;
    if (!off() && n && !ios() && n._abn === abn && n._song && n._song === A._cur && !n.error && n.paused && n.src) { A._nextA = null; take = n; }
    try { return pd(abn, ...x); } finally { if (take) { const t = take; take = null; try { A._disposeAudio(t); } catch (e) {} } }
  };
  const mk = A._newAudio.bind(A);
  A._newAudio = function (abn) {
    if (known.length) post(known);   // 叫醒 SW、補上清單（SW 剛被收掉時記憶體裡是空的）
    if (take && take._abn === abn) { const a = take; take = null; reuse(a); return a; }
    const a = mk(abn), k = keyOf(abn);
    guard(a);
    /* 預載下一首（_preloadNext 裡）而那首還沒進快取：先只載 metadata，預抓完成再重載（從快取拿），不要同一首抓兩次 */
    if (pre && k && !ios() && !off() && !known.includes(k)) { try { a.preload = 'metadata'; } catch (e) {} a._pfWait = k; setTimeout(() => wake(k, false, a), 30000); }   // 保險：30 秒還沒抓好就照原本從網路載
    return a;
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
  refresh().then(kick);
}
/* 沿用的元素：起播秒照目前的完整／試聽設定校正（預載之後可能切過）；只載了 metadata 的改回 auto */
function reuse(a) {
  st.reuse++;
  try {
    if (a.preload !== 'auto') a.preload = 'auto';
    const c = A._AC || {}, d = a.duration;
    if (a.readyState >= 1 && d) {
      const s = (!A.state.plFull && !a._full && d > c.start + c.fin + c.fout + 2) ? c.start : 0;
      if (s !== a._st) { a._st = s; a.currentTime = s; }
    }
  } catch (e) {}
}
/* 從快取播的歌出錯（解碼失敗、檔案壞掉）：先通知 SW 不要再接手這首，再從快取刪掉；引擎重試時就改走網路 */
function guard(a) {
  if (!a || a.__pfG) return; a.__pfG = 1;
  a.addEventListener('error', () => {
    const e = a.error, k = urlKey(a.currentSrc || a.src);
    if (!e || e.code === 1 || !k || !known.includes(k)) return;
    known = known.filter(x => x !== k); post(known); bad.set(k, Date.now());
    caches.open(CN).then(c => c.delete(KEY + k)).catch(() => {});
    const n = (+ls(ERR) || 0) + 1; ls(ERR, String(n));
    try { A.teleErr && A.teleErr('audio-pf-err ' + (A._os && A._os() || 'pc') + ' e' + e.code + ' n' + n); } catch (er) {}   // 統計用代碼，不翻譯
    if (n >= 3) { ls('sekai-pf', '0'); disable(); }
  });
}

/* 預抓目標：照引擎 _nextIdx 的規則往後數（單曲循環不抓、不循環播到底就停），原聲帶（ost:）不抓 */
function targets() {
  const q = A._queue, out = [];
  if (!q || q.length < 2 || A.state.plRepeat === 'one') return out;
  const n = lim(); let i = A._qIdx;
  for (let s = 1; s < q.length && out.length < n; s++) {
    i++; if (i >= q.length) { if (A.state.plRepeat === 'off') break; i = 0; }
    if (i === A._qIdx) break;
    let abn = ''; try { abn = A.songAbn(q[i]); } catch (e) {}
    const k = keyOf(abn);
    if (k && !out.some(o => o.k === k)) out.push({ k, cands: A._audioCands('https://storage.sekai.best/sekai-jp-assets/' + k) });
  }
  return out;
}
function kick() { clearTimeout(timer); timer = setTimeout(run, 400); }
function run() {
  if (!A || !hooked) return;
  if (off()) { disable(); return; }
  const want = targets(), ks = want.map(w => w.k);
  for (const [k, j] of jobs) if (!ks.includes(k)) { try { j.ctl.abort(); } catch (e) {} jobs.delete(k); st.abort++; }
  if (!want.length || document.hidden || !ks.includes(A._nextA && A._nextA._pfWait)) wake('', false);   // 這次不會替預載的下一首抓：改回照原本從網路載
  if (!want.length || document.hidden) return;   // 背景分頁不抓新的（已經在抓的讓它抓完）
  const a = A._audio;
  if (!a || !A.state.playAbn || !a._live) { timer = setTimeout(run, 3000); return; }   // 還沒開始出聲（或暫停中）：等一下再看
  const wait = (a._liveAt || 0) + 1500 - Date.now();
  if (wait > 0) { timer = setTimeout(run, wait + 50); return; }   // 讓目前這首先緩衝一下
  seq(want, a._abn).catch(() => {});
}
async function seq(want, curAbn) {
  const g = ++gen, c = await caches.open(CN);
  for (const w of want) {
    if (g !== gen) return;
    if (known.includes(w.k) && await c.match(KEY + w.k)) { touch(w.k); wake(w.k, true); continue; }
    if (Date.now() - (bad.get(w.k) || 0) < 600000) { wake(w.k, false); continue; }
    let j = jobs.get(w.k);
    if (!j) {
      const ctl = new AbortController();
      j = { ctl }; jobs.set(w.k, j);
      j.p = grab(c, w, ctl.signal).catch(() => false).then(ok => {
        if (jobs.get(w.k) === j) jobs.delete(w.k);
        if (ok) { st.done++; touch(w.k); } else if (!ctl.signal.aborted) { st.fail++; bad.set(w.k, Date.now()); }
        return ok;
      });
    }
    const ok = await j.p;
    if (ok) await refresh();
    wake(w.k, ok);
  }
  if (g === gen) await prune(c, want.map(w => w.k).concat(keyOf(curAbn), keyOf(A._audio && A._audio._abn)));
}
/* 照引擎的候選順序（iOS／sekai.best 掛了先走鏡像）逐一試，拿到完整的 mp3 才存 */
async function grab(c, w, signal) {
  for (const u of w.cands) {
    if (signal.aborted) return false;
    /* 以前沒有逾時：某個來源連上了卻不回資料時，這首的預抓永遠不結束，排在後面的也跟著不抓（一次只抓一首）。
       20 秒沒有回應、或整首 3 分鐘還沒下完，就放棄這個來源換下一個 */
    const tc = new AbortController(), ab = () => { try { tc.abort(); } catch (e) {} };
    signal.addEventListener('abort', ab, { once: true });
    let r, b, tm = setTimeout(ab, 20000);
    try {
      r = await fetch(u, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: tc.signal });
      clearTimeout(tm);
      if (r.status !== 200 || /text|xml|html|json/.test(r.headers.get('content-type') || '')) { ab(); continue; }
      tm = setTimeout(ab, 180000);
      b = await r.blob();
    } catch (e) { if (signal.aborted) return false; continue; }
    finally { clearTimeout(tm); signal.removeEventListener('abort', ab); }
    if (b.size < 65536) continue;
    const h = new Uint8Array(await b.slice(0, 3).arrayBuffer());
    if (!((h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33) || (h[0] === 0xff && (h[1] & 0xe0) === 0xe0))) continue;   // ID3 或 MPEG 同步字
    if (signal.aborted || off()) return false;
    await c.put(KEY + w.k, new Response(b, { headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(b.size) } }));
    return true;
  }
  return false;
}
/* 預載的下一首在等快取：抓好了改回 auto、重載（這次從快取拿）；沒抓到也改回 auto 照原本從網路載 */
function wake(k, ok, el) {
  const a = el || A._nextA;
  if (!a || !a._pfWait || (k && a._pfWait !== k)) return;
  a._pfWait = '';
  if (a !== A._nextA || !a.paused) return;
  try { a.preload = 'auto'; a.load(); } catch (e) {}
}
async function refresh() {
  try { const c = await caches.open(CN); known = (await c.keys()).map(r => r.url.slice(KEY.length)).filter(Boolean); } catch (e) { known = []; }
  post(known);
}
/* 超過 6 首：最久沒用到的先刪（目前這首、預抓目標不刪）。先通知 SW 再刪，SW 才不會去接一首已經不在的歌 */
async function prune(c, keep) {
  const m = lru();
  const del = known.filter(k => !keep.includes(k)).sort((x, y) => (m[x] || 0) - (m[y] || 0)).slice(0, Math.max(0, known.length - MAX));
  if (!del.length) return;
  known = known.filter(k => !del.includes(k)); post(known);
  for (const k of del) { try { await c.delete(KEY + k); } catch (e) {} }
  for (const k in m) if (!known.includes(k)) delete m[k];
  ls(LRU, JSON.stringify(m));
}
