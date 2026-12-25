/* ---------- 頁面模組：劇情閱讀器第二批（js/app.js 的 PM.story2，進劇情頁才載） ----------
   js/pg-db.js 的 dbVals 算完劇情頁之後呼叫 st2Vals 補上：
   · 「台詞搜尋」分頁：一次搜全部劇情（活動、主線、卡片、區域對話、個人與特別），同時 6 個請求、可中止再繼續；可只看某位角色說的話
   · 閱讀設定：行距、底色（預設／米色／深色，跟全站主題無關）、純文字模式（藏語音鈕與背景圖）—— 記在這台裝置
   · 書籤：捲動時記下讀到哪一話、哪一句；目錄頂端「繼續閱讀」，重開同一話時給「跳到上次讀到的地方」
   · 閱讀進度：每一話讀到幾 %（看過的最後一句 / 全部），列表標 ✓ 或百分比，活動卡與分頁頂端算總進度
   · 活動時間線的「依劇中時序」：各團主線在前、活動依上線順序；季節依日服上線月份標示；資料裡沒有劇中日期與學年，不推算
   · 劇情裡出現的歌名（《》「」『』括起來、跟歌曲清單完全相同；或 8 字以上的長歌名；台服譯本歌名用《》）可以點，開歌曲詳情
   載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。 */
const LS_CFG = 'sekai-rd-cfg', LS_BM = 'sekai-st-bm', LS_PG = 'sekai-st-pg';
const lsJ = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
const lsW = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const LH = [['t', '緊'], ['m', '中'], ['w', '寬']], LHV = { t: 1.5, m: 1.75, w: 2.1 };
const BG = [['', '預設'], ['sepia', '米色'], ['dark', '深色']];
const SCOPE = [['', '全部劇情'], ['event', '活動'], ['unit', '主線'], ['card', '卡片'], ['talk', '區域對話'], ['other', '個人・特別']];
const UKEY = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' };
const EV_TYPE = { marathon: '馬拉松', cheerful_carnival: '歡樂嘉年華', world_bloom: 'World Link' };
const HITS = 300, CACHE = 3000;
const CSS = '.rd-body{border-radius:var(--r-md)}.rd-bg-sepia{background:#f4ecd8;--ink:#3b3024;--text-2:#5a4a38;--text-3:#7a6a55;--border:#e2d6bd;--card-2:#ece2cc;padding:4px 12px;color-scheme:light}'
  + '.rd-bg-dark{background:#15171e;--ink:#e6e8f0;--text-2:#c2c7d4;--text-3:#9aa1b4;--border:#2b2f3c;--card-2:#232733;--accent-deep:#9db4ff;padding:4px 12px;color-scheme:dark}'
  + '.rd-bg-sepia .rd-nm{color:color-mix(in oklab,var(--dc) 55%,#2a1e10)!important}.rd-bg-dark .rd-nm{color:color-mix(in oklab,var(--dc) 70%,#fff)!important}'
  + '.rd-plain .rd-vb,.rd-plain .rd-bgi{display:none!important}'
  + '.rd-cfg{display:grid;gap:8px;margin:0 0 12px;padding:10px 12px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card-2)}'
  + '.rd-cfr{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;font-weight:700;color:var(--text-2)}.rd-cfr>span{min-width:5em}'
  + '.rd-cfr>div{display:inline-flex;border:1px solid var(--border);border-radius:var(--r-pill);overflow:hidden}.rd-cfr .rd-fs{background:var(--card)}.rd-cfr .rd-fs[aria-pressed="true"]{background:var(--cta);color:#fff}'
  + '.st2-song{all:unset;cursor:pointer;color:var(--accent-deep);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px;font-weight:700}.st2-song:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:3px}'
  + '.st2-ub{display:inline-block;margin:0 4px 3px 0;padding:1px 8px;border-radius:var(--r-pill);font-size:11px;font-weight:800;line-height:1.5;background:color-mix(in oklab,var(--uc) 16%,var(--card));color:var(--ink);border:1px solid color-mix(in oklab,var(--uc) 55%,var(--border))}'
  + '.st2-bm{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;margin:0 0 10px;padding:9px 13px;border:1px solid color-mix(in oklab,var(--accent) 40%,var(--border));border-radius:var(--r-lg);background:color-mix(in oklab,var(--accent) 7%,var(--card));font-size:12.5px;color:var(--ink)}.st2-bm>span{flex:1 1 220px;min-width:0;line-height:1.55}'
  + '.st2-prog{font-size:12px;color:var(--text-3);margin:0 0 10px}.st2-act{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}'
  + '.st2-hd{padding:8px 14px 6px;font-size:12px;font-weight:800;color:var(--accent-deep);background:var(--card-2);border-bottom:1px solid var(--border)}'
  + '.st2-note{font-size:12px;line-height:1.7;color:var(--text-2);padding:9px 13px;margin:0 0 10px;border:1px dashed var(--border-2);border-radius:var(--r-md)}'
  + '.st2-mr{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px;width:100%;padding:10px 14px;border:0;border-bottom:1px solid var(--border);background:color-mix(in oklab,var(--accent) 5%,var(--card));text-align:left;cursor:pointer;color:var(--text);font:inherit}.st2-mr b{flex:1 1 180px;font-size:13px;color:var(--ink)}.st2-mr>span:last-child{font-size:11px;color:var(--text-3)}';

export function pgStory2Members() {
  return {
    st2Css() { if (this._st2Css) return; this._st2Css = 1; try { const el = document.createElement('style'); el.id = 'st2css'; el.textContent = CSS; document.head.appendChild(el); } catch (e) {} },
    st2Cfg() { return Object.assign({ lh: 'm', bg: '', plain: 0 }, lsJ(LS_CFG, {}), this.state.rdCfg || {}); },
    /* 進度：sid → 讀到幾 %（0–100）。以前只記「開過」（sekai-st-read）：開過但沒有百分比紀錄的算讀完 */
    // 存檔被改成字串／陣列時當成沒有紀錄（對字串寫屬性在 module 嚴格模式會丟錯，整個閱讀器開不起來）
    st2PG() { if (!this._st2Pg) { const v = lsJ(LS_PG, {}); this._st2Pg = v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } return this._st2Pg; },
    st2Pct(sid) { const v = this.st2PG()[sid]; return v != null ? v : this.stReadSet().has(sid) ? 100 : 0; },
    st2Mark(sid) { const p = this.st2Pct(sid); return p >= 90 ? ['✓', '已讀'] : p > 0 ? [p + '%', '讀到 ' + p + '%'] : ['', '']; },
    st2Bm() { const b = lsJ(LS_BM, null); return b && typeof b === 'object' && b.sid ? b : null; },   // 壞掉的存檔不當書籤（不然目錄頂端會寫「上次讀到：undefined」）
    // 第一次打開的話從 0% 起算（蓋過 app.js 的 stMarkRead：那邊只記「開過」）
    stMarkRead(sid) {
      if (!sid) return; const set = this.stReadSet(); if (set.has(sid)) return;
      const pg = this.st2PG(); if (pg[sid] == null) { pg[sid] = 0; lsW(LS_PG, pg); }
      set.add(sid); const arr = [...set].slice(-3000); this._stRead = new Set(arr);
      try { localStorage.setItem('sekai-st-read', JSON.stringify(arr)); } catch (e) {}
    },
    /* 捲動時量：畫面最上面那一句＝書籤，看到的最後一句＝進度 */
    st2Measure() {
      const s = this.state, rd = s.rd; if (s.page !== 'story' || !rd || !rd.lines || !rd.sid) return;
      const els = document.querySelectorAll('[id^="rdl"]'); if (!els.length) return;
      const top = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head-h')) || 58) + 90, H = innerHeight;
      let first = -1, last = -1, maxI = -1;
      els.forEach(el => { const i = +el.id.slice(3), r = el.getBoundingClientRect(); if (i > maxI) maxI = i; if (r.top < H - 20) last = Math.max(last, i); if (first < 0 && r.bottom > top) first = i; });
      if (last < 0) return;
      const pct = last >= maxI ? 100 : Math.max(1, Math.round((last + 1) * 100 / rd.lines.length)), pg = this.st2PG();
      if ((pg[rd.sid] || 0) < pct) { pg[rd.sid] = pct; const ks = Object.keys(pg); if (ks.length > 5000) ks.slice(0, ks.length - 5000).forEach(k => delete pg[k]); lsW(LS_PG, pg); }
      if (first < 0) first = 0;
      // 書籤記「讀到最遠的那一句」：捲回最上面按回目錄時不會把書籤拉回第 1 句
      const old = this.st2Bm(); if (old && old.sid === rd.sid && old.kind === rd.kind && old.line > first) first = old.line;
      const n = rd.lines.slice(0, first + 1).filter(l => l.t === 'talk').length || 1;
      lsW(LS_BM, { kind: rd.kind, sid: rd.sid, sid2: rd.sid2 || '', abn: rd.abn || '', title: rd.title, sub: rd.sub, fut: rd.fut ? 1 : 0, line: first, n, pct: pg[rd.sid], t: Date.now() });
    },
    st2Scroll() {
      if (this._st2Sc) return; this._st2Sc = 1;
      addEventListener('scroll', () => { if (this.state.page !== 'story' || !this.state.rd) return; clearTimeout(this._st2T); this._st2T = setTimeout(() => this.st2Measure(), 300); }, { passive: true });
    },

    /* ---------- 歌名連結 ---------- */
    st2SongMap() {
      const songs = this.state.songs || [];
      if (this._st2SM && this._st2SM.a === songs) return this._st2SM;
      const m = new Map(), long = [];
      songs.forEach(x => { const t = String(x.title || ''), k = this.normSong(t); if (k.length < 2 || m.has(k)) return; m.set(k, x.id); if (k.length >= 8) long.push([t, x.id]); });
      long.sort((a, b) => b[0].length - a[0].length);
      return (this._st2SM = { a: songs, m, long });
    },
    st2Segs(body) {
      const S = this.st2SongMap(); if (!S.m.size || !body) return [{ tx: body }];
      const hits = []; let m; const re = /[「『《〈]([^「『」』《》〈〉\n]{1,60})[」』》〉]/g;
      while ((m = re.exec(body))) { const id = S.m.get(this.normSong(m[1])); if (id) hits.push([m.index + 1, m[1].length, id]); }
      S.long.forEach(([t, id]) => { let i = body.indexOf(t); while (i >= 0) { const a = i, b = i + t.length; if (!hits.some(h => a < h[0] + h[1] && h[0] < b)) hits.push([a, t.length, id]); i = body.indexOf(t, b); } });
      if (!hits.length) return [{ tx: body }];
      hits.sort((a, b) => a[0] - b[0]);
      const out = []; let p = 0;
      hits.forEach(([a, n, id]) => { if (a > p) out.push({ tx: body.slice(p, a) }); out.push({ id, t: body.slice(a, a + n) }); p = a + n; });
      if (p < body.length) out.push({ tx: body.slice(p) });
      return out;
    },

    /* ---------- 全站台詞搜尋 ---------- */
    st2Rows(sc) {
      const s = this.state, d = s.stories; if (!d) return [];
      const tw = this.SRV !== 'jp', hf = tw && this.stxHideFut && this.stxHideFut(), now = Date.now(), evS = {};
      ((s.evInfo && s.evInfo.ev) || []).forEach(r => { evS[r[0]] = r[5]; });
      const key = [sc, hf, (s.rateCards || []).length, Object.keys(evS).length].join('|');
      if (this._st2RK === key && this._st2RD === d) return this._st2RA;
      const rows = [], on = k => !sc || sc === k;
      if (on('event')) d.events.filter(e => !(hf && evS[e[0]] > now)).forEach(e => e[4].forEach(ep => rows.push({ kind: 'event', sid: ep[2], abn: e[2], title: ep[1], sub: e[1] + ' 第 ' + ep[0] + ' 話', label: this.fmt('第 {0} 期 · 第 {1} 話', e[0], ep[0]), fut: tw && evS[e[0]] > now })));
      if (on('unit')) d.units.forEach(u => { const U = this.UNITS[UKEY[u[0]] || 'vs']; u[1].forEach(c => c[3].forEach(ep => rows.push({ kind: 'unit', sid: ep[2], abn: c[1], title: ep[1], sub: U.n + ' ' + ep[0], label: this.fmt('主線 {0} {1}', U.n, ep[0]) }))); });
      if (on('card')) (s.rateCards || []).filter(r => d.cards[r[0]] && !(hf && this.cardFut(r[0]))).sort((a, b) => b[0] - a[0])
        .forEach(r => d.cards[r[0]].forEach(pt => rows.push({ kind: 'card', sid: pt[1], abn: r[8], title: r[7], sub: pt[2] === 's' ? '支線劇情（後篇）' : '支線劇情（前篇）', label: this.fmt('卡片 {0}', pt[2] === 's' ? '後篇' : '前篇'), fut: tw && this.cardFut(r[0]) })));
      if (on('talk')) { const an = {}; d.areas.forEach(a => { an[a[0]] = a[1]; }); d.talks.slice().sort((a, b) => b[0] - a[0]).forEach(t => rows.push({ kind: 'talk', sid: t[3] || t[4], sid2: t[4], abn: String(Math.floor(t[0] / 100)), title: (an[t[1]] || '') + ' #' + t[0], sub: this.fmt('區域對話 #{0}', t[0]), label: '區域對話' })); }
      if (on('other')) {
        Object.keys(d.self).forEach(c => { const nm = ((s.rateChars || []).find(x => x[0] === +c) || [])[1] || this.charShort(+c) || ('#' + c); rows.push({ kind: 'self', sid: d.self[c], abn: '', title: nm + ' 的個人劇情', sub: '個人劇情', label: '個人劇情' }); });
        d.special.forEach(sp => sp[3].forEach(ep => rows.push({ kind: 'special', sid: ep[2], abn: sp[2], title: ep[1], sub: sp[1] || ('特別劇情 #' + sp[0]), label: '特別劇情' })));
      }
      this._st2RK = key; this._st2RD = d; this._st2RA = rows;
      return rows;
    },
    st2Stop() { const j = this._st2J; if (j && j.run) j.stop = true; },
    async st2Find(q) {
      const s = this.state; q = String(q || '').trim(); const ch = +s.st2Ch || 0, sc = s.st2Sc || '';
      if (!s.stories) return;
      if (!q && !ch) { this.setState({ stFindBusy: '先輸入關鍵字，或在「說話的人」選一位角色。', stFindRes: null }); return; }
      const key = [sc, ch, q, this.stxHideFut ? this.stxHideFut() : 0].join('|');
      let j = this._st2J;
      if (j && j.run) { if (j.key === key) return; j.stop = true; }
      if (!j || j.key !== key || (!j.queue.length && !j.run)) {
        const rows = this.st2Rows(sc);
        j = this._st2J = { key, q, ch, nq: this.zk(q), rows, queue: rows.map((r, i) => i), hits: [], total: 0, done: 0, fail: 0, jp: 0, run: false, stop: false };
      }
      j.run = true; j.stop = false;
      await this.loadT2s();   // 繁簡互通
      // 抓失敗只這一次用空表，不寫回 this._c2d／_mobs（以前寫了空陣列，之後閱讀器整個工作階段都認不出角色）
      const c2d = this._c2d || await this.dbGet('character2ds').then(x => (this._c2d = x), () => []);
      const mobs = this._mobs || await this.dbGet('mobCharacters').then(x => (this._mobs = x), () => []);
      const C = this._st2C || (this._st2C = new Map()), live = () => this._st2J === j && !j.stop;
      const one = async ri => {
        const r = j.rows[ri], ck = r.kind + ':' + r.abn + ':' + r.sid;
        let L = C.get(ck);
        if (!L) {
          for (const u of [].concat.apply([], this.stPaths(r.kind, r).map(x => this.stUrls(x)))) {
            // 20 秒逾時：連線卡住時那一路不會永遠佔著、「停止」也才停得下來
            try { const res = await this.fetchT(u, {}, 20000); if (!res.ok) continue; const ls = this.stParse(JSON.parse(await res.text()), { voiceBase: '' }, c2d || [], mobs || []);
              L = ls.map((l, i) => l.t === 'talk' ? [i, l.cid || 0, l.name, l.body] : l.t === 'telop' ? [i, -1, '旁白', l.text] : null).filter(Boolean); L.jp = this.SRV !== 'jp' && /sekai-jp-assets/.test(u); break; } catch (e) {}
          }
          if (!L) { j.fail++; j.done++; return; }
          if (C.size < CACHE) C.set(ck, L);
        }
        if (L.jp) j.jp++;
        L.forEach(([i, cid, name, t]) => {
          if (ch && cid !== ch) return; if (j.nq && !this.zk(t).includes(this.zk(q))) return;
          j.total++; if (j.hits.length < HITS) j.hits.push({ row: r, ri, i, name, body: String(t).replace(/\n/g, ' ') });
        });
        j.done++;
      };
      const push = j.push = () => {
        if (this._st2J !== j || this.state.stTab !== 'find') return;
        j.hits.sort((a, b) => a.ri - b.ri || a.i - b.i);
        const left = j.queue.length, who = ch ? (this.charShort(ch) || '#' + ch) : '', fin = !j.run && !left;
        const what = [q ? '「' + q + '」' : '', who ? this.fmt('{0} 說的話', who) : ''].filter(Boolean).join('、').replace(/^(.+)$/, '（$1）');
        const sum = [j.stop && left ? '已中止。' : '', this.fmt('搜了 {0} / {1} 話：', this.n(j.done), this.n(j.rows.length)), j.total ? this.fmt('找到 {0} 句', this.n(j.total)) : fin ? '沒有' : '還沒找到', what,
          j.total > HITS ? this.fmt('（列出前 {0} 句）', HITS) : '', j.fail ? this.fmt('；{0} 話劇本抓不到（素材站或網路問題）', j.fail) : ''].join('') + (j.jp ? '；其中 ' + j.jp + ' 話台服文本暫缺、是日文原文，中文關鍵字搜不到' : '');
        this.setState({ stFindRes: { q, n: j.done, hits: j.hits, total: j.total, sum }, stFindRetry: false, stFindBusy: j.run && j.stop ? '停止中…' : j.run ? '搜尋中… ' + this.n(j.done) + ' / ' + this.n(j.rows.length) + ' 話' : '' });
      };
      push();
      const tick = setInterval(push, 400);
      await Promise.all([0, 1, 2, 3, 4, 5].map(async () => { while (j.queue.length && live()) await one(j.queue.shift()); }));
      clearInterval(tick); j.run = false; push();
    },

    /* ---------- 劇中時序（活動時間線的第二種排列） ---------- */
    st2Line(s, d, out, chip) {
      out.stLmChips = [['', '依上線順序'], ['story', '依劇中時序']].map(([v, n]) => Object.assign({ v, n }, chip((s.stLM || '') === v)));
      if (s.stLM !== 'story') return;
      const tw = this.SRV !== 'jp', hf = tw && this.stxHideFut && this.stxHideFut(), now = Date.now(), lu = s.stLU || '', newF = s.stLO === 'new';
      const evS = {}, evU = {}, evT = {}, evC = {}; ((s.evInfo && s.evInfo.ev) || []).forEach(r => { evS[r[0]] = r[5]; evU[r[0]] = r[3] || 'mix'; evT[r[0]] = r[2]; evC[r[0]] = (r[12] || []).map(c => c[1]); });
      const rows = [];
      // 各團主線：發生在該團所有活動之前
      if (lu !== 'mix') {
        rows.push({ hd: '起點：各團主線劇情（發生在該團所有活動劇情之前）' });
        d.units.forEach(u => {
          const k = UKEY[u[0]] || 'vs', U = this.UNITS[k]; if (lu && lu !== k) return;
          const eps = [].concat(...u[1].map(c => c[3])), ps = eps.map(ep => this.st2Pct(ep[2])), rn = ps.filter(p => p >= 90).length;
          rows.push({ mk: k, unit: U.n, uc: U.c, ufg: this.fgOn(U.c), name: this.fmt('{0} 主線劇情', U.full || U.n), n: eps.length + ' 話' + (rn ? ' · 已讀 ' + rn : '') });
        });
      }
      // 活動：選了團就含有那團角色的混活（標「混活」），依日服上線順序
      let ev = d.events.filter(e => !(hf && evS[e[0]] > now) && (!lu || (evU[e[0]] || 'mix') === lu || (lu !== 'mix' && evU[e[0]] === 'mix' && (evC[e[0]] || []).includes(lu))));
      ev = ev.sort((a, b) => ((evS[a[0]] || a[0] * 1e12) - (evS[b[0]] || b[0] * 1e12)) * (newF ? -1 : 1));
      let last = null;
      ev.forEach(e => {
        const t = evS[e[0]]; let hd = '上線日期不明';
        if (t) {
          // 台服照日服「同一天加一年」開活動（排程預測頁的規則），月份相同；日服年份＝台服年份減一
          const dt = new Date(t), m = dt.getMonth() + 1, y = dt.getFullYear() - (tw ? 1 : 0);
          hd = this.fmt('日服 {0}上線', m >= 3 && m <= 5 ? this.fmt('{0} 年春', y) : m >= 6 && m <= 8 ? this.fmt('{0} 年夏', y) : m >= 9 && m <= 11 ? this.fmt('{0} 年秋', y) : this.fmt('{0} 年冬', m === 12 ? y + '–' + (y + 1) : (y - 1) + '–' + y));
        }
        if (hd !== last) { rows.push({ hd }); last = hd; }
        const u = evU[e[0]] || 'mix', U = this.UNITS[u], ps = e[4].map(ep => this.st2Pct(ep[2])), rn = ps.filter(p => p >= 90).length;
        rows.push({ id: e[0], name: this.zh(e[1]) || ('活動 #' + e[0]), no: '第 ' + e[0] + ' 期', date: t ? (t > now ? '台服預計 ' : '') + this.dbDate(t) : '',
          unit: U ? U.n : '混活', uc: U ? U.c : '#7a86a8', ufg: this.fgOn(U ? U.c : '#7a86a8'), type: [EV_TYPE[evT[e[0]]] || '', U ? '箱活' : '混活'].filter(Boolean).join(' · '),
          n: e[4].length + ' 話' + (rn ? ' · 已讀 ' + rn : ''), fut: tw && t > now ? '未上線・日文原文' : '' });
      });
      out.stLineRows = rows; out.dbMore = false; out.dbEmpty = !ev.length && !rows.some(r => r.mk);
      out.dbCount = this.fmt('共 {0} 期活動', ev.length);
      out.stLineNote = newF ? '劇中時序：由後往前' : '劇中時序：由前往後'; out.stLineOrder = newF ? '改成由前往後' : '改成由後往前';
      out.st2TlNote = '怎麼排的：各團主線是故事起點；同一團的箱活劇情依上線順序接著發生（官方劇情就是這樣連下去的）。分段的季節是日服上線的月份 —— 活動劇情多半跟著現實季節走，但官方沒有逐期標劇中日期，只當參考。推不出來的：學年（資料裡沒有劇中日期或年級欄位，本站不推算誰在哪一期升級）；混活跨好幾團，它跟各團箱活誰先誰後只能照上線順序排，不保證是劇中先後。';
    },

    /* ---------- 每次 render：劇情頁的補充欄位 ---------- */
    st2Vals(s, d, out, chip) {
      this.st2Css(); this.st2Scroll();
      const rd = s.rd;
      // 閱讀設定
      const cfg = this.st2Cfg();
      out.rdCls = 'rd-bg-' + (cfg.bg || 'x') + (+cfg.plain ? ' rd-plain' : '');
      out.rdLh = String(LHV[cfg.lh] || 1.75);
      out.rdCfgOpen = !!s.rdCfgOpen;
      out.rdCfgRows = s.rdCfgOpen ? [['lh', '行距', LH], ['bg', '底色', BG], ['plain', '純文字（藏語音鈕與背景圖）', [['0', '關'], ['1', '開']]]]
        .map(([k, n, o]) => ({ n, opts: o.map(x => ({ k, v: x[0], n: x[1], on: String(cfg[k] == null ? '' : cfg[k]) === x[0] })) })) : [];
      out.rdResume = '';
      if (rd) {
        const rk = rd.kind + ':' + rd.sid;
        if (this._st2Rk !== rk) { this._st2Rk = rk; const bm = this.st2Bm(); this._st2RdBm = bm && bm.sid === rd.sid && bm.kind === rd.kind && rd.focus == null && bm.n > 2 && bm.pct < 98 ? bm : null; }
        if (this._st2RdBm && rd.lines) out.rdResume = this.fmt('上次讀到第 {0} 句（{1}%）', this._st2RdBm.n, this._st2RdBm.pct);
        if (rd.lines) {
          if (!(s.songs || []).length && !this._st2SgL) { this._st2SgL = 1; setTimeout(() => this.loadSongs(), 0); }
          const SM = this.st2SongMap();
          const RL = (this.stxTrLines && this.stxTrLines(s, rd)) || rd.lines;   // 開了 AI 翻譯：歌名連結照譯文切
          if (!this._st2Seg || this._st2Seg.rd !== RL || this._st2Seg.sm !== SM) this._st2Seg = { rd: RL, sm: SM, a: RL.map(l => l.t === 'talk' ? this.st2Segs(String(l.body || '')) : []) };
          out.rdLines.forEach(l => { l.segs = this._st2Seg.a[l.i] || []; });
          if (this._st2Mr !== rd) { this._st2Mr = rd; setTimeout(() => this.st2Measure(), 500); }
        }
        return;
      }
      this._st2Rk = '';
      if (!d) return;
      const tab = s.stTab, mk = r => { const m = this.st2Mark(r.sid); r.read = m[0]; r.readLbl = m[1]; };
      // 書籤
      const bm = this.st2Bm();
      out.st2Bm = !!bm && tab !== 'find';
      out.st2BmTxt = bm ? this.fmt('上次讀到：{0} 第 {1} 句（{2}）', bm.sub ? bm.sub + (/^[「『]/.test(bm.title) ? bm.title : '「' + bm.title + '」') : bm.title, bm.n, bm.pct >= 98 ? '已讀完' : this.fmt('讀到 {0}%', bm.pct)) : '';
      // 列表的已讀與百分比
      (out.stEpRows || []).forEach(mk);
      const evById = {}; d.events.forEach(e => { evById[e[0]] = e; });
      const evN = (e, base) => { const ps = e[4].map(ep => this.st2Pct(ep[2])), rn = ps.filter(p => p >= 90).length, avg = Math.round(ps.reduce((a, b) => a + b, 0) / (ps.length || 1)); return base + (avg ? this.fmt(' · 已讀 {0} / {1} · {2}%', rn, ps.length, avg) : ''); };
      (out.stEventRows || []).concat(out.stFutRows || []).forEach(r => { const e = evById[r.id]; if (e) r.n = evN(e, e[4].length + ' 話'); });
      (out.stCardRows || []).forEach(r => r.parts.forEach(pt => { const m = this.st2Mark(pt.sid); pt.label = pt.label.replace(/ ✓$/, '') + (m[0] ? ' ' + m[0] : ''); }));
      (out.stTalkRows || []).forEach(r => { const m = this.st2Mark(r.sid); if (m[0]) r.id = r.id + ' · ' + m[0]; });
      (out.stSelfRows || []).forEach(r => { const m = this.st2Mark(r.sid); if (m[0]) r.name = r.name + ' ' + m[0]; });
      if (tab === 'unit') {
        const per = {}; d.units.forEach(u => { const k = UKEY[u[0]] || 'vs'; u[1].forEach(c => c[3].forEach(ep => (per[k] = per[k] || []).push(this.st2Pct(ep[2])))); });
        (out.stUnitGroups || []).forEach(g => { g.rows.forEach(mk); const ps = per[g.k] || [], rn = ps.filter(p => p >= 90).length, avg = Math.round(ps.reduce((a, b) => a + b, 0) / (ps.length || 1)); g.meta = g.meta.replace(/ · 已讀 \d+$/, '') + (avg ? this.fmt(' · 已讀 {0} · {1}%', rn, avg) : ''); });
      }
      // 分頁頂端：這一類劇情的整體進度
      const tw = this.SRV !== 'jp', hf = tw && this.stxHideFut && this.stxHideFut(), now = Date.now(), evS = {}; ((s.evInfo && s.evInfo.ev) || []).forEach(r => { evS[r[0]] = r[5]; });
      const sids = tab === 'event' && !s.stEvent ? [].concat(...d.events.filter(e => !(tw && evS[e[0]] > now)).map(e => e[4].map(ep => ep[2])))
        : tab === 'unit' ? [].concat(...d.units.map(u => [].concat(...u[1].map(c => c[3].map(ep => ep[2])))))
        : tab === 'card' ? [].concat(...(s.rateCards || []).filter(r => d.cards[r[0]] && !(hf && this.cardFut(r[0]))).map(r => d.cards[r[0]].map(p => p[1])))
        : tab === 'talk' ? d.talks.map(t => t[3] || t[4]) : tab === 'self' ? Object.values(d.self) : tab === 'special' ? [].concat(...d.special.map(sp => sp[3].map(ep => ep[2]))) : null;
      out.st2Prog = '';
      if (sids && sids.length) {
        const ps = sids.map(x => this.st2Pct(x)), rn = ps.filter(p => p >= 90).length, sum = ps.reduce((a, b) => a + b, 0);
        if (sum) out.st2Prog = this.fmt('{0}閱讀進度：讀完 {1} / {2} 話 · 整體 {3}%', this.ST_KIND[tab] || '', this.n(rn), this.n(ps.length), (v => v >= 10 ? Math.round(v) : v >= 0.1 ? v.toFixed(1) : '<0.1')(sum / ps.length));
      }
      // 活動時間線：時間線列也標箱活／混活
      if (tab === 'line') {
        (out.stLineRows || []).forEach(r => { if (!r.id || /活/.test(r.type)) return; const e = evById[r.id]; r.type = [r.type, r.unit === '混合活動' ? '混活' : '箱活'].filter(Boolean).join(' · '); if (e) r.n = evN(e, e[4].length + ' 話').replace(/ · \d+%$/, ''); });
        this.st2Line(s, d, out, chip);
      }
      // 「台詞搜尋」分頁
      if (tab === 'find') {
        const j = this._st2J;
        out.dbShowSearch = false; out.dbCount = ''; out.dbMore = false; out.dbEmpty = false;
        out.st2ScChips = SCOPE.map(([v, n]) => Object.assign({ v, n }, chip((s.st2Sc || '') === v)));
        out.st2ChChips = [Object.assign({ v: 0, n: '不限' }, chip(!s.st2Ch))].concat((s.rateChars || []).filter(c => c[0] <= 26).map(c => Object.assign({ v: c[0], n: this.charShort(c[0]) || c[1] }, chip(+s.st2Ch === c[0], this.CHARA_COLOR[c[0]]))));
        const rows = this.st2Rows(s.st2Sc || '');
        out.stFindLabel = this.fmt('搜尋 {0} 話', this.n(rows.length));
        out.stFindTip = '一次搜全部劇情：劇本一話一話抓（同時 6 話），隨時可以中止、之後按「繼續」接著搜。選了「說話的人」就只看那個角色的台詞；不填關鍵字會列出他說過的話。' + (tw && this.stxHideFut && this.stxHideFut() ? '台服未上線的活動與卡片不搜（防劇透開關在卡片劇情分頁）。' : '');
        const left = j ? j.queue.length : 0;
        if (!s.stFindRes && j && j.done && j.push && !this._st2Rp) { this._st2Rp = 1; setTimeout(() => { this._st2Rp = 0; j.push(); }, 0); }   // 換分頁再回來：把上次的結果放回去
        out.st2Stop = !!(j && j.run && !j.stop);
        out.st2Cont = j && !j.run && left && j.done ? this.fmt('繼續搜剩下的 {0} 話', this.n(left)) : '';
        out.st2Act = out.st2Stop || !!out.st2Cont;
      } else if (this._st2J && this._st2J.run && !this._st2J.stop) { this._st2J.stop = true; setTimeout(() => this.setState({ stFindBusy: '' }), 0); }   // 換分頁就停（狀態列不要留著「搜尋中…」）
    },
    st2H() {
      return {
        onSt2Cfg: () => this.setState(st => ({ rdCfgOpen: !st.rdCfgOpen })),
        onSt2Opt: e => { const d = e.currentTarget.dataset, c = this.st2Cfg(); c[d.k] = d.k === 'plain' ? +d.v : d.v; lsW(LS_CFG, c); this.setState({ rdCfg: c }); },
        onSt2Resume: () => { const b = this.st2Bm(); if (b) this.stOpenRow({ kind: b.kind, sid: b.sid, sid2: b.sid2, abn: b.abn, title: b.title, sub: b.sub, fut: !!b.fut }, b.line); },
        onSt2Jump: () => { const b = this._st2RdBm; this._st2RdBm = null; this.setState({ stxJ: Date.now() }); if (!b) return; try { const el = document.getElementById('rdl' + b.line) || document.querySelector('[id^="rdl"]'); if (el) el.scrollIntoView({ block: 'center', behavior: this._smooth() }); } catch (er) {} },
        onSt2Song: e => { const id = +e.currentTarget.dataset.id; if (!id) return; this.stStopVoice(); this.go('songs', { patch: { songId: id } }); },
        onSt2Stop: () => { this.st2Stop(); this.setState({ stxJ: Date.now() }); },
        onSt2Main: e => { const k = e.currentTarget.dataset.k; this.setState({ stTab: 'unit', stEvent: 0, dbq: '', dbN: 48, stFindRes: null, stUnitOpen: { [k]: true } }); try { scrollTo({ top: 0, behavior: this._smooth() }); } catch (er) {} },
      };
    },
  };
}
