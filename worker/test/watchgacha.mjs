/* 卡池訂閱篩選（watch.js 的 gachaHit）：卡池詳情的「結束前提醒我」（gid）與「只提醒推角的池」（ch）。
   用法：node worker/test/watchgacha.mjs   任何一項失敗就 exit 1。 */
import { gachaHit, WATCH_KINDS } from '../src/watch.js';

let fail = 0;
const ok = (cond, name) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fail++; };

const fes = { id: '643', n: '[2026新春] 絢爛慶典招募', t: 'FES池', note: '4.25 BFES/153期伴生', ch: '遙, 杏, 彰人, 愛莉, KAITO' };
const bday = { id: '650', n: '[日野森志步] 生日池2026', t: '生日池', note: '當年x1+歷年生日復刻x3', ch: '志步' };
const ten = { id: '700', n: '限定招募', t: '普通限定池', note: '10連必中', ch: '鈴' };

ok(gachaHit(fes, {}) && gachaHit(bday, {}), '沒有條件：全部都中');
ok(gachaHit(fes, { filter: '限定' }) === false && gachaHit(ten, { filter: '限定' }), 'filter 照舊：名稱／類型／備註含字');
ok(gachaHit(fes, { gid: '643' }) && !gachaHit(bday, { gid: '643' }), 'gid：只中那一池');
ok(gachaHit(fes, { gid: 643 }), 'gid 數字字串都可以');
ok(gachaHit(fes, { gid: '' }) && gachaHit(fes, { gid: null }), 'gid 空的不當條件');
ok(gachaHit(bday, { ch: '志步' }) && !gachaHit(fes, { ch: '志步' }), 'ch：UP 角色完全比對');
ok(gachaHit(fes, { ch: '杏' }) && gachaHit(fes, { ch: '志步, 杏' }) && gachaHit(fes, { ch: '志步、KAITO' }), 'ch：多位任一位中就算');
ok(!gachaHit(ten, { ch: '連' }), 'ch「連」不會因為備註的「10連」誤中');
ok(!gachaHit(fes, { ch: '彰' }), 'ch 不做部分比對（彰≠彰人）');
ok(!gachaHit(fes, { gid: '643', ch: '志步' }), 'gid 與 ch 同時給：兩個都要成立');

const f = WATCH_KINDS.schedule.modes.gacha_end.fields;
ok(f.some(x => x.key === 'ch') && f.some(x => x.key === 'filter'), '「卡池結束」的表單有「只看 UP 角色」欄位');

if (fail) { console.log(fail + ' 項失敗'); process.exit(1); }
console.log('全部通過');
