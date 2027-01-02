/* ---------- 帳號與社群：設定跨裝置自動同步、公開個人頁、年度回顧 ----------
   做法同 js/mailset.js：匯出一個回傳成員物件的函式，登入後或進「我的帳號」時 loadSocial() 動態載入，
   Object.assign 到 App 上（方法裡的 this 就是 App）。主程式（app.min.js）不帶這些。
   模板在 templates/account.html 的「雲端同步」「公開個人頁」「年度回顧」三張卡（sy*／pb*／yr* 開頭的值，socVals）。

   一、設定跨裝置同步（後端 /api/prefs/sync，worker/src/db.js 的 setPrefsNewer）
     · 範圍：備份清單（BK_KEYS）裡的主要偏好與持卡勾選，主題、配色、伺服器、語言這類裝置偏好不上雲（同 CLOUD_KEYS）。
     · 每個鍵記「最後改動的時間」：這個分頁裡的改動由 localStorage.setItem 的掛鉤記下（精確到秒）；
       掛鉤裝上之前、或其他獨立頁（存石規劃、帳號分析）改的，跟上次同步的內容比雜湊，不同就當作剛剛改的。
     · 衝突時以較新者為準：雲端那份比較新就套用到這台，這台比較新就上傳；伺服器端也再比一次時間（兩台同時送不會舊蓋新）。
     · 這台裝置從沒同步過的資料不知道是什麼時候改的，跟雲端不同時先以雲端為準，但會把被換掉的值留一份備份，
       卡片上有「還原這台裝置原本的設定」。
     · 時機：登入後一次、這台改了東西 4 秒後、回到分頁（距上次超過 1 分鐘）時。可以在卡片上關掉（只關這台裝置），
       關掉後仍可手動「上傳／從雲端載入」。

   二、公開個人頁（後端 worker/src/pub.js）：預設不公開。本人勾選要公開哪幾項（持卡、B30、推角）、填顯示名稱，
     按「公開」才把整理好的摘要送上去，產生 games.project-sekai-center.com/u/<亂數> 的頁面；不送玩家 ID、帳號、信箱。
     內容是按下當時的快照，要更新就再按一次；「取消公開」整筆刪掉、網址立刻失效。另附一張分享圖（Canvas 自己畫，不用遊戲素材）。

   三、年度回顧：今年你跑了幾期、活動 P 合計、AP 幾首，用站上拿得到的資料算：
     · Haruki 匯入的存檔（這台裝置的 IndexedDB）：userEvents（每期的活動 P）、userMusicResults（有時間戳才分得出年份）；
     · 這台裝置記過名次快照、而且快照裡有你自己分數的期數（sekai-snap-<期數> 第三欄；只是看過排行榜的期數不算）。
     抽卡次數站上沒有任何來源（遊戲紀錄不公開、Haruki 存檔也沒有），所以不顯示；拿不到的項目一律不顯示並說明原因。
     可以存成一張分享圖。 */

const F = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[i]);
const SYNC_ON = 'sekai-sync-auto', META = 'sekai-sync-meta', BAK = 'sekai-sync-bak', PB_OPT = 'sekai-pub-opt';
const nowS = () => Math.floor(Date.now() / 1000);
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsJson = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + '.' + s.length; };
/* 雲端存的是 parse 過的值（物件／陣列），字串照原樣；比對時都轉回字串 */
const normLocal = v => { if (v == null) return null; if (/^[[{]/.test(v)) { try { return JSON.stringify(JSON.parse(v)); } catch (e) {} } return v; };
const normRemote = v => (v == null ? null : typeof v === 'string' ? v : JSON.stringify(v));
const toCloud = v => { if (v == null) return null; if (/^[[{]/.test(v)) { try { return JSON.parse(v); } catch (e) {} } return v; };

let STAMP = {}, APPLYING = false, HOOKED = false, APP = null;
function hook(keys) {
  if (HOOKED) return; HOOKED = true;
  const P = Storage.prototype, set0 = P.setItem, del0 = P.removeItem;
  const mark = (st, k) => { if (APPLYING || st !== window.localStorage || !keys.has(k)) return; STAMP[k] = nowS(); if (APP && APP.syncSoon) APP.syncSoon(); };
  P.setItem = function (k, v) { const r = set0.call(this, k, v); try { mark(this, String(k)); } catch (e) {} return r; };
  P.removeItem = function (k) { const r = del0.call(this, k); try { mark(this, String(k)); } catch (e) {} return r; };
}

/* 推角名稱：角色資料還沒載到時 charName 會回「#6」，用這份當後備（id 1～26，同 worker/src/watch.js 的 CHARA） */
const CHARA = ['', '星乃一歌', '天馬咲希', '望月穗波', '日野森志步', '花里實乃理', '桐谷遙', '桃井愛莉', '日野森雫', '小豆澤心羽', '白石杏',
  '東雲彰人', '青柳冬彌', '天馬司', '鳳笑夢', '草薙寧寧', '神代類', '宵崎奏', '朝比奈真冬', '東雲繪名', '曉山瑞希', '初音未來', '鏡音鈴', '鏡音連', '巡音流歌', 'MEIKO', 'KAITO'];
const RAR = [[4, '★4'], [3, '★3'], [2, '★2'], [1, '★1'], [9, '生日']];

export function socialMembers() {
  return {
    /* ===================== 一、設定同步 ===================== */
    syncKeys() { return (this.CLOUD_KEYS || []).filter(k => k !== 'sekai-pid'); },
    syncAuto() { return lsGet(SYNC_ON) !== '0'; },
    syncStart() {
      APP = this;
      const keys = this.syncKeys();
      hook(new Set(keys));
      if (!this._syncVis) {
        this._syncVis = 1;
        // 登出後不再同步（同 syncSoon 的條件）：以前登出後每次切回分頁都打一次、拿 401，卡片顯示「上次同步失敗」
        document.addEventListener('visibilitychange', () => { if (!document.hidden && this.syncAuto() && this.state.me && this.state.me.status === 'approved' && Date.now() - (this._syncAt || 0) > 60e3) this.syncNow().catch(() => {}); });
      }
      if (this.syncAuto()) return this.syncNow().catch(() => {});
      return this.pullCloud();   // 關掉自動同步：維持舊行為（只補本機沒有的）
    },
    syncSoon() {
      if (!this.syncAuto() || !(this.state.me && this.state.me.status === 'approved')) return;
      clearTimeout(this._syncT);
      this._syncT = setTimeout(() => this.syncNow().catch(() => {}), 4000);
    },
    async syncNow(opt) {
      if (this._syncBusy) { this._syncAgain = 1; return; }
      this._syncBusy = 1; this.setState({ syBusy: true });
      try {
        const keys = this.syncKeys(), meta = lsJson(META, {}) || {}, t = nowS();
        // 逾時 30 秒：api() 預設保底 240 秒，連線卡住時「同步中…」會鎖四分鐘，手動同步也按不動
        const R = await this.api('/api/prefs/sync', { timeout: 30000 });
        const rp = (R && R.prefs) || {}, ra = (R && R.at) || {};
        const set = {}, at = {}, applied = [], bak = {}, pend = {};
        const apply = (k, rv, rt) => {
          const lv = lsGet(k), rn = normRemote(rv);
          if (lv != null && normLocal(lv) !== rn) bak[k] = lv;
          APPLYING = true; lsSet(k, rn); APPLYING = false;
          meta[k] = { h: rn == null ? '' : hash(rn), t: rt };
          applied.push(k);
        };
        for (const k of keys) {
          const lv = lsGet(k), ln = normLocal(lv), lh = ln == null ? '' : hash(ln), m = meta[k];
          const has = Object.prototype.hasOwnProperty.call(rp, k), rn = has ? normRemote(rp[k]) : null, rt = Number(ra[k]) || 0;
          /* 這台裝置上「最後改動」的時間：分頁內的改動記得精確時間；跟上次同步的內容一樣就沿用上次的；
             不一樣但沒記到（掛鉤之前、其他獨立頁改的）就當剛剛；從沒同步過＝不知道（0） */
          const lt = STAMP[k] || (m ? (m.h === lh ? m.t : t - 1) : 0);
          if (ln === rn) { meta[k] = { h: lh, t: Math.max(lt, rt) }; continue; }
          if (has && rt >= lt) { apply(k, rp[k], rt); continue; }
          if (ln == null && !m) continue;               // 兩邊都沒有
          set[k] = toCloud(lv); at[k] = lt || t; pend[k] = lh;
        }
        let wrote = [];
        if (Object.keys(set).length) {
          const W = await this.api('/api/prefs/sync', { method: 'POST', body: { set, at }, timeout: 30000 });
          wrote = (W && Array.isArray(W.wrote) && W.wrote) || [];
          wrote.forEach(k => { meta[k] = { h: pend[k], t: Math.min(at[k], t) }; });
          /* 沒寫進去的：雲端剛好有更新的一份（另一台同時送了），換成雲端的 */
          Object.keys(set).filter(k => wrote.indexOf(k) < 0).forEach(k => { if (W && W.prefs && k in W.prefs) apply(k, W.prefs[k], Number((W.at || {})[k]) || t); });
        }
        keys.forEach(k => { if (STAMP[k] && meta[k] && meta[k].t >= STAMP[k]) delete STAMP[k]; });
        try { localStorage.setItem(META, JSON.stringify(meta)); } catch (e) {}
        if (Object.keys(bak).length) { const old = lsJson(BAK, null); try { localStorage.setItem(BAK, JSON.stringify({ at: Date.now(), v: Object.assign({}, (old && old.v) || {}, bak) })); } catch (e) {} }
        if (applied.length) {
          if (applied.indexOf(this.CARD_KEY) >= 0 && this.ownFromCode) { this.ownFromCode(lsGet(this.CARD_KEY) || ''); this.setState(s => ({ rOwnV: (s.rOwnV || 0) + 1 })); }
          if (this._rehydrate) this._rehydrate(applied);
        }
        this._syncAt = Date.now();
        this.setState({ syLast: Date.now(), syErr: '', syUp: wrote.length, syDown: applied.length });
        if (opt && opt.msg) this.setState({ acSyncMsg: F('已同步：上傳 {0} 項、從雲端更新 {1} 項。', wrote.length, applied.length) });
      } catch (e) {
        this.setState({ syErr: (e && e.message) || '同步失敗' });
        throw e;
      } finally {
        this._syncBusy = 0; this.setState({ syBusy: false });
        if (this._syncAgain) { this._syncAgain = 0; this.syncSoon(); }
      }
    },
    /* 主程式其他地方（自訂版面）改完會呼叫 pushCloud 整包上傳，那會把這台所有的鍵都標成「現在」，
       蓋掉別台比較新的改動。自動同步開著時改走 syncNow（只上傳真的改過的鍵）；關著才用原本的整包上傳。 */
    pushCloud() {
      const P = Object.getPrototypeOf(this).pushCloud;
      if (!this.syncAuto()) return P.call(this);
      return this.syncNow().then(() => this.syncKeys().filter(k => lsGet(k) != null).length);
    },
    /* 「只上傳這台的設定」：明確要以這台為準，全部標成剛改的再同步 */
    syncForceUp() {
      const t = nowS() + 1;   // 比雲端任何一筆都新（伺服器會把未來的時間壓成現在）
      this.syncKeys().forEach(k => { if (lsGet(k) != null) STAMP[k] = t; });
      return this.syncNow({ msg: 1 });
    },
    syncRestore() {
      const b = lsJson(BAK, null);
      if (!b || !b.v) return;
      const ks = Object.keys(b.v);
      ks.forEach(k => { lsSet(k, b.v[k]); STAMP[k] = nowS(); });   // 記成剛改的：下一次同步會把還原的值傳上去
      lsSet(BAK, null);
      if (this._rehydrate) this._rehydrate(ks);
      if (ks.indexOf(this.CARD_KEY) >= 0 && this.ownFromCode) { this.ownFromCode(lsGet(this.CARD_KEY) || ''); this.setState(s => ({ rOwnV: (s.rOwnV || 0) + 1 })); }
      this.setState({ acSyncMsg: F('已還原 {0} 項設定，稍後會同步到雲端。', ks.length) });
      this.syncSoon();
    },

    /* ===================== 二、公開個人頁 ===================== */
    async pbLoad() {
      try { const d = await this.api('/api/pub', { timeout: 20000 }); this.setState({ pbPub: (d && d.pub) || null, pbLoaded: true }); }
      catch (e) { this.setState({ pbLoaded: true, pbErr: true }); }
    },
    pbOpt() { const o = lsJson(PB_OPT, null) || {}; return { cards: o.cards !== false, b30: o.b30 !== false, oshi: o.oshi !== false, name: typeof o.name === 'string' ? o.name : '' }; },
    async socCards() {
      if (this._socCards) return this._socCards;
      const jp = this.SRV === 'jp';
      const [m, x] = await Promise.all([import(window.scData(jp ? 'cards-index-jp.js' : 'cards-index.js')), import(window.scData(jp ? 'cards-extra-jp.js' : 'cards-extra.js')).catch(() => ({}))]);
      const ex = (x && x.CARD_EXTRA) || {}, now = Date.now();
      const cards = (m.CARDS || []).filter(c => (!jp || c[9] !== 0) && !(ex[c[0]] && ex[c[0]][1] && ex[c[0]][1] * 1000 > now));   // 只算已上線（同收集率的分母）
      this._socCards = cards; return cards;
    },
    async socB30() {
      if (!window.B30_CONSTS) {
        await new Promise(res => { const s = document.createElement('script'); s.src = window.scData('b30-consts.js'); s.onload = res; s.onerror = res; document.head.appendChild(s); });
      }
      const D = window.B30_CONSTS; if (!D || !(D.charts || []).length) return null;
      const marks = lsJson('sekai-b30-marks', {}) || {};
      /* 跟 js/core.js 的 B30Maker、js/ai.js 的 get_b30 同一套：細分記號（♯／𝄪，舊資料 +／++；p 欄）+0.05／+0.0999…，AP＝定數、FC＝定數−1，分母固定 30；EXPERT 選 39s 定數表時用 x 欄 */
      const x39 = (() => { try { return localStorage.getItem('sekai-b30-ex') === '39s'; } catch (e) { return false; } })(), xon = c => x39 && c.d === 'expert' && c.x != null;
      const PLUS = [0, 0.05, 0.09999999], cval = c => (xon(c) ? c.x : c.c + PLUS[c.p || 0]);
      const list = [];
      D.charts.forEach(c => { const mk = marks[c.d[0] + c.id] | 0; if (mk === 1 || mk === 2) list.push({ c, m: mk, v: mk === 2 ? cval(c) : cval(c) - 1 }); });
      if (!list.length) return null;
      list.sort((a, b) => b.v - a.v);
      const top = list.slice(0, 30);
      return { rating: top.reduce((s, x) => s + x.v, 0) / 30, ap: list.filter(x => x.m === 2).length, fc: list.length,
        list: top.map(x => ({ t: x.c.tc || x.c.t, d: x.c.d, c: Math.round(x.v * 100) / 100, m: x.m === 2 ? 'AP' : 'FC' })) };
    },
    socOshi() {
      const v = Math.floor(+lsGet('sekai-oshi')); if (!(v >= 1 && v <= 26)) return null;
      let n = ''; try { n = this.charName ? String(this.charName(v) || '') : ''; } catch (e) {}
      return { id: v, name: n && !/^#/.test(n) ? n : CHARA[v] };
    },
    /* 預覽與送出用的同一份摘要 */
    async pbCompose() {
      const o = this.pbOpt(), parts = {};
      if (o.cards) {
        const cards = await this.socCards(), own = new Set(); try { const s = atob(lsGet(this.CARD_KEY) || ''); for (let i = 0; i < s.length; i++) for (let k = 0; k < 8; k++) if (s.charCodeAt(i) & (1 << k)) own.add((i << 3) + k); } catch (e) {}
        const has = cards.filter(c => own.has(c[0])).length;
        if (has) parts.cards = { own: has, total: cards.length, by: RAR.map(([r, k]) => { const L = cards.filter(c => c[2] === r); return { k, own: L.filter(c => own.has(c[0])).length, total: L.length }; }).filter(x => x.total) };
      }
      if (o.b30) { const b = await this.socB30(); if (b) parts.b30 = { rating: Math.round(b.rating * 100) / 100, list: b.list }; }
      if (o.oshi) { const s = this.socOshi(); if (s && s.name) parts.oshi = s; }
      const me = this.state.me || {};
      return { name: (o.name || lsGet('sekai-b30-name') || me.name || '').slice(0, 24), srv: this.SRV === 'jp' ? 'jp' : 'tw', parts };
    },
    async pbRefresh() { try { const d = await this.pbCompose(); this.setState({ pbPrev: d }); } catch (e) { this.setState({ pbPrev: { parts: {} } }); } },
    async pbPublish() {
      if (this.state.pbBusy) return;
      this.setState({ pbBusy: true, pbMsg: '' });
      try {
        const data = await this.pbCompose();
        if (!Object.keys(data.parts).length) { this.setState({ pbMsg: '勾選的項目都還沒有資料：先到收集率勾持卡、到 B30 勾成績，或設定推角。' }); return; }
        const d = await this.api('/api/pub', { method: 'POST', body: { data }, timeout: 30000 });
        if (!d || !d.pub) throw new Error('公開失敗');   // 回應不是預期的形狀：以前會顯示「已公開」卻沒有網址（或直接丟 TypeError 的英文訊息）
        this.setState({ pbPub: d.pub, pbPrev: data, pbMsg: '已公開。內容是現在的快照，之後改了想更新再按一次。' });
      } catch (e) { this.setState({ pbMsg: ((e && e.data && e.data.message) || (e && e.message) || '公開失敗') }); }
      finally { this.setState({ pbBusy: false }); }
    },
    async pbOff() {
      if (this.state.pbBusy || !confirm('取消公開？網址會立刻失效，之後再公開會是新的網址。')) return;
      this.setState({ pbBusy: true, pbMsg: '' });
      try { await this.api('/api/pub/off', { method: 'POST', body: {}, timeout: 20000 }); this.setState({ pbPub: null, pbMsg: '已取消公開，網址已失效。' }); }
      catch (e) { this.setState({ pbMsg: '取消失敗，請稍後再試。' }); }
      finally { this.setState({ pbBusy: false }); }
    },

    /* ---------- 分享圖（Canvas，自己畫；不放遊戲素材） ---------- */
    socCanvas(title, sub, rows, foot) {
      const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d'), FN = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
      const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#1d2140'); bg.addColorStop(1, '#3a2752');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      /* 角落兩組淡淡的光圈（自己畫的裝飾，不用遊戲素材），不壓到文字 */
      g.fillStyle = '#fff';
      [[W - 60, 90, 260, .07], [W - 150, 230, 120, .05], [70, H - 40, 220, .06], [260, H - 10, 90, .05]].forEach(([x, y, r, a]) => { g.globalAlpha = a; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
      g.globalAlpha = 1;
      const ac = g.createLinearGradient(80, 0, 380, 0); ac.addColorStop(0, '#7fb4f7'); ac.addColorStop(1, '#ff9db4');
      g.fillStyle = ac; g.fillRect(80, 300, 300, 6);
      g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '600 30px ' + FN; g.fillText('PROJECT SEKAI 資源中心', 80, 120);
      g.fillStyle = '#fff'; g.font = '800 72px ' + FN; g.fillText(title, 80, 220);
      g.fillStyle = 'rgba(255,255,255,.75)'; g.font = '500 34px ' + FN; g.fillText(sub, 80, 278);
      let y = 380;
      rows.forEach(r => {
        g.fillStyle = 'rgba(255,255,255,.1)'; this.socRound(g, 80, y, W - 160, 180, 28); g.fill();
        g.fillStyle = 'rgba(255,255,255,.7)'; g.font = '600 32px ' + FN; g.fillText(r.k, 120, y + 62);
        g.fillStyle = '#fff'; g.font = '800 76px ' + FN; g.fillText(r.v, 120, y + 148);
        if (r.s) { g.fillStyle = 'rgba(255,255,255,.65)'; g.font = '500 28px ' + FN; const w = g.measureText(r.s).width; g.fillText(r.s, W - 120 - w, y + 148); }
        y += 210;
      });
      g.fillStyle = 'rgba(255,255,255,.55)'; g.font = '500 26px ' + FN; g.fillText(foot, 80, H - 80);
      return cv;
    },
    socRound(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); },
    async socSave(cv, name) {
      const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      if (!blob) return;
      const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
      if (file && navigator.canShare && navigator.canShare({ files: [file] }) && this.state.mobile) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    },
    async pbImage() {
      const d = this.state.pbPrev || await this.pbCompose(), P = d.parts || {}, rows = [];
      if (P.oshi) rows.push({ k: '推角', v: P.oshi.name });
      if (P.cards) rows.push({ k: '持卡', v: this.n(P.cards.own) + ' 張', s: F('共 {0} 張 · {1}%', this.n(P.cards.total), Math.round(P.cards.own / P.cards.total * 100)) });
      if (P.b30) rows.push({ k: 'Best 30', v: P.b30.rating.toFixed(2), s: F('第 1 名 {0}', P.b30.list[0] ? P.b30.list[0].c.toFixed(1) : '—') });
      if (!rows.length) { this.setState({ pbMsg: '勾選的項目都還沒有資料，畫不出分享圖。' }); return; }
      const cv = this.socCanvas(d.name || '我的 SEKAI', d.srv === 'jp' ? '日服' : '台服', rows, this.state.pbPub && this.state.pbPub.url ? this.state.pbPub.url.replace(/^https:\/\//, '') : 'project-sekai-center.com');
      await this.socSave(cv, 'sekai-profile.png');
    },

    /* ===================== 三、年度回顧 ===================== */
    async yrCompute(year) {
      const y0 = new Date(year, 0, 1).getTime(), y1 = new Date(year + 1, 0, 1).getTime(), jp = this.SRV === 'jp';
      let ev = [];
      try { const m = await import(window.scData(jp ? 'event-info-jp.js' : 'event-info.js')); ev = ((m.EVENT_INFO || {}).ev || []).map(r => ({ id: +r[0], s: +r[5] })); } catch (e) {}
      const inYear = new Set(ev.filter(e => e.s >= y0 && e.s < y1).map(e => e.id));
      const out = { year, items: [], missing: [], src: [] };
      /* Haruki 存檔 */
      let suite = null, up = 0;
      try { const rec = await this.hkSuiteGet(); if (rec && rec.suite) { suite = rec.suite; up = rec.at || 0; } } catch (e) {}
      const ran = new Set(); let pts = 0;
      if (suite) {
        (suite.userEvents || []).forEach(u => { const id = +u.eventId, p = +u.eventPoint || 0; if (inYear.has(id) && p > 0) { ran.add(id); pts += p; } });
        out.src.push(F('Haruki 存檔（{0} 匯入）', up ? new Date(up).toLocaleDateString() : '—'));
      }
      /* 這台裝置記過名次的期數 */
      let local = 0;
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i), m = /^sekai-snap-(jp-)?(\d+)$/.exec(k || ''); if (m && !!m[1] === jp && inYear.has(+m[2])) { let mine = false; try { mine = (JSON.parse(localStorage.getItem(k) || '[]') || []).some(x => Array.isArray(x) && +x[2] > 0); } catch (e) {} if (!mine) continue; if (!ran.has(+m[2])) local++; ran.add(+m[2]); } } } catch (e) {}
      if (local) out.src.push('這台裝置的名次快照');
      if (ran.size) out.items.push({ k: '跑了幾期', v: F('{0} 期', ran.size), s: pts ? F('活動 P 合計 {0}', this.n(pts)) : '' });
      else out.missing.push(suite ? '跑了幾期：這一年的活動在存檔裡沒有分數。' : '跑了幾期：要先在 Haruki 專區匯入存檔，或在這台裝置的排名頁綁定玩家 ID 讓它記名次。');
      /* AP：成績有時間戳才分得出年份 */
      if (suite) {
        const rs = [].concat(suite.userMusicResults || []);
        (suite.userMusics || []).forEach(m => (m.userMusicDifficultyStatuses || []).forEach(st => (st.userMusicResults || []).forEach(r => rs.push(Object.assign({ musicId: m.musicId, musicDifficultyType: st.musicDifficulty || st.musicDifficultyType }, r)))));
        const ts = r => { let v = +(r.updatedAt || r.createdAt || 0); if (v && v < 1e12) v *= 1000; return v; };
        const dated = rs.filter(r => ts(r) > 0);
        if (dated.length) {
          const ap = new Set(), fc = new Set();
          dated.forEach(r => { const t = ts(r); if (t < y0 || t >= y1) return; const k = r.musicId + '_' + (r.musicDifficultyType || r.musicDifficulty); if (r.fullPerfectFlg || r.playResult === 'full_perfect') ap.add(k); if (r.fullComboFlg || r.fullPerfectFlg || r.playResult === 'full_combo' || r.playResult === 'full_perfect') fc.add(k); });
          out.items.push({ k: 'AP 幾首', v: F('{0} 首', ap.size), s: F('FC {0} 首（今年有更新成績的譜面）', fc.size) });
        } else out.missing.push('AP 幾首：Haruki 存檔的成績沒有時間，分不出是哪一年打的。');
      } else out.missing.push('AP 幾首：要先在 Haruki 專區匯入存檔。');
      out.missing.push('抽了幾抽：遊戲的抽卡紀錄不公開，Haruki 存檔也沒有，站上拿不到。');
      const o = this.socOshi(); if (o && o.name) out.oshi = o.name;
      return out;
    },
    async yrOpen() {
      const year = new Date().getFullYear();
      this._yrEl && this._yrEl.remove();
      const el = document.createElement('div'); this._yrEl = el;
      el.className = 'yr-ov'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', F('{0} 年度回顧', year));
      el.innerHTML = '<div class="yr-box"><div class="yr-h"><b></b><button type="button" class="yr-x" aria-label="關閉">×</button></div><div class="yr-body" role="status">計算中…</div></div>';
      el.querySelector('.yr-h b').textContent = F('{0} 年度回顧', year);
      const close = () => { el.remove(); this._yrEl = null; document.removeEventListener('keydown', esc); };
      const esc = e => { if (e.key === 'Escape') close(); };
      el.addEventListener('click', e => { if (e.target === el || e.target.closest('.yr-x')) close(); });
      document.addEventListener('keydown', esc);
      document.body.appendChild(el);
      try { el.querySelector('.yr-x').focus(); } catch (e) {}
      const r = await this.yrCompute(year);
      const body = el.querySelector('.yr-body'); body.textContent = '';
      const add = (tag, cls, txt) => { const x = document.createElement(tag); if (cls) x.className = cls; if (txt != null) x.textContent = txt; return x; };
      if (!r.items.length) body.appendChild(add('p', 'yr-empty', '這一年還沒有可以統計的資料。'));
      r.items.forEach(it => { const c = add('div', 'yr-stat'); c.appendChild(add('span', 'yr-k', it.k)); c.appendChild(add('b', 'yr-v', it.v)); if (it.s) c.appendChild(add('span', 'yr-s', it.s)); body.appendChild(c); });
      if (r.oshi) { const c = add('div', 'yr-stat'); c.appendChild(add('span', 'yr-k', '推角')); c.appendChild(add('b', 'yr-v', r.oshi)); body.appendChild(c); }
      if (r.src.length) body.appendChild(add('p', 'yr-note', '資料來源：' + r.src.join('、')));
      if (r.missing.length) { const d = add('details', 'yr-miss'); d.appendChild(add('summary', '', F('沒有顯示的項目（{0}）', r.missing.length))); r.missing.forEach(t => d.appendChild(add('p', '', t))); body.appendChild(d); }
      const acts = add('div', 'yr-acts');
      if (r.items.length) {
        const b = add('button', 'yr-btn', '存成分享圖'); b.type = 'button';
        b.onclick = () => this.socSave(this.socCanvas(F('{0} 年度回顧', year), (this.SRV === 'jp' ? '日服' : '台服') + (r.oshi ? ' ' + F('· 推角 {0}', r.oshi) : ''), r.items, 'project-sekai-center.com'), 'sekai-' + year + '.png');
        acts.appendChild(b);
      }
      const h = add('button', 'yr-btn ghost', '到 Haruki 專區匯入'); h.type = 'button'; h.onclick = () => { close(); this.go('haruki'); };
      if (!r.src.some(x => /Haruki/.test(x))) acts.appendChild(h);
      body.appendChild(acts);
    },

    /* ===================== 「我的帳號」三張卡的值 ===================== */
    socVals(s) {
      const auto = this.syncAuto(), bak = lsJson(BAK, null), P = s.pbPub, o = this.pbOpt(), pv = s.pbPrev, pp = (pv && pv.parts) || {};
      const chip = (k, on, n, d) => ({ k, on, n, d });
      return {
        syAuto: auto, syAutoTxt: auto ? '自動同步：開' : '自動同步：關',
        syState: s.syBusy ? '同步中…' : s.syErr ? F('上次同步失敗：{0}', s.syErr) : s.syLast ? F('上次同步：{0}', this.ago ? this.ago(s.syLast) : new Date(s.syLast).toLocaleTimeString()) : (auto ? '登入後會自動同步' : '這台裝置不自動同步'),
        syHasBak: !!(bak && bak.v && Object.keys(bak.v).length), syBakTxt: F('還原這台裝置原本的設定（{0} 項）', bak && bak.v ? Object.keys(bak.v).length : 0),
        onSyAuto: () => { const on = !auto; lsSet(SYNC_ON, on ? null : '0'); this.setState({ syV: Date.now(), acSyncMsg: on ? '已開啟自動同步。' : '已關閉這台裝置的自動同步；仍可手動上傳或載入。' }); if (on) this.syncNow({ msg: 1 }).catch(() => {}); },
        onSyUp: () => this.syncForceUp().catch(e => this.setState({ acSyncMsg: '上傳失敗：' + ((e && e.message) || '') })),
        onSyNow: () => this.syncNow({ msg: 1 }).catch(e => this.setState({ acSyncMsg: '同步失敗：' + ((e && e.message) || '') })),
        onSyRestore: () => { if (confirm('把這台裝置被雲端換掉的設定還原回來？還原後會再同步到雲端。')) this.syncRestore(); },

        pbOn: !!P, pbOff: !P, pbBadge: P ? '已公開' : '未公開', pbUrl: (P && P.url) || '', pbBusy: !!s.pbBusy, pbMsg: s.pbMsg || '',
        pbWhen: P && P.updated_at ? F('最後更新：{0}', this.ago ? this.ago(P.updated_at * 1000) : '') : '',
        pbName: o.name, pbNamePh: (lsGet('sekai-b30-name') || (s.me && s.me.name) || '顯示名稱'),
        pbOpts: [
          chip('cards', o.cards, '持卡', pv ? (pp.cards ? F('{0} / {1} 張', this.n(pp.cards.own), this.n(pp.cards.total)) : '還沒勾持卡') : ''),
          chip('b30', o.b30, 'B30', pv ? (pp.b30 ? F('rating {0}', pp.b30.rating.toFixed(2)) : '還沒勾成績') : ''),
          chip('oshi', o.oshi, '推角', pv ? (pp.oshi ? pp.oshi.name : '還沒設定推角') : ''),
        ],
        pbBtn: s.pbBusy ? '處理中…' : P ? '更新公開內容' : '公開我的個人頁',
        onPbOpt: e => { const k = e.currentTarget.dataset.k, cur = this.pbOpt(); cur[k] = !cur[k]; try { localStorage.setItem(PB_OPT, JSON.stringify(cur)); } catch (er) {} this.setState({ pbV: Date.now() }); this.pbRefresh(); },
        onPbName: e => { const cur = this.pbOpt(); cur.name = String(e.currentTarget.value || '').slice(0, 24); try { localStorage.setItem(PB_OPT, JSON.stringify(cur)); } catch (er) {} this.setState({ pbV: Date.now() }); },
        onPbPublish: () => this.pbPublish(),
        onPbOffBtn: () => this.pbOff(),
        onPbCopy: () => this._share ? this._share({ url: P && P.url, title: '我的 SEKAI 個人頁' }, '已複製個人頁連結') : null,
        onPbImg: () => this.pbImage(),
        onYrOpen: () => this.yrOpen(),
      };
    },
  };
}
