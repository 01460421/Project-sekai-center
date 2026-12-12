/* 容器版（src/index.js）用的純函式：不 import discord.js、不需要 token，測試可以直接載入。
   index.js 一載入就會登入 Discord，沒辦法拿來測，所以把「訊息物件轉換」「狀態換算」「封鎖伺服器離開節流」抽到這裡。 */

import { PRESENCE_STATUSES, ACTIVITY_TYPES, presenceFromEnv, activitiesOf } from './core/gateway-presence.js';

/* discord.js 的 MessageFlags.Ephemeral（1 << 6）。寫死數值是為了這個檔不必載入 discord.js；index.js 會把真正的常數傳進來 */
export const EPHEMERAL_FLAG = 64;

/* 核心與功能模組用 Discord API 原生的 snake_case（Workers 版直接送 REST），discord.js 卻只讀 camelCase：
   以前 allowed_mentions 原封不動丟給 discord.js 會被忽略，歡迎訊息的「只准 @使用者」限制在容器版等於沒設。 */
const MENTION_KEYS = { parse: 'parse', users: 'users', roles: 'roles', replied_user: 'repliedUser', repliedUser: 'repliedUser' };
export function mentionsToDiscordJs(am) {
  if (!am || typeof am !== 'object') return am;
  const out = {};
  for (const [k, v] of Object.entries(am)) if (MENTION_KEYS[k]) out[MENTION_KEYS[k]] = v;
  return out;
}

/* 訊息物件轉換：ephemeral → flags、allowed_mentions → allowedMentions、空內容補零寬字元 */
export function toDiscord(msg, ephemeralFlag = EPHEMERAL_FLAG) {
  const out = { ...msg };
  if (out.ephemeral) out.flags = ephemeralFlag;
  delete out.ephemeral;
  if (out.allowed_mentions !== undefined) {
    // 呼叫端已經給了 camelCase 就以它為準（是直接寫給 discord.js 的）
    if (out.allowedMentions === undefined) out.allowedMentions = mentionsToDiscordJs(out.allowed_mentions);
    delete out.allowed_mentions;
  }
  if (out.content === undefined && !out.embeds && !out.components) out.content = '​';
  return out;
}

/* 開機時要套用的狀態 → discord.js client.user.setPresence() 的參數；不用動就回 null。
   - 網站存過的狀態（global['presence'] 有 status）優先，跟 Workers 版一樣
   - 「恢復預設」存成只有 {at,by}、沒有 status：照環境變數 PRESENCE_TEXT／PRESENCE_TYPE
   - 兩者都沒有：回 null，維持容器版以前「不設狀態」的行為，不替沒設定的人多加一段文字 */
export function startupPresence(stored, env = {}) {
  let p = null;
  if (stored && PRESENCE_STATUSES.includes(stored.status)) {
    const type = Object.prototype.hasOwnProperty.call(ACTIVITY_TYPES, stored.type) ? stored.type : '';
    const text = type ? String(stored.text || '').slice(0, 128) : '';
    p = { status: stored.status, type: text ? type : '', text };
  } else if (env.PRESENCE_TEXT) {
    p = presenceFromEnv(env.PRESENCE_TEXT, env.PRESENCE_TYPE);
  }
  if (!p) return null;
  return { status: p.status, afk: false, activities: activitiesOf(p) };
}

/* 封鎖伺服器的離開節流：同一個伺服器 10 分鐘內最多試一次（離開失敗時不會每個互動都打一次 API） */
export function leaveThrottle({ gapMs = 10 * 60e3, now = () => Date.now() } = {}) {
  const last = new Map();
  return gid => {
    const t = now(), k = String(gid), prev = last.get(k);
    if (prev !== undefined && t - prev < gapMs) return false;
    last.set(k, t);
    return true;
  };
}
