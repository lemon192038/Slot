// 管理画面: 台レイアウト（リール・レバー・ボタンなどの位置と大きさをドラッグで調整）
import { MODEL_IDS, MODEL_NAMES, type ModelId } from '@core/index.ts';

type Esc = (s: string) => string;
/** 編集画面の大きさ（筐体の比率 + 上の編集バー 56px + 余白） */
const FRAME: Record<'wide' | 'tall', { w: number; h: number }> = { wide: { w: 1000, h: 860 }, tall: { w: 520, h: 940 } };

export function layoutTab(main: HTMLElement, esc: Esc) {
  const opts = MODEL_IDS.map(m => `<option value="${m}">${esc(MODEL_NAMES[m])}</option>`).join('');
  main.innerHTML = `
    <div class="adm-card"><h2>台レイアウト</h2>
      <p class="note">台の部品（リール・液晶・レバー・MAX BET・ストップボタン・PUSH・クレジット表示など）の位置と大きさを変えられます。
      枠をドラッグで移動、選んだ部品の右下の丸をドラッグで拡大縮小、矢印キーで1px（Shift で10px）ずつ動かせます。「保存して反映」で全台に反映されます（遊技中の人は座り直すと反映）。
      IRON SIGHT は横長の画面（iPad 横・PC）と縦長の画面で台の形が違うので、それぞれ調整してください。</p>
      <form class="adm-form lay-pick">
        <label>機種 <select name="model">${opts}</select></label>
        <label>台の形 <select name="shape"><option value="tall">縦長の画面</option></select></label>
        <button type="button" class="open-new">別タブで開く</button>
      </form>
      <div class="lay-wrap"><iframe class="lay-frame" title="台レイアウト編集"></iframe></div>
    </div>`;
  const f = main.querySelector<HTMLFormElement>('.lay-pick')!;
  const shape = f.querySelector<HTMLSelectElement>('[name=shape]')!;
  const frame = main.querySelector<HTMLIFrameElement>('.lay-frame')!;
  const url = () => {
    const q = new URLSearchParams(location.search);
    const p = new URLSearchParams({ layout: f.model.value });
    if (q.get('backend')) p.set('backend', q.get('backend')!);
    return `./?${p}`;
  };
  const load = () => {
    const wideOk = (f.model.value as ModelId) === 'gun';
    shape.innerHTML = `${wideOk ? '<option value="wide">横長の画面（iPad 横・PC）</option>' : ''}<option value="tall">縦長の画面</option>`;
    if (wideOk && f.dataset.shape) shape.value = f.dataset.shape;
    const sz = FRAME[shape.value as 'wide' | 'tall'];
    frame.style.width = `${sz.w}px`; frame.style.height = `${sz.h}px`;
    frame.src = url();
  };
  f.model.addEventListener('change', load);
  shape.addEventListener('change', () => { f.dataset.shape = shape.value; const sz = FRAME[shape.value as 'wide' | 'tall']; frame.style.width = `${sz.w}px`; frame.style.height = `${sz.h}px`; });
  main.querySelector('.open-new')!.addEventListener('click', () => window.open(url(), '_blank'));
  load();
}
