import { describe, it, expect } from 'vitest';
import { GameServer, GameError, emptyStats, type Store, type StateRow, type MachineRow, type CommitArgs } from '../supabase/functions/_shared/server.ts';
import { initialState, CHAIN_MODES, getModel, type MState } from '../supabase/functions/_shared/core/index.ts';

function memStore(coins = 100) {
  const m: MachineRow = { id: 'm1', number: 101, name: 'T', setting: 6, enabled: true, occupied_by: 'u1', occupied_at: new Date().toISOString() };
  const s: StateRow = { machine_id: 'm1', state: initialState(), pending: null, version: 0, stats: emptyStats() };
  const wallet: Record<string, number> = { u1: coins, u2: coins };
  const logs: unknown[] = [];
  const store: Store = {
    getMachine: async () => ({ ...m }),
    getState: async () => JSON.parse(JSON.stringify(s)),
    getCoins: async u => wallet[u],
    commit: async (a: CommitArgs) => {
      if (a.requireSeat && m.occupied_by !== a.userId) throw new GameError('SEAT');
      if (a.version !== s.version) throw new GameError('CONFLICT');
      if (wallet[a.userId] + a.coinDelta < 0) throw new GameError('COINS');
      wallet[a.userId] += a.coinDelta;
      Object.assign(s, { state: a.state, pending: a.pending, stats: a.stats, version: s.version + 1 });
      if (a.log) logs.push(a.log);
      return { coins: wallet[a.userId] };
    },
    release: async () => { m.occupied_by = null; },
  };
  return { store, m, s, wallet, logs };
}

describe('GameServer', () => {
  it('レバーでベット減算・保留作成、停止で払い出しとログ', async () => {
    const t = memStore();
    const g = new GameServer(t.store, Math.random);
    const lv = await g.lever('u1', 'm1');
    expect(t.s.pending).not.toBeNull();
    expect(lv.coins).toBe(100 - lv.decision.bet);
    // 再レバーは同じ保留を返す（抽選のやり直し不可）
    const again = await g.lever('u1', 'm1');
    expect(again.resumed).toBe(true);
    expect(again.decision).toEqual(lv.decision);
    const st = await g.settle('u1', 'm1', [{ reel: 0, pos: 3 }, { reel: 1, pos: 1 }, { reel: 2, pos: 1 }]);
    expect(t.s.pending).toBeNull();
    expect(t.wallet.u1).toBe(100 - lv.decision.bet + st.result.pay);
    expect(t.logs.length).toBe(1);
    expect(t.s.stats.games).toBe(1);
  });

  it('不正な停止データ・未着席・メダル不足を拒否', async () => {
    const t = memStore(2);
    const g = new GameServer(t.store, Math.random);
    await expect(g.settle('u1', 'm1', [{ reel: 0, pos: 0 }])).rejects.toThrow();
    await expect(g.lever('u2', 'm1')).rejects.toMatchObject({ code: 'SEAT' });
    await expect(g.lever('u1', 'm1')).rejects.toMatchObject({ code: 'COINS' });
  });

  it('長時間プレイで状態が破綻しない（10万G）', async () => {
    const t = memStore(10_000_000);
    const g = new GameServer(t.store, Math.random);
    const seen = new Set<string>();
    for (let i = 0; i < 100_000; i++) {
      const lv = await g.lever('u1', 'm1');
      const first = lv.decision.navi ?? Math.floor(Math.random() * 3);
      const order = [first, ...[0, 1, 2].filter(x => x !== first)];
      await g.settle('u1', 'm1', order.map(r => ({ reel: r, pos: Math.floor(Math.random() * 20) })));
      const s = t.s.state as unknown as MState;
      seen.add(s.mode);
      if (s.mode === 'AT' || s.mode === 'UAT') expect(s.remain).toBeGreaterThan(0);
      if (s.mode === 'NORMAL' || s.mode === 'CHG' || s.mode === 'CZ' || s.mode === 'EP') expect(s.remain).toBe(0);
      expect(s.wins).toBeLessThanOrEqual(3);
      expect(s.czLeft).toBeGreaterThanOrEqual(0);
      if (s.mode === 'NORMAL') expect(s.chainNet).toBe(0);
      if (CHAIN_MODES.includes(s.mode)) expect(s.chainNet).toBeLessThan(2400 + 15);
      expect(s.ceiling).toBeLessThanOrEqual(800);
    }
    expect(seen.has('AT')).toBe(true);
    expect(seen.has('CZ')).toBe(true);
    expect(seen.has('BTL')).toBe(true);
    expect(seen.has('CHG')).toBe(true);
    expect(t.s.stats.games).toBe(100_000);
  }, 300_000);
});

describe('機種ごとのサーバー処理', () => {
  for (const model of ['v1', 'v2', 'gun']) {
    it(`${model}: 2万ゲームで状態・コインが破綻しない`, async () => {
      const t = memStore(10_000_000);
      t.m.model = model;
      t.s.state = getModel(model).initialState() as never;
      const g = new GameServer(t.store, Math.random);
      let coins = 10_000_000;
      for (let i = 0; i < 20_000; i++) {
        const lv = await g.lever('u1', 'm1');
        coins -= lv.decision.bet;
        const first = lv.decision.navi ?? Math.floor(Math.random() * 3);
        const order = [first, ...[0, 1, 2].filter(x => x !== first)];
        const r = await g.settle('u1', 'm1', order.map(r => ({ reel: r, pos: Math.floor(Math.random() * 20) })));
        coins += r.result.pay;
        expect(r.coins).toBe(coins);
        expect(getModel(model).modeNames[t.s.state.mode]).toBeTruthy();
      }
    }, 60_000);
  }
  it('IRON SIGHT: 特殊モード（ggo）と抽選actはプレイヤーに返さない', async () => {
    const t = memStore();
    t.m.model = 'gun';
    t.s.state = getModel('gun').initialState() as unknown as MState;
    const g = new GameServer(t.store, Math.random);
    const lv = await g.lever('u1', 'm1');
    expect(lv.decision.acts.some(a => a.t === 'GGO')).toBe(false);
    expect('ggo' in (lv.state as object)).toBe(false);
    const st = await g.settle('u1', 'm1', [{ reel: 0, pos: 3 }, { reel: 1, pos: 1 }, { reel: 2, pos: 1 }]);
    expect('ggo' in (st.result.state as object)).toBe(false);
    expect((t.s.state as unknown as { ggoInit: boolean }).ggoInit).toBe(true);
    const ps = await g.state('u1', 'm1');
    expect('ggo' in (ps.state as object)).toBe(false);
  });
});
