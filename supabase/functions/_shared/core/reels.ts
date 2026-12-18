// リール配列・有効ライン・入賞判定（クライアントとサーバーで共有）
export type Sym = 'R7' | 'BA' | 'BL' | 'RP' | 'CH' | 'CR' | 'BK';

export const SYMBOL_NAMES: Record<Sym, string> = {
  R7: '赤7', BA: 'BAR', BL: 'ベル', RP: 'リプレイ', CH: 'チェリー', CR: 'クリスタル', BK: 'エンブレム',
};

export const REEL_LEN = 21;
export const MAX_SLIP = 4; // 最大4コマ滑り

// 各リールは「RP/BL/X」の3コマ周期で構成し、ベル・リプレイは常に引き込み可能、
// X枠のレア図柄（7・BAR・チェリー・クリスタル）は目押しが必要。
function build(order: ('RP' | 'BL' | 'X')[], xs: Sym[]): Sym[] {
  const out: Sym[] = [];
  for (const x of xs) for (const o of order) out.push(o === 'X' ? x : o);
  return out;
}

export const STRIPS: Sym[][] = [
  // 左リールはチェリーを避けつつリプレイ・ベルを必ず引き込めるよう密に配置
  ['RP', 'BL', 'BL', 'R7', 'CR', 'RP', 'BL', 'RP', 'BL', 'CH', 'RP', 'BL', 'RP', 'BL', 'CH', 'RP', 'BL', 'RP', 'BL', 'RP', 'BA'],
  build(['RP', 'X', 'BL'], ['R7', 'CR', 'BA', 'BK', 'R7', 'CR', 'BA']),
  build(['BL', 'X', 'RP'], ['R7', 'CR', 'BK', 'BA', 'CR', 'R7', 'BA']),
];

// 行: 0=上段 1=中段 2=下段
export const LINES: [number, number, number][] = [
  [1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0],
];

export const mod = (n: number) => ((n % REEL_LEN) + REEL_LEN) % REEL_LEN;

/** 停止位置(中段のコマ番号)から上中下の図柄を返す */
export function windowOf(reel: number, stop: number): [Sym, Sym, Sym] {
  const s = STRIPS[reel];
  return [s[mod(stop - 1)], s[mod(stop)], s[mod(stop + 1)]];
}

const WINDOWS: [Sym, Sym, Sym][][] = STRIPS.map((_, r) =>
  Array.from({ length: REEL_LEN }, (_, p) => windowOf(r, p)));

export type WinId = 'RP' | 'BL' | 'CR' | 'CH_CORNER' | 'CH_CENTER' | 'CHANCE' | 'BIG' | 'REG';

export const LINE_COMBOS: { id: WinId; pat: [Sym, Sym, Sym] }[] = [
  { id: 'RP', pat: ['RP', 'RP', 'RP'] },
  { id: 'BL', pat: ['BL', 'BL', 'BL'] },
  { id: 'CR', pat: ['CR', 'CR', 'CR'] },
  { id: 'CHANCE', pat: ['BA', 'RP', 'RP'] },
  { id: 'BIG', pat: ['R7', 'R7', 'R7'] },
  { id: 'REG', pat: ['R7', 'R7', 'BA'] },
];

export const PAYOUT: Record<WinId, number> = {
  RP: 0, BL: 9, CR: 5, CH_CORNER: 2, CH_CENTER: 2, CHANCE: 1, BIG: 0, REG: 0,
};

export interface EvalResult {
  wins: WinId[];
  lines: { id: WinId; line: number }[];
  pay: number;
  replay: boolean;
}

/** 停止位置の組み合わせを判定（同じ役が複数ラインに揃っても払い出しは1回） */
export function evaluate(stops: number[]): EvalResult {
  const w = [WINDOWS[0][stops[0]], WINDOWS[1][stops[1]], WINDOWS[2][stops[2]]];
  return evalWindows(w);
}

export function evalWindows(w: [Sym, Sym, Sym][]): EvalResult {
  const wins = new Set<WinId>();
  const lines: { id: WinId; line: number }[] = [];
  LINES.forEach((ln, li) => {
    const a = w[0][ln[0]], b = w[1][ln[1]], c = w[2][ln[2]];
    for (const cb of LINE_COMBOS) {
      if (cb.pat[0] === a && cb.pat[1] === b && cb.pat[2] === c) { wins.add(cb.id); lines.push({ id: cb.id, line: li }); }
    }
  });
  if (w[0][1] === 'CH') wins.add('CH_CENTER');
  else if (w[0][0] === 'CH' || w[0][2] === 'CH') wins.add('CH_CORNER');
  const arr = [...wins];
  return { wins: arr, lines, pay: arr.reduce((s, id) => s + PAYOUT[id], 0), replay: wins.has('RP') };
}

export const getWindow = (reel: number, stop: number) => WINDOWS[reel][stop];
