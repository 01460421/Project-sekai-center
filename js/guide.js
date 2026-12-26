/* ---------- 新手導引：卡池「該抽哪個」、角色詳情的「新手推薦卡、怎麼拿到」與「從哪段劇情認識」、首頁「你上次看到這裡」 ----------
   js/gx.js 開站後才載這支（主程式沒有預算）。三塊都是畫在 React 不管的節點上：
   · 卡池列表：templates/gacha.html 留了一個空的 <div id="gd-gpick">，這裡填內容（React 不會動空元素的子節點）
   · 角色詳情：在彈窗（#dbPickDlg）的介紹文字後面插一段；換角色就重畫
   · 首頁：在「現在該做什麼」（新手模式）或主視覺後面插一張小卡
   資料全部是站上已經載好的（卡池表、卡片索引、活動資料、當期活動），讀不到的那一塊就不畫，不猜。
   文字是繁中，英日介面由 js/i18n.js 照詞典換（tools/i18n-strings.mjs 有收這支）。 */

const root = document.documentElement;
const LAST = 'sekai-last-seen', LAST_X = 'sekai-last-seen-x';
let APP = null, t = 0;
const D = 86400000;
// 畫面上的字：整句寫成一個字串常值（{0} 是執行時才填的數字），tools/i18n-strings.mjs 收到的就是 js/i18n.js 執行時查的那一句
const T = x => x, F = (x, ...a) => x.replace(/\{(\d)\}/g, (_, i) => a[+i]);
const esc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const get = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

const CSS = `
.gd-box{margin:0 0 14px;padding:14px 16px;border:1px solid var(--border);border-radius:var(--r-lg,16px);background:var(--card);box-shadow:var(--sh-xs)}
.gd-box:empty{display:none}
.gd-h{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;margin:0 0 8px}
.gd-h b{display:inline-flex;align-items:center;gap:9px;font-size:16px;font-weight:800;color:var(--ink,var(--text))}
.gd-h b::before{content:"";width:8px;height:20px;flex:none;border-radius:5px;background:var(--rainbow,var(--accent));background-size:400% 100%}
.gd-h span{font-size:12px;color:var(--text-3)}
.gd-ls{display:flex;flex-direction:column;gap:6px;margin:0;padding:0;list-style:none}
.gd-r{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:4px 10px;width:100%;padding:9px 11px;border:1px solid var(--border);border-radius:var(--r-md,12px);background:var(--card-2);color:var(--text);font:inherit;text-align:left;cursor:pointer}
.gd-r:hover{border-color:var(--border-2,var(--border))}
.gd-r:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.gd-tag{grid-row:span 2;align-self:start;padding:3px 9px;border-radius:var(--r-sm);font-size:11px;font-weight:800;white-space:nowrap}
.gd-n{min-width:0;font-size:13.5px;font-weight:700;color:var(--ink,var(--text));line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.gd-d{font-size:11.5px;font-weight:700;color:var(--text-3);white-space:nowrap;font-variant-numeric:tabular-nums}
.gd-s{grid-column:2/4;font-size:12px;line-height:1.55;color:var(--text-2)}
.gd-g .gd-d::after{content:"";display:inline-block;width:6px;height:6px;margin:0 2px 2px 7px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg)}
.gd-g [aria-expanded=true] .gd-d::after{transform:rotate(225deg);margin-bottom:-1px}
.gd-g>div:not([hidden]){display:flex;flex-wrap:wrap;gap:6px;padding:8px 0 4px}
.gd-g .gd-btn{gap:6px;text-align:left}
.gd-g small{flex:none;font-size:11px;color:var(--text-3)}
.gd-more{margin-top:8px;font-size:12.5px;color:var(--text-2)}
.gd-more summary{cursor:pointer;font-weight:700;color:var(--accent-deep,var(--accent));min-height:32px;display:flex;align-items:center}
.gd-more dl{display:grid;grid-template-columns:auto 1fr;gap:6px 10px;margin:6px 0 0}
.gd-more dt{font-weight:800;white-space:nowrap}
.gd-more dd{margin:0;line-height:1.6;color:var(--text-2)}
.gd-note{margin-top:8px;font-size:11.5px;color:var(--text-3);line-height:1.6}
.gd-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.gd-btn{display:inline-flex;align-items:center;min-height:36px;padding:0 13px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--ink,var(--text));font:inherit;font-size:12px;font-weight:700;cursor:pointer}
.gd-btn:hover{border-color:var(--border-2,var(--border))}
/* 角色詳情 */
.gd-ch{margin-top:14px}
.gd-ch h3{margin:0 0 8px;font-size:13px;font-weight:800;color:var(--ink,var(--text))}
.gd-ch h3+p{margin:-4px 0 8px;font-size:12px;color:var(--text-3);line-height:1.6}
.gd-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.gd-card{display:flex;gap:10px;align-items:flex-start;padding:8px;border:1px solid var(--border);border-radius:var(--r-md,12px);background:var(--card-2);color:var(--text);font:inherit;text-align:left;cursor:pointer}
.gd-card img{flex:none;width:56px;height:56px;border-radius:8px;object-fit:cover;background:var(--card)}
.gd-card>span{display:flex;flex-direction:column;align-items:flex-start;gap:3px;min-width:0}
.gd-card>span>span{display:flex;flex-wrap:wrap;gap:4px}
.gd-card b{font-size:12.5px;line-height:1.4;color:var(--ink,var(--text));display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.gd-card i{font-style:normal;justify-self:start;padding:1px 7px;border-radius:var(--r-pill);font-size:10.5px;font-weight:800;background:color-mix(in oklab,var(--accent) 16%,var(--card));color:var(--accent-deep,var(--accent))}
.gd-card small{font-size:11px;line-height:1.5;color:var(--text-3)}
.gd-cnt{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}
.gd-cnt span{padding:3px 9px;border:1px solid var(--border);border-radius:var(--r-pill);font-size:11.5px;color:var(--text-2)}
.gd-st{display:flex;flex-direction:column;gap:6px}
.gd-st button{display:flex;flex-direction:column;align-items:flex-start;gap:1px;padding:9px 12px;border:1px solid var(--border);border-radius:var(--r-md,12px);background:var(--card-2);color:var(--text);font:inherit;text-align:left;cursor:pointer}
.gd-st b{font-size:13px;color:var(--ink,var(--text))}
.gd-st small{font-size:12px;color:var(--text-3);line-height:1.5}
/* 首頁：你上次看到這裡 */
.gd-last{display:flex;align-items:center;gap:12px;margin:0 0 14px;padding:12px 12px 12px 14px}
.gd-last>svg{flex:none;width:22px;height:22px;color:var(--accent-deep,var(--accent))}
.gd-last>div{flex:1;min-width:0}
.gd-last small{display:block;font-size:11.5px;font-weight:700;color:var(--text-3)}
.gd-last b{display:block;font-size:14px;font-weight:800;color:var(--ink,var(--text));overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gd-last em{display:block;font-style:normal;font-size:12px;color:var(--text-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gd-last .gd-btn{flex:none;background:var(--cta);border-color:transparent;color:#fff}
.gd-x{flex:none;width:36px;height:36px;display:grid;place-items:center;border:none;border-radius:50%;background:none;color:var(--text-3);font:inherit;font-size:16px;cursor:pointer}
.gd-x:hover{background:var(--card-2)}
@media (max-width:480px){.gd-box{padding:12px 13px}.gd-cards{grid-template-columns:1fr}}
`;

/* ---------- 卡池：該抽哪個 ---------- */
// 類型的先後：越前面越值得新手先看（限定錯過要等很久；常駐、付費最後）
const ORDER = ['FES池', '普通限定池', 'World Link池', '新手池', '免費池', '生日池', '復刻限定池', '選角池', 'World Link支援池', '常駐池', '其他', '有償池', '禮物池'];
const FAQ_GACHA = '現在該抽哪個池';   // 教學大全「常見問題」那一則的題目
const TYPES = [['限定池', '普通限定池'], ['FES 池', 'FES池'], ['生日池', '生日池'], ['復刻池', '復刻限定池'], ['常駐池', '常駐池']];
function gpick() {
  const box = document.getElementById('gd-gpick'); if (!box) return;
  const s = APP.state, G = s.gachas || [];
  const key = G.length + '|' + (s.lang || '') + '|' + new Date().getHours() + '|' + (innerWidth <= 640 ? 1 : 0);
  if (box._k === key) return;
  box._k = key;
  if (!G.length) { box.innerHTML = ''; return; }
  const now = Date.now();
  const open = G.map(g => ({ g, a: APP.pd(g.s), b: APP.pd(g.e) }))
    .filter(x => x.a && x.b && x.a.getTime() <= now && x.b.getTime() + D > now && !(x.b.getFullYear() >= 2090 && x.g.t === '常駐池'))
    .sort((x, y) => (ORDER.indexOf(x.g.t) + 1 || 99) - (ORDER.indexOf(y.g.t) + 1 || 99) || x.b - y.b);
  const tw = APP.SRV !== 'jp', TIP = APP.GTIP || {};
  /* 同類型、同一天結束的池併成一列，建議只寫一次；手機最多 3 列（電腦 6 列），其餘用「看全部開放中」帶到下面的列表 */
  const grp = [], left = b => Math.max(1, Math.ceil((b.getTime() + D - now) / D)), chs = g => String(g.ch || '').split(/\s*[,，]\s*/).filter(Boolean);
  open.forEach(x => { const k = x.g.t + '|' + x.b.getTime(), h = grp.find(y => y.k === k); if (h) h.L.push(x); else grp.push({ k, L: [x] }); });
  const sub = xs => { const t = xs.filter(Boolean).map(x => '<span>' + esc(x) + '</span>').join('<br>'); return t ? '<span class="gd-s">' + t + '</span>' : ''; };
  const row = (g, name, day, xs) => { const tn = APP.tone(g.t);
    return '<span class="gd-tag" style="background:' + tn.bg + ';color:' + tn.fg + '">' + esc(tn.label) + '</span><span class="gd-n">' + esc(name) + '</span><span class="gd-d">' + day + '</span>' + sub(xs); };
  const btn = (g, html) => '<li><button type="button" class="gd-r" data-gid="' + esc(g.id) + '">' + html + '</button></li>';
  const max = innerWidth <= 640 ? 3 : 6;
  const rows = grp.slice(0, max).map(({ L }) => {
    const { g, b } = L[0], tip = TIP[APP.tone(g.t).label] || ['', ''], adv = tip[1] || tip[0] || '';   // 整句照 js/app.js 的 GTIP（英日介面才對得上詞典）
    const day = b.getFullYear() >= 2090 ? T('長期開放') : F('剩 {0} 天', left(b));
    if (L.length === 1) return btn(g, row(g, APP.gn(g.n), day, [chs(g).join('、'), adv]));
    const all = [...new Set([].concat(...L.map(x => chs(x.g))))];
    return '<li class="gd-g"><button type="button" class="gd-r" aria-expanded="false">' + row(g, all.length && all.length <= 6 ? all.join('、') : F('{0} 個卡池', L.length), day, [adv]) + '</button>'
      + '<div hidden>' + L.map(x => '<button type="button" class="gd-btn" data-gid="' + esc(x.g.id) + '">' + esc(APP.gn(x.g.n)) + (/復刻/.test(x.g.note || '') ? '<small>' + T('歷年復刻') + '</small>' : '') + '</button>').join('') + '</div></li>';
  });
  /* 14 天內要開始的 FES 池（沒有就看限定池）排在最上面：現在花不花水晶要先看得到 */
  const soon = G.map(g => ({ g, a: APP.pd(g.s) })).filter(x => x.a && x.a.getTime() > now && x.a.getTime() - now <= 14 * D && (x.g.t === 'FES池' || x.g.t === '普通限定池'))
    .sort((x, y) => (x.g.t === 'FES池' ? 0 : 1) - (y.g.t === 'FES池' ? 0 : 1) || x.a - y.a)[0];
  if (soon) rows.unshift(btn(soon.g, row(soon.g, APP.gn(soon.g.n), F('{0} 天後開始', Math.ceil((soon.a.getTime() - now) / D)), [chs(soon.g).join('、')])));
  const more = open.length ? '<div class="gd-acts" style="margin:8px 0 0"><button type="button" class="gd-btn" data-gnow="1">' + T('看全部開放中') + '</button></div>' : '';
  const legend = '<details class="gd-more"><summary>' + T('限定、FES、生日、復刻、常駐差在哪') + '</summary><dl>'
    + TYPES.map(([lb]) => '<dt>' + esc(lb) + '</dt><dd>' + esc(((TIP[lb] || [''])[0] || '').replace(/^[^：]+：/, '')) + '</dd>').join('') + '</dl>'
    + '<div class="gd-note">' + T('原則：喜歡的角色的限定卡 ＞ Fes ＞ 推角生日 ＞ 復刻、常駐；都沒有特別想要就存水晶。') + '</div></details>';
  const pred = tw && open.some(x => !x.g.mn) ? '<div class="gd-note">' + T('台服還沒公布的卡池日期是預測（照日服加一年），以遊戲內公告為準。') + '</div>' : '';
  box.innerHTML = '<div class="gd-h"><b>' + T('該抽哪個？') + '</b><span>' + (open.length ? F('開放中 {0} 個，依池型排序', open.length) : T('現在沒有開放中的卡池')) + '</span></div>'
    + (rows.length ? '<ul class="gd-ls">' + rows.join('') + '</ul>' : '<div class="gd-note">' + T('先存水晶，等喜歡的角色或 Fes。') + '</div>') + more
    + legend
    + '<div class="gd-acts"><button type="button" class="gd-btn" data-go="plan">' + T('存石規劃') + '</button><button type="button" class="gd-btn" data-go="gachasim">' + T('抽卡模擬') + '</button><button type="button" class="gd-btn" data-faq="' + FAQ_GACHA + '">' + T('常見問題') + '</button></div>' + pred;
}

/* ---------- 角色詳情：新手推薦卡、怎麼拿到；從哪段劇情認識 ---------- */
const UNIT_OF = cid => cid <= 4 ? 'ln' : cid <= 8 ? 'mmj' : cid <= 12 ? 'vbs' : cid <= 16 ? 'wxs' : cid <= 20 ? 'n25' : 'vs';
// 卡片索引的取得類別（data/cards-index.js 的 SUPPLY 順序）
const SUP = ['normal', 'birthday', 'term_limited', 'colorful_festival_limited', 'bloom_festival_limited', 'unit_event_limited', 'collaboration_limited'];
const HOW = {
  init: ['初始卡', '一開始就有'],
  shop: ['活動獎勵', '那一期活動用活動 P 或活動交換所換到，活動結束就換不到了'],
  normal: ['常駐', '一般招募隨時抽得到，有 PU 時機率更高，不怕錯過'],
  term_limited: ['期間限定', '只在限定池或之後的復刻池抽得到'],
  colorful_festival_limited: ['Fes 限定', '只在 Fes 池抽得到，不復刻'],
  bloom_festival_limited: ['Fes 限定', '只在 Fes 池抽得到，技能最強，不復刻'],
  unit_event_limited: ['WL 限定', '只在 World Link 期間的卡池抽得到'],
  birthday: ['生日卡', '角色生日前後的生日池，一年一次'],
  collaboration_limited: ['聯名限定', '聯名活動期間才拿得到'],
};
let chKey = '', shopIx = null, shopSrc = null;
function shopCards() {   // 卡 id → 活動 id（活動商店卡，來源 1）
  const ei = APP.state.evInfo; if (!ei || !ei.ev) return null;
  if (shopSrc === ei) return shopIx;
  shopSrc = ei; shopIx = new Map();
  ei.ev.forEach(e => (e[13] || []).forEach(c => { if (c[c.length - 1] === 1) shopIx.set(c[0], e[0]); }));
  return shopIx;
}
function howOf(r, shop) {
  if (r[2] === 1) return 'init';
  if (shop && shop.has(r[0])) return 'shop';
  return SUP[r[4]] || 'normal';
}
function charBlock() {
  const dlg = document.getElementById('dbPickDlg'), s = APP.state, pk = s.dbPick;
  const old = dlg && dlg.querySelector('.gd-ch');
  if (!dlg || !pk || pk.kind !== 'char' || s.page !== 'chars') { if (old) old.remove(); chKey = ''; return; }
  const cid = +pk.id, cards = (s.rateCards || []).filter(r => r[1] === cid && !(APP.cardFut && APP.cardFut(r[0])));
  if (!cards.length) { if (old) old.remove(); return; }
  if (!s.evInfo && APP.loadEvInfo) APP.loadEvInfo();
  const shop = shopCards(), ev = APP.eventOf ? APP.eventOf(s.live) : {}, now = Date.now();
  const key = cid + '|' + cards.length + '|' + (shop ? 1 : 0) + '|' + (s.gachas || []).length + '|' + (ev.id || '') + '|' + (s.lang || '');
  if (old && chKey === key && old.isConnected) return;
  chKey = key;
  const name = (APP.charShort && APP.charShort(cid)) || '';
  const newest = (list) => list.slice().sort((a, b) => b[0] - a[0])[0];
  const pick = [];
  // 1) 現在開放中的卡池有他：直接說是哪一池、剩幾天
  const nameRe = name ? new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) : null;
  const openG = (s.gachas || []).map(g => ({ g, a: APP.pd(g.s), b: APP.pd(g.e) }))
    .filter(x => x.a && x.b && x.a.getTime() <= now && x.b.getTime() + D > now && x.b.getFullYear() < 2090 && nameRe && nameRe.test(x.g.ch || '') && !/有償|禮物/.test(x.g.t))
    .sort((x, y) => (ORDER.indexOf(x.g.t) + 1 || 99) - (ORDER.indexOf(y.g.t) + 1 || 99))[0];
  // 2) 這期活動的活動獎勵卡是他：活動期間免費換得到
  const evShop = shop && ev.id ? cards.filter(r => shop.get(r[0]) === +ev.id) : [];
  const evOn = ev.id && (() => { const e = ev.aggregate_at || ev.closed_at || ev.end_at; return !e || new Date(e).getTime() > now; })();
  if (evOn && evShop.length) pick.push([newest(evShop), '這期活動', '這期活動就換得到，不用抽']);
  // 3) 最新的常駐 ★4：隨時抽得到；4) 最新的 Fes 卡：技能最強，但要等 Fes
  const norm4 = cards.filter(r => r[2] === 4 && howOf(r, shop) === 'normal');
  if (norm4.length) pick.push([newest(norm4), HOW.normal[0], HOW.normal[1]]);
  const fes = cards.filter(r => SUP[r[4]] === 'bloom_festival_limited');
  if (fes.length && pick.length < 3) pick.push([newest(fes), HOW.bloom_festival_limited[0], '技能最強；要等每 3 個月一次的 Fes 池']);
  const lim = cards.filter(r => SUP[r[4]] === 'term_limited');
  if (lim.length && pick.length < 3) pick.push([newest(lim), HOW.term_limited[0], HOW.term_limited[1]]);
  const cnt = {};
  cards.forEach(r => { const h = howOf(r, shop), lb = HOW[h][0]; cnt[lb] = (cnt[lb] || 0) + 1; });
  const RAR = { 1: '★1', 2: '★2', 3: '★3', 4: '★4', 9: '生日' };
  const tile = ([r, tag, why]) => '<button type="button" class="gd-card" data-card="' + r[0] + '"><img src="' + esc(APP.cardImg ? APP.cardImg(r[8], r[2]) : '') + '" alt="" loading="lazy" referrerpolicy="no-referrer">'
    + '<span><b>' + esc(APP.zh ? APP.zh(r[7]) : r[7]) + '</b><span><i>' + (window.SekaiRar ? window.SekaiRar.html(r[2], { t: 1 }) : esc(RAR[r[2]] || '')) + '</i><i>' + esc(tag) + '</i></span><small>' + esc(why) + '</small></span></button>';
  const gRow = openG ? '<button type="button" class="gd-r" data-gid="' + esc(openG.g.id) + '" style="margin-bottom:8px"><span class="gd-tag" style="background:' + APP.tone(openG.g.t).bg + ';color:' + APP.tone(openG.g.t).fg + '">' + esc(APP.tone(openG.g.t).label) + '</span>'
    + '<span class="gd-n">' + esc(APP.gn(openG.g.n)) + '</span><span class="gd-d">' + F('剩 {0} 天', Math.max(1, Math.ceil((openG.b.getTime() + D - now) / D))) + '</span><span class="gd-s">' + T('現在開放中，有這位角色的卡池') + '</span></button>' : '';
  const u = UNIT_OF(cid), un = ((APP.UNITS || {})[u] || {}).n || '';
  const story = u === 'vs'
    ? [['unit', '從你喜歡的團的主線開始', '虛擬歌手在每一團的主線都會出場'], ['self', '個人劇情', '一段短短的自我介紹'], ['ev', '登場的活動劇情', '用角色名列出相關的活動劇情']]
    : [['unit', F('主線劇情：{0}', un), '從第 1 話開始'], ['self', '個人劇情', '一段短短的自我介紹'], ['ev', '主演的活動劇情', '用角色名列出主演的活動劇情']];
  const html = '<h3>' + T('新手推薦卡、怎麼拿到') + '</h3><p>' + T('依站上的卡片資料挑的：先看現在拿得到的，再看隨時抽得到的。') + '</p>' + gRow
    + (pick.length ? '<div class="gd-cards">' + pick.slice(0, 3).map(tile).join('') + '</div>' : '')
    + '<div class="gd-cnt">' + Object.keys(cnt).map(k => '<span>' + esc(F('{0}：{1} 張', k, cnt[k])) + '</span>').join('') + '</div>'
    + '<h3 style="margin-top:14px">' + (name ? esc(F('從哪段劇情認識「{0}」', name)) : T('從哪段劇情認識')) + '</h3><div class="gd-st">'
    + story.map(([k, n, d]) => '<button type="button" data-st="' + k + '"><b>' + esc(n) + '</b><small>' + esc(d) + '</small></button>').join('') + '</div>';
  const el = old || document.createElement('section');
  el.className = 'gd-ch'; el.dataset.cid = String(cid); el.innerHTML = html;
  if (!old) {
    // 放在介紹文字後面、相關卡片前面；找不到介紹就接在資料表後面
    const txt = [...dlg.children].find(x => x.style && x.style.whiteSpace === 'pre-line') || [...dlg.querySelectorAll('.pk-row')].pop();
    const at = txt ? (txt.classList.contains('pk-row') ? txt.parentElement : txt) : null;
    if (at && at.parentElement === dlg) at.after(el); else dlg.appendChild(el);
  }
}
function storyGo(k, cid) {
  const name = (APP.charShort && APP.charShort(cid)) || '';
  APP.setState({ dbPick: null });
  if (k === 'unit') APP.go('story', { patch: { stTab: 'unit', stEvent: 0, dbq: '' } });
  else if (k === 'self') APP.go('story', { patch: { stTab: 'self', stEvent: 0, dbq: '' } });
  else APP.go('story', { patch: { stTab: 'event', stEvent: 0, dbq: name } });
}

/* ---------- 你上次看到這裡 ---------- */
const NO_REC = /^(home|hub\w*|account|settings|notices|admin|status|404|updates|whatsnew)$/;
let recU = '', recAt = 0;
function record() {
  const s = APP.state, p = s.page;
  if (!p || NO_REC.test(p) || s.cmdk || document.hidden) { recU = ''; return; }
  const u = location.pathname + location.search;
  if (u !== recU) { recU = u; recAt = Date.now(); return; }
  if (Date.now() - recAt < 3000) return;   // 停留 3 秒以上才算「看到這裡」，一路點過去的不記
  const P = (APP.PAGES || {})[p] || [p];
  const tEl = document.getElementById('dbPickTitle');
  const d = (s.rd && s.rd.title) || (tEl && tEl.textContent.trim()) || (s.page === 'tut' && s.tq ? F('搜尋「{0}」', s.tq) : '') || (s.page === 'tut' && s.tcat !== 'all' ? ((s.tutCats || []).find(c => c.id === s.tcat) || {}).name : '') || '';
  const cur = get(LAST);
  if (cur && cur.u === u && cur.d === d) { if (Date.now() - cur.at > 60000) set(LAST, Object.assign(cur, { at: Date.now() })); return; }
  set(LAST, { u, p, n: (APP.famLabel && APP.famLabel(p) !== P[0] ? APP.famLabel(p) + '・' : '') + P[0], d: String(d).slice(0, 60), at: Date.now() });
}
function ago(ms) {
  const m = Math.round(ms / 60000);
  if (m < 2) return T('剛剛');
  if (m < 60) return F('{0} 分鐘前', m);
  if (m < 1440) return F('{0} 小時前', Math.round(m / 60));
  return F('{0} 天前', Math.round(m / 1440));
}
function lastCard() {
  const s = APP.state, old = document.querySelector('.gd-last');
  const r = get(LAST), x = get(LAST_X);
  const ok = s.page === 'home' && r && r.u && r.at && Date.now() - r.at < 30 * D && x !== r.at && (APP.PAGES || {})[r.p];
  if (!ok) { if (old) old.remove(); return; }
  const key = r.at + '|' + (s.lang || '') + '|' + Math.floor(Date.now() / 60000);
  if (old && old._k === key) return;
  // 位置：新手模式放在「今天可以做的 3 件事」前面，衝榜模式放在主視覺後面
  const ph = document.querySelector('.sc-page .ph-ls');
  const hero = document.querySelector('.sc-page .se-hero');
  // 新手模式：「今天可以做的 3 件事」那張卡（.ph-ls 的上一層）前面；衝榜模式：主視覺後面（兩個都是首頁版面容器的直接子元素）
  const anchor = ph ? ph.parentElement : hero, before = !!ph;
  if (!anchor || !anchor.parentElement) { if (old) old.remove(); return; }
  const el = old || document.createElement('div');
  el.className = 'gd-box gd-last'; el._k = key;
  el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/></svg>'
    + '<div><small><span>' + T('你上次看到這裡') + '</span> · <span>' + esc(ago(Date.now() - r.at)) + '</span></small><b>' + esc(r.n) + '</b>' + (r.d ? '<em>' + esc(r.d) + '</em>' : '') + '</div>'
    + '<button type="button" class="gd-btn" data-resume="1">' + T('繼續看') + '</button><button type="button" class="gd-x" data-resume-x="1" aria-label="' + T('不用了') + '">✕</button>';
  if (before) { if (anchor.previousElementSibling !== el) anchor.before(el); }
  else if (anchor.nextElementSibling !== el) anchor.after(el);
}
function resume() {
  const r = get(LAST); if (!r || !r.u) return;
  try { history.pushState(null, '', r.u); window.dispatchEvent(new PopStateEvent('popstate', { state: null })); }
  catch (e) { APP.go(r.p); }
  setTimeout(() => { try { window.scrollTo({ top: 0 }); } catch (e) {} }, 50);
}

/* ---------- 掛上 ---------- */
function run() {
  t = 0;
  if (document.documentElement.classList.contains('cs-gaming')) return;   // 譜面模擬器全螢幕／遊玩中（html.cs-gaming）網站介面都藏起來了：先不掃，離開時 DOM 變動會再叫一次
  if (!APP || !APP.state) return;
  try { if (APP.state.page === 'gacha') gpick(); } catch (e) {}
  try { charBlock(); } catch (e) {}
  try { lastCard(); } catch (e) {}
}
const soon = () => { if (!t) t = setTimeout(run, 120); };

export function mount(app) {
  if (APP) return; APP = app;
  if (!document.getElementById('gd-css')) { const st = document.createElement('style'); st.id = 'gd-css'; st.textContent = CSS; document.head.appendChild(st); }
  document.addEventListener('click', e => {
    const tg = e.target && e.target.closest ? e.target : null; if (!tg) return;
    const g = tg.closest('.gd-box [data-gid], .gd-ch [data-gid]');
    if (g) { e.preventDefault(); APP.setState({ dbPick: null, gachaGid: g.dataset.gid }); return; }
    const gx = tg.closest('.gd-g>[aria-expanded]');   // 併成一列的卡池：展開各池
    if (gx) { const on = gx.getAttribute('aria-expanded') !== 'true'; gx.setAttribute('aria-expanded', String(on)); gx.nextElementSibling.hidden = !on; return; }
    if (tg.closest('.gd-box [data-gnow]')) { e.preventDefault(); APP.setState({ gLive: '', gq: '', gt: '', gu: 'all', gp: 1 }, () => { const el = document.getElementById('ga-top'); if (el) el.scrollIntoView({ block: 'start', behavior: APP._smooth ? APP._smooth() : 'auto' }); }); return; }
    const c = tg.closest('.gd-ch [data-card]');
    if (c) { e.preventDefault(); APP.setState({ dbPick: null }); APP.go('cards', { patch: { dbN: 48, dbPick: { kind: 'card', id: +c.dataset.card } } }); try { APP.loadCardParams && APP.loadCardParams(); } catch (er) {} return; }
    const st = tg.closest('.gd-ch [data-st]');
    if (st) { e.preventDefault(); storyGo(st.dataset.st, +(st.closest('.gd-ch').dataset.cid)); return; }
    const go = tg.closest('.gd-box [data-go]');
    if (go) { e.preventDefault(); APP.go(go.dataset.go); return; }
    const fq = tg.closest('.gd-box [data-faq]');
    if (fq) { e.preventDefault(); APP.go('tut', { patch: { tcat: 'faq', tq: '', tOpen: { ['faq::' + fq.dataset.faq]: 1 }, tutMore: false } }); return; }
    if (tg.closest('[data-resume]')) { e.preventDefault(); resume(); return; }
    if (tg.closest('[data-resume-x]')) { e.preventDefault(); const r = get(LAST); if (r) set(LAST_X, r.at); lastCard(); }
  });
  new MutationObserver(recs => {
    for (const r of recs) { const n = r.target; if (n.nodeType === 1 && n.closest && n.closest('.gd-box,.gd-ch')) continue; soon(); return; }
  }).observe(document.body, { childList: true, subtree: true });
  setInterval(() => { if (document.documentElement.classList.contains('cs-gaming')) return; try { record(); } catch (e) {} }, 2000);
  soon();
}
