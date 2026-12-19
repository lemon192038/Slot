// Supabase Edge Function: スロットのサーバー処理（レバー抽選・停止確定・離席）
// デプロイ: supabase functions deploy slot
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  GameServer, GameError, type Store, type MachineRow, type StateRow, type CommitArgs,
} from '../_shared/server.ts';

const URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const admin = createClient(URL, SERVICE_KEY, { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-region',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// 抽選用の暗号論的乱数
const rng = () => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 4294967296;
};

const store: Store = {
  async getMachine(id) {
    const { data, error } = await admin.from('machines')
      .select('id, number, name, setting, enabled, occupied_by, occupied_at, model').eq('id', id).maybeSingle();
    if (error) throw error;
    return data as MachineRow | null;
  },
  async getState(id) {
    const { data, error } = await admin.from('machine_states')
      .select('machine_id, state, pending, version, stats').eq('machine_id', id).maybeSingle();
    if (error) throw error;
    return data as StateRow | null;
  },
  async getCoins(userId) {
    const { data, error } = await admin.from('profiles').select('coins').eq('id', userId).single();
    if (error) throw error;
    return data.coins as number;
  },
  async commit(a: CommitArgs) {
    const { data, error } = await admin.rpc('commit_game', {
      p_machine: a.machineId, p_user: a.userId, p_version: a.version, p_state: a.state, p_pending: a.pending,
      p_stats: a.stats, p_coin_delta: a.coinDelta, p_log: a.log, p_require_seat: a.requireSeat,
    });
    if (error) {
      const code = ['CONFLICT', 'COINS', 'SEAT', 'NOT_FOUND'].find(c => error.message.includes(c));
      throw new GameError(code ?? 'DB', code === 'CONFLICT' ? '他の操作と競合しました。再度お試しください' : error.message);
    }
    return { coins: data as number };
  },
  async release(machineId, userId) {
    const { error } = await admin.rpc('release_seat', { p_machine: machineId, p_user: userId });
    if (error) throw error;
  },
};

const server = new GameServer(store, rng);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    // supabase-js は region 指定時に x-region 等を付けるため、要求されたヘッダーをそのまま許可する
    const reqHeaders = req.headers.get('Access-Control-Request-Headers');
    return new Response('ok', { headers: reqHeaders ? { ...cors, 'Access-Control-Allow-Headers': reqHeaders } : cors });
  }
  if (req.method !== 'POST') return json({ error: 'METHOD' }, 405);
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const userClient = createClient(URL, ANON_KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: u, error: ue } = await userClient.auth.getUser();
    if (ue || !u.user) return json({ error: 'AUTH', message: 'ログインが必要です' }, 401);
    const userId = u.user.id;
    const body = await req.json().catch(() => ({}));
    const machineId = String(body.machineId ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(machineId)) return json({ error: 'BAD_REQUEST', message: '台IDが不正です' }, 400);
    switch (body.action) {
      case 'state': return json(await server.state(userId, machineId));
      case 'lever': return json(await server.lever(userId, machineId));
      case 'settle': return json(await server.settle(userId, machineId, body.presses));
      case 'leave': await server.leave(userId, machineId); return json({ ok: true });
      default: return json({ error: 'BAD_REQUEST', message: 'unknown action' }, 400);
    }
  } catch (e) {
    if (e instanceof GameError) return json({ error: e.code, message: e.message }, 409);
    console.error(e);
    return json({ error: 'SERVER', message: 'サーバーエラーが発生しました' }, 500);
  }
});
