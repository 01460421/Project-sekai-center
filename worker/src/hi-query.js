/* 「/」白話查詢：把一句話變成圖，不經過 AI。
   answer(env, text, { jp, now }) → { help, cat } | { error } | { jobs, specs, note } | { ai, hint }
     jobs  即時圖與站上圖表，由瀏覽器算（draw_chart 的參數；MORE_CHARTS 另有 arg、from、to、rar）
     specs 這裡用站上資料表組好的圖，交給 cleanSpec 驗；_t（表名或代號）、_rows（命中的原始列）、_total 只給測試看
     hint  交給 AI 時附的一句：這裡已經認出的角色、活動編號（只由站上資料組成）
   順序：指令名稱 → 編號 → 名稱完全相等 → 名次與段位 → 固定題目 → 主題＋條件 → 教學 → 名稱保底 → 相近 → AI。
   規則：句子裡還有認不得的字就不畫（寧可交給 AI，也不要答非所問）。
   方向固定 hi-query → hi-data，不可反過來引用。查得到的東西長什麼樣子在 hi-view.js。 */
import { load, select, stuck } from './hi-data.js';
import { parseCommand, simp } from '../../js/hicmd.js';
import { romaji, loose, sim } from '../../js/songsearch.js';
import { view, picMaker } from './hi-view.js';
export { picMaker };

const TZ = 8 * 3600e3, DAY = 864e5;
/* ---------- 正規化 ----------
   fold：全半形、大小寫、片假名→平假名、正體與日文漢字→簡體。輸入、詞典、規則的正規式、資料四邊都過同一個，所以「榜线」「瑞希」「ロキ」怎麼打都一樣。
   規則一律寫正體；正規式裡不可用大寫的類別（\D \S），會被轉成小寫 */
const JA = '絵暁桜穂沢歩実楽気図団円対変応戦売読覚黒鉄竜浅満収帰悪発髪仮広国学声総経関権楼斎辺遅鶏麺弾覧歴検録続';
const SC = '绘晓樱穗泽步实乐气图团圆对变应战卖读觉黑铁龙浅满收归恶发发假广国学声总经关权楼斋边迟鸡面弹览历检录续';
let K = null;
export async function kit(env) {
  let T = '', S = ''; try { const t = await load(env, 'data/t2s-chars.js', 'T', 'S'); T = t.T; S = t.S; } catch (e) {}   // 讀不到對照表就用 hicmd 的小表，常用字還是認得
  if (K && K.T === T) return K;
  const m = new Map(), t = [...T], z = [...S], j = [...JA], q = [...SC]; const out = new Set(z); t.forEach((c, i) => { if (!out.has(c)) m.set(c, z[i]); }); j.forEach((c, i) => { if (!m.has(c)) m.set(c, q[i]); });
  const fold = x => { let o = ''; for (const c of String(x == null ? '' : x).normalize('NFKC').toLowerCase()) { const n = c.charCodeAt(0), h = n >= 0x30a1 && n <= 0x30f6 ? String.fromCharCode(n - 0x60) : c; o += m.get(h) || (T ? h : simp(h)); } return o; };
  const RE = new Map(), re = (src, g) => { const k = (g || '') + src; let r = RE.get(k); if (!r) { r = new RegExp(fold(src), g || ''); RE.set(k, r); } r.lastIndex = 0; return r; };
  /* 名稱比對用：再去掉空白與標點 */
  const key = x => fold(x).replace(/[\s・·'’"“”!?.,、。:;~〜～\-‐–—_()[\]「」『』【】*♡♥☆★×+&/|…]/g, '');
  return (K = { T, fold, re, key, ...dict(fold) });
}

/* ---------- 詞典 ---------- */
/* [編號, 正體全名, 別名]。別名含姓、名、日文、羅馬拼音、三字縮寫。一個字的名字與英文縮寫在 chars() 另外看前後字 */
const CHAR = [[1, '星乃一歌', '一歌|星乃|いちか|ichika|ick'], [2, '天馬咲希', '咲希|さき|saki'], [3, '望月穗波', '穗波|望月|ほなみ|honami|hnm'], [4, '日野森志步', '志步|しほ|shiho'],
  [5, '花里實乃理', '實乃理|花里みのり|花里|みのり|minori|mnr'], [6, '桐谷遙', '遙|桐谷|はるか|haruka|hrk'], [7, '桃井愛莉', '愛莉|桃井|あいり|airi'], [8, '日野森雫', '雫|しずく|shizuku|szk'],
  [9, '小豆澤心羽', '心羽|小豆澤こはね|小豆澤|こはね|kohane|khn'], [10, '白石杏', '杏|白石|あん|an'], [11, '東雲彰人', '彰人|あきと|akito|akt'], [12, '青柳冬彌', '冬彌|青柳|とうや|toya|touya'],
  [13, '天馬司', '司|つかさ|司君|tsukasa|tks|tsks'], [14, '鳳笑夢', '笑夢|鳳えむ|鳳|えむ|emu'], [15, '草薙寧寧', '寧寧|寧々|草薙寧々|草薙|ねね|nene'], [16, '神代類', '類|神代|るい|類君|rui'],
  [17, '宵崎奏', '奏|宵崎|かなで|kanade|knd'], [18, '朝比奈真冬', '真冬|朝比奈まふゆ|朝比奈|まふゆ|mafuyu|mfy'], [19, '東雲繪名', '繪名|えな|ena'], [20, '曉山瑞希', '瑞希|曉山|みずき|mizuki|mzk'],
  [21, '初音未來', '初音ミク|初音|未來|ミク|miku'], [22, '鏡音鈴', '鈴|鏡音リン|リン|rin'], [23, '鏡音連', '連|鏡音レン|レン|len'], [24, '巡音流歌', '流歌|巡音ルカ|巡音|ルカ|luka'], [25, 'MEIKO', 'メイコ|meiko'], [26, 'KAITO', 'カイト|kaito']];
const PAIR = { 日野森姊妹: [4, 8], 日野森姐妹: [4, 8], 日野森: [4, 8], 鏡音雙子: [22, 23], 鏡音: [22, 23], 天馬兄妹: [2, 13], 天馬: [2, 13], 東雲姊弟: [11, 19], 東雲姐弟: [11, 19], 東雲: [11, 19], 鈴連: [22, 23], 連鈴: [22, 23] };
/* 玩家用語，沒有站上資料可以佐證：只開「你要找的是？」，不直接當答案。待站長確認 */
const MAYBE = { amia: 20, えななん: 19, 大哥: 26, 大姐: 25, 宅女: 17 };
export const UNITS = [['ln', 'Leo/need', 'leo ?/? ?need|雷歐|レオニ|樂團|ln', [1, 2, 3, 4], '閃耀流星'], ['mmj', 'MORE MORE JUMP!', 'more ?more ?jump!?|桃跳|モモジャン|mmj', [5, 6, 7, 8], '閃閃發亮三葉草'], ['vbs', 'Vivid BAD SQUAD', 'vivid ?bad ?squad|ビビバス|vbs', [9, 10, 11, 12], '繽紛協奏'],
  ['wxs', 'Wonderlands×Showtime', 'wonderlands ?[x×]? ?showtime|ワンダショ|劇團|wxs|ws', [13, 14, 15, 16], '活力皇冠'], ['n25', '25時、Nightcord見。', '25[時點][、,]? ?nightcordで?見?。?|25[時點h]|n25|25ji|niigo|ニーゴ', [17, 18, 19, 20], '破碎之心'], ['vs', '虛擬歌手', '虛擬歌手|バーチャル・?シンガー|v家|piapro|vs(?=的|卡|歌|主|$| )', [21, 22, 23, 24, 25, 26], '初始旋律']];
const ATTR = [['可愛（粉）', '可愛|粉紅色?|粉色?(?![券貼絲])|cute'], ['帥氣（藍）', '帥氣|藍色?(?!圖)|青色|青(?=[ 四4三3屬卡])|cool'], ['純真（綠）', '純真|綠色?(?![券貼])|pure'], ['快樂（橘）', '快樂|橘色?|橙色?|黃色?(?!譜)|happy'], ['神秘（紫）', '神秘|神祕|紫色?(?!譜)|mysterious']];
const DIFF = [['append', '彩譜|append|apd|ap'], ['master', '紫譜|master|mas|ma'], ['expert', '紅譜|expert|exp|ex'], ['hard', '黃譜|hard|hd'], ['normal', '藍譜|normal'], ['easy', '綠譜|easy']];
/* 主題字。同一個字長的先配 */
const TOPIC = [['stamp', '貼圖|表情包|表情|梗圖|スタンプ|stamp'], ['stories', '活動劇情|劇情|故事|ストーリー|主線'], ['gachas', '卡池|池子|招募|轉蛋|ガチャ|gacha|池'], ['lives', '虛擬 ?演唱會|虛擬 ?live|演唱會|バーチャルライブ|バチャライ|after ?live|connect ?live|v ?live|live'], ['costumes', '服裝|衣服|衣裝|造型|髮型|頭飾|頭髮'],
  ['fixtures', '家具|傢俱|傢具|家俱'], ['exchanges', '兌換所|交換所|兌換|交換|商店'], ['updates', '網站更新紀錄|更新紀錄|網站更新|更新日誌'], ['wl3', 'wl ?3|world ?link ?3'], ['songs', '歌曲|歌單|樂曲|曲子|譜面|合唱|歌|曲|譜'], ['cards', '卡片|卡面|卡牌|成員卡|カード|cards?|卡'], ['events', '活動|イベント|event'], ['agenda', '行程表?|日程表?|行事曆|時間表|預定|予定|事項']];
/* 沒有意思的字。「怎麼、如何、差別、我」不在這裡：它們會改變問法 */
const FILL = '請問|請|幫我|幫|給我|給|我要|我想要|我想知道|我想看|我想|想要|想看|想知道|想問|想|要|看看|看一下|看|查詢|查一下|查|畫|顯示|列出|產生|生成|輸出|圖片|圖表|圖鑑|圖|列表|清單|一覽表?|表|一張|目前|現在|當期|這一?期|本期|這次|這個|的|之|和|跟|與|及|還有|以及|有|是|多少|幾[張首個種期件位場]?|怎麼樣|情況|資料|數據|資訊|情報|詳細|詳情|介紹|內容|一下|了|嗎|呢|吧|啊|呀|喔|哦|啦|耶|阿|什麼時候|何時|什麼|哪些|哪幾|哪裡|哪一?[個張首期位]?|誰|可以|能|會|所有|全部|出現|在|の|は|を|が|に|で|と|[個隻位名首件張筆種套]|到|還|都|啥|[ ?!,.、。!~〜～:;「」…()&+·-]';
/* 查名稱時只去掉整個詞，量詞那種單字（種、位、名）可能就是名稱的一部分：「種子」 */
const FILL2 = FILL.replace('[個隻位名首件張筆種套]|', '');

function dict(fold) {
  const names = CHAR.flatMap(([id, n, a]) => [n, ...a.split('|')].map(x => [fold(x), id])).concat(Object.entries(PAIR).map(([k, v]) => [fold(k), v])).sort((a, b) => b[0].length - a[0].length);
  /* 一個漢字的名字（奏、司、類、杏…）常是別的詞的一部分：前後都要是認得的字才算 */
  const pre = new RegExp(fold('[ 的の跟和與比對、,+&x×/\\da-z星★*色卡屬性日真新給叫當出抽)是看有沒到了含找推想幫張次個歌曲池具圖情動]')), post = new RegExp(fold('[ 的の跟和與比對、,+&x×/\\d一二三四星★*色唱當有什限生復新卡貼表梗池箱演服衣最下上活加現幾多劇家檔身聲是抽在資全喜紀常聯cbfw學興技出誰第老推判奶分粉藍綠橘紫黃主開缺終合]'));
  const chars = s => {   // → { ids, rest }：挖掉的地方留空白
    let t = ' ' + s + ' '; const at = new Map();
    for (const [k, id] of names) for (let i, from = 0; (i = t.indexOf(k, from)) >= 0;) {
      from = i + 1; const a = t[i - 1] || ' ', b = t[i + k.length] || ' ';
      if (/^[a-z]+$/.test(k) && (/[a-z]/.test(a) || /[a-z]/.test(b))) continue;
      if (k.length === 1 && !(pre.test(a) && post.test(b))) continue;
      if (/^[ぁ-ん]{2}$/.test(k) && (/[ぁ-ん一-龠]/.test(a) || /[ぁ-んー]/.test(b.replace('の', ' ')))) continue;
      if (k === '一歌' && /[第唯哪每]/.test(a)) continue;
      t = t.slice(0, i) + ' '.repeat(k.length) + t.slice(i + k.length); [].concat(id).forEach((x, z) => { if (!at.has(x) || at.get(x) > i) at.set(x, i + z / 9); });
    }
    return { ids: [...at.keys()].sort((a, b) => at.get(a) - at.get(b)), rest: t.replace(/\s+/g, ' ').trim() };
  };
  return { chars, name: id => CHAR[id - 1][1] };
}
/* 別的地方也要用角色全名與 id */
export const charName = id => (CHAR[id - 1] || [])[1] || '';
export const nick = id => { const n = charName(id); return /^[A-Z]/.test(n) ? n : id === 21 ? '初音' : [6, 8, 10, 13, 16, 17, 22, 23].includes(id) ? n.slice(-1) : n.slice(-2); };

const ZH = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 百: 100, 千: 1000, 万: 10000, 零: 0 };
export const zhNum = s => { if (/^\d+$/.test(s)) return +s; let n = 0, c = 0; for (const x of s) { const v = ZH[x]; if (v == null) return NaN; if (v >= 10) { n += (c || 1) * v; c = 0; } else c = v; } return n + c; };
const NUM = '(?:\\d+|[一二兩三四五六七八九十]+)';

/* ---------- 名稱索引 ----------
   名稱（去標點、折字形）→ 哪一筆。一小時內沿用。t：song、event、card、gacha、fix */
let IX = null;
async function index(env, k, now) {
  if (IX && IX.k === k && now - IX.at < 3600e3 && now >= IX.at) return IX.m;
  const get = t => select(env, t, { server: 'tw', now, where: t === 'cards' || t === 'songs' ? { status: ['已上線', '未上線', '日服先行'] } : {} }).then(r => r.rows, () => []), m = new Map();
  const [S, E, C, G, X, D] = await Promise.all([get('songs'), get('events'), get('cards'), get('gachas'), get('fixtures'), load(env, 'data/song-en.js', 'SONG_EN').then(r => r.SONG_EN, () => ({}))]);
  const add = (t, id, n) => { const q = k.key(n); if (q.length < 1) return; const l = m.get(q) || m.set(q, []).get(q); if (!l.some(x => x.t === t && x.id === id)) l.push({ t, id, n }); };
  S.forEach(r => [r.title, r.title_tw, ...r.aliases, D && D[r.id]].forEach(n => typeof n === 'string' && n && add('song', r.id, n)));
  NICK.forEach(([a, n]) => { const r = S.find(x => k.key(x.title) === k.key(n)); if (r) a.split('|').forEach(x => add('song', r.id, x)); });
  E.forEach(r => add('event', r.id, r.name)); C.forEach(r => add('card', r.id, r.name));
  G.forEach(r => { if (r.id) { add('gacha', r.id, r.name); add('gacha', r.id, r.name.replace(/招募$/, '')); } }); X.forEach(r => add('fix', r.id, r.name));
  /* 羅馬拼音：hitorinbo envy、senbonzakura */
  const rom = new Map(); S.forEach(r => { const x = r._kana ? loose(romaji(r._kana)) : ''; if (x.length > 3 && !rom.has(x)) rom.set(x, r.id); });
  const out = { map: m, rom, S }; if (!(env._down || []).length) IX = { k, at: now, m: out }; return out;   // 有檔案讀不到的索引不留著用一小時
}
/* 社群常用的歌名叫法（別名檔沒有的） */
const NICK = [['蝦|拍蝦歌|envy|hitorinbo envy|獨自一人的捉迷藏', '独りんぼエンヴィー'], ['洛基', 'ロキ'], ['消失|初音未來的消失', '初音ミクの消失'], ['激唱|初音未來的激唱', '初音ミクの激唱'], ['godish', '神っぽいな'], ['熱異常', '熱異常'], ['melt', 'メルト'], ['千本櫻', '千本桜']];
/* 作曲家的叫法 → 作曲欄裡的字 */
const MAKER = [['deco ?27|deco\\*27|deco', 'DECO*27'], ['pinocchiop|pinocchio-?p|皮諾丘p?|ピノキオピー', 'ピノキオピー'], ['kanaria', 'Kanaria'], ['giga', 'Giga'], ['wowaka|現實逃避p', 'wowaka'], ['八王子p|hachioji ?p', '八王子P'], ['neru', 'Neru'], ['まらしぃ|marasy', 'まらしぃ'], ['みきとp|mikito ?p', 'みきとP'], ['じん|jin(?= |$|的)', 'じん'], ['kz', 'kz'], ['ナユタン星人|nayutan', 'ナユタン星人'], ['cosmo|暴走p', 'cosMo'], ['すりぃ|three', 'すりぃ'], ['syudou', 'syudou'], ['バルーン|balloon', 'バルーン'], ['ハチ|hachi', 'ハチ'], ['kemu|堀江晶太', '堀江晶太'], ['mitchie ?m', 'Mitchie M'], ['かいりきベア|kairiki ?bear', 'かいりきベア'], ['ryo', 'ryo']];
/* 貼圖台詞是日文 */
const SAY = [['謝謝|感謝|多謝', 'ありがと'], ['早安|早上好', 'おはよう'], ['晚安', 'おやすみ'], ['對不起|抱歉|不好意思', 'ごめん'], ['加油|努力', 'がんば'], ['wonderhoy|哇多厚一?|わんだほい', 'わんだほ'], ['辛苦了', 'おつかれ'], ['恭喜', 'おめでとう'], ['你好|哈囉', 'こんにち'], ['拜託|請多指教|多多指教', 'よろしく'], ['生日快樂', 'お誕生日'], ['太棒了|好厲害|厲害', 'すごい'], ['喜歡', '好き'], ['等一下|等等', '待っ']];
/* 教學：玩家的說法 → 問題標題裡的字（只比標題，不比內文）。前面的先配 */
const TUT = [['綠券.*粉券|粉券.*綠券', '什麼是綠券|什麼是粉券'], ['綠貼紙.*粉貼紙', '什麼是綠貼紙|什麼是粉貼紙'], ['cfes.*bfes|bfes.*cfes|七彩慶典.*絢爛慶典|絢爛慶典.*七彩慶典', '什麼是七彩慶典|什麼是絢爛慶典'], ['免費.*付費.*水晶|付費.*免費.*水晶|有償.*[無免]償?|免費水晶', '免費和有償水晶'],
  ['wl.*(?:配隊|隊伍|組隊)|world ?link.*(?:配隊|隊伍|組隊)', 'World Link 怎麼配隊伍'], ['終章', '終章'], ['isv|實效值?|時效值?|倍率(?=怎|是|的?算|$| )|\\d(?:\\.\\d)?倍', '什麼是倍率'], ['排位.*(?:獎勵|報酬)', '排位賽報酬'], ['排位賽?|rank ?match|ランクマ(?:ッチ)?', '排位賽是什麼'], ['流速|判定(?=怎|設定|調|$| )', '流速跟判定'], ['報班', '報班規則'], ['衝榜.*配置|怎麼衝榜|衝榜(?:攻略|教學|怎麼)?|怎麼打榜|打榜(?:攻略|教學|怎麼)?', '跑活的最佳配置'],
  ['野房', '野房須知'], ['車隊', '車隊是什麼'], ['跑者', '跑者是什麼'], ['推車', '推車是什麼'], ['推隊', '推隊的基本'], ['共跑', '共跑群和車隊'], ['炸房|跳車', '什麼是炸房'], ['控分', '什麼是控分'], ['拍蝦', '什麼是拍蝦'], ['效益曲|效率曲', '效益曲 vs 效率曲'], ['周回', '周回是什麼|周回提升'], ['時速', '計算時速'], ['活動 ?p(?:怎|是|$)', '活動怎麼玩'],
  ['綜合力(?:怎|是|$)|怎麼變強|變強', '怎麼變強'], ['專精', '什麼是專精'], ['技能等級|技能.*(?:升|等級)', '什麼是技能等級'], ['技能.*譜', '什麼是技能升級譜'], ['卡面技能|技能種類', '卡面技能種類'], ['活動加成', '什麼是活動加成'], ['角色等級', '角色等級養成|什麼是角色等級'], ['娃娃?(?:加成)?|玩偶加成', '什麼是娃|MySekai 娃娃'], ['無框畫|畫布', 'MySekai 畫布'], ['種子', '什麼是種子'], ['水滴', '什麼是水滴'], ['樹', '什麼是樹'], ['對話(?=怎|$| )|刷對話', '刷烤森家具對話'], ['音符', '什麼是音符'],
  ['綠券', '什麼是綠券'], ['粉券', '什麼是粉券'], ['綠貼紙', '什麼是綠貼紙'], ['粉貼紙', '什麼是粉貼紙'], ['保底|天井', '天井是幾抽'], ['cfes|七彩慶典', '什麼是七彩慶典'], ['bfes|絢爛慶典', '什麼是絢爛慶典'], ['應援活動', '什麼是應援活動'], ['私車', '什麼是私車'], ['烤森|豆森|my ?sekai', '什麼是烤森'], ['單裝', '什麼是單裝'], ['雙開', '什麼是雙開'], ['s6', '什麼是 S6|S6 倍率建議|如何搶 S6'], ['l1', '什麼是 L1'], ['p1', '什麼是 P1'], ['色緞', '什麼是色緞'], ['色牌', '什麼是色牌'], ['anvo', 'anvo'], ['auto|自動(?:打歌)?', '什麼是自動'], ['fever', 'FEVER'], ['彩譜|apd', '什麼是彩譜'], ['world ?link|wl', '什麼是 World Link'],
  ['魔王曲', '魔王曲'], ['練習(?!譜)', '初心者練習'], ['體力|火(?=怎|$| )|live ?bonus', '火（LIVE BONUS）|什麼是火'], ['區域道具', '什麼是區域道具'], ['轉換機', '什麼是轉換機'], ['付費池|有償池', '什麼是付費池'], ['月卡', '什麼是月卡'], ['官網儲值|儲值', '什麼是官網儲值'], ['刷隊長|隊長次數', '什麼是刷隊長'], ['資源分配|資源', '資源分配'], ['新手教學|怎麼玩|遊戲在玩什麼|這個?遊戲|世界計畫|pjsk|プロセカ', '這個遊戲在玩什麼'], ['該抽(?:哪|什麼)|要不要抽', '現在該抽哪個池|該抽哪種池'], ['挑戰 ?live', '什麼是挑戰 LIVE'], ['名片', '名片'], ['生日卡', '什麼是生日卡'], ['歌單', '什麼是歌單'], ['招募', '招募是什麼'], ['水晶(?:.*(?:賺|存|該))', '水晶該存'], ['分數', '分數是怎麼算']];

/* ---------- 一句話 ---------- */
class Say2 {
  constructor(k, raw) { this.k = k; this.raw = raw; this.s = ' ' + k.fold(raw).replace(/\s+/g, ' ').trim() + ' '; this.full = this.s.replace(/ /g, ''); }
  has(src) { return this.k.re(src).test(this.full); }
  hit(src) { return this.k.re(src).exec(this.full); }
  in(src) { return this.k.re(src).test(this.s); }
  eat(src, f) { const m = this.k.re(src).exec(this.s); if (!m || (f && f(m) === false)) return null; this.s = this.s.slice(0, m.index) + ' ' + this.s.slice(m.index + m[0].length); return m; }
  /* 把 src 與沒意思的字拿掉後還剩什麼 */
  rest(src) { let t = this.s; if (src) t = t.replace(this.k.re(src, 'g'), ' '); return t.replace(this.k.re(FILL, 'g'), ' ').replace(/\s+/g, ' ').trim(); }
  only(src) { return !this.rest(src); }
  name() { return this.rest('') ? this.k.key(this.s.replace(this.k.re(FILL2, 'g'), ' ')) : ''; }
}
const TW_ZONES = ['upcoming', 'gachas', 'saving'];
const J = (...l) => ({ jobs: l.map(x => (typeof x === 'string' ? { chart: x } : x)) }), Z = z => ({ chart: 'zone', zone: z });

/* 任何輸入都不可讓整則失敗。站上資料讀不到或太久沒回應時，說明原因並給重試，不交給 AI：AI 查的是同一批檔，多半也查不到，額度等於白扣 */
const LIMIT = 8000, MINOR = /t2s-chars|song-en/;
export async function answer(env, text, o) {
  const E = Object.create(env || null); E._down = []; E._built = {}; o = o || {}; let t = 0, r;
  const late = new Promise(ok => { t = setTimeout(() => { stuck(LIMIT / 2); ok({ late: 1 }); }, o.limit || LIMIT); });
  try { r = await Promise.race([run(E, text, o), late]); } catch (e) { console.error('hi query', e && e.message); r = { ai: true, hint: '' }; } finally { clearTimeout(t); }
  const lost = E._down.some(f => !MINOR.test(f));
  if (r.late || (r.ai && lost)) return { specs: [downSpec(text, o.now || Date.now())] };
  if (lost && r.specs) r.specs.forEach(s => { s.foot = '部分站上資料暫時讀不到，內容可能不完整。' + (s.foot || ''); });
  return r;
}
function downSpec(text, now) {
  const c = '/' + String(text).normalize('NFKC').replace(/^\s*\/\s*/, '').replace(/\s+/g, ' ').trim(), d = new Date(now + TZ).toISOString();
  return { kind: 'note', title: '暫時查不到', sub: '', at: d.slice(0, 16).replace('T', ' ').replace(/-/g, '/') + '（台灣時間）', blocks: [{ t: 'empty', a: '站上資料暫時讀不到', b: '請稍後再試一次。這次沒有使用 AI 額度。', c: 21 }], next: [c.length <= 60 && c.length > 1 ? ['再試一次', c] : null, ['目錄', '/目錄']].filter(Boolean), _t: 'down', _rows: [], _total: 0 };
}
async function run(env, text, { jp, now = Date.now() }) {
  const c = parseCommand(text); if (!c) return { ai: true, hint: '' };
  if (jp == null) jp = /日服(?!先行|有|才)|(?:^|[\s/])jp(?:\s|$)/i.test(String(text).normalize('NFKC'));
  if (c.help || c.error) return c;
  const raw0 = String(text).normalize('NFKC').replace(/^\s*\/\s*/, '').replace(/\s+/g, ' ').trim(); if (raw0.length > 80) return { ai: true, hint: '' };
  if (/日服/.test(raw0) && /[台臺]服/.test(raw0)) return { ai: true, hint: '' };
  let page = 1; const raw = raw0.replace(/第\s*(\d{1,2})\s*[頁页]/, (_, n) => { page = Math.max(1, +n); return ' '; }).replace(/日服(?!先行|有|才)|[台臺]服(?!還|没|沒|未|实|實)|\bjp\b|\btw\b/gi, ' ')
    .replace(/(.)[\s,，]*(?:全部|通通|都|全)*(?:幫我)?(?:排|列|秀|找|顯示|显示)(?:出来|出來)(?:給我看|给我看|看看)?\s*$/, '$1').replace(/([^お]|^)誕生日/g, '$1生日').replace(/\s+/g, ' ').trim();   // 「全部排出來」只是要清單
  const k = await kit(env), Q = new Say2(k, raw.replace(/[?？!！。~～]+$/, '')), at = new Date(now + TZ).toISOString();
  const X = { env, k, Q, jp, now, page, raw, today: at.slice(0, 10), V: null, cmd: '/' + raw + (jp ? ' 日服' : '') };
  X.V = view(X); X.cur = async () => X._cur || (X._cur = await period(X));
  if (c.jobs) return (await onlyTw(X, c)) || (await checkJobs(X, c)) || c;
  const r = (await topic(X, c)) || (await ahead(X)) || (await plan(X)); if (r && !r.ai) return (await onlyTw(X, r)) || tidy(X, r);
  return { ai: true, hint: await hint(X) };
}
/* 接下來的活動、卡池與存石只有台服資料：查日服時不可以畫成台服的 */
async function onlyTw(X, r) {
  const z = X.jp && (r.jobs || []).find(j => j.chart === 'zone' && TW_ZONES.includes(j.zone)); if (!z) return null;
  const more = r.jobs.filter(j => !(j.chart === 'zone' && TW_ZONES.includes(j.zone))), s = await S(z.zone === 'upcoming' ? X.V.events({ next: 1 }, { title: '接下來的活動' }) : z.zone === 'gachas' ? X.V.gachas({ next: 1 }, { title: '接下來的卡池' }) : X.V.none('存石時間表只有台服資料', '日服還沒公布之後的卡池', [['台服存石時間表', '/存石時間表', 1], ['日服現在的卡池', '/現在卡池']]));
  return more.length ? Object.assign({ jobs: more }, s) : s;
}
/* 「未來」是初音的簡稱，也是時間。後面接「會、要、有、新、限定、幾星」就是時間：找還沒上線的卡或歌。
   只有「未來」「未來的歌」「未來的卡」兩種都說得通，給候選。「以後、即將」沒有這個問題 */
async function ahead(X) {
  const { k, V, raw } = X, f = k.fold(raw).replace(/\s/g, ''), re = s => k.re(s); if (re('初音|miku|ミク').test(f)) return null;
  if (re('^未來(?:的?(?:歌曲?|曲子?|卡片?|卡面))?$').test(f)) {
    const song = re('歌|曲').test(f), card = re('卡').test(f), a = '初音未來';
    return S(V.ask(raw, [song ? ['', a + '的歌', '角色', '/' + a + '的歌'] : card ? ['', a + '的卡', '角色', '/' + a + '的卡'] : ['', a, '角色', '/角色 ' + a], song ? ['', '還沒上線的歌', '時間', '/未上線的歌'] : card ? ['', '還沒上線的卡', '時間', '/未上線的卡'] : ['', '接下來的活動', '時間', '/接下來的活動']]));
  }
  const m = re('^(未來|以後|之後|往後|接下來|即將|快要)((?:的|會|要|有|能|可以|推出|上線|登場|實裝|開放|出|新增?|哪些|什麼)*)').exec(f); if (!m) return null;
  const rest = f.slice(m[0].length), star = '(?:限定|[1-4一二三四][星★]|[星★][1-4])';
  if (re('活動|池|招募|fes|慶典|箱|live|演唱|行程|生日|紀念日|家具|服裝|髮型|貼圖|劇情|主角|加成|禮包|兌換').test(f) || !re('卡|歌|曲|' + star).test(rest)) return null;
  if (m[1] === k.fold('未來') && !re('會|要|有|新|出|上線|推出|登場|實裝').test(m[2]) && !re('^' + star).test(rest)) return null;
  X.ahead = 1; X.Q = new Say2(k, rest); return (await table(X)) || { ai: true };
}
/* 期數與段位存不存在，畫之前先看：沒有的給說明，不要送去瀏覽器才失敗 */
const TIERS = [100, 200, 300, 400, 500, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 10000, 20000, 30000, 40000, 50000, 100000];
async function checkJobs(X, c) {
  const j = c.jobs[0], t = c.jobs.find(x => x.chart === 'borderline' && x.tier && !TIERS.includes(x.tier)); if (!j.event_id && !t) return null;
  try {
    const C = await X.cur(); if (t && !j.event_id) return !/t/i.test(X.raw) && C.rows.some(r => r.id === t.tier) ? S(t.tier < C.cur ? X.V.borders([t.tier]) : X.V.noBorder(t.tier)) : S(noTier(X, t.tier));
    if (!C.cur || C.rows.some(r => r.id === j.event_id && r.id <= C.cur)) return null; return S(C.rows.some(r => r.id === j.event_id) ? X.V.noBorder(j.event_id) : X.V.noEvent(j.event_id));
  } catch (e) { return null; }
}
const noTier = (X, n) => X.V.none('沒有 T' + n + ' 的榜線', '有紀錄的段位：T100～T500、T1000～T5000、T10000 以上的整數段位', [['T100', '/榜線 100'], ['T1000', '/榜線 1000'], ['全部榜線', '/榜線']]);
/* 兩服與期數補到 job 上；空的不算 */
function tidy(X, r) {
  if (r.jobs) r.jobs.forEach(j => { if (X.jp) j.server = 'jp'; if (X.page > 1 && !j.page && j.chart !== 'zone') j.page = X.page; });
  if (r.specs) { r.specs = r.specs.filter(Boolean).slice(0, 4); if (!r.specs.length) delete r.specs; }
  return r.jobs || r.specs || r.ai || r.help || r.error ? r : { ai: true, hint: '' };
}
/* 現在是第幾期。期數不連續（台服沒有 186），上一期＝比現在小的最大一期 */
async function period(X) {
  const { rows } = await select(X.env, 'events', { server: X.jp ? 'jp' : 'tw', now: X.now }), t = rows.filter(r => r.status !== '預測').sort((a, b) => a.id - b.id), on = t.filter(r => r.status === '進行中').pop(), past = t.filter(r => r.status === '已結束').pop();
  const cur = (on || past || {}).id || 0, low = t.filter(r => r.id < cur).map(r => r.id).reverse(), up = rows.filter(r => r.id > cur).map(r => r.id).sort((a, b) => a - b);
  return { cur, rows, prev: low[0] || 0, prev2: low[1] || 0, low, next: up[0] || 0, up };
}
/* 句子裡說的是哪一期 → 期數；沒說回 0。挖掉那幾個字 */
async function evRef(X) {
  const Q = X.Q; let id = 0;
  Q.eat('第? ?(\\d{1,3}) ?期|# ?(\\d{1,3})(?!\\d)|event ?(\\d{1,3})', m => { id = +(m[1] || m[2] || m[3]); }); if (id) return id;
  const C = await X.cur();
  if (Q.eat('最新一?期(?:活動)?')) return C.cur; if (Q.eat('上上一?期(?:活動)?|上上一?[個次]活動')) return C.prev2; if (Q.eat('倒數第 ?(' + NUM + ') ?期', m => { id = C.low[zhNum(m[1]) - 1] || 0; }) && id) return id;
  if (Q.eat('上一?期(?:活動)?|上一?[個次]活動|前一期')) return C.prev; if (Q.eat('下下一?期(?:活動)?|下下一?[個次]活動')) return C.up[1] || 0; if (Q.eat('下一?[期次個]活動|下一?期|次のイベント')) return C.next; if (Q.eat('這一?期(?:活動)?|本期(?:活動)?|當期(?:活動)?|這次活動|這個活動')) return C.cur;
  return 0;
}
async function hint(X) {
  const c = X.k.chars(X.Q.k.fold(X.raw)), l = c.ids.slice(0, 4).map(i => '角色 ' + i + ' ' + charName(i)), m = /第?\s*(\d{1,3})\s*期/.exec(X.raw); if (m) l.push('活動 ' + m[1]);
  try { const n = await named(X, X.raw); n.slice(0, 2).forEach(x => l.push({ song: '歌曲', event: '活動', card: '卡片', gacha: '卡池', fix: '家具' }[x.t] + ' ' + x.id + ' ' + x.n)); } catch (e) {}
  return l.join('；').slice(0, 200);
}

/* ---------- 名稱 ---------- */
/* 整串就是某個名稱 → [{t,id,n}]。羅馬拼音只比歌 */
async function named(X, s) {
  const I = await index(X.env, X.k, X.now), q = X.k.key(s); if (!q) return [];
  const l = I.map.get(q); if (l) return l;
  const r = /^[a-z0-9]{5,}$/.test(q) ? I.rom.get(loose(q)) : 0; if (r) return [{ t: 'song', id: r, n: (I.S.find(x => x.id === r) || {}).title }];
  return [];
}
/* 全名後面多一截的（ヒバナ → ヒバナ -Reloaded-）：開頭相同而且只有一首才算 */
async function guess(X, s) { const l = await named(X, s); if (l.length) return l; const I = await index(X.env, X.k, X.now), q = X.k.key(s); if (q.length < 2) return []; const m = new Map(); for (const [n, v] of I.map) if (n.startsWith(q)) v.forEach(x => { if (x.t === 'song') m.set(x.id, x); }); return m.size === 1 ? [...m.values()] : []; }
const ORDER = ['song', 'event', 'card', 'gacha', 'fix'];
const first = l => ORDER.map(t => l.filter(x => x.t === t)).find(x => x.length) || [];
/* 名稱後面常接的字：接了就看那一面 */
const TAIL = '(?:的)?(?:(?:紫譜|紅譜|彩譜|master|expert|append|mas|ma|ex|apd)? ?(?:是|有)?(?:幾級|幾等|多難|等級|難度|定數|級數)|bpm|物量|音符數?|幾個音符|多長|長度|是?誰的歌|(?:有)?幾個|譜面|作曲家?|誰作曲|誰唱的?|誰寫的|封面|歌曲資料|資料|詳情|活動卡片?|卡片|的?卡|卡池|劇情|排名獎勵|獎勵|榜線|加成|什麼時候|何時|技能|綜合力|素材|怎麼做|尺寸|是什麼歌|是哪一?期|哪一?期|紫譜|紅譜|彩譜|master|expert|append|apd|歌曲|這首歌|這張卡|多少|幾分鐘|活動|招募|家具|歌|卡|曲)$';
async function byName(X) {
  const { k, V, raw } = X, full = raw.replace(/^(?:歌曲|歌|卡片|卡|活動|卡池|家具)\s+/, '');
  let l = await named(X, raw), tail = ''; if (!l.length && full !== raw) l = await named(X, full);
  let t = k.fold(raw).trim();
  for (let n = 0; !l.length && n < 3; n++) { const m = k.re(TAIL).exec(t); if (!m || !m.index) break; tail = m[0] + tail; t = t.slice(0, m.index).trim(); if (k.key(t).length < 2 && !/[ぁ-んァ-ヶ]/.test(t)) break; l = await named(X, t); }
  const self = k.chars(k.fold(tail ? t : raw)); if (tail && (self.ids.length && !self.rest || UNITS.some(u => k.re('^(?:' + u[2] + ')$').test(t)) || MAKER.some(m => k.re('^(?:' + m[0] + ')$').test(t)))) return null;   // 「miku的歌」是角色，不是叫 Miku 的歌
  if (!l.length) return null;
  const want = k.re('活動').test(tail) ? 'event' : k.re('招募|池').test(tail) ? 'gacha' : k.re('家具|素材|尺寸|怎麼做').test(tail) ? 'fix' : k.re('技能|卡').test(tail) ? 'card' : ''; let g = want ? l.filter(x => x.t === want) : []; if (!g.length) g = first(l);
  const id = g[0].id, T = g[0].t; if (want === 'card' && T !== 'card' && T !== 'event' || want === 'gacha' && T !== 'gacha' && T !== 'event') return null; if (tail && k.key(tail) && T !== 'event' && k.re('劇情|獎勵|榜線|加成').test(tail)) return null;
  if (T === 'event') { if (k.re('活動卡|卡').test(tail)) return S(await V.cardsOf(id)); if (k.re('劇情').test(tail)) return S(await V.story(id)); if (k.re('獎勵').test(tail)) return S(await V.rewards(id, 0)); if (k.re('榜線').test(tail)) return S(await V.borders([id])); return S(await V.event(id)); }
  if (T === 'song') return S(...(g.length > 1 && g.length <= 24 ? [await V.songs({ id: g.map(x => x.id) }, { title: '同名的歌' })] : [await V.song(id)]));
  if (T === 'card') return S(g.length > 1 ? await V.cards({ id: g.map(x => x.id) }, { title: '同名的卡片' }) : await V.card(id));
  if (T === 'gacha') return S(await V.pool(id)); return S(g.length > 1 ? await V.fixtures({ id: g.map(x => x.id) }, { title: g[0].n }) : await V.fix(id));
}
const S = async (...l) => { l = (await Promise.all(l)).filter(Boolean); return l.length ? { specs: l } : null; };

/* ---------- 指令名稱＋參數（parseCommand 認出的 topic） ---------- */
async function topic(X, c) {
  if (!c.topic) return null; const { V, k } = X, arg = String(c.arg || '').replace(/第\s*\d{1,2}\s*[頁页]/, '').trim(), f = k.fold(arg), ch = k.chars(f), id = /^(?:#|id ?)?(\d{1,8})$/.exec(f), n = id ? +id[1] : 0, C = c.topic, one = ch.ids.length === 1 && !ch.rest;
  const ev = async () => { if (n) return n; const Q0 = X.Q; X.Q = new Say2(k, arg); const e = await evRef(X), clean = X.Q.only('活動'); X.Q = Q0; return clean ? e : 0; }, unit = UNITS.find(u => k.re('^(?:' + u[2] + ')$').test(f));
  if (/\d+\s*期/.test(X.raw) && !n && !/^(evinfo|story|evshop|evsong)$/.test(C)) return null;   // 期數不可默默丟掉
  const evn = async () => (await ev()) || +((/(\d{1,3})\s*期/.exec(X.raw) || [])[1] || 0);
  switch (C) {
    case 'today': return arg ? null : S(await V.today());
    case 'menu': return { help: true };
    case 'song': { if (n) return S((await V.song(n)) || V.none('沒有 ' + n + ' 號的歌', '歌曲編號可以在歌曲清單的圖上看到')); const l = arg ? (await named(X, arg)).filter(x => x.t === 'song') : []; return l.length ? S(await V.song(l[0].id)) : null; }
    case 'card': { if (n) return S((await V.card(n)) || V.none('沒有 ' + n + ' 號的卡', '卡片編號可以在卡片清單的圖上看到')); const l = arg ? (await named(X, arg)).filter(x => x.t === 'card') : []; return l.length ? S(await V.card(l[0].id)) : null; }
    case 'evinfo': { const e = await evn(); if (e) return S((await V.event(e)) || V.noEvent(e)); const l = arg ? (await named(X, arg)).filter(x => x.t === 'event') : []; return l.length ? S(await V.event(l[0].id)) : null; }
    case 'pool': { const od = /^(\d{1,5})\s*的?(?:机率|几率|概率)$/.exec(f); if (od) return J({ chart: 'odds', arg: od[1] }); if (n) return S((await V.pool(n)) || V.none('沒有 ' + n + ' 號的卡池', '站上的卡池資料從 2025 年底開始')); if (!arg) return S(await V.gachas({ now: 1 })); const l = (await named(X, arg)).filter(x => x.t === 'gacha'); return l.length ? S(await V.pool(l[0].id)) : null; }
    case 'fix': { if (ch.ids.length && !ch.rest) return null; if (n) return S((await V.fix(n)) || V.none('沒有 ' + n + ' 號的家具', '')); const l = arg ? (await named(X, arg)).filter(x => x.t === 'fix') : []; if (l.length === 1) return S(V.fix(l[0].id)); const w = k.key(arg); return arg && w ? S((await V.fixtures({ mat: w }, {})) || (await V.fixtures({ name: w }, {}))) : null; }
    case 'shop': X.shopAsk = 1; return arg ? S(V.shop(k.key(arg))) : S(V.shop(''));
    case 'odds': if (n) return J({ chart: 'odds', arg: String(n) }); { const l = arg ? (await named(X, arg)).filter(x => x.t === 'gacha') : []; return l.length ? J({ chart: 'odds', arg: String(l[0].id) }) : arg ? null : J('odds'); }
    case 'evshop': case 'evsong': { const e = await evn(); return e ? J({ chart: C, event_id: e }) : arg ? null : J(C); }
    case 'char': return one ? S(await V.char(ch.ids[0])) : ch.ids.length && !ch.rest ? S(...await Promise.all(ch.ids.slice(0, 3).map(i => V.char(i)))) : unit ? S(await V.unit(unit)) : arg ? null : S(await V.roster());
    case 'unit': return unit ? S(await V.unit(unit)) : arg ? null : S(await V.roster());
    case 'profile': return one ? J({ chart: 'profile', arg: charName(ch.ids[0]) }) : unit ? J({ chart: 'profile', arg: unit[1] }) : arg ? null : S(await V.roster());
    case 'bday': { if (one) return S(await V.bday(ch.ids[0])); const m = /^(\d{1,2}|[一二三四五六七八九十]+)月(?:份)?$/.exec(f); return m && zhNum(m[1]) <= 12 ? S(await V.bdayMonth(zhNum(m[1]))) : null; }
    case 'nextup': return one ? S(await V.nextup(ch.ids[0])) : arg ? null : J(Z('upcoming'));
    case 'cmission': return one ? J({ chart: C, arg: charName(ch.ids[0]) }) : arg ? null : J(C);
    case 'mycards': { const w = k.re('缺').test(f) ? '缺卡' : ''; return !arg || w ? J(w ? { chart: C, arg: w } : C) : null; }
    case 'cmp': return arg ? compare(X, arg) : S(V.none('要比較哪兩個？', '接兩個角色、兩張卡、兩首歌或兩期活動，例如 /比較 宵崎奏 朝比奈真冬', [['奏與真冬', '/比較 宵崎奏 朝比奈真冬']]));
    case 'grow': { const g = grow(X, c.word || '', f); if (arg || !k.re('^專精$').test(Q0(X))) return g; const t = await V.tutorials(['什麼是專精'], X.raw); return t ? { specs: [t], jobs: g.jobs } : g; }
    case 'fires': { if (!arg) return J(C); if (n) return J({ chart: C, arg: String(n) }); const l = (await named(X, arg)).filter(x => x.t === 'song'); return l.length ? J({ chart: C, arg: String(l[0].id) }) : null; }
    case 'songrank': { const d = arg && DIFF.find(d => k.re('^(?:' + d[1] + ')$').test(f)); return d ? J({ chart: C, arg: d[0].toUpperCase() }) : arg ? null : J(C, Z('evrate')); }
    case 'areaup': return areaup(X, f, ch);
    case 'crank': { const m = /^(\d{1,3})(?:\D{1,3}(\d{1,3}))?$/.exec(f); return m ? J(Object.assign({ chart: C }, m[2] ? { from: +m[1], to: +m[2] } : { from: 1, to: +m[1] })) : null; }
    case 'lvdist': return arg ? null : S(await V.lvdist());
    case 'wall': { const m = /^(\d{1,2})(\.\d)?$/.exec(f); return m ? S(await V.wall(m[2] || k.re('定數').test(X.raw) ? { c: { min: +f, max: m[2] ? +f : +f + .9 } } : { lv: { min: +m[1], max: +m[1] } })) : arg ? null : S(await V.lvdist()); }
    case 'skill': return arg ? null : S(await V.cards({ _sk: { 判: 'judge', 奶: 'heal', 分: 'score' }[c.word[0]] || 'judge' }, {}));
    case 'cal': if (!arg) return S(await V.fortnight()); return null;
    case 'story': if (n) return S((await V.story(n)) || V.noEvent(n)); { const e = await evn(); return e && k.re('^(?:活動)?(?:劇情|故事)').test(X.Q.full) ? S((await V.story(e)) || V.noEvent(e)) : null; }
  }
  return null;
}
function grow(X, word, f) {
  const k = X.k, w = X.Q.full, kind = k.re('技能').test(w) ? 'skill' : k.re('專精').test(w) ? 'master' : k.re('等級|練到|滿等|練等').test(w) ? 'level' : k.re('劇情|前後篇').test(w) ? 'episode' : 'all', r = /([1-4一二三四])(?:星|★|\*)|(?:星|★|\*)([1-4])/.exec(f || w), j = { chart: 'grow', arg: kind };
  if (r) j.rar = zhNum(r[1] || r[2]); else if (k.re('生日').test(w)) j.rar = 9; return J(j);
}
/* 區域道具 對象 起 迄。只有對象與等級都認得才算 */
function areaup(X, f, ch) {
  if (!f) return J(Z('area')); const { k } = X; let t = ch.rest, a = ch.ids.length === 1 ? charName(ch.ids[0]) : '', lo = 0, hi = 0;
  if (!a) { const u = UNITS.find(u => k.re('(?:^| )(?:' + u[2] + ')(?: |$)').test(' ' + t + ' ')); if (u) { a = u[1]; t = t.replace(k.re(u[2]), ' '); } else { const b = ATTR.find(b => k.re('(?:' + b[1] + ')').test(t)); if (b) { a = b[0].slice(0, 2); t = t.replace(k.re('(?:' + b[1] + ')(?:屬性?)?'), ' '); } } }
  t = t.replace(/(\d{1,2})\s*(?:级|等)?\s*(?:到|升到?|至|-|~|\s)\s*(\d{1,2})/, (_, x, y) => { lo = +x; hi = +y; return ' '; }); if (!hi) t = t.replace(/(?:升?到)?\s*(\d{1,2})(?=\s*(?:级|等|$))/, (_, y) => { lo = 0; hi = +y; return ' '; });
  if (!a || t.replace(k.re('(?:區域道具|道具|升級|升|級|等|素材|要|的|多少|什麼| )', 'g'), '')) return null; if (hi && !(lo >= 0 && lo < hi && hi <= 20)) return null;
  return J(Object.assign({ chart: 'areaup', arg: a }, hi ? { from: lo, to: hi } : {}));
}

/* ---------- 比較 ---------- */
const VSW = '(?:vs\\.?|對比|對上|跟|和|與|對|比|、|,|/| )';
/* 兩邊都要認得、而且是同一類才比 */
async function compare(X, arg) {
  arg = String(arg).replace(/(\S)\s+(?:比[較较]|[對对]比|pk)\s+(?=\S)/i, '$1 vs ');   // 「189期 比較 188期」
  const { k, V } = X, s = k.fold(arg).replace(k.re('^(?:比較|對比|pk)|(?:的)?(?:比較|對比|哪一?[個首張位]?(?:比較|更|歌|卡|較)?(?:難|強|多|好|高|快|長|久)?|誰的?(?:比較|更|較)?(?:多|強|高|四星多|卡多|卡片多|四星比較多)?|差多少|差在哪|差別|有什麼不同|不同|差異)$', 'g'), ' ').trim();
  const ch = k.chars(s); if (ch.ids.length === 2 && !ch.rest.replace(k.re('vs\\.?|跟|和|與|對|比|的|四星|4星|卡片?|張數|、|,|/|&| ', 'g'), '')) return S(await V.cmpChar(ch.ids[0], ch.ids[1]));
  const n = /^(?:第\s*)?(\d{1,4})(?:\s*期)?\s*(?:vs\.?|跟|和|与|对|比|、|,|\s)\s*(?:第\s*)?(\d{1,4})(?:\s*期)?(?:的?榜线)?$/.exec(s); if (n && +n[1] > 0 && +n[1] <= 400 && +n[2] <= 400 && (/期/.test(s) || +n[1] > 100)) return S(await V.cmpEvent(+n[1], +n[2]));
  if (n && +n[1] > 400 && +n[2] > 400) return S(await V.cmpCard(+n[1], +n[2]));
  const m2 = /^(卡片?|歌曲?)\s*#?(\d{1,5})\s*(?:vs\.?|跟|和|与|对|比|、|,|\s)\s*(?:卡片?|歌曲?)?\s*#?(\d{1,5})$/.exec(s); if (m2) return S(m2[1][0] === '卡' ? V.cmpCard(+m2[2], +m2[3]) : V.cmpSong(+m2[2], +m2[3]));
  /* 名稱裡可能也有「和」「與」：每一個分隔的位置都試一次 */
  const re = k.re(VSW, 'g'), src = arg.normalize('NFKC'), fs = k.fold(src); if (fs.length !== src.length) return null;
  for (let m; (m = re.exec(fs));) {
    const strip = x => x.replace(k.re('(?:的)?(?:哪|誰|比較|差).*$'), ''), a = strip(fs.slice(0, m.index).trim()).replace(k.re('^比較'), ''), b = strip(fs.slice(m.index + m[0].length).trim()); if (!a || !b) continue;
    const [x, y] = await Promise.all([guess(X, a), guess(X, b)]); if (!x.length || !y.length) continue;
    for (const t of ORDER) { const p = x.find(z => z.t === t), q = y.find(z => z.t === t); if (p && q && p.id !== q.id) { if (t === 'song') return S(await V.cmpSong(p.id, q.id)); if (t === 'card') return S(await V.cmpCard(p.id, q.id)); if (t === 'event') return S(await V.cmpEvent(p.id, q.id)); } }
  }
  return null;
}

/* ---------- 白話 ---------- */
async function plan(X) {
  const { Q, k, V, raw } = X, f = Q.full; if (!f) return evOnly(X);
  if (Q.has('國際服|韓服|陸服|國服|簡中服|global')) return null;
  /* 招呼與亂打：給目錄不如交給 AI；「能做什麼」在 parseCommand 已經給目錄 */
  const solo = k.chars(Q.s); if (solo.ids.length && !solo.rest.replace(k.re(FILL + '|角色|成員|總覽|所有', 'g'), '')) return S(...await Promise.all(solo.ids.slice(0, 3).map(i => V.char(i))));
  const may = Object.keys(MAYBE).find(x => k.key(x) === k.key(raw)); if (may) return S(V.pick(raw, [{ t: 'char', id: MAYBE[may] }]));
  const u = UNITS.find(u => k.re('^(?:' + u[2] + ')$').test(f.replace(k.re('的?(?:團體|總覽|資料|介紹)$'), ''))); if (u) return S(await V.unit(u));
  const id = /^(?:id|编号)\s*(\d{1,5})$/.exec(Q.s.trim()); if (id) return S((await V.song(+id[1])) || (await V.card(+id[1])));
  if (/^(?:id|編號)/.test(raw)) return null; const no = /^(歌曲?|曲|卡片?|活動|卡池|家具)\s*#?\s*(\d{1,8})$/.exec(raw.replace(/动/g, '動')); if (no) { const n = +no[2], w = no[1][0] === '卡' && no[1][1] === '池' ? 'pool' : { 歌: 'song', 曲: 'song', 卡: 'card', 活: 'event', 家: 'fix' }[no[1][0]]; return S((await V[w](n)) || V.none('沒有 ' + n + ' 號的' + no[1], '編號可以在清單的圖上看到')); }
  if (k.re('^(?:你好|您好|哈囉|嗨|安安|hi|hello|謝謝你?|感謝|哈+|呵+|早安|午安|晚安|掰掰|再見|在嗎|test|測試|ok|好的?|嗯+|對|不是|笑死|xd+|lol|草|w+|無聊|晚點見)$') .test(f) || k.re('^(?:唱|播|放)(?!片)|模擬|十連|單抽|^抽卡$|翻譯|作文|寫(?:一|程式)|笑話|畫(?:一|張|隻)').test(f) || k.re('^$').test(f)) return null;   // 招呼：不要拿去比名稱
  if (/^\d{3,5}$/.test(raw) && raw !== '648') { const l = (await Promise.all([['event', 'events'], ['card', 'cards'], ['song', 'songs'], ['gacha', 'gachas']].map(async ([t, b]) => { const r = (await select(X.env, b, { server: jpOf(X), now: X.now, where: { id: +raw } })).rows[0]; return r && { t, id: r.id, n: r.name || r.title }; }))).filter(Boolean); return l.length ? S(V.pick(raw, l, '只打數字不知道是哪一種編號')) : null; }
  const tn = /^(活动加成|加成角色|加成|排名奖励|奖励|剧情|活动卡片?|活动歌曲|活动商店)\s*第?(\d{1,3})$/.exec(Q.s.trim()); if (tn) { X.Q = new Say2(k, tn[2] + '期' + tn[1]); X.raw = tn[2] + '期' + tn[1]; return plan(X); }
  if (/^第?\s*\d{1,3}\s*期$|^#\s*\d{1,3}$/.test(raw)) return evOnly(X);
  if (k.re('^(?:wonderhoy|哇多厚一?|わんだほー?い?!*)$').test(f)) return S(V.stamps([], 'わんだほ', {}));
  const ga = UNITS.find(u => k.re('^(?:' + u[2] + ')的?(?:大?門)(?:升級|要|需要|多少|什麼|哪些|素材|材料)*$').test(f)); if (ga) return J({ chart: 'gate', unit: ga[0] });
  /* 「某某的歌」：作曲家的名字裡常有の、に、的，要整串比 */
  const by = /^(?:作曲家?\s+(.{1,40})|(.{2,40}?)\s*(?:的|の|\s)\s*(?:歌曲?|曲子?|作品))$/.exec(raw); if (by) { const n = by[1] || by[2], c = k.chars(k.fold(n)), w = c.ids.length && !c.rest ? '' : await V.composer(k.key(n)); if (w) return S(V.songs({ composer: w }, {})); }
  if (/^\d{2}\.\d$/.test(raw)) return S(V.wall({ c: { min: +raw, max: +raw } }));
  const mk = MAKER.find(m => k.re('^(?:' + m[0] + ')$').test(f)); if (mk && !(await named(X, raw)).length) return S(V.songs({ composer: mk[1] }, {}));
  if (k.re('^(?:床|椅子?|桌子?|沙發|燈|櫃子?|地毯|地墊|植物|壁紙|柵欄|窗戶?|花|樹木)$').test(f)) return S(V.fixtures({ name: k.key(raw) }, {}));
  const mine = await personal(X); if (mine) return mine;
  const r = (await exact(X)) || (await ranks(X)) || (await fixed(X)); if (r) return r;
  if (Q.has('比較|對比|vs|pk|哪一?[個首張].*(?:難|強|多|好|高)|誰.*(?:多|強|高)|差別|差在哪|不同|差多少')) { const c = await compare(X, raw); if (c) return c; const t = await tutorial(X, true); return t || null; }   // 比較句兩邊認不全就交給 AI，不可只給一邊
  /* 「某素材在哪採」「某兌換所能換什麼」：前面那串要真的是素材或兌換所的名稱 */
  const dig = k.re('^(.{2,14}?)(?:要|可以|能)?(?:去|在)?(?:哪裡?|哪邊)(?:可以|能|才)?(?:採集?|挖|砍|撿|找|有)(?:得?到)?$').exec(f); if (dig && k.re(SKY).test(dig[1])) return J('weather'); if (dig && await V.fixtures({ mat: k.key(dig[1]) }, {})) return J(Z('gather'));
  const buy = k.re('^(.{2,16}?)(?:可以|能|可)?(?:兌換|換)(?:到)?(?:什麼|哪些|啥)(?:東西)?$').exec(f); if (buy) { const s = await V.shop(k.key(buy[1])); if (s) return S(s); }
  const how = Q.has('什麼是|是什麼(?!時候|歌|活動|卡|池)|怎麼|如何|為什麼|意思|說明|攻略|教學|禮儀|須知|有什麼用|怎樣|技巧|哪裡拿|怎麼拿'), def = Q.has('什麼是|是什麼(?!時候|歌|活動|卡|池)');
  if (how) { const t = await tutorial(X, true); if (t) return t; if (def) return byName(X); const g = /^(.{2,20}?)(?:要|可以|能)?(?:怎么|哪里|在哪里?|去哪里?)(?:拿|换|取得|获得|买|刷)$/.exec(f); if (g) { const w = k.key(g[1]), s = await V.shop(w); if (s) return S(s); if (k.re(SKY).test(g[1])) return J('weather'); if (await V.fixtures({ mat: w }, {})) return J(Z('gather')); } }
  return (await byName(X)) || (await again(X, table)) || (await again(X, tutorial, false)) || (await again(X, loosely));
}
const SKY = '^(?:天藍色海玻璃|月光石|雷光石|流星碎片|雪的結晶|太空零件|世界晶粒|蓬鬆的雲層|彩虹琉璃珠)$';   // 只在特定天氣出現的素材
const Q0 = X => X.Q.full;
const jpOf = X => (X.jp ? 'jp' : 'tw');
/* 每一關都從完整的句子開始：前一關挖掉的字要補回來 */
const again = (X, f, a) => { X.Q = new Say2(X.k, X.Q.raw); return f(X, a); };
/* 整串就是名稱：先於拆字，「群青讚歌」不可被切掉「歌」 */
async function exact(X) { const l = (await named(X, X.raw)).filter(x => x.t !== 'fix'); return l.length && X.k.key(X.raw).length > 1 ? byName(X) : null; }
async function evOnly(X) { const m = /(\d{1,3})\s*期|#\s*(\d{1,3})/.exec(X.raw), e = m ? +(m[1] || m[2]) : 0; return e ? S((await X.V.event(e)) || X.V.noEvent(e)) : null; }

/* 「我的…」：只有瀏覽器查得到，不可掉進一般查表 */
async function personal(X) {
  const { Q, k } = X; const s = Q.full.replace(k.re('幫我|給我|我想要?|我要|讓我|告訴我|我們', 'g'), ''); if (!k.re('我|自己').test(s)) return null;
  const h = x => k.re(x).test(s), only = x => !s.replace(k.re('我的?|自己的?|' + x + '|' + FILL, 'g'), ''), n = /第?(\d{1,3}|[一二三四五六七八九十]+)名/.exec(s);
  if (n && h('追|超過|贏|差') && only('第?(?:\\d{1,3}|[一二三四五六七八九十]+)名|追得?上?|超過|贏得?過?|差|離')) return J({ chart: 'vs', who2: String(zhNum(n[1])) });
  const L = [['會?掉出(?:前百|榜)?|被追上?|守得住|前百|掉', 'chase', '掉出|被追|守得住|會掉'], ['大門|門', 'gate', '大門'], ['b[2-4]\\d', 'b30', 'b[2-4]\\d'], ['還?要?跑?(?:多久|幾小時)|才能?|進前百|跑', Z('hours'), '(?:多久|幾小時)'], ['時速|速度', 'speed', '時速|速度'], ['今天|打|幾[場局把]|周回|跑', 'rounds', '幾[場局把]|周回'], ['走勢|曲線|分數', 'trace', '走勢|曲線'], ['停車|休息|時間', 'stops', '停車|休息'], ['作息', 'clock', '作息'],
    ['今天|得分|每日', 'daily', '每日|今天.*得分'], ['排名|名次|第幾|分數?|現在|排', 'me', '排名|名次|第幾|幾分|多少分|分數']];
  for (const [w, j, need] of L) if (h(need) && only(w)) return J(j);
  if (h('多遠|還差|離') && only('離|多遠|還差|差|t?\\d{2,6}|名|線|榜線|分數?|前百|百名')) return J('me');
  if (h('卡|收集率|四星|缺')) return only('卡片?|收集率|持卡|四星|4星|缺少?|沒有的?|缺|收集|限定') ? J(h('缺|沒有') ? { chart: 'mycards', arg: '缺卡' } : 'mycards') : { ai: true };
  if (h('隊伍|綜合力|水晶|推角|稱號|角色等級|檔案|等級|(?:ap|fc)|資料') && only('隊伍|綜合力|水晶|推角|稱號|角色等級|個人檔案|檔案|等級|全?ap|全?fc|資料|數')) return J('mine');
  return { ai: true };
}

/* 名次與段位 */
async function ranks(X) {
  const { Q, k, V } = X, full = Q.full, rk = '(\\d{1,3}|[一二三四五六七八九十]+)', songy = Q.has('歌|曲|譜|級|bpm|星|卡(?!位)');
  if (songy && !Q.has('榜線|周回|停車')) return null;
  const top = Q.hit('^(?:top|前) ?' + rk + '(?:名|位)?(?:的?(?:排名|排行|玩家|分數|幾分|多少分|是誰|有誰))?$'); if (top) { const n = zhNum(top[1]); if (n >= 1 && n <= 100) return J('top'); }
  if (Q.has('^(?:top|前百(?:排名|名)?|百名榜)$') || (Q.has('排行|排名|榜單') && Q.only('即時|排行榜?|排名|榜單|名次|玩家|最新'))) return J('top');
  if (Q.has('色[緞牌]') && Q.has('線|分|時速') && Q.only('色[緞牌]|線|分數?|時速|前[三五]')) return J('top');
  const s0 = Q.s, ev = await evRef(X), E = ev ? { event_id: ev } : {}, C = ev ? await X.cur() : null, past = ev && ev < C.cur, chartJ = o => J(Object.assign(o, ev && ev !== C.cur ? E : {}));
  /* 期數還原：這一段沒處理的話，後面的規則還要看得到 */
  const back = () => { X.ev = ev; Q.s = s0; return null; };
  if (ev && ev > C.cur && Q.has('榜線|t ?\\d{3,}|(?:百|千|萬)名') && !(Q.has('獎勵') && C.rows.some(x => x.id === ev && x._rw))) return S(C.rows.some(x => x.id === ev) ? V.noBorder(ev) : V.noEvent(ev));
  if (Q.has('百牌.*時速|時速.*百牌|時速.*進前百|(?:幾小時|多久).*(?:前百|百名|百牌)') && Q.only('進|前百|百牌|百名|才|時速|需要|跑|幾小時|小時|多久|名|每小時')) return J(Z('hours'));
  const rg = /^\s*(?:第|前)?\s*(\d{1,3})\s*名?\s*(?:到|至|~|-)\s*第?\s*(\d{1,3})\s*名\s*(?:的?(?:比较|周回|走势|情况))?\s*$/.exec(Q.s); if (rg) { const r = parseCommand('/e' + rg[1] + '-' + rg[2] + (ev && ev !== C.cur ? ' ' + ev : '')); if (r) return r; }
  const t9 = /^t ?(\d{1,2})$/.exec(full); if (t9 && +t9[1]) return chartJ({ chart: 'player', who: String(+t9[1]) });   // T10 就是第 10 名的分數
  /* 段位 */
  const tiers = []; let t = Q.s.replace(/(?<![a-z\d])t ?(\d{1,6})(?![\dkw万])/g, (_, n) => { tiers.push(+n); return ' '; }).replace(/(?:^|[^\d.a-z]|(?<![a-z])t ?)(\d{1,3}) ?([kw万])(?![a-z])(?:名|位)?/g, (_, n, u) => { tiers.push(n * (u === 'k' ? 1000 : 10000)); return ' '; }).replace(/第? ?(\d{3,6}) ?(?:名|位)/g, (_, n) => { tiers.push(+n); return ' '; }).replace(/(?:[第前] ?)?([一两二三五]?[百千万])(?:名|位)?(?=线|名|位|牌|奖| |预|时|分|要|的|会|现|多|几|得)/g, (_, n) => { const v = zhNum(n); if (v >= 100) tiers.push(v); return ' '; });
  if (!tiers.length && Q.has('前百|前一百') && Q.has('線|分數|多少分|幾分')) { tiers.push(100); t = t.replace(k.re('前一?百(?:名)?', 'g'), ' '); }
  if (tiers.some(n => n === 0 || n > 1000000)) return back();
  const left = w => !t.replace(k.re(w + '|' + FILL, 'g'), ''), BW = '榜線|榜缐|b[oa]rder|boder|分數線|檔線|ボーダー|線|牌|名|位|最後|幾分|分數?|多少分|截止|目前';
  const bord = Q.has('榜線|榜缐|b[oa]rder|boder|分數線|檔線|ボーダー|名線|牌線') || tiers.length > 0;
  if (Q.has('獎勵|報酬|獎品|能拿') && !Q.has('排位|挑戰|活動商店|任務')) {
    const rx = '(?:第|前|排名|t)? ?(\\d{1,6}|[一二三四五六七八九十]+) ?(?:名|位)?', r = tiers.length ? null : k.re(rx).exec(t), n = tiers[0] || (r ? zhNum(r[1]) : 0); let z = t; if (r) z = z.replace(k.re(rx), ' '); if (z.replace(k.re('排名|名次|活動|結算|獎勵|報酬|獎品|拿|' + BW + '|' + FILL, 'g'), '')) return back();
    return S(await V.rewards(ev || (await X.cur()).cur, n));
  }
  if (Q.has('歷史最高|最卷|歷代最高|史上最高') && left('歷史最高|史上最高|歷代最高|歷代|最卷|一期|期|活動|' + BW)) return J(Z('t100'));
  if (bord && Q.has('wl|world ?link') && left('wl|world ?link|章節|歷屆|' + BW)) return J(Z('wlborders'));
  const many = [...Q.k.fold(X.raw).matchAll(/(\d{1,3}) ?期/g)].map(x => +x[1]), prevToo = Q.has('跟|和|比') && k.re('上一?期').test(k.fold(X.raw));
  if (bord && (many.length > 1 || prevToo && many.length < 2)) { const C2 = await X.cur(), l = many.length > 1 ? many : [C2.cur, many[0] && many[0] !== C2.cur ? many[0] : C2.prev]; if (left('\\d{1,3} ?期|上一?期|比較?|如何|差|' + BW)) return many.length > 1 ? S(await V.borders(l)) : J('matrix'); return back(); }
  if (bord || Q.has('終線|結算')) {
    const tj = c => J(...(tiers.length ? tiers : [0]).slice(0, 4).map(n => Object.assign({ chart: c }, n ? { tier: n } : {}, ev && ev !== C.cur ? E : {})));
    const odd = tiers.find(n => !TIERS.includes(n)); if (odd && left('.*')) return left('時速|漲|預測|會到|走勢|曲線|歷屆|' + BW) ? S(noTier(X, odd)) : back();
    if (Q.has('時速|漲(?!到)|每小時')) return left('時速|漲(?:多快|幅|多少)?|每小時|速度|' + BW) ? J('borderspeed') : back();
    if (Q.has('預測|會到|漲到|終線|結算|最後會')) return left('預測|會到|漲到|終線|結算|最後會|最終|會|到|' + BW) && !past ? (tiers.length ? tj('borderline') : J('final')) : back();
    if (Q.has('歷屆|歷代|歷史|往期|以前|以往')) return left('歷屆|歷代|歷史|往期|以前|以往|' + BW) ? tj('history') : back();
    if (Q.has('比') && Q.has('期')) return back();
    if (tiers.length && tiers.every(n => n <= 100) && Q.has('周回|停車|作息|睡|幾[場局]')) { const c = Q.has('停車') ? 'stops' : Q.has('作息|睡') ? 'clock' : 'rounds'; if (left('周回|停車|作息|睡覺?|幾[場局]|打|跑')) return J(...tiers.map(n => ({ chart: c, who: String(n) }))); }
    if (!left('走勢|曲線|變化|的?t|差|距離?|' + BW)) return back();
    if (past) return S(await V.borders([ev]));
    return tiers.length ? tj('borderline') : J('border');
  }
  /* 玩家名次 */
  let s = Q.s.replace(/榜[首魁]|冠军/g, ' 第1名 ').replace(/榜([一二三四五六七八九十])/g, ' 第$1名 '); const R = []; s = s.replace(k.re('第? ?' + rk + ' ?(?:跟|和|與|vs|比|對|、|-) ?第? ?' + rk + ' ?(?:名|位)'), (m, a, b) => { const x = zhNum(a), y = zhNum(b); if (x >= 1 && x <= 100 && y >= 1 && y <= 100) { R.push(String(x), String(y)); return ' '; } return m; }); s = s.replace(k.re('(?:第|排名) ?' + rk + ' ?(?:名|位)?|' + rk + ' ?(?:名|位)', 'g'), (m, a, b) => { const n = zhNum(a || b); if (n >= 1 && n <= 100) { R.push(String(n)); return ' '; } return m; });
  const pair = /^\s*(\d{1,3})\s*(?:跟|和|与|vs|比|对|、|-)\s*(\d{1,3})(?=\D|$)/.exec(s); if (!R.length && pair && +pair[1] <= 100 && +pair[2] <= 100 && +pair[1] && +pair[2]) { R.push(String(+pair[1]), String(+pair[2])); s = s.slice(pair[0].length); }
  const l2 = w => !s.replace(k.re(w + '|玩家|跑者|分數?|' + FILL, 'g'), '');
  if (R.length === 2 && l2('差距?|vs|比較?|對比|對|快|贏|追得?上?|強|誰會|分差|時速|哪')) return chartJ({ chart: 'vs', who: R[0], who2: R[1] });
  if (R.length) {
    const M = [['stops', '停車|休息|斷車|停|多久|多長|時間', '停車|休息|斷車'], ['clock', '睡覺?|作息|幾點|時間|跑|起床', '睡|作息|幾點'], ['speed', '時速|速度|多快|跑', '時速|速度|多快'], ['rounds', '周回|週回|幾[場局把]|場數|局數|打|今天|跑', '周回|週回|幾[場局把]|場數|局數'], ['trace', '走勢|曲線|變化|歷程', '走勢|曲線|變化'], ['chase', '追趕|追|前後|差距|分差|被|上', '追|前後|差距|分差'], ['daily', '每日|每天|今天|得分|昨天', '每日|每天|今天'], ['games', '平均|單局|場均|一局', '單局|場均|一局'], ['player', '是誰|誰|榜|現在|今天|總覽|狀況|排名', '']];
    for (const [c, w, need] of M) if ((!need || Q.has(need)) && l2(w)) return J(...R.slice(0, 4).map(who => Object.assign({ chart: c, who }, ev && ev !== C.cur ? E : {})));
    return back();
  }
  const FX = [['誰.*前(?:十|百|\\d+)|前(?:十|百|\\d+)名?.*誰', '前|十|百|\\d+|排名|名', 'top'], ['誰.*(?:睡|停車|休息|掛|停了|在跑|在線)', '前百|睡覺?|停車|休息|掛|停|在跑|在線|跑|線', 'online'], ['誰.*(?:慢下來|加速|變快|變慢|在衝)', '慢下來|加速|變快|變慢|衝|前百', 'heatup'], ['(?:誰|哪位).*(?:快|時速)|時速榜|時速排行|時速最高', '前百|跑得?|最|快|時速|榜|排行|高|玩家|人', 'speedtop'], ['咬.*緊|最接近|差最少|卡位', '咬得?很?|最|緊|接近|差|少|名次|卡位', 'gap'],
    ['(?:幾小時|多久)', '跑|幾小時|多久|進|前百|百牌|百名|才|時速|需要|小時|多少時速|名', Z('hours')]];
  for (const [r, w, j] of FX) if (Q.has(r) && Q.only(w)) return J(j);
  return back();
}

/* 固定題目：有現成的圖。句子去掉題目與虛字之後要剛好沒有剩 */
const FIXED = [
  ['fes.*(?:什麼時候|何時)|(?:什麼時候|下一?[個次]|下次|未來|今年|明年).*(?:fes|慶典)|(?:fes|慶典)(?:池|卡池|招募)', '下一?[個次]|下次|未來|今年|明年|colorful ?|bloom ?|[cb]?fes(?:tival)?|七彩|絢爛|慶典|池|卡池|招募|開|時間', X => gfes(X)],
  ['限定.*(?:什麼時候|何時)|下一?[個次]限定', '下一?[個次]|下次|限定|池|卡池|開', X => X.V.gachas({ type: ['限定', '絢爛慶典', '七彩慶典', '生日', 'PU'], next: 1 }, { title: '接下來的限定卡池' })],
  ['^活動(?:卡池|池)$|^(?:卡池|池).*(?:結束|截止)', '活動|卡池|池|結束|截止|時間', X => X.V.gachas({ now: 1 })],
  ['(?:現在|目前|開放中|進行中|這期|本期|今天).*(?:卡池|池子?|招募|ガチャ)|(?:卡池|池子?|招募).*(?:現在|目前|進行中|開放中)', '現在|目前|開放中|進行中|這期|本期|今天|開[著了]?|卡池|池子?|招募|ガチャ', X => X.V.gachas({ now: 1 })],
  ['(?:下一?[個次]|接下來|未來|之後|即將).*(?:卡池|池子?|招募|ガチャ)', '下一?[個次]|接下來|未來|之後|即將|卡池|池子?|招募|ガチャ|開', X => X.V.gachas({ next: 1 }, { title: '接下來的卡池' })],
  ['(?:下一?[個期次]|接下來|未來|之後|即將|次の).*(?:活動|イベント|箱|主角|推誰)|(?:下|下下)一?期|未來視', '下一?[個期次]|接下來|未來|之後|即將|次の|活動|イベント|期|未來視|時間|團|哪[團個]|箱活?|推|主角|開始|預告', X => (X.jp ? X.V.events({ next: 1 }, { title: '接下來的活動' }) : J(Z('upcoming')))],
  ['加成(?:誰|角色|是誰|哪些角色)|誰.*加成|加成.*(?:誰|角色)|活動加成$', '這一?期|本期|活動|加成|角色|當', async X => (X.ev && X.ev !== (await X.cur()).cur ? X.V.event(X.ev) : J(Z('nowbonus')))],
  ['活動.*(?:結束|剩|倒數|進度|截止|幾號|到什麼時候)|倒數$|^(?:現在|目前|這期|本期)?(?:是)?(?:什麼)?(?:活動|イベント)$|結算時間|(?:什麼時候|幾點)結算|還剩(?:幾天|多久)|^剩(?:幾天|多久)|活動.*(?:多久|幾天|屬性|類型|型態)|第幾期|^(?:現在|目前)(?:是)?幾期$', '幾期|幾天|現在|目前|這期|本期|活動|イベント|幾點|結束|剩|還有|屬性|類型|型態|第|這|倒數|進度|截止|幾號|多久|時間|結算|天|日|還|下線', () => J('event')],
  ['誰.*生日|生日.*(?:誰|最近|表|月曆|快到|快要|接近)|壽星|下一?[個位].*生日|最近.*生日', '生日|壽星|角色|快到了?|快要|接近|到|下一?個|最近|接下來|月曆|哪天|幾號|\\d{1,2} ?月|[一二三四五六七八九十]+月|近', () => J(Z('birthdays'))],
  ['(?:抽|中).{0,6}(?:機|幾|几)率|中獎率|出貨率|要抽幾|幾抽(?:能|才|可以)?中|抽咔', '抽到?|中獎?|出貨|機率|幾率|几率|率|咔|卡|當期|四星|4星|pu|限定|幾抽|才|池', () => J(Z('pulls'))],
  ['存石|存水晶|存多久', '存石?|水晶|計畫|計劃|規劃|多久|時間表?|石頭?', () => J(Z('saving'))],
  ['日課|每日任務|每天.*做|每日.*(?:做|重置)', '日課|每日|每天|任務|該|做|時間|幾點|重置|項目|事|必', () => J(Z('daily'))],
  ['(?:\\d{1,2} ?火|火 ?\\d{1,2}|體力|火罐|吃火).*(?:倍|多少)|(?:\\d{1,2} ?火|火 ?\\d{1,2})$|(?:體力|火罐?)倍率', '\\d{1,2}|火罐?|體力|倍率?|吃|加成|p', () => J(Z('boost'))],
  ['^區域道具(?:加成)?$|樹.*(?:升|加成)', '區域道具|樹|升級|升|加成|每級|級', () => J(Z('area'))],
  ['月卡.*禮包|禮包.*月卡', '月卡|禮包|划算|比較|便宜|值得', () => J(Z('payrank'), Z('paypass'))],
  ['(?:月卡|通行證)(?!招募|池)', '月卡|七彩|通行證|值得|划算|錢|買|內容|比較|推薦|價格|課|嗎', X => (X.Q.has('是什麼|什麼是|招募|池') ? null : J(Z('paypass')))],
  ['^648$', '648', () => J(Z('payrank'))],
  ['禮包|課金|cp值|(?:一抽|每抽).*(?:錢|元|價)|水晶.*(?:價|多少錢|便宜|划算)|儲值.*(?:划算|推薦|價|便宜)|^儲值$|商城', '禮包|課金|cp值?|一抽|每抽|錢|元|價格?|水晶|便宜|划算|推薦|儲值|值得|買|最|商城|新品|排行|石頭?|每月', X => (X.Q.has('付費水晶|有償水晶') ? null : J(Z('payrank')))],
  ['挑戰 ?live', '挑戰 ?live|隊伍|最佳|最強|配隊|[a-z]*|分數', X => (X.k.chars(X.Q.s).rest.replace(X.k.re('挑戰 ?live|隊伍|最佳|最強|配隊|怎麼配|推薦|' + FILL, 'g'), '') ? null : J(Z('challenge'))), 1],
  ['綜合力最高的?隊伍|最高綜合力', '綜合力|最高|隊伍?', () => J(Z('power'))],
  ['(?:最強|最高倍率).{0,4}隊|隊.{0,3}(?:最強|哪個強)|推薦隊伍|隊伍推薦|組隊推薦|^組卡|^組隊$|^編隊|^配隊(?:推薦)?$|倍率隊伍', '最強|最高|倍率|組卡|編隊|隊伍?|推薦|組隊|配隊|各團|團|強|推隊|leo/?need|ln|mmj|more ?more ?jump!?|vbs|vivid ?bad ?squad|wxs|ws|n25|25時|v家|虛擬歌手', () => J(Z('unitbest'))],
  ['^(?:四星|4星|★4)?的?技能(?:有哪些|一覽|表|種類|列表)?$', '四星|4星|★4|技能|種類', () => J(Z('skills'))],
  ['專精.*加|畫布.*加', '專精|畫布|加成?|劇情|綜合力', () => J(Z('growth'))],
  ['角色等級.*(?:\\d|加|經驗|上限|封頂)', '角色等級|\\d{1,3}|級|加成?|經驗|上限|封頂|綜合力|需要|滿級', X => { const m = /(\d{1,3})/.exec(X.Q.full); return J(Object.assign({ chart: 'crank' }, m && +m[1] > 0 && +m[1] <= 205 ? { from: 1, to: +m[1] } : {})); }],
  ['(?:專精|技能(?:升級?|等級)|卡片?等級|滿等|滿技|滿專|練到|練滿|養成|升滿).*(?:素材|多少|要|幾本|花|經驗)', '專精|技能|升級?|卡片?|等級|滿等?|滿技|滿專|滿|練到?|練滿|養成|素材|材料|幾本|本|花費?|消耗|經驗|需要|\\d{1,2}|級|[一二三四]?星|★|生日|樂?譜|張|隻', X => (X.Q.has('差|是什麼|怎麼|\\d{4}') ? null : grow(X, '', X.Q.full))],
  ['區域道具', '', X => { const f = X.Q.s.replace(X.k.re('區域道具|的', 'g'), ' ').trim(); return areaup(X, f, X.k.chars(f)); }, 1],
  ['分數.*(?:公式|怎麼算|算法)|計分', '分數|公式|怎麼|算法?|計分|計算|方式', () => J(Z('score'))],
  ['(?:哪|去哪|哪裡|在哪).{0,5}(?:採|挖|砍)|採集(?:地點|地)|素材.*(?:哪|地點)|(?:鐵|銅|木頭|石頭|黏土|玻璃|棉花|花瓣|鑽石|月光石|螺絲|釘子|塑膠|亞麻|四葉幸運草|閃耀石英).*(?:哪|怎麼拿|怎麼取得)|^(?:木頭|木材|鐵|銅|石頭|礦石?)$', '去|採集?|挖|砍|地點|地|素材|豆森|烤森|鐵|銅|木頭|木材|石頭?|黏土|玻璃|棉花|花瓣|鑽石|月光石|螺絲|釘子|塑膠|亞麻|四葉幸運草|閃耀石英|礦|材料|怎麼|拿|取得', () => J(Z('gather'))],
  ['萌新|^新手$|新手.*(?:該做|做什麼)|新手 ?30', '萌新|新手|該|做|30|天|事|先|推薦', () => J(Z('day30'))],
  ['^新手教學$', '新手|教學', async X => { const t = await X.V.tutorials(['這個遊戲在玩什麼', '怎麼變強', '每天該做什麼'], '新手教學'); return t && { specs: [t], jobs: J(Z('day30')).jobs }; }],
  ['適合新手的?歌|新手.*歌|簡單的歌', '適合|新手|歌曲?|簡單|推薦|打|練', () => J(Z('easymas'))],
  ['(?:note|combo|音符|物量)s?.*最多|物量.*(?:王|最多|最高)|最[多高]物量|音符最多', 'master|最高|物量|王|最多|音符|歌曲?|譜面?|notes?|combo', () => J(Z('masnote'))],
  ['最長.*最短|最短.*最長', '最長|最短|歌曲?', async X => ({ specs: [await X.V.songs({}, { sort: '-len', title: '長度最長的歌' })], jobs: J(Z('short')).jobs })],
  ['最難|最高定數|定數最高|最高難度|難度最高', '難度|最難|最高|一番|難しい|歌曲?|曲|紫譜|彩譜|append|apd|master|mas|譜面?|定數', X => J(Z(X.Q.has('彩譜|append|apd') ? 'apphard' : 'mashard'))],
  ['一番難しい', '一番難しい|曲|歌', () => J(Z('mashard'))],
  ['最簡單', '最簡單|歌曲?|曲|紫譜|彩譜|append|apd|master|mas|譜面?', X => J(Z(X.Q.has('彩譜|append|apd') ? 'easyapp' : 'easymas'))],
  ['(?:哪首|什麼|哪些)歌.*(?:時速|p|分|活動).*(?:最高|多)|(?:衝榜|跑活動?).*歌|歌.*(?:衝榜|跑活)|效率曲|最有效率的?歌|摸魚表', '時速|最高|最多|p|分|活動|衝榜|跑活動?|打|歌曲?|效率|最|推薦|摸魚表|高|多|適合', X => (X.Q.has('是什麼|什麼是|差') ? null : J('songrank', Z('evrate')))],
  ['(?:bfes|絢爛慶典).*(?:誰|卡|角色|成員)', 'bfes|絢爛慶典|卡片?|角色|成員|限定', X => (X.Q.has('是什麼|什麼是|池|差') ? null : X.V.cards({ sup: ['絢爛慶典'] }, {}))],
  ['cfes|bfes|fes', '[cb]?fes|卡片?|限定|角色|成員', X => (X.Q.has('池|時候|差|是什麼|什麼是|bfes|cfes卡') || !X.Q.has('卡|誰|限定') ? null : J(Z('fes')))],
  ['綜合力(?:從|來源|怎麼來)', '綜合力|從|來源?|來|怎麼', () => J(Z('strong'))],
  ['^\\d{2,3} ?抽(?:.*中)?嗎?$|天井.*(?:石|水晶)|\\d{2,3} ?抽.*(?:石|水晶|錢)|(?:石頭?|水晶).*\\d{2,3} ?抽', '天井|\\d{2,3} ?抽|必中|穩|一定|會|中|嗎|石頭?|水晶|錢|需要', () => J(Z('pulls'))],
  ['露水|生日派對', '露水|生日派對|豆森|對照', () => J(Z('bdparty'))],
  ['存.*石', '存|石頭?', () => J(Z('saving'))],
  ['倍率.*對照|加成速查|速查', '倍率|對照|加成|速查|分數|活動', X => J(Z(X.Q.has('速查') ? 'bonusq' : 'rate'))],
  ['^(?:有哪些|哪些)?角色(?:一覽|列表|有哪些|有誰)?$|^角色(?:名單|總覽)$', '角色|名單|總覽', X => X.V.roster()],
  ['難度分布|定數分布|等級分布|歌曲定數|幾首\\d*級', '難度|定數|等級|分布|歌曲', X => X.V.lvdist()],
  ['^(?:豆森|烤森|my ?sekai)(?:總覽|是什麼|攻略)?$', '豆森|烤森|my ?sekai|總覽|是什麼|攻略|教學', async X => { const t = await X.V.tutorials(X.Q.has('攻略|教學') ? ['什麼是烤森', '如何快速刷烤森'] : ['什麼是烤森'], '豆森'); if (t) t.next = [['大門', '/大門'], ['素材', '/素材'], ['採集地點', '/採集地點'], ['家具', '/家具'], ['天氣', '/天氣']]; return t; }],
  ['^最近有(?:什麼|啥|哪些)?(?:活動|事|好康)?$|^近期(?:活動|行程)$', '最近|近期|活動|行程|事|好康', X => X.V.fortnight()],
  ['(?:家具|傢俱).*(?:說話|講話|對話|聊天)|(?:說話|講話|對話|聊天).*(?:家具|傢俱)', '', X => { const c = X.k.chars(X.Q.s); return c.ids.length === 1 && !c.rest.replace(X.k.re('家具|傢俱|說話|講話|對話|聊天|可以|能|會|跟|豆森|烤森|' + FILL, 'g'), '') ? X.V.fixtures({ talk: c.ids[0] }, {}) : null; }, 1],
  ['天氣', '豆森|烤森|天氣|種類|素材|限定', X => (X.Q.has('如何|怎麼樣|明天|今天|台北') ? null : J('weather'))],
  ['^(?:sekai ?live|感謝祭)$', '', () => ({ ai: true }), 1],
  ['(?:這一?期|本期).*(?:推|配|用|帶).{0,3}隊', '這一?期|本期|活動|推|配|用|帶|隊伍?|該', () => J(Z('nowbonus'), Z('unitbest'))],
  ['(?:哪裡?|在哪).{0,3}(?:抽|買).*服裝', '', () => null],
];
async function gfes(X) { const Q = X.Q, t = Q.has('cfes|七彩|colorful') ? ['七彩慶典'] : Q.has('bfes|絢爛|bloom') ? ['絢爛慶典'] : ['絢爛慶典', '七彩慶典', '慶典']; return X.V.gachas({ type: t, year: Q.has('今年') ? +X.today.slice(0, 4) : 0 }, { title: t.length === 1 ? t[0] + '卡池' : 'Fes 卡池' }); }
async function fixed(X) {
  for (const [need, words, f, loose] of FIXED) {
    if (!X.Q.has(need) || (!loose && !X.Q.only(words))) continue;
    let r = await f(X); if (!r) continue; if (r.blocks) r = { specs: [r] }; return r;
  }
  return null;
}

/* ---------- 教學 ----------
   只比問題標題。how＝句子是問句；不是問句時名詞要整個對上 */
async function tutorial(X, how) {
  const { Q, k, V } = X, bare = Q.s.replace(k.re('請問|什麼是|是什麼(?:意思)?|意思|有什麼用|怎麼(?:調整?|算|提升|報班|用|玩|升級?|刷|做|配隊?|練習?|拿|弄|設定|處理|看)?|如何|為什麼|差在哪|差別|差多少|有什麼不同|不同|哪裡拿|教學|攻略|說明|禮儀|須知|技巧|該|會|加(?=多少)|多少|有哪些|推薦|想知道|請教|設定|計算|提升|獲得|取得|一天|刷(?=角色等級)', 'g'), ' '), clean = x => x.replace(k.re(FILL, 'g'), ' ').replace(/\s+/g, ' ').trim();
  for (const [a, t] of TUT) {
    if (!Q.in(a)) continue; const left = clean(bare.replace(k.re(a, 'g'), ' ')).replace(k.re('卡|券|wl|world ?link|幾?抽|幾|歌|隊伍?|音遊|怎|等級|加成|攻略|獎勵|報酬|升|譜|遊戲|bonus|差|曲|車|的|水晶|技能|烤森|豆森|機制|規則|規範|小', 'g'), '').trim(); if (left && k.key(left).length > (how ? 1 : 0)) continue;
    const s = await V.tutorials(t.split('|'), Q.raw); if (s) return S(s);
  }
  const q = k.key(bare.replace(k.re(FILL2, 'g'), ' ')); if (q.length < 2) return null; const s = await V.tutorialLike(q, Q.raw, how); return s ? S(s) : null;
}

/* ---------- 主題＋條件 ---------- */
const pad = n => String(n).padStart(2, '0');
/* 時間 → [起, 迄, 說法]；挖掉那幾個字。日期一律台灣時間 */
function when(X) {
  const Q = X.Q, D = n => new Date(X.now + TZ + n * DAY).toISOString().slice(0, 10), Y = +X.today.slice(0, 4), M = +X.today.slice(5, 7), wd = (new Date(X.now + TZ).getUTCDay() + 6) % 7; let r = null;
  const last = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(), mon = (y, m) => [y + '-' + pad(m) + '-01', y + '-' + pad(m) + '-' + pad(last(y, m)), y + ' 年 ' + m + ' 月'], yr = m => (m < M - 6 ? Y + 1 : m > M + 6 ? Y - (X.back ? 1 : 0) : Y), add = n => { const d = new Date(Date.UTC(Y, M - 1 + n, 1)); return mon(d.getUTCFullYear(), d.getUTCMonth() + 1); };
  const day = (y, m, d) => { if (m < 1 || m > 12 || d < 1 || d > last(y, m)) return false; const x = y + '-' + pad(m) + '-' + pad(d); r = [x, x, m + ' 月 ' + d + ' 日']; };
  const L = [['大後天', () => [D(3), D(3), '大後天']], ['後天', () => [D(2), D(2), '後天']], ['明天|明日', () => [D(1), D(1), '明天']], ['昨天|昨日', () => [D(-1), D(-1), '昨天']], ['今天|今日|本日|今晚', () => [D(0), D(0), '今天']], ['下一?[週周個]?週?周?末', () => [D(12 - wd), D(13 - wd), '下週末']], ['[這本]?個?[週周]末', () => [D(Math.max(0, 5 - wd)), D(6 - wd), '這個週末']],
    ['下(?:一?個?)(?:禮拜|星期|[週周])', () => [D(7 - wd), D(13 - wd), '下週']], ['上(?:一?個?)(?:禮拜|星期|[週周])', () => [D(-7 - wd), D(-1 - wd), '上週']], ['[這本](?:個)?(?:禮拜|星期|[週周])', () => [D(-wd), D(6 - wd), '本週']], ['[這兩]{1,2}[週周]', () => [D(0), D(13), '兩週內']],
    ['下下個?月', () => add(2)], ['下個?月', () => add(1)], ['上個?月', () => add(-1)], ['這個?月|本月|當月', () => add(0)], ['元旦|跨年|新年|過年', () => { const y = M === 1 && +X.today.slice(8) < 2 ? Y : Y + 1; return [y + '-01-01', y + '-01-01', '1 月 1 日']; }],
    ['(?:未來|接下來|之後)(' + NUM + ')個月', m => [D(0), D(30 * zhNum(m[1])), '未來 ' + zhNum(m[1]) + ' 個月']], ['(?:未來|接下來|之後|最近|近)(' + NUM + ')天', m => (X.back ? [D(-zhNum(m[1])), D(0), '近 ' + zhNum(m[1]) + ' 天'] : [D(0), D(zhNum(m[1])), '未來 ' + zhNum(m[1]) + ' 天'])]];
  for (const [w, f] of L) { const m = Q.eat(w); if (m) { r = f(m); if (/NaN|Invalid/.test(r.join())) return null; return r; } }
  Q.eat('(?:(20\\d\\d) ?[年/-] ?)?(\\d{1,2}) ?[/月-] ?(\\d{1,2}) ?[日號]?(?![\\d.級])', m => day(m[1] ? +m[1] : yr(+m[2]), +m[2], +m[3])); if (r) return r;
  Q.eat('(十[一二]?|[一二三四五六七八九]) ?月 ?([二三]?十[一二三四五六七八九]?|[一二三四五六七八九]) ?[日號]', m => day(yr(zhNum(m[1])), zhNum(m[1]), zhNum(m[2]))); if (r) return r;
  Q.eat('(?:(20\\d\\d|今|明|去)年? ?)?(十[一二]?|\\d{1,2}|[一二三四五六七八九]) ?月(?:份)?', m => { const n = zhNum(m[2]); if (n < 1 || n > 12) return false; r = mon(m[1] ? ({ 今: Y, 明: Y + 1, 去: Y - 1 }[m[1]] || +m[1]) : yr(n), n); }); if (r) return r;
  Q.eat('(20\\d\\d|今|明|去)年?(上半年|下半年|q[1-4])|(20\\d\\d) ?年?|(今|明|去)年', m => { const y0 = m[1] || m[3] || m[4], y = { 今: Y, 明: Y + 1, 去: Y - 1 }[y0] || +y0; if (y < 2020 || y > 2035) return false; const h = m[2]; r = !h ? [y + '-01-01', y + '-12-31', y + ' 年'] : h[0] === 'q' ? [y + '-' + pad(h[1] * 3 - 2) + '-01', y + '-' + pad(h[1] * 3) + '-' + pad(last(y, h[1] * 3)), y + ' 年第 ' + h[1] + ' 季'] : h[0] === '上' ? [y + '-01-01', y + '-06-30', y + ' 年上半年'] : [y + '-07-01', y + '-12-31', y + ' 年下半年']; });
  return r;
}
/* 數值條件：30-31、30到32、以上、以下、超過、>、≥ → {min,max}。unit 是接在數字後面的字 */
function span(X, before, after, need) {
  const N = '(\\d+(?:\\.\\d+)?)', a = after ? '(?:' + after + ')' : '', b = '(?:' + before + ')', Q = X.Q; let r = null; const set = (lo, hi) => { r = {}; if (lo != null) r.min = lo; if (hi != null) r.max = hi; };
  const tries = [[b + ' ?' + N + ' ?' + a + '? ?(?:到|至|-|~|〜) ?' + N + ' ?' + a + '?', m => set(Math.min(+m[1], +m[2]), Math.max(+m[1], +m[2]))], [b + ' ?(?:>=|≥|≧) ?' + N + ' ?' + a + '?', m => set(+m[1])], [b + ' ?(?:<=|≤|≦) ?' + N + ' ?' + a + '?', m => set(null, +m[1])], [b + ' ?(?:>|超過|大於|高於|多於) ?' + N + ' ?' + a + '?', m => set(+m[1] + (/\./.test(m[1]) ? .1 : 1))], [b + ' ?(?:<|不到|低於|小於|少於) ?' + N + ' ?' + a + '?', m => set(null, +m[1] - (/\./.test(m[1]) ? .1 : 1))],
    [b + ' ?' + N + ' ?' + a + '?(?:的)? ?(?:以上|起|\\+)', m => set(+m[1])], [b + ' ?' + N + ' ?' + a + '?(?:的)? ?(?:以下|以內|內)', m => set(null, +m[1])], [b + ' ?' + N + (need ? ' ?' + a : ' ?' + a + '?'), m => set(+m[1], +m[1])]];
  for (const [w, f] of tries) if (Q.eat(w, f)) return r; return null;
}
async function table(X) {
  const { Q, k, V } = X, W = {}, O = { tags: [] }; let T = '';
  const ev = (await evRef(X)) || X.ev, full = Q.full; X.back = Q.has('新歌|新卡|出了|上線|更新');
  if (ev && Q.only('活動|資料|總覽|最新')) return S((await V.event(ev)) || V.noEvent(ev));
  if (Q.has('多少人|為什麼|推薦|適合|最好|好用|值得|該不該|哪個好|心得|怎麼辦')) return null;   // 要判斷的交給 AI
  /* 特定片語：裡面的字不可拆開看 */
  if (Q.eat('(?:台服)?(?:還沒有|還沒出|還沒上線?|沒有|未上線|未實裝|還沒實裝|沒出)的?|日服先行|未實裝')) T = 'tw_pending';
  const wl3 = !T && Q.eat('wl ?3|world ?link ?3'); if (wl3) T = 'wl3';
  const actCard = Q.eat('活動卡片?|本期的?卡片?|這期的?卡片?'); if (actCard) T = 'cardsOf';
  const st = Q.eat('主線(?:劇情|故事)?|區域對話|卡面(?:劇情|故事)|(?:前後篇|支線)劇情'); if (st) return subStory(X, st[0]);
  for (const [a, n] of MAKER) if (Q.eat('(?:^|[^a-zぁ-ん])(?:' + a + ')(?![a-zぁ-んー]|\\d)(?=$|[ 的の])|(?:^|[^a-z])(?:' + a + ')(?=的|の|$| )')) { W.composer = n; T = T || 'songs'; break; }
  const span0 = when(X), c = k.chars(Q.s); if (c.ids.length) Q.s = ' ' + c.rest + ' ';
  let u = null; UNITS.some(x => Q.eat('(?:^|[^a-z0-9])(?:' + x[2] + ')(?![a-z0-9])(?:團|的)?', () => { u = x; }));
  /* 難度與等級 */
  const lv = levels(X); if (lv) { if (lv.bare && !lv.diff) return null; T = T || 'songs'; W.wall = lv; }
  const bpm = span(X, 'bpm', '', false) || (Q.in('\\d{2,3} ?bpm') ? span(X, '', 'bpm', true) : null); if (bpm) { W.bpm = bpm; T = T || 'songs'; }
  const note = span(X, '物量|音符數?|notes?', '', false) || (Q.in('\\d{3,4} ?(?:物量|音符|notes?)') ? span(X, '', '物量|音符|notes?', true) : null); if (note) { W.notes = note; T = T || 'songs'; }
  Q.s = Q.s.replace(k.re('([一二兩三四五]) ?分鐘', 'g'), (_, n) => zhNum(n) + '分' + '钟');
  if (Q.in('\\d(?:\\.\\d)? ?分鐘?|\\d{2,3} ?秒')) { const m = span(X, '', '分鐘?', true); const s = m ? null : span(X, '', '秒', true), x = m || s, z = m ? 60 : 1; if (x) { W.len = {}; if (x.min != null) W.len.min = x.min * z; if (x.max != null) W.len.max = x.max * z + (x.min === x.max ? 59 : 0); T = T || 'songs'; } }
  const pw = span(X, '綜合力', '', false); if (pw) { W.power = pw; T = T || 'cards'; }
  /* 稀有度、技能、取得 */
  const rar = []; for (let m; (m = Q.eat('([1-4一二三四]) ?(?:星|★|☆|\\*)|(?:星|★|☆|\\*) ?([1-4一二三四])|(★{2,4})'));) rar.push(m[3] ? m[3].length : zhNum(m[1] || m[2]));
  if (rar.length) { const m = Q.eat('以上|以下'); W.rar = m && k.fold('以上') === m[0] ? [1, 2, 3, 4].filter(n => n >= rar[0]) : m ? [1, 2, 3, 4].filter(n => n <= rar[0]) : rar; }
  if (Q.eat('判定?強化|判定卡|判分卡?|大判|判卡|判定(?=卡| |$)|判(?= |$)')) W.sk = 'judge'; else if (Q.eat('奶卡|補血卡?|回血卡?|回復卡?|恢復卡?|治療卡?|奶(?= |$)')) W.sk = 'heal'; else if (Q.eat('加分卡|分卡|加分|p分卡?|大分卡?')) W.sk = 'score';
  Q.eat('(\\d{2,3}) ?%(?:技能|加分|分數)?', m => { W.pct = +m[1]; });
  if (Q.eat('cfes|七彩慶典')) W.sup = ['七彩慶典']; else if (Q.eat('bfes|絢爛慶典')) W.sup = ['絢爛慶典']; else if (Q.eat('fes(?:限定)?')) W.sup = ['七彩慶典', '絢爛慶典', '慶典']; else if (Q.eat('三麗鷗聯動|聯動|コラボ|collab|合作')) W.sup = ['聯動']; else if (Q.eat('(?:wl|world ?link) ?限定')) W.sup = ['World Link']; else if (Q.eat('生日')) W.sup = ['生日']; else if (Q.eat('非限定?|常駐')) W.sup = ['常駐']; else if (Q.eat('限定|限')) W.sup = ['限定'];
  if (W.sup) Q.eat('限定');
  ATTR.some(a => Q.eat('(?:^|[^a-z])(?:' + a[1] + ')(?:屬性?)?(?![a-z])', () => { W.attr = a[0]; }));
  /* 主題字 */
  const got = []; for (const [t, w] of TOPIC) { if (t === 'wl3') continue; const q = t === 'costumes' ? '(?:' + w + ')(?:店(?:賣)?)?' : '(?:' + w + ')'; Q.eat(q, m => { got.push(t); if (t === 'costumes') { if (k.re('店').test(m[0])) W.from = '服裝店'; if (k.re('髮').test(m[0])) W.parts = '髮型'; if (k.re('頭飾').test(m[0])) W.parts = '頭飾'; } if (t === 'stories') W.story = 1; }); }
  if (got.includes('lives')) { if (k.re('after').test(full)) W.live = 'after'; else if (k.re('connect|連線').test(full)) W.live = 'connect'; }
  const G = got.filter((t, i) => (t !== 'agenda' || got.length === 1) && !(t === 'songs' && got.includes('lives')));
  if (T === 'tw_pending') { if (G.length > 1) return null; W.kind = { songs: '歌曲', cards: '卡片', events: '活動' }[G[0]] || (W.rar ? '卡片' : ''); if (G[0] && !W.kind) return null; }
  else if (T === 'cardsOf') { if (G.some(t => t !== 'cards' && t !== 'events')) return null; if (!Q.only('')) return null; return S(await V.cardsOf(ev || (await X.cur()).cur, c.ids)); }
  else if (!T || T === 'songs' || T === 'cards') {
    const P = G.filter(t => t !== 'events'); if (P.length > 1) { if (P.includes('gachas') && P.includes('cards') && P.length === 2) P.splice(0, 2, 'gachas'); else return null; }
    if (G.includes('events') && P.length) { if (P[0] === 'songs') return ev || Q.only('') ? (Q.only('') ? J(Object.assign({ chart: 'evsong' }, ev ? { event_id: ev } : {})) : null) : null; if (P[0] === 'exchanges') return Q.only('') ? J(Object.assign({ chart: 'evshop' }, ev ? { event_id: ev } : {})) : null; if (!/^(stories|gachas|agenda|lives)$/.test(P[0])) return null; }
    const g = P[0] || G[0] || ''; if (T && g && T !== g && !(T === 'songs' && g === 'songs')) return null; T = T || g;
  }
  const FR = '最新|最近(?:出|上線|新增)?了?|剛出|新(?![手年春])|出了?|推出', fresh = Q.eat(FR) && (Q.eat(FR), 1), old = !fresh && Q.eat('最早|最舊|最老|第一[張首期]'); if (fresh) O.fresh = 1; if (old) O.old = 1;
  let lim = 0; Q.eat('(?:前|top) ?(' + NUM + ')(?:名|張|首|個)?|(\\d{1,2}) ?(?:張|首|件|筆)', m => { lim = zhNum(m[1] || m[2]); }); if (lim) O.limit = Math.min(24, lim);
  /* 沒有主題字：看條件像哪一類 */
  if (!T && X.ahead) T = 'cards';
  if (!T) T = W.rar || W.sk || W.pct || Q.in('綜合力') || (W.attr && (c.ids.length || u)) || (c.ids.length && u) || (c.ids.length && span0) || (W.sup && (c.ids.length || u) && k.fold('生日') !== k.fold(W.sup[0])) ? 'cards' : W.sup && c.ids.length ? 'bday' : Q.in('箱活?|混活|混團|主角|嘉年華|5v5|world ?link|wl|當?加成') ? 'events' : Q.in('復刻|有償|新手池') ? 'gachas' : Q.in('3d ?mv|2d ?mv|原創|bpm|長度|最長|最短|最快|最慢') ? 'songs' : Q.in('live') ? 'lives' : span0 ? 'agenda' : '';
  if (Q.in('聲優|身高|興趣|專長|學校|身材|年齡|幾歲|cv|檔案|血型|喜歡|討厭') && c.ids.length === 1 && Q.only('聲優|身高|興趣|專長|學校|年齡|幾歲|cv|角色|檔案|血型|喜歡|討厭|食物|吃|東西|幾公分|多高')) return J({ chart: 'profile', arg: charName(c.ids[0]) });
  if (u && Q.in('成員|團員') && Q.only('成員|團員')) return { jobs: J({ chart: 'profile', arg: u[1] }).jobs, specs: [await V.unit(u)] };
  if (span0 && W.sup && W.sup[0] === '生日' && !c.ids.length && !G.length && Q.only('角色|壽星') && span0[0].slice(8) === '01') return S(V.bdayMonth(+span0[0].slice(5, 7)));
  if (T === 'bday' || (!T && c.ids.length === 1 && Q.in('生日|紀念日'))) return c.ids.length === 1 && Q.only('生日|紀念日|幾號|哪天|倒數|日期|天|還有|快到|剩') ? S(await V.bday(c.ids[0])) : null;
  if (c.ids.length === 1 && Q.in('下次|下一?次|復刻|登場|出卡') && !T && Q.only('下次|下一?次|登場|出卡|出|復刻|卡|新')) return Q.in('復刻') ? S(await V.gachas({ who: c.ids, type: ['復刻'] })) : S(await V.nextup(c.ids[0]));
  if (T === 'cards' && c.ids.length === 1 && k.re('什麼時候|何時|下一?張|下次').test(full) && Q.only('下一?張|下次|出|推|新')) return S(await V.nextup(c.ids[0]));
  O.who = c.ids; O.unit = u; O.span = span0;
  return build(X, T, W, O, ev, full);
}
/* 難度＋等級 → { d:[難度], min, max, diff:有沒有指名難度, any:只說有這種譜 } */
function levels(X) {
  const Q = X.Q; let d = '', r = null, c = null;
  for (const [n, w] of DIFF) {
    const b = '(?:^|[^a-z])(?:' + w + ')(?:難度|定數|的|lv\\.?)*'; if (!Q.in('(?:^|[^a-z])(?:' + w + ')(?![a-z])')) continue;
    if (n === 'append' && Q.in('ap ?數')) continue;
    r = span(X, b, '級|等', false); if (!r) { const m = Q.eat('(\\d{1,2}(?:\\.\\d)?) ?(?:到|至|-|~) ?(\\d{1,2}(?:\\.\\d)?) ?(?:級|等)?的?(?:' + w + ')(?![a-z])', m => { r = { min: Math.min(+m[1], +m[2]), max: Math.max(+m[1], +m[2]) }; }) || Q.eat('(\\d{1,2}(?:\\.\\d)?) ?(?:級|等)?(以上|以下)?的?(?:' + w + ')(?![a-z])', m => { const v = +m[1], z = m[2] && m[2][1] === '上' ? 1 : m[2] ? -1 : 0; r = z > 0 ? { min: v } : z < 0 ? { max: v } : { min: v, max: v }; }); }
    if (r) { d = n; break; }
    if (Q.eat('(?:^|[^a-z])(?:' + w + ')(?![a-z])(?:譜面?)?')) { d = n; return { d: [d], any: 1, diff: 1 }; }
  }
  if (!r) { r = span(X, '定數', '', false); if (r) { if (r.max != null && r.max % 1 === 0) r.max += .9; c = r; } } if (!r) r = span(X, 'lv\\.?|level|難易度|難度|等級', '級|等', false);
  if (!r && Q.in('\\d{1,2} ?(?:級|等)(?!級)')) r = span(X, '', '級|等', true); if (!r) return null;
  const v = [r.min, r.max].filter(x => x != null); if (v.some(x => x < 1 || x > 40)) return null; if (v.some(x => x % 1)) c = r;
  /* 只說 30 級：MASTER 與 APPEND 都算 */
  return Object.assign({ d: d ? [d] : ['master', 'append'], diff: !!d }, c ? { c } : { lv: r });
}
async function subStory(X, w) {
  const { k, V, Q } = X, c = k.chars(Q.s); let u = null; Q.s = ' ' + c.rest + ' '; UNITS.some(x => Q.eat('(?:' + x[2] + ')', () => { u = x; })); if (!Q.only('共|話|總共|劇情|順序')) return null;
  return S(k.re('主線').test(w) ? await V.mainStory(u) : k.re('區域').test(w) ? await V.areaTalk(c.ids) : await V.cardStory(c.ids));
}
/* 每個主題用得上的條件。認出來卻用不上的（「聯動活動」的聯動）不可默默丟掉 */
const USE = { cards: 'rar sk pct sup attr power', songs: 'wall bpm notes len composer', events: 'attr', gachas: 'sup', lives: 'sup live', costumes: 'rar sup from parts', fixtures: '', exchanges: 'rar', stories: 'story', stamp: 'sup', tw_pending: 'rar kind', wl3: '', updates: '', agenda: '' };
/* 各主題自己的條件字挖完還有剩，就看是不是名稱的一部分；都不是就不畫 */
async function build(X, T, W, O, ev, full) {
  const { Q, k, V } = X, who = O.who, u = O.unit, bad = (...l) => l.some(x => W[x] !== undefined), rest = () => Q.name();
  if (!T || Object.keys(W).some(x => W[x] !== undefined && W[x] !== '' && !(' ' + (USE[T] || '') + ' ').includes(' ' + x + ' '))) return null;
  if ((ev && /^(?:costumes|fixtures|exchanges|tw_pending|stamp|updates|agenda|wl3)$/.test(T))) return null;   // 說了期數卻用不上，就不是我們猜的意思
  if (T === 'cards') {
    if (bad('wall', 'bpm', 'notes', 'len')) return null; if (Q.eat('綜合力(?:最高|排行|前)?|最強|最高')) O.sort = '-power'; else if (Q.eat('最弱|最低')) O.sort = 'power';
    Q.eat('技能|成員|限|屬性|色|團|人|分數|角色'); if (ev) return Q.only('活動') ? S(await V.cardsOf(ev, who)) : null;
    const r = rest(); if (r) { const n = r.length > 1 && !X.ahead ? await V.cards(Object.assign({}, W, { name: r }), O) : null; return S(n); }
    if (X.ahead || Q.has('未上線|還沒出')) W.future = 1;
    return S(await V.cards(W, O));
  }
  if (T === 'songs') {
    if (ev) return Q.only('活動|新') ? J({ chart: 'evsong', event_id: ev }) : null;
    if (bad('rar', 'sk', 'pct', 'sup', 'attr', 'power')) return null;
    if (Q.eat('3d ?mv|3d')) W.mv = '3D'; else if (Q.eat('2d ?mv|2d')) W.mv = '2D'; if (Q.eat('原創|書き下ろし')) W.original = true; Q.eat('mv');
    [['(?:bpm ?)?最慢|bpm ?最低', 'bpm'], ['bpm ?(?:最高|最快|排行)|最快|bpm', '-bpm'], ['(?:長度)?最長|長度', '-len'], ['最短', 'len'], ['音符最多|物量最多|最多音符', '-notes_master'], ['最難', '-lv_master'], ['最簡單', 'lv_master']].some(x => Q.eat(x[0], () => { O.sort = x[1]; }));
    Q.eat('一起|合作'); Q.eat('演唱|合唱|唱過?|的'); Q.eat('演唱|唱過?'); Q.eat('歌曲?'); if (O.unit && Q.eat('家')) { /* v 家 */ }
    if (X.ahead && !X.jp) return Q.only('') && !Object.keys(W).length && !who.length && !u ? S(await V.pending({ kind: '歌曲' }, O)) : null;
    const r = rest(); if (r) { if (r.length < 2) return null; const c = await V.composer(r); if (c) W.composer = c; else W.name = r; }
    if (W.wall && !W.wall.any && !W.composer && !W.name && !who.length && !u && !W.bpm && !W.len && !W.notes && !W.mv && !O.span && !O.sort && !O.fresh) return S(await V.wall(W.wall));
    return S(await V.songs(W, O));
  }
  if (T === 'events') {
    if (bad('wall', 'bpm', 'notes', 'len', 'rar', 'sk', 'pct', 'power')) return null; if (ev && Q.only('加成|角色|屬性|時間|活動|主角|箱|哪團|類型|型態|團|開始|結束')) return S((await V.event(ev)) || V.noEvent(ev)); if (ev) return null;
    if (Q.eat('嘉年華|5v5|cheerful')) W.type = '嘉年華'; else if (Q.eat('world ?link|wl')) W.type = 'World Link'; else if (Q.eat('馬拉松')) W.type = '馬拉松';
    let nth = 0; Q.eat('第? ?(' + NUM + ') ?(?:次|個)? ?(?:箱活?|主角活動)', m => { nth = zhNum(m[1]); }); if (who.length === 1 && Q.eat('下一?次|下一?個|下次')) return Q.only('箱活?|主角|當?加成|開') ? S(V.nextup(who[0])) : null;
    const box = nth || Q.eat('箱活?|主角|個人活動|單推'), add = Q.eat('當?加成(?:角色)?'); Q.eat('次數|幾次|(?<![上下一])次(?!元)'); Q.eat('開始|結束|時間'); Q.eat('當|排行|歷代|歷屆|過去'); Q.eat('當|過');
    if (Q.eat('下一?[個次]|接下來|未來')) W.next = 1; else if (Q.eat('上一?[個次]|之前|以前')) O.fresh = 1; if (O.fresh) O.started = 1; if (Q.eat('混活|混團')) W.unit = '混團'; if (rest()) return null;
    if (!Object.keys(W).length && !who.length && !u && !box && O.span && Date.parse(O.span[1]) - Date.parse(O.span[0]) < 40 * DAY) return S(...await V.agenda(O.span, O));
    return S(await V.events(Object.assign(W, { box: !!box, add: !!add, nth, who, u }), O));
  }
  if (T === 'gachas') {
    if (bad('wall', 'bpm', 'rar', 'sk', 'pct', 'attr', 'power')) return null; const w = { who, unit: u, year: 0 }, sup = W.sup && W.sup[0];
    if (Q.eat('復刻')) w.type = ['復刻']; else if (Q.eat('有償|付費')) w.type = ['有償']; else if (Q.eat('免費')) w.type = ['免費']; else if (Q.eat('新手')) w.type = ['新手']; else if (Q.eat('自選')) w.type = ['自選']; else if (Q.eat('world ?link|wl')) w.type = ['World Link', 'World Link 支援']; else if (sup) w.type = W.sup.concat(sup === '限定' ? ['PU'] : []);
    if (ev) w.event = ev; if (Q.eat('最新')) O.fresh = 1; if (O.fresh) w.next = 0; if (Q.eat('上一?[個次]|之前|以前|歷史|歷來|過去|歷屆|歷代')) O.fresh = 1; Q.eat('開|抽|pu|時間|接下來|下一?[個次]', m => { if (k.re('接|下').test(m[0])) w.next = 1; }); if (k.re('現在|目前|進行中').test(full) && !who.length) w.now = 1; if (rest()) return null; w.span = O.span;
    return S(await V.gachas(w, O));
  }
  if (T === 'lives') {
    if (bad('wall', 'rar', 'sk', 'attr', 'power')) return null; const w = { who, unit: u, span: O.span }; if (ev) { const e = (await X.cur()).rows.find(x => x.id === ev); if (!e) return S(V.noEvent(ev)); if (!e._live) return S(V.none('沒有第 ' + ev + ' 期虛擬 Live 的資料', e.name)); w.id = e._live; } if (W.sup) { if (W.sup[0] !== '生日') return null; w.name = 'BIRTHDAY|ANNIVERSARY'; } if (W.live === 'after') w.name = 'AFTER'; if (W.live === 'connect') w.type = '連線 Live'; Q.eat('after|connect|連線');
    Q.eat('下一?場|幾點|時間|場次|歌單|時刻表?|舉行'); Q.eat('時間|場次|歌單'); const r = rest(); if (r) return null; return S(await V.lives(w, O));
  }
  if (T === 'costumes') {
    if (bad('wall', 'sk', 'attr', 'power')) return null; if (Q.eat('稀有')) W.rare = true; if (Q.eat('服裝店|商店|買|販售')) W.from = '服裝店'; Q.eat('賣|穿'); Q.eat('穿|買'); if (W.sup && W.sup[0] === '生日') W.name = 'birthday'; else if (W.sup) return null;
    const r = rest(); if (r) W.name = r; return S(await V.costumes(W, O));
  }
  if (T === 'fixtures') { if (bad('wall', 'rar', 'sk', 'power', 'sup')) return null; if (Q.eat('免藍圖|不用藍圖|不需要?藍圖')) W.free = 1; if (Q.has('最大')) return null; Q.eat('製作|做|怎麼做|素材'); const r = rest(); if (r) W.name = r; return S(await V.fixtures(W, O)); }
  if (T === 'exchanges') { X.shopAsk = 1; if (bad('wall', 'sk', 'power', 'attr')) return null; if (W.rar) W.name = '★' + W.rar[0]; Q.eat('水晶能換|好換|換|拿|能換|取得'); Q.eat('換|怎麼|哪裡|進行中'); const r = rest(); if (r) W.name = r; return S(await V.shop(W.name || '')); }
  if (T === 'stories') {
    if (Object.keys(W).some(x => x !== 'story')) return null; if (ev) return Q.only('講|大綱|說|活動|標題|話|第') ? S((await V.story(ev)) || V.noEvent(ev)) : null; Q.eat('大綱|順序|已開放'); const r = rest(); if (r) return null;
    return S(await V.stories({ who, unit: u, span: O.span }, O));
  }
  if (T === 'stamp') { if (Object.keys(W).some(x => x !== 'sup')) return null; let say = ''; SAY.some(x => Q.eat(x[0], () => { say = x[1]; })); if (say) Q.eat('ー|!|い'); if (W.sup) { if (W.sup[0] !== '生日') return null; say = 'お誕生日'; } Q.eat('快樂|梗'); const r = Q.rest('') ? Q.s.replace(k.re('^的|的$|有沒有|給我|圖片?', 'g'), ' ').replace(/ (?:的|の) /g, ' ').replace(/\s+/g, ' ').trim() : ''; const l = await V.stamps(who, say || r, O); return S(l || (say || /^[ぁ-んァ-ヶー!?！？~〜・]+$/.test(r) ? V.none('沒有「' + (say || r).slice(0, 16) + '」的貼圖', '貼圖台詞是日文，用一小段比對', [['全部角色', '/貼圖']]) : null)); }
  if (T === 'tw_pending') { if (bad('sk', 'pct', 'power', 'wall')) return null; if (rest()) return null; return S(await V.pending(W, O)); }
  if (T === 'wl3') { if (Q.eat('攻略')) return null; Q.eat('章節|時間|排程|活動'); if (rest()) return null; return S(await V.wl3(who)); }
  if (T === 'updates') { Q.eat('網站|本站|更新|紀錄|最近'); return rest() ? null : S(await V.updates()); }
  if (T === 'agenda') { if (Object.keys(W).length || who.length || u) return null; Q.eat('最近|近期'); Q.eat('活動'); if (rest()) return null; return S(...await V.agenda(O.span, O)); }
  return null;
}

/* ---------- 保底 ---------- */
/* 名稱裡含這串字（只比名稱欄，不比台詞、技能、內文）；再不行才列相近的 */
const near1 = (a, b) => { if (Math.abs(a.length - b.length) > 0 || a.length < 2) return false; let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return d === 1; };
async function loosely(X) {
  const { k, V, raw, Q } = X; let q = k.key(raw); if (q.length < 2 || q.length > 30 || Q.has('怎麼|如何|為什麼|什麼|誰|哪|嗎|嘛|吧|幾|多少')) return null; const I = await index(X.env, k, X.now), ascii = /^[a-z0-9]+$/.test(q), out = new Map();
  const word = n => (' ' + k.fold(n).replace(/[^a-z0-9]+/g, ' ') + ' ').includes(' ' + k.fold(raw).trim().replace(/[^a-z0-9]+/g, ' ') + ' ');
  for (const [n, l] of I.map) if (n.length > q.length && n.includes(q)) for (const x of l) { if (ascii && q.length <= 5 && !word(x.n)) continue; const id = x.t + x.id; if (!out.has(id)) out.set(id, Object.assign({ s: (n.startsWith(q) ? 0 : 1) + (x.t === 'song' ? 0 : .5) }, x)); }
  const l = [...out.values()].sort((a, b) => a.s - b.s), by = t => l.filter(x => x.t === t).map(x => x.id);
  if (l.length) {
    if (l.length === 1) return S(await one(X, l[0]));
    if (l.length <= 6) return S(V.pick(raw, l, '名稱含有這幾個字'));
    const r = []; if (by('song').length) r.push(await V.songs({ id: by('song') }, { title: '名稱含「' + raw.slice(0, 12) + '」的歌', keep: 1 })); if (by('card').length) r.push(await V.cards({ id: by('card') }, { title: '名稱含「' + raw.slice(0, 12) + '」的卡片' })); if (by('event').length) r.push(await V.events({ id: by('event') }, { title: '名稱含「' + raw.slice(0, 12) + '」的活動' })); if (!r.length && by('fix').length) r.push(await V.fixtures({ id: by('fix') }, { title: '名稱含「' + raw.slice(0, 12) + '」的家具' })); if (!r.length && by('gacha').length) r.push(await V.gachas({ id: by('gacha') }, { title: '名稱含「' + raw.slice(0, 12) + '」的卡池' }));
    return S(...r);
  }
  if (q.length > 2 && !ascii) { const s = await V.shop(q); if (s) return S(s); } { const s = await V.fixtures({ mat: q }, {}); if (s) return S(s); } { const s = await V.costumes({ name: q.length > 2 ? q.replace(k.re('裝$'), '') : q }, {}); if (s) return S(s); }
  /* 相近：角色一字之差、歌名打錯 */
  const ch = CHAR.filter(([, n, a]) => [n, ...a.split('|')].some(x => !/^[a-z]+$/.test(x) && x.length > 1 && near1(k.key(x), q) && k.key(x).length <= 4)).map(x => ({ t: 'char', id: x[0], n: x[1] }));
  if (!ascii && q.length <= 4 && /[^ぁ-んー]/.test(q)) for (const [n, l] of I.map) if (n.length === q.length && near1(n, q)) l.filter(x => x.t === 'song' && (q.length > 2 || NICK.some(y => y[0].split('|').some(z => k.key(z) === n)))).forEach(x => { if (!ch.some(y => y.t === 'song' && y.id === x.id)) ch.push(x); });
  if (ch.length && ch.length <= 6) return S(V.pick(raw, ch.slice(0, 6), '沒有完全相同的名稱，列出相近的'));
  if (q.length < 3) return null; const best = []; for (const r of I.S) { let s = 0; for (const n of [r.title, r.title_tw, ...r.aliases]) if (n) { const v = k.key(n); if (Math.abs(v.length - q.length) > 3) continue; const y = sim(q, v); if (y.s > s) s = y.s; } if (r._kana && ascii && q.length > 4) { const v = loose(romaji(r._kana)); if (Math.abs(v.length - q.length) <= 3) s = Math.max(s, sim(loose(q), v).s); } if (s >= .74) best.push({ t: 'song', id: r.id, n: r.title, s }); }
  return best.length ? S(V.pick(raw, best.sort((a, b) => b.s - a.s).slice(0, 6), '沒有完全相同的名稱，列出相近的')) : null;
}
async function one(X, x) { const V = X.V; return x.t === 'song' ? V.song(x.id) : x.t === 'card' ? V.card(x.id) : x.t === 'event' ? V.event(x.id) : x.t === 'gacha' ? V.pool(x.id) : V.fix(x.id); }

/* 舊的入口：只要查表那一段的圖 */
export async function tableSpecs(env, text, jp) { const r = await answer(env, text, { jp: !!jp }); return r.specs || []; }
