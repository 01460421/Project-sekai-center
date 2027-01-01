/* 即時對話的聲音：麥克風 → 16 kHz 小段；收到的 24 kHz 小段 → 排隊播放；開口就先暫停。不碰連線、不碰畫面（那是 js/live.js）。
   - 聲音只在記憶體，不存檔。
   - 收音優先用 AudioWorklet，舊 iPad 沒有就用 ScriptProcessor。不指定取樣率（很多裝置不照做），自己先低通再降到 16 kHz。
   - 後端送來的聲音比播放快很多：只先排 0.4 秒進喇叭，其餘留在佇列，暫停與丟掉才會立刻生效。 */
const IN = 16000, OUT = 24000, CHUNK = 640, HEAD = 0.12, AHEAD = 0.4;   // 每段 40 毫秒；先存 0.12 秒再開始播

/* 任意取樣率 → 16 kHz。前後兩段接得上，不會每段交界都有一聲雜音 */
export function down(rate, emit) {
  const step = rate / IN, half = step > 1 ? Math.round(step * 12) : 0, tap = []; let sum = 0;
  for (let i = -half; i <= half; i++) { const c = 0.44 / step, x = i * 2 * Math.PI * c, w = half ? 0.54 + 0.46 * Math.cos(Math.PI * i / half) : 1, v = (i && half ? Math.sin(x) / (Math.PI * i) : half ? 2 * c : 1) * w; tap.push(v); sum += v; }
  for (let i = 0; i < tap.length; i++) tap[i] /= sum;
  let keep = new Float32Array(half), pos = half, out = new Int16Array(CHUNK), n = 0;
  return a => {
    const b = new Float32Array(keep.length + a.length); b.set(keep); b.set(a, keep.length);
    const at = i => { let s = 0; for (let k = 0; k < tap.length; k++) s += tap[k] * b[i - half + k]; return s; };
    for (; Math.floor(pos) + half + 1 < b.length; pos += step) {
      const i = Math.floor(pos), f = pos - i, v = Math.max(-1, Math.min(1, f > 1e-6 ? at(i) * (1 - f) + at(i + 1) * f : at(i)));
      out[n++] = Math.round(v * 32767); if (n === CHUNK) { emit(out.buffer); out = new Int16Array(CHUNK); n = 0; }
    }
    const cut = Math.max(0, Math.floor(pos) - half); keep = b.slice(cut); pos -= cut;
  };
}
const loud = r => Math.min(1, Math.pow(r * 6, 0.8));

/* ctx：使用者按下去的當下開好的 AudioContext（js/mic.js 的 prime）。
   o：{ vol 音量 0~1, onChunk(一段), onLevel(0~1), onIdle() 都播完了, onLost() 麥克風被收走, half() 播放時是不是不聽,
     off() 這次是不是已經不要了, onMic(關掉的方法) 麥克風一開就先交出去：後面還要等一下，這段時間按停止或切走也要立刻關 }
   失敗時丟出 DOMException，或 { tap: true }（瀏覽器要再按一次才給聲音） */
export async function openAudio(ctx, o) {
  if (!ctx) throw new Error('audio');
  /* 收音處理器先載，跟問權限同時進行：麥克風開了之後才不用等網路 */
  let mod = null; if (ctx.audioWorklet && window.AudioWorkletNode) { mod = ctx.audioWorklet.addModule('/js/liveworklet.js?v=5908171563'); mod.catch(() => {}); }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  let shut = false, src = null, node = null, sink = null, gain = null, meter = null, timer = 0;
  const stopMic = () => stream.getTracks().forEach(t => { t.onended = null; t.stop(); }), still = () => { if (o.off()) throw { off: true }; };
  try {
    still(); o.onMic(stopMic);
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(ok => setTimeout(ok, 1200))]); still();
    if (ctx.state !== 'running') throw { tap: true };
    src = ctx.createMediaStreamSource(stream);
    sink = ctx.createGain(); sink.gain.value = 0; sink.connect(ctx.destination);   // 沒接到輸出的處理器有的瀏覽器不會動
    if (mod) try {
      await Promise.race([mod, new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]);
      node = new AudioWorkletNode(ctx, 'live-mic'); node.port.onmessage = e => hear(e.data);
    } catch (e) { node = null; }
    still();
    if (!node) { node = ctx.createScriptProcessor(1024, 1, 1); node.onaudioprocess = e => hear(new Float32Array(e.inputBuffer.getChannelData(0))); }
    src.connect(node); node.connect(sink);
    gain = ctx.createGain(); gain.gain.value = o.vol; meter = ctx.createAnalyser(); meter.fftSize = 1024; gain.connect(meter); meter.connect(ctx.destination);
  } catch (e) { stopMic(); [src, node, sink].forEach(x => { if (x) try { x.disconnect(); } catch (y) {} }); throw e; }

  /* ---------- 收音 ---------- */
  let mic = 0, floor = 0.01, up = 0, calm = 0, barge = 0;
  const feed = down(ctx.sampleRate, b => { if (!shut) o.onChunk(b); });
  function hear(a) {
    if (shut) return; let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; mic = Math.sqrt(s / a.length);
    const ms = a.length / ctx.sampleRate * 1000;
    if (playing && !held && !o.half()) {
      /* 開口就停：播放時的底噪包含喇叭漏回來的聲音，要明顯比它大、連續 0.12 秒才算。開頭 0.3 秒先量底噪 */
      if (Date.now() - begun < 300) floor = Math.max(floor, mic);
      else if (mic > Math.max(0.02, floor * 2.5) && Date.now() > calm) { up += ms; if (up >= 120) { up = 0; hold('mic', true); barge = setTimeout(() => { calm = Date.now() + 1000; hold('mic', false); }, 700); } }   // 0.7 秒內後端沒說「被打斷」就是誤判，接著播
      else { up = 0; floor += (mic - floor) * (mic > floor ? 0.03 : 0.06); }
    } else if (!playing) { up = 0; floor = 0.01; }
    feed(a);
  }
  stream.getAudioTracks().forEach(t => { t.onended = () => { if (!shut) o.onLost(); }; });
  /* 來電、別的 App 搶走聲音：先試著接回來，接不回來就說清楚 */
  const state = () => { if (shut || ctx.state === 'running') return; ctx.resume().catch(() => {}); setTimeout(() => { if (!shut && ctx.state !== 'running') o.onLost(); }, 1500); };
  ctx.addEventListener('statechange', state);

  /* ---------- 播放 ---------- */
  let q = [], on = [], next = 0, playing = false, done = true, begun = 0, quiet = 0, held = 0; const why = {};
  const size = () => q.reduce((n, d) => n + d.length, 0);
  function pump() {
    const now = ctx.currentTime; on = on.filter(x => x.at + x.d.length / OUT > now);
    if (held) return;
    if (!playing) { if (!q.length || (!done && size() < HEAD * OUT)) return; playing = true; begun = Date.now(); next = 0; }
    while (q.length && next < now + AHEAD) {
      if (next < now) next = now + 0.02;
      const d = q.shift(), b = ctx.createBuffer(1, d.length, OUT), s = ctx.createBufferSource(); b.getChannelData(0).set(d); s.buffer = b; s.connect(gain); s.start(next); on.push({ s, d, at: next }); next += d.length / OUT;
    }
    if (!q.length && !on.length && done) { playing = false; quiet = Date.now(); o.onIdle(); }
  }
  /* 停下來；keep＝沒播完的放回佇列 */
  function freeze(keep) {
    const now = ctx.currentTime, rest = [];
    on.forEach(x => { try { x.s.stop(); x.s.disconnect(); } catch (e) {} const k = Math.max(0, Math.round((now - x.at) * OUT)); if (keep && k < x.d.length) rest.push(x.d.subarray(k)); });
    on = []; next = 0; q = keep ? rest.concat(q) : [];
  }
  function hold(k, v) { if (v) why[k] = 1; else delete why[k]; const n = Object.keys(why).length; if (n && !held) { held = n; freeze(true); } held = n; if (!n) pump(); }
  const buf = new Uint8Array(1024);
  timer = setInterval(() => {
    pump(); let v = mic;
    if (playing && !held) { meter.getByteTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) { const x = (buf[i] - 128) / 128; s += x * x; } v = Math.sqrt(s / buf.length); }
    o.onLevel(loud(v));
  }, 66);

  return {
    play(ab) {
      const a = new Int16Array(ab, 0, ab.byteLength >> 1); if (shut || !a.length) return;
      if (!playing && !q.length && a.length <= 2 && !a[0] && !a[a.length - 1]) return;   // 官方提醒：一輪開頭偶爾會有一小段全零
      const d = new Float32Array(a.length); for (let i = 0; i < a.length; i++) d[i] = a[i] / 32768;
      done = false; q.push(d); pump();
    },
    end() { done = true; pump(); },
    /* 丟掉還沒播的。回傳剛剛播了多久（毫秒），沒在播是 -1 */
    clear() { const n = playing ? Date.now() - begun : -1; clearTimeout(barge); delete why.mic; held = Object.keys(why).length; freeze(false); if (playing || !done) quiet = Date.now(); playing = false; done = true; return n; },
    hold(v) { hold('card', v); },
    get playing() { return playing || q.length > 0; },
    /* 正在出聲，或剛停、尾音還沒散 */
    get busy() { return playing || q.length > 0 || !done || Date.now() - quiet < 300; },
    close() {
      if (shut) return; shut = true; clearInterval(timer); clearTimeout(barge); freeze(false); stopMic(); ctx.removeEventListener('statechange', state);
      if (node.port) node.port.onmessage = null; else node.onaudioprocess = null;
      [src, node, sink, gain, meter].forEach(x => { try { x.disconnect(); } catch (e) {} });
    },
  };
}
