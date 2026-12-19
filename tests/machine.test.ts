import { describe, it, expect } from 'vitest';
import {
  initialState, lever, applyStops, settle, CEILING, AT_BASE, UAT_BASE, BTL_GAMES, type MState, type Decision,
} from '../supabase/functions/_shared/core/index.ts';

const NO_WIN = [0, 0, 3]; // 何も揃わない停止位置
import { evaluate } from '../supabase/functions/_shared/core/index.ts';
const BELL = (() => { for (let a = 0; a < 21; a++) for (let b = 0; b < 21; b++) for (let c = 0; c < 21; c++) { const e = evaluate([a, b, c]); if (e.wins.length === 1 && e.wins[0] === 'BL') return [a, b, c]; } throw new Error('no bell'); })();
/** 指定した acts を持つ決定を作る（状態遷移の単体確認用） */
const dec = (st: MState, acts: Decision['acts'], role: Decision['role'] = 'NONE'): Decision =>
  ({ role, flag: null, newFlag: false, flagAt: false, freeze: false, bet: 3, mode: st.mode, navi: null, aim: null, acts });

describe('状態遷移', () => {
  it('フリーズで上位AT(ASTRAL RUSH)へ', () => {
    const d = lever(initialState(), 1, () => 0.000001);
    expect(d.freeze).toBe(true);
    const r = settle(initialState(), d, [{ reel: 0, pos: 0 }, { reel: 1, pos: 0 }, { reel: 2, pos: 0 }], () => 0.5);
    expect(r.state.mode).toBe('UAT');
    expect(r.state.remain).toBeGreaterThanOrEqual(UAT_BASE + 200);
    expect(r.events.some(e => e.t === 'FREEZE')).toBe(true);
  });
  it('天井到達でAT当選', () => {
    const st: MState = { ...initialState(), ceiling: CEILING - 1, czGoal: 600 };
    const d = lever(st, 1, () => 0.99);
    const r = applyStops(st, d, NO_WIN, () => 0.99);
    expect(r.state.mode).toBe('AT');
    expect(r.state.remain).toBeGreaterThanOrEqual(AT_BASE);
  });
  it('規定ゲーム数到達でCZ', () => {
    const st: MState = { ...initialState(), normG: 199, czGoal: 200 };
    const d = lever(st, 1, () => 0.99);
    expect(d.acts.some(a => a.t === 'CZ')).toBe(true);
    expect(applyStops(st, d, NO_WIN, () => 0.5).state.mode).toBe('CZ');
  });
  it('スターチャージで規定ゲーム数への進行が加算される', () => {
    const st: MState = { ...initialState(), mode: 'CHG', chgLeft: 8, czGoal: 600, normG: 10 };
    const r = applyStops(st, dec(st, [{ t: 'CHARGE', n: 30, big: false }]), NO_WIN, () => 0.5);
    expect(r.state.normG).toBe(41);
    expect(r.events.some(e => e.t === 'CHARGE' && e.n === 30)).toBe(true);
  });
  it('CZ中に天井到達でもAT当選（天井カウンタが800を超えない）', () => {
    const st: MState = { ...initialState(), mode: 'CZ', czLeft: 5, ceiling: CEILING - 1 };
    const d = lever(st, 1, () => 0.99);
    const r = applyStops(st, d, NO_WIN, () => 0.99);
    expect(r.state.ceiling).toBeLessThanOrEqual(CEILING);
    expect(r.state.mode === 'AT' || r.state.bonusAt).toBe(true);
  });
  it('CZ失敗時のエピソードは40G後にAT', () => {
    let st: MState = { ...initialState(), mode: 'CZ', czLeft: 1 };
    st = applyStops(st, dec(st, [{ t: 'EP' }]), NO_WIN, () => 0.5).state;
    expect(st.mode).toBe('EP');
    for (let i = 0; i < 40; i++) st = applyStops(st, dec(st, []), NO_WIN, () => 0.5).state;
    expect(st.mode).toBe('AT');
  });
  it('AT差枚が尽きると権利なしなら終了、3勝ならファイナルジャッジ', () => {
    const st: MState = { ...initialState(), mode: 'AT', remain: 2 };
    expect(applyStops(st, dec(st, []), NO_WIN, () => 0.5).state.remain).toBe(5); // ハズレは差枚が増える
    expect(applyStops(st, dec(st, []), BELL, () => 0.5).state.mode).toBe('NORMAL');
    const st2: MState = { ...st, fbRight: true, wins: 3 };
    expect(applyStops(st2, dec(st2, []), BELL, () => 0.5).state.mode).toBe('LJ');
  });
  it('シュートチャンス勝利で差枚上乗せと勝利数加算、3勝で権利獲得', () => {
    const st: MState = { ...initialState(), mode: 'BTL', btlLeft: 1, remain: 50, wins: 2 };
    const r = applyStops(st, dec(st, [{ t: 'BTL_RESULT', win: true, reward: 'COIN', n: 100 }]), NO_WIN, () => 0.5);
    expect(r.state.mode).toBe('AT');
    expect(r.state.remain).toBe(50 + 3 + 100); // 差枚: 払出0-ベット3 → +3消化分を戻す
    expect(r.state.wins).toBe(3);
    expect(r.state.fbRight).toBe(true);
    expect(r.events.some(e => e.t === 'FB_RIGHT')).toBe(true);
    void BTL_GAMES;
  });
  it('ファイナルジャッジ勝利で上位AT、上位AT差枚消化で再びジャッジ（勝率アップ）', () => {
    const st: MState = { ...initialState(), mode: 'LJ', ljLeft: 1 };
    const r = applyStops(st, dec(st, [{ t: 'LJ_RESULT', win: true, ultimate: false }]), NO_WIN, () => 0.5);
    expect(r.state.mode).toBe('UAT');
    const u: MState = { ...r.state, remain: 1 };
    const r2 = applyStops(u, dec(u, []), BELL, () => 0.5);
    expect(r2.state.mode).toBe('LJ');
    expect(r2.state.ljBoost).toBe(true);
  });
  it('上位AT中はベルが15枚', () => {
    const st: MState = { ...initialState(), mode: 'UAT', remain: 100 };
    expect(applyStops(st, dec(st, []), BELL, () => 0.5).pay).toBe(15);
  });
  it('リプレイ後は次ゲームのベットが0', () => {
    const st: MState = { ...initialState(), replay: true };
    expect(lever(st, 1, Math.random).bet).toBe(0);
  });
  it('AT中は押し順ベルでナビが出る', () => {
    const st: MState = { ...initialState(), mode: 'AT', remain: 100 };
    for (let i = 0; i < 200; i++) {
      const d = lever(st, 1, Math.random);
      if (d.role.startsWith('BELL_') && d.role !== 'BELL_CMN') { expect(d.navi).not.toBeNull(); return; }
    }
    throw new Error('push bell not drawn');
  });
});
