/* ---------- 後台「系統健康」分頁：把 /admin/dash/health（worker/src/dashboard.js 的 health()）整理成看得懂的畫面 ----------
   做法同 js/admtele.js：匯出一個回傳成員物件的函式，App 切到這個分頁時 loadAdmHealth() 動態載入後 Object.assign 到實例上，
   方法裡的 this 就是 App。只有管理員會用到，所以不放在主程式（app.min.js）裡。
   模板在 templates/admin-page.html 的 dashIsHealth 那一段（sc-for 不能放進 <table>，一律用 div 格線）。

   ok 的規則跟 Worker 一致（改一邊要改另一邊）：D1 有綁、寄信佇列沒積壓（只在有設寄信服務 Gmail／Resend 時才算）、
   最近 24 小時沒有失敗的排程任務、沒有到期 30 分鐘還沒跑的任務、能檢查時沒有缺 migration。
   造成 ok:false 的項目用紅色排在最前面；其餘值得注意但不影響 ok 的用橘色。
   翻譯：整句用 F('…{0}…', n) 組，句子裡只放數字（js/i18n.js 會把數字換成 {n} 再查詞典）；名稱、錯誤訊息另放一格、不翻。 */
const F = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[i]);
const BAD = 'var(--bad)', WARN = 'var(--warn)', OK = 'var(--ok)', MUTED = 'var(--text-3)';

const TABLES = { users: '使用者', prefs: '偏好設定', watches: '訂閱', events: '通知事件', admin_log: 'AI 與管理紀錄', tasks: '排程任務', tool_log: 'AI 工具稽核' };
// 每支 migration 影響哪些功能（缺少時畫面要說得出「會壞什麼」）
const MIG = {
  '002_approval.sql': '帳號狀態', '003_tasks.sql': '排程任務、AI 工具稽核', '004_chats.sql': '站內 AI 助手的對話紀錄',
  '006_read.sql': '通知已讀', '007_apply_review.sql': '玩家 ID 綁定、排程租約', '008_ai_credits.sql': 'AI 點數與訂單',
  '009_threads.sql': '問答討論區', '010_posts_via_ai.sql': '問答討論區（AI 代答標記）', '011_posts_reply_to.sql': '問答討論區（引用回覆）',
  '012_admin_log_usage.sql': 'AI 用量與費用統計', '013_ai_ops.sql': 'AI 營運操作', '014_apply_ip.sql': '申請頻率限制',
  '015_push.sql': '瀏覽器推播', '016_car_accounts.sql': '車隊帳號密碼登入', '017_session_ver.sql': '改密碼後登出其他裝置',
  '018_haruki_grants.sql': 'Haruki 授權', '019_telemetry.sql': '流量統計與資料管線狀態', '020_contrib.sql': '玩家榜線回報',
};
// [顯示名稱, 對應的設定名稱（只顯示名稱，絕不顯示值）, 沒設時影響什麼]
const CAPS = {
  db: ['D1 資料庫', 'DB（D1 綁定）', '帳號、通知、後台全部無法使用'],
  session: ['登入工作階段', 'SESSION_SECRET', '沒有人能登入；後台存的金鑰也無法加密保存'],
  tracker: ['逐局追蹤器', 'TRACKER（Durable Object）', '排名逐局追蹤與看門狗停擺'],
  ai: ['AI 金鑰（Claude）', 'ANTHROPIC_API_KEY', '站內 AI 助手、管理員提問都無法使用'],
  gemini: ['AI 金鑰（Gemini）', 'GEMINI_API_KEY', '練歌房歌詞翻譯與 AI 歌詞辨識停用'],
  mail: ['寄信（Gmail 或 Resend）', 'GMAIL_*／RESEND_API_KEY', '通知只在站內顯示、不寄信（站內照常）'],
  gmail: ['Gmail API 寄信', 'GMAIL_CLIENT_ID／GMAIL_CLIENT_SECRET／GMAIL_REFRESH_TOKEN／GMAIL_SENDER', '寄信改用 Resend；兩個都沒有就不寄（站內照常）'],
  push: ['瀏覽器推播', 'VAPID_PUBLIC／VAPID_PRIVATE', '不會有瀏覽器推播通知'],
  google_login: ['Google 登入', 'GOOGLE_CLIENT_ID／GOOGLE_CLIENT_SECRET', '不能用 Google 帳號登入'],
  discord: ['Discord 登入', 'DISCORD_CLIENT_ID／DISCORD_CLIENT_SECRET', '不能用 Discord 登入或綁定（車隊房間偵測要用）'],
  admin_bootstrap: ['預設管理員', 'ADMIN_EMAIL', '新環境沒有人能自動成為第一位管理員（已有管理員就不影響）'],
  youtube: ['YouTube 搜尋', 'YOUTUBE_API_KEY', '練歌房不會自動找完整版伴奏'],
  github: ['GitHub 讀取權杖', 'GITHUB_TOKEN', '資料管線檢查用共用額度，偶爾查不到（不會誤報）'],
  support_bot: ['客服排程', 'SUPPORT_BOT_TOKEN', '每日客服排程讀不到留言（整個關閉）'],
  error_weekly: ['錯誤週報', 'ERROR_WEEKLY_TOKEN', '每週一的錯誤週報 workflow 讀不到資料、不會開 Issue'],
};
const ACT = { notify: '提醒通知', review_apply: '申請審核（已停用）' };

export function admHealthMembers() {
  return {
    /* 「即時對話」卡片（worker/src/live.js 的 /admin/live、/admin/diag/live）：開關、三個上限、測試連線。第一次畫這個分頁時才讀 */
    async lvLoad() { this._lvLoad = true; try { this.setState({ lvA: await this.api('/admin/live', { timeout: 20000 }), lvIn: {}, lvBad: false }); } catch (e) { this.setState({ lvBad: true }); } },
    async lvSave(body) {
      if (this.state.lvBusy) return; this.setState({ lvBusy: true, lvMsg: '', lvErr: '' });
      try { const a = await this.api('/admin/live', { method: 'POST', body, timeout: 20000 }); this.setState({ lvA: a, lvIn: {}, lvMsg: '已儲存，約 15 秒內生效。' }); }
      catch (e) { this.setState({ lvMsg: '儲存失敗', lvErr: (e && e.data && e.data.message) || (e && e.message) || '' }); }
      this.setState({ lvBusy: false });
    },
    liveVals() {
      const a = this.state.lvA, bad = !!this.state.lvBad, I = this.state.lvIn || {}, busy = !!this.state.lvBusy;
      if (!a && !this._lvLoad) { this._lvLoad = true; setTimeout(() => this.lvLoad(), 0); }
      const F3 = [['day_min', '每人每天（分鐘）', 1, 60], ['one_min', '單次最長（分鐘）', 1, 14], ['month_usd', '全站每月（美元）', 0, 200]];
      return {
        lvHas: !!a, lvNone: !a && bad, lvWait: !a && !bad, lvBusy: busy, lvOn: a && a.on ? 'true' : 'false', lvKnob: a && a.on ? 'translateX(20px)' : 'none', lvBg: a && a.on ? 'var(--accent-solid)' : 'var(--border-strong,var(--text-3))', lvState: a && a.on ? '開啟中' : '已關閉',
        lvHard: !!(a && a.hard_off), lvNoKey: !!(a && a.key === false), lvUsed: a ? '$' + (+a.used_usd || 0).toFixed(2) + ' / $' + a.month_usd : '', lvMonth: a ? String(a.month || '') : '', lvModel: a ? String(a.model || '') : '',
        lvRows: a ? F3.map(([k, label, min, max]) => ({ k, label, min, max, val: I[k] === undefined ? String(a[k]) : I[k] })) : [], lvMsg: this.state.lvMsg || '', lvErr: this.state.lvErr || '',
        onLvLoad: () => { this.setState({ lvBad: false }); this.lvLoad(); }, onLvField: e => { const t = e.target, k = t.dataset.k, v = t.value; this.setState(s => ({ lvIn: Object.assign({}, s.lvIn, { [k]: v }) })); },
        onLvOn: () => { if (a) this.lvSave({ on: !a.on }); },
        onLvSave: () => { const o = {}; F3.forEach(([k]) => { if (I[k] !== undefined && String(I[k]).trim() !== '' && +I[k] !== a[k]) o[k] = +I[k]; }); if (Object.keys(o).length) this.lvSave(o); else this.setState({ lvMsg: '數值沒有變動。', lvErr: '' }); },
        onLvTest: async () => {
          if (this.state.lvBusy) return; this.setState({ lvBusy: true, lvMsg: '測試中，最久約 30 秒…', lvErr: '' });
          try { const r = await this.api('/admin/diag/live', { method: 'POST', body: {}, timeout: 45000 }); this.setState(r && r.ok ? { lvMsg: '連線正常', lvErr: r.model + '　' + r.ms + ' ms' } : { lvMsg: '連線失敗', lvErr: (r && r.error) || '' }); }
          catch (e) { this.setState({ lvMsg: '連線失敗', lvErr: (e && e.data && (e.data.message || e.data.error)) || (e && e.message) || '' }); }
          this.setState({ lvBusy: false });
        },
      };
    },
    healthVals(R) {
      const busy = this.state.dashBusy;
      // Worker 回的是 {health:{...}}；舊版前端直接攤平才會出現 [object Object]。兩種都收
      const h = R && R.health && typeof R.health === 'object' ? R.health : R;
      if (!h || typeof h.ok !== 'boolean') return { hLoad: !!busy, hNone: !busy, hHas: false };
      const num = v => (v == null ? '—' : this.n(v));
      const ago = s => (s ? this.ago(s * 1000) : '—');
      const tpe = s => { if (!s) return ''; const d = new Date(s * 1000 + 8 * 3600e3), p = v => String(v).padStart(2, '0'); return d.getUTCFullYear() + '/' + p(d.getUTCMonth() + 1) + '/' + p(d.getUTCDate()) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); };
      const T = h.tables || {}, M = h.migrations || {}, E = h.events || {}, K = h.tasks || {}, C = h.capabilities || {};
      const items = Array.isArray(K.items) ? K.items : [];
      const hrs = Math.round((K.fail_window_s || 86400) / 3600), stallMin = Math.round((K.stall_threshold_s || 1800) / 60);
      const missing = Array.isArray(M.missing) ? M.missing : (M.tasks_tables === false ? ['003_tasks.sql'] : []);

      /* ---- 問題清單：red＝造成 ok:false，amber＝值得注意 ---- */
      const issues = [];
      const add = (red, title, what, fix, extra) => issues.push(Object.assign({ red, title, what, fix, detail: '', code: '', hasCode: false, hasDetail: false,
        color: red ? BAD : WARN, tag: red ? '造成異常' : '注意', bg: red ? 'color-mix(in oklab,var(--bad) 7%,var(--card))' : 'color-mix(in oklab,var(--warn) 7%,var(--card))' }, extra || {}));
      if (C.db === false) add(true, '沒有綁定 D1 資料庫', '帳號、通知、排程全部依賴 D1，現在都無法運作。', '在 worker/wrangler.toml 的 [[d1_databases]] 綁定 DB 後重新部署 Worker。');
      if (missing.length) {
        const code = missing.map(f => 'npx wrangler d1 execute pjsk-users --remote --file=sql/' + f).join('\n');
        add(true, '資料庫缺少 migration', F('資料庫少了 {0} 支 migration，相關功能會出錯（下方「Migration」列出影響範圍）。', missing.length),
          '在 worker/ 目錄依序執行下面的指令；本機沒登入 wrangler 的話，到 GitHub Actions 手動跑 d1-migrate，file 填該支檔案的路徑。', { code, hasCode: true });
      }
      // 等很久時改用小時（整句分兩種寫法，翻譯詞典才對得上）
      const age = E.oldest_unmailed_age_s || 0, longWait = age >= 7200, waitN = longWait ? Math.round(age / 3600) : Math.round(age / 60);
      if (E.backlog) add(true, '通知信寄送卡住', F(longWait ? '最舊一封未寄出的通知已經等了 {0} 小時（門檻 {1} 分鐘），目前共 {2} 封未寄出。' : '最舊一封未寄出的通知已經等了 {0} 分鐘（門檻 {1} 分鐘），目前共 {2} 封未寄出。', waitN, Math.round((E.backlog_threshold_s || 600) / 60), E.unmailed || 0),
        '看下方「通知與寄信」的最近錯誤（Gmail 的 refresh token 失效、額度用完，或 Resend 的寄件網域沒驗證）；Cloudflare 的 Worker 日誌搜尋 flushMail 看錯誤。暫時不想寄信可以刪掉寄信金鑰，通知會只留在站內，這一項就不再算異常。');
      if (K.failed_recent > 0) {
        const f = items.find(x => x.status === 'failed');
        add(true, '排程任務最近失敗', F('最近 {0} 小時內有 {1} 筆排程任務失敗。失敗的一次性任務不會自動重跑。', hrs, K.failed_recent),
          '看下方「排程任務」每一筆的錯誤訊息。失敗超過 24 小時就不再算進異常，但會留在清單裡。',
          f ? { detail: (f.title || ACT[f.action] || f.action) + '　' + (f.error || ''), hasDetail: true, since: ago(f.updated_at) } : {});
      }
      if (K.stalled > 0) add(true, '排程沒有在跑', F('有 {0} 筆任務到期超過 {1} 分鐘還沒執行，每分鐘一次的 cron 可能停了。', K.stalled, stallMin),
        '到 Cloudflare 後台 Workers → Triggers 確認 Cron（* * * * *）還在、最近一次執行有沒有錯誤；worker/wrangler.toml 的 [triggers] 要有 crons。重新部署 Worker 通常就會恢復。');

      if (M.checked === false) add(false, '無法檢查 migration', 'Worker 讀不到資料表結構（sqlite_master），所以這次沒有比對 migration；不影響整體狀態。', '可在 worker/ 目錄用 wrangler d1 execute 查 sqlite_master 手動確認。');
      if (E.mail_failed > 0) add(false, '有通知寄送失敗', F('累計 {0} 封通知寄不出去（已放棄重寄）。', E.mail_failed), '常見原因是收件地址被退回；原因寫在 events 表的 mail_error 欄。沒開 Email 或類別關掉而沒寄的不算在這裡。');
      const ML = h.mail || null;
      if (ML && ML.last_err && (!ML.last_ok_at || ML.last_err_at > ML.last_ok_at)) add(false, '最近一次寄信失敗', ML.backoff_until ? '寄信暫停中，時間到會自動再試；通知照樣留在站內。' : '下一封通知會照常再試。',
        '看錯誤訊息：invalid_grant 是 Gmail 的 refresh token 失效（OAuth 同意畫面要設成正式版，重做 worker/SETUP.md 的第 3 步）；dailyLimitExceeded／rateLimitExceeded 是額度用完，會自動退避。',
        { detail: ML.last_err, hasDetail: true, since: ago(ML.last_err_at) });
      if (C.session === false) add(false, '沒有設定 SESSION_SECRET', '沒有人能登入，後台存的金鑰也無法加密保存。', '用 wrangler secret put SESSION_SECRET 設一組夠長的亂數後重新部署。');
      if (C.ai === false) add(false, '沒有設定 AI 金鑰', '站內 AI 助手、管理員提問都無法使用。', '用 wrangler secret put ANTHROPIC_API_KEY 設定。');
      if (C.tracker === false) add(false, '沒有綁定逐局追蹤器', '排名逐局追蹤與看門狗不會運作。', '確認 worker/wrangler.toml 的 durable_objects 綁定 TRACKER 後重新部署。');
      if (C.google_login === false && C.discord === false) add(false, '沒有任何第三方登入', 'Google 與 Discord 登入都沒設定，新使用者只能用其他方式登入。', '設定 GOOGLE_CLIENT_ID／GOOGLE_CLIENT_SECRET 或 DISCORD_CLIENT_ID／DISCORD_CLIENT_SECRET。');
      issues.sort((a, b) => b.red - a.red);
      const red = issues.filter(x => x.red).length, amber = issues.length - red;

      /* ---- 各區塊 ---- */
      const tables = Object.keys(T).map(k => ({ name: k, label: TABLES[k] || '', v: num(T[k]), color: T[k] == null ? BAD : 'var(--ink)', none: T[k] == null }));
      const migs = (Array.isArray(M.items) ? M.items : []).map(m => ({
        file: m.file, feat: MIG[m.file] || '', marker: m.marker || '',
        st: m.applied ? '已套用' : m.auto ? '尚未建立（Worker 用到時會自動補）' : '缺少',
        color: m.applied ? OK : m.auto ? MUTED : BAD, ic: m.applied ? '✓' : m.auto ? '·' : '✕',
      })).sort((a, b) => (a.color === BAD ? 0 : 1) - (b.color === BAD ? 0 : 1));
      const migApplied = (M.items || []).filter(m => m.applied).length;

      const ev = [
        { k: '未寄出', v: num(E.unmailed), sub: E.mail_queue ? (E.unmailed ? F(longWait ? '最舊一封等了 {0} 小時' : '最舊一封等了 {0} 分鐘', waitN) : '佇列是空的') : '沒設寄信，只在站內顯示', color: E.backlog ? BAD : 'var(--ink)' },
        { k: '寄送失敗（累計）', v: num(E.mail_failed), sub: '', color: E.mail_failed ? WARN : 'var(--ink)' },
        { k: '最新一筆', v: ago(E.newest_at), sub: tpe(E.newest_at), color: 'var(--ink)' },
        { k: '最早一筆', v: ago(E.oldest_at), sub: tpe(E.oldest_at), color: 'var(--ink)' },
      ];
      const tk = [
        { k: '待執行', v: num(K.pending), sub: K.overdue ? F('已到期 {0} 筆', K.overdue) : '', color: 'var(--ink)' },
        { k: '執行中', v: num(K.running), sub: '', color: 'var(--ink)' },
        { k: '卡住未執行', v: num(K.stalled), sub: F('到期超過 {0} 分鐘', stallMin), color: K.stalled ? BAD : 'var(--ink)' },
        { k: '失敗', v: num(K.failed_recent), sub: F('最近 {0} 小時；累計 {1} 筆', hrs, K.failed || 0), color: K.failed_recent ? BAD : K.failed ? WARN : 'var(--ink)' },
        { k: '上次執行', v: K.last_run_at ? ago(K.last_run_at) : '—', sub: tpe(K.last_run_at), color: 'var(--ink)' },
      ];
      const now = Date.now() / 1000, win = K.fail_window_s || 86400;
      const STL = { failed: '失敗', running: '執行中', pending: '逾時未執行', done: '完成', cancelled: '已取消' };
      const tasks = items.map(x => {
        const recent = x.status === 'failed' && x.updated_at && now - x.updated_at < win;
        const color = x.status === 'failed' ? (recent ? BAD : WARN) : x.status === 'pending' ? BAD : MUTED;
        return {
          name: x.title || ACT[x.action] || x.action || '', act: x.action || '', st: STL[x.status] || x.status || '', color,
          last: x.last_run_at ? ago(x.last_run_at) : '還沒跑過', lastAt: tpe(x.last_run_at),
          due: x.status === 'pending' && x.run_at ? ago(x.run_at) : '', hasDue: x.status === 'pending' && !!x.run_at,
          tries: x.attempts || 0, err: x.error || '', hasErr: !!x.error, rep: !!x.repeat_s,
        };
      });
      const caps = Object.keys(CAPS).concat(Object.keys(C).filter(k => !CAPS[k])).filter(k => k in C).map(k => {
        const d = CAPS[k] || [k, k, ''], on = !!C[k];
        return { name: d[0], key: d[1], on: on ? '有' : '無', color: on ? OK : WARN, ic: on ? '✓' : '—', use: d[2], showUse: !on && !!d[2] };
      });
      const capOn = caps.filter(c => c.on === '有').length;

      /* ---- 寄信狀態（worker/src/mail.js 的 mailStatus）與「寄測試信給我」 ---- */
      const TR = { gmail: 'Gmail API', resend: 'Resend', none: '未設定' };
      const mail = ML ? [
        { k: '寄信方式', v: TR[ML.transport] || ML.transport, sub: ML.sender || (ML.transport === 'none' ? '通知只在站內顯示' : ''), color: ML.transport === 'none' ? WARN : 'var(--ink)' },
        { k: '今日寄出', v: num(ML.sent_today) + (ML.daily_cap ? ' / ' + num(ML.daily_cap) : ''), sub: '台灣時間 00:00 重置', color: ML.daily_cap && ML.sent_today >= ML.daily_cap ? BAD : 'var(--ink)' },
        { k: '開啟 Email 的人', v: num(ML.users_on), sub: '信箱已驗證', color: 'var(--ink)' },
        { k: '最近寄出', v: ML.last_ok_at ? ago(ML.last_ok_at) : '—', sub: tpe(ML.last_ok_at), color: 'var(--ink)' },
      ] : [];
      const tbusy = !!this.state.mailTestBusy;

      return {
        hLoad: false, hNone: false, hHas: true,
        hMail: !!ML, hMailRows: mail,
        hMailErr: !!(ML && ML.last_err), hMailErrTxt: (ML && ML.last_err) || '', hMailErrAgo: ML ? ago(ML.last_err_at) : '',
        hMailPause: !!(ML && ML.backoff_until), hMailPauseTxt: ML && ML.backoff_until ? F('寄信暫停中，約 {0} 分鐘後自動再試。', Math.max(1, Math.round((ML.backoff_until - Date.now() / 1000) / 60))) : '',
        hMailMissing: !!(ML && ML.gmail_missing && ML.gmail_missing.length), hMailMissTxt: ML && ML.gmail_missing ? ML.gmail_missing.join('、') : '',
        hMailTestTxt: tbusy ? '寄送中…' : '寄測試信給我',
        hMailBusy: tbusy || !(ML && ML.transport !== 'none'), hMailMsg: this.state.mailTestMsg || '',
        onMailTest: async () => {
          if (this.state.mailTestBusy) return;
          this.setState({ mailTestBusy: true, mailTestMsg: '' });
          try {
            const r = await this.api('/admin/mail/test', { method: 'POST', body: {} });
            this.setState({ mailTestMsg: r && r.ok ? '已寄出測試信，請到信箱查看（也看看垃圾信匣）。' : '寄送失敗' });
          } catch (e) {
            this.setState({ mailTestMsg: ((e && e.data && e.data.message) || (e && e.message) || '寄送失敗') });
          } finally { this.setState({ mailTestBusy: false }); this.loadDash('health'); }
        },
        hOk: !!h.ok, hBad: !h.ok,
        hHead: h.ok ? '系統正常' : '有問題',
        hHeadSub: h.ok ? (amber ? F('所有影響狀態的檢查都通過；另有 {0} 項值得注意（橘色）。', amber) : '所有檢查都通過。')
          : F('有 {0} 項造成異常（紅色），請依建議處理；另有 {1} 項值得注意。', red || 1, amber),
        hColor: h.ok ? OK : BAD, hIc: h.ok ? '✓' : '!',
        hHeadBg: h.ok ? 'color-mix(in oklab,var(--ok) 8%,var(--card))' : 'color-mix(in oklab,var(--bad) 8%,var(--card))',
        hAgo: ago(h.generated_at), hAt: tpe(h.generated_at),
        hIssues: issues, hHasIssues: issues.length > 0,
        // ok:false 但前端認不出原因（Worker 加了新規則、前端還沒跟上）：至少要說清楚，而不是一片綠
        hUnknown: !h.ok && !red,
        hTables: tables, hMigs: migs, hMigChecked: M.checked !== false && migs.length > 0,
        hMigSum: F('{0} / {1} 支已套用', migApplied, migs.length), hMigOld: M.checked == null && !migs.length,
        hMigOldOk: M.tasks_tables !== false,
        hEvents: ev, hEvNote: !E.mail_queue && E.unmailed > 0,
        hTaskStats: tk, hTasks: tasks, hTasksNone: !tasks.length,
        hCaps: caps, hCapSum: F('{0} / {1} 項已設定', capOn, caps.length),
      };
    },
  };
}
