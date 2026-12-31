/* ---------- 聆聽紀錄：js/ampext.js 在第一首出聲後才載。只記錄與計算，畫面在 js/amprecap.js ----------
   只存在這台裝置（localStorage 'sekai-amp-hist'）：不進備份、不進雲端同步、不送統計。
   S = { v:1, on:1, ai:0, l, d, m, g }
   l 明細（最多 1000 筆）[開始秒, 歌曲 id, 音源, 聽了幾秒, 1＝算一次播放 2＝20 秒內跳過 0＝其他]
   d 每天 { '20261231': [秒, 次] }，留 400 天   m 每月（前年以前合併成每年）{ '202612': { t:[秒,次], h:[24 個時段的秒], s:{ 音源:[id,秒,次] } } }
   g 每首 { id: [次數, 最後聽的秒, 跳過次數] }
   聽了多久＝播放位置真的前進的秒數，上限是實際經過的時間×速度：拖曳、循環回跳不會灌水，鎖定畫面更新變疏也補得回來。
   聽滿 30 秒或一半算一次。寫入前都重讀一次，兩個分頁不會互蓋。滿了刪最舊的，還是不行就放棄，不影響播放。 */
const KEY = 'sekai-amp-hist', MAX = 1000, CAP = 100000, DAYS = 400, p2 = n => (n < 10 ? '0' : '') + n;
export const dayKey = d => '' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate());
const fresh = () => ({ v: 1, on: 1, ai: 0, l: [], d: {}, m: {}, g: {} }), obj = x => !!x && typeof x === 'object' && !Array.isArray(x), num = x => (isFinite(+x) ? +x : 0);
let A = null, H = null, R = null, carry = null; const subs = [];

/* 存的內容可能被改壞：形狀不對的丟掉，不可讓後面的計算出錯 */
export function read() {
  let o = null; try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  const S = fresh(); if (!obj(o)) return S; S.on = o.on === 0 ? 0 : 1; S.ai = o.ai ? 1 : 0;
  if (Array.isArray(o.l)) S.l = o.l.filter(r => Array.isArray(r) && r[0] > 0 && r[1] > 0 && num(r[3]) >= 0);
  if (obj(o.d)) Object.keys(o.d).forEach(k => { if (/^\d{8}$/.test(k) && Array.isArray(o.d[k])) S.d[k] = [num(o.d[k][0]), num(o.d[k][1])]; });
  if (obj(o.m)) Object.keys(o.m).forEach(k => { const x = o.m[k]; if (/^\d{4}(\d\d)?$/.test(k) && obj(x) && Array.isArray(x.t) && Array.isArray(x.h) && obj(x.s)) { const s = {}; Object.keys(x.s).forEach(a => { const v = x.s[a]; if (Array.isArray(v)) s[a] = [num(v[0]), num(v[1]), num(v[2])]; }); S.m[k] = { t: [num(x.t[0]), num(x.t[1])], h: Array.from({ length: 24 }, (_, i) => num(x.h[i])), s }; } });
  if (obj(o.g)) Object.keys(o.g).forEach(k => { const v = o.g[k]; if (+k > 0 && Array.isArray(v)) S.g[k] = [num(v[0]), num(v[1]), num(v[2])]; });
  return S;
}
const month = () => ({ t: [0, 0], h: Array(24).fill(0), s: {} });
function top(m, n) { const k = Object.keys(m.s); if (k.length <= n) return; k.sort((a, b) => m.s[b][1] - m.s[a][1]).slice(n).forEach(x => { delete m.s[x]; }); }
/* 縮到放得下；測試直接叫 */
export function trim(S, now, cap) {
  const n = now || new Date(), y = n.getFullYear(), cur = dayKey(n).slice(0, 6), prev = dayKey(new Date(y, n.getMonth() - 1, 1)).slice(0, 6), old = dayKey(new Date(y, n.getMonth(), n.getDate() - DAYS));
  if (S.l.length > MAX) S.l = S.l.slice(-MAX);
  Object.keys(S.d).forEach(k => { if (k < old) delete S.d[k]; });
  Object.keys(S.m).forEach(k => {
    if (k.length === 6 && +k.slice(0, 4) < y - 1) { const t = S.m[k.slice(0, 4)] || (S.m[k.slice(0, 4)] = month()), x = S.m[k]; t.t[0] += x.t[0]; t.t[1] += x.t[1]; x.h.forEach((v, i) => { t.h[i] += v; }); Object.keys(x.s).forEach(a => { const v = x.s[a], w = t.s[a] || (t.s[a] = [v[0], 0, 0]); w[1] += v[1]; w[2] += v[2]; }); delete S.m[k]; }
  });
  const big = lim => Object.keys(S.m).forEach(k => top(S.m[k], k === cur ? 400 : k === prev ? 200 : lim)); big(80);
  for (let i = 0; i < 6 && JSON.stringify(S).length > (cap || CAP); i++) { if (i === 0) big(40); else S.l = S.l.slice(Math.ceil(S.l.length / 4)); }
  return S;
}
function write(S) {
  trim(S);
  try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (e) {}
  S.l = S.l.slice(Math.ceil(S.l.length / 2)); trim(S, null, CAP / 2);
  try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (e) { return false; }
}
const tell = () => subs.slice().forEach(f => { try { f(); } catch (e) {} });
export function onChange(f) { subs.push(f); return () => { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); }; }

/* 把一筆的增減加進每天、每月、每首 */
function apply(S, r, sec, n, skip) {
  const d = new Date(r[0] * 1000), k = dayKey(d), pos = v => Math.max(0, v), day = S.d[k] || (S.d[k] = [0, 0]); day[0] = pos(day[0] + sec); day[1] = pos(day[1] + n); if (!day[0] && !day[1]) delete S.d[k];
  let mk = k.slice(0, 6); if (!S.m[mk] && S.m[k.slice(0, 4)] && sec < 0) mk = k.slice(0, 4);
  const m = S.m[mk] || (S.m[mk] = month()), s = m.s[r[2]] || (m.s[r[2]] = [r[1], 0, 0]); m.t[0] = pos(m.t[0] + sec); m.t[1] = pos(m.t[1] + n); m.h[d.getHours()] = pos(m.h[d.getHours()] + sec);
  s[1] = pos(s[1] + sec); s[2] = pos(s[2] + n); if (!s[1] && !s[2]) delete m.s[r[2]]; if (!m.t[0] && !m.t[1]) delete S.m[mk];
  const g = S.g[r[1]] || (S.g[r[1]] = [0, 0, 0]); g[0] = pos(g[0] + n); g[2] = pos(g[2] + skip); if (n > 0) g[1] = r[0];
  if (n < 0) { g[1] = 0; S.l.forEach(x => { if (x !== r && x[1] === r[1] && x[4] === 1) g[1] = Math.max(g[1], x[0]); }); } if (!g[0] && !g[2]) delete S.g[r[1]];
}

/* ---- 記錄 ---- */
function begin(o, live) {
  R = null; if (!o || !o.song || !(+o.song.id > 0) || !o.a) return;
  const c = carry && carry.id === +o.song.id ? carry : null; carry = null; let half = 30; try { const l = A._endOf(o.a) - A._stOf(o.a); if (l > 4 && isFinite(l)) half = l / 2; } catch (e) {}
  R = { id: +o.song.id, abn: String(o.abn || '').slice(0, 60), t: Math.floor(Date.now() / 1000), a: o.a, live: !!live, p: o.pos || 0, w: Date.now(), sec: 0, put: 0, tot: c ? c.tot : 0, cnt: c ? c.cnt : 0, half, row: 0, at: Date.now() };
}
function go(o) { if (R && R.a === o.a) { R.live = true; R.p = o.pos || (o.a.currentTime || 0); R.w = Date.now(); if (R.half === 30) try { const l = A._endOf(o.a) - A._stOf(o.a); if (l > 4 && isFinite(l)) R.half = l / 2; } catch (e) {} } }
function settle(pos) {
  const r = R, now = Date.now(); if (!r || !r.live) return; const d = pos - r.p, w = (now - r.w) / 1000 * (r.a.playbackRate || 1) * 1.05 + .05;
  if (d > 0) { const x = Math.min(d, w); r.sec += x; r.tot += x; } r.p = pos; r.w = now;
}
/* 把還沒寫的寫進去。fin：'' 還在播，其他是離開的原因 */
function commit(fin) {
  const r = R; if (!r || !r.live || r.gone) return; const add = Math.round(r.sec) - r.put, play = !r.cnt && (r.tot >= 30 || r.tot >= r.half), skip = fin === 'skip' && !r.cnt && !play && r.tot < 20 && r.tot >= 1;
  r.at = Date.now(); if ((!r.row && r.tot < 5 && !skip && !play) || (add < 1 && !play && !skip)) return;
  const S = read(); if (!S.on) return; let row = null;
  if (r.row) { for (let i = S.l.length - 1; i >= 0 && !row; i--) if (S.l[i][0] === r.t && S.l[i][1] === r.id && S.l[i][2] === r.abn) row = S.l[i]; if (!row) { r.gone = 1; return; } }   // 正在播的這筆被刪掉：不再補回去
  else S.l.push(row = [r.t, r.id, r.abn, 0, 0]);
  row[3] += add; if (play) row[4] = 1; else if (skip) row[4] = 2; apply(S, row, add, play ? 1 : 0, skip ? 1 : 0);
  if (write(S)) { r.row = 1; r.put += add; if (play) r.cnt = 1; if (fin || play) tell(); }
}
const flush = () => { if (R && R.live && A._audio === R.a) { if (!R.a.paused) settle(R.a.currentTime || 0); commit(''); } };

/* ---- 查詢（now 給測試用） ---- */
export const isOn = () => !!read().on;
/* 每首 { id: [次數, 最後聽的秒, 跳過次數] } */
export const stats = () => read().g;
/* 最近聽過的，新的在前；同一首只留最近一次。all：每一筆都要（含跳過的） */
export function recent(n, all) { const o = [], h = {}, l = read().l; for (let i = l.length - 1; i >= 0 && o.length < n; i--) { const r = l[i]; if (!all && (r[4] === 2 || h[r[1]])) continue; h[r[1]] = 1; o.push({ t: r[0], id: r[1], abn: r[2], sec: r[3], flag: r[4] }); } return o; }
/* 期間：week 從星期一起、month、year、all → { sec, n, songs:{ 音源:[id,秒,次] }, h:[24], from } */
export function sum(range, now) {
  const S = read(), d = now || new Date(), o = { sec: 0, n: 0, songs: {}, h: Array(24).fill(0) };
  if (range === 'week') {
    const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7), k = dayKey(m), t = m.getTime() / 1000; Object.keys(S.d).forEach(x => { if (x >= k) { o.sec += S.d[x][0]; o.n += S.d[x][1]; } });
    S.l.forEach(r => { if (r[0] < t) return; const s = o.songs[r[2]] || (o.songs[r[2]] = [r[1], 0, 0]); s[1] += r[3]; if (r[4] === 1) s[2]++; o.h[new Date(r[0] * 1000).getHours()] += r[3]; }); return o;
  }
  const key = dayKey(d), pre = range === 'month' ? key.slice(0, 6) : range === 'year' ? key.slice(0, 4) : '';
  Object.keys(S.m).forEach(k => { if (k.indexOf(pre)) return; const x = S.m[k]; o.sec += x.t[0]; o.n += x.t[1]; x.h.forEach((v, i) => { o.h[i] += v; }); Object.keys(x.s).forEach(a => { const v = x.s[a], w = o.songs[a] || (o.songs[a] = [v[0], 0, 0]); w[1] += v[1]; w[2] += v[2]; }); }); return o;
}
/* 連續聽歌天數：{ now 目前（今天還沒聽就算到昨天）, best 400 天內最長 } */
export function streak(now) {
  const D = read().d, d = now || new Date(), has = i => { const x = D[dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - i))]; return !!x && x[1] > 0; }; let c = 0, best = 0, run = 0;
  for (let i = has(0) ? 0 : 1; has(i); i++) c++; for (let i = 0; i <= DAYS; i++) { run = has(i) ? run + 1 : 0; best = Math.max(best, run); } return { now: c, best };
}
/* ---- 使用者的操作；改動都回一個復原函式 ---- */
/* 復原：把那時的紀錄放回來，再補上這期間新增的（正在播的這首、後來聽的）；兩個開關照現在的，不跟著倒回去 */
const back = () => {
  let s = null; try { s = localStorage.getItem(KEY); } catch (e) {} return () => {
    const c = read(); try { if (s) localStorage.setItem(KEY, s); } catch (e) {} const S = read(); S.on = c.on; S.ai = c.ai;
    c.l.forEach(r => {
      let o = S.l.filter(x => x[0] === r[0] && x[1] === r[1] && x[2] === r[2])[0]; const d = Math.max(0, r[3] - (o ? o[3] : 0)), p = r[4] === 1 && !(o && o[4] === 1), k = r[4] === 2 && !(o && o[4] === 2); if (o && !d && !p && !k) return;
      if (!o) S.l.push(o = [r[0], r[1], r[2], 0, 0]); o[3] += d; if (r[4]) o[4] = r[4]; apply(S, o, d, p ? 1 : 0, k ? 1 : 0);
    });
    S.l.sort((a, b) => a[0] - b[0]); write(S); if (R) R.gone = 0; tell();   // 正在播的這首接著記
  };
};
export function del(t, id) { const u = back(), S = read(), i = S.l.findIndex(r => r[0] === t && r[1] === id); if (i < 0) return u; const r = S.l[i]; apply(S, r, -r[3], r[4] === 1 ? -1 : 0, r[4] === 2 ? -1 : 0); S.l.splice(i, 1); write(S); tell(); return u; }
export function clear() { const u = back(), S = fresh(), o = read(); S.on = o.on; S.ai = o.ai; if (R) R.gone = 1; write(S); tell(); return u; }
export function setOn(v) { flush(); const S = read(); S.on = v ? 1 : 0; write(S); if (R && !v) R.gone = 1; else if (v && A && H) { begin(H.mix.now(), true); } tell(); }
export const aiOk = () => !!read().ai;
export function setAi(v) { const S = read(); S.ai = v ? 1 : 0; write(S); tell(); }

export function init(h) {
  if (H) return; H = h; A = h.A; const M = h.mix; A._hist = { stats, recent, sum, streak, isOn };
  M.on('song', o => begin(o)); M.on('live', go); M.on('play', go);
  /* 單曲循環：從結尾回到開頭，每一遍算一次 */
  const loop = (o, from) => { let e = 0; try { e = A._endOf(o.a) - 4; } catch (x) {} if (A.state.plRepeat !== 'one' || e < 8 || from < e || o.pos > A._stOf(o.a) + 2.5) return false; commit('end'); begin(o, true); return true; };
  M.on('tick', o => { if (!R || R.a !== o.a || o.a.paused || o.a.seeking || loop(o, R.p)) return; settle(o.pos); if (Date.now() - R.at > 15000 || (!R.cnt && R.tot >= 30 && !R.gone && Date.now() - R.at > 1000)) commit(''); });
  M.on('pause', o => { if (R && R.a === o.a) { settle(o.pos); commit(''); } });
  M.on('seek', o => {
    if (!R || R.a !== o.a || loop(o, Math.max(R.p, o.from || 0))) return;
    R.p = o.pos; R.w = Date.now();
  });
  M.on('leave', o => { if (!R) return; if (R.a === o.a) settle(o.pos); commit(o.why || 'end'); carry = o.why === 'version' ? R : null; R = null; });
  addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  const c = M.now(); if (c) begin(c, !c.a.paused);
}
