/* ---------- 卡面下載（/db/cards/art）：真的下載＋批次打包 ----------
   素材站（storage.sekai.best）允許跨站讀取：fetch → blob → <a download> 存成有意義的檔名
   （「角色-卡名-特訓前-卡號.png」），不再每張都叫 card_normal.png、也不必開新分頁再右鍵另存。
   不送 Referer（素材站有些鏡像會擋）；抓不到（被擋、離線、跨站被拒）就退回開新分頁，讓使用者照舊手動另存。
   批次：勾選的卡用 JSZip（cdnjs，按了才載）打成一個 ZIP；JSZip 載不到就逐張下載。一次最多 4 張同時抓。 */

const JSZIP = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
export const safe = s => String(s == null ? '' : s).replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 120);

async function blobOf(url) {
  // 逾時 2 分鐘（PNG 一張 2～4 MB、批次同時抓四張）：素材站卡住不回時算失敗（單張退回開新分頁、批次記進 fails），不然進度會永遠停在那一張
  const r = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(120000) : undefined });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.blob();
}
function save(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
/* 單張：成功回 true；失敗開新分頁（不帶 Referer）回 false */
export async function one(url, name) {
  try { save(await blobOf(url), name); return true; }
  catch (e) { window.open(url, '_blank', 'noopener,noreferrer'); return false; }
}
let zp = null;
function jszip() {
  if (window.JSZip) return Promise.resolve(window.JSZip);
  return zp || (zp = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = JSZIP; s.crossOrigin = 'anonymous'; s.referrerPolicy = 'no-referrer';
    s.onload = () => { if (window.JSZip) res(window.JSZip); else { zp = null; s.remove(); rej(new Error('jszip')); } };   // 載到了卻沒有 JSZip（被擋、內容被換）：同 onerror，下次再試
    s.onerror = () => { zp = null; s.remove(); rej(new Error('jszip')); };
    document.head.appendChild(s);
  }));
}
/* 多張：items = [[網址, 檔名]…]；onp(完成數, 總數)。回 { ok, fails, zip }（zip＝有沒有打成 ZIP） */
export async function many(items, zipName, onp) {
  let Z = null;
  try { Z = await jszip(); } catch (e) {}
  const fails = [];
  let done = 0;
  if (Z) {
    const z = new Z(), q = items.slice();
    const work = async () => { while (q.length) { const [u, n] = q.shift(); try { z.file(n, await blobOf(u)); } catch (e) { fails.push([u, n]); } if (onp) onp(++done, items.length); } };
    await Promise.all([work(), work(), work(), work()]);
    if (fails.length < items.length) save(await z.generateAsync({ type: 'blob', compression: 'STORE' }), zipName);   // PNG 已經壓過，不再壓
    return { ok: items.length - fails.length, fails, zip: true };
  }
  for (const [u, n] of items) {   // 沒有 JSZip：逐張存（瀏覽器第一次會問「允許下載多個檔案」）
    try { save(await blobOf(u), n); } catch (e) { fails.push([u, n]); }
    if (onp) onp(++done, items.length);
    await new Promise(r => setTimeout(r, 400));
  }
  return { ok: items.length - fails.length, fails, zip: false };
}
