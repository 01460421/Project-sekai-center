/* ---------- 全模擬譜面預覽「遊玩模式」的診斷記錄（設定「錄製診斷記錄」打開才載：js/csplay.js 的 enter） ----------
   給回報「打了沒判到、被吃掉」用：遊玩中把每個原始輸入事件、觸點換算到哪一軌（或不收的原因）、每一顆的判定、
   畫布位置與 visualViewport 的變化、每一格的間隔（直方圖＋長格清單）、時鐘取樣記在記憶體裡，結算畫面與暫停選單可以下載成 JSON 或複製摘要。
   只記裝置與瀏覽器資訊（User-Agent、螢幕尺寸）與這一局的設定，不記帳號或任何個人資料。不改判定：csplay.js 只在既有的流程裡「讀」並交過來。
   ・原始事件存在固定大小的 Float32Array 環形緩衝（RAW 筆 × RC 欄，約 4 MB）：熱路徑上不配置物件；時間存「距記錄開始的毫秒」。
   ・其他（觸點換算結果、判定、版面變化、時鐘取樣、長格）筆數少，用一般陣列並各自設上限。
   檔案格式見 build() 的 cols：每張表一個欄名陣列，資料是同順序的數字陣列。tools 的分析：scratchpad 的 diag_analyze.py（不在 repo 裡）。 */
const RAW = 80000, RC = 13;   // 原始事件：80000 筆 × 13 欄 × 4 bytes ≈ 4.2 MB
const RCOL = ['type', 'tMs', 'evMs', 'clk', 'id', 'x', 'y', 'rx', 'ry', 'force', 'ptype', 'ncoal', 'ntouch'];
const TYPES = ['', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'];
const TY = {}; for (let i = 1; i < TYPES.length; i++) TY[TYPES[i]] = i;
const PT = { touch: 1, pen: 2, mouse: 3 };   // ptype：0＝touch 事件的手指、1／2／3＝pointer 事件的 pointerType（touch 事件的 Apple Pencil：touchType 'stylus' → 2）
const CAP = { res: 30000, jd: 30000, view: 600, clk: 3000, long: 3000, runs: 50 };
const r1 = v => v == null || !isFinite(v) ? null : Math.round(v * 10) / 10, r3 = v => v == null || !isFinite(v) ? null : Math.round(v * 1000) / 1000;
const rr = row => row.map((v, i) => typeof v !== 'number' ? v : i === 1 ? r1(v) : r3(v));   // 匯出時才捨入（記錄時不多做事）
const pid = id => typeof id === 'number' ? id : String(id);
export function createDiag(E, o) {
  const st = E.st, S = () => E.S, WK = {}; for (const k in o.WHY) WK[o.WHY[k]] = k;
  const T0 = performance.now(), created = new Date().toISOString();
  const raw = new Float32Array(RAW * RC); let rn = 0;
  const res = [], jd = [], view = [], clk = [], long = [], runs = [], downs = [];
  const fh = new Uint32Array(201); let lastPn = 0, fsum = 0, fcnt = 0, nextS = 0, lastV = '', pmSkip = 0, drop = { res: 0, jd: 0, view: 0, clk: 0, long: 0 };
  const rel = t => t - T0;
  const now = () => performance.now();
  const clkOf = ets => E.timeAt(ets);
  const put = (a, k, row) => { if (a.length >= CAP[k]) { a.shift(); drop[k]++; } a.push(row); };
  function rec(ty, ets, cl, id, x, y, rx, ry, f, pt, nc, nt) {
    const b = (rn % RAW) * RC; rn++;
    raw[b] = ty; raw[b + 1] = now() - T0; raw[b + 2] = ets - T0; raw[b + 3] = cl; raw[b + 4] = id; raw[b + 5] = x; raw[b + 6] = y;
    raw[b + 7] = rx; raw[b + 8] = ry; raw[b + 9] = f; raw[b + 10] = pt; raw[b + 11] = nc; raw[b + 12] = nt;
  }
  /* 原始事件（handler 一開頭叫）：touch 事件每個 changedTouches 一筆；pointer 事件一筆（ncoal＝getCoalescedEvents 的筆數）。
     觸控螢幕走 Touch Events 時，pointerType 為 touch 的 pointermove 是重複的同一批資料：只計數不記（down／up／cancel 照記，可以對照） */
  function input(e, dupMove) {
    const ty = TY[e.type]; if (!ty) return;
    const ets = E.evTime(e), cl = clkOf(ets);
    if (ty <= 4) {
      const L = e.changedTouches, nt = e.touches ? e.touches.length : 0;
      for (let i = 0; i < L.length; i++) { const c = L[i]; rec(ty, ets, cl, c.identifier, c.clientX, c.clientY, c.radiusX || 0, c.radiusY || 0, c.force || 0, c.touchType === 'stylus' ? 2 : 0, 0, nt); }
      if (ty === 1) viewCheck('down');
      return;
    }
    if (ty === 6 && dupMove) { pmSkip++; return; }
    let nc = 0; if (ty === 6 && e.getCoalescedEvents) { try { nc = e.getCoalescedEvents().length; } catch (er) {} }
    rec(ty, ets, cl, e.pointerId, e.clientX, e.clientY, (e.width || 0) / 2, (e.height || 0) / 2, e.pressure || 0, PT[e.pointerType] || 0, nc, 0);
    if (ty === 5) viewCheck('down');
  }
  /* 觸點換算：down() 的 where() 結果（u、畫布座標；不收時的原因） */
  function map(id, w, x, y, ets, rad) {
    const cl = clkOf(ets), row = ['map', rel(now()), cl, pid(id), x, y, w ? (w.no ? null : w.u) : null, w ? w.cx : null, w ? w.cy : null, w ? (w.no ? WK[w.no] || w.no : '') : 'nolayout', rad || 0];
    put(res, 'res', row);
    if (w && !w.no) { downs.push({ t: cl, id: pid(id), u: w.u, r: '', ate: null }); if (downs.length > 96) downs.shift(); }
  }
  /* press() 的結果：hit（吃到）／arm（Flick 先記著）／pre（太早、等它進窗）／漏判原因（band、edge、none、early、late、noflick、dir） */
  function press(p, r, it, t) {
    const why = WK[r] || r;
    put(res, 'res', ['press', rel(now()), t, pid(p.id), p.x, p.y, p.u, p.cx, p.cy, why, it ? it.t : null]);
    for (let i = downs.length - 1; i >= 0; i--) if (downs[i].id === pid(p.id)) { downs[i].r = why; if (it) downs[i].ate = r3(it.t) + '|' + it.u; break; }
  }
  let nIdx = null;
  const noteIdx = n => { if (!n) return -1; if (!nIdx) { nIdx = new Map(); const N = E.D ? E.D.notes : []; for (let i = 0; i < N.length; i++) nIdx.set(N[i], i); } const v = nIdx.get(n); return v == null ? -1 : v; };
  /* 每一顆的判定。Miss 另外附上當時附近的觸點（±0.4 秒、3 軌內，最多 4 個）：觸點 id、時間差 ms、離音符幾軌、u、那一下的結果 */
  function judge(it, g, dtMs, by) {
    const R = S().rate || 1, nw = E.timeAt(now());
    let cand = null;
    if (g === 'miss' && it.u != null && it.m !== 'tick') {
      const lo = it.u, hi = it.u + (it.w || 0), c = [];
      for (const d of downs) { const dt = (d.t - it.t) / R * 1000, ld = Math.max(0, lo - d.u, d.u - hi); if (Math.abs(dt) <= 400 && ld <= 3) c.push([d.id, r1(dt), r3(ld), r3(d.u), d.r, d.ate]); }
      c.sort((a, b) => a[2] - b[2] || Math.abs(a[1]) - Math.abs(b[1])); cand = c.slice(0, 4);
    }
    put(jd, 'jd', [rel(now()), r3(nw), noteIdx(it.n), it.k + (it.c ? 'C' : '') + (it.end ? 'E' : '') + (it.start ? 'S' : ''), it.m, it.u != null ? it.u : null, it.w != null ? it.w : null, r3(it.t), dtMs == null ? null : r1(dtMs), g, by ? pid(by.id) : null, by && by.u != null ? r3(by.u) : null, cand]);
  }
  /* 畫布位置、visualViewport、DPR、視窗大小、全螢幕、方向：變了才記一筆（按下時、每 0.5 秒檢查） */
  function viewCheck(why) {
    const r = E.rect(), vv = window.visualViewport, fr = E.cv.getBoundingClientRect();   // rect＝判定用的快取位置、live＝現在實際量到的（兩者不同＝快取過期）
    const fs = !!(document.fullscreenElement || document.webkitFullscreenElement), ori = (screen.orientation && screen.orientation.type) || (typeof window.orientation === 'number' ? 'deg' + window.orientation : '');
    const row = [r1(r.left), r1(r.top), r1(r.width), r1(r.height), r1(fr.left), r1(fr.top), r1(fr.width), r1(fr.height), vv ? r3(vv.scale) : null, vv ? r1(vv.offsetLeft) : null, vv ? r1(vv.offsetTop) : null, vv ? r1(vv.width) : null, vv ? r1(vv.height) : null,
      window.devicePixelRatio || 1, innerWidth, innerHeight, fs ? 1 : 0, ori, E.W(), E.H(), E.dpr()];
    const k = row.join(','); if (k === lastV) return; lastV = k;
    put(view, 'view', [rel(now()), r3(st.now), why].concat(row));
  }
  /* 時鐘取樣：譜面時鐘 vs 音訊位置（WebAudio：AudioContext.currentTime 換算；<audio>：currentTime）。drift＝譜面時鐘 − 音訊位置（ms） */
  function clockSample() {
    const P = now(), c = E.timeAt(P), offS = S().offset / 1000 * (S().rate || 1), ac = st.ac;
    let src = 'chart', aud = null;
    if (st.ws && ac) { src = 'webaudio'; aud = st.ws.off + (ac.currentTime - st.ws.when) - (st.filler || 0) - offS; }
    else if (E.audioMode()) { src = 'audio'; aud = st.audio.currentTime - (st.filler || 0) - offS; }
    put(clk, 'clk', [rel(P), src, r3(c), aud == null ? null : r3(aud), aud == null ? null : r1((c - aud) * 1000), st.k == null ? null : r3(st.k), ac ? r3(ac.currentTime) : null, ac ? r3((ac.outputLatency || 0) * 1000) : null, ac ? r3((ac.baseLatency || 0) * 1000) : null, E.outLat ? r1(E.outLat() * 1000) : null, st.playing ? 1 : 0]);
  }
  /* 每一格（遊玩層的 draw）：間隔直方圖（1ms 一格，到 200ms）、超過 34ms 的長格；每 0.5 秒取一次時鐘與版面 */
  function frame(pn) {
    if (lastPn && st.playing) { const d = pn - lastPn; fh[d < 0 ? 0 : d > 200 ? 200 : Math.round(d)]++; if (d < 34) { fsum += d; fcnt++; } if (d > 34) put(long, 'long', [rel(pn), r1(d), r3(st.now)]); }
    lastPn = st.playing ? pn : 0;
    if (pn >= nextS) { nextS = pn + 500; if (st.playing) clockSample(); viewCheck('tick'); }
  }
  /* 每次開始（含重來）：清掉這一局以前的記錄，檔案只對應最後一局 */
  function run(from, to) {
    rn = 0; res.length = jd.length = view.length = clk.length = long.length = downs.length = 0; fh.fill(0); lastPn = fsum = fcnt = 0; nextS = 0; lastV = ''; pmSkip = 0; nIdx = null;
    for (const k in drop) drop[k] = 0;
    put(runs, 'runs', [rel(now()), r3(from), to === Infinity ? null : r3(to), new Date().toISOString()]);
    viewCheck('start');
  }
  /* ---------- 匯出 ---------- */
  function frameStats() {
    let n = 0, med = 0, acc = 0; for (let i = 0; i <= 200; i++) n += fh[i];
    for (let i = 0; i <= 200; i++) { acc += fh[i]; if (acc >= n / 2) { med = i; break; } }
    const hist = {}; for (let i = 0; i <= 200; i++) if (fh[i]) hist[i] = fh[i];
    const B = [[0, 6], [6, 10], [10, 14], [14, 20], [20, 25], [25, 34], [34, 50], [50, 100], [100, 201]], buck = B.map(([a, b]) => { let s = 0; for (let i = a; i < b; i++) s += fh[i]; return [a + '-' + (b > 200 ? 'inf' : b), s]; });
    const mean = fcnt ? fsum / fcnt : 0;   // 不含長格的平均間隔：120Hz＝8.3ms、60Hz＝16.7ms
    return { n, medianMs: med, meanMs: r3(mean), hz: mean ? Math.round(1000 / mean) : null, promotion: mean ? mean < 11 : null, buckets: buck, hist1ms: hist };
  }
  function meta() {
    const n = navigator, sc = screen, ac = st.ac, s = JSON.parse(JSON.stringify(S()));
    delete s.col;
    return { ua: n.userAgent, platform: n.platform || '', lang: n.language || '', maxTouchPoints: n.maxTouchPoints || 0, cores: n.hardwareConcurrency || null, mem: n.deviceMemory || null,
      screen: [sc.width, sc.height], avail: [sc.availWidth, sc.availHeight], dpr: window.devicePixelRatio || 1, standalone: !!(n.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches)),
      touchEvents: typeof TouchEvent !== 'undefined', pointerEvents: typeof PointerEvent !== 'undefined', coalesced: typeof PointerEvent !== 'undefined' && !!PointerEvent.prototype.getCoalescedEvents,
      chart: { song: st.song ? st.song.id : null, diff: st.diff || null, level: st.level || null, title: st.title || '', custom: !!st.custom, notes: E.D ? E.D.notes.length : 0, filler: st.filler || 0 },
      audio: { clock: st.ws ? 'webaudio' : E.audioMode() ? 'audio' : 'chart', ctxRate: ac ? ac.sampleRate : null, baseLatMs: ac ? r3((ac.baseLatency || 0) * 1000) : null, outLatMs: ac ? r3((ac.outputLatency || 0) * 1000) : null, wa: st.wa ? (st.wa.buf === undefined ? 'loading' : st.wa.buf ? 'ok' : 'fail') : 'none' },
      settings: s };
  }
  function build() {
    const out = [], n0 = Math.max(0, rn - RAW);
    for (let i = n0; i < rn; i++) {
      const b = (i % RAW) * RC, row = new Array(RC);
      row[0] = TYPES[raw[b]] || raw[b]; for (let k = 1; k < 4; k++) row[k] = k === 3 ? r3(raw[b + k]) : r1(raw[b + k]);
      for (let k = 4; k < RC; k++) row[k] = k === 9 ? r3(raw[b + k]) : r1(raw[b + k]);
      out.push(row);
    }
    return { kind: 'sekai-chartsim-diag', v: 1, created, exported: new Date().toISOString(), t0: 'tMs/evMs are ms since recorder start; clk is chart time (s)', meta: meta(),
      cols: { raw: RCOL, res: ['kind', 'tMs', 'clk', 'id', 'x', 'y', 'u', 'cx', 'cy', 'result', 'noteT'], jd: ['tMs', 'clkNow', 'note', 'k', 'mode', 'u', 'w', 'noteT', 'dtMs', 'grade', 'by', 'byU', 'nearTouches[id,dtMs,laneDist,u,result,ate]'],
        view: ['tMs', 'clk', 'why', 'rectL', 'rectT', 'rectW', 'rectH', 'liveL', 'liveT', 'liveW', 'liveH', 'vvScale', 'vvOffL', 'vvOffT', 'vvW', 'vvH', 'dpr', 'innerW', 'innerH', 'fullscreen', 'orient', 'canvasW', 'canvasH', 'canvasDpr'],
        clk: ['tMs', 'src', 'chartClk', 'audioPos', 'driftMs', 'k', 'acTime', 'outLatMs', 'baseLatMs', 'estLatMs', 'playing'], long: ['tMs', 'deltaMs', 'clk'], runs: ['tMs', 'from', 'to', 'at'] },
      raw: out, rawTotal: rn, rawDropped: n0, pointerMoveDupSkipped: pmSkip, res: res.map(rr), jd: jd.map(x => (x[0] = r1(x[0]), x)), view: view.map(x => (x[0] = r1(x[0]), x)), clk: clk.map(x => (x[0] = r1(x[0]), x)), frames: Object.assign(frameStats(), { long: long.map(x => (x[0] = r1(x[0]), x)) }), runs, dropped: drop };
  }
  /* 摘要（英文，給開發者看；複製貼到回報裡） */
  function summary() {
    const d = build(), m = d.meta, s = m.settings, F = d.frames, g = { perfect: 0, great: 0, good: 0, bad: 0, miss: 0 }, why = {}, el = [[], []];
    let nearLong = 0;
    for (const j of d.jd) {
      g[j[9]] = (g[j[9]] || 0) + 1;
      if (j[8] != null && j[9] !== 'miss' && j[9] !== 'perfect') el[j[8] < 0 ? 0 : 1].push(j[8]);
      if (j[9] === 'miss' && j[4] !== 'tick') {
        const c = j[12] || [], r = !c.length ? 'noTouchNear' : c[0][5] && c[0][5] !== j[7] + '|' + j[5] ? 'touchAteOther' : c[0][4] ? 'touch:' + c[0][4] : 'touchNoResult';
        why[r] = (why[r] || 0) + 1;
        for (const L of F.long) if (Math.abs(L[0] - j[0]) < 500) { nearLong++; break; }
      }
    }
    const mean = a => a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-';
    let downs = 0, pen = 0; for (const r of d.res) if (r[0] === 'map') downs++;
    for (const r of d.raw) if (r[10] === 2 && r[0] === 'pointerdown') pen++;
    const rej = {}; for (const r of d.res) if (r[0] === 'map' && r[9]) rej[r[9]] = (rej[r[9]] || 0) + 1;
    const lv = d.view[d.view.length - 1];
    return ['Sekai chartsim diag v1 (' + d.exported + ')',
      'Device: ' + m.ua,
      'Screen ' + m.screen.join('x') + ' @' + m.dpr + 'x, touchPoints ' + m.maxTouchPoints + (lv ? ', canvas ' + lv[5] + 'x' + lv[6] + ' at ' + lv[3] + ',' + lv[4] + ', vv ' + lv[14] + 'x' + lv[15] + ' scale ' + lv[11] + ', fullscreen ' + lv[19] : ''),
      'rAF: mean ' + F.meanMs + ' ms (~' + F.hz + ' Hz' + (F.promotion ? ', ProMotion 120Hz' : ', 60Hz-class') + '), frames ' + F.n + ', long(>34ms) ' + F.long.length + (F.long.length ? ' max ' + Math.max.apply(null, F.long.map(x => x[1])) + ' ms' : ''),
      'Chart: ' + (m.chart.song != null ? m.chart.song : 'custom') + ' ' + (m.chart.diff || '') + ', clock ' + m.audio.clock + ', outLat ' + m.audio.outLatMs + ' ms',
      'Settings: judge ' + s.judgeLv + (s.judgeAsym ? '+asym' : '') + ', offset ' + s.offset + ' ms, visOff ' + s.visOff + ', rate ' + s.rate + ', touchMap ' + s.touchMap + ', playW ' + s.playW + ', touchW ' + s.touchW + ', touchH ' + s.touchH + ', laneTol ' + s.laneTol,
      'Inputs: downs ' + downs + (pen ? ' (pen ' + pen + ')' : '') + ', raw events ' + d.rawTotal + (d.rawDropped ? ' (oldest ' + d.rawDropped + ' dropped)' : '') + ', rejected at touch-down ' + JSON.stringify(rej),
      'Judged: P ' + g.perfect + ' / Gr ' + g.great + ' / Go ' + g.good + ' / B ' + g.bad + ' / M ' + g.miss,
      'Misses by reason: ' + JSON.stringify(why) + (nearLong ? ', misses within 0.5s of a long frame ' + nearLong : ''),
      'Early mean ' + mean(el[0]) + ' ms (n ' + el[0].length + '), late mean ' + mean(el[1]) + ' ms (n ' + el[1].length + ')',
      'Viewport/rect changes: ' + d.view.length].join('\n');
  }
  const fname = () => { const t = new Date(), p = v => (v < 10 ? '0' : '') + v; return 'sekai-sim-diag-' + t.getFullYear() + p(t.getMonth() + 1) + p(t.getDate()) + '-' + p(t.getHours()) + p(t.getMinutes()) + p(t.getSeconds()) + '.json'; };
  const blob = () => new Blob([JSON.stringify(build())], { type: 'application/json' });
  const flash = (b, txt) => { if (!b) return; const o0 = b.dataset.o || b.textContent; b.dataset.o = o0; b.textContent = txt; setTimeout(() => { b.textContent = o0; }, 1600); };
  function download(b) {
    try {
      const u = URL.createObjectURL(blob()), a = document.createElement('a'); a.href = u; a.download = fname(); a.rel = 'noopener';
      (E.stage || document.body).appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); flash(b, '已下載');
    } catch (e) { flash(b, '下載失敗'); }
  }
  function canShare() { try { return !!(navigator.share && navigator.canShare && typeof File !== 'undefined' && navigator.canShare({ files: [new File(['{}'], 'a.json', { type: 'application/json' })] })); } catch (e) { return false; } }
  function share(b) {
    try { const f = new File([blob()], fname(), { type: 'application/json' }); navigator.share({ files: [f], title: fname() }).catch(() => {}); } catch (e) { download(b); }
  }
  function copy(b) {
    const t = summary(), ok = () => flash(b, '已複製'), fb = () => {
      try { const x = document.createElement('textarea'); x.value = t; x.setAttribute('readonly', ''); x.style.cssText = 'position:fixed;left:0;top:0;opacity:0'; (E.stage || document.body).appendChild(x); x.select(); x.setSelectionRange(0, t.length); const r = document.execCommand('copy'); x.remove(); if (r) ok(); else flash(b, '複製失敗'); } catch (e) { flash(b, '複製失敗'); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, fb); else fb();
  }
  /* 暫停選單、結算畫面上的按鈕（data-dg） */
  const B = (a, t) => '<button type="button" data-dg="' + a + '">' + t + '</button>';
  function buttons() { return B('dl', '下載診斷檔') + (canShare() ? B('sh', '分享診斷檔') : '') + B('cp', '複製摘要'); }
  function click(b) { const a = b.dataset.dg; if (a === 'dl') download(b); else if (a === 'sh') share(b); else if (a === 'cp') copy(b); }
  return { input, map, press, judge, frame, run, build, summary, buttons, click };
}
