/* ---------- 名稱旁邊放圖（js/app.js 的 _nameIcons 開站後才載這支，主程式已經沒有預算） ----------
   renderVals 的結果整包走一遍：
   - 清單名稱（n／name／label）：團體 → 官方團徽、角色 → 官方 Q 版頭像、素材 → 官方素材圖、
     稀有度 → 星星、技能分類／活動類型／難度 → img/ui/ 的自製圖示。只補在名稱看起來是這幾類的清單（nic）。
   - 每一列的 unit／type／sk 欄位：補 unitNic／typeNic／skNic（活動、卡池清單的團體欄與類型欄）。
   - 最上層的 xxxUnit／xxxType 字串：補 xxxUnitNic／xxxTypeNic。
   只認完全相同的名稱（去掉後面的括號、數字），比對不到就不放圖；模板沒放圖的地方不受影響。 */

const UN = {
  ln: ['Leo/need', 'LN', 'L/N', 'light_sound', 'レオニ'], mmj: ['MORE MORE JUMP!', 'MORE MORE JUMP！', 'MMJ', 'idol', 'モモジャン'],
  vbs: ['Vivid BAD SQUAD', 'VBS', 'street', 'ビビバス'], wxs: ['Wonderlands×Showtime', 'ワンダーランズ×ショウタイム', 'WxS', 'WS', 'theme_park', 'ワンダショ'],
  n25: ['25時、Nightcord見。', '25時、ナイトコードで。', '25時', 'school_refusal', 'ニーゴ'], vs: ['VIRTUAL SINGER', 'VS', '虛擬歌手', 'バーチャル・シンガー', 'piapro']
};
// 榜線資料庫（good果汁表格與日服版）把 25時寫成「25」：只在團體欄／團體篩選認，免得別的清單裡的數字 25 也被換成團徽
const UNIT_ONLY = { '25': 'n25' };
const DIFF = ['easy', 'normal', 'hard', 'expert', 'master', 'append'];
const EV = { marathon: ['馬拉松', 'marathon'], cheerful_carnival: ['歡樂嘉年華', '嘉年華', 'cheerful_carnival'], world_bloom: ['World Link', 'world_bloom'] };
const RAR = { '★1': 'rar-star', '★2': 'rar-star', '★3': 'rar-star', '★4': 'rar-star', '生日': 'rar-bday', 'rarity_1': 'rar-star', 'rarity_2': 'rar-star', 'rarity_3': 'rar-star', 'rarity_4': 'rar-star', 'rarity_birthday': 'rar-bday' };
// 只對名稱像這幾類的清單補 nic（篩選鈕、清單）；導覽列這類清單不碰
const LIST = /(?:^|[a-z0-9])(?:Unit|Char|Chara|Band|Rar|Sk|Skill|Type|Diff|Kind|Mat|Item)s?(?!t)|^(?:unit|char|diff|items|mats)|Funit/;

let map = null, sig = '';
function build(app) {
  const s = app.state || {}, m = {}, put = (k, v) => { if (k != null && k !== '') m[String(k).trim().toLowerCase()] = v; };
  // 先放素材，後放團體／角色等：同名時以後者為準
  (app.MATS || []).forEach(x => put(x.n, app.ASSET + '/thumbnail/material/material' + x.id + '.webp'));
  (s.mats || []).forEach(x => { if (x && x.img) put(x.name, x.img); });
  Object.keys(app.CL_GROUP || {}).forEach(k => put(app.CL_GROUP[k][0], 'img/ui/sk-' + k + '.svg'));
  Object.keys(EV).forEach(k => EV[k].forEach(n => put(n, 'img/ui/ev-' + k + '.svg')));
  DIFF.forEach(k => put(k, 'img/ui/diff-' + k + '.svg'));
  Object.keys(RAR).forEach(k => put(k, 'img/ui/' + RAR[k] + '.svg'));
  Object.keys(UN).forEach(k => { const u = (app.UNITS || {})[k] || {}; [u.n, u.full].concat(u.keys || [], UN[k]).forEach(x => put(x, 'img/unit/' + k + '.webp')); });
  Object.keys(app.CHARA_ID || {}).forEach(k => put(k, app.charaSd(app.CHARA_ID[k])));
  (s.rateChars || []).forEach(c => put(c[1], app.charaSd(c[0])));
  // 日服模式的人名（日文簡稱、兩服全名）：設定成日文原名時篩選鈕寫「こはね」，也要有頭像
  [app.CH_JA_S, app.CH_JA, app.CH_TW].forEach(L => (L || []).forEach((n, i) => { if (i) put(n, app.charaSd(i)); }));
  return m;
}
export function nameIc(app, n, unit) {
  const s = app.state || {}, g = (s.rateChars || []).length + '|' + (s.mats || []).length;
  if (!map || g !== sig) { map = build(app); sig = g; }
  const k = String(n == null ? '' : n).trim().toLowerCase();
  if (!k) return '';
  if (unit && UNIT_ONLY[k]) return 'img/unit/' + UNIT_ONLY[k] + '.webp';
  return map[k] || map[k.replace(/[\s（(·・].*$/, '')] || '';
}

const plain = v => v && typeof v === 'object' && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype);
function walk(app, o, depth) {
  for (const key in o) {
    const v = o[key];
    if (depth === 0 && typeof v === 'string' && /(?:Unit|Type|TypeN)$/.test(key) && o[key + 'Nic'] === undefined) { o[key + 'Nic'] = nameIc(app, v); continue; }
    if (!plain(v)) continue;
    if (Array.isArray(v)) {
      const named = LIST.test(key), unitList = /unit/i.test(key);
      for (const it of v) {
        if (!plain(it) || Array.isArray(it)) continue;
        if (it.nic === undefined) {
          const n = it.n != null ? it.n : it.name != null ? it.name : it.label;
          it.nic = named && typeof n === 'string' ? nameIc(app, n, unitList) : '';
          // 星星圖已經表示稀有度：「★4」只留數字
          if (it.nic && /rar-star/.test(it.nic) && typeof it.n === 'string') it.n = it.n.replace(/^★\s*/, '');
        }
        if (typeof it.unit === 'string' && it.unitNic === undefined) it.unitNic = nameIc(app, it.unit, true);
        if (typeof it.type === 'string' && it.typeNic === undefined) it.typeNic = nameIc(app, it.type);
        if (typeof it.sk === 'string' && it.skNic === undefined) it.skNic = nameIc(app, it.sk);
        if (depth < 3) walk(app, it, depth + 1);
      }
    } else if (depth < 3) walk(app, v, depth + 1);
  }
  return o;
}
export function decorate(app, o) { try { return walk(app, o, 0); } catch (e) { return o; } }
