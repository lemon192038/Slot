import { GLYPHS, G, type Win3D, type GlyphKind } from './win3d.ts';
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

interface Fx { jk?: Jack; kind: string; t0: number; dur: number; a?: string; b?: string; color?: string; n?: number; unit?: string; three?: boolean; pre?: string; post?: string }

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

/** ヒビの位置（CZ前半10G分） */
const CRACK_POS: [number, number][] = [[200, 230], [760, 260], [420, 330], [600, 200], [130, 400], [860, 410], [320, 190], [680, 380], [520, 450], [80, 220]];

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
  addPop(n: number, unit = '枚') { if (unit === 'G') return this.bigAdd(n, 'G'); this.fx.push({ kind: 'pop', t0: performance.now(), dur: 1600, n, unit }); }
  scope(dur = 1200) { this.fx.push({ kind: 'scope', t0: performance.now(), dur }); }
  stepup(level: number) { this.fx.push({ kind: 'step', t0: performance.now(), dur: 380 * level + 600, n: level }); }
  flash(color = '#fff', ms = 160) { this.flashColor = color; this.flashUntil = performance.now() + ms; }
  shake(amp = 8, ms = 300) { this.shakeAmp = amp; this.shakeUntil = performance.now() + ms; }
  freezeFx(ms: number) { this.fx.push({ kind: 'freeze', t0: performance.now(), dur: ms }); }
  /** 勝利告知: 虹色の光の粒＋斜体の金属調「WIN」 */
  /** 3D の WIN（WebGL）。使えるときは WIN と数字を 3D、背景・装飾・日本語を 2D で描く */
  win3d: Win3D | null = null;
  win(sub = '', color = '#ffd23f') {
    this.fx = this.fx.filter(f => f.kind !== 'win');
    const m = sub.match(/[+\-]?\d[\d,]*/);
    const three = !!this.win3d?.show(m ? m[0] : null, 3400);
    this.fx.push({ kind: 'win', t0: performance.now(), dur: 3400, b: sub, color, three, pre: m ? sub.slice(0, m.index).trim() : undefined, post: m ? sub.slice(m.index! + m[0].length).trim() : undefined });
  }
  /** VS画面（斜め2分割） */
  vs(a: string, b: string, dur = 1800) { this.fx.push({ kind: 'vs', t0: performance.now(), dur, a, b }); }
  /** 敵紹介カード（赤背景） */
  enemy(name: string, sub = '', dur = 1900) { this.fx.push({ kind: 'enemy', t0: performance.now(), dur, a: name, b: sub }); }
  /** グリッチ文字（THE END / HEAD SHOT / CLEAR） */
  stamp(a: string, color = '#ffffff', dur = 1200) { this.fx = this.fx.filter(f => f.kind !== 'stamp'); this.fx.push({ kind: 'stamp', t0: performance.now(), dur, a, color }); }
  /** 完全暗転（液晶全消灯） */
  blackout(dur = 1000) { this.fx.push({ kind: 'black', t0: performance.now(), dur }); }
  /** AT突入タイトル: 赤背景で1文字ずつ組み上がる */
  atTitle(a: string, b = '', rainbow = false, dur = 2600) { this.fx.push({ kind: 'attitle', t0: performance.now(), dur, a, b, color: rainbow ? 'rainbow' : '#ff2a1a' }); }
  /** 特化ゾーンのリザルト「TOTAL +N枚」 */
  result(name: string, n: number, dur = 2800) { this.fx.push({ kind: 'result', t0: performance.now(), dur, a: name, n }); }
  /** 敗北: 小さく控えめな表示 */
  lose(a: string, dur = 1800) { this.fx.push({ kind: 'lose', t0: performance.now(), dur, a }); }
  /** 上乗せ告知: 枚数で背景色が変わる（紫<赤<金<虹） */
  /**
   * 獲得枚数の大告知（参考: 画面いっぱいの立体「+200枚」＋オレンジの爆発光）。
   * 溜め（暗転＋光の収束）→ 着弾の一撃（拡大→縮小・一瞬止め・揺れ・閃光1回）→ 数え上げ（カチカチ音）→
   * 確定の二撃目（金のリング・コインの雨）→ 余韻（光の帯が流れる）。全画面の閃光は1秒に3回未満に抑える
   */
  jack(n: number, o: { title?: string; onTick?: (k: number) => void; onLand?: () => void; onFinal?: () => void } = {}) {
    this.fx = this.fx.filter(f => f.kind !== 'jack' && f.kind !== 'add');
    const tier = n >= 500 ? 3 : n >= 200 ? 2 : n >= 50 ? 1 : 0;
    const dur = [1800, 3000, 3700, 4300][tier];
    this.fx.push({ kind: 'jack', t0: performance.now(), dur, n, a: o.title, jk: { n, tier, shown: -1, img: null, landed: false, final: false, ...o, coins: [], shards: makeShards(tier), threads: makeThreads(tier) } });
    return dur;
  }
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
  say(name: string, text: string, dur = 2600, enemy = false) { this.fx = this.fx.filter(f => f.kind !== 'say'); this.fx.push({ kind: 'say', t0: performance.now(), dur, a: name, b: text, color: enemy ? '#ff3a3a' : '#ff8a1f' }); }
  clearEffects() { this.fx = this.fx.filter(f => ['title', 'pop', 'add', 'win', 'load', 'say', 'attitle', 'result'].includes(f.kind)); }

  render(now: number) {
    const c = this.ctx;
    c.save();
    if (now < this.shakeUntil) c.translate((Math.random() - 0.5) * this.shakeAmp, (Math.random() - 0.5) * this.shakeAmp);
    this.bg(c, now);
    this.vignette(c);
    this.drawHud(c, now);
    this.fx = this.fx.filter(f => now - f.t0 < f.dur);
    for (const f of this.fx) this.drawFx(c, f, now);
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
    this.label(c, judge ? '弾痕の数でAT当落を告知!' : `サークル内にバレットで弾痕+1  7・BARなら勝利確定!`, 480, 140, 22, '#fff');
    // 隊員シルエット
    for (let i = 0; i < 4; i++) { c.fillStyle = 'rgba(0,0,0,0.8)'; const x = 220 + i * 170; c.beginPath(); c.arc(x, 300, 26, 0, Math.PI * 2); c.fill(); c.fillRect(x - 30, 326, 60, 110); }
    // 弾痕＝液晶ガラスのヒビ（シアン発光）。CZが進むほど画面がヒビだらけになる
    const n = Math.min(10, Math.floor(this.hud.czPts / 20));
    for (let i = 0; i < n; i++) this.crack(c, CRACK_POS[i][0], CRACK_POS[i][1], i, now);
    this.label(c, `${n} HIT`, 840, 500, 30, n >= 6 ? '#ffd23f' : '#3ad8ff');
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
    this.label(c, lac ? `残り${left}G  レア役でターゲットチャンス!` : `残り${left}G  サークルにバレットを止めてサークル獲得!`, 480, 112, 22, '#fff');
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
    // 液晶ゲーム数（通常時）: 右上のデジタル表示
    if (h.mode === 'NORMAL' || h.mode === 'CHG') {
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(LW - 170, 14, 156, 44);
      c.font = 'italic 900 32px "Arial Black", sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle';
      c.fillStyle = h.mode === 'CHG' ? '#5af0ff' : '#ffe0a0'; c.shadowColor = c.fillStyle; c.shadowBlur = 10;
      c.fillText(`${h.lcdG}`, LW - 26, 37); c.shadowBlur = 0;
      c.textAlign = 'left'; c.font = '700 18px sans-serif'; c.fillStyle = '#fff';
      c.fillText(`STAGE: ${h.stage}`, 20, 36);
    }
    // 上部中央のピル型カウンター（LAST nG / ジャッジまで nG）
    const pill = h.mode === 'CZ' ? (h.czLeft > 4 ? `LAST ${h.czLeft - 4}G` : `ジャッジまで ${h.czLeft}G`)
      : h.mode === 'SC' ? `ジャッジまで ${h.scLeft}G` : h.mode === 'LAC' ? `LAST ${h.lacLeft}G` : h.mode === 'PB' ? `NEXT JUDGE ${h.pbLeft}G`
      : h.mode === 'SP' ? `LAST ${h.spLeft}G` : h.mode === 'EP' ? `LAST ${h.epLeft}G` : h.mode === 'CHG' ? `CHARGE ${h.chgLeft}G` : '';
    if (pill) this.pill(c, pill, h.mode === 'PB' || h.mode === 'SP' ? '#c060ff' : h.mode === 'SC' ? '#3aff9a' : h.mode === 'CHG' ? '#3ad8ff' : '#ffd23f');
    if (['AT', 'SC', 'LAC', 'SP', 'PB', 'UAT'].includes(h.mode)) {
      for (let i = 0; i < 3; i++) this.medal(c, 110 + i * 40, 34, i < h.wins);
      if (h.pbRight) this.badge(c, 'NEXT PHANTOM BATTLE', 84, 60, now);
    }
    if (h.mode === 'NORMAL' && h.pullback > 0) this.label(c, `引き戻し区間 ${h.pullback}G`, 480, 30, 20, `rgba(255,120,40,${0.6 + 0.4 * Math.sin(now / 200)})`);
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
        // 炎のような赤橙の背景に、金の唐草装飾を左右に従えた立体の金「WIN」。下に報酬（金縁メタリックのゴシック）
        const e = now - f.t0;
        c.globalAlpha = Math.min(1, e / 120, (1 - t) * 6);
        const bg = c.createRadialGradient(480, 230, 20, 480, 230, 560);
        bg.addColorStop(0, 'rgba(255,190,90,.95)'); bg.addColorStop(.35, 'rgba(230,70,20,.9)'); bg.addColorStop(.75, 'rgba(110,8,4,.88)'); bg.addColorStop(1, 'rgba(40,0,0,.8)');
        c.fillStyle = bg; c.fillRect(0, 0, LW, LH);
        // 放射光
        c.save(); c.translate(480, 230); c.rotate(e / 2400); c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 18; i++) { c.rotate(Math.PI / 9); c.fillStyle = 'rgba(255,220,140,.10)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(700, -60); c.lineTo(700, 60); c.fill(); }
        c.restore();
        // きらめき
        c.save(); c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 46; i++) {
          const x = (i * 211 + 37) % LW, y = (i * 137 + 91) % LH, tw = 0.5 + 0.5 * Math.sin(e / 110 + i * 1.7), r = (2 + (i % 4) * 2) * tw;
          c.fillStyle = i % 3 ? '#fff2c0' : '#ffffff'; c.globalAlpha = Math.min(1, e / 120, (1 - t) * 6) * tw;
          c.beginPath(); c.moveTo(x, y - r * 3); c.lineTo(x + r * .6, y); c.lineTo(x, y + r * 3); c.lineTo(x - r * .6, y); c.fill();
          c.beginPath(); c.moveTo(x - r * 3, y); c.lineTo(x, y + r * .6); c.lineTo(x + r * 3, y); c.lineTo(x, y - r * .6); c.fill();
        }
        c.restore();
        c.globalAlpha = Math.min(1, e / 120, (1 - t) * 6);
        const sc = e < 180 ? 2.2 - e / 180 * 1.32 : e < 340 ? 0.88 + (e - 180) / 160 * 0.12 : 1;
        if (f.three) {
          // 3D が WIN と数字を描く。2D は金の唐草と日本語部分（「差枚」「枚」など）
          this.goldFrame(c, 480, 220, sc);
          const w3 = this.win3d!;
          if (w3.numRight && f.pre !== undefined) {
            if (f.post) this.goldNum(c, f.post, w3.numRight + 8, 452, 62, now, 200, 'left');
            if (f.pre) this.goldNum(c, f.pre, 480 - (w3.numRight - 480) - 44, 452, 44, now, 240, 'right');
          } else if (f.b) this.goldNum(c, f.b, 480, 450, 76, now);
        } else {
          this.goldWin(c, 480, 220, sc, now);
          if (f.b) this.goldNum(c, f.b, 480, 450, 76, now);
        }
        break;
      }
      case 'vs': {
        const e = now - f.t0, k = Math.min(1, e / 260);
        c.globalAlpha = Math.min(1, (1 - t) * 6);
        c.fillStyle = '#ff7a10'; c.beginPath(); c.moveTo(0, 0); c.lineTo(560 * k, 0); c.lineTo(400 * k, LH); c.lineTo(0, LH); c.fill();
        c.fillStyle = '#b00010'; c.beginPath(); c.moveTo(LW, 0); c.lineTo(LW - 400 * k, 0); c.lineTo(LW - 560 * k, LH); c.lineTo(LW, LH); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.moveTo(552, 0); c.lineTo(568, 0); c.lineTo(408, LH); c.lineTo(392, LH); c.fill();
        this.scout(c, 220, 330, now);
        c.fillStyle = '#0a0a0a'; c.beginPath(); c.arc(740, 230, 50, 0, Math.PI * 2); c.fill(); c.fillRect(690, 270, 100, 200);
        c.fillStyle = '#ff2a2a'; c.fillRect(712, 222, 56, 8);
        this.label(c, f.a!, 220, 480, 34, '#fff'); this.label(c, f.b!, 740, 500, 34, '#fff');
        if (e > 200) { const s2 = e < 400 ? 2 - (e - 200) / 200 : 1; c.save(); c.translate(480, 270); c.scale(s2, s2); this.metal(c, 'VS', 0, 0, 150, 'gold', now); c.restore(); }
        break;
      }
      case 'enemy': {
        const e = now - f.t0, x = e < 200 ? LW * (1 - e / 200) : 0;
        c.globalAlpha = Math.min(1, (1 - t) * 6);
        c.translate(x, 0);
        c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(0, 0, LW, LH);
        c.fillStyle = '#c0101a'; c.beginPath(); c.moveTo(80, 150); c.lineTo(LW, 130); c.lineTo(LW - 60, 400); c.lineTo(0, 420); c.fill();
        c.fillStyle = 'rgba(0,0,0,0.25)'; for (let i = 0; i < 12; i++) c.fillRect(0, 150 + i * 22, LW, 6);
        c.fillStyle = '#0a0a0a'; c.beginPath(); c.arc(240, 250, 64, 0, Math.PI * 2); c.fill(); c.fillRect(176, 300, 128, 130);
        c.fillStyle = '#ffe14a'; c.fillRect(210, 240, 60, 10);
        this.label(c, 'TARGET', 600, 190, 30, '#ffd0d0');
        this.metal(c, f.a!, 600, 270, 74, 'silver', now);
        if (f.b) this.label(c, f.b, 600, 350, 26, '#fff');
        break;
      }
      case 'stamp': {
        const e = now - f.t0;
        c.globalAlpha = Math.min(1, (1 - t) * 5);
        c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(0, 180, LW, 180);
        const g = e < 300 ? (Math.random() - 0.5) * 30 : 0;
        c.save(); c.font = 'italic 900 110px "Arial Black", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = 'rgba(255,0,60,0.8)'; c.fillText(f.a!, 480 - 6 + g, 270);
        c.fillStyle = 'rgba(0,220,255,0.8)'; c.fillText(f.a!, 480 + 6 - g, 270);
        c.globalCompositeOperation = 'source-over';
        c.fillStyle = f.color!; c.shadowColor = '#fff'; c.shadowBlur = 20; c.fillText(f.a!, 480, 270);
        c.restore();
        if (e < 300) for (let i = 0; i < 8; i++) { c.fillStyle = 'rgba(255,255,255,0.4)'; c.fillRect(0, 190 + Math.random() * 160, LW, 2 + Math.random() * 6); }
        break;
      }
      case 'black': { c.fillStyle = '#000'; c.fillRect(0, 0, LW, LH); break; }
      case 'attitle': {
        const e = now - f.t0;
        c.globalAlpha = Math.min(1, e / 100, (1 - t) * 8);
        const rb = f.color === 'rainbow';
        const g = c.createLinearGradient(0, 0, LW, LH);
        if (rb) { g.addColorStop(0, `hsl(${(now / 6) % 360},90%,40%)`); g.addColorStop(1, `hsl(${(now / 6 + 120) % 360},90%,30%)`); }
        else { g.addColorStop(0, '#7a0008'); g.addColorStop(0.5, '#e01a10'); g.addColorStop(1, '#5a0004'); }
        c.fillStyle = g; c.fillRect(0, 0, LW, LH);
        c.fillStyle = 'rgba(0,0,0,0.2)'; for (let i = 0; i < 30; i++) c.fillRect(((i * 97 + e * 2) % (LW + 200)) - 200, i * 18, 200, 3);   // スピード線
        const chars = [...f.a!]; const step = 90;
        c.save(); c.font = 'italic 900 96px "Arial Black", sans-serif';
        const totalW = c.measureText(f.a!).width; c.restore();
        let x = 480 - totalW / 2;
        c.save(); c.font = 'italic 900 96px "Arial Black", sans-serif';
        chars.forEach((ch, i) => {
          const w = c.measureText(ch).width, k = Math.min(1, Math.max(0, (e - i * step) / 220));
          if (k > 0) { c.save(); c.globalAlpha *= k; c.translate(x + w / 2, 250 - (1 - k) * 120); c.scale(1 + (1 - k) * 2, 1 + (1 - k) * 2); this.metal(c, ch, 0, 0, 96, rb ? 'gold' : 'silver', now); c.restore(); }
          x += w;
        });
        c.restore();
        if (f.b && e > chars.length * step + 200) this.label(c, f.b, 480, 350, 32, '#fff');
        break;
      }
      case 'result': {
        c.globalAlpha = Math.min(1, t * 8, (1 - t) * 6);
        c.fillStyle = 'rgba(10,0,30,0.82)'; c.fillRect(0, 0, LW, LH);
        this.rays(c, 480, 300, '#9a4aff', now, 0.25);
        this.label(c, `${f.a} RESULT`, 480, 150, 40, '#e0b8ff');
        this.label(c, 'TOTAL', 480, 230, 44, '#fff');
        this.metal(c, `+${f.n}枚`, 480, 330, 120, 'gold', now);
        break;
      }
      case 'lose': {
        c.globalAlpha = Math.min(1, t * 6, (1 - t) * 4) * 0.85;
        c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, 238, LW, 64);
        c.font = '700 34px "Hiragino Kaku Gothic ProN", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = '#9aa4b0'; c.fillText(f.a!, 480, 270);
        break;
      }
      case 'jack': { this.drawJack(c, f, now); break; }
      case 'add': {
        // 上乗せ: 小=紫の電撃フレーム / 100以上=オレンジの炎＋スピード線 / G数=シアン
        const n = f.n!, e = now - f.t0, isG = f.unit === 'G';
        c.globalAlpha = Math.min(1, (1 - t) * 4);
        const big = !isG && n >= 100;
        const col = isG ? '#2ad8ff' : big ? '#ff7a10' : '#a040ff';
        c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(0, 150, LW, 220);
        if (big || isG) {
          // スピード線
          c.strokeStyle = isG ? 'rgba(80,200,255,0.7)' : 'rgba(255,200,80,0.75)'; c.lineWidth = 3;
          for (let i = 0; i < 40; i++) { const y = 160 + ((i * 47) % 200), len = 120 + (i % 5) * 60, x = (LW + 300) - ((e * (1.5 + (i % 4) * 0.4) + i * 120) % (LW + 600)); c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y); c.stroke(); }
        }
        if (big) {
          // 炎（下から揺らめく）
          for (let i = 0; i < 26; i++) {
            const x = i * 40, h = 90 + 50 * Math.sin(e / 70 + i * 1.7);
            const g = c.createLinearGradient(0, 370, 0, 370 - h);
            g.addColorStop(0, 'rgba(255,60,0,0.9)'); g.addColorStop(0.6, 'rgba(255,170,30,0.6)'); g.addColorStop(1, 'rgba(255,240,120,0)');
            c.fillStyle = g; c.beginPath(); c.moveTo(x - 30, 370); c.quadraticCurveTo(x, 370 - h * 1.2, x + 30, 370); c.fill();
          }
        } else if (!isG) {
          // 紫の電撃フレーム
          c.strokeStyle = '#d090ff'; c.shadowColor = '#a040ff'; c.shadowBlur = 16; c.lineWidth = 3;
          for (const y0 of [158, 362]) { c.beginPath(); c.moveTo(0, y0); for (let x = 0; x <= LW; x += 24) c.lineTo(x, y0 + (Math.random() - 0.5) * 18); c.stroke(); }
          c.shadowBlur = 0;
        }
        const sc = e < 140 ? 2.6 - e / 140 * 1.7 : e < 260 ? 0.9 + (e - 140) / 120 * 0.1 : 1;
        c.save(); c.translate(480, 262); c.scale(sc, sc); c.transform(1, 0, -0.18, 1, 0, 0);
        if (isG) this.metal(c, `+${n}G`, 0, 0, 120, 'silver', now);
        else this.metal(c, `+${n}${f.unit}`, 0, 0, big ? 130 : 110, big ? 'gold' : 'silver', now);
        c.restore();
        break;
      }
      case 'neon': {
        const e = now - f.t0;
        const on = e > 260 || [40, 120, 200].some(k => Math.abs(e - k) < 30);   // 点灯時のチラつき
        c.globalAlpha = Math.min(1, (1 - t) * 5) * (on ? 1 : 0.25);
        c.fillStyle = 'rgba(0,10,20,0.45)'; c.fillRect(0, 160, LW, 200);
        const w = Math.min(900, f.a!.length * 62 + 120);
        c.strokeStyle = f.color!; c.lineWidth = 4; c.shadowColor = f.color!; c.shadowBlur = 24;
        c.beginPath(); c.moveTo(480 - w / 2 + 30, 180); c.lineTo(480 + w / 2, 180); c.lineTo(480 + w / 2 - 30, 330); c.lineTo(480 - w / 2, 330); c.closePath(); c.stroke();
        c.shadowBlur = 0;
        this.neonText(c, f.a!, 480, 250, 96, f.color!, now, w - 110);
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
        // 会話パネル: 角を削った枠＋名前札（敵は赤枠・右寄せ）
        c.globalAlpha = Math.min(1, t * 8, (1 - t) * 6);
        const y = 436, x0 = 150, w = 790, h = 80, k = 16, col = f.color!;
        c.beginPath(); c.moveTo(x0 + k, y); c.lineTo(x0 + w, y); c.lineTo(x0 + w, y + h - k); c.lineTo(x0 + w - k, y + h); c.lineTo(x0, y + h); c.lineTo(x0, y + k); c.closePath();
        c.fillStyle = 'rgba(6,10,14,0.78)'; c.fill(); c.strokeStyle = col; c.lineWidth = 2; c.shadowColor = col; c.shadowBlur = 10; c.stroke(); c.shadowBlur = 0;
        c.fillStyle = col; c.beginPath(); c.moveTo(x0 + 20, y - 16); c.lineTo(x0 + 150, y - 16); c.lineTo(x0 + 138, y + 10); c.lineTo(x0 + 8, y + 10); c.fill();
        c.font = '900 18px sans-serif'; c.fillStyle = '#120804'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(f.a!, x0 + 79, y - 3);
        const shown = f.b!.slice(0, Math.ceil((now - f.t0) / 45));   // 1文字ずつ表示
        c.font = '700 28px "Hiragino Kaku Gothic ProN", sans-serif'; c.textAlign = 'left'; c.fillStyle = '#fff';
        c.fillText(shown, x0 + 26, y + 48);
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
  /** 金の唐草装飾（右側。左は鏡像で描く） */
  private filigree(c: Ctx, gold: CanvasGradient) {
    const paths: [string, number][] = [
      ['M150 -50 C215 -135 330 -110 318 -40 C310 6 252 4 258 -34 C262 -58 292 -56 290 -38', 1],
      ['M150 50 C215 135 330 110 318 40 C310 -6 252 -4 258 34 C262 58 292 56 290 38', 1],
      ['M160 0 C220 -26 300 -14 360 0 C300 14 220 26 160 0 Z', 0],
      ['M210 -92 C232 -150 280 -168 310 -150 C282 -142 256 -122 246 -92', 0],
      ['M210 92 C232 150 280 168 310 150 C282 142 256 122 246 92', 0],
    ];
    for (const [d, open] of paths) {
      const p = new Path2D(d);
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.lineWidth = open ? 20 : 8; c.strokeStyle = '#3a1800'; c.stroke(p);
      if (!open) { c.fillStyle = gold; c.fill(p); }
      c.lineWidth = open ? 12 : 3; c.strokeStyle = open ? gold : '#fff3c0'; c.stroke(p);
      if (open) { c.lineWidth = 3; c.strokeStyle = 'rgba(255,250,220,.85)'; c.stroke(p); }
    }
    // 先端の玉飾り
    for (const [x, y] of [[290, -38], [290, 38], [362, 0]]) {
      const g = c.createRadialGradient(x - 3, y - 3, 1, x, y, 11); g.addColorStop(0, '#fff'); g.addColorStop(.4, '#ffd34a'); g.addColorStop(1, '#7a4200');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, 10, 0, Math.PI * 2); c.fill();
    }
  }

  // ---- 獲得枚数の大告知 ----
  private drawJack(c: Ctx, f: Fx, now: number) {
    const J = f.jk!, e = now - f.t0, t = e / f.dur;
    const ANT = J.tier >= 1 ? 380 : 100;            // 溜め
    const CNT = [380, 800, 1050, 1300][J.tier];     // 数え上げ
    const fade = Math.min(1, (1 - t) * 7);
    c.save(); c.globalAlpha = fade;
    // 背景: 暗いオレンジ→中心の白金。溜め中は暗く、光が中心へ集まる
    const pow = e < ANT ? 0.25 + 0.5 * (e / ANT) : 1;
    const cx = 480, cy = 280;
    const bg = c.createRadialGradient(cx, cy, 10, cx, cy, 620);
    bg.addColorStop(0, `rgba(255,224,140,${pow})`); bg.addColorStop(.2, `rgba(255,170,40,${pow})`); bg.addColorStop(.5, `rgba(235,90,10,${.95 * pow + .05})`);
    bg.addColorStop(.85, 'rgba(90,18,0,.97)'); bg.addColorStop(1, 'rgba(30,4,0,.98)');
    c.fillStyle = bg; c.fillRect(0, 0, LW, LH);
    c.save(); c.translate(cx, cy); c.globalCompositeOperation = 'lighter';
    // 放射光（ゆっくり回転＋鼓動 1.5Hz）
    const beat = 0.75 + 0.25 * Math.sin(e / 106);
    c.rotate(e / 3000);
    for (let i = 0; i < 28; i++) {
      c.rotate(Math.PI * 2 / 28);
      const w = (i % 3 === 0 ? 70 : 34) * (e < ANT ? e / ANT : 1);
      const g = c.createLinearGradient(0, 0, 760, 0);
      g.addColorStop(0, `rgba(255,236,170,${.3 * beat})`); g.addColorStop(1, 'rgba(255,120,20,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.lineTo(760, -w); c.lineTo(760, w); c.fill();
    }
    // 髪の毛ほどの細い放射線（ゆっくり明滅）
    for (let i = 0; i < 120; i++) {
      const a = i * 2.39996 + e / 5000, al = .1 + .22 * Math.max(0, Math.sin(e / 400 + i * 1.3));
      c.strokeStyle = `rgba(255,240,200,${al})`; c.lineWidth = .8;
      c.beginPath(); c.moveTo(Math.cos(a) * 60, Math.sin(a) * 60); c.lineTo(Math.cos(a) * 760, Math.sin(a) * 760); c.stroke();
    }
    c.restore();
    // 溜め: 外から中心へ集まる光の線
    if (e < ANT + 80) {
      c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = 'rgba(255,230,150,.8)'; c.lineCap = 'round';
      for (let i = 0; i < 60; i++) {
        const a = i * 2.39996, k = ((e / ANT) + (i % 7) / 7) % 1, r0 = 700 * (1 - k), r1 = r0 + 90;
        c.lineWidth = 1 + (i % 4);
        c.beginPath(); c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * .7); c.lineTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * .7); c.stroke();
      }
      c.restore();
    }
    // 着弾以降: 飛び散る破片・火花・きらめき
    if (e >= ANT) {
      const ea = e - ANT;
      if (!J.landed) { J.landed = true; J.onLand?.(); this.flash('#fff7d0', 110); this.shake(10 + J.tier * 5, 320); }
      c.save(); c.globalCompositeOperation = 'lighter';
      // 細い光の糸（中心から曲線を描いて伸びる髪の毛ほどの光。芯1px＋淡い外光）
      for (const th of J.threads) {
        const k = ((ea / th.per) + th.ph) % 1, len = th.len * Math.min(1, ea / 260);
        const head = k * (len + 220), tail = Math.max(0, head - th.tail);
        if (tail > len) continue;
        const P = (u: number) => { const r = 40 + u, a = th.a + th.curl * (u / 600); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * .72]; };
        const al = (1 - k) * .95;
        for (const [w, aa] of [[4.5, .18], [1.1, 1]] as [number, number][]) {
          c.strokeStyle = `rgba(255,${226 + th.tone},${170 + th.tone * 2},${al * aa})`; c.lineWidth = w; c.lineCap = 'round';
          c.beginPath(); let [x0, y0] = P(tail); c.moveTo(x0, y0);
          for (let u = tail; u <= Math.min(head, len); u += 18) { [x0, y0] = P(u); c.lineTo(x0, y0); }
          c.stroke();
        }
      }
      // 鏡の破片（細長い不定形の薄片。回転に応じて一瞬だけ強く光を反射し、縁が細く光る）
      c.globalCompositeOperation = 'source-over';
      for (const sd of J.shards) {
        const k = ea / 1000, dr = 1 - Math.exp(-k * 1.6);
        const x = cx + sd.vx * dr / 1.6, y = cy + sd.vy * dr / 1.6 + 30 * k * k;
        if (x < -120 || x > LW + 120 || y < -120 || y > LH + 120) continue;
        const rot = sd.r + sd.vr * k, tilt = Math.cos(sd.ph + sd.vt * k);           // 面の向き（裏返り）
        const glint = Math.max(0, Math.cos(sd.ph * 1.7 + sd.vt * 1.3 * k)) ** 6;     // 鏡面反射の瞬き
        c.save(); c.globalAlpha = fade * Math.min(1, 1.6 - k * .45);
        c.translate(x, y); c.rotate(rot); c.scale(sd.s * (0.25 + 0.75 * Math.abs(tilt)), sd.s);
        const P = sd.pts;
        const path = new Path2D(); P.forEach(([px, py], i) => i ? path.lineTo(px, py) : path.moveTo(px, py)); path.closePath();
        // 面: 暗いガラス越しに背景の橙を映し、反射時は白金に
        const g = c.createLinearGradient(-sd.L / 2, -sd.W, sd.L / 2, sd.W);
        const b = 0.25 + 0.75 * glint;
        g.addColorStop(0, `rgba(${60 + 195 * b},${18 + 200 * b},${4 + 180 * b},.55)`);
        g.addColorStop(.45, `rgba(255,${150 + 100 * b},${50 + 180 * b},${.35 + .5 * b})`);
        g.addColorStop(.55, `rgba(255,255,${230},${.25 + .7 * b})`);
        g.addColorStop(1, `rgba(${90 + 160 * b},${30 + 120 * b},0,.5)`);
        c.fillStyle = g; c.fill(path);
        // 細い光の縁
        c.lineJoin = 'round'; c.lineWidth = 1 / sd.s; c.strokeStyle = `rgba(255,246,215,${.55 + .45 * glint})`; c.stroke(path);
        // 内側の鋭い反射線
        c.globalCompositeOperation = 'lighter';
        c.lineWidth = 1.4 / sd.s; c.strokeStyle = `rgba(255,255,240,${.25 + .75 * glint})`;
        c.beginPath(); c.moveTo(P[0][0] * .8, P[0][1] * .8); c.lineTo(P[2][0] * .8, P[2][1] * .8); c.stroke();
        c.restore();
        // 反射の瞬きに十字の光芒
        if (glint > .45) {
          const r = sd.s * 10 * glint;
          c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = fade * glint;
          const fg = c.createRadialGradient(x, y, 0, x, y, r * 2.2); fg.addColorStop(0, 'rgba(255,255,240,.9)'); fg.addColorStop(1, 'rgba(255,200,120,0)');
          c.fillStyle = fg; c.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
          c.strokeStyle = 'rgba(255,252,235,.9)'; c.lineWidth = 1;
          c.beginPath(); c.moveTo(x - r * 4, y); c.lineTo(x + r * 4, y); c.moveTo(x, y - r * 3); c.lineTo(x, y + r * 3); c.stroke();
          c.restore();
        }
      }
      c.globalCompositeOperation = 'lighter';
      // 微細な火の粉（細い短線）
      for (let i = 0; i < 70; i++) {
        const a = i * 2.39996, sp = 260 + (i * 97) % 520, k = ((ea / 1100) + (i % 11) / 11) % 1;
        const r = 70 + sp * k, len = 14 + 26 * (1 - k);
        c.strokeStyle = `rgba(255,${214 + (i % 5) * 8},150,${(1 - k) * .85})`; c.lineWidth = .8 + (1 - k) * .8;
        c.beginPath(); c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * .75); c.lineTo(cx + Math.cos(a) * (r + len), cy + Math.sin(a) * (r + len) * .75); c.stroke();
      }
      // きらめき（十字星）
      for (let i = 0; i < 30; i++) {
        const x = (i * 211 + 37) % LW, y = (i * 137 + 91) % LH, tw = Math.max(0, Math.sin(e / 170 + i * 1.9)), r = (3 + (i % 4) * 2.5) * tw;
        if (r < .5) continue;
        c.fillStyle = '#fffbe8';
        c.beginPath(); c.moveTo(x, y - r * 3.2); c.lineTo(x + r * .5, y); c.lineTo(x, y + r * 3.2); c.lineTo(x - r * .5, y); c.fill();
        c.beginPath(); c.moveTo(x - r * 3.2, y); c.lineTo(x, y + r * .5); c.lineTo(x + r * 3.2, y); c.lineTo(x, y - r * .5); c.fill();
      }
      c.restore();
    }
    // 数字: 数え上げ → 確定で二撃目
    if (e >= ANT) {
      const ea = e - ANT, kc = Math.min(1, ea / CNT);
      const val = kc >= 1 ? J.n : Math.floor(J.n * (1 - (1 - kc) ** 2.2));
      if (val !== J.shown) {
        if (J.shown >= 0 && val !== J.n && now - (J.lastTick ?? 0) > 45) { J.onTick?.(kc); J.lastTick = now; }
        J.shown = val; J.img = renderJackText(`+${val}`, '枚');
      }
      if (kc >= 1 && !J.final) {
        J.final = true; J.tf = now; J.onFinal?.(); this.shake(8 + J.tier * 4, 260);
        const N = [10, 26, 44, 70][J.tier];
        for (let i = 0; i < N; i++) J.coins.push({ x: 60 + Math.random() * 840, y: -40 - Math.random() * 260, vy: 160 + Math.random() * 260, vx: (Math.random() - .5) * 120, r: 16 + Math.random() * 14, sp: 4 + Math.random() * 8, ph: Math.random() * 6 });
      }
      // 拡大して飛び込み → 一瞬止め → わずかに戻って着地。確定時にもう一度ドン
      const p = ea < 90 ? 2.6 - (ea / 90) * 1.5 : ea < 160 ? 1.1 : ea < 300 ? 1.1 - (ea - 160) / 140 * .1 : 1;
      const p2 = J.final ? 1 + .14 * Math.max(0, 1 - (now - J.tf!) / 260) : 1;
      const breathe = 1 + .015 * Math.sin(e / 160);
      const img = J.img!, k = Math.min(940 / img.width, 400 / img.height) * p * p2 * breathe;
      c.save(); c.translate(cx, cy + 10); c.scale(k, k);
      // 文字の背後を暗く締めてコントラストを出す（明るい背景に金が溶けないように）
      const dk = c.createRadialGradient(0, 0, 20, 0, 0, img.width * .62);
      dk.addColorStop(0, 'rgba(40,6,0,.62)'); dk.addColorStop(.7, 'rgba(60,10,0,.35)'); dk.addColorStop(1, 'rgba(60,10,0,0)');
      c.fillStyle = dk; c.beginPath(); c.ellipse(0, 0, img.width * .62, img.height * .62, 0, 0, Math.PI * 2); c.fill();
      c.drawImage(img, -img.width / 2, -img.height / 2);
      // 光の帯が文字を斜めに流れる
      const sw = ((e * 1.1) % 2200) - 1100;
      c.globalCompositeOperation = 'source-atop';
      c.restore();
      c.save(); c.translate(cx, cy + 10); c.scale(k, k);
      const lay = jackShine(img, sw);
      c.globalCompositeOperation = 'lighter'; c.drawImage(lay, -img.width / 2, -img.height / 2);
      c.restore();
      // 金のリング（着弾・確定）
      for (const [t1, big] of [[f.t0 + ANT, 1], [J.tf ?? 0, 1.4]] as [number, number][]) {
        if (!t1) continue;
        const kr = (now - t1) / 600; if (kr < 0 || kr > 1) continue;
        c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = `rgba(255,230,150,${(1 - kr) * .9})`; c.lineWidth = 18 * (1 - kr) + 2;
        c.beginPath(); c.ellipse(cx, cy, 120 + 520 * kr * big, (120 + 520 * kr * big) * .55, 0, 0, Math.PI * 2); c.stroke(); c.restore();
      }
    }
    // コインの雨
    for (const co of J.coins) {
      const k = (now - J.tf!) / 1000, x = co.x + co.vx * k, y = co.y + co.vy * k + 380 * k * k;
      if (y > LH + 40) continue;
      const sx = Math.cos(co.ph + co.sp * k);
      c.save(); c.translate(x, y); c.scale(Math.max(.12, Math.abs(sx)), 1);
      const g = c.createRadialGradient(-co.r * .3, -co.r * .3, 2, 0, 0, co.r);
      g.addColorStop(0, '#fffbe0'); g.addColorStop(.45, '#ffcc33'); g.addColorStop(1, '#9a5200');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, co.r, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#7a3c00'; c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, co.r * .68, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = 'rgba(255,248,215,.9)'; c.lineWidth = 1; c.beginPath(); c.arc(0, 0, co.r - .8, Math.PI * 1.05, Math.PI * 1.75); c.stroke();
      if (Math.abs(sx) > .96) { c.globalCompositeOperation = 'lighter'; c.strokeStyle = 'rgba(255,255,240,.9)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-co.r * 1.6, -co.r * .4); c.lineTo(co.r * 1.6, -co.r * .4); c.moveTo(-co.r * .3, -co.r * 1.6); c.lineTo(-co.r * .3, co.r * .9); c.stroke(); }
      c.restore();
    }
    if (f.a) this.label(c, f.a, 480, 64, 34, '#fff3c0');
    if (J.tier === 3 && J.final) this.metal(c, 'MEGA GET!!', 480, 470, 58, 'red', now);
    c.restore();
  }

  /** 金の唐草装飾だけ（3D の WIN の背後） */
  goldFrame(c: Ctx, x: number, y: number, s: number) {
    c.save(); c.translate(x, y); c.scale(s * 1.08, s * 1.08);
    const gold = c.createLinearGradient(0, -120, 0, 120);
    gold.addColorStop(0, '#fff6c8'); gold.addColorStop(.25, '#ffd040'); gold.addColorStop(.5, '#b8680a'); gold.addColorStop(.75, '#ffe070'); gold.addColorStop(1, '#8a4800');
    for (const dir of [-1, 1]) { c.save(); c.scale(dir, 1); c.translate(20, 0); this.filigree(c, gold); c.restore(); }
    c.restore();
  }

  /** 立体の金「WIN」（押し出し＋金の面＋白いハイライト帯＋流れる光） */
  goldWin(c: Ctx, x: number, y: number, s: number, now: number) {
    c.save(); c.translate(x, y); c.scale(s, s);
    const gold = c.createLinearGradient(0, -120, 0, 120);
    gold.addColorStop(0, '#fff6c8'); gold.addColorStop(.25, '#ffd040'); gold.addColorStop(.5, '#b8680a'); gold.addColorStop(.75, '#ffe070'); gold.addColorStop(1, '#8a4800');
    for (const dir of [-1, 1]) { c.save(); c.scale(dir, 1); this.filigree(c, gold); c.restore(); }
    c.font = '900 200px "Arial Black", "Helvetica Neue", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const T = 'WIN';
    // 押し出し（奥行き）
    for (let i = 16; i > 0; i--) { const k = i / 16; c.fillStyle = `rgb(${Math.round(150 - 110 * k)},${Math.round(80 - 60 * k)},${Math.round(10 - 8 * k)})`; c.fillText(T, i * 0.5, i * 1.1); }
    c.lineJoin = 'round';
    c.lineWidth = 22; c.strokeStyle = '#2a1000'; c.strokeText(T, 0, 0);
    c.lineWidth = 12; c.strokeStyle = gold; c.strokeText(T, 0, 0);
    const face = c.createLinearGradient(0, -80, 0, 80);
    face.addColorStop(0, '#fffbe0'); face.addColorStop(.16, '#ffe36a'); face.addColorStop(.38, '#fff'); face.addColorStop(.47, '#ffd24a');
    face.addColorStop(.55, '#d8860e'); face.addColorStop(.75, '#ffcc33'); face.addColorStop(1, '#a45a00');
    c.fillStyle = face; c.fillText(T, 0, 0);
    c.lineWidth = 2.5; c.strokeStyle = 'rgba(255,255,235,.9)'; c.strokeText(T, 0, -2);
    // 斜めに流れる光
    const sx = ((now / 3) % 1100) - 550;
    const sh = c.createLinearGradient(sx - 90, -100, sx + 90, 100);
    sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(.5, 'rgba(255,255,255,.75)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    c.globalCompositeOperation = 'lighter'; c.fillStyle = sh; c.fillText(T, 0, 0);
    c.restore();
  }

  /** 金縁のメタリック（ゴシック体・立体）文字。報酬の枚数など */
  goldNum(c: Ctx, s: string, x: number, y: number, size: number, now: number, maxW = LW - 60, align: CanvasTextAlign = 'center', raw = false) {
    if (!raw && this.mixed(c, s, x, y, size * 1.1, 'chrome', `900 ${size}px "Hiragino Kaku Gothic StdN", "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif`,
      align === 'left' ? 'left' : align === 'right' ? 'right' : 'center', (seg, px) => this.goldNum(c, seg, px, 0, size, now, 1e9, 'left', true), now, maxW)) return;
    c.save();
    c.font = `900 ${size}px "Hiragino Kaku Gothic StdN", "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif`;
    c.textAlign = align; c.textBaseline = 'middle';
    const w = c.measureText(s).width; const k = w > maxW ? maxW / w : 1;
    c.translate(x, y); c.scale(k, 1);
    for (let i = 8; i > 0; i--) { c.fillStyle = i > 5 ? '#1a1206' : '#5a3a08'; c.fillText(s, i * .4, i * .9); }
    c.lineJoin = 'round';
    c.lineWidth = size * .26; c.strokeStyle = '#2a1600'; c.strokeText(s, 0, 0);
    const rim = c.createLinearGradient(0, -size / 2, 0, size / 2);
    rim.addColorStop(0, '#fff4b8'); rim.addColorStop(.3, '#ffcc33'); rim.addColorStop(.55, '#9a5a06'); rim.addColorStop(.8, '#ffd860'); rim.addColorStop(1, '#7a4000');
    c.lineWidth = size * .15; c.strokeStyle = rim; c.strokeText(s, 0, 0);
    const face = c.createLinearGradient(0, -size / 2, 0, size / 2);
    face.addColorStop(0, '#ffffff'); face.addColorStop(.3, '#dfe6ee'); face.addColorStop(.48, '#8e9aa8'); face.addColorStop(.52, '#5a6674');
    face.addColorStop(.75, '#e8eef4'); face.addColorStop(1, '#9aa6b4');
    c.fillStyle = face; c.fillText(s, 0, 0);
    const sx = ((now / 4) % 900) - 450;
    const sh = c.createLinearGradient(sx - 60, 0, sx + 60, 0);
    sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(.5, 'rgba(255,255,255,.7)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    c.globalCompositeOperation = 'lighter'; c.fillStyle = sh; c.fillText(s, 0, 0);
    c.restore();
  }

  /**
   * 数字を 3D グリフ、それ以外を plain で描く（数字が無い／アトラス未準備なら false）。
   * font は plain 部分の幅を測るためのフォント
   */
  private mixed(c: Ctx, s: string, x: number, y: number, size: number, kind: GlyphKind, font: string, align: 'center' | 'left' | 'right',
    plain: (seg: string, px: number) => void, now: number, maxW = LW - 40): boolean {
    const map = GLYPHS[kind];
    if (!map || !/[0-9]/.test(s)) return false;
    const runs = s.split(/([0-9+\-,.]+)/).filter(r => r).map(r => ({ r, g: /[0-9]/.test(r) }));
    c.save(); c.font = font;
    const ws = runs.map(({ r, g }) => g ? [...r].reduce((a, ch) => a + map.get(ch)!.adv * size, 0) : c.measureText(r).width);
    c.restore();
    const total = ws.reduce((a, b) => a + b, 0);
    const k = total > maxW ? maxW / total : 1;
    c.save(); c.translate(x, y); c.scale(k, k);
    let px = align === 'center' ? -total / 2 : align === 'right' ? -total : 0;
    const sweep = ((now / 2) % (total + size * 4)) - size * 2 - total / 2;
    runs.forEach(({ r, g }, i) => {
      if (!g) { plain(r, px); px += ws[i]; return; }
      for (const ch of r) {
        const gl = map.get(ch)!, u = size / G.S, iw = gl.img.width / G.RES * u, ih = gl.img.height / G.RES * u;
        const left = px - G.PAD * G.S * u, top = -(G.TOP - G.MID) * G.S * u;
        c.drawImage(gl.img, left, top, iw, ih);
        // 光の帯が通過するときだけ加算で重ねて金属の照り返しにする
        const a = Math.max(0, 1 - Math.abs(px + gl.adv * size / 2 - sweep) / size) * 0.55;
        if (a > 0.02) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= a; c.drawImage(gl.img, left, top, iw, ih); c.restore(); }
        px += gl.adv * size;
      }
    });
    c.restore();
    return true;
  }

  metal(c: Ctx, s: string, x: number, y: number, size: number, kind: 'gold' | 'silver' | 'red', now: number) {
    const font = `italic 900 ${size}px "Arial Black", "Hiragino Kaku Gothic ProN", sans-serif`;
    if (this.mixed(c, s, x, y, size * 1.05, kind, font, 'center', (seg, px) => this.metalRaw(c, seg, px, 0, size, kind, now, 'left'), now)) return;
    this.metalRaw(c, s, x, y, size, kind, now, 'center');
  }
  private metalRaw(c: Ctx, s: string, x: number, y: number, size: number, kind: 'gold' | 'silver' | 'red', now: number, align: CanvasTextAlign) {
    const p = METAL[kind];
    c.save();
    c.font = `italic 900 ${size}px "Arial Black", "Hiragino Kaku Gothic ProN", sans-serif`;
    c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round';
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
  neonText(c: Ctx, s: string, x: number, y: number, size: number, color: string, now: number, maxW = LW - 80, align: CanvasTextAlign = 'center') {
    if (align === 'center' && this.mixed(c, s, x, y, size * 1.05, 'gold', `italic 900 ${size}px "Arial Black", sans-serif`, 'center', (seg, px) => this.neonText(c, seg, px, 0, size, color, now, 1e9, 'left'), now, maxW)) return;
    c.save();
    c.font = `italic 900 ${size}px "Arial Black", sans-serif`;
    const w = c.measureText(s).width;
    if (w > maxW) { size = Math.floor(size * maxW / w); c.font = `italic 900 ${size}px "Arial Black", sans-serif`; }
    c.textAlign = align; c.textBaseline = 'middle';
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
  private label(c: Ctx, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center') {
    if (align === 'center' && /[0-9]/.test(s)) {
      const font = `900 ${size}px "Arial Black", "Hiragino Kaku Gothic ProN", sans-serif`;
      const kind: GlyphKind = /^#ff[a-e]|^#ffd|^#ffe/i.test(color) && !/^#fff/i.test(color) ? 'gold' : 'silver';
      if (this.mixed(c, s, x, y, size * 1.12, kind, font, 'center', (seg, px) => this.label(c, seg, px, 0, size, color, 'left'), performance.now())) return;
    }
    c.save();
    c.font = `900 ${size}px "Arial Black", "Hiragino Kaku Gothic ProN", sans-serif`;
    const w = c.measureText(s).width;
    if (align === 'center' && w > LW - 60) { size = Math.floor(size * (LW - 60) / w); c.font = `900 ${size}px "Arial Black", "Hiragino Kaku Gothic ProN", sans-serif`; }
    c.textAlign = align; c.textBaseline = 'middle';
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
  /** 上部中央のピル型表示 */
  private pill(c: Ctx, s: string, col: string) {
    c.save();
    c.font = '900 26px "Arial Black", "Hiragino Kaku Gothic ProN", sans-serif';
    const w = c.measureText(s).width + 56, x = 480 - w / 2, y = 10, h = 42;
    c.beginPath(); c.roundRect(x, y, w, h, h / 2);
    c.fillStyle = 'rgba(0,0,0,0.7)'; c.fill(); c.strokeStyle = col; c.lineWidth = 3; c.shadowColor = col; c.shadowBlur = 12; c.stroke();
    c.shadowBlur = 0; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 480, y + h / 2 + 1);
    c.restore();
  }
  /** 権利バッジ */
  private badge(c: Ctx, s: string, x: number, y: number, now: number) {
    c.save();
    c.font = 'italic 900 13px "Arial Black", sans-serif';
    const w = c.measureText(s).width + 30;
    c.fillStyle = `rgba(150,40,220,${0.75 + 0.2 * Math.sin(now / 200)})`;
    c.beginPath(); c.moveTo(x + 10, y); c.lineTo(x + w, y); c.lineTo(x + w - 10, y + 26); c.lineTo(x, y + 26); c.fill();
    c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(s, x + 14, y + 14);
    c.restore();
  }
  /** ガラスのヒビ（シアン発光） */
  private crack(c: Ctx, x: number, y: number, seed: number, now: number) {
    c.save();
    c.strokeStyle = '#bff6ff'; c.shadowColor = '#2ad8ff'; c.shadowBlur = 10 + 4 * Math.sin(now / 200 + seed); c.lineWidth = 2;
    let r = seed * 9301 + 49297;
    const rnd = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + rnd() * 0.5; let px = x, py = y;
      c.beginPath(); c.moveTo(px, py);
      for (let j = 0; j < 4; j++) { px += Math.cos(a + (rnd() - 0.5) * 0.8) * (14 + rnd() * 22); py += Math.sin(a + (rnd() - 0.5) * 0.8) * (14 + rnd() * 22); c.lineTo(px, py); }
      c.stroke();
    }
    c.beginPath(); c.arc(x, y, 18, 0, Math.PI * 2); c.stroke();
    c.fillStyle = 'rgba(200,250,255,0.5)'; c.beginPath(); c.arc(x, y, 6, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  hole(c: Ctx, x: number, y: number, r: number) {
    c.fillStyle = '#111'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(255,200,120,0.7)'; c.lineWidth = 2;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + x; c.beginPath(); c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.lineTo(x + Math.cos(a) * r * 1.8, y + Math.sin(a) * r * 1.8); c.stroke(); }
  }
}


// ---- 獲得枚数の立体文字（参考: 厚い押し出し＋内側に同心の溝がある金のブロック文字） ----
interface Jack { n: number; tier: number; shown: number; img: HTMLCanvasElement | null; landed: boolean; final: boolean; tf?: number; lastTick?: number;
  title?: string; onTick?: (k: number) => void; onLand?: () => void; onFinal?: () => void;
  coins: { x: number; y: number; vy: number; vx: number; r: number; sp: number; ph: number }[];
  shards: { vx: number; vy: number; r: number; vr: number; s: number; ph: number; vt: number; L: number; W: number; pts: [number, number][] }[];
  threads: { a: number; curl: number; len: number; tail: number; per: number; ph: number; tone: number }[] }
function makeShards(tier: number) {
  const n = [26, 44, 64, 84][tier];
  return Array.from({ length: n }, (_, i) => {
    const a = i * 2.39996 + Math.random() * .4, sp = 220 + Math.random() * 900;
    // 細長い不定形（5〜6角形）の薄片
    const L = 18 + Math.random() * 70, W = 3 + Math.random() * (L * .28), m = 5 + (Math.random() < .5 ? 1 : 0);
    const pts: [number, number][] = Array.from({ length: m }, (_, j) => {
      const t = j / m * Math.PI * 2, rr = .7 + Math.random() * .45;
      return [Math.cos(t) * L / 2 * rr, Math.sin(t) * W / 2 * rr * (j % 2 ? 1.3 : .8)];
    });
    return { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * .72, r: Math.random() * 6.3, vr: (Math.random() - .5) * 5, s: .55 + Math.random() * 1.25,
      ph: Math.random() * 6.3, vt: 3 + Math.random() * 9, L, W, pts };
  });
}
function makeThreads(tier: number) {
  const n = [30, 46, 60, 76][tier];
  return Array.from({ length: n }, (_, i) => ({ a: i * 2.39996 + Math.random() * .2, curl: (Math.random() - .5) * 1.6, len: 380 + Math.random() * 420,
    tail: 120 + Math.random() * 260, per: 700 + Math.random() * 900, ph: Math.random(), tone: Math.floor(Math.random() * 24) }));
}
const jackCache = new Map<string, HTMLCanvasElement>();
export function renderJackText(main: string, unit: string): HTMLCanvasElement {
  const key = main + unit; const hit = jackCache.get(key); if (hit) return hit;
  const S = 300, U = S * .62;
  const fMain = `italic 900 ${S}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
  const fUnit = `900 ${U}px "Hiragino Kaku Gothic StdN", "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif`;
  const m = document.createElement('canvas').getContext('2d')!;
  m.font = fMain; const wM = m.measureText(main).width; m.font = fUnit; const wU = m.measureText(unit).width;
  const D = 46, pad = 56, W = Math.ceil(wM + wU + 20 + pad * 2 + D), H = Math.ceil(S * 1.25 + pad * 2 + D);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
  const base = pad + S * .98;
  const segs: [string, string, number, number][] = [[main, fMain, pad, base], [unit, fUnit, pad + wM + 20, base - S * .04]];
  // 1) 押し出し（右下奥へ。奥ほど暗い銅色）
  for (let i = D; i > 0; i--) {
    const k = i / D;
    // 手前は明るい銅、奥ほど暗く。一定間隔で金の稜線を入れて奥行きのある金属ブロックに
    c.fillStyle = `rgb(${Math.round(196 - 160 * k)},${Math.round(98 - 84 * k)},${Math.round(22 - 18 * k)})`;
    for (const [s, f, x, y] of segs) { c.font = f; c.fillText(s, x + i * .7, y + i * .9); }
    if (i % 11 === 0) {
      c.lineWidth = 1.6; c.strokeStyle = `rgba(255,${200 - 60 * k},${110 - 60 * k},${.85 - .4 * k})`;
      for (const [s, f, x, y] of segs) { c.font = f; c.strokeText(s, x + i * .7, y + i * .9); }
    }
  }
  // 押し出し側面の縁取り（立体の稜線）
  c.strokeStyle = 'rgba(255,190,90,.55)'; c.lineWidth = 2;
  for (const [s, f, x, y] of segs) { c.font = f; c.strokeText(s, x + D * .7, y + D * .9); }
  // 2) 外周: 黒→金→焦げ茶の縁
  for (const [w, col] of [[30, '#160600'], [22, '#ffd060'], [14, '#4a1c00']] as [number, string][]) {
    c.lineWidth = w; c.strokeStyle = col; for (const [s, f, x, y] of segs) { c.font = f; c.strokeText(s, x, y); }
  }
  // 3) 前面: 金のグラデーション＋内側に同心の溝（source-atop で縁取りを内側にだけ描く）
  const fc = document.createElement('canvas'); fc.width = W; fc.height = H;
  const x2 = fc.getContext('2d')!; x2.textBaseline = 'alphabetic'; x2.lineJoin = 'round';
  const g = x2.createLinearGradient(0, base - S * .78, 0, base + 10);
  g.addColorStop(0, '#fff6c8'); g.addColorStop(.2, '#ffd23a'); g.addColorStop(.44, '#ff9a10'); g.addColorStop(.5, '#7a2800'); g.addColorStop(.6, '#d06400'); g.addColorStop(.85, '#ffc03a'); g.addColorStop(1, '#ffe89a');
  x2.fillStyle = g; for (const [s, f, x, y] of segs) { x2.font = f; x2.fillText(s, x, y); }
  x2.globalCompositeOperation = 'source-atop';
  for (const [w, col] of [[30, 'rgba(70,20,0,.98)'], [23, '#ffd860'], [16, 'rgba(110,40,0,.95)'], [10, '#fff0a8'], [5, 'rgba(150,64,0,.9)']] as [number, string][]) {
    x2.strokeStyle = col; for (const [s, f, x, y] of segs) { x2.lineWidth = s === unit ? w * .45 : w; x2.font = f; x2.strokeText(s, x, y); }
  }
  // 上半分の照り返し
  const hl = x2.createLinearGradient(0, base - S * .8, 0, base - S * .35); hl.addColorStop(0, 'rgba(255,255,255,.35)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
  x2.fillStyle = hl; x2.fillRect(0, 0, W, H);
  c.drawImage(fc, 0, 0);
  // 細い光の縁（輪郭に沿った1〜2pxの光）＋内側のごく細い反射線
  c.globalCompositeOperation = 'lighter';
  for (const [w, col] of [[3, 'rgba(255,250,225,.9)'], [7, 'rgba(255,200,90,.22)']] as [number, string][]) {
    c.lineWidth = w; c.strokeStyle = col; for (const [s, f, x, y] of segs) { c.font = f; c.strokeText(s, x, y); }
  }
  c.globalCompositeOperation = 'source-over';
  jackCache.set(key, cv); if (jackCache.size > 400) jackCache.delete(jackCache.keys().next().value!);
  return cv;
}
/** 文字の形に沿って流れる光の帯（加算で重ねる） */
let shineCv: HTMLCanvasElement | null = null;
function jackShine(img: HTMLCanvasElement, x: number) {
  if (!shineCv) shineCv = document.createElement('canvas');
  const cv = shineCv; if (cv.width !== img.width || cv.height !== img.height) { cv.width = img.width; cv.height = img.height; }
  const c = cv.getContext('2d')!; c.clearRect(0, 0, cv.width, cv.height);
  c.globalCompositeOperation = 'source-over'; c.drawImage(img, 0, 0);
  c.globalCompositeOperation = 'source-in';
  const cx = cv.width / 2 + x;
  const g = c.createLinearGradient(cx - 80, 0, cx + 80, cv.height);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,250,220,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, cv.width, cv.height);
  return cv;
}
