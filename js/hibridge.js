/* hi 聊天頁的工具橋接：hi.html 用看不見的同源 iframe 開 /app.html?hibridge=1，app.html 最前面看到這個參數就只載 data/stamps.js 與這一支
   （後面整頁包進 <template>，不解析成畫面、不跑主程式的開機），所以沒有介面、輪詢、遙測、播放器、宣傳與 service worker。
   計算引擎、持卡、玩家 ID 都在瀏覽器裡，DO 跑不了；這裡把主程式的 Component 掛在沒有畫面的底層上，直接呼叫 js/ai.js 的 aiRun。

   訊息（雙方都檢查 origin 與 source）：
     → parent {hi:1, type:'ready', tools:[名稱]}
     ← parent {hi:1, type:'run', id, name, input}
     → parent {hi:1, type:'result', id, output（JSON 字串）, is_error, team?}

   只跑 js/hitools.js 裡 where:'browser' 的工具；它們都是唯讀的，另外把這一頁的 localStorage／sessionStorage 寫入整個關掉，
   工具就算順手存東西也動不到使用者的設定。站上既有 AI 助手的行為不變：要修的地方都只改這一頁裡的實例。 */
import { HI_TOOLS } from '/js/hitools.js?v=b8123a4bd1';
import * as CMD from '/js/hicmd.js?v=b9c892a245';
const { ZONE_CHARTS } = CMD;
/* 動態載入：失敗隔一秒換個查詢字串再試一次（有些瀏覽器會記住失敗的結果） */
const imp = u => import(u).catch(() => new Promise(ok => setTimeout(ok, 1000)).then(() => import(u + (u.includes('?') ? '&' : '?') + 'r=' + Date.now())));
/* 給使用者看的錯誤只放行自己寫的中文句子；瀏覽器的英文錯誤會帶檔案網址，換成固定的一句，原文留在 console */
const plainErr = e => { const m = String((e && e.message) || e || ''); if (/^[「『（\u4e00-\u9fff]/.test(m) && !/https?:|\/js\/|\/data\//.test(m)) return m; console.warn('橋接：' + m); return '資料沒載入完，請重試'; };

if (!document.body) document.documentElement.appendChild(document.createElement('body'));   // app.html 停在 <head>，有些工具會用到 body
const TOOLS = {};
HI_TOOLS.forEach(t => { if (t.where === 'browser') TOOLS[t.name] = t; });
const MAX_OUT = 58 * 1024;      // POST /result 上限 60 KB，留一點給外層
const TIMEOUT = 55000;          // DO 等 60 秒；先回一個說得清楚的錯誤
const bytes = s => new TextEncoder().encode(s).length;
const until = async (fn, ms = 15000) => { const t = Date.now(); while (!fn() && Date.now() - t < ms) await new Promise(ok => setTimeout(ok, 60)); return !!fn(); };

/* ---------- 儲存區：唯讀；伺服器由這次呼叫決定 ----------
   主程式與計算引擎都靠 sekai-srv 判斷台服日服，而 ?srv=jp 會把整站切成日服；這裡改成讀的時候給這次要的值，不落地。 */
let srv = 'tw';
const get0 = Storage.prototype.getItem;
Storage.prototype.getItem = function (k) { return k === 'sekai-srv' ? srv : get0.call(this, k); };
Storage.prototype.setItem = Storage.prototype.removeItem = Storage.prototype.clear = function () {};
/* 台服與日服的歷屆榜線檔都掛在同一個全域 BORDERS_DB，先載的那一份會被另一服拿去用。這裡各存一份，讀的時候給這次的伺服器 */
const BDB = {};
Object.defineProperty(window, 'BORDERS_DB', { configurable: true, get: () => BDB[srv], set: v => { const c = document.currentScript; BDB[c && c.src ? (/borders-db-jp/.test(c.src) ? 'jp' : 'tw') : srv] = v; } });

/* ---------- 沒有畫面的 Component ---------- */
class Headless {
  constructor(props) { this.props = props || {}; this.state = {}; }
  setState(u, cb) { const p = typeof u === 'function' ? u(this.state) : u; if (p) this.state = Object.assign({}, this.state, p); if (cb) cb(); }
  forceUpdate() {}
}
/* 主程式用行內 <script> 建：裡面的 import('./js/…') 要照文件的 <base> 解析，用 new Function 會變成相對於這支檔案 */
let mk = null;
const make = () => mk || (mk = fetch('/js/app.min.js?v=f0ae8df8b8').then(r => { if (!r.ok) throw new Error('主程式載入失敗（' + r.status + '）'); return r.text(); }).then(src => {
  const s = document.createElement('script');
  s.textContent = 'window.__hiApp=function(DCLogic){' + src + '\nreturn Component}';
  document.head.appendChild(s); s.remove();
  return window.__hiApp(Headless);
}).catch(e => { mk = null; throw e; }));

const apps = {};
async function app(server) {
  if (apps[server]) return apps[server];
  const C = await make();
  srv = server;
  const A = new C({}); A._toast = A.contribPush = A.teleErr = () => {};   // 不跳提示、不回報榜線、不送統計
  /* 主程式的 loadMe 會接著跑雲端同步、通知、額度；這裡只要知道是誰 */
  A.loadMe = async () => { const d = await A.api('/api/me', { timeout: 20000 }).catch(() => null); A.setState({ me: (d && d.user) || null }); };
  let pid = ''; try { pid = localStorage.getItem(A.PID_KEY) || ''; } catch (e) {}
  A.setState({ pid: /^\d+$/.test(pid) ? pid : '', goal: +localStorage.getItem(A.GOAL_KEY) || A.state.goal, cur: +localStorage.getItem(A.CUR_KEY) || 0 });
  await A.loadAi();
  return (apps[server] = A);
}

/* ---------- 這一頁才有的修正 ----------
   計算引擎（js/core.js）與 aiRun 的行為原樣沿用；下面是「直接拿來回答會答錯」的地方，只在橋接頁補，主站與既有 AI 助手不受影響。 */
const SITE = 'https://project-sekai-center.com';
const LINK_CARDS = [['收集率：手動勾選持有的卡', SITE + '/me/profile/rate'], ['Haruki 專區：匯入遊戲資料', SITE + '/me/profile/haruki']];
const need = links => links.map(x => ({ name: x[0], url: x[1] }));

/* 台服主資料會先放還沒上線的卡。配隊只能用到「那一期結束前」已經上線的，不然會給出組不出來的隊伍 */
let cutoff = 0;            // 0＝不過濾
let ownLv = null;          // 只用持有的卡時：{卡號: [專精, 技能等級]}（收集率頁、Haruki 匯入記的）
let onlyEv = 0;            // WL 後排指定期數
async function engine(A) {
  const E = await A.ensureEngine();
  if (E._hi) return E;
  E._hi = 1;
  await E.PowerEngine.ensure(); await E.SkillEngine.ensure();   // 先用完整的卡表建好，之後才套過濾
  const get = E.MasterDB.get;
  E.MasterDB.get = async function (f) {
    const r = await get.apply(this, arguments);
    if (cutoff && f === 'cards.json') return r.filter(c => !(c.releaseAt > cutoff));
    return onlyEv && f === 'worldBlooms.json' ? r.filter(w => w.eventId === onlyEv) : r;
  };
  // 引擎把技能等級寫死成 4；有記錄的照記錄算
  for (const k of ['effSkillTeam', 'effSkillMax']) {
    const f = E.SkillEngine[k];
    E.SkillEngine[k] = function (card, tr, sl, ...rest) { const v = ownLv && ownLv[card.id]; return f.call(this, card, tr, v && v[1] >= 1 ? Math.min(4, +v[1]) : sl, ...rest); };
  }
  // 組卡時每張卡的加成一律當專精 5（四星差 15%）；有記錄的照記錄算
  const cb = E.RunStudio._cardBonus;
  E.RunStudio._cardBonus = function (card, ev, src, mr) { const v = ownLv && ownLv[card.id]; return cb.call(this, card, ev, src, mr == null && v ? Math.max(0, Math.min(5, +v[0] || 0)) : mr); };
  return E;
}
async function withDeck(A, input, fn) {
  const E = await engine(A), list = await A.loadEvList().catch(() => []) || [];
  const ev = input.event_id ? list.find(x => +x.id === +input.event_id) : null;
  cutoff = Math.max(Date.now(), +new Date((ev && (ev.end || ev.aggregate || ev.closed_at)) || 0) || 0);
  E.RunStudio._cards = E.RunStudio._evCards = null;   // 上一次可能是別的時間點過濾出來的
  if (input.only_my_cards) { try { ownLv = JSON.parse(localStorage.getItem(A.LV_KEY) || '{}') || {}; } catch (e) { ownLv = {}; } }
  try { return dated(await fn(list), list, input); } finally { cutoff = 0; ownLv = null; onlyEv = 0; }
}
/* 沒指定期數時，兩期之間工具會拿剛結束的那期來算，結果看起來跟當期一樣；標明是哪個時間點的隊伍。沒有的期數也要講是期數不對，不是角色不夠 */
function dated(r, list, input) {
  const id = r.event ? r.event.id : input.event_id, ev = list.find(x => +x.id === +id);
  if (!ev) { if (r.error && id && list.length) r.error = '台服活動清單裡沒有第 ' + id + ' 期，也取不到它的加成資料，請確認期數'; return r; }
  const at = v => new Date(v).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), end = ev.aggregate_at || ev.closed_at;
  if (end && +new Date(end) < Date.now()) r.event_note = '這期已在 ' + at(end) + ' 結算' + (input.event_id ? '' : '，目前沒有進行中的活動');
  else if (+new Date(ev.start_at) > Date.now()) r.event_note = '這期要到 ' + at(ev.start_at) + ' 才開始';
  return r;
}
/* 收集率、缺卡、卡庫：頁面都把未上線的卡排除在外（cards-extra 的釋出日），工具讀的 rateCards 沒有 */
async function cards(A) {
  if (A._hiAll) return;
  await Promise.all([A.loadCards(), A.loadCardX()]);
  if (!A.state.rateCards.length || !(A.state.cardX && A.state.cardX.extra)) throw new Error('卡片資料載入失敗，請再試一次');
  A._hiAll = A.state.rateCards; A._hiUp = A._hiAll.filter(c => !A.cardFut(c[0]));
}
async function released(A, fn) { await cards(A); A.setState({ rateCards: A._hiUp }); try { return await fn(); } finally { A.setState({ rateCards: A._hiAll }); } }
/* 榜線預測：模型與歷屆資料到齊才算，不然會退成線性外推（差兩成） */
async function borders(A) {
  await Promise.all([A.loadLive(), A.loadBorderModel(), A.loadBorderDB()]);
  await until(() => A._bmParams || !A._bmLoading, 12000);
  await A.loadBorderHistory(); await until(() => A.state.hist, 8000);
}
const me = async A => { if (A.state.pid && !A._hiMe) { A._hiMe = 1; await A.loadPlayer(A.state.pid); } };

/* 歌名：AI 工具只比對日文原名；沒結果時用全站搜尋那一套（譯名、暱稱、羅馬拼音） */
async function songId(A, q) {
  const S = await imp('/js/songsearch.js?v=860456b68e');
  await Promise.all([S.ready(), A.loadSongs()]); await until(() => A.state.songs.length, 10000);
  const r = S.resolve(q, A.state.songs.map(x => ({ id: x.id, title: x.title })));
  return r ? r.x : null;
}
/* 不在前百的人：追蹤器最後一次看到的時間、名次與分數 */
async function lastSeen(A, id) {
  try {
    const r = await A.fetchT(A.GAMES_API + '/haruki/' + (srv === 'jp' ? 'jp/' : '') + 'event/live/user/' + encodeURIComponent(id), { headers: { Accept: 'application/json' } }, 12000), d = r.ok ? await r.json() : null, t = d && d.tracked && d.trace; if (!t || !t.n) return null;
    const sum = a => (a || []).reduce((x, y) => x + y, 0), at = t.t0 + sum(t.dt), z = new Date((at + 8 * 3600) * 1000).toISOString().slice(0, 16).replace('T', ' ');
    return { tier: 'T' + (t.r0 + sum(t.dr)), at: z + '（台灣時間）', score_then: t.s0 + sum(t.ds), name: ((d.current || {}).userData || {}).name || '' };
  } catch (e) { return null; }
}
/* 曲庫含台服還沒有的歌（jp），原本的工具沒講；published 是日服日期 */
function jpOnly(A, r) {
  let n = 0;
  (r.songs || []).forEach(s => { const x = A.state.songs.find(y => y.id === s.id); if (x && x.jp) { s.jp_only = true; s.jp_status = x.published > Date.now() ? '日服已公布、還沒上線' : '日服已上線'; n++; } });
  (r.songs || []).forEach(s => { const x = !s.jp_only && A.state.songs.find(y => y.id === s.id); if (x && x.published > Date.now()) s.tw_status = '台服還沒上線，published 是台服預定日期'; });
  if (n) r.jp_note = 'jp_only 的歌台服還沒有，published 是日服日期；回答時要說是日服先行';
  return r;
}
/* 教學：工具要整串字完全包含才算，整句問會查無；改用相鄰兩字比對，照命中比例排 */
function tutorial(A, q) {
  const flat = t => String(t || '').replace(/<[^>]+>/g, ' ').toLowerCase(), k = flat(q).replace(/[\s,，。？?！!、]+/g, '');
  const grams = [...new Set(Array.from({ length: Math.max(0, k.length - 1) }, (_, i) => k.slice(i, i + 2)))].filter(g => !/^[的是要了嗎呢什麼怎樣做我有在]{2}$/.test(g));
  const cat = {}; A.state.tutCats.forEach(c => { cat[c.id] = c.name; });
  return A.state.tutQA.map(x => { const t = flat(x.q), a = flat(x.a); return { x, s: grams.reduce((n, g) => n + (t.includes(g) ? 3 : a.includes(g) ? 1 : 0), 0) }; })
    .filter(r => r.s >= Math.max(3, grams.length * .6)).sort((a, b) => b.s - a.s).slice(0, 6)
    .map(({ x }) => ({ category: cat[x.cat] || x.cat, question: x.q, answer: flat(x.a).replace(/\s+/g, ' ').trim().slice(0, 900) }));
}

const FIX = {
  async optimize_deck(A, input, base) {
    return withDeck(A, input, async list => {
      await cards(A); A.ownLoad();
      const none = input.only_my_cards && !A.ownSet().size;
      let r = none ? null : await base(input), mine = !!input.only_my_cards;
      // 沒有持卡資料、或湊不出五個角色：照樣給理論最強隊，並說明怎麼匯入
      if (mine && (none || r.error)) { const why = none ? '站上沒有持卡資料' : r.error; mine = false; ownLv = null; r = await base(Object.assign({}, input, { only_my_cards: false })); r.owned_note = why + '，以下是理論最強隊，不是使用者的隊伍'; r.import_links = need(LINK_CARDS); }
      if (!r.error) {
        const ev = list.find(x => +x.id === r.event.id); if (ev && !r.event.name) r.event.name = ev.name;
        r.assumptions = mine ? '滿級、已特訓、前後篇已讀；專精與技能等級照站上記錄，沒記錄的當滿' : '滿級、已特訓、專精 5、技能 4、豆森 8%';
        delete r.caveats;   // 多半在講經典版頁面的內部做法；要緊的假設在上面那行
      }
      return r;
    });
  },
  async best_bonus_deck(A, input, base) {
    return withDeck(A, input, async () => {
      await cards(A); A.ownLoad();
      if (!input.only_my_cards) return base(input);
      if (!A.ownSet().size) return Object.assign(await base(Object.assign({}, input, { only_my_cards: false })), { owned_note: '站上沒有持卡資料，以下是理論上限', import_links: need(LINK_CARDS) });
      /* 它的持有清單只認「玩家公開檔案」（十幾張、有專精）或收集率勾選（完整、當成專精 5）；這裡給它完整清單加上站上記的專精 */
      const pid = A.state.pid, get = A.apiFetch, lv = ownLv; A.setState({ pid: 'own' });
      A.apiFetch = async () => ({ userCards: [...A.ownSet()].map(id => ({ cardId: id, masterRank: lv[id] ? +lv[id][0] || 0 : 5 })) });
      try { const r = await base(input); r.owned_source = '站上的持卡記錄；專精照記錄，沒記錄的當 5'; r.note = String(r.note || '').replace(/uid own [^；]*/, r.owned_source); return r; } finally { A.setState({ pid }); A.apiFetch = get; }
    });
  },
  async wl_support_bonus(A, input, base) {
    return withDeck(A, input, async () => { onlyEv = +input.event_id || 0; const r = await base(input); if (onlyEv && !r.error) r.resolved_from = '指定的第 ' + onlyEv + ' 期'; return r; });
  },
  async calc_team_power(A, input, base) { await engine(A); await cards(A); return base(input); },
  async card_effective_skill(A, input, base) { await engine(A); return base(input); },
  async wl_team_advice(A, input, base) { const r = await released(A, () => base(input)); if (r.error) return r; r.note = '只檢查四位同團與五色，不是分數最高的隊伍；要最高分用 optimize_deck。'; if (!r.suggestion) r.import_links = need(LINK_CARDS); return r; },
  browse_cards: (A, input, base) => released(A, () => base(input)),
  async get_missing_cards(A, input, base) { const r = await released(A, () => base(input)); if (!A.ownSet().size) r.import_links = need(LINK_CARDS); return r; },
  async get_collection_rate(A, input, base) { const r = await released(A, () => base(input)); if (!A.ownSet().size) r.import_links = need(LINK_CARDS); return r; },
  async get_borders(A, input, base) { await borders(A); return base(input); },
  async get_wl_status(A, input, base) { await borders(A); return base(input); },
  async analyze_player(A, input, base) { await borders(A); return base(input); },
  async plan_target(A, input, base) { await borders(A); await me(A); return base(input); },
  async get_misc_calc(A, input, base) { await borders(A); await me(A); return base(input); },
  async get_my_status(A, input, base) {
    await borders(A); await me(A);
    const r = await base(input), p = A.state.pdata || {};
    return r.error ? r : Object.assign({ rank: p.myRank || null, rounds_1h: p.myRounds1h, rounds_24h: p.myRounds24h, avg_per_round_1h: p.myAvg1h ? Math.round(p.myAvg1h) : null }, r);
  },
  /* 玩偶表的原檔第 6 輪台服月份寫錯一年，主程式載入時會校正；工具自己補載的那條路沒有 */
  async get_dolls(A, input, base) { A.loadGachas(); await until(() => (A.state.dolls || []).length, 10000); return base(input); },
  async get_player_profile(A, input, base) {
    const r = await base(input); if (r.error) return r;
    const d = await A.apiFetch('/user/' + r.uid + '/profile').catch(() => null);
    if (d && d.userCharacters) r.character_ranks = d.userCharacters.slice().sort((a, b) => b.characterRank - a.characterRank).map(c => ({ character: A.chNameOf(c.characterId), rank: c.characterRank }));   // 原本只回前 10 位，問「最低的是誰」會答錯
    await cards(A); r.deck = r.deck_card_ids.map(id => { const c = A._hiAll.find(x => x[0] === id); return c ? { card_id: id, card_name: c[7], character: A.chNameOf(c[1]) } : { card_id: id }; }); delete r.deck_card_ids;
    return r;
  },
  async gacha_simulate(A, input, base) {
    await engine(A);
    if (!input.gacha) { const g = (await A._eng.MasterDB.get('gachas.json').catch(() => null)) || [], d = A.gsDefault(g.slice().sort((a, b) => b.startAt - a.startAt)); if (d) input = Object.assign({}, input, { gacha: String(d.id) }); }   // 跟抽卡模擬頁同一種挑法；工具自己會挑到付費池
    return base(input);
  },
  async get_my_status(A, input, base) {
    const r = await base(input); if (r.error || r.in_top100) return r;
    const s = await lastSeen(A, A.state.pid), x = s && A.ranksOf(A.state.live).find(y => +y.score === s.score_then && (!s.name || y.name === s.name)); if (s) delete s.name;
    if (x) { r.in_top100 = true; r.my_rank = x.rank; r.my_score = x.score; (r.tiers || []).forEach(t => { t.gap_from_me = t.current - x.score; }); return r; }   // 名單是雜湊 ID 時對不到數字 ID
    if (s) { r.last_seen = s; r.note = '使用者現在不在前百。last_seen 是追蹤器最後一次看到他的時間、名次（剛好在段位線上才看得到）與當時分數，回答要寫「在什麼時間最後出現於 T幾」，不要說成現在的名次'; } else r.note = '使用者現在不在前百，這期也沒有出現在任何段位線上的紀錄'; return r;
  },
  async get_songs(A, input, base) {
    let r = await base(input); if (r.error) return r;
    if (!r.total && input.q) { const x = await songId(A, input.q); if (x) r = Object.assign(await base({ id: x.id, difficulty: input.difficulty }), { matched_by: '譯名、暱稱或羅馬拼音' }); }
    return jpOnly(A, r);
  },
  async search_anything(A, input, base) {
    await until(() => !A.state.songLoad, 8000);
    const r = await base(input); if (r.error || (r.songs || []).length || (input.kinds && !input.kinds.includes('song'))) return jpOnly(A, r);
    const x = await songId(A, input.q); if (x) { r.songs = [{ id: x.id, title: x.title }]; r.found = (r.found || 0) + 1; delete r.near_misses; delete r.note; }
    return jpOnly(A, r);
  },
  async search_tutorial(A, input, base) {
    const r = await base(input);
    if (!r.error && !r.count) { r.items = tutorial(A, input.q); r.count = r.items.length; }
    (r.items || []).forEach(x => { x.url = SITE + '/me/help?tq=' + encodeURIComponent(x.question); });
    return r;
  },
};

/* 參數先照定義檢查：多給或給錯時工具會默默忽略，變成答非所問 */
function check(sch, v, at) {
  if (v == null || typeof v !== 'object' || Array.isArray(v)) return '參數要是物件';
  const P = sch.properties, keys = Object.keys(P);
  for (const k of sch.required || []) if (v[k] == null) return at + '缺少 ' + k;
  for (const k of Object.keys(v)) {
    if (!keys.includes(k)) return at + '沒有 ' + k.slice(0, 40) + ' 這個參數，可用的有：' + (keys.join('、') || '（不需要參數）');
    const d = P[k], x = v[k]; if (x == null) continue;
    const ty = (t, y) => t === 'array' ? Array.isArray(y) : t === 'integer' ? Number.isInteger(y) : t === 'object' ? typeof y === 'object' && !Array.isArray(y) : typeof y === t;
    if (!ty(d.type, x)) return at + k + ' 要是 ' + d.type;
    if (typeof x === 'string' && x.length > 200) return at + k + ' 太長';
    if (d.enum && !d.enum.includes(x)) return at + k + ' 只能是：' + d.enum.join('、');
    if (d.type === 'array') { if (x.length > 60) return at + k + ' 太多項'; for (const y of x) { if (!ty(d.items.type, y)) return at + k + ' 的每一項要是 ' + d.items.type; if (d.items.properties) { const e = check(d.items, y, k + '：'); if (e) return e; } } }
  }
  return '';
}

/* 只走「/」的圖（hicmd 的 MORE_CHARTS）不在 draw_chart 的定義裡，參數另外照清單檢查 */
const MORE = k => (CMD.MORE_CHARTS || []).find(x => x[0] === k && x[6] === 'b');
function checkMore(v) {
  const OK = { chart: 1, arg: x => typeof x === 'string' && x.length <= 40, from: x => Number.isInteger(x) && x >= 0 && x <= 999, to: x => Number.isInteger(x) && x >= 0 && x <= 999, rar: x => [1, 2, 3, 4, 9].includes(x), page: x => Number.isInteger(x) && x >= 1 && x <= 999, event_id: x => Number.isInteger(x) && x >= 1 && x <= 999, server: x => x === 'tw' || x === 'jp' };
  for (const k of Object.keys(v)) { if (!Object.prototype.hasOwnProperty.call(OK, k)) return '沒有 ' + k.slice(0, 40) + ' 這個參數'; if (k !== 'chart' && v[k] != null && !OK[k](v[k])) return k + ' 的值不能用'; }
  return '';
}
/* 只有台服資料的站上圖表（同 js/pg-sharezone.js 的 ONLY）；接續按鈕的短標籤 */
const TW_ONLY = ['upcoming', 'gachas', 'saving'], brief = n => { n = n.replace(/(?:最高|最多) \d+ [首期]$|\s*\d+ [首期]$/, '').replace(/^MASTER (?=每秒)/, '').trim(); return Array.from(n).length > 10 ? n.replace(/^World Link /, 'WL ').replace(/的(?=天數|來源)/, '') : n; };
/* 站上圖表：重畫的指令與同一類的其他圖。它們只畫當期，指定了期數就不能默默畫成本期 */
function zoneOut(z, input) {
  const js = srv === 'jp' ? ' 日服' : '', cat = (CMD.CATS || []).find(c => c[2].split(' ').includes('z:' + z[0])), near = cat ? cat[2].split(' ').filter(k => k.startsWith('z:') && k !== 'z:' + z[0]).map(k => ZONE_CHARTS.find(x => x[0] === k.slice(2))).filter(x => x && !(srv === 'jp' && TW_ONLY.includes(x[0]))) : [], ex = { rewards: ['獎勵', '/獎勵 '], nowbonus: ['活動加成', '/活動 '] }[z[0]];
  if (srv === 'jp' && TW_ONLY.includes(z[0])) { const next = [['台服的', '/' + z[1]], ['日服活動', '/活動 日服'], ['日服卡池', '/現在卡池 日服']], a = '「' + z[1] + '」只有台服資料', b = '日服還沒公布之後的活動與卡池'; return { out: { error: a + '。' + b, next }, chart: { kind: 'zone-x', title: z[1], blocks: [{ t: 'empty', a, b, c: 21 }], next } }; }
  if (input.event_id) { const next = [ex && [ex[0], ex[1] + input.event_id + js], ['第 ' + input.event_id + ' 期', '/活動 ' + input.event_id + js]].filter(Boolean), a = '「' + z[1] + '」不能指定期數', b = '這張圖只有目前的資料'; return { out: { error: a + '。' + b, next }, chart: { kind: 'zone-x', title: z[1], blocks: [{ t: 'empty', a, b, c: 21 }], next } }; }
  const chart = { kind: 'zone', zone: z[0], srv, title: z[1], q: '/' + z[1] + js, next: near.slice(0, 4).map(x => [Array.from(brief(x[1])).slice(0, 16).join(''), '/' + x[1] + js]) };
  return { out: { chart: z[1], drawn: true, note: '圖已經顯示給使用者' }, chart };
}

/* 配隊結果 → 契約的 team（js/hi.js 畫成一排五張）；數字全部來自工具 */
const DECK = { optimize_deck: r => r.team, best_bonus_deck: r => r.deck, calc_team_power: r => r.cards, wl_team_advice: r => r.suggestion && r.suggestion.team };
async function teamOf(A, name, r) {
  const list = DECK[name] && !r.error && DECK[name](r); if (!list || !list.length) return null;
  const lv = r.settings && r.settings.only_my_cards ? JSON.parse(localStorage.getItem(A.LV_KEY) || '{}') || {} : {};
  let all = A._hiAll;
  if (list.some(x => !all.some(c => c[0] === x.card_id))) { const j = await imp(scData('cards-index-jp.js')); all = all.concat(j.CARDS); }   // 日服先行卡
  const AT = ['cool', 'happy', 'mysterious', 'cute', 'pure'], out = [];
  for (const x of list) {
    const c = all.find(y => y[0] === x.card_id); if (!c) return null;
    const mr = x.master_rank != null ? x.master_rank : x.breakdown ? x.breakdown.master_rank_used : name === 'wl_team_advice' ? null : lv[x.card_id] ? +lv[x.card_id][0] || 0 : 5;
    out.push({ id: c[0], name: c[7], ch: A.chNameOf(c[1]), ch_id: c[1], attr: AT[c[3]], rarity: c[2] === 9 ? 'birthday' : c[2], trained: x.trained !== false && (c[2] === 3 || c[2] === 4), mr,
      bonus: x.card_bonus_pct != null ? x.card_bonus_pct : x.bonus_pct != null ? x.bonus_pct : null, skill: x.skill_pct != null ? x.skill_pct : null, power: x.power != null ? x.power : x.total != null ? x.total : null,
      leader: !!x.is_leader, img: A.cardImg(c[8], c[2]) });
  }
  const t = r.totals || {}, ev = r.event;
  return { title: (ev ? '第 ' + ev.id + ' 期' + (ev.name ? '「' + ev.name + '」' : ' ') : '') + { optimize_deck: '活動 P 最高的隊伍', best_bonus_deck: '加成最高的隊伍', calc_team_power: '隊伍綜合力', wl_team_advice: 'World Link 五色隊伍' }[name],
    cards: out,
    total: { bonus: t.team_bonus_pct != null ? t.team_bonus_pct : r.total_bonus_pct != null ? r.total_bonus_pct : null, power: t.team_power || r.total_power || null, skill: t.team_multiplier || null, ep: t.event_points_per_game || null },
    note: [r.event_note, r.owned_note, r.assumptions].filter(Boolean).join('。') };
}

const PID_TOOLS = ['get_my_status', 'get_my_cards', 'analyze_player', 'get_player_games', 'get_player_profile', 'get_player_career'];
async function run(name, input) {
  const own = name === 'draw_chart' && input && MORE(input.chart), bad = own ? checkMore(input) : check(TOOLS[name].input_schema, input, ''); if (bad) return { out: { error: bad } };
  srv = input.server === 'jp' && name !== 'get_dolls' ? 'jp' : 'tw';
  const A = await app(srv);
  if (name === 'car_read') return { out: await (await imp('/js/hicar.js?v=f0960c3d31')).run(A, input) };   // 車隊不是 aiRun 的工具，自己一支（只送 GET）
  if (name === 'draw_chart') {
    if (input.chart === 'zone') { const z = ZONE_CHARTS.find(x => x[0] === input.zone); return z ? zoneOut(z, input) : { out: { error: 'chart 是 zone 時要給 zone' } }; }
    const r = await (await imp('/js/hichart-build.js?v=4756e03eb0')).build(input.chart, input, A, (n, i) => (FIX[n] ? FIX[n](A, i, x => A.aiRun(n, Object.assign({}, x))) : A.aiRun(n, Object.assign({}, i))));
    if (r.why) console.warn('圖表：' + input.chart + '：' + r.why);
    return r.error ? { out: { error: r.error, next: r.next }, chart: r.spec } : { out: r.info, chart: r.spec };   // 失敗時 chart 是一張說明圖
  }
  A.setState({ energy: 5 });   // 沒指定火數時，活動 P 一律用每局 5 火（25 倍）算
  if (PID_TOOLS.includes(name) && !input.uid && !A.state.pid) return { out: { error: '使用者還沒在站上綁定' + (srv === 'jp' ? '日服' : '') + '玩家 ID', links: need([['設定：綁定玩家 ID', SITE + '/me/account/settings' + (srv === 'jp' ? '?srv=jp' : '')]]) } };
  const base = i => A.aiRun(name, Object.assign({}, i));
  const out = await (FIX[name] ? FIX[name](A, input, base) : base(input));
  return { out, team: out ? await teamOf(A, name, out) : null };
}

/* 一次跑一支：伺服器與計算引擎都是共用的單例 */
let tail = Promise.resolve();
function reply(m, src) {
  const send = (out, bad, team, chart) => {
    let s = JSON.stringify(out === undefined ? null : out);
    if (bytes(s) > MAX_OUT) { s = JSON.stringify({ error: '結果太長，請把 limit 調小或加上篩選條件再試一次' }); bad = true; team = null; }
    src.postMessage(Object.assign({ hi: 1, type: 'result', id: m.id, output: s, is_error: !!bad }, team ? { team } : {}, chart ? { chart } : {}), location.origin);
  };
  if (!Object.prototype.hasOwnProperty.call(TOOLS, m.name)) return send({ error: '沒有這個工具：' + String(m.name).slice(0, 60) }, true);
  tail = tail.then(() => {
    let t; const late = new Promise((_, no) => { t = setTimeout(() => no(new Error('計算超過 55 秒，請縮小範圍再試')), TIMEOUT); });
    return Promise.race([run(m.name, m.input || {}), late]).then(r => send(r.out, r.out && r.out.error, r.team, r.chart), e => send({ error: plainErr(e) }, true)).finally(() => clearTimeout(t));
  });
}

/* 分享專區的現成圖表：訊息裡只記代號，每次顯示都用最新資料重畫，畫好的圖片傳回聊天頁。排在同一條隊伍裡，免得跟計算搶伺服器設定 */
function zoneDraw(m) {
  const p = tail.then(async () => {
    if (m.srv === 'jp' && TW_ONLY.includes(m.zone)) throw new Error('這張圖只有台服資料'); srv = m.srv === 'jp' ? 'jp' : 'tw'; const A = await app(srv);
    if (!A.szDraw) Object.assign(A, (await imp('/js/pg-sharezone.min.js?v=251a134c99')).pgSharezoneMembers());
    const c = await A.szDraw(m.zone, srv, !!m.dark, 1);
    return new Promise((ok, no) => c.toBlob(b => { c.width = c.height = 0; if (b) ok(b); else no(new Error('圖片產生失敗')); }, 'image/png'));
  });
  tail = p.catch(() => {}); return p;
}

addEventListener('message', e => {
  if (e.origin !== location.origin || e.source !== parent) return;
  const m = e.data;
  if (m && m.hi === 1 && m.type === 'draw' && ZONE_CHARTS.some(z => z[0] === m.zone)) { zoneDraw(m).then(blob => e.source.postMessage({ hi: 1, type: 'drawn', id: m.id, blob }, location.origin), err => e.source.postMessage({ hi: 1, type: 'drawn', id: m.id, error: plainErr(err) }, location.origin)); return; }
  if (m && m.hi === 1 && m.type === 'run' && (typeof m.id === 'string' || typeof m.id === 'number')) reply(m, e.source);
});
parent.postMessage({ hi: 1, type: 'ready', tools: Object.keys(TOOLS) }, location.origin);
