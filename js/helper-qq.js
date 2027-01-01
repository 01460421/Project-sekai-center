/* 小幫手設定頁給 QQ 群用的部分：哪些設定不出現、文字換成簡體與 QQ 的說法。只有 QQ 的連結才會用到，Discord 的畫面不經過這裡。
   文字在畫面放上去的同時轉換（MutationObserver），人名、群名、使用者填的字不轉。單字對照用 data/t2s-chars.js。
   前半是純函式（tests/helper-look.mjs 直接測）。相容舊 iPad Safari。 */
(function (root) {
  'use strict';
  /* 這些只有 Discord 用得到（頻道、身分組、標記、會動的房號圖…），機器人就算給了也不顯示 */
  var HIDE = { reminder_mention: 1, late_after: 1, handover: 1, short_enabled: 1, short_lead: 1, room_who: 1, room_expire: 1, room_anim: 1, enabled: 1, scheduler_role_on: 1, 'rules.rate_tip': 1, 'rules.rate_tip_days': 1, query_only_mode: 1 };
  var TYPES = { ch: 1, chs: 1, role: 1, roles: 1 }, KINDS = ['schedule', 'mine', 'callout', 'shortage', 'room', 'signup'];
  /* 一整份設定 → 拿掉 QQ 用不到的鍵。沒有鍵，頁面就不會畫那一欄 */
  function cut(d, mods) {
    var v = d.main && d.main.values, k; d.attend = false; if (!v) return d;
    mods.forEach(function (m) { m.f.forEach(function (x) { if (TYPES[x.t]) delete v[x.k]; }); });
    for (k in HIDE) delete v[k];
    return d;
  }
  /* 小豬圖（img/pig，MIT，授權檔在同資料夾）：代號 名字，順序與機器人的 neko_qq_draw.PIGS 相同；前 31 種是沒挑過時會輪的 */
  var PIGS = 'pig 猪|snow-pig 雪猪|magic-pig 魔法少猪|salmon-sushi-pig 三文猪寿司|watermelon-pig 西瓜猪|pig-cat 猪咪|lemon-pig 柠檬猪|heaven-pig 天堂猪|tangyuan_pig 黑猪麻汤圆|juliet-pig 猪丽叶|black-white-pig 黑白猪|doll-pig 玩偶猪|pearl-pig 珍猪|upper-class-pig 上流猪|suckling-pig 烤乳猪|rainbow-pig 大色猪|pig-skin-milk 猪皮奶|tiramisu-pig 提拉米猪|pig-ball 猪猪球|pig-turtle 猪龟|delivery-pig 猪递|crystal-pig 水晶猪|piggy-bank 储蓄罐|pork-floss 肉松|chocolate-pig 猪古力|jewelry-pig 猪宝|curator-pig 猪理人|burger-pig 猪堡包|abstract-pig 抽象猪|pig-stamp 猪圆章|apple-of-eye-pig 掌上明猪|pig-souffle 猪芙蕾|big-lazy-pig 大懒猪|chef-pig 猪厨|pig-bun 猪包|teammate-pig 猪队友|repeater-pig 复读猪|early-class-pig 早八猪|coder-pig 猪序员|clean-pig 猪自清|taxi-pig 出猪车|prison-break-pig 出猪屋|study-pig 猪学习|pigsleep 服务猪繁忙|homebody-pig 猪宅|stuck-pig 卡猪|alien-pig 外星猪|bamboo-pig 猪笋|black-pig 小黑猪|computer-pig 智能计算猪|everest-pig 猪穆朗玛峰|goblin-pig 猪布林|lao_zhu_li 老猪历|leek-pig 韭菜猪|mechanical-pig 机械猪|pig-die 猪骰|muscle-pig 肌肉猪|pig_god 智慧小猪之神|protagonist-pig 猪角|soul-pig 灵魂猪|wild-boar 野猪|world-ruler-pig 世界的猪宰'.split('|').map(function (x) { return x.split(' '); });
  /* 整組配色：代號、名字、背景 3 色、主卡 3 色、四個色相、關鍵字。跟機器人的 neko_qq_draw.THEMES 同一份 */
  var THEMES = [['candy', '糖果', '#fbe6dc #f9efd9 #dfeaf4', '#a8d0ff #cdbcff #ffb8d4', [214, 338, 42, 155], /糖果|繽紛|缤纷|活潑|活泼|彩色/], ['sea', '海邊', '#fde9d2 #dff3f8 #cfe6fb', '#9fe0f0 #a9ccff #ffd2b8', [200, 175, 35, 215], /海|夏|清爽|藍|蓝|天空|水/], ['berry', '草莓牛奶', '#ffe6ec #fff3ee #ffe9f3', '#ffc2d1 #ffd3dc #ffe3c9', [345, 330, 20, 5], /草莓|牛奶|粉|少女|甜|桃/], ['dusk', '晚霞', '#ffe0cf #f6dcf0 #dcd8fb', '#ffc59a #ffabb9 #c9b2ff', [265, 340, 25, 300], /晚霞|夕|黃昏|黄昏|橘|橙|秋/],
    ['mint', '薄荷', '#e6f7ee #f7fbef #dff3f0', '#a9ead0 #c9f0b8 #a8e2ec', [160, 95, 45, 190], /薄荷|綠|绿|森林|春|抹茶/], ['grape', '葡萄', '#ece4fb #f8effb #dfe2fc', '#c9b4ff #e6b8fa #b5c4ff', [268, 300, 235, 330], /葡萄|紫|夢|梦|星空|夜|芋/], ['lemon', '檸檬', '#fff6d6 #fffbee #ffecd6', '#ffe48a #ffd4a3 #d9ee9e', [48, 28, 85, 15], /檸檬|柠檬|黃|黄|陽光|阳光|焦糖|奶油|蜂蜜|暖/]];
  function hex3(a) { return Array.isArray(a) && a.length === 3 && a.every(function (c) { return /^#[0-9a-f]{6}$/i.test(c); }); }
  function theme(v) {
    var t = THEMES.filter(function (x) { return x[0] === v; })[0]; if (t) return { bg: t[2].split(' '), hero: t[3].split(' '), hues: t[4].slice() };
    return v && typeof v === 'object' && hex3(v.bg) && hex3(v.hero) && Array.isArray(v.hues) && v.hues.length === 4 && v.hues.every(function (h) { return typeof h === 'number' && isFinite(h) && h >= 0 && h <= 360; }) ? { bg: v.bg.slice(), hero: v.hero.slice(), hues: v.hues.slice() } : null;
  }
  function hue(c) { var x = parseInt(c.slice(1), 16), r = x >> 16 & 255, g = x >> 8 & 255, b = x & 255, m = Math.max(r, g, b), d = m - Math.min(r, g, b) || 1; return ((m === r ? (g - b) / d : m === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360; }
  function hls(h, l, s) { var c = (1 - Math.abs(2 * l - 1)) * s, k = function (n) { var q = ((n + h / 30) % 12 + 12) % 12, v = l - c / 2 * Math.max(-1, Math.min(q - 3, 9 - q, 1)); v = Math.round(v * 255).toString(16); return v.length < 2 ? '0' + v : v; }; return '#' + k(0) + k(8) + k(4); }
  /* 照推角代表色（一或兩個）推出一組：主卡從第一位過渡到第二位，剩下的色相補在最大的空檔 */
  function themeOf(cs) {
    var a = hue(cs[0]), b = cs[1] ? hue(cs[1]) : a + 40, use, mid; if (Math.abs(((b - a + 180) % 360 + 360) % 360 - 180) < 26) b = a + 40; use = [a % 360, b % 360];
    while (use.length < 4) { var q = use.slice().sort(function (x, y) { return x - y; }), top = 0, at = 0; q.forEach(function (v, i) { var g = (q[(i + 1) % q.length] - v + 360) % 360 || 360; if (g > top) { top = g; at = v; } }); use.push((at + top / 2) % 360); }
    mid = a + (((b - a + 180) % 360 + 360) % 360 - 180) / 2;
    return { bg: [hls(a, 0.93, 0.6), '#fdf6ea', hls(b, 0.92, 0.6)], hero: [hls(a, 0.83, 0.9), hls(mid, 0.87, 0.8), hls(b, 0.84, 0.9)], hues: use.map(function (h) { return Math.round(h) % 360; }) };
  }
  /* 一組 → 班表預覽用的顏色：綠色系飽和度低一點，免得像螢光色 */
  function lv(h, l) { h = (h % 360 + 360) % 360; return hls(h, l, h > 72 && h < 180 ? 0.52 : 0.74); }
  function lum(c) { var x = parseInt(c.slice(1), 16), f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(x >> 16 & 255) + 0.7152 * f(x >> 8 & 255) + 0.0722 * f(x & 255); }
  function dark(h) { var l = 0.4, c; do { c = hls(h, l, 0.55); l -= 0.02; } while (1.05 / (lum(c) + 0.05) < 5 && l > 0.1); return c; }   // 白底上看得清楚為止
  function cells(t) { return { runner: [lv(t.hues[0], 0.82), lv(t.hues[0] + 22, 0.86)], pal: [1, 2, 3].map(function (i) { return lv(t.hues[i], 0.88); }).concat([0, 1, 2].map(function (i) { return lv(t.hues[i] + 26, 0.86); })), accent: dark(t.hues[0]) }; }
  var CAT = [['圖上的字', /^w\./], ['按鈕', /^b\./], ['報班', /^(ok|no|gap_soon|hint)([_.]|$)/], ['取消', /^cancel/], ['查班表', /^(board|mine|gap)([_.]|$)/], ['登記和開班', /^(reg|run)([_.]|$)/], ['房號', /^room/], ['喊班', /^call/], ['版本和設定', /^(ver|to|setup|title)([_.]|$)/], ['其他', /./]];
  function catOf(key) { for (var i = 0; i < CAT.length; i++) if (CAT[i][1].test(key)) return CAT[i][0]; }

  /* 先換說法再換字；左邊是頁面上的正體寫法 */
  var WORD = [['人數、身分組、停報名單', '人數和停報名單'], ['檢視者', '查看者'], ['共用給', '共享給'], ['按「共用」', '按「共享」'], ['圖片、頻道和身分組不包含在匯入裡', '圖片不包含在匯入裡'], ['伺服器設定', '群設定'], ['伺服器名稱', '群名'], ['伺服器', '群'], ['打 r20-24', '打 /r 20-24'], ['打 h22-02', '打 /h 22-02'], ['徵貓中', '徵豬中'], ['訊息', '消息'], ['私訊', '私聊'], ['連結', '鏈接'], ['試算表', '表格'], ['設定', '設置'], ['預設', '默認'], ['儲存', '保存'], ['檔案', '文件'], ['貼圖', '貼紙'], ['網路', '網絡'], ['載入', '加載'], ['匯出', '導出'], ['匯入', '導入'], ['螢幕', '屏幕'], ['資料', '數據'], ['佈置', '布置'], ['動圖', '動圖'], ['喵', '噗']];
  var map = null, keep = function () { return []; };
  function table(src) { var a = /T\s*=\s*"([^"]+)"/.exec(src), b = /S\s*=\s*"([^"]+)"/.exec(src); if (!a || !b) return false; var x = chars(a[1]), y = chars(b[1]), i; if (x.length !== y.length) return false; map = {}; for (i = 0; i < x.length; i++) map[x[i]] = y[i]; for (i = 0; i < y.length; i++) if (x[i] !== y[i]) delete map[y[i]]; map['徵'] = '征';   // 轉過的字不能再被轉一次（麼→么→幺）
    map['佈'] = '布'; return true; }
  function chars(s) { return s.match(/[\ud800-\udbff][\udc00-\udfff]|[\s\S]/g) || []; }
  function tr(s) {
    s = String(s); if (!map || !/[㐀-鿿]/.test(s)) return s;
    var hold = [], L = keep().filter(function (n) { return n && (n.length > 1 ? s.indexOf(n) >= 0 : s === n); }).sort(function (a, b) { return b.length - a.length; });
    L.forEach(function (n) { if (s.indexOf(n) < 0) return; s = s.split(n).join(String.fromCharCode(0xe000 + hold.length)); hold.push(n); });
    WORD.forEach(function (w) { if (s.indexOf(w[0]) >= 0) s = s.split(w[0]).join(w[1]); });
    s = chars(s).map(function (c) { return Object.prototype.hasOwnProperty.call(map, c) ? map[c] : c; }).join('');
    hold.forEach(function (n, i) { s = s.split(String.fromCharCode(0xe000 + i)).join(n); });
    return s;
  }
  var ATT = ['aria-label', 'placeholder', 'title', 'alt'];
  function raw(e) { for (; e && e.nodeType === 1; e = e.parentNode) if (e.getAttribute('data-raw') || e.tagName === 'SCRIPT' || e.tagName === 'STYLE' || e.tagName === 'TEXTAREA') return true; return false; }
  function text(n, tr) { var t = tr(n.nodeValue); if (t !== n.nodeValue) n.nodeValue = t; }
  function attrs(e, tr) { ATT.forEach(function (a) { var v = e.getAttribute(a), t; if (v) { t = tr(v); if (t !== v) e.setAttribute(a, t); } }); }
  function walk(n, tr) {
    if (n.nodeType === 3) { text(n, tr); return; } if (n.nodeType !== 1 || /^(SCRIPT|STYLE|svg)$/.test(n.tagName)) return;
    attrs(n, tr); if (n.getAttribute('data-raw') || n.tagName === 'TEXTAREA') return; for (var c = n.firstChild; c; c = c.nextSibling) walk(c, tr);
  }
  /* 之後放上去的字也照 tr 轉（豬圈版 js/helper-pig.js 也用這支） */
  function watch(tr) {
    if (!root.MutationObserver) return; walk(document.body, tr);
    new MutationObserver(function (L) { L.forEach(function (m) {
      if (m.type === 'attributes') { attrs(m.target, tr); return; } if (raw(m.type === 'characterData' ? m.target.parentNode : m.target)) return;
      if (m.type === 'characterData') text(m.target, tr); else Array.prototype.forEach.call(m.addedNodes, function (n) { walk(n, tr); });
    }); }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATT });
  }
  /* names() 回不能動的名字；回傳 Promise，對照表抓不到也照樣繼續（只是停在正體字） */
  function start(names) {
    keep = names;
    return new Promise(function (ok) {
      var t = setTimeout(ok, 5000);
      fetch('./data/t2s-chars.js').then(function (r) { return r.ok ? r.text() : ''; }).then(function (s) {
        if (table(s) && root.MutationObserver) { document.documentElement.lang = 'zh-Hans'; watch(tr); }
      })['catch'](function () {}).then(function () { clearTimeout(t); ok(); });
    });
  }
  root.HelperQQ = { cut: cut, catOf: catOf, CATS: CAT.map(function (c) { return c[0]; }), tr: tr, table: table, start: start, watch: watch, KINDS: KINDS, PIGS: PIGS, THEMES: THEMES, theme: theme, themeOf: themeOf, cells: cells, hue: hue, hls: hls, sign: function (id) { return './img/sign-qq/' + id + '.webp'; }, pig: function (id) { return './img/pig/' + id + '.webp'; }, names: function (f) { keep = f; },
    HOW: '回到群里打 /布置，按新的链接就好' };
})(typeof window !== 'undefined' ? window : globalThis);
