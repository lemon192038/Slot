// IRON SIGHT 液晶（オリジナル演出）。960x540 の論理解像度で描画する。
import type { Mode, SpKind, LcdMode } from '@core/gun.ts';

export const LW = 960, LH = 540;
type Ctx = CanvasRenderingContext2D;

export interface GunHud {
  mode: Mode; lcdG: number; lcdMode: LcdMode; high: boolean; stage: string;
  remain: number; chainGot: number; wins: number; pbRight: boolean;
  czLeft: number; czPts: number; czEnd: boolean; chgLeft: number; epLeft: number;
  scLeft: number; scPts: number; lacLeft: number; spKind: SpKind; spLeft: number; spGot: number;
  pbLeft: number; pbPts: number; ultima: boolean; uatCount: number; pullback: number; sets: number;
}

interface Fx { kind: string; t0: number; dur: number; a?: string; b?: string; color?: string; n?: number; unit?: string }

const STAGE_SKY: Record<string, [string, string, string]> = {
  荒野: ['#2b1a3a', '#c2532a', '#f2b45a'],
  廃都: ['#10161f', '#33465a', '#7d8fa0'],
  酒場: ['#1a0f08', '#4a2a14', '#8a5a2a'],
  公園: ['#0d1f2a', '#2f6a5a', '#9ad0a0'],
  司令塔: ['#1a0505', '#6a1010', '#c03a1a'],
  前線基地: ['#060606', '#3a2a06', '#d09a20'],
};

export class GunLcd {
  ctx: Ctx;
  hud: GunHud = {
    mode: 'NORMAL', lcdG: 0, lcdMode: 'A', high: false, stage: '荒野', remain: 0, chainGot: 0, wins: 0, pbRight: false,
    czLeft: 0, czPts: 0, czEnd: false, chgLeft: 0, epLeft: 0, scLeft: 0, scPts: 0, lacLeft: 0, spKind: 'NB', spLeft: 0, spGot: 0,
    pbLeft: 0, pbPts: 0, ultima: false, uatCount: 0, pullback: 0, sets: 0,
  };
  naviOrder: number[] | null = null;
  aimText: string | null = null;
  private fx: Fx[] = [];
  private shakeUntil = 0; private shakeAmp = 0;
  private flashUntil = 0; private flashColor = '#fff';
  private dust = Array.from({ length: 40 }, () => ({ x: Math.random() * LW, y: Math.random() * LH, v: 0.2 + Math.random() * 0.8 }));

  constructor(canvas: HTMLCanvasElement) {
    const scale = Math.min(2.5, (window.devicePixelRatio || 1) * 1.1);
    canvas.width = LW * scale; canvas.height = LH * scale;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.scale(scale, scale);
  }

  // ---- 演出API ----
  cutin(a: string, color = '#ff8a1f', b = '') { this.fx.push({ kind: 'cutin', t0: performance.now(), dur: 1500, a, b, color }); }
  title(a: string, b: string, color = '#ff8a1f', dur = 3000) { this.fx.push({ kind: 'title', t0: performance.now(), dur, a, b, color }); }
  message(a: string, color = '#fff', dur = 1800) { this.fx = this.fx.filter(f => f.kind !== 'msg'); this.fx.push({ kind: 'msg', t0: performance.now(), dur, a, color }); }
  addPop(n: number, unit = '枚') { this.fx.push({ kind: 'pop', t0: performance.now(), dur: 1600, n, unit }); }
  scope(dur = 1200) { this.fx.push({ kind: 'scope', t0: performance.now(), dur }); }
  stepup(level: number) { this.fx.push({ kind: 'step', t0: performance.now(), dur: 380 * level + 600, n: level }); }
  flash(color = '#fff', ms = 160) { this.flashColor = color; this.flashUntil = performance.now() + ms; }
  shake(amp = 8, ms = 300) { this.shakeAmp = amp; this.shakeUntil = performance.now() + ms; }
  freezeFx(ms: number) { this.fx.push({ kind: 'freeze', t0: performance.now(), dur: ms }); }
  clearEffects() { this.fx = this.fx.filter(f => f.kind === 'title' || f.kind === 'pop'); }

  render(now: number) {
    const c = this.ctx;
    c.save();
    if (now < this.shakeUntil) c.translate((Math.random() - 0.5) * this.shakeAmp, (Math.random() - 0.5) * this.shakeAmp);
    this.bg(c, now);
    this.drawHud(c, now);
    this.fx = this.fx.filter(f => now - f.t0 < f.dur);
    for (const f of this.fx) this.drawFx(c, f, now);
    if (this.naviOrder) this.drawNavi(c, now);
    if (this.aimText) this.banner(c, this.aimText, LH - 70, '#ff3b1f', now);
    if (now < this.flashUntil) { c.globalAlpha = 0.7; c.fillStyle = this.flashColor; c.fillRect(0, 0, LW, LH); c.globalAlpha = 1; }
    c.restore();
  }

  // ---- 背景 ----
  private bg(c: Ctx, now: number) {
    const h = this.hud, m = h.mode;
    if (m === 'NORMAL' || m === 'CHG' || m === 'EP') return this.field(c, now, m === 'EP' ? '荒野' : h.stage, m === 'CHG');
    if (m === 'CZ') return this.squad(c, now);
    if (m === 'SC' || m === 'LAC') return this.scopeBg(c, now, m === 'LAC');
    if (m === 'PB') return this.phantom(c, now);
    if (m === 'SP') return this.special(c, now);
    return this.rush(c, now, m === 'UAT');
  }

  private field(c: Ctx, now: number, stage: string, charge: boolean) {
    const [a, b, d] = STAGE_SKY[stage] ?? STAGE_SKY.荒野;
    const g = c.createLinearGradient(0, 0, 0, LH);
    g.addColorStop(0, a); g.addColorStop(0.6, b); g.addColorStop(1, d);
    c.fillStyle = g; c.fillRect(0, 0, LW, LH);
    // 太陽／月
    c.fillStyle = stage === '廃都' || stage === '公園' ? 'rgba(220,230,255,0.8)' : 'rgba(255,200,120,0.85)';
    c.beginPath(); c.arc(720, 200, 46, 0, Math.PI * 2); c.fill();
    // 地形
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.beginPath(); c.moveTo(0, 380);
    for (let x = 0; x <= LW; x += 40) c.lineTo(x, 370 + Math.sin(x / 90 + 1) * 18 + (stage === '廃都' ? ((x / 40) % 3 === 0 ? -90 : -30) : 0));
    c.lineTo(LW, LH); c.lineTo(0, LH); c.fill();
    if (stage === '廃都' || stage === '司令塔' || stage === '前線基地') {
      c.fillStyle = 'rgba(0,0,0,0.7)';
      for (let i = 0; i < 9; i++) { const x = 40 + i * 105, hh = 80 + ((i * 53) % 120); c.fillRect(x, 380 - hh, 60, hh); }
      c.fillStyle = 'rgba(255,190,80,0.6)';
      for (let i = 0; i < 30; i++) if ((i * 7 + Math.floor(now / 900)) % 5 === 0) c.fillRect(50 + (i % 9) * 105 + (i % 3) * 16, 300 + (i % 4) * 18, 8, 8);
    }
    if (stage === '酒場') {
      c.fillStyle = 'rgba(255,170,60,0.25)';
      for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(150 + i * 220, 90, 50 + Math.sin(now / 400 + i) * 4, 0, Math.PI * 2); c.fill(); }
    }
    // 砂塵
    c.fillStyle = 'rgba(255,220,170,0.35)';
    for (const p of this.dust) { p.x = (p.x + p.v * (charge ? 6 : 1)) % LW; c.fillRect(p.x, p.y, 2, 2); }
    this.scout(c, 150, 420, now);
    if (charge) {
      c.fillStyle = 'rgba(255,140,20,0.18)'; c.fillRect(0, 0, LW, LH);
      this.label(c, 'GUN CHARGE', 480, 120, 56, '#ffb020');
      this.label(c, `残り${this.hud.chgLeft}G  液晶ゲーム数加算中!`, 480, 175, 24, '#fff');
    }
  }

  /** オリジナルキャラクター「レイ」（ゴーグルとスカーフの斥候） */
  private scout(c: Ctx, x: number, y: number, now: number) {
    const bob = Math.sin(now / 500) * 3;
    c.save(); c.translate(x, y + bob);
    c.fillStyle = '#2d3a2a'; c.beginPath(); c.ellipse(0, 40, 46, 60, 0, 0, Math.PI * 2); c.fill();      // 外套
    c.fillStyle = '#ff7a1a'; c.beginPath(); c.moveTo(-34, -6); c.quadraticCurveTo(0, 18, 34, -6); c.lineTo(48, 30); c.lineTo(26, 8); c.quadraticCurveTo(0, 26, -30, 8); c.fill(); // スカーフ
    c.fillStyle = '#f2d2b6'; c.beginPath(); c.arc(0, -40, 32, 0, Math.PI * 2); c.fill();              // 顔
    c.fillStyle = '#c8ccd4'; c.beginPath(); c.arc(0, -50, 35, Math.PI, 0); c.fill();                    // 銀髪
    c.fillRect(-35, -52, 12, 34); c.fillRect(23, -52, 12, 30);
    c.fillStyle = '#3a3a3a'; c.fillRect(-30, -66, 60, 12);                                              // ゴーグル帯
    c.fillStyle = '#7fd0ff'; c.beginPath(); c.arc(-13, -60, 9, 0, Math.PI * 2); c.arc(13, -60, 9, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#4a2c1a'; c.beginPath(); c.arc(-11, -36, 4, 0, Math.PI * 2); c.arc(11, -36, 4, 0, Math.PI * 2); c.fill(); // 目
    c.strokeStyle = '#a05a4a'; c.lineWidth = 2; c.beginPath(); c.arc(0, -24, 6, 0.2, Math.PI - 0.2); c.stroke();
    c.restore();
  }

  private squad(c: Ctx, now: number) {
    const g = c.createLinearGradient(0, 0, 0, LH);
    g.addColorStop(0, '#2a0606'); g.addColorStop(1, '#0a0a0a');
    c.fillStyle = g; c.fillRect(0, 0, LW, LH);
    c.strokeStyle = 'rgba(255,80,40,0.25)'; c.lineWidth = 1;
    for (let x = 0; x < LW; x += 48) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x - 200, LH); c.stroke(); }
    const judge = this.hud.czLeft <= 4;
    this.label(c, judge ? 'JUDGE' : 'SQUAD FIGHT', 480, 92, 58, judge ? '#ffd23f' : '#ff5a2a');
    this.label(c, judge ? '弾痕の数でAT当落を告知!' : `前半 残り${Math.max(0, this.hud.czLeft - 4)}G  サークルに弾を撃ち込め!`, 480, 140, 22, '#fff');
    // 隊員シルエット
    for (let i = 0; i < 4; i++) { c.fillStyle = 'rgba(0,0,0,0.8)'; const x = 220 + i * 170; c.beginPath(); c.arc(x, 300, 26, 0, Math.PI * 2); c.fill(); c.fillRect(x - 30, 326, 60, 110); }
    // 弾痕
    const n = Math.min(20, Math.floor(this.hud.czPts / 20));
    for (let i = 0; i < n; i++) this.hole(c, 120 + (i % 10) * 76, 200 + Math.floor(i / 10) * 60 + ((i * 37) % 20), 14);
    this.label(c, `弾痕 ${n}`, 840, 500, 26, '#ffb020');
    if (this.hud.czEnd) this.label(c, 'LAST SHOT MODE', 480, 470, 40, `hsl(${(now / 5) % 360},100%,60%)`);
  }

  private scopeBg(c: Ctx, now: number, lac: boolean) {
    c.fillStyle = '#0b0e0b'; c.fillRect(0, 0, LW, LH);
    const cx = 480 + Math.sin(now / 700) * 40, cy = 280 + Math.cos(now / 900) * 20;
    const g = c.createRadialGradient(cx, cy, 20, cx, cy, 230);
    g.addColorStop(0, '#5a6a4a'); g.addColorStop(1, '#1a2015');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, 230, 0, Math.PI * 2); c.fill();
    // 標的（オリジナルの影）
    c.fillStyle = 'rgba(0,0,0,0.85)'; c.beginPath(); c.arc(480, 250, 34, 0, Math.PI * 2); c.fill(); c.fillRect(440, 284, 80, 130);
    c.fillStyle = '#ff2020'; c.beginPath(); c.arc(470, 246, 5, 0, Math.PI * 2); c.arc(490, 246, 5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#ff3a2a'; c.lineWidth = 2;
    c.beginPath(); c.arc(cx, cy, 230, 0, Math.PI * 2); c.moveTo(cx - 230, cy); c.lineTo(cx + 230, cy); c.moveTo(cx, cy - 230); c.lineTo(cx, cy + 230); c.stroke();
    for (let i = 1; i <= 4; i++) { c.beginPath(); c.moveTo(cx - 8, cy + i * 40); c.lineTo(cx + 8, cy + i * 40); c.stroke(); }
    this.label(c, lac ? 'LAST CHANCE' : 'TARGET CHANCE', 480, 70, 50, lac ? '#ffd23f' : '#ff5a2a');
    const left = lac ? this.hud.lacLeft : this.hud.scLeft;
    this.label(c, lac ? `残り${left}G  レア役でターゲットチャンス!` : `残り${left}G  小役を引くほどチャンス!`, 480, 112, 22, '#fff');
    if (!lac) this.gauge(c, 120, 490, 720, 20, Math.min(1, this.hud.scPts / 160), '#ff5a2a');
  }

  private phantom(c: Ctx, now: number) {
    const g = c.createLinearGradient(0, 0, LW, LH);
    g.addColorStop(0, '#120020'); g.addColorStop(1, '#3a0050');
    c.fillStyle = g; c.fillRect(0, 0, LW, LH);
    c.fillStyle = `rgba(180,40,255,${0.15 + 0.1 * Math.sin(now / 300)})`;
    c.beginPath(); c.arc(480, 290, 200, 0, Math.PI * 2); c.fill();
    // 仮面の敵（オリジナル）
    c.fillStyle = '#0a0a0a'; c.beginPath(); c.moveTo(380, 470); c.quadraticCurveTo(480, 120, 580, 470); c.fill();
    c.fillStyle = '#d8d8e0'; c.beginPath(); c.ellipse(480, 270, 52, 66, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ff1030'; c.beginPath(); c.ellipse(460, 262, 10, 6, -0.3, 0, Math.PI * 2); c.ellipse(500, 262, 10, 6, 0.3, 0, Math.PI * 2); c.fill();
    this.label(c, 'PHANTOM BATTLE', 480, 72, 52, '#d070ff');
    this.label(c, `上位ATをかけた勝負  残り${this.hud.pbLeft}G${this.hud.ultima ? '  [覚醒中]' : ''}`, 480, 114, 22, '#fff');
    this.gauge(c, 120, 500, 720, 18, Math.min(1, this.hud.pbPts / 160), '#d070ff');
  }

  private special(c: Ctx, now: number) {
    const k = this.hud.spKind;
    const col = k === 'WP' ? '#3ab0ff' : k === 'BE' ? '#ff2a4a' : k === 'SA' ? '#ffb020' : '#7a4aff';
    c.fillStyle = '#050510'; c.fillRect(0, 0, LW, LH);
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2 + now / 900;
      c.strokeStyle = col; c.globalAlpha = 0.25; c.lineWidth = 6;
      c.beginPath(); c.moveTo(480, 280); c.lineTo(480 + Math.cos(a) * 700, 280 + Math.sin(a) * 700); c.stroke();
    }
    c.globalAlpha = 1;
    const names: Record<SpKind, string> = { NB: 'NIGHT RAID', UNB: 'HYPER NIGHT RAID', WP: 'WATER PANIC', SA: 'SNIPER ATTACK', BE: 'BLADE END' };
    this.label(c, names[k], 480, 110, 60, col);
    this.label(c, `上乗せ特化  残り${this.hud.spLeft}G`, 480, 160, 24, '#fff');
    this.label(c, `+${this.hud.spGot}`, 480, 330, 120, '#ffe070');
  }

  private rush(c: Ctx, now: number, uat: boolean) {
    const g = c.createLinearGradient(0, 0, 0, LH);
    if (uat) { g.addColorStop(0, '#3a0800'); g.addColorStop(0.5, '#b03000'); g.addColorStop(1, '#ff9a20'); }
    else { g.addColorStop(0, '#0a1408'); g.addColorStop(1, '#2a3a1a'); }
    c.fillStyle = g; c.fillRect(0, 0, LW, LH);
    c.fillStyle = uat ? 'rgba(255,220,120,0.5)' : 'rgba(255,160,40,0.35)';
    for (let i = 0; i < 30; i++) {
      const y = (i * 61 + now / (uat ? 2 : 5)) % LH;
      c.fillRect((i * 97) % LW, y, 40 + (i % 3) * 20, 3);
    }
    this.label(c, uat ? 'IRON RUSH ∞' : 'IRON RUSH', 480, 90, 64, uat ? '#fff2b0' : '#ff9a1f');
    this.label(c, uat ? '上位AT  純増約7.2枚/G' : '差枚数管理型AT  純増約3.6枚/G', 480, 136, 22, '#fff');
    this.label(c, `${Math.max(0, this.hud.remain)}`, 480, 300, 130, '#fff');
    this.label(c, '残り差枚', 480, 380, 26, '#ffd080');
    this.scout(c, 110, 430, now);
  }

  // ---- HUD ----
  private drawHud(c: Ctx, now: number) {
    const h = this.hud;
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(LW - 210, 14, 196, 46);
    c.strokeStyle = '#ff9a1f'; c.lineWidth = 2; c.strokeRect(LW - 210, 14, 196, 46);
    c.fillStyle = '#ffd080'; c.font = '700 30px "Arial Black", sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle';
    if (h.mode === 'NORMAL' || h.mode === 'CHG') c.fillText(`${h.lcdG}G`, LW - 24, 38);
    else if (['AT', 'SC', 'LAC', 'SP', 'PB', 'UAT'].includes(h.mode)) c.fillText(`${h.chainGot}枚`, LW - 24, 38);
    else if (h.mode === 'EP') c.fillText(`残${h.epLeft}G`, LW - 24, 38);
    else c.fillText(`残${h.czLeft}G`, LW - 24, 38);
    c.textAlign = 'left'; c.font = '700 18px sans-serif'; c.fillStyle = '#fff';
    c.fillText(h.mode === 'NORMAL' || h.mode === 'CHG' ? `STAGE: ${h.stage}` : '', 20, 36);
    if (['AT', 'SC', 'LAC', 'SP', 'PB', 'UAT'].includes(h.mode)) {
      for (let i = 0; i < 3; i++) this.medal(c, 30 + i * 40, 80, i < h.wins);
      if (h.pbRight) this.label(c, '上位CZ権利', 210, 80, 18, '#d070ff');
    }
    if (h.mode === 'NORMAL' && h.pullback > 0) this.label(c, `引き戻し区間 ${h.pullback}G`, 480, 30, 20, `rgba(255,120,40,${0.6 + 0.4 * Math.sin(now / 200)})`);
    c.restore();
  }

  private drawNavi(c: Ctx, now: number) {
    const o = this.naviOrder!;
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(250, 400, 460, 110);
    c.strokeStyle = '#ff9a1f'; c.lineWidth = 3; c.strokeRect(250, 400, 460, 110);
    for (let i = 0; i < 3; i++) {
      const n = o.indexOf(i) + 1;
      const x = 330 + i * 150;
      c.fillStyle = n === 1 ? `rgba(255,${120 + 80 * Math.sin(now / 120)},20,1)` : '#555';
      c.beginPath(); c.arc(x, 455, 38, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.font = '900 44px "Arial Black", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(n), x, 457);
    }
    c.restore();
  }

  private drawFx(c: Ctx, f: Fx, now: number) {
    const t = (now - f.t0) / f.dur;
    c.save();
    switch (f.kind) {
      case 'cutin': {
        const x = t < 0.15 ? LW * (1 - t / 0.15) : t > 0.85 ? -LW * (t - 0.85) / 0.15 : 0;
        c.translate(x, 0);
        c.fillStyle = 'rgba(0,0,0,0.8)'; c.fillRect(0, 190, LW, 150);
        c.fillStyle = f.color!; c.fillRect(0, 190, LW, 8); c.fillRect(0, 332, LW, 8);
        this.label(c, f.a!, 480, 255, 64, f.color!);
        if (f.b) this.label(c, f.b, 480, 312, 24, '#fff');
        break;
      }
      case 'title': {
        const a = Math.min(1, t * 6, (1 - t) * 6);
        c.globalAlpha = a;
        c.fillStyle = 'rgba(0,0,0,0.65)'; c.fillRect(0, 0, LW, LH);
        const col = f.color === 'rainbow' ? `hsl(${(now / 4) % 360},100%,60%)` : f.color!;
        const s = 1 + 0.15 * Math.max(0, 1 - t * 5);
        c.translate(480, 230); c.scale(s, s); c.translate(-480, -230);
        this.label(c, f.a!, 480, 230, 92, col);
        this.label(c, f.b!, 480, 320, 34, '#fff');
        break;
      }
      case 'msg': {
        c.globalAlpha = Math.min(1, (1 - t) * 4);
        this.banner(c, f.a!, 440, f.color!, now);
        break;
      }
      case 'pop': {
        c.globalAlpha = Math.min(1, (1 - t) * 3);
        this.label(c, `+${f.n}${f.unit}`, 480, 250 - t * 60, 96, '#ffe070');
        break;
      }
      case 'scope': {
        c.strokeStyle = 'rgba(255,40,40,0.9)'; c.lineWidth = 3;
        const r = 260 - t * 180;
        c.beginPath(); c.arc(480, 270, r, 0, Math.PI * 2); c.moveTo(480 - r, 270); c.lineTo(480 + r, 270); c.moveTo(480, 270 - r); c.lineTo(480, 270 + r); c.stroke();
        break;
      }
      case 'step': {
        const k = Math.min(f.n!, Math.floor((now - f.t0) / 380) + 1);
        const cols = ['#9ad', '#3c6', '#fc3', '#f80', '#f22', '#f0f'];
        for (let i = 0; i < k; i++) { c.fillStyle = cols[i]; c.fillRect(40 + i * 70, 470, 60, 40); }
        this.label(c, `STEP ${k}`, 40 + k * 70 + 70, 492, 24, cols[k - 1]);
        break;
      }
      case 'freeze': {
        c.fillStyle = `rgba(0,0,0,${Math.min(0.95, t * 4)})`; c.fillRect(0, 0, LW, LH);
        if (t > 0.4) this.label(c, 'IRON SIGHT', 480, 270, 90, `hsl(${(now / 3) % 360},100%,60%)`);
        break;
      }
    }
    c.restore();
  }

  // ---- 部品 ----
  private label(c: Ctx, s: string, x: number, y: number, size: number, color: string) {
    c.save();
    c.font = `900 ${size}px "Arial Black", "Hiragino Kaku Gothic ProN", sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineJoin = 'round'; c.lineWidth = Math.max(4, size / 8); c.strokeStyle = 'rgba(0,0,0,0.85)';
    c.strokeText(s, x, y);
    c.fillStyle = color; c.fillText(s, x, y);
    c.restore();
  }
  private banner(c: Ctx, s: string, y: number, color: string, now: number) {
    c.fillStyle = 'rgba(0,0,0,0.7)'; c.fillRect(0, y - 34, LW, 68);
    c.fillStyle = color; c.globalAlpha = 0.6 + 0.4 * Math.sin(now / 150); c.fillRect(0, y - 34, LW, 4); c.fillRect(0, y + 30, LW, 4); c.globalAlpha = 1;
    this.label(c, s, 480, y, 34, color);
  }
  private gauge(c: Ctx, x: number, y: number, w: number, h: number, v: number, col: string) {
    c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(x, y, w, h);
    c.fillStyle = col; c.fillRect(x + 2, y + 2, (w - 4) * v, h - 4);
    c.strokeStyle = '#fff'; c.lineWidth = 1; c.strokeRect(x, y, w, h);
  }
  private medal(c: Ctx, x: number, y: number, on: boolean) {
    c.fillStyle = on ? '#ffb020' : 'rgba(255,255,255,0.2)';
    c.beginPath();
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; c.lineTo(x + Math.cos(a) * 16, y + Math.sin(a) * 16); }
    c.fill();
    if (on) { c.fillStyle = '#5a2a00'; c.font = '900 16px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('W', x, y + 1); }
  }
  hole(c: Ctx, x: number, y: number, r: number) {
    c.fillStyle = '#111'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(255,200,120,0.7)'; c.lineWidth = 2;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + x; c.beginPath(); c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.lineTo(x + Math.cos(a) * r * 1.8, y + Math.sin(a) * r * 1.8); c.stroke(); }
  }
}
