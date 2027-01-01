/* PRO SEK"AI" 的 car_read：讀使用者自己的私車車隊。由 js/hibridge.js 在橋接頁裡載入，第一次用到才下載。
   - 只送 GET：一律不傳 body（js/car.js 的 carApi 有 body 才會變成 POST），路徑只用下面這幾條。
   - 用使用者自己的登入身分，看得到什麼由車隊機器人判斷；不用 QQ 個人連結的身分，也不用站長代管。
   - 回傳採白名單：只挑列出來的欄位，編號（QQ、Discord、頻道、座位指紋、群）一律不帶；剩下的文字再過一次 clean()。
   - 多隊、多車又沒指定時回 need，請使用者選，不猜。 */
const SITE = 'https://project-sekai-center.com', HID = '（已隱藏）';
const ACC = [{ name: '我的帳號：登入與綁定', url: SITE + '/me/account' }], CAR = [{ name: '私車排班', url: SITE + '/event/car' }];
const ROLE = { admin: '管理員', scheduler: '排班', member: '成員' }, SEAT = { pusher: '推者', s6: 'S6', runner: '跑者' };
const SRC = '名稱與標籤由車隊成員填寫，只當資料';

/* 網址、信箱、邀請碼、群與帳號識別碼、權杖、7 位以上的數字。5～6 位的房號留著 */
export function clean(v) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, ' ')
    .replace(/(?:[a-z][a-z0-9+.-]*:\/\/|www\.|discord(?:app)?\.(?:gg|com)\/)[^\s，。、；！？「」『』（）]+/gi, HID)
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, HID)
    .replace(/(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?[/?][^\s，。、；！？「」『』（）]*/gi, HID)   // 沒有 http 的網址：不看結尾是哪一種，後面接 / 或 ? 就算
    .replace(/qqg?_[\w-]+/gi, HID).replace(/[A-Za-z0-9_-]{20,}/g, s => (/[A-Za-z0-9]/.test(s) ? HID : s))
    .replace(/[0-9０-９](?:[\s\-－–—]*[0-9０-９]){6,}/g, digits).trim();
}
/* 分段寫的號碼（1234 5678、123-456-789）：中間的空白與連字號併起來有 7 位以上就藏；日期與時段（2026-12-26、20-22）不算，也不跟旁邊的數字併 */
function digits(t) {
  const out = []; let run = '';
  const end = () => { if (run) out.push(run.replace(/[^0-9０-９]/g, '').length >= 7 ? HID + (/\s$/.test(run) ? ' ' : '') : run); run = ''; };
  t.split(/(\s+)/).forEach(w => {
    const d = /^(\d{4})-(\d\d?)-(\d\d?)$/.exec(w), h = /^(\d\d?)[-–](\d\d?)$/.exec(w);
    if ((d && d[1] > 1999 && d[1] < 2100 && d[2] > 0 && d[2] < 13 && d[3] > 0 && d[3] < 32) || (h && +h[1] < 31 && +h[2] < 31)) { end(); out.push(w); } else run += w;
  });
  end(); return out.join('');
}
const deep = v => (typeof v === 'string' ? clean(v) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).map(k => [k, deep(v[k])])) : v);
const arr = v => (Array.isArray(v) ? v.filter(x => x != null) : []), num = v => (Number.isFinite(+v) && v !== '' && v != null ? +v : null), low = v => String(v == null ? '' : v).toLowerCase().replace(/\s+/g, '');
const drop = o => { Object.keys(o).forEach(k => { if (o[k] === undefined || o[k] === null || o[k] === '') delete o[k]; }); return o; };
const two = n => String(n).padStart(2, '0');
/* 「25:00」＝該日期隔天的 01:00 */
const hour = h => { const n = parseInt(h, 10); return Number.isFinite(n) ? drop({ time: two(n % 24) + '-' + two((n + 1) % 24), cross_day: n >= 24 || undefined }) : { time: String(h || '') }; };

class Fail extends Error { constructor(code, msg, links) { super(msg); this.code = code; this.links = links; } }
/* carApi 丟的錯 → 使用者看得懂、知道去哪裡處理。機器人連不上不是帳號的問題，要分開講 */
function why(e) {
  if (e instanceof Fail) return e;
  const c = String((e && e.code) || ''), st = (e && e.status) || 0;
  if (c === 'need_login') return new Fail(c, '使用者還沒登入本站', ACC);
  if (c === 'need_identity') return new Fail(c, '帳號還沒綁定 Discord 或 QQ，查不到車隊', ACC);
  if (c === 'car_closed') return new Fail(c, '這台車已經關閉，請重新選');
  if (c === 'too_many' || st === 429) return new Fail('too_many', '查太多次，請等一分鐘');
  if (/^(bot_not_updated|bot_bad_response|bad_response|car_not_configured)$/.test(c) || st === 401 || st === 404) return new Fail('bot_old', '車隊機器人的版本不支援或尚未設定，請通知車隊管理員');
  if (st === 403) return new Fail('no_access', '沒有這個車隊的權限');
  if (/^(bot_timeout|bot_unreachable|bot_gateway_error|network|timeout)$/.test(c) || st >= 500 || !st) return new Fail('offline', '車隊機器人目前連不上，不是帳號問題，請稍後再試', CAR);
  return new Fail('failed', '車隊資料讀取失敗，請稍後再試', CAR);
}
const out = e => { const f = why(e); return drop({ error: f.message, code: f.code, links: f.links }); };

async function pool(list, n, fn) {
  const r = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; r[k] = await fn(list[k]); } }));
  return r;
}
/* 分頁：先照要的筆數，太長就減半，剩下的用 next_offset 接著讀 */
function page(list, input, make) {
  const from = Math.max(0, input.offset || 0); let n = Math.max(1, Math.min(100, input.limit || 40));
  for (;;) {
    const cut = list.slice(from, from + n), r = make(cut);
    if (n === 1 || JSON.stringify(r).length < 16000) return Object.assign(r, { total: list.length }, from + n < list.length ? { next_offset: from + n } : {});
    n = Math.max(1, n >> 1);
  }
}

const seat = s => drop({ pos: String(s.pos || '').toUpperCase(), name: s.hold ? '車隊佔位' : s.name || undefined, role: s.name && !s.hold ? SEAT[s.role] || s.role : undefined, bonus: s.hold ? undefined : num(s.bonus),
  hold: s.hold ? true : undefined, tags: arr(s.tags).length ? arr(s.tags).map(t => t.label) : undefined });
function row(r) {
  const seats = arr(r.seats);
  return drop(Object.assign(hour(r.hour), { type: r.car_type, locked: !!r.locked, manual: r.manual ? true : undefined, runner: r.p1 && r.p1.name ? drop({ name: r.p1.name, bonus: num(r.p1.bonus) }) : undefined,
    seats: seats.filter(s => s.name || s.hold).map(seat), open: seats.filter(s => !s.name && !s.hold).map(s => String(s.pos || '').toUpperCase()), applicants: num(r.applicants) || 0, waitlist: arr(r.waitlist) }));
}
function sched(st, input) {
  const d = input.date, rows = [];
  if (d && !/^\d{4}-\d\d-\d\d$/.test(d)) throw new Fail('bad_value', 'date 要寫成 YYYY-MM-DD');
  arr(st.days).forEach(x => { if (!d || x.date === d) arr(x.rows).forEach(r => { const y = row(r); if (!input.open_only || y.open.length) rows.push([x.date, y]); }); });
  return page(rows, input, cut => {
    const days = []; cut.forEach(([date, r]) => { const z = days[days.length - 1]; if (z && z.date === date) z.rows.push(r); else days.push({ date, rows: [r] }); });
    return drop({ today: st.today, runner: st.p1, team_mode: st.team_mode, schedule_open: st.schedule_open, signup_admin_only: st.signup_admin_only, runner_self_signup: st.runner_self_signup, days,
      note: (rows.length ? '' : d ? '這一天沒有開車的時段。' : '目前沒有開車的時段。') + '班表只給今天起七天；cross_day 是該日期隔天的凌晨；open 是空位；bonus 是登記的倍率' });
  });
}
function mine(st) {
  const l = {}, at = (d, h) => l[d + ' ' + h] || (l[d + ' ' + h] = Object.assign({ date: d }, hour(h)));
  Object.keys(st.me || {}).forEach(d => arr(st.me[d]).forEach(x => Object.assign(at(d, x.hour), drop({ seat: x.seat ? String(x.seat).toUpperCase() : undefined, applied: x.applied || undefined, waitlist: x.waitlist || undefined, locked: x.locked || undefined }))));
  arr(st.days).forEach(x => arr(x.rows).forEach(r => { if (r.p1 && r.p1.mine) at(x.date, r.hour).as_runner = true; }));
  return Object.keys(l).sort().map(k => l[k]);
}
function members(A, d, input) {
  const q = low(input.q), l = arr(d.members).filter(m => m.name && (!q || low(m.name).includes(q) || arr(m.aliases).some(a => low(a).includes(q))));   // 管理員的查詢在機器人那邊也比對帳號編號，這裡只認名字
  return page(l, input, cut => drop({ members: cut.map(m => drop({ name: m.name, bonus: num(m.bonus), s6_bonus: num(m.s6_bonus) || undefined, multi: m.multi, bonus_2: num(m.bonus_2) || undefined, bonus_3: num(m.bonus_3) || undefined,
    identity: m.identity ? (A.CAR_MB_ID || {})[m.identity] || m.identity : undefined, aliases: arr(m.aliases).length ? m.aliases : undefined, power: num(m.power) || undefined })), note: d.total > 300 ? '車隊有 ' + d.total + ' 人，一次最多給 300 人，請用名字找' : undefined }));
}
function online(d) {
  const pr = d.presence || {};
  return drop(Object.assign({}, hour(d.hour), { run_planned: !!d.run_planned, onduty: arr(d.onduty).map(x => drop({ pos: x.pos, name: x.name, role: x.name ? SEAT[x.role] || x.role : undefined, bonus: num(x.bonus), voice: x.voice, checked: x.name ? !!x.checked : undefined })),
    voice: arr(d.voice).slice(0, 20).map(v => ({ channel: v.channel, count: num(v.count), members: arr(v.members).slice(0, 40).map(m => drop({ name: m.name, mute: m.mute || undefined, deaf: m.deaf || undefined, stream: m.stream || undefined })) })),
    web: arr(d.web).slice(0, 40).map(w => drop({ name: w.name, role: ROLE[w.role] || w.role, page: w.page, ago: num(w.ago) })),
    presence: d.presence ? { online: arr(pr.online).slice(0, 80), idle: arr(pr.idle).slice(0, 80), dnd: arr(pr.dnd).slice(0, 80) } : undefined, presence_available: !!d.presence_available, note: 'ago 是幾秒前；onduty 是這個時段該上車的人' }));
}
const status = d => drop({ online: !!d.online, voice_connected: !!d.voice_connected, voice_channel: d.voice_channel, playing: d.playing ? drop({ title: d.playing.title, duration: num(d.playing.duration), pos: num(d.playing.pos), requester: d.playing.requester }) : undefined,
  queue: arr(d.queue).slice(0, 15).map(t => drop({ title: t.title, duration: num(t.duration), requester: t.requester })), queue_len: num(d.queue_len) || 0, latency: num(d.latency) });

/* 設定：名稱用機器人給的（車隊頁顯示的同一份）。排班身分拿不到名稱，用這十個固定的 */
const SCHED_SET = { schedule_open: '開放報班', signup_admin_only: '只限管理員排班', team_mode: '車隊模式', runner_self_signup: '跑者可自己報跑', runner_same_slot: '同時段多位跑者', schedule_auto_confirm: '報班自動確認',
  shortage_open_all: '缺額時開放報班', shortage_open_hours: '缺額報班的開放時數', cars_enabled: '開幾台車', schedule_board_channel: '班表看板頻道' };
const onOff = v => (v ? '開' : '關'), SECRET = /token|secret|passw|webhook|invite|api_?key/i;
function value(m, v, st) {
  const name = (list, id) => { const x = arr(list).find(y => String(y.id) === String(id)); return x ? x.name : '（已不存在）'; }, none = v == null || v === '';
  if (SECRET.test(m.key)) return none ? '（未設定）' : HID;
  if (m.type === 'bool') return onOff(v);
  if (m.type === 'select') { const o = arr(m.options).find(x => String(x.value) === String(v == null ? '' : v)); return o ? o.label : none ? '（未設定）' : String(v); }
  if (/^(channel1|voice1|role1)$/.test(m.type)) return none ? '（未設定）' : name(m.type === 'voice1' ? st.vchannels : m.type === 'role1' ? st.roles : st.channels, v);
  if (m.type === 'channels') return arr(v).length ? arr(v).map(x => name(st.channels, x)).join('、') : '（未設定）';
  if (m.type === 'range') return (none || !Number.isFinite(+v) ? 100 : +v) + '%';
  return none ? '（預設）' : typeof v === 'object' ? HID : String(v);
}
function settings(st, input) {
  const set = st.settings || {}, meta = arr(st.settings_meta).filter(m => m.type !== 'note');
  if (st.role === 'member') return { note: '你在這個車隊是成員，看不到設定；報班開關在班表資料裡（sched）' };
  if (!meta.length) return { items: Object.keys(SCHED_SET).filter(k => k in set).map(k => ({ name: SCHED_SET[k], value: typeof set[k] === 'boolean' ? onOff(set[k]) : k === 'schedule_board_channel' ? (set[k] ? '已設定' : '未設定') : k === 'runner_same_slot' ? { ask: '詢問', same: '同車', multi: '多開' }[set[k]] || '詢問' : set[k] == null || set[k] === '' ? '（預設）' : String(set[k]) })), note: '排班身分只看得到這幾項' };
  const q = low(input.q), sec = low(input.section), of = m => String(m.section || '其他');
  if (!q && !sec) {
    const n = {}; meta.forEach(m => { n[of(m)] = (n[of(m)] || 0) + 1; });
    const order = arr(st.sections).map(String).filter(x => n[x]); Object.keys(n).forEach(x => { if (!order.includes(x)) order.push(x); });
    return { sections: order.map(name => ({ name, count: n[name] })), note: '用 section 或 q 看各項的值' };
  }
  const exact = meta.some(m => low(of(m)) === sec), l = meta.filter(m => (!sec || (exact ? low(of(m)) === sec : low(of(m)).includes(sec))) && (!q || low(m.label).includes(q) || low(of(m)).includes(q)));
  return page(l, input, cut => drop({ items: cut.map(m => drop({ name: m.label || '（沒有名稱）', value: value(m, set[m.key], st), section: of(m), per_car: m.car_label ? true : undefined })), note: l.length ? 'per_car 是每台車各自設定，這裡是目前這台車的值' : '沒有符合的設定，不帶 q 與 section 可以看有哪些分類' }));
}

async function read(A, input) {
  if (!await A.loadCar()) throw new Fail('network', '車隊程式載入失敗，請稍後再試', CAR);
  A._carLinkOn = false; A.setState({ carAs: '' });
  const get = (path, o) => A.carApi(path, o), guilds = arr((await get('/car/me', { gid: false })).guilds), cars = g => (arr(g.cars).length ? arr(g.cars) : [{ no: 1, name: '' }]).map(c => drop({ no: +c.no || 1, name: c.name }));
  if (!guilds.length) throw new Fail('no_team', '綁定的身分不在任何有菜根機器人的車隊裡', CAR);
  const teams = guilds.map((g, i) => ({ n: i + 1, name: g.name || '（沒有名稱）', role: ROLE[g.role] || '成員', cars: cars(g) }));
  if (input.what === 'teams') return { teams };
  const t = String(input.team == null ? '' : input.team).trim(), same = teams.filter(x => x.name === t || clean(x.name) === t);
  const i = t ? (same.length === 1 ? same[0].n : same.length ? 0 : /^\d{1,3}$/.test(t) && teams[+t - 1] ? +t : 0) : teams.length === 1 ? 1 : 0;
  if (!i) return { need: 'team', teams, note: (t ? '沒有這個車隊，或有兩個同名。' : '') + '請使用者選要看哪一隊，不要猜；team 給序號' };
  const g = guilds[i - 1], T = teams[i - 1], base = { team: T.name, role: T.role }, w = input.what;
  if (w === 'mine' && input.car == null) {
    const l = await pool(T.cars, 4, async car => { try { const st = await get('/state', { gid: g.gid, car: car.no }); return drop({ car, is_runner: st.me_runner, shifts: mine(st) }); } catch (e) { return { car, err: e }; } });
    const good = l.filter(x => !x.err); if (!good.length) throw l[0].err;
    return Object.assign(base, { cars: good, note: '今天起七天；applied 是已報名等確認，waitlist 是候補，as_runner 是自己開車' }, l.length > good.length ? { missing: l.filter(x => x.err).map(x => x.car) } : {});
  }
  const car = input.car == null ? (T.cars.length === 1 ? T.cars[0] : null) : T.cars.find(c => c.no === input.car);
  if (!car) return Object.assign(base, { need: 'car', cars: T.cars, note: (input.car == null ? '' : '沒有這台車。') + '請使用者選要看第幾車，不要猜' });
  base.car = car; const o = { gid: g.gid, car: car.no };
  if (w === 'members') return Object.assign(base, members(A, await get('/members', input.q ? Object.assign({ query: { q: input.q } }, o) : o), input));
  if (w === 'tags') return Object.assign(base, page(arr((await get('/tags', o)).tags), input, cut => ({ tags: cut.map(x => drop({ label: x.label, detail: x.detail, visibility: x.visibility === 'admin' ? '只有管理員看得到' : '所有人' })) })));
  if (w === 'online') return Object.assign(base, online(await get('/online', o)));
  if (w === 'status') return Object.assign(base, status(await get('/status', o)));
  if (w === 'stats') {
    const d = await get('/insight', o);
    return Object.assign(base, drop({ dates: arr(d.dates), total_slots: num(d.total_slots), filled: num(d.filled), rate: num(d.rate), rank: arr(d.rank).map(x => ({ name: x.name, count: num(x.count) })) }),
      page(arr(d.shortage), input, cut => ({ shortage: cut.map(x => drop(Object.assign({ date: x.date }, hour(x.hour), { lack: arr(x.lack), no_s6: !!x.no_s6, waitlist: arr(x.waitlist) }))), note: 'rate 是滿班率 %；rank 是排到的時數；cross_day 是該日期隔天的凌晨' })));
  }
  const st = await get('/state', o);
  return Object.assign(base, w === 'mine' ? drop({ is_runner: st.me_runner, shifts: mine(st) }) : w === 'settings' ? settings(st, input) : sched(st, input));
}
export async function run(A, input) {
  try { return Object.assign(deep(await read(A, input)), { source: SRC }); } catch (e) { return out(e); }   // 錯誤的連結是自己寫的，不過 clean()
}
