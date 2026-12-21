// 3機種共通: リアルなレバーと、キーボード操作
import './styles/lever.css';

/** レバーのマークアップ（クリック判定は .btn-lever 全体） */
export const leverHTML = () =>
  `<button class="btn-lever lever3d" aria-label="レバー（Space）"><span class="lv-shadow"></span><span class="lv-plate"><i></i></span>` +
  `<span class="lv-arm"><span class="lv-shaft"></span><span class="lv-knob"></span></span><span class="lv-key">SPACE</span></button>`;

/** レバーを叩いたアニメーション（ポインター・キーボード共通） */
export function kickLever(el: Element | null) {
  if (!el) return;
  el.classList.remove('kick'); void (el as HTMLElement).offsetWidth; el.classList.add('kick');
}

export type KeyCmd = { t: 'lever' } | { t: 'stop'; i: number } | { t: 'bet' } | { t: 'help' } | { t: 'push' } | { t: 'trigger' };
const STOP_CODES: Record<string, number> = {
  Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2,
  KeyZ: 0, KeyX: 1, KeyC: 2, KeyJ: 0, KeyK: 1, KeyL: 2, ArrowLeft: 0, ArrowDown: 1, ArrowRight: 2,
};
/**
 * キー → 操作。日本語入力ON（e.key が 'Process'）でも効くよう e.code で判定する。
 * 入力欄にフォーカスがある時・修飾キー付きは無視。
 */
export function keyCommand(e: KeyboardEvent): KeyCmd | null {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return null;
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return null;
  if (t && t.tagName === 'BUTTON') t.blur();   // フォーカス中のボタンが Space/Enter で二重に反応しないように
  const c = e.code;
  if (c === 'Space' || c === 'Enter' || c === 'NumpadEnter' || c === 'ArrowUp') return { t: 'lever' };
  if (c in STOP_CODES) return { t: 'stop', i: STOP_CODES[c] };
  if (c === 'KeyB') return { t: 'bet' };
  if (c === 'KeyP') return { t: 'push' };
  if (c === 'KeyT') return { t: 'trigger' };
  if (c === 'KeyH' || c === 'Slash') return { t: 'help' };
  return null;
}
