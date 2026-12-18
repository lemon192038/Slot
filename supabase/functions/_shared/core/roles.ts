// 小役・抽選テーブル（分母65536）
export type Role = 'NONE' | 'RP' | 'BELL_1' | 'BELL_2' | 'BELL_3' | 'BELL_CMN' | 'CH_W' | 'CH_S' | 'CR' | 'CHANCE';

export const ROLE_NAMES: Record<Role, string> = {
  NONE: 'ハズレ', RP: 'リプレイ', BELL_1: '押し順ベル(左)', BELL_2: '押し順ベル(中)', BELL_3: '押し順ベル(右)',
  BELL_CMN: '共通ベル', CH_W: '弱チェリー', CH_S: '強チェリー', CR: 'クリスタル', CHANCE: 'チャンス目',
};

export const RARE: Role[] = ['CH_W', 'CH_S', 'CR', 'CHANCE'];
export const isRare = (r: Role) => RARE.includes(r);
export const isBell = (r: Role) => r === 'BELL_1' || r === 'BELL_2' || r === 'BELL_3' || r === 'BELL_CMN';

export type Table = [Role, number][];

const RARES: Table = [['CH_W', 819], ['CH_S', 218], ['CR', 728], ['CHANCE', 328]];

function fill(t: Table): Table {
  const used = t.reduce((s, [, w]) => s + w, 0);
  if (used > 65536) throw new Error('table overflow');
  return [...t, ['NONE', 65536 - used]];
}

export const TABLES: Record<'NORMAL' | 'AT' | 'BONUS', Table> = {
  // 通常時: リプレイ1/7.3 押し順ベル計1/3 共通ベル1/40
  NORMAL: fill([['RP', 8978], ['BELL_1', 7282], ['BELL_2', 7282], ['BELL_3', 7282], ['BELL_CMN', 1638], ...RARES]),
  // AT中: RT(リプレイ高確率)+ベル優遇
  AT: fill([['RP', 30000], ['BELL_1', 9500], ['BELL_2', 9500], ['BELL_3', 9500], ['BELL_CMN', 1638], ...RARES]),
  // ボーナス中: 共通ベル高確率
  BONUS: fill([['RP', 6000], ['BELL_CMN', 52000], ...RARES]),
};

export function drawRole(table: Table, rnd: number): Role {
  let v = Math.floor(rnd * 65536);
  for (const [r, w] of table) { if (v < w) return r; v -= w; }
  return 'NONE';
}
