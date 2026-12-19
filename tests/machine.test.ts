import { describe, it, expect } from 'vitest';
import { initialState, lever, applyStops, settle, CEILING, type MState } from '../supabase/functions/_shared/core/index.ts';

describe('状態遷移', () => {
  it('フリーズで上位AT(ASTRAL RUSH)へ', () => {
    const d = lever(initialState(), 1, () => 0.000001);
    expect(d.freeze).toBe(true);
    const r = settle(initialState(), d, [{ reel: 0, pos: 0 }, { reel: 1, pos: 0 }, { reel: 2, pos: 0 }], () => 0.5);
    expect(r.state.mode).toBe('UAT');
    expect(r.state.atGames).toBeGreaterThanOrEqual(100);
    expect(r.events.some(e => e.t === 'FREEZE')).toBe(true);
  });
  it('天井到達でAT当選', () => {
    const st: MState = { ...initialState(), ceiling: CEILING - 1 };
    const d = lever(st, 1, () => 0.99);
    const r = applyStops(st, d, [10, 10, 10], () => 0.99);
    expect(r.state.mode === 'AT' || r.state.mode === 'OD').toBe(true);
    expect(r.events.some(e => e.t === 'AT_START')).toBe(true);
  });
  it('CZ中に天井到達でもAT当選（天井カウンタが800を超えない）', () => {
    const st: MState = { ...initialState(), mode: 'CZ', czLeft: 5, ceiling: CEILING - 1 };
    const d = lever(st, 1, () => 0.99);
    const r = applyStops(st, d, [10, 10, 10], () => 0.99);
    expect(r.state.ceiling).toBeLessThanOrEqual(CEILING);
    expect(r.state.mode === 'AT' || r.state.mode === 'OD' || r.state.bonusAt).toBe(true);
  });
  it('リプレイ後は次ゲームのベットが0', () => {
    const st: MState = { ...initialState(), replay: true };
    expect(lever(st, 1, Math.random).bet).toBe(0);
  });
  it('AT中は押し順ベルでナビが出る', () => {
    const st: MState = { ...initialState(), mode: 'AT', atGames: 50 };
    for (let i = 0; i < 200; i++) {
      const d = lever(st, 1, Math.random);
      if (d.role.startsWith('BELL_') && d.role !== 'BELL_CMN') { expect(d.navi).not.toBeNull(); return; }
    }
    throw new Error('push bell not drawn');
  });
});
