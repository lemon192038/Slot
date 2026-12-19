import { describe, it, expect } from 'vitest';
import { resolveStops, evaluate, PUSH_BELL, IRON_REELS, type Role, type Flag, type WinId } from '../supabase/functions/_shared/core/index.ts';

const ROLES: Role[] = ['NONE', 'RP', 'BELL_1', 'BELL_2', 'BELL_3', 'BELL_CMN', 'CH_W', 'CH_S', 'CR', 'CHANCE'];
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const ROLE_WIN: Partial<Record<Role, WinId>> = { RP: 'RP', BELL_CMN: 'BL', BELL_1: 'BL', BELL_2: 'BL', BELL_3: 'BL', CH_W: 'CH_CORNER', CH_S: 'CH_CENTER', CR: 'CR', CHANCE: 'CHANCE' };

function allowed(role: Role, flag: Flag, first: number): Set<WinId> {
  const s = new Set<WinId>();
  const w = ROLE_WIN[role];
  if (w && !(PUSH_BELL[role] !== undefined && PUSH_BELL[role] !== first)) s.add(w);
  if (flag) s.add(flag);
  return s;
}

describe('リール制御', () => {
  it('どの押し順・押し位置でも成立していない役は揃わない／リプレイ・ベルは必ず揃う（全数検査）', () => {
    for (const role of ['NONE', 'RP', 'BELL_1', 'BELL_CMN'] as Role[]) {
      for (const o of ORDERS) for (let a = 0; a < 21; a++) for (let b = 0; b < 21; b++) for (let c = 0; c < 21; c++) {
        const p = [a, b, c];
        const ev = evaluate(resolveStops(role, null, o.map(r => ({ reel: r, pos: p[r] }))));
        const ok = allowed(role, null, o[0]);
        for (const w of ev.wins) expect(ok.has(w), `${role} ${o} ${p} -> ${w}`).toBe(true);
        if (role === 'RP' || role === 'BELL_CMN' || (role === 'BELL_1' && o[0] === 0)) expect(ev.wins.length).toBe(1);
        if (role === 'NONE') expect(ev.wins.length).toBe(0);
      }
    }
  }, 120_000);

  it('レア役・ボーナス持ち越し時も禁止役は揃わない（ランダム検査）', () => {
    let rnd = 12345;
    const r = () => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (const flag of [null, 'BIG', 'REG'] as Flag[]) for (const role of ROLES) {
      for (let i = 0; i < 1500; i++) {
        const o = ORDERS[i % 6], p = [r() * 21, r() * 21, r() * 21];
        const ev = evaluate(resolveStops(role, flag, o.map(x => ({ reel: x, pos: p[x] }))));
        const ok = allowed(role, flag, o[0]);
        for (const w of ev.wins) expect(ok.has(w), `${flag} ${role} ${o} -> ${w}`).toBe(true);
      }
    }
  }, 120_000);

  it('赤7は目押しすれば揃う（中段に7を合わせて押す）', () => {
    // 各リールの7位置で押せば BIG が揃う
    const sevens = [3, 1, 1];
    const ev = evaluate(resolveStops('NONE', 'BIG', [0, 1, 2].map(r => ({ reel: r, pos: sevens[r] }))));
    expect(ev.wins).toContain('BIG');
  });
});

describe('IRON SIGHT リール制御（20コマ）', () => {
  const S = IRON_REELS, L = S.len;
  it('配列は20コマ×3', () => { expect(L).toBe(20); expect(S.strips.every(x => x.length === 20)).toBe(true); });
  it('全押し順・全押し位置: 成立外の役は揃わない／リプレイ・ベル・押し順正解ベルは必ず揃う', () => {
    for (const role of ['NONE', 'RP', 'BELL_1', 'BELL_2', 'BELL_3', 'BELL_CMN'] as Role[]) {
      for (const o of ORDERS) for (let a = 0; a < L; a++) for (let b = 0; b < L; b++) for (let c = 0; c < L; c++) {
        const p = [a, b, c];
        const ev = evaluate(resolveStops(role, null, o.map(r => ({ reel: r, pos: p[r] })), S), S);
        const ok = allowed(role, null, o[0]);
        for (const w of ev.wins) expect(ok.has(w), `${role} ${o} ${p} -> ${w}`).toBe(true);
        if (role === 'RP' || role === 'BELL_CMN' || (PUSH_BELL[role] !== undefined && o[0] === PUSH_BELL[role])) expect(ev.wins.length, `${role} ${o} ${p}`).toBe(1);
        if (role === 'NONE') expect(ev.wins.length).toBe(0);
      }
    }
  }, 300_000);
  it('レア役（チェリー・スイカ・チャンス目）は禁止役が揃わず、狙えば揃う', () => {
    for (const role of ['CH_W', 'CH_S', 'CR', 'CHANCE'] as Role[]) {
      let got = 0;
      for (const o of ORDERS) for (let a = 0; a < L; a++) for (let b = 0; b < L; b += 3) for (let c = 0; c < L; c += 3) {
        const p = [a, b, c];
        const ev = evaluate(resolveStops(role, null, o.map(r => ({ reel: r, pos: p[r] })), S), S);
        const ok = allowed(role, null, o[0]);
        for (const w of ev.wins) expect(ok.has(w), `${role} ${o} ${p} -> ${w}`).toBe(true);
        if (ev.wins.length) got++;
      }
      expect(got, role).toBeGreaterThan(0);
    }
  }, 300_000);
});
