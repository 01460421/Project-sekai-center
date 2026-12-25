/* ---------- 頁面模組：台服尚未實裝（page=twpend） ----------
   日服已經有、台服還沒有的歌曲、卡片與活動（含活動劇情），依預測的台服上線時間排序。
   版面：月份 → 日期 → 活動與歌曲一列一項、卡片用小圖並排；點了開歌曲、卡片、活動資料的詳情。
   資料：tools/build-tw-pending.py → data/tw-pending.js（每天排程重算；比對兩服 master，預測時間來自台服 master 已排定的時間、
   排程預測頁的卡池與活動預測，其餘用「日服同一天加一年」的規則），這裡只負責篩選與排版。
   預測日已過 30 天還沒上的另外收在最後（多半是台服不實裝的合作曲，或順序被調過）。
   載入後 Object.assign 到 App 實例上（做法見 app.js 的 PM／loadPm），方法裡的 this 就是 App。 */
export function pgTwpendMembers() {
  const SRC = { tw: ['台服已排定', 'var(--ok)'], ga: ['依卡池預測', 'var(--accent-deep)'], ev: ['依活動預測', 'var(--accent-deep)'], rule: ['日服加一年', 'var(--text-2)'] };
  const KIND = [['all', '全部'], ['songs', '歌曲'], ['cards', '卡片'], ['events', '活動與劇情']];
  const EVT = { marathon: '馬拉松', cheerful_carnival: '歡樂嘉年華', world_bloom: 'World Link' };
  const UK = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' };
  const DAY = 86400e3;
  const NOSRC = ['', 'var(--text-2)'];   // 資料檔多了這裡不認得的來源代號：不標來源就好（以前讀 undefined[0]，整頁畫不出來）
  return {
    twpLoad() {
      if (this._twpP) return this._twpP;
      this.loadCards();   // 角色名（charName 讀卡片索引裡的角色表）
      this._twpP = import(scData('tw-pending.js'))
        .then(m => { if (!m.TW_PENDING) throw new Error('TW_PENDING missing');   // 檔案在但內容不對：以前 _twp 是 null 又不算錯，畫面永遠停在載入中
          this._twp = m.TW_PENDING; this.setState({ twpV: (this.state.twpV || 0) + 1 }); })
        .catch(e => { this._twpP = null; this.setState({ twpErr: '資料載入失敗，重新整理再試一次' }); this.teleErr && this.teleErr('data tw-pending.js：' + ((e && e.message) || ''), 'dat'); });
      return this._twpP;
    },
    pgTwpendVals(s) {
      if (s.page !== 'twpend') return {};
      /* onTwpRetry：載入失敗後的「重試」。清掉 twpErr，下一次重畫這裡就會再叫 twpLoad（失敗時 _twpP 已經歸零）；以前只能整頁重新整理。
         放在這個提早 return 裡，是因為失敗時下面那幾個 onTwp* 根本不會回傳 */
      if (!this._twp) { if (!s.twpErr) Promise.resolve().then(() => this.twpLoad()); return { twpLoading: !s.twpErr, twpHasErr: !!s.twpErr, twpErr: s.twpErr || '', onTwpRetry: () => this.setState({ twpErr: '' }) }; }
      const D = this._twp, now = Date.now(), kind = s.twpK || 'all', q = String(s.twpQ || '').trim().toLowerCase();
      /* 日期固定用當地時區換算（日服 UTC+9、台服 UTC+8），不看裝置時區：日本 00:00 開放的在台灣會變成前一天 */
      const at = (t, tz) => new Date(t + tz * 3600e3), p2 = x => ('0' + x).slice(-2);
      const ymd = (t, tz) => { const d = at(t, tz); return d.getUTCFullYear() + '/' + p2(d.getUTCMonth() + 1) + '/' + p2(d.getUTCDate()); };
      const ym = t => { const d = at(t, 8); return s.lang === 'en' ? 'JanFebMarAprMayJunJulAugSepOctNovDec'.substr(d.getUTCMonth() * 3, 3) + ' ' + d.getUTCFullYear() : ymd(t, 8).slice(0, 7); };   // 分組標題：英文介面寫 Dec 2026
      const dayN = t => Math.floor((t + 8 * 3600e3) / DAY);
      const left = (t, sure) => { const d = dayN(t) - dayN(now); return d > 0 ? this.fmt(sure ? '{0} 天後' : '約 {0} 天後', d) : d === 0 ? '今天' : this.fmt('預測日已過 {0} 天', -d); };
      const jpUi = this.SRV === 'jp' || s.lang === 'ja', nm = (r, i, j) => jpUi && r[j] || r[i];   // 台服已有譯名的附日文名（最後一欄）：日服模式與日文介面顯示日文
      const rows = [], one = kind !== 'all', noCard = D.noCard || [];   // noCard：卡片圖鑑的索引還沒收的卡，開不了詳情，不給連結
      if (!one || kind === 'events') D.events.forEach(r => { const sure = r[6] === 'tw';
        rows.push({ o: 0, k: 'event', id: r[0], t: nm(r, 1, 8), alt: r[1] + ' ' + (r[8] || ''), sub: (EVT[r[2]] || r[2]) + (r[3] && r[3] !== 'none' && UK[r[3]] && this.UNITS[UK[r[3]]] ? ' · ' + this.UNITS[UK[r[3]]].n : r[2] === 'marathon' || r[2] === 'cheerful_carnival' ? ' · 混活' : ''),
          jp: r[4], tw: r[5], src: r[6], img: this.ASSET + '/event/' + r[7] + '/logo/logo.webp', tag: '活動', wide: true,
          go: sure || this.SRV === 'jp' ? 'evinfo' : '', patch: { eiId: r[0], eiQ: '' } }); });   // 活動資料頁只有台服已排定的期數，其餘不開連結
      if (!one || kind === 'songs') D.songs.forEach(r => rows.push({ o: 1, k: 'song', id: r[0], t: nm(r, 1, 7), alt: r[1] + ' ' + (r[7] || ''), sub: r[2] || '', jp: r[3], tw: r[4], src: r[5],
        img: this.ASSET + '/music/jacket/' + r[6] + '/' + r[6] + '.webp', tag: '歌曲', go: 'songs', patch: { songId: r[0] } }));
      if (!one || kind === 'cards') D.cards.forEach(r => rows.push({ o: 2, k: 'card', id: r[0], t: nm(r, 4, 9), alt: r[4] + ' ' + (r[9] || ''), sub: ((this.state.rateChars || []).length || this.SRV === 'jp' ? this.charName(r[1]) : (this.CH_TW || {})[r[1]] || '#' + r[1]) + ' · ' + (r[2] === 9 ? '生日' : '★' + r[2]),
        jp: r[6], tw: r[7], src: r[8], img: this.cardImg(r[5], r[2]), tag: '卡片', attrIc: this.attrIc(r[3]), go: noCard.indexOf(r[0]) < 0 ? 'cards' : '', patch: { dbPick: { kind: 'card', id: r[0] } } }));
      const hit = rows.filter(r => !q || (r.alt + ' ' + r.sub).toLowerCase().includes(q) || String(r.id) === q);
      /* 同一天：已排定的在前、推估的在後；裡面照活動、歌曲、卡片排 */
      const est = r => r.src === 'tw' ? 0 : 1;
      hit.sort((a, b) => dayN(a.tw) - dayN(b.tw) || est(a) - est(b) || a.o - b.o || a.tw - b.tw || a.jp - b.jp);
      const when = r => est(r) ? this.fmt('約 {0}', ymd(r.tw, 8)) : ymd(r.tw, 8), jpW = r => this.fmt('日服 {0}', ymd(r.jp, 9));
      const view = r => ({ t: r.t, tip: r.alt.trim(), sub: r.sub, img: r.img, tag: r.tag, hasTag: !one, wide: r.wide ? 'wide' : '', attrIc: r.attrIc || '', hasAttr: !!r.attrIc,
        jpWhen: jpW(r), twWhen: when(r), left: left(r.tw, !est(r)), go: r.go, off: !r.go, patch: JSON.stringify(r.patch) });
      const live = hit.filter(r => r.tw >= now - 30 * DAY), late = hit.filter(r => r.tw < now - 30 * DAY);
      /* 月份 → 日期。同一天的項目共用一個日期標題；日服日期也一起寫在標題，不逐列重複 */
      const months = [];
      live.forEach(r => { const m = ym(r.tw), g = months[months.length - 1]; if (g && g.m === m) g.items.push(r); else months.push({ m, items: [r] }); });
      const lim = s.twpN || 120, shown = []; let n = 0, cum = 0;
      const chips = months.map((g, i) => ({ m: g.m, n: cum += g.items.length, i }));
      months.forEach((g, i) => {
        const items = g.items.slice(0, Math.max(0, lim - n)); n += items.length; if (!items.length) return;
        const days = [];
        items.forEach(r => { const k = dayN(r.tw) + '|' + est(r), d = days[days.length - 1]; if (d && d.k === k) d.rs.push(r); else days.push({ k, rs: [r] }); });
        shown.push({ m: g.m, id: 'twp-m' + i, n: this.fmt('{0} 項', g.items.length), days: days.map(d => {
          const r0 = d.rs[0], jd = d.rs.map(jpW), top = jd.slice().sort((a, b) => jd.filter(x => x === b).length - jd.filter(x => x === a).length)[0];   // 最多項目共用的日服日期寫在標題，不同的才逐列寫
          const v = o => d.rs.filter(r => (r.o === 2) === o).map(r => Object.assign(view(r), { showJp: jpW(r) !== top }));
          const cs = d.rs.map(r => r.src).filter((x, j, A) => A.indexOf(x) === j).map(x => ({ n: (SRC[x] || NOSRC)[0], c: (SRC[x] || NOSRC)[1] }));
          return { when: when(r0), cls: est(r0) ? 'est' : '', left: left(r0.tw, !est(r0)), srcs: cs, jpWhen: top, rows: v(false), cards: v(true), hasRows: d.rs.some(r => r.o < 2), hasCards: d.rs.some(r => r.o === 2) }; }) });
      });
      return {
        twpLoading: false, twpHasErr: false, twpReady: true,
        twpSum: this.fmt('歌曲 {0} 首 · 卡片 {1} 張 · 活動 {2} 期', D.songs.length, D.cards.length, D.events.length),
        twpBuilt: this.fmt('更新於 {0}', ymd(D.built, 8)),
        twpKinds: KIND.map(([v, n]) => ({ v, n, on: kind === v, bg: kind === v ? 'var(--cta)' : 'var(--card-2)', fg: kind === v ? '#fff' : 'var(--text-2)', bd: kind === v ? 'var(--cta)' : 'var(--border)' })),
        twpQ: s.twpQ || '', twpMonths: chips, twpHasMonths: chips.length > 1,
        twpGroups: shown, twpEmpty: !live.length && !late.length, twpMore: live.length > lim, twpMoreN: this.fmt('再顯示 {0} 項', Math.min(120, live.length - lim)),
        twpLate: late.map(view), twpHasLate: late.length > 0, twpLateOpen: !!q && !live.length, twpLateN: this.fmt('預測日已過、還沒實裝的 {0} 項', late.length),
        onTwpKind: e => this.setState({ twpK: String(e.currentTarget.dataset.v || 'all'), twpN: 120 }),
        onTwpQ: e => this.setState({ twpQ: e.target.value, twpN: 120 }),
        onTwpMore: () => this.setState({ twpN: (this.state.twpN || 120) + 120 }),
        /* 月份鈕：還沒畫到那個月就先多畫到那裡，再捲過去 */
        onTwpMonth: e => { const d = e.currentTarget.dataset, go = () => { const el = document.getElementById('twp-m' + d.i); if (el) el.scrollIntoView({ block: 'start' }); };
          this.setState({ twpN: Math.max(this.state.twpN || 120, +d.n || 0) }, () => setTimeout(go, 60)); },
      };
    },
  };
}
