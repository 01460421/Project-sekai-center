/* 聊天頁「/」指令：圖表清單與解析。純資料與純函式，Worker 直接 import、瀏覽器用 import('/js/hicmd.js')；不要放 DOM 或網路。 */
/* ---------- 即時圖表 ----------
   [代號, 指令名稱, 圖名, 說明, 參數（who 玩家、two 兩位、page 頁碼、tier 段位、ranks 名次範圍、''), 白話關鍵字]。計算在 js/hichart-build.js，畫在 js/hichart.js。
   指令由 parseCommand 解析（後端與前端選單共用），認得的直接出圖、不經過 AI、不扣額度。 */
export const HI_CHARTS = [
  ['rounds', '周回', '每小時周回表', '每小時打幾局、停車區間', 'who', '周回|週回|場次|局數|打幾局|跑幾場|打幾場|幾場|幾局|幾把'],
  ['trace', '走勢', '分數與名次走勢', '分數、名次隨時間的曲線', 'who', '分數走勢|走勢|曲線|詳細|分數變化'],
  ['stops', '停車', '停車時間軸', '每天哪幾段沒跑', 'who', '停車時間|停車|休息時間|休息|斷車'],
  ['speed', '時速', '近 24 小時時速', '每小時得到多少活動 P', 'who', '時速|速度|跑多快'],
  ['games', '單局', '單局活動 P 分布', '單局得分集中在哪', 'who', '單局|場均|每局|一局'],
  ['daily', '每日', '每日得分', '每天得多少、打幾局', 'who', '每日得分|每天得分|今天得分|每日|每天|日得分|今天打多少'],
  ['clock', '作息', '作息時鐘', '一天哪些鐘點在跑', 'who', '作息|幾點跑|什麼時候跑|鐘點'],
  ['recent', '最近', '最近 20 局', '逐局得分與間隔', 'who', '最近幾局|最近20局|逐局'],
  ['player', '玩家', '玩家總覽', '時速、分差、結算推估', 'who', '總覽|概況|玩家資料|狀況'],
  ['rankline', '名次', '名次變化', '名次高低起伏', 'who', '名次變化|排名變化|名次起伏'],
  ['vs', '對比', '兩人對比', '兩位玩家的走勢與數據', 'two', '對比|比較|誰比較快|vs|PK'],
  ['chase', '追趕', '前後名次追趕', '前後四名的分差與多久交會', 'who', '追趕|追上|被追|前後名次|分差'],
  ['top', '前百', '前百排名', '分數排行，20 名一頁', 'page', '前百|前一百|前100|top100|排行榜|排名表|ランキング'],
  ['speedtop', '時速榜', '時速排行', '近 1 小時跑最快的人', '', '時速榜|時速排行|誰最快|跑最快|誰跑得快|誰時速最高'],
  ['online', '在線', '前百誰在跑', '前百名現在跑或休息', '', '在線|誰在跑|誰在線|誰在休息|誰在睡|誰停車|誰還在跑'],
  ['heatup', '加速', '加速與慢下來', '近 1 小時比近 3 小時快或慢的人', '', '誰在加速|誰在衝|加速|誰慢下來|慢下來|減速'],
  ['ladder', '階梯', '前百分數階梯', '第 1～100 名的分數曲線', '', '階梯|分數分布'],
  ['gap', '分差榜', '最接近的名次', '相鄰名次差距最小的 10 組', '', '分差榜|最接近|咬很緊|咬最緊|咬得緊|卡位'],
  ['border', '榜線', '榜線與預測', '各段位目前分數與預測', '', '榜線表|目前榜線|榜線|榜缐|分數線|檔線|boder|border|ボーダー'],
  ['borderline', '榜線走勢', '榜線走勢', '段位線隨時間的曲線', 'tier', '榜線走勢|榜線曲線|榜線變化'],
  ['borderspeed', '榜線時速', '榜線時速', '各段位線每小時漲多少', '', '榜線時速|榜線速度|榜線漲多快|榜線漲幅'],
  ['final', '預測', '預測結算榜線', '預測值與可能區間', '', '榜線預測|預測榜線|預測結算|結算預測|終線預測|預測|結算會多少|終線'],
  ['history', '歷屆', '歷屆結算榜線', '最近 15 期同一段位', 'tier', '歷屆榜線|歷屆|歷代榜線|歷史榜線|往期|以前榜線'],
  ['matrix', '跨期', '跨期榜線對照', '最近幾期各段位對照表', '', '跨期|各期對照'],
  ['event', '活動', '活動總覽', '進度、加成角色、目前榜線', '', '活動總覽|活動進度|活動資訊|這期活動|本期活動|活動倒數|活動|イベント'],
  ['me', '我的排名', '我的排名', '名次、差距；不在榜上就給最後出現的段位與時間', 'who', '我的排名|我的名次|我排第幾|我第幾名|我的狀況|最後出現|我現在多少分|我幾分'],
  ['b30', 'B30', '我的 B30', '30 張最佳譜面與實力值', '', '我的b30|b30|b20|b39|b40'],
  ['gate', '大門', '大門升級逐級素材', '每一級要的素材與總量', 'unit', '大門升級|門升級|升級大門|大門素材|大門|升門'],
  ['mats', '素材', '豆森素材一覽', '圖示、稀有度與採集地點', '', '豆森素材一覽|素材一覽|素材圖鑑|豆森素材'],
  ['ranks', '名次範圍', '名次範圍比較', '一段名次的走勢與數據比較', 'ranks', ''],
];
/* 分享專區的現成圖表 [代號, 圖名, 白話關鍵字]：跟 js/pg-sharezone.js 的 CATS 同一批（tests/hichart.mjs 會對），畫的時候用站上最新資料重算 */
export const ZONE_CHARTS = [
  ['challenge', '挑戰 LIVE 最佳隊伍', '挑戰live隊伍|挑戰live最佳|挑戰live'],
  ['power', '綜合力最高隊伍', '綜合力最高|最高綜合力'],
  ['unitteam', '同團同色最高倍率', '同團同色'],
  ['unitbest', '各團最高倍率隊伍', '最高倍率隊伍|最高倍率|推隊倍率|最強隊伍|最強隊|各團倍率'],
  ['skills', '★4 技能與張數', '技能一覽|技能數值|四星技能'],
  ['fes', 'Fes 限定卡一覽', 'fes限定|fes卡|cfes有誰|fes有誰|cfes卡|cfes限定'],
  ['wait', '距離上一張 ★4 的天數', '多久沒出卡|多久沒四星'],
  ['apphard', 'APPEND 定數最高 30 首', 'append最難|最難append|彩譜最難|最難的彩譜|最難彩譜'],
  ['mashard', 'MASTER 定數最高 30 首', 'master最難|最難master|最難的歌|最難歌曲|紫譜最難|最難的紫譜|一番難しい曲|哪首歌最難'],
  ['easymas', 'MASTER 等級最低 30 首', 'master最簡單|最簡單master|最簡單的紫譜|紫譜最簡單|最簡單的歌'],
  ['easyapp', 'APPEND 等級最低 30 首', 'append最簡單|最簡單append|最簡單的彩譜|彩譜最簡單'],
  ['density', 'MASTER 每秒音符最多 30 首', '音符最密|每秒音符'],
  ['masnote', 'MASTER 音符最多 30 首', '音符最多|物量王|物量最多|最多音符|物量排行'],
  ['short', '長度最短 30 首', '最短的歌|最短歌曲|歌曲長度'],
  ['evrate', '活動 P 係數最高 30 首', '歌曲係數|活動係數'],
  ['upcoming', '接下來的活動', '接下來的活動|未來活動|之後的活動|下一期活動|下期活動|下個活動|下一個活動|未來視|次のイベント'],
  ['nowbonus', '本期活動加成', '活動加成|本期加成|加成角色|加成誰|這期加成'],
  ['bonusq', '活動加成速查', '加成速查'],
  ['borders', '近 15 期榜線', '近期榜線'],
  ['wlborders', 'World Link 章節榜線', 'wl榜線|world link榜線'],
  ['t100', 'T100 最高 30 期', 't100最高|t100歷史最高|歷代最卷|最卷'],
  ['hours', '名次與所需時數', '要跑幾小時|所需時數|跑幾小時'],
  ['rate', '倍率與分數對照', '倍率對照'],
  ['rewards', '活動排名獎勵', '活動排名獎勵|排名獎勵|活動獎勵'],
  ['pulls', '中獎機率與抽數', '抽卡機率|中獎機率|要抽幾抽|抽中機率|抽咔機率|抽到機率|抽到當期機率|抽到四星的機率'],
  ['curve', '抽數與機率曲線', '機率曲線'],
  ['gachas', '接下來的卡池', '接下來的卡池|未來卡池|下個卡池|下個池子|下一個池|下個池'],
  ['saving', '存石時間表', '存石計畫|存石|存水晶'],
  ['payrank', '每抽價格排行', '每抽價格|禮包排行|禮包|課金|cp值|一抽多少錢|水晶價格|水晶多少錢|水晶哪個便宜|水晶便宜|課金推薦|儲值價格'],
  ['paypass', '通行證比較', '七彩通行證|通行證|月卡'],
  ['paybudget', '每月預算與抽數', '課金預算|每月預算'],
  ['payfact', '付費水晶與限購規則', '限購規則|付費水晶'],
  ['area', '區域道具每級加成', '區域道具'],
  ['growth', '劇情、專精與畫布', '專精加成|畫布'],
  ['boost', '體力倍率表', '體力倍率|火罐倍率|火的倍率'],
  ['gather', '豆森素材採集地點', '採集地點|豆森素材|素材在哪採|去哪採|在哪採|哪裡挖|哪裡採|在哪挖'],
  ['bdparty', '生日派對露水對照', '生日派對|露水'],
  ['birthdays', '生日月曆', '生日月曆|誰生日|誰的生日|生日'],
  ['daily', '每日重置項目', '每日重置|每日任務|日課|每天要做什麼|每天該做什麼'],
  ['strong', '綜合力的來源', '綜合力來源|怎麼變強'],
  ['score', '分數計算公式', '分數公式|計分|分數怎麼算'],
  ['day30', '新手 30 天項目表', '新手'],
];
/* ---------- 只走「/」的圖 ----------
   [代號, 指令, 圖名, 說明, 參數型態, 白話關鍵字, 誰算（w 由 worker 查表、b 由瀏覽器計算）, 分類, 範例]。
   工具定義已到長度上限，新主題一律加在這裡，不進 draw_chart。關鍵字也可以當指令名稱用（/判卡）。 */
export const MORE_CHARTS = [
  ['today', '今天', '今日總覽', '活動倒數、今天的場次與截止、最近生日', '', '今日|今天有什麼|今天', 'w', '活動', '/今天'],
  ['cal', '行事曆', '月曆', '活動、卡池、生日排在月曆上', 'month', '行事曆|日程表|行程表|行程|月曆', 'w', '活動', '/行事曆 1月'],
  ['evinfo', '活動', '單期活動', '一期活動的加成、活動卡與榜線', 'ev', '', 'w', '活動', '/活動 189'],
  ['nextup', '下次', '下次登場', '角色接下來的加成活動、新卡與卡池', 'char', '下次登場|下次', 'w', '活動', '/下次 宵崎奏'],
  ['story', '劇情', '劇情索引', '活動劇情大綱、主線、區域對話', 'text', '活動劇情|主線劇情|主線|區域對話|劇情', 'w', '活動', '/劇情 189'],
  ['card', '卡', '單卡詳情', '卡面、三圍、技能、出現過的活動與卡池', 'card', '卡片', 'w', '卡片', '/卡 1057'],
  ['skill', '技能卡', '技能分類', '判定、回復、加分各有哪些卡', 'text', '判卡|奶卡|分卡', 'w', '卡片', '/判卡'],
  ['pool', '卡池', '單一卡池', '期間、PU 卡與對應活動', 'pool', '', 'w', '卡片', '/卡池 872'],
  ['odds', '機率', '卡池機率', '每張 PU 卡的機率與天井', 'pool', '卡池機率', 'b', '卡片', '/機率 872'],
  ['mycards', '我的卡', '我的持卡', '收集率與缺少的卡', 'text', '我的卡片|我的收集率|我的持卡|我的四星|我有幾張四星', 'b', '我的', '/我的收集率'],
  ['song', '歌', '單曲詳情', '等級、音符數、定數、BPM、演唱角色', 'song', '歌曲', 'w', '歌曲', '/歌 74'],
  ['wall', '等級', '等級封面牆', '同一個等級的歌依定數排開', 'lv', '定數', 'w', '歌曲', '/MASTER 32'],
  ['lvdist', '定數分布', '難度分布', '各等級與定數有幾首歌', '', '難度分布|等級分布|歌曲定數', 'w', '歌曲', '/定數分布'],
  ['songrank', '效率曲', '效率曲排行', '同樣設定下每小時活動 P 最高的歌', 'text', '摸魚表|效率歌', 'b', '歌曲', '/效率曲 MASTER'],
  ['fires', '吃火', '吃火比較', '同一首歌吃 1～10 火的差別', 'song', '', 'b', '歌曲', '/吃火 74'],
  ['char', '角色', '角色總覽', '卡片張數、最近的 ★4、當主角次數', 'char', '', 'w', '角色', '/角色 宵崎奏'],
  ['unit', '團體', '團體總覽', '成員、★4 張數、最近箱活、歌曲數', 'char', '', 'w', '角色', '/團體 Leo/need'],
  ['profile', '檔案', '角色檔案', '生日、身高、聲優、興趣、喜歡的食物', 'char', '角色檔案', 'b', '角色', '/檔案 宵崎奏'],
  ['bday', '生日', '生日倒數', '還有幾天、歷年生日卡', 'char', '', 'w', '角色', '/生日 宵崎奏'],
  ['cmp', '比較', '兩者比較', '兩位角色、兩張卡、兩首歌或兩期活動', 'text', '', 'w', '角色', '/比較 宵崎奏 朝比奈真冬'],
  ['grow', '養成', '養成素材', '專精、技能、等級、劇情各要多少', 'grow', '專精|專精素材|技能升級素材|技能升級|卡片等級|劇情素材|養成素材', 'b', '養成', '/技能升級'],
  ['crank', '角色等級', '角色等級', '每級需要的經驗與綜合力加成', 'lv', '角色等級加成', 'b', '養成', '/角色等級'],
  ['cmission', '角色任務', '角色等級任務', '每種任務的門檻與經驗', 'char', '角色等級任務', 'b', '養成', '/角色任務'],
  ['areaup', '區域道具', '區域道具升級素材', '從幾級升到幾級要什麼', 'text', '', 'b', '養成', '/區域道具 桐谷遙 15 20'],
  ['chreward', '挑戰獎勵', '挑戰 LIVE 獎勵', '各分數門檻與連續遊玩獎勵', '', '挑戰live獎勵', 'b', '養成', '/挑戰獎勵'],
  ['lmission', 'LIVE任務', 'LIVE 任務', '本月點數門檻與獎勵', '', 'live任務獎勵|本月任務', 'b', '養成', '/LIVE任務'],
  ['evshop', '活動商店', '活動商店', '品項、單價與換滿需要的數量', 'ev', '活動交換所', 'b', '活動', '/活動商店 189'],
  ['evsong', '活動歌曲', '活動歌曲', '那一期活動的新歌', 'ev', '活動歌', 'b', '活動', '/活動歌曲 189'],
  ['shop', '兌換所', '兌換所', '能換什麼、要多少、什麼時候截止', 'text', '交換所', 'w', '豆森與兌換', '/兌換所 白金票券'],
  ['fix', '家具', '單件家具', '素材、尺寸、會說話的角色', 'text', '', 'w', '豆森與兌換', '/家具 12'],
  ['weather', '天氣', '豆森天氣', '每種天氣的限定素材', '', '豆森天氣', 'b', '豆森與兌換', '/天氣'],
  ['mine', '我的檔案', '我的檔案', '隊伍、綜合力、角色等級、AP 與 FC 數', '', '我的隊伍|我的綜合力|我的ap數|我的fc數|我的ap|我的fc|我的角色等級|我的稱號|我的水晶|我的推角|我的資料|我的等級', 'b', '我的', '/我的檔案'],
  ['menu', '目錄', '主題目錄', '可以查的全部主題', 'text', '', 'w', '其他', '/目錄'],
];
/* 選單與目錄的分類 [類名, 一句說明, 代號（空白分隔；z: 開頭是 ZONE_CHARTS，其餘是 HI_CHARTS 或 MORE_CHARTS）]。每個代號剛好出現一次 */
export const CATS = [
  ['我的', '自己的排名、檔案、持卡與成績', 'me mine mycards b30'],
  ['玩家', '第 1～100 名任一位', 'player rounds trace stops speed games daily clock recent rankline vs chase ranks'],
  ['排行', '前百排名、時速榜、誰在跑', 'top speedtop online heatup ladder gap'],
  ['榜線', '目前、預測與歷屆榜線', 'border borderline borderspeed final history matrix z:borders z:wlborders z:t100 z:hours'],
  ['活動', '當期、過去與接下來的活動', 'today cal event evinfo nextup evshop evsong story z:upcoming z:nowbonus z:bonusq z:rewards'],
  ['卡片', '卡片、技能與卡池', 'card skill pool odds z:skills z:fes z:wait z:pulls z:curve z:gachas z:saving'],
  ['歌曲', '單曲、等級、排行與效率', 'song wall lvdist songrank fires z:apphard z:mashard z:easymas z:easyapp z:density z:masnote z:short z:evrate'],
  ['角色', '角色、團體、生日與比較', 'char unit profile bday cmp z:birthdays'],
  ['隊伍', '倍率、綜合力與分數', 'z:challenge z:power z:unitteam z:unitbest z:rate z:strong z:score'],
  ['養成', '等級、專精、技能與任務', 'grow crank cmission areaup chreward lmission z:area z:growth z:boost z:daily z:day30'],
  ['豆森與兌換', '家具、大門、採集與兌換所', 'fix shop weather gate mats z:gather z:bdparty'],
  ['課金', '禮包、通行證與預算', 'z:payrank z:paypass z:paybudget z:payfact'],
  ['其他', '全部主題', 'menu'],
];
export const MAX_RANKS = 10;   // 一次最多幾位
/* 正體→簡體：只收這個檔的關鍵字用到的字，完整對照在 data/t2s-chars.js */
const TR = '週場數幾勢線詳細變車時間斷單點麼鐘總覽況資狀對較誰趕後還衝來減階緊檔漲預測結終會歷屆動進訊這現門級圖鑑範圍戰隊綜團強與張離沒難譜簡長係個視節獎勵機當計畫價禮課錢薦儲證費購規則區劇專體採裡曆項務該話魚養換兌氣稱號錄請幫給顯產輸樣據嗎問題學說裝貼開頭處參經認臺兩邊頁歐樂園見無飾們', SI = '周场数几势线详细变车时间断单点么钟总览况资状对较谁赶后还冲来减阶紧档涨预测结终会历届动进讯这现门级图鉴范围战队综团强与张离没难谱简长系个视节奖励机当计画价礼课钱荐储证费购规则区剧专体采里历项务该话鱼养换兑气称号录请帮给显产输样据吗问题学说装贴开头处参经认台两边页欧乐园见无饰们';
export const simp = x => { let o = ''; for (const c of String(x)) { const i = TR.indexOf(c); o += i < 0 ? c : SI[i]; } return o; };
const FILL = '請|幫我|幫|給我|給|我要|我想|想|要|看看|看|畫|顯示|產生|生成|輸出|出|圖片|圖表|圖|表|一張|張|目前|現在|當期|這期|本期|的|和|跟|與|及|還有|以及|是|有|多少|怎麼樣|如何|情況|資料|數據|名次|玩家|一下|了|嗎|呢|吧|我|哪個|哪些|哪裡|什麼時候|什麼|值得|划算|推薦|可以|最|誰|會|能|在|の|[\\s,，、。.?？!！+&~～-]';
let WORDS = null;
const words = () => WORDS || (WORDS = HI_CHARTS.concat(MORE_CHARTS.filter(x => x[6] === 'b')).flatMap(x => (x[5] ? x[5].split('|') : []).concat(x[6] === 'b' ? x[1] : []).map(k => [k, x]))
  .concat(ZONE_CHARTS.flatMap(x => x[2].split('|').concat(x[1]).map(k => [k, ['zone', x[1], '', '', 'zone', '', x[0]]]))).map(a => [simp(a[0].toLowerCase()), a[1]]).sort((a, b) => b[0].length - a[0].length));
/* 明顯是問句或主題的，不可當成玩家名字（/時速 怎麼算） */
const NOTNAME = new RegExp('^(?:' + simp('怎麼.*|如何.*|是什麼.*|什麼.*|多少.*|計算|提升|排行.*|任務|獎勵|攻略|教學|說明|歌曲?|卡片?|活動|劇情|服裝|貼圖|家具|卡池|兌換.*|榜線.*|誰.*|有(?:誰|哪些|什麼).*|(?:最新|新|最近的?)(?:歌|卡|服裝|衣服)|最(?:高|低|快|慢|強|多|少|難).*') + ')$', 'i');
const SOLO = ['top', 'speedtop', 'online', 'heatup', 'ladder', 'gap', 'border', 'borderspeed', 'final', 'matrix', 'event'];   // 不用再接名次或段位的圖
const BORD = ['borderline', 'borderspeed', 'final', 'history', 'matrix', 'borders', 'wlborders', 't100', 'hours'];
/* 訊息以 / 開頭時怎麼處理：null 不是指令；{ help, cat } 列出指令；{ error }；{ jobs:[draw_chart 的參數], note } 直接畫；
   { ai:true, topic, arg } 這裡看不懂，交給 worker/src/hi-query.js（topic 是已經認出的 MORE_CHARTS 代號、arg 是後面的字） */
export function parseCommand(text) {
  const m = /^\s*[\/／]\s*([\s\S]*)$/.exec(String(text || '')); if (!m) return null;
  let s = m[1].normalize('NFKC').replace(/\s+/g, ' ').trim(); const S0 = simp(s.toLowerCase());
  if (/^(?:指令|帮助|说明|help|\?|目录|能做什么|可以查什么|有哪些图|有什么图|图表|功能|)$/.test(S0)) return { help: true };
  const cat = /^(?:目录|说明|help) (\S{1,12})$/.exec(S0); if (cat) { const c = CATS.find(x => simp(x[0]).includes(cat[1]) || cat[1].includes(simp(x[0]))); if (c) return { help: true, cat: c[0] }; }
  if (s.length > 200) return { ai: true };
  const base = {}, take = (re, f) => { const x = re.exec(s); if (x) { s = (s.slice(0, x.index) + ' ' + s.slice(x.index + x[0].length)).replace(/\s+/g, ' ').trim(); f(x); } return !!x; };
  if (/日服|\bjp\b/i.test(s) && /[台臺]服|\btw\b/i.test(s)) return { ai: true };   // 兩服一起問是比較，不能只留一邊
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
  const one0 = simp(s.toLowerCase()).replace(/\s/g, ''), z0 = ZONE_CHARTS.find(x => simp(x[1].replace(/\s/g, '').toLowerCase()) === one0); if (z0) return { jobs: [Object.assign({ chart: 'zone', zone: z0[0] }, base)] };   // 圖名裡的「15 期」不是期數
  let page = 0; take(/第\s*(\d{1,2})\s*[頁页]/, x => { page = +x[1]; });
  take(/第\s*(\d{1,3})\s*期|#(\d{1,3})(?!\d)|(\d{1,3})\s*期/, x => { base.event_id = +(x[1] || x[2] || x[3]); });
  if (!s) return { ai: true };
  /* 只打數字＝第幾名 */
  const one = /^第?\s*(\d{1,3})\s*名?$/.exec(s); if (one && !page) return +one[1] >= 1 && +one[1] <= 100 ? { jobs: [Object.assign({ chart: 'player', who: String(+one[1]) }, base)] } : { ai: true };
  const two = /^第?\s*(\d{1,3})\s*名?\s*[-~到至]\s*第?\s*(\d{1,3})\s*名\s*(?:的?比[較较])?$/.exec(s); if (two) return parseCommand('/e' + two[1] + '-' + two[2] + (base.event_id ? ' ' + base.event_id : '') + (base.server ? ' 日服' : ''));
  /* 指令名稱在最前面，後面接名次、名字或段位 */
  const low = simp(s.toLowerCase()), flat = low.replace(/\s/g, ''), w = s.split(' '), w0 = simp(w[0].toLowerCase()), c = HI_CHARTS.find(x => simp(x[1].toLowerCase()) === w0 && x[4] !== 'ranks'), rest = w.slice(1);
  /* 「榜線 前百」「活動 榜線」：每一段都是單獨就能畫的指令，各出一張。連起來是一種圖的（榜線 時速、活動 獎勵）不拆 */
  const seg = low.split(/[\s、,，+]+|(?:和|跟|还有)/).filter(Boolean).map(k => (words().find(a => a[0] === k && SOLO.includes(a[1][0])) || HI_CHARTS.filter(x => SOLO.includes(x[0]) && simp(x[1].toLowerCase()) === k).map(x => [k, x])[0] || [])[1]);
  if (seg.length > 1 && seg.length <= 6 && seg.every(Boolean) && new Set(seg).size === seg.length && !words().some(a => a[0] === flat) && !MORE_CHARTS.some(x => simp(x[1]) === flat)) return { jobs: seg.map(x => Object.assign({ chart: x[0] }, base)) };
  const isNum = x => /^[Tt#]?\d{1,6}$/.test(x), num = x => x.replace(/^[Tt#]/, '');
  const more = MORE_CHARTS.filter(x => (x[1] + (x[5] ? '|' + x[5] : '')).split('|').some(k => { k = simp(k.toLowerCase()); return k === flat || k === w0; }))[0], arg = rest.join(' ');
  if (more && !(c && !arg) && !(more[0] === 'bday' && !arg)) {
    if (more[0] === 'cmp' && rest.length === 2 && rest.every(x => isNum(x) && +num(x) <= 100)) return { jobs: [Object.assign({ chart: 'vs', who: num(rest[0]), who2: num(rest[1]) }, base)] };
    if (more[6] === 'b' && (simp(more[1].toLowerCase()) === flat || !arg) && !/^(grow|areaup|songrank|fires|profile|mycards)$/.test(more[0])) return { jobs: [Object.assign({ chart: more[0] }, base)] };
    return Object.assign({ ai: true, topic: more[0], arg: simp(more[1].toLowerCase()) === flat || flat !== w0 && rest.length === 0 ? '' : arg, word: w0 }, page ? { page } : {});
  }
  const un = [['ln', /leo\/?need|\bln\b|雷歐|雷欧|教室/i], ['mmj', /more ?more ?jump!?|\bmmj\b|桃跳|舞台/i], ['vbs', /vivid ?bad ?squad|\bvbs\b|街[頭头]/i], ['wxs', /wonderlands.?showtime|\bwxs?\b|\bws\b|[樂乐][園园]/i], ['n25', /25時、?nightcord見?。?|25[時时点點]|\bn25\b|\b25\b|niigo|空[無无]一人/i]].find(u => u[1].test(s));
  if (/大門|升門|門升級|大门|升门|门升级/.test(s)) { let g = s; if (un) g = g.replace(un[1], ' ').trim(); if (!simp(g).replace(/大门|升级|升门|逐级|每一?级|每个?等级|素材表?|材料|需要|门|豆森|逐等级|等级|的|表|图|要|多少|什么|哪些|级|升到|我|\d{1,2}(?=要|级|$|素材|多少|需)|\s/g, '')) return { jobs: [Object.assign({ chart: 'gate' }, un ? { unit: un[0] } : {}, page ? { page } : {}, base)] }; }
  const lines = l => ({ jobs: l.slice(0, 4).map(n => Object.assign({ chart: 'borderline', tier: n }, base)) });
  if (c && c[4] !== 'unit') {
    const o = Object.assign({ chart: c[0] }, base);
    if (c[4] === 'who') { if (rest.length > 1 && rest.every(isNum)) return { jobs: rest.slice(0, MAX_RANKS).map(x => Object.assign({}, o, { who: num(x) })) }; if (rest.length) { if (NOTNAME.test(simp(arg))) return { ai: true }; o.who = rest.length === 1 && isNum(rest[0]) ? num(rest[0]) : arg.replace(/^第?\s*(\d{1,3})\s*名$/, '$1'); } return { jobs: [o] }; }
    if (c[4] === 'two') { if (rest.length === 1) o.who2 = rest[0]; else if (rest.length === 2) { o.who = rest[0]; o.who2 = rest[1]; } else if (rest.length > 2) return { ai: true }; return { jobs: [o] }; }
    if (/^(border|final)$/.test(c[0]) && rest.length && rest.every(x => isNum(x) && +num(x) > 0)) return lines(rest.map(x => +num(x)));   // /榜線 1000：完整段位卡
    if (!rest.length) { if (page) o.page = page; return { jobs: [o] }; }
    if (rest.length === 1 && isNum(rest[0]) && c[4]) { o[c[4]] = +num(rest[0]); return { jobs: [o] }; }
  }
  /* 白話：每個字都認得才直接畫，剩下看不懂的字就交給 AI */
  let t = words().some(a => a[0] === flat) ? flat : low, hit = [];   // 「榜線 時速」跟「榜線時速」一樣
  words().forEach(([k, x]) => { const i = t.indexOf(k); if (i >= 0) { t = t.slice(0, i) + ' '.repeat(k.length) + t.slice(i + k.length); if (!hit.some(h => h[1][0] === x[0] && h[1][6] === x[6])) hit.push([i, x]); } });
  /* 「歷屆榜線」「榜線預測」：榜線兩個字是修飾，不是另外再要一張。中間有「和、還有」才是兩張 */
  if (hit.some(h => BORD.includes(h[1][6] || h[1][0])) && !/和|跟|还有|以及|与|及|、|,|\+/.test(low)) hit = hit.filter(h => h[1][0] !== 'border');
  if (hit.some(h => h[1][4] === 'who')) t = t.replace(/今天|今日/g, ' ');
  const nums = []; t = t.replace(/(?:第|t|#)?\s*(\d{1,6})\s*(?:名|位)?/g, (_, n) => { nums.push(n); return ' '; });
  t = t.replace(new RegExp(simp(FILL), 'g'), '');
  if (/是什么|什么是/.test(low) || hit.some(h => h[1][0] === 'weather') && /如何|怎么样|今天|明天/.test(low)) return { ai: true };   // 問意思
  if (!hit.length || t || page || hit.length > 6) return { ai: true };
  if (hit.some(h => h[1][0] === 'history') && hit.some(h => h[1][0] === 'event')) return { ai: true };   // 「歷屆活動」是活動清單
  if (/(?:^|[^a-z])t ?\d{2}/.test(low) && hit.some(h => /^(speed|trace)$/.test(h[1][0]))) return { ai: true };   // T100 時速是榜線，不是第 100 名
  /* 「前百分數線」「前百榜線」連著寫是 T100 的線；中間有空白、頓號或「和」就是兩張圖 */
  const cutAt = /[\s,，、+和跟與与及]|還有|还有|以及/; if (hit.some(h => h[1][0] === 'top') && hit.some(h => h[1][0] === 'border')) { const p = hit.filter(h => /^(?:top|border)$/.test(h[1][0])).map(h => h[0]).sort((a, b) => a - b); if (!cutAt.test(low.slice(p[0], p[1]))) return { ai: true }; }
  hit.sort((a, b) => a[0] - b[0]); const jobs = [], big = nums.filter(n => +n > 100), small = nums.filter(n => +n <= 100 && +n > 0); let used = 0;
  for (const [, x] of hit) {
    const o = Object.assign({ chart: x[0] }, base);
    if (x[4] === 'zone') { if (base.event_id) return { ai: true }; jobs.push(Object.assign({ chart: 'zone', zone: x[6] }, base.server ? { server: base.server } : {})); continue; }
    if (x[6] === 'b') { if (nums.length || /^(grow|areaup|songrank|fires|profile|mycards)$/.test(x[0])) return { ai: true }; jobs.push(o); continue; }
    if (x[4] === 'who') { if (big.length && !hit.some(h => h[1][4] === 'tier')) return { ai: true }; if (small.length) { used = 1; small.forEach(n => jobs.push(Object.assign({}, o, { who: n }))); } else jobs.push(o); }
    else if (x[4] === 'two') { if (small.length < 1 || small.length > 2) return { ai: true }; used = 1; jobs.push(Object.assign(o, small.length === 2 ? { who: small[0], who2: small[1] } : { who2: small[0] })); }
    else if (x[4] === 'tier') { const l = big.length ? big : small; if (l.length) { used = 1; l.forEach(n => jobs.push(Object.assign({}, o, { tier: +n }))); } else jobs.push(o); }
    else jobs.push(o);
  }
  if (nums.length && !used) return { ai: true };   // 數字沒有用上：意思可能不是我們猜的
  return { jobs: jobs.slice(0, 12) };
}
