/* 小幫手設定頁的示範模式（?demo=1）：假資料，完全不連網；?demo=member 看成員的畫面，?demo=qq 看 QQ 群的畫面（還沒佈置過，會先問幾題），?demo=pig 看豬圈版（加 &member=1 看成員的）。測試也用這支。
   回應的形狀跟正式 API 相同（GET /api/neko、POST /api/neko 的各個 action）。 */
(function (root) {
  'use strict';
  function cp(x) { return JSON.parse(JSON.stringify(x)); }
  if (root.HelperMods && root.HelperDemoTexts) root.HelperMods.PRE = cp(root.HelperDemoTexts.presets);
  /* QQ 群真的有的設定（機器人 neko_qq_web.py 的 rule_keys 加上版本、群名、幾台車），示範只列這些 */
  var QK = 'auto_lock_full bonus_tie_step cancel_lock_hours cars_enabled gsheet_lock_col max_consecutive_hours max_hours_per_day min_bonus_pusher min_bonus_s6 multi_open_policy one_car_per_hour qq_bot_style qq_bot_title rules.runners_n runner_same_slot runner_self_signup s6_over_bonus schedule_auto_confirm schedule_never_lock schedule_open seat_align seat_order seat_run_first shortage_open_all signup_admin_only signup_close_hours signup_close_s6_hours signup_days_ahead signup_lock_allow_shortage signup_lock_enabled signup_lock_target_day signup_lock_target_range signup_lock_trigger_time slot_applicant_cap rules.hours_s6_weight rules.hours_slot_weights'.split(' ');
  /* QQ 群的示範句子（完整的在機器人那邊） */
  var QT = { sample: { '昵称': 'Aoi', '日期': '12/31（四）', '时段': '20-22', '座位': 'P3', '缺额': '2', '顺位': '1', '新房号': '54321', '旧房号': '12345' }, rows: [
    ['ok', '', '报班的人', '报班成功', '报班成功', '{昵称}，{日期} {时段}，座位 {座位}', [['b', '看班表', 'p'], ['m', '我的班', 'n']], ['昵称', '日期', '时段', '座位'], []],
    ['ok_wait', '', '报班的人', '都排进候补', '先帮你排候补', '{昵称}，{日期} {时段}，候补第 {顺位} 位\n有人取消会照顺序补上', [], ['昵称', '日期', '时段', '顺位'], []],
    ['cancel', '', '取消的人', '取消好了', '取消好了', '{昵称}，{日期} {时段}\n下次有空再来噗', [], ['昵称', '日期', '时段'], []],
    ['board', '', '群里', '查班表，还有缺', '{日期} 班表', '还缺 {缺额} 格，有空来帮忙推一下噗', [['h', '我要报', 'g']], ['日期', '缺额'], []],
    ['room_ask', '', '管理员', '管理员打了新房号', '要换房吗', '把房号换成 {新房号}，现在是 {旧房号}', [['y', '换', 'g'], ['n', '先不换', 'n']], ['新房号', '旧房号'], ['新房号']],
    ['call', '', '这一班的人', '上班提醒', '准备上车啰', '{时段} 的朋友，房号 {新房号}', [['here', '我到了', 'g']], ['时段', '新房号'], []]] };
  /* 每位角色最近的四張限定卡：角色:卡號.種類.素材號.只有一張圖 */
  var MORE = '1:1147.0.042.0 1189.3.043.0 1290.0.047.0 1375.0.050.0|2:1127.0.045.0 1190.3.048.0 1255.0.049.0 1289.0.051.0|3:1024.0.041.0 1144.4.044.0 1191.3.045.0 1291.0.050.0|4:1146.0.046.0 1192.3.047.0 1243.2.049.0 1307.4.052.0|5:933.0.037.0 1218.3.046.0 1252.4.047.0 1309.0.050.0|6:1057.4.041.0 1219.3.047.0 1256.0.048.0 1376.0.053.0|7:968.0.037.0 1007.0.038.0 1060.0.040.0 1220.3.047.0|8:970.0.036.0 1104.0.042.0 1221.3.046.0 1361.4.052.0|9:951.0.037.0 1151.3.044.0 1180.0.045.0 1244.2.047.0|10:1058.4.040.0 1152.3.043.0 1213.0.046.0 1254.0.048.0|11:1115.2.045.0 1153.3.046.0 1253.4.049.0 1328.0.053.0|13:1169.3.045.0 1197.0.047.0 1229.0.048.0 1327.0.051.0|14:1170.3.045.0 1230.0.047.0 1308.4.052.0 1377.0.055.0|15:1171.3.044.0 1198.0.045.0 1245.2.048.0 1364.0.051.0|16:1172.3.045.0 1196.0.047.0 1231.0.048.0 1363.0.053.0|17:1163.0.045.0 1185.3.046.0 1273.0.048.0 1378.0.053.0|18:1105.0.043.0 1162.0.045.0 1186.3.046.0 1362.4.053.0|19:1039.0.040.0 1187.3.046.0 1194.4.047.0 1272.0.049.0|20:1040.0.039.0 1188.3.045.0 1257.0.049.0 1329.0.051.0|21:1182.0.055.0 1235.3.058.0 1242.2.059.0 1374.0.063.0|22:1004.4.039.0 1129.0.044.0 1236.3.048.0 1311.0.051.0|23:981.3.039.0 1106.0.045.0 1164.0.047.0 1237.3.049.0|24:982.3.040.0 1145.4.046.0 1215.0.048.0 1238.3.049.0|25:983.3.039.0 1041.0.042.0 1239.3.048.0 1365.0.054.0';
  /* 豬圈的示範：名字一律 Aoi；由豬圈負責時，句子也換成豬圈的說法 */
  function pigged(x, pig) { if (x === undefined) return x; var s = JSON.stringify(x).replace(/小海|阿月|星野|米糕|小滿|柚子|白川/g, 'Aoi'); if (pig) s = s.replace(/小幫手/g, '豬圈').replace(/徵貓中/g, '徵豬中').replace(/喵嗚|喵/g, '噗'); return JSON.parse(s); }
  root.HelperDemo = function (who) {
    var PIG = /^pig/.test(who), mem = who === 'member' || who === 'pig-member', bot = { owner: 'pig', want: 'pig', options: [{ id: 'old', name: '原有機器人', in_guild: false, online: true }, { id: 'cat', name: '小幫手', in_guild: true, online: true }, { id: 'pig', name: '豬圈', in_guild: true, online: true }] };
    var QQ = who === 'qq', M = root.HelperMods, T = QQ ? QT : root.HelperDemoTexts || { rows: [], sample: {} };
    var ST = { p: 'primary', n: 'secondary', g: 'success', r: 'danger' };
    var values = cp(M.DEF), k, q0 = M.PRE.normal.v, hist = [], sid = 0, ups = {}, texts, dryV = null;
    var add = { signup_channels: ['101'], reminder_channel: '102', thanks_channel_id: '102', main_car_channel: '103', plate_channel: null, board_channel: '104', admin_notify_channel: '105', scheduler_role_on: true, scheduler_role: '201', registered_role: null, cars_enabled: 1, 'rules.car_min': { '蝦': 0, '龍': 0 }, signup_days_ahead: '3', min_bonus_pusher: '3.8', min_bonus_s6: '3.8', 'rules.runners': ['p1', 'p2'], 'rules.runner_hours': '20-28', 'rules.fixed': ['p3'] };
    for (k in q0) values[k] = cp(q0[k]);
    values['rules.hours_slot_weights'] = [{ from: 0, to: 8, w: 1.5 }];   // 示範：凌晨的班多算一點
    for (k in add) values[k] = add[k];
    if (QQ) { values.qq_bot_style = 'neko'; values.qq_bot_title = ''; values['rules.runners_n'] = '1'; for (k in values) if (QK.indexOf(k) < 0) delete values[k]; }
    if (PIG) { values['rules.runners_n'] = '1'; values['rules.runners'] = ['p1']; }
    var people = [['p1', '小海'], ['p2', '阿月'], ['p3', '星野'], ['p4', '米糕'], ['p5', '小滿'], ['p6', '柚子'], ['p7', '白川']].map(function (x) { return { uid: x[0], name: QQ ? 'Aoi' : x[1], color: '' }; });
    texts = T.rows.map(function (r) {
      return { key: r[0], kind: r[1], who: r[2], when: r[3], vars: r[7], required: r[8], custom: null,
        'default': { title: r[4], body: r[5], buttons: r[6].map(function (b) { return { id: b[0], label: b[1], style: ST[b[2]] }; }) } };
    });
    function frames() { return { on: true, left: { chara: 26, mode: 'rotate', pick: [], card: 1428, after: true, x: 50, y: 40, sign: 'image', text: '', asset: '' }, right: { chara: 12, mode: 'rotate', pick: [], card: 1430, after: true, x: 50, y: 40, sign: 'image', text: '', asset: '' } }; }
    var DB = { bg: cp(M.LOOKS[0].bg), accent: M.LOOKS[0].accent, radius: 22, font: 'neko', deco: 'duo', deco_items: [], chara: [26, 12], banner: '', footer: '', logo: '', empty: '', empty_text: '徵貓中', cell: { frame: 'petal', weight: 1, depth: 1 }, runner_colors: ['#b4c5f3', '#b3e0f5'], anim: { on: true, chara: [26, 12], ask: '', done: '', ask_text: '要換成這間嗎', open_text: '要開這間嗎', done_text: '換好囉', opened_text: '開好囉' }, title: '', frames: frames() };
    if (QQ) { DB.bg = { type: 'color', colors: ['#fffaf2'], angle: 180, asset: '', blur: 0, dim: 0 }; DB.deco = 'none'; DB.chara = []; DB.empty_text = '征猪中'; DB.frames.on = false; DB.frames.left.chara = 21; DB.frames.left.card = 1182; DB.frames.right.chara = 24; DB.frames.right.card = 982; DB.pig_amt = 3; DB.pigs = []; DB.color = ''; delete DB.anim; }
    var styles = {}; function wear(id) { styles[bot.want] = style; bot.owner = bot.want = id; style = styles[id] || (styles[id] = { look: { done: true, from: 'old' }, base: cp(DB), per: {}, assets: {}, me: cp(style.me) }); }
    function pigDB() { var d = cp(DB); d.bg = { type: 'color', colors: ['#fffaf2'], angle: 180, asset: '', blur: 0, dim: 0 }; d.deco = 'none'; d.chara = []; d.empty_text = '徵豬中'; d.frames.on = false; d.frames.left.chara = 21; d.frames.left.card = 1182; d.frames.right.chara = 24; d.frames.right.card = 982; d.pig_amt = 3; d.pigs = []; d.color = ''; return d; }
    var style = PIG ? { look: { done: false, from: '' }, kinds: ['schedule', 'mine', 'callout', 'shortage', 'room', 'signup'], preview_kinds: ['schedule', 'mine', 'signup', 'shortage', 'room', 'callout', 'thanks', 'hours', 'rank', 'myrank', 'detail', 'border', 'trend', 'help'], base: pigDB(), per: {}, assets: {}, me: { color: '#f8cdbd', avatar: '', remind: { lead: 10, how: 'ping' } } } : { look: { done: !QQ, from: QQ ? '' : 'old' }, base: cp(DB), per: {}, assets: {}, me: { color: '#f8cdbd', avatar: '', remind: { lead: 10, how: 'ping' } } };
    var sheet = { sheet_id: 'demo-sheet-for-preview-only-0000000000000000', name: '示範班表', service_email: 'helper@example.invalid', auto: true, last: '剛剛', err: '', two: false, two_ok: true };
    if (PIG) setSrc('demo-other-sheet-for-preview-only-00000000000000', false);   // 豬圈版的示範：接了對方的班表、還沒決定要不要以它為準
    var CK = ['期間限定', '彩FES', '聯動', '團體活動', 'BLOOM FES'];
    function cards() {
      return [[227, 12, 0, 0, '010'], [339, 26, 2, 0, '013'], [403, 12, 1, 0, '015'], [407, 26, 0, 0, '016'], [477, 12, 0, 0, '019'], [600, 12, 0, 0, '023'], [602, 26, 0, 0, '024'], [761, 26, 1, 0, '032'], [804, 12, 2, 0, '030'], [826, 26, 2, 1, '033'], [851, 12, 3, 0, '031'], [900, 26, 0, 0, '039'], [917, 12, 0, 0, '034'], [984, 26, 3, 0, '041'], [1008, 12, 0, 0, '038'], [1061, 26, 0, 0, '044'], [1081, 12, 2, 1, '042'], [1095, 26, 2, 1, '045'], [1116, 12, 2, 0, '043'], [1120, 26, 2, 1, '046'], [1154, 12, 3, 0, '044'], [1181, 12, 0, 0, '046'], [1195, 26, 4, 0, '049'], [1214, 12, 0, 0, '047'], [1240, 26, 3, 0, '051'], [1274, 26, 0, 0, '052'], [1310, 12, 0, 0, '049'], [1401, 26, 0, 0, '057'], [1415, 12, 4, 0, '055'], [1428, 26, 0, 0, '058'], [1430, 12, 0, 0, '056'], [1454, 26, 0, 0, '060'], [1501, 12, 0, 0, '058']]
        .map(function (c) { return { id: c[0], chara: c[1], kind: CK[c[2]], both: !c[3], abn: 'res0' + c[1] + '_no' + c[4], thumb: '' }; }).concat(MORE.split('|').reduce(function (a, g) { var c = +g.split(':')[0]; g.split(':')[1].split(' ').forEach(function (x) { x = x.split('.'); a.push({ id: +x[0], chara: c, kind: CK[x[1]], both: x[3] !== '1', abn: 'res0' + (c < 10 ? '0' : '') + c + '_no' + x[2], thumb: '' }); }); return a; }, []));
    }
    function setSrc(id, adopted) {
      if (!id) { ['src_id', 'src_url', 'src_last', 'src_err', 'src_hint', 'perm', 'adopted', 'status'].forEach(function (q) { delete sheet[q]; }); sheet.two = false; return; }
      sheet.two = true; sheet.src_id = id; sheet.src_url = /^https:\/\/docs\.google\.com\//.test(id) ? id : 'https://docs.google.com/spreadsheets/d/' + id + '/edit'; sheet.src_last = adopted ? '剛剛' : ''; sheet.src_err = ''; sheet.src_hint = '';
      sheet.perm = '對方的表：小幫手只讀、一格都不寫，給「檢視者」就可以。自己的表：小幫手會寫，要給「編輯者」'; sheet.adopted = !!adopted; sheet.status = { two: { adopted: !!adopted } };
    }
    /* 功能開關（豬圈負責的伺服器才有）：缺人通知、下班感謝跟設定裡的是同一個開關；小遊戲要先開小豬養成 */
    var FM = [['signup', '報班排班', '想推哪一段就報哪一段', ['/報班', '/班表', '/排班']], ['room', '換房號', '貼上房號，大家就知道去哪一間', ['/房號']], ['callout', '喊班提醒', '快上班時叫人', ['/喊班']],
      ['short', '缺人通知', '快開始還缺人，會在頻道問誰有空', []], ['rank', '排名查詢', '查活動排名和榜線', ['/排名', '/榜線']], ['farm', '小豬養成', '推車的時數會把小豬養大', ['/小豬', '/餵豬']],
      ['games', '小遊戲', '抽運勢、猜歌', ['/運勢', '/猜歌']], ['card', '名片', '一張圖看倍率、時數和小豬', []], ['sheet', '試算表同步', '班表和試算表自動對齊', []], ['thanks', '下班感謝', '下班時謝謝大家，順便記時數', []]];
    var fm = { signup: true, room: true, callout: true, rank: true, farm: false, games: false, card: true };
    function fmOn(id) { return id === 'short' ? values.short_enabled !== false : id === 'thanks' ? values.thanks_enabled === true : id === 'sheet' ? !!(sheet.two || (sheet.sheet_id && sheet.auto)) : !!fm[id]; }
    function fmCan(id) { return id === 'sheet' && !sheet.sheet_id && !sheet.two ? '還沒接試算表' : ''; }
    function mods() { return FM.map(function (x) { var why = fmCan(x[0]); return { id: x[0], name: x[1], desc: x[2], on: fmOn(x[0]), 'default': !/^(farm|games|sheet)$/.test(x[0]), can: !why, note: why || (x[0] === 'games' && !fmOn('farm') && !fmOn('games') ? '要先開小豬養成' : ''), commands: x[3] }; }); }
    function flags() { var o = {}; FM.forEach(function (x) { o[x[0]] = fmOn(x[0]); }); return o; }
    function note(what, before, items) { hist.unshift({ id: 'h' + (++sid), at: Date.now(), who: '我自己', what: what, items: items || null, undo: before ? { v: before } : null }); }
    function nm(L) { return function (id) { var x = L.filter(function (q) { return String(q.id || q.uid) === String(id); })[0]; return x ? x.name : ''; }; }
    var CH = [{ id: '101', name: '報班' }, { id: '102', name: '喊班' }, { id: '103', name: '房號' }, { id: '104', name: '班表' }, { id: '105', name: '管理' }], RO = [{ id: '201', name: '排班' }, { id: '202', name: '推手' }], LK = { ch: nm(CH), role: nm(RO), who: nm(people) };
    /* 紀錄寫出每一項的名稱和前後值，沒有真的變就不記 */
    function noteV(old, head) { var now = {}; for (var q in old) now[q] = values[q]; var L = M.changes(old, now, LK); if (L.length) note(head || '', cp(old), L); }
    var SF = { bg: '背景', accent: '主色', radius: '圓角', deco: '裝飾', deco_items: '貼圖', cell: '格子邊框', frames: '相框', anim: '換房動畫', banner: '橫幅', footer: '頁尾圖', logo: '標誌', empty: '空位圖', empty_text: '空位的字', title: '圖上的標題' };
    function kn(k) { return (M.KINDS.filter(function (x) { return x[0] === k; })[0] || ['', '全部'])[1]; }
    note('', null, [QQ ? { name: '開始前多久截止', from: '2', to: '1' } : { name: '提前幾分鐘', from: '15', to: '10' }]);
    hist[0].at -= 86400000; hist[0].who = QQ ? 'Aoi' : '阿月';
    function err(s, m, x) { var e = { status: s, code: '', msg: m, body: x || {} }; throw e; }
    function merge(o, d) { for (var q in d) { if (d[q] && typeof d[q] === 'object' && !Array.isArray(d[q]) && o[q] && typeof o[q] === 'object') merge(o[q], d[q]); else o[q] = cp(d[q]); } return o; }
    function fresh() { var o = cp(style); o.effective = {}; return o; }
    var A = {
      set: function (b) { if (!(b.key in values)) err(400, '沒有這個設定'); var old = {}; old[b.key] = cp(values[b.key]); values[b.key] = b.value; noteV(old); return { ok: true, key: b.key, value: b.value }; },
      /* 時數加權照機器人的規則檢查；存下來的會整理過（×1 的段不留），整理後的放在 fixed */
      set_many: function (b) {
        var old = {}, rej = {}, fixed = {}, v, e;
        for (var q in b.values) {
          v = b.values[q]; if (!(q in values)) { rej[q] = '沒有這個設定'; continue; }
          if (q === 'rules.hours_s6_weight' && !(+v >= 1 && +v <= 3)) { rej[q] = '「S6 時數倍率」要在 1 到 3 之間'; continue; }
          if (q === 'rules.hours_slot_weights') { e = M.slotsBad(v); if (e) { rej[q] = e; continue; } v = M.slotsClean(v); if (!M.same(v, b.values[q])) fixed[q] = cp(v); }
          old[q] = cp(values[q]); values[q] = v;
        }
        noteV(old); return { ok: true, values: cp(values), rejected: rej, fixed: fixed };
      },
      text: function (b) { var t = texts.filter(function (x) { return x.key === b.key; })[0]; if (!t) err(404, '找不到這一句'); var e = M.checkText(b.text, t.vars, t.required); if (e.length) err(400, e[0], { errors: e }); t.custom = cp(b.text); note('改了句子「' + t.when + '」'); return { ok: true }; },
      text_reset: function (b) { texts.forEach(function (t) { if (b.all || t.key === b.key) t.custom = null; }); note(b.all ? '所有句子恢復預設' : '句子「' + (texts.filter(function (x) { return x.key === b.key; })[0] || {}).when + '」恢復預設'); return { ok: true }; },
      style: function (b) { var o = b.kind ? style.per[b.kind] || {} : style.base, w = Object.keys(b.data).filter(function (q) { return SF[q] && !M.same(o[q], b.data[q]); }).map(function (q) { return SF[q]; }); if (b.kind) { style.per[b.kind] = merge(b.replace ? {} : style.per[b.kind] || {}, b.data); } else { merge(style.base, b.data); if (b.all) style.per = {}; } if (w.length) note('圖片（' + kn(b.kind) + '）改了' + w.join('、')); return { ok: true, style: fresh() }; },
      look_apply: function (b) { style.base = cp(b.data); style.per = {}; style.look = { done: true, from: 'ask' }; note('重新佈置了圖片'); return { ok: true, style: fresh() }; },
      style_reset: function (b) { var pg = PIG && bot.want === 'pig'; if ((QQ || pg) && !b.kind) style.look = { done: false, from: '' }; if (b.kind) delete style.per[b.kind]; else { style.base = pg ? pigDB() : cp(DB); style.per = {}; } note('圖片（' + kn(b.kind) + '）恢復預設'); return { ok: true, style: fresh() }; },
      chunk: function (b) {
        var u = ups[b.up] = ups[b.up] || []; u[b.i] = b.data; var c = u.filter(function (x) { return x != null; }).length; if (c < b.n) return { ok: true, got: c, n: b.n };
        delete ups[b.up]; var id = 'a' + (++sid), raw = u.join(''), mt = /^R0lG/.test(raw) ? 'image/gif' : /^iVBO/.test(raw) ? 'image/png' : /^UklG/.test(raw) ? 'image/webp' : 'image/jpeg';
        style.assets[id] = { slot: b.slot, name: b.name, bytes: Math.round(raw.length * 0.75), preview: 'data:' + mt + ';base64,' + raw }; return { ok: true, asset: id, style: fresh() };
      },
      asset_del: function (b) { delete style.assets[b.id]; return { ok: true, style: fresh() }; },
      preview: function () { err(400, '示範模式沒有連到機器人，上面的預覽就是大概的樣子'); },
      me: function (b) { ['color', 'avatar', 'remind'].forEach(function (q) { if (b[q] !== undefined) style.me[q] = b[q]; }); return { ok: true, me: cp(style.me) }; },
      member: function (b) { people.forEach(function (x) { if (x.uid === b.uid && b.color !== undefined) x.color = b.color; }); return { ok: true }; },
      /* 試算表：自己的表（sheet_id）＋對方的班表（src_id）。兩格一起檢查，任何一格不過就兩張都不改 */
      sheet: function (b) {
        var RE = /docs\.google\.com\/spreadsheets\/d\/|^[\w-]{20,}$/, idOf = function (x) { return (/\/d\/([\w-]+)/.exec(x) || ['', x])[1]; }, own, src;
        if (b['do'] === 'config') {
          own = b.sheet_id !== undefined ? b.sheet_id : sheet.sheet_id; src = b.src_id !== undefined ? b.src_id : sheet.src_id || '';
          if (b.sheet_id && !RE.test(b.sheet_id)) err(400, '連結開頭應該是 docs.google.com/spreadsheets');
          if (b.src_id && !RE.test(b.src_id)) err(400, '對方的表：連結開頭應該是 docs.google.com/spreadsheets');
          if (own && src && idOf(own) === idOf(src)) err(400, '對方的表：兩張不能填同一張');
          if (b.sheet_id !== undefined) { sheet.sheet_id = b.sheet_id; sheet.name = b.sheet_id ? '示範班表' : ''; sheet.last = b.sheet_id ? '剛剛' : ''; }
          if (b.src_id !== undefined) setSrc(b.src_id, false);
          if (b.auto !== undefined) sheet.auto = b.auto;
        }
        if (b['do'] !== 'config' && !sheet.sheet_id && !sheet.two) err(400, '還沒貼上試算表連結');
        if (b['do'] === 'sync') {
          if (sheet.two && b.mode === 'bot') err(400, '接了對方的班表時，班表以對方的表為準，不能用小幫手的班表蓋過去', { code: 'two_mode' });
          if (sheet.two && b.mode === 'sheet') { sheet.adopted = true; sheet.status.two.adopted = true; note('改成以對方的班表為準'); }
          if (sheet.sheet_id) sheet.last = '剛剛'; if (sheet.two) sheet.src_last = '剛剛';
        }
        return { ok: true, msg: b['do'] === 'check' ? (sheet.two ? '對方的班表讀得到（只讀）；自己的表讀得到，也能編輯' : '讀得到，也能編輯') : b['do'] === 'sync' && sheet.two && !sheet.adopted ? '讀到對方的班表了，還在等你決定要不要以它為準' : '好了', sheet: cp(sheet) };
      },
      mod: function (b) {
        var x = FM.filter(function (q) { return q[0] === b.key; })[0], bad = '', id = b.key;
        if (!PIG || bot.want !== 'pig') err(409, '功能開關只有豬圈負責的伺服器能用'); if (!x || typeof b.value !== 'boolean') err(400, '沒有這個功能，或開關不是開／關');
        if (b.value && fmCan(id)) bad = fmCan(id); else if (id === 'games' && b.value && !fmOn('farm')) bad = '要先開小豬養成';
        else if (id === 'short') values.short_enabled = b.value; else if (id === 'thanks') values.thanks_enabled = b.value; else if (id === 'sheet') sheet.auto = b.value; else { fm[id] = b.value; if (id === 'farm' && !b.value) fm.games = false; }
        if (!bad) note('功能開關：' + x[1] + (b.value ? ' 打開' : ' 關掉'));
        var r = { ok: !bad, mods: mods(), features: flags(), skipped: bad ? [{ id: id, why: bad }] : [] }; if (bad) r.error = x[1] + '：' + bad; return r;
      },
      test: function () { return { ok: true }; },
      owner: function (b) { var o = PIG && bot.options.filter(function (x) { return x.id === b.value; })[0]; if (!o) err(400, '沒有這個選項'); if (!o.in_guild) err(409, o.name + '不在這個伺服器，先把牠邀進來'); wear(o.id); note('改由' + o.name + '負責'); return { ok: true, skin: o.id, bot: cp(bot) }; },
      dry: function (b) {
        dryV = b.values;
        var R = [['P1', '小海', '跑者']];
        if (!M.two(b.values)) return { ok: true, token: 'demo', moved: 2, notes: ['用今天的報名資料試排，跑者不參加比較'], rows: [   // 一位跑者：S6 坐 P2，推手 P2～P5
          { date: '12/31（四）', hour: '20-21', seats: R.concat([['P2', '星野', 'S6，倍率 3.88'], ['P3', '米糕', '倍率 3.86'], ['P4', '小滿', '倍率 3.84'], ['P5', '柚子', '倍率 3.81']]) },
          { date: '12/31（四）', hour: '21-22', seats: R.concat([['P2', '星野', 'S6，倍率 3.88'], ['P3', '白川', '跟下一段連著坐', '米糕'], ['P4', '小滿', '倍率 3.84'], ['P5', '柚子', '倍率 3.81']]), wait: ['米糕'] },
          { date: '1/1（五）', hour: '00-01', seats: R.concat([['P2', '柚子', 'S6，倍率 3.81'], ['P3', '白川', '跟上一段連著坐'], ['P4', '小滿', '倍率 3.84'], ['P5', '', '沒有人報', '星野']]) }] };
        R.push(['P2', '阿月', '跑者']);
        return { ok: true, token: 'demo', moved: 2, notes: ['用今天的報名資料試排，跑者不參加比較'], rows: [
          { date: '12/31（四）', hour: '20-21', seats: R.concat([['P3', '星野', 'S6，倍率 3.88'], ['P4', '米糕', '倍率 3.86'], ['P5', '小滿', '倍率 3.84']]) },
          { date: '12/31（四）', hour: '21-22', seats: R.concat([['P3', '星野', 'S6，倍率 3.88'], ['P4', '白川', '跟下一段連著坐', '米糕'], ['P5', '小滿', '倍率 3.84']]), wait: ['米糕'] },
          { date: '1/1（五）', hour: '00-01', seats: R.concat([['P3', '柚子', 'S6，倍率 3.81'], ['P4', '白川', '跟上一段連著坐'], ['P5', '', '沒有人報', '星野']]) }] };
      },
      dry_apply: function () { var old = cp(values); for (var q in dryV) values[q] = dryV[q]; note('套用試排結果', old, M.changes(old, values, LK)); return { ok: true, values: cp(values), undo: hist[0].id }; },
      undo: function (b) { var h = hist.filter(function (x) { return x.id === b.id; })[0]; if (!h || !h.undo) err(409, '之後又有人改過，不能復原了'); for (var q in h.undo.v) values[q] = h.undo.v[q]; h.undo = null; note('復原：' + (h.what || h.items.map(function (x) { return x.name; }).slice(0, 2).join('、') + (h.items.length > 2 ? '等 ' + h.items.length + ' 項' : ''))); return { ok: true, values: cp(values) }; },
      log: function () { return { ok: true, items: hist.map(function (h) { return { id: h.id, at: h.at, who: h.who, what: h.what, items: h.items, undo: !!h.undo }; }) }; }
    };
    /* 出勤：形狀同機器人 GET part=attend 與 attend_* 動作 */
    var LB = { pending: '待確認', ontime: '準時', late: '晚到', excused: '事先請假', relief: '找到代班', explained: '有說明', noshow: '沒來', 'void': '不列入' };
    var att = [['k1', 'p6', '12/30（三）', '22:00–00:00', 'P4', 'pending', '時間到了還沒有回應'], ['k2', 'p3', '12/30（三）', '20:00–22:00', 'P3', 'ontime', ''], ['k3', 'p4', '12/30（三）', '20:00–23:00', 'P4', 'late', '', 8], ['k4', 'p1', '12/30（三）', '20:00–00:00', 'P1', 'ontime', ''], ['k5', 'p2', '12/30（三）', '20:00–00:00', 'P2', 'ontime', ''],
      ['k6', 'p5', '12/29（二）', '21:00–23:00', 'P5', 'noshow', ''], ['k7', 'p7', '12/29（二）', '20:00–21:00', 'P4', 'relief', '柚子接手'], ['k8', 'p3', '12/29（二）', '20:00–23:00', 'P3', 'ontime', ''], ['k9', 'p4', '12/28（一）', '20:00–22:00', 'P4', 'ontime', ''], ['k10', 'p1', '12/28（一）', '20:00–00:00', 'P1', 'late', '', 3]].map(function (r) {
        return { id: r[0], uid: r[1], name: people.filter(function (p) { return p.uid === r[1]; })[0].name, day: r[2], span: r[3], pos: r[4], state: r[5], label: LB[r[5]], why: r[6], min: r[7] || null, reason: '', rev: 1, can_undo: false, log: [], appeal: null, can_appeal: r[5] === 'noshow' || r[5] === 'late', confirmed: false }; });
    att[5].appeal = { state: 'open', text: '那天突然停電，網路斷了一個小時', reply: '' };
    var aset = [['on', '出勤紀錄', '喊班之後記下每一班的到班情況，只有管理員和本人看得到', 'bool', true], ['cutoff_min', '事先說明的界線', '開始前幾分鐘以前取消，記成事先請假', 'int', 30, 0, 1440], ['grace_min', '準時的寬限', '開始後幾分鐘內報到都算準時', 'int', 5, 0, 60], ['notify', '通知管理員的方式', '', 'choice', 'auto', [['auto', '自動'], ['dm', '私訊'], ['off', '不通知']]],
      ['late_max', '自動記晚到的上限', '超過幾分鐘才按「我到了」，改由管理員確認', 'int', 30, 1, 180], ['runner', '跑者也要報到', '關掉就只記推手', 'bool', true], ['sched_can', '排班身分可以確認', '關掉就只有管理員能看和確認', 'bool', false], ['tell_member', '紀錄有變動時私訊本人', '只私訊本人，不會在頻道說', 'bool', true], ['keep_days', '紀錄保存幾天', '到期自動清掉', 'int', 180, 30, 730], ['sheet', '同步到試算表', '寫進獨立的「出勤紀錄」分頁', 'bool', false]]
      .map(function (x) { return { key: x[0], label: x[1], hint: x[2], type: x[3], value: x[4], min: x[3] === 'int' ? x[5] : null, max: x[6], options: x[3] === 'choice' ? x[5].map(function (o) { return { v: o[0], label: o[1] }; }) : null }; });
    var gates = [['gate_remind', '提醒本人', '私訊本人，語氣溫和', { on: false, count: 2, days: 30, 'for': 0 }], ['gate_lower', '降低排班優先', '同條件時排在後面', { on: false, count: 3, days: 30, 'for': 14 }], ['gate_pause', '暫停報班', '已經排好的不受影響', { on: false, count: 5, days: 30, 'for': 3 }]].map(function (x) { return { key: x[0], label: x[1], hint: x[2], value: x[3] }; });
    function cnt(st) { return att.filter(function (r) { return r.state === st; }).length; }
    function stat(uid) { var o = { uid: uid, late_min: 0 }; for (var q in LB) o[q] = 0; att.forEach(function (r) { if (r.uid === uid) { o[r.state]++; o.name = r.name; } }); var b = o.ontime + o.late + o.noshow; o.rate = b ? Math.round((o.ontime + o.late) * 100 / b) : null; return o; }
    function attend(q) {
      q = q || {}; var uid = 'p1', me = { stats: stat(uid), rows: att.filter(function (r) { return r.uid === uid; }), acts: [], keep_days: 180 }; if (mem) return cp({ ok: true, role: 'member', manage: false, on: true, me: me });
      var L = att.filter(function (r) { return (!q.state || r.state === q.state) && (!q.q || r.name.indexOf(q.q) >= 0); }), us = {}; att.forEach(function (r) { us[r.uid] = 1; });
      return cp({ ok: true, role: 'admin', manage: true, on: aset[0].value, me: me, rows: L, total: L.length, page: 1, per: 50, pending: cnt('pending'), appeals: 1, appealRows: att.filter(function (r) { return r.appeal && r.appeal.state === 'open'; }), acts: [], stats: Object.keys(us).map(stat).sort(function (a, b) { return a.name < b.name ? -1 : 1; }), settings: { items: aset, gates: gates, warnings: [] } });
    }
    function rec(id) { var r = att.filter(function (x) { return x.id === id; })[0]; if (!r) err(404, '找不到這一筆'); return r; }
    function mark(r, st, why, min) { r.log.push({ at: Date.now(), who: '我自己', from: r.label, to: LB[st], reason: why || '', old: [r.state, r.min, r.reason] }); r.state = st; r.label = LB[st]; r.min = min || null; r.reason = why || ''; r.why = ''; r.can_undo = true; r.rev++; return { ok: true }; }
    A.attend_decide = function (b) { return mark(rec(b.id), { came: 'ontime' }[b.verdict] || b.verdict, b.reason, b.minutes); };
    A.attend_revoke = function (b) { return mark(rec(b.id), 'void', b.reason); };
    A.attend_undo = function (b) { var r = rec(b.id), g = r.log.pop(); if (!g) err(409, '沒有可以復原的'); r.state = g.old[0]; r.label = LB[r.state]; r.min = g.old[1]; r.reason = g.old[2]; r.can_undo = r.log.length > 0; return { ok: true }; };
    A.attend_answer = function (b) { var r = rec(b.id); r.appeal.state = 'done'; return b.accept ? mark(r, 'explained', r.appeal.text) : { ok: true }; };
    A.attend_appeal = function (b) { var r = rec(b.id); r.appeal = { state: 'open', text: b.text, reply: '' }; r.can_appeal = false; return { ok: true }; };
    A.attend_set = function (b) { aset.concat(gates).forEach(function (x) { if (x.key === b.key) x.value = b.value; }); return { ok: true }; };
    A.attend_export = function () { return { ok: true, name: '出勤紀錄.csv', csv: '日期,時段,座位,成員,結果\n' + att.map(function (r) { return [r.day, r.span, r.pos, r.name, r.label].join(','); }).join('\n') }; };
    if (!QQ) [['A02', '排好囉，辛苦啦'], ['C01', '準備上車囉'], ['Z01', '']].forEach(function (x) { texts.forEach(function (t) { if (t.key === x[0]) t.custom = { title: x[1] || t['default'].title + '喔', body: t['default'].body, labels: {} }; }); });
    /* 班表與時數的示範：一份假班表（前三天跑完的、今天、明天），Discord 與 QQ 群兩種回應都從這一份算。形狀同機器人的 part=board、part=hourlist 與 QQ 群的班表 API */
    var BN = QQ || PIG ? ['Aoi', 'Mio', 'Ren', 'Yui', 'Kai', 'Sora', 'Nana'] : people.map(function (x) { return x.name; }), BU = people.map(function (x) { return x.uid; }), BD = {}, bhist = [], bsid = 0;
    function z2(n) { return (n < 10 ? '0' : '') + n; }
    function dAdd(n) { var d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()); }
    var TD = dAdd(0), RUN2 = !QQ && !PIG;   // 兩位跑者的車：P2 也是跑者
    function bname(u) { var i = BU.indexOf(u); return i < 0 ? '' : BN[i]; }
    function slot(seats, wait, pend) { var s = { car: '蝦', locked: false, seats: { p2: RUN2 ? { uid: 'p2', role: 'runner' } : null, p3: null, p4: null, p5: null }, wait: wait || [], pend: pend || [] }; (seats || []).forEach(function (u, i) { var p = 'p' + (i + (RUN2 ? 3 : 2)); if (u && p in s.seats) s.seats[p] = { uid: u, role: p === 'p2' ? 's6' : 'pusher' }; }); return s; }
    (function () {
      var F = RUN2 ? ['p3', 'p4', 'p5'] : ['p3', 'p4', 'p5', 'p6'], i;
      for (i = -3; i < 0; i++) BD[dAdd(i)] = { 20: slot(F), 21: slot(F), 22: slot(F.slice(0, i === -1 ? 2 : 4)), 23: slot(['p3', 'p7']) };
      BD[TD] = { 20: slot(F, ['p7']), 21: slot(F.slice(0, F.length - 1)), 22: slot(['p3', 'p7'], [], ['p6']), 23: slot(['', 'p4']) }; BD[TD][23].run = '';   // 23 點還沒有跑者：示範「指定跑者」「我來跑」
      BD[dAdd(1)] = { 20: slot(F.slice(0, F.length - 1), ['p7']), 21: slot(['p3', 'p4']), 22: slot([], [], ['p5']) };
    })();
    function btwo() { return !!(sheet.two && sheet.adopted); }
    function bneed(s) { var n = 0; for (var p in s.seats) if (!s.seats[p]) n++; return n; }
    function bhas(s, u) { for (var p in s.seats) if (s.seats[p] && s.seats[p].uid === u) return p; return s.wait.indexOf(u) >= 0 ? 'wait' : s.pend.indexOf(u) >= 0 ? 'pend' : ''; }
    function bout(s, u) { for (var p in s.seats) if (s.seats[p] && s.seats[p].uid === u) s.seats[p] = null; s.wait = s.wait.filter(function (x) { return x !== u; }); s.pend = s.pend.filter(function (x) { return x !== u; }); }
    function bsnap(what) { bhist.unshift({ id: 'u' + (++bsid), at: '剛剛', who: '我自己', what: what, bd: cp(BD) }); bhist.length = Math.min(bhist.length, 5); return bhist[0].id; }
    function bperson(u, role, pending, hide) { return hide && u !== 'p1' ? { uid: '', name: '已報名', bonus: null, role: role === 's6' ? 's6' : 'pusher', pending: false } : { uid: u, name: bname(u), bonus: role === 'runner' ? null : RM[u].bonus, role: role, pending: !!pending }; }
    function bday(d) { var o = { date: d, open: 0, miss: 0, gap: 0, pending: 0 }, D = BD[d] || {}; Object.keys(D).forEach(function (h) { o.open++; if (d < TD) return; var n = bneed(D[h]); o.miss += n; if (n) o.gap++; o.pending += D[h].pend.length; }); return o; }
    function bdays(n) { return Object.keys(BD).filter(function (d) { return d >= TD && d <= dAdd(n) && Object.keys(BD[d]).length; }).sort(); }
    function board(q) {
      var d = q && q.date || TD, D = BD[d] || {}, hide = mem && values.schedule_hidden_mode === 'full', ds = bdays(14); if (ds.indexOf(TD) < 0) ds.unshift(TD);
      var o = { date: d, today: TD, two: btwo(), can_edit: !mem && !btwo(), hidden: hide, pend_word: btwo() ? '等排班' : '待確認', runners: RUN2 ? 2 : 1, seat_api: 1, days: ds.map(bday),
        rows: Object.keys(D).map(Number).sort(function (a, b) { return a - b; }).map(function (h) { var s = D[h]; return { date: d, hour: h, span: z2(h) + '-' + z2(h + 1), car_type: s.car, locked: s.locked, need: d < TD ? 0 : bneed(s), past: d < TD, p2: 'open',
          cells: [s.run === '' ? { uid: '', name: 'P1', bonus: null, role: 'runner', pending: false } : bperson(s.run || 'p1', 'runner')].concat(['p2', 'p3', 'p4', 'p5'].map(function (p) { return s.seats[p] ? bperson(s.seats[p].uid, s.seats[p].role, false, hide && s.seats[p].role !== 'runner') : null; })),
          wait: s.wait.map(function (u) { return bperson(u, 'pusher', false, hide); }).concat(s.pend.map(function (u) { return bperson(u, 'pusher', !hide, hide); })) }; }) };
      if (!mem) { o.members = live().map(function (u) { return { uid: u, name: bname(u) }; }); o.undo = bhist.map(function (x) { return { id: x.id, at: x.at, who: x.who, what: x.what }; }); }
      return o;
    }
    function bslot(d, h, need) { var s = (BD[d] || {})[parseInt(h, 10)]; if (!s && need) err(400, '這個時段還沒有開班', { code: 'no_run' }); if (s && need && d < TD) err(400, '這一班已經結束了', { code: 'past' }); return s; }
    function btwoNo() { if (btwo()) err(400, '兩表模式：班表以對方的表為準，這裡不能改，請到對方的表改', { code: 'two_sheet' }); }
    function beach(by, fn) { var done = [], skip = []; Object.keys(by || {}).forEach(function (d) { by[d].forEach(function (h) { var w = fn(d, parseInt(h, 10)); if (w) skip.push({ slot: d + ' ' + h, why: w }); else done.push(d + ' ' + h); }); }); return { ok: !!done.length, done: done, skip: skip }; }
    function bput(s, pos, u) { var from = bhas(s, u), prev = s.seats[pos]; if (prev && prev.role === 'runner') err(400, '這一格是跑者的位子，不能排推手'); bout(s, u); if (/^p\d$/.test(from)) s.seats[from] = prev ? { uid: prev.uid, role: from === 'p2' ? 's6' : 'pusher' } : null; else if (prev) s.wait.push(prev.uid); s.seats[pos] = { uid: u, role: pos === 'p2' ? 's6' : 'pusher' }; return prev && !/^p\d$/.test(from) ? [bname(prev.uid)] : []; }
    function bseatAll(d) { var n = 0, D = BD[d] || {}; Object.keys(D).forEach(function (h) { var s = D[h]; s.pend.slice().forEach(function (u) { var p = ['p3', 'p4', 'p5', 'p2'].filter(function (x) { return !s.seats[x]; })[0]; if (p) { bput(s, p, u); n++; } }); }); return n; }
    A.run_open = function (b) { btwoNo(); return beach(b.by_date, function (d, h) { if (d < TD) return '已經過了'; BD[d] = BD[d] || {}; if (BD[d][h]) return '已經開了'; BD[d][h] = slot([]); }); };
    A.run_close = function (b) { btwoNo(); return beach(b.by_date, function (d, h) { if (!(BD[d] || {})[h]) return '本來就沒有'; if (d < TD) return '已經跑完的班不能砍'; delete BD[d][h]; }); };
    A.shift_add = function (b) { return beach(b.by_date, function (d, h) { var s = (BD[d] || {})[h], u = b.uid || 'p1', p; if (!s) return '這個時段沒有開班'; if (BU.indexOf(u) < 0) return '還沒有登記，請先登記倍率'; if (bhas(s, u)) return '已經報了'; p = (b.role === 's6' ? ['p2'] : ['p3', 'p4', 'p5']).filter(function (x) { return !s.seats[x]; })[0]; if (p && values.schedule_auto_confirm !== false && !btwo()) s.seats[p] = { uid: u, role: p === 'p2' ? 's6' : 'pusher' }; else if (values.schedule_auto_confirm === false || btwo()) s.pend.push(u); else s.wait.push(u); }); };
    A.shift_cancel = function (b) { return beach(b.by_date, function (d, h) { var s = (BD[d] || {})[h], u = b.uid || 'p1'; if (!s || !bhas(s, u)) return '本來就沒有'; bout(s, u); }); };
    A.lock = function (b) { var done = [], id; (b.hours || []).forEach(function (h) { var s = (BD[b.date] || {})[parseInt(h, 10)]; if (s && s.locked !== (b.on !== false)) done.push([b.date, h]); }); if (!done.length) err(400, '沒有可以改的時段', { code: 'none' }); id = bsnap((b.on !== false ? '鎖班 ' : '解鎖 ') + b.date.slice(5) + ' ' + done[0][1]); done.forEach(function (x) { BD[x[0]][parseInt(x[1], 10)].locked = b.on !== false; }); return { ok: true, done: done, undo: id }; };
    A.seat_put = function (b) { btwoNo(); var s = bslot(b.date, b.hour, true), id, mv; if (!/^p[2-5]$/.test(b.pos)) err(400, '座位只能是 P2 到 P5'); if (BU.indexOf(b.uid) < 0) err(400, '這個人還沒有登記倍率，先請他登記', { code: 'no_member' }); if (b.uid === 'p1') err(400, '他是這一班的跑者，不能排到推手的位子', { code: 'other' }); id = bsnap('排位 ' + b.date.slice(5) + ' ' + b.hour + ' ' + b.pos.toUpperCase() + ' ' + bname(b.uid)); mv = bput(s, b.pos, b.uid); return { ok: true, done: [b.date + ' ' + b.hour], seat: b.pos.toUpperCase(), name: bname(b.uid), moved: mv, undo: id }; };
    A.seat_swap = function (b) { btwoNo(); var s = bslot(b.date, b.hour, true), pos = bhas(s, b.old), id; if (!/^p\d$/.test(pos)) err(400, '找不到要換掉的那個人，班表可能剛剛有人改過', { code: 'none' }); if (BU.indexOf(b.uid) < 0) err(400, '這個人還沒有登記倍率，先請他登記', { code: 'no_member' }); id = bsnap('換人 ' + b.date.slice(5) + ' ' + b.hour + ' ' + bname(b.uid)); s.seats[pos] = null; bout(s, b.uid); s.seats[pos] = { uid: b.uid, role: pos === 'p2' ? 's6' : 'pusher' }; return { ok: true, done: [b.date + ' ' + b.hour], seat: pos.toUpperCase(), name: bname(b.uid), moved: [bname(b.old)], undo: id }; };
    A.seat_ok = function (b) { btwoNo(); var D = BD[b.date] || {}, n = 0, id; Object.keys(D).forEach(function (h) { if (!b.hours || b.hours.indexOf(z2(+h) + ':00') >= 0) n += D[h].pend.length; }); if (!n) err(400, '這一天沒有待確認的報名', { code: 'none' }); id = bsnap('確認報名 ' + b.date.slice(5) + ' ' + n + ' 筆'); Object.keys(D).forEach(function (h) { var s = D[h]; if (b.hours && b.hours.indexOf(z2(+h) + ':00') < 0) return; s.pend.slice().forEach(function (u) { var p = ['p3', 'p4', 'p5'].filter(function (x) { return !s.seats[x]; })[0]; if (p) bput(s, p, u); else { bout(s, u); s.wait.push(u); } }); }); return { ok: true, done: [b.date], n: n, undo: id }; };
    var undoV = A.undo; A.undo = function (b) { if (!/^u\d/.test(String(b.id))) return undoV(b); var x = bhist.filter(function (q) { return q.id === b.id; })[0]; if (!x) err(409, '之後又有人改過這個時段，不能直接復原'); BD = x.bd; bhist = bhist.filter(function (q) { return q !== x; }); return { ok: true, what: x.what }; };
    /* 時數：照上面那份班表算。跑完（今天以前）才算已完成；加權＝推車＋S6 × 倍率，有時段加權就先乘時段的倍率 */
    function hourlist(q) {
      q = q || {}; if (q.uid && mem && q.uid !== 'p1') err(403, '只能看自己的時數');
      var w = +values['rules.hours_s6_weight'] || 2, SW = values['rules.hours_slot_weights'] || [], R = {}, sh = [], ds = Object.keys(BD).sort();
      function unit(h) { for (var i = 0; i < SW.length; i++) { var a = +SW[i].from, b = +SW[i].to; if (b > a ? h >= a && h < b : h >= a || h < b) return +SW[i].w || 1; } return 1; }
      function add(u, k, d, h, seat) { var r = R[u] = R[u] || { uid: u, name: bname(u), push: 0, s6: 0, run: 0, weighted: 0, plan_push: 0, plan_s6: 0, plan_run: 0, plan_weighted: 0 }, done = d < TD, v = k === 'run' ? 0 : unit(h) * (k === 's6' ? w : 1); r['plan_' + k]++; r.plan_weighted += v; if (done) { r[k]++; r.weighted += v; } if (q.uid === u) sh.push({ date: d, hour: h, seat: seat, kind: k, done: done }); }
      ds.forEach(function (d) { if ((q.from && d < q.from) || (q.to && d > q.to)) return; Object.keys(BD[d]).map(Number).sort(function (a, b) { return a - b; }).forEach(function (h) { var s = BD[d][h]; if (s.run !== '') add(s.run || 'p1', 'run', d, h, 'P1'); for (var p in s.seats) if (s.seats[p]) add(s.seats[p].uid, s.seats[p].role === 'runner' ? 'run' : p === 'p2' ? 's6' : 'push', d, h, p.toUpperCase()); }); });
      var rows = Object.keys(R).map(function (u) { return R[u]; }).filter(function (r) { return !mem || r.uid === 'p1'; }).sort(function (a, b) { return b.weighted - a.weighted || b.plan_weighted - a.plan_weighted; });
      var o = { from: q.from || '', to: q.to || '', weight: 'S6 ×' + w + SW.map(function (x) { return '｜' + z2(+x.from) + '–' + z2(+x.to) + ' ×' + x.w; }).join(''), all: !mem, first: ds[0] || '', last: ds[ds.length - 1] || '', rows: rows };
      if (q.uid) { o.uid = q.uid; o.shifts = sh; } return o;
    }
    /* 成員名冊與指定跑者的示範：形狀同機器人的 part=roster 與 roster_set、roster_del、runner_put、runner_me。s.run＝這一班指定的跑者（沒寫＝預設的那一位，空字串＝沒有跑者） */
    var RM = {}; BU.forEach(function (u, i) { RM[u] = { bonus: Math.round((3.9 - i * 0.02) * 100) / 100, s6: i % 2 ? 0 : 3.2, b2: i === 2 ? 3 : 0, b3: 0, multi: i === 2 ? '雙開' : '單開', run: u === 'p1' ? 3.4 : u === 'p2' ? 3.3 : u === 'p7' ? 3.1 : 0, power: i === 3 ? 0 : 250000 + i * 8000, manual: i === 1, aliases: i === 2 ? ['Hoshi'] : [], at: dAdd(-i) + 'T20:00:00' }; });
    function live() { return BU.filter(function (u) { return !RM[u].gone; }); }
    function selfRun() { return values.runner_self_signup !== false; }
    function rrow(u) { var m = RM[u]; return { uid: u, name: bname(u), bonus: m.bonus, s6: m.s6, b2: m.b2, b3: m.b3, multi: m.multi, run: m.run, power: m.power, power_manual: m.manual, runner: m.run > 0, aliases: m.aliases.slice(), at: m.at }; }
    function roster() { var L = mem ? ['p1'] : live(); return { api: 1, all: !mem, can_edit: !mem, two: btwo(), self_run: selfRun(), mode: 'ask', runners: RUN2 ? 2 : 1, total: L.length, rows: L.map(rrow), miss: btwo() && !mem ? [(new Date().getMonth() + 1) + '/' + new Date().getDate() + ' 20:00 P4：Hoshino (3.1)', (new Date().getMonth() + 1) + '/' + new Date().getDate() + ' 21:00 P4：Hoshino (3.1)'] : [] }; }
    function rdays(u) { var n = 0, k = 0; Object.keys(BD).forEach(function (d) { if (d < TD) return; var hit = 0; Object.keys(BD[d]).forEach(function (h) { if (bhas(BD[d][h], u)) hit++; }); if (hit) n++; k += hit; }); return [n, k]; }
    A.roster_set = function (b) {
      var m = RM[b.uid], F = { bonus: 'bonus', s6_bonus: 's6', bonus_2: 'b2', bonus_3: 'b3' }, prev = {}, ch = [], k, v, i = BU.indexOf(b.uid); if (!m || m.gone) err(404, '找不到這位成員');
      for (k in F) if (b[k] !== undefined) { v = +b[k]; if (!(v === 0 || (v >= 1.18 && v <= 3.88))) err(400, '倍率須為 0 或 1.18~3.88'); }
      if (b.runner_bonus !== undefined && !(+b.runner_bonus >= 1.18 && +b.runner_bonus <= 3.88)) err(400, '跑者倍率要 1.18 到 3.88');
      if (b.name !== undefined) { v = String(b.name).trim(); if (!v || v.length > 24) err(400, '名字要 1 到 24 個字'); if (live().some(function (u) { return u !== b.uid && bname(u) === v; })) err(400, '已經有人叫這個名字了，換一個', { code: 'dup' }); }
      if (b.power !== undefined && !(+b.power === 0 || (+b.power >= 10000 && +b.power <= 999999))) err(400, '綜合力須為 10000~999999');
      if (b.aliases !== undefined && (b.aliases.length > 10 || b.aliases.some(function (a) { return !a || String(a).length > 30; }))) err(400, '別名最多 10 個，每個最多 30 字');
      for (k in F) if (b[k] !== undefined) { prev[k] = m[F[k]]; m[F[k]] = +b[k]; ch.push(k); }
      if (b.multi !== undefined) { prev.multi = m.multi; m.multi = b.multi; } if (b.power !== undefined) { prev.power = m.manual ? m.power : 0; m.power = +b.power || 250000; m.manual = +b.power > 0 && !b.power_auto; }
      if (b.aliases !== undefined) { prev.aliases = m.aliases; m.aliases = b.aliases.map(String); } if (b.runner_bonus !== undefined) { if (m.run) prev.runner_bonus = m.run; m.run = +b.runner_bonus; }
      if (b.name !== undefined) { prev.name = BN[i]; BN[i] = String(b.name).trim(); } else m.at = dAdd(0) + 'T12:00:00';
      return { ok: true, name: BN[i], changed: '改好了', synced_days: ch.length || b.name !== undefined ? rdays(b.uid)[0] : 0, prev: prev, row: rrow(b.uid) };
    };
    A.roster_del = function (b) {
      var m = RM[b.uid], n, runs = 0, o; if (!m || m.gone) err(404, '找不到這位成員'); if (b.uid === 'p1') err(400, '示範模式不能刪掉自己');
      n = rdays(b.uid); Object.keys(BD).forEach(function (d) { if (d >= TD) Object.keys(BD[d]).forEach(function (h) { if (BD[d][h].run === b.uid) runs++; }); });
      o = { ok: true, name: bname(b.uid), days: n[0], slots: n[1], runs: runs }; if (b.dry) { o.dry = true; return o; }
      Object.keys(BD).forEach(function (d) { if (d >= TD) Object.keys(BD[d]).forEach(function (h) { bout(BD[d][h], b.uid); }); }); m.gone = true; return o;
    };
    A.runner_put = function (b) {
      btwoNo(); var u = b.uid || '', done = [], skip = [], id, sn = cp(BD); if (u && (!RM[u] || RM[u].gone)) err(400, '這個人還沒有登記倍率，先請他登記', { code: 'no_member' });
      if (b.add && !RM[u].run) err(400, '他還沒有登記跑者倍率，先登記才能當跑者', { code: 'no_bonus' });
      (b.hours || []).forEach(function (h) {
        var s = (BD[b.date] || {})[parseInt(h, 10)], sl = b.date + ' ' + h, cur, p; function no(w) { skip.push({ slot: sl, why: w }); }
        if (b.date < TD) return no('這一班已經結束了'); if (!s) return no('這個時段還沒有開班，先開班再指定跑者'); cur = s.run === undefined ? 'p1' : s.run;
        if (b.add) { p = ['p2', 'p3', 'p4', 'p5'].filter(function (x) { return !s.seats[x]; })[0]; if (bhas(s, u) || cur === u) return no('他已經在這一班的位子上或報名名單裡，先把他移開'); if (!p) return no('這一班沒有空位了'); s.seats[p] = { uid: u, role: 'runner' }; done.push(sl); return; }
        if (cur === u) return no(u ? '本來就是他' : '本來就沒有另外指定跑者'); if (u && bhas(s, u)) return no('他已經在這一班的位子上或報名名單裡，先把他移開'); s.run = u; done.push(sl);
      });
      if (!done.length) return { ok: false, done: [], skip: skip };
      bhist.unshift({ id: 'u' + (++bsid), at: '剛剛', who: '我自己', what: (u ? '指定跑者 ' : '取消跑者 ') + b.date.slice(5), bd: sn }); id = bhist[0].id;
      return b.add ? { ok: true, done: done, skip: skip, name: bname(u), msg: '他是第二跑者（佔一個 P 位，班表上有「跑」標記）', undo: id } : { ok: true, done: done, skip: skip, name: u ? bname(u) : 'P1', custom: !!u, undo: id };
    };
    A.runner_me = function (b) {
      btwoNo(); var done = [], skip = [], choose = false, cleared = 0; if (!RM.p1.run) err(403, '還沒有登記跑者倍率，先登記才能當跑者', { code: 'no_bonus' }); if (mem && !selfRun()) err(403, '這裡沒有開放跑者自己報跑，請找管理員或排班的人指定', { code: 'runner_off' });
      (b.hours || []).forEach(function (h) {
        var n = parseInt(h, 10), s = (BD[b.date] || {})[n], sl = b.date + ' ' + h, cur = s ? (s.run === undefined ? 'p1' : s.run) : '', p, co; function no(w) { skip.push({ slot: sl, why: w }); }
        if (b.date < TD) return no('這一班已經結束了');
        if (b.on === false) {
          if (!s || (cur !== 'p1' && !(bhas(s, 'p1') && s.seats[bhas(s, 'p1')] && s.seats[bhas(s, 'p1')].role === 'runner'))) return no('本來就沒有');
          if (cur !== 'p1') { bout(s, 'p1'); done.push(sl); return; }
          co = ['p2', 'p3', 'p4', 'p5'].filter(function (x) { return s.seats[x] && s.seats[x].role === 'runner'; })[0];
          if (co) { s.run = s.seats[co].uid; s.seats[co] = null; } else { for (p in s.seats) if (s.seats[p]) cleared++; delete BD[b.date][n]; } done.push(sl); return;
        }
        if (!s) { BD[b.date] = BD[b.date] || {}; BD[b.date][n] = slot([]); BD[b.date][n].seats.p2 = null; BD[b.date][n].run = 'p1'; done.push(sl); return; }
        if (cur === 'p1' || bhas(s, 'p1')) return no('你已經在這一班了'); if (!cur) { s.run = 'p1'; done.push(sl); return; }
        if (b.mode === 'same') { p = ['p2', 'p3', 'p4', 'p5'].filter(function (x) { return !s.seats[x]; })[0]; if (!p) return no('這一班沒有空位了'); s.seats[p] = { uid: 'p1', role: 'runner' }; done.push(sl); return; }
        if (b.mode === 'multi') return no('示範模式只有一台車，不能另開');
        choose = true; skip.push({ slot: '', why: h.slice(0, 2) + ' 點已經有跑者 ' + bname(cur) + '，沒有動' });
      });
      return b.on === false ? { ok: !!done.length, done: done, skip: skip, cleared: cleared } : { ok: !!done.length, done: done, skip: skip, msg: '', choose: choose };
    };
    /* QQ 群的班表 API（/state、/history、/members、/run、/swap、/signup、/batch、/action）：同一份假班表 */
    function qrows(d) { var D = BD[d] || {}; return Object.keys(D).map(Number).sort(function (a, b) { return a - b; }).map(function (h) { var s = D[h], n = 0; return { hour: z2(h) + ':00', car_type: s.car, locked: s.locked, manual: false, seats: ['p2', 'p3', 'p4', 'p5'].map(function (p) { var x = s.seats[p]; if (x) n++; return { pos: p, name: x ? bname(x.uid) : null, role: x ? x.role : null, bonus: x ? 3.8 : null, tags: [] }; }), applicants: n + s.wait.length + s.pend.length, waitlist: s.wait.map(bname), p1: s.run === '' ? { name: 'P1', custom: false, bonus: null } : { name: bname(s.run || 'p1'), custom: !!s.run, bonus: RM[s.run || 'p1'].run || null, mine: s.run === 'p1' || undefined } }; }); }
    function quid(name) { var i = BN.indexOf(name); if (i < 0) err(400, '找不到這個成員'); return BU[i]; }
    function qapi(path, b, q) {
      var m = /date=([\d-]+)/.exec(q || ''), s, u;
      if (!b) { if (path === '/state') return { guild: '', today: TD, role: mem ? 'member' : 'admin', days: bdays(6).map(function (d) { return { date: d, rows: qrows(d) }; }), car: 1, team_mode: true, runner_self_signup: selfRun(), me_runner: RM.p1.run > 0 }; if (path === '/history') return { date: m ? m[1] : TD, rows: qrows(m ? m[1] : TD) }; if (path === '/members') return { members: live().map(function (x) { var m = RM[x], o = { name: bname(x), bonus: m.bonus, s6_bonus: m.s6, multi: m.multi, bonus_2: m.b2, bonus_3: m.b3, identity: m.run ? 'runner' : '', aliases: m.aliases.slice() }; if (!mem) { o.uid = x; o.power = m.power; } return o; }), total: live().length }; err(404, ''); }
      if (path === '/runself') { u = A.runner_me({ date: b.date, hours: b.hours, on: b.action !== 'cancel', mode: b.mode }); u.done = u.done.map(function (x) { return x.slice(11); }); return u; }
      if (mem) err(403, '這個功能只有管理員能用');
      if (path === '/member') { if (b.name !== undefined || b.runner_bonus !== undefined) err(400, '沒有可更新的欄位'); u = A.roster_set(b); return { ok: true, name: u.name, changed: u.changed, multi: u.row.multi, bonus_2: u.row.b2, bonus_3: u.row.b3, synced_days: u.synced_days }; }
      if (path === '/runner') { u = A.runner_put({ date: b.date, hours: b.hours, uid: b.runner }); if (!u.ok) err(400, '這些時段都還沒開班，先開班再指定跑者', { skip: u.skip.map(function (x) { return x.slot.slice(11); }) }); return { ok: true, done: u.done.map(function (x) { return x.slice(11); }), skip: [], name: u.name, custom: u.custom }; }
      if (path === '/run') { if (b.action === 'mark') { if (b.date < TD) err(400, '這一天已經過了'); BD[b.date] = BD[b.date] || {}; if (BD[b.date][parseInt(b.hour, 10)]) err(400, '這個時段已經開了'); BD[b.date][parseInt(b.hour, 10)] = slot([]); } else { if (!bslot(b.date, b.hour)) err(400, '這個時段沒有開班'); delete BD[b.date][parseInt(b.hour, 10)]; } return { ok: true }; }
      if (path === '/swap') { s = bslot(b.date, b.hour, true); if (!b['new']) { u = s.seats[b.pos]; if (u) { s.seats[b.pos] = null; s.wait.push(u.uid); } return { ok: true, cleared: true }; } u = quid(b['new']); bput(s, b.pos, u); return { ok: true, name: b['new'], swapped: !!b.swap_from }; }
      if (path === '/signup') { var r = (b.action === 'add' ? A.shift_add : A.shift_cancel)({ by_date: (function () { var o = {}; o[b.date] = b.hours; return o; })(), uid: b.uid, role: b.role }); return { ok: r.ok, done: r.done.map(function (x) { return x.slice(11); }), skip: r.skip, name: bname(b.uid) }; }
      if (path === '/batch' && b.action === 'lock') { (b.hours || []).forEach(function (h) { var x = bslot(b.date, h); if (x) x.locked = !!b.value; }); return { ok: true, msg: (b.value ? '已鎖定 ' : '已解鎖 ') + (b.hours || []).length + ' 個時段' }; }
      if (path === '/cmd' && /^\/确认 \d+\/\d+$/.test(b.cmd)) { bseatAll(b.date); return { ok: true, text: '已确认' }; }
      err(404, '');
    }
    function get() { var d = data(); if (PIG) { d.skin = bot.want; d.bot = cp(bot); if (bot.want === 'pig') { d.features = flags(); if (!mem) d.mods = mods(); } } return d; }
    function data() {
      if (mem) return { ok: true, role: 'member', uid: 'p1', name: QQ ? 'Aoi' : '小海', online: true, style: { me: cp(style.me) } };
      return { ok: true, role: 'admin', uid: 'p1', name: QQ ? 'Aoi' : '小海', guild: QQ ? '' : '示範伺服器', platform: QQ ? 'qq' : undefined, online: true, old_in: false,
        main: { stats: { miss: 1, booked: 24, confirm: cnt('pending'), attend: cnt('pending') }, admins: [{ name: QQ ? 'Aoi' : '小海', owner: true, color: '#b4c5f3' }, { name: QQ ? 'Aoi' : '阿月', color: '#b3e0f5' }], values: cp(values), defaults: cp(M.DEF), presets: cp(M.PRE), perm: [], channels: cp(CH), roles: cp(RO), people: cp(people), car_types: ['蝦', '龍'] },
        texts: cp(texts), style: fresh(), sheet: cp(sheet), cards: cards(), sample: cp(T.sample) };
    }
    /* bot 裡的名字照 API 的，不換 */
    function face(r) { var o = pigged(r, bot.want === 'pig'); if (r && r.bot) o.bot = cp(r.bot); if (r && r.items && r.items.length && r.items[0].at) o.items.forEach(function (x, i) { if (/^改由/.test(r.items[i].what)) x.what = r.items[i].what; }); return o; }
    return function (body) {
      return new Promise(function (ok, no) {
        var yes = ok; if (PIG) ok = function (r) { yes(face(r)); }; setTimeout(function () { try { if (body && mem && body.action && !/^(me|attend_appeal|runner_me)$/.test(body.action) && !(body.action === 'chunk' && body.slot === 'avatar')) err(403, '只有管理員能改'); if (body && body.path) { ok(qapi(body.path, body.body, body.q)); return; } if (body && body.get) { if (body.get === 'board' && !QQ) { ok({ ok: true, role: mem ? 'member' : 'admin', uid: 'p1', board: board(body.q) }); return; } if (body.get === 'roster' && !QQ) { ok({ ok: true, role: mem ? 'member' : 'admin', uid: 'p1', roster: roster() }); return; } if (body.get === 'hourlist') { ok({ ok: true, role: mem ? 'member' : 'admin', uid: 'p1', hourlist: hourlist(body.q) }); return; } if (body.get === 'attend') { ok(attend(body.q)); return; } if (body.get === 'sheet' && !mem) { ok({ ok: true, sheet: cp(sheet) }); return; } err(404, ''); } if (body && !A[body.action]) err(400, '不認得的動作', { error: 'bad_action' }); ok(body ? A[body.action](body) : get()); } catch (e) { no(e && e.msg ? e : { status: 0, code: '', msg: String(e && e.message || e) }); } }, 120);
      });
    };
  };

  /* 示範用的小幫手：不連網，照關鍵字回幾句編好的話，改動卡片真的會改到示範資料。
     js/nekoai.js 用 fetch 對 /helper-demo/nekoai 說話，這裡把那個網址接起來，其他網址照舊。 */
  root.HelperDemo.ai = function (api, role, qq, pig) {
    var real = root.fetch, M = root.HelperMods;
    function sse(a) { return a.concat([['done', {}]]).map(function (x) { return 'event: ' + x[0] + '\ndata: ' + JSON.stringify(x[1]) + '\n\n'; }).join(''); }
    function res(o, t) { return { ok: true, status: 200, body: null, json: function () { return Promise.resolve(o); }, text: function () { return Promise.resolve(t); } }; }
    function values() { return api().then(function (d) { return d.main ? d.main.values : {}; }); }
    function answer(q, v) {
      var m = /(\d+)\s*小時/.exec(q), T = function (s) { return ['text', { d: s }]; };
      if (qq) {   // QQ 群：只答 QQ 真的有的，跨日的說法也跟 Discord 不同
        if (/沒排上|候補/.test(q)) return [T('明天 22-23 的推手位都滿了，Aoi 目前是候補第 1 位。\n位子上的倍率都比較高。')];
        if (/跨日/.test(q)) return [T('分兩次打：今天的打 /h 22-24，過了 0 點的要加日期，例如 /h 00-02 1/1。')];
        if (/顏色|圖片/.test(q)) return [T('到「圖片」那一頁挑整組配色，或在群裡打 /布置 海边 先看樣子。')];
        if (/缺/.test(q)) return [T('明天還缺 1 格：\n- 12/31　23-24　P5')];
        return [T('示範模式只會回答這幾題：\n- 明天還缺誰\n- 為什麼有人沒排上\n- 跨日的班怎麼報\n- 圖片怎麼換顏色\n用群裡給的連結打開，就能問真的班表和設定。')];
      }
      if (/鴿|出勤|到班|統計/.test(q)) return api({ get: 'attend', q: {} }).then(function (d) {
        var one = function (s) { return '準時 ' + s.ontime + '、晚到 ' + s.late + '、沒來 ' + s.noshow; };
        return [T(role === 'admin' ? '這一期的出勤：\n' + d.stats.map(function (s) { return '- ' + s.name + '　' + one(s); }).join('\n') + '\n還有 ' + d.pending + ' 筆等你確認，在「出勤」那一頁。' : '你這一期的出勤：\n' + one(d.me.stats) + '\n有記錯的話，可以在下面的「我的出勤」補說明喔。')];
      });
      if (/鎖/.test(q) && role === 'admin') {
        var n = m ? Math.max(1, Math.min(72, +m[1])) : 3, old = +v['rules.lock_before'] || 0, f = function (x) { return x ? '開始前 ' + x + ' 小時' : '不自動鎖'; }; if (n === old) return [T('現在就是' + f(n) + '鎖班了喔，不用改。')];
        return [T('可以，改之前先給你看：'), ['card', { title: '自動鎖班', reason: '', rows: [{ label: '什麼時候鎖', from: f(old), to: f(n) }], notes: [old ? '明天會' + (n < old ? '晚 ' : '早 ') + Math.abs(old - n) + ' 小時' + (n < old ? '才鎖' : '鎖') : '從下一班開始'], check: { before: { 'rules.lock_before': old }, after: { 'rules.lock_before': n } },
          items: [{ path: '/neko', body: { action: 'set', key: 'rules.lock_before', value: n }, undo: { path: '/neko', body: { action: 'set', key: 'rules.lock_before', value: old } } }] }]];
      }
      if (/沒排上|候補/.test(q)) return [T('明天 22-23 的' + (M.pushers(v) === 3 ? '三' : '四') + '個推手位都滿了，柚子目前是候補第 1 位。\n位子上的倍率是 3.88、3.86、3.84' + (M.pushers(v) === 3 ? '' : '、3.83') + '，柚子是 3.81。')];
      if (/缺/.test(q)) return [T('明天還缺 1 格：\n- 12/31　03-04　P5\n其他時段的推手都到齊了喵。')];
      if (/試算表/.test(q)) return [T('到「試算表」那一頁，照兩步做就好：\n- 把試算表共用給小幫手的信箱，權限選編輯者\n- 貼上試算表的連結，按「連接」')];
      if (/跨日/.test(q)) return [T('直接打 h22-02 就可以，會記成今天 22-00 和明天 00-02 兩段。')];
      if (/我.*班|哪些班|接下來/.test(q)) return [T('你接下來有這些班喵：\n- 12/31　20-00　P1 跑者\n- 1/1　20-00　P1 跑者')];
      return [T('示範模式只會回答這幾題：\n- 明天還缺誰\n- 為什麼有人沒排上\n- 改成開始前 3 小時鎖班\n- 跨日的班怎麼報\n- 怎麼連試算表\n- 鴿班統計\n用機器人給的連結打開，就能問真的班表和設定喔。')];
    }
    root.fetch = function (u, o) {
      if (String(u).indexOf('/helper-demo/nekoai') !== 0) return real.apply(root, arguments);
      if (!o || o.method !== 'POST') return values().then(function (v) { return res({ ok: true, role: role, values: v }); });
      var b = JSON.parse(o.body), q = b.messages[b.messages.length - 1].text;
      return values().then(function (v) { return new Promise(function (ok) { setTimeout(function () { Promise.resolve(answer(q, v)).then(function (a) { ok(res(null, sse(pig ? pigged(a, true) : a))); }); }, 420); }); });
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
