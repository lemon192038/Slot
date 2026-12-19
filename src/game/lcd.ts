// 液晶演出エンジン（Canvas 2D）: 背景ステージ・カットイン・ステップアップ・上乗せ表示など
import type { Mode } from '@core/machine.ts';
import { star, heart } from './sublcd.ts';

export const LW = 960, LH = 540;

interface Effect { t0: number; dur: number; z: number; draw(c: CanvasRenderingContext2D, t: number, k: number): void }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; g: number }

export interface Hud {
  mode: Mode; sinceHit: number; remain: number; chainGot: number; wins: number; fbRight: boolean;
  czLeft: number; chgLeft: number; epLeft: number; btlLeft: number; btlPts: number; odLeft: number;
  ljLeft: number; ljPts: number; ljBoost: boolean; bonusPay: number; bonusCap: number; uatCount: number;
}

const PAL: Record<string, [string, string, string]> = {
  blue: ['#0af', '#04f', '#bff'], green: ['#2f8', '#083', '#cfe'], red: ['#f33', '#900', '#fdd'],
  gold: ['#fd3', '#a60', '#ffe'], purple: ['#c6f', '#60c', '#f0dfff'], rainbow: ['#f0f', '#0ff', '#fff'],
};

export class Lcd {
  ctx: CanvasRenderingContext2D;
  effects: Effect[] = [];
  particles: Particle[] = [];
  hud: Hud = {
    mode: 'NORMAL', sinceHit: 0, remain: 0, chainGot: 0, wins: 0, fbRight: false, czLeft: 0, chgLeft: 0, epLeft: 0,
    btlLeft: 0, btlPts: 0, odLeft: 0, ljLeft: 0, ljPts: 0, ljBoost: false, bonusPay: 0, bonusCap: 0, uatCount: 0,
  };
  shakeUntil = 0; shakeAmp = 0;
  modeT0 = performance.now();
  expr: 'idle' | 'happy' | 'surprise' | 'serious' = 'idle';
  exprUntil = 0;
  naviOrder: number[] | null = null;
  aimText: string | null = null;
  blackout = false;
  private city: { x: number; w: number; h: number; win: number[] }[] = [];
  private stars: { x: number; y: number; z: number }[] = [];

  constructor(public canvas: HTMLCanvasElement) {
    const scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = LW * scale; canvas.height = LH * scale;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.scale(scale, scale);
    let x = 0;
    while (x < LW + 100) {
      const w = 30 + Math.random() * 70, h = 60 + Math.random() * 180;
      this.city.push({ x, w, h, win: Array.from({ length: 30 }, () => Math.random()) });
      x += w + 4;
    }
    for (let i = 0; i < 180; i++) this.stars.push({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() });
  }

  setMode(m: Mode) { if (m !== this.hud.mode) { this.hud.mode = m; this.modeT0 = performance.now(); } }
  face(e: Lcd['expr'], ms = 2000) { this.expr = e; this.exprUntil = performance.now() + ms; }
  shake(amp = 12, ms = 400) { this.shakeAmp = amp; this.shakeUntil = performance.now() + ms; }
  clearEffects() { this.effects = []; }

  private push(dur: number, draw: Effect['draw'], z = 1) {
    this.effects.push({ t0: performance.now(), dur, z, draw });
    this.effects.sort((a, b) => a.z - b.z);
  }

  burst(x: number, y: number, color: string, n = 60, speed = 9) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random());
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: 40 + Math.random() * 40, color, size: 2 + Math.random() * 4, g: 0.12 });
    }
  }

  flash(color = '#fff', dur = 300) {
    this.push(dur, (c, _t, k) => { c.globalAlpha = 1 - k; c.fillStyle = color; c.fillRect(0, 0, LW, LH); }, 50);
  }

  /** 斜めカットイン */
  cutin(text: string, pal: keyof typeof PAL = 'blue', sub = '') {
    const [c1, c2, c3] = PAL[pal];
    this.shake(10, 300);
    this.push(1700, (c, t, k) => {
      const inK = Math.min(1, t / 180), outK = k > 0.85 ? (k - 0.85) / 0.15 : 0;
      c.save();
      c.translate(LW / 2, LH / 2); c.rotate(-0.12);
      const bw = LW * 1.4, bh = 170 * (1 - outK);
      const off = (1 - easeOut(inK)) * LW * 1.2 - outK * LW * 1.2;
      c.translate(off, 0);
      const g = c.createLinearGradient(0, -bh / 2, 0, bh / 2);
      g.addColorStop(0, c2); g.addColorStop(0.5, pal === 'rainbow' ? `hsl(${t / 3 % 360},100%,50%)` : c1); g.addColorStop(1, c2);
      c.fillStyle = g; c.fillRect(-bw / 2, -bh / 2, bw, bh);
      // 集中線
      c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 2;
      for (let i = 0; i < 26; i++) {
        const yy = ((i * 37 + t * 0.9) % bh) - bh / 2, xx = ((i * 211 + t * 2.5) % bw) - bw / 2;
        c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx + 160, yy); c.stroke();
      }
      c.fillStyle = c3; c.fillRect(-bw / 2, -bh / 2 - 6, bw, 6); c.fillRect(-bw / 2, bh / 2, bw, 6);
      c.font = '900 92px "Hiragino Kaku Gothic StdN","Noto Sans JP","Yu Gothic",sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const sc = 1 + Math.max(0, 0.4 - t / 400);
      c.scale(sc, sc);
      c.lineWidth = 12; c.strokeStyle = '#000'; c.strokeText(text, 0, sub ? -16 : 0);
      c.fillStyle = '#fff'; c.shadowColor = c1; c.shadowBlur = 25; c.fillText(text, 0, sub ? -16 : 0);
      if (sub) { c.font = '800 34px sans-serif'; c.shadowBlur = 0; c.fillStyle = c3; c.fillText(sub, 0, 52); }
      c.restore();
    }, 20);
  }

  /** ステップアップ予告（level 1〜5） */
  stepup(level: number) {
    const cols = ['#3af', '#2e8', '#f44', '#fc2', 'rainbow'];
    for (let i = 0; i < level; i++) {
      const delay = i * 380;
      setTimeout(() => {
        this.push(2600 - delay, (c, t, k) => {
          const col = cols[i];
          const a = Math.min(1, t / 120) * (k > 0.85 ? (1 - k) / 0.15 : 1);
          c.save(); c.globalAlpha = a;
          const w = 150, h = 210, x = 110 + i * 160, y = LH / 2 - h / 2 - 30;
          const sc = 1 + Math.max(0, 0.3 - t / 300);
          c.translate(x + w / 2, y + h / 2); c.scale(sc, sc);
          c.fillStyle = col === 'rainbow' ? `hsl(${t / 2 % 360},90%,55%)` : col;
          c.shadowColor = c.fillStyle as string; c.shadowBlur = 30;
          c.beginPath(); c.moveTo(-w / 2 + 20, -h / 2); c.lineTo(w / 2, -h / 2); c.lineTo(w / 2 - 20, h / 2); c.lineTo(-w / 2, h / 2); c.closePath(); c.fill();
          c.shadowBlur = 0; c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(-w / 2 + 10, -20, w - 20, 40);
          c.fillStyle = '#fff'; c.font = '900 30px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText(`STEP ${i + 1}`, 0, 0);
          c.restore();
        }, 15);
        this.face(i >= 2 ? 'surprise' : 'serious', 1200);
      }, delay);
    }
  }

  /** 大タイトル（AT突入・ボーナスなど） */
  title(main: string, sub: string, pal: keyof typeof PAL = 'gold', dur = 3200) {
    const [c1, c2, c3] = PAL[pal];
    this.flash('#fff', 400);
    this.shake(18, 600);
    this.burst(LW / 2, LH / 2, c1, 140, 14);
    this.face('happy', dur);
    this.push(dur, (c, t, k) => {
      c.save();
      const a = k > 0.88 ? (1 - k) / 0.12 : 1;
      c.globalAlpha = a;
      c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(0, 0, LW, LH);
      // 放射光
      c.translate(LW / 2, LH / 2);
      c.save(); c.rotate(t / 1500);
      for (let i = 0; i < 18; i++) {
        c.rotate(Math.PI * 2 / 18);
        c.fillStyle = pal === 'rainbow' ? `hsla(${(i * 20 + t / 5) % 360},100%,60%,0.25)` : hexA(c1, 0.22);
        c.beginPath(); c.moveTo(0, 0); c.lineTo(900, -60); c.lineTo(900, 60); c.closePath(); c.fill();
      }
      c.restore();
      const sc = t < 300 ? 3 - 2 * easeOut(t / 300) : 1 + 0.02 * Math.sin(t / 120);
      c.scale(sc, sc);
      c.font = 'italic 900 104px "Arial Black",Impact,sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const g = c.createLinearGradient(0, -60, 0, 60);
      if (pal === 'rainbow') for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(i * 60 + t / 4) % 360},100%,60%)`);
      else { g.addColorStop(0, c3); g.addColorStop(0.5, c1); g.addColorStop(1, c2); }
      c.lineWidth = 16; c.strokeStyle = '#000'; c.strokeText(main, 0, -20);
      c.shadowColor = c1; c.shadowBlur = 40; c.fillStyle = g; c.fillText(main, 0, -20);
      c.shadowBlur = 0;
      if (sub) {
        c.font = '900 40px "Noto Sans JP",sans-serif'; c.lineWidth = 8; c.strokeText(sub, 0, 70);
        c.fillStyle = '#fff'; c.fillText(sub, 0, 70);
      }
      c.restore();
    }, 30);
  }

  /** 上乗せ「+30枚」「+30G」 */
  addPop(n: number, unit = '枚') {
    this.burst(LW / 2, LH / 2 + 20, n >= 50 ? '#f4f' : '#fd3', 70, 11);
    this.shake(8, 250);
    this.face('happy', 1500);
    this.push(1900, (c, t, k) => {
      c.save();
      const a = k > 0.8 ? (1 - k) / 0.2 : 1;
      c.globalAlpha = a;
      c.translate(LW / 2, LH / 2 + 20);
      const sc = t < 220 ? 0.2 + 1.3 * easeOut(t / 220) : 1.5 - 0.5 * Math.min(1, (t - 220) / 200);
      c.scale(sc, sc);
      c.font = 'italic 900 120px "Arial Black",Impact,sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const g = c.createLinearGradient(0, -60, 0, 60);
      g.addColorStop(0, '#fff'); g.addColorStop(0.5, n >= 50 ? '#f6f' : '#ffd84a'); g.addColorStop(1, n >= 50 ? '#80f' : '#e07000');
      c.lineWidth = 14; c.strokeStyle = '#200'; c.strokeText(`+${n}${unit}`, 0, 0);
      c.fillStyle = g; c.shadowColor = '#ff0'; c.shadowBlur = 30; c.fillText(`+${n}${unit}`, 0, 0);
      c.restore();
    }, 25);
  }

  message(text: string, color = '#fff', dur = 1600, y = LH - 70) {
    this.push(dur, (c, t, k) => {
      c.save();
      c.globalAlpha = Math.min(1, t / 150) * (k > 0.8 ? (1 - k) / 0.2 : 1);
      c.font = '900 44px "Noto Sans JP",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 9; c.strokeStyle = 'rgba(0,0,0,0.85)'; c.strokeText(text, LW / 2, y);
      c.fillStyle = color; c.shadowColor = color; c.shadowBlur = 18; c.fillText(text, LW / 2, y);
      c.restore();
    }, 10);
  }

  /** ガセ含むチャンス示唆の小演出（画面ノイズ） */
  glitch(ms = 500) {
    this.push(ms, (c, t) => {
      for (let i = 0; i < 8; i++) {
        const y = (Math.sin(t * 0.05 + i * 7) * 0.5 + 0.5) * LH;
        c.fillStyle = `rgba(${i % 2 ? '0,255,255' : '255,0,128'},0.25)`;
        c.fillRect(0, y, LW, 6 + (i % 3) * 5);
      }
    }, 40);
  }

  /** フリーズ演出（暗転→ひび→閃光） */
  freezeFx(total = 5200) {
    this.blackout = true;
    this.push(total, (c, t) => {
      c.fillStyle = '#000'; c.fillRect(0, 0, LW, LH);
      if (t > 1500) {
        const k = Math.min(1, (t - 1500) / 2500);
        c.strokeStyle = `rgba(160,220,255,${k})`; c.lineWidth = 3; c.shadowColor = '#8ff'; c.shadowBlur = 20;
        let x = LW / 2, y = LH / 2;
        c.beginPath(); c.moveTo(x, y);
        for (let i = 0; i < 40 * k; i++) { x += Math.sin(i * 12.9898) * 40; y += Math.cos(i * 78.233) * 30; c.lineTo(x, y); }
        c.stroke(); c.shadowBlur = 0;
        c.font = '900 40px sans-serif'; c.fillStyle = `rgba(255,255,255,${k})`; c.textAlign = 'center';
        c.fillText('―― 接続を確認 ――', LW / 2, LH - 60);
      }
    }, 60);
    setTimeout(() => { this.blackout = false; }, total);
  }

  render(now: number) {
    const c = this.ctx;
    c.save();
    if (now < this.shakeUntil) {
      const a = this.shakeAmp * (this.shakeUntil - now) / 400;
      c.translate((Math.random() - 0.5) * a, (Math.random() - 0.5) * a);
    }
    this.background(c, now);
    this.mascot(c, now);
    this.drawHud(c, now);
    // 演出レイヤ
    this.effects = this.effects.filter(e => now - e.t0 < e.dur);
    for (const e of this.effects) {
      const t = now - e.t0;
      if (t < 0) continue;
      c.save(); e.draw(c, t, t / e.dur); c.restore();
    }
    // パーティクル
    this.particles = this.particles.filter(p => p.life < p.max);
    c.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      p.life++; p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= 0.985;
      c.globalAlpha = 1 - p.life / p.max;
      c.fillStyle = p.color;
      c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI * 2); c.fill();
    }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    this.overlays(c, now);
    c.restore();
  }

  private background(c: CanvasRenderingContext2D, now: number) {
    const m = this.hud.mode, t = now / 1000;
    if (this.blackout) { c.fillStyle = '#000'; c.fillRect(0, 0, LW, LH); return; }
    const sky = (top: string, bottom: string) => { const g = c.createLinearGradient(0, 0, 0, LH); g.addColorStop(0, top); g.addColorStop(1, bottom); c.fillStyle = g; c.fillRect(0, 0, LW, LH); };
    if (m === 'NORMAL' || m === 'CHG' || m === 'EP') {
      // パステルの空・雲・星のお城（オリジナル）
      if (m === 'EP') sky('#b9a6ff', '#ffd6ec'); else if (m === 'CHG') sky('#ffe58a', '#ffb3dc'); else sky('#8fd3ff', '#ffe0f0');
      c.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 6; i++) cloud(c, ((i * 190 + t * (10 + i * 3)) % (LW + 300)) - 150, 60 + (i % 3) * 55, 26 + (i % 2) * 10);
      this.castle(c, LW / 2, LH - 70, m === 'EP' ? '#d6b8ff' : '#ffc2de');
      c.fillStyle = '#ffd9ec'; c.beginPath(); c.ellipse(LW / 2, LH + 40, LW * 0.75, 120, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffb3d1';
      for (let i = 0; i < 10; i++) heart(c, ((i * 113 + t * 30) % LW), LH - 40 - Math.abs(Math.sin(t * 2 + i)) * 20, 9);
      if (m === 'CHG') {
        // チャージの光
        for (let i = 0; i < 24; i++) {
          const k = ((i / 24) + t * 0.7) % 1;
          c.globalAlpha = 1 - k; c.fillStyle = '#fff59a';
          star(c, LW / 2 + Math.cos(i * 2.4) * k * 520, LH / 2 + Math.sin(i * 2.4) * k * 300, 6 + k * 14); c.fill();
        }
        c.globalAlpha = 1;
      }
    } else if (m === 'CZ') {
      sky('#ff8fb1', '#ffcf6b');
      c.save(); c.translate(LW / 2, LH / 2);
      for (let i = 0; i < 20; i++) { c.rotate(Math.PI / 10); c.fillStyle = i % 2 ? 'rgba(255,255,255,0.22)' : 'rgba(255,90,140,0.15)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(900, -70 - Math.sin(t * 3 + i) * 20); c.lineTo(900, 70); c.fill(); }
      c.restore();
      this.duo(c, now);
    } else if (m === 'BIG' || m === 'REG') {
      const g = c.createRadialGradient(LW / 2, LH / 2, 10, LW / 2, LH / 2, 620);
      g.addColorStop(0, m === 'BIG' ? '#fff6c8' : '#e3f6ff'); g.addColorStop(0.5, m === 'BIG' ? '#ffb347' : '#7fc8ff'); g.addColorStop(1, m === 'BIG' ? '#ff6fa5' : '#7a6bff');
      c.fillStyle = g; c.fillRect(0, 0, LW, LH);
      c.save(); c.translate(LW / 2, LH / 2); c.rotate(t * 0.3);
      for (let i = 0; i < 24; i++) { c.rotate(Math.PI / 12); c.fillStyle = 'rgba(255,255,255,0.14)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(800, -50); c.lineTo(800, 50); c.fill(); }
      c.restore();
      this.starfield(c, now, 0.8, '#fff');
    } else if (m === 'AT' || m === 'BTL') {
      sky(m === 'BTL' ? '#ff6f9f' : '#ff9ccf', m === 'BTL' ? '#5b2dbd' : '#9d8bff');
      this.starfield(c, now, 2.2, '#fff', true);
      // 虹の道
      for (let b = 0; b < 6; b++) {
        c.strokeStyle = `hsla(${b * 50},100%,75%,0.55)`; c.lineWidth = 16;
        c.beginPath(); c.ellipse(LW / 2, LH + 160, 560 - b * 16, 320 - b * 16, 0, Math.PI, 0); c.stroke();
      }
      if (m === 'BTL') this.versus(c, now, this.hud.btlPts, this.hud.btlLeft, 'SHOOT CHANCE');
    } else if (m === 'OD') {
      sky('#ffe680', '#ff7ad1');
      for (let i = 0; i < 40; i++) {
        const x = (i * 97 + t * 160) % (LW + 60) - 30, y = (i * 53) % LH;
        c.fillStyle = `hsl(${(i * 37 + t * 90) % 360},100%,70%)`; star(c, x, y + Math.sin(t * 3 + i) * 12, 10 + (i % 4) * 4); c.fill();
      }
    } else if (m === 'LJ') {
      sky('#2a0f4d', '#0b0618');
      this.starfield(c, now, 1.4, '#e3c6ff', true);
      const p = 0.5 + 0.5 * Math.sin(t * 5);
      const v = c.createRadialGradient(LW / 2, LH / 2, 120, LW / 2, LH / 2, 620);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(255,40,140,${0.25 + p * 0.3})`);
      c.fillStyle = v; c.fillRect(0, 0, LW, LH);
      this.versus(c, now, this.hud.ljPts, this.hud.ljLeft, 'FINAL JUDGE');
    } else if (m === 'UAT') {
      sky('#fff', '#ffe6fb');
      for (let b = 0; b < 7; b++) {
        c.beginPath();
        for (let x = 0; x <= LW; x += 16) {
          const y = 120 + b * 48 + Math.sin(x / 120 + t * (1 + b * 0.3)) * 40 + Math.sin(x / 47 - t * 2) * 12;
          x ? c.lineTo(x, y) : c.moveTo(x, y);
        }
        c.lineTo(LW, LH); c.lineTo(0, LH); c.closePath();
        c.fillStyle = `hsla(${(b * 50 + t * 40) % 360},100%,70%,0.22)`; c.fill();
      }
      this.starfield(c, now, 2.8, '#ffd23f', true);
    }
  }

  /** お城のシルエット */
  private castle(c: CanvasRenderingContext2D, x: number, base: number, col: string) {
    c.save(); c.fillStyle = col; c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 3;
    const tower = (tx: number, w: number, h: number, roof: string) => {
      c.fillStyle = col; c.fillRect(tx - w / 2, base - h, w, h);
      c.fillStyle = roof; c.beginPath(); c.moveTo(tx - w / 2 - 8, base - h); c.lineTo(tx, base - h - w * 1.1); c.lineTo(tx + w / 2 + 8, base - h); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.9)'; c.beginPath(); c.arc(tx, base - h + 30, 8, Math.PI, 0); c.rect(tx - 8, base - h + 30, 16, 14); c.fill();
    };
    c.fillStyle = col; c.fillRect(x - 170, base - 120, 340, 120);
    tower(x - 150, 50, 190, '#c79bff'); tower(x + 150, 50, 190, '#c79bff'); tower(x, 70, 250, '#ff7aa8');
    tower(x - 70, 40, 160, '#8fd3ff'); tower(x + 70, 40, 160, '#8fd3ff');
    c.fillStyle = '#fff'; c.beginPath(); c.arc(x, base - 40, 26, Math.PI, 0); c.rect(x - 26, base - 40, 52, 40); c.fill();
    c.restore();
  }

  /** CZ: ふたりのシルエット（デュオ） */
  private duo(c: CanvasRenderingContext2D, now: number) {
    const t = now / 1000;
    for (const [x, col, dir] of [[LW * 0.3, '#ffffff', 1], [LW * 0.7, '#ffe36e', -1]] as const) {
      c.save(); c.translate(x, LH / 2 + 40 + Math.sin(t * 3 + x) * 8);
      c.fillStyle = col; c.globalAlpha = 0.85;
      c.beginPath(); c.arc(0, -90, 42, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.moveTo(-40, -50); c.lineTo(40, -50); c.lineTo(70, 70); c.lineTo(-70, 70); c.closePath(); c.fill();
      c.globalAlpha = 1; c.fillStyle = '#ff4f8b'; star(c, dir * 60, -110, 16); c.fill();
      c.restore();
    }
    c.save(); c.font = 'italic 900 70px "Arial Black",Impact,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 10; c.strokeStyle = '#fff'; c.strokeText('DUO', LW / 2, LH / 2 + 30); c.fillStyle = '#ff3d7f'; c.fillText('DUO', LW / 2, LH / 2 + 30);
    c.restore();
  }

  /** バトル: VS とポイントゲージ */
  private versus(c: CanvasRenderingContext2D, now: number, pts: number, left: number, label: string) {
    const t = now / 1000;
    c.save();
    // 敵（オリジナルの影の魔物）
    c.translate(LW * 0.72, LH / 2 + 10 + Math.sin(t * 2) * 6);
    c.fillStyle = 'rgba(30,10,60,0.85)';
    c.beginPath(); c.moveTo(-90, 110); c.quadraticCurveTo(-110, -40, 0, -120); c.quadraticCurveTo(110, -40, 90, 110); c.quadraticCurveTo(0, 80, -90, 110); c.fill();
    c.fillStyle = '#ff3b7a'; c.beginPath(); c.ellipse(-30, -30, 14, 8, 0.3, 0, Math.PI * 2); c.ellipse(30, -30, 14, 8, -0.3, 0, Math.PI * 2); c.fill();
    c.restore();
    c.save(); c.font = 'italic 900 110px "Arial Black",Impact,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 12; c.strokeStyle = '#2a0b3d'; c.strokeText('VS', LW * 0.45, LH / 2 + 20);
    c.fillStyle = '#ffd23f'; c.fillText('VS', LW * 0.45, LH / 2 + 20); c.restore();
    // ゲージ
    const k = Math.min(1, pts / 100);
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.45)'; rr(c, 60, LH - 92, LW - 120, 34, 17); c.fill();
    const g = c.createLinearGradient(60, 0, LW - 60, 0); g.addColorStop(0, '#7ad3ff'); g.addColorStop(0.5, '#ff7ad1'); g.addColorStop(1, '#ffd23f');
    c.fillStyle = g; rr(c, 64, LH - 88, Math.max(26, (LW - 128) * k), 26, 13); c.fill();
    c.font = '900 24px "Noto Sans JP",sans-serif'; c.fillStyle = '#fff'; c.textBaseline = 'middle';
    c.fillText(`${label}  残り${Math.max(0, left)}G`, 72, LH - 112);
    c.textAlign = 'right'; c.fillText(`パワー ${pts}`, LW - 72, LH - 112);
    c.restore();
  }

  private starfield(c: CanvasRenderingContext2D, now: number, speed: number, color: string, streak = false) {
    c.fillStyle = color; c.strokeStyle = color;
    for (const s of this.stars) {
      s.z -= speed * 0.004;
      if (s.z <= 0.02) { s.z = 1; s.x = Math.random() * 2 - 1; s.y = Math.random() * 2 - 1; }
      const px = LW / 2 + (s.x / s.z) * LW * 0.25, py = LH / 2 + (s.y / s.z) * LH * 0.25;
      if (px < 0 || px > LW || py < 0 || py > LH) continue;
      const size = (1 - s.z) * 3;
      c.globalAlpha = 1 - s.z;
      if (streak) {
        const z2 = s.z + speed * 0.02;
        c.lineWidth = size;
        c.beginPath(); c.moveTo(px, py); c.lineTo(LW / 2 + (s.x / z2) * LW * 0.25, LH / 2 + (s.y / z2) * LH * 0.25); c.stroke();
      } else c.fillRect(px, py, size, size);
    }
    c.globalAlpha = 1;
    void now;
  }

  private gridFloor(c: CanvasRenderingContext2D, now: number, color: string, alpha: number) {
    const horizon = LH * 0.68;
    c.save();
    c.strokeStyle = color; c.globalAlpha = alpha; c.lineWidth = 1.5;
    const off = (now / 600) % 1;
    for (let i = 0; i < 14; i++) {
      const k = (i + off) / 14, y = horizon + (LH - horizon) * k * k;
      c.globalAlpha = alpha * k; c.beginPath(); c.moveTo(0, y); c.lineTo(LW, y); c.stroke();
    }
    c.globalAlpha = alpha * 0.6;
    for (let i = -12; i <= 12; i++) { c.beginPath(); c.moveTo(LW / 2 + i * 12, horizon); c.lineTo(LW / 2 + i * 140, LH); c.stroke(); }
    c.restore();
  }

  /** ナビゲーターAI「ルミ」（オリジナルのオーブ型キャラクター） */
  private mascot(c: CanvasRenderingContext2D, now: number) {
    if (this.blackout) return;
    if (now > this.exprUntil) this.expr = 'idle';
    const t = now / 1000, x = LW - 100, y = LH - 175 + Math.sin(t * 2) * 8;
    const m = this.hud.mode;
    if (m === 'BTL' || m === 'LJ' || m === 'CZ') return;
    const col = m === 'UAT' ? `hsl(${t * 80 % 360},100%,65%)` : m === 'BIG' || m === 'REG' ? '#ffd84a' : m === 'OD' ? '#d07bff' : '#ff8ac0';
    c.save();
    c.translate(x, y);
    const glow = c.createRadialGradient(0, 0, 10, 0, 0, 90);
    glow.addColorStop(0, col); glow.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalAlpha = 0.5; c.fillStyle = glow; c.fillRect(-90, -90, 180, 180); c.globalAlpha = 1;
    // リング
    c.strokeStyle = col; c.lineWidth = 3;
    c.beginPath(); c.ellipse(0, 0, 70, 18, Math.sin(t) * 0.3, 0, Math.PI * 2); c.stroke();
    const body = c.createRadialGradient(-14, -16, 4, 0, 0, 50);
    body.addColorStop(0, '#ffffff'); body.addColorStop(0.35, col); body.addColorStop(1, '#0b1030');
    c.fillStyle = body; c.beginPath(); c.arc(0, 0, 48, 0, Math.PI * 2); c.fill();
    // 顔
    c.fillStyle = '#0b1030'; c.strokeStyle = '#0b1030'; c.lineWidth = 5; c.lineCap = 'round';
    const blink = (Math.floor(now / 3000) % 2 === 0 && now % 3000 < 120);
    if (this.expr === 'happy') {
      c.beginPath(); c.arc(-16, 0, 8, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      c.beginPath(); c.arc(16, 0, 8, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      c.beginPath(); c.arc(0, 12, 12, 0.1, Math.PI - 0.1); c.stroke();
    } else if (this.expr === 'surprise') {
      c.beginPath(); c.arc(-16, -4, 7, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(16, -4, 7, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(0, 18, 7, 9, 0, 0, Math.PI * 2); c.fill();
    } else if (this.expr === 'serious') {
      c.beginPath(); c.moveTo(-24, -10); c.lineTo(-8, -4); c.stroke(); c.beginPath(); c.moveTo(24, -10); c.lineTo(8, -4); c.stroke();
      c.fillRect(-20, 2, 8, 6); c.fillRect(12, 2, 8, 6);
      c.beginPath(); c.moveTo(-8, 20); c.lineTo(8, 20); c.stroke();
    } else if (blink) {
      c.beginPath(); c.moveTo(-22, -2); c.lineTo(-10, -2); c.stroke(); c.beginPath(); c.moveTo(10, -2); c.lineTo(22, -2); c.stroke();
    } else {
      c.beginPath(); c.ellipse(-16, -2, 6, 9, 0, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(16, -2, 6, 9, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(0, 14, 7, 0.2, Math.PI - 0.2); c.stroke();
    }
    c.restore();
  }

  private drawHud(c: CanvasRenderingContext2D, now: number) {
    if (this.blackout) return;
    const h = this.hud;
    const label: Record<Mode, [string, string]> = {
      NORMAL: ['STELLA LAND', '#ff5fa2'], CHG: ['STAR CHARGE', '#ff9f1a'], CZ: ['DUO MISSION', '#ff3d7f'], EP: ['MEMORY EPISODE', '#8a5cff'],
      BIG: ['LINK BIG', '#ff8a00'], REG: ['LINK REG', '#2a9dff'], AT: ['LINK RUSH', '#ff3d9a'], BTL: ['SHOOT CHANCE', '#ff3d7f'],
      OD: ['STAR PARADE', '#ff7a00'], LJ: ['FINAL JUDGE', '#ff4fb0'], UAT: ['ASTRAL RUSH', '#fff'],
    };
    const [txt, col] = label[h.mode];
    c.save();
    c.fillStyle = 'rgba(255,255,255,0.85)'; rr(c, 10, 8, 400, 50, 25); c.fill();
    c.strokeStyle = '#ff9cc8'; c.lineWidth = 3; c.stroke();
    c.fillStyle = h.mode === 'UAT' ? `hsl(${now / 8 % 360},90%,55%)` : col;
    c.font = 'italic 900 32px "Arial Black",Impact,sans-serif'; c.textBaseline = 'middle';
    c.fillText(txt, 28, 34);
    c.textAlign = 'right';
    let right = '';
    if (h.mode === 'NORMAL') right = `${h.sinceHit}G`;
    else if (h.mode === 'CHG') right = `チャージ 残り${h.chgLeft}G`;
    else if (h.mode === 'CZ') right = `残り ${h.czLeft}G`;
    else if (h.mode === 'EP') right = `AT確定まで ${h.epLeft}G`;
    else if (h.mode === 'BIG' || h.mode === 'REG') right = `${h.bonusPay} / ${h.bonusCap}枚`;
    else if (h.mode === 'AT' || h.mode === 'BTL') right = `残り ${Math.max(0, h.remain)}枚`;
    else if (h.mode === 'OD') right = `残り${h.odLeft}G  差枚${Math.max(0, h.remain)}枚`;
    else if (h.mode === 'UAT') right = `残り ${Math.max(0, h.remain)}枚`;
    else if (h.mode === 'LJ') right = h.ljBoost ? '勝率アップ中!' : 'JUDGE...';
    c.fillStyle = 'rgba(255,255,255,0.85)'; rr(c, LW - 400, 8, 390, 50, 25); c.fill(); c.stroke();
    c.font = '900 28px "Noto Sans JP",sans-serif'; c.fillStyle = '#d0346f'; c.fillText(right, LW - 28, 34);
    if (['AT', 'BTL', 'OD', 'UAT', 'LJ'].includes(h.mode) || h.chainGot > 0) {
      c.fillStyle = 'rgba(255,255,255,0.85)'; rr(c, LW - 300, 64, 290, 40, 20); c.fill();
      c.font = '800 23px "Noto Sans JP",sans-serif'; c.fillStyle = '#ff7a00';
      c.fillText(`獲得 ${h.chainGot}枚`, LW - 28, 85);
      // 勝利数の星
      if (h.mode !== 'UAT') {
        c.textAlign = 'left';
        for (let i = 0; i < 3; i++) {
          c.fillStyle = i < h.wins ? '#ffd23f' : 'rgba(255,255,255,0.6)'; c.strokeStyle = '#d0346f'; c.lineWidth = 2;
          star(c, 34 + i * 40, 86, 16); c.fill(); c.stroke();
        }
        if (h.fbRight) { c.font = '900 20px "Noto Sans JP",sans-serif'; c.fillStyle = '#fff'; c.strokeStyle = '#d0346f'; c.lineWidth = 5; c.strokeText('JUDGE権利', 150, 86); c.fillText('JUDGE権利', 150, 86); }
      }
    }
    c.restore();
  }

  private overlays(c: CanvasRenderingContext2D, now: number) {
    if (this.naviOrder) {
      const names = ['左', '中', '右'];
      c.save();
      c.fillStyle = 'rgba(255,255,255,0.88)'; rr(c, LW / 2 - 330, LH / 2 - 95, 660, 190, 30); c.fill();
      c.strokeStyle = '#ff7aa8'; c.lineWidth = 5; c.stroke();
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '800 26px "Noto Sans JP",sans-serif'; c.fillStyle = '#d0346f'; c.fillText('押し順ナビ', LW / 2, LH / 2 - 66);
      this.naviOrder.forEach((r, i) => {
        const x = LW / 2 - 200 + r * 200, y = LH / 2 + 18;
        const pulse = 1 + 0.08 * Math.sin(now / 90 + i);
        c.save(); c.translate(x, y); c.scale(pulse, pulse);
        c.fillStyle = i === 0 ? '#ff3d7f' : '#7ad3ff';
        c.font = 'italic 900 96px "Arial Black",Impact,sans-serif';
        c.lineWidth = 10; c.strokeStyle = '#fff'; c.strokeText(String(i + 1), 0, 0); c.fillText(String(i + 1), 0, 0);
        c.restore();
        c.font = '800 22px sans-serif'; c.fillStyle = '#a0305a'; c.fillText(names[r], x, y + 62);
      });
      c.restore();
    }
    if (this.aimText) {
      c.save();
      const a = 0.7 + 0.3 * Math.sin(now / 120);
      c.globalAlpha = a;
      c.font = '900 64px "Noto Sans JP",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 12; c.strokeStyle = '#000'; c.strokeText(this.aimText, LW / 2, LH / 2 + 130);
      const g = c.createLinearGradient(0, LH / 2 + 100, 0, LH / 2 + 160);
      g.addColorStop(0, '#fff'); g.addColorStop(1, '#f33');
      c.fillStyle = g; c.fillText(this.aimText, LW / 2, LH / 2 + 130);
      c.restore();
    }
  }
}

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function cloud(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.arc(x + r, y - r * 0.6, r * 1.15, 0, Math.PI * 2); c.arc(x + r * 2.2, y, r * 0.95, 0, Math.PI * 2); c.rect(x, y - r * 0.2, r * 2.2, r * 1.1); c.fill();
}
function easeOut(k: number) { return 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3); }
function hexA(hex: string, a: number) {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? h.split('').map(x => x + x).join('') : h;
  const n = parseInt(f, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
