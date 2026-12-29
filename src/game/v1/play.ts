// 台（遊技画面）のコントローラ: レバー→サーバー抽選→目押し停止→サーバー確定→演出
import { availH } from '../layout.ts';
import { LayoutApplier } from '../layout.ts';
import { targetsFor, decideStop, ROLE_NAMES, type Press, type WinId } from '@core/index.ts';
import { MODE_NAMES, BONUS_CAP, type Decision, type MState, type GameEvent } from '@core/v1.ts';
import { ApiError, type Backend, type Stats } from '../../backend/index.ts';
import { ReelView, THEMES } from '../reels.ts';
import { Lcd } from './lcd.ts';
import { sound } from '../audio.ts';
import { leverHTML, kickLever, keyCommand } from '../controls.ts';
import { EffectOverrides, slotKey } from '../effects.ts';
import '../styles/v1.css';

const WAIT_MS = 4100; // 1ゲームの最短時間（ウェイト）
const WIN_COLOR: Record<WinId, string> = {
  BL: '#ffd84a', RP: '#4cf', CR: '#3f9', CH_CORNER: '#f46', CH_CENTER: '#f46', CHANCE: '#c6f', BIG: '#f33', REG: '#39f',
};
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

type Phase = 'init' | 'idle' | 'lever' | 'spin' | 'settle' | 'fx' | 'error';

export class MachineScreen {
  private el: HTMLElement;
  private reels!: ReelView;
  private lcd!: Lcd;
  private phase: Phase = 'init';
  private st!: MState;
  private stats!: Stats;
  private coins = 0;
  private d: Decision | null = null;
  private presses: Press[] = [];
  private stopped: (number | null)[] = [null, null, null];
  private lastStart = -1e9;
  private raf = 0;
  private hb = 0;
  private lastPay = 0;
  private alive = true;
  private queuedLever = false;
  private keyHandler = (e: KeyboardEvent) => this.onKey(e);

  private fxo!: EffectOverrides;
  /** 管理画面で調整した部品の位置・大きさ */
  lay?: LayoutApplier;
  constructor(private root: HTMLElement, private backend: Backend, private machineId: string, private label: string, private onExit: (msg?: string) => void) {
    this.el = document.createElement('div');
    this.el.className = 'machine-screen m-v1';
    this.el.innerHTML = TEMPLATE(label);
    root.appendChild(this.el);
    this.fit();
    window.addEventListener('resize', this.fit);
    window.addEventListener('keydown', this.keyHandler);
    this.bind();
    void this.init();
  }

  private $ = <T extends HTMLElement = HTMLElement>(s: string) => this.el.querySelector(s) as T;

  private fit = () => {
    const cab = this.$('.cabinet');
    const s = Math.min(window.innerWidth / 760, availH() / 1180);
    cab.style.transform = `scale(${s})`;
    this.$('.cabinet-holder').style.height = `${1180 * s}px`;
    this.$('.cabinet-holder').style.width = `${760 * s}px`;
  };

  private bind() {
    const tap = (sel: string, f: () => void) => {
      const b = this.$(sel);
      b.addEventListener('pointerdown', e => { e.preventDefault(); sound.unlock(); f(); b.classList.add('pressed'); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => b.classList.remove('pressed')));
    };
    tap('.btn-lever', () => { kickLever(this.$('.btn-lever')); this.lever(); });
    tap('.btn-bet', () => { if (this.phase === 'idle') { sound.bet(); this.$('.btn-bet').classList.add('lit'); } });
    [0, 1, 2].forEach(i => tap(`.btn-stop[data-i="${i}"]`, () => this.stopReel(i)));
    this.$('.btn-exit').addEventListener('click', () => this.exit());
    this.$('.btn-mute').addEventListener('click', () => { sound.unlock(); this.$('.btn-mute').textContent = sound.toggleMute() ? '🔇' : '🔊'; });
    this.$('.btn-mute').textContent = sound.muted ? '🔇' : '🔊';
    this.$('.btn-help').addEventListener('click', () => this.$('.help').classList.toggle('show'));
    this.$('.help').addEventListener('click', () => this.$('.help').classList.remove('show'));
  }

  private onKey(e: KeyboardEvent) {
    const c = keyCommand(e); if (!c) return;
    e.preventDefault(); sound.unlock();
    if (c.t === 'lever') { if (this.phase === 'idle') kickLever(this.$('.btn-lever')); this.lever(); }
    else if (c.t === 'stop') this.stopReel(c.i);
    else if (c.t === 'bet') { if (this.phase === 'idle') { sound.bet(); this.$('.btn-bet').classList.add('lit'); } }
    else if (c.t === 'help') this.$('.help').classList.toggle('show');
  }


  private async init() {
    this.reels = new ReelView(this.$<HTMLCanvasElement>('.reels'), undefined, THEMES.neon);
    if (import.meta.env.DEV) (window as unknown as { __reels: ReelView }).__reels = this.reels;
    this.lcd = new Lcd(this.$<HTMLCanvasElement>('.lcd'));
    this.fxo = new EffectOverrides(this.backend, 'v1', this.machineId); void this.fxo.load();
    this.lay = new LayoutApplier(this.backend, 'v1', this.el); void this.lay.load();
    const loop = (now: number) => {
      if (!this.alive) return;
      this.reels.render(now);
      this.lcd.render(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    this.hb = window.setInterval(() => void this.backend.heartbeat(this.machineId).catch(() => {}), 60_000);
    try {
      const ps = await this.backend.state(this.machineId);
      this.st = ps.state as unknown as MState; this.stats = ps.stats; this.coins = ps.coins;
      this.refresh();
      sound.bgm(this.bgmName());
      if (ps.pending) {
        this.toast('前回のゲームを再開します');
        this.startGame(ps.pending as unknown as Decision, true);
      } else {
        this.phase = 'idle';
        this.lcd.message(this.st.replay ? 'REPLAY' : 'レバーオンで遊技開始', '#9df', 2500);
        if (this.st.flag) this.lcd.aimText = '赤7を狙え!';
      }
    } catch (e) {
      this.onExit(e instanceof Error ? e.message : '読み込みに失敗しました');
    }
  }

  private bgmName() {
    const m = this.st.mode;
    return m === 'BIG' || m === 'REG' ? 'BONUS' : m;
  }

  private refresh() {
    const s = this.st;
    this.lcd.setMode(s.mode);
    Object.assign(this.lcd.hud, {
      sinceHit: s.sinceHit, atGames: s.atGames, chainGot: s.chainGot, uatSets: s.uatSets, uatGames: s.uatGames,
      czLeft: s.czLeft, bonusPay: s.bonusPay, bonusCap: s.mode === 'REG' ? BONUS_CAP.REG : BONUS_CAP.BIG, odGames: s.odGames, ceiling: s.ceiling,
    });
    this.$('.seg-credit').textContent = String(Math.min(99999, this.coins));
    this.$('.seg-pay').textContent = String(this.lastPay);
    this.$('.seg-game').textContent = String(s.sinceHit);
    this.$('.cabinet').dataset.mode = s.mode;
    const st = this.stats;
    this.$('.data').innerHTML = `
      <div><b>${s.games}</b><span>総回転</span></div>
      <div class="c-big"><b>${st.big}</b><span>BIG</span></div>
      <div class="c-reg"><b>${st.reg}</b><span>REG</span></div>
      <div class="c-at"><b>${st.at}</b><span>AT</span></div>
      <div><b>${s.sinceHit}</b><span>現在G</span></div>`;
    this.$('.mode-name').textContent = MODE_NAMES[s.mode];
    this.$('.replay-lamp').classList.toggle('on', s.replay);
  }

  private setStopLamps() {
    [0, 1, 2].forEach(i => {
      const b = this.$(`.btn-stop[data-i="${i}"]`);
      const active = this.phase === 'spin' && this.reels.canStop(i) && !this.presses.some(p => p.reel === i);
      b.classList.toggle('lit', active);
      const n = this.lcd.naviOrder ? this.lcd.naviOrder.indexOf(i) + 1 : 0;
      b.querySelector('i')!.textContent = n && active ? String(n) : '';
    });
    this.$('.btn-lever').classList.toggle('lit', this.phase === 'idle');
  }

  private async lever() {
    if (this.phase !== 'idle') { if (this.phase === 'fx') this.queuedLever = true; return; }
    const wait = WAIT_MS - (performance.now() - this.lastStart);
    this.phase = 'lever';
    sound.lever();
    this.$('.btn-bet').classList.remove('lit');
    if (wait > 0) { this.$('.wait-lamp').classList.add('on'); await sleep(wait); this.$('.wait-lamp').classList.remove('on'); }
    try {
      const r = await this.backend.lever(this.machineId);
      this.coins = r.coins;
      this.st = r.state as unknown as MState;
      this.fxo.beginGame(this.st, this.st.mode, this.$('.lcd-frame'), this.$('.cabinet'));
      this.lastPay = 0;
      this.refresh();
      this.startGame(r.decision as unknown as Decision, r.resumed);
    } catch (e) {
      this.phase = 'idle';
      this.handleError(e);
    }
  }

  private startGame(d: Decision, resumed: boolean) {
    this.d = d; this.presses = []; this.stopped = [null, null, null];
    this.lastStart = performance.now();
    this.lcd.clearEffects();
    this.lcd.aimText = null;
    const begin = () => {
      this.queuedLever = false;
      this.reels.start([0, 70, 140]);
      sound.reelStart();
      this.phase = 'spin';
      if (d.navi !== null) this.lcd.naviOrder = [d.navi, ...[0, 1, 2].filter(x => x !== d.navi)];
      if (d.aim) this.lcd.aimText = d.aim === 'BIG' ? '赤7を狙え!' : '7・7・BARを狙え!';
      setTimeout(() => this.setStopLamps(), 260);
    };
    if (d.freeze && !resumed) {
      this.phase = 'fx';
      sound.bgm('NONE');
      sound.premium();
      this.reels.setFlash('dark', 5200);
      this.lcd.freezeFx(5200);
      setTimeout(() => this.reels.reverse(), 1400);
      setTimeout(() => {
        this.reels.reels.forEach(r => { r.state = 'stop'; });
        this.lcd.title('ASTRAL RUSH', '上位AT確定!!', 'rainbow', 3500);
        sound.fanfare('uat');
        this.reels.setFlash('rainbow', 2500);
        setTimeout(begin, 900);
      }, 5200);
      return;
    }
    if (!resumed) this.leverFx(d);
    begin();
  }

  /** レバーオン時の予告演出（成立役・抽選結果に応じた期待度で選択） */
  private leverFx(d: Decision) {
    const acts = d.acts.map(a => a.t);
    const strong = d.role === 'CH_S' || d.role === 'CHANCE' || d.newFlag || acts.some(t => ['AT_WIN', 'CZ_WIN', 'UAT', 'OD', 'BONUS_AT'].includes(t));
    const mid = d.role === 'CH_W' || d.role === 'CR' || acts.includes('CZ') || acts.includes('ADD');
    const r = Math.random();
    const chain = ['AT', 'OD', 'UAT', 'LJ'].includes(d.mode);
    if (d.mode === 'NORMAL' || d.mode === 'CZ') {
      if (strong) {
        if (r < 0.45) { this.lcd.stepup(3 + Math.floor(Math.random() * 3)); for (let i = 0; i < 5; i++) setTimeout(() => sound.stepup(i), i * 380); }
        else if (r < 0.85) { this.lcd.cutin('チャンス!!', d.newFlag && Math.random() < 0.3 ? 'rainbow' : 'red'); sound.cutin(); }
        else { this.reels.setFlash('flow', 900); sound.stopSpecial(); }
      } else if (mid) {
        if (r < 0.35) { const n = 2 + Math.floor(Math.random() * 2); this.lcd.stepup(n); for (let i = 0; i < n; i++) setTimeout(() => sound.stepup(i), i * 380); }
        else if (r < 0.6) { this.lcd.cutin('チャンス', 'green'); sound.cutin(); }
        else this.lcd.glitch(500);
      } else if (r < 0.05) { this.lcd.stepup(1 + Math.floor(Math.random() * 2)); sound.stepup(0); }
      else if (r < 0.09) this.lcd.glitch(400);
      if (d.mode === 'CZ') this.lcd.face('serious', 1500);
    } else if (chain) {
      if (acts.includes('UAT') || acts.includes('OD')) { this.lcd.cutin('上乗せ特化!?', 'purple'); sound.cutin(); }
      else if (acts.includes('ADD') && r < 0.6) { this.lcd.cutin('上乗せチャンス', 'gold'); sound.cutin(); }
      if (d.mode === 'LJ') { this.lcd.message('運命のジャッジ…', '#f66', 2500); this.lcd.face('serious', 2500); }
    } else if (d.mode === 'BIG' || d.mode === 'REG') {
      if (acts.includes('BONUS_AT')) { this.lcd.cutin('AT抽選!!', 'gold'); sound.cutin(); }
    }
    if (d.newFlag && Math.random() < 0.5) this.reels.setFlash('gold', 500);
  }

  private stopReel(i: number) {
    const d = this.d;
    if (this.phase !== 'spin' || !d || !this.reels.canStop(i) || this.presses.some(p => p.reel === i)) return;
    const press = this.reels.pressPos(i);
    const first = this.presses.length ? this.presses[0].reel : i;
    const target = decideStop(i, press, this.stopped, targetsFor(d.role, d.flag, first));
    this.stopped[i] = target;
    this.presses.push({ reel: i, pos: press });
    const n = this.presses.length;
    this.reels.stop(i, target, () => {
      const special = n === 3 && (d.role === 'CH_S' || d.role === 'CHANCE' || d.newFlag) && Math.random() < 0.5;
      special ? sound.stopSpecial() : sound.stop(i);
      if (n === 3) void this.settle();
    });
    this.setStopLamps();
  }

  private async settle() {
    const d = this.d!;
    this.phase = 'settle';
    sound.reelHumStop();
    this.lcd.naviOrder = null;
    this.lcd.aimText = null;
    this.setStopLamps();
    let res;
    for (let attempt = 0; ; attempt++) {
      try { res = await this.backend.settle(this.machineId, this.presses); break; }
      catch (e) {
        if (e instanceof ApiError && e.code !== 'NETWORK') { this.handleError(e); this.phase = 'idle'; return; }
        if (attempt >= 3) { this.handleError(e); this.phase = 'error'; this.showRetry(); return; }
        await sleep(800 * (attempt + 1));
      }
    }
    const r = res.result;
    this.reels.snap(r.stops);
    this.coins = res.coins;
    this.lastPay = r.pay;
    const prev = this.st.mode;
    this.st = r.state as unknown as MState;
    this.stats = { ...this.stats, games: this.stats.games + 1 };
    for (const e of r.events) {
      if (e.t === 'BONUS_START') e.kind === 'BIG' ? this.stats.big++ : this.stats.reg++;
      if (e.t === 'AT_START') this.stats.at++;
    }
    // 入賞表示とサウンド
    if (r.eval.lines.length) this.reels.showWins(r.eval.lines.map(l => ({ line: l.line, color: WIN_COLOR[l.id] })));
    const w = r.eval.wins;
    if (w.includes('BL')) sound.bell();
    else if (w.includes('RP')) sound.replay();
    else if (w.includes('CH_CORNER') || w.includes('CH_CENTER')) sound.cherry();
    else if (w.includes('CR') || w.includes('CHANCE')) sound.chance();
    if (r.pay) setTimeout(() => sound.payout(r.pay), 150);
    // レア役の告知（通常時）
    if (['CH_S', 'CHANCE', 'CR', 'CH_W'].includes(d.role) && (prev === 'NORMAL' || prev === 'CZ')) {
      this.lcd.message(ROLE_NAMES[d.role] + '!', d.role === 'CH_S' || d.role === 'CHANCE' ? '#ff5' : '#9f9', 1400, 120);
    }
    this.phase = 'fx';
    this.refresh();
    await this.playEvents(r.events as unknown as GameEvent[], d);
    if (this.st.flag) this.lcd.aimText = '赤7を狙え!';
    sound.bgm(this.bgmName());
    this.refresh();
    this.phase = 'idle';
    this.setStopLamps();
    if (this.queuedLever) { this.queuedLever = false; void this.lever(); }
  }

  /** 結果イベントの演出 */
  private async playEvents(events: GameEvent[], d: Decision) {
    await this.fxo.afterStop(this.$('.lcd-frame'), this.$('.cabinet'));
    const adds = events.filter((e): e is { t: 'ADD'; n: number } => e.t === 'ADD').reduce((s, e) => s + e.n, 0);
    for (const e of events) {
      // 管理画面で差し替えた演出（replace なら元の演出は行わない）
      if (this.fxo.has(slotKey(e)) && await this.fxo.play(slotKey(e), this.$('.lcd-frame'), this.$('.cabinet'))) continue;
      switch (e.t) {
        case 'BONUS_FLAG':
          if (d.mode === 'NORMAL' || d.mode === 'CZ') {
            await sleep(300);
            this.reels.setFlash('rainbow', 2500);
            this.lcd.title('BONUS', 'ボーナス確定!!', 'rainbow', 2600); sound.fanfare('big'); await sleep(2400);
          } else { this.lcd.message('ボーナス確定!', '#f8f', 1800); sound.fanfare('small'); await sleep(900); }
          break;
        case 'CZ_START': this.lcd.cutin('DIVE ZONE', 'red', 'AT突入をかけた10G'); sound.cutin(); sound.bgm('CZ'); await sleep(1500); break;
        case 'CZ_END': if (!e.win) { this.lcd.message('DIVE失敗…', '#aaa', 1800); this.lcd.face('serious'); sound.lose(); await sleep(1200); } break;
        case 'AT_START':
          this.reels.setFlash('blink', 1500);
          this.lcd.title('LINK RUSH', `${e.games}G+α 突入!!`, 'blue', 3200); sound.fanfare('at'); await sleep(3000); break;
        case 'BONUS_START':
          this.lcd.title(e.kind === 'BIG' ? 'LINK BIG' : 'LINK REG', e.kind === 'BIG' ? '210枚+AT抽選' : '90枚+AT抽選', e.kind === 'BIG' ? 'gold' : 'blue', 2800);
          sound.fanfare(e.kind === 'BIG' ? 'big' : 'reg'); await sleep(2600); break;
        case 'BONUS_END':
          if (e.at && d.mode !== 'AT') { this.lcd.message('AT確定!!', '#ff5', 1800); await sleep(600); }
          else if (!e.at) { this.lcd.message('BONUS終了', '#fff', 1500); await sleep(1000); }
          break;
        case 'ADD': break;
        case 'OD_START': this.lcd.title('OVERDRIVE', '上乗せ特化ゾーン 5G', 'purple', 2600); sound.fanfare('uat'); await sleep(2400); break;
        case 'OD_END': this.lcd.message(`OVERDRIVE終了  ストック${this.st.atGames}G`, '#e8f', 1800); await sleep(1200); break;
        case 'UAT_START':
          if (d.freeze) break;
          this.reels.setFlash('rainbow', 2500);
          this.lcd.title('ASTRAL RUSH', '上位AT突入!!', 'rainbow', 3400); sound.fanfare('uat'); await sleep(3200); break;
        case 'UAT_SET': this.lcd.title(`SET ${e.set}`, '継続!!', 'rainbow', 2000); sound.fanfare('small'); await sleep(1800); break;
        case 'UAT_END': this.lcd.message('ASTRAL RUSH 終了 → LINK RUSHへ', '#fff', 2200); await sleep(1600); break;
        case 'LJ_START': this.lcd.cutin('LAST JUDGE', 'red', '継続をかけた1G'); sound.cutin(); await sleep(1500); break;
        case 'LJ_WIN': this.lcd.title('継続!!', 'LINK RUSH +30G', 'gold', 2400); sound.fanfare('at'); await sleep(2200); break;
        case 'AT_END': this.lcd.title('RESULT', `${e.got}枚 獲得`, 'gold', 3200); sound.fanfare('small'); await sleep(3000); break;
        case 'LIMIT': this.lcd.title('CONGRATULATIONS', '有利区間 完走!!', 'rainbow', 4000); sound.fanfare('uat'); await sleep(3800); break;
        case 'FREEZE': break;
      }
    }
    if (adds > 0) { this.lcd.addPop(adds); sound.add(); await sleep(900); }
  }

  private showRetry() {
    const b = this.$('.retry');
    b.classList.add('show');
    b.onclick = async () => { b.classList.remove('show'); this.phase = 'spin'; await this.settle(); };
  }

  private handleError(e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    this.toast(msg);
    if (e instanceof ApiError && (e.code === 'SEAT' || e.code === 'DISABLED' || e.code === 'AUTH')) setTimeout(() => this.exit(msg), 1500);
  }

  private toast(msg: string) {
    const t = this.$('.toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout((t as unknown as { _h: number })._h);
    (t as unknown as { _h: number })._h = window.setTimeout(() => t.classList.remove('show'), 2600);
  }

  private async exit(msg?: string) {
    if (this.phase === 'spin' || this.phase === 'settle' || this.phase === 'lever') { this.toast('ゲーム中は離席できません'); return; }
    this.destroy();
    try { await this.backend.leave(this.machineId); } catch { /* ignore */ }
    this.onExit(msg);
  }

  destroy() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    clearInterval(this.hb);
    sound.reelHumStop();
    sound.bgm('NONE');
    window.removeEventListener('resize', this.fit);
    window.removeEventListener('keydown', this.keyHandler);
    this.el.remove();
    void this.root;
  }
}

const TEMPLATE = (label: string) => `
<div class="cabinet-holder">
 <div class="cabinet" data-mode="NORMAL">
  <div class="cab-top">
    <button class="btn-exit">◀ 離席</button>
    <div class="cab-title"><span class="logo">ASTRAL LINK</span><span class="mode-name">通常</span></div>
    <div class="cab-tools"><span class="num">${label}</span><button class="btn-help">?</button><button class="btn-mute">🔊</button></div>
  </div>
  <div class="lamp-bar"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
  <div class="data"></div>
  <div class="lcd-frame"><canvas class="lcd"></canvas></div>
  <div class="reel-frame">
    <canvas class="reels"></canvas>
    <div class="side-lamp l"></div><div class="side-lamp r"></div>
  </div>
  <div class="panel">
    <div class="seg"><label>CREDIT</label><span class="seg-credit">0</span></div>
    <div class="lamps"><span class="replay-lamp">REPLAY</span><span class="wait-lamp">WAIT</span></div>
    <div class="seg"><label>GAME</label><span class="seg-game">0</span></div>
    <div class="seg"><label>PAY</label><span class="seg-pay">0</span></div>
  </div>
  <div class="controls">
    <button class="btn-bet">MAX<br>BET</button>
    ${leverHTML()}
    <div class="stops">
      <button class="btn-stop" data-i="0"><i></i></button>
      <button class="btn-stop" data-i="1"><i></i></button>
      <button class="btn-stop" data-i="2"><i></i></button>
    </div>
  </div>
  <button class="retry">通信再試行</button>
  <div class="toast"></div>
  <div class="help">
    <h3>遊び方</h3>
    <p>キーボード: Space / Enter / ↑ ＝レバー、1・2・3 / Z・X・C / ← ↓ → ＝左・中・右ストップ、B＝MAX BET、H＝遊び方（日本語入力ONでも操作できます）。</p>
    <p>レバー（Space / Enter）で3枚掛け＆抽選。ストップボタン（1・2・3 / ←↓→）で各リールを停止。</p>
    <p>最大4コマのスベリで成立役を引き込みます。チェリー・クリスタル・赤7は<b>目押し</b>が必要です。</p>
    <p>AT中は押し順ナビ（第1停止）に従うとベル9枚。ボーナス成立時は「赤7を狙え!」。</p>
    <h3>ゲームフロー</h3>
    <p>通常 → レア役でDIVE ZONE(CZ) → LINK RUSH(AT, 純増約2.7枚/G)。強チェリー等でOVERDRIVE(上乗せ特化)・ASTRAL RUSH(上位AT, セット継続)へ。</p>
    <p>LINK BIG 210枚 / LINK REG 90枚（後にAT抽選）。天井800G。差枚2400枚で完走。</p>
    <h3>配当</h3>
    <p>ベル9枚 / クリスタル5枚 / チェリー2枚 / チャンス目(BAR・リプ・リプ)1枚 / リプレイ再遊技</p>
    <p class="close">タップで閉じる</p>
  </div>
 </div>
</div>`;
