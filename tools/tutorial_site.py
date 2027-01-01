"""教學大全的站上編修（tools/build-tutorial.py 每次重建都會套用；也可以單獨跑 `python3 tools/build-tutorial.py --site`）。

原檔（Google 文件）是車隊整理的，「基礎」一開頭就是車隊、拍蝦、S6 這些衝榜用語，剛入坑的人看不懂也找不到「怎麼變強」。
這裡做五件事，都在資料這一層，畫面不用特別處理：
  1. 在「基礎」前面加「第一週新手」分類（NEWBIE）：遊戲在玩什麼、怎麼變強、每天該做什麼、火怎麼用、水晶存還是抽、
     該抽哪種池、活動怎麼玩、名詞小辭典、本站先用哪些功能。內容照台服（繁中服）的規則寫。
  2. 衝榜用語（TO_ADV）從「基礎」搬到「進階／衝榜」。
  3. 「卡是什麼」改寫成說明卡的用途（組隊、綜合力、技能），原本只有一句「官方名稱是成員」。
  4. 刪掉原檔裡跟既有條目重複的舊版（DROP），舊版獨有的圖片併進保留的那則；「看完了」的舊鍵值對應寫成 TUT_MOVED。
  5. 更正內文（FIXES）：數字以台服 master 為準，刪掉原檔的註腳記號、斷句與過期句子。
每一則都附英文與日文（同樣的標籤結構），tools/build-tutorial.py 會把逐段對照寫進 tools/i18n/en.json、ja.json。
"""
import re

# 分類：第一週新手排最前面；「進階」改名「進階／衝榜」
CAT_NEWBIE = ('newbie', '第一週新手', '#ffb86b', 'First week', '最初の1週間')
CAT_RENAME = {'adv': ('進階／衝榜', 'Advanced / ranking', '上級・ランキング')}

# 衝榜用語：從「基礎」搬到「進階／衝榜」
TO_ADV = {'車隊是什麼', '跑者是什麼', '推車是什麼', '什麼是 S6', '什麼是拍蝦', '什麼是單裝', '什麼是炸房／跳車', '什麼是炸房/跳車',
          '什麼是 P1', '什麼是雙開', '效益曲 vs 效率曲', '什麼是 L1', '什麼是色緞', '什麼是色牌', '什麼是控分', '什麼是倍率'}

# [問題, 關鍵字, 中文 HTML, 英文 HTML, 日文 HTML]（三種語言的標籤結構要一樣，逐段對照）
CARD = ['卡是什麼', '成員 卡面 卡片 組隊 綜合力 技能 隊長 新手',
        '<p>卡（繁中服官方名稱是「成員」，本教學多稱為卡／卡面）是用來組隊打歌的角色卡，抽卡、活動都拿得到。每張卡有：</p>'
        '<ul><li><strong>稀有度</strong>：★1～★4，另有生日卡；稀有度越高，數值越高、技能越強。</li>'
        '<li><strong>屬性</strong>：可愛、帥氣、純真、快樂、神秘五種，活動會指定其中一種加成。</li>'
        '<li><strong>綜合力</strong>：卡片數值的總和。隊伍 5 張卡加起來（再加上區域道具等加成）就是隊伍的綜合力，越高打歌分數越高。</li>'
        '<li><strong>技能</strong>：打歌時輪流發動，大多是提升分數，也有回復生命、強化判定。</li></ul>'
        '<p>打歌前選 5 張卡組成一隊，其中一張是隊長。卡可以練等級、特訓、讀卡面劇情、升專精與技能等級來變強，詳見「第一週新手」的〈怎麼變強（綜合力是什麼）〉。</p>',
        '<p>Cards (officially called "members" on the Taiwan server) are the character cards you build a team with to play songs; you get them from gacha and events. Every card has:</p>'
        '<ul><li><strong>Rarity</strong>: ★1 to ★4, plus birthday cards; higher rarity means higher stats and a stronger skill.</li>'
        '<li><strong>Attribute</strong>: Cute, Cool, Pure, Happy or Mysterious; each event boosts one of them.</li>'
        '<li><strong>Power</strong>: the sum of the card\'s stats. Your five cards added together (plus bonuses such as area items) are your team power; the higher it is, the higher your score.</li>'
        '<li><strong>Skill</strong>: skills fire in turn during a song; most raise your score, some heal or widen the judgement.</li></ul>'
        '<p>Before a song you pick five cards as a team, one of them as leader. Cards get stronger through levels, special training, card stories, master rank and skill level; see "How do I get stronger (what is power)" in First week.</p>',
        '<p>カード（台湾版の公式名称は「メンバー」）は、編成してライブに使うキャラクターのカードで、ガチャやイベントで手に入ります。カードには次の要素があります。</p>'
        '<ul><li><strong>レアリティ</strong>：★1～★4と誕生日カード。高いほど数値が高く、スキルも強くなります。</li>'
        '<li><strong>属性</strong>：キュート、クール、ピュア、ハッピー、ミステリアスの5種類。イベントごとにボーナス属性が決まります。</li>'
        '<li><strong>総合力</strong>：カードの数値の合計。編成した5枚の合計（エリアアイテムなどのボーナス込み）がユニットの総合力で、高いほどスコアも高くなります。</li>'
        '<li><strong>スキル</strong>：ライブ中に順番に発動します。多くはスコアアップで、回復や判定強化もあります。</li></ul>'
        '<p>ライブ前に5枚を選んでユニットを組み、1枚がリーダーになります。レベル、特訓、サイドストーリー、マスターランク、スキルレベルで強くなります。詳しくは「最初の1週間」の「どうすれば強くなれる？（総合力とは）」へ。</p>']

NEWBIE = [
    ['這個遊戲在玩什麼', '新手 入門 新手入門 入坑 新人 萌新 怎麼玩 遊戲介紹 團體 角色',
     '<p>世界計畫是「節奏遊戲＋角色養成」：跟著音樂點擊、滑動落下的音符來打歌（LIVE），再用抽到的卡組成 5 人隊伍，隊伍越強，打歌分數越高。</p>'
     '<p>角色是 5 個原創團體（Leo/need、MORE MORE JUMP！、Vivid BAD SQUAD、Wonderlands×Showtime、25時、Nightcord見。）各 4 人，加上初音未來等 6 位虛擬歌手，共 26 位。主線與活動劇情講的是他們和「世界（SEKAI）」的故事，本站的劇情閱讀器也能讀。</p>'
     '<p>大致的循環是：每天打歌、領獎勵 → 存水晶抽喜歡的卡 → 把卡練強 → 參加活動拿獎勵。不衝名次也完全可以玩，照自己的步調就好。</p>',
     '<p>Project SEKAI is a rhythm game plus character collecting: you tap and flick notes to the music (a LIVE), and build a five-card team from the cards you pull. The stronger the team, the higher your score.</p>'
     '<p>The characters are five original units of four (Leo/need, MORE MORE JUMP!, Vivid BAD SQUAD, Wonderlands×Showtime, 25-ji, Nightcord de.) plus six virtual singers such as Hatsune Miku, 26 in all. The main and event stories are about them and their "SEKAI"; you can read them in this site\'s story reader too.</p>'
     '<p>The basic loop: play songs and collect rewards every day, save crystals and pull the cards you like, train them, and join events for rewards. You never have to chase rankings; play at your own pace.</p>',
     '<p>プロセカは「リズムゲーム＋キャラクター育成」のゲームです。音楽に合わせて落ちてくるノーツをタップ・フリックしてライブをし、ガチャで手に入れたカード5枚でユニットを組みます。ユニットが強いほどスコアが上がります。</p>'
     '<p>キャラクターは4人ずつのオリジナルユニット5組（Leo/need、MORE MORE JUMP！、Vivid BAD SQUAD、ワンダーランズ×ショウタイム、25時、ナイトコードで。）と、初音ミクなどバーチャル・シンガー6人の計26人。メインストーリーとイベントストーリーは彼らと「セカイ」の物語で、このサイトのストーリーリーダーでも読めます。</p>'
     '<p>基本の流れは、毎日ライブして報酬を受け取る → クリスタルを貯めて好きなカードを引く → カードを育てる → イベントで報酬をもらう、の繰り返し。ランキングを狙わなくても十分楽しめるので、自分のペースで遊びましょう。</p>'],
    ['怎麼變強（綜合力是什麼）', '變強 怎麼變強 如何變強 綜合力 提升綜合力 養成 練卡 特訓 專精 技能等級 角色等級 新手',
     '<p>新手照這個順序。「變強」指提高隊伍的<strong>綜合力</strong>：5 張卡的數值加總，再加上區域道具、角色等級等加成。同樣的打歌表現，綜合力越高分數越高，活動 P 也跟分數有關。</p>'
     '<p>組隊時先放綜合力高、技能是「提升分數」的卡；活動期間再換上符合活動加成的角色與屬性。想算自己隊伍的綜合力，可以用本站的「組隊綜合力與倍率」。</p>',
     '<p>New players can follow this order. "Getting stronger" means raising your team\'s <strong>power</strong>: the stats of your five cards added up, plus bonuses from area items, character rank and so on. For the same play, higher power means a higher score, and event points depend on your score too.</p>'
     '<p>When building a team, start with high-power cards whose skill boosts score; during an event, swap in the characters and attribute the event boosts. To work out your team\'s power, use this site\'s Team Power &amp; Multiplier page.</p>',
     '<p>初心者はこの順番で進めます。「強くなる」とは、ユニットの<strong>総合力</strong>を上げることです。5枚の数値の合計に、エリアアイテムやキャラクターランクなどのボーナスが加わります。同じ精度なら総合力が高いほどスコアが上がり、イベントポイントもスコアで決まります。</p>'
     '<p>編成は総合力が高くスコアアップスキルを持つカードから。イベント中はボーナス対象のキャラと属性に入れ替えます。自分のユニットの総合力はこのサイトの「編成総合力と倍率」で計算できます。</p>'],
    ['每天該做什麼', '每天 每日 日常 例行 該做什麼 挑戰 live 登入 新手',
     '<p>有空再做：看主線、活動劇情與區域對話（第一次看大多有水晶等獎勵）、參加虛擬 Live、完成任務頁的任務。</p>',
     '<p>When you have time: read the main story, event stories and area conversations (most give crystals or other rewards the first time), join Virtual Lives, and clear missions.</p>',
     '<p>時間があれば：メインストーリー、イベントストーリー、エリア会話を読む（初回はたいていクリスタルなどの報酬あり）、バーチャルライブに参加、ミッションをこなす。</p>'],
    ['體力（火）怎麼用', '火 體力 體 live bonus 倍率 回復 大罐 小罐 新手',
     '<p>畫面上方的火叫 <strong>LIVE BONUS</strong>，俗稱火或體：每 30 分鐘回 1 個，最多存 10 個，滿了就不再回。</p>'
     '<p>打歌前可以選這場要燒幾個火（0～10）。燒越多，這場拿到的活動 P、經驗值與報酬倍率越高：1 火 5 倍、5 火 25 倍；6 火以後增加變少，10 火時活動 P 35 倍、經驗值與報酬 30 倍。</p>'
     '<p>新手建議：</p>'
     '<ul><li>活動期間把火用在活動上，每天至少把自然回的火用完。</li>'
     '<li>平常火快滿了就隨便打幾首用掉，不用省。</li>'
     '<li>回火的 LIVE BONUS 飲料（大罐、小罐）先留著，等活動想多拿獎勵時再喝。</li></ul>'
     '<p>想算活動要打幾場、要不要喝飲料，可以用計算中心的「活動試算」與「體力回復試算」。</p>',
     '<p>The flame at the top of the screen is the <strong>Live Bonus</strong>, called "fire" by players: it refills 1 every 30 minutes up to 10, and stops refilling when full.</p>'
     '<p>Before a song you choose how many to burn (0 to 10). The more you burn, the bigger the multiplier on event points, EXP and other rewards for that song: 1 fire is ×5 and 5 fire is ×25; from 6 each extra one adds less, and 10 fire gives ×35 event points and ×30 EXP and rewards.</p>'
     '<p>Tips for new players:</p>'
     '<ul><li>During an event, spend fire on the event and use at least what refills each day.</li>'
     '<li>Outside events, play a few songs whenever it is nearly full; no need to save it.</li>'
     '<li>Keep Live Bonus drinks (large and small) for an event when you want extra rewards.</li></ul>'
     '<p>To plan how many songs an event needs or whether to drink, use Event Planner and Energy Recovery in the Calculator.</p>',
     '<p>画面上部の炎は<strong>ライブボーナス</strong>（通称火）です。30分ごとに1回復し、最大10個まで。満タンになると回復が止まります。</p>'
     '<p>ライブ前に消費数（0～10）を選べます。多いほどイベントポイントや経験値などの報酬倍率が上がり、1個で5倍、5個で25倍。6個目からは伸びが小さくなり、10個でイベントポイント35倍、経験値と報酬30倍です。</p>'
     '<p>初心者向けのコツ：</p>'
     '<ul><li>イベント中はイベントで使い、少なくとも自然回復分は毎日使い切る。</li>'
     '<li>普段は満タンが近づいたら何曲かプレイして使う。貯める必要はありません。</li>'
     '<li>ライボドリンク（大・小）は取っておき、イベントで報酬を増やしたいときに飲む。</li></ul>'
     '<p>イベントで何回プレイすればいいか、ドリンクを飲むかは、計算センターの「イベント試算」と「ライボ回復試算」で計算できます。</p>'],
    ['水晶該存還是抽', '水晶 存石 存水晶 要不要抽 該不該抽 抽不抽 天井 保底 有償 免費 新手',
     '<p>水晶是抽卡用的：單抽 300、十連 3,000。分成遊戲送的<strong>免費水晶</strong>和花錢買的<strong>有償水晶</strong>；有些池（例如新手限定 Step-up、付費池）只能用有償水晶。</p>'
     '<p>新手的原則：<strong>看到真的喜歡的卡再抽，不然就存</strong>。因為：</p>'
     '<ul><li>同一池抽滿 300 抽，或抽 200 抽再加 10 張兌換券，就能直接換一張當期的機率提升卡（俗稱天井、保底），喜歡的卡不會落空。</li>'
     '<li>每 3 個月（1、4、7、10 月）有絢爛慶典（Fes）招募，★4 機率加倍，也是拿技能最強的卡的時機，很多人存水晶等它。</li></ul>'
     '<p>剛入坑的前幾週，新手任務、劇情和活動會送不少水晶，夠先抽一點建立隊伍。想知道接下來一年有哪些池、每一池前能存到幾抽，用本站的「存石規劃」。</p>',
     '<p>Crystals are for gacha: 300 for a single pull, 3,000 for ten. There are <strong>free crystals</strong> from the game and <strong>paid crystals</strong> you buy; some banners (such as the beginner Step-up and paid banners) take paid crystals only.</p>'
     '<p>The rule for new players: <strong>pull when you see a card you really love, otherwise save</strong>. Why:</p>'
     '<ul><li>300 pulls on one banner, or 200 pulls plus 10 exchange tickets, lets you exchange for a rate-up card outright (the "pity" or spark), so the card you want is guaranteed.</li>'
     '<li>Every three months (January, April, July, October) there is a Bloom Festival (Fes) banner with doubled ★4 rates and the strongest skills; many players save for it.</li></ul>'
     '<p>Your first weeks bring plenty of crystals from beginner missions, stories and events, enough to pull a little and build a team. To see the next year of banners and how many pulls you can save before each, use this site\'s Crystal Planner.</p>',
     '<p>クリスタルはガチャに使います。単発300、10連3,000です。ゲームでもらえる<strong>無償クリスタル</strong>と、購入する<strong>有償クリスタル</strong>があり、一部のガチャ（初心者向けステップアップや有償ガチャなど）は有償クリスタル専用です。</p>'
     '<p>初心者の基本は<strong>本当に欲しいカードが来たら引く、それ以外は貯める</strong>。理由：</p>'
     '<ul><li>同じガチャで300回引くか、200回引いて交換券10枚を足すと、ピックアップカードと直接交換できます（通称天井）。欲しいカードを確実に手に入れられます。</li>'
     '<li>3か月ごと（1・4・7・10月）にブルームフェス（フェス）ガチャがあり、★4確率が2倍で、いちばん強いスキルのカードが出ます。貯めて待つ人が多いです。</li></ul>'
     '<p>始めて数週間は、初心者ミッションやストーリー、イベントでクリスタルがたくさんもらえるので、少し引いてユニットを作れます。この先1年のガチャと、それぞれまでに何連貯まるかは、このサイトの「石貯め計画」で確認できます。</p>'],
    ['該抽哪種池', '該抽哪個 抽哪個 抽哪池 該抽哪池 卡池 招募 限定 生日 fes bfes 常駐 復刻 要不要抽 新手',
     '<ul><li><strong>限定（期間限定招募）</strong>：限定卡只在這期出現，錯過要等復刻（通常隔一年左右）。</li>'
     '<li><strong>Fes（絢爛慶典招募）</strong>：每 3 個月一次，★4 機率加倍（3% → 6%）；Bfes 卡的技能滿級最高 150%～160%（160% 需角色等級 100；一般 ★4 分數卡 120%～130%，同團編組的團分卡最高 150%），不復刻。</li>'
     '<li><strong>生日（生日招募）</strong>：角色生日前後開，生日卡能升角色等級。</li>'
     '<li><strong>一般／常駐</strong>：之後也抽得到的卡。</li>'
     '<li><strong>有償池</strong>：只能用有償水晶抽。</li></ul>'
     '<p>要特定角色：<strong>限定、生日池</strong>；要提高隊伍倍率：<strong>Fes</strong>。抽之前可以用本站的「抽卡模擬」試試手氣，「卡池列表」看每一池的機率提升卡（PU）。</p>',
     '<ul><li><strong>Limited</strong>: limited cards appear only on that banner; if you miss one you wait for a rerun (usually about a year later).</li>'
     '<li><strong>Fes (Bloom Festival)</strong>: every three months, with doubled ★4 rates (3% → 6%); Bfes card skills reach up to 150% to 160% at max level (160% needs character rank 100; regular ★4 score cards: 120% to 130%; unit score cards in a same-unit team: up to 150%) and are never rerun.</li>'
     '<li><strong>Birthday</strong>: opens around a character\'s birthday; birthday cards raise character rank.</li>'
     '<li><strong>Regular / permanent</strong>: cards you can still pull later.</li>'
     '<li><strong>Paid banners</strong>: paid crystals only.</li></ul>'
     '<p>For a specific character: <strong>limited and birthday banners</strong>; for a higher team multiplier: <strong>Fes</strong>. Before pulling, try your luck in this site\'s Gacha Simulator and check each banner\'s rate-up cards (PU) in the Banner List.</p>',
     '<ul><li><strong>限定（期間限定ガチャ）</strong>：限定カードはその回だけ。逃すと復刻（たいてい約1年後）まで待つことになります。</li>'
     '<li><strong>フェス（ブルームフェス）</strong>：3か月ごとに開催、★4確率2倍（3% → 6%）。Bフェス限のスキルは最大150%～160%（160%はキャラクターランク100が条件。通常の★4スコアアップは120%～130%、同ユニット編成のユニットスコアアップは最大150%）、復刻はありません。</li>'
     '<li><strong>誕生日（バースデーガチャ）</strong>：キャラの誕生日前後に開催。誕生日カードでキャラクターランクが上がります。</li>'
     '<li><strong>通常・恒常</strong>：あとからでも引けるカード。</li>'
     '<li><strong>有償ガチャ</strong>：有償クリスタル専用。</li></ul>'
     '<p>特定のキャラが目当てなら<strong>限定・誕生日ガチャ</strong>、ユニットの倍率を上げたいなら<strong>フェス</strong>。引く前にこのサイトの「ガチャシミュレーター」で運試しをしたり、「ガチャ一覧」で各ガチャのピックアップ（PU）を確認できます。</p>'],
    ['活動怎麼玩（要不要衝榜）', '活動 活動p 衝榜 排名 名次 加成 活動加成 交換所 新手',
     '<p>活動一期大約 8～9 天，一期接著一期。活動期間打歌就能累積<strong>活動 P</strong>：P 累積到門檻領獎勵，結算時再依 P 排名次。</p>'
     '<ul><li><strong>活動加成</strong>：每期會指定角色與屬性，隊伍放符合的卡，活動 P 會變多（本站的「加成卡參考」列出每期的加成卡）。</li>'
     '<li><strong>不衝榜也沒關係</strong>：大部分的好東西（活動卡、水晶、素材）靠累積 P 和活動交換所就拿得到；名次獎勵主要是稱號。</li>'
     '<li><strong>想衝榜的人</strong>會組「車隊」一起打多人 LIVE、看時速與榜線，那些用語整理在「進階／衝榜」分類。</li></ul>',
     '<p>An event lasts about 8 to 9 days, one after another. Playing songs during an event earns <strong>event points</strong>: reaching point milestones gives rewards, and the final ranking is by points.</p>'
     '<ul><li><strong>Event bonus</strong>: each event names characters and an attribute; matching cards in your team earn more points (this site\'s Bonus Cards page lists them for every event).</li>'
     '<li><strong>No need to chase rankings</strong>: most of the good stuff (event cards, crystals, materials) comes from point milestones and the event exchange; ranking rewards are mainly titles.</li>'
     '<li><strong>Players who do chase rankings</strong> form "cars" to play multi lives together and watch hourly speed and borders; that slang is collected under Advanced / ranking.</li></ul>',
     '<p>イベントは1回およそ8～9日で、次々に開催されます。期間中にライブをすると<strong>イベントポイント</strong>が貯まり、到達報酬をもらえます。終了時にはポイント順で順位が決まります。</p>'
     '<ul><li><strong>イベントボーナス</strong>：毎回キャラと属性が指定され、該当カードを編成するとポイントが増えます（このサイトの「ボーナスカード」に毎回の対象カードがあります）。</li>'
     '<li><strong>ランキングを狙わなくてOK</strong>：おいしい報酬（イベントカード、クリスタル、素材）の多くはポイント到達報酬とイベント交換所で手に入ります。順位報酬は主に称号です。</li>'
     '<li><strong>ランキングを狙う人</strong>は「車」を組んでマルチライブをし、時速やボーダーを見ています。その用語は「上級・ランキング」にまとめています。</li></ul>'],
    ['名詞小辭典', '名詞 術語 用語 黑話 辭典 字典 縮寫 pu 天井 fes 火 綜合力 特訓 專精 榜線 t100 烤森 ap fc apd 新手',
     '<ul><li><strong>卡／成員</strong>：組隊用的角色卡。</li>'
     '<li><strong>招募／卡池</strong>：抽卡。</li>'
     '<li><strong>PU（Pick Up）</strong>：機率提升，這一池主打的卡。</li>'
     '<li><strong>天井／保底</strong>：抽到一定次數就能直接換一張 PU 卡。</li>'
     '<li><strong>Fes／Bfes</strong>：絢爛慶典招募，每 3 個月一次的 ★4 機率加倍池。</li>'
     '<li><strong>火／體／LIVE BONUS</strong>：打歌的獎勵倍率，每 30 分鐘回 1 個。</li>'
     '<li><strong>綜合力</strong>：隊伍的強度，越高分數越高。</li>'
     '<li><strong>特訓</strong>：★3、★4 卡練滿後的進化，數值變高，還會換一張插圖。</li>'
     '<li><strong>專精</strong>：重複抽到同一張卡後的強化，最多 5 級。</li>'
     '<li><strong>活動 P</strong>：活動期間打歌累積的點數，用來領獎與排名。</li>'
     '<li><strong>榜線、T100</strong>：某個名次目前需要的活動 P；T100 是第 100 名。</li>'
     '<li><strong>烤森／豆森</strong>：我的「世界」（MySekai），採集素材、做家具的家園系統。</li>'
     '<li><strong>AP／FC</strong>：All Perfect（全部 Perfect）／Full Combo（沒有斷連擊），打歌成績。</li>'
     '<li><strong>APD／彩譜</strong>：APPEND 難度，大多比 MASTER 更難、要多指的譜面。</li>'
     '<li><strong>車隊、跑者、S6</strong>：衝榜用語，整理在「進階／衝榜」分類。</li></ul>',
     '<ul><li><strong>Card / member</strong>: a character card you put in your team.</li>'
     '<li><strong>Gacha / banner</strong>: pulling for cards.</li>'
     '<li><strong>PU (Pick Up)</strong>: rate-up; the cards a banner features.</li>'
     '<li><strong>Pity / spark</strong>: after enough pulls you can exchange for a PU card outright.</li>'
     '<li><strong>Fes / Bfes</strong>: Bloom Festival, the banner every three months with doubled ★4 rates.</li>'
     '<li><strong>Fire / Live Bonus</strong>: the reward multiplier for a song; refills 1 every 30 minutes.</li>'
     '<li><strong>Power</strong>: how strong your team is; higher means a higher score.</li>'
     '<li><strong>Special training</strong>: the evolution of a maxed ★3 or ★4 card; higher stats and a new illustration.</li>'
     '<li><strong>Master rank</strong>: the boost from pulling duplicates of a card, up to 5.</li>'
     '<li><strong>Event points</strong>: points earned by playing during an event, for rewards and ranking.</li>'
     '<li><strong>Border, T100</strong>: the event points a rank currently needs; T100 is 100th place.</li>'
     '<li><strong>MySekai</strong>: the home system where you gather materials and craft furniture.</li>'
     '<li><strong>AP / FC</strong>: All Perfect (every note Perfect) / Full Combo (no combo break), song results.</li>'
     '<li><strong>APD / Append</strong>: the APPEND difficulty, usually harder than MASTER and played with several fingers.</li>'
     '<li><strong>Car, runner, S6</strong>: ranking slang, collected under Advanced / ranking.</li></ul>',
     '<ul><li><strong>カード・メンバー</strong>：ユニットに編成するキャラクターのカード。</li>'
     '<li><strong>ガチャ</strong>：カードを引くこと。</li>'
     '<li><strong>PU（ピックアップ）</strong>：確率アップ。そのガチャの目玉カード。</li>'
     '<li><strong>天井</strong>：一定回数引くとPUカードと直接交換できる仕組み。</li>'
     '<li><strong>フェス・Bフェス</strong>：ブルームフェス。3か月ごとの★4確率2倍ガチャ。</li>'
     '<li><strong>火・ライボ</strong>：ライブ報酬の倍率。30分で1回復。</li>'
     '<li><strong>総合力</strong>：ユニットの強さ。高いほどスコアが上がる。</li>'
     '<li><strong>特訓</strong>：育てきった★3・★4カードの進化。数値が上がり、イラストも変わる。</li>'
     '<li><strong>マスターランク</strong>：同じカードが重なったときの強化。最大5。</li>'
     '<li><strong>イベントポイント</strong>：イベント中のライブで貯まるポイント。報酬と順位に使う。</li>'
     '<li><strong>ボーダー・T100</strong>：その順位に今必要なイベントポイント。T100は100位。</li>'
     '<li><strong>マイセカイ</strong>：素材を集めて家具を作るハウジング要素。</li>'
     '<li><strong>AP・FC</strong>：オールパーフェクト（全部Perfect）・フルコンボ（コンボを切らない）。ライブの成績。</li>'
     '<li><strong>APD</strong>：APPEND難易度。多くはMASTERより難しく、複数の指で叩く譜面。</li>'
     '<li><strong>車・走者・S6</strong>：ランキング用語。「上級・ランキング」にまとめています。</li></ul>'],
    ['本站新手可以先用哪些功能', '本站 網站 功能 新手 入門 怎麼用',
     '<ul><li><strong>首頁</strong>：切到「我是新手」，首頁只留今天可以做的事、活動與卡池。</li>'
     '<li><strong>卡池列表</strong>：每一池的 PU 卡、期間與類型。</li>'
     '<li><strong>角色圖鑑、卡片圖鑑</strong>：認識角色、看每張卡的技能。</li>'
     '<li><strong>劇情閱讀器</strong>：從喜歡的團的主線開始讀。</li>'
     '<li><strong>存石規劃</strong>：接下來一年的卡池，算每一池前能存幾抽。</li>'
     '<li><strong>全站搜尋</strong>：直接打「怎麼變強」「該抽哪個」「火」這類問題。</li></ul>',
     '<ul><li><strong>Home</strong>: switch to "I\'m new" so the home page keeps only today\'s to-dos, the event and banners.</li>'
     '<li><strong>Banner List</strong>: each banner\'s PU cards, dates and type.</li>'
     '<li><strong>Characters and Cards</strong>: meet the characters and read every card\'s skill.</li>'
     '<li><strong>Story reader</strong>: start with the main story of the unit you like.</li>'
     '<li><strong>Crystal Planner</strong>: the next year of banners and how many pulls you can save before each.</li>'
     '<li><strong>Site search</strong>: type questions like "how to get stronger", "which banner" or "fire".</li></ul>',
     '<ul><li><strong>ホーム</strong>：「初心者」に切り替えると、今日やること、イベント、ガチャだけが残ります。</li>'
     '<li><strong>ガチャ一覧</strong>：各ガチャのPUカード、期間、種類。</li>'
     '<li><strong>キャラクター図鑑・カード図鑑</strong>：キャラを知り、カードごとのスキルを見る。</li>'
     '<li><strong>ストーリーリーダー</strong>：好きなユニットのメインストーリーから読む。</li>'
     '<li><strong>石貯め計画</strong>：この先1年のガチャと、それぞれまでに何連貯まるか。</li>'
     '<li><strong>サイト内検索</strong>：「強くなるには」「どのガチャ」「火」のような質問をそのまま入力。</li></ul>'],
]
# ---------- 步驟示意（第一週新手）：自己畫的線條圖示＋短字，三種語言同一份 SVG（圖裡不放字，字在 HTML 裡才翻得到） ----------
# 樣式在 css/polish.css 的 .tut-steps、.tut-fire
ICON = {
    'gift': '<rect x="3.5" y="9" width="17" height="11.5" rx="2"/><path d="M12 9v11.5M3.5 13h17M12 9c-1.6-3.6-5.6-3.8-5.6-1.3 0 1.9 3.4 1.3 5.6 1.3zm0 0c1.6-3.6 5.6-3.8 5.6-1.3 0 1.9-3.4 1.3-5.6 1.3z"/>',
    'mic': '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
    'fire': '<path d="M12 3c.8 3.6 5 5.6 5 10.6a5 5 0 0 1-10 0c0-2.7 1.6-4 2-6.2 1.6 1 2.6 2.8 2.6 4.6 1-1.8 1.2-5.2.4-9z"/>',
    'flag': '<path d="M5.5 21V3.5M5.5 4h11.5l-2.2 4 2.2 4H5.5"/>',
    'leaf': '<path d="M5 19.5C5 10 10.5 5 19.5 4.5c0 9-5 15-14 15zM5 19.5l7-7.5"/>',
    'up': '<path d="M12 19.5v-15M6 10.5l6-6 6 6"/>',
    'star': '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.9l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z"/>',
    'book': '<path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h12.5v15.5H7a2.5 2.5 0 0 0-2.5 2.5zM4.5 5.5V21"/>',
    'house': '<path d="M3.5 11 12 4l8.5 7v9.5h-17z"/><path d="M9.5 20.5v-5.5h5v5.5"/>',
    'layers': '<path d="M12 3.5 20.5 8 12 12.5 3.5 8zM3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5"/>',
    'gem': '<path d="M7 4h10l3.5 5L12 20.5 3.5 9zM3.5 9h17M9.5 4 12 20.5 14.5 4"/>',
    'heart': '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
    'users': '<circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6M15.5 14.3c3 .1 5.5 2.1 5.5 5.2"/>',
    'swap': '<path d="M4 8h15l-3.5-3.5M20 16H5l3.5 3.5"/>',
    'trophy': '<path d="M8 4h8v5.5a4 4 0 0 1-8 0zM8 6H4.5a3.5 3.5 0 0 0 3.7 4.3M16 6h3.5a3.5 3.5 0 0 1-3.7 4.3M12 13.5V17M8 20.5h8M9.5 17h5"/>',
}


def _ic(k):
    return ('<svg class="tut-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" '
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[k] + '</svg>')


def steps(rows):
    """rows：[(圖示, 標題, 一句話)] → 一列步驟卡（手機兩欄、寬螢幕一列）"""
    return ('<ol class="tut-steps">' + ''.join(
        f'<li>{_ic(k)}<strong>{t}</strong><span>{s}</span></li>' for k, t, s in rows) + '</ol>')


FIRE = [1, 5, 10, 15, 20, 25, 27, 29, 31, 33, 35]   # 台服 boosts.json 的 eventPointRate


def fire_chart(cap):
    """燒幾個火（0～10）與獎勵倍率的長條圖；圖裡只有數字，說明文字放在下面的 <p>"""
    w, h, bw = 330, 150, 24
    bars = []
    for i, v in enumerate(FIRE):
        x = 8 + i * 29.2
        bh = round(v / 35 * 100, 1)
        y = round(118 - bh, 1)
        op = '1' if i in (0, 1, 5, 10) else '.55'
        bars.append(f'<rect x="{x:.1f}" y="{y}" width="{bw}" height="{bh}" rx="4" fill="currentColor" opacity="{op}"/>'
                    f'<text x="{x + bw / 2:.1f}" y="{y - 5}" text-anchor="middle" class="v">×{v}</text>'
                    f'<text x="{x + bw / 2:.1f}" y="136" text-anchor="middle" class="k">{i}</text>')
    return (f'<figure class="tut-fire"><svg viewBox="0 0 {w} {h}" role="img" aria-hidden="true">'
            '<path d="M4 118.5h322" stroke="currentColor" stroke-width="1" opacity=".35"/>' + ''.join(bars) +
            f'</svg><figcaption>{cap}</figcaption></figure>')


FIG = {
    '每天該做什麼': (
        steps([('gift', '登入', '領水晶與素材'), ('mic', '挑戰 LIVE', '每天 1 次，凌晨 4:00 重置；蓋章拿免費水晶，星期一起連打 7 天可自選一份獎勵，也會升角色等級'),
               ('fire', '用掉火', 'LIVE BONUS 每 30 分鐘回 1 個，滿 10 個就不再回'), ('flag', '參加活動', '打任何歌都累積活動 P，可換卡、水晶、素材'),
               ('leaf', '豆森採集', '素材每天重生，用來做家具與提升綜合力的道具')]),
        steps([('gift', 'Log in', 'Crystals and materials'), ('mic', 'Challenge Live', 'Once a day, resets at 4:00 AM; stamps give free crystals, 7 days in a row from Monday lets you pick a reward, and it raises character rank'),
               ('fire', 'Spend fire', 'Live Bonus refills 1 every 30 minutes and stops at 10'), ('flag', 'Join the event', 'Any song earns event points for cards, crystals and materials'),
               ('leaf', 'Gather in MySekai', 'Materials respawn daily; used for furniture and power-boosting items')]),
        steps([('gift', 'ログイン', 'クリスタルと素材'), ('mic', 'チャレンジライブ', '1日1回、午前4:00リセット。スタンプで無償クリスタル、月曜から7日連続で報酬を1つ選択、キャラクターランクも上がる'),
               ('fire', '火を使う', 'ライブボーナスは30分に1回復、10個で止まる'), ('flag', 'イベントに参加', 'どの曲でもイベントPが貯まり、カード・クリスタル・素材と交換'),
               ('leaf', 'マイセカイで採集', '素材は毎日復活。家具や総合力アップのアイテムに使う')])),
    '怎麼變強（綜合力是什麼）': (
        steps([('up', '練等級', '用練習譜＋金幣；★3、★4 練滿後可特訓，等級上限與數值再提高'), ('book', '讀卡面劇情', '前篇、後篇讀完各加一次數值'),
               ('house', '升區域道具', '用金幣、種子等素材；加成對應的角色、團體、屬性'), ('star', '專精', '重複抽到同一張卡，或用心願純結晶（俗稱音符）；最多 5 級，數值與活動加成都提高'),
               ('layers', '技能等級', '用技能升級譜，最高 Lv.4'), ('mic', '角色等級', '用該角色的卡打歌、每天打挑戰 LIVE；等級越高，綜合力加成越多')]),
        steps([('up', 'Level up', 'Practice scores and coins; a maxed ★3 or ★4 can do special training for a higher cap and stats'), ('book', 'Read card stories', 'Each of the two parts adds stats once'),
               ('house', 'Area items', 'Coins, seeds and other materials; boost matching characters, units, attributes'), ('star', 'Master rank', 'Pull a duplicate or use wish crystals ("notes"); up to 5, raises stats and event bonus'),
               ('layers', 'Skill level', 'Skill-up scores, up to Lv.4'), ('mic', 'Character rank', 'Play with that character\'s cards and do the daily Challenge Live; higher rank adds more power')]),
        steps([('up', 'レベル上げ', '練習用スコアとコイン。★3・★4は上限まで育てると特訓でき、上限と数値が上がる'), ('book', 'サイドストーリー', '前編・後編を読むごとに数値アップ'),
               ('house', 'エリアアイテム', 'コインや種などの素材で強化。対応するキャラ・ユニット・属性にボーナス'), ('star', 'マスターランク', '同じカードの重複か願いの結晶（通称音符）。最大5、数値とイベントボーナスが増える'),
               ('layers', 'スキルレベル', 'スキルアップスコアで最大Lv.4'), ('mic', 'キャラクターランク', 'そのキャラのカードでライブ、毎日のチャレンジライブ。高いほど総合力ボーナスが増える')])),
    '體力（火）怎麼用': (
        fire_chart('橫軸是這場燒幾個火（0～10），柱上是活動 P 倍率：前 5 個火每個加 4～5 倍，之後每個加 2 倍。'),
        fire_chart('Fire burned in one song (0 to 10) along the bottom, event point multiplier above each bar: the first five add 4 to 5 each, later ones add 2 each.'),
        fire_chart('横軸はその1曲で使う火の数（0～10）、棒の上がイベントポイント倍率です。最初の5個は1個ごとに4～5倍、その後は1個ごとに2倍ずつ増えます。')),
    '水晶該存還是抽': (
        steps([('gem', '存水晶', '任務、劇情、活動都會送'), ('heart', '遇到喜歡的卡', '抽；300 抽一定換得到'), ('star', '沒有就等 Fes', '每 3 個月，★4 機率加倍')]),
        steps([('gem', 'Save crystals', 'Missions, stories, events'), ('heart', 'A card you love?', 'Pull; 300 pulls guarantee it'), ('star', 'Otherwise wait for Fes', 'Every 3 months, double ★4')]),
        steps([('gem', 'クリスタルを貯める', 'ミッション・ストーリー・イベント'), ('heart', '好きなカードが来たら', '引く。300連で必ず交換'), ('star', 'なければフェスまで', '3か月ごと、★4確率2倍')])),
    '活動怎麼玩（要不要衝榜）': (
        steps([('users', '放加成角色', '活動 P 變多'), ('mic', '打歌', '累積活動 P'), ('gift', '點數獎勵', '到門檻就領'),
               ('swap', '活動交換所', '換活動卡與素材'), ('trophy', '結算', '依活動 P 排名次')]),
        steps([('users', 'Bonus characters', 'More event points'), ('mic', 'Play songs', 'Earn event points'), ('gift', 'Point rewards', 'Claim at each milestone'),
               ('swap', 'Event exchange', 'Event cards and materials'), ('trophy', 'Results', 'Ranked by event points')]),
        steps([('users', 'ボーナスキャラ', 'イベントPが増える'), ('mic', 'ライブ', 'イベントPを貯める'), ('gift', 'ポイント報酬', '到達ごとに受け取る'),
               ('swap', 'イベント交換所', 'イベントカードと素材'), ('trophy', '集計', 'イベントPで順位')])),
}

# ---------- 常見問題（FAQ）：教學裡最常被問的、客服與小幫手最常收到的站務問題，一題一答，詳細的再連到教學或頁面 ----------
CAT_FAQ = ('faq', '常見問題', '#7fd0ff', 'FAQ', 'よくある質問')
FAQ = [
    ['天井是幾抽（抽滿幾抽可以換卡）', '天井 保底 幾抽 300 抽 兌換 交換 pity spark 貼紙',
     '<p>同一個卡池抽滿 <strong>300 抽</strong>，或抽 200 抽再加 10 張兌換券，就能直接換一張當期的機率提升（PU）卡，俗稱天井、保底。一抽 300 水晶，300 抽是 90,000 水晶。</p>'
     '<p>想算自己還差多少，用計算中心的「抽卡預算」；想先試手氣，用「抽卡模擬」。</p>',
     '<p>After <strong>300 pulls</strong> on the same banner, or 200 pulls plus 10 exchange tickets, you can trade for one of that banner\'s rate-up (PU) cards; players call it the pity or spark. One pull is 300 crystals, so 300 pulls is 90,000 crystals.</p>'
     '<p>To see how far you are, use Gacha budget in the Calculator; to try your luck first, use the Gacha simulator.</p>',
     '<p>同じガチャを<strong>300連</strong>、または200連＋交換券10枚で、そのガチャのピックアップ（PU）カードを1枚交換できます。いわゆる天井です。1回300クリスタルなので、300連は90,000クリスタルです。</p>'
     '<p>あと何連必要かは計算センターの「ガチャ予算」、運試しは「ガチャシミュレーター」で。</p>'],
    ['一抽要多少水晶？免費和有償水晶差在哪', '水晶 一抽 十連 多少 免費水晶 有償水晶 付費 儲值 crystal',
     '<p>單抽 300、十連 3,000 水晶。遊戲送的是免費水晶，儲值買的是有償水晶；大部分卡池兩種都能用，有償池和部分 Step-up 招募只能用有償水晶。</p>',
     '<p>A single pull is 300 crystals and a 10-pull is 3,000. Crystals the game gives you are free; crystals you buy are paid. Most banners take both, but paid banners and some Step-up banners take paid crystals only.</p>',
     '<p>単発300、10連3,000クリスタルです。ゲームでもらえるのが無償、課金で買うのが有償クリスタル。ほとんどのガチャはどちらでも引けますが、有償限定ガチャと一部のステップアップは有償のみです。</p>'],
    ['現在該抽哪個池', '該抽哪個 抽哪個 抽哪池 要不要抽 現在 卡池 建議 which banner',
     '<p>到「卡池列表」最上面的「該抽哪個」：列出現在開放中的卡池，標出限定、Fes、生日、復刻、常駐，各附一句差別與建議。</p>'
     '<p>原則：喜歡的角色的限定卡 ＞ Fes ＞ 推角生日 ＞ 復刻、常駐。都沒有特別想要的卡，就先存水晶。</p>',
     '<p>Open Gacha list and look at "Which to pull" at the top: it lists the banners open now, marks each as limited, Fes, birthday, rerun or permanent, and gives a one-line difference and tip.</p>'
     '<p>Rule of thumb: limited cards of a character you love > Fes > your favourite\'s birthday > rerun and permanent. If nothing stands out, save your crystals.</p>',
     '<p>「ガチャ一覧」の一番上の「どれを引く？」に、開催中のガチャが限定・フェス・誕生日・復刻・恒常の種類つきで並び、それぞれの違いとおすすめが一言で書いてあります。</p>'
     '<p>目安は、好きなキャラの限定 ＞ フェス ＞ 推しの誕生日 ＞ 復刻・恒常。特に欲しいカードがなければクリスタルを貯めましょう。</p>'],
    ['限定、Fes、生日、復刻、常駐池差在哪', '限定 fes 生日 復刻 常駐 差別 差在哪 卡池種類 limited rerun permanent',
     '<ul><li><strong>限定</strong>：這期的卡只在這段期間抽得到，錯過要等復刻。</li>'
     '<li><strong>Fes</strong>：每 3 個月一次，★4 機率加倍，還有只在 Fes 出現的卡。</li>'
     '<li><strong>生日</strong>：角色生日前後開的生日卡池，一年一次。</li>'
     '<li><strong>復刻</strong>：以前的限定卡再開一次，補抽當初錯過的卡。</li>'
     '<li><strong>常駐</strong>：之後一般招募也抽得到，錯過也不怕。</li></ul>',
     '<ul><li><strong>Limited</strong>: these cards can only be pulled during this window; miss it and you wait for a rerun.</li>'
     '<li><strong>Fes</strong>: every 3 months, double ★4 rate, plus cards that only appear in Fes.</li>'
     '<li><strong>Birthday</strong>: birthday cards around a character\'s birthday, once a year.</li>'
     '<li><strong>Rerun</strong>: old limited cards return, a chance to get ones you missed.</li>'
     '<li><strong>Permanent</strong>: the cards stay in the regular gacha later, so missing it is fine.</li></ul>',
     '<ul><li><strong>限定</strong>：その期間しか引けないカード。逃すと復刻待ちです。</li>'
     '<li><strong>フェス</strong>：3か月ごと、★4確率2倍で、フェスにしか出ないカードもあります。</li>'
     '<li><strong>誕生日</strong>：キャラの誕生日前後に開く誕生日カードのガチャ。年に1回。</li>'
     '<li><strong>復刻</strong>：昔の限定カードがもう一度。逃したカードを引けます。</li>'
     '<li><strong>恒常</strong>：あとで通常ガチャからも引けるので、逃しても大丈夫。</li></ul>'],
    ['火（LIVE BONUS）要怎麼用', '火 體力 live bonus 倍率 怎麼用 燒火 fire energy',
     '<p>火每 30 分鐘回 1 個、最多存 10 個。打歌前選這場燒幾個火，燒越多獎勵倍率越高（活動 P：1 火 5 倍、10 火 35 倍）。活動期間用在活動上，平常快滿了就打幾首用掉。</p>'
     '<p>倍率圖與省火的做法見「第一週新手」的〈體力（火）怎麼用〉。</p>',
     '<p>Fire refills 1 every 30 minutes, up to 10. Before a song you choose how many to burn; the more you burn, the bigger the reward multiplier (event points: 1 fire ×5, 10 fire ×35). Spend it on events, and use it up when it is nearly full.</p>'
     '<p>See the chart in "How do I use Live Bonus (fire)" under First week.</p>',
     '<p>火は30分ごとに1回復、最大10個。ライブ前に使う数を選び、多いほど報酬倍率が上がります（イベントポイント：1個で5倍、10個で35倍）。イベント中はイベントで使い、普段は満タンが近づいたら使い切りましょう。</p>'
     '<p>倍率の図は「最初の1週間」の「ライブボーナス（火）の使い方」にあります。</p>'],
    ['每天至少要做什麼', '每天 每日 日常 該做什麼 挑戰 live 重置 daily',
     '<p>登入領獎、打一次挑戰 LIVE（凌晨 4:00 重置）、把自然回的火用掉；有活動就參加。</p>'
     '<p>首頁切到「我是新手」，會依現在有沒有活動、有沒有開放中的卡池，列出今天的 3 件事。</p>',
     '<p>Log in for rewards, play one Challenge Live (resets at 4:00), and use the fire that refilled; join the event if one is running.</p>'
     '<p>Switch the home page to "I\'m new" and it lists today\'s 3 things based on whether an event is running and which banners are open.</p>',
     '<p>ログインボーナス、チャレンジライブ1回（4:00リセット）、自然回復した火を使うこと。イベント中なら参加しましょう。</p>'
     '<p>ホームを「初心者」にすると、イベント開催中か、開催中のガチャがあるかに合わせて今日の3つが表示されます。</p>'],
    ['活動一定要衝榜嗎', '衝榜 排名 一定要 活動 獎勵 稱號 ranking',
     '<p>不用。活動卡、水晶、素材大多靠累積活動 P 和活動交換所就拿得到，名次獎勵主要是稱號。想衝榜再看「活動排名」的榜線與時速。</p>',
     '<p>No. Event cards, crystals and materials mostly come from point rewards and the event exchange; rank rewards are mainly titles. If you want to rank, check the borders and hourly pace in Event ranking.</p>',
     '<p>必要ありません。イベントカード、クリスタル、素材の多くはポイント報酬とイベント交換所で手に入り、順位報酬は主に称号です。ランキングを狙うなら「イベントランキング」のボーダーと時速を見ましょう。</p>'],
    ['卡池列表的日期是確定的嗎', '預測 日期 卡池 時間 確定 台服 什麼時候 prediction',
     '<p>台服還沒公布的卡池是<strong>預測</strong>：照日服同一天加一年推算，實際以遊戲內公告為準。「排程預測」頁有推算方式與過去的命中率。</p>',
     '<p>Taiwan banners that are not announced yet are <strong>predictions</strong>: the Japanese date plus one year. The in-game notice is what counts. The Schedule forecast page shows how it is worked out and how often it was right.</p>',
     '<p>台湾版でまだ発表されていないガチャは<strong>予測</strong>です（日本版の同じ日付＋1年）。実際はゲーム内のお知らせが正です。「スケジュール予測」で算出方法と過去の的中率が見られます。</p>'],
    ['榜線多久更新？為什麼跟遊戲裡差一點', '榜線 更新 多久 延遲 不一樣 排名 t100 border',
     '<p>前 100 名每 15 秒抓一次，榜線每 5 分鐘存一筆快照（「系統狀態」頁看得到即時來源是否正常）。遊戲裡的排名一直在變，站上顯示的是最後一次抓到的值，差幾分鐘是正常的；結算後以遊戲內公布的名次為準。</p>',
     '<p>The top 100 is fetched every 15 seconds and borders are snapshotted every 5 minutes (System status shows whether the live sources are working). Rankings keep moving, so the site shows the last value it fetched; a few minutes of lag is normal, and the final ranks are the ones announced in game.</p>',
     '<p>上位100位は15秒ごと、ボーダーは5分ごとに記録しています（「システム状態」でリアルタイムの取得元が正常か確認できます）。順位は常に動くので、表示は最後に取得した値です。数分のずれは正常で、集計後はゲーム内の発表が正です。</p>'],
    ['怎麼在首頁看到自己的排名', '玩家 id 綁定 我的排名 名次 在哪 首頁 player id',
     '<p>到「設定」填遊戲內的玩家 ID（純數字；在遊戲左上角頭像 → 個人檔案可以看到）。ID 只存在這台裝置，登入後會同步到你的帳號。</p>',
     '<p>Enter your in-game player ID (numbers only; tap your icon at the top left, then Profile) in Settings. It is stored on this device only, and syncs to your account once you log in.</p>',
     '<p>「設定」でゲーム内のプレイヤーID（数字のみ。左上のアイコン → プロフィールで確認できます）を入力します。IDはこの端末にだけ保存され、ログインするとアカウントに同期されます。</p>'],
    ['要登入嗎？登入可以做什麼', '登入 帳號 註冊 google discord 同步 login account',
     '<p>大部分功能不用登入。用 Google 或 Discord 登入後，設定與持卡會雲端同步，還能用 AI 助手、車隊排班、提問所與偵測通知。</p>',
     '<p>Most features need no login. Log in with Google or Discord to sync your settings and owned cards and to use the AI assistant, team rooms, Q&amp;A and alerts.</p>',
     '<p>ほとんどの機能はログイン不要です。GoogleかDiscordでログインすると設定と所持カードがクラウド同期され、AIアシスタント、車隊、質問所、通知も使えます。</p>'],
    ['帳號需要審核嗎', '審核 核准 等待 多久 帳號 停權 approve',
     '<p>不需要。登入後就能使用全部功能，不必送申請，也不必先填玩家 ID。</p>',
     '<p>No. Every feature is available as soon as you log in. There is no application, and you do not need to enter a player ID first.</p>',
     '<p>不要です。ログインすればすべての機能を使えます。申請も、プレイヤーIDの入力も必要ありません。</p>'],
    ['AI 助手一天可以用幾次', 'ai 助手 次數 額度 幾次 重置 assistant quota',
     '<p>登入後可以用，每天 20 次，台灣時間 00:00 重置。AI 的回答可能有誤，榜線、卡池等重要資訊請以遊戲內公告與站上資料為準。</p>',
     '<p>Available after you log in: 20 a day, resetting at 00:00 Taiwan time. AI answers can be wrong; for borders, banners and other important facts, trust the in-game notices and the site\'s data.</p>',
     '<p>ログインすると使えます。1日20回、台湾時間0:00にリセット。AIの回答は誤りがあり得るので、ボーダーやガチャなど大事な情報はゲーム内のお知らせとサイトのデータを確認してください。</p>'],
    ['換手機或清掉瀏覽器資料，設定會不見嗎', '備份 匯出 匯入 換手機 資料不見 同步 backup sync',
     '<p>沒登入時，設定、收藏、持卡與教學的閱讀進度都只存在這台裝置。換裝置前到「設定」按「匯出備份檔」，到新裝置再「匯入備份檔」；或登入帳號，資料會自動雲端同步。</p>',
     '<p>Without logging in, settings, favourites, owned cards and guide progress live only on this device. Before switching, use Export backup in Settings and Import backup on the new device; or log in and it syncs automatically.</p>',
     '<p>ログインしていない場合、設定・お気に入り・所持カード・ガイドの既読はこの端末だけに保存されます。機種変更の前に「設定」で「バックアップを書き出す」、新しい端末で「バックアップを読み込む」か、ログインすれば自動で同期されます。</p>'],
    ['資料多久更新一次', '資料 更新 多久 最新 來源 每天 data update',
     '<p>卡片、歌曲、劇情等圖鑑資料每天自動重建；活動與排名是即時抓的。各資料檔最近更新的日期，可以在「系統狀態」頁看。</p>',
     '<p>Database pages (cards, songs, stories) are rebuilt automatically every day; events and rankings are fetched live. System status shows when each data file was last updated.</p>',
     '<p>カード・楽曲・ストーリーなどの図鑑データは毎日自動で再構築され、イベントとランキングはリアルタイムで取得しています。各データの最終更新日は「システム状態」で確認できます。</p>'],
    ['資料錯了或功能壞掉，怎麼回報', '回報 錯誤 bug 壞掉 客服 留言 建議 反映 report',
     '<p>點右下角的按鈕（手機在「更多」裡）打開小窗，按「給站長」寫給 omega（可選功能建議、問題回報、資料有誤，不使用 AI 額度），或按「回報問題」附上截圖與診斷資訊。有回覆時會亮紅點。</p>',
     '<p>Open the panel from the button at the bottom right (under More on phones) and use Contact site owner to write to omega (feature idea, bug report or wrong data; no AI quota used), or use Report a problem to attach a screenshot and diagnostics. A red dot appears when there is a reply.</p>',
     '<p>右下のボタン（スマホは「もっと」の中）でパネルを開き、「管理者へ」でomegaに送るか（機能の提案・不具合・データの誤り、AI の利用枠は不使用）、「問題を報告」でスクリーンショットと診断情報を添えて送れます。返信があると赤い点が付きます。</p>'],
    ['怎麼切換台服、日服或介面語言', '台服 日服 切換 伺服器 語言 英文 日文 簡體 server language',
     '<p>頁首的「台服」按鈕可以切換伺服器，卡池、活動、榜線都會跟著換；介面語言在「設定」選繁體中文、简体中文、English 或日本語。</p>',
     '<p>The server button in the header switches between Taiwan and Japan, and banners, events and borders follow. Pick the interface language (Traditional Chinese, Simplified Chinese, English or Japanese) in Settings.</p>',
     '<p>ヘッダーのサーバーボタンで台湾版と日本版を切り替えると、ガチャ・イベント・ボーダーも切り替わります。表示言語は「設定」で繁体字中国語、簡体字中国語、English、日本語から選べます。</p>'],
    ['有手機 App 嗎', 'app 手機 安裝 android iphone 下載 主畫面 install',
     '<p>有 Android App（在「Android App」頁下載 APK），也有 Windows 與 Mac 版。iPhone 用 Safari 開本站，按分享 → 「加入主畫面」，開起來就像 App。</p>',
     '<p>There is an Android app (download the APK on the Android App page), plus Windows and Mac versions. On iPhone, open the site in Safari and tap Share, then Add to Home Screen, and it opens like an app.</p>',
     '<p>Androidアプリ（「Android App」ページでAPKをダウンロード）と、Windows版・Mac版があります。iPhoneはSafariでサイトを開き、共有 →「ホーム画面に追加」でアプリのように使えます。</p>'],
    ['頁面上的小問號是什麼', '問號 術語 看不懂 解釋 小問號 名詞 term',
     '<p>術語第一次出現時，後面會有一個小「?」。點了會跳出一句話的解釋，不會換頁；有詳細教學的再附「看教學」。不想看可以在快速開關關掉「術語小問號」。</p>',
     '<p>The first time a game term appears it gets a small "?". Tap it for a one-line explanation without leaving the page; terms with a full guide also get a "Read guide" button. Turn them off with "Term hints" in Quick switches.</p>',
     '<p>用語が初めて出てくると小さな「?」が付きます。タップするとページを移動せずに一言の説明が出て、詳しいガイドがあるものには「ガイドを読む」も付きます。不要なら「クイック切り替え」で「用語の?」をオフにできます。</p>'],
    ['什麼是新手模式', '新手模式 我是新手 衝榜模式 首頁 切換 beginner mode',
     '<p>首頁可以切換「我是新手／我在衝榜」。新手模式收起榜線、摸魚表，改放今天可以做的 3 件事、你上次看到的地方與新手入門；隨時可以切回來。</p>',
     '<p>The home page can switch between "I\'m new" and "I\'m ranking". Beginner mode hides borders and the song table and shows today\'s 3 things, where you left off and the beginner guide instead; switch back any time.</p>',
     '<p>ホームは「初心者／ランキング」を切り替えられます。初心者モードではボーダーや効率表をたたみ、今日やること3つ、前回見ていた場所、初心者ガイドを表示します。いつでも戻せます。</p>'],
    ['這個網站是官方的嗎', '官方 非官方 誰做的 網站 版權 official',
     '<p>不是。這是玩家整理的非官方資源站，遊戲的內容與素材屬於遊戲官方與原權利人；站上整合的資料表與教學，作者與來源列在「製作與致謝」頁。</p>',
     '<p>No. This is an unofficial resource site run by players. Game content and assets belong to the game\'s official owners; the authors and sources of the tables and guides gathered here are listed on the Credits page.</p>',
     '<p>いいえ。プレイヤーが運営する非公式のリソースサイトです。ゲームの内容と素材は公式と権利者に帰属し、サイトにまとめた表やガイドの作者と出典は「クレジット」ページに載せています。</p>'],
]
FAQ_TR = {  # 問題標題的英日譯名
    '天井是幾抽（抽滿幾抽可以換卡）': ('How many pulls is the pity', '天井は何連？'),
    '一抽要多少水晶？免費和有償水晶差在哪': ('How many crystals per pull, and free vs paid crystals', '1回何クリスタル？無償と有償の違い'),
    '現在該抽哪個池': ('Which banner should I pull now', '今どのガチャを引くべき？'),
    '限定、Fes、生日、復刻、常駐池差在哪': ('Limited, Fes, birthday, rerun and permanent banners', '限定・フェス・誕生日・復刻・恒常の違い'),
    '火（LIVE BONUS）要怎麼用': ('How do I use fire (Live Bonus)', '火（ライブボーナス）の使い方'),
    '每天至少要做什麼': ('What should I do every day at least', '毎日最低限やること'),
    '活動一定要衝榜嗎': ('Do I have to rank in events', 'イベントはランキングを狙うべき？'),
    '卡池列表的日期是確定的嗎': ('Are the banner dates confirmed', 'ガチャ一覧の日付は確定？'),
    '榜線多久更新？為什麼跟遊戲裡差一點': ('How often do borders update, and why do they differ a little from the game', 'ボーダーの更新頻度とゲームとのずれ'),
    '怎麼在首頁看到自己的排名': ('How do I see my own rank on the home page', 'ホームで自分の順位を見るには'),
    '要登入嗎？登入可以做什麼': ('Do I need to log in, and what does it unlock', 'ログインは必要？何ができる？'),
    '帳號需要審核嗎': ('Do accounts need approval', 'アカウントの承認は必要？'),
    'AI 助手一天可以用幾次': ('How many AI assistant questions per day', 'AIアシスタントは1日何回？'),
    '換手機或清掉瀏覽器資料，設定會不見嗎': ('Will I lose my settings on a new phone or after clearing data', '機種変更やデータ削除で設定は消える？'),
    '資料多久更新一次': ('How often is the data updated', 'データの更新頻度'),
    '資料錯了或功能壞掉，怎麼回報': ('How do I report wrong data or a bug', 'データの誤りや不具合の報告方法'),
    '怎麼切換台服、日服或介面語言': ('How do I switch server or interface language', 'サーバーと表示言語の切り替え'),
    '有手機 App 嗎': ('Is there a mobile app', 'スマホアプリはある？'),
    '頁面上的小問號是什麼': ('What are the small question marks', 'ページの小さな「?」とは'),
    '什麼是新手模式': ('What is beginner mode', '初心者モードとは'),
    '這個網站是官方的嗎': ('Is this an official site', '公式サイト？'),
}
FAQ_KW_TR = {q: ('faq ' + FAQ_TR[q][0].lower(), 'よくある質問 ' + FAQ_TR[q][1]) for q in FAQ_TR}

# 步驟示意接在各則最前面（三種語言各自一份，標籤結構一樣）
for _row in NEWBIE:
    if _row[0] in FIG:
        _f = FIG[_row[0]]
        _row[2], _row[3], _row[4] = _f[0] + _row[2], _f[1] + _row[3], _f[2] + _row[4]

Q_TR = {  # 問題標題的英日譯名
    '卡是什麼': ('What is a card', 'カードとは'),
    '這個遊戲在玩什麼': ('What is this game about', 'どんなゲーム？'),
    '怎麼變強（綜合力是什麼）': ('How do I get stronger (what is power)', 'どうすれば強くなれる？（総合力とは）'),
    '每天該做什麼': ('What to do every day', '毎日やること'),
    '體力（火）怎麼用': ('How do I use Live Bonus (fire)', 'ライブボーナス（火）の使い方'),
    '水晶該存還是抽': ('Save crystals or pull?', 'クリスタルは貯める？引く？'),
    '該抽哪種池': ('Which banners are worth pulling', 'どのガチャを引くべき？'),
    '活動怎麼玩（要不要衝榜）': ('How events work (do I need to rank?)', 'イベントの遊び方（ランキングは必要？）'),
    '名詞小辭典': ('Glossary', '用語ミニ辞典'),
    '本站新手可以先用哪些功能': ('Site features to start with', 'このサイトでまず使う機能'),
}
KW_TR = {  # 搜尋關鍵字的英日版（英日介面搜尋教學時用）
    '卡是什麼': ('members cards card team power skill leader beginner', 'メンバー カード 編成 総合力 スキル リーダー 初心者'),
    '這個遊戲在玩什麼': ('beginner new start how to play game intro units characters', '初心者 入門 始め方 遊び方 ゲーム紹介 ユニット キャラ'),
    '怎麼變強（綜合力是什麼）': ('stronger power train special training master rank skill level character rank beginner', '強くなる 総合力 育成 特訓 マスターランク スキルレベル キャラクターランク 初心者'),
    '每天該做什麼': ('daily every day routine challenge live login beginner', '毎日 デイリー 日課 チャレンジライブ ログイン 初心者'),
    '體力（火）怎麼用': ('fire energy live bonus multiplier refill drinks beginner', '火 ライボ ライブボーナス 倍率 回復 ドリンク 初心者'),
    '水晶該存還是抽': ('crystals save pull pity spark paid free beginner', 'クリスタル 石貯め 引く 天井 有償 無償 初心者'),
    '該抽哪種池': ('which banner gacha limited birthday fes bfes permanent rerun beginner', 'どのガチャ ガチャ 限定 誕生日 フェス Bフェス 恒常 復刻 初心者'),
    '活動怎麼玩（要不要衝榜）': ('event event points ranking rank bonus event bonus exchange beginner', 'イベント イベントポイント ランキング 順位 ボーナス 交換所 初心者'),
    '名詞小辭典': ('glossary terms slang dictionary abbreviations pu pity fes fire power training master rank border t100 mysekai ap fc apd beginner', '用語 辞典 略語 PU 天井 フェス 火 総合力 特訓 マスターランク ボーダー T100 マイセカイ AP FC APD 初心者'),
    '本站新手可以先用哪些功能': ('site features beginner start how to use', 'サイト 機能 初心者 入門 使い方'),
}

# ---------- 重複條目：題目 → 保留的那則 ----------
DROP = {
    '什麼是七彩慶典招募': '什麼是七彩慶典招募（Cfes）',
    '什麼是絢爛慶典招募': '什麼是絢爛慶典招募（Bfes）',
    '什麼是招募附贈點數': '什麼是招募附贈點數（PU 條）',
    '什麼是自動': '什麼是自動（AUTO）',
    '什麼是炸房/跳車': '什麼是炸房／跳車',
    '推隊的基本常見要素': '推隊的基本常見要素／如何養成一隻推隊',
    '跳推及雙開至於多開的小技巧': '跳推、雙開及多開的小技巧',
    '排位系統-RANK MATCH': '排位賽是什麼／解鎖條件',
}


def _img(n, w='', mx='560px'):
    """站內教學圖；w＝小圖示的寬（放在字旁邊）、mx＝大圖的最大寬"""
    st = (f'width:{w};height:auto;display:inline-block;vertical-align:middle;margin:0 8px 0 0' if w
          else f'width:100%;max-width:{mx};height:auto;border-radius:var(--r-sm,10px);display:block;margin:8px 0')
    return f'<img src="/tut-img/image{n}.webp" alt="" loading="lazy" style="{st}">'


_RANKS = [('ビギナー 新手', 9), ('ブロンズ 青銅', 17), ('シルバー 白銀', 18), ('ゴールド 黃金', 23), ('プラチナ 白金', 3), ('ダイヤモンド 鑽石', 7), ('マスター 大師', 2)]
_GODS = [('マスター 大師', 2), ('トップ 巔峰', 12), ('デミゴッド 亞神', 1), ('ゴッド 神', 11), ('オラクル 天啓', 16), ('クリエイター・ゴッド 創造神', 8), ('インフィニティ ∞', 24)]
_CANVAS = '固定值 ★4 1500、生日 1200、★3 900、★2 600、★1 300，再乘區域道具與角色等級加成'
_CANVAS_EX0 = '例：★4 同團同屬性、區域道具 Lv.20、角色等級加成 5% 時約 3375'   # 2026/12 以前的例子，換成台服目前上限
_CANVAS_EX = '例：★4 同團同屬性、角色道具 Lv.17、團體與屬性道具 Lv.15、角色等級加成 5% 時約 2985'

# 題目 → [(原文, 改成)]。重跑不會重複套用
FIXES = {
    '什麼是招募附贈點數（PU 條）': [('PU＝Pick Up，即機率提升的卡。</p>', 'PU＝Pick Up，即機率提升的卡。</p><p>' + _img(26) + '</p>')],
    '什麼是 World Link 活動': [('版本更新內容 圖片）可刪', '版本更新內容 圖片）')],
    # 台服 releaseConditions 1000000：5 首（日服 10 首）；rankMatchSeasons：兩服都是每季 1／4／7／10 月 1 日開始
    '排位賽是什麼／解鎖條件': [
        ('日服目前進行中為第 16 回「2026 SPRING」（2026/4/1 ~ 6/29）。</p>', '每季 1／4／7／10 月 1 日 12:00 開始，為期 3 個月。</p><p>' + _img(15) + '</p>'),
        ('FULL COMBO 達 10 首以上（APPEND 不計）', 'FULL COMBO 5 首以上（日服 10 首；APPEND 不計）')],
    '段位系統與初始段位': [(f'<td>{n}</td>', f'<td>{_img(i, "34px")}{n}</td>') for n, i in _RANKS],
    '大師段位的細分（La. 分級）': [(f'<li><strong>{n}</strong>', f'<li>{_img(i, "34px")}<strong>{n}</strong>') for n, i in _GODS],
    '排位賽報酬': [('<div class="img-note">🖼️ 羽稱號、花稱號的實際樣式　<a href="https://docs.google.com/document/d/1LWN-V9qC58GQsp7-itFBUwuR2rMnTc-jlk_ywYM6-mQ/edit?usp=drivesdk" target="_blank">前往教學文檔查看圖片 ↗</a></div>',
               '<p>羽稱號：' + _img(13, mx='320px') + '</p><p>花稱號：' + _img(22, mx='320px') + '</p>')],
    # skills 13：140% 那段 great、90% 那段 good；skills 7：判定強化 5.5／6／6.5／7 秒
    '卡面技能種類（四星 Lv.4）': [('需保持 Good 判定', '保持 GREAT 以上 140%，出現 GOOD 以下後 90%')],
    '技能效果與卡技能時機': [('（判卡的判定強化是 5.5 秒，但分數加成仍是 5 秒）', '（★4 判卡的判定強化 Lv.1 為 5.5 秒、Lv.4 為 7 秒，分數加成都是 5 秒）')],
    # cardMysekaiCanvasBonuses 的三圍固定值合計；台服 2026/12 常見的等級：角色 Lv.17（34%）、團體與屬性 Lv.15（各 30%）；上限都是 Lv.20，卡在夢想水晶球的數量：1500 ×（1＋94%＋5%）＝2985
    'MySekai 畫布（無框畫）': [("每張約提升 <span class='hl'>2925 綜合力</span>。重複製作", f"綜合力<span class='hl'>{_CANVAS}</span>。{_CANVAS_EX}。重複製作"), (_CANVAS_EX0, _CANVAS_EX)],
    'MySekai 畫布（繁中服官方名稱：無框畫）': [('每張約提升 2925 綜合力。', f'綜合力{_CANVAS}。{_CANVAS_EX}。'), (_CANVAS_EX0, _CANVAS_EX)],
    'World Link 怎麼配隊伍': [
        ('（理論為WL2四當期+一團分</p>', '（理論為WL2四當期+一團分）</p>'),
        ('依然要五色屬性（理論為</p><p>WL3</p>', '依然要五色屬性</p>')],
    '特殊池的排期及復刻': [
        ('<p>通常在每年9月出現，____</p>', '<p>台服 2026 年開過 2 次：1/16～1/23、8/31～9/4</p>'),
        ('<p>有償池區塊[e]</p>', ''), ('<p>有償池區塊</p>', ''),
        ('服裝池參考上述有償池區塊的高級禮物招募', '服裝池參考〈什麼是付費池〉的高級禮物招募')],
    '終章的機制': [('AUTO 機制與 99 AUTO 補償等待台服說明。', '')],
    '自動該如何分配時間': [('<p>#WL2終章AUTO機制可能有變，等待台服說明。</p>', '')],
}
FIXES.update({
    # 台服 areaItemLevels／shopItems（商店 5～11）加總；目前上限是遊戲內實際開放的等級，主資料庫已收到 Lv.20
    '什麼是區域道具': [('分成角色、團體、屬性，目前角色最高為15等，團體單邊（有兩邊）最高也是15等，屬性單色單邊亦為15等，從0升到滿大約需要1.2億金幣及22700種子，10等以上需要使用水滴，台服在五週年之後上限將提升至20，需要龐大的水滴儲量，全升滿的區域道具加成為原始綜合力的90%，五週年後全升滿加成則為120%，另外，有副團體',
                '分成角色、團體、屬性。</p><ul><li>上限都是 Lv.20。Lv.16 起要夢想水晶球，數量有限，所以台服目前多半是角色道具 Lv.17、團體與屬性道具（各兩個）Lv.15（2026/12）。</li><li>加成：三類都 Lv.15 時共 90%，角色道具 Lv.17 時共 94%。</li><li>全部道具 Lv.0→15：約 2.39 億金幣、22,400 種子；角色道具再到 Lv.17：約 2,600 萬金幣。</li><li>升 Lv.11 與 Lv.16 以上要用祈願水滴，見〈什麼是水滴〉。</li><li>全部升到 Lv.20：Lv.0→20 約 4.17 億金幣、37,400 種子，加成共 120%。</li></ul><p>有副團體')],
    '什麼是水滴': [
        ('區域道具等級到特定等級需用指定數量祈願水滴提升上限，目前上限 Lv.15，五週年後開到 Lv.20。', '區域道具升到特定等級時要用。上限都是 Lv.20。Lv.16 起要夢想水晶球，數量有限，所以台服目前多半是角色道具 Lv.17、團體與屬性道具 Lv.15（2026/12）。'),
        ('<strong>開放上限所需水滴：</strong>', '<strong>升 Lv.11 所需：</strong>'),
        ('初音未來區域道具 1（各世界合計 5）。</p><p><strong>獲取', '初音未來區域道具 1（各世界合計 5）。</p><p><strong>Lv.16 起每級所需：</strong>角色區域道具 10；團體 30；屬性 20；虛擬歌手團體 12；初音未來 2（各世界合計 10）。每級另外要夢想水晶球：各團的角色道具 2、團體道具 5（該團顏色）；屬性道具 15、虛擬歌手的角色道具 10、虛擬歌手團體道具 10、初音未來 2（白色）。</p><p><strong>獲取')],
    # levels.json 的 card_skill_*、masterLessons.json 三項合計
    '什麼是技能等級': [('每等所需心願碎片經驗：</p>', '★4 每等所需心願碎片經驗：</p>'),
                ('<li>Lv.3→4：6000</li></ul>', '<li>Lv.3→4：6000</li></ul><p>生日卡 500／1500／3000，★3 25／75／150，★2 5／10／10，★1 1／2／2。</p>')],
    '什麼是專精': [('（每等 +600 表現力）', '（每等表現力：★4 +600、生日卡 +540、★3 +450、★2 +300、★1 +150）')],
})
# worldBloomDifferentAttributeBonuses：1、2 種都是 0%
FIXES['什麼是 World Link 活動'].append(('<p>2種屬性</p><p>50%</p><p>1種屬性</p><p>25%</p>', '<p>2種以下</p><p>0%</p>'))
FIX_TR = [   # 上面改出來的新段落的英日譯文
    ('在各個「世界」及現實世界中可以利用寶石及水滴和種子、金幣等素材升級，分成角色、團體、屬性。', 'Area items in each SEKAI and the real world are upgraded with gems, wish drops, seeds, coins and other materials, and come in character, unit and attribute types.', '各「セカイ」と現実世界のエリアアイテムは、宝石・しずく・種・コインなどの素材で強化でき、キャラ・ユニット・属性に分かれます。'),
    ('上限都是 Lv.20。Lv.16 起要夢想水晶球，數量有限，所以台服目前多半是角色道具 Lv.17、團體與屬性道具（各兩個）Lv.15（2026/12）。', 'The cap is Lv.20 for every item. From Lv.16 each level needs dream orbs, which are limited, so on TW most players are at character items Lv.17 and unit and attribute items (two each) Lv.15 (Dec 2026).', '上限はすべて Lv.20。Lv.16 からは数に限りのある「夢の宝玉」が必要なため、台湾版では現在、キャラアイテム Lv.17、ユニット・属性アイテム（各2つ）Lv.15 が一般的です（2026/12）。'),
    ('加成：三類都 Lv.15 時共 90%，角色道具 Lv.17 時共 94%。', 'Bonus: 90% in total with all three types at Lv.15, 94% with character items at Lv.17.', 'ボーナス：3種とも Lv.15 で合計 90%、キャラアイテムが Lv.17 なら合計 94%。'),
    ('全部道具 Lv.0→15：約 2.39 億金幣、22,400 種子；角色道具再到 Lv.17：約 2,600 萬金幣。', 'All items Lv.0→15: about 239 million coins and 22,400 seeds. Character items on to Lv.17: about 26 million coins more.', '全アイテム Lv.0→15：約2.39億コイン、種22,400個。キャラアイテムを Lv.17 まで：さらに約2,600万コイン。'),
    ('升 Lv.11 與 Lv.16 以上要用祈願水滴，見〈什麼是水滴〉。', 'Reaching Lv.11, and every level from Lv.16, uses wish drops; see the wish drops entry.', 'Lv.11 と Lv.16 以上にはしずくが必要です。しずくの項目を参照。'),
    ('主資料庫已有到 Lv.20 的資料，台服尚未開放：Lv.0→20 約 4.17 億金幣、37,400 種子，加成共 120%。', 'The master data already goes up to Lv.20, not yet open on TW: Lv.0→20 takes about 417 million coins and 37,400 seeds, for a 120% total bonus.', 'マスターデータには Lv.20 まであり、台湾版では未開放です：Lv.0→20 は約4.17億コイン、種37,400個、ボーナス合計 120%。'),
    ('有副團體的虛擬歌手成員若編於該團中，則可以獲得綜合力加成', "Virtual Singer members with a sub-unit get the team power bonus when placed in that unit's team", 'サブユニット付きのバーチャル・シンガーはそのユニットの編成に入れると総合力ボーナスを得られます'),
    ('繁中服官方名稱為祈願水滴。區域道具升到特定等級時要用。上限都是 Lv.20。Lv.16 起要夢想水晶球，數量有限，所以台服目前多半是角色道具 Lv.17、團體與屬性道具 Lv.15（2026/12）。', 'Officially called “wish drops” on TW. Used to raise area items to certain levels. The cap is Lv.20 for every item. From Lv.16 each level needs dream orbs, which are limited, so on TW most players are at character items Lv.17 and unit and attribute items Lv.15 (Dec 2026).', '繁体字版の公式名称は「祈願水滴」。エリアアイテムを特定のレベルに上げるときに使います。上限はすべて Lv.20。Lv.16 からは数に限りのある「夢の宝玉」が必要なため、台湾版では現在、キャラアイテム Lv.17、ユニット・属性アイテム Lv.15 が一般的です（2026/12）。'),
    ('升 Lv.11 所需：', 'To reach Lv.11:', 'Lv.11 に必要な数：'),
    ('Lv.16 起每級所需：', 'Per level from Lv.16:', 'Lv.16 以降の1レベルごと：'),
    ('角色區域道具 10；團體 30；屬性 20；虛擬歌手團體 12；初音未來 2（各世界合計 10）。每級另外要夢想水晶球：各團的角色道具 2、團體道具 5（該團顏色）；屬性道具 15、虛擬歌手的角色道具 10、虛擬歌手團體道具 10、初音未來 2（白色）。', 'Character items 10; unit 30; attribute 20; Virtual Singer unit 12; Hatsune Miku 2 (10 across all SEKAI). Each level also needs dream orbs: 2 for a unit member’s character item and 5 for a unit item (that unit’s colour); 15 for an attribute item, 10 for a Virtual Singer’s character item, 10 for a Virtual Singer unit item and 2 for Hatsune Miku (white).', 'キャラアイテム 10、ユニット 30、属性 20、バーチャル・シンガーのユニット 12、初音ミク 2（全セカイ合計 10）。さらに1レベルごとに夢の宝玉が必要です：各ユニットのキャラアイテム 2、ユニットアイテム 5（そのユニットの色）、属性アイテム 15、バーチャル・シンガーのキャラアイテム 10、バーチャル・シンガーのユニットアイテム 10、初音ミク 2（白）。'),
    ('每個成員附帶的技能功能與倍率不同，上限皆為 Lv.4。★4 每等所需心願碎片經驗：', 'Each member has a different skill effect and multiplier; all cap at Lv.4. Wish piece EXP needed per level for ★4:', 'メンバーごとにスキルの効果と倍率が異なり、上限はどれも Lv.4 です。★4の各レベルに必要な経験値：'),
    ('生日卡 500／1500／3000，★3 25／75／150，★2 5／10／10，★1 1／2／2。', 'Birthday cards 500/1500/3000, ★3 25/75/150, ★2 5/10/10, ★1 1/2/2.', '誕生日カード 500／1500／3000、★3 25／75／150、★2 5／10／10、★1 1／2／2。'),
    ('可透過成員的專精特訓提升專精等級，提升該成員基礎表現力（每等表現力：★4 +600、生日卡 +540、★3 +450、★2 +300、★1 +150）。若成員附帶演出服裝或髮型（期間限定成員），可在對應專精等級解鎖其他顏色或髮型：', "Master rank is raised through a member's master rank training, boosting that member's base stats (per rank: ★4 +600, birthday +540, ★3 +450, ★2 +300, ★1 +150). If the member comes with a costume or hairstyle (limited members), other colors or hairstyles unlock at certain master ranks:", 'メンバーのマスターランク特訓でマスターランクを上げると、そのメンバーの基礎パフォーマンスが上がります（1ランクごとに ★4 +600、誕生日カード +540、★3 +450、★2 +300、★1 +150）。衣装や髪型付きのメンバー（期間限定メンバー）は、対応するマスターランクで別カラーや髪型が解放されます：'),
    ('2種以下', '2 or fewer', '2属性以下'),
    ('排位賽（ランクマッチ）是以「賽季」為單位、玩家 1v1 競爭分數的對戰模式，獨立於活動之外可平行進行。每季 1／4／7／10 月 1 日 12:00 開始，為期 3 個月。',
     'Rank Match (ランクマッチ) is a season-based 1v1 score battle mode, separate from events and playable alongside them. A season starts at 12:00 on the 1st of January, April, July and October and lasts 3 months.',
     'ランクマッチは「シーズン」単位でプレイヤー同士が 1v1 でスコアを競う対戦モードで、イベントとは独立して並行してプレイできます。シーズンは1・4・7・10月の1日12:00に始まり、3か月間です。'),
    ('EXPERT 或 MASTER 難度 FULL COMBO 5 首以上（日服 10 首；APPEND 不計）', 'FULL COMBO 5 or more songs on EXPERT or MASTER (JP: 10; APPEND excluded)', 'EXPERT または MASTER で 5曲以上 FULL COMBO（日本版は10曲、APPEND は対象外）'),
    ('保持 GREAT 以上 140%，出現 GOOD 以下後 90%', '140% while every note is GREAT or better, 90% after a GOOD or worse', 'GREAT以上を維持で140%、GOOD以下が出た後は90%'),
    ('；回血卡、判卡也一樣有（★4 判卡的判定強化 Lv.1 為 5.5 秒、Lv.4 為 7 秒，分數加成都是 5 秒）。', '; heal and judgement cards have it too (a ★4 judgement card\'s judgement boost lasts 5.5 seconds at Lv.1 and 7 at Lv.4; the score boost is always 5 seconds).',
     'があり、ライフ回復や判定強化のスキルも同じです（★4の判定強化はLv.1で5.5秒、Lv.4で7秒。スコアアップはどれも5秒間）。'),
    ('繁中服官方名稱：無框畫。用卡面做的裝飾，綜合力', 'Official TW name: frameless painting. A decoration made from card art. Team power: ', '繁体字版の公式名称：無框畫。カードイラストで作る飾りで、総合力の'),
    (_CANVAS, 'base ★4 1500, birthday 1200, ★3 900, ★2 600, ★1 300, then multiplied by area item and character rank bonuses', '基礎値は★4 1500、誕生日 1200、★3 900、★2 600、★1 300。これにエリアアイテムとキャラクターランクのボーナスが乗る'),
    (f'。{_CANVAS_EX}。重複製作不會再次提升；花前製作過花後製作不再提升，反之亦然。',
     '. Example: about 2985 for a ★4 with matching unit and attribute, character items at Lv.17, unit and attribute items at Lv.15 and a 5% character rank bonus. Crafting again won\'t raise it further; if you crafted the pre-training version, the post-training one won\'t raise it, and vice versa.',
     '。例：★4でユニット・属性一致、キャラアイテムLv.17、ユニット・属性アイテムLv.15、キャラクターランク5%なら約2985。重複して作っても再度上がりません。特訓前を作っていれば特訓後を作っても上がらず、逆も同様です。'),
    (f'畫布 = 用卡面做的裝飾，綜合力{_CANVAS}。{_CANVAS_EX}。',
     'Canvas = a decoration made from card art. Team power: base ★4 1500, birthday 1200, ★3 900, ★2 600, ★1 300, then multiplied by area item and character rank bonuses. Example: about 2985 for a ★4 with matching unit and attribute, character items at Lv.17, unit and attribute items at Lv.15 and a 5% character rank bonus.',
     'キャンバス＝カードイラストで作る飾り。総合力の基礎値は★4 1500、誕生日 1200、★3 900、★2 600、★1 300。これにエリアアイテムとキャラクターランクのボーナスが乗る。例：★4でユニット・属性一致、キャラアイテムLv.17、ユニット・属性アイテムLv.15、キャラクターランク5%なら約2985。'),
    ('WL2（虛擬歌手）:五位V家，需五色屬性（理論為當期初音/MEIKO擇一+剩下四個當期）', 'WL2 (Virtual Singers): five Virtual Singers; needs all five attributes (ideal: current Miku or MEIKO + the other four current-event)',
     'WL2（バーチャル・シンガー）：バーチャル・シンガー5人、5属性必要（理論は今回のミクか MEIKO のどちらか＋残り4人の今回カード）'),
    ('WL2（終章原創角色）:比照WL2配置，但隊長位為要衝的角色（理論為WL2四當期+一團分）', "WL2 (final chapter, original characters): same as WL2, but the leader slot is the character you're pushing (ideal: four WL2 current-event + one unit-scaling)",
     'WL2（終章・オリジナルキャラ）：WL2 と同じ構成だが、リーダー枠は走るキャラ（理論は WL2 の今回カード4枚＋ユニット人数型1枚）'),
    ('WL2（終章虛擬歌手）:比照WL2配置，但只會吃四位當期所以第五位可以選高倍率卡，依然要五色屬性', 'WL2 (final chapter, Virtual Singers): same as WL2, but only four current-event cards count, so the fifth can be a high-multiplier card; still needs all five attributes',
     'WL2（終章・バーチャル・シンガー）：WL2 と同じ構成だが、今回カードは4人分しか効かないので5人目は高倍率カードでOK。5属性は必要'),
    ('台服 2026 年開過 2 次：1/16～1/23、8/31～9/4', 'TW ran it twice in 2026: 1/16 to 1/23 and 8/31 to 9/4', '台湾版は2026年に2回開催：1/16～1/23、8/31～9/4'),
    ('服裝池參考〈什麼是付費池〉的高級禮物招募', 'For costume gachas, see the premium gift gacha in the paid gacha entry', '衣装ガチャは「有償ガチャとは」のプレミアムギフトガチャを参照'),
    ('實際組卡可參考 WL 組隊教學，活動時間 72 小時。單卡技能上限調整成 140%，故推者滿倍率 3.52，理論跑者跑隊倍率 3.2。記得把主稱號改成自推的 wl2 T500 以內活動稱號（也可加加成）。總體有些差距，但活動加成基本上就是你在 wl2 的加成再 +15%。',
     "For actual decks see the WL deck guide; the event lasts 72 hours. The per-card skill cap is set to 140%, so a pusher's max multiplier is 3.52 and a theoretical runner deck is 3.2. Remember to set your main title to your favorite's WL2 top-500 event title (it can add bonus too). There are some differences overall, but the event bonus is basically your WL2 bonus +15%.",
     '実際の編成は WL 編成ガイドを参照。イベント期間は72時間。カード1枚のスキル上限が 140% に調整されるため、押し手の最大倍率は 3.52、走者編成の理論値は 3.2。メイン称号を推しの WL2 T500 以内のイベント称号に変えるのを忘れずに（ボーナスも付きます）。全体的に多少の差はありますが、イベントボーナスは基本的に WL2 でのボーナス +15%。'),
    ('※此為wl2加成，wl1可見官網更新公告', '※These are WL2 bonuses; for WL1 see the official update notice', '※これは WL2 のボーナスです。WL1 は公式サイトの更新告知を参照'),
    ('（官網「v3.4.0」版本更新內容 圖片）', '(official site “v3.4.0” update notes image)', '（公式サイト「v3.4.0」アップデート内容の画像）'),
]
DOC = 'https://docs.google.com/document/d/1LWN-V9qC58GQsp7-itFBUwuR2rMnTc-jlk_ywYM6-mQ/edit?usp=drivesdk'   # 教學原始文檔
NOTE = re.compile(r'\[[a-z]\]')   # Google 文件的註腳記號 [a]、[b]…


def fix(qa):
    """刪重複條目＋更正內文；data/tutorial-data.js 與舊版 tutorial.html 的 QA 都走這支"""
    names = {x['q'] for x in qa}
    out = [dict(x) for x in qa if not (x['q'] in DROP and DROP[x['q']] in names)]
    for x in out:
        x['a'] = NOTE.sub('', x['a'])
        for a, b in FIXES.get(x['q'], []):
            if not (a in b and b in x['a']):   # 補在原文後面的（圖片）只補一次
                x['a'] = x['a'].replace(a, b)
    return out


def moved(qa):
    """{舊「分類::題目」: 保留那則的「分類::題目」}：「看完了」的紀錄用"""
    at = {x['q']: x['cat'] + '::' + x['q'] for x in qa}
    was = lambda q: 'adv' if q in ('什麼是炸房/跳車', '推隊的基本常見要素', '跳推及雙開至於多開的小技巧') else 'skill' if q == '排位系統-RANK MATCH' else 'basic'
    return {was(a) + '::' + a: at[b] for a, b in DROP.items() if b in at}


TAG = re.compile(r'<[^>]+>')
HAN = re.compile(r'[\u3400-\u9fff]')


def segs(h):
    """跟 tools/build-i18n.py 的 strings() 一樣切段：標籤之間的文字"""
    import html
    return [html.unescape(x).strip() for x in TAG.split(h) if html.unescape(x).strip()]


def pairs():
    """[(繁中, English, 日本語)]：教學內文逐段對照與分類名、問題標題"""
    out = [(CAT_NEWBIE[1], CAT_NEWBIE[3], CAT_NEWBIE[4])]
    out += [(v[0], v[1], v[2]) for v in CAT_RENAME.values()]
    out.append((CAT_FAQ[1], CAT_FAQ[3], CAT_FAQ[4]))
    for q, _kw, zh, en, ja in [CARD] + NEWBIE + FAQ:
        if not (TAG.findall(zh) == TAG.findall(en) == TAG.findall(ja)):
            raise SystemExit(f'教學「{q}」三種語言的標籤結構不一樣，逐段對照會錯位')
        a, b, c = segs(zh), segs(en), segs(ja)
        if not (len(a) == len(b) == len(c)):
            raise SystemExit(f'教學「{q}」三種語言的段落數不一樣：{len(a)} / {len(b)} / {len(c)}')
        out += [x for x in zip(a, b, c) if HAN.search(x[0])]   # 圖裡的數字（×35、0～10）不用翻
        out.append((q,) + (Q_TR.get(q) or FAQ_TR[q]))
        out.append((_kw,) + (KW_TR.get(q) or FAQ_KW_TR[q]))
    return out + FIX_TR


# 2027/1：之前把「角色 Lv.17、團體與屬性 Lv.15」寫成上限。上限其實都是 Lv.20，卡在夢想水晶球的數量。
# 已經產生過的資料裡是舊句子，所以補一組「舊句子 → 新句子」
_AREA_NEW = '上限都是 Lv.20。Lv.16 起要夢想水晶球，數量有限，所以台服目前多半是角色道具 Lv.17、團體與屬性道具'
for _k, _p in {
    '什麼是區域道具': [('台服目前上限（2026/12）：角色道具 Lv.17，團體與屬性道具（各兩個）Lv.15。', _AREA_NEW + '（各兩個）Lv.15（2026/12）。'),
                ('主資料庫已有到 Lv.20 的資料，台服尚未開放：Lv.0→20', '全部升到 Lv.20：Lv.0→20')],
    '什麼是水滴': [('台服目前上限（2026/12）：角色道具 Lv.17，團體與屬性道具 Lv.15。', _AREA_NEW + ' Lv.15（2026/12）。'),
                ('角色區域道具 10；團體 30；屬性 20；虛擬歌手團體 12；初音未來 2（各世界合計 10）。Lv.18 以上與團體、屬性的 Lv.16 以上只在主資料庫，台服尚未開放。', '角色區域道具 10；團體 30；屬性 20；虛擬歌手團體 12；初音未來 2（各世界合計 10）。每級另外要夢想水晶球：各團的角色道具 2、團體道具 5（該團顏色）；屬性道具 15、虛擬歌手的角色道具 10、虛擬歌手團體道具 10、初音未來 2（白色）。')],
}.items():
    FIXES[_k] = list(FIXES.get(_k, [])) + _p


def apply(cats, qa):
    """cats：[{id,name,c}]，qa：[{cat,q,a,kw}] → 套用站上編修後的 (cats, qa)"""
    cats = [dict(c) for c in cats if c['id'] not in (CAT_NEWBIE[0], CAT_FAQ[0])]
    for c in cats:
        if c['id'] in CAT_RENAME:
            c['name'] = CAT_RENAME[c['id']][0]
    cats.insert(0, {'id': CAT_NEWBIE[0], 'name': CAT_NEWBIE[1], 'c': CAT_NEWBIE[2]})
    cats.insert(1, {'id': CAT_FAQ[0], 'name': CAT_FAQ[1], 'c': CAT_FAQ[2]})   # 常見問題排在第一週新手後面
    qa = fix([x for x in qa if x.get('cat') not in (CAT_NEWBIE[0], CAT_FAQ[0])])
    for x in qa:
        if x['cat'] == 'basic' and x['q'] in TO_ADV:
            x['cat'] = 'adv'
        if x['q'] == CARD[0]:
            x['a'], x['kw'] = CARD[2], CARD[1]
    qa = ([{'cat': CAT_NEWBIE[0], 'q': q, 'a': zh, 'kw': kw} for q, kw, zh, _en, _ja in NEWBIE]
          + [{'cat': CAT_FAQ[0], 'q': q, 'a': zh, 'kw': kw} for q, kw, zh, _en, _ja in FAQ] + qa)
    order = {c['id']: i for i, c in enumerate(cats)}
    qa.sort(key=lambda x: order.get(x['cat'], 99))   # 穩定排序：同分類維持原本順序，「全部」也照分類排
    return cats, qa
