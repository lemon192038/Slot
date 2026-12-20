// 機械割シミュレータ: node --experimental-strip-types scripts/sim.ts [games] [setting] [model=v2|v1|gun]
// 理想的なプレイヤー（AT中はナビ通り、通常時の押し順はランダム、レア役・7は完全目押し）を想定。
// IRON SIGHT のサークル出現ゲームだけは実際の停止制御（押し位置ランダム）で命中を判定する。
import { getModel, targetsFor, evaluate, resolveStops } from '../supabase/functions/_shared/core/index.ts';
import { applyStops as v2Apply } from '../supabase/functions/_shared/core/machine.ts';
import { applyStops as v1Apply } from '../supabase/functions/_shared/core/v1.ts';
import { applyStops as gunApply } from '../supabase/functions/_shared/core/gun.ts';

const games = Number(process.argv[2] ?? 2_000_000);
const only = process.argv[3] && process.argv[3] !== 'all' ? [Number(process.argv[3])] : [1, 2, 3, 4, 5, 6];
const modelId = process.argv[4] ?? 'v2';
const model = getModel(modelId);
const RS = model.reels, L = RS.len;
const byKey = new Map<string, number[]>();
for (let a = 0; a < L; a++) for (let b = 0; b < L; b++) for (let c = 0; c < L; c++) {
  const k = evaluate([a, b, c], RS).wins.slice().sort().join('+');
  if (!byKey.has(k)) byKey.set(k, [a, b, c]);
}
// deno-lint-ignore no-explicit-any
const apply: any = modelId === 'gun' ? gunApply : modelId === 'v1' ? v1Apply : v2Apply;
for (const setting of only) {
  // deno-lint-ignore no-explicit-any
  let st: any = model.initialState();
  let inC = 0, out = 0;
  const cnt = new Map<string, number>();
  const inc = (k: string, n = 1) => cnt.set(k, (cnt.get(k) ?? 0) + n);
  let atNet = 0, atG = 0, uatNet = 0, uatG = 0, got = 0, max = 0, hadUat = false;
  for (let g = 0; g < games; g++) {
    // deno-lint-ignore no-explicit-any
    const d: any = model.lever(st, setting, Math.random);
    inC += d.bet;
    const first = d.navi ?? Math.floor(Math.random() * 3);
    const t = targetsFor(d.role, d.flag, first)[0];
    let stops = byKey.get(t ?? '') ?? byKey.get('')!;
    // サークルがあるゲームは命中が停止形で決まるため、実際の制御でランダム押し（押し順はナビ優先）させる
    if (d.circles) {
      const order = [first, ...[0, 1, 2].filter(x => x !== first).sort(() => Math.random() - 0.5)];
      stops = resolveStops(d.role, d.flag, order.map(r => ({ reel: r, pos: Math.floor(Math.random() * L) })), RS, d.circles);
    }
    const r = apply(st, d, stops, Math.random, setting);
    out += r.pay;
    if (d.mode === 'AT') { atNet += r.pay - d.bet; atG++; }
    if (d.mode === 'UAT') { uatNet += r.pay - d.bet; uatG++; }
    for (const e of r.events) {
      inc(e.t);
      if ((e.t === 'CZ_END' || e.t === 'BTL_END' || e.t === 'SC_END' || e.t === 'PB_END' || e.t === 'LJ_END') && e.win) inc(e.t + '_WIN');
      if (e.t === 'UAT_START') hadUat = true;
      if (e.t === 'AT_START') inc('WHY:' + (e.why ?? '-'));
      if (e.t === 'AT_END') {
        got += e.got; max = Math.max(max, e.got);
        if (e.got >= 2000) inc('OVER2000');
        if (e.got >= 7000) inc('OVER7000');
        if (hadUat) { inc('UCHAIN'); inc('UGOT', e.got); if (e.got >= 7000) inc('OVER7000_U'); }
        hadUat = false;
      }
      if (e.t === 'BONUS_START') inc(e.kind);
    }
    st = r.state;
  }
  const f = (k: string) => { const n = cnt.get(k) ?? 0; return n ? `1/${(games / n).toFixed(1)}` : '-'; };
  const pc = (a: string, b: string) => `${((cnt.get(a) ?? 0) / Math.max(1, cnt.get(b) ?? 0) * 100).toFixed(1)}%`;
  const ends = cnt.get('AT_END') ?? 0;
  console.log(`[${modelId}] 設定${setting}: 機械割 ${(out / inC * 100).toFixed(2)}%  AT初当たり ${f(modelId === 'gun' ? 'AT_END' : 'AT_START')} CZ ${f('CZ_START')} 上位AT ${f('UAT_START')} BIG ${f('BIG')} REG ${f('REG')}`);
  console.log(`   CZ成功 ${pc('CZ_END_WIN', 'CZ_END')} SC ${pc('SC_END_WIN', 'SC_END')} 上位CZ ${pc('PB_END_WIN', 'PB_END')} バトル ${pc('BTL_END_WIN', 'BTL_END')} 純増 AT ${(atNet / Math.max(1, atG)).toFixed(2)} 上位 ${(uatNet / Math.max(1, uatG)).toFixed(2)}  平均獲得 ${(got / Math.max(1, ends)).toFixed(0)}枚 最大 ${max} 2000枚突破 ${pc('OVER2000', 'AT_END')} 7000枚突破 ${pc('OVER7000', 'AT_END')}（上位AT経由 ${pc('OVER7000_U', 'UCHAIN')} 平均 ${((cnt.get('UGOT') ?? 0) / Math.max(1, cnt.get('UCHAIN') ?? 0)).toFixed(0)}枚 経由率 ${pc('UCHAIN', 'AT_END')}） EP ${cnt.get('EP_START') ?? 0}`);
  if (process.env.SIM_WHY) console.log('   ' + [...cnt].filter(([k]) => k.startsWith('WHY:')).map(([k, v]) => `${k.slice(4)} 1/${(games / v).toFixed(0)}`).join(' '));
}
