import { toEnCommand, toEnSub, toEnOpt } from './i18n.js';

/* Discord「HTTP 互動」（不經 Gateway）的共用工具：Ed25519 驗簽、REST 呼叫、互動 payload → 核心輸入。
   只用 fetch 與 WebCrypto，Node 22 與 Cloudflare Workers 都能跑，不需要 discord.js。 */

export function hexToBytes(hex) {
  const s = String(hex || '').trim();
  if (!/^[0-9a-fA-F]*$/.test(s) || s.length % 2) return new Uint8Array(0);
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/* Discord 要求：驗證 X-Signature-Ed25519 是否為 timestamp + body 的簽章 */
export async function verifyDiscordRequest(publicKeyHex, timestamp, body, signatureHex) {
  const pub = hexToBytes(publicKeyHex), sig = hexToBytes(signatureHex);
  if (pub.length !== 32 || sig.length !== 64 || !timestamp) return false;
  const msg = new TextEncoder().encode(String(timestamp) + String(body));
  for (const algo of [{ name: 'Ed25519' }, { name: 'NODE-ED25519', namedCurve: 'NODE-ED25519' }]) {
    try {
      const key = await crypto.subtle.importKey('raw', pub, algo, false, ['verify']);
      return await crypto.subtle.verify(algo.name === 'Ed25519' ? 'Ed25519' : algo, key, sig, msg);
    } catch { /* 換下一種演算法名稱 */ }
  }
  return false;
}

/* ephemeral → flags；空訊息補零寬字元 */
export function toApi(msg) {
  const out = { ...(typeof msg === 'string' ? { content: msg } : msg) };
  if (out.ephemeral) out.flags = (out.flags || 0) | 64;
  delete out.ephemeral;
  if (out.content === undefined && !out.embeds && !out.components) out.content = '​';
  return out;
}

/* REST 呼叫的重試規則：429 照 Discord 給的 retry_after 等（最多等 10 秒）再試，最多 3 次；5xx 與逾時／斷線各重試一次；
   每次最多等 15 秒。以前任何非 2xx 都直接拋錯又被吞掉，使用者就看著「思考中…」等不到結果。 */
const REST_TIMEOUT_MS = 15000, REST_TRIES = 3, MAX_WAIT_MS = 10000;
/* 網站管理（core/admin.js）用的「不重試」模式：只打一次、8 秒期限。網站那頭等 15 秒，
   照一般模式 429／5xx／斷線各重試一輪可能超過，網站已經回「逾時」了這邊才做完，結果就對不上 */
export const NO_RETRY_TIMEOUT_MS = 8000;
const ID_RE = /^\d{5,25}$/;
/* 拼進路徑的 id 一律要是純數字：帶 ../ 或 ? 的值可能打到別的 Discord 端點 */
const checkId = (...ids) => { for (const id of ids) if (!ID_RE.test(String(id))) { const e = new Error('ID 格式不正確（要是純數字）'); e.status = 400; throw e; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* GET /users/@me/guilds 一頁的筆數（Discord 上限 200）。guildCount() 不翻頁，拿滿這個數就表示「至少這麼多」 */
export const GUILD_PAGE = 200;
export const GUILD_MAX_PAGES = 10;   // listGuilds 最多翻 10 頁（2000 個伺服器），超過就標 capped
export function createRest({ token, appId, fetchImpl, base = 'https://discord.com/api/v10', wait = sleep }) {
  const doFetch = fetchImpl || ((...a) => globalThis.fetch(...a));
  /* opts.noRetry：只打一次、期限 NO_RETRY_TIMEOUT_MS（opts.timeoutMs 可改）。丟出的錯誤帶 err.status（HTTP 狀態；斷線／逾時為 0） */
  async function call(method, path, body, opts = {}) {
    const noRetry = !!opts.noRetry;
    const timeoutMs = opts.timeoutMs || (noRetry ? NO_RETRY_TIMEOUT_MS : REST_TIMEOUT_MS);
    let lastErr, netRetried = noRetry, srvRetried = noRetry, limited = noRetry ? REST_TRIES : 0;
    for (;;) {
      let res;
      try {
        const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined;
        res = await doFetch(base + path, { method, signal, headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'DiscordBot (sekai-center-bot, 1.0)' }, body: body === undefined ? undefined : JSON.stringify(body) });
      } catch (e) {
        lastErr = new Error(`Discord ${method} ${path} → ${(e && e.message) || e}`);
        lastErr.status = 0;   // 斷線／逾時：沒有 HTTP 狀態，用 0 跟程式錯誤（沒有 status）分開
        if (!netRetried) { netRetried = true; await wait(500); continue; }   // 逾時／斷線：只重試一次
        throw lastErr;
      }
      const text = await res.text();
      // 2xx 但內容不是 JSON（中間的代理／閘道頁）：給看得懂的錯誤，不要丟一個沒頭沒尾的 SyntaxError
      if (res.ok) { if (!text) return null; try { return JSON.parse(text); } catch { const e = new Error(`Discord ${method} ${path} → ${res.status} 回應不是 JSON`); e.status = res.status; throw e; } }
      lastErr = new Error(`Discord ${method} ${path} → ${res.status} ${text.slice(0, 300)}`);
      lastErr.status = res.status;
      if (res.status === 429 && ++limited < REST_TRIES) {
        let after = Number(res.headers && res.headers.get && res.headers.get('retry-after'));
        try { const j = JSON.parse(text); if (j && j.retry_after != null) after = Number(j.retry_after); } catch {}
        await wait(Math.min(MAX_WAIT_MS, Math.max(250, (Number.isFinite(after) ? after : 1) * 1000))); continue;
      }
      if (res.status >= 500 && !srvRetried) { srvRetried = true; await wait(500); continue; }
      throw lastErr;
    }
  }
  const memberOf = m => ({ id: m.user.id, name: m.nick || m.user.global_name || m.user.username, bot: !!m.user.bot });
  const listOf = v => (Array.isArray(v) ? v : []);   // 回應不是陣列（錯誤物件）就當空的，不要在 .map 炸掉
  return {
    call, appId,
    send: (channelId, msg) => call('POST', `/channels/${channelId}/messages`, toApi(msg)),
    followUp: (itoken, msg) => call('POST', `/webhooks/${appId}/${itoken}`, toApi(msg)),
    editOriginal: (itoken, msg) => call('PATCH', `/webhooks/${appId}/${itoken}/messages/@original`, toApi(msg)),
    deleteOriginal: itoken => call('DELETE', `/webhooks/${appId}/${itoken}/messages/@original`),
    members: guildId => call('GET', `/guilds/${guildId}/members?limit=1000`).then(list => listOf(list).filter(m => m && m.user).map(memberOf)),
    guildCount: () => call('GET', `/users/@me/guilds?limit=${GUILD_PAGE}`).then(list => listOf(list).length),
    /* 機器人所在的全部伺服器（翻頁，最多 GUILD_MAX_PAGES 頁）→ { guilds:[{id,name,icon,approximate_member_count,…}], capped } */
    listGuilds: async (opts = {}) => {
      const guilds = []; let after = '';
      for (let page = 0; page < GUILD_MAX_PAGES; page++) {
        const list = listOf(await call('GET', `/users/@me/guilds?limit=${GUILD_PAGE}&with_counts=true${after ? '&after=' + after : ''}`, undefined, opts)).filter(g => g && ID_RE.test(String(g.id)));
        guilds.push(...list);
        if (list.length < GUILD_PAGE) return { guilds, capped: false };
        after = list[list.length - 1].id;
      }
      return { guilds, capped: true };
    },
    guild: (gid, opts) => { checkId(gid); return call('GET', `/guilds/${gid}?with_counts=true`, undefined, opts); },
    member: (gid, uid, opts) => { checkId(gid, uid); return call('GET', `/guilds/${gid}/members/${uid}`, undefined, opts); },
    /* 文字（0）與公告（5）頻道，依頻道排序 → [{id,name,type,position}] */
    channels: (gid, opts) => { checkId(gid); return call('GET', `/guilds/${gid}/channels`, undefined, opts).then(list => listOf(list).filter(c => c && (c.type === 0 || c.type === 5)).map(c => ({ id: String(c.id), name: String(c.name || ''), type: c.type, position: Number(c.position) || 0 })).sort((a, b) => a.position - b.position)); },
    leaveGuild: (gid, opts) => { checkId(gid); return call('DELETE', `/users/@me/guilds/${gid}`, undefined, opts); },
    /* guildId 來自 /register?guild= 與 /bootstrap 的請求內容，直接拼進路徑：不是純數字 ID 就拒絕，免得帶 ../ 或 ? 打到別的 Discord 端點 */
    registerCommands: async (json, guildId) => {
      if (guildId && !/^\d{5,25}$/.test(String(guildId))) throw new Error('伺服器 ID 格式不正確（要是純數字）');
      return call('PUT', guildId ? `/applications/${appId}/guilds/${guildId}/commands` : `/applications/${appId}/commands`, json);
    },
  };
}

const avatarUrl = u => u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.${u.avatar.startsWith('a_') ? 'gif' : 'png'}?size=128` : undefined;
const snapshot = m => m ? { content: m.content, embeds: m.embeds || [], components: m.components || [] } : null;

/* 互動 payload → 核心的輸入。回 { kind, input } 或 null（不支援的型別）。
   kind：command / autocomplete / button / select / modal */
export function parseInteraction(i) {
  const raw = i.member ? i.member.user : i.user;
  if (!raw) return null;
  const user = { id: raw.id, name: (i.member && i.member.nick) || raw.global_name || raw.username, avatar: avatarUrl(raw), bot: !!raw.bot };
  let perms = 0n; try { perms = BigInt((i.member && i.member.permissions) || 0); } catch {}
  const member = { admin: (perms & 32n) !== 0n || (perms & 8n) !== 0n, roles: (i.member && i.member.roles) || [], voiceMembers: [] };
  const base = { user, guildId: i.guild_id || 'dm', guildName: '', channelId: i.channel_id || '', interactionId: i.id, member, locale: i.locale || 'zh-TW' };
  const resolved = (i.data && i.data.resolved) || {};
  const resolveUser = id => {
    const u = resolved.users && resolved.users[id], m = resolved.members && resolved.members[id];
    return u ? { id, name: (m && m.nick) || u.global_name || u.username, avatar: avatarUrl(u), bot: !!u.bot } : { id, name: id, bot: false };
  };
  if (i.type === 2 || i.type === 4) {
    const name = toEnCommand(i.data.name);   // 註冊的是中文名，內部一律英文 id
    const options = {}; let sub = ''; let focused = null;
    const walk = list => { for (const o of list || []) {
      if (o.type === 1) { sub = toEnSub(name, o.name); walk(o.options); }
      else if (o.type === 2) walk(o.options);
      else {
        if (o.focused) focused = o.value;
        options[toEnOpt(name, sub, o.name)] = o.type === 6 ? resolveUser(o.value) : o.type === 7 ? { id: o.value, name: (resolved.channels && resolved.channels[o.value] && resolved.channels[o.value].name) || '' } : o.value;
      }
    } };
    walk(i.data.options);
    return { kind: i.type === 4 ? 'autocomplete' : 'command', input: { ...base, name, options, sub, focused: focused == null ? '' : String(focused) } };
  }
  if (i.type === 3) {
    const isSelect = i.data.component_type === 3;
    return { kind: isSelect ? 'select' : 'button', input: { ...base, customId: i.data.custom_id, values: i.data.values || [], message: snapshot(i.message) } };
  }
  if (i.type === 5) {
    const fields = {};
    for (const row of i.data.components || []) for (const c of row.components || []) fields[c.custom_id] = c.value;
    return { kind: 'modal', input: { ...base, customId: i.data.custom_id, fields, message: snapshot(i.message) } };
  }
  return null;
}
