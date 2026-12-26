/* ---------- 頁面模組：後台（page=admin）與 AI 助手頁（page=assistant） ----------
   從 js/app.js 搬出來（做法見 app.js 的 PM／loadPm）：後台儀表板（各分頁的卡片、折線圖 dashChart、帳號審核、秘密設定、
   排程與問卷統計）以及 AI 助手對話畫面（兩頁共用同一段整理，所以放在同一個模組），和兩個模板的處理函式。
   流量與錯誤（js/admtele.js）、系統健康（js/admhealth.js）照舊是切到那個分頁才載；資料載入（loadAdmin／loadDash）仍在 app.js。
   載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。 */
export function pgAdminMembers() {
  return {
    /* 儀表板用的多系列折線圖。既有的 mkChart 是單系列、且為「榜線」這種
       大數值設計(Y 軸不從 0 起);儀表板要比較「幾個人／幾次」這種小數值,
       從 0 起才不會把 1 和 2 的差距畫成天壤之別。 */
    dashChart(days, series, colors) {
      const keys = Object.keys(series || {});
      if (!keys.length || !days || days.length < 2) return null;
      const W = 640, H = 170, PL = 30, PR = 10, PT = 12, PB = 24;
      let hi = 0;
      keys.forEach(k => (series[k] || []).forEach(v => { if (+v > hi) hi = +v; }));
      hi = Math.max(1, hi);
      const nice = Math.pow(10, Math.floor(Math.log10(hi)));
      const top = Math.ceil(hi / nice) * nice;                    // 讓 Y 軸頂端是整數刻度
      const X = i => PL + (i / (days.length - 1)) * (W - PL - PR);
      const Y = v => PT + (1 - (+v || 0) / top) * (H - PT - PB);
      const paths = keys.map((k, ki) => ({
        key: k, color: (colors && colors[k]) || ['#4ad1e8', '#ff9db4', '#b8e561', '#ffd94d'][ki % 4],
        d: (series[k] || []).map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join(' '),
        last: (series[k] || [])[(series[k] || []).length - 1] || 0,
        total: (series[k] || []).reduce((a, b) => a + (+b || 0), 0),
      }));
      const ticks = [0, 0.5, 1].map(f => ({ v: Math.round(top * (1 - f)), y: (PT + f * (H - PT - PB)).toFixed(1) }));
      const xlab = [0, days.length >> 1, days.length - 1].map(i => ({ x: X(i).toFixed(1), l: days[i] }));
      return { W, H, paths, ticks, xlab, top, gx1: PL, gx2: W - PR };
    },
    pgAdminVals(s, _L) {
      const { chip } = _L;
      return {
        ...(() => {
          const D = s.dashData || {}, tab = s.dashTab || 'overview';
          const ov = D.overview || {};
          const num = v => (typeof v === 'number' ? this.n(v) : '—');
          const card = (k, v, sub) => ({ k, v: num(v), sub: sub || '' });
          const cards = tab !== 'overview' ? [] : [
            card('使用者', ov.users && ov.users.total, (ov.users ? ('今日 +' + (ov.users.today || 0)) : '')),
            card('待審核', ov.users && ov.users.pending, '需要處理'),
            card('已核准', ov.users && ov.users.approved, ''),
            card('綁 Discord', ov.users && ov.users.discord_linked, ''),
            card('訂閱', ov.watches && ov.watches.total, (ov.watches ? ('啟用 ' + (ov.watches.enabled || 0)) : '')),
            card('通知事件', ov.events && ov.events.total, (ov.events ? ('今日 ' + (ov.events.today || 0)) : '')),
            card('未寄出', ov.events && ov.events.unmailed, (ov.events && ov.events.failed ? ('失敗 ' + ov.events.failed) : '')),
            card('AI 今日', ov.ai && ov.ai.today, (ov.ai ? ('七日 ' + (ov.ai.last_7d || 0)) : '')),
            card('AI token', ov.ai && (ov.ai.tokens_in_today + ov.ai.tokens_out_today), '今日進出合計'),
            card('排程待跑', ov.tasks && ov.tasks.pending, (ov.tasks && ov.tasks.failed ? ('失敗 ' + ov.tasks.failed) : '')),
          ];
          // 趨勢圖
          const se = D.series || null;
          const ch = se && se.days ? this.dashChart(se.days, se.series || {}, { users: '#4ad1e8', ai: '#c39df2', events: '#ff9db4' }) : null;
          const LBL = { users: '新使用者', ai: 'AI 呼叫', events: '通知事件' };
          return {
            dashTabs: [['overview', '總覽'], ['reports', '使用者回報'], ['rating', '滿意度'], ['ann', '站內公告'], ['tele', '流量與錯誤'], ['users', '使用者'], ['watches', '訂閱'], ['ai', 'AI 稽核'], ['health', '系統健康']]
              .map(([v, n2]) => { const on = tab === v, st = chip(on, 'var(--cta)'); return Object.assign({}, st, { v, n: n2, on: on ? 'true' : 'false' }); }),
            dashIsOverview: tab === 'overview', dashIsUsers: tab === 'users', dashIsWatches: tab === 'watches',
            dashIsAi: tab === 'ai', dashIsHealth: tab === 'health', dashIsTele: tab === 'tele', dashIsReports: tab === 'reports',   // 使用者回報：內容由 js/report.js 畫進 #rp-adm
            dashIsRating: tab === 'rating',   // 網站滿意度：內容由 js/admrate.js（js/rate.js 載的）畫進 #rt-adm
            dashIsAnn: tab === 'ann',   // 站內公告：內容由 js/admann.js（js/siteann.js 載的）畫進 #ann-adm
            ...(tab === 'tele' ? (this.teleVals ? this.teleVals(D.tele, D.errw) : { teleNone: true, errwLoad: true }) : {}),
            ...(tab === 'health' && this.healthVals ? this.healthVals(D.health) : { hLoad: true }),   // 系統健康：js/admhealth.js 載好之前只顯示載入中
            dashCards: cards,
            dashBusy: !!s.dashBusy, dashErr: s.dashErr || '',
            dashChartOk: !!ch,
            dashChartW: ch ? ch.W : 640, dashChartH: ch ? ch.H : 170,
            dashPaths: ch ? ch.paths.map(p2 => ({ d: p2.d, color: p2.color, label: (LBL[p2.key] || p2.key) + ' 共 ' + this.n(p2.total) })) : [],
            dashTicks: ch ? ch.ticks.map(t2 => ({ y: t2.y, v: this.n(t2.v), x1: ch.gx1, x2: ch.gx2 })) : [],
            dashXlab: ch ? ch.xlab : [],
            dashAiTop: (ov.ai && ov.ai.top || []).map(r => ({ name: r.name, calls: this.n(r.calls),
              tok: this.n((r.tokens_in || 0) + (r.tokens_out || 0)) })),
            dashNoTop: !(ov.ai && ov.ai.top && ov.ai.top.length),
            // 各分頁沒資料時要有空狀態（以前一片空白，看不出是載入中還是沒資料）
            dashUsersNone: !s.dashBusy && !((D.users && D.users.users) || []).length,
            dashWatchesNone: !s.dashBusy && !((D.watches && D.watches.watches) || []).length,
            dashAiNone: !s.dashBusy && !((D.ai && (D.ai.log || D.ai.items || D.ai.rows)) || []).length,
            dashUserRows: ((D.users && D.users.users) || []).map(u => ({
              name: u.name || '(未命名)', email: u.email || '', status: u.status,
              statusFg: u.status === 'approved' ? 'var(--ok)' : u.status === 'pending' ? 'var(--warn)' : 'var(--bad)',
              admin: u.is_admin ? '管理員' : '', when: u.created_at ? this.ago(u.created_at * 1000) : '',
            })),
            dashWatchRows: ((D.watches && D.watches.watches) || []).map(w => ({
              who: w.user_name || w.name || '', kind: w.kind, name: w.name || '',
              on: w.enabled ? '啟用' : '停用', onFg: w.enabled ? '#3ea76a' : 'var(--text-3)',
              fired: w.last_fired ? this.ago(w.last_fired * 1000) : '未觸發',
            })),
            dashAiRows: ((D.ai && (D.ai.log || D.ai.items || D.ai.rows)) || []).map(r => ({
              who: r.user_name || r.name || '', when: r.created_at ? this.ago(r.created_at * 1000) : '',
              what: String(r.prompt || r.tool || '').slice(0, 90),
              tool: r.tool || '', tokens: r.tokens_in != null ? this.n((r.tokens_in || 0) + (r.tokens_out || 0)) : '',
            })),
          };
        })(),
        ...(() => {
          const me = s.me, isAdm = !!(me && me.is_admin);
          const st = s.admStats || {};
          const pend = s.admUsers || [];
          const TOOL_LABEL = {
            set_my_uid: '設定 uid', get_my_status: '查我的狀態', get_current_event: '查當期活動',
            get_upcoming_events: '查未來活動', get_borders: '查榜線', get_gacha_schedule: '查卡池排程',
            get_history_borders: '查歷史榜線', search_tutorial: '查教學大全', get_my_cards: '查我的卡片',
            schedule_task: '建立排程',
          };
          /* 把對話轉成泡泡。工具往返不直接倒給使用者看,只顯示「查了什麼」——
             原始 JSON 又長又雜,看了只會干擾。 */
          const bubbles = [];
          (s.aiMsgs || []).forEach(m => {
            if (m.role === 'user') {
              if (typeof m.content === 'string') {
                bubbles.push({ text: m.content, html: null, wrap: 'pre-wrap', align: 'flex-end', bg: 'var(--cta)', fg: '#fff', bd: 'transparent' });
              }
              return;   // tool_result 不顯示
            }
            const arr = Array.isArray(m.content) ? m.content : [];
            arr.forEach(c => {
              if (c.type === 'text' && c.text && c.text.trim()) {
                // 助手回覆是 Markdown,交給 mdLite 轉成元素;使用者訊息維持純文字
                bubbles.push({ text: '', html: React.createElement('div', {
                    dangerouslySetInnerHTML: { __html: this.mdLite(c.text.trim()) } }),
                  wrap: 'normal', align: 'flex-start', bg: 'var(--card-2)', fg: 'var(--text)', bd: 'var(--border)' });
              } else if (c.type === 'tool_use') {
                bubbles.push({ text: '· ' + (TOOL_LABEL[c.name] || c.name), html: null, wrap: 'pre-wrap',
                               align: 'flex-start', bg: 'transparent', fg: 'var(--text-3)', bd: 'var(--border)' });
              }
            });
            /* 雙路模式的第二家答案。只顯示文字結論 —— 工具只在主路跑,
               副路的 tool_use 沒有被執行過,秀出來只會讓人以為它做了什麼。 */
            if (m._alt) {
              const a = m._alt;
              bubbles.push({ text: '', wrap: 'normal', align: 'flex-start',
                bg: 'transparent', fg: 'var(--text-3)', bd: 'var(--border)',
                html: React.createElement('div', null,
                  React.createElement('div', { style: { fontSize: '11px', fontWeight: 800, color: 'var(--text-3)',
                    letterSpacing: '.3px', marginBottom: '4px' } }, '雙路對照 · ' + (a.provider || '')),
                  a.err
                    ? React.createElement('div', { style: { fontSize: '12px', color: 'var(--text-3)' } }, '這一路失敗：' + a.err)
                    : React.createElement('div', { dangerouslySetInnerHTML: { __html: this.mdLite(a.text) } })) });
            }
          });
          return {
            admDenied: me !== undefined && !isAdm,
            admNeedLogin: me === null, admNotAdm: !!me && !isAdm,   // 已登入但不是管理員，不要再叫他登入
            admOk: isAdm,
            /* siteStats 回的是巢狀結構(users/watches/events/ai 各一包),
               所以要挑出來攤平成卡片,不能只撿「值是數字」的頂層鍵 —— 那樣會全被濾掉。 */
            admStatCards: (() => {
              const u = st.users || {}, w = st.watches || {}, e = st.events || {}, ai = st.ai || st.admin_log || {};
              const cards = [
                ['使用者', u.total], ['待審核', u.pending], ['已核准', u.approved],
                ['綁 Discord', u.discord_linked], ['訂閱數', w.total], ['啟用中', w.enabled],
                ['通知事件', e.total], ['未寄出', e.unmailed], ['寄信失敗', e.mail_failed],
                ['AI 次數', ai.total], ['AI 近七日', ai.last_7d],
              ];
              return cards.filter(c => typeof c[1] === 'number').map(c => ({ k: c[0], v: this.n(c[1]) }));
            })(),
            admStatErr: st && st.error ? ('統計載入失敗：' + st.error) : (s.admStats && typeof s.admStats === 'object' && !Object.keys(s.admStats).length ? '統計回傳是空的（/admin/stats）' : ''),
            ...(() => {
              /* 全站 AI 用量與費用。每人一列是 30 天內的,每日長條是 14 天。 */
              const A = s.admUsage;
              const tok = n => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n || 0);
              const usd = x => 'US$ ' + (+x || 0).toFixed(+x >= 100 ? 0 : 2);
              const sumTok = w => (w.tokens_in || 0) + (w.tokens_out || 0) + (w.cache_read || 0) + (w.cache_write || 0);
              const W = [['今日', 'today'], ['7 天', 'd7'], ['30 天', 'd30'], ['累計', 'all']];
              const daily = (A && A.daily) || [];
              const maxCost = Math.max(0.0001, ...daily.map(d => d.cost_usd || 0));
              return {
                auShow: !!A,
                auTotals: A ? W.map(([k, key]) => { const w = (A.totals || {})[key] || {};
                  return { k, calls: this.n(w.calls || 0), tok: tok(sumTok(w)), cost: usd(w.cost_usd || 0) }; }) : [],
                auHasDays: daily.length > 0,   // 沒有每日資料時整塊不畫，不留一片空白
                auDays: daily.map(d => ({ d: String(d.d || '').slice(5), calls: this.n(d.calls || 0), cost: usd(d.cost_usd || 0),
                  w: Math.max(3, Math.round((d.cost_usd || 0) / maxCost * 100)) + '%' })),
                auUsers: ((A && A.users) || []).map(u => ({
                  name: u.name || u.email || String(u.user_id || '').slice(0, 8), tag: u.is_admin ? '管理員・不限' : '',
                  calls: this.n(u.calls || 0), tok: tok(sumTok(u)), cost: usd(u.cost_usd || 0),
                  ops: '今日 ' + this.n(u.ops_today || 0) + '・30 天 ' + this.n(u.ops_30d || 0) + ' 次操作',
                  when: u.last_at ? new Date(u.last_at * 1000).toLocaleDateString() : '' })),
                auNoUsers: !!A && !((A.users || []).length),
                auCaps: A && A.caps ? ('每人每日 ' + (A.caps.ops_user || 20) + ' 次操作' + (A.caps.ops_auto ? ('・試用 ' + A.caps.ops_auto + ' 次') : '') + '・站台 ' + A.caps.site + ' 次請求／日・管理員不限') : '',
                auModel: A ? (A.model || '') : '',
              };
            })(),
            admPendingN: pend.length,
            admNoPending: pend.length === 0,
            admHi: (h => (h && h.kinds ? [['guest', '訪客'], ['user', '登入者'], ['admin', '管理員']].map(([k, n]) => { const x = h.kinds[k] || {}; return n + ' US$' + (+x.usd || 0).toFixed(2) + '（' + (x.asks || 0) + ' 題）'; }).join('　') + '　每月上限 US$' + h.cap_month + '（不含管理員）' : ''))((s.admUsage || {}).hi),   // PRO SEK"AI" 本月花費（GET /admin/usage 的 hi）
            admUserRows: pend.map(u => {
              /* 自動審核的結果。分兩塊呈現且順序不能反:上面是程式碼列印的事實,
                 下面才是 AI 對自由文字的意見 —— 管理員的判斷會被他讀到的第一段話
                 帶著走,而 AI 那段的內容源頭是申請者本人,可以被操弄成謊報檢查結果。 */
              let rv = null;
              try { rv = u.review_json ? JSON.parse(u.review_json) : null; } catch (e) {}
              const V = { auto_approved: '已自動核准', needs_review: '待人工判斷',
                          hard_fail: '檢查未通過', unknown: '外部資料無法確認' };
              const C = { auto_approved: 'var(--accent-deep)', needs_review: 'var(--text-2)',
                          hard_fail: '#d9534f', unknown: 'var(--text-3)' };
              const L = [];
              if (rv) {
                L.push('遊戲 id ' + (rv.uid || '未填') + '：' + (
                  rv.exists === 'yes' ? '帳號存在'
                  : rv.exists === 'no' ? '查無此帳號'
                  : '無法確認（' + (rv.exists_reason || '') + '）'));
                L.push('所有權驗證：' + (rv.owned ? '已通過' : '未驗證（僅憑填寫，任何人都能抄一個公開 id）'));
                if (rv.exists === 'yes') {
                  L.push('等級：API 回報 ' + (rv.api_rank == null ? '—' : rv.api_rank)
                    + '，申請填寫 ' + (rv.claimed_level == null ? '—' : rv.claimed_level)
                    + (rv.level_ok === false ? '（不一致）' : ''));
                }
                if (rv.dup && rv.dup.length) {
                  L.push('這個 id 也出現在另外 ' + rv.dup.length + ' 個帳號（尚未驗證所有權時，先送出的不一定是擁有者）');
                }
                if (rv.note_suspicious) L.push('填寫的文字含不可見字元，已清除');
                if (rv.note_auto) L.push(rv.note_auto);
              }
              let ai = '';
              if (rv && rv.ai) {
                const f = rv.ai.flags || {}, on = [];   // 舊紀錄或 AI 回傳不完整時沒有 flags：以前讀 f.spam 丟錯，整個後台畫不出來
                if (f.spam) on.push('廣告');
                if (f.abusive) on.push('辱罵');
                if (f.nonsense) on.push('亂填');
                if (f.injection) on.push('試圖操弄 AI');
                ai = '標記：' + (on.length ? on.join('、') : '無') + '（信心 ' + f.confidence + '）\n' + (rv.ai.summary || '');
              } else if (rv && rv.ai_error) {
                ai = rv.ai_error;
              }
              return {
                id: u.id, name: u.name || '(未命名)', email: u.email || '', pic: u.picture || '',
                note: u.apply_note || '（沒有留言）',
                when: u.created_at ? new Date(u.created_at * 1000).toLocaleDateString() : '',
                hasReview: !!rv,
                verdict: rv ? (V[rv.verdict] || rv.verdict) : '',
                verdictColor: rv ? (C[rv.verdict] || 'var(--text-2)') : 'var(--text-2)',
                checkText: L.join('\n'),
                hasAi: !!ai,
                aiText: ai,
              };
            }),
            admMsg: s.admMsg || '',
            /* AI 金鑰（worker/src/secrets.js）：後台貼上就加密存 D1，Cloudflare 沒設的才會用到；這裡只看得到狀態與末四碼 */
            secRows: (s.admSecrets || []).map(x => ({
              name: x.name,
              label: x.name === 'VERCEL_API_TOKEN' ? 'Vercel API 權杖（頁尾「累積流量」的另一個來源：Vercel → Account Settings → Tokens 建立，範圍選這個 team；跟 Cloudflare 比，哪個數字大就顯示哪個）' : x.name === 'CF_ANALYTICS_TOKEN' ? 'Cloudflare 流量權杖（頁尾「累積流量」用：Cloudflare → My Profile → API Tokens 建立，權限 Zone → Analytics → Read 與 Zone → Zone → Read，範圍選 project-sekai-center.com）' : x.name === 'CF_ZONE_ID' ? 'Cloudflare Zone ID（選填：網域總覽頁右下角；有填就不必 Zone Read 權限）' : x.name === 'GEMINI_API_KEY' ? 'Gemini（AI 聽歌辨識歌詞、站內助手的 Gemini 路）' : x.name === 'YOUTUBE_API_KEY' ? 'YouTube Data API v3（搜完整版伴奏，讓完整版也能去人聲）' : x.name === 'SUPPORT_BOT_TOKEN' ? '每日客服排程金鑰（自己產生一串 32 字以上的亂碼，同一串也要存到 Claude 的排程環境）' : x.name === 'BOT_ADMIN_SECRET' ? '機器人管理的簽章密鑰（32 字以上的亂碼；SEKAI 機器人那邊要設同一串）' : x.name === 'BOT_API_BASE' ? '機器人管理：SEKAI 機器人 Worker 的網址（https://… 開頭）' : x.name === 'CAIBOT_OWNER' ? '機器人管理：菜根站長功能（菜根更新並驗收後填 1；空白或 0＝關閉）' : x.name,
              status: !x.set ? '尚未設定' : x.source === 'cloudflare' ? '已設定（Cloudflare）' + (x.overridden ? '，後台存的這把不會用到' : '') : '已設定（後台，末四碼 ' + (x.last4 || '????') + '，' + (x.updated_at ? new Date(x.updated_at).toLocaleString('zh-TW', { hour12: false }) : '') + '）',
              fg: x.set ? 'var(--good,#1f9d63)' : 'var(--bad,#d0435a)',
              canDel: x.source === 'admin' || !!x.last4,
              val: (s.secVals || {})[x.name] || '',
            })),
            secNone: !(s.admSecrets || []).length,   // 讀不到清單時要說，不然只剩一行說明、沒有欄位
            /* 完整版伴奏搜尋進度（worker/src/ytinst.js） */
            ytiText: (() => { const y = s.admYtInst; if (!y) return ''; return !y.hasKey ? '還沒設定 YOUTUBE_API_KEY，設好後排程每 15 分鐘自動搜 10 首（免費額度每天約 95 首，用完隔天繼續）' : '已搜 ' + (y.checked || 0) + ' 首、找到 ' + (y.found || 0) + ' 首完整版伴奏；排程每 15 分鐘自動搜 10 首（每天約 95 首）'; })(),
            ytiRows: ((s.admYtInst && s.admYtInst.recent) || []).slice(0, 8).map(x => ({ id: '#' + x.id, t: x.found ? (x.title || x.vid) + '（' + (x.ch || '') + '）' : '沒找到', fg: x.found ? 'var(--good,#1f9d63)' : 'var(--text-3)' })),
            ytiBusy: !!s.ytiBusy,
            /* 練歌房 AI 歌詞紀錄（worker/src/lyrics.js 的 lyrics_ai_log）：每次叫 AI 一筆，不限次數 */
            lyrLogStats: ((s.admLyrLog && s.admLyrLog.stats) || []).map(x => ({ k: ({ asr: 'AI 辨識（遊戲版）', 'asr-yt': 'AI 辨識（完整版）', align: '自動對齊', tr: 'AI 翻譯' })[x.kind] || x.kind,
              v: (x.today || 0) + ' 次', sub: '今天成功 ' + (x.today_ok || 0) + '・近 7 天 ' + (x.week || 0) + ' 次（成功 ' + (x.week_ok || 0) + '）・' + (x.users || 0) + ' 人' })),
            lyrLogRows: ((s.admLyrLog && s.admLyrLog.rows) || []).map(x => ({
              when: new Date(x.created_at).toLocaleString('zh-TW', { hour12: false }),
              kind: ({ asr: '遊戲版', 'asr-yt': '完整版', align: '對齊', tr: '翻譯' })[x.kind] || x.kind,
              src: x.src, ok: x.ok ? '成功' : '失敗', fg: x.ok ? 'var(--good,#1f9d63)' : 'var(--bad,#d0435a)',
              info: (x.ok ? x.lines + ' 句' : (x.detail || '')) + '・' + Math.round((x.ms || 0) / 1000) + ' 秒' + (x.model ? '・' + x.model : ''),
              who: String(x.ip || '').slice(0, 6),
            })),
            lyrLogNone: !((s.admLyrLog && s.admLyrLog.rows) || []).length,
            /* 預先辨識排程（worker/src/asrjob.js）：每一首的原版與遊戲版都先讓 AI 聽一遍存進資料庫 */
            asrJobText: (() => { const j = s.admAsrJob; if (!j) return '';
              if (!j.hasKey) return '還沒設定 GEMINI_API_KEY';
              return (j.paused ? '已暫停・' : '') + '遊戲版 ' + j.game.done + ' / ' + j.game.total + '・原版 ' + j.yt.done + ' / ' + j.yt.total + (j.redo ? '・英文多待重做 ' + j.redo : '') + (j.failed ? '・放棄 ' + j.failed : '')
                + (!j.paused && j.next > Date.now() ? '・' + new Date(j.next).toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' }) + ' 繼續' : ''); })(),
            asrJobBtn: s.admAsrJob && s.admAsrJob.paused ? '繼續' : '暫停',
            asrJobBusy: !!s.asrJobBusy || !s.admAsrJob || !s.admAsrJob.hasKey,   // 還沒設金鑰時暫停／繼續沒有意義
            /* 首頁問卷統計（worker/src/survey.js）：每題兩個選項的票數與比例、最近留言 */
            svText: (() => { const v = s.admSurvey; if (!v) return ''; const dv = v.dev || {}; return '近 ' + (v.days || 0) + ' 天 ' + (v.n || 0) + ' 份（手機 ' + (dv.m || 0) + '・電腦 ' + (dv.d || 0) + '）'; })(),
            svRows: (() => { const v = s.admSurvey; if (!v) return []; const Q = this._svQ || [], byId = {}; (v.q || []).forEach(x => { byId[x[0]] = x; });
              return Q.filter(q => byId[q.id]).map(q => { const x = byId[q.id], tot = (x[1] + x[2]) || 1, p0 = Math.round(x[1] / tot * 100);
                return { q: q.q, a0: q.a[0] + ' ' + x[1] + '（' + p0 + '%）', a1: q.a[1] + ' ' + x[2] + '（' + (100 - p0) + '%）', w0: p0 + '%', fb: q.k === 'fb' ? '反饋' : '設定' }; }); })(),
            svNotes: ((s.admSurvey && s.admSurvey.notes) || []).map(n => ({ t: n.note, when: new Date(n.at).toLocaleString('zh-TW', { hour12: false }) })),
            svNone: !(s.admSurvey && s.admSurvey.n),
            asrJobFails: ((s.admAsrJob && s.admAsrJob.fails) || []).map(x => ({ id: '#' + x.song, t: (/^yt\d+:/.test(x.key) ? '原版 ' : '遊戲版 ') + String(x.key || '').replace(/^\w+:/, '') + '：' + (x.err || '') })),
            secMsg: s.secMsg || '',
            secBusy: !!s.secBusy,
            /* 自動核准、還沒有人覆核過的帳號。它們在試用額度下(AI 次數被壓到很低),
               管理員按一次「確認」就會把 reviewed_by 從 system:auto 換成他自己,額度隨之恢復。 */
            /* 待入帳的點數訂單。站上不接金流,所以「收到錢了沒」只有人知道 ——
               這一區就是把那個判斷交回給人的地方。 */
            crPendN: (s.crPend || []).length,
            crHasPend: (s.crPend || []).length > 0,
            crPendRows: (s.crPend || []).map(o => ({
              id: o.id, ref: o.ref,
              who: (o.user_name || '(未命名)') + '　' + (o.user_email || ''),
              what: o.points + ' 點　NT$ ' + (+o.price || 0).toLocaleString(),
              when: o.created_at ? new Date(o.created_at * 1000).toLocaleString() : '',
            })),
            admAutoN: (s.admAuto || []).length,
            admHasAuto: (s.admAuto || []).length > 0,
            admAutoRows: (s.admAuto || []).map(u => ({
              id: u.id, name: u.name || '(未命名)', email: u.email || '', pic: u.picture || '',
              when: u.reviewed_at ? new Date(u.reviewed_at * 1000).toLocaleString() : '',
            })),
            aiBubbles: bubbles,
            /* 模板永遠全部展開（不像模組要點才開）—— 它們的用途是「照著填」,
               收起來就等於沒有。分類只是視覺分組,不是互斥的開關。 */
            aiTplGroups: (this.AI_TEMPLATES || []).map(g => ({ n: g.n, c: g.c, qs: g.q.map(q => ({ q })) })),
            aiModules: (this.AI_MODULES || []).map(m => ({
              id: m.id, n: m.n, d: m.d, c: m.c,
              open: s.aiMod === m.id,
              bg: s.aiMod === m.id ? 'color-mix(in oklab,' + m.c + ' 16%,transparent)' : 'var(--card-2)',
              qs: s.aiMod === m.id ? m.q.map(q => ({ q })) : [],
            })),
            chatRows: (s.chatList || []).slice(0, 12).map(c => ({
              id: c.id, title: c.title || '（未命名對話）',
              when: c.updated_at ? this.ago(c.updated_at * 1000) : '',
              n: (c.msg_count || 0) + ' 則',
              cur: s.chatId === c.id,
              bg: s.chatId === c.id ? 'color-mix(in oklab,var(--accent) 13%,transparent)' : 'transparent',
            })),
            chatNone: !(s.chatList || []).length,
            chatHas: !!(s.chatList || []).length,
            aiEmpty: bubbles.length === 0, aiBoxMax: bubbles.length ? '52vh' : 'none',   // 還沒對話時讓頁面自己捲，不要兩層捲動
            admBusy: !!s.admBusy,
            aiErr: s.aiErr || '',
            admAsk: s.admAsk || '',
          };
        })(),
        /* 訊息寫進 admMsg 而不是 aiErr —— aiErr 只渲染在站內助手頁,
           管理後台是另一段模板,按失敗會完全沒有反應。 */
        /* 審核與入帳一次只送一筆（_admAct）：以前連點兩下會送兩次，第二次被後端擋下（409「不是待付款狀態」），
           畫面上的「已入帳」就被「入帳失敗」蓋掉，看起來像沒成功。 */
        onApprove: async e => {
          const id = e.currentTarget.dataset.id;
          if (this._admAct) return; this._admAct = true;
          this.setState({ admMsg: '處理中…' });
          try { await this.api('/admin/users/review', { method: 'POST', body: { id, status: 'approved' }, timeout: 20000 });
                this.setState({ admMsg: '已核准。' }); this.loadAdmin(); }
          catch (er) { this.setState({ admMsg: '核准失敗：' + (er.message || '') }); }
          finally { this._admAct = false; }
        },
        onReject: async e => {
          const id = e.currentTarget.dataset.id;
          if (this._admAct) return; this._admAct = true;
          this.setState({ admMsg: '處理中…' });
          try { await this.api('/admin/users/review', { method: 'POST', body: { id, status: 'rejected' }, timeout: 20000 });
                this.setState({ admMsg: '已拒絕。' }); this.loadAdmin(); }
          catch (er) { this.setState({ admMsg: '拒絕失敗：' + (er.message || '') }); }
          finally { this._admAct = false; }
        },
        onDashTab: e => { const v = e.currentTarget.dataset.v; this.setState({ dashTab: v }); this.loadDash(v); },
        onDashReload: () => this.loadDash(this.state.dashTab),
        onTeleVer: e => { const v = e.currentTarget.dataset.v || ''; this.setState({ teleVer: this.state.teleVer === v ? '' : v }, () => this.loadDash('tele')); },   // 錯誤清單只看某一版（版本戳）
        onAiSend: () => this.loadAi().then(() => this.aiSend(this.state.admAsk)).catch(() => {}),
        onAiKey: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.loadAi().then(() => this.aiSend(this.state.admAsk)).catch(() => {}); } },
        onAiMod: e => { const v = e.currentTarget.dataset.v; this.setState(st => ({ aiMod: st.aiMod === v ? '' : v })); },
        onAiPick: e => { const q = e.currentTarget.dataset.q || ''; this.setState({ admAsk: q, aiMod: '' });
          try { const el = document.querySelector('input[data-k="admAsk"]'); if (el) { el.focus(); el.setSelectionRange(q.length, q.length); } } catch (er) {} },
        onSecSave: async (e) => {
          // 每把金鑰各有自己的輸入值（以前共用 secVal：在 A 貼上後按 B 的儲存，會把 A 的值存成 B）
          const name = (e && e.currentTarget && e.currentTarget.dataset.name) || 'GEMINI_API_KEY', value = String((this.state.secVals || {})[name] || '').trim();
          if (!value) { this.setState({ secMsg: '先在 ' + name + ' 這一欄貼上金鑰' }); return; }
          this.setState({ secBusy: true, secMsg: '儲存中…' });
          try { const r = await this.api('/admin/secrets', { method: 'POST', body: { name, value }, timeout: 20000 });
            this.setState(st => ({ secBusy: false, secVals: Object.assign({}, st.secVals, { [name]: '' }), admSecrets: r.secrets || st.admSecrets, secMsg: '已加密保存，一分鐘內全站生效。可以按「測試」確認。' })); }
          catch (er) { this.setState({ secBusy: false, secMsg: '儲存失敗：' + ((er && er.message) || '') }); }
        },
        onAsrJobToggle: async () => {
          const j = this.state.admAsrJob; if (!j) return;
          this.setState({ asrJobBusy: true });
          try { const r = await this.api('/admin/asr-job', { method: 'POST', body: { paused: !j.paused }, timeout: 20000 }); this.setState({ asrJobBusy: false, admAsrJob: r }); }
          catch (er) { this.setState({ asrJobBusy: false, secMsg: '排程設定失敗：' + ((er && er.message) || '') }); }
        },
        onSecField: e => { const n = e.currentTarget.dataset.name, v = e.currentTarget.value; this.setState(st => ({ secVals: Object.assign({}, st.secVals, { [n]: v }) })); },
        onAdmRetry: () => this.loadAdmin(),
        onSecDel: async (e) => {
          const name = (e && e.currentTarget && e.currentTarget.dataset.name) || 'GEMINI_API_KEY';
          if (!window.confirm('確定刪除後台存的 ' + name + '？')) return;
          try { const r = await this.api('/admin/secrets', { method: 'POST', body: { name, value: '' }, timeout: 20000 });
            this.setState({ admSecrets: r.secrets || this.state.admSecrets, secMsg: '已刪除。' }); }
          catch (er) { this.setState({ secMsg: '刪除失敗：' + ((er && er.message) || '') }); }
        },
        onYtiRun: async () => {
          this.setState({ ytiBusy: true, secMsg: '搜尋中…（10 首約 1,010 單位額度）' });
          try { const r = await this.api('/admin/yt-inst/run', { method: 'POST', body: { n: 10 } });
            this.setState({ ytiBusy: false, admYtInst: r, secMsg: r.quota ? '今天的 YouTube 額度用完了，明天會自動繼續' : '這次搜了 ' + (r.done || 0) + ' 首、找到 ' + (r.found || 0) + ' 首，還剩 ' + (r.left || 0) + ' 首' }); }
          catch (er) { this.setState({ ytiBusy: false, secMsg: '搜尋失敗：' + ((er && er.message) || '') }); }
        },
        onSecTest: async (e) => {
          if (e && e.currentTarget && e.currentTarget.dataset.name === 'YOUTUBE_API_KEY') {   // YouTube 金鑰：實際搜 1 首試試
            this.setState({ secBusy: true, secMsg: '測試中…（用 YouTube Data API 搜 1 首）' });
            try { const r = await this.api('/admin/yt-inst/run', { method: 'POST', body: { n: 1 } });
              this.setState({ secBusy: false, admYtInst: r, secMsg: r.skipped ? '還沒設定 YOUTUBE_API_KEY' : r.quota ? '金鑰可以用，但今天的額度用完了' : '可以用：搜了 ' + (r.done || 0) + ' 首、找到 ' + (r.found || 0) + ' 首' }); }
            catch (er) { this.setState({ secBusy: false, secMsg: '測試失敗：' + ((er && er.message) || '') }); }
            return;
          }
          this.setState({ secBusy: true, secMsg: '測試中…（呼叫一次 Gemini）' });
          try { const r = await this.api('/admin/diag/gemini');
            const c = r.call || {};
            this.setState({ secBusy: false, secMsg: c.ok ? '可以用：' + (c.model || r.model) + ' 有回應（' + r.key_shape + '）' : '金鑰有設，但呼叫失敗：' + (c.error || '').slice(0, 160) }); }
          catch (er) { this.setState({ secBusy: false, secMsg: '測試失敗：' + ((er && er.message) || '') }); }
        },
        onChatOpen: e => { const id = e.currentTarget.dataset.id; this.loadAi().then(() => this.openChat(id)).catch(() => {}); },
        onChatDel: e => { e.stopPropagation(); const id = e.currentTarget.dataset.id; if (!window.confirm('刪除這段對話？刪除後無法復原。')) return; this.loadAi().then(() => this.deleteChat(id)).catch(() => {}); },
        onAiClear: () => this.loadAi().then(() => this.newChat()).catch(() => {}),
        onConfirmOrder: async e => {
          const id = e.currentTarget.dataset.id;
          if (this._admAct) return; this._admAct = true;
          this.setState({ admMsg: '入帳中…' });
          try { const r = await this.api('/admin/credits/confirm', { method: 'POST', body: { id }, timeout: 20000 });
                this.setState({ admMsg: '已入帳 ' + ((r && r.order && r.order.points) || '') + ' 點。' });
                this.loadAdmin(); }
          catch (er) { this.setState({ admMsg: '入帳失敗：' + (er.message || '') }); }
          finally { this._admAct = false; }
        },
        onAiDual: () => this.loadAi().then(() => this.setAiDual(!this.state.aiDual)).catch(() => {}),
      };
    },
  };
}
