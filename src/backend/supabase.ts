// Supabase バックエンド: 認証・ホール一覧・着席は RPC、ゲーム処理は Edge Function「slot」で行う。
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Press } from '@core/index.ts';
import { ApiError, type Backend, type Session, type HallMachine, type AdminApi, type AdminMachine, type SpinRow, type AdminUser, type EffectOverride, type CabinetLayout } from './types.ts';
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

  async effects(model: string, machineId: string) {
    const r = await this.sb.from('effect_overrides').select('*').eq('model', model).eq('enabled', true)
      .or(`machine_id.is.null,machine_id.eq.${machineId}`);
    if (r.error) return [];   // テーブル未作成などでも遊技は止めない
    return (r.data as EffectOverride[]).sort((a, b) => (a.machine_id ? 1 : 0) - (b.machine_id ? 1 : 0));
  }
  async mediaUrl(url: string) { return url; }
  async layout(model: string) {
    const r = await this.sb.from('cabinet_layouts').select('layout').eq('model', model).maybeSingle();
    return (r.error || !r.data ? {} : r.data.layout) as CabinetLayout;   // 未作成でも遊技は止めない
  }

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
    inviteAdmin: async email => this.check(await this.sb.rpc('admin_invite_admin', { p_email: email })) as 'granted' | 'invited',
    effectsAll: async () => this.check(await this.sb.from('effect_overrides').select('*').order('updated_at', { ascending: false })) as EffectOverride[],
    uploadEffect: async (file, onProgress) => {
      const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
      const path = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
      onProgress?.(0.05);
      this.check(await this.sb.storage.from('effects').upload(path, file, { contentType: file.type || undefined, cacheControl: '31536000', upsert: false }));
      onProgress?.(1);
      return { url: this.sb.storage.from('effects').getPublicUrl(path).data.publicUrl, path };
    },
    saveLayout: async (model, layout) => {
      const { data: u } = await this.sb.auth.getUser();
      this.check(await this.sb.from('cabinet_layouts').upsert({ model, layout, updated_by: u.user?.id ?? null, updated_at: new Date().toISOString() }));
    },
    saveEffect: async e => {
      const { data: u } = await this.sb.auth.getUser();
      const row = { ...e, updated_by: u.user?.id ?? null, updated_at: new Date().toISOString() };
      if (e.id) this.check(await this.sb.from('effect_overrides').update(row).eq('id', e.id));
      else {
        // 同じ台・同じ演出ポイントがあれば上書き
        let q = this.sb.from('effect_overrides').select('id').eq('model', e.model).eq('slot', e.slot);
        q = e.machine_id ? q.eq('machine_id', e.machine_id) : q.is('machine_id', null);
        const ex = this.check(await q) as { id: string }[];
        if (ex.length) this.check(await this.sb.from('effect_overrides').update(row).eq('id', ex[0].id));
        else this.check(await this.sb.from('effect_overrides').insert(row));
      }
    },
    deleteEffect: async e => {
      this.check(await this.sb.from('effect_overrides').delete().eq('id', e.id));
      if (e.media_path) {
        const others = this.check(await this.sb.from('effect_overrides').select('id').eq('media_path', e.media_path)) as unknown[];
        if (!others.length) await this.sb.storage.from('effects').remove([e.media_path]);
      }
    },
    setConfig: async c => { this.check(await this.sb.from('app_config').update({ ...c, updated_at: new Date().toISOString() }).eq('id', 1)); },
  };
}
