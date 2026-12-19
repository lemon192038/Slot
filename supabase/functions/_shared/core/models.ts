// 機種レジストリ。台（machines.model）ごとにゲーム性を切り替える。
import * as v1 from './v1.ts';
import * as v2 from './machine.ts';
import * as gun from './gun.ts';
import type { Press } from './control.ts';
import type { Role } from './roles.ts';
import type { Flag } from './control.ts';
import type { EvalResult, ReelSet } from './reels.ts';

export type ModelId = 'v1' | 'v2' | 'gun';
export const MODEL_IDS: ModelId[] = ['v1', 'v2', 'gun'];
export const MODEL_NAMES: Record<ModelId, string> = {
  v1: 'ASTRAL LINK 初代', v2: 'ASTRAL LINK PARTY', gun: 'IRON SIGHT',
};

/** 全機種共通で参照する最小限の型 */
export interface AnyDecision { role: Role; flag: Flag; bet: number; mode: string; navi: number | null; acts: { t: string }[] }
export interface AnyEvent { t: string; [k: string]: unknown }
export interface AnyState { mode: string; games: number; sinceHit: number }
export interface AnyResult { stops: number[]; eval: EvalResult; pay: number; state: AnyState; events: AnyEvent[] }
type R = () => number;

export interface Model {
  id: ModelId;
  chainModes: string[];
  modeNames: Record<string, string>;
  reels: ReelSet;
  initialState(): AnyState;
  lever(st: AnyState, setting: number, rng: R): AnyDecision;
  settle(st: AnyState, d: AnyDecision, presses: Press[], rng: R, setting: number): AnyResult;
}

const wrap = (id: ModelId, m: { CHAIN_MODES: string[]; MODE_NAMES: Record<string, string>; REELS: ReelSet; initialState: () => unknown; lever: unknown; settle: unknown }): Model => ({
  id, chainModes: m.CHAIN_MODES, modeNames: m.MODE_NAMES, reels: m.REELS,
  initialState: m.initialState as Model['initialState'],
  lever: m.lever as Model['lever'],
  settle: m.settle as Model['settle'],
});

export const MODELS: Record<ModelId, Model> = {
  v1: wrap('v1', v1), v2: wrap('v2', v2), gun: wrap('gun', gun),
};
export const getModel = (id: string | null | undefined): Model => MODELS[(id as ModelId)] ?? MODELS.v2;
