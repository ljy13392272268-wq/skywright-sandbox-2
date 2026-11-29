// 全部音效都是 WebAudio 合成的，没有外部音频文件。
// 首次用户手势之后才建 AudioContext，避免浏览器拦截。

export function createSfx() {
  const sfx = {
    ctx: null,
    muted: false,
    ensure() {
      if (!this.ctx) {
        try {
          this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        } catch {
          this.ctx = null;
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },
    tone(freq, dur, type, vol, slideTo) {
      const ctx = this.ensure();
      if (!ctx || this.muted) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      gain.gain.setValueAtTime(vol, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    },
    noise(dur, vol, low) {
      const ctx = this.ensure();
      if (!ctx || this.muted) return;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = low || 1200;
      const gain = ctx.createGain();
      gain.gain.value = vol;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    },
    crack() { this.noise(0.09, 0.25, 2400); },
    thud() { this.tone(90, 0.12, 'sine', 0.3, 45); },
    pop() { this.tone(520, 0.08, 'triangle', 0.2, 900); },
    boom() { this.noise(0.5, 0.5, 500); this.tone(60, 0.4, 'sine', 0.4, 30); },
    splash() { this.noise(0.25, 0.18, 900); },
    click() { this.tone(880, 0.04, 'square', 0.08); },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.22, 'triangle', 0.22), i * 110);
      });
    },
  };
  return sfx;
}
