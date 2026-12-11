/* ---------- Live2D 檢視器（live2d.html）的動作與表情 ----------
   素材站 storage.pjsk.moe 的 model3.json 沒有 Motions／Expressions（遊戲把動作放在另一個素材包），
   動作檔在 storage.sekai.best 的 live2d/motion/{v1,v2}/main/<nn>_<角色>/<資料夾>_motion_base/：
   · buildmotiondata.asset：這位角色全部的身體動作（Motions）與表情（Facials）名稱
   · motion/<名稱>.anim、facial/<名稱>.anim：Unity AnimationClip 匯出的 JSON
   解碼跟 js/pet.js（Live2D 桌寵）共用 js/l2dclip.js：StreamedClip／DenseClip／ConstantClip，綁定的 path 是 CRC32("Parameters/參數名")。
   套用在 pixi-live2d-display 的 afterMotionUpdate（動作之後、物理之前），所以頭髮與衣服的物理照樣跟著動。 */

import { BEST, crc32, motionBase, parseAnim, evalCurve, clipOf } from '/js/l2dclip.js?v=688ca3a3c6';
/* 解碼（CRC32、AnimationClip、曲線求值、動作檔快取）跟桌寵共用 js/l2dclip.js；這裡照舊匯出，live2d.html 不用改 */
export { BEST, crc32, parseAnim, evalCurve, clipOf };

/* 模型資料夾（01ichika_unit、v2_17kanade_live）→ 動作資料夾；配角、聯動沒有固定的動作包，回空字串 */
export function baseOf(folder) {
  const m = /^(v2_)?(\d\d)[a-z]/.exec(folder || '');
  return m ? motionBase(+m[2], !!m[1]) : '';
}

const listCache = new Map();
/* 素材站連線卡住時 fetch 不會自己結束，動作清單會一直停在載入中、快取裡也留著那個懸著的請求：加逾時，失敗後下次能重抓 */
const sig = ms => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : undefined);
/* 這位角色的動作與表情名稱：{ motions: [...], facials: [...] } */
export function listOf(base) {
  if (!base) return Promise.resolve({ motions: [], facials: [] });
  if (!listCache.has(base)) {
    listCache.set(base, fetch(base + 'buildmotiondata.asset', sig(20000)).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(j => {
        const nm = a => [...new Set((a || []).map(x => x && x.ClipAssetName).filter(Boolean))].sort();
        return { motions: nm(j.Motions), facials: nm(j.Facials) };
      })
      .catch(e => { listCache.delete(base); throw e; }));
  }
  return listCache.get(base);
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
