/* ---------- 歌曲預抓：js/amp.js 掛上播放器時載入 ----------
   目標：換下一首（自然播完、按下一首、電台補歌）時幾乎不用等緩衝，iPhone／iPad 也有效。
   · 預抓：目前這首「緩衝夠了」才開始（引擎的 _ahead：載完了、前方有 30 秒而且網速撐得住、或剩不到 30 秒），
     以前一出聲 1.5 秒就抓，慢速網路兩首搶頻寬，現在這首會一直斷。把佇列接下來的 2 首（省流量模式、2g／3g 只抓 1 首）整首抓進 Cache Storage（sekai-audio-v1），
     抓不完的（照剛才的網速算，剩下的時間不夠抓整首）就不抓，改由引擎預載的 audio 邊載邊播。正在播的時候切到背景、鎖定畫面也繼續抓，暫停中才不抓。
     一次抓一首（先抓最可能播到的下一首，不跟目前這首搶頻寬）。鍵跟音檔站無關：https://sekai-audio/music/long/<abn>/<abn>.mp3，
     sekai.best 與鏡像 storage.pjsk.moe、日服與台服目錄共用。最多留 6 首，最久沒用到的先刪（目前這首與預抓目標不刪）。
     佇列一變（換歌、洗牌、加歌、刪歌、電台補歌、切原版／世界版）就重算目標，不再需要的請求直接中止（AbortController）。
   · sw.js 只在「確定快取裡有」時接手這兩個音檔站的 music/long/*.mp3（依 Range 回 206），其他一律不碰、照原本走網路。
     SW 閒置會被系統收掉、記憶體裡的清單跟著消失，所以每次建 audio 前先把快取清單 postMessage 過去（訊息會比音檔請求先到）。
   · 電腦、Android（不是 iOS）：按下一首／上一首時引擎會沿用已經載好的 audio。預載的下一首（_nextA）還沒進快取時先只載 metadata，
     等預抓完成再改回 auto 重載（改從快取拿），同一首不會抓兩次；預抓停住、失敗或來不及（剩幾秒就要接歌）才中止它、改回從網路載。
   · iPhone／iPad：播放方式完全不動（每首新建、背景時 bgReuse 沿用元素），只是新建的 audio 會直接從快取拿資料。
   · 安全閥：localStorage 'sekai-pf' = '0' 時整個停用（刪掉快取、通知 SW 清空清單），行為跟以前一樣。
     從快取播的歌出錯就把那首從快取刪掉（引擎重試時改走網路）；同一台瀏覽器累積 3 次就自動關掉預抓。
     沒有 SW 接管（第一次開站、不支援）就不抓：快取用不到，抓了只是浪費流量。
   · 跟其他包裝共存：amp.js 的 bgReuse（_playAbnDirect、_newAudio，只管 iOS 背景）、viz.js 的 crossOrigin（_newAudio）、radio.js（_preloadNext）
     都是「包一層、呼叫原本的」；這裡也一樣，誰先誰後都行。 */

const CN = 'sekai-audio-v1', KEY = 'https://sekai-audio/', MAX = 6, LRU = 'sekai-pf-lru', ERR = 'sekai-pf-err';
const RE = /^https:\/\/(?:storage\.(?:sekai\.best|pjsk\.moe)\/[^/?#]+|[^/?#]+\/audio)\/(music\/long\/([^/?#]+)\/\2\.mp3)(?:[?#]|$)/;
let A = null, timer = 0, gen = 0, pre = false, known = [], hooked = false;
const jobs = new Map(), bad = new Map();   // 鍵 → { ctl, p }；抓不到的鍵 → 時間（10 分鐘內不再試）
const st = { done: 0, fail: 0, abort: 0 };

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
  A._preloadNext = function (...x) { try { return pn(...x); } finally { kick(); } };
  const bq = A._bumpQ.bind(A);
  A._bumpQ = function (...x) { const r = bq(...x); kick(); return r; };
  A._pfHas = abn => !off() && known.includes(keyOf(abn));   // 已經在快取裡：引擎不用等緩衝就能預載
  const mn = A._mkNext.bind(A);
  A._mkNext = function (...x) { pre = true; try { return mn(...x); } finally { pre = false; } };
  const mk = A._newAudio.bind(A);
  A._newAudio = function (abn) {
    if (known.length) post(known);   // 叫醒 SW、補上清單（SW 剛被收掉時記憶體裡是空的）
    const a = mk(abn), k = keyOf(abn);
    guard(a);
    /* 預載下一首（_mkNext 裡）而那首還沒進快取：先只載 metadata，預抓完成再重載（從快取拿），不要同一首抓兩次 */
    if (pre && k && !ios() && !off() && !known.includes(k) && fresh(k)) { try { a.preload = 'metadata'; } catch (e) {} a._pfWait = k; wait4(a, k, 0); }
    return a;
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
  refresh().then(kick);
}
const fresh = k => Date.now() - (bad.get(k) || 0) >= 600000;   // 10 分鐘內抓失敗過的不再試
/* 目前這首還剩幾秒 */
const left = () => { const a = A._audio, d = a && a.duration; if (!d) return 999; const c = A._AC; return (A.state.plFull || a._full ? d : Math.min(a._st + c.clip, d)) - a.currentTime; };
/* 預載的下一首在等預抓：預抓還有進度就等（以前固定 30 秒，時間到就同一首再抓一份）；
   停住、沒在抓、或照目前速度來不及，就中止預抓、改由 audio 直接從網路載（邊載邊播，只要幾秒就能出聲） */
function wait4(a, k, idle) {
  setTimeout(() => {
    if (a !== A._nextA || a._pfWait !== k) return;
    const j = jobs.get(k), t = Date.now(), l = left();
    if (!j) { if (idle > 1) wake(k, false); else wait4(a, k, idle + 1); return; }
    const eta = j.size && j.got ? (j.size - j.got) / (j.got / Math.max(.5, (t - j.at0) / 1000)) : 0;
    if (l < 12 && A.state.playAbn && (!j.got || eta > l - 4)) { try { j.ctl.abort(); } catch (e) {} jobs.delete(k); st.abort++; wake(k, false); return; }
    wait4(a, k, 0);
  }, 1500);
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
  if (!want.length || !ks.includes(A._nextA && A._nextA._pfWait)) wake('', false);   // 這次不會替預載的下一首抓：改回照原本從網路載
  if (!want.length) return;
  const a = A._audio;
  if (!a || !A.state.playAbn || !a._live) { timer = setTimeout(run, 3000); return; }   // 還沒開始出聲（或暫停中）：等一下再看
  if (!A._ahead()) { timer = setTimeout(run, 1000); return; }   // 目前這首緩衝還不夠：不要跟它搶
  seq(want, a._abn).catch(() => {});
}
async function seq(want, curAbn) {
  const g = ++gen, c = await caches.open(CN);
  for (const w of want) {
    if (g !== gen) return;
    if (known.includes(w.k) && await c.match(KEY + w.k)) { touch(w.k); wake(w.k, true); continue; }
    if (!fresh(w.k)) { wake(w.k, false); continue; }
    let j = jobs.get(w.k);
    const a = A._audio, r = A._bw && A._bw.k === (a && a._tok) && A._bw.r;
    if (!j && w === want[0] && r && a.duration / r > left() - 3) { wake(w.k, false); return; }   // 照剛才的網速，接歌前抓不完整首：讓 audio 邊載邊播，不要抓一半丟掉
    if (!j && w !== want[0] && !A._ahead()) { kick(); return; }
    if (!j) {
      const ctl = new AbortController();
      j = { ctl, at0: Date.now(), got: 0, size: 0 }; jobs.set(w.k, j);
      j.p = grab(c, w, ctl.signal, j).catch(() => false).then(ok => {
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
async function grab(c, w, signal, job) {
  for (const u of w.cands) {
    if (signal.aborted) return false;
    /* 6 秒沒有回應、或下載到一半 12 秒沒有新資料，就放棄這個來源換下一個（不然排在後面的也跟著不抓） */
    const tc = new AbortController(), ab = () => { try { tc.abort(); } catch (e) {} };
    signal.addEventListener('abort', ab, { once: true });
    let r, b, tm = setTimeout(ab, 6000);
    try {
      r = await fetch(u, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: tc.signal });
      clearTimeout(tm);
      if (r.status !== 200 || /text|xml|html|json/.test(r.headers.get('content-type') || '')) { ab(); continue; }
      job.at0 = Date.now(); job.got = 0; job.size = +r.headers.get('content-length') || 0;
      const rd = r.body && r.body.getReader && r.body.getReader();
      if (rd) {
        const ps = [];
        for (;;) { clearTimeout(tm); tm = setTimeout(ab, 12000); const x = await rd.read(); if (x.done) break; ps.push(x.value); job.got += x.value.length; }
        b = new Blob(ps); if (job.size && b.size < job.size) continue;   // 傳到一半斷掉的不存
      } else { tm = setTimeout(ab, 180000); b = await r.blob(); }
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
