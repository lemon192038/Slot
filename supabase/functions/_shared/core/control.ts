// リール停止制御（最大4コマの引き込み・蹴飛ばし）。押下位置と内部成立役から停止位置を決める。
import { MAX_SLIP, ASTRAL_REELS, evalWindows, type WinId, type Sym, type ReelSet } from './reels.ts';
import type { Role } from './roles.ts';

export type Flag = 'BIG' | 'REG' | null;

/** 第1停止リール(0/1/2)で正解が決まる押し順ベル */
export const PUSH_BELL: Partial<Record<Role, number>> = { BELL_1: 0, BELL_2: 1, BELL_3: 2 };

/** 優先順位付きの狙う役（先頭が最優先）。ここに無い役は揃えてはいけない。 */
export function targetsFor(role: Role, flag: Flag, firstReel: number | null, orderOk?: boolean): WinId[] {
  const t: WinId[] = [];
  switch (role) {
    case 'RP': t.push('RP'); break;
    case 'BELL_CMN': t.push('BL'); break;
    case 'BELL_1': case 'BELL_2': case 'BELL_3':
      if (orderOk ?? (firstReel === null || firstReel === PUSH_BELL[role])) t.push('BL');
      break;
    case 'CH_W': t.push('CH_CORNER'); break;
    case 'CH_S': t.push('CH_CENTER'); break;
    case 'CR': t.push('CR'); break;
    case 'CHANCE': t.push('CHANCE'); break;
    case 'NONE': break;
  }
  if (flag) t.push(flag);
  return t;
}

/**
 * 押し順ナビ（変則押し含む6通り）: order が与えられた押し順ベルは、押した順がナビの先頭から一致している間だけベルを狙う。
 * order が null なら従来どおり第1停止リールのみで判定。
 */
export function targetsAt(role: Role, flag: Flag, pressed: number[], order: number[] | null = null): WinId[] {
  const first = pressed.length ? pressed[0] : null;
  // order が空配列 = 押し順自由（バレットサークル目押しゲーム）: 押し順ベルもどの順でも揃う
  const ok = order && PUSH_BELL[role] !== undefined ? (order.length === 0 || pressed.every((r, k) => r === order[k])) : undefined;
  return targetsFor(role, flag, first, ok);
}

type Win3 = [Sym, Sym, Sym];

/** 結果のスコア: 禁止役が揃う=-1, 何も揃わない=0, 目標役 i 番目=100-i */
function scoreOf(wins: WinId[], targets: WinId[]): number {
  let best = 0;
  for (const w of wins) {
    const i = targets.indexOf(w);
    if (i < 0) return -1;
    best = Math.max(best, 100 - i);
  }
  return best;
}

/**
 * 1リール分の停止位置を決定する。
 * stopped: 既に停止したリールの停止位置（未停止は null）
 */
export function decideStop(reel: number, press: number, stopped: (number | null)[], targets: WinId[], set: ReelSet = ASTRAL_REELS, aim: CircleAim | null = null): number {
  const mod = set.mod;
  if (aim?.g7) aim = kakuAim(reel, stopped, aim, set);
  let bestStop = mod(press), bestScore = -Infinity;
  for (let s = 0; s <= MAX_SLIP; s++) {
    const pos = mod(press - s);
    const st = stopped.slice();
    st[reel] = pos;
    const sc = bestReachable(st, targets, set);
    // 役の制御を最優先し、同点の中でサークル狙い（命中マスにバレット/7、それ以外のサークルには止めない）を選ぶ
    // 比較キー: ①役の保証（最悪ケース） ②サークル狙い ③目押しで取れる余地（最良ケース）
    const ai = aim ? aimScore(reel, pos, aim, set, s) : 0;
    const key = aim ? Math.floor((sc + 1) / 1000) * 1e6 + ai * 1e3 + (sc - Math.floor((sc + 1) / 1000) * 1000) : sc;
    if (key > bestScore) { bestScore = key; bestStop = pos; }
  }
  return bestStop;
}

/**
 * サークル（リール窓の上・中段 6マス: cell = リール*2 + 段）。hits=バレット、sevens=7/BAR を止めてよいマス（抽選で許可）。
 * 許可されたマスへは押し位置から tol コマ以内の滑りでしか引き込まない（目押しが必要）。許可外のサークルには止めない。
 * sym: 色目押しナビの指定図柄（sevens マスはこの図柄のときだけ成功）。g7: 左リール上段の緑7（1確目）を出す/出さない。
 */
export interface CircleAim { cells: number[]; hits: number[]; sevens: number[]; tol?: number; sym?: string; g7?: boolean; pre?: [number, string][]; /** 1確目停止後: 命中マスへ最大滑りで引き込む */ kaku?: boolean }
const SEVEN_SYMS = new Set<string>(['W7', 'G7', 'P7', 'BA', 'R7']);
export const isSevenSym = (s: string) => SEVEN_SYMS.has(s);

const sevenOk = (sym: string, want?: string) => (want ? sym === want : isSevenSym(sym));

/**
 * 1確目（左リール上段の緑7）の扱い:
 * - 出るのは、命中マスのあるリールがまだ1つも止まっていない時だけ（後から出て「1確なのに外れた」を防ぐ）
 * - 出た後は残りリールの命中マス（バレット）へ最大滑り（4コマ）で引き込む＝どこを押してもバレットが止まる
 */
export function kakuAim(reel: number, stopped: (number | null)[], aim: CircleAim, set: ReelSet): CircleAim {
  const hitReels = new Set(aim.hits.map(c => Math.floor(c / 2)));
  if (reel === 0) {
    const anyDone = [...hitReels].some(r => r !== 0 && stopped[r] !== null);
    return anyDone ? { ...aim, g7: false } : aim;
  }
  const l = stopped[0];
  if (l !== null && set.windows[0][l][0] === 'G7') return { ...aim, kaku: true };
  return aim;
}

function aimScore(reel: number, pos: number, aim: CircleAim, set: ReelSet, slip: number): number {
  let sc = 0;
  const reach = slip <= (aim.tol ?? MAX_SLIP);   // 目押しの許容範囲内なら引き込む
  for (const c of aim.cells) {
    if (Math.floor(c / 2) !== reel) continue;
    const sym = set.windows[reel][pos][c % 2];
    // 7（勝利確定級）の誤停止は特に避ける
    if (aim.sevens.includes(c)) sc += sevenOk(sym, aim.sym) ? (reach ? 10 : 0) : isSevenSym(sym) ? -30 : 0;
    else if (aim.hits.includes(c)) sc += sym === 'BT' ? (reach || aim.kaku ? 10 : 0) : isSevenSym(sym) ? -30 : 0;
    else if (isSevenSym(sym)) sc -= 30;
    else if (sym === 'BT') sc -= 10;
  }
  // 表示しない補助目標（色目押しナビで上段ベルを揃えるための左リール上段ベルなど）
  for (const [c, want] of aim.pre ?? []) if (Math.floor(c / 2) === reel && set.windows[reel][pos][c % 2] === want) sc += 5;
  // 左リール上段の緑7: 命中のチャンスがあるゲームだけ（目押しで）止まる＝1確目
  if (reel === 0 && aim.g7 !== undefined) {
    const top = set.windows[0][pos][0] === 'G7';
    if (aim.g7 ? top && reach : top) sc += aim.g7 ? 5 : -5;
  }
  return sc;
}

/** 実際の停止位置からサークルの命中（バレット/7停止マス）を求める */
export function circleResult(stops: number[], cells: number[], set: ReelSet, want?: string): { hits: number[]; sevens: number[] } {
  const hits: number[] = [], sevens: number[] = [];
  for (const c of cells) {
    const sym = set.windows[Math.floor(c / 2)][stops[Math.floor(c / 2)]][c % 2];
    if (sevenOk(sym, want)) sevens.push(c); else if (sym === 'BT') hits.push(c);
  }
  return { hits, sevens };
}

/** 残りリールの到達可能スコア。残り1リールなら最悪ケース（どこを押されても制御できるか）を重視 */
function bestReachable(st: (number | null)[], targets: WinId[], set: ReelSet): number {
  const { mod, len: REEL_LEN } = set;
  const getWindow = (r: number, p: number) => set.windows[r][p];
  const remain = st.filter(v => v === null).length;
  if (remain === 1) {
    const r = st.indexOf(null);
    const w: Win3[] = st.map((v, i) => (v === null ? (null as unknown as Win3) : getWindow(i, v)));
    let worst = Infinity, best = -1;
    const cache: number[] = [];
    for (let p = 0; p < REEL_LEN; p++) { w[r] = getWindow(r, p); cache[p] = scoreOf(evalWindows(w, set).wins, targets); }
    for (let press = 0; press < REEL_LEN; press++) {
      let b = -1;
      for (let s = 0; s <= MAX_SLIP; s++) b = Math.max(b, cache[mod(press - s)]);
      worst = Math.min(worst, b); best = Math.max(best, b);
    }
    // 最悪ケースを優先し、同点なら最良ケースで比較
    return worst * 1000 + best;
  }
  if (remain === 2) {
    // 第1停止: 次に押されるリール・位置の最悪ケースで評価（結果はキャッシュ）
    const key = set.id + '|' + targets.join(',') + '|' + st.join(',');
    const hit = FIRST_CACHE.get(key);
    if (hit !== undefined) return hit;
    let worst = Infinity;
    for (let r = 0; r < 3; r++) {
      if (st[r] !== null) continue;
      for (let press = 0; press < REEL_LEN && worst > -Infinity; press++) {
        let b = -Infinity;
        for (let s = 0; s <= MAX_SLIP; s++) {
          const st2 = st.slice(); st2[r] = mod(press - s);
          b = Math.max(b, bestReachable(st2, targets, set));
        }
        worst = Math.min(worst, b);
      }
    }
    const v = worst * 1000 + bestReachableAny(st, targets, set);
    FIRST_CACHE.set(key, v);
    return v;
  }
  return bestReachableAny(st, targets, set) * 1000;
}

const FIRST_CACHE = new Map<string, number>();

function bestReachableAny(st: (number | null)[], targets: WinId[], set: ReelSet): number {
  const getWindow = (r: number, p: number) => set.windows[r][p];
  const free = st.map((v, i) => (v === null ? i : -1)).filter(i => i >= 0);
  const w: Win3[] = st.map((v, i) => (v === null ? (null as unknown as Win3) : getWindow(i, v)));
  let best = -1;
  const rec = (k: number) => {
    if (best === 100) return;
    if (k === free.length) {
      const sc = scoreOf(evalWindows(w, set).wins, targets);
      if (sc > best) best = sc;
      return;
    }
    const r = free[k];
    for (let p = 0; p < set.len; p++) { w[r] = getWindow(r, p); rec(k + 1); }
  };
  rec(0);
  return best;
}

export interface Press { reel: number; pos: number }

/** 押下順・押下位置から3リールの停止位置を求める */
export function resolveStops(role: Role, flag: Flag, presses: Press[], set: ReelSet = ASTRAL_REELS, aim: CircleAim | null = null, order: number[] | null = null): number[] {
  const stopped: (number | null)[] = [null, null, null];
  const pressed: number[] = [];
  for (const p of presses) {
    pressed.push(p.reel);
    stopped[p.reel] = decideStop(p.reel, set.mod(Math.floor(p.pos)), stopped, targetsAt(role, flag, pressed, order), set, aim);
  }
  return stopped as number[];
}

/** 押下データの検証（3リール・重複なし・範囲内） */
export function validPresses(presses: unknown, len = ASTRAL_REELS.len): presses is Press[] {
  if (!Array.isArray(presses) || presses.length !== 3) return false;
  const seen = new Set<number>();
  for (const p of presses) {
    if (!p || typeof p !== 'object') return false;
    const { reel, pos } = p as Press;
    if (![0, 1, 2].includes(reel) || seen.has(reel)) return false;
    if (typeof pos !== 'number' || !Number.isFinite(pos) || pos < 0 || pos >= len) return false;
    seen.add(reel);
  }
  return true;
}
