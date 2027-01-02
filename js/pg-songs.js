/* ---------- 頁面模組：歌曲清單與歌曲詳情的附加功能（page=songs；歌曲詳情的 templates/song-more.html 也靠它） ----------
   做法見 js/app.js 的 PM／loadPm：載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。
   · 常用篩選：把目前的搜尋、團體、伺服器、難度、等級／定數範圍與排序存成幾組（最多 8 組，存在這台瀏覽器），一鍵套回
   · 練習清單：想練的譜面（鍵跟 B30 一樣：難度首字母＋曲目 id，例 m123），B30 推薦、星圖框選、歌曲詳情都能加；
     歌曲清單可以只看練習清單裡的歌
   · 英文介面：曲名旁邊加英文服官方曲名，英文服還沒有的用讀音轉的羅馬拼音（data/song-en.js）
   · 歌曲詳情：同作曲家、同團的其他歌；各伺服器收錄（台服／日服上線日、APPEND）與 BPM 變化；
     社群指法攻略：Sbotga/strategies（MIT 授權）的 meta.json，開詳情時才抓，只放連結（圖片不存到本站） */
const PK = 'sekai-song-presets', RK = 'sekai-practice', MAX_PRE = 8;
const KEYS = ['sq', 'su', 'sv', 'ssort', 'sdf', 'slv0', 'slv1', 'sc0', 'sc1', 'smv', 'sor', 'sul', 'syr', 'sch'];
const DEF = { sq: '', su: 'all', sv: 'all', ssort: 'id', sdf: 'all', slv0: '', slv1: '', sc0: '', sc1: '', smv: '', sor: '', sul: '', syr: '', sch: '' };
/* 歌曲屬性（data/song-attr.js，tools/build-songs-index.py 產生）：第 1 碼 MV 位元（1 3D、2 2D、4 原曲 MV、8 靜態圖）、第 2 碼書き下ろし、第 3 碼解鎖方式、其後演唱角色 a–z。
   音符組成（data/note-types.js，tools/build-note-types.mjs 產生）："一般.關鍵.滑鍵.軌跡.長條|…"，依 easy…append。兩份都是第一次用到才載 */
const AT = { v: null, p: null }, NT = { v: null, p: null };
/* AP 難易度表的逐譜評價（data/ap-notes.js，tools/build-b30.py 產生；開歌曲詳情才載）。
   ギミック標記與六項參數的說明照表上「ギミックパラメータ表記詳細」分頁的定義寫成中文；短評（ひとこと）是作者原文，不翻譯 */
const AP = { v: null, p: null };
const AP_G = { 'ソ': 'ソフラン：譜面中途捲動速度會變（含擬似停止）', '敷': '長條按著的部分上面疊著其他音符', '交': '有需要雙手交叉、沒有引導的換手配置', '多': '同時出現很多個要判定的音符', '終': '有長條終點（APPEND 才標）' };
const AP_P = { '地': '地力：單手負擔大的 Tap 配置有多少', '鍵': '鍵盤地力（數字後的 \' 是最多 5 鍵、* 是 6 鍵）', '密': '密度', '瞬': '瞬間火力：局部難度與需要的手速、耐力', '究': '研究：很難看到就照按，要熟悉配置或節奏', '終': '終點：長條終點的多寡與難纏程度', '拘': '拘束：鍵盤配置裡長條與拘束配置有多少', '技': '技術：Flick、瞄準、長條中繼點與不規則節奏' };
const AP_MV = { 1: ['up', '↑ 上調'], '-1': ['down', '↓ 下調'], 2: ['up', '↑ 等級上移'], '-2': ['down', '↓ 等級下移'] };
const MV_F = [['3d', '3D MV', 1], ['2d', '2D MV', 2], ['orig', '原曲 MV', 4], ['none', '無 MV', 0]];
const OR_F = [['w', '原創新曲'], ['c', '翻唱既有曲']];
const UL_F = [['i', '初始'], ['s', '唱片行交換'], ['g', '領取禮物'], ['t', '主線劇情'], ['x', '無法取得']];
const CH_S = '一歌|咲希|穗波|志步|實乃理|遙|愛莉|雫|心羽|杏|彰人|冬彌|司|笑夢|寧寧|類|奏|真冬|繪名|瑞希|未來|鈴|連|流歌|MEIKO|KAITO'.split('|');
const NT_T = [['一般', '#4aa8ff'], ['關鍵', '#e9a92c'], ['滑鍵', '#ee5a82'], ['軌跡', '#8f74ec'], ['長條', '#2fb98c']];
const SORT_N = { new: '最新加入', master: 'MASTER 高→低', masterAsc: 'MASTER 低→高', append: 'APPEND 高→低', appendAsc: 'APPEND 低→高', mc: '定數 高→低', mcAsc: '定數 低→高', bpm: 'BPM 高→低', bpmAsc: 'BPM 低→高', len: '歌長 長→短', lenAsc: '歌長 短→長' };
const ld = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return Array.isArray(v) ? v : d; } catch (e) { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
/* 作曲家欄常是「A × B」「A/B」：拆開來比，合作曲也找得到各自的歌 */
const cpOf = c => String(c || '').split(/\s*(?:×|&|＆|\/|／|、|,|，|feat\.?)\s*/i).map(x => x.trim()).filter(x => x && x !== '-' && x !== '—');
/* 社群指法攻略：github.com/Sbotga/strategies（MIT）。總表列出有攻略的曲目 id，各曲的 {id}/meta.json 依難度列出整首與分段攻略 */
const ST_ROOT = 'https://raw.githubusercontent.com/Sbotga/strategies/refs/heads/main/', ST_REPO = 'https://github.com/Sbotga/strategies';
const ST = { ids: null, p: null, by: {} };
const ST_DF = [['append', 'APPEND', 'A'], ['master', 'MASTER', 'M'], ['expert', 'EXPERT', 'X'], ['hard', 'HARD', 'H'], ['normal', 'NORMAL', 'N'], ['easy', 'EASY', 'E']];   // 難度色用全站的 DIFF_COLOR
/* 上線日：台服以 UTC+8、日服以 UTC+9 取日期（跟 tools/build-song-meta.py 一樣，零點上架的歌用 UTC 會早一天） */
const ymd = (ms, h) => { const d = new Date(ms + h * 3600000); return d.getUTCFullYear() + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + String(d.getUTCDate()).padStart(2, '0'); };
/* 樣式在 css/polish.css（「歌曲清單與歌曲詳情的附加功能」那段；以前在這裡注入 <style>，搬出去模組才不超過預算） */

export function pgSongsMembers() {
  return {
    /* 歌曲屬性與音符組成：第一次用到才載，載好重畫（sgPv 也在歌曲清單篩選的快取鍵裡） */
    sgData(o, f, k) {
      if (!o.v && !o.p) o.p = import(window.scData(f)).then(m => { o.v = m[k] || {}; this._fsKey = null; this.setState({ sgPv: (this.state.sgPv || 0) + 1 }); }).catch(() => { o.p = null; });
      return o.v;
    },
    sgAttr(id) { const A = this.sgData(AT, 'song-attr.js', 'SONG_ATTR'); return A ? A[id] || '' : null; },
    /* 歌曲清單的 MV／原創／解鎖方式／上線年份／演唱角色篩選；屬性表還沒載好時先不篩（載好會重算） */
    sgAttrFilter(list, s) {
      if (!(s.smv || s.sor || s.sul || s.syr || s.sch)) return list;
      const jp = this.SRV === 'jp', pub = x => jp ? (x.jp ? x.published : x.jpp) : x.published;
      const yr = +s.syr || 0, chs = String(s.sch || '').split(',').filter(Boolean).map(c => String.fromCharCode(96 + +c));
      const need = s.smv || s.sor || s.sul || chs.length, A = need ? this.sgData(AT, 'song-attr.js', 'SONG_ATTR') : {};
      if (!A) return list;
      const mv = MV_F.find(m => m[0] === s.smv);
      return list.filter(x => {
        if (yr) { const t = pub(x); if (!t || new Date(t + (jp ? 9 : 8) * 3600000).getUTCFullYear() !== yr) return false; }
        if (!need) return true;
        const a = A[x.id]; if (!a) return false;
        const m = parseInt(a.charAt(0), 16) || 0;
        if (mv && (mv[2] ? !(m & mv[2]) : (m & 7))) return false;
        if (s.sor && a.charAt(1) !== (s.sor === 'w' ? '1' : '0')) return false;
        if (s.sul && a.charAt(2) !== s.sul) return false;
        for (let i = 0; i < chs.length; i++) if (a.indexOf(chs[i], 3) < 0) return false;
        return true;
      });
    },
    sgFxVals(s) {
      const ch = String(s.sch || '').split(',').filter(Boolean);
      const jp = this.SRV === 'jp', ys = {}, lg = s.lang, tr = x => this._introTr ? this._introTr(x) : x;   // 角色名先在這裡譯好、模板標 translate=no（「類」單字會被當成「種類」）
      (s.songs || []).forEach(x => { const t = jp ? (x.jp ? x.published : x.jpp) : x.published; if (t) ys[new Date(t + (jp ? 9 : 8) * 3600000).getUTCFullYear()] = 1; });
      const opt = (k, L) => L.map(o => ({ k, v: o[0], n: o[1], on: String(String(s[k] || '') === String(o[0])) }));
      const U = this.UNITS || {}, uc = i => (U[['ln', 'mmj', 'vbs', 'wxs', 'n25', 'vs'][Math.min(5, (i - 1) >> 2)]] || {}).c || 'var(--border)';
      // 桌機：這幾排收在「更多篩選」，有套用時自動展開（按過就照按的）；手機的篩選面板照舊全部攤開
      const xn = ['smv', 'sor', 'sul', 'syr'].filter(k => s[k]).length + (ch.length ? 1 : 0), xf = s.sgXf == null ? xn > 0 : !!s.sgXf;
      return {
        sgXf: String(xf), sgXfCls: xf ? 'on' : '', sgXfLabel: (xf ? '收合篩選' : '更多篩選') + (xn ? '（已套用 ' + xn + ' 項）' : '') + (xf ? ' ▴' : ' ▾'),
        onSgXf: () => this.setState({ sgXf: !xf }),
        sgFxMv: opt('smv', MV_F), sgFxOr: opt('sor', OR_F), sgFxUl: opt('sul', UL_F),
        sgFxYr: opt('syr', Object.keys(ys).sort().map(y => [y, y])),
        sgFxCh: CH_S.map((n, i) => ({ v: String(i + 1), n: n === '類' && lg !== 'zh-TW' ? (lg === 'en' ? 'Rui' : n) : tr(n), c: uc(i + 1), on: String(ch.includes(String(i + 1))) })),
        sgFxChN: ch.length > 1 ? tr('選了 {0} 位：只列出這幾位都有演唱的歌').replace('{0}', ch.length) : '',
        onSgF: e => { const d = e.currentTarget.dataset; this._fsKey = null; this.setState({ [d.k]: String(this.state[d.k] || '') === d.v ? '' : d.v, sp: 1 }); },
        onSgCh: e => {
          const v = e.currentTarget.dataset.v, L = String(this.state.sch || '').split(',').filter(Boolean), i = L.indexOf(v);
          if (i >= 0) L.splice(i, 1); else L.push(v);
          this._fsKey = null; this.setState({ sch: L.sort((a, b) => a - b).join(','), sp: 1 });
        },
      };
    },
    /* 歌曲詳情「音符組成」：各難度一般／關鍵／滑鍵／軌跡／長條的比例長條＋數字；沒有資料的難度不畫，整首都沒有就整塊不顯示 */
    sgNtVals(s) {
      const x = s.songId && (s.songs || []).find(y => y.id === s.songId); if (!x) return null;
      const N = this.sgData(NT, 'note-types.js', 'NOTE_TYPES'); if (!N) return null;
      const parts = String(N[x.id] || '').split('|'), DC = this.DIFF_COLOR || {}, rows = [], NT_D = ST_DF.slice().reverse();
      NT_D.forEach((d, i) => {
        const a = (parts[i] || '').split('.').map(Number); if (a.length !== 5 || a.some(isNaN)) return;
        const tot = a.reduce((p, q) => p + q, 0); if (!tot) return;
        rows.push({ n: d[1], c: DC[d[2]] || 'var(--border)', tip: d[1] + ' · ' + tot + ' Notes',
          segs: a.map((v, j) => ({ w: (v / tot * 100).toFixed(2) + '%', c: NT_T[j][1], n: NT_T[j][0], v })).filter(g => g.v > 0) });
      });
      if (!rows.length) return null;
      const lvs = x.lv || {}, miss = NT_D.some((d, i) => lvs[d[0]] != null && !(parts[i] || ''));
      return { rows, lg: NT_T.map(t => ({ n: t[0], c: t[1] })), miss: miss ? '部分難度還沒有音符組成資料' : '' };
    },
    /* 歌曲詳情「AP 難易度表的評價」：MASTER／APPEND 各一張小卡，定數（作者的寫法）、比上一版升降、六項參數長條、ギミック、BPM／演奏時間、短評；
       最後一行是出處（表名＋連結＋製作者，作者要求參照時三樣都標）。資料沒載到或這首沒收錄就整塊不顯示 */
    sgApVals(s) {
      const x = s.songId && (s.songs || []).find(y => y.id === s.songId); if (!x) return null;
      const N = this.sgData(AP, 'ap-notes.js', 'AP_NOTES'); if (!N || !N.n) return null;
      const DC = this.DIFF_COLOR || {}, CM = s.constsMeta || {}, rows = [], en = s.lang === 'en';
      /* 副標與提示先各自翻好再接起來：值裡有 ♯、+ 時整行比對會對不上詞典（「上一版 32.9♯ · 表上等級 32+」英日文介面整行留中文） */
      [['master', 'MASTER', 'M'], ['append', 'APPEND', 'A']].forEach(d => {
        const k = x.id + ':' + d[0], o = N.n[k]; if (!o) return;
        const cv = s.consts && s.consts[k], lab = (CM.lab || {})[k] || (cv != null ? this.cst1(cv) : ''), P = (N.P || {})[d[0]] || [];
        const ps = (o.r || []).map((v, i) => { const pn = P[i] || ['', 5], num = parseFloat(v) || 0; const over = num > pn[1];   // 瞬、技偶爾比一般上限多給一級（6 / 5）：長條加框、提示寫明，不寫成「6 / 5」
          const bits = [over ? this.fmt(this.tl('{0}，超過一般上限 {1}'), v, pn[1]) : v + ' / ' + pn[1], /↑/.test(v) ? this.tl('這一版上調') : /↓/.test(v) ? this.tl('這一版下調') : ''].filter(Boolean);
          return { n: pn[0], v: String(v), o: over ? '1' : '', w: Math.max(0, Math.min(100, num / (pn[1] || 5) * 100)).toFixed(0) + '%', tip: this.tl(AP_P[pn[0]] || pn[0]) + (en ? ' (' : '（') + bits.join(en ? ', ' : '，') + (en ? ')' : '）') }; });
        const mv = AP_MV[o.m] || null, lg = /^~v\d+/.test(o.a || '');
        rows.push({ n: d[1], c: DC[d[2]] || 'var(--border)', lab, mv: mv ? mv[1] : '', dir: mv ? mv[0] : '',
          sub: [o.o && (o.m || o.o !== lab) ? this.fmt(this.tl('上一版 {0}'), this.apDs() ? o.o : o.o.replace(/\uD834\uDD2A/g, '♯♯')) : '', o.ol ? this.fmt(this.tl('表上等級 {0}'), o.ol) : '', lg ? this.fmt(this.tl('Legacy：定數是 {0} 時的值'), o.a.slice(1)) : o.a || ''].filter(Boolean).join(s.lang === 'ja' ? '・' : ' · '),
          ps, hasPs: ps.length > 0, psTip: ps.map(q => q.n + ' ' + q.v).join('、') + (o.s != null ? '，合計 ' + o.s : ''),
          gm: String(o.g || '').split('').map(g => ({ n: g, tip: AP_G[g] || g })), hasGm: !!o.g,
          meta: [o.s != null ? '參數合計 ' + o.s : '', o.b ? 'BPM ' + o.b : '', o.h ? '跳拍 ' + o.h : '', o.t ? '演奏時間 ' + o.t : ''].filter(Boolean).join(' · '), k: o.k || '' });
      });
      if (!rows.length) return null;
      return { rows, src: N.source || '', url: /^https:\/\/docs\.google\.com\//.test(N.url || '') ? N.url : '', by: (en ? ' ' : '') + this.fmt(this.tl('（製作：{0}）'), N.author || '腐食').trim(), note: '參數是同一個等級裡的相對評價，短評是製作者的原文。' };
    },
    sgPresetList() { return ld(PK, []).filter(p => p && p.f && typeof p.n === 'string').slice(0, MAX_PRE); },
    /* 練習清單：['m123', 'a45', …]（B30、星圖共用 localStorage sekai-practice） */
    sgPracList() { return ld(RK, []).filter(k => /^[mae]\d+$/.test(k)); },
    sgPracIds() { return new Set(this.sgPracList().map(k => +k.slice(1))); },
    sgPracToggle(key) {
      const L = this.sgPracList(), i = L.indexOf(key);
      if (i >= 0) L.splice(i, 1); else L.unshift(key);
      put(RK, L.slice(0, 300)); this._fsKey = null;
      this.setState({ sgPv: (this.state.sgPv || 0) + 1 });
      return i < 0;
    },
    /* 英文介面的副標：官方英文名；英文服還沒有的回羅馬拼音（r=1）。資料第一次用到才載 */
    sgEn(x) {
      if (!x || this.state.lang !== 'en') return null;
      if (!this._sgEnP) this._sgEnP = import(window.scData('song-en.js')).then(m => { this._sgEn = m.SONG_EN || {}; this.setState({ sgPv: (this.state.sgPv || 0) + 1 }); }).catch(() => { this._sgEnP = null; });
      const v = this._sgEn && this._sgEn[x.id];
      return v ? (v.charAt(0) === '~' ? { t: v.slice(1), r: 1 } : { t: v, r: 0 }) : null;
    },
    /* 社群指法攻略：先抓總表（哪些曲目有），有這首才抓它的 meta.json；抓不到就整塊不顯示 */
    sgStrat(id) {
      const bump = () => this.setState({ sgPv: (this.state.sgPv || 0) + 1 });
      const get = u => (this.fetchT ? this.fetchT(u, {}, 15000) : fetch(u)).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
      if (!ST.ids) {
        if (!ST.p) ST.p = get(ST_ROOT + 'meta.json').then(m => { ST.ids = new Set((m && m.exists || []).map(Number)); bump(); }).catch(() => { ST.ids = new Set(); });
        return null;
      }
      if (!ST.ids.has(id)) return null;
      const v = ST.by[id];
      if (v === undefined) { ST.by[id] = 0; get(ST_ROOT + id + '/meta.json').then(m => { ST.by[id] = m && typeof m === 'object' ? m : null; bump(); }).catch(() => { ST.by[id] = null; }); return null; }
      if (!v) return null;
      const url = p => ST_ROOT + id + '/' + String(p || '').split('/').map(encodeURIComponent).join('/');
      const sub = (o, ex) => [ex || '', o.fingers ? o.fingers + ' 指' : ''].filter(Boolean).join(' · ');   // 作者名另放（英文名不進翻譯）
      const out = [];
      ST_DF.forEach(([k, n, c]) => {
        const d = v[k]; if (!d || typeof d !== 'object') return;
        const items = [];
        (Array.isArray(d.strats) ? d.strats : []).forEach(o => { if (o && o.path) items.push({ t: o.title || '整首譜面', sub: sub(o), au: String(o.author || ''), href: url(o.path), tip: o.description || '' }); });
        const secs = d.sections && typeof d.sections === 'object' ? d.sections : {};
        Object.keys(secs).forEach(sn => {
          const sec = secs[sn] || {}, ms = sec.start_measure != null ? (sec.end_measure != null && sec.end_measure !== sec.start_measure ? '第 ' + sec.start_measure + '–' + sec.end_measure + ' 小節' : '第 ' + sec.start_measure + ' 小節') : '';
          (Array.isArray(sec.strategies) ? sec.strategies : []).forEach(o => { if (o && o.path) items.push({ t: sn + (o.title ? ': ' + o.title : ''), sub: sub(o, ms), au: String(o.author || ''), href: url(o.path), tip: o.description || '' }); });
        });
        if (items.length) out.push({ n, c: (this.DIFF_COLOR || {})[c] || 'var(--border)', items: items.slice(0, 24) });
      });
      return out.length ? out : null;
    },
    /* 歌曲詳情「資料」：各伺服器收錄（台服／日服上線日、APPEND 兩服的等級）與 BPM 變化 */
    sgAvVals(s) {
      const x = s.songId && (s.songs || []).find(y => y.id === s.songId); if (!x) return null;
      const now = Date.now(), rows = [], lv = x.lv || {};
      rows.push({ l: '台服', v: x.jp ? '尚未實裝' : !x.published ? '已收錄' : x.published > now ? '預定 ' + ymd(x.published, 8) + ' 上線' : '已收錄（' + ymd(x.published, 8) + ' 上線）' });
      const jpAt = x.jp ? x.published : x.jpp;
      rows.push({ l: '日服', v: jpAt ? (jpAt > now ? '預定 ' + ymd(jpAt, 9) + ' 上線' : '已收錄（' + ymd(jpAt, 9) + ' 上線）') : x.jp ? '已收錄' : '日服資料沒有這首（台服獨佔或已下架）' });
      const aTw = x.jp || x.apJp ? null : lv.append, aJp = x.jp ? lv.append : x.jpa;
      if (aTw || aJp) rows.push({ l: 'APPEND', v: [aTw ? '台服 Lv' + aTw : '台服尚未實裝', aJp ? '日服 Lv' + (this._olv ? this._olv.get(x.id, 'append', aJp) : aJp) : '日服沒有'].join(' · ') });
      const b = s.songBpm && s.songBpm[x.id];
      if (b && Array.isArray(b[4]) && b[4].length > 1) rows.push({ l: 'BPM 變速', v: b[4].join(' → ') });
      const at = this.sgAttr(x.id);
      if (at) {
        rows.push({ l: '歌曲類別', v: at.charAt(1) === '1' ? '原創新曲（為本作新寫）' : '翻唱既有曲' });
        rows.push({ l: '解鎖方式', v: (UL_F.find(u => u[0] === at.charAt(2)) || [0, '其他'])[1] });
      }
      return { rows: rows.map((r, i, a) => Object.assign(r, { col: i === a.length - 1 && a.length % 2 ? '1/-1' : 'auto' })) };
    },
    sgSummary(f) {
      const U = this.UNITS || {};
      return [f.su && f.su !== 'all' ? (U[f.su] ? U[f.su].n : f.su) : '', f.sv === 'tw' ? '台服' : f.sv === 'jp' ? '日服限定' : '',
        f.sdf && f.sdf !== 'all' ? f.sdf.toUpperCase() : '', f.slv0 || f.slv1 ? 'Lv' + (f.slv0 || '1') + '–' + (f.slv1 || '∞') : '',
        f.sc0 || f.sc1 ? '定數 {0}–{1}'.replace('{0}', f.sc0 || '0').replace('{1}', f.sc1 || '∞') : '', f.sq ? '「' + f.sq + '」' : '', SORT_N[f.ssort] || ''].filter(Boolean).join(' · ');
    },
    sgVals(s) {
      const pres = this.sgPresetList(), cur = {}; KEYS.forEach(k => { cur[k] = s[k] == null ? DEF[k] : String(s[k]); });
      const same = f => KEYS.every(k => String(f[k] == null ? DEF[k] : f[k]) === String(cur[k]));
      const prac = this.sgPracList();
      return {
        sgOn: true,
        sgPresets: pres.map((p, i) => ({ i, n: p.n, tip: this.sgSummary(p.f) || '全部歌曲', on: String(same(p.f)) })),
        sgCanSave: pres.length < MAX_PRE,
        sgPracOn: String(!!s.spr), sgPracN: prac.length ? String(prac.length) : '',
        onSgPreset: e => { const p = this.sgPresetList()[+e.currentTarget.dataset.i]; if (!p) return; const patch = { sp: 1 }; KEYS.forEach(k => { patch[k] = p.f[k] == null ? DEF[k] : p.f[k]; }); this.setState(patch); },
        onSgPresetDel: e => {
          const L = this.sgPresetList(), i = +e.currentTarget.dataset.i, p = L[i]; if (!p) return;
          if (!confirm('刪除常用篩選「{0}」？'.replace('{0}', p.n))) return;
          L.splice(i, 1); put(PK, L); this.setState({ sgPv: (this.state.sgPv || 0) + 1 });
        },
        onSgPresetSave: () => {
          const L = this.sgPresetList();
          if (L.length >= MAX_PRE) { this._toast && this._toast('最多存 {0} 組常用篩選，先刪掉一組'.replace('{0}', MAX_PRE), 2600); return; }
          const f = {}; KEYS.forEach(k => { if (String(cur[k]) !== String(DEF[k])) f[k] = cur[k]; });
          if (!Object.keys(f).length) { this._toast && this._toast('目前沒有任何篩選：先選團體、難度或等級再存', 2600); return; }
          if (L.some(p => same(p.f))) { this._toast && this._toast('這組篩選已經存過了', 2000); return; }
          let n = prompt('幫這組篩選取個名字（例：MASTER 30 以上、Leo/need 新歌）', this.sgSummary(f).slice(0, 24));
          if (n == null) return; n = n.trim().slice(0, 24) || this.sgSummary(f).slice(0, 24) || '常用篩選';
          L.push({ n, f }); if (!put(PK, L)) return;
          this.setState({ sgPv: (this.state.sgPv || 0) + 1 }); this._toast && this._toast('已存成常用篩選「{0}」'.replace('{0}', n), 2200);
        },
        onSgPrac: () => {
          if (!s.spr && !this.sgPracList().length) { this._toast && this._toast('練習清單是空的：在歌曲詳情、B30 推薦或星圖框選加入想練的譜面', 3200); return; }
          this._fsKey = null; this.setState({ spr: !s.spr, sp: 1 });
        },
        sgMore: this.sgMoreVals(s), sgAv: this.sgAvVals(s), sgNt: s.songId ? this.sgNtVals(s) : null, sgAp: s.songId ? this.sgApVals(s) : null, ...(s.page === 'songs' ? this.sgFxVals(s) : {}),
        onSgPracSong: e => { const on = this.sgPracToggle('m' + e.currentTarget.dataset.id); this._toast && this._toast(on ? '已把 MASTER 譜加入練習清單' : '已從練習清單移除', 2000); },
      };
    },
    /* 歌曲詳情：同作曲家、同團的其他歌（各最多 12 首；同團依發行時間跟這首最近的排前面） */
    sgMoreVals(s) {
      const x = s.songId && (s.songs || []).find(y => y.id === s.songId); if (!x) return null;
      const all = (s.songs || []).filter(y => y.id !== x.id), ASSET = this.ASSET;
      const jk = y => y.jkt ? (/^(https?:|data:)/.test(y.jkt) ? y.jkt : ASSET + '/thumbnail/music_jacket/' + y.jkt + '.webp') : '';
      const item = y => ({ id: y.id, t: this.songName(y), jk: jk(y), tip: this.songName(y) + (y.composer ? ' · ' + y.composer : '') });
      const cps = cpOf(x.composer);
      const comp = cps.length ? all.filter(y => cpOf(y.composer).some(c => cps.includes(c))).sort((a, b) => (b.published || 0) - (a.published || 0)) : [];
      const u = (x.units || []).find(v => v !== 'vs') || (x.units || [])[0] || '';
      const t0 = x.published || 0;
      const unit = u ? all.filter(y => (y.units || []).includes(u)).sort((a, b) => Math.abs((a.published || 0) - t0) - Math.abs((b.published || 0) - t0)) : [];
      const U = (this.UNITS || {})[u];
      const pk = 'm' + x.id, on = this.sgPracList().includes(pk);
      return {
        compOn: comp.length > 0, comp: comp.slice(0, 12).map(item), compName: cps.join(' × '), compN: comp.length > 12 ? '共 ' + comp.length + ' 首' : '',
        compPatch: JSON.stringify({ sq: cps[0] || '', su: 'all', sv: 'all', sdf: 'all', slv0: '', slv1: '', sc0: '', sc1: '', sp: 1 }),
        unitOn: unit.length > 0, unit: unit.slice(0, 12).map(item), unitName: U ? U.n : u, unitN: unit.length > 12 ? '共 ' + unit.length + ' 首' : '',
        unitPatch: JSON.stringify({ su: u, sq: '', sv: 'all', sp: 1 }),
        pracOn: String(on), pracLbl: on ? '已在練習清單（按一下移除）' : '把 MASTER 譜加入練習清單', id: x.id, hasMaster: x.lv && x.lv.master != null,
        ...(() => { const st = this.sgStrat(x.id); return { stOn: !!st, st: st || [], stRepo: ST_REPO + '/tree/main/' + x.id }; })(),
      };
    },
  };
}
