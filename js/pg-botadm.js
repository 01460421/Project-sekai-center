/* ---------- 頁面模組：機器人管理（page=botadm） ----------
   兩個機器人（sekai＝本站的 Discord 機器人、caigen＝菜根機器人）的伺服器清單、每個伺服器的設定／管理／紀錄，
   以及站長才看得到的機器人狀態卡。API 是站上 Worker 的 /api/botadmin/*（權限一律由後端判斷，這裡只決定顯示什麼）。
   載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。網址鍵：bb＝哪個機器人、bg＝伺服器 id、bt＝分頁。
   機器人／Discord 給的文字（伺服器、頻道名稱）一律經過 T() 去掉彩色表情符號，再交給模板跳脫；不寫 innerHTML。 */
const EMO = /[\u{1F000}-\u{1FAFF}\u{FE0F}\u{200D}\u{2600}-\u{2604}\u{2606}-\u{2712}\u{2714}\u{2716}-\u{27BF}]/gu;
const T = v => String(v == null ? '' : v).replace(EMO, '').trim();
const BOTS = [['sekai', 'SEKAI 伺服器機器人'], ['caigen', '菜根機器人']];
const MSG = {
  login: '請先登入',
  discord: '這個機器人在 Discord 上，請先綁定 Discord 帳號',
  identity: '請先綁定 Discord 或 QQ',
  forbid: '你不是這個伺服器的管理員，或機器人已不在這個伺服器',
  full: '這個操作需要伺服器擁有者或具有管理員權限的成員',
  conf: '這個機器人的網頁管理尚未啟用',
  old: '機器人尚未更新，這部分功能暫時無法使用',
  rate: '操作太頻繁，請稍後再試',
  down: '機器人暫時連不上，請稍後再試',
  confirm: '確認文字不符',
};
const PILL = { ok: '可使用', conf: '尚未啟用', old: '尚未更新', down: '連不上' };
const ROLE = { owner: '站台管理員', full: '伺服器擁有者或管理員', manage: '伺服器管理員', admin: '伺服器管理員' };
const ACT = { setting: '設定', presence: '機器人狀態', leave: '離開伺服器', clear: '清除資料', restore: '復原資料', block: '封鎖', unblock: '解除封鎖', car: '車隊頁操作' };
const STAT = { started: '處理中', ok: '成功', fail: '失敗', unknown: '結果不確定' };
const DATA = { players: '玩家資料', commands: '指令紀錄', cooldowns: '冷卻紀錄', members: '成員', schedule_days: '班表天數', seidan: '成團紀錄', tags: '標籤', log: '紀錄' };
const PST = [['online', '線上'], ['idle', '閒置'], ['dnd', '請勿打擾']];
const PTY = [['', '（無）'], ['playing', '正在玩'], ['listening', '正在聽'], ['watching', '正在看'], ['competing', '競賽中'], ['custom', '自訂狀態']];
/* 每個動作：按鈕字、後果說明（第二句起是「不會清除」之類的補充） */
const DO = {
  leave: ['讓機器人離開', ['機器人會離開這個伺服器，資料會保留。', '之後重新邀請就能繼續使用。']],
  clear: ['清除資料', ['這個伺服器的設定、玩家資料與冷卻紀錄會被清除，7 天內可以復原。', '提醒、倒數與進行中的對話不屬於任何伺服器，不會被清除。']],
  restore: ['復原資料', ['把 7 天內清除的資料放回來。']],
  block: ['封鎖伺服器', ['機器人會停止服務並離開這個伺服器，之後被邀請也會自動離開。']],
  unblock: ['解除封鎖', ['解除封鎖後機器人不會自動回來，需要重新邀請。']],
};
// 菜根的錯誤 error 欄是中文句子，代碼另外放在 code：先看 data.code 再退回 e.code
const codeOf = e => (e && e.data && e.data.code) || (e && e.code) || '';
const kindOf = e => {
  const c = codeOf(e), st = (e && e.status) || 0;
  if (c === 'need_login' || st === 401) return 'login';
  if (c === 'need_discord') return 'discord';
  if (c === 'need_identity') return 'identity';
  if (c === 'not_guild_admin' || c === 'not_owner' || c === 'guild_unknown') return 'forbid';
  if (c === 'need_full_admin' || c === 'policy_off') return 'full';
  if (c === 'bot_not_configured' || c === 'admin_not_configured') return 'conf';
  if (c === 'bot_not_updated' || c === 'unknown_op') return 'old';
  if (c === 'too_many' || c === 'presence_rate' || st === 429) return 'rate';
  if (c === 'bad_confirm') return 'confirm';
  if (c === 'bot_timeout' || (e && e.name === 'TimeoutError') || !st || st >= 502) return 'down';
  return 'err';
};
const pad = n => (n < 10 ? '0' : '') + n;
const when = t => { if (!t) return ''; const d = new Date(t < 1e12 ? t * 1000 : t); return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const ms = t => (t && t < 1e12 ? t * 1000 : +t || 0);
const short = v => { if (typeof v === 'boolean') return v ? '開' : '關'; const x = typeof v === 'string' ? v : JSON.stringify(v); return x == null ? '' : (x.length > 60 ? x.slice(0, 60) + '…' : x); };   // 開關的值給人看「開／關」，不是 true／false
// 紀錄裡的錯誤代碼：常見的換成一句話，其他照原樣
const ERR = { discord_error: 'Discord 回應錯誤', bot_timeout: '機器人逾時', bot_unreachable: '機器人連不上', bad_value: '值不符合規定', bad_confirm: '確認文字不符', not_guild_admin: '沒有權限' };
const opt = o => (o && typeof o === 'object') ? { v: String(o.value != null ? o.value : o.v != null ? o.v : o.id), n: T(o.label != null ? o.label : o.n != null ? o.n : o.name), raw: o.value != null ? o.value : o.v } : { v: String(o), n: T(o), raw: o };
const segOn = on => on ? { bg: 'var(--card)', fg: 'var(--ink)', sh: 'var(--sh-xs)' } : { bg: 'transparent', fg: 'var(--text-2)', sh: 'none' };
const pill = on => on ? { bg: 'var(--cta)', fg: '#fff', bd: 'transparent' } : { bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' };
const nfc = v => String(v || '').normalize('NFC').trim();

export function pgBotadmMembers() {
  return {
    /* 錯誤 → 給人看的一句話。mut＝寫入動作：逾時時結果不確定，要請他重新整理確認 */
    baMsg(e, mut) {
      const k = kindOf(e);
      if (mut && k === 'down' && (e.status === 504 || codeOf(e) === 'bot_timeout' || e.name === 'TimeoutError')) return '結果不確定，請重新整理確認';
      return MSG[k] || T(e && e.data && e.data.message) || T(e && e.message) || '發生錯誤';
    },
    _baPut(slot, sub, p) {
      const all = this.state[slot] || {};
      this.setState({ [slot]: Object.assign({}, all, { [sub]: p === null ? undefined : Object.assign({}, all[sub], p) }) });
    },
    /* 讀取：結果放在 state[slot][sub] = { d, err, busy } */
    async baFetch(slot, sub, path, more) {
      this._baPut(slot, sub, { busy: true, err: null });
      try {
        const d = await this.api(path, { timeout: 20000 });
        const cur = (this.state[slot] || {})[sub] || {};
        this._baPut(slot, sub, { busy: false, d: more && cur.d ? Object.assign({}, d, { log: (cur.d.log || []).concat(d.log || []) }) : d });
        return d;
      } catch (e) {
        this._baPut(slot, sub, { busy: false, err: e });
        if (slot === 'baG' && kindOf(e) === 'forbid') {   // 不是管理員／機器人已離開：提示、從清單拿掉、回清單
          const [b, g] = sub.split(':'), L = (this.state.baL || {})[b];
          this._toast(MSG.forbid, 4000);
          if (L && L.d) this._baPut('baL', b, { d: Object.assign({}, L.d, { guilds: (L.d.guilds || []).filter(x => x.gid !== g) }) });
          if (this.state.bg === g) this.setState({ bg: '' });
        }
        return null;
      }
    },
    /* 模板要用到的資料還沒抓：排進下一輪抓一次（同一份只排一次；要重抓用 baFetch） */
    _baNeed(slot, sub, path) {
      const cur = (this.state[slot] || {})[sub], q = this._baQ || (this._baQ = {});
      if (!cur && !q[slot + sub]) { q[slot + sub] = 1; Promise.resolve().then(() => this.baFetch(slot, sub, path)); }
      return cur || { busy: true };
    },
    _baInit() {
      if (this._baOn) return; this._baOn = 1;
      // 手機上進伺服器詳情時推了一筆歷史；按返回時網址沒有 bg，主程式不會清掉它，這裡補
      window.addEventListener('popstate', () => {
        if (this.state.page !== 'botadm') return;
        const q = new URLSearchParams(location.search), g = q.get('bg') || '';
        if (g !== (this.state.bg || '')) this.setState({ bg: g, bt: q.get('bt') || 'set', baCf: null });
      });
    },
    _baCtx() {
      const s = this.state, bot = s.bb === 'caigen' ? 'caigen' : 'sekai', gid = s.bg || '';
      return { s, bot, gid, k: bot + ':' + gid, G: (s.baG || {})[bot + ':' + gid] };
    },
    _baRe() {   // 重新抓目前看得到的東西
      const { s, bot, gid, k } = this._baCtx();
      const md = ((s.baMe || {}).x || {}).d;
      if (!md) return this.baFetch('baMe', 'x', '/api/botadmin/me');
      this.baFetch('baL', bot, '/api/botadmin/' + bot + '/guilds');
      if (gid) this.baFetch('baG', k, '/api/botadmin/' + bot + '/guild/' + encodeURIComponent(gid));
      if (md.owner && (s.baP || {})[bot]) this.baFetch('baP', bot, '/api/botadmin/' + bot + '/presence');
    },
    _baLogPath(bot, gid, before) {
      return '/api/botadmin/log?' + new URLSearchParams(Object.assign(gid ? { bot, gid } : {}, { limit: '50' }, before ? { before: String(before) } : {}));
    },
    /* 改一個設定（sekai）。畫面先改（樂觀），失敗退回；成功後給「復原」 */
    async baSave(k, val, gid, undo) {
      const bot = 'sekai', key = bot + ':' + gid, fly = this._baFly || (this._baFly = {});
      const G0 = (this.state.baG || {})[key];
      if (fly[key + k] || !G0 || !G0.d) return;
      fly[key + k] = 1;
      const old = (G0.d.settings || {})[k], m = (G0.d.meta || []).find(x => x.key === k) || {}, lbl = T(m.label) || k;
      const put = v => { const c = (this.state.baG || {})[key]; if (c && c.d) this._baPut('baG', key, { d: Object.assign({}, c.d, { settings: Object.assign({}, c.d.settings, { [k]: v }) }) }); };
      const flag = on => this.setState({ baPend: Object.assign({}, this.state.baPend, { [key + k]: on ? 1 : 0 }) });
      put(val); flag(1);
      try {
        const d = await this.api('/api/botadmin/sekai/guild/' + encodeURIComponent(gid) + '/setting', { method: 'POST', body: { key: k, value: val }, timeout: 20000 });
        put(d && 'value' in d ? d.value : val);
        const dr = Object.assign({}, this.state.baDr); delete dr[key + k];
        this.setState({ baDr: dr, baLive: (undo ? '已復原：' : '已儲存：') + lbl });
        if (!undo && d && 'before' in d) this._toastUndo('已儲存「' + lbl + '」', () => this.baSave(k, d.before, gid, 1));
        else this._toast((undo ? '已復原「' : '已儲存「') + lbl + '」');
      } catch (e) {
        put(old);
        const t = this.baMsg(e, 1);
        this.setState({ baLive: '儲存失敗：' + t }); this._toast(t, 4000);
        if (kindOf(e) === 'forbid') this.baFetch('baG', key, '/api/botadmin/sekai/guild/' + encodeURIComponent(gid));
      } finally { delete fly[key + k]; flag(0); }
    },
    /* 破壞性動作。confirm 是使用者打的確認文字（後端會再比一次） */
    async baDo(a, gid, confirm, reason, force) {
      const { bot } = this._baCtx(), key = bot + ':' + gid;
      if (this._baDoing) return; this._baDoing = 1;
      const cf = this.state.baCf; if (cf) this.setState({ baCf: Object.assign({}, cf, { busy: true, err: '' }) });
      try {
        const body = { action: a, confirm };
        if (reason) body.reason = reason; if (force) body.force = true;
        const d = await this.api('/api/botadmin/' + bot + '/guild/' + encodeURIComponent(gid) + '/action', { method: 'POST', body, timeout: 30000 }) || {};
        const t = T(d.msg) || (d.pending ? '已送出，機器人處理中' : d.already ? '已經處理過了' : '完成：' + DO[a][0]);
        this.setState({ baCf: null, baLive: t, baInv: d.invite && /^https:\/\//.test(d.invite) ? d.invite : '' });
        if (a === 'clear' && d.undo_until) this._toastUndo(t, () => this.baDo('restore', gid, confirm), 8000); else this._toast(t, 3000);
        this.baFetch('baL', bot, '/api/botadmin/' + bot + '/guilds');
        if ((a !== 'leave' && a !== 'block') || (((this.state.baMe || {}).x || {}).d || {}).owner) this.baFetch('baG', key, '/api/botadmin/' + bot + '/guild/' + encodeURIComponent(gid));
        this._baFocus(a);
      } catch (e) {
        const t = codeOf(e) === 'has_data' ? '這個伺服器已經有新資料。勾選「捨棄現有資料」後再試一次。' : this.baMsg(e, 1);
        const c = this.state.baCf;
        if (c) this.setState({ baCf: Object.assign({}, c, { busy: false, err: t, needForce: c.needForce || codeOf(e) === 'has_data' }) });
        else this._toast(t, 4000);
        this.setState({ baLive: t });
      } finally { this._baDoing = 0; }
    },
    _baFocus(a) { setTimeout(() => { try { const el = document.querySelector(a ? '#baPg [data-a="' + a + '"]' : '#ba-cf-in'); if (el) el.focus(); } catch (e) {} }, 30); },
    async baPres(body) {
      const { bot } = this._baCtx();
      if (this._baPBusy) return; this._baPBusy = 1;
      this._baPut('baP', bot, { saving: true });
      try {
        const d = await this.api('/api/botadmin/' + bot + '/presence', { method: 'POST', body, timeout: 20000 });
        this._baPut('baP', bot, { d, saving: false });
        const t = d && d.applied === false ? '已儲存，機器人目前沒有連上 Discord，連上後會自動套用' : (body.reset ? '已恢復預設狀態' : '已套用');
        this.setState({ baPd: null, baLive: t }); this._toast(t, 3000);
      } catch (e) {
        const t = this.baMsg(e, 1); this._baPut('baP', bot, { saving: false });
        this.setState({ baLive: t }); this._toast(t, 4000);
      } finally { this._baPBusy = 0; }
    },

    _baPd(p) {
      const { bot } = this._baCtx(), P = ((this.state.baP || {})[bot] || {}).d || {}, cur = this.state.baPd && this.state.baPd.b === bot ? this.state.baPd : { b: bot, status: P.status || 'online', type: (P.activity || {}).type || '', text: (P.activity || {}).text || '' };
      this.setState({ baPd: Object.assign({}, cur, p) });
    },
    pgBotadmVals(s) {
      const me = s.me;
      const V = Object.assign({ baWait: me === undefined, baOut: me === null, baIn: false }, this.baH);
      if (s.page !== 'botadm' || !me) return V;
      this._baInit();
      if (this._baUid !== me.id) {   // 換了帳號：之前抓的都不算
        const first = this._baUid === undefined; this._baUid = me.id; this._baQ = {};
        if (!first) Promise.resolve().then(() => this.setState({ baMe: null, baL: null, baG: null, baP: null, baLog: null }));
      }
      const M = this._baNeed('baMe', 'x', '/api/botadmin/me'), md = M.d;
      const wide = !s.mobile, api = this.GAMES_API;
      Object.assign(V, { baWrap: wide ? 'row' : 'column', baSideW: wide ? '300px' : '100%', baLive: s.baLive || '' });
      if (!md) {
        if (M.err && kindOf(M.err) === 'login') { V.baOut = true; return V; }
        V.baBoot = !M.err; V.baBootErr = M.err ? this.baMsg(M.err) : '';
        return V;
      }
      V.baIn = true;
      const own = !!md.owner, bot = s.bb === 'caigen' ? 'caigen' : 'sekai', bots = md.bots || {}, bi = bots[bot] || {};
      const gid = s.bg || '', tab = ['set', 'mng', 'log'].includes(s.bt) ? s.bt : 'set';
      const refresh = api + '/auth/discord?r=' + encodeURIComponent('/me/account/botadm');
      // 機器人切換：每個附一個狀態膠囊
      const stOf = b => {
        const x = bots[b] || {}, L = (s.baL || {})[b];
        if (!x.configured) return 'conf';
        const k = L && L.err ? kindOf(L.err) : '';
        return k === 'conf' ? 'conf' : k === 'old' ? 'old' : k === 'down' ? 'down' : 'ok';
      };
      V.baBots = BOTS.map(([v, n]) => { const st = stOf(v); return Object.assign({ v, n, sel: v === bot ? 'true' : 'false', st: PILL[st], stFg: st === 'ok' ? 'var(--ok)' : st === 'down' ? 'var(--bad)' : 'var(--text-3)' }, segOn(v === bot)); });
      V.baOwn = own;
      // 這個機器人整個用不了的情況：一張說明卡
      let gate = '';
      if (!bi.configured) gate = 'conf';
      else if (bot === 'sekai' && bi.need === 'discord' && !own) gate = 'discord';
      else if (bot === 'caigen' && bi.need === 'identity' && !own) gate = 'identity';
      const L = gate ? {} : this._baNeed('baL', bot, '/api/botadmin/' + bot + '/guilds');
      if (!gate && L.err) gate = kindOf(L.err);
      if (gate) {
        Object.assign(V, {
          baGate: true, baGateT: gate === 'err' ? this.baMsg(L.err) : MSG[gate] || this.baMsg(L.err),
          baGateNames: gate === 'conf' && own ? (bot === 'sekai' ? '要設定：網站 Worker 的 BOT_ADMIN_SECRET 與 BOT_API_BASE（或 SEKAI_BOT 綁定），以及機器人 Worker 的 BOT_ADMIN_SECRET。' : '要設定：網站 Worker 與菜根機器人之間的連線（CAIBOT_*）；站長功能另需 CAIBOT_OWNER=1。') : '',
          baGateLink: gate === 'discord' ? refresh : '', baGateLogin: gate === 'login' || gate === 'identity',
          baGateRetry: gate === 'down' || gate === 'rate' || gate === 'err', baGateErr: gate === 'down',
        });
      }
      // 站長：機器人狀態卡
      const pOk = own && (bot === 'sekai' || bi.owner_api);
      if (pOk && !gate && !gid) {
        const P = this._baNeed('baP', bot, '/api/botadmin/' + bot + '/presence'), pd0 = P.d;
        const pd = s.baPd && s.baPd.b === bot ? s.baPd : pd0 ? { status: pd0.status || 'online', type: (pd0.activity || {}).type || '', text: (pd0.activity || {}).text || '' } : null;
        Object.assign(V, {
          baPres: true, baPLoad: !pd0 && !P.err, baPErr: P.err ? this.baMsg(P.err) : '', baPOk: !!(pd0 && pd),
          baPSt: PST.map(([v, n]) => Object.assign({ v, n, sel: pd && pd.status === v ? 'true' : 'false' }, segOn(pd && pd.status === v))),
          baPTypes: PTY.map(([v, n]) => ({ v, n })), baPType: pd ? pd.type : '', baPText: pd ? pd.text : '',
          baPCnt: (pd ? pd.text.length : 0) + ' / 128', baPBusy: !!P.saving,
          baPInfo: pd0 ? [pd0.gateway ? (pd0.gateway.connected ? '已連上 Discord' : '目前沒有連上 Discord') : '', pd0.guild_count != null ? '在 ' + this.n(pd0.guild_count) + ' 個伺服器' : ''].filter(Boolean).join(' · ') : '',
          baPNote: pd0 && pd0.applied === false ? '已儲存，機器人目前沒有連上 Discord，連上後會自動套用' : '',
        });
      }
      // 全部紀錄（站長，清單畫面）或這個伺服器的紀錄
      // 設定鍵 → 名稱：從已經開過的伺服器的 meta 收（前端不放一份設定表）；沒開過的照原本的鍵顯示
      const lbl = {}; Object.values(s.baG || {}).forEach(x => ((x && x.d && x.d.meta) || []).forEach(m => { if (m && m.key && m.label) lbl[m.key] = T(m.label); }));
      const logOf = (g) => {
        const lk = g ? bot + ':' + g : 'all', Lg = this._baNeed('baLog', lk, this._baLogPath(bot, g)), rows = (Lg.d && Lg.d.log) || [];
        return {
          baLogLoad: !Lg.d && !Lg.err, baLogErr: Lg.err ? this.baMsg(Lg.err) : '', baLogMore: !!(Lg.d && Lg.d.more), baLogBusy: !!Lg.busy,
          baLogEmpty: !!Lg.d && !rows.length, baLogWide: wide && rows.length > 0, baLogNarrow: !wide && rows.length > 0,
          baLogRows: rows.map(r => {
            const st = r.status || '', bad = st === 'fail', unk = st === 'unknown' || st === 'started';
            const det = [r.key ? (r.action === 'setting' && lbl[r.key]) || T(r.key) : '', (r.before != null || r.after != null) && r.action === 'setting' ? short(r.before) + ' → ' + short(r.after) : '', r.reason ? '原因：' + T(r.reason) : '', r.error ? '錯誤：' + (ERR[r.error] || T(r.error)) : ''].filter(Boolean).join('　');
            return {
              id: r.id, ts: when(r.at), act: (ACT[r.action] || T(r.action)) + (g ? '' : r.guild_name ? '・' + T(r.guild_name) : ''), det,
              who: T(r.who) + (r.as_role === 'owner' ? '（站台管理員）' : ''), st: STAT[st] || T(st),
              sBg: bad ? 'color-mix(in oklab,#ee6644 15%,var(--card))' : unk ? 'color-mix(in oklab,#d08a00 15%,var(--card))' : 'color-mix(in oklab,#2f9e57 15%,var(--card))',
              sFg: bad ? 'color-mix(in oklab,#ee6644 55%,var(--car-fg))' : unk ? 'color-mix(in oklab,#d08a00 55%,var(--car-fg))' : 'color-mix(in oklab,#2f9e57 55%,var(--car-fg))',
            };
          }),
        };
      };
      const icon = (g) => {
        const ic = String(g.icon || '');
        return /^https:\/\//.test(ic) ? ic : (/^(a_)?[0-9a-f]{8,64}$/i.test(ic) && /^\d+$/.test(g.gid) ? 'https://cdn.discordapp.com/icons/' + g.gid + '/' + ic + '.png?size=64' : '');
      };
      const ini = n => Array.from(n || '?')[0] || '?';
      if (gate) return V;
      if (!gid) {
        // ---------- 伺服器清單 ----------
        const d = L.d;
        V.baList = true; V.baListLoad = !d;
        if (!d) return V;
        const all = d.guilds || [], q = (s.baQ || '').trim().toLowerCase(), f = own ? (s.baF || 'all') : 'all';
        const rows = all.filter(g => f === 'all' || (f === 'blocked' ? g.blocked : g.in_guild === false))
          .filter(g => !q || T(g.name).toLowerCase().includes(q) || String(g.gid).includes(q));
        const tagOf = g => own ? ROLE.owner : ROLE.admin;
        Object.assign(V, {
          baQ: s.baQ || '', baRefresh: bot === 'sekai' && !own, baRefreshUrl: refresh, baNeedRefresh: d.need === 'refresh',
          baFilters: own ? [['all', '全部'], ['blocked', '已封鎖'], ['left', '已離開但有資料']].map(([v, n]) => Object.assign({ v, n, on: f === v ? 'true' : 'false' }, pill(f === v))) : [],
          baRows: rows.map(g => { const n = T(g.name) || String(g.gid), ic = icon(g); return { g: g.gid, n, ini: ini(n), ic, hasIc: !!ic, noIc: !ic, mem: g.members != null ? this.n(g.members) + ' 人' : '', tag: g.role && !own ? (ROLE[g.role] || '') : tagOf(g), blocked: !!g.blocked, left: g.in_guild === false, qq: g.kind === 'qq' }; }),
          baEmpty: !all.length, baNoHit: !!all.length && !rows.length,
          baEmptyWho: bot === 'sekai' ? '伺服器管理員是指在 Discord 上是伺服器擁有者，或有「管理員」或「管理伺服器」權限的成員。' : '伺服器管理員是指菜根機器人認定為管理員的成員。',
          baInvite: /^https:\/\//.test(d.invite || '') ? d.invite : '', baIntro: bot === 'caigen',
          baCapped: !!d.capped,
          baBlk: own ? (d.blocked || []).map(b => ({ g: b.gid, n: T(b.name) || String(b.gid), sub: [when(b.at), T(b.by), T(b.reason)].filter(Boolean).join(' · ') })) : [],
          baTrash: own ? (d.trash || []).map(b => ({ g: b.gid, n: T(b.name) || String(b.gid), sub: (b.until ? '可復原到 ' + when(b.until) : '') + (b.players != null ? ' · 玩家資料 ' + this.n(b.players) + ' 筆' : '') })) : [],
          baAllBtn: own, baAll: own && !!s.baAll,
        });
        V.baHasF = own; V.baHasBlk = V.baBlk.length > 0; V.baHasTrash = V.baTrash.length > 0;
        if (V.baAll) Object.assign(V, logOf(''));
        return V;
      }
      // ---------- 伺服器詳情 ----------
      const k = bot + ':' + gid, G = this._baNeed('baG', k, '/api/botadmin/' + bot + '/guild/' + encodeURIComponent(gid)), gd = G.d;
      V.baDet = true; V.baDetLoad = !gd && !G.err; V.baDetErr = !gd && G.err ? this.baMsg(G.err) : '';
      if (!gd) return V;
      const g = gd.guild || {}, name = T(g.name) || gid, ic = icon(Object.assign({ gid }, g)), ro = !!g.blocked;
      const role = gd.role || (own ? 'owner' : ''), can = gd.can || {};
      const data = gd.data || {};
      const facts = [['伺服器 ID', gid]].concat(g.members != null ? [['成員', this.n(g.members) + ' 人']] : [])
        .concat(Object.keys(data).filter(x => typeof data[x] === 'number').map(x => [DATA[x] || x, this.n(data[x])]));
      Object.assign(V, {
        baDName: name, baDIni: ini(name), baDIc: ic, baDHasIc: !!ic, baDNoIc: !ic, baDRole: ROLE[role] || '',
        baDBlocked: ro, baDLeft: g.in_guild === false,
        baTabs: [['set', '設定'], ['mng', '管理'], ['log', '紀錄']].map(([v, n]) => Object.assign({ v, n, sel: tab === v ? 'true' : 'false' }, segOn(tab === v))),
        baFacts: facts.map(([a, b]) => ({ a, b: String(b) })),
        baTSet: tab === 'set', baTMng: tab === 'mng', baTLog: tab === 'log',
      });
      if (tab === 'log') Object.assign(V, logOf(gid));
      if (tab === 'set' && bot === 'caigen') {
        const member = gd.role === 'admin';
        const url = /^\/[^/]/.test(gd.car_url || '') ? gd.car_url : '/event/car?g=' + encodeURIComponent(gid) + '&carTab=settings' + (!member && own ? '&carAs=' + encodeURIComponent(gid) : '');
        V.baCarLink = member || !!bi.owner_api; V.baCarUrl = url; V.baCarNo = !V.baCarLink;
      }
      if (tab === 'set' && bot === 'sekai') {
        const set = gd.settings || {}, meta = gd.meta || [], dr = s.baDr || {}, pend = s.baPend || {};
        const chans = (gd.channels || []).map(c => ({ v: String(c.id), n: '#' + (T(c.name) || c.id) }));
        const row = m => {
          const key = m.key, t = m.type, v = set[key], d0 = dr[k + key], tv = v == null ? '' : String(v);
          const r = { k: key, label: T(m.label) || key, hint: T(m.hint), note: m.effect === 'container' && gd.build === 'worker' ? '僅常駐版機器人生效' : '', ro: ro || !!pend[k + key] };
          if (t === 'bool') return Object.assign(r, { isBool: true, on: v ? 'true' : 'false' });
          if (t === 'select') { const o = (m.options || []).map(opt); return Object.assign(r, { isSel: true, opts: o, cur: tv }); }
          if (t === 'channel1') {
            const o = [{ v: '', n: '（不指定）' }].concat(chans);
            if (tv && !chans.some(c => c.v === tv)) o.push({ v: tv, n: '（找不到的頻道）' });
            return Object.assign(r, { isSel: true, opts: o, cur: tv, ch: 1 });
          }
          if (t === 'channels') {
            const arr = Array.isArray(v) ? v.map(String) : [];
            return Object.assign(r, { isChans: true, chips: chans.map(c => Object.assign({ k: key, id: c.v, n: c.n, on: arr.includes(c.v) ? 'true' : 'false' }, pill(arr.includes(c.v)))),
              chN: arr.length ? '已選 ' + arr.length + ' 個頻道' : '沒有選頻道＝所有頻道都能用', noCh: !chans.length });
          }
          if (t === 'map') {
            const ent = Object.entries(v && typeof v === 'object' ? v : {});
            // 反應多半是表情：Discord 自訂表情（<:名:id>）原樣列在旁邊；其他文字去掉彩色表情後顯示，整個都是表情就寫「（表情符號）」
            return Object.assign(r, { isMap: true, mrows: ent.map(([a, b]) => { const raw = String(b), cus = raw.match(/<a?:\w+:\d+>/g) || [], vis = T(raw.replace(/<a?:\w+:\d+>/g, '')); return { k: key, mk: a, a: T(a) || a, b: vis, emo: !vis && !cus.length, raw: cus.join(' '), ro: r.ro }; }),
              mFull: ent.length >= (m.maxItems || 30), mOk: ent.length < (m.maxItems || 30), mk: s.baMk || '', mv: s.baMv || '' });
          }
          const val = d0 != null ? d0 : tv;
          return Object.assign(r, { isText: true, tv: val, dirty: d0 != null && d0 !== tv, max: m.maxLen || (t === 'int' ? 7 : 300), im: t === 'int' ? 'numeric' : 'text',
            rng: t === 'int' && m.min != null ? m.min + '～' + m.max : '' });
        };
        const ids = (gd.sections || []).map(x => x.id);
        const secs = (gd.sections || []).map(x => ({ label: T(x.label) || x.id, rows: meta.filter(m => m.section === x.id).map(row) }));
        const rest = meta.filter(m => !ids.includes(m.section));
        if (rest.length) secs.push({ label: '其他', rows: rest.map(row) });
        V.baSecs = secs.filter(x => x.rows.length); V.baNoSet = !V.baSecs.length;
      }
      if (tab === 'mng') {
        const tr = gd.trash, until = tr && ms(tr.until);
        const acts = (can.leave && g.in_guild !== false ? ['leave'] : []).concat(can.clear ? ['clear'] : [])
          .concat(can.restore && until > Date.now() ? ['restore'] : [])
          .concat(can.block ? [ro ? 'unblock' : 'block'] : []);
        V.baActs = acts.map(a => ({ a, n: DO[a][0], cls: a === 'clear' || a === 'block' ? 'ba-bad' : '' }));
        V.baNoActs = !acts.length; V.baTrashTxt = until > Date.now() ? '已清除的資料可復原到 ' + when(until) : '';
        V.baInv = s.baInv || '';
        const cf = s.baCf && s.baCf.g === gid ? s.baCf : null;
        if (cf) {
          const nm = nfc(g.name), last6 = gid.slice(-6), useName = !!nm && nm.length <= 32 && /^[\p{L}\p{N} ]+$/u.test(nm);
          const inp = nfc(cf.txt), ok = (inp === last6 || (!!nm && inp === nm)) && (cf.a !== 'block' || !!nfc(cf.reason)) && (!cf.needForce || !!cf.force);
          Object.assign(V, {
            baCf: true, baCfT: DO[cf.a][0], baCfLines: DO[cf.a][1].map(t => ({ t })),
            // 只列會被清掉的資料筆數（成員數不是資料）；名稱與數字分開給模板，英日介面才翻得到名稱
            baCfData: cf.a === 'clear' ? Object.keys(data).filter(x => typeof data[x] === 'number').map((x, i) => ({ a: DATA[x] || x, b: this.n(data[x]), sep: i ? '、' : '' })) : [],
            baCfHasD: cf.a === 'clear' && Object.keys(data).some(x => typeof data[x] === 'number'),
            baCfAsk: useName ? '請輸入伺服器名稱「' + nm + '」以確認' : '請輸入伺服器 ID 的最後 6 碼「' + last6 + '」以確認',
            baCfTxt: cf.txt || '', baCfReason: cf.reason || '', baCfNeedR: cf.a === 'block', baCfOptR: cf.a !== 'block' && cf.a !== 'restore',
            baCfForce: !!cf.needForce, baCfForceOn: !!cf.force, baCfErr: cf.err || '', baCfOff: !ok || !!cf.busy, baCfBusy: cf.busy ? '處理中…' : DO[cf.a][0],
          });
        }
      }
      return V;
    },

    /* ---------- 事件（模板用的 onBa*，每次 render 併進 vals） ---------- */
    baH: {
    onBaBot: e => { const v = e.currentTarget.dataset.v; this.setState({ bb: v, bg: '', bt: 'set', baCf: null, baQ: '', baF: 'all', baAll: false, baInv: '' }); },
    onBaOpen: e => {
      const g = e.currentTarget.dataset.g; if (!g) return;
      this._pendingPage = this.state.page; this._baPushed = 1;   // 推一筆歷史：手機按返回回到清單
      this.setState({ bg: g, bt: 'set', baCf: null, baInv: '', baMk: '', baMv: '' });
      try { window.scrollTo(0, 0); } catch (er) {}
    },
    onBaBack: () => { if (this._baPushed) { this._baPushed = 0; try { history.back(); return; } catch (er) {} } this.setState({ bg: '', baCf: null }); },
    onBaTab: e => this.setState({ bt: e.currentTarget.dataset.v, baCf: null }),
    onBaF: e => this.setState({ baF: e.currentTarget.dataset.v }),
    onBaAll: () => this.setState({ baAll: !this.state.baAll }),
    onBaRetry: () => this._baRe(),
    onBaLogMore: () => {
      const { s, bot } = this._baCtx(), g = s.bg || '', lk = g ? bot + ':' + g : 'all', cur = (s.baLog || {})[lk];
      const rows = (cur && cur.d && cur.d.log) || []; if (!rows.length || cur.busy) return;
      this.baFetch('baLog', lk, this._baLogPath(bot, g, rows[rows.length - 1].id), 1);   // 後端以紀錄 id 分頁（同一秒的多筆才不會漏）
    },
    onBaLogRe: () => { const { s, bot } = this._baCtx(), g = s.bg || ''; this.baFetch('baLog', g ? bot + ':' + g : 'all', this._baLogPath(bot, g)); },
    // 設定（sekai）
    onBaBool: e => { const { gid, G } = this._baCtx(), k = e.currentTarget.dataset.k; if (G && G.d) this.baSave(k, !(G.d.settings || {})[k], gid); },
    onBaSel: e => {
      const { gid, G } = this._baCtx(), k = e.currentTarget.dataset.k, v = e.target.value; if (!G || !G.d) return;
      const m = (G.d.meta || []).find(x => x.key === k) || {}, o = (m.options || []).map(opt).find(x => x.v === v);
      this.baSave(k, o && o.raw != null ? o.raw : v, gid);
    },
    onBaText: e => { const { k } = this._baCtx(); this.setState({ baDr: Object.assign({}, this.state.baDr, { [k + e.currentTarget.dataset.k]: e.target.value }) }); },
    onBaTextSave: e => {
      const { gid, G, k } = this._baCtx(), key = e.currentTarget.dataset.k, raw = (this.state.baDr || {})[k + key]; if (raw == null || !G || !G.d) return;
      const m = (G.d.meta || []).find(x => x.key === key) || {};
      let v = m.type === 'text' ? raw.trim() : raw;
      if (m.type === 'int') {
        v = Number(String(raw).trim());
        if (!/^-?\d+$/.test(String(raw).trim()) || (m.min != null && v < m.min) || (m.max != null && v > m.max)) { this._toast(m.min != null ? '請輸入 ' + m.min + '～' + m.max + ' 的整數' : '請輸入整數', 3000); return; }   // 整句一個句型，英日翻譯才對得上
      }
      this.baSave(key, v, gid);
    },
    onBaTextKey: e => { if (e.key === 'Enter') { e.preventDefault(); this.baH.onBaTextSave(e); } },
    onBaChip: e => {
      const { gid, G } = this._baCtx(), d = e.currentTarget.dataset; if (!G || !G.d) return;
      const cur = (G.d.settings || {})[d.k], arr = Array.isArray(cur) ? cur.map(String) : [];
      this.baSave(d.k, arr.includes(d.id) ? arr.filter(x => x !== d.id) : arr.concat([d.id]), gid);
    },
    onBaMapDel: e => {
      const { gid, G } = this._baCtx(), d = e.currentTarget.dataset; if (!G || !G.d) return;
      const o = Object.assign({}, (G.d.settings || {})[d.k]); delete o[d.mk]; this.baSave(d.k, o, gid);
    },
    onBaMapAdd: e => {
      const { gid, G } = this._baCtx(), k = e.currentTarget.dataset.k, a = String(this.state.baMk || '').trim().toLowerCase(), b = String(this.state.baMv || '').trim();
      if (!G || !G.d) return; if (!a || !b) { this._toast('請填關鍵字與反應', 2500); return; }
      this.setState({ baMk: '', baMv: '' });
      this.baSave(k, Object.assign({}, (G.d.settings || {})[k], { [a]: b }), gid);
    },
    // 機器人狀態（站長）
    onBaPSt: e => this._baPd({ status: e.currentTarget.dataset.v }),
    onBaPType: e => this._baPd({ type: e.target.value }),
    onBaPText: e => this._baPd({ text: String(e.target.value).slice(0, 128) }),
    onBaPApply: () => {
      const { bot } = this._baCtx(), P = ((this.state.baP || {})[bot] || {}).d || {}, d = this.state.baPd && this.state.baPd.b === bot ? this.state.baPd : null;
      const st = d ? d.status : P.status || 'online', a = d ? { type: d.type, text: d.text.trim() } : (P.activity || { type: '', text: '' });
      this.baPres({ status: st, activity: { type: a.type || '', text: a.type ? a.text || '' : '' } });
    },
    onBaPReset: () => this.baPres({ reset: true }),
    // 管理：確認面板
    onBaAct: e => { const a = e.currentTarget.dataset.a; this.setState({ baCf: { a, g: this.state.bg, txt: '', reason: '', force: false } }); this._baFocus(); },
    onBaCf: e => { const f = e.currentTarget.dataset.f, cf = this.state.baCf; if (!cf) return; this.setState({ baCf: Object.assign({}, cf, { [f]: f === 'force' ? !!e.target.checked : e.target.value, err: '' }) }); },
    onBaCfKey: e => { if (e.key === 'Escape') { e.preventDefault(); this.baH.onBaCfNo(); } },
    onBaCfNo: () => { const cf = this.state.baCf; this.setState({ baCf: null }); if (cf) this._baFocus(cf.a); },
    onBaCfGo: () => { const cf = this.state.baCf; if (!cf || cf.busy) return; this.baDo(cf.a, cf.g, nfc(cf.txt), nfc(cf.reason).slice(0, 200), !!cf.force); },
    },
  };
}
