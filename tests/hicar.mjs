// PRO SEK"AI" 的 car_read（js/hicar.js）：用真的 js/car.js carApi 配假回應，驗只送 GET、去識別碼、多隊多車不猜、各種錯誤分開講。
// 用法：node tests/hicar.mjs
import { run, clean } from '../js/hicar.js';
import { carMembers } from '../js/car.js';
import { HI_TOOLS } from '../js/hitools.js';
let fail = 0;
const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x).slice(0, 900))); if (!c) fail++; };

const GID = '123456789012345678', QG = 'qqg_ABCDEF0123456789ABCDEF0123456789', UID = '998877665544332211', KEY = 'sk-live_ABCDEFGHIJKLMNOPQRSTUV12345';
const seat = (pos, name, role, more) => Object.assign({ pos, name, role, bonus: name ? 3.7 : null, tags: [] }, more);
const row = (hour, more) => Object.assign({ hour, car_type: '蝦', locked: false, manual: false, applicants: 1, waitlist: ['胖虎'], p1: { name: '阿華', custom: false, bonus: 3.72 },
  seats: [seat('p2', '小明', 'pusher', { fp: 'FPSECRET', tags: [{ tag: 'TAGID', label: '加 discord.gg/abc123', color: '#fff', by: '999', vis: 'admin' }] }), seat('p3', '車隊', 'hold', { hold: true, bonus: null }), seat('p4', null, null), seat('p5', '玩家 7401234567890 a@b.com', 's6')] }, more);
const META = [{ key: 'schedule_open', label: '開放成員自助報班？', type: 'bool', section: '班表行為' }, { key: 'cars_enabled', label: '同時平行開幾台車', type: 'select', section: '多車排班', options: [{ value: '2', label: '2 台' }] },
  { key: 'board', label: '班表看板頻道', type: 'channel1', section: '班表行為', car_label: '此項分車' }, { key: 'gone', label: '舊頻道', type: 'channel1', section: '班表行為' }, { key: 'vol', label: '音量', type: 'range', section: '語音' },
  { key: 'chs', label: '可用頻道', type: 'channels', section: '語音' }, { key: 'gemini_token', label: '金鑰', type: 'text', section: '語音' }, { key: 'sheet', label: '試算表', type: 'text', section: '語音' }, { key: 'n', label: '說明', type: 'note', section: '語音' }];
const state = role => Object.assign({ guild: '菜根', p1: '阿華', today: '2026-12-26', role, team_mode: true, schedule_open: true, me_runner: true, cars: [{ no: 1, name: '一車' }, { no: 2, name: '二車' }], cars_max: 99,
  me: { '2026-12-26': [{ hour: '21:00', seat: 'p2', applied: false, waitlist: false, locked: true }] }, settings: {}, settings_meta: [], sections: [], channels: [], vchannels: [],
  days: [{ date: '2026-12-25', xday: true, rows: [row('25:00')] }, { date: '2026-12-26', rows: [row('20:00'), row('21:00', { p1: { name: '我', mine: true } }), row('22:00', { seats: ['p2', 'p3', 'p4', 'p5'].map(p => seat(p, '滿', 'pusher')) })] }] },
role === 'admin' ? { settings: { schedule_open: true, cars_enabled: '2', board: '5551112223334445', gone: '42', vol: '', chs: ['5551112223334445'], gemini_token: 'abc', sheet: 'https://docs.google.com/x ' + KEY }, settings_meta: META, sections: ['多車排班', '班表行為', '語音'], channels: [{ id: '5551112223334445', name: '看板' }] }
  : role === 'scheduler' ? { settings: { schedule_open: false, runner_same_slot: 'multi', schedule_board_channel: '5551112223334445', shortage_open_hours: 6 } } : {});
let guilds, over, log;
const reset = () => { guilds = [{ gid: GID, name: '菜根車隊', role: 'admin', cars: [{ no: 1, name: '一車' }], cars_max: 99, peek: true }]; over = {}; log = []; };
const API = { '/car/me': () => ({ guilds }), '/state': q => state(guilds.find(g => g.gid === q.get('gid')).role),
  '/members': () => ({ total: 3, members: [{ name: '小明', uid: UID, bonus: 370, s6_bonus: 0, multi: '單開', identity: 'pusher+s6', aliases: ['Ming'], power: 312345 }, { name: '小華', uid: '111', bonus: 300, identity: '' }] }),
  '/tags': () => ({ tags: [{ id: 'T1', label: '高倍', detail: '房號 12345，群 123456789', color: '#fff', visibility: 'admin' }], colors: ['#fff'] }),
  '/insight': () => ({ dates: ['2026-12-26'], total_slots: 8, filled: 6, rate: 75, shortage: [{ date: '2026-12-26', hour: '24:00', lack: ['P4'], no_s6: true, waitlist: [] }], rank: [{ name: '小明', count: 3 }] }),
  '/online': () => ({ hour: '21:00', run_planned: true, onduty: [{ pos: 'P2', name: '小明', role: 's6', bonus: 3, voice: '語音一', checked: true }], voice: [{ channel: '語音一', id: '777', count: 1, members: [{ name: '小明', display: 'MING#1', uid: UID, mute: true }] }], web: [{ name: '小明', uid: UID, role: 'admin', page: '班表', ago: 30 }], presence: { online: ['小明'], idle: [], dnd: [] }, presence_available: true }),
  '/status': () => ({ online: true, voice_connected: false, queue: [{ title: 'https://youtu.be/x', duration: 100, requester: '小明' }], queue_len: 1, gemini_keys: 3, openai: true, latency: 40 }) };
const app = () => { const A = { state: { g: '', carAs: GID }, GAMES_API: 'https://g', _carLinkOn: true, setState(p) { Object.assign(A.state, p); }, _toast() {}, loadCar: async () => true,
  fetchT: async (url, o) => { const u = new URL(url), p = u.pathname.slice('/car/api'.length); log.push([o.method, p, u.search, o.body, o.headers['X-Car-Link']]); const x = over[p] || over['*']; if (x === 'net') throw new TypeError('x'); if (x === 'slow') throw Object.assign(new Error('t'), { name: 'TimeoutError' });
    if (x) return new Response(x[1] === undefined ? '' : typeof x[1] === 'string' ? x[1] : JSON.stringify(x[1]), { status: x[0] }); return new Response(JSON.stringify(API[p](u.searchParams))); } };
  Object.assign(A, carMembers.call(A)); return A; };
globalThis.sessionStorage = { getItem: () => 'LINKTOKEN' }; globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const go = input => run(app(), input);

reset();
const whats = HI_TOOLS.find(t => t.name === 'car_read').input_schema.properties.what.enum, all = {};
for (const what of whats) all[what] = await go({ what });
all.set = await go({ what: 'settings', section: '語音' }); all.set2 = await go({ what: 'settings', section: '班表行為' });
const txt = JSON.stringify(all);
ok('每一種都讀得到', whats.every(w => !all[w].error && all[w].source), whats.filter(w => all[w].error).map(w => all[w]));
ok('編號、金鑰、網址、信箱、長數字一個都沒漏', ![GID, UID, KEY, 'FPSECRET', 'TAGID', '5551112223334445', 'discord.gg', 'a@b.com', 'youtu', 'docs.google', '7401234567890', '123456789', 'MING#1', '"777"', 'gemini', 'openai', 'peek', 'cars_max', '"gid"', '"uid"', '"fp"', 'LINKTOKEN'].filter(x => txt.includes(x)).length, [GID, UID, KEY, 'FPSECRET', 'TAGID', '5551112223334445', 'discord.gg', 'a@b.com', 'youtu', 'docs.google', '7401234567890', '123456789', 'MING#1', '"777"', 'gemini', 'openai', 'peek', 'cars_max', '"gid"', '"uid"', '"fp"'].filter(x => txt.includes(x)));
ok('5 位房號與綜合力留著', txt.includes('房號 12345') && all.members.members[0].power === 312345);
ok('只送 GET、沒有 body、不帶站長代管與個人連結', log.length > 10 && log.every(x => x[0] === 'GET' && !x[3] && !x[4] && !/[?&]as=/.test(x[2])), log.filter(x => x[0] !== 'GET' || x[3] || x[4]));
ok('路徑只有白名單', [...new Set(log.map(x => x[1]))].every(p => p in API));
ok('只有一隊一車：自動選，附隊名、車與身分', all.sched.team === '菜根車隊' && all.sched.car.no === 1 && all.sched.role === '管理員');
const d = all.sched.days;
ok('跨日時段寫實際鐘點並標示；空位不含車隊佔位', d[0].rows[0].time === '01-02' && d[0].rows[0].cross_day && d[1].rows[0].time === '20-21' && !d[1].rows[0].cross_day && d[1].rows[0].open.join() === 'P4' && d[1].rows[0].seats[1].hold, d);
ok('只列還有空位的', (await go({ what: 'sched', date: '2026-12-26', open_only: true })).total === 2);
const p1 = await go({ what: 'sched', limit: 1, offset: 1 }); ok('分頁', p1.total === 4 && p1.next_offset === 2 && p1.days[0].rows[0].time === '20-21', p1);
ok('日期格式不對會講', (await go({ what: 'sched', date: '明天' })).code === 'bad_value');
ok('我的班：座位與自己開車合成一筆', all.mine.cars[0].shifts.length === 1 && all.mine.cars[0].shifts[0].seat === 'P2' && all.mine.cars[0].shifts[0].as_runner && all.mine.cars[0].shifts[0].locked, all.mine);
ok('成員：身分轉中文；用編號查不到人', all.members.members[0].identity === '推者+S6' && (await go({ what: 'members', q: '99887' })).total === 0 && (await go({ what: 'members', q: 'ming' })).total === 1);
ok('設定：先列分類，再給值', all.settings.sections.map(x => x.name + x.count).join() === '多車排班1,班表行為3,語音4' && !all.settings.items, all.settings);
const v = Object.fromEntries(all.set.items.concat(all.set2.items).map(x => [x.name, x.value]));
ok('設定值轉成看得懂的', v['開放成員自助報班？'] === '開' && v['班表看板頻道'] === '看板' && v['舊頻道'] === '（已不存在）' && v['音量'] === '100%' && v['可用頻道'] === '看板' && v['金鑰'] === '（已隱藏）' && !('說明' in v) && all.set2.items.find(x => x.name === '班表看板頻道').per_car, v);

guilds[0].role = 'scheduler'; let r = await go({ what: 'settings' });
ok('排班身分：只有固定幾項，頻道只說有沒有設定', r.items.map(x => x.name + '＝' + x.value).join() === '開放報班＝關,同時段多位跑者＝多開,缺額報班的開放時數＝6,班表看板頻道＝已設定', r);
guilds[0].role = 'member'; r = await go({ what: 'settings' }); ok('成員：說明看不到設定', /成員/.test(r.note) && !r.items && !r.error);

reset(); guilds = [{ gid: GID, name: '菜根車隊', role: 'admin', cars: [{ no: 1, name: '一車' }, { no: 2, name: '二車' }] }, { gid: QG, name: 'QQ 車隊', role: 'member', cars: [{ no: 1, name: '一車' }] }];
r = await go({ what: 'sched' }); ok('多隊沒指定：列出來，不猜也不去讀', r.need === 'team' && r.teams.length === 2 && !r.error && log.every(x => x[1] === '/car/me') && !JSON.stringify(r).includes('qqg_'), r);
r = await go({ what: 'sched', team: '1' }); ok('多車沒指定：列出來', r.need === 'car' && r.cars.length === 2 && !r.error, r);
r = await go({ what: 'sched', team: '菜根車隊', car: 2 }); ok('名稱與車號指定', r.car.no === 2 && r.days.length && /car=2/.test(log[log.length - 1][2]));
ok('沒有的隊、沒有的車：再問一次', (await go({ what: 'sched', team: '不存在' })).need === 'team' && (await go({ what: 'sched', team: '1', car: 9 })).need === 'car');
log = []; r = await go({ what: 'mine', team: '1' }); ok('我的班沒指定車：每台都查', r.cars.length === 2 && log.filter(x => x[1] === '/state').length === 2);
guilds[1].name = '菜根車隊'; ok('兩隊同名：請使用者選', (await go({ what: 'tags', team: '菜根車隊' })).need === 'team');

for (const [name, set, code, re, link] of [
  ['沒登入', { '/car/me': [401, { error: 'need_login' }] }, 'need_login', /還沒登入/, /\/me\/account$/], ['沒綁定', { '/car/me': [403, { error: 'need_identity' }] }, 'need_identity', /綁定 Discord 或 QQ/, /\/me\/account$/],
  ['沒權限', { '/state': [403, { error: 'invalid token' }] }, 'no_access', /沒有這個車隊的權限/], ['機器人逾時', { '/state': [504, { error: 'bot_timeout' }] }, 'offline', /連不上，不是帳號問題/, /\/event\/car$/],
  ['機器人離線', { '*': [502, { error: 'bot_unreachable' }] }, 'offline', /連不上/, /\/event\/car$/], ['通道錯誤頁', { '*': [502, { error: 'bot_gateway_error', upstream: 530 }] }, 'offline', /連不上/], ['沒網路', { '*': 'net' }, 'offline', /連不上/], ['太久沒回', { '*': 'slow' }, 'offline', /連不上/],
  ['機器人太舊', { '/state': [404, { error: 'bot_not_updated' }] }, 'bot_old', /通知車隊管理員/], ['沒設定', { '*': [503, { error: 'car_not_configured' }] }, 'bot_old', /通知車隊管理員/], ['查太多', { '/state': [429, { error: 'too_many' }] }, 'too_many', /等一分鐘/],
  ['車關了', { '/state': [400, { error: '這台車已關閉', cars_enabled: 1 }] }, 'car_closed', /已經關閉/]]) {
  reset(); over = set; r = await go({ what: 'sched' }); ok('錯誤：' + name, r.code === code && re.test(r.error) && (link ? link.test(r.links[0].url) : true) && !JSON.stringify(r).includes(GID), r);
}
reset(); guilds = []; r = await go({ what: 'teams' }); ok('錯誤：不在任何車隊', r.code === 'no_team' && r.links.length === 1, r);
ok('清洗：一般文字不動', clean('推者 3.7 倍 12/26 21-22（房號 123456）') === '推者 3.7 倍 12/26 21-22（房號 123456）' && clean('ＱＱ１２３４５６７８') === 'ＱＱ（已隱藏）' && clean('見https://a.b/c，謝謝') === '見（已隱藏），謝謝');
const leak = ['進群 reurl.cc/Ab3dEf', '邀請 bit.ly/3xYz9', 'forms.gle/AbCd', 'lin.ee/AbCd', 'youtu.be/abc', 'mega.nz/file/abc', 'x.com?tok=abc', '小明 QQ 1234 5678', 'QQ 123 456 7890', 'QQ:1234-5678-90', '2026-12-26 QQ 1234 5678'].filter(x => /reurl|bit\.ly|gle|lin\.ee|youtu|mega|x\.com|abc|\d{3}[\s-]\d{3}|1234/i.test(clean(x)));
ok('清洗：沒有 http 的短網址、分段寫的號碼', !leak.length, leak.map(clean));
ok('清洗：日期、時段、房號、倍率不動', ['2026-12-26 20-22 房號 12345', '20-21 21-22 22-23 23-24', '12-26 20-22', '倍率 3.7/3.2/3.1', '小明/小華', 'P2/P3 缺'].every(x => clean(x) === x), ['2026-12-26 20-22 房號 12345', '20-21 21-22 22-23 23-24', '12-26 20-22', '倍率 3.7/3.2/3.1', '小明/小華', 'P2/P3 缺'].map(clean));
console.log(fail ? fail + ' 項沒過' : '全部通過'); process.exit(fail ? 1 : 0);
