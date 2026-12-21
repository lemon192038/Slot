// ゲーム性（通常→CZ→AT→上位AT／ボーナス）の状態遷移。レバーオン時に抽選し、全停止後に結果を確定する。
import { drawRole, isBell, isRare, TABLES, fill, RARES, type Role } from './roles.ts';

import { PUSH_BELL, resolveStops, type Flag, type Press } from './control.ts';
import { evaluate, ASTRAL_REELS, type EvalResult } from './reels.ts';
export const REELS = ASTRAL_REELS;

// 初代仕様のAT中テーブル: RT(リプレイ高確率)+ベル優遇（純増約2.7枚/G）
const AT_TABLE = fill([['RP', 30000], ['BELL_1', 9500], ['BELL_2', 9500], ['BELL_3', 9500], ['BELL_CMN', 1638], ...RARES]);

export type Mode = 'NORMAL' | 'CZ' | 'BIG' | 'REG' | 'AT' | 'OD' | 'UAT' | 'LJ';
export const MODE_NAMES: Record<Mode, string> = {
  NORMAL: '通常', CZ: 'DIVE ZONE', BIG: 'LINK BIG', REG: 'LINK REG', AT: 'LINK RUSH',
  OD: 'OVERDRIVE', UAT: 'ASTRAL RUSH', LJ: 'LAST JUDGE',
};
export const CHAIN_MODES: Mode[] = ['AT', 'OD', 'UAT', 'LJ'];
export const BET = 3;
export const CEILING = 800;          // 天井ゲーム数
export const CHAIN_LIMIT = 2400;     // 有利区間差枚上限
export const BONUS_CAP = { BIG: 210, REG: 90 };
export const CZ_GAMES = 10;
export const UAT_SET = 20;
export const OD_GAMES = 5;

export interface MState {
  mode: Mode;
  games: number;        // 総ゲーム数
  sinceHit: number;     // 現在ゲーム数（前回当選から）
  ceiling: number;      // 天井カウンタ（AT当選でリセット）
  czLeft: number;
  flag: Flag;           // 持ち越し中のボーナスフラグ
  flagAt: boolean;      // フラグ成立時に決定済みのボーナス後AT
  bonusPay: number;
  bonusAfter: Mode;     // ボーナス終了後に戻るモード
  bonusAt: boolean;     // ボーナス後AT確定
  atGames: number;
  odGames: number;
  odAfter: Mode;
  uatGames: number;
  uatSets: number;
  chainNet: number;     // 有利区間（AT連チャン中）の差枚
  chainGot: number;     // 獲得枚数表示用（払出合計）
  replay: boolean;      // 次ゲームはリプレイ（ベット不要）
  /** 差枚計算: 直前のリプレイを計上済みか */
  rpC?: boolean;
  lastAdd: number;
}

export const initialState = (): MState => ({
  mode: 'NORMAL', games: 0, sinceHit: 0, ceiling: 0, czLeft: 0, flag: null, flagAt: false, bonusPay: 0,
  bonusAfter: 'NORMAL', bonusAt: false, atGames: 0, odGames: 0, odAfter: 'AT', uatGames: 0,
  uatSets: 0, chainNet: 0, chainGot: 0, replay: false, lastAdd: 0,
});

// ---- 設定差（index 0..5 = 設定1..6）----
export const SETTING = {
  bigBase: [1 / 1000, 1 / 990, 1 / 970, 1 / 940, 1 / 910, 1 / 870],
  regBase: [1 / 1600, 1 / 1570, 1 / 1530, 1 / 1480, 1 / 1420, 1 / 1360],
  czWeak: [0.05, 0.052, 0.055, 0.06, 0.065, 0.07],
  czCrystal: [0.07, 0.072, 0.075, 0.08, 0.085, 0.09],
  czChance: [0.18, 0.185, 0.19, 0.20, 0.21, 0.22],
  czAny: [1 / 1600, 1 / 1560, 1 / 1500, 1 / 1420, 1 / 1340, 1 / 1250],
  czMult: [0.58, 0.60, 0.63, 0.67, 0.72, 0.80],
  postBig: [0.22, 0.24, 0.27, 0.31, 0.35, 0.40],
  postReg: [0.07, 0.08, 0.09, 0.11, 0.12, 0.14],
  odChance: [0.15, 0.15, 0.16, 0.17, 0.18, 0.20],
  addWeak: [0.30, 0.30, 0.31, 0.32, 0.33, 0.35],
  ljRate: [0.08, 0.085, 0.09, 0.10, 0.11, 0.12],
  uatRate: [0.10, 0.10, 0.11, 0.11, 0.12, 0.13],
  uatCont: [0.78, 0.785, 0.79, 0.80, 0.82, 0.85],
};

export type Act =
  | { t: 'CZ' } | { t: 'AT_WIN'; why: string } | { t: 'ADD'; n: number } | { t: 'OD' } | { t: 'UAT' }
  | { t: 'FREEZE' } | { t: 'CZ_WIN' } | { t: 'LJ'; ok: boolean } | { t: 'UAT_CONT'; ok: boolean } | { t: 'BONUS_AT' };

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

const tableFor = (m: Mode) => (m === 'BIG' || m === 'REG') ? TABLES.BONUS : CHAIN_MODES.includes(m) ? AT_TABLE : TABLES.NORMAL;

/** レバーオン: 小役・ボーナス・各種上乗せ等をすべてここで抽選する */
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
    const add: Partial<Record<Role, [number, number]>> = { CH_W: [0.01, 0.01], CH_S: [0.10, 0.04], CR: [0.01, 0.01], CHANCE: [0.05, 0.02] };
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

  if (mode === 'NORMAL') {
    if (st.ceiling + 1 >= CEILING) acts.push({ t: 'AT_WIN', why: '天井' });
    else if (role === 'CH_S') { const v = rng(); if (v < 0.15) acts.push({ t: 'AT_WIN', why: '強チェリー' }); else if (v < 0.6) acts.push({ t: 'CZ' }); }
    else if (role === 'CHANCE') { const v = rng(); if (v < 0.03) acts.push({ t: 'AT_WIN', why: 'チャンス目' }); else if (v < 0.03 + SETTING.czChance[si]) acts.push({ t: 'CZ' }); }
    else if (role === 'CH_W') { if (rng() < SETTING.czWeak[si]) acts.push({ t: 'CZ' }); }
    else if (role === 'CR') { if (rng() < SETTING.czCrystal[si]) acts.push({ t: 'CZ' }); }
    else if (rng() < SETTING.czAny[si]) acts.push({ t: 'CZ' });
  } else if (mode === 'CZ') {
    const base: Record<Role, number> = { NONE: 0.02, RP: 0.03, BELL_1: 0.04, BELL_2: 0.04, BELL_3: 0.04, BELL_CMN: 0.15, CH_W: 0.4, CR: 0.5, CHANCE: 0.7, CH_S: 1 };
    // CZ 中も天井カウンタは進むため、天井到達時は CZ 成功扱い
    if (newFlag || st.ceiling + 1 >= CEILING || rng() < base[role] * SETTING.czMult[si]) acts.push({ t: 'CZ_WIN' });
  } else if (inBonus) {
    const p: Partial<Record<Role, number>> = { CH_W: 0.25, CR: 0.33, CHANCE: 1, CH_S: 1 };
    const hit = rng() < (p[role] ?? 1 / 80);
    if (hit) {
      if (st.bonusAfter === 'NORMAL' && !st.bonusAt) acts.push({ t: 'BONUS_AT' });
      else acts.push({ t: 'ADD', n: pick(rng, [[10, 50], [20, 30], [30, 15], [50, 5]]) });
    }
  } else if (mode === 'AT' || mode === 'LJ') {
    if (role === 'CH_S') {
      const v = rng();
      if (v < SETTING.uatRate[si]) acts.push({ t: 'UAT' });
      else if (v < SETTING.uatRate[si] + 0.3) acts.push({ t: 'OD' });
      else acts.push({ t: 'ADD', n: pick(rng, [[30, 60], [50, 30], [100, 10]]) });
    } else if (role === 'CHANCE') {
      const v = rng();
      if (v < SETTING.odChance[si]) acts.push({ t: 'OD' }); else if (v < 0.6) acts.push({ t: 'ADD', n: pick(rng, [[10, 50], [20, 35], [50, 15]]) });
    } else if (role === 'CH_W') {
      if (rng() < SETTING.addWeak[si]) acts.push({ t: 'ADD', n: pick(rng, [[10, 70], [20, 25], [50, 5]]) });
    } else if (role === 'CR') {
      if (rng() < 0.5) acts.push({ t: 'ADD', n: pick(rng, [[10, 60], [20, 30], [30, 10]]) });
    } else if (isBell(role) && rng() < 1 / 256) acts.push({ t: 'ADD', n: 10 });
    if (mode === 'LJ') acts.push({ t: 'LJ', ok: isRare(role) || newFlag || rng() < SETTING.ljRate[si] });
  } else if (mode === 'OD') {
    const n: Record<Role, number> = { NONE: 3, RP: 5, BELL_1: 5, BELL_2: 5, BELL_3: 5, BELL_CMN: 10, CH_W: 20, CR: 20, CHANCE: 30, CH_S: 50 };
    acts.push({ t: 'ADD', n: n[role] });
    if (role === 'CH_S' && rng() < 0.5) acts.push({ t: 'UAT' });
  } else if (mode === 'UAT') {
    if (isBell(role) && rng() < 1 / 128) acts.push({ t: 'ADD', n: 10 });
    else if (role === 'CH_W') acts.push({ t: 'ADD', n: 10 });
    else if (role === 'CR') acts.push({ t: 'ADD', n: 10 });
    else if (role === 'CHANCE') { acts.push({ t: 'ADD', n: 20 }); if (rng() < 0.2) acts.push({ t: 'OD' }); }
    else if (role === 'CH_S') { acts.push({ t: 'ADD', n: 30 }); acts.push({ t: 'OD' }); }
    if (st.uatGames <= 1) acts.push({ t: 'UAT_CONT', ok: rng() < SETTING.uatCont[si] });
  }

  const navi = inChain && PUSH_BELL[role] !== undefined ? PUSH_BELL[role]! : null;
  return {
    role, flag, newFlag, flagAt, freeze, bet: st.replay ? 0 : BET, mode, navi,
    aim: st.flag ?? (inChain && flag ? flag : null), acts,
  };
}

export type GameEvent =
  | { t: 'CZ_START' } | { t: 'CZ_END'; win: boolean } | { t: 'AT_START'; games: number; why?: string }
  | { t: 'ADD'; n: number } | { t: 'OD_START' } | { t: 'OD_END' } | { t: 'UAT_START' } | { t: 'UAT_SET'; set: number }
  | { t: 'UAT_END' } | { t: 'LJ_START' } | { t: 'LJ_WIN' } | { t: 'AT_END'; got: number } | { t: 'BONUS_FLAG'; kind: 'BIG' | 'REG' }
  | { t: 'BONUS_START'; kind: 'BIG' | 'REG' } | { t: 'BONUS_END'; kind: 'BIG' | 'REG'; at: boolean } | { t: 'FREEZE' }
  | { t: 'LIMIT' };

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
  const pay = ev.pay;
  s.games++; s.sinceHit++; s.replay = ev.replay; s.lastAdd = 0;
  s.flag = d.flag; s.flagAt = d.flagAt;
  const inChain0 = CHAIN_MODES.includes(s.mode) || (s.bonusAfter !== 'NORMAL' && (s.mode === 'BIG' || s.mode === 'REG'));
  if (inChain0) { s.chainNet += pay + (ev.replay ? BET : 0) - (d.bet || (st0.rpC ? BET : 0)); s.chainGot += pay; }
  s.rpC = ev.replay && inChain0;
  if (d.newFlag && d.flag) events.push({ t: 'BONUS_FLAG', kind: d.flag });

  const addGames = (n: number) => { s.atGames += n; s.lastAdd += n; events.push({ t: 'ADD', n }); };
  const startAT = (why?: string) => {
    s.mode = 'AT';
    const init = 25 + pick(rng, [[0, 40], [10, 30], [20, 20], [50, 8], [100, 2]]);
    s.atGames = init; s.ceiling = 0; s.sinceHit = 0;
    events.push({ t: 'AT_START', games: init, why });
    if (rng() < 0.1) { s.odAfter = 'AT'; s.mode = 'OD'; s.odGames = OD_GAMES; events.push({ t: 'OD_START' }); }
  };
  const startUAT = () => {
    s.mode = 'UAT'; s.uatGames = UAT_SET; s.uatSets = 1; s.sinceHit = 0; s.ceiling = 0;
    events.push({ t: 'UAT_START' });
  };
  const endChain = () => {
    events.push({ t: 'AT_END', got: s.chainGot });
    s.mode = 'NORMAL'; s.atGames = 0; s.odGames = 0; s.uatGames = 0; s.uatSets = 0;
    s.chainNet = 0; s.chainGot = 0; s.ceiling = 0; s.sinceHit = 0;
  };
  const has = (t: Act['t']) => d.acts.find(a => a.t === t);
  const adds = d.acts.filter((a): a is { t: 'ADD'; n: number } => a.t === 'ADD').reduce((x, a) => x + a.n, 0);

  if (has('FREEZE')) {
    events.push({ t: 'FREEZE' });
    if (s.mode === 'NORMAL' || s.mode === 'CZ') { s.chainNet = 0; s.chainGot = 0; }
    s.atGames = Math.max(s.atGames, 0) + 100;
    startUAT();
  } else switch (d.mode) {
    case 'NORMAL': {
      s.ceiling++;
      const at = has('AT_WIN') as { t: 'AT_WIN'; why: string } | undefined;
      if (at) { s.chainNet = 0; s.chainGot = 0; startAT(at.why); }
      else if (has('CZ')) { s.mode = 'CZ'; s.czLeft = CZ_GAMES; events.push({ t: 'CZ_START' }); }
      break;
    }
    case 'CZ': {
      s.ceiling++; s.czLeft--;
      if (has('CZ_WIN')) {
        events.push({ t: 'CZ_END', win: true });
        if (d.flag) { s.mode = 'NORMAL'; s.bonusAt = true; } // ボーナス+AT
        else { s.chainNet = 0; s.chainGot = 0; startAT('DIVE ZONE'); }
      } else if (s.czLeft <= 0) { s.mode = 'NORMAL'; events.push({ t: 'CZ_END', win: false }); }
      break;
    }
    case 'BIG': case 'REG': {
      s.bonusPay += pay;
      if (has('BONUS_AT')) s.bonusAt = true;
      if (adds) addGames(adds);
      const cap = BONUS_CAP[d.mode];
      if (s.bonusPay >= cap) {
        const kind = d.mode;
        const back = s.bonusAfter;
        const at = back === 'NORMAL' && s.bonusAt;
        events.push({ t: 'BONUS_END', kind, at: back !== 'NORMAL' || at });
        s.bonusPay = 0; s.bonusAt = false;
        if (back === 'NORMAL') { if (at) startAT('ボーナス'); else s.mode = 'NORMAL'; }
        else {
          s.mode = back;
          if (back === 'AT' && s.atGames <= 0) s.atGames = 1;
        }
      }
      break;
    }
    case 'AT': case 'LJ': {
      if (d.mode === 'AT') s.atGames--;
      if (adds) addGames(adds);
      if (has('UAT')) { startUAT(); break; }
      if (has('OD')) { s.mode = 'OD'; s.odGames = OD_GAMES; s.odAfter = 'AT'; events.push({ t: 'OD_START' }); break; }
      if (d.mode === 'LJ') {
        const lj = has('LJ') as { t: 'LJ'; ok: boolean };
        if (lj.ok) { s.mode = 'AT'; addGames(30); events.push({ t: 'LJ_WIN' }); }
        else if (d.flag) { s.mode = 'AT'; s.atGames = Math.max(s.atGames, 1); }
        else if (s.atGames > 0) s.mode = 'AT';
        else endChain();
      } else if (s.atGames <= 0) { s.mode = 'LJ'; events.push({ t: 'LJ_START' }); }
      break;
    }
    case 'OD': {
      s.odGames--;
      if (adds) addGames(adds);
      if (has('UAT')) { s.odAfter = 'UAT'; }
      if (s.odGames <= 0) {
        events.push({ t: 'OD_END' });
        if (s.odAfter === 'UAT') {
          if (s.uatGames > 0) s.mode = 'UAT'; else startUAT();
        } else s.mode = 'AT';
      }
      break;
    }
    case 'UAT': {
      s.uatGames--;
      if (adds) addGames(adds);
      if (has('OD')) { s.mode = 'OD'; s.odGames = OD_GAMES; s.odAfter = 'UAT'; events.push({ t: 'OD_START' }); }
      const cont = has('UAT_CONT') as { t: 'UAT_CONT'; ok: boolean } | undefined;
      if (s.uatGames <= 0 && cont) {
        if (cont.ok) { s.uatGames = UAT_SET; s.uatSets++; events.push({ t: 'UAT_SET', set: s.uatSets }); }
        else {
          events.push({ t: 'UAT_END' });
          if (s.mode === 'OD') s.odAfter = 'AT'; else s.mode = 'AT';
          if (s.atGames <= 0) s.atGames = 1;
        }
      }
      break;
    }
  }

  // ボーナス図柄の入賞
  const bonusWin = ev.wins.includes('BIG') ? 'BIG' : ev.wins.includes('REG') ? 'REG' : null;
  if (bonusWin && s.flag === bonusWin) {
    const cur = s.mode;
    const flagAt = s.flagAt;
    s.flag = null; s.flagAt = false;
    if (cur === 'NORMAL' || cur === 'CZ') {
      s.bonusAfter = 'NORMAL';
      s.bonusAt = s.bonusAt || flagAt;
      s.sinceHit = 0;
    } else {
      s.bonusAfter = cur === 'LJ' ? 'AT' : cur;
      if (cur === 'LJ' && s.atGames <= 0) s.atGames = 1;
    }
    s.mode = bonusWin; s.bonusPay = 0;
    events.push({ t: 'BONUS_START', kind: bonusWin });
  }

  // 有利区間の差枚上限
  if (CHAIN_MODES.includes(s.mode) || ((s.mode === 'BIG' || s.mode === 'REG') && s.bonusAfter !== 'NORMAL')) {
    if (s.chainNet >= CHAIN_LIMIT) { events.push({ t: 'LIMIT' }); s.flag = null; endChain(); }
  }
  return { stops, eval: ev, pay, state: s, events };
}
