import { describe, it, expect } from 'vitest';
import {
  initialState, applyStops, lever, AT_BASE, UAT_BASE, CZ_GAMES, EP_GAMES, AT_CEIL, CZ_CEIL_SHORT, BULLET_MAX,
  type Decision, type MState,
} from '../supabase/functions/_shared/core/gun.ts';
import { evaluate, IRON_REELS } from '../supabase/functions/_shared/core/index.ts';

const find = (ok: (w: string[]) => boolean) => { const L = IRON_REELS.len; for (let a = 0; a < L; a++) for (let b = 0; b < L; b++) for (let c = 0; c < L; c++) { const e = evaluate([a, b, c], IRON_REELS); if (ok(e.wins)) return [a, b, c]; } throw new Error('not found'); };
const NO_WIN = find(w => w.length === 0);
const BELL = find(w => w.length === 1 && w[0] === 'BL');
const dec = (st: MState, acts: Decision['acts'], role: Decision['role'] = 'NONE', extra: Partial<Decision> = {}): Decision =>
  ({ role, tier: null, flag: null, newFlag: false, flagAt: false, freeze: false, bet: 3, mode: st.mode, navi: null, aim: null, circles: null, acts, ...extra });
const base = (p: Partial<MState>): MState => ({ ...initialState(), shortCeil: false, czGoal: 500, ...p });
const zero = () => 0;

describe('IRON SIGHT 状態遷移', () => {
  it('ロングフリーズでAT＋スナイパーアタック', () => {
    const st = base({});
    const r = applyStops(st, dec(st, [{ t: 'FREEZE' }], 'CH_S', { freeze: true }), NO_WIN, zero);
    expect(r.state.mode).toBe('SP');
    expect(r.state.spKind).toBe('SA');
    expect(r.state.remain).toBeGreaterThanOrEqual(AT_BASE);
  });
  it('AT間天井（実G1200）でAT当選', () => {
    const st = base({ sinceHit: AT_CEIL - 1 });
    const d = lever(st, 1, () => 0.99);
    expect(d.acts.some(a => a.t === 'AT_WIN')).toBe(true);
  });
  it('リセット直後はCZ間天井が256Gに短縮', () => {
    const st = { ...initialState(), czGoal: 800, czReal: CZ_CEIL_SHORT - 1 };
    const d = lever(st, 1, () => 0.99);
    expect(d.acts.some(a => a.t === 'CZ')).toBe(true);
  });
  it('液晶ゲーム数がCZ当選ゲーム数に到達でCZ（14G）', () => {
    const st = base({ czGoal: 100, lcdG: 99 });
    const d = lever(st, 1, () => 0.99);
    const r = applyStops(st, d, NO_WIN, zero);
    expect(r.state.mode).toBe('CZ');
    expect(r.state.czLeft).toBe(CZ_GAMES);
  });
  it('斜めベルで弾丸カウンター加算、7個でリセット', () => {
    const st = base({ bullets: BULLET_MAX - 1 });
    const r = applyStops(st, dec(st, [{ t: 'BULLET', full: true }], 'BELL_CMN'), BELL, zero);
    expect(r.state.bullets).toBe(0);
    const r2 = applyStops(base({ bullets: 2 }), dec(base({}), [{ t: 'BULLET', full: false }], 'BELL_CMN'), BELL, zero);
    expect(r2.state.bullets).toBe(3);
  });
  it('ガンチャージで液晶ゲーム数が加算される', () => {
    const st = base({ mode: 'CHG', chgLeft: 8, lcdG: 10 });
    const r = applyStops(st, dec(st, [{ t: 'CHARGE', n: 30 }]), NO_WIN, zero);
    expect(r.state.lcdG).toBe(41);
  });
  it('CZ最終ゲームで勝利ならAT、失敗＋エピソードなら40G後AT', () => {
    const st = base({ mode: 'CZ', czLeft: 1 });
    expect(applyStops(st, dec(st, [{ t: 'CZ_RESULT', win: true, rev: false }]), NO_WIN, zero).state.mode).toBe('AT');
    const ep = applyStops(st, dec(st, [{ t: 'CZ_RESULT', win: false, rev: false }, { t: 'EP' }]), NO_WIN, zero).state;
    expect(ep.mode).toBe('EP'); expect(ep.epLeft).toBe(EP_GAMES);
    const st2 = { ...ep, epLeft: 1 };
    expect(applyStops(st2, dec(st2, []), NO_WIN, zero).state.mode).toBe('AT');
  });
  it('AT差枚が尽きるとラストチャンス、失敗かつ継続なしで終了→引き戻し区間', () => {
    const st = base({ mode: 'AT', remain: 2, chainGot: 100 });
    const r = applyStops(st, dec(st, [], 'BELL_1'), BELL, zero);
    expect(r.state.mode).toBe('LAC');
    const l = { ...r.state, lacLeft: 1 };
    const e = applyStops(l, dec(l, []), NO_WIN, () => 0.99).state;
    expect(e.mode).toBe('NORMAL');
    expect(e.pullback).toBe(50);
  });
  it('ターゲットチャンス3勝で上位CZ権利、差枚尽きたら上位CZへ', () => {
    const st = base({ mode: 'SC', scLeft: 1, remain: 1, wins: 2 });
    const r = applyStops(st, dec(st, [{ t: 'SC_RESULT', win: true, reward: 'COIN', n: 20 }]), NO_WIN, zero);
    expect(r.state.wins).toBe(3);
    expect(r.state.pbRight).toBe(true);
    expect(r.state.remain).toBe(1 + 3 + 20);
    const a = { ...r.state, remain: 1 };
    expect(applyStops(a, dec(a, [], 'BELL_1'), BELL, zero).state.mode).toBe('PB');
  });
  it('上位CZ勝利で特化→上位AT、上位AT差枚消化で再び上位CZ', () => {
    const st = base({ mode: 'PB', pbLeft: 1 });
    const sp = applyStops(st, dec(st, [{ t: 'PB_RESULT', win: true, kind: 'UNB' }]), NO_WIN, zero).state;
    expect(sp.mode).toBe('SP'); expect(sp.spAfter).toBe('UATNEW');
    const end = { ...sp, spLeft: 1 };
    const u = applyStops(end, dec(end, []), NO_WIN, zero).state;
    expect(u.mode).toBe('UAT'); expect(u.remain).toBeGreaterThanOrEqual(UAT_BASE);
    const u2 = { ...u, remain: 1 };
    expect(applyStops(u2, dec(u2, [], 'BELL_1'), BELL, zero).state.mode).toBe('PB');
  });
  it('上位AT中のベルは15枚', () => {
    const st = base({ mode: 'UAT', remain: 100 });
    expect(applyStops(st, dec(st, [], 'BELL_1'), BELL, zero).pay).toBe(15);
  });
  it('サークルは上・中段6マスのみ、プレミアムマス(左上)は6個時のみ', () => {
    for (let i = 0; i < 300; i++) {
      const st = base({ mode: 'SC', scLeft: 3, remain: 50 });
      const d = lever(st, 6, Math.random);
      if (!d.circles) continue;
      for (const c of d.circles.cells) expect(c).toBeGreaterThanOrEqual(0), expect(c).toBeLessThan(6);
      if (d.circles.cells.length < 6) expect(d.circles.cells).not.toContain(0);
      for (const h of d.circles.hits) expect(d.circles.cells).toContain(h);
    }
  });
});

describe('IRON SIGHT CZ前半のサークル', () => {
  it('前半は毎ゲーム2〜6個出現し、中リール中段(セル3)を必ず含む。後半(ジャッジ)は出ない', () => {
    let seed = 1; const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 2000; i++) {
      const left = 1 + (i % CZ_GAMES);
      const d = lever(base({ mode: 'CZ', czLeft: left }), 1, rng);
      if (left > CZ_GAMES - 10) {
        expect(d.circles).not.toBeNull();
        expect(d.circles!.cells).toContain(3);
        expect(d.circles!.cells.length).toBeGreaterThanOrEqual(2);
        expect(d.circles!.cells.length).toBeLessThanOrEqual(6);
        for (const h of [...d.circles!.hits, ...d.circles!.sevens]) expect(d.circles!.cells).toContain(h);
      } else expect(d.circles).toBeNull();
    }
  });
});
