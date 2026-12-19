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

/** 金属調テキストの配色 */
const METAL: Record<string, string[]> = {
  gold: ['#fffbe0', '#ffe46a', '#ffb51f', '#a8560a', '#ffd84a'],
  silver: ['#ffffff', '#e2ecf6', '#9fb2c8', '#4a5a70', '#d8e4f0'],
  red: ['#fff0e0', '#ff9a6a', '#ff3a1a', '#7a0a00', '#ff7a4a'],
};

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
  /** 勝利告知: 虹色の光の粒＋斜体の金属調「WIN」 */
  win(sub = '', color = '#ffd23f') { this.fx = this.fx.filter(f => f.kind !== 'win'); this.fx.push({ kind: 'win', t0: performance.now(), dur: 2600, b: sub, color }); }
  /** 上乗せ告知: 枚数で背景色が変わる（紫<赤<金<虹） */
  bigAdd(n: number, unit = '枚') { this.fx = this.fx.filter(f => f.kind !== 'add'); this.fx.push({ kind: 'add', t0: performance.now(), dur: 2000, n, unit }); }
  /** ネオン管風テキスト（CHANCE / LOCK ON / NEXT JUDGE など） */
  neon(a: string, color = '#3ad8ff', dur = 1600, b = '') { this.fx = this.fx.filter(f => f.kind !== 'neon'); this.fx.push({ kind: 'neon', t0: performance.now(), dur, a, b, color }); }
  /** システム接続風のロード画面（AT突入時） */
  loading(a: string, b = '', dur = 2200) { this.fx.push({ kind: 'load', t0: performance.now(), dur, a, b }); }
  /** 放射状の爆発光 */
  burst(color = '#ffd23f', dur = 900) { this.fx.push({ kind: 'burst', t0: performance.now(), dur, color }); }
  /** 横一文字のレンズフレア */
  flare(color = '#3aff9a', dur = 1100) { this.fx.push({ kind: 'flare', t0: performance.now(), dur, color }); }
  /** キャラクターのセリフ（字幕） */
  say(name: string, text: string, dur = 2600) { this.fx = this.fx.filter(f => f.kind !== 'say'); this.fx.push({ kind: 'say', t0: performance.now(), dur, a: name, b: text }); }
  clearEffects() { this.fx = this.fx.filter(f => ['title', 'pop', 'add', 'win', 'load', 'say'].includes(f.kind)); }

  render(now: number) {
    const c = this.ctx;
    c.save();
    if (now < this.shakeUntil) c.translate((Math.random() - 0.5) * this.shakeAmp, (Math.random() - 0.5) * this.shakeAmp);
    this.bg(c, now);
    this.vignette(c);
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
    // 奥行きのある地面（遠近グリッド）
    this.grid3d(c, now, charge ? 'rgba(255,170,40,0.45)' : 'rgba(255,190,120,0.16)', 395, charge ? 3 : 0.6);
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
    this.grid3d(c, now, 'rgba(60,220,255,0.35)', 300, 1.5);
    this.stars3d(c, now, '#7ae8ff', 1.2);
    const judge = this.hud.czLeft <= 4;
    this.ring(c, 840, 120, judge ? this.hud.czLeft : Math.max(0, this.hud.czLeft - 4), judge ? '#ffd23f' : '#3ad8ff', now);
    this.neonText(c, judge ? 'JUDGE' : 'SQUAD FIGHT', 420, 92, 58, judge ? '#ffd23f' : '#3ad8ff', now);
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
    this.neonText(c, lac ? 'LAST CHANCE' : 'TARGET CHANCE', 440, 70, 50, lac ? '#ffd23f' : '#3aff9a', now);
    const left = lac ? this.hud.lacLeft : this.hud.scLeft;
    this.ring(c, 860, 90, left, lac ? '#ffd23f' : '#3aff9a', now);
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
    this.grid3d(c, now, 'rgba(200,90,255,0.35)', 430, 1);
    this.neonText(c, 'PHANTOM BATTLE', 440, 72, 52, '#d070ff', now);
    this.ring(c, 860, 90, this.hud.pbLeft, '#d070ff', now);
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
    this.stars3d(c, now, col, 3);
    const names: Record<SpKind, string> = { NB: 'NIGHT RAID', UNB: 'HYPER NIGHT RAID', WP: 'WATER PANIC', SA: 'SNIPER ATTACK', BE: 'BLADE END' };
    this.label(c, names[k], 480, 110, 60, col);
    this.label(c, `上乗せ特化  残り${this.hud.spLeft}G`, 480, 160, 24, '#fff');
    this.metal(c, `+${this.hud.spGot}`, 480, 330, 120, 'gold', now);
  }

  private rush(c: Ctx, now: number, uat: boolean) {
    // 夜空→地平線の発光→奥へ流れるグリッド床（3D感）
    const g = c.createLinearGradient(0, 0, 0, LH);
    if (uat) { g.addColorStop(0, '#1a0010'); g.addColorStop(0.45, '#7a1040'); g.addColorStop(0.55, '#ffb040'); g.addColorStop(1, '#2a0a00'); }
    else { g.addColorStop(0, '#04070a'); g.addColorStop(0.45, '#0a2a1a'); g.addColorStop(0.55, '#ff5a1a'); g.addColorStop(1, '#0a0604'); }
    c.fillStyle = g; c.fillRect(0, 0, LW, LH);
    const hz = c.createRadialGradient(480, 250, 10, 480, 250, 420);
    hz.addColorStop(0, uat ? 'rgba(255,240,180,0.9)' : 'rgba(255,170,80,0.7)'); hz.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = hz; c.fillRect(0, 0, LW, LH);
    this.grid3d(c, now, uat ? 'rgba(255,210,120,0.7)' : 'rgba(255,120,40,0.55)', 250, uat ? 5 : 2.5);
    this.stars3d(c, now, uat ? '#fff2b0' : '#ffb060', uat ? 4 : 2);
    this.metal(c, uat ? 'IRON RUSH ∞' : 'IRON RUSH', 480, 84, 62, uat ? 'gold' : 'red', now);
    this.label(c, uat ? '上位AT  純増約7.2枚/G' : '差枚数管理型AT  純増約3.6枚/G', 480, 132, 20, '#fff');
    this.metal(c, `${Math.max(0, this.hud.remain)}`, 480, 290, 120, uat ? 'gold' : 'silver', now);
    this.label(c, '残り差枚', 480, 372, 24, '#ffd080');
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
      case 'win': {
        // 虹色の光の粒が広がり、斜体の金属文字「WIN」がバウンドして着地
        const e = now - f.t0;
        c.globalAlpha = Math.min(1, (1 - t) * 5);
        const R = 80 + e * 0.9;
        for (let i = 0; i < 70; i++) {
          const a = i * 2.399, rr = (R * (0.3 + ((i * 37) % 70) / 100)) % 560;
          c.fillStyle = `hsl(${(i * 23 + e / 4) % 360},100%,${65 + (i % 3) * 10}%)`;
          const sz = 2 + (i % 4) * 1.5;
          c.fillRect(480 + Math.cos(a) * rr * 1.4, 250 + Math.sin(a) * rr * 0.8, sz, sz);
        }
        this.rays(c, 480, 250, '#fff6c0', now, 0.25);
        const sc = e < 160 ? 2.2 - e / 160 * 1.3 : e < 320 ? 0.9 + (e - 160) / 160 * 0.1 : 1;
        c.save(); c.translate(560, 250); c.scale(sc, sc); c.transform(1, 0, -0.22, 1, 0, 0); c.rotate(-0.06);
        this.metal(c, 'WIN', 0, 0, 150, 'gold', now);
        c.restore();
        if (f.b) this.label(c, f.b, 480, 380, 34, f.color!);
        break;
      }
      case 'add': {
        // 上乗せ: 枚数に応じた色の放射背景＋金属文字が叩きつけられる
        const n = f.n!, e = now - f.t0;
        const col = n >= 300 ? 'rainbow' : n >= 100 ? '#ffb020' : n >= 50 ? '#ff3a3a' : '#9a4aff';
        c.globalAlpha = Math.min(1, (1 - t) * 4);
        const bg = c.createRadialGradient(480, 260, 20, 480, 260, 420);
        const cc = col === 'rainbow' ? `hsl(${(now / 3) % 360},100%,55%)` : col;
        bg.addColorStop(0, cc); bg.addColorStop(0.5, 'rgba(20,0,40,0.75)'); bg.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = bg; c.fillRect(0, 60, LW, 400);
        this.rays(c, 480, 260, cc, now, 0.35);
        const sc = e < 140 ? 2.6 - e / 140 * 1.7 : e < 260 ? 0.9 + (e - 140) / 120 * 0.1 : 1;
        c.save(); c.translate(480, 260); c.scale(sc, sc); c.transform(1, 0, -0.12, 1, 0, 0);
        this.metal(c, `+${n}${f.unit}`, 0, 0, n >= 100 ? 130 : 112, n >= 300 ? 'gold' : n >= 50 ? 'gold' : 'silver', now);
        c.restore();
        break;
      }
      case 'neon': {
        const e = now - f.t0;
        const on = e > 260 || [40, 120, 200].some(k => Math.abs(e - k) < 30);   // 点灯時のチラつき
        c.globalAlpha = Math.min(1, (1 - t) * 5) * (on ? 1 : 0.25);
        c.fillStyle = 'rgba(0,10,20,0.45)'; c.fillRect(0, 160, LW, 200);
        const w = Math.min(860, f.a!.length * 62 + 120);
        c.strokeStyle = f.color!; c.lineWidth = 4; c.shadowColor = f.color!; c.shadowBlur = 24;
        c.beginPath(); c.moveTo(480 - w / 2 + 30, 180); c.lineTo(480 + w / 2, 180); c.lineTo(480 + w / 2 - 30, 330); c.lineTo(480 - w / 2, 330); c.closePath(); c.stroke();
        c.shadowBlur = 0;
        this.neonText(c, f.a!, 480, 250, 96, f.color!, now);
        if (f.b) this.label(c, f.b, 480, 312, 24, '#fff');
        break;
      }
      case 'load': {
        // 青いシステム画面にタイトルとロードバー
        c.globalAlpha = Math.min(1, t * 10, (1 - t) * 10);
        const g = c.createLinearGradient(0, 0, 0, LH);
        g.addColorStop(0, '#062a52'); g.addColorStop(0.5, '#0a4a8a'); g.addColorStop(1, '#03203f');
        c.fillStyle = g; c.fillRect(0, 0, LW, LH);
        c.strokeStyle = 'rgba(120,200,255,0.12)'; c.lineWidth = 1;
        for (let y = 0; y < LH; y += 6) { c.beginPath(); c.moveTo(0, y); c.lineTo(LW, y); c.stroke(); }
        c.save(); c.font = '700 54px "Hiragino Kaku Gothic ProN", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.shadowColor = '#7ad0ff'; c.shadowBlur = 20; c.fillStyle = '#e8f6ff'; c.fillText(f.a!, 480, 240);
        if (f.b) { c.font = '700 24px sans-serif'; c.fillText(f.b, 480, 300); }
        c.restore();
        const p = Math.min(1, t * 1.25);
        c.fillStyle = 'rgba(120,200,255,0.25)'; c.fillRect(300, 350, 360, 10);
        c.fillStyle = '#9ae8ff'; c.shadowColor = '#4ac8ff'; c.shadowBlur = 16; c.fillRect(300, 350, 360 * p, 10); c.shadowBlur = 0;
        c.font = '700 16px "Courier New", monospace'; c.fillStyle = '#9ae8ff'; c.textAlign = 'center';
        c.fillText(p < 1 ? `LINK START ... ${Math.floor(p * 100)}%` : 'LINK COMPLETE', 480, 390);
        break;
      }
      case 'burst': {
        c.globalAlpha = 1 - t;
        this.rays(c, 480, 270, f.color!, now, 0.9, 1 + t * 2);
        const g = c.createRadialGradient(480, 270, 0, 480, 270, 300 + t * 300);
        g.addColorStop(0, '#fff'); g.addColorStop(0.3, f.color!); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(0, 0, LW, LH);
        break;
      }
      case 'flare': {
        const a = Math.sin(Math.min(1, t) * Math.PI);
        c.globalAlpha = a;
        const g = c.createRadialGradient(480, 270, 0, 480, 270, 90 + 60 * a);
        g.addColorStop(0, '#fff'); g.addColorStop(0.35, f.color!); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(0, 0, LW, LH);
        const h = c.createLinearGradient(0, 0, LW, 0);
        h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.5, f.color!); h.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = h; c.fillRect(0, 266, LW, 8);
        c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(200, 268, 560, 3);
        break;
      }
      case 'say': {
        // 字幕: 名前札＋半透明の帯（左下）
        c.globalAlpha = Math.min(1, t * 8, (1 - t) * 6);
        const y = 440;
        c.fillStyle = 'rgba(0,0,0,0.65)'; c.fillRect(150, y, 790, 76);
        c.fillStyle = '#ff8a1f'; c.fillRect(150, y, 6, 76);
        c.fillStyle = '#1a1208'; c.fillRect(168, y - 18, 110, 30);
        c.strokeStyle = '#ff8a1f'; c.lineWidth = 2; c.strokeRect(168, y - 18, 110, 30);
        c.font = '900 18px sans-serif'; c.fillStyle = '#ffcf80'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(f.a!, 223, y - 3);
        const shown = f.b!.slice(0, Math.ceil((now - f.t0) / 45));   // 1文字ずつ表示
        c.font = '700 28px "Hiragino Kaku Gothic ProN", sans-serif'; c.textAlign = 'left'; c.fillStyle = '#fff';
        c.fillText(shown, 176, y + 44);
        break;
      }
      case 'freeze': {
        c.fillStyle = `rgba(0,0,0,${Math.min(1, t * 5)})`; c.fillRect(0, 0, LW, LH);
        if (t > 0.18 && t < 0.4) {   // 画面ノイズ
          for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(${i % 2 ? 80 : 255},255,${i % 3 ? 160 : 255},${Math.random() * 0.35})`; c.fillRect(0, Math.random() * LH, LW, 2 + Math.random() * 10); }
        }
        if (t > 0.45) {
          const k = (t - 0.45) / 0.55;
          const g = c.createRadialGradient(480, 270, 0, 480, 270, 40 + k * 260);
          g.addColorStop(0, '#fff'); g.addColorStop(0.3, '#3aff9a'); g.addColorStop(1, 'rgba(0,0,0,0)');
          c.globalAlpha = Math.min(1, k * 3); c.fillStyle = g; c.fillRect(0, 0, LW, LH);
          c.fillStyle = '#bfffd8'; c.fillRect(0, 268, LW, 4);
          if (k > 0.5) { c.globalAlpha = 1; this.metal(c, 'IRON SIGHT', 480, 270, 96, 'silver', now); }
        }
        break;
      }
    }
    c.restore();
  }

  // ---- 3D・光の部品 ----
  /** 遠近法のグリッド床（地平線 hy から手前へ流れる） */
  private grid3d(c: Ctx, now: number, color: string, hy: number, speed: number) {
    c.save();
    c.strokeStyle = color; c.lineWidth = 1.5;
    c.beginPath();
    for (let i = -12; i <= 12; i++) { c.moveTo(480 + i * 8, hy); c.lineTo(480 + i * 150, LH); }
    const off = (now * speed / 1000) % 1;
    for (let k = 0; k < 10; k++) {
      const z = 1 / (k + 1 - off + 0.4);          // 奥行き
      const y = hy + (LH - hy) * Math.min(1, z * 0.6);
      c.moveTo(0, y); c.lineTo(LW, y);
    }
    c.stroke();
    const fade = c.createLinearGradient(0, hy, 0, hy + 60);
    fade.addColorStop(0, 'rgba(0,0,0,0.6)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = fade; c.fillRect(0, hy, LW, 60);
    c.restore();
  }
  private starsZ = Array.from({ length: 70 }, () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() }));
  /** 奥から手前へ飛んでくる光の粒 */
  private stars3d(c: Ctx, now: number, color: string, speed: number) {
    c.save(); c.fillStyle = color;
    const dt = 0.004 * speed;
    for (const p of this.starsZ) {
      p.z -= dt; if (p.z <= 0.02) { p.z = 1; p.x = Math.random() * 2 - 1; p.y = Math.random() * 2 - 1; }
      const sx = 480 + p.x / p.z * 140, sy = 260 + p.y / p.z * 90, r = Math.min(5, 0.6 / p.z);
      if (sx < 0 || sx > LW || sy < 0 || sy > LH) continue;
      c.globalAlpha = Math.min(1, (1 - p.z) * 1.5);
      c.fillRect(sx, sy, r, r);
    }
    c.restore();
    void now;
  }
  /** 放射状の光線 */
  private rays(c: Ctx, x: number, y: number, color: string, now: number, alpha: number, scale = 1) {
    c.save(); c.translate(x, y); c.rotate(now / 1500); c.scale(scale, scale);
    c.globalAlpha *= alpha; c.fillStyle = color;
    for (let i = 0; i < 16; i++) {
      c.rotate(Math.PI * 2 / 16);
      c.beginPath(); c.moveTo(0, 0); c.lineTo(700, -36); c.lineTo(700, 36); c.closePath(); c.fill();
    }
    c.restore();
  }
  /** 画面周辺減光（立体感） */
  private vignette(c: Ctx) {
    const g = c.createRadialGradient(480, 270, 260, 480, 270, 620);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
    c.fillStyle = g; c.fillRect(0, 0, LW, LH);
  }
  /** 金属調の立体文字（グラデーション＋濃い縁＋ハイライト＋発光） */
  metal(c: Ctx, s: string, x: number, y: number, size: number, kind: 'gold' | 'silver' | 'red', now: number) {
    const p = METAL[kind];
    c.save();
    c.font = `italic 900 ${size}px "Arial Black", "Hiragino Kaku Gothic ProN", sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    // 押し出し（立体の厚み）
    c.fillStyle = kind === 'silver' ? '#1a2230' : '#4a1400';
    for (let d = 8; d > 0; d -= 2) c.fillText(s, x + d * 0.5, y + d);
    c.lineWidth = size / 5; c.strokeStyle = kind === 'silver' ? '#0a1018' : '#5a0a00'; c.strokeText(s, x, y);
    c.lineWidth = size / 11; c.strokeStyle = kind === 'gold' ? '#ff5a10' : kind === 'red' ? '#ffcf60' : '#6ac8ff'; c.strokeText(s, x, y);
    const g = c.createLinearGradient(0, y - size / 2, 0, y + size / 2);
    g.addColorStop(0, p[0]); g.addColorStop(0.35, p[1]); g.addColorStop(0.5, p[2]); g.addColorStop(0.55, p[3]); g.addColorStop(1, p[4]);
    c.fillStyle = g; c.shadowColor = p[2]; c.shadowBlur = size / 4;
    c.fillText(s, x, y);
    // 走る光沢
    c.shadowBlur = 0; c.globalCompositeOperation = 'lighter';
    const sx = x - size * 3 + ((now / 2) % (size * 6));
    const sh = c.createLinearGradient(sx - 40, 0, sx + 40, 0);
    sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.55)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = sh; c.fillText(s, x, y);
    c.restore();
  }
  /** ネオン管風の文字 */
  neonText(c: Ctx, s: string, x: number, y: number, size: number, color: string, now: number) {
    c.save();
    c.font = `italic 900 ${size}px "Arial Black", sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = color; c.shadowBlur = 18 + 6 * Math.sin(now / 160);
    c.lineWidth = Math.max(3, size / 14); c.strokeStyle = color; c.strokeText(s, x, y);
    c.shadowBlur = 0; c.lineWidth = Math.max(1, size / 40); c.strokeStyle = '#fff'; c.strokeText(s, x, y);
    c.restore();
  }
  /** 残りゲーム数リング（バトル中） */
  private ring(c: Ctx, x: number, y: number, n: number, color: string, now: number) {
    c.save();
    c.strokeStyle = color; c.shadowColor = color; c.shadowBlur = 14; c.lineWidth = 6;
    c.beginPath(); c.arc(x, y, 50, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 3; c.setLineDash([10, 8]); c.lineDashOffset = -now / 40;
    c.beginPath(); c.arc(x, y, 62, 0, Math.PI * 2); c.stroke();
    c.restore();
    this.metal(c, String(n), x, y + 2, 64, 'silver', now);
  }
  // ---- 部品 ----
  private label(c: Ctx, s: string, x: number, y: number, size: number, color: string) {
    c.save();
    c.font = `900 ${size}px "Arial Black", "Hiragino Kaku Gothic ProN", sans-serif`;
    const w = c.measureText(s).width;
    if (w > LW - 60) { size = Math.floor(size * (LW - 60) / w); c.font = `900 ${size}px "Arial Black", "Hiragino Kaku Gothic ProN", sans-serif`; }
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
