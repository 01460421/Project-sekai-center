/* 功能模組共用的小工具：發錢、任務進度、成就檢查、等級換算、按鈕擁有者檢查 */

import { ACHIEVEMENTS, QUESTS } from '../content/words.js';
import { todayTW, weekTW } from './ui.js';

export const levelFor = xp => Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1;
export const xpForLevel = l => 50 * (l - 1) * (l - 1);

/* 給水晶（可負），回傳新餘額 */
export function award(ctx, amount, uid = ctx.user.id) {
  const u = ctx.u(uid);
  u.crystals = Math.max(0, Math.floor(u.crystals + amount));
  ctx.store.touch();
  return u.crystals;
}
/* 扣水晶（付款、下注用），回傳「實際扣到」的數量。
   award() 給負數時餘額見底就停在 0，呼叫端卻照原本的金額把錢算進彩池或轉給別人，不夠扣的部分等於憑空生出來
   （二十一點開多局就是這樣被鑽的）。付款一律用這個，後續拿回傳值去入帳。規則不變：餘額夠的時候回傳值就是 amount。 */
export function debit(ctx, amount, uid = ctx.user.id) {
  const u = ctx.u(uid);
  const want = Math.max(0, Math.floor(Number(amount) || 0));
  const before = Math.max(0, Math.floor(Number(u.crystals) || 0));
  const taken = Math.min(want, before);
  u.crystals = before - taken;
  ctx.store.touch();
  return taken;
}
/* 同一時間只跑一個：上一輪還沒結束就跳過這一輪（回傳 false）。給定時的 tick 用，免得一輪慢了下一輪疊上來、同一件事做兩次。
   staleMs：上一輪卡超過這麼久就當它死了、放行下一輪，不然一個永遠不回來的請求會讓之後的 tick 全部停擺。 */
export function singleFlight(fn, { staleMs = 5 * 60e3, now = Date.now } = {}) {
  let startedAt = 0, gen = 0;
  return (...a) => {
    if (startedAt && now() - startedAt < staleMs) return false;
    startedAt = now(); const mine = ++gen;
    const done = () => { if (gen === mine) startedAt = 0; };
    let p; try { p = Promise.resolve(fn(...a)); } catch (e) { p = Promise.reject(e); }
    p.then(done, done);
    return p;
  };
}

/* 每日任務進度：questId 見 content/words.js QUESTS */
export function quest(ctx, questId, uid = ctx.user.id) {
  const u = ctx.u(uid);
  const today = todayTW();
  if (u.quests.date !== today) u.quests = { date: today, done: {}, claimed: false };
  if (questId === 'chat') u.quests.done.chat = (u.quests.done.chat || 0) + 1;
  else u.quests.done[questId] = true;
  ctx.store.touch();
}
export const questDone = (u, q) => q.id === 'chat' ? (u.quests.done.chat || 0) >= 20 : !!u.quests.done[q.id];
export { QUESTS };

/* 遊戲結束記一筆；回傳新解鎖的成就 */
export function gameResult(ctx, won, uid = ctx.user.id) {
  const u = ctx.u(uid);
  u.games.played++;
  if (won) u.games.won++;
  const wk = weekTW();
  if (u.weekly.week !== wk) u.weekly = { week: wk, msgs: 0, games: 0 };
  u.weekly.games++;
  quest(ctx, 'game', uid);
  return checkAchievements(ctx, uid);
}

/* 檢查並解鎖成就，回傳新解鎖清單 */
export function checkAchievements(ctx, uid = ctx.user.id) {
  const u = ctx.u(uid);
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (u.achievements.includes(a.id)) continue;
    let ok = false;
    try { ok = a.check(u); } catch {}
    if (ok) { u.achievements.push(a.id); fresh.push(a); }
  }
  if (fresh.length) ctx.store.touch();
  return fresh;
}
export const achievementLine = list => list.length ? `\n🏅 解鎖成就：${list.map(a => `${a.emoji} ${a.name}`).join('、')}` : '';

/* 按鈕擁有者檢查：不是本人就回一句悄悄話並回 false */
export async function ownerOnly(ctx, ownerId, text = '這不是你的按鈕喔。') {
  if (ctx.isOwner(ownerId)) return true;
  await ctx.reply({ content: text, ephemeral: true });
  return false;
}

/* 過期的 session 統一回覆 */
export async function expired(ctx, what = '這局遊戲') {
  await ctx.update({ content: `${what}已經過期了，請重新開始。`, embeds: [], components: [] });
  return null;
}

export const displayName = ctx => ctx.user.name || ctx.user.id;
export const has = (u, item) => (u.items[item] || 0) > 0;
export function consume(u, item) { if (!has(u, item)) return false; u.items[item]--; if (u.items[item] <= 0) delete u.items[item]; return true; }
