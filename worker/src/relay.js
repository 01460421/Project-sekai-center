/* ---------- AI 中繼：呼叫 Claude／Gemini 一律從美國西岸送出 ----------
   Worker 在離使用者最近的機房執行。台灣的連線有時會被分到香港機房，而 Anthropic 與 Google 的 AI API 都不對香港開放：
   Claude 回 403 forbidden、Gemini 回 400（使用者地區不支援），而且 0～2 秒就被拒。後台看到的情況正是如此：
   使用者按下的「遊戲版／對齊／翻譯」全失敗，同一時間排程跑的（在別的機房）全成功。
   解法：開一個 Durable Object 當中繼，建立時指定在北美西部（locationHint: 'wnam'），之後永遠住在那裡；
   AI 請求交給它代打，出口就固定在美國，跟使用者從哪裡連線無關。中繼本身出錯（不是逾時）就退回直接打。
   只轉發這兩個主機，其他網址照常直接抓；測試注入的假 fetch 不經過中繼。 */
import { liveRelay } from './live.js';

const HOSTS = new Set(['api.anthropic.com', 'generativelanguage.googleapis.com']);
const DROP = ['x-relay-to', 'host', 'cf-connecting-ip', 'x-forwarded-for', 'x-real-ip', 'cf-ray', 'cf-ipcountry', 'cf-visitor', 'cdn-loop', 'cf-worker'];

export class AiRelay {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async fetch(req) {
    if (new URL(req.url).hostname === 'live') return liveRelay(this, req);   // 即時對話：每個人一個實例（名字 live1:…），網址只有本站的 Worker 組得出來
    let u; try { u = new URL(req.headers.get('x-relay-to') || ''); } catch (e) { return new Response('bad target', { status: 400 }); }
    if (u.protocol !== 'https:' || !HOSTS.has(u.hostname)) return new Response('host not allowed', { status: 403 });
    const h = new Headers(req.headers); DROP.forEach(k => h.delete(k));
    const r = await fetch(u.toString(), { method: req.method, headers: h, body: /^(GET|HEAD)$/.test(req.method) ? undefined : req.body });
    const out = new Response(r.body, r);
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
