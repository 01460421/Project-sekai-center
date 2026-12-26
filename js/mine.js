/* ---------- 收藏延伸：持卡、卡池、角色串起來（js/gx.js 開站後載這支，主程式沒有預算） ----------
   做法同 js/colframe.js：包住 app.renderVals，在原本算好的值上加欄位與處理函式，不動主程式的狀態結構。
   持卡一律讀 localStorage[app.CARD_KEY]（台服 sekai-cards-own、日服 sekai-cards-own-jp；app.ownSet()，收集率、卡片圖鑑、存石規劃同一份）。
   · 卡池詳情：這池的 PU 你有幾張、缺哪幾張；首頁卡池卡片標「你有 1/3 張」
   · 卡池結束前提醒：登入後一鍵建立「卡池結束」訂閱（後端 worker/src/watch.js 的 schedule／gacha_end，參數 gid 或 ch），
     推播與 Email 照「我的帳號」的通知設定送；有推角時可以只訂推角的池
   · 卡片詳情：劇情加成（前篇／後篇）、專精（突破）各等級與全開的綜合力（加成表 data/team-power.js，跟組隊綜合力同一份）
   · 卡片比較：卡片圖鑑勾 2～4 張並排比三維、綜合力與技能
   · 服裝詳情：來源卡池或商店、現在拿不拿得到；服裝格子上「3D 試穿」直接開試衣間
   · 收集率：依團體／角色／屬性的圓環圖（SVG 自己畫）、持卡匯出／匯入 JSON
   · 角色詳情：個人劇情、區域對話、主演活動（榜線資料庫的活動主角）、生日池倒數；首頁今日摘要放生日池倒數
   · 抽卡模擬：結果存成歷史紀錄（這台裝置），統計歐非指數（實際 ★4 張數 ÷ 期望張數） */

const DAY = 864e5;
const GS_KEY = 'sekai-gs-hist', GS_MAX = 60;
const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const ATTRS = ['cool', 'happy', 'mysterious', 'cute', 'pure'];
const ATTR_ZH = ['帥氣', '快樂', '神秘', '可愛', '純真'];
const ATTR_C = ['#4d8ef5', '#ffaa1c', '#9d62d8', '#ff6ba0', '#7fcf3f'];
const SEP = /[,，、\/\s]+/;

const CSS = `
.gp-tags .gp-own{background:color-mix(in oklab,var(--accent) 18%,var(--card));color:var(--ink)}
.gi-own{margin:10px 0 0;padding:9px 12px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card-2);font-size:13px;line-height:1.6;color:var(--text)}
.cd-cmp{position:absolute;z-index:2;left:5px;bottom:5px;display:inline-flex;align-items:center;min-height:28px;padding:3px 9px;border:1px solid rgba(255,255,255,.55);border-radius:var(--r-pill);background:rgba(10,14,28,.6);color:#fff;font-family:inherit;font-size:11px;font-weight:800;line-height:1;cursor:pointer}
.cd-cmp[aria-pressed="true"]{background:var(--cta);border-color:transparent}
.cd-cmp:focus-visible,.cos-3d:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.cmp-box{margin-bottom:12px;padding:12px;border:1px solid var(--border);border-radius:var(--r-lg);background:var(--card)}
.cmp-grid{display:grid;gap:8px;grid-template-columns:repeat(var(--cmp-n,2),minmax(0,1fr))}
.cmp-col{min-width:0;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card-2);padding:8px;font-size:12px;color:var(--text-2);line-height:1.5}
.cmp-col img{width:100%;max-width:150px;margin:0 auto;aspect-ratio:1;object-fit:cover;border-radius:var(--r-sm);display:block}
.cmp-col b{color:var(--ink)}
.cmp-col .cmp-nm{font-weight:800;color:var(--ink);margin:6px 0 2px;overflow-wrap:anywhere}
.cmp-col .cmp-k{display:block;margin-top:6px;font-size:11px;font-weight:800;color:var(--text-3)}
.cmp-col .cmp-best{color:var(--accent-deep);font-weight:800}
.cmp-col button{margin-top:8px;width:100%}
@media (max-width:560px){.cmp-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.cos-3d{position:absolute;z-index:2;right:6px;bottom:6px;min-height:30px;padding:0 10px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--ink);font-family:inherit;font-size:11px;font-weight:800;line-height:1;cursor:pointer;box-shadow:var(--sh-xs)}
.rt-dn{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:10px;margin-top:12px}
.rt-dn>div{text-align:center;font-size:11px;color:var(--text-3);line-height:1.4}
.rt-dn svg{width:72px;height:72px;display:block;margin:0 auto 4px}
.rt-dn b{display:block;color:var(--ink);font-size:12px}
.gs-hist{margin-top:14px;padding-top:12px;border-top:1px solid var(--border)}
.gs-hrow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;padding:8px 0;border-bottom:1px solid var(--border);font-size:12px;color:var(--text-2)}
.gs-hrow b{color:var(--ink)}
`;

export function mount(app) {
  if (!app || app.__mineOn || typeof app.renderVals !== 'function') return;
  app.__mineOn = true;
  try { const st = document.createElement('style'); st.id = 'mine-css'; st.textContent = CSS; document.head.appendChild(st); } catch (e) {}
  const rv = app.renderVals;
  app.renderVals = function () {
    const o = rv.apply(this, arguments);
    try { extend(this, o, this.state); } catch (e) { if (window.__mineDbg) console.error(e); }
    return o;
  };
  try { app.setState({ mineV: 1 }); } catch (e) {}
}

/* ---------- 小工具 ---------- */
const own = app => { if (!app._own || !app._mineOwn) { app._mineOwn = 1; app.ownLoad(); } return app.ownSet(); };   // ownSet() 會先給空集合，不能只看 _own 有沒有
const daysTo = ms => Math.ceil(ms / DAY);
/* 這裡的載入都是從 renderVals（每次重畫）叫的：載失敗時資料還是空的，下一次重畫又叫、失敗的 setState 再觸發重畫，停不下來。
   同一份資料 20 秒內只叫一次（跟 app.loadGachaPk 失敗後的等待時間一樣） */
const again = (app, k) => { k += app.SRV || ''; const t = Date.now();   // 切台服／日服是另一份資料，各算各的
  if (t - (app[k] || 0) < 20000) return false; app[k] = t; return true; };
function gOpen(app, g, now) {   // [開始, 結束(含當天)] 毫秒
  const a = app.pd(g.s), b = app.pd(g.e); if (!a || !b) return null;
  return [a.getTime(), new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1).getTime()];
}
function puOf(app, gid) {
  const pk = app.state.gachaPk && app.state.gachaPk[String(gid)];
  if (!pk || !pk.cards || !pk.cards.length) return null;
  const o = own(app), cards = pk.cards, have = cards.filter(c => o.has(c[0]));
  return { n: cards.length, have: have.length, miss: cards.filter(c => !o.has(c[0])), mine: o.size > 0 };
}
function tp(app) {   // 劇情、專精、畫布的加成表（組隊綜合力同一份），用到才載
  const k = app.SRV === 'jp' ? 'team-power-jp.js' : 'team-power.js';
  if (app._mineTp && app._mineTp.k === k) return app._mineTp.d;
  if (!app._mineTpP) app._mineTpP = import(window.scData(k)).then(m => { app._mineTp = { k, d: m.TP }; app._mineTpP = null; app.setState({ mineV: Date.now() }); }).catch(() => { app._mineTpP = null; });
  return null;
}
function watchParams(w) { try { return typeof w.params === 'string' ? JSON.parse(w.params) : (w.params || {}); } catch (e) { return {}; } }
function findWatch(app, test) { return (app.state.watches || []).find(w => w.kind === 'schedule' && test(watchParams(w))); }
function oshi() { const v = +get('sekai-oshi'); return v > 0 && v <= 26 ? v : 0; }
/* 下一個（或進行中的）生日池：TW 卡池表的「生日池」，UP 角色含 short */
function bdayPool(app, short, now) {
  let best = null;
  (app.state.gachas || []).forEach(g => {
    if (app.tone && app.tone(g.t).label !== '生日池' && g.t !== '生日池') return;
    const r = gOpen(app, g, now); if (!r || r[1] <= now) return;
    const ch = String(g.ch || '').split(SEP).filter(Boolean);
    if (short && !ch.includes(short)) return;
    if (!best || r[0] < best.r[0]) best = { g, r, ch };
  });
  return best;
}
function bdayText(app, b, now) {
  if (!b) return '';
  const a = new Date(b.r[0]);
  return b.r[0] > now ? app.fmt('「{0}」{1} 天後開始（{2}）', app.gn(b.g.n), daysTo(b.r[0] - now), app.md(a)) : app.fmt('「{0}」開放中，剩 {1} 天', app.gn(b.g.n), daysTo(b.r[1] - now));
}

/* ---------- 主體：在 renderVals 的結果上加東西 ---------- */
function extend(app, o, s) {
  const now = Date.now(), p = s.page;
  if (p === 'home') homeVals(app, o, s, now);
  if (o.gachaInfo) gachaVals(app, o, s, now);
  if (o.dbPickOpen && o.dbPickView && s.dbPick) {
    const k = s.dbPick.kind;
    if (k === 'card') cardDetail(app, o, s);
    else if (k === 'char') charDetail(app, o, s, now);
    else if (k === 'cos') cosDetail(app, o, s, now);
  }
  if (p === 'costumes' && o.cosRows) cosRows(app, o, s);
  if (p === 'cards') cmpVals(app, o, s);
  if (p === 'rate') rateVals(app, o, s);
  if (p === 'gachasim') gsVals(app, o, s);
}

/* 首頁：卡池卡片「你有 1/3 張」＋今日摘要的生日池倒數 */
function homeVals(app, o, s, now) {
  const O = own(app);
  if (O.size && (o.homeGacha || []).length) {
    if (!s.gachaPk && !s.gachaPkErr) app.loadGachaPk();
    o.homeGacha.forEach(g => { const u = puOf(app, g.id); g.own = u ? app.fmt('你有 {0}/{1} 張', u.have, u.n) : ''; });
  }
  if (!Array.isArray(o.digestRows)) return;
  const os = oshi(), osShort = os ? app.charShort(os) : '';
  const mineB = osShort ? bdayPool(app, osShort, now) : null;
  const anyB = bdayPool(app, '', now);
  const rows = [];
  if (mineB && mineB.r[0] > now) rows.push({ ic: '生日', t: app.fmt('推角{0}的生日池', osShort), s: bdayText(app, mineB, now), p: 'gacha', patchJson: JSON.stringify({ gachaGid: mineB.g.id }) });
  if (anyB && (!mineB || anyB.g.id !== mineB.g.id) && anyB.r[0] > now && anyB.r[0] - now <= 14 * DAY) rows.push({ ic: '生日', t: app.fmt('{0}的生日池', anyB.ch.join('、')), s: bdayText(app, anyB, now), p: 'gacha', patchJson: JSON.stringify({ gachaGid: anyB.g.id }) });
  if (rows.length) Object.assign(o, app.digestCut((o.digestAllRows || o.digestRows).concat(rows.map(r => (app.tagTone ? Object.assign(r, app.tagTone(r.ic)) : r)))));   // 開放中的生日池已在「當前主要卡池」，這裡只列還沒開的
}

/* 卡池詳情：PU 持有對照＋結束前提醒 */
function gachaVals(app, o, s, now) {
  const gi = o.gachaInfo, gid = s.gachaGid, u = puOf(app, gid);
  if (u) {
    const O = own(app);
    (gi.cards || []).forEach(c => { if (u.mine) { const t = O.has(c.id) ? ' · 已持有' : ' · 未持有'; c.rar = c.rar + t; const R = window.SekaiRar; if (R) c.rarEl = R.mix(c.rar, { t: c.rarT || R.shown(c.img) }); } });   // 稀有度的圖（js/nameic.js 補的 rarEl）在這之前就做好了：加了後綴要重做
    gi.own = !u.mine ? '還沒有持卡紀錄：到收集率頁勾選或用玩家 ID 讀取後，這裡會標出你還缺哪幾張 PU。'
      : u.have === u.n ? app.fmt('這池的 PU 你全都有了（{0}/{1} 張）', u.have, u.n)
      : app.fmt('你有 {0}/{1} 張 PU，還缺：{2}', u.have, u.n, u.miss.map(c => (app.charShort(c[1]) || '') + '「' + (c[5] || '#' + c[0]) + '」').join('、'));
  }
  const g = (s.gachas || []).find(x => String(x.id) === String(gid));
  const r = g ? gOpen(app, g, now) : null;
  if (!g || !r || r[1] <= now || (app.pd(g.e) || new Date()).getFullYear() >= 2090) return;   // 已結束、常駐池不給提醒
  if (s.me === null) { gi.rmd = '登入後可設定結束前提醒'; gi.rmdOn = 'false'; o.onGachaRmd = () => { app.setState({ gachaGid: null }); app.go('account'); }; return; }
  if (!s.me) return;
  if (!app._mineW) { app._mineW = 1; app.loadWatches(); }
  const wG = findWatch(app, q => q.what === 'gacha_end' && String(q.gid || '') === String(gid));
  gi.rmd = wG ? '已設定結束前一天提醒（點一下取消）' : '結束前一天提醒我';
  gi.rmdOn = wG ? 'true' : 'false';
  const os = oshi(), osShort = os ? app.charShort(os) : '';
  const wO = osShort ? findWatch(app, q => q.what === 'gacha_end' && q.ch === osShort) : null;
  gi.rmd2 = osShort ? (wO ? app.fmt('已訂閱推角{0}的卡池提醒（點一下取消）', osShort) : app.fmt('以後只提醒推角{0}的池', osShort)) : '';
  gi.rmd2On = wO ? 'true' : 'false';
  o.onGachaRmd = async e => {
    const two = e.currentTarget.dataset.k === 'oshi', w = two ? wO : wG;
    if (app.state.wBusyM) return;
    app.setState({ wBusyM: 1 });
    try {
      if (w) { await app.api('/api/watches?id=' + encodeURIComponent(w.id), { method: 'DELETE', timeout: 20000 }); app._toast('已取消提醒'); }
      else {
        const params = two ? { what: 'gacha_end', before_h: 24, ch: osShort } : { what: 'gacha_end', before_h: 24, gid: String(gid) };
        await app.api('/api/watches', { method: 'POST', body: { kind: 'schedule', name: two ? app.fmt('推角{0}的卡池結束', osShort) : app.fmt('卡池結束：{0}', app.gn(g.n)), params, cooldown_s: 300 }, timeout: 20000 });
        app._toast('已設定：結束前一天用推播與 Email 通知（照「我的帳號」的通知設定）');
      }
      await app.loadWatches();
    } catch (er) { app._toast(/watch_limit/.test((er && er.message) || '') ? '訂閱已達上限（20 個），先到「我的帳號」刪掉用不到的' : '設定失敗，請稍後再試'); }
    app.setState({ wBusyM: 0 });
  };
}

/* 卡片詳情：劇情加成、專精（突破）與全開的綜合力；加入比較 */
function cardDetail(app, o, s) {
  const id = s.dbPick.id, X = s.cardX, ex = X && X.extra && X.extra[id], v = o.dbPickView;
  const r = (s.rateCards || []).find(x => x[0] === id);
  if (r) {
    const ids = (s.cmpIds || []).filter(x => x !== id);
    if (!(s.cmpIds || []).includes(id)) v.related = (v.related || []).concat([{ n: ids.length >= 3 ? '加入比較（會換掉最早加的那張）' : app.fmt('加入卡片比較（目前 {0} 張）', ids.length), p: 'cards', patchJson: JSON.stringify({ cmpIds: ids.slice(-3).concat([id]), cmpOn: 1 }) }]);
    o.dbPickHasRelated = v.related.length > 0;
  }
  if (!ex || !r) return;
  const P = tp(app); if (!P) return;
  const rar = String(r[2]), trained = r[2] === 3 || r[2] === 4;
  const base = ex[2] + ex[3] + ex[4] + (trained ? ex[5] + ex[6] + ex[7] : 0);
  const sum3 = t => t ? t[0] + t[1] + t[2] : 0;
  const ep = P.ep[rar] || [], noEp = new Set(P.noEp || []), hasEp = ep.length && !noEp.has(id);
  const e1 = hasEp ? sum3(ep[0]) : 0, e2 = hasEp ? sum3(ep[1]) : 0;
  const mr = (P.mr[rar] || []).map(sum3), cv = sum3(P.canvas[rar]);
  const n = x => app.n(x), rows = [];
  rows.push({ l: trained ? '綜合力（滿等＋特訓）' : '滿等綜合力', v: n(base) });
  if (hasEp) rows.push({ l: '劇情加成', v: app.fmt('讀前篇 +{0} → {1}；再讀後篇 +{2} → {3}', n(e1), n(base + e1), n(e2), n(base + e1 + e2)) });
  else rows.push({ l: '劇情加成', v: '這張卡沒有卡片劇情加成' });
  if (mr.length > 1) rows.push({ l: '專精（突破）', v: mr.slice(1).map((x, i) => 'Lv' + (i + 1) + ' ' + n(base + e1 + e2 + x)).join(' · ') + '（含劇情）' });
  rows.push({ l: '全開綜合力', v: app.fmt('{0}（劇情＋專精 5＋畫布 +{1}）', n(base + e1 + e2 + (mr[mr.length - 1] || 0) + cv), n(cv)) });
  const lv = (app.lvAll ? app.lvAll() : {})[id];
  if (lv && lv[0] != null) rows.push({ l: '你的這張', v: app.fmt('專精 {0}：{1}（含劇情、不含畫布）', lv[0], n(base + e1 + e2 + (mr[Math.min(+lv[0] || 0, mr.length - 1)] || 0))) });
  v.rows = (v.rows || []).concat(rows); o.dbPickHasRows = true;
}

/* 角色詳情：個人劇情、區域對話、主演活動、生日池倒數 */
function charDetail(app, o, s, now) {
  const id = s.dbPick.id, v = o.dbPickView, short = app.charShort(id) || '';
  if (id > 26) return;
  const rel = [{ n: '個人劇情', p: 'story', patch: { stTab: 'self', dbq: short } }, { n: '區域對話', p: 'story', patch: { stTab: 'talk', stTk: String(id), stArea: 0, dbq: '' } }];
  const rows = [], last = [];
  if (typeof BORDERS_DB === 'undefined') { if (!app._mineBdb) { app._mineBdb = 1; app.loadBorderDB(); } }
  else {
    /* 活動主角：榜線資料庫的 chara（虛擬歌手寫「WXS未來」這種），較新的期數那邊可能還空著，用卡池表的 ech（活動主角）補 */
    const byId = {};
    ((window.BORDERS_DB || {}).events || []).forEach(e => { if (e.chara === short || (id > 20 && String(e.chara || '').endsWith(short))) byId[e.id] = { id: e.id, name: e.name }; });
    (s.gachas || []).forEach(g => { if (g.ech === short && +g.eid && !byId[g.eid] && (app.pd(g.s) || new Date(9e15)).getTime() <= now) { const e = ((window.BORDERS_DB || {}).events || []).find(x => x.id === +g.eid); byId[g.eid] = { id: +g.eid, name: e ? e.name : '' }; } });
    const evs = Object.values(byId).filter(e => e.id).sort((a, b) => b.id - a.id);
    if (evs.length) {
      last.push({ l: '主演活動', v: app.fmt('{0} 期', evs.length), tab: 1 });   // 只寫期數，名稱在「相關」分頁的登場活動時間軸
      evs.slice(0, 3).forEach(e => rel.push({ n: app.fmt('主演：第 {0} 期', e.id), p: 'evinfo', patch: { eiId: e.id, eiQ: '' } }));
    }
  }
  const b = bdayPool(app, short, now);
  if (b) { rows.push({ l: '生日池', v: bdayText(app, b, now) }); rel.push({ n: '生日池', p: 'gacha', patch: { gachaGid: b.g.id } }); }
  else {
    if (!s.charProfiles) { if (!app._mineCp) { app._mineCp = 1; app.loadCharProfiles(); } }
    const pf = (s.charProfiles || []).find(x => x.ch === id);
    if (pf) {
      const d = new Date(now); let t = new Date(d.getFullYear(), pf.m - 1, pf.d).getTime(); if (t + DAY <= now) t = new Date(d.getFullYear() + 1, pf.m - 1, pf.d).getTime();
      rows.push({ l: '生日倒數', v: t <= now ? '今天生日' : app.fmt('還有 {0} 天（{1}）；生日池的日期還沒排出來', daysTo(t - now), app.md(new Date(t))) });
    }
  }
  v.related = rel.map(r => Object.assign({ patchJson: JSON.stringify(r.patch) }, r)).concat(v.related || []);
  o.dbPickHasRelated = true;
  if (rows.length || last.length) { v.rows = (v.rows || []).concat(rows, last); o.dbPickHasRows = true; }   // 接在聲優、生日後面
}

/* 服裝詳情：來源與現在能不能拿到 */
function cosDetail(app, o, s, now) {
  const d = s.costumes, r = d && d.rows.find(x => x[0] === s.dbPick.id), v = o.dbPickView; if (!r) return;
  const rows = [];
  if (r[4] === 0 && r[9].length) {
    if (!s.gachaPk && !s.gachaPkErr) app.loadGachaPk();
    const cards = s.rateCards || [], byId = {}; cards.forEach(c => { byId[c[0]] = c; });
    if (!cards.length && !s.rateLoad && again(app, '_mineCardsAt')) app.loadCards();
    const GP = s.gachaPk || {}, gs = s.gachas || [];
    const src = [], openNow = [];
    r[9].forEach(cid => Object.keys(GP).forEach(gid => {
      if (!(GP[gid].cards || []).some(c => c[0] === cid)) return;
      const g = gs.find(x => String(x.id) === gid), rg = g ? gOpen(app, g, now) : null;
      src.push([g ? app.gn(g.n) : app.tl ? app.tl(GP[gid].n) : GP[gid].n, rg ? rg[0] : 0, gid]);
      if (rg && rg[0] <= now && now < rg[1]) openNow.push([g, rg]);
    }));
    src.sort((a, b) => a[1] - b[1]);
    const card = byId[r[9][0]], sup = card ? card[4] : -1;
    if (src.length) rows.push({ l: 'PU 過的卡池', v: [...new Set(src.map(x => x[0]))].slice(0, 4).join('、') + (src.length > 4 ? '…' : '') });
    rows.push({ l: '現在能拿到嗎', v: openNow.length ? app.fmt('可以：「{0}」開放中，剩 {1} 天', app.gn(openNow[0][0].n), daysTo(openNow[0][1][1] - now))
      : sup === 0 ? '常駐卡附的服裝：一般卡池都抽得到這張卡' : sup > 0 ? app.fmt('{0}卡附的服裝：目前沒有開放中的卡池，要等復刻', app.SUPPLYN[sup] || '限定') : '看相關卡片的卡池' });
    if (openNow.length) v.related = [{ n: '開放中的卡池', p: 'gacha', patchJson: JSON.stringify({ gachaGid: openNow[0][0].id }) }].concat(v.related || []);
  } else if (r[4] === 1) rows.push({ l: '現在能拿到嗎', v: r[11] ? '可以：衣裝商店販售（價格見下方）' : '衣裝商店販售' });
  else rows.push({ l: '現在能拿到嗎', v: '活動或兌換所取得（資料未細分），到兌換所頁看還能不能換' });
  v.rows = rows.concat(v.rows || []); o.dbPickHasRows = true; o.dbPickHasRelated = (v.related || []).length > 0;
}
/* 服裝格子：3D 試穿直接開試衣間 */
function cosRows(app, o, s) {
  const d = s.costumes; if (!d) return;
  const byId = {}; d.rows.forEach(r => { byId[r[0]] = r; });
  o.cosRows.forEach(c => { const r = byId[c.id]; const ch = r ? (r[7].includes(s.cosChar) ? s.cosChar : r[7][0] || ((r[10] || [])[0] || [])[0] || 0) : 0; c.try3d = ch ? String(ch) : ''; });
  o.onCos3d = e => { e.stopPropagation(); const t = e.currentTarget.dataset; app.go('cos3d', { patch: { c3Char: +t.ch, c3Pend: +t.id } }); };
}

/* 卡片比較：2～4 張並排 */
function cmpVals(app, o, s) {
  const ids = (s.cmpIds || []).slice(0, 4), on = !!s.cmpOn || ids.length > 0;
  o.cmpOn = on; o.cmpBtn = on ? '收起比較' : '比較';
  o.cmpPressed = on ? 'true' : 'false';
  o.onCmpMode = () => app.setState({ cmpOn: on ? 0 : 1, cmpIds: on ? [] : (s.cmpIds || []) });
  o.onCmpPick = e => {
    e.stopPropagation(); const id = +e.currentTarget.dataset.id, cur = (app.state.cmpIds || []).slice();
    const i = cur.indexOf(id); if (i >= 0) cur.splice(i, 1); else { if (cur.length >= 4) { app._toast('最多比較 4 張，先移掉一張'); return; } cur.push(id); }
    app.setState({ cmpIds: cur, cmpOn: 1 });
  };
  o.onCmpClear = () => app.setState({ cmpIds: [] });
  (o.cdRows || []).forEach(c => { const sel = ids.includes(c.id); c.cmp = on; c.cmpSel = sel ? 'true' : 'false'; c.cmpLbl = sel ? '已選' : '比較'; });
  o.cmpHint = !on ? '' : ids.length < 2 ? app.fmt('點卡片左下角的「比較」選卡，已選 {0} / 4 張', ids.length) : app.fmt('並排比較 {0} 張', ids.length);
  if (!ids.length) { o.cmpCols = []; o.cmpHas = false; return; }
  const X = s.cardX, cards = s.rateCards || [];
  if (!X && again(app, '_mineCxAt')) app.loadCardX();
  const cols = ids.map(id => {
    const r = cards.find(x => x[0] === id); if (!r) return null;
    const ex = X && X.extra && X.extra[id], tr = r[2] === 3 || r[2] === 4;
    const pw = ex ? ex[2] + ex[3] + ex[4] + (tr ? ex[5] + ex[6] + ex[7] : 0) : 0;
    const sk = ex && X.skills[ex[0]], sk2 = ex && ex[10] && X.skills[ex[10]];
    const skMax = ex ? Math.max(sk ? app.skillMax(sk) : 0, sk2 ? app.skillMax(sk2) : 0) : 0;
    const ch = app.charShort(r[1]) || '';
    return { id, name: app.zh(r[7]), img: app.cardImg(r[8], r[2]), sub: [ch, (app.RARITY.find(x => x[0] === r[2]) || ['', ''])[1], ATTR_ZH[r[3]] || ''].filter(Boolean).join(' · '),
      pw, pwS: pw ? app.n(pw) : '—', three: ex ? app.n(ex[2] + (tr ? ex[5] : 0)) + ' / ' + app.n(ex[3] + (tr ? ex[6] : 0)) + ' / ' + app.n(ex[4] + (tr ? ex[7] : 0)) : '—',
      skN: ex ? ex[9] || '' : '', skT: sk ? app.skillText(sk, 4, ch) : (X ? '' : '載入中…'), sk2: sk2 ? (ex[11] || '') + '：' + app.skillText(sk2, 4, ch) : '', has2: !!sk2, skMax, patch: JSON.stringify({ dbPick: { kind: 'card', id } }) };
  }).filter(Boolean);
  const bp = Math.max(...cols.map(c => c.pw)), bs = Math.max(...cols.map(c => c.skMax));
  cols.forEach(c => { c.pwC = c.pw && c.pw === bp && cols.length > 1 ? 'cmp-best' : ''; c.skC = c.skMax && c.skMax === bs && cols.length > 1 ? 'cmp-best' : ''; c.skMaxS = c.skMax ? app.fmt('技能最高 {0}%', c.skMax) : ''; });
  if (window.SekaiRar) cols.forEach(c => { c.subEl = window.SekaiRar.mix(c.sub, { t: window.SekaiRar.shown(c.img) }); });   // 這支在 js/nameic.js 之後才加欄位，要自己換
  o.cmpCols = cols; o.cmpHas = cols.length > 0; o.cmpN = String(cols.length);
}

/* 收集率：圓環圖＋JSON 匯出／匯入 */
function rateVals(app, o, s) {
  const cards = (s.rateCards || []).filter(c => s.rFut || !app.cardFut(c[0])), chars = s.rateChars || [], O = own(app);
  const dim = s.rtDim || 'unit';
  o.rtDims = [['unit', '團體'], ['char', '角色'], ['attr', '屬性']].map(([v, n]) => ({ v, n, on: dim === v ? 'true' : 'false', bg: dim === v ? 'var(--cta)' : 'var(--card-2)', fg: dim === v ? '#fff' : 'var(--text)' }));
  o.onRtDim = e => app.setState({ rtDim: e.currentTarget.dataset.v });
  const unitOf = {}; chars.forEach(c => { unitOf[c[0]] = app.UNIT_OF[c[2]] || 'vs'; });
  const groups = [];
  if (dim === 'unit') app.UNIT_OF.forEach(u => groups.push([u, (app.UNITS[u] || {}).n || u, (app.UNITS[u] || {}).c || '#888', c => unitOf[c[1]] === u]));
  else if (dim === 'attr') ATTRS.forEach((a, i) => groups.push([a, ATTR_ZH[i], ATTR_C[i], c => c[3] === i]));
  else chars.filter(c => c[0] <= 26).forEach(c => groups.push([c[0], app.charShort(c[0]) || c[1], app.CHARA_COLOR[c[0]] || '#888', x => x[1] === c[0]]));
  const C = 2 * Math.PI * 30;
  o.rtDonuts = cards.length ? groups.map(([k, n, col, f]) => {
    const all = cards.filter(f), got = all.filter(c => O.has(c[0])).length, pct = all.length ? got / all.length : 0;
    return { k: String(k), n, col, pct: Math.round(pct * 100) + '%', cnt: app.fmt('{0} / {1} 張', got, all.length), dash: (pct * C).toFixed(1) + ' ' + C.toFixed(1), aria: app.fmt('{0}：{1} / {2} 張', n, got, all.length) };
  }) : [];
  o.rtHasDn = o.rtDonuts.length > 0;
  o.onRateJsonOut = () => {
    const ids = [...own(app)].filter(Boolean).sort((a, b) => a - b);
    if (!ids.length) { app._toast('還沒有勾選任何持有卡片'); return; }
    const body = { app: 'project-sekai-center', kind: 'cards-own', v: 1, srv: app.SRV || 'tw', at: new Date().toISOString(), n: ids.length, cards: ids, lv: app.lvAll ? app.lvAll() : {} };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(body)], { type: 'application/json' }));
    a.download = 'sekai-cards-own-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    app._toast(app.fmt('已匯出 {0} 張持卡', ids.length));
  };
  o.onRateJsonIn = e => {
    const f = e.currentTarget.files && e.currentTarget.files[0]; e.currentTarget.value = ''; if (!f) return;
    const fr = new FileReader();
    fr.onload = () => {
      let j = null; try { j = JSON.parse(fr.result); } catch (er) { app._toast('檔案不是有效的 JSON'); return; }
      let ids = null, lv = null;
      if (j && Array.isArray(j.cards)) { ids = j.cards; lv = j.lv; }
      else if (Array.isArray(j)) ids = j;
      else if (j && j.data && typeof j.data[app.CARD_KEY] === 'string') { ids = [...app.ownFromCode(j.data[app.CARD_KEY])]; app.ownFromCode(get(app.CARD_KEY) || ''); }   // 全站備份檔也認得
      ids = (ids || []).map(Number).filter(x => Number.isInteger(x) && x > 0 && x < 1e5);
      if (!ids.length) { app._toast('檔案裡沒有持卡資料'); return; }
      const cur = own(app).size;
      if (cur && !window.confirm(app.fmt('用檔案裡的 {0} 張取代目前的 {1} 張？（取代前的紀錄可以在收集率頁還原）', ids.length, cur))) return;
      put(app.CARD_KEY + '-prev', get(app.CARD_KEY) || '');
      app._own = new Set(ids); app.ownSave();
      // 檔案是外來的：只收「卡片編號 → 陣列」（lvAll 的格式）。以前整包 Object.assign，裡面有 __proto__ 或亂七八糟的鍵也照寫進等級表再存回 localStorage
      if (lv && typeof lv === 'object' && !Array.isArray(lv) && app.lvAll) { const L = app.lvAll(); Object.keys(lv).forEach(k => { if (/^\d{1,5}$/.test(k) && Array.isArray(lv[k])) L[k] = lv[k]; }); app.lvSave(); }
      app._toast(app.fmt('已匯入 {0} 張持卡', ids.length));
    };
    fr.readAsText(f);
  };
}

/* 抽卡模擬：歷史紀錄與歐非指數 */
function gsHist() { try { const a = JSON.parse(get(GS_KEY) || '[]'); return Array.isArray(a) ? a.filter(r => r && typeof r === 'object') : []; } catch (e) { return []; } }   // 混進 null 之類的壞紀錄時，下面讀 r.pulls 會丟例外、整個抽卡模擬頁的延伸欄位都不見
function gsVals(app, o, s) {
  const H = gsHist();
  const P = app._gs && app.gsEnsure ? (o.gsReady ? app.gsEnsure() : null) : null;
  const hi = r => (app.gsRank ? app.gsRank(r) : (r === 9 ? 4 : r)) >= 4;
  o.gsCanSave = !!(P && P.pulls > 0);
  o.onGsSave = () => {
    const Q = app.gsEnsure && app.gsEnsure(), g = app.gsCurrent && app.gsCurrent(); if (!Q || !Q.pulls) return;
    const r4 = Q.rates.filter(rt => hi(rt.r)).reduce((a, rt) => a + rt.rate, 0) / 100;
    const got = Object.keys(Q.tally).filter(k => hi(+k)).reduce((a, k) => a + Q.tally[k], 0);
    const rec = { t: Date.now(), gid: g ? g.id : 0, n: g ? (app.tl ? app.tl(g.name) : g.name) || '#' + g.id : '', srv: app.SRV || 'tw', pulls: Q.pulls, spent: (Q.spent || 0) + (Q.paid || 0), got4: got, exp4: +(Q.pulls * r4).toFixed(3), pu: Q.pkHits || 0, puN: Q.pick ? Q.pick.size : 0 };
    const all = [rec].concat(gsHist()).slice(0, GS_MAX); put(GS_KEY, JSON.stringify(all));
    app._toast(app.fmt('已存成紀錄（{0} 抽、★4 以上 {1} 張）', rec.pulls, rec.got4)); app.setState({ gsHV: Date.now() });
  };
  o.onGsHistClear = () => { if (!window.confirm('清掉這台裝置上的所有抽卡模擬紀錄？')) return; put(GS_KEY, '[]'); app.setState({ gsHV: Date.now() }); };
  o.onGsHistDel = e => { const t = +e.currentTarget.dataset.t; put(GS_KEY, JSON.stringify(gsHist().filter(r => r.t !== t))); app.setState({ gsHV: Date.now() }); };
  o.gsHasHist2 = H.length > 0;
  if (!H.length) return;
  const pulls = H.reduce((a, r) => a + r.pulls, 0), got = H.reduce((a, r) => a + r.got4, 0), exp = H.reduce((a, r) => a + r.exp4, 0);
  const idx = exp > 0 ? got / exp : 0;
  o.gsLuck = idx ? idx.toFixed(2) : '—';
  o.gsLuckTag = !exp ? '' : idx >= 1.25 ? '大歐' : idx >= 1.05 ? '偏歐' : idx > 0.95 ? '普通' : idx > 0.75 ? '偏非' : '大非';
  o.gsLuckNote = app.fmt('{0} 次紀錄共 {1} 抽：★4 以上抽到 {2} 張，照機率期望 {3} 張。指數 = 實際 ÷ 期望，1 是剛好平均，越高越歐。', H.length, app.n(pulls), got, exp.toFixed(1));
  o.gsHistRows = H.slice(0, 20).map(r => ({ t: String(r.t), when: new Date(r.t).toLocaleDateString() + ' ' + new Date(r.t).toTimeString().slice(0, 5), n: r.n || '—',
    line: app.fmt('{0} 抽 · ★4 以上 {1} 張（期望 {2}）', r.pulls, r.got4, (+r.exp4).toFixed(1)) + (r.puN ? app.fmt(' · PU {0} 張', r.pu) : ''),
    idx: r.exp4 > 0 ? (r.got4 / r.exp4).toFixed(2) : '—' }));
}
