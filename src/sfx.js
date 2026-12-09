export class SFX {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ambience = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }

    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;

    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = .62;
    this.master.connect(this.ctx.destination);
    this.startAmbience();
  }

  noiseBuffer(duration = .2) {
    const frames = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, frames, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  shot() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    noise.buffer = this.noiseBuffer(.11);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, t);
    filter.frequency.exponentialRampToValueAtTime(180, t + .1);
    filter.Q.value = .7;

    gain.gain.setValueAtTime(.55, t);
    gain.gain.exponentialRampToValueAtTime(.001, t + .115);

    noise.connect(filter).connect(gain).connect(this.master);
    noise.start(t);

    const thump = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(170, t);
    thump.frequency.exponentialRampToValueAtTime(48, t + .09);
    thumpGain.gain.setValueAtTime(.32, t);
    thumpGain.gain.exponentialRampToValueAtTime(.001, t + .11);
    thump.connect(thumpGain).connect(this.master);
    thump.start(t);
    thump.stop(t + .12);
  }

  empty() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'square';
    osc.frequency.value = 950;
    gain.gain.setValueAtTime(.06, t);
    gain.gain.exponentialRampToValueAtTime(.001, t + .025);

    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + .03);
  }

  reload() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    for (const [delay, frequency] of [[0, 760], [.38, 510], [1.18, 930]]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'square';
      osc.frequency.setValueAtTime(frequency, t + delay);
      osc.frequency.exponentialRampToValueAtTime(frequency * .7, t + delay + .035);
      gain.gain.setValueAtTime(.055, t + delay);
      gain.gain.exponentialRampToValueAtTime(.001, t + delay + .05);

      osc.connect(gain).connect(this.master);
      osc.start(t + delay);
      osc.stop(t + delay + .06);
    }
  }

  hit(headshot = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(headshot ? 1500 : 950, t);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 650 : 380, t + .045);
    gain.gain.setValueAtTime(headshot ? .1 : .055, t);
    gain.gain.exponentialRampToValueAtTime(.001, t + .055);

    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + .06);
  }

  hurt() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + .22);
    gain.gain.setValueAtTime(.16, t);
    gain.gain.exponentialRampToValueAtTime(.001, t + .24);

    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + .25);
  }

  melee() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    noise.buffer = this.noiseBuffer(.18);
    filter.type = 'lowpass';
    filter.frequency.value = 650;
    gain.gain.setValueAtTime(.25, t);
    gain.gain.exponentialRampToValueAtTime(.001, t + .18);

    noise.connect(filter).connect(gain).connect(this.master);
    noise.start(t);
  }

  startAmbience() {
    if (!this.ctx || this.ambience) return;

    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    const low = this.ctx.createBiquadFilter();

    source.buffer = this.noiseBuffer(4);
    source.loop = true;
    low.type = 'lowpass';
    low.frequency.value = 190;
    gain.gain.value = .035;

    source.connect(low).connect(gain).connect(this.master);
    source.start();

    this.ambience = { source, gain };
  }
}
