// IRON SIGHT -アイアンサイト-（オリジナル機種・差枚数管理型AT／ボーナスなし）
// 通常(液晶ゲーム数モード A〜D・天国／弾丸カウンター／ガンチャージ) → CZ スクワッドバトル(14G 約55%) or 荒野の一騎討ち(40G)
// → AT IRON RUSH(純増約3.6枚, 150枚+α) → ターゲットチャンス(5G 約50%, 3勝で上位CZ権利) / 特化ゾーン
// → 上位CZ ファントムバトル(約50%) → ハイパーナイトレイド or ブレイドエンド → 上位AT IRON RUSH ∞(純増約7.2枚) → 差枚消化でファントムバトルへ
// ターゲットサークル（リール上・中段6マス）の出現位置と命中はレバーオン時にサーバーで抽選する。
import { drawRole, isBell, TABLES, fill, RARES, type Role } from './roles.ts';

// 本機の通常時テーブル（押し順ベルをやや抑えたベース: 約31G/50枚）
const NORMAL_TABLE = fill([['RP', 8978], ['BELL_1', 5450], ['BELL_2', 5450], ['BELL_3', 5450], ['BELL_CMN', 1638], ...RARES]);
import { PUSH_BELL, resolveStops, circleResult, type Flag, type Press } from './control.ts';
import { evaluate, IRON_REELS, type EvalResult } from './reels.ts';
export const REELS = IRON_REELS;

export type Mode = 'NORMAL' | 'CHG' | 'CZ' | 'EP' | 'AT' | 'SC' | 'LAC' | 'SP' | 'PB' | 'UAT';
export type SpKind = 'NB' | 'UNB' | 'WP' | 'SA' | 'BE';
export type LcdMode = 'A' | 'B' | 'C' | 'D' | 'H';
export const MODE_NAMES: Record<Mode, string> = {
  NORMAL: '通常', CHG: 'ガンチャージ', CZ: 'スクワッドバトル', EP: '荒野の一騎討ち', AT: 'IRON RUSH',
  SC: 'ターゲットチャンス', LAC: 'ラストチャンス', SP: '上乗せ特化', PB: 'ファントムバトル', UAT: 'IRON RUSH ∞',
};
export const SP_NAMES: Record<SpKind, string> = {
  NB: 'ナイトレイド', UNB: 'ハイパーナイトレイド', WP: 'ウォーターパニック', SA: 'スナイパーアタック', BE: 'ブレイドエンド',
};
export const LCD_MODE_NAMES: Record<LcdMode, string> = { A: '通常A', B: '通常B', C: '通常C', D: '通常D', H: '天国' };
export const CHAIN_MODES: Mode[] = ['AT', 'SC', 'LAC', 'SP', 'PB', 'UAT'];
const CONSUME: Mode[] = ['AT', 'SC', 'UAT'];          // 差枚を消化するモード（特化・上位CZ・ラストチャンス中は停止）
export const BET = 3;
export const AT_CEIL = 1200;     // 天井1: AT間 実ゲーム数
export const CZ_CEIL = 499;      // 天井2: CZ間 実ゲーム数（液晶800Gでも到達）
export const CZ_CEIL_SHORT = 256; // リセット後・初回上位CZ失敗後
export const LCD_CEIL_MAX = 800;
export const CZ_GAMES = 14;      // 前半10G + ジャッジ4G
export const CZ_FRONT = 10;
export const CHG_GAMES = 8;
export const EP_GAMES = 40;
export const SC_GAMES = 5;
export const LAC_GAMES = 5;
export const PB_GAMES = 5;
export const PULLBACK_GAMES = 50;
export const AT_BASE = 150;
export const UAT_BASE = 300;
export const UAT_BELL_BONUS = 6;  // 上位AT中のベルは15枚
export const BULLET_MAX = 7;
export const SP_GAMES: Record<SpKind, number> = { NB: 10, UNB: 10, WP: 5, SA: 1, BE: 1 };

export const LCD_ZONES: Record<LcdMode, number[]> = { A: [100, 250, 500], B: [100, 350, 650], C: [100, 250, 350, 500], D: [100, 250, 350], H: [100] };
export const LCD_CEILS: Record<LcdMode, number> = { A: 800, B: 800, C: 650, D: 350, H: 100 };

export interface Circles { cells: number[]; hits: number[]; sevens: number[]; red?: boolean }

export interface MState {
  mode: Mode;
  games: number;
  sinceHit: number;     // AT間の実ゲーム数（天井1）
  czReal: number;       // CZ間の実ゲーム数（天井2）
  lcdMode: LcdMode;
  lcdG: number;         // 液晶ゲーム数
  czGoal: number;       // 今回のCZ当選液晶ゲーム数（0=未決定）
  high: number;         // 通常時 高確の残りG
  bullets: number;      // 弾丸カウンター（共通ベルで+1, 7でCZ抽選）
  shortCeil: boolean;   // CZ天井短縮（リセット・初回上位CZ失敗後）
  pbFailed: boolean;    // 上位CZ失敗済み（救済は初回のみ）
  chgLeft: number;
  czLeft: number; czPts: number; czEnd: boolean; czWin: boolean;
  epLeft: number;
  remain: number;
  atG: number; scAt: number; scFirst: boolean; atHigh: number;
  wins: number; setWins: number; pbRight: boolean;
  scLeft: number; scPts: number; scFromLac: boolean;
  lacLeft: number;
  spKind: SpKind; spLeft: number; spAfter: 'AT' | 'UAT' | 'UATNEW'; spGot: number;
  pbLeft: number; pbPts: number; ultima: boolean;
  uatCount: number; setStock: number; ura: boolean; sets: number;
  pullback: number; keepWins: number;
  chainGot: number; chainNet: number;
  replay: boolean; lastAdd: number;
}

export const initialState = (): MState => ({
  mode: 'NORMAL', games: 0, sinceHit: 0, czReal: 0, lcdMode: 'A', lcdG: 0, czGoal: 0, high: 0, bullets: 0,
  shortCeil: true, pbFailed: false, chgLeft: 0, czLeft: 0, czPts: 0, czEnd: false, czWin: false, epLeft: 0,
  remain: 0, atG: 0, scAt: 0, scFirst: true, atHigh: 0, wins: 0, setWins: 0, pbRight: false,
  scLeft: 0, scPts: 0, scFromLac: false, lacLeft: 0, spKind: 'NB', spLeft: 0, spAfter: 'AT', spGot: 0,
  pbLeft: 0, pbPts: 0, ultima: false, uatCount: 0, setStock: 0, ura: false, sets: 0,
  pullback: 0, keepWins: 0, chainGot: 0, chainNet: 0, replay: false, lastAdd: 0,
});

// ---- 設定差（index 0..5 = 設定1..6）----
export const GSET = {
  lcdW: [
    [['A', 42], ['B', 33], ['C', 14], ['D', 8], ['H', 3]],
    [['A', 38], ['B', 32], ['C', 16], ['D', 10], ['H', 4]],
    [['A', 40], ['B', 32], ['C', 15], ['D', 9], ['H', 4]],
    [['A', 34], ['B', 30], ['C', 18], ['D', 12], ['H', 6]],
    [['A', 37], ['B', 31], ['C', 16], ['D', 11], ['H', 5]],
    [['A', 34], ['B', 31], ['C', 17], ['D', 13], ['H', 5]],
  ] as [LcdMode, number][][],
  zoneP: [0.21, 0.22, 0.215, 0.23, 0.225, 0.25],         // 各チャンスゾーンでの当選率
  direct: [1 / 18091.8, 1 / 14000, 1 / 12000, 1 / 9000, 1 / 7000, 1 / 5000], // AT直撃（特殊モード相当）
  strongChance: [0.155, 0.165, 0.175, 0.185, 0.195, 0.205], // チャンス目のうち強チャンス目の割合（強B相当の設定差）
  czBase: [0.275, 0.275, 0.275, 0.275, 0.28, 0.28],        // スクワッドバトル基本勝率（+弾痕）
  czRev: [0.016, 0.055, 0.027, 0.10, 0.039, 0.12],   // 逆転抽選
  theEnd: [1 / 20177.5, 1 / 17000, 1 / 15000, 1 / 12000, 1 / 11000, 1 / 9000], // 確定CZ（ラストショット）
  epRate: [0.14, 0.15, 0.15, 0.17, 0.17, 0.20],        // CZ失敗時の一騎討ち突入率
  scBase: [0.295, 0.295, 0.30, 0.305, 0.31, 0.315],        // ターゲットチャンス基本勝率（+ポイント）
  cont: [0.060, 0.065, 0.066, 0.077, 0.085, 0.090],    // AT終了時のセット継続
  ura: [0.02, 0.02, 0.025, 0.03, 0.03, 0.035],           // 裏継続モード移行（AT初当たり時）
  pbBase: [0.27, 0.27, 0.275, 0.28, 0.28, 0.28],        // ファントムバトル基本勝率（+ポイント）
  blade: [0.050, 0.052, 0.054, 0.059, 0.070, 0.085],   // 上位CZ勝利時のブレイドエンド選択率
  pullback: [1 / 1100, 1 / 1050, 1 / 1000, 1 / 950, 1 / 900, 1 / 800], // 引き戻し（毎ゲーム全役）
};

const PTS: Record<Role, number> = { NONE: 0, RP: 4, BELL_1: 8, BELL_2: 8, BELL_3: 8, BELL_CMN: 14, CH_W: 25, CR: 25, CHANCE: 35, CH_S: 100 };
const CHARGE_N: Record<Role, number> = { NONE: 2, RP: 3, BELL_1: 5, BELL_2: 5, BELL_3: 5, BELL_CMN: 10, CH_W: 15, CR: 15, CHANCE: 30, CH_S: 50 };
const CZ_RATE = 0.00185;   // スクワッドバトル: 弾痕ポイント1あたりの勝率上昇（毎G出現のサークル込みで成功率約55%に調整）
const CZ_SEVEN_P = 0.0015;   // CZ前半: サークル内ボーナス図柄（勝利確定）   // スクワッドバトル: 弾痕ポイント1あたりの勝率上昇
const BTL_RATE = 0.003;  // ターゲットチャンス／ファントムバトル

export type Tier = 'STRONG' | 'PREMIUM' | null;
export type Act =
  | { t: 'GOAL'; n: number; lcd: LcdMode } | { t: 'CZ'; why: string } | { t: 'CHG' } | { t: 'CHARGE'; n: number; per?: number }
  | { t: 'AT_WIN'; why: string } | { t: 'HIGH' } | { t: 'BULLET'; full: boolean }
  | { t: 'CZ_RESULT'; win: boolean; rev: boolean } | { t: 'THE_END' } | { t: 'EP' }
  | { t: 'SC'; why: string } | { t: 'SC_RESULT'; win: boolean; reward: 'COIN' | SpKind; n: number; u?: number; b?: number; rs?: SpKind }
  | { t: 'ADD'; n: number; kind?: 'BREAK' | 'BIG'; per?: number; sv?: number } | { t: 'AT_HIGH' } | { t: 'SP'; kind: SpKind }
  | { t: 'PB_RESULT'; win: boolean; kind: SpKind; u?: number; b?: number } | { t: 'FREEZE' } | { t: 'PULLBACK' }
  | { t: 'CONT'; why: string } | { t: 'STOCK' } | { t: 'URA' };

export interface Decision {
  role: Role;
  tier: Tier;
  flag: Flag;          // 本機はボーナスなし（常に null）
  newFlag: boolean;
  flagAt: boolean;
  freeze: boolean;
  bet: number;
  mode: Mode;
  navi: number | null;
  aim: Flag;
  circles: Circles | null;
  acts: Act[];
}

export type Rng = () => number;

const pick = <T>(rng: Rng, items: [T, number][]): T => {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let v = rng() * total;
  for (const [it, w] of items) { if (v < w) return it; v -= w; }
  return items[items.length - 1][0];
};

/** サークル n 個を出現させ、うち hits 個にバレット、sevens 個に7を停止させる（6個時のみ左上段のプレミアムマスが出現） */
/**
 * 役ごとに「押し位置・押し順によらず85%以上の確率で止められる」サークルのマス（cell = リール*2 + 段, 0=上段）。
 * 役の停止形が最優先なので、それと両立しないマスには命中を割り当てない（tests/gun.test.ts で検証）。
 */
export const AIM_HIT: Record<Role, number[]> = {
  RP: [], BELL_1: [2], BELL_2: [2], BELL_3: [4, 5], BELL_CMN: [], CH_W: [2, 3, 4, 5], CH_S: [2, 3, 4, 5], CR: [], CHANCE: [], NONE: [2, 3, 4, 5],
};
export const AIM_SEVEN: Record<Role, number[]> = {
  RP: [2], BELL_1: [5], BELL_2: [3, 5], BELL_3: [5], BELL_CMN: [5], CH_W: [1, 2, 3, 4, 5], CH_S: [0, 2, 3, 4, 5], CR: [], CHANCE: [2], NONE: [2, 3, 4, 5],
};

/** サークルを置いても（狙って外せば）バレット/7 が止まらないマス。AT中のベルはナビ押し順で停止形が決まるため別表 */
export const AIM_AVOID: Record<Role, number[]> = {
  RP: [0, 1, 5], BELL_1: [0, 1, 4], BELL_2: [0, 1, 2, 3, 4], BELL_3: [0, 1, 4, 5], BELL_CMN: [0, 1, 4],
  CH_W: [0, 2, 3, 4, 5], CH_S: [1, 2, 3, 4, 5], CR: [0, 1, 2, 4], CHANCE: [0, 1, 4], NONE: [0, 1, 2, 3, 4, 5],
};
export const AIM_AVOID_NAVI: Partial<Record<Role, number[]>> = { BELL_1: [0, 1], BELL_2: [0, 1, 2, 3, 4], BELL_3: [0, 1, 4, 5] };
const avoidable = (role: Role, chain: boolean) => (chain && AIM_AVOID_NAVI[role]) || AIM_AVOID[role];
const shuffle = (rng: Rng, a: number[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/**
 * サークル n 個を配置する。命中（バレット）・7 は役ごとに確実に止められるマスへ、それ以外のサークルは確実に外せるマスへ置く。
 * 命中は精算時に実際の停止形から数えるので、配置で抽選結果（命中数）を実現する。左上段(0)は6個出現時のみ。
 * must: 必ず含めるマス（CZの中リール中段）。置けるマスが足りなければサークルは減る。
 */
function placeCircles(rng: Rng, role: Role, chain: boolean, n: number, hits: number, sevens: number, red: boolean, must: number | null = null): Circles {
  const pool = shuffle(rng, n >= 6 ? [0, 1, 2, 3, 4, 5] : [1, 2, 3, 4, 5]);
  const cells: number[] = [], hitCells: number[] = [], sevCells: number[] = [];
  const take = (c: number) => { if (!cells.includes(c)) cells.push(c); };
  const canHit = (c: number) => AIM_HIT[role].includes(c), canSeven = (c: number) => AIM_SEVEN[role].includes(c), canAvoid = (c: number) => avoidable(role, chain).includes(c);
  if (must !== null) {
    // 優先マス: 命中予定なら命中に。外せず命中にもできないマス（役の停止形で7が止まりうる）には置かない
    if (sevens > 0 && canSeven(must)) { sevCells.push(must); sevens--; take(must); }
    else if (hits > 0 && canHit(must)) { hitCells.push(must); hits--; take(must); }
    else if (canAvoid(must)) take(must);
  }
  for (const c of pool) { if (cells.length >= n || sevens <= 0) break; if (!cells.includes(c) && canSeven(c)) { take(c); sevCells.push(c); sevens--; } }
  for (const c of pool) { if (cells.length >= n || hits <= 0) break; if (!cells.includes(c) && canHit(c)) { take(c); hitCells.push(c); hits--; } }
  for (const c of pool) { if (cells.length >= n) break; if (!cells.includes(c) && canAvoid(c)) take(c); }
  // 左上段のプレミアムマスは6個そろったときだけ
  if (cells.includes(0) && cells.length < 6) {
    const drop = (a: number[]) => a.filter(c => c !== 0);
    return { cells: drop(cells), hits: drop(hitCells), sevens: drop(sevCells), red };
  }
  return { cells, hits: hitCells, sevens: sevCells, red };
}
function makeCircles(rng: Rng, role: Role, chain: boolean, n: number, hits: number, sevens = 0, red = false): Circles {
  return placeCircles(rng, role, chain, n, hits, sevens, red);
}
/** CZ前半のサークル: 中段中リール(セル3)を優先して含む（役の停止形で外せない場合を除く）。命中数を抽選（中段中は約25%）、レア役で命中しやすい */
function czCircles(rng: Rng, n: number, role: Role, tier: Tier): Circles {
  const bonus = role === 'CH_S' || tier === 'STRONG' ? 0.5 : weakRare(role, tier) ? 0.25 : 0;
  let hits = 0, sevens = 0;
  for (let k = 0; k < n; k++) {
    if (rng() < CZ_SEVEN_P + (role === 'CH_S' ? 0.05 : 0)) sevens++;        // ボーナス図柄停止＝勝利確定
    else if (rng() < (k === 0 ? 0.25 : 0.12) + bonus) hits++;
  }
  return placeCircles(rng, role, false, n, hits, sevens, n >= 4, 3);
}
const weakRare = (r: Role, tier: Tier) => r === 'CH_W' || r === 'CR' || (r === 'CHANCE' && tier !== 'STRONG');
const strongRare = (r: Role, tier: Tier) => r === 'CH_S' || (r === 'CHANCE' && tier === 'STRONG');

/** 液晶ゲーム数モードと今回のCZ当選ゲーム数を決める */
export function drawGoal(rng: Rng, si: number): { lcd: LcdMode; goal: number } {
  const lcd = pick(rng, GSET.lcdW[si]);
  for (const z of LCD_ZONES[lcd]) if (rng() < GSET.zoneP[si]) return { lcd, goal: z };
  return { lcd, goal: LCD_CEILS[lcd] };
}

/** レバーオン: 小役・CZ・AT・サークル・バトル結果・上乗せをすべてここで抽選する */
export function lever(st: MState, setting: number, rng: Rng): Decision {
  const si = Math.min(5, Math.max(0, setting - 1));
  const mode = st.mode;
  const inChain = CHAIN_MODES.includes(mode);
  const role = drawRole(inChain ? TABLES.AT : NORMAL_TABLE, rng());
  let tier: Tier = null;
  if (role === 'CHANCE' && rng() < GSET.strongChance[si]) tier = 'STRONG';
  const acts: Act[] = [];
  let circles: Circles | null = null;
  const freeze = role === 'CH_S' && !inChain && rng() < 1 / 30;      // プレミアムチェリー＋ロングフリーズ（通常時）
  const atFreeze = inChain && mode !== 'PB' && rng() < 1 / 8192;      // AT中フリーズ → スナイパーアタック
  if (freeze) { tier = 'PREMIUM'; acts.push({ t: 'FREEZE' }); }

  const weak = weakRare(role, tier), strong = strongRare(role, tier);
  if ((mode === 'NORMAL' || mode === 'CHG') && !st.czGoal) {
    const g = drawGoal(rng, si); acts.push({ t: 'GOAL', n: g.goal, lcd: g.lcd });
  }
  const goal = st.czGoal || (acts.find(a => a.t === 'GOAL') as { n: number } | undefined)?.n || LCD_CEIL_MAX;

  if (freeze) { /* ロングフリーズはAT＋スナイパーアタック確定 */ }
  else if (mode === 'NORMAL') {
    let r: Act | null = null;
    if (st.pullback > 0) {
      const p = st.pullback <= 1 && (weak || strong) ? 1 : role === 'BELL_CMN' ? 1 / 120 : strong ? 0.25 : weak ? 0.02 : GSET.pullback[si];
      if (rng() < p) r = { t: 'PULLBACK' };
    }
    if (!r && st.sinceHit + 1 >= AT_CEIL) r = { t: 'AT_WIN', why: '天井' };
    if (!r && rng() < GSET.direct[si]) r = { t: 'AT_WIN', why: '直撃' };
    if (!r) {
      const v = rng();
      const hi = st.high > 0;
      if (role === 'CH_S') r = v < 0.04 ? { t: 'AT_WIN', why: '強チェリー' } : v < 0.75 ? { t: 'CZ', why: '強チェリー' } : { t: 'CHG' };
      else if (strong) r = v < 0.05 ? { t: 'AT_WIN', why: '強チャンス目' } : { t: 'CHG' };
      else if (weak) {
        if (v < (hi ? 0.06 : 0.015)) r = { t: 'CZ', why: 'レア役' };
        else if (v < (hi ? 0.36 : 0.08)) r = { t: 'CHG' };
        else if (!hi && rng() < 0.3) acts.push({ t: 'HIGH' });
      } else if (role === 'BELL_CMN') {
        const full = st.bullets + 1 >= BULLET_MAX;
        acts.push({ t: 'BULLET', full });
        if (full && rng() < 0.2) r = { t: 'CZ', why: '弾丸MAX' };
      }
    }
    if ((!r || r.t === 'CHG') && (st.lcdG + 1 >= goal || st.czReal + 1 >= (st.shortCeil ? CZ_CEIL_SHORT : CZ_CEIL) || st.lcdG + 1 >= LCD_CEIL_MAX)) {
      r = { t: 'CZ', why: st.lcdG + 1 >= goal ? '規定ゲーム数' : '天井' };
    }
    if (r) acts.push(r);
  } else if (mode === 'CHG') {
    if (role === 'CH_S' && rng() < 0.5) acts.push({ t: 'CZ', why: '強チェリー' });
    else {
      const n0 = Math.floor(rng() * 4); // サークル数 0..3（チャージ中はG数加算サークル）
      const hits = n0 ? Math.floor(rng() * (n0 + 1) * 0.6) : 0;
      const seven = n0 && rng() < 0.012 ? 1 : 0;
      if (n0) circles = makeCircles(rng, role, false, n0 + 1, hits, seven);
      if (circles?.sevens.length) acts.push({ t: 'AT_WIN', why: 'ガンチャージ7' });
      const n = CHARGE_N[role] + hits * 20;   // CZ判定用の予定値。実加算は停止形の命中数で決まる
      acts.push({ t: 'CHARGE', n: CHARGE_N[role], per: 20 });
      if (st.lcdG + 1 + n >= goal) acts.push({ t: 'CZ', why: '規定ゲーム数' });
    }
  } else if (mode === 'CZ') {
    const front = st.czLeft > CZ_GAMES - CZ_FRONT;
    if (front) {
      // 前半は毎ゲーム出現（2個が中心、最大6個）。中リール中段のサークルは必ず出る。
      const n = pick(rng, [[2, 60], [3, 24], [4, 10], [5, 4], [6, 2]]);
      circles = czCircles(rng, n, role, tier);
      if (circles.sevens.length) acts.push({ t: 'THE_END' });
    }
    if (st.czLeft <= 1) {
      const pts = st.czPts + PTS[role] + (circles ? circles.hits.length * 20 : 0);
      let win = st.czWin || acts.some(a => a.t === 'THE_END') || rng() < Math.min(0.95, GSET.czBase[si] + pts * CZ_RATE);
      let rev = false;
      if (!win && rng() < GSET.czRev[si]) { win = true; rev = true; }
      acts.push({ t: 'CZ_RESULT', win, rev });
      if (!win && rng() < GSET.epRate[si]) acts.push({ t: 'EP' });
    }
  } else if (mode === 'AT') {
    const scP = strong ? (st.atHigh > 0 ? 1 : 0.66) : weak ? (st.atHigh > 0 ? 0.5 : 0.102) : 0;
    if (atFreeze) acts.push({ t: 'SP', kind: 'SA' });
    else if (rng() < scP) acts.push({ t: 'SC', why: 'レア役' });
    else if (st.atG + 1 >= st.scAt) acts.push({ t: 'SC', why: 'ゲーム数' });
    else {
      if (weak && st.atHigh <= 0 && rng() < 0.402) acts.push({ t: 'AT_HIGH' });
      if ((weak && rng() < 0.4) || strong) acts.push({ t: 'ADD', n: pick(rng, [[20, 55], [30, 30], [50, 12], [100, 3]]) });
      else if (rng() < 1 / 2000) acts.push({ t: 'ADD', n: pick(rng, [[200, 70], [300, 25], [500, 5]]), kind: 'BREAK' });
      else if (isBell(role) && rng() < 1 / 400) acts.push({ t: 'ADD', n: 20 });
    }
  } else if (mode === 'SC' || mode === 'PB') {
    const left = mode === 'SC' ? st.scLeft : st.pbLeft;
    if (rng() < 0.45) {
      const n = 1 + Math.floor(rng() * 6);
      circles = makeCircles(rng, role, true, n, Math.floor(rng() * Math.min(3, n + 1)), rng() < 0.03 ? 1 : 0);
    }
    if (left <= 1) {
      // ジャッジG: 勝敗は全停止後に実際のサークル着地で確定する（applyStops）。
      // ここでは乱数 u と基本勝率 b を決めておき、win は「着地なしでも勝ち」の下限（演出用）。
      const pts0 = (mode === 'SC' ? st.scPts : st.pbPts) + PTS[role];
      const u = strong ? 0 : rng();
      if (mode === 'SC') {
        const b = GSET.scBase[si];
        const reward = pick<'COIN' | SpKind>(rng, [['COIN', 88], ['NB', 10], ['WP', 2]]);
        const rs = pick<SpKind>(rng, [['NB', 60], ['WP', 40]]);
        const n = pick(rng, [[20, 45], [30, 30], [50, 17], [100, 8]]);
        acts.push({ t: 'SC_RESULT', win: u < Math.min(0.95, b + pts0 * BTL_RATE), reward, n, u, b, rs });
      } else {
        const b = GSET.pbBase[si] + (st.ultima ? 0.3 : 0);
        const kind: SpKind = (st.ultima && rng() < 0.08) || rng() < GSET.blade[si] ? 'BE' : 'UNB';
        acts.push({ t: 'PB_RESULT', win: u < Math.min(0.95, b + pts0 * BTL_RATE), kind, u, b });
      }
    }
  } else if (mode === 'LAC') {
    if (strong || (weak && rng() < 0.6) || (st.lacLeft <= 1 && rng() < 0.12)) acts.push({ t: 'SC', why: 'ラストチャンス' });
  } else if (mode === 'SP') {
    const k = st.spKind;
    if (k === 'SA') acts.push({ t: 'ADD', n: pick(rng, [[50, 35], [100, 30], [300, 22], [1000, 10], [3000, 3]]), kind: 'BIG' });
    else if (k === 'BE') {
      let n = 2200 + pick(rng, [[0, 50], [100, 30], [300, 20]]);
      while (rng() < 0.5) n += 1100;
      acts.push({ t: 'ADD', n, kind: 'BIG' });
    } else {
      const red = k === 'WP';
      const n = red ? 4 : 2 + Math.floor(rng() * 3);
      const hits = Math.floor(rng() * (red ? 3 : 2) + (strong ? 1 : 0));
      const seven = rng() < (red ? 0.06 : 0.03) ? 1 : 0;
      circles = makeCircles(rng, role, true, n, hits, seven, red);
      const per = k === 'NB' ? 20 : k === 'UNB' ? 35 : 50;
      const sv = k === 'WP' ? 200 : k === 'UNB' ? 300 : 100;
      const base = k === 'NB' ? 3 : k === 'UNB' ? 6 : 25;
      // 命中分（バレット×per、7×sv）は停止形から精算する
      acts.push({ t: 'ADD', n: base + (weak ? per : strong ? per * 3 : 0), per, sv });
    }
  } else if (mode === 'UAT') {
    if (atFreeze) acts.push({ t: 'SP', kind: 'SA' });
    else if (strong && rng() < 0.8) acts.push({ t: 'ADD', n: pick(rng, [[100, 40], [200, 35], [300, 17], [500, 8]]) });
    else if (weak && rng() < 0.5) acts.push({ t: 'ADD', n: pick(rng, [[100, 65], [150, 22], [200, 13]]) });
    else if (isBell(role) && rng() < 1 / 250) acts.push({ t: 'ADD', n: 100 });
  }

  const navi = inChain && PUSH_BELL[role] !== undefined ? PUSH_BELL[role]! : null;
  return { role, tier, flag: null, newFlag: false, flagAt: false, freeze: freeze || atFreeze, bet: st.replay ? 0 : BET, mode, navi, aim: null, circles, acts };
}

export type GameEvent =
  | { t: 'CHG_START' } | { t: 'CHG_END' } | { t: 'CHARGE'; n: number } | { t: 'HIGH' } | { t: 'CIRCLES'; hits: number[]; sevens: number[] } | { t: 'BULLET'; n: number }
  | { t: 'CZ_START'; why: string } | { t: 'CZ_JUDGE' } | { t: 'CZ_END'; win: boolean; rev: boolean } | { t: 'THE_END' } | { t: 'EP_START' }
  | { t: 'AT_START'; remain: number; why?: string } | { t: 'ADD'; n: number; kind?: 'BREAK' | 'BIG' } | { t: 'AT_HIGH' }
  | { t: 'SC_START'; why: string } | { t: 'SC_END'; win: boolean; reward: 'COIN' | SpKind; n: number; wins: number } | { t: 'PB_RIGHT' }
  | { t: 'LAC_START' } | { t: 'SP_START'; kind: SpKind } | { t: 'SP_END'; kind: SpKind; got: number }
  | { t: 'PB_START'; ultima: boolean } | { t: 'PB_END'; win: boolean; kind: SpKind }
  | { t: 'UAT_START'; remain: number; ultima: boolean } | { t: 'CONT'; why: string } | { t: 'STOCK' }
  | { t: 'AT_END'; got: number } | { t: 'PULLBACK' } | { t: 'FREEZE' } | { t: 'GOAL'; lcd: LcdMode }
  | { t: 'TROPHY'; color: 'bronze' | 'silver' | 'gold' | 'bolt' | 'rainbow' } | { t: 'END_SCREEN'; kind: string };

export interface SettleResult { stops: number[]; eval: EvalResult; pay: number; state: MState; events: GameEvent[] }

export function settle(st0: MState, d: Decision, presses: Press[], rng: Rng, setting = 1): SettleResult {
  return applyStops(st0, d, resolveStops(d.role, d.flag, presses, IRON_REELS, d.circles), rng, setting);
}

// 設定示唆: AT終了画面とトロフィー（[示唆, 最低設定, 重み]）
const END_SCREENS: [string, number, number][] = [
  ['default', 1, 60], ['odd', 1, 10], ['even', 1, 10], ['high', 1, 6], ['high2', 1, 3],
  ['s2', 2, 4], ['s3', 3, 3], ['s4', 4, 2], ['s6', 6, 1.5],
];
const TROPHIES: ['bronze' | 'silver' | 'gold' | 'bolt' | 'rainbow', number][] = [['bronze', 2], ['silver', 3], ['gold', 4], ['bolt', 5], ['rainbow', 6]];

/** ターゲットチャンスのジャッジ: 実際の着地を含むポイントで勝敗、7着地なら特化ゾーン */
function scJudge(r: Extract<Act, { t: 'SC_RESULT' }>, pts: number, sev: boolean) {
  if (r.u === undefined) return r;
  const win = r.win || r.u < Math.min(0.95, (r.b ?? 0) + pts * BTL_RATE);
  const reward: 'COIN' | SpKind = !win ? 'COIN' : sev && r.rs ? r.rs : r.reward;
  return { ...r, win, reward, n: win && reward === 'COIN' ? r.n : 0 };
}

export function applyStops(st0: MState, d: Decision, stops: number[], rng: Rng, setting = 1): SettleResult {
  const ev = evaluate(stops, IRON_REELS);
  const s: MState = { ...st0 };
  const events: GameEvent[] = [];
  const has = <T extends Act['t']>(t: T) => d.acts.find(a => a.t === t) as Extract<Act, { t: T }> | undefined;
  const pay = ev.pay + (d.mode === 'UAT' && ev.wins.includes('BL') ? UAT_BELL_BONUS : 0);
  s.games++; s.replay = ev.replay; s.lastAdd = 0;
  if (CHAIN_MODES.includes(d.mode)) { s.chainNet += pay - d.bet; s.chainGot += pay; }
  if (CONSUME.includes(d.mode)) s.remain -= pay - d.bet;

  const si = Math.min(5, Math.max(0, setting - 1));
  // サークルの命中は実際の停止形で決まる（抽選はサークルの配置と停止制御で命中数を実現する）
  const circ = d.circles ? circleResult(stops, d.circles.cells, IRON_REELS) : { hits: [] as number[], sevens: [] as number[] };
  if (d.circles) events.push({ t: 'CIRCLES', hits: circ.hits, sevens: circ.sevens });
  const addCoins = (n: number, kind?: 'BREAK' | 'BIG') => {
    if (n <= 0) return;
    s.remain += n; s.lastAdd += n; if (s.mode === 'SP') s.spGot += n; events.push({ t: 'ADD', n, kind });
  };
  const newGoal = () => { const g = drawGoal(rng, si); s.lcdMode = g.lcd; s.czGoal = g.goal; s.lcdG = 0; };
  const startAT = (why: string, fresh: boolean) => {
    s.mode = 'AT';
    s.remain = Math.max(0, s.remain) + AT_BASE + pick(rng, [[0, 60], [20, 25], [50, 12], [100, 3]]);
    s.atG = 0; s.scFirst = fresh || s.scFirst; s.scAt = pick(rng, s.scFirst ? [[40, 30], [60, 35], [80, 35]] : [[40, 10], [60, 15], [80, 20], [100, 20], [120, 20], [140, 15]]);
    s.atHigh = rng() < 0.25 ? 20 : 0; s.setWins = 0; s.sets++;
    if (fresh) {
      s.sinceHit = 0; s.czReal = 0; s.lcdG = 0; s.czGoal = 0; s.pullback = 0; s.high = 0; s.shortCeil = false;
      s.ura = rng() < GSET.ura[si];
      if (rng() < 0.03) { s.setStock++; events.push({ t: 'STOCK' }); }
    }
    events.push({ t: 'AT_START', remain: s.remain, why });
  };
  const resetChain = (keep = 0) => {
    s.chainGot = 0; s.chainNet = 0; s.wins = keep; s.pbRight = keep >= 3; s.ultima = false; s.uatCount = 0; s.setStock = 0; s.sets = 0; s.remain = 0;
  };
  const startSC = (why: string, fromLac = false) => { s.mode = 'SC'; s.scLeft = SC_GAMES; s.scPts = 0; s.scFromLac = fromLac; events.push({ t: 'SC_START', why }); };
  const startSP = (kind: SpKind, after: MState['spAfter']) => { s.mode = 'SP'; s.spKind = kind; s.spLeft = SP_GAMES[kind]; s.spAfter = after; s.spGot = 0; events.push({ t: 'SP_START', kind }); };
  const startPB = () => { s.mode = 'PB'; s.pbLeft = PB_GAMES; s.pbPts = 0; s.pbRight = false; events.push({ t: 'PB_START', ultima: s.ultima }); };
  const startUAT = (kind: SpKind) => {
    s.uatCount++;
    if (kind === 'BE') s.ultima = true; else s.ultima = rng() < 0.5;
    s.remain = Math.max(0, s.remain) + UAT_BASE + pick(rng, [[0, 50], [100, 30], [200, 15], [500, 5]]);
    events.push({ t: 'UAT_START', remain: s.remain, ultima: s.ultima });
    s.mode = 'UAT';
  };
  const endChain = () => {
    events.push({ t: 'AT_END', got: s.chainGot });
    // 設定示唆（AT終了画面・トロフィー）
    const scr = END_SCREENS.filter(([, min]) => setting >= min);
    events.push({ t: 'END_SCREEN', kind: pick(rng, scr.map(([k, , w]) => [k, w] as [string, number])) });
    if (rng() < 0.12) {
      const ok = TROPHIES.filter(([, min]) => setting >= min);
      if (ok.length) events.push({ t: 'TROPHY', color: ok[Math.floor(rng() * ok.length)][0] });
    }
    s.keepWins = s.wins;
    resetChain();
    s.mode = 'NORMAL'; s.atG = 0; s.scLeft = 0; s.spLeft = 0; s.pbLeft = 0; s.lacLeft = 0;
    s.sinceHit = 0; s.czReal = 0; s.pullback = PULLBACK_GAMES; s.high = 0; s.bullets = 0;
    newGoal();
  };
  /** セット終了: ストック → セット継続 → 裏継続 → 終了 */
  const endSet = () => {
    let why = '';
    if (s.setStock > 0) { s.setStock--; why = 'ストック'; }
    else if (rng() < GSET.cont[si]) why = 'セット継続';
    else if (s.ura && rng() < (s.setWins === 0 ? 0.9 : 0.15)) why = '裏継続';
    if (why) { events.push({ t: 'CONT', why }); s.remain = 0; startAT(why, false); } else endChain();
  };
  const checkAtEnd = () => {
    if (s.mode !== 'AT' || s.remain > 0) return;
    if (s.pbRight) startPB();
    else { s.mode = 'LAC'; s.lacLeft = LAC_GAMES; s.remain = 0; events.push({ t: 'LAC_START' }); }
  };

  const goal = has('GOAL');
  if (goal) { s.czGoal = goal.n; s.lcdMode = goal.lcd; events.push({ t: 'GOAL', lcd: goal.lcd }); }

  if (has('FREEZE') && !CHAIN_MODES.includes(d.mode)) {
    events.push({ t: 'FREEZE' });
    resetChain(); startAT('ロングフリーズ', true); startSP('SA', 'AT');
  } else switch (d.mode) {
    case 'NORMAL': case 'CHG': {
      s.sinceHit++; s.czReal++; s.lcdG++;
      if (s.high > 0) s.high--;
      if (s.pullback > 0) s.pullback--;
      if (has('HIGH')) { s.high = 32; events.push({ t: 'HIGH' }); }
      const b = has('BULLET');
      if (b) { s.bullets = b.full ? 0 : s.bullets + 1; events.push({ t: 'BULLET', n: b.full ? BULLET_MAX : s.bullets }); }
      if (d.mode === 'CHG') {
        s.chgLeft--;
        const ch = has('CHARGE');
        if (ch) { const n = ch.n + circ.hits.length * (ch.per ?? 0); s.lcdG += n; events.push({ t: 'CHARGE', n }); }
      }
      // チャージ中にサークル内へ7が停止したらAT直撃（抽選で7を置いた場合は AT_WIN が付いている）
      const at = has('AT_WIN') ?? (d.mode === 'CHG' && circ.sevens.length ? { t: 'AT_WIN' as const, why: 'ガンチャージ7' } : undefined), cz = has('CZ');
      if (has('PULLBACK')) { events.push({ t: 'PULLBACK' }); const k = s.keepWins; resetChain(k); startAT('引き戻し', true); }
      else if (at) { resetChain(); startAT(at.why, true); }
      else if (cz) {
        s.mode = 'CZ'; s.czLeft = CZ_GAMES; s.czPts = 0; s.czEnd = rng() < GSET.theEnd[si]; s.czWin = s.czEnd;
        s.czReal = 0; s.lcdG = 0; s.czGoal = 0; s.pullback = 0; s.shortCeil = false;
        events.push({ t: 'CZ_START', why: cz.why });
        if (s.czEnd) events.push({ t: 'THE_END' });
      }
      else if (has('CHG')) { s.mode = 'CHG'; s.chgLeft = CHG_GAMES; events.push({ t: 'CHG_START' }); }
      else if (d.mode === 'CHG' && s.chgLeft <= 0) { s.mode = 'NORMAL'; events.push({ t: 'CHG_END' }); }
      break;
    }
    case 'CZ': {
      s.sinceHit++; s.czLeft--;
      s.czPts += PTS[d.role] + circ.hits.length * 20;
      if ((has('THE_END') || circ.sevens.length) && !s.czEnd) { s.czEnd = true; s.czWin = true; events.push({ t: 'THE_END' }); }
      if (s.czLeft === CZ_GAMES - CZ_FRONT) events.push({ t: 'CZ_JUDGE' });
      const r = has('CZ_RESULT');
      if (s.czLeft <= 0 && r) {
        events.push({ t: 'CZ_END', win: r.win, rev: r.rev });
        if (r.win) { resetChain(); startAT('スクワッドバトル', true); }
        else if (has('EP')) { s.mode = 'EP'; s.epLeft = EP_GAMES; events.push({ t: 'EP_START' }); }
        else { s.mode = 'NORMAL'; newGoal(); }
      }
      break;
    }
    case 'EP': {
      s.sinceHit++; s.epLeft--;
      if (s.epLeft <= 0) { resetChain(); startAT('荒野の一騎討ち', true); }
      break;
    }
    case 'AT': {
      s.atG++; if (s.atHigh > 0) s.atHigh--;
      if (has('AT_HIGH')) { s.atHigh = 20; events.push({ t: 'AT_HIGH' }); }
      const a = has('ADD'); if (a) addCoins(a.n, a.kind);
      const sp = has('SP'), sc = has('SC');
      if (sp) startSP(sp.kind, 'AT');
      else if (sc) { s.scFirst = false; startSC(sc.why); }
      else checkAtEnd();
      break;
    }
    case 'SC': {
      s.atG++; s.scLeft--;
      s.scPts += PTS[d.role] + circ.hits.length * 25;
      const r0 = has('SC_RESULT');
      const r = r0 && scJudge(r0, s.scPts, circ.sevens.length > 0);
      if (s.scLeft <= 0 && r) {
        s.atG = 0; s.scAt = pick(rng, [[40, 10], [60, 15], [80, 20], [100, 20], [120, 20], [140, 15]]);
        s.mode = 'AT';
        if (r.win) {
          s.wins = Math.min(3, s.wins + 1); s.setWins++;
          events.push({ t: 'SC_END', win: true, reward: r.reward, n: r.n, wins: s.wins });
          if (s.wins >= 3 && !s.pbRight) { s.pbRight = true; events.push({ t: 'PB_RIGHT' }); }
          if (r.reward === 'COIN') addCoins(r.n); else startSP(r.reward, 'AT');
        } else events.push({ t: 'SC_END', win: false, reward: 'COIN', n: 0, wins: s.wins });
        if (s.mode === 'AT' && s.remain <= 0) {
          if (s.pbRight) startPB(); else if (s.scFromLac) endSet(); else checkAtEnd();
        }
      }
      break;
    }
    case 'LAC': {
      s.lacLeft--;
      const sc = has('SC');
      if (sc) startSC(sc.why, true);
      else if (s.lacLeft <= 0) endSet();
      break;
    }
    case 'SP': {
      s.spLeft--;
      const a = has('ADD'); if (a) addCoins(a.n + circ.hits.length * (a.per ?? 0) + circ.sevens.length * (a.sv ?? 0), a.kind);
      if (s.spLeft <= 0) {
        events.push({ t: 'SP_END', kind: s.spKind, got: s.spGot });
        if (s.spAfter === 'UATNEW') startUAT(s.spKind);
        else if (s.spAfter === 'UAT') { s.mode = 'UAT'; if (s.remain <= 0) startPB(); }
        else { s.mode = 'AT'; checkAtEnd(); }
      }
      break;
    }
    case 'PB': {
      s.pbLeft--;
      s.pbPts += PTS[d.role] + circ.hits.length * 25 + circ.sevens.length * 200;
      const r0 = has('PB_RESULT');
      const r = r0 && { ...r0, win: r0.u === undefined ? r0.win : r0.win || r0.u < Math.min(0.95, (r0.b ?? 0) + s.pbPts * BTL_RATE) };
      if (s.pbLeft <= 0 && r) {
        events.push({ t: 'PB_END', win: r.win, kind: r.kind });
        if (r.win) startSP(r.kind, 'UATNEW');
        else {
          const first = !s.pbFailed && s.uatCount === 0;
          s.pbFailed = true;
          s.remain = 0;
          endSet();
          if (s.mode === 'NORMAL' && first) s.shortCeil = true;
        }
      }
      break;
    }
    case 'UAT': {
      const a = has('ADD'); if (a) addCoins(a.n, a.kind);
      const sp = has('SP');
      if (sp) startSP(sp.kind, 'UAT');
      else if (s.remain <= 0) startPB();
      break;
    }
  }
  return { stops, eval: ev, pay, state: s, events };
}
