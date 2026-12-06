/* ---------- 震動回饋（觸覺）：語意化 API＋全站接線（js/gx.js 開站後載入；主程式首屏預算已滿，接線都在這支用委派與包裝做） ----------
   以前是 app.js 的 _haptic(ms) 直接給毫秒數，誰想震就震一下，按什麼都是同一種 8ms。這支改成「這一下是什麼意思」：
     tap        一般點按（只給主要按鈕，普通連結與按鈕不震）
     select     換分頁籤、分段選擇、底部導覽列換頁
     toggle(on) 開關、勾選、aria-pressed 按鈕；打開比關掉稍重一點
     tick       滑桿移動一格（格數 ≤ 40 的每格一下；連續滑桿每 10% 一下），節流
     snap       越過門檻：往下拉關閉視窗／全螢幕播放器、排名頁下拉重新整理、打開「更多」選單、左右滑換下一筆
     longpress  長按觸發（歌曲列加入清單、底部欄叫出功能選單）
     success    完成：加入清單／收藏、複製成功、儲存、登入、匯入、測驗答對、抽卡出 ★3
     warning    提醒：還沒綁定、已在清單裡、條件不夠、離線、被瀏覽器擋下
     error      出錯：各種失敗提示（js/errmsg.js 的提示卡、主程式的「…失敗」提示）、測驗答錯
     heavy(n)   重：抽卡出 ★4（n=2：出 PU 或一次兩張以上 ★4）
     alarm      鬧鐘：推角鬧鐘（js/oshi.js）、待機畫面的活動結束提醒（js/standby.js）
   對外：mount(app)（js/gx.js 呼叫一次）；之後 app._hap 與 window.sekaiHaptic 是同一個物件：
     .tap() .select() .toggle(on) .tick() .snap() .longpress() .success() .warning() .error() .heavy(n) .alarm()
     .fire(type, arg)、.level()／.setLevel(0|1|2)、.supported
     app._haptic(ms) 保留給舊呼叫：包成 12／15ms → longpress，其他 → tap；
     _nativeFx 在 click 裡那一下 8ms 不再用（同一批元素改由這裡依語意判斷）。
     練歌房（js/karaoke.js、js/ktvscore.js）還沒接，之後直接呼叫 window.sekaiHaptic.xxx() 即可。

   各平台怎麼做：
     Android：navigator.vibrate(毫秒或樣式陣列)，各類型的樣式見下面 P 表（短而脆；輕＝時間縮短、滑桿不震）。
     iPhone：Safari 沒有 navigator.vibrate。Safari 18 起「系統開關」<input type="checkbox" switch> 被切換時會有系統觸覺，
       所以點一下 app.html 裡藏起來的 <label id="scHap">。限制（依 WebKit 原始碼行為與公開的實機測試整理；這裡的自動測試只能在 Chromium 數點了幾次，沒有實機）：
       · 只有在使用者操作（點擊、按鍵）的當下才會震；頁面自己呼叫的不會。WebKit 會把手勢「轉交」給 1 秒內設定的 setTimeout，
         所以第二、三下用 setTimeout 接在後面（間隔 70–160ms）通常也算在手勢裡；離手勢超過約 1 秒、或在 fetch／Promise 之後才呼叫的，
         開關照樣切換但不會震（無害，只是沒感覺）。所以複製、登入這類非同步結果在 iPhone 上不一定震得到，Android 則可以。
       · 同一個工作階段裡連點兩次開關，觸覺引擎多半會合併成一下（而且開關會切回原狀）；所以多下一律用 setTimeout 拉開，每下至少約 70ms。
       · 強度不能調，每一下都一樣；只能用「幾下、間隔多久」區分：success 兩下、warning 兩下（間隔較長）、error 三下、heavy 兩～三下。
       · iPad 沒有觸覺硬體，不顯示設定，也不點開關。
       · 網站上的勾選框在 iPhone 本來就換成系統開關（app.js 的 _nativeSync），切換時系統自己會震；這裡不再多點一次，免得一次震兩下。
       · 鬧鐘多半是計時器觸發、沒有手勢，iPhone 上不會震（只有聲音與通知）。
       · 輕＝每種都只震一下、滑桿不震。
   一律只在使用者直接操作之後才震：記下最近一次真的點擊／按鍵／觸控的時間，點按類要在 1 秒內、結果類（成功、錯誤）要在一次
   「完成的點按」（不是捲動）之後 6 秒內（例如按下複製、登入之後才回來的結果），否則不震 —— 載入時、捲動中、頁面自己切換狀態、自動播下一首失敗都不會震。
   節流：同一個工作階段裡同時要求的幾下合併成最重要的一下；同類型有最短間隔；正在震比較重的樣式時，輕的不插隊；
   一秒最多 12 下。設定「震動回饋：關／輕／標準」存在 localStorage（sekai-hap），注入設定頁「外觀」區塊最後一列（只在手機上顯示）。 */

let APP = null;
const root = document.documentElement;
const KEY = 'sekai-hap';
const UA = navigator.userAgent || '';
const os = () => root.classList.contains('os-ios') ? 'ios' : root.classList.contains('os-android') ? 'android' : '';
const IPAD = () => !/iPhone|iPod/.test(UA);   // os-ios 也包含 iPad（與觸控 Mac 外觀的 iPadOS）
const canHap = () => { const o = os(); return o === 'android' ? typeof navigator.vibrate === 'function' : o === 'ios' && !IPAD(); };
const tr = s => { try { return APP && APP._introTr ? APP._introTr(s) : s; } catch (e) { return s; } };
const now = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

/* ---------- 樣式表 ----------
   a：Android 標準（毫秒；陣列是 震, 停, 震…）　l：Android 輕（null＝輕的時候不震）
   i：iPhone 標準震幾下　g：iPhone 每下間隔（ms）　p：優先序（正在震重的時候，輕的不插隊）
   gap：同類型最短間隔（ms）　win：離最近一次使用者操作多久內才震（ms；0＝不檢查，鬧鐘用） */
const P = {
  tap:       { a: [7],                   l: [4],                 i: 1, p: 1, gap: 70,  win: 1000 },
  select:    { a: [10],                  l: [6],                 i: 1, p: 1, gap: 70,  win: 1000 },
  toggleOn:  { a: [12],                  l: [7],                 i: 1, p: 1, gap: 70,  win: 1000 },
  toggleOff: { a: [7],                   l: [4],                 i: 1, p: 1, gap: 70,  win: 1000 },
  tick:      { a: [4],                   l: null,                i: 1, p: 0, gap: 45,  win: 1000 },
  snap:      { a: [16],                  l: [9],                 i: 1, p: 2, gap: 150, win: 1000 },
  longpress: { a: [26],                  l: [14],                i: 1, p: 3, gap: 300, win: 1000 },   // 與 success 同級：長按加入清單時先到的 longpress 留著，不被接著的「已加入」蓋掉
  success:   { a: [10, 70, 18],          l: [6, 70, 10],         i: 2, g: 100, p: 3, gap: 350, win: 6000 },
  warning:   { a: [24, 110, 12],         l: [12, 110, 6],        i: 2, g: 160, p: 3, gap: 350, win: 6000 },
  error:     { a: [18, 60, 18, 60, 30],  l: [10, 60, 10, 60, 16], i: 3, g: 85, p: 4, gap: 350, win: 6000 },
  heavy:     { a: [36, 60, 60],          l: [20, 60, 30],        i: 2, g: 70, p: 4, gap: 350, win: 6000 },
  heavy2:    { a: [40, 50, 40, 50, 90],  l: [22, 50, 22, 50, 45], i: 3, g: 70, p: 4, gap: 350, win: 6000 },
  alarm:     { a: [220, 120, 220, 120, 220], l: [220, 120, 220], i: 3, g: 150, p: 5, gap: 1000, win: 0 },
};
const IOS_TICK_GAP = 90;   // iPhone 的觸覺引擎太密會糊成一下：滑桿在 iPhone 上最多約 11 下／秒
const BURST = 12;          // 一秒最多幾下

/* ---------- 設定（0 關、1 輕、2 標準；預設標準） ---------- */
export function level() { try { const v = localStorage.getItem(KEY); return v === '0' ? 0 : v === '1' ? 1 : 2; } catch (e) { return 2; } }
export function setLevel(n) {
  n = n === 0 || n === 1 ? n : 2;
  try { if (n === 2) localStorage.removeItem(KEY); else localStorage.setItem(KEY, String(n)); } catch (e) {}
  syncUI();
}

/* ---------- 使用者手勢：只記真的操作（isTrusted），程式觸發的點擊、page 自己 dispatch 的事件不算 ----------
   gDown：手指剛按下（長按、拖曳門檻要用；捲動也是從按下開始，所以只給點按類用、而且只算 1 秒）
   gAct：真的完成一次操作（放開而沒有變成捲動才有 pointerup；click、按鍵、表單 change）—— 結果類（成功、錯誤）只認這個，
         捲動完 touchend 不算，所以捲一捲之後背景冒出來的提示不會震。navigator.userActivation 不採用：自動化與部分瀏覽器會把它算成啟用。 */
let gDown = -1e9, gAct = -1e9;
const mine = e => !e || !e.isTrusted || (e.target && e.target.closest && e.target.closest('#scHap'));   // iPhone 點開關之後那個 change 是 trusted：不能把自己的震動當成使用者操作
let px = 0, py = 0;
const markDown = e => { if (mine(e)) return; gDown = now(); if (e.type === 'pointerdown') { px = e.clientX; py = e.clientY; } };
const markAct = e => {
  if (mine(e)) return;
  if (e.type === 'pointerup' && Math.hypot(e.clientX - px, e.clientY - py) > 12) return;   // 手指移動過（捲動、拖曳）：放開不算一次操作
  gAct = now();
};
const DOWN = ['pointerdown', 'touchstart'], ACT = ['pointerup', 'click', 'keydown', 'change'];
function inGesture(win) {
  if (!win) return true;
  return now() - (win > 1000 ? gAct : Math.max(gAct, gDown)) <= win;
}

/* ---------- 送出：當下就震（不能延到 setTimeout）----------
   iPhone 的系統開關觸覺只在使用者手勢「當下」同步點開關才會震；以前先排 setTimeout(0) 再合併，iPhone 上就整個不震了。
   現在第一個要求立刻送出；同一下操作裡接著來的要求（40ms 內），只有比剛震的更重要才再送一次（例如收藏：開關 → 成功），
   同級或更輕的就算併進剛剛那一下。 */
let busyUntil = 0, busyP = -1, lastFireT = -1e9, lastFireP = -1;
const lastBy = {}, recent = [];
function want(type) {
  const p = P[type]; if (!p || !canHap() || !level()) return false;
  if (!inGesture(p.win)) return false;
  if (now() - lastFireT < 40 && p.p <= lastFireP) return true;
  flush(type);
  return true;
}
function flush(type) {
  if (!type) return;
  const p = P[type], t = now(), lv = level(), ios = os() === 'ios';
  if (!lv) return;
  if (t < busyUntil && p.p <= busyP) return;                                   // 重的還在震：輕的不插隊
  const gap = type === 'tick' && ios ? IOS_TICK_GAP : p.gap;
  if (t - (lastBy[type] || -1e9) < gap) return;                                // 同類型太密
  while (recent.length && t - recent[0] > 1000) recent.shift();
  if (recent.length >= BURST && p.p < 5) return;                               // 一秒內太多下
  if (ios) {
    const n = lv === 1 ? (type === 'tick' ? 0 : 1) : p.i; if (!n) return;
    for (let k = 0; k < n; k++) { if (k) setTimeout(iosTick, p.g * k); else iosTick(); }
    busyUntil = t + (n - 1) * (p.g || 0) + 30;
  } else {
    const pat = lv === 1 ? p.l : p.a; if (!pat) return;
    try { navigator.vibrate(pat.length === 1 ? pat[0] : pat.slice()); } catch (e) { return; }
    busyUntil = t + pat.reduce((a, b) => a + b, 0);
  }
  busyP = p.p; lastBy[type] = t; recent.push(t); lastFireT = t; lastFireP = p.p;
}
function iosTick() {
  try {
    let l = document.getElementById('scHap');
    if (!l) {   // 不是 app.html 的頁面：自己放一個（樣式同 app.html）
      l = document.createElement('label'); l.id = 'scHap'; l.setAttribute('aria-hidden', 'true');
      l.style.cssText = 'position:fixed;left:-200px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
      l.innerHTML = '<input type="checkbox" switch tabindex="-1">'; document.body.appendChild(l);
    }
    l.click();
  } catch (e) {}
}

export const fire = (type, arg) => {
  if (type === 'toggle') type = arg === false ? 'toggleOff' : 'toggleOn';
  else if (type === 'heavy') type = arg >= 2 ? 'heavy2' : 'heavy';
  return want(type);
};
export const API = {
  tap: () => fire('tap'), select: () => fire('select'), toggle: on => fire('toggle', on !== false), tick: () => fire('tick'),
  snap: () => fire('snap'), longpress: () => fire('longpress'), success: () => fire('success'), warning: () => fire('warning'),
  error: () => fire('error'), heavy: n => fire('heavy', n), alarm: () => fire('alarm'), fire, level, setLevel,
  get supported() { return canHap(); },
};

/* ---------- 點擊委派：依元素的語意決定震哪一種；普通連結與按鈕不震 ---------- */
const SEG = '[role="tab"],[role="radio"],[role="option"],.srv-seg button,.car-seg button,.wp-seg2 button,.subtab,[data-tb]>button,[data-tb]>a';   // [data-tb]：js/tabbar.js 改版後的分頁籤（後台第二排、說明與社群…）
const on = (el, a) => { const v = el.getAttribute(a); return v === 'true' || v === 'page'; };
function onClick(e) {
  if (!e.isTrusted || e.defaultPrevented) return;   // 長按之後放開的那一下被 app.js 吃掉（preventDefault）：不要再震
  const t = e.target; if (!t || !t.closest || t.closest('#scHap,.hap-seg')) return;   // 設定列自己處理（onSetClick）
  if (t.tagName !== 'INPUT') { const lab = t.closest('label'); if (lab && lab.control) return; }   // 點 label：接著會有一次點到 input 的 click，交給那一次
  const ck = t.closest('input[type="checkbox"],input[type="radio"],[role="switch"],[role="checkbox"],[role="menuitemcheckbox"]');
  if (ck) {
    if (ck.disabled || ck.getAttribute('aria-disabled') === 'true') return;
    if (ck.tagName === 'INPUT') {
      if (ck.type === 'radio') return fire('select');
      if (os() === 'ios' && ck.hasAttribute('switch')) return;   // iPhone 系統開關自己會震
      return fire('toggle', ck.checked);
    }
    return fire('toggle', !on(ck, 'aria-checked'));
  }
  const b = t.closest('button,[role="button"],[role="tab"],[role="radio"],[role="option"],a[href]');
  if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
  if (b.closest('.dock-bar')) {
    if (b.dataset.p === 'more') return fire(APP && APP.state && APP.state.sheet ? 'tap' : 'snap');   // 打開「更多」選單
    return on(b, 'aria-current') ? null : fire('select');
  }
  if (b.matches(SEG)) return (on(b, 'aria-selected') || on(b, 'aria-checked') || on(b, 'aria-current')) ? null : fire('select');
  if (b.hasAttribute('aria-pressed')) {
    const was = on(b, 'aria-pressed');
    // 同一排都是 aria-pressed、只有一顆按著：多半是單選的分段（難度、顯示方式）→ 換選項算 select
    if (!was && b.parentElement && [...b.parentElement.children].filter(x => x.getAttribute && x.getAttribute('aria-pressed') === 'true').length === 1) return fire('select');
    return fire('toggle', !was);
  }
  if (b.matches('.set-btn-p')) return fire('tap');
}

/* ---------- 滑桿：格數少的每格一下，連續的每 10% 一下 ---------- */
const rangeB = new WeakMap();
function bucket(t) {
  const mn = t.min === '' ? 0 : +t.min, mx = t.max === '' ? 100 : +t.max, span = mx - mn;
  if (!(span > 0)) return null;
  const st = t.step === 'any' ? 0 : (+t.step || 1), n = st ? span / st : Infinity, v = +t.value;
  return n <= 40 ? { b: Math.round((v - mn) / st), fine: true } : { b: Math.min(10, Math.floor((v - mn) / span * 10 + 1e-9)), fine: false };
}
function onRangeStart(e) { const t = e.target; if (t && t.type === 'range') { const k = bucket(t); if (k) rangeB.set(t, k.b); } }
function onInput(e) {
  const t = e.target; if (!e.isTrusted || !t || t.type !== 'range') return;
  const k = bucket(t); if (!k) return;
  gDown = now();   // 拖著滑桿就是一直在操作（拖超過 1 秒也要繼續 tick）
  const prev = rangeB.get(t); rangeB.set(t, k.b);
  if (prev === undefined ? k.fine : prev !== k.b) fire('tick');
}

/* ---------- 拖曳越過門檻（跟各處實際的關閉／換頁門檻一致）：越過那一刻 snap 一下，退回去再越過再一下 ---------- */
const DRAG = [
  // [容器, 軸, 門檻 px, 不算的子元素, 要捲到頂]
  ['.amp-full', 'y', 110, '.amp-lyr,.amp-list,input,.amp-menu', false],   // js/amp.js：全螢幕播放器往下拉收合
  ['.modal.db-pick', 'x', 70, null, false],                                // app.js：資料庫詳情左右滑換上一筆／下一筆
  ['.modal', 'y', 90, null, true],                                         // app.js：視窗捲到頂再往下拉就關閉
];
let drag = null;
function onTouchStart(e) {
  drag = null;
  if (!e.isTrusted || !e.touches || e.touches.length !== 1 || !e.target || !e.target.closest) return;
  const t = e.touches[0], hits = [];
  for (const [sel, ax, th, ex, top] of DRAG) {
    const el = e.target.closest(sel); if (!el || (ex && e.target.closest(ex))) continue;
    hits.push({ el, ax, th, top, armed: false });
  }
  if (hits.length) drag = { x: t.clientX, y: t.clientY, hits };
}
function onTouchMove(e) {
  if (!drag || !e.touches || !e.touches[0]) return;
  const t = e.touches[0], dx = t.clientX - drag.x, dy = t.clientY - drag.y;
  for (const h of drag.hits) {
    const d = h.ax === 'y' ? dy : Math.abs(dx);
    const dom = h.ax === 'y' ? (h.top ? dy > Math.abs(dx) * 1.5 : true) : Math.abs(dx) > Math.abs(dy) * 1.5;
    const ok = d > h.th && dom && (!h.top || h.el.scrollTop <= 0);
    if (ok && !h.armed) { h.armed = true; gDown = now(); fire('snap'); }
    else if (h.armed && d < h.th * 0.8) h.armed = false;
  }
}

/* ---------- 文件層級的監聽（主頁面與同源的內嵌頁：計算器類分頁都是 iframe） ---------- */
const docs = new WeakSet();
function attach(d) {
  if (!d || docs.has(d)) return; docs.add(d);
  DOWN.forEach(k => d.addEventListener(k, markDown, { capture: true, passive: true }));
  ACT.forEach(k => d.addEventListener(k, markAct, { capture: true, passive: true }));
  d.addEventListener('click', onClick, true);
  d.addEventListener('input', onInput, true);
  d.addEventListener('pointerdown', onRangeStart, { capture: true, passive: true });
  d.addEventListener('focusin', onRangeStart, true);
  d.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
  d.addEventListener('touchmove', onTouchMove, { capture: true, passive: true });
  d.addEventListener('touchend', () => { drag = null; }, { capture: true, passive: true });
}
function attachFrame(f) { try { const d = f.contentDocument; if (d && d.readyState !== 'loading') attach(d); else if (d) d.addEventListener('DOMContentLoaded', () => attach(d), { once: true }); } catch (e) {} }

/* ---------- 主程式的提示（_toast）→ 成功／提醒／錯誤 ---------- */
const T_ERR = /失敗|無法|錯誤|不支援|載不到|中斷|failed|error|できません/i;
const T_OK = /^(開始播放|已(複製|加入|儲存|覆蓋|套用|匯出|匯入|開啟|綁定|重新查過|從 Haruki 匯入|從雲端補上|依問卷)|登入成功|註冊完成|密碼已重設|帳號已核准|備份碼已複製)|^(Copied|Added|Saved)|(コピー|追加|保存)しました/;
const T_WARN = /^(先|請先|還沒|已在清單|沒有可|找不到|符合條件的題庫不夠)|只能是/;
function onToast(msg) {
  if (typeof msg !== 'string' || !msg) return;
  if (/^放開/.test(msg)) return fire('snap');   // 排名頁下拉到可以重新整理的距離（app.js 在 touchmove 裡出這則提示）
  if (/^已切到/.test(msg)) return fire('select');   // 頁首的主題按鈕
  if (T_ERR.test(msg)) return fire('error');
  if (T_WARN.test(msg)) return fire('warning');
  if (T_OK.test(msg)) return fire('success');
}

/* ---------- 設定頁：「外觀」區塊最後一列「震動回饋：關／輕／標準」 ---------- */
const CSS = '.hap-seg{grid-template-columns:repeat(3,1fr);margin-bottom:0}'
  + '.hap-seg button{background:transparent;color:var(--text-2);box-shadow:none}'
  + '.hap-seg button[aria-checked="true"]{background:var(--ink-grad);color:#fff;box-shadow:0 4px 14px -6px color-mix(in oklab,var(--accent) 70%,transparent)}'
  + '.hap-seg button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}';
function css() { if (document.getElementById('hap-css')) return; const s = document.createElement('style'); s.id = 'hap-css'; s.textContent = CSS; document.head.appendChild(s); }
const OPTS = [[0, '關'], [1, '輕'], [2, '標準']];
function rowHTML() {
  const lv = level(), n = tr('震動回饋');
  return '<div class="set-k">' + n + '<small>' + tr('切換分頁、開關、完成或出錯時輕震一下') + '</small></div>'
    + '<div class="srv-seg set-seg hap-seg" role="radiogroup" aria-label="' + n + '">'
    + OPTS.map(([v, t]) => '<button type="button" role="radio" data-hap="' + v + '" aria-checked="' + (v === lv) + '">' + tr(t) + '</button>').join('') + '</div>';
}
function syncUI() {
  const lv = level();
  document.querySelectorAll('.hap-seg [data-hap]').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.hap === lv)));
}
function ensureRow() {
  if (!canHap()) return;
  const sec = document.getElementById('set-look'); if (!sec) return;
  let row = sec.querySelector('.hap-row');
  if (row && row.dataset.l === (root.lang || '')) return;
  css();
  if (!row) { row = document.createElement('div'); row.className = 'set-row hap-row'; sec.appendChild(row); }
  row.dataset.l = root.lang || ''; row.innerHTML = rowHTML();
}
function onSetClick(e) {
  const b = e.target && e.target.closest && e.target.closest('.hap-seg [data-hap]'); if (!b || !e.isTrusted) return;
  const n = +b.dataset.hap; if (n === level()) return;
  setLevel(n); fire('select');   // 用剛選的強度試震一下（選「關」就不震）
}

/* ---------- 掛上主程式 ---------- */
export function mount(app) {
  if (APP) return; APP = app;
  document.addEventListener('click', onSetClick, true);
  attach(document);
  // 舊的毫秒介面：app.js 的長按（12／15ms）、其他模組的呼叫都轉成語意；_nativeFx 在 click 裡的 8ms 交給上面的委派
  app._haptic = function (ms) {
    try {
      const ev = window.event;
      if (ms === 8 && ev && ev.type === 'click') return;
      fire(ms === 12 || ms === 15 ? 'longpress' : ms > 20 ? 'heavy' : ms > 10 ? 'snap' : 'tap');
    } catch (e) {}
  };
  // 提示訊息 → 成功／提醒／錯誤（js/errmsg.js 也包 _toast；誰先包都可以，重複的那下會被合併掉）
  const t0 = app._toast;
  if (typeof t0 === 'function') {
    const w = function (msg) { const r = t0.apply(this, arguments); try { onToast(msg); } catch (e) {} return r; };
    if (t0.__em) w.__em = 1;
    app._toast = w;
  }
  // 猜角色／猜卡測驗：答對 success、答錯（含還有機會的那種）error；超時是計時器呼叫，沒有手勢，不震
  const qa = app.qzAnswer;
  if (typeof qa === 'function') app.qzAnswer = function (id) {
    try {
      const q = this.state.qz;
      if (id != null && q && q.phase === 'play' && !q.fb && !q.loading && !q.loadErr && !(q.wrong || []).includes(id)) {
        const r = q.rounds && q.rounds[q.i]; if (r) fire(id === r.answer ? 'success' : 'error');
      }
    } catch (e) {}
    return qa.apply(this, arguments);
  };
  // 抽卡模擬：出 ★4 重震（PU 或兩張以上更重）、★3 success、其他 tap
  const gs = app.gsDoSpin;
  if (typeof gs === 'function') app.gsDoSpin = function () {
    const r = gs.apply(this, arguments);
    try {
      const P0 = this.gsEnsure && this.gsEnsure(), h = (P0 && P0.hist) || [];
      const rk = x => { try { return this.gsRank(x.r); } catch (e) { return +x.r || 0; } };
      const hi = h.filter(x => rk(x) >= 4);
      if (hi.length) fire('heavy', hi.length >= 2 || hi.some(x => x.pu) ? 2 : 1);
      else fire(h.some(x => rk(x) >= 3) ? 'success' : 'tap');
    } catch (e) {}
    return r;
  };
  // 複製到剪貼簿成功（沒出提示的那幾處也算；有提示的會被合併成一下）
  try {
    const cb = navigator.clipboard;
    if (cb) ['writeText', 'write'].forEach(k => {
      const f = cb[k]; if (typeof f !== 'function' || f.__hap) return;
      const w = function () { const p = f.apply(cb, arguments); try { p.then(() => fire('success'), () => {}); } catch (e) {} return p; };
      w.__hap = 1; try { cb[k] = w; } catch (e) {}
    });
  } catch (e) {}
  // 內嵌頁（計算器類分頁）：每次載入都掛上同一套監聽
  document.addEventListener('load', e => { if (e.target && e.target.tagName === 'IFRAME') attachFrame(e.target); }, true);
  document.querySelectorAll('iframe').forEach(attachFrame);
  // 設定頁的列：模板換頁或重畫時會換掉，看到沒有就補
  let q = 0;
  new MutationObserver(() => { if (q) return; q = requestAnimationFrame(() => { q = 0; ensureRow(); }); }).observe(document.body, { childList: true, subtree: true });
  ensureRow();
  app._hap = API;
  try { window.sekaiHaptic = API; } catch (e) {}
}
