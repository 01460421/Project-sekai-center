"""教學大全的站上編修（tools/build-tutorial.py 每次重建都會套用；也可以單獨跑 `python3 tools/build-tutorial.py --site`）。

原檔（Google 文件）是車隊整理的，「基礎」一開頭就是車隊、拍蝦、S6 這些衝榜用語，剛入坑的人看不懂也找不到「怎麼變強」。
這裡做三件事，都在資料這一層，畫面不用特別處理：
  1. 在「基礎」前面加「第一週新手」分類（NEWBIE）：遊戲在玩什麼、怎麼變強、每天該做什麼、火怎麼用、水晶存還是抽、
     該抽哪種池、活動怎麼玩、名詞小辭典、本站先用哪些功能。內容照台服（繁中服）的規則寫。
  2. 衝榜用語（TO_ADV）從「基礎」搬到「進階／衝榜」。
  3. 「卡是什麼」改寫成說明卡的用途（組隊、綜合力、技能），原本只有一句「官方名稱是成員」。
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
     '<p>這個遊戲的「變強」就是提高隊伍的<strong>綜合力</strong>：隊伍 5 張卡的數值加總，再加上區域道具、角色等級等加成。打得一樣好時，綜合力越高分數越高，活動拿到的活動 P 也跟分數有關。</p>'
     '<p>新手照這個順序最划算：</p>'
     '<ol><li><strong>練卡片等級</strong>：用練習譜和金幣升等；★3、★4 卡練滿後可以<strong>特訓</strong>，等級上限和數值都會再提高。</li>'
     '<li><strong>讀卡面劇情</strong>：每張卡的前篇、後篇讀完都會加數值，需要的素材不多，很划算。</li>'
     '<li><strong>升區域道具</strong>：在各個「世界」裡用金幣與種子等素材升級，加成對應角色、團體或屬性的卡。</li>'
     '<li><strong>專精</strong>：重複抽到同一張卡就能升專精（最多 5 級），數值與活動加成都會變高；也可以用心願純結晶（俗稱音符）升。</li>'
     '<li><strong>技能等級</strong>：用技能升級譜升，最高 Lv.4，技能（多半是提升分數）會變強。</li>'
     '<li><strong>角色等級</strong>：用那位角色的卡打歌、每天打挑戰 LIVE 就會漲，等級越高綜合力加成越多。</li></ol>'
     '<p>組隊時先放綜合力高、技能是「提升分數」的卡；活動期間再換上符合活動加成的角色與屬性。想算自己隊伍的綜合力，可以用本站的「組隊綜合力與倍率」。</p>',
     '<p>"Getting stronger" in this game means raising your team\'s <strong>power</strong>: the stats of your five cards added up, plus bonuses from area items, character rank and so on. If you play equally well, higher power means a higher score, and event points depend on your score too.</p>'
     '<p>For a new player this order pays off best:</p>'
     '<ol><li><strong>Level up cards</strong> with practice scores and coins; once a ★3 or ★4 card is maxed you can do <strong>special training</strong>, which raises its level cap and stats again.</li>'
     '<li><strong>Read card stories</strong>: reading each card\'s first and second episode adds stats and costs few materials.</li>'
     '<li><strong>Upgrade area items</strong> in each SEKAI with coins, seeds and other materials; they boost cards of that character, unit or attribute.</li>'
     '<li><strong>Master rank</strong>: pulling a duplicate of a card raises its master rank (up to 5), boosting stats and event bonus; wish crystals ("notes") work too.</li>'
     '<li><strong>Skill level</strong>: raise it with skill-up scores, up to Lv.4, so the skill (usually a score boost) gets stronger.</li>'
     '<li><strong>Character rank</strong> grows as you play with that character\'s cards and do the daily Challenge Live; higher rank adds more power.</li></ol>'
     '<p>When building a team, start with high-power cards whose skill boosts score; during an event, swap in the characters and attribute the event boosts. To work out your team\'s power, use this site\'s Team Power &amp; Multiplier page.</p>',
     '<p>このゲームで「強くなる」とは、ユニットの<strong>総合力</strong>を上げることです。編成した5枚の数値の合計に、エリアアイテムやキャラクターランクなどのボーナスが加わります。同じ精度なら総合力が高いほどスコアが上がり、イベントポイントもスコアで決まります。</p>'
     '<p>初心者はこの順番がおすすめです。</p>'
     '<ol><li><strong>カードのレベル上げ</strong>：練習用スコアとコインで上げます。★3・★4はレベル上限まで育てると<strong>特訓</strong>でき、上限と数値がさらに上がります。</li>'
     '<li><strong>サイドストーリーを読む</strong>：各カードの前編・後編を読むと数値が上がり、必要な素材も少なくお得です。</li>'
     '<li><strong>エリアアイテムの強化</strong>：各セカイでコインや種などの素材を使って強化すると、対応するキャラ・ユニット・属性のカードにボーナスがつきます。</li>'
     '<li><strong>マスターランク</strong>：同じカードが重なるとマスターランク（最大5）が上がり、数値とイベントボーナスが増えます。願いの結晶（通称音符）でも上げられます。</li>'
     '<li><strong>スキルレベル</strong>：スキルアップスコアで最大Lv.4まで上げると、スキル（主にスコアアップ）が強くなります。</li>'
     '<li><strong>キャラクターランク</strong>：そのキャラのカードでライブしたり、毎日チャレンジライブをすると上がり、高いほど総合力ボーナスが増えます。</li></ol>'
     '<p>編成は総合力が高くスコアアップスキルを持つカードから。イベント中はボーナス対象のキャラと属性に入れ替えます。自分のユニットの総合力はこのサイトの「編成総合力と倍率」で計算できます。</p>'],
    ['每天該做什麼', '每天 每日 日常 例行 該做什麼 挑戰 live 登入 新手',
     '<ol><li><strong>領登入獎勵</strong>：每天都有水晶和素材。</li>'
     '<li><strong>打一次挑戰 LIVE</strong>：每天限 1 次（凌晨 4:00 重置），蓋章可以拿免費水晶，從星期一連續打滿 7 天還能自選一份獎勵；也是升角色等級的主要方法。</li>'
     '<li><strong>把火（LIVE BONUS）用掉</strong>：火會自己慢慢回，滿了就不再回，放著等於浪費，詳見〈體力（火）怎麼用〉。</li>'
     '<li><strong>有活動就參加</strong>：活動期間打任何歌都能累積活動 P，換卡、水晶和素材；不用衝名次也很值得。</li>'
     '<li><strong>去我的「世界」（豆森）採集</strong>：素材每天會重生，拿去做家具和提升綜合力的道具。</li></ol>'
     '<p>有空再做：看主線、活動劇情與區域對話（第一次看大多有水晶等獎勵）、參加虛擬 Live、完成任務頁的任務。</p>',
     '<ol><li><strong>Collect the login bonus</strong>: crystals and materials every day.</li>'
     '<li><strong>Play one Challenge Live</strong>: once a day (resets at 4:00 AM); each day stamps a card that gives free crystals, and seven days in a row from Monday lets you pick an extra reward. It is also the main way to raise character rank.</li>'
     '<li><strong>Spend your Live Bonus ("fire")</strong>: it refills slowly and stops when full, so leaving it full wastes it; see "How do I use Live Bonus (fire)".</li>'
     '<li><strong>Join the current event</strong>: any song you play adds event points for cards, crystals and materials; worth it even if you never aim for a ranking.</li>'
     '<li><strong>Gather in MySekai</strong>: materials respawn every day; use them for furniture and power-boosting items.</li></ol>'
     '<p>When you have time: read the main story, event stories and area conversations (most give crystals or other rewards the first time), join Virtual Lives, and clear missions.</p>',
     '<ol><li><strong>ログインボーナスを受け取る</strong>：毎日クリスタルと素材がもらえます。</li>'
     '<li><strong>チャレンジライブを1回</strong>：1日1回（午前4:00リセット）。スタンプで無償クリスタルがもらえ、月曜から7日連続でプレイすると報酬を1つ選べます。キャラクターランクを上げる主な方法でもあります。</li>'
     '<li><strong>ライブボーナス（通称火）を使い切る</strong>：少しずつ回復し、満タンになると止まるので、放置するとムダになります。詳しくは「ライブボーナス（火）の使い方」へ。</li>'
     '<li><strong>イベントに参加</strong>：期間中はどの曲をプレイしてもイベントポイントが貯まり、カードやクリスタル、素材と交換できます。順位を狙わなくても十分お得です。</li>'
     '<li><strong>マイセカイで素材集め</strong>：素材は毎日復活します。家具や総合力アップのアイテム作りに使いましょう。</li></ol>'
     '<p>時間があれば：メインストーリー、イベントストーリー、エリア会話を読む（初回はたいていクリスタルなどの報酬あり）、バーチャルライブに参加、ミッションをこなす。</p>'],
    ['體力（火）怎麼用', '火 體力 體 live bonus 倍率 回復 大罐 小罐 新手',
     '<p>畫面上方的火叫 <strong>LIVE BONUS</strong>，俗稱火或體：每 30 分鐘回 1 個，最多存 10 個，滿了就不再回。</p>'
     '<p>打歌前可以選這場要燒幾個火（0～10）。燒越多，這場拿到的活動 P、經驗值等獎勵倍率越高：1 火是 5 倍、5 火是 25 倍，6 火以後每多一個加得越來越少，10 火是 35 倍。</p>'
     '<p>新手建議：</p>'
     '<ul><li>活動期間把火用在活動上，每天至少把自然回的火用完。</li>'
     '<li>平常火快滿了就隨便打幾首用掉，不用省。</li>'
     '<li>回火的 LIVE BONUS 飲料（大罐、小罐）先留著，等活動想多拿獎勵時再喝。</li></ul>'
     '<p>想算活動要打幾場、要不要喝飲料，可以用計算中心的「活動試算」與「體力回復試算」。</p>',
     '<p>The flame at the top of the screen is the <strong>Live Bonus</strong>, called "fire" by players: it refills 1 every 30 minutes up to 10, and stops refilling when full.</p>'
     '<p>Before a song you choose how many to burn (0 to 10). The more you burn, the bigger the multiplier on event points, EXP and other rewards for that song: 1 fire is ×5, 5 fire is ×25, after 6 each extra one adds less, and 10 fire is ×35.</p>'
     '<p>Tips for new players:</p>'
     '<ul><li>During an event, spend fire on the event and use at least what refills each day.</li>'
     '<li>Outside events, play a few songs whenever it is nearly full; no need to save it.</li>'
     '<li>Keep Live Bonus drinks (large and small) for an event when you want extra rewards.</li></ul>'
     '<p>To plan how many songs an event needs or whether to drink, use Event Planner and Energy Recovery in the Calculator.</p>',
     '<p>画面上部の炎は<strong>ライブボーナス</strong>（通称火）です。30分ごとに1回復し、最大10個まで。満タンになると回復が止まります。</p>'
     '<p>ライブ前に消費数（0～10）を選べます。多いほどイベントポイントや経験値などの報酬倍率が上がり、1個で5倍、5個で25倍、6個目からは伸びが小さくなり、10個で35倍です。</p>'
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
     '<ul><li><strong>限定（期間限定招募）</strong>：限定卡只在這期出現，錯過要等復刻（通常隔一年左右）。喜歡的角色出限定卡最值得抽。</li>'
     '<li><strong>Fes（絢爛慶典招募）</strong>：每 3 個月一次，★4 機率加倍（3% → 6%）；Fes 卡的技能最強，而且不復刻。想變強的話這是最划算的池。</li>'
     '<li><strong>生日（生日招募）</strong>：角色生日前後開，生日卡能升角色等級，推角的生日池很多人會抽。</li>'
     '<li><strong>一般／常駐</strong>：之後也抽得到的卡，除非剛好有很想要的，不然優先度最低。</li>'
     '<li><strong>有償池</strong>：只能用有償水晶，不花錢的話可以不用看。</li></ul>'
     '<p>一句話：<strong>喜歡的角色的限定卡 ＞ Fes ＞ 推角生日 ＞ 一般池</strong>。抽之前可以用本站的「抽卡模擬」試試手氣，「卡池列表」看每一池的機率提升卡（PU）。</p>',
     '<ul><li><strong>Limited</strong>: limited cards appear only on that banner; if you miss one you wait for a rerun (usually about a year later). A limited card of a character you love is the best reason to pull.</li>'
     '<li><strong>Fes (Bloom Festival)</strong>: every three months, with doubled ★4 rates (3% → 6%); Fes cards have the strongest skills and are never rerun. If you want to get stronger, this is the best-value banner.</li>'
     '<li><strong>Birthday</strong>: opens around a character\'s birthday; birthday cards raise character rank, and many players pull for their favourite.</li>'
     '<li><strong>Regular / permanent</strong>: cards you can still pull later, so the lowest priority unless one is exactly what you want.</li>'
     '<li><strong>Paid banners</strong>: paid crystals only; skip them if you do not spend money.</li></ul>'
     '<p>In one line: <strong>a limited card of your favourite &gt; Fes &gt; your favourite\'s birthday &gt; regular banners</strong>. Before pulling, try your luck in this site\'s Gacha Simulator and check each banner\'s rate-up cards (PU) in the Banner List.</p>',
     '<ul><li><strong>限定（期間限定ガチャ）</strong>：限定カードはその回だけ。逃すと復刻（たいてい約1年後）まで待つことになります。好きなキャラの限定カードはいちばん引く価値があります。</li>'
     '<li><strong>フェス（ブルームフェス）</strong>：3か月ごとに開催、★4確率2倍（3% → 6%）。フェス限のスキルが最も強く、復刻もありません。強くなりたいならいちばんお得です。</li>'
     '<li><strong>誕生日（バースデーガチャ）</strong>：キャラの誕生日前後に開催。誕生日カードでキャラクターランクが上がり、推しの誕生日ガチャを引く人は多いです。</li>'
     '<li><strong>通常・恒常</strong>：あとからでも引けるカード。どうしても欲しいカードがない限り優先度は最低です。</li>'
     '<li><strong>有償ガチャ</strong>：有償クリスタル専用。課金しないなら見なくて大丈夫です。</li></ul>'
     '<p>まとめると<strong>好きなキャラの限定 ＞ フェス ＞ 推しの誕生日 ＞ 通常ガチャ</strong>。引く前にこのサイトの「ガチャシミュレーター」で運試しをしたり、「ガチャ一覧」で各ガチャのピックアップ（PU）を確認できます。</p>'],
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

TAG = re.compile(r'<[^>]+>')


def segs(h):
    """跟 tools/build-i18n.py 的 strings() 一樣切段：標籤之間的文字"""
    import html
    return [html.unescape(x).strip() for x in TAG.split(h) if html.unescape(x).strip()]


def pairs():
    """[(繁中, English, 日本語)]：教學內文逐段對照與分類名、問題標題"""
    out = [(CAT_NEWBIE[1], CAT_NEWBIE[3], CAT_NEWBIE[4])]
    out += [(v[0], v[1], v[2]) for v in CAT_RENAME.values()]
    for q, _kw, zh, en, ja in [CARD] + NEWBIE:
        if not (TAG.findall(zh) == TAG.findall(en) == TAG.findall(ja)):
            raise SystemExit(f'教學「{q}」三種語言的標籤結構不一樣，逐段對照會錯位')
        a, b, c = segs(zh), segs(en), segs(ja)
        if not (len(a) == len(b) == len(c)):
            raise SystemExit(f'教學「{q}」三種語言的段落數不一樣：{len(a)} / {len(b)} / {len(c)}')
        out += list(zip(a, b, c))
        out.append((q,) + Q_TR[q])
        out.append((_kw,) + KW_TR[q])
    return out


def apply(cats, qa):
    """cats：[{id,name,c}]，qa：[{cat,q,a,kw}] → 套用站上編修後的 (cats, qa)"""
    cats = [dict(c) for c in cats if c['id'] != CAT_NEWBIE[0]]
    for c in cats:
        if c['id'] in CAT_RENAME:
            c['name'] = CAT_RENAME[c['id']][0]
    cats.insert(0, {'id': CAT_NEWBIE[0], 'name': CAT_NEWBIE[1], 'c': CAT_NEWBIE[2]})
    qa = [dict(x) for x in qa if x.get('cat') != CAT_NEWBIE[0]]
    for x in qa:
        if x['cat'] == 'basic' and x['q'] in TO_ADV:
            x['cat'] = 'adv'
        if x['q'] == CARD[0]:
            x['a'], x['kw'] = CARD[2], CARD[1]
    qa = [{'cat': CAT_NEWBIE[0], 'q': q, 'a': zh, 'kw': kw} for q, kw, zh, _en, _ja in NEWBIE] + qa
    order = {c['id']: i for i, c in enumerate(cats)}
    qa.sort(key=lambda x: order.get(x['cat'], 99))   # 穩定排序：同分類維持原本順序，「全部」也照分類排
    return cats, qa
