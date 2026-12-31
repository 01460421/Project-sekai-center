/* ---------- 播放器（Apple Music 風）：js/gx.js 開站後載入，畫面全部自己畫（原生 DOM），音訊照舊交給 js/app.js 的播放引擎 ----------
   引擎（app.js）已經有：連續播放佇列、下一首預先載入與交叉淡入、隨機／重複、鎖定畫面與耳機按鍵（Media Session）、重新整理後接續。
   這支只負責「看得到、摸得到」的部分：
   · 右下角常駐的迷你播放器（沒在播也在，點了選歌）；可在導覽的「快速開關」關掉
   · 全螢幕「正在播放」：大封面、極光背景（顏色取自封面，依歌曲 BPM 呼吸）、進度、上一首／播放／下一首、隨機、重複、完整／試聽
   · 同步歌詞：有 AI 辨識好的歌詞就逐句亮起、自動捲動、點一句跳到那裡；有翻譯一起顯示；沒有的可以請 AI 辨識
   · 接下來播放（佇列）：跳到、移除；把目前佇列存成清單
   · 我的播放清單：最多 10 個、可自訂名稱，加歌（看封面選）、刪歌、上下移、整個播放／隨機播放（存在這台瀏覽器）
   · 下一首的封面與歌詞先抓好；手機往下滑收合、Esc 收合、空白鍵播放暫停、方向鍵快轉
   · SEKAI 電台（曲庫面板最上面）：依團體／角色／推角／心情無限接歌、DJ 串場；邏輯在 js/radio.js，第一次按電台才載入 */

import { show as errShow } from '/js/errmsg.min.js?v=b4612f56ce';   // 錯誤提示：講清楚原因＋重試／回報（js/errmsg.js）
const MAX_PL = 10, PLK = 'sekai-amp-pls';
const UNIT_COL = { ln: '#4455dd', mmj: '#88cc44', vbs: '#ee6644', wxs: '#ffbb33', n25: '#aa66cc', vs: '#44cccc' };
/* 團體名稱表（全播放器只用這一份）：[短名, 正式名]。短名給電台卡片、佇列副標、迷你播放列這種小地方；正式名給標題（電台名稱、正在播放）。
   繁中跟站上其他頁一樣取 js/app.js 的 UNITS（n／full），英文、日文各一份（介面翻譯只認中文字串，團名要自己給） */
const UNIT_L = {
  en: { ln: ['Leo/need', 'Leo/need'], mmj: ['MMJ', 'MORE MORE JUMP!'], vbs: ['VBS', 'Vivid BAD SQUAD'], wxs: ['WxS', 'Wonderlands×Showtime'], n25: ['N25', 'Nightcord at 25:00'], vs: ['VS', 'VIRTUAL SINGER'] },
  ja: { ln: ['レオニ', 'Leo/need'], mmj: ['モモジャン', 'MORE MORE JUMP！'], vbs: ['ビビバス', 'Vivid BAD SQUAD'], wxs: ['ワンダショ', 'ワンダーランズ×ショウタイム'], n25: ['ニーゴ', '25時、ナイトコードで。'], vs: ['バチャシン', 'バーチャル・シンガー'] },
};
const unitName = (u, full) => {
  const l = (document.documentElement.lang || '').slice(0, 2), t = UNIT_L[l] && UNIT_L[l][u];
  if (t) return t[full ? 1 : 0];
  const o = A && A.UNITS && A.UNITS[u];
  return o ? (full ? o.full : o.n) : u;
};
/* 給 js/radio.js 的團名（電台名稱「{0} 電台」用正式名）：做成 getter，切語言後也拿到對的 */
const UNIT_N = {}; ['ln', 'mmj', 'vbs', 'wxs', 'n25', 'vs'].forEach(u => Object.defineProperty(UNIT_N, u, { enumerable: true, get: () => unitName(u, true) }));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = s => (s && isFinite(s) && s > 0) ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '0:00';
const SV = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const IC = {
  play: SV('<path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.6-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8z" fill="currentColor"/>'),
  pause: SV('<rect x="6" y="4.5" width="4.2" height="15" rx="1.3" fill="currentColor"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.3" fill="currentColor"/>'),
  /* 上一首／下一首：三角形＋豎線（skip），不用雙三角（那是快退／快轉；方向鍵才是快轉 5 秒） */
  next: SV('<path d="M4.5 5.3v13.4a1 1 0 0 0 1.53.85l10.4-6.7a1 1 0 0 0 0-1.7L6.03 4.45A1 1 0 0 0 4.5 5.3z" fill="currentColor"/><rect x="17.6" y="4.6" width="2.9" height="14.8" rx="1.3" fill="currentColor"/>'),
  prev: SV('<path d="M19.5 5.3v13.4a1 1 0 0 1-1.53.85l-10.4-6.7a1 1 0 0 1 0-1.7l10.4-6.7A1 1 0 0 1 19.5 5.3z" fill="currentColor"/><rect x="3.5" y="4.6" width="2.9" height="14.8" rx="1.3" fill="currentColor"/>'),
  down: SV('<path d="M6 9.5l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  shuffle: SV('<path d="M3.5 7h3.2c2 0 3.2.9 4.3 2.6l2 3c1.1 1.7 2.3 2.4 4.3 2.4h3.2M17.5 4.5 20.5 7l-3 2.5M3.5 17h3.2c1.4 0 2.4-.5 3.2-1.4M13.8 8.4c.8-.9 1.8-1.4 3.2-1.4M17.5 14.5l3 2.5-3 2.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'),
  repeat: SV('<path d="M4.5 11V9.5A2.5 2.5 0 0 1 7 7h12.5M16.5 4l3 3-3 3M19.5 13v1.5A2.5 2.5 0 0 1 17 17H4.5M7.5 20l-3-3 3-3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'),
  lyrics: SV('<path d="M4.5 6.5h11M4.5 11h8M4.5 15.5h6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M17 18.5a2 2 0 1 1-1.9-2V9.5l4 1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'),
  queue: SV('<path d="M4 6.5h11M4 11h11M4 15.5h7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M15.5 14v6l4.5-3z" fill="currentColor"/>'),
  lib: SV('<rect x="3.5" y="3.5" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M17 13.5v7M13.5 17h7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  more: SV('<circle cx="6" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="18" cy="12" r="1.7" fill="currentColor"/>'),
  plus: SV('<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  x: SV('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  up: SV('<path d="M7 14l5-5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  dn: SV('<path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  edit: SV('<path d="M4.5 19.5h4l10-10-4-4-10 10z M13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  radio: SV('<rect x="3" y="9" width="18" height="11.5" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7.5 9l9-5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="15.6" cy="14.75" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6.5 13h3.5M6.5 16.5h3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  mic: SV('<rect x="9" y="3.5" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  /* 收藏：跟歌曲詳情、卡片、角色的 ☆／★ 同一份資料，所以也用星號（以前是愛心，看起來像另一份清單） */
  star: SV('<path d="M12 3.6l2.55 5.3 5.8.75-4.25 4.02 1.07 5.75L12 16.6l-5.17 2.82 1.07-5.75-4.25-4.02 5.8-.75z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>'),
  starO: SV('<path d="M12 3.6l2.55 5.3 5.8.75-4.25 4.02 1.07 5.75L12 16.6l-5.17 2.82 1.07-5.75-4.25-4.02 5.8-.75z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  /* 縮小成圓鈕：斜箭頭收進一顆圓點（以前是轉 45° 的 ⌄，看起來像「⌟」） */
  shrink: SV('<path d="M4.5 4.5l9 9M14.2 7.6v6.6H7.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="18.6" cy="18.6" r="2.6" fill="currentColor"/>'),
  grip: SV('<path d="M5 8h14M5 12h14M5 16h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  flame: SV('<path d="M12 3.5c.6 3-2.2 4.6-3.6 6.9A6 6 0 0 0 12 20.5a6 6 0 0 0 5.6-8.3c-.5 1.3-1.4 2-2.4 2.2.6-3.8-1-7.6-3.2-10.9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  sun: SV('<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  moon: SV('<path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  drop: SV('<path d="M12 3.8c3 3.6 5.5 6.9 5.5 10a5.5 5.5 0 0 1-11 0c0-3.1 2.5-6.4 5.5-10z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  note: SV('<path d="M9 17.5a2.5 2.5 0 1 1-2.5-2.5H9V5.5l9-2v11.5a2.5 2.5 0 1 1-2.5-2.5H18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'),
};

const CSS = `
.amp-mini{position:fixed;z-index:58;right:96px;bottom:24px;width:min(360px,calc(100vw - 120px));display:flex;align-items:center;gap:10px;padding:7px 8px 7px 7px;border-radius:18px;
  background:color-mix(in oklab,var(--card) 82%,transparent);border:1px solid var(--border);box-shadow:0 12px 34px -12px rgba(0,0,0,.35);-webkit-backdrop-filter:blur(22px) saturate(1.6);backdrop-filter:blur(22px) saturate(1.6);
  color:var(--text);font-family:inherit;cursor:pointer;user-select:none;-webkit-user-select:none;transition:opacity .2s}
/* 收成圓形唱片：封面轉圈、中間圓孔放播放鍵、外圈是進度環；點一下展開回播放列 */
.amp-mini .am-min svg{width:20px;height:20px}
.amp-mini .am-hole{display:none}
.amp-mini.disc{width:62px;height:62px;padding:3px;gap:0;border-radius:50%;border:0;justify-content:center;
  background:conic-gradient(var(--accent-solid,var(--accent)) var(--amp-p,0%),color-mix(in oklab,var(--card) 70%,transparent) 0);animation:ampDiscIn .32s cubic-bezier(.34,1.45,.44,1)}
.amp-mini.disc>:not(.am-art):not(.am-hole){display:none!important}
.amp-mini.disc .am-art{width:56px;height:56px;border-radius:50%;box-shadow:none}
.amp-mini.disc.on .am-art{animation:ampSpin 9s linear infinite}
.amp-mini.disc .am-hole{display:grid;place-items:center;position:absolute;left:50%;top:50%;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;background:rgba(10,14,28,.55);color:#fff;pointer-events:none}
.amp-mini.disc .am-hole svg{width:12px;height:12px}
.amp-mini.disc{touch-action:none;transition:left .4s cubic-bezier(.34,1.35,.5,1),top .4s cubic-bezier(.34,1.35,.5,1),opacity .2s}
.amp-mini.disc.drag{transition:none;cursor:grabbing;box-shadow:0 18px 40px -12px rgba(0,0,0,.45)}
@keyframes ampSpin{to{transform:rotate(360deg)}}
@keyframes ampDiscIn{from{transform:scale(.6);opacity:0}}
@media (prefers-reduced-motion:reduce){.amp-mini.disc.on .am-art,.amp-mini.disc{animation:none}}
.amp-mini .am-art{width:44px;height:44px;border-radius:10px;flex:none;object-fit:cover;background:var(--card-2);box-shadow:0 2px 8px rgba(0,0,0,.18)}
.amp-mini .am-ph{display:grid;place-items:center;color:var(--text-3)}.amp-mini .am-ph svg{width:22px;height:22px}
.amp-mini .am-t{flex:1;min-width:0;line-height:1.25}
.amp-mini .am-t b{display:block;font-size:13.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.amp-mini .am-t span{display:block;font-size:11.5px;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.amp-mini button{position:relative;width:38px;height:38px;flex:none;display:grid;place-items:center;border:0;border-radius:50%;background:none;color:var(--ink);cursor:pointer}
/* 觸控目標至少 44×44：外觀維持 38px，點擊區往外擴（按鈕之間留了 10px，不會互相蓋到） */
.amp-mini button::after{content:"";position:absolute;inset:-3px;border-radius:50%}
.amp-mini button svg{width:22px;height:22px}.amp-mini button:hover{background:var(--card-2)}
.amp-mini .am-bar{position:absolute;left:14px;right:14px;bottom:2px;height:2px;border-radius:2px;background:color-mix(in oklab,var(--text) 10%,transparent);overflow:hidden}
.amp-mini .am-bar i{display:block;height:100%;width:0;background:var(--accent-solid,var(--accent))}
@media (max-width:900px){.amp-mini{left:12px;right:84px;width:auto;bottom:calc(84px + env(safe-area-inset-bottom,0px))}.amp-mini.disc{left:auto;width:62px}}
:root.vv-fix .amp-mini{translate:0 var(--vv-fix,0px)}:root.vv-gap:not(.vv-fix) .amp-mini{translate:0 var(--vv-gap,0px)}
:root.sw-no-amp .amp-mini,:root.sw-no-amp .amp-full,body.kb-open .amp-mini{display:none!important}
@media (max-width:600px){.amp-mini:not(.disc){right:12px}}
@media (max-width:380px){.amp-mini .am-fx{display:none}}   /* 窄手機把位子留給歌名；全螢幕播放器的選單一樣打得開 */
/* 沒有歌（.idle）：各種寬度都收成一顆 44px 音符鈕，平板與桌機也不再佔一整條播放列蓋住表格右欄；往下捲時收起，手機頁中段只露出右緣一角 */
  .amp-mini.idle:not(.disc){left:auto;width:44px;height:44px;padding:0;gap:0;border-radius:50%;justify-content:center;box-shadow:0 2px 10px -4px rgba(0,0,0,.25);transition:opacity .2s,transform .25s}
  .amp-mini.idle:not(.disc)>:not(.am-art):not(.am-pp){display:none!important}
  .amp-mini.idle:not(.disc) .am-art{width:100%;height:100%;border-radius:50%;background:none;box-shadow:none;color:var(--text-2)}.amp-mini.idle:not(.disc) .am-ph svg{width:20px;height:20px}
  .amp-mini.idle:not(.disc) .am-pp{position:absolute;inset:-1px;width:auto;height:auto}.amp-mini.idle:not(.disc) .am-pp svg{display:none}
  :root.fab-away .amp-mini.idle:not(.disc):not(:focus-within){opacity:0;transform:translateY(16px);pointer-events:none}
@media (max-width:600px){:root.fab-peek:not(.fab-away) .amp-mini.idle:not(.disc):not(:focus-within){translate:30px var(--vv-fix,0px);opacity:.8}}
@media (min-width:601px){.amp-mini.idle:not(.disc){right:22px}}
@media (min-width:601px) and (max-width:900px){.amp-mini.idle:not(.disc){right:18px}}
:root.amp-on .pl-old{display:none!important}

.amp-full{position:fixed;inset:0;z-index:9400;color:#fff;font-family:inherit;display:flex;flex-direction:column;overflow:hidden;overflow:clip;background:#111;
  animation:ampUp .38s cubic-bezier(.32,.72,.24,1);touch-action:pan-y}
.amp-full.closing{animation:ampDown .28s cubic-bezier(.4,0,.8,.4) forwards}
@keyframes ampUp{from{transform:translateY(100%)}}@keyframes ampDown{to{transform:translateY(100%)}}
.amp-aur{position:absolute;inset:-20%;overflow:hidden;pointer-events:none;background:var(--a0,#222)}
.amp-aur i{position:absolute;width:70%;aspect-ratio:1;border-radius:50%;opacity:.85;mix-blend-mode:screen;will-change:transform}
.amp-aur i:nth-child(1){left:-5%;top:-8%;background:radial-gradient(closest-side,var(--a1),transparent);animation:aD1 23s ease-in-out infinite alternate}
.amp-aur i:nth-child(2){right:-10%;top:5%;background:radial-gradient(closest-side,var(--a2),transparent);animation:aD2 29s ease-in-out infinite alternate}
.amp-aur i:nth-child(3){left:15%;bottom:-15%;background:radial-gradient(closest-side,var(--a3),transparent);animation:aD3 31s ease-in-out infinite alternate}
.amp-aur i:nth-child(4){right:5%;bottom:-5%;width:55%;background:radial-gradient(closest-side,var(--a4),transparent);animation:aD4 19s ease-in-out infinite alternate}
.amp-aur b{position:absolute;inset:0;background:radial-gradient(60% 50% at 50% 45%,color-mix(in oklab,var(--a1) 55%,transparent),transparent);animation:aBeat var(--beat,1s) ease-in-out infinite;opacity:.0}
.amp-full.playing .amp-aur b{opacity:1}
.amp-full:not(.playing) .amp-aur i,.amp-full:not(.playing) .amp-aur b{animation-play-state:paused}
@keyframes aD1{to{transform:translate(18%,14%) scale(1.25) rotate(25deg)}}@keyframes aD2{to{transform:translate(-22%,18%) scale(.85) rotate(-30deg)}}
@keyframes aD3{to{transform:translate(12%,-20%) scale(1.3)}}@keyframes aD4{to{transform:translate(-18%,-12%) scale(1.15) rotate(40deg)}}
@keyframes aBeat{0%,100%{transform:scale(1);opacity:.35}12%{transform:scale(1.06);opacity:.75}}
.amp-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.18),rgba(0,0,0,.42));pointer-events:none}
.amp-in{position:relative;flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);max-width:1200px;width:100%;margin:0 auto;
  padding:max(10px,env(safe-area-inset-top)) 22px max(14px,env(safe-area-inset-bottom))}
.amp-top{display:flex;align-items:center;justify-content:space-between;height:44px}
.amp-grab{position:absolute;left:50%;top:max(6px,env(safe-area-inset-top));width:38px;height:5px;margin-left:-19px;border-radius:3px;background:rgba(255,255,255,.4)}
.amp-ib{width:44px;height:44px;display:grid;place-items:center;border:0;border-radius:50%;background:rgba(255,255,255,.12);color:#fff;cursor:pointer;flex:none}
.amp-fav{background:transparent;color:rgba(255,255,255,.78);transition:transform .2s,color .2s}.amp-fav svg{width:24px;height:24px}.amp-fav:hover{color:#fff}
.amp-fav[aria-pressed="true"]{color:#ffc23d}.amp-fav.pop{animation:ampFavPop .38s cubic-bezier(.3,1.6,.5,1)}
@keyframes ampFavPop{40%{transform:scale(1.28)}}
@media (prefers-reduced-motion:reduce){.amp-fav.pop{animation:none}}
.amp-ib svg{width:22px;height:22px}.amp-ib:hover{background:rgba(255,255,255,.22)}
.amp-ib.on{background:#fff;color:#111}
.amp-body{min-height:0;display:grid;grid-template-columns:minmax(0,1fr);gap:18px}
.amp-now{min-height:0;display:flex;flex-direction:column;justify-content:center;gap:16px;max-width:520px;width:100%;margin:0 auto}
.amp-art{width:min(100%,46vh,440px);aspect-ratio:1;margin:0 auto;border-radius:14px;object-fit:cover;background:rgba(255,255,255,.1);box-shadow:0 24px 60px -18px rgba(0,0,0,.6);
  transition:transform .5s cubic-bezier(.34,1.3,.44,1),box-shadow .5s}
.amp-full:not(.playing) .amp-art{transform:scale(.86);box-shadow:0 12px 30px -14px rgba(0,0,0,.5)}
.amp-meta{display:flex;align-items:center;gap:10px}
.amp-meta .t{flex:1;min-width:0}
/* 歌名、歌手最多兩行（不再被版本切換擠成「ハイドアンド・…」）；迷你列（.amp-mctl）維持一行 */
.amp-meta b{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-size:21px;font-weight:800;line-height:1.25;overflow-wrap:anywhere}
.amp-meta span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-size:15px;line-height:1.35;color:rgba(255,255,255,.75)}
.amp-mctl .amp-meta b,.amp-mctl .amp-meta span{display:block;white-space:nowrap;text-overflow:ellipsis}.amp-mctl .amp-meta b{font-size:17px}.amp-mctl .amp-meta span{font-size:13px}
.amp-prog{display:grid;gap:0}
/* 進度條：整條 44px 高都能拖（軌道畫 4px），拖的時候圓點放大到 16px */
.amp-prog input{-webkit-appearance:none;appearance:none;width:100%;height:44px;background:transparent;cursor:pointer;margin:-12px 0 -8px;touch-action:none}
.amp-prog input::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:linear-gradient(90deg,rgba(255,255,255,.92) var(--p,0%),rgba(255,255,255,.26) var(--p,0%))}
.amp-prog input::-moz-range-track{height:4px;border-radius:2px;background:linear-gradient(90deg,rgba(255,255,255,.92) var(--p,0%),rgba(255,255,255,.26) var(--p,0%))}
.amp-prog input::-webkit-slider-thumb{-webkit-appearance:none;width:12px;height:12px;margin-top:-4px;border-radius:50%;background:#fff;opacity:0;transition:opacity .15s,transform .15s}
.amp-prog input:hover::-webkit-slider-thumb,.amp-prog input:focus-visible::-webkit-slider-thumb{opacity:1}
.amp-prog input:active::-webkit-slider-thumb{opacity:1;transform:scale(1.34)}
.amp-prog input::-moz-range-thumb{width:12px;height:12px;border:0;border-radius:50%;background:#fff}
.amp-prog input:active::-moz-range-thumb{width:16px;height:16px}
.amp-prog .tm{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:20px;font-size:12px;color:rgba(255,255,255,.7);font-variant-numeric:tabular-nums}
.amp-prog .tm>span{flex:none;min-width:38px}.amp-prog .tm .rm{text-align:right}
/* 演唱版本切換：放在進度條下方、兩個時間中間（不跟歌名搶同一列） */
.amp-prog .amp-ver{margin:2px auto 0}
.amp-vhint{margin:8px 0 0;font-size:12px;line-height:1.5;color:rgba(255,255,255,.8);text-align:center}.amp-vhint[hidden]{display:none}
.amp-ctl{display:flex;align-items:center;justify-content:space-between;padding:0 4px}
.amp-ctl button{border:0;background:none;color:#fff;cursor:pointer;display:grid;place-items:center;border-radius:50%;transition:transform .15s,background .15s}
.amp-ctl button:active{transform:scale(.9)}
.amp-ctl .sm{width:44px;height:44px;color:rgba(255,255,255,.65)}.amp-ctl .sm svg{width:22px;height:22px}
.amp-ctl .sm.on{color:#fff;background:rgba(255,255,255,.16)}.amp-ctl .sm .one{position:absolute;font-size:9px;font-weight:900;margin:12px 0 0 14px}
.amp-ctl .md{width:58px;height:58px}.amp-ctl .md svg{width:38px;height:38px}
.amp-ctl .lg{width:74px;height:74px}.amp-ctl .lg svg{width:50px;height:50px}
.amp-bot{display:flex;justify-content:space-around;align-items:center;padding-top:4px}
.amp-bot button{min-width:72px;height:52px;padding:3px 10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border:0;border-radius:12px;background:none;color:rgba(255,255,255,.75);font:inherit;cursor:pointer}
.amp-bot button span{font-size:11.5px;font-weight:700;line-height:1.2;white-space:nowrap}
.amp-bot button svg{width:22px;height:22px;flex:none}@media (max-width:400px){.amp-bot button{min-width:60px;padding:3px 5px}}.amp-bot button.on{color:#fff;background:rgba(255,255,255,.16)}
.amp-side{min-height:0;display:none;flex-direction:column}
.amp-full.panel .amp-side{display:flex}
/* 手機開著歌詞／佇列／清單：上面一列小封面＋歌名，下面保留可拖的進度條與上一首／播放／下一首（.amp-now 用 display:contents 把這幾塊排進 .amp-body 的格子） */
@media (max-width:899px){.amp-full.panel .amp-now>.amp-art,.amp-full.panel .amp-now>.amp-meta,.amp-full.panel .amp-vhint,.amp-full.panel .amp-prog .amp-ver{display:none}
  .amp-full.panel .amp-now{display:contents}.amp-full.panel .amp-pp2{display:none}
  .amp-full.panel .amp-body{grid-template-rows:auto minmax(0,1fr) auto auto;gap:4px}
  .amp-full.panel .amp-mctl{display:flex;order:0}.amp-full.panel .amp-side{order:1}.amp-full.panel .amp-prog{order:2;padding-top:6px}.amp-full.panel .amp-ctl{order:3}
  .amp-full.panel .amp-ctl .md{width:48px;height:48px}.amp-full.panel .amp-ctl .md svg{width:28px;height:28px}
  .amp-full.panel .amp-ctl .lg{width:56px;height:56px}.amp-full.panel .amp-ctl .lg svg{width:36px;height:36px}}
@media (min-width:900px){.amp-in{padding-left:48px;padding-right:48px}.amp-full.panel .amp-body{grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:48px}
  .amp-full.panel .amp-now{max-width:460px}}
.amp-mctl{display:none;align-items:center;gap:10px}
.amp-mctl img{width:52px;height:52px;border-radius:8px;object-fit:cover;flex:none}
/* 歌詞欄自己一層（translateZ）、行不加模糊，減少 iPad Safari 遮罩邊緣的殘影 */
.amp-lyr{position:relative;transform:translateZ(0);flex:1;min-height:0;overflow-y:auto;padding:0 12px 0 4px;scrollbar-width:none;-webkit-mask-image:linear-gradient(180deg,transparent,#000 9%,#000 78%,transparent);mask-image:linear-gradient(180deg,transparent,#000 9%,#000 78%,transparent)}
.amp-lyr::-webkit-scrollbar{display:none}
/* 上下的留白放在捲動內容裡（不能用 padding：padding 不會被壓縮，加起來超過欄高就把整欄撐出框、蓋到底部按鈕） */
.amp-lyr::before{content:"";display:block;height:24vh}.amp-lyr::after{content:"";display:block;height:70vh}
/* 對比：未唱 .55、唱過 .45、翻譯至少 13px 不再另外降透明度；正在唱的那句只變白，不放大（放大會切到長句最後一個字） */
.amp-ln{font-size:clamp(22px,3.1vw,34px);font-weight:800;line-height:1.3;margin:0 0 22px;color:rgba(255,255,255,.55);cursor:pointer;transition:color .35s}
.amp-ln small{display:block;font-size:max(13px,.55em);font-weight:600;margin-top:4px}
.amp-ln.on{color:#fff;animation:ampLnIn .55s cubic-bezier(.22,.9,.3,1.15) both}
@keyframes ampLnIn{from{opacity:.5;transform:translateY(14px)}}
.amp-ln.done{color:rgba(255,255,255,.45)}
/* 前奏：第一句還沒開始時亮一個「前奏」小標，第一句先半亮 */
.amp-intro{display:flex;align-items:center;gap:8px;margin:0 0 22px;font-size:15px;font-weight:800;color:rgba(255,255,255,.88);letter-spacing:.06em}
.amp-intro svg{width:18px;height:18px}.amp-intro[hidden]{display:none}
.amp-intro .wave{display:flex;align-items:flex-end;gap:2px;height:14px}.amp-intro .wave i{display:block;width:3px;height:4px;border-radius:2px;background:currentColor;animation:ampWave 1s ease-in-out infinite}
.amp-intro .wave i+i{animation-delay:.25s}.amp-intro .wave i+i+i{animation-delay:.5s}
.amp-lyr.pre .amp-ln.first{color:rgba(255,255,255,.78)}
.amp-ln.gap{height:18px;margin:0}
.amp-msg{margin:auto;max-width:420px;text-align:center;color:rgba(255,255,255,.75);font-size:15px;line-height:1.7;padding:24px}
.amp-msg button,.amp-btn{min-height:44px;margin-top:12px;padding:10px 18px;border:0;border-radius:var(--r-pill);background:rgba(255,255,255,.92);color:#111;font:inherit;font-weight:800;cursor:pointer}
.amp-btn.ghost{background:rgba(255,255,255,.14);color:#fff}.amp-btn:disabled{opacity:.45;cursor:not-allowed}
/* 播放清單命名框：「取消」「確定」各佔一半（.amp-menu button 的 width:100% 不要套到這兩顆）；確定＝實心、取消＝ghost */
.amp-menu .amp-btn{flex:1;width:auto;justify-content:center;text-align:center;background:rgba(255,255,255,.92);color:#111}
.amp-menu .amp-btn.ghost{background:rgba(255,255,255,.14);color:#fff}.amp-menu .amp-btn:hover{background:#fff}.amp-menu .amp-btn.ghost:hover{background:rgba(255,255,255,.22)}
.amp-list{flex:1;min-height:0;overflow-y:auto;padding:6px 0 20px;scrollbar-width:thin}
.amp-h{display:flex;align-items:center;gap:8px;margin:6px 0 10px}.amp-h b{flex:1;font-size:19px;font-weight:800}
.amp-row{display:flex;align-items:center;gap:12px;padding:7px 8px;border-radius:12px;cursor:pointer}
.amp-row:hover{background:rgba(255,255,255,.08)}.amp-row.cur{background:rgba(255,255,255,.16)}
.amp-row img,.amp-row .ph{width:46px;height:46px;border-radius:8px;object-fit:cover;flex:none;background:rgba(255,255,255,.12)}
.amp-row .t{flex:1;min-width:0;padding:4px 0;border:0;border-radius:6px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}.amp-row .t b{display:block;font-size:14.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.amp-row .t span{display:block;font-size:12px;color:rgba(255,255,255,.6);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.amp-row .x{width:44px;height:44px;display:grid;place-items:center;border:0;border-radius:50%;background:none;color:rgba(255,255,255,.65);cursor:pointer;flex:none}
.amp-row .x:hover{background:rgba(255,255,255,.14);color:#fff}.amp-row .x svg{width:18px;height:18px}
.amp-row .x:disabled{opacity:.25;cursor:default;background:none}
.amp-row .acts{display:flex;flex:none;margin-right:-6px}
/* 拖曳把手（≡）：按住拖動排序；鍵盤聚焦把手後用 ↑／↓ */
.amp-row .hd{cursor:grab;touch-action:none;color:rgba(255,255,255,.55)}.amp-row .hd:active{cursor:grabbing}
.amp-list.dnd .amp-row{transition:transform .18s}.amp-list.dnd .amp-row.drag{transition:none;position:relative;z-index:2;background:#2c2b3a;box-shadow:0 12px 30px -10px rgba(0,0,0,.7)}
/* 手機：上移／下移收起來（排序用把手），列裡留歌名的寬度 */
@media (max-width:600px){.amp-row .x.mv{display:none}}
.amp-plg{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px}
.amp-pl{border:0;background:none;color:#fff;text-align:left;cursor:pointer;padding:0;font:inherit}
.amp-pl .mo{display:grid;grid-template-columns:1fr 1fr;aspect-ratio:1;border-radius:12px;overflow:hidden;background:rgba(255,255,255,.12);box-shadow:0 10px 24px -14px rgba(0,0,0,.6)}
.amp-pl .mo img{width:100%;height:100%;object-fit:cover}.amp-pl .mo.one{grid-template-columns:1fr}
.amp-pl .mo .ph{display:grid;place-items:center;color:rgba(255,255,255,.5);grid-column:1/-1;grid-row:1/-1}.amp-pl .mo .ph svg{width:40%;height:40%}
.amp-pl b{display:block;margin-top:8px;font-size:14px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.amp-pl span{font-size:12px;color:rgba(255,255,255,.6)}
.amp-pl.pnew .mo{border:1.5px dashed rgba(255,255,255,.4);background:none}
.amp-seg{display:inline-flex;padding:3px;border-radius:var(--r-pill);background:rgba(255,255,255,.12)}
.amp-seg button{position:relative;border:0;background:none;color:rgba(255,255,255,.8);font:inherit;font-size:12.5px;font-weight:700;padding:5px 11px;border-radius:var(--r-pill);cursor:pointer;white-space:nowrap}
.amp-seg button::after{content:"";position:absolute;left:0;right:0;top:-9px;bottom:-9px}
.amp-seg button[aria-pressed="true"]{background:#fff;color:#111}
.amp-ver{flex:none}.amp-ver button:disabled{opacity:.35;cursor:not-allowed}.amp-ver[hidden]{display:none}
.amp-cpq{flex:1;min-width:140px;height:44px;padding:0 12px;border:0;border-radius:var(--r-pill);background:rgba(255,255,255,.14);color:#fff;font:inherit;font-size:14px}
.amp-cpq::placeholder{color:rgba(255,255,255,.55)}.amp-cpq:focus{outline:2px solid rgba(255,255,255,.6)}
.amp-cpl{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px}
.amp-cp{display:flex;align-items:center;gap:10px;padding:6px 10px 6px 6px;border:0;border-radius:12px;background:rgba(255,255,255,.07);color:#fff;font:inherit;text-align:left;cursor:pointer}
.amp-cp:hover{background:rgba(255,255,255,.14)}.amp-cp[hidden]{display:none}
.amp-cp img{width:40px;height:40px;border-radius:50%;object-fit:cover;flex:none;background:rgba(255,255,255,.12)}
.amp-cp b{flex:1;min-width:0;font-size:14px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.amp-cp span{font-size:12px;font-weight:800;color:rgba(255,255,255,.6)}
.amp-in input[type=text]{width:100%;padding:10px 14px;border:1px solid rgba(255,255,255,.3);border-radius:12px;background:rgba(0,0,0,.25);color:#fff;font:inherit;font-size:15px;outline:none}
.amp-in input[type=text]:focus{border-color:#fff}
.amp-menu{position:absolute;z-index:3;width:300px;max-width:calc(100vw - 32px);padding:6px;border-radius:14px;background:rgba(40,40,46,.92);-webkit-backdrop-filter:blur(30px);backdrop-filter:blur(30px);box-shadow:0 20px 50px -10px rgba(0,0,0,.6)}
.amp-menu button{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;padding:10px 12px;border:0;border-radius:9px;background:none;color:#fff;font:inherit;font-size:14px;text-align:left;cursor:pointer}
.amp-menu button:hover{background:rgba(255,255,255,.12)}.amp-menu button svg{width:18px;height:18px;flex:none}
.amp-menu hr{border:0;border-top:1px solid rgba(255,255,255,.12);margin:4px 6px}
.amp-mq button::after{content:none!important}.amp-menu .amp-mq{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}.amp-mq .amp-xs,.amp-mq .amp-x1{display:contents}
.amp-mq button{flex-direction:column;justify-content:flex-start;gap:6px;min-height:76px;padding:10px 2px 6px;background:rgba(255,255,255,.08);font-size:12px;font-weight:700;line-height:1.3;text-align:center;overflow-wrap:anywhere}.amp-mq button[aria-pressed="true"]{background:#fff;color:#111}
.amp-menu .amp-mq button svg{width:22px;height:22px}
.amp-btn.amp-af{margin:0 0 4px}.amp-seg.amp-lt{display:flex;margin:0 0 14px}.amp-lt button{flex:1;min-height:40px;padding:5px 4px;font-size:14px}.amp-lt button::after{top:-2px;bottom:-2px}[data-lt][hidden]{display:none}
@media (max-width:480px){.amp-plg{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 10px}}
.amp-menu .lbl{padding:6px 12px 2px;font-size:11.5px;color:rgba(255,255,255,.55)}
.amp-toast{position:absolute;left:50%;bottom:calc(24px + env(safe-area-inset-bottom));transform:translateX(-50%);padding:10px 16px;border-radius:var(--r-pill);background:rgba(0,0,0,.65);font-size:13.5px;z-index:4;pointer-events:none}
/* ---- SEKAI 電台 ---- */
/* 區塊標題兩層：.amp-h（SEKAI 電台、我的播放清單、依作曲家）19px；電台底下的「依團體／依心情／依角色」一律 15px 白字 */
.amp-sub{display:flex;align-items:center;gap:8px;min-height:44px;margin:8px 0 4px;font-size:15px;font-weight:800;color:rgba(255,255,255,.92)}
.amp-sub button{margin-left:auto;display:inline-flex;align-items:center;gap:4px;min-height:44px;border:0;background:rgba(255,255,255,.12);color:#fff;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;padding:0 12px 0 16px;border-radius:var(--r-pill)}
.amp-sub button svg{width:18px;height:18px}.amp-sub button:hover{background:rgba(255,255,255,.2)}
.amp-h .n{font-size:12.5px;opacity:.75;white-space:nowrap}
.amp-rdg{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px}
.amp-rd{position:relative;display:flex;flex-direction:column;justify-content:space-between;gap:6px;min-width:0;min-height:68px;padding:9px 10px;border:0;border-radius:14px;color:#fff;font:inherit;text-align:left;cursor:pointer;overflow:hidden;
  background:linear-gradient(135deg,color-mix(in oklab,var(--c,#5b6cff) 88%,#000),color-mix(in oklab,var(--c,#5b6cff) 40%,#111));box-shadow:0 8px 20px -14px rgba(0,0,0,.7);transition:transform .15s,opacity .2s}
.amp-rd:active{transform:scale(.97)}
.amp-rd svg{width:20px;height:20px;opacity:.92}
.amp-rd b{font-size:13px;font-weight:800;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;text-shadow:0 1px 2px rgba(0,0,0,.4);word-break:keep-all;overflow-wrap:normal}
.amp-rd span{font-size:11px;opacity:.9;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.amp-rd.on{outline:2.5px solid #fff;outline-offset:-2.5px}
.amp-rd.busy{opacity:.55;pointer-events:none}
.amp-rd.oshi{grid-column:1/-1;flex-direction:row;align-items:center;justify-content:flex-start;gap:12px;min-height:0}
.amp-rd.oshi img{width:48px;height:48px;border-radius:50%;object-fit:cover;background:rgba(255,255,255,.2);flex:none}
.amp-rd.oshi div{min-width:0;display:grid;gap:2px}
.amp-chg{display:grid;grid-template-columns:repeat(auto-fill,minmax(62px,1fr));gap:6px}
.amp-ch{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0;padding:6px 2px;border:0;border-radius:12px;background:none;color:#fff;font:inherit;cursor:pointer}
.amp-ch:hover{background:rgba(255,255,255,.1)}.amp-ch.on{background:rgba(255,255,255,.2)}.amp-ch.busy{opacity:.55;pointer-events:none}
.amp-ch i{display:block;width:44px;height:44px;border-radius:50%;overflow:hidden;background:rgba(255,255,255,.12);box-shadow:0 0 0 2px var(--c,#888)}.amp-ch img{display:block;width:100%;height:100%;object-fit:cover}
.amp-ch b{font-size:11.5px;font-weight:700;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.amp-rnow{display:flex;align-items:center;gap:10px;padding:10px 12px;margin-bottom:12px;border-radius:14px;background:rgba(255,255,255,.1);font-size:13.5px}
.amp-rnow>svg{width:20px;height:20px;flex:none;color:color-mix(in oklab,var(--c,#fff) 55%,#fff)}.amp-rnow .t{flex:1;min-width:0}
.amp-rnow .t b{display:block;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.amp-rnow .t span{font-size:12px;opacity:.7}
.amp-rnow .amp-btn{margin:0;padding:8px 14px;flex:none}
/* 播放器頂端：目前的電台（點 × 停止電台） */
.amp-rtag{display:flex;align-items:center;gap:6px;min-width:0;max-width:calc(100% - 104px);height:32px;padding:0 4px 0 12px;border-radius:var(--r-pill);background:rgba(255,255,255,.14);font-size:13px;font-weight:700}
.amp-rtag[hidden]{display:none}
.amp-rtag>svg{width:16px;height:16px;flex:none;color:color-mix(in oklab,var(--c,#fff) 55%,#fff)}
.amp-rtag span{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.amp-rtag button{position:relative;width:26px;height:26px;flex:none;display:grid;place-items:center;border:0;border-radius:50%;background:rgba(255,255,255,.16);color:#fff;cursor:pointer}
.amp-rtag button::after{content:"";position:absolute;inset:-9px}
.amp-rtag button svg{width:14px;height:14px}
/* DJ 串場卡片（全螢幕播放器上方） */
.amp-dj{position:absolute;z-index:3;left:50%;top:calc(max(10px,env(safe-area-inset-top)) + 52px);width:min(440px,calc(100% - 32px));transform:translateX(-50%);display:flex;align-items:center;gap:12px;padding:10px 14px 10px 10px;border-radius:18px;
  background:rgba(20,20,28,.66);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);box-shadow:0 16px 40px -16px rgba(0,0,0,.7);animation:ampDjIn .45s cubic-bezier(.34,1.4,.44,1);pointer-events:none}
.amp-dj img{width:46px;height:46px;border-radius:50%;object-fit:cover;flex:none;background:rgba(255,255,255,.15);box-shadow:0 0 0 2px var(--c,#fff)}
.amp-dj .t{min-width:0;flex:1}
.amp-dj .t b{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800;letter-spacing:.06em;color:var(--c,#fff)}.amp-dj .t b svg{width:14px;height:14px}
.amp-dj .t span{display:block;font-size:14.5px;font-weight:700;line-height:1.4;overflow-wrap:anywhere}
.amp-dj .wave{display:flex;gap:2px;align-items:flex-end;height:14px}.amp-dj .wave i{width:3px;height:4px;background:currentColor;border-radius:2px;animation:ampWave .8s ease-in-out infinite}
.amp-dj .wave i:nth-child(2){animation-delay:.2s}.amp-dj .wave i:nth-child(3){animation-delay:.4s}
/* 寬螢幕開著側欄時，卡片放在左欄（封面那欄）正上方，不蓋到右邊的清單 */
@media (min-width:900px){.amp-full.panel .amp-dj{left:calc(48px + (100% - 144px) * .2439);width:min(440px,calc((100% - 144px) * .4878))}}
@keyframes ampDjIn{from{opacity:0;transform:translate(-50%,-12px) scale(.96)}}
@keyframes ampWave{0%,100%{height:4px}50%{height:14px}}
/* 迷你播放器上的電台小標籤 */
.amp-mini .am-rt{position:absolute;left:12px;top:-12px;display:flex;align-items:center;gap:4px;max-width:calc(100% - 24px);height:22px;padding:0 3px 0 8px;border-radius:var(--r-pill);background:var(--card);border:1px solid var(--c,var(--border));color:var(--text);font-size:11px;font-weight:800;box-shadow:0 4px 12px -6px rgba(0,0,0,.4)}
.amp-mini .am-rt[hidden]{display:none}
.amp-mini .am-rt>svg{width:12px;height:12px;flex:none;color:var(--c,var(--text))}
.amp-mini .am-rt span{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.amp-mini .am-rt button{width:18px;height:18px;border-radius:50%;background:var(--card-2);color:var(--text)}.amp-mini .am-rt button::after{inset:-13px}
.amp-mini .am-rt button svg{width:10px;height:10px}
.amp-mini .am-t span.dj{color:var(--text);font-weight:700}
/* 矮螢幕（小手機、橫放）：封面照剩下的高度縮，控制鈕縮小、說明收起，播放鍵才不會被底下三顆分頁蓋住、封面也不會疊到收合鈕 */
@media (max-height:700px){.amp-now{gap:10px}.amp-now>.amp-art{width:min(100%,max(64px,calc(100vh - 400px)),440px)}.amp-vhint{display:none}
  .amp-ctl .lg{width:62px;height:62px}.amp-ctl .lg svg{width:42px;height:42px}.amp-ctl .md{width:50px;height:50px}.amp-ctl .md svg{width:32px;height:32px}.amp-meta b{font-size:18px}.amp-meta span{font-size:13.5px}
  @supports (height:100dvh){.amp-now>.amp-art{width:min(100%,max(64px,calc(100dvh - 400px)),440px)}}}
@media (max-height:440px){.amp-now>.amp-art{display:none}}
.amp-menu{max-height:calc(100vh - 90px);overflow-y:auto}
.amp-vol{display:flex;align-items:center;gap:10px;min-height:44px;padding:0 12px;font-size:14px}.amp-vol svg{width:18px;height:18px;flex:none}.amp-vol input{flex:1;min-width:0;height:44px;accent-color:#fff}.amp-vol output{min-width:3ch;text-align:right;font-variant-numeric:tabular-nums}
/* 有「復原」的提示放上面，不要蓋到播放鍵與分頁 */
.amp-toast.u{pointer-events:auto;bottom:auto;top:calc(60px + env(safe-area-inset-top,0px));display:flex;align-items:center;gap:6px;width:max-content;max-width:calc(100vw - 32px);padding:4px 6px 4px 16px;background:rgba(20,20,28,.92)}
.amp-toast button{min-width:56px;min-height:44px;border:0;background:none;color:#8fdcff;font:inherit;font-weight:800;cursor:pointer}
.amp-qpast{min-height:44px;border:0;background:none;color:rgba(255,255,255,.75);font:inherit;font-size:13px;font-weight:700;cursor:pointer;padding:0 8px}
.amp-qend{padding:14px 8px;font-size:12.5px;color:rgba(255,255,255,.7)}
.amp-find{display:flex;margin:0 0 12px;padding:2px}
.amp-mini .am-rsx{display:none}.amp-mini.rsm .am-rsx{display:grid}
.amp-last{display:flex;align-items:center;gap:10px;margin:0 0 14px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.12)}.amp-last img{width:46px;height:46px;border-radius:8px;object-fit:cover;flex:none}
.amp-last .t{flex:1;min-width:0}.amp-last b{display:block;font-size:14.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.amp-last span{font-size:12px;opacity:.75}
@media (prefers-reduced-motion:reduce){.amp-dj,.amp-dj .wave i{animation:none}}
@media (prefers-reduced-motion:reduce){.amp-full,.amp-full.closing{animation:none}.amp-aur i,.amp-aur b{animation:none!important}.amp-ln{transition:none}.amp-ln.on,.amp-intro .wave i{animation:none}.amp-list.dnd .amp-row{transition:none}}
`;

let OM = null;   // 離線播放清單（js/offline.js）
let MX = null;   // 睡眠定時器、播放清單分享連結（js/musicx.js）
let A = null, ui = null, open = false, panel = '', poll = 0, raf = 0, lastKey = '', lastPlaying = null, colors = {}, bpmMap = null, asrSet = null, lyrCache = new Map(), lyr = null, lyrActive = -1, userScrollAt = 0, plView = null, cpView = null, cpSort = 'n', cpSongSort = 'old', menu = null, toastT = 0;
const tr = x => { try { return A && A._introTr ? A._introTr(x) : x; } catch (e) { return x; } };
/* 音樂波紋（js/viz.js）：開站就先載（引擎建 audio 前要先帶 crossOrigin），全螢幕打開才開始分析、畫 */
let vizP = null, vizM = null; const viz = fn => { vizP = vizP || import(new URL('/js/viz.js?v=6697e58fe4', location.origin).href).then(m => { m.init(A, { tr, toast, loadBpm, curSong }); return (vizM = m); }, () => null); vizP.then(m => { try { m && fn && fn(m); } catch (e) {} }); };
/* 音效（js/soundfx.js：環繞音效、10 段 EQ）：打開面板或之前已經開著才載；沒開就完全不碰播放 */
let fxP = null; const fx = () => fxP || (fxP = import(new URL('/js/soundfx.js?v=9a66b13dc5', location.origin).href).then(m => { m.bind(A, { tr, toast }); return m; }, e => { fxP = null; throw e; }));
const fxOn = () => { try { const c = JSON.parse(localStorage.getItem('sekai-sfx') || 'null'); return !!(c && (c.s || c.e)); } catch (e) { return false; } };
const fxOpen = (btn, host) => fx().then(m => { m.openPanel(btn, host); const p = (host || document.body).querySelector('.sfx'); if (p) { const x = document.createElement('div'); x.className = 'amp-xs'; x.dataset.x = 'fx'; p.appendChild(x); fill(p, {}); } }, e => errShow(e, { what: '音效', module: true }));
const $ = (s, r) => (r || document).querySelector(s);
const songs = () => (A && A.state && A.state.songs) || [];
const songById = id => songs().find(x => x.id === +id) || null;
const jk = s => !s ? '' : s.jkt ? (/^(https?:|data:)/.test(s.jkt) ? s.jkt : A.ASSET + '/thumbnail/music_jacket/' + s.jkt + '.webp') : (A.songJacket ? A.songJacket(s.id) : '');
/* 大封面用高畫質原圖（740px，約 100 KB）：先顯示縮圖，原圖載好再換上；原聲帶這類直接給網址的照用 */
const jkHi = s => { if (!s) return ''; const j = s.jkt || ('jacket_s_' + String(s.id).padStart(3, '0')); return /^(https?:|data:)/.test(j) ? j : A.ASSET + '/music/jacket/' + j + '/' + j + '.webp'; };
const curSong = () => { if (!A) return null; const q = A._queue; return (q && q[A._qIdx]) || A._cur || null; };
const audio = () => A && A._audio;
const playing = () => !!(A && A.state && A.state.playAbn);
const subOf = (s, full) => !s ? '' : [s._why, (s.units || []).map(u => unitName(u, full)).slice(0, 2).join(' × '), s.composer].filter(Boolean).join(' · ');   // full：正在播放那一列用正式名；佇列、迷你播放列用短名

/* ---- 我的播放清單（最多 10 個；存歌曲 id） ---- */
/* 存的內容可能被別的版本／分頁／手動改壞：少了 ids 或 name 的清單以前會讓整個曲庫面板畫到一半丟例外（pl.ids.map），之後再也打不開 */
const loadPls = () => { try { const a = JSON.parse(localStorage.getItem(PLK) || '[]'); return Array.isArray(a) ? a.filter(x => x && typeof x === 'object' && x.id != null).slice(0, MAX_PL).map(x => { x.id = String(x.id); x.name = String(x.name == null ? '' : x.name); if (!Array.isArray(x.ids)) x.ids = []; return x; }) : []; } catch (e) { return []; } };
/* 清單裡的歌。vo＝{ 歌曲 id: 音源名 }：匯入時附了演唱版本（js/ampio.js），播放就用那一版，不動使用者平常選的版本 */
const plSongs = pl => pl.ids.map(id => { const s = songById(id), v = s && pl.vo && typeof pl.vo === 'object' ? pl.vo[id] : ''; return v && /^\w{4,24}$/.test(v) ? Object.assign({}, s, { abn: v, abnV: v, abnS: v, _rv: 1 }) : s; }).filter(Boolean);
const savePls = p => { try { localStorage.setItem(PLK, JSON.stringify(p.slice(0, MAX_PL))); } catch (e) { errShow(e, { what: '播放清單', op: 'save' }); } };
const newPl = name => { const p = loadPls(); if (p.length >= MAX_PL) { toast(tr('最多 10 個播放清單')); return null; } const pl = { id: 'p' + Date.now().toString(36), name: (name || '').trim().slice(0, 30) || tr('我的清單') + ' ' + (p.length + 1), ids: [] }; p.push(pl); savePls(p); return pl; };
const addToPl = (pid, ids) => { const p = loadPls(), pl = p.find(x => x.id === pid); if (!pl) return; let n = 0; ids.forEach(id => { if (!pl.ids.includes(id)) { pl.ids.push(id); n++; } }); savePls(p); toast(n ? tr('已加入「{0}」').replace('{0}', pl.name) : tr('已經在清單裡了')); };

let t0 = null, tU = null;   // 引擎原本的提示、附復原的提示（全站浮層）；全螢幕播放器開著時會被蓋住，改畫在播放器裡
function toast(msg, ms, fn) {
  const host = open && ui && ui.full ? ui.full : null;
  if (!host) { try { if (fn) tU(msg, fn, ms); else t0(msg, ms); } catch (e) {} return; }
  let t = $('.amp-toast', host); if (!t) { t = document.createElement('div'); t.className = 'amp-toast'; t.setAttribute('role', 'status'); host.appendChild(t); }
  t.textContent = msg; t.classList.toggle('u', !!fn);
  if (fn) { const b = document.createElement('button'); b.type = 'button'; b.textContent = tr('復原'); b.addEventListener('click', e => { e.stopPropagation(); t.remove(); fn(); setTimeout(() => { sync(true); if (panel === 'queue') renderSide(); }, 120); }); t.appendChild(b); }
  clearTimeout(toastT); toastT = setTimeout(() => t.remove(), ms || 2200);
}

/* ---- 記得上次聽到哪、播放模式、音量（都只存在這台瀏覽器） ----
   佇列存 localStorage：關掉分頁、隔天再開，迷你列會顯示「接著聽：歌名 1:23」，按播放才接著播（不自動出聲、不跳視窗）；按 × 就忘掉 */
const LASTK = 'sekai-last', MODEK = 'sekai-plmode', VOLK = 'sekai-vol';
let last = null, hadQ = false, saveAt = 0, modeS = '', prefS = '';
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
const lsJ = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
function saveLast() {
  if (!A || !A._snapOf) return;
  const pl = A._queue && A._queue.length ? A._snapOf().pl : null;
  if (pl) { hadQ = true; last = null; saveAt = Date.now(); lsSet(LASTK, JSON.stringify({ t: Date.now(), q: pl.q, i: pl.i, pos: pl.pos })); }
  else if (hadQ && !(A._queue && A._queue.length)) { hadQ = false; lsSet(LASTK, null); }
}
function keepState() {   // 每次同步畫面都會跑：有變才寫
  const st = A.state, m = (st.plRepeat || 'all') + '|' + (st.plShuffle ? 1 : 0);
  if (m !== modeS) { if (modeS) lsSet(MODEK, m); modeS = m; }
  const v = (A._pref || st.vocalPref || '') + (st.avChar || ''); if (v !== prefS) { prefS = v; if (OM && open) OM.repaint(); }   // 換了平常聽的版本：清單的下載狀態照新的版本重算
  const q = !!(A._queue && A._queue.length);
  if (q ? (last || !hadQ || (playing() && Date.now() - saveAt > 10000)) : hadQ) saveLast();
}
function loadLast() {
  const m = String((() => { try { return localStorage.getItem(MODEK); } catch (e) { return ''; } })() || '').split('|');
  if (/^(all|one|off)$/.test(m[0]) && !A._queue) A.setState({ plRepeat: m[0], plShuffle: m[1] === '1' });
  let v = null; try { v = localStorage.getItem(VOLK); } catch (e) {} if (v != null && v !== '' && +v >= 0 && +v <= 100) setVol(+v, 1);
  if (A._queue && A._queue.length) return;
  const o = lsJ(LASTK); if (!o || !Array.isArray(o.q) || !(Date.now() - o.t < 90 * 864e5)) return;
  const q = o.q.filter(x => x && x.id != null && typeof x.title === 'string' && (x.abnV || x.abnS || x.abn)); if (!q.length) return;
  last = { q, i: Math.min(Math.max(0, o.i | 0), q.length - 1), pos: Math.max(0, +o.pos || 0) };
}
export const lastOf = () => (last ? { song: last.q[last.i], pos: last.pos, n: last.q.length } : null);
export function resumeLast() {
  const l = last; if (!l) return false; last = null;
  l.q.forEach(x => { if (x.url && /^ost:/.test(x.abn || '') && A._ostUrl) A._ostUrl[x.abn] = x.url; });
  A._queue = l.q; A._queueOrig = l.q.slice(); A._qIdx = l.i;
  A.setState({ playerOn: true, playerMin: true });
  A._playSong(l.q[l.i]); const a = audio(); if (a) a._resume = l.pos;
  A._bumpQ(); setTimeout(() => { sync(true); if (open) renderSide(); }, 120); return true;
}
function dropLast() { last = null; lsSet(LASTK, null); sync(true); if (open && panel === 'lib') renderSide(); }
/* 使用者音量 0～100：引擎的目標音量固定 0.88，乘上去；iPhone／iPad 網頁不能調音量，回 false */
export const getVol = () => Math.round((A._AC.vol / .88) * 100);
export function setVol(v, quiet) {
  if (A._one && A._one()) return false;
  v = Math.max(0, Math.min(100, Math.round(+v))); A._AC.vol = .88 * v / 100; if (!quiet) lsSet(VOLK, String(v));
  const a = audio(); if (a && a._fi && !a._fo) A._fadeTo(a, A._AC.vol, .15);
  return true;
}

/* ---- 封面取色：縮到 24×24 取最鮮豔的幾種顏色當極光（封面站有開 CORS；拿不到就用團體色） ---- */
function paletteOf(s) {
  const key = s ? s.id : 0;
  if (colors[key]) return Promise.resolve(colors[key]);
  const fall = () => { const u = (s && s.units && s.units[0]) || 'vs', c = UNIT_COL[u] || '#5b6cff'; return ['#141420', c, '#3a3f8f', '#b04f9c', c]; };
  if (!s) return Promise.resolve(fall());
  return new Promise(res => {
    const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer';
    im.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 24, 24);
        const d = g.getImageData(0, 0, 24, 24).data, px = [];
        for (let i = 0; i < d.length; i += 4) { const r = d[i], gg = d[i + 1], b = d[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b); px.push({ r, g: gg, b, s: mx ? (mx - mn) / mx : 0, v: mx / 255 }); }
        const hex = p => '#' + [p.r, p.g, p.b].map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
        const vivid = px.filter(p => p.v > .25).sort((a, b) => (b.s * .7 + b.v * .3) - (a.s * .7 + a.v * .3));
        const pickD = [];   // 挑彼此差得夠多的
        for (const p of vivid) { if (pickD.every(q => Math.abs(q.r - p.r) + Math.abs(q.g - p.g) + Math.abs(q.b - p.b) > 90)) pickD.push(p); if (pickD.length >= 4) break; }
        while (pickD.length < 4) pickD.push(vivid[pickD.length] || { r: 90, g: 90, b: 140 });
        const avg = px.reduce((a, p) => ({ r: a.r + p.r, g: a.g + p.g, b: a.b + p.b }), { r: 0, g: 0, b: 0 }), n = px.length;
        const base = hex({ r: avg.r / n * .35, g: avg.g / n * .35, b: avg.b / n * .35 });
        res(colors[key] = [base].concat(pickD.map(hex)));
      } catch (e) { res(colors[key] = fall()); }
    };
    im.onerror = () => res(colors[key] = fall());
    im.src = jk(s);
  });
}
let bpmAt = 0;   // 之前載失敗就把空表記到關站為止（心情電台、極光節拍整段時間都沒有 BPM）；現在失敗只擋 60 秒，之後可以再試
async function loadBpm() {
  if (bpmMap) return bpmMap;
  if (Date.now() - bpmAt < 60000) return {};
  try { const v = (self.SC_DATA_V || {})['song-bpm.js']; const m = await import(new URL('/data/song-bpm.js?v=' + (v || new Date().toISOString().slice(0, 10)), location.origin).href); bpmMap = m.SONG_BPM || {}; } catch (e) { bpmAt = Date.now(); return {}; }
  return bpmMap;
}

/* ---- 歌詞：只讀已經辨識好的（不花 AI 額度）；沒有的讓使用者自己按「請 AI 辨識」 ---- */
/* 之前這兩支都沒有逾時、也沒看 r.ok：清單抓失敗會把「空清單」當成功快取 5 分鐘，那段時間每首都顯示「這首還沒有歌詞」（其實是連不上）；
   連不上時畫面只有一句錯誤、沒得重試；同一首（目前這首＋預抓下一首）還會各抓一次。現在：逾時、失敗不快取、同一個請求共用、錯誤附重試（re：1＝重抓、2＝重新辨識）。 */
const tmo = ms => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {});
let asrP = null; const lyrBusy = new Map();
function asrList() {
  if (asrSet) return Promise.resolve(asrSet);
  return asrP || (asrP = fetch(A.GAMES_API + '/lyrics/asr-list', tmo(15000)).then(r => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))).then(d => {
    if (!d || !Array.isArray(d.abn)) throw new Error('shape');
    const set = asrSet = new Set(d.abn); setTimeout(() => { if (asrSet === set) asrSet = null; }, 5 * 60 * 1000);
    return set;
  }).finally(() => { asrP = null; }));
}
const abnOf = s => { try { const a = audio(); return (a && a._abn && !/^ost:/.test(a._abn) ? a._abn : '') || (s ? A.songAbn(s) : ''); } catch (e) { return ''; } };
function fetchLyrics(abn, force) {
  if (!abn) return Promise.resolve({ none: true });
  if (lyrCache.has(abn) && !force) return Promise.resolve(lyrCache.get(abn));
  const k = (force ? 'f|' : '') + abn; if (lyrBusy.has(k)) return lyrBusy.get(k);
  const p = (async () => {
    const down = { err: tr('連不上歌詞服務'), re: force ? 2 : 1 };
    if (!force) { let set = null; try { set = await asrList(); } catch (e) { return down; } if (!set.has(abn)) return { none: true }; }
    try {
      const r = await fetch(A.GAMES_API + '/lyrics/asr?v=5&abn=' + encodeURIComponent(abn), tmo(force ? 300000 : 20000)); const d = (await r.json().catch(() => null)) || {};   // 第一次辨識要 1～3 分鐘（後端抓音檔 30 秒＋辨識 150 秒＋翻譯 110 秒，240 秒會先斷，重試又算一次額度；跟練歌房一樣等 300 秒）；已辨識好的只是讀快取
      if (r.ok && Array.isArray(d.lines) && d.lines.length) {
        const out = { lines: d.lines.map(x => ({ t: +(x && x.t) || 0, text: String((x && x.text) || '') })), map: d.map && typeof d.map === 'object' ? d.map : null, by: d.fixBy || '' };
        lyrCache.set(abn, out); return out;
      }
      return d.error === 'cap_day' || d.error === 'cap_ip' ? { err: tr('今天的 AI 辨識額度用完了，明天再來') } : d.error === 'no_ai' ? { err: tr('AI 辨識目前沒有開放') } : { err: tr('AI 辨識沒成功，等一下再試'), re: force ? 2 : 1 };
    } catch (e) { return down; }
  })();
  lyrBusy.set(k, p); p.then(() => lyrBusy.delete(k));
  return p;
}

/* ---- 迷你播放器 ---- */
const DISCK = 'sekai-amp-disc';
const discOn = () => { try { return localStorage.getItem(DISCK) === '1'; } catch (e) { return false; } };
/* 唱片的位置：預設停在客服鈕正上方、中心線對齊；可以拖，放開就吸到最近的左／右邊緣（右邊時跟客服鈕同一條中心線、自動避開它）。
   記「哪一邊」和「離底部多遠」，換螢幕大小也站得住 */
const DPK = 'sekai-amp-disc-pos', D = 62;
const dpGet = () => { try { return JSON.parse(localStorage.getItem(DPK) || 'null') || {}; } catch (e) { return {}; } };
function fabRect() {
  const f = document.querySelector('.hp-fab'); if (!f || root().classList.contains('sw-no-hp')) return null;
  /* 用版面位置（offset*），不用 getBoundingClientRect：客服鈕收起／露一角時有 translate、進場有 scale 動畫，
     那時量到的是移動中的位置，音符鈕會被擺到客服鈕原本的位置、跟「回到頂端」疊在一起 */
  const w = f.offsetWidth, h = f.offsetHeight; if (!w) return null;
  return { left: f.offsetLeft, top: f.offsetTop, width: w, height: h, right: f.offsetLeft + w, bottom: f.offsetTop + h };
}
function discBounds() {
  const dk = document.querySelector('.dock'), dr = dk && dk.getClientRects().length ? dk.getBoundingClientRect() : null;
  return { min: 72, max: (dr ? dr.top : innerHeight) - D - 10 };
}
function discX(side, fr) {
  const cx = fr ? fr.left + fr.width / 2 : innerWidth - 16 - 28;
  return side === 'l' ? Math.max(8, Math.round(innerWidth - cx - D / 2)) : Math.min(innerWidth - D - 8, Math.round(cx - D / 2));   // 手機頁中段客服鈕只露一角（fab-peek）：唱片別跟著跑出畫面
}
function placeDisc() {
  const m = ui && ui.mini; if (!m || !m.classList.contains('disc') || m._drag) return;
  const fr = fabRect(), pos = dpGet(), side = pos.side === 'l' ? 'l' : 'r', bd = discBounds();
  let y = pos.b == null ? (fr ? fr.top - 14 - D : bd.max) : innerHeight - pos.b - D;
  y = Math.max(bd.min, Math.min(bd.max, y));
  if (side === 'r' && fr && y + D > fr.top - 10 && y < fr.bottom + 10) y = Math.max(bd.min, fr.top - 14 - D);   // 右邊別疊到客服鈕
  const x = discX(side, fr);
  if (m.style.left !== x + 'px' || m.style.top !== Math.round(y) + 'px') { m.style.left = x + 'px'; m.style.top = Math.round(y) + 'px'; m.style.right = 'auto'; m.style.bottom = 'auto'; }
}
function discDrag(m) {
  m.addEventListener('pointerdown', e => {
    if (!m.classList.contains('disc') || e.button > 0) return;
    const r = m.getBoundingClientRect();
    m._drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moved: false };
    try { m.setPointerCapture(e.pointerId); } catch (er) {}
  });
  m.addEventListener('pointermove', e => {
    const d = m._drag; if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
    d.moved = true; m.classList.add('drag');
    const bd = discBounds();
    m.style.left = Math.max(4, Math.min(innerWidth - D - 4, e.clientX - d.dx)) + 'px';
    m.style.top = Math.max(bd.min, Math.min(bd.max, e.clientY - d.dy)) + 'px';
    m.style.right = 'auto'; m.style.bottom = 'auto';
  });
  const up = () => {
    const d = m._drag; if (!d) return; m._drag = null; m.classList.remove('drag');
    if (!d.moved) return;
    m._noclick = true; setTimeout(() => { m._noclick = false; }, 400);
    const r = m.getBoundingClientRect();
    try { localStorage.setItem(DPK, JSON.stringify({ side: r.left + D / 2 < innerWidth / 2 ? 'l' : 'r', b: Math.round(innerHeight - r.bottom) })); } catch (er) {}
    placeDisc();
  };
  m.addEventListener('pointerup', up); m.addEventListener('pointercancel', up);
  addEventListener('resize', () => placeDisc());
}
/* 圓鈕時裡面的按鈕都收起來了，整顆要當一個按鈕：Tab 走得到、報讀器唸得出來（展開後改回一般的區塊） */
function discKb(m, on) {
  m.title = on ? tr('展開播放器') : ''; m.setAttribute('aria-label', tr(on ? '展開播放器' : '播放器')); m.setAttribute('role', on ? 'button' : 'region');
  if (on) m.setAttribute('tabindex', '0'); else m.removeAttribute('tabindex');
}
function setDisc(on) {
  try { on ? localStorage.setItem(DISCK, '1') : localStorage.removeItem(DISCK); } catch (e) {}
  const m = ui && ui.mini; if (!m) return;
  m.classList.toggle('disc', on);
  if (!on) ['left', 'top', 'right', 'bottom'].forEach(k => m.style.removeProperty(k)); discKb(m, on);
  syncMini();
}
/* 第一次縮小成圓鈕：講一次怎麼展開、可以拖（只講一次） */
function discHint() {
  try { if (localStorage.getItem('sekai-amp-dhint')) return; localStorage.setItem('sekai-amp-dhint', '1'); } catch (e) { return; }
  toast(tr('播放器縮小成圓鈕了：點一下展開，按住可以拖到別的位置'));
}
/* 沒有歌時的 44px 圓鈕（各種寬度）：疊在客服鈕正上方、中心線對齊、間距 12px（客服鈕被關掉或量不到就照 CSS 的位置） */
const IDLE_MQ = { matches: true };   // 各種寬度沒有歌時都收成圓鈕（審查 A2），都疊在客服鈕正上方
function placeIdle(m) {
  const want = m.classList.contains('idle') && !m.classList.contains('disc') && IDLE_MQ.matches;
  if (want && m._ip && root().classList.contains('fab-away')) return;   // 往下捲、客服鈕收起來時：圓鈕原地淡出（CSS），不跟著跑
  const fr = want ? fabRect() : null;
  if (!fr) { if (m._ip) { m._ip = 0; if (!m.classList.contains('disc')) ['left', 'top', 'right', 'bottom'].forEach(k => m.style.removeProperty(k)); } return; }
  const x = Math.max(8, Math.min(innerWidth - 44 - 8, Math.round(fr.left + fr.width / 2 - 22))), y = Math.max(72, Math.round(fr.top - 12 - 44));
  m._ip = 1;
  if (m.style.left !== x + 'px' || m.style.top !== y + 'px') { m.style.left = x + 'px'; m.style.top = y + 'px'; m.style.right = 'auto'; m.style.bottom = 'auto'; }
}
const IC_FX = SV('<path d="M6 4v7M6 15v5M12 4v3M12 11v9M18 4v9M18 17v3M3.5 13h5M9.5 9h5M15.5 15h5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>');
function buildMini() {
  const m = document.createElement('div');
  m.className = 'amp-mini'; m.setAttribute('role', 'region'); m.setAttribute('aria-label', tr('播放器'));
  m.innerHTML = `<span class="am-art am-ph">${IC.note}</span><div class="am-t"><b></b><span></span></div>
    <button type="button" class="am-pp" aria-label="${esc(tr('播放'))}">${IC.play}</button><button type="button" class="am-nx" aria-label="${esc(tr('下一首'))}">${IC.next}</button>
    <button type="button" class="am-fx" aria-haspopup="dialog" aria-expanded="false" aria-label="${esc(tr('音效'))}" title="${esc(tr('音效'))}">${IC_FX}</button><button type="button" class="am-rsx" aria-label="${esc(tr('不用接著聽'))}" title="${esc(tr('不用接著聽'))}">${IC.x}</button><button type="button" class="am-min" aria-label="${esc(tr('縮小成圓鈕'))}" title="${esc(tr('縮小成圓鈕'))}">${IC.shrink}</button><span class="am-hole"></span><div class="am-bar"><i></i></div>
    <span class="am-rt" hidden>${IC.radio}<span></span><button type="button" class="am-rx" aria-label="${esc(tr('停止電台'))}" title="${esc(tr('停止電台'))}">${IC.x}</button></span>`;
  if (discOn()) { m.classList.add('disc'); discKb(m, true); }
  discDrag(m);
  m.addEventListener('keydown', e => {   // 圓鈕本身拿到焦點時：Enter／空白鍵展開，焦點交給播放鍵。展開後裡面按鈕的按鍵不歸這裡管
    if (e.target !== m || !m.classList.contains('disc') || (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar')) return;
    e.preventDefault(); e.stopPropagation(); setDisc(false); const b = m.querySelector('.am-pp'); if (b) { try { b.focus(); } catch (x) {} }
  });
  m.addEventListener('click', e => {
    if (m._noclick) { m._noclick = false; return; }   // 剛拖完放開，不算點一下
    if (e.target.closest('.am-rsx')) { e.stopPropagation(); dropLast(); return; }
    if (e.target.closest('.am-pp')) { e.stopPropagation(); if (last && !curSong()) { resumeLast(); return; } if (!m.classList.contains('idle') && (curSong() || audio())) A._plCtl('toggle'); else openFull('lib'); sync(); return; }
    if (e.target.closest('.am-nx')) { e.stopPropagation(); A._plCtl('next'); setTimeout(sync, 120); return; }
    if (e.target.closest('.am-fx')) { e.stopPropagation(); fxOpen(e.target.closest('.am-fx')); return; }
    if (e.target.closest('.am-min')) { e.stopPropagation(); setDisc(true); try { m.focus({ preventScroll: true }); } catch (x) {} discHint(); return; }   // 按鈕收起來了，焦點留在圓鈕上，不要掉到頁面最上面
    if (e.target.closest('.am-rx')) { e.stopPropagation(); if (RM) RM.stop(); return; }   // 電台小標籤的 ×：停止電台（歌照常播）
    if (m.classList.contains('disc')) { setDisc(false); return; }   // 唱片：點一下展開回播放列
    openFull(curSong() ? '' : 'lib');
  });
  document.body.appendChild(m);
  return m;
}
/* 每 400ms 會跑一次：值跟上次寫的一樣就不碰 DOM。以前每次都重寫，css 的 :has() 規則會讓整頁樣式重算，靜置時手機主執行緒也一直忙 */
function put(el, k, v) {
  const o = el._put || (el._put = {}); if (o[k] === v) return; o[k] = v;
  if (k === 'text') el.textContent = v; else if (k === 'html') el.innerHTML = v; else if (k === 'hidden') el.hidden = v; else if (k.slice(0, 2) === '--') el.style.setProperty(k, v);
  else if (k === 'width' || k === 'display') el.style[k] = v; else el.setAttribute(k, v);
}
function syncMini() {
  const m = ui.mini, s = curSong(), on = playing();
  const lt = !s && !on && last ? last.q[last.i] : null, title = lt ? tr('接著聽：{0}').replace('{0}', lt.title) + ' ' + fmt(last.pos) : s ? s.title : (A.state.playerCur || '');
  m.classList.toggle('rsm', !!lt);
  const art = m.querySelector('.am-art'), src = s || lt ? jk(s || lt) : '';
  if (src) { if (art.tagName !== 'IMG') { const im = document.createElement('img'); im.className = 'am-art'; im.alt = ''; im.referrerPolicy = 'no-referrer'; art.replaceWith(im); } const im = m.querySelector('.am-art'); if (im.dataset.s !== src) { im.dataset.s = src; im.src = src; } }   // 比對自己設過的網址：備援（js/sb-fallback.js）把 src 換成鏡像後不要再設回去，否則會一直重載、封面閃爍
  else if (art.tagName === 'IMG') { const ph = document.createElement('span'); ph.className = 'am-art am-ph'; ph.innerHTML = IC.note; art.replaceWith(ph); }
  put(m.querySelector('.am-t b'), 'text', title || tr('沒有播放中的歌曲'));
  const sub = m.querySelector('.am-t span');
  put(sub, 'text', djMsg ? 'DJ ' + djMsg.name + '：' + djMsg.text : lt ? tr('上次聽到這裡，按播放接著聽') : title ? (subOf(s) || (on ? tr('播放中') : tr('已暫停'))) : tr('點這裡選歌或打開播放清單'));
  sub.classList.toggle('dj', !!djMsg);
  const rs = rdState(), rt = m.querySelector('.am-rt');
  put(rt, 'hidden', !rs);
  if (rs && rt.dataset.k !== rs.key) { rt.dataset.k = rs.key; rt.querySelector('span').textContent = rs.name; rt.title = rs.name; rt.style.setProperty('--c', rs.color || ''); }
  if (!rs && rt.dataset.k) rt.dataset.k = '';
  // 手機、沒有歌（沒載入、沒開電台）：收成右下角一顆小音符鈕（.idle，樣式在 CSS 的 600px 段），點了打開曲庫
  const idle = !title && !rs && !djMsg; m.classList.toggle('idle', idle); placeIdle(m);
  const pp = m.querySelector('.am-pp'); put(pp, 'html', on ? IC.pause : IC.play); put(pp, 'aria-label', lt ? title : idle ? tr('點這裡選歌或打開播放清單') : tr(on ? '暫停' : '播放'));
  put(m.querySelector('.am-nx'), 'display', (A._queue && A._queue.length > 1) ? '' : 'none');
  const a = audio(), pct = (a && a.duration ? Math.min(100, a.currentTime / a.duration * 100) : 0);
  put(m.querySelector('.am-bar i'), 'width', pct + '%');
  m.classList.toggle('on', on);
  if (m.classList.contains('disc')) { placeDisc(); put(m, '--amp-p', pct.toFixed(1) + '%'); const h = m.querySelector('.am-hole'); const ic = on ? 'pause' : 'play'; if (h.dataset.ic !== ic) { h.dataset.ic = ic; h.innerHTML = IC[ic]; } }
}

/* ---- 全螢幕 ---- */
function openFull(p) {
  if (open) { if (p != null) setPanel(p); return; }
  if (LT[p]) { libTab = p; p = 'lib'; }
  open = true; panel = p || ''; plView = null; cpView = null; libTried = false;
  const f = document.createElement('div');
  f.addEventListener('scroll', () => { if (f.scrollTop || f.scrollLeft) f.scrollTop = f.scrollLeft = 0; });   // 光暈比畫面大：移焦點時瀏覽器會把整層捲走
  f.className = 'amp-full'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true'); f.setAttribute('aria-label', tr('正在播放'));
  f.innerHTML = `<div class="amp-aur"><i></i><i></i><i></i><i></i><b></b></div><div class="amp-shade"></div><span class="amp-grab"></span>
  <div class="amp-in">
    <div class="amp-top"><button type="button" class="amp-ib amp-close" aria-label="${esc(tr('收合'))}">${IC.down}</button>
      <div class="amp-rtag" hidden>${IC.radio}<span></span><button type="button" data-act="rdstop" aria-label="${esc(tr('停止電台'))}" title="${esc(tr('停止電台'))}">${IC.x}</button></div><button type="button" class="amp-ib amp-more" aria-label="${esc(tr('更多'))}">${IC.more}</button></div>
    <div class="amp-body">
      <div class="amp-now">
        <img class="amp-art" alt="" referrerpolicy="no-referrer">
        <div class="amp-meta"><div class="t"><b></b><span></span></div><button type="button" class="amp-ib amp-fav" aria-pressed="false" hidden>${IC.starO}</button></div>
        <div class="amp-prog"><input type="range" min="0" max="1000" value="0" aria-label="${esc(tr('播放進度'))}"><div class="tm"><span class="el">0:00</span><div class="amp-seg amp-ver" role="group" aria-label="${esc(tr('演唱版本'))}" title="${esc(tr(VER_TIP))}"><button type="button" data-ver="virtual">${esc(tr('虛擬歌手版'))}</button><button type="button" data-ver="sekai">${esc(tr('SEKAI 版'))}</button></div><span class="rm">-0:00</span></div>
          <p class="amp-vhint" hidden>${esc(tr(VER_TIP))}</p>${xs('now')}</div>
        <div class="amp-ctl">
          <button type="button" class="sm amp-shuf" aria-label="${esc(tr('隨機播放'))}">${IC.shuffle}</button>
          <button type="button" class="md amp-prev" aria-label="${esc(tr('上一首'))}">${IC.prev}</button>
          <button type="button" class="lg amp-pp" aria-label="${esc(tr('播放'))}">${IC.play}</button>
          <button type="button" class="md amp-next" aria-label="${esc(tr('下一首'))}">${IC.next}</button>
          <button type="button" class="sm amp-rep" aria-label="${esc(tr('重複播放'))}">${IC.repeat}<span class="one"></span></button>
        </div>
        <div class="amp-mctl"><img alt="" referrerpolicy="no-referrer"><div class="amp-meta" style="flex:1;min-width:0"><div class="t"><b></b><span></span></div></div><button type="button" class="amp-ib amp-pp2">${IC.play}</button></div>
      </div>
      <div class="amp-side"></div>
    </div>
    <div class="amp-bot">
      <button type="button" data-p="lyr" aria-pressed="false" title="${esc(tr('歌詞'))}">${IC.lyrics}<span>${esc(tr('歌詞'))}</span></button>
      <button type="button" data-p="queue" aria-pressed="false" title="${esc(tr('接下來播放'))}">${IC.queue}<span>${esc(tr('佇列'))}</span></button>
      <button type="button" data-p="lib" aria-pressed="false" title="${esc(tr('我的播放清單'))}">${IC.lib}<span>${esc(tr('播放清單'))}</span></button>
      <button type="button" data-aplay="1" aria-haspopup="dialog" title="${esc(tr('用說的點歌'))}">${IC.mic}<span>${esc(tr('用說的點歌'))}</span></button>
    </div>
  </div>`;
  document.body.appendChild(f); ui.full = f; fill($('.amp-now', f), {});
  const prog = $('.amp-prog input', f);
  let dragging = false;
  prog.addEventListener('input', () => { dragging = true; const a = audio(); if (a && a.duration) { $('.amp-prog .el', f).textContent = fmt(prog.value / 1000 * a.duration); prog.style.setProperty('--p', prog.value / 10 + '%'); } });
  prog.addEventListener('change', () => { const a = audio(); if (a && a.duration) { try { a.currentTime = prog.value / 1000 * a.duration; if (a._fo) { a._fo = false; A._fadeTo(a, A._AC.vol, .25); } } catch (e) {} } dragging = false; });
  /* 拖出去又拖回原位放開：值沒變，瀏覽器不發 change，以前進度條就一直停在「拖曳中」不再走。放開、取消、失焦都結束拖曳（晚一拍，讓 change 先跑） */
  ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'blur'].forEach(k => prog.addEventListener(k, () => setTimeout(() => { dragging = false; }, 0)));
  f._dragging = () => dragging;
  f.addEventListener('click', onFullClick);
  // 手機：在上半部往下拉就收合
  let y0 = null, dy = 0;
  f.addEventListener('touchstart', e => { const t = e.target; if (t.closest('.amp-lyr,.amp-list,input,.amp-menu,.amp-lp')) { y0 = null; return; } y0 = e.touches[0].clientY; dy = 0; }, { passive: true });
  f.addEventListener('touchmove', e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); f.style.transform = dy ? `translateY(${dy}px)` : ''; }, { passive: true });
  f.addEventListener('touchend', () => { if (y0 == null) return; f.style.transform = ''; if (dy > 110) closeFull(); y0 = null; });
  document.addEventListener('keydown', onKey, true);
  // 鍵盤／報讀器：背景整個設成 inert（點不到、Tab 不到、報讀器也讀不到），焦點移到「收合」，關掉後還給原本按的那顆
  retFocus = document.activeElement;
  inertEls = [...document.body.children].filter(el => el !== f && !el.inert && !/^(SCRIPT|STYLE|LINK)$/.test(el.tagName));
  inertEls.forEach(el => { el.inert = true; });
  try { $('.amp-close', f).focus({ preventScroll: true }); } catch (e) {}
  histPush();
  lastKey = ''; setPanel(panel); sync(true); loop(); viz(v => open && ui.full === f && v.open(f));
}
/* 返回鍵／返回手勢收起播放器：打開時多推一筆歷史（同網址、state.amp），返回只退掉這一筆；
   用畫面上的收合、Esc、下滑收起時自己退掉那一筆，歷史不會越疊越多。
   popstate 用捕獲階段先接：是播放器自己這一筆就擋掉，不讓 js/app.js 的返回處理（換頁、關彈窗）也跑一次 */
let histTok = 0, histSkip = false, retFocus = null, inertEls = [], histWait = null;
function histPush() {
  try { histTok = Date.now(); history.pushState(Object.assign({}, history.state, { amp: histTok }), '', location.href); } catch (e) { histTok = 0; }
}
function onPop(e) {
  if (histSkip) { histSkip = false; e.stopImmediatePropagation(); const w = histWait; histWait = null; if (w) w(); return; }
  if (histTok && !(history.state && history.state.amp === histTok)) {
    histTok = 0; e.stopImmediatePropagation();
    const t = [...document.querySelectorAll('.amp-sh header .amp-ib,.amp-io .hd button')].pop();   // 播放器裡還開著一層（回顧、智慧清單、匯入匯出）：返回只退那一層
    if (t) { t.click(); histPush(); return; } closeFull(true);
  }
}
/* 回傳 Promise：歷史那一筆退完才 resolve（關掉播放器後要換頁的，等它退完再換，免得 back 退到新頁那一筆） */
function closeFull(fromPop) {
  if (!open) return Promise.resolve(); open = false; closeMenu(); if (fxP) fxP.then(m => m.closePanel(false), () => {});
  const f = ui.full; ui.full = null; cancelAnimationFrame(raf); viz(v => v.close());
  document.removeEventListener('keydown', onKey, true);
  f.classList.add('closing'); setTimeout(() => f.remove(), 280);
  inertEls.forEach(el => { el.inert = false; }); inertEls = [];
  const rf = retFocus; retFocus = null;
  try { (rf && rf.isConnected && rf !== document.body ? rf : ui.mini.querySelector('button:not([hidden])') || ui.mini).focus({ preventScroll: true }); } catch (e) {}
  let done = Promise.resolve();
  if (!fromPop && histTok && history.state && history.state.amp === histTok) {
    histTok = 0; histSkip = true;
    done = new Promise(res => { histWait = res; setTimeout(() => { if (histWait === res) { histWait = null; histSkip = false; res(); } }, 600); });
    try { history.back(); } catch (e) { histSkip = false; histWait = null; }
  }
  histTok = 0;
  return done;
}
/* Tab／Shift+Tab 在播放器裡循環（焦點在播放器上面另開的視窗裡時不管，例如選歌視窗） */
function trapTab(e) {
  const f = ui.full, ae = document.activeElement; if (!f || (ae && ae !== document.body && !f.contains(ae))) return;
  const list = [...f.querySelectorAll('button,input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])')].filter(el => !el.disabled && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
  if (!list.length) return;
  const first = list[0], last = list[list.length - 1];
  if (e.shiftKey && (ae === first || !f.contains(ae))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (ae === last || !f.contains(ae))) { e.preventDefault(); first.focus(); }
}
function onKey(e) {
  if (!open) return;
  if (e.key === 'Tab') return trapTab(e);
  const t = e.target; if (t && t.closest && t.closest('.amp-row .hd') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return;   // 把手上的 ↑／↓ 是排序
  if (t && (e.key === ' ' || e.key === 'Enter') && t.closest && t.closest('button,a[href]')) return;   // 焦點在按鈕上：空白鍵照常按下那顆按鈕
  if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'range') { if (e.key === 'Escape') { if (t.classList.contains('amp-sq') && t.value) { t.value = ''; t.dispatchEvent(new Event('input')); } else t.blur(); } return; }
  if (t && t.closest && t.closest('.amp-vol,[role="slider"]') && /^Arrow/.test(e.key)) return;   // 音量條上的方向鍵是調音量
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if ((MX && MX.closeSleepMenu()) || (EX && EX.close())) return; if (menu) closeMenu(); else closeFull(); }
  else if (e.key === ' ') { e.preventDefault(); A._plCtl('toggle'); setTimeout(sync, 60); }
  else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const a = audio(); if (a && a.duration) { e.preventDefault(); try { a.currentTime = Math.max(0, Math.min(a.duration - 1, a.currentTime + (e.key === 'ArrowRight' ? 5 : -5))); } catch (er) {} } }
}
const side0 = () => (ui.full && $('.amp-side', ui.full)) || {};
/* 演唱版本：全站統一叫「虛擬歌手版／SEKAI 版」（設定頁、歌曲詳情、練歌房同一組名字），第一次看到時多一行說明 */
const VER_TIP = '虛擬歌手版＝初音未來等虛擬歌手演唱；SEKAI 版＝遊戲角色一起演唱', VHK = 'sekai-amp-vhint';
function verHint(f) {
  const h = $('.amp-vhint', f), g = $('.amp-ver', f); if (!h || !g) return;
  let n = 0; try { n = +localStorage.getItem(VHK) || 0; } catch (e) {}
  if (n >= 3 || g.hidden) return;   // 前 3 次打開播放器（而且這首有分版本）才顯示
  h.hidden = false; try { localStorage.setItem(VHK, String(n + 1)); } catch (e) {}
}
/* 虛擬歌手版（バーチャル・シンガー ver.）／SEKAI 版（セカイ ver.）：用引擎的 vocalPref，切了在同一秒換過去（js/ampver.js）；選擇記在這台瀏覽器 */
const VPK = 'sekai-vpref';
function syncVer(f, s) {
  const g = $('.amp-ver', f); if (!g) return;
  const hasV = !!(s && s.abnV), hasS = !!(s && s.abnS);
  g.hidden = !s || !!s._rv || !(hasV || hasS); if (!g.hidden && !f._vh) { f._vh = 1; verHint(f); }   // 只有一個不分版本的音源就不顯示；角色電台指定了那位角色唱的版本（_rv），也不給切
  const at = A._verTo || abnOf(s), eff = !s ? '' : at === s.abnV ? 'virtual' : at === s.abnS ? 'sekai' : '';   // 亮著的是真的在播的版本；_verTo＝正在換過去的（js/ampver.js）
  g.querySelectorAll('[data-ver]').forEach(b => { const v = b.dataset.ver; b.setAttribute('aria-pressed', String(v === eff)); b.disabled = v === 'sekai' ? !hasS : !hasV; b.title = b.disabled ? tr('這首沒有這個版本') : ''; });
}
function setVer(v) {
  try { localStorage.setItem(VHK, '9'); } catch (e) {}   // 按過就懂了，說明不再出現
  try { localStorage.setItem(VPK, v); } catch (e) {}
  const h = handlers(); if (h.onVocalPref) h.onVocalPref({ currentTarget: { dataset: { v } } });
  if (curSong() && !playing()) A._plCtl('play');   // 暫停中切版本：從停住的地方用新版本接著播
  setTimeout(() => sync(true), 120);
}
function handlers() { try { return A.renderVals(); } catch (e) { return {}; } }
/* 星號：把正在播放的歌加入「收藏與待辦」（跟歌曲詳情的星號同一份收藏：kind 'song'） */
function syncFav(f, s) {
  const b = $('.amp-fav', f); if (!b) return;
  if (!s || s.id == null || !A.isFav) { b.hidden = true; return; }
  const on = A.isFav('song', s.id);
  b.hidden = false;
  if (b._on !== on) { b._on = on; b.innerHTML = on ? IC.star : IC.starO; b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  const lb = tr(on ? '從收藏移除' : '加入收藏'); b.setAttribute('aria-label', lb); b.title = lb + tr('（跟歌曲頁的星號同一份收藏）');
}
function toggleFavCur(b) {
  const s = curSong(); if (!s || s.id == null || !A.toggleFav) return;
  A.toggleFav({ kind: 'song', id: s.id, name: s.title || '', p: 'songs', patch: { songId: s.id } });
  b._on = null; syncFav(ui.full, s);
  if (b.getAttribute('aria-pressed') === 'true') { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
}
const REP = { all: '清單循環', one: '單曲循環', off: '播完就停' };
function onFullClick(e) {
  const b = e.target.closest('button,[data-act],.amp-ln,.amp-row,.amp-pl'); if (!b) { closeMenu(); return; }
  const f = ui.full;
  if (menu && !b.closest('.amp-menu')) closeMenu();
  if (b.classList.contains('amp-close')) return closeFull();
  if (b.classList.contains('amp-pp') || b.classList.contains('amp-pp2')) { if (last && !curSong()) resumeLast(); else if (curSong() || audio()) A._plCtl('toggle'); else setPanel('lib'); return setTimeout(sync, 60); }
  if (b.classList.contains('amp-next')) { A._plCtl('next'); return setTimeout(sync, 120); }
  if (b.classList.contains('amp-prev')) { A._plCtl('prev'); return setTimeout(sync, 120); }
  if (b.classList.contains('amp-shuf')) { const h = handlers(); h.onPlayerShuffle && h.onPlayerShuffle(); return setTimeout(() => { sync(true); if (panel === 'queue') renderSide(); toast(tr(A.state.plShuffle ? '隨機播放：開' : '隨機播放：關')); }, 80); }
  if (b.classList.contains('amp-rep')) { const h = handlers(); h.onPlayerRepeat && h.onPlayerRepeat(); return setTimeout(() => { sync(true); if (panel === 'queue') renderSide(); toast(tr(REP[A.state.plRepeat || 'all'])); }, 80); }
  if (b.classList.contains('amp-fav')) return toggleFavCur(b);
  if (b.dataset.ver) return setVer(b.dataset.ver);
  if (b.classList.contains('amp-more')) return showMore(b);
  if (b.dataset.p && b.closest('.amp-bot')) return setPanel(panel === b.dataset.p ? '' : b.dataset.p);
  if (b.classList.contains('amp-ln')) { const i = +b.dataset.i, l = lyr && lyr.lines && lyr.lines[i], a = audio(); if (l && a && isFinite(l.t)) { try { a.currentTime = Math.max(0, l.t - .05); if (a._fo) { a._fo = false; A._fadeTo(a, A._AC.vol, .25); } } catch (er) {} userScrollAt = 0; } return; }
  const act = b.dataset.act; if (!act) return;
  doAct(act, b.dataset, b);
}
function setPanel(p) {
  if (LT[p]) { libTab = p; plView = cpView = null; p = 'lib'; }   // pl／radio／hist／cp：直接打開曲庫的那一頁
  if (panel !== p) { qMore = Q_PAGE; qPast = false; }
  panel = p || ''; const f = ui.full; if (!f) return;
  f.classList.toggle('panel', !!panel);
  f.querySelectorAll('.amp-bot [data-p]').forEach(x => { x.classList.toggle('on', x.dataset.p === panel); x.setAttribute('aria-pressed', String(x.dataset.p === panel)); });
  renderSide();
}
function renderSide() {
  const f = ui.full; if (!f) return; const side = $('.amp-side', f);
  if (panel === 'lyr') { side.innerHTML = `<div class="amp-lyr" aria-live="off"></div>`; const box = $('.amp-lyr', side); box.addEventListener('scroll', () => { if (Date.now() - (box._auto || 0) > 600) userScrollAt = Date.now(); }, { passive: true }); renderLyrics(); }
  else if (panel === 'queue') renderQueue(side);
  else if (panel === 'lib') renderLib(side);
  else side.innerHTML = '';
  fill(side, { pl: panel === 'lib' && plView ? loadPls().find(x => x.id === plView) : null });
}
function renderLyrics(msg) {
  const box = ui.full && $('.amp-lyr', ui.full); if (!box) return;
  lyrActive = -1;
  if (msg) { box.innerHTML = `<div class="amp-msg">${msg}</div>`; return; }
  if (!curSong()) { box.innerHTML = `<div class="amp-msg">${esc(tr('還沒有播放中的歌'))}</div>`; return; }
  if (!lyr) { box.innerHTML = `<div class="amp-msg">${esc(tr('歌詞載入中…'))}</div>`; return; }
  if (lyr.none) { box.innerHTML = `<div class="amp-msg">${esc(tr('這首還沒有歌詞。'))}<br><button type="button" data-act="asr">${esc(tr('請 AI 聽歌辨識歌詞'))}</button><div style="font-size:12px;opacity:.7;margin-top:8px">${esc(tr('第一次約 1～3 分鐘，之後大家共用'))}</div></div>`; return; }
  if (lyr.err) { box.innerHTML = `<div class="amp-msg">${esc(lyr.err)}${lyr.re ? `<br><button type="button" data-act="asr">${esc(tr('重試'))}</button>` : ''}</div>`; return; }
  if (lyr.loading) { box.innerHTML = `<div class="amp-msg">${esc(tr('AI 正在聽歌辨識歌詞…（第一次約 1～3 分鐘，之後大家共用）'))}</div>`; return; }
  const map = lyr.map || {};
  const f0 = lyr.lines.findIndex(l => l.text);
  box.innerHTML = `<div class="amp-intro" hidden>${IC.note}${esc(tr('前奏'))}<span class="wave" aria-hidden="true"><i></i><i></i><i></i></span></div>`
    + lyr.lines.map((l, i) => !l.text ? `<div class="amp-ln gap" data-i="${i}"></div>` : `<div class="amp-ln${i === f0 ? ' first' : ''}" data-i="${i}">${esc(l.text)}${map[l.text] && map[l.text][0] && map[l.text][0] !== l.text ? `<small>${esc(map[l.text][0])}</small>` : ''}</div>`).join('')
    + (lyr.by ? `<div class="amp-msg" style="font-size:12px">${esc(tr('這首的歌詞由 {0} 修正過，感謝！').replace('{0}', lyr.by))}</div>` : `<div class="amp-msg" style="font-size:12px">${esc(tr('歌詞由 AI 聽歌辨識，可能有誤'))}</div>`);
  tickLyrics(true);
}
function tickLyrics(force) {
  const box = ui.full && $('.amp-lyr', ui.full), a = audio(); if (!box || !lyr || !lyr.lines || !a) return;
  const t = a.currentTime + 0.15; let k = -1;
  for (let i = 0; i < lyr.lines.length; i++) { if (lyr.lines[i].t <= t) k = i; else break; }
  if (k === lyrActive && !force) return;
  lyrActive = k;
  const els = box.querySelectorAll('.amp-ln');
  els.forEach((el, i) => { el.classList.toggle('on', i === k); el.classList.toggle('done', i < k); });
  // 前奏（第一句還沒開始、而且離開頭超過 1.5 秒）：亮「前奏」小標、第一句先半亮
  const pre = k < 0 && lyr.lines.length > 0 && lyr.lines[0].t > 1.5, intro = $('.amp-intro', box);
  box.classList.toggle('pre', pre); if (intro) intro.hidden = !pre;
  // 正在唱的那句捲到面板上方約五分之一（空白間奏行就對齊下一句）；使用者自己捲過 3.5 秒內不搶
  let el = pre ? intro : els[k]; while (el && el.classList.contains('gap') && el.nextElementSibling) el = el.nextElementSibling;
  if (Date.now() - userScrollAt > 3500) glide(box, el ? el.offsetTop - box.clientHeight * 0.22 : 0, force ? 0 : 650);
}
// 自己做的捲動動畫（先快後慢，像 Apple Music 歌詞往上推）；瀏覽器內建的 smooth 太平、手機上還會被打斷
function glide(box, top, ms) {
  top = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight));
  cancelAnimationFrame(box._gl || 0); box._auto = Date.now();
  const from = box.scrollTop, d = top - from;
  if (!ms || Math.abs(d) < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) { box.scrollTop = top; return; }
  const t0 = performance.now();
  const step = now => { const p = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - p, 3); box.scrollTop = from + d * e; box._auto = Date.now(); if (p < 1) box._gl = requestAnimationFrame(step); };
  box._gl = requestAnimationFrame(step);
}
function rowHTML(s, i, extra, cur) {
  return `<div class="amp-row${cur ? ' cur' : ''}" data-act="${extra.act}" data-i="${i}" data-id="${s.id}">${jk(s) ? `<img src="${esc(jk(s))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="ph"></span>`}<button type="button" class="t" data-act="${extra.act}" data-i="${i}" data-id="${s.id}"${cur ? ' aria-current="true"' : ''}><b>${esc(s.title)}</b><span>${esc(subOf(s))}</span></button>${extra.btns || ''}</div>`;
}
/* 佇列：正在播放一列、接下來的先畫 60 列（捲到底再補），已經播過的收合。以前整份 700 多首一次畫完，手機打開會卡一兩秒 */
const Q_PAGE = 60; let qMore = Q_PAGE, qPast = false;
function renderQueue(side) {
  const q = A._queue || [], i0 = A._qIdx || 0, n = q.length - 1 - i0, rep = A.state.plRepeat || 'all';
  const row = i => rowHTML(q[i], i, { act: 'qjump', btns: i === i0 ? '' : `<span class="acts"><button type="button" class="x" data-act="qrm" data-i="${i}" aria-label="${esc(tr('移除'))}" title="${esc(tr('移除'))}">${IC.x}</button>${i > i0 && n > 1 ? hdHTML(i) : ''}</span>` }, i === i0);
  const rows = (a, b) => { let h = ''; for (let i = Math.max(0, a); i < Math.min(b, q.length); i++) h += row(i); return h; };
  const end = rdState() ? '電台會一直接新的歌' : A._after && A._after() || (rep === 'one' ? '單曲循環中：這首會一直重播，按下一首才會換' : rep === 'off' ? '播完這些就停' : '播完會從第一首重新開始');
  side.innerHTML = `<div class="amp-h"><b>${esc(tr('佇列'))}</b>${q.length ? `<button type="button" class="amp-btn ghost" data-act="saveq" style="margin:0">${esc(tr('存成播放清單'))}</button>` : ''}</div>${xs('queue-top')}
    <div class="amp-list" data-dnd="q">${q.length ? (i0 ? `<button type="button" class="amp-qpast" data-act="qpast" aria-expanded="${qPast}">${esc(tr(qPast ? '收起播過的' : '前面還有 {0} 首').replace('{0}', i0))}</button>${qPast ? rows(i0 - 60, i0) : ''}` : '')
      + `<div class="amp-sub">${esc(tr('正在播放'))}</div>${row(i0)}<div class="amp-sub">${esc(tr('接下來（共 {0} 首）').replace('{0}', n))}</div>${rows(i0 + 1, i0 + 1 + qMore)}<div class="amp-qend">${esc(tr(end))}</div>${xs('queue-end')}`
      : `<div class="amp-msg">${esc(tr('佇列是空的。到「我的播放清單」或歌曲頁挑歌開始播放。'))}</div>`}</div>`;
  const list = $('.amp-list', side);
  list.addEventListener('scroll', () => {
    if (i0 + 1 + qMore >= q.length || list.scrollTop + list.clientHeight < list.scrollHeight - 600 || A._queue !== q || A._qIdx !== i0) return;
    const e = $('.amp-qend', list); if (e) { e.insertAdjacentHTML('beforebegin', rows(i0 + 1 + qMore, i0 + 1 + qMore + Q_PAGE)); qMore += Q_PAGE; }
  }, { passive: true });
  dnd(side);
}
/* ---- 拖曳排序（佇列、播放清單共用）：列右邊的 ≡ 把手，pointer events（滑鼠、觸控、觸控筆都一樣），拖到邊緣會自己捲；
   鍵盤：聚焦把手按 ↑／↓ 一次移一格 ---- */
const hdHTML = i => `<button type="button" class="x hd" data-i="${i}" aria-label="${esc(tr('拖曳調整順序（也可以用上下鍵）'))}" title="${esc(tr('拖曳調整順序'))}">${IC.grip}</button>`;
function moveItem(kind, from, to) {
  if (from === to || to < 0) return;
  if (kind === 'q') {
    const q = A._queue; if (!q || !q[from] || to >= q.length || to <= A._qIdx) return;   // 只排「接下來」的歌
    const cur = q[A._qIdx], it = q.splice(from, 1)[0]; q.splice(to, 0, it);
    A._qIdx = Math.max(0, q.indexOf(cur));
    if (!A.state.plShuffle) A._queueOrig = q.slice();   // 沒開隨機：原始順序也跟著改（關掉隨機時回到這個順序）
    try { A._preloadNext && A._preloadNext(); } catch (e) {}   // 下一首換了：重新預載（引擎自己的方法，跟移除歌曲時一樣）
    A._bumpQ && A._bumpQ();
  } else {
    const pls = loadPls(), pl = pls.find(x => x.id === plView); if (!pl) return;
    const ids = pl.ids.filter(id => songById(id)); if (!ids[from] || to >= ids.length) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]); pl.ids = ids; savePls(pls);
  }
  keepScroll(renderSide);
  const h = side0().querySelector && side0().querySelector(`.amp-list .hd[data-i="${to}"]`); if (h && kind === dndKey) { try { h.focus({ preventScroll: true }); } catch (e) {} }
}
let dndKey = '', libTried = false;
function dnd(side) {
  const list = $('.amp-list[data-dnd]', side); if (!list) return;
  const kind = list.dataset.dnd;
  list.addEventListener('keydown', e => {
    const h = e.target.closest('.hd'); if (!h || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault(); e.stopPropagation(); const i = +h.dataset.i; dndKey = kind; moveItem(kind, i, i + (e.key === 'ArrowUp' ? -1 : 1)); dndKey = '';
  });
  list.addEventListener('pointerdown', e => {
    const h = e.target.closest('.hd'); if (!h || e.button > 0) return;
    const row = h.closest('.amp-row'), rows = [...list.querySelectorAll('.amp-row')].filter(r => r.querySelector('.hd')), from = rows.indexOf(row); if (from < 0) return;
    e.preventDefault();
    const lr = list.getBoundingClientRect(), y0 = e.clientY - lr.top + list.scrollTop, tops = rows.map(r => r.offsetTop), hs = rows.map(r => r.offsetHeight);
    const mids = rows.map((r, i) => tops[i] + hs[i] / 2), rh = hs[from] + (rows[1] ? Math.abs(tops[1] - tops[0]) - hs[0] : 0);
    let to = from, lastY = e.clientY, moved = false, scT = 0;
    try { h.setPointerCapture(e.pointerId); } catch (er) {}
    const paint = () => {
      const y = lastY - list.getBoundingClientRect().top + list.scrollTop, dy = y - y0;
      row.style.transform = `translateY(${dy}px)`;
      const c = tops[from] + hs[from] / 2 + dy; to = from;
      for (let i = 0; i < rows.length; i++) { if (i < from && c < mids[i]) { to = i; break; } }
      for (let i = rows.length - 1; i > from; i--) { if (c > mids[i]) { to = i; break; } }
      rows.forEach((r, i) => { if (i === from) return; r.style.transform = (i >= to && i < from) ? `translateY(${rh}px)` : (i <= to && i > from) ? `translateY(${-rh}px)` : ''; });
    };
    const auto = () => {   // 拖到清單上下緣：自己捲
      const r = list.getBoundingClientRect(), d = lastY < r.top + 48 ? -10 : lastY > r.bottom - 48 ? 10 : 0;
      if (d) { list.scrollTop += d; paint(); }
      scT = requestAnimationFrame(auto);
    };
    const move = ev => {
      lastY = ev.clientY;
      if (!moved) { if (Math.abs(lastY - e.clientY) < 4) return; moved = true; list.classList.add('dnd'); row.classList.add('drag'); scT = requestAnimationFrame(auto); }
      paint();
    };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
      cancelAnimationFrame(scT); list.classList.remove('dnd'); row.classList.remove('drag'); rows.forEach(r => { r.style.transform = ''; });
      if (moved) { h._noclick = true; moveItem(kind, +h.dataset.i, +$('.hd', rows[to]).dataset.i); }
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  });
}
function mosaic(ids) {
  const im = ids.slice(0, 4).map(songById).filter(Boolean);
  if (!im.length) return `<div class="mo"><span class="ph">${IC.note}</span></div>`;
  if (im.length < 4) return `<div class="mo one"><img src="${esc(jk(im[0]))}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>`;
  return `<div class="mo">${im.map(s => `<img src="${esc(jk(s))}" alt="" loading="lazy" referrerpolicy="no-referrer">`).join('')}</div>`;
}
/* 作曲家分類：同一首掛多位作曲（Giga & Mitchie M、A／B、A×B）就每位各算一首；只列 2 首以上的。
   台服、日服各一筆的同一首（同名）只算一次，留台服那筆 */
const CP_ONE = new Set(['Dios/シグナルP']);
const cpNames = c => { c = String(c || '').trim(); if (!c) return []; if (CP_ONE.has(c)) return [c]; return c.split(/\s*(?:&|＆|\/|／|、|,|，|×)\s*/).map(x => x.trim()).filter(Boolean); };
const playable = s => { try { return !!A.songAbn(s); } catch (e) { return false; } };
function composers() {
  const m = new Map();
  songs().forEach(s => { if (!playable(s)) return; cpNames(s.composer).forEach(n => { if (/^(?:[-－—―?？]+|未知|不明|unknown)?$/i.test(n)) return; const k = n.toLowerCase(); const o = m.get(k) || m.set(k, { n, list: [] }).get(k); const i = o.list.findIndex(x => x === s || x.title === s.title); if (i < 0) o.list.push(s); else if (o.list[i].jp && !s.jp) o.list[i] = s; }); });
  const a = [...m.values()].filter(o => o.list.length >= 2);
  return cpSort === 'n' ? a.sort((x, y) => y.list.length - x.list.length || x.n.localeCompare(y.n, 'ja')) : a.sort((x, y) => x.n.localeCompare(y.n, 'ja'));
}
const cpSongs = o => { const l = o.list.slice(), d = s => s.published || 0; return cpSongSort === 'title' ? l.sort((a, b) => String(a.title).localeCompare(String(b.title), 'ja')) : l.sort((a, b) => cpSongSort === 'new' ? d(b) - d(a) : d(a) - d(b)); };
const cpFind = () => cpView && composers().find(o => o.n === cpView);
const seg = (act, cur, opts) => `<div class="amp-seg" role="group">${opts.map(([v, n]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${v === cur}">${esc(tr(n))}</button>`).join('')}</div>`;
function renderComposer(side) {
  const o = cpFind();
  if (!o) { cpView = null; return renderLib(side); }
  const list = cpSongs(o);
  side.innerHTML = `<div class="amp-h"><button type="button" class="amp-ib" data-act="cpback" aria-label="${esc(tr('返回'))}" style="transform:rotate(90deg)">${IC.down}</button><b>${esc(o.n)}</b><span class="n">${list.length} ${esc(tr('首'))}</span></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
      <button type="button" class="amp-btn" data-act="cpplay" style="margin:0">${esc(tr('播放'))}</button>
      <button type="button" class="amp-btn ghost" data-act="cpshuf" style="margin:0">${esc(tr('隨機播放'))}</button>
      ${seg('cpss', cpSongSort, [['old', '舊→新'], ['new', '新→舊'], ['title', '曲名']])}</div>
    <div class="amp-list">${list.map((s, i) => rowHTML(s, i, { act: 'cpfrom' }, curSong() && curSong().id === s.id)).join('')}</div>`;
}
function composerHTML() {
  const a = composers(); if (!a.length) return '';
  return `<div class="amp-h"><b>${esc(tr('依作曲家'))}</b><span class="n">${esc(tr('{0} 位 · 2 首以上').replace('{0}', a.length))}</span></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
      <input type="search" class="amp-cpq" placeholder="${esc(tr('找作曲家'))}" aria-label="${esc(tr('找作曲家'))}">
      ${seg('cps', cpSort, [['n', '曲數多'], ['az', '名稱']])}</div>
    <div class="amp-cpl">${a.map(o => `<button type="button" class="amp-cp" data-act="cpopen" data-n="${esc(o.n)}" data-k="${esc(o.n.toLowerCase())}"><img src="${esc(jk(o.list[0]))}" alt="" loading="lazy" referrerpolicy="no-referrer"><b>${esc(o.n)}</b><span>${o.list.length}</span></button>`).join('')}</div>`;
}
/* 曲庫分四頁：清單（自己的與智慧清單）、聽電台、聽過的（最近播放與回顧）、作曲家。搜尋在最上面，四頁都用得到 */
const LT = { pl: '清單', radio: '聽電台', hist: '聽過的', cp: '作曲家' }; let libTab = 'pl';
function setLib(v) { if (!LT[v]) return; libTab = v; const s = side0(); s.querySelectorAll('.amp-lt button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v))); s.querySelectorAll('[data-lt]').forEach(d => { d.hidden = d.dataset.lt !== v; }); }
function renderLib(side) {
  if (!songs().length) {
    /* 之前：曲庫載不到時每 300ms 重畫一次、每次重畫又叫一次 loadSongs（失敗時是六個 master 檔）——離線開著這個面板就無限重抓，
       畫面永遠停在「載入中」。現在試過一次還是空的（而且不是別處正在載）就顯示錯誤與重試鈕 */
    const st = A.state || {};
    if (libTried && !st.songLoad) { side.innerHTML = `<div class="amp-msg">${esc(tr(st.songErr || '歌曲資料載入失敗'))}<br><button type="button" data-act="libretry">${esc(tr('重試'))}</button></div>`; return; }
    libTried = true; side.innerHTML = `<div class="amp-msg">${esc(tr('曲庫載入中…'))}</div>`;
    Promise.resolve(A.loadSongs && A.loadSongs()).catch(() => {}).then(() => setTimeout(() => { if (open && panel === 'lib') renderSide(); }, 300)); return;
  }
  const pls = loadPls();
  if (cpView) return renderComposer(side);
  if (plView) {
    const pl = pls.find(x => x.id === plView);
    if (!pl) { plView = null; return renderLib(side); } libTab = 'pl';
    const list = plSongs(pl);
    side.innerHTML = `<div class="amp-h"><button type="button" class="amp-ib" data-act="plback" aria-label="${esc(tr('返回'))}" style="transform:rotate(90deg)">${IC.down}</button><b>${esc(pl.name)}</b>
        <button type="button" class="amp-ib" data-act="plren" aria-label="${esc(tr('改名'))}">${IC.edit}</button></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <button type="button" class="amp-btn" data-act="plplay" style="margin:0" ${list.length ? '' : 'disabled'}>${esc(tr('播放'))}</button>
        <button type="button" class="amp-btn ghost" data-act="plshuf" style="margin:0" ${list.length ? '' : 'disabled'}>${esc(tr('隨機播放'))}</button>
        <button type="button" class="amp-btn ghost" data-act="pladd" style="margin:0">＋ ${esc(tr('加歌'))}</button>
        <button type="button" class="amp-ib" data-act="plmore" aria-haspopup="menu" aria-label="${esc(tr('更多'))}" title="${esc(tr('更多'))}">${IC.more}</button></div>
      ${xs('pl')}<div class="amp-off"></div>
      <div class="amp-list" data-dnd="pl">${list.length ? list.map((s, i) => rowHTML(s, i, { act: 'plfrom', btns: `<span class="acts"><button type="button" class="x mv" data-act="plup" data-i="${i}" aria-label="${esc(tr('上移'))}" title="${esc(tr('上移'))}"${i ? '' : ' disabled'}>${IC.up}</button><button type="button" class="x mv" data-act="pldn" data-i="${i}" aria-label="${esc(tr('下移'))}" title="${esc(tr('下移'))}"${i < list.length - 1 ? '' : ' disabled'}>${IC.dn}</button><button type="button" class="x" data-act="plrm" data-i="${i}" aria-label="${esc(tr('移除'))}" title="${esc(tr('移除'))}">${IC.x}</button>${list.length > 1 ? hdHTML(i) : ''}</span>` }, false)).join('')
        : `<div class="amp-msg">${esc(tr('清單是空的，按「＋ 加歌」看封面挑歌。'))}</div>`}</div>`;
    if (OM) OM.paint(side, pl);
    dnd(side);   // 離線下載：「下載這個清單」／進度／已可離線播放、歌曲列的已下載小標（js/offline.js）
    return;
  }
  const la = last && !curSong() ? last.q[last.i] : null, lt = k => (libTab === k ? '' : ' hidden');
  side.innerHTML = `<div class="amp-list">${la ? `<div class="amp-last"><img src="${esc(jk(la))}" alt="" referrerpolicy="no-referrer"><div class="t"><b>${esc(la.title)}</b><span>${esc(tr('上次聽到 {0}，佇列共 {1} 首').replace('{0}', fmt(last.pos)).replace('{1}', last.q.length))}</span></div><button type="button" class="amp-btn" data-act="relast" style="margin:0">${esc(tr('接著聽'))}</button></div>` : ''}<div class="amp-find"><input type="search" class="amp-cpq amp-sq" enterkeyhint="search" autocomplete="off" value="${esc(sq)}" placeholder="${esc(tr('搜尋歌名、譯名、羅馬拼音'))}" aria-label="${esc(tr('搜尋歌名、譯名、羅馬拼音'))}"></div><div class="amp-sres" aria-live="polite"></div><div class="amp-rest">${xs('lib-top')}${seg('libt', libTab, Object.keys(LT).map(k => [k, LT[k]])).replace('amp-seg"', `amp-seg amp-lt" aria-label="${esc(tr('歌曲曲庫的分頁'))}"`)}
    ${xs('lib-top')}<div data-lt="radio"${lt('radio')}>${radioHTML()}${xs('lib-radio')}</div><div data-lt="hist"${lt('hist')}>${xs('lib-hist')}</div>
    <div data-lt="pl"${lt('pl')}><div class="amp-h"><b>${esc(tr('我的播放清單'))}</b><span class="n">${esc(tr('已建立 {0} 個 · 上限 {1} 個').replace('{0}', pls.length).replace('{1}', MAX_PL))}</span></div>
    <div class="amp-plg">
      ${pls.map(p => `<button type="button" class="amp-pl" data-act="plopen" data-id="${esc(p.id)}">${mosaic(p.ids)}<b>${esc(p.name)}</b><span>${p.ids.length} ${esc(tr('首'))}</span></button>`).join('')}
      ${pls.length < MAX_PL ? `<button type="button" class="amp-pl pnew" data-act="plnew"><div class="mo"><span class="ph">${IC.plus}</span></div><b>${esc(tr('新增播放清單'))}</b><span>${esc(tr('可以自己取名'))}</span></button>` : ''}
    </div>
    ${xs('lib-pls')}${xs('lib-mid')}<div class="amp-h" style="margin-top:22px"><b>${esc(tr('隨便聽聽'))}</b></div><div style="display:flex;gap:8px;flex-wrap:wrap">
      <button type="button" class="amp-btn ghost" data-act="pickplay" style="margin:0">${esc(tr('看封面選一首播放'))}</button>
      <button type="button" class="amp-btn ghost" data-act="shufall" style="margin:0">${esc(tr('全部歌曲隨機播放'))}</button></div></div><div data-lt="cp"${lt('cp')}>${composerHTML()}</div>${xs('lib-end')}</div></div>`;
  const si = $('.amp-sq', side); let sT = 0;
  si.addEventListener('input', () => { sq = si.value; clearTimeout(sT); sT = setTimeout(() => findSongs(side), 160); }); if (sq) findSongs(side);
  if (OM) OM.deco(side);
  const q = $('.amp-cpq:not(.amp-sq)', side);
  if (q) q.addEventListener('input', () => { const v = q.value.trim().toLowerCase(); side.querySelectorAll('.amp-cp').forEach(b => { b.hidden = !!v && !b.dataset.k.includes(v); }); });
}
/* 面板裡直接找歌（js/songsearch.js：曲名、中文譯名、英文名、羅馬拼音，打錯一點也找得到），馬上播、下一首播、加到最後都不會丟掉原本的佇列 */
let sq = '', SS = null;
const ssMod = () => (SS ? Promise.resolve(SS) : import(new URL('/js/songsearch.js?v=860456b68e', location.origin).href).then(m => (SS = m)));
async function findSongs(side) {
  const box = $('.amp-sres', side), rest = $('.amp-rest', side), q = sq.trim(); if (!box) return;
  rest.hidden = !!q; if (!q) { box.innerHTML = ''; return; }
  let l = [];
  try { const m = await ssMod(); await Promise.race([m.ready(), new Promise(r => setTimeout(r, 2500))]); if (sq.trim() !== q) return; const all = songs().filter(playable); l = all.filter(x => m.hit(x.id, x.title + ' ' + (x.composer || ''), q)); if (!l.length) l = m.rank(q, all).map(x => x.x); }
  catch (e) { const k = q.toLowerCase(); l = songs().filter(x => playable(x) && String(x.title).toLowerCase().includes(k)); }
  if (!box.isConnected) return;
  box.innerHTML = l.length ? l.slice(0, 40).map((x, i) => rowHTML(x, i, { act: 'spick', btns: `<span class="acts"><button type="button" class="x" data-act="snext" data-id="${x.id}" aria-label="${esc(tr('下一首播放'))}" title="${esc(tr('下一首播放'))}">${IC.next}</button><button type="button" class="x" data-act="send" data-id="${x.id}" aria-label="${esc(tr('加到最後'))}" title="${esc(tr('加到最後'))}">${IC.plus}</button></span>` }, curSong() && curSong().id === x.id)).join('')
    : `<div class="amp-msg">${esc(tr('找不到這首歌，換個寫法試試'))}</div>`;
  if (OM) OM.deco(side);
}
/* ---- SEKAI 電台：畫面在這裡，選歌、補歌、DJ 串場在 js/radio.js（第一次按電台才載入） ---- */
const MOOD = { hype: { n: '熱血', d: '又快又燃', c: '#e8445a', ic: 'flame' }, genki: { n: '元氣', d: '明亮輕快', c: '#e89a12', ic: 'sun' }, chill: { n: '放鬆', d: '慢慢聽', c: '#2a9d92', ic: 'moon' }, cry: { n: '哭歌', d: '感傷的歌', c: '#5872e8', ic: 'drop' } };
const RD_UNITS = ['ln', 'mmj', 'vbs', 'wxs', 'n25', 'vs'], DJK = 'sekai-radio-dj';
let RM = null, rmP = null, rdBusy = '', rdChars = false, rdLast = '', djMsg = null, djT = 0;
const rdState = () => { try { return RM ? RM.state() : null; } catch (e) { return null; } };
const djPref = () => { try { return localStorage.getItem(DJK) !== '0'; } catch (e) { return true; } };
const chImg = c => A.charaSd ? A.charaSd(c) : A.ASSET + '/character/character_sd_l/chr_sp_' + c + '.webp';
const chName = c => tr((A.charShort && A.charShort(c)) || '#' + c);
const chCol = c => (A.CHARA_COLOR || {})[c] || '#888';
/* 推角：localStorage 'sekai-oshi' 存角色 id（純數字；也接受 {"id":17} 這種 JSON） */
function oshiId() {
  let v = null; try { v = localStorage.getItem('sekai-oshi'); } catch (e) {}
  if (!v) return 0;
  let n = parseInt(v, 10);
  if (!(n >= 1)) { try { const o = JSON.parse(v); n = +(o && typeof o === 'object' ? (o.id || o.cid || o.ch || o.chara) : o); } catch (e) { n = 0; } }
  return n >= 1 && n <= 26 ? Math.floor(n) : 0;
}
function radioMod() {
  if (RM) return Promise.resolve(RM);
  return rmP || (rmP = import(new URL('/js/radio.js?v=be2f26b077', location.origin).href).then(m => {
    m.init({ A, tr, songs, playable, loadBpm, toast, UNIT_N, UNIT_COL, MOOD, dj: showDj, changed: rdChanged }); RM = m; return m;
  }).catch(e => { rmP = null; throw e; }));
}
async function rdStart(key, el) {
  if (rdBusy) return;
  rdBusy = key; if (el) el.classList.add('busy');
  try { const m = await radioMod(); if (!songs().length && A.loadSongs) await A.loadSongs(); await m.start(key); }
  catch (e) { errShow(e, { what: '電台', module: !RM }, { onRetry: () => rdStart(key, el) }); }
  rdBusy = ''; if (el) el.classList.remove('busy');
  rdChanged();
}
function rdChanged() {   // 電台開了／換了／停了：重畫曲庫面板的電台區；每換一首也會叫，只更新標籤與已播數
  setTimeout(() => {
    const st = rdState(), k = st ? st.key : '';
    if (k !== rdLast) { rdLast = k; if (open && panel === 'lib' && !plView && !cpView) renderSide(); }
    sync(true);
  }, 0);
}
function keepScroll(fn) { const l = $('.amp-list', side0()), y = l ? l.scrollTop : 0; fn(); const n = $('.amp-list', side0()); if (n) n.scrollTop = y; }
/* DJ 串場的卡片：全螢幕播放器上方一張卡、迷你播放器的第二行換成串場文字；ms 後自己收掉 */
function showDj(m, ms) {
  clearTimeout(djT); djMsg = m || null;
  if (djMsg) djT = setTimeout(() => { djMsg = null; renderDj(); if (ui) syncMini(); }, ms || 5000);
  renderDj(); if (ui) syncMini();
}
function renderDj() {
  const f = ui && ui.full; if (!f) return;
  let el = $('.amp-dj', f);
  if (!djMsg) { if (el) el.remove(); return; }
  const k = djMsg.cid + '|' + djMsg.text + '|' + (djMsg.voice ? 1 : 0);
  if (el && el.dataset.k === k) return;
  if (el) el.remove();
  el = document.createElement('div'); el.className = 'amp-dj'; el.dataset.k = k; el.setAttribute('role', 'status');
  el.style.setProperty('--c', djMsg.color || '#fff');
  el.innerHTML = `<img src="${esc(djMsg.img)}" alt="" referrerpolicy="no-referrer"><div class="t"><b>${IC.mic}DJ ${esc(djMsg.name)}${djMsg.voice ? '<span class="wave" aria-hidden="true"><i></i><i></i><i></i></span>' : ''}</b><span>${esc(djMsg.text)}</span></div>`;
  $('.amp-in', f).appendChild(el);
}
function radioHTML() {
  const rs = rdState(), oshi = oshiId(), dj = djPref();
  const cls = k => (rs && rs.key === k ? ' on' : '') + (rdBusy === k ? ' busy' : '');
  const tile = (k, c, ic, n, d, lb) => `<button type="button" class="amp-rd${cls(k)}" data-act="rdgo" data-k="${k}" style="--c:${c}" aria-pressed="${!!(rs && rs.key === k)}"${lb ? ` aria-label="${esc(lb)}" title="${esc(lb)}"` : ''}>${ic}<b>${esc(n)}</b>${d ? `<span>${esc(d)}</span>` : ''}</button>`;
  return `<div class="amp-h"><b>${esc(tr('SEKAI 電台'))}</b><button type="button" class="amp-btn ghost" data-act="rddj" aria-pressed="${dj}" style="margin:0;padding:7px 12px;display:inline-flex;align-items:center;gap:6px;font-size:13px"><span style="display:grid;width:16px;height:16px">${IC.mic}</span>${esc(tr(dj ? 'DJ 串場：開' : 'DJ 串場：關'))}</button></div>`
    + (rs ? `<div class="amp-rnow" style="--c:${rs.color}">${IC.radio}<div class="t"><b>${esc(tr('正在收聽'))} · ${esc(rs.name)}</b><span data-n>${esc(tr('已播 {0} 首').replace('{0}', rs.played))}</span></div><button type="button" class="amp-btn" data-act="rdstop">${esc(tr('停止電台'))}</button></div>` : '')
    + (oshi ? `<div class="amp-rdg" style="margin-bottom:8px"><button type="button" class="amp-rd oshi${cls('o:' + oshi)}" data-act="rdgo" data-k="o:${oshi}" style="--c:${chCol(oshi)}"><img src="${esc(chImg(oshi))}" alt="" loading="lazy" referrerpolicy="no-referrer"><div><b>${esc(tr('推角電台'))}</b><span>${esc(chName(oshi))}</span></div></button></div>` : '')
    + `<div class="amp-sub" style="margin-top:4px">${esc(tr('依團體'))}</div><div class="amp-rdg">${RD_UNITS.map(u => tile('u:' + u, UNIT_COL[u], IC.radio, unitName(u), unitName(u, true) !== unitName(u) ? unitName(u, true) : '', tr('{0} 電台').replace('{0}', unitName(u, true)))).join('')}</div>`
    + `<div class="amp-sub">${esc(tr('依心情'))}</div><div class="amp-rdg">${Object.keys(MOOD).map(k => tile('m:' + k, MOOD[k].c, IC[MOOD[k].ic], tr(MOOD[k].n), tr(MOOD[k].d))).join('')}</div>`
    + `<div class="amp-sub">${esc(tr('依角色'))}<button type="button" data-act="rdchars" aria-expanded="${rdChars}">${esc(tr(rdChars ? '收合' : '展開 26 位角色'))}${rdChars ? IC.up : IC.dn}</button></div>`
    + (rdChars ? `<div class="amp-chg">${Array.from({ length: 26 }, (_, i) => { const c = i + 1, k = 'c:' + c; return `<button type="button" class="amp-ch${cls(k)}" data-act="rdgo" data-k="${k}" style="--c:${chCol(c)}" aria-label="${esc(tr('{0} 電台').replace('{0}', chName(c)))}"><i><img src="${esc(chImg(c))}" alt="" loading="lazy" referrerpolicy="no-referrer"></i><b>${esc(chName(c))}</b></button>`; }).join('')}</div>` : '');
}
function askName(def, cb) {
  const side = ui.full && $('.amp-side', ui.full); if (!side) return;
  const box = document.createElement('div');
  box.className = 'amp-menu'; box.style.cssText = 'position:relative;margin-bottom:12px;max-width:none';
  box.innerHTML = `<div class="lbl">${esc(tr('播放清單名稱'))}</div><div style="padding:6px 8px 8px"><input type="text" maxlength="30" value="${esc(def || '')}" placeholder="${esc(tr('例：通勤、練歌、ニーゴ'))}"></div>
    <div style="display:flex;gap:8px;padding:0 8px 8px"><button type="button" class="amp-btn ghost" data-no style="margin:0">${esc(tr('取消'))}</button><button type="button" class="amp-btn" data-ok style="margin:0">${esc(tr('確定'))}</button></div>`;
  side.prepend(box);
  const inp = $('input', box); inp.focus(); inp.select();
  const done = ok => { const v = inp.value.trim(); box.remove(); if (ok) cb(v); };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); done(true); } if (e.key === 'Escape') { e.stopPropagation(); done(false); } });
  box.addEventListener('click', e => { e.stopPropagation(); if (e.target.closest('[data-ok]')) done(true); else if (e.target.closest('[data-no]')) done(false); });
}
async function pick(title, onPick) {
  try { const m = await import(new URL('/js/songpick.js?v=d9b269c648', location.origin).href); m.openSongPick({ title, tr, songs: songs(), onPick }); } catch (e) { errShow(e, { what: '選歌視窗', module: true }); }
}
function playList(list, start, shuffle) {
  list = list.filter(s => { try { return A.songAbn(s); } catch (e) { return false; } });
  if (!list.length) return;
  if (shuffle) { A._shuffleList(list); }
  else { if (A.state.plShuffle) A.setState({ plShuffle: false }); list._only = 1; A._queueFrom(list, list[start || 0]); }   // _only：自己的清單就算只有一兩首也照清單播，不自動補歌
  setTimeout(() => sync(true), 150);
}
function doAct(act, d, el) {
  const pls = loadPls(), pl = plView && pls.find(x => x.id === plView);
  const rerender = () => renderSide();
  if (act === 'qjump') { const i = +d.i; if (A._queue && A._queue[i]) { A._qIdx = i; A._playSong(A._queue[i]); A._bumpQ(); setTimeout(() => { sync(true); }, 120); } return; }
  if (act === 'qrm') { const h = handlers(); h.onQueueRemove && h.onQueueRemove({ currentTarget: { dataset: { i: d.i } }, stopPropagation() {} }); return setTimeout(rerender, 60); }
  if (act === 'qpast') { qPast = !qPast; return rerender(); }
  if (act === 'relast') { resumeLast(); return; }
  if (/^s(pick|next|end)$/.test(act)) {
    const s = songById(d.id), c = curSong(); if (!s) return;
    if (act !== 'spick' && c && c.id === s.id) return toast(tr('正在播放這首'));
    A._qPut([s], act === 'spick' ? 'now' : act === 'snext' ? 'next' : 'end');
    if (act !== 'spick') toast(tr(act === 'snext' ? '改成下一首播放' : '已加到最後'));
    return setTimeout(() => sync(true), 120);
  }
  if (act === 'saveq') { if (pls.length >= MAX_PL) return toast(tr('最多 10 個播放清單')); return askName(tr('我的清單') + ' ' + (pls.length + 1), name => { const p = newPl(name); if (!p) return; addToPl(p.id, (A._queue || []).map(s => s.id)); }); }
  if (act === 'asr') { const s = curSong(), abn = abnOf(s), f = !(lyr && lyr.re === 1); lyr = f ? { loading: true } : null; renderLyrics(); fetchLyrics(abn, f).then(r => { if (abnOf(curSong()) !== abn) return; lyr = r; if (r.lines) asrSet && asrSet.add(abn); renderLyrics(); }); return; }   // re＝1：只是沒抓到已經辨識好的歌詞，重抓就好，不要叫 AI 重新辨識（會算額度）
  if (act === 'libretry') { libTried = false; return rerender(); }
  if (act === 'plnew') return askName('', name => { const p = newPl(name); if (p) { plView = p.id; rerender(); } });
  if (act === 'plopen') { plView = d.id; return rerender(); }
  if (act === 'plback') { plView = null; return rerender(); }
  if (act === 'pickplay') return pick(tr('選一首播放'), id => { const s = songById(id); if (s) { A._qPut([s], 'now'); setTimeout(() => sync(true), 150); } });   // 插到目前這首後面馬上播，原本的佇列接在後面
  if (act === 'shufall') return playList(songs().slice(), 0, true);
  if (act === 'cpopen' || act === 'cpback') { cpView = act === 'cpopen' ? d.n : null; rerender(); const sd = side0(); sd.scrollTop = 0; if (sd.firstElementChild) sd.firstElementChild.scrollIntoView({ block: 'nearest' }); return; }
  if (act === 'libt') { setLib(d.v); return; }
  if (act === 'cps') { cpSort = d.v; return rerender(); }
  if (act === 'cpss') { cpSongSort = d.v; return rerender(); }
  if (act === 'rdgo') return rdStart(d.k, el);
  if (act === 'rdstop') { if (RM) RM.stop(); return; }
  if (act === 'rddj') { const on = !djPref(); try { localStorage.setItem(DJK, on ? '1' : '0'); } catch (e) {} if (RM) RM.setDj(on); toast(tr(on ? 'DJ 串場已開啟' : 'DJ 串場已關閉')); return keepScroll(rerender); }
  if (act === 'rdchars') { rdChars = !rdChars; return keepScroll(rerender); }
  if (/^cp(play|shuf|from)$/.test(act)) { const o = cpFind(); if (!o) return; const l = cpSongs(o); return playList(l, act === 'cpfrom' ? +d.i : 0, act === 'cpshuf'); }
  if (!pl) return;
  const list = plSongs(pl);
  if (act === 'plplay') return playList(list, 0);
  if (act === 'plshare') return MX && MX.share(pl);
  if (act === 'plmore') return extMod().then(x => x.plMenu(el, pl, [curSong() && ['pladdcur', '加入正在播放'], MX && list.length && ['plshare', '分享連結']], v => doAct(v, {}, el))).catch(() => {});
  if (act === 'plshuf') return playList(list, 0, true);
  if (act === 'plfrom') return playList(list, +d.i);
  if (act === 'plren') return askName(pl.name, name => { if (!name) return; const l = loadPls(), x = l.find(y => y.id === pl.id); if (!x) { toast(tr('這個清單已經不在了')); return rerender(); } x.name = name.slice(0, 30); savePls(l); rerender(); });   // 取名期間別的分頁或小窗可能改過清單：重讀再改
  if (act === 'pldel') {
    if (!confirm(tr('刪除「{0}」？').replace('{0}', pl.name))) return;
    const l = loadPls(), at = l.findIndex(x => x.id === pl.id), was = l[at] || pl; savePls(l.filter(x => x.id !== pl.id)); plView = null; rerender();
    if (A && A._toastUndo) A._toastUndo(tr('已刪除「{0}」').replace('{0}', pl.name), () => {   // 只把這一個放回原位，期間新增或改過的清單不動
      const p = loadPls(); if (p.some(x => x.id === was.id)) return; if (p.length >= MAX_PL) return toast(tr('播放清單最多 10 個，先刪掉一個再試'), 3500); p.splice(Math.max(0, at), 0, was); savePls(p); plView = was.id; rerender();
    }, 8000);
    return;
  }
  if (act === 'pladd') return pick(tr('加到「{0}」').replace('{0}', pl.name), id => { addToPl(pl.id, [+id]); rerender(); });
  if (act === 'pladdcur') { const s = curSong(); if (s) { addToPl(pl.id, [s.id]); rerender(); } return; }
  const i = +d.i, ids = pl.ids.filter(id => songById(id));
  if (act === 'plrm') { ids.splice(i, 1); }
  else if (act === 'plup' && i > 0) { [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; }
  else if (act === 'pldn' && i < ids.length - 1) { [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; }
  else return;
  pl.ids = ids; savePls(pls); rerender();
}
function closeMenu() { if (menu) { menu.remove(); menu = null; } }
function showMore(btn) {
  if (menu) return closeMenu();
  const f = ui.full, s = curSong(), pls = loadPls();
  menu = document.createElement('div'); menu.className = 'amp-menu';
  const r = btn.getBoundingClientRect();
  menu.style.top = (r.bottom + 6) + 'px'; menu.style.right = Math.max(12, innerWidth - r.right) + 'px';
  /* 上：音量與四顆常用的（音效、接歌、練習、定時）；中：這首歌的事；下：不常動的設定 */
  const VZ = (vizM ? `<button type="button" data-m="viz">${SV('<path d="M3 12h2.5M7 8.5v7M10.5 5v14M14 8v8M17.5 10v4M21 12h-1" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>')}${esc(tr(vizM.enabled() ? '關閉音樂波紋' : '開啟音樂波紋'))}</button>` : '');
  menu.innerHTML = (A._one && A._one() ? '' : `<label class="amp-vol">${SV('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>')}<input type="range" min="0" max="100" step="5" value="${getVol()}" aria-label="${esc(tr('音量'))}"><output>${getVol()}</output></label>`)
    + `<div class="amp-mq"><button type="button" data-m="fx"${fxOn() ? ' aria-pressed="true"' : ''}>${IC_FX}<span>${esc(tr('音效'))}</span></button>` + xs('menu')
    + (MX ? `<button type="button" data-m="sleep"${MX.sleepOn() ? ' aria-pressed="true"' : ''}>${SV('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>')}<span>${esc(MX.sleepLabel())}</span></button>` : '') + '</div><hr>'
    + (s ? `<button type="button" data-m="add" aria-haspopup="menu">${IC.plus}${esc(tr('加入播放清單'))}</button>` : '') + xs('menu2')
    + (s ? `<button type="button" data-m="detail">${IC.lyrics}${esc(tr('歌曲詳情'))}</button><button type="button" data-m="kr">${IC.lyrics}${esc(tr('到練歌房（MV、修正歌詞）'))}</button>` : '')
    + (s ? `<button type="button" data-m="yt">${SV('<rect x="2.5" y="5.5" width="19" height="13" rx="3.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.2 9.2v5.6l4.8-2.8z" fill="currentColor"/>')}${esc(tr('在 YouTube 觀看'))}</button>` : '')
    + `<hr><button type="button" data-m="full">${IC.note}${esc(A.state.plFull ? tr('改成只播試聽片段') : tr('改成播完整歌曲'))}</button>` + VZ
    + (curSong() ? `<button type="button" data-m="stop">${IC.x}${esc(tr('停止播放並清空佇列'))}</button>` : '');
  f.appendChild(menu); fill(menu, { anchor: btn });
  const vi = $('.amp-vol input', menu); if (vi) vi.addEventListener('input', () => { setVol(+vi.value); $('.amp-vol output', menu).textContent = vi.value; });
  const addNew = () => { setPanel('pl'); askName('', name => { const p = newPl(name); if (p) { addToPl(p.id, [s.id]); plView = p.id; renderSide(); } }); };
  menu.addEventListener('click', e => {
    if (e.target.closest('.amp-vol')) { e.stopPropagation(); return; }
    const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); const m = b.dataset.m; closeMenu();
    if (m === 'add') extMod().then(x => x.pop(btn, { title: tr('加入播放清單'), items: pls.map(p => ({ v: p.id, label: p.name })).concat(pls.length < MAX_PL ? [{ v: '+', label: tr('新增清單並加入') }] : []), pick: v => (v === '+' ? addNew() : addToPl(v, [s.id])) })).catch(() => {});
    else if (m === 'full') { const h = handlers(); h.onPlayerFull && h.onPlayerFull(); setTimeout(() => toast(A.state.plFull ? tr('現在播完整歌曲') : tr('現在只播試聽片段')), 50); }
    else if (m === 'detail') closeFull().then(() => { try { A.loadSongBpm && A.loadSongBpm(); A.loadSongMeta && A.loadSongMeta(); A.setState({ songId: s.id }); } catch (er) {} });
    else if (m === 'kr') closeFull().then(() => { try { A.setState({ krSong: s.id }); A.go('karaoke'); } catch (er) {} });
    else if (m === 'viz') viz(v => v.toggle());
    else if (m === 'fx') fxOpen(btn, ui.full);
    else if (m === 'sleep') { if (MX) MX.openSleepMenu(btn); }
    else if (m === 'stop') { const h = handlers(); h.onQueueClear && h.onQueueClear(); setTimeout(() => sync(true), 80); }
    else if (m === 'yt') import(new URL('/js/ytlink.js?v=3431cd2af4', location.origin).href).then(y => y.open(s, abnOf(s))).catch(() => {});   // 3DMV → 2DMV → 原版 MV → VocaDB → YouTube 搜尋（js/ytlink.js）
  });
}

/* ---- 同步畫面 ---- */
function sync(force) {
  if (!ui) return;
  root().classList.toggle('amp-on', true);
  keepState(); syncMini();
  if (!open || !ui.full) return;
  if (MX) MX.paint();
  const f = ui.full, s = curSong(), a = audio(), on = playing();
  f.classList.toggle('playing', on);
  const key = s ? s.id + '|' + abnOf(s) : '';
  if (key !== lastKey || force) {
    const changed = key !== lastKey; lastKey = key;
    const src = s ? jk(s) : '';
    [$('.amp-art', f), $('.amp-mctl img', f)].forEach(im => { if (src) { if (changed || !im.getAttribute('src')) im.src = src; im.style.visibility = ''; } else im.style.visibility = 'hidden'; });   // 迷你列沒有歌時連位置都不留（歌名不要空一格）
    $('.amp-mctl img', f).style.display = src ? '' : 'none';
    const hi = jkHi(s), big = $('.amp-art', f);
    if (hi && hi !== src && big && big._hi !== hi) { big._hi = hi; const pre = new Image(); pre.referrerPolicy = 'no-referrer'; pre.onload = () => { if (big._hi === hi) big.src = hi; }; pre.src = hi; }
    f.querySelectorAll('.amp-meta b').forEach(x => { x.textContent = s ? s.title : tr('沒有播放中的歌曲'); });
    f.querySelectorAll('.amp-meta span').forEach(x => { x.textContent = s ? subOf(s, !x.closest('.amp-mctl')) : tr('從「我的播放清單」或歌曲頁挑歌'); });
    paletteOf(s).then(c => { if (!ui.full || key !== lastKey) return; const st = ui.full.style; ['--a0', '--a1', '--a2', '--a3', '--a4'].forEach((k, i) => st.setProperty(k, c[i] || c[1])); });
    loadBpm().then(m => { if (!ui.full || key !== lastKey) return; const b = s && m[s.id] && m[s.id][0]; ui.full.style.setProperty('--beat', (b ? 60 / b * 2 : 1.2).toFixed(3) + 's'); });
    if (changed) {
      lyr = null; if (panel === 'lyr') renderLyrics();
      const abn = abnOf(s);
      if (s) fetchLyrics(abn).then(r => { if (key !== lastKey) return; lyr = r; if (panel === 'lyr') renderLyrics(); });
      if (panel === 'queue') renderSide();
      prefetchNext();
    }
    syncVer(f, s);
    syncFav(f, s);
    const sh = $('.amp-shuf', f), rp = $('.amp-rep', f);
    sh.classList.toggle('on', !!A.state.plShuffle);
    const r = A.state.plRepeat || 'all';
    rp.classList.toggle('on', r !== 'off'); $('.one', rp).textContent = r === 'one' ? '1' : '';
    sh.setAttribute('aria-pressed', String(!!A.state.plShuffle)); rp.setAttribute('aria-pressed', String(r !== 'off'));
    const sl = tr(A.state.plShuffle ? '隨機播放：開' : '隨機播放：關'), rl = tr('重複播放') + '：' + tr(REP[r]); sh.setAttribute('aria-label', sl); sh.title = sl; rp.setAttribute('aria-label', rl); rp.title = rl;
  }
  const rs = rdState(), rt = $('.amp-rtag', f);
  rt.hidden = !rs;
  if (rs && rt.dataset.k !== rs.key) { rt.dataset.k = rs.key; $('span', rt).textContent = rs.name; rt.title = rs.name; rt.style.setProperty('--c', rs.color || ''); }
  if (!rs) rt.dataset.k = '';
  const rn = rs && f.querySelector('.amp-rnow [data-n]'); if (rn) rn.textContent = tr('已播 {0} 首').replace('{0}', rs.played);
  if (force) renderDj();
  const pp = $('.amp-pp', f); pp.innerHTML = on ? IC.pause : IC.play; pp.setAttribute('aria-label', tr(on ? '暫停' : '播放'));
  $('.amp-pp2', f).innerHTML = on ? IC.pause : IC.play;
  if (a && a.duration && isFinite(a.duration) && !f._dragging()) {
    const p = a.currentTime / a.duration, inp = $('.amp-prog input', f);
    inp.value = Math.round(p * 1000); inp.style.setProperty('--p', (p * 100).toFixed(2) + '%');
    $('.amp-prog .el', f).textContent = fmt(a.currentTime); $('.amp-prog .rm', f).textContent = '-' + fmt(a.duration - a.currentTime);
    const vt = tr('{0}，共 {1}').replace('{0}', fmt(a.currentTime)).replace('{1}', fmt(a.duration)); if (inp._vt !== vt) { inp._vt = vt; inp.setAttribute('aria-valuetext', vt); }
  } else if (!s && !a && !f._dragging()) { const inp = $('.amp-prog input', f); if (inp.value !== '0') { inp.value = 0; inp.style.setProperty('--p', '0%'); $('.amp-prog .el', f).textContent = '0:00'; $('.amp-prog .rm', f).textContent = '-0:00'; } }
}
const root = () => document.documentElement;
function prefetchNext() {   // 下一首的封面與歌詞先抓好（音檔本身由引擎預載）
  const q = A._queue; if (!q || q.length < 2) return;
  const n = q[(A._qIdx + 1) % q.length]; if (!n) return;
  const im = new Image(); im.referrerPolicy = 'no-referrer'; im.src = jk(n);
  const hi = new Image(); hi.referrerPolicy = 'no-referrer'; hi.src = jkHi(n);
  paletteOf(n);
  try { fetchLyrics(A.songAbn(n)); } catch (e) {}
}
function loop() {
  if (!open) return;
  raf = requestAnimationFrame(() => { if (panel === 'lyr') tickLyrics(); loop(); });
}

/* 「播完了」的誤報防護（iPad Safari）：Safari 有時把播放位置直接跳到結尾，或還沒播完就丟 ended。引擎（js/app.js）兩條路都會
   呼叫 _onEnded 換下一首，於是連跳好幾首、最後「播放一直中斷，已暫停」。這裡包住 _onEnded：
   不是手動換歌、而且「實際播到的秒數」（引擎記的 _lastT）離這首該結束的地方還有 4 秒以上、位置又是突然跳走的（ended 或比 _lastT 多 3 秒以上），
   就當誤報：跳回 _lastT 繼續播；同一首第 3 次換一個新的 audio 接；第 6 次才放棄跳下一首。手動換歌（按鈕、鎖定畫面）時位置是連續的，照常換。 */
/* 背景播放（iPhone／iPad）：前景每首新建 audio（實測最穩）；但 Safari 在背景／鎖定畫面不讓「新建的」audio 出聲，
   所以畫面在背景時換歌，改成沿用正在播的那個 audio、只換音檔（播完在 ended 裡接著播，背景也放行）。回到前景後的下一首又改回新建。
   做法：包住引擎的 _playAbnDirect，背景時把目前的 audio 記成 _oneEl（引擎換歌時就不會把它丟掉）；再包住 _newAudio，
   有 _oneEl 時把「new Audio(網址)」換成「沿用 _oneEl、改 src」。 */
function bgReuse() {
  if (!A || A.__bgReuse || typeof A._newAudio !== 'function' || typeof A._playAbnDirect !== 'function') return;
  A.__bgReuse = 1;
  const ios = () => { try { return !!(A._one && A._one()); } catch (e) { return false; } };
  const play = A._playAbnDirect.bind(A), mk = A._newAudio.bind(A);
  A._playAbnDirect = function (...x) {
    const a = A._audio;
    A._oneEl = ios() && document.hidden && a && !a.error ? a : null;
    return play(...x);
  };
  A._newAudio = function (abn) {
    const el = A._oneEl;
    if (!el || !ios()) return mk(abn);
    const Real = window.Audio;
    window.Audio = function (url) { el._switching = true; el.src = url; return el; };   // 只在這一次呼叫裡換掉
    try { return mk(abn); } finally { window.Audio = Real; }
  };
}
function guardEnded() {
  if (!A || A.__endGuard || typeof A._onEnded !== 'function') return;
  A.__endGuard = 1;
  const orig = A._onEnded.bind(A);
  A._onEnded = function () {
    const a = audio();
    try {
      const d = a && a.duration, lt = (a && a._lastT) || 0, ct = (a && a.currentTime) || 0;
      if (a && !a.error && isFinite(d) && d > 0) {
        const end = A._endOf(a);
        const jumped = a.ended || ct - lt > 3;
        if (jumped && end - lt > 4) {
          const n = a._spur2 = (a._spur2 || 0) + 1;
          try { A.teleErr && A.teleErr('audio-spur2 ' + (A._os && A._os() || 'pc') + ' n' + n + ' ' + Math.round(lt) + '/' + Math.round(ct) + '/' + Math.round(d) + (a.ended ? ' ended' : ' jump')); } catch (e) {}
          if (n < 6) {
            if (n === 3 && A._one && A._one() && A._cur && !document.hidden) { A._oneEl = null; A._playSong(A._cur); const b = audio(); if (b) { b._resume = lt; b._spur2 = n; } }
            else { a._fo = false; try { a.currentTime = lt; } catch (e) {} const p = a.play(); if (p && p.catch) p.catch(() => {}); }
            setTimeout(() => sync(true), 120);
            return;
          }
        }
      }
    } catch (e) {}
    return A.__rEnd ? A.__rEnd(orig) : orig();   // 真的播完／手動換歌：SEKAI 電台（js/radio.js）可以先插一段 DJ 串場再換
  };
}
export function mount(app) {
  if (ui) return;
  A = app;
  try { const v = localStorage.getItem(VPK); if (v === 'sekai' || v === 'virtual') { A._pref = v; A.setState({ vocalPref: v }); } } catch (e) {}
  if (!document.getElementById('amp-css')) { const st = document.createElement('style'); st.id = 'amp-css'; st.textContent = CSS; document.head.appendChild(st); }
  ui = { mini: buildMini(), full: null };
  /* 全螢幕播放器開著時，全站的提示浮層會被蓋住：引擎的提示（含復原）改畫在播放器裡 */
  t0 = A._toast.bind(A); tU = A._toastUndo.bind(A);
  A._toast = (m, ms) => { if (open && ui.full) toast(tr(m), ms); else t0(m, ms); };
  A._toastUndo = (m, fn, ms) => { if (open && ui.full) toast(tr(m), ms || 5000, fn); else tU(m, fn, ms); };
  loadLast();
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveLast(); });
  window.addEventListener('pagehide', saveLast);
  guardEnded();
  bgReuse();
  import(new URL('/js/ampmix.js?v=24771ed957', location.origin).href).then(m => { m.init(A, { tr, toast }); return extMod(); }).catch(() => {});   // 起點、結束點、接歌方式、播放事件（js/ampmix.js）與登記新功能的地方（js/ampext.js）
  import(new URL('/js/prefetch.js?v=8dbf6c3ad9', location.origin).href).then(m => m.init(A)).catch(() => {});   // 接下來幾首先抓進快取、沿用預載好的下一首（js/prefetch.js；sekai-pf=0 關掉）
  const pg = () => import(new URL('/js/playguard.js?v=c3e4650dd2', location.origin).href).then(m => m.init(A, { tr })).catch(() => {});   // 卡住看門狗、斷網接續、重複前進防護、鎖定畫面控制（js/playguard.js）；在 offline.js 之後包，才會在最外層
  import(new URL('/js/offline.js?v=e01d3f4114', location.origin).href).then(m => { m.init(A, { tr, toast, loadPls, songById, plSongs }); OM = m; if (open && panel === 'lib') keepScroll(renderSide); pg(); }).catch(pg);   // 播放清單下載到這台裝置、離線時只播下載了的歌（js/offline.js）
  import(new URL('/js/musicx.js?v=d88446f80a', location.origin).href).then(m => { MX = m; m.init(A, { tr, toast, songById, openFull, newPl, addToPl, playList, io: (k, q) => extMod().then(x => x.io(k, q)), openPl: id => { plView = id; cpView = null; if (open) setPanel('lib'); } }); }).catch(() => {});   // 睡眠定時器、播放清單分享連結（js/musicx.js）
  viz(); if (fxOn()) fx().catch(() => {});
  sync(true);
  clearInterval(poll); let slow = 0;   // 沒有歌、沒開電台：5 次才跑 1 次（2 秒），一開始播就恢復 0.4 秒
  poll = setInterval(() => { if (document.hidden || document.documentElement.classList.contains('cs-gaming')) return; if (!open && ui.mini.classList.contains('idle') && !curSong() && !A.state.playerCur && !playing() && !djMsg && !rdState() && ++slow % 5) return; sync(); }, 400);   // 譜面模擬器全螢幕／遊玩中不輪詢
  window.addEventListener('sc-amp-open', e => openFull((e.detail && e.detail.p) || ''));
  window.addEventListener('popstate', onPop, true);
  try { if (history.state && history.state.amp) { const st = Object.assign({}, history.state); delete st.amp; history.replaceState(st, '', location.href); } } catch (e) {}   // 重新整理前留下的播放器那一筆
}
export function setEnabled(on) {
  if (!ui) return;
  if (!on) { if (open) closeFull(); try { if (playing()) A._plCtl('toggle'); } catch (e) {} }
}
let EX = null, exP = null;
export function extMod() {
  return exP || (exP = Promise.all([import(new URL('/js/ampext.js?v=7ddd7fafa4', location.origin).href), import(new URL('/js/ampmix.js?v=24771ed957', location.origin).href)]).then(g => {
    g[0].init({ A, mix: g[1], tr, toast, esc, fmt, IC, SV, songs, songById, playable, curSong, abnOf, loadPls, savePls, newPl, addToPl, playList, loadBpm, radioMod, getVol, lyr: () => lyr, bars: () => MAX_PL, full: () => (open ? ui.full : null), panel: () => (open ? panel : ''), openFull, setPanel, refresh });
    EX = g[0]; if (open && ui.full) { fill(ui.full, {}); } return EX;
  }).catch(e => { exP = null; throw e; }));
}
/* 畫面上的登記位置：樣板裡放 <div data-x="位置">，內容由 js/ampext.js 登記的功能自己畫 */
const xs = p => `<div class="amp-xs" data-x="${p}"></div>`;
function fill(el, ctx) { if (EX && el) { try { EX.fill(el, ctx); } catch (e) {} } }
export { openFull, songs, songById, curSong, loadPls, newPl, addToPl, savePls, radioMod, rdStart };
export const fxMod = () => fx();
export const sleepMod = async () => { for (let i = 0; !MX && i < 40; i++) await new Promise(r => setTimeout(r, 100)); return MX; };
export const refresh = () => { sync(true); if (open) renderSide(); };
