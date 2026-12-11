/* ---------- 練歌房：KTV 即時唱歌評分（js/karaoke.js 按「唱歌評分」才載入） ----------
   麥克風（你的聲音）與遊戲版音檔（原曲主唱）各自即時偵測音高，轉成 MIDI 半音比對，不分八度。
   - 你的聲音：麥克風 → 高通 70 Hz／低通 1.4 kHz → AnalyserNode → 每 30ms 取 2048 點 → 降取樣到約 16 kHz → YIN（80–1100 Hz）＋信心值 ≥0.6＋音量閘門（會跟著環境噪音調，最低 −52 dBFS）
   - 原曲主唱：跟去人聲共用同一個 MediaElementSource（karaoke.js 的 ensureGraph 留了一個分析用的 tap），左右聲道各接一個 AnalyserNode，不接喇叭、不影響播放。
     主唱多半在正中間：4096 點 FFT 後逐頻帶算中央 M=(L+R)/2 與兩側 S=(L−R)/2，|S|² 佔比大的頻帶壓掉（頻譜相減，等於「中央聲道再減掉 side」），
     只留 150–1600 Hz（帶通）→ 反 FFT → YIN（基頻 100–1100 Hz）；信心不夠或太小聲的幀當作「原曲這時沒在唱」。
     帶通上緣放到 1.6 kHz 是為了留住高音的第二諧波：同一首歌兩個演唱版本（編曲不同）抓出來的旋律，一致率從 1.1 kHz 的 71% 升到 81%。
   - 比對：差值折到 ±6 半音（不分八度）；你的每一幀延後 0.15 秒，跟前 0.3 秒～後 0.15 秒的原曲比、取最接近的
     （抵掉喇叭／耳機、麥克風的延遲與跟唱的反應時間）。
   - 計分單位是「音符」：原曲主唱連續有聲、又在某句歌詞時間內的一段（最長 0.36 秒、原曲音高跳超過 1.5 半音就切），一段一個判定：
     你有出聲的幀佔 25% 以上才算有唱，取誤差中位數 ≤0.5 半音 Perfect、≤1 Great、≤2 Good，其他（或沒唱）Miss。
   - 總分 = 70% 音準（Perfect 1、Great 0.85、Good 0.6、Miss 0 的平均）＋ 30% 參與度（有唱的音符比例）；S ≥ 90、A ≥ 80、B ≥ 65、C 其他。
   用法（js/karaoke.js）：
     const m = await import(...); const s = m.createScorer({ host, tr, ac, tap, audio, lineAt, song, onState, onRetry, onAgain });
     onAgain()：錯誤畫面的「再試一次」（重新要麥克風，不從頭播）；沒給就用 onRetry
     s.start(getUserMedia 的 promise)：開始（麥克風要在點擊當下請求，所以 promise 由 karaoke.js 在 click 裡先叫）
     s.stop(true) 結算（'auto'＝唱太短就不出成績直接收掉；false＝直接收掉）；s.reset() 換歌重算；s.dispose() 收掉（釋放麥克風、斷開節點）
     lineAt(t)：音檔第 t 秒在不在某句歌詞裡（null＝不在；沒有時間軸的歌詞回 { i: -1 } 當作都算）
     song()：{ title, ver, jackets: [封面網址…] }（分享圖用）
   卡頓對策（2026/12，iPad＋AirPods 回報「評分開啟時會卡頓」）：
   - iPhone／iPad 關掉 echoCancellation（會啟用系統的通話語音處理，音樂被壓小聲、可能斷斷續續；本來就建議戴耳機）
   - 麥克風是藍牙耳機（AirPods…）的：藍牙會從高音質（A2DP）切到通話模式（HFP）→ 改用裝置內建麥克風重開一次
   - 分析用 setTimeout 自己排程，單次耗時變長就自動降頻（30→40→60ms）；軌道 30fps、拿掉 shadowBlur、手機 DPR 上限 1.5、看不到就不畫 */

const IOS = typeof document !== 'undefined' && document.documentElement.classList.contains('os-ios');
/* 麥克風條件：iPhone／iPad 不開 echoCancellation（會切到通話用的語音處理：音樂變小聲、卡頓） */
export const micConstraints = ios => ({ echoCancellation: !ios, noiseSuppression: false, autoGainControl: false });
export const MIC = { audio: micConstraints(IOS) };
/* 藍牙耳機的麥克風（AirPods…）／裝置內建麥克風的名字 */
export const BT_RE = /airpods|bluetooth|藍牙|藍芽|beats|buds|headset|hands-?free|wireless|耳機|ワイヤレス|イヤホン/i;
export const BUILTIN_RE = /iphone|ipad|built-?in|內建|内蔵|internal|macbook|default/i;
/* 從裝置清單挑內建麥克風：名字像內建、而且不像藍牙 */
export const pickBuiltIn = devs => (devs || []).find(d => d && d.kind === 'audioinput' && d.deviceId && BUILTIN_RE.test(d.label || '') && !BT_RE.test(d.label || '')) || null;
export const hzToMidi = f => 69 + 12 * Math.log2(f / 440);
export const midiToHz = m => 440 * Math.pow(2, (m - 69) / 12);
/* 兩個音差幾個半音（不分八度）：折到 −6～+6 */
export const fold = d => { const x = ((d % 12) + 12) % 12; return x > 6 ? x - 12 : x; };
export const judgeOf = e => (e <= 0.5 ? 'perfect' : e <= 1 ? 'great' : e <= 2 ? 'good' : 'miss');
const WEIGHT = { perfect: 1, great: 0.85, good: 0.6, miss: 0 };
export const rankOf = s => (s >= 90 ? 'S' : s >= 80 ? 'A' : s >= 65 ? 'B' : 'C');
/* 總分：音準為主（70%），參與度（有跟著唱的音符比例）30% */
export const totalOf = c => {
  const n = c.perfect + c.great + c.good + c.miss; if (!n) return 0;
  const acc = (c.perfect * WEIGHT.perfect + c.great * WEIGHT.great + c.good * WEIGHT.good) / n;
  return Math.max(0, Math.min(100, 100 * (0.7 * acc + 0.3 * (c.sung / n))));
};

/* ---- YIN 基頻偵測：差分函數 → 累積平均正規化 → 第一個低於門檻的谷（再往下滑到谷底）→ 拋物線內插。
   回 { f: Hz, conf: 0～1（1 − 正規化差分，越接近 1 越像週期訊號）}；d 是重複使用的暫存陣列 ---- */
export function yin(x, n, sr, fmin, fmax, thr = 0.15, d = null) {
  const tMin = Math.max(2, Math.floor(sr / fmax)), tMax = Math.min(Math.ceil(sr / fmin), Math.floor(n / 2));
  if (tMax <= tMin + 2) return null;
  const W = n - tMax - 1;
  if (!d || d.length < tMax + 2) d = new Float32Array(tMax + 2);
  d[0] = 1; let run = 0;
  for (let tau = 1; tau <= tMax; tau++) {
    let s = 0;
    for (let j = 0; j < W; j++) { const v = x[j] - x[j + tau]; s += v * v; }
    run += s; d[tau] = run > 0 ? s * tau / run : 1;
  }
  let tau = -1;
  for (let t = tMin; t < tMax; t++) if (d[t] < thr) { while (t + 1 < tMax && d[t + 1] < d[t]) t++; tau = t; break; }
  if (tau < 0) { tau = tMin; for (let t = tMin + 1; t < tMax; t++) if (d[t] < d[tau]) tau = t; }
  let tt = tau;
  if (tau > 1 && tau < tMax) { const a = d[tau - 1], b = d[tau], c = d[tau + 1], den = a - 2 * b + c; if (den > 0) tt = tau + 0.5 * (a - c) / den; }
  return { f: sr / tt, conf: Math.max(0, Math.min(1, 1 - d[tau])) };
}

/* 原地 FFT（radix-2）；inv＝反轉換（含 1/N） */
function makeFFT(N) {
  const lev = Math.round(Math.log2(N)), rev = new Uint32Array(N), cs = new Float64Array(N / 2), sn = new Float64Array(N / 2);
  for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < lev; b++) r = (r << 1) | ((i >>> b) & 1); rev[i] = r; }
  for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = Math.sin(2 * Math.PI * i / N); }
  return (re, im, inv) => {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let i = 0; i < N; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j, b = a + half, wr = cs[k], wi = inv ? sn[k] : -sn[k];
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
    if (inv) for (let i = 0; i < N; i++) { re[i] /= N; im[i] /= N; }
  };
}
const decim = sr => Math.max(1, Math.round(sr / 16000));   // 降到約 16 kHz 再做 YIN（48k→16k、44.1k→14.7k），手機也算得動

/* ---- 你的聲音：一幀（已經過高通／低通）→ { midi, conf, rms, voiced } ---- */
export function makeMicTracker(sr) {
  const D = decim(sr), fs = sr / D, d = new Float32Array(512);
  let x = null, floor = 0.004;
  return buf => {
    const n = Math.floor(buf.length / D);
    if (!x || x.length !== n) x = new Float32Array(n);
    let e = 0;
    for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < D; k++) s += buf[i * D + k]; s /= D; x[i] = s; e += s * s; }
    const rms = Math.sqrt(e / n);
    // 環境噪音：安靜時往下追得快、有聲音時只很慢地往上（一直唱也不會把自己當噪音），閘門＝噪音的 2 倍，夾在 −52～−37 dBFS
    // （2026/12 調靈敏：原本 −46 dBFS 以下整個不算，手機離遠一點或小聲唱就收不到）
    floor = rms < floor ? floor * 0.8 + rms * 0.2 : floor * 0.9995 + rms * 0.0005;
    const gate = Math.min(0.014, Math.max(0.0025, floor * 2));
    if (rms < gate) return { midi: null, conf: 0, rms, voiced: false };
    const p = yin(x, n, fs, 80, 1100, 0.15, d);
    const ok = p && p.conf >= 0.6 && p.f >= 80 && p.f <= 1100;   // 信心 0.7→0.6：氣音、轉音、滑音也收得到（白噪音的信心遠低於 0.3，不會誤判）
    return { midi: ok ? hzToMidi(p.f) : null, conf: p ? p.conf : 0, rms, voiced: !!ok };
  };
}

/* ---- 原曲主唱：左右聲道各一幀（4096 點）→ 中央聲道頻譜相減＋150–1600 Hz 帶通 → YIN ---- */
export function makeRefTracker(sr, N = 4096) {
  /* 反 FFT 只需要 1.6 kHz 以下的頻帶：直接做 N/R 點的小反 FFT，出來就是降取樣後的訊號（R＝4：48k→12k、44.1k→11k），
     比整段 4096 點反轉換再降取樣省下大半運算，YIN 的點數也少一半（iPad 上評分卡頓的對策之一） */
  let R = 1; while (sr / (R * 2) >= 11000 && R < 8) R *= 2;
  const M = N / R, fs = sr / R, fft = makeFFT(N), ifft = makeFFT(M), q = M / 4, n = M / 2;
  const hann = new Float64Array(N); for (let i = 0; i < N; i++) hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
  const re = new Float64Array(N), im = new Float64Array(N), yr = new Float64Array(M), yi = new Float64Array(M);
  const x = new Float32Array(n), d = new Float32Array(512);
  const kLo = Math.ceil(150 * N / sr), kHi = Math.floor(1600 * N / sr), EDGE = 3, ALPHA = 1.4;
  return (L, Rt) => {
    let eL = 0, eR = 0;
    for (let i = 0; i < N; i++) { eL += L[i] * L[i]; eR += Rt[i] * Rt[i]; }
    if (eR < 1e-9 && eL > 1e-7) Rt = L;   // 單聲道音檔（分離器第二聲道是靜音）：整首都當中央
    for (let i = 0; i < N; i++) { re[i] = L[i] * hann[i]; im[i] = Rt[i] * hann[i]; }
    yr.fill(0); yi.fill(0);
    fft(re, im, false);   // 一次 FFT 同時算左右：z = L + iR
    let eBand = 0, eKeep = 0;
    for (let k = kLo; k <= kHi; k++) {
      const ar = re[k], ai = im[k], br = re[N - k], bi = -im[N - k];   // Z[k] 與 conj(Z[N−k])
      const Lr = (ar + br) / 2, Li = (ai + bi) / 2, Rr = (ai - bi) / 2, Ri = -(ar - br) / 2;
      const Mr = (Lr + Rr) / 2, Mi = (Li + Ri) / 2, Sr = (Lr - Rr) / 2, Si = (Li - Ri) / 2;
      const m2 = Mr * Mr + Mi * Mi, s2 = Sr * Sr + Si * Si;
      let w = m2 > 1e-14 ? Math.max(0, 1 - ALPHA * s2 / m2) : 0;
      const edge = Math.min(k - kLo + 1, kHi - k + 1); if (edge < EDGE) w *= edge / EDGE;   // 頻帶邊緣淡出，不要切得太硬
      eBand += m2 + s2; eKeep += w * w * m2;
      yr[k] = w * Mr; yi[k] = w * Mi; yr[M - k] = w * Mr; yi[M - k] = -w * Mi;
    }
    ifft(yr, yi, true);
    // 只用中間一半（窗函數 ≥ 0.5 的地方），除回窗函數還原振幅（小反 FFT 的 1/M 換回 1/N：再除 R）
    let e = 0;
    for (let i = 0; i < n; i++) { const j = q + i, v = yr[j] / R / hann[j * R]; x[i] = v; e += v * v; }
    const rms = Math.sqrt(e / n), share = eBand > 0 ? eKeep / eBand : 0;
    if (rms < 0.004 || share < 0.12) return { midi: null, conf: 0, rms, share, voiced: false };
    const p = yin(x, n, fs, 100, 1100, 0.2, d);
    const ok = p && p.conf >= 0.8 && p.f >= 100 && p.f <= 1100;
    return { midi: ok ? hzToMidi(p.f) : null, conf: p ? p.conf : 0, rms, share, voiced: !!ok };
  };
}

const CSS = `
.ktv{display:flex;flex-direction:column;gap:8px}
.ktv[hidden],.kr-ktv[hidden]{display:none}
.ktv-track{position:relative;height:112px;border-radius:var(--r-lg,16px);overflow:hidden;background:linear-gradient(180deg,#141a33,#0b1020);box-shadow:0 6px 18px rgba(10,16,32,.18);color:#fff}
.ktv-track canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.ktv-score{position:absolute;right:10px;top:6px;font:800 22px/1 var(--font-num,var(--font-mono,ui-monospace,monospace));text-shadow:0 2px 8px rgba(0,0,0,.6);pointer-events:none}
.ktv-score small{font-size:11px;font-weight:700;opacity:.7;margin-left:2px}
.ktv-pb{position:absolute;left:10px;top:8px;font:700 11px/1.2 var(--font-num,var(--font-mono,ui-monospace,monospace));color:#fff;opacity:.75;text-shadow:0 1px 4px rgba(0,0,0,.6);pointer-events:none}
.ktv-best{margin-top:6px;font-size:12.5px;font-weight:700;color:var(--text-2)}
.ktv-best.new{color:#e2a400}
.ktv-combo{position:absolute;left:10px;top:7px;font-weight:800;font-size:12px;letter-spacing:.04em;color:#ffd84d;text-shadow:0 2px 8px rgba(0,0,0,.6);pointer-events:none}
.ktv-combo b{font-size:20px;margin-right:3px;font-family:var(--font-num,var(--font-mono,ui-monospace,monospace))}
.ktv-pop{position:absolute;top:30px;left:78%;transform:translateX(-50%);font-weight:900;font-size:17px;font-style:italic;letter-spacing:.03em;white-space:nowrap;pointer-events:none;opacity:0;text-shadow:0 2px 10px rgba(0,0,0,.65)}
.ktv-pop.go{animation:ktvPop .7s ease-out}
.ktv-pop.perfect{color:#ffe36b}.ktv-pop.great{color:#7ee8f4}.ktv-pop.good{color:#9dffa8}.ktv-pop.miss{color:#c4c9da}
.ktv-msg{position:absolute;left:12px;bottom:8px;right:12px;font-size:12px;opacity:.75;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ktv-bar{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;font-size:12px;color:var(--text-3)}
.ktv-bar .ktv-hint{flex:1;min-width:0}
.ktv-lv{width:56px;height:6px;border-radius:3px;background:var(--card-2,rgba(0,0,0,.08));overflow:hidden;flex:none}
.ktv-lv i{display:block;height:100%;width:0;background:linear-gradient(90deg,#1fbf75,#ffd84d 70%,#ff5c8a);transition:width .08s linear}
.ktv-btn{min-height:36px;padding:0 14px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--text-2);font-weight:700;font-size:12px;font-family:inherit;cursor:pointer}
.ktv-btn.pri{background:var(--accent-solid,#0b8fa3);border-color:transparent;color:#fff}
.ktv-btn:disabled{opacity:.5;cursor:default}
.ktv-err{padding:14px;border:1px solid var(--border);border-radius:var(--r-lg,16px);background:var(--card);font-size:13px;line-height:1.7;color:var(--text-2);display:flex;flex-direction:column;gap:10px;align-items:flex-start}
.ktv-err b{color:var(--ink);font-size:14px}
.ktv-err ol{margin:0;padding-left:1.4em;display:flex;flex-direction:column;gap:4px}
.ktv-err .ktv-why{font-size:11px;color:var(--text-3)}
.ktv-btn svg{width:13px;height:13px;vertical-align:-2px;margin-right:4px}
.ktv-res{display:flex;flex-direction:column;gap:12px;padding:14px;border:1px solid var(--border);border-radius:var(--r-lg,16px);background:var(--card)}
.ktv-top{display:flex;align-items:center;gap:14px;min-width:0}
.ktv-rank{flex:none;width:68px;height:68px;border-radius:18px;display:grid;place-items:center;font:900 40px/1 var(--font-num,var(--font-mono,ui-monospace,monospace));color:#fff;background:linear-gradient(135deg,#8b6cff,#ff5c8a);box-shadow:0 8px 20px rgba(139,108,255,.35)}
.ktv-rank.r-S{background:linear-gradient(135deg,#ffb800,#ff5c8a)}.ktv-rank.r-A{background:linear-gradient(135deg,#ff5c8a,#8b6cff)}
.ktv-rank.r-B{background:linear-gradient(135deg,#3d8bff,#0bb5a8)}.ktv-rank.r-C{background:linear-gradient(135deg,#7a8094,#4a5168)}
.ktv-sum{min-width:0;flex:1}
.ktv-total{font:800 34px/1.05 var(--font-num,var(--font-mono,ui-monospace,monospace));color:var(--ink)}
.ktv-total small{font-size:14px;font-weight:700;color:var(--text-3);margin-left:4px;font-family:inherit}
.ktv-cmt{margin-top:4px;font-size:13px;color:var(--text-2);line-height:1.5}
.ktv-song{font-size:12px;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ktv-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(78px,1fr));gap:6px}
.ktv-stats div{padding:7px 8px;border-radius:10px;background:var(--card-2,rgba(0,0,0,.04));text-align:center;min-width:0}
.ktv-stats b{display:block;font:800 17px/1.2 var(--font-num,var(--font-mono,ui-monospace,monospace));color:var(--ink)}
.ktv-stats span{display:block;font-size:11px;color:var(--text-3);font-weight:700}
.ktv-acts{display:flex;flex-wrap:wrap;gap:8px}
.ktv-prev{max-width:min(240px,100%);border-radius:12px;border:1px solid var(--border);display:block}
.ktv-prev[hidden]{display:none}
@keyframes ktvPop{0%{opacity:0;transform:translate(-50%,6px) scale(.8)}18%{opacity:1;transform:translate(-50%,0) scale(1.12)}70%{opacity:1;transform:translate(-50%,-4px) scale(1)}100%{opacity:0;transform:translate(-50%,-10px) scale(1)}}
@media (max-width:560px){.ktv-track{height:96px}.ktv-score{font-size:19px}.ktv-pop{font-size:15px;top:26px}.ktv-rank{width:58px;height:58px;font-size:34px}.ktv-total{font-size:29px}}
@media (prefers-reduced-motion:reduce){.ktv-pop.go{animation:none;opacity:1}}`;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LABEL = { perfect: 'Perfect', great: 'Great', good: 'Good', miss: 'Miss' };
const HOP = 0.03, DELAY = 0.15, WIN_BACK = 0.3, KEEP = 7;
/* 分析間隔：單次 frame() 的耗時（指數平均）超過就放慢；降頻後音符的判斷改用秒數，不靠幀數 */
export const hopFor = (cost, cur) => cost > 9 ? 0.06 : cost > 5 ? Math.max(cur, 0.04) : cost < 2.5 ? HOP : cur;
const DRAW_MS = 33;   // 軌道最多 30fps
const median = a => { const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };

/* iPhone／iPad 接著 AirPods 時，網頁開麥克風預設用耳機上的麥克風 → 藍牙切到通話模式（HFP），音樂變差、斷斷續續。
   拿到權限之後才看得到裝置名字：現在用的是藍牙麥克風、清單裡又有內建麥克風，就指定內建的重開一次（不會再跳權限）。
   回 { s: 要用的串流, switched: 換成的裝置名, bt: 還是藍牙（沒有內建可換） } */
export async function preferBuiltIn(s, md = typeof navigator !== 'undefined' ? navigator.mediaDevices : null) {
  try {
    const t = s.getAudioTracks()[0]; if (!t || !md || !md.enumerateDevices) return { s };
    const devs = await md.enumerateDevices(), set = (t.getSettings && t.getSettings()) || {};
    const curDev = devs.find(d => d.kind === 'audioinput' && d.deviceId && d.deviceId === set.deviceId);
    const label = t.label || (curDev && curDev.label) || '';
    if (!BT_RE.test(label)) return { s };
    const bi = pickBuiltIn(devs);
    if (!bi) return { s, bt: true };
    const s2 = await md.getUserMedia({ audio: Object.assign(micConstraints(IOS), { deviceId: { exact: bi.deviceId } }) });
    try { s.getTracks().forEach(x => x.stop()); } catch (e) {}
    return { s: s2, switched: bi.label };
  } catch (e) { return { s }; }
}

/* 歷史最佳分數：每首歌（曲目 id＋演唱版本）各留最高的一次，存在這台瀏覽器（localStorage sekai-ktv-best） */
const BK = 'sekai-ktv-best';
const bestAll = () => { try { const v = JSON.parse(localStorage.getItem(BK) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } };
const bestKey = s => s && (s.id || s.title) ? (s.id || s.title) + '|' + (s.ver || '') : '';
export function bestOf(s) { const k = bestKey(s); return k ? bestAll()[k] || null : null; }
export function bestSave(s, r) {
  const k = bestKey(s); if (!k) return { prev: null, isNew: false };
  const all = bestAll(), prev = all[k] || null, isNew = !prev || r.score > prev.score;
  if (isNew) { all[k] = { score: r.score, rank: r.rank, at: Date.now() }; try { localStorage.setItem(BK, JSON.stringify(all)); } catch (e) {} }
  return { prev, isNew };
}
export function createScorer(o) {
  const tr = o.tr || (x => x), host = o.host, ac = o.ac, audio = o.audio;
  if (!document.getElementById('ktv-css')) { const st = document.createElement('style'); st.id = 'ktv-css'; st.textContent = CSS; document.head.appendChild(st); }
  let on = false, disposed = false, stream = null, nodes = [], timer = 0, raf = 0, tok = 0, hop = HOP, cost = 0, lastDraw = 0, visible = true, io = null;
  let anL = null, anR = null, anM = null, bufL = null, bufR = null, bufM = null, refT = null, micT = null;
  let frames = [], note = null, cnt = null, combo = 0, maxCombo = 0, lastT = null, cY = 67, lvl = 0, shareP = null, shareUrl = '';
  const resetStats = () => { frames = []; note = null; cnt = { perfect: 0, great: 0, good: 0, miss: 0, sung: 0 }; combo = 0; maxCombo = 0; lastT = null; };
  resetStats();

  /* ---- 畫面 ---- */
  let els = {};
  const show = html => { host.innerHTML = html; host.hidden = false; };
  const close = () => { host.hidden = true; host.innerHTML = ''; els = {}; if (shareUrl) { URL.revokeObjectURL(shareUrl); shareUrl = ''; } };
  const renderTrack = () => {
    show(`<div class="ktv">
      <div class="ktv-track"><canvas aria-hidden="true"></canvas>
        <div class="ktv-combo"></div><div class="ktv-score" aria-live="off">0<small>${esc(tr('分'))}</small></div>${(() => { const b = bestOf(o.song ? o.song() : null); return b ? `<div class="ktv-pb">${esc(tr('最佳 {0}').replace('{0}', b.score))}</div>` : ''; })()}
        <div class="ktv-pop" aria-hidden="true"></div><div class="ktv-msg"></div></div>
      <div class="ktv-bar"><span class="ktv-lv" title="${esc(tr('麥克風音量'))}"><i></i></span><span class="ktv-hint">${esc(tr('建議戴耳機，不然麥克風會收到喇叭的聲音'))}</span>
        <button type="button" class="ktv-btn" data-k="stop">${esc(tr('結束並結算'))}</button></div></div>`);
    els = { cv: host.querySelector('canvas'), score: host.querySelector('.ktv-score'), combo: host.querySelector('.ktv-combo'), pop: host.querySelector('.ktv-pop'),
      msg: host.querySelector('.ktv-msg'), lv: host.querySelector('.ktv-lv i') };
  };
  const msg = t => { t = t || ''; if (els.msg && els.msg._t !== t) { els.msg._t = t; els.msg.textContent = t; } };
  const hint = t => { const h = host.querySelector('.ktv-hint'); if (h) h.textContent = t; };
  /* text：一句話；或 { t: 標題, s: [步驟…], acts: ['again'（再試一次）, 'report'（回報問題，站上的 [data-report] 委派）], why: 錯誤名稱（給回報用） } */
  const showErr = text => {
    const x = typeof text === 'string' ? { t: text } : text, acts = x.acts || [];
    show(`<div class="ktv-err" role="alert"><div>${x.s ? '<b>' + esc(x.t) + '</b>' : esc(x.t)}</div>${x.s && x.s.length ? '<ol>' + x.s.map(v => '<li>' + esc(v) + '</li>').join('') + '</ol>' : ''}${x.why ? `<div class="ktv-why">${esc(tr('錯誤代碼'))}：${esc(x.why)}</div>` : ''}
      <div class="ktv-acts">${acts.includes('again') ? `<button type="button" class="ktv-btn pri" data-k="again">${esc(tr('再試一次'))}</button>` : ''}${acts.includes('report') ? `<button type="button" class="ktv-btn" data-report="ktv"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4h11l-1.5 4L16 12H5"/></svg>${esc(tr('回報問題'))}</button>` : ''}<button type="button" class="ktv-btn" data-k="close">${esc(tr('關閉'))}</button></div></div>`);
  };
  host.addEventListener('click', e => {
    const b = e.target.closest('[data-k]'); if (!b || b.disabled) return;
    const k = b.dataset.k;
    if (k === 'stop') api.stop(true);
    else if (k === 'close') { if (on) api.stop(false); close(); }
    else if (k === 'retry') { if (o.onRetry) o.onRetry(); }
    else if (k === 'again') { close(); if (o.onAgain) o.onAgain(); else if (o.onRetry) o.onRetry(); }
    else if (k === 'share') doShare(b);
  });
  let popT = 0;
  const pop = j => {
    const p = els.pop; if (!p) return;
    p.textContent = LABEL[j]; p.className = 'ktv-pop ' + j; void p.offsetWidth; p.classList.add('go');
    clearTimeout(popT); popT = setTimeout(() => { if (els.pop === p) p.classList.remove('go'); }, 720);
  };
  const updHud = () => {
    const sc = Math.round(totalOf(cnt)), cb = combo >= 3 ? combo : 0;
    if (els.score && els.score._v !== sc) { els.score._v = sc; els.score.innerHTML = sc + `<small>${esc(tr('分'))}</small>`; }
    if (els.combo && els.combo._v !== cb) { els.combo._v = cb; els.combo.innerHTML = cb ? `<b>${cb}</b>Combo` : ''; }
  };

  /* ---- 音高軌道（canvas）：原曲旋律＝淡色短條（在歌詞時間內、會計分的比較亮），你的音高＝亮色線＋目前位置的圓點 ---- */
  let cw = 0, ch = 0;
  const draw = () => {
    const cv = els.cv; if (!cv || !cv.isConnected) return;
    const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(IOS || matchMedia('(pointer:coarse)').matches ? 1.5 : 2, window.devicePixelRatio || 1);   // 手機／平板 1.5 倍就夠清楚，少畫一半像素
    if (!W || !H) return;
    if (W !== cw || H !== ch) { cw = W; ch = H; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const now = lastT == null ? (audio.currentTime || 0) : lastT, xNow = Math.round(W * 0.78), pps = xNow / (W < 520 ? 3.5 : 5);
    const RANGE = 11, top = 26, bot = H - 8, yOf = m => (top + bot) / 2 - (m - cY) * (bot - top) / (2 * RANGE);
    // 參考線：每 3 個半音一條（C 比較亮）
    for (let m = Math.ceil(cY - RANGE); m <= cY + RANGE; m++) {
      if (m % 3) continue;
      g.fillStyle = m % 12 === 0 ? 'rgba(255,255,255,.11)' : 'rgba(255,255,255,.05)'; g.fillRect(0, Math.round(yOf(m)), W, 1);
    }
    g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(xNow, 0, 1.5, H);
    const bw = Math.max(2, hop * pps + 0.8);
    for (const f of frames) {
      if (f.rd == null) continue;
      const x = xNow - (now - f.t) * pps; if (x < -bw || x > W) continue;
      g.fillStyle = f.sc ? 'rgba(126,232,244,.5)' : 'rgba(255,255,255,.16)';
      g.fillRect(x - bw / 2, yOf(f.rd) - 3, bw, 6);
    }
    // 你的音高：粉紅線；唱準（誤差 ≤1 半音）的地方換成金色
    g.lineCap = 'round'; g.lineJoin = 'round';
    const line = (pick, color, w) => {
      g.strokeStyle = color; g.lineWidth = w; g.beginPath(); let pen = false, pt = -1;
      for (const f of frames) {
        const ok = f.ud != null && pick(f), x = xNow - (now - f.t) * pps;
        if (!ok || x < -4) { pen = false; continue; }
        const y = yOf(f.ud);
        if (pen && f.t - pt < 0.08) g.lineTo(x, y); else g.moveTo(x, y);
        pen = true; pt = f.t;
      }
      g.stroke();
    };
    line(() => true, '#ff5c8a', 2.5);
    line(f => f.err != null && f.err <= 1, '#ffd84d', 3);
    const last = frames[frames.length - 1];
    if (last && last.ud != null && now - last.t < 0.12) {
      // 光暈不用 shadowBlur（iOS 的 canvas 陰影很貴，會掉幀）：先畫一圈半透明的大圓
      const y = yOf(last.ud); g.fillStyle = 'rgba(255,92,138,.35)'; g.beginPath(); g.arc(xNow, y, 9, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(xNow, y, 5, 0, Math.PI * 2); g.fill();
    }
  };
  /* 重畫最多 30fps；軌道捲出畫面或分頁在背景就不畫 */
  const loop = ts => {
    if (!on || disposed) return;
    raf = requestAnimationFrame(loop);
    if (!visible || document.hidden || ts - lastDraw < DRAW_MS - 2) return;
    lastDraw = ts; draw();
    const w = Math.round(lvl * 20) * 5;   // 音量條 5% 一格，沒變就不寫 DOM
    if (els.lv && els.lv._w !== w) { els.lv._w = w; els.lv.style.width = w + '%'; }
  };

  /* ---- 判定：一個音符一個判定 ---- */
  const closeNote = () => {
    const nt = note; note = null;
    if (!nt || nt.n < 2 || nt.last - nt.t0 < 0.09) return;   // 不到 0.1 秒的碎片不算
    const sung = nt.errs.length / nt.n >= 0.25, j = sung ? judgeOf(median(nt.errs)) : 'miss';   // 有出聲的幀 35%→25% 就算有唱（換氣、咬字的空檔不會整個音符算 Miss）
    cnt[j]++; if (sung) cnt.sung++;
    if (j === 'miss') combo = 0; else { combo++; if (combo > maxCombo) maxCombo = combo; pop(j); }
    updHud();
  };
  /* 延後 DELAY 秒評估你的這一幀：跟附近（前 0.3 秒～後 0.15 秒）原曲有聲的幀比，取最接近的差值 */
  const evalFrame = (f, i) => {
    f.done = true;
    if (f.me != null) {
      let best = null;
      for (let k = i; k >= 0 && frames[k].t >= f.t - WIN_BACK; k--) { const r = frames[k].ref; if (r != null) { const e = Math.abs(fold(f.me - r)); if (best == null || e < best) best = e; } }
      for (let k = i + 1; k < frames.length && frames[k].t <= f.t + DELAY; k++) { const r = frames[k].ref; if (r != null) { const e = Math.abs(fold(f.me - r)); if (best == null || e < best) best = e; } }
      f.err = best;
    }
    if (f.sc) {
      if (note && f.t - note.t0 >= 0.1 && Math.abs(f.ref - median(note.refs)) > 1.5) closeNote();
      if (!note) note = { t0: f.t, n: 0, errs: [], refs: [], last: f.t };
      note.n++; note.refs.push(f.ref); note.last = f.t;
      if (f.err != null) note.errs.push(f.err);
      if (f.t - note.t0 >= 0.36) closeNote();   // 一個音符最長 0.5→0.36 秒：判定跳出來更快、長音也會分段給回饋
    } else if (note && f.t - note.last > Math.max(0.09, hop * 1.6)) closeNote();
  };
  /* 分析迴圈：setTimeout 自己排（不會像 setInterval 在忙的時候疊起來），量每次耗時，太久就放慢 */
  const tick = () => {
    if (!on || disposed) return;
    const t0 = performance.now();
    try { frame(); } catch (e) {}
    const ms = performance.now() - t0;
    cost = cost ? cost * 0.9 + ms * 0.1 : ms;
    hop = hopFor(cost, hop);
    timer = setTimeout(tick, Math.max(10, hop * 1000 - ms));
  };
  const frame = () => {
    anM.getFloatTimeDomainData(bufM);
    const mic = micT(bufM);
    lvl = Math.min(1, Math.max(0, (20 * Math.log10(mic.rms + 1e-9) + 60) / 50));   // −60～−10 dBFS 對到 0～1
    const t = audio.currentTime || 0, playing = !audio.paused && !audio.ended && audio.readyState >= 2;
    if (!playing) { msg(audio.ended ? '' : tr('按播放開始唱')); lastT = t; return; }
    if (ac.state !== 'running') { ac.resume().catch(() => {}); }
    msg('');
    if (lastT != null && (t < lastT - 0.25 || t > lastT + 1.2)) { closeNote(); frames = []; }   // 拖了進度（或 A–B 跳回）：軌道重來，正在算的音符丟掉
    lastT = t;
    anL.getFloatTimeDomainData(bufL); anR.getFloatTimeDomainData(bufR);
    const ref = refT(bufL, bufR), inLine = !!(o.lineAt && o.lineAt(t));
    // 顯示用的音高：原曲沿用前一幀的八度（偵測偶爾跳八度不要上下亂跳）；你的音高折到原曲附近（不分八度）
    let prev = null; for (let k = frames.length - 1; k >= 0 && frames[k].t > t - 0.3; k--) if (frames[k].rd != null) { prev = frames[k]; break; }
    const rd = ref.midi == null ? null : prev ? prev.rd + fold(ref.midi - prev.rd) : cY + fold(ref.midi - cY);
    let ud = null;
    if (mic.midi != null) {
      const near = rd != null ? rd : prev ? prev.rd : null;
      if (near != null) ud = near + fold(mic.midi - near);
      else { let pu = null; for (let k = frames.length - 1; k >= 0 && frames[k].t > t - 0.2; k--) if (frames[k].ud != null) { pu = frames[k].ud; break; } ud = pu != null ? pu + fold(mic.midi - pu) : cY + fold(mic.midi - cY); }
    }
    if (rd != null) cY += (rd - cY) * 0.04; else if (ud != null) cY += (ud - cY) * 0.02;
    frames.push({ t, ref: ref.midi, me: mic.midi, rd, ud, sc: ref.midi != null && inLine, err: null, done: false });
    for (let i = 0; i < frames.length; i++) { const f = frames[i]; if (!f.done && f.t <= t - DELAY) evalFrame(f, i); }
    while (frames.length && frames[0].t < t - KEEP) frames.shift();
    if (typeof window.__ktvTap === 'function') try { window.__ktvTap({ t, ref: ref.midi, me: mic.midi, conf: ref.conf, inLine }); } catch (e) {}   // 測試用掛勾（沒設就不動）
  };

  /* ---- 結算 ---- */
  const COMMENT = { S: '完美！這首你就是主唱', A: '很穩！再練幾次就能衝 S', B: '不錯喔，音準再抓緊一點會更好', C: '多聽幾遍原曲、跟著哼，會越唱越準' };
  let result = null;
  const bestHtml = r => {
    if (!r.best) return '';
    const p = r.best.prev, d = p ? new Date(p.at) : null, when = d ? (d.getMonth() + 1) + '/' + d.getDate() : '';
    if (r.best.isNew) return `<div class="ktv-best new">${esc(p ? tr('新紀錄！之前最佳 {0} 分（{1}）').replace('{0}', p.score).replace('{1}', when) : tr('第一次唱這首，已記下最佳分數'))}</div>`;
    return `<div class="ktv-best">${esc(tr('歷史最佳 {0} 分（{1}，{2}）').replace('{0}', p.score).replace('{1}', p.rank).replace('{2}', when))}</div>`;
  };
  const renderResult = () => {
    const r = result, s = o.song ? o.song() : {};
    const n = r.c.perfect + r.c.great + r.c.good + r.c.miss, part = n ? Math.round(100 * r.c.sung / n) : 0;
    const cmt = part < 35 ? tr('大部分時間沒聽到你的聲音：麥克風靠近一點、大聲唱出來') : tr(COMMENT[r.rank]);
    show(`<div class="ktv-res" role="region" aria-label="${esc(tr('唱歌評分結果'))}">
      <div class="ktv-top"><div class="ktv-rank r-${r.rank}" aria-label="${esc(tr('評級'))} ${r.rank}">${r.rank}</div>
        <div class="ktv-sum"><div class="ktv-song">${esc(s.title || '')}${s.ver ? ' · ' + esc(s.ver) : ''}</div><div class="ktv-total">${r.score}<small>${esc(tr('分'))}</small></div><div class="ktv-cmt">${esc(cmt)}</div>${bestHtml(r)}</div></div>
      <div class="ktv-stats">
        <div><b>${r.c.perfect}</b><span>Perfect</span></div><div><b>${r.c.great}</b><span>Great</span></div><div><b>${r.c.good}</b><span>Good</span></div><div><b>${r.c.miss}</b><span>Miss</span></div>
        <div><b>${r.maxCombo}</b><span>${esc(tr('最高連擊'))}</span></div><div><b>${part}%</b><span>${esc(tr('參與度'))}</span></div></div>
      <div class="ktv-acts"><button type="button" class="ktv-btn pri" data-k="share">${esc(tr('產生分享圖'))}</button><button type="button" class="ktv-btn" data-k="retry">${esc(tr('再唱一次'))}</button><button type="button" class="ktv-btn" data-k="close">${esc(tr('關閉'))}</button></div>
      <img class="ktv-prev" alt="${esc(tr('分享圖預覽'))}" hidden>
    </div>`);
    shareP = makeShare(r, s, cmt).catch(() => null);   // 先在背景畫好：按分享時不用等，iPhone 的分享面板才叫得出來（要在點擊當下）
  };

  /* ---- 分享圖（1080×1350）：封面、曲名、分數、評級、判定次數 ---- */
  const loadImg = urls => new Promise(res => {
    const list = (urls || []).filter(Boolean).slice();
    const next = () => {
      const u = list.shift(); if (!u) { res(null); return; }
      const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer'; im.decoding = 'async';
      im.onload = () => res(im); im.onerror = next; im.src = u;
    };
    next();
  });
  const makeShare = async (r, s, cmt) => {
    const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), FF = 'system-ui,-apple-system,"PingFang TC","Hiragino Sans","Noto Sans TC","Noto Sans JP","Microsoft JhengHei",sans-serif';
    const jk = await loadImg(s.jackets);
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#1b1640'); bg.addColorStop(0.55, '#0e1430'); bg.addColorStop(1, '#2a1238');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    if (jk) { g.save(); g.globalAlpha = 0.28; try { g.filter = 'blur(40px)'; } catch (e) {} g.drawImage(jk, -160, -160, W + 320, W + 320); g.restore();
      const sh = g.createLinearGradient(0, 0, 0, H); sh.addColorStop(0, 'rgba(14,20,48,.2)'); sh.addColorStop(0.6, 'rgba(14,20,48,.85)'); sh.addColorStop(1, 'rgba(14,20,48,.96)'); g.fillStyle = sh; g.fillRect(0, 0, W, H); }
    const rr = (x, y, w, h, rad) => { g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + h, rad); g.arcTo(x + w, y + h, x, y + h, rad); g.arcTo(x, y + h, x, y, rad); g.arcTo(x, y, x + w, y, rad); g.closePath(); };
    const fit = (text, max, size, weight) => { let t = String(text || ''); g.font = `${weight} ${size}px ${FF}`; if (g.measureText(t).width <= max) return t; while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; };
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillStyle = 'rgba(255,255,255,.75)'; g.font = `700 34px ${FF}`; g.fillText(tr('練歌房・唱歌評分'), W / 2, 92);
    const J = 440, jx = (W - J) / 2, jy = 130;
    g.save(); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 40; g.shadowOffsetY = 16; rr(jx, jy, J, J, 36); g.fillStyle = '#222a4a'; g.fill(); g.restore();
    if (jk) { g.save(); rr(jx, jy, J, J, 36); g.clip(); g.drawImage(jk, jx, jy, J, J); g.restore(); }
    g.fillStyle = '#fff'; g.fillText(fit(s.title, W - 140, 56, 800), W / 2, jy + J + 92);
    if (s.ver) { g.fillStyle = 'rgba(255,255,255,.65)'; g.fillText(fit(s.ver, W - 160, 32, 600), W / 2, jy + J + 142); }
    // 評級＋分數
    const ry = jy + J + 200, RC = { S: ['#ffb800', '#ff5c8a'], A: ['#ff5c8a', '#8b6cff'], B: ['#3d8bff', '#0bb5a8'], C: ['#7a8094', '#4a5168'] }[r.rank];
    g.font = `900 170px ${FF}`; const sw = g.measureText(String(r.score)).width; g.font = `700 44px ${FF}`; const uw = g.measureText(tr('分')).width;
    const rx = Math.round((W - (200 + 50 + sw + 12 + uw)) / 2), sx = rx + 250;   // 評級方塊＋分數整組置中
    const rg = g.createLinearGradient(rx, ry, rx + 200, ry + 200); rg.addColorStop(0, RC[0]); rg.addColorStop(1, RC[1]);
    g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 30; rr(rx, ry, 200, 200, 44); g.fillStyle = rg; g.fill(); g.restore();
    g.fillStyle = '#fff'; g.font = `900 150px ${FF}`; g.fillText(r.rank, rx + 100, ry + 155);
    g.textAlign = 'left'; g.font = `900 170px ${FF}`; g.fillText(String(r.score), sx, ry + 158);
    g.font = `700 44px ${FF}`; g.fillStyle = 'rgba(255,255,255,.7)'; g.fillText(tr('分'), sx + sw + 12, ry + 156);
    g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(fit(cmt, W - 160, 34, 600), W / 2, ry + 270);
    // 判定次數
    const st = [['Perfect', r.c.perfect, '#ffe36b'], ['Great', r.c.great, '#7ee8f4'], ['Good', r.c.good, '#9dffa8'], ['Miss', r.c.miss, '#c4c9da'], [tr('最高連擊'), r.maxCombo, '#ffffff']];
    const cw0 = (W - 120) / st.length, sy = ry + 320;
    st.forEach(([k, v, c], i) => { const cx = 60 + cw0 * i + cw0 / 2;
      g.fillStyle = 'rgba(255,255,255,.08)'; rr(cx - cw0 / 2 + 8, sy, cw0 - 16, 120, 22); g.fill();
      g.fillStyle = c; g.font = `800 50px ${FF}`; g.fillText(String(v), cx, sy + 62); g.fillStyle = 'rgba(255,255,255,.65)'; g.font = `700 24px ${FF}`; g.fillText(k, cx, sy + 98); });
    const d = new Date(), ds = d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `600 26px ${FF}`; g.fillText(tr('SEKAI 資源中心') + ' · ' + ds, W / 2, H - 46);
    const blob = await new Promise((res, rej) => { try { cv.toBlob(b => (b ? res(b) : rej(new Error('blob'))), 'image/png'); } catch (e) { rej(e); } });   // 封面跨網域載不到（canvas 被污染）時會丟錯：那就重畫一張沒有封面的
    return blob;
  };
  const fileName = () => 'sekai-ktv-' + Date.now() + '.png';
  const download = blob => {
    const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = fileName(); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  };
  const preview = blob => {
    const im = host.querySelector('.ktv-prev'); if (!im) return;
    if (shareUrl) URL.revokeObjectURL(shareUrl);
    shareUrl = URL.createObjectURL(blob); im.src = shareUrl; im.hidden = false;
  };
  const doShare = async b => {
    let blob = null;
    if (shareP) { const ready = await Promise.race([shareP, new Promise(r => setTimeout(() => r(undefined), 0))]); blob = ready || null; if (ready === undefined) { b.disabled = true; blob = await shareP; b.disabled = false; } }
    if (!blob && result) { const s = o.song ? Object.assign({}, o.song(), { jackets: [] }) : {}; try { blob = await makeShare(result, s, ''); } catch (e) { blob = null; } }   // 有封面的畫不出來：不放封面再畫一次
    if (!blob) { msg(tr('分享圖產生失敗')); return; }
    preview(blob);
    const file = typeof File === 'function' ? new File([blob], fileName(), { type: 'image/png' }) : null;
    if (file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: tr('練歌房・唱歌評分') }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }   // 使用者自己關掉分享面板：不要再下載
    }
    download(blob);
  };

  /* ---- 開始／停止 ---- */
  const unlink = () => {
    nodes.forEach(n => { try { n.disconnect(); } catch (e) {} }); nodes = [];
    try { if (o.tap) o.tap.disconnect(); } catch (e) {}   // tap 只接分析，整個斷掉不影響播放
    if (stream) { try { stream.getTracks().forEach(t => t.stop()); } catch (e) {} stream = null; }
    anL = anR = anM = null;
  };
  /* 麥克風開不起來：依真正原因給處理方法（權限被拒／被網站權限政策擋／App 內建瀏覽器／不是 HTTPS／找不到裝置／被占用…），
     權限被拒再分 iPhone／Android／電腦各自去哪裡打開。權限狀態用 Permissions API 查（查不到就當作不知道） */
  const errText = async e => {
    const n = (e && e.name) || '', m = String((e && e.message) || ''), ua = navigator.userAgent || '';
    const os = IOS ? 'ios' : /Android/i.test(ua) ? 'android' : 'desktop', mac = /Macintosh|Mac OS X/.test(ua) && os === 'desktop';
    const inApp = /\bLine\/|FBAN|FBAV|Instagram|MicroMessenger|KAKAOTALK|Threads|Twitter|; wv\)/i.test(ua);
    const why = n ? n + (m ? '：' + m.slice(0, 80) : '') : m.slice(0, 80);
    let policy = false, framed = false, perm = '';
    try { const fp = document.permissionsPolicy || document.featurePolicy; policy = !!(fp && fp.allowsFeature && !fp.allowsFeature('microphone')); } catch (er) {}
    try { framed = window.top !== window.self; } catch (er) { framed = true; }
    if (/^(NotAllowedError|SecurityError|PermissionDeniedError)$/.test(n)) { try { perm = (await navigator.permissions.query({ name: 'microphone' })).state || ''; } catch (er) {} }
    const R = (t, s, acts) => ({ t, s, acts, why });
    if (typeof isSecureContext === 'boolean' && !isSecureContext) return R(tr('麥克風只能在安全連線（https://）下使用'), [tr('請改用 https:// 開頭的本站網址開啟，再按一次「唱歌評分」。')], ['report']);
    if (/^(NotAllowedError|SecurityError|PermissionDeniedError)$/.test(n) || !n) {
      if (policy) return R(tr('網站的權限設定擋下了麥克風，不是你的裝置或瀏覽器的問題'), [tr('這是網站設定（Permissions-Policy）的問題，請按「回報問題」告訴我們，我們會盡快修正。')], ['report']);
      if (framed) return R(tr('本站被嵌在別的網頁裡，麥克風被擋下'), [tr('請直接開啟本站網址（不要從別的網頁裡開），再按一次「唱歌評分」。')], ['report']);
      if (inApp) return R(tr('App 內建的瀏覽器（LINE、Instagram、Facebook…）不讓網頁用麥克風'), [tr('點右上角的選單，選「用預設瀏覽器開啟」或「在 Safari／Chrome 開啟」。'), tr('在 Safari／Chrome 打開本站後，再按一次「唱歌評分」。')], []);
    }
    if (/^(NotAllowedError|PermissionDeniedError)$/.test(n) || (n === 'SecurityError' && perm === 'denied')) {
      const sys = /system/i.test(m);   // Chrome：作業系統層級沒給瀏覽器麥克風權限（Permission denied by system）
      if (sys && os === 'desktop') return R(tr('電腦的系統設定沒有讓瀏覽器使用麥克風'), mac
        ? [tr('打開「系統設定」→「隱私權與安全性」→「麥克風」，把你用的瀏覽器打開。'), tr('完全結束瀏覽器再重新打開，回到這頁按一次「唱歌評分」。')]
        : [tr('打開 Windows「設定」→「隱私權與安全性」→「麥克風」，打開「麥克風存取」和「讓應用程式存取您的麥克風」。'), tr('重新打開瀏覽器，回到這頁按一次「唱歌評分」。')], ['again']);
      if (perm === 'prompt' && !sys) return R(tr('剛剛沒有允許麥克風'), [tr('再按一次「唱歌評分」，跳出詢問時選「允許」。'), tr('評分只在你的裝置上即時比對音高，不會錄音、也不會上傳。')], ['again']);
      const steps = os === 'ios' ? [
        tr('Safari：點網址列左邊的「大小」圖示（aA）→「網站設定」→「麥克風」改成「允許」。'),
        tr('或到 iPhone／iPad 的「設定」→「App」→「Safari」→「麥克風」改成「詢問」或「允許」（iOS 17 以前是「設定」→「Safari」）。用 Chrome 的話是「設定」→「Chrome」→ 打開「麥克風」。'),
        tr('回到這頁重新整理，再按一次「唱歌評分」。'),
      ] : os === 'android' ? [
        tr('Chrome：點網址列左邊的圖示（調整圖示或鎖頭）→「權限」→「麥克風」改成「允許」。'),
        tr('還是不行的話：手機「設定」→「應用程式」→「Chrome」→「權限」→「麥克風」改成「使用應用程式時允許」。'),
        tr('回到這頁重新整理，再按一次「唱歌評分」。'),
      ] : [
        tr('Chrome／Edge：點網址列左邊的圖示（調整圖示或鎖頭）→「網站設定」或「權限」→「麥克風」改成「允許」。'),
        mac ? tr('Mac 的 Safari：選單列「Safari」→「設定」→「網站」→「麥克風」，把本站改成「允許」。') : tr('Firefox：點網址列左邊的權限圖示，把「使用麥克風」的封鎖拿掉。'),
        tr('重新整理這頁，再按一次「唱歌評分」。'),
      ];
      return R(tr('麥克風權限被拒絕了，沒辦法評分'), steps, ['again']);
    }
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError') return R(tr('找不到麥克風'), os === 'desktop'
      ? [tr('接上麥克風或有麥克風的耳機。'), tr('確認系統有選到輸入裝置：Windows「設定」→「系統」→「音效」→「輸入」；Mac「系統設定」→「聲音」→「輸入」。'), tr('接好之後按「再試一次」。')]
      : [tr('拔掉再插回耳機，或拔掉耳機改用手機內建的麥克風。'), tr('接好之後按「再試一次」。')], ['again', 'report']);
    if (n === 'NotReadableError' || n === 'TrackStartError') return R(tr('麥克風被別的程式占用，或暫時開不起來'), [
      tr('結束通話、視訊會議（LINE、Discord、Meet、Teams…）或其他正在錄音的 App。'),
      tr('關掉其他也在用麥克風的分頁。'),
      os === 'desktop' ? tr('拔掉再插回麥克風／耳機，然後按「再試一次」。') : tr('還是不行就重新開啟瀏覽器，然後按「再試一次」。'),
    ], ['again', 'report']);
    if (n === 'OverconstrainedError' || n === 'ConstraintNotSatisfiedError') return R(tr('這支麥克風不支援評分需要的設定'), [tr('換一支麥克風或耳麥，然後按「再試一次」。')], ['again', 'report']);
    if (n === 'AbortError') return R(tr('麥克風啟動被中斷了'), [tr('按「再試一次」。如果剛好有來電或切換了耳機，等它結束再試。')], ['again', 'report']);
    if (inApp) return R(tr('App 內建的瀏覽器（LINE、Instagram、Facebook…）不讓網頁用麥克風'), [tr('點右上角的選單，選「用預設瀏覽器開啟」或「在 Safari／Chrome 開啟」。'), tr('在 Safari／Chrome 打開本站後，再按一次「唱歌評分」。')], []);
    if (n === 'NotSupportedError' || n === 'TypeError') return R(tr('這個瀏覽器不能使用麥克風'), [tr('請改用最新版的 Safari、Chrome、Edge 或 Firefox。'), os === 'ios' ? tr('iPhone／iPad 要 iOS 14.3 以上；請到「設定」→「一般」→「軟體更新」更新系統。') : tr('瀏覽器太舊的話，先更新到最新版。')], ['report']);
    return R(tr('麥克風開不起來'), [tr('等一下按「再試一次」。'), tr('一直不行的話請按「回報問題」，我們會附上錯誤代碼幫你查。')], ['again', 'report']);
  };
  const api = {
    get on() { return on; },
    async start(micP) {
      if (disposed) return false;
      if (on) api.stop(false);
      const my = ++tok;
      resetStats(); result = null; shareP = null; renderTrack(); msg(tr('等待麥克風權限…')); updHud();
      let s;
      try { s = await (micP || (navigator.mediaDevices && navigator.mediaDevices.getUserMedia ? navigator.mediaDevices.getUserMedia(MIC) : Promise.reject(Object.assign(new Error('no gum'), { name: 'NotSupportedError' })))); }
      catch (e) {
        if (my === tok && !disposed) { if (o.onState) o.onState(false); let x; try { x = await errText(e); } catch (er) { x = tr('麥克風開不起來，等一下再試一次。'); } if (my === tok && !disposed) showErr(x); }
        return false;
      }
      if (my !== tok || disposed) { try { s.getTracks().forEach(t => t.stop()); } catch (e) {} return false; }
      const sw = await preferBuiltIn(s);
      if (my !== tok || disposed) { try { sw.s.getTracks().forEach(t => t.stop()); } catch (e) {} return false; }
      s = sw.s;
      if (sw.switched) hint(tr('藍牙耳機的麥克風會讓音質變差、斷斷續續，已改用裝置內建的麥克風'));
      else if (sw.bt) hint(tr('正在用藍牙耳機的麥克風：音樂可能變差或斷斷續續，建議改用有線耳機'));
      try {
        stream = s;
        const sink = ac.createGain(); sink.gain.value = 0; sink.connect(ac.destination);   // 分析節點接一個靜音的出口：保證每個瀏覽器都會持續處理（不會出聲）
        const mic = ac.createMediaStreamSource(s), hp = ac.createBiquadFilter(), lp = ac.createBiquadFilter();
        hp.type = 'highpass'; hp.frequency.value = 70; lp.type = 'lowpass'; lp.frequency.value = 1400;
        anM = ac.createAnalyser(); anM.fftSize = 2048;
        mic.connect(hp); hp.connect(lp); lp.connect(anM); anM.connect(sink);
        const sp = ac.createChannelSplitter(2); anL = ac.createAnalyser(); anR = ac.createAnalyser(); anL.fftSize = anR.fftSize = 4096;
        o.tap.connect(sp); sp.connect(anL, 0); sp.connect(anR, 1); anL.connect(sink); anR.connect(sink);
        nodes = [sink, mic, hp, lp, anM, sp, anL, anR];
        bufM = new Float32Array(2048); bufL = new Float32Array(4096); bufR = new Float32Array(4096);
        micT = makeMicTracker(ac.sampleRate); refT = makeRefTracker(ac.sampleRate, 4096);
      } catch (e) { unlink(); showErr(tr('這個瀏覽器不支援即時評分')); if (o.onState) o.onState(false); return false; }
      // 開麥克風後硬體取樣率可能跟著變（iOS 常見）：跟 AudioContext 不一樣時，暫停再恢復一次讓輸出重新對上（不一樣的話記在 console，方便實機查）
      try {
        const tsr = (s.getAudioTracks()[0].getSettings() || {}).sampleRate;
        if (tsr && Math.abs(tsr - ac.sampleRate) > 1) { console.info('[ktv] 麥克風 ' + tsr + ' Hz／AudioContext ' + ac.sampleRate + ' Hz'); if (IOS && ac.state === 'running') ac.suspend().then(() => ac.resume()).catch(() => {}); }
      } catch (e) {}
      if (ac.state !== 'running') ac.resume().catch(() => {});
      on = true; msg(''); hop = HOP; cost = 0; lastDraw = 0;
      clearTimeout(timer); timer = setTimeout(tick, HOP * 1000); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
      try { io = new IntersectionObserver(es => { visible = es.some(x => x.isIntersecting); }); io.observe(els.cv); } catch (e) { visible = true; }
      if (o.onState) o.onState(true);
      return true;
    },
    /* 結算：showResult＝true 時唱夠 8 個音符才出成績，不夠就說明「太短不計分」；'auto'＝不夠就直接收掉（使用者自己關評分）；false＝直接收掉 */
    stop(showResult) {
      tok++;
      const was = on;
      on = false; clearTimeout(timer); cancelAnimationFrame(raf); if (io) { io.disconnect(); io = null; } visible = true;
      if (was) { for (let i = 0; i < frames.length; i++) if (!frames[i].done) evalFrame(frames[i], i); closeNote(); }
      unlink();
      if (o.onState && was) o.onState(false);
      const n = cnt.perfect + cnt.great + cnt.good + cnt.miss;
      if (showResult && was && n >= 8) {
        const score = Math.round(totalOf(cnt));
        result = { score, rank: rankOf(score), c: Object.assign({}, cnt), maxCombo };
        try { result.best = bestSave(o.song ? o.song() : null, result); } catch (e) {}
        renderResult();
      } else if (showResult === true && was) showErr(tr('唱的時間太短，這次不計分。播放歌曲、跟著歌詞唱，唱完或按「結束並結算」就會出成績。'));
      else close();
    },
    /* 換歌：成績歸零，麥克風繼續開著 */
    reset() { resetStats(); updHud(); if (!on) close(); },
    dispose() { if (disposed) return; api.stop(false); disposed = true; clearTimeout(popT); close(); },
  };
  return api;
}
