/* ---------- 頁面模組：活動一覽與角色的登場活動（page=evinfo、chars） ----------
   做法見 app.js 的 PM／loadPm：載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。
   1. 活動資料頁的「全部活動」分頁：每期活動的橫幅格子，可依角色、年份、團體、類型篩選，分頁顯示；點一格回到單期資料。
   2. 角色詳情的「登場活動時間軸」：這個角色當加成角色的每一期（依開始時間排），主角照榜線資料庫的 banner 角色判斷。
   兩者都只讀 data/event-info.js（loadEvInfo）；主角另外讀 data/borders-db.js（loadBorderDB）。 */
export function pgEvxMembers() {
  const PER = 24, DAY = 86400000;
  return {
    /* 期數 → 主角 id（榜線資料庫的 chara 欄：「咲希」「25未來」這類，World Link 另外看章節角色） */
    evxLead() {
      const DB = typeof BORDERS_DB !== 'undefined' ? BORDERS_DB : null;
      if (!DB || !DB.events) return null;
      if (this._evxLeadSrc !== DB) {
        const m = {};
        DB.events.forEach(e => { const k = String(e.chara || '').replace(/^(L\/N|MMJ|VBS|WXS|25)/, ''); if (this.CHARA_ID[k]) m[e.id] = this.CHARA_ID[k]; });
        this._evxLeadSrc = DB; this._evxLead = m;
      }
      return this._evxLead;
    },
    evxCids(ev) {
      const o = {};
      ev.chars.forEach(c => { o[c[0]] = 1; });
      ev.wl.forEach(c => { o[c[1]] = 1; });
      return o;
    },
    evxStat(ev, now) {
      if (now < ev.s) return ['即將開始 · ' + Math.ceil((ev.s - now) / DAY) + ' 天後', '#5f6782'];
      if (now < ev.a) return ['舉辦中 · 還剩 ' + Math.max(1, Math.ceil((ev.a - now) / DAY)) + ' 天', 'var(--ok)'];
      return null;
    },
    pgEvxVals(s) {
      if (s.page === 'evinfo') return this.evxGrid(s);
      if (s.page === 'chars' && s.dbPick && s.dbPick.kind === 'char') return this.evxChar(s, +s.dbPick.id);
      return {};
    },
    evxGrid(s) {
      const rows = this.eiRows(), all = s.eiTab === 'all';
      const chip = on => on ? { bg: 'var(--cta)', fg: '#fff', bd: 'transparent' } : { bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' };
      const out = {
        egAll: all && rows.length > 0, egHasTabs: rows.length > 0,
        egTabs: rows.length ? [['one', '單期資料'], ['all', '全部活動']].map(([v, n]) => Object.assign({ v, n, on: (v === 'all') === all ? 'true' : 'false' }, chip((v === 'all') === all))) : [],
        onEgTab: e => this.setState({ eiTab: e.currentTarget.dataset.v }),
        onEgF: e => this.setState({ [e.currentTarget.dataset.k]: e.currentTarget.value, egP: 0 }),
        onEgType: e => this.setState({ egType: e.currentTarget.dataset.v, egP: 0 }),
        onEgPage: e => { const d = +e.currentTarget.dataset.d; this.setState(s2 => ({ egP: Math.max(0, (s2.egP || 0) + d) })); try { const g = document.querySelector('.eg-grid'); if (g && g.getBoundingClientRect().top < 0) g.scrollIntoView(); } catch (er) {} },
        onEgReset: () => this.setState({ egChar: '', egYear: '', egUnit: '', egType: '', egP: 0 }),
        onEgOpen: e => { this.setState({ eiId: +e.currentTarget.dataset.id || 0, eiTab: 'one', eiQ: '' }); try { window.scrollTo(0, 0); } catch (er) {} }
      };
      if (!out.egAll) return out;
      const now = Date.now(), T = this.DV_EV_TYPES, yr = ms => String(new Date(ms).getFullYear());
      const fc = +s.egChar || 0, fy = s.egYear || '', fu = s.egUnit || '', ft = s.egType || '';
      const years = [];
      rows.forEach(e => { const y = yr(e.s); if (years.indexOf(y) < 0) years.push(y); });
      out.egYearOpts = [{ v: '', n: '全部年份' }].concat(years.reverse().map(y => ({ v: y, n: y + ' 年' })));
      out.egUnitOpts = [{ v: '', n: '全部團體' }].concat(Object.keys(this.UNITS).map(k => ({ v: k, n: this.UNITS[k].full })), [{ v: 'mix', n: '混活' }]);
      const cs = []; for (let i = 1; i <= 26; i++) cs.push({ v: String(i), n: this.charName(i) || '#' + i });
      out.egCharOpts = [{ v: '', n: '全部角色' }].concat(cs);
      out.egChar = fc ? String(fc) : ''; out.egYear = fy; out.egUnit = fu;
      out.egTypes = [['', '全部類型'], ['marathon', '馬拉松'], ['cheerful_carnival', '嘉年華'], ['world_bloom', 'World Link']].map(([v, n]) => Object.assign({ v, n, on: v === ft ? 'true' : 'false' }, chip(v === ft)));
      const hit = rows.filter(e => (!ft || e.type === ft) && (!fy || yr(e.s) === fy)
        && (!fu || (fu === 'mix' ? !e.unit && e.type !== 'world_bloom' : e.unit === fu))
        && (!fc || this.evxCids(e)[fc])).slice().reverse();
      // 本期排第一張：未來的期數有十幾張，新到舊排下來本期會落在很後面
      { const cur = this.eiAuto(rows), i = hit.indexOf(cur); if (i > 0) { hit.splice(i, 1); hit.unshift(cur); } }
      const pages = Math.max(1, Math.ceil(hit.length / PER)), p = Math.min(+s.egP || 0, pages - 1);
      out.egCount = '符合 ' + hit.length + ' 期';
      out.egEmpty = !hit.length;
      out.egFiltered = !!(fc || fy || fu || ft);
      out.egPager = pages > 1; out.egPageTxt = '第 ' + (p + 1) + ' / ' + pages + ' 頁';
      out.egPrevDis = p <= 0; out.egNextDis = p >= pages - 1;
      out.egRows = hit.slice(p * PER, p * PER + PER).map(e => {
        const st = this.evxStat(e, now), t = T[e.type] || [e.type, '#8b93ac'];
        return { id: e.id, n: e.name, no: '第 ' + e.id + ' 期', img: e.abn ? this.ASSET + '/home/banner/' + e.abn + '/' + e.abn + '.webp' : '',
          date: this.ymd(e.s, 1) + '～' + this.ymd(e.a, 1), t: t[0], tBg: t[1], tFg: this.fgOn(t[1]),
          u: e.unit && this.UNITS[e.unit] ? this.UNITS[e.unit].n : (e.type === 'world_bloom' ? '' : '混活'),
          st: st ? st[0] : '', stBg: st ? st[1] : '', cur: e.id === +s.eiId ? 'var(--accent)' : 'var(--border)' };
      });
      return out;
    },
    evxChar(s, cid) {
      const open = !!s.chTlOpen;
      const out = { chTl: true, chTlOpen: open, chTlExp: open ? 'true' : 'false', chTlArrow: open ? '收合' : '展開',
        onChTl: () => { if (!this.state.chTlOpen) { this.loadEvInfo(); this.loadBorderDB(); } this.setState({ chTlOpen: !this.state.chTlOpen }); } };
      if (!open) return out;
      const rows = this.eiRows();
      out.chTlLoading = !rows.length && !s.evInfoErr;
      out.chTlErr = !rows.length && s.evInfoErr ? s.evInfoErr : '';
      if (!rows.length) return out;
      const L = this.evxLead() || {}, now = Date.now(), T = this.DV_EV_TYPES;
      const list = rows.filter(e => this.evxCids(e)[cid]).slice().sort((a, b) => a.s - b.s);
      let lead = 0;
      out.chTlRows = list.map(e => {
        const isL = e.type === 'world_bloom' ? e.wl.some(w => w[1] === cid) : L[e.id] === cid;
        if (isL) lead++;
        const st = this.evxStat(e, now);
        return { no: '第 ' + e.id + ' 期', d: this.ymd(e.s, 1), n: e.name, t: (T[e.type] || [e.type])[0] + (st ? ' · ' + st[0] : ''),
          lead: isL, role: isL ? (e.type === 'world_bloom' ? '章節主角' : '主角') : '加成',
          rBg: isL ? (this.CHARA_COLOR[cid] || 'var(--cta)') : 'var(--card-2)', rFg: isL ? this.fgOn(this.CHARA_COLOR[cid] || '#888') : 'var(--text-2)',
          patch: JSON.stringify({ stTab: 'event', stEvent: e.id, dbq: '' }) };
      });
      out.chTlEmpty = !list.length;
      out.chTlSum = list.length ? '共 ' + list.length + ' 期，其中 ' + lead + ' 期是主角' : '';
      out.chTlNote = typeof BORDERS_DB === 'undefined' ? '主角標記載入中；World Link 依章節角色判斷。' : '主角依該期劇情的主打角色標示；World Link 依章節角色判斷。';
      return out;
    }
  };
}
