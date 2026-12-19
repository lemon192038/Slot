// リール図柄をCanvasで描画してスプライト化（オリジナルデザイン）
import type { Sym } from '@core/reels.ts';

export const CELL_W = 180;
export const CELL_H = 120;

type Ctx = CanvasRenderingContext2D;

function lin(ctx: Ctx, y0: number, y1: number, stops: [number, string][]) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function seven(ctx: Ctx, w: number, h: number) {
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.transform(1, 0, -0.18, 1, 0, 0);
  const path = new Path2D('M-34,-44 L38,-44 L38,-30 L4,46 L-20,46 L12,-24 L-34,-24 Z');
  ctx.shadowColor = 'rgba(255,40,40,0.9)'; ctx.shadowBlur = 14;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 12; ctx.strokeStyle = '#3a0508'; ctx.stroke(path);
  ctx.shadowBlur = 0;
  ctx.lineWidth = 7; ctx.strokeStyle = lin(ctx, -44, 46, [[0, '#fff6c2'], [0.5, '#e0a520'], [1, '#7a4a00']]); ctx.stroke(path);
  ctx.fillStyle = lin(ctx, -44, 46, [[0, '#ff8a80'], [0.35, '#ff1a1a'], [0.7, '#b00010'], [1, '#5a0008']]);
  ctx.fill(path);
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = lin(ctx, -44, 0, [[0, '#ffffff'], [1, 'rgba(255,255,255,0)']]);
  ctx.fill(new Path2D('M-30,-40 L34,-40 L33,-33 L-30,-28 Z'));
  ctx.restore();
}

function bar(ctx: Ctx, w: number, h: number) {
  const x = w / 2 - 62, y = h / 2 - 26, bw = 124, bh = 52;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
  ctx.fillStyle = lin(ctx, y, y + bh, [[0, '#3b3b48'], [0.5, '#0c0c12'], [1, '#26262f']]);
  roundRect(ctx, x, y, bw, bh, 8); ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 4; ctx.strokeStyle = lin(ctx, y, y + bh, [[0, '#fff2b0'], [0.5, '#d4a017'], [1, '#6e4b00']]);
  roundRect(ctx, x, y, bw, bh, 8); ctx.stroke();
  ctx.font = 'italic 900 40px "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = lin(ctx, y + 6, y + bh - 6, [[0, '#fffbe0'], [0.5, '#ffd23f'], [1, '#c07a00']]);
  ctx.fillText('BAR', w / 2, h / 2 + 2);
  ctx.restore();
}

function bell(ctx: Ctx, w: number, h: number) {
  ctx.save();
  ctx.translate(w / 2, h / 2 + 4);
  const p = new Path2D('M0,-44 C10,-44 14,-36 14,-32 C30,-26 34,-6 36,14 C38,24 46,28 48,34 L-48,34 C-46,28 -38,24 -36,14 C-34,-6 -30,-26 -14,-32 C-14,-36 -10,-44 0,-44 Z');
  ctx.shadowColor = 'rgba(255,200,0,0.7)'; ctx.shadowBlur = 12;
  ctx.fillStyle = lin(ctx, -44, 34, [[0, '#fffbd0'], [0.3, '#ffd83a'], [0.75, '#e09a00'], [1, '#8a5600']]);
  ctx.fill(p);
  ctx.shadowBlur = 0;
  ctx.lineWidth = 3; ctx.strokeStyle = '#6b4200'; ctx.stroke(p);
  ctx.beginPath(); ctx.ellipse(0, 40, 10, 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#c98a00'; ctx.fill(); ctx.stroke();
  ctx.globalAlpha = 0.7; ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.ellipse(-14, -14, 5, 16, 0.25, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1; ctx.fillStyle = '#7a4a00'; ctx.fillRect(-46, 24, 92, 4);
  ctx.restore();
}

function replay(ctx: Ctx, w: number, h: number) {
  const x = w / 2 - 70, y = h / 2 - 30, bw = 140, bh = 60;
  ctx.save();
  ctx.shadowColor = 'rgba(0,160,255,0.8)'; ctx.shadowBlur = 12;
  ctx.fillStyle = lin(ctx, y, y + bh, [[0, '#7fd8ff'], [0.45, '#0a7fe0'], [1, '#063d8a']]);
  roundRect(ctx, x, y, bw, bh, 28); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 4; ctx.strokeStyle = '#e8f8ff'; roundRect(ctx, x + 3, y + 3, bw - 6, bh - 6, 25); ctx.stroke();
  ctx.font = 'italic 900 30px "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 5; ctx.strokeStyle = '#03306b'; ctx.strokeText('REPLAY', w / 2, h / 2 + 2);
  ctx.fillStyle = '#ffffff'; ctx.fillText('REPLAY', w / 2, h / 2 + 2);
  ctx.restore();
}

function cherry(ctx: Ctx, w: number, h: number) {
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2f8a1a'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-18, 14); ctx.quadraticCurveTo(-10, -20, 10, -40); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(22, 18); ctx.quadraticCurveTo(18, -14, 10, -40); ctx.stroke();
  ctx.fillStyle = '#3fb22a';
  ctx.beginPath(); ctx.ellipse(22, -38, 16, 7, -0.4, 0, Math.PI * 2); ctx.fill();
  for (const [cx, cy] of [[-20, 22], [24, 24]] as const) {
    const g = ctx.createRadialGradient(cx - 7, cy - 8, 2, cx, cy, 22);
    g.addColorStop(0, '#ffd0d0'); g.addColorStop(0.25, '#ff2840'); g.addColorStop(1, '#600010');
    ctx.shadowColor = 'rgba(255,0,40,0.6)'; ctx.shadowBlur = 8;
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 20, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.ellipse(cx - 7, cy - 8, 5, 3, -0.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function crystal(ctx: Ctx, w: number, h: number) {
  ctx.save();
  ctx.translate(w / 2, h / 2);
  const pts: [number, number][] = [[0, -48], [34, -14], [22, 44], [-22, 44], [-34, -14]];
  ctx.shadowColor = 'rgba(40,255,180,0.9)'; ctx.shadowBlur = 16;
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
  ctx.fillStyle = lin(ctx, -48, 44, [[0, '#d8fff0'], [0.4, '#22e0a0'], [1, '#04604a']]); ctx.fill();
  ctx.shadowBlur = 0;
  const facets: [string, [number, number][]][] = [
    ['rgba(255,255,255,0.55)', [[0, -48], [-34, -14], [0, -6]]],
    ['rgba(255,255,255,0.25)', [[0, -48], [34, -14], [0, -6]]],
    ['rgba(0,60,40,0.35)', [[0, -6], [34, -14], [22, 44]]],
    ['rgba(0,40,30,0.2)', [[0, -6], [-34, -14], [-22, 44]]],
  ];
  for (const [c, f] of facets) { ctx.fillStyle = c; ctx.beginPath(); f.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); }
  ctx.strokeStyle = '#eafff8'; ctx.lineWidth = 2.5;
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke();
  ctx.restore();
}

function emblem(ctx: Ctx, w: number, h: number) {
  ctx.save();
  ctx.translate(w / 2, h / 2);
  const p = new Path2D('M0,-46 L38,-32 L34,10 C30,30 14,42 0,48 C-14,42 -30,30 -34,10 L-38,-32 Z');
  ctx.shadowColor = 'rgba(160,100,255,0.7)'; ctx.shadowBlur = 10;
  ctx.fillStyle = lin(ctx, -46, 48, [[0, '#d9c8ff'], [0.5, '#6a3fd0'], [1, '#2a1060']]); ctx.fill(p);
  ctx.shadowBlur = 0; ctx.lineWidth = 3.5; ctx.strokeStyle = '#efe6ff'; ctx.stroke(p);
  // 星
  ctx.fillStyle = '#fff6c8';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 9 : 22, a = -Math.PI / 2 + i * Math.PI / 5;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r + 2);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}


// ---- IRON SIGHT 用図柄（オリジナル）----
function ironSeven(ctx: Ctx, w: number, h: number) {
  ctx.save(); ctx.translate(w / 2, h / 2);
  // 照準リング
  ctx.strokeStyle = 'rgba(40,30,10,0.5)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 50, 0, Math.PI * 2); ctx.stroke();
  for (const a of [0, 1, 2, 3]) { ctx.save(); ctx.rotate(a * Math.PI / 2); ctx.fillStyle = 'rgba(40,30,10,0.6)'; ctx.fillRect(-2, -58, 4, 16); ctx.restore(); }
  ctx.transform(1, 0, -0.15, 1, 0, 0);
  const path = new Path2D('M-30,-40 L34,-40 L34,-28 L4,42 L-18,42 L10,-22 L-30,-22 Z');
  ctx.lineJoin = 'round'; ctx.lineWidth = 11; ctx.strokeStyle = '#2a1500'; ctx.stroke(path);
  ctx.fillStyle = lin(ctx, -40, 42, [[0, '#ffe2a6'], [0.3, '#ff9a1f'], [0.7, '#d0560a'], [1, '#5a2000']]);
  ctx.fill(path);
  ctx.globalAlpha = 0.5; ctx.fillStyle = '#fff'; ctx.fill(new Path2D('M-27,-37 L31,-37 L30,-31 L-27,-27 Z'));
  ctx.restore();
}
function ironBar(ctx: Ctx, w: number, h: number) {
  const x = w / 2 - 64, y = h / 2 - 24, bw = 128, bh = 48;
  ctx.save();
  roundRect(ctx, x, y, bw, bh, 6); ctx.fillStyle = '#121212'; ctx.fill();
  ctx.save(); roundRect(ctx, x, y, bw, bh, 6); ctx.clip();
  ctx.fillStyle = '#e8b11c';
  for (let i = -4; i < 14; i++) { ctx.beginPath(); ctx.moveTo(x + i * 14, y); ctx.lineTo(x + i * 14 + 7, y); ctx.lineTo(x + i * 14 - 5, y + 8); ctx.lineTo(x + i * 14 - 12, y + 8); ctx.fill(); ctx.beginPath(); ctx.moveTo(x + i * 14, y + bh - 8); ctx.lineTo(x + i * 14 + 7, y + bh - 8); ctx.lineTo(x + i * 14 - 5, y + bh); ctx.lineTo(x + i * 14 - 12, y + bh); ctx.fill(); }
  ctx.restore();
  ctx.strokeStyle = '#8a8a8a'; ctx.lineWidth = 2; roundRect(ctx, x, y, bw, bh, 6); ctx.stroke();
  ctx.fillStyle = '#f2f2f2'; ctx.font = '900 26px "Arial Black", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('BAR', w / 2, h / 2 + 1);
  ctx.restore();
}
function bullet(ctx: Ctx, w: number, h: number) {
  ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(-Math.PI / 4);
  // 薬莢
  ctx.fillStyle = lin(ctx, -14, 14, [[0, '#7a5a12'], [0.35, '#ffe08a'], [0.6, '#d9a52e'], [1, '#6a4a0a']]);
  roundRect(ctx, -10, -14, 50, 28, 3); ctx.fill();
  ctx.fillStyle = '#6a4a0a'; ctx.fillRect(36, -15, 6, 30);
  // 弾頭
  ctx.fillStyle = lin(ctx, -12, 12, [[0, '#6a2a10'], [0.4, '#f0a070'], [1, '#5a200a']]);
  ctx.beginPath(); ctx.moveTo(-10, -12); ctx.quadraticCurveTo(-50, -10, -54, 0); ctx.quadraticCurveTo(-50, 10, -10, 12); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}
function melon(ctx: Ctx, w: number, h: number) {
  ctx.save(); ctx.translate(w / 2, h / 2 + 10);
  ctx.beginPath(); ctx.arc(0, -6, 46, 0, Math.PI); ctx.closePath();
  ctx.fillStyle = '#1f7a2a'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, -6, 40, 0, Math.PI); ctx.closePath(); ctx.fillStyle = '#f4f7d6'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, -6, 35, 0, Math.PI); ctx.closePath(); ctx.fillStyle = lin(ctx, -6, 30, [[0, '#ff5a5a'], [1, '#d21a2a']]); ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  for (const [sx, sy] of [[-18, 4], [-4, 12], [12, 6], [22, 0], [-26, -2], [2, 0]]) { ctx.beginPath(); ctx.ellipse(sx, sy, 2.5, 4, 0.3, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
function ironReplay(ctx: Ctx, w: number, h: number) {
  ctx.save(); ctx.translate(w / 2, h / 2);
  // ドッグタグ風
  roundRect(ctx, -58, -26, 116, 52, 22);
  ctx.fillStyle = lin(ctx, -26, 26, [[0, '#cfe6f2'], [0.5, '#5aa6cf'], [1, '#1d5a80']]); ctx.fill();
  ctx.strokeStyle = '#0d2f45'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#0d2f45'; ctx.beginPath(); ctx.arc(-44, 0, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'italic 900 22px "Arial Black", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('REPLAY', 6, 1);
  ctx.restore();
}

// 7図柄（色違い）: 斜体の太い7＋縁取り
function seven7(fill: [number, string][], edge: string, glow: string) {
  return (ctx: Ctx, w: number, h: number) => {
    ctx.save(); ctx.translate(w / 2, h / 2);
    ctx.transform(1, 0, -0.28, 1, 0, 0);
    const path = new Path2D('M-46,-40 L48,-40 L48,-26 L6,44 L-22,44 L18,-20 L-46,-20 Z');
    ctx.lineJoin = 'round';
    ctx.shadowColor = glow; ctx.shadowBlur = 10;
    ctx.lineWidth = 12; ctx.strokeStyle = '#1b1206'; ctx.stroke(path);
    ctx.shadowBlur = 0;
    ctx.lineWidth = 5; ctx.strokeStyle = edge; ctx.stroke(path);
    ctx.fillStyle = lin(ctx, -40, 44, fill); ctx.fill(path);
    ctx.globalAlpha = 0.55; ctx.fillStyle = '#fff'; ctx.fill(new Path2D('M-42,-37 L45,-37 L44,-31 L-42,-26 Z'));
    ctx.restore();
  };
}
const whiteSeven = seven7([[0, '#ffffff'], [0.45, '#f4ecd4'], [0.75, '#d9c48f'], [1, '#8a6a2a']], '#e0b340', 'rgba(255,220,120,0.9)');
const greenSeven = seven7([[0, '#d9ffb0'], [0.35, '#6fd23a'], [0.75, '#2a8a1a'], [1, '#0f4a0a']], '#b7f06a', 'rgba(120,255,80,0.8)');
const purpleSeven = seven7([[0, '#ffe0ff'], [0.35, '#d07aff'], [0.75, '#7a2ac0'], [1, '#3a0a6a']], '#f2c14a', 'rgba(220,120,255,0.9)');
function metalBar(ctx: Ctx, w: number, h: number) {
  const x = w / 2 - 70, y = h / 2 - 28, bw = 140, bh = 56;
  ctx.save();
  roundRect(ctx, x - 4, y - 4, bw + 8, bh + 8, 8); ctx.fillStyle = lin(ctx, y - 4, y + bh + 4, [[0, '#d8d8d8'], [0.5, '#6a6a6a'], [1, '#2a2a2a']]); ctx.fill();
  roundRect(ctx, x, y, bw, bh, 5); ctx.fillStyle = lin(ctx, y, y + bh, [[0, '#3a3a3a'], [0.5, '#0a0a0a'], [1, '#1e1e1e']]); ctx.fill();
  ctx.fillStyle = '#c8241c'; ctx.fillRect(x + 4, y + 4, 8, bh - 8); ctx.fillRect(x + bw - 12, y + 4, 8, bh - 8);
  ctx.fillStyle = lin(ctx, y + 10, y + bh - 10, [[0, '#ffffff'], [0.5, '#bdbdbd'], [1, '#7a7a7a']]);
  ctx.font = '900 34px "Arial Black", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('BAR', w / 2, h / 2 + 2);
  ctx.restore();
}
function roundMelon(ctx: Ctx, w: number, h: number) {
  ctx.save(); ctx.translate(w / 2, h / 2);
  ctx.rotate(-0.35);
  // 丸ごとスイカ（右半分カット）
  ctx.beginPath(); ctx.arc(0, 0, 40, 0, Math.PI * 2); ctx.fillStyle = lin(ctx, -40, 40, [[0, '#7be05a'], [0.5, '#1f8a2a'], [1, '#0a4a12']]); ctx.fill();
  ctx.strokeStyle = '#0a3a10'; ctx.lineWidth = 3;
  for (const k of [-24, -10, 4]) { ctx.beginPath(); ctx.moveTo(k, -36); ctx.quadraticCurveTo(k - 10, 0, k, 36); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(8, -39); ctx.lineTo(8, 39); ctx.arc(0, 0, 40, Math.PI * 0.42, -Math.PI * 0.42, true); ctx.closePath();
  ctx.fillStyle = '#f6f4d0'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(13, -35); ctx.lineTo(13, 35); ctx.arc(0, 0, 36, Math.PI * 0.38, -Math.PI * 0.38, true); ctx.closePath();
  ctx.fillStyle = lin(ctx, -30, 30, [[0, '#ff6a5a'], [1, '#c8101e']]); ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  for (const [sx, sy] of [[22, -14], [26, 4], [20, 18], [30, -4]]) { ctx.beginPath(); ctx.ellipse(sx, sy, 2.2, 3.6, 0.2, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 0.35; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(-16, -18, 10, 6, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function bulletBurst(ctx: Ctx, w: number, h: number) {
  ctx.save(); ctx.translate(w / 2, h / 2);
  // 爆発バースト
  ctx.beginPath();
  for (let i = 0; i < 24; i++) { const r = i % 2 ? 26 : 50, a = (i / 24) * Math.PI * 2; ctx.lineTo(Math.cos(a) * r * 1.35, Math.sin(a) * r); }
  ctx.closePath();
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 60); g.addColorStop(0, '#fff6c0'); g.addColorStop(0.4, '#ffb020'); g.addColorStop(1, '#e0306a');
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#7a1030'; ctx.lineWidth = 2; ctx.stroke();
  // 弾丸
  ctx.save(); ctx.rotate(-0.25);
  ctx.fillStyle = lin(ctx, -10, 10, [[0, '#7a5a12'], [0.4, '#ffe08a'], [1, '#6a4a0a']]); roundRect(ctx, -12, -9, 40, 18, 2); ctx.fill();
  ctx.fillStyle = lin(ctx, -9, 9, [[0, '#5a2a10'], [0.4, '#f0a070'], [1, '#4a1a0a']]);
  ctx.beginPath(); ctx.moveTo(-12, -8); ctx.quadraticCurveTo(-40, -6, -44, 0); ctx.quadraticCurveTo(-40, 6, -12, 8); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#5a0a2a'; ctx.lineWidth = 4; ctx.font = 'italic 900 20px "Arial Black", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.strokeText('BULLET', 0, 30); ctx.fillText('BULLET', 0, 30);
  ctx.restore();
}
function reloadBadge(ctx: Ctx, w: number, h: number) {
  ctx.save(); ctx.translate(w / 2, h / 2);
  ctx.beginPath(); ctx.ellipse(0, 0, 50, 40, 0, 0, Math.PI * 2);
  ctx.fillStyle = lin(ctx, -40, 40, [[0, '#d8f0ff'], [0.45, '#2a8ae0'], [1, '#0a2a6a']]); ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = '#e8f4ff'; ctx.stroke();
  ctx.lineWidth = 2; ctx.strokeStyle = '#06204a'; ctx.beginPath(); ctx.ellipse(0, 0, 54, 44, 0, 0, Math.PI * 2); ctx.stroke();
  // 循環矢印
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, -4, 20, Math.PI * 0.15, Math.PI * 1.7); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.moveTo(22, -20); ctx.lineTo(10, -28); ctx.lineTo(24, -6); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'italic 900 17px "Arial Black", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#06204a'; ctx.lineWidth = 3; ctx.strokeText('REPLAY', 0, 24); ctx.fillText('REPLAY', 0, 24);
  ctx.restore();
}

export type Skin = 'astral' | 'iron';
const DRAW: Record<Sym, (c: Ctx, w: number, h: number) => void> = {
  R7: seven, BA: bar, BL: bell, RP: replay, CH: cherry, CR: crystal, BK: emblem,
  W7: whiteSeven, G7: greenSeven, P7: purpleSeven, SU: roundMelon, BT: bulletBurst,
};
const DRAW_IRON: Record<Sym, (c: Ctx, w: number, h: number) => void> = {
  R7: ironSeven, BA: metalBar, BL: bell, RP: reloadBadge, CH: cherry, CR: melon, BK: bullet,
  W7: whiteSeven, G7: greenSeven, P7: purpleSeven, SU: roundMelon, BT: bulletBurst,
};
export const SKIN_NAMES: Record<Skin, Record<Sym, string>> = {
  astral: { R7: '赤7', BA: 'BAR', BL: 'ベル', RP: 'リプレイ', CH: 'チェリー', CR: 'クリスタル', BK: 'エンブレム', W7: '白7', G7: '緑7', P7: '紫7', SU: 'スイカ', BT: 'バレット' },
  iron: { R7: '7', BA: '黒BAR', BL: 'ベル', RP: 'リプレイ', CH: 'チェリー', CR: 'スイカ', BK: 'バレット', W7: '白7', G7: '緑7', P7: '紫7', SU: 'スイカ', BT: 'バレット' },
};

export interface Sprite { sharp: HTMLCanvasElement; blur: HTMLCanvasElement }

/** scale: 実ピクセル倍率 */
export function buildSprites(scale: number, skin: Skin = 'astral'): Record<Sym, Sprite> {
  const out = {} as Record<Sym, Sprite>;
  const D = skin === 'iron' ? DRAW_IRON : DRAW;
  for (const k of Object.keys(D) as Sym[]) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(CELL_W * scale); c.height = Math.ceil(CELL_H * scale);
    const ctx = c.getContext('2d')!;
    ctx.scale(scale, scale);
    D[k](ctx, CELL_W, CELL_H);
    // 縦方向モーションブラー版（ずらし合成）
    const b = document.createElement('canvas');
    b.width = c.width; b.height = c.height;
    const bc = b.getContext('2d')!;
    const n = 7;
    for (let i = 0; i < n; i++) {
      bc.globalAlpha = 1 / (i * 0.6 + 1.6);
      bc.drawImage(c, 0, (i - n / 2) * 6 * scale);
    }
    out[k] = { sharp: c, blur: b };
  }
  return out;
}

/** 図柄単体のプレビュー描画（管理画面などで使用） */
export function drawSymbol(ctx: Ctx, s: Sym) { DRAW[s](ctx, CELL_W, CELL_H); }
