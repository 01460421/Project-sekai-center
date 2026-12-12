/* 使用者的 Email 通知設定（/api/mail*）與信裡的兩個免登入連結（/mail/verify、/mail/unsub）。

   流程：
   - Google 登入的帳號：Google 給的信箱已經驗證過，按一下「用這個信箱收通知」就開。
   - 其他帳號（Discord、QQ、帳密）或想換信箱：填地址 → 寄驗證信 → 點信裡的連結、在頁面上按確認 → 開啟。
     連結是簽章過的 token（24 小時有效、綁定使用者與地址），驗證頁用 POST 確認，
     信箱的連結掃描器（只會 GET）不會替人按下去。
   - 每封通知信的頁尾與 List-Unsubscribe 標頭都有一鍵退訂連結（不過期、免登入），
     Gmail 的「取消訂閱」按鈕會直接 POST 到 /mail/unsub（RFC 8058）。

   隱私：地址只回給本人；驗證信每人 60 秒一封、24 小時最多 5 封；寄信額度與通知信共用。 */

import {
  cleanEmail, mailTransport, ensureMailSchema, sendMail, renderVerify, signMailToken, verifyMailToken,
  workerBase, siteBase, esc, MAIL_CATS, MAIL_OPTIN, optInList, dailyCap, sentToday,
} from './mail.js';

const VERIFY_TTL = 24 * 3600;
const SEND_GAP = 60;          // 兩封驗證信至少隔 60 秒
const SEND_MAX = 5;           // 24 小時內最多 5 封
const nowS = () => Math.floor(Date.now() / 1000);

const getPrefs = (db, uid) => db.prepare('SELECT * FROM mail_prefs WHERE user_id = ?').bind(uid).first();
async function upsert(db, uid, fields) {
  const keys = Object.keys(fields);
  const t = nowS();
  await db.prepare(`INSERT INTO mail_prefs (user_id, updated_at${keys.map(k => ', ' + k).join('')}) VALUES (?, ?${keys.map(() => ', ?').join('')})
    ON CONFLICT(user_id) DO UPDATE SET updated_at = excluded.updated_at${keys.map(k => `, ${k} = excluded.${k}`).join('')}`)
    .bind(uid, t, ...keys.map(k => fields[k])).run();
}

/* 本人看得到的設定。cats 只列有意義的類別（車隊房間沒有資料來源；資料管線警報只有管理員會收到）。 */
function catsFor(user) {
  return Object.keys(MAIL_CATS).filter(k => k !== 'team' && !MAIL_OPTIN[k] && (k !== 'ops' || user.is_admin)).map(k => ({ k, n: MAIL_CATS[k] }));
}
function shape(env, user, m) {
  const g = user.google_sub ? cleanEmail(user.email) : '';
  const sends = String((m && m.sends) || '').split(',').map(Number).filter(x => x > nowS() - 86400);
  const last = sends.length ? Math.max(...sends) : 0;
  return {
    ready: !!mailTransport(env),
    email: (m && m.verified_at && m.email) || '',
    enabled: !!(m && m.enabled && m.email && m.verified_at),
    pending: (m && m.pending) || '',
    pending_at: (m && m.pending_at) || null,
    google_email: g,
    off: String((m && m.off) || '').split(',').filter(Boolean),
    cats: catsFor(user),
    /* 要另外勾選才寄的（預設不寄）：客服回覆、每週摘要 */
    opt_in: optInList(m),
    optins: Object.keys(MAIL_OPTIN).map(k => ({ k, n: MAIL_OPTIN[k] })),
    resend_in: last ? Math.max(0, last + SEND_GAP - nowS()) : 0,
    sends_left: Math.max(0, SEND_MAX - sends.length),
  };
}

/* /api/mail*。呼叫端（api.js）已經確認登入、Origin 檢查過了。 */
export async function handleMailApi(req, env, url, user, out, readJson) {
  const p = url.pathname, m = req.method, db = env.DB;
  await ensureMailSchema(db);
  const cur = await getPrefs(db, user.id);

  if (p === '/api/mail') {
    if (m !== 'GET') return out({ error: 'method_not_allowed' }, 405);
    return out({ mail: shape(env, user, cur) });
  }
  if (m !== 'POST') return out({ error: 'method_not_allowed' }, 405);
  const b = await readJson(req, 4096);
  if (b.bad || b.tooBig) return out({ error: 'bad_json' }, 400);
  const v = (b.value && typeof b.value === 'object') ? b.value : {};

  /* 設定（或更換）信箱 */
  if (p === '/api/mail/address') {
    if (!mailTransport(env)) return out({ error: 'mail_off', message: '站方目前沒有接寄信服務，暫時不能設定 Email 通知。' }, 503);
    const addr = cleanEmail(String(v.email || '').slice(0, 300));
    if (!addr) return out({ error: 'bad_email', message: 'Email 格式不對，請再檢查一次。' }, 400);
    const t = nowS();
    /* Google 登入的信箱 Google 已經驗證過，直接採用並開啟 */
    if (user.google_sub && cleanEmail(user.email) === addr) {
      await upsert(db, user.id, { email: addr, verified_at: t, pending: '', pending_at: null, enabled: 1,
        since: cur && cur.enabled && cur.email === addr ? (cur.since || t) : t, unsub_at: null });
      return out({ ok: true, verified: true, mail: shape(env, user, await getPrefs(db, user.id)) });
    }
    if (cur && cur.verified_at && cur.email === addr) {
      if (!cur.enabled) await upsert(db, user.id, { enabled: 1, since: t, pending: '', pending_at: null, unsub_at: null });
      return out({ ok: true, verified: true, mail: shape(env, user, await getPrefs(db, user.id)) });
    }
    const sends = String((cur && cur.sends) || '').split(',').map(Number).filter(x => x > t - 86400);
    const last = sends.length ? Math.max(...sends) : 0;
    if (last && t - last < SEND_GAP) return out({ error: 'too_soon', wait: SEND_GAP - (t - last), message: `剛寄過驗證信，請 ${SEND_GAP - (t - last)} 秒後再試。` }, 429);
    if (sends.length >= SEND_MAX) return out({ error: 'too_many', message: '今天寄出的驗證信太多了，請明天再試。' }, 429);
    if (await sentToday(db) >= dailyCap(env)) return out({ error: 'daily_cap', message: '站方今天的寄信額度已經用完，請明天再試。' }, 503);

    /* 先簽再寫入：SESSION_SECRET 沒設時簽章會丟錯，原本那時已經記了一次寄送、留下一個永遠驗證不了的 pending */
    const tok = await signMailToken(env, { p: 'v', u: user.id, m: addr, e: t + VERIFY_TTL });
    sends.push(t);
    await upsert(db, user.id, { pending: addr, pending_at: t, sends: sends.join(',') });
    const link = `${workerBase(env)}/mail/verify?t=${tok}`;
    const mail = renderVerify(env, link, addr, user.name);
    const r = await sendMail(env, { to: addr, subject: mail.subject, html: mail.html, text: mail.text });
    if (!r.ok) {
      return out({ error: 'send_failed', message: r.transient ? '寄信服務暫時忙碌，請稍後再試。' : '驗證信寄不出去，請確認地址是否正確。',
        mail: shape(env, user, await getPrefs(db, user.id)) }, r.transient ? 503 : 502);
    }
    return out({ ok: true, sent: true, mail: shape(env, user, await getPrefs(db, user.id)) });
  }

  /* 開關與分類 */
  if (p === '/api/mail/settings') {
    const fields = {};
    if (Array.isArray(v.off)) {
      fields.off = [...new Set(v.off.map(String).filter(k => MAIL_CATS[k]))].join(',');
    }
    if (Array.isArray(v.opt_in)) {
      fields.opt_in = Object.keys(MAIL_OPTIN).filter(k => v.opt_in.map(String).includes(k)).join(',');
    }
    if (v.enabled != null) {
      const on = !!v.enabled;
      if (on && !(cur && cur.email && cur.verified_at)) return out({ error: 'need_verify', message: '請先設定並驗證信箱。' }, 400);
      fields.enabled = on ? 1 : 0;
      if (on && !(cur && cur.enabled)) { fields.since = nowS(); fields.unsub_at = null; }
    }
    if (!Object.keys(fields).length) return out({ error: 'nothing_to_change' }, 400);
    await upsert(db, user.id, fields);
    return out({ ok: true, mail: shape(env, user, await getPrefs(db, user.id)) });
  }

  /* 移除信箱（連同等待驗證的） */
  if (p === '/api/mail/remove') {
    await upsert(db, user.id, { email: '', verified_at: null, pending: '', pending_at: null, enabled: 0 });
    return out({ ok: true, mail: shape(env, user, await getPrefs(db, user.id)) });
  }
  return out({ error: 'not_found' }, 404);
}

/* ---------- 免登入的兩個頁面 ---------- */

function page(title, msg, form, status) {
  const body = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="robots" content="noindex"><title>${esc(title)} · SEKAI 資源中心</title>
<style>
:root{--bg:#f2eee4;--card:#fffdf7;--ink:#2b2721;--mut:#857a68;--bd:#e2d9c7;--btn:#433c30;--btnfg:#fdfaf2}
@media (prefers-color-scheme:dark){:root{--bg:#16130f;--card:#201c17;--ink:#e8e2d6;--mut:#a09789;--bd:#35302a;--btn:#d8cdb6;--btnfg:#24201a}}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.8 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif}
main{max-width:480px;margin:48px auto;padding:0 16px}
.c{background:var(--card);border:1px solid var(--bd);border-radius:6px;padding:22px 24px}
.k{font-size:11px;letter-spacing:.16em;color:var(--mut);margin-bottom:10px}
h1{font-size:19px;margin:0 0 8px}p{margin:0 0 12px}
button{font:inherit;font-size:14px;padding:10px 20px;border:0;border-radius:4px;background:var(--btn);color:var(--btnfg);cursor:pointer}
a{color:var(--mut)}
</style></head><body><main><div class="c"><div class="k">PROJECT SEKAI 資源中心</div><h1>${esc(title)}</h1>${msg}${form || ''}</div></main></body></html>`;
  return new Response(body, {
    status: status || 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      /* 網址裡有 token：不帶 Referer、不准被嵌、表單只能送回自己 */
      'referrer-policy': 'no-referrer',
      'x-frame-options': 'DENY',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}
const back = (env) => `<p><a href="${esc(siteBase(env))}/app.html?page=account#ac-mail">回到提醒設定</a></p>`;
const formFor = (action, tok, label) =>
  `<form method="post" action="${esc(action)}"><input type="hidden" name="t" value="${esc(tok)}"><button type="submit">${esc(label)}</button></form>`;

async function tokenFrom(req, url) {
  let t = url.searchParams.get('t') || '';
  if (req.method === 'POST') {
    try {
      const f = await req.formData();
      if (f.get('t')) t = String(f.get('t'));
    } catch (e) { /* RFC 8058 的 POST body 只有 List-Unsubscribe=One-Click，token 在網址上 */ }
  }
  return t.slice(0, 2000);
}

export async function handleMailPublic(req, env, url) {
  const p = url.pathname;
  if (p !== '/mail/verify' && p !== '/mail/unsub') return null;
  if (req.method !== 'GET' && req.method !== 'POST') return page('不支援的請求', '<p>請直接點信裡的連結。</p>', '', 405);
  if (!env.DB || !env.SESSION_SECRET) return page('暫時無法處理', '<p>站方設定不完整，請稍後再試。</p>', '', 503);
  await ensureMailSchema(env.DB);
  const tok = await tokenFrom(req, url);

  if (p === '/mail/unsub') {
    const o = await verifyMailToken(env, tok, 'u');
    if (!o) return page('連結無效', '<p>這個取消連結不完整或已失效。也可以登入後到「我的帳號」關閉 Email 通知。</p>' + back(env), '', 400);
    if (req.method === 'GET') {
      return page('不再收到 Email 通知？', '<p>按下確認後，這個帳號就不會再收到任何通知信；站內通知與推播不受影響，之後也可以在「我的帳號」重新開啟。</p>',
        formFor(`${workerBase(env)}/mail/unsub`, tok, '確認，不再寄信給我'));
    }
    await env.DB.prepare('UPDATE mail_prefs SET enabled = 0, unsub_at = ?, updated_at = ? WHERE user_id = ?').bind(nowS(), nowS(), o.u).run();
    return page('已取消 Email 通知', '<p>之後不會再寄通知信給你。站內通知照常，想重新開啟可以到「我的帳號」。</p>' + back(env));
  }

  const o = await verifyMailToken(env, tok, 'v');
  if (!o || !cleanEmail(o.m)) return page('連結無效或已過期', '<p>驗證連結 24 小時內有效。請回到「我的帳號」重新寄一次驗證信。</p>' + back(env), '', 400);
  const cur = await env.DB.prepare('SELECT * FROM mail_prefs WHERE user_id = ?').bind(o.u).first();
  if (cur && cur.verified_at && cur.email === o.m && !cur.pending) {
    return page('信箱已經確認過了', `<p>${esc(o.m)} 已經是你的通知信箱。</p>` + back(env));
  }
  if (!cur || cur.pending !== o.m) {
    return page('連結已失效', '<p>這個信箱已經不是等待確認的地址（可能之後又換了另一個）。請回到「我的帳號」重新設定。</p>' + back(env), '', 400);
  }
  if (req.method === 'GET') {
    return page('確認通知信箱', `<p>要用 <b>${esc(o.m)}</b> 接收 SEKAI 資源中心的通知信嗎？</p>`,
      formFor(`${workerBase(env)}/mail/verify`, tok, '確認這個信箱'));
  }
  const t = nowS();
  await env.DB.prepare(`UPDATE mail_prefs SET email = ?, verified_at = ?, pending = '', pending_at = NULL, enabled = 1,
      since = ?, unsub_at = NULL, updated_at = ? WHERE user_id = ? AND pending = ?`).bind(o.m, t, t, t, o.u, o.m).run();
  return page('信箱已確認', `<p>之後的通知會寄到 <b>${esc(o.m)}</b>。可以在「我的帳號」調整要收哪些類別，或隨時關閉。</p>` + back(env));
}
