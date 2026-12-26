/* 活動分布「角色」檢視：26 位角色距上次限定／Fes 新卡幾天（切到這個檢視才載，js/app.js 的 loadDvCh）。
   口徑：限定＝取得類別「期間限定」的 ★4；含 WL 時再加 World Link 卡。Fes＝彩FES＋BLOOMFES 限定。聯動與生日都不算。
   一律看卡片自己的上線時間，復刻不會有新卡，所以不影響天數；還沒到上線時間的卡不算。天數是伺服器當地日期相減。
   純函式不碰畫面，tests/charlast.mjs 直接 import。 */

/* WL 卡的 id：前兩輪在 master 是「團體活動限定」；第三輪起（日服第 202 期、台服同一期）改標「期間限定」，要靠活動類型認 */
export function clWlIds(evs) {
  const out = new Set();
  (evs || []).forEach(e => { if (e.type === 'world_bloom') (e.cards || []).forEach(c => out.add(c[0])); });
  return out;
}
export const clDay = (sec, tz) => Math.floor((sec + tz * 3600) / 86400);   // 伺服器當地的第幾天
const two = v => ('0' + v).slice(-2);
export function clDate(sec, tz) { const d = new Date((sec + tz * 3600) * 1000); return d.getUTCFullYear() + '/' + two(d.getUTCMonth() + 1) + '/' + two(d.getUTCDate()); }

/* cards＝cards-index 的 CARDS、extra＝cards-extra 的 CARD_EXTRA（第 1 欄是上線秒數）、o＝{ kind: 'lim'|'fes', wl, wlIds, now(秒), tz }。
   回傳 26 列，天數多的在前；沒有出過的排最後（days 是 null）。同一天出兩張算一次。 */
export function clCalc(cards, extra, o) {
  const by = {};
  for (let c = 1; c <= 26; c++) by[c] = { c, days: null, n: 0, id: 0, card: '', at: 0, seen: {} };
  cards.forEach(r => {
    const g = by[r[1]], at = extra[r[0]] ? extra[r[0]][1] : 0, isWl = r[4] === 5 || (r[4] === 2 && o.wlIds.has(r[0]));
    if (!g || r[2] !== 4 || !at || at > o.now) return;
    if (o.kind === 'fes' ? r[4] !== 3 && r[4] !== 4 : isWl ? !o.wl : r[4] !== 2) return;
    const day = clDay(at, o.tz);
    if (!g.seen[day]) { g.seen[day] = 1; g.n++; }
    if (at > g.at || (at === g.at && r[0] > g.id)) { g.at = at; g.id = r[0]; g.card = r[7]; g.days = clDay(o.now, o.tz) - day; }
  });
  return Object.keys(by).map(k => { const { seen, ...g } = by[k]; return g; })
    .sort((a, b) => (b.days === null ? -1 : b.days) - (a.days === null ? -1 : a.days) || a.c - b.c);
}

export function clMembers() {
  return {
    dvcView(s) {
      const jp = this.SRV === 'jp', tz = jp ? 9 : 8, fes = s.dvKind === 'fes', wl = !!+s.dvWl;
      const chip = (n, on) => this._chip('1', n, on ? '1' : '');
      const out = { dvcKinds: [['lim', '限定新卡'], ['fes', 'Fes']].map(([v, n]) => this._chip(v, n, fes ? 'fes' : 'lim')), dvcWl: fes ? [] : [chip('含 WL', wl)],
        dvIntro: fes ? '距上次彩FES、BLOOMFES 限定新卡的天數；復刻不算。點一列看卡片。'
          : wl ? '距上次限定新卡的天數；含 World Link，不含 Fes、聯動與生日，復刻不算。點一列看卡片。'
            : '距上次限定新卡的天數；不含 World Link、Fes、聯動與生日，復刻不算。點一列看卡片。' };
      if (!s.evInfo || !s.cardX || !(s.rateChars || []).length) return out;
      const wlIds = clWlIds(this.eiRows()), now = Date.now() / 1000;
      const rows = clCalc(this._dvcCards, s.cardX.extra, { kind: fes ? 'fes' : 'lim', wl, wlIds, now, tz });
      // 圖鑑的「期間限定」包含第三輪起的 WL 卡：張數會比這裡多，寫明原因
      const wl3 = !fes && !wl && this._dvcCards.some(r => r[4] === 2 && wlIds.has(r[0]) && s.cardX.extra[r[0]] && s.cardX.extra[r[0]][1] <= now);
      const base = { cdUnit: '', cdAttr: -1, cdRar: 0, cdSk: '', cdYr: 0, cdFut: 0, cdJp: 0, cdSort: 'new' };
      return Object.assign(out, { dvcLoading: false, dvcHas: true,
        dvcRows: rows.map((r, i) => ({ name: this.charName(r.c), img: this.charaSd(r.c), color: this.CHARA_COLOR[r.c], bt: i ? '1px solid var(--border)' : '0',
          days: r.days === null ? '—' : String(r.days), unit: r.days === null ? '' : '天', card: r.card, date: r.at ? clDate(r.at, tz) : '', n: '累計 ' + r.n + ' 次',
          patch: JSON.stringify(Object.assign({ cdChar: r.c, cdSup: fes || wl ? -1 : 2, dbq: fes ? 'Fes' : wl ? '期間限定+WL' : '' }, base)) })),
        dvcTz: jp ? '日期與天數為日服時間。' : '日期與天數為台服時間。',
        dvcNoteOn: wl3, dvcNote: '卡片圖鑑的「期間限定」包含第三輪起的 World Link 卡。' });
    }
  };
}
