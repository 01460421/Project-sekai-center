/* ---------- 聊天頁的音樂：音符面板、歌曲卡片、播放列 ----------
   const M = createMusic({ mount, getChar, api, onBeat })
     mount    放播放列的空元素（輸入框正上方）。沒在播時是空的、不佔位
     getChar  () => 目前角色 id（1～26）
     api      可省：{ tr(字串)=>翻譯, say(字串) 給讀屏播報, incoming:false 不接本站播放器、離開時也不交回去（小窗跟本站同一頁，不是換頁）, onPlay(布林) 開始與停下時各叫一次 }
     onBeat   可省：({ bpm, ms }) 或 (null)。這位角色正在唱自己的歌時給「每下點頭幾毫秒」，停下、換成別人的歌、
              分頁隱藏或減少動態時給 null。只在變化時呼叫，拿去設 CSS 的 animation-duration 就好
   M.button            音符鈕（<button class="ib">），放進輸入框左下；按了開關面板並解鎖音訊
   M.play(tracks,opt)  從第一首播，多首就一首接一首；opt：full 完整版、shuffle 打散、at 從第幾秒。可給單首
   M.queue(tracks)     接在後面；現在沒東西在播就直接播
   M.next() pause() resume() stop()    沒有下一首時 next() 換目前角色的另一首
   M.prev() insert(tracks,opt)         上一首（播超過 5 秒是回到開頭）、插到下一首
   M.set({ vol 0～100, rep 'off'|'one'|'all', shuf 布林, sleep 分鐘|'song'|0 })   只改有給的；iOS 不能調音量，回 false。狀態在 M.state
   M.renderCard(part)  {t:'music', tracks:[…]} → 歌曲卡片 DOM（播放狀態自己會跟著變）
   M.run(part)         執行 play_music 的結果（action＋tracks＋full）。只給「剛收到的」，重看舊對話只用 renderCard
   M.unlock()          在使用者按下去的當下同步呼叫（送出鈕、範例、音符鈕），iOS 之後才放得出聲音；重複呼叫沒關係
   M.setChar()         換角色之後呼叫：面板與點頭跟著換。顏色跟頁面的 --c／--ac／--on
   曲目：{ id, vocal_id 音源名, title, singers, type, chars, cover, bpm, fil, tw }，只有 vocal_id 必填，其餘從 data/hi-vocals.js 補。

   預設只播官方剪好的精華檔（music/short，約 20～33 秒）；沒有才用完整版從 45% 處播 30 秒。
   完整版開頭有約 9 秒空白（fillerSec），從有聲音的地方開始。
   來源順序跟本站播放器（js/app.js 的 _audioCands）一樣：電腦先 sekai.best、iPhone／iPad 先鏡像；連不上就整段時間改走鏡像。
   網址只由音源名組出來，曲目裡的網址一律不採用。

   卡住重載、斷線接回、來電與切頁恢復、鎖定畫面按鍵都交給 js/playguard.js：下面的 E 提供它要的引擎介面
   （_audio、_queue、_cur、_wire、_recover…名稱與意思同 js/app.js），第一次播放才載。
   iOS 音量唯讀、背景只認使用者按過的那個 audio，所以只用一個元素、直接接下一首；其他系統兩個元素交替，淡接 0.5 秒。

   與本站播放器：進場讀 sessionStorage 的 sekai-snap.pl（要有 on:1，app.js 的 _snapOf 要加三個欄位），從同一秒接著播完整版；
   離開時寫回 sekai-snap 與 hi-music，本站端由 js/himusicback.js 接。 */

/* 資料檔的戳記查 data/stamps.js（js/hi.js 先載好；沒有就每小時換一次），每天重建資料不必改這支 */
const DATA = () => import('/data/hi-vocals.js?v=' + ((window.SC_DATA_V || {})['hi-vocals.js'] || 't' + Math.floor(Date.now() / 36e5)));
const GUARD = () => import('/js/playguard.js?v=4849ca10f0');
const SFX = () => import('/js/soundfx.js?v=33f0b1bb43');   // 環繞音效、EQ：跟本站播放器同一份設定，打開面板或已經開著才載
const SEARCH = () => import('/js/songsearch.js?v=860456b68e');
const HOUR = 3600000, CLIP = 30, VOL = .88, XF = .5, FADE = .8, SHOW = 60;
const NAMES = ['', '星乃一歌', '天馬咲希', '望月穗波', '日野森志步', '花里實乃理', '桐谷遙', '桃井愛莉', '日野森雫', '小豆澤心羽', '白石杏', '東雲彰人', '青柳冬彌', '天馬司', '鳳笑夢', '草薙寧寧', '神代類',
  '宵崎奏', '朝比奈真冬', '東雲繪名', '曉山瑞希', '初音未來', '鏡音鈴', '鏡音連', '巡音流歌', 'MEIKO', 'KAITO'];
const TYPES = { a: 'Another Vocal', s: 'SEKAI ver.', v: 'VIRTUAL SINGER ver.', f: '愚人節 ver.', i: 'Inst.', l: 'LIVE ver.' };
const TABS = [['a', 'Another Vocal'], ['all', '全部版本'], ['s', 'SEKAI ver.'], ['v', 'VIRTUAL SINGER ver.']];
const SB = 'https://storage.sekai.best/sekai-', MR = 'https://storage.pjsk.moe/sekai-';

/* ---------- 曲目表 ---------- */
let DB = null, dbP = null;
export function loadTable() {
  if (DB) return Promise.resolve(DB);
  return dbP || (dbP = DATA().then(m => (DB = table(m.HI_VOCALS, m.HI_OUTSIDE)), e => { dbP = null; throw e; }));
}
export function table(rows, outside) {
  const list = [], by = {}, name = c => NAMES[c] || (outside || {})[c] || '';
  rows.forEach(r => r[5].forEach(v => {
    const t = { id: r[0], abn: v[0], title: r[1], type: v[1], chars: v[2] || [], jkt: r[2] || '', bpm: r[3] || 0, fil: r[4] || 0, at: (v[3] || 0) * HOUR, tw: v[4] === 1 ? 1 : 0, jp: v[4] === 2 ? 1 : 0 };
    t.singers = t.chars.map(name).filter(Boolean); list.push(t); by[t.abn] = t;
  }));
  return { list, by };
}
const open = t => !t.at || t.at <= Date.now();   // 還沒上線的版本不列（日服先行的看日服時間）
/* 面板的清單。Another Vocal、全部＝這位角色唱的；SEKAI、VIRTUAL SINGER＝這位角色唱過的歌的那個版本 */
export function listFor(db, char, tab) {
  const all = db.list.filter(open), mine = all.filter(t => t.chars.indexOf(char) >= 0 && t.type !== 'i');
  let out;
  if (tab === 'a') out = mine.filter(t => t.type === 'a');
  else if (tab === 'all') out = mine;
  else { const ids = {}; mine.forEach(t => { ids[t.id] = 1; }); out = all.filter(t => t.type === tab && ids[t.id]); }
  return out.sort((a, b) => a.id - b.id);
}

/* 外面來的曲目（工具回傳、舊對話）→ 內部格式；音源名不合格式的不收 */
export function track(x) {
  if (!x) return null;
  const abn = String(x.abn || x.vocal_id || '');
  if (!/^[\w-]{3,40}$/.test(abn)) return null;
  const d = DB && DB.by[abn], m = /\/(jacket_s_\w+)\.(?:webp|png)$/.exec(x.cover || ''), s = x.singers;
  return Object.assign({ id: +x.id || 0, abn, title: String(x.title || ''), type: x.type || '', chars: x.chars || [], jkt: x.jkt || (m ? m[1] : ''), bpm: +x.bpm || 0, fil: +x.fil || 0, tw: x.tw ? 1 : 0, jp: x.jp ? 1 : 0,
    singers: Array.isArray(s) ? s.map(String) : s ? [String(s)] : [] }, d);
}

/* ---------- 網址 ---------- */
let sbDown = false;
const isDown = () => { try { return sbDown || !!(window.sbFallback && window.sbFallback.down()); } catch (e) { return sbDown; } };
/* 台服獨佔的檔只在台服目錄（sekai.best 叫 tc、鏡像叫 tw） */
export function sources(path, tw, mirrorFirst) {
  const one = r => { const a = SB + (r ? 'tc' : 'jp') + '-assets/' + path, b = MR + (r ? 'tw' : 'jp') + '-assets/' + path; return mirrorFirst ? [b, a] : [a, b]; };
  return one(tw).concat(one(!tw));
}
export const audioPath = (abn, full) => full ? 'music/long/' + abn + '/' + abn + '.mp3' : 'music/short/' + abn + '/' + abn + '_short.mp3';
const jacket = t => 'thumbnail/music_jacket/' + (/^jacket_s_\w+$/.test(t.jkt || '') ? t.jkt : 'jacket_s_' + String(t.id).padStart(3, '0')) + '.webp';

/* ---------- 小工具 ---------- */
const NS = 'http://www.w3.org/2000/svg';
const PATH = { play: ['M8 5.5v13l10.500-6.500z', 1], pause: ['M7.500 5.500h3.200v13H7.500zM13.300 5.500h3.200v13h-3.200z', 1], next: ['M6 6v12l9-6zM16.500 6h2v12h-2z', 1], x: ['M6 6l12 12M18 6L6 18'],
  note: ['M9 17.500V6l10-2v11.500M9 17.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 15.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z'], mix: ['M4 7h3c5 0 5 10 10 10h3M4 17h3c1.500 0 2.500-.8 3.300-2M13.700 9c.8-1.200 1.800-2 3.300-2h3M17.500 4.500L20 7l-2.500 2.500M17.500 14.500L20 17l-2.500 2.500'],
  fx: ['M6 4v7M6 15v5M12 4v3M12 11v9M18 4v9M18 17v3M3.500 13h5M9.500 9h5M15.500 15h5'],
  find: ['M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500L20 20'] };
function icon(k) {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'i' + (PATH[k][1] ? ' f' : '')); p.setAttribute('d', PATH[k][0]); s.appendChild(p); return s;
}
function el(tag, cls, text, kids) {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === 'button') e.type = 'button';
  (kids || []).forEach(k => k && e.appendChild(k)); return e;
}
const setIcon = (b, k) => { if (b.__k === k) return; b.__k = k; const s = b.querySelector('svg'); if (s) b.replaceChild(icon(k), s); else b.appendChild(icon(k)); };
const label = (b, t) => { b.setAttribute('aria-label', t); b.title = t; };
const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
const still = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
const isIos = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ss = (k, v) => { try { if (v === undefined) return JSON.parse(sessionStorage.getItem(k) || 'null'); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} return null; };
function cover(t, cls) {
  const box = el('span', cls), im = el('img'), src = sources(jacket(t), t.tw, isDown()); im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; im.referrerPolicy = 'no-referrer';
  im.onerror = () => { const u = src.shift(); if (u) im.src = u; else im.remove(); };
  im.src = src.shift(); box.appendChild(im); return box;
}
/* 0.1 秒無聲的 wav：解鎖用 */
let hush = '';
function silence() {
  if (hush) return hush;
  const n = 800, b = new ArrayBuffer(44 + n), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return (hush = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })));
}

const CSS = `
.mu-bar svg.i,.mu-pan svg.i,.mu-card svg.i,.mu-btn svg.i{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;display:block;flex:none}
.mu-bar svg.f,.mu-pan svg.f,.mu-card svg.f{fill:currentColor;stroke-width:1}
.mu-btn[aria-expanded="true"],.mu-btn.on{color:var(--ac,var(--text-strong))}
.mu-bar{position:relative;display:flex;align-items:center;gap:8px;height:56px;margin-bottom:8px;padding:0 4px 0 8px;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--text)}
.mu-bar .mu-cv{width:40px;height:40px}
.mu-cv{position:relative;display:block;flex:none;border-radius:6px;overflow:hidden;background:var(--soft,var(--line))}
.mu-cv img{display:block;width:100%;height:100%;object-fit:cover}
.mu-t{flex:1;min-width:0;text-align:left;line-height:1.4}
.mu-t b,.mu-t span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mu-t b{font-size:14px;font-weight:600;color:var(--text-strong)}
.mu-t span{font-size:12px;color:var(--text-muted)}
.mu-bar button{display:flex;align-items:center;justify-content:center;flex:none;width:40px;height:44px;border-radius:10px;color:var(--text-strong)}
.mu-bar .mu-full{width:auto;padding:0 6px;font-size:12px;color:var(--ac,var(--text-strong))}
.mu-bar .mu-x{color:var(--text-muted)}
.mu-pos{position:absolute;left:12px;right:12px;bottom:-1px;height:2px;background:var(--line);overflow:hidden}
.mu-pos i{display:block;width:100%;height:100%;background:var(--ac,var(--c));transform:scaleX(0);transform-origin:0 0}
.mu-seek{position:absolute;left:12px;right:12px;bottom:-7px;width:calc(100% - 24px);height:14px;margin:0;opacity:0;cursor:pointer}
.mu-seek:focus-visible+.mu-pos{outline:2px solid var(--focus);outline-offset:2px}
.mu-scrim{position:fixed;top:0;left:0;right:0;bottom:0;z-index:60;background:rgba(0,0,0,.35)}
.mu-pan{position:fixed;z-index:61;display:flex;flex-direction:column;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.mu-pan .mu-h{display:flex;align-items:center;gap:8px;padding:6px 4px 0 16px;flex:none}
.mu-pan h2{flex:1;min-width:0;font-size:16px;font-weight:600;color:var(--text-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;outline:0}
.mu-pan .mu-h button{display:flex;align-items:center;justify-content:center;gap:6px;height:44px;min-width:44px;padding:0 10px;border-radius:10px;font-size:14px;color:var(--text-muted)}
.mu-pan .mu-h .mu-rnd{color:var(--ac,var(--text-strong));font-weight:600}
.mu-tabs{display:flex;flex:none;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding:0 8px;border-bottom:1px solid var(--line)}
.mu-tabs::-webkit-scrollbar{display:none}
.mu-tabs button{flex:none;height:44px;padding:0 8px;font-size:12px;color:var(--text-muted);border-bottom:2px solid transparent;white-space:nowrap}
.mu-tabs button[aria-pressed="true"]{color:var(--text-strong);font-weight:600;border-bottom-color:var(--ac,var(--c))}
.mu-find{display:flex;align-items:center;gap:8px;flex:none;height:44px;padding:0 16px;color:var(--text-muted);border-bottom:1px solid var(--line)}
.mu-find input{flex:1;min-width:0;height:42px;border:0;background:none;outline:0;font-size:16px;color:var(--text);-webkit-appearance:none;appearance:none}
.mu-find input::-webkit-search-cancel-button{display:none}
.mu-find:focus-within{outline:2px solid var(--focus);outline-offset:-2px}
.mu-list{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:4px 8px calc(8px + env(safe-area-inset-bottom,0px))}
.mu-row{display:flex;align-items:center;gap:12px;width:100%;min-height:56px;padding:6px 8px;border-radius:10px;color:var(--text)}
.mu-row .mu-cv{width:44px;height:44px}
.mu-row .mu-go{flex:none;color:var(--text-muted)}
.mu-row.on b,.mu-row.on .mu-go{color:var(--ac,var(--text-strong))}
@media (hover:hover){.mu-row:hover,.mu-bar button:hover,.mu-pan .mu-h button:hover{background:var(--soft,transparent)}}
.mu-none{padding:24px 8px;text-align:center;font-size:14px;color:var(--text-muted)}
.mu-more{display:block;width:100%;height:44px;font-size:14px;color:var(--ac,var(--text-strong))}
.mu-card{margin:8px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:4px 0}
.mu-card .mu-row{padding-left:0;padding-right:4px}
.mu-all{display:inline-flex;align-items:center;gap:6px;height:44px;padding:0 8px 0 0;font-size:14px;font-weight:600;color:var(--ac,var(--text-strong))}
.mu-row:focus-visible,.mu-bar button:focus-visible,.mu-pan button:focus-visible,.mu-all:focus-visible{outline:2px solid var(--focus);outline-offset:-2px}
`;

export function createMusic(o) {
  const mount = o.mount, api = o.api || {}, getChar = () => +o.getChar() || 21, tr = s => { try { return api.tr ? api.tr(s) : s; } catch (e) { return s; } }, say = s => { try { if (api.say) api.say(s); } catch (e) {} };
  const f = (s, ...a) => a.reduce((x, v, i) => x.replace('{' + i + '}', v), tr(s));
  if (!document.getElementById('mu-css')) { const s = el('style'); s.id = 'mu-css'; s.textContent = CSS; document.head.appendChild(s); }

  /* ================= 引擎 =================
     佇列的一格：{ t 曲目, mode: 'short' 精華｜'full' 完整｜'mid' 完整版中段 } */
  const ios = isIos(), els = [], fades = new Map();
  let rep = 'off', orig = null, slp = 0, stopNext = false;   // slp：睡眠定時到點的時間；stopNext：播完這首就停
  let tokN = 0, idx = 0, errRun = 0, msg = '', quiet = false, guarded = false, started = false, dead = false;
  const mk = () => { const a = new Audio(); a.__sbOwn = true; a.preload = 'auto'; els.push(a); return a; };
  mk(); if (!ios) mk();
  const other = a => els.find(x => x !== a) || null;
  /* 接下來是第幾格（-1＝沒有）。單曲循環不走這裡：同一首沒有預載可接，播完在 ended 從頭 */
  const nx = () => { const n = E._queue ? E._queue.length : 0; return rep === 'one' || stopNext ? -1 : idx + 1 < n ? idx + 1 : rep === 'all' && n > 1 ? 0 : -1; };
  const vol = (a, v) => { if (!ios) { try { a.volume = Math.max(0, Math.min(1, v)); } catch (e) {} } };
  /* 淡入淡出：照時間算。背景分頁的計時器會被放慢，最多晚一秒到位 */
  function fade(a, to, sec, done) {
    clearInterval(fades.get(a)); fades.delete(a);
    if (ios || !sec) { vol(a, to); if (done) done(); return; }
    const from = a.volume, t0 = Date.now(), step = () => { const k = Math.min(1, (Date.now() - t0) / (sec * 1000)); vol(a, from + (to - from) * k); if (k === 1) { clearInterval(fades.get(a)); fades.delete(a); if (done) done(); } };
    fades.set(a, setInterval(step, 40));
  }
  const unfade = a => { clearInterval(fades.get(a)); fades.delete(a); };

  const E = {
    _AC: { vol: VOL, clip: CLIP, fin: FADE, fout: FADE }, state: { playAbn: '', plFull: false, playerOn: false },
    _audio: null, _queue: null, _cur: null,
    _one: () => ios, _os: () => ios ? 'ios' : /Android/.test(navigator.userAgent) ? 'android' : 'pc',
    songAbn: x => x ? x.t.abn : '', teleErr: m => { if (api.tele) api.tele(m); },
    setState(p) { Object.assign(E.state, p); paint(); }, _fadeTo: fade,
    _msSoon() { clearTimeout(E._mt); E._mt = setTimeout(session, 60); },
    _msPos(a) { const m = navigator.mediaSession, d = a && a.duration; try { if (m && m.setPositionState && isFinite(d) && d > 0) m.setPositionState({ duration: d, position: Math.min(d, Math.max(0, a.currentTime || 0)), playbackRate: 1 }); } catch (e) {} },

    _newAudio(it, a) {   // 把一格載進某個元素（不播）
      unfade(a); a._switching = true; a._tok = ++tokN; a._pgNote = a._tok;   // _pgNote：守門員放棄時不出它的說明卡，播放列自己寫一行
      a._it = it; a._abn = it.t.abn; reset(a); a._lastT = a._st = a._spur = a._pgTry = a._pgGave = a._pgBusy = 0; a._resume = it.at || 0; it.at = 0;
      a._full = it.mode !== 'mid'; a._cands = sources(audioPath(it.t.abn, it.mode !== 'short'), it.t.tw, ios || isDown());
      a.muted = false; E._wire(a); a.src = a._cands.shift(); a.load(); return a;
    },
    _wire(a) {
      a.onloadedmetadata = () => {
        const d = a.duration || 0, it = a._it, fil = it.t.fil && d > it.t.fil + 20 ? Math.max(0, it.t.fil - .3) : 0;
        a._st = it.mode === 'short' ? 0 : it.mode === 'full' ? fil : Math.max(fil, Math.min(d * .45, d - CLIP));
        const at = a._resume || a._st; a._resume = 0; if (at > 0) { try { a.currentTime = at; } catch (e) {} }
      };
      a.onplaying = () => {
        if (a !== E._audio) return;
        a._switching = false; a._live = true; errRun = 0; msg = ''; quiet = false; started = true;
        if (!a._fi) { a._fi = true; fade(a, E._AC.vol, a._in == null ? (a._it.mode === 'short' ? 0 : FADE) : a._in); a._in = null; }
        if (!E.state.playAbn) E.state.playAbn = a._abn;
        paint(); E._msSoon(); ahead();
      };
      a.onplay = () => { if (a === E._audio && !E.state.playAbn) E.setState({ playAbn: a._abn }); E._msSoon(); };
      a.onpause = () => { if (a === E._audio && !a._fo && !a._switching && !a.ended && E.state.playAbn) E.setState({ playAbn: '' }); E._msSoon(); };
      a.onseeked = () => { a._lastT = a.currentTime || 0; };
      a.ontimeupdate = () => {
        if (a !== E._audio || !a._live) return;
        const t = a.currentTime || 0, d = a.duration || 0; if (t >= a._lastT && t - a._lastT < 3) a._lastT = t;
        if (slp && Date.now() >= slp) { slp = 0; E.setState({}); a._fo = true; fade(a, 0, 3, () => { a._fo = false; M.pause(); vol(a, E._AC.vol); }); return; }   // 用播放進度判斷：背景分頁的計時器不準
        pos(a); if (!d) return;
        const mid = a._it.mode === 'mid', end = mid ? Math.min(d, a._st + CLIP) : d, left = end - t;
        if (ios) { if (mid && left <= 0 && !a._fo) { a._fo = true; ended(a); } return; }
        if (a._fo) return;
        if (nx() >= 0 && left <= XF + .1) { a._fo = true; E._crossfade(a); }
        else if (mid && left <= FADE) { a._fo = true; fade(a, 0, FADE, () => ended(a)); }
      };
      /* 還沒播到尾就丟 ended 是 Safari 誤報（js/app.js 的 _wire 有來由）：接回實際秒數 */
      a.onended = () => {
        if (a !== E._audio || !a._live || a._fo) return;
        if ((a.duration || 0) - a._lastT > 4 && a._spur < 4) { a._spur++; try { a.currentTime = a._lastT; } catch (e) {} go(a); return; }
        ended(a);
      };
      a.onerror = () => { if (!a.error || a.error.code === 1) return; if (/sekai\.best/.test(a.src) && navigator.onLine !== false) sbDown = true; if (a === E._audio) E._recover(a, 'err'); };
    },
    _altSrc(a) { const u = a._cands && a._cands.shift(); if (!u) return false; reset(a); a._switching = true; a._resume = a._resume || 0; a.src = u; a.load(); go(a); return true; },
    _recover(a) {
      if (a._rec) return; a._rec = true;
      if (navigator.onLine === false) { halt(a, tr('沒有網路，連上後再按播放')); return; }
      if (E._altSrc(a)) return;
      if (a._it.mode === 'short') { a._it.mode = 'mid'; E._newAudio(a._it, a); go(a); return; }   // 沒有精華檔：完整版中段
      errRun++;
      if (E._queue[idx + 1] && errRun < 4) { E._onEnded(); return; }
      errRun = 0; halt(a, tr('這首目前載不到'));
    },
    _playSong(it) { const i = E._queue ? E._queue.indexOf(it) : -1; if (i >= 0) jump(i); },
    _playAbnDirect(i) {   // 換到第 i 格；全程同步，iOS 才認得是使用者按的
      const it = E._queue[i], c = E._audio, n = c && other(c); let a = c || els[0];
      idx = i; E._cur = it; msg = '';
      if (n && n._it === it && !n.error) a = n;   // 已經預載好
      els.forEach(x => { if (x !== a) { unfade(x); try { x.pause(); } catch (e) {} } });
      E._audio = a; if (a !== n) E._newAudio(it, a);
      a._fi = false; a._fo = false; a._in = null; vol(a, a._it.mode === 'short' ? E._AC.vol : 0);
      E.state.playerOn = true; E.state.playAbn = it.t.abn; paint(); go(a); E._msSoon();
    },
    _crossfade(c) {
      const i = nx(), it = E._queue[i], n = other(c); if (!it || !n) return;
      if (n._it !== it) E._newAudio(it, n);
      idx = i; E._cur = it; E._audio = n; n._fi = false; n._fo = false; n._in = XF; vol(n, 0); E.state.playAbn = it.t.abn; paint(); go(n); E._msSoon();
      fade(c, 0, XF, () => { try { c.pause(); } catch (e) {} ahead(); });
    },
    _onEnded: () => forth(),
    _plCtl(act) {
      const a = E._audio; if (!a) return;
      if (act === 'prev') { if (a.currentTime - a._st > 5 || !idx) { try { a.currentTime = a._st; } catch (e) {} } else E._playAbnDirect(idx - 1); return; }
      if (E.state.playAbn) { a.pause(); E.setState({ playAbn: '' }); return; }
      if (a._done || a.ended) { a._done = false; a._fi = false; a._fo = false; a._lastT = a._st; try { a.currentTime = a._st; } catch (e) {} }
      vol(a, a._live ? E._AC.vol : a.volume); E.state.playAbn = a._abn; paint(); go(a);
    },
    _playerStop() {
      els.forEach(x => { unfade(x); x._live = false; x._it = null; x.onerror = null; try { x.pause(); if (x.getAttribute('src')) { x.removeAttribute('src'); x.load(); } } catch (e) {} });
      E._audio = null; E._queue = null; E._cur = orig = null; idx = slp = 0; stopNext = false; msg = ''; E.setState({ playerOn: false, playAbn: '' }); E._msSoon();
    }
  };
  const reset = a => { a._fi = a._fo = a._rec = a._live = a._done = a._retry = false; };
  const forth = () => { const i = E._queue ? idx + 1 < E._queue.length ? idx + 1 : rep === 'all' ? 0 : -1 : -1; if (i >= 0) jump(i); else another(); };
  const jump = i => E._playAbnDirect(i);
  function go(a) {
    const tok = a._tok; let p; try { p = a.play(); } catch (e) {}
    if (p && p.then) p.then(() => { a._ul = true; }, e => {
      if (a !== E._audio || a._tok !== tok || !e || e.name !== 'NotAllowedError') return;   // 載入失敗走 onerror
      a._switching = false; E.setState({ playAbn: '' });
    });
  }
  function halt(a, why) { a._switching = false; a._rec = false; try { a.pause(); } catch (e) {} msg = why; quiet = false; E.setState({ playAbn: '' }); say(why); }
  function ended(a) {
    if (a !== E._audio) return;
    if (rep === 'one' && !stopNext) { a._fi = a._fo = false; a._lastT = a._st; vol(a, 0); try { a.currentTime = a._st; } catch (e) {} go(a); return; }
    if (nx() >= 0) { E._onEnded(); return; }
    stopNext = false; a._done = true; try { a.pause(); } catch (e) {} E.setState({ playAbn: '' }); E._msSoon();
  }
  function ahead() {   // 先載下一首（iOS 只有一個元素，不預載）
    if (ios || !E._queue) return;
    const it = E._queue[nx()], n = E._audio && other(E._audio); if (!it || !n || n === E._audio || n._it === it || fades.has(n)) return;
    const c = E._audio, wait = c.readyState < 4 ? 1500 : 200;
    setTimeout(() => { if (E._audio === c && E._queue && E._queue[nx()] === it && n._it !== it && !fades.has(n)) E._newAudio(it, n); }, wait);
  }
  function another() {   // 沒有下一首：目前角色的另一首
    const c = getChar(), cur = E._cur && E._cur.t.abn;
    loadTable().then(db => { const l = listFor(db, c, 'a').filter(t => t.abn !== cur); if (l.length) M.play(mix(l)[0]); }, () => {});
  }
  function guard() { if (guarded) return; guarded = true; GUARD().then(m => m.init(E, { tr }), () => { guarded = false; }); }

  let fxP = null; const fx = () => fxP || (fxP = SFX().then(m => { m.bind(E, { tr, toast: say }); return m; }, e => { fxP = null; throw e; }));
  try { const c = JSON.parse(localStorage.getItem('sekai-sfx') || 'null'); if (c && (c.s || c.e)) fx().catch(() => {}); } catch (e) {}

  /* ---- 鎖定畫面 ---- */
  let msKey = '', art = '';
  function session() {
    const m = navigator.mediaSession; if (!m || !started) return;
    try { m.playbackState = !E._audio ? 'none' : E.state.playAbn ? 'playing' : 'paused'; } catch (e) {}
    const it = E._cur, key = it ? it.t.abn : ''; if (key === msKey) { if (E._audio) E._msPos(E._audio); return; } msKey = key;
    if (!it) { try { m.metadata = null; } catch (e) {} return; }
    const meta = a => { if (msKey !== key || typeof MediaMetadata === 'undefined') return; try { m.metadata = new MediaMetadata({ title: it.t.title, artist: it.t.singers.join('、'), album: 'PRO SEK"AI"', artwork: a }); } catch (e) {} };
    meta([{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }]);
    /* 系統自己抓圖會帶來源被擋，先抓成 blob */
    fetch(sources(jacket(it.t), it.t.tw, true)[0], { referrerPolicy: 'no-referrer' }).then(r => r.ok ? r.blob() : Promise.reject()).then(b => {
      if (msKey !== key) return; const old = art; art = URL.createObjectURL(b); meta([{ src: art, sizes: '128x128', type: 'image/webp' }]); if (old) setTimeout(() => URL.revokeObjectURL(old), 1000);
    }).catch(() => {});
  }

  /* ================= 畫面 ================= */
  const bar = el('div', 'mu-bar'), bT = el('div', 'mu-t'), bN = el('b'), bS = el('span'), bF = el('button', 'mu-full'), bP = el('button'), bX = el('button'), bC = el('button', 'mu-x'), line = el('i'), seek = el('input', 'mu-seek');
  let bCv = null, barAbn = '';
  bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', tr('播放列')); bN.setAttribute('translate', 'no'); bT.appendChild(bN); bT.appendChild(bS);
  setIcon(bX, 'next'); setIcon(bC, 'x'); label(bX, tr('下一首')); label(bC, tr('關閉播放器'));
  seek.type = 'range'; seek.min = 0; seek.max = 1000; seek.value = 0; seek.setAttribute('aria-label', tr('播放位置'));
  [bT, bF, bP, bX, bC, seek, el('div', 'mu-pos', '', [line])].forEach(x => bar.appendChild(x));
  bP.onclick = () => (E.state.playAbn ? M.pause() : M.resume()); bX.onclick = () => M.next(); bC.onclick = () => M.stop();
  bF.onclick = () => { const it = E._cur; if (!it) return; it.mode = it.mode === 'full' ? 'short' : 'full'; const n = other(E._audio); if (n && n._it === it) n._it = null; jump(idx); };
  const span = a => { const s = a._st || 0, e = a._it && a._it.mode === 'mid' ? Math.min(a.duration, s + CLIP) : a.duration; return [s, e - s]; };
  seek.oninput = () => { const a = E._audio; if (!a || !(a.duration > 0)) return; const p = span(a); try { a.currentTime = p[0] + Math.min(p[1] - .5, p[1] * seek.value / 1000); a._done = false; } catch (e) {} pos(a); };
  function pos(a) { const p = a && a.duration > 0 ? span(a) : [0, 0], k = p[1] > 0 ? Math.max(0, Math.min(1, (a.currentTime - p[0]) / p[1])) : 0; line.style.transform = 'scaleX(' + k.toFixed(4) + ')'; if (document.activeElement !== seek) seek.value = Math.round(k * 1000); }

  let beat = '';
  function nod() {
    const t = E.state.playAbn && E._cur && E._cur.t, on = !!t && t.chars.indexOf(getChar()) >= 0 && !document.hidden && !still(), bpm = on ? t.bpm || 100 : 0, k = String(bpm);
    if (k === beat || (!beat && !bpm)) return; beat = k;
    if (o.onBeat) { let ms = bpm && 60000 / bpm; while (ms && ms < 400) ms *= 2; o.onBeat(bpm ? { bpm, ms: Math.round(ms) } : null); }   // 太快的歌兩拍點一下
  }
  function rowState(r) {
    const on = !!E._cur && E._cur.t.abn === r.__abn && !!E._audio, play = on && !!E.state.playAbn;
    r.classList.toggle('on', on); setIcon(r.lastChild, play ? 'pause' : 'play'); r.setAttribute('aria-label', f(play ? '暫停 {0}，{1}' : '播放 {0}，{1}', r.__t.title, r.__t.singers.join('、')));
  }
  let wasOn = false;
  function paint() {
    if (dead) return;
    const it = E._cur, a = E._audio, play = !!E.state.playAbn, show = !!it && !!a && !(quiet && !play);
    if (play !== wasOn) { wasOn = play; if (api.onPlay) api.onPlay(play); }
    if (a && a._pgGave && !play) msg = tr('網路不穩，已先暫停');
    if (show) {
      if (barAbn !== it.t.abn) { barAbn = it.t.abn; const c = cover(it.t, 'mu-cv'); if (bCv) bar.replaceChild(c, bCv); else bar.insertBefore(c, bar.firstChild); bCv = c; line.style.transform = 'scaleX(0)'; }
      const q = E._queue.length, kind = it.mode === 'full' ? tr('完整版') : tr('精華');
      bN.textContent = it.t.title; bS.textContent = msg || [q > 1 ? (idx + 1) + '／' + q : '', kind, it.t.singers.join('、')].filter(Boolean).join('・');
      bF.textContent = it.mode === 'full' ? tr('精華') : tr('完整版'); label(bF, it.mode === 'full' ? tr('改播精華') : tr('從頭播完整版'));
      setIcon(bP, play ? 'pause' : 'play'); label(bP, play ? tr('暫停') : tr('播放'));
      if (bar.parentNode !== mount) { mount.appendChild(bar); place(); }
    } else if (bar.parentNode) { const had = bar.contains(document.activeElement); bar.remove(); barAbn = ''; place(); if (had) button.focus(); }
    button.classList.toggle('on', play);
    [].forEach.call(document.querySelectorAll('.mu-row'), r => { if (r.__abn) rowState(r); });
    nod();
  }
  function row(t, click) {
    const r = el('button', 'mu-row'), b = el('b', '', t.title), g = el('span', 'mu-go'), sub = [t.jp ? tr('日服先行') : '', t.type && t.type !== 'a' ? TYPES[t.type] : '', t.singers.join('、')].filter(Boolean).join('・');
    r.setAttribute('translate', 'no'); r.appendChild(cover(t, 'mu-cv')); r.appendChild(el('span', 'mu-t', '', [b, el('span', '', sub)])); r.appendChild(g);
    r.__abn = t.abn; r.__t = t; rowState(r);
    r.onclick = () => { if (E._cur && E._cur.t.abn === t.abn && E._audio) { if (E.state.playAbn) M.pause(); else M.resume(); } else click(t); M.unlock(); };
    return r;
  }

  /* ---- 面板 ---- */
  const button = el('button', 'ib mu-btn'); setIcon(button, 'note'); label(button, tr('音樂')); button.setAttribute('aria-expanded', 'false'); button.setAttribute('aria-haspopup', 'dialog');
  let pan = null, scrim = null, tab = 'a', q = '', S = null, more = 0, warm = [];
  button.onclick = () => { M.unlock(); if (pan) closePanel(true); else openPanel(); };
  const phone = () => innerWidth <= 600;
  function place() {
    if (!pan) return;
    const vv = window.visualViewport, h = vv ? vv.height : innerHeight, under = vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0, s = pan.style;
    if (phone()) { s.left = s.right = '0'; s.width = 'auto'; s.bottom = under + 'px'; s.height = Math.round(Math.min(560, h * .8)) + 'px'; s.borderRadius = '14px 14px 0 0'; return; }
    const r = mount.getBoundingClientRect(), b = Math.max(8, innerHeight - r.top + 8);
    s.left = Math.max(8, r.left) + 'px'; s.right = 'auto'; s.width = Math.min(440, innerWidth - 16) + 'px'; s.bottom = b + 'px'; s.height = Math.round(Math.max(240, Math.min(480, innerHeight - b - 16))) + 'px'; s.borderRadius = '14px';
  }
  function openPanel() {
    q = ''; tab = 'a'; more = 0; pan = el('div', 'mu-pan'); scrim = phone() ? el('div', 'mu-scrim') : null;
    pan.setAttribute('role', 'dialog'); pan.setAttribute('aria-label', tr('音樂')); if (scrim) { pan.setAttribute('aria-modal', 'true'); scrim.onclick = () => closePanel(true); document.body.appendChild(scrim); }
    const rnd = el('button', 'mu-rnd'), x = el('button'), ef = el('button'), h = el('h2'), tabs = el('div', 'mu-tabs'), fd = el('label', 'mu-find'), inp = el('input');
    h.tabIndex = -1; rnd.appendChild(icon('mix')); rnd.appendChild(el('span', '', tr('隨機播放'))); setIcon(x, 'x'); label(x, tr('關閉')); setIcon(ef, 'fx'); label(ef, tr('音效')); ef.setAttribute('aria-haspopup', 'dialog'); ef.onclick = () => { M.unlock(); fx().then(m => m.openPanel(ef), () => say(tr('音效載不到'))); };
    x.onclick = () => closePanel(true); rnd.onclick = () => { if (!DB) return; const l = rows(); if (l.length) M.play(l, { shuffle: true }); M.unlock(); };
    TABS.forEach(t => { const b = el('button', '', tr(t[1])); b.onclick = () => { tab = t[0]; more = 0; fill(true); }; b.__t = t[0]; tabs.appendChild(b); });
    inp.type = 'search'; inp.placeholder = tr('搜尋所有歌'); inp.setAttribute('aria-label', tr('搜尋所有歌')); inp.autocomplete = 'off'; inp.enterKeyHint = 'search'; inp.oninput = () => { q = inp.value.trim(); more = 0; fill(true); };
    inp.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) inp.blur(); };
    inp.onfocus = () => { if (!S) SEARCH().then(m => m.ready().then(() => { S = m; if (q) fill(true); }), () => {}); };
    fd.appendChild(icon('find')); fd.appendChild(inp);
    pan.appendChild(el('div', 'mu-h', '', [h, rnd, ef, x])); pan.appendChild(tabs); pan.appendChild(fd); pan.appendChild(el('div', 'mu-list'));
    pan.onkeydown = e => {
      if (e.key === 'Escape') { e.stopPropagation(); closePanel(true); return; }
      if (e.key !== 'Tab' || !scrim) return;
      const l = pan.querySelectorAll('button,input'), a = l[0], z = l[l.length - 1], on = document.activeElement;
      if (e.shiftKey && (on === a || on === h)) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && on === z) { e.preventDefault(); a.focus(); }
    };
    document.body.appendChild(pan); button.setAttribute('aria-expanded', 'true'); place(); fill(true); h.focus({ preventScroll: true });
    if (!DB) loadTable().then(() => { if (pan) { fill(true); prep(); } }, () => { if (pan) { const l = pan.querySelector('.mu-list'), b = el('button', 'mu-more', tr('再試一次')); l.textContent = ''; l.appendChild(el('p', 'mu-none', tr('歌曲清單載不到'))); b.onclick = () => { closePanel(); openPanel(); }; l.appendChild(b); } });
    else prep();
    setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  }
  const outside = e => { if (pan && !(e.target.closest && e.target.closest('.sfx,.sfx-bk')) && !pan.contains(e.target) && !button.contains(e.target) && !mount.contains(e.target) && e.target !== scrim) closePanel(); };
  function closePanel(back) {
    if (!pan) return; pan.remove(); if (scrim) scrim.remove(); pan = scrim = null; warm = [];
    document.removeEventListener('pointerdown', outside, true); button.setAttribute('aria-expanded', 'false'); if (back) button.focus({ preventScroll: true });
  }
  /* 前 3 首先抓檔頭：連線先建好，點了比較快出聲 */
  function prep() {
    const c = navigator.connection; if (c && c.saveData) return;
    warm = rows().slice(0, 3).map(t => { const a = new Audio(); a.__sbOwn = true; a.preload = 'metadata'; a.src = sources(audioPath(t.abn), t.tw, ios || isDown())[0]; return a; });
  }
  function rows() {
    const c = getChar(); if (!q) return listFor(DB, c, tab);
    const k = q.toLowerCase(), qq = S && S.query(q), l = DB.list.filter(t => open(t) && t.type !== 'i' && (tab === 'all' || t.type === tab) && ((S ? S.match(S.prep(t.id, t.title), qq) : t.title.toLowerCase().indexOf(k) >= 0) || t.singers.some(s => s.toLowerCase().indexOf(k) >= 0)));
    return l.filter(t => t.chars.indexOf(c) >= 0).concat(l.filter(t => t.chars.indexOf(c) < 0));   // 目前角色唱的排前面
  }
  function fill(top) {
    if (!pan) return;
    const l = pan.querySelector('.mu-list'), rnd = pan.querySelector('.mu-rnd'); pan.querySelector('h2').textContent = f('{0}的歌', NAMES[getChar()]);
    [].forEach.call(pan.querySelectorAll('.mu-tabs button'), b => b.setAttribute('aria-pressed', b.__t === tab ? 'true' : 'false'));
    l.textContent = ''; if (top) l.scrollTop = 0; rnd.disabled = !DB; if (!DB) { l.appendChild(el('p', 'mu-none', tr('載入中…'))); return; }
    const list = rows(), n = SHOW * (more + 1); rnd.style.visibility = list.length ? '' : 'hidden';
    if (!list.length) { l.appendChild(el('p', 'mu-none', q ? tr('找不到這首歌') : tr('這個版本沒有歌'))); return; }
    list.slice(0, n).forEach(t => l.appendChild(row(t, x => M.play(x))));
    if (list.length > n) { const b = el('button', 'mu-more', tr('顯示更多')); b.onclick = () => { more++; const y = l.scrollTop; fill(); l.scrollTop = y; const r = l.querySelectorAll('.mu-row')[n]; if (r) r.focus({ preventScroll: true }); }; l.appendChild(b); }
  }

  /* ================= 與本站播放器交接 ================= */
  function take() {
    const a = ss('hi-music'), b = ss('sekai-snap'), s = [a, b].filter(x => x && x.t && Date.now() - x.t < 60000 && x.pl).sort((x, y) => y.t - x.t)[0]; ss('hi-music', null);
    const p = s && s.pl, l = p && p.on && Array.isArray(p.q) ? p.q : null; if (!l) return;
    /* 原聲帶（ost:）沒有演唱版本，不帶過來。正在播的那首用實際的音源名 */
    const it = l.map((x, i) => { const t = track({ id: x.id, abn: i === p.i && p.abn ? p.abn : x.abnV || x.abnS || x.abn, title: x.title, jkt: x.jkt }); return t && { t, mode: 'full', src: x }; }), cur = it[p.i]; if (!cur) return;
    const list = it.filter(Boolean); cur.at = Math.max(0, +p.pos || 0);
    E._queue = list; jump(list.indexOf(cur)); guard();
    loadTable().then(db => { list.forEach(x => { if (db.by[x.t.abn]) Object.assign(x.t, db.by[x.t.abn]); }); barAbn = ''; paint(); E._msSoon(); }, () => {});
  }
  /* 完整版才交回去（精華只有 30 秒，接到本站的完整播放沒有意義）；播精華離開時告訴本站不要自動出聲 */
  function give() {
    if (!started) return;
    const it = E._cur, a = E._audio, full = !!it && it.mode === 'full', pl = full ? { q: E._queue.map(x => x.src || { id: x.t.id, title: x.t.title, composer: '', abn: x.t.abn, abnV: x.t.type === 's' ? '' : x.t.abn, abnS: x.t.type === 's' ? x.t.abn : '', jkt: x.t.jkt || 'jacket_s_' + String(x.t.id).padStart(3, '0') }),
      i: idx, pos: Math.floor(a.currentTime || a._resume || 0), on: E.state.playAbn ? 1 : 0, abn: it.t.abn, full: 1, rep: rep === 'off' ? undefined : rep, end: slp || (stopNext ? 'song' : undefined) } : null;   // rep、end 只在這頁設過才帶，沒帶就照本站原本的
    ss('hi-music', { t: Date.now(), pl });
    const s = ss('sekai-snap'); if (s) { if (pl) s.pl = pl; else if (s.pl) s.pl.on = 0; s.t = Date.now(); ss('sekai-snap', s); }
    if (a && E.state.playAbn) M.pause();
  }

  /* ================= 對外 ================= */
  const items = (x, full) => (Array.isArray(x) ? x : [x]).map(track).filter(Boolean).map(t => ({ t, mode: full ? 'full' : 'short' }));
  const M = {
    button,
    play(x, p) {
      p = p || {}; let l = items(x, p.full); if (!l.length) return false; if (p.shuffle) l = mix(l); if (p.at) l[0].at = p.at;
      quiet = !!p.quiet && !E.state.playAbn; E._queue = l; orig = null; errRun = 0; jump(0); guard(); return true;
    },
    queue(x, p) { const l = items(x, p && p.full), a = E._audio; if (!l.length) return false; if (!E._queue || !a || a._done) return M.play(x, p); E._queue = E._queue.concat(l); if (orig) orig = orig.concat(l); paint(); if (E.state.playAbn) ahead(); return true; },
    insert(x, p) { const l = items(x, p && p.full), a = E._audio; if (!l.length) return false; if (!E._queue || !a || a._done) return M.play(x, p); E._queue.splice.apply(E._queue, [idx + 1, 0].concat(l)); if (orig) orig = orig.concat(l); paint(); ahead(); return true; },
    prev() { E._plCtl('prev'); },
    set(p) {
      let ok = true;
      if (p.vol != null) { if (ios) ok = false; else { E._AC.vol = VOL * Math.max(0, Math.min(100, p.vol)) / 100; if (E._audio && E.state.playAbn && !E._audio._fo) fade(E._audio, E._AC.vol, .25); } }
      if (p.rep) rep = p.rep;
      if (p.sleep != null) { stopNext = p.sleep === 'song'; slp = +p.sleep > 0 ? Date.now() + p.sleep * 6e4 : 0; }
      if (p.shuf != null && E._queue && p.shuf !== !!orig) {   // 只打散還沒播的；關掉時照原本的順序，從現在這首往下
        if (p.shuf) { orig = E._queue.slice(); E._queue = E._queue.slice(0, idx + 1).concat(mix(E._queue.slice(idx + 1))); } else { E._queue = orig; orig = null; idx = Math.max(0, E._queue.indexOf(E._cur)); }
      }
      paint(); if (E.state.playAbn) ahead(); return ok;
    },
    next() { forth(); },   // 不經過守門員包過的 _onEnded：它會把 2.5 秒內的第二次當成重複事件丟掉
    pause() { if (E.state.playAbn) E._plCtl('toggle'); },
    resume() { const a = E._audio, it = E._cur; if (E.state.playAbn || !a) return; msg = '';
      if (a.error) { if (it.mode === 'mid') it.mode = 'short'; else it.at = a._lastT; jump(idx); }   // 載不到之後再按：從第一個來源重來
      else E._plCtl('toggle'); },
    stop() { E._playerStop(); },
    unlock() {
      els.forEach(a => {
        if (a._ul || a === E._audio || a._it) return;
        try { const u = silence(); a.muted = true; a.src = u; const p = a.play(), off = ok => { if (a.src === u) { a.pause(); a.muted = false; } if (ok) a._ul = true; }; if (p && p.then) p.then(() => off(true), () => off(false)); } catch (e) {}
      });
    },
    setChar() { if (pan) { more = 0; fill(true); } nod(); },
    renderCard(part) {
      const l = ((part && part.tracks) || []).map(track).filter(Boolean), box = el('div', 'mu-card'); if (!l.length) return box;
      if (l.length > 1) { const b = el('button', 'mu-all', '', [icon('play'), el('span', '', f('全部播放（{0} 首）', l.length))]); b.onclick = () => { M.play(l, { full: part.full }); M.unlock(); }; box.appendChild(b); }
      const add = (a, z) => l.slice(a, z).forEach(t => box.appendChild(row(t, x => M.play(x, { full: part.full }))));
      add(0, 5); if (l.length > 6) { const b = el('button', 'mu-more', f('顯示全部 {0} 首', l.length)); b.onclick = () => { b.remove(); add(5); }; box.appendChild(b); } else add(5);
      return box;
    },
    run(p) {
      const a = p && p.action;
      if (a === 'next') M.next(); else if (a === 'pause') M.pause(); else if (a === 'stop') M.stop(); else if (a === 'queue') M.queue(p.tracks, { full: p.full, quiet: true });
      else if (p && p.tracks && p.tracks.length) M.play(p.tracks, { full: p.full, quiet: true });   // quiet：被擋就只留卡片上的播放鈕，不出播放列
    },
    get state() { const a = E._audio, it = E._cur; return { playing: !!E.state.playAbn, abn: it ? it.t.abn : '', mode: it ? it.mode : '', index: idx, total: E._queue ? E._queue.length : 0, time: a ? a.currentTime : 0, msg, cur: it && it.t, next: E._queue ? E._queue.slice(idx + 1, idx + 6).map(x => x.t) : [], vol: Math.round(E._AC.vol / VOL * 100), rep, shuf: !!orig, sleep: stopNext ? 'song' : slp ? Math.max(1, Math.round((slp - Date.now()) / 6e4)) : 0 }; },
    openPanel() { if (!pan) openPanel(); }, closePanel,
    destroy() { E._playerStop(); closePanel(); bar.remove(); dead = true; removeEventListener('pagehide', give); removeEventListener('resize', place); document.removeEventListener('visibilitychange', nod); },
    _e: E, _els: els
  };
  if (api.incoming !== false) addEventListener('pagehide', give);
  addEventListener('resize', place); document.addEventListener('visibilitychange', nod);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', place);
  if (api.incoming !== false) take();
  return M;
}
