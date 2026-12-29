// ローカルデモ用バックエンド: Supabase未設定時に、同じサーバーロジック(GameServer)をブラウザ内で実行する。
import { GameServer, GameError, emptyStats, normalizeState, normalizeStats, SEAT_TIMEOUT_MS, type Store, type StateRow, type MachineRow, type Pending, type SpinLog } from '@server';
import { MODEL_NAMES, type Press, type ModelId } from '@core/index.ts';
import { ApiError, type Backend, type Session, type HallMachine, type AdminApi, type AdminMachine, type SpinRow, type EffectOverride, type CabinetLayout } from './types.ts';

// ローカルデモの演出素材は IndexedDB に Blob で保存（localStorage には入らないため）
const IDB = 'astral-link-media';
function idb<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    const o = indexedDB.open(IDB, 1);
    o.onupgradeneeded = () => o.result.createObjectStore('m');
    o.onerror = () => rej(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction('m', mode); const r = f(t.objectStore('m'));
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    };
  });
}
const blobUrls = new Map<string, string>();

interface LUser { id: string; email: string; password: string; name: string; coins: number; isAdmin: boolean; created_at: string; guest: boolean }
interface LDb {
  users: LUser[];
  machines: MachineRow[];
  states: Record<string, { state: unknown; pending: Pending | null; version: number; stats: unknown }>;
  spins: SpinRow[];
  config: { initial_coins: number };
  seq: number;
  effects?: EffectOverride[];
  invites?: string[];
  layouts?: Record<string, CabinetLayout>;
}

const KEY = 'astral-link-db-v2';
/** 初期配置: 101〜106 初代 / 107〜113 PARTY / 114〜120 IRON SIGHT */
export const seedModel = (num: number): ModelId => num <= 106 ? 'v1' : num <= 113 ? 'v2' : 'gun';
const SESSION_KEY = 'astral-link-session';
const uid = () => crypto.randomUUID();

function seed(): LDb {
  const settings = [1, 1, 2, 1, 3, 1, 2, 4, 1, 1, 5, 2, 1, 3, 1, 6, 1, 2, 1, 4];
  const machines: MachineRow[] = settings.map((s, i) => ({
    id: uid(), number: 101 + i, name: MODEL_NAMES[seedModel(101 + i)], model: seedModel(101 + i), setting: s, enabled: true, occupied_by: null, occupied_at: null,
  }));
  const states: LDb['states'] = {};
  for (const m of machines) states[m.id] = { state: {}, pending: null, version: 0, stats: {} };
  return {
    users: [{ id: uid(), email: 'admin@local', password: 'admin', name: '管理者', coins: 100000, isAdmin: true, created_at: new Date().toISOString(), guest: false }],
    machines, states, spins: [], config: { initial_coins: 1000 }, seq: 0,
  };
}

export class LocalBackend implements Backend {
  kind = 'local' as const;
  private db: LDb;
  private server: GameServer;

  constructor() {
    const raw = localStorage.getItem(KEY);
    this.db = raw ? JSON.parse(raw) as LDb : seed();
    this.save();
    const store: Store = {
      getMachine: async id => this.db.machines.find(m => m.id === id) ?? null,
      getState: async id => {
        const s = this.db.states[id];
        const m = this.db.machines.find(x => x.id === id);
        return s ? { machine_id: id, state: normalizeState(s.state, m?.model), pending: s.pending, version: s.version, stats: normalizeStats(s.stats) } as StateRow : null;
      },
      getCoins: async id => this.user(id).coins,
      commit: async a => {
        const m = this.db.machines.find(x => x.id === a.machineId);
        const s = this.db.states[a.machineId];
        if (!m || !s) throw new GameError('NOT_FOUND');
        if (a.requireSeat && (m.occupied_by !== a.userId || !m.occupied_at || Date.now() - Date.parse(m.occupied_at) > SEAT_TIMEOUT_MS)) throw new GameError('SEAT', '着席していません');
        if (s.version !== a.version) throw new GameError('CONFLICT');
        const u = this.user(a.userId);
        if (u.coins + a.coinDelta < 0) throw new GameError('COINS', 'メダルが足りません');
        u.coins += a.coinDelta;
        Object.assign(s, { state: a.state, pending: a.pending, stats: a.stats, version: s.version + 1 });
        if (a.requireSeat) m.occupied_at = new Date().toISOString();
        if (a.log) this.addLog(a.log);
        this.save();
        return { coins: u.coins };
      },
      release: async (mid, userId) => {
        const m = this.db.machines.find(x => x.id === mid);
        if (m && m.occupied_by === userId) { m.occupied_by = null; m.occupied_at = null; this.save(); }
      },
    };
    this.server = new GameServer(store, () => {
      const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296;
    });
  }

  private addLog(l: SpinLog) {
    this.db.spins.unshift({ ...l, id: ++this.db.seq, created_at: new Date().toISOString() } as SpinRow);
    if (this.db.spins.length > 2000) this.db.spins.length = 2000;
  }
  private save() { localStorage.setItem(KEY, JSON.stringify(this.db)); }
  private user(id: string) {
    const u = this.db.users.find(x => x.id === id);
    if (!u) throw new ApiError('AUTH', 'ログインが必要です');
    return u;
  }
  private me(): LUser {
    const id = localStorage.getItem(SESSION_KEY);
    if (!id) throw new ApiError('AUTH', 'ログインが必要です');
    return this.user(id);
  }
  private async wrap<T>(f: () => Promise<T>): Promise<T> {
    try { return await f(); } catch (e) {
      if (e instanceof GameError) throw new ApiError(e.code, e.message);
      throw e;
    }
  }

  async session(): Promise<Session | null> {
    const id = localStorage.getItem(SESSION_KEY);
    const u = id ? this.db.users.find(x => x.id === id) : null;
    return u ? { userId: u.id, name: u.name, coins: u.coins, isAdmin: u.isAdmin, guest: u.guest } : null;
  }
  async signIn(email: string, password: string) {
    const u = this.db.users.find(x => x.email === email.trim().toLowerCase() && x.password === password);
    if (!u) throw new ApiError('AUTH', 'メールアドレスまたはパスワードが違います');
    localStorage.setItem(SESSION_KEY, u.id);
  }
  async signUp(email: string, password: string, name: string) {
    email = email.trim().toLowerCase();
    if (!email || password.length < 6) throw new ApiError('BAD', 'パスワードは6文字以上にしてください');
    if (this.db.users.some(x => x.email === email)) throw new ApiError('BAD', '既に登録されています');
    const u: LUser = { id: uid(), email, password, name: name || 'プレイヤー', coins: this.db.config.initial_coins, isAdmin: (this.db.invites ?? []).includes(email), created_at: new Date().toISOString(), guest: false };
    this.db.users.push(u); this.save();
    localStorage.setItem(SESSION_KEY, u.id);
  }
  async signInGuest() {
    const u: LUser = { id: uid(), email: '', password: '', name: 'ゲスト' + Math.floor(Math.random() * 9000 + 1000), coins: this.db.config.initial_coins, isAdmin: false, created_at: new Date().toISOString(), guest: true };
    this.db.users.push(u); this.save();
    localStorage.setItem(SESSION_KEY, u.id);
  }
  async signOut() { localStorage.removeItem(SESSION_KEY); }

  async hall(): Promise<HallMachine[]> {
    const me = localStorage.getItem(SESSION_KEY);
    return this.db.machines.slice().sort((a, b) => a.number - b.number).map(m => {
      const s = this.db.states[m.id];
      const st = normalizeState(s?.state, m.model), stats = normalizeStats(s?.stats);
      const live = !!m.occupied_by && !!m.occupied_at && Date.now() - Date.parse(m.occupied_at) < SEAT_TIMEOUT_MS;
      return {
        id: m.id, number: m.number, name: m.name, enabled: m.enabled, occupied: live, mine: live && m.occupied_by === me,
        games: stats.games, since_hit: st.sinceHit, big: stats.big, reg: stats.reg, at: stats.at, uat: stats.uat,
        mode: st.mode, history: stats.history, model: m.model ?? 'v2', cz: stats.cz,
      };
    });
  }
  async sit(machineId: string) {
    const me = this.me();
    const m = this.db.machines.find(x => x.id === machineId);
    if (!m) throw new ApiError('NOT_FOUND', '台が見つかりません');
    if (!m.enabled) throw new ApiError('DISABLED', 'この台は停止中です');
    const live = m.occupied_by && m.occupied_at && Date.now() - Date.parse(m.occupied_at) < SEAT_TIMEOUT_MS;
    if (live && m.occupied_by !== me.id) return false;
    for (const x of this.db.machines) if (x.occupied_by === me.id && x.id !== m.id) { x.occupied_by = null; x.occupied_at = null; }
    m.occupied_by = me.id; m.occupied_at = new Date().toISOString();
    this.save();
    return true;
  }
  async heartbeat(machineId: string) {
    const me = this.me();
    const m = this.db.machines.find(x => x.id === machineId);
    if (m && m.occupied_by === me.id) { m.occupied_at = new Date().toISOString(); this.save(); }
  }
  state(machineId: string) { return this.wrap(() => this.server.state(this.me().id, machineId)); }
  lever(machineId: string) { return this.wrap(() => this.server.lever(this.me().id, machineId)); }
  settle(machineId: string, presses: Press[]) { return this.wrap(() => this.server.settle(this.me().id, machineId, presses)); }
  leave(machineId: string) { return this.wrap(() => this.server.leave(this.me().id, machineId)); }

  admin: AdminApi = {
    machines: async () => this.db.machines.slice().sort((a, b) => a.number - b.number).map((m): AdminMachine => {
      const s = this.db.states[m.id];
      const st = normalizeState(s?.state, m.model);
      return { ...m, model: m.model ?? 'v2', stats: normalizeStats(s?.stats), mode: st.mode, since_hit: st.sinceHit, pending: !!s?.pending };
    }),
    updateMachine: async (id, patch) => {
      const m = this.db.machines.find(x => x.id === id);
      if (m) {
        // 機種変更時は台の状態を初期化（状態の形式が機種ごとに異なるため）
        if (patch.model && patch.model !== m.model) this.db.states[id] = { state: {}, pending: null, version: (this.db.states[id]?.version ?? 0) + 1, stats: {} };
        Object.assign(m, patch);
      }
      this.save();
    },
    addMachines: async (count, setting, name, model = 'v2') => {
      let n = Math.max(100, ...this.db.machines.map(m => m.number));
      for (let i = 0; i < count; i++) {
        const m: MachineRow = { id: uid(), number: ++n, name, model, setting, enabled: true, occupied_by: null, occupied_at: null };
        this.db.machines.push(m);
        this.db.states[m.id] = { state: {}, pending: null, version: 0, stats: {} };
      }
      this.save();
    },
    deleteMachine: async id => {
      this.db.machines = this.db.machines.filter(m => m.id !== id);
      delete this.db.states[id];
      this.save();
    },
    resetMachine: async (id, keep) => {
      const s = this.db.states[id];
      if (!s) return;
      s.stats = emptyStats();
      if (!keep) { s.state = {}; s.pending = null; }
      s.version++;
      this.save();
    },
    users: async () => this.db.users.map(u => ({ id: u.id, display_name: u.name, coins: u.coins, is_admin: u.isAdmin, created_at: u.created_at })),
    grant: async (id, amount) => {
      const u = this.user(id);
      u.coins = Math.max(0, u.coins + amount);
      this.save();
      return u.coins;
    },
    setAdmin: async (id, v) => { this.user(id).isAdmin = v; this.save(); },
    spins: async (limit, machineId) => this.db.spins.filter(s => !machineId || s.machine_id === machineId).slice(0, limit),
    getConfig: async () => ({ ...this.db.config }),
    setConfig: async c => { this.db.config = { ...c }; this.save(); },
    inviteAdmin: async email => {
      const e = email.trim().toLowerCase();
      this.db.invites = [...new Set([...(this.db.invites ?? []), e])];
      const u = this.db.users.find(x => x.email?.toLowerCase() === e);
      if (u) u.isAdmin = true;
      this.save();
      return u ? 'granted' : 'invited';
    },
    effectsAll: async () => (this.db.effects ?? []).slice(),
    uploadEffect: async (file, onProgress) => {
      const k = uid();
      await idb('readwrite', st => st.put(file, k));
      onProgress?.(1);
      return { url: `idb:${k}`, path: k };
    },
    saveLayout: async (model, layout) => {
      if (!this.me().isAdmin) throw new ApiError('FORBIDDEN', '管理者のみ');
      (this.db.layouts ??= {})[model] = structuredClone(layout);
      this.save();
    },
    saveEffect: async e => {
      const list = this.db.effects ??= [];
      const i = list.findIndex(x => (e.id && x.id === e.id) || (x.model === e.model && x.machine_id === e.machine_id && x.slot === e.slot));
      const row: EffectOverride = { ...e, id: e.id ?? (i >= 0 ? list[i].id : uid()), updated_at: new Date().toISOString() };
      if (i >= 0) list[i] = row; else list.push(row);
      this.save();
    },
    deleteEffect: async e => {
      this.db.effects = (this.db.effects ?? []).filter(x => x.id !== e.id);
      if (e.media_path && !this.db.effects.some(x => x.media_path === e.media_path)) await idb('readwrite', st => st.delete(e.media_path!)).catch(() => {});
      this.save();
    },
  };

  async effects(model: string, machineId: string) {
    const all = (this.db.effects ?? []).filter(e => e.enabled && e.model === model && (!e.machine_id || e.machine_id === machineId));
    return all.sort((a, b) => (a.machine_id ? 1 : 0) - (b.machine_id ? 1 : 0));
  }
  async layout(model: string) { return structuredClone(this.db.layouts?.[model] ?? {}); }
  async mediaUrl(url: string) {
    if (!url.startsWith('idb:')) return url;
    const k = url.slice(4);
    if (!blobUrls.has(k)) {
      const b = await idb<Blob | undefined>('readonly', st => st.get(k) as IDBRequest<Blob | undefined>);
      if (!b) throw new ApiError('NOT_FOUND', '素材が見つかりません');
      blobUrls.set(k, URL.createObjectURL(b));
    }
    return blobUrls.get(k)!;
  }

  /** デモ用: 全データ初期化 */
  resetAll() { localStorage.removeItem(KEY); localStorage.removeItem(SESSION_KEY); }
}
