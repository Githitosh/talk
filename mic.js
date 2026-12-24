// マイクの音を約30ミリ秒ずつまとめて、画面側に渡す
registerProcessor("mic", class extends AudioWorkletProcessor {
  constructor() { super(); this.size = Math.round(sampleRate * 0.03); this.buf = new Float32Array(this.size); this.n = 0; }
  process([input]) {
    const x = input[0];
    if (x) for (let i = 0; i < x.length; i++) {
      this.buf[this.n++] = x[i];
      if (this.n === this.size) { this.port.postMessage(this.buf); this.buf = new Float32Array(this.size); this.n = 0; }
    }
    return true;
  }
});
