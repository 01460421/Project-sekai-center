/* 網站「機器人管理」的機器人端：網站（worker/src/botadmin.js）簽好 /admin/<op> 送來，驗完簽章（core/admin-auth.js）後交給這裡。

   權限一律在這裡由簽章裡的 actor 重新判斷，不相信網站給的結論：網站就算有 bug，也不會變成跨伺服器改設定。
     owner  ：actor.own === 1（網站確認過是站台管理員），有設 BOT_OWNER_UIDS 時 uid 還要在名單裡
     full   ：Discord 伺服器擁有者或有「管理員」（0x8）權限
     manage ：有「管理伺服器」（0x20）權限
   manage 以上可以看與改設定；full 以上可以 leave／clear／restore（還要看 ADMIN_GUILD_DESTRUCTIVE）；block／unblock／presence 只有 owner。

   跟平台有關的動作（列伺服器、查成員、離開、改狀態）都由 platform 注入，測試用假的；Workers 版用 restPlatform() 包 REST 與 Gateway。
   只讀的查詢不呼叫 store.guild()：那會替每個查到的伺服器建一筆預設紀錄。 */

import { SECTIONS, SETTINGS_VERSION, settingDef, validateSetting, readSettings, applySetting, settingsMeta } from './settings-schema.js';
import { GUILD_DEFAULTS } from './store.js';
import { PRESENCE_STATUSES, ACTIVITY_TYPES } from './gateway-presence.js';

export const TRASH_TTL_MS = 7 * 24 * 3600e3;
const CACHE_MS = 60e3;
const OP_CACHE = 50;
const ID_RE = /^\d{5,25}$/;
const CTRL_RE = /[\u0000-\u001f\u007f-\u009f]/g;
const PERM_ADMIN = 0x8n, PERM_MANAGE = 0x20n;
const INVITE_PERMS = '277025508416';

/* 錯誤碼 → [HTTP 狀態, 繁中訊息]。網站只放行這份名單裡的碼，其他一律當成「機器人回應異常」 */
export const ADMIN_ERRORS = {
  bad_signature: [401, '簽章驗證失敗。'],
  admin_not_configured: [503, '機器人的網頁管理尚未啟用。'],
  bot_not_configured: [409, '機器人還沒完成 Discord 設定。'],
  already: [409, '這個操作已經完成過了。'],
  has_data: [409, '這個伺服器目前已有新的資料；要用備份覆蓋請選擇強制復原。'],
  too_large: [413, '請求內容太大。'],
  not_owner: [403, '這個操作僅限站台管理員。'],
  not_guild_admin: [403, '你不是這個伺服器的管理員，或機器人已不在這個伺服器。'],
  need_discord: [403, '請先綁定 Discord 帳號。'],
  need_full_admin: [403, '這個操作需要伺服器擁有者或具有管理員權限的成員。'],
  policy_off: [403, '機器人的設定不允許伺服器管理員執行這個操作。'],
  bad_request: [400, '請求格式不正確。'],
  bad_gid: [400, '伺服器 ID 格式不正確。'],
  bad_key: [400, '沒有這個設定項目。'],
  bad_value: [400, '設定值不正確。'],
  bad_confirm: [400, '確認文字不符。'],
  unknown_op: [400, '機器人不支援這個操作，可能需要更新。'],
  guild_unknown: [404, '機器人不在這個伺服器，也沒有它的資料。'],
  no_backup: [404, '沒有可以復原的備份（從未清除，或已超過 7 天）。'],
  presence_rate: [429, '狀態改得太頻繁，請稍後再試。'],
  discord_error: [502, 'Discord 暫時沒有回應，請稍後再試。'],
  internal: [500, '機器人內部錯誤。'],
};

class AdminError extends Error {
  constructor(code, message, extra) { super(code); this.code = code; this.msg = message; this.extra = extra || null; }
}
const E = (code, message, extra) => new AdminError(code, message, extra);

/* 錯誤碼 → { status, body }；介接層（worker.js）回 503／401／413／409 也用這個，訊息格式才一致 */
export function adminErrorResponse(code, extra = {}, message) {
  const [status, msg] = ADMIN_ERRORS[code] || ADMIN_ERRORS.internal;
  return { status, body: { error: ADMIN_ERRORS[code] ? code : 'internal', message: message || msg, ...extra } };
}

/* ADMIN_GUILD_DESTRUCTIVE：none｜leave｜leave+clear。沒設＝leave+clear；打錯字當成 none（寧可少給權限） */
export function parsePolicy(v) {
  const s = v == null ? '' : String(v).trim().toLowerCase();
  const value = s === '' ? 'leave+clear' : ['none', 'leave', 'leave+clear'].includes(s) ? s : 'none';
  return { value, leave: value !== 'none', clear: value === 'leave+clear' };
}
/* BOT_OWNER_UIDS：逗號或空白分隔；沒設回 null（不限制） */
export function parseOwnerUids(v) {
  if (v == null) return null;
  const list = (Array.isArray(v) ? v : String(v).split(/[\s,]+/)).map(x => String(x).trim()).filter(Boolean);
  return list.length ? new Set(list) : null;
}
/* 確認文字：伺服器名稱（NFC、去頭尾空白、完全相同）或伺服器 ID 的末 6 碼。只是防手滑，不是安全機制 */
export function confirmMatches(confirm, name, gid) {
  const c = String(confirm == null ? '' : confirm).normalize('NFC').trim();
  if (!c) return false;
  const n = String(name || '').normalize('NFC').trim();
  return (!!n && c === n) || c === String(gid).slice(-6);
}

const iconUrl = (gid, hash) => (typeof hash === 'string' && /^(a_)?[0-9a-f]{32}$/.test(hash) ? `https://cdn.discordapp.com/icons/${gid}/${hash}.png?size=64` : null);
const size = o => (o && typeof o === 'object' ? Object.keys(o).length : 0);
function deepEq(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && deepEq(a[k], b[k]));
}

/* 回收區超過 7 天的資料丟掉（Workers 版由 tick 呼叫）。回傳丟掉的伺服器 id */
export async function purgeTrash(store, now = Date.now()) {
  const tr = store.data.global.trash;
  if (!tr) return [];
  const old = Object.keys(tr).filter(gid => !(tr[gid] && Number(tr[gid].at) + TRASH_TTL_MS > now));
  if (!old.length) return [];
  const w = store.global('trash', {});
  for (const gid of old) { delete w[gid]; await store.dropTrash(gid); }
  return old;
}

/* Workers 版的 platform：REST（不重試模式）＋ Gateway 在線保持器。rest／presence 可以給物件或回傳物件的函式
   （BotDO 的 /bootstrap 會換掉 this.rest，用函式才拿得到最新的） */
export function restPlatform({ rest, presence } = {}) {
  const R = typeof rest === 'function' ? rest : () => rest;
  const P = typeof presence === 'function' ? presence : () => presence;
  const o = { noRetry: true };
  return {
    listGuilds: () => R().listGuilds(o),
    guild: gid => R().guild(gid, o),
    member: (gid, uid) => R().member(gid, uid, o),
    channels: gid => R().channels(gid, o),
    leave: gid => R().leaveGuild(gid, o),
    presenceGet: () => { const p = P(); return p ? { ...p.presence(), default: { ...p.defaults }, gateway: { enabled: !!p.enabled, connected: !!p.connected } } : null; },
    presenceSet: v => { const p = P(); return p ? (v ? p.setPresence(v) : p.resetPresence()) : { applied: false }; },
  };
}

/* createAdmin({ store, bot, platform, policy, ownerUids, now, app, build, log })
   policy：ADMIN_GUILD_DESTRUCTIVE 原字串；ownerUids：BOT_OWNER_UIDS 原字串或陣列；app：{id,name} 或回傳它的函式。
   回傳 { handle(op, body) → {status, body}, roleOf, listGuilds, tickGuilds, purgeTrash } */
export function createAdmin({ store, bot, platform, policy, ownerUids, now = () => Date.now(), app = null, build = 'worker', log = () => {} } = {}) {
  const pol = parsePolicy(policy);
  const owners = parseOwnerUids(ownerUids);
  const appInfo = () => { const a = typeof app === 'function' ? app() : app; return a && a.id ? { id: String(a.id), name: String(a.name || '') } : null; };
  const invite = gid => { const a = appInfo(); return a ? `https://discord.com/oauth2/authorize?client_id=${a.id}&scope=bot%20applications.commands&permissions=${INVITE_PERMS}&guild_id=${gid}&disable_guild_select=true` : null; };

  /* ---- DO 記憶體裡的快取（DO 休眠就清掉，正好） ---- */
  let listCache = null;                    // { at, guilds, capped, byId }
  const guildCache = new Map();            // gid → { at, value }
  const verdicts = new Map();              // gid:dc → { at, role|null }（只給 guild、check 用）
  const channelCache = new Map();          // gid → { at, list }
  const opResults = new Map();             // op_id → { gid, action, body }
  const presenceTimes = [];
  const fresh = (e, t) => e && t - e.at < CACHE_MS;
  const capMap = (m, n = 500) => { while (m.size > n) m.delete(m.keys().next().value); };

  async function listGuilds(force = false) {
    const t = now();
    if (!force && fresh(listCache, t)) return listCache;
    const r = await platform.listGuilds();
    const guilds = (r && Array.isArray(r.guilds) ? r.guilds : []).filter(g => g && ID_RE.test(String(g.id)));
    listCache = { at: t, guilds, capped: !!(r && r.capped), byId: new Map(guilds.map(g => [String(g.id), g])) };
    return listCache;
  }
  const joined = async gid => (await listGuilds()).byId.get(gid) || null;
  /* 離開後馬上從快取拿掉：不然 60 秒內畫面還會顯示「在伺服器裡」 */
  const dropJoined = gid => { if (listCache && listCache.byId.delete(gid)) listCache.guilds = listCache.guilds.filter(g => String(g.id) !== gid); verdicts.forEach((_, k) => { if (k.startsWith(gid + ':')) verdicts.delete(k); }); };

  async function guildObj(gid, force) {
    const t = now(), c = guildCache.get(gid);
    if (!force && fresh(c, t)) return c.value;
    const value = await platform.guild(gid);
    guildCache.set(gid, { at: t, value }); capMap(guildCache);
    return value;
  }
  async function channelsOf(gid, inGuild) {
    if (!inGuild) return [];
    const t = now(), c = channelCache.get(gid);
    if (fresh(c, t)) return c.list;
    const list = (await platform.channels(gid) || []).filter(ch => ch && ID_RE.test(String(ch.id))).map(ch => ({ id: String(ch.id), name: String(ch.name || '') }));
    channelCache.set(gid, { at: t, list }); capMap(channelCache);
    return list;
  }

  const isOwner = a => !!a && a.own === 1 && (!owners || owners.has(a.uid));
  const peekG = k => store.data.global[k] || {};

  /* 用 Discord 的資料算角色：@everyone（id＝伺服器 id）加上成員每個角色的權限做 OR；權限是字串，可能超過 2^53，用 BigInt */
  function computeRole(g, m, dc, gid) {
    if (!g || !m) return null;
    if (String(g.owner_id || '') === dc) return 'full';
    const roles = new Map((Array.isArray(g.roles) ? g.roles : []).map(r => [String(r && r.id), r]));
    let perms = 0n;
    for (const id of [gid, ...(Array.isArray(m.roles) ? m.roles : [])]) {
      const r = roles.get(String(id));
      if (r) { try { perms |= BigInt(String(r.permissions)); } catch { /* 壞值當 0 */ } }
    }
    if (perms & PERM_ADMIN) return 'full';
    if (perms & PERM_MANAGE) return 'manage';
    return null;
  }

  /* mode：cached（guild、check：伺服器與結論都可用 60 秒快取）、member（setting：成員現查）、fresh（action：全部現查） */
  async function roleOf(actor, gid, mode = 'cached') {
    if (typeof gid !== 'string' || !ID_RE.test(gid)) throw E('bad_gid');
    if (isOwner(actor)) return 'owner';
    if (!actor || !actor.dc) throw E('need_discord');
    // 機器人不在的伺服器：不打 Discord，直接回同一句（回應時間不會透露「伺服器存在但你不是管理員」）
    if (!(await joined(gid))) throw E('not_guild_admin');
    const vk = `${gid}:${actor.dc}`, t = now();
    if (mode === 'cached') { const v = verdicts.get(vk); if (fresh(v, t)) { if (!v.role) throw E('not_guild_admin'); return v.role; } }
    let role = null;
    try {
      const g = await guildObj(gid, mode === 'fresh');
      const m = await platform.member(gid, actor.dc);
      role = computeRole(g, m, actor.dc, gid);
    } catch (e) {
      if (!(e && (e.status === 403 || e.status === 404))) throw e;   // 不是成員／機器人看不到：跟「不是管理員」同一句
    }
    if (mode === 'cached') { verdicts.set(vk, { at: t, role }); capMap(verdicts, 2000); }
    if (!role) throw E('not_guild_admin');
    return role;
  }

  /* 站台管理員可以看機器人不在、但還留有資料（或在封鎖名單、回收區）的伺服器；什麼都沒有就 404，不替它建紀錄 */
  async function infoOf(gid) {
    const entry = await joined(gid);
    const bl = peekG('blocklist')[gid] || null, tr = peekG('trash')[gid] || null;
    const hasData = store.hasGuildData(gid);
    return {
      entry, bl, tr, hasData, inGuild: !!entry, known: !!(entry || bl || tr || hasData),
      name: String((entry && entry.name) || (bl && bl.name) || (tr && tr.name) || ''),
      icon: entry ? iconUrl(gid, entry.icon) : null,
      members: entry && entry.approximate_member_count != null ? Number(entry.approximate_member_count) : null,
    };
  }
  const requireKnown = info => { if (!info.known) throw E('guild_unknown'); };

  function dataOf(gid) {
    const g = store.peekGuild(gid);
    return {
      players: store.playerCount(gid), commands: (g && g.stats && Number(g.stats.commands)) || 0,
      polls: size(g && g.polls), raffles: size(g && g.raffles), counters: size(g && g.counters), stories: size(g && g.stories), chains: size(g && g.chains),
      lottery_tickets: size(g && g.lottery && g.lottery.tickets), autoreact: size(g && g.settings && g.settings.autoreact),
    };
  }
  /* 「有新資料」：有玩家紀錄，或伺服器紀錄跟預設值不同（指令統計不算：清除後有人用一次指令就會有） */
  function hasNonDefaultData(gid) {
    if (store.playerCount(gid) > 0) return true;
    const g = store.peekGuild(gid);
    if (!g) return false;
    const d = GUILD_DEFAULTS();
    for (const k of new Set([...Object.keys(g), ...Object.keys(d)])) if (k !== 'stats' && !deepEq(g[k], d[k])) return true;
    return false;
  }
  const allows = (role, action) => role === 'owner' || (role === 'full' && (action === 'leave' ? pol.leave : pol.clear));
  const trashInfo = tr => (tr ? { at: Number(tr.at) || 0, until: (Number(tr.at) || 0) + TRASH_TTL_MS } : null);

  /* ---- 各個 op ---- */
  const OPS = {
    async info() {
      let count = bot.guildCount;
      try { count = (await listGuilds()).guilds.length; } catch { /* Discord 不通就用上次 tick 數到的 */ }
      return { ok: true, build, app: appInfo(), schema_version: SETTINGS_VERSION, guild_count: count, policy: { guild_destructive: pol.value } };
    },

    async guilds(actor, body) {
      if (isOwner(actor)) {
        const list = await listGuilds();
        const players = new Map();
        for (const k of Object.keys(store.data.users)) { const gid = k.slice(0, k.indexOf(':')); players.set(gid, (players.get(gid) || 0) + 1); }
        const bl = peekG('blocklist'), tr = peekG('trash');
        const out = list.guilds.map(g => {
          const gid = String(g.id);
          return { gid, name: String(g.name || ''), icon: iconUrl(gid, g.icon), members: g.approximate_member_count != null ? Number(g.approximate_member_count) : null, players: players.get(gid) || 0, has_data: !!store.data.guilds[gid] || players.has(gid), in_guild: true, blocked: !!bl[gid] };
        });
        // 機器人已經離開、但資料還在的伺服器（之後可以清除）
        for (const gid of new Set([...Object.keys(store.data.guilds), ...players.keys()])) {
          if (!ID_RE.test(gid) || list.byId.has(gid)) continue;
          out.push({ gid, name: String((bl[gid] && bl[gid].name) || (tr[gid] && tr[gid].name) || ''), icon: null, members: null, players: players.get(gid) || 0, has_data: true, in_guild: false, blocked: !!bl[gid] });
        }
        return {
          guilds: out,
          blocked: Object.entries(bl).map(([gid, v]) => ({ gid, name: String((v && v.name) || ''), reason: String((v && v.reason) || ''), by: String((v && v.by) || ''), at: Number(v && v.at) || 0 })),
          trash: Object.entries(tr).map(([gid, v]) => ({ gid, name: String((v && v.name) || ''), at: Number(v && v.at) || 0, by: String((v && v.by) || ''), players: Number(v && v.players) || 0, until: (Number(v && v.at) || 0) + TRASH_TTL_MS })),
          capped: list.capped,
        };
      }
      if (!actor.dc) throw E('need_discord');
      // 一般使用者：網站從 Discord 登入時拿到的「我管理的伺服器」只是提示，交集機器人所在的伺服器、只回名稱與圖示；點進去才逐一驗權限
      const cand = body.candidates == null ? [] : body.candidates;
      if (!Array.isArray(cand) || cand.length > 200) throw E('bad_request');
      const list = await listGuilds();
      const want = new Set(cand.map(String).filter(id => ID_RE.test(id)));
      return { guilds: list.guilds.filter(g => want.has(String(g.id)) && !bot.blocked.has(String(g.id))).map(g => ({ gid: String(g.id), name: String(g.name || ''), icon: iconUrl(String(g.id), g.icon) })) };
    },

    async check(actor, body) {
      return { role: await roleOf(actor, body.gid, 'cached') };
    },

    async guild(actor, body) {
      const gid = body.gid;
      const role = await roleOf(actor, gid, 'cached');
      const info = await infoOf(gid);
      if (role === 'owner') requireKnown(info);
      const channels = await channelsOf(gid, info.inGuild).catch(() => []);   // 缺頻道權限之類：頁面照開，頻道選單空著
      return {
        guild: { gid, name: info.name, icon: info.icon, members: info.members, in_guild: info.inGuild, blocked: !!info.bl },
        role,
        settings: readSettings(store.peekGuild(gid)),
        meta: settingsMeta(),
        sections: SECTIONS.map(s => ({ ...s })),
        channels,
        data: dataOf(gid),
        can: { leave: allows(role, 'leave') && info.inGuild, clear: allows(role, 'clear') && info.hasData, restore: allows(role, 'clear') && !!info.tr, block: role === 'owner' },
        trash: trashInfo(info.tr),
        invite: invite(gid),
        build,
      };
    },

    async setting(actor, body) {
      const gid = body.gid;
      const role = await roleOf(actor, gid, 'member');
      const info = await infoOf(gid);
      if (role === 'owner') requireKnown(info);
      const key = body.key;
      const def = typeof key === 'string' ? settingDef(key) : null;
      if (!def) throw E('bad_key', undefined, { key: typeof key === 'string' ? key.slice(0, 40) : '' });
      if (!Object.prototype.hasOwnProperty.call(body, 'value')) throw E('bad_value', undefined, { key });
      let channelIds;
      if (def.type === 'channel1' || def.type === 'channels') channelIds = (await channelsOf(gid, info.inGuild)).map(c => c.id);
      const r = validateSetting(key, body.value, { channelIds });
      if (!r.ok) throw E(r.error, r.message, { key });
      const g = store.guild(gid);   // 要寫才建立紀錄
      const before = applySetting(g, key, r.value);
      store.touch();
      return { ok: true, key, value: r.value, before };
    },

    async presence(actor, body) {
      if (!isOwner(actor)) throw E('not_owner');
      let applied = null;
      if (body.set != null || body.reset === true) {
        let next = null;
        if (body.reset !== true) {
          const s = body.set, act = (s && s.activity) || {};
          if (!s || typeof s !== 'object' || !PRESENCE_STATUSES.includes(s.status)) throw E('bad_value', '狀態要是線上、閒置或請勿打擾。', { key: 'status' });
          const type = act.type == null ? '' : act.type;
          if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(ACTIVITY_TYPES, type)) throw E('bad_value', '不是可選的活動類型。', { key: 'activity.type' });
          const text = type ? String(act.text == null ? '' : act.text).replace(CTRL_RE, '').trim() : '';
          if (type && !text) throw E('bad_value', '請填寫狀態文字。', { key: 'activity.text' });
          if (text.length > 128) throw E('bad_value', '狀態文字最多 128 個字。', { key: 'activity.text' });
          next = { status: s.status, type, text };
        }
        // 自己再擋一層頻率：Gateway 端會合併，但網站一直狂按也沒意義
        const t = now();
        while (presenceTimes.length && t - presenceTimes[0] > 20000) presenceTimes.shift();
        if (presenceTimes.length >= 5) throw E('presence_rate');
        presenceTimes.push(t);
        // 存進 global['presence']（兩個版本都會持久化）。恢復預設＝只留 at／by、沒有 status：DOStore 不能刪 x: 鍵，用「沒有 status」表示沒設定
        const rec = store.global('presence', {});
        for (const k of Object.keys(rec)) delete rec[k];
        Object.assign(rec, next ? { ...next, at: t, by: actor.uid } : { at: t, by: actor.uid });
        store.touch();
        const r = platform.presenceSet ? await platform.presenceSet(next) : null;
        applied = !!(r && r.applied);
      }
      const cur = (platform.presenceGet && await platform.presenceGet()) || null;
      const stored = peekG('presence');
      const base = cur || (stored.status ? stored : { status: 'online', type: '', text: '' });
      const dflt = (cur && cur.default) || { status: 'online', type: '', text: '' };
      const gateway = (cur && cur.gateway) || { enabled: false, connected: false };
      return {
        status: base.status, activity: { type: base.type || '', text: base.text || '' },
        default: { status: dflt.status, activity: { type: dflt.type || '', text: dflt.text || '' } },
        applied: applied == null ? !!gateway.connected : applied, gateway,
        guild_count: listCache ? listCache.guilds.length : bot.guildCount,
      };
    },

    async action(actor, body) {
      const gid = body.gid, action = body.action;
      if (typeof gid !== 'string' || !ID_RE.test(gid)) throw E('bad_gid');
      if (!['leave', 'clear', 'restore', 'block', 'unblock'].includes(action)) throw E('bad_request');
      const opId = typeof body.op_id === 'string' && body.op_id && body.op_id.length <= 100 ? body.op_id : '';
      // 同一個 op_id 重送（網站逾時重試）：回上次的結果，不要再做一次（離開後再驗權限會失敗，所以在驗權限之前查；
      // 只認同一個人、同一個伺服器、同一個動作，別人拿到 op_id 也換不到結果）
      if (opId && opResults.has(opId)) { const c = opResults.get(opId); if (c.uid === actor.uid && c.gid === gid && c.action === action) return c.body; }
      if ((action === 'block' || action === 'unblock') && !isOwner(actor)) throw E('not_owner');
      const role = await roleOf(actor, gid, 'fresh');
      if (role !== 'owner') {
        if (role !== 'full') throw E('need_full_admin');
        if (!allows(role, action)) throw E('policy_off');
      }
      const info = await infoOf(gid);
      if (role === 'owner') requireKnown(info);
      if (!confirmMatches(body.confirm, info.name, gid)) throw E('bad_confirm');
      const t = now();
      let out;
      if (action === 'leave') {
        if (!info.inGuild) out = { ok: true, already: true, msg: '機器人已不在這個伺服器。', invite: invite(gid) };
        else {
          try { await platform.leave(gid); } catch (e) { if (!(e && e.status === 404)) throw e; }
          dropJoined(gid);
          out = { ok: true, msg: '機器人已離開這個伺服器，資料仍保留。', invite: invite(gid) };
        }
      } else if (action === 'clear') {
        if (!info.hasData) throw E('already', '這個伺服器沒有資料可以清除。');
        const players = store.playerCount(gid);
        await store.removeGuild(gid);
        // 指令冷卻（cmd:gid:uid）一併拿掉；冷卻最多幾分鐘，7 天後復原時早就過期，不放進回收區
        if (bot.cooldowns && bot.cooldowns.map) for (const k of [...bot.cooldowns.map.keys()]) if (k.split(':')[1] === gid) bot.cooldowns.clear(k);
        store.global('trash', {})[gid] = { at: t, by: actor.uid, name: info.name, players };
        out = { ok: true, msg: '已清除這個伺服器的資料，7 天內可以復原。', undo_until: t + TRASH_TTL_MS };
      } else if (action === 'restore') {
        const snap = info.tr && Number(info.tr.at) + TRASH_TTL_MS > t ? await store.trashSnapshot(gid) : null;
        if (!snap) throw E('no_backup');
        if (hasNonDefaultData(gid) && body.force !== true) throw E('has_data');
        if (store.hasGuildData(gid)) await store.removeGuild(gid, { trash: false });   // force：清除後新產生的資料直接丟掉
        await store.restoreGuild(gid, snap);
        delete store.global('trash', {})[gid];
        out = { ok: true, msg: '已復原這個伺服器的資料。' };
      } else if (action === 'block') {
        const reason = String(body.reason == null ? '' : body.reason).replace(CTRL_RE, '').trim();
        if (!reason || reason.length > 200) throw E('bad_value', '請填寫封鎖原因（最多 200 字）。', { key: 'reason' });
        const bl = store.global('blocklist', {});
        const already = !!bl[gid];
        if (!already) bl[gid] = { at: t, by: actor.uid, reason, name: info.name };
        bot.blocked.add(gid);
        let leaveFailed = false;
        if (info.inGuild) {
          try { await platform.leave(gid); } catch (e) { if (!(e && e.status === 404)) { leaveFailed = true; log('封鎖後離開失敗:', e); } }
          if (!leaveFailed) dropJoined(gid);
        }
        out = { ok: true, msg: leaveFailed ? '已封鎖；離開伺服器失敗，排程會再試一次。' : (already ? '這個伺服器已經在封鎖名單裡。' : '已封鎖並離開這個伺服器。') };
        if (already) out.already = true;
      } else {
        if (!peekG('blocklist')[gid]) out = { ok: true, already: true, msg: '這個伺服器不在封鎖名單裡。' };
        else {
          delete store.global('blocklist', {})[gid];
          bot.blocked.delete(gid);
          out = { ok: true, msg: '已解除封鎖；要再使用請重新邀請機器人。', invite: invite(gid) };
        }
      }
      store.touch();
      if (opId) { opResults.set(opId, { uid: actor.uid, gid, action, body: out }); capMap(opResults, OP_CACHE); }
      return out;
    },
  };

  function parseActor(a) {
    if (!a || typeof a !== 'object') throw E('bad_request');
    const uid = typeof a.uid === 'string' ? a.uid : typeof a.uid === 'number' ? String(a.uid) : '';
    if (!uid || uid.length > 64) throw E('bad_request');
    const dc = a.dc == null || a.dc === '' ? null : String(a.dc);
    if (dc && !ID_RE.test(dc)) throw E('bad_request');
    return { uid, name: String(a.name == null ? '' : a.name).slice(0, 100), dc, own: a.own === 1 || a.own === true ? 1 : 0 };
  }

  async function handle(op, body) {
    try {
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch { throw E('bad_request'); } }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw E('bad_request');
      if (typeof op !== 'string' || !Object.prototype.hasOwnProperty.call(OPS, op)) throw E('unknown_op');
      const actor = op === 'info' && body.actor == null ? null : parseActor(body.actor);
      return { status: 200, body: await OPS[op](actor, body) };
    } catch (e) {
      if (e instanceof AdminError) return adminErrorResponse(e.code, e.extra || {}, e.msg);
      // Discord 的錯誤（core/discord-http.js 會帶 status；斷線／逾時是 0）；其他是程式錯誤，不把 e.message 往外送
      if (e && typeof e.status === 'number') { log('Discord 錯誤:', e); return adminErrorResponse('discord_error', { upstream: e.status }); }
      log('admin 出錯:', e);
      return adminErrorResponse('internal');
    }
  }

  /* Workers 版 tick（每 30 次一次）：翻頁數伺服器（取代 guildCount()），順手把又被邀進封鎖伺服器的機器人請出去 */
  async function tickGuilds() {
    const list = await listGuilds(true);
    const total = list.guilds.length, capped = list.capped;   // dropJoined 會改到快取裡的陣列，先記下來
    const left = [];
    for (const g of list.guilds) {
      const gid = String(g.id);
      if (!bot.blocked.has(gid)) continue;
      try { await platform.leave(gid); left.push(gid); } catch (e) { if (e && e.status === 404) left.push(gid); else log('離開封鎖伺服器失敗:', e); }
    }
    for (const gid of left) dropJoined(gid);
    const count = total - left.length;
    bot.guildCount = count; bot.guildCountCapped = capped;
    return { count, capped, left };
  }

  return { handle, roleOf, listGuilds, tickGuilds, purgeTrash: (t = now()) => purgeTrash(store, t), policy: pol };
}
