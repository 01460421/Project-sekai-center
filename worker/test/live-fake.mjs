/* live.js 測試用的假環境：WebSocket、Durable Object、可以照劇本回訊息的假 Google、可以快轉的時鐘。
   跟正式環境不一樣的地方：這裡的 WebSocket 是自己寫的，只有 live.js 用到的行為；沒有真的 workerd。 */
import { AiRelay } from '../src/relay.js';

export const flush = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

/* 時鐘：Date.now 停住不動，只有測試往前撥；每秒的計時器不自己跑，由測試呼叫 check() */
const realEvery = globalThis.setInterval; let now = Date.now();
Date.now = () => now;
globalThis.setInterval = (f, ms, ...a) => (ms === 1000 ? 0 : realEvery(f, ms, ...a));
export const clock = { add: s => { now += s * 1000; }, at: iso => { now = Date.parse(iso); } };

/* Node 的 Response 不收 101，也沒有 webSocket */
const R0 = globalThis.Response;
globalThis.Response = class extends R0 {
  constructor(body, init = {}) { super(body, init.status === 101 ? {} : init); if (init.status === 101) { Object.defineProperty(this, 'status', { value: 101 }); this.webSocket = init.webSocket; } }
};

export class Sock {
  constructor() { this.on = {}; this.got = []; this.q = []; this.ok = false; this.closed = null; this.peer = null; this.binaryType = 'blob'; }
  accept() { this.ok = true; const q = this.q; this.q = []; q.forEach(e => this.fire(...e)); }
  addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); }
  fire(t, e) { if (!this.ok) return void this.q.push([t, e]); if (t === 'message') this.got.push(e.data); (this.on[t] || []).forEach(f => f(e)); }
  send(d) { if (!this.ok || this.closed) throw new TypeError('not open'); const p = this.peer; queueMicrotask(() => { if (!p.closed || !p.closed.mine) p.fire('message', { data: typeof d === 'string' ? d : p.binaryType === 'arraybuffer' ? d : new Blob([d]) }); }); }
  close(code, reason) { if (this.closed) return; this.closed = { code, reason, mine: true }; const p = this.peer; queueMicrotask(() => { if (!p.closed) { p.closed = { code, reason }; p.fire('close', { code, reason }); } }); }
}
export const duo = () => { const a = new Sock(), b = new Sock(); a.peer = b; b.peer = a; return [a, b]; };
globalThis.WebSocketPair = class { constructor() { const [a, b] = duo(); this[0] = a; this[1] = b; } };

/* AI_RELAY：每個名字一個 AiRelay 實例 */
export function fakeRelay(env) {
  const all = new Map(), inst = n => { if (!all.has(n)) all.set(n, new AiRelay({ waitUntil(p) { ns.jobs.push(p); } }, env)); return all.get(n); };
  const ns = { all, inst, jobs: [], opts: [], idFromName: n => n, get: (n, o) => { ns.opts.push([n, o]); return { fetch: async (r, i) => inst(n).fetch(typeof r === 'string' ? new Request(r, i) : r) }; } };
  return ns;
}

/* 假 Google：conns 是每一條連線。mode：ok、hang（永遠連不上）、mute（連上但不回）、http（回狀態碼）、refuse（設定後就關）、slow（隔 ms 才連上） */
export function fakeGoogle() {
  const g = { mode: 'ok', conns: [], dials: [], status: 403, code: 1007, reason: '', ms: 0, onSay: null };
  g.dial = async (url, init) => {
    g.dials.push({ url, key: new Headers(init.headers).get('x-goog-api-key'), up: new Headers(init.headers).get('upgrade') });
    if (g.mode === 'hang') return new Promise(() => {});
    if (g.mode === 'throw') throw new Error('connect failed ' + url + '?key=' + g.dials[0].key);
    if (g.mode === 'http') return new Response('no', { status: g.status });
    if (g.mode === 'slow') await new Promise(r => setTimeout(r, g.ms));
    const [mine, theirs] = duo(), c = { ws: mine, got: [], audio: 0, setup: null }; g.conns.push(c);
    c.say = o => mine.send(g.bin ? new TextEncoder().encode(JSON.stringify(o)).buffer : JSON.stringify(o));
    mine.addEventListener('message', e => {
      const m = JSON.parse(e.data); c.got.push(m);
      if (m.setup) { c.setup = m.setup; if (g.mode === 'refuse') return mine.close(g.code, g.reason); if (g.mode !== 'mute') c.say({ setupComplete: {} }); }
      const r = m.realtimeInput; if (r && r.audio) c.audio += Buffer.from(r.audio.data, 'base64').length / 32000;
      if (r && r.text && g.onSay) g.onSay(c, r.text);
    });
    mine.accept();
    return { webSocket: theirs, status: 101 };
  };
  g.last = () => g.conns[g.conns.length - 1];
  return g;
}
export const pcm = (sec, rate = 24000) => ({ inlineData: { mimeType: `audio/pcm;rate=${rate}`, data: Buffer.alloc(Math.round(sec * rate) * 2, 7).toString('base64') } });
