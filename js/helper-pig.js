/* 小幫手設定頁的豬圈版：API 回 skin="pig" 的 Discord 伺服器才會用到。小豬、整組配色、轉字的作法都借 js/helper-qq.js；功能跟原本的一樣齊，文字維持繁體與 Discord 用語。
   另外放「由誰負責」的選擇（box），API 有給 bot 欄位的伺服器都看得到。相容舊 iPad Safari。 */
(function (root) {
  'use strict';
  var Q = root.HelperQQ, on = false, keep = function () { return []; }, k;
  /* 小豬的繁體名字，順序跟 HelperQQ.PIGS 一樣 */
  var TW = '小豬|雪豬|魔法少豬|鮭魚豬壽司|西瓜豬|豬咪|檸檬豬|天堂豬|黑豬麻湯圓|豬麗葉|黑白豬|玩偶豬|珍豬|上流豬|烤乳豬|大色豬|豬皮奶|提拉米豬|豬豬球|豬龜|豬遞|水晶豬|存錢筒|肉鬆|豬古力|豬寶|豬理人|豬堡包|抽象豬|豬圓章|掌上明豬|豬芙蕾|大懶豬|豬廚|豬包|豬隊友|複讀豬|早八豬|豬式員|豬自清|出豬車|出豬屋|豬學習|服務豬繁忙|豬宅|卡豬|外星豬|豬筍|小黑豬|智慧計算豬|豬穆朗瑪峰|豬布林|老豬曆|韭菜豬|機械豬|豬骰|肌肉豬|智慧小豬之神|豬角|靈魂豬|野豬|世界的豬宰'.split('|');
  /* 頁面上原本的說法 → 豬圈的說法；人名、頻道名、大家自己填的字不動 */
  var WORD = [['預設兩位', '照平常開車的人數選'], ['小幫手', '豬圈'], ['徵貓中', '徵豬中'], ['喵嗚', '噗'], ['喵', '噗']];
  function tr(s) {
    s = String(s); if (!on || !/小幫手|喵|徵貓中|預設兩位/.test(s)) return s;
    var hold = [], L = keep().filter(function (n) { return n.length > 1 ? s.indexOf(n) >= 0 : s === n; }).sort(function (a, b) { return b.length - a.length; });
    L.forEach(function (n) { if (s.indexOf(n) < 0) return; s = s.split(n).join(String.fromCharCode(0xe000 + hold.length)); hold.push(n); });
    WORD.forEach(function (w) { s = s.split(w[0]).join(w[1]); });
    hold.forEach(function (n, i) { s = s.split(String.fromCharCode(0xe000 + i)).join(n); });
    return s;
  }
  var bound = false;
  function use(v, names) { on = v; if (names) keep = names; if (v && !bound) { bound = true; Q.watch(tr); } }
  /* 空白版：素底、沒有角色和相框，放小豬（跟機器人還沒問過時畫的一樣） */
  function plain(s) { s.deco = 'custom'; s.deco_set = ['pig']; s.pig_amt = 3; s.deco_items = []; s.chara = []; s.bg = { type: 'color', colors: [root.HelperPigPic.PLAIN], angle: 180, asset: '', blur: 0, dim: 0 }; s.accent = '#8453b0'; if (s.frames) s.frames.on = false; return s; }
  /* 機器人給的外觀：還沒問過就是空白版；以前存成貓臉的裝飾，這裡一律是小豬 */
  var WAS = { ask_text: ['要換成這間嗎', '換房嗎'], open_text: ['要開這間嗎', '開這間嗎'] };   // 沒改過的字：機器人預設值是原本的，豬圈畫的是後面那個
  function dress(st) {
    function one(s) { if (!s) return; if (s.empty_text === '徵貓中') s.empty_text = '徵豬中'; for (var k in WAS) if (s.anim && s.anim[k] === WAS[k][0]) s.anim[k] = WAS[k][1];
      if (s.deco_set) s.deco_set = s.deco_set.map(function (d) { return d === 'cat' ? 'pig' : d; }).filter(function (d, i, a) { return a.indexOf(d) === i; }); }
    if (!st.base.pigs) st.base.pigs = [];   // 沒挑過小豬時機器人不給這一欄；補上才有「挑小豬」
    if (st.look && st.look.done === false) plain(st.base); one(st.base); for (var i in st.per || {}) one(st.per[i]);
  }
  /* 機器人能預覽哪些圖：能單獨調的 kinds（跟原本的同一批裡挑）、只能看的 more */
  var EXTRA = [['thanks', '下班感謝'], ['hours', '時數排行'], ['rank', '活動排名'], ['myrank', '我的排名'], ['detail', '排名詳細'], ['border', '榜線'], ['trend', '走勢'], ['help', '說明']];
  function more(st) { var P = st.preview_kinds || [], K = st.kinds || []; return EXTRA.filter(function (x) { return P.indexOf(x[0]) >= 0 && K.indexOf(x[0]) < 0; }); }

  /* ---- 由誰負責。c：{h, bot, api, ask, toast, busy(元素, Promise), dirty(), done(回應)} ---- */
  function nameOf(bot, id) { var o = (bot.options || []).filter(function (x) { return x.id === id; })[0]; return o ? o.name : ''; }
  /* 講到「哪一隻」時的名字不轉字：換誰負責的說明、機器人回的原因、紀錄 */
  function held(bot) { var a = []; (bot.options || []).forEach(function (x) { if (x.name) a.push('「' + x.name + '」', x.name + '不在這個伺服器', '由' + x.name + '負責'); }); return a; }
  /* 一句話說現在的情況；設定的那隻不能回話時也說清楚 */
  function state(bot) {
    var o = nameOf(bot, bot.owner), w = bot.want !== bot.owner && nameOf(bot, bot.want), x = w && bot.options.filter(function (q) { return q.id === bot.want; })[0];
    if (!o) return '現在沒有機器人在回話'; return '現在由「' + o + '」回話' + (x ? '。設定的「' + w + '」' + (!x.in_guild ? '不在這個伺服器' : !x.online ? '沒有連線' : '還沒準備好') + '，先由牠代班' : '');
  }
  function box(c) {
    var h = c.h, bot = c.bot, L = bot.options || [], pick = nameOf(bot, bot.want) ? bot.want : bot.owner, out = L.filter(function (x) { return !x.in_guild; });
    function go(x, e) {
      if (x.id === pick) return; if (c.dirty()) { c.toast('先儲存或還原手上的改動，再來換'); return; } var b = e.currentTarget;
      c.ask('改由「' + x.name + '」負責嗎', '班表和成員都一樣，只換誰回話。報過的班、倍率、頻道和身分組都會留著，隨時可以換回來。' + (x.online ? '' : '牠現在沒有連線，連上之前會先由別隻回話。'), '換過去', function () { c.busy(b, c.api({ action: 'owner', value: x.id }).then(function (r) { return c.done(r, x.name); })); });
    }
    return h('div', { id: 'owner' }, [h('div', { cls: 'h5' }, h('h2', { text: '由誰負責' })), h('div', { cls: 'own', role: 'group', 'aria-label': '由誰負責' }, L.map(function (x) {
      return h('button', { type: 'button', cls: x.in_guild ? '' : 'no', disabled: !x.in_guild, 'aria-pressed': x.id === pick ? 'true' : 'false', 'data-fk': 'own' + x.id, on: { click: function (e) { go(x, e); } } }, [h('b', { text: x.name, 'data-raw': '1' }), h('small', { text: !x.in_guild ? '還沒進來' : x.id === bot.owner ? '負責中' : x.online ? '在線上' : '沒有連線' })]);
    })), h('p', { cls: 'tail', 'data-raw': '1', text: state(bot) + '。班表和成員都一樣，只換誰回話' }),
    out.length ? h('p', { cls: 'tail', 'data-raw': '1', text: '還沒進來的（' + out.map(function (x) { return x.name; }).join('、') + '）不能選。請有「管理伺服器」權限的人，用牠的邀請連結把牠加進這個伺服器，再回來這裡選' }) : null]);
  }

  var P = { held: held, dress: dress, plain: plain, on: use, tr: tr, more: more, box: box, state: state, HOW: '回到 Discord，打「/豬圈 設定」，按新的「設定頁」按鈕就好', PIGS: Q.PIGS.map(function (p, i) { return [p[0], TW[i]]; }) };
  for (k in Q) if (!(k in P) && /^(KINDS|THEMES|theme|themeOf|cells|hue|hls|sign|pig)$/.test(k)) P[k] = Q[k];
  root.HelperPig = P;
})(typeof window !== 'undefined' ? window : globalThis);
