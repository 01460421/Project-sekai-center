/* 即時對話的收音處理器（js/liveaudio.js 載）：只把麥克風的聲音湊成一小段交出去，不做別的。 */
registerProcessor('live-mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(1024); this.n = 0; }
  process(ins) {
    const c = ins[0] && ins[0][0]; if (!c) return true;
    for (let i = 0; i < c.length; i++) { this.b[this.n++] = c[i]; if (this.n === this.b.length) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(1024); this.n = 0; } }
    return true;
  }
});
