/* 排程提醒（watch.js 的 schedule：活動開始／結算）的回歸測試：只限推角、附上段位。用法：node worker/test/watch-sched.mjs   任何一項失敗就 exit 1。 */
import { parseEventInfo, eventHasChara, WATCH_KINDS, _test } from '../src/watch.js';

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

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
