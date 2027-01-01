/* 小幫手設定頁：機器人 API 的資料形狀 ↔ 頁面用的形狀（純函式＋一層轉送，不碰畫面；tests/helper-link.mjs 直接測）。
   機器人那邊的格式見 neko_api.py：規則在 rules.modules、其他設定在 main.values、圖片在 style.base／per。
   頁面只認一種形狀（跟示範模式 js/helper-demo.js 一樣），所有轉換都在這裡。回來的資料已經是頁面形狀（示範、測試）就原樣放行。 */
(function (root) {
  'use strict';
  var LIMS = { term_limited: '期間限定', collaboration_limited: '聯動', colorful_festival_limited: '彩FES', bloom_festival_limited: 'BLOOM FES', unit_event_limited: '團體活動' };
  function cp(x) { return JSON.parse(JSON.stringify(x === undefined ? null : x)); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function same(a, b) { return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function mix(o, d) { for (var k in d || {}) { if (isObj(d[k]) && isObj(o[k])) mix(o[k], d[k]); else o[k] = cp(d[k]); } return o; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ---- 規則：機器人的鍵 → 頁面的鍵。整個車隊共用的加 rules. 前綴，分車的是引擎原本的鍵 ---- */
  function rules(r) {
    var o = { values: {}, defaults: {}, map: {} };
    (r && r.modules || []).forEach(function (m) { (m.items || []).forEach(function (i) {
      if (i.type === 'note') return; var k = (i.scope === 'all' ? 'rules.' : '') + i.k; o.values[k] = cp(i.value); o.defaults[k] = cp(i.def); o.map[k] = i.k;
    }); });
    return o;
  }

  /* ---- 圖片：相框、動圖位置、主色的名字不同 ---- */
  function frameIn(f, d) {
    var a = f.mode === 'asset' ? f.asset : '';
    return { chara: f.cid, mode: f.mode === 'asset' || f.mode === 'deco' ? 'fixed' : f.mode, card: f.card, pick: cp(f.pick || []), after: f.trained !== false, x: Math.round((f.x == null ? 0.5 : f.x) * 100), y: Math.round((f.y == null ? 0.35 : f.y) * 100), zoom: f.zoom || 1,
      sign: { auto: 'image', text: 'text', asset: 'asset', none: 'none' }[f.sig] || 'image', text: f.sig === 'text' ? f.caption || '' : '', name: d && d.caption || f.caption || '', asset: a || '', sign_asset: f.sig_asset || '' };
  }
  function frameOut(q) {
    var sig = { image: 'auto', text: 'text', asset: 'asset', none: 'none' }[q.sign] || 'auto';
    return { mode: q.asset && q.mode === 'fixed' ? 'asset' : q.mode, cid: q.chara, card: q.card, pick: cp(q.pick || []), trained: !!q.after, asset: q.asset || '', x: q.x / 100, y: q.y / 100, zoom: q.zoom || 1, sig: sig, sig_asset: q.sign_asset || '', caption: (sig === 'text' ? q.text : q.name) || '' };
  }
  function styleIn(s, d) {
    var o = {}, k; for (k in s) o[k] = cp(s[k]);
    if ('hot' in s) { o.accent = s.hot; o.dash = s.accent; delete o.hot; }                      // 頁面的主色＝圖上的強調字；虛線框的顏色另外留著
    if (s.frames) { o.frames = { on: s.frames.on !== false }; var it = s.frames.items || [], di = d && d.frames && d.frames.items || []; if (it[0]) o.frames.left = frameIn(it[0], di[0]); if (it[1]) o.frames.right = frameIn(it[1], di[1]); }
    return o;
  }
  function styleOut(s) {
    var o = {}, k; for (k in s) if (k !== 'dash' && s[k] !== undefined) o[k] = cp(s[k]);
    if ('accent' in o) { o.hot = o.accent; delete o.accent; } if ('dash' in s) o.accent = s.dash;
    if (s.frames) { o.frames = { on: s.frames.on !== false }; if (s.frames.left && s.frames.right) o.frames.items = [frameOut(s.frames.left), frameOut(s.frames.right)]; }
    return o;
  }
  function assets(a, me) { var o = {}; (a || []).forEach(function (x) { o[x.id] = mix(cp(x), { slot: x.slot === 'anim' ? 'ask' : x.slot }); }); if (me && me.avatar && me.avatar.id) o[me.avatar.id] = cp(me.avatar); return o; }
  function style(s, me) {
    var o = { base: styleIn(s.base, s['default']), per: {}, assets: assets(s.assets, me) }; if (s.look) o.look = cp(s.look); if (s.kinds) o.kinds = s.kinds.map(function (x) { return x && x.id || x; }); if (s.preview_kinds) o.preview_kinds = cp(s.preview_kinds); for (var k in s.per || {}) o.per[k] = styleIn(s.per[k], s['default']);
    return o;
  }
  function meIn(m) { m = m || {}; return { color: m.color || '', avatar: m.avatar && m.avatar.id || '', remind: cp(m.remind || { lead: 10, how: 'ping' }) }; }
  function cards(L) { return (L || []).map(function (c) { return { id: c.id, chara: c.cid, kind: LIMS[c.kind] || c.kind_name || '', both: !!c.trained, res: c.res }; }); }

  /* 試算表：時間只留時分。接了對方的班表（two）時多帶 src_*；adopted＝已經以對方的班表為準。
     two_ok＝這隻機器人認得「對方的班表」。只有一張表時機器人不會多回任何鍵，所以用同一批更新才有的「時數加權」規則來認（只有頁面形狀的資料自己帶） */
  function hm(x) { var m = /(\d\d:\d\d)/.exec(String(x || '')); return m ? m[1] : ''; }
  function sheet(s, cap) {
    if (!s) return s; var o = cp(s), t = s.status && s.status.two; o.last = hm(s.last);
    if (s.two || 'src_id' in s) { o.two = !!(s.two && s.src_id); o.src_last = hm(s.src_last); if (t && typeof t === 'object') o.adopted = !!t.adopted; }
    if (cap || s.two || 'src_id' in s) o.two_ok = true;
    return o;
  }
  function cap(r) { return (r && r.modules || []).some(function (m) { return (m.items || []).some(function (i) { return i.k === 'hours_slot_weights'; }); }); }
  function perm(p) { return (p || []).map(function (x) { return typeof x === 'string' ? x : '#' + x.channel + ' ' + (x.missing || []).join('、'); }); }

  /* ---- 整份設定 ---- */
  function page(d) {
    var o = { ok: true, role: d.role, uid: d.uid, name: d.name || '', online: d.online, old_in: d.old_in, guild: isObj(d.guild) ? d.guild.name : d.guild, me: d.me }; if (d.platform) o.platform = d.platform; if (d.skin) o.skin = d.skin; if (d.bot) o.bot = d.bot;
    if (d.main) {
      var r = rules(d.rules), v = cp(d.main.values), h = d.home || {}, col = d.style && d.style.colors || {};
      if (v.reminder_lead_min != null) v.reminder_lead_min = String(v.reminder_lead_min);
      for (var k in r.values) v[k] = r.values[k];
      o.main = { values: v, defaults: r.defaults, perm: perm(d.main.perm), channels: d.main.channels || [], roles: d.main.roles || [], admins: d.main.admins || [], car_types: d.main.car_types || [],
        people: (d.members || []).map(function (m) { return { uid: m.uid, name: m.name, color: col[m.uid] || '' }; }), stats: { miss: h.today_miss, booked: h.today_booked, confirm: h.confirm, attend: h.confirm } };
      o.main.map = r.map;
      var back = {}, PS = d.rules && d.rules.presets || []; for (var q in r.map) back[r.map[q]] = q;                     // 三組現成設定由機器人給
      if (PS.length) { o.main.presets = {}; PS.forEach(function (x) { var w = {}; for (var z in x.values) if (back[z]) w[back[z]] = x.values[z]; o.main.presets[x.id] = { name: x.name, say: x.desc, v: w }; }); }
    }
    if (d.texts) o.texts = d.texts.map(function (t) { t = cp(t); t['default'].buttons = (t['default'].buttons || []).filter(function (b) { return !b.off; }); return t; });
    if (d.sample) o.sample = d.sample;
    if (d.style) { o.style = style(d.style, d.me); o.cards = cards(d.style.cards); }
    else if (d.me && d.me.registered) o.style = { assets: assets([], d.me) };
    if (o.style) o.style.me = meIn(d.me);
    if (d.sheet) o.sheet = sheet(d.sheet, cap(d.rules));
    if (Array.isArray(d.mods)) o.mods = cp(d.mods); if (isObj(d.features)) o.features = cp(d.features);   // 功能開關（豬圈負責的伺服器才有）
    return o;
  }

  /* ---- 試排：位子有變、還有缺的時段才列；都沒變就列全部 ---- */
  function dry(r) {
    var ch = {}, gap = {}, rows = [], WEEK = '日一二三四五六';
    (r.changes || []).forEach(function (c) { var k = c.date + c.hour; (ch[k] = ch[k] || []).push(c); });
    (r.gaps || []).forEach(function (g) { gap[g.date + g.hour] = g.n; });
    var L = r.slots || [], hit = L.filter(function (s) { return ch[s.date + s.hour] || gap[s.date + s.hour]; });
    (hit.length ? hit : L).slice(0, 60).forEach(function (s) {
      var k = s.date + s.hour, C = ch[k] || [], seat = {}, d = s.date.split('-'), n = +s.hour.slice(0, 2), wait = [];
      (s.people || []).forEach(function (p) { if (p.state === 'seat' && p.seat) seat[p.seat] = [p.seat, p.name, p.why || '']; else if (p.state === 'wait') wait.push(p.name); });
      C.forEach(function (c) { if (/^P\d$/.test(c.from) && !seat[c.from]) seat[c.from] = [c.from, '', '沒有人報']; });
      for (var p in seat) { var was = C.filter(function (c) { return c.from === p; })[0], now = C.filter(function (c) { return c.to === p; })[0]; if (was || now) seat[p][3] = was ? was.name : ''; }
      rows.push({ date: +d[1] + '/' + +d[2] + '（' + WEEK.charAt(new Date(Date.UTC(+d[0], d[1] - 1, +d[2])).getUTCDay()) + '）', hour: pad(n) + '-' + pad((n + 1) % 24) + (gap[k] ? '　還缺 ' + gap[k] + ' 位' : ''), seats: Object.keys(seat).sort().map(function (p) { return seat[p]; }), wait: wait });
    });
    var miss = (r.gaps || []).reduce(function (a, g) { return a + g.n; }, 0);
    return { ok: true, token: r.token, moved: (r.changes || []).length, notes: [miss ? '排完還缺 ' + miss + ' 位' : '排完每一格都有人'].concat((r.conflicts || []).map(function (c) { return c.text; })), rows: rows };
  }

  /* ---- 紀錄：可復原的動作另外一份，同一件事只留可復原的那筆。時間是機器人那邊的「年-月-日 時:分」 ---- */
  function log(d) {
    var U = d.undo || [], L = (d.log || []).filter(function (x) { return !U.some(function (u) { return x.at === u.at && String(x.what).indexOf(u.what) === 0; }); });
    var by = {}, G = [];                          // 同一次儲存（b 一樣）的併成一筆
    L.forEach(function (x, i) {
      var g = x.b && by[x.b], v = x.old || x['new'];
      if (!g) { g = { id: x.b ? 'b.' + x.b : 'l' + i, at: x.at, who: x.who || '小幫手', what: '', items: [], undo: false }; G.push(g); if (x.b) by[x.b] = g; }
      if (v) g.items.push({ name: x.what, from: x.old || '沒寫', to: x['new'] || '沒寫' }); else g.what += (g.what ? '、' : '') + x.what;
      if (x.can_undo) g.undo = true;
    });
    return { ok: true, items: U.map(function (u) { return { id: u.id, at: u.at, who: u.who || '小幫手', what: u.what, undo: true }; }).concat(G).sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; }) };
  }

  var LOGGED = { set: 1, rule: 1, text: 1, text_reset: 1, style: 1, style_base: 1, style_reset: 1, look_apply: 1, style_preset: 1, rules_load: 1, rules_reset: 1, sim_apply: 1 };
  /* raw＝{get(part, q), post(body)} → 頁面用的 {get, post}，送出與收到都已經轉好 */
  root.HelperLink = function (raw) {
    var B = null, drafts = {};                    // B＝最近一次整份設定（頁面形狀）；null＝對方本來就是頁面形狀
    function get(part, q) {
      if (part !== 'all') return raw.get(part, q).then(function (d) { if (B && part === 'sheet' && d && d.sheet) d.sheet = sheet(d.sheet, B.sheet && B.sheet.two_ok); return d; });   // 試算表頁動作失敗後會單獨重讀這一塊
      return raw.get('all').then(function (d) { if (!d || !(d.rules || (d.me && !d.style))) { B = null; return d; } B = page(d); return cp(B); });
    }
    function st(r) { if (r && r.style && r.style.base) { var me = B.style && B.style.me; r.style = style(r.style, null); if (me) r.style.me = me; } return r; }
    function many(values, send) {
      var R = {}, X = [], rej = {}, map = B.main.map;
      Object.keys(values).forEach(function (k) { if (own(map, k)) R[map[k]] = values[k]; else X.push(k); });
      function bad(k) { return function (e) { if (/^link_|^need_/.test(e.code || '') || !e.status || e.status >= 500) throw e; rej[k] = e.msg || e.code || '沒有存好'; }; }
      function back(k) { for (var p in map) if (map[p] === k) return p; return k; }
      function each(ks, f) { return ks.reduce(function (p, k) { return p.then(function () { return f(k)['catch'](bad(R && own(R, k) ? back(k) : k)); }); }, Promise.resolve()); }
      var got = {};   // 機器人存下來的樣子（時段加權會丟掉 ×1 的段、重新排序），畫面以這個為準
      function rule(vs) { return send({ action: 'rule', values: vs }).then(function (r) { var now = r && r.rules ? rules(r.rules).values : {}; for (var k in vs) { var pk = back(k); if (own(now, pk) && !same(now[pk], values[pk])) got[pk] = now[pk]; } return r; }); }
      var ks = Object.keys(R), p = !ks.length ? Promise.resolve() : rule(R)['catch'](function (e) {   // 有一項不合格整批都不寫：改成一項一項，才知道是哪項
        if (e.status !== 400 || ks.length < 2) { if (ks.length === 1) return bad(back(ks[0]))(e); throw e; } return each(ks, function (k) { var o = {}; o[k] = R[k]; return rule(o); }); });
      return p.then(function () { return each(X, function (k) { return send({ action: 'set', key: k, value: values[k] == null ? '' : values[k] }); }); }).then(function () {
        for (var k in values) if (!own(rej, k)) B.main.values[k] = cp(own(got, k) ? got[k] : values[k]); for (var g in got) if (own(rej, g)) delete got[g]; return { ok: true, rejected: rej, fixed: got };
      });
    }
    function draftOf(values) { var o = {}, map = B.main.map; for (var k in values) if (own(map, k) && !same(values[k], B.main.values[k])) o[map[k]] = values[k]; return o; }
    var A = {
      set: function (b, send) { var v = {}; v[b.key] = b.value; return many(v, send).then(function (r) { if (own(r.rejected, b.key)) throw { status: 400, code: '', msg: r.rejected[b.key], body: {} }; return { ok: true, key: b.key, value: b.value }; }); },
      set_many: function (b, send) { return many(b.values, send); },
      dry: function (b, send) { var d = draftOf(b.values); return send({ action: 'sim', draft: d }).then(function (r) { drafts[r.token] = { d: d, v: cp(b.values) }; return dry(r); }); },
      dry_apply: function (b, send) { var x = drafts[b.token] || { d: {}, v: {} }; return send({ action: 'sim_apply', token: b.token, draft: x.d }).then(function (r) { var v = {}; for (var k in x.v) if (own(B.main.map, k)) { v[k] = x.v[k]; B.main.values[k] = cp(x.v[k]); } return { ok: true, values: v, undo: r.undo }; }); },
      log: function () { return raw.get('log').then(log); },
      style: function (b, send) { return send(b.kind ? { action: 'style', kind: b.kind, data: styleOut(b.data), replace: !!b.replace } : { action: 'style_base', data: styleOut(b.data) }).then(st); },
      look_apply: function (b, send) { return send({ action: 'look_apply', data: styleOut(b.data) }).then(st); },
      style_reset: function (b, send) { return send(b).then(st); },
      asset_del: function (b, send) { return send(b).then(st); },
      chunk: function (b, send) { b = mix({}, b); if (b.slot === 'ask' || b.slot === 'done') b.slot = 'anim'; return send(b).then(st); },
      preview: function (b, send) { var s = mix(cp(b.draft.base), b.draft.per && b.draft.per[b.kind]); return send({ action: 'preview', kind: b.kind === 'room' && s.anim && s.anim.on && B.skin !== 'pig' ? 'anim_ask' : b.kind, draft: styleOut(s) }); },
      sheet: function (b, send) { return send(b).then(function (r) { if (r.sheet) r.sheet = sheet(r.sheet, B.sheet && B.sheet.two_ok); if (!r.msg && b['do'] !== 'config') r.msg = r.result && r.result.msg || '好了'; return r; }); }
    };
    /* 同一次儲存會拆成好幾個動作：帶同一個編號，機器人的紀錄才併得成一筆、一起復原 */
    return { get: get, post: function (b) {
      var bt = b.batch || Math.random().toString(36).slice(2, 12) + '0000'; b = mix({}, b); delete b.batch; if (!B) return raw.post(b);
      function send(o) { o = mix({}, o); if (LOGGED[o.action]) o.batch = bt; return raw.post(o); }
      return own(A, b.action) ? A[b.action](b, send) : send(b);
    } };
  };
  root.HelperLink.page = page; root.HelperLink.styleIn = styleIn; root.HelperLink.styleOut = styleOut; root.HelperLink.dry = dry; root.HelperLink.log = log; root.HelperLink.sheet = sheet;
})(typeof window !== 'undefined' ? window : globalThis);
