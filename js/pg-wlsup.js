/* ---------- 頁面模組：WL 後排加成計算（page=wlsup） ----------
   從 js/app.js 搬出來（做法見 app.js 的 PM／loadPm）：加成計算（wlSupCalc）、終章主角挑選、篩選與卡池，
   截圖辨識卡庫（wlsScanOne：卡面特徵 sigOf／漢明距離）與 templates/wlsup.html 的處理函式。
   載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。資料載入（loadWLSup）仍在 app.js，go() 進頁時就開始抓。 */
export function pgWlsupMembers() {
  return {
    /* 站內通知。未讀數順著 /api/events 一起回來,不另外開一支輪詢。 */
    /* 單張截圖的完整流程。多選檔案時由 onWlsShot 逐檔呼叫，k/nAll 只拿來顯示進度。 */
    async wlsScanOne(f, k, nAll) {
      if (!f || this.state.wlsShotBusy) return;
      const pre = nAll > 1 ? '第 ' + k + '/' + nAll + ' 張　' : '';
      /* 第一次要連指紋庫一起載,比之後慢。不講的話畫面上只有
         「辨識中…」三個字,使用者會以為當掉而重按或關掉 —— 那一次額度就白花了。
         _sigsP 存在就代表這次開站已經載過,後面幾張快得多。 */
      const first = !this._sigsP;
      /* 進度條。AI 那一段拿不到真實進度 —— 一次請求，中間沒有回報 ——
         所以用「已經過幾秒」推一條會趨緩但永遠不停的線:
         pct = 起點 + 幅度 x (1 - e^(-t/40))，四十秒走一半、之後越來越慢，
         不會提前衝到終點、也不會卡住不動。卡住不動最容易讓人以為當掉而重按。
         比對那一段是本地運算，逐格回報真實進度。 */
      const t0 = Date.now();
      const prog = (pct, label) => this.setState({ wlsProg: pct, wlsProgLabel: label,
        wlsProgSide: Math.round((Date.now() - t0) / 1000) + ' 秒' });
      clearInterval(this._wlsTick);
      this._wlsTick = setInterval(() => {
        const st = this.state;
        if (!st.wlsShotBusy) { clearInterval(this._wlsTick); return; }
        const t = (Date.now() - t0) / 1000;
        const creep = st.wlsProgBase + st.wlsProgSpan * (1 - Math.exp(-t / 40));
        this.setState({ wlsProg: Math.max(st.wlsProg, creep),
          wlsProgSide: Math.round(t) + ' 秒' });
      }, 500);
      this.setState({ wlsShotBusy: true, wlsProg: 3, wlsProgBase: 3, wlsProgSpan: 0,
        wlsProgLabel: pre + '讀取圖片…', wlsProgSide: '0 秒',
        wlsShotMsg: first ? '第一次上傳要載入卡面指紋庫，會比之後慢，請勿關閉或重複點按。' : '' });
      try {
        const img = await new Promise((res, rej) => {
          /* 圖解完碼就把 blob 網址放掉:以前每張截圖（十幾 MB）的網址都留到關頁才釋放,
             連傳幾十張記憶體一路往上疊。解碼後的 img 仍可畫到 canvas,不受影響。 */
          const im = new Image(), u = URL.createObjectURL(f);
          im.onload = () => { URL.revokeObjectURL(u); res(im); };
          im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('圖片讀取失敗')); };
          im.src = u;
        });
        /* 送給模型的那份一律重新轉檔。手機截圖動輒 3000px、HEIC/PNG 原檔十幾 MB,
           base64 之後會超過後端上限 —— 以前是丟一句「圖片太大，請裁掉空白再試」,
           但相機與截圖本來就是那個尺寸,那等於把工具做不到的事推回給使用者。
           改成自己降:先降品質、再降尺寸,一路試到送得走為止。
           只有送模型的這一份會縮;裁圖比對用的仍是原圖 img,辨識精度不受影響。 */
        const CAP = 2600000;   // base64 字元數。後端上限 4 MB，留給 system 與工具定義
        let b64 = '';
        for (const [max, q] of [[1600, .8], [1600, .62], [1280, .6], [1024, .55], [800, .5]]) {
          const k = Math.min(1, max / Math.max(img.width, img.height));
          const cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(img.width * k));
          cv.height = Math.max(1, Math.round(img.height * k));
          const c2 = cv.getContext('2d');
          c2.imageSmoothingEnabled = true; c2.imageSmoothingQuality = 'high';
          c2.drawImage(img, 0, 0, cv.width, cv.height);
          b64 = cv.toDataURL('image/jpeg', q).split(',')[1] || '';
          if (b64.length <= CAP) break;
        }
        if (!b64) throw new Error('圖片轉檔失敗，請改用另一張圖片');

        const names = (this.state.rateChars || []).map(c => c[1]);
        // AI 那一段:從 8% 起，最多爬到 62%，四十秒走一半
        this.setState({ wlsProg: 8, wlsProgBase: 8, wlsProgSpan: 54,
          wlsProgLabel: pre + 'AI 讀取每一格的專精與技能等級…' });
        const r = await this.api('/api/chat', { method: 'POST', body: {
          op: this._wlsOp,
          // 截圖辨識沒有副作用,是雙路最划算的地方:兩家各讀一次再挑能用的那份
          dual: !!this.state.aiDual,
          /* 這裡曾經為了求快改走 vision 設定檔(Sonnet＋關閉思考＋effort low)。
             撤回了:實測 41 格的輸出裡,專精與技能等級全部是 MR5／SLv.4 ——
             真實卡庫不可能每張都滿,那是模型在複製貼上而不是在讀圖,
             連帶框也不準,整批辨識全錯。這一格的輸出有四十幾筆結構化資料,
             降階省下的時間換來的是不能用的結果。速度要另外想辦法。 */
          system: '你在讀一張 Project SEKAI 遊戲內「卡片一覽」的截圖。\n'
            + '每個卡片方塊上看得到這些東西：\n'
            + ' · 卡面下方的稀有度標記有兩種，先分清楚是哪一種再數：\n'
            + '　　星星（★）→ 一般卡，有幾顆就填幾（1～4）\n'
            + '　　蝴蝶結（緞帶打的結，左右各一片、中間一個結，只有一個，不是星形）→ 生日卡，填 9\n'
            + '　看到蝴蝶結就是 9，不要因為它只有一個就填 1 —— 生日卡沒有星星。\n'
            + ' · 左下角「SLv.N」＝技能等級，填 N（1～4）。整格找不到 SLv. 字樣才填 1。\n'
            + ' · 右下角菱形徽章裡的數字＝專精等級。**這一格沒有菱形徽章就是 0**，\n'
            + '　不要因為看不到就跳過、也不要猜一個數字 —— 大多數卡本來就是 0。\n'
            + '　有徽章的話，數字就寫在菱形正中央（1～5）。\n'
            + ' · 專精與技能等級直接決定加成的數值，是這張截圖最要緊的兩個數字，\n'
            + '　每一格都要各自看清楚再填，不要因為前一格是多少就沿用。\n'
            + ' · 角色＝從頭像辨認，只能填這個清單裡的名字：' + names.join('、') + '\n\n'
            + '每一格還要給它在圖片上的位置 box，用 0~1 的相對座標（x,y 是左上角，w,h 是寬高），'
            + '**要框住整個卡片方塊（含外框與下方的 SLv 條）**，不要只框臉。\n'
            + '看不清楚的那一格就不要放進來，寧可漏也不要猜 —— 猜錯會讓使用者的加成算錯。',
          messages: [{ role: 'user', content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } },
            { type: 'text', text: '把這張截圖裡每一張卡抄下來，呼叫 submit_cards 回報。' },
          ] }],
          tools: [{ name: 'submit_cards', description: '回報截圖裡辨識到的卡片。',
            input_schema: { type: 'object', properties: {
              cards: { type: 'array', description: '每張卡一筆，依畫面順序', items: { type: 'object', properties: {
                character: { type: 'string', description: '角色名，必須是清單裡的其中一個' },
                rarity: { type: 'integer', description: '星星幾顆就填幾（1-4）；標記是蝴蝶結（緞帶）的生日卡填 9' },
                master_rank: { type: 'integer', description: '右下角菱形徽章裡的數字 1-5；沒有菱形徽章就填 0' },
                skill_level: { type: 'integer', description: 'SLv. 後面的數字 1-4；沒看到 SLv. 就填 1' },
                box: { type: 'object', description: '這一格在圖上的相對位置 0~1', properties: {
                  x: { type: 'number' }, y: { type: 'number' },
                  w: { type: 'number' }, h: { type: 'number' } },
                  required: ['x', 'y', 'w', 'h'] },
              }, required: ['character', 'rarity', 'master_rank', 'skill_level', 'box'] } },
              unreadable: { type: 'integer', description: '看不清楚而略過的張數' },
            }, required: ['cards'] } }],
        } });
        /* 上面那段註解記的失敗樣態(整批 MR5／SLv.4)一直沒有守門的程式,只有人眼發現。
           現在把它寫成驗證條件:整批專精＋技能等級完全一致就是模型在複製貼上,
           不是在讀圖。雙路模式下這一路會被判定不可用,自動改採另一家。 */
        const sane = (x) => {
          const cs = x && Array.isArray(x.cards) ? x.cards : null;
          if (!cs || !cs.length) return false;
          if (cs.length >= 6) {
            const uniq = {}; let k = 0;
            cs.forEach(c => { const key = c.master_rank + '/' + c.skill_level; if (!uniq[key]) { uniq[key] = 1; k++; } });
            if (k === 1) return false;
          }
          return true;
        };
        await this.loadAi(); const pick = this.aiPickLane(r, 'submit_cards', sane);
        const got = (pick.input && Array.isArray(pick.input.cards)) ? pick.input.cards : null;
        if (!got || !got.length) throw new Error('辨識沒有回傳結果，請換一張更清楚的截圖');
        if (!sane(pick.input)) throw new Error('辨識結果每一格都一樣，通常代表模型沒有真的在讀圖，請換一張更清楚的截圖');

        /* ---- 第二段:認出是哪一張卡 ---- */
        this.setState({ wlsProg: 64, wlsProgBase: 64, wlsProgSpan: 4,
          wlsProgLabel: pre + (first ? '載入卡面指紋庫…' : '比對卡面…') });
        const [SIGS] = await Promise.all([this.loadCardSigs(), this.loadCards()]);
        const s0 = this.state;
        const cards = s0.rateCards || [];
        const idOf = {}, nmOf = {}, unOf = {};
        (this.state.rateChars || []).forEach(c => { idOf[c[1]] = c[0]; nmOf[c[0]] = c[1]; unOf[c[0]] = c[2]; });
        /* 比對範圍是整個卡庫,不縮。
           這裡踩過兩次,兩邊都量過:

           ① 不能用模型讀到的角色當硬性條件。鏡音鈴讀成鏡音連的那一格,
              真正那張卡就被排除在候選之外,再怎麼比也比不中。

           ② 也不能用「上面選的那一章」來縮。章節本身是可靠的(使用者自己點的),
              但它只決定「哪些卡有資格進後排」,不決定「截圖裡有哪些卡」——
              卡庫截圖裡本來就有別團的卡。以 VBS 那一章為例,池子 236 張、
              池外 1,013 張;MEIKO 的 50 張裡只有 9 張進得了那個池,另外 41 張
              一定會被硬湊到池子裡最近的一張。實測三張池外的 MEIKO 卡,
              用池子比全部認錯,其中一張距離 74、差距 9,兩道門檻都通過,
              被標成「有把握」但是錯的;改用整庫比是 25~37、差距 37~61,三張全對。

           整庫比對得起:量過全部 1,249 張一起比,任兩張不同卡的指紋最近也差 74
           (5% 分位 80、中位 88),而對得上的落在 25~67。差得夠開。
           章節該用在哪裡?用在算加成時判斷資格 —— wlSupCalc 本來就在做那件事。 */
        /* 比對範圍。這件事來回改過幾次,把量到的結論寫在這裡:

           真實裁圖對得上的距離約 67,而全庫任兩張不同卡最近是 74 —— 只差 7。
           邊界這麼薄的原因是遊戲格子上疊著屬性圖示、星星、SLv 條、專精菱形,
           每一格都一樣,把所有距離往中間壓。攤開 2,074 枚指紋比,真答案一定
           會被某張撞贏(站主截了一整頁 MEIKO,站上標成真冬／愛莉／寧寧／穗波)。

           所以一定要縮。但不能用模型讀到的角色來縮 —— 它讀錯得最兇的正是
           MEIKO 這種,縮下去正解就永遠選不到;也不能用選到的章節來縮 ——
           卡庫截圖裡本來就有別團的卡(MEIKO 50 張只有 9 張進得了 VBS 那章的池)。

           可靠的依據只有一個:使用者自己在遊戲裡設的篩選。那是他知道、
           模型不知道的事,而且他本來就要設(頁面上一直在建議他設)。 */
        /* 比對範圍就是使用者指定的那一個,不做任何退路。
           這是站主的決定:上面第一步就寫著「在遊戲裡篩成什麼、這裡選一樣的」,
           沒有人會篩了 MEIKO 卻傳別的東西。代價要知道 —— 傳進來的卡若不在
           範圍內,會被硬湊到範圍裡最近的一張,而且看起來很有把握。 */
        const fSel = this.wlsFilterOf(this.wlSupCalc());
        const poolCards = cards.filter(c => this.wlsInPool(c, fSel, unOf));
        const byId = {}; cards.forEach(c => { byId[c[0]] = c; });
        const POOL = [];
        poolCards.forEach(c => (SIGS[c[0]] || []).forEach(sg => POOL.push([c[0], sg])));

        /* 把模型給的一堆框「拉回格線上」。
           遊戲的卡片一覽是規則格線:欄距、列距、格子大小都是固定的。
           但要模型逐格給座標,四五十格裡總有幾格會偏 —— 而偏 5% 指紋就全毀
           (實測距離從 29 掉到 128,等同亂數)。
           既然知道它是格線,就不該逐格採信:把所有框的中心分群成列與欄,
           取欄距、列距與格子大小的中位數,再用「第幾列第幾欄」重算每一格。
           少數幾個歪掉的框會被中位數吃掉,不會拖累其他格。 */
        const fitGrid = (boxes) => {
          if (boxes.length < 4) return null;
          const med = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
          const W = med(boxes.map(b => b.w)), H = med(boxes.map(b => b.h));
          if (!(W > 0 && H > 0)) return null;
          /* 分群:照座標排序,間隔超過半格就切一群。半格是安全的門檻 ——
             同一列的格子中心差距遠小於半格,不同列則至少差一整列。 */
          const group = (vals, tol) => {
            const idx = vals.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
            const gid = new Array(vals.length); const centers = [];
            let g = 0, acc = [idx[0][0]];
            gid[idx[0][1]] = 0;
            for (let k = 1; k < idx.length; k++) {
              if (idx[k][0] - idx[k - 1][0] > tol) { centers.push(med(acc)); g++; acc = []; }
              acc.push(idx[k][0]); gid[idx[k][1]] = g;
            }
            centers.push(med(acc));
            return { gid, centers };
          };
          const R = group(boxes.map(b => b.y + b.h / 2), H * 0.5);
          const C = group(boxes.map(b => b.x + b.w / 2), W * 0.5);
          // 只有一列或一欄時算不出間距,那就退回用格子大小本身
          const pitch = (cs, fallback) => {
            if (cs.length < 2) return fallback;
            const d = []; for (let i = 1; i < cs.length; i++) d.push(cs[i] - cs[i - 1]);
            return med(d) || fallback;
          };
          const PX = pitch(C.centers, W), PY = pitch(R.centers, H);
          // 原點取「各欄中心減掉 欄序×欄距」的中位數,單一偏掉的欄影響不到它
          const X0 = med(C.centers.map((c, i) => c - i * PX));
          const Y0 = med(R.centers.map((c, i) => c - i * PY));
          return { W, H, PX, PY, X0, Y0, gr: R.gid, gc: C.gid,
                   rows: R.centers.length, cols: C.centers.length };
        };
        const rawBoxes = got.map(x => {
          const b = x.box || {};
          return { x: Math.max(0, Math.min(1, +b.x || 0)) * img.width,
                   y: Math.max(0, Math.min(1, +b.y || 0)) * img.height,
                   w: Math.max(4, (+b.w || 0) * img.width),
                   h: Math.max(4, (+b.h || 0) * img.height) };
        });
        const GRID = fitGrid(rawBoxes);

        // 比對從 68% 走到 98%，逐格回報
        this.setState({ wlsProg: 68, wlsProgBase: 68, wlsProgSpan: 0, wlsProgLabel: pre + '比對卡面…' });
        let named = 0, unsure = 0, noMatch = 0, charFix = 0;
        const dists = [];
        const out = []; for (let i = 0; i < got.length; i++) { const x = got[i];
          const cid = idOf[String(x.character || '').trim()];
          const rar = [1, 2, 3, 4, 9].indexOf(+x.rarity) >= 0 ? +x.rarity : 0;
          /* 屬性以前是用來篩候選的三個約束之一,現在候選池由章節決定、
             身分由指紋決定,它已經沒有用途 —— 就不再叫模型讀,少一個欄位
             等於 46 格都少吐一截輸出。認出卡號後屬性直接從卡片本身拿。 */
          const ai = -1;
          const rec = {
            character: x.character, characterId: cid == null ? null : cid, rarity: rar, attr: ai,
            master_rank: Math.min(5, Math.max(0, Math.round(+x.master_rank || 0))),
            skill_level: Math.min(4, Math.max(1, Math.round(+x.skill_level || 1))),
            cardId: null, cardName: '', sure: false,
          };
          /* 座標用「拉回格線」之後的,不用模型原本給的那一格。
             格線算不出來(格子太少)時才退回原始框。 */
          const rb = rawBoxes[i];
          const bx = GRID ? (GRID.X0 + GRID.gc[i] * GRID.PX - GRID.W / 2) : rb.x;
          const by = GRID ? (GRID.Y0 + GRID.gr[i] * GRID.PY - GRID.H / 2) : rb.y;
          const bw = GRID ? GRID.W : rb.w;
          const bh = GRID ? GRID.H : rb.h;
          /* 整格拿去比,不要裁。
             這點反直覺,但量過:官方縮圖本身就是「整個方形卡面」,遊戲的外框與
             SLv 條是疊在同一張圖上的。裁掉外框等於把真訊號一起裁掉 ——
             實測同一張已知正確的卡,裁過的距離 90+(淹沒在雜訊裡),不裁是 67;
             整排 20 格用不裁的參數重測是 20/20 全中,裁過的只有 3~4 格。

             但模型給的框只是「大概」。一張截圖塞四五十格時,它抓的邊界會整體
             偏掉幾個百分點 —— 偏一點指紋就全毀:兩張候選都對不上,距離雙雙
             落在 128 附近(256 bits 的亂數期望值),於是誰高誰低變成擲骰子,
             差距隨機地小於門檻,就被標成「不確定」。實際遇到過一批 45 張裡
             有 27 張是這樣來的。
             所以在框附近做一次小範圍對位:平移 ±6%、縮放 ±8% 各試幾檔,
             取距離最小的那個當答案。純瀏覽器端運算,不多花一次 AI 額度。 */
          const JO = [-0.06, -0.03, 0, 0.03, 0.06], JS = [0.92, 1, 1.08];
          const cx0 = bx + bw / 2, cy0 = by + bh / 2;
          /* 試位的指紋只算一次,兩段比對共用 —— 重算 75 次縮圖是白費力氣 */
          const QS = [];
          for (const sc of JS) {
            const w = bw * sc, h = bh * sc;
            for (const ox of JO) for (const oy of JO) {
              QS.push(this.sigOf(img, cx0 - w / 2 + ox * bw, cy0 - h / 2 + oy * bh, w, h));
            }
          }
          const scan = (pool) => {
            const m = new Map();   // 卡片id → 這張卡在所有試位裡的最短距離
            for (const q of QS) {
              for (let k = 0; k < pool.length; k++) {
                const pv = m.get(pool[k][0]);
                /* 已經有紀錄的話就給上限提早結束:上千枚指紋 × 75 個試位,
                   絕大多數比到一半就已經比現有的差了,算完整條是浪費。
                   回傳值只用來跟 pv 比大小,超過上限時回什麼都不影響結果。 */
                const d = pv == null ? this._ham(q, pool[k][1])
                                     : this._hamLt(q, pool[k][1], pv);
                if (pv == null || d < pv) m.set(pool[k][0], d);
              }
            }
            return m;
          };
          const dmin = scan(POOL);
          /* 第二名要取「另一張卡」的最短距離。★3/★4 每張卡存了特訓前後兩枚
             指紋,拿同一張卡的另一枚當第二名是沒有意義的比較。
             (實測同卡兩枚指紋的距離中位數 123、最小 87,本來就互不相像。) */
          /* 不拿模型讀到的角色做任何加權。試過,是反效果 ——
             它讀錯得最兇的正是 MEIKO 這種(短褐髮,跟望月穗波很像),
             而那也正是最需要救的情況;給它加權等於往錯的方向推。 */
          let best = null, second = null;
          dmin.forEach((d, id) => {
            if (!best || d < best.d) { second = best; best = { d, id, sc: d }; }
            else if (!second || d < second.d) second = { d, id, sc: d };
          });
          const row = best ? byId[best.id] : null;
          if (row) {
            rec.dist = best.d;
            dists.push(best.d);
            /* 兩個條件都要成立才算有把握:
               ① 跟第二名拉得開 —— 咬太近就是分不出來。
               ② 距離本身夠小 —— 兩張都對不上時差距也可能碰巧很大,
                  那不是「有把握」,是兩個都錯。256 bits 的亂數期望 128、
                  標準差 8；換算到 768 bits 之後，288 以上一律當成沒對上。 */
            /* 門檻跟著 bit 數走：256 bits 時是「差距 ≥8、距離 ≤96」，
               指紋放大到 768 bits（三通道）之後同比例變成 24 與 288。
               實測 rgb16＋遮罩的距離中位數 126、差距中位數 98，離門檻很寬。 */
            const gap = second ? (second.sc - best.sc) : 999;
            const absOk = best.d <= 288;
            const charSame = cid == null || row[1] === cid;
            rec.cardId = row[0]; rec.cardName = row[7];
            /* 模型讀到的角色跟比對結果不一樣時,要更大的餘裕才敢推翻它 ——
               整庫最近的兩張不同卡差 74、對得上的落在 29~67,兩者之間只隔幾個 bit,
               差距 8 夠在同一個角色的幾張卡之間分勝負,不夠拿來改寫角色。 */
            rec.sure = absOk && gap >= (charSame ? 24 : 48);
            /* 選定了一張卡,那張卡的角色與稀有度就是事實,一律以它為準 ——
               即使把握不足也一樣。原本只在「有把握」時才覆寫,結果畫面上
               出現自相矛盾的東西:卡名與卡面是 MEIKO 的,角色卻寫望月穗波
               (模型讀的)。兩個訊息打架的時候，該顯示的是證據強的那個，
               至於把握不足,是用「待確認」標出來,不是靠顯示錯的角色來表達。 */
            if (!charSame) { rec.charFixed = true; charFix++; }
            rec.characterId = row[1];
            rec.character = nmOf[row[1]] || rec.character;
            rec.rarity = row[2];
            if (rec.sure) named++;
            else { unsure++; if (!absOk) noMatch++; }
          }
          out.push(rec);
          /* 每幾格讓出一次控制權，畫面才畫得出進度。全部同步跑完的話
             進度條會從 68% 直接跳到 98%，等於沒有進度條。 */
          if (i % 3 === 2 || i === got.length - 1) {
            this.setState({ wlsProg: 68 + 30 * (i + 1) / got.length,
              wlsProgLabel: pre + '比對卡面 ' + (i + 1) + ' / ' + got.length });
            await new Promise(r => setTimeout(r, 0));
          }
        }

        // 累加而不是覆蓋（去重規則見 wlsMerge）
        const prev = this.state.wlsScan || [];
        const { merged, dup } = this.wlsMerge(prev, out);
        const newly = merged.length - prev.length;
        const skipped = (pick.input.unreadable || 0);
        this.setState({ wlsScan: merged, wlsPool: 'scan', wlsShotMsg:
          '讀到 ' + out.length + ' 張'
          + (skipped ? '（略過看不清楚的 ' + skipped + ' 張）' : '')
          + '，其中 ' + named + ' 張認出是哪張卡'
          + (charFix ? '（其中 ' + charFix + ' 張的角色與 AI 讀到的不同，已改用卡面比對的結果）' : '')
          + (unsure ? '、' + unsure + ' 張標為不確定'
               + (noMatch ? '（其中 ' + noMatch + ' 張是卡面未能對上，多半是截圖中格子太小或被裁切）' : '（候選太接近）')
             : '')
          + '。'
          /* 把比對距離講出來。對得上的落在 50~67,亂數是 128 ——
             中位數一看就知道這批是「認錯了」還是「根本沒對上」,
             不必再靠猜。 */
          + '　比對範圍 ' + poolCards.length + ' 張卡'
          + (fSel === 'all' ? '（沒指定遊戲內的篩選，容易撞錯；指定之後會準很多）' : '')

          + (dists.length ? '（卡面比對距離中位數 '
               + dists.slice().sort((a, b) => a - b)[dists.length >> 1]
               + ' / 768，120 上下表示對得上，280 以上表示未對上）' : '')
          + (dup ? '與先前重複的 ' + dup + ' 張已合併，這次新增 ' + newly + ' 張，' : '')
          + '累計 ' + merged.length + ' 張，可以再上傳下一張截圖繼續累加。' });
      } catch (er) {
        this.setState({ wlsShotMsg: '辨識失敗：' + ((er && er.message) || '') });
      }
      clearInterval(this._wlsTick);
      this.setState({ wlsShotBusy: false, wlsProg: 100, wlsProgLabel: pre + '' });
    },
    /* ---------- 收集率：卡片圖鑑勾選 ----------
       API 的 /user/{id}/profile 只回隊伍與展示卡(共 14 張)，拿不到完整持有清單，
       所以跟參考站一樣採手動勾選，存在 localStorage。 */
    /* 日服卡片索引。台服 master 只有台服已實裝的 1,249 張,日服有 1,435 張 ——
       多出來的 186 張是台服還沒上的卡,卡面在素材庫裡早就存在了。
       兩份分開放、分開載:平常看台服的人不必為了那 91 KB 付流量。 */
    /* WL 支援隊伍(後排)的加成表。三張表都很小(合計約 13 KB),直接抓就好,
       不必為了這頁載入 486 KB 的完整引擎。
       規則(逐條對齊 js/core.js 的 _wlSupport,兩邊算出來必須一致):
         每張後排卡加成 ＝ 角色加成(本章主角 specific／其他 others,依稀有度)
                        ＋ 專精加成(依稀有度與 MR)
                        ＋ 技能等級加成(依稀有度與 SL)
                        ＋ 該章限定卡的固定加成
         入選資格 ＝ 角色原生團＝本章主角的團,或該卡的支援團＝本章團(VS 卡靠這條)
         張數 ＝ WL1(活動 id≤140) 12 張、WL2(≤180) 20 張、WL3 25 張 */
    /* WL 後排加成試算。刻意不呼叫 core.js 的 _wlSupport:那支寫死 MR5/SL4、
       章節只認 Date.now()、終章一律回 null,而這頁要讓使用者自己選章節與專精。
       規則逐條照抄,兩邊算出來必須一致 —— 站上不該有兩個答案。 */
    wlSupCalc() {
      const s = this.state, D = s.wlsData;
      const cards = s.rateCards || [], chars = s.rateChars || [];
      if (!D || !cards.length || !chars.length) return null;

      const uOf = {}, nOf = {};
      chars.forEach(c => { uOf[c[0]] = c[2]; nOf[c[0]] = c[1]; });

      // 依活動分組章節,挑「最近一期已開跑的」當預設
      const byEv = {};
      (D.wb || []).forEach(w => { (byEv[w.eventId] = byEv[w.eventId] || []).push(w); });
      const evIds = Object.keys(byEv).map(Number).sort((a, b) => a - b);
      if (!evIds.length) return null;
      const now = Date.now();
      const stOf = id => Math.min.apply(null, byEv[id].map(c => c.chapterStartAt));
      const enOf = id => Math.max.apply(null, byEv[id].map(c => c.chapterStartAt));

      /* World Link 分「屆」:一屆是連著開的好幾期,屆與屆之間隔了大半年
         (WL1 最後一期 2025-08、WL2 第一期 2026-04)。用間隔切而不是把期數寫死,
         WL3 開跑時就不必再改一次程式。後排收幾張也是跟著屆數走的。 */
      const SEASON_GAP = 120 * 86400000;
      const seasonOf = {}; let sn = 1;
      evIds.forEach((id, i) => {
        if (i > 0 && stOf(id) - enOf(evIds[i - 1]) > SEASON_GAP) sn++;
        seasonOf[id] = sn;
      });

      const started = evIds.filter(id => stOf(id) <= now);
      /* 預設帶最近一期已開跑的,但每一期都要點得到 —— 使用者常常是回頭算
         先前某一屆某一期的後排(那些卡與限定加成都還在,算得出來)。 */
      const evId = (s.wlsEv != null && byEv[s.wlsEv]) ? +s.wlsEv
        : (started.length ? started[started.length - 1] : evIds[evIds.length - 1]);
      const chs = byEv[evId].slice().sort((a, b) => a.chapterNo - b.chapterNo);

      // 預設帶「現在進行中」的章節,沒有就帶最後一章
      let def = chs.findIndex(c => now >= c.chapterStartAt && now <= c.aggregateAt);
      if (def < 0) def = now < chs[0].chapterStartAt ? 0 : chs.length - 1;
      const idx = Math.min(Math.max(0, +s.wlsCh || 0), chs.length - 1);
      const cur = chs[(s.wlsCh == null || s.wlsCh === '') ? def : idx] || chs[def];
      /* 終章沒有章節主角。支援隊規則與一般 WL2 章節相同，只差角色限制：
           ・入選不限團體；
           ・specific 檔（多的那 5%）與 WL1 限定卡 +20 都改成跟「主隊隊長的角色」走。
         所以終章把使用者選的隊長角色當成 special，下面的算式完全沿用。 */
      const finale = cur.gameCharacterId == null;
      const leader = finale ? ((+s.wlsLeader && nOf[+s.wlsLeader]) ? +s.wlsLeader : (chars[0] ? chars[0][0] : 1)) : null;
      const special = finale ? leader : cur.gameCharacterId;

      const RAR = { 1: 'rarity_1', 2: 'rarity_2', 3: 'rarity_3', 4: 'rarity_4', 9: 'rarity_birthday' };
      const supByRar = {}; (D.sup || []).forEach(r => { supByRar[r.cardRarityType] = r; });
      const pick = (arr, k, v) => (((arr || []).find(o => o[k] === v)) || {}).bonusRate || 0;
      const limMap = {};
      (D.lim || []).forEach(x => { if (x.eventId === evId && x.gameCharacterId === special) limMap[x.cardId] = x.bonusRate; });

      /* 當期活動的新卡不能放後排 —— 那四張是拿來組前排主隊的。
         排除的單位是「活動」而不是「章節」:同一屆 WL 的各章共用同一份排除名單。
         只排當期這一屆。先前幾屆的 World Link 卡照放，而且它們還帶著自己那屆的
         限定固定加成（+20%），往往是整個後排單張最高的一格 —— 把「團體活動限定」
         整類排掉是過度排除，會少算十幾個百分點。 */
      const banned = {};
      (D.evc || []).forEach(x => { if (+x.eventId === evId) banned[+x.cardId] = 1; });

      const mr = Math.min(5, Math.max(0, Math.round(+s.wlsMR))), sl = Math.min(4, Math.max(1, Math.round(+s.wlsSL)));
      const mode = s.wlsPool || 'all';
      const scan = mode === 'scan' ? (s.wlsScan || []) : null;
      const own = mode === 'own' ? this.ownSet() : null;
      const chUnit = finale ? null : (special != null ? uOf[special] : null);

      const list = [];
      /* 截圖辨識來的卡:有角色、稀有度、專精、技能等級,但沒有卡號 ——
         所以每張用它自己的 MR/SL 算(比全隊套同一個假設值準),
         但認不出限定卡的 +20%,也判斷不了 VS 卡的支援團。兩件事都要在畫面上講。 */
      /* 掃到的每一張卡都要看得到,連同「為什麼沒被算進去」。
         只列前 20 張的話,傳了第二張截圖卻沒有任何一格擠進前 20 時,
         畫面完全不動 —— 使用者只會看到「累計 N 張」而以為東西掉了。 */
      const scanAll = [];
      if (special != null && scan) {
        const idOf = {}; chars.forEach(c => { idOf[c[1]] = c[0]; });
        const byId = {}; cards.forEach(c => { byId[c[0]] = c; });
        scan.forEach((x, i) => {
          const cid = x.characterId != null ? x.characterId : idOf[String(x.character || '').trim()];
          const rr0 = [1, 2, 3, 4, 9].indexOf(+x.rarity) >= 0 ? +x.rarity : 0;
          const row0 = x.cardId != null ? byId[x.cardId] : null;
          const put = why => scanAll.push({
            key: 's' + i, name: x.cardName || '（沒認出是哪張卡）',
            chara: cid != null ? (nOf[cid] || '') : (x.character || '？'),
            rar: rr0, mr: Math.min(5, Math.max(0, Math.round(+x.master_rank || 0))),
            sl: Math.min(4, Math.max(1, Math.round(+x.skill_level || 1))),
            id: x.cardId != null ? x.cardId : null, unsure: x.cardId != null && !x.sure,
            img: row0 ? this.cardImg(row0[8], rr0) : '', why,
          });
          if (cid == null) { put('角色未辨識'); return; }
          /* 認出卡號的話,支援團也就知道了 —— VS 卡進不進得了後排要看這個。
             沒認出來就只能靠角色的原生團判斷。 */
          const row = row0;
          if (x.cardId != null && banned[x.cardId]) { put('當期新卡，不可放後排'); return; }
          const okUnit = finale || uOf[cid] === chUnit || (row && row[5] === chUnit);
          if (!okUnit) { put('非本章團體'); return; }
          const rr = rr0;
          const t = supByRar[RAR[rr]]; if (!t) { put('查不到這個稀有度的加成表'); return; }
          const m = Math.min(5, Math.max(0, Math.round(+x.master_rank || 0)));
          const k = Math.min(4, Math.max(1, Math.round(+x.skill_level || 1)));
          // 有卡號才吃得到本章限定卡的固定加成,這是認出實際卡片最實際的好處
          const ex = (x.cardId != null && limMap[x.cardId]) ? limMap[x.cardId] : 0;
          const b = pick(t.worldBloomSupportDeckCharacterBonuses, 'worldBloomSupportDeckCharacterType',
                         cid === special ? 'specific' : 'others')
            + pick(t.worldBloomSupportDeckMasterRankBonuses, 'masterRank', m)
            + pick(t.worldBloomSupportDeckSkillLevelBonuses, 'skillLevel', k) + ex;
          const bonus = Math.round(b * 10) / 10;
          list.push({ id: x.cardId != null ? x.cardId : -(i + 1),
            name: x.cardName || ('MR' + m + '／SLv.' + k),
            chara: nOf[cid] || '', rar: rr, mr: m, sl: k,
            isSpecial: cid === special, isLim: !!ex, unsure: x.cardId != null && !x.sure,
            bonus: bonus,
            img: row ? this.cardImg(row[8], rr) : '' });
          put(null);
          scanAll[scanAll.length - 1].bonus = bonus;
          scanAll[scanAll.length - 1].listKey = (x.cardId != null ? x.cardId : -(i + 1));
        });
      }
      if (special != null && !scan) {
        for (const c of cards) {
          if (own && !own.has(c[0])) continue;
          if (banned[c[0]]) continue;   // 當期的卡放前排，不進後排
          /* 入選資格:角色原生團＝本章主角的團,或這張卡的支援團＝本章團。
             後者是 VS 卡進得了後排的唯一途徑。 */
          if (!finale && uOf[c[1]] !== chUnit && c[5] !== chUnit) continue;
          const t = supByRar[RAR[c[2]]]; if (!t) continue;
          const b = pick(t.worldBloomSupportDeckCharacterBonuses, 'worldBloomSupportDeckCharacterType',
                         c[1] === special ? 'specific' : 'others')
            + pick(t.worldBloomSupportDeckMasterRankBonuses, 'masterRank', mr)
            + pick(t.worldBloomSupportDeckSkillLevelBonuses, 'skillLevel', sl)
            + (limMap[c[0]] || 0);
          list.push({ id: c[0], name: c[7], chara: nOf[c[1]] || '', rar: c[2], mr, sl,
            isSpecial: c[1] === special, isLim: !!limMap[c[0]],
            bonus: Math.round(b * 10) / 10, img: this.cardImg(c[8], c[2]) });
        }
      }
      list.sort((a, b) => b.bonus - a.bonus || a.id - b.id);
      /* 每張卡的「邊際價值」，只在截圖模式有意義（理論值全是 MR5/SL4）：
         ・mrGain：這張卡專精升一級，後排總分多幾 %（只查該稀有度的專精檔位差）。
         ・swapLoss：把這張卡拿掉、由第 N+1 名遞補，總分少幾 %。
         玩家真正的決策是「該練哪張」與「哪張可以割」，總分本身回答不了。 */
      const mrStep = (rar, m) => {
        const t = supByRar[RAR[rar]]; if (!t || m >= 5) return 0;
        const cur = pick(t.worldBloomSupportDeckMasterRankBonuses, 'masterRank', m);
        const nxt = pick(t.worldBloomSupportDeckMasterRankBonuses, 'masterRank', m + 1);
        return Math.round((nxt - cur) * 10) / 10;
      };
      // 張數依屆數:WL1 收 12 張、WL2 收 20 張、之後 25 張
      const season = seasonOf[evId] || 1;
      const n = season === 1 ? 12 : season === 2 ? 20 : 25;
      const use = list.slice(0, n);
      const total = Math.round(use.reduce((x, r) => x + r.bonus, 0) * 10) / 10;
      const sub = list[n] ? list[n].bonus : 0;   // 第 N+1 名：拿掉任一張時的遞補
      use.forEach(r => {
        r.mrGain = mode === 'scan' ? mrStep(r.rar, r.mr) : 0;
        r.swapLoss = Math.round((r.bonus - sub) * 10) / 10;
      });
      return {
        evId, chs, cur, special, chUnit, n, list, use, total, season, scanAll,
        banned: Object.keys(banned).length,
        evs: evIds.slice().reverse().map(id => {
          const main = byEv[id].map(c => c.gameCharacterId).find(x => x != null);
          return { id, season: seasonOf[id], unit: main != null ? uOf[main] : null,
                   started: stOf(id) <= now };
        }),
        pool: list.length, short: Math.max(0, n - use.length),
        finale, leader, fin: finale ? this.wlsFinaleMain(D, evId, total, n, season) : null,
        // 還沒結束的終章那一期（給「改算終章」捷徑用；預設帶的是最近一期已開跑的，終章開跑前要自己切過去）
        finaleUp: evIds.find(id => byEv[id].every(c => c.gameCharacterId == null)
          && Math.max.apply(null, byEv[id].map(c => c.aggregateAt)) > now) || null,
        chIndex: (s.wlsCh == null || s.wlsCh === '') ? def : idx,
        mr, sl, mode, scanN: scan ? scan.length : 0,
      };
    },
    wlsFinaleMain(D, evId, supTotal, supN, season) {
      const s = this.state;
      const RAR = { 1: 'rarity_1', 2: 'rarity_2', 3: 'rarity_3', 4: 'rarity_4', 9: 'rarity_birthday' };
      const FB = { rarity_1: [0, .1, .2, .3, .4, .5], rarity_2: [0, .2, .4, .6, .8, 1], rarity_3: [0, 1, 2, 3, 4, 5],
                   rarity_4: [10, 12.5, 15, 17.5, 20, 25], rarity_birthday: [5, 7, 9, 11, 13, 15] };
      const tbl = {};
      (D.rar || []).forEach(x => { (tbl[x.cardRarityType] = tbl[x.cardRarityType] || [])[x.masterRank] = +x.bonusRate || 0; });
      const rarB = (rar, mr) => { const t = (tbl[RAR[rar]] && tbl[RAR[rar]].length) ? tbl[RAR[rar]] : (FB[RAR[rar]] || []); return t[mr] != null ? t[mr] : 0; };
      const attrT = { 1: 0, 2: 0, 3: 75, 4: 100, 5: 125 };
      (D.attr || []).forEach(x => { attrT[x.attributeCount] = +x.bonusRate || 0; });
      const ec = (D.evc || []).find(x => +x.eventId === evId) || {};
      const ofEv = arr => (Array.isArray(arr) ? arr : []).find(x => +x.eventId === evId) || null;
      const cnl = ofEv(D.cnl), skl = ofEv(D.skl), dll = ofEv(D.dll);
      // 限定卡張數：master 有這一期的 eventCardBonusLimits 才有上限（WL2 終章 4 張），沒有＝五張都算（WL3 終章）
      const LIM = +ec.bonusRate || 25, LEAD = +ec.leaderBonusRate || 20, LIM_MAX = (cnl && +cnl.memberCountLimit) || 5, CHAR = 5;
      const LIM_NAME = 'WL' + (season || '') + ' 限定卡';
      // 混團加成（WL3 終章起）：隊內幾個團體；這一期 master 沒有就是 0
      const SHU = {};
      (D.shu || []).forEach(x => { if (+x.eventId === evId) SHU[+x.unitCount] = +x.bonusRate || 0; });
      const hasShu = Object.keys(SHU).length > 0, SHU_MAX = hasShu ? Math.max.apply(null, Object.values(SHU)) : 0;
      // 技能上限：scoreUpRateLimit 兩期寫法不同——大於 200 是含本體 100% 的倍率（日服第 180 期 240＝+140%），
      // 200 以下就是技能效果本身（日服第 218 期 140＝+140%，官方「一部スコアUPスキル 効果上限が140%まで」）。
      // 玩偶上限：bonusRateLimit 20＝2.0%。沒有資料＝不設限
      const skillCap = this.skillCapOf(skl);
      const dollPct = dll && dll.bonusRateLimit != null ? +dll.bonusRateLimit / 10 : null;
      const hon = (D.hon || []).find(x => +x.eventId === evId);
      const TITLE = hon ? (+hon.bonusRate || 50) : 50;
      let limUsed = 0;
      const slots = this.wlsFmSlots().map((x, i) => {
        const rar = x.lim ? 4 : x.rar;                       // WL 限定卡都是 ★4
        const counted = x.lim && limUsed < LIM_MAX;
        if (counted) limUsed++;
        const limB = counted ? LIM : 0, rb = rarB(rar, x.mr);
        return { i, lim: x.lim, rar, mr: x.mr, charB: CHAR, limB, rarB: rb, capped: !!(x.lim && !counted), sum: CHAR + limB + rb };
      });
      const attrN = Math.min(5, Math.max(1, Math.round(+s.wlsFattr || 5)));
      const charSum = slots.length * CHAR, limSum = slots.reduce((a, x) => a + x.limB, 0), rarSum = slots.reduce((a, x) => a + x.rarB, 0);
      const attrB = attrT[attrN] || 0;
      const unitN = Math.min(5, Math.max(1, Math.round(+s.wlsFunit || 5))), unitB = hasShu ? (SHU[unitN] || 0) : 0;
      const leaderB = slots[0].lim ? LEAD : 0, titleB = s.wlsFtitle !== false ? TITLE : 0;
      const deck = charSum + limSum + rarSum + attrB + unitB;  // 主隊本身
      const main = deck + leaderB + titleB;                    // 遊戲內「主隊」那一格看到的數字
      const r1 = v => Math.round(v * 10) / 10;
      const supT = (D.sup || []).find(r => r.cardRarityType === 'rarity_4') || {};
      const mx = (arr) => Math.max.apply(null, [0].concat((arr || []).map(o => +o.bonusRate || 0)));
      // 前幾屆 WL 限定卡對隊長角色的固定加成：WL2 終章只有 WL1 一張（+20），WL3 終章有 WL1、WL2 兩張（+40）；取加成最多的角色
      const limBy = {};
      (D.lim || []).forEach(x => { if (+x.eventId === evId && x.gameCharacterId != null) limBy[x.gameCharacterId] = (limBy[x.gameCharacterId] || 0) + (+x.bonusRate || 0); });
      const limTheory = Object.keys(limBy).length ? Math.max.apply(null, Object.values(limBy)) : 20;
      const supTheory = supN * (mx(supT.worldBloomSupportDeckCharacterBonuses) + mx(supT.worldBloomSupportDeckMasterRankBonuses) + mx(supT.worldBloomSupportDeckSkillLevelBonuses)) + limTheory;
      const deckTheory = 5 * CHAR + Math.min(5, LIM_MAX) * LIM + 5 * rarB(4, 5) + (attrT[5] || 125) + SHU_MAX;
      return { skillCap, dollPct, slots, attrN, attrT, charSum, limSum: r1(limSum), rarSum: r1(rarSum), attrB, leaderB, titleB, LIM, LEAD, TITLE, LIM_MAX, LIM_NAME,
        unitN, unitB, hasShu, SHU,
        deck: r1(deck), main: r1(main), sup: r1(supTotal), total: r1(main + supTotal),
        theory: { deck: r1(deckTheory), main: r1(deckTheory + LEAD + TITLE), sup: r1(supTheory), total: r1(deckTheory + LEAD + TITLE + supTheory) } };
    },
    /* 對一塊畫布區域算指紋。resize 用 canvas 的內建縮放,跟 Python 的 LANCZOS
       不完全相同 —— 但候選只有兩三張時,這點差異吃得下。 */
    sigOf(img, sx, sy, sw, sh) {
      /* 三個顏色通道各做一次 dHash，並把遊戲覆蓋層那兩塊塗成中性灰。
         兩件事都是量出來的：
         ・顏色 —— 灰階把卡面差異最大的資訊丟掉了。同樣 16x16 加上顏色，
           「第一名與第二名的差距」相對值從 0.086 提升到 0.128。
         ・遮罩 —— 左上的屬性圖示與下方的 SLv 條／專精菱形每一格都長一樣，
           會把所有卡的距離往中間壓。參考與查詢都塗，比較才公平。
         這幾個常數必須跟 tools/build-card-sigs.py 一字不差，順序也要一樣：
         先縮到 (N+1)xN、再套遮罩、再依 R、G、B 逐列取 bit。 */
      const N = 16, CHANS = 3;
      const MASK_ROW_FROM = Math.floor(N * 0.78);
      const MASK_TL_X = Math.floor((N + 1) * 0.24);
      const MASK_TL_Y = Math.floor(N * 0.24);
      const cv = document.createElement('canvas');
      cv.width = N + 1; cv.height = N;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
      cx.drawImage(img, sx, sy, sw, sh, 0, 0, N + 1, N);
      const d = cx.getImageData(0, 0, N + 1, N).data;
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N + 1; x++) {
          if (y >= MASK_ROW_FROM || (x < MASK_TL_X && y < MASK_TL_Y)) {
            const i = (y * (N + 1) + x) * 4;
            d[i] = 128; d[i + 1] = 128; d[i + 2] = 128;
          }
        }
      }
      /* N×N bits × 3 通道 = 768 bits = 96 bytes。長度算錯的話，
         JS 對 Uint8Array 越界寫入是靜默忽略的，比對會永遠對不上而且不報錯。 */
      const out = new Uint8Array((N * N * CHANS + 7) >> 3);
      let k = 0;
      for (let c = 0; c < CHANS; c++) {
        for (let y = 0; y < N; y++) {
          for (let x = 0; x < N; x++) {
            const a = (y * (N + 1) + x) * 4 + c, b = (y * (N + 1) + x + 1) * 4 + c;
            if (d[b] > d[a]) out[k >> 3] |= 1 << (k & 7);
            k++;
          }
        }
      }
      return out;
    },
    /* 合併兩批辨識結果並去重。截圖與「從卡庫導入」兩條路都會走這裡 ——
       卡庫一頁截不完,本來就要連傳好幾張,而捲動時前後兩張一定會重疊;
       同一張卡留兩筆的話它會在後排佔掉兩格,加成直接算多。
       卡庫裡每張卡只有一張,所以卡號就是天然的唯一鍵;認不出卡號的那幾張
       退而用「角色×稀有度×屬性×專精×技能」當鍵(那五項本來就決定加成)。 */
    wlsMerge(prev, out) {
      const seen = new Map();
      /* 同一張讀到兩次就留「看得比較清楚」的那次:先看有沒有被標成待確認,
         再比專精與技能 —— 邊緣被裁到的那格通常是少讀到菱形徽章,
         數字只會偏低不會偏高,所以取大的。 */
      const score = x => (x.sure ? 1000 : 0) + (+x.master_rank || 0) * 10 + (+x.skill_level || 0);
      let dup = 0;
      for (const r of (prev || []).concat(out || [])) {
        const k = r.cardId != null ? 'c' + r.cardId
          : 'x' + [r.characterId, r.rarity, r.attr, r.master_rank, r.skill_level].join('/');
        const old = seen.get(k);
        if (!old) { seen.set(k, r); continue; }
        dup++;
        if (score(r) > score(old)) seen.set(k, r);
      }
      return { merged: Array.from(seen.values()), dup };
    },
    /* 卡面指紋。284 KB,只在真的要辨識截圖時才載。
       必須跟 tools/build-card-sigs.py 的 dhash() 算出同一組 bit —— 16x15、
       左右相鄰比大小。只看梯度方向,所以截圖那層半透明白不影響。 */
    async loadCardSigs() {
      if (this._sigsP) return this._sigsP;
      this._sigsP = import(scData('card-sigs.js')).then(m => {
        const by = {};
        const flat = [];   // [卡片id, 指紋] 攤平一份，整庫掃描時直接跑這個
        (m.SIGS || []).forEach(([cid, tr, b64]) => {
          const bin = atob(b64);
          const u = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          (by[cid] = by[cid] || []).push(u);
          flat.push([cid, u]);
        });
        by._flat = flat;
        return by;
      }).catch(e => { this._sigsP = null; throw new Error('卡面指紋載入失敗'); });
      return this._sigsP;
    },
    wlsFmSlots() {
      const f = this.state.wlsFm;
      return this.WLS_FM_DEF.map((d, i) => {
        const x = (Array.isArray(f) && f[i]) || d;
        const rar = [1, 2, 3, 4, 9].indexOf(+x.rar) >= 0 ? +x.rar : 4;
        return { lim: x.lim ? 1 : 0, rar, mr: Math.min(5, Math.max(0, Math.round(+x.mr || 0))) };
      });
    },
    wlsFinSave(patch) {
      const s = Object.assign({}, this.state, patch || {});
      try { localStorage.setItem('sekai-wls-finale', JSON.stringify({ leader: +s.wlsLeader || 0, fm: s.wlsFm || null, attr: +s.wlsFattr || 5, unit: +s.wlsFunit || 5, title: s.wlsFtitle !== false })); } catch (e) {}
    },
    /* 漢明距離。原本每個 byte 逐位剝,整庫掃描時會跑 2,074 枚指紋 × 75 個試位 ×
       每一格,那樣太慢 —— 改成 256 格的查表,同樣的迴圈次數但每個 byte 只要一次查表。 */
    _popTable() {
      let P = this._pop;
      if (!P) {
        P = this._pop = new Uint8Array(256);
        for (let i = 0; i < 256; i++) { let v = i, c = 0; while (v) { c += v & 1; v >>= 1; } P[i] = c; }
      }
      return P;
    },
    wlsInPool(c, f, uo) {
      if (f === 'all') return true;
      if (f.charAt(0) === 'c') return c[1] === +f.slice(1);
      const u = this.UNIT_OF.indexOf(f);
      return u < 0 || uo[c[1]] === u || c[5] === u;
    },
    /* 同上，但超過 lim 就不算了。整庫掃描時多數比對只是要確認「比現有的差」，
       沒必要把 32 個 byte 都加完。回傳值只用來跟 lim 比大小。 */
    _hamLt(a, b, lim) {
      const P = this._popTable();
      let n = 0;
      for (let i = 0; i < a.length; i++) {
        n += P[a[i] ^ b[i]];
        if (n >= lim) return n;
      }
      return n;
    },
    /* WL 終章的主隊加成。規則（master 逐項對過：eventDeckBonuses 第 180 期 56 個角色條目全是 5%、
       eventCards 26 張 WL2 限定卡 bonusRate 25／leaderBonusRate 20、eventHonorBonuses 每角色 6 個稱號各 50）：
         ・角色加成：所有角色都是 5%，所以五張怎麼組都是 25%；
         ・WL 限定卡：每張另 +25%；最多計幾張看 eventCardBonusLimits——WL2 終章（第 180 期）有一筆 4 張，WL3 終章（第 218 期）沒有＝五張都算；
         ・稀有度×專精：照一般活動（★4 MR0→5 ＝ 10／12.5／15／17.5／20／25，單張最多 25%）；
         ・隊內異色：3／4／5 色 ＝ 75／100／125%；
         ・WL3 終章新增「混團加成」eventShuffleUnitBonuses：隊內 3／4／5 個團體 ＝ 10／30／50%（VS 卡算 VIRTUAL SINGER 一團）；
         ・隊長是 WL 限定卡 +20%；主稱號是「隊長角色」那一章的排名稱號 +50%（稱號角色要與隊長一致）。
       WL2 滿配 375＋20＋50＝445%，加支援隊 370% ＝ 815%；WL3 滿配 400＋50＋20＋50＝520%，加支援隊 465% ＝ 985%。隊長與稱號遊戲內會併在主隊那一格顯示。 */
    WLS_FM_DEF: [{ lim: 1, rar: 4, mr: 5 }, { lim: 1, rar: 4, mr: 5 }, { lim: 1, rar: 4, mr: 5 }, { lim: 1, rar: 4, mr: 5 }, { lim: 1, rar: 4, mr: 5 }],   // WL3 起五張限定卡都算；WL2 終章的第五張會標「只計 4 張」
    /* 截圖篩選:沒指定過就帶本章主角。兩個地方都要用同一份判斷,
       不然畫面上寫的範圍會跟實際比對的範圍不一樣。 */
    wlsFilterOf(W) {
      const f = this.state.wlsFilter;
      if (f) return f;
      return (W && W.special != null) ? ('c' + W.special) : 'all';
    },
    _ham(a, b) {
      const P = this._popTable();
      let n = 0;
      for (let i = 0; i < a.length; i++) n += P[a[i] ^ b[i]];
      return n;
    },
    pgWlsupVals(s, _L) {
      const { chip } = _L;
      return {
        ...(() => {
          const W = this.wlSupCalc();
          if (!W) {
            return { wlsReady: false, wlsHas: false, wlsN: '', wlsChChips: [], wlsPoolChips: [],
              wlsMR: s.wlsMR, wlsSL: s.wlsSL, wlsAssume: '', wlsChLabel: '', wlsTotal: '0',
              wlsIsScan: false, wlsIsTheory: true, wlsIsOwn: false, wlsEvOpen: false, wlsEvBtn: '',
              wlsShotMsg: '', wlsShotBtn: '上傳卡庫截圖', wlsHasScan: false, wlsBanned: 0,
              wlsImportBtn: '導入我的卡庫', wlsFromOwnBtn: '從卡庫導入',
              wlsFilterChips: [], wlsCharChips: [], wlsPoolNote: '', wlsHasCharChips: false,
              wlsHelpOpen: false, wlsHelpBtn: '說明', wlsBusy: false,
              wlsProgPct: 2, wlsProgLabel: '', wlsProgSide: '',
              wlsScanRows: [], wlsScanTitle: '',
              wlsEvChips: [],
              wlsFilterHint: '本章主角所屬的團',
              wlsSummary: '', wlsShort: false, wlsShortMsg: '', wlsRows: [], wlsFinale: false, wlsFinBtnOn: false,
              wlsTitle: '後排加成', wlsSeason: '', wlsErrHas: !!s.wlsErr, wlsHelpOn: false,
              wlsMsg: s.wlsErr ? '' : (s.wlsLoad || s.rateLoad ? '載入中…' : '資料載入中…'), wlsErrMsg: (s.wlsErr || '') + '（點此重試）' };
          }
          const nOf = {}; (s.rateChars || []).forEach(c => { nOf[c[0]] = c[1]; });
          const RN = { 4: '★4', 9: '生日', 3: '★3', 2: '★2', 1: '★1' };
          const useIds = new Set(W.use.map(c => c.id));
          return {
            wlsReady: true,
            wlsHas: W.use.length > 0,
            wlsN: W.n, wlsBanned: W.banned,
            wlsEvChips: W.evs.map(e => {
              const on = e.id === W.evId, st = chip(on, 'var(--accent)');
              const U = e.unit != null ? this.UNITS[this.UNIT_OF[e.unit]] : null;
              return Object.assign({ v: String(e.id),
                n: 'WL' + e.season + ' · 第 ' + e.id + ' 期 · ' + (U ? U.n : '終章')
                   + (e.started ? '' : '（未開始）'),
                op: e.started ? '1' : '.55' }, st, { fg: on ? '#fff' : 'var(--text)' });
            }),
            wlsMR: W.mr, wlsSL: W.sl,
            wlsChChips: W.chs.map((c, i) => {
              const on = i === W.chIndex, st = chip(on, 'var(--cta)');
              const nm = c.gameCharacterId != null ? (nOf[c.gameCharacterId] || ('#' + c.gameCharacterId)) : '終章';
              return Object.assign({ v: String(i), n: '第' + c.chapterNo + '章 ' + nm }, st,
                { fg: on ? '#fff' : 'var(--text)' });
            }),
            wlsPoolChips: [{ v: 'all', n: '全部卡（理論值）' }, { v: 'own', n: '我勾選的持有卡' },
              { v: 'scan', n: '截圖辨識的卡' + (W.scanN ? '（' + W.scanN + '）' : '') }]
              .map(x => { const on = x.v === W.mode, st = chip(on, 'var(--cta)');
                return Object.assign({}, x, st, { on, fg: on ? '#fff' : 'var(--text)' }); }),
            wlsIsScan: W.mode === 'scan',
            wlsIsTheory: W.mode === 'all', wlsIsOwn: W.mode === 'own',
            wlsEvOpen: !!s.wlsEvOpen,
            /* 換屆是偶爾才做一次的事，平常只要看得到「現在是哪一期」就夠了。
               十三顆膠囊常駐會蓋過真正常動的章節。 */
            wlsEvBtn: (s.wlsEvOpen ? '收起 · ' : '') + 'WL' + W.season + ' · 第 ' + W.evId + ' 期', wlsNow: 'WL' + W.season + ' · 第 ' + W.evId + ' 期',
            wlsFilterHint: (W.chUnit != null && this.UNITS[this.UNIT_OF[W.chUnit]])
              ? (this.UNITS[this.UNIT_OF[W.chUnit]].n + ' 這一團')
              : '本章主角所屬的團',
            wlsShotMsg: s.wlsShotMsg || '',
            wlsShotBtn: s.wlsShotBusy ? '辨識中…' : '上傳卡庫截圖',
            wlsHasScan: !!(s.wlsScan || []).length,
            wlsImportBtn: '導入我的卡庫（'
              + (s.wlsScan || []).filter(x => x.cardId != null).length + ' 張）',
            wlsFromOwnBtn: '從卡庫導入（' + this.ownSet().size + ' 張）',
            /* 讓使用者指定「遊戲裡設了什麼篩選」。這是唯一可靠的縮小依據 ——
               模型讀到的角色會錯(MEIKO 最常被讀成望月穗波),選到的章節又不代表
               截圖內容。指定之後比對範圍從 1,249 縮到五十幾張,邊界就夠了。 */
            ...(() => {
              /* 預設就帶本章主角 —— 會來這一頁的人多半是為了本章去截那一位的卡。
                 預設「不限」等於預設最不準的那一種。萬一傳的截圖跟篩選對不上也不會壞:
                 比對是兩段式的,篩選範圍裡找不到夠像的就自動退回整庫(見 onWlsShot)。 */
              const f = this.wlsFilterOf(W);
              const cs = s.rateCards || [];
              const uo = {}; (s.rateChars || []).forEach(c => { uo[c[0]] = c[2]; });
              const n = cs.filter(c => this.wlsInPool(c, f, uo)).length;
              /* 角色膠囊只列「選到的那一團」。26 顆全列出來會擠成一大片,
                 而選團本身就是有意義的一步,選完只剩四到六顆。 */
              const selUnit = f.charAt(0) === 'c'
                ? (uo[+f.slice(1)] != null ? this.UNIT_OF[uo[+f.slice(1)]] : null)
                : (f === 'all' ? null : f);
              const chars = (s.rateChars || []).filter(c => selUnit && this.UNIT_OF[c[2]] === selUnit);
              return {
                wlsPoolNote: n + ' 張卡' + (f === 'all' ? '（不限，建議指定）' : ''),
                wlsFilterChips: [{ v: 'all', n: '不限', c: null }].concat(
                  this.UNIT_OF.map(u => ({ v: u, n: (this.UNITS[u] || {}).n || u, c: (this.UNITS[u] || {}).c })))
                  .map(x => { const on = f === x.v || (selUnit === x.v && f !== 'all'), st = chip(on, x.c);
                    return Object.assign({}, x, st, { on, fg: on ? (x.c ? (this.UNITS[x.v] || {}).t || '#fff' : '#fff') : 'var(--text)' }); }),
                wlsHasCharChips: chars.length > 0,
                wlsCharChips: chars.map(c => {
                  const U = this.UNITS[this.UNIT_OF[c[2]]] || {};
                  const v = 'c' + c[0], on = f === v, st = chip(on, U.c || null);
                  return Object.assign({ v: v, n: c[1] }, st, { fg: on ? (U.t || '#fff') : 'var(--text)' });
                }),
                wlsHelpOpen: !!s.wlsHelp,
                wlsHelpBtn: s.wlsHelp ? '收起說明' : '說明',
                wlsBusy: !!s.wlsShotBusy,
                wlsProgPct: Math.max(2, Math.min(100, Math.round(s.wlsProg || 0))),
                wlsProgLabel: s.wlsProgLabel || '',
                wlsProgSide: s.wlsProgSide || '',
              };
            })(),
            /* 掃到的每一張都列出來。前 20 名那份是「這一章會用到誰」,
               這一份是「我到底掃到了什麼」—— 傳第二張截圖時要靠它看見新東西,
               也要靠它抓出讀錯的專精。用不到的那幾張直接寫明原因,不要讓它們無聲消失。 */
            wlsScanTitle: '辨識結果一覽（' + W.scanAll.length + ' 張）',
            wlsScanRows: W.scanAll.map(r => {
              const used = r.why == null && useIds.has(r.listKey);
              return {
                key: r.key, name: r.name, chara: r.chara, img: r.img,
                rar: RN[r.rar] || '？', ms: 'MR' + r.mr + '　SLv.' + r.sl,
                bonus: r.bonus == null ? '—' : ('＋' + r.bonus.toFixed(1) + '%'),
                tag: r.why ? r.why : (used ? '已列入後排' : '加成不足，未入選'),
                tagBg: r.why ? '#8c8c96' : (used ? 'var(--accent)' : 'rgba(0,0,0,.35)'),
                bd: r.unsure ? '#c98a2b' : (used ? 'var(--accent)' : 'var(--border)'),
                warn: r.unsure ? '待確認' : '',
              };
            }),
            wlsAssume: '（假設每張後排卡都是 MR' + W.mr + '／SLv.' + W.sl + '）',
            wlsChLabel: W.finale ? ('終章（隊長：' + (nOf[W.leader] || '') + '）')
              : ('第' + W.cur.chapterNo + '章 ' + (W.special != null ? (nOf[W.special] || '') : '')),
            wlsTotal: (Math.round(W.total * 10) / 10).toString(),   // 整數就不顯示 .0
            // 標題寫明是哪一屆的規則（上面橫幅在講 WL3，這裡的 20 張、限定卡是該屆的）
            wlsTitle: 'WL' + W.season + ' · ' + (W.finale ? ('終章（隊長：' + (nOf[W.leader] || '') + '）') : ('第 ' + W.cur.chapterNo + ' 章' + (W.special != null ? ' ' + (nOf[W.special] || '') : ''))) + '的後排加成',
            wlsSeason: String(W.season || ''), wlsErrHas: false, wlsErrMsg: '', wlsHelpOn: !!s.wlsHelp,
            wlsSummary: (W.finale ? '終章不限團體；與隊長同角色的卡多 5%，WL1 限定 +20% 也只認隊長那一位。' : '')
              + ('取加成最高的 ' + W.use.length + ' / ' + W.n + ' 張　候選池 ' + W.pool + ' 張'
                 + (W.mode === 'own' ? '（只算你勾選的持有卡）'
                    : W.mode === 'scan' ? '（截圖辨識的卡，每張用它自己的專精與技能等級）'
                    : '（全部卡，理論上限）')),
            wlsShort: W.short > 0,
            wlsShortMsg: '候選池只有 ' + W.pool + ' 張，離 ' + W.n + ' 張還差 ' + W.short
              + ' 張 —— 後排沒放滿，缺的那幾格等於 0%。'
              + (W.mode === 'own' ? '去收集率頁把持有的卡勾起來，或先看「全部卡」的理論值。'
                 : W.mode === 'scan' ? '再上傳幾張截圖就能累加。' : ''),
            wlsRows: W.use.map(c => ({
              id: c.id, name: c.name, chara: c.chara, bonus: c.bonus.toFixed(1),
              rar: RN[c.rar] || '', img: c.img,
              /* 專精與技能等級一定要露出來。截圖辨識最可能錯的就是這兩個數字
                 （尤其「沒有菱形徽章＝MR0」），而它們直接決定加成 ——
                 不顯示的話使用者連自己被算錯了都看不出來。 */
              ms: 'MR' + c.mr + '　SLv.' + c.sl,
              edge: (W.mode === 'scan'
                ? ((c.mrGain ? '升 1 專精 +' + c.mrGain.toFixed(1) + '%　' : '') + '換掉 −' + (c.swapLoss || 0).toFixed(1) + '%')
                : ''),
              bd: c.isSpecial ? 'var(--accent)' : 'var(--border)',
              tag: c.unsure ? '待確認' : (c.isLim ? (W.finale ? 'WL1 限定' : '本章限定') : (c.isSpecial ? (W.finale ? '與隊長同角' : '本章主角') : (W.finale ? '其他角色' : '同團'))),
              tagBg: c.unsure ? '#94600f' : (c.isLim ? '#c23a4f' : (c.isSpecial ? 'var(--cta)' : 'rgba(0,0,0,.62)')),   // 白字至少 4.5:1（深色模式的 --accent 是亮青色，白字只有 1.9）
              tagFg: '#fff',
            })),
            wlsMsg: s.wlsErr || '',
            wlsFinale: !!W.finale,
            wlsFinBtnOn: !!(W.finaleUp && W.finaleUp !== W.evId),
            wlsFinEv: String(W.finaleUp || ''),
            wlsFinBtn: W.finaleUp ? ('改算終章（第 ' + W.finaleUp + ' 期）') : '',
            ...(() => {
              const F = W.fin;
              if (!F) return {};
              const pc = v => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '') + '%';
              const RN2 = { 4: '★4', 9: '生日', 3: '★3', 2: '★2', 1: '★1' };
              return {
                wlsLeader: String(W.leader),
                wlsLeaderOpts: (s.rateChars || []).slice().sort((a, b) => a[0] - b[0]).map(c => ({
                  v: String(c[0]), n: ((this.UNITS[this.UNIT_OF[c[2]]] || {}).n || '') + '｜' + c[1] })),
                wlsRarOpts: [4, 9, 3, 2, 1].map(r => ({ v: String(r), n: RN2[r] })),
                wlsMrOpts: [0, 1, 2, 3, 4, 5].map(m => ({ v: String(m), n: 'MR' + m })),
                wlsFmRows: F.slots.map(x => ({
                  i: String(x.i), label: x.i === 0 ? '隊長' : ('成員 ' + (x.i + 1)),
                  limBtn: x.lim ? F.LIM_NAME : '一般卡',
                  limBg: x.lim ? 'var(--cta)' : 'var(--card-2)', limFg: x.lim ? '#fff' : 'var(--text-2)',
                  rar: String(x.rar), mr: String(x.mr), rarOp: x.lim ? '.5' : '1',
                  parts: '角色 ' + x.charB + (x.limB ? '＋限定 ' + x.limB : (x.capped ? '＋限定 0（只計 ' + F.LIM_MAX + ' 張）' : '')) + '＋' + (RN2[x.rar] || '') + ' MR' + x.mr + ' ' + pc(x.rarB).replace('%', ''),
                  sum: '+' + pc(x.sum),
                })),
                wlsFattrChips: [1, 2, 3, 4, 5].map(nn => { const on = nn === F.attrN, st = chip(on, 'var(--cta)');
                  return Object.assign({ v: String(nn), n: nn + ' 色 ＋' + (F.attrT[nn] || 0) + '%' }, st, { fg: on ? '#fff' : 'var(--text)' }); }),
                wlsFunitOn: F.hasShu,
                wlsFunitChips: F.hasShu ? [1, 2, 3, 4, 5].map(nn => { const on = nn === F.unitN, st = chip(on, 'var(--cta)');
                  return Object.assign({ v: String(nn), n: nn + ' 團 ＋' + (F.SHU[nn] || 0) + '%' }, st, { fg: on ? '#fff' : 'var(--text)' }); }) : [],
                wlsFtitleBtn: F.titleB ? ('已設定　＋' + F.TITLE + '%') : '未設定',
                wlsFtitleBg: F.titleB ? 'var(--cta)' : 'var(--card-2)', wlsFtitleFg: F.titleB ? '#fff' : 'var(--text-2)',
                wlsFinTotal: pc(F.total).replace('%', ''),
                wlsFinLine: '主隊 ' + pc(F.main) + '　＋　支援 ' + pc(F.sup),
                wlsFinTheory: '滿配上限 ' + pc(F.theory.total) + '（主隊 ' + pc(F.theory.main) + '＋支援 ' + pc(F.theory.sup) + '）　目前差 ' + pc(Math.max(0, F.theory.total - F.total)),
                wlsFinRows: [
                  { k: '角色加成', v: pc(F.charSum), n: '五位各 5%，怎麼組都一樣' },
                  { k: F.LIM_NAME, v: pc(F.limSum), n: '每張 ＋' + F.LIM + '%，' + (F.LIM_MAX >= 5 ? '五張都算' : '最多計 ' + F.LIM_MAX + ' 張') },
                  { k: '稀有度與專精', v: pc(F.rarSum), n: '單張最多 25%（★4 MR5）' },
                  { k: '隊內異色', v: pc(F.attrB), n: '3／4／5 色 ＝ 75／100／125%' },
                ].concat(F.hasShu ? [{ k: '混團加成', v: pc(F.unitB), n: '隊內 3／4／5 個團體 ＝ ' + [3, 4, 5].map(k => F.SHU[k] || 0).join('／') + '%（VS 卡算 VIRTUAL SINGER）' }] : []).concat([
                  { k: '隊長加成', v: pc(F.leaderB), n: F.leaderB ? '隊長是 ' + F.LIM_NAME : '隊長不是 ' + F.LIM_NAME + '，拿不到 ＋' + F.LEAD + '%' },
                  { k: '稱號加成', v: pc(F.titleB), n: '主稱號＝隊長角色那一章的排名稱號（台服 T500 以內），角色要與隊長一致' },
                  { k: '支援隊伍', v: pc(F.sup), n: '下方清單，隨隊長角色改變' },
                ]),
                wlsFinNotes: [
                  '遊戲內「主隊」那一格會把隊長與稱號加成併進去，滿配看到的是主隊 ' + pc(F.theory.main) + '＋支援 ' + pc(F.theory.sup) + '。',
                  (F.skillCap == null ? '技能上限：master 沒有這一期的資料，視為不設限。'
                    : F.skillCap >= 160 ? ('技能上限：台服 master 目前寫的是 ＋' + F.skillCap + '%，高過任何一張卡，等於不設限。日服當時是 ＋140%（滿配跑隊倍率最高 3.20、推隊 3.52，團分卡等同每位同團成員 8%）；開跑前 master 若改表，這裡與跑榜工作室會自動跟著套用。')
                    : ('終章期間單張卡的技能效果上限 ＋' + F.skillCap + '%（讀自 master）' + (F.skillCap === 140 ? '，滿配跑隊倍率最高 3.20、推隊最高 3.52；團分卡滿技同團五人一樣是 140%。' : '。') + '跑榜工作室的最佳化已套用。')),
                  (F.dollPct == null ? 'MySekai 玩偶的角色綜合力加成：master 沒有這一期的上限資料。'
                    : ('終章期間 MySekai 玩偶給的角色綜合力加成上限 ' + F.dollPct + '%（平常 10%，讀自 master）' + (F.dollPct === 2 ? '，滿配跑隊與一般推隊的綜合力不會超過 36.15 萬，挑戰隊也會受影響' : '') + '。跑榜工作室的最佳化已套用。')),
                  '終章排名報酬給哪個角色，看終章期間你用最多次的隊長是誰。',
                  '控分：主隊一定有 25% 角色加成，單場最低 125 pt；沒有世界通行證時，藍體可以單次控 20／50 pt（橘體只能 100／250）。',
                  '日服當時的配套：終章那四天 BASIC 月卡也有每日 99 次 AUTO，且 AUTO 周回之後常駐提速，99 次可能不到 3 小時就跑完，休息時間要重新估。',
                ],
              };
            })(),
          };
        })(),
        /* 兩支都要防連點:比對次數是有限的(每組碼 5 次、累計 40 次),
           而且每一次都是一輪外部抓取,連點等於替使用者把額度燒掉。 */
        /* 截圖辨識卡庫。為什麼這個用途值得用辨識:後排加成的公式不需要認出「是哪一張卡」,
           只要角色、稀有度、專精、技能等級 —— 前三樣都印在卡片上,角色是 26 選 1,
           比在 1,249 張裡認出特定一張容易得多。
           而且辨識出來的每張卡帶著自己的 MR/SL,比「全隊假設 MR5/SL4」更接近真實。
           代價:這會用掉一次你的 AI 額度,而且限定卡的 +20% 認不出來(那需要確切卡號)。 */
        /* 截圖辨識卡庫。兩段式,因為兩件事該由不同的東西做:

           ① 模型負責「看得懂畫面」—— 每一格的位置(正規化座標)、角色、稀有度、屬性、
              專精、技能等級。這些不依賴版面,換手機、換解析度都不受影響。
           ② 瀏覽器負責「認出是哪張卡」—— 依模型給的座標裁圖、算指紋、跟官方縮圖比。

           為什麼不讓模型直接說是哪張卡:實測它做不到。CLIP 在 1,249 張裡選 1,
           第一名與第二名的相似度只差 0.001~0.01,等於分不出來;要模型記住 1,249 張
           卡的長相更不可能。但反過來,模型給的三個約束(角色×稀有度×屬性)會把候選
           縮到中位數 2 張 —— 指紋只要在這兩張之間分勝負就好,那是它做得到的事。 */
        /* 一次可以選好幾張：排隊逐張跑，同一條進度條顯示第幾張。
           結果本來就會累加去重，所以逐張呼叫既有流程就好。 */
        onWlsShot: async e => {
          const files = Array.prototype.slice.call(e.currentTarget.files || []);
          e.currentTarget.value = '';
          /* wlsShotBusy 要到 wlsScanOne 裡才設,而且兩張之間會短暫放掉:
             等 aiOpStart 回來前、或兩張的空檔再選一次檔案,以前會同時跑兩批（多扣一次額度、進度條互搶）。
             整批用一個旗標擋住。 */
          if (!files.length || this.state.wlsShotBusy || this._wlsBatch) return;
          this._wlsBatch = true;
          try {
            // 一批截圖算一次操作:先開,再逐張跑;開不了(額度用完)就把後端的理由顯示出來
            try { this._wlsOp = await this.aiOpStart('scan'); }
            catch (err) { this.setState({ wlsShotMsg: (err && err.message) || '無法開始辨識' }); return; }
            for (let i = 0; i < files.length; i++) {
              await this.wlsScanOne(files[i], i + 1, files.length);
            }
          } finally { this._wlsBatch = false; }
        },
        onWlsFilter: e => this.setState({ wlsFilter: e.currentTarget.dataset.v }),
        onWlsRetry: () => { this.setState({ wlsErr: '' }, () => this.loadWLSup()); },
        onWlsHelp: () => this.setState(st => ({ wlsHelp: !st.wlsHelp })),
        onWlsEvOpen: () => this.setState(st => ({ wlsEvOpen: !st.wlsEvOpen })),
        onWlsClearShot: () => this.setState({ wlsScan: null, wlsShotMsg: '已清除辨識結果。' }),
        /* 把辨識到的卡寫進站上的「我的持有卡」(收集率頁那份,localStorage bitmap)。
           只加不減 —— 截圖只證明「這幾張你有」,證明不了「其他的你沒有」,
           拿它去覆蓋整份清單會把使用者先前手動勾的紀錄清掉。 */
        onWlsImportOwn: () => {
          const scan = this.state.wlsScan || [];
          const ids = Array.from(new Set(scan.map(x => x.cardId).filter(x => x != null)));
          if (!ids.length) { this.setState({ wlsShotMsg: '辨識結果中沒有已認出卡號的卡，無可導入的項目。' }); return; }
          if (!this._own) this.ownLoad();
          const own = this.ownSet();
          let add = 0;
          ids.forEach(id => { if (!own.has(id)) { own.add(id); add++; } });
          this.ownSave();
          /* 專精與技能等級一起存下來,「從卡庫導入」才有東西可以讀回去。
             只存這一次真的讀到的,不要替沒掃到的卡編一個預設值 ——
             那會讓之後分不出「掃過而且是 MR0」與「根本沒掃過」。 */
          const lv = this.lvAll();
          scan.forEach(x => {
            if (x.cardId == null) return;
            lv[x.cardId] = [Math.min(5, Math.max(0, Math.round(+x.master_rank || 0))),
                            Math.min(4, Math.max(1, Math.round(+x.skill_level || 1)))];
          });
          this.lvSave();
          const unsure = scan.filter(x => x.cardId != null && !x.sure).length;
          this.setState({ wlsShotMsg:
            '已導入我的卡庫：新增 ' + add + ' 張'
            + (ids.length - add ? '（另有 ' + (ids.length - add) + ' 張原本就勾過）' : '')
            + '，目前持有 ' + own.size + ' 張。'
            + '這 ' + ids.length + ' 張的專精與技能等級也一併存下，下次按「從卡庫導入」即可直接帶回，不必再耗用一次 AI 額度。'
            + (unsure ? '其中 ' + unsure + ' 張為「待確認」，請至收集率頁核對。' : '')
            + '（只會新增，不會取消原本已勾選的卡。）' });
        },
        onWlsEv: e => this.setState({ wlsEv: +e.currentTarget.dataset.v || null, wlsCh: '', wlsEvOpen: false }),
        /* 反向:把「我的持有卡」倒進辨識池。掃過一次、導進卡庫之後,
           之後每一期 WL 都可以直接叫回來算,不必為了同一份資料再截圖一次。
           沒存過等級的卡就退回上面那兩個假設值,並且把張數講出來 ——
           使用者要知道有多少張是真的讀過的、多少張是套來的。 */
        onWlsFromOwn: async () => {
          await this.loadCards();
          if (!this._own) this.ownLoad();
          const own = this.ownSet(), lv = this.lvAll();
          const cards = this.state.rateCards || [];
          if (!own.size) {
            this.setState({ wlsShotMsg: '「我的持有卡」目前是空的：請先上傳截圖辨識後按「導入我的卡庫」，或到收集率頁勾選。' });
            return;
          }
          const nOf = {}; (this.state.rateChars || []).forEach(c => { nOf[c[0]] = c[1]; });
          const mrD = Math.min(5, Math.max(0, Math.round(+this.state.wlsMR)));
          const slD = Math.min(4, Math.max(1, Math.round(+this.state.wlsSL)));
          let real = 0;
          const out = cards.filter(c => own.has(c[0])).map(c => {
            const e = lv[c[0]]; if (e) real++;
            return { character: nOf[c[1]] || '', characterId: c[1], rarity: c[2], attr: c[3],
              master_rank: e ? e[0] : mrD, skill_level: e ? e[1] : slD,
              cardId: c[0], cardName: c[7], sure: true };
          });
          const { merged, dup } = this.wlsMerge(this.state.wlsScan || [], out);
          this.setState({ wlsScan: merged, wlsPool: 'scan', wlsShotMsg:
            '從卡庫導入 ' + out.length + ' 張'
            + (dup ? '（與已有的辨識結果重複 ' + dup + ' 張，已合併）' : '')
            + '：其中 ' + real + ' 張帶有實際讀到的專精與技能等級，'
            + (out.length - real
                ? '另外 ' + (out.length - real) + ' 張沒有記錄，先套用上方的 MR' + mrD + '／SLv.' + slD + '。'
                : '全部都是實際讀到的。')
            + '目前池內共 ' + merged.length + ' 張。' });
        },
        onWlsCh: e => this.setState({ wlsCh: +e.currentTarget.dataset.v || 0 }),
        // 終章：隊長角色／異色數（data-k 指定欄位）、主隊五格（data-i 第幾格、data-f 哪一欄）、稱號開關
        onWlsFin: e => { const d = e.currentTarget.dataset, v = +(d.v != null ? d.v : e.target.value) || 0;
          const patch = { [d.k]: v }; this.setState(patch); this.wlsFinSave(patch); },
        onWlsFm: e => { const d = e.currentTarget.dataset, i = +d.i, slots = this.wlsFmSlots();
          if (!slots[i]) return;
          if (d.f === 'lim') slots[i].lim = slots[i].lim ? 0 : 1; else slots[i][d.f] = +e.target.value || 0;
          this.setState({ wlsFm: slots }); this.wlsFinSave({ wlsFm: slots }); },
        onWlsFtitle: () => { const patch = { wlsFtitle: this.state.wlsFtitle === false }; this.setState(patch); this.wlsFinSave(patch); },
        onWlsPool: e => this.setState({ wlsPool: e.currentTarget.dataset.v }),
      };
    },
  };
}
