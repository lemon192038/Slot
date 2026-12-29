// IRON SIGHT（オリジナル機種）の遊技画面: レバー→サーバー抽選→目押し停止→サーバー確定→演出
import { availH } from '../layout.ts';
import { LayoutApplier } from '../layout.ts';
import { targetsAt, decideStop, IRON_REELS, type Press, type WinId, type Role } from '@core/index.ts';
import { MODE_NAMES, SP_NAMES, LCD_MODE_NAMES, BULLET_MAX, CNAVI_SYMS, THE_END_HOLES, ITEM_NAMES, SC_GAMES, type Decision, type MState, type GameEvent, type Circles } from '@core/gun.ts';
import { ApiError, type Backend, type Stats } from '../../backend/index.ts';
import { ReelView, THEMES, REELS_W, REELS_H, GAP, PAD_Y } from '../reels.ts';
import { CELL_W, CELL_H } from '../symbols.ts';
import { GunLcd } from './lcd.ts';
import { playSnipe, SNIPE_FX } from './sniper.ts';
import { Win3D } from './win3d.ts';
import { Jackpot3D } from './jackpot3d.ts';
import { sound } from '../audio.ts';
import { leverHTML, kickLever, keyCommand } from '../controls.ts';
import { EffectOverrides, slotKey } from '../effects.ts';
import '../styles/gun.css';

const WAIT_MS = 4100;
export const CAB_W = 860, CAB_H = 1440;
/** 横長画面（iPad横・PC）用: 液晶とリールを大きく見せるワイド筐体 */
export const WIDE_W = 1500, WIDE_H = 1200;
const CHAIN = ['AT', 'SC', 'LAC', 'SP', 'PB', 'UAT'];
const WIN_COLOR: Record<WinId, string> = {
  BL: '#ffd84a', RP: '#4cf', CR: '#3f6', CH_CORNER: '#f46', CH_CENTER: '#f46', CHANCE: '#fa3', BIG: '#f33', REG: '#39f',
};
const ROLE_LABEL: Record<Role, string> = {
  NONE: 'ハズレ', RP: 'リプレイ', BELL_1: '押し順ベル', BELL_2: '押し順ベル', BELL_3: '押し順ベル', BELL_CMN: '斜めベル',
  CH_W: '弱チェリー', CH_S: '強チェリー', CR: 'スイカ', CHANCE: '弱チャンス目',
};
const END_SCREEN_TEXT: Record<string, string> = {
  default: 'MISSION COMPLETE', odd: '夕焼けの見張り台', even: '星空のキャンプ', high: '木陰の休息', high2: '花火の夜',
  s2: '整備ドック', s3: '温泉キャンプ', s4: '海辺の休日', s6: '満天の祝杯',
};
const ITEM_COLOR_TEXT = { blue: '青', green: '緑', red: '赤' };
const TROPHY_TEXT = { bronze: '銅トロフィー', silver: '銀トロフィー', gold: '金トロフィー', bolt: '稲妻トロフィー', rainbow: '虹トロフィー' };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** 筐体ランプの基本色（状態ごと） */
// 実機動画の割り当てに準拠: 通常=ブロンズ(非発光) / CZ・バトル=緑・金 / AT=赤 / 特化・上位CZ=紫 / 上位AT=虹 / G数加算=シアン
const LAMP: Record<string, string> = { NORMAL: 'bronze', CHG: 'cyan', EP: 'purple', CZ: 'green', AT: 'red', SC: 'green', LAC: 'gold', SP: 'purple', PB: 'purple', UAT: 'rainbow' };
/** オリジナルの敵（ターゲットチャンスの対戦相手） */
const ENEMIES = [['RUST WOLF', '荒野の賞金稼ぎ'], ['ASH CROW', '廃都の狙撃兵'], ['IRON MOLE', '地下の工兵'], ['GHOST VIPER', '霧の暗殺者']];
/** カスタム設定（端末に保存。抽選には影響しない） */
interface Custom {
  pre: 'OFF' | 'CHANCE' | '50' | '100'; cut: 'COOL' | 'CUTE'; vib: boolean;
  /** 裏: ターゲットチャンスの告知モード（NORMAL=通常 / ONE=一発告知） */
  sc: 'NORMAL' | 'ONE';
  /** 裏: AT中スコープカスタム（NONE / LAMP=ランプ / SHOOT=シューティング） */
  scope: 'NONE' | 'LAMP' | 'SHOOT';
  /** 裏コマンドを一度でも使ったか（⚙に裏項目を表示） */
  ura: boolean;
}
const CUSTOM_DEF: Custom = { pre: 'OFF', cut: 'COOL', vib: true, sc: 'NORMAL', scope: 'NONE', ura: false };
const SCOPE_TEXT = { NONE: 'カスタムなし', LAMP: 'ランプモード', SHOOT: 'SHOOTINGモード' } as const;
const CUSTOM_KEY = 'ironsight.custom';
const loadCustom = (): Custom => { try { return { ...CUSTOM_DEF, ...JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? '{}') }; } catch { return { ...CUSTOM_DEF }; } };
/** オリジナルキャラクター「レイ」のセリフ */
const RAY = 'レイ';
const LINES: Record<string, string[]> = {
  CZ: ['みんな、行くよ。一発も無駄にしないで', '配置について。合図で一斉射撃'],
  SC: ['……見えた。ここから狙う', '風、止まった。今なら当てられる'],
  SC_WIN: ['命中。次', 'ターゲット沈黙。いい感じ'],
  SC_LOSE: ['外した…次は外さない', '…逃げられた'],
  AT: ['ここからが本番。ついてきて', 'ラッシュ開始。弾は十分ある'],
  PB: ['あの仮面…今度こそ終わらせる'],
  PB_WIN: ['終わりだよ、ファントム'],
  UAT: ['限界まで、撃ち抜く！'],
  CHG: ['弾、補充しておくね'],
  FREEZE: ['……時間が、止まった？'],
  END: ['お疲れさま。いい狙いだった', 'また一緒に行こう'],
  CZ_LOSE: ['撤退…でも、まだ終わりじゃない'],
};
const line = (k: string) => { const a = LINES[k]; return a[Math.floor(Math.random() * a.length)]; };
type Phase = 'init' | 'idle' | 'lever' | 'spin' | 'settle' | 'fx' | 'error';

export class MachineScreen {
  private el: HTMLElement;
  private reels!: ReelView;
  private lcd!: GunLcd;
  private jp3d: Jackpot3D | null = null;
  private ov!: CanvasRenderingContext2D;
  private phase: Phase = 'init';
  private st!: MState;
  private stats!: Stats;
  private coins = 0;
  private d: Decision | null = null;
  private presses: Press[] = [];
  private stopped: (number | null)[] = [null, null, null];
  private circles: Circles | null = null;
  private circleShown = false;   // 命中表示（全停止後）
  private lastStart = -1e9;
  private raf = 0;
  private hb = 0;
  private lastPay = 0;
  private alive = true;
  private queuedLever = false;
  private keyHandler = (e: KeyboardEvent) => this.onKey(e);
  private lampHold = false;
  private custom: Custom = loadCustom();
  /** 裏ボタン用: このゲームで1回だけ操作できる告知チャンス */
  private ura: { kind: 'JUDGE' | 'CZ' | 'SHOOT'; win: boolean; used: boolean } | null = null;
  private scIntro = false;      // ターゲットチャンス突入画面の表示中
  private atMenu = false;       // AT中 PUSHメニュー表示中
  private fireT = 0;
  private saveCustom() { localStorage.setItem(CUSTOM_KEY, JSON.stringify(this.custom)); }
  /** カットインの配色（CUTE はピンク系） */
  private cc(col: string) { return this.custom.cut === 'CUTE' ? (col === '#3ad8ff' ? '#ff8ad8' : col === '#3aff9a' ? '#ffb0e8' : '#ff5ab4') : col; }
  private vibe(ms: number | number[]) { if (this.custom.vib && 'vibrate' in navigator) try { navigator.vibrate(ms); } catch { /* 非対応端末 */ } }
  /** 暗転＋無音（実機動画: 暗転と無音が同期） */
  private async darkness(ms: number) { this.lamp('off', ms); this.lcd.blackout(ms); this.reels.setFlash('dark', ms); sound.bgm('NONE'); await sleep(ms); }

  /** 筐体ランプを一時的に別色にする（off=消灯） */
  /** 虹スイープ（筐体全体を虹の帯が走る）＋きらめき音 */
  private rbSweep(twice = false) {
    const el = this.$('.rb-sweep');
    el.classList.remove('go', 'twice'); void el.offsetWidth; el.classList.add('go'); if (twice) el.classList.add('twice');
    sound.sparkle(twice ? 10 : 7, 1047);
  }
  private lamp(color: string, ms: number) {
    const cab = this.$('.cabinet');
    if (color === 'rainbow' && cab.dataset.lamp !== 'rainbow') this.rbSweep(ms >= 2400);
    this.lampHold = true; cab.dataset.lamp = color;
    clearTimeout(this.lampT);
    this.lampT = window.setTimeout(() => { this.lampHold = false; if (this.st) this.refresh(); }, ms);
  }
  private lampT = 0;
  /** 筐体全体を一瞬光らせる */
  /** 獲得枚数の大告知（液晶＋筐体ごと光らせる） */
  private async jackpot(n: number, title?: string) {
    const cab = this.$('.cabinet');
    const tier = n >= 500 ? 3 : n >= 200 ? 2 : n >= 50 ? 1 : 0;
    if (tier >= 1) sound.riser(0.4);
    this.lamp('gold', 900);
    const cb = {
      title,
      onLand: () => { sound.hit(); this.vibe([50]); cab.classList.add('jack'); cab.dataset.jt = String(tier); },
      onTick: (k: number) => sound.tick(k),
      onFinal: () => {
        sound.jackpot(tier); this.vibe(tier >= 2 ? [90, 40, 90] : [60]);
        this.lamp('gold', 2400);
        if (tier >= 1) this.reels.setFlash('gold', 1000);
      },
    };
    if (!(this.jp3d?.ok && await this.jp3d.play(n, tier, cb))) await sleep(this.lcd.jack(n, cb));
    cab.classList.remove('jack');
  }
  private blinkCab(ms = 600) { const cab = this.$('.cabinet'); cab.classList.remove('blink'); void cab.offsetWidth; cab.classList.add('blink'); setTimeout(() => cab.classList.remove('blink'), ms); }

  private fxo!: EffectOverrides;
  /** 管理画面で調整した部品の位置・大きさ */
  lay?: LayoutApplier;
  constructor(private root: HTMLElement, private backend: Backend, private machineId: string, label: string, private onExit: (msg?: string) => void) {
    this.el = document.createElement('div');
    this.el.className = 'machine-screen m-gun';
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
    const wide = window.innerWidth / availH() > 1.05;
    const W = wide ? WIDE_W : CAB_W, H = wide ? WIDE_H : CAB_H;
    const cab = this.$('.cabinet');
    cab.classList.toggle('wide', wide);
    this.lay?.apply();
    const s = Math.min(window.innerWidth / W, availH() / H);
    cab.style.transform = `scale(${s})`;
    this.$('.cabinet-holder').style.height = `${H * s}px`;
    this.$('.cabinet-holder').style.width = `${W * s}px`;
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
    tap('.btn-push', () => this.push());
    tap('.rifle', () => this.trigger());
    this.$('.btn-exit').addEventListener('click', () => this.exit());
    this.$('.btn-mute').addEventListener('click', () => { sound.unlock(); this.$('.btn-mute').textContent = sound.toggleMute() ? '🔇' : '🔊'; });
    this.$('.btn-mute').textContent = sound.muted ? '🔇' : '🔊';
    this.$('.btn-help').addEventListener('click', () => this.$('.help').classList.toggle('show'));
    this.$('.help').addEventListener('click', () => this.$('.help').classList.remove('show'));
    this.$('.btn-custom').addEventListener('click', () => { this.renderCustom(); this.$('.custom').classList.toggle('show'); });
    this.$('.custom').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) { if (e.target === this.$('.custom')) this.$('.custom').classList.remove('show'); return; }
      const k = b.dataset.k as keyof Custom, v = b.dataset.v!;
      if (k === 'vib') this.custom.vib = v === 'ON';
      else if (k === 'sc') this.custom.sc = v === '一発告知' ? 'ONE' : 'NORMAL';
      else if (k === 'scope') this.custom.scope = (Object.keys(SCOPE_TEXT) as Custom['scope'][]).find(x => SCOPE_TEXT[x] === v) ?? 'NONE';
      else if (k) (this.custom as unknown as Record<string, string>)[k] = v;
      if (b.classList.contains('close')) this.$('.custom').classList.remove('show');
      localStorage.setItem(CUSTOM_KEY, JSON.stringify(this.custom)); this.renderCustom();
    });
  }

  private renderCustom() {
    const c = this.custom;
    const row = (k: string, label: string, vals: string[], cur: string) => `<div class="row"><label>${label}</label>${vals.map(v => `<button data-k="${k}" data-v="${v}" class="${v === cur ? 'on' : ''}">${v === '50' || v === '100' ? v + '%' : v}</button>`).join('')}</div>`;
    const it = this.lastItem;
    this.$('.custom .rows').innerHTML = `<div class="row"><label>最後の示唆アイテム</label><span class="item-last">${it ? `${ITEM_COLOR_TEXT[it.color]}の${ITEM_NAMES[it.kind]}` : 'なし'}</span></div>` + row('pre', '先告知（AT中）', ['OFF', 'CHANCE', '50', '100'], c.pre) + row('cut', 'カットイン', ['COOL', 'CUTE'], c.cut) + row('vib', '振動', ['ON', 'OFF'], c.vib ? 'ON' : 'OFF')
      + (c.ura ? row('sc', '裏: ターゲットチャンス告知', ['通常', '一発告知'], c.sc === 'ONE' ? '一発告知' : '通常')
        + row('scope', '裏: スコープカスタム（AT中）', Object.values(SCOPE_TEXT), SCOPE_TEXT[c.scope]) : '');
  }

  private onKey(e: KeyboardEvent) {
    const c = keyCommand(e); if (!c) return;
    e.preventDefault(); sound.unlock();
    if (this.snipeFire && (c.t === 'lever' || c.t === 'push' || c.t === 'trigger')) { this.snipeFire(); return; }
    if (c.t === 'lever') { if (this.phase === 'idle') kickLever(this.$('.btn-lever')); this.lever(); }
    else if (c.t === 'stop') this.stopReel(c.i);
    else if (c.t === 'bet') { if (this.phase === 'idle') { sound.bet(); this.$('.btn-bet').classList.add('lit'); } }
    else if (c.t === 'push') this.push();
    else if (c.t === 'trigger') this.trigger();
    else this.$('.help').classList.toggle('show');
  }


  private async init() {
    this.reels = new ReelView(this.$<HTMLCanvasElement>('.reels'), undefined, THEMES.iron);
    this.lcd = new GunLcd(this.$<HTMLCanvasElement>('.lcd'));
    this.fxo = new EffectOverrides(this.backend, 'gun', this.machineId); void this.fxo.load();
    this.lay = new LayoutApplier(this.backend, 'gun', this.el); void this.lay.load();
    // WIN の 3D 文字（WebGL）。three.js を先読みしておき、使えない端末は 2D のまま
    this.lcd.win3d = new Win3D(this.$('.screen'), this.$<HTMLCanvasElement>('.lcd'));
    this.lcd.win3d.preload();
    this.jp3d = new Jackpot3D(this.$('.screen'));
    void this.jp3d.preload();
    const oc = this.$<HTMLCanvasElement>('.reel-ov');
    const sc = Math.min(2.5, (window.devicePixelRatio || 1) * 1.1);
    oc.width = REELS_W * sc; oc.height = REELS_H * sc;
    this.ov = oc.getContext('2d')!; this.ov.scale(sc, sc);
    this.drawPanel();
    if (import.meta.env.DEV) Object.assign(window, { __reels: this.reels, __lcd: this.lcd });
    const loop = (now: number) => {
      if (!this.alive) return;
      this.reels.render(now);
      this.lcd.render(now);
      this.drawOverlay(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    this.hb = window.setInterval(() => void this.backend.heartbeat(this.machineId).catch(() => {}), 60_000);
    try {
      const ps = await this.backend.state(this.machineId);
      this.st = ps.state as unknown as MState; this.stats = ps.stats; this.coins = ps.coins;
      this.refresh();
      sound.bgm(this.bgmName());
      if (ps.pending) { this.toast('前回のゲームを再開します'); this.startGame(ps.pending as unknown as Decision, true); }
      else { this.phase = 'idle'; this.lcd.message(this.st.replay ? 'REPLAY' : 'レバーオンで遊技開始', '#ff9a1f', 2500); }
    } catch (e) {
      this.onExit(e instanceof Error ? e.message : '読み込みに失敗しました');
    }
  }

  private bgmName() {
    const m = this.st.mode;
    return m === 'SC' || m === 'LAC' || m === 'EP' ? 'CZ' : m === 'SP' ? 'OD' : m === 'PB' ? 'LJ' : m === 'CHG' ? 'NORMAL' : m;
  }

  /** 通常時ステージ: 高確=酒場/公園、CZ前兆=司令塔、本前兆=前線基地 */
  private stage() {
    const s = this.st;
    if (s.mode !== 'NORMAL' && s.mode !== 'CHG') return '荒野';
    const near = s.czGoal ? s.czGoal - s.lcdG : 999;
    if (near > 0 && near <= 8) return near <= 3 ? '前線基地' : '司令塔';
    if (s.high > 0) return s.games % 2 ? '酒場' : '公園';
    return Math.floor(s.lcdG / 60) % 2 ? '廃都' : '荒野';
  }

  private refresh() {
    const s = this.st;
    Object.assign(this.lcd.hud, {
      mode: s.mode, lcdG: s.lcdG, lcdMode: s.lcdMode, high: s.high > 0, stage: this.stage(), remain: s.remain, chainGot: s.chainGot,
      wins: s.wins, pbRight: s.pbRight, czLeft: s.czLeft, czPts: s.czPts, czEnd: s.czEnd, chgLeft: s.chgLeft, epLeft: s.epLeft,
      scLeft: s.scLeft, scPts: s.scPts, lacLeft: s.lacLeft, spKind: s.spKind, spLeft: s.spLeft, spGot: s.spGot,
      pbLeft: s.pbLeft, pbPts: s.pbPts, ultima: s.ultima, uatCount: s.uatCount, pullback: s.pullback, sets: s.sets,
    });
    this.$('.seg-credit').textContent = String(Math.min(99999, this.coins));
    this.$('.seg-pay').textContent = String(this.lastPay);
    this.$('.seg-game').textContent = String(s.sinceHit);
    this.$('.cabinet').dataset.mode = s.mode;
    const chain = CHAIN.includes(s.mode);
    this.$('.ib-l').textContent = chain ? `LAST ${Math.max(0, s.remain)}枚` : `GAME ${s.lcdG}G`;
    this.$('.ib-r').textContent = chain ? `TOTAL ${s.chainNet >= 0 ? '+' : ''}${s.chainNet}枚` : `Result ${s.sinceHit}G`;
    if (!this.lampHold) this.$('.cabinet').dataset.lamp = s.mode === 'NORMAL' && s.high > 0 ? 'pink' : LAMP[s.mode] ?? 'red';
    this.$('.cabinet').classList.toggle('pullback', s.mode === 'NORMAL' && s.pullback > 0);
    const st = this.stats;
    this.$('.data').innerHTML = `
      <div><b>${s.games}</b><span>総回転</span></div>
      <div class="c-cz"><b>${st.cz ?? 0}</b><span>CZ</span></div>
      <div class="c-at"><b>${st.at}</b><span>AT</span></div>
      <div class="c-uat"><b>${st.uat}</b><span>上位AT</span></div>
      <div><b>${s.sinceHit}</b><span>AT間G</span></div>`;
    this.$('.mode-name').textContent = s.mode === 'SP' ? SP_NAMES[s.spKind] : MODE_NAMES[s.mode];
    this.$('.replay-lamp').classList.toggle('on', s.replay);
    // 弾丸カウンター
    this.showItemBox(s.item ?? null, false);
    this.$('.bullets').innerHTML = Array.from({ length: BULLET_MAX }, (_, i) => `<i class="${i < s.bullets ? 'on' : ''}"></i>`).join('');
  }

  /** 告知ランプ（バレットランプ）点灯 */
  private noticeLamp(color: 'gold' | 'rainbow' | 'green' = 'rainbow', quiet = false) {
    const el = this.$('.b-lamp');
    el.dataset.c = color; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    if (!quiet) { sound.stopSpecial(); this.vibe([60, 40, 120]); this.lamp(color === 'green' ? 'green' : 'rainbow', 1600); }
  }
  private clearNoticeLamp() { const el = this.$('.b-lamp'); el.classList.remove('on'); delete el.dataset.c; }

  /** 裏ボタン（PUSH/トリガー）で1回だけ告知を試す。当たっていない時は何も起きない（ハズレは確定しない） */
  private tryUra(rate: number) {
    const u = this.ura;
    if (!u || u.used || this.phase === 'idle') return false;
    u.used = true;
    if (u.kind === 'SHOOT') return false;
    if (u.win && Math.random() < rate) {
      this.noticeLamp(u.kind === 'CZ' ? 'gold' : 'rainbow');
      if (u.kind === 'JUDGE') this.lcd.stamp('HIT!!', '#ffd23f', 900);
    }
    return true;
  }

  /** PUSHボタン: 裏ボタン・AT中メニュー・バトル応援・通常時はモード示唆ランプ */
  /** スナイプ演出の「撃て!」待ち中はキー・ボタンでも発射できる */
  private snipeFire: (() => void) | null = null;
  private push() {
    if (this.snipeFire) { this.snipeFire(); return; }
    const m = this.st?.mode;
    // 「撃ち抜け!」待ちはPUSHでも発射できる
    if (this.pullOn && this.pullResolve) { this.$('.rifle').classList.add('fire'); setTimeout(() => this.$('.rifle').classList.remove('fire'), 450); sound.hit(); this.hidePullFx(true); return; }
    sound.stepup(2);
    const p = this.$('.btn-push');
    // ターゲットチャンス突入画面（または1G目の開始前）: 告知モード切替
    if (this.scIntro || (m === 'SC' && this.st.scLeft === SC_GAMES && this.phase === 'idle')) {
      this.custom.sc = this.custom.sc === 'ONE' ? 'NORMAL' : 'ONE'; this.custom.ura = true; this.saveCustom();
      this.lcd.neon(this.custom.sc === 'ONE' ? '一発告知' : '通常告知', this.custom.sc === 'ONE' ? '#ffd23f' : '#3ad8ff', 1400,
        this.custom.sc === 'ONE' ? '勝利ならレバーオンで告知!' : 'ジャッジは最後まで分からない');
      sound.cutin(); return;
    }
    // AT中（遊技待ち）: メニューの開閉。開いている間はトリガーでスコープカスタム切替
    if ((m === 'AT' || m === 'UAT') && this.phase === 'idle') { this.toggleAtMenu(); return; }
    // ジャッジゲーム・司令塔ステージのレバーオン後: 裏ボタン（50%）
    if (this.ura && (this.ura.kind === 'JUDGE' || this.ura.kind === 'CZ')) { if (this.tryUra(this.ura.kind === 'CZ' ? 0.6 : 0.5)) return; }
    if (m === 'SC' || m === 'PB' || m === 'CZ') { this.lcd.flash('#fff', 200); this.lcd.shake(10, 300); this.lcd.message('狙い撃て!!', '#ff9a1f', 1000); }
    else if (m === 'NORMAL' && this.st.pullback === 0 && this.st.games > 0) {
      const lm = this.st.lcdMode;
      const col = lm === 'H' ? 'purple' : lm === 'D' ? 'red' : lm === 'C' ? 'green' : Math.random() < 0.5 ? 'white' : 'blue';
      p.dataset.lamp = col; setTimeout(() => { delete p.dataset.lamp; }, 1500);
      this.lcd.message(col === 'purple' ? 'モードアップの予感…!?' : col === 'red' ? '期待できそう!' : '索敵続行中', '#fff', 1500);
    } else { this.lcd.message('索敵続行中', '#fff', 1200); }
  }

  /** 「銃を引け!」演出: 画面にライフルが現れ、銃口に光が集まる。トリガーで発射 */
  private pullOn = false;
  /** ジャッジゲーム中（全停止後のサークル命中で「撃ち抜け!」） */
  private judge: { gold: boolean } | null = null;
  private pullResolve: (() => void) | null = null;
  /** 「撃ち抜け!」を出してトリガーを待つ（引かなければ一定時間で自動発射） */
  private waitShot(gold: boolean) {
    return new Promise<void>(res => {
      this.showPullFx(gold ? 'gold' : 'cyan', 'JUDGE', '撃ち抜け!');
      const auto = window.setTimeout(() => { if (this.pullOn) { this.$('.rifle').classList.add('fire'); this.hidePullFx(true); sound.hit(); } }, 6000);
      this.pullResolve = () => { clearTimeout(auto); this.pullResolve = null; window.setTimeout(res, 650); };
    });
  }
  private pullT = 0;
  private showPullFx(color: 'gold' | 'cyan', kind: 'JUDGE' | 'SCOPE', text = '銃を引け!') {
    const el = this.$('.pull-fx');
    el.querySelector('.pf-text span')!.textContent = text;
    el.dataset.c = color; el.dataset.k = kind;
    el.classList.remove('shot', 'out'); void el.offsetWidth; el.classList.add('show');
    this.pullOn = true; clearTimeout(this.pullT);
    this.$('.rifle').classList.add('ready');
    this.lamp(color === 'gold' ? 'gold' : 'cyan', 1800);
    sound.cutin(); setTimeout(() => this.pullOn && sound.stepup(3), 500);
  }
  private hidePullFx(shot: boolean) {
    if (!this.pullOn) return;
    const done = this.pullResolve; if (done) done();
    this.pullOn = false;
    this.$('.rifle').classList.remove('ready');
    const el = this.$('.pull-fx');
    el.classList.add(shot ? 'shot' : 'out');
    if (shot) { this.lcd.flash('#fff', 180); this.lcd.shake(14, 350); }
    clearTimeout(this.pullT);
    this.pullT = window.setTimeout(() => el.classList.remove('show', 'shot', 'out'), shot ? 700 : 350);
  }

  private toggleAtMenu(force?: boolean) {
    this.atMenu = force ?? !this.atMenu;
    const el = this.$('.at-menu');
    el.classList.toggle('show', this.atMenu);
    if (this.atMenu) this.renderAtMenu();
  }
  private renderAtMenu() {
    this.$('.at-menu').innerHTML = `<h4>MENU</h4><p>スコープカスタム: <b>${SCOPE_TEXT[this.custom.scope]}</b></p><small>ライフルのトリガー（T）で切替 / PUSH（P）で閉じる</small>`;
  }

  /** ライフル型ギミック: ジャッジゲームの裏ボタン（80%）／スコープ演出の発砲／AT中メニューの切替 */
  private trigger() {
    if (this.snipeFire) { this.snipeFire(); return; }
    const r = this.$('.rifle');
    r.classList.remove('fire'); void r.offsetWidth; r.classList.add('fire'); clearTimeout(this.fireT); this.fireT = window.setTimeout(() => r.classList.remove('fire'), 450);
    sound.hit(); this.lcd.flash('#ffe0a0', 120);
    if (this.atMenu) {
      const order: Custom['scope'][] = ['NONE', 'LAMP', 'SHOOT'];
      this.custom.scope = order[(order.indexOf(this.custom.scope) + 1) % 3]; this.custom.ura = true; this.saveCustom();
      this.renderAtMenu(); this.lcd.message(`スコープカスタム: ${SCOPE_TEXT[this.custom.scope]}`, '#ffd23f', 1400); return;
    }
    if (this.pullOn) this.hidePullFx(true);
    if (this.ura?.kind === 'SHOOT' && !this.ura.used) {
      this.ura.used = true; r.classList.remove('ready');
      this.lcd.shake(12, 300); this.vibe(80);
      if (this.ura.win) { this.lcd.title('TARGET CHANCE', '当選濃厚!!', this.cc('#3aff9a'), 1800); this.noticeLamp('green'); }
      else this.lcd.message('MISS…', '#9aa', 1000);
      return;
    }
    if (r.classList.contains('ready')) { r.classList.remove('ready'); this.lcd.stamp('FIRE!', '#ffe0a0', 700); this.lcd.shake(12, 300); this.vibe(80); }
    if (this.ura?.kind === 'JUDGE') this.tryUra(0.8);
    this.lcd.scope(900);
  }

  private setStopLamps() {
    [0, 1, 2].forEach(i => {
      const b = this.$(`.btn-stop[data-i="${i}"]`);
      const active = this.phase === 'spin' && this.reels.canStop(i) && !this.presses.some(p => p.reel === i);
      b.classList.toggle('lit', active);
      const n = this.lcd.naviOrder ? this.lcd.naviOrder.indexOf(i) + 1 : 0;
      b.querySelector('i')!.textContent = n && active ? String(n) : '';
      b.classList.toggle('navi', active && n === 1 + this.presses.length);
    });
    this.$('.btn-lever').classList.toggle('lit', this.phase === 'idle');
  }

  private async lever() {
    if (this.phase !== 'idle') { if (this.phase === 'fx') this.queuedLever = true; return; }
    const wait = WAIT_MS - (performance.now() - this.lastStart);
    this.phase = 'lever';
    if (this.atMenu) this.toggleAtMenu(false);
    sound.lever();
    this.$('.btn-bet').classList.remove('lit');
    if (wait > 0) { this.$('.wait-lamp').classList.add('on'); await sleep(wait); this.$('.wait-lamp').classList.remove('on'); }
    try {
      const r = await this.backend.lever(this.machineId);
      this.coins = r.coins;
      this.st = r.state as unknown as MState;
      this.fxo.beginGame(this.st, this.st.mode, this.$('.screen'), this.$('.cabinet'));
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
    this.circles = d.circles; this.circleShown = false;
    this.lastStart = performance.now();
    this.lcd.clearEffects();
    this.lcd.aimText = null;
    this.ura = null; this.clearNoticeLamp(); this.judge = null;
    const begin = () => {
      this.queuedLever = false;
      this.reels.start([0, 70, 140]);
      sound.reelStart();
      this.phase = 'spin';
      if (d.navi !== null) this.lcd.naviOrder = d.order ?? [d.navi, ...[0, 1, 2].filter(x => x !== d.navi)];
      // 色目押しナビ（レアベル）／サークル出現時の狙え表示（命中するかは目押し次第）
      if (d.circles?.sym) { this.lcd.aimText = `中・右に${CNAVI_SYMS[d.circles.sym] ?? '7'}を狙え!`; this.lamp('rainbow', 1500); sound.cutin(); }
      else if (d.circles?.sevens.length) this.lcd.aimText = '7を狙え!';
      else if (d.circles) this.lcd.aimText = 'サークルにバレットを狙え!';
      if (this.judge) this.lcd.aimText = 'サークルに止めろ!';
      setTimeout(() => this.setStopLamps(), 260);
    };
    if (d.freeze && !resumed) {
      this.phase = 'fx';
      sound.bgm('NONE'); sound.premium();
      // 暗転（筐体ランプ消灯）→ノイズ→リール逆回転→緑の閃光→爆発
      this.lamp('off', 5200);
      this.reels.setFlash('dark', 3000);
      this.lcd.freezeFx(5200);
      setTimeout(() => this.reels.reverse(), 1400);
      setTimeout(() => { this.reels.setFlash('green', 2200); this.lcd.say(RAY, line('FREEZE'), 2200); }, 3000);
      setTimeout(() => {
        this.reels.reels.forEach(r => { r.state = 'stop'; });
        const inChain = CHAIN.includes(d.mode);
        this.lcd.burst('#ffd23f', 1000); this.lcd.shake(14, 500); this.blinkCab(900); this.lamp('rainbow', 4000);
        this.lcd.title(inChain ? 'SNIPER ATTACK' : 'PREMIUM CHERRY', inChain ? '上乗せ特化確定!!' : 'IRON RUSH + SNIPER ATTACK確定!!', 'rainbow', 3500);
        sound.fanfare('uat'); this.reels.setFlash('rainbow', 2500);
        setTimeout(begin, 900);
      }, 5200);
      return;
    }
    if (!resumed) this.leverFx(d);
    begin();
  }

  private leverFx(d: Decision) {
    const acts = d.acts.map(a => a.t);
    const strong = d.role === 'CH_S' || d.tier === 'STRONG' || acts.some(t => ['AT_WIN', 'THE_END', 'SP', 'PULLBACK'].includes(t));
    const mid = d.role === 'CH_W' || d.role === 'CR' || d.role === 'CHANCE' || acts.some(t => ['CZ', 'CHG', 'ADD', 'SC', 'HIGH'].includes(t));
    const r = Math.random();
    if ((d.mode === 'NORMAL' || d.mode === 'CHG') && (this.stage() === '司令塔' || this.stage() === '前線基地')) {
      // 裏: 前兆ステージの第2停止までにPUSH → ランプ点灯でCZ当選濃厚
      this.ura = { kind: 'CZ', win: acts.includes('CZ') || acts.includes('AT_WIN'), used: false };
    }
    if (['NORMAL', 'CHG', 'CZ', 'EP'].includes(d.mode)) {
      if (strong) {
        if (r < 0.35) { this.lcd.stepup(3 + Math.floor(Math.random() * 3)); for (let i = 0; i < 5; i++) setTimeout(() => sound.stepup(i), i * 380); }
        else if (r < 0.6) { this.lcd.neon('LOCK ON', '#3ad8ff', 1500); this.lamp('cyan', 1500); sound.cutin(); }
        else if (r < 0.85) { this.lcd.cutin('TARGET LOCK!!', '#ff3b1f'); this.reels.setFlash('strobe', 600); this.lamp('red', 900); sound.cutin(); }
        else { this.reels.setFlash('sweep', 1000); this.lamp('rainbow', 1000); sound.stopSpecial(); }
      } else if (mid) {
        if (r < 0.35) { const n = 2 + Math.floor(Math.random() * 2); this.lcd.stepup(n); for (let i = 0; i < n; i++) setTimeout(() => sound.stepup(i), i * 380); }
        else if (r < 0.6) { this.lcd.scope(1000); sound.cutin(); }
        else if (r < 0.75) { this.lcd.neon('CHANCE', '#3ad8ff', 1300); this.lamp('cyan', 1200); sound.stepup(1); }
      } else if (r < 0.05) { this.lcd.stepup(1 + Math.floor(Math.random() * 2)); sound.stepup(0); }
    } else if (CHAIN.includes(d.mode)) {
      // AT中の予告音: レア役期待度50%以上
      if ((d.role === 'CH_W' || d.role === 'CR' || d.role === 'CHANCE' || d.role === 'CH_S') ? r < 0.7 : r < 0.04) sound.stopSpecial();
      const scope = d.mode === 'AT' || d.mode === 'UAT' ? this.custom.scope : 'NONE';
      const scWon = acts.includes('SC');
      if (scope === 'LAMP') { if (scWon) setTimeout(() => this.noticeLamp('green', true), 400 + Math.random() * 900); }
      else if (scope === 'SHOOT') {
        // レア役・当選時・時々: スコープを覗く → トリガーを引いてロゴが出れば当選濃厚
        const rareRole = ['CH_W', 'CH_S', 'CR', 'CHANCE'].includes(d.role);
        if (scWon || rareRole || r < 0.04) {
          this.ura = { kind: 'SHOOT', win: scWon, used: false };
          this.lcd.scope(2200); this.showPullFx(scWon && Math.random() < 0.5 ? 'gold' : 'cyan', 'SCOPE');
        }
      } else if (scWon && r < 0.7) { this.lcd.neon('CHANCE', this.cc('#3aff9a'), 1500, 'ターゲットチャンスの予感…'); this.lamp('green', 1500); sound.cutin(); }
      // 先告知カスタム（抽選結果は変えず、レバーオン時の結果から告知するだけ）
      const rare = ['CH_W', 'CH_S', 'CR', 'CHANCE'].includes(d.role), hasAdd = d.acts.some(a => a.t === 'ADD');
      const pre = this.custom.pre;
      const show = pre === 'CHANCE' ? rare && r < 0.6 : pre === '100' ? hasAdd : pre === '50' ? hasAdd || (rare && r < 0.35) : false;
      if (show) { this.lcd.neon('CHANCE', '#ffffff', 1400, pre === '100' ? '上乗せ確定!' : pre === 'CHANCE' ? 'レア役以上!' : ''); sound.stepup(3); this.vibe(120); }
      const add = d.acts.find(a => a.t === 'ADD') as { n: number; kind?: string } | undefined;
      if (add?.kind === 'BREAK') { this.lcd.cutin('BULLET BREAK', '#ffb020', '200枚以上の上乗せ!!'); sound.cutin(); }
      const res = d.acts.find(a => a.t === 'SC_RESULT' || a.t === 'PB_RESULT') as { win: boolean; skill?: boolean; need?: number } | undefined;
      if (res?.skill) {
        // ターゲットチャンス・ファントムバトルのジャッジ: 勝敗は目押しだけで決まる（先告知なし）
        const nc = d.circles?.cells.length ?? 1;
        this.lcd.neon('サークルに止めろ!', d.mode === 'PB' ? '#d070ff' : '#3ad8ff', 2200,
          d.mode === 'PB' ? `サークル${nc}個  ${res.need ?? 3}発以上 or 赤サークルの7で勝利!` : `サークル${nc}個  止めた数で報酬UP!`);
        this.lamp('cyan', 1600); sound.cutin();
        this.judge = { gold: false };
      } else if (res) {
        const isSC = d.mode === 'SC';
        if (isSC && this.custom.sc === 'ONE') {
          // 裏: 一発告知モード。勝利（レバー時点で確定分）ならレバーオンでランプ、それ以外は静かに
          if (res.win) setTimeout(() => this.noticeLamp('rainbow'), 350);
          this.lcd.neon('LOCK ON', '#3ad8ff', 1400, '一発告知モード');
        } else {
          // ジャッジゲーム: まず「サークルに止めろ!」。PUSH=50% / トリガー=80%で勝利を先告知（裏ボタン）
          this.lcd.neon('サークルに止めろ!', res.win && Math.random() < 0.5 ? '#ffd23f' : '#3ad8ff', 2200, 'バレットをサークルへ!');
          this.lamp('cyan', 1600); sound.cutin();
          this.ura = { kind: 'JUDGE', win: res.win, used: false };   // ファントムバトルのジャッジ（ターゲットチャンスは目押しのみで告知なし）
          if (res.win && Math.random() < 0.4) this.reels.setFlash('rainbow', 800);
        }
        // 全停止でサークルにバレット（7）が止まれば「撃ち抜け!」へ
        this.judge = { gold: res.win && Math.random() < 0.5 };
      }
    }
    if (this.circles) sound.stepup(1);
  }

  private stopReel(i: number) {
    if (this.ura?.kind === 'CZ' && this.presses.length >= 2) this.ura.used = true;
    const d = this.d;
    if (this.phase !== 'spin' || !d || !this.reels.canStop(i) || this.presses.some(p => p.reel === i)) return;
    const press = this.reels.pressPos(i);
    const pressed = [...this.presses.map(p => p.reel), i];
    const target = decideStop(i, press, this.stopped, targetsAt(d.role, d.flag, pressed, d.order ?? null), IRON_REELS, d.circles);
    this.stopped[i] = target;
    this.presses.push({ reel: i, pos: press });
    const n = this.presses.length;
    this.reels.stop(i, target, () => {
      const special = n === 3 && (d.role === 'CH_S' || d.tier === 'STRONG') && Math.random() < 0.5;
      special ? sound.stopSpecial() : sound.stop(i);
      // 1確目: サークル出現時に左リール上段へ緑7（命中のチャンスがあるゲームだけ止まる）
      if (i === 0 && d.circles?.g7 && IRON_REELS.windows[0][target][0] === 'G7') {
        this.lcd.neon('1確!!', '#3aff9a', 1200, '緑7停止'); this.lamp('green', 1200); sound.stopSpecial();
      }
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
    this.$('.rifle').classList.remove('ready'); this.hidePullFx(false);
    if (this.ura) this.ura.used = true;   // 裏ボタンの先告知は全停止まで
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
      if (e.t === 'AT_START') this.stats.at++;
      if (e.t === 'UAT_START') this.stats.uat++;
      if (e.t === 'CZ_START') this.stats.cz = (this.stats.cz ?? 0) + 1;
    }
    if (r.eval.lines.length) this.reels.showWins(r.eval.lines.map(l => ({ line: l.line, color: WIN_COLOR[l.id] })));
    const w = r.eval.wins;
    if (w.includes('BL')) sound.bell();
    else if (w.includes('RP')) sound.replay();
    else if (w.includes('CH_CORNER') || w.includes('CH_CENTER')) sound.cherry();
    else if (w.includes('CR') || w.includes('CHANCE')) sound.chance();
    if (r.pay) setTimeout(() => sound.payout(r.pay), 150);
    // サークル命中（サーバーが実際の停止形から判定した結果）
    const ce = r.events.find(e => e.t === 'CIRCLES') as { hits: number[]; sevens: number[] } | undefined;
    if (this.circles && ce) this.circles = { ...this.circles, hits: ce.hits, sevens: ce.sevens };
    if (this.circles && (this.circles.hits.length || this.circles.sevens.length)) {
      this.circleShown = true; sound.hit(); this.lcd.flash('#ffe0a0', 140);
      if (this.circles.sevens.length) { this.reels.setFlash('rainbow', 1200); this.lcd.burst('#ffd23f'); this.lamp('rainbow', 1500); this.blinkCab(); sound.fanfare('small'); }
    }
    if (this.judge) {
      const landed = !!this.circles && (this.circles.hits.length + this.circles.sevens.length) > 0;
      const gold = this.judge.gold || !!this.circles?.sevens.length;
      this.judge = null;
      if (landed) {
        this.phase = 'fx';
        this.lcd.stamp(this.circles!.sevens.length ? '7 HIT!!' : 'BULLET IN!', '#ffe0a0', 900); await sleep(650);
        const ev = r.events as unknown as GameEvent[];
        const sc = ev.find(e => e.t === 'SC_END') as { win: boolean; reward: string; n: number } | undefined;
        const pb = ev.find(e => e.t === 'PB_END') as { win: boolean; kind: string } | undefined;
        const reward = sc?.win ? (sc.reward === 'COIN' ? `+${sc.n}枚` : SP_NAMES[sc.reward as keyof typeof SP_NAMES] ?? 'WIN')
          : pb?.win ? SP_NAMES[pb.kind as keyof typeof SP_NAMES] ?? 'WIN' : null;
        if (reward && !(this.fxo.has('SNIPE') && await this.fxo.play('SNIPE', this.$('.screen'), this.$('.cabinet')))) await playSnipe(this.$('.cabinet'), { gold, reward, sub: 'WIN', vibe: p => this.vibe(p), onArm: f => { this.snipeFire = f; } });
      }
    }
    if (['CH_S', 'CHANCE', 'CR', 'CH_W'].includes(d.role) && ['NORMAL', 'CHG', 'CZ', 'EP'].includes(prev)) {
      const name = d.tier === 'PREMIUM' ? 'プレミアムチェリー' : d.tier === 'STRONG' ? '強チャンス目' : ROLE_LABEL[d.role];
      this.lcd.message(name + '!', d.role === 'CH_S' || d.tier ? '#ff3b1f' : '#3ad06a', 1400);
    }
    this.phase = 'fx';
    this.refresh();
    await this.playEvents(r.events as unknown as GameEvent[], d);
    sound.bgm(this.bgmName());
    this.refresh();
    this.phase = 'idle';
    this.setStopLamps();
    if (this.queuedLever) { this.queuedLever = false; void this.lever(); }
  }

  private async playEvents(events: GameEvent[], d: Decision) {
    await this.fxo.afterStop(this.$('.screen'), this.$('.cabinet'));
    const adds = events.reduce((n, e) => n + (e.t === 'ADD' ? e.n : 0), 0);
    const charge = events.reduce((n, e) => n + (e.t === 'CHARGE' ? e.n : 0), 0);
    const L = this.lcd;
    for (const e of events) {
      // 管理画面で差し替えた演出（replace なら元の演出は行わない）
      if (this.fxo.has(slotKey(e)) && await this.fxo.play(slotKey(e), this.$('.screen'), this.$('.cabinet'))) continue;
      switch (e.t) {
        case 'HIGH': if (Math.random() < 0.3) L.message('空気が変わった…?', '#ffb080', 1200); break;
        case 'BULLET': {
          const bx = this.$('.bullet-box'); bx.classList.remove('up'); void bx.offsetWidth; bx.classList.add('up');
          if (e.n >= BULLET_MAX) { L.message('弾丸MAX! CZ抽選!', '#ffb020', 1400); sound.chance(); await sleep(700); }
          break;
        }
        case 'CHG_START': L.cutin('GUN CHARGE', this.cc('#3ad8ff'), '液晶ゲーム数 大量加算のチャンス!'); L.say(RAY, line('CHG')); this.lamp('green', 1600); sound.cutin(); await sleep(1500); break;
        case 'CHG_END': L.message('ガンチャージ終了', '#fff', 1400); await sleep(700); break;
        case 'CZ_START': {
          // 前兆バトル: VS → WIN → CZタイトル
          const [en] = ENEMIES[Math.floor(Math.random() * ENEMIES.length)];
          L.vs(RAY, en, 1700); sound.cutin(); await sleep(1700);
          L.win('CZ突入!!'); this.lamp('rainbow', 2000); this.blinkCab(); sound.fanfare('small'); this.vibe([60, 40, 60]); await sleep(1800);
          L.flare('#3aff9a'); this.lamp('green', 1800); L.say(RAY, line('CZ'), 3000);
          L.cutin('SQUAD FIGHT', this.cc('#3ad8ff'), e.why === '規定ゲーム数' ? '前半10G＋ジャッジ4G  成功期待度 約55%' : `${e.why}契機! 成功期待度 約55%`); sound.cutin(); sound.bgm('CZ'); await sleep(1600); break;
        }
        case 'THE_END': L.burst('#ff3a3a'); this.lamp('rainbow', 2600); L.title('LAST SHOT MODE', 'AT確定!!', 'rainbow', 2600); sound.fanfare('uat'); await sleep(2400); break;
        case 'CZ_JUDGE': L.neon('NEXT JUDGE', '#ffd23f', 1500, 'ヒビの数で当落告知!'); this.lamp('gold', 1500); sound.cutin(); await sleep(1200); break;
        case 'CZ_END':
          if (e.win) {
            if (e.rev || Math.random() < 0.3) await this.darkness(900);
            L.stamp('CLEAR', '#ffffff', 900); this.lamp('red', 900); await sleep(800);
            L.burst(); L.win(e.rev ? '逆転勝利!!' : 'IRON RUSH確定!!'); this.reels.setFlash('rainbow', 1500); this.lamp('rainbow', 2400); this.blinkCab(); sound.fanfare('small'); this.vibe([80, 50, 80]); await sleep(2600);
          } else { L.lose('撃ち抜けず…'); L.say(RAY, line('CZ_LOSE'), 2200); this.lamp('off', 1200); sound.lose(); await sleep(1400); }
          break;
        case 'EP_START': L.title('荒野の一騎討ち', '40G後 IRON RUSH確定!!', '#c060ff', 3000); sound.fanfare('at'); await sleep(2800); break;
        case 'AT_START':
          if (e.why !== 'セット継続' && e.why !== 'ストック' && e.why !== '裏継続') { L.atTitle('IRON RUSH', '差枚数管理型AT  純増約3.6枚/G', false, 2400); this.lamp('red', 2400); await sleep(2300); }
          this.reels.setFlash('rainbow', 1500); L.burst('#ff9a1f'); this.lamp('rainbow', 2600); this.blinkCab(); L.say(RAY, line('AT'), 3000);
          L.title(e.why === 'セット継続' || e.why === 'ストック' || e.why === '裏継続' ? 'NEXT SET' : 'IRON RUSH', `初期差枚 ${e.remain}枚!!`, '#ff9a1f', 3200);
          sound.fanfare('at'); await sleep(3000); break;
        case 'STOCK': L.message('セットストック獲得!', '#ffd23f', 1500); await sleep(600); break;
        case 'CONT': L.title('CONTINUE', `${e.why}!!`, 'rainbow', 2400); sound.fanfare('uat'); await sleep(2200); break;
        case 'AT_HIGH': if (Math.random() < 0.5) L.message('高確率ゾーン突入!?', '#ff9a1f', 1200); break;
        case 'SC_START': {
          this.scIntro = true; setTimeout(() => { this.scIntro = false; }, 4200);
          if (Math.random() < 0.5 || !this.custom.ura) L.message('PUSHで告知モード切替', '#ffe0a0', 1600);
          L.flare('#3aff9a'); this.lamp('green', 1800);
          L.cutin('TARGET CHANCE', this.cc('#3aff9a'), `${e.why}契機! 勝利期待度 約50%`); sound.cutin(); await sleep(1500);
          if (events.some(x => x.t === 'BOSS')) break;   // 強敵はBOSSイベントで紹介
          const [en, sub] = ENEMIES[Math.floor(Math.random() * ENEMIES.length)];
          L.enemy(en, sub); sound.stepup(2); await sleep(1700);
          L.say(RAY, line('SC'), 2600); break;
        }
        case 'SC_END':
          if (e.win) {
            L.stamp(Math.random() < 0.5 ? 'HEAD SHOT' : 'THE END', '#ffffff', 1000); this.lamp('rainbow', 1800); this.lcd.flash('#fff', 120); await sleep(900);
            this.reels.setFlash('rainbow', 1500); this.lamp('rainbow', 2600); this.blinkCab(); L.burst();
            if (e.reward === 'COIN') await this.jackpot(e.n, 'TARGET DOWN!!');
            else { L.win(`特化ゾーン ${SP_NAMES[e.reward]}!!`); sound.fanfare('at'); this.vibe([80, 50, 80]); await sleep(2600); }
            L.say(RAY, line('SC_WIN'), 2000);
          } else { L.lose('撃ち抜けず…'); L.say(RAY, line('SC_LOSE'), 2000); this.lamp('off', 1000); sound.lose(); await sleep(1400); }
          break;
        case 'PB_RIGHT': L.title('3 WINS!!', 'ファントムバトル権利獲得!!', 'rainbow', 3000); sound.fanfare('uat'); await sleep(2800); break;
        case 'LAC_START': this.lamp('gold', 1500); L.cutin('LAST CHANCE', '#ffd23f', 'レア役で継続CHANCE!?'); sound.cutin(); await sleep(1500); break;
        case 'SP_START': L.burst('#9a4aff'); this.lamp('purple', 2800); this.blinkCab(); L.title(SP_NAMES[e.kind], '上乗せ特化ゾーン突入!!', e.kind === 'BE' ? 'rainbow' : '#7a4aff', 2800); sound.fanfare('uat'); await sleep(2600); break;
        case 'SP_END': await this.jackpot(e.got, `${SP_NAMES[e.kind]} RESULT`); break;
        case 'PB_START': L.flare('#d070ff'); this.lamp('purple', 1800); L.cutin('PHANTOM BATTLE', '#d070ff', e.ultima ? '覚醒! 2発止めれば勝利' : '上位ATをかけた5G  目押しで決着!'); sound.cutin(); await sleep(1500);
          L.say('ファントム', 'その銃で、俺を撃てるか？', 2400, true); await sleep(1300); L.say(RAY, line('PB'), 2400); await sleep(600); break;
        case 'PB_END':
          if (e.win) {
            await this.darkness(1300);   // 暗転＋無音
            L.stamp('THE END', '#ffffff', 1000); this.lcd.flash('#fff', 160); await sleep(900);
            L.burst(); L.win(e.kind === 'BE' ? 'BLADE END!!' : 'PHANTOM DOWN!!'); this.reels.setFlash('rainbow', 1500); this.lamp('rainbow', 2400); this.blinkCab(); sound.fanfare('at'); this.vibe([120, 60, 120]); await sleep(2700);
            L.say(RAY, line('PB_WIN'), 2000);
          } else { L.lose('撃ち抜けず…'); sound.lose(); await sleep(1500); }
          break;
        case 'UAT_START':
          L.atTitle('IRON RUSH ∞', '上位AT  純増約7.2枚/G', true, 2600); this.lamp('rainbow', 2600); this.reels.setFlash('white', 2400); await sleep(2500);
          this.reels.setFlash('rainbow', 2500); L.burst('#fff2b0'); this.lamp('rainbow', 3400); this.blinkCab(900); L.say(RAY, line('UAT'), 3000);
          L.title('IRON RUSH ∞', `上位AT 差枚${e.remain}枚${e.ultima ? ' [覚醒]' : ''}`, 'rainbow', 3400); sound.fanfare('uat'); await sleep(3200); break;
        case 'AT_END': L.say(RAY, line('END'), 3000); L.title('RESULT', `${e.got}枚 獲得`, '#ffd23f', 3000); sound.fanfare('small'); await sleep(2800); break;
        case 'END_SCREEN': if (e.kind !== 'default') { L.message(`終了画面: ${END_SCREEN_TEXT[e.kind] ?? e.kind}`, '#ffe0a0', 2600); await sleep(1500); } break;
        case 'TROPHY': this.showTrophy(e.color); break;
        case 'PULLBACK': await this.darkness(800); L.burst(); this.lamp('rainbow', 2600); this.blinkCab(); L.title('引き戻し!!', 'IRON RUSH 再突入!!', 'rainbow', 2600); sound.fanfare('uat'); await sleep(2400); break;
        case 'HOLES': L.message(`弾痕 ${e.n}/${THE_END_HOLES}`, '#3ad8ff', 1000); break;
        case 'SC_STOCK': L.neon('STOCK', '#ffd23f', 1300, `ターゲットチャンス ストック ${e.n}`); sound.add(); await sleep(900); break;
        case 'ITEM': this.showItemBox({ kind: e.kind, color: e.color }, true); await sleep(900); break;
        case 'RP_FLASH': this.reels.setFlash('strobe', 1400); this.lcd.flash('#d0001a', 220); this.lamp('red', 1400); sound.cutin(); this.vibe(160); break;
        case 'BOSS': L.flare('#ff2040'); this.lamp('red', 1800); L.enemy('BLACK REAPER', '黒衣の死神 ― 撃破で上位CZ権利!!'); sound.stepup(3); this.vibe([80, 40, 80]); await sleep(1800);
          L.say('リーパー', 'ここで終わりだ。', 2200, true); await sleep(900); break;
        case 'SC_CIRCLES': L.message(`サークル獲得 ×${e.n}`, '#3aff9a', 900); break;
        case 'GOAL': case 'CHARGE': case 'ADD': case 'FREEZE': break;
      }
    }
    void d;
    if (charge > 0) { L.bigAdd(charge, 'G'); sound.add(); this.lamp('cyan', 1400); await sleep(1300); }
    if (adds > 0) {
      if (adds >= 20) await this.jackpot(adds);
      else { L.bigAdd(adds, '枚'); sound.add(); this.lamp('purple', 1600); await sleep(1300); }
    }
  }

  private lastItem: { kind: keyof typeof ITEM_NAMES; color: keyof typeof ITEM_COLOR_TEXT } | null = null;
  private showItemBox(it: { kind: keyof typeof ITEM_NAMES; color: keyof typeof ITEM_COLOR_TEXT } | null, fresh: boolean) {
    this.lastItem = it;
    const b = this.$('.item-box');
    b.dataset.k = it?.kind ?? ''; b.dataset.c = it?.color ?? '';
    b.title = it ? `${ITEM_COLOR_TEXT[it.color]}の${ITEM_NAMES[it.kind]}` : '示唆アイテム';
    if (fresh && it) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); this.toast(`示唆アイテム: ${b.title}`); }
  }

  private showTrophy(color: keyof typeof TROPHY_TEXT) {
    const t = this.$('.trophy');
    t.dataset.c = color; t.title = TROPHY_TEXT[color];
    this.toast(`${TROPHY_TEXT[color]} 出現!`);
  }

  // ---- ターゲットサークル（リール上・中段6マス） ----
  private drawOverlay(now: number) {
    const c = this.ov;
    c.clearRect(0, 0, REELS_W, REELS_H);
    const ci = this.circles;
    // 押し順ナビ: 各リールの真上に丸数字（次に押すリールは青）
    const o = this.lcd.naviOrder;
    if (o && this.phase === 'spin') {
      for (let i = 0; i < 3; i++) {
        if (this.presses.some(p => p.reel === i)) continue;
        const n = o.indexOf(i) + 1, next = n === this.presses.length + 1;
        const x = GAP + i * (CELL_W + GAP) + CELL_W / 2, y = PAD_Y + 30;
        c.save(); this.reels.applyTf(c, i);
        c.fillStyle = next ? '#1a8cff' : 'rgba(255,255,255,0.92)'; c.shadowColor = next ? '#4ac0ff' : '#000'; c.shadowBlur = next ? 18 + 6 * Math.sin(now / 120) : 6;
        c.beginPath(); c.arc(x, y, 26, 0, Math.PI * 2); c.fill();
        c.shadowBlur = 0; c.lineWidth = 3; c.strokeStyle = next ? '#fff' : '#1a8cff'; c.stroke();
        c.fillStyle = next ? '#fff' : '#1a3a6a'; c.font = '900 32px "Arial Black", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(String(n), x, y + 2);
        c.restore();
      }
    }
    if (!ci) return;
    // サークル出現時: リール前面（上・中段）を暗くして狙い所を強調
    if (!this.circleShown && this.phase !== 'idle') {
      c.fillStyle = 'rgba(0,0,0,0.42)';
      for (let i = 0; i < 3; i++) { c.save(); this.reels.applyTf(c, i); c.fillRect(GAP + i * (CELL_W + GAP), PAD_Y, CELL_W, CELL_H * 2); c.restore(); }
    }
    for (const cell of ci.cells) {
      const reel = Math.floor(cell / 2), row = cell % 2;
      const x = GAP + reel * (CELL_W + GAP) + CELL_W / 2, y = PAD_Y + row * CELL_H + CELL_H / 2;
      const premium = cell === 0;
      const hit = this.circleShown && ci.hits.includes(cell), seven = this.circleShown && ci.sevens.includes(cell);
      // 緑=基本 / 赤=高期待 / 迷彩（虹）=プレミアム
      const col = seven ? '#ffd23f' : premium ? `hsl(${(now / 4 + cell * 60) % 360},100%,60%)` : ci.red ? '#ff2a2a' : '#2aff7a';
      const pulse = 1 + 0.06 * Math.sin(now / 120 + cell);
      c.save(); this.reels.applyTf(c, reel);
      c.translate(x, y); c.scale(pulse, pulse);
      c.strokeStyle = col; c.lineWidth = 5; c.shadowColor = col; c.shadowBlur = 14;
      c.setLineDash([14, 9]); c.lineDashOffset = -now / 30;
      c.beginPath(); c.arc(0, 0, 50, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
      c.lineWidth = 2;
      c.beginPath(); c.moveTo(-62, 0); c.lineTo(-38, 0); c.moveTo(62, 0); c.lineTo(38, 0); c.moveTo(0, -62); c.lineTo(0, -38); c.moveTo(0, 62); c.lineTo(0, 38); c.stroke();
      c.restore();
      if (hit || seven) {
        c.save(); this.reels.applyTf(c, reel); c.translate(x, y);
        c.fillStyle = 'rgba(20,10,0,0.85)'; c.beginPath(); c.arc(0, 0, 16, 0, Math.PI * 2); c.fill();
        c.strokeStyle = seven ? '#ffd23f' : '#ffcf80'; c.lineWidth = 3;
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; c.beginPath(); c.moveTo(Math.cos(a) * 16, Math.sin(a) * 16); c.lineTo(Math.cos(a) * 34, Math.sin(a) * 34); c.stroke(); }
        c.fillStyle = seven ? '#ffd23f' : '#fff'; c.font = '900 22px "Arial Black", sans-serif'; c.textAlign = 'center';
        c.fillText(seven ? '7 HIT' : 'HIT', 0, -42);
        c.restore();
      }
    }
  }

  /** 下パネル（オリジナルの夕暮れの荒野と斥候のシルエット） */
  private drawPanel() {
    const cv = this.$<HTMLCanvasElement>('.low-art');
    const W = 760, H = 250, s = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * s; cv.height = H * s;
    const c = cv.getContext('2d')!; c.scale(s, s);
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2a1a30'); g.addColorStop(0.55, '#d0602a'); g.addColorStop(1, '#f4c070');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,230,160,0.9)'; c.beginPath(); c.arc(560, 150, 40, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1a1010';
    c.beginPath(); c.moveTo(0, 200); for (let x = 0; x <= W; x += 30) c.lineTo(x, 196 + Math.sin(x / 70) * 8); c.lineTo(W, H); c.lineTo(0, H); c.fill();
    // 伏せ撃ちの斥候シルエット（オリジナル）
    c.save(); c.translate(140, 186);
    c.beginPath(); c.ellipse(0, 0, 70, 14, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(70, -10, 13, 0, Math.PI * 2); c.fill();
    c.fillRect(70, -8, 170, 6); c.fillRect(120, -16, 40, 8); c.fillRect(230, -10, 4, 18);
    c.fillStyle = '#ff7a1a'; c.beginPath(); c.moveTo(62, -2); c.lineTo(20, -18); c.lineTo(30, -4); c.fill();
    c.restore();
    c.font = '900 64px "Arial Black", sans-serif'; c.textAlign = 'right'; c.textBaseline = 'alphabetic';
    c.lineWidth = 8; c.strokeStyle = '#120a06'; c.strokeText('IRON SIGHT', W - 30, 90);
    const tg = c.createLinearGradient(0, 40, 0, 90); tg.addColorStop(0, '#fff0c0'); tg.addColorStop(1, '#ff8a1f');
    c.fillStyle = tg; c.fillText('IRON SIGHT', W - 30, 90);
    c.font = '700 20px sans-serif'; c.fillStyle = '#fff'; c.fillText('― アイアンサイト ―', W - 40, 120);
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
    void this.root; void LCD_MODE_NAMES;
  }
}

const RIFLE_SVG = `<svg viewBox="0 0 120 420" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="rfMetal" x1="0" x2="1"><stop offset="0" stop-color="#1a1c1f"/><stop offset=".28" stop-color="#6d737b"/><stop offset=".42" stop-color="#d9dee4"/><stop offset=".55" stop-color="#7a8088"/><stop offset="1" stop-color="#15171a"/></linearGradient>
    <linearGradient id="rfDark" x1="0" x2="1"><stop offset="0" stop-color="#0c0d0f"/><stop offset=".35" stop-color="#3a3e44"/><stop offset=".5" stop-color="#5d636b"/><stop offset="1" stop-color="#0e0f11"/></linearGradient>
    <linearGradient id="rfStock" x1="0" x2="1"><stop offset="0" stop-color="#3b2a16"/><stop offset=".3" stop-color="#8a6a3e"/><stop offset=".45" stop-color="#c9a46a"/><stop offset=".62" stop-color="#7a5a32"/><stop offset="1" stop-color="#2a1c0e"/></linearGradient>
    <linearGradient id="rfGrain" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".5" stop-color="#000" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
    <radialGradient id="rfLens" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#e8fbff"/><stop offset=".3" stop-color="#5fc8ff"/><stop offset=".75" stop-color="#0a3a6a"/><stop offset="1" stop-color="#020814"/></radialGradient>
    <linearGradient id="rfBrass" x1="0" x2="1"><stop offset="0" stop-color="#6a4410"/><stop offset=".45" stop-color="#ffd98a"/><stop offset="1" stop-color="#7a5012"/></linearGradient>
    <radialGradient id="rfFlash" cx=".5" cy=".8" r=".6"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#ffe27a"/><stop offset=".7" stop-color="#ff7a10" stop-opacity=".7"/><stop offset="1" stop-color="#ff3a00" stop-opacity="0"/></radialGradient>
  </defs>
  <g class="rf-flash"><path d="M60 -4 L74 -40 L64 -18 L60 -56 L56 -18 L46 -40 Z" fill="url(#rfFlash)"/><ellipse cx="60" cy="-10" rx="16" ry="12" fill="url(#rfFlash)"/></g>
  <!-- 銃身・マズルブレーキ -->
  <rect x="54" y="10" width="12" height="150" rx="3" fill="url(#rfMetal)"/>
  <rect x="50" y="0" width="20" height="24" rx="3" fill="url(#rfDark)"/>
  <rect x="50" y="6" width="20" height="3" fill="#000" opacity=".7"/><rect x="50" y="14" width="20" height="3" fill="#000" opacity=".7"/>
  <!-- ハンドガード -->
  <rect x="47" y="96" width="26" height="70" rx="5" fill="url(#rfDark)"/>
  <g fill="#000" opacity=".55"><rect x="51" y="104" width="18" height="4" rx="2"/><rect x="51" y="116" width="18" height="4" rx="2"/><rect x="51" y="128" width="18" height="4" rx="2"/><rect x="51" y="140" width="18" height="4" rx="2"/><rect x="51" y="152" width="18" height="4" rx="2"/></g>
  <!-- バイポッド -->
  <path d="M48 120 L28 168 M48 124 L36 172" stroke="url(#rfMetal)" stroke-width="4" stroke-linecap="round"/>
  <!-- レシーバー -->
  <rect x="42" y="164" width="36" height="78" rx="6" fill="url(#rfMetal)"/>
  <rect x="42" y="164" width="36" height="78" rx="6" fill="none" stroke="#000" stroke-opacity=".6" stroke-width="1.5"/>
  <rect x="46" y="170" width="2" height="66" fill="#fff" opacity=".35"/>
  <!-- スコープ（右側＝銃の上面） -->
  <rect x="80" y="170" width="6" height="12" fill="url(#rfDark)"/><rect x="80" y="222" width="6" height="12" fill="url(#rfDark)"/>
  <rect x="84" y="128" width="22" height="130" rx="10" fill="url(#rfDark)"/>
  <rect x="82" y="120" width="26" height="22" rx="7" fill="url(#rfDark)"/>
  <rect x="83" y="244" width="24" height="20" rx="7" fill="url(#rfDark)"/>
  <rect x="104" y="186" width="9" height="16" rx="3" fill="url(#rfMetal)"/>
  <rect x="90" y="134" width="3" height="116" rx="1.5" fill="#fff" opacity=".28"/>
  <ellipse class="rf-lens" cx="95" cy="124" rx="10" ry="5" fill="url(#rfLens)" stroke="#000" stroke-width="1.5"/>
  <ellipse cx="91" cy="122.5" rx="3" ry="1.4" fill="#fff" opacity=".9"/>
  <!-- ボルトハンドル -->
  <path d="M78 214 L96 226" stroke="url(#rfMetal)" stroke-width="5" stroke-linecap="round"/><circle cx="98" cy="228" r="6" fill="url(#rfMetal)" stroke="#000" stroke-opacity=".5"/>
  <!-- マガジン -->
  <rect x="26" y="182" width="18" height="40" rx="3" fill="url(#rfDark)"/>
  <rect x="28" y="186" width="3" height="32" fill="#fff" opacity=".2"/>
  <!-- グリップ -->
  <path d="M42 252 L58 252 L50 316 L28 312 Z" fill="url(#rfStock)"/>
  <path d="M42 252 L58 252 L50 316 L28 312 Z" fill="url(#rfGrain)"/>
  <g stroke="#000" stroke-opacity=".25" stroke-width="1"><path d="M38 264 L52 266"/><path d="M36 274 L52 276"/><path d="M34 284 L51 286"/><path d="M32 294 L50 296"/></g>
  <!-- ストック -->
  <path d="M44 242 L78 242 L86 396 Q60 414 34 404 L46 300 Z" fill="url(#rfStock)"/>
  <path d="M44 242 L78 242 L86 396 Q60 414 34 404 L46 300 Z" fill="url(#rfGrain)"/>
  <path d="M68 250 L74 392" stroke="#fff" stroke-opacity=".22" stroke-width="3" stroke-linecap="round"/>
  <path d="M46 330 Q62 340 78 330" stroke="#000" stroke-opacity=".3" stroke-width="2" fill="none"/>
  <path d="M34 404 Q60 414 86 396 L87 408 Q60 426 34 416 Z" fill="#141414"/>
  <!-- 引き金（支点 40,238）とトリガーガード: 最前面 -->
  <path d="M42 232 Q10 236 12 262 Q14 280 34 282" stroke="url(#rfMetal)" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M42 232 Q10 236 12 262 Q14 280 34 282" stroke="#fff" stroke-opacity=".25" stroke-width="1.2" fill="none"/>
  <g class="trig"><path d="M42 236 Q24 238 21 252 Q19 262 26 266 Q28 254 42 247 Z" fill="url(#rfBrass)" stroke="#3a2406" stroke-width="1.2"/><path d="M38 239 Q27 242 24 252" stroke="#fff8d0" stroke-opacity=".8" stroke-width="1.2" fill="none"/></g>
  <circle cx="41" cy="238" r="2.4" fill="url(#rfMetal)" stroke="#000" stroke-opacity=".6"/>
</svg>`;

/** 「銃を引け!」演出のDOM（ライフルはID衝突を避けて別IDに置換） */
const PULL_FX = `<div class="pull-fx"><div class="pf-dim"></div><div class="pf-beam"></div>
  <div class="pf-gun">${RIFLE_SVG.replace(/rf([A-Z])/g, 'pf$1')}</div>
  <div class="pf-charge">${Array.from({ length: 14 }, (_, i) => `<i style="--a:${Math.round(i * 360 / 14)}deg;--d:${(i % 5) * 0.12}s"></i>`).join('')}<b></b></div>
  <div class="pf-text"><span>銃を引け!</span><small>PULL THE TRIGGER</small></div></div>`;

const TEMPLATE = (label: string) => `
<div class="cabinet-holder">
 <div class="cabinet" data-mode="NORMAL"><i class="rb-sweep"></i>
  <div class="cab-head">
    <div class="spk l"><i></i><i></i></div>
    <div class="light-bar"></div>
    <div class="logo-plate"><span class="logo">IRON SIGHT</span><span class="mode-name">通常</span></div>
    <div class="spk r"><i></i><i></i></div>
    <button class="btn-exit">◀ 離席</button>
    <div class="cab-tools"><span class="num">${label}</span><button class="btn-custom" title="カスタム">⚙</button><button class="btn-help">?</button><button class="btn-mute">🔊</button></div>
  </div>
  <div class="cab-main">
    <div class="side-l"><div class="b-lamp" title="バレットランプ"></div><div class="trophy" title="トロフィー"></div><div class="item-box" title="示唆アイテム"><i></i><label>ITEM</label></div><div class="bullet-box"><div class="bullets"></div><label>BULLET</label></div></div>
    <div class="screen">
      <i class="led l"></i><i class="led r"></i><i class="rb-frame"></i>
      <canvas class="lcd"></canvas><div class="at-menu"></div>${PULL_FX}
      <div class="infobar"><span class="ib-l"></span><span class="ib-r"></span></div>
      <div class="reel-window"><canvas class="reels"></canvas><canvas class="reel-ov"></canvas></div>
    </div>
    <button class="rifle" aria-label="ライフルギミック">${RIFLE_SVG}</button>
  </div>
  ${SNIPE_FX}
  <div class="data"></div>
  <div class="panel">
    <div class="seg"><label>CREDIT</label><span class="seg-credit">0</span></div>
    <div class="lamps"><span class="replay-lamp">REPLAY</span><span class="wait-lamp">WAIT</span></div>
    <div class="seg"><label>GAME</label><span class="seg-game">0</span></div>
    <div class="seg"><label>PAY</label><span class="seg-pay">0</span></div>
  </div>
  <div class="controls">
    <div class="lever-box">${leverHTML()}<button class="btn-bet">MAX<br>BET</button></div>
    <div class="stops">
      <button class="btn-stop" data-i="0"><i></i></button>
      <button class="btn-stop" data-i="1"><i></i></button>
      <button class="btn-stop" data-i="2"><i></i></button>
    </div>
    <button class="btn-push">PUSH</button>
  </div>
  <div class="low-panel"><canvas class="low-art"></canvas></div>
  <div class="tray"></div>
  <button class="retry">通信再試行</button>
  <div class="toast"></div>
  <div class="custom"><div class="box"><h3>カスタム</h3><div class="rows"></div><p class="note">見た目と告知だけの設定です。抽選結果は変わりません。</p><button class="close">閉じる</button></div></div>
  <div class="help">
    <h3>遊び方（IRON SIGHT）</h3>
    <p>キーボード: Space / Enter / ↑ ＝レバー（3枚掛け＆抽選）、1・2・3 / Z・X・C / ← ↓ → ＝左・中・右ストップ、B＝MAX BET、P＝PUSH、T＝ライフルのトリガー、H＝遊び方。押し順は自由（変則押しのペナルティなし）。左リール上段付近に黒BARを狙い、スイカが見えたら中・右リールでスイカを狙ってください（取りこぼしあり）。AT中は押し順ナビ（①②③、変則押しあり）に従ってください。</p>
    <p>リール配列（20コマ）: ベル・リプレイは5コマ間隔で必ず停止。左リールに緑7の2連、中・右リールにはバレットが5コマ毎。役: ベル揃い9枚／スイカ揃い5枚／チェリー2枚（中段=強）／リプレイ・リプレイ・バレット＝チャンス目1枚。</p>
    <p><b>ターゲットサークル</b>: リール上・中段6マスに出現。位置は個数で固定（1個=中リール中段 → 2個=+右中段 → 3個=+中上段 → 4個=+右上段 → 5個=+左中段 → 6個=+左上段）。抽選で許可されていない7がサークルに止まった場合はバレット1発分の命中。サークル内にバレット図柄を<b>目押し</b>で止めると命中、7・BARなら大チャンス。どのマスに止められるかはレバーオン時に抽選され、狙った図柄がサークルの3コマ上〜サークル内に見えたときに押せば引き込みます（ビタ押し不要）。サークル出現時に左リール上段へ緑7を狙い、止まれば1確目（命中チャンス）。<b>色目押しナビ</b>（特化ゾーン・上位AT中のレアベル）は中・右リール中段に指定の7/BARを狙うと大量上乗せ。右のライフルはタップで演出用ギミックが動きます。</p>
    <h3>ゲームフロー</h3>
    <p><b>通常時</b>: 液晶ゲーム数モード（通常A〜D・天国）のチャンスゾーン到達でCZ。強チェリー、弾丸カウンター（斜めベル7個）でもCZ抽選。レア役で「ガンチャージ」（液晶G数加算）。</p>
    <p><b>CZ スクワッドバトル</b>(前半10G＋ジャッジ4G, 約55%)。前半は毎ゲームサークルが出現。サークル内にバレットで弾痕＋1（1個あたり期待度約10%）、7・BAR停止か弾痕10個で「LAST SHOT」（勝利確定・前半＋5G、ターゲットチャンスのストック抽選）。リプレイ時は中リール上段にボーナス図柄が止まるため、そこにサークルが出れば確定。失敗時の一部で「荒野の一騎討ち」(40G後AT)。</p>
    <p><b>AT IRON RUSH</b>: 差枚数管理型・純増約3.6枚/G・初期150枚+α。レア役と20G毎のゲーム数で「ターゲットチャンス」(5G)。<b>ターゲットチャンス中はATの効果なし</b>（小役・レア役・上乗せ・払い出しなし、差枚も減らない）で、<b>結果はすべて目押しで決まります</b>（抽選なし）。サークルへの引き込みはなく、押した位置で止まるビタ押し。1〜4G目は中リール中段にサークル1個、バレットを止めるとサークル+1。最終Gは「サークルに止めろ!」→ 1＋獲得数（最大4個: 中中段→右中段→中上段→右上段）のサークルが出現。1発でも止めれば勝利で、バレット1発につき10枚＋赤サークル（右上段・4個時）に7なら60枚。2発以上で「撃破」（3撃破で上位CZ権利）。命中すると台ごと暗転→銃口にエネルギー→「撃て!」で画面をスライド（T・PUSH・SPACEでも可、8秒で自動）→3カメで発射→弾がWINを撃ち抜いて報酬。差枚消化後は「ラストチャンス」(5G)、ストック・セット継続・裏継続を抽選。</p>
    <p><b>上位CZ ファントムバトル</b>(目押しのみで決着・5G): ターゲットチャンスと同じくATの効果なし（役はハズレ固定・払い出しなし）。1〜4G目は中リール中段のサークルにバレットを止めるとサークル+1、最終Gは最初から2個＋獲得数（最大4個）のサークルが出て、<b>3発以上</b>止めるか赤サークルに7を止めれば勝利（覚醒中は2発）。勝利で「ハイパーナイトレイド」or 最強特化「ブレイドエンド」→ 上位AT <b>IRON RUSH ∞</b>(純増約7.2枚/G)。差枚消化後は再びファントムバトルへ。</p>
    <p>裏ボタン: ①（ターゲットチャンス・ファントムバトルは目押しのみで決まるため、ジャッジの先告知はありません）②ターゲットチャンス突入画面でPUSHを押すと「一発告知」モードに切替。③AT中にPUSHでメニューを開き、トリガーを引くとスコープカスタムを切替: カスタムなし → ランプモード（当選をランプでひっそり告知）→ SHOOTINGモード（レア役や当選時にスコープ演出、トリガーを引いて「TARGET CHANCE」が出れば当選濃厚）。④通常時の司令塔・前線基地ステージでは、第2停止までにPUSHでランプが光ればCZ当選濃厚。一度使った裏設定は⚙カスタムでも変更できます。告知は見た目だけで抽選結果は変わりません。</p>
    <p>特殊モード（内部・非表示）: ブレード＝液晶天井が最大500G / チャーム＝CZ当選の一部がAT直撃 / スナイプ＝AT中は常にターゲットチャンス高確 / リーパー＝AT中1戦目が強敵（撃破で上位CZ権利）。どれかに滞在していれば機械割100%超。CZ失敗時やAT終了時に台左の「ITEM」に示唆アイテムが出ます（ビームブレード・VRゴーグル・ロングライフル・黒いハンドガン・バギー＝いずれか）。色は 青＜緑（約50%）＜赤（濃厚）。最後のアイテムは⚙カスタム画面でも確認できます。通常時のリプレイ強フラッシュはリーパー濃厚。引き戻し区間ではスナイプ・リーパーを引き継ぎます。</p>
    <p>天井: AT間1200G / CZ間499G（液晶800G）/ リセット・初回上位CZ失敗後256G。AT終了後50Gは引き戻し区間。</p>
    <p class="close">タップで閉じる</p>
  </div>
 </div>
</div>`;
