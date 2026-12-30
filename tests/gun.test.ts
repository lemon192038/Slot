import { describe, it, expect } from 'vitest';
import {
  initialState, applyStops, lever, AIM_HIT, AIM_SEVEN, AIM_AVOID, AIM_AVOID_NAVI, AIM_FREE_BELL, SC_COIN_PER, SC_MIN_COIN, SC_FREQ, PB_NEED, AT_BASE, UAT_BASE, CZ_GAMES, EP_GAMES, AT_CEIL, CZ_CEIL_SHORT, BULLET_MAX,
  THE_END_HOLES, BLADE_CEIL, drawGoal, type Decision, type MState,
} from '../supabase/functions/_shared/core/gun.ts';
import { evaluate, resolveStops, circleResult, targetsFor, PUSH_BELL, IRON_REELS, decideStop, targetsAt } from '../supabase/functions/_shared/core/index.ts';

const find = (ok: (w: string[]) => boolean) => { const L = IRON_REELS.len; for (let a = 0; a < L; a++) for (let b = 0; b < L; b++) for (let c = 0; c < L; c++) { const e = evaluate([a, b, c], IRON_REELS); if (ok(e.wins)) return [a, b, c]; } throw new Error('not found'); };
const NO_WIN = find(w => w.length === 0);
const BELL = find(w => w.length === 1 && w[0] === 'BL');
const RP = (() => { const L = IRON_REELS.len; for (let a = 0; a < L; a++) for (let b = 0; b < L; b++) for (let c = 0; c < L; c++) { const e = evaluate([a, b, c], IRON_REELS); if (e.replay && e.pay === 0) return [a, b, c]; } throw new Error('no replay'); })();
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
    const r = applyStops(st, d, NO_WIN, () => 0.99);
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
    expect(r.state.remain).toBe(1 + 20);           // ターゲットチャンス中は差枚を消化しない
    const a = { ...r.state, remain: 1 };
    expect(applyStops(a, dec(a, [], 'BELL_1'), BELL, zero).state.mode).toBe('PB');
  });
  it('ジャッジGの勝敗は実際のサークル着地で決まる（レバー時は下限のみ）', () => {
    const L = IRON_REELS.len;
    // ハズレ目のうち、あるマスにバレットが止まっている停止形と、そのマスにバレット/7が無い停止形
    let hitStops: number[] = [], cell = -1;
    for (let a = 0; a < L && cell < 0; a++) for (let b = 0; b < L && cell < 0; b++) for (let c = 0; c < L && cell < 0; c++) {
      if (evaluate([a, b, c], IRON_REELS).wins.length) continue;
      const r = circleResult([a, b, c], [0, 1, 2, 3, 4, 5], IRON_REELS);
      if (r.hits.length && !r.sevens.length) { hitStops = [a, b, c]; cell = r.hits[0]; }
    }
    let miss: number[] = [];
    for (let a = 0; a < L && !miss.length; a++) for (let b = 0; b < L && !miss.length; b++) for (let c = 0; c < L && !miss.length; c++) {
      if (evaluate([a, b, c], IRON_REELS).wins.length) continue;
      const r = circleResult([a, b, c], [cell], IRON_REELS);
      if (!r.hits.length && !r.sevens.length) miss = [a, b, c];
    }
    const st = base({ mode: 'SC', scLeft: 1, remain: 100, wins: 0 });
    const circles = { cells: [cell], hits: [cell], sevens: [], red: false };
    const act = { t: 'SC_RESULT' as const, win: false, reward: 'COIN' as const, n: 30, u: 0.3001, b: 0.3, rs: 'NB' as const };
    const won = applyStops(st, dec(st, [act], 'NONE', { circles }), hitStops, zero);
    expect(won.events.find(e => e.t === 'SC_END')).toMatchObject({ win: true, n: 30 });
    const lost = applyStops(st, dec(st, [act], 'NONE', { circles }), miss, zero);
    expect(lost.events.find(e => e.t === 'SC_END')).toMatchObject({ win: false });
  });
  it('レバー時の win が真なら着地に関係なく勝ち（演出の先告知は嘘にならない）', () => {
    for (let i = 0; i < 300; i++) {
      const st = base({ mode: 'SC', scLeft: 1, remain: 100, scPts: Math.floor(Math.random() * 200) });
      const d = lever(st, 1, Math.random);
      const r0 = d.acts.find(a => a.t === 'SC_RESULT') as { win: boolean } | undefined;
      if (!r0?.win) continue;
      const r = applyStops(st, d, NO_WIN, Math.random);
      expect(r.events.find(e => e.t === 'SC_END')).toMatchObject({ win: true });
    }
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
  it('前半は毎ゲーム2〜6個出現し、中リール中段(セル3)を優先して含む。後半(ジャッジ)は出ない', () => {
    let seed = 1; const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 2000; i++) {
      const left = 1 + (i % CZ_GAMES);
      const d = lever(base({ mode: 'CZ', czLeft: left }), 1, rng);
      if (d.freeze) continue;   // ロングフリーズはAT直行（サークルなし）
      if (left > CZ_GAMES - 10) {
        expect(d.circles).not.toBeNull();
        if (AIM_AVOID[d.role].includes(3) || d.circles!.hits.includes(3)) expect(d.circles!.cells).toContain(3);
        expect(d.circles!.cells.length).toBeGreaterThanOrEqual(1);
        expect(d.circles!.cells.length).toBeLessThanOrEqual(6);
        for (const h of [...d.circles!.hits, ...d.circles!.sevens]) expect(d.circles!.cells).toContain(h);
      } else expect(d.circles).toBeNull();
    }
  });
});

describe('IRON SIGHT サークル命中は停止形で決まる', () => {
  const ROLES = ['RP', 'BELL_1', 'BELL_2', 'BELL_3', 'BELL_CMN', 'CH_W', 'CH_S', 'CR', 'CHANCE', 'NONE'] as const;
  const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  it('役ごとの狙えるマス表(AIM_HIT/AIM_SEVEN)は押し位置・押し順によらず85%以上で止められる', () => {
    for (const [table, kind] of [[AIM_HIT, 'hit'], [AIM_SEVEN, 'seven']] as const) {
      for (const role of ROLES) for (const cell of table[role]) {
        let ok = 0, n = 0;
        for (const o of ORDERS) for (let a = 0; a < 20; a += 2) for (let b = 0; b < 20; b += 3) for (let c = 0; c < 20; c += 3) {
          const p = [a, b, c];
          const aim = { cells: [cell], hits: kind === 'hit' ? [cell] : [], sevens: kind === 'seven' ? [cell] : [] };
          const r = circleResult(resolveStops(role, null, o.map(x => ({ reel: x, pos: p[x] })), IRON_REELS, aim), [cell], IRON_REELS);
          ok += kind === 'hit' ? r.hits.length : r.sevens.length; n++;
        }
        expect(ok / n, `${kind} ${role} cell${cell}`).toBeGreaterThanOrEqual(0.85);
      }
    }
  }, 60000);
  it('外せるマス表(AIM_AVOID)のマスには、狙って外せば90%以上バレット/7が止まらない', () => {
    const check = (role: typeof ROLES[number], cells: number[], orders: number[][]) => {
      for (const cell of cells) {
        let bad = 0, n = 0;
        for (const o of orders) for (let a = 0; a < 20; a += 2) for (let b = 0; b < 20; b += 3) for (let c = 0; c < 20; c += 3) {
          const p = [a, b, c];
          const r = circleResult(resolveStops(role, null, o.map(x => ({ reel: x, pos: p[x] })), IRON_REELS, { cells: [cell], hits: [], sevens: [] }), [cell], IRON_REELS);
          bad += r.hits.length + r.sevens.length; n++;
        }
        expect(bad / n, `avoid ${role} cell${cell}`).toBeLessThanOrEqual(0.1);
      }
    };
    for (const role of ROLES) check(role, AIM_AVOID[role], ORDERS);
    for (const [role, cells] of Object.entries(AIM_AVOID_NAVI)) check(role as typeof ROLES[number], cells!, ORDERS.filter(o => o[0] === PUSH_BELL[role as 'BELL_1']));
  }, 60000);
  it('サークル制御を入れても成立していない役は揃わず、リプレイ・押し順正解ベルは必ず揃う（全押し位置・全押し順）', () => {
    const aim = { cells: [2, 3, 4, 5], hits: [3, 5], sevens: [2] };
    for (const role of ROLES) for (const o of ORDERS) for (let a = 0; a < 20; a++) for (let b = 0; b < 20; b += 2) for (let c = 0; c < 20; c += 2) {
      const pr = o.map(x => ({ reel: x, pos: [a, b, c][x] }));
      const w = evaluate(resolveStops(role, null, pr, IRON_REELS, aim), IRON_REELS).wins;
      const allowed = targetsFor(role, null, o[0]);
      for (const x of w) expect(allowed, `${role} ${o} ${a},${b},${c}`).toContain(x);
      if (role === 'RP') expect(w).toContain('RP');
      if (role === 'BELL_CMN' || PUSH_BELL[role] === o[0]) expect(w).toContain('BL');
    }
  }, 60000);
  it('精算の命中(CIRCLES)と弾痕は実際の停止形から求める', () => {
    const st = base({ mode: 'CZ', czLeft: CZ_GAMES });
    const circles = { cells: [3, 5], hits: [3, 5], sevens: [] };
    const d = dec(st, [], 'NONE', { circles });
    const L = IRON_REELS.len;
    for (let b = 0; b < L; b++) for (let c = 0; c < L; c++) {
      const stops = [0, b, c];
      const r = applyStops(st, d, stops, zero);
      const real = circleResult(stops, circles.cells, IRON_REELS);
      // 抽選で許可していない7はバレット1発分の命中として数える
      const hits = [...real.hits, ...real.sevens];
      expect(r.events.find(e => e.t === 'CIRCLES')).toEqual({ t: 'CIRCLES', hits, sevens: [] });
      expect(r.state.czPts).toBe(st.czPts + hits.length * 30);
      expect(r.state.czHoles).toBe(hits.length);
    }
  });
  it('サークルの位置は個数で固定（1=中中段 → +右中段 → +中上段 → +右上段 → +左中段 → +左上段）', () => {
    const exp = [[3], [3, 5], [3, 5, 2], [3, 5, 2, 4], [3, 5, 2, 4, 1], [3, 5, 2, 4, 1, 0]];
    for (let i = 0; i < 4000; i++) {
      const mode = (['CZ', 'SC', 'PB', 'SP'] as const)[i % 4];
      const d = lever(base({ mode, czLeft: CZ_GAMES, scLeft: 1 + (i % 5), scCircles: i % 7, pbLeft: 1 + (i % 3), spKind: 'NB', spLeft: 5, remain: 100 }), 1, Math.random);
      if (!d.circles || d.circles.cells.length === 0 || d.circles.sym) continue;
      expect(d.circles.cells).toEqual(exp[d.circles.cells.length - 1]);
    }
  });
  it('抽選で選ぶ命中マスは役ごとの狙えるマスに限られる', () => {
    let seed = 7; const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 3000; i++) {
      const mode = (['CZ', 'SC', 'PB', 'CHG'] as const)[i % 4];
      const d = lever(base({ mode, czLeft: CZ_GAMES, scLeft: 3, pbLeft: 3, chgLeft: 5, remain: 100 }), 1, rng);
      if (!d.circles) continue;
      const fb = d.order?.length === 0;
      for (const h of d.circles.hits) expect(fb ? AIM_FREE_BELL.hit : AIM_HIT[d.role]).toContain(h);
      for (const s of d.circles.sevens) expect(fb ? AIM_FREE_BELL.seven : AIM_SEVEN[d.role]).toContain(s);
    }
  });
});

describe('IRON SIGHT 目押し・ナビ', () => {
  const L = IRON_REELS.len;
  const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  it('サークルへの引き込みは押し位置から2コマ以内（目押しが必要）。4コマ許容なら必ず止まる', () => {
    const rate = (tol: number) => {
      let ok = 0, n = 0;
      for (let a = 0; a < L; a += 3) for (let b = 0; b < L; b++) for (let c = 0; c < L; c += 3) {
        const aim = { cells: [3], hits: [3], sevens: [], tol };
        const st = resolveStops('NONE', null, [{ reel: 0, pos: a }, { reel: 1, pos: b }, { reel: 2, pos: c }], IRON_REELS, aim);
        ok += circleResult(st, [3], IRON_REELS).hits.length; n++;
      }
      return ok / n;
    };
    const t2 = rate(2), t4 = rate(4);
    expect(t4).toBeGreaterThanOrEqual(0.95);
    expect(t2).toBeGreaterThan(0.4);
    expect(t2).toBeLessThan(0.8);
  }, 60000);
  it('色目押しナビ: 指定図柄を範囲内で狙えば中・右中段に止まりベルも揃う。適当押しではほぼ止まらない', () => {
    const aim = { cells: [3, 5], hits: [], sevens: [3, 5], tol: 4, sym: 'W7', pre: [[0, 'BL']] as [number, string][] };
    const w7 = (r: number) => IRON_REELS.strips[r].indexOf('W7');
    let good = 0, n = 0, rnd = 0, rn = 0;
    for (let a = 0; a < L; a++) for (let k1 = 0; k1 <= 3; k1++) for (let k2 = 0; k2 <= 3; k2++) {
      const pr = [{ reel: 0, pos: a }, { reel: 1, pos: (w7(1) + k1) % L }, { reel: 2, pos: (w7(2) + k2) % L }];
      const st = resolveStops('BELL_CMN', null, pr, IRON_REELS, aim);
      const r = circleResult(st, [3, 5], IRON_REELS, 'W7');
      if (r.sevens.length === 2 && evaluate(st, IRON_REELS).wins.includes('BL')) good++;
      n++;
    }
    for (let a = 0; a < L; a += 2) for (let b = 0; b < L; b++) for (let c = 0; c < L; c++) {
      const st = resolveStops('BELL_CMN', null, [{ reel: 0, pos: a }, { reel: 1, pos: b }, { reel: 2, pos: c }], IRON_REELS, aim);
      if (circleResult(st, [3, 5], IRON_REELS, 'W7').sevens.length === 2) rnd++;
      expect(evaluate(st, IRON_REELS).wins).toContain('BL');
      rn++;
    }
    expect(good / n).toBeGreaterThanOrEqual(0.9);
    expect(rnd / rn).toBeLessThan(0.1);
  }, 60000);
  it('変則押しナビ: ナビ通りの押し順のときだけベルが揃い、成立していない役は揃わない（全押し位置）', () => {
    for (const role of ['BELL_1', 'BELL_2', 'BELL_3'] as const) {
      for (const order of ORDERS.filter(o => o[0] === PUSH_BELL[role])) for (const o of ORDERS) {
        for (let a = 0; a < L; a += 2) for (let b = 0; b < L; b += 2) for (let c = 0; c < L; c += 2) {
          const p = [a, b, c];
          const w = evaluate(resolveStops(role, null, o.map(x => ({ reel: x, pos: p[x] })), IRON_REELS, null, order), IRON_REELS).wins;
          const ok = o.every((x, k) => x === order[k]);
          if (ok) expect(w, `${role} ${order} ${o}`).toContain('BL'); else expect(w, `${role} ${order} ${o}`).not.toContain('BL');
          for (const x of w) expect(['BL']).toContain(x);
        }
      }
    }
  }, 120000);
  it('バレットサークルのゲームは押し順ナビなし（押し順自由）: 押し順ベルもどの押し順でも揃う（全押し位置）', () => {
    for (const role of ['BELL_1', 'BELL_2', 'BELL_3'] as const) for (const o of ORDERS) {
      for (let a = 0; a < L; a++) for (let b = 0; b < L; b += 2) for (let c = 0; c < L; c += 2) {
        const p = [a, b, c];
        const w = evaluate(resolveStops(role, null, o.map(x => ({ reel: x, pos: p[x] })), IRON_REELS, { cells: [2, 3, 4, 5], hits: [3, 5], sevens: [] }, []), IRON_REELS).wins;
        expect(w, `${role} ${o} ${p}`).toContain('BL');
        for (const x of w) expect(['BL']).toContain(x);
      }
    }
    let seen = 0;
    for (let i = 0; i < 3000; i++) {
      const d = lever(base({ mode: 'SP', spKind: 'NB', spLeft: 5, remain: 100 }), 1, Math.random);
      if (d.circles && PUSH_BELL[d.role] !== undefined) { seen++; expect(d.navi).toBeNull(); expect(d.order).toEqual([]); }
    }
    expect(seen).toBeGreaterThan(0);
  }, 120000);
  it('押し順自由ゲームの表(AIM_FREE_BELL): 命中マスは60%以上・7マスは85%以上で止められ、外せるマスは90%以上外れる（全押し順）', () => {
    for (const role of ['BELL_1', 'BELL_2', 'BELL_3'] as const) {
      for (const [cells, kind, min] of [[AIM_FREE_BELL.hit, 'hit', 0.6], [AIM_FREE_BELL.seven, 'seven', 0.85]] as const) for (const cell of cells) {
        let ok = 0, n = 0;
        for (const o of ORDERS) for (let a = 0; a < 20; a += 2) for (let b = 0; b < 20; b += 3) for (let c = 0; c < 20; c += 3) {
          const p = [a, b, c];
          const aim = { cells: [cell], hits: kind === 'hit' ? [cell] : [], sevens: kind === 'seven' ? [cell] : [] };
          const r = circleResult(resolveStops(role, null, o.map(x => ({ reel: x, pos: p[x] })), IRON_REELS, aim, []), [cell], IRON_REELS);
          ok += kind === 'hit' ? r.hits.length : r.sevens.length; n++;
        }
        expect(ok / n, `${kind} ${role} cell${cell}`).toBeGreaterThanOrEqual(min);
      }
      for (const cell of AIM_FREE_BELL.avoid) {
        let bad = 0, n = 0;
        for (const o of ORDERS) for (let a = 0; a < 20; a += 2) for (let b = 0; b < 20; b += 3) for (let c = 0; c < 20; c += 3) {
          const p = [a, b, c];
          const r = circleResult(resolveStops(role, null, o.map(x => ({ reel: x, pos: p[x] })), IRON_REELS, { cells: [cell], hits: [], sevens: [] }, []), [cell], IRON_REELS);
          bad += r.hits.length + r.sevens.length; n++;
        }
        expect(bad / n, `avoid ${role} cell${cell}`).toBeLessThanOrEqual(0.1);
      }
    }
  }, 120000);
  it('AT中の押し順ナビは第1停止が役と一致する6通りの押し順', () => {
    for (let i = 0; i < 500; i++) {
      const d = lever(base({ mode: 'AT', remain: 100 }), 1, Math.random);
      if (d.navi === null) { expect(d.order ?? null).toBeNull(); continue; }
      expect(d.order![0]).toBe(d.navi);
      expect([...d.order!].sort()).toEqual([0, 1, 2]);
    }
  });
  it('通常時の変則押し（左以外から）でもペナルティなし: 抽選は有効', () => {
    const st = base({});
    const d = dec(st, [{ t: 'CHG' }, { t: 'HIGH' }], 'CH_W');
    for (const first of [0, 1, 2]) {
      const r = applyStops(st, d, NO_WIN, () => 0.99, 1, first);
      expect(r.state.mode).toBe('CHG');
      expect(r.events.some(e => (e as { t: string }).t === 'PENALTY')).toBe(false);
    }
  });
  it('CZ: 弾痕10個でTHE END（勝利確定・前半+5G）', () => {
    const st = base({ mode: 'CZ', czLeft: CZ_GAMES - 2, czHoles: THE_END_HOLES - 1 });
    const circles = { cells: [3], hits: [3], sevens: [] };
    let stops: number[] | null = null;
    for (let b = 0; b < L && !stops; b++) if (circleResult([0, b, 0], [3], IRON_REELS).hits.length && !evaluate([0, b, 0], IRON_REELS).wins.length) stops = [0, b, 0];
    const r = applyStops(st, dec(st, [], 'NONE', { circles }), stops!, () => 0.99);
    expect(r.events.some(e => e.t === 'THE_END')).toBe(true);
    expect(r.state.czWin).toBe(true);
    expect(r.state.czLeft).toBe(CZ_GAMES - 3 + 5);
  });
  it('ターゲットチャンス: ATの効果なし（ハズレ固定・払い出し/差枚消化なし）、サークルとジャッジは目押しのみで決まる', () => {
    const L = IRON_REELS.len;
    // 中リール中段(セル3)にバレットが止まるハズレ目と、止まらないハズレ目
    let hit: number[] = [], miss: number[] = [];
    for (let a = 0; a < L; a++) for (let b = 0; b < L; b++) for (let c = 0; c < L; c++) {
      if (evaluate([a, b, c], IRON_REELS).wins.length) continue;
      const r = circleResult([a, b, c], [3], IRON_REELS);
      if (!hit.length && r.hits.length && !r.sevens.length) hit = [a, b, c];
      if (!miss.length && !r.hits.length && !r.sevens.length) miss = [a, b, c];
    }
    for (let i = 0; i < 400; i++) {
      const d = lever(base({ mode: 'SC', scLeft: 2 + (i % 4), scCircles: i % 5, remain: 100, ggoInit: true }), 1, Math.random);
      expect(d.role).toBe('NONE');
      expect(d.navi).toBeNull();
      expect(d.circles?.cells).toEqual([3]);
      expect(d.acts.some(a => a.t === 'ADD' || a.t === 'SC_RESULT')).toBe(false);
    }
    let st = base({ mode: 'SC', scLeft: 5, remain: 100 });
    const d1 = lever(st, 1, Math.random);
    const s1 = applyStops(st, d1, hit, zero).state;
    expect(s1.scCircles).toBe(1);
    expect(s1.remain).toBe(100);                 // 差枚は減らない
    const s2 = applyStops(s1, lever(s1, 1, Math.random), miss, zero).state;
    expect(s2.scCircles).toBe(1);
    // ジャッジG: 1+獲得数のサークル。1発でも止めれば勝ち（命中数×SC_COIN_PER）、0なら負け
    st = { ...s2, scLeft: 1 };
    const j = lever(st, 1, Math.random);
    expect(j.circles?.cells.length).toBe(2);
    const r0 = j.acts.find(a => a.t === 'SC_RESULT') as { win: boolean; skill?: boolean };
    expect(r0).toMatchObject({ win: false, skill: true });
    const won = applyStops(st, j, hit, zero);
    const real = circleResult(hit, j.circles!.cells, IRON_REELS);
    expect(won.events.find(e => e.t === 'SC_END')).toMatchObject({ win: true, reward: 'COIN', n: SC_MIN_COIN + (real.hits.length + real.sevens.length - 1) * SC_COIN_PER });
    const lost = applyStops(st, j, miss, zero);
    expect(lost.events.find(e => e.t === 'SC_END')).toMatchObject({ win: false });
  });
  it('ファントムバトル: ATの効果なし、サークル獲得とジャッジは目押しのみ（命中PB_NEED発以上で勝利）', () => {
    const L = IRON_REELS.len;
    const pos: number[][] = [];
    for (let a = 0; a < L; a++) for (let b = 0; b < L; b++) for (let c = 0; c < L; c++) if (!evaluate([a, b, c], IRON_REELS).wins.length) pos.push([a, b, c]);
    for (let i = 0; i < 300; i++) {
      const d = lever(base({ mode: 'PB', pbLeft: 2 + (i % 4), pbCircles: i % 4, remain: 0 }), 1, Math.random);
      expect(d.role).toBe('NONE');
      expect(d.circles?.cells).toEqual([3]);
      expect(d.acts.some(a => a.t === 'ADD' || a.t === 'PB_RESULT')).toBe(false);
    }
    const hit = pos.find(p => { const r = circleResult(p, [3], IRON_REELS); return r.hits.length && !r.sevens.length; })!;
    let st = base({ mode: 'PB', pbLeft: 5, pbCircles: 0, remain: 0 });
    const s1 = applyStops(st, lever(st, 1, Math.random), hit, zero);
    expect(s1.state.pbCircles).toBe(1);
    expect(s1.pay).toBe(0);
    // ジャッジ: 2+獲得数のサークル。命中数で勝敗が決まる
    st = { ...s1.state, pbLeft: 1, pbCircles: 2, ultima: false };
    const j = lever(st, 1, Math.random);
    expect(j.circles?.cells.length).toBe(4);
    const r0 = j.acts.find(a => a.t === 'PB_RESULT') as { win: boolean; skill?: boolean; need?: number };
    expect(r0).toMatchObject({ win: false, skill: true, need: PB_NEED });
    for (const p of pos.slice(0, 4000)) {
      const real = circleResult(p, j.circles!.cells, IRON_REELS);
      const got = real.hits.length + real.sevens.length;                           // 許可外の7はバレット1発扱い
      const sev = real.sevens.filter(c => j.circles!.sevens.includes(c)).length;   // 赤サークルの7は即勝利
      const end = applyStops(st, j, p, zero).events.find(e => e.t === 'PB_END') as { win: boolean };
      expect(end.win).toBe(got >= PB_NEED || sev > 0);
    }
  });
  it('左リール上段の緑7は命中チャンスのあるゲームでだけ（目押しで）止まる', () => {
    const g7at = [7, 8].map(p => (p + 1) % L);  // 上段に緑7が来る中段位置
    const aim = (g7: boolean) => ({ cells: [3, 5], hits: g7 ? [3] : [], sevens: [], tol: 2, g7 });
    let on = 0, off = 0;
    for (const press of [...g7at, ...g7at.map(p => p + 1)]) for (let b = 0; b < L; b += 4) {
      const pos = decideStop(0, press % L, [null, null, null], targetsAt('NONE', null, [0]), IRON_REELS, aim(true));
      if (IRON_REELS.windows[0][pos][0] === 'G7') on++;
      const pos2 = decideStop(0, press % L, [null, null, null], targetsAt('NONE', null, [0]), IRON_REELS, aim(false));
      if (IRON_REELS.windows[0][pos2][0] === 'G7') off++;
    }
    expect(on).toBeGreaterThan(0);
    expect(off).toBe(0);
  });
});

describe('IRON SIGHT 特殊モード（GGO相当）', () => {
  it('設定変更後の初回レバーで特殊モード抽選、精算で反映', () => {
    const st = { ...initialState() };
    const d = lever(st, 1, () => 0.001);   // 最小乱数 → ブレード
    const g = d.acts.find(a => a.t === 'GGO') as { mode: string } | undefined;
    expect(g?.mode).toBe('BLADE');
    const r = applyStops(st, d, NO_WIN, () => 0.99);
    expect(r.state.ggoInit).toBe(true);
    expect(r.state.ggo).toBe('BLADE');
    expect(lever(r.state, 1, Math.random).acts.some(a => a.t === 'GGO')).toBe(false);
  });
  it('ブレード: 液晶ゲーム数の天井が500G', () => {
    for (let i = 0; i < 300; i++) expect(drawGoal(Math.random, 0, true).goal).toBeLessThanOrEqual(BLADE_CEIL);
    const st = base({ ggo: 'BLADE', ggoInit: true, czGoal: 800, lcdG: BLADE_CEIL - 1 });
    expect(lever(st, 1, () => 0.99).acts.some(a => a.t === 'CZ')).toBe(true);
  });
  it('チャーム: CZ当選の一部がAT直撃に変換', () => {
    let at = 0;
    for (let i = 0; i < 400; i++) {
      const st = base({ ggo: 'CHARM', ggoInit: true, czGoal: 100, lcdG: 99 });
      const d = lever(st, 1, Math.random);
      if (d.acts.some(a => a.t === 'AT_WIN' && a.why === 'チャーム直撃')) at++;
    }
    expect(at).toBeGreaterThan(120); expect(at).toBeLessThan(280);
  });
  it('スナイプ: AT中は常に高確（弱レア役でターゲットチャンス 50%×SC_FREQ）', () => {
    let sc = 0, n = 0;
    for (let i = 0; i < 40000; i++) {
      const st = base({ mode: 'AT', remain: 100, scAt: 999, ggo: 'SNIPE', ggoInit: true });
      const d = lever(st, 1, Math.random);
      if (!['CH_W', 'CR'].includes(d.role)) continue;
      n++; if (d.acts.some(a => a.t === 'SC')) sc++;
    }
    expect(sc / n).toBeGreaterThan(0.5 * SC_FREQ - 0.06);   // 高確でない時（10.2%×SC_FREQ）より明らかに高い
  });
  it('リーパー: AT中1戦目は強敵、勝てば上位CZ権利', () => {
    const st = base({ mode: 'AT', remain: 100, ggo: 'REAPER', ggoInit: true });
    const s1 = applyStops(st, dec(st, [{ t: 'SC', why: 'レア役' }]), NO_WIN, () => 0.99);
    expect(s1.events.some(e => e.t === 'BOSS')).toBe(true);
    const j = { ...s1.state, scLeft: 1 };
    const w = applyStops(j, dec(j, [{ t: 'SC_RESULT', win: true, reward: 'COIN', n: 100 }]), NO_WIN, () => 0.99);
    expect(w.state.pbRight).toBe(true);
    // 2戦目は通常
    const s2 = applyStops({ ...w.state, mode: 'AT' }, dec({ ...w.state, mode: 'AT' }, [{ t: 'SC', why: 'レア役' }]), NO_WIN, () => 0.99);
    expect(s2.events.some(e => e.t === 'BOSS')).toBe(false);
  });
  it('CZ失敗時の一部で示唆アイテム（赤は表示モード濃厚）', () => {
    let items = 0;
    for (let i = 0; i < 500; i++) {
      const st = base({ mode: 'CZ', czLeft: 1, ggo: 'SNIPE', ggoInit: true });
      const r = applyStops(st, dec(st, [{ t: 'CZ_RESULT', win: false, rev: false }]), NO_WIN, Math.random);
      const it = r.events.find(e => e.t === 'ITEM') as { kind: string; color: string } | undefined;
      if (!it) continue;
      items++;
      if (it.color === 'red') expect(['SNIPE', 'ALL']).toContain(it.kind);
    }
    expect(items).toBeGreaterThan(50);
    for (let i = 0; i < 500; i++) {
      const st = base({ mode: 'CZ', czLeft: 1, ggoInit: true });
      const r = applyStops(st, dec(st, [{ t: 'CZ_RESULT', win: false, rev: false }]), NO_WIN, Math.random);
      const it = r.events.find(e => e.t === 'ITEM') as { color: string } | undefined;
      if (it) expect(it.color).not.toBe('red');
    }
  });
});

describe('IRON SIGHT 差枚計算（リプレイ）', () => {
  it('AT中: リプレイ成立Gも連続リプレイも差枚±0、リプレイ後のベルは純増6枚', () => {
    let st = base({ mode: 'AT', remain: 100, scAt: 999, chainNet: 0 });
    const play = (stops: number[], bet: number) => { const r = applyStops(st, dec(st, [], 'NONE', { bet }), stops, () => 0.99); st = r.state; };
    play(RP, 3);   // リプレイ成立（3枚投入→3枚相当の払出）
    expect(st.remain).toBe(100); expect(st.chainNet).toBe(0);
    play(RP, 0); play(RP, 0);   // 連続リプレイ
    expect(st.remain).toBe(100); expect(st.chainNet).toBe(0);
    play(BELL, 0);   // 再遊技でベル（3枚投入扱い・9枚払出）
    expect(st.remain).toBe(94); expect(st.chainNet).toBe(6);
    play(NO_WIN, 3);
    expect(st.remain).toBe(97); expect(st.chainNet).toBe(3);
  });
});

describe('1確目（左上段緑7）', () => {
  it('緑7停止後は中リール中段のサークルにどこを押してもバレットが止まる', async () => {
    const { decideStop } = await import('../supabase/functions/_shared/core/control.ts');
    const { IRON_REELS } = await import('../supabase/functions/_shared/core/reels.ts');
    const aim = { cells: [3], hits: [3], sevens: [], tol: 0, g7: true };
    const g7 = IRON_REELS.windows[0].findIndex(w => w[0] === 'G7');
    for (let p = 0; p < IRON_REELS.len; p++) {
      const pos = decideStop(1, p, [g7, null, null], [], IRON_REELS, aim);
      expect(IRON_REELS.windows[1][pos][1]).toBe('BT');
    }
  });
  it('命中リールが先に止まっていたら緑7は出さない', async () => {
    const { decideStop } = await import('../supabase/functions/_shared/core/control.ts');
    const { IRON_REELS } = await import('../supabase/functions/_shared/core/reels.ts');
    const aim = { cells: [3], hits: [3], sevens: [], tol: 0, g7: true };
    for (let p = 0; p < IRON_REELS.len; p++) {
      const pos = decideStop(0, p, [null, 0, null], [], IRON_REELS, aim);
      expect(IRON_REELS.windows[0][pos][0]).not.toBe('G7');
    }
  });
});
