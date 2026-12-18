// 機械割シミュレータ: node --experimental-strip-types scripts/sim.ts [games] [setting]
// 理想的なプレイヤー（AT中はナビ通り、通常時の押し順はランダム、レア役・7は完全目押し）を想定。
import { initialState, lever, applyStops, BET, targetsFor, evaluate, REEL_LEN, type MState } from '../supabase/functions/_shared/core/index.ts';

const byKey = new Map<string, number[]>();
for (let a = 0; a < REEL_LEN; a++) for (let b = 0; b < REEL_LEN; b++) for (let c = 0; c < REEL_LEN; c++) {
  const k = evaluate([a, b, c]).wins.slice().sort().join('+');
  if (!byKey.has(k)) byKey.set(k, [a, b, c]);
}
const games = Number(process.argv[2] ?? 2_000_000);
const only = process.argv[3] ? [Number(process.argv[3])] : [1, 2, 3, 4, 5, 6];
for (const setting of only) {
  let st: MState = initialState();
  let inC = 0, out = 0, at = 0, big = 0, reg = 0, uat = 0, cz = 0, atGot = 0, limit = 0;
  for (let g = 0; g < games; g++) {
    const d = lever(st, setting, Math.random);
    inC += d.bet;
    const first = d.navi ?? Math.floor(Math.random() * 3);
    const t = targetsFor(d.role, d.flag, first)[0];
    const stops = byKey.get(t ?? '') ?? byKey.get('')!;
    const r = applyStops(st, d, stops, Math.random);
    out += r.pay;
    for (const e of r.events) {
      if (e.t === 'AT_START') at++; else if (e.t === 'BONUS_START') e.kind === 'BIG' ? big++ : reg++;
      else if (e.t === 'UAT_START') uat++; else if (e.t === 'CZ_START') cz++; else if (e.t === 'AT_END') atGot += e.got;
      else if (e.t === 'LIMIT') limit++;
    }
    st = r.state;
  }
  const f = (n: number) => n ? `1/${(games / n).toFixed(0)}` : '-';
  console.log(`設定${setting}: 機械割 ${(out / inC * 100).toFixed(2)}%  AT ${f(at)} CZ ${f(cz)} BIG ${f(big)} REG ${f(reg)} 上位AT ${f(uat)} 完走 ${limit}  平均AT獲得 ${(atGot / Math.max(1, at)).toFixed(0)}枚`);
}
void BET;
