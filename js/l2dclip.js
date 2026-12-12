/* ---------- Live2D 動作解碼（共用）：Live2D 檢視器（js/l2danim.js → live2d.html）與桌寵（js/pet.js）都用這一份 ----------
   以前兩邊各抄一份 CRC32、AnimationClip 解碼、曲線求值與動作資料夾的網址，修一邊忘了另一邊。
   · 動作檔在 storage.sekai.best 的 live2d/motion/{v1,v2}/main/<nn>_<角色>/<資料夾>_motion_base/：
     motion/<名稱>.anim、facial/<名稱>.anim 是 Unity AnimationClip 匯出的 JSON
   · 直接解 StreamedClip（三次多項式係數）／DenseClip（逐格取樣）／ConstantClip
   · 綁定的 path 是 CRC32("Parameters/參數名")，拿模型自己的參數名算一次就對得上
   純函式＋一個小快取，不碰畫面；tests/l2dclip.mjs 直接 import 驗證。 */

export const BEST = 'https://storage.sekai.best/sekai-jp-assets';
export const SLUG = ['', 'ichika', 'saki', 'honami', 'shiho', 'minori', 'haruka', 'airi', 'shizuku', 'kohane', 'an', 'akito', 'touya',
  'tsukasa', 'emu', 'nene', 'rui', 'kanade', 'mafuyu', 'ena', 'mizuki', 'miku', 'rin', 'len', 'luka', 'meiko', 'kaito'];

/* CRC32（Unity 動畫綁定用它把 "Parameters/ParamAngleX" 這種路徑雜湊成數字） */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export const crc32 = s => { let c = -1; for (let i = 0; i < s.length; i++) c = CRC[(c ^ s.charCodeAt(i)) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };

/* 角色編號（1–26）→ 動作資料夾；v2 是新版模型（v2_ 開頭）的動作包。不是 1–26 回空字串 */
export function motionBase(chara, v2) {
  const n = +chara; if (!SLUG[n]) return '';
  const nn = String(n).padStart(2, '0');
  return BEST + '/live2d/motion/' + (v2 ? 'v2' : 'v1') + '/main/' + nn + '_' + SLUG[n] + '/' + (v2 ? 'v2_' : '') + nn + SLUG[n] + '_motion_base/';
}

/* ---- Unity AnimationClip（.anim JSON）→ 可以直接求值的曲線 ---- */
export function parseAnim(j) {
  const c = j.m_MuscleClip.m_Clip.data, B = j.m_ClipBindingConstant.genericBindings || [], sc = c.m_StreamedClip;
  const u = Uint32Array.from(sc.data || []), f = new Float32Array(u.buffer), n = new Int32Array(u.buffer), keys = [];
  // 每一格：時間、這格有幾個鍵；每個鍵：曲線編號＋四個係數（((c0·dt + c1)·dt + c2)·dt + 值）
  for (let p = 0; p + 1 < u.length;) {
    const t = f[p], k = n[p + 1]; p += 2;
    for (let i = 0; i < k && p + 4 < u.length; i++, p += 5) (keys[n[p]] = keys[n[p]] || []).push(t, f[p + 1], f[p + 2], f[p + 3], f[p + 4]);
  }
  const D = c.m_DenseClip || {}, dn = D.m_CurveCount || 0, cons = (c.m_ConstantClip && c.m_ConstantClip.data) || [], out = [];
  const hash = i => B[i] ? B[i].path >>> 0 : 0;
  for (let i = 0; i < (sc.curveCount || 0); i++) if (keys[i]) out.push({ h: hash(i), k: Float32Array.from(keys[i]) });
  for (let i = 0; i < dn; i++) out.push({ h: hash(sc.curveCount + i), d: i });
  for (let i = 0; i < cons.length; i++) out.push({ h: hash(sc.curveCount + dn + i), v: cons[i] });
  return { dur: j.m_MuscleClip.m_StopTime || 1, curves: out, dense: dn ? { s: Float32Array.from(D.m_SampleArray || []), n: dn, rate: D.m_SampleRate || 60, t0: D.m_BeginTime || 0, fr: D.m_FrameCount || 1 } : null };
}
/* 曲線 c 在時間 t（秒）的值 */
export function evalCurve(clip, c, t) {
  if (c.v !== undefined) return c.v;
  if (c.k) {
    const k = c.k; let b = 0;
    for (let i = 0; i < k.length; i += 5) { if (k[i] <= t) b = i; else break; }
    if (k[b] < -1e30) return k[b + 4];   // 開頭的哨兵格（時間 -FLT_MAX）只有初始值
    const d = t - k[b];
    return ((k[b + 1] * d + k[b + 2]) * d + k[b + 3]) * d + k[b + 4];
  }
  const D = clip.dense, x = Math.max(0, Math.min(D.fr - 1, (t - D.t0) * D.rate)), i0 = Math.floor(x), i1 = Math.min(D.fr - 1, i0 + 1), w = x - i0;
  return D.s[i0 * D.n + c.d] * (1 - w) + D.s[i1 * D.n + c.d] * w;
}

/* 抓一個動作／表情並解好（同一個網址只抓一次；最多留 60 個，最舊的先丟）。抓不到就 reject，快取也不留 */
/* 素材站連線卡住時 fetch 不會自己結束：以前同一個網址的 Promise 永遠懸著，之後再選這個動作也拿到同一個卡住的請求。加上逾時就會 reject、下次能重抓 */
const sig = ms => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : undefined);
const clipCache = new Map();
export function clipOf(base, kind, name) {
  const url = base + kind + '/' + name + '.anim';
  if (!clipCache.has(url)) {
    clipCache.set(url, fetch(url, sig(20000)).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(parseAnim).catch(e => { clipCache.delete(url); throw e; }));
    if (clipCache.size > 60) clipCache.delete(clipCache.keys().next().value);
  }
  return clipCache.get(url);
}
export function clearClips() { clipCache.clear(); }
