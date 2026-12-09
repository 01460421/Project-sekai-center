// Live2D 動作解碼（js/l2dclip.js）：Live2D 檢視器與桌寵共用的 CRC32、AnimationClip 解碼與曲線求值。
// 用合成的小 clip 驗證三種曲線（Streamed 三次多項式、Dense 逐格、Constant）都解得對、綁定雜湊對得上。
// 用法：node tests/l2dclip.mjs
import { crc32, motionBase, parseAnim, evalCurve, SLUG } from '../js/l2dclip.js';

let fail = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fail++; };
const near = (a, b) => Math.abs(a - b) < 1e-5;

ok(crc32('The quick brown fox jumps over the lazy dog') === 0x414FA339, 'CRC32 標準測試字串');
ok(SLUG.length === 27 && SLUG[17] === 'kanade', '角色代號表 1–26');
ok(motionBase(17) === 'https://storage.sekai.best/sekai-jp-assets/live2d/motion/v1/main/17_kanade/17kanade_motion_base/', 'v1 動作資料夾');
ok(motionBase(1, true) === 'https://storage.sekai.best/sekai-jp-assets/live2d/motion/v2/main/01_ichika/v2_01ichika_motion_base/', 'v2 動作資料夾');
ok(motionBase(0) === '' && motionBase(99) === '', '不是 1–26 回空字串');

// StreamedClip：每格 [時間(float), 鍵數(int)]，每鍵 [曲線(int), c0, c1, c2, 值]
const buf = new ArrayBuffer(4 * 2 * 2 + 4 * 5 * 2), f = new Float32Array(buf), n = new Int32Array(buf);
let p = 0;
f[p++] = 0; n[p++] = 1; n[p++] = 0; f[p++] = 0; f[p++] = 0; f[p++] = 2; f[p++] = 5;   // t=0：值 5、斜率 2
f[p++] = 1; n[p++] = 1; n[p++] = 0; f[p++] = 0; f[p++] = 0; f[p++] = 0; f[p++] = 7;   // t=1：之後固定 7
const H = [crc32('Parameters/ParamAngleX'), crc32('Parameters/ParamEyeLOpen'), crc32('Parameters/ParamMouthOpenY')];
const clip = parseAnim({
  m_MuscleClip: { m_StopTime: 2, m_Clip: { data: {
    m_StreamedClip: { data: Array.from(new Uint32Array(buf)), curveCount: 1 },
    m_DenseClip: { m_CurveCount: 1, m_SampleArray: [0, 10, 20], m_SampleRate: 1, m_BeginTime: 0, m_FrameCount: 3 },
    m_ConstantClip: { data: [0.25] },
  } } },
  m_ClipBindingConstant: { genericBindings: H.map(path => ({ path })) },
});
ok(clip.dur === 2 && clip.curves.length === 3, '解出三條曲線、長度 2 秒');
const [s, d, c] = clip.curves;
ok(s.h === H[0] && d.h === H[1] && c.h === H[2], '綁定雜湊依序對上 Streamed／Dense／Constant');
ok(near(evalCurve(clip, s, 0.5), 6) && near(evalCurve(clip, s, 1.5), 7), 'Streamed：三次多項式求值');
ok(near(evalCurve(clip, d, 0.5), 5) && near(evalCurve(clip, d, 1.75), 17.5) && near(evalCurve(clip, d, 9), 20), 'Dense：逐格線性內插、超出範圍夾住');
ok(evalCurve(clip, c, 1) === 0.25, 'Constant：固定值');

console.log(fail ? `\nFAIL ${fail} 項` : '\nok   Live2D 動作解碼');
process.exit(fail ? 1 : 0);
