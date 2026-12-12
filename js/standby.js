/* ---------- 待機畫面 ----------
   全螢幕的時鐘＋隨機卡面（預設只抽限定卡），慢慢放大的卡面每隔一段時間交叉淡入換一張；
   畫面上另外有日期、進行中活動的剩餘時間、正在播放的歌。手機橫放在充電座上、或電腦閒置時當成桌面時鐘用。
   - 待機時用 Wake Lock 讓螢幕不要自己暗掉（支援的瀏覽器才有：iOS 16.4+、Android Chrome、電腦 Chrome／Edge）；
     Android 與電腦另外進全螢幕（iPhone 的 Safari 不給網頁全螢幕）：從選單點開就直接進；閒置自動進入或從 App 捷徑開時
     瀏覽器不准網頁自己全螢幕（要使用者按一下），所以電腦上第一次點畫面就進全螢幕；右上角「全螢幕」按鈕或按 F 隨時切換。
   - 省電（預設）：卡面靜止不動（「動態卡面」才慢慢縮放）、不顯示秒數時時鐘一分鐘才重畫一次、
     畫面整體調暗（OLED 螢幕暗的地方幾乎不耗電）、22:00～07:00 自動再調暗並放慢換卡、切到背景時停掉換卡與時鐘。
   - 防烙印：時鐘每分鐘微微換位置。
   - 點一下叫出按鈕（換下一張、設定、離開），3 秒後自己收起；左右滑換上一張／下一張；Esc 或返回鍵離開。
   - 卡面直連 sekai.best 的公開素材站（webp 約 200～400 KB），一律 no-referrer（素材站會擋帶本站 Referer 的請求）。
   用法：const m = await import('./js/standby.js'); const h = m.openStandby({ asset, cards, names, colors, tr, info, onClose })
     cards：data/cards-index.js 的 CARDS（[id, 角色, 稀有度, 屬性, 取得類別, 支援團, 卡池, 卡名, 素材名, 有圖, 特訓後]）
     info()：回傳 { ev: { name, end(毫秒) } | null, song: { title, playing } | null,
                   me: { rank, score, up: { rank, gap } | null, down: { rank, lead } | null } | null }，每次重畫時讀
     ctl(動作)：'prev'／'toggle'／'next'，待機畫面上的大按鈕控制站內播放器
   - 活動結束前 60 分鐘、10 分鐘各提醒一次（畫面亮起＋橫幅，可加提示音；Android 會震動）
     回傳 { close() } */

const KEY = 'sekai-standby';
const DEF = { pool: 'limited', ch: 0, every: 60, sec: false, h12: false, idle: 0, info: true, dim: 0.3, night: true, motion: false, me: true, remind: true, chime: true };
const REMIND = [60, 10];   // 活動結束前幾分鐘提醒
const LIMITED = [2, 3, 4, 5, 6];   // cards-index.js 的 SUPPLY：期間限定、彩 Fes、花 Fes、團體活動限定、合作限定
const FES = [3, 4];
/* 播放鍵：細線圖示（stroke 1.3，跟著文字顏色） */
const svg = d => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
const ICON = { prev: svg('M6 5v14M19 5.5 9 12l10 6.5z'), next: svg('M18 5v14M5 5.5 15 12 5 18.5z'), play: svg('M8 5.5v13L19 12z'), pause: svg('M9 5.5v13M15 5.5v13') };

export function loadSettings() {
  try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return Object.assign({}, DEF); }
}
function saveSettings(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }

const CSS = `
.sb{position:fixed;inset:0;z-index:2147483000;background:#05070d;color:#fff;overflow:hidden;user-select:none;-webkit-user-select:none;touch-action:none;animation:sbIn .5s ease}
.sb.nocur{cursor:none}
@keyframes sbIn{from{opacity:0}to{opacity:1}}
.sb-img{position:absolute;inset:-2%;width:104%;height:104%;object-fit:cover;opacity:0;transition:opacity 1.2s ease}
.sb-img.on{opacity:1}
.sb.kb .sb-img.on{animation:sbKen var(--sb-dur,30s) linear forwards}
.sb-dim{position:absolute;inset:0;background:#000;opacity:var(--sb-dim,.3);transition:opacity 3s ease}
@keyframes sbKen{from{transform:scale(1) translate3d(0,0,0)}to{transform:scale(1.08) translate3d(-1%,-1%,0)}}
@media (prefers-reduced-motion:reduce){.sb-img.on{animation:none}.sb-img{transition:none}}
.sb-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.42) 0%,rgba(0,0,0,0) 34%,rgba(0,0,0,0) 52%,rgba(0,0,0,.62) 100%)}
.sb{--sb-f:'Inter Tight',-apple-system,'SF Pro Display','Helvetica Neue','PingFang TC','Noto Sans TC',system-ui,sans-serif;font-family:var(--sb-f)}
.sb-main{position:absolute;left:max(6vw,env(safe-area-inset-left,0px));bottom:max(8vh,calc(env(safe-area-inset-bottom,0px) + 24px));transition:transform 2s ease;text-shadow:0 1px 24px rgba(0,0,0,.45)}
.sb-date{margin:0 0 1.6vmin .5vmin;font-size:clamp(10px,1.6vmin,15px);font-weight:500;letter-spacing:.34em;text-transform:uppercase;opacity:.78}
.sb-time{font-family:var(--sb-f);font-weight:200;font-size:clamp(76px,21vmin,280px);line-height:.84;letter-spacing:-.05em;font-variant-numeric:tabular-nums;font-feature-settings:'tnum';white-space:nowrap}
.sb-c{display:inline-block;opacity:.42;margin:0 .015em;transform:translateY(-.05em)}
.sb-sec{display:inline-block;vertical-align:top;margin:.2em 0 0 .3em;font-size:.22em;font-weight:300;letter-spacing:.02em;opacity:.55}
.sb-ap{display:inline-block;vertical-align:top;margin:.36em 0 0 .45em;font-size:.15em;font-weight:500;letter-spacing:.24em;opacity:.7}
.sb-rule{width:min(34vw,380px);height:1px;margin:3vmin 0 2.4vmin .5vmin;background:linear-gradient(90deg,rgba(255,255,255,.62),rgba(255,255,255,0))}
.sb-rule[hidden]{display:none}
.sb-stats{display:flex;align-items:flex-start;gap:clamp(20px,4.6vmin,64px);margin-left:.5vmin}
.sb-st{min-width:0;max-width:28vw}
.sb-st[hidden]{display:none}
.sb-st small{display:flex;align-items:center;gap:.7em;margin-bottom:.75em;font-size:clamp(9px,1.25vmin,12px);font-weight:500;letter-spacing:.3em;text-transform:uppercase;opacity:.58}
.sb-ev small::before{content:'';width:5px;height:5px;border-radius:50%;background:var(--sb-acc,#0eb3c5);box-shadow:0 0 8px var(--sb-acc,#0eb3c5);flex:none}
.sb-st b{display:block;font-size:clamp(17px,3.1vmin,32px);font-weight:300;letter-spacing:-.01em;line-height:1.15;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sb-st em{display:block;margin-top:.45em;font-style:normal;font-size:clamp(10px,1.45vmin,14px);font-weight:400;letter-spacing:.02em;opacity:.62;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sb-alert{position:absolute;left:50%;top:max(18px,env(safe-area-inset-top,0px));z-index:2;transform:translateX(-50%);display:flex;align-items:center;gap:.8em;max-width:calc(100vw - 32px);padding:.85em 1.6em;border-radius:var(--r-pill);background:rgba(8,10,18,.6);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1px solid var(--sb-acc,#0eb3c5);color:#fff;font:500 clamp(13px,2.2vmin,19px) var(--sb-f);letter-spacing:.06em;box-shadow:0 10px 40px rgba(0,0,0,.4);white-space:nowrap}
.sb-alert::before{content:'';width:8px;height:8px;border-radius:50%;background:var(--sb-acc,#0eb3c5);box-shadow:0 0 12px var(--sb-acc,#0eb3c5);flex:none;animation:sbPulse 1.2s ease-in-out 6}
.sb-alert[hidden]{display:none}
@keyframes sbPulse{50%{transform:scale(1.7);opacity:.5}}
.sb-play{position:absolute;right:max(6vw,env(safe-area-inset-right,0px));bottom:max(18vh,calc(env(safe-area-inset-bottom,0px) + 90px));display:flex;align-items:center;gap:20px;opacity:0;pointer-events:none;transition:opacity .25s}
.sb.ui .sb-play{opacity:1;pointer-events:auto}
.sb-play[hidden]{display:none}
.sb-play button{width:68px;height:68px;border-radius:50%;border:1px solid rgba(255,255,255,.32);background:rgba(8,10,18,.28);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:#fff;cursor:pointer;display:grid;place-items:center;padding:0;transition:background .2s,border-color .2s}
.sb-play button:active{background:rgba(255,255,255,.16)}
.sb-play button[data-p="toggle"]{width:84px;height:84px;border-color:rgba(255,255,255,.6)}
.sb-play svg{width:38%;height:38%;fill:none;stroke:currentColor;stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round}
@media (orientation:portrait){.sb-play{right:auto;left:50%;transform:translateX(-50%);bottom:max(20vh,calc(env(safe-area-inset-bottom,0px) + 120px))}}
@media (orientation:portrait){.sb-alert{top:max(74px,calc(env(safe-area-inset-top,0px) + 70px))}}
.sb-card{position:absolute;right:max(5vw,env(safe-area-inset-right,0px));bottom:max(5vh,calc(env(safe-area-inset-bottom,0px) + 14px));max-width:42vw;text-align:right;font-size:clamp(9px,1.25vmin,12px);font-weight:500;letter-spacing:.26em;text-transform:uppercase;opacity:.72;text-shadow:0 1px 10px rgba(0,0,0,.7);line-height:1.6}
.sb-card b{display:block;margin-bottom:.2em;font-size:1.45em;font-weight:300;letter-spacing:.02em;text-transform:none;opacity:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sb-tag{display:inline-block;margin-left:.8em;padding:.05em .7em;border-radius:var(--r-pill);border:1px solid var(--sb-acc,#0eb3c5);font-size:.9em;font-weight:500;letter-spacing:.2em;text-shadow:none}
@media (orientation:portrait){
  .sb-main{left:0;right:0;bottom:auto;top:max(11vh,calc(env(safe-area-inset-top,0px) + 44px));text-align:center}
  .sb-date{margin-left:0}
  .sb-time{font-size:clamp(72px,26vw,220px)}
  .sb-rule{margin:3.2vmin auto 2.6vmin;width:min(52vw,320px);background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.62),rgba(255,255,255,0))}
  .sb-stats{justify-content:center;flex-wrap:wrap;margin:0 auto;max-width:90vw;row-gap:3vmin}
  .sb-st{max-width:44vw;text-align:center}
  .sb-st small{justify-content:center}
  .sb-st em{white-space:normal;line-height:1.45}
  .sb-card{left:8vw;right:8vw;max-width:none;text-align:center}
  .sb-shade{background:linear-gradient(180deg,rgba(0,0,0,.55) 0%,rgba(0,0,0,0) 42%,rgba(0,0,0,0) 70%,rgba(0,0,0,.55) 100%)}
}
.sb-ctl{position:absolute;top:max(14px,env(safe-area-inset-top,0px));right:max(14px,env(safe-area-inset-right,0px));display:flex;gap:8px;opacity:0;pointer-events:none;transition:opacity .25s}
.sb.ui .sb-ctl{opacity:1;pointer-events:auto}
.sb-ctl button,.sb-set button{min-height:38px;padding:0 16px;border:1px solid rgba(255,255,255,.24);border-radius:var(--r-pill);background:rgba(8,10,18,.5);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#fff;font:500 13px var(--sb-f);letter-spacing:.08em;cursor:pointer}
.sb-set{position:absolute;top:max(64px,calc(env(safe-area-inset-top,0px) + 60px));right:max(14px,env(safe-area-inset-right,0px));width:min(360px,calc(100vw - 28px));max-height:calc(100vh - 90px);overflow:auto;padding:14px;border-radius:18px;background:rgba(10,14,28,.82);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.16);font:400 13px var(--sb-f);touch-action:pan-y}
.sb-set[hidden]{display:none}
.sb-set h4{margin:14px 0 8px;font-size:12px;letter-spacing:.12em;opacity:.78;font-weight:500}
.sb-set h4:first-child{margin-top:0}
.sb-row{display:flex;flex-wrap:wrap;gap:6px}
.sb-set button{min-height:38px;padding:0 12px;font-size:13px}
.sb-set button.tg::before{content:'○ ';opacity:.7}
.sb-set button.tg[aria-pressed="true"]::before{content:'✓ ';opacity:1}
.sb-setx{float:right;margin:-4px -4px 0 8px;width:38px;padding:0!important;font-size:15px!important}
.sb-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.sb-hint{top:auto;bottom:max(16vh,calc(env(safe-area-inset-bottom,0px) + 110px));padding:10px 18px;border-radius:var(--r-pill);background:rgba(8,10,18,.6);font-size:14px;opacity:1;white-space:nowrap;max-width:90vw;text-align:center}
.sb-set button[aria-pressed="true"]{background:#0eb3c5;border-color:#0eb3c5;color:#0b1020}
.sb-set select{width:100%;min-height:36px;border-radius:10px;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.08);color:#fff;font:400 14px var(--sb-f);padding:0 10px}
.sb-set select option{color:#111}
.sb-note{margin-top:10px;font-size:11px;line-height:1.6;opacity:.7;font-weight:500}
.sb-msg{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font:300 15px var(--sb-f);letter-spacing:.08em;opacity:.8}
`;

const TOG = ['sec', 'info', 'night', 'motion', 'me', 'remind', 'chime'];   // 開關型選項（可以複選），其餘是單選
export function openStandby(o) {
  const tr = o.tr || (x => x);
  const T = (s, ...a) => { let t = tr(s); a.forEach((v, i) => { t = t.split('{' + i + '}').join(String(v)); }); return t; };
  let cfg = loadSettings();
  if (!(+cfg.every >= 5)) cfg.every = DEF.every;   // 存壞的設定（0、非數字）：以前換卡計時器變成 0 毫秒，卡面不停地換、一直抓圖
  /* 時鐘用 Inter Tight 的細字重（200／300／500，只有拉丁字與數字，約 40 KB）：只在打開待機畫面時才載，載到之前用系統字 */
  if (!document.getElementById('sb-font')) { const l = document.createElement('link'); l.id = 'sb-font'; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Inter+Tight:wght@200;300;500&display=swap'; document.head.appendChild(l); }
  if (!document.getElementById('sb-css')) { const st = document.createElement('style'); st.id = 'sb-css'; st.textContent = CSS; document.head.appendChild(st); }

  const root = document.createElement('div');
  root.className = 'sb'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', tr('待機畫面'));
  const prevFocus = document.activeElement;
  root.innerHTML = '<img class="sb-img" alt="" decoding="async"><img class="sb-img" alt="" decoding="async"><div class="sb-dim"></div><div class="sb-shade"></div>'
    + '<div class="sb-main"><div class="sb-date"></div><div class="sb-time" aria-live="off"></div><div class="sb-rule" hidden></div><div class="sb-stats">'
      + '<div class="sb-st sb-ev" hidden><small></small><b></b><em></em></div><div class="sb-st sb-me" hidden><small></small><b></b><em></em></div><div class="sb-st sb-song" hidden><small></small><b></b><em></em></div></div></div>'
    + '<div class="sb-card"></div><div class="sb-alert" role="alert" hidden></div>'
    + '<div class="sb-play" hidden><button type="button" data-p="prev">' + ICON.prev + '</button><button type="button" data-p="toggle">' + ICON.play + '</button><button type="button" data-p="next">' + ICON.next + '</button></div>'
    + '<div class="sb-ctl"><button type="button" data-a="next"></button><button type="button" data-a="fs" hidden></button><button type="button" data-a="set"></button><button type="button" data-a="close"></button></div>'
    + '<div class="sb-set" hidden></div><div class="sb-msg" hidden></div><div class="sb-msg sb-hint" role="status" hidden></div>';
  const $ = q => root.querySelector(q);
  const imgs = [...root.querySelectorAll('.sb-img')];
  imgs.forEach(i => { i.referrerPolicy = 'no-referrer'; });
  $('[data-a="next"]').textContent = tr('下一張');
  $('[data-p="prev"]').setAttribute('aria-label', tr('上一首')); $('[data-p="toggle"]').setAttribute('aria-label', tr('播放／暫停')); $('[data-p="next"]').setAttribute('aria-label', tr('下一首'));
  $('.sb-ev small').textContent = tr('剩餘時間'); $('.sb-me small').textContent = tr('我的名次'); $('.sb-song small').textContent = tr('正在播放');
  $('[data-a="set"]').textContent = tr('設定');
  $('[data-a="close"]').textContent = tr('離開');
  /* 對話框底下的網站設成 inert：Tab 不會跑到看不見的頁面上，關掉時還原 */
  const inerted = [...document.body.children].filter(el => !el.inert && el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE');
  inerted.forEach(el => { el.inert = true; });
  document.body.appendChild(root);

  /* ---- 卡面輪播 ---- */
  let pool = [], hist = [], hi = -1, front = 0, rotT = 0, loading = 0, closed = false;
  const pickPool = () => {
    const rows = (o.cards || []).filter(c => c && c[9] !== 0 && c[8]);
    let p = rows.filter(c => cfg.pool === 'fes' ? FES.includes(c[4]) : cfg.pool === 'all4' ? (c[2] === 4) : (LIMITED.includes(c[4]) && c[2] >= 3));
    if (cfg.ch) p = p.filter(c => c[1] === +cfg.ch);
    if (!p.length && cfg.ch) p = rows.filter(c => c[1] === +cfg.ch && c[2] >= 3);   // 這個角色在這個範圍沒有卡：改抽這個角色的 ★3／★4
    pool = p;
  };
  const artOf = c => {
    const trained = c[10] === 1 || ((c[2] === 3 || c[2] === 4) && Math.random() < 0.6);   // ★3／★4 六成機率用特訓後
    return o.asset + '/character/member/' + c[8] + '/card_' + (trained && c[2] !== 9 ? 'after_training' : 'normal') + '.webp';
  };
  const msg = t => { const m = $('.sb-msg'); m.hidden = !t; m.textContent = t || ''; };
  let fails = 0;   // 連續載不到幾張：素材站被擋時不要無限快速重試
  const show = (c, url) => {
    const id = ++loading;
    const im = new Image(); im.referrerPolicy = 'no-referrer'; im.decoding = 'async';
    im.onload = () => {
      if (id !== loading) return;
      fails = 0;
      const back = imgs[1 - front];
      back.src = url; back.style.setProperty('--sb-dur', (cfg.every * (isNight() ? 3 : 1) + 4) + 's');
      back.classList.remove('on'); void back.offsetWidth; back.classList.add('on');
      imgs[front].classList.remove('on'); front = 1 - front;
      const nm = (o.names || {})[c[1]] || '';
      const tag = LIMITED.includes(c[4]) ? (FES.includes(c[4]) ? 'Fes' : tr('限定')) : '';
      $('.sb-card').innerHTML = '';
      const b = document.createElement('b'); b.textContent = c[7] || ''; $('.sb-card').appendChild(b);
      /* 卡名、角色名、限定標籤：畫面上靠排版分開，複製或讀屏時用「・」隔開，不要連成一串 */
      const sep = () => { const x = document.createElement('span'); x.className = 'sb-sr'; x.textContent = ' · '; return x; };
      if (nm) { $('.sb-card').appendChild(sep()); const n = document.createElement('span'); n.textContent = nm; $('.sb-card').appendChild(n); }
      if (tag) { $('.sb-card').appendChild(sep()); const s = document.createElement('span'); s.className = 'sb-tag'; s.textContent = tag; $('.sb-card').appendChild(s); }
      root.style.setProperty('--sb-acc', (o.colors || {})[c[1]] || '#0eb3c5');
      msg('');
    };
    im.onerror = () => {   // 這張載不到就換下一張；連續 5 張都不行就停下來說明，照換卡間隔再試
      if (id !== loading) return;
      if (++fails >= 5) { fails = 0; msg(tr('卡面暫時載不到，稍後自動重試')); sched(); return; }
      step(1, true);
    };
    im.src = url;
  };
  const step = (dir, skip) => {
    if (!pool.length) { msg(tr('沒有符合條件的卡面')); return; }
    if (dir < 0 && hi > 0) { hi--; const h = hist[hi]; show(h.c, h.u); }
    else if (dir > 0 && hi < hist.length - 1 && !skip) { hi++; const h = hist[hi]; show(h.c, h.u); }
    else {
      let c = pool[Math.floor(Math.random() * pool.length)];
      for (let k = 0; k < 6 && hist.length && hist.slice(-12).some(h => h.c === c); k++) c = pool[Math.floor(Math.random() * pool.length)];   // 最近 12 張不重複
      const h = { c, u: artOf(c) };
      if (skip && hi >= 0) hist[hi] = h; else { hist.push(h); if (hist.length > 50) hist.shift(); hi = hist.length - 1; }
      show(h.c, h.u);
    }
    sched();
  };
  const isNight = () => { const h = new Date().getHours(); return cfg.night && (h >= 22 || h < 7); };
  /* 下一次換卡：夜間間隔拉長三倍；切到背景時不排（回到前景再排），省電也省流量 */
  function sched() { clearTimeout(rotT); rotT = 0; if (document.hidden || closed) return; rotT = setTimeout(() => step(1), cfg.every * 1000 * (isNight() ? 3 : 1)); }
  const applyLook = () => { root.classList.toggle('kb', !!cfg.motion); const al = root.querySelector('.sb-alert'); root.style.setProperty('--sb-dim', al && !al.hidden ? '0' : String(isNight() ? Math.max(cfg.dim, 0.6) : cfg.dim)); };   // 提醒橫幅出現時整個畫面亮起來

  /* ---- 時鐘與資訊 ---- */
  const lang = document.documentElement.lang || 'zh-Hant-TW';
  let dateFmt; try { dateFmt = new Intl.DateTimeFormat(lang, { month: 'long', day: 'numeric', weekday: 'long' }); } catch (e) { dateFmt = null; }
  const pad = n => String(n).padStart(2, '0');
  const left = ms => {
    const m = Math.max(0, Math.floor(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    return d ? T('{0} 天 {1} 小時', d, h) : h ? T('{0} 小時 {1} 分', h, mm) : mm < 1 ? tr('不到 1 分') : T('{0} 分', mm);   // 最後一分鐘不要顯示「0 分」，像已經結束
  };
  let nf; try { nf = new Intl.NumberFormat(lang); } catch (e) { nf = { format: x => String(x) }; }
  /* 活動結束前提醒：開啟時已經過了的門檻不補報（例如剩 30 分鐘才打開，只會等 10 分鐘那次） */
  const fired = {}; let alertT = 0, actx = null, evKey = '';
  try { actx = cfg.chime && (window.AudioContext || window.webkitAudioContext) ? new (window.AudioContext || window.webkitAudioContext)() : null; if (actx && actx.suspend) actx.suspend(); } catch (e) { actx = null; }   // 在使用者點開的當下建立，之後才叫得出聲；平常暫停不耗電
  const chime = () => {
    if (!cfg.chime || !actx) return;
    const go = () => { try { const t0 = actx.currentTime; [0, 0.28, 0.56].forEach((d, i) => { const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = [880, 1175, 1568][i]; g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.25, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.5); o.connect(g).connect(actx.destination); o.start(t0 + d); o.stop(t0 + d + 0.55); }); setTimeout(() => { try { actx.suspend(); } catch (e) {} }, 1500); } catch (e) {} };
    try { (actx.resume ? actx.resume() : Promise.resolve()).then(go, () => {}); } catch (e) {}
  };
  const remind = mins => {
    const a = $('.sb-alert'); a.textContent = T('活動將在 {0} 分鐘後結束', mins); a.hidden = false;
    root.style.setProperty('--sb-dim', '0'); chime();
    try { if (window.sekaiHaptic) window.sekaiHaptic.alarm(); else if (navigator.vibrate) navigator.vibrate([200, 120, 200]); } catch (e) {}   // js/haptics.js：照「震動回饋」設定
    clearTimeout(alertT); alertT = setTimeout(() => { a.hidden = true; applyLook(); }, 30000);
  };
  let tickT = 0, lastMin = -1;
  const tick = () => {
    const d = new Date();
    let hh = d.getHours(), ap = '';
    if (cfg.h12) { ap = hh < 12 ? 'AM' : 'PM'; hh = hh % 12 || 12; }
    $('.sb-time').innerHTML = (cfg.h12 ? hh : pad(hh)) + '<span class="sb-c">:</span>' + pad(d.getMinutes()) + (cfg.sec ? '<span class="sb-sec">' + pad(d.getSeconds()) + '</span>' : '') + (ap ? '<span class="sb-ap">' + ap + '</span>' : '');
    $('.sb-date').textContent = dateFmt ? dateFmt.format(d) : d.toLocaleDateString();
    let inf = {}; try { inf = (o.info && o.info()) || {}; } catch (e) {}
    const ev = cfg.info && inf.ev && inf.ev.end > Date.now() ? inf.ev : null;
    $('.sb-ev').hidden = !ev;
    if (ev) { $('.sb-ev b').textContent = left(ev.end - Date.now()); $('.sb-ev em').textContent = ev.name || tr('活動'); }
    const sg = inf.song && inf.song.title ? inf.song : null;
    $('.sb-song').hidden = !(sg && cfg.info);
    if (sg) { $('.sb-song b').textContent = sg.title; $('.sb-song em').textContent = sg.playing ? tr('播放中') : tr('已暫停'); }
    $('.sb-play').hidden = !sg;
    if (sg) { const want = sg.playing ? 'pause' : 'play', tg = $('[data-p="toggle"]'); if (tg.dataset.ic !== want) { tg.dataset.ic = want; tg.innerHTML = ICON[want]; } }
    /* 我的名次：綁定玩家 ID 才有；離上一檔差多少、領先下一檔多少 */
    const me = cfg.me && inf.me && inf.me.rank ? inf.me : null;
    $('.sb-me').hidden = !me;
    if (me) {
      $('.sb-me b').textContent = '#' + nf.format(me.rank);
      const parts = me.score != null ? [nf.format(me.score) + ' P'] : [];
      if (me.up && me.up.gap > 0) parts.push(T('距 #{0} 還差 {1}', nf.format(me.up.rank), nf.format(me.up.gap)));
      else if (me.down && me.down.lead >= 0) parts.push(T('領先 #{0} {1}', nf.format(me.down.rank), nf.format(me.down.lead)));
      $('.sb-me em').textContent = parts.join(' · ');
      if (me.up && me.up.gap > 0 && me.down && me.down.lead >= 0) $('.sb-me em').title = T('領先 #{0} {1}', nf.format(me.down.rank), nf.format(me.down.lead));
    }
    $('.sb-rule').hidden = $('.sb-ev').hidden && $('.sb-me').hidden && $('.sb-song').hidden;
    /* 結束前提醒 */
    if (inf.ev && inf.ev.end) {
      const k = String(inf.ev.end); if (k !== evKey) { evKey = k; REMIND.forEach(m => { fired[m] = inf.ev.end - Date.now() <= m * 60000; }); }
      const left = inf.ev.end - Date.now();
      if (cfg.remind && left > 0) for (const m of REMIND) { if (!fired[m] && left <= m * 60000) { fired[m] = true; remind(Math.max(1, Math.round(left / 60000))); break; } }
    }
    if (d.getMinutes() !== lastMin) {   // 防烙印：每分鐘換個位置（±1.2% 畫面）
      lastMin = d.getMinutes();
      const r = () => ((Math.random() * 2 - 1) * 1.2).toFixed(2);
      $('.sb-main').style.transform = 'translate(' + r() + 'vw,' + r() + 'vh)';
    }
    applyLook();
    clearTimeout(tickT); tickT = 0;
    if (document.hidden || closed) return;   // 背景不重畫，回前景時 onVis 再叫一次
    const n = Date.now();
    tickT = setTimeout(tick, cfg.sec ? 1000 - (n % 1000) + 5 : 60000 - (n % 60000) + 20);   // 沒顯示秒數：對齊到下一分鐘才重畫
  };

  /* ---- 螢幕常亮、全螢幕 ---- */
  let lock = null, wentFs = false, fsTried = false;
  const wake = async () => { try { if (navigator.wakeLock && document.visibilityState === 'visible') { const l = await navigator.wakeLock.request('screen'); if (closed) { l.release().catch(() => {}); return; } lock = l; } } catch (e) { lock = null; } };   // 還沒拿到鎖就關掉待機畫面：以前鎖在關掉之後才到手、沒人釋放，螢幕一直亮著
  const onVis = () => { if (document.visibilityState === 'visible') { wake(); tick(); sched(); } else { clearTimeout(tickT); clearTimeout(rotT); } };
  document.addEventListener('visibilitychange', onVis);
  wake();
  const fsOK = !document.documentElement.classList.contains('os-ios') && !!root.requestFullscreen && document.fullscreenEnabled !== false;
  const fsSync = () => { const b = $('[data-a="fs"]'); b.hidden = !fsOK; b.textContent = document.fullscreenElement ? tr('離開全螢幕') : tr('全螢幕'); };
  const fsOn = () => { fsTried = true; if (!fsOK || document.fullscreenElement) return; try { root.requestFullscreen({ navigationUI: 'hide' }).then(() => { wentFs = true; if (closed) document.exitFullscreen().catch(() => {}); }).catch(() => {}); } catch (e) {} };
  const fsToggle = () => { if (document.fullscreenElement) { fsTried = true; document.exitFullscreen().catch(() => {}); } else fsOn(); };
  document.addEventListener('fullscreenchange', fsSync);
  fsSync();
  try {
    const coarse = matchMedia('(pointer: coarse)').matches;
    if (fsOK && (coarse || o.fullscreen)) {
      if (o.fsPending) { fsTried = true; o.fsPending.then(ok => { if (ok) wentFs = true; if (ok && closed) document.exitFullscreen().catch(() => {}); fsSync(); }); }   // 站內已經在點擊當下請求了（點擊的「使用者操作」撐不過載入模組的時間）
      else fsOn();
    }
  } catch (e) {}

  /* ---- 操作 ---- */
  let uiT = 0;
  /* 按鈕收起時同時設 inert：看不見的按鈕不能被 Tab 走到 */
  const ui = on => { root.classList.toggle('ui', on); root.classList.toggle('nocur', !on); $('.sb-ctl').inert = !on; $('.sb-play').inert = !on; clearTimeout(uiT); if (on && $('.sb-set').hidden) uiT = setTimeout(() => ui(false), 3200); };
  const setPanel = () => {
    const P = $('.sb-set');
    const chip = (k, v, label) => '<button type="button" data-k="' + k + '" data-v="' + v + '" aria-pressed="' + (String(cfg[k]) === String(v)) + '"' + (TOG.includes(k) ? ' class="tg"' : '') + '>' + label + '</button>';
    const names = o.names || {};
    P.innerHTML = '<button type="button" class="sb-setx" data-a="setx" aria-label="' + tr('關閉設定') + '">✕</button><h4>' + tr('卡面範圍') + '</h4><div class="sb-row">' + chip('pool', 'limited', tr('限定卡')) + chip('pool', 'fes', tr('Fes 限定')) + chip('pool', 'all4', tr('所有 ★4')) + '</div>'
      + '<h4>' + tr('角色') + '</h4><select data-k="ch"><option value="0">' + tr('全部角色') + '</option>' + Object.keys(names).map(id => '<option value="' + id + '"' + (+cfg.ch === +id ? ' selected' : '') + '>' + names[id] + '</option>').join('') + '</select>'
      + '<h4>' + tr('換卡間隔') + '</h4><div class="sb-row">' + chip('every', 30, T('{0} 秒', 30)) + chip('every', 60, T('{0} 分', 1)) + chip('every', 180, T('{0} 分', 3)) + chip('every', 600, T('{0} 分', 10)) + '</div>'
      + '<h4>' + tr('省電') + '</h4><div class="sb-row">' + chip('dim', 0, tr('原亮度')) + chip('dim', 0.3, tr('調暗')) + chip('dim', 0.55, tr('更暗')) + '</div><div class="sb-row" style="margin-top:6px">' + chip('night', true, tr('夜間自動調暗')) + chip('motion', true, tr('動態卡面')) + '</div>'
      + '<h4>' + tr('時鐘') + '</h4><div class="sb-row">' + chip('h12', false, tr('24 小時制')) + chip('h12', true, tr('12 小時制')) + '</div><div class="sb-row" style="margin-top:6px">' + chip('sec', true, tr('顯示秒數')) + chip('info', true, tr('顯示活動與歌曲')) + chip('me', true, tr('顯示我的名次')) + '</div>'
      + '<h4>' + tr('活動結束提醒') + '</h4><div class="sb-row">' + chip('remind', true, tr('結束前 60／10 分鐘提醒')) + chip('chime', true, tr('提示音')) + '</div>'
      + '<h4>' + tr('閒置自動進入') + '</h4><div class="sb-row">' + chip('idle', 0, tr('關閉')) + chip('idle', 1, T('{0} 分', 1)) + chip('idle', 3, T('{0} 分', 3)) + chip('idle', 5, T('{0} 分', 5)) + chip('idle', 10, T('{0} 分', 10)) + '</div>'
      + '<div class="sb-note">' + tr('待機時螢幕會保持亮著（瀏覽器支援時）；點一下畫面叫出按鈕，左右滑換卡，返回鍵或 Esc 離開。') + '</div>' + (fsOK ? '<div class="sb-note">' + tr('電腦：按 F 或右上角「全螢幕」切換全螢幕；全螢幕時按 Esc 先退出全螢幕，再按一次離開待機畫面。') + '</div>' : '')
      + '<div class="sb-note">' + tr('最省電的用法：維持調暗、關掉動態卡面與秒數、換卡間隔拉長；22:00～07:00 會自動更暗、換卡放慢。長時間待機建議接上充電。') + '</div>';
  };
  const applyCfg = (k, v, toggle) => {
    if (toggle) cfg[k] = !cfg[k];
    else cfg[k] = (k === 'h12') ? (v === 'true') : (k === 'pool' ? v : +v);
    applyLook();
    saveSettings(cfg); setPanel();
    if (k === 'pool' || k === 'ch') { pickPool(); hist = []; hi = -1; step(1); }
    if (k === 'every' || k === 'night') sched();
    if (k === 'chime' && cfg.chime && !actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.suspend) actx.suspend(); } catch (e) { actx = null; } }   // 這一下點擊就是使用者操作，現在建立才叫得出聲
    if (o.onCfg) o.onCfg(cfg);
    tick();
  };
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b && b.dataset.p) { try { o.ctl && o.ctl(b.dataset.p); } catch (er) {} ui(true); setTimeout(tick, 350); return; }
    if (b && b.dataset.a === 'close') { close(); return; }
    if (b && b.dataset.a === 'next') { step(1); ui(true); return; }
    if (b && b.dataset.a === 'fs') { fsToggle(); ui(true); return; }
    if (b && b.dataset.a === 'set') { const P = $('.sb-set'); P.hidden = !P.hidden; if (!P.hidden) setPanel(); ui(true); return; }
    if (b && b.dataset.a === 'setx') { $('.sb-set').hidden = true; ui(true); $('[data-a="set"]').focus(); return; }
    if (b && b.dataset.k) { const k = b.dataset.k; applyCfg(k, b.dataset.v, TOG.includes(k)); return; }
    if (e.target.closest('.sb-set')) return;
    if (!$('.sb-set').hidden) { $('.sb-set').hidden = true; ui(true); return; }
    if (!fsTried && fsOK && !document.fullscreenElement && matchMedia('(pointer: fine)').matches) { fsOn(); ui(true); return; }   // 閒置自動進入／App 捷徑開的：電腦上第一次點畫面就進全螢幕
    ui(!root.classList.contains('ui'));
  });
  root.addEventListener('change', e => { const s = e.target; if (s.dataset && s.dataset.k === 'ch') applyCfg('ch', s.value); });
  let sx = null, sy = 0;
  root.addEventListener('touchstart', e => { if (e.target.closest('.sb-set')) { sx = null; return; } const t = e.touches[0]; sx = t.clientX; sy = t.clientY; }, { passive: true });
  root.addEventListener('touchend', e => {
    if (sx == null) return; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy; sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { step(dx < 0 ? 1 : -1); try { window.sekaiHaptic && window.sekaiHaptic.select(); } catch (er) {} }
  }, { passive: true });
  root.addEventListener('mousemove', () => { if (!root.classList.contains('ui')) ui(true); });
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!$('.sb-set').hidden) { $('.sb-set').hidden = true; ui(true); } else close(); }   // 設定開著時先關設定
    else if (e.key === 'Tab' && !root.classList.contains('ui')) ui(true);   // 鍵盤要走到按鈕：先叫出來（解除 inert）
    else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
    else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target && e.target.tagName === 'SELECT')) { e.preventDefault(); fsToggle(); }
  };
  document.addEventListener('keydown', onKey, true);

  function close() {
    if (closed) return; closed = true;
    clearTimeout(rotT); clearTimeout(tickT); clearTimeout(uiT); clearTimeout(alertT);
    try { if (actx && actx.close) actx.close(); } catch (e) {}
    document.removeEventListener('visibilitychange', onVis); document.removeEventListener('keydown', onKey, true); document.removeEventListener('fullscreenchange', fsSync);
    try { if (lock) lock.release(); } catch (e) {}
    try { if (wentFs && document.fullscreenElement) document.exitFullscreen(); } catch (e) {}
    root.style.transition = 'opacity .3s'; root.style.opacity = '0';
    setTimeout(() => root.remove(), 320);
    inerted.forEach(el => { el.inert = false; });
    try { if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true }); } catch (e) {}
    if (o.onClose) o.onClose();
  }

  pickPool(); tick(); step(1); ui(true);
  if (!pool.length) msg(tr('沒有符合條件的卡面'));
  /* 活動資料在開啟後才抓回來：前 10 秒每 2 秒重讀一次，不要等到下一分鐘才出現倒數 */
  [2, 4, 6, 8, 10].forEach(s => setTimeout(() => { if (!closed && !document.hidden) tick(); }, s * 1000));
  /* 第一次開：告訴使用者按鈕會自己收起、怎麼叫回來、怎麼換卡 */
  try {
    if (!localStorage.getItem('sekai-sb-hint')) {
      localStorage.setItem('sekai-sb-hint', '1');
      const h = $('.sb-hint'); h.textContent = matchMedia('(pointer: coarse)').matches ? tr('點一下畫面叫出按鈕 · 左右滑換卡') : tr('移動滑鼠叫出按鈕 · ← → 換卡'); h.hidden = false;
      setTimeout(() => { h.hidden = true; }, 4000);
    }
  } catch (e) {}
  return { close, root };
}
