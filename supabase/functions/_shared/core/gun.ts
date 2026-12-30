// IRON SIGHT -アイアンサイト-（オリジナル機種・差枚数管理型AT／ボーナスなし）
// 通常(液晶ゲーム数モード A〜D・天国／弾丸カウンター／ガンチャージ) → CZ スクワッドバトル(14G 約55%) or 荒野の一騎討ち(40G)
// → AT IRON RUSH(純増約3.6枚, 150枚+α) → ターゲットチャンス(5G 約50%, 3勝で上位CZ権利) / 特化ゾーン
// → 上位CZ ファントムバトル(約50%) → ハイパーナイトレイド or ブレイドエンド → 上位AT IRON RUSH ∞(純増約7.2枚) → 差枚消化でファントムバトルへ
// ターゲットサークル（リール上・中段6マス）の出現位置と「止めてよいマス」はレバーオン時に抽選し、実際に止まるかは目押し（許容2コマ）で決まる。
import { drawRole, isBell, TABLES, fill, RARES, type Role } from './roles.ts';

// 本機の通常時テーブル（押し順ベルをやや抑えたベース: 約31G/50枚）
const NORMAL_TABLE = fill([['RP', 8978], ['BELL_1', 5450], ['BELL_2', 5450], ['BELL_3', 5450], ['BELL_CMN', 1638], ...RARES]);
import { PUSH_BELL, resolveStops, circleResult, type Flag, type Press } from './control.ts';
export const AIM_TOL = 3;        // サークルへの引き込みは押し位置から3コマ以内（目押しが必要・ビタ押し不要）
export const CNAVI_TOL = 4;      // 色目押しナビは通常の目押し範囲（4コマ）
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
/**
 * 特殊モード（通常モードとは別軸。滞在中は機械割100%超）。名称・キャラはオリジナル。
 * BLADE: 液晶G数天井を最大500Gに短縮 / CHARM: CZ当選の一部をAT直撃に変換
 * SNIPE: AT中は常にターゲットチャンス高確 / REAPER: AT中1戦目が強敵（勝てば上位CZ権利）
 */
export type Special = 'BLADE' | 'CHARM' | 'SNIPE' | 'REAPER';
export const SPECIAL_NAMES: Record<Special, string> = { BLADE: 'ブレードモード', CHARM: 'チャームモード', SNIPE: 'スナイプモード', REAPER: 'リーパーモード' };
/** 示唆アイテム（リール左に表示・メニューに残る）。ALL=いずれかのモード */
export type ItemKind = Special | 'ALL';
export const ITEM_NAMES: Record<ItemKind, string> = { BLADE: 'ビームブレード', CHARM: 'VRゴーグル', SNIPE: 'ロングライフル', REAPER: '黒いハンドガン', ALL: 'バギー' };
export type ItemColor = 'blue' | 'green' | 'red';
export const LCD_MODE_NAMES: Record<LcdMode, string> = { A: '通常A', B: '通常B', C: '通常C', D: '通常D', H: '天国' };
export const CHAIN_MODES: Mode[] = ['AT', 'SC', 'LAC', 'SP', 'PB', 'UAT'];
const CONSUME: Mode[] = ['AT', 'UAT'];                // 差枚を消化するモード（ターゲットチャンス・特化・上位CZ・ラストチャンス中は停止）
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
/** ターゲットチャンス（目押しのみで決まる）: ジャッジGのサークル上限、命中1発あたりの上乗せ、全弾命中（上限数）で特化ゾーン */
export const SC_MAX_CIRCLES = 4;
export const SC_COIN_PER = 10;
/** ターゲットチャンス勝利時の上乗せは最低この枚数（1発目で100枚、2発目以降は1発ごとに SC_COIN_PER 枚追加） */
export const SC_MIN_COIN = 100;
/** 上乗せ最低100枚に合わせたターゲットチャンス突入頻度の調整（レア役当選率の倍率・規定ゲーム数の倍率） */
export const SC_FREQ = 0.4, SC_CEIL_MUL = 2.4;
/** 赤サークルに7を止めたときの上乗せ */
export const SC_SEVEN_COIN = 60;
/** ターゲットチャンスの目押し許容（押し位置の図柄のまま＝ビタ押し） */
export const SC_TOL = 0;
/** サークル4個のときの赤サークル（右リール上段）: 7を止めれば大量上乗せ */
export const SC_SEVEN_CELL = 4;
/** ファントムバトルのジャッジで勝利に必要な命中数（覚醒中は1発少なくてよい） */
export const PB_NEED = 3;
export const LAC_GAMES = 5;
export const PB_GAMES = 5;
export const PULLBACK_GAMES = 50;
export const AT_BASE = 150;
export const UAT_BASE = 200;
export const UAT_BELL_BONUS = 6;  // 上位AT中のベルは15枚
export const BULLET_MAX = 7;
export const SP_GAMES: Record<SpKind, number> = { NB: 10, UNB: 10, WP: 5, SA: 1, BE: 1 };

export const LCD_ZONES: Record<LcdMode, number[]> = { A: [100, 250, 500], B: [100, 350, 650], C: [100, 250, 350, 500], D: [100, 250, 350], H: [100] };
export const LCD_CEILS: Record<LcdMode, number> = { A: 800, B: 800, C: 650, D: 350, H: 100 };

export interface Circles { cells: number[]; hits: number[]; sevens: number[]; red?: boolean; tol?: number; sym?: string; g7?: boolean; pre?: [number, string][] }
/** 色目押しナビの指定図柄 */
export const CNAVI_SYMS: Record<string, string> = { W7: '白7', G7: '緑7', BA: 'BAR' };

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
  czLeft: number; czPts: number; czEnd: boolean; czWin: boolean; czHoles: number; scStock: number;
  epLeft: number;
  remain: number;
  atG: number; scAt: number; scFirst: boolean; atHigh: number;
  wins: number; setWins: number; pbRight: boolean;
  scLeft: number; scPts: number; scFromLac: boolean; scCircles: number;
  lacLeft: number;
  spKind: SpKind; spLeft: number; spAfter: 'AT' | 'UAT' | 'UATNEW'; spGot: number;
  pbLeft: number; pbPts: number; pbCircles: number; ultima: boolean;
  uatCount: number; setStock: number; ura: boolean; sets: number;
  pullback: number; keepWins: number;
  ggo: Special | null; ggoInit: boolean; ggoBoss: boolean; ggoPb: boolean; scBoss: boolean; item: { kind: ItemKind; color: ItemColor } | null;
  chainGot: number; chainNet: number;
  replay: boolean; lastAdd: number;
  /** 差枚計算: 直前のリプレイを3枚の払出として計上済みか（チェーン合計用 / 残り差枚用） */
  rpC?: boolean; rpR?: boolean;
}

export const initialState = (): MState => ({
  mode: 'NORMAL', games: 0, sinceHit: 0, czReal: 0, lcdMode: 'A', lcdG: 0, czGoal: 0, high: 0, bullets: 0,
  shortCeil: true, pbFailed: false, chgLeft: 0, czLeft: 0, czPts: 0, czEnd: false, czWin: false, czHoles: 0, scStock: 0, epLeft: 0,
  remain: 0, atG: 0, scAt: 0, scFirst: true, atHigh: 0, wins: 0, setWins: 0, pbRight: false,
  scLeft: 0, scPts: 0, scFromLac: false, scCircles: 0, lacLeft: 0, spKind: 'NB', spLeft: 0, spAfter: 'AT', spGot: 0,
  pbLeft: 0, pbPts: 0, pbCircles: 0, ultima: false, uatCount: 0, setStock: 0, ura: false, sets: 0,
  pullback: 0, keepWins: 0, ggo: null, ggoInit: false, ggoBoss: false, ggoPb: false, scBoss: false, item: null, chainGot: 0, chainNet: 0, replay: false, lastAdd: 0,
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
  zoneP: [0.27, 0.28, 0.275, 0.285, 0.29, 0.32],         // 各チャンスゾーンでの当選率
  direct: [1 / 18091.8, 1 / 14000, 1 / 12000, 1 / 9000, 1 / 7000, 1 / 5000], // AT直撃（特殊モード相当）
  strongChance: [0.155, 0.165, 0.175, 0.185, 0.195, 0.205], // チャンス目のうち強チャンス目の割合（強B相当の設定差）
  czBase: [0.175, 0.18, 0.195, 0.19, 0.225, 0.22],
  czHit: [0.05, 0.02],                                   // CZ前半: サークルの「止めてよい」抽選（1個目/2個目以降）        // スクワッドバトル基本勝率（+弾痕）
  czRev: [0.016, 0.055, 0.027, 0.10, 0.039, 0.12],   // 逆転抽選
  theEnd: [1 / 20177.5, 1 / 17000, 1 / 15000, 1 / 12000, 1 / 11000, 1 / 9000], // 確定CZ（ラストショット）
  epRate: [0.10, 0.11, 0.11, 0.12, 0.12, 0.14],        // CZ失敗時の一騎討ち突入率
  scBase: [0.15, 0.13, 0.135, 0.14, 0.155, 0.135],        // ターゲットチャンス: サークル着地なしでの勝率
  scHit: [0.05, 0.05, 0.055, 0.06, 0.065, 0.07],         // ターゲットチャンス: サークルあたりの「止めてよい」抽選
  cont: [0.060, 0.065, 0.066, 0.077, 0.100, 0.090],    // AT終了時のセット継続
  ura: [0.02, 0.02, 0.025, 0.03, 0.03, 0.035],           // 裏継続モード移行（AT初当たり時）
  pbBase: [0.12, 0.12, 0.125, 0.13, 0.13, 0.13],        // ファントムバトル基本勝率（+ポイント）
  blade: [0.050, 0.052, 0.054, 0.059, 0.070, 0.085],   // 上位CZ勝利時のブレイドエンド選択率
  blade5: [0.102, 0.105, 0.11, 0.115, 0.125, 0.25],  // ブレードモード移行（設定変更後・AT終了後）
  charm: [0.02, 0.02, 0.025, 0.03, 0.035, 0.04],
  snipe: [0.02, 0.02, 0.025, 0.025, 0.03, 0.035],
  reaper: [0.015, 0.015, 0.02, 0.02, 0.025, 0.03],    // 設定変更後は3倍
  czItem: [0.203, 0.22, 0.24, 0.26, 0.28, 0.301],     // CZ失敗時のアイテム出現率
  pullback: [1 / 2500, 1 / 2400, 1 / 2300, 1 / 2200, 1 / 2100, 1 / 2000], // 引き戻し（毎ゲーム全役）
};

const PTS: Record<Role, number> = { NONE: 0, RP: 4, BELL_1: 8, BELL_2: 8, BELL_3: 8, BELL_CMN: 14, CH_W: 25, CR: 25, CHANCE: 35, CH_S: 100 };
const CHARGE_N: Record<Role, number> = { NONE: 2, RP: 3, BELL_1: 5, BELL_2: 5, BELL_3: 5, BELL_CMN: 10, CH_W: 15, CR: 15, CHANCE: 30, CH_S: 50 };
const CZ_RATE = 0.00185;   // スクワッドバトル: 弾痕ポイント1あたりの勝率上昇（毎G出現のサークル込みで成功率約55%に調整）
const CZ_SEVEN_P = 0.0015;
const CZ_RP_SEVEN = 0.06;   // CZ前半: リプレイ時に中リール上段へサークル（ボーナス図柄停止）
const HOLE_PTS = 30;        // 弾痕1個のポイント（期待度 約+10%）
export const THE_END_HOLES = 10;
const SC_SEVEN_P = 0.012;   // ターゲットチャンスのジャッジ: サークルあたりの7許可   // CZ前半: サークル内ボーナス図柄（勝利確定）   // スクワッドバトル: 弾痕ポイント1あたりの勝率上昇
const BTL_RATE = 0.003;  // ターゲットチャンス／ファントムバトル

export type Tier = 'STRONG' | 'PREMIUM' | null;
export type Act =
  | { t: 'GOAL'; n: number; lcd: LcdMode } | { t: 'CZ'; why: string } | { t: 'CHG' } | { t: 'CHARGE'; n: number; per?: number }
  | { t: 'AT_WIN'; why: string } | { t: 'HIGH' } | { t: 'BULLET'; full: boolean }
  | { t: 'CZ_RESULT'; win: boolean; rev: boolean } | { t: 'THE_END' } | { t: 'EP' }
  | { t: 'SC'; why: string } | { t: 'SC_RESULT'; win: boolean; reward: 'COIN' | SpKind; n: number; u?: number; b?: number; rs?: SpKind; skill?: boolean }
  | { t: 'ADD'; n: number; kind?: 'BREAK' | 'BIG'; per?: number; sv?: number } | { t: 'AT_HIGH' } | { t: 'SP'; kind: SpKind }
  | { t: 'PB_RESULT'; win: boolean; kind: SpKind; u?: number; b?: number; skill?: boolean; need?: number } | { t: 'FREEZE' } | { t: 'PULLBACK' }
  | { t: 'CONT'; why: string } | { t: 'STOCK' } | { t: 'URA' } | { t: 'SC_CIRCLE'; n: number } | { t: 'GGO'; mode: Special | null } | { t: 'RP_FLASH' };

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
  order?: number[] | null;   // 押し順ナビ（変則押し含む）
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
/**
 * AT系でサークルが出るゲームは押し順自由（ナビなし）。押し順ベルはどの押し順でも揃うため停止形の自由度が下がる。
 * 命中マスは「狙えば約7割」の中段左寄り(2)のみ、7は右中段(5)、外せるマスは 0/1/4（tests/gun.test.ts で検証）。
 */
export const AIM_FREE_BELL = { hit: [2], seven: [5], avoid: [0, 1, 4] };
const freeBell = (role: Role, chain: boolean) => chain && PUSH_BELL[role] !== undefined;
const shuffle = (rng: Rng, a: number[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/**
 * サークル n 個を配置する。命中（バレット）・7 は役ごとに確実に止められるマスへ、それ以外のサークルは確実に外せるマスへ置く。
 * 命中は精算時に実際の停止形から数えるので、配置で抽選結果（命中数）を実現する。左上段(0)は6個出現時のみ。
 * must: 必ず含めるマス（CZの中リール中段）。置けるマスが足りなければサークルは減る。
 */
function placeCircles(rng: Rng, role: Role, chain: boolean, n: number, hits: number, sevens: number, red: boolean, _must: number | null = null): Circles {
  void rng; void _must;
  // 出現位置は個数で固定: 1個=中リール中段 → 2個=+右中段 → 3個=+中上段 → 4個=+右上段 → 5個=+左中段 → 6個=+左上段(プレミアム)
  // 役の停止形で外せないマスにもサークルは出る（そこに止まったバレットは命中、計画外の7はバレット扱い: 精算参照）
  const cells = CIRCLE_ORDER.slice(0, Math.max(1, Math.min(6, n)));
  const fb = freeBell(role, chain);
  const canHit = (c: number) => (fb ? AIM_FREE_BELL.hit : AIM_HIT[role]).includes(c), canSeven = (c: number) => (fb ? AIM_FREE_BELL.seven : AIM_SEVEN[role]).includes(c);
  const hitCells: number[] = [], sevCells: number[] = [];
  for (const c of cells) {
    if (sevens > 0 && canSeven(c)) { sevCells.push(c); sevens--; }
    else if (hits > 0 && canHit(c)) { hitCells.push(c); hits--; }
  }
  return { cells, hits: hitCells, sevens: sevCells, red, tol: AIM_TOL, g7: hitCells.length + sevCells.length > 0 };
}
/** サークルの出現順（セル番号 = リール×2 + 段: 0=上段, 1=中段） */
export const CIRCLE_ORDER = [3, 5, 2, 4, 1, 0];
function makeCircles(rng: Rng, role: Role, chain: boolean, n: number, hits: number, sevens = 0, red = false): Circles {
  return placeCircles(rng, role, chain, n, hits, sevens, red);
}
/** CZ前半のサークル: 中段中リール(セル3)を優先して含む（役の停止形で外せない場合を除く）。命中数を抽選（中段中は約25%）、レア役で命中しやすい */
function czCircles(rng: Rng, n: number, role: Role, tier: Tier): Circles {
  const bonus = role === 'CH_S' || tier === 'STRONG' ? 0.5 : weakRare(role, tier) ? 0.25 : 0;
  let hits = 0, sevens = 0;
  // リプレイ成立時は中リール上段にボーナス図柄が止まる配列。そこにサークルが出ればTHE END確定
  if (role === 'RP' && rng() < CZ_RP_SEVEN) sevens++;
  for (let k = 0; k < n; k++) {
    if (rng() < CZ_SEVEN_P + (role === 'CH_S' ? 0.05 : 0)) sevens++;        // ボーナス図柄停止＝勝利確定
    else if (rng() < (k === 0 ? GSET.czHit[0] : GSET.czHit[1]) + bonus) hits++;
  }
  return placeCircles(rng, role, false, n, hits, sevens, n >= 4, 3);
}
/** 色目押しナビ: 中・右リール中段（セル3・5）に指定図柄 */
const colorNavi = (sym: string): Circles => ({ cells: [3, 5], hits: [], sevens: [3, 5], red: true, tol: CNAVI_TOL, sym, pre: [[0, 'BL']] });
const weakRare = (r: Role, tier: Tier) => r === 'CH_W' || r === 'CR' || (r === 'CHANCE' && tier !== 'STRONG');
const strongRare = (r: Role, tier: Tier) => r === 'CH_S' || (r === 'CHANCE' && tier === 'STRONG');

/** 液晶ゲーム数モードと今回のCZ当選ゲーム数を決める */
export function drawGoal(rng: Rng, si: number, blade = false): { lcd: LcdMode; goal: number } {
  const lcd = pick(rng, GSET.lcdW[si]);
  const cap = blade ? BLADE_CEIL : LCD_CEIL_MAX;
  for (const z of LCD_ZONES[lcd]) if (z <= cap && rng() < GSET.zoneP[si]) return { lcd, goal: z };
  return { lcd, goal: Math.min(cap, LCD_CEILS[lcd]) };
}
export const BLADE_CEIL = 500;
/** 特殊モード抽選（設定変更後 reset=true / AT終了後） */
function drawSpecial(rng: Rng, si: number, reset: boolean): Special | null {
  const v = rng();
  let acc = GSET.blade5[si];
  if (v < acc) return 'BLADE';
  acc += GSET.charm[si]; if (v < acc) return 'CHARM';
  acc += GSET.snipe[si]; if (v < acc) return 'SNIPE';
  acc += GSET.reaper[si] * (reset ? 3 : 1); if (v < acc) return 'REAPER';
  return null;
}
/** 示唆アイテム: 赤=表示モード濃厚 / 緑=いずれかのモードに約50% / 青=チャンス */
function drawItem(rng: Rng, ggo: Special | null): { kind: ItemKind; color: ItemColor } {
  if (ggo) return { kind: rng() < 0.2 ? 'ALL' : ggo, color: pick<ItemColor>(rng, [['red', 30], ['green', 35], ['blue', 35]]) };
  const kinds: ItemKind[] = ['BLADE', 'CHARM', 'SNIPE', 'REAPER', 'ALL'];
  return { kind: kinds[Math.floor(rng() * kinds.length)], color: rng() < 0.2 ? 'green' : 'blue' };
}

/** レバーオン: 小役・CZ・AT・サークル・バトル結果・上乗せをすべてここで抽選する */
export function lever(st: MState, setting: number, rng: Rng): Decision {
  const si = Math.min(5, Math.max(0, setting - 1));
  const mode = st.mode;
  const inChain = CHAIN_MODES.includes(mode);
  let role = drawRole(inChain ? TABLES.AT : NORMAL_TABLE, rng());
  // ターゲットチャンス中は AT の効果なし（小役・レア役・上乗せ・払い出しなし）。役はハズレ固定で、結果はすべて目押しで決まる
  if (mode === 'SC' || mode === 'PB') role = 'NONE';
  // 特化ゾーン・上位AT中のレアベル（約1/46）: 色目押しナビ。中・右リール中段に指定図柄を目押しで止めると大量上乗せ
  const cnaviZone = (mode === 'SP' && ['NB', 'UNB', 'WP'].includes(st.spKind)) || mode === 'UAT';
  const cnavi = cnaviZone && rng() < (mode === 'UAT' ? 1 / 160 : 1 / 46) ? pick(rng, [['W7', 50], ['G7', 30], ['BA', 20]]) : null;
  if (cnavi) role = 'BELL_CMN';
  let tier: Tier = null;
  if (role === 'CHANCE' && rng() < GSET.strongChance[si]) tier = 'STRONG';
  const acts: Act[] = [];
  let circles: Circles | null = null;
  const freeze = role === 'CH_S' && !inChain && rng() < 1 / 30;      // プレミアムチェリー＋ロングフリーズ（通常時）
  const atFreeze = inChain && mode !== 'PB' && mode !== 'SC' && rng() < 1 / 8192;      // AT中フリーズ → スナイパーアタック
  if (freeze) { tier = 'PREMIUM'; acts.push({ t: 'FREEZE' }); }

  const weak = weakRare(role, tier), strong = strongRare(role, tier);
  // 設定変更（リセット）後の初回: 特殊モード抽選（リーパー優遇）
  if (!st.ggoInit) acts.push({ t: 'GGO', mode: drawSpecial(rng, si, true) });
  // リーパーモード滞在中の通常時リプレイの一部で強フラッシュ
  if (mode === 'NORMAL' && role === 'RP' && st.ggo === 'REAPER' && rng() < 0.12) acts.push({ t: 'RP_FLASH' });
  if ((mode === 'NORMAL' || mode === 'CHG') && !st.czGoal) {
    const g = drawGoal(rng, si, st.ggo === 'BLADE'); acts.push({ t: 'GOAL', n: g.goal, lcd: g.lcd });
  }
  const goal = st.czGoal || (acts.find(a => a.t === 'GOAL') as { n: number } | undefined)?.n || LCD_CEIL_MAX;

  if (freeze) { /* ロングフリーズはAT＋スナイパーアタック確定 */ }
  else if (mode === 'NORMAL') {
    let r: Act | null = null;
    if (st.pullback > 0) {
      const p = st.pullback <= 1 && (weak || strong) ? 1 : role === 'BELL_CMN' ? 1 / 300 : strong ? 0.25 : weak ? 0.01 : GSET.pullback[si];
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
    if ((!r || r.t === 'CHG') && (st.lcdG + 1 >= goal || st.czReal + 1 >= (st.shortCeil ? CZ_CEIL_SHORT : CZ_CEIL) || st.lcdG + 1 >= (st.ggo === 'BLADE' ? BLADE_CEIL : LCD_CEIL_MAX))) {
      r = { t: 'CZ', why: st.lcdG + 1 >= goal ? '規定ゲーム数' : '天井' };
    }
    // チャームモード: CZ当選の一部をAT直撃に変換
    if (r?.t === 'CZ' && st.ggo === 'CHARM' && rng() < 0.5) r = { t: 'AT_WIN', why: 'チャーム直撃' };
    if (r) acts.push(r);
  } else if (mode === 'CHG') {
    if (role === 'CH_S' && rng() < 0.5) acts.push({ t: 'CZ', why: '強チェリー' });
    else {
      const n0 = Math.floor(rng() * 4); // サークル数 0..3（チャージ中はG数加算サークル）
      const hits = n0 ? Math.floor(rng() * (n0 + 1) * 0.6) : 0;
      const seven = n0 && rng() < 0.006 ? 1 : 0;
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
      const pts = st.czPts + PTS[role];
      let win = st.czWin || acts.some(a => a.t === 'THE_END') || rng() < Math.min(0.95, GSET.czBase[si] + pts * CZ_RATE);
      let rev = false;
      if (!win && rng() < GSET.czRev[si]) { win = true; rev = true; }
      acts.push({ t: 'CZ_RESULT', win, rev });
      if (!win && rng() < GSET.epRate[si]) acts.push({ t: 'EP' });
    }
  } else if (mode === 'AT') {
    const hi = st.atHigh > 0 || st.ggo === 'SNIPE';   // スナイプモードはAT中ずっと高確
    const scP = (strong ? (hi ? 1 : 0.66) : weak ? (hi ? 0.5 : 0.102) : 0) * SC_FREQ;
    if (atFreeze) acts.push({ t: 'SP', kind: 'SA' });
    else if (rng() < scP) acts.push({ t: 'SC', why: 'レア役' });
    else if (st.atG + 1 >= st.scAt) acts.push({ t: 'SC', why: 'ゲーム数' });
    else {
      if (weak && !hi && rng() < 0.402) acts.push({ t: 'AT_HIGH' });
      if (strong && rng() < 0.5) acts.push({ t: 'ADD', n: pick(rng, [[20, 55], [30, 30], [50, 12], [100, 3]]) });
      else if (rng() < 1 / 2000) acts.push({ t: 'ADD', n: pick(rng, [[200, 70], [300, 25], [500, 5]]), kind: 'BREAK' });
      else if (isBell(role) && rng() < 1 / 400) acts.push({ t: 'ADD', n: 20 });
    }
  } else if (mode === 'SC') {
    if (st.scLeft > 1) {
      // 1〜4G目: 中リール中段にサークル1個。バレットを目押しで止めるとサークル+1（ジャッジGで出る数が増える）
      circles = { ...makeCircles(rng, role, true, 1, 1, 0), tol: SC_TOL };
    } else {
      // ジャッジG: 1＋獲得数のサークル（最大5）。止めたバレットの数で報酬が決まる（抽選なし）
      const n = Math.max(1, Math.min(SC_MAX_CIRCLES, 1 + st.scCircles));
      const c0 = makeCircles(rng, role, true, n, n, 0, n >= 4);
      const sev = n >= SC_MAX_CIRCLES ? [SC_SEVEN_CELL] : [];
      circles = { ...c0, hits: c0.cells.filter(c => !sev.includes(c)), sevens: sev, tol: SC_TOL, g7: true };
      acts.push({ t: 'SC_RESULT', win: false, reward: 'COIN', n: 0, skill: true });
    }
  } else if (mode === 'PB') {
    // ファントムバトルもターゲットチャンスと同じく目押しのみで決着（ATの効果なし）
    if (st.pbLeft > 1) {
      circles = { ...makeCircles(rng, role, true, 1, 1, 0), tol: SC_TOL };
    } else {
      const n = Math.max(2, Math.min(SC_MAX_CIRCLES, 2 + st.pbCircles));   // ファントムバトルは最初から2個
      const c0 = makeCircles(rng, role, true, n, n, 0, n >= 4);
      const sev = n >= SC_MAX_CIRCLES ? [SC_SEVEN_CELL] : [];
      circles = { ...c0, hits: c0.cells.filter(c => !sev.includes(c)), sevens: sev, tol: SC_TOL, g7: true };
      const kind: SpKind = (st.ultima && rng() < 0.08) || rng() < GSET.blade[si] ? 'BE' : 'UNB';
      acts.push({ t: 'PB_RESULT', win: false, kind, skill: true, need: st.ultima ? PB_NEED - 1 : PB_NEED });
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
    } else if (cnavi) {
      circles = colorNavi(cnavi);
      const base = k === 'NB' ? 20 : k === 'UNB' ? 50 : 30, sv = k === 'NB' ? 50 : k === 'UNB' ? 150 : 100;
      acts.push({ t: 'ADD', n: base, sv });
    } else {
      const red = k === 'WP';
      const n = red ? 4 : 2 + Math.floor(rng() * 3);
      const hits = (rng() < (red ? 0.6 : 0.35) ? 1 : 0) + (strong ? 1 : 0);
      const seven = rng() < (red ? 0.03 : 0.015) ? 1 : 0;
      circles = makeCircles(rng, role, true, n, hits, seven, red);
      const per = k === 'NB' ? 12 : k === 'UNB' ? 20 : 30;
      const sv = k === 'WP' ? 200 : k === 'UNB' ? 300 : 100;
      const base = k === 'NB' ? 2 : k === 'UNB' ? 5 : 20;
      // 命中分（バレット×per、7×sv）は停止形から精算する
      acts.push({ t: 'ADD', n: base + (weak ? per : strong ? per * 3 : 0), per, sv });
    }
  } else if (mode === 'UAT') {
    if (cnavi) { circles = colorNavi(cnavi); acts.push({ t: 'ADD', n: 100, sv: 25 }); }
    else if (atFreeze) acts.push({ t: 'SP', kind: 'SA' });
    else if (strong && rng() < 0.7) acts.push({ t: 'ADD', n: pick(rng, [[100, 40], [200, 35], [300, 17], [500, 8]]) });
    else if (weak && rng() < 0.38) acts.push({ t: 'ADD', n: pick(rng, [[100, 65], [150, 22], [200, 13]]) });
    else if (isBell(role) && rng() < 1 / 250) acts.push({ t: 'ADD', n: 100 });
  }

  // バレットサークルが出るゲームは押し順ナビなし（押し順自由・バレット目押しに集中できる）
  const free = inChain && !!circles && PUSH_BELL[role] !== undefined;
  const navi = !free && inChain && PUSH_BELL[role] !== undefined ? PUSH_BELL[role]! : null;
  // 押し順ナビは変則押しを含む6通り（第1停止は役で決まり、第2・第3停止も指定）
  const rest = [0, 1, 2].filter(x => x !== navi);
  const order = free ? [] : navi === null ? null : [navi, ...(rng() < 0.5 ? rest : rest.reverse())];
  return { role, tier, flag: null, newFlag: false, flagAt: false, freeze: freeze || atFreeze, bet: st.replay ? 0 : BET, mode, navi, order, aim: null, circles, acts };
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
  | { t: 'ITEM'; kind: ItemKind; color: ItemColor } | { t: 'RP_FLASH' } | { t: 'BOSS' } | { t: 'GGO_END' }
  | { t: 'HOLES'; n: number } | { t: 'SC_STOCK'; n: number } | { t: 'SC_CIRCLES'; n: number }
  | { t: 'TROPHY'; color: 'bronze' | 'silver' | 'gold' | 'bolt' | 'rainbow' } | { t: 'END_SCREEN'; kind: string };

export interface SettleResult { stops: number[]; eval: EvalResult; pay: number; state: MState; events: GameEvent[] }

export function settle(st0: MState, d: Decision, presses: Press[], rng: Rng, setting = 1): SettleResult {
  return applyStops(st0, d, resolveStops(d.role, d.flag, presses, IRON_REELS, d.circles, d.order ?? null), rng, setting, presses.length ? presses[0].reel : null);
}

// 設定示唆: AT終了画面とトロフィー（[示唆, 最低設定, 重み]）
const END_SCREENS: [string, number, number][] = [
  ['default', 1, 60], ['odd', 1, 10], ['even', 1, 10], ['high', 1, 6], ['high2', 1, 3],
  ['s2', 2, 4], ['s3', 3, 3], ['s4', 4, 2], ['s6', 6, 1.5],
];
const TROPHIES: ['bronze' | 'silver' | 'gold' | 'bolt' | 'rainbow', number][] = [['bronze', 2], ['silver', 3], ['gold', 4], ['bolt', 5], ['rainbow', 6]];

/** ターゲットチャンスのジャッジ: 実際の着地を含むポイントで勝敗、7着地なら特化ゾーン */
function scJudge(r: Extract<Act, { t: 'SC_RESULT' }>, landed: number, sev: boolean, circles = 0) {
  if (r.skill) {
    // 目押しのみ: 1発でも止めれば勝利。最低 SC_MIN_COIN 枚、2発目以降は1発ごとに SC_COIN_PER 枚、赤サークルの7で SC_SEVEN_COIN 枚追加
    void circles;
    return { ...r, win: landed > 0, reward: 'COIN' as const, n: landed > 0 ? SC_MIN_COIN + (landed - 1) * SC_COIN_PER + (sev ? SC_SEVEN_COIN : 0) : 0, kill: landed >= 2 };
  }
  if (r.u === undefined) return r;
  const win = r.win || landed > 0;
  const reward: 'COIN' | SpKind = !win ? 'COIN' : sev && r.rs ? r.rs : r.reward;
  return { ...r, win, reward, n: win && reward === 'COIN' ? r.n : 0 };
}

export function applyStops(st0: MState, d0: Decision, stops: number[], rng: Rng, setting = 1, first: number | null = null): SettleResult {
  void first;   // 変則押しペナルティは廃止（押し順は自由）
  const d = d0;
  const ev = evaluate(stops, IRON_REELS);
  const s: MState = { ...st0 };
  const events: GameEvent[] = [];
  const has = <T extends Act['t']>(t: T) => d.acts.find(a => a.t === t) as Extract<Act, { t: T }> | undefined;
  const pay = ev.pay + (d.mode === 'UAT' && ev.wins.includes('BL') ? UAT_BELL_BONUS : 0);
  s.games++; s.replay = ev.replay; s.lastAdd = 0;
  // 差枚はホールのデータ機と同じく「リプレイ＝3枚投入・3枚払出」で計上（リプレイ成立Gは±0、再遊技Gは3枚投入）
  const rpVal = ev.replay ? BET : 0;
  const inChain = CHAIN_MODES.includes(d.mode), inConsume = CONSUME.includes(d.mode);
  if (inChain) { s.chainNet += pay + rpVal - (d.bet || (st0.rpC ? BET : 0)); s.chainGot += pay; }
  if (inConsume) s.remain -= pay + rpVal - (d.bet || (st0.rpR ? BET : 0));
  s.rpC = ev.replay && inChain; s.rpR = ev.replay && inConsume;

  const si = Math.min(5, Math.max(0, setting - 1));
  // サークルの命中は実際の停止形で決まる（抽選はサークルの配置と停止制御で命中数を実現する）
  const circ = d.circles ? circleResult(stops, d.circles.cells, IRON_REELS, d.circles.sym) : { hits: [] as number[], sevens: [] as number[] };
  // サークル位置は個数で固定のため、役の停止形で7が止まってしまうマスがある。抽選で許可していない7はバレット1発分の命中として扱う
  if (d.circles && !d.circles.sym) {
    const extra = circ.sevens.filter(c => !d.circles!.sevens.includes(c));
    if (extra.length) { circ.sevens = circ.sevens.filter(c => d.circles!.sevens.includes(c)); circ.hits = [...circ.hits, ...extra]; }
  }
  if (d.circles) events.push({ t: 'CIRCLES', hits: circ.hits, sevens: circ.sevens });
  const addCoins = (n: number, kind?: 'BREAK' | 'BIG') => {
    if (n <= 0) return;
    s.remain += n; s.lastAdd += n; if (s.mode === 'SP') s.spGot += n; events.push({ t: 'ADD', n, kind });
  };
  const newGoal = () => { const g = drawGoal(rng, si, s.ggo === 'BLADE'); s.lcdMode = g.lcd; s.czGoal = g.goal; s.lcdG = 0; };
  const startAT = (why: string, fresh: boolean) => {
    s.mode = 'AT';
    s.remain = Math.max(0, s.remain) + AT_BASE + pick(rng, [[0, 70], [20, 20], [50, 8], [100, 2]]);
    s.atG = 0; s.scFirst = fresh || s.scFirst; s.scAt = s.scStock > 0 ? 3 : SC_CEIL_MUL * pick(rng, s.scFirst ? [[40, 30], [60, 35], [80, 35]] : [[40, 10], [60, 15], [80, 20], [100, 20], [120, 20], [140, 15]]);
    s.atHigh = rng() < 0.25 ? 20 : 0; s.setWins = 0; s.sets++;
    if (fresh) {
      s.sinceHit = 0; s.czReal = 0; s.lcdG = 0; s.czGoal = 0; s.pullback = 0; s.high = 0; s.shortCeil = false;
      s.ura = rng() < GSET.ura[si];
      if (rng() < 0.03) { s.setStock++; events.push({ t: 'STOCK' }); }
    }
    events.push({ t: 'AT_START', remain: s.remain, why });
  };
  const resetChain = (keep = 0) => {
    s.chainGot = 0; s.chainNet = 0; s.wins = keep; s.pbRight = keep >= 3; s.ggoBoss = false; s.ultima = false; s.uatCount = 0; s.setStock = 0; s.sets = 0; s.remain = 0;
  };
  const startSC = (why: string, fromLac = false) => {
    s.mode = 'SC'; s.scLeft = SC_GAMES; s.scPts = 0; s.scCircles = 0; s.scFromLac = fromLac; events.push({ t: 'SC_START', why });
    // リーパーモード: AT中1戦目は強敵（勝利で上位CZ権利）
    s.scBoss = s.ggo === 'REAPER' && !s.ggoBoss;
    if (s.scBoss) { s.ggoBoss = true; events.push({ t: 'BOSS' }); }
  };
  const startSP = (kind: SpKind, after: MState['spAfter']) => { s.mode = 'SP'; s.spKind = kind; s.spLeft = SP_GAMES[kind]; s.spAfter = after; s.spGot = 0; events.push({ t: 'SP_START', kind }); };
  const startPB = () => { s.mode = 'PB'; s.pbLeft = PB_GAMES; s.pbPts = 0; s.pbCircles = 0; s.pbRight = false; events.push({ t: 'PB_START', ultima: s.ultima }); };
  const startUAT = (kind: SpKind) => {
    s.uatCount++;
    if (kind === 'BE') s.ultima = true; else s.ultima = rng() < 0.25;   // 目押しのファントムバトルに合わせて覚醒率を調整
    s.remain = Math.max(0, s.remain) + UAT_BASE + pick(rng, [[0, 50], [100, 30], [200, 15], [500, 5]]);
    events.push({ t: 'UAT_START', remain: s.remain, ultima: s.ultima });
    s.mode = 'UAT';
  };
  const endChain = () => {
    events.push({ t: 'AT_END', got: s.chainGot });
    s.scStock = 0;
    // 設定示唆（AT終了画面・トロフィー）
    const scr = END_SCREENS.filter(([, min]) => setting >= min);
    events.push({ t: 'END_SCREEN', kind: pick(rng, scr.map(([k, , w]) => [k, w] as [string, number])) });
    if (rng() < 0.12) {
      const ok = TROPHIES.filter(([, min]) => setting >= min);
      if (ok.length) events.push({ t: 'TROPHY', color: ok[Math.floor(rng() * ok.length)][0] });
    }
    s.keepWins = s.wins;
    // 特殊モード再抽選。スナイプ・リーパーは引き戻し区間（50G）だけ引き継ぐ
    const prev = s.ggo, next = drawSpecial(rng, si, false);
    s.ggoPb = !next && (prev === 'SNIPE' || prev === 'REAPER');
    s.ggo = next ?? (s.ggoPb ? prev : null);
    if (rng() < 0.3) showItem();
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

  const gg = has('GGO');
  if (gg) { s.ggoInit = true; s.ggo = gg.mode; }
  if (has('RP_FLASH')) events.push({ t: 'RP_FLASH' });
  const showItem = () => { s.item = drawItem(rng, s.ggo); events.push({ t: 'ITEM', kind: s.item.kind, color: s.item.color }); };
  const goal = has('GOAL');
  if (goal) { s.czGoal = goal.n; s.lcdMode = goal.lcd; events.push({ t: 'GOAL', lcd: goal.lcd }); }

  if (has('FREEZE') && !CHAIN_MODES.includes(d.mode)) {
    events.push({ t: 'FREEZE' });
    resetChain(); startAT('ロングフリーズ', true); startSP('SA', 'AT');
  } else switch (d.mode) {
    case 'NORMAL': case 'CHG': {
      s.sinceHit++; s.czReal++; s.lcdG++;
      if (s.high > 0) s.high--;
      if (s.pullback > 0) { s.pullback--; if (s.pullback === 0 && s.ggoPb) { s.ggoPb = false; s.ggo = null; } }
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
        s.mode = 'CZ'; s.czLeft = CZ_GAMES; s.czPts = 0; s.czHoles = 0; s.czEnd = rng() < GSET.theEnd[si]; s.czWin = s.czEnd;
        if (s.czEnd) s.czLeft += 5;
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
      const front = s.czLeft >= CZ_GAMES - CZ_FRONT;   // このゲームが前半パートだったか（減算後）
      s.czHoles += circ.hits.length;
      s.czPts += PTS[d.role] + circ.hits.length * HOLE_PTS;
      if (circ.hits.length) events.push({ t: 'HOLES', n: s.czHoles });
      // THE END: サークル内にボーナス図柄 or 弾痕10個。前半の残りゲーム数 +5G
      if ((has('THE_END') || circ.sevens.length || s.czHoles >= THE_END_HOLES) && !s.czEnd) {
        s.czEnd = true; s.czWin = true; events.push({ t: 'THE_END' });
        if (front) s.czLeft += 5;
      } else if (s.czEnd) {
        // THE END中: ターゲットチャンスのストック抽選（レア役・サークル内バレットで期待大）
        const p = strongRare(d.role, d.tier) ? 1 : weakRare(d.role, d.tier) ? 0.5 : 0.08 + 0.2 * circ.hits.length;
        if (rng() < p) { s.scStock++; events.push({ t: 'SC_STOCK', n: s.scStock }); }
      }
      if (s.czLeft === CZ_GAMES - CZ_FRONT) events.push({ t: 'CZ_JUDGE' });
      const r = has('CZ_RESULT');
      if (s.czLeft <= 0 && r) {
        events.push({ t: 'CZ_END', win: r.win, rev: r.rev });
        if (r.win) { resetChain(); startAT('スクワッドバトル', true); }
        else if (has('EP')) { s.mode = 'EP'; s.epLeft = EP_GAMES; events.push({ t: 'EP_START' }); }
        else { s.mode = 'NORMAL'; if (rng() < GSET.czItem[si]) showItem(); newGoal(); }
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
      else if (sc) { s.scFirst = false; if (s.scStock > 0) s.scStock--; startSC(sc.why); }
      else checkAtEnd();
      break;
    }
    case 'SC': {
      s.atG++; s.scLeft--;
      const landed = circ.hits.length + circ.sevens.length;
      const got = has('SC_CIRCLE');    // 旧仕様（テスト用）
      if (got) { s.scCircles = Math.min(6, s.scCircles + got.n); events.push({ t: 'SC_CIRCLES', n: s.scCircles }); }
      else if (s.scLeft > 0 && landed > 0 && s.scCircles < SC_MAX_CIRCLES - 1) {
        s.scCircles = Math.min(SC_MAX_CIRCLES - 1, s.scCircles + landed); events.push({ t: 'SC_CIRCLES', n: 1 + s.scCircles });
      }
      const r0 = has('SC_RESULT');
      const r = r0 && scJudge(r0, landed, circ.sevens.length > 0, d.circles?.cells.length ?? 0);
      if (s.scLeft <= 0 && r) {
        s.atG = 0; s.scAt = s.scStock > 0 ? 3 : SC_CEIL_MUL * pick(rng, [[40, 10], [60, 15], [80, 20], [100, 20], [120, 20], [140, 15]]);
        s.mode = 'AT';
        if (r.win) {
          // 目押しのジャッジは2発以上の命中で「撃破」（上位CZ権利の勝利数に数える）
          if (!r.skill || (r as { kill?: boolean }).kill) { s.wins = Math.min(3, s.wins + 1); s.setWins++; }
          events.push({ t: 'SC_END', win: true, reward: r.reward, n: r.n, wins: s.wins });
          if ((s.wins >= 3 || s.scBoss) && !s.pbRight) { s.pbRight = true; events.push({ t: 'PB_RIGHT' }); }
          if (r.reward === 'COIN') addCoins(r.n); else startSP(r.reward, r.reward === 'UNB' ? 'UATNEW' : 'AT');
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
      const r0 = has('PB_RESULT');
      const landed = circ.hits.length + circ.sevens.length;
      if (!r0 && s.pbLeft > 0 && landed > 0 && s.pbCircles < SC_MAX_CIRCLES - 1 && d.circles?.tol === SC_TOL) {
        s.pbCircles = Math.min(SC_MAX_CIRCLES - 1, s.pbCircles + landed); events.push({ t: 'SC_CIRCLES', n: 1 + s.pbCircles });
      }
      s.pbPts += PTS[d.role] + circ.hits.length * 12 + circ.sevens.length * 200;
      const r = r0 && (r0.skill
        ? { ...r0, win: landed >= (r0.need ?? PB_NEED) || circ.sevens.length > 0 }
        : { ...r0, win: r0.u === undefined ? r0.win : r0.win || r0.u < Math.min(0.95, (r0.b ?? 0) + s.pbPts * BTL_RATE) });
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
      const a = has('ADD'); if (a) addCoins(a.n + circ.sevens.length * (a.sv ?? 0), a.kind);
      const sp = has('SP');
      if (sp) startSP(sp.kind, 'UAT');
      else if (s.remain <= 0) startPB();
      break;
    }
  }
  return { stops, eval: ev, pay, state: s, events };
}
