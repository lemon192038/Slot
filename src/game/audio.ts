// WebAudio による効果音・BGM（すべてシンセ生成。外部音源なし）
// 聴き疲れしない音作り: 低音を厚く・高音は丸く（ローパス＋ハイシェルフ減衰）、コンプで音量を揃え、
// 生成したインパルス応答のリバーブで空間を付ける。矩形波の素の電子音は使わない。
type Wave = OscillatorType;
interface ToneOpt { type?: Wave; vol?: number; when?: number; slide?: number; dest?: AudioNode; attack?: number; cutoff?: number; detune?: number; pan?: number; wet?: number }

export class Sound {
  ctx: AudioContext | null = null;
  master!: GainNode;
  bgmGain!: GainNode;
  private sfx!: GainNode;       // 効果音バス
  private verb!: GainNode;      // リバーブ送り
  muted = localStorage.getItem('al-mute') === '1';
  private bgmTimer: number | null = null;
  private bgmMode = '';
  private step = 0;
  private hum: { osc: OscillatorNode[]; g: GainNode } | null = null;
  private noiseBuf: AudioBuffer | null = null;

  /** iPad Safari 対策: ユーザー操作時に呼ぶ */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const c = this.ctx = new AC();
      // master → 高域を丸める → コンプ（音量を揃える）→ リミッター → 出力
      this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.45;
      const shelf = c.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 5500; shelf.gain.value = -6;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 12000; lp.Q.value = 0.5;
      const low = c.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 140; low.gain.value = 4;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 3.5; comp.attack.value = 0.006; comp.release.value = 0.25;
      const lim = c.createDynamicsCompressor();
      lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.1;
      this.master.connect(low); low.connect(shelf); shelf.connect(lp); lp.connect(comp); comp.connect(lim); lim.connect(c.destination);
      // リバーブ（生成IR、約2.4秒）
      const conv = c.createConvolver(); conv.buffer = this.impulse(2.4, 2.6);
      const verbLp = c.createBiquadFilter(); verbLp.type = 'lowpass'; verbLp.frequency.value = 6000;
      this.verb = c.createGain(); this.verb.gain.value = 0.9;
      this.verb.connect(verbLp); verbLp.connect(conv); conv.connect(this.master);
      this.sfx = c.createGain(); this.sfx.gain.value = 1; this.sfx.connect(this.master);
      this.bgmGain = c.createGain(); this.bgmGain.gain.value = 0.32; this.bgmGain.connect(this.master);
      const bgmSend = c.createGain(); bgmSend.gain.value = 0.25; this.bgmGain.connect(bgmSend); bgmSend.connect(this.verb);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }
  /** 差し替え動画の再生中はゲーム音を絞る */
  duck(on: boolean) {
    if (!this.ctx || this.muted) return;
    this.master.gain.setTargetAtTime(on ? 0.06 : 0.45, this.ctx.currentTime, 0.08);
  }
    toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('al-mute', this.muted ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  private impulse(sec: number, decay: number) {
    const c = this.ctx!, len = Math.floor(c.sampleRate * sec);
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay) * (i < c.sampleRate * 0.012 ? i / (c.sampleRate * 0.012) : 1);
    }
    return b;
  }
  private out(dest: AudioNode | undefined, pan: number, wet: number, node: AudioNode) {
    const c = this.ctx!;
    let last: AudioNode = node;
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; node.connect(p); last = p; }
    last.connect(dest ?? this.sfx);
    if (wet > 0) { const s = c.createGain(); s.gain.value = wet; last.connect(s); s.connect(this.verb); }
  }

  /** 1音: ローパスで丸めた（必要なら2本デチューンの）オシレーター＋柔らかいエンベロープ */
  private tone(freq: number, dur: number, o: ToneOpt = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + (o.when ?? 0);
    const type = o.type ?? 'sine', vol = o.vol ?? 0.3, atk = o.attack ?? 0.012;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.setTargetAtTime(0.0001, t + Math.max(atk, dur * 0.35), dur * 0.3);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.7;
    f.frequency.setValueAtTime(o.cutoff ?? Math.min(freq * 5, 7000), t);
    const voices = type === 'sine' || type === 'triangle' ? [0] : [-(o.detune ?? 8), o.detune ?? 8];
    for (const dt of voices) {
      const osc = c.createOscillator(); osc.type = type; osc.detune.value = dt;
      osc.frequency.setValueAtTime(freq, t);
      if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * o.slide), t + dur);
      osc.connect(f); osc.start(t); osc.stop(t + dur * 1.6 + 0.1);
    }
    const vg = c.createGain(); vg.gain.value = voices.length > 1 ? 0.6 : 1;
    f.connect(vg); vg.connect(g);
    this.out(o.dest, o.pan ?? 0, o.wet ?? 0, g);
  }
  private noise(dur: number, vol = 0.3, when = 0, freq = 2000, q = 1, sweepTo = 0, type: BiquadFilterType = 'bandpass', wet = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + when;
    if (!this.noiseBuf) {
      const len = c.sampleRate * 2; this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); this.out(undefined, 0, wet, g);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  /** 低音の衝撃（サブベース＋低域ノイズ） */
  private boom(vol = 0.6, when = 0, len = 0.9) {
    this.tone(70, len, { vol, when, slide: 0.45, attack: 0.004 });
    this.tone(140, len * 0.5, { type: 'triangle', vol: vol * 0.35, when, slide: 0.5, attack: 0.004 });
    this.noise(len * 0.6, vol * 0.45, when, 180, 0.7, 60, 'lowpass');
  }
  /** きらめき（上昇アルペジオ＋リバーブ）: 虹演出用 */
  sparkle(n = 8, base = 1047) {
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    for (let i = 0; i < n; i++) this.tone(base * Math.pow(2, scale[i % scale.length] / 12), 0.5, { type: 'triangle', vol: 0.07, when: i * 0.045, pan: (i % 2 ? 0.5 : -0.5), wet: 0.6, cutoff: 6000 });
  }
  /** 盛り上げのライザー */
  riser(dur = 1.2) {
    this.noise(dur, 0.28, 0, 400, 0.8, 7000, 'bandpass', 0.3);
    this.tone(110, dur, { type: 'sawtooth', vol: 0.12, slide: 4, cutoff: 2500, wet: 0.2 });
  }
  /** 和音（パッド/ブラス風）: 低いデチューンSaw＋フィルター */
  private chord(freqs: number[], dur: number, vol = 0.12, when = 0, wet = 0.35, cutoff = 2400) {
    freqs.forEach((f, i) => this.tone(f, dur, { type: 'sawtooth', vol, when, attack: 0.02, cutoff, detune: 10, pan: (i - (freqs.length - 1) / 2) * 0.3, wet }));
  }

  bet() { this.tone(1320, 0.08, { type: 'triangle', vol: 0.12 }); this.tone(1760, 0.1, { type: 'triangle', vol: 0.1, when: 0.05, wet: 0.2 }); }
  lever() { this.noise(0.06, 0.3, 0, 1400, 1.5); this.tone(150, 0.18, { vol: 0.5, slide: 0.45, attack: 0.003 }); }
  reelStart() {
    if (!this.ctx || this.hum) return;
    const c = this.ctx;
    const g = c.createGain(); g.gain.value = 0.0001; g.gain.exponentialRampToValueAtTime(0.045, c.currentTime + 0.25);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180;
    const osc = [52, 52.6].map(fr => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(f); o.start(); return o; });
    f.connect(g); g.connect(this.sfx);
    this.hum = { osc, g };
  }
  reelHumStop() {
    if (!this.ctx || !this.hum) return;
    const h = this.hum; this.hum = null;
    h.g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
    h.osc.forEach(o => o.stop(this.ctx!.currentTime + 0.3));
  }
  /** 停止音: 柔らかい「トッ」（低めのサイン＋丸めたノイズ） */
  stop(i: number) { this.tone(210 - i * 18, 0.12, { vol: 0.45, slide: 0.5, attack: 0.002, pan: (i - 1) * 0.35 }); this.noise(0.04, 0.18, 0, 1800, 1.2, 0, 'lowpass'); }
  /** 特殊停止音（レア役示唆） */
  stopSpecial() { this.tone(880, 0.5, { type: 'triangle', vol: 0.2, wet: 0.5 }); this.tone(1320, 0.6, { type: 'triangle', vol: 0.16, when: 0.06, wet: 0.5 }); this.boom(0.25, 0, 0.4); }
  payout(n: number) { for (let i = 0; i < Math.min(n, 15); i++) this.tone(1760 + (i % 3) * 110, 0.07, { type: 'triangle', vol: 0.06, when: i * 0.05, pan: (i % 2 ? 0.3 : -0.3) }); }
  bell() { this.tone(1568, 0.9, { vol: 0.2, wet: 0.45 }); this.tone(2093, 1.0, { vol: 0.13, when: 0.02, wet: 0.45 }); this.tone(784, 0.6, { vol: 0.1, wet: 0.3 }); }
  replay() { this.tone(988, 0.25, { type: 'triangle', vol: 0.2, wet: 0.3 }); this.tone(1319, 0.35, { type: 'triangle', vol: 0.2, when: 0.1, wet: 0.3 }); }
  cherry() { [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', vol: 0.12, when: i * 0.05, wet: 0.4 })); }
  chance() { this.chord([262, 330, 392, 523], 0.8, 0.09); this.sparkle(6, 1047); }
  stepup(level: number) { this.tone(330 * Math.pow(2, level / 6), 0.35, { type: 'sawtooth', vol: 0.12, slide: 1.5, cutoff: 2200, wet: 0.3 }); this.noise(0.3, 0.14, 0, 1500, 0.8, 6000, 'bandpass', 0.3); }
  /** カットイン: ワッシュ（フィルタースイープ）＋低音の衝撃＋ブラス和音 */
  cutin() { this.noise(0.5, 0.35, 0, 300, 0.7, 5000, 'bandpass', 0.3); this.boom(0.55, 0.08); this.chord([220, 277, 330, 440], 0.6, 0.08, 0.08, 0.4, 2000); }
  hit() { this.boom(0.75, 0, 1.2); this.noise(0.25, 0.2, 0, 2500, 0.6, 400, 'bandpass', 0.4); }
  /** スナイプ演出: 暗転のドン（低い一撃） */
  snipeDark() { this.boom(0.55, 0, 0.5); this.tone(55, 0.9, { type: 'sine', vol: 0.3, slide: 0.7 }); }
  /** スナイプ演出: 狙撃の発砲（破裂音＋低音の衝撃＋飛翔音＋長い残響） */
  snipeShot() {
    this.noise(0.09, 0.6, 0, 3500, 0.7, 0, 'highpass', 0.6);
    this.boom(1.0, 0, 1.6);
    this.tone(70, 1.2, { type: 'sine', vol: 0.4, slide: 0.5, wet: 0.5 });
    this.noise(0.7, 0.18, 0.05, 1200, 0.9, 6000, 'bandpass', 0.5);
  }
  /** 数え上げのカチカチ（進むほど音程が上がる＝期待が高まる） */
  tick(k = 0) { this.tone(1200 + k * 1400, 0.035, { type: 'square', vol: 0.045, cutoff: 6000 }); }
  /** 獲得確定: 低音の一撃＋明るい長三和音の上昇＋コインが降るきらめき（段階で厚く） */
  jackpot(tier = 1) {
    this.boom(0.7 + tier * 0.1, 0, 1.2);
    const roots = [523, 587, 659, 784];
    const r = roots[Math.min(3, tier)];
    this.chord([r, r * 1.26, r * 1.5, r * 2], 1.4 + tier * 0.4, 0.07 + tier * 0.012, 0, 0.5, 5000);
    [1, 1.26, 1.5, 2, 2.52, 3].slice(0, 3 + tier).forEach((m, i) => this.tone(r * m, 0.5, { type: 'triangle', vol: 0.09, when: 0.06 + i * 0.07, wet: 0.5 }));
    const n = [8, 16, 26, 40][Math.min(3, tier)];
    for (let i = 0; i < n; i++) this.tone(2400 + Math.random() * 2600, 0.09, { type: 'triangle', vol: 0.04, when: 0.25 + i * 0.045, wet: 0.5, pan: Math.random() * 1.4 - 0.7 });
  }
  /** ヒビが走る音（乾いたピシッ） */
  crack(when = 0) { this.noise(0.05, 0.35, when, 5000, 0.8, 0, 'highpass', 0.3); this.tone(2600 + Math.random() * 1400, 0.04, { type: 'square', vol: 0.05, when, slide: 0.5 }); }
  /** 粉砕（ガラス・金属片が砕け散る）＋低音の衝撃＋きらめき */
  shatter() {
    this.boom(0.8, 0, 1.0);
    this.noise(0.6, 0.45, 0, 4500, 0.6, 0, 'highpass', 0.5);
    for (let i = 0; i < 14; i++) this.tone(2200 + Math.random() * 3800, 0.12, { type: 'triangle', vol: 0.05, when: 0.03 + i * 0.035, wet: 0.5, pan: Math.random() * 1.2 - 0.6 });
    this.sparkle(10, 1568);
  }
  add() { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', vol: 0.12, when: i * 0.06, wet: 0.4, pan: (i - 1.5) * 0.3 })); this.boom(0.3, 0, 0.5); }
  premium() { this.riser(2.4); this.tone(55, 2.6, { type: 'sawtooth', vol: 0.25, slide: 0.6, cutoff: 400 }); this.boom(0.8, 2.4, 1.6); }
  fanfare(kind: 'big' | 'at' | 'uat' | 'reg' | 'small' = 'at') {
    // 低音の衝撃 → 和音のスタブ → 上昇きらめき → 長い和音（リバーブで余韻）
    const keys: Record<string, number[][]> = {
      small: [[392, 494, 587], [523, 659, 784]],
      reg: [[294, 370, 440], [392, 494, 587], [523, 659, 784]],
      at: [[220, 277, 330], [294, 370, 440], [330, 415, 494], [440, 554, 659]],
      big: [[262, 330, 392], [349, 440, 523], [392, 494, 587], [523, 659, 784]],
      uat: [[262, 330, 392], [349, 440, 523], [392, 494, 587], [466, 587, 698], [523, 659, 784, 1047]],
    };
    const seq = keys[kind]; const step = kind === 'small' ? 0.12 : 0.16;
    this.boom(kind === 'small' ? 0.35 : 0.7);
    seq.forEach((ch, i) => this.chord(ch, i === seq.length - 1 ? 2.2 : 0.3, i === seq.length - 1 ? 0.1 : 0.08, i * step, 0.45, 3000));
    const end = seq.length * step;
    this.tone(seq[seq.length - 1][0] / 2, 2.2, { type: 'triangle', vol: 0.25, when: end - step });
    if (kind !== 'small') { this.sparkle(kind === 'uat' ? 11 : 8, 1047); this.noise(1.2, 0.1, end - step, 8000, 0.5, 3000, 'bandpass', 0.6); }
  }
  lose() { this.tone(330, 0.6, { type: 'triangle', vol: 0.16, slide: 0.7, wet: 0.4 }); this.tone(247, 0.9, { type: 'triangle', vol: 0.16, when: 0.25, slide: 0.7, wet: 0.4 }); }

  /** モード別のループBGM: パッド和音＋ベース＋柔らかいキック＋アルペジオ（リバーブ付き） */
  bgm(mode: string) {
    if (mode === this.bgmMode) return;
    this.bgmMode = mode;
    if (this.bgmTimer) { clearInterval(this.bgmTimer); this.bgmTimer = null; }
    if (!this.ctx || mode === 'NONE') return;
    // chords: 各小節のルート（Hz）と和音構成（半音）
    const songs: Record<string, { bpm: number; roots: number[]; quality: number[][]; arpOct: number; drive: number }> = {
      NORMAL: { bpm: 92, roots: [110, 87.3, 130.8, 98], quality: [[0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7]], arpOct: 4, drive: 0 },
      CZ: { bpm: 140, roots: [98, 103.8, 87.3, 92.5], quality: [[0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7]], arpOct: 4, drive: 1 },
      AT: { bpm: 138, roots: [110, 130.8, 146.8, 164.8], quality: [[0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7]], arpOct: 4, drive: 1 },
      OD: { bpm: 160, roots: [92.5, 92.5, 103.8, 116.5], quality: [[0, 3, 7], [0, 3, 7], [0, 4, 7], [0, 4, 7]], arpOct: 8, drive: 2 },
      UAT: { bpm: 150, roots: [130.8, 164.8, 174.6, 196], quality: [[0, 4, 7], [0, 3, 7], [0, 4, 7], [0, 4, 7]], arpOct: 8, drive: 2 },
      BONUS: { bpm: 132, roots: [130.8, 130.8, 174.6, 196], quality: [[0, 4, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7]], arpOct: 4, drive: 1 },
      LJ: { bpm: 112, roots: [82.4, 87.3, 82.4, 77.8], quality: [[0, 3, 7], [0, 4, 7], [0, 3, 7], [0, 4, 7]], arpOct: 4, drive: 1 },
    };
    const song = songs[mode] ?? songs.NORMAL;
    const stepSec = 60 / song.bpm / 4;
    this.step = 0;
    const G = this.bgmGain;
    this.bgmTimer = window.setInterval(() => {
      const s = this.step++;
      const bar = Math.floor(s / 16) % 4, root = song.roots[bar], q = song.quality[bar];
      const semi = (n: number) => Math.pow(2, n / 12);
      if (s % 16 === 0) q.forEach((n, i) => this.tone(root * 2 * semi(n), stepSec * 16, { type: 'sawtooth', vol: 0.07, attack: 0.25, cutoff: 900 + song.drive * 400, detune: 12, dest: G, pan: (i - 1) * 0.4 }));
      if (s % 4 === 0) this.tone(root / (root > 120 ? 2 : 1), stepSec * 3.5, { type: 'triangle', vol: 0.32, attack: 0.01, dest: G });
      if (song.drive && s % 4 === 0) this.tone(120, 0.22, { vol: 0.35 + song.drive * 0.05, slide: 0.38, attack: 0.002, dest: G });
      if (song.drive && s % 8 === 4) this.noise(0.12, 0.05, 0, 1800, 0.6, 0, 'bandpass');
      if (s % 2 === 0) { const n = q[(s / 2) % q.length] + (Math.floor(s / 8) % 2 ? 12 : 0); this.tone(root * song.arpOct * semi(n), stepSec * 1.8, { type: 'triangle', vol: 0.05, cutoff: 3500, dest: G, pan: (s % 4 ? 0.35 : -0.35) }); }
      if (s % 4 === 2) this.noise(0.04, 0.025, 0, 9000, 0.8, 0, 'highpass');
    }, stepSec * 1000);
  }
}

export const sound = new Sound();
