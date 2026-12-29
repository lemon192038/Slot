// 台レイアウト: 管理画面でドラッグ調整した部品（リール・レバー・ボタン等）の位置と大きさを適用する
// 位置と大きさは CSS の個別プロパティ translate / scale で重ねるので、既存の transform やアニメーションとは干渉しない
import type { Backend, CabinetLayout, PartLayout } from '../backend/types.ts';
import { ReelView, REELS_W } from './reels.ts';
import { CELL_W, CELL_H } from './symbols.ts';

/** 遊技画面に使える高さ（レイアウト編集中は上の編集バーの分を除く） */
export const availH = () => window.innerHeight - (document.body.classList.contains('layout-edit') ? (document.querySelector<HTMLElement>('.lay-bar')?.offsetHeight ?? 56) : 0);

export type Variant = 'wide' | 'tall';
/** reel: リール1〜3（1枚のキャンバスに描くので、DOM ではなく描画側で位置・大きさを変える。単位はリール画面の内部座標） */
export interface LayoutPart { key: string; label: string; sel: string; reel?: number }
const REEL = (n: number): LayoutPart => ({ key: `reel${n + 1}`, label: `リール${n + 1}`, sel: '.reels', reel: n });

const STOPS = (n: number) => ({ key: `stop${n + 1}`, label: `ストップ${n + 1}`, sel: `.stops .btn-stop[data-i="${n}"]` });
const COMMON = (reels: string, lcd: string): LayoutPart[] => [
  { key: 'reels', label: 'リール（3つまとめて）', sel: reels },
  REEL(0), REEL(1), REEL(2),
  { key: 'lcd', label: '液晶', sel: lcd },
  { key: 'lever', label: 'レバー', sel: '.btn-lever' },
  { key: 'bet', label: 'MAX BET', sel: '.btn-bet' },
  { key: 'stops', label: 'ストップボタン（3つまとめて）', sel: '.stops' },
  STOPS(0), STOPS(1), STOPS(2),
  { key: 'panel', label: 'クレジット表示', sel: '.panel' },
  { key: 'data', label: 'データ表示', sel: '.data' },
];

/** 機種ごとの調整できる部品 */
export const LAYOUT_PARTS: Record<string, LayoutPart[]> = {
  gun: [...COMMON('.reel-window', '.lcd'),
    { key: 'push', label: 'PUSHボタン', sel: '.btn-push' },
    { key: 'rifle', label: 'ライフル', sel: '.rifle' }],
  v1: COMMON('.reel-frame', '.lcd-frame'),
  v2: [...COMMON('.reel-window', '.lcd-frame'), { key: 'push', label: 'PUSHボタン', sel: '.btn-push' }],
};

/** 筐体の形（IRON SIGHT は横長画面でワイド筐体） */
export const variantOf = (root: ParentNode): Variant => (root.querySelector('.cabinet')?.classList.contains('wide') ? 'wide' : 'tall');

/** 横・縦の実際の倍率 */
export const scaleXY = (l: PartLayout) => [l.s * (l.sx ?? 1), l.s * (l.sy ?? 1)] as const;
const isIdent = (l: PartLayout) => !l.x && !l.y && l.s === 1 && (l.sx ?? 1) === 1 && (l.sy ?? 1) === 1;

export function applyLayout(root: ParentNode, model: string, layout: CabinetLayout) {
  const v = variantOf(root);
  for (const p of LAYOUT_PARTS[model] ?? []) {
    const el = root.querySelector<HTMLElement>(p.sel);
    if (!el) continue;
    const l = layout[v]?.[p.key];
    if (p.reel !== undefined) {
      const rv = (el as HTMLElement & { __rv?: ReelView }).__rv;
      if (rv) { const tf = rv.tf.slice(); tf[p.reel] = l ? { ...l } : { x: 0, y: 0, s: 1 }; rv.setTf(tf); }
      continue;
    }
    el.style.translate = l && (l.x || l.y) ? `${l.x}px ${l.y}px` : '';
    const [X, Y] = l ? scaleXY(l) : [1, 1];
    el.style.scale = X !== 1 || Y !== 1 ? (X === Y ? String(X) : `${X} ${Y}`) : '';
  }
}

/** 遊技画面用: 機種のレイアウトを読み込み、筐体の形が変わるたびに適用し直す */
export class LayoutApplier {
  layout: CabinetLayout = {};
  constructor(private backend: Backend, private model: string, private root: ParentNode) {}
  async load() {
    try { this.layout = await this.backend.layout(this.model); } catch { this.layout = {}; }
    this.apply();
  }
  apply() { applyLayout(this.root, this.model, this.layout); }
}

const clampS = (s: number) => Math.max(0.3, Math.min(3, Math.round(s * 1000) / 1000));
const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * 管理者用のレイアウト編集（遊技画面の上に重ねる）。部品の枠をドラッグで移動、右下の丸で拡大縮小。
 * 矢印キーで 1px（Shift で 10px）移動。保存は管理者のみ（サーバー側でも RLS で制限）。
 */
export class LayoutEditor {
  private layer: HTMLDivElement;
  private bar: HTMLDivElement;
  private boxes = new Map<string, HTMLDivElement>();
  private sel: string | null = null;
  private raf = 0;
  private dirty = false;

  constructor(private root: HTMLElement, private model: string, private layout: CabinetLayout, private save: (l: CabinetLayout) => Promise<void>) {
    this.layer = document.createElement('div');
    this.layer.className = 'lay-layer';
    this.bar = document.createElement('div');
    this.bar.className = 'lay-bar';
    document.body.append(this.layer, this.bar);
    for (const p of this.parts()) {
      const b = document.createElement('div');
      b.className = 'lay-box';
      b.dataset.key = p.key;
      b.innerHTML = `<label>${p.label}</label><i class="lay-h" data-m="s" title="拡大縮小（縦横そのまま）"></i><i class="lay-h lay-hx" data-m="sx" title="横に拡大縮小"></i><i class="lay-h lay-hy" data-m="sy" title="縦に拡大縮小"></i>`;
      b.addEventListener('pointerdown', e => this.drag(e, p));
      this.layer.appendChild(b);
      this.boxes.set(p.key, b);
    }
    this.renderBar();
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('beforeunload', this.onUnload);
    window.addEventListener('resize', this.onResize);
    const loop = () => { this.place(); this.raf = requestAnimationFrame(loop); };
    loop();
    applyLayout(this.root, this.model, this.layout);
  }

  private parts() { return LAYOUT_PARTS[this.model] ?? []; }
  private v(): Variant { return variantOf(this.root); }
  private get(key: string): PartLayout { return this.layout[this.v()]?.[key] ?? { x: 0, y: 0, s: 1 }; }
  private set(key: string, l: PartLayout) {
    const v = this.v();
    const m = (this.layout[v] ??= {});
    if (isIdent(l)) delete m[key];
    else {
      const o: PartLayout = { x: r1(l.x), y: r1(l.y), s: clampS(l.s) };
      if ((l.sx ?? 1) !== 1) o.sx = clampS(l.sx!);
      if ((l.sy ?? 1) !== 1) o.sy = clampS(l.sy!);
      m[key] = o;
    }
    this.dirty = true;
    applyLayout(this.root, this.model, this.layout);
    this.renderBar();
  }
  private el(p: LayoutPart) { return this.root.querySelector<HTMLElement>(p.sel); }

  /** 部品の画面上の矩形（リール1〜3はキャンバス内の位置から計算） */
  private rectOf(p: LayoutPart, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    if (p.reel === undefined) return { left: r.left, top: r.top, width: r.width, height: r.height };
    const k = r.width / REELS_W, t = this.get(p.key), o = ReelView.center(p.reel);
    const [X, Y] = scaleXY(t), w = CELL_W * X * k, h = CELL_H * 3 * Y * k;
    return { left: r.left + (o.x + t.x) * k - w / 2, top: r.top + (o.y + t.y) * k - h / 2, width: w, height: h };
  }
  /** 画面上の 1px が部品の translate で何 px か（親の拡大縮小と自身の scale を考慮） */
  private unit(el: HTMLElement, sX: number, p?: LayoutPart) {
    if (p?.reel !== undefined) return el.getBoundingClientRect().width / REELS_W || 1;
    const w = el.getBoundingClientRect().width;
    return el.offsetWidth && w ? w / (el.offsetWidth * sX) : 1;
  }

  private place() {
    for (const p of this.parts()) {
      const b = this.boxes.get(p.key)!, el = this.el(p);
      if (!el || !el.offsetParent) { b.style.display = 'none'; continue; }
      const r = this.rectOf(p, el);
      b.style.display = '';
      b.style.left = `${r.left}px`; b.style.top = `${r.top}px`; b.style.width = `${r.width}px`; b.style.height = `${r.height}px`;
      b.classList.toggle('on', this.sel === p.key);
    }
  }

  private drag(e: PointerEvent, p: LayoutPart) {
    e.preventDefault(); e.stopPropagation();
    const el = this.el(p); if (!el) return;
    this.sel = p.key; this.renderBar();
    const start = this.get(p.key);
    const k = this.unit(el, scaleXY(start)[0], p);
    const tgt = e.target as HTMLElement;
    const mode = tgt.classList.contains('lay-h') ? (tgt.dataset.m as 's' | 'sx' | 'sy') : null;
    const r = this.rectOf(p, el);
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const d0 = Math.max(8, Math.hypot(e.clientX - cx, e.clientY - cy));
    const dx0 = Math.max(8, Math.abs(e.clientX - cx)), dy0 = Math.max(8, Math.abs(e.clientY - cy));
    const x0 = e.clientX, y0 = e.clientY;
    const box = e.currentTarget as HTMLElement;
    box.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      if (mode === 's') this.set(p.key, { ...start, s: clampS(start.s * Math.hypot(ev.clientX - cx, ev.clientY - cy) / d0) });
      else if (mode === 'sx') this.set(p.key, { ...start, sx: clampS((start.sx ?? 1) * Math.abs(ev.clientX - cx) / dx0) });
      else if (mode === 'sy') this.set(p.key, { ...start, sy: clampS((start.sy ?? 1) * Math.abs(ev.clientY - cy) / dy0) });
      else this.set(p.key, { ...start, x: start.x + (ev.clientX - x0) / k, y: start.y + (ev.clientY - y0) / k });
    };
    const up = () => { box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', up); box.removeEventListener('pointercancel', up); };
    box.addEventListener('pointermove', move); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  }

  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT')) return;
    e.stopImmediatePropagation();   // 遊技のキー操作（レバー・ストップ）を止める
    if (!this.sel) return;
    const d = e.shiftKey ? 10 : 1;
    const l = this.get(this.sel);
    const mv: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
    if (mv[e.key]) { e.preventDefault(); this.set(this.sel, { ...l, x: l.x + mv[e.key][0], y: l.y + mv[e.key][1] }); }
    else if (e.key === '+' || e.key === ';') this.set(this.sel, { ...l, s: l.s + 0.02 });
    else if (e.key === '-') this.set(this.sel, { ...l, s: l.s - 0.02 });
  };
  private onResize = () => setTimeout(() => this.refresh(), 50);
  private onUnload = (e: BeforeUnloadEvent) => { if (this.dirty) e.preventDefault(); };

  private renderBar() {
    const p = this.parts().find(x => x.key === this.sel);
    const l = p ? this.get(p.key) : null;
    const vName = this.v() === 'wide' ? '横長の台' : '縦長の台';
    this.bar.innerHTML = `
      <b>台レイアウト編集</b><span class="lay-v">${vName}</span>
      <select class="lay-sel"><option value="">部品を選択…</option>${this.parts().map(x => `<option value="${x.key}" ${x.key === this.sel ? 'selected' : ''}>${x.label}</option>`).join('')}</select>
      ${l ? `<label>X<input type="number" step="1" data-f="x" value="${l.x}"></label><label>Y<input type="number" step="1" data-f="y" value="${l.y}"></label>
      <label>倍率<input type="number" step="0.05" min="0.3" max="3" data-f="s" value="${l.s}"></label>
      <label>横<input type="number" step="0.05" min="0.3" max="3" data-f="sx" value="${l.sx ?? 1}"></label>
      <label>縦<input type="number" step="0.05" min="0.3" max="3" data-f="sy" value="${l.sy ?? 1}"></label>
      <button class="lay-reset1">この部品を戻す</button>` : '<span class="lay-hint">枠をドラッグで移動・右下の丸で拡大縮小（右辺=横だけ・下辺=縦だけ）・矢印キーで微調整</span>'}
      <button class="lay-resetall">この形を全部戻す</button>
      <button class="lay-save primary">${this.dirty ? '保存して反映' : '保存済み'}</button>
      <span class="lay-msg"></span>`;
    const q = <T extends HTMLElement>(s: string) => this.bar.querySelector<T>(s);
    q<HTMLSelectElement>('.lay-sel')!.onchange = ev => { this.sel = (ev.target as HTMLSelectElement).value || null; this.renderBar(); };
    this.bar.querySelectorAll<HTMLInputElement>('input[data-f]').forEach(inp => inp.onchange = () => {
      if (!this.sel) return;
      const n = Number(inp.value); if (!Number.isFinite(n)) return;
      this.set(this.sel, { ...this.get(this.sel), [inp.dataset.f!]: n });
    });
    q('.lay-reset1')?.addEventListener('click', () => this.sel && this.set(this.sel, { x: 0, y: 0, s: 1 }));
    q('.lay-resetall')!.onclick = () => {
      if (!confirm(`${vName}の部品をすべて初期位置に戻しますか？（保存するまで反映されません）`)) return;
      delete this.layout[this.v()]; this.dirty = true; applyLayout(this.root, this.model, this.layout); this.renderBar();
    };
    q('.lay-save')!.onclick = async () => {
      const msg = q('.lay-msg')!;
      try { await this.save(this.layout); this.dirty = false; this.renderBar(); q('.lay-msg')!.textContent = '保存しました（遊技中の台は座り直すと反映）'; }
      catch (err) { msg.textContent = '保存できません: ' + (err as Error).message; }
    };
    // 編集バーの高さが変わったら台の大きさを合わせ直す
    const h = this.bar.offsetHeight;
    if (h !== this.barH) { this.barH = h; document.body.style.setProperty('--lay-h', `${h}px`); window.dispatchEvent(new Event('resize')); }
  }
  private barH = 0;

  /** 画面の形が変わった時（筐体が横長⇔縦長）に呼ぶ */
  refresh() { applyLayout(this.root, this.model, this.layout); this.renderBar(); }

  destroy() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('beforeunload', this.onUnload);
    window.removeEventListener('resize', this.onResize);
    this.layer.remove(); this.bar.remove();
  }
}
