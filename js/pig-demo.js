/* 「我的小豬」頁的示範資料（pig.html?demo=1）：全部是編的，不連網。回應的形狀跟機器人的一樣，頁面用同一段程式畫。
   PigDemo({ member, err }) → 一個函式 (query, body) → { status, json }。err＝想看哪一種錯誤的畫面。 */
(function (root) {
  'use strict';
  var BGS = [
    ['oshi', '推角的顏色', null], ['cream', '奶油', ['#fbe6dc', '#f9efd9', '#dfeaf4'], '#fffaf2', '#70493f', '#85706a', '#e79a7f'], ['taro', '芋泥紫', ['#ece3f8', '#f7eef5', '#e4e6fa'], '#fdfaff', '#5c4480', '#75639a', '#b79be0'],
    ['blue', '藍', ['#d8ebfb', '#e9f1fb', '#f2f4fd'], '#fbfdff', '#4a5a86', '#5f6f92', '#7fb0e6'], ['pink', '粉', ['#ffe3ea', '#fff0ee', '#ffdbe5'], '#fffafb', '#7d4258', '#8f5f70', '#f08ca6'],
    ['mint', '薄荷綠', ['#dcf1e6', '#f3f7ea', '#e2f0f2'], '#fbfffc', '#456353', '#5d7568', '#86c7a6'], ['yellow', '奶黃', ['#fdf0c9', '#fff8e6', '#fbe5c4'], '#fffdf4', '#6b4c23', '#80683f', '#e8b24b'], ['plain', '素色', ['#f6f3ee'], '#ffffff', '#5f5049', '#80726b', '#cdbfb3']
  ];
  var OSHI = { colors: ['#d5f3ef', '#eef8f1', '#dcecf8'], panel: '#fbfffe', ink: '#2f5f5a', sub: '#4c7570', accent: '#33ccbb' };
  function pal(id) { for (var i = 0; i < BGS.length; i++) if (BGS[i][0] === id && BGS[i][2]) return { colors: BGS[i][2].slice(), panel: BGS[i][3], ink: BGS[i][4], sub: BGS[i][5], accent: BGS[i][6] }; return OSHI; }
  function make(o) {
    o = o || {};
    var T0 = Math.floor(Date.now() / 1000), D = { bg: 'taro', on: { farm: true, game: true, card: true }, feed: 42, meals: 2, tix: 1, grow: 40, name: '雪球', gameGot: 4, catchLeft: 2, best: 31, luck: 1, round: null, rids: {}, log: [{ at: T0 - 5400, text: '餵了一餐，長大 30' }, { at: T0 - 20000, text: '跑完一小時，拿到 6 份飼料' }] };
    var now = function () { return Math.floor(Date.now() / 1000); }, midnight = function () { var n = now(); return n - (n + 28800) % 86400 + 86400; };
    var ok = function (j) { j.ok = true; j.pig_api = 1; j.now = now(); return { status: 200, json: j }; }, no = function (st, code, text, more) { var j = { error: text, code: code }; if (more) j.next_at = more; return { status: st, json: j }; };
    function card() {
      var bgs = BGS.map(function (b) { var p = pal(b[0]); p.id = b[0]; p.name = b[1]; return p; }), j = { role: o.member ? 'member' : 'admin', platform: 'discord', registered: true,
        feat: { card: D.on.card, farm: D.on.farm, game: D.on.farm && D.on.game, hours: true, ics: true, attend: true },
        card: { name: 'Aoi', guild: '示範車隊', avatar: null, color: '#33ccbb', bg: D.bg, bgs: bgs, theme: pal(D.bg), identity: 'pusher+s6', multi: '單開',
          bonus: { pusher: 2.35, s6: 2.1, second: null, third: null, runner: null, updated: T0 - 700000 }, power: { pusher: 295000, s6: 310000, runner: null },
          hours: { range: '12/20–12/31', push: 18, s6: 4, run: 0, upcoming: 3, rank: 5, of: 23 }, attend: { rate: 96, ontime: 21, late: 2, noshow: 1, total: 24 },
          rank_bind: { bound: true, ids: ['1234567890'] }, pig: D.on.farm ? { look: 'snow-pig', name: D.name, level: 3, title: '少年豬' } : null, badges: [], since: T0 - 8700000 } };
      if (!o.member) j.admin = { farm: D.on.farm, game: D.on.game, card: D.on.card };
      return j;
    }
    function farm() {
      if (!D.on.farm) return { off: true };
      var fed = D.meals >= 3, poor = D.feed < 30;
      return { pig: { look: 'snow-pig', name: D.name, level: 3, title: '少年豬', thin: false, progress: { value: D.grow, max: 220, label: '離下一階' } },
        bars: [{ id: 'meals', label: '今天餵了', value: D.meals, max: 3 }, { id: 'shift', label: '今天排班飼料', value: 42, max: 80 }, { id: 'game', label: '今天小遊戲飼料', value: D.gameGot, max: 30 }], feed: D.feed,
        acts: [{ id: 'feed', label: '餵一餐', cost: 30, left: 3 - D.meals, max: 3, next_at: fed ? midnight() : null, can: !fed && !poor, why: fed ? '今天餵滿了' : poor ? '飼料不夠，還差 ' + (30 - D.feed) + ' 份' : '' },
          { id: 'open', label: '開造型券', cost: 0, left: D.tix, max: 9, next_at: null, can: D.tix > 0, why: D.tix > 0 ? '' : '沒有造型券了' }],
        can_rename: true, name_max: 8, sources: [{ label: '跑完一小時', note: '+6，一天最多 8 小時' }, { label: '準時到班', note: '+3，一天最多 2 次' }, { label: '小遊戲', note: '一天最多 30 份' }], log: D.log.slice(0, 10) };
    }
    function games() {
      if (!D.on.farm || !D.on.game) return [];
      return [{ id: 'catch', kind: 'catch', name: '接飼料', note: '30 秒，接越多越好', left: D.catchLeft, max: 3, next_at: D.catchLeft ? null : midnight(), seconds: 30, tiers: [10, 25], prize: [0, 1, 2], best: D.best },
        { id: 'fortune', kind: 'draw', name: '每日運勢', note: '一天一次', left: D.luck, max: 1, next_at: D.luck ? null : midnight() }];
    }
    function today() { return { got: D.gameGot, max: 30 }; }
    function top(page) {
      var all = [], i, lv; for (i = 1; i <= 23; i++) { lv = Math.max(1, 7 - Math.floor((i - 1) / 4)); all.push({ rank: i, owner: i === 5 ? 'Aoi' : i === 9 ? '' : 'Aoi ' + (i + 1), pig: i === 5 ? D.name : ['年糕', '湯圓', '布丁', '', '麻糬'][i % 5], look: ['pig', 'pig-bun', 'lemon-pig', 'pig-cat', 'tangyuan_pig'][i % 5], level: i === 5 ? 3 : lv, me: i === 5 }); }
      return D.on.farm ? { page: page, pages: 2, rows: all.slice((page - 1) * 20, page * 20), me: { rank: 5, level: 3 } } : { page: 1, pages: 0, rows: [], me: null };
    }
    function hours() {
      var push = [], run = [], i; for (i = 1; i <= 12; i++) push.push({ rank: i, name: i === 5 ? 'Aoi' : i === 7 ? '' : 'Aoi ' + (i + 1), hours: Math.round((40 - i * 3.1) * 2) / 2, me: i === 5 });
      for (i = 1; i <= 4; i++) run.push({ rank: i, name: i === 1 ? 'Aoi' : 'Aoi ' + (i + 1), hours: 14 - i * 2, me: i === 1 });
      return { range: '12/20–12/31', push: push, run: run, me: { push: 18, s6: 4, run: 12, upcoming: 3 } };
    }
    function ics() {
      var z = function (d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); }, a = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//demo//pig//ZH'], i, t;
      for (i = 0; i < 3; i++) { t = new Date((midnight() + 43200 + i * 86400) * 1000); a.push('BEGIN:VEVENT', 'UID:demo-' + i + '@demo.invalid', 'DTSTAMP:' + z(new Date()), 'DTSTART:' + z(t), 'DTEND:' + z(new Date(+t + 72e5)), 'SUMMARY:示範車隊 推車', 'END:VEVENT'); }
      a.push('END:VCALENDAR'); return { name: 'shifts.ics', ics: a.join('\r\n') + '\r\n', count: 3 };
    }
    function post(b) {
      var a = b.action, r, f;
      if (a === 'me') { if ('card_bg' in b) { if (b.card_bg !== '' && !BGS.some(function (x) { return x[0] === b.card_bg; })) return no(400, 'bad_input', '沒有這個底色'); D.bg = b.card_bg || 'cream'; } return ok({ me: { card_bg: D.bg } }); }
      if (a === 'farm_cfg') { if (o.member) return no(403, 'need_admin', '只有管理員能改'); ['farm', 'game', 'card'].forEach(function (k) { if (typeof b[k] === 'boolean') D.on[k] = b[k]; }); return ok({ admin: { farm: D.on.farm, game: D.on.game, card: D.on.card } }); }
      if (!D.on.farm) return no(409, 'off', '管理員把小豬關掉了');
      if (a === 'farm_act') {
        if (D.rids[b.rid]) return D.rids[b.rid];
        if (b.act === 'feed') { if (D.meals >= 3) return no(409, 'limit', '今天餵滿了', midnight()); if (D.feed < 30) return no(409, 'limit', '飼料不夠，還差 ' + (30 - D.feed) + ' 份'); D.meals++; D.feed -= 30; D.grow += 30; r = '餵了一餐，長大 30'; }
        else if (b.act === 'open') { if (D.tix < 1) return no(409, 'limit', '沒有造型券了'); D.tix--; r = '開到了「檸檬豬」，可以在群裡換上'; }
        else return no(400, 'bad_input', '沒有這個動作');
        D.log.unshift({ at: now(), text: r }); return (D.rids[b.rid] = ok({ farm: farm(), text: r }));
      }
      if (a === 'farm_name') { f = String(b.name == null ? '' : b.name).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2060\ufeff`<>@]/g, '').trim(); if (!f || f.length > 8) return no(400, 'bad_input', '名字要 1 到 8 個字'); D.name = f; return ok({ farm: farm() }); }
      if (!D.on.game) return no(409, 'off', '管理員把小遊戲關掉了');
      if (a === 'game_draw') { if (D.rids[b.rid]) return D.rids[b.rid]; if (D.luck < 1) return no(409, 'limit', '今天抽過了', midnight()); D.luck = 0; f = Math.min(3, 30 - D.gameGot); D.gameGot += f; D.feed += f; return (D.rids[b.rid] = ok({ result: { title: '中吉', text: '今天適合早點睡，明天的班會很順', feed: f }, games: games(), today: today() })); }
      if (a === 'game_start') { if (D.catchLeft < 1) return no(409, 'limit', '今天的 3 局玩完了', midnight()); if (!D.round || D.round.rid !== b.rid) D.round = { id: 'demo' + Math.random().toString(36).slice(2, 12) + 'round', rid: b.rid, at: now(), done: null }; return ok({ round: D.round.id, seconds: 30 }); }
      if (a === 'game_end') {
        if (!D.round || D.round.id !== b.round) return no(409, 'no_round', '這一局已經失效了'); if (D.round.done) return D.round.done; if (now() - D.round.at < 28) return no(409, 'no_round', '這一局還沒結束');
        var s = Math.max(0, Math.min(120, Math.round(+b.score || 0))), t = s >= 25 ? 2 : s >= 10 ? 1 : 0; f = Math.min(t, 30 - D.gameGot); D.gameGot += f; D.feed += f; D.catchLeft--; D.best = Math.max(D.best, s);
        return (D.round.done = ok({ result: { score: s, tier: t, feed: f, best: D.best }, games: games(), today: today() }));
      }
      return no(400, 'bad_input', '沒有這個動作');
    }
    var ERRS = { host_old: { status: 200, json: { ok: true } }, host_mixed: no(503, 'host_mixed', '主機的檔案版本不一致，請管理員把機器人的檔案整組更新'), not_pig: no(409, 'not_pig', '這個群還沒有開豬圈版'), unreg: { status: 200, json: { ok: true, pig_api: 1, registered: false } },
      expired: { status: 401, json: { error: 'link_expired' } }, no_access: { status: 403, json: { error: 'no_access' } }, busy: { status: 429, json: { error: 'too_many', message: '操作太頻繁，請等一下再試' } }, down: { status: 502, json: { error: 'bot_unreachable' } }, odd: { status: 500, json: null } };
    return function (q, body) {
      if (o.err && ERRS[o.err] && (o.err !== 'busy' || body)) return ERRS[o.err];
      if (body) return post(body);
      var p = q.part, j;
      if (p === 'card') { if (q.img) return ok({ image: '', w: 1060, h: 980, demo: true }); j = card(); } else if (p === 'farm') j = { registered: true, farm: farm() };
      else if (p === 'farm_top') j = top(Math.max(1, Math.min(50, +q.page || 1))); else if (p === 'game') j = { today: today(), games: games() };
      else if (p === 'hours') j = hours(); else if (p === 'ics') j = ics(); else return { status: 200, json: { ok: true } };
      return ok(j);
    };
  }
  root.PigDemo = make;
})(typeof window !== 'undefined' ? window : globalThis);
