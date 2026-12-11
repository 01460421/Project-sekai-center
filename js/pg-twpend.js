/* ---------- 頁面模組：台服尚未實裝（page=twpend） ----------
   日服已經有、台服還沒有的歌曲、卡片與活動（含活動劇情），依預測的台服上線時間排序。
   資料：tools/build-tw-pending.py → data/tw-pending.js（每天排程重算；比對兩服 master，預測時間來自台服 master 已排定的時間、
   排程預測頁的卡池與活動預測，其餘用「日服同一天加一年」的規則），這裡只負責篩選與排版。
   預測日已過 30 天還沒上的另外收在最後（多半是台服不實裝的合作曲，或順序被調過）。
   載入後 Object.assign 到 App 實例上（做法見 app.js 的 PM／loadPm），方法裡的 this 就是 App。 */
export function pgTwpendMembers() {
  const SRC = { tw: ['台服已排定', '#2a9d6a'], ga: ['依卡池預測', '#3f8cff'], ev: ['依活動預測', '#3f8cff'], rule: ['日服加一年', '#8b93ac'] };
  const KIND = [['all', '全部'], ['songs', '歌曲'], ['cards', '卡片'], ['events', '活動與劇情']];
  const EVT = { marathon: '馬拉松', cheerful_carnival: '歡樂嘉年華', world_bloom: 'World Link' };
  const UK = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' };
  const DAY = 86400e3;
  const NOSRC = ['', '#8b93ac'];   // 資料檔多了這裡不認得的來源代號：不標來源就好（以前讀 undefined[0]，整頁畫不出來）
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
      const ym = t => { const d = new Date(t); return s.lang === 'en' ? 'JanFebMarAprMayJunJulAugSepOctNovDec'.substr(d.getMonth() * 3, 3) + ' ' + d.getFullYear() : d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0'); };   // 分組標題：英文介面寫 Dec 2026
      const left = t => { const d = Math.round((t - now) / DAY); return d > 0 ? this.fmt('約 {0} 天後', d) : d === 0 ? '今天' : this.fmt('預測日已過 {0} 天', -d); };
      const rows = [];
      if (kind === 'all' || kind === 'songs') D.songs.forEach(r => rows.push({ k: 'song', id: r[0], t: r[1], sub: r[2] || '', jp: r[3], tw: r[4], src: r[5],
        img: this.ASSET + '/music/jacket/' + r[6] + '/' + r[6] + '.webp', tag: '歌曲' }));
      if (kind === 'all' || kind === 'cards') D.cards.forEach(r => rows.push({ k: 'card', id: r[0], t: r[4], sub: ((this.state.rateChars || []).length || this.SRV === 'jp' ? this.charName(r[1]) : (this.CH_TW || {})[r[1]] || '#' + r[1]) + ' · ' + (r[2] === 9 ? '生日' : '★' + r[2]),
        jp: r[6], tw: r[7], src: r[8], img: this.cardImg(r[5], r[2]), tag: '卡片', attrIc: this.attrIc(r[3]) }));
      if (kind === 'all' || kind === 'events') D.events.forEach(r => rows.push({ k: 'event', id: r[0], t: r[1], sub: (EVT[r[2]] || r[2]) + (r[3] && r[3] !== 'none' && UK[r[3]] && this.UNITS[UK[r[3]]] ? ' · ' + this.UNITS[UK[r[3]]].n : r[2] === 'marathon' || r[2] === 'cheerful_carnival' ? ' · 混活' : ''),
        jp: r[4], tw: r[5], src: r[6], img: this.ASSET + '/event/' + r[7] + '/logo/logo.webp', tag: '活動', wide: true }));
      const hit = rows.filter(r => !q || (r.t + ' ' + r.sub).toLowerCase().includes(q) || String(r.id) === q);
      hit.sort((a, b) => a.tw - b.tw || a.jp - b.jp);
      const view = r => ({ id: r.id, t: r.t, sub: r.sub, img: r.img, tag: r.tag, wide: r.wide ? 'wide' : '', attrIc: r.attrIc || '', hasAttr: !!r.attrIc,
        jpWhen: this.fmt('日服 {0}', this.ymd(r.jp, 1)), twWhen: this.ymd(r.tw, 1), left: left(r.tw), src: (SRC[r.src] || NOSRC)[0], srcC: (SRC[r.src] || NOSRC)[1], kid: r.k + ':' + r.id });
      const live = hit.filter(r => r.tw >= now - 30 * DAY), late = hit.filter(r => r.tw < now - 30 * DAY);
      /* 依預測的台服月份分組 */
      const groups = [];
      live.forEach(r => { const m = ym(r.tw), g = groups[groups.length - 1]; if (g && g.m === m) g.items.push(view(r)); else groups.push({ m, items: [view(r)] }); });
      const lim = s.twpN || 120; let n = 0;
      const shown = groups.map(g => { const items = g.items.slice(0, Math.max(0, lim - n)); n += items.length; return { m: g.m, n: this.fmt('{0} 項', g.items.length), items }; }).filter(g => g.items.length);
      const cnt = { songs: D.songs.length, cards: D.cards.length, events: D.events.length };
      return {
        twpLoading: false, twpHasErr: false, twpReady: true,
        twpSum: this.fmt('歌曲 {0} 首 · 卡片 {1} 張 · 活動 {2} 期', cnt.songs, cnt.cards, cnt.events),
        twpBuilt: this.fmt('資料整理於 {0} · 每天自動更新', this.ymd(D.built, 1)),
        twpKinds: KIND.map(([v, n]) => ({ v, n, on: kind === v, bg: kind === v ? 'var(--cta)' : 'var(--card-2)', fg: kind === v ? '#fff' : 'var(--text-2)', bd: kind === v ? 'var(--cta)' : 'var(--border)' })),
        twpQ: s.twpQ || '',
        twpGroups: shown, twpEmpty: !live.length, twpMore: live.length > lim, twpMoreN: this.fmt('再顯示 {0} 項', Math.min(120, live.length - lim)),
        twpLate: late.map(view), twpHasLate: late.length > 0, twpLateN: this.fmt('預測日已過、還沒實裝的 {0} 項', late.length),
        onTwpKind: e => this.setState({ twpK: String(e.currentTarget.dataset.v || 'all'), twpN: 120 }),
        onTwpQ: e => this.setState({ twpQ: e.target.value, twpN: 120 }),
        onTwpMore: () => this.setState({ twpN: (this.state.twpN || 120) + 120 }),
      };
    },
  };
}
