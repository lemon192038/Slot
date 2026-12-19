// サブ液晶（リール左）: オリジナルのナビキャラ「ステラ」をCanvasで描画（ちびキャラ風）
import type { Mode } from '@core/machine.ts';

export const SW = 200, SH = 580;
type Expr = 'idle' | 'happy' | 'surprise' | 'serious' | 'cry';

const BG: Record<Mode, [string, string]> = {
  NORMAL: ['#bfe6ff', '#ffe3f1'], CHG: ['#fff2b8', '#ffd1ec'], CZ: ['#ffb3c7', '#ff7aa8'], EP: ['#d9ccff', '#ffd9f0'],
  BIG: ['#fff0a0', '#ffb84d'], REG: ['#c6f0ff', '#8fd3ff'], AT: ['#ffc4e1', '#c9b6ff'], BTL: ['#ff9cb5', '#7a4dff'],
  OD: ['#ffe680', '#ff7ad1'], LJ: ['#5a2d82', '#1b0f33'], UAT: ['#ffffff', '#ffd6f5'],
};

export class SubLcd {
  ctx: CanvasRenderingContext2D;
  mode: Mode = 'NORMAL';
  expr: Expr = 'idle';
  exprUntil = 0;
  bubble: { text: string; until: number } | null = null;
  wins = 0;
  private hearts = Array.from({ length: 14 }, () => ({ x: Math.random() * SW, y: Math.random() * SH, s: 4 + Math.random() * 7, v: 0.3 + Math.random() * 0.6 }));

  constructor(public canvas: HTMLCanvasElement) {
    const scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = SW * scale; canvas.height = SH * scale;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.scale(scale, scale);
  }

  face(e: Expr, ms = 2000) { this.expr = e; this.exprUntil = performance.now() + ms; }
  say(text: string, ms = 2200) { this.bubble = { text, until: performance.now() + ms }; }

  render(now: number) {
    const c = this.ctx, t = now / 1000;
    if (now > this.exprUntil) this.expr = this.mode === 'LJ' || this.mode === 'BTL' || this.mode === 'CZ' ? 'serious' : 'idle';
    const [a, b] = BG[this.mode];
    const g = c.createLinearGradient(0, 0, 0, SH);
    if (this.mode === 'UAT') { g.addColorStop(0, `hsl(${t * 60 % 360},100%,88%)`); g.addColorStop(1, `hsl(${(t * 60 + 120) % 360},100%,85%)`); }
    else { g.addColorStop(0, a); g.addColorStop(1, b); }
    c.fillStyle = g; c.fillRect(0, 0, SW, SH);
    this.scenery(c, t);
    // 漂うハート・星
    for (const h of this.hearts) {
      h.y -= h.v; if (h.y < -10) { h.y = SH + 10; h.x = Math.random() * SW; }
      c.globalAlpha = 0.55; c.fillStyle = this.mode === 'LJ' ? '#c9a7ff' : '#fff';
      heart(c, h.x + Math.sin(t + h.y / 40) * 6, h.y, h.s);
    }
    c.globalAlpha = 1;
    this.chara(c, now, SW / 2, SH - 40 + Math.sin(t * 2.2) * 3);
    // 勝利数（AT中）
    if (['AT', 'BTL', 'OD', 'LJ'].includes(this.mode)) {
      for (let i = 0; i < 3; i++) {
        c.fillStyle = i < this.wins ? '#ffd23f' : 'rgba(255,255,255,0.5)';
        c.strokeStyle = '#a0527a'; c.lineWidth = 2;
        star(c, 40 + i * 60, 34, 16); c.fill(); c.stroke();
      }
    }
    if (this.bubble && now < this.bubble.until) {
      c.save();
      c.font = '800 19px "Hiragino Maru Gothic ProN","Noto Sans JP",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      const w = Math.min(SW - 16, c.measureText(this.bubble.text).width + 28);
      c.fillStyle = '#fff'; c.strokeStyle = '#ff7aa8'; c.lineWidth = 3;
      rr(c, SW / 2 - w / 2, 66, w, 44, 18); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(SW / 2 - 8, 108); c.lineTo(SW / 2 + 8, 108); c.lineTo(SW / 2, 122); c.closePath(); c.fill();
      c.fillStyle = '#d0346f'; c.fillText(this.bubble.text, SW / 2, 88, SW - 30);
      c.restore();
    }
  }

  private scenery(c: CanvasRenderingContext2D, t: number) {
    const m = this.mode;
    if (m === 'NORMAL' || m === 'EP' || m === 'CHG') {
      // お城のシルエットと雲
      c.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 0; i < 3; i++) cloud(c, ((i * 90 + t * 8) % (SW + 120)) - 60, 70 + i * 50, 18 + i * 4);
      c.save(); c.translate(0, SH - 420);
      c.fillStyle = 'rgba(255,170,210,0.55)';
      c.fillRect(30, 200, 140, 120); c.fillRect(20, 170, 36, 150); c.fillRect(144, 170, 36, 150); c.fillRect(82, 140, 36, 180);
      c.fillStyle = 'rgba(200,120,220,0.6)';
      for (const [x, y] of [[38, 170], [162, 170], [100, 140]]) { c.beginPath(); c.moveTo(x - 22, y); c.lineTo(x, y - 40); c.lineTo(x + 22, y); c.fill(); }
      c.restore();
    } else if (m === 'BTL' || m === 'LJ' || m === 'CZ') {
      c.save(); c.translate(SW / 2, SH / 2 - 30);
      for (let i = 0; i < 16; i++) {
        c.rotate(Math.PI / 8);
        c.fillStyle = m === 'LJ' ? 'rgba(255,60,120,0.18)' : 'rgba(255,255,255,0.22)';
        c.beginPath(); c.moveTo(0, 0); c.lineTo(300, -18 - Math.sin(t * 4 + i) * 6); c.lineTo(300, 18); c.fill();
      }
      c.restore();
    } else {
      c.save(); c.translate(SW / 2, SH / 2 - 40); c.rotate(t * 0.4);
      for (let i = 0; i < 12; i++) { c.rotate(Math.PI / 6); c.fillStyle = 'rgba(255,255,255,0.3)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(260, -24); c.lineTo(260, 24); c.fill(); }
      c.restore();
    }
  }

  /** ちびキャラ（足元基準） */
  private chara(c: CanvasRenderingContext2D, now: number, x: number, y: number) {
    const e = this.expr, t = now / 1000;
    const jump = e === 'happy' ? Math.abs(Math.sin(t * 8)) * 10 : 0;
    c.save(); c.translate(x, y - jump); c.scale(1.3, 1.3);
    // 影
    c.fillStyle = 'rgba(80,30,80,0.18)'; c.beginPath(); c.ellipse(0, 4 + jump, 46, 9, 0, 0, Math.PI * 2); c.fill();
    // 脚
    c.fillStyle = '#fff'; c.strokeStyle = '#8a4b6b'; c.lineWidth = 2.5;
    rr(c, -24, -40, 18, 40, 8); c.fill(); c.stroke(); rr(c, 6, -40, 18, 40, 8); c.fill(); c.stroke();
    c.fillStyle = '#ff6fa5'; rr(c, -27, -10, 23, 12, 6); c.fill(); c.stroke(); rr(c, 4, -10, 23, 12, 6); c.fill(); c.stroke();
    // ドレス
    const dg = c.createLinearGradient(0, -130, 0, -35);
    dg.addColorStop(0, '#ffffff'); dg.addColorStop(1, this.mode === 'LJ' ? '#b48cff' : '#ffb3d1');
    c.fillStyle = dg;
    c.beginPath(); c.moveTo(-22, -128); c.lineTo(22, -128); c.lineTo(48, -38); c.quadraticCurveTo(0, -26, -48, -38); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#7ad3ff'; c.beginPath(); c.moveTo(-14, -126); c.lineTo(0, -108); c.lineTo(14, -126); c.closePath(); c.fill();
    c.fillStyle = '#ff4f8b'; star(c, 0, -100, 8); c.fill();
    // 腕
    const wave = e === 'happy' ? Math.sin(t * 10) * 0.6 - 1.2 : e === 'surprise' ? -2 : 0.25;
    c.fillStyle = '#ffe4d4';
    c.save(); c.translate(-22, -118); c.rotate(-wave * 0.6 + 0.3); rr(c, -6, 0, 12, 40, 6); c.fill(); c.stroke(); c.restore();
    c.save(); c.translate(22, -118); c.rotate(wave); rr(c, -6, 0, 12, 40, 6); c.fill(); c.stroke();
    c.fillStyle = '#ffd23f'; star(c, 0, 46, 10); c.fill(); c.restore(); // 星のステッキ
    // 頭
    c.translate(0, -190);
    // 後ろ髪（ラベンダー）
    const hairA = this.mode === 'UAT' ? `hsl(${t * 80 % 360},80%,78%)` : '#c8b5ff', hairB = '#9a7fe0';
    c.fillStyle = hairA; c.strokeStyle = '#6b4fa8';
    c.beginPath(); c.ellipse(0, 10, 66, 70, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    // サイドのお団子
    for (const sx of [-58, 58]) { c.beginPath(); c.arc(sx, -36, 20, 0, Math.PI * 2); c.fill(); c.stroke(); }
    // 顔
    c.fillStyle = '#ffeadf'; c.strokeStyle = '#8a4b6b';
    c.beginPath(); c.ellipse(0, 18, 54, 50, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    // 前髪
    c.fillStyle = hairA; c.strokeStyle = '#6b4fa8';
    c.beginPath(); c.moveTo(-58, 10);
    c.quadraticCurveTo(-56, -48, 0, -50); c.quadraticCurveTo(56, -48, 58, 10);
    c.lineTo(40, -6); c.lineTo(28, 10); c.lineTo(14, -10); c.lineTo(0, 8); c.lineTo(-16, -10); c.lineTo(-30, 10); c.lineTo(-42, -6); c.closePath();
    c.fill(); c.stroke();
    c.fillStyle = hairB; c.globalAlpha = 0.35; c.beginPath(); c.ellipse(-20, -30, 18, 6, -0.4, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
    // 星の髪飾り
    c.fillStyle = '#ffd23f'; c.strokeStyle = '#c98a00'; star(c, 38, -34, 11); c.fill(); c.stroke();
    // 目
    const blink = now % 3600 < 130 && e === 'idle';
    c.strokeStyle = '#3a1d3a'; c.lineWidth = 3.5; c.lineCap = 'round';
    for (const ex of [-22, 22]) {
      if (e === 'happy' || blink) { c.beginPath(); c.arc(ex, 22, 9, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
      else if (e === 'cry') { c.beginPath(); c.moveTo(ex - 9, 20); c.lineTo(ex + 9, 24); c.stroke(); c.fillStyle = '#7ad3ff'; c.beginPath(); c.ellipse(ex, 36, 4, 7, 0, 0, Math.PI * 2); c.fill(); }
      else {
        const sq = e === 'serious' ? 0.7 : 1;
        c.fillStyle = '#5b3aa8'; c.beginPath(); c.ellipse(ex, 22, 10, 13 * sq, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#ff8ac0'; c.beginPath(); c.ellipse(ex, 27, 7, 6 * sq, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(ex - 4, 16, 4, 0, Math.PI * 2); c.fill();
        if (e === 'serious') { c.beginPath(); c.moveTo(ex - 12, 4 + (ex > 0 ? 4 : 0)); c.lineTo(ex + 12, 4 + (ex > 0 ? 0 : 4)); c.stroke(); }
      }
    }
    // 頬
    c.fillStyle = 'rgba(255,120,160,0.45)'; c.beginPath(); c.ellipse(-34, 40, 9, 5, 0, 0, Math.PI * 2); c.ellipse(34, 40, 9, 5, 0, 0, Math.PI * 2); c.fill();
    // 口
    c.strokeStyle = '#a0305a'; c.lineWidth = 3;
    if (e === 'happy') { c.fillStyle = '#ff6f91'; c.beginPath(); c.arc(0, 42, 9, 0, Math.PI); c.fill(); }
    else if (e === 'surprise') { c.fillStyle = '#a0305a'; c.beginPath(); c.ellipse(0, 46, 6, 8, 0, 0, Math.PI * 2); c.fill(); }
    else if (e === 'serious' || e === 'cry') { c.beginPath(); c.moveTo(-6, 46); c.lineTo(6, 46); c.stroke(); }
    else { c.beginPath(); c.arc(0, 40, 6, 0.2, Math.PI - 0.2); c.stroke(); }
    c.restore();
  }
}

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
export function star(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr2 = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); }
  c.closePath();
}
export function heart(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.beginPath(); c.moveTo(x, y + s * 0.9);
  c.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.6, y - s * 1.3, x, y - s * 0.4);
  c.bezierCurveTo(x + s * 0.6, y - s * 1.3, x + s * 1.6, y - s * 0.2, x, y + s * 0.9); c.fill();
}
function cloud(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.arc(x + r, y - r * 0.5, r * 1.1, 0, Math.PI * 2); c.arc(x + r * 2.1, y, r * 0.9, 0, Math.PI * 2); c.fill();
}
