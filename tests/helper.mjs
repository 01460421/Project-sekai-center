// 小幫手設定頁（helper.html）的純函式與靜態檢查。不開瀏覽器、不連網。操作流程在 tests/helper-page.mjs（要瀏覽器）。
// 用法：node tests/helper.mjs
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
let fail = 0; const ok = (c, n, x) => { if (!c) fail++; if (!c || process.env.V) console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 400))); };
const rd = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const JS = ['js/helper-art.js', 'js/helper-mods.js', 'js/helper-sample.js', 'js/helper-pic.js', 'js/helper-demo-texts.js', 'js/helper-demo.js', 'js/helper-attend.js', 'js/helper-more.js', 'js/helper-link.js', 'js/helper.js', 'js/helper-boot.js', 'js/helper-board.js', 'js/helper-shift.js', 'js/helper-roster.js'];
for (const f of JS.slice(0, 6)) vm.runInThisContext(rd(f), { filename: f });
const M = globalThis.HelperMods, S = x => JSON.stringify(x), base = () => JSON.parse(S(M.DEF));

// ---- 模組表 ----
const ids = M.MODS.map(m => m.id); ok(!M.keys().includes('shortage_open_hours'), '逐時段開放的對照表（shortage_open_hours）不在這頁改，免得整張被蓋掉');
ok(new Set(ids).size === ids.length, '模組 id 不重複');
const seen = {}; for (const m of M.MODS) for (const k of M.fields(m)) { ok(!seen[k], '設定鍵只出現一次：' + k, seen[k]); seen[k] = m.id; }
for (const m of M.MODS) { ok(m.name && typeof (typeof m.say === 'function' ? m.say(M.DEF) : m.say) === 'string' && M.SECS.some(s => s[0] === m.sec), m.id + ' 有名稱、說明、分區'); ok(typeof m.sum(M.DEF, null) === 'string' && m.sum({}, null) !== undefined && !/undefined|NaN/.test(m.sum({}, null) + m.sum(M.DEF, null)), m.id + ' 摘要不會出現 undefined', [m.sum({}, null), m.sum(M.DEF, null)]); }
// 引擎現有的排班、鎖班鍵一個都不能漏（js/car.js CAR_F_CARKEYS 與規則說明用到的）
for (const k of 'schedule_open schedule_auto_confirm s6_over_bonus schedule_never_lock signup_lock_enabled signup_lock_trigger_time signup_lock_target_day signup_lock_target_range signup_lock_allow_shortage shortage_open_all bonus_tie_step multi_open_policy min_bonus_pusher min_bonus_s6 signup_close_hours signup_close_s6_hours slot_applicant_cap auto_lock_full max_hours_per_day max_consecutive_hours signup_days_ahead one_car_per_hour cancel_lock_hours signup_admin_only reminder_enabled reminder_lead_min reminder_mention reminder_channel thanks_enabled thanks_channel_id scheduler_role_on scheduler_role admin_notify_channel registered_role cars_enabled main_car_channel plate_channel'.split(' ')) ok(seen[k], '現有設定有對應的欄位：' + k);
for (const id in M.PRE) { for (const k in M.PRE[id].v) ok(k in M.DEF && typeof M.PRE[id].v[k] === typeof M.DEF[k], `現成設定 ${id}.${k} 的鍵與型別`); ok(!M.conflicts({ ...base(), ...M.PRE[id].v }).length, `現成設定「${M.PRE[id].name}」沒有互相衝突`, M.conflicts({ ...base(), ...M.PRE[id].v })); }
ok(!M.conflicts(base()).length, '預設值沒有衝突');

// ---- 衝突 ----
const C = o => M.conflicts({ ...base(), ...o });
ok(C({ 'rules.chain_min': 5, 'rules.chain_max': 3 }).some(c => c.bad && c.m === 'chain'), '一段最少大於最多 → 擋');
ok(C({ 'rules.chain_min': 5, max_consecutive_hours: '3' }).some(c => c.bad), '最少一段超過連續上限 → 擋');
ok(C({ schedule_never_lock: true, signup_lock_enabled: true, auto_lock_full: false }).some(c => !c.bad && c.m === 'auto'), '完全不鎖＋自動鎖 → 提醒');
ok(C({ signup_lock_enabled: true, signup_lock_target_range: '8到32' }).some(c => c.bad), '鎖班範圍格式不對 → 擋');
ok(!C({ signup_lock_enabled: false, signup_lock_target_range: 'x' }).some(c => c.bad), '用不到的欄位不擋');
ok(!C({ 'rules.priority': [] }).length && C({ 'rules.blocked': { a: {} }, 'rules.host_pick': ['a'] }).length === 1, '順序全關＝照原本的規則；同時停報又指定');
ok(M.rangeOk('8-32') && M.rangeOk('0-24') && !M.rangeOk('32-8') && !M.rangeOk('8-49') && !M.rangeOk('8'), 'rangeOk');

ok(C({ schedule_never_lock: true, 'rules.lock_before': 6, auto_lock_full: false }).some(c => c.m === 'auto' && /開始前 6 小時也不會鎖/.test(c.t)), '完全不鎖＋開始前幾小時 → 提醒');
{ // 自動鎖班：兩種方式任一種有效就算開，關掉時一起停
  const a = M.find('auto'), v = { ...base(), 'rules.lock_before': 6 }; ok(a.on(v) && a.sum(v) === '開始前 6 小時', '開始前 6 小時也算開');
  a.flip(v, false); ok(!a.on(v) && v['rules.lock_before'] === 0 && v.signup_lock_enabled === false && a.sum(v) === '不自動鎖', '關掉時兩種一起停');
  a.flip(v, true, { by: 'before', h: 3 }); ok(v['rules.lock_before'] === 3 && !v.signup_lock_enabled, '再打開回到原本的小時數');
  a.mode.set(v, 'daily'); ok(v.signup_lock_enabled && v['rules.lock_before'] === 0 && a.mode.get(v).join() === 'daily', '改成每天固定時間'); v['rules.lock_before'] = 6; ok(a.mode.get(v).join() === 'before,daily', '兩種都開時兩顆都亮');
}
ok(M.find('close').sum({ signup_close_hours: '0' }) === '開始才停' && M.find('close').sum({ signup_close_hours: '0.5' }) === '開始前 30 分鐘' && M.find('close').sum({ signup_close_hours: '2' }) === '開始前 2 小時', '截止時間的摘要跟選項寫法一樣');
{ const c = M.changes({ auto_lock_full: true, 'rules.lock_before': 6, reminder_channel: '1', x: 1 }, { auto_lock_full: false, 'rules.lock_before': 0, reminder_channel: '2', x: 1 }, { ch: i => '#' + i }).map(x => x.name + '：' + x.from + ' → ' + x.to); ok(S(c) === S(['坐滿就鎖：開 → 關', '開始前多久鎖：6 小時 → 不用', '喊班頻道：#1 → #2']), '紀錄寫得出欄位名稱和前後值', c); }
ok(M.keys().every(k => !/^rules\.|_/.test(M.changes({ [k]: undefined }, { [k]: base()[k] === undefined ? '' : base()[k] })[0]?.name || '')), '每個設定在紀錄裡都有看得懂的名字');

// ---- 句子 ----
const V = ['日期', '時段'], T = (t, b, l) => M.checkText({ title: t, body: b, labels: l }, V, ['時段']);
ok(!T('好了', '{日期} {時段}').length, '正常句子通過');
ok(T('好了', '{日期}').some(e => /一定要留著 \{時段\}/.test(e)), '少必要變數');
ok(T('好了', '{時段} {房號}').some(e => /不認得 \{房號\}/.test(e) && /\{日期\} \{時段\}/.test(e)), '不認得的變數並列出可用的');
for (const x of ['{時段', '時段}', '{時段}{', '｛時段｝{時段}', '{}{時段}']) ok(T('a', x).some(e => /大括號/.test(e)), '大括號沒成對：' + x, T('a', x));
for (const x of ['@everyone', '@here', '@Everyone', '<@&123>']) ok(T('a', '{時段}' + x).some(e => /不能標記/.test(e)), '擋 ' + x);
ok(T('', '{時段}').length && T('a\nb', '{時段}').length && T('字'.repeat(81), '{時段}').length && T('a', '{時段}' + '字'.repeat(800)).length, '標題空白、換行、太長、內文太長');
ok(T('a', '{時段}', { b: '' }).length && T('a', '{時段}', { b: '{時段}' }).length && !T('a', '{時段}', { b: '好' }).length, '按鈕字');
const rows = globalThis.HelperDemoTexts.rows; ok(rows.length >= 97 && new Set(rows.map(r => r[0])).size === rows.length, '示範句子齊全', rows.length);
for (const r of rows) { const e = M.checkText({ title: r[4], body: r[5], labels: Object.fromEntries(r[6].map(b => [b[0], b[1]])) }, r[7], r[8]); ok(!e.length, '預設句子自己要通過檢查：' + r[0], e); }

ok(!rows.some(r => r[0][0] === 'C' && r[6].some(b => b[0] === 'late' || b[0] === 'no')) && !rows.some(r => r[0] === 'C04' || r[0] === 'C13') && rows.find(r => r[0] === 'C01')[6].map(b => b[0]).join() === 'here', '喊班只有「我到了」：沒有會晚到、不能到');

// ---- 圖片風格 ----
ok(M.LOOKS.length >= 6 && new Set(M.LOOKS.map(l => l.name)).size === M.LOOKS.length, '六組以上風格');
for (const l of M.LOOKS) { ok(M.contrast(l.accent, '#fffaf2') >= 4.5, l.name + ' 主色在底板上看得清楚', M.contrast(l.accent, '#fffaf2')); ok(M.inkOn(l.bg.colors).ok, l.name + ' 標題字看得清楚'); ok(M.DECOS.some(d => d[0] === l.deco), l.name + ' 裝飾存在'); }
const css = rd('css/helper.css'), va = n => new RegExp('--' + n + ':(#[0-9a-f]{6})').exec(css)[1];
for (const [f, b] of [['ink', 'bg'], ['ink2', 'card'], ['ink2', 'soft'], ['ink2', 'bg'], ['acc', 'acc-bg'], ['ok', 'ok-bg'], ['bad', 'bad-bg'], ['warn', 'warn-bg'], ['acc', 'card'], ['acc', 'soft'], ['ink', 'soft'], ['dim', 'tan'], ['btn-ink', 'btn']]) ok(M.contrast(va(f), va(b)) >= 4.5, `頁面文字對比 ${f} / ${b}`, M.contrast(va(f), va(b)));
for (const c of [...globalThis.HelperPic.PAL, ...globalThis.HelperPic.RUN]) ok(M.contrast('#70493f', c) >= 4.5, '格子上的字看得清楚 ' + c, M.contrast('#70493f', c));

ok(/\.pc-c>small\{[^}]*color:#70493f/.test(css), '格子裡的倍率用跟名字一樣的字色（上面逐色檢查過）');
{ const ch = /\.dr p\.ch\{background:(#[0-9a-f]{6})/.exec(css)[1]; ok(/\.dr p\.ch em,\.dr p\.ch i\{color:var\(--ink\)\}/.test(css) && M.contrast(va('ink'), ch) >= 4.5, '試排變動列看得清楚', M.contrast(va('ink'), ch)); }
ok(!/\.off \.nm\{[^}]*opacity/.test(css) && M.contrast(va('ink2'), '#ffffff') >= 4.5 && M.contrast(va('dim'), va('tan')) >= 4.5, '關閉的順序不用透明度，字看得清楚');

// ---- 私車兩位跑者 ----
const txt = (id, v) => { const m = M.find(id), x = { ...base(), ...v }; return typeof m.say === 'function' ? m.say(x) : m.say; };
ok(M.two(base()) && M.pushers(base()) === 3 && M.s6at(base()) === 'P3' && !M.two({ 'rules.runners_n': '1' }), '預設兩位跑者：推手三位、S6 坐 P3');
{ const R = n => ({ ...base(), 'rules.runners_n': n }); ok([1, 2, 3, 4, 5].map(n => M.pushers(R(String(n)))).join() === '4,3,2,1,0' && M.s6at(R('4')) === 'P5' && M.runs(R('9')) === 2, '跑者 1～5 位：推手位跟著減'); }
ok(/三個推手位/.test(txt('full')) && /四個推手位/.test(txt('full', { 'rules.runners_n': '1' })) && /^P3/.test(txt('s6')) && /^P2/.test(txt('s6', { 'rules.runners_n': '1' })), '說明跟著跑者數變', [txt('full'), txt('s6')]);
ok(/P1、P2/.test(txt('runners')) && /^跑者坐 P1，P2～P5/.test(txt('runners', { 'rules.runners_n': '1' })) && ['rsame', 'p2open'].every(i => M.find(i).show(base()) && !M.find(i).show({ 'rules.runners_n': '1' })), '一位跑者：說明跟著變，兩位才用得到的收起來');
for (const n of ['1', '2']) { const r = await globalThis.HelperDemo('admin')({ action: 'dry', values: { ...base(), 'rules.runners_n': n } }); for (const w of r.rows) { const a = w.seats.map(s => s[1]).filter(Boolean); ok(new Set(a).size === a.length && /^S6/.test(w.seats.find(s => s[0] === M.s6at({ 'rules.runners_n': n }))[2]), n + ' 位跑者的試排：每格的人不重複、S6 坐對位子', w); } }
ok(M.conflicts({ ...base(), 'rules.runner_hours': '晚上' }).some(c => c.bad) && !M.conflicts({ ...base(), 'rules.runner_hours': '20-24, 22-02' }).some(c => c.bad), '開車時段格式');
const nav = M.NAV.flatMap(g => g[1].map(x => x[0])); ok(['runner', 'attend', 'perm'].every(x => nav.includes(x)) && new Set(nav).size === nav.length && M.NAV[1][1].length === 3, '首頁分三組，有跑者、出勤、權限');
for (const m of M.MODS) ok(m.id === 'prio' || m.id === 'crew' || (M.GROUPS[m.sec] || []).some(g => g[1].includes(m.id)), m.id + ' 有排進小標');

// ---- 顏色：不用黑、不用接近黑 ----
{ const L = h => M.contrast(h, '#ffffff'), bad = [...new Set([css, ...JS.map(rd)].join('\n').match(/#[0-9a-f]{6}\b/g))].filter(h => L(h) > 10.5); ok(!bad.length, '沒有黑色或接近黑的顏色', bad.map(h => h + ' ' + L(h).toFixed(1))); }
ok(/#b4c5f3/.test(rd('js/helper-pic.js')) && /#b3e0f5/.test(rd('js/helper-pic.js')), 'P1、P2 用兩種藍');
{ const r = globalThis.HelperPic.rim('#f8cdbd', 182, 98, { frame: 'lace' }); ok(M.RIMS.length >= 4 && M.RIMS.every(x => typeof globalThis.HelperPic.rim('#f8cdbd', 482, 112, { frame: x[0] }) === 'string') && !/NaN|undefined/.test(r), '四種格子邊框畫得出來'); }

// ---- 示範的紀錄 ----
{ const d = globalThis.HelperDemo('admin'); await d({ action: 'set_many', values: { auto_lock_full: false, 'rules.lock_before': 3 } }); await d({ action: 'set_many', values: { auto_lock_full: false } }); const l = (await d({ action: 'log' })).items; ok(l.length === 2 && l[0].items.map(x => x.name + x.from + x.to).join() === '坐滿就鎖開關,開始前多久鎖6 小時3 小時', '示範紀錄列出每一項的前後值，沒變的不記', l); const f = (await d()).style.base.frames; ok(f.left.mode === 'rotate' && f.right.mode === 'rotate' && f.left.card === 1428 && f.right.card === 1430 && !f.left.pick.length, '相框預設輪流換，第一張 1428、1430'); }

// ---- 時數加權：S6 倍率＋時段清單（跟機器人同一套規則） ----
{ const sl = (...a) => a.map(x => ({ from: x[0], to: x[1], w: x[2] })), W = M.find('weight'), K = 'rules.hours_slot_weights';
  ok(W && W.sec === 'sign' && S(M.fields(W)) === S(['rules.hours_s6_weight', K]) && W.f[1].t === 'slots' && /開車只乘時段/.test(W.tail) && /不分車/.test(W.tail), '時數加權：兩個鍵、算法一句話、整個車隊共用');
  ok(M.DEF['rules.hours_s6_weight'] === 2 && S(M.DEF[K]) === '[]' && M.keys().includes(K), '預設 S6 ×2、沒有時段加權');
  ok(W.sum({ 'rules.hours_s6_weight': 2, [K]: sl([0, 8, 1.5]) }) === 'S6 ×2｜00–08 ×1.5' && W.sum({ 'rules.hours_s6_weight': 1.5, [K]: [] }) === 'S6 ×1.5' && W.sum({ [K]: sl([22, 2, 2], [0, 24, 0.5]) }) === 'S6 ×2｜22–02 ×2｜00–24 ×0.5', '摘要：S6 ×2｜00–08 ×1.5', W.sum({ 'rules.hours_s6_weight': 2, [K]: sl([0, 8, 1.5]) }));
  ok(M.slotsBad(sl([0, 8, 1.5], [22, 24, 2])) === '' && M.slotsBad(sl([22, 2, 1.5])) === '' && M.slotsBad(sl([0, 24, 3])) === '' && M.slotsBad([]) === '' && M.slotsBad(undefined) === '', '一般、跨午夜、整天、空的 → 可以');
  ok(/開始和結束一樣/.test(M.slotsBad(sl([3, 3, 2]))) && /整天請選 0 點到 24 點/.test(M.slotsBad(sl([3, 3, 2]))), '起迄一樣 → 擋，不當成整天', M.slotsBad(sl([3, 3, 2])));
  ok(/0\.5 到 3/.test(M.slotsBad(sl([0, 8, 0.4]))) && /0\.5 到 3/.test(M.slotsBad(sl([0, 8, 3.1]))) && /0\.5 到 3/.test(M.slotsBad(sl([0, 8, 0]))) && M.slotsBad(sl([0, 8, 0.5], [8, 9, 3])) === '', '倍率要在 0.5 到 3');
  ok(/重疊了（00 點兩邊都有）/.test(M.slotsBad(sl([0, 8, 1.5], [22, 2, 2]))) && /00–08 和 22–02/.test(M.slotsBad(sl([0, 8, 1.5], [22, 2, 2]))) && /重疊/.test(M.slotsBad(sl([0, 24, 2], [5, 6, 2]))), '重疊 → 說是哪兩段、哪個整點', M.slotsBad(sl([0, 8, 1.5], [22, 2, 2])));
  ok(/最多 8 段/.test(M.slotsBad(sl(...[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => [i, i + 1, 2])))) && M.slotsBad(sl(...[0, 1, 2, 3, 4, 5, 6, 7].map(i => [i, i + 1, 2]))) === '', '最多 8 段');
  ok(/整點/.test(M.slotsBad(sl([1.5, 3, 2]))) && /整點/.test(M.slotsBad(sl([0, 25, 2]))) && /整點/.test(M.slotsBad([null])), '不是整點、超出範圍、壞掉的資料 → 擋，不丟例外');
  ok(S(M.slotsClean(sl([20, 24, 1.2], [0, 8, 1], [8, 9, 1.456]))) === S(sl([8, 9, 1.46], [20, 24, 1.2])) && S(M.slotsClean(sl([0, 24, 1]))) === '[]', '存下來的樣子：×1 的段不留、照時間排、兩位小數', M.slotsClean(sl([20, 24, 1.2], [0, 8, 1], [8, 9, 1.456])));
  ok(M.conflicts({ ...base(), [K]: sl([3, 3, 2]) }).some(c => c.m === 'weight' && c.bad) && !M.conflicts({ ...base(), [K]: sl([22, 2, 2]) }).some(c => c.m === 'weight'), '衝突檢查擋下不合格的時段');
  const d = globalThis.HelperDemo('admin'), v0 = (await d()).main.values; ok(v0['rules.hours_s6_weight'] === 2 && S(v0[K]) === S(sl([0, 8, 1.5])), '示範資料有時數加權');
  let r = await d({ action: 'set_many', values: { [K]: sl([22, 2, 2], [3, 5, 1]), 'rules.hours_s6_weight': 1.5 } }); ok(S(r.rejected) === '{}' && S(r.fixed) === S({ [K]: sl([22, 2, 2]) }) && S((await d()).main.values[K]) === S(sl([22, 2, 2])), '示範：存回來的比送出的少（×1 的段被丟掉）', r.fixed);
  r = await d({ action: 'set_many', values: { [K]: sl([0, 8, 2], [6, 10, 2]), 'rules.hours_s6_weight': 9 } }); ok(/重疊/.test(r.rejected[K]) && /1 到 3/.test(r.rejected['rules.hours_s6_weight']) && S((await d()).main.values[K]) === S(sl([22, 2, 2])), '示範：不合格 → 退回、原本的不動', r.rejected);
  const ch = M.changes({ [K]: [] }, { [K]: sl([0, 8, 1.5]) }); ok(ch.length === 1 && ch[0].name === '時段加權' && ch[0].from === '沒設（全部 ×1）' && ch[0].to === '00–08 ×1.5', '紀錄裡寫得出前後值', ch);
  const q = (await globalThis.HelperDemo('qq')()).main.values; ok(K in q && 'rules.hours_s6_weight' in q, 'QQ 示範也有時數加權'); }
// ---- 示範：兩張試算表、功能開關 ----
{ const d = globalThis.HelperDemo('admin'), U = 'https://docs.google.com/spreadsheets/d/' + 'y'.repeat(30) + '/edit', g0 = await d();
  ok(g0.sheet.two === false && g0.sheet.two_ok === true && !('src_id' in g0.sheet) && !g0.mods && !g0.features, '示範（原本的）：一張表、沒有功能開關');
  let e = null; try { await d({ action: 'sheet', 'do': 'config', sheet_id: U.replace(/y/g, 'z'), src_id: 'abc' }); } catch (x) { e = x; } ok(e && e.status === 400 && /^對方的表：/.test(e.msg) && (await d()).sheet.sheet_id === g0.sheet.sheet_id, '示範：對方的表格式不對 → 兩張都不改', e);
  e = null; try { await d({ action: 'sheet', 'do': 'config', sheet_id: U, src_id: U }); } catch (x) { e = x; } ok(e && /同一張/.test(e.msg), '示範：兩張不能填同一張', e);
  let r = await d({ action: 'sheet', 'do': 'config', src_id: U }); ok(r.sheet.two === true && r.sheet.src_id === U && r.sheet.adopted === false && r.sheet.status.two.adopted === false && r.sheet.sheet_id === g0.sheet.sheet_id, '示範：接上對方的班表，還沒接手', r.sheet);
  e = null; try { await d({ action: 'sheet', 'do': 'sync', mode: 'bot' }); } catch (x) { e = x; } ok(e && e.status === 400 && e.body.code === 'two_mode', '示範：兩張表時不能用小幫手的班表蓋過去');
  r = await d({ action: 'sheet', 'do': 'sync', mode: 'sheet' }); ok(r.sheet.adopted === true && r.sheet.src_last, '示範：以對方的班表為準');
  r = await d({ action: 'sheet', 'do': 'config', src_id: '' }); ok(r.sheet.two === false && !('src_id' in r.sheet) && !('adopted' in r.sheet) && r.sheet.sheet_id, '示範：清空對方的表 → 回到一張表', r.sheet);
  e = null; try { await d({ action: 'mod', key: 'signup', value: false }); } catch (x) { e = x; } ok(e && e.status === 409, '示範：不是豬圈負責 → 409');
  const p = globalThis.HelperDemo('pig'), g = await p(); ok(g.mods.length === 10 && g.mods.map(m => m.id).join() === 'signup,room,callout,short,rank,farm,games,card,sheet,thanks' && Object.keys(g.features).length === 10 && g.sheet.two && g.sheet.adopted === false, '示範（豬圈）：10 個功能開關、接了對方的班表還沒接手', g.mods && g.mods.map(m => m.id));
  r = await p({ action: 'mod', key: 'signup', value: false }); ok(r.ok === true && r.mods[0].on === false && r.features.signup === false && !r.error, '示範：關掉報班排班');
  r = await p({ action: 'mod', key: 'games', value: true }); ok(r.ok === false && r.skipped[0].id === 'games' && /小豬養成/.test(r.skipped[0].why) && /小豬養成/.test(r.error) && r.features.games === false, '示範：小遊戲要先開小豬養成 → 沒改成、有原因', r);
  e = null; try { await p({ action: 'mod', key: 'nope', value: true }); } catch (x) { e = x; } ok(e && e.status === 400, '示範：沒有這個功能 → 400'); e = null; try { await p({ action: 'mod', key: 'signup', value: 'yes' }); } catch (x) { e = x; } ok(e && e.status === 400, '示範：開關不是開／關 → 400');
  r = await p({ action: 'mod', key: 'thanks', value: true }); ok(r.ok && (await p()).main.values.thanks_enabled === true, '示範：下班感謝跟設定裡的是同一個開關');
  const m = await globalThis.HelperDemo('pig-member')(); ok(!m.mods && m.features && m.features.room === true, '示範：成員拿不到開關清單，只知道哪些開著'); e = null; try { await globalThis.HelperDemo('pig-member')({ action: 'mod', key: 'room', value: false }); } catch (x) { e = x; } ok(e && e.status === 403, '示範：成員改 → 403');
  ok(M.NAV[2][1].some(x => x[0] === 'mods' && x[1] === '功能開關') && !!globalThis.HelperArt.icon.mods, '首頁有功能開關的入口與圖示');
  const ls = M.find('lsheet').f.filter(x => x.k === 'gsheet_dp_write')[0]; ok(ls.na({ sheet: { two: true } }) && !ls.na({ sheet: { two: false } }) && !ls.na({}) && /不適用/.test(ls.nah), '接了對方的班表：「報班寫回 D1、D2… 班表」標示不適用'); }

// ---- 示範資料的出勤 ----
{ const d = globalThis.HelperDemo('admin'), a = await d({ get: 'attend', q: { state: 'pending' } }); ok(a.pending === 1 && a.rows[0].name && a.settings.gates.length === 3, '示範出勤有待確認', a.pending); await d({ action: 'attend_decide', id: a.rows[0].id, verdict: 'late', minutes: 10 }); const b = await d({ get: 'attend', q: {} }); ok(b.pending === 0 && b.rows.some(r => r.min === 10), '確認後變成晚到');
  const m = await globalThis.HelperDemo('member')({ get: 'attend', q: {} }); ok(!m.rows && m.me.rows.every(r => r.uid === 'p1'), '成員只拿到自己的出勤'); }

// ---- 檔案格式看內容 ----
const by = (...a) => Uint8Array.from([...a, ...Array(12).fill(0)]);
ok(M.sniff(by(0x89, 0x50, 0x4e, 0x47)) === 'image/png' && M.sniff(by(0xff, 0xd8, 0xff)) === 'image/jpeg' && M.sniff(by(0x47, 0x49, 0x46, 0x38)) === 'image/gif' && M.sniff(Uint8Array.from(Buffer.from('RIFF0000WEBPVP8 '))) === 'image/webp', '認得四種格式');
ok(!M.sniff(Uint8Array.from(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'))) && !M.sniff(new Uint8Array(0)), 'SVG 與空檔不收');
ok(M.CHUNK % 3 === 0 && Math.ceil(M.MAX_FILE / M.CHUNK) <= 60 && Buffer.alloc(M.CHUNK).toString('base64').length <= 180000, '分段 ≤ 60 段、每段 ≤ 18 萬字');

// ---- 匯入 ----
const cur = { ...base(), reminder_channel: '1' };
let im = M.importOf({ kind: 'helper-settings', values: { signup_close_hours: '3', reminder_channel: '9', 'rules.blocked': { x: {} }, schedule_open: 'yes', nope: 1, __proto__x: 1 } }, cur);
ok(im && S(im.values) === '{"signup_close_hours":"3"}' && im.skip === 5, '匯入只收認得且型別對的；頻道、名單不收', im);
ok(M.importOf({}, cur) === null && M.importOf(null, cur) === null && M.importOf({ kind: 'helper-settings', values: 'x' }, cur) === null, '不是設定檔 → null');
ok(M.shown('signup_lock_trigger_time', { signup_lock_enabled: true }) && !M.shown('signup_lock_trigger_time', {}) && M.shown('rules.lock_before', { 'rules.lock_before': 6 }) && !M.shown('rules.lock_before', { 'rules.lock_before': 0 }) && !M.shown('rules.resort_at', { 'rules.resort': 'now' }), '沒用到的欄位收起來');

// ---- 靜態 ----
{ // 錯誤回應的拆解（js/helper-boot.js，helper.html 與 qq.html 共用）：例外原文不整句照登、檔名只收乾淨的、新欄位沒帶就照舊
  const box = {}; vm.runInNewContext(rd('js/helper-boot.js'), box); const R = box.HelperErr.read, mix = R({ code: "AttributeError: module 'neko_hub' has no attribute 'PIG'", status: 500, body: {} });
  ok(mix.note === 'AttributeError neko_hub.PIG 500' && /可能要補傳：neko_hub\.py$/.test(mix.files) && /程式出錯了/.test(mix.lo) && !mix.hi, '新舊檔混用的例外 → 類別、模組、要補傳的檔', mix);
  ok(R({ code: "ModuleNotFoundError: No module named 'pig_rank'", status: 500 }).files === '可能要補傳：pig_rank.py' && R({ code: "AttributeError: module 'os' has no attribute 'x'", status: 500 }).files === '' && R({ code: "KeyError: 'style'", status: 500 }).note === 'KeyError style 500', '少一個檔、不是機器人的模組、別的例外');
  const fx = R({ code: '主機上的檔案新舊不一致', status: 500, body: { code: 'host_mixed', files: ['neko_hub.py', '<b>', '../x', 7, 'a b.py'] } }); ok(fx.k === 'host_mixed' && fx.files === '要補傳的檔：neko_hub.py' && fx.note === 'host_mixed 500' && /新舊混在一起/.test(fx.lo) && fx.zh, '固定代碼與檔名：只收乾淨的檔名', fx);
  ok(R({ code: 'host_mixed', status: 500 }).hi && R({ code: 'part_failed', status: 500 }, true).hi && /[\u4e00-\u9fff]/.test(R({ code: 'x', status: 500, body: { code: 'part_failed', files: 'neko_board.py' } }, true).files), 'host_mixed、part_failed 兩種語言都有句子');
  const old = R({ code: '主機忙不過來，等一下再試一次', status: 503, body: { error: '主機忙不過來，等一下再試一次' } }); ok(!old.k && !old.files && !old.hi && !old.lo && old.note === '503', '沒帶新欄位 → 照舊', old);
  ok(R({ code: 'bot_gateway_error', status: 502, body: { upstream: 500 } }).hi && !R({ code: 'bot_gateway_error', status: 502, body: { upstream: 530 } }).hi && R({ code: 'bot_gateway_error', status: 502, body: { upstream: 530 } }).note === 'bot_gateway_error 530', '主機回 500 才說機器人出錯；502、530 這些照舊說連不上');
  ok(!R({ code: 'toString', status: 400 }).hi && !R({ code: 'x', status: 400, body: { code: 'constructor' } }).lo && !R({ code: '_py', status: 400 }).hi, '代碼撞到內建名字不會拿到怪東西');
  for (const f of ['helper.html', 'qq.html']) ok(rd(f).split('<script src=')[1].startsWith('"./js/helper-boot.js'), f + '：helper-boot.js 排在所有程式檔之前（不然收不到載入失敗）');
}
const html = rd('helper.html'), all = [html, css, ...JS.map(rd)].join('\n');
ok(/<meta name="robots" content="noindex, nofollow">/.test(html), 'noindex');
const rt = JSON.parse(rd('vercel.json')).routes.filter(r => r.dest === '/helper.html'); ok(rt.length === 2 && rt.every(r => /noindex/.test(r.headers['x-robots-tag'])), 'vercel 路由有 noindex 標頭');
for (const f of ['sitemap.xml', 'app.html', 'js/app.js']) ok(!/["'\/]helper(\.html|["'?#])/.test(rd(f)), '不進主站導覽與網站地圖：' + f);
ok(!/貓窩/.test(all), '不出現不能放的名字');
const em = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F]/u; ok(!em.test(all), '沒有 emoji', (all.match(em) || [])[0]);
for (const [re, n] of [[/\(\?<[=!]/, 'lookbehind'], [/\.at\(/, '.at()'], [/\?\?=|\?\?|\?\.[a-zA-Z(\[]/, '?? 或 ?.'], [/structuredClone\(/, 'structuredClone'], [/=>/, '箭頭函式'], [/\b(let|const)\s/, 'let／const']]) for (const f of JS) ok(!re.test(rd(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')), `${f} 舊 iPad 能跑：沒有 ${n}`);
ok(!/\binset:|aspect-ratio:|:is\(|@container/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'css 沒有舊 Safari 不支援的寫法');
for (const f of JS) for (const m of rd(f).matchAll(/(?<!function )\b(localStorage|sessionStorage)\.(get|set|remove)Item/g)) { const s = rd(f), i = s.lastIndexOf('try {', m.index); ok(i >= 0 && m.index - i < 90, `${f} 的 ${m[1]} 有包 try`); }
for (const m of html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)) ok(existsSync(new URL('../' + m[1].split('?')[0], import.meta.url)), '檔案存在：' + m[1]);   // 之後加上 ?v= 戳記也認得
console.log(fail ? `helper：${fail} 項失敗` : 'ok   helper：純函式與靜態檢查'); process.exit(fail ? 1 : 0);
