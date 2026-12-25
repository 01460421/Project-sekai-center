/* ---------- 頁面模組：全模擬譜面預覽（page=chartsim，/tool/make/chartsim） ----------
   畫面與播放引擎在 js/chartsim.js（這裡進頁後才再載它）；這支只負責掛上去、收掉，並把站上既有的東西交給引擎：
   歌曲清單（App 的 loadSongs／state.songs）、選歌視窗（pickSong）、演唱版本偏好（songAbn）、素材站與鏡像的候選網址（_audioCands，
   iPhone 先走鏡像、sekai.best 掛了自動換），以及 musics.json 的 fillerSec（音檔開頭的留白，譜面 0 秒＝音檔的這一秒）。
   跟主播放器互斥：模擬開始播放就暫停主播放器。網址同步 ?csSong=歌曲 id&csDiff=難度（app.js 的 URL_KEYS）。
   載入後 Object.assign 到 App 實例上（做法見 app.js 的 PM／loadPm），方法裡的 this 就是 App。 */
export function pgChartsimMembers() {
  const JDB = 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main';
  return {
    pgChartsimVals() {
      return { csRef: this._csRefFn || (this._csRefFn = el => this._csMount(el)) };
    },
    /* 日服／台服 musics.json：fillerSec 與日文曲名（搜尋用）。兩邊都抓，日服優先（音檔走日服桶）。
       兩邊的失敗都會變成空清單（不會 reject），所以「抓失敗」要自己看日服清單是不是空的。 */
    _csMusics() {
      if (this._csMuP) return this._csMuP;
      const j = u => fetch(u).then(r => r.ok ? r.json() : []).catch(() => []);
      this._csMuP = Promise.all([j(JDB + '/musics.json'), this.tdbJson('musics.json').catch(() => [])]).then(([jp, tw]) => {
        const m = {}; (tw || []).forEach(x => { m[x.id] = { f: x.fillerSec, t: '' }; }); (jp || []).forEach(x => { m[x.id] = { f: x.fillerSec != null ? x.fillerSec : (m[x.id] || {}).f, t: x.title || '' }; });
        if (!(jp && jp.length)) this._csMuP = null;   // 日服那份沒抓到（斷線、被擋）就不記住這次的結果：這次先用台服的，下次載歌再抓一次，免得整個工作階段 fillerSec 都是 0、譜面跟音樂對不上
        this._csMu = m; return m;
      }).catch(() => { this._csMuP = null; return {}; });
      return this._csMuP;
    },
    _csMount(el) {
      if (!el) return;
      if (this._csEl === el && this._cs) return;
      if (this._cs) { this._cs.dispose(); this._cs = null; }
      this._csEl = el;
      el.textContent = '模擬器載入中…';
      this.loadSongs(); this._csMusics();
      import(new URL('/js/chartsim.min.js?v=2875fcbd0b', location.origin).href).then(m => {
        if (this._csEl !== el || !el.isConnected) return;
        el.textContent = '';
        this._cs = m.mountChartSim(el, {
          asset: this.ASSET,
          songs: () => this.state.songs || [],
          loadSongs: () => this.loadSongs(),
          pickSong: (cb, opt) => this.pickSong({ title: '選曲（模擬播放）', value: '', sort: opt && opt.sort, onPick: (id, how) => this.loadSongs().then(() => { const s = (this.state.songs || []).find(x => x.id === +id); if (s) cb(s, how && how.diff ? how.diff : ''); }) }),
          songAbn: s => this.songAbn(s),
          cands: u => this._audioCands(u),
          filler: id => this._csMusics().then(mu => (mu[id] && +mu[id].f) || 0),
          jpTitle: id => (this._csMu && this._csMu[id] && this._csMu[id].t) || '',
          toast: msg => this._toast(msg),
          topH: () => this._topH(),
          team: () => { const x = this.state; return { power: +x.power || 0, skills: [x.leader, x.m1, x.m2, x.m3, x.m4].map(v => +v || 0) }; },   // 計算中心的隊伍（綜合力、隊長與 4 位隊員的技能 %）
          onPlay: () => { if (this._audio && this.state.playAbn) { try { this._audio.pause(); } catch (e) {} this.setState({ playAbn: '' }); } },
          onSong: (id, diff) => { if (this.state.csSong !== id || this.state.csDiff !== diff) this.setState({ csSong: id || 0, csDiff: diff || '' }); },
          start: { id: +this.state.csSong || 0, diff: this.state.csDiff || 'master', text: (this._csPend || {}).text || '', title: (this._csPend || {}).title || '' },
        });
        this._csPend = null; window.__chartsim = this._cs;   // 測試與效能量測用（tests、Playwright）
      }).catch(e => { console.warn('[chartsim]', e); el.textContent = '模擬器載入失敗，重新整理再試一次'; });
    },
    csDispose() { if (this._cs) { this._cs.dispose(); this._cs = null; } this._csEl = null; window.__chartsim = null; },
  };
}
