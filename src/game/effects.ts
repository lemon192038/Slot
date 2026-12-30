// 演出差し替え: 管理画面で登録した動画・画像を、指定の演出ポイントで再生する（3機種共通）
import type { ReelView } from './reels.ts';
import type { Backend, EffectOverride, EffectSettings } from '../backend/types.ts';
import { sound } from './audio.ts';
import './styles/effects.css';
import { gameSlotKey } from './effect-slots.ts';
export { EFFECT_SLOTS, slotKey, gameSlotKey, type EffectSlot } from './effect-slots.ts';

/** 再生（管理画面のプレビューと共通）。終了・スキップで resolve */
export function playMedia(host: HTMLElement, url: string, type: 'video' | 'image', st: EffectSettings, opts: { preview?: boolean; noSpace?: boolean; underReels?: boolean; holes?: string[]; passthrough?: boolean } = {}): { done: Promise<void>; stop: () => void } {
  const wrap = document.createElement('div');
  wrap.className = 'fx-ovr' + (st.fit === 'contain' ? ' contain' : '');
  const fade = Math.max(0, Math.min(2, st.fadeIn ?? 0.25));
  wrap.style.setProperty('--fade', `${fade}s`);
  let el: HTMLVideoElement | HTMLImageElement;
  if (type === 'video') {
    const v = document.createElement('video');
    v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
    v.preload = 'auto'; v.src = url; v.volume = Math.max(0, Math.min(1, st.volume ?? 1));
    el = v;
  } else {
    const im = document.createElement('img'); im.src = url; im.alt = ''; el = im;
  }
  el.className = 'fx-media';
  wrap.appendChild(el);
  if (st.caption) {
    const c = document.createElement('div'); c.className = 'fx-cap'; c.textContent = st.caption;
    if (st.captionColor) c.style.color = st.captionColor;
    wrap.appendChild(c);
  }
  if (st.skip !== false && !opts.preview) { const s = document.createElement('div'); s.className = 'fx-skip'; s.textContent = 'TAP / SPACE でスキップ'; wrap.appendChild(s); }
  // リール回転中の演出はリール窓の下に置く（目押しできるように）
  const rw = opts.underReels ? host.querySelector('.reel-window') : null;
  if (rw) { wrap.classList.add('under'); host.insertBefore(wrap, rw); } else host.appendChild(wrap);
  // 台全体に出すときに「スロットを表示」なら、リールと操作パネルの部分をくり抜いて見せる（そこは押せる）
  let ro: ResizeObserver | null = null;
  if (opts.holes?.length) {
    const els = opts.holes.map(q => host.querySelector<HTMLElement>(q)).filter((x): x is HTMLElement => !!x);
    const cut = () => {
      const hb = host.getBoundingClientRect();
      if (!hb.width) return;
      const sx = host.offsetWidth / hb.width, sy = host.offsetHeight / hb.height;   // 拡大縮小表示の補正
      const W = host.offsetWidth, H = host.offsetHeight;
      let d = `M0 0H${W}V${H}H0Z`;
      // リールのキャンバスは3つのリールそれぞれをくり抜く（リール全体の枠は見せない）
      const rects = els.flatMap(el => (el as HTMLElement & { __rv?: ReelView }).__rv?.reelRects() ?? [el.getBoundingClientRect()]);
      for (const r of rects) {
        const x = (r.left - hb.left) * sx, y = (r.top - hb.top) * sy, w = r.width * sx, h = r.height * sy;
        d += `M${x.toFixed(1)} ${y.toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h${(-w).toFixed(1)}Z`;
      }
      wrap.style.clipPath = `path(evenodd, "${d}")`;
      (wrap.style as CSSStyleDeclaration & { webkitClipPath?: string }).webkitClipPath = wrap.style.clipPath;
    };
    cut(); ro = new ResizeObserver(cut); ro.observe(host);
    wrap.classList.add('holed');
    // リール回転中は演出の下の（見えない）ストップボタンなどもそのまま押せる
    if (opts.passthrough) wrap.style.pointerEvents = 'none';
  }
  requestAnimationFrame(() => wrap.classList.add('on'));

  let finish!: () => void;
  const done = new Promise<void>(res => { finish = res; });
  let ended = false;
  const timers: number[] = [];
  const end = () => {
    if (ended) return; ended = true;
    timers.forEach(t => clearTimeout(t));
    window.removeEventListener('keydown', onKey, true);
    ro?.disconnect();
    if (el instanceof HTMLVideoElement) el.pause();
    wrap.classList.remove('on'); wrap.classList.add('off');
    setTimeout(() => { wrap.remove(); finish(); }, fade * 1000 + 30);
  };
  const onKey = (ev: KeyboardEvent) => { if (st.skip === false) return; if ((opts.noSpace ? ['Escape'] : [' ', 'Enter', 'Escape']).includes(ev.key)) { ev.preventDefault(); ev.stopPropagation(); end(); } };
  if (!opts.preview) {
    window.addEventListener('keydown', onKey, true);
    wrap.addEventListener('pointerdown', ev => { ev.stopPropagation(); if (st.skip !== false) end(); });
  }
  const start = Math.max(0, st.start ?? 0);
  if (el instanceof HTMLVideoElement) {
    const v = el;
    const stopAt = st.end && st.end > start ? st.end : Infinity;
    v.addEventListener('loadedmetadata', () => { if (start > 0) v.currentTime = Math.min(start, Math.max(0, v.duration - 0.05)); }, { once: true });
    v.addEventListener('timeupdate', () => { if (v.currentTime >= stopAt) end(); });
    v.addEventListener('ended', end);
    v.addEventListener('error', end);
    const go = () => v.play().catch(() => { v.muted = true; return v.play(); }).catch(end);   // iPad Safari: 音声付き自動再生が拒否されたら無音で再生
    void go();
    // 安全装置: 長さが分からない・止まったままでも最大 60 秒で終了
    timers.push(window.setTimeout(end, Math.min(60, Number.isFinite(stopAt) ? stopAt - start + 2 : 60) * 1000));
  } else {
    timers.push(window.setTimeout(end, Math.max(0.3, Math.min(30, st.duration ?? 3)) * 1000));
    el.addEventListener('error', end);
  }
  return { done, stop: end };
}

/** 「スロットを表示」でくり抜く部分（リール・操作パネル） */
/** 台全体の演出で「スロットを表示」した時に見せる部分: 3つのリールだけ */
export const SLOT_PARTS = ['.reels'];

/** 台ごとの差し替え演出 */
export class EffectOverrides {
  private map = new Map<string, EffectOverride>();
  private urls = new Map<string, string>();
  constructor(private backend: Backend, private model: string, private machineId: string) {}

  async load() {
    try {
      const list = await this.backend.effects(this.model, this.machineId);
      this.map.clear();
      for (const e of list) this.map.set(e.slot, e);   // 台個別が後なので優先
      // 先読み（最初の再生で待たないように）
      for (const e of this.map.values()) {
        void this.backend.mediaUrl(e.media_url).then(u => {
          this.urls.set(e.id, u);
          if (e.media_type === 'image') { const i = new Image(); i.src = u; }
          else { const v = document.createElement('video'); v.preload = 'auto'; v.muted = true; v.src = u; }
        }).catch(() => {});
      }
    } catch { /* 演出差し替えは任意機能: 取得に失敗しても遊技は続ける */ }
  }
  has(key: string) { return this.map.has(key); }

  private gameKey: string | null = null;
  private leverFx: { stop: () => void } | null = null;
  /** レバーオン時: このゲームの演出ポイントを決め、タイミングが「レバーオン時」なら液晶で再生（待たずにリールは回る） */
  beginGame(st: unknown, mode: string, lcdHost: HTMLElement, cabHost?: HTMLElement) {
    this.leverFx?.stop(); this.leverFx = null;
    const k = gameSlotKey(this.model, (st ?? {}) as Record<string, unknown>, mode);
    this.gameKey = k;
    const e = k ? this.map.get(k) : undefined;
    if (!e || (e.settings.timing ?? 'lever') !== 'lever') return;
    void (async () => {
      let url = this.urls.get(e.id);
      try { if (!url) { url = await this.backend.mediaUrl(e.media_url); this.urls.set(e.id, url); } } catch { return; }
      if (this.gameKey !== k) return;
      // リール回転中: 液晶ならリール窓の下、台全体ならスロット部分をくり抜いて表示（どちらも目押しできる）
      const full = e.settings.scope === 'cabinet' && !!cabHost;
      const h = full
        ? playMedia(cabHost!, url, e.media_type, e.settings, { noSpace: true, holes: SLOT_PARTS, passthrough: true })
        : playMedia(lcdHost, url, e.media_type, { ...e.settings, scope: 'lcd' }, { noSpace: true, underReels: true });
      this.leverFx = h; void h.done.then(() => { if (this.leverFx === h) this.leverFx = null; });
    })();
  }
  /** 全リール停止後: タイミングが「全停止後」のゲーム演出を再生（終わるまで待つ） */
  async afterStop(lcdHost: HTMLElement, cabHost: HTMLElement) {
    const k = this.gameKey; this.gameKey = null;
    const e = k ? this.map.get(k) : undefined;
    if (!k || !e || (e.settings.timing ?? 'lever') !== 'stop') return;
    await this.play(k, lcdHost, cabHost);
  }
  mode(key: string) { return this.map.get(key)?.settings.mode ?? 'replace'; }

  /** 差し替えがあれば再生。戻り値 true = 元の演出は行わない */
  async play(key: string, lcdHost: HTMLElement, cabHost: HTMLElement): Promise<boolean> {
    const e = this.map.get(key);
    if (!e) return false;
    let url = this.urls.get(e.id);
    try { if (!url) { url = await this.backend.mediaUrl(e.media_url); this.urls.set(e.id, url); } } catch { return false; }
    const vol = e.media_type === 'video' && (e.settings.volume ?? 1) > 0;
    if (vol) sound.duck(true);
    const full = e.settings.scope === 'cabinet';
    try { await playMedia(full ? cabHost : lcdHost, url, e.media_type, e.settings, full && e.settings.showSlot ? { holes: SLOT_PARTS } : {}).done; }
    finally { if (vol) sound.duck(false); }
    return (e.settings.mode ?? 'replace') === 'replace';
  }
}
