/* ---------- 官方譜面（SUS）的讀取與譜面模型：譜面預覽產生器（js/maker.js）與全模擬譜面預覽（js/chartsim.js）共用 ----------
   以前寫在 js/maker.js 裡面；模擬預覽也要用同一套解析，才不會兩邊對音符的理解不一樣，所以拆成這支（純函式、不壓縮）。
   比 maker.js 原本的多讀兩樣東西（靜態譜面圖用不到、不影響它）：
     - 變速（hi-speed）：#TILzz: "小節'tick:倍率, …" 是一條時間線，#HISPEED zz／#MEASUREHS zz 決定接下來的音符跟哪一條走；
       每個音符記下自己的時間線（hs），sc.til 是 { 時間線: [{ tick, speed }] }（依 tick 排好）。
     - 每個音符的時間線也帶進 buildChart 的單點與長條節點（hs 欄位）。 */

/* ===================== SUS 解析（照 Ched／Sekai 的慣例） =====================
   #mmm02: 小節拍數；#BPMzz: 速度定義、#mmm08: 變速點；#mmm1x: 單點（x=軌道 hex，資料兩字一組＝種類＋寬度）；
   #mmm3xy: 長條（y=頻道；1 起點、2 終點、3 可見中繼、5 隱形中繼）；#mmm9xy: 引導線；#mmm5x: 方向（1 上、3 左、4 右＝滑鍵；2 進緩、5/6 出緩）。 */
export function parseSus(text) {
  let tpb = 480, hs = '00';
  const meta = {}, barLen = [], bpmDef = {}, bpmRaw = [], taps = [], airs = [], streams = new Map(), tilRaw = {};
  for (const ln of String(text).split(/\r?\n/)) {
    const l = ln.trim(); if (!l.startsWith('#')) continue;
    const m = l.match(/^#(\w+)\s*:\s*(.*)$/);
    if (!m) {
      const mm = l.match(/^#(\w+)\s+(.*)$/);
      if (mm) {
        const k = mm[1].toUpperCase(), v = mm[2].trim().replace(/^"|"$/g, '');
        if (k === 'REQUEST') { const r = v.match(/ticks_per_beat\s+(\d+)/); if (r) tpb = +r[1]; }
        else if (k === 'HISPEED' || k === 'MEASUREHS') hs = v.toUpperCase();
        else meta[k] = v;
      }
      continue;
    }
    const h = m[1], data = m[2].trim();
    if (/^BPM\w\w$/i.test(h)) { bpmDef[h.slice(3)] = parseFloat(data) || 0; continue; }
    if (/^TIL\w\w$/i.test(h)) { tilRaw[h.slice(3).toUpperCase()] = data.replace(/^"|"$/g, ''); continue; }
    if (!/^\d{3}/.test(h)) continue;
    const meas = +h.slice(0, 3), ch = h.slice(3);
    if (ch === '02') { barLen.push({ measure: meas, length: parseFloat(data) || 4 }); continue; }
    const ps = data.match(/.{2}/g) || []; if (!ps.length) continue;
    const put = (list, lane) => ps.forEach((v, i) => { if (v !== '00') list.push({ meas, i, n: ps.length, lane, type: parseInt(v[0], 36), width: parseInt(v[1], 36), v, hs }); });
    if (ch === '08') { ps.forEach((v, i) => { if (v !== '00') bpmRaw.push({ meas, i, n: ps.length, v }); }); continue; }
    if (ch.length === 2 && ch[0] === '1') put(taps, parseInt(ch[1], 36));
    else if (ch.length === 2 && ch[0] === '5') put(airs, parseInt(ch[1], 36));
    else if (ch.length === 3 && (ch[0] === '3' || ch[0] === '9')) { const k = ch[2] + '-' + ch[0]; if (!streams.has(k)) streams.set(k, { type: +ch[0], notes: [] }); put(streams.get(k).notes, parseInt(ch[1], 36)); }
  }
  barLen.sort((a, b) => a.measure - b.measure);
  if (!barLen.length || barLen[0].measure > 0) barLen.unshift({ measure: 0, length: 4 });
  let acc = 0;
  const bars = barLen.map((b, i, arr) => { if (i) { const p = arr[i - 1]; acc += (b.measure - p.measure) * p.length * tpb; } return { measure: b.measure, len: b.length, tpm: b.length * tpb, ticks: acc }; });
  const barOf = m => { let bar = bars[0]; for (const b of bars) if (m >= b.measure) bar = b; return bar; };
  const toTick = (m, p, q) => { const bar = barOf(m); return bar.ticks + (m - bar.measure) * bar.tpm + p * bar.tpm / q; };
  const fix = n => { n.tick = toTick(n.meas, n.i, n.n); return n; };
  taps.forEach(fix); airs.forEach(fix);
  const bpms = bpmRaw.map(fix).map(r => ({ tick: r.tick, bpm: bpmDef[r.v] || 0 })).filter(b => b.bpm > 0).sort((a, b) => a.tick - b.tick);
  if (!bpms.length) bpms.push({ tick: 0, bpm: parseFloat(Object.values(bpmDef)[0]) || 120 });
  const slides = [];
  for (const st of streams.values()) {
    st.notes.forEach(fix); st.notes.sort((a, b) => a.tick - b.tick);
    let cur = null;
    for (const n of st.notes) { if (!cur) { cur = { type: st.type, notes: [] }; slides.push(cur); } cur.notes.push(n); if (n.type === 2) cur = null; }
  }
  let maxTick = 0;
  taps.forEach(n => { maxTick = Math.max(maxTick, n.tick); }); airs.forEach(n => { if (n.type === 1 || n.type === 3 || n.type === 4) maxTick = Math.max(maxTick, n.tick); });   // 只有方向記號的滑鍵也是音符，譜面結尾在它身上時小節要算到
  slides.forEach(s => s.notes.forEach(n => { maxTick = Math.max(maxTick, n.tick); }));
  const measures = []; let m = 0, start = 0;
  while (start <= maxTick || measures.length < 1) { const len = barOf(m).tpm; measures.push({ m, start, len }); start += len; m++; if (m > 2000) break; }
  /* 變速時間線："小節'小節內tick:倍率"，用逗號分開；順序不一定照時間（官方檔常見），這裡排好。倍率可以是 0、負數或 10000（瞬間移動） */
  const til = {};
  for (const k in tilRaw) {
    const list = [];
    for (const part of tilRaw[k].split(',')) {
      const r = part.trim().match(/^(\d+)'(-?\d+(?:\.\d+)?)\s*:\s*(-?[\d.]+(?:e[-+]?\d+)?)$/i);
      if (r) { const bar = barOf(+r[1]); list.push({ tick: bar.ticks + (+r[1] - bar.measure) * bar.tpm + +r[2], speed: parseFloat(r[3]) }); }
    }
    list.sort((a, b) => a.tick - b.tick);
    if (list.length) til[k] = list;
  }
  return { tpb, meta, bpms, taps, airs, slides, measures, maxTick, til };
}

/* 譜面模型（照 pjsekai 引擎的 SUS→USC 規則）：單點與長條點重疊（同軌道同 tick）時單點只當修飾：2＝關鍵、5／6＝軌跡、3＝中繼改附著、7／8＝起終點不判定。
   長條每半拍一個隱藏判定點（起終點之間），可見中繼、附著中繼與起終點都算 combo，隱形中繼不算。
   引導線（9x）整條都不判定：它的可見中繼只當形狀的節點（ignore），不算 combo。
   長條終點同時有滑鍵方向與 7／8 號單點時照樣是一顆滑鍵終點（只有一張官方譜面有，照官方 Notes 數推的）。
   拿快取的 3,940 張官方譜面對過官方 Notes 數。 */
export function buildChart(sc) {
  const key = n => n.lane + '-' + Math.round(n.tick);
  const prevent = new Set();
  for (const sl of sc.slides) if (sl.type === 3) for (const n of sl.notes) if (n.type === 1 || n.type === 2 || n.type === 3 || n.type === 5) prevent.add(key(n));
  const flick = new Map(), ease = new Map();
  for (const a of sc.airs) { const k = key(a); if (a.type === 1) flick.set(k, 'up'); else if (a.type === 3) flick.set(k, 'left'); else if (a.type === 4) flick.set(k, 'right'); else if (a.type === 2) ease.set(k, 'in'); else if (a.type === 5 || a.type === 6) ease.set(k, 'out'); }
  const crit = new Set(), trace = new Set(), tickRemove = new Set(), endRemove = new Set();
  for (const t of sc.taps) { const k = key(t); if (t.type === 2) crit.add(k); else if (t.type === 5) trace.add(k); else if (t.type === 6) { trace.add(k); crit.add(k); } else if (t.type === 3) tickRemove.add(k); else if (t.type === 7) endRemove.add(k); else if (t.type === 8) { crit.add(k); endRemove.add(k); } }
  const singles = [], skills = [], seen = new Set();
  for (const t of sc.taps) {
    if (t.type === 4 && t.lane === 0) { skills.push(t.tick); continue; }
    if (t.lane <= 1 || t.lane >= 14 || !(t.type === 1 || t.type === 2 || t.type === 5 || t.type === 6)) continue;
    const k = key(t); if (prevent.has(k) || seen.has(k)) continue; seen.add(k);
    singles.push({ tick: t.tick, lane: t.lane, width: t.width, critical: t.type === 2 || t.type === 6, trace: t.type === 5 || t.type === 6, flick: flick.get(k) || null, hs: t.hs || '00' });
  }
  /* 較新的官方譜面有「只寫方向記號、底下沒有單點也沒有長條點」的滑鍵：遊戲照樣當一顆滑鍵，這裡補上（不補的話不畫、不判定、Notes 也少算）。
     是不是關鍵從 Notes 數對不出來，只有同位置有 8 號單點才當關鍵。 */
  for (const a of sc.airs) {
    if (a.lane <= 1 || a.lane >= 14 || !(a.type === 1 || a.type === 3 || a.type === 4)) continue;
    const k = key(a); if (prevent.has(k) || seen.has(k)) continue; seen.add(k);
    singles.push({ tick: a.tick, lane: a.lane, width: a.width, critical: crit.has(k), trace: false, flick: flick.get(k), hs: a.hs || '00' });
  }
  const slides = [], dedupe = new Map();
  for (const sl of sc.slides) {
    const start = sl.notes.find(n => n.type === 1 || n.type === 2); if (!start) continue;
    const active = sl.type === 3, critical = crit.has(key(start));
    const o = { active, critical, conns: [] };
    for (const n of sl.notes) {
      const k = key(n), e = ease.get(k) || 'linear', base = { tick: n.tick, lane: n.lane, width: n.width, ease: e, hs: n.hs || '00' };
      if (n.type === 1) o.conns.push(Object.assign(base, (!active || endRemove.has(k)) ? { type: 'ignore' } : { type: 'start', trace: trace.has(k), critical: critical || crit.has(k) }));
      else if (n.type === 2) o.conns.push(Object.assign(base, (!active || (endRemove.has(k) && !flick.has(k))) ? { type: 'ignore' } : { type: 'end', trace: trace.has(k), critical: critical || crit.has(k), flick: flick.get(k) || null }));
      else if (n.type === 3) { if (!active) { if (!tickRemove.has(k)) o.conns.push(Object.assign(base, { type: 'ignore' })); } else if (tickRemove.has(k)) o.conns.push({ type: 'attach', tick: n.tick, critical: critical || crit.has(k), hs: n.hs || '00' }); else o.conns.push(Object.assign(base, { type: 'tick', trace: trace.has(k), critical: critical || crit.has(k) })); }
      else if (n.type === 5) { if (!tickRemove.has(k)) o.conns.push(Object.assign(base, { type: 'ignore' })); }
    }
    o.conns.sort((a, b) => a.tick - b.tick);
    o.joints = o.conns.filter(c => c.type !== 'attach');
    if (o.joints.length < 2) continue;
    o.t0 = o.joints[0].tick; o.t1 = o.joints[o.joints.length - 1].tick;
    o.hidden = [];
    if (active) { const half = sc.tpb / 2, b0 = o.t0 / half; for (let i = Math.max(Math.ceil(b0), Math.floor(b0 + 1)); i * half < o.t1 - 1e-6; i++) o.hidden.push(i * half); }
    slides.push(o);
    if (active) { const k = key(start), d = dedupe.get(k); if (d) slides.splice(slides.indexOf(d), 1); dedupe.set(k, o); }
  }
  const judged = singles.map(s => s.tick);
  for (const o of slides) { for (const c of o.conns) if (c.type === 'start' || c.type === 'end' || c.type === 'tick' || c.type === 'attach') judged.push(c.tick); for (const h of o.hidden) judged.push(h); }
  judged.sort((a, b) => a - b);
  return { singles, slides, skills: skills.sort((a, b) => a - b), judged, total: judged.length };
}

export const comboBefore = (judged, tick) => { let lo = 0, hi = judged.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (judged[mid] < tick - 1e-6) lo = mid + 1; else hi = mid; } return lo; };

export function secondsAt(sc, tick) {
  let t = 0, prev = { tick: 0, bpm: sc.bpms[0].bpm };
  for (const b of sc.bpms) { if (b.tick >= tick) break; if (b.tick > prev.tick) t += (b.tick - prev.tick) / sc.tpb * 60 / prev.bpm; prev = { tick: Math.max(prev.tick, b.tick), bpm: b.bpm }; }
  t += Math.max(0, tick - prev.tick) / sc.tpb * 60 / prev.bpm; return t;
}

/* 長條的曲線：進緩＝慢慢開始、出緩＝慢慢停下（以 tick 比例算，跟靜態譜面圖同一套） */
export const EASE = { linear: p => p, in: p => p * p, out: p => 1 - (1 - p) * (1 - p) };

/* 手寫的小段範例，各種音符都有一個（Notes 49） */
export const DEMO = [
  '#TITLE "範例譜面"', '#ARTIST "SEKAI 資源中心"', '#REQUEST "ticks_per_beat 480"', '#00002: 4', '#BPM01: 150', '#BPM02: 174', '#00008: 01', '#00508: 02',
  '#00110: 41', '#00112: 13000013', '#00117: 23000000', '#0011b: 00130000', '#0015b: 00100000', '#00118: 00001300', '#00158: 00003000',
  '#00214: 53000053', '#00218: 00630000', '#0021c: 00001300', '#0025c: 00004000', '#00210: 41',
  '#00332a: 13003300', '#00436a: 53000023', '#00416: 13000000', '#00456: 23000013', '#00314: 00001300',
  '#00539b: 13003300', '#00519: 23000000', '#00639b: 23000000', '#00512: 13000013', '#00510: 41',
  '#00692c: 13000000', '#00796c: 00230000', '#00612: 00001313', '#00714: 13131313', '#00718: 00002300',
  '#00812: 13000000', '#00817: 00530000', '#00916: 00000013', '#00956: 00000010', '#0091a: 23000000', '#00910: 41',
].join('\n');
