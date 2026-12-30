// 佈置班表問答（js/helper-look.js）與 QQ 群轉換（js/helper-qq.js）的純函式。node tests/helper-look.mjs
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
for (const f of ['helper-art', 'helper-mods', 'helper-sample', 'helper-pic', 'helper-look', 'helper-qq', 'helper-demo-texts', 'helper-demo', 'helper-link']) vm.runInThisContext(readFileSync(new URL('../js/' + f + '.js', import.meta.url), 'utf8'));
let bad = 0; const eq = (a, b, n) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL ' + n, JSON.stringify(a), '≠', JSON.stringify(b)); } }, ok = (c, n) => eq(!!c, true, n);
const L = globalThis.HelperLook, P = L.parse, Q = globalThis.HelperQQ, M = globalThis.HelperMods;

/* 26 位都找得到、圖都在 */
L.ROS.forEach(r => { eq(L.charas(r.name, true), [r.id], '名字 ' + r.name); r.nick.forEach(n => eq(L.charas(n, true)[0], r.id, '叫法 ' + n)); ok(existsSync(new URL('../img/gx/sd_' + r.id + '.webp', import.meta.url)), '圖 ' + r.id); });
eq(L.ROS.length, 26, '26 位'); eq(L.find('初音'), [21], '找初音'); eq(L.find('mi').includes(21), true, '找 mi');
/* 句子 */
eq(P('chara', '奏跟初音'), { chara: [17, 21] }, '兩位'); eq(P('chara', '冬弥和司'), { chara: [12, 13] }, '簡體'); eq(P('chara', '不要角色'), { chara: [] }, '不放角色'); eq(P('chara', '你好'), null, '看不懂');
eq(P('deco', '花、布丁還有小猪'), { deco: ['flower', 'pudding', 'pig'] }, '裝飾'); eq(P('deco', '抹茶蛋糕'), { deco: ['cake'], cake: 'matcha' }, '口味'); eq(P('deco', '都不要'), { deco: [] }, '都不要');
eq(P('color', '紫色淡一點'), { color: 'taro', tone: 'light' }, '顏色加深淺'); eq(P('color', '跟推角一樣'), { color: 'oshi' }, '照推角'); eq(P('done', '花少一點', { deco: ['flower'] }), { amount: 'less' }, '花少一點'); eq(P('done', '換成藍色'), { color: 'blue' }, '換成藍色');
eq(P('done', '不要布丁', { deco: ['pudding', 'star'] }), { deco: ['star'] }, '拿掉一種'); eq(P('done', '再加星星', { deco: ['pudding'] }), { deco: ['pudding', 'star'] }, '加一種'); eq(P('done', '不要相框'), { frame: 'none' }, '不要相框'); eq(P('done', '相框放瑞希', { chara: [17] }), { frame_chara: [20], frame: 'rotate' }, '相框人物');
eq(P('done', '猪少一点', { deco: ['pig', 'star'], qq: true }), { pig_amt: 2 }, 'QQ 豬少一點'); eq(P('done', '太多了', { deco: ['pig'], pig_amt: 2, qq: true }), { pig_amt: 1, amount: 'less' }, 'QQ 只有小豬'); eq(P('done', '花少一點', { deco: ['flower'] }), { amount: 'less' }, 'Discord 照舊');
/* 答案只留認得的代號 */
eq(L.clean({ chara: [17, 17, 99, '21', 3], deco: ['flower', 'x', 'flower'], color: 'red', tone: 'light', foo: 1 }), { chara: [17, 21], deco: ['flower'], tone: 'light' }, '不認得的丟掉'); eq(L.clean({ color: 'own' }), {}, '沒有圖就不是自己的背景');
eq(L.cleanTitle('  小@豬\u0000窩\u202e\n班 '), '小豬窩 班', '群名過濾'); eq(L.cleanTitle('字'.repeat(50)).length, 30, '群名長度'); eq(L.cleanTitle('<b>窩</b>'), '<b>窩</b>', '群名照原樣（畫面用文字節點）');
/* 樣式 */
globalThis.HelperDemo('qq'); const D = (await globalThis.HelperDemo('qq')()), base = D.style.base, cards = D.cards;
for (let c = 1; c <= 26; c++) {
  const s = L.toStyle({ chara: [c], deco: ['flower'] }, base, cards); eq([s.frames.left.chara, s.frames.right.chara, s.frames.on, s.deco], [c, c, true, 'custom'], '一位 ' + c); ok(s.frames.left.card && s.frames.right.card && s.frames.left.card !== s.frames.right.card, '兩格不同張 ' + c);
  ok(M.contrast(s.accent, '#fffaf2') >= 4.5, '主色看得清楚 ' + c); ok(/^#[0-9a-f]{6}$/.test(s.runner_colors[0]) && M.contrast('#70493f', s.runner_colors[0]) > 3.6, '跑者色 ' + c + ' ' + s.runner_colors[0]);
}
{ const s = L.toStyle({ deco: ['pig'] }, base, cards, true); eq([s.pig_amt, L.toStyle({ deco: ['pig'], pig_amt: 1 }, base, cards, true).pig_amt], [3, 1], '小豬預設很多'); }
{ const s = L.toStyle({ chara: [17, 21] }, base, cards, true); eq([Q.theme(s.color) !== null, s.color.hues.length, s.bg.colors], [true, 4, s.color.bg], 'QQ 照推角推出整組配色'); eq(L.toStyle({ chara: [17], color: 'sea' }, base, cards, true).color.hues, [200, 175, 35, 215], 'QQ 選海邊'); Q.THEMES.forEach(t => ok(M.contrast(Q.cells(Q.theme(t[0])).accent, '#ffffff') >= 4.5, '配色字夠清楚 ' + t[0])); for (let c = 1; c <= 26; c++) ok(M.contrast('#70493f', L.toStyle({ chara: [c] }, base, cards, true).runner_colors[0]) >= 3.6, 'QQ 跑者格 ' + c); }
eq([Q.theme({ bg: ['#fff', '#ffffff', '#ffffff'], hero: ['#ffffff', '#ffffff', '#ffffff'], hues: [1, 2, 3, 4] }), Q.theme('x'), Q.theme(null)], [null, null, null], '壞的配色不收'); eq(P('color', '海边', { qq: true }), { color: 'sea' }, 'QQ 海边');
{ const s = L.toStyle({}, base, cards); eq([s.deco, s.frames.on, s.chara], ['none', false, []], '全部略過＝素色'); }
{ const s = L.toStyle({ chara: [], frame_chara: [20, 5] }, base, cards); eq([s.chara, s.frames.on, s.frames.left.chara, s.frames.right.chara], [[], true, 20, 5], '不放角色仍可放相框'); }
{ const s = L.toStyle({ chara: [17, 21], frame: 'fixed' }, base, cards); eq([s.frames.left.mode, s.frames.right.mode], ['fixed', 'fixed'], '固定一張'); }
{ const s = L.toStyle({ chara: [17], frame_asset: ['', 'a1'], color: 'own', bg_asset: 'b1' }, base, cards); eq([s.frames.right.asset, s.frames.right.mode, s.bg.type, s.bg.asset], ['a1', 'fixed', 'image', 'b1'], '自己的圖'); }
{ const s = globalThis.HelperLink.styleOut(L.toStyle({ chara: [17, 21], deco: ['note', 'pig'], amount: 'more' }, base, cards)); eq([s.deco, s.deco_set, s.deco_amt, s.frames.items.map(f => f.cid), s.frames.items[0].sig], ['custom', ['note', 'pig'], 3, [17, 21], 'auto'], '送給機器人的形狀'); }

/* QQ：不適用的鍵拿掉、簡體、名字不轉 */
{ const v = D.main.values; Q.cut(D, M.MODS); ['reminder_channel', 'main_car_channel', 'signup_channels', 'rules.signup_roles', 'scheduler_role_on', 'room_anim', 'reminder_mention'].forEach(k => ok(!(k in v), 'QQ 不顯示 ' + k)); ['qq_bot_style', 'qq_bot_title', 'signup_close_hours', 'rules.runners_n'].forEach(k => ok(k in v, 'QQ 留著 ' + k)); eq(D.attend, false, 'QQ 沒有出勤'); }
{ const v = (await globalThis.HelperDemo('admin')()).main.values; ok(!('qq_bot_style' in v) && 'reminder_channel' in v, 'Discord 沒有版本選項、頻道照舊'); }
ok(Q.table(readFileSync(new URL('../data/t2s-chars.js', import.meta.url), 'utf8')), '讀得到對照表');
eq(Q.tr('伺服器設定的連結'), '群设置的链接', '用詞'); eq(Q.tr('徵貓中'), '征猪中', '徵貓中'); Q.names(() => ['陽臺', '龍']); eq(Q.tr('陽臺班表還沒儲存'), '陽臺班表还没保存', '群名不轉'); eq([Q.tr('龍'), Q.tr('龍車')], ['龍', '龙车'], '一個字的名字只在單獨出現時保留');
['ok_wait', 'no', 'cancel_part', 'board_full', 'gap_none', 'room_ask', 'call', 'title_set', 'fast', 'ok.tone', 'w.empty', 'b.board'].forEach((k, i) => eq(Q.catOf(k), ['报班', '报班', '取消', '查班表', '查班表', '房號', '喊班', '版本和設定', '其他', '報班', '圖上的字', '按鈕'].map(x => x === '报班' ? '報班' : x)[i], '分類 ' + k));
/* 沒有設定過人數時：Discord 兩位、QQ 一位 */
eq(M.two({}), true, 'Discord 預設兩位'); M.ONE = true; eq([M.two({}), M.two({ 'rules.runners_n': '2' })], [false, true], 'QQ 預設一位、可改兩位'); M.ONE = false;
Q.PIGS.forEach(x => ok(x.length === 2 && existsSync(new URL('../img/pig/' + x[0] + '.webp', import.meta.url)), '小豬圖 ' + x[0])); ok(existsSync(new URL('../img/pig/LICENSE.txt', import.meta.url)), '小豬授權檔');
/* 機器人的 kinds 是物件 */
eq(globalThis.HelperLink.page({ role: 'admin', main: { values: {} }, rules: { modules: [] }, style: { base: {}, kinds: [{ id: 'mine', name: 'x', own: [] }], cards: [] } }).style.kinds, ['mine'], 'kinds 收物件');
/* 頁面轉換層：QQ 的欄位要通過 */
{ const p = globalThis.HelperLink.page({ role: 'admin', platform: 'qq', guild: { name: '' }, main: { values: { qq_bot_style: 'neko' } }, rules: { modules: [] }, style: { base: { frames: { on: false, items: [] } }, look: { done: false }, kinds: ['schedule'], cards: [] } }); eq([p.platform, p.guild, p.style.look, p.style.kinds, p.main.values.qq_bot_style], ['qq', '', { done: false }, ['schedule'], 'neko'], 'link 帶過去'); }
console.log(bad ? bad + ' 項失敗' : 'ok   helper-look：問答、樣式與 QQ 轉換'); process.exit(bad ? 1 : 0);
