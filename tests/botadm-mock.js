// 機器人管理（page=botadm）的本機假後端（只供開發與 tests/botadm.mjs 瀏覽器測試）。
// 跟 tests/car-mock.js 同一套開關：只有 localhost／127.0.0.1 且網址帶 ?carmock=<模式> 時，car-mock.js 才會載入，
// 它在轉給 /car/api/* 之前先把 /api/botadmin/* 交給這裡。tests/ 不在正式站的部署裡。
// 身分（carmock 模式）：owner＝站長（is_admin，兩個機器人都看得到全部伺服器）
//                       admin＝一般伺服器管理員（只管 111；SEKAI 機器人是 full 等級，可以離開／清除，不能封鎖）
//                       out＝沒登入　其他模式＝登入但不是任何伺服器的管理員
// 額外狀況開關：sessionStorage 'sekai-mockBA' 或執行中改 globalThis.__mockBA（每次請求都重讀）：
//   off＝兩個機器人都還沒設定（bot_not_configured）　old＝機器人沒更新（bot_not_updated）
//   down＝機器人連不上（502）　nodc＝沒綁 Discord　refresh＝要重新讀取我管理的伺服器　rate＝寫入回 429
// 資料（設定、清除、封鎖、紀錄）存在 sessionStorage 'sekai-mockBAdb'，重新整理後還在，才測得到「值有存下來」。

const SECTIONS = [{ id: 'general', label: '等級與貨幣' }, { id: 'welcome', label: '歡迎訊息' }, { id: 'autoreact', label: '自動反應' }, { id: 'ai', label: 'AI 聊天' }, { id: 'channels', label: '可用頻道' }];
// 同 bot/src/core/settings-schema.js 的 settingsMeta()（正式資料由機器人在執行時給，這裡只抄一份畫面用得到的）
const META = [
  { key: 'xp', label: '聊天經驗值', type: 'bool', section: 'general', effect: 'both', hint: '關閉後聊天與使用指令都不加經驗值' },
  { key: 'currency', label: '貨幣名稱', type: 'text', section: 'general', effect: 'both', minLen: 1, maxLen: 8, hint: '例如 水晶、金幣、貓罐頭' },
  { key: 'quizReward', label: '問答獎勵', type: 'int', section: 'general', effect: 'both', min: 0, max: 1000, hint: '答對一題給的貨幣數量' },
  { key: 'welcomeChannel', label: '歡迎訊息頻道', type: 'channel1', section: 'welcome', effect: 'container', hint: '留空＝關閉歡迎訊息' },
  { key: 'welcomeText', label: '歡迎訊息內容', type: 'text', section: 'welcome', effect: 'container', maxLen: 300, hint: '{user} 會換成新成員，{server} 換成伺服器名稱' },
  { key: 'autoreact', label: '關鍵字自動反應', type: 'map', section: 'autoreact', effect: 'container', maxItems: 30, keyMaxLen: 30, maxLen: 60, hint: '訊息包含關鍵字時加上表情（Unicode 或 <:name:id>）' },
  { key: 'ai.enabled', label: 'AI 聊天', type: 'bool', section: 'ai', effect: 'both' },
  { key: 'ai.style', label: '個性風格', type: 'select', section: 'ai', effect: 'both', options: [['lively', '活潑'], ['warm', '溫暖'], ['tsundere', '傲嬌'], ['sharp', '毒舌'], ['calm', '正經']].map(([value, label]) => ({ value, label })) },
  { key: 'ai.name', label: '機器人自稱的名字', type: 'text', section: 'ai', effect: 'both', maxLen: 12, hint: '留空＝預設名字' },
  { key: 'ai.persona', label: '額外人設', type: 'text', section: 'ai', effect: 'both', maxLen: 300, hint: '例如「是這個伺服器的吉祥物，最愛珍奶」' },
  { key: 'channels', label: '固定頻道', type: 'channels', section: 'channels', effect: 'both', maxItems: 25, hint: '不選＝所有頻道都能用；管理員的設定指令不受限' },
];
const DEF = { xp: true, currency: '水晶', quizReward: 15, welcomeChannel: '', welcomeText: '', autoreact: { '早安': '<:wave:1234567890>', 'gg': '👍' }, 'ai.enabled': true, 'ai.style': 'lively', 'ai.name': '', 'ai.persona': '', channels: [] };
const CHANNELS = [{ id: '9001', name: '一般' }, { id: '9002', name: '公告' }, { id: '9003', name: '機器人指令' }];
const now = () => Math.floor(Date.now() / 1000);
const DAY = 86400;

function seed() {
  const t = now();
  return {
    sekai: {
      '111111': { name: '測試伺服器', icon: null, members: 120, in_guild: true, blocked: false, data: { players: 34, commands: 812, cooldowns: 5 }, set: {}, trash: null },
      '222222': { name: '第二伺服器', icon: 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6', members: 48, in_guild: true, blocked: false, data: { players: 8, commands: 40, cooldowns: 0 }, set: {}, trash: null },
      '333333': { name: '已經離開的伺服器', icon: null, members: 0, in_guild: false, blocked: false, data: { players: 3, commands: 9, cooldowns: 0 }, set: {}, trash: null },
      '444444': { name: '洗版伺服器 🎉', icon: null, members: 9, in_guild: false, blocked: true, data: { players: 0, commands: 0, cooldowns: 0 }, set: {}, trash: null },
    },
    blocked: { '444444': { name: '洗版伺服器 🎉', reason: '大量洗版', by: '站長', at: t - 3 * DAY } },
    trashList: { '555555': { name: '清掉的伺服器', at: t - DAY, by: '站長', players: 12 } },
    presence: { status: 'online', activity: { type: 'playing', text: '世界計畫' } },
    caigen: {
      '111': { name: '菜根車隊', kind: 'dc', members: 9, data: { members: 9, schedule_days: 4, seidan: 2, tags: 6, log: 40 } },
      'qqg_MOCKQQ01': { name: 'QQ 車隊', kind: 'qq', members: 30, data: { members: 30, schedule_days: 1, seidan: 0, tags: 0, log: 3 } },
    },
    log: [
      { id: 'l3', at: t - 3600, who: '菜根', as_role: 'admin', bot: 'sekai', gid: '111111', guild_name: '測試伺服器', action: 'setting', key: 'currency', before: '水晶', after: '金幣', reason: null, status: 'ok', error: null },
      { id: 'l2', at: t - 2 * 3600, who: '站長', as_role: 'owner', bot: 'sekai', gid: '444444', guild_name: '洗版伺服器', action: 'block', key: null, before: null, after: null, reason: '大量洗版', status: 'ok', error: null },
      { id: 'l1', at: t - 3 * DAY, who: '菜根', as_role: 'admin', bot: 'sekai', gid: '111111', guild_name: '測試伺服器', action: 'setting', key: 'xp', before: true, after: false, reason: null, status: 'fail', error: 'discord_error' },
    ],
    n: 10,
  };
}
const load = () => { try { const x = JSON.parse(sessionStorage.getItem('sekai-mockBAdb') || 'null'); if (x && x.sekai) return x; } catch (e) {} return seed(); };
const save = db => { try { sessionStorage.setItem('sekai-mockBAdb', JSON.stringify(db)); } catch (e) {} };
const sw = () => { try { return globalThis.__mockBA != null ? String(globalThis.__mockBA) : (sessionStorage.getItem('sekai-mockBA') || ''); } catch (e) { return ''; } };
const E = (J, st, error, message, extra) => J(Object.assign({ error, message }, extra || {}), st);

/* 回傳 Response（或 Promise<Response>）。mode＝carmock 模式，J＝car-mock 的 JSON 回應工廠 */
export function baMock(path, q, m, body, mode, J) {
  const flag = sw(), owner = mode === 'owner', admin = mode === 'admin';
  if (mode === 'out') return E(J, 401, 'need_login', '請先登入');
  const db = load();
  const rest = path.slice('/api/botadmin/'.length).split('/');
  const nodc = flag === 'nodc';
  if (rest[0] === 'me') {
    return J({ owner, discord: !nodc, qq: false, bots: {
      sekai: { configured: flag !== 'off', need: owner ? '' : nodc ? 'discord' : flag === 'refresh' ? 'refresh' : '' },
      caigen: { configured: flag !== 'off', owner_api: owner, need: '' },
    } });
  }
  if (flag === 'off') return E(J, 503, 'bot_not_configured', '這個機器人的網頁管理尚未啟用');
  if (flag === 'old') return E(J, 404, 'bot_not_updated', '機器人尚未更新，這部分功能暫時無法使用');
  if (flag === 'down') return E(J, 502, 'bot_unreachable', '機器人目前連不上');
  const t = now();
  const audit = (row) => { db.log.unshift(Object.assign({ id: 'm' + (++db.n), at: t, who: owner ? '站長' : '菜根', as_role: owner ? 'owner' : 'admin', key: null, before: null, after: null, reason: null, status: 'ok', error: null }, row)); save(db); return db.log[0].id; };
  const mine = gid => owner || (admin && (gid === '111111' || gid === '111'));

  // ---------- 紀錄 ----------
  if (rest[0] === 'log') {
    const bot = q.get('bot') || '', gid = q.get('gid') || '', lim = Math.min(+(q.get('limit') || 50) || 50, 100), before = q.get('before') || '';
    if (!owner && (!bot || !gid)) return E(J, 400, 'bad_request', '缺少參數');
    if (!owner && !mine(gid)) return E(J, 403, 'not_guild_admin', '你不是這個伺服器的管理員');
    let rows = db.log.filter(r => (!bot || r.bot === bot) && (!gid || r.gid === gid));
    if (before) { const i = rows.findIndex(r => r.id === before); rows = i >= 0 ? rows.slice(i + 1) : rows; }
    const page = rows.slice(0, lim).map(r => owner ? r : Object.assign({}, r, { reason: r.action === 'block' || r.action === 'unblock' ? null : r.reason }));
    return J({ log: page, more: rows.length > lim });
  }
  const bot = rest[0];
  if (bot !== 'sekai' && bot !== 'caigen') return E(J, 400, 'bad_bot', '沒有這個機器人');

  // ---------- 機器人狀態（站長） ----------
  if (rest[1] === 'presence') {
    if (!owner) return E(J, 403, 'not_owner', '此功能僅限站長');
    if (m === 'POST') {
      if (flag === 'rate') return E(J, 429, 'too_many', '操作太頻繁，請稍後再試');
      const before = db.presence;
      db.presence = body.reset ? { status: 'online', activity: { type: '', text: '' } } : { status: body.status, activity: { type: (body.activity || {}).type || '', text: (body.activity || {}).text || '' } };
      audit({ bot, gid: null, guild_name: null, action: 'presence', before, after: db.presence });
    }
    return J(Object.assign({}, db.presence, { default: { status: 'online', activity: { type: '', text: '' } }, applied: true, gateway: { enabled: true, connected: true }, guild_count: Object.keys(db.sekai).length }));
  }

  // ---------- 伺服器清單 ----------
  if (rest[1] === 'guilds') {
    if (bot === 'sekai') {
      if (nodc && !owner) return E(J, 403, 'need_discord', '請先綁定 Discord');
      if (flag === 'refresh' && !owner) return J({ guilds: [], need: 'refresh' });
      const all = Object.entries(db.sekai).map(([gid, g]) => ({ gid, name: g.name, icon: g.icon, members: g.members, players: g.data.players, has_data: g.data.players > 0, in_guild: g.in_guild, blocked: g.blocked }));
      if (owner) return J({ guilds: all, blocked: Object.entries(db.blocked).map(([gid, b]) => Object.assign({ gid }, b)), trash: Object.entries(db.trashList).map(([gid, b]) => Object.assign({ gid, until: b.at + 7 * DAY }, b)), capped: false });
      return J({ guilds: all.filter(g => mine(g.gid) && g.in_guild).map(g => ({ gid: g.gid, name: g.name, icon: g.icon })), invite: 'https://discord.com/oauth2/authorize?client_id=1&scope=bot' });
    }
    const all = Object.entries(db.caigen).map(([gid, g]) => ({ gid, name: g.name, kind: g.kind, members: g.members, role: owner ? 'owner' : 'admin', blocked: false }));
    if (owner) return J({ guilds: all, blocked: [], trash: [], owner_api: true });
    return J({ guilds: all.filter(g => mine(g.gid)), owner_api: false });
  }

  // ---------- 單一伺服器 ----------
  if (rest[1] !== 'guild' || !rest[2]) return E(J, 404, 'not_found', '沒有這個路徑');
  const gid = decodeURIComponent(rest[2]), op = rest[3] || '';
  if (bot === 'caigen') {
    const g = db.caigen[gid];
    if (!g || !mine(gid)) return E(J, 403, 'not_guild_admin', '你不是這個伺服器的管理員');
    if (!op && m === 'GET') {
      if (owner) return J({ guild: { gid, name: g.name, kind: g.kind, members: g.members }, role: 'owner', data: g.data, can: { leave: g.kind !== 'qq', clear: true, restore: false, block: true }, car_url: '/event/car?g=' + encodeURIComponent(gid) + '&carTab=settings&carAs=' + encodeURIComponent(gid) });
      return J({ guild: { gid, name: g.name, kind: g.kind, members: g.members }, role: 'admin', can: { leave: true, clear: true, restore: false, block: false }, car_url: '/event/car?g=' + encodeURIComponent(gid) + '&carTab=settings' });
    }
    if (op === 'action' && m === 'POST') {
      const cf = String(body.confirm || '').normalize('NFC').trim();
      if (cf !== g.name && cf !== gid.slice(-6)) return E(J, 400, 'bad_confirm', '確認文字不符');
      if (flag === 'rate') return E(J, 429, 'too_many', '操作太頻繁，請稍後再試');
      const id = audit({ bot, gid, guild_name: g.name, action: body.action });
      return J({ ok: true, pending: true, msg: '已送出，菜根機器人處理中', audit_id: id });
    }
    return E(J, 405, 'method_not_allowed', '不支援這個方法');
  }
  const g = db.sekai[gid];
  if (!mine(gid) || (!owner && (!g || !g.in_guild))) return E(J, 403, 'not_guild_admin', '你不是這個伺服器的管理員，或機器人已不在這個伺服器');
  if (!g) return E(J, 404, 'guild_unknown', '找不到這個伺服器');
  const settings = Object.assign({}, DEF, g.set);
  const full = owner || admin;   // 假資料裡的 admin 是伺服器擁有者等級
  if (!op && m === 'GET') {
    return J({
      guild: { gid, name: g.name, icon: g.icon, members: g.members, in_guild: g.in_guild, blocked: g.blocked },
      role: owner ? 'owner' : 'full', settings, meta: META, sections: SECTIONS, channels: CHANNELS, data: g.data,
      can: { leave: full, clear: full, restore: full, block: owner }, trash: g.trash ? { at: g.trash.at, until: g.trash.at + 7 * DAY } : null,
      invite: 'https://discord.com/oauth2/authorize?client_id=1&scope=bot', build: 'worker',
    });
  }
  if (op === 'setting' && m === 'POST') {
    if (flag === 'rate') return E(J, 429, 'too_many', '操作太頻繁，請稍後再試');
    const meta = META.find(x => x.key === body.key);
    if (!meta) return E(J, 400, 'bad_key', '沒有這個設定');
    let v = body.value;
    if (meta.type === 'bool' && typeof v !== 'boolean') return E(J, 400, 'bad_value', '格式不對', { key: meta.key });
    if (meta.type === 'int' && (!Number.isInteger(v) || v < meta.min || v > meta.max)) return E(J, 400, 'bad_value', '超出範圍', { key: meta.key });
    if (meta.type === 'text') { v = String(v).trim(); if ((meta.minLen && v.length < meta.minLen) || v.length > meta.maxLen) return E(J, 400, 'bad_value', '長度不對', { key: meta.key }); }
    const before = settings[meta.key];
    g.set[meta.key] = v;
    const id = audit({ bot, gid, guild_name: g.name, action: 'setting', key: meta.key, before, after: v });
    return J({ ok: true, key: meta.key, value: v, before, audit_id: id });
  }
  if (op === 'action' && m === 'POST') {
    const a = body.action, cf = String(body.confirm || '').normalize('NFC').trim();
    if ((a === 'block' || a === 'unblock') && !owner) return E(J, 403, 'not_owner', '此功能僅限站長');
    if (cf !== g.name.normalize('NFC').trim() && cf !== gid.slice(-6)) return E(J, 400, 'bad_confirm', '確認文字不符');
    if (flag === 'rate') return E(J, 429, 'too_many', '操作太頻繁，請稍後再試');
    let out = { ok: true };
    if (a === 'leave') { if (!g.in_guild) out.already = true; g.in_guild = false; out.msg = '機器人已離開「' + g.name + '」'; out.invite = 'https://discord.com/oauth2/authorize?client_id=1&scope=bot'; }
    else if (a === 'clear') { g.trash = { at: t, data: g.data, set: g.set }; g.data = { players: 0, commands: 0, cooldowns: 0 }; g.set = {}; out.msg = '已清除「' + g.name + '」的資料'; out.undo_until = t + 7 * DAY; }
    else if (a === 'restore') {
      if (!g.trash) return E(J, 404, 'no_backup', '沒有可以復原的資料');
      if ((g.data.players > 0 || Object.keys(g.set).length) && !body.force) return E(J, 409, 'has_data', '這個伺服器已經有新資料');
      g.data = g.trash.data; g.set = g.trash.set; g.trash = null; out.msg = '已復原「' + g.name + '」的資料';
    } else if (a === 'block') { g.blocked = true; g.in_guild = false; db.blocked[gid] = { name: g.name, reason: body.reason || '', by: '站長', at: t }; out.msg = '已封鎖「' + g.name + '」'; }
    else if (a === 'unblock') { g.blocked = false; delete db.blocked[gid]; out.msg = '已解除封鎖「' + g.name + '」'; }
    else return E(J, 400, 'bad_request', '沒有這個動作');
    out.audit_id = audit({ bot, gid, guild_name: g.name, action: a, reason: body.reason || null });
    return J(out);
  }
  return E(J, 405, 'method_not_allowed', '不支援這個方法');
}
