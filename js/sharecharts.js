/* ---------- 分享專區的圖表引擎（js/pg-sharezone.js 進頁才載） ----------
   每張圖＝一個 build(D) 算出 spec（純資料），再由下面 7 種版型畫到 canvas：chars（26 位角色）、bars（排行）、table、matrix（熱度表）、
   curve（曲線）、steps（教學步驟）、cal（生日月曆）。縮圖、預覽、下載是同一套畫法，只差縮放。
   數字全部從站上的 data/ 現算；規則類（天井、體力倍率、計分）跟計算中心、教學大全同一組值。
   台服／日服：D.srv 決定讀哪一份資料。圖片走官方素材庫，抓不到換鏡像，再抓不到就畫色塊，不擋出圖。 */
import '/js/rar.js?v=237d8eb4f5';   // 稀有度圖示（window.SekaiRar）
const W = 1600, PAD = 48;
const SANS = "'Noto Sans TC','PingFang TC','Hiragino Sans','Microsoft JhengHei',system-ui,sans-serif";
const TH = {
  light: { bg: '#f4f6fb', card: '#ffffff', alt: '#f8fafd', ink: '#17203a', sub: '#566180', line: '#dfe5f0', ac: '#08798a', acs: '#dff3f5', hi: '#b4235f', his: '#fde8f0' },
  dark: { bg: '#10172a', card: '#1a2338', alt: '#202a42', ink: '#eef2fb', sub: '#a9b4cf', line: '#2f3b57', ac: '#4fd0de', acs: '#173b49', hi: '#ff9cc0', his: '#4a2238' },
};
const UN = [['ln', 'Leo/need', '#4455dd', [1, 2, 3, 4]], ['mmj', 'MORE MORE JUMP！', '#5fa81f', [5, 6, 7, 8]], ['vbs', 'Vivid BAD SQUAD', '#d8175f', [9, 10, 11, 12]],
  ['wxs', 'Wonderlands×Showtime', '#e08600', [13, 14, 15, 16]], ['n25', '25時、Nightcord見。', '#884499', [17, 18, 19, 20]], ['vs', '虛擬歌手', '#1e9c8f', [21, 22, 23, 24, 25, 26]]];
const UK = { light_sound: 0, idol: 1, street: 2, theme_park: 3, school_refusal: 4, piapro: 5, ln: 0, mmj: 1, vbs: 2, wxs: 3, n25: 4, vs: 5 };
const unitOf = ch => UN[ch > 20 ? 5 : Math.floor((ch - 1) / 4)];
const AT = { cute: ['可愛', '#e0478a'], cool: ['帥氣', '#3f7de0'], pure: ['純真', '#4d9a2a'], happy: ['快樂', '#d98200'], mysterious: ['神秘', '#8450c4'] };
const ATK = ['cute', 'cool', 'pure', 'happy', 'mysterious'];
const EVT = { marathon: '馬拉松', cheerful_carnival: '嘉年華', world_bloom: 'World Link' };
const BD = { 1: '8/11', 2: '5/9', 3: '10/27', 4: '1/8', 5: '4/14', 6: '10/5', 7: '3/19', 8: '12/6', 9: '3/2', 10: '7/26', 11: '11/12', 12: '5/25', 13: '5/17', 14: '9/9', 15: '7/20', 16: '6/24', 17: '2/10', 18: '1/27', 19: '4/30', 20: '8/27', 21: '8/31', 22: '12/27', 23: '12/27', 24: '1/30', 25: '11/5', 26: '2/17' };
const BOOST = [1, 5, 10, 15, 20, 25, 27, 29, 31, 33, 35];
const n0 = v => Math.round(v).toLocaleString('en-US');
const wan = v => v == null ? '—' : v >= 1e8 ? (v / 1e8).toFixed(2) + ' 億' : v >= 1e4 ? (v / 1e4).toFixed(v >= 1e6 ? 0 : 1) + ' 萬' : n0(v);
const mmss = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');

/* ===== 資料 ===== */
export function makeData(app, srv) {
  const jp = srv === 'jp', sfx = jp ? '-jp' : '', c = {}, once = (k, f) => c[k] || (c[k] = f().catch(e => { delete c[k]; throw e; }));
  const mod = f => once(f, () => import(self.scData(f + '.js')));
  /* window.X = … 的資料檔：抓到就把全域還原，免得影響其他頁正在用的那一份 */
  const glob = (f, k) => once(f, () => (makeData.q = (makeData.q || Promise.resolve()).then(async () => {
    const G = makeData.g || (makeData.g = {}); if (G[f]) return G[f];
    const old = window[k]; delete window[k]; await import(self.scData(f + '.js')); G[f] = window[k]; if (old !== undefined) window[k] = old; return G[f];
  })));
  const D = {
    srv, jp, app,
    ch: id => (app.charShort ? app.charShort(id) : '') || '#' + id,
    sd: id => [new URL('/img/gx/sd_' + id + '.webp', location.origin).href],   // 本站有同一批 Q 版頭像（26 張）；素材站的兩個鏡像都沒有 chr_sp，以前每張先等一次 404
    card: (abn, tr) => [app.ASSET + '/thumbnail/chara/' + abn + '_' + (tr === false ? 'normal' : 'after_training') + '.webp'],
    jkt: j => [app.ASSET + '/music/jacket/' + j + '/' + j + '.webp'],
    at: k => [new URL('/' + app.attrIc(k), location.origin).href],
    un: i => [new URL('/img/unit/' + UN[i][0] + '.webp', location.href).href],
    day: ms => { const d = new Date(ms + (jp ? 9 : 8) * 36e5); return d.getUTCFullYear() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); },
    md: ms => { const d = new Date(ms + (jp ? 9 : 8) * 36e5); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); },
    /* 已實裝的卡：{ id, ch, rar, attr, sup, abn, name, t(釋出秒), sk, sk2, kind } */
    cards: () => once('cards', async () => {
      const [I, X] = await Promise.all([mod('cards-index' + sfx), mod('cards-extra' + sfx)]), now = Date.now() / 1000;
      return I.CARDS.map(r => { const x = X.CARD_EXTRA[r[0]]; return x && { id: r[0], ch: r[1], rar: r[2], attr: I.ATTRS[r[3]], kind: I.SUPPLY[r[4]], sup: r[5] >= 0 ? I.UNITS[r[5]] : '', name: r[7], abn: r[8], noImg: r[9] === 0, auto: r[10] === 1, t: x[1], sk: x[0], sk2: x[10] || 0, x }; })
        .filter(r => r && r.t <= now);
    }),
    songs: () => once('songs', async () => {
      const [S, B, O] = await Promise.all([mod('songs-index'), mod('song-bpm'), jp ? mod('official-levels-jp') : null]);
      return S.SONGS.filter(x => jp || !x.jp).filter(x => !(x.published > Date.now()) || jp).map(x => {
        const b = B.SONG_BPM[x.id], lv = Object.assign({}, x.lv), o = O && O.OFFICIAL_LV && O.OFFICIAL_LV[x.id];
        if (o) for (const d in lv) { const v = Array.isArray(o) ? null : o[d] != null ? o[d] : o[d.slice(0, 1)]; if (v != null && parseInt(v, 10)) lv[d] = parseInt(v, 10); }
        return { id: x.id, t: x.title, jkt: x.jkt, lv, nt: x.nt || {}, u: x.units, bpm: b ? b[0] : 0, lo: b ? b[1] : 0, hi: b ? b[2] : 0, len: b ? b[3] : 0 };
      });
    }),
    tp: () => once('tp', async () => { const [F, T, C] = await Promise.all([import(new URL('./teampow.js?v=ecf4c962fb', import.meta.url).href), mod('team-power' + sfx), mod('card-params' + sfx)]); return { F, P: T.TP, PAR: C.CARD_PARAMS }; }),
    metas: () => once('metas', async () => { const r = await fetch(app.GAMES_API + '/haruki/metas/' + srv + '/music_metas.json'); if (!r.ok) throw new Error('分數資料 ' + r.status); return r.json(); }),
    ev: () => mod('event-info' + sfx).then(m => m.EVENT_INFO),
    bd: () => glob('borders-db' + sfx, 'BORDERS_DB'), b30: () => glob('b30-consts', 'B30_CONSTS'),
    bill: () => once('bill', async () => { const B = await glob('billing' + sfx, 'BILLING_DATA'), now = Date.now(), M = 30 * 864e5;
      const ok = B.items.filter(x => x.pk && !x.exch && x.price > 0 && x.price < 9999 * (jp ? 99 : 1) && !(x.s && x.s > now) && !(x.e && x.e < now) && x.id !== 'mk.mycard.bpset2').map(x => ({ id: x.id, n: x.n + (!jp && /^mk\./.test(x.id) && !/官網|兌換券|交換券/.test(x.n) ? '（官網）' : ''), y: x.price, p: x.paid || 0, f: x.free || 0, k: x.pulls || 0, r: x.lim.r, lt: x.lim.t, v: x.lim.v, rv: x.lim.rv, e: x.e, d: x.d || '', t: x.t, tab: x.tab })).map(x => Object.assign(x, { q: (x.p + x.f) / 300 + x.k, once: x.lt === 'count' && x.r === 'none', soon: !!(x.e && x.e < now + M) }));
      for (let i = ok.length - 1; i >= 0; i--) { const a = ok[i]; if (a.lt === 'count' && ok.some(b => b !== a && b.n === a.n && b.y === a.y && b.p === a.p && b.f === a.f && b.lt !== 'count')) ok.splice(i, 1); }
      return { all: ok, passes: B.passes, u: jp ? '¥' : 'NT$' }; }),
    fc: () => mod('schedule-forecast').then(m => m.SCHED_FORECAST), sk: () => mod('skill-table').then(m => m.SKILL_TABLE), nts: () => mod('note-types').then(m => m.NOTE_TYPES),
    skd: () => mod('cards-extra' + sfx).then(m => m.SKILLS), bday: () => mod('bday-party' + sfx).then(m => m.BDAY),
  };
  return D;
}

/* ===== 26 位角色各自的最佳五張（挑戰 LIVE、綜合力） ===== */
const dec = s => { if (!s) return []; const i = s.indexOf(':'), o = [+s.slice(0, i)]; s.slice(i + 1).split(',').filter(Boolean).forEach(p => { const [d, n] = p.split('x'); for (let k = 0; k < (+n || 1); k++) o.push(o[o.length - 1] + +d); }); return o; };
const CFG_NOTE = D => D.jp ? '卡片全滿（特訓、劇情、畫布、專精 5、技能 4），區域道具與大門全滿、角色等級 100、玩偶 4%' : '卡片全滿（特訓、劇情、畫布、專精 5、技能 4），角色道具 Lv17、團體與屬性道具 Lv15、大門 Lv40、角色等級 100、玩偶 4%';
async function bestDecks(D, mode, tick) {
  D._best = D._best || {}; if (D._best[mode]) return D._best[mode];
  return (D._best[mode] = (async () => {
    const [{ F, P, PAR }, cards, metas] = await Promise.all([D.tp(), D.cards(), mode === 'score' ? D.metas() : null]);
    const cf = m => m.base_score + m.skill_score_solo.reduce((a, b) => a + b, 0) * 1.5, mt = metas && metas.reduce((a, m) => !a || cf(m) > cf(a) ? m : a, null); if (metas && !mt) throw new Error('找不到譜面的分數資料');
    const area = {}, gate = {}, doll = {}, rank = {};
    P.area.forEach(it => { const mx = it[5].length; area[it[0]] = D.jp ? mx : Math.min(mx, it[3] === 'char' ? 17 : 15); }); P.gates.forEach(g => { gate[g[1]] = g[3].length; });
    for (let i = 1; i <= 26; i++) { doll[i] = 4; rank[i] = 100; }
    const cfg = { area, gate, doll, rank }, out = {};
    const w = mt ? mt.skill_score_solo : [0, 0, 0, 0, 0, 0], ws = w.slice(0, 5).sort((a, b) => b - a), base = mt ? mt.base_score : 1;
    const val = (pw, sk) => { let b = 0, L = 0; for (let l = 0; l < 5; l++) { const v = base + (w[5] * sk[l] + sk.slice().sort((a, c) => c - a).reduce((s, q, i) => s + q * ws[i], 0)) / 100; if (v > b) { b = v; L = l; } } return [mt ? Math.floor(b * pw * 4) : pw, L]; };
    for (let ch = 1; ch <= 26; ch++) {
      const ms = cards.filter(c => c.ch === ch && (c.rar === 4 || c.rar === 9 || c.rar === 3)).map(c => { const p = PAR[c.id] || [], x = c.x;
        const m = { c: { id: c.id, ch, rar: c.rar, attr: c.attr, sup: c.sup, abn: c.abn, par: [dec(p[0]), dec(p[1]), dec(p[2])], tr: [x[5] || 0, x[6] || 0, x[7] || 0], sk: c.sk, sk2: c.sk2 }, lv: 0, trained: true, ep: true, canvas: true, mr: 5, sl: 4 };
        const oth = Object.assign({}, m, { c: Object.assign({}, m.c, { attr: c.attr === 'cute' ? 'cool' : 'cute' }) });
        m.pS = F.tpPower(P, [m, m, m, m, m], cfg).per[0].total; m.pM = F.tpPower(P, [m, m, m, m, oth], cfg).per[0].total; m.s = F.tpSkills(P, [m, m, m, m, m], rank)[0].v; m.src = c; return m; });
      const W1 = ws.reduce((a, b) => a + b, 0) / 5, ap = (m, k) => m[k] * (base * 5 + (mt ? (W1 * 5 + w[5] * .6) * m.s / 100 * 5 : 0));
      const pools = [[ms.slice().sort((a, b) => ap(b, 'pM') - ap(a, 'pM')).slice(0, 13), 'pM']];
      ATK.forEach(a => { const g = ms.filter(m => m.c.attr === a); if (g.length >= 5) pools.push([g.sort((x, y) => ap(y, 'pS') - ap(x, 'pS')).slice(0, 9), 'pS']); });
      const top = [];
      for (const [g, k] of pools) for (let a = 0; a < g.length - 4; a++) for (let b = a + 1; b < g.length - 3; b++) for (let c = b + 1; c < g.length - 2; c++) for (let d = c + 1; d < g.length - 1; d++) for (let e = d + 1; e < g.length; e++) {
        const t = [g[a], g[b], g[c], g[d], g[e]], pw = t.reduce((s, m) => s + m[k], 0), sk = mt ? F.tpSkills(P, t, rank).map(x => x.v) : [0, 0, 0, 0, 0], v = val(pw, sk)[0];
        if (top.length < 12 || v > top[top.length - 1][0]) { top.push([v, t]); top.sort((x, y) => y[0] - x[0]); if (top.length > 12) top.pop(); }
      }
      let best = null;
      for (const [, t] of top) { const pw = F.tpPower(P, t, cfg).total, sk = F.tpSkills(P, t, rank).map(x => x.v), [v, L] = val(pw, sk); if (!best || v > best.v) best = { v, pw, L, t, sk }; }
      if (best) { const o = best.t.map((m, i) => ({ c: m.src, sk: best.sk[i], lead: i === best.L })).sort((a, b) => b.lead - a.lead || b.sk - a.sk); out[ch] = { v: best.v, pw: best.pw, o }; }
      if (ch % 2 === 0) await new Promise(r => setTimeout(r)); if (tick) tick(ch);
    }
    if (mt) { const g = (await D.songs()).find(x => x.id === mt.music_id); out.song = (g ? g.t : '#' + mt.music_id) + ' ' + mt.difficulty.toUpperCase(); }
    return out;
  })().catch(e => { delete D._best[mode]; throw e; }));
}
const charRows = f => UN.flatMap(u => u[3]).map(ch => Object.assign({ ch }, f(ch)));   // 頭像（sd）由頁面補，見 buildSpec
const lvl = (rows, k) => { const s = rows.map(r => r[k]).filter(v => v != null).sort((a, b) => b - a), q = [s[Math.floor(s.length * .2)], s[Math.floor(s.length * .5)], s[Math.floor(s.length * .8)]]; rows.forEach(r => { r.tone = r[k] == null ? 0 : r[k] >= q[0] ? 3 : r[k] >= q[1] ? 2 : r[k] >= q[2] ? 1 : 0; }); return rows; };
const songRank = (D, list, vt, cfg) => Object.assign({ type: 'bars', cols: 2, rows: list.map(x => ({ img: D.jkt(x.s.jkt), t: x.s.t, s: x.sub, v: x.v, vt: vt(x), c: x.c })) }, cfg);
const DC = { append: '#a53fc4', master: '#8a35c9', expert: '#c92a52' };

/* ===== 圖表 ===== */
const B = {
  /* --- 卡片與組隊 --- */
  async challenge(D, tick) { const b = await bestDecks(D, 'score', tick); return { type: 'chars', n: 5, tag: b.song, rows: lvl(charRows(ch => b[ch] ? { v: b[ch].v, vt: n0(b[ch].v), items: b[ch].o.map(o => ({ img: D.card(o.c.abn, o.c.rar !== 9), l: o.sk + '%', hi: o.lead, at: D.at(o.c.attr) })) } : { vt: '—', items: [] }), 'v'), key: '粉色＝隊長', note: '右上角的譜面是該伺服器單人得分係數最高的一張；分數以全 PERFECT、技能發動順序最高的情況計算。' + CFG_NOTE(D) }; },
  async power(D, tick) { const b = await bestDecks(D, 'power', tick); return { type: 'chars', n: 5, rows: lvl(charRows(ch => b[ch] ? { v: b[ch].v, vt: n0(b[ch].v), items: b[ch].o.map(o => ({ img: D.card(o.c.abn, o.c.rar !== 9), r: o.c.rar, tr: 1, at: D.at(o.c.attr) })) } : { vt: '—', items: [] }), 'v'), note: CFG_NOTE(D) }; },
  async unitteam(D) { const t = (await D.sk())[D.srv], us = ['light_sound', 'idol', 'street', 'theme_park', 'school_refusal', 'piapro'];
    return { type: 'matrix', rows: us.map((u, i) => ({ t: UN[i][1], img: D.un(i), c: UN[i][2] })), cols: ATK.map(a => ({ t: AT[a][0], img: D.at(a), c: AT[a][1] })), v: us.map(u => ATK.map(a => (t.cells[u + ':' + a] || {}).m || null)), fmt: v => v.toFixed(2), note: '五張同團又同色、技能等級 4、角色等級 100 時的最高推隊倍率' }; },
  async unitbest(D) { const t = (await D.sk())[D.srv].unit, us = Object.keys(t);
    return { type: 'table', head: [['團體', 300], ['倍率', 170], ['隊伍（第一張是隊長）', 0]], rh: 150, rows: us.map(u => [{ t: UN[UK[u]][1], c: UN[UK[u]][2], b: 1 }, { t: t[u].m.toFixed(2), b: 1, z: 44 }, { imgs: t[u].deck.map(c => [D.card(c.jkt, c.r !== 9), c.v + '%']) }]), note: '同團、不限顏色；技能等級 4、角色等級 100' }; },
  async wait(D) { const cs = (await D.cards()).filter(c => c.rar === 4), now = Date.now() / 1000; return { type: 'bars', cols: 2, rows: charRows(ch => { const l = cs.filter(c => c.ch === ch).sort((a, b) => b.t - a.t)[0], d = Math.floor((now - l.t) / 86400); return { img: D.card(l.abn), t: D.ch(ch), s: l.name + ' · ' + D.day(l.t * 1000), v: d, vt: d + ' 天', c: unitOf(ch)[2] }; }).sort((a, b) => b.v - a.v), note: '距離上一張 ★4 實裝的天數' }; },
  async fes(D) { const cs = (await D.cards()).filter(c => c.rar === 4 && /festival/.test(c.kind) && !c.noImg); return { type: 'chars', n: 5, rows: charRows(ch => { const l = cs.filter(c => c.ch === ch).sort((a, b) => b.t - a.t); return { vt: l.length + ' 張', items: l.slice(0, 5).map(c => ({ img: D.card(c.abn), l: /bloom/.test(c.kind) ? '絢爛' : '七彩', hi: /bloom/.test(c.kind), at: D.at(c.attr) })) }; }), key: '粉色＝絢爛慶典', note: '由新到舊，最多列 5 張' }; },
  async skills(D) { const [cs, S] = await Promise.all([D.cards(), D.skd()]), m = {}; cs.filter(c => c.rar === 4).forEach(c => [c.sk, c.sk2].forEach(k => { if (k) m[k] = (m[k] || 0) + 1; }));
    const fill = id => S[id] ? app4(D, S[id]) : '';
    return { type: 'table', head: [['技能（等級 4）', 0], ['★4 張數', 180, 'r']], rh: 96, rows: Object.keys(m).sort((a, b) => m[b] - m[a]).slice(0, 18).map(k => [{ t: fill(k), wrap: 2, z: 25 }, { t: String(m[k]), b: 1, z: 34 }]), note: '「…」的數值依編組或角色等級而定；一張卡有特訓前後兩種技能時各計一次' }; },
  /* --- 歌曲 --- */
  async apphard(D) { return hard(D, 'append'); }, async mashard(D) { return hard(D, 'master'); },
  async masnote(D) { return notes(D, 'master'); },
  async density(D) { return dens(D, 'master'); },
  async short(D) { const l = (await D.songs()).filter(s => s.len > 0).sort((a, b) => a.len - b.len).slice(0, 30).map(s => ({ s, v: 1 / s.len, len: s.len, sub: 'EXPERT ' + (s.lv.expert || '—') + ' · MASTER ' + (s.lv.master || '—') })); return songRank(D, l, x => mmss(x.len), { note: '遊戲內歌曲長度，不含讀取與結算' }); },
  async easymas(D) { return easy(D, 'master'); }, async easyapp(D) { return easy(D, 'append'); },
  async evrate(D) { const [ss, M] = await Promise.all([D.songs(), D.metas()]), by = {}; M.forEach(m => { if (m.difficulty === 'expert') by[m.music_id] = m; });
    const l = ss.filter(s => by[s.id]).map(s => { const m = by[s.id]; return { s, v: m.event_rate, len: m.music_time, sub: mmss(m.music_time) + ' · EXPERT ' + s.lv.expert }; }).sort((a, b) => b.v - a.v || a.len - b.len).slice(0, 30); return songRank(D, l, x => x.v + '%', { note: '活動 P 的歌曲係數（100% 為基準）；係數一樣時短的排前面' }); },
  /* --- 活動 --- */
  async upcoming(D) { const F = await D.fc(), now = Date.now();
    const l = F.evFuture.filter(e => e[4] > now && e[1]).slice(0, 14); return { type: 'table', head: [['期', 110], ['活動', 0], ['類型', 200], ['預計期間', 330]], rows: l.map(e => { const inf = F.evInfo[e[0]]; return [String(e[0]), { t: e[1], b: 1, s: inf && AT[inf[0]] ? AT[inf[0]][0] : '' }, EVT[e[2]] || e[2], D.md(e[3]) + '～' + D.md(e[4])]; }), note: '依日服日期加一年推算，實際以官方公告為準' }; },
  async nowbonus(D) { const E = (await D.ev()).ev, now = Date.now(), e = E.find(x => x[5] <= now && now <= x[7]) || E.filter(x => x[5] > now)[0] || E[E.length - 1];
    return { type: 'steps', head: '第 ' + e[0] + ' 期　' + e[1], img: 1, items: [{ t: '期間', b: D.day(e[5]) + ' ～ ' + D.day(e[7]) }, { t: '類型', b: EVT[e[2]] || e[2] }, { t: '加成屬性', b: AT[e[11]] ? AT[e[11]][0] : '全屬性' }, { t: '加成角色', b: [...new Set(e[12].map(x => x[0]))].map(D.ch).join('、') || '—' }], cards: e[13].map(c => ({ img: D.card(c[4], c[2] >= 3 && c[2] !== 9), l: c[6] ? '+' + c[6] + '%' : '', r: c[2], tr: c[2] >= 3 && c[2] !== 9, n: D.ch(c[1]) })), note: e[13].length ? '標示百分比的是當期卡片的額外加成，專精另計；標示星級的沒有額外加成' : '' }; },
  async borders(D) { const b = await D.bd(), T = [1, 10, 100, 500, 1000, 5000], ix = T.map(t => b.tiers.indexOf(t)), l = b.borders.filter(x => x.t[ix[2]]).slice().sort((a, c) => c.id - a.id).slice(0, 15); return { type: 'table', head: [['期', 90], ['活動', 0], ...T.map(t => ['T' + t, 160, 'r'])], rows: l.map(x => [String(x.id), { t: x.name, b: 1, s: (x.unit === '/' ? '混合' : x.unit) + ' · ' + x.days + ' 天' }, ...ix.map(i => ({ t: wan(x.t[i]), b: i === ix[2] }))]), rh: 82, note: '活動結算時各名次的活動 P' }; },
  async t100(D) { return top(D, 100); },
  async wlborders(D) { const b = await D.bd(), T = [1, 10, 100, 500, 1000, 5000], ix = T.map(t => b.wlTiers.indexOf(t)); const l = b.wl.filter(x => x.t[ix[2]]).slice(-22).reverse(); return { type: 'table', head: [['章節', 0], ['輪次', 130], ...T.map(t => ['T' + t, 175, 'r'])], rows: l.map(x => [{ t: x.name, b: 1, s: x.unit + ' · ' + x.days + ' 天' }, x.round, ...ix.map(i => ({ t: wan(x.t[i]), b: i === ix[2] }))]), rh: 82, note: 'World Link 章節結算時各名次的活動 P' }; },
  async rewards(D) { const I = await D.ev(), e = I.ev.filter(x => x[2] === 'marathon' && x[5] <= Date.now()).pop(), R = (I.rw[e[14]] || []).reduce((a, r) => { const q = a[a.length - 1], k = JSON.stringify(Object.assign({}, ...r[2].map(it => { const [t, x, n] = I.it[it]; return t === 'honor' ? { h: 1 } : t === 'jewel' ? { j: n } : t === 'skill_practice_ticket' ? { ['k' + x]: n } : {}; }))); if (q && q.k === k && q[1] + 1 === r[0]) q[1] = r[1]; else { const z = [r[0], r[1], r[2]]; z.k = k; a.push(z); } return a; }, []); const f = it => { const [t, , q] = I.it[it]; return t === 'jewel' ? { j: q } : t === 'skill_practice_ticket' ? { k: (I.tk[I.it[it][1]] || '技能升級譜') + ' ×' + q } : t === 'honor' ? { h: 1 } : {}; };
    return { type: 'table', head: [['名次', 420], ['水晶', 260, 'r'], ['技能升級譜', 0], ['稱號', 140]], rows: R.slice(0, 26).map(r => { const o = Object.assign({}, ...r[2].map(f)); return [{ t: r[0] === r[1] ? '第 ' + n0(r[0]) + ' 名' : n0(r[0]) + ' ～ ' + n0(r[1]) + ' 名', b: 1 }, o.j ? n0(o.j) : '—', o.k || '—', o.h ? '有' : '—']; }), note: '第 ' + e[0] + ' 期「' + e[1] + '」的排名獎勵' }; },
  /* --- 抽卡 --- */
  async curve() { const P = [['指定 PU（0.4%）', .004, '#d8175f'], ['任一 ★4・一般池（3%）', .03, '#3f7de0'], ['任一 ★4・Fes（6%）', .06, '#e08600']]; return { type: 'curve', max: 300, step: 50, lines: P.map(p => ({ t: p[0], c: p[2], f: n => 1 - Math.pow(1 - p[1], n) })), marks: [[100, .004], [200, .004], [300, .004]].map(([n, p]) => ({ x: n, l: Math.round((1 - Math.pow(1 - p, n)) * 100) + '%', li: 0 })), note: '至少抽到一張的機率；未計入十連保底與天井兌換' }; },
  async pulls() { const T = [50, 80, 90, 95], R = [['指定 PU ★4', .004], ['兩張 PU 任一', .008], ['三張 PU 任一', .012], ['任一 ★4（一般池）', .03], ['任一 ★4（Fes）', .06]]; return { type: 'table', head: [['想抽到', 0], ...T.map(t => [t + '% 機率', 230, 'r'])], rh: 100, rows: R.map(r => [{ t: r[0], b: 1, s: '每抽 ' + +(r[1] * 100).toFixed(1) + '%' }, ...T.map(t => { const n = Math.ceil(Math.log(1 - t / 100) / Math.log(1 - r[1]) - 1e-9); return { t: n + ' 抽', b: 1, s: wan(n * 300) + '水晶' }; })]), note: '單抽 300 水晶；300 抽可用貼紙直接換一張（天井）' }; },
  async gachas(D) { const F = await D.fc(), now = Date.now(), l = F.gaFuture.filter(g => g[2] === 'ceil' && g[5] > now).slice(0, 16);
    return { type: 'table', head: [['卡池', 0], ['預計期間', 300], ['機率提升卡', 570]], rh: 112, rows: l.map(g => [{ t: g[1], b: 1, wrap: 2, z: 25 }, D.md(g[4]) + '～' + D.md(g[5]), { imgs: (g[6] || []).slice(0, 5).map(c => [D.card(c[3], c[2] >= 3 && c[2] !== 9)]) }]), note: '依日服日期加一年推算，實際以官方公告為準' }; },
  /* --- 養成 --- */
  async area(D) { const { P } = await D.tp(), a = P.area.find(x => x[3] === 'char'), u = P.area.find(x => x[3] === 'unit'), t = P.area.find(x => x[3] === 'attr'), mx = a[5].length, rows = []; for (let i = 0; i < mx; i++) rows.push([{ t: 'Lv ' + (i + 1), b: 1 }, a[5][i] + '%', u[5][i] != null ? u[5][i] + '%' : '—', u[6][i] != null ? u[6][i] + '%' : '—', t[5][i] != null ? t[5][i] + '%' : '—', t[6][i] != null ? t[6][i] + '%' : '—']);
    return { type: 'table', head: [['等級', 0], ['角色道具', 230, 'r'], ['團體道具', 230, 'r'], ['全隊同團', 230, 'r'], ['屬性道具', 230, 'r'], ['全隊同色', 230, 'r']], rh: 60, rows, note: '單一道具的加成；同一位角色或團體有多個道具時相加' }; },
  async growth(D) { const { P } = await D.tp(), R = [1, 2, 3, 9, 4], s = a => a ? a[0] + a[1] + a[2] : 0; return { type: 'table', head: [['稀有度', 0], ['前篇', 210, 'r'], ['後篇', 210, 'r'], ['專精每級', 230, 'r'], ['專精 5', 210, 'r'], ['畫布', 210, 'r']], rh: 84, rows: R.map(k => [{ r: k }, '+' + n0(s(P.ep[k][0])), '+' + n0(s(P.ep[k][1])), '+' + n0(s(P.mr[k][1])), '+' + n0(s(P.mr[k][5])), '+' + n0(s(P.canvas[k]))]), note: '三維合計增加的綜合力，未含區域道具等加成' }; },
  async boost() { return { type: 'table', head: [['用幾個火', 0], ['獎勵倍率', 330, 'r'], ['每個火平均', 330, 'r'], ['比前一格多', 330, 'r']], rows: BOOST.map((v, i) => [{ t: i + ' 火', b: 1 }, { t: '×' + v, b: 1, z: 34 }, i ? '×' + (v / i).toFixed(2) : '—', i ? '+' + (v - BOOST[i - 1]) : '—']), note: '第 1 個火多 4 倍，第 2～5 個每個多 5 倍，第 6 個起每個多 2 倍；火每 30 分鐘回 1 個，最多 10 個' }; },
  async birthdays(D) { return { type: 'cal', months: Array.from({ length: 12 }, (_, m) => Object.keys(BD).filter(c => +BD[c].split('/')[0] === m + 1).sort((a, b) => +BD[a].split('/')[1] - +BD[b].split('/')[1]).map(c => ({ d: BD[c].split('/')[1], n: D.ch(+c), img: D.sd(+c), c: unitOf(+c)[2] }))) }; },
  async bdparty(D) { const b = await D.bday(), p = b.parties[b.parties.length - 1], per = p[7], T = [3, 13, 33, 83, 150, 200, 283, 400], K = [[0, '沒有加成卡'], [15, '往年 1 張'], [50, '當年'], [65, '當年＋往年 1 張']]; return { type: 'table', head: [['慶典之花', 0], ...K.map(k => ['+' + k[0] + '%', 280, 'r'])], rh: 82, rows: T.map(n => [{ t: n + ' 朵', b: 1 }, ...K.map(k => ({ t: n0(Math.ceil(n * per / (100 + k[0]))) }))]), note: '要倒的露水數；' + K.slice(1).map(k => '+' + k[0] + '%＝' + k[1] + (k[0] === 50 ? '生日卡' : '')).join('、') }; },
  /* --- 活動：時數、加成、車隊倍率 --- */
  async hours(D) { const b = await D.bd(), T = [50, 100, 200, 500, 1000, 5000], S = [50, 100, 150, 200, 300], l = b.borders.filter(x => x.t[b.tiers.indexOf(100)] && x.unit !== '終章').sort((a, c) => c.id - a.id).slice(0, 10), md = i => { const v = l.map(x => x.t[i]).filter(Boolean).sort((a, c) => a - c), n = v.length; return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2; }, dy = l.reduce((a, x) => a + x.days, 0) / l.length;
    return { type: 'table', head: [['名次', 180], ['近 10 期中位數', 280, 'r'], ...S.map(v => ['時速 ' + v + ' 萬', 0, 'r'])], rh: 104, rows: T.map(t => { const v = md(b.tiers.indexOf(t)); return [{ t: 'T' + t, b: 1, z: 34 }, { t: wan(v), b: 1 }, ...S.map(k => { const h = v / (k * 1e4); return { t: (h < 10 ? h.toFixed(1) : n0(h)) + ' 小時', b: 1, s: '每天 ' + (h / dy).toFixed(1) + ' 小時' }; })]; }), note: '時數＝結算活動 P ÷ 時速。取第 ' + l[l.length - 1].id + '～' + l[0].id + ' 期的結算分數，平均每期 ' + dy.toFixed(1) + ' 天；不含 World Link 與終章' }; },
  async bonusq() { const M = [10, 12.5, 15, 17.5, 20, 25], R = [['角色符合、屬性符合、當期 ★4', 70], ['角色符合、屬性符合', 50], ['角色符合、當期 ★4', 45], ['只有角色符合', 25], ['只有屬性符合', 25], ['都不符合', 0]]; return { type: 'table', head: [['★4 卡片條件', 0], ...M.map((_, i) => ['專精 ' + i, 165, 'r'])], rh: 92, rows: R.map(r => [{ t: r[0], b: 1 }, ...M.map(m => '+' + (r[1] + m) + '%')]), note: '單張卡的活動加成，五張相加。角色 +25%、屬性 +25%、當期 ★4 +20%；專精 0～5 級為 10／12.5／15／17.5／20／25%。生日卡專精為 5／7／9／11／13／15%，★3 每級 +1%。適用馬拉松與嘉年華，World Link 另計' }; },
  async rate(D) { const [M, ss] = await Promise.all([D.metas(), D.songs()]), P = 35e4, pick = [[74, 'expert'], [226, 'expert']].map(([i, d]) => ({ m: M.find(m => m.music_id === i && m.difficulty === d), s: ss.find(x => x.id === i) })).filter(x => x.m && x.s), sc = (m, r) => Math.floor((m.base_score + m.fever_score * .5 + m.skill_score_multi.reduce((a, b) => a + b, 0) * (r - 1)) * P * 4);
    return { type: 'table', head: [['倍率', 0], ['實效值', 200, 'r'], ...pick.flatMap(x => [[x.s.t + ' ' + x.m.difficulty.toUpperCase(), 330, 'r'], ['與 3.70 相比', 190, 'r']])], rh: 66, rows: [3, 3.2, 3.4, 3.5, 3.6, 3.65, 3.7, 3.71, 3.75, 3.8, 3.82, 3.88].map(r => [{ t: r.toFixed(2), b: 1, z: 34 }, Math.round((r - 1) * 100) + '%', ...pick.flatMap(x => { const v = sc(x.m, r), o = (v / sc(x.m, 3.7) - 1) * 100; return [{ t: n0(v), b: 1 }, { t: (o > 0 ? '+' : '') + o.toFixed(1) + '%', c: r === 3.7 ? '' : o > 0 ? '#1e8f5a' : '#c9405a' }]; })]), note: '倍率＝1＋實效值；實效值＝隊長技能＋其他四人合計 ÷ 5。以綜合力 35 萬、全 PERFECT、六次技能都用同一倍率計算的多人 LIVE 分數，不含活躍加分' }; },
  /* --- 抽卡：存石時間表（預設收入同存石規劃頁） --- */
  async saving(D) { const F = await D.fc(), now = Date.now(), ev = F.evFuture.map(e => e[3]).filter(t => t > now), l = F.gaFuture.filter(g => g[2] === 'ceil' && g[3] !== 'birthday' && g[3] !== 'rerun' && g[4] > now).slice(0, 18), inc = t => { const d = (t - now) / 864e5; return d * 40 + ev.filter(e => e <= t).length * 1500 + Math.floor(d / 30) * 800; };
    return { type: 'table', head: [['卡池', 0], ['預計開始', 170], ['還有', 150, 'r'], ['免費收入累積', 270, 'r'], ['加購 BASIC 月卡', 270, 'r']], rh: 84, rows: l.map(g => { const d = Math.floor((g[4] - now) / 864e5), f = inc(g[4]), c = f + (Math.floor(d / 30) + 1) * 360 + Math.min(d, 30 * (Math.floor(d / 30) + 1)) * 50; return [{ t: g[1], b: 1 }, D.md(g[4]), d + ' 天', { t: Math.floor(f / 300) + ' 抽', b: 1, s: n0(f) + ' 顆' }, { t: Math.floor(c / 300) + ' 抽', b: 1, s: n0(c) + ' 顆' }]; }), note: '從 0 顆開始、中途不抽。免費收入以每天 40、每期活動 1,500、每 30 天 800 顆估算；月卡以官網兌換券每 30 天付費 360 顆加每天 50 顆計算。日期依日服加一年推算' }; },
  /* --- 養成：豆森素材 --- */
  async gather() { const A = '最初的草地', S = '心願的沙灘', L = '繽紛的花田', O = '被遺忘之地', X = [['心願木材', '砍樹', 'ASL'], ['沉重木材', '砍闊葉樹', 'A'], ['輕木材', '砍針葉樹', 'L'], ['黏黏的樹液', '砍熱帶樹', 'S'], ['夕桐', '黃昏時的夕桐樹', 'ASL'], ['心願小石子', '敲岩石', 'ASLO'], ['銅', '敲銅礦石', 'AO'], ['鐵', '敲鐵礦石', 'LO'], ['黏土', '敲岩石', 'ALO'], ['純淨玻璃', '敲玻璃石', 'SO'], ['閃耀石英', '敲水晶石，夜晚較易發現', 'ASLO'], ['鑽石', '敲礦石，機率極低', 'ASLO'], ['螺絲、釘子、塑膠、馬達、電池、燈、電路板', '開工具箱', 'ASO'], ['蓬鬆棉花', '摘植物', 'A'], ['柔順亞麻', '摘植物', 'L'], ['花瓣', '摘花朵', 'L'], ['四葉幸運草', '摘植物，雨天較易發現', 'AL'], ['嶄新的音色', '在被遺忘之地細聽', 'O'], ['天藍色海玻璃', '夏日', 'ASLO'], ['月光石', '滿月之夜', 'ASLO'], ['流星碎片', '流星雨之夜', 'ASLO'], ['雪的結晶', '雪天', 'ASLO'], ['雷光石', '雷雨天', 'ASLO'], ['彩虹琉璃珠', '彩虹日', 'ASLO'], ['蓬鬆的雲層', '多雲天', 'ASLO']];
    return { type: 'table', head: [['素材', 0], ['取得方式', 380], [A, 165], [S, 165], [L, 165], [O, 165]], rh: 62, rows: X.map(r => [{ t: r[0], b: 1 }, r[1], ...'ASLO'.split('').map(k => r[2].includes(k) ? { t: '有', b: 1, c: '#1e8f5a' } : '—')]), note: '依遊戲內素材說明整理；天氣限定素材只在對應天氣出現' }; },
  /* --- 課金 --- */
  async payrank(D) { const { all, u } = await D.bill(), l = all.filter(x => x.q > 0 && !/pass/.test(x.t)).map(x => Object.assign({ a: x.y / x.q }, x)).sort((a, b) => a.a - b.a).slice(0, 26); return { type: 'table', head: [['商品', 0], ['價格', 170, 'r'], ['付費水晶', 170, 'r'], ['免費水晶', 170, 'r'], ['換算抽數', 170, 'r'], ['每抽', 170, 'r'], ['限購', 210, 'r']], rh: 60, rows: l.map(x => [{ t: x.n, b: 1 }, u + n0(x.y), n0(x.p), n0(x.f), x.q.toFixed(1), { t: u + x.a.toFixed(1), b: 1 }, limT(x)]), note: '每抽＝價格 ÷（水晶合計 ÷ 300＋招募券）。只計水晶與招募券，其他內容物不列入；不含通行證' }; },
  async paypass(D) { const { all, passes, u } = await D.bill(), day = x => { const m = /30日間クリスタル\(無償\)×(\d+)/.exec(x.d); if (D.jp) return m ? [+m[1], 30] : [0, 0]; if (x.id === 17) return [50, 14]; const k = /BASIC/.test(x.n) ? 1 : /PRECIOUS/.test(x.n) ? 3 : 0; return k && passes.v2Daily[k] ? [passes.v2Daily[k], 30] : [0, 0]; };
    const l = all.filter(x => /pass/.test(x.t) || /パスセット|通行證組合包/.test(x.n)).filter((x, i, a) => a.findIndex(y => y.n === x.n) === i).map(x => { const [d, n] = day(x), c = x.p + x.f + d * n; return { x, d, n, c, a: x.y / (c / 300) }; }).sort((a, b) => a.a - b.a);
    return { type: 'table', head: [['通行證', 0], ['價格', 170, 'r'], ['購買時', 190, 'r'], ['每日領取', 230, 'r'], ['一期合計', 200, 'r'], ['每抽', 180, 'r']], rh: 78, rows: l.map(o => [{ t: o.x.n, b: 1 }, u + n0(o.x.y), n0(o.x.p + o.x.f), o.d ? o.d + ' × ' + o.n + ' 天' : '—', { t: n0(o.c), b: 1 }, { t: u + o.a.toFixed(1), b: 1 }]), note: '單位為水晶。每日領取需當天登入。通行證另有任務報酬等內容，未換算' + (D.jp ? '；不含首購贈送的 1,000 免費水晶' : '；高階任務通行證（進階版）兌換券的水晶數資料不一致，未列入') }; },
  async paybudget(D) { const { all, u } = await D.bill(), G = D.jp ? [1000, 3000, 5000, 10000, 20000] : [300, 500, 1000, 2000, 3000, 5000, 10000], mx = G[G.length - 1] / 10, L = all.filter(x => x.q > 0 && !/pass/.test(x.t) && !/パス|通行證/.test(x.n) && !x.once && !x.soon && x.y >= 10);
    const cap = x => Math.min(Math.floor(mx * 10 / x.y), x.lt !== 'count' ? 99 : (x.v || 1) * (x.r === 'weekly' ? 4 : x.r === 'day' && x.rv ? Math.max(1, Math.floor(30 / x.rv)) : 1)), f = new Float64Array(mx + 1), pk = Array.from({ length: mx + 1 }, () => null);
    L.forEach(x => { const c = Math.ceil(x.y / 10), g = f.slice(), gp = pk.slice(); for (let b = c; b <= mx; b++) for (let k = 1, m = Math.min(cap(x), Math.floor(b / c)); k <= m; k++) if (f[b - k * c] + k * x.q > g[b] + 1e-9) { g[b] = f[b - k * c] + k * x.q; gp[b] = [x, k, pk[b - k * c]]; } f.set(g); for (let b = 0; b <= mx; b++) pk[b] = gp[b]; });
    return { type: 'table', head: [['每月預算', 230], ['抽數', 170, 'r'], ['每抽', 170, 'r'], ['購買內容', 0]], rh: 118, rows: G.map(v => { const o = [], b = v / 10; let c = 0; for (let n = pk[b]; n; n = n[2]) { o.push([n[0].n, n[1], n[0].y]); c += n[0].y * n[1]; } o.sort((a, z) => z[2] - a[2]); return [{ t: u + n0(v), b: 1, z: 34 }, { t: f[b].toFixed(1), b: 1, z: 34 }, f[b] ? u + (c / f[b]).toFixed(1) : '—', { t: o.map(q => q[0] + '×' + q[1]).join('、') || '—', wrap: 3, z: 23 }]; }), note: '在預算內讓「水晶 ÷ 300＋招募券」最多的組合。每週限購以一個月 4 次計；不含通行證與限購一次的商品' }; },
  async payfact(D) { return steps([['兩種水晶', '付費水晶用錢購買，免費水晶由遊戲內取得。一般招募兩種都能用，先扣免費水晶。'], ['只收付費水晶的招募', '高級禮物招募、選擇列表招募等只能用付費水晶。'], ['限購重置', '每週特賣每週重置，標示每月的商品每月重置。'], ['天井', '同一池招募 300 次可換指定卡，生日池為 100 次。'], D.jp ? ['購買管道', '遊戲內與官方網路商店的品項和價格不同。'] : ['官網與遊戲內價格', '同一商品的價格和附贈不同，例：七彩通行證 BASIC 官網兌換券 NT$150，含付費水晶 360。'], ['中獎機率', '指定 PU ★4 每抽 0.4%，100 抽至少一張的機率 33%，300 抽 70%。']]); },
  /* --- 教學 --- */
  async day30() { return { type: 'table', head: [['時間', 200], ['項目', 420], ['內容', 0]], rh: 92, rows: [['第 1 天', '體力消耗設定', '不用火 1 倍，1 火 5 倍，5 火 25 倍，10 火 35 倍'], ['第 1 天', '主線與區域對話', '第一次閱讀有獎勵'], ['每天', '挑戰 LIVE', '1 次，凌晨 4:00 重置'], ['每 5 小時', '火回滿', '每 30 分鐘 1 個，上限 10 個'], ['第 1 週', '同團或同色的五張卡', '全隊同團、全隊同色時，區域道具加成為兩倍'], ['第 2 週', '★3、★4 特訓與卡面劇情', '特訓、前篇、後篇各自增加綜合力'], ['第 3 週', '一整期活動', '一期約 8～9 天；角色符合 +25%、屬性符合 +25%'], ['第 4 週', '第一次結算存石', '30 天內有 3 期活動時，免費收入約 6,500 顆，等於 21 抽'], ['第 30 天', '天井進度', '300 抽需要 90,000 顆']].map(r => [{ t: r[0], b: 1 }, { t: r[1], b: 1 }, r[2]]), note: '免費收入以每天 40、每期活動 1,500、每 30 天 800 顆估算，與存石規劃頁的預設值相同' }; },
  async daily() { return steps([['登入獎勵', '每天凌晨 4:00 換日，內容依當期登入活動。'], ['挑戰 LIVE', '每天 1 次，凌晨 4:00 重置。依累積挑戰 P 給免費水晶，並增加角色等級經驗。'], ['火（LIVE BONUS）', '每 30 分鐘回 1 個，滿 10 個停止回復；從 0 到滿 5 小時。'], ['活動', '期間內打任何歌都累積活動 P，可換卡片、水晶和素材。'], ['豆森採集', '素材每天重生，用於製作家具；玩偶與畫布會增加綜合力。'], ['劇情與虛擬 LIVE', '主線、活動劇情、區域對話第一次看有獎勵；虛擬 LIVE 參加有獎勵。']]); },
  async strong() { return steps([['練卡片等級', '用練習譜和金幣；★3、★4 練滿後可以特訓。'], ['讀卡面劇情', '前篇、後篇讀完各增加綜合力。'], ['升區域道具', '加成對應的角色、團體或屬性。'], ['專精', '重複抽到同一張卡，或用心願純結晶，最多 5 級。'], ['技能等級', '用技能升級譜，最高 Lv4。'], ['角色等級', '用該角色打歌、打挑戰 LIVE 會增加經驗。']]); },
  async score() { return { type: 'steps', head: '音符得分 ＝ 基礎分數 ÷ 權重合計 × 音符權重 × 判定 × 連擊 × 技能', items: [['基礎分數', '綜合力 × (3.9 ＋ 譜面等級 ÷ 50)'], ['音符權重', '一般 1、金色 2、金色滑動 3、長條中間點 0.1'], ['判定', 'PERFECT 1、GREAT 0.7、GOOD 0.5、BAD 與 MISS 0'], ['連擊', '每 100 combo 多 1%，1001 combo 起封頂 +10%'], ['技能', '一首發動 6 次，每次 5 秒；第 6 次在單人 LIVE 由隊長發動'], ['多人 LIVE', '實效值 ＝ 隊長技能 ＋ 其他四人合計 ÷ 5；FEVER 期間 +50%']].map(x => ({ t: x[0], b: x[1] })) }; },
};
const steps = l => ({ type: 'steps', items: l.map(x => ({ t: x[0], b: x[1] })) });
/* 定數排行：數值含細分記號（♯ +0.05、𝄪 約 +0.1，跟 B30 同一套）；寫法照難易度表（官方 n+ 等級的「32+ Ⅶ♯」用資料的 l 欄）。
   𝄪（U+1D12A）畫在圖上常缺字，一律寫成兩個 ♯。註記帶表名與製作者（作者要求參照時標示） */
async function hard(D, d) { const b = await D.b30(), M = b.marks || ['+', '++'], PL = [0, 0.05, 0.09999999], cv = x => x.c + PL[x.p || 0], lab = x => (x.l || x.c.toFixed(1) + (x.p ? M[x.p - 1] || '' : '')).replace(/\uD834\uDD2A/g, M[0] + M[0]), l = b.charts.filter(x => x.d === d && (D.jp || !x.jp)).sort((a, c) => cv(c) - cv(a)).slice(0, 30); return { type: 'bars', cols: 2, min: l[l.length - 1].c - 1.5, rows: l.map(x => ({ img: D.jkt(x.jkt), t: x.t, s: 'Lv ' + x.lv, v: cv(x), vt: lab(x), c: DC[d] })), note: '定數：' + (b.author || '腐食') + '氏「' + String(b.source || 'プロセカAP難易度表').replace(/\s*プロセカAP難易度表$/, '') + '」AP 難易度表，玩家整理、非官方' }; }
async function notes(D, d) { const l = (await D.songs()).filter(s => s.nt[d]).sort((a, b) => b.nt[d] - a.nt[d]).slice(0, 30).map(s => ({ s, v: s.nt[d], sub: 'Lv ' + s.lv[d] + ' · ' + mmss(s.len), c: DC[d] })); return songRank(D, l, x => n0(x.v), { min: l[l.length - 1].v * .6 }); }
async function dens(D, d) { const l = (await D.songs()).filter(s => s.nt[d] && s.len > 0).map(s => ({ s, v: s.nt[d] / s.len, sub: 'Lv ' + s.lv[d] + ' · ' + n0(s.nt[d]) + ' 音符', c: DC[d] })).sort((a, b) => b.v - a.v).slice(0, 30); return songRank(D, l, x => x.v.toFixed(2), { min: l[l.length - 1].v * .6, note: '每秒平均音符數＝總音符 ÷ 歌曲長度' }); }
async function easy(D, d) { const b = await D.b30().catch(() => ({ charts: [] })), k = {}; b.charts.forEach(x => { if (x.d === d) k[x.id] = x.c; }); const l = (await D.songs()).filter(s => s.lv[d]).map(s => ({ s, v: 40 - s.lv[d], lv: s.lv[d], n: s.nt[d] || 9e9, sub: n0(s.nt[d] || 0) + ' 音符 · ' + mmss(s.len), c: DC[d] })).sort((a, c) => a.lv - c.lv || (k[a.s.id] || 0) - (k[c.s.id] || 0) || a.n - c.n).slice(0, 30); return songRank(D, l, x => 'Lv ' + x.lv, { flat: 1, note: '等級由低到高；同等級依玩家整理的定數，再依音符數' }); }
async function top(D, T) { const b = await D.bd(), i = b.tiers.indexOf(T), l = b.borders.filter(x => x.t[i]).sort((a, c) => c.t[i] - a.t[i]).slice(0, 30); return { type: 'bars', cols: 2, rows: l.map(x => ({ t: x.name, s: '第 ' + x.id + ' 期 · ' + (x.unit === '/' ? '混合' : x.unit) + ' · ' + x.days + ' 天', v: x.t[i], vt: wan(x.t[i]), c: (UN[['L/N', 'MMJ', 'VBS', 'WXS', '25', 'VS'].indexOf(x.unit)] || [0, 0, '#64708a'])[2] })), note: 'T' + T + ' 結算分數最高的 30 期' }; }
const app4 = (D, k) => { const E = k[1] || {}, g = e => { const x = E[e] && E[e].lv; return x && x[Math.min(3, x.length - 1)]; };
  return String(k[0]).replace(/\{\{([\d,]+);(\w)\}\}/g, (_, ids, t) => { const es = ids.split(','), x = g(es[0]) || {}; return t === 'c' ? '該角色' : t === 'v' ? es.reduce((a, e) => a + ((g(e) || {}).v || 0), 0) : x[t] != null ? x[t] : t === 'e' && (E[es[0]] || {}).e != null ? E[es[0]].e : '…'; }).replace(/\n/g, ' ').replace(/ +(?=[，。])/g, '').replace(/([，。內]) +/g, '$1'); };
const limT = x => x.lt !== 'count' ? '—' : (x.r === 'weekly' ? '每週 ' : x.r === 'monthly' ? '每月 ' : x.r === 'day' ? '每 ' + x.rv + ' 天 ' : '共 ') + x.v + ' 次';
export const buildSpec = (id, D, tick) => B[id](D, tick).then(s => { if (s.type === 'chars') s.rows.forEach(r => { r.sd = D.sd(r.ch); }); return s; });
export const chartIds = () => Object.keys(B);

/* ===== 圖片（同一張只抓一次；抓不到回 null） ===== */
const IMG = new Map();
function img(list) {
  const k = list[0]; if (IMG.has(k)) return IMG.get(k);
  const urls = /storage\.sekai\.best/.test(k) ? [k.replace('storage.sekai.best', 'storage.pjsk.moe'), k] : list;
  const p = new Promise(res => { const go = i => { if (i >= urls.length) return res(null); const m = new Image(), t = setTimeout(() => { m.onload = m.onerror = null; go(i + 1); }, 9000); m.crossOrigin = 'anonymous'; m.referrerPolicy = 'no-referrer'; m.decoding = 'async'; m.onload = () => { clearTimeout(t); res(m); }; m.onerror = () => { clearTimeout(t); go(i + 1); }; m.src = urls[i]; }; go(0); });
  IMG.set(k, p); p.then(r => { if (!r) setTimeout(() => IMG.delete(k), 20000); }); return p;
}
const collect = (o, s) => { if (!o || typeof o !== 'object') return s; if (Array.isArray(o)) { if (typeof o[0] === 'string' && /^https?:/.test(o[0])) s.add(o); else o.forEach(v => collect(v, s)); } else for (const k in o) if (typeof o[k] === 'object') collect(o[k], s); return s; };

/* ===== 畫圖 ===== */
/* meta = { title, sub, srvT, date, site }；回傳 canvas。scale 1＝1600px 寬。只有 spec 裡真的用到的圖才抓 */
export async function drawChart(spec, meta, { theme = 'light', scale = 1, T = t => t, canvas } = {}) {
  const pics = new Map(); await window.SekaiRar.load(); await Promise.all([...collect(spec, new Set())].map(l => img(l).then(m => pics.set(l[0], m))));
  const C = TH[theme], c = canvas || document.createElement('canvas'), x = c.getContext('2d');
  const G = { x, C, T, nm: meta.nm || (i => '#' + i), pic: l => l && pics.get(l[0]) };
  const cw = W - PAD * 2, headH = 168, body = TPL[spec.type](G, spec, cw, 0, true), noteL = spec.note ? wrap(G, T(spec.note), 24, cw, 500) : [], footH = 34 + noteL.length * 34 + 64;
  const H = Math.ceil(headH + body + footH); c.width = Math.round(W * scale); c.height = Math.round(H * scale); x.setTransform(scale, 0, 0, scale, 0, 0); x.textBaseline = 'alphabetic'; x.imageSmoothingQuality = 'high';
  x.fillStyle = C.bg; x.fillRect(0, 0, W, H);
  // 標題
  box(G, PAD, 46, 10, 94, 5, C.ac);
  const right = [T(meta.srvT)].concat(spec.tag ? [T(spec.tag)] : []); let rx = W - PAD;
  right.forEach((t, i) => { x.font = f(26, 800); const w = x.measureText(t).width + 36; rx -= w; box(G, rx, 50, w, 46, 12, i ? C.card : C.ac, i ? C.line : ''); x.fillStyle = i ? C.sub : theme === 'dark' ? '#10172a' : '#fff'; x.fillText(t, rx + 18, 82); rx -= 12; });
  text(G, T(meta.title), PAD + 30, 92, 54, 900, C.ink, rx - PAD - 40); text(G, T(meta.sub), PAD + 32, 138, 26, 600, C.sub, W - PAD * 2 - 300);
  text(G, meta.date, W - PAD, 138, 24, 600, C.sub, 260, 'right');
  x.save(); x.translate(PAD, headH); TPL[spec.type](G, spec, cw, 0, false); x.restore();
  let y = headH + body + 40; noteL.forEach(l => { text(G, l, PAD, y, 24, 500, C.sub, cw); y += 34; });
  x.fillStyle = C.line; x.fillRect(PAD, H - 62, cw, 2); text(G, 'SEKAI ' + T('資源中心'), PAD, H - 24, 24, 800, C.ac, 500); text(G, meta.site, W - PAD, H - 24, 22, 600, C.sub, 700, 'right');
  if (spec.key) text(G, T(spec.key), W / 2, H - 24, 22, 700, C.hi, 420, 'center');
  return c;
}
const f = (s, w) => w + ' ' + s + 'px ' + SANS;
function text(G, t, X, Y, s, w, col, maxW, al) { const x = G.x; t = String(t == null ? '' : t); let z = s; x.font = f(z, w); while (z > s * .68 && x.measureText(t).width > maxW) { z -= 1; x.font = f(z, w); }
  if (x.measureText(t).width > maxW) { while (t.length > 1 && x.measureText(t + '…').width > maxW) t = t.slice(0, -1); t += '…'; } x.fillStyle = col; x.textAlign = al || 'left'; x.fillText(t, X, Y); x.textAlign = 'left'; return x.measureText(t).width; }
/* 卡片縮圖上的稀有度：幾星就放幾顆，跟遊戲一樣（圖在 drawChart 開頭先載好） */
function rar(G, r, cx, cy, h, max, t) { G.x.font = f(h * .8, 800); G.x.fillStyle = '#fff'; window.SekaiRar.draw(G.x, r, cx, cy, h, { all: 1, t, max, al: 'center' }); }
function wrap(G, t, s, maxW, w = 600) { const x = G.x; x.font = f(s, w); const out = []; let l = ''; for (const tk of String(t).match(/[A-Za-z0-9.,%+/'’-]+|\s+|./gu) || []) { if (x.measureText(l + tk).width > maxW && l) { if (/^[，。、；：）」！？%]$/.test(tk)) { l += tk; continue; } out.push(l.trimEnd()); l = tk.trimStart(); } else l += tk; } if (l) out.push(l); return out; }
function box(G, X, Y, w, h, r, fill, st) { const x = G.x; x.beginPath(); const R = Math.min(r, w / 2, h / 2); x.moveTo(X + R, Y); x.arcTo(X + w, Y, X + w, Y + h, R); x.arcTo(X + w, Y + h, X, Y + h, R); x.arcTo(X, Y + h, X, Y, R); x.arcTo(X, Y, X + w, Y, R); x.closePath(); if (fill) { x.fillStyle = fill; x.fill(); } if (st) { x.strokeStyle = st; x.lineWidth = 2; x.stroke(); } }
function pic(G, l, X, Y, w, h, r, alt, col, fit) { const m = G.pic(l), x = G.x; if (!m) { box(G, X, Y, w, h, r, col ? col + '33' : G.C.line); if (alt) text(G, String(alt).slice(0, 1), X + w / 2, Y + h / 2 + h * .16, h * .44, 800, col || G.C.sub, w, 'center'); return; }
  x.save(); if (!fit) { box(G, X, Y, w, h, r); x.clip(); } const k = fit ? Math.min(w / m.width, h / m.height) : Math.max(w / m.width, h / m.height), a = m.width * k, b = m.height * k; x.drawImage(m, X + (w - a) / 2, Y + (h - b) / 2, a, b); x.restore(); }
const mix = (a, b, t) => { const p = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), A = p(a), Z = p(b); return '#' + A.map((v, i) => Math.round(v + (Z[i] - v) * t).toString(16).padStart(2, '0')).join(''); };

const TPL = {
  chars(G, S, w, y0, dry) {
    const cg = 32, col = (w - cg) / 2, rh = 124, gp = 10, ug = 18, cols = [UN.slice(0, 3).flatMap(u => u[3]).concat(13), [14, 15, 16].concat(UN[4][3], UN[5][3])];
    const h = cols[1].length * (rh + gp) + ug * 3; if (dry) return h;
    const by = {}; S.rows.forEach(r => { by[r.ch] = r; }); const { C } = G, n = S.n, tw = 94;
    cols.forEach((list, ci) => { let y = 0, pu = null; const X = ci * (col + cg); list.forEach(ch => { const r = by[ch], u = unitOf(ch); if (pu && pu !== u) y += ug; pu = u;
      const tone = r.tone || 0, bg = tone ? mix(C.card, C.ac, [0, .07, .15, .26][tone]) : C.card; box(G, X, y, col, rh, 14, bg, C.line); box(G, X, y + 14, 6, rh - 28, 3, u[2]);
      const lw = col - n * (tw + 6) - 26, sd = r.sd; if (sd) pic(G, sd, X + 18, y + 14, 40, 40, 20, G.nm(ch), u[2]); else box(G, X + 20, y + 24, 20, 20, 10, u[2]);
      text(G, G.T(G.nm(ch)), X + (sd ? 66 : 50), y + 44, 27, 800, C.ink, lw - 60); text(G, r.vt, X + 20, y + 96, 38, 900, C.ink, lw - 14);
      r.items.forEach((it, i) => { const ix = X + col - (n - i) * (tw + 6) - 6; pic(G, it.img, ix, y + 8, tw, rh - 16, 8, '', u[2]); if (it.at) pic(G, it.at, ix + 4, y + 12, 24, 24, 0, '', '', 1); box(G, ix, y + rh - 38, tw, 30, 8, it.hi ? '#ff9cc0' : 'rgba(16,23,42,.86)'); if (it.r) rar(G, it.r, ix + tw / 2, y + rh - 23, 24, tw - 6, it.tr); else text(G, G.T(it.l), ix + tw / 2, y + rh - 16, 21, 800, it.hi ? '#4a0f2a' : '#fff', tw - 8, 'center'); });
      y += rh + gp; }); }); return h;
  },
  bars(G, S, w, y0, dry) {
    const nC = S.cols || 1, g = 28, col = (w - g * (nC - 1)) / nC, per = Math.ceil(S.rows.length / nC), rh = nC > 1 ? 78 : 104, h = per * (rh + 8); if (dry) return h;
    const { C } = G, mx = Math.max(...S.rows.map(r => r.v)), mn = S.min || 0;
    S.rows.forEach((r, i) => { const X = Math.floor(i / per) * (col + g), y = (i % per) * (rh + 8), c = r.c || C.ac, k = S.flat ? 0 : Math.max(.03, (r.v - mn) / (mx - mn || 1)), im = r.img ? rh - 16 : 0;
      box(G, X, y, col, rh, 12, C.card, C.line); if (k) { G.x.save(); box(G, X, y, col, rh, 12); G.x.clip(); G.x.fillStyle = c + '1f'; G.x.fillRect(X, y, col * k, rh); G.x.fillStyle = c; G.x.fillRect(X, y + rh - 5, col * k, 5); G.x.restore(); }
      text(G, String(i + 1), X + 32, y + rh / 2 + 9, 24, 900, i < 3 ? c : C.sub, 44, 'center'); if (im) pic(G, r.img, X + 60, y + 8, im, im, 8, r.t, c, r.fitImg);
      const tx = X + 60 + (im ? im + 16 : 0), vw = 170; text(G, r.t, tx, y + rh / 2 + (r.s ? -4 : 9), nC > 1 ? 25 : 32, 800, C.ink, col - (tx - X) - vw - 10); if (r.s) text(G, G.T(r.s), tx, y + rh / 2 + 25, 20, 600, C.sub, col - (tx - X) - vw - 10);
      text(G, G.T(r.vt), X + col - 18, y + rh / 2 + 12, nC > 1 ? 32 : 40, 900, C.ink, vw, 'right'); }); return h;
  },
  table(G, S, w, y0, dry) {
    const rh = S.rh || 72, hh = 58, h = hh + S.rows.length * rh + 4; if (dry) return h; const { C } = G, fix = S.head.reduce((a, c) => a + (c[1] || 0), 0), fl = S.head.filter(c => !c[1]).length, ws = S.head.map(c => c[1] || (w - fix) / fl);
    box(G, 0, 0, w, h, 16, C.card, C.line); let X = 0; S.head.forEach((c, i) => { text(G, G.T(c[0]), c[2] === 'r' ? X + ws[i] - 22 : X + 24, 39, 23, 800, C.sub, ws[i] - 34, c[2] === 'r' ? 'right' : 'left'); X += ws[i]; });
    S.rows.forEach((r, j) => { const y = hh + j * rh; if (j % 2 === 0) { G.x.fillStyle = C.alt; G.x.fillRect(1, y, w - 2, rh); } let X = 0; r.forEach((c, i) => { const o = typeof c === 'object' && c ? c : { t: c }, R = S.head[i][2] === 'r', tx = R ? X + ws[i] - 22 : X + 24, m = ws[i] - 36;
      if (o.imgs) o.imgs.forEach((q, k) => { const z = rh - 18; pic(G, q[0], X + 20 + k * (z + 10), y + 9, z, z, 8, '', C.ac); if (q[1]) { box(G, X + 20 + k * (z + 10), y + 9 + z - 30, z, 30, 8, 'rgba(16,23,42,.86)'); text(G, q[1], X + 20 + k * (z + 10) + z / 2, y + 9 + z - 8, 21, 800, '#fff', z - 6, 'center'); } });
      else if (o.r) { G.x.font = f(30, 800); G.x.fillStyle = C.ink; window.SekaiRar.draw(G.x, o.r, tx, y + rh / 2, 36, { w: G.T('生日') }); }
      else if (o.wrap) { const ls = wrap(G, G.T(o.t), o.z || 26, m, 700).slice(0, o.wrap), lh = (o.z || 26) * 1.35; ls.forEach((l, k) => text(G, l, tx, y + rh / 2 + 9 + (k - (ls.length - 1) / 2) * lh, o.z || 26, 700, C.ink, m)); }
      else { text(G, G.T(o.t), tx, y + rh / 2 + (o.s ? -2 : (o.z || 27) * .35), o.z || 27, o.b ? 800 : 600, o.c || C.ink, m, R ? 'right' : 'left'); if (o.s) text(G, G.T(o.s), tx, y + rh / 2 + 27, 20, 600, C.sub, m, R ? 'right' : 'left'); } X += ws[i]; }); }); return h;
  },
  matrix(G, S, w, y0, dry) {
    const big = S.rows.length <= 8, rh = big ? 118 : 56, hh = 74, lw = 420, h = hh + S.rows.length * rh; if (dry) return h; const { C } = G, n = S.cols.length, cw = (w - lw) / n, core = S.v.map(r => S.sum ? r.slice(0, -1) : r), all = core.flat().filter(v => v != null), mx = Math.max(...all), mn = big && !S.sum ? Math.min(...all) - (Math.max(...all) - Math.min(...all)) * .35 : 0;
    S.cols.forEach((c, i) => { const cx = lw + cw * (i + .5), t = G.T(c.t); G.x.font = f(26, 800); const tw = Math.min(G.x.measureText(t).width, cw - 50); if (c.img) pic(G, c.img, cx - tw / 2 - 36, 22, 30, 30, 0, '', '', 1); text(G, t, cx + (c.img ? 4 : 0), 47, 26, 800, c.c || C.sub, cw - 46, 'center'); });
    S.rows.forEach((r, j) => { const y = hh + j * rh; box(G, 0, y + 3, lw - 10, rh - 6, 10, C.card, C.line); if (r.c) box(G, 0, y + 12, 6, rh - 24, 3, r.c); const z = rh - 14; if (r.img) pic(G, r.img, 18, y + 7, big ? 90 : z, z, big ? 0 : z / 2, r.t, r.c, big); text(G, G.T(r.t), r.img ? (big ? 122 : z + 32) : 24, y + rh / 2 + 9, big ? 29 : 26, 800, C.ink, lw - (big ? 145 : z + 50));
      S.v[j].forEach((v, i) => { const tot = S.sum && i === n - 1, k = v == null || tot ? 0 : Math.max(0, (v - mn) / (mx - mn || 1)); box(G, lw + i * cw + 4, y + 3, cw - 8, rh - 6, 10, tot ? C.alt : mix(C.card, C.ac, .06 + k * .5 * (v ? 1 : 0)), C.line); text(G, v == null ? '—' : S.fmt(v), lw + cw * (i + .5), y + rh / 2 + (big ? 15 : 10), big ? 42 : 28, 800, v ? C.ink : C.sub, cw - 20, 'center'); }); }); return h;
  },
  curve(G, S, w, y0, dry) {
    const h = 860; if (dry) return h; const { C, x } = G, L = 96, R = w - 40, Tp = 110, Bt = h - 80, X = v => L + v / S.max * (R - L), Y = v => Bt - v * (Bt - Tp); box(G, 0, 0, w, h, 16, C.card, C.line);
    for (let p = 0; p <= 10; p += 2) { x.fillStyle = C.line; x.fillRect(L, Y(p / 10), R - L, 2); text(G, p * 10 + '%', L - 14, Y(p / 10) + 8, 23, 600, C.sub, 80, 'right'); } for (let v = 0; v <= S.max; v += S.step) text(G, v + G.T(' 抽'), X(v), Bt + 40, 23, 600, C.sub, 120, v === 0 ? 'left' : v === S.max ? 'right' : 'center');
    let lx = 30; S.lines.forEach(l => { x.beginPath(); for (let v = 0; v <= S.max; v += 2) x[v ? 'lineTo' : 'moveTo'](X(v), Y(l.f(v))); x.strokeStyle = l.c; x.lineWidth = 7; x.lineJoin = 'round'; x.stroke(); box(G, lx, 36, 30, 14, 7, l.c); lx += 44 + text(G, G.T(l.t), lx + 40, 53, 25, 800, C.ink, 460) + 40; });
    S.marks.forEach(m => { const l = S.lines[m.li], yy = Y(l.f(m.x)); x.beginPath(); x.arc(X(m.x), yy, 11, 0, 7); x.fillStyle = l.c; x.fill(); text(G, m.l, X(m.x) - 14, yy + 56, 34, 900, l.c, 120, m.x === S.max ? 'right' : 'center'); }); return h;
  },
  steps(G, S, w, y0, dry) {
    const { C } = G, g = 24, col = (w - g) / 2, L = S.items.map(i => wrap(G, G.T(i.b), 31, col - 150, 500)), rhs = []; for (let i = 0; i < S.items.length; i += 2) rhs.push(Math.max(158, 98 + Math.max(L[i].length, (L[i + 1] || []).length) * 44)); const hd = S.head ? 104 : 0, cn = S.cards ? Math.min(8, S.cards.length) : 0, ch = cn ? 210 * Math.ceil(S.cards.length / 8) + 10 : 0, h = hd + rhs.reduce((a, b) => a + b + g, 0) + ch; if (dry) return h;
    if (S.head) { box(G, 0, 0, w, 80, 14, C.acs); text(G, G.T(S.head), w / 2, 52, 33, 800, C.ac, w - 60, 'center'); }
    let y = hd; S.items.forEach((it, i) => { const X = (i % 2) * (col + g), rh = rhs[Math.floor(i / 2)]; box(G, X, y, col, rh, 16, C.card, C.line); box(G, X + 26, y + 28, 64, 64, 16, C.acs); text(G, i + 1, X + 58, y + 73, 36, 900, C.ac, 60, 'center'); text(G, G.T(it.t), X + 114, y + 62, 36, 800, C.ink, col - 140); L[i].forEach((l, k) => text(G, l, X + 114, y + 110 + k * 44, 31, 500, C.sub, col - 130)); if (i % 2) y += rh + g; }); if (S.items.length % 2) y += rhs[rhs.length - 1] + g;
    if (cn) S.cards.forEach((c, i) => { const z = 160, st = (w - z * 8) / 7, X = (i % 8) * (z + st), Y = y + Math.floor(i / 8) * 210; pic(G, c.img, X, Y, z, z, 14, c.n, C.ac); box(G, X, Y + z - 38, z, 38, 10, 'rgba(16,23,42,.86)'); if (c.l) text(G, c.l, X + z / 2, Y + z - 11, 25, 800, '#fff', z - 8, 'center'); else rar(G, c.r, X + z / 2, Y + z - 19, 32, z - 10, c.tr); text(G, G.T(c.n), X + z / 2, Y + z + 32, 23, 700, C.sub, z, 'center'); }); return h;
  },
  cal(G, S, w, y0, dry) {
    const { C } = G, g = 20, cw = (w - g * 2) / 3, n = Math.max(...S.months.map(m => m.length)), ch = 86 + n * 66, h = 4 * (ch + g); if (dry) return h;
    S.months.forEach((m, i) => { const X = (i % 3) * (cw + g), y = Math.floor(i / 3) * (ch + g); box(G, X, y, cw, ch, 16, C.card, C.line); text(G, (i + 1) + G.T(' 月'), X + 26, y + 54, 36, 900, C.ac, 160); m.forEach((p, k) => { const Y = y + 80 + k * 66; box(G, X + 26, Y, 6, 50, 3, p.c); text(G, p.d, X + 78, Y + 37, 34, 900, C.ink, 70, 'center'); pic(G, p.img, X + 116, Y, 50, 50, 25, p.n, p.c); text(G, G.T(p.n), X + 182, Y + 36, 29, 700, C.ink, cw - 200); }); }); return h;
  },
};
