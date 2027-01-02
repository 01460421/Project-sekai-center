/* 小幫手設定頁：每一塊設定的說明（純資料＋純函式，tests/helper.mjs 直接測，不碰畫面）。
   欄位的 k＝機器人設定鍵。沒有前綴的是引擎已有的鍵；「rules.」開頭是新機器人新增的，預設值不改變現有行為。
   機器人回傳的 values 沒有某個鍵＝那個版本還不支援，頁面就不顯示那一欄（全都沒有就不顯示那一塊）。
   欄位型別 t：bool num pick sel time text ch chs role roles people order week map slots（時段加權：[{from,to,w}]） */
(function (root) {
  'use strict';
  function b(k, l, h) { return { k: k, l: l, t: 'bool', h: h || '' }; }
  function n(k, l, u, min, max, step, h, z) { return { k: k, l: l, t: 'num', u: u || '', min: min, max: max, step: step || 1, h: h || '', z: z || '' }; }   // z＝0 時的意思
  function p(k, l, o, h) { return { k: k, l: l, t: 'pick', o: o, h: h || '' }; }
  function sel(k, l, z, vals, u, h) { return { k: k, l: l, t: 'sel', o: [['', z]].concat(vals.map(function (q) { return [String(q), q + ' ' + u]; })), h: h || '' }; }   // 機器人那邊存成字串，'' ＝不限
  function f(t, k, l, h) { return { k: k, l: l, t: t, h: h || '' }; }
  function idsOf(v) { return Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v) : []; }   // 停報名單是 {id:{why,until}}，其他名單是陣列
  function on(v) { return v === true; }

  var BONUS = [['', '不限']]; for (var bi = 15; bi < 39; bi++) BONUS.push([(bi / 10).toFixed(1), (bi / 10).toFixed(1) + ' 以上']);
  var PRIO = { bonus: '倍率高的先排', run: '同倍率連班優先', first: '先報先排', hours: '時數少的優先', fixed: '固定班底優先', power: '綜合力高的先排', s6: 'S6 優先' };
  var NUM = ['', '一', '兩', '三', '四', '五'];
  function two(v) { return String(v['rules.runners_n'] || (root.HelperMods.ONE ? '1' : '2')) !== '1'; }   // 私車預設兩位跑者：P1、P2 開車，推手坐 P3～P5
  function runs(v) { var n = parseInt(v['rules.runners_n'] || (root.HelperMods.ONE ? 1 : 2), 10); return n >= 1 && n <= 5 ? n : 2; }   // 每台車幾位跑者，1～5
  function pushers(v) { return 5 - runs(v); }
  function s6at(v) { return 'P' + Math.min(5, runs(v) + 1); }
  /* 自動鎖班有兩種方式，可能兩種都開（機器人允許，先到的先鎖） */
  function lockBy(v) { return (+v['rules.lock_before'] ? ['before'] : []).concat(on(v.signup_lock_enabled) ? ['daily'] : []); }
  function lockSet(v, by, was) { if (by === 'before' && v['rules.lock_before'] === undefined) by = 'daily'; v.signup_lock_enabled = by === 'daily'; if (v['rules.lock_before'] !== undefined) v['rules.lock_before'] = by === 'before' ? +v['rules.lock_before'] || was && was.h || 6 : 0; }

  /* 時段加權（跟機器人同一套規則，機器人會再查一次）：整點、起迄不能一樣、跨過午夜可以（22–02）、整天是 0–24、兩段不能重疊、最多 8 段 */
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function slotSpan(x) { return p2(+x.from) + '–' + p2(+x.to); }
  function slotHours(x) { var a = +x.from, b = +x.to, n = b > a ? b - a : b + 24 - a, o = [], i; for (i = 0; i < n; i++) o.push((a + i) % 24); return o; }
  function slotsBad(L) {
    var used = {}, i, j, x, H;
    if (!Array.isArray(L)) return ''; if (L.length > 8) return '時段加權最多 8 段，現在 ' + L.length + ' 段';
    for (i = 0; i < L.length; i++) {
      x = L[i] || {}; if (!(+x.from >= 0 && +x.from <= 23 && +x.to >= 0 && +x.to <= 24 && +x.from % 1 === 0 && +x.to % 1 === 0)) return '第 ' + (i + 1) + ' 段的時段要選整點';
      if (+x.from === +x.to) return '第 ' + (i + 1) + ' 段的開始和結束一樣，是空的；整天請選 0 點到 24 點';
      if (!(+x.w >= 0.5 && +x.w <= 3)) return '第 ' + (i + 1) + ' 段的倍率要在 0.5 到 3 之間';
      H = slotHours(x); for (j = 0; j < H.length; j++) { if (used[H[j]]) return slotSpan(used[H[j]]) + ' 和 ' + slotSpan(x) + ' 重疊了（' + p2(H[j]) + ' 點兩邊都有），請分開'; used[H[j]] = x; }
    }
    return '';
  }
  /* 機器人存下來的樣子：×1 的段不留、整天一律 0–24、照時間排。示範模式用；正式的以機器人回的為準 */
  function slotsClean(L) {
    return (L || []).map(function (x) { var n = slotHours(x).length; return n === 24 ? { from: 0, to: 24, w: +(+x.w).toFixed(2) } : { from: +x.from, to: +x.to, w: +(+x.w).toFixed(2) }; })
      .filter(function (x) { return x.w !== 1; }).sort(function (a, c) { return a.from - c.from || a.to - c.to; });
  }
  function slotsSum(L) { return (L || []).map(function (x) { return slotSpan(x) + ' ×' + +x.w; }); }
  function weightSum(v) { return ['S6 ×' + (+v['rules.hours_s6_weight'] || 2)].concat(slotsSum(v['rules.hours_slot_weights'])).join('｜'); }

  /* 每塊：id、sec（分區）、name、say（一句白話，會跟著設定變的寫成函式）、sw（開關的鍵，可無）、f（細項）、sum（目前值摘要） */
  var MODS = [
    // ---- 跑者 ----
    { id: 'runners', sec: 'runner', name: '每台車幾位跑者', say: function (v) { return ['跑者坐 P1，P2～P5 是推手', '跑者坐 P1、P2，P3～P5 是推手', '跑者坐 P1～P3，P4、P5 是推手', '跑者坐 P1～P4，P5 是推手', '五格都是跑者，不收推手'][runs(v) - 1]; }, f: [
      p('rules.runners_n', '每台車幾位跑者', [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']], '')],
      sum: function (v) { return NUM[runs(v)] + '位'; } },
    { id: 'crew', sec: 'runner', name: '固定是哪幾位', say: '開班時自動排上，沒選就由跑者自己報跑', f: [
      f('crew', 'rules.runners', '固定跑者', '按一下座位就能換人')],
      sum: function (v, L) { var a = (v['rules.runners'] || []).slice(0, runs(v)); return a.map(function (u) { return L && L.who(u) || '找不到的人'; }).join('、') || '自己報跑'; } },
    { id: 'rhour', sec: 'runner', name: '平常的開車時段', say: '開班沒寫時段時就用這個', f: [
      f('text', 'rules.runner_hours', '時段', '像 20-24；跨日寫 22-02')],
      sum: function (v) { return v['rules.runner_hours'] || '每次自己寫'; } },
    { id: 'rself', sec: 'runner', name: '跑者自己報跑', say: '打 r20-24 就開班', sw: 'runner_self_signup', f: [], sum: function (v) { return on(v.runner_self_signup) ? '可以' : '不行'; } },
    { id: 'rsame', sec: 'runner', name: '時段已經有跑者', say: '第二位跑者報同一個時段', show: two, f: [
      p('runner_same_slot', '遇到時', [['same', '同車'], ['multi', '另開一台'], ['ask', '讓他選']])],
      sum: function (v) { return { multi: '另開一台', ask: '讓他選' }[v.runner_same_slot] || '同車'; } },
    { id: 'p2open', sec: 'runner', name: '跑者沒來齊時開放空位', say: '空位給推手報；關掉就空著等跑者', sw: 'rules.p2_open', show: two, f: [], sum: function (v) { return on(v['rules.p2_open']) ? '給推手' : '空著'; } },
    // ---- 報班 ----
    { id: 'open', sec: 'sign', name: '開放報班', say: '關掉時，成員不能自己報班', sw: 'schedule_open', f: [
      p('schedule_auto_confirm', '報班之後', [[true, '直接排進去'], [false, '等管理員確認']]),
      b('signup_admin_only', '只有管理員能報班'),
      sel('signup_days_ahead', '最多報幾天後的班', '不限', [0, 1, 2, 3, 5, 7, 14], '天', '0 天就是只能報今天'),
      f('chs', 'signup_channels', '只打 20-24 也算報班的頻道', 'h20-24 這種寫法哪裡都能用')],
      sum: function (v) { return !on(v.schedule_open) ? '現在不收' : v.schedule_auto_confirm === false ? '要管理員確認' : '報了就排進去'; } },
    { id: 'cross', sec: 'sign', name: '跨日', say: '22-02 會記成今天和明天', f: [
      p('rules.day_start', '幾點之前還算前一天', [[0, '0 點'], [3, '3 點'], [4, '4 點'], [5, '5 點'], [6, '6 點']], '凌晨報班時「今天」是哪一天'),
      b('rules.cross_show', '回覆寫出兩天各是哪些時段')],
      sum: function (v) { return (+v['rules.day_start'] || 0) + ' 點換日'; } },
    { id: 'close', sec: 'sign', name: '截止時間', say: '多久前停止報班和取消', f: [
      { k: 'signup_close_hours', l: '開始前多久停止報班', t: 'sel', o: [['0', '開始才停'], ['0.5', '30 分鐘'], ['1', '1 小時'], ['2', '2 小時'], ['3', '3 小時'], ['6', '6 小時']] },
      { k: 'signup_close_s6_hours', l: '已經有 S6 時，提早到', t: 'sel', o: [['0', '不提早'], ['1', '1 小時'], ['2', '2 小時'], ['3', '3 小時'], ['4', '4 小時'], ['6', '6 小時']] },
      { k: 'cancel_lock_hours', l: '開始前多久不能自己取消', t: 'sel', o: [['', '不限'], ['0.5', '30 分鐘'], ['1', '1 小時'], ['2', '2 小時'], ['3', '3 小時'], ['6', '6 小時'], ['12', '12 小時'], ['24', '24 小時']] }],
      sum: function (v) { var c = +v.signup_close_hours || 0; return !c ? '開始才停' : '開始前 ' + (c === 0.5 ? '30 分鐘' : c + ' 小時'); } },
    { id: 'hours', sec: 'sign', name: '時數上限', say: '避免有人排太多、太累', f: [
      sel('max_hours_per_day', '一天最多', '不限', [1, 2, 3, 4, 5, 6, 8, 10, 12, 16], '小時'),
      n('rules.term_max', '一期活動最多', '小時', 0, 500, 1, '', '不限'),
      n('rules.rest_hours', '兩班之間至少休息', '小時', 0, 24, 1, '', '不限')],
      sum: function (v) { return +v.max_hours_per_day ? '一天 ' + v.max_hours_per_day + ' 小時' : +v['rules.term_max'] ? '一期 ' + v['rules.term_max'] + ' 小時' : '不限'; } },
    /* 整個車隊共用一份，不分車。tail＝卡片最下面的一句說明 */
    { id: 'weight', sec: 'sign', name: '時數加權', say: 'S6 和特定時段的時數多算幾倍', f: [
      n('rules.hours_s6_weight', 'S6 倍率', '倍', 1, 3, 0.1, '坐 S6 位的時數再乘這個數字'),
      { k: 'rules.hours_slot_weights', l: '時段加權', t: 'slots', min: 0.5, max: 3, step: 0.1, maxN: 8, h: '幾點到幾點乘多少，最多 8 段。沒寫到的時段都是 ×1' }],
      tail: '算法：一小時 × 時段倍率，坐 S6 再 × S6 倍率。開車只乘時段倍率，不算進加權合計。整個車隊共用一份，不分車；改了以後整期的時數都照新的重算',
      sum: weightSum },
    { id: 'gate', sec: 'sign', name: '倍率與綜合力門檻', say: '沒到的人只進候補', f: [
      { k: 'min_bonus_pusher', l: '推手倍率至少', t: 'sel', o: BONUS },
      { k: 'min_bonus_s6', l: 'S6 倍率至少', t: 'sel', o: BONUS, h: '不到就改用推手倍率比' },
      n('rules.signup_min_bonus', '倍率低於這個不能報', '', 0, 3.88, 0.01, '上面兩項只影響能不能排上，這項連報都不行', '不限'),
      n('rules.signup_min_power', '綜合力低於這個不能報', '', 0, 999999, 10000, '', '不限')],
      sum: function (v) { return +v.min_bonus_pusher ? (+v.min_bonus_pusher).toFixed(2) + ' 以上' : '不限'; } },
    { id: 'stale', sec: 'sign', name: '倍率太久沒更新', say: '換過隊伍卻沒更新，排班會不準', f: [
      n('rules.stale_days', '超過幾天就要先更新', '天', 0, 180, 1, '', '不檢查')],
      sum: function (v) { return +v['rules.stale_days'] ? v['rules.stale_days'] + ' 天要更新' : '不檢查'; } },
    { id: 'who', sec: 'sign', name: '誰可以報', say: '人數、身分組、停報名單', f: [
      sel('slot_applicant_cap', '每個時段最多幾人報', '不限', [4, 5, 6, 7, 8, 10, 12], '人'),
      b('one_car_per_hour', '同一時段只能報一台車'),
      f('roles', 'rules.signup_roles', '只讓這些身分組報', '沒選就是所有成員'),
      n('rules.quota_s6', '每個時段最多幾位 S6', '人', 0, 10, 1, '', '不限'),
      f('people', 'rules.blocked', '暫停報班的人'),
      f('people', 'rules.host_pick', '房主指定的人', '有選人時，只有他們能報')],
      sum: function (v) { var a = []; if (+v.slot_applicant_cap) a.push('每格 ' + v.slot_applicant_cap + ' 人'); if ((v['rules.signup_roles'] || []).length) a.push('限身分組'); if (idsOf(v['rules.blocked']).length) a.push('停報 ' + idsOf(v['rules.blocked']).length + ' 人'); return a.join('、') || '所有成員'; } },
    // ---- 排班 ----
    { id: 'prio', sec: 'seat', name: '先後順序', say: '由上往下比，前面分不出來才比下一條', f: [
      { k: 'rules.priority', l: '順序', t: 'order', o: PRIO }],
      sum: function (v) { return (v['rules.priority'] || []).map(function (x) { return PRIO[x] || ''; }).filter(Boolean).slice(0, 2).join('，再來') || '照原本的：' + ({ first: '先報先排', power: '綜合力高的先排' }[v.seat_order] || '倍率高的先排'); } },
    { id: 'maxrun', sec: 'seat', name: '連班最多', say: '', f: [
      sel('max_consecutive_hours', '最多連續', '不限', [1, 2, 3, 4, 5, 6, 8, 10, 12], '小時', '跨過午夜也算')],
      sum: function (v) { return +v.max_consecutive_hours ? v.max_consecutive_hours + ' 小時' : '不限'; } },
    { id: 'wait', sec: 'seat', name: '候補自動遞補', say: '有人取消時，候補第一位補上', sw: 'rules.wait_auto', f: [
      b('rules.wait_notify', '補上時通知本人'),
      n('rules.wait_reply_min', '幾分鐘沒回就換下一位', '分', 0, 120, 5, '', '不等回覆')],
      sum: function (v) { return !on(v['rules.wait_auto']) ? '管理員自己補' : on(v['rules.wait_notify']) ? '有空位就補上並通知' : '有空位就補上'; } },
    { id: 'night', sec: 'seat', name: '跨日一起排', say: '22-02 當成同一段', sw: 'rules.cross_join', always: '一直都是', f: [], sum: function () { return '22-02 當成同一段'; } },
    { id: 'manual', sec: 'seat', name: '手動排的不動', say: '', sw: 'rules.keep_manual', always: '一直都是', f: [], sum: function () { return ''; } },
    { id: 'orig', sec: 'seat', name: '沒設順序時', say: '上面的先後順序全關時照這個排', f: [
      p('seat_order', '誰先', [['bonus', '倍率高的'], ['first', '先報的'], ['power', '綜合力高的']]),
      b('seat_run_first', '倍率一樣時，連續報比較久的先')],
      sum: function (v) { return { first: '先報的先', power: '綜合力高的先' }[v.seat_order] || '倍率高的先'; } },
    { id: 'tie', sec: 'seat', name: '倍率差多少算一樣', say: '算一樣時才看下一條', f: [
      p('bonus_tie_step', '相差', [['0.01', '0.01'], ['0.02', '0.02'], ['0.05', '0.05'], ['0.1', '0.1']])],
      sum: function (v) { return v.bonus_tie_step || '0.02'; } },
    { id: 'regular', sec: 'seat', name: '固定班底', say: '上面打開「固定班底優先」才會用到', f: [
      f('people', 'rules.fixed', '誰是固定班底')],
      sum: function (v) { var c = (v['rules.fixed'] || []).length; return c ? c + ' 位' : '還沒選'; } },
    { id: 's6', sec: 'seat', name: 'S6 的位子', say: function (v) { return s6at(v) + ' 留給報 S6 的人；沒人報就給推手'; }, f: [
      b('s6_over_bonus', function (v) { return 'S6 一定坐 ' + s6at(v); }, '要砍人時先砍推手')],
      sum: function (v) { return on(v.s6_over_bonus) ? 'S6 優先' : '照倍率比'; } },
    { id: 'multi', sec: 'seat', name: '雙開和三開', say: '同一個人的第 2、3 開怎麼排', f: [
      p('multi_open_policy', '第 2、3 開', [['after', '有空位才補'], ['bonus', '跟大家一起比'], ['none', '不排']])],
      sum: function (v) { return { bonus: '一起比', none: '不排' }[v.multi_open_policy] || '有空位才補'; } },
    { id: 'chain', sec: 'seat', name: '連班和對齊', say: '同一個人盡量連著坐同一個位子', f: [
      b('seat_align', '整段都坐同一個位子'),
      n('rules.chain_min', '一段至少', '小時', 0, 8, 1, '', '不限'),
      n('rules.chain_max', '一段最多', '小時', 0, 24, 1, '', '不限')],
      sum: function (v) { return on(v['seat_align']) ? '座位對齊' : '不特別對齊'; } },
    { id: 'relax', sec: 'seat', name: '缺人時放寬', say: '快開始還缺人，就先不看門檻', f: [
      n('rules.relax_hours', '開始前多久放寬', '小時', 0, 48, 1, '', '不放寬'),
      b('shortage_open_all', '缺人時對所有人開放')],
      sum: function (v) { return +v['rules.relax_hours'] ? '開始前 ' + v['rules.relax_hours'] + ' 小時' : on(v.shortage_open_all) ? '缺人就開放' : '不放寬'; } },
    { id: 'type', sec: 'seat', name: '車種條件', say: '不同車種可以有不同的倍率門檻', f: [
      { k: 'rules.car_min', l: '各車種倍率至少', t: 'map', u: '', min: 0, max: 3.88, step: 0.01, h: '0 就是跟著一般門檻' }],
      sum: function (v) { var m = v['rules.car_min'] || {}, c = 0; for (var k in m) if (+m[k]) c++; return c ? c + ' 種有設' : '都一樣'; } },
    { id: 'when', sec: 'seat', name: '什麼時候重排', say: '報班、取消之後要不要馬上重排', f: [
      p('rules.resort', '重排時機', [['now', '有人報就排'], ['daily', '每天固定時間'], ['manual', '我按了才排']]),
      f('time', 'rules.resort_at', '固定時間'),
      f('week', 'rules.resort_days', '只自動排這幾天', '都沒選就是每天')],
      sum: function (v) { return { daily: '每天 ' + (v['rules.resort_at'] || '20:00'), manual: '手動' }[v['rules.resort']] || '有人報就排'; } },
    // ---- 鎖班 ----
    { id: 'auto', sec: 'lock', name: '自動鎖班', say: '不自動鎖', sw: 'signup_lock_enabled',
      /* 開關＝兩種方式任一種有效；關掉時兩種一起停 */
      on: function (v) { return lockBy(v).length > 0; },
      flip: function (v, yes, was) { if (!yes) lockSet(v, 'no'); else lockSet(v, was && was.by || 'before', was); },
      mode: { l: '什麼時候鎖', o: [['no', '不自動'], ['before', '開始前幾小時'], ['daily', '每天固定時間']], get: function (v) { var a = lockBy(v); return a.length ? a : ['no']; }, set: lockSet }, f: [
      f('time', 'signup_lock_trigger_time', '每天幾點鎖'),
      p('signup_lock_target_day', '鎖哪一天', [['today', '今天'], ['tomorrow', '明天']]),
      f('text', 'signup_lock_target_range', '鎖哪些時段', '像 8-32；32 是隔天早上 8 點'),
      n('rules.lock_before', '開始前多久鎖', '小時', 1, 72, 1, '', '不用')],
      sum: function (v) { return (on(v.signup_lock_enabled) ? '每天 ' + (v.signup_lock_trigger_time || '23:00') : '') + (on(v.signup_lock_enabled) && +v['rules.lock_before'] ? '、' : '') + (+v['rules.lock_before'] ? '開始前 ' + v['rules.lock_before'] + ' 小時' : '') || '不自動鎖'; } },
    { id: 'full', sec: 'lock', name: '坐滿就鎖', say: function (v) { return (NUM[pushers(v)] || '沒有') + '個推手位都有人就停止報班'; }, sw: 'auto_lock_full', f: [
      b('schedule_never_lock', '完全不鎖班', '打開後，坐滿和時間到都不鎖')],
      sum: function (v) { return on(v.schedule_never_lock) ? '完全不鎖' : on(v.auto_lock_full) ? '坐滿就鎖' : '坐滿照收候補'; } },
    { id: 'scope', sec: 'lock', name: '鎖的範圍', say: '手動按鎖班時，一次鎖多大', f: [
      p('rules.lock_scope', '一次鎖', [['day', '整天'], ['slot', '一個時段'], ['seat', '一格'], ['person', '一個人']])],
      sum: function (v) { return { day: '整天', seat: '一格', person: '一個人' }[v['rules.lock_scope']] || '一個時段'; } },
    { id: 'move', sec: 'lock', name: '誰還能動', say: '管理員一直可以改', f: [
      b('rules.lock_sched', '排班身分可以改'),
      p('rules.lock_self', '本人', [['relief', '可以找代班'], ['no', '不能動'], ['free', '可以自己取消']])],
      sum: function (v) { return on(v['rules.lock_sched']) ? '管理員和排班' : { relief: '本人找代班', free: '本人可取消' }[v['rules.lock_self']] || '只有管理員'; } },
    { id: 'gap', sec: 'lock', name: '鎖後缺人怎麼補', say: '鎖住之後還有空位時', sw: 'signup_lock_allow_shortage', f: [
      p('rules.lock_fill', '怎麼補', [['open', '讓大家報'], ['wait', '候補先補'], ['admin', '管理員挑']])],
      sum: function (v) { return on(v.signup_lock_allow_shortage) ? ({ wait: '候補先補', admin: '管理員挑' }[v['rules.lock_fill']] || '讓大家報') : '不補'; } },
    { id: 'lsheet', sec: 'lock', name: '試算表改到時', say: '有人在試算表改鎖住的格子', f: [
      p('rules.lock_sheet', '遇到時', [['follow', '照試算表的'], ['keep', '不改，提醒管理員']]),
      b('gsheet_lock_col', '試算表放「鎖班」勾選欄'),
      /* na＝這個情況下不適用（d＝整份資料）：不給開關，寫明原因 */
      { k: 'gsheet_dp_write', l: '報班寫回 D1、D2… 班表', t: 'bool', h: '每天一頁的班表。關掉就只讀，不寫上去', na: function (d) { return !!(d && d.sheet && d.sheet.two); }, nah: '接了對方的班表時不適用：對方的表只讀，小幫手一格都不寫' }],
      sum: function (v) { return v['rules.lock_sheet'] === 'keep' ? '不改' : '照試算表的'; } },
    { id: 'tell', sec: 'lock', name: '通知和原因', say: '鎖了、解開了要不要說一聲', f: [
      b('rules.lock_notify', '鎖班時通知'), b('rules.unlock_notice', '解鎖時通知'), b('rules.unlock_reason', '解鎖要填原因'), b('rules.lock_undo', '可以復原')],
      sum: function (v) { return on(v['rules.lock_notify']) || on(v['rules.unlock_notice']) ? '會通知' : '不通知'; } },
    // ---- 喊班 ----
    { id: 'remind', sec: 'call', name: '上班前喊人', say: '只會叫這一班的人', sw: 'reminder_enabled', f: [
      p('reminder_lead_min', '提前幾分鐘', [['5', '5'], ['10', '10'], ['15', '15'], ['20', '20'], ['30', '30']]),
      f('ch', 'reminder_channel', '喊班頻道'),
      b('reminder_mention', '標記這一班的人')],
      sum: function (v) { return on(v.reminder_enabled) ? '提前 ' + (v.reminder_lead_min || 10) + ' 分鐘' : '不喊'; } },
    { id: 'late', sec: 'call', name: '沒報到再叫一次', say: '集合時間到了還沒按「我到了」', f: [
      n('late_after', '集合後幾分鐘', '分', 0, 25, 1, '', '整點就叫')],
      sum: function (v) { return +v.late_after ? '過 ' + v.late_after + ' 分鐘' : '整點'; } },
    { id: 'hand', sec: 'call', name: '換班提醒', say: '下一班換人時，提醒上下車', sw: 'handover', f: [], sum: function (v) { return on(v.handover) ? '會提醒' : '不提醒'; } },
    { id: 'short', sec: 'call', name: '缺人通知', say: '快開始還缺人就發一則', sw: 'short_enabled', f: [
      n('short_lead', '提前幾分鐘', '分', 10, 720, 10)], sum: function (v) { return on(v.short_enabled) ? '提前 ' + (+v.short_lead || 60) + ' 分鐘' : '不發'; } },
    { id: 'thanks', sec: 'call', name: '下班感謝', say: '下車時說聲辛苦了', sw: 'thanks_enabled', f: [
      f('ch', 'thanks_channel_id', '發在哪個頻道')], sum: function (v) { return on(v.thanks_enabled) ? '會發' : '不發'; } },
    // ---- 房號 ----
    { id: 'roomch', sec: 'room', name: '房號頻道', say: '打 5 位數字就問要不要換', f: [
      f('ch', 'main_car_channel', '讀房號的頻道'), f('ch', 'plate_channel', '改名顯示房號的頻道')], sum: function (v, L) { return L && L.ch(v.main_car_channel) || '還沒選'; } },
    { id: 'roomwho', sec: 'room', name: '誰可以換房', say: '能按「換房」的人', f: [
      p('room_who', '可以換的人', [['crew', '這一班和下一班'], ['all', '所有成員']]),
      p('room_expire', '沒按多久就收掉', [[120, '2 分'], [300, '5 分'], [600, '10 分']])], sum: function (v) { return v.room_who === 'all' ? '所有成員' : '當班的人'; } },
    { id: 'roomani', sec: 'room', name: '換房動畫', say: '問要不要換房時會動一下', sw: 'room_anim', f: [], sum: function (v) { return on(v.room_anim) ? '開' : '關'; } },
    // ---- 倍率 ----
    { id: 'reg', sec: 'rate', name: '登記倍率', say: '打「%名字 h3.84」就好', f: [
      f('role', 'registered_role', '登記後給這個身分組')], sum: function (v, L) { return L && L.role(v.registered_role) || '不給身分組'; } },
    { id: 'rtip', sec: 'rate', name: '提醒更新倍率', say: '太久沒更新就私訊一次', sw: 'rules.rate_tip', f: [
      n('rules.rate_tip_days', '超過幾天', '天', 7, 90, 1)], sum: function (v) { return on(v['rules.rate_tip']) ? (+v['rules.rate_tip_days'] || 14) + ' 天' : '不提醒'; } },
    // ---- 基本 ----
    { id: 'use', sec: 'base', name: '啟用小幫手', say: '開啟後，報班和喊班由小幫手回應', sw: 'enabled', oldOnly: true, f: [], sum: function (v) { return on(v.enabled) ? '使用中' : '沒有使用'; } },
    /* QQ 群才有這兩個鍵：群裡的機器人用哪一版、班表最上面寫什麼 */
    { id: 'ver', sec: 'base', name: '機器人版本', say: '班表、報班和報班規則都是同一份，換版不會動到', f: [
      p('qq_bot_style', '這個群用', [['classic', '原版'], ['neko', '豬圈版']], '豬圈版有圖片和按鈕，指令不用重學')], sum: function (v) { return v.qq_bot_style === 'neko' ? '豬圈版' : '原版'; } },
    { id: 'gname', sec: 'base', name: '群名', say: '寫在班表最上面，後面會自動加「班表」', f: [
      { k: 'qq_bot_title', l: '寫什麼', t: 'text', h: '空著就用自動讀到的', max: 30 }], sum: function (v) { return v.qq_bot_title || '自動'; } },
    { id: 'cars', sec: 'base', name: '車輛', say: '同時開幾台車', f: [n('cars_enabled', '車數', '台', 1, 10, 1)], sum: function (v) { return (+v.cars_enabled || 1) + ' 台'; } },
    { id: 'admin', sec: 'perm', name: '排班身分', say: '這個身分組可以排班，不能改設定', sw: 'scheduler_role_on', f: [
      f('role', 'scheduler_role', '身分組'), f('ch', 'admin_notify_channel', '管理通知發在哪')], sum: function (v, L) { return on(v.scheduler_role_on) ? (L && L.role(v.scheduler_role) || '還沒選') : '只有管理員'; } },
    { id: 'board', sec: 'base', name: '自動更新的班表', say: '頻道裡放一張會自己更新的班表', f: [
      f('ch', 'board_channel', '放在哪個頻道')], sum: function (v, L) { return L && L.ch(v.board_channel) || '沒有放'; } },
    { id: 'hide', sec: 'base', name: '班表隱藏名字', say: '成員看班表時，要不要看到別人的名字', f: [
      p('schedule_hidden_mode', '成員看班表時', [['off', '看得到每個人'], ['full', '只看得到自己']], '隱藏時別人顯示成「已報名」；管理員和排班身分照樣看得到')], sum: function (v) { return v.schedule_hidden_mode === 'full' ? '只看得到自己' : '看得到每個人'; } }
  ];

  /* 首頁與側欄：[分組, [[代號, 名稱, 圖示底色（a 珊瑚 b 奶黃 c 冰藍 d 芋泥 e 薄荷）]…]] */
  var NAV = [
    ['每天會用', [['shift', '班表', 'c'], ['hours', '時數', 'e'], ['roster', '成員', 'b'], ['sign', '報班', 'a'], ['call', '喊班', 'b'], ['room', '房號', 'c'], ['rate', '倍率', 'e'], ['attend', '出勤', 'a'], ['sheet', '試算表', 'c']]],
    ['排班規則', [['runner', '跑者', 'c'], ['seat', '排班', 'd'], ['lock', '鎖班', 'b']]],
    ['外觀與管理', [['look', '圖片', 'd'], ['text', '文字', 'a'], ['perm', '權限', 'e'], ['base', '基本', 'b'], ['mods', '功能開關', 'e'], ['log', '紀錄', 'c'], ['me', '我的', 'd']]]
  ];
  var SECS = []; NAV.forEach(function (g) { g[1].forEach(function (x) { SECS.push(x); }); });
  /* 每一頁的小標與順序；沒列到的模組會自動排在最後 */
  var GROUPS = {
    sign: [['誰能報', ['open', 'who', 'gate', 'stale']], ['時間', ['close', 'cross']], ['時數', ['hours', 'weight']]],
    call: [['叫人上班', ['remind', 'late', 'hand']], ['其他通知', ['short', 'thanks']]],
    room: [['換房', ['roomch', 'roomwho', 'roomani']]], rate: [['登記', ['reg', 'rtip']], ['報班門檻', ['gate']]],
    runner: [['跑者', ['runners', 'rhour', 'rself']], ['兩位以上的時候', ['rsame', 'p2open']]],
    seat: [['細節', ['maxrun', 'wait', 'night', 'manual']], ['更多', ['orig', 'tie', 'regular', 's6', 'chain', 'multi', 'relax', 'type', 'when']]],
    lock: [['什麼時候鎖', ['auto', 'full', 'scope']], ['鎖了以後', ['move', 'gap', 'lsheet', 'tell']]],
    perm: [['排班身分', ['admin']]], base: [['機器人', ['ver', 'gname', 'use', 'cars', 'board', 'hide']]]
  };

  var ALSO = { rate: ['gate'] };   // 同一塊在兩頁都看得到：門檻在「報班」也在「倍率」

  /* 三組現成設定（簡單、標準、嚴格）：內容只有機器人那一份，頁面拿到資料時放進來；示範模式的由 helper-demo-texts.js 帶 */
  var PRE = {};

  /* 每一塊的預設值（恢復預設用；機器人有給 defaults 就用機器人的） */
  var DEF = {
    schedule_hidden_mode: 'off',
    'rules.runners_n': '2', 'rules.runners': [], 'rules.runner_hours': '', runner_self_signup: true, runner_same_slot: 'same', 'rules.p2_open': true, 'rules.cross_join': true,
    schedule_open: true, schedule_auto_confirm: true, signup_admin_only: false, signup_days_ahead: '', signup_channels: [], 'rules.day_start': 0, 'rules.cross_show': true,
    signup_close_hours: '1', signup_close_s6_hours: '2', cancel_lock_hours: '', max_consecutive_hours: '', max_hours_per_day: '', 'rules.term_max': 0, 'rules.rest_hours': 0,
    min_bonus_pusher: '', min_bonus_s6: '', 'rules.signup_min_power': 0, 'rules.stale_days': 0, slot_applicant_cap: '', one_car_per_hour: false, 'rules.signup_roles': [], 'rules.blocked': {}, 'rules.host_pick': [],
    'rules.priority': ['bonus', 'first'], seat_order: 'bonus', seat_run_first: true, 'rules.quota_s6': 0, 'rules.signup_min_bonus': 0, gsheet_lock_col: true, gsheet_dp_write: true, bonus_tie_step: '0.02', 'rules.fixed': [], s6_over_bonus: false, multi_open_policy: 'after', 'seat_align': true, 'rules.chain_min': 0, 'rules.chain_max': 0,
    'rules.wait_auto': true, 'rules.wait_notify': true, 'rules.wait_reply_min': 0, shortage_open_all: false, 'rules.relax_hours': 0, 'rules.car_min': {}, 'rules.resort': 'now', 'rules.resort_at': '20:00', 'rules.keep_manual': true, 'rules.resort_days': [],
    signup_lock_enabled: false, signup_lock_trigger_time: '23:00', signup_lock_target_day: 'tomorrow', signup_lock_target_range: '8-32', 'rules.lock_before': 0, auto_lock_full: true, schedule_never_lock: false, 'rules.lock_scope': 'slot', 'rules.lock_sched': true, 'rules.lock_self': 'relief',
    signup_lock_allow_shortage: true, 'rules.lock_fill': 'open', 'rules.lock_sheet': 'follow', 'rules.lock_notify': false, 'rules.unlock_notice': false, 'rules.unlock_reason': false, 'rules.lock_undo': true,
    reminder_enabled: true, reminder_lead_min: '10', reminder_mention: true, late_after: 0, handover: false, short_enabled: true, short_lead: 60, thanks_enabled: false, room_who: 'crew', room_expire: 300, room_anim: true, 'rules.rate_tip': false, 'rules.rate_tip_days': 14, 'rules.hours_s6_weight': 2, 'rules.hours_slot_weights': []
  };

  /* 互相衝突、會讓人意外的設定，當場說明。回 [{m: 模組 id, t: 一句話, bad: 是否擋下儲存}] */
  function conflicts(v) {
    var out = [], N = function (k) { return +v[k] || 0; };
    function add(m, t, bad) { out.push({ m: m, t: t, bad: !!bad }); }
    if (on(v.schedule_never_lock) && on(v.signup_lock_enabled)) add('auto', '「完全不鎖班」開著，每天固定時間也不會鎖');
    if (on(v.schedule_never_lock) && N('rules.lock_before')) add('auto', '「完全不鎖班」開著，開始前 ' + N('rules.lock_before') + ' 小時也不會鎖');
    if (on(v.schedule_never_lock) && on(v.auto_lock_full)) add('full', '「完全不鎖班」開著，坐滿也不會鎖');
    if (N('rules.chain_min') && N('rules.chain_max') && N('rules.chain_min') > N('rules.chain_max')) add('chain', '一段的最少比最多還長，改小一點', true);
    if (N('max_consecutive_hours') && N('rules.chain_min') > N('max_consecutive_hours')) add('chain', '一段至少 ' + N('rules.chain_min') + ' 小時，但最多只能連續 ' + N('max_consecutive_hours') + ' 小時，會沒有人能報', true);
    if (N('max_hours_per_day') && N('max_consecutive_hours') > N('max_hours_per_day')) add('hours', '一天的上限比連續上限短，會以一天的為準');
    if (N('signup_close_s6_hours') && N('signup_close_s6_hours') < N('signup_close_hours')) add('close', '有 S6 時的截止比一般還晚，會以一般的為準');
    if ((v['rules.priority'] || []).indexOf('fixed') >= 0 && !(v['rules.fixed'] || []).length) add('regular', '開了「固定班底優先」，但還沒選人');
    if (v['rules.resort'] === 'manual' && on(v['rules.wait_auto'])) add('when', '選了手動重排，候補仍會自動補上');
    var both = idsOf(v['rules.blocked']).filter(function (x) { return (v['rules.host_pick'] || []).indexOf(x) >= 0; });
    if (both.length) add('who', '有人同時在停報和指定名單，會以停報為準');
    if (on(v.signup_lock_enabled) && v.signup_lock_target_range != null && !rangeOk(v.signup_lock_target_range)) add('auto', '時段要像 8-32 這樣寫', true);
    var rh = v['rules.runner_hours']; if (rh && !hoursOk(rh)) add('rhour', '時段要像 20-24 或 22-02 這樣寫', true);
    var rn = v['rules.runners'] || []; if (rn.length > runs(v)) add('crew', '現在每台車只有' + NUM[runs(v)] + '位跑者，多選的不會排上');
    var sb = slotsBad(v['rules.hours_slot_weights']); if (sb) add('weight', sb, true);
    if (on(v.signup_admin_only) && v.schedule_auto_confirm === false) add('open', '只有管理員能報時，不需要再確認一次');
    return out;
  }
  function hoursOk(s) { return String(s).split(/[,，、\s]+/).filter(Boolean).every(function (q) { var m = /^(\d{1,2})\s*[-~]\s*(\d{1,2})$/.exec(q); return m && +m[1] <= 36 && +m[2] <= 48 && m[1] !== m[2]; }); }
  function rangeOk(s) { var m = /^\s*(\d{1,2})\s*[-~]\s*(\d{1,2})\s*$/.exec(String(s)); return !!m && +m[1] < +m[2] && +m[2] <= 48; }

  /* 欄位顯示：自動鎖班打開才露出時間與範圍；固定時間重排才要選時間 */
  function shown(k, v) {
    if (/^signup_lock_(trigger|target)/.test(k)) return on(v.signup_lock_enabled);
    if (k === 'rules.lock_before') return +v[k] > 0;
    if (k === 'rules.resort_at') return v['rules.resort'] === 'daily';
    return true;
  }

  /* 句子檢查（跟機器人 neko_texts.validate 同一套規則；機器人那邊會再查一次）。vars＝這句能用的變數、need＝一定要有的 */
  function checkText(x, vars, need) {
    var e = [], L = x.labels || {}, k, t = String(x.title || ''), d = String(x.body || ''), RE = /\{([^{}\n]+)\}/g, seen = {}, m;
    if (!t.trim()) e.push('標題不能空白');
    if (t.indexOf('\n') >= 0) e.push('標題只能有一行');
    if (t.length > 80) e.push('標題最多 80 字，現在 ' + t.length + ' 字');
    if (d.length > 800) e.push('內文最多 800 字，現在 ' + d.length + ' 字');
    for (k in L) {
      if (!String(L[k]).trim()) e.push('按鈕的字不能空白');
      else if (String(L[k]).length > 80) e.push('按鈕最多 80 字');
      else if (/[{}\n]/.test(L[k])) e.push('按鈕不能放變數或換行');
    }
    var s = t + '\n' + d, can = vars.length ? '，這句可以用：' + vars.map(function (q) { return '{' + q + '}'; }).join(' ') : '，這句沒有可以用的變數';
    while ((m = RE.exec(s))) if (vars.indexOf(m[1]) < 0 && !seen[m[1]]) { seen[m[1]] = 1; e.push('不認得 {' + m[1].slice(0, 20) + '}' + can); }
    if (/[{}｛｝]/.test(s.replace(RE, ''))) e.push('大括號要成對，像這樣寫：{時段}');
    (need || []).forEach(function (q) { if (s.indexOf('{' + q + '}') < 0) e.push('一定要留著 {' + q + '}'); });
    if (/@(everyone|here)|<@&/i.test(s)) e.push('不能標記所有人或身分組');
    return e;
  }

  /* 顏色：相對亮度與對比（WCAG），標題字色自動挑看得清楚的 */
  function lum(c) { var x = parseInt(String(c).slice(1), 16), a = [x >> 16 & 255, x >> 8 & 255, x & 255].map(function (q) { q /= 255; return q <= 0.03928 ? q / 12.92 : Math.pow((q + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }
  function contrast(a, c) { var x = lum(a), y = lum(c); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function inkOn(colors) { var d = 99, w = 99; (colors || ['#ffffff']).forEach(function (c) { d = Math.min(d, contrast('#70493f', c)); w = Math.min(w, contrast('#ffffff', c)); }); return d >= w ? { ink: '#70493f', ok: d >= 4.5 } : { ink: '#ffffff', ok: w >= 4.5 }; }

  /* 圖片風格。bg／accent／deco／radius 對應機器人的 style.base；文字下面一定有底色 */
  var LOOKS = [
    { id: 'pudding', name: '甜點奶油', bg: { type: 'gradient', colors: ['#fbe6dc', '#f9efd9', '#dfeaf4'], angle: 160 }, accent: '#b8452f', deco: 'duo', radius: 22, sam: ['#f8cdbd', '#f9e0a6', '#c9dcf3'] },
    { id: 'taro', name: '芋泥紫', bg: { type: 'gradient', colors: ['#eadff5', '#f7eefb'], angle: 160 }, accent: '#75539f', deco: 'duo', radius: 22, sam: ['#cdb6e8', '#f5cfdc', '#e4d8f5'] },
    { id: 'sea', name: '藍色晚風', bg: { type: 'gradient', colors: ['#d7e6f6', '#eef4fb'], angle: 170 }, accent: '#2f629f', deco: 'duo', radius: 18, sam: ['#b5d2ef', '#cfe6e8', '#ddd8f4'] },
    { id: 'berry', name: '莓果花園', bg: { type: 'gradient', colors: ['#fdeaf0', '#fbd9e2'], angle: 180 }, accent: '#b83e5c', deco: 'flower', radius: 26, sam: ['#f7b9c4', '#fbd3dc', '#f3dcbc'] },
    { id: 'soda', name: '薄荷汽水', bg: { type: 'gradient', colors: ['#e4f6f1', '#d3ebf3'], angle: 170 }, accent: '#23756b', deco: 'mix', radius: 20, sam: ['#a9dccf', '#b9deee', '#e3f0c9'] },
    { id: 'matcha', name: '抹茶', bg: { type: 'gradient', colors: ['#eef4e0', '#dce8c4'], angle: 180 }, accent: '#5a7030', deco: 'pudding', radius: 20, sam: ['#c3d79c', '#f5e6b4', '#dfeacb'] },
    { id: 'milk', name: '可可牛奶', bg: { type: 'gradient', colors: ['#f8ece0', '#ecd9c6'], angle: 180 }, accent: '#9a4f2c', deco: 'mix', radius: 20, sam: ['#dcb898', '#f3dcbc', '#f8ece0'] },
    { id: 'peach', name: '蜜桃', bg: { type: 'gradient', colors: ['#ffeadd', '#ffdcd3', '#fdf1dc'], angle: 150 }, accent: '#b0452f', deco: 'cake', radius: 26, sam: ['#fbc4ae', '#fbdba6', '#f7cdd3'] },
    { id: 'paper', name: '乾淨白紙', bg: { type: 'color', colors: ['#fffdf8'], angle: 180 }, accent: '#a4503a', deco: 'none', radius: 12, sam: ['#f3e8d8', '#eadfce', '#f8f2e8'] }
  ];
  var RIMS = [['petal', '花角'], ['lace', '蕾絲'], ['double', '雙線'], ['none', '不要']];
  var KINDS = [['schedule', '班表'], ['mine', '我的班表'], ['callout', '喊班'], ['shortage', '缺人'], ['room', '房號'], ['signup', '報班成功'], ['thanks', '下班感謝'], ['hours', '時數排行']];
  var DECOS = [['duo', 'KAITO 與冬彌'], ['mix', '甜點和花'], ['pudding', '布丁'], ['cake', '芋泥蛋糕'], ['flower', '花'], ['none', '不要裝飾']];
  var SLOTS = { bg: { name: '背景', r: 3 / 4, w: 1200 }, banner: { name: '橫幅', r: 4, w: 1200 }, footer: { name: '頁尾圖', r: 4, w: 1200 }, logo: { name: '標誌', r: 1, w: 400 }, empty: { name: '空位圖', r: 1, w: 300 }, avatar: { name: '頭像', r: 1, w: 300 }, frame: { name: '相框圖', r: 940 / 530, w: 940 }, sign: { name: '簽名圖', r: 0, w: 600 }, sticker: { name: '貼圖', r: 0, w: 500 }, ask: { name: '「要換房嗎」動圖', r: 0, w: 0 }, done: { name: '「換好了」動圖', r: 0, w: 0 } };
  /* 檔案格式看內容，不看副檔名 */
  function sniff(a) {
    if (a[0] === 0x89 && a[1] === 0x50 && a[2] === 0x4e && a[3] === 0x47) return 'image/png';
    if (a[0] === 0xff && a[1] === 0xd8 && a[2] === 0xff) return 'image/jpeg';
    if (a[0] === 0x47 && a[1] === 0x49 && a[2] === 0x46 && a[3] === 0x38) return 'image/gif';
    if (a[0] === 0x52 && a[1] === 0x49 && a[2] === 0x46 && a[3] === 0x46 && a[8] === 0x57 && a[9] === 0x45 && a[10] === 0x42 && a[11] === 0x50) return 'image/webp';
    return '';
  }
  var MAX_FILE = 8000000, CHUNK = 135000;   // 135000 位元組＝180000 個 base64 字；最多 60 段
  function same(a, c) { return JSON.stringify(a === undefined ? null : a) === JSON.stringify(c === undefined ? null : c); }
  function fields(m) { return (m.sw ? [m.sw] : []).concat(m.f.map(function (x) { return x.k; })); }
  function keys() { var o = {}; MODS.forEach(function (m) { fields(m).forEach(function (k) { o[k] = 1; }); }); return Object.keys(o); }
  function find(id) { return MODS.filter(function (m) { return m.id === id; })[0]; }
  /* 匯入檔：只收認得的鍵、型別要跟目前的一樣；頻道、身分組、名單換一個伺服器就沒意義，不匯入 */
  function importOf(d, cur) {
    var out = {}, skip = 0, T = {};
    MODS.forEach(function (m) { if (m.sw) T[m.sw] = 'bool'; m.f.forEach(function (x) { T[x.k] = x.t; }); });
    var v = d && d.kind === 'helper-settings' && d.values;
    if (!v || typeof v !== 'object') return null;
    for (var k in v) {
      if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
      if (!T[k] || !(k in cur) || /^(ch|chs|role|roles|people|crew)$/.test(T[k]) || k === 'enabled' || typeOf(v[k]) !== typeOf(DEF[k] !== undefined ? DEF[k] : cur[k])) { skip++; continue; }
      out[k] = v[k];
    }
    return { values: out, skip: skip };
  }
  /* 設定值給人看的樣子（紀錄用）。L＝頻道、身分組、成員的名字 */
  function defOf(k) { for (var i = 0; i < MODS.length; i++) { var m = MODS[i]; for (var j = 0; j < m.f.length; j++) if (m.f[j].k === k) return m.f[j]; if (m.sw === k) return { k: k, l: m.name, t: 'bool' }; } return null; }
  function nameOf(k, v) { if (k === 'signup_lock_enabled') return '每天固定時間鎖班'; if (k === 'rules.priority') return '先後順序'; var x = defOf(k); return x ? typeof x.l === 'function' ? x.l(v || {}) : x.l : k; }
  function shownAs(k, v, L) {
    var x = defOf(k) || { t: '' }, who = function (f, a) { a = a.map(function (i) { return L && L[f](i) || '找不到的'; }); return a.length > 3 ? a.slice(0, 3).join('、') + '等 ' + a.length + ' 個' : a.join('、') || '沒選'; }, o;
    if (typeof v === 'boolean' && x.t !== 'pick') return v ? '開' : '關';
    if (x.t === 'pick' || x.t === 'sel') { o = x.o.filter(function (q) { return String(q[0]) === String(v == null ? '' : v); })[0]; return o ? o[1] : String(v); }
    if (x.t === 'num') return !+v && x.z ? x.z : (+v || 0) + (x.u ? ' ' + x.u : '');
    if (x.t === 'ch' || x.t === 'role') return who(x.t, v ? [v] : []);
    if (x.t === 'chs' || x.t === 'roles') return who(x.t.slice(0, -1), idsOf(v));
    if (x.t === 'people' || x.t === 'crew') return who('who', idsOf(v));
    if (x.t === 'order') return (v || []).map(function (q) { return PRIO[q] || q; }).join('、') || '照原本的';
    if (x.t === 'week') return (v || []).map(function (d) { return '一二三四五六日'.charAt(d); }).join('、') || '每天';
    if (x.t === 'slots') return slotsSum(v).join('、') || '沒設（全部 ×1）';
    if (x.t === 'map') return Object.keys(v || {}).filter(function (q) { return +v[q]; }).map(function (q) { return q + ' ' + v[q]; }).join('、') || '都一樣';
    return v == null || v === '' ? '沒寫' : String(v);
  }
  /* 改了什麼：[{name, from, to}]，只列真的不一樣的 */
  function changes(a, c, L) { return Object.keys(c).filter(function (k) { return !same(a[k], c[k]); }).map(function (k) { return { name: nameOf(k, c), from: shownAs(k, a[k], L), to: shownAs(k, c[k], L) }; }); }
  function typeOf(x) { return x == null ? 'null' : Array.isArray(x) ? 'array' : typeof x; }

  root.HelperMods = { NAV: NAV, GROUPS: GROUPS, ALSO: ALSO, changes: changes, lockBy: lockBy, RIMS: RIMS, two: two, runs: runs, NUM: NUM, pushers: pushers, s6at: s6at, hoursOk: hoursOk, MODS: MODS, SECS: SECS, PRE: PRE, DEF: DEF, PRIO: PRIO, LOOKS: LOOKS, KINDS: KINDS, DECOS: DECOS, SLOTS: SLOTS, MAX_FILE: MAX_FILE, CHUNK: CHUNK,
    conflicts: conflicts, shown: shown, checkText: checkText, contrast: contrast, inkOn: inkOn, sniff: sniff, same: same, fields: fields, keys: keys, find: find, importOf: importOf, rangeOk: rangeOk, slotsBad: slotsBad, slotsClean: slotsClean, slotSpan: slotSpan, weightSum: weightSum };
})(typeof window !== 'undefined' ? window : globalThis);
