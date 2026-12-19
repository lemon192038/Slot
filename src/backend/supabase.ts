// Supabase バックエンド: 認証・ホール一覧・着席は RPC、ゲーム処理は Edge Function「slot」で行う。
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Press } from '@core/index.ts';
import { ApiError, type Backend, type Session, type HallMachine, type AdminApi, type AdminMachine, type SpinRow, type AdminUser } from './types.ts';
import { normalizeState, normalizeStats, type PublicState, type LeverResponse, type SettleResponse } from '@server';

export class SupabaseBackend implements Backend {
  kind = 'supabase' as const;
  sb: SupabaseClient;

  constructor(url: string, anonKey: string) {
    this.sb = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  }

  private check<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
    if (r.error) throw new ApiError(r.error.code ?? 'DB', r.error.message);
    return r.data;
  }

  private async call<T>(action: string, machineId: string, extra: object = {}): Promise<T> {
    // DB と同じ東京リージョンで実行（未指定だと呼び出し元に近いリージョンで動き、DB 往復が遅くなる）
    const region = (import.meta.env.VITE_SUPABASE_FUNCTION_REGION as string | undefined) || 'ap-northeast-1';
    const { data, error } = await this.sb.functions.invoke('slot', { region: region as never, body: { action, machineId, ...extra } });
    if (error) {
      let body: { error?: string; message?: string } = {};
      try { body = await (error as { context?: Response }).context?.json() ?? {}; } catch { /* ignore */ }
      throw new ApiError(body.error ?? 'NETWORK', body.message ?? '通信エラーが発生しました');
    }
    return data as T;
  }

  async session(): Promise<Session | null> {
    const { data } = await this.sb.auth.getSession();
    const user = data.session?.user;
    if (!user) return null;
    const p = await this.sb.from('profiles').select('display_name, coins, is_admin').eq('id', user.id).maybeSingle();
    if (p.error || !p.data) return null;
    return { userId: user.id, name: p.data.display_name, coins: p.data.coins, isAdmin: p.data.is_admin, guest: !!user.is_anonymous };
  }
  async signIn(email: string, password: string) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw new ApiError('AUTH', 'ログインに失敗しました: ' + error.message);
  }
  async signUp(email: string, password: string, name: string) {
    const { data, error } = await this.sb.auth.signUp({ email, password, options: { data: { display_name: name } } });
    if (error) throw new ApiError('AUTH', '登録に失敗しました: ' + error.message);
    if (!data.session) throw new ApiError('CONFIRM', '確認メールを送信しました。メール内のリンクで認証後にログインしてください');
  }
  async signInGuest() {
    const { error } = await this.sb.auth.signInAnonymously();
    if (error) throw new ApiError('AUTH', 'ゲストログインに失敗しました（匿名サインインが無効の可能性）: ' + error.message);
  }
  async signOut() { await this.sb.auth.signOut(); }

  async hall(): Promise<HallMachine[]> {
    return this.check(await this.sb.rpc('get_hall')) as HallMachine[];
  }
  async sit(machineId: string) {
    return this.check(await this.sb.rpc('sit_machine', { p_machine: machineId })) as boolean;
  }
  async heartbeat(machineId: string) { await this.sb.rpc('heartbeat', { p_machine: machineId }); }
  state(machineId: string) { return this.call<PublicState>('state', machineId); }
  lever(machineId: string) { return this.call<LeverResponse>('lever', machineId); }
  settle(machineId: string, presses: Press[]) { return this.call<SettleResponse>('settle', machineId, { presses }); }
  async leave(machineId: string) { await this.call('leave', machineId); }

  admin: AdminApi = {
    machines: async () => {
      const ms = this.check(await this.sb.from('machines').select('id, number, name, setting, enabled, occupied_by, occupied_at, model').order('number'));
      const ss = this.check(await this.sb.from('machine_states').select('machine_id, state, stats, pending'));
      const by = new Map((ss ?? []).map(s => [s.machine_id, s]));
      return (ms ?? []).map((m): AdminMachine => {
        const s = by.get(m.id);
        const st = normalizeState(s?.state, m.model);
        return { ...m, stats: normalizeStats(s?.stats), mode: st.mode, since_hit: st.sinceHit, pending: !!s?.pending };
      });
    },
    updateMachine: async (id, patch) => {
      if (patch.model) { this.check(await this.sb.rpc('admin_set_model', { p_machine: id, p_model: patch.model })); const { model: _m, ...rest } = patch; patch = rest; void _m; }
      if (Object.keys(patch).length) this.check(await this.sb.from('machines').update(patch).eq('id', id));
    },
    addMachines: async (count, setting, name, model = 'v2') => {
      this.check(await this.sb.rpc('admin_add_machines_m', { p_count: count, p_setting: setting, p_name: name, p_model: model }));
    },
    deleteMachine: async id => { this.check(await this.sb.from('machines').delete().eq('id', id)); },
    resetMachine: async (id, keep) => { this.check(await this.sb.rpc('admin_reset_machine', { p_machine: id, p_keep_state: keep })); },
    users: async () => this.check(await this.sb.from('profiles').select('id, display_name, coins, is_admin, created_at').order('created_at', { ascending: false }).limit(500)) as AdminUser[],
    grant: async (userId, amount, reason) => this.check(await this.sb.rpc('admin_grant_coins', { p_user: userId, p_amount: amount, p_reason: reason })) as number,
    setAdmin: async (userId, v) => { this.check(await this.sb.from('profiles').update({ is_admin: v }).eq('id', userId)); },
    spins: async (limit, machineId) => {
      let q = this.sb.from('spins').select('*').order('id', { ascending: false }).limit(limit);
      if (machineId) q = q.eq('machine_id', machineId);
      return this.check(await q) as SpinRow[];
    },
    getConfig: async () => this.check(await this.sb.from('app_config').select('initial_coins').eq('id', 1).single()) as { initial_coins: number },
    setConfig: async c => { this.check(await this.sb.from('app_config').update({ ...c, updated_at: new Date().toISOString() }).eq('id', 1)); },
  };
}
