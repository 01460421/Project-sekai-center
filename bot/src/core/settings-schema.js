/* 伺服器設定的唯一定義：斜線指令（/settings、/welcome、/autoreact）與網站管理（core/admin.js）都用這一份驗證與寫入，
   兩邊才不會一個收、一個擋。網站與前端不留副本：meta 在執行時由 guild 回應帶過去。

   GUILD_DEFAULTS 仍留在 core/store.js（store 不能 import 這裡，否則會把 features/ 拉進 store）；
   test/settings-schema.test.mjs 檢查兩邊的鍵與預設值一致，改一邊忘了另一邊測試會擋下。 */

import { STYLES } from '../features/11-ai.js';

export const SETTINGS_VERSION = 1;

export const SECTIONS = [
  { id: 'general', label: '等級與貨幣' },
  { id: 'welcome', label: '歡迎訊息' },
  { id: 'autoreact', label: '自動反應' },
  { id: 'ai', label: 'AI 聊天' },
  { id: 'channels', label: '可用頻道' },
];

/* effect：both＝兩個版本都有作用；container＝只有常駐版（Gateway）才會動作（Workers 版收不到加入、聊天事件） */
export const SETTINGS = [
  { key: 'xp', path: 'settings.xp', type: 'bool', section: 'general', label: '聊天經驗值', default: true, effect: 'both', hint: '關閉後聊天與使用指令都不加經驗值' },
  { key: 'currency', path: 'settings.currency', type: 'text', section: 'general', label: '貨幣名稱', default: '水晶', minLen: 1, maxLen: 8, effect: 'both', hint: '例如 水晶、金幣、貓罐頭' },
  { key: 'quizReward', path: 'settings.quizReward', type: 'int', section: 'general', label: '問答獎勵', default: 15, min: 0, max: 1000, effect: 'both', hint: '答對一題給的貨幣數量' },
  { key: 'welcomeChannel', path: 'settings.welcomeChannel', type: 'channel1', section: 'welcome', label: '歡迎訊息頻道', default: '', effect: 'container', hint: '留空＝關閉歡迎訊息' },
  { key: 'welcomeText', path: 'settings.welcomeText', type: 'text', section: 'welcome', label: '歡迎訊息內容', default: '', maxLen: 300, effect: 'container', hint: '{user} 會換成新成員，{server} 換成伺服器名稱' },
  { key: 'autoreact', path: 'settings.autoreact', type: 'map', section: 'autoreact', label: '關鍵字自動反應', default: {}, maxItems: 30, keyMaxLen: 30, maxLen: 60, effect: 'container', hint: '訊息包含關鍵字時加上表情（Unicode 或 <:name:id>）' },
  { key: 'ai.enabled', path: 'settings.ai.enabled', type: 'bool', section: 'ai', label: 'AI 聊天', default: true, effect: 'both' },
  { key: 'ai.style', path: 'settings.ai.style', type: 'select', section: 'ai', label: '個性風格', default: 'lively', effect: 'both' },
  { key: 'ai.name', path: 'settings.ai.name', type: 'text', section: 'ai', label: '機器人自稱的名字', default: '', maxLen: 12, effect: 'both', hint: '留空＝預設名字' },
  { key: 'ai.persona', path: 'settings.ai.persona', type: 'text', section: 'ai', label: '額外人設', default: '', maxLen: 300, effect: 'both', hint: '例如「是這個伺服器的吉祥物，最愛珍奶」' },
  { key: 'channels', path: 'settings.channels', type: 'channels', section: 'channels', label: '固定頻道', default: [], maxItems: 25, effect: 'both', hint: '不選＝所有頻道都能用；管理員的設定指令不受限' },
];

/* 有預設值但沒有任何指令或程式讀它的設定（starboard）：不顯示、不開放修改，資料也不刪 */
export const EXCLUDED = new Set(['starboard']);

const BY_KEY = new Map(SETTINGS.map(s => [s.key, s]));
const ID_RE = /^\d{5,25}$/;
const clone = v => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
const styleOptions = () => Object.entries(STYLES).map(([value, v]) => ({ value, label: v[0] }));

export function settingDef(key) { return BY_KEY.get(key) || null; }

const bad = (key, message) => ({ ok: false, error: 'bad_value', key, message });

/* 驗證一個設定值。channelIds：這個伺服器的文字／公告頻道 id（網站來的值要比對；斜線指令的頻道選項由 Discord 給，不必帶）。
   回傳 { ok:true, value（正規化後） } 或 { ok:false, error:'bad_key'|'bad_value', message } */
export function validateSetting(key, value, { channelIds } = {}) {
  const def = BY_KEY.get(key);
  if (!def) return { ok: false, error: 'bad_key', key, message: '沒有這個設定項目。' };
  const known = channelIds ? new Set([...channelIds].map(String)) : null;
  const channelOk = id => typeof id === 'string' && ID_RE.test(id) && (!known || known.has(id));
  switch (def.type) {
    case 'bool':
      return typeof value === 'boolean' ? { ok: true, value } : bad(key, '請選擇開啟或關閉。');
    case 'int': {
      // 前端輸入框送來的可能是數字字串：只接受純數字，不接受 1e3、12.5 這種
      const n = typeof value === 'string' && /^-?\d{1,7}$/.test(value.trim()) ? Number(value.trim()) : value;
      if (!Number.isInteger(n) || n < def.min || n > def.max) return bad(key, `請輸入 ${def.min}～${def.max} 的整數。`);
      return { ok: true, value: n };
    }
    case 'text': {
      if (typeof value !== 'string') return bad(key, '格式不正確。');
      // 歡迎訊息保留前後空白與換行（使用者排版）；其他文字欄位去頭尾空白
      const v = key === 'welcomeText' ? value : value.trim();
      if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)) return bad(key, '含有無法使用的控制字元。');
      if (def.minLen && v.length < def.minLen) return bad(key, `至少要 ${def.minLen} 個字。`);
      if (v.length > def.maxLen) return bad(key, `最多 ${def.maxLen} 個字。`);
      return { ok: true, value: v };
    }
    case 'select': {
      const opts = key === 'ai.style' ? Object.keys(STYLES) : [];
      return typeof value === 'string' && opts.includes(value) ? { ok: true, value } : bad(key, '不是可選的值。');
    }
    case 'channel1':
      if (value === '') return { ok: true, value: '' };
      return channelOk(value) ? { ok: true, value } : bad(key, '找不到這個頻道（要是本伺服器的文字或公告頻道）。');
    case 'channels': {
      if (!Array.isArray(value)) return bad(key, '格式不正確。');
      const out = [];
      for (const id of value) {
        if (!channelOk(id)) return bad(key, '找不到這個頻道（要是本伺服器的文字或公告頻道）。');
        if (!out.includes(id)) out.push(id);
      }
      if (out.length > def.maxItems) return bad(key, `最多 ${def.maxItems} 個頻道。`);
      return { ok: true, value: out };
    }
    case 'map': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return bad(key, '格式不正確。');
      const out = {};
      for (const [k0, v] of Object.entries(value)) {
        const k = String(k0).toLowerCase();
        if (!k.trim() || k.length > def.keyMaxLen) return bad(key, `關鍵字要 1～${def.keyMaxLen} 個字。`);
        if (typeof v !== 'string' || !v.trim() || v.length > def.maxLen) return bad(key, `表情要 1～${def.maxLen} 個字。`);
        out[k] = v;
      }
      if (Object.keys(out).length > def.maxItems) return bad(key, `最多 ${def.maxItems} 個。`);
      return { ok: true, value: out };
    }
    default:
      return { ok: false, error: 'bad_key', key, message: '沒有這個設定項目。' };
  }
}

/* 點路徑取值／寫值（path 從伺服器紀錄的根算起，例如 settings.ai.style） */
function getPath(obj, path) { let o = obj; for (const p of path.split('.')) { if (!o || typeof o !== 'object') return undefined; o = o[p]; } return o; }

/* 伺服器紀錄 → { key: value }。缺的補預設值；只讀不寫、不建立紀錄（gRecord 可以是 null） */
export function readSettings(gRecord) {
  const out = {};
  for (const s of SETTINGS) {
    const v = gRecord ? getPath(gRecord, s.path) : undefined;
    out[s.key] = clone(v === undefined ? s.default : v);
  }
  return out;
}

/* 寫入一個已驗證過的值（請先 validateSetting），回傳舊值（沒有就是預設值）。
   ai 是巢狀物件，舊紀錄可能缺欄位：跟 /settings ai 一樣先用預設值補齊再寫 */
export function applySetting(g, key, value) {
  const def = BY_KEY.get(key);
  if (!def) throw new Error('unknown setting ' + key);
  const parts = def.path.split('.');
  let o = g;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (!o[p] || typeof o[p] !== 'object') o[p] = {};
    if (p === 'ai' && i === 1) o[p] = { enabled: true, style: 'lively', persona: '', name: '', ...o[p] };
    o = o[p];
  }
  const last = parts[parts.length - 1];
  const before = clone(o[last] === undefined ? def.default : o[last]);
  o[last] = clone(value);
  return before;
}

/* 給網站畫表單用的描述（不含 path 這種內部細節） */
export function settingsMeta() {
  return SETTINGS.map(s => {
    const m = { key: s.key, label: s.label, type: s.type, section: s.section, effect: s.effect };
    if (s.type === 'select') m.options = styleOptions();
    for (const f of ['min', 'max', 'minLen', 'maxLen', 'keyMaxLen', 'maxItems', 'hint']) if (s[f] !== undefined) m[f] = s[f];
    return m;
  });
}
