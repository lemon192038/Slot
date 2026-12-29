// エントリ: ログイン → ホール（台選択） → 遊技
import './styles.css';
import { getBackend, type HallMachine, type Session } from './backend/index.ts';
import { sound } from './game/audio.ts';
import { getModel, MODEL_NAMES, type ModelId } from '@core/index.ts';

interface Screen { destroy(): void }
type ScreenCtor = new (root: HTMLElement, b: typeof backend, id: string, label: string, onExit: (m?: string) => void) => Screen;
/** 機種ごとの遊技画面（必要になった時点で読み込む） */
const SCREENS: Record<ModelId, () => Promise<ScreenCtor>> = {
  v1: () => import('./game/v1/play.ts').then(m => m.MachineScreen as unknown as ScreenCtor),
  v2: () => import('./game/v2/play.ts').then(m => m.MachineScreen as unknown as ScreenCtor),
  gun: () => import('./game/gun/play.ts').then(m => m.MachineScreen as unknown as ScreenCtor),
};

const backend = getBackend();
const app = document.getElementById('app')!;
let current: Screen | null = null;
let hallTimer = 0;

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function flash(msg: string, el: HTMLElement | null = document.querySelector('.msg')) {
  if (el) { el.textContent = msg; el.classList.add('show'); }
}

async function route(msg?: string) {
  clearInterval(hallTimer);
  const s = await backend.session().catch(() => null);
  if (!s) return loginView(msg);
  return hallView(s, msg);
}

function loginView(msg?: string) {
  app.innerHTML = `
  <div class="login">
    <div class="login-card">
      <h1 class="brand">ASTRAL LINK</h1>
      <p class="tag">― 星界接続 ― オンライン・パチスロ</p>
      <form class="login-form">
        <input name="email" type="email" placeholder="メールアドレス" autocomplete="email" required>
        <input name="password" type="password" placeholder="パスワード（6文字以上）" autocomplete="current-password" required>
        <input name="name" type="text" placeholder="表示名（新規登録時）" maxlength="20">
        <div class="row">
          <button type="submit" name="mode" value="in" class="primary">ログイン</button>
          <button type="submit" name="mode" value="up">新規登録</button>
        </div>
      </form>
      <button class="guest">ゲストで遊ぶ</button>
      <p class="msg ${msg ? 'show' : ''}">${msg ? esc(msg) : ''}</p>
      <p class="note">${backend.kind === 'local'
        ? 'ローカルデモモード（Supabase未設定）: データはこのブラウザに保存されます。管理者: admin@local / admin'
        : 'サーバー: Supabase'}</p>
      <a class="admin-link" href="./admin.html">管理コンソール</a>
    </div>
  </div>`;
  const form = app.querySelector<HTMLFormElement>('.login-form')!;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const mode = (e.submitter as HTMLButtonElement | null)?.value ?? 'in';
    try {
      if (mode === 'up') await backend.signUp(String(fd.get('email')), String(fd.get('password')), String(fd.get('name') || ''));
      else await backend.signIn(String(fd.get('email')), String(fd.get('password')));
      await route();
    } catch (err) { flash((err as Error).message); }
  });
  app.querySelector('.guest')!.addEventListener('click', async () => {
    try { await backend.signInGuest(); await route(); } catch (err) { flash((err as Error).message); }
  });
}

const MODE_BADGE: Record<string, string> = { NORMAL: '', CHG: 'cz', CZ: 'cz', EP: 'cz', BIG: 'big', REG: 'reg', AT: 'at', BTL: 'at', OD: 'at', UAT: 'uat', LJ: 'at', SC: 'at', LAC: 'at', SP: 'at', PB: 'uat' };

function card(m: HallMachine) {
  const status = !m.enabled ? '<span class="st off">停止中</span>' : m.mine ? '<span class="st mine">あなたの台</span>' : m.occupied ? '<span class="st busy">遊技中</span>' : '<span class="st free">空き台</span>';
  const hist = m.history.slice(0, 6).map(h => `<i class="h-${h.t.toLowerCase()}" title="${h.t} ${h.g}G">${h.t}</i>`).join('');
  const modeName = m.mode !== 'NORMAL' && m.occupied ? `<span class="badge ${MODE_BADGE[m.mode] ?? ''}">${getModel(m.model).modeNames[m.mode] ?? m.mode}</span>` : '';
  const gun = m.model === 'gun';
  return `
  <button class="mcard model-${m.model} ${!m.enabled || (m.occupied && !m.mine) ? 'disabled' : ''}" data-id="${m.id}" data-num="${m.number}" data-model="${m.model}">
    <div class="mtop"><span class="mnum">${m.number}</span>${status}</div>
    <div class="mname">${m.name === MODEL_NAMES[m.model as ModelId] ? '' : `<span class="mkind">${MODEL_NAMES[m.model as ModelId] ?? ''}</span> `}${esc(m.name)} ${modeName}</div>
    <div class="counter">
      <div><b>${m.since_hit}</b><span>現在</span></div>
      ${gun ? `<div class="c-cz"><b>${m.cz}</b><span>CZ</span></div><div class="c-uat"><b>${m.uat}</b><span>上位</span></div>`
    : `<div class="c-big"><b>${m.big}</b><span>BIG</span></div><div class="c-reg"><b>${m.reg}</b><span>REG</span></div>`}
      <div class="c-at"><b>${m.at}</b><span>AT</span></div>
    </div>
    <div class="total">総回転 ${m.games.toLocaleString()}G</div>
    <div class="hist">${hist || '<em>履歴なし</em>'}</div>
  </button>`;
}

async function hallView(s: Session, msg?: string) {
  app.innerHTML = `
  <div class="hall">
    <header class="hall-head">
      <h1 class="brand small">ASTRAL LINK</h1>
      <div class="me">
        <span class="name">${esc(s.name)}${s.guest ? '（ゲスト）' : ''}</span>
        <span class="coins">🪙 <b class="coin-val">${s.coins.toLocaleString()}</b> 枚</span>
        ${s.isAdmin ? '<a class="btn" href="./admin.html">管理</a>' : ''}
        <button class="btn logout">ログアウト</button>
      </div>
    </header>
    <p class="msg ${msg ? 'show' : ''}">${msg ? esc(msg) : ''}</p>
    <div class="hall-info">台を選んでください（1人1台・5分操作が無いと自動で空き台になります）</div>
    <div class="grid"></div>
  </div>`;
  app.querySelector('.logout')!.addEventListener('click', async () => { await backend.signOut(); await route(); });
  const grid = app.querySelector<HTMLElement>('.grid')!;
  const load = async () => {
    try {
      const list = await backend.hall();
      grid.innerHTML = list.map(card).join('') || '<p>台がありません。管理コンソールで追加してください。</p>';
      const me = await backend.session();
      if (me) app.querySelector('.coin-val')!.textContent = me.coins.toLocaleString();
    } catch (e) { flash((e as Error).message); }
  };
  grid.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.mcard');
    if (!b || b.classList.contains('disabled')) return;
    sound.unlock();
    try {
      const ok = await backend.sit(b.dataset.id!);
      if (!ok) { flash('この台は他のプレイヤーが遊技中です'); await load(); return; }
      clearInterval(hallTimer);
      app.innerHTML = '';
      const Ctor = await (SCREENS[b.dataset.model as ModelId] ?? SCREENS.v2)();
      current = new Ctor(app, backend, b.dataset.id!, `${b.dataset.num}番台`, (m?: string) => { current = null; void route(m); });
    } catch (err) { flash((err as Error).message); }
  });
  await load();
  hallTimer = window.setInterval(load, 15000);
}

/** 管理画面の「台レイアウト」から開く編集モード（?layout=<機種>）。遊技はせず、台の見た目だけ表示して部品を調整する */
async function layoutEditView(model: ModelId) {
  const s = await backend.session().catch(() => null);
  if (!s?.isAdmin) { app.innerHTML = '<p class="lay-deny">管理者でログインしてください（ログイン後にこのページを開き直してください）</p>'; return; }
  const [{ LayoutEditor }, Ctor] = await Promise.all([import('./game/layout.ts'), SCREENS[model]()]);
  const m = getModel(model);
  const stats = { games: 0, coin_in: 0, coin_out: 0, big: 0, reg: 0, at: 0, uat: 0, cz: 0, max_got: 0, history: [] };
  const nope = () => Promise.reject(new Error('レイアウト編集中は遊技できません'));
  // 遊技画面に渡す見本用バックエンド（サーバーには何も書かない）
  const preview = Object.assign(Object.create(backend), {
    state: async () => ({ machine: { id: 'preview', number: 0, name: MODEL_NAMES[model], model }, state: m.initialState(), pending: null, coins: 1000, stats }),
    lever: nope, settle: nope, heartbeat: async () => {}, leave: async () => {}, effects: async () => [],
  }) as typeof backend;
  document.body.classList.add('layout-edit');
  app.innerHTML = '';
  current = new Ctor(app, preview, 'preview', 'レイアウト編集', () => {});
  const layout = await backend.layout(model);
  new LayoutEditor(app, model, layout, l => backend.admin.saveLayout(model, l));
}

window.addEventListener('pagehide', () => { if (current) current.destroy(); });
document.addEventListener('gesturestart', e => e.preventDefault()); // iOS ピンチズーム抑止
const layoutModel = new URLSearchParams(location.search).get('layout') as ModelId | null;
if (layoutModel && layoutModel in SCREENS) void layoutEditView(layoutModel); else void route();
