/* 聊天頁「/」指令：圖表清單與解析。純資料與純函式，Worker 直接 import、瀏覽器用 import('/js/hicmd.js')；不要放 DOM 或網路。 */
/* ---------- 即時圖表 ----------
   [代號, 指令名稱, 圖名, 說明, 參數（who 玩家、two 兩位、page 頁碼、tier 段位、ranks 名次範圍、''), 白話關鍵字]。計算在 js/hichart-build.js，畫在 js/hichart.js。
   指令由 parseCommand 解析（後端與前端選單共用），認得的直接出圖、不經過 AI、不扣額度。 */
export const HI_CHARTS = [
  ['rounds', '周回', '每小時周回表', '每小時打幾局、停車區間', 'who', '周回|週回|場次|局數|打幾局|跑幾場'],
  ['trace', '走勢', '分數與名次走勢', '分數、名次隨時間的曲線', 'who', '分數走勢|走勢|曲線|詳細|分數變化'],
  ['stops', '停車', '停車時間軸', '每天哪幾段沒跑', 'who', '停車|休息時間|休息|斷車'],
  ['speed', '時速', '近 24 小時時速', '每小時得到多少活動 P', 'who', '時速|速度|跑多快'],
  ['games', '單局', '單局活動 P 分布', '單局得分集中在哪', 'who', '單局|場均|每局|一局'],
  ['daily', '每日', '每日得分', '每天得多少、打幾局', 'who', '每日|每天|今天|日得分'],
  ['clock', '作息', '作息時鐘', '一天哪些鐘點在跑', 'who', '作息|幾點跑|什麼時候跑|鐘點'],
  ['recent', '最近', '最近 20 局', '逐局得分與間隔', 'who', '最近幾局|最近|逐局'],
  ['player', '玩家', '玩家總覽', '時速、分差、結算推估', 'who', '總覽|概況|玩家資料|狀況'],
  ['rankline', '名次', '名次變化', '名次高低起伏', 'who', '名次變化|排名變化|名次起伏'],
  ['vs', '對比', '兩人對比', '兩位玩家的走勢與數據', 'two', '對比|比較|誰比較快|vs|PK'],
  ['chase', '追趕', '前後名次追趕', '前後六名的分差與多久交會', 'who', '追趕|追上|被追|前後名次|分差'],
  ['top', '前百', '前百排名', '分數排行，25 名一頁', 'page', '前百|前一百|前100|排行榜|排名表'],
  ['speedtop', '時速榜', '時速排行', '近 1 小時跑最快的人', '', '時速榜|時速排行|誰最快|跑最快|誰跑得快'],
  ['online', '在線', '前百誰在跑', '前百名現在跑或休息', '', '在線|誰在跑|誰在線|誰在休息'],
  ['heatup', '加速', '加速與慢下來', '近 1 小時比近 3 小時快或慢的人', '', '誰在加速|誰在衝|加速|誰慢下來|減速'],
  ['ladder', '階梯', '前百分數階梯', '第 1～100 名的分數曲線', '', '階梯|分數分布'],
  ['gap', '分差榜', '最接近的名次', '相鄰名次差距最小的 20 組', '', '分差榜|最接近|咬很緊|卡位'],
  ['border', '榜線', '榜線與預測', '各段位目前分數與預測', '', '榜線表|榜線|分數線|檔線'],
  ['borderline', '榜線走勢', '榜線走勢', '段位線隨時間的曲線', 'tier', '榜線走勢|榜線曲線|榜線變化'],
  ['borderspeed', '榜線時速', '榜線時速', '各段位線每小時漲多少', '', '榜線時速|榜線速度|榜線漲多快'],
  ['final', '預測', '預測結算榜線', '預測值與可能區間', '', '預測|結算會多少|終線'],
  ['history', '歷屆', '歷屆結算榜線', '最近 15 期同一段位', 'tier', '歷屆|歷史榜線|往期|以前榜線'],
  ['matrix', '跨期', '跨期榜線對照', '最近幾期各段位對照表', '', '跨期|各期對照'],
  ['event', '活動', '活動總覽', '進度、加成角色、目前榜線', '', '活動總覽|活動進度|活動資訊|這期活動|活動'],
  ['me', '我的排名', '我的排名', '名次、差距；不在榜上就給最後出現的段位與時間', 'who', '我的排名|我的名次|我排第幾|我第幾名|我的狀況|最後出現'],
  ['b30', 'B30', '我的 B30', '30 張最佳譜面與實力值', '', '我的b30|b30'],
  ['gate', '大門', '大門升級逐級素材', '每一級要的素材與總量', 'unit', '大門升級|門升級|升級大門|大門素材|大門|升門'],
  ['mats', '素材', '豆森素材一覽', '圖示、稀有度與採集地點', '', '豆森素材一覽|素材一覽|素材圖鑑|豆森素材'],
  ['ranks', '名次範圍', '名次範圍比較', '一段名次的走勢與數據比較', 'ranks', ''],
];
/* 分享專區的現成圖表 [代號, 圖名, 白話關鍵字]：跟 js/pg-sharezone.js 的 CATS 同一批（tests/hichart.mjs 會對），畫的時候用站上最新資料重算 */
export const ZONE_CHARTS = [
  ['challenge', '挑戰 LIVE 最佳隊伍', '挑戰live隊伍|挑戰live'],
  ['power', '綜合力最高隊伍', '綜合力最高|最高綜合力'],
  ['unitteam', '同團同色最高倍率', '同團同色'],
  ['unitbest', '各團最高倍率隊伍', '最高倍率隊伍|推隊倍率'],
  ['skills', '★4 技能與張數', '技能一覽|技能數值'],
  ['fes', 'Fes 限定卡一覽', 'fes限定|fes卡'],
  ['wait', '距離上一張 ★4 的天數', '多久沒出卡|多久沒四星'],
  ['apphard', 'APPEND 定數最高 30 首', 'append最難|最難append'],
  ['mashard', 'MASTER 定數最高 30 首', 'master最難|最難master|最難的歌|最難歌曲'],
  ['easymas', 'MASTER 等級最低 30 首', 'master最簡單|最簡單master'],
  ['easyapp', 'APPEND 等級最低 30 首', 'append最簡單|最簡單append'],
  ['density', 'MASTER 每秒音符最多 30 首', '音符最密|每秒音符'],
  ['masnote', 'MASTER 音符最多 30 首', '音符最多'],
  ['short', '長度最短 30 首', '最短的歌|最短歌曲|歌曲長度'],
  ['evrate', '活動 P 係數最高 30 首', '歌曲係數|活動係數'],
  ['upcoming', '接下來的活動', '接下來的活動|未來活動|之後的活動'],
  ['nowbonus', '本期活動加成', '活動加成|本期加成|加成角色'],
  ['bonusq', '活動加成速查', '加成速查'],
  ['borders', '近 15 期榜線', '近期榜線'],
  ['wlborders', 'World Link 章節榜線', 'wl榜線|world link榜線'],
  ['t100', 'T100 最高 30 期', 't100最高'],
  ['hours', '名次與所需時數', '要跑幾小時|所需時數'],
  ['rate', '倍率與分數對照', '倍率對照'],
  ['rewards', '活動排名獎勵', '排名獎勵|活動獎勵'],
  ['pulls', '中獎機率與抽數', '抽卡機率|中獎機率|要抽幾抽'],
  ['curve', '抽數與機率曲線', '機率曲線'],
  ['gachas', '接下來的卡池', '接下來的卡池|未來卡池|卡池'],
  ['saving', '存石時間表', '存石|存水晶'],
  ['payrank', '每抽價格排行', '每抽價格|禮包排行|禮包'],
  ['paypass', '通行證比較', '通行證|月卡'],
  ['paybudget', '每月預算與抽數', '課金預算|每月預算'],
  ['payfact', '付費水晶與限購規則', '限購規則|付費水晶'],
  ['area', '區域道具每級加成', '區域道具'],
  ['growth', '劇情、專精與畫布', '專精加成|畫布'],
  ['boost', '體力倍率表', '體力倍率|火罐倍率'],
  ['gather', '豆森素材採集地點', '採集地點|豆森素材'],
  ['bdparty', '生日派對露水對照', '生日派對|露水'],
  ['birthdays', '生日月曆', '生日'],
  ['daily', '每日重置項目', '每日重置|每日任務'],
  ['strong', '綜合力的來源', '綜合力來源|怎麼變強'],
  ['score', '分數計算公式', '分數公式|計分'],
  ['day30', '新手 30 天項目表', '新手'],
];
export const MAX_RANKS = 10;   // 一次最多幾位
/* 訊息以 / 開頭時怎麼處理：null 不是指令；{ help } 列出指令；{ jobs:[draw_chart 的參數] } 直接畫；{ ai } 交給 AI 挑圖 */
export function parseCommand(text) {
  const m = /^\s*[\/／]\s*([\s\S]*)$/.exec(String(text || '')); if (!m) return null;
  let s = m[1].normalize('NFKC').replace(/\s+/g, ' ').trim(); if (/^(?:指令|幫助|说明|說明|help|\?|)$/i.test(s)) return { help: true };
  if (s.length > 200) return { ai: true };
  const base = {}, take = (re, f) => { const x = re.exec(s); if (x) { s = (s.slice(0, x.index) + ' ' + s.slice(x.index + x[0].length)).replace(/\s+/g, ' ').trim(); f(x); } };
  take(/日服|\bjp\b/i, () => { base.server = 'jp'; }); take(/台服|臺服|\btw\b/i, () => {});
  /* /e名次（-名次）（期數） */
  const e = /^e\s*(\d{1,3})(?:\s*[-~到至]\s*(\d{1,3}))?(?:\s*[(#第 ]\s*#?第?\s*(\d{1,3})\s*期?\s*\)?)?$/i.exec(s);
  if (e) {
    const a = +e[1], b = e[2] ? +e[2] : a, lo = Math.min(a, b), hi = Math.max(a, b); if (e[3]) base.event_id = +e[3];
    if (lo < 1 || hi > 100) return { error: '名次要在 1～100 之間，例如 /e83 或 /e83-90 189' };
    if (lo === hi) return { jobs: ['rounds', 'trace'].map(chart => Object.assign({ chart, who: String(lo) }, base)) };
    const end = Math.min(hi, lo + MAX_RANKS - 1), jobs = [Object.assign({ chart: 'ranks', who: String(lo), who2: String(end) }, base)];
    for (let r = lo; r <= end; r++) jobs.push(Object.assign({ chart: 'rounds', who: String(r) }, base));
    return { jobs, note: end < hi ? '一次最多 ' + MAX_RANKS + ' 位，先畫第 ' + lo + '～' + end + ' 名' : '' };
  }
  take(/第\s*(\d{1,3})\s*期|#(\d{1,3})(?!\d)|(\d{1,3})\s*期/, x => { base.event_id = +(x[1] || x[2] || x[3]); });
  /* 指令名稱在最前面，後面接名次、名字或段位 */
  const w = s.split(' '), c = HI_CHARTS.find(x => x[1].toLowerCase() === w[0].toLowerCase() && x[4] !== 'ranks'), rest = w.slice(1);
  const zone = ZONE_CHARTS.find(x => x[1].replace(/\s/g, '').toLowerCase() === s.replace(/\s/g, '').toLowerCase()); if (zone) return { jobs: [Object.assign({ chart: 'zone', zone: zone[0] }, base.server ? { server: base.server } : {})] };
  const isNum = x => /^[Tt#]?\d{1,6}$/.test(x), num = x => x.replace(/^[Tt#]/, '');
  const un = [['ln', /leo\/?need|\bln\b|雷歐|教室/i], ['mmj', /more ?more ?jump!?|\bmmj\b|桃跳|舞台的/i], ['vbs', /vivid ?bad ?squad|\bvbs\b/i], ['wxs', /wonderlands.?showtime|\bwxs?\b|\bws\b/i], ['n25', /25時、?nightcord見?。?|25時|\bn25\b|\b25\b|niigo/i]].find(u => u[1].test(s));
  if (/大門|升門|門升級/.test(s)) { if (un) s = s.replace(un[1], ' ').trim(); if (!s.replace(/大門|升級|升門|逐級|每一?級|每個?等級|素材表?|材料|需要|門|豆森|逐等級|等級|的|表|圖|要|多少|什麼|哪些|\s/g, '')) return { jobs: [Object.assign({ chart: 'gate' }, un ? { unit: un[0] } : {}, base)] }; }
  if (c && c[4] !== 'unit') {
    const o = Object.assign({ chart: c[0] }, base);
    if (c[4] === 'who') { if (rest.length > 1 && rest.every(isNum)) return { jobs: rest.slice(0, MAX_RANKS).map(x => Object.assign({}, o, { who: num(x) })) }; if (rest.length) o.who = rest.join(' '); return { jobs: [o] }; }
    if (c[4] === 'two') { if (rest.length === 1) o.who2 = rest[0]; else if (rest.length === 2) { o.who = rest[0]; o.who2 = rest[1]; } else if (rest.length > 2) return { ai: true }; return { jobs: [o] }; }
    if (!rest.length) return { jobs: [o] };
    if (rest.length === 1 && isNum(rest[0]) && c[4]) { o[c[4]] = +num(rest[0]); return { jobs: [o] }; }
  }
  /* 白話：每個字都認得才直接畫，剩下看不懂的字就交給 AI */
  const words = HI_CHARTS.flatMap(x => x[5] ? x[5].split('|').map(k => [k.toLowerCase(), x]) : []).concat(ZONE_CHARTS.flatMap(x => x[2].split('|').concat(x[1].toLowerCase()).map(k => [k.toLowerCase(), ['zone', x[1], '', '', 'zone', '', x[0]]]))).sort((a, b) => b[0].length - a[0].length); let t = s.toLowerCase(), hit = [];
  words.forEach(([k, x]) => { const i = t.indexOf(k); if (i >= 0) { t = t.slice(0, i) + ' ' + t.slice(i + k.length); if (!hit.some(h => h[1][0] === x[0] && h[1][6] === x[6])) hit.push([s.toLowerCase().indexOf(k), x]); } });
  const nums = []; t = t.replace(/(?:第|t|#)?\s*(\d{1,6})\s*(?:名|位)?/g, (_, n) => { nums.push(n); return ' '; });
  t = t.replace(/請|幫我|幫|給我|給|我要|我想|想|要|看看|看|畫|顯示|產生|生成|輸出|出|圖片|圖表|圖|表|一張|張|目前|現在|當期|這期|本期|的|和|跟|與|及|還有|以及|是|有|多少|怎麼樣|如何|情況|資料|數據|名次|玩家|一下|了|嗎|呢|吧|我|[\s,，、。.?？!！+&~～-]/g, '');
  if (!hit.length || t || hit.length > 6) return { ai: true };
  hit.sort((a, b) => a[0] - b[0]); const jobs = [], big = nums.filter(n => +n > 100), small = nums.filter(n => +n <= 100 && +n > 0); let used = 0;
  for (const [, x] of hit) {
    const o = Object.assign({ chart: x[0] }, base);
    if (x[4] === 'zone') { jobs.push(Object.assign({ chart: 'zone', zone: x[6] }, base.server ? { server: base.server } : {})); continue; }
    if (x[4] === 'who') { if (big.length && !hit.some(h => h[1][4] === 'tier')) return { ai: true }; if (small.length) { used = 1; small.forEach(n => jobs.push(Object.assign({}, o, { who: n }))); } else jobs.push(o); }
    else if (x[4] === 'two') { if (small.length < 1 || small.length > 2) return { ai: true }; used = 1; jobs.push(Object.assign(o, small.length === 2 ? { who: small[0], who2: small[1] } : { who2: small[0] })); }
    else if (x[4] === 'tier') { const l = big.length ? big : small; if (l.length) { used = 1; l.forEach(n => jobs.push(Object.assign({}, o, { tier: +n }))); } else jobs.push(o); }
    else jobs.push(o);
  }
  if (nums.length && !used) return { ai: true };   // 數字沒有用上：意思可能不是我們猜的
  return { jobs: jobs.slice(0, 12) };
}
