/* 玩家 ID 綁定：查遊戲帳號、清洗文字、用驗證碼證明帳號是本人的。
 *
 * 帳號一建立就能用（db.js 的 upsertGoogleUser／createDiscordUser／createQQUser），這裡不決定任何人的帳號狀態，
 * 也不打 AI、不通知管理員。
 *
 * **宣稱不等於證明。** 站上的 T100 榜單公開展示著高分玩家的 uid，任何人都能抄一個填進來。
 * 真正的證明是驗證碼：我們發一組，本人要能把它寫進遊戲內自我介紹。
 */

import { autoApprove } from './db.js';

const UA = 'pjsk-center/1.0 (+https://project-sekai-center.com)';
const PROFILE_API = 'https://api.hisekai.org/tw/user/';
const FETCH_MS = 5000;

/* ---------- 文字清洗 ---------- */

/* 遊戲內的自我介紹會夾帶 <#9cf> 這種顏色標記(實測值:「<#9cf>遙的小企鵝<#fac>♡」),
   比對驗證碼之前要先剝掉,否則使用者明明貼對了也會被判定不符。 */
const stripColor = s => String(s || '').replace(/<#[0-9a-fA-F]{3,8}>/g, '');

/* 不可見字元是注入的主要載體:零寬字元、雙向覆寫、Unicode Tags 區(U+E0000-E007F)
   對人類完全看不見,模型卻讀得到 —— 管理員在後台看到的與 AI 讀到的可以是兩回事。
   所以我們不只是移除它們,還要記下「移除了多少」:一句正常的話不會夾帶這些東西,
   夾帶本身就是可疑訊號。這比任何關鍵字黑名單都有效,因為它偵測的是藏東西這個行為。 */
export function sanitizeNote(input) {
  const raw = String(input == null ? '' : input);
  let c = raw;
  try { c = c.normalize('NFKC'); } catch (e) {}
  c = c
    .replace(/[\u{E0000}-\u{E007F}]/gu, '')   // Unicode Tags（可編碼任意 ASCII 而不可見）
    .replace(/\p{Cf}/gu, '')                  // 格式控制字元：零寬、bidi 覆寫
    .replace(/[\p{Cc}]/gu, ' ')               // 控制字元
    .replace(/\s+/g, ' ')
    .trim();
  /* 「藏了多少東西」只能算清洗掉的量,不能把截斷算進去 ——
     否則一則 180 字的正常留言會因為被截到 100 字而被判定成夾帶不可見字元,
     等於系統對著一個守規矩的使用者誣賴他。長度上限是另一回事,單獨處理。 */
  const dropped = raw.replace(/\s+/g, '').length - c.replace(/\s+/g, '').length;
  const t = c.slice(0, 100);                  // 「一句話」100 字綽綽有餘，也限制注入預算
  return {
    text: t,
    // 清洗掉超過一成的內容 → 對方在藏東西
    suspicious: raw.length > 0 && dropped > Math.max(3, raw.length * 0.1),
    dropped,
  };
}

/* ---------- 外部資料 ---------- */

/* 只取需要的幾個數值,不把 164KB 的 profile 帶進後續流程。
   先用針對性的正規表示式擷取(便宜),失敗才退回整包 JSON.parse。
   注意 userId 是 19 位數,JSON.parse 會失精 —— 所以我們從頭到尾不比對它,
   反正是拿 uid 去組 URL 抓的,回 200 就代表存在。 */
function pick(txt) {
  const out = { rank: null, power: null, word: '' };
  /* 兩段各自 try:一段失敗不該把另一段的結果也清掉。
     並且要記「有沒有真的取到」,不能用「值是不是空的」來判斷 ——
     多數玩家的自我介紹本來就是空的,那是正確答案,不是失敗。 */
  let gotUser = false, gotProfile = false;
  const mu = txt.match(/"user"\s*:\s*\{[^{}]*\}/);
  const mp = txt.match(/"userProfile"\s*:\s*\{[^{}]*\}/);
  try {
    if (mu) { out.rank = Number(JSON.parse('{' + mu[0] + '}').user.rank) || null; gotUser = out.rank != null; }
  } catch (e) {}
  try {
    if (mp) { out.word = String(JSON.parse('{' + mp[0] + '}').userProfile.word || ''); gotProfile = true; }
  } catch (e) {}
  const mt = txt.match(/"totalPower"\s*:\s*(\d+)/);
  if (mt) out.power = Number(mt[1]) || null;

  /* 只有在正則真的失效時才整包解析(164KB,不便宜)。
     word 是玩家自由編輯的字串,裡面有大括號就會讓 [^{}]* 撞牆 ——
     那正是唯一需要退路的情況,所以條件不能寫成「正則有命中才走退路」。 */
  if (!gotUser || !gotProfile) {
    try {
      const d = JSON.parse(txt);
      if (!gotUser) out.rank = Number(d && d.user && d.user.rank) || out.rank;
      if (!gotProfile) out.word = String((d && d.userProfile && d.userProfile.word) || '');
      if (out.power == null) out.power = Number(d && d.totalPower && d.totalPower.totalPower) || null;
    } catch (e) {}
  }
  return out;
}

/* exists 用三值而不是布林。404 才是「不存在」;逾時、5xx、被擋下來一律是「無法確認」,
   否則對方站台一次維護,就會跟所有人說他的帳號不存在。 */
export async function fetchProfile(uid) {
  if (!/^\d{15,20}$/.test(String(uid || ''))) return { exists: 'no', reason: 'uid 格式不正確' };
  let r;
  try {
    r = await fetch(PROFILE_API + encodeURIComponent(uid) + '/profile', {
      headers: { 'user-agent': UA, accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_MS),
    });
  } catch (e) {
    return { exists: 'unknown', reason: '查詢逾時或連線失敗' };
  }
  if (r.status === 404) return { exists: 'no', reason: '查無此遊戲帳號' };
  if (!r.ok) return { exists: 'unknown', reason: '外部 API 回應 ' + r.status };
  let txt;
  try { txt = await r.text(); } catch (e) { return { exists: 'unknown', reason: '讀取回應失敗' }; }
  if (!txt || txt[0] !== '{') return { exists: 'unknown', reason: '外部 API 回應格式非預期' };
  const v = pick(txt);
  if (v.rank == null) return { exists: 'unknown', reason: '無法解析帳號資料' };
  return { exists: 'yes', rank: v.rank, power: v.power, word: v.word };
}

/* ---------- 所有權驗證 ---------- */

/* 不用容易看錯的字元(0/O、1/I/l)。8 碼在 32 個字元的字集下約 40 bit,
   配上 15 分鐘的有效期,猜中的機率可以忽略。 */
const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function makeNonce() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  let s = '';
  for (let i = 0; i < 8; i++) s += ALPHA[b[i] % ALPHA.length];
  return 'PSC-' + s;
}

/* 驗證碼要出現在遊戲內自我介紹裡。比對前把顏色標記剝掉、正規化、去掉所有非字母數字 ——
   使用者可能在中間插了空格或表情符號,那不該算失敗。 */
export function wordHasNonce(word, nonce) {
  const norm = s => stripColor(s).normalize('NFKC').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  const w = norm(word), n = norm(nonce);
  return !!n && w.indexOf(n) >= 0;
}

/* ---------- 舊的審核任務 ---------- */

/* 改成免審核之前排進 tasks 的 review_apply。只把還停在 pending 的帳號升級；
   已經 approved 或被停權（rejected）的不動。不打 AI、不發通知。 */
export async function runApplyReview(env, userId) {
  return (await autoApprove(env.DB, userId)) ? '帳號免審核，已直接開通' : '帳號免審核，略過';
}
