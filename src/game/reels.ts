// リール描画と回転・停止アニメーション
import { ASTRAL_REELS, IRON_REELS, LINES, type Sym, type ReelSet } from '@core/reels.ts';
import { buildSprites, CELL_W, CELL_H, type Sprite, type Skin } from './symbols.ts';

export const SPEED = 21 * 80 / 60 / 1000; // 80rpm（コマ/ms, 21コマ基準）
export const GAP = 22;
export const PAD_Y = 26;
export const REELS_W = CELL_W * 3 + GAP * 4;
export const REELS_H = CELL_H * 3 + PAD_Y * 2;

type RState = 'stop' | 'accel' | 'spin' | 'stopping' | 'bounce' | 'reverse';
interface Reel { p: number; state: RState; t0: number; rem: number; target: number; onStop?: () => void }

export type FlashKind = 'none' | 'blink' | 'rainbow' | 'dark' | 'gold' | 'flow' | 'sweep' | 'strobe' | 'green' | 'white';

export interface ReelTheme {
  /** bare: リール全体の枠（外側の背景・左右の有効ランプ）を描かない */
  bare?: boolean;
  outer: [string, string, string]; cell: [string, string, string]; shade: [string, string]; frame: string; frameW: number; lamp: string;
  skin: Skin;
  set: ReelSet;
}
export const THEMES: Record<'neon' | 'pastel' | 'iron', ReelTheme> = {
  neon: { outer: ['#05060c', '#05060c', '#05060c'], cell: ['#d9dde6', '#ffffff', '#d9dde6'], shade: ['rgba(0,0,0,0.55)', 'rgba(0,0,0,0.6)'], frame: 'rgba(180,200,255,0.35)', frameW: 2, lamp: 'rgba(255,220,120,0.8)', skin: 'astral', set: ASTRAL_REELS },
  pastel: { outer: ['#ffd1e6', '#fff0f7', '#ffd1e6'], cell: ['#f3dbe8', '#fffafd', '#f3dbe8'], shade: ['rgba(120,40,90,0.4)', 'rgba(120,40,90,0.45)'], frame: '#ff9cc8', frameW: 3, lamp: '#ff5fa2', skin: 'astral', set: ASTRAL_REELS },
  iron: { outer: ['rgba(10,12,10,0.35)', 'rgba(10,12,10,0.15)', 'rgba(10,12,10,0.35)'], cell: ['#d8d4c8', '#fbf8ef', '#d8d4c8'], shade: ['rgba(20,15,5,0.55)', 'rgba(20,15,5,0.6)'], frame: '#c98a2b', frameW: 2, lamp: '#ff9a1f', skin: 'iron', set: IRON_REELS, bare: true },
};

export class ReelView {
  ctx: CanvasRenderingContext2D;
  sprites: Record<Sym, Sprite>;
  reels: Reel[];
  flash: { kind: FlashKind; t0: number; until: number } = { kind: 'none', t0: 0, until: 0 };
  wins: { line: number; color: string }[] = [];
  winT0 = 0;
  private last = performance.now();
  private speed: number;
  private mod: (n: number) => number;

  constructor(public canvas: HTMLCanvasElement, initial: number[] = [3, 3, 3], public theme: ReelTheme = THEMES.pastel) {
    const scale = Math.min(3, (window.devicePixelRatio || 1) * 1.25);
    this.scale = scale;
    canvas.width = Math.round(REELS_W * scale);
    canvas.height = Math.round(REELS_H * scale);
    this.ctx = canvas.getContext('2d')!;
    this.ctx.scale(scale, scale);
    (canvas as HTMLCanvasElement & { __rv?: ReelView }).__rv = this;
    this.sprites = buildSprites(scale, theme.skin);
    this.mod = theme.set.mod;
    this.speed = theme.set.len * 80 / 60 / 1000;
    this.reels = initial.map(p => ({ p, state: 'stop' as RState, t0: 0, rem: 0, target: p }));
  }

  spinning(i: number) { return this.reels[i].state !== 'stop' && this.reels[i].state !== 'bounce'; }
  canStop(i: number) { return this.reels[i].state === 'spin'; }
  allStopped() { return this.reels.every(r => r.state === 'stop' || r.state === 'bounce'); }
  /** 押下時のコマ位置（中段に差し掛かっているコマ） */
  pressPos(i: number) { return this.mod(Math.floor(this.reels[i].p)); }

  start(delays = [0, 0, 0]) {
    const now = performance.now();
    this.wins = [];
    this.reels.forEach((r, i) => { r.state = 'accel'; r.t0 = now + delays[i]; r.p = this.mod(Math.round(r.p)); r.target = r.p; });
  }
  /** フリーズ演出: ゆっくり逆回転 */
  reverse() {
    const now = performance.now();
    this.reels.forEach(r => { r.state = 'reverse'; r.t0 = now; });
  }
  stop(i: number, target: number, onStop?: () => void) {
    const r = this.reels[i];
    r.target = target;
    r.rem = this.mod(r.p - target);
    if (r.rem > 5) r.rem -= this.theme.set.len; // 安全策
    r.state = 'stopping'; r.onStop = onStop;
  }
  /** サーバー確定位置へ補正（通常は一致） */
  snap(stops: number[]) {
    stops.forEach((s, i) => { const r = this.reels[i]; if (this.mod(Math.round(r.p)) !== s) { r.p = s; r.state = 'stop'; } });
  }
  setFlash(kind: FlashKind, ms = 3000) { const n = performance.now(); this.flash = { kind, t0: n, until: n + ms }; }
  showWins(lines: { line: number; color: string }[]) { this.wins = lines; this.winT0 = performance.now(); }

  update(now: number) {
    const dt = Math.min(50, now - this.last);
    const mod = this.mod, SPEED = this.speed;
    this.last = now;
    for (const r of this.reels) {
      switch (r.state) {
        case 'accel': {
          const t = now - r.t0;
          if (t < 0) break;
          if (t < 90) r.p = r.target + 0.12 * Math.sin((t / 90) * Math.PI); // 始動時の戻り
          else { const k = Math.min(1, (t - 90) / 160); r.p -= SPEED * dt * k; if (k >= 1) r.state = 'spin'; }
          break;
        }
        case 'spin': r.p = mod(r.p - SPEED * dt); break;
        case 'reverse': r.p = mod(r.p + SPEED * 0.12 * dt); break;
        case 'stopping': {
          r.rem -= SPEED * dt;
          if (r.rem <= 0) { r.p = r.target; r.state = 'bounce'; r.t0 = now; r.onStop?.(); r.onStop = undefined; }
          else r.p = mod(r.target + r.rem);
          break;
        }
        case 'bounce': {
          const t = (now - r.t0) / 110;
          if (t >= 1) { r.p = r.target; r.state = 'stop'; }
          else r.p = mod(r.target - 0.09 * Math.sin(t * Math.PI) * (1 - t));
          break;
        }
      }
    }
  }

  private lampColor(i: number, row: number, now: number): string | null {
    const f = this.flash;
    if (f.kind === 'none' || now > f.until) return null;
    const t = now - f.t0;
    switch (f.kind) {
      case 'blink': return Math.floor(t / 120) % 2 ? 'rgba(0,0,0,0.85)' : 'rgba(255,255,255,0.25)';
      case 'dark': return 'rgba(0,0,0,0.88)';
      case 'gold': return `rgba(255,200,40,${0.25 + 0.2 * Math.sin(t / 80)})`;
      case 'rainbow': return `hsla(${(t / 4 + i * 60 + row * 40) % 360},100%,60%,0.45)`;
      case 'sweep': { const k = Math.floor(t / 110) % 4; return k === i ? 'rgba(255,255,255,0.45)' : k === 3 ? 'rgba(255,200,80,0.3)' : 'rgba(0,0,0,0.55)'; }
      case 'strobe': return Math.floor(t / 60) % 2 ? 'rgba(255,40,30,0.45)' : 'rgba(255,255,255,0.35)';
      case 'white': return `rgba(255,255,255,${0.55 + 0.15 * Math.sin(t / 90)})`;
      case 'green': return `rgba(60,255,150,${0.2 + 0.2 * Math.sin(t / 70)})`;
      case 'flow': {
        const k = Math.floor(t / 90) % 9;
        return k === i * 3 + row ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.6)';
      }
    }
    return null;
  }

  /** リール1〜3それぞれの位置・大きさ（管理画面の台レイアウト。単位はリール画面の内部座標） */
  tf: { x: number; y: number; s: number; sx?: number; sy?: number }[] = [{ x: 0, y: 0, s: 1 }, { x: 0, y: 0, s: 1 }, { x: 0, y: 0, s: 1 }];
  private scale: number;
  /** リールを動かした・大きくした時に枠の外まで描ける余白（内部座標）。0 なら通常どおり元のキャンバスに描く */
  pad = 0;
  private ext: HTMLCanvasElement | null = null;
  private ro: ResizeObserver | null = null;
  static readonly PAD = 240;
  setTf(tf: { x: number; y: number; s: number; sx?: number; sy?: number }[]) {
    this.tf = tf.map(t => ({ ...t }));
    const want = this.tf.some(t => t.x || t.y || t.s !== 1 || (t.sx ?? 1) !== 1 || (t.sy ?? 1) !== 1) ? ReelView.PAD : 0;
    if (want !== this.pad) this.setPad(want);
  }
  /** 余白付きの描画先: 元のキャンバスと同じ位置に、余白の分だけ大きいキャンバスを重ねる（元のキャンバスは透明にしてレイアウトだけ保つ） */
  private setPad(P: number) {
    this.pad = P;
    this.ro?.disconnect(); this.ro = null;
    this.ext?.remove(); this.ext = null;
    const base = this.canvas.getContext('2d')!;
    base.setTransform(1, 0, 0, 1, 0, 0); base.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!P) { this.ctx = base; return; }
    const ext = document.createElement('canvas');
    ext.className = 'reels-ext';
    ext.width = Math.round((REELS_W + 2 * P) * this.scale); ext.height = Math.round((REELS_H + 2 * P) * this.scale);
    Object.assign(ext.style, { position: 'absolute', pointerEvents: 'none', margin: '0' });
    const par = this.canvas.parentElement!;
    if (getComputedStyle(par).position === 'static') par.style.position = 'relative';
    this.canvas.after(ext);
    this.ext = ext; this.ctx = ext.getContext('2d')!;
    const place = () => {
      const b = this.canvas, k = b.offsetWidth / REELS_W;
      Object.assign(ext.style, { left: `${b.offsetLeft - P * k}px`, top: `${b.offsetTop - P * k}px`, width: `${(REELS_W + 2 * P) * k}px`, height: `${(REELS_H + 2 * P) * k}px` });
    };
    place();
    this.ro = new ResizeObserver(place); this.ro.observe(this.canvas);
  }
  /** リール i の中心（調整前） */
  static center(i: number) { return { x: GAP + i * (CELL_W + GAP) + CELL_W / 2, y: PAD_Y + CELL_H * 1.5 }; }
  /** キャンバスにリール i の位置・大きさを掛ける（オーバーレイ描画も同じ座標で描ける） */
  applyTf(c: CanvasRenderingContext2D, i: number) {
    const t = this.tf[i]; if (!t || (!t.x && !t.y && t.s === 1 && (t.sx ?? 1) === 1 && (t.sy ?? 1) === 1)) return;
    const o = ReelView.center(i);
    c.translate(o.x + t.x, o.y + t.y); c.scale(t.s * (t.sx ?? 1), t.s * (t.sy ?? 1)); c.translate(-o.x, -o.y);
  }
  /** 3つのリールそれぞれの画面上の矩形（演出でリール部分だけくり抜く時に使う） */
  reelRects() {
    const r = this.canvas.getBoundingClientRect(), k = r.width / REELS_W;
    return [0, 1, 2].map(i => {
      const t = this.tf[i], o = ReelView.center(i);
      const w = CELL_W * t.s * (t.sx ?? 1) * k, h = CELL_H * 3 * t.s * (t.sy ?? 1) * k;
      return { left: r.left + (o.x + t.x) * k - w / 2, top: r.top + (o.y + t.y) * k - h / 2, width: w, height: h };
    });
  }
  /** リール i 上の点を調整後の座標へ */
  point(i: number, x: number, y: number) {
    const t = this.tf[i] ?? { x: 0, y: 0, s: 1 }, o = ReelView.center(i);
    return { x: o.x + t.x + (x - o.x) * t.s * (t.sx ?? 1), y: o.y + t.y + (y - o.y) * t.s * (t.sy ?? 1) };
  }

  render(now: number) {
    this.update(now);
    const c = this.ctx, P = this.pad;
    c.setTransform(this.scale, 0, 0, this.scale, P * this.scale, P * this.scale);
    c.clearRect(-P, -P, REELS_W + 2 * P, REELS_H + 2 * P);
    const og = c.createLinearGradient(0, 0, 0, REELS_H);
    const T = this.theme;
    og.addColorStop(0, T.outer[0]); og.addColorStop(0.5, T.outer[1]); og.addColorStop(1, T.outer[2]);
    c.fillStyle = og;
    if (!T.bare) c.fillRect(0, 0, REELS_W, REELS_H);
    for (let i = 0; i < 3; i++) {
      const r = this.reels[i];
      const x = GAP + i * (CELL_W + GAP), y = PAD_Y;
      c.save();
      this.applyTf(c, i);
      c.save();
      c.beginPath(); c.rect(x, y, CELL_W, CELL_H * 3); c.clip();
      // 背景（バックライト）
      const bg = c.createLinearGradient(x, 0, x + CELL_W, 0);
      bg.addColorStop(0, T.cell[0]); bg.addColorStop(0.5, T.cell[1]); bg.addColorStop(1, T.cell[2]);
      c.fillStyle = bg; c.fillRect(x, y, CELL_W, CELL_H * 3);
      const fast = r.state === 'spin' || r.state === 'reverse' || (r.state === 'stopping' && r.rem > 1.2) || (r.state === 'accel' && now - r.t0 > 160);
      const base = Math.floor(r.p);
      for (let k = base - 2; k <= base + 3; k++) {
        const sym = this.theme.set.strips[i][this.mod(k)];
        const sy = y + CELL_H * 1.5 + (k - r.p) * CELL_H - CELL_H / 2;
        if (sy > y + CELL_H * 3 || sy + CELL_H < y) continue;
        c.drawImage(fast ? this.sprites[sym].blur : this.sprites[sym].sharp, x, sy, CELL_W, CELL_H);
      }
      // ランプ演出（コマ単位）
      for (let row = 0; row < 3; row++) {
        const lc = this.lampColor(i, row, now);
        if (lc) { c.fillStyle = lc; c.fillRect(x, y + row * CELL_H, CELL_W, CELL_H); }
      }
      // 円筒の陰影
      const sh = c.createLinearGradient(0, y, 0, y + CELL_H * 3);
      sh.addColorStop(0, T.shade[0]); sh.addColorStop(0.18, 'rgba(0,0,0,0.04)');
      sh.addColorStop(0.82, 'rgba(0,0,0,0.04)'); sh.addColorStop(1, T.shade[1]);
      c.fillStyle = sh; c.fillRect(x, y, CELL_W, CELL_H * 3);
      const gl = c.createLinearGradient(x, 0, x + CELL_W, 0);
      gl.addColorStop(0, 'rgba(0,0,0,0.35)'); gl.addColorStop(0.15, 'rgba(255,255,255,0)'); gl.addColorStop(0.85, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(0,0,0,0.35)');
      c.fillStyle = gl; c.fillRect(x, y, CELL_W, CELL_H * 3);
      c.restore();
      // 枠
      c.strokeStyle = T.frame; c.lineWidth = T.frameW;
      c.strokeRect(x - 1, y - 1, CELL_W + 2, CELL_H * 3 + 2);
      c.restore();
    }
    // 入賞ライン
    if (this.wins.length) {
      const t = now - this.winT0;
      const a = 0.55 + 0.45 * Math.sin(t / 90);
      for (const w of this.wins) {
        const ln = LINES[w.line];
        c.save();
        c.globalAlpha = a; c.strokeStyle = w.color; c.lineWidth = 7; c.lineCap = 'round';
        c.shadowColor = w.color; c.shadowBlur = 18;
        c.beginPath();
        ln.forEach((row, i) => {
          const cx = GAP + i * (CELL_W + GAP) + CELL_W / 2, cy = PAD_Y + row * CELL_H + CELL_H / 2;
          const p = this.point(i, cx, cy);
          if (i === 0) { const a = this.point(0, cx - CELL_W / 2 - GAP / 2, cy); c.moveTo(a.x, a.y); }
          c.lineTo(p.x, p.y);
          if (i === 2) { const b = this.point(2, cx + CELL_W / 2 + GAP / 2, cy); c.lineTo(b.x, b.y); }
        });
        c.stroke(); c.restore();
      }
    }
    // 有効ライン表示（左右の小ランプ）
    if (T.bare) return;
    c.fillStyle = T.lamp;
    for (let row = 0; row < 3; row++) {
      const py = PAD_Y + row * CELL_H + CELL_H / 2;
      c.beginPath(); c.arc(GAP / 2, py, 4, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(REELS_W - GAP / 2, py, 4, 0, Math.PI * 2); c.fill();
    }
  }
}
