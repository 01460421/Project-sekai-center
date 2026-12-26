/* ---------- AI 中繼：呼叫 Claude／Gemini 一律從美國西岸送出 ----------
   Worker 在離使用者最近的機房執行。台灣的連線有時會被分到香港機房，而 Anthropic 與 Google 的 AI API 都不對香港開放：
   Claude 回 403 forbidden、Gemini 回 400（使用者地區不支援），而且 0～2 秒就被拒。後台看到的情況正是如此：
   使用者按下的「遊戲版／對齊／翻譯」全失敗，同一時間排程跑的（在別的機房）全成功。
   解法：開一個 Durable Object 當中繼，建立時指定在北美西部（locationHint: 'wnam'），之後永遠住在那裡；
   AI 請求交給它代打，出口就固定在美國，跟使用者從哪裡連線無關。中繼本身出錯（不是逾時）就退回直接打。
   只轉發這兩個主機，其他網址照常直接抓；測試注入的假 fetch 不經過中繼。 */
const HOSTS = new Set(['api.anthropic.com', 'generativelanguage.googleapis.com']);
const DROP = ['x-relay-to', 'host', 'cf-connecting-ip', 'x-forwarded-for', 'x-real-ip', 'cf-ray', 'cf-ipcountry', 'cf-visitor', 'cdn-loop', 'cf-worker'];

export class AiRelay {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async fetch(req) {
    let u; try { u = new URL(req.headers.get('x-relay-to') || ''); } catch (e) { return new Response('bad target', { status: 400 }); }
    if (u.protocol !== 'https:' || !HOSTS.has(u.hostname)) return new Response('host not allowed', { status: 403 });
    const h = new Headers(req.headers); DROP.forEach(k => h.delete(k));
    const r = await fetch(u.toString(), { method: req.method, headers: h, body: /^(GET|HEAD)$/.test(req.method) ? undefined : req.body });
    const out = new Response(r.body, r);
    if (r.status === 403) out.headers.set('x-relay-at', await whereAmI());
    try { out.headers.set('x-relay-colo', String((req.cf && req.cf.colo) || '')); } catch (e) {}
    return out;
  }
}

/* 傳回一個跟 fetch 一樣用法的函式：AI 主機走中繼，其他直接抓 */
export function aiFetch(env, base) {
  const f = base || fetch;
  if (!env || !env.AI_RELAY || (base && base !== fetch)) return f;
  return (url, init = {}) => {
    let host = ''; try { host = new URL(String(url)).hostname; } catch (e) {}
    if (!HOSTS.has(host)) return f(url, init);
    let stub; try { stub = env.AI_RELAY.get(env.AI_RELAY.idFromName('ai-us'), { locationHint: 'wnam' }); } catch (e) { return f(url, init); }
    const h = new Headers(init.headers || {}); h.set('x-relay-to', String(url));
    return stub.fetch('https://relay/', { method: init.method || 'GET', headers: h, body: init.body, signal: init.signal })
      .catch(e => { if ((e && e.name === 'AbortError') || (init.signal && init.signal.aborted)) throw e; return f(url, init); });
  };
}

/* 給 PRO SEK“AI” 的對話物件（HiChat）用：先直接打，被 403 擋下才改走中繼。
   HiChat 建立時也指定北美西部，但 locationHint 只是盡量：有些對話還是落在香港，而且物件不會搬家，那段對話就每一則都 403。
   大多數對話本來就在美國，直接打比較快，也不會把所有串流都壓在同一個中繼上。mem.far 記住這個物件要走中繼，下一次不再白打。
   中繼也被擋（它自己沒落在美國）就換下一個；403 是在讀內容之前就拒絕，不計費，重送沒有副作用。 */
const FAR = [['ai-us', 'wnam'], ['ai-us-east', 'enam'], ['ai-us-2', 'wnam'], ['ai-us-east-2', 'enam'], ['ai-eu', 'weur']];
/* 這個物件實際在哪個機房（例如 HKG/HK）。只有被擋時才查，給排錯用 */
async function whereAmI() {
  try { const x = await (await fetch('https://www.cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(3000) })).text(), g = k => ((new RegExp('^' + k + '=(\\w{1,8})', 'm')).exec(x) || [])[1] || '?'; return g('colo') + '/' + g('loc'); }
  catch (e) { return '?'; }
}
/* mem.trail：這次請求經過哪些路、各自的結果（只有路名、狀態碼、機房，沒有內容） */
export async function aiNear(env, mem, url, init = {}) {
  let r = null; const trail = mem.trail = [];
  const drop = x => { if (x && x.body) x.body.cancel().catch(() => {}); };
  if (!mem.far) {
    r = await fetch(url, init); if (r.status !== 403 || !env.AI_RELAY) return r;
    if (!mem.at) mem.at = await whereAmI();
    trail.push('direct:403:' + mem.at);
  }
  for (const [name, locationHint] of mem.far ? [mem.far, ...FAR.filter(x => x[0] !== mem.far[0])] : FAR) {
    const h = new Headers(init.headers || {}); h.set('x-relay-to', String(url));
    let q; try { q = await env.AI_RELAY.get(env.AI_RELAY.idFromName(name), { locationHint }).fetch('https://relay/', { method: init.method || 'GET', headers: h, body: init.body, signal: init.signal }); }
    catch (e) { if ((e && e.name === 'AbortError') || (init.signal && init.signal.aborted)) throw e; trail.push(name + ':' + ((e && e.name) || 'error')); continue; }
    if (q.status !== 403) { if (trail.length) trail.push(name + ':' + q.status); mem.far = [name, locationHint]; drop(r); return q; }
    trail.push(name + ':403:' + (q.headers.get('x-relay-at') || '?')); drop(r); r = q;
  }
  mem.far = null;
  return r || fetch(url, init);
}
