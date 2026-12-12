/* 排名詳情的「隊伍理論 pt／效率／效益」（點排名列開的詳情面板，templates/m-detail.html）：點了才載。
   玩家隊伍讀 HiSekai 的公開檔案（/user/{id}/profile，走 apiFetch：直連 → 自家 Worker 代理），
   活動加成、技能實效值都交給經典版的計算引擎（js/core.js 的 RunStudio._cardBonus、SkillEngine.effSkillTeam，
   ensureEngine 惰性注入，跟「玩家編組」視窗與 AI 助手同一套），每場活動 P 用 app.js 的 calcSongScore／calcEPValue
   （計算中心同一條公式），歌曲與每場間隔讀計算中心的共用設定。這裡不另寫公式。
   載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。 */
export function rkdMembers() {
  // WL 隊伍異色加成（相異屬性 3／4／5 色）：core.js 的 WL_ATTR_BONUS 不在 ensureEngine 的取用清單裡，原值照抄（同 js/ai.js）
  const WLB = { 1: 0, 2: 0, 3: 75, 4: 100, 5: 125 };
  const FIRES = [0, 1, 2, 3, 5, 10];
  return {
    /* 抓這位玩家的公開隊伍並算出綜合力、活動加成與技能實效值；同一人 5 分鐘內不重算 */
    rkdLoad(uid) {
      const k = String(uid || '');
      const c = this._rkd || (this._rkd = {});
      const put = v => { c[k] = Object.assign({ at: Date.now() }, v); this.setState(s => ({ rkdV: (s.rkdV || 0) + 1 })); return c[k]; };
      if (!k) return Promise.resolve(null);
      if (c[k] && (c[k].busy || (c[k].res && Date.now() - c[k].at < 300000))) return Promise.resolve(c[k]);
      if (this.SRV === 'jp') return Promise.resolve(put({ err: '日服排名裡的玩家 ID 是匿名的（追蹤器的雜湊），也沒有 HiSekai 那種公開檔案，看不到他的隊伍。' }));
      if (!/^\d{6,20}$/.test(k)) return Promise.resolve(put({ err: '這一列沒有可查的玩家 ID。' }));
      put({ busy: true });
      this.loadEpSongs();
      return (async () => {
        let prof;
        try { prof = await this.apiFetch('/user/' + k + '/profile'); }
        catch (e) { return put({ err: '玩家的公開檔案讀不到（HiSekai 暫時連不上，或玩家未公開），所以算不出隊伍理論值。' }); }
        try {
          const E = await this.ensureEngine();
          const { EventCalc, MasterDB, EventScan, RunStudio, SkillEngine, PowerEngine } = E;
          if (!EventCalc || !MasterDB || !EventScan || !RunStudio || !SkillEngine || !PowerEngine) throw new Error('engine');
          const ok = await Promise.all([EventCalc.ensure(), SkillEngine.ensure(), PowerEngine.ensure()]);
          if (!ok[0] || !ok[1] || !ok[2]) throw new Error('master');
          const [cards, evCards, list] = await Promise.all([MasterDB.get('cards.json'), MasterDB.get('eventCards.json'), EventScan.loadList()]);
          const liveId = +(this.eventOf(this.state.live) || {}).id || 0, now = Date.now();
          const started = (list || []).filter(e => new Date(e.start_at).getTime() <= now).sort((a, b) => b.id - a.id);
          const evId = liveId || (started[0] && started[0].id) || 0;
          if (!evId) throw new Error('event');
          RunStudio._evId = evId;
          RunStudio._twMax = (list || []).reduce((m, e) => Math.max(m, e.id), 0);
          const byId = {}; (cards || []).forEach(x => { byId[x.id] = x; });
          const src = { deck: EventCalc._deck, cards, evCards, type: EventCalc._types[evId], ev: EventScan.evInfo(evId), isJP: false };
          const ud = (prof && prof.userDeck) || {}, ucs = {};
          ((prof && prof.userCards) || []).forEach(u => { ucs[u.cardId] = u; });
          const crs = {}; ((prof && prof.userCharacters) || []).forEach(x => { crs[x.characterId] = +x.characterRank || 0; });
          const ids = [ud.member1, ud.member2, ud.member3, ud.member4, ud.member5].map(Number).filter(Boolean);
          const mem = ids.map(id => {
            const card = byId[id]; if (!card) return null;
            const u = ucs[id] || {};
            return { c: card, tr: u.specialTrainingStatus === 'done', b: RunStudio._cardBonus(card, evId, src, +u.masterRank || 0) };
          }).filter(Boolean);
          const tp = (prof && prof.totalPower) || {};
          const power = +(tp.totalPower || tp.total_power) || 0;
          if (!mem.length || !power) return put({ err: '這位玩家的公開檔案沒有隊伍或綜合力資料，算不出隊伍理論值。' });
          const isWL = src.type === 'world_bloom';
          const colors = new Set(mem.map(m => m.c.attr)).size;
          const wlA = isWL ? (WLB[colors] || 0) : 0;
          const bonus = Math.round((mem.reduce((a, m) => a + m.b.per, 0) + wlA) * 10) / 10;
          // 技能實效值：與 AI 助手的 team_skill／跑榜工作室同式（隊長全額、其餘四張總和 ÷ 5，上限 2.88）；公開檔案沒有技能等級，一律 SL4
          const team = mem.map(m => m.c);
          const eff = mem.map(m => SkillEngine.effSkillTeam(m.c, m.tr, 4, crs[m.c.characterId] || 0, team));
          const skill = +Math.min((eff[0] + eff.slice(1).reduce((a, x) => a + x, 0) / 5) / 100, 2.88).toFixed(4);
          return put({ res: { power, bonus, skill, n: mem.length, miss: ids.length - mem.length, isWL, wlA, colors, deckName: String(ud.name || ''), evId, evName: (src.ev && src.ev.name) || '' } });
        } catch (e) {
          return put({ err: '計算引擎或台服 master 資料載入失敗，稍後再開一次試試。' });
        }
      })();
    },
    /* 詳情面板要的欄位（renderVals 的 detailData 併進來） */
    rkdView(dt) {
      const s = this.state, uid = String(dt.uid || ''), out = { rkdOn: true };
      const st = dt.stats || {}, h1 = st.h1 || {}, h24 = st.h24 || {};
      const P = (this._rkd || {})[uid] || null, R = P && P.res;
      out.rkdIdCopy = uid;
      out.rkdId = uid || '—';
      out.rkdHasId = !!uid;
      out.rkdIdNote = this.SRV === 'jp' && uid && !/^\d{6,20}$/.test(uid) ? '日服排名的 ID 是追蹤器的匿名雜湊，不是遊戲內的玩家 ID。' : '';
      out.rkdCanProf = this.SRV !== 'jp' && /^\d{6,20}$/.test(uid);
      /* 實際每場：本站逐局紀錄（最近 30 場的中位數）＞ HiSekai 的近 1 小時場均 ＞ 近 24 小時場均 ＞ 上一局 */
      const g = s.gamesUid === uid && Array.isArray(s.gamesRows) ? s.gamesRows : null;
      let act = 0, actSrc = '';
      if (g && g.length >= 3) {
        const d = g.slice(-30).map(x => +x.delta || 0).filter(x => x > 0).sort((a, b) => a - b);
        if (d.length) { act = d.length % 2 ? d[(d.length - 1) / 2] : Math.round((d[d.length / 2 - 1] + d[d.length / 2]) / 2); actSrc = '逐局紀錄最近 {0} 場的中位數'.replace('{0}', d.length); }
      }
      if (!act && h1.average > 0) { act = Math.round(h1.average); actSrc = '近 1 小時場均（HiSekai）'; }
      if (!act && h24.average > 0) { act = Math.round(h24.average); actSrc = '近 24 小時場均（HiSekai）'; }
      if (!act && dt.lastScore > 0) { act = +dt.lastScore; actSrc = '上一局實得'; }
      out.rkdAct = act ? this.n(act) : '—';
      out.rkdActSrc = actSrc;
      /* 效率：近 1／24 小時時速（HiSekai）與開跑至今的平均時速（總分 ÷ 開跑經過時數） */
      const ev = dt.wl ? (dt.wlStart ? { start_at: dt.wlStart, aggregate_at: dt.wlEnd } : {}) : this.eventOf(s.live);
      const t0 = ev && ev.start_at ? new Date(ev.start_at).getTime() : 0;
      const t1 = Math.min(Date.now(), ev && ev.aggregate_at ? new Date(ev.aggregate_at).getTime() || Date.now() : Date.now());
      const hrs = t0 ? (t1 - t0) / 36e5 : 0;
      const avgAll = hrs > 0.5 && dt.score > 0 ? Math.round(dt.score / hrs) : 0;
      out.rkdSp1 = h1.speed != null ? this.short(h1.speed, '/h') : '—';
      out.rkdSp24 = h24.speed != null ? this.short(h24.speed, '/h') : '—';
      out.rkdSpAll = avgAll ? this.short(avgAll, '/h') : '—';
      out.rkdSpAllNote = avgAll ? '總分 ÷ 開跑 {0} 小時'.replace('{0}', Math.round(hrs)) : '';
      /* 隊伍理論 pt */
      out.rkdBusy = !!(P && P.busy) || !P;
      out.rkdErr = P && P.err ? P.err : '';
      out.rkdHas = false;
      if (!R) return out;
      const song = this.songById(s.songKey);
      if (!song || !song.d) { out.rkdBusy = !s.epErr; out.rkdErr = s.epErr ? '曲庫載入失敗，暫時算不出每場活動 P。' : ''; return out; }
      const order = [s.diff, 'M', 'X', 'H', 'N', 'E', 'A'], key = order.find(x => song.d[x]);
      if (!key) { out.rkdErr = '這首歌沒有可用的難度資料。'; return out; }
      const score = this.calcSongScore(song.d[key], 'multi', R.power, R.skill, R.skill);
      const epAt = f => this.calcEPValue('multi', score, song.rate, R.bonus, this.EM[f] || 1, R.power, 1000);
      const ep0 = epAt(0);
      out.rkdHas = true; out.rkdBusy = false; out.rkdErr = '';
      out.rkdEp0 = this.n(ep0);
      out.rkdFires = FIRES.map(f => ({ f: f + ' 火', v: this.n(epAt(f)) }));
      out.rkdPower = this.n(R.power);
      out.rkdBonus = '+' + R.bonus + '%';
      out.rkdSkill = '×' + R.skill;
      out.rkdScore = this.n(score);
      out.rkdAssume = '協力 Live · 「{0}」{1} · 隊友假設同綜合力與技能 · 技能等級一律當 SL4（公開檔案沒有）'
        .replace('{0}', song.tc || song.t).replace('{1}', this.DIFF_NAME && this.DIFF_NAME[key] ? this.DIFF_NAME[key] : key);
      out.rkdDeckNote = '隊伍是玩家公開檔案上的目前隊伍{0}，不一定是他跑這期用的那隊；綜合力是遊戲讀取的實際值，活動加成依「{1}」的加成條件逐卡精算（含專精）。'
        .replace('{0}', R.deckName ? '「' + R.deckName + '」' : '').replace('{1}', R.evName || ('#' + R.evId));
      out.rkdWlNote = R.isWL ? 'World Link：已含隊伍異色 {0} 色 +{1}%，支援隊伍加成看不到、沒算進去，實際加成會更高。'.replace('{0}', R.colors).replace('{1}', R.wlA) : '';
      out.rkdMissNote = R.miss ? '有 {0} 張卡不在本站卡表（通常是剛實裝的新卡），加成與技能會低估。'.replace('{0}', R.miss) : '';
      /* 效益：實得 ÷ 0 火理論值 → 最接近的體力倍率就是估計火數；再拿實得對照該火數的理論值 */
      out.rkdHasEff = false;
      if (act && ep0 > 0) {
        const ratio = act / ep0;
        let fi = 0; Object.keys(this.EM).forEach(k => { if (Math.abs(this.EM[k] - ratio) < Math.abs(this.EM[fi] - ratio)) fi = +k; });
        const th = epAt(fi), pct = th > 0 ? Math.round(act / th * 100) : 0;
        const cyc = (+song.time || 0) + this.ivOf(), thH = cyc > 0 ? Math.round(th * 3600 / cyc) : 0;
        out.rkdHasEff = true;
        out.rkdFireEst = '約 {0} 火'.replace('{0}', fi);
        out.rkdTh = this.n(th);
        out.rkdPct = pct + '%';
        out.rkdPctC = pct >= 90 && pct <= 115 ? 'var(--accent-deep)' : 'var(--text-2)';
        out.rkdThH = thH ? this.short(thH, '/h') : '—';
        out.rkdThHPct = thH && h1.speed > 0 ? '實際近 1 小時為理論的 {0}%'.replace('{0}', Math.round(h1.speed / thH * 100)) : '';
        out.rkdThHNote = '不間斷周回：每場歌長 {0} 秒＋間隔 {1} 秒（計算中心共用設定）'.replace('{0}', song.time).replace('{1}', this.ivOf());
      }
      return out;
    },
  };
}
