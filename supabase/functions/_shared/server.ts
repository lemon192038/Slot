// サーバー権威のゲーム処理（Edge Function とローカルデモの両方で使用）
import {
  validPresses, getModel,
  type AnyDecision as Decision, type AnyState as MState, type AnyEvent as GameEvent, type AnyResult as SettleResult,
  type Press, type Rng,
} from './core/index.ts';

export const SEAT_TIMEOUT_MS = 5 * 60 * 1000;

export interface MachineRow {
  id: string; number: number; name: string; setting: number; enabled: boolean; model?: string;
  occupied_by: string | null; occupied_at: string | null;
}
export interface Pending { user_id: string; decision: Decision; created_at: string }
export interface HitLog { t: string; g: number; at: string }
export interface Stats {
  games: number; coin_in: number; coin_out: number; big: number; reg: number; at: number; uat: number; cz: number;
  max_got: number; history: HitLog[];
}
export interface StateRow { machine_id: string; state: MState; pending: Pending | null; version: number; stats: Stats }

export interface SpinLog {
  machine_id: string; user_id: string; game_no: number; mode: string; role: string; flag: string | null;
  bet: number; pay: number; stops: number[]; events: GameEvent[];
}

export interface CommitArgs {
  machineId: string; userId: string; version: number; state: MState; pending: Pending | null;
  stats: Stats; coinDelta: number; log: SpinLog | null; requireSeat: boolean;
}

export interface Store {
  getMachine(id: string): Promise<MachineRow | null>;
  getState(id: string): Promise<StateRow | null>;
  getCoins(userId: string): Promise<number>;
  /** 原子的にバージョン確認・コイン増減・状態更新・ログ追加を行う。失敗時は Error('CONFLICT'|'COINS'|'SEAT') */
  commit(a: CommitArgs): Promise<{ coins: number }>;
  release(machineId: string, userId: string): Promise<void>;
}

export class GameError extends Error {
  constructor(public code: string, msg?: string) { super(msg ?? code); }
}

export const emptyStats = (): Stats => ({ games: 0, coin_in: 0, coin_out: 0, big: 0, reg: 0, at: 0, uat: 0, cz: 0, max_got: 0, history: [] });

export function normalizeState(s: unknown, model?: string): MState {
  const base = getModel(model).initialState();
  if (!s || typeof s !== 'object') return base;
  return { ...base, ...(s as Partial<MState>) };
}
export function normalizeStats(s: unknown): Stats {
  return { ...emptyStats(), ...((s && typeof s === 'object') ? s as Partial<Stats> : {}) };
}

export function updateStats(st: Stats, bet: number, r: SettleResult, gameNo: number): Stats {
  const n: Stats = { ...st, history: [...st.history] };
  n.games++; n.coin_in += bet; n.coin_out += r.pay;
  const now = new Date().toISOString();
  for (const e of r.events) {
    if (e.t === 'BONUS_START') { const k = e.kind as string; k === 'BIG' ? n.big++ : n.reg++; n.history.unshift({ t: k, g: gameNo, at: now }); }
    else if (e.t === 'CZ_START') n.cz++;
    else if (e.t === 'AT_START') { n.at++; n.history.unshift({ t: 'AT', g: gameNo, at: now }); }
    else if (e.t === 'UAT_START') { n.uat++; n.history.unshift({ t: 'UAT', g: gameNo, at: now }); }
    else if (e.t === 'AT_END') n.max_got = Math.max(n.max_got, e.got as number);
  }
  n.history = n.history.slice(0, 20);
  return n;
}

const seatValid = (m: MachineRow, userId: string) =>
  m.occupied_by === userId && !!m.occupied_at && Date.now() - Date.parse(m.occupied_at) < SEAT_TIMEOUT_MS;

export const DEFAULT_PRESSES: Press[] = [{ reel: 0, pos: 0 }, { reel: 1, pos: 0 }, { reel: 2, pos: 0 }];

export interface PublicState {
  machine: { id: string; number: number; name: string; model: string };
  state: MState; pending: Decision | null; coins: number; stats: Stats;
}

export interface LeverResponse { decision: Decision; coins: number; state: MState; resumed: boolean }
export interface SettleResponse { result: SettleResult; coins: number; decision: Decision }

/** プレイヤーに見せない内部状態（特殊モード・裏継続など。示唆でのみ伝える） */
const HIDDEN_KEYS = ['ggo', 'ggoPb', 'ura', 'setStock'];
const HIDDEN_ACTS = ['GGO'];
// deno-lint-ignore no-explicit-any
const pubState = <T,>(st: T): T => { const o = { ...(st as any) }; for (const k of HIDDEN_KEYS) delete o[k]; return o; };
// deno-lint-ignore no-explicit-any
const pubDecision = <T,>(d: T): T => ({ ...(d as any), acts: ((d as any).acts ?? []).filter((a: { t: string }) => !HIDDEN_ACTS.includes(a.t)) });

export class GameServer {
  constructor(private store: Store, private rng: Rng) {}

  private async load(machineId: string) {
    const m = await this.store.getMachine(machineId);
    if (!m) throw new GameError('NOT_FOUND', '台が見つかりません');
    const row = await this.store.getState(machineId);
    if (!row) throw new GameError('NOT_FOUND', '台データがありません');
    return { m, row: { ...row, state: normalizeState(row.state, m.model), stats: normalizeStats(row.stats) } };
  }

  async state(userId: string, machineId: string): Promise<PublicState> {
    const { m, row } = await this.load(machineId);
    const coins = await this.store.getCoins(userId);
    const pending = row.pending && row.pending.user_id === userId ? row.pending.decision : null;
    return { machine: { id: m.id, number: m.number, name: m.name, model: m.model ?? 'v2' }, state: pubState(row.state), pending: pending && pubDecision(pending), coins, stats: row.stats };
  }

  /** 保留中のゲームを確定する（内部用） */
  private async finish(m: MachineRow, row: StateRow, userId: string, presses: Press[], requireSeat: boolean): Promise<SettleResponse> {
    const pend = row.pending!;
    const d = pend.decision;
    const r = getModel(m.model).settle(row.state, d, presses, this.rng, m.setting);
    const stats = updateStats(row.stats, d.bet, r, r.state.games);
    const log: SpinLog = {
      machine_id: m.id, user_id: pend.user_id, game_no: r.state.games, mode: d.mode, role: d.role, flag: d.flag,
      bet: d.bet, pay: r.pay, stops: r.stops, events: r.events,
    };
    const { coins } = await this.store.commit({
      machineId: m.id, userId: pend.user_id, version: row.version, state: r.state, pending: null,
      stats, coinDelta: r.pay, log, requireSeat,
    });
    void userId;
    return { result: { ...r, state: pubState(r.state) }, coins, decision: pubDecision(d) };
  }

  async lever(userId: string, machineId: string): Promise<LeverResponse> {
    let { m, row } = await this.load(machineId);
    if (!m.enabled) throw new GameError('DISABLED', 'この台は現在停止中です');
    if (!seatValid(m, userId)) throw new GameError('SEAT', '着席していません');
    if (row.pending) {
      if (row.pending.user_id === userId) {
        return { decision: pubDecision(row.pending.decision), coins: await this.store.getCoins(userId), state: pubState(row.state), resumed: true };
      }
      await this.finish(m, row, row.pending.user_id, DEFAULT_PRESSES, false);
      ({ m, row } = await this.load(machineId));
    }
    const d = getModel(m.model).lever(row.state, m.setting, this.rng);
    const coins0 = await this.store.getCoins(userId);
    if (coins0 < d.bet) throw new GameError('COINS', 'メダルが足りません');
    const pending: Pending = { user_id: userId, decision: d, created_at: new Date().toISOString() };
    const { coins } = await this.store.commit({
      machineId, userId, version: row.version, state: row.state, pending, stats: row.stats,
      coinDelta: -d.bet, log: null, requireSeat: true,
    });
    return { decision: pubDecision(d), coins, state: pubState(row.state), resumed: false };
  }

  async settle(userId: string, machineId: string, presses: unknown): Promise<SettleResponse> {
    const { m, row } = await this.load(machineId);
    if (!validPresses(presses, getModel(m.model).reels.len)) throw new GameError('BAD_REQUEST', '停止データが不正です');
    if (!row.pending || row.pending.user_id !== userId) throw new GameError('NO_GAME', '進行中のゲームがありません');
    return this.finish(m, row, userId, presses, true);
  }

  async leave(userId: string, machineId: string): Promise<void> {
    const { m, row } = await this.load(machineId);
    if (row.pending && row.pending.user_id === userId) await this.finish(m, row, userId, DEFAULT_PRESSES, false);
    await this.store.release(machineId, userId);
  }
}

export const inChain = (s: MState, model?: string) => getModel(model).chainModes.includes(s.mode);
