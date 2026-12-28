// 演出ポイントの一覧（副作用なし: 管理画面・テストからも読み込む）
import * as G from '@core/gun.ts';
import * as V1 from '@core/v1.ts';
import * as V2 from '@core/machine.ts';

export interface EffectSlot { key: string; label: string; group: string; game?: boolean }

/**
 * ゲームごとの演出ポイント（例: スナイパーチャンス1G目）。
 * キー = `<モード>:G<何G目>`。何G目かはレバーオン時（そのゲームの抽選前）の残りゲーム数から求める。
 */
interface GameMode { mode: string; name: string; left: string; total: number | ((st: Record<string, unknown>) => number); max?: number; judge?: (i: number, total: number) => string | null }
const GAME_MODES: Record<string, GameMode[]> = {
  gun: [
    { mode: 'CZ', name: 'CZ（スクワッドファイト）', left: 'czLeft', total: G.CZ_GAMES, judge: i => (i > G.CZ_FRONT ? 'ジャッジ' : '前半') },
    { mode: 'CHG', name: 'ガンチャージ', left: 'chgLeft', total: G.CHG_GAMES },
    { mode: 'SC', name: 'スナイパーチャンス', left: 'scLeft', total: G.SC_GAMES, judge: (i, t) => (i === t ? '最終G・ジャッジ' : null) },
    { mode: 'LAC', name: 'ラストチャンス', left: 'lacLeft', total: G.LAC_GAMES },
    { mode: 'PB', name: 'ファントムバトル', left: 'pbLeft', total: G.PB_GAMES, judge: (i, t) => (i === t ? '最終G・ジャッジ' : null) },
    { mode: 'SP', name: '上乗せ特化ゾーン', left: 'spLeft', total: st => G.SP_GAMES[st.spKind as keyof typeof G.SP_GAMES] ?? 10, max: Math.max(...Object.values(G.SP_GAMES)) },
  ],
  v1: [
    { mode: 'CZ', name: 'CZ（DIVE ZONE）', left: 'czLeft', total: V1.CZ_GAMES },
    { mode: 'OD', name: 'OVERDRIVE', left: 'odGames', total: V1.OD_GAMES },
  ],
  v2: [
    { mode: 'CZ', name: 'CZ', left: 'czLeft', total: V2.CZ_GAMES },
    { mode: 'CHG', name: 'スターチャージ', left: 'chgLeft', total: V2.CHG_GAMES },
    { mode: 'BTL', name: 'シュートチャンス', left: 'btlLeft', total: V2.BTL_GAMES, judge: (i, t) => (i === t ? '最終G' : null) },
    { mode: 'OD', name: 'STAR PARADE', left: 'odLeft', total: V2.OD_GAMES },
    { mode: 'LJ', name: 'LAST JUDGE', left: 'ljLeft', total: V2.LJ_GAMES },
  ],
};

/** そのゲームの演出ポイント（該当なしは null） */
export function gameSlotKey(model: string, st: Record<string, unknown>, mode: string): string | null {
  const gm = GAME_MODES[model]?.find(x => x.mode === mode);
  if (!gm) return null;
  const total = typeof gm.total === 'function' ? gm.total(st) : gm.total;
  const left = Number(st[gm.left]);
  if (!Number.isFinite(left) || left <= 0) return null;
  const i = total - left + 1;
  return i >= 1 && i <= total ? `${mode}:G${i}` : null;
}

const gameSlots = (model: string): EffectSlot[] => (GAME_MODES[model] ?? []).flatMap(gm => {
  const n = gm.max ?? (typeof gm.total === 'number' ? gm.total : 10);
  const t = typeof gm.total === 'number' ? gm.total : n;
  return Array.from({ length: n }, (_, k) => {
    const i = k + 1, j = gm.judge?.(i, t);
    return { key: `${gm.mode}:G${i}`, label: `${gm.name} ${i}G目${j ? `（${j}）` : ''}`, group: `${gm.name}（ゲームごと）`, game: true };
  });
});

/** 差し替えできる演出ポイント（キー = イベント名、勝敗のあるものは :WIN / :LOSE） */
const EVENT_SLOTS: Record<string, { key: string; label: string }[]> = {
  gun: [
    { key: 'CZ_START', label: 'CZ突入（スクワッドファイト）' },
    { key: 'CZ_END:WIN', label: 'CZ成功' },
    { key: 'CZ_END:LOSE', label: 'CZ失敗' },
    { key: 'THE_END', label: 'LAST SHOT（AT確定）' },
    { key: 'AT_START', label: 'AT突入（IRON RUSH）' },
    { key: 'SC_START', label: 'スナイパーチャンス（ターゲットチャンス）突入' },
    { key: 'SNIPE', label: 'スナイパーチャンス／ファントムバトル 命中時のスナイプ演出' },
    { key: 'SC_END:WIN', label: 'スナイパーチャンス勝利' },
    { key: 'SC_END:LOSE', label: 'スナイパーチャンス敗北' },
    { key: 'PB_START', label: 'ファントムバトル突入' },
    { key: 'PB_END:WIN', label: 'ファントムバトル勝利' },
    { key: 'PB_END:LOSE', label: 'ファントムバトル敗北' },
    { key: 'SP_START', label: '上乗せ特化ゾーン突入' },
    { key: 'UAT_START', label: '上位AT突入（IRON RUSH ∞）' },
    { key: 'PULLBACK', label: '引き戻し' },
    { key: 'AT_END', label: 'AT終了（リザルト）' },
  ],
  v1: [
    { key: 'CZ_START', label: 'CZ突入（DIVE ZONE）' },
    { key: 'CZ_END:LOSE', label: 'CZ失敗' },
    { key: 'AT_START', label: 'AT突入' },
    { key: 'BONUS_START', label: 'ボーナス開始' },
    { key: 'OD_START', label: '上乗せ特化（OVERDRIVE）' },
    { key: 'UAT_START', label: '上位AT突入' },
    { key: 'AT_END', label: 'AT終了（リザルト）' },
    { key: 'LIMIT', label: '有利区間完走' },
  ],
  v2: [
    { key: 'CZ_START', label: 'CZ突入' },
    { key: 'CZ_END:LOSE', label: 'CZ失敗' },
    { key: 'AT_START', label: 'AT突入' },
    { key: 'BONUS_START', label: 'ボーナス開始' },
    { key: 'BTL_START', label: 'シュートチャンス突入' },
    { key: 'BTL_END:WIN', label: 'シュートチャンス勝利' },
    { key: 'BTL_END:LOSE', label: 'シュートチャンス敗北' },
    { key: 'OD_START', label: '上乗せ特化（STAR PARADE）' },
    { key: 'UAT_START', label: '上位AT突入' },
    { key: 'AT_END', label: 'AT終了（リザルト）' },
    { key: 'LIMIT', label: '有利区間完走' },
  ],
};

export const EFFECT_SLOTS: Record<string, EffectSlot[]> = Object.fromEntries(Object.entries(EVENT_SLOTS).map(([m, l]) =>
  [m, [...l.map(x => ({ ...x, group: '突入・結果などの演出' })), ...gameSlots(m)]]));

export const slotKey = (e: { t: string; win?: unknown }) => e.t + (typeof e.win === 'boolean' ? (e.win ? ':WIN' : ':LOSE') : '');

