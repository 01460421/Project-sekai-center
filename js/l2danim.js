/* ---------- Live2D 檢視器（live2d.html）的動作與表情 ----------
   素材站 storage.pjsk.moe 的 model3.json 沒有 Motions／Expressions（遊戲把動作放在另一個素材包），
   動作檔在 storage.sekai.best 的 live2d/motion/{v1,v2}/main/<nn>_<角色>/<資料夾>_motion_base/：
   · buildmotiondata.asset：這位角色全部的身體動作（Motions）與表情（Facials）名稱
   · motion/<名稱>.anim、facial/<名稱>.anim：Unity AnimationClip 匯出的 JSON
   解法跟 js/pet.js（Live2D 桌寵）同一套：直接解 StreamedClip（三次多項式係數）／DenseClip（逐格取樣）／ConstantClip，
   綁定的 path 是 CRC32("Parameters/參數名")，拿模型自己的參數名算一次就對得上。
   套用在 pixi-live2d-display 的 afterMotionUpdate（動作之後、物理之前），所以頭髮與衣服的物理照樣跟著動。 */

export const BEST = 'https://storage.sekai.best/sekai-jp-assets';
const SLUG = ['', 'ichika', 'saki', 'honami', 'shiho', 'minori', 'haruka', 'airi', 'shizuku', 'kohane', 'an', 'akito', 'touya',
  'tsukasa', 'emu', 'nene', 'rui', 'kanade', 'mafuyu', 'ena', 'mizuki', 'miku', 'rin', 'len', 'luka', 'meiko', 'kaito'];

/* CRC32（Unity 動畫綁定用它把 "Parameters/ParamAngleX" 這種路徑雜湊成數字） */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export const crc32 = s => { let c = -1; for (let i = 0; i < s.length; i++) c = CRC[(c ^ s.charCodeAt(i)) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };

/* 模型資料夾（01ichika_unit、v2_17kanade_live）→ 動作資料夾；配角、聯動沒有固定的動作包，回空字串 */
export function baseOf(folder) {
  const m = /^(v2_)?(\d\d)[a-z]/.exec(folder || ''); if (!m) return '';
  const n = +m[2]; if (!SLUG[n]) return '';
  const nn = m[2], v2 = !!m[1];
  return BEST + '/live2d/motion/' + (v2 ? 'v2' : 'v1') + '/main/' + nn + '_' + SLUG[n] + '/' + (v2 ? 'v2_' : '') + nn + SLUG[n] + '_motion_base/';
}

const listCache = new Map(), clipCache = new Map();
/* 這位角色的動作與表情名稱：{ motions: [...], facials: [...] } */
export function listOf(base) {
  if (!base) return Promise.resolve({ motions: [], facials: [] });
  if (!listCache.has(base)) {
    listCache.set(base, fetch(base + 'buildmotiondata.asset').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(j => {
        const nm = a => [...new Set((a || []).map(x => x && x.ClipAssetName).filter(Boolean))].sort();
        return { motions: nm(j.Motions), facials: nm(j.Facials) };
      })
      .catch(e => { listCache.delete(base); throw e; }));
  }
  return listCache.get(base);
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
export function clipOf(base, kind, name) {
  const url = base + kind + '/' + name + '.anim';
  if (!clipCache.has(url)) {
    clipCache.set(url, fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(parseAnim).catch(e => { clipCache.delete(url); throw e; }));
    if (clipCache.size > 60) clipCache.delete(clipCache.keys().next().value);
  }
  return clipCache.get(url);
}

/* 動作、表情名稱的中文說明（w-normal-nod01 → 一般・點頭 1；face_smile_02 → 微笑 2）；認不得的部分原樣留著 */
const MOOD = { normal: '一般', cute: '可愛', cool: '冷靜', happy: '開朗', adult: '成熟', animal: '小動物', len: '連', shy: '害羞' };
const ACT = { nod: '點頭', tilthead: '歪頭', shakehead: '搖頭', glad: '開心', sad: '難過', angry: '生氣', blushed: '臉紅', shy: '害羞', think: '思考',
  trouble: '困擾', sigh: '嘆氣', wink: '眨眼', piece: '比 YA', pose: '擺姿勢', greeting: '打招呼', forward: '往前', relief: '鬆一口氣', delicious: '好吃',
  fidget: '扭扭捏捏', lookaway: '別過頭', sleep: '想睡', smug: '得意', purpose: '下定決心', shakehand: '揮手', yurayura: '搖搖晃晃', armescape: '手臂讓開',
  default: '預設', pride: '驕傲', wandahoi: 'Wonderhoy', posenod: '擺姿勢點頭', posetilthead: '擺姿勢歪頭', posetrouble: '擺姿勢困擾', poseglad: '擺姿勢開心',
  posesad: '擺姿勢難過', poseforward: '擺姿勢往前', nodtilthead: '點頭歪頭', tiltheadnod: '歪頭點頭', nodshakehead: '點頭搖頭', shakeheadsad: '搖頭難過',
  surprise: '驚訝', laugh: '大笑', cry: '哭', worry: '擔心', panic: '慌張', smile: '微笑', idle: '待機', wave: '揮手', bow: '鞠躬', look: '看' };
const FACE = { smile: '微笑', angry: '生氣', breath: '呼吸', closeeye: '閉眼', cry: '哭', disgust: '嫌棄', e: '欸？', eat: '吃東西', guruguru: '頭昏眼花',
  hate: '討厭', lookaway: '別過頭', lookdown: '往下看', normal: '一般', play: '玩鬧', purpose: '下定決心', regret: '後悔', sad: '難過', shy: '害羞',
  sleep: '想睡', smallmouth: '小嘴', sparkling: '眼睛發亮', surprise: '驚訝', think: '思考', wink: '眨眼', worry: '擔心', blushed: '臉紅', glad: '開心',
  serious: '認真', trouble: '困擾', laugh: '大笑', pout: '嘟嘴', tired: '累', bitter: '苦笑', doya: '得意', kiss: '親親', jito: '瞇眼盯', yell: '大喊',
  ncsmile: '閉嘴微笑', ncsparkling: '閉嘴發亮', oslookdown: '往下看（嘴開）', ossad: '難過（嘴開）', osscream: '尖叫', ossmile: '微笑（嘴開）' };
const num = s => { const m = /^(.*?)(\d+)([a-z]*)$/.exec(s); return m ? [m[1], ' ' + (+m[2]) + (m[3] ? m[3].toUpperCase() : '')] : [s, '']; };
export function motionLabel(name) {
  const p = String(name).split('-');
  if (p.length < 3) return name;
  const moods = p[1].split(/(?=normal|cute|cool|happy|adult|animal)/).map(x => MOOD[x] || x).join('＋');
  const [a, n] = num(p.slice(2).join('-'));
  return moods + '・' + (ACT[a] || a) + n;
}
export function faceLabel(name) {
  const [a, n] = num(String(name).replace(/^face_/, '').replace(/_/g, ''));
  return (FACE[a] || a) + n;
}
