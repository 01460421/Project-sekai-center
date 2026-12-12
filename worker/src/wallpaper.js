/* 每日一張卡面（桌布專區的「每天換一張」）：
     GET /wallpaper/daily.png（不帶副檔名也可以）→ 302 導到今天這張卡的原圖（官方素材鏡像 storage.sekai.best 的 PNG）
     GET /wallpaper/daily.json → 今天是哪一張（桌布專區用它選卡，網頁與圖片網址選到的是同一張）
   給手機捷徑（iOS「捷徑」的「取得 URL 內容 → 設定背景圖片」、Android 的自動化 App）每天抓一次固定網址用。
   參數：srv=tw|jp（預設 tw：台服 master）、char=1～26（只選這位角色）、tr=0（★4 也用特訓前）。
   選法：已上線的 ★4 與生日卡依 id 排好，用「台北日期」的 FNV-1a 雜湊取一張；同一天、同樣參數，任何人拿到的都一樣。
   日服 master 也有素材還沒上鏡像站的新卡：上線未滿 3 天的先不選。生日卡沒有特訓後的圖（實測 404），一律用特訓前。
   master 由 cal.js 的 getJson 抓（邊緣快取一小時）；回應快取到台北午夜為止（最多一小時），過了午夜就換新的一張。 */
import { getJson } from './cal.js';

const JP = 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main';
const ART = 'https://storage.sekai.best/sekai-jp-assets/character/member/';
const PAGE = 'https://project-sekai-center.com/tool/make/wallpaper?bzd=1';
const DAY = 86400000, TZ = 8 * 3600000;

/* 台北的日期（YYYY-MM-DD）與到台北午夜還有幾秒 */
export const taipeiDate = now => new Date(now + TZ).toISOString().slice(0, 10);
export const toMidnight = now => Math.max(60, Math.ceil((DAY - ((now + TZ) % DAY)) / 1000));
export function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }

/* 候選：已上線的 ★4／生日卡（char 給了就只要這位角色），依 id 排序 */
export function eligible(cards, now, o = {}) {
  const lag = o.srv === 'jp' ? 3 * DAY : 0, ch = +o.char || 0;
  return (Array.isArray(cards) ? cards : [])
    .filter(c => c && c.id && c.assetbundleName && /^rarity_(4|birthday)$/.test(c.cardRarityType || '') && (!c.releaseAt || c.releaseAt <= now - lag) && (!ch || c.characterId === ch))
    .sort((a, b) => a.id - b.id);
}
export function pickDaily(list, date, o = {}) {
  if (!list.length) return null;
  return list[fnv('sekai-daily|' + (o.srv || 'tw') + '|' + (o.char || 0) + '|' + date) % list.length];
}
export function artUrl(card, tr = true) {
  const after = tr && card.cardRarityType === 'rarity_4';
  return ART + card.assetbundleName + '/card_' + (after ? 'after_training' : 'normal') + '.png';
}

export async function handleWallpaper(req, env, url, get = null) {
  const m = /^\/wallpaper\/daily(\.png|\.json)?$/.exec(url.pathname);
  if (!m) return new Response('not found', { status: 404 });
  const CORS = { 'access-control-allow-origin': '*' };
  if (req.method === 'OPTIONS') return new Response(null, { headers: { ...CORS, 'access-control-allow-methods': 'GET, HEAD' } });
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('method not allowed', { status: 405 });
  const srv = url.searchParams.get('srv') === 'jp' ? 'jp' : 'tw';
  const ch = Math.round(+url.searchParams.get('char') || 0), char = ch >= 1 && ch <= 26 ? ch : 0;
  const tr = url.searchParams.get('tr') !== '0';
  const now = Date.now(), date = taipeiDate(now), age = Math.min(3600, toMidnight(now));
  let cards;
  try {
    cards = await (get ? get(srv) : srv === 'jp' ? fetch(JP + '/cards.json', { cf: { cacheTtl: 3600, cacheEverything: true }, signal: AbortSignal.timeout(10000) }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }) : getJson('cards.json'));
  } catch (e) { return new Response('upstream error: ' + ((e && e.message) || e), { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8', ...CORS } }); }
  const card = pickDaily(eligible(cards, now, { srv, char }), date, { srv, char });
  if (!card) return new Response('no card', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', ...CORS } });
  const img = artUrl(card, tr), cache = 'public, max-age=' + age;
  if (m[1] === '.json') {
    const body = { date, srv, id: card.id, characterId: card.characterId, rarity: card.cardRarityType === 'rarity_birthday' ? 'birthday' : '4', prefix: card.prefix || '', abn: card.assetbundleName, trained: /after_training/.test(img), img, page: PAGE + (srv === 'jp' ? '&srv=jp' : '') };
    return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, ...CORS } });
  }
  return new Response(null, { status: 302, headers: { location: img, 'cache-control': cache, ...CORS } });
}
