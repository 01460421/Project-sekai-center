// 效能預算：首屏會下載的檔案壓縮後不能超過上限。以前靠人手量（Chrome 節流 + 看 Network），
// 一次沒量就會悄悄長回去；現在每個 PR 都算一次 gzip 大小，超過就紅。
// 上限 = 現在的大小加一成左右；要調預算請連同原因一起改這個表，不要為了過關把數字往上抬。
// 用法：node tests/budget.mjs
import { gzipSync } from 'node:zlib';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

const KB = 1024;
const BUDGET = [
  // [路徑, 上限 KB（gzip）, 說明]
  ['app.html', 80, '殼層＋首頁模板（首屏必載）；其他頁的模板在 templates/，進頁才抓；彈窗模板（templates/m-*.html）2026/12 搬出去後約 67 KB，上限從 90 降到 80'],
  ['js/app.min.js', 255, '主程式（首屏必載）；2026/12 頁面專屬程式拆到 js/pg-*.js（進頁才載），從 274 KB 降到約 196 KB'],
  ['support.min.js', 15, '範本引擎（首屏必載，阻擋渲染）；2026/12 改載壓縮版（tools/build-min.py），22.3 → 13.6 KB，上限從 23 降到 15'],
  ['vendor/react.production.min.js', 8, 'React'],
  ['vendor/react-dom.production.min.js', 46, 'ReactDOM'],
  ['css/tokens.css', 6, '設計系統 2.0 色票＋舊變數相容層（首屏必載，在所有樣式之前）'],
  ['css/skins.css', 30, '顯示版本與合鳴專屬樣式（選了文青、舞台等版本才載）'],
  ['css/fonts.css', 8, '字型表（第一次畫面後才載）：2.0 只剩 Archivo＋JetBrains Mono，中文用系統黑體'],
  ['css/fonts-rounded.css', 170, '圓體字型表（進貼圖製作頁才載；內嵌 unicode-range 子集表，約 155 KB）'],
  ['js/ai.min.js', 380, 'AI 助手（登入核准後才載）'],
  ['js/car.min.js', 74, '車隊（進頁才載）；2026/12 加了多開（雙開／三開）編輯與排位，+0.6 KB；2026/12 多車不限車數（車數步進器、各車班表分批載入、舊機器人相容），+0.8 KB'],
  ['js/krkana.js', 5, '練歌房「平假名」：羅馬拼音轉平假名並對齊原文、在漢字上方標讀音（打開開關才載）'],
  ['js/maker.js', 60, '製作工具（進頁才載）'],
  ['js/recap.js', 12, '活動回顧與預測準確度（進頁才載）'],
  ['js/whatsnew.js', 7, '功能介紹與更新紀錄（進頁才載）'],
  ['js/hi.js', 36, 'hi 聊天頁（獨立頁 hi.html，不影響首屏）：接上 js/aplay.js（直接指令、AI 操作播放器）後 35 → 36，邏輯都在那支；對話清單、串流與斷線接續、附檔；不壓縮。2026/12 加隊伍卡片、站上資源下載、會動的頭像與站上工具橋接，17 → 約 21 KB；角色與年級、播歌接上後約 22 KB；開放訪客（額度顯示、登入提示、放不下時改用一年生）後約 24 KB，24 → 26；小窗模式（緊湊版標頭、給站長入口、頁面工具分流）後約 27.5 KB，26 → 28；小窗跟著目前頁面換的範例、步驟名稱翻譯後約 28 KB，28 → 29；自備金鑰（附檔、錯誤的處理按鈕、後端不支援時擋下）後約 31 KB，29 → 32；圖的更新／分享／接續、送出後停在問題頂端、小窗與首頁內嵌的訊息後約 34 KB（選單、最近用過、骨架與多圖導覽拆到 js/hiview.js），32 → 35'],
  ['js/hikeys.js', 13, '自己的 API 金鑰：設定面板與保管（按了或正在用才載）。加「找不到金鑰」、後端不支援、送出前比對金鑰後 12 → 13'],
  ['css/hikeys.css', 4, '上面那支與申請教學頁的樣式（一起載）'],
  ['data/ai-providers.js', 10, '各家供應商的網址、模型、價格、申請步驟（面板、教學頁、Worker 共用）'],
  ['js/hichar.js', 9, 'PRO SEK"AI" 的角色選擇器、Q 版頭像與主題色（聊天頁才載）'],
  ['css/hichar.css', 5, '上面那支的樣式（聊天頁才載）'],
  ['js/himusic.js', 17, 'PRO SEK"AI" 的音樂面板、播放列、歌曲卡片與播放引擎（聊天頁才載）'],
  ['js/aplay.js', 11, 'AI 與直接指令操作播放器的執行端、播放器裡的「用說的點歌」（聊天頁開始打字、AI 要播歌、按下按鈕才載）'],
  ['js/playcmd.js', 9, '「下一首」「音量 30」這類指令的解析（跟上面那支一起載）；八項新功能的說法加進來後約 7.7 KB，7 → 9'],
  ['js/musicpick.js', 9, '歌曲比對：直接指令與 Worker 的 play_music 共用（跟上面那支一起載）'],
  ['js/himusicback.js', 2, '從 PRO SEK"AI" 回來時把歌接回本站播放器（滑過或點入口才載）'],
  ['js/hitools.js', 24, 'hi 的工具定義與頁面對照（加上 draw_chart、make_chart 兩支畫圖工具的參數說明，21 → 24；加上讀頁面、操作頁面、讀車隊、給站長四支，19 → 21；純資料；Worker 也 import。瀏覽器只有 hi 用到站上工具時，由橋接的 iframe 載）'],
  ['js/hicmd.js', 12, '聊天頁「/」指令的清單與解析（輸入「/」才載；Worker 也 import）；加上 33 種只走「/」的圖、13 個分類與簡體關鍵字後約 11.3 KB，9 → 12'],
  ['js/hichart.js', 27, '聊天頁圖表的 canvas 繪圖（訊息裡有圖才載）；版型 17 → 26 種、點圖查詢、接續按鈕、全螢幕檢視（小窗母頁共用）後約 25.6 KB，12 → 27。不壓縮，測試靠原始碼對版型'],
  ['js/hichart-build.js', 29, '即時圖表的計算（橋接 iframe 裡、要畫即時圖才載）；段位卡、停車與離榜補回重算、每張圖帶接續指令後約 27.7 KB，16 → 29；新圖拆到 js/hichart-more.js'],
  ['js/hichart-more.js', 19, '只走「/」的 15 種圖（養成、機率、活動商店、角色檔案、我的檔案…）的計算：橋接 iframe 裡、用到才載'],
  ['js/hiview.js', 9, '聊天頁的「/」選單、最近用過、出圖骨架、多圖導覽（輸入「/」或訊息裡有圖才載）'],
  ['js/hibridge.js', 13, 'hi 的工具橋接（加上畫圖與最後出現段位，10 → 12；/app.html?hibridge=1 的 iframe 才載；主站不載）；新圖的參數檢查、台日榜線分開存後約 12.1 KB，12 → 13'],
  ['js/hidock.js', 31, '右下角小窗的母頁這一側（第一次打開小窗才載，不影響首屏）：外殼、讀目前頁面、代為操作、確認卡、寫入防線與約 640 個處理函式的權限名單；約 21.6 KB；確認卡列完整內容、防線補上表單與新 iframe、內嵌頁回傳重算結果、信箱與 QQ 遮蔽後約 26 KB，24 → 28。不壓縮：權限名單與判斷要能直接對照；首頁卡片原地聊天、放大到母頁後約 29.8 KB，28 → 31'],
  ['js/voice.js', 13, '語音助手的主體：彩球、字幕卡、喚醒詞、長按、設定（設定裡開了或打開設定頁才載，不影響首屏）'],
  ['js/live.js', 7, '即時對話的流程：連線、字幕、剩餘時間、工具、結束說明（選了即時對話、按下去才載）'],
  ['js/liveaudio.js', 5, '即時對話的收音與播放（跟 js/live.js 一起載）'],
  ['js/liveworklet.js', 1, '即時對話的收音處理器（跟 js/live.js 一起載）'],
  ['js/voicecmd.js', 2, '語音助手的固定說法：停止、打開某一頁、喚醒詞（跟 js/voice.js 一起載）'],
  ['js/voiceui.js', 6, '語音的畫面：狀態、字幕卡、停止鈕、長駐的小球（跟 js/voice.js 一起載）；加即時對話的剩餘時間與提醒、彩球讓開首頁的送出鈕，5 → 6'],
  ['js/voice-orb.js', 7, '語音彩球與螢幕邊框的畫法（跟 js/voice.js 一起載）'],
  ['css/voice.css', 6, '語音的樣式：彩球、邊框、字幕卡、聲音設定（跟 js/voice.js 或聊天頁一起載）'],
  ['js/mic.js', 7, '聽一句話：錄音、說完就停、瀏覽器辨識備援、多分頁的鎖（語音助手與聊天頁共用）'],
  ['js/speak.js', 6, '把字唸出來：自然語音與裝置語音（語音助手與聊天頁共用）'],
  ['js/sayset.js', 5, '語音的說明視窗與聲音設定（語音助手與聊天頁共用）'],
  ['js/hivoice.js', 5, '聊天頁的語音：唸出來、自動唸、麥克風鈕（聊天頁才載）'],
  ['js/saytext.js', 7, '把回答切成能唸的句子（聊天頁與後端 worker/src/tts.js 共用）'],
  ['js/voicehold.js', 2, '收音或唸回答時讓音樂先停（用到才載）'],
  ['js/hipage.js', 5, 'PRO SEK"AI" 跟小窗母頁說話的那一側（聊天頁才載）'],
  ['js/hifb.js', 7, '「給站長」的表單與回覆，小窗與 /prosekai 共用（聊天頁才載）'],
  ['js/helper.js', 40, '沒帶連結先選平台後約 38.8 KB，38 → 40；小幫手設定頁（獨立頁 helper.html，不影響首屏）：連結、儲存與草稿、模組、句子、圖片與裁切上傳、試算表、紀錄，約 25 KB；改成定稿版面並加跑者、權限、每張圖的預覽與小幫手接線後約 28.7 KB，28 → 31；加相框輪換與選卡、放大看圖、紀錄前後值、句子分類收合後約 32 KB，31 → 34；加 QQ 群的版本選擇、佈置問答的接線與挑小豬後約 36.6 KB，34 → 38；不壓縮'],
  ['js/helper-mods.js', 16, '上面那頁的設定說明表與檢查（純函式，tests/helper.mjs 直接測），約 10.5 KB；加跑者模組、分組與兩位跑者的說法後約 12.5 KB，12 → 14；加紀錄用的欄位名稱與前後值約 13.9 KB，14 → 15；加時數加權那一塊與時段的檢查、整理（跟機器人同一套規則，示範模式與測試也用這一份，所以留在這支）後約 15.6 KB，15 → 16'],
  ['js/helper-pic.js', 10, '上面那頁的圖片示意（照機器人圖片的版面與格子邊框）；加 QQ 版的小豬、兩行格子與長群名後約 8.7 KB，9 → 10'],
  ['js/helper-sample.js', 3, '圖片示意的範例資料與內建的字（由機器人的程式產生，跟真圖同一份）'],
  ['js/helper-link.js', 7, '上面那頁跟機器人 API 之間的資料形狀轉換（純函式，tests/helper-link.mjs 直接測）'],
  ['js/helper-attend.js', 7, '上面那頁的出勤：待確認、紀錄、統計、設定'],
  ['js/helper-more.js', 7, '上面那頁的試算表（自己的表＋對方的班表，從 js/helper.js 搬出來）、時段加權的編輯器、功能開關，約 5.6 KB；審查後加失敗重讀狀態、讀不到接手狀態、兩頁開關同步後約 6.6 KB'],
  ['js/helper-art.js', 5, '上面那頁的自繪布丁、蛋糕、花與圖示；加星星、音符、蝴蝶結、貓、小豬後約 4.7 KB，4 → 5'],
  ['js/helper-look.js', 14, '上面那頁的佈置班表問答：關鍵字判斷、答案轉樣式、畫面'],
  ['js/helper-qq.js', 7, '上面那頁給 QQ 群用的部分：隱藏用不到的設定、轉簡體、小豬清單；加整組配色（內建七組、照推角推色、檢查）後約 6 KB，6 → 7'],
  ['js/helper-gate.js', 6, '上面那頁的入口：選 QQ 或 Discord，兩邊各自的版面與官方標誌'],
  ['js/helper-pigpic.js', 9, '上面那頁的豬圈版示意圖：14 種圖照機器人的樣張畫'],
  ['js/helper-pig.js', 4, '上面那頁的豬圈版：換字、小豬的繁體名字、由誰負責'],
  ['css/helper-pig.css', 6, '豬圈版的樣式與示意圖的版面'],
  ['js/helper-board.js', 5.5, '設定頁「班表」「時數」的資料整理（純函式，tests/helper-board.mjs 直接測）：Discord 與 QQ 群兩種來源轉成同一個形狀、動作轉成要送的請求，約 4.7 KB；審查後加車號（第 2 車以後）、沒指定跑者的 P1、隔天同一個小時的代號、同一句失敗原因只說一次後約 5.1 KB，5 → 5.5；只有 helper.html 載'],
  ['js/helper-shift.js', 11.5, '設定頁「班表」「時數」兩頁的畫面（排位、對調、換人、代報、鎖班、確認報名、開砍班的對話框，時數表），約 10 KB。js/helper.js 已經在 40 KB 上限，所以放新檔；審查後加選車、QQ 群排班身分的唯讀判斷、送出中再按的提示、跨午夜合併回報、首頁數字跟著更新後約 10.7 KB，10.5 → 11；只有 helper.html 載；接上「成員」頁與指定跑者（P1 改成可以點、「我來跑」那顆、成員頁的分頁；畫面本身在 js/helper-roster.js）後約 11.0 KB，11 → 11.5'],
  ['css/helper-shift.css', 2.5, '上面兩頁的樣式，約 1.7 KB（css/helper.css 離 13 KB 上限只剩 1.4 KB，放不下）；加「成員」頁的清單、別名、對不到名字那一塊與可以點的 P1 後約 2.1 KB，2 → 2.5'],
  ['js/helper-roster.js', 12.5, '設定頁「成員」頁（清單、找人排序、改倍率／多開／綜合力／別名／改名、刪除、補別名）與班表上的指定跑者（P1 的選單、選時段、加同車跑者、我來跑），加上名冊的資料整理（純函式，tests/helper-board.mjs 直接測），約 10.5 KB。js/helper.js 與 js/helper-shift.js 都已經貼著上限，所以放新檔（設定頁才載，不影響首屏）；審查後加：只報到一部分時說明哪幾個沒報到並再問同車或另開一台、數字欄位沒動就不送（三位小數不被改掉）、只檢查有改到的欄位、空欄位不當成 0、存檔失敗的原因放進固定按鈕列、關掉對話框後失敗改用提示、存完把焦點放回那一列、候補的人不列進跑者人選、日期上限，約 12.1 KB，11 → 12.5'],
  ['css/helper-gate.css', 4, '入口的樣式'],
  ['css/helper.css', 13, '上面那頁的樣式，含圖片示意的版面；約 9 KB，7 → 11；加佈置問答與 QQ 版本選擇後約 11.1 KB，11 → 13'],
  ['js/qq.js', 38, 'QQ 群新版的成員網頁（獨立頁 qq.html，不影響首屏）：報班、班表、排名、我的、換顏色、示範資料'],
  ['css/qq.css', 5, '上面那頁的樣式'],
  ['js/pig.js', 19, '名片＋我的小豬的成員網頁（獨立頁 pig.html，不影響首屏）：名片與換底色、小豬養成、接飼料與每日運勢、時數排行與行事曆，約 16.7 KB；不壓縮'],
  ['js/pigkit.js', 10, '上面那頁的純函式（tests/pig-page.mjs 直接測）：連結、名片資料整理、底色對比、錯誤句子（共用的在 js/helper-boot.js）、接飼料的計分，約 9.9 KB'],
  ['js/pig-demo.js', 6, '上面那頁的示範資料（pig.html?demo=1 才載，全部是編的），約 4.6 KB'],
  ['css/pig.css', 4, '上面那頁的樣式（顏色沿用 css/qq.css 的變數），約 2.6 KB'],
  ['js/hicar.js', 8, 'PRO SEK"AI" 讀車隊資料的工具（橋接用到才載）'],
  ['js/hientry.js', 3, '本站進出 hi 的轉場與預載（滑過或點入口才載）'],
  ['js/himd.js', 8, 'hi 聊天頁的 Markdown 渲染器（純函式、不壓縮，tests/himd.mjs 直接測）；連結的安全修正（數學與程式碼不混進網址）後約 7.1 KB，7 → 8'],
  ['js/honor.min.js', 4, '稱號合成：照遊戲內名片把底圖、稀有度外框（img/honor/ 的遊戲內建框）、等級菱形、名次／段位圖、LIVE Master 卷軸數字疊起來（收集室、Haruki、活動資料用到才載）'],
  ['js/pcard.min.js', 20, '約 18 KB；帳號分析的「個人檔案」分頁：檔案卡、自訂樣式面板、Canvas 下載成圖片（切到那一頁才載）'],
  ['js/race.min.js', 19, '衝榜與活動工具：時速監控釘選、上期同時比較、歷屆終線疊圖、結算前提醒、目標線與 80% 區間、控分精準 P、持卡組隊與缺口、車隊試算、班表匯出與範例班表（js/gx.js 進排名／分析／活動／計算／車隊頁才載）'],
  ['js/racex.min.js', 11, '約 9.5 KB；衝榜補強：排名頁跟 1 小時前比的名次變化、分析中心的每小時場數熱力圖與活動 P 走勢疊圖（js/race.js 掛上後才載）'],
  ['js/uxfix.js', 6, '介面細節：計算中心數字欄範圍、設定頁分類跳轉目前區段、不存在網址提示、後台限管理員、頁首小圖示備援（js/gx.js 開站後載）'],
  ['js/pg-db.min.js', 24, '頁面模組：圖鑑類分頁（卡片、角色、家具、劇情…）的列表與詳情（進頁才載）；2026/12 加了角色讀音與團名搜尋、未開放劇情的共用判斷，21.4 → 22.7 KB'],
  ['js/pg-story.min.js', 6, '頁面模組：劇情閱讀器的時間線、角色生日、區域對話預覽與角色組合、防劇透開關、字級、分享網址（進劇情頁才載）'],
  ['js/storylog.js', 8, '劇情閱讀器的「整理台詞」：挑角色與關鍵字、勾選台詞、角色出場表、複製與存檔（按了才載）'],
  ['js/pg-story2.min.js', 10, '頁面模組：劇情閱讀器的全站台詞搜尋、閱讀設定（行距／底色／純文字）、書籤與閱讀進度、劇中時序、歌名連結（進劇情頁才載）'],
  ['js/pg-bot.min.js', 18, '頁面模組：菜根機器人介紹頁（進頁才載）'],
  ['js/pg-botadm.min.js', 10, '頁面模組：機器人管理（伺服器清單、設定、管理動作與確認、操作紀錄、站長的機器人狀態卡；進頁才載）'],
  ['js/pg-ratecalc.min.js', 6, '頁面模組：B30 頁的單曲評分計算（切到那個分頁才算，進頁才載）'],
  ['js/pg-wlsup.min.js', 15, '頁面模組：WL 後排加成計算與截圖辨識（進頁才載）'],
  ['js/pg-analysis.min.js', 7, '頁面模組：分析中心四個分頁的畫面整理（進頁才載）'],
  ['js/pg-evx.min.js', 3, '頁面模組：活動資料頁的「全部活動」格子（篩選、分頁）與角色詳情的登場活動時間軸（進活動資料或角色頁才載）'],
  ['js/charlast.js', 4, '活動分布的「角色」檢視：各角色距上次限定／Fes 新卡的天數（切到那個檢視才載）'],
  ['js/pg-borderdb.min.js', 4, '頁面模組：榜線資料庫與 WL 交換所規劃（進頁才載）'],
  ['js/pg-admin.min.js', 9, '頁面模組：後台儀表板與 AI 助手頁的畫面（進頁才載）'],
  ['js/pg-calc.min.js', 14, '頁面模組：計算中心各分頁的結果、表格與處理函式（進頁才載）'],
  ['js/pg-gachasim.min.js', 6.3, '頁面模組：抽卡模擬與保底計算（進頁才載；6→6.3：招募點數、天井期望的輸入保存）'],
  ['js/stkclean.min.js', 8, '貼圖製作器的「去掉原本的字」與擦除／修補筆刷（按了才載；含多尺度 PatchMatch 補洞）'],
  ['js/pg-quiz.min.js', 9, '頁面模組：小遊戲猜角色／猜封面／聽歌猜曲（進頁才載）；2026/12 載題、作答、換題從 app.js 搬進來，加上聽歌猜曲、極小裁切／音符數模式、分段提示與打字作答，約 7.5 KB'],
  ['js/pg-songs.min.js', 7.5, '頁面模組：歌曲清單的常用篩選與練習清單、英文介面的英文曲名、歌曲詳情的同作曲家／同團、各伺服器收錄與社群指法攻略（進歌曲頁或開歌曲詳情才載；加攻略連結與收錄資訊後約 4.8 KB；6→7.5：歌曲詳情的「AP 難易度表的評價」——六項參數、ギミック與升降註記的說明文字，約 6.8 KB）'],
  ['data/ap-notes.js', 70, 'AP 難易度表的逐譜參數、ギミック、升降註記與日文短評（tools/build-b30.py 產生；開歌曲詳情才載，約 61 KB，九成是短評原文）'],
  ['data/b30-consts.js', 32, '譜面定數表（B30、歌曲清單與詳情、Rate 計算共用；v36β 加了作者寫法的欄位後約 28 KB）'],
  ['data/song-en.js', 10, '英文介面曲名旁的官方英文名／羅馬拼音（英文介面才載）'],
  ['js/bgm.js', 5, '全站背景音樂的播放控制（使用者打開才載）；加每種外觀的歌單與選歌後約 4.2 KB，4 → 5'],
  ['js/soundfx.js', 22, '播放器的環繞音效與 10 段 EQ：訊號圖、分身播放與面板（打開面板或已開啟效果才載），約 20.5 KB；2026-12-27 加 Safari 用的整首解碼播放（修正音樂斷續）'],
  ['js/musicx.js', 6, '播放器的睡眠定時器與播放清單分享連結（js/amp.js 掛上播放器時載）；2026-12 修「剛好碰到換歌就不會停」，5 → 6 KB'],
  ['js/prefetch.js', 7, '接下來幾首先抓進快取：目前這首緩衝夠了才抓、抓不完就改邊載邊播（js/amp.js 掛上播放器時載）'],
  ['js/ampmix.js', 8, '換歌規則：跳過頭尾空白、緊接／淡入淡出／對拍、速度與音量倍率、播放事件（js/amp.js 掛上播放器時載）'],
  ['js/ampver.js', 6, '同一首的演唱版本即時對切、「更多」版本清單（打開播放器或切換版本才載）'],
  ['js/amploop.js', 8, '播放器的練習：段落循環、速度（打開練習、長按歌詞或下指令才載）'],
  ['js/amphist.js', 6, '聆聽紀錄：只存這台裝置，記錄與統計（第一首出聲後才載）'],
  ['js/ampsheet.js', 4, '播放器裡的整頁面板與歌曲列：聆聽回顧、智慧清單共用（打開曲庫面板才載）'],
  ['js/amprecap.js', 7, '最近播放、聆聽回顧與存成圖片（打開曲庫面板才載）'],
  ['js/ampsmart.js', 9, '智慧清單：條件挑歌與建立畫面（打開曲庫面板才載）'],
  ['js/ampext.js', 10, '播放器新功能的登記處：畫面位置、選單、指令；接上八項功能的登記後約 8.5 KB，7 → 10（js/amp.js 掛上播放器時載；功能本體各自用到才載）'],
  ['js/ampio.js', 11, '播放清單匯入、匯出、分享：檔案、文字、連結的讀寫與歌名比對、兩個視窗（按了才載）'],
  ['js/qrcode.js', 4, '分享播放清單的 QR 碼（按「顯示 QR 碼」才載）'],
  ['js/amplevel.js', 2, '每首音量自動拉平（第一次有歌時載）'],
  ['js/playerapi.js', 6, '播放器的對外介面 window.__player.cmd（站內 AI、用說的點歌；第一次呼叫才載）'],
  ['js/offlv.js', 2, '官方等級（含 +，日服 v7.2.0 新制）的讀取與比較：歌曲清單／詳情、B30、譜面模擬器共用（打開開關或搜尋「29+」才載）'],
  ['data/official-levels-jp.js', 4, '日服官方等級新制對照表（約 340 個譜面；打開「官方等級」才載）'],
  ['js/b30plus.js', 7, 'B30 產生器的推薦下一首、從 Haruki 帶入 FC／AP、練習清單（B30 畫完才載）'],
  ['js/starsel.js', 4, '星圖框選：框到的歌加入播放清單或練習清單（按了才載）'],
  ['js/pg-teampower.min.js', 9, '頁面模組：組隊綜合力與倍率的畫面整理與處理函式（進頁才載）'],
  ['js/isv.js', 5, '約 3.8 KB；隊伍技能值（ISV）：隊長／總和、每張卡怎麼算（理論技能倍率表點開詳情、進階計算算完最佳隊才載；純函式＋畫面資料，不壓縮）'],
  ['js/teampow.js', 6, '組隊綜合力與倍率的算式（純函式、不壓縮，tests/teampower.mjs 直接 import；js/pg-teampower.js 進頁才載，tests/teampower.mjs 也用）'],
  ['js/chartsim.min.js', 46.8, '全模擬譜面預覽的引擎：即時落下畫面、音訊同步、打擊音合成、設定面板、截圖與錄影、全螢幕外殼（2026/12 加遊玩設定與隊伍 30 → 33 KB；再加設定照遊戲 LIVE 設定重排、判定檔位、打擊音種類與長押持續音 33 → 36 KB）（js/pg-chartsim.js 進頁才載）；2026/12 跟手改版加 WebAudio 單一時鐘（解碼播放、getOutputTimestamp 換算）、單調時鐘與回歸追音訊、靜態背景層、掉格降畫質，36 → 38 KB；2026/12 六路檢查後的修正（延遲校正隨變速換算、本機音檔與譜面對齊、打擊音排程與取消、文字與版面快取、暫停時不重繪、載入失敗與釋放的收尾），38 → 42 KB；2026/12 照遊戲：一鍵照遊戲、官方 combo 圖、自繪 combo 照遊戲畫面與 combo 字型，42 → 43 KB；2026/12 設定改成獨立的設定視窗（9 個分類、跨分類搜尋、焦點鎖定與 Esc／背景關閉、全螢幕外殼裡也能開），43 → 46 KB；2026/12 App（TWA）閃爍修正：Android／ChromeOS 不用 desynchronized 畫布、重排後 250ms 不算掉格，46 → 46.1 KB；2026/12 選曲列與控制列收合、選歌後捲到舞台、別名搜尋（共用 js/songsearch.js）與找不到提示、設定「常用」頁、判定選擇改成固定彈窗，46.1 → 46.8 KB'],
  ['js/csplay.min.js', 20, '全模擬譜面預覽的遊玩模式：多點觸控、鍵盤與滑鼠判定、暫停選單與結果（關掉 AUTO 才載）；2026/12 加各音符種類判定窗、Flick 補判、倒數、判定字與 combo 自繪快取、自動校準，12 → 16 KB；再加防誤吃（手指底下優先的兩輪配對、別指佔用判斷）與像遊戲的寬鬆 Flick（滑動軌跡回看、早按 Flick 補判），16 → 17 KB；2026/12 Flick 改照手指開始撥的時刻判定（判定窗夾限、停頓後重新起算）、長條中繼看手指位置、鍵盤可打尾端 Flick、切到背景與暫停的收尾、HUD 最小字級，17 → 20 KB'],
  ['js/csfun.min.js', 2, '全模擬譜面預覽的趣味模式（全部 Flick／Trace／關鍵、音符速度 1 或 16、遮住半邊軌道；練習分頁打開才載），約 1.5 KB'],
  ['js/csdiag.min.js', 6, '全模擬譜面預覽遊玩模式的診斷記錄（觸控事件、軌道換算、判定、版面與每格間隔；設定「錄製診斷記錄」打開才載），約 5 KB'],
  ['js/pg-chartsim.min.js', 2, '頁面模組：全模擬譜面預覽的掛載與站上資料交接（進頁才載）'],
  ['js/sus.js', 6, '官方譜面（SUS）解析與譜面模型：譜面預覽產生器與全模擬譜面預覽共用（純函式、不壓縮）'],
  ['js/pg-wallpaper.min.js', 12, '頁面模組：桌布專區的選卡、設定與下載（進頁才載）；2026/12 加了「進階」自訂（改字、字型、配色、濾鏡、多張卡、自己的圖、自訂尺寸、存組合、分享連結）與台服／日服卡清單，7 → 11 KB；2026/12 手機捲動時的小預覽列、手機預設尺寸、位置拉桿停用判斷、組合上限與刪除復原，11 → 12 KB'],
  ['js/pg-profile.min.js', 16, '約 14 KB；頁面模組：帳號分析（以前是 iframe 內嵌的獨立頁 profile.html，2026/12 搬進主站）：查詢、總覽、角色、歌曲、挑戰 Live、卡片、豆森、比較；個人檔案卡在 js/pcard.min.js（進頁才載）'],
  ['js/pg-twpend.min.js', 3, '頁面模組：台服尚未實裝（日服有、台服還沒有的歌曲／卡片／活動，依預測的台服上線時間；進頁才載）'],
  ['data/tw-pending.js', 16, '台服尚未實裝的清單（tools/build-tw-pending.py 每天重算；進頁才載）'],
  ['js/pg-sharezone.min.js', 6, '頁面模組：分享專區的圖表清單、縮圖排隊、預覽與下載（進頁才載）'],
  ['js/sharecharts.min.js', 22, '分享專區的圖表引擎：42 張圖的計算與 7 種版型（js/pg-sharezone.js 進頁才載）'],
  ['js/wallart.min.js', 14, '桌布專區的繪圖引擎：前五種設計、直排、紙紋、調色與模糊、桌面圖示示意（js/pg-wallpaper.js 進頁才載）'],
  ['js/wallart2.min.js', 12, '桌布專區選到才載的設計：團體主題與極簡、拍立得、霓虹、復古海報、漫畫、月曆（js/wallart.js 用到才載）'],
  ['data/team-power.js', 6, '組隊綜合力與倍率的加成表（台服；日服 team-power-jp.js 同形狀，進頁才載）'],
  ['js/playguard.js', 9, '播放守門員：卡住看門狗、斷網接續、重複前進防護、鎖定畫面控制（js/amp.js 掛上播放器時載）'],
  ['js/a11y.js', 6, '無障礙：換頁後焦點移到頁名＋aria-live 念頁名、側欄方向鍵移動、區塊標題、全站彈窗的 Esc／焦點鎖定／焦點歸還、重新載入後的「復原」（js/gx.js 開站後載）'],
  ['js/mobdb.js', 5, '手機精簡（圖鑑與內容）：篩選底部面板、條件計數與一鍵清除、長說明收合、詳情彈窗分頁籤（js/gx.js 開站後載）'],
  ['js/listnav.js', 5, '長列表的索引跳轉（歌曲字首、卡片年份、榜線期數）與「回到列表頂端」（js/gx.js 開站後載）'],
  ['js/tabbar.js', 9, '分頁籤選單：不橫滑、手機格子＋收合條、圖示與分組（js/gx.js 開站後載）'],
  ['js/rate.js', 15, '全站滿意度評分：自動詢問的小卡、評分表單（js/gx.js 開站後載）；2026/12 加了「附上目前頁面狀態」與預覽，+0.6 KB'],
  ['js/admrate.js', 7, '後台「滿意度」分頁的統計（只有管理員打開那個分頁才載）；2026/12 留言旁加了使用者附的頁面狀態（可點開重現），+0.3 KB'],
  ['js/mailset.js', 4, '「我的帳號」的提醒設定：Email 與推播同一張卡、客服回覆與每週摘要的同意（進「我的帳號」才載）'],
  ['js/social.min.js', 9, '設定跨裝置自動同步、公開個人頁、年度回顧與分享圖（登入核准或進「我的帳號」才載）'],
  ['js/siteann.js', 3, '站內公告橫幅：依伺服器與語言篩選（js/gx.js 開站後載）'],
  ['js/admann.js', 4, '後台「站內公告」分頁（只有管理員打開那個分頁才載）'],
  ['js/l2danim.js', 4, 'Live2D 檢視器的動作與表情：動作清單、Unity AnimationClip 解碼、中文名稱（live2d.html 載）'],
  ['js/mine.min.js', 9, '收藏延伸：卡池 PU 持有對照與結束提醒、卡片劇情／專精綜合力與比較、服裝來源、收集率圓環圖與持卡 JSON、角色串連、抽卡紀錄（js/gx.js 開站後載）', 'js/guide.js', 10, '新手導引：卡池「該抽哪個」、角色詳情的推薦卡與劇情入口、首頁「你上次看到這裡」（js/gx.js 開站後載）'],
  ['js/mine.min.js', 9, '收藏延伸：卡池 PU 持有對照與結束提醒、卡片劇情／專精綜合力與比較、服裝來源、收集率圓環圖與持卡 JSON、角色串連、抽卡紀錄（js/gx.js 開站後載）'],
  ['js/cdgrow.min.js', 4, '卡片詳情延伸：培育試算（等級、專精、劇情、特訓）與同一期／同角色的卡縮圖列（js/gx.js 開站後載），約 2.9 KB'],
  ['js/l2drec.js', 3, 'Live2D 檢視器的錄影：WebM（MediaRecorder）與 GIF（gifenc 從 jsDelivr 再延遲載）（按「錄影」才載）'],
  ['js/stkexp.js', 2, '貼圖製作器的 LINE／Discord 輸出尺寸預設（選了規格、按下載才載）'],
  ['js/mkguide.js', 5, '「製作」的素材總覽與二創參考對話框（按了才載；大多是說明文字，約 4.6 KB）'],
  ['js/l2dclip.js', 3, 'Live2D 動作解碼（CRC32、Unity AnimationClip、曲線求值、動作檔快取）：Live2D 檢視器（js/l2danim.js）與桌寵（js/pet.js）共用'],
  ['js/offdex.js', 8, '離線使用面板：哪些頁離線能開、「下載整個圖鑑」（隱藏 iframe＋sw.js 的 DEX 快取）（按了才載）'],
  ['js/hcfg.js', 2, '自訂首頁的拖曳排序（按住把手上下拖；js/gx.js 開站後載）'],
  ['js/swup.js', 3, '有新版本時底部浮出「點一下重新整理」（js/gx.js 開站後載；sw.js 的 BUILD 換了才會出現）'],
  ['js/vitals.js', 3, 'Web Vitals（LCP／CLS／INP）匿名回報（js/gx.js 開站後載；尊重匿名統計開關）'],
  ['js/oshi-home.js', 4, '首頁的「推角」小卡（可註冊的首頁區塊 id＝oshi；js/gx.js 有推角時開站閒下來才載）'],
  ['js/oshi-share.js', 4, '「我的推角」分享圖：Canvas 自繪 1080×1350（按「存成分享圖」才載）'],
  ['js/oshi.js', 38, '（原本約 25 KB 沒列預算，2026/12 加總覽、多位推角、推角提醒後約 35 KB）「我的推角」全螢幕頁：總覽（卡池／活動倒數、生日、持有率、劇情進度、歌曲、主題色、推角提醒）、卡面、歌曲、劇情、語音、鬧鐘（點了才載）'],
  ['js/artdl.js', 2, '卡面下載：fetch→blob 直接存檔、勾選多張打包 ZIP（按了才載；JSZip 從 cdnjs 再延遲載）'],
  ['data/sticker-ja.js', 18, '貼圖製作器的日文台詞索引（打字搜尋才載），日文與羅馬拼音搜尋用'],
  ['sw.js', 8, 'Service worker；2026/12 加了離線圖鑑（DEX 快取：錄製、斷網時退回）與新版本偵測（BUILD），6 → 8 KB'],
  ['data/stamps.js', 8, '資料檔戳記（每次開站都抓）'],
  ['data/songs-index.js', 40, '歌曲索引（歌曲頁）'],
  ['data/syslog.js', 40, '更新紀錄（閒置時才載）'],
  // ---- 2026/12 補列：首頁冷開一定會下載、以前沒有任何上限的程式與樣式（正式站實測有 31 支、合計 437 KB 不在這張表裡） ----
  ['css/polish.min.css', 21, '全站共用呈現層（每一頁的 <link>，阻擋渲染）：tools/build-css.py 去註解後的版本，約 19.1 KB（帶註解的原始檔 css/polish.css 是 34.9 KB，不上線）'],
  ['js/sb-fallback.js', 6, '載不到主程式時的備援畫面（app.html 的 <head> 就載）'],
  ['js/gx.min.js', 11, '開站後的延伸載入器（js/app.js 載；壓縮版 9.7 KB，原始檔 17.8 KB）'],
  ['js/gsearch.min.js', 20, '全站搜尋（頁首搜尋／⌘K；js/gx.js 開站閒下來載；壓縮版 18.4 KB，原始檔 27.2 KB）'],
  ['js/overlay.min.js', 6.5, '浮動層協調：彈窗排隊、底部浮動元件錯開（js/gx.js 開站後載；壓縮版 5.8 KB，原始檔 12.8 KB）'],
  ['js/haptics.min.js', 5, '震動回饋（js/gx.js 開站閒下來載；壓縮版 4.6 KB，原始檔 10.2 KB）'],
  ['js/tips.min.js', 8.5, '新功能小提示＋首頁「這週新功能」卡片（js/gx.js 開站後載；壓縮版 7.8 KB，原始檔 12.5 KB）'],
  ['js/errmsg.min.js', 9, '錯誤訊息與離線提示（js/gx.js 開站後載；壓縮版 8.1 KB，原始檔 11.8 KB）'],
  ['js/amp.js', 49, '播放器本體（js/gx.js 開站後載，約 44.3 KB；還沒壓縮，見 tools/build-min.py 的說明）'],
  ['js/viz.js', 12.5, '音樂波紋（js/amp.js 開站就載）'],
  ['js/offline.js', 13.5, '離線播放（js/amp.js 掛上播放器時載）'],
  ['js/songsearch.js', 7.5, '歌曲搜尋的比對（譯名、暱稱、羅馬拼音；js/gx.js 開站後載）'],
  ['js/gloss.js', 13.5, '術語小問號（js/gx.js 開站閒下來載）'],
  ['js/guide.js', 11, '新手導引（js/gx.js 開站後載）'],
  ['js/help.js', 14.5, '小幫手面板（js/app.js 開站閒下來載）'],
  ['js/report.js', 17.5, '站內「回報問題」（js/gx.js 開站閒下來載）'],
  ['js/ytlink.js', 7.5, '歌曲的 YouTube 連結（js/gx.js 開站閒下來載）'],
  ['js/discover.js', 8, '首頁的成員區塊（js/app.js 開站閒下來載）'],
  ['js/border-model.js', 5, '榜線預測模型的計算（首頁活動卡用）'],
  ['js/nameic.js', 4, '素材名稱旁的小圖（js/app.js 開站後載）'],
  ['js/rar.js', 4, '稀有度圖示（首頁就載）'],
  ['js/colframe.js', 2.5, '收集室邊框分頁（js/gx.js 開站後載）'],
  ['js/hires.js', 2.5, '放大的歌曲封面換高畫質（js/gx.js 開站閒下來載）'],
];
// 首頁冷開會抓的資料檔：每日排程會讓它們自然長大，超過只印「留意」、不算失敗（免得跟程式無關的每日提交把下一個 PR 擋住）
const DATA_WATCH = [
  ['data/borders-db.js', 43], ['data/tutorial-data.js', 41], ['data/lives-index.js', 28], ['data/sekai-data.js', 15.5], ['data/aliases.js', 14],
  ['data/event-art.js', 4], ['data/card-chara.js', 2.2], ['data/mysekai-events.js', 2], ['data/support-events.js', 1.6], ['data/tw-extra.js', 1.2],
];
// 首屏合計：開站一定會下載的那幾個檔
// 2026/12：補上以前漏算的 css/polish.min.css（阻擋渲染）與 js/sb-fallback.js（都在 app.html 的 <head>），support.js 換成實際載的壓縮版；同一批檔原本是 434.5 KB，壓縮與去註解後約 410 KB，上限不動
const FIRST = ['app.html', 'css/tokens.css', 'css/polish.min.css', 'js/app.min.js', 'support.min.js', 'js/sb-fallback.js', 'vendor/react.production.min.js', 'vendor/react-dom.production.min.js', 'data/stamps.js'];
const FIRST_MAX = 440;   // 2.0 拆模板之後約 404 KB；設計系統的目標是 380
// 首頁冷開合計：首屏那幾個檔＋開站後不等使用者動作就會載的程式（js/app.js、js/gx.js 的 boot()、js/amp.js 掛上時載的那批）。
// 單檔各有上限，這裡再看總量：一次加好幾支小檔、每支都沒超過，總量照樣會長
const HOME = FIRST.concat(['js/gx.min.js', 'js/overlay.min.js', 'js/errmsg.min.js', 'js/haptics.min.js', 'js/tips.min.js', 'js/gsearch.min.js', 'js/amp.js', 'js/ampmix.js', 'js/ampext.js', 'js/prefetch.js', 'js/offline.js', 'js/playguard.js', 'js/musicx.js', 'js/viz.js',
  'js/songsearch.js', 'js/gloss.js', 'js/guide.js', 'js/uxfix.js', 'js/hires.js', 'js/colframe.js', 'js/mine.min.js', 'js/cdgrow.min.js', 'js/a11y.js', 'js/mobdb.js', 'js/listnav.js', 'js/tabbar.js', 'js/rate.js', 'js/report.js', 'js/ytlink.js', 'js/siteann.js',
  'js/swup.js', 'js/vitals.js', 'js/hcfg.js', 'js/help.js', 'js/discover.js', 'js/border-model.js', 'js/nameic.js', 'js/rar.js']);
const HOME_MAX = 745;   // 2026/12 第一次列出來時 724 KB（同一批檔在壓縮 support／gx／gsearch／overlay／haptics／tips／errmsg 與 polish.css 去註解之前是 788 KB）

let fail = 0;
const gz = p => gzipSync(readFileSync(p), { level: 9 }).length / KB;
const rows = [];
for (const [p, max, why] of BUDGET) {
  if (!existsSync(p)) { console.log(`FAIL ${p}：檔案不存在`); fail++; continue; }
  const kb = gz(p), ok = kb <= max;
  if (!ok) fail++;
  rows.push([ok ? 'ok  ' : 'FAIL', p, kb.toFixed(1), String(max), why]);
}
// 每一頁的模板（templates/*.html）：進頁才抓，單頁上限 15 KB；車隊（約 35 KB）與 Haruki 專區（約 14 KB）是大頁，另訂上限
const TPL_MAX = { 'car.html': 40, 'db-page.html': 16 };   // db-page：12 種圖鑑共用的模板，2026/12 加了展開鈕、未上線標示與兌換所的價格列，14.9 → 15.4 KB
if (existsSync('templates')) for (const f of readdirSync('templates').filter(x => x.endsWith('.html')).sort()) {
  const p = 'templates/' + f, kb = gz(p), max = TPL_MAX[f] || 15, ok = kb <= max;
  if (!ok) { fail++; rows.push(['FAIL', p, kb.toFixed(1), String(max), '頁面模板（進頁才抓）']); }
}
const w = [4, Math.max(...rows.map(r => r[1].length)), 7, 5];
for (const r of rows) console.log(`${r[0]} ${r[1].padEnd(w[1])} ${r[2].padStart(w[2])} / ${r[3].padStart(w[3])} KB  ${r[4]}`);
const first = FIRST.filter(existsSync).reduce((a, p) => a + gz(p), 0);
const fok = first <= FIRST_MAX && FIRST.every(existsSync);   // 清單裡的檔不存在（改名、沒建置）也算失敗，不然會靜靜少算
if (!fok) fail++;
console.log(`${fok ? 'ok  ' : 'FAIL'} 首屏合計 ${first.toFixed(1)} / ${FIRST_MAX} KB（${FIRST.join('、')}）`);
{
  const miss = HOME.filter(p => !existsSync(p)), home = HOME.filter(existsSync).reduce((a, p) => a + gz(p), 0), ok = !miss.length && home <= HOME_MAX;
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} 首頁冷開合計 ${home.toFixed(1)} / ${HOME_MAX} KB（${HOME.length} 個檔${miss.length ? '；不存在：' + miss.join('、') : ''}）`);
  for (const [p, max] of DATA_WATCH) { if (!existsSync(p)) continue; const kb = gz(p); if (kb > max) console.log(`留意 ${p} ${kb.toFixed(1)} KB，超過 ${max} KB（資料檔，不算失敗；持續變大請看是否該拆或延後載）`); }
}
console.log(fail ? `\n${fail} 項超過預算：先想辦法瘦身；真的需要才調 tests/budget.mjs 的上限並寫明原因。` : '\n全部在預算內');
process.exit(fail ? 1 : 0);
