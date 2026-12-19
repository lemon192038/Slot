// リール配列・有効ライン・入賞判定（クライアントとサーバーで共有）。機種ごとに ReelSet を持つ。
// ASTRAL系: R7 BA BL RP CH CR BK / IRON SIGHT: W7(白7) G7(緑7) P7(紫7) BA(黒BAR) BL RP CH SU(スイカ) BT(バレット)
export type Sym = 'R7' | 'BA' | 'BL' | 'RP' | 'CH' | 'CR' | 'BK' | 'W7' | 'G7' | 'P7' | 'SU' | 'BT';

export const SYMBOL_NAMES: Record<Sym, string> = {
  R7: '赤7', BA: 'BAR', BL: 'ベル', RP: 'リプレイ', CH: 'チェリー', CR: 'クリスタル', BK: 'エンブレム',
  W7: '白7', G7: '緑7', P7: '紫7', SU: 'スイカ', BT: 'バレット',
};

export const MAX_SLIP = 4; // 最大4コマ滑り

export type WinId = 'RP' | 'BL' | 'CR' | 'CH_CORNER' | 'CH_CENTER' | 'CHANCE' | 'BIG' | 'REG';

export const PAYOUT: Record<WinId, number> = {
  RP: 0, BL: 9, CR: 5, CH_CORNER: 2, CH_CENTER: 2, CHANCE: 1, BIG: 0, REG: 0,
};

// 行: 0=上段 1=中段 2=下段
export const LINES: [number, number, number][] = [
  [1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0],
];

export interface EvalResult {
  wins: WinId[];
  lines: { id: WinId; line: number }[];
  pay: number;
  replay: boolean;
}

type Win3 = [Sym, Sym, Sym];

export interface ReelSet {
  id: string;
  len: number;
  strips: Sym[][];
  combos: { id: WinId; pat: [Sym, Sym, Sym] }[];
  mod: (n: number) => number;
  windows: Win3[][];
}

export function makeReelSet(id: string, strips: Sym[][], combos: ReelSet['combos']): ReelSet {
  const len = strips[0].length;
  if (strips.some(s => s.length !== len)) throw new Error('strip length mismatch');
  const mod = (n: number) => ((n % len) + len) % len;
  const windows = strips.map(s => Array.from({ length: len }, (_, p) => [s[mod(p - 1)], s[mod(p)], s[mod(p + 1)]] as Win3));
  return { id, len, strips, combos, mod, windows };
}

// ---- ASTRAL LINK（初代・PARTY）: 21コマ ----
// 各リールは「RP/BL/X」の3コマ周期で構成し、ベル・リプレイは常に引き込み可能、
// X枠のレア図柄（7・BAR・チェリー・クリスタル）は目押しが必要。
function build(order: ('RP' | 'BL' | 'X')[], xs: Sym[]): Sym[] {
  const out: Sym[] = [];
  for (const x of xs) for (const o of order) out.push(o === 'X' ? x : o);
  return out;
}

export const ASTRAL_REELS = makeReelSet('astral', [
  // 左リールはチェリーを避けつつリプレイ・ベルを必ず引き込めるよう密に配置
  ['RP', 'BL', 'BL', 'R7', 'CR', 'RP', 'BL', 'RP', 'BL', 'CH', 'RP', 'BL', 'RP', 'BL', 'CH', 'RP', 'BL', 'RP', 'BL', 'RP', 'BA'],
  build(['RP', 'X', 'BL'], ['R7', 'CR', 'BA', 'BK', 'R7', 'CR', 'BA']),
  build(['BL', 'X', 'RP'], ['R7', 'CR', 'BK', 'BA', 'CR', 'R7', 'BA']),
], [
  { id: 'RP', pat: ['RP', 'RP', 'RP'] },
  { id: 'BL', pat: ['BL', 'BL', 'BL'] },
  { id: 'CR', pat: ['CR', 'CR', 'CR'] },
  { id: 'CHANCE', pat: ['BA', 'RP', 'RP'] },
  { id: 'BIG', pat: ['R7', 'R7', 'R7'] },
  { id: 'REG', pat: ['R7', 'R7', 'BA'] },
]);

// ---- IRON SIGHT: 20コマ（参考配列のレイアウトに準拠、図柄はオリジナル）----
// ベル・リプレイは5コマ間隔（最大4コマ滑りで必ず引き込める）。左に緑7の2連、中・右は5コマ毎にバレット。
// 役: スイカ揃い=CR扱い（スイカ）、中段など「リプレイ・リプレイ・バレット」=チャンス目。7/BAR揃いは役なし（演出用）。
export const IRON_REELS = makeReelSet('iron', [
  ['BL', 'RP', 'W7', 'CH', 'SU', 'BL', 'RP', 'G7', 'G7', 'SU', 'BL', 'RP', 'P7', 'CH', 'SU', 'BL', 'RP', 'BA', 'CH', 'SU'],
  ['SU', 'BT', 'BL', 'W7', 'RP', 'SU', 'BT', 'BL', 'G7', 'RP', 'CH', 'BT', 'BL', 'P7', 'RP', 'SU', 'BT', 'BL', 'BA', 'RP'],
  ['RP', 'BT', 'BL', 'W7', 'SU', 'RP', 'BT', 'BL', 'G7', 'SU', 'RP', 'BT', 'BL', 'P7', 'SU', 'RP', 'BT', 'BL', 'BA', 'SU'],
], [
  { id: 'RP', pat: ['RP', 'RP', 'RP'] },
  { id: 'BL', pat: ['BL', 'BL', 'BL'] },
  { id: 'CR', pat: ['SU', 'SU', 'SU'] },
  { id: 'CHANCE', pat: ['RP', 'RP', 'BT'] },
]);

// 互換用（ASTRAL 既定）
export const STRIPS = ASTRAL_REELS.strips;
export const REEL_LEN = ASTRAL_REELS.len;
export const LINE_COMBOS = ASTRAL_REELS.combos;
export const mod = ASTRAL_REELS.mod;

/** 停止位置(中段のコマ番号)から上中下の図柄を返す */
export function windowOf(reel: number, stop: number, set: ReelSet = ASTRAL_REELS): Win3 {
  return set.windows[reel][set.mod(stop)];
}

/** 停止位置の組み合わせを判定（同じ役が複数ラインに揃っても払い出しは1回） */
export function evaluate(stops: number[], set: ReelSet = ASTRAL_REELS): EvalResult {
  const w = [set.windows[0][stops[0]], set.windows[1][stops[1]], set.windows[2][stops[2]]];
  return evalWindows(w, set);
}

export function evalWindows(w: Win3[], set: ReelSet = ASTRAL_REELS): EvalResult {
  const wins = new Set<WinId>();
  const lines: { id: WinId; line: number }[] = [];
  LINES.forEach((ln, li) => {
    const a = w[0][ln[0]], b = w[1][ln[1]], c = w[2][ln[2]];
    for (const cb of set.combos) {
      if (cb.pat[0] === a && cb.pat[1] === b && cb.pat[2] === c) { wins.add(cb.id); lines.push({ id: cb.id, line: li }); }
    }
  });
  if (w[0][1] === 'CH') wins.add('CH_CENTER');
  else if (w[0][0] === 'CH' || w[0][2] === 'CH') wins.add('CH_CORNER');
  const arr = [...wins];
  return { wins: arr, lines, pay: arr.reduce((s, id) => s + PAYOUT[id], 0), replay: wins.has('RP') };
}

export const getWindow = (reel: number, stop: number, set: ReelSet = ASTRAL_REELS) => set.windows[reel][stop];
