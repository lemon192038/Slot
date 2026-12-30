// 管理画面: 演出差し替え（動画・画像のアップロード → 編集 → 保存）
import type { Backend, EffectOverride, EffectSettings } from '../backend/types.ts';
import { MODEL_IDS, MODEL_NAMES } from '@core/index.ts';
import { playMedia } from '../game/effects.ts';
import { EFFECT_SLOTS } from '../game/effect-slots.ts';
import './effects.css';

type Esc = (s: string) => string;
const MAX_MB = 50;
const slotLabel = (model: string, key: string) => EFFECT_SLOTS[model]?.find(s => s.key === key)?.label ?? key;
const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export async function effectsTab(main: HTMLElement, backend: Backend, esc: Esc) {
  const [list, ms] = await Promise.all([backend.admin.effectsAll(), backend.admin.machines()]);
  const num = new Map(ms.map(m => [m.id, m.number]));
  const modelOpts = MODEL_IDS.map(m => `<option value="${m}">${esc(MODEL_NAMES[m])}</option>`).join('');
  const row = (e: EffectOverride) => `<tr data-id="${e.id}">
    <td class="l">${esc(MODEL_NAMES[e.model as keyof typeof MODEL_NAMES] ?? e.model)}</td>
    <td>${e.machine_id ? `${num.get(e.machine_id) ?? '?'}番台` : '全台'}</td>
    <td class="l">${esc(slotLabel(e.model, e.slot))}</td>
    <td>${e.media_type === 'video' ? '動画' : '画像'}</td>
    <td class="l note">${EFFECT_SLOTS[e.model]?.find(x => x.key === e.slot)?.game ? (e.settings.timing === 'stop' ? '全リール停止後に再生' : 'レバーオン時に再生') : e.settings.mode === 'before' ? '元の演出の前に再生' : '差し替え'}${e.settings.scope === 'cabinet' ? (e.settings.showSlot ? ' / 台全体・リール表示' : ' / 台全体') : ''}${e.settings.caption ? ` / 文字「${esc(e.settings.caption)}」` : ''}</td>
    <td><input type="checkbox" class="en" ${e.enabled ? 'checked' : ''}></td>
    <td class="l"><button class="ed">編集</button> <button class="danger del">削除</button></td></tr>`;
  main.innerHTML = `
    <div class="adm-card"><h2>演出を差し替える</h2>
      <p class="note">① 機種・演出ポイント・対象の台を選ぶ → ② 動画か画像をアップロード → ③ 再生範囲・音量・文字などを編集して保存。保存するとすぐに台へ反映されます（遊技中の人は次に着席したときから）。</p>
      <form class="adm-form fx-new">
        <label>機種 <select name="model">${modelOpts}</select></label>
        <label>演出ポイント <select name="slot"></select></label>
        <label>対象 <select name="machine"></select></label>
        <label class="fx-file">素材 <input name="file" type="file" accept="video/mp4,video/webm,video/quicktime,image/png,image/jpeg,image/gif,image/webp" required></label>
        <button>アップロードして編集</button>
      </form>
      <div class="fx-prog" hidden><i></i><span></span></div>
      <p class="note">対応形式: MP4 / WebM / MOV（iPad で確実に再生するなら MP4・H.264 推奨）、PNG / JPEG / GIF / WebP。${MAX_MB}MB まで。</p>
    </div>
    <div class="fx-editor-slot"></div>
    <div class="adm-card"><h2>登録済みの演出（${list.length}）</h2>
      ${list.length ? `<table class="adm"><tr><th class="l">機種</th><th>対象</th><th class="l">演出ポイント</th><th>素材</th><th class="l">内容</th><th>有効</th><th class="l">操作</th></tr>${list.map(row).join('')}</table>` : '<p class="note">まだありません</p>'}
      <p class="note">同じ演出ポイントに「全台」と「台個別」の両方がある場合は、台個別が優先されます。</p></div>`;

  const f = main.querySelector<HTMLFormElement>('.fx-new')!;
  const selModel = f.querySelector<HTMLSelectElement>('[name=model]')!;
  const selSlot = f.querySelector<HTMLSelectElement>('[name=slot]')!;
  const selMach = f.querySelector<HTMLSelectElement>('[name=machine]')!;
  const fill = () => {
    const m = selModel.value;
    const groups = new Map<string, string[]>();
    for (const x of EFFECT_SLOTS[m] ?? []) { if (!groups.has(x.group)) groups.set(x.group, []); groups.get(x.group)!.push(`<option value="${x.key}">${esc(x.label)}</option>`); }
    selSlot.innerHTML = [...groups].map(([g, o]) => `<optgroup label="${esc(g)}">${o.join('')}</optgroup>`).join('');
    selMach.innerHTML = '<option value="">この機種の全台</option>' + ms.filter(x => x.model === m).map(x => `<option value="${x.id}">${x.number}番台</option>`).join('');
  };
  selModel.value = 'gun'; fill();
  selModel.addEventListener('change', fill);

  const prog = main.querySelector<HTMLElement>('.fx-prog')!;
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    const file = f.querySelector<HTMLInputElement>('[name=file]')!.files?.[0];
    if (!file) return;
    if (file.size > MAX_MB * 1024 * 1024) { alert(`${MAX_MB}MB 以下のファイルにしてください`); return; }
    const type: 'video' | 'image' | null = file.type.startsWith('video/') ? 'video' : file.type.startsWith('image/') ? 'image' : null;
    if (!type) { alert('動画か画像を選んでください'); return; }
    const btn = f.querySelector('button')!; btn.disabled = true;
    prog.hidden = false; prog.querySelector('span')!.textContent = 'アップロード中…';
    const bar = prog.querySelector<HTMLElement>('i')!; bar.style.width = '8%';
    try {
      const up = await backend.admin.uploadEffect(file, p => { bar.style.width = `${Math.max(8, p * 100)}%`; });
      prog.querySelector('span')!.textContent = 'アップロード完了';
      const existing = list.find(x => x.model === selModel.value && x.slot === selSlot.value && (x.machine_id ?? '') === selMach.value);
      openEditor(main, backend, esc, {
        id: existing?.id, model: selModel.value, machine_id: selMach.value || null, slot: selSlot.value,
        media_url: up.url, media_path: up.path, media_type: type, enabled: true,
        settings: { ...(existing?.settings ?? {}), mode: existing?.settings.mode ?? 'replace', start: 0, end: undefined, volume: existing?.settings.volume ?? 1, fit: existing?.settings.fit ?? 'cover', skip: existing?.settings.skip ?? true, duration: 3, scope: existing?.settings.scope ?? 'lcd' },
      }, existing?.media_path ?? null, num);
    } catch (e) { alert(`アップロードに失敗しました: ${(e as Error).message}`); prog.hidden = true; }
    finally { btn.disabled = false; }
  });

  main.querySelectorAll<HTMLTableRowElement>('tr[data-id]').forEach(tr => {
    const e = list.find(x => x.id === tr.dataset.id)!;
    tr.querySelector('.ed')!.addEventListener('click', () => openEditor(main, backend, esc, structuredClone(e), null, num));
    tr.querySelector('.del')!.addEventListener('click', async () => {
      if (!confirm(`「${slotLabel(e.model, e.slot)}」の差し替えを削除して、元の演出に戻しますか？`)) return;
      await backend.admin.deleteEffect(e); await effectsTab(main, backend, esc);
    });
    tr.querySelector<HTMLInputElement>('.en')!.addEventListener('change', async ev => {
      await backend.admin.saveEffect({ ...e, enabled: (ev.target as HTMLInputElement).checked });
    });
  });
}

function openEditor(main: HTMLElement, backend: Backend, esc: Esc, e: Omit<EffectOverride, 'id'> & { id?: string }, oldPath: string | null, num: Map<string, number>) {
  const slot = main.querySelector<HTMLElement>('.fx-editor-slot')!;
  const st: EffectSettings = e.settings;
  const isV = e.media_type === 'video';
  const isGame = !!EFFECT_SLOTS[e.model]?.find(x => x.key === e.slot)?.game;
  slot.innerHTML = `<div class="adm-card fx-editor">
    <h2>編集: ${esc(MODEL_NAMES[e.model as keyof typeof MODEL_NAMES] ?? e.model)} / ${e.machine_id ? `${num.get(e.machine_id) ?? '?'}番台` : '全台'} / ${esc(slotLabel(e.model, e.slot))}</h2>
    <div class="fx-grid">
      <div class="fx-left">
        <div class="fx-src">${isV ? '<video controls playsinline preload="auto"></video>' : '<img alt="">'}</div>
        ${isV ? `<div class="fx-trim">
          <div class="fx-tl"><div class="fx-range"></div><div class="fx-head"></div></div>
          <div class="adm-form"><button class="setS">▶| 今の位置を開始に</button><button class="setE">|◀ 今の位置を終了に</button><button class="clrE">終了を最後までに戻す</button></div>
          <div class="adm-form"><label>開始 <input class="s" type="number" step="0.1" min="0" style="width:80px">秒</label><label>終了 <input class="e" type="number" step="0.1" min="0" style="width:80px" placeholder="最後">秒</label><span class="note dur"></span></div>
        </div>` : ''}
        <h3>台での見え方（プレビュー）</h3>
        <div class="fx-mock ${st.scope === 'cabinet' ? 'cab' : ''}"><div class="fx-mock-lcd"><span>液晶</span></div><div class="fx-mock-reels"><i></i><i></i><i></i></div></div>
        <div class="adm-form"><button class="pv">▶ プレビュー再生</button><button class="pvs">■ 停止</button></div>
      </div>
      <div class="fx-right">
        ${isGame ? `<label class="fx-row">再生するタイミング
          <select class="timing"><option value="lever">レバーを引いた時（リール回転中に液晶で再生・目押しできる）</option><option value="stop">全リール停止後（再生が終わるまで次のゲームを待つ）</option></select></label>` : ''}
        <label class="fx-row" ${isGame ? 'hidden' : ''}>再生のしかた
          <select class="mode"><option value="replace">元の演出の代わりに再生（差し替え）</option><option value="before">再生したあと元の演出も行う</option></select></label>
        <label class="fx-row">表示範囲
          <select class="scope"><option value="lcd">液晶だけ</option><option value="cabinet">台全体</option></select></label>
        <label class="fx-row fx-slotrow"><input class="showslot" type="checkbox"> リールの部分だけ見せる（3つのリールをくり抜いて表示） <span class="note slotnote"></span></label>
        <label class="fx-row">収め方
          <select class="fit"><option value="cover">画面いっぱい（はみ出しは切る）</option><option value="contain">全体を表示（余白は黒）</option></select></label>
        ${isV ? '<label class="fx-row">音量 <input class="vol" type="range" min="0" max="1" step="0.05"> <span class="volv"></span></label>' : '<label class="fx-row">表示時間 <input class="dur2" type="number" min="0.3" max="30" step="0.1" style="width:80px"> 秒</label>'}
        <label class="fx-row">フェード <input class="fade" type="number" min="0" max="2" step="0.05" style="width:80px"> 秒</label>
        <label class="fx-row"><input class="skip" type="checkbox"> タップ・スペースでスキップできる</label>
        <label class="fx-row">重ねる文字 <input class="cap" maxlength="40" placeholder="例: TARGET CHANCE!!"></label>
        <label class="fx-row">文字の色 <input class="capc" type="color"></label>
        <label class="fx-row"><input class="en" type="checkbox"> 有効</label>
        <div class="adm-form fx-save"><button class="save primary">保存して反映</button><button class="cancel">閉じる</button></div>
        <p class="note fx-msg"></p>
      </div>
    </div></div>`;
  const $ = <T extends HTMLElement>(q: string) => slot.querySelector<T>(q)!;
  const $o = <T extends HTMLElement>(q: string) => slot.querySelector<T>(q);
  let url = '';
  void backend.mediaUrl(e.media_url).then(u => {
    url = u;
    const m = $o<HTMLVideoElement | HTMLImageElement>('.fx-src video, .fx-src img');
    if (m) m.src = u;
  });
  $<HTMLSelectElement>('.mode').value = st.mode ?? 'replace';
  const tm = $o<HTMLSelectElement>('.timing');
  if (tm) tm.value = st.timing ?? 'lever';
  $<HTMLSelectElement>('.scope').value = st.scope ?? 'lcd';
  $<HTMLInputElement>('.showslot').checked = !!st.showSlot;
  // 台全体のときだけ「スロットを表示」を選べる。レバーオン時に台全体なら目押しのため必ず表示
  const sync = () => {
    const cab = $<HTMLSelectElement>('.scope').value === 'cabinet', lv = tm?.value === 'lever';
    const ss = $<HTMLInputElement>('.showslot');
    $('.fx-slotrow').hidden = !cab;
    if (cab && lv) ss.checked = true;
    ss.disabled = cab && lv;
    $('.slotnote').textContent = cab && lv ? '（レバーオン時は目押しのため必ず表示）' : '';
    $('.fx-mock').classList.toggle('cab', cab);
  };
  tm?.addEventListener('change', sync); $('.scope').addEventListener('change', sync); sync();
  $<HTMLSelectElement>('.fit').value = st.fit ?? 'cover';
  $<HTMLInputElement>('.fade').value = String(st.fadeIn ?? 0.25);
  $<HTMLInputElement>('.skip').checked = st.skip !== false;
  $<HTMLInputElement>('.cap').value = st.caption ?? '';
  $<HTMLInputElement>('.capc').value = st.captionColor ?? '#ffffff';
  $<HTMLInputElement>('.en').checked = e.enabled;

  if (isV) {
    const v = $<HTMLVideoElement>('.fx-src video');
    const sIn = $<HTMLInputElement>('.s'), eIn = $<HTMLInputElement>('.e');
    sIn.value = String(st.start ?? 0); eIn.value = st.end ? String(st.end) : '';
    $<HTMLInputElement>('.vol').value = String(st.volume ?? 1);
    const volv = () => { $('.volv').textContent = `${Math.round(Number($<HTMLInputElement>('.vol').value) * 100)}%`; };
    volv(); $('.vol').addEventListener('input', volv);
    const draw = () => {
      const d = v.duration || 0;
      if (!d) return;
      const s = Math.max(0, Number(sIn.value) || 0), en = Number(eIn.value) || d;
      $('.fx-range').style.left = `${s / d * 100}%`; $('.fx-range').style.width = `${Math.max(0, Math.min(d, en) - s) / d * 100}%`;
      $('.fx-head').style.left = `${v.currentTime / d * 100}%`;
      $('.dur').textContent = `全体 ${fmt(d)} / 使う部分 ${fmt(Math.max(0, Math.min(d, en) - s))}`;
    };
    v.addEventListener('loadedmetadata', draw); v.addEventListener('timeupdate', draw);
    sIn.addEventListener('input', draw); eIn.addEventListener('input', draw);
    $('.setS').addEventListener('click', () => { sIn.value = v.currentTime.toFixed(1); if (eIn.value && Number(eIn.value) <= v.currentTime) eIn.value = ''; draw(); });
    $('.setE').addEventListener('click', () => { if (v.currentTime > Number(sIn.value)) eIn.value = v.currentTime.toFixed(1); draw(); });
    $('.clrE').addEventListener('click', () => { eIn.value = ''; draw(); });
    $('.fx-tl').addEventListener('pointerdown', ev => { const r = $('.fx-tl').getBoundingClientRect(); if (v.duration) v.currentTime = (ev.clientX - r.left) / r.width * v.duration; });
  } else {
    $<HTMLInputElement>('.dur2').value = String(st.duration ?? 3);
  }

  const collect = (): EffectSettings => ({
    mode: $<HTMLSelectElement>('.mode').value as EffectSettings['mode'],
    ...(tm ? { timing: tm.value as EffectSettings['timing'] } : {}),
    scope: $<HTMLSelectElement>('.scope').value as EffectSettings['scope'],
    showSlot: $<HTMLSelectElement>('.scope').value === 'cabinet' && $<HTMLInputElement>('.showslot').checked,
    fit: $<HTMLSelectElement>('.fit').value as EffectSettings['fit'],
    fadeIn: Math.max(0, Math.min(2, Number($<HTMLInputElement>('.fade').value) || 0)),
    skip: $<HTMLInputElement>('.skip').checked,
    caption: $<HTMLInputElement>('.cap').value.trim() || undefined,
    captionColor: $<HTMLInputElement>('.capc').value,
    ...(isV ? {
      start: Math.max(0, Number($<HTMLInputElement>('.s').value) || 0),
      end: Number($<HTMLInputElement>('.e').value) > Number($<HTMLInputElement>('.s').value) ? Number($<HTMLInputElement>('.e').value) : undefined,
      volume: Number($<HTMLInputElement>('.vol').value),
    } : { duration: Math.max(0.3, Math.min(30, Number($<HTMLInputElement>('.dur2').value) || 3)) }),
  });

  let pv: { stop: () => void } | null = null;
  $('.pv').addEventListener('click', () => {
    if (!url) return;
    pv?.stop(); $o<HTMLVideoElement>('.fx-src video')?.pause();
    const s = collect();
    const host = s.scope === 'cabinet' ? $('.fx-mock') : $('.fx-mock-lcd');
    const h = playMedia(host, url, e.media_type, s, { preview: true, holes: s.scope === 'cabinet' && s.showSlot ? ['.fx-mock-reels i:nth-child(1)', '.fx-mock-reels i:nth-child(2)', '.fx-mock-reels i:nth-child(3)'] : undefined });
    pv = h; void h.done.then(() => { if (pv === h) pv = null; });
  });
  $('.pvs').addEventListener('click', () => { pv?.stop(); pv = null; });
  $('.cancel').addEventListener('click', () => { pv?.stop(); slot.innerHTML = ''; });
  $('.save').addEventListener('click', async () => {
    const b = $<HTMLButtonElement>('.save'); b.disabled = true;
    try {
      await backend.admin.saveEffect({ ...e, settings: collect(), enabled: $<HTMLInputElement>('.en').checked });
      // 差し替え前の素材が他で使われていなければ消す
      if (oldPath && oldPath !== e.media_path) await backend.admin.deleteEffect({ id: '00000000-0000-0000-0000-000000000000', model: e.model, machine_id: e.machine_id, slot: '', media_url: '', media_path: oldPath, media_type: e.media_type, settings: {}, enabled: false }).catch(() => {});
      pv?.stop();
      await effectsTab(main, backend, esc);
      main.querySelector('.adm-card .note')!.insertAdjacentHTML('beforebegin', '<p class="msg show ok">保存しました。台に反映されています。</p>');
    } catch (err) { $('.fx-msg').textContent = `保存に失敗しました: ${(err as Error).message}`; b.disabled = false; }
  });
  slot.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
