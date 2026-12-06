/* ---------- 頁面模組：小遊戲「猜角色」「猜封面」（page=guesswho／guessjacket） ----------
   從 js/app.js 搬出來（做法見 app.js 的 PM／loadPm）：出題（qzPool／qzStart）、畫面整理（qzVals）與 templates/quiz.html 的處理函式。
   離開頁面時收尾的 qzQuit 在 go() 裡會叫到，所以留在 app.js。載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。 */
export function pgQuizMembers() {
  return {
    qzVals(s) {
      const p = s.page; if (p !== 'guesswho' && p !== 'guessjacket') return {};
      const kind = p === 'guesswho' ? 'who' : 'jacket', q = s.qz && s.qz.kind === kind ? s.qz : null;
      const chip = (on, c) => ({ on: !!on, bg: on ? (c || 'var(--cta)') : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? (c || 'var(--cta)') : 'var(--border)' });
      const pool = this.qzPool(kind);
      const busy = kind === 'who' ? (s.rateLoad && !(s.rateCards || []).length) : (s.songLoad && !(s.songs || []).length);
      const best = +((s.qzBest || {})[kind] || 0);
      const out = {
        qzIsWho: kind === 'who', qzIsJacket: kind === 'jacket',
        qzSetup: !q, qzPlay: !!q && q.phase === 'play', qzResult: !!q && q.phase === 'result',
        qzDiffChips: Object.keys(this.QZ_DIFF).map(k => Object.assign({ v: k, n: this.QZ_DIFF[k][0] + '（' + this.QZ_DIFF[k][2] + '×）' }, chip(s.qzDiff === k))),
        qzUnitChips: this.UNIT_OF.map(u => Object.assign({ v: u, n: this.UNITS[u].n, full: this.UNITS[u].full }, chip((s.qzUnits || []).includes(u), this.UNITS[u].c))),
        qzRarChips: this.RARITY.map(r => Object.assign({ v: r[0], n: r[1] }, chip((s.qzRar || []).includes(r[0])))),
        qzOptChips: [4, 6, 8, 10].map(n => Object.assign({ v: n, n: n + ' 選 1' }, chip((s.qzOpts || 6) === n))),
        qzTimeChips: [[0, '不限時'], [30, '30 秒'], [60, '60 秒'], [120, '120 秒']].map(t => Object.assign({ v: t[0], n: t[1] }, chip((s.qzTime || 0) === t[0]))),
        qzPoolText: busy ? '題庫載入中…' : ('題庫 ' + this.n(pool.length) + (kind === 'who' ? ' 張卡面' : ' 首歌')),
        qzBestText: best ? '最佳成績 ' + this.n(best) : '',
        qzRule: kind === 'who' ? '每題出示一小塊卡面（★3／★4 有一半機率是特訓後），從角色裡選；三次猜錯或超時算失敗。'
                              : '每題出示一小塊曲繪，從選項裡挑出正確歌名；三次猜錯或超時算失敗。',
        qzTimeNote: (s.qzTime || 0) > 0 ? '' : '目前選「不限時」：不計時間係數，速度不影響分數。',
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
      const c = q.crop;
      const filt = { none: '', gray: 'grayscale(1)', invert: 'invert(1)', hue: 'hue-rotate(180deg)' }[q.distort] || '';
      const flip = q.distort === 'flipH' ? 'scaleX(-1)' : q.distort === 'flipV' ? 'scaleY(-1)' : 'none';
      // 答完直接把題目圖換成完整圖（以前回饋卡裡又放一張大圖，畫面同時兩張、下一題按鈕被推更遠）
      out.qzCropStyle = c && q.fb ? ("background-image:url('" + q.img + "');background-size:contain;background-position:center") : c ? ("background-image:url('" + q.img + "');background-size:" + (c.w / c.side * 100).toFixed(2) + '% auto;background-position:'
        + (c.w > c.side ? (c.x / (c.w - c.side) * 100).toFixed(2) : 0) + '% ' + (c.h > c.side ? (c.y / (c.h - c.side) * 100).toFixed(2) : 0) + '%;filter:' + (filt || 'none') + ';transform:' + flip) : '';
      out.qzDistortNote = { gray: '灰階', invert: '反相', hue: '色相翻轉', flipH: '左右翻轉', flipV: '上下翻轉' }[q.distort] || '';
      out.qzHasDistort = !!out.qzDistortNote;
      out.qzFb = !!q.fb; out.qzFbOk = !!(q.fb && q.fb.ok);
      out.qzFbTitle = q.fb ? (q.fb.ok ? '答對了！ +' + this.n(q.fb.pts) : (q.fb.guess === '（超時）' ? '時間到' : '答錯了')) : '';
      out.qzFbAnswer = r.name || ''; out.qzFbSub = r.title || '';
      out.qzFbImg = q.img || r.thumb || '';
      out.qzFbBg = q.fb ? (q.fb.ok ? 'color-mix(in oklab,#3ec49a 18%,var(--card))' : 'color-mix(in oklab,#e0576a 14%,var(--card))') : 'var(--card)';
      const wrong = new Set(q.wrong || []);
      if (kind === 'who') {
        const units = (s.qzUnits || []).length ? s.qzUnits : this.UNIT_OF;
        out.qzWhoUnits = units.map(u => ({ key: u, name: this.UNITS[u].n, color: this.UNITS[u].c,
          chars: (s.rateChars || []).filter(x => this.UNIT_OF[x[2]] === u).map(x => ({ id: x[0], n: this.charShort(x[0]) || x[1], c: this.CHARA_COLOR[x[0]] || '#888', dis: wrong.has(x[0]) ? '.3' : '1', off: wrong.has(x[0]) })) }));
      } else {
        out.qzOptions = (r.options || []).map(o => ({ id: o.id, n: o.n, dis: wrong.has(o.id) ? '.3' : '1', off: wrong.has(o.id) }));
      }
      if (q.phase === 'result') {
        const okN = q.results.filter(x => x.ok).length;
        out.qzResScore = this.n(q.score); out.qzResOk = '答對 ' + okN + ' / ' + total; out.qzResBest = best ? '最佳成績 ' + this.n(best) : '';
        out.qzResRows = q.results.map(x => ({ round: x.round, name: x.name, title: x.title, thumb: x.thumb, guess: x.guess, pts: x.pts ? '+' + this.n(x.pts) : '0', sec: x.sec ? x.sec + ' 秒' : '', fg: x.ok ? '#3ec49a' : '#e0576a', mark: x.ok ? '○' : '✕' }));
      }
      return out;
    },
    qzStart(kind) {
      const s = this.state, pool = this.qzPool(kind), need = kind === 'who' ? this.QZ_ROUNDS : Math.max(this.QZ_ROUNDS, s.qzOpts || 6);
      if (pool.length < need) { this._toast('符合條件的題庫不夠（' + pool.length + '），放寬篩選再試'); return; }
      const picked = this.qzShuffle(pool).slice(0, this.QZ_ROUNDS);
      const rounds = picked.map(x => {
        if (kind === 'who') {
          const trained = (x[2] === 3 || x[2] === 4) && Math.random() < 0.5;
          const base = this.ASSET + '/character/member/' + x[8] + '/card_' + (trained ? 'after_training' : 'normal');
          // 先試 webp（小很多），沒有再退回實測存在的 png
          return { id: x[0], answer: x[1], name: this.charName(x[1]), title: x[7], urls: [base + '.webp', base + '.png'], thumb: this.cardImg(x[8], x[2]) };
        }
        const others = this.qzShuffle(pool.filter(y => y.id !== x.id)).slice(0, Math.max(1, (s.qzOpts || 6) - 1));
        const jk = this.ASSET + '/music/jacket/' + x.jkt + '/' + x.jkt + '.webp';
        return { id: x.id, answer: x.id, name: x.title, title: x.composer || '', urls: [jk], thumb: jk,
          options: this.qzShuffle(others.concat([x])).map(y => ({ id: y.id, n: y.title })) };
      });
      this.qzQuit(false);
      this.setState({ qz: { kind, phase: 'play', i: 0, rounds, strikes: 0, wrong: [], combo: 0, score: 0, results: [], fb: null, t0: 0, left: s.qzTime || 0, img: '', crop: null, distort: 'none', loading: true } }, () => this.qzLoadRound());
    },
    qzPool(kind) {
      const s = this.state, units = s.qzUnits || [];
      if (kind === 'who') {
        const rar = s.qzRar || [];
        return (s.rateCards || []).filter(r => r[8] && (!rar.length || rar.includes(r[2])) && (!units.length || units.includes(this.charUnit(r[1]))));
      }
      return (s.songs || []).filter(x => x.jkt && (!units.length || (x.units || []).some(u => units.includes(u))));
    },
    charUnit(cid) { const c = (this.state.rateChars || []).find(x => x[0] === cid); return c ? this.UNIT_OF[c[2]] : ''; },
    QZ_ROUNDS: 10,
    pgQuizVals(s, _L) {
      return {
        ...this.qzVals(s),
        /* 猜角色／猜封面 */
        onQzChip: e => { const d = e.currentTarget.dataset, k = d.k; let v = d.num ? +d.v : d.v;
          if (k === 'qzUnits' || k === 'qzRar') { const cur = this.state[k] || []; v = cur.includes(v) ? cur.filter(x => x !== v) : cur.concat([v]); }
          this.setState({ [k]: v }); },
        onQzStart: () => this.qzStart(this.state.page === 'guesswho' ? 'who' : 'jacket'),
        onQzPick: e => this.qzAnswer(+e.currentTarget.dataset.id),
        onQzNext: () => this.qzNext(),
        onQzQuit: () => this.qzQuit(),
        onQzGiveUp: () => { if (window.confirm('放棄這一局？目前的分數不會保留。')) this.qzQuit(); },   // 放棄鈕很小又在分數旁，誤觸會丟掉整局
        onQzRetry: () => { const q = this.state.qz; if (!q) return; this.setState({ qz: Object.assign({}, q, { loadErr: false, loading: true, fails: 1 }) }, () => this.qzLoadRound()); },
      };
    },
  };
}
