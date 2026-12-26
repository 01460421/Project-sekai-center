/* ---------- 卡片詳情延伸：培育試算＋同期／同角色的卡（js/gx.js 開站後載這支；js/pg-db.js 有大小預算，不加在那裡） ----------
   做法同 js/mine.js：包住 app.renderVals，只在卡片詳情（dbPick.kind === 'card'）上加欄位與處理函式，模板在 templates/m-dbpick.html。
   · 培育試算：等級、專精 0–5、卡片劇情（前篇／後篇）、特訓的步進器，即時算三維與綜合力。
     各等級三維用 data/card-params(-jp).js（pg-db 打開卡片詳情時已經在載），專精與劇情加成用 data/team-power(-jp).js（組隊綜合力同一份）
   · 同一期活動／卡池的卡（同一天釋出的卡）、這個角色的其他卡：橫向捲動的縮圖列，點了直接換成那張卡
   培育所需素材：站上的資料檔沒有特訓／專精／劇情的素材表（team-power 只有加成值），所以不列。
   試算的值只記在記憶體（換一張卡就回到滿等、未培育），不寫進 state 結構與網址。 */

const DAY = 864e5;
const CSS = `
.cg-box{margin-top:12px;padding:11px 13px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card-2)}
.cg-hd{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:12px;font-weight:800;color:var(--ink);margin-bottom:6px}
.cg-hd span{font-weight:600;color:var(--text-3);font-size:11px}
.cg-rows{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:6px 16px}
.cg-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:36px;font-size:12px;color:var(--text-2);white-space:nowrap}
.cg-st{display:flex;align-items:center;gap:4px}
.cg-st b{min-width:74px;text-align:center;font-size:13px;color:var(--ink);font-family:var(--font-num)}
.cg-st button{width:32px;height:32px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--ink);font:inherit;font-size:16px;font-weight:800;line-height:1;cursor:pointer}
.cg-st button:disabled{opacity:.35;cursor:default}
.cg-st button:focus-visible,.cg-th:focus-visible,.cg-all:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.cg-sum{margin-top:8px;padding-top:8px;border-top:1px solid var(--border)}
.cg-sum .pk-lvg{margin-top:0}
.cg-tot{font-size:11px;color:var(--text-3);margin-top:6px;text-align:right}
.cg-sec{margin-top:14px}
.cg-sh{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;font-size:12px;font-weight:800;color:var(--ink)}
.cg-all{border:0;background:transparent;color:var(--accent-deep);font:inherit;font-size:12px;font-weight:700;cursor:pointer;padding:4px 0;white-space:nowrap}
.cg-strip{display:flex;gap:8px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:6px;scroll-snap-type:x proximity}
.cg-th{flex:0 0 84px;width:84px;padding:0;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);overflow:hidden;font:inherit;text-align:center;cursor:pointer;position:relative;scroll-snap-align:start}
.cg-th[aria-current="true"]{box-shadow:0 0 0 2px var(--accent)}
.cg-th img{width:100%;height:auto;aspect-ratio:1;object-fit:cover;display:block;background:var(--card-2)}
.cg-th span{display:block;font-size:11px;color:var(--text-2);padding:3px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cg-th i{position:absolute;top:3px;right:3px;padding:1px 5px;border-radius:var(--r-pill);background:rgba(10,14,28,.78);color:#ffd94d;font-size:10px;font-style:normal;font-weight:800}
/* 手機概要分頁：圖下已有「‹ 列表第 N 張 ›」，底部那組上一筆／下一筆不重複 */
@media (max-width:640px){#dbPickDlg[data-kind="card"][data-mt="sum"] .pn-nav{display:none}}
`;

export function mount(app) {
  if (!app || app.__cgOn || typeof app.renderVals !== 'function') return;
  app.__cgOn = true;
  try { const st = document.createElement('style'); st.id = 'cg-css'; st.textContent = CSS; document.head.appendChild(st); } catch (e) {}
  const rv = app.renderVals;
  app.renderVals = function () {
    const o = rv.apply(this, arguments);
    o.cgOn = false; o.cgRelOn = false;
    try { if (o.dbPickOpen && this.state.dbPick && this.state.dbPick.kind === 'card') extend(this, o, this.state); } catch (e) { if (window.__cgDbg) console.error(e); }
    return o;
  };
  try { app.setState({ cgV: 1 }); } catch (e) {}
}

/* 專精、劇情加成表：用到才載（失敗後 20 秒才再試，renderVals 每次重畫都會叫到這裡） */
function tp(app) {
  const k = app.SRV === 'jp' ? 'team-power-jp.js' : 'team-power.js';
  if (app._cgTp && app._cgTp.k === k) return app._cgTp.d;
  if (!app._cgTpP && Date.now() - (app._cgTpF || 0) > 20000) {
    app._cgTpP = import(window.scData(k)).then(m => { app._cgTp = { k, d: m.TP }; app._cgTpP = null; app.setState({ cgV: Date.now() }); })
      .catch(() => { app._cgTpP = null; app._cgTpF = Date.now(); });
  }
  return null;
}

const sum3 = t => t ? t[0] + t[1] + t[2] : 0;
const rarSt = (r, t) => window.SekaiRar ? window.SekaiRar.el(r, { all: 1, t }) : r === 9 ? '生日' : '★' + r;   // 縮圖角標：幾星就放幾顆（js/nameic.js 開站後就載了 js/rar.js）

function extend(app, o, s) {
  const id = s.dbPick.id, J = app.SRV !== 'jp' && app._cdJp, C = app._cdJpC;
  let cards = (J && C && C.a === s.rateCards && C.r) || s.rateCards || [];   // 台服模式的日服先行卡（pg-db 併進列表的那份）
  const r = cards.find(x => x[0] === id);
  if (!r) return;
  const X = s.cardX, ext = X && X.extra ? X.extra : {}, ex = ext[id];
  growth(app, o, s, r, ex);
  // 縮圖列與「查看全部 N」跟卡片列表一致：列表沒列的（日服先行、未上線）這裡也不列，看的這張本身例外
  cards = cards.filter(x => x[0] === id || ((s.cdJp || !J || !J.has(x[0])) && (s.cdFut || !app.cardFut(x[0]))));
  related(app, o, r, cards, ext);
}

/* ---------- 培育試算 ---------- */
function growth(app, o, s, r, ex) {
  const P = s.cardParams && s.cardParams[r[0]], T = tp(app);
  if (!ex || !P || !T) return;
  const L = P.map(x => app.cardParamList(x)), n = Math.max(L[0].length, L[1].length, L[2].length);
  if (!n) return;
  const id = r[0], rar = String(r[2]), canT = (r[2] === 3 || r[2] === 4) && (ex[5] || ex[6] || ex[7]);
  const cap = canT ? Math.min(n, ((T.lv || {})[rar] || [n])[0] || n) : n;   // 不特訓能升到幾級
  const mrT = (T.mr || {})[rar] || [], epT = (T.ep || {})[rar] || [], hasEp = epT.length > 1 && (T.noEp || []).indexOf(id) < 0;
  let g = app._cg;
  if (!g || g.id !== id) g = app._cg = { id, lv: n, mr: 0, ep: 0, tr: canT ? 1 : 0 };
  if (r[10] === 1 && canT) g.tr = 1;   // 取得即特訓後
  g.lv = Math.max(1, Math.min(n, g.lv)); g.mr = Math.max(0, Math.min(mrT.length ? mrT.length - 1 : 0, g.mr)); g.ep = hasEp ? Math.max(0, Math.min(2, g.ep)) : 0;
  if (!canT) g.tr = 0;
  else if (g.lv > cap) g.tr = 1;
  const at = (a, lv) => a[Math.min(lv, a.length) - 1] || 0;
  const base = [0, 1, 2].map(i => at(L[i], g.lv));
  const add = [0, 1, 2].map(i => (g.tr ? ex[5 + i] : 0) + ((mrT[g.mr] || [])[i] || 0) + (g.ep >= 1 ? (epT[0] || [])[i] || 0 : 0) + (g.ep >= 2 ? (epT[1] || [])[i] || 0 : 0));
  const v = base.map((x, i) => x + add[i]), tot = v[0] + v[1] + v[2];
  const maxAll = [0, 1, 2].map(i => at(L[i], n) + (canT ? ex[5 + i] : 0) + ((mrT[mrT.length - 1] || [])[i] || 0) + (hasEp ? ((epT[0] || [])[i] || 0) + ((epT[1] || [])[i] || 0) : 0));
  const EP = ['未讀', '已讀前篇', '前篇＋後篇'];
  const steps = [{ k: 'lv', l: '等級', v: 'Lv ' + g.lv + ' / ' + n, dec: g.lv > 1, inc: g.lv < n && (g.tr || g.lv < cap) }];
  if (canT) steps.push({ k: 'tr', l: '特訓', v: g.tr ? '已特訓' : '未特訓', dec: !!g.tr && g.lv <= cap && r[10] !== 1, inc: !g.tr });
  if (mrT.length > 1) steps.push({ k: 'mr', l: '專精（突破）', v: g.mr + ' / ' + (mrT.length - 1), dec: g.mr > 0, inc: g.mr < mrT.length - 1 });
  if (hasEp) steps.push({ k: 'ep', l: '卡片劇情', v: EP[g.ep], dec: g.ep > 0, inc: g.ep < 2 });
  o.cgOn = true;
  o.cgSteps = steps.map(x => Object.assign(x, { noDec: !x.dec, noInc: !x.inc }));
  o.cg = { perf: app.n(v[0]), tech: app.n(v[1]), stam: app.n(v[2]), total: app.n(tot),
    note: app.fmt('全部培育完的綜合力（不含畫布）{0}', app.n(maxAll[0] + maxAll[1] + maxAll[2])), noEp: hasEp ? '' : '這張卡沒有卡片劇情加成',
    hint: canT && !g.tr ? app.fmt('未特訓最高 Lv {0}', cap) : '' };
  o.onCgStep = e => {
    const d = e.currentTarget.dataset, c = app._cg; if (!c) return;
    const k = d.k, dd = +d.d || 0;
    c[k] = (+c[k] || 0) + dd;
    if (k === 'tr' && !c.tr && c.lv > cap) c.lv = cap;
    app.setState({ cgV: Date.now() });
  };
}

/* ---------- 同一期活動／卡池的卡、這個角色的其他卡 ---------- */
function related(app, o, r, cards, ext) {
  const id = r[0], rel = x => (ext[x[0]] || [])[1] || 0, r0 = rel(r);
  const th = x => ({ id: x[0], name: app.zh ? app.zh(x[7]) : x[7], rarSt: rarSt(x[2], 1), img: app.cardImg(x[8], x[2]) });
  const secs = [];
  if (r0) {
    const same = cards.filter(x => x[0] !== id && x[8] && rel(x) && Math.abs(rel(x) - r0) * 1000 < DAY).sort((a, b) => (b[2] % 9) - (a[2] % 9) || a[0] - b[0]);
    if (same.length) secs.push({ t: '同一期活動／卡池的卡', all: '', patch: '', list: same.slice(0, 24).map(th) });
  }
  const mine = cards.filter(x => x[1] === r[1]);
  const others = mine.filter(x => x[0] !== id && x[8]).sort((a, b) => rel(b) - rel(a) || b[0] - a[0]);
  if (others.length) {
    secs.push({ t: '這個角色的其他卡', all: app.fmt('查看全部 {0}', mine.length),
      patch: JSON.stringify({ cdChar: r[1], cdUnit: '', cdAttr: -1, cdRar: 0, cdSup: -1, cdSk: '', cdYr: 0, dbq: '' }), list: others.slice(0, 20).map(th) });
  }
  if (!secs.length) return;
  o.cgRelOn = true; o.cgRel = secs;
  o.onCgPick = e => {
    const nid = +e.currentTarget.dataset.id; if (!nid) return;
    app.setState({ dbPick: { kind: 'card', id: nid }, cardLv: 0, cdTrained: false });
    try { const dl = document.getElementById('dbPickDlg'); if (dl) dl.scrollTop = 0; } catch (er) {}
  };
}
