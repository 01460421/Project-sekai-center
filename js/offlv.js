/* ---------- 官方等級（含「+」，日服 v7.2.0 新制） ----------
   日服把 MASTER／APPEND 的等級表現加上「+」（例 29+），並調整部分譜面的等級（data/official-levels-jp.js，打開開關或搜尋「29+」才載）。
   歌曲清單／詳情（js/app.js）、B30 產生器（js/core.js、js/b30plus.js）、譜面模擬器（js/chartsim.js）共用這支。
   · 開關存在 localStorage sekai-olv（預設關，畫面照舊顯示遊戲內等級）
   · get(id, 難度, 原等級)：公告名單內的譜面回傳新等級字串（"29+"、"33"），名單外的照原等級
   · key()：排序／篩選用的數值，29 < 29+（29.5）< 30
   · 官方等級是整數或帶 +；站上的「定數」（29.4 這種小數）是社群 AP 難易度表，兩者不同，不要混用 */
const K = 'sekai-olv', F = 'official-levels-jp.js';
let P = null, D = null;
export const isOn = () => { try { return localStorage.getItem(K) === '1'; } catch (e) { return false; } };
export const setOn = v => { try { localStorage.setItem(K, v ? '1' : '0'); } catch (e) {} };
export function load() {
  if (!P) {
    const v = (self.SC_DATA_V || {})[F] || 't' + Math.floor(Date.now() / 36e5);
    P = import(new URL('../data/' + F + '?v=' + v, import.meta.url).href).then(m => (D = m)).catch(e => { P = null; throw e; });
  }
  return P;
}
export const ready = () => !!D;
export const meta = () => (D && D.META) || {};
/* 名單內＝新等級；名單外＝原等級（字串）；沒有這個難度＝null */
export const get = (id, d, lv) => { const o = D && D.OFFICIAL_LV[id]; return o && o[d] != null ? o[d] : lv == null || lv === '' ? null : String(lv); };
export const prev = (id, d) => { const o = D && D.PREV[id]; return o && o[d] != null ? o[d] : null; };
export const key = v => v == null || v === '' ? null : parseInt(v, 10) + (/[+＋]\s*$/.test(String(v)) ? 0.5 : 0);
/* 使用者打的等級：「29」「29+」「Lv29+」「２９＋」都認；認不得回 NaN */
export const parse = t => { let s = String(t == null ? '' : t); try { s = s.normalize('NFKC'); } catch (e) {} const m = s.trim().match(/^(?:lv\.?\s*)?(\d{1,2})\s*(\+)?$/i); return m ? +m[1] + (m[2] ? 0.5 : 0) : NaN; };
/* 搜尋框打「29+」這種：只有帶 + 的才當等級搜尋（單打數字仍是找曲名，例如「8.32」「25時」） */
export const isQuery = t => { let s = String(t == null ? '' : t); try { s = s.normalize('NFKC'); } catch (e) {} return /^(?:lv\.?\s*)?\d{1,2}\s*\+$/i.test(s.trim()); };
