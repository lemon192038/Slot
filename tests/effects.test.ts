import { describe, it, expect } from 'vitest';
import { gameSlotKey, EFFECT_SLOTS } from '../src/game/effect-slots.ts';
import { SC_GAMES, CZ_GAMES, SP_GAMES } from '../supabase/functions/_shared/core/gun.ts';

describe('演出ポイントのゲームごとの細分化', () => {
  it('スナイパーチャンスは残りゲーム数から何G目かを決める（レバーオン時の状態）', () => {
    expect(gameSlotKey('gun', { scLeft: SC_GAMES }, 'SC')).toBe('SC:G1');
    expect(gameSlotKey('gun', { scLeft: 1 }, 'SC')).toBe(`SC:G${SC_GAMES}`);
    expect(gameSlotKey('gun', { czLeft: CZ_GAMES }, 'CZ')).toBe('CZ:G1');
    expect(gameSlotKey('gun', { spLeft: SP_GAMES.WP, spKind: 'WP' }, 'SP')).toBe('SP:G1');
    expect(gameSlotKey('gun', { scLeft: 0 }, 'SC')).toBeNull();
    expect(gameSlotKey('gun', {}, 'NORMAL')).toBeNull();
  });
  it('管理画面の一覧に各ゲームの演出ポイントがあり、キーが重複しない', () => {
    for (const [m, list] of Object.entries(EFFECT_SLOTS)) {
      const keys = list.map(x => x.key);
      expect(new Set(keys).size, m).toBe(keys.length);
    }
    const sc = EFFECT_SLOTS.gun.filter(x => x.key.startsWith('SC:G'));
    expect(sc.map(x => x.label)).toEqual(['スナイパーチャンス 1G目', 'スナイパーチャンス 2G目', 'スナイパーチャンス 3G目', 'スナイパーチャンス 4G目', 'スナイパーチャンス 5G目（最終G・ジャッジ）']);
  });
});
