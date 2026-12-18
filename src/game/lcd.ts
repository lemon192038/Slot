// 液晶演出エンジン（Canvas 2D）: 背景ステージ・カットイン・ステップアップ・上乗せ表示など
import type { Mode } from '@core/machine.ts';

export const LW = 960, LH = 540;

interface Effect { t0: number; dur: number; z: number; draw(c: CanvasRenderingContext2D, t: number, k: number): void }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; g: number }

export interface Hud {
  mode: Mode; sinceHit: number; atGames: number; chainGot: number; uatSets: number; uatGames: number;
  czLeft: number; bonusPay: number; bonusCap: number; odGames: number; ceiling: number;
}

const PAL: Record<string, [string, string, string]> = {
  blue: ['#0af', '#04f', '#bff'], green: ['#2f8', '#083', '#cfe'], red: ['#f33', '#900', '#fdd'],
  gold: ['#fd3', '#a60', '#ffe'], purple: ['#c6f', '#60c', '#f0dfff'], rainbow: ['#f0f', '#0ff', '#fff'],
};

export class Lcd {
  ctx: CanvasRenderingContext2D;
  effects: Effect[] = [];
  particles: Particle[] = [];
  hud: Hud = { mode: 'NORMAL', sinceHit: 0, atGames: 0, chainGot: 0, uatSets: 0, uatGames: 0, czLeft: 0, bonusPay: 0, bonusCap: 0, odGames: 0, ceiling: 0 };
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

  /** 上乗せ「+30G」 */
  addPop(n: number) {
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
      c.lineWidth = 14; c.strokeStyle = '#200'; c.strokeText(`+${n}G`, 0, 0);
      c.fillStyle = g; c.shadowColor = '#ff0'; c.shadowBlur = 30; c.fillText(`+${n}G`, 0, 0);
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
    if (m === 'NORMAL') {
      const g = c.createLinearGradient(0, 0, 0, LH);
      g.addColorStop(0, '#020616'); g.addColorStop(0.6, '#0b1f4a'); g.addColorStop(1, '#1a0b3a');
      c.fillStyle = g; c.fillRect(0, 0, LW, LH);
      this.starfield(c, now, 0.15, '#9cf');
      // 街並み
      const off = (t * 12) % 200;
      for (const b of this.city) {
        const x = ((b.x - off) % (LW + 200) + LW + 200) % (LW + 200) - 100;
        c.fillStyle = '#060a1c'; c.fillRect(x, LH - 120 - b.h, b.w, b.h + 120);
        c.fillStyle = 'rgba(120,200,255,0.55)';
        for (let i = 0; i < b.win.length; i++) {
          if (b.win[i] < 0.6 || ((b.win[i] * 50 + t) % 7) < 0.3) continue;
          const wx = x + 6 + (i % 4) * (b.w - 12) / 4, wy = LH - 110 - b.h + 10 + Math.floor(i / 4) * 18;
          if (wy < LH - 120) c.fillRect(wx, wy, 5, 7);
        }
      }
      this.gridFloor(c, now, '#2af', 0.5);
    } else if (m === 'CZ') {
      c.fillStyle = '#1a0204'; c.fillRect(0, 0, LW, LH);
      for (let i = 0; i < 14; i++) {
        const k = ((i / 14) + t * 0.6) % 1, r = k * k * 900;
        c.strokeStyle = `hsla(${10 + i * 3},100%,${40 + k * 30}%,${k})`; c.lineWidth = 2 + k * 14;
        c.beginPath(); c.ellipse(LW / 2 + Math.sin(t + i) * 20 * k, LH / 2, r * 1.2, r * 0.75, 0, 0, Math.PI * 2); c.stroke();
      }
      const rg = c.createRadialGradient(LW / 2, LH / 2, 0, LW / 2, LH / 2, 200);
      rg.addColorStop(0, 'rgba(255,200,120,0.9)'); rg.addColorStop(1, 'rgba(255,40,0,0)');
      c.fillStyle = rg; c.fillRect(0, 0, LW, LH);
    } else if (m === 'BIG' || m === 'REG') {
      const g = c.createRadialGradient(LW / 2, LH / 2, 10, LW / 2, LH / 2, 600);
      g.addColorStop(0, m === 'BIG' ? '#ffe9a0' : '#c8f0ff'); g.addColorStop(0.4, m === 'BIG' ? '#c07000' : '#1070c0'); g.addColorStop(1, '#1a0800');
      c.fillStyle = g; c.fillRect(0, 0, LW, LH);
      c.save(); c.translate(LW / 2, LH / 2); c.rotate(t * 0.3);
      for (let i = 0; i < 24; i++) { c.rotate(Math.PI / 12); c.fillStyle = 'rgba(255,255,255,0.08)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(800, -50); c.lineTo(800, 50); c.fill(); }
      c.restore();
      this.starfield(c, now, 0.8, '#fff7c0');
    } else if (m === 'AT' || m === 'LJ') {
      c.fillStyle = m === 'LJ' ? '#160004' : '#000a1e'; c.fillRect(0, 0, LW, LH);
      this.starfield(c, now, 2.2, m === 'LJ' ? '#f55' : '#6cf', true);
      this.gridFloor(c, now * 3, m === 'LJ' ? '#f22' : '#0af', 0.7);
      if (m === 'LJ') {
        const p = 0.5 + 0.5 * Math.sin(t * 6);
        const v = c.createRadialGradient(LW / 2, LH / 2, 200, LW / 2, LH / 2, 600);
        v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(200,0,0,${0.3 + p * 0.4})`);
        c.fillStyle = v; c.fillRect(0, 0, LW, LH);
      }
    } else if (m === 'OD') {
      c.fillStyle = '#12001a'; c.fillRect(0, 0, LW, LH);
      c.save(); c.translate(LW / 2, LH / 2);
      for (let i = 0; i < 60; i++) {
        const a = i * 0.35 + t * 2.4, r = (i * 14 + t * 300) % 700;
        c.fillStyle = `hsla(${290 + (i % 5) * 15},100%,60%,${1 - r / 700})`;
        c.beginPath(); c.arc(Math.cos(a) * r, Math.sin(a) * r * 0.6, 6 + r / 40, 0, Math.PI * 2); c.fill();
      }
      c.restore();
    } else if (m === 'UAT') {
      c.fillStyle = '#02010a'; c.fillRect(0, 0, LW, LH);
      for (let b = 0; b < 5; b++) {
        c.beginPath();
        for (let x = 0; x <= LW; x += 16) {
          const y = 140 + b * 50 + Math.sin(x / 120 + t * (1 + b * 0.3)) * 40 + Math.sin(x / 47 - t * 2) * 12;
          x ? c.lineTo(x, y) : c.moveTo(x, y);
        }
        c.lineTo(LW, LH); c.lineTo(0, LH); c.closePath();
        c.fillStyle = `hsla(${(b * 60 + t * 40) % 360},100%,55%,0.16)`; c.fill();
      }
      this.starfield(c, now, 2.8, '#fff', true);
    }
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
    const col = m === 'UAT' ? `hsl(${t * 80 % 360},100%,65%)` : m === 'CZ' || m === 'LJ' ? '#ff6a5a' : m === 'BIG' || m === 'REG' ? '#ffd84a' : m === 'OD' ? '#d07bff' : '#5ad8ff';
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
      NORMAL: ['STAGE : NEON CITY', '#7cf'], CZ: ['DIVE ZONE', '#f86'], BIG: ['LINK BIG', '#fd5'], REG: ['LINK REG', '#7df'],
      AT: ['LINK RUSH', '#4cf'], OD: ['OVERDRIVE', '#e8f'], UAT: ['ASTRAL RUSH', '#fff'], LJ: ['LAST JUDGE', '#f55'],
    };
    const [txt, col] = label[h.mode];
    c.save();
    // 左上: モード
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, 0, 420, 54);
    c.fillStyle = h.mode === 'UAT' ? `hsl(${now / 8 % 360},100%,70%)` : col;
    c.font = 'italic 900 34px "Arial Black",Impact,sans-serif'; c.textBaseline = 'middle';
    c.fillText(txt, 18, 28);
    // 右上: カウンタ
    c.textAlign = 'right';
    c.font = '800 28px "Noto Sans JP",sans-serif'; c.fillStyle = '#fff';
    let right = '';
    if (h.mode === 'NORMAL') right = `${h.sinceHit}G`;
    else if (h.mode === 'CZ') right = `残り ${h.czLeft}G`;
    else if (h.mode === 'BIG' || h.mode === 'REG') right = `${h.bonusPay} / ${h.bonusCap}枚`;
    else if (h.mode === 'AT') right = `残り ${h.atGames}G`;
    else if (h.mode === 'OD') right = `OD 残り${h.odGames}G  ストック${h.atGames}G`;
    else if (h.mode === 'UAT') right = `SET${h.uatSets}  残り${h.uatGames}G`;
    else if (h.mode === 'LJ') right = 'JUDGE...';
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(LW - 430, 0, 430, 54);
    c.fillStyle = '#fff'; c.fillText(right, LW - 18, 28);
    if (['AT', 'OD', 'UAT', 'LJ'].includes(h.mode) || h.chainGot > 0) {
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(LW - 300, 58, 300, 40);
      c.font = '700 24px "Noto Sans JP",sans-serif'; c.fillStyle = '#ffd84a';
      c.fillText(`獲得 ${h.chainGot}枚`, LW - 18, 78);
    }
    c.restore();
  }

  private overlays(c: CanvasRenderingContext2D, now: number) {
    if (this.naviOrder) {
      const names = ['左', '中', '右'];
      c.save();
      c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(LW / 2 - 330, LH / 2 - 95, 660, 190);
      c.strokeStyle = '#4cf'; c.lineWidth = 4; c.strokeRect(LW / 2 - 330, LH / 2 - 95, 660, 190);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '700 26px "Noto Sans JP",sans-serif'; c.fillStyle = '#9df'; c.fillText('押し順ナビ', LW / 2, LH / 2 - 66);
      this.naviOrder.forEach((r, i) => {
        const x = LW / 2 - 200 + r * 200, y = LH / 2 + 18;
        const pulse = 1 + 0.08 * Math.sin(now / 90 + i);
        c.save(); c.translate(x, y); c.scale(pulse, pulse);
        c.fillStyle = i === 0 ? '#ff3' : '#fff';
        c.font = 'italic 900 96px "Arial Black",Impact,sans-serif';
        c.lineWidth = 10; c.strokeStyle = '#003'; c.strokeText(String(i + 1), 0, 0); c.fillText(String(i + 1), 0, 0);
        c.restore();
        c.font = '700 22px sans-serif'; c.fillStyle = '#cef'; c.fillText(names[r], x, y + 62);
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

function easeOut(k: number) { return 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3); }
function hexA(hex: string, a: number) {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? h.split('').map(x => x + x).join('') : h;
  const n = parseInt(f, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
