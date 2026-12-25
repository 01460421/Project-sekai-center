/* ---------- 頁面模組：小遊戲「猜角色」「猜封面」「聽歌猜曲」（page=guesswho／guessjacket／guessmusic） ----------
   從 js/app.js 搬出來（做法見 app.js 的 PM／loadPm）：出題（qzPool／qzStart）、載題（qzLoadRound）、作答與計分（qzAnswer）、
   畫面整理（qzVals）與 templates/quiz.html 的處理函式。離開頁面時收尾的 qzQuit 在 go() 裡會叫到，所以留在 app.js。
   載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。
   猜封面的極小裁切、黑白、音符數模式，分段文字提示、跳過門檻與最低分，聽歌猜曲的 1／3／5／8 秒片段：
   玩法參考 SYSbuga（github.com/Sbotga/sysbuga）的猜歌指令，數值與程式是這裡自己寫的。 */
const SS_URL = '/js/songsearch.js?v=860456b68e';
const KIND_OF = { guesswho: 'who', guessjacket: 'jacket', guessmusic: 'music' };
/* 猜封面的出題方式：[名稱, 分數倍率, 裁切邊長（原圖像素，0＝照難度比例）, 強制濾鏡] */
const JMODE = { crop: ['一般裁切', 1, 0, ''], tiny: ['30px 極小', 1.6, 30, ''], tinygray: ['黑白＋30px', 2, 30, 'gray'], notes: ['音符數', 1.5, 0, ''] };
/* 聽歌猜曲：每段提示放的秒數；最後一段同時公布演唱版本 */
const CLIPS = [1, 3, 5, 8];
const MUSIC_START = { easy: 2, normal: 1, hard: 0, extreme: 0 };   // 各難度一開始就能聽幾秒（CLIPS 的第幾段）
const MUSIC_SKIP = [674, 675, 676, 388];   // 組曲（不是單一首歌）與 388（131 的另一筆，同一首歌、同一個音檔）不出題
const HINT_COST = 150, MIN_PTS = 250;
let SS = null, ssP = null;
const loadSS = () => ssP || (ssP = import(new URL(SS_URL, location.origin).href).then(m => { SS = m; return m.ready().then(() => m); }).catch(() => { ssP = null; return null; }));

export function pgQuizMembers() {
  return {
    qzKind(p) { return KIND_OF[p || this.state.page] || ''; },
    qzVals(s) {
      const kind = this.qzKind(s.page); if (!kind) return {};
      const q = s.qz && s.qz.kind === kind ? s.qz : null;
      const chip = (on, c) => ({ on: !!on, bg: on ? (c || 'var(--cta)') : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? (c || 'var(--cta)') : 'var(--border)' });
      const pool = this.qzPool(kind), jm = s.qzJMode || 'crop', isNotes = kind === 'jacket' && jm === 'notes';
      const busy = kind === 'who' ? (s.rateLoad && !(s.rateCards || []).length) : (s.songLoad && !(s.songs || []).length);
      const best = +((s.qzBest || {})[kind] || 0);
      const out = {
        qzIsWho: kind === 'who', qzIsJacket: kind === 'jacket', qzIsMusic: kind === 'music', qzSongKind: kind !== 'who',
        qzSetup: !q, qzPlay: !!q && q.phase === 'play', qzResult: !!q && q.phase === 'result',
        qzDiffChips: Object.keys(this.QZ_DIFF).map(k => Object.assign({ v: k, n: this.QZ_DIFF[k][0] }, chip(s.qzDiff === k))),
        qzShowDiff: kind !== 'jacket' || jm === 'crop',
        qzJModeChips: Object.keys(JMODE).map(k => Object.assign({ v: k, n: JMODE[k][0] + (JMODE[k][1] > 1 ? '（' + JMODE[k][1] + '×）' : '') }, chip(jm === k))),
        qzAnsChips: [['pick', '選項'], ['type', '打字作答']].map(t => Object.assign({ v: t[0], n: t[1] }, chip((s.qzAns || 'pick') === t[0]))),
        qzShowOpts: kind !== 'who' && (s.qzAns || 'pick') === 'pick',
        qzUnitChips: this.UNIT_OF.map(u => Object.assign({ v: u, n: this.UNITS[u].n, full: this.UNITS[u].full }, chip((s.qzUnits || []).includes(u), this.UNITS[u].c))),
        qzRarChips: this.RARITY.map(r => Object.assign({ v: r[0], n: r[1] }, chip((s.qzRar || []).includes(r[0])))),
        qzOptChips: [4, 6, 8, 10].map(n => Object.assign({ v: n, n: n + ' 選 1' }, chip((s.qzOpts || 6) === n))),
        qzTimeChips: [[0, '不限時'], [30, '30 秒'], [60, '60 秒'], [120, '120 秒']].map(t => Object.assign({ v: t[0], n: t[1] }, chip((s.qzTime || 0) === t[0]))),
        qzPoolText: busy ? '題庫載入中…' : ('題庫 ' + this.n(pool.length) + (kind === 'who' ? ' 張卡面' : ' 首歌')),
        qzBestText: best ? '最佳成績 ' + this.n(best) : '',
        qzDiffNote: this.qzDiffNote(kind),
        qzRule: (kind === 'who' ? '看一小塊卡面（★3、★4 有一半機率是特訓後）選出角色。' : kind === 'music' ? '聽一段歌選出曲名，可以加長片段或看文字提示。'
          : isNotes ? '看 MASTER 總音符數選出是哪一首。' : '看一小塊曲繪選出歌名。') + ((s.qzTime || 0) > 0 ? '每題可猜 3 次，越快分數越高。' : '每題可猜 3 次；不限時，速度不影響分數。'),
        qzHintRule: kind === 'who' ? '' : '每用一次提示（含加長片段）扣 ' + HINT_COST + ' 分；答對最少拿 ' + MIN_PTS + ' 分。',
        qzTypeRule: kind === 'who' ? '' : '打字作答可以用歌名、譯名、暱稱或羅馬拼音，打錯幾個字也認得；純數字先當歌名（例如「39」），要指定編號請打「#編號」。',
        qzCredit: kind === 'who' ? '' : '玩法參考 SYSbuga',
        qzStartText: '開始（' + this.QZ_ROUNDS + ' 題）',
      };
      if (!q) return out;
      const r = q.rounds[q.i] || {}, total = q.rounds.length;
      out.qzHead = '第 ' + Math.min(q.i + 1, total) + ' / ' + total + ' 題';
      out.qzScore = this.n(q.score); out.qzCombo = q.combo > 1 ? q.combo + ' 連對' : '';
      out.qzStrikes = [0, 1, 2].map(i => ({ bg: i < 3 - q.strikes ? '#e0576a' : 'var(--border)' }));
      out.qzLeftTries = 3 - q.strikes; out.qzLoadErr = !!q.loadErr; out.qzOptMin = s.mobile ? '150px' : '240px';
      out.qzHasTimer = s.qzTime > 0; out.qzLeft = Math.ceil(q.left || 0) + ' 秒';
      out.qzLeftPct = s.qzTime > 0 ? Math.max(0, Math.min(100, (q.left || 0) / s.qzTime * 100)) : 100;
      out.qzLeftColor = (q.left || 0) < 10 && s.qzTime > 0 ? 'var(--bad)' : 'var(--accent)';
      out.qzLoading = !!q.loading;
      out.qzLoadText = kind === 'music' ? '音訊載入中…' : '圖片載入中…';
      const c = q.crop, qm = q.jmode || 'crop';
      const filt = { none: '', gray: 'grayscale(1)', invert: 'invert(1)', hue: 'hue-rotate(180deg)' }[q.distort] || '';
      const flip = q.distort === 'flipH' ? 'scaleX(-1)' : q.distort === 'flipV' ? 'scaleY(-1)' : 'none';
      // 答完直接把題目圖換成完整圖（以前回饋卡裡又放一張大圖，畫面同時兩張、下一題按鈕被推更遠）
      out.qzCropStyle = q.img && q.fb ? ("background-image:url('" + q.img + "');background-size:contain;background-position:center") : c ? ("background-image:url('" + q.img + "');background-size:" + (c.w / c.side * 100).toFixed(2) + '% auto;background-position:'
        + (c.w > c.side ? (c.x / (c.w - c.side) * 100).toFixed(2) : 0) + '% ' + (c.h > c.side ? (c.y / (c.h - c.side) * 100).toFixed(2) : 0) + '%;filter:' + (filt || 'none') + ';transform:' + flip) : '';
      out.qzDistortNote = { gray: qm === 'tinygray' ? '黑白' : '灰階', invert: '反相', hue: '色相翻轉', flipH: '左右翻轉', flipV: '上下翻轉' }[q.distort] || '';
      out.qzHasDistort = !!out.qzDistortNote && !q.fb;
      // 音符數模式與聽歌猜曲：題目不是圖片，答完才露出曲繪
      out.qzNotesQ = qm === 'notes' && kind === 'jacket' && !q.fb && !q.loading;
      out.qzNotesNum = this.n(r.notes || 0);
      out.qzMusicQ = kind === 'music' && !q.fb && !q.loading && !q.loadErr;
      const st = q.stage || 0;
      out.qzClipText = CLIPS[st] + ' 秒';
      out.qzPlayText = q.playing ? '播放中…' : '播放 ' + CLIPS[st] + ' 秒';
      out.qzPlaying = !!q.playing;
      out.qzClipDots = CLIPS.map((x, i) => ({ n: x + 's', bg: i <= st ? 'var(--accent)' : 'var(--card)', fg: i <= st ? '#fff' : 'var(--text-3)', bd: i <= st ? 'var(--accent)' : 'var(--border)' }));
      out.qzCanLonger = kind === 'music' && !q.fb && st < this.qzMaxStage();
      out.qzLongerText = '加長到 ' + (CLIPS[st + 1] || CLIPS[CLIPS.length - 1]) + ' 秒（−' + HINT_COST + '）';
      out.qzVocal = kind === 'music' && (st >= CLIPS.length - 1 || q.fb) ? '演唱版本：' + (r.vocal || '') : '';
      // 文字提示（三段：等級 → 歌名字數 → 遮住大部分字的歌名）
      const hints = kind === 'who' ? [] : this.qzHints(r).slice(0, q.hint || 0);
      out.qzHintList = hints.map(t => ({ t }));
      out.qzHasHints = hints.length > 0;
      out.qzCanHint = kind !== 'who' && !q.fb && (q.hint || 0) < 3;
      const hn = (q.hint || 0) + 1;
      out.qzHintBtn = '文字提示 ' + hn + '/3（−' + HINT_COST + '）';
      // 這一題跳過：要過了回合時間的 1/4（不限時是 10 秒）才能按，免得一看不會就跳
      const thr = this.qzSkipAfter(), el = q.t0 ? (Date.now() - q.t0) / 1000 : 0;
      const sk = !q.fb && !q.loading && !q.loadErr; out.qzSkipTop = sk && kind !== 'who'; out.qzSkipEnd = sk && kind === 'who';
      out.qzSkipOff = !q.t0 || el < thr;
      out.qzSkipText = out.qzSkipOff && q.t0 ? '跳過這題（' + Math.ceil(thr - el) + ' 秒後）' : '跳過這題';
      out.qzTyped = kind !== 'who' && q.ans === 'type' && !q.fb;
      out.qzNote = q.note || ''; out.qzNote2 = q.note2 || '';
      out.qzFb = !!q.fb; out.qzFbOk = !!(q.fb && q.fb.ok);
      out.qzFbTitle = q.fb ? (q.fb.ok ? '答對了！ +' + this.n(q.fb.pts) : (q.fb.guess === '（超時）' ? '時間到' : q.fb.guess === '（跳過）' ? '跳過' : '答錯了')) : '';
      out.qzFbAnswer = r.name || ''; out.qzFbSub = r.title || '';
      out.qzFbImg = q.img || r.thumb || '';
      out.qzFbBg = q.fb ? (q.fb.ok ? 'color-mix(in oklab,#3ec49a 18%,var(--card))' : 'color-mix(in oklab,#e0576a 14%,var(--card))') : 'var(--card)';
      const wrong = new Set(q.wrong || []);
      /* 答完：全部停用，正解綠框打勾、最後選錯的紅框打叉，其餘變淡 */
      const look = id => {
        const fb = q.fb, hit = fb && (id === r.answer || (fb.ok && id === fb.id)), miss = fb && !hit && id === fb.id, off = !!fb || wrong.has(id);
        return { off, dis: hit || miss || !off ? '1' : '.3', mark: hit ? '✓' : miss ? '✕' : '', mc: hit ? 'var(--ok)' : 'var(--bad)', sh: hit ? 'inset 0 0 0 2px var(--ok)' : miss ? 'inset 0 0 0 2px var(--bad)' : 'var(--sh-xs)' };
      };
      if (kind === 'who') {
        const units = (s.qzUnits || []).length ? s.qzUnits : this.UNIT_OF;
        out.qzWhoUnits = units.map(u => ({ key: u, name: this.UNITS[u].n, ic: 'img/unit/' + u + '.webp', color: this.UNITS[u].c,
          chars: (s.rateChars || []).filter(x => this.UNIT_OF[x[2]] === u).map(x => Object.assign({ id: x[0], n: this.charShort(x[0]) || x[1], img: this.charaSd(x[0]), c: this.CHARA_COLOR[x[0]] || '#888' }, look(x[0]))) }));
      } else {
        out.qzOptions = q.ans === 'type' ? [] : (r.options || []).map(o => Object.assign({ id: o.id, n: o.n }, look(o.id)));
      }
      if (q.phase === 'result') {
        const okN = q.results.filter(x => x.ok).length;
        out.qzResScore = this.n(q.score); out.qzResOk = '答對 ' + okN + ' / ' + total; out.qzResBest = best ? '最佳成績 ' + this.n(best) : '';
        out.qzResRows = q.results.map(x => ({ round: x.round, name: x.name, title: x.title, thumb: x.thumb, guess: x.guess, pts: x.pts ? '+' + this.n(x.pts) : '0', sec: x.sec ? x.sec + ' 秒' : '', fg: x.ok ? '#3ec49a' : '#e0576a', mark: x.ok ? '○' : '✕' }));
      }
      return out;
    },
    /* 選到的難度差在哪（一行）：猜圖＝露出範圍、聽歌＝一開始聽幾秒，後面都是分數倍率 */
    qzDiffNote(kind) {
      const k = this.state.qzDiff, D = this.QZ_DIFF[k] || this.QZ_DIFF.normal, fm = (t, ...a) => t.replace(/\{(\d)\}/g, (_, i) => a[+i]);
      if (kind === 'music') return fm('先聽 {0} 秒、最多 {1} 秒，分數 ×{2}', CLIPS[this.qzStage0()], CLIPS[this.qzMaxStage()], D[2]);
      return fm(k === 'extreme' ? '露出短邊 {0}%，隨機變色或翻轉，分數 ×{1}' : '露出短邊 {0}%，分數 ×{1}', Math.round(D[1] * 100), D[2]);
    },
    /* 題號列（#qzTop）捲到頁首下方，題目圖、結果與選項才會一起在畫面內。不帶動畫，不吃作答時間 */
    qzSee(id) {
      requestAnimationFrame(() => { try {
        const top = document.getElementById(id), fb = document.getElementById('qzFb'); if (!top) return;
        const hh = this._topH(), y = top.getBoundingClientRect().top;
        const dk = document.querySelector('.dock'), bot = dk && dk.getClientRects().length ? dk.getBoundingClientRect().top : innerHeight;
        if (y < hh || y > bot - 120 || (fb && fb.getBoundingClientRect().bottom > bot)) window.scrollTo(0, Math.max(0, window.pageYOffset + y - hh - 10));
      } catch (e) {} });
    },
    /* 鍵盤操作：剛按的鈕被停用或移除時，焦點移到下一個要按的（下一題 → 第一個可選的選項 → 再玩一局）。改 state 之前呼叫 */
    qzKeep() {
      const box = document.getElementById('qzBox'), a = document.activeElement; if (!box || !a || !box.contains(a)) return;
      requestAnimationFrame(() => { try {
        const b = document.activeElement; if (b && b !== document.body && !b.disabled) return;
        const el = box.querySelector('#qzFb button') || (a.id === 'qzType' || !this.state.mobile ? box.querySelector('#qzType') : null) || box.querySelector('button[data-id]:not([disabled])') || box.querySelector('#qzRes + div button');
        if (el) el.focus({ preventScroll: true });
      } catch (e) {} });
    },
    /* 文字提示三段 */
    qzHints(r) {
      const t = Array.from(String(r.name || ''));
      const masked = t.map((ch, i) => /\s/.test(ch) ? ch : (i % 7 === 0 ? ch : '○')).join('');
      return [r.lvText || '等級不明', '歌名共 ' + t.filter(ch => !/\s/.test(ch)).length + ' 個字', '歌名：' + masked];
    },
    qzMaxStage() { return this.state.qzDiff === 'extreme' ? 1 : CLIPS.length - 1; },   // 極限：最多只能加長到 3 秒
    qzSkipAfter() { const t = this.state.qzTime || 0; return t > 0 ? t / 4 : 10; },
    qzStart(kind) {
      const s = this.state, pool = this.qzPool(kind), jm = s.qzJMode || 'crop', ans = kind === 'who' ? 'pick' : (s.qzAns || 'pick');
      const need = kind === 'who' ? this.QZ_ROUNDS : Math.max(this.QZ_ROUNDS, ans === 'pick' ? (s.qzOpts || 6) : 0);
      if (pool.length < need) { this._toast('符合條件的題庫不夠（' + pool.length + '），放寬篩選再試'); return; }
      if (ans === 'type') loadSS();   // 打字作答要用 js/songsearch.js 認歌名，先載
      const picked = this.qzShuffle(pool).slice(0, this.QZ_ROUNDS);
      const lvText = x => { const lv = x.lv || {}; return lv.master != null ? 'MASTER ' + lv.master : lv.append != null ? 'APPEND ' + lv.append : '等級不明'; };
      const rounds = picked.map(x => {
        if (kind === 'who') {
          const trained = x[10] === 1 || ((x[2] === 3 || x[2] === 4) && Math.random() < 0.5);   // 第 11 欄 1＝取得即特訓後：沒有特訓前卡面
          const base = this.ASSET + '/character/member/' + x[8] + '/card_' + (trained ? 'after_training' : 'normal');
          // 先試 webp（小很多），沒有再退回實測存在的 png
          return { id: x[0], answer: x[1], name: this.charName(x[1]), title: x[7], urls: [base + '.webp', base + '.png'], thumb: this.cardImg(x[8], x[2]) };
        }
        // 音符數模式：其他選項的音符數不能跟答案一樣，不然選了也不知道算不算對
        const nt = x.nt && x.nt.master;
        const others = this.qzShuffle(pool.filter(y => y.id !== x.id && (jm !== 'notes' || kind !== 'jacket' || (y.nt && y.nt.master) !== nt))).slice(0, Math.max(1, (s.qzOpts || 6) - 1));
        const jk = this.ASSET + '/music/jacket/' + x.jkt + '/' + x.jkt + '.webp';
        const r = { id: x.id, answer: x.id, name: x.title, title: x.composer || '', urls: [jk], thumb: jk, notes: nt || 0, lvText: lvText(x),
          options: this.qzShuffle(others.concat([x])).map(y => ({ id: y.id, n: y.title })) };
        if (kind === 'music') {
          // 有虛擬歌手 ver 與 SEKAI ver 的歌隨機挑一個版本播
          const v = [x.abnV && [x.abnV, '虛擬歌手 ver.'], x.abnS && [x.abnS, 'SEKAI ver.']].filter(Boolean), pk = v[Math.floor(Math.random() * v.length)] || [x.abn, ''];
          r.abn = pk[0]; r.vocal = pk[1] || '—';
        }
        return r;
      });
      this.qzQuit(false);
      this.setState({ qz: { kind, jmode: kind === 'jacket' ? jm : '', ans, phase: 'play', i: 0, rounds, strikes: 0, wrong: [], combo: 0, score: 0, results: [], fb: null, t0: 0, left: s.qzTime || 0, img: '', crop: null, distort: 'none', loading: true,
        hint: 0, stage: kind === 'music' ? this.qzStage0() : 0, note: '' } }, () => { this.qzSee('qzTop'); this.qzLoadRound(); });
    },
    qzStage0() { const v = MUSIC_START[this.state.qzDiff]; return v != null ? v : 1; },
    qzPool(kind) {
      const s = this.state, units = s.qzUnits || [];
      if (kind === 'who') {
        const rar = s.qzRar || [];
        return (s.rateCards || []).filter(r => r[8] && (!rar.length || rar.includes(r[2])) && (!units.length || units.includes(this.charUnit(r[1]))));
      }
      const unitOk = x => !units.length || (x.units || []).some(u => units.includes(u));
      if (kind === 'music') return (s.songs || []).filter(x => (x.abnV || x.abnS) && x.jkt && MUSIC_SKIP.indexOf(x.id) < 0 && unitOk(x));
      const notes = (s.qzJMode || 'crop') === 'notes';
      return (s.songs || []).filter(x => x.jkt && x.id !== 388 && unitOk(x) && (!notes || (x.nt && x.nt.master)));
    },
    charUnit(cid) { const c = (this.state.rateChars || []).find(x => x[0] === cid); return c ? this.UNIT_OF[c[2]] : ''; },
    QZ_ROUNDS: 10,
    /* 這一串載入還算不算數：換題、離開、重開一局或按了重試（tk 換了）之後，舊的那串不能再動狀態 */
    _qzLive(tk, r) { const cur = this.state.qz; return tk === this._qzTk && cur && cur.phase === 'play' && cur.rounds[cur.i] === r ? cur : null; },
    _qzReady(patch) {   // 題目載好：開始計時；不限時也要在跳過門檻到時重畫一次，按鈕才會亮
      const cur = this.state.qz; if (!cur) return;
      this.setState({ qz: Object.assign({}, cur, { loading: false, loadErr: false, fails: 0, t0: Date.now(), left: this.state.qzTime || 0 }, patch) }, () => this.qzTick());
      clearTimeout(this._qzS); this._qzS = setTimeout(() => { if (this.state.qz && this.state.qz.phase === 'play') this.setState({}); }, this.qzSkipAfter() * 1000 + 50);
    },
    qzLoadRound() {
      const q = this.state.qz; if (!q || q.phase !== 'play') return;
      const r = q.rounds[q.i]; if (!r) return;
      const tk = this._qzTk = (this._qzTk || 0) + 1;
      if (q.kind === 'music') { this.qzLoadAudio(r, tk); return; }
      if (q.jmode === 'notes') {   // 音符數模式：題目是數字，曲繪背景載入（答完才露出），不用等
        const pre = new Image(); pre.referrerPolicy = 'no-referrer'; pre.src = r.urls[0];
        this._qzReady({ img: r.urls[0], crop: null, distort: 'none' });
        return;
      }
      const mode = JMODE[q.jmode] || JMODE.crop;
      const frac = (this.QZ_DIFF[this.state.qzDiff] || this.QZ_DIFF.normal)[1];
      const tryUrl = k => {
        if (!this._qzLive(tk, r)) return;
        if (k >= r.urls.length) { this.qzSkip(); return; }   // 每種副檔名都沒有：這題跳過
        const im = new Image(); im.referrerPolicy = 'no-referrer';
        // 25 秒沒回應就當失敗換下一個：素材 CDN 卡住時以前一直停在載入中，等不到跳題也等不到重試鈕
        const to = setTimeout(() => { im.onload = im.onerror = null; im.src = ''; tryUrl(k + 1); }, 25000);
        im.onload = () => {
          clearTimeout(to);
          const cur = this._qzLive(tk, r); if (!cur) return;
          const w = im.naturalWidth || 1, h = im.naturalHeight || 1, side = mode[2] ? Math.min(mode[2], w, h) : Math.max(24, Math.round(Math.min(w, h) * frac));
          const x = Math.round(Math.random() * Math.max(0, w - side)), y = Math.round(Math.random() * Math.max(0, h - side));
          const distort = mode[3] || (mode[2] === 0 && this.state.qzDiff === 'extreme' ? this.qzShuffle(['none', 'gray', 'invert', 'hue', 'flipH', 'flipV'])[0] : 'none');
          this._qzReady({ img: r.urls[k], crop: { x, y, side, w, h }, distort });
          const nx = cur.rounds[cur.i + 1]; if (nx) { const pre = new Image(); pre.referrerPolicy = 'no-referrer'; pre.src = nx.urls[0]; }   // 預載下一題，換題不用等
        };
        im.onerror = () => { clearTimeout(to); tryUrl(k + 1); };
        im.src = r.urls[k];
      };
      tryUrl(0);
    },
    /* 聽歌猜曲：載音檔（跟播放器同一套候選來源），讀到長度後挑起點。
       起點離開頭至少 14 秒（音檔前面約有 9 秒空白，再加 5 秒）、離結尾至少 20 秒再多留最長片段的 8 秒 */
    qzLoadAudio(r, tk) {
      this.qzStopAudio();
      const cands = this._audioCands('https://storage.sekai.best/sekai-jp-assets/music/long/' + r.abn + '/' + r.abn + '.mp3');
      const tryUrl = () => {
        if (!this._qzLive(tk, r)) return;
        const url = cands.shift(); if (!url) { this.qzSkip(); return; }
        const a = new Audio(); a.__sbOwn = true; a.preload = 'auto';
        const to = setTimeout(() => { a.onloadedmetadata = a.onerror = null; try { a.removeAttribute('src'); a.load(); } catch (e) {} tryUrl(); }, 25000);
        a.onerror = () => { clearTimeout(to); if (this._qzAud === a) this._qzAud = null; tryUrl(); };
        a.onloadedmetadata = () => {
          clearTimeout(to);
          const cur = this._qzLive(tk, r); if (!cur) { try { a.pause(); } catch (e) {} return; }
          const d = isFinite(a.duration) ? a.duration : 0, lo = 14, hi = d - 20 - CLIPS[CLIPS.length - 1];
          const st = hi > lo ? lo + Math.random() * (hi - lo) : Math.max(0, Math.min(5, d - CLIPS[CLIPS.length - 1]));
          r.st = st;
          this._qzReady({ img: r.urls[0], crop: null, distort: 'none', playing: false });
          this.qzPlayClip(true);   // 試著自動播；瀏覽器擋自動播放就等使用者按「播放」
          const nx = cur.rounds[cur.i + 1]; if (nx) { const pre = new Image(); pre.referrerPolicy = 'no-referrer'; pre.src = nx.urls[0]; }
        };
        this._qzAud = a; a.src = url;
        try { a.load(); } catch (e) {}
      };
      tryUrl();
    },
    qzStopAudio() {
      clearTimeout(this._qzP);
      const a = this._qzAud; if (a) { try { a.pause(); } catch (e) {} }
    },
    qzPlayClip(auto) {
      const q = this.state.qz, a = this._qzAud; if (!q || q.kind !== 'music' || !a) return;
      const r = q.rounds[q.i]; if (!r || r.st == null) return;
      // 站上的播放器正在放歌就先暫停，不然兩首疊在一起
      try { if (this._audio && !this._audio.paused) this._audio.pause(); } catch (e) {}
      clearTimeout(this._qzP);
      const len = CLIPS[q.stage || 0];
      try { a.currentTime = r.st; } catch (e) {}
      const done = () => { clearTimeout(this._qzP); try { a.pause(); } catch (e) {} const cur = this.state.qz; if (cur && cur.playing) this.setState({ qz: Object.assign({}, cur, { playing: false }) }); };
      const p = a.play();
      const go = () => {
        const cur = this.state.qz; if (!cur || cur.rounds[cur.i] !== r) return;
        this.setState({ qz: Object.assign({}, cur, { playing: true }) });
        this._qzP = setTimeout(done, len * 1000 + 80);
      };
      if (p && p.then) p.then(go, () => { if (!auto) this._toast('瀏覽器擋住了播放，再按一次「播放」'); });
      else go();
    },
    qzLonger() {
      const q = this.state.qz; if (!q || q.fb || (q.stage || 0) >= this.qzMaxStage()) return;
      this.setState({ qz: Object.assign({}, q, { stage: (q.stage || 0) + 1, used: (q.used || 0) + 1 }) }, () => this.qzPlayClip());
    },
    qzHint() {
      const q = this.state.qz; if (!q || q.fb || (q.hint || 0) >= 3) return;
      this.setState({ qz: Object.assign({}, q, { hint: (q.hint || 0) + 1, used: (q.used || 0) + 1 }) });
    },
    qzTick() {
      clearInterval(this._qzT);
      if (!(this.state.qzTime > 0)) return;
      this._qzT = setInterval(() => {
        const q = this.state.qz; if (!q || q.phase !== 'play' || q.fb || q.loading) return;
        const left = Math.max(0, (this.state.qzTime || 0) - (Date.now() - q.t0) / 1000);
        if (left <= 0) { clearInterval(this._qzT); this.qzAnswer(null); return; }
        this.setState({ qz: Object.assign({}, q, { left }) });
      }, 250);
    },
    qzSkip() {
      const q = this.state.qz; if (!q) return;
      // 連續兩題素材都載不到（多半是素材 CDN 連不上）：停下來顯示錯誤與重試，不要一秒內把整局都跳完
      const fails = (q.fails || 0) + 1;
      if (fails >= 2) { this.setState({ qz: Object.assign({}, q, { loading: false, loadErr: true, fails }) }); return; }
      const r = q.rounds[q.i];
      const results = q.results.concat([{ round: q.i + 1, name: r.name, title: r.title, thumb: r.thumb, guess: q.kind === 'music' ? '（音訊無法載入，略過）' : '（圖片無法載入，略過）', ok: false, pts: 0, sec: 0 }]);
      this.setState({ qz: Object.assign({}, q, { results, fails }) }, () => this.qzNext());
    },
    /* 作答：id＝選的選項或打字認出來的歌；null＝超時；how＝'skip' 是自己按跳過 */
    qzAnswer(id, how, guessText) {
      const q = this.state.qz; if (!q || q.phase !== 'play' || q.fb || q.loading || q.loadErr) return;
      const r = q.rounds[q.i], sec = (Date.now() - q.t0) / 1000;
      if (id != null && (q.wrong || []).includes(id)) { if (guessText) this.setState({ qz: Object.assign({}, q, { note: '「' + guessText + '」已經猜過了' }) }); return; }   // 已經猜錯過的選項再點不再扣機會
      const song = id != null && q.kind !== 'who' ? (this.state.songs || []).find(x => x.id === id) : null;
      // 同一首歌的兩個編號（131／388）都算對；音符數模式只看音符數對不對
      const ok = id != null && (q.kind === 'who' ? id === r.answer
        : q.jmode === 'notes' ? !!song && !!song.nt && song.nt.master === r.notes
        : (SS ? SS.same(id, r.answer) : id === r.answer || (id === 388 && r.answer === 131) || (id === 131 && r.answer === 388)));
      const guessName = id == null ? (how === 'skip' ? '（跳過）' : '（超時）') : (q.kind === 'who' ? this.charName(id) : (song ? song.title : (((r.options || []).find(o => o.id === id) || {}).n || '')));
      this.qzKeep();
      if (!ok && id != null && q.strikes < 2) {   // 還有機會：記一次錯，把那個選項灰掉
        this.setState({ qz: Object.assign({}, q, { strikes: q.strikes + 1, wrong: (q.wrong || []).concat([id]), note: guessText ? '「' + guessText + '」→ 判定為「' + guessName + '」，不對' : '' }) });
        return;
      }
      clearInterval(this._qzT); clearTimeout(this._qzS);
      const mult = q.kind === 'jacket' && q.jmode && q.jmode !== 'crop' ? JMODE[q.jmode][1] : (this.QZ_DIFF[this.state.qzDiff] || this.QZ_DIFF.normal)[2];
      const tf = this.state.qzTime > 0 ? Math.max(0.5, 1 - 0.5 * sec / this.state.qzTime) : 1;
      const raw = 1000 * mult * tf * (1 - 0.3 * q.strikes) - HINT_COST * (q.used || 0);
      const pts = ok ? Math.max(q.kind === 'who' ? 0 : MIN_PTS, Math.round(raw)) : 0;
      const results = q.results.concat([{ round: q.i + 1, name: r.name, title: r.title, thumb: r.thumb, guess: guessName, ok, pts, sec: Math.round(sec * 10) / 10 }]);
      this.setState({ qz: Object.assign({}, q, { fb: { ok, pts, guess: guessName, id }, score: q.score + pts, combo: ok ? q.combo + 1 : 0, results, note: '' }) });
      // 聽歌猜曲：答完把最長那段放一次，聽聽看是哪一段
      if (q.kind === 'music') { const cur = this.state.qz; this.setState({ qz: Object.assign({}, cur, { stage: CLIPS.length - 1 }) }, () => this.qzPlayClip(true)); }
      this.qzSee('qzTop');   // 完整卡面與回饋卡一起出現在頁首下方
      clearTimeout(this._qzN);
      // 聽歌猜曲不自動跳題：下一題要靠使用者按，瀏覽器才肯直接播音
      if (q.kind !== 'music') this._qzN = setTimeout(() => this.qzNext(), this.state.mobile ? 5000 : 2600);
    },
    /* 打字作答：用 js/songsearch.js 認歌名（曲名、譯名、暱稱、羅馬拼音、打錯字都可以） */
    qzTypeAnswer(text) {
      const q = this.state.qz; if (!q || q.fb || q.loading) return;
      const t = String(text || '').trim(); if (!t) return;
      const run = m => {
        const cur = this.state.qz; if (!cur || cur.phase !== 'play' || cur.fb || cur.rounds[cur.i] !== q.rounds[q.i]) return;   // 限時模式每 0.25 秒換一次 qz 物件，所以比的是「還是同一題」
        if (!m) { this.setState({ qz: Object.assign({}, cur, { note: '搜尋功能載入失敗，請改用選項作答' }) }); return; }
        const res = m.resolve(t, this.state.songs || []);
        if (!res) { this.setState({ qz: Object.assign({}, cur, { note: '找不到「' + t + '」這首歌，換個寫法試試（不扣機會）' }) }); return; }
        const p = m.parse(t), clash = res.how === 'title' && p.num && (this.state.songs || []).some(x => x.id === p.num && x.id !== res.x.id);
        this.qzAnswer(res.x.id, '', t);
        // 純數字同時是歌名也是編號（例如「１」「88☆彡」）：說明這次是當歌名比的
        const c2 = this.state.qz;
        if (c2 && !c2.fb) this.setState({ qz: Object.assign({}, c2, { note2: clash ? '「' + t + '」先當歌名比對；要用編號請打「#' + p.num + '」' : '' }) });
        const inp = document.getElementById('qzType'); if (inp && this.state.qz && !this.state.qz.fb) { inp.value = ''; try { inp.focus(); } catch (e) {} }
      };
      if (SS) run(SS); else loadSS().then(run);
    },
    qzNext() {
      clearTimeout(this._qzN); clearTimeout(this._qzS); this.qzStopAudio();
      const q = this.state.qz; if (!q || q.phase !== 'play') return;
      this.qzKeep();
      const i = q.i + 1;
      if (i >= q.rounds.length) {
        const best = Math.max(q.score, +((this.state.qzBest || {})[q.kind] || 0));
        const qzBest = Object.assign({}, this.state.qzBest, { [q.kind]: best });
        try { localStorage.setItem('sekai-quiz-best-' + q.kind, String(best)); } catch (e) {}
        this.setState({ qz: Object.assign({}, q, { phase: 'result', fb: null }), qzBest }, () => this.qzSee('qzRes'));
        return;
      }
      this.setState({ qz: Object.assign({}, q, { i, strikes: 0, wrong: [], fb: null, img: '', crop: null, loading: true, t0: 0, hint: 0, used: 0, note: '', note2: '', playing: false, stage: q.kind === 'music' ? this.qzStage0() : 0 }) }, () => { this.qzSee('qzTop'); this.qzLoadRound(); });
    },
    pgQuizVals(s, _L) {
      return {
        ...this.qzVals(s),
        /* 猜角色／猜封面／聽歌猜曲 */
        onQzChip: e => { const d = e.currentTarget.dataset, k = d.k; let v = d.num ? +d.v : d.v;
          if (k === 'qzUnits' || k === 'qzRar') { const cur = this.state[k] || []; v = cur.includes(v) ? cur.filter(x => x !== v) : cur.concat([v]); }
          this.setState({ [k]: v }); },
        onQzStart: () => this.qzStart(this.qzKind()),
        onQzPick: e => this.qzAnswer(+e.currentTarget.dataset.id),
        onQzNext: () => this.qzNext(),
        onQzQuit: () => { this.qzStopAudio(); this.qzQuit(); },
        onQzGiveUp: () => { if (window.confirm('放棄這一局？目前的分數不會保留。')) { this.qzStopAudio(); this.qzQuit(); } },   // 放棄鈕很小又在分數旁，誤觸會丟掉整局
        onQzSkipRound: () => { const q = this.state.qz; if (!q || !q.t0 || (Date.now() - q.t0) / 1000 < this.qzSkipAfter()) return; this.qzAnswer(null, 'skip'); },
        onQzHint: () => this.qzHint(),
        onQzLonger: () => this.qzLonger(),
        onQzPlay: () => this.qzPlayClip(),
        onQzType: () => { const inp = document.getElementById('qzType'); this.qzTypeAnswer(inp ? inp.value : ''); },
        onQzTypeKey: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.qzTypeAnswer(e.currentTarget.value); } },   // 注音／日文輸入法選字時的 Enter 不算送出
        onQzRetry: () => { const q = this.state.qz; if (!q) return; this.setState({ qz: Object.assign({}, q, { loadErr: false, loading: true, fails: 1 }) }, () => this.qzLoadRound()); },
      };
    },
  };
}
