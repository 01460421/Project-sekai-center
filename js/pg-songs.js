/* ---------- 頁面模組：歌曲清單與歌曲詳情的附加功能（page=songs；歌曲詳情的 templates/song-more.html 也靠它） ----------
   做法見 js/app.js 的 PM／loadPm：載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。
   · 常用篩選：把目前的搜尋、團體、伺服器、難度、等級／定數範圍與排序存成幾組（最多 8 組，存在這台瀏覽器），一鍵套回
   · 練習清單：想練的譜面（鍵跟 B30 一樣：難度首字母＋曲目 id，例 m123），B30 推薦、星圖框選、歌曲詳情都能加；
     歌曲清單可以只看練習清單裡的歌
   · 英文介面：曲名旁邊加英文服官方曲名，英文服還沒有的用讀音轉的羅馬拼音（data/song-en.js）
   · 歌曲詳情：同作曲家、同團的其他歌；各伺服器收錄（台服／日服上線日、APPEND）與 BPM 變化；
     社群指法攻略：Sbotga/strategies（MIT 授權）的 meta.json，開詳情時才抓，只放連結（圖片不存到本站） */
const PK = 'sekai-song-presets', RK = 'sekai-practice', MAX_PRE = 8;
const KEYS = ['sq', 'su', 'sv', 'ssort', 'sdf', 'slv0', 'slv1', 'sc0', 'sc1'];
const DEF = { sq: '', su: 'all', sv: 'all', ssort: 'id', sdf: 'all', slv0: '', slv1: '', sc0: '', sc1: '' };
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
const CSS = `.sg-pre{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:0 0 12px;font-size:12px;font-weight:700;color:var(--text-2)}
.sg-pre>b{font-size:12px;color:var(--text-3);margin-right:2px}
.sg-pc{display:inline-flex;align-items:stretch;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);overflow:hidden}
.sg-pc button{min-height:34px;border:0;background:none;color:var(--text-2);font:inherit;cursor:pointer;padding:4px 6px 4px 12px;max-width:16em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sg-pc button[aria-pressed="true"]{background:var(--cta);color:#fff}
.sg-pc button.x{padding:4px 10px 4px 6px;color:var(--text-3);font-size:11px}
.sg-pc button[aria-pressed="true"]+button.x{background:var(--cta);color:#fff}
.sg-pre .sg-b{min-height:34px;padding:4px 12px;border:1px dashed var(--border-2,var(--border));border-radius:var(--r-pill);background:none;color:var(--text-2);font:inherit;cursor:pointer;white-space:nowrap}
.sg-pre .sg-b[aria-pressed="true"]{border-style:solid;background:var(--cta);border-color:var(--cta);color:#fff}
.sg-en{display:block;font-size:12px;color:var(--text-2);font-style:normal}
.sg-en i{font-style:normal;font-size:10px;font-weight:800;letter-spacing:.4px;color:var(--text-3);margin-right:4px}
.sg-more{margin:12px 0 4px}
.sg-more h4{display:flex;align-items:baseline;gap:8px;margin:12px 0 6px;font-size:13px;font-weight:800;color:var(--ink)}
.sg-more h4 button{margin-left:auto;border:0;background:none;color:var(--accent-deep,var(--accent));font:inherit;font-size:12px;font-weight:700;cursor:pointer;padding:4px 2px;min-height:32px}
.sg-more h4 small{font-size:11px;font-weight:700;color:var(--text-3)}
.sg-rail{display:flex;gap:9px;overflow-x:auto;padding:2px 2px 8px;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch}
.sg-rail button{flex:none;width:84px;border:0;background:none;padding:0;text-align:left;cursor:pointer;scroll-snap-align:start;color:var(--text)}
.sg-rail img{display:block;width:84px;height:84px;border-radius:var(--r-sm,8px);object-fit:cover;background:var(--card-2);box-shadow:var(--sh-xs)}
.sg-rail span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-top:5px;font-size:11.5px;font-weight:700;line-height:1.3}
.sg-prb{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:6px 14px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--text-2);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;margin-top:6px}
.sg-st{margin:14px 0 4px}
.sg-st-d{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;margin:6px 0}
.sg-st-d>b{flex:none;min-width:64px;padding-left:6px;border-left:3px solid var(--border);font-size:11px;font-weight:800;letter-spacing:.4px;color:var(--ink)}
.sg-st-d a{display:inline-flex;flex-direction:column;max-width:100%;min-height:36px;justify-content:center;padding:5px 12px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);color:var(--ink);font-size:12.5px;font-weight:700;line-height:1.35;text-decoration:none;overflow-wrap:anywhere}
.sg-st-d a:hover{border-color:var(--accent)}
.sg-st-d a small{font-size:11px;font-weight:600;color:var(--text-3)}
.sg-st-n{margin:6px 0 0;font-size:11px;line-height:1.5;color:var(--text-3)}
.sg-st-n a{color:var(--accent-deep,var(--accent))}
.sg-prb[aria-pressed="true"]{background:color-mix(in oklab,var(--accent) 14%,var(--card));border-color:var(--accent);color:var(--accent-deep,var(--accent))}`;

export function pgSongsMembers() {
  if (typeof document !== 'undefined' && !document.getElementById('pg-songs-css')) { const st = document.createElement('style'); st.id = 'pg-songs-css'; st.textContent = CSS; document.head.appendChild(st); }
  return {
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
      const aTw = x.jp ? null : lv.append, aJp = x.jp ? lv.append : x.jpa;
      if (aTw || aJp) rows.push({ l: 'APPEND', v: [aTw ? '台服 Lv' + aTw : '台服尚未實裝', aJp ? '日服 Lv' + aJp : '日服沒有'].join(' · ') });
      const b = s.songBpm && s.songBpm[x.id];
      if (b && Array.isArray(b[4]) && b[4].length > 1) rows.push({ l: 'BPM 變速', v: b[4].join(' → ') });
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
        sgMore: this.sgMoreVals(s), sgAv: this.sgAvVals(s),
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
