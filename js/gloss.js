/* ---------- 術語小問號：頁面上出現 S6、倍率、P1、控分…這類玩家術語，就在後面加一個小「?」，點了在原地跳出一句話解釋（不換頁），有專門一則的再附「看教學」 ----------
   js/gx.js 開站後才載這支（主程式沒有預算）。只看主內容區（.sc-page）與詳情彈窗裡的短字串：標籤、表頭、小標題、短提示；
   長段落、按鈕、連結、輸入框裡不加。同一頁每個術語只標第一次出現的地方，一頁最多 MAX 個，免得滿版問號。
   術語表是繁中；英、日介面另把每個術語用介面詞典（APP._introTr）翻成當地的寫法再比（Team power、総合力…），簡中介面不加。
   不切開 React 管的文字節點，只在它後面插一個小元素：React 重畫時拿掉也沒關係，下一輪會補回來。
   可在導覽的「快速開關」關掉（<html class="sw-no-gl">）。 */

// 順序有意義：長的、比較具體的先比（「S6 倍率」要先於「S6」與「倍率」）
// 第三欄（選填）是上下文：同一個詞在別處意思不一樣的，要所在區塊（最近的卡片／段落）的字也對得上才標。
//   段位：榜線頁、回顧頁的「段位」是 T100、T500 這種名次段，跟排位賽的段位無關，只在排位賽的區塊標
//   倍率：站上幾乎都是隊伍技能倍率，但 EP 公式的「難度倍率」不是、「火倍率」是體力倍率，改用 lookbehind 分開
//   （專精、終章、天井這些看過站上出現的地方，意思都一致，不加限制）
const CTX_RANKED = /排位|ランクマ|Rank\s*Match/i, CTX_WL = /WL|World\s*Link|支援|章/i;
const TERMS = [
  ['S6\\s*倍率', '多少 S6 倍率建議搶 S6', null, 'S6＝一首歌裡第 6 次（最後一次）技能發動；這一段加分特別多，所以常被單獨拿出來算'],
  ['(?<![A-Za-z0-9])S6(?![0-9])', '什麼是 S6', null, 'S6＝一首歌裡第 6 次（最後一次）技能發動；這一段加分特別多，所以常被單獨拿出來算'],
  ['活動倍率', '活動倍率的詳細說明', null, '活動倍率（活動加成）：隊伍裡符合這期指定角色、屬性的卡給的 % 加成，越高每場拿到的活動 P 越多'],
  ['體力倍率|(?<!同)火倍率|火數|消耗體力|(?<![A-Za-z0-9\u3400-\u9fff])火\\s*\\d{1,2}(?![0-9])', '什麼是火（體力倍率）', null, '火＝每場多花的體力（Live Bonus）：多花體力換更多活動 P，火 0 是 ×1、火 1 是 ×5、火 3 是 ×15、火 10 是 ×35'],
  ['(?<!難度)倍率', '什麼是倍率', null, '倍率：把隊伍 5 張卡的技能 % 算成整隊的分數倍數；多人 LIVE 說的「倍率 3.7」＝1＋實效值 270%'],   // 「什麼是倍率」講的是隊伍技能倍率；EP 公式的「難度倍率」不是
  ['(?<![A-Za-z0-9])P1(?![0-9])', '什麼是 P1', null, 'P1＝多人 LIVE 第一個站位的玩家；房間順不順看 P1 的網路'],
  ['(?<![A-Za-z0-9])L1(?![0-9])', '什麼是 L1', null, 'L1＝這一車、這一小時的最後一場多人 LIVE'],
  ['拍蝦', '什麼是拍蝦', null, '拍蝦＝一直打「獨自一人的捉迷藏」（蝦）：遊戲裡最短的歌，約 74 秒，一小時能打約 30 場'],
  ['控分', '什麼是控分', null, '控分＝把活動結算的 P 停在自己想要的數字（例如推角生日）'],
  ['單裝', '什麼是單裝', null, '單裝＝推車時只有一台裝置，沒辦法常看訊息'],
  ['炸房|跳車', '什麼是炸房／跳車', null, '炸房＝進歌前退出，同房的人會被踢出；跳車＝進歌後才退出，不影響其他人這一場'],
  ['雙開|多開', '什麼是雙開', null, '雙開＝一個人同時用兩台裝置進同一個多人房，補缺人的時段'],
  ['效益曲|效率曲', '效益曲 vs 效率曲', null, '效益曲＝單場 P 高、省體力但花時間；效率曲＝歌短、每小時 P 高但費體力'],
  ['色緞', '什麼是色緞', null, '色緞＝活動排名前三'],
  ['色牌', '什麼是色牌', null, '色牌＝活動排名前五'],
  ['專精', '什麼是專精', null, '專精：重複抽到同一張卡（或用心願純結晶）升級，最多 5 級，每級加表現力'],
  ['技能實效值|實效值|時效值', '多人 LIVE 的分數：倍率、FEVER、活躍加分', null, '實效值＝隊長技能% ＋ 其他 4 張技能% 合計 ÷ 5（例：115 ＋ 440 ÷ 5 ＝ 203%），代表整隊技能有多強，上限 288%'],
  ['FEVER', '多人 LIVE 的分數：倍率、FEVER、活躍加分', null, 'FEVER：多人 LIVE 中段的加分時段，這段時間的分數會變高'],
  ['綜合力', '基礎分數', null, '綜合力＝隊伍 5 張卡的數值加總再加上各種加成，越高打歌分數越高'],
  ['周回', '周回是什麼', null, '周回＝一小時能打完幾場（台服打蝦最高約 31 場）'],
  ['摸魚表', '我應該在野房選什麼歌', null, '摸魚表：每首歌每個難度每小時能拿多少活動 P，挑最輕鬆又幾乎不虧的打法'],
  ['時速', '如何快速計算時速', null, '時速＝每小時能拿多少活動 P；約等於 單場 P × 3600 ÷（歌長＋45 秒）'],
  ['推隊', '推隊的基本常見要素／如何養成一隻推隊', null, '推隊＝5 張都是高 % 分數加成卡的隊伍，在車隊裡負責把分數推高'],
  ['推車', '推車是什麼', null, '推車＝在車隊裡用推隊幫跑者把分數推高'],
  ['跑者', '跑者是什麼', null, '跑者＝車隊裡真的要衝活動排名的那個人'],
  ['共跑', '共跑群和車隊差在哪', null, '共跑＝幾個都想衝排名的人一起打多人 LIVE（多半五個都是跑者）'],
  ['車隊', '車隊是什麼', null, '車隊＝玩家為了衝榜在 Discord 等地方組的社群，固定一起打多人 LIVE'],
  ['私車', '什麼是私車', null, '私車＝熟人之間互助的車隊，周回與倍率要求很高'],
  ['野房', '野房須知', null, '野房＝遊戲裡隨機配對的多人房（不是車隊）'],
  ['刷隊長', '什麼是刷隊長', null, '刷隊長＝用同一位角色當隊長一直打歌，累積隊長次數、升角色等級'],
  ['(?<![A-Za-z])[Cc]fes|七彩慶典', '什麼是七彩慶典招募（Cfes）', null, 'Cfes＝七彩慶典招募（Colorful Festival）：以前每 3 個月一次的 Fes 池，卡不復刻'],
  ['(?<![A-Za-z])[Bb]fes|絢爛慶典', '什麼是絢爛慶典招募（Bfes）', null, 'Bfes＝絢爛慶典招募（Bloom Festival）：現在每 3 個月一次的 Fes 池，★4 機率加倍、卡不復刻'],
  ['PU\\s*條|附贈點數', '什麼是招募附贈點數（PU 條）', null, 'PU 條＝招募附贈點數：抽卡累積點數，滿 50 點必出 ★4、滿 100 點必出 PU 卡'],
  ['彩譜|(?<![A-Za-z])(?:APD|APPEND|Append)(?![A-Za-z])', '什麼是彩譜（APD）', null, '彩譜（APD）＝APPEND 難度：大多比 MASTER 更難，正常要三指以上'],
  ['天井|保底', '什麼是綠券', null, '天井＝同一池抽滿 300 抽（或 200 抽＋10 張兌換券）就能直接換一張當期 PU 卡'],
  ['綠券', '什麼是綠券', null, '綠券＝招募貼紙兌換券：10 張綠貼紙換 1 張，天井時可以抵抽數'],
  ['粉券', '什麼是粉券', null, '粉券＝限定招募貼紙兌換券：10 張粉貼紙換 1 張，限定池天井時可以抵抽數'],
  ['綠貼紙', '什麼是綠貼紙', null, '綠貼紙＝招募貼紙：每抽 1 抽拿 1 張，存夠就能換卡（天井）'],
  ['粉貼紙', '什麼是粉貼紙', null, '粉貼紙＝限定招募貼紙：限定池每抽 1 抽拿 1 張，存夠就能換卡'],
  ['活動加成', '什麼是活動加成', null, '活動加成：每期指定角色與屬性，隊伍放符合的卡，活動 P 會變多'],
  ['技能等級', '什麼是技能等級', null, '技能等級：用技能升級譜升，最高 Lv.4，技能效果會變強'],
  ['角色等級', '什麼是角色等級', null, '角色等級：用那位角色打歌、打挑戰 LIVE 就會漲，越高綜合力加成越多'],
  ['心願純結晶', '什麼是音符', null, '心願純結晶（俗稱音符）：可以拿來升專精或技能等級的素材'],
  ['技能升級譜', '什麼是技能升級譜', null, '技能升級譜：升卡片技能等級用的素材，活動交換所與排名獎勵拿得到'],
  ['挑戰\\s*LIVE', '什麼是挑戰 LIVE', null, '挑戰 LIVE：每天 1 次（凌晨 4:00 重置），拿水晶，也是升角色等級的主要方法'],
  ['World\\s*Link|(?<![A-Za-z])WL(?![A-Za-z])', '什麼是 World Link 活動', null, 'World Link（WL）：分章節、每章主打一位角色的大型活動，有章節榜與總榜'],
  ['應援活動', '什麼是應援活動', null, '應援活動：台服原創的節慶活動，選一個團體應援，打歌累積應援點數換獎勵'],
  ['終章', '什麼是 WL2 終章', null, '終章：World Link 所有章節結束後的綜合章節，所有角色都有活動加成'],
  ['(?<![A-Za-z])anvo(?![A-Za-z])|Another Vocal', '什麼是 anvo', null, 'anvo＝Another Vocal：同一首歌換別的角色唱的版本，用主唱卡交換'],
  ['大分卡|判卡|奶卡|P分卡|團分卡', '卡面技能種類（四星 Lv.4）', null, '卡面技能：大分卡＝分數加成、P 分卡＝Perfect 加分、團分卡＝同團越多越高、判卡＝判定變寬、奶卡＝回血'],
  ['排位賽', '排位賽是什麼／解鎖條件', null, '排位賽：以賽季為單位、玩家 1 對 1 比分數的對戰模式'],
  ['段位', '段位系統與初始段位', CTX_RANKED, '段位：排位賽的等級，從新手、青銅一路到大師'],
  ['月卡(?!玩偶)', '什麼是月卡', null, '月卡＝每月付費的任務通行證，期間每天多拿水晶與素材'],
  ['特訓', '', null, '特訓：★3、★4 卡練到等級上限後的進化，數值變高，還會換一張插圖'],
  ['榜線', '', null, '榜線＝某個名次目前需要的活動 P（例：T100 的榜線就是第 100 名的分數）'],
  ['活動\\s*P(?![A-Za-z])', '', null, '活動 P（活動點數）：活動期間打歌累積的點數，用來領獎勵和排名'],
  ['復刻', '', null, '復刻：以前的限定卡池再開一次，可以補抽當初錯過的卡'],
  ['常駐', '', null, '常駐：之後在一般招募也抽得到的卡，錯過也不怕'],
  ['(?<![A-Za-z])(?:AP|FC)(?![A-Za-z])', '', null, 'AP＝All Perfect（全部 Perfect）；FC＝Full Combo（整首沒斷連擊）'],
  ['Step-?up', '', null, 'Step-up：分好幾階的招募，每一階內容或價格不同，常只能用有償水晶'],
  // 下面這些教學大全沒有專門一則：第四欄是一句白話解釋，點「?」先跳出小卡（有對應教學的再附「看教學」）
  ['(?<![A-Za-z0-9])R(?:[89]\\d|1\\d\\d)(?![0-9])', '', null, 'R100＝曲目係數（活動倍率）：這首歌拿活動 P 的倍數，R100 是標準，R120 就多拿 20%'],
  ['Haruki', '', null, 'Haruki（Team-Haruki）：第三方的遊戲資料工具，能讀你帳號裡的卡片與隊伍；本站用它把你目前的隊伍帶進來（要先在 Haruki 專區讀取資料）'],
  ['(?<![A-Za-z0-9])T(?:\\d{2,5}|\\d{1,2}萬)(?![0-9])', '', null, 'T100＝活動排名第 100 名的分數（榜線）；T1000、T1萬以此類推'],
  ['摸魚表', '', null, '摸魚表：每首歌每個難度每小時能拿多少活動 P，挑最輕鬆又幾乎不虧的打法'],
  ['豆森|烤森', '什麼是烤森', null, '豆森（烤森）＝MySekai：遊戲裡可以採集素材、做家具、佈置的個人空間'],
  ['區域道具', '', null, '區域道具：在各個「世界」升級的道具，讓指定角色、團體或屬性的卡綜合力 +%'],
  ['MySekai\\s*大門', '', null, 'MySekai 大門：每個團體一扇，升級後那一團角色的卡綜合力 +%（VS 卡看支援團體，沒有支援團體取最高的一扇）'],
  ['(?<![的月卡])玩偶(?!全部)', '', null, '玩偶（娃）：MySekai 的角色玩偶家具，持有後那位角色的卡綜合力 +%（一套 S／M／L＝1%）'],
  ['推角', '', null, '推角＝你最喜歡的角色'],
  ['後排', '', CTX_WL, 'World Link 的後排（支援隊伍）：不上場，但依角色給活動 P 加成'],
  ['滿配', '', null, '滿配＝該拿的加成全部拿滿的配置'],
  ['一圖流', '', null, '一圖流＝把重點整理成一張圖'],
  ['(?<![A-Za-z])PU(?![A-Za-z\\s]*條)', '', null, 'PU＝Pick Up：卡池裡機率提升的卡'],
  ['虛擬歌手|(?<![A-Za-z])VS(?![A-Za-z])', '', null, '虛擬歌手（VS）＝初音未來、鏡音鈴、鏡音連、巡音流歌、MEIKO、KAITO'],
  ['場均', '', null, '場均＝每一場平均拿到的活動 P'],
  ['存石', '', null, '存石＝存水晶（玩家把水晶叫「石」）：替之後想抽的卡池留水晶'],
].map(([re, q, ctx, d]) => ({ re: RX(re), q: q || d, tut: !!q, ctx, d }));

// 上下文：從字的位置往外找最近的區塊（卡片、段落），看它的字有沒有 ctx 要的詞；找不到區塊就只看那個元素
const BLOCK = 'section,article,.set-card,.mk-card,.card,[class*="card"],li,tr';
function ctxOk(x, n) {
  if (!x.ctx) return true;
  const p = n.parentElement, blk = (p && p.closest(BLOCK)) || p;
  return !!blk && x.ctx.test((blk.textContent || '').slice(0, 2000));
}

const MAX = 10, MAXLEN = 32;
// 掃哪裡：頁面主內容＋卡片、角色、卡池這些詳情彈窗（以前只看 .sc-page，詳情裡的「特訓」「PU」沒有問號）
const BOXES = '.sc-page, #dbPickDlg, .modal[role="dialog"]';
const SKIP = 'summary,button,a,input,textarea,select,option,svg,code,pre,script,style,[role="button"],[role="tab"],[contenteditable],.gl-q,.tut-a,[data-nogl],.amp-mini,.amp-full,.gtag,.gp-tags,.gd-box,.gd-ch';   // 卡池類型標籤本身點了就有說明（js/app.js 的 _gTipClick）；js/guide.js 的「該抽哪個」已經用白話寫了
const root = document.documentElement;
let APP = null, used = new Map(), pageKey = '', t = 0, mo = null;

const CSS = `
.gl-q{display:inline!important;position:relative;box-sizing:border-box!important;width:15px!important;height:15px!important;
  min-width:15px!important;max-width:15px!important;min-height:15px!important;max-height:15px!important;padding:0 3.2px!important;
  flex:none!important;justify-self:start!important;align-self:center!important;text-align:center;white-space:nowrap;
  margin:0 1px 0 4px;border:1.3px solid currentColor;border-radius:50%!important;color:var(--text-3,#8b93ac);font:800 9.5px/15px var(--font-num,system-ui);cursor:pointer;opacity:.8;
  transition:color .15s,opacity .15s;user-select:none;-webkit-user-select:none}
/* 問號是 span：頁面上「.set-h span{flex:1;min-width:160px}」這類規則會把它撐成橫向的橢圓，上面的 !important 就是擋這個。
   display:inline＋「?」是一般文字（圓框是 inline 的邊框）：「?」前面不能斷行，標題折行時不會單獨掉到下一行 */
.gl-q::before{content:"?"}
.gl-pop{position:fixed;z-index:120;max-width:min(300px,calc(100vw - 24px));padding:10px 12px;border:1px solid var(--border,#d7dbe6);border-radius:12px;
  background:var(--card,#fff);color:var(--text,#222);box-shadow:0 12px 30px -10px rgba(0,0,0,.35);font-size:13px;line-height:1.6;font-weight:600}
.gl-pop button{display:inline-flex;align-items:center;min-height:32px;margin-top:6px;padding:0 10px;border:1px solid var(--border,#d7dbe6);border-radius:var(--r-pill);background:var(--card-2,#f4f5f9);color:var(--accent-deep,#087f8e);font:inherit;font-size:12px;font-weight:800;cursor:pointer}
.gl-q::after{content:"";position:absolute;inset:-15px;border-radius:50%}
.gl-q:hover,.gl-q:focus-visible{color:var(--accent-deep,var(--accent,#0eb3c5));opacity:1;outline:none}
.gl-q:focus-visible{box-shadow:0 0 0 2px var(--accent,#0eb3c5)}
:root.sw-no-gl .gl-q:not(.fh-q){display:none!important}
@media print{.gl-q{display:none!important}}
.gl-q.fh-q{background:none!important;appearance:none;-webkit-appearance:none}
.fh-t{display:block;margin:3px 0 2px;font-size:12px;font-weight:500;line-height:1.6;color:var(--text-3,#8b93ac)}
.fh-t[hidden]{display:none}
`;

/* 計算中心每一個數字輸入框的標籤後面都放「?」：點了在標籤下面展開一句說明（填什麼、單位、範圍）。
   用輸入框的 data-k 對 FH；跟術語問號不同，這個不分介面語言都加（說明文字由 js/i18n.js 照詞典翻），快速開關關掉術語問號也照樣留著。
   標籤本身標 data-nogl，術語問號就不會在同一個標籤再加一個 */
const FH = {
  power: '隊伍綜合力：編隊畫面顯示的總合力，例：250000（整數）',
  bonus: '活動加成：這期活動的加成合計，單位是 %，例：250 代表 +250%',
  skill: '實效值：隊長技能% ＋ 其他 4 張技能% 合計 ÷ 5，單位 %，例：203；上限 288。不知道就到「推隊倍率」分頁算好按「帶入共用設定」',
  s6: 'S6 實效值：第 6 次（最後一次）技能發動時的實效值，單位 %，上限 288；不確定就填跟上一欄一樣',
  score: '分數：一場打完的分數，直接填就不用綜合力推算',
  life: '結束剩餘 Life：排位對戰打完時剩下的 Life，影響活動 P；其他模式不用填',
  interval: '每場間隔：歌長以外每場還要花的秒數（載入、結算、選歌或等房），所有分頁共用；單人約 20～30，協力約 45～60，例：50',
  moyuLimit: '顯示筆數：表格最多列幾首歌',
  goal: '目標 EP：這期想衝到的活動 P 總數',
  cur: '目前 EP：現在已經有的活動 P',
  planHrs: '每天可玩：每天大約能打幾小時，可以有小數，例：2.5',
  leader: '隊長 %：隊長那張卡的技能加分，單位 %，例：115 代表 +115%（單卡，跟上面整隊的「倍」不同）',
  m1: '隊員 %：這張卡的技能加分，單位 %，範圍 20～160',
  m2: '隊員 %：這張卡的技能加分，單位 %，範圍 20～160',
  m3: '隊員 %：這張卡的技能加分，單位 %，範圍 20～160',
  m4: '隊員 %：這張卡的技能加分，單位 %，範圍 20～160',
  gcC: '持有水晶：付費加免費的合計',
  gcP: '已抽次數：這個卡池已經抽了幾抽（一抽一張貼紙）',
  gcV: '持有交換券：可以抵天井貼紙的券，一張抵 10 抽',
  gcDaily: '每天約存水晶：每天平均能拿到多少水晶',
  gcDays: '距目標卡池天數：離想抽的池還有幾天',
  spPlays: '每天打幾場：應援活動期間每天大約打幾場',
  spCur: '目前應援點數：活動畫面上目前的應援點數',
  stCur: '目前體力：遊戲裡的 Live Bonus（體力）現在有幾點',
  stMax: '上限：體力自然回復的上限，一般是 10',
  stTarget: '想回到幾點：要等體力回到多少',
  msFever: '體力倍率：豆森每次採集用的倍率，橘色體力 5、藍色體力 1',
  msStam: '消費體力總量：這段時間總共要花掉多少體力',
  ctrlNow: '目前活動P：控分前現在的活動 P',
  ctrlGoal: '目標活動P：想停在的活動 P（例：整數或生日數字）',
  natHr: '自然回復：這段時間有幾小時（每 30 分鐘回 1 點）',
  lCan: '大罐：打算用幾罐大罐，一罐回 10 點',
  sCan: '小罐：打算用幾罐小罐，一罐回 5 點',
  crys: '石換體：打算用水晶換幾次體力，一次 10 點',
  jRate: '水晶 CP：一塊錢大約換幾顆水晶，用來換算花費'
};
function fields() {
  document.querySelectorAll('.sc-page label input[data-k]').forEach(inp => {
    const h = FH[inp.dataset.k], lb = inp.closest('label'), t = lb && lb.firstElementChild;
    if (!h || !t || t === inp || t.querySelector('.fh-q')) return;
    t.setAttribute('data-nogl', '');
    const b = document.createElement('button'), p = document.createElement('span');
    b.type = 'button'; b.className = 'gl-q fh-q'; b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-label', '說明');
    p.className = 'fh-t'; p.hidden = true; p.textContent = h;
    b.onclick = e => { e.preventDefault(); e.stopPropagation(); p.hidden = !p.hidden; b.setAttribute('aria-expanded', String(!p.hidden)); };
    t.append(b, p);
  });
}

const off = () => root.classList.contains('sw-no-gl') || /^zh-(Hans|CN)/i.test(root.lang || '');

/* 英、日介面：畫面上的字已經被翻掉，繁中的式子對不上。每個術語把式子裡的純中文寫法丟給介面詞典翻，
   翻得出來就加進式子（英文前後不能接字母，Team power 不會比到 Teams）；S6、P1、WL 這類英數寫法原本就比得到。詞典還沒載好時不記住，下一輪再算 */
let LT = null, LTlang = '';
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function terms() {
  const l = root.lang || '';
  if (!/^(en|ja)/.test(l)) return TERMS;
  if (LT && LTlang === l) return LT;
  const en = /^en/.test(l), tr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };
  let any = false;
  const out = TERMS.map(x => {
    const alts = x.re.source.replace(/\\s\*/g, ' ').replace(/\(\?<?[!=][^)]*\)/g, '').split('|').filter(a => /[\u3400-\u9fff]/.test(a) && !/[\\[\]()?*+]/.test(a));
    const loc = [...new Set(alts.map(a => { const t = tr(a); return t && t !== a && t.length < 40 ? t.trim() : ''; }).filter(Boolean))];
    if (!loc.length) return x;
    any = true;
    return Object.assign({}, x, { re: RX(x.re.source + '|' + loc.map(t => en ? '(?<![A-Za-z])' + esc(t) + '(?![A-Za-z])' : esc(t)).join('|')) });
  });
  if (any) { LT = out; LTlang = l; }
  return out;
}
const curPage = () => (APP && APP.state && APP.state.page) || '';

function clear() { document.querySelectorAll('.gl-q:not(.fh-q)').forEach(b => b.remove()); used = new Map(); }

// 已經插好的問號：前面那段字還在、還對得上才留著
function prune() {
  used.forEach((b, q) => {
    const tn = b.previousSibling;
    const ok = b.isConnected && (b._hd ? b._hd.isConnected && b.parentNode === b._hd : tn && tn.nodeType === 3 && b._tn === tn && b._re.test(tn.nodeValue || ''));
    if (!ok) { b.remove(); used.delete(q); }
  });
}

function scan() {
  t = 0;
  if (!APP) return;
  try { fields(); } catch (e) {}
  const pg = curPage();
  if (off() || pg === 'tut') { if (used.size || document.querySelector('.gl-q:not(.fh-q)')) clear(); return; }
  if (pg !== pageKey) { clear(); pageKey = pg; }
  prune();
  if (used.size >= MAX) return;
  const boxes = [...document.querySelectorAll(BOXES)]; if (!boxes.length) return;
  const TT = terms(), maxLen = /^en/.test(root.lang || '') ? MAXLEN * 2 : MAXLEN;   // 英文同一個標籤字數多一倍
  const adds = [];
  for (const box of boxes) {
  const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const v = n.nodeValue; if (!v || v.length > maxLen || !/\S/.test(v)) return NodeFilter.FILTER_REJECT;
      const p = n.parentElement; if (!p || p.closest(SKIP)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  for (let n = w.nextNode(); n && used.size + adds.length < MAX; n = w.nextNode()) {
    const nx = n.nextSibling; if (nx && nx.nodeType === 1 && nx.classList.contains('gl-q')) continue;
    const v = n.nodeValue;
    const hit = TT.find(x => !used.has(x.q) && !adds.some(a => a.x.q === x.q) && x.re.test(v) && ctxOk(x, n));
    if (!hit) continue;
    const p = n.parentElement; if (!p.getClientRects().length) continue;   // 收起來、藏起來的不算
    // 一列一列重複的清單（活動資料的排名獎勵）：問號只標在第一列會像漏標，改放在該區的標題旁
    const row = p.closest('.ei-rw'), hd = row && row.closest('.mk-card') && row.closest('.mk-card').querySelector('.mk-h>b');
    if (row && (!hd || hd.querySelector('.gl-q'))) continue;
    adds.push({ n, x: hit, hd });
  }
  }
  adds.forEach(({ n, x, hd }) => {
    const b = document.createElement('span');
    b.className = 'gl-q'; b.setAttribute('role', 'button'); b.tabIndex = 0;
    b.title = x.d || '看教學：' + x.q; b.setAttribute('aria-label', x.d ? '解釋：' + x.d : '看教學：' + x.q);
    b._tn = n; b._re = x.re; b.dataset.q = x.q;
    if (hd) { b._hd = hd; hd.appendChild(b); } else n.parentNode.insertBefore(b, n.nextSibling);
    used.set(x.q, b);
  });
  if (mo) mo.takeRecords();   // 自己插的不要再觸發一輪
}

/* 白話解釋的小卡：點「?」跳出、點別處或 Esc 收起；有對應教學的附「看教學」 */
let pop = null;
function popClose() { if (pop) { pop.remove(); pop = null; } }
function popOpen(b) {
  popClose();
  const x = TERMS.find(t => t.q === b.dataset.q); if (!x || !x.d) return false;
  pop = document.createElement('div'); pop.className = 'gl-pop'; pop.setAttribute('role', 'tooltip');
  pop.textContent = x.d;
  if (x.tut) { const g = document.createElement('button'); g.type = 'button'; g.textContent = '看教學 →'; g.onclick = e => { e.stopPropagation(); popClose(); go(x.q); }; pop.appendChild(document.createElement('br')); pop.appendChild(g); }
  document.body.appendChild(pop);
  const r = b.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + 'px';
  pop.style.top = (r.bottom + 8 + h > innerHeight - 8 ? Math.max(8, r.top - h - 8) : r.bottom + 8) + 'px';
  return true;
}
function go(q) {
  if (!APP) return;
  const qa = (APP.state && APP.state.tutQA) || [];
  const x = qa.find(r => r.q === q);
  try { APP.go('tut'); } catch (e) { APP.setState({ page: 'tut' }); }
  APP.setState(x ? { tq: x.q, tcat: 'all', tOpen: { [x.cat + '::' + x.q]: 1 }, tutMore: false } : { tq: q.replace(/^什麼是\s*/, ''), tcat: 'all', tutMore: false });
  setTimeout(() => { try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {} }, 60);
}

const soon = () => { if (!t) t = setTimeout(scan, 450); };

/* 舊版 Safari（iPadOS／iOS 16.3 以前）不支援 lookbehind，new RegExp 會丟錯讓整站掛掉：不支援就拿掉 lookbehind 退而求其次 */
const RX = s => { try { return new RegExp(s); } catch (e) { return new RegExp(s.replace(/\(\?<[!=](?:\\.|\[[^\]]*\]|[^()\\])*\)/g, '')); } };

export function mount(app) {
  if (APP) return; APP = app;
  if (!document.getElementById('gl-css')) { const st = document.createElement('style'); st.id = 'gl-css'; st.textContent = CSS; document.head.appendChild(st); }
  const act = e => {
    if (pop && (e.type === 'click' ? !pop.contains(e.target) : e.key === 'Escape')) popClose();
    const b = e.target && e.target.closest && e.target.closest('.gl-q:not(.fh-q)'); if (!b) return;
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); e.stopPropagation();
    if (!popOpen(b)) go(b.dataset.q);
  };
  document.addEventListener('click', act, true);
  document.addEventListener('keydown', act, true);
  mo = new MutationObserver(recs => {
    for (const r of recs) {
      const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (el && el.closest && el.closest(BOXES)) { soon(); return; }
      if (r.type === 'childList' && [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches(BOXES) || (n.querySelector && n.querySelector(BOXES))))) { soon(); return; }
    }
  });
  mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  new MutationObserver(soon).observe(root, { attributes: true, attributeFilter: ['class', 'lang'] });
  soon();
}
