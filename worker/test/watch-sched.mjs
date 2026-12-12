/* 排程提醒（watch.js 的 schedule：活動開始／結算）的回歸測試：只限推角、附上段位。用法：node worker/test/watch-sched.mjs   任何一項失敗就 exit 1。 */
import { parseEventInfo, eventHasChara, charaList, gachaHit, WATCH_KINDS, _test } from '../src/watch.js';

let fail = 0;
const ok = (cond, name, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(extra === undefined ? '' : extra).slice(0, 300))); if (!cond) fail++; };

/* 1. event-info.js 解析：第 13 欄加成角色、第 16 欄 WL 章節角色 */
const js = '/* x */\nexport const EVENT_INFO={"ev":[[187,"A","marathon","ln","a",1,2,3,4,5,6,"cute",[[2,"ln"],[21,"ln"]],[],"r",[],[],0,0,"",0],' +
  '[188,"B","marathon","ln","b",1,2,3,4,5,6,"pure",[[1,"ln"]],[],"r",[],[],0,0,"",0],' +
  '[190,"WL","world_bloom","","c",1,2,3,4,5,6,"",[[21,"vs"]],[],"r",[[1,6,1,2,3],[2,14,1,2,3]],[],0,0,"",0]],"rw":{}}';
const map = parseEventInfo(js);
ok(JSON.stringify(map[187]) === '[2,21]', '加成角色', map[187]);
ok(map[190].includes(6) && map[190].includes(14) && map[190].includes(21), 'WL 各章角色也算', map[190]);
ok(eventHasChara(map, 187, 2) === true && eventHasChara(map, 188, 2) === false, '判斷推角');
ok(eventHasChara(map, 999, 2) === null, '還沒有資料的期數回 null（不猜）');
let threw = false; try { parseEventInfo('nope'); } catch (e) { threw = true; }
ok(threw, '格式不對會丟錯（這一輪記成錯誤，不是靜靜不提醒）');

/* 2. 表單規格：event_end 多了 chara 與 tier，都是選填 */
const f = WATCH_KINDS.schedule.modes.event_end.fields.map((x) => x.key);
ok(f.includes('chara') && f.includes('tier') && f.includes('end_kind'), 'event_end 欄位', f);
ok(WATCH_KINDS.schedule.modes.event_start.fields.some((x) => x.key === 'chara'), 'event_start 也能只限推角');
ok(WATCH_KINDS.schedule.modes.event_end.fields.every((x) => !x.required), '都是選填');

/* 3. 判斷：假的資料源 */
const t = 1_800_000_000;
const iso = (s) => new Date(s * 1000).toISOString();
const evs = [
  { id: 187, name: 'A', start_at: iso(t - 86400 * 5), aggregate_at: iso(t + 2 * 3600), closed_at: iso(t + 30 * 3600) },
  { id: 188, name: 'B', start_at: iso(t + 86400), aggregate_at: iso(t + 86400 * 9), closed_at: iso(t + 86400 * 10) },
];
let borderCalls = 0, infoCalls = 0;
const snap = {
  events: async () => evs,
  evinfo: async () => { infoCalls++; return map; },
  border: async () => { borderCalls++; return { id: 187, player_border_rankings: [{ rank: 1000, score: 3456789 }] }; },
  live: async () => ({}), gachas: async () => [],
};
const a = await _test.scheduleTargets('event_end', { what: 'event_end', chara: 2 }, snap, t);
ok(a.length === 1 && a[0].evId === 187, '只限推角：只留咲希是加成角色的 187', a.map((x) => x.evId));
ok(/推角/.test(a[0].extra), '提醒內容寫出推角');
const b = await _test.scheduleTargets('event_end', { what: 'event_end', chara: 1 }, snap, t);
ok(b.length === 1 && b[0].evId === 188, '一歌 → 188', b.map((x) => x.evId));
const c = await _test.scheduleTargets('event_end', { what: 'event_end' }, snap, t);
ok(c.length === 2, '不限推角：兩期都在', c.length);
ok(infoCalls === 2, '不限推角時不抓 event-info', infoCalls);

const r = await _test.detectSchedule({}, { what: 'event_end', before_h: 3, tier: 1000 }, null, snap, t);
ok(r.fires.length === 1 && /T1000：目前 3,456,789/.test(r.fires[0].body), '附上段位的榜線分數', r.fires.map((x) => x.body));
ok(borderCalls === 1, '一輪只抓一次榜線', borderCalls);
const r2 = await _test.detectSchedule({}, { what: 'event_end', before_h: 3, tier: 1000 }, r.state, snap, t + 60);
ok(r2.fires.length === 0, '同一期不重複提醒');
const r3 = await _test.detectSchedule({}, { what: 'event_end', before_h: 3, chara: 1 }, null, snap, t);
ok(r3.fires.length === 0, '推角不是這期加成角色就不提醒');
const r4 = await _test.detectSchedule({}, { what: 'event_start', before_h: 30, chara: 1 }, null, snap, t);
ok(r4.fires.length === 1 && /B（第 188 期）/.test(r4.fires[0].title), '推角活動開始前提醒', r4.fires.map((x) => x.title));
const r5 = await _test.detectSchedule({}, { what: 'event_end', before_h: 3 }, null, snap, t);
ok(r5.fires.length === 1 && !/段位/.test(r5.fires[0].body), '沒選段位就不附', r5.fires.map((x) => x.body));

/* 4. 網站「我的推角」的推角提醒：多位推角、卡池開放只看 UP 角色、角色生日 */
ok(JSON.stringify(charaList('2, 17,99,x')) === '[2,17]' && JSON.stringify(charaList(2)) === '[2]' && charaList('').length === 0 && charaList(0).length === 0, '推角欄位：一位、多位、不認得的丟掉');
const m1 = await _test.scheduleTargets('event_start', { what: 'event_start', chara: '1,2' }, snap, t);
ok(m1.length === 2, '多位推角：任一位是加成角色就算', m1.map((x) => x.evId));
ok(/一歌/.test(m1.find((x) => x.evId === 188).extra) && !/咲希/.test(m1.find((x) => x.evId === 188).extra), '提醒只寫出這期有的那位', m1.map((x) => x.extra));
ok(WATCH_KINDS.schedule.modes.gacha_start.fields.some((x) => x.key === 'ch'), '卡池開放也能只看 UP 角色');
ok(gachaHit({ ch: '遙, 杏' }, { ch: '杏,奏' }) && !gachaHit({ ch: '遙' }, { ch: '杏,奏' }), '卡池 UP 角色比對');
ok(!!WATCH_KINDS.schedule.modes.bday, '角色生日模式');
const tb = Math.floor(Date.UTC(2027, 9, 4, 12) / 1000);   // 2027/10/04 20:00 台灣時間，遙生日 10/5 前 4 小時
const bd = await _test.scheduleTargets('bday', { what: 'bday', chara: '6,17' }, snap, tb);
const b6 = bd.filter((x) => /^bd:6:/.test(x.key)).map((x) => x.at).sort((a, b) => a - b);
ok(b6[0] === Math.floor(Date.UTC(2027, 9, 4, 16) / 1000), '生日當天 00:00 台灣時間', b6.map((x) => new Date(x * 1000).toISOString()));
const rb = await _test.detectSchedule({}, { what: 'bday', before_h: 24, chara: '6,17' }, null, snap, tb);
ok(rb.fires.length === 1 && /桐谷遙/.test(rb.fires[0].title) && /角色生日/.test(rb.fires[0].title), '生日前 24 小時內提醒，奏（2/10）還沒到', rb.fires.map((x) => x.title));
const rb2 = await _test.detectSchedule({}, { what: 'bday', before_h: 24, chara: '6,17' }, rb.state, snap, tb + 600);
ok(rb2.fires.length === 0, '同一年的生日不重複提醒');

/* 5. 冷卻中到期的提醒：撐不到冷卻結束的要放行（urgent），撐得到的照舊交給主迴圈擋 */
const cA = await _test.detectSchedule({ last_fired: t - 60, cooldown_s: 3 * 3600 }, { what: 'event_end', before_h: 3 }, null, snap, t);
ok(cA.urgent === true && cA.fires.length === 1 && cA.state.notified.some((x) => x.k === 'ev:187:aggregate'), '冷卻結束前就過期的目標：冷卻中也送', cA);
const cB = await _test.detectSchedule({ last_fired: t - 60, cooldown_s: 300 }, { what: 'event_end', before_h: 3 }, null, snap, t);
ok(cB.urgent === false && cB.fires.length === 1, '冷卻過後還來得及的不放行', cB.urgent);
const cC = await _test.detectSchedule({ last_fired: t - 60, cooldown_s: 3 * 3600 }, { what: 'event_end', before_h: 3 }, cA.state, snap, t + 60);
ok(cC.fires.length === 0 && cC.urgent === false, '放行過的不重複', cC.fires.length);

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
