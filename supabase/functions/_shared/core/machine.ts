// ゲーム性の状態遷移。レバーオン時に抽選し、全停止後に結果を確定する。
// 通常(規定ゲーム数/スターチャージ) → CZ デュオミッション(約55%) or メモリーエピソード → AT LINK RUSH(差枚数管理, 純増約3.6枚)
// AT中: レア役・ゲーム数でシュートチャンス(約50%) → 勝利で差枚上乗せ or スターパレード(特化)。3勝でファイナルジャッジ権利
// AT差枚消化 → (権利あり)ファイナルジャッジ → 勝利で上位AT ASTRAL RUSH(純増約7.2枚) → 差枚消化後はファイナルジャッジへ(勝率アップ)
import { drawRole, isBell, TABLES, type Role } from './roles.ts';
import { PUSH_BELL, resolveStops, type Flag, type Press } from './control.ts';
import { evaluate, ASTRAL_REELS, type EvalResult } from './reels.ts';
export const REELS = ASTRAL_REELS;

export type Mode = 'NORMAL' | 'CHG' | 'CZ' | 'EP' | 'BIG' | 'REG' | 'AT' | 'BTL' | 'OD' | 'LJ' | 'UAT';
export const MODE_NAMES: Record<Mode, string> = {
  NORMAL: '通常', CHG: 'スターチャージ', CZ: 'デュオミッション', EP: 'メモリーエピソード', BIG: 'LINK BIG', REG: 'LINK REG',
  AT: 'LINK RUSH', BTL: 'シュートチャンス', OD: 'スターパレード', LJ: 'ファイナルジャッジ', UAT: 'ASTRAL RUSH',
};
export const CHAIN_MODES: Mode[] = ['AT', 'BTL', 'OD', 'LJ', 'UAT'];
const NORMAL_FAMILY: Mode[] = ['NORMAL', 'CHG', 'CZ'];
const CONSUME: Mode[] = ['AT', 'BTL', 'OD', 'UAT']; // 差枚を消化するモード（ファイナルジャッジ中は消化しない）
export const BET = 3;
export const CEILING = 800;          // 天井（通常時の実ゲーム数）
export const CHAIN_LIMIT = 2400;     // 有利区間差枚上限
export const BONUS_CAP = { BIG: 210, REG: 90 };
export const CZ_GAMES = 10;
export const CHG_GAMES = 8;
export const EP_GAMES = 40;
export const BTL_GAMES = 5;
export const OD_GAMES = 10;
export const LJ_GAMES = 5;
export const AT_BASE = 150;          // AT初期差枚
export const UAT_BASE = 200;         // 上位AT初期差枚
export const MAX_WINS = 3;
export const UAT_BELL_BONUS = 6;     // 上位AT中はベルが15枚役に昇格（9+6）

export interface MState {
  mode: Mode;
  games: number;        // 総ゲーム数
  sinceHit: number;     // 現在ゲーム数（前回当選から）
  ceiling: number;      // 天井カウンタ（通常時の実ゲーム数, AT当選でリセット）
  normG: number;        // CZ規定ゲーム数への進行度（スターチャージで加算）
  czGoal: number;       // CZ規定ゲーム数（0=未決定）
  czLeft: number;
  chgLeft: number;
  epLeft: number;
  flag: Flag;           // 持ち越し中のボーナスフラグ
  flagAt: boolean;      // フラグ成立時に決定済みのボーナス後AT
  bonusPay: number;
  bonusAfter: Mode;     // ボーナス終了後に戻るモード（NORMAL=通常系）
  bonusAt: boolean;     // ボーナス後AT確定
  remain: number;       // AT/上位AT の残り差枚
  atG: number;          // AT中ゲーム数（ゲーム数契機のシュートチャンス用）
  wins: number;         // シュートチャンス勝利数（最大3）
  fbRight: boolean;     // ファイナルジャッジ権利
  btlLeft: number;
  btlPts: number;       // バトル中ポイント（小役を引くほどチャンス）
  odLeft: number;
  odAfter: Mode;
  ljLeft: number;
  ljPts: number;
  ljBoost: boolean;     // 上位AT後のファイナルジャッジ（勝率アップ）
  uatCount: number;
  chainNet: number;     // 有利区間（AT連チャン中）の差枚
  chainGot: number;     // 獲得枚数表示用（払出合計）
  replay: boolean;      // 次ゲームはリプレイ（ベット不要）
  /** 差枚計算: 直前のリプレイを計上済みか（チェーン合計用 / 残り差枚用） */
  rpC?: boolean; rpR?: boolean;
  lastAdd: number;
}

export const initialState = (): MState => ({
  mode: 'NORMAL', games: 0, sinceHit: 0, ceiling: 0, normG: 0, czGoal: 0, czLeft: 0, chgLeft: 0, epLeft: 0,
  flag: null, flagAt: false, bonusPay: 0, bonusAfter: 'NORMAL', bonusAt: false,
  remain: 0, atG: 0, wins: 0, fbRight: false, btlLeft: 0, btlPts: 0, odLeft: 0, odAfter: 'AT',
  ljLeft: 0, ljPts: 0, ljBoost: false, uatCount: 0, chainNet: 0, chainGot: 0, replay: false, lastAdd: 0,
});

// ---- 設定差（index 0..5 = 設定1..6）----
export const SETTING = {
  bigBase: [1 / 1100, 1 / 1090, 1 / 1075, 1 / 1060, 1 / 1040, 1 / 1020],
  regBase: [1 / 1700, 1 / 1680, 1 / 1650, 1 / 1620, 1 / 1590, 1 / 1550],
  // CZ規定ゲーム数の振り分け（[ゲーム数, 重み]）
  goal: [
    [[100, 3], [200, 6], [300, 11], [400, 17], [500, 21], [600, 20], [700, 22]],
    [[100, 3], [200, 7], [300, 12], [400, 18], [500, 21], [600, 19], [700, 20]],
    [[100, 4], [200, 8], [300, 13], [400, 18], [500, 21], [600, 19], [700, 17]],
    [[100, 4], [200, 8], [300, 14], [400, 19], [500, 21], [600, 19], [700, 15]],
    [[100, 5], [200, 9], [300, 15], [400, 19], [500, 21], [600, 18], [700, 13]],
    [[100, 6], [200, 10], [300, 16], [400, 20], [500, 20], [600, 17], [700, 11]],
  ] as [number, number][][],
  czWeak: [0.01, 0.011, 0.012, 0.013, 0.014, 0.016],
  czCrystal: [0.015, 0.016, 0.017, 0.018, 0.02, 0.022],
  czChance: [0.06, 0.062, 0.065, 0.07, 0.075, 0.08],
  chgRare: [0.20, 0.21, 0.22, 0.24, 0.26, 0.30],   // レア役からスターチャージ
  chgBig: [0.10, 0.10, 0.11, 0.12, 0.13, 0.15],    // スターチャージ中の大量加算（3倍）
  czMult: [1.36, 1.38, 1.41, 1.44, 1.48, 1.53],    // CZ成功率（約52〜60%）
  epRate: [0.17, 0.18, 0.20, 0.22, 0.24, 0.26],    // CZ失敗時のエピソード突入率
  postBig: [0.15, 0.16, 0.18, 0.20, 0.22, 0.25],
  postReg: [0.05, 0.055, 0.06, 0.07, 0.08, 0.09],
  btlBase: [0.13, 0.135, 0.14, 0.15, 0.16, 0.17],   // シュートチャンス基本勝率（+ポイント）
  ljBase: [0.06, 0.065, 0.07, 0.08, 0.09, 0.10],    // ファイナルジャッジ基本勝率（+ポイント）
  ljBoost: [0.18, 0.18, 0.19, 0.19, 0.20, 0.21],   // 上位AT後の勝率上乗せ
};

const CHARGE_N: Record<Role, number> = { NONE: 2, RP: 3, BELL_1: 5, BELL_2: 5, BELL_3: 5, BELL_CMN: 10, CH_W: 15, CR: 15, CHANCE: 30, CH_S: 50 };
const BTL_PTS: Record<Role, number> = { NONE: 0, RP: 5, BELL_1: 10, BELL_2: 10, BELL_3: 10, BELL_CMN: 15, CH_W: 25, CR: 25, CHANCE: 40, CH_S: 100 };
const OD_ADD: Record<Role, number> = { NONE: 5, RP: 10, BELL_1: 10, BELL_2: 10, BELL_3: 10, BELL_CMN: 20, CH_W: 30, CR: 30, CHANCE: 50, CH_S: 100 };
const CZ_BASE: Record<Role, number> = { NONE: 0.02, RP: 0.03, BELL_1: 0.04, BELL_2: 0.04, BELL_3: 0.04, BELL_CMN: 0.15, CH_W: 0.4, CR: 0.5, CHANCE: 0.7, CH_S: 1 };
const PTS_RATE = 0.008;
export const BTL_POINTS = BTL_PTS;

export type BtlReward = 'COIN' | 'OD';
export type Act =
  | { t: 'GOAL'; n: number } | { t: 'CZ'; why: string } | { t: 'CHG' } | { t: 'CHARGE'; n: number; big: boolean }
  | { t: 'AT_WIN'; why: string } | { t: 'CZ_WIN' } | { t: 'EP' } | { t: 'BTL'; why: string }
  | { t: 'BTL_RESULT'; win: boolean; reward: BtlReward; n: number } | { t: 'ADD'; n: number } | { t: 'OD' }
  | { t: 'LJ_RESULT'; win: boolean; ultimate: boolean } | { t: 'FREEZE' } | { t: 'BONUS_AT' };

export interface Decision {
  role: Role;
  flag: Flag;          // このゲームで有効なボーナスフラグ（持ち越し含む）
  newFlag: boolean;    // このゲームで新たに成立
  flagAt: boolean;     // ボーナス後AT（通常時成立分）
  freeze: boolean;
  bet: number;
  mode: Mode;          // レバーオン時のモード
  navi: number | null; // 押し順ナビ（正解の第1停止リール）
  aim: Flag;           // 「7を狙え」
  acts: Act[];
}

export type Rng = () => number;

const pick = <T>(rng: Rng, items: [T, number][]): T => {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let v = rng() * total;
  for (const [it, w] of items) { if (v < w) return it; v -= w; }
  return items[items.length - 1][0];
};

const tableFor = (m: Mode) => (m === 'BIG' || m === 'REG') ? TABLES.BONUS : CHAIN_MODES.includes(m) ? TABLES.AT : TABLES.NORMAL;

/** レバーオン: 小役・ボーナス・CZ・AT・バトル結果などをすべてここで抽選する */
export function lever(st: MState, setting: number, rng: Rng): Decision {
  const si = Math.min(5, Math.max(0, setting - 1));
  const mode = st.mode;
  const role = drawRole(tableFor(mode), rng());
  const acts: Act[] = [];
  const inBonus = mode === 'BIG' || mode === 'REG';
  const inChain = CHAIN_MODES.includes(mode);

  // ボーナスフラグ
  let flag: Flag = st.flag, newFlag = false;
  if (!flag && !inBonus) {
    const add: Partial<Record<Role, [number, number]>> = { CH_W: [0.004, 0.004], CH_S: [0.05, 0.02], CR: [0.004, 0.004], CHANCE: [0.02, 0.01] };
    const [ab, ar] = add[role] ?? [0, 0];
    const v = rng();
    const pb = SETTING.bigBase[si] + ab, pr = SETTING.regBase[si] + ar;
    if (v < pb) flag = 'BIG'; else if (v < pb + pr) flag = 'REG';
    newFlag = flag !== null;
  }
  const flagAt = newFlag && !inChain
    ? rng() < (flag === 'BIG' ? SETTING.postBig : SETTING.postReg)[si]
    : st.flagAt;

  const freeze = !inBonus && rng() < 1 / 8192;
  if (freeze) acts.push({ t: 'FREEZE' });

  let goal = st.czGoal;
  if (!goal && (mode === 'NORMAL' || mode === 'CHG')) { goal = pick(rng, SETTING.goal[si]); acts.push({ t: 'GOAL', n: goal }); }
  const tenjo = st.ceiling + 1 >= CEILING;

  if (freeze) { /* フリーズは上位AT直行のため他の抽選なし */ }
  else if (mode === 'NORMAL') {
    if (tenjo) acts.push({ t: 'AT_WIN', why: '天井' });
    else {
      const v = rng();
      let r: Act | null = null;
      if (role === 'CH_S') r = v < 0.08 ? { t: 'AT_WIN', why: '強チェリー' } : v < 0.28 ? { t: 'CZ', why: '強チェリー' } : { t: 'CHG' };
      else if (role === 'CHANCE') r = v < 0.03 ? { t: 'AT_WIN', why: 'チャンス目' } : v < 0.03 + SETTING.czChance[si] ? { t: 'CZ', why: 'チャンス目' } : v < 0.6 ? { t: 'CHG' } : null;
      else if (role === 'CH_W') r = v < SETTING.czWeak[si] ? { t: 'CZ', why: '弱チェリー' } : v < SETTING.czWeak[si] + SETTING.chgRare[si] ? { t: 'CHG' } : null;
      else if (role === 'CR') r = v < SETTING.czCrystal[si] ? { t: 'CZ', why: 'クリスタル' } : v < SETTING.czCrystal[si] + SETTING.chgRare[si] + 0.1 ? { t: 'CHG' } : null;
      if ((!r || r.t === 'CHG') && st.normG + 1 >= goal) r = { t: 'CZ', why: '規定ゲーム数' };
      if (r) acts.push(r);
    }
  } else if (mode === 'CHG') {
    if (tenjo) acts.push({ t: 'AT_WIN', why: '天井' });
    else if (role === 'CH_S' && rng() < 0.5) acts.push({ t: 'CZ', why: '強チェリー' });
    else {
      const big = rng() < SETTING.chgBig[si];
      const n = CHARGE_N[role] * (big ? 3 : 1);
      acts.push({ t: 'CHARGE', n, big });
      if (st.normG + 1 + n >= goal) acts.push({ t: 'CZ', why: '規定ゲーム数' });
    }
  } else if (mode === 'CZ') {
    // CZ 中も天井カウンタは進むため、天井到達時は CZ 成功扱い
    if (newFlag || tenjo || rng() < CZ_BASE[role] * SETTING.czMult[si]) acts.push({ t: 'CZ_WIN' });
    else if (st.czLeft <= 1 && rng() < SETTING.epRate[si]) acts.push({ t: 'EP' });
  } else if (inBonus) {
    const p: Partial<Record<Role, number>> = { CH_W: 0.08, CR: 0.12, CHANCE: 0.4, CH_S: 1 };
    if (rng() < (p[role] ?? 1 / 400)) {
      if (st.bonusAfter === 'NORMAL' && !st.bonusAt) acts.push({ t: 'BONUS_AT' });
      else if (st.bonusAfter !== 'NORMAL' && st.bonusAfter !== 'EP') acts.push({ t: 'ADD', n: pick(rng, [[20, 50], [30, 30], [50, 15], [100, 5]]) });
    }
  } else if (mode === 'AT') {
    const v = rng();
    if (role === 'CH_S') acts.push(v < 0.25 ? { t: 'OD' } : { t: 'BTL', why: '強チェリー' });
    else if (role === 'CHANCE' && v < 0.6) acts.push({ t: 'BTL', why: 'チャンス目' });
    else if (role === 'CR' && v < 0.35) acts.push({ t: 'BTL', why: 'クリスタル' });
    else if (role === 'CH_W' && v < 0.25) acts.push({ t: 'BTL', why: '弱チェリー' });
    else if ((st.atG + 1) % 40 === 0) acts.push({ t: 'BTL', why: 'ゲーム数' });
    else if (role === 'CH_W' || role === 'CR' || role === 'CHANCE') acts.push({ t: 'ADD', n: pick(rng, [[10, 60], [20, 30], [30, 10]]) });
    else if (isBell(role) && rng() < 1 / 200) acts.push({ t: 'ADD', n: 10 });
  } else if (mode === 'BTL') {
    if (st.btlLeft <= 1) {
      const pts = st.btlPts + BTL_PTS[role];
      const win = role === 'CH_S' || newFlag || rng() < Math.min(0.95, SETTING.btlBase[si] + pts * PTS_RATE);
      const od = win && rng() < 0.15;
      const n = win && !od ? pick(rng, [[30, 40], [50, 35], [100, 20], [200, 5]]) : 0;
      acts.push({ t: 'BTL_RESULT', win, reward: od ? 'OD' : 'COIN', n });
    }
  } else if (mode === 'OD') {
    acts.push({ t: 'ADD', n: OD_ADD[role] });
  } else if (mode === 'LJ') {
    if (st.ljLeft <= 1) {
      const pts = st.ljPts + BTL_PTS[role];
      const base = SETTING.ljBase[si] + (st.ljBoost ? SETTING.ljBoost[si] : 0);
      const win = role === 'CH_S' || newFlag || rng() < Math.min(0.95, base + pts * PTS_RATE);
      acts.push({ t: 'LJ_RESULT', win, ultimate: win && rng() < 0.12 });
    }
  } else if (mode === 'UAT') {
    if (role === 'CH_S') { acts.push({ t: 'ADD', n: 100 }); if (rng() < 0.5) acts.push({ t: 'OD' }); }
    else if (role === 'CHANCE') { acts.push({ t: 'ADD', n: 50 }); if (rng() < 0.2) acts.push({ t: 'OD' }); }
    else if (role === 'CR') acts.push({ t: 'ADD', n: 30 });
    else if (role === 'CH_W') acts.push({ t: 'ADD', n: 20 });
    else if (isBell(role) && rng() < 1 / 128) acts.push({ t: 'ADD', n: 20 });
  }

  const navi = inChain && PUSH_BELL[role] !== undefined ? PUSH_BELL[role]! : null;
  return {
    role, flag, newFlag, flagAt, freeze, bet: st.replay ? 0 : BET, mode, navi,
    aim: st.flag ?? (inChain && flag ? flag : null), acts,
  };
}

export type GameEvent =
  | { t: 'CHG_START' } | { t: 'CHG_END' } | { t: 'CHARGE'; n: number; big: boolean }
  | { t: 'CZ_START'; why: string } | { t: 'CZ_END'; win: boolean } | { t: 'EP_START' }
  | { t: 'AT_START'; remain: number; why?: string } | { t: 'ADD'; n: number }
  | { t: 'BTL_START'; why: string } | { t: 'BTL_END'; win: boolean; reward: BtlReward; n: number; wins: number } | { t: 'FB_RIGHT' }
  | { t: 'OD_START' } | { t: 'OD_END' } | { t: 'LJ_START'; boost: boolean } | { t: 'LJ_END'; win: boolean; ultimate: boolean }
  | { t: 'UAT_START'; remain: number } | { t: 'UAT_END' } | { t: 'AT_END'; got: number }
  | { t: 'BONUS_FLAG'; kind: 'BIG' | 'REG' } | { t: 'BONUS_START'; kind: 'BIG' | 'REG' } | { t: 'BONUS_END'; kind: 'BIG' | 'REG'; at: boolean }
  | { t: 'FREEZE' } | { t: 'LIMIT' };

export interface SettleResult {
  stops: number[];
  eval: EvalResult;
  pay: number;
  state: MState;
  events: GameEvent[];
}

/** 全リール停止: 押下位置から停止位置を求め、払い出しと状態遷移を確定する */
export function settle(st0: MState, d: Decision, presses: Press[], rng: Rng): SettleResult {
  return applyStops(st0, d, resolveStops(d.role, d.flag, presses), rng);
}

export function applyStops(st0: MState, d: Decision, stops: number[], rng: Rng): SettleResult {
  const ev = evaluate(stops);
  const s: MState = { ...st0 };
  const events: GameEvent[] = [];
  const pay = ev.pay + (d.mode === 'UAT' && ev.wins.includes('BL') ? UAT_BELL_BONUS : 0);
  s.games++; s.sinceHit++; s.replay = ev.replay; s.lastAdd = 0;
  s.flag = d.flag; s.flagAt = d.flagAt;
  const inBonus0 = s.mode === 'BIG' || s.mode === 'REG';
  // 差枚は「リプレイ＝3枚投入・3枚払出」で計上（連続リプレイは±0）
  const rpVal = ev.replay ? BET : 0;
  const inChain = CHAIN_MODES.includes(s.mode) || (inBonus0 && CHAIN_MODES.includes(s.bonusAfter)), inConsume = CONSUME.includes(d.mode);
  if (inChain) { s.chainNet += pay + rpVal - (d.bet || (st0.rpC ? BET : 0)); s.chainGot += pay; }
  if (inConsume) s.remain -= pay + rpVal - (d.bet || (st0.rpR ? BET : 0));
  s.rpC = ev.replay && inChain; s.rpR = ev.replay && inConsume;
  if (d.newFlag && d.flag) events.push({ t: 'BONUS_FLAG', kind: d.flag });

  const has = <T extends Act['t']>(t: T) => d.acts.find(a => a.t === t) as Extract<Act, { t: T }> | undefined;
  const adds = d.acts.reduce((x, a) => x + (a.t === 'ADD' ? a.n : 0), 0);
  const addCoins = (n: number) => { if (n <= 0) return; s.remain += n; s.lastAdd += n; events.push({ t: 'ADD', n }); };
  const resetChain = () => { s.chainNet = 0; s.chainGot = 0; s.wins = 0; s.fbRight = false; s.ljBoost = false; s.uatCount = 0; };
  const startAT = (why: string) => {
    s.mode = 'AT';
    s.remain = AT_BASE + pick(rng, [[0, 50], [20, 30], [50, 15], [100, 4], [200, 1]]);
    s.atG = 0; s.ceiling = 0; s.sinceHit = 0; s.normG = 0; s.czGoal = 0;
    events.push({ t: 'AT_START', remain: s.remain, why });
  };
  const startUAT = (extra: number) => {
    s.mode = 'UAT';
    s.remain = Math.max(0, s.remain) + UAT_BASE + extra + pick(rng, [[0, 60], [50, 30], [100, 8], [300, 2]]);
    s.uatCount++; s.sinceHit = 0; s.ceiling = 0; s.normG = 0; s.czGoal = 0;
    events.push({ t: 'UAT_START', remain: s.remain });
  };
  const startLJ = () => { s.mode = 'LJ'; s.ljLeft = LJ_GAMES; s.ljPts = 0; s.remain = 0; events.push({ t: 'LJ_START', boost: s.ljBoost }); };
  const startCZ = (why: string) => { s.mode = 'CZ'; s.czLeft = CZ_GAMES; s.normG = 0; s.czGoal = 0; events.push({ t: 'CZ_START', why }); };
  const startOD = (after: Mode) => { s.mode = 'OD'; s.odLeft = OD_GAMES; s.odAfter = after; events.push({ t: 'OD_START' }); };
  const endChain = () => {
    events.push({ t: 'AT_END', got: s.chainGot });
    resetChain();
    s.mode = 'NORMAL'; s.remain = 0; s.atG = 0; s.btlLeft = 0; s.odLeft = 0; s.ljLeft = 0;
    s.ceiling = 0; s.sinceHit = 0; s.normG = 0; s.czGoal = 0;
  };
  /** AT の差枚が尽きたら: 権利があればファイナルジャッジ、なければ終了 */
  const checkAtEnd = () => { if (s.mode === 'AT' && s.remain <= 0) { if (s.fbRight) startLJ(); else endChain(); } };

  const goal = has('GOAL');
  if (goal) s.czGoal = goal.n;

  if (has('FREEZE')) {
    events.push({ t: 'FREEZE' });
    if (!CHAIN_MODES.includes(s.mode)) { resetChain(); s.remain = 0; }
    startUAT(200);
  } else switch (d.mode) {
    case 'NORMAL': case 'CHG': {
      s.ceiling++; s.normG++;
      if (d.mode === 'CHG') {
        s.chgLeft--;
        const ch = has('CHARGE');
        if (ch) { s.normG += ch.n; events.push({ t: 'CHARGE', n: ch.n, big: ch.big }); }
      }
      const at = has('AT_WIN'), cz = has('CZ');
      if (at) { resetChain(); startAT(at.why); }
      else if (cz) startCZ(cz.why);
      else if (has('CHG')) { s.mode = 'CHG'; s.chgLeft = CHG_GAMES; events.push({ t: 'CHG_START' }); }
      else if (d.mode === 'CHG' && s.chgLeft <= 0) { s.mode = 'NORMAL'; events.push({ t: 'CHG_END' }); }
      break;
    }
    case 'CZ': {
      s.ceiling++; s.czLeft--;
      if (has('CZ_WIN')) {
        events.push({ t: 'CZ_END', win: true });
        if (d.flag) { s.mode = 'NORMAL'; s.bonusAt = true; } // ボーナス+AT
        else { resetChain(); startAT('デュオミッション'); }
      } else if (s.czLeft <= 0) {
        events.push({ t: 'CZ_END', win: false });
        if (has('EP')) { s.mode = 'EP'; s.epLeft = EP_GAMES; events.push({ t: 'EP_START' }); }
        else s.mode = 'NORMAL';
      }
      break;
    }
    case 'EP': {
      s.epLeft--;
      if (s.epLeft <= 0) { resetChain(); startAT('メモリーエピソード'); }
      break;
    }
    case 'BIG': case 'REG': {
      s.bonusPay += pay;
      if (has('BONUS_AT')) s.bonusAt = true;
      addCoins(adds);
      if (s.bonusPay >= BONUS_CAP[d.mode]) {
        const back = s.bonusAfter;
        const at = back === 'NORMAL' && s.bonusAt;
        events.push({ t: 'BONUS_END', kind: d.mode, at: back !== 'NORMAL' || at });
        s.bonusPay = 0; s.bonusAt = false;
        if (back === 'NORMAL') { if (at) { resetChain(); startAT('ボーナス'); } else s.mode = 'NORMAL'; }
        else { s.mode = back; checkAtEnd(); if (s.mode === 'UAT' && s.remain <= 0) { s.ljBoost = true; startLJ(); } }
      }
      break;
    }
    case 'AT': {
      s.atG++;
      addCoins(adds);
      const btl = has('BTL');
      if (has('OD')) startOD('AT');
      else if (btl) { s.mode = 'BTL'; s.btlLeft = BTL_GAMES; s.btlPts = 0; events.push({ t: 'BTL_START', why: btl.why }); }
      else checkAtEnd();
      break;
    }
    case 'BTL': {
      s.atG++; s.btlLeft--; s.btlPts += BTL_PTS[d.role];
      const r = has('BTL_RESULT');
      if (s.btlLeft <= 0 && r) {
        s.mode = 'AT';
        if (r.win) {
          s.wins = Math.min(MAX_WINS, s.wins + 1);
          events.push({ t: 'BTL_END', win: true, reward: r.reward, n: r.n, wins: s.wins });
          if (r.reward === 'COIN') addCoins(r.n);
          if (s.wins >= MAX_WINS && !s.fbRight) { s.fbRight = true; events.push({ t: 'FB_RIGHT' }); }
          if (r.reward === 'OD') startOD('AT');
        } else events.push({ t: 'BTL_END', win: false, reward: 'COIN', n: 0, wins: s.wins });
        checkAtEnd();
      }
      break;
    }
    case 'OD': {
      s.odLeft--;
      addCoins(adds);
      if (s.odLeft <= 0) { events.push({ t: 'OD_END' }); s.mode = s.odAfter; checkAtEnd(); }
      break;
    }
    case 'LJ': {
      s.ljLeft--; s.ljPts += BTL_PTS[d.role];
      const r = has('LJ_RESULT');
      if (s.ljLeft <= 0 && r) {
        events.push({ t: 'LJ_END', win: r.win, ultimate: r.ultimate });
        if (r.win) startUAT(r.ultimate ? 300 : 0); else endChain();
      }
      break;
    }
    case 'UAT': {
      addCoins(adds);
      if (has('OD')) startOD('UAT');
      else if (s.remain <= 0) { events.push({ t: 'UAT_END' }); s.ljBoost = true; startLJ(); }
      break;
    }
  }

  // ボーナス図柄の入賞
  const bonusWin = ev.wins.includes('BIG') ? 'BIG' : ev.wins.includes('REG') ? 'REG' : null;
  if (bonusWin && s.flag === bonusWin) {
    const cur = s.mode;
    const flagAt = s.flagAt;
    s.flag = null; s.flagAt = false;
    if (NORMAL_FAMILY.includes(cur)) {
      s.bonusAfter = 'NORMAL';
      s.bonusAt = s.bonusAt || flagAt;
      s.sinceHit = 0;
    } else s.bonusAfter = cur;
    s.mode = bonusWin; s.bonusPay = 0;
    events.push({ t: 'BONUS_START', kind: bonusWin });
  }

  // 有利区間の差枚上限
  if (CHAIN_MODES.includes(s.mode) || ((s.mode === 'BIG' || s.mode === 'REG') && CHAIN_MODES.includes(s.bonusAfter))) {
    if (s.chainNet >= CHAIN_LIMIT) { events.push({ t: 'LIMIT' }); s.flag = null; endChain(); }
  }
  return { stops, eval: ev, pay, state: s, events };
}
