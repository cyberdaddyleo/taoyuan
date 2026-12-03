// 声音：古筝拨弦（五声音阶）、木鱼、雷火
export class Audio {
  constructor() {
    this.ctx = null; this.on = true; this.music = false; this.last = 0; this.mt = 0; this.step = 0;
    this.scale = [146.83, 164.81, 185.0, 220.0, 246.94, 293.66, 329.63, 369.99, 440.0, 493.88, 587.33];
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      const len = this.ctx.sampleRate * 2.2;
      const buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
      this.rev = this.ctx.createConvolver(); this.rev.buffer = buf;
      this.revG = this.ctx.createGain(); this.revG.gain.value = 0.35;
      this.rev.connect(this.revG); this.revG.connect(this.master);
      this.master.connect(this.ctx.destination);
    } catch (e) { this.ctx = null; }
  }
  ok() { return this.ctx && this.on; }
  pluck(f, vol, when) {
    if (!this.ok()) return;
    const t = this.ctx.currentTime + (when || 0);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol || 0.28, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 1.8);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(4200, t); lp.frequency.exponentialRampToValueAtTime(900, t + 1.2);
    g.connect(lp); lp.connect(this.master); lp.connect(this.rev);
    for (const [m, a] of [[1, 1], [2, 0.42], [3, 0.18], [4.02, 0.08]]) {
      const o = this.ctx.createOscillator();
      o.type = m === 1 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f * m * 1.012, t);
      o.frequency.exponentialRampToValueAtTime(f * m, t + 0.08);
      const og = this.ctx.createGain(); og.gain.value = a;
      o.connect(og); og.connect(g);
      o.start(t); o.stop(t + 2);
    }
  }
  place(kind) {
    if (!this.ok()) return;
    const now = this.ctx.currentTime;
    if (now - this.last < 0.045) return;
    this.last = now;
    const base = kind === 'big' ? 0 : kind === 'small' ? 5 : 2;
    const f = this.scale[Math.min(this.scale.length - 1, base + Math.floor(Math.random() * 6))];
    this.pluck(f, kind === 'big' ? 0.3 : 0.22);
  }
  knock() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(240, t + 0.08);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.2);
  }
  earth() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    this.noise(t, 0.25, 380, 0.25);
  }
  noise(t, dur, freq, vol, sweep) {
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.5);
    const s = this.ctx.createBufferSource(); s.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    const g = this.ctx.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(this.master); g.connect(this.rev);
    s.start(t);
  }
  boom() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    this.noise(t, 2.2, 1800, 0.9, 60);
    const o = this.ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.2);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 1.5);
  }
  // 雨声：循环白噪声 + 带通
  setRain(v) {
    if (!this.ctx) return;
    if (!this.rainG) {
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.5;
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5000;
      this.rainG = this.ctx.createGain(); this.rainG.gain.value = 0;
      src.connect(bp); bp.connect(lp); lp.connect(this.rainG); this.rainG.connect(this.master);
      src.start();
    }
    const tgt = this.on ? v * 0.22 : 0;
    if (this._rainV !== tgt) { this._rainV = tgt; this.rainG.gain.setTargetAtTime(tgt, this.ctx.currentTime, 0.6); }
  }
  thunderFar() { if (this.ok()) { const t = this.ctx.currentTime; this.noise(t, 3, 260, 0.4, 50); } }
  whoosh() { if (this.ok()) this.noise(this.ctx.currentTime, 0.9, 600, 0.25, 3000); }
  thunder() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    this.noise(t, 0.15, 6000, 0.6, 2000);
    this.noise(t + 0.08, 2.4, 900, 0.8, 80);
  }
  quake() { if (this.ok()) { const t = this.ctx.currentTime; this.noise(t, 2.5, 160, 1.2, 50); } }
  // 雅乐：五声音阶随机漫步
  tick(dt) {
    if (!this.music || !this.ok()) return;
    this.mt -= dt;
    if (this.mt > 0) return;
    this.step = Math.max(0, Math.min(this.scale.length - 1, this.step + [-2, -1, -1, 1, 1, 2, 0][Math.floor(Math.random() * 7)]));
    this.pluck(this.scale[this.step], 0.16);
    if (Math.random() < 0.25) this.pluck(this.scale[Math.max(0, this.step - 5)] / 2, 0.12, 0.02);
    if (Math.random() < 0.3) this.pluck(this.scale[Math.min(this.scale.length - 1, this.step + 2)], 0.1, 0.18);
    this.mt = [0.45, 0.9, 0.9, 1.35, 1.8][Math.floor(Math.random() * 5)];
  }
}
