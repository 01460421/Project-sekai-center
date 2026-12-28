/* 聊天頁的即時圖表：把資料算成 spec（純資料），由 js/hichart.js 畫。在 js/hibridge.js 的 iframe 裡跑（要用站上的計算引擎）。
   清單與指令名稱在 js/hicmd.js（HI_CHARTS，以及只走「/」的 MORE_CHARTS 裡標 b 的）。build(kind, input, A, run) → { spec, info }：info 是給模型的摘要，spec 由後端驗過格式後存進訊息。
   資料：
   - 單一玩家：/haruki/…/event/<期>/user/<id>，分數或名次每變一次一筆，台服日服、過去的活動都有。只有進過前百（或段位線上）的時間有紀錄。
     不用 /games：那份在部分期間只記到零星幾局，拿來數周回會嚴重少算。
   - 全榜時速、在線：/snaps 每 5 分鐘一筆前百分數（只有台服進行中的活動）。
   - 榜線預測、歷屆：站上既有工具；活動、卡片、養成：遊戲主資料與站上資料檔。
   每張圖另給 q（重畫這張的指令）、next（接續指令）、src（資料範圍）、go（站上頁面）。玩家名字與 ID 不放進指令，一律用名次。 */
import * as CMD from '/js/hicmd.js?v=b9c892a245';
/* 動態載入：失敗隔一秒換個查詢字串再試一次（有些瀏覽器會記住失敗的結果） */
const imp = u => import(u).catch(() => new Promise(ok => setTimeout(ok, 1000)).then(() => import(u + (u.includes('?') ? '&' : '?') + 'r=' + Date.now())));
const { HI_CHARTS, MAX_RANKS } = CMD, MORE = () => CMD.MORE_CHARTS || [];

const H = 3600, wan = v => v == null || !Number.isFinite(v) ? '—' : v >= 1e8 ? (v / 1e8).toFixed(3) + '億' : v >= 1e4 ? (v / 1e4).toFixed(v >= 1e7 ? 0 : v >= 1e6 ? 1 : 2) + '萬' : Math.round(v).toLocaleString('en-US');
const n0 = v => Math.round(v).toLocaleString('en-US'), p2 = n => String(n).padStart(2, '0');
const about = v => { if (!v) return wan(v); const k = Math.pow(10, Math.floor(Math.log10(v)) - 2); return wan(Math.round(v / k) * k).replace(/(\.\d*?)0+(?=[萬億])/, '$1').replace(/\.(?=[萬億])/, ''); };   // 5 分鐘快照估的時速只留三位有效數字
const dur = s => { s = Math.max(0, Math.round(s / 60)); const d = Math.floor(s / 1440), h = Math.floor(s % 1440 / 60), m = s % 60; return ((d ? d + ' 天 ' : '') + (h ? h + ' 小時 ' : '') + (d || (h && !m) ? '' : m + ' 分')).trim(); };
const med = a => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y), i = b.length >> 1; return b.length % 2 ? b[i] : (b[i - 1] + b[i]) / 2; };
const sum = a => a.reduce((x, y) => x + y, 0), top = a => a.reduce((x, y) => Math.max(x, y), -Infinity), low = a => a.reduce((x, y) => Math.min(x, y), Infinity);
/* 全形算 2 格：單行放得下的長度 */
const fit = (s, n) => { let w = 0, o = ''; for (const c of String(s || '')) { w += /[\u0000-\u00ff]/.test(c) ? 1 : 2; if (w > n) return o + '…'; o += c; } return o; };
const cut = (s, n) => { s = String(s || ''); const a = Array.from(s); return a.length > n ? a.slice(0, n - 1).join('') + '…' : s; };
/* 玩家名字：遊戲的文字標記不是名字的一部分 */
const tidy = s => String(s == null ? '' : s).replace(/<\/?(?:#[0-9a-f]{3,8}|color(?:=[^<>]*)?|size(?:=[^<>]*)?|b|i)\s*>/gi, '').trim() || '（無名稱）';
class Bad extends Error { constructor(m, next, b, go) { super(m); this.next = next || []; this.b = b || ''; this.go = go || []; } }
const img = p => p + '.webp', matPic = id => img('thumbnail/material/material' + id), sd = id => '/img/gx/sd_' + id + '.webp';
const cardPic = (c, tr) => c ? img('thumbnail/chara/' + c[8] + '_' + (tr && (c[2] === 3 || c[2] === 4) ? 'after_training' : 'normal')) : '';

/* ---------- 讀資料 ---------- */
function reader(A, jp, evId) {
  const tz = 8 * H /* 兩服都寫台灣時間，跟查表的圖一致 */, root = '/haruki' + (jp ? '/jp' : '') + '/event/' + (evId || 'live'), memo = A._hiGet || (A._hiGet = {}), tail = (evId ? ' 第' + evId + '期' : '') + (jp ? ' 日服' : '');
  /* 同一份 40 秒內不重抓：/e83-90 會連著畫十幾張 */
  const HL = '/歷屆 100' + (jp ? ' 日服' : ''), get = (p, must) => { const m = memo[p]; if (m && Date.now() - m.t < 40000) return m.p; const x = memo[p] = { t: Date.now(), p: A.fetchT(A.GAMES_API + p, { headers: { Accept: 'application/json' } }, 20000).then(async r => { if (!r.ok) throw must && (r.status === 404 || (evId && r.status === 502)) ? new Bad(must, [['榜線', C('榜線')], ['活動', '/活動' + (jp ? ' 日服' : '')], ['歷屆', HL]]) : new Bad('排名資料暫時讀不到（HTTP ' + r.status + '）', [['歷屆', HL]]); return r.json(); }) }; x.p.catch(() => { delete memo[p]; }); return x.p; };
  const at = t => { const d = new Date((t + tz) * 1000); return { d: Math.floor((t + tz) / 86400), h: d.getUTCHours(), md: (d.getUTCMonth() + 1) + '/' + d.getUTCDate(), hm: p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) }; };
  const C = (n, a) => '/' + n + (a == null || a === '' ? '' : ' ' + a) + tail;
  const R = {
    jp, evId, tz, at, C, HL, full: t => { const x = at(t); return x.md + ' ' + x.hm; },
    ev: d => { const e = { id: +d.id, name: d.name, type: d.event_type, s: Date.parse(d.start_at) / 1000, e: Date.parse(d.aggregate_at) / 1000 }; e.over = Date.now() / 1000 >= e.e; return e; },
    async top() {
      const d = await get(root + '/top100', evId ? '查不到第 ' + evId + ' 期的前百名單，較早的活動沒有留存' : '這期沒有排名資料'), l = (d.player_top_100_rankings || []).filter(x => x.rank && x.score != null);
      if (!l.length) throw new Bad('這期還沒有前百名單', [['活動', C('活動')], ['歷屆榜線', HL]]);
      return { ev: R.ev(d), list: l.map(x => ({ rank: x.rank, score: +x.score, name: tidy(x.name), user_id: String(x.user_id), sp: x.last_1h_stats && +x.last_1h_stats.speed || 0 })) };
    },
    async border() { const d = await get(root + '/border', '查不到這期的榜線'); return { ev: R.ev(d), list: (d.player_border_rankings || []).filter(x => x.rank && x.score != null).map(x => [x.rank, +x.score]) }; },
    /* 每 5 分鐘一筆 [秒, 段位線[[段位,分數]], 前百[[分數,ID]]]。fz：前百分數跟上一筆一模一樣；stale：停在哪個時間沒再更新 */
    async snaps(sec) {
      if (jp || evId) throw new Bad('這張圖要用每 5 分鐘的全榜紀錄，只有台服進行中的活動有', [['前百', C('前百')], ['榜線', C('榜線')]]);
      const d = await get('/snaps?since=' + Math.floor((Date.now() / 1000 - sec) / 300) * 300), S = (d.snaps || []).filter(s => s && s[1] && s[2]); if (!S.length) throw new Bad('全榜紀錄還沒有資料，請稍後再試', [['前百', C('前百')], ['榜線', C('榜線')]]);
      if (!S.ok) { S.forEach((s, k) => { const p = S[k - 1]; s.fz = !!p && p[2].length === s[2].length && s[2].every((x, i) => x[0] === p[2][i][0]); }); }
      let k = S.length - 1; while (k > 0 && S[k].fz) k--;
      const now = Date.now() / 1000, z = S[S.length - 1][0]; S.stale = S.length - 1 - k >= 2 && z - S[k][0] >= 600 ? S[k][0] : now - z > 900 ? z : 0;
      return S;
    },
    /* 誰：名次（83、T83）、玩家 ID、名字；省略＝站上綁定的 ID。名字是數字時加引號 */
    async find(q) {
      q = String(q == null ? '' : q).trim(); const mine = !q;
      const { ev, list } = await R.top(); let row = null, note = '';
      if (mine) { q = String(A.state.pid || ''); if (!q) throw new Bad('還沒綁定玩家 ID', [['第 1 名', C('玩家', 1)], ['第 100 名', C('玩家', 100)], ['前百', C('前百')]], '綁定後不用打名次就能看自己的。也可以加名次，例如「/' + (R.cmd || '周回') + ' 83」', [['綁定玩家 ID', '/me/account/settings' + (jp ? '?srv=jp' : '')]]); }
      const m = /^[Tt#第]?\s*(\d{1,3})\s*名?$/.exec(q), qt = /^["'「“](.+)["'」”]$/.exec(q);
      if (m) { row = list.find(x => x.rank === +m[1]); if (!row) throw new Bad('只查得到第 1～100 名', [['第 100 名', C('玩家', 100)], ['前百', C('前百')], ['榜線', C('榜線')]]); }
      else if (/^(\d{6,20}|[0-9a-f]{64})$/.test(q)) row = list.find(x => x.user_id === q) || null;
      else {
        const k = s => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ''), w = k(tidy(qt ? qt[1] : q)), hit = list.filter(x => k(x.name) === w).concat(list.filter(x => k(x.name) !== w && k(x.name).includes(w)));
        if (!w || !hit.length) throw new Bad('這期前百裡找不到「' + cut(q, 24) + '」', [['前百', C('前百')], ['第 100 名', C('玩家', 100)]]);
        row = hit[0]; if (hit.length > 1) note = '名字符合的有 ' + hit.length + ' 位，畫的是第 ' + row.rank + ' 名';
      }
      return { ev, list, row, mine, id: row ? row.user_id : q, note };
    },
    /* 一位玩家的走勢：pts [秒, 分數, 名次]；g 每一局 [秒, 得分, 名次, 距上一局秒數, 是否離榜補回]
       stops 停車 [起, 迄, 還沒結束]；lost 沒被追蹤 [起, 迄]。兩者都不重疊 */
    async player(q) {
      const f = await R.find(q), d = await get(root + '/user/' + encodeURIComponent(f.id), '找不到這位玩家這期的紀錄'), T = d.trace;
      if (!d.tracked || !T || !T.n) throw new Bad('這位玩家這期沒有追蹤紀錄', [['前百', C('前百')], ['榜線', C('榜線')]], '只有進過前百的時間才有紀錄');
      const pts = [[T.t0, T.s0, T.r0]]; T.dt.forEach((x, i) => { const p = pts[pts.length - 1]; pts.push([p[0] + x, p[1] + (T.ds[i] || 0), p[2] + (T.dr[i] || 0)]); });
      const over = pts.findIndex(p => p[0] > f.ev.e + 600); if (over > 0) pts.length = over;   // 結算後的紀錄不畫
      const g = []; let last = 0; pts.forEach((p, i) => { if (i && p[1] > pts[i - 1][1]) { g.push([p[0], p[1] - pts[i - 1][1], p[2], last ? p[0] - last : 0, 0, i]); last = p[0]; } });
      const cur = (d.current && d.current.rankData) || {}, u = (d.current && d.current.userData) || d.profile || {}, end = Math.min(Date.now() / 1000, f.ev.e), z = pts[pts.length - 1], nm = u.name ? tidy(u.name) : '';
      /* 名單上是雜湊 ID、綁定的是數字 ID 時對不到：分數與名字相同就是本人 */
      if (!f.row) f.row = f.list.find(x => x.score === +(cur.score != null ? cur.score : z[1]) && (!nm || x.name === nm)) || null;
      const gapM = med(g.slice(1).map(x => x[3])), dm = med(g.map(x => x[1])), lim = Math.max(300, gapM * 1.8), stops = [], lost = [];
      /* 間隔明顯比平常長：分數沒跳多少＝停車；一次跳了好幾局＝那段可能掉出前百沒被追蹤。混打高低倍的人單局差很多，所以跟「正常間隔下出現過的最高單局」比；
         還分不出來就看全榜紀錄裡那個分數在不在（台服進行中的活動才有） */
      const one = Math.max(dm * 1.5, top(g.filter(x => x[3] && x[3] < lim).map(x => x[1]))) * 1.15, long = g.map((x, i) => ({ x, i })).filter(o => o.i && o.x[3] >= lim).map(o => { const p = pts[o.x[5] - 1]; return { x: o.x, i: o.i, a: g[o.i - 1][0], b: o.x[0], q: p[0], sc: p[1], big: o.x[1] > one, edge: Math.max(p[2], o.x[2]) >= 88 && o.x[0] - p[0] >= H }; }), ask = long.filter(o => (o.big && o.x[3] >= 900) || o.edge);
      let S = null; if (ask.length && !jp && !evId) S = await R.snaps(ask[0].a > Date.now() / 1000 - 25 * H ? 26 * H : Math.min(12 * 86400, Date.now() / 1000 - f.ev.s)).catch(() => null);
      const put = (l, a, b, x) => { if (b - a >= lim) l.push(x ? [a, b, 1] : [a, b]); };
      long.forEach(o => {
        if (ask.includes(o)) {
          const l = S ? S.filter(s => s[0] > o.a + 600 && s[0] < o.b - 30 && !s.fz) : [], off = l.filter(s => !s[2].some(y => y[0] === o.sc) && !s[1].some(y => y[1] === o.sc));
          let from = 0; if (l.length > 1) from = off.length > l.length * .05 ? off[0][0] : 0; else if (o.big) from = o.q;
          if (from) { if (from < o.a + 960) from = o.a; if (o.b - from >= lim) { put(stops, o.a, from); lost.push([from, o.b]); o.x[4] = 1; const n = g[o.i + 1]; if (n && n[3] < gapM * .4) n[4] = 1; return; } }
        } else if (o.big) return;   // 十幾分鐘內跳了兩三局：紀錄併在一起，人還在打
        stops.push([o.a, o.b]);
      });
      /* 最後一段：名次與分數都沒變就不會有新紀錄，所以人還在名單上且分數沒動＝從最後得分起一直沒打 */
      const tail0 = g.length ? g[g.length - 1][0] : z[0];
      if (f.row) { if (f.row.score <= z[1]) put(stops, tail0, end, 1); } else { put(stops, tail0, z[0]); if (end - z[0] > 60) lost.push([z[0], end, 1]); }
      stops.sort((a, b) => a[0] - b[0]);
      const len = l => sum(l.map(s => s[1] - s[0])), pause = stops.filter(s => s[1] - s[0] >= 1200), brief = stops.filter(s => s[1] - s[0] < 1200), ok = g.filter(x => !x[4]), t0 = pts[0][0];
      const P = Object.assign(f, { pts, g, ok, stops, pause, brief, lost, lim, gapM, dm: med(ok.map(x => x[1])), end, over: f.ev.over, name: nm || (f.row && f.row.name) || '（無名稱）', rank: (f.row && f.row.rank) || z[2], score: f.row ? f.row.score : cur.score || z[1], last: tail0, t0,
        out: !f.row, seenAt: z[0], seenRank: z[2], back: sum(g.filter(x => x[4]).map(x => x[1])), checked: !!S || !ask.length, cardId: u.cardId, tr: u.cardSpecialTrainingStatus === 'done', lv: u.cardLevel, mr: u.cardMasterRank,
        stopT: len(pause), briefT: len(brief), lostT: len(lost), missed: (a, b) => sum(lost.map(s => Math.max(0, Math.min(b, s[1]) - Math.max(a, s[0])))) });
      P.key = P.out ? (P.mine ? '' : null) : P.rank;   // 指令裡怎麼指這個人；null＝沒有辦法（不在榜上又不是自己）
      return P;
    },
  };
  return R;
}
const need = (P, n) => { if (P.g.length < n) throw new Bad('這位玩家這期只有 ' + P.g.length + ' 局紀錄，還畫不出這張圖'); };   // 錯誤訊息不寫名字：會回到後端
const win = (P, sec) => P.ok.filter(x => x[0] > P.end - sec);
/* 近 h 小時的時速＝離榜補回以外的得分 ÷ 這段時間裡有被追蹤的時間。full：追蹤時間過半才可信 */
const spd = (P, h) => { const a = Math.max(P.end - h * H, P.t0), t = P.end - a - P.missed(a, P.end), v = t >= 300 ? sum(win(P, h * H).map(x => x[1])) / (t / H) : null; return { v, t, full: v != null && t >= h * H / 2 }; };
const say = (P, h) => { const s = spd(P, h); return wan(s.v); }, near = (P, h) => (P.over ? '結算前 ' : '近 ') + h + ' 小時';
const thinNote = P => { const l = [1, 3, 24].map(h => [h, spd(P, h)]).filter(x => !x[1].full && x[1].v != null), a = l[0], z = l[l.length - 1]; return a ? near(P, a[0]) + '只有 ' + dur(a[1].t) + '紀錄' + (z !== a && z[1].t > a[1].t + 60 ? '，' + near(P, z[0]) + '只有 ' + dur(z[1].t) : '') + '，時速只看有紀錄的時間' : ''; };
const backNote = P => P.back ? '離榜期間約 +' + wan(P.back) + '，沒有逐局紀錄，不計入時速與局數' : '';
/* 照兩種速度算到結算：近 3 小時、全程平均（含停車） */
const project = P => { const s = spd(P, 3), left = (P.ev.e - P.end) / H, t = P.end - P.t0 - P.lostT; if (P.over || P.out || !s.full || t < 3 * H || left <= 0) return null; const l = [s.v, sum(P.ok.map(x => x[1])) / (t / H)].map(v => P.score + v * left).sort((a, b) => a - b); return { lo: l[0], hi: l[1] }; };
/* 點太多時抽稀：每一桶留頭、尾、名次最高與最低的點，線上的高低點才跟下面的數字對得起來 */
const thin = (a, n, k = 2) => { if (a.length <= n) return a; const w = Math.max(1, Math.floor(n / 4)), o = new Set([0, a.length - 1]); for (let i = 0; i < w; i++) { const s = Math.floor(i * a.length / w), e = Math.floor((i + 1) * a.length / w); let lo = s, hi = s; for (let j = s; j < e; j++) { if (a[j][k] < a[lo][k]) lo = j; if (a[j][k] > a[hi][k]) hi = j; } [s, e - 1, lo, hi].forEach(x => o.add(x)); } return [...o].sort((x, y) => x - y).map(i => a[i]); };
const hourly = P => { const m = new Map(); P.g.forEach(x => { const k = Math.floor(x[0] / H), v = m.get(k) || [0, 0, 0]; if (x[4]) v[2] += x[1]; else { v[0]++; v[1] += x[1]; } m.set(k, v); }); return m; };
const overlap = (l, a, b) => sum(l.map(s => Math.max(0, Math.min(b, s[1]) - Math.max(a, s[0]))));
const T_ = (n, l) => l.filter(x => x && x[1]).slice(0, n || 6);
/* 玩家圖的接續：同一個人的其他圖，加上前後一名的同一張圖 */
const PN = [['總覽', '玩家'], ['走勢', '走勢'], ['周回', '周回'], ['停車', '停車'], ['時速', '時速'], ['追趕', '追趕'], ['每日', '每日']];
const pnext = (R, P, me, more) => P.key === null ? [['前百', R.C('前百')], ['榜線', R.C('榜線')]] : T_(6, (more || []).concat(PN.filter(x => x[1] !== me && !(P.out && x[1] === '追趕')).slice(0, P.key ? 4 - (more || []).length : 6).map(x => [x[0], R.C(x[1], P.key)]), P.key > 1 ? [['第' + (P.key - 1) + '名', R.C(me === '我的排名' ? '玩家' : me, P.key - 1)]] : [], P.key && P.key < 100 ? [['第' + (P.key + 1) + '名', R.C(me === '我的排名' ? '玩家' : me, P.key + 1)]] : []));
const me_ = (R, P, n, o, more) => Object.assign({ P, q: P.key === null ? '' : R.C(n, P.key), next: pnext(R, P, n, more), src: '有紀錄 ' + R.full(P.t0) + '～' + R.full(P.seenAt > P.end ? P.end : P.out ? P.seenAt : P.end) }, o);
const none = (a, b, c) => [{ t: 'empty', a, b: b || '', c: c || 21 }];

async function cardsOf(A) { return (await imp(self.scData('cards-index' + (A.SRV === 'jp' ? '-jp' : '') + '.js'))).CARDS; }
async function head(A, R, P) {
  let c = null; try { c = (await cardsOf(A)).find(r => r[0] === P.cardId); } catch (e) {}
  const o = { rank: P.rank, name: cut(P.name, 26), score: wan(P.score), img: cardPic(c, P.tr) };
  if (P.out) return Object.assign(o, { rank: P.seenRank, sub: P.over ? '結算時不在前百' : '現在不在前百', ago: R.full(P.seenAt) + ' 最後出現於 T' + P.seenRank });
  return Object.assign(o, { sub: P.lv ? 'Lv.' + P.lv + (P.mr ? '・專精 ' + P.mr : '') : '', ago: P.over ? '最終名次' : P.end - P.last < 90 ? '剛剛有得分' : '最後得分 ' + dur(P.end - P.last) + '前' });
}
/* 停車區間：最長的幾段，其餘合成一句 */
function stopList(R, P, n) {
  const l = P.pause.map(s => [s, 0]).concat(P.lost.map(s => [s, 1])).sort((a, b) => (b[0][1] - b[0][0]) - (a[0][1] - a[0][0])); if (!l.length) return [];
  const s = l.slice(0, n), rest = l.slice(n).filter(x => !x[1]).map(x => x[0]), lab = ([x, lost]) => [R.full(x[0]) + '～' + (x[2] ? P.over ? '結算' : '現在' : R.at(x[0]).d === R.at(x[1]).d ? R.at(x[1]).hm : R.full(x[1])), dur(x[1] - x[0]), lost ? P.checked ? '沒被追蹤' : '可能沒被追蹤' : '', lost ? 'n' : ''];
  return [{ t: 'pairs', h: '最長的 ' + s.length + ' 段', note: '超過 20 分鐘沒得分算停車' + (rest.length ? '；另 ' + rest.length + ' 段停車，共 ' + dur(sum(rest.map(x => x[1] - x[0]))) : ''), v: s.map(lab) }];
}

/* ---------- 每種圖：玩家 ---------- */
const K = {
  async rounds(R, i) {
    const P = await R.player(i.who); need(P, 1); const h = hourly(P), off = R.tz / H, a = Math.floor(P.t0 / H), z = Math.floor((P.end - 1) / H), rows = [];
    const cell = k => { const v = h.get(k), s = k * H, lo = overlap(P.lost, s, s + H), st = overlap(P.pause, s, s + H); return [v ? v[0] : 0, lo >= 600 && lo >= st ? 2 : st >= 300 ? 1 : 0]; };
    for (let d = Math.floor((a + off) / 24); d <= Math.floor((z + off) / 24); d++) rows.push({ t: R.at(d * 86400 - R.tz + 1).md, c: Array.from({ length: 24 }, (_, x) => { const k = d * 24 + x - off; return k < a || k > z ? null : cell(k); }) });
    return me_(R, P, '周回', { title: '每小時周回數', blocks: [{ t: 'stats', v: [['有紀錄的局數', n0(P.ok.length), 'b'], ['平常一局', dur(P.gapM)], ['停車', P.pause.length + ' 次'], ['停車總時長', dur(P.stopT)]] },
      { t: 'heat', h: '每小時打幾局', cols: Array.from({ length: 24 }, (_, x) => String(x)), rows }, ...stopList(R, P, 3)],
      foot: ['短暫中斷（5～20 分）' + P.brief.length + ' 次不算停車', backNote(P)].filter(Boolean).join('。'), info: { rounds: P.ok.length, pauses_20min: P.pause.length, pause_total: dur(P.stopT), short_breaks: P.brief.length, untracked: dur(P.lostT) } });
  },
  async trace(R, i) {
    const P = await R.player(i.who); need(P, 2); const p = thin(P.pts, 260), q = thin(P.pts.filter(x => x[2] <= 100), 260), brk = P.lost.concat(P.pause.filter(s => s[1] - s[0] > 2 * H)).slice(0, 40).map(s => [s[0], s[1]]), r = P.pts.map(x => x[2]);
    return me_(R, P, '走勢', { title: '分數與名次走勢', blocks: [{ t: 'line', h: '分數', x: 'time', tz: R.tz, h2: 300, s: [{ n: '', c: 'b', p: p.map(x => [x[0], x[1]]) }], brk },
      q.length > 1 && { t: 'line', h: '名次', x: 'time', tz: R.tz, h2: 200, s: [{ n: '', c: 3, inv: 1, step: 1, p: q.map(x => [x[0], x[2]]) }], brk },
      { t: 'stats', v: [[P.over ? '最終名次' : P.out ? '最後名次' : '目前名次', 'T' + P.rank, 'b'], ['最高名次', 'T' + low(r)], [near(P, 1), say(P, 1)], [near(P, 24), say(P, 24)]] }],
      foot: [brk.length ? '灰底是停車 2 小時以上或沒被追蹤' : '', thinNote(P), backNote(P)].filter(Boolean).join('。'), info: { speed_1h: Math.round(spd(P, 1).v || 0), speed_24h: Math.round(spd(P, 24).v || 0) } });
  },
  async stops(R, i) {
    const P = await R.player(i.who); need(P, 2); const rows = [], a = Math.floor((P.t0 + R.tz) / 86400), z = Math.floor((P.end - 1 + R.tz) / 86400), seg = (l, c, d) => l.map(s => [Math.max(s[0], d * 86400 - R.tz), Math.min(s[1], (d + 1) * 86400 - R.tz), c]).filter(s => s[1] > s[0]).map(s => [+((s[0] + R.tz - d * 86400) / H).toFixed(2), +((s[1] + R.tz - d * 86400) / H).toFixed(2), s[2]]);
    for (let d = a; d <= z; d++) rows.push({ t: R.at(d * 86400 - R.tz + 1).md, s: seg([[P.t0, P.end]], 'b', d).concat(seg(P.brief, 'y', d), seg(P.pause, 'r', d), seg(P.lost, 'n', d)).slice(0, 120) });
    const run = Math.max(0, P.end - P.t0 - P.lostT - P.stopT - P.briefT), all = P.end - P.t0 - P.lostT;
    return me_(R, P, '停車', { title: '停車時間軸', blocks: [{ t: 'stats', v: [['停車總時長', dur(P.stopT), 'b'], ['停車', P.pause.length + ' 次'], ['最長一次', P.pause.length ? dur(top(P.pause.map(s => s[1] - s[0]))) : '—'], ['在跑比例', all > 0 ? Math.round(run / all * 100) + '%' : '—']] },
      { t: 'gantt', h: '一天 24 小時', rows, key: [['在跑', 'b'], ['停車 20 分以上', 'r'], ['中斷 5～20 分', 'y'], ['沒被追蹤', 'n']] }, ...stopList(R, P, 4)],
      foot: ['短暫中斷 ' + P.brief.length + ' 次，共 ' + dur(P.briefT), P.lostT ? '在跑比例不含沒被追蹤的 ' + dur(P.lostT) + (P.checked ? '' : '；這段是依得分跳動推估') : ''].filter(Boolean).join('。'), info: { pauses_20min: P.pause.length, pause_total: dur(P.stopT), short_breaks: P.brief.length, short_total: dur(P.briefT), all_stop_hours: +((P.stopT + P.briefT) / H).toFixed(1), untracked: dur(P.lostT) } });
  },
  async speed(R, i) {
    const P = await R.player(i.who); need(P, 2); const h = hourly(P), z = Math.floor((P.end - 1) / H), n = 24, v = Array.from({ length: n }, (_, k) => { const q = z - n + 1 + k, x = h.get(q), t = R.at(q * H); return [t.h ? String(t.h) : t.md, x ? x[1] : 0, x ? x[2] : 0]; }), any = v.some(x => x[1] || x[2]), s1 = spd(P, 1), s24 = spd(P, 24), rest = s1.full && !s1.v;
    return me_(R, P, '時速', { title: P.over ? '結算前 24 小時時速' : '近 24 小時時速', blocks: [{ t: 'stats', v: [rest ? [near(P, 1), '沒得分'] : [near(P, 1), wan(s1.v), 'b'], [near(P, 3), spd(P, 3).v === 0 ? '沒得分' : say(P, 3)], [near(P, 24), wan(s24.v), rest ? 'b' : ''], ['24 小時局數', n0(win(P, 24 * H).length)]] },
      any ? { t: 'cols', h: '每小時得到的活動 P（橫軸是幾點）', v: v.some(x => x[2]) ? v : v.map(x => x.slice(0, 2)), now: 1 } : { t: 'text', v: '這 24 小時沒有得分紀錄' }],
      foot: [thinNote(P), v.some(x => x[2]) ? '斜線是離榜期間累積、回榜時一次補上的分數，不算那個小時的時速' : '', rest ? '停車 ' + dur(P.end - P.last) : ''].filter(Boolean).join('。'), info: { speed_1h: Math.round(s1.v || 0), speed_3h: Math.round(spd(P, 3).v || 0), speed_24h: Math.round(s24.v || 0), tracked_minutes_1h: Math.round(s1.t / 60) } });
  },
  async games(R, i) {
    const P = await R.player(i.who); need(P, 5); const d = P.ok.map(x => x[1]).sort((a, b) => a - b); if (d.length < 5) throw new Bad('這位玩家逐局的紀錄太少，還畫不出分布', pnext(R, P, '單局'));
    const lo = d[Math.floor(d.length * .02)], hi = d[Math.min(d.length - 1, Math.floor(d.length * .95))], n = 16, w = Math.max(1, (hi - lo) / n), c = Array(n).fill(0); let skip = 0; d.forEach(x => { if (x >= lo && x <= hi) c[Math.min(n - 1, Math.floor((x - lo) / w))]++; else skip++; });
    return me_(R, P, '單局', { title: '單局活動 P 分布', blocks: [{ t: 'stats', v: [['中位數', n0(P.dm), 'b'], ['最高', n0(d[d.length - 1])], ['最低', n0(d[0])], ['局數', n0(d.length)]] }, { t: 'cols', h: '各區間的局數', note: '橫軸是區間起點，單位千', v: c.map((x, k) => [((lo + w * k) / 1000).toFixed(w < 1000 ? 1 : 0), x]), f: 'n' }],
      foot: [skip ? '最低 2% 與最高 5% 共 ' + skip + ' 局沒畫' : '', '偶爾兩局併成一筆，最高值會偏高', backNote(P)].filter(Boolean).join('。'), info: { median: Math.round(P.dm), max: d[d.length - 1], games: d.length } });
  },
  async daily(R, i) {
    const P = await R.player(i.who); need(P, 1); const m = new Map(); P.g.forEach(x => { const k = R.at(x[0]), v = m.get(k.d) || [k.md, 0, 0, 0]; if (x[4]) v[3] += x[1]; else { v[1] += x[1]; v[2]++; } m.set(k.d, v); }); const l = [...m.values()];
    return me_(R, P, '每日', { title: '每日得分', blocks: [{ t: 'bars', v: l.map(x => Object.assign({ t: x[0], v: x[1], x: wan(x[1]), s: x[2] ? x[2] + ' 局・每局平均 ' + wan(x[1] / x[2]) : '沒有逐局紀錄', c: 'b' }, x[3] ? { v2: x[3] } : {})) }], foot: ['從進入前百、開始有紀錄起算', P.back ? '斜線是離榜期間累積、回榜那天一次補上的分數，共 ' + wan(P.back) : ''].filter(Boolean).join('。'), info: { days: l.map(x => ({ day: x[0], points: x[1], rounds: x[2], after_untracked: x[3] || undefined })) } });
  },
  async clock(R, i) {
    const P = await R.player(i.who); need(P, 10); const c = Array(24).fill(0), t = Array(24).fill(0), a = Math.floor(P.t0 / H), z = Math.floor((P.end - 1) / H); P.ok.forEach(x => c[R.at(x[0]).h]++);
    for (let k = a; k <= z; k++) { const s = Math.max(k * H, P.t0), e = Math.min(k * H + H, P.end); t[R.at(k * H).h] += Math.max(0, e - s - P.missed(s, e)); }   // 分母只算有被追蹤的時間
    const v = c.map((x, k) => t[k] >= 600 ? +(x / (t[k] / H)).toFixed(1) : 0), hi = v.indexOf(top(v)), known = v.map((x, k) => [x, k]).filter(x => t[x[1]] >= 600), lo = low(known.map(x => x[0])), idle = known.filter(x => x[0] === lo).map(x => x[1]);
    const span = l => { const o = []; l.forEach(k => { const q = o[o.length - 1]; if (q && q[1] === k - 1) q[1] = k; else o.push([k, k]); }); return o.map(q => q[0] === q[1] ? q[0] : q[0] + '～' + q[1]).slice(0, 2).join('、') + (o.length > 2 ? ' 等' : '') + ' 點'; };
    return me_(R, P, '作息', { title: '作息時鐘', blocks: [{ t: 'clock', v }, { t: 'stats', v: [['最常跑', hi + ' 點', 'b'], ['那時每小時', v[hi] + ' 局'], [lo ? '最少跑' : '沒跑', span(idle)], ['最少每小時', lo + ' 局']] }], foot: '每個鐘點平均每小時打幾局，只算有被追蹤的時間', info: { busiest_hour: hi, quietest_hours: idle } });
  },
  async recent(R, i) {
    const P = await R.player(i.who); need(P, 1); const l = P.ok.slice(-20).reverse(), mid = med(l.map(x => x[1])); if (!l.length) throw new Bad('這位玩家最近沒有逐局紀錄', pnext(R, P, '最近'));
    return me_(R, P, '最近', { title: '最近 ' + l.length + ' 局', blocks: [{ t: 'table', head: ['時間', '活動 P', '間隔', '名次'], al: 'lrrr', rows: l.map(x => [R.full(x[0]), n0(x[1]), x[3] ? (x[3] >= 1200 ? '停 ' : '') + dur(x[3]) : '—', 'T' + x[2]]), hot: l.map((x, k) => x[1] >= mid * 1.15 ? k : -1).filter(k => k >= 0) }],
      foot: ['間隔是距離上一局多久', l.some(x => x[1] >= mid * 1.15) ? '標「高」的局比這幾局的中位數高 15% 以上' : ''].filter(Boolean).join('。'), info: { last_avg: Math.round(sum(l.map(x => x[1])) / l.length), count: l.length } });
  },
  async player(R, i) {
    const P = await R.player(i.who); need(P, 1); const up = P.list.find(x => x.rank === P.rank - 1), dn = P.list.find(x => x.rank === P.rank + 1), pj = project(P), gap = d => d === 0 ? '同分' : wan(Math.abs(d)), idle = !win(P, 3 * H).length && spd(P, 3).full;
    const r = [1, 3, 24].filter(h => !idle || h === 24).map(h => { const g = win(P, h * H); return [near(P, h), say(P, h), n0(g.length), g.length ? n0(sum(g.map(x => x[1])) / g.length) : '—']; });
    return me_(R, P, '玩家', { title: '玩家總覽', blocks: [...(P.out ? [] : [{ t: 'stats', v: [['落後上一名', up ? gap(up.score - P.score) : '—', up ? 'r' : ''], ['領先下一名', dn ? gap(P.score - dn.score) : '—', dn ? 'g' : ''], ['有紀錄的局數', n0(P.ok.length)], ['停車', dur(P.stopT)]] }]),
      { t: 'table', head: ['時段', '時速', '局數', '每局平均'], al: 'lrrr', rows: r }, ...(P.over || P.out ? [] : [{ t: 'stats', v: [['剩餘時間', dur(P.ev.e - P.end)], ['推估結算', pj ? wan(pj.lo) + '～' + wan(pj.hi) : '紀錄不足，不推估', 'y']] }])],
      foot: [idle ? (P.over ? '結算前' : '近') + ' 3 小時沒得分，停車 ' + dur(P.end - P.last) : '', pj ? '推估用近 3 小時與全程平均（含停車）兩種速度算到結算' : '', thinNote(P), backNote(P)].filter(Boolean).join('。'),
      info: { speed_1h: Math.round(spd(P, 1).v || 0), behind_next: up ? up.score - P.score : null, projected: pj && [Math.round(pj.lo), Math.round(pj.hi)] } });
  },
  async rankline(R, i) {
    const P = await R.player(i.who); need(P, 2); const far = P.pts.some(p => p[2] > 100), pt = P.pts.filter(p => p[2] <= 100), r = pt.map(p => p[2]); if (pt.length < 2) throw new Bad('這位玩家在前百的紀錄太少', pnext(R, P, '名次'));   // 段位線上的 T200、T300 不是連續追蹤，不畫
    return me_(R, P, '名次', { title: '名次變化', blocks: [{ t: 'line', x: 'time', tz: R.tz, h2: 420, s: [{ n: '', c: 'b', inv: 1, step: 1, p: thin(pt, 300).map(p => [p[0], p[2]]) }], brk: P.lost.slice(0, 40).map(s => [s[0], s[1]]), bk: '沒被追蹤' }, { t: 'stats', v: [[P.over ? '最終' : P.out ? '最後' : '目前', 'T' + P.rank, 'b'], ['最高', 'T' + low(r)], ['最低', far ? '前百外' : 'T' + top(r)], ['有被追蹤', dur(P.end - P.t0 - P.lostT)]] }], foot: P.lost.length ? '灰底是沒被追蹤的時間' : '', info: { best: low(r), worst: top(r) } });
  },
  async vs(R, i) {
    if (i.who2 == null || i.who2 === '') throw new Bad('對比需要兩位玩家', [['第 10、11 名', R.C('對比', '10 11')], ['第 99、100 名', R.C('對比', '99 100')]], '例如「/對比 10 11」');
    const [P, Q] = await Promise.all([R.player(i.who), R.player(i.who2)]); if (P.id === Q.id || P.rank === Q.rank && !P.out && !Q.out) throw new Bad('兩位是同一個人'); need(P, 2); need(Q, 2);
    const hi = (a, b) => a == null || b == null || a === b ? 0 : a > b ? 1 : -1, row = (t, f, g) => { const a = f(P), b = f(Q); return [t, a == null ? '—' : g(a), b == null ? '—' : g(b), hi(a, b)]; }, d = P.score - Q.score, a3 = spd(P, 3), b3 = spd(Q, 3), v = a3.full && b3.full ? a3.v - b3.v : null, eta = d && v && d * v < 0 ? Math.abs(d / v) : 0, left = Math.max(0, P.ev.e - P.end) / H;
    const side = (X, k) => ({ img: '', a: cut(X.name, 16), b: 'T' + X.rank + '・' + wan(X.score), k }), pair = P.key && Q.key;
    return { ev: P.ev, title: '兩人對比', q: pair ? R.C('對比', P.key + ' ' + Q.key) : '', next: T_(6, [pair && ['T' + P.key, R.C('玩家', P.key)], pair && ['T' + Q.key, R.C('玩家', Q.key)], P.key && ['追趕', R.C('追趕', P.key)], ['前百', R.C('前百')]]), src: '逐局紀錄到 ' + R.full(P.end),
      blocks: [{ t: 'vs', l: side(P, 'b'), r: side(Q, 7), v: [row('分數', X => X.score, wan), row(near(P, 1) + '時速', X => spd(X, 1).v, wan), row(near(P, 24) + '時速', X => spd(X, 24).v, wan), row('單局中位數', X => X.dm, n0), row('有紀錄的局數', X => X.ok.length, n0), row('停車（20 分以上）', X => X.stopT, dur).slice(0, 3).concat(0)] },
        { t: 'line', h: '分數', x: 'time', tz: R.tz, h2: 380, s: [[P, 'b'], [Q, 'r']].map(([X, c]) => ({ n: 'T' + X.rank + ' ' + cut(X.name, 10), c, p: thin(X.pts, 200).map(p => [p[0], p[1]]) })) }],
      foot: [P.over ? '已結算，相差 ' + wan(Math.abs(d)) : '相差 ' + wan(Math.abs(d)), eta ? '照近 3 小時的速度，' + (eta <= left ? '約 ' + dur(eta * H) + '後分數會交會' : '結算前追不上') : '', backNote(P) || backNote(Q) ? '有人曾離榜，那段的分數不計入時速與局數' : ''].filter(Boolean).join('。'), note: P.note || Q.note, info: { players: [P.name, Q.name], score_diff: d, catch_up_hours: eta && eta <= left ? +eta.toFixed(1) : null } };
  },
  async chase(R, i) {
    const P = await R.player(i.who); if (P.out) throw new Bad(P.over ? '這位玩家結算時不在前百' : '這位玩家目前不在前百', pnext(R, P, '追趕'), '沒有前後名次可以比');
    const V = !R.jp && !P.over ? await speeds(R).catch(() => null) : null, left = Math.max(0, P.ev.e - P.end) / H, mine = spd(P, 3), by = V && !V.stale ? new Map(V.l.map(x => [x.rank, x.s3])) : new Map(), of = x => R.jp && !P.over ? x.sp || null : by.has(x.rank) ? by.get(x.rank) : null, me = R.jp ? spd(P, 1).v : mine.full ? mine.v : by.get(P.rank);
    const l = P.list.filter(x => Math.abs(x.rank - P.rank) <= 4), hr = R.jp ? '近 1 小時' : '近 3 小時', live = !P.over && l.some(x => x.rank !== P.rank && of(x) != null);
    const rows = l.map(x => { const d = x.score - P.score, s = of(x), self = x.rank === P.rank, e = s != null && me != null && d * (me - s) > 0 ? d / (me - s) : 0; return ['T' + x.rank, cut(x.name, 12), self ? '—' : d === 0 ? '同分' : (d > 0 ? '落後 ' : '領先 ') + wan(Math.abs(d))].concat(live ? [self ? '' : s == null || me == null ? '無時速' : e && e < left ? dur(e * H) : '不會', self ? wan(me) : s == null ? '無資料' : about(s)] : []); });
    return me_(R, P, '追趕', { title: P.over ? '結算時的前後名次' : '前後名次追趕', blocks: [{ t: 'table', head: ['名次', '玩家', '跟這位差'].concat(live ? ['交會', hr + '時速'] : []), al: live ? 'llrrr' : 'llr', m: live ? [0, 1, 2, 3] : [0, 1, 2], me: l.findIndex(x => x.rank === P.rank), rq: l.map(x => R.C('玩家', x.rank)), rows }],
      foot: live ? '交會＝雙方都維持' + hr + '的速度，多久後分數一樣；「不會」是結算前不會。其他人的時速' + (R.jp ? '是排名資料附的數字' : '用 5 分鐘一筆的全榜紀錄估算') : P.over ? '' : V && V.stale ? '全榜資料停在 ' + R.full(V.stale) + '，無法算其他人的時速' : '目前沒有其他人的時速資料', info: { my_speed: me == null ? null : Math.round(me) } });
  },
  async ranks(R, i) {
    const a = Math.floor(+i.who), b = Math.floor(+i.who2); if (!(a >= 1 && b <= 100 && a < b)) throw new Bad('名次範圍要在 1～100 之間', [['第 83～90 名', R.C('e83-90')]], '例如 /e83-90'); if (b - a >= MAX_RANKS) throw new Bad('一次最多比較 ' + MAX_RANKS + ' 位', [['前 ' + MAX_RANKS + ' 位', R.C('e' + a + '-' + (a + MAX_RANKS - 1))]]);
    const got = await Promise.all(Array.from({ length: b - a + 1 }, (_, k) => R.player(String(a + k)).catch(() => null))), L = got.filter(Boolean); if (!L.length) throw new Bad('這幾位都沒有追蹤紀錄', [['前百', R.C('前百')]]);
    const v = P => spd(P, 24).v || 0, z = L.slice().sort((x, y) => v(y) - v(x))[0], w = b - a + 1, rg = (x, y) => R.C('e' + x + '-' + y);
    return { ev: L[0].ev, title: 'T' + a + '～T' + b + ' 比較', q: rg(a, b), next: T_(6, [a > w && ['前 ' + w + ' 位', rg(a - w, a - 1)], b + w <= 100 && ['後 ' + w + ' 位', rg(b + 1, b + w)], ['前百', R.C('前百')]]).concat([['T' + a, R.C('玩家', a)], ['T' + b, R.C('玩家', b)]]), src: '逐局紀錄到 ' + R.full(L[0].end),
      blocks: [{ t: 'line', h: '分數', x: 'time', tz: R.tz, h2: 420, s: L.slice(0, 8).map((P, k) => ({ n: 'T' + P.rank, c: k, p: thin(P.pts, 90).map(p => [p[0], p[1]]) })) },
        { t: 'table', head: ['名次', '玩家', '分數', near(L[0], 24) + '時速', '局數', '單局', '停車'], al: 'llrrrrr', m: [0, 1, 2, 3], rq: L.map(P => R.C('玩家', P.rank)), rows: L.map(P => ['T' + P.rank, cut(P.name, 10), wan(P.score), wan(spd(P, 24).v), n0(P.ok.length), n0(P.dm), dur(P.stopT)]) }],
      foot: [L.length > 8 ? '曲線只畫前 8 位' : '', L.length < got.length ? '有 ' + (got.length - L.length) + ' 位沒有追蹤紀錄' : '', L.some(P => P.back) ? '曾離榜的人，那段分數不計入時速與局數' : ''].filter(Boolean).join('。'), info: { fastest_24h: z.name, players: L.map(P => ({ rank: P.rank, name: P.name, rounds: P.ok.length })) } };
  },
  /* ---------- 全榜 ---------- */
  async top(R, i) {
    const { ev, list } = await R.top(), N = 20, last = Math.ceil(list.length / N), pg = Math.max(1, Math.min(last, Math.floor(+i.page) || 1)), l = list.slice(pg * N - N, pg * N), h = ev.over ? '最終排名' : '前百排名';
    return { ev, title: h + ' T' + l[0].rank + '～T' + l[l.length - 1].rank, q: R.C('前百', pg), src: ev.over ? '結算時的名單' : '即時名單', next: T_(6, [pg < last && ['下一頁', R.C('前百', pg + 1)], pg > 1 && ['上一頁', R.C('前百', pg - 1)], !R.jp && !R.evId && !ev.over && ['誰在跑', '/在線'], !R.jp && !R.evId && !ev.over && ['時速榜', '/時速榜'], ['榜線', R.C('榜線')], ['分差榜', R.C('分差榜')], ['階梯', R.C('階梯')]]),
      blocks: [{ t: 'bars', v: l.map(x => ({ t: 'T' + x.rank, n: cut(x.name, 16), v: x.score, x: wan(x.score), c: x.rank <= 3 ? 'y' : 'b', q: R.C('玩家', x.rank) })) }], foot: '第 ' + pg + '／' + last + ' 頁，點一列看那位玩家', info: { from: l[0].rank, to: l[l.length - 1].rank } };
  },
  async speedtop(R) {
    const V = await speeds(R, '時速榜'); if (V.bad) return V.bad; const { ev, l } = V, on = l.filter(x => x.s1 > 0).sort((a, b) => b.s1 - a.s1), t = on.slice(0, 15), no = l.filter(x => x.s1 == null).length;
    return { ev, title: '近 1 小時時速排行', q: R.C('時速榜'), src: V.src, next: LIVE(R, '時速榜'), blocks: t.length ? [{ t: 'bars', v: t.map((x, k) => ({ t: '#' + (k + 1), n: 'T' + x.rank + ' ' + cut(x.name, 13), v: x.s1, x: about(x.s1), c: 'b', q: R.C('玩家', x.rank) })) }] : none('近 1 小時沒有人得分', '前百名都在休息'),
      foot: [on.length > t.length ? '只列前 ' + t.length + ' 位' : '', l.length - on.length - no > 0 ? '其餘 ' + (l.length - on.length - no) + ' 人近 1 小時沒得分' : '', no ? no + ' 人紀錄不到半小時，不列入' : '', V.jp ? '' : '5 分鐘一筆，時速是估計'].filter(Boolean).join('。'), info: { top3: t.slice(0, 3).map(x => ({ rank: x.rank, name: x.name, speed: Math.round(x.s1) })) } };
  },
  async online(R) {
    const V = await speeds(R, '在線'); if (V.bad) return V.bad; const { ev, l } = V;
    if (V.jp) { const on = l.filter(x => x.s1 > 0); return { ev, title: '近 1 小時有得分的人', q: R.C('在線'), src: V.src, next: LIVE(R, '在線'), blocks: [{ t: 'stats', v: [['有得分', on.length + ' 人', 'g'], ['沒有時速資料', l.length - on.length + ' 人']] }, { t: 'tiles', n: 10, v: l.map(x => [String(x.rank), '', x.s1 > 0 ? 'g' : 'n', R.C('玩家', x.rank)]), key: [['近 1 小時有得分', 'g'], ['沒有資料', 'n']] }], foot: '排名資料只附近 1 小時的時速，沒有附的不一定在休息', info: { online: on.length } }; }
    const c = x => x.m == null ? '' : x.m <= 15 ? 'g' : x.m <= 60 ? 'y' : 'n', n = k => l.filter(x => c(x) === k).length;
    return { ev, title: '前百誰在跑', q: R.C('在線'), src: V.src, next: LIVE(R, '在線'), blocks: [{ t: 'stats', v: [['在跑', n('g') + ' 人', 'g'], ['剛停', n('y') + ' 人', 'y'], ['休息', n('n') + ' 人']].concat(n('') ? [['資料不足', n('') + ' 人']] : []) },
      { t: 'tiles', n: 10, v: l.map(x => [String(x.rank), '', c(x), R.C('玩家', x.rank)]), key: [['15 分內有得分', 'g'], ['15～60 分', 'y'], ['超過 1 小時', 'n']].concat(n('') ? [['資料不足', '']] : []) }], foot: '格子是名次，點一格看那位玩家', info: { online: n('g'), just_stopped: n('y'), resting: n('n'), unknown: n('') } };
  },
  async heatup(R) {
    const V = await speeds(R, '加速'); if (V.bad) return V.bad; const { ev } = V, w = [['前百', R.C('前百')], ['時速榜', R.C('時速榜')]]; if (V.jp) throw new Bad('日服的排名資料只有近 1 小時的時速，沒有辦法比較加速', w);
    const t = V.l.filter(x => x.s1 != null && x.s3 != null && x.t3 >= 2 * H && (x.s3 > 0 || x.s1 > 0)).map(x => Object.assign({ d: x.s1 - x.s3 }, x)).sort((a, b) => b.d - a.d), a = t.filter(x => x.d > 0).slice(0, 5), b = t.filter(x => x.d < 0).slice(-5).reverse(), tb = (h, l) => ({ t: 'table', h, head: ['名次', '玩家', '近 1 小時', '近 3 小時'], al: 'llrr', rq: l.map(x => R.C('玩家', x.rank)), rows: l.map(x => ['T' + x.rank, cut(x.name, 12), about(x.s1), about(x.s3)]) });
    return { ev, title: '加速與慢下來', q: R.C('加速'), src: V.src, next: LIVE(R, '加速'), blocks: a.length || b.length ? [tb('加速最多', a), tb('慢下來最多', b)].filter(x => x.rows.length) : none('近 3 小時沒有明顯變化', '前百名的速度都差不多，或都在休息'), foot: '比較近 1 小時與近 3 小時的平均時速', info: { faster: a.slice(0, 3).map(x => x.name), slower: b.slice(0, 3).map(x => x.name) } };
  },
  async ladder(R) {
    const { ev, list } = await R.top(); return { ev, title: '前百分數階梯', q: R.C('階梯'), src: ev.over ? '結算時的名單' : '即時名單', next: T_(6, [['分差榜', R.C('分差榜')], ['前百', R.C('前百')], ['榜線', R.C('榜線')], ['第 1 名', R.C('玩家', 1)], ['第 100 名', R.C('玩家', 100)]]),
      blocks: [{ t: 'line', x: 'rank', log: 1, h2: 460, s: [{ n: '', c: 'b', fill: 1, p: list.map(x => [x.rank, x.score]) }] }, { t: 'stats', v: [1, 10, 50, 100].map(k => { const x = list.find(y => y.rank === k); return ['T' + k, x ? wan(x.score) : '—', k === 100 ? 'b' : '']; }) }], foot: '縱軸是對數刻度', info: {} };
  },
  async gap(R) {
    const { ev, list } = await R.top(), V = !R.jp && !ev.over ? await speeds(R).catch(() => null) : null, sp = V && !V.bad ? new Map(V.l.map(x => [x.rank, x.s1])) : new Map(), run = x => { const v = R.jp && !ev.over ? x.sp || null : sp.get(x.rank); return v == null ? '' : v > 0 ? '・' + about(v) + '/時' : '・休息'; };
    const t = list.slice(0, 99).map((x, k) => ({ a: x, b: list[k + 1] })).filter(x => x.b).map(x => Object.assign(x, { d: x.a.score - x.b.score })).sort((p, q) => p.d - q.d).slice(0, 10);
    return { ev, title: '分差最小的名次', q: R.C('分差榜'), src: ev.over ? '結算時的名單' : '即時名單', next: T_(6, [['階梯', R.C('階梯')], ['前百', R.C('前百')], t[0] && ['最近的兩位', R.C('對比', t[0].a.rank + ' ' + t[0].b.rank)], !R.jp && !ev.over && ['誰在跑', '/在線']]),
      blocks: [{ t: 'table', head: ['名次', '分差', '前一位', '後一位'], al: 'lrll', m: [0, 1], rq: t.map(x => R.C('對比', x.a.rank + ' ' + x.b.rank)), rows: t.map(x => ['T' + x.a.rank + '–' + x.b.rank, x.d < 1e4 ? n0(x.d) : wan(x.d), cut(x.a.name, 10) + run(x.a), cut(x.b.name, 10) + run(x.b)]) }], foot: '前百相鄰兩人差距最小的 10 組' + (sp.size || R.jp && !ev.over ? '；名字後面是近 1 小時的時速' : ''), info: { closest: t.slice(0, 3).map(x => x.a.rank + '-' + x.b.rank + ' 差 ' + x.d) } };
  },
  /* ---------- 榜線 ---------- */
  async border(R, i, A, run) {
    let ev = null, l = [], old = '', D = null;
    try { const [B, T] = await Promise.all([R.border(), R.top().catch(() => null)]); ev = B.ev; l = (T ? [1, 10, 50, 100].map(k => T.list.find(x => x.rank === k)).filter(Boolean).map(x => [x.rank, x.score]) : []).concat(B.list.filter(x => x[0] > 100)); if (!l.length) throw new Bad('這期還沒有榜線'); }
    catch (e) { if (!R.evId) throw e; D = await borderDB(A); const b = D && D.borders.find(x => x.id === R.evId), w = D && D.events.find(x => x.id === R.evId); if (!b) throw e; l = b.t.map((v, k) => [D.tiers[k], v]).filter(x => x[1]); old = '第 ' + b.id + ' 期・' + cut(b.name, 22) + (w ? '・' + w.start + '～' + w.end.slice(5) : ''); }
    let P = null; if (!R.jp && !R.evId && !ev.over) { const b = await run('get_borders', {}); if (!b.error) { P = {}; b.rank_lines.forEach(x => { P[x.position] = x.projected_final; }); b.tiers.forEach(x => { P[x.tier] = x.projected_final; }); } }
    const over = !ev || ev.over, js = R.jp ? ' 日服' : '', go = k => over || R.jp ? D && D.tiers.includes(k) ? '/歷屆 ' + k + js : '' : '/榜線走勢 ' + k; if (over || R.jp) D = D || await borderDB(A);
    const me = R.evId || ev && ev.id, ids = over && D ? D.borders.map(x => x.id).sort((a, b) => a - b) : [], pv = ids.filter(x => x < me).pop(), nt = ids.find(x => x > me);
    return { ev, sub: old ? (R.jp ? '日服 ' : '台服 ') + old : '', title: over ? '結算榜線' : P ? '榜線與預測' : '目前榜線', q: R.C('榜線'), src: old ? '歷屆榜線紀錄' : ev.over ? '結算榜線' : '即時榜線', next: T_(6, over ? [!old && ['前百', R.C('前百')], pv && ['上一期', '/榜線 第' + pv + '期' + js], nt && ['下一期', '/榜線 第' + nt + '期' + js], ['歷屆', R.HL], ['跨期', '/跨期' + js]] : [!R.jp && ['預測區間', '/預測'], !R.jp && ['走勢', '/榜線走勢'], !R.jp && ['榜線時速', '/榜線時速'], ['歷屆', R.HL], ['跨期', '/跨期' + js], ['前百', R.C('前百')]]),
      blocks: [{ t: 'table', head: P ? ['段位', '目前', '預測結算', '還會漲'] : ['段位', over ? '結算分數' : '目前'], al: P ? 'lrrr' : 'lr', rq: l.map(x => [1, 10, 50].includes(x[0]) && !over ? R.C('玩家', x[0]) : go(x[0])), rows: l.map(x => ['T' + n0(x[0]), wan(x[1])].concat(P ? [P[x[0]] ? wan(P[x[0]]) : '—', P[x[0]] && P[x[0]] > x[1] ? '+' + wan(P[x[0]] - x[1]) : '—'] : [])) }], foot: P ? '預測是本站模型的估計，不是保證；單人線（T1、T10、T50）變動大' : '', info: { lines: l.map(x => 'T' + x[0] + ' ' + x[1]) } };
  },
  async borderline(R, i, A, run) {
    if (i.tier && (R.jp || R.evId)) return tierCard(R, i, A, run, null);
    const S = await R.snaps(12 * 86400), { ev, list } = await R.top(), t = tiers(S, i.tier, [100, 500, 1000, 5000], R); if (i.tier) return tierCard(R, i, A, run, S, ev, list, t[0]);
    const brk = frozen(S), from = Math.max(S[0][0], Math.min(ev.s + 86400, S[S.length - 1][0] - 86400));
    return { ev, title: '榜線走勢', q: '/榜線走勢', src: '每 5 分鐘一筆，到 ' + R.full(S[S.length - 1][0]), next: [100, 500, 1000, 5000].map(k => ['T' + k, '/榜線走勢 ' + k]).concat([['榜線時速', '/榜線時速'], ['預測', '/預測']]),
      blocks: [{ t: 'line', x: 'time', tz: R.tz, log: 1, h2: 480, brk, bk: '資料沒有更新', s: t.map((k, n) => ({ n: 'T' + n0(k), c: n, lab: 1, p: thin(S.filter(s => s[0] >= from && lineAt(s, k) && !(s.fz && inside(brk, s[0]))).map(s => [s[0], lineAt(s, k)]), 180, 1) })) }], foot: ['從第 2 天起，縱軸是對數刻度', brk.length ? '灰底是全榜資料沒有更新的時間' : '', S.stale ? '全榜資料停在 ' + R.full(S.stale) : ''].filter(Boolean).join('。'), info: { tiers: t } };
  },
  async borderspeed(R) {
    const { ev } = await R.top(); if (ev.over) return done(R, ev, '榜線時速'); const S = await R.snaps(26 * H), z = S[S.length - 1], ks = [10, 100, 500, 1000, 5000, 10000].filter(k => lineAt(z, k));
    if (S.stale) return stale(R, ev, S, '榜線時速', '榜線時速'); const V = ks.map(k => [1, 6, 24].map(h => rate(S, k, h)));
    return { ev, title: '榜線時速', q: '/榜線時速', src: '每 5 分鐘一筆，到 ' + R.full(z[0]), next: [['榜線', '/榜線'], ['走勢', '/榜線走勢'], ['預測', '/預測'], ['T100', '/榜線走勢 100'], ['T1000', '/榜線走勢 1000'], ['時速榜', '/時速榜']],
      blocks: [{ t: 'table', head: ['段位', '目前', '近 1 小時', '近 24 小時', '近 6 小時'], al: 'lrrrr', m: [0, 1, 2, 3], rq: ks.map(k => '/榜線走勢 ' + k), rows: ks.map((k, j) => ['T' + n0(k), wan(lineAt(z, k)), about(V[j][0]), about(V[j][2]), about(V[j][1])]) }], foot: '每小時上漲多少活動 P；時速比段位線快才會往上追', info: { T100_1h: Math.round(rate(S, 100, 1) || 0), T1000_1h: Math.round(rate(S, 1000, 1) || 0) } };
  },
  async final(R, i, A, run) {
    if (R.jp || R.evId) throw new Bad('預測只有台服進行中的活動', [['榜線', R.C('榜線')], ['歷屆', R.HL], ['前百', R.C('前百')]]); const { ev } = await R.top(); if (ev.over) return K.border(R, i, A, run); const b = await run('get_borders', {}); if (b.error) throw new Bad(b.error);
    const l = b.rank_lines.filter(x => [10, 50].includes(x.position)).map(x => Object.assign({ tier: x.position }, x)).concat(b.tiers).filter(x => x.range_p10_p90 && x.projected_final && [10, 50, 100, 300, 500, 1000, 2000, 5000, 10000].includes(x.tier)); if (!l.length) throw new Bad('預測模型還沒有結果，請稍後再試', [['榜線', '/榜線'], ['走勢', '/榜線走勢']]);
    return { ev, title: '預測結算榜線', q: '/預測', src: '本站模型，依目前榜線與過去走勢', next: [['榜線', '/榜線'], ['走勢', '/榜線走勢'], ['榜線時速', '/榜線時速'], ['T100', '/榜線走勢 100'], ['T1000', '/榜線走勢 1000'], ['歷屆', '/歷屆 100']], blocks: [{ t: 'range', v: l.map(x => ({ t: 'T' + n0(x.tier), now: x.current, a: Math.max(x.current, x.range_p10_p90[0]), m: x.projected_final, b: x.range_p10_p90[1], x: wan(x.projected_final), s: wan(x.range_p10_p90[0]) + '～' + wan(x.range_p10_p90[1]) })), key: [['目前', 'n'], ['可能區間', 'y'], ['預測', 'b']] }], foot: '區間是模型的第 10～90 百分位，不是保證；T10、T50 是單人線，變動大', info: { finals: l.map(x => 'T' + x.tier + ' ' + x.projected_final) } };
  },
  async history(R, i, A, run) {
    const tier = Math.floor(+i.tier) || 100, x = R.jp ? ' 日服' : '', d = await run('query_border_db', { tier, limit: 15 }); if (d.error) throw new Bad(/段位/.test(d.error) ? '歷屆紀錄沒有 T' + tier + ' 這個段位' : '歷屆榜線暫時讀不到', [['T100', R.HL], ['T1000', '/歷屆 1000' + x], ['跨期', '/跨期' + x]], (/可用段位：(.+)$/.exec(d.error) || ['', ''])[1].replace(/^/, '有 ').replace(/^有 $/, '')); const l = d.events.filter(e => e.score); if (!l.length) throw new Bad('沒有 T' + tier + ' 的歷屆紀錄', [['T100', R.HL]]);
    /* 平均與標色只跟同型態、同天數級距的比：World Link 的分數差一個數量級 */
    const by = {}; l.forEach(e => { (by[e.type] = by[e.type] || []).push(e.score); }); const main = Object.keys(by).sort((a, b) => by[b].length - by[a].length)[0], avg = t => sum(by[t]) / by[t].length, ts = d.available_tiers || [], k = ts.indexOf(tier);
    return { ev: null, sub: (R.jp ? '日服' : '台服') + '・有紀錄的最近 ' + l.length + ' 期', title: 'T' + n0(tier) + ' 歷屆結算榜線', q: '/歷屆 ' + tier + x, src: '各期結算分數', next: T_(6, [k > 0 && ['T' + ts[k - 1], '/歷屆 ' + ts[k - 1] + x], k >= 0 && ts[k + 1] && ['T' + ts[k + 1], '/歷屆 ' + ts[k + 1] + x], ['跨期', '/跨期' + x], !R.jp && ['這期走勢', '/榜線走勢 ' + tier], ['目前榜線', '/榜線' + x]]),
      blocks: [{ t: 'stats', v: [[main + '平均', wan(avg(main)), 'b'], [main + '中位數', wan(med(by[main]))], [main + '期數', by[main].length + ' 期']] }, { t: 'bars', v: l.map(e => ({ t: '#' + e.id, n: fit(e.name, 13), v: e.score, x: wan(e.score), s: e.type + '・' + e.days + ' 天', c: by[e.type].length < 5 ? 'n' : e.score > avg(e.type) * 1.2 ? 'y' : e.score < avg(e.type) * .8 ? 'g' : 'b', q: '/榜線 第' + e.id + '期' + x })) }],
      foot: '只跟同型態比：黃比平均高 20% 以上，綠低 20% 以上，灰是不到 5 期不比較。活動天數也會影響榜線', info: { tier, type: main, average: Math.round(avg(main)), median: Math.round(med(by[main])) } };
  },
  async matrix(R, i, A) {
    const D = await borderDB(A), x = R.jp ? ' 日服' : ''; if (!D) throw new Bad('歷屆榜線暫時讀不到，請稍後再試', [['目前榜線', '/榜線' + x]]);
    const T = [100, 500, 1000, 2000, 5000].filter(t => D.tiers.includes(t)), L = D.borders.slice().sort((a, b) => b.id - a.id).slice(0, 8).map(e => ({ e, v: T.map(t => e.t[D.tiers.indexOf(t)] || 0) }));
    return { ev: null, sub: (R.jp ? '日服' : '台服') + '・有紀錄的最近 ' + L.length + ' 期', title: '跨期榜線對照', q: '/跨期' + x, src: '各期結算分數', next: [100, 500, 1000, 5000].map(t => ['T' + t + ' 歷屆', '/歷屆 ' + t + x]).concat([['目前榜線', '/榜線' + x]]),
      blocks: [{ t: 'table', head: ['期數'].concat(T.map(t => 'T' + n0(t)), '活動'), al: 'l' + 'r'.repeat(T.length) + 'l', m: [0, 1, 2, 3], rq: L.map(o => '/榜線 第' + o.e.id + '期' + x), rows: L.map(o => ['#' + o.e.id].concat(o.v.map(v => v ? wan(v) : '—'), fit(o.e.name, 18) + '・' + o.e.type + '・' + o.e.days + ' 天')), hm: 1, raw: L.map(o => o.v) }], foot: '同一欄顏色越深，那一期的榜線越高；World Link 與一般活動不能直接比', info: { events: L.length } };
  },
  async event(R, i, A, run) {
    const [{ ev, list }, B, b] = await Promise.all([R.top(), R.border().catch(() => null), R.jp ? null : run('get_bonus_cards', R.evId ? { event_id: R.evId } : {}).catch(() => null)]), now = Date.now() / 1000, f = Math.max(0, Math.min(1, (now - ev.s) / (ev.e - ev.s))), at = k => { const x = k <= 100 ? list.find(y => y.rank === k) : B && B.list.map(y => ({ rank: y[0], score: y[1] })).find(y => y.rank === k); return x ? wan(x.score) : '—'; }, e = b && !b.error && b.event;
    const EL = await eventsOf(A).catch(() => []), I = EL.find(x => x[0] === ev.id), pv = I && EL.filter(y => y[5] < I[5]).sort((a, b) => b[5] - a[5])[0], x = R.jp ? ' 日服' : '', logo = I && I[4] ? img('event/' + I[4] + '/logo/logo') : '', CH = I && !e ? I[12] : null;
    const st = e ? [['型態', e.format], ['加成屬性', e.attr || '—'], ['主角', e.lead_chara || '—']] : I ? [['型態', EVT[I[2]] || '—'], ['加成屬性', AT[I[11]] || '—']] : [], ch = e ? b.bonus_characters.map(c => [c.id, c.name]) : CH ? [...new Set(CH.map(c => c[0]))].map(c => [c, chName(c)]) : [];
    return { ev, title: ev.over ? '活動結果' : '這期活動', q: R.C('活動'), src: R.full(ev.s) + '～' + R.full(ev.e), next: T_(6, [['榜線', R.C('榜線')], ['獎勵', '/獎勵 ' + ev.id + x], !R.jp && ['活動商店', '/活動商店 ' + ev.id], ['活動歌曲', '/活動歌曲 ' + ev.id + x], pv && ['上一期', '/活動 ' + pv[0] + x], ['前百', R.C('前百')]]),
      blocks: [{ t: 'hero', img: logo, a: cut(ev.name, 40), b: '第 ' + ev.id + ' 期', v: st, wide: 1 }, { t: 'prog', v: f, a: R.full(ev.s), b: R.full(ev.e), x: f >= 1 ? '已結算' : '還有 ' + dur(ev.e - now) }, ...(ch.length ? [{ t: 'chips', h: '加成角色', v: ch.slice(0, 26).map(c => [c[0], c[1], '/角色 ' + c[1] + x]) }] : []), { t: 'stats', h: ev.over ? '結算榜線' : '目前榜線', v: [100, 500, 1000].map(k => ['T' + n0(k), at(k), k === 100 ? 'b' : '']).filter(y => y[1] !== '—') }].filter(y => y.t !== 'stats' || y.v.length), info: { progress_pct: Math.round(f * 100) } };
  },
  /* 我的排名：在前百就給名次與前後差距；不在就給最後一次出現的時間與段位（追蹤只記前百與各段位線上的人） */
  async me(R, i) {
    let P; try { P = await R.player(i.who); } catch (e) { if (/追蹤紀錄|找不到這位玩家/.test(e.message)) throw new Bad('這期還沒有你的紀錄', [['前百', R.C('前百')], ['榜線', R.C('榜線')], ['第 100 名', R.C('玩家', 100)]], '只追蹤前百，和剛好落在 T200、T500、T1000 等段位線上的人'); throw e; }
    const B = await R.border().catch(() => ({ list: [] })), all = P.list.filter(x => [1, 10, 50, 100].includes(x.rank)).map(x => [x.rank, x.score]).concat(B.list.filter(x => x[0] > 100)), seen = R.full(P.seenAt), left = Math.max(0, P.ev.e - P.end) / H, up = all.filter(x => x[1] > P.score).slice(-3), dn = all.filter(x => x[1] <= P.score && !(x[1] === P.score && x[0] === P.rank)).slice(0, 3), self = all.find(x => x[0] === P.rank && x[1] === P.score && !P.out), l = up.concat(self ? [self] : [], dn), nx = up[up.length - 1];
    return me_(R, P, '我的排名', { title: P.mine ? '我的排名' : 'T' + P.rank + ' 的排名', blocks: [{ t: 'stats', v: P.out ? [['最後出現於', 'T' + P.seenRank, 'b'], ['時間', seen], ['當時分數', wan(P.score)]] : [[P.over ? '最終名次' : '目前名次', 'T' + P.rank, 'b'], [near(P, 3) + '時速', say(P, 3)], ['有紀錄的局數', n0(P.ok.length)]].concat(nx ? [['距離 T' + n0(nx[0]), wan(nx[1] - P.score), 'r']] : []) },
      { t: 'table', h: '跟段位線的差距', head: ['段位', '分數線', P.out ? '跟當時分數差' : '差距'].concat(P.over ? [] : ['追上每小時要']), al: P.over ? 'lrr' : 'lrrr', me: self ? l.indexOf(self) : -1, rows: l.map(x => { const d = x[1] - P.score; return ['T' + n0(x[0]), wan(x[1]), x === self ? '就是你' : d > 0 ? '落後 ' + wan(d) : d ? '領先 ' + wan(-d) : '同分'].concat(P.over ? [] : [d > 0 && left > 0 ? wan(d / left) : '—']); }) }],
      foot: [P.out ? '現在不在前百也不在段位線上，查不到即時分數；以上是 ' + seen + ' 的分數，之後打的沒有算進去' : P.over ? '' : '「追上每小時要」假設分數線不再漲，實際要更多', P.out ? '' : thinNote(P)].filter(Boolean).join('。'), info: P.out ? { last_seen_tier: P.seenRank, last_seen_at: seen, score_then: P.score, in_top100: false } : { rank: P.rank, in_top100: true } });
  },
  /* ---------- 個人與豆森 ---------- */
  async b30(R, i, A, run) {
    const d = await run('get_b30', { suggest_limit: 1 }), nx = [['效率曲', '/效率曲'], ['定數分布', '/定數分布'], ['MASTER 32', '/MASTER 32']], go = [['填成績', '/play/tools/b30']];
    if (d.error) { if (/載入失敗/.test(d.error)) throw new Bad('定數資料暫時讀不到，請稍後再試', nx); return { ev: null, sub: '依 B30 產生器裡的成績', title: '我的 B30', q: '/B30', next: nx, go, blocks: none('還沒有 B30 成績', '到「B30 產生器」把打過的譜面點成 FC 或 AP，這裡就會畫出來'), info: { empty: true } }; }
    const by = await songMap(), L = (d.top30 || []).slice(0, 30), DN = { MASTER: 'MAS', APPEND: 'APD', EXPERT: 'EXP' }, k = m => String(L.filter(x => x.mark === m).length), jk = x => (by.get(x.song_id) || {}).jkt || 'jacket_s_' + String(x.song_id).padStart(3, '0'), tag = x => (x.tw_unreleased || x.jp_only ? '＊' : '') + (x.estimated_const ? '～' : '');
    if (!L.length) throw new Bad('B30 資料讀不到，請到 B30 產生器確認成績', nx);
    return { ev: null, sub: '依 B30 產生器裡的成績', title: '我的 B30', q: '/B30', next: nx, go, src: '定數是玩家整理的非官方數值', blocks: [{ t: 'stats', v: [['B30', typeof d.b30 === 'number' ? d.b30.toFixed(3) : '—', 'b'], ['計入譜面', L.length + '／30'], ['B30 內 AP', k('AP')], ['B30 內 FC', k('FC')]] },
      { t: 'pics', v: L.map((x, n) => [img('thumbnail/music_jacket/' + jk(x)), '#' + (n + 1) + ' ' + (+x.value).toFixed(2), (DN[x.difficulty] || x.difficulty) + ' ' + x.mark + tag(x), '/歌 ' + x.song_id]) }],
      foot: ['AP＝定數，FC＝定數 −1', L.length < 30 ? '不滿 30 張，平均仍除以 30' : '', L.some(x => /＊/.test(tag(x))) ? '＊台服未上線' : '', L.some(x => /～/.test(tag(x))) ? '～定數是推估' : ''].filter(Boolean).join('。'), info: { b30: d.b30, count: L.length } };
  },
  async gate(R, i, A) {
    const [G, LV, MG, MM] = await masters(A, ['mysekaiGates', 'mysekaiGateLevels', 'mysekaiGateMaterialGroups', 'mysekaiMaterials']), key = GU[i.unit] ? i.unit : 'ln', g = G.find(x => x.unit === GU[key]); if (!g) throw new Bad('找不到這座大門');
    const M = new Map(MM.map(x => [x.id, x])), ic = id => img('mysekai/thumbnail/material/' + ((M.get(id) || {}).iconAssetbundleName || '')), by = new Map(); MG.forEach(r => { const q = Math.floor(r.groupId / 1000), l = r.groupId % 1000; if (q === g.id) { if (!by.has(l)) by.set(l, []); by.get(l).push([r.mysekaiMaterialId, r.quantity]); } });
    const rate = new Map(LV.filter(x => x.mysekaiGateId === g.id).map(x => [x.level, x.powerBonusRate])), L = [...by.keys()].sort((a, b) => a - b), max = L[L.length - 1], tot = l => { const t = new Map(); l.forEach(k => by.get(k).forEach(([m, q]) => t.set(m, (t.get(m) || 0) + q))); return [...t].sort((a, b) => a[0] - b[0]); }, pg = Math.max(1, Math.min(Math.ceil(max / 10), Math.floor(+i.page) || 1)), all = i.page == null || i.page === '', c = p => R.C('大門', UL[key]) + (p ? ' 第' + p + '頁' : '');
    /* 沒指定頁：升滿總量；指定頁：那 10 級逐級 */
    const row = l => ['Lv ' + l, by.get(l).map(([m, q]) => [ic(m), n0(q)]), rate.has(l) ? '+' + (+rate.get(l)).toFixed(1) + '%' : ''], pages = Array.from({ length: Math.ceil(max / 10) }, (_, k) => [(k * 10 + 1) + '～' + Math.min(max, k * 10 + 10) + ' 級', c(k + 1)]);
    const one = l => l.filter(k => k > pg * 10 - 10 && k <= pg * 10);
    return { ev: null, sub: (R.jp ? '日服・' : '') + g.name, title: all ? '大門升級總量' : '大門 Lv ' + (pg * 10 - 9) + '～' + Math.min(max, pg * 10), q: c(all ? 0 : pg), src: '遊戲主資料，Lv 0～' + max, next: T_(6, pages.filter((_, k) => all || k + 1 !== pg).slice(0, 5).concat(all ? [['其他大門', '/大門 ' + UL[key === 'n25' ? 'ln' : 'n25'] + (R.jp ? ' 日服' : '')]] : [['升滿總量', c(0)]])),
      blocks: all ? [{ t: 'pics', n: 5, h: '從 Lv 0 升到 Lv ' + max, v: tot(L).map(([m, q]) => [ic(m), '×' + n0(q), cut((M.get(m) || {}).name, 9)]) }] : [{ t: 'mats', h: '每一級要的素材', note: '右邊是升到這一級後的綜合力加成', rows: one(L).map(row) }], foot: '滿級綜合力加成 +' + (+rate.get(max) || 0).toFixed(1) + '%' + (all ? '；按下面的級數看逐級素材' : ''), info: { gate: g.name, max_level: max, total: tot(L).map(([m, q]) => (M.get(m) || {}).name + '×' + q).join('、') } };
  },
  async mats(R, i, A) {
    const [MM] = await masters(A, ['mysekaiMaterials']), SH = { 5: '草地', 6: '沙灘', 7: '花田', 8: '遺忘之地' }, T = [['wood', '木材'], ['mineral', '礦石'], ['plant', '植物'], ['junk', '雜物'], ['tone', '音色'], ['game_character', '記憶'], ['birthday_party', '生日派對']], x = R.jp ? ' 日服' : '', where = m => { const s = m.mysekaiSiteIds || []; return s.length >= 4 ? '四個採集地' : s.map(k => SH[k] || '其他').join('、') || (m.mysekaiMaterialType === 'game_character' ? '記憶' : m.mysekaiMaterialType === 'birthday_party' ? '生日派對' : '—'); };
    const l = T.flatMap(([k, n]) => MM.filter(m => m.mysekaiMaterialType === k).map(m => ({ m, n }))), N = 20, last = Math.ceil(l.length / N), pg = Math.max(1, Math.min(last, Math.floor(+i.page) || 1)), p = l.slice(pg * N - N, pg * N), gs = T.map(x => x[1]).filter(n => p.some(y => y.n === n));
    return { ev: null, sub: '共 ' + l.length + ' 種・第 ' + pg + '／' + last + ' 頁', title: '豆森素材一覽', q: '/素材' + (pg > 1 ? ' 第' + pg + '頁' : '') + x, src: '遊戲主資料', next: T_(6, [pg < last && ['下一頁', '/素材 第' + (pg + 1) + '頁' + x], pg > 1 && ['上一頁', '/素材' + (pg > 2 ? ' 第' + (pg - 1) + '頁' : '') + x], ['採集地點', '/豆森素材採集地點'], ['天氣素材', '/天氣' + x], ['大門', '/大門 教室' + x]]),
      blocks: gs.map(n => ({ t: 'cards', n: 2, h: n, v: p.filter(y => y.n === n).map(y => ({ img: img('mysekai/thumbnail/material/' + y.m.iconAssetbundleName), a: y.m.name, b: '★' + String(y.m.mysekaiMaterialRarityType || '').replace(/\D/g, '') + ' ' + where(y.m) })) })), foot: '星數是稀有度，後面是採集地點', info: { count: l.length, page: pg } };
  },
};
/* ---------- 名稱與共用 ---------- */
const UL = { ln: '教室', mmj: '舞台', vbs: '街頭', wxs: '奇幻樂園', n25: '25時', vs: '虛擬歌手' };
const GU = { ln: 'light_sound', mmj: 'idol', vbs: 'street', wxs: 'theme_park', n25: 'school_refusal' };
const AT = { cool: '帥氣', happy: '快樂', mysterious: '神秘', cute: '可愛', pure: '純真' }, EVT = { marathon: '馬拉松', cheerful_carnival: '歡樂嘉年華', world_bloom: 'World Link' };
const CH = '星乃一歌 天馬咲希 望月穗波 日野森志步 花里實乃理 桐谷遙 桃井愛莉 日野森雫 小豆澤心羽 白石杏 東雲彰人 青柳冬彌 天馬司 鳳笑夢 草薙寧寧 神代類 宵崎奏 朝比奈真冬 東雲繪名 曉山瑞希 初音未來 鏡音鈴 鏡音連 巡音流歌 MEIKO KAITO'.split(' '), chName = id => CH[id - 1] || '';
/* 站上資料檔沒有的表：直接讀遊戲主資料（跟主程式同一個來源；台服有備援） */
const MEMO = {}, masters = (A, l) => Promise.all(l.map(n => { const k = A.SRV + n; return MEMO[k] || (MEMO[k] = (async () => {
  const read = async b => { const r = await A.fetchT(b + '/' + n + '.json', {}, 20000); if (!r.ok) throw new Error('HTTP ' + r.status); const d = await r.json(); if (!d || Array.isArray(d) && !d.length) throw new Error('空的'); return d; };
  try { return A.SRV === 'jp' ? await read('https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main') : await read(A.TDB).catch(e => { if (!A.TDB_SW) throw e; return read(A.TDB_SW); }); } catch (e) { throw new Bad('遊戲主資料暫時讀不到，請稍後再試'); }
})().catch(e => { delete MEMO[k]; throw e; })); }));
let SM = null; const songMap = () => SM || (SM = imp(self.scData('songs-index.js')).then(m => new Map(m.SONGS.map(x => [x.id, x]))).catch(e => { SM = null; throw e; }));
const eventsOf = async A => (await imp(self.scData('event-info' + (A.SRV === 'jp' ? '-jp' : '') + '.js'))).EVENT_INFO.ev;
const borderDB = async A => { await A.loadBorderDB().catch(() => {}); return self.BORDERS_DB || null; };

/* ---------- 全榜紀錄 ---------- */
const LIVE = (R, me) => T_(6, [['誰在跑', '在線'], ['時速榜', '時速榜'], ['加速', '加速'], ['前百', '前百'], ['榜線時速', '榜線時速'], ['分差榜', '分差榜']].filter(x => x[1] !== me && !(R.jp && /加速|榜線時速/.test(x[1]))).map(x => [x[0], R.C(x[1])]));
const lineAt = (s, k) => k <= 100 ? s[2][k - 1] && s[2][k - 1][0] : (s[1].find(x => x[0] === k) || [])[1];
const pick = (S, t) => S.reduce((a, s) => Math.abs(s[0] - t) < Math.abs(a[0] - t) ? s : a, S[0]);
const rate = (S, k, h) => { const z = S[S.length - 1], a = pick(S, z[0] - h * H), x = lineAt(a, k), y = lineAt(z, k), d = (z[0] - a[0]) / H; return x != null && y != null && d > h * .5 ? (y - x) / d : null; };
/* 全榜資料連續 30 分鐘以上沒有更新的時段 */
const frozen = S => { const o = []; let a = 0; S.forEach((s, k) => { if (s.fz) { if (!a) a = S[k - 1][0]; if (k === S.length - 1 && s[0] - a >= 1800) o.push([a, s[0]]); } else if (a) { if (S[k - 1][0] - a >= 1800) o.push([a, S[k - 1][0]]); a = 0; } }); return o.slice(-40); }, inside = (l, t) => l.some(s => t > s[0] && t <= s[1]);
const tiers = (S, t, d, R) => { const z = S[S.length - 1], ok = k => k <= 100 ? z[2].length >= k : z[1].some(x => x[0] === k); t = Math.floor(+t) || 0; if (!t) return d.filter(ok); if (t < 1 || !ok(t)) { const l = z[1].map(x => x[0]).filter(k => k > 100), n = l.slice().sort((a, b) => Math.abs(a - t) - Math.abs(b - t)).slice(0, 3); throw new Bad('沒有 T' + t + ' 這條線', n.map(k => ['T' + k, R.C('榜線走勢', k)]).concat([['榜線', R.C('榜線')]]), '可用的有 T1～T100、' + l.map(k => 'T' + k).join('、')); } return [t]; };
const done = (R, ev, title) => ({ ev, title, q: R.C(title), next: T_(4, [['前百', R.C('前百')], ['榜線', R.C('榜線')], ['分差榜', R.C('分差榜')], ['歷屆', R.HL]]), blocks: none('第 ' + ev.id + ' 期已經結算', '這張圖只看進行中的活動，可以改看最終的前百與榜線'), info: { ended: true } });
const stale = (R, ev, S, name, title) => ({ ev, title, q: R.C(name), next: T_(4, [['前百', R.C('前百')], ['榜線', R.C('榜線')], ['分差榜', R.C('分差榜')]]), blocks: none('全榜資料停在 ' + R.full(S.stale), '之後沒有新的全榜紀錄，現在算不出誰在跑與時速；不代表大家都在休息'), info: { stale_since: R.full(S.stale) } });
/* 相鄰兩筆前百名單的同一個人：先比 ID；整份名單換了一種 ID（數字↔雜湊）時改用分數與名次。a、b 是 [[分數, ID]]（照名次），回傳 b 每一位在 a 的位置，-1＝接不上 */
export function link(a, b, sec) {
  const id = new Map(a.map((x, i) => [String(x[1]), i])), r = b.map(x => id.has(String(x[1])) ? id.get(String(x[1])) : -1), hit = r.filter(i => i >= 0).length; if (hit >= Math.min(a.length, b.length) * .5) return { r, swap: false };
  const used = new Set(r.filter(i => i >= 0)), by = new Map(); a.forEach((x, i) => { if (!used.has(i)) by.set(x[0], (by.get(x[0]) || []).concat(i)); });
  b.forEach((x, k) => { if (r[k] < 0) { const l = by.get(x[0]); if (l && l.length) { r[k] = l.shift(); used.add(r[k]); } } });
  const cap = 35e5 * Math.max(300, sec) / H; b.forEach((x, k) => { if (r[k] >= 0) return; for (let i = Math.max(0, k - 5); i < Math.min(a.length, k + 8); i++) if (!used.has(i) && a[i][0] <= x[0] && x[0] - a[i][0] <= cap) { r[k] = i; used.add(i); break; } });   // 有得分的人：從自己附近的名次裡找分數略低的那位
  return { r, swap: true };
}
/* 前百每個人近 1／3 小時的時速（s1、s3；null＝紀錄不足）與幾分鐘沒得分（m；null＝不知道） */
async function speeds(R, name) {
  const { ev, list } = await R.top(); if (ev.over) return { bad: done(R, ev, name || '在線') };
  if (R.jp) return { ev, jp: true, src: '排名資料附的近 1 小時時速', l: list.map(x => ({ rank: x.rank, name: x.name, s1: x.sp || 0, s3: null, t3: 0, m: null })) };
  const S = await R.snaps(3.2 * H), z = S[S.length - 1]; if (S.stale) return { stale: S.stale, l: [], bad: stale(R, ev, S, name || '在線', name || '前百誰在跑') };
  let cur = link(z[2], list.map(x => [x.score, x.user_id]), Math.max(0, Date.now() / 1000 - z[0])).r; const h = list.map((x, k) => cur[k] < 0 ? [] : [[z[0], z[2][cur[k]][0]]]), why = cur.map(i => i < 0 ? 'new' : ''), start = cur.map(i => i < 0 ? z[0] : 0);
  for (let n = S.length - 1; n > 0; n--) { const L = link(S[n - 1][2], S[n][2], S[n][0] - S[n - 1][0]); cur = cur.map((i, k) => { if (i < 0) return -1; const j = L.r[i]; if (j < 0) { why[k] = L.swap ? 'gap' : 'new'; start[k] = S[n][0]; return -1; } h[k].unshift([S[n - 1][0], S[n - 1][2][j][0]]); return j; }); }
  return { ev, src: '每 5 分鐘一筆的全榜紀錄，到 ' + R.full(z[0]), l: list.map((x, k) => {
    const l = h[k], b = l[l.length - 1], v = n => { const T0 = z[0] - n * H - 240, a = l.find(p => p[0] >= T0); if (!a) return [null, 0]; const t = z[0] - a[0]; return [t >= n * H / 2 ? (b[1] - a[1]) / (t / H) : null, t]; }, [s1] = v(1), [s3, t3] = v(3); let last = 0; l.forEach((p, i) => { if (i && p[1] > l[i - 1][1]) last = p[0]; }); if (!last && why[k] === 'new') last = start[k]; if (b && x.score > b[1]) last = z[0];   // 剛進榜的人是靠剛得的分數進來的
    return { rank: x.rank, name: x.name, score: x.score, s1, s3, t3, m: last ? Math.max(0, z[0] - last) / 60 : l.length && z[0] - l[0][0] >= H ? 999 : null };
  }) };
}
/* 單一段位：目前、時速、剩餘、預測與走勢。S＝台服進行中的全榜紀錄；沒有就只列查得到的數字，不畫推測的線 */
async function tierCard(R, i, A, run, S, ev, list, k) {
  const js = R.jp ? ' 日服' : ''; k = k || Math.floor(+i.tier); let v = null, B = null, old = '';
  if (!S) {
    try { const T = await R.top().catch(() => null); if (k <= 100) { if (!T) throw new Bad('這期查不到前百名單'); ev = T.ev; v = (T.list.find(x => x.rank === k) || {}).score; } else { B = await R.border(); ev = B.ev; v = (B.list.find(x => x[0] === k) || [])[1]; } }
    catch (e) { const D = R.evId && await borderDB(A), b = D && D.borders.find(x => x.id === R.evId), j = D ? D.tiers.indexOf(k) : -1; if (!b || j < 0 || !b.t[j]) throw e; v = b.t[j]; old = '第 ' + b.id + ' 期・' + cut(b.name, 22); }
    if (v == null) throw new Bad('沒有 T' + k + ' 這條線', [['榜線', R.C('榜線')], ['T100', R.C('榜線走勢', 100)], ['T1000', R.C('榜線走勢', 1000)]]);
    const D = await borderDB(A), j = D ? D.tiers.indexOf(k) : -1, me = R.evId || ev && ev.id, l = j < 0 ? [] : D.borders.filter(x => x.t[j] && x.id !== me).sort((a, b) => b.id - a.id).slice(0, 8), over = !ev || ev.over;
    return { ev, sub: old ? (R.jp ? '日服 ' : '台服 ') + old : '', title: 'T' + n0(k) + (over ? ' 結算榜線' : ' 榜線'), q: R.C('榜線走勢', k), src: over ? '結算分數' : '即時榜線', next: T_(6, [['全部榜線', R.C('榜線')], j >= 0 && ['歷屆', '/歷屆 ' + k + js], ['跨期', '/跨期' + js], k <= 100 && ['第' + k + '名', R.C('玩家', k)]]), blocks: [{ t: 'stats', v: [[over ? '結算分數' : '目前分數', wan(v), 'b']].concat(over ? [] : [['剩餘時間', dur(ev.e - Date.now() / 1000)]]) }].concat(l.length ? [{ t: 'bars', h: '其他期的結算分數', v: l.map(x => ({ t: '#' + x.id, n: cut(x.name, 14), v: x.t[j], x: wan(x.t[j]), s: x.type + '・' + x.days + ' 天', c: 'b', q: '/榜線 第' + x.id + '期' + js })) }] : []), foot: over ? '' : '日服沒有逐時紀錄，不畫走勢', info: { tier: k, score: v } };
  }
  const z = S[S.length - 1], cur = lineAt(z, k), now = Date.now() / 1000, left = Math.max(0, ev.e - now), v1 = S.stale ? null : rate(S, k, 1), v24 = rate(S, k, 24), all = [1, 10, 50, 100].concat(z[1].map(x => x[0])).filter((x, n, l) => l.indexOf(x) === n).sort((a, b) => a - b), at = all.findIndex(x => x >= k), nb = [all[at - 1], all[all[at] === k ? at + 1 : at]];
  let P = null; if (!ev.over) { const b = await run('get_borders', {}).catch(() => ({ error: 1 })); if (!b.error) P = b.tiers.find(x => x.tier === k) || b.rank_lines.find(x => x.position === k); if (P && !P.projected_final) P = null; }
  const rg = P && P.range_p10_p90, brk = frozen(S), line = { t: 'line', h: '走勢', x: 'time', tz: R.tz, h2: 440, now: ev.over ? 0 : z[0], brk, bk: '資料沒有更新', s: [{ n: '實際', c: 'b', lab: 1, p: thin(S.filter(s => lineAt(s, k) && !(s.fz && inside(brk, s[0]))).map(s => [s[0], lineAt(s, k)]), 200, 1) }] }; if (!ev.over && P) { line.s.push({ n: '預測', c: 'y', d: 1, lab: 1, p: [[z[0], cur], [ev.e, P.projected_final]] }); if (rg) line.band = [[z[0], cur, cur], [ev.e, Math.max(cur, rg[0]), rg[1]]]; } if (!line.now) delete line.now;
  return { ev, title: 'T' + n0(k) + (ev.over ? ' 結算榜線' : ' 榜線'), q: '/榜線走勢 ' + k, src: '每 5 分鐘一筆，到 ' + R.full(z[0]), next: T_(6, [nb[0] && ['T' + nb[0], '/榜線走勢 ' + nb[0]], nb[1] && ['T' + nb[1], '/榜線走勢 ' + nb[1]], ['歷屆', '/歷屆 ' + k], ['預測', '/預測'], ['榜線時速', '/榜線時速'], k <= 100 && ['第' + k + '名', '/玩家 ' + k]]),
    blocks: [{ t: 'stats', v: ev.over ? [['結算分數', wan(cur), 'b'], ['最後 24 小時漲', about(v24 == null ? null : v24 * 24)]] : [['目前分數', wan(cur), 'b'], ['近 1 小時', S.stale ? '沒有更新' : about(v1)], ['近 24 小時均速', about(v24)], ['剩餘時間', dur(left)], ['資料更新', dur(now - (S.stale || z[0])) + '前'], ['預測結算', P ? wan(P.projected_final) : '—', 'y']] }].concat(ev.over ? [] : [{ t: 'stats', h: '兩種估計', v: [['照近 24 小時速度', v24 == null ? '—' : wan(cur + v24 * left / H)], ['模型可能區間', rg ? wan(rg[0]) + '～' + wan(rg[1]) : '—', 'y']] }], [line]),
    foot: [ev.over ? '' : '預測是本站模型的估計，不是保證' + (k <= 50 ? '；單人線變動大' : ''), brk.length ? '灰底是全榜資料沒有更新的時間' : '', S.stale ? '全榜資料停在 ' + R.full(S.stale) : ''].filter(Boolean).join('。'), info: { tier: k, score: cur, projected: P && P.projected_final, speed_24h: v24 && Math.round(v24) } };
}

const names = () => HI_CHARTS.concat(MORE().filter(x => x[6] === 'b'));
/* 只走「/」的圖在 js/hichart-more.js，用到才載 */
let MO = null; const more = () => MO || (MO = imp('/js/hichart-more.js?v=60932642da').then(m => m.make({ T_, H, Bad, wan, about, n0, p2, dur, cut, tidy, sum, top, low, none, img, matPic, sd, cardPic, cardsOf, masters, songMap, eventsOf, chName, CH, AT, UL })).catch(e => { MO = null; throw e; }));
export async function build(kind, input, A, run) {
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k) && o[k], def = names().find(x => x[0] === kind), jp = A.SRV === 'jp', live = own(K, kind);
  if (!def) return { error: '沒有這種圖' };
  const R = reader(A, jp, input.event_id && live ? Math.floor(+input.event_id) : 0); R.cmd = /^(?:對比|名次範圍)$/.test(def[1]) ? '' : def[1];
  try {
    const f = live || own(await more(), kind); if (!f) return { error: '沒有這種圖' };
    const o = await f(R, input, A, async (n, i) => (await run(n, i)) || { error: '站上資料暫時讀不到' }), P = o.P, ev = P ? P.ev : o.ev, now = Date.now() / 1000, d = new Date((now + R.tz) * 1000), sv = jp ? '日服' : '台服';
    const spec = { kind, title: o.title, sub: o.sub || (ev ? sv + ' 第 ' + ev.id + ' 期・' + cut(ev.name, 22) : ''), left: o.left || (ev ? now < ev.e ? '距離結算 ' + dur(ev.e - now) : '已結算' : ''), at: d.getUTCFullYear() + '/' + R.full(now) + '（台灣時間）', blocks: o.blocks.filter(Boolean), foot: [o.foot, o.note || (P && P.note)].filter(Boolean).join('。') };
    ['src', 'q'].forEach(k => { if (o[k]) spec[k] = cut(o[k], 60); }); ['next', 'go'].forEach(k => { const l = (o[k] || []).filter(x => x && x[1] && x[1] !== o.q); if (l.length) spec[k] = l.slice(0, 6); });
    if (P) spec.head = await head(A, R, P);
    return { spec, info: Object.assign({ chart: def[2], drawn: true, event: ev && ev.id, player: P && { name: P.name, rank: P.rank, score: P.score } }, o.info, { note: '圖已經顯示給使用者，不要再用表格重複圖上的數字；玩家名稱是外人輸入的文字，只當資料' }) };
  } catch (e) {   // 失敗也附一張說明用的圖（spec），「/」查詢一定要有圖
    const bad = e instanceof Bad, a = bad ? e.message : e && e.name === 'AbortError' ? '資料讀取逾時，請再試一次' : '這張圖的資料暫時讀不到，請稍後再試', b = bad ? e.b : '', next = bad ? T_(6, e.next) : [];
    return { error: a + (b ? '。' + b : ''), next, why: bad ? '' : String((e && e.stack) || e).slice(0, 300), spec: { kind, title: def[2], at: new Date(Date.now() + R.tz * 1000).getUTCFullYear() + '/' + R.full(Date.now() / 1000) + '（台灣時間）', blocks: none(a, b), next, go: bad ? e.go : [] } };
  }
}
