// 演出差し替え: 管理画面で登録した動画・画像を、指定の演出ポイントで再生する（3機種共通）
import type { Backend, EffectOverride, EffectSettings } from '../backend/types.ts';
import { sound } from './audio.ts';
import './styles/effects.css';

/** 差し替えできる演出ポイント（キー = イベント名、勝敗のあるものは :WIN / :LOSE） */
export const EFFECT_SLOTS: Record<string, { key: string; label: string }[]> = {
  gun: [
    { key: 'CZ_START', label: 'CZ突入（スクワッドファイト）' },
    { key: 'CZ_END:WIN', label: 'CZ成功' },
    { key: 'CZ_END:LOSE', label: 'CZ失敗' },
    { key: 'THE_END', label: 'LAST SHOT（AT確定）' },
    { key: 'AT_START', label: 'AT突入（IRON RUSH）' },
    { key: 'SC_START', label: 'スナイパーチャンス（ターゲットチャンス）突入' },
    { key: 'SNIPE', label: 'スナイパーチャンス／ファントムバトル 命中時のスナイプ演出' },
    { key: 'SC_END:WIN', label: 'スナイパーチャンス勝利' },
    { key: 'SC_END:LOSE', label: 'スナイパーチャンス敗北' },
    { key: 'PB_START', label: 'ファントムバトル突入' },
    { key: 'PB_END:WIN', label: 'ファントムバトル勝利' },
    { key: 'PB_END:LOSE', label: 'ファントムバトル敗北' },
    { key: 'SP_START', label: '上乗せ特化ゾーン突入' },
    { key: 'UAT_START', label: '上位AT突入（IRON RUSH ∞）' },
    { key: 'PULLBACK', label: '引き戻し' },
    { key: 'AT_END', label: 'AT終了（リザルト）' },
  ],
  v1: [
    { key: 'CZ_START', label: 'CZ突入（DIVE ZONE）' },
    { key: 'CZ_END:LOSE', label: 'CZ失敗' },
    { key: 'AT_START', label: 'AT突入' },
    { key: 'BONUS_START', label: 'ボーナス開始' },
    { key: 'OD_START', label: '上乗せ特化（OVERDRIVE）' },
    { key: 'UAT_START', label: '上位AT突入' },
    { key: 'AT_END', label: 'AT終了（リザルト）' },
    { key: 'LIMIT', label: '有利区間完走' },
  ],
  v2: [
    { key: 'CZ_START', label: 'CZ突入' },
    { key: 'CZ_END:LOSE', label: 'CZ失敗' },
    { key: 'AT_START', label: 'AT突入' },
    { key: 'BONUS_START', label: 'ボーナス開始' },
    { key: 'BTL_START', label: 'シュートチャンス突入' },
    { key: 'BTL_END:WIN', label: 'シュートチャンス勝利' },
    { key: 'BTL_END:LOSE', label: 'シュートチャンス敗北' },
    { key: 'OD_START', label: '上乗せ特化（STAR PARADE）' },
    { key: 'UAT_START', label: '上位AT突入' },
    { key: 'AT_END', label: 'AT終了（リザルト）' },
    { key: 'LIMIT', label: '有利区間完走' },
  ],
};

export const slotKey = (e: { t: string; win?: unknown }) => e.t + (typeof e.win === 'boolean' ? (e.win ? ':WIN' : ':LOSE') : '');

/** 再生（管理画面のプレビューと共通）。終了・スキップで resolve */
export function playMedia(host: HTMLElement, url: string, type: 'video' | 'image', st: EffectSettings, opts: { preview?: boolean } = {}): { done: Promise<void>; stop: () => void } {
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
  host.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('on'));

  let finish!: () => void;
  const done = new Promise<void>(res => { finish = res; });
  let ended = false;
  const timers: number[] = [];
  const end = () => {
    if (ended) return; ended = true;
    timers.forEach(t => clearTimeout(t));
    window.removeEventListener('keydown', onKey, true);
    if (el instanceof HTMLVideoElement) el.pause();
    wrap.classList.remove('on'); wrap.classList.add('off');
    setTimeout(() => { wrap.remove(); finish(); }, fade * 1000 + 30);
  };
  const onKey = (ev: KeyboardEvent) => { if (st.skip === false) return; if ([' ', 'Enter', 'Escape'].includes(ev.key)) { ev.preventDefault(); ev.stopPropagation(); end(); } };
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
  mode(key: string) { return this.map.get(key)?.settings.mode ?? 'replace'; }

  /** 差し替えがあれば再生。戻り値 true = 元の演出は行わない */
  async play(key: string, lcdHost: HTMLElement, cabHost: HTMLElement): Promise<boolean> {
    const e = this.map.get(key);
    if (!e) return false;
    let url = this.urls.get(e.id);
    try { if (!url) { url = await this.backend.mediaUrl(e.media_url); this.urls.set(e.id, url); } } catch { return false; }
    const vol = e.media_type === 'video' && (e.settings.volume ?? 1) > 0;
    if (vol) sound.duck(true);
    try { await playMedia(e.settings.scope === 'cabinet' ? cabHost : lcdHost, url, e.media_type, e.settings).done; }
    finally { if (vol) sound.duck(false); }
    return (e.settings.mode ?? 'replace') === 'replace';
  }
}
