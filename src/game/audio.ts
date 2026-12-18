// WebAudio による効果音・BGM（すべてシンセ生成。外部音源なし）
type Wave = OscillatorType;

export class Sound {
  ctx: AudioContext | null = null;
  master!: GainNode;
  bgmGain!: GainNode;
  muted = localStorage.getItem('al-mute') === '1';
  private bgmTimer: number | null = null;
  private bgmMode = '';
  private step = 0;
  private hum: { osc: OscillatorNode; g: GainNode } | null = null;

  /** iPad Safari 対策: ユーザー操作時に呼ぶ */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp); comp.connect(this.ctx.destination);
      this.bgmGain = this.ctx.createGain(); this.bgmGain.gain.value = 0.22; this.bgmGain.connect(this.master);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }
  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('al-mute', this.muted ? '1' : '0');
    if (this.ctx) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  private tone(freq: number, dur: number, type: Wave = 'sine', vol = 0.3, when = 0, slide = 0, dest?: AudioNode) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest ?? this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  private noise(dur: number, vol = 0.3, when = 0, freq = 2000, q = 1, sweepTo = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const len = Math.ceil(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
  }

  bet() { this.tone(1400, 0.05, 'square', 0.12); this.tone(1800, 0.05, 'square', 0.1, 0.05); }
  lever() { this.noise(0.08, 0.5, 0, 900, 2); this.tone(120, 0.12, 'triangle', 0.4, 0, 0.5); }
  reelStart() {
    if (!this.ctx || this.hum) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = 52;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220;
    g.gain.value = 0.0001; g.gain.exponentialRampToValueAtTime(0.06, this.ctx.currentTime + 0.2);
    o.connect(f); f.connect(g); g.connect(this.master); o.start();
    this.hum = { osc: o, g };
  }
  reelHumStop() {
    if (!this.ctx || !this.hum) return;
    const h = this.hum; this.hum = null;
    h.g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.15);
    h.osc.stop(this.ctx.currentTime + 0.2);
  }
  stop(i: number) { this.tone(180 - i * 15, 0.09, 'square', 0.25, 0, 0.4); this.noise(0.05, 0.35, 0, 3000, 3); }
  /** 特殊停止音（レア役示唆） */
  stopSpecial() { this.tone(880, 0.25, 'triangle', 0.3); this.tone(1320, 0.3, 'triangle', 0.25, 0.06); }
  payout(n: number) { for (let i = 0; i < Math.min(n, 15); i++) this.tone(2000 + (i % 3) * 120, 0.04, 'square', 0.08, i * 0.045); }
  bell() { this.tone(1568, 0.5, 'sine', 0.25); this.tone(2093, 0.6, 'sine', 0.18, 0.02); this.tone(3136, 0.4, 'sine', 0.06, 0.02); }
  replay() { this.tone(988, 0.12, 'triangle', 0.25); this.tone(1319, 0.2, 'triangle', 0.25, 0.1); }
  cherry() { [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, 0.15, 'square', 0.12, i * 0.05)); }
  chance() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.2, 'sawtooth', 0.1, i * 0.04)); }
  stepup(level: number) { this.tone(400 + level * 160, 0.22, 'sawtooth', 0.18, 0, 1.6); this.noise(0.2, 0.2, 0, 4000, 1, 9000); }
  cutin() { this.noise(0.45, 0.5, 0, 600, 0.8, 6000); this.tone(90, 0.5, 'sawtooth', 0.35, 0.05, 0.5); this.tone(1760, 0.3, 'square', 0.12, 0.1); }
  hit() { this.tone(70, 0.6, 'sine', 0.6, 0, 0.4); this.noise(0.3, 0.5, 0, 200, 0.5); }
  add() { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.12, 'square', 0.12, i * 0.06)); }
  premium() { this.tone(55, 2.5, 'sawtooth', 0.4, 0, 0.5); this.noise(2.5, 0.3, 0, 300, 0.4, 80); }
  fanfare(kind: 'big' | 'at' | 'uat' | 'reg' | 'small' = 'at') {
    const seq: Record<string, number[]> = {
      big: [523, 659, 784, 1047, 784, 1047, 1319, 1568],
      at: [440, 554, 659, 880, 659, 880, 1109, 1319],
      uat: [523, 698, 880, 1047, 1397, 1760, 2093, 2637],
      reg: [392, 494, 587, 784],
      small: [784, 1047],
    };
    const s = seq[kind];
    s.forEach((f, i) => { this.tone(f, 0.22, 'sawtooth', 0.14, i * 0.09); this.tone(f / 2, 0.22, 'square', 0.1, i * 0.09); });
    this.tone(s[s.length - 1], 1.2, 'triangle', 0.2, s.length * 0.09);
    this.noise(0.6, 0.2, 0, 5000, 0.5);
  }
  lose() { this.tone(330, 0.3, 'triangle', 0.2, 0, 0.6); this.tone(247, 0.5, 'triangle', 0.2, 0.25, 0.6); }

  /** モード別のループBGM（簡易シーケンサ） */
  bgm(mode: string) {
    if (mode === this.bgmMode) return;
    this.bgmMode = mode;
    if (this.bgmTimer) { clearInterval(this.bgmTimer); this.bgmTimer = null; }
    if (!this.ctx || mode === 'NONE') return;
    const songs: Record<string, { bpm: number; bass: number[]; arp: number[]; wave: Wave }> = {
      NORMAL: { bpm: 96, bass: [110, 110, 87, 98], arp: [440, 523, 659, 523], wave: 'triangle' },
      CZ: { bpm: 150, bass: [98, 98, 104, 92], arp: [392, 466, 587, 698], wave: 'sawtooth' },
      AT: { bpm: 140, bass: [110, 131, 147, 165], arp: [659, 784, 880, 988], wave: 'square' },
      OD: { bpm: 170, bass: [92, 92, 104, 117], arp: [740, 880, 1109, 1480], wave: 'sawtooth' },
      UAT: { bpm: 156, bass: [131, 165, 175, 196], arp: [1047, 1319, 1568, 2093], wave: 'square' },
      BONUS: { bpm: 132, bass: [131, 131, 175, 196], arp: [523, 659, 784, 1047], wave: 'square' },
      LJ: { bpm: 120, bass: [82, 82, 87, 78], arp: [330, 311, 330, 392], wave: 'sawtooth' },
    };
    const song = songs[mode] ?? songs.NORMAL;
    const stepMs = 60000 / song.bpm / 4;
    this.step = 0;
    this.bgmTimer = window.setInterval(() => {
      const s = this.step++;
      const bar = Math.floor(s / 16) % 4;
      if (s % 4 === 0) this.tone(song.bass[bar], stepMs / 1000 * 3, 'triangle', 0.5, 0, 1, this.bgmGain);
      if (s % 2 === 0) this.tone(song.arp[(s / 2) % 4] * (bar === 3 ? 1.122 : 1), stepMs / 1000 * 1.6, song.wave, 0.12, 0, 1, this.bgmGain);
      if (s % 8 === 4) this.noiseTo(0.05, 0.12);
    }, stepMs);
  }
  private noiseTo(dur: number, vol: number) {
    if (!this.ctx) return;
    const len = Math.ceil(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const g = this.ctx.createGain(); g.gain.value = vol;
    const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 5000;
    src.connect(f); f.connect(g); g.connect(this.bgmGain); src.start();
  }
}

export const sound = new Sound();
