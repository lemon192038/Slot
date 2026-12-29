// 管理コンソール: 台設定(1〜6)・稼働停止・台追加/削除・データリセット・ユーザーのメダル付与・遊技ログ・初期設定
import '../styles.css';
import { getBackend, type AdminMachine, type AdminUser, type SpinRow } from '../backend/index.ts';
import { effectsTab } from './effects.ts';
import { layoutTab } from './layout.ts';
import { ROLE_NAMES, getModel, MODEL_IDS, MODEL_NAMES, type Role } from '@core/index.ts';

const backend = getBackend();
const root = document.getElementById('admin')!;
type Tab = 'dash' | 'machines' | 'users' | 'effects' | 'layout' | 'logs' | 'config';
let tab: Tab = 'dash';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const rate = (out: number, inn: number) => (inn ? (out / inn * 100).toFixed(1) + '%' : '-');
const num = (n: number) => n.toLocaleString();

async function start() {
  const s = await backend.session().catch(() => null);
  if (!s || !s.isAdmin) {
    root.innerHTML = `
      <div class="login"><div class="login-card">
        <h1 class="brand">ADMIN</h1><p class="tag">ASTRAL LINK 管理コンソール</p>
        <form class="login-form">
          <input name="email" type="email" placeholder="管理者メール" required>
          <input name="password" type="password" placeholder="パスワード" required>
          <button class="primary" style="padding:13px;border-radius:10px;border:0;color:#fff;font-weight:700">ログイン</button>
        </form>
        <p class="msg ${s ? 'show' : ''}">${s ? 'このアカウントには管理者権限がありません' : ''}</p>
        <p class="note">${backend.kind === 'local' ? 'ローカルデモ: admin@local / admin' : '管理者権限は profiles.is_admin で付与します（README参照）'}</p>
        <a class="admin-link" href="./index.html">ゲームへ戻る</a>
      </div></div>`;
    const f = root.querySelector<HTMLFormElement>('form')!;
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const fd = new FormData(f);
      try { await backend.signIn(String(fd.get('email')), String(fd.get('password'))); await start(); }
      catch (err) { const m = root.querySelector('.msg')!; m.textContent = (err as Error).message; m.classList.add('show'); }
    });
    return;
  }
  root.innerHTML = `
    <div class="adm-head"><h1 class="brand small">ASTRAL LINK 管理</h1>
      <div class="me"><span>${esc(s.name)}</span><span class="note">${backend.kind === 'local' ? 'ローカルデモ' : 'Supabase'}</span>
      <a class="btn" href="./index.html">ゲーム</a><button class="btn out">ログアウト</button></div></div>
    <nav class="adm-tabs">
      <button data-t="dash">ダッシュボード</button><button data-t="machines">台管理</button>
      <button data-t="users">ユーザー</button><button data-t="effects">演出差し替え</button><button data-t="layout">台レイアウト</button><button data-t="logs">遊技ログ</button><button data-t="config">設定</button>
      <button class="reload">↻ 更新</button>
    </nav>
    <main class="adm-main"></main>`;
  root.querySelector('.out')!.addEventListener('click', async () => { await backend.signOut(); await start(); });
  root.querySelectorAll<HTMLButtonElement>('.adm-tabs [data-t]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.t as Tab; void render(); }));
  root.querySelector('.reload')!.addEventListener('click', () => void render());
  await render();
}

async function render() {
  root.querySelectorAll<HTMLButtonElement>('.adm-tabs [data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  const main = root.querySelector<HTMLElement>('.adm-main')!;
  main.innerHTML = '<p class="note">読み込み中…</p>';
  try {
    if (tab === 'dash') await dash(main);
    else if (tab === 'machines') await machines(main);
    else if (tab === 'users') await users(main);
    else if (tab === 'effects') await effectsTab(main, backend, esc);
    else if (tab === 'layout') layoutTab(main, esc);
    else if (tab === 'logs') await logs(main);
    else await config(main);
  } catch (e) { main.innerHTML = `<p class="msg show">${esc((e as Error).message)}</p>`; }
}

async function dash(main: HTMLElement) {
  const ms = await backend.admin.machines();
  const tot = ms.reduce((a, m) => ({ games: a.games + m.stats.games, inn: a.inn + m.stats.coin_in, out: a.out + m.stats.coin_out, big: a.big + m.stats.big, reg: a.reg + m.stats.reg, at: a.at + m.stats.at }), { games: 0, inn: 0, out: 0, big: 0, reg: 0, at: 0 });
  const playing = ms.filter(m => m.occupied_by && m.occupied_at && Date.now() - Date.parse(m.occupied_at) < 300000).length;
  const bySetting = [1, 2, 3, 4, 5, 6].map(s => {
    const g = ms.filter(m => m.setting === s);
    const i = g.reduce((a, m) => a + m.stats.coin_in, 0), o = g.reduce((a, m) => a + m.stats.coin_out, 0);
    return `<tr><td class="l set-${s}">設定${s}</td><td>${g.length}台</td><td>${num(g.reduce((a, m) => a + m.stats.games, 0))}</td><td>${rate(o, i)}</td></tr>`;
  }).join('');
  main.innerHTML = `
    <div class="adm-card"><h2>ホール概況</h2><div class="kpis">
      <div class="kpi"><b>${ms.length}</b><span>設置台数</span></div>
      <div class="kpi"><b>${playing}</b><span>遊技中</span></div>
      <div class="kpi"><b>${num(tot.games)}</b><span>総回転数</span></div>
      <div class="kpi"><b>${num(tot.inn)}</b><span>IN（投入）</span></div>
      <div class="kpi"><b>${num(tot.out)}</b><span>OUT（払出）</span></div>
      <div class="kpi"><b class="${tot.inn - tot.out >= 0 ? 'pos' : 'neg'}">${num(tot.inn - tot.out)}</b><span>ホール差枚</span></div>
      <div class="kpi"><b>${rate(tot.out, tot.inn)}</b><span>ホール機械割</span></div>
      <div class="kpi"><b>${tot.big} / ${tot.reg} / ${tot.at}</b><span>BIG / REG / AT</span></div>
    </div></div>
    <div class="adm-card"><h2>設定別 実績</h2><table class="adm"><tr><th class="l">設定</th><th>台数</th><th>総回転</th><th>実機械割</th></tr>${bySetting}</table>
    <p class="note">理論値（シミュレーション・完全攻略時）: 設定1 約99% 〜 設定6 約109%</p></div>`;
}

async function machines(main: HTMLElement) {
  const ms = await backend.admin.machines();
  const row = (m: AdminMachine) => {
    const live = m.occupied_by && m.occupied_at && Date.now() - Date.parse(m.occupied_at) < 300000;
    return `<tr data-id="${m.id}">
      <td class="l"><b>${m.number}</b></td>
      <td class="l"><input class="nm" value="${esc(m.name)}" size="12"><br><select class="mdl">${MODEL_IDS.map(k => `<option value="${k}" ${k === m.model ? 'selected' : ''}>${MODEL_NAMES[k]}</option>`).join('')}</select></td>
      <td><select class="set">${[1, 2, 3, 4, 5, 6].map(s => `<option ${s === m.setting ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
      <td><label><input type="checkbox" class="en" ${m.enabled ? 'checked' : ''}> 稼働</label></td>
      <td class="l">${live ? '遊技中' : '空き'}${m.pending ? ' (保留)' : ''}</td>
      <td class="l">${getModel(m.model).modeNames[m.mode] ?? m.mode}</td>
      <td>${num(m.stats.games)}</td><td>${m.since_hit}</td>
      <td>${num(m.stats.coin_in)}</td><td>${num(m.stats.coin_out)}</td>
      <td class="${m.stats.coin_out - m.stats.coin_in > 0 ? 'neg' : 'pos'}">${num(m.stats.coin_out - m.stats.coin_in)}</td>
      <td>${rate(m.stats.coin_out, m.stats.coin_in)}</td>
      <td>${m.model === 'gun' ? `CZ${m.stats.cz ?? 0}` : `${m.stats.big}/${m.stats.reg}`}/${m.stats.at}/${m.stats.uat}</td>
      <td class="l"><button class="save">保存</button> <button class="rs">データ消去</button> <button class="rsa">台リセット</button> <button class="danger del">削除</button></td>
    </tr>`;
  };
  main.innerHTML = `
    <div class="adm-card"><h2>台の追加</h2>
      <form class="adm-form add"><input name="count" type="number" min="1" max="100" value="5"> 台を
      設定 <select name="setting">${[1, 2, 3, 4, 5, 6].map(s => `<option>${s}</option>`).join('')}</select>
      機種 <select name="model">${MODEL_IDS.map(k => `<option value="${k}">${MODEL_NAMES[k]}</option>`).join('')}</select>
      表示名 <input name="name" placeholder="未入力なら機種名"> <button>追加</button></form>
      <p class="note">一括設定変更: <button class="bulk" data-s="1">全台1</button> <button class="bulk" data-s="r">ランダム(1〜6)</button> <button class="bulk" data-s="6">全台6</button></p>
    </div>
    <div class="adm-card"><h2>台一覧（${ms.length}台）</h2>
    <table class="adm"><tr><th class="l">台番</th><th class="l">機種名</th><th>設定</th><th>稼働</th><th class="l">状況</th><th class="l">モード</th><th>総回転</th><th>現在G</th><th>IN</th><th>OUT</th><th>客差枚</th><th>機械割</th><th>B/R/AT/上位</th><th class="l">操作</th></tr>
    ${ms.map(row).join('')}</table>
    <p class="note">「データ消去」= 統計のみリセット（天井・AT状態は維持）。「台リセット」= 統計と内部状態（ゲーム数・AT・フラグ）を初期化。</p></div>`;
  main.querySelector<HTMLFormElement>('.add')!.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const model = String(fd.get('model')) as keyof typeof MODEL_NAMES;
    await backend.admin.addMachines(Number(fd.get('count')), Number(fd.get('setting')), String(fd.get('name') || MODEL_NAMES[model]), model);
    await render();
  });
  main.querySelectorAll<HTMLButtonElement>('.bulk').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('全台の設定を変更しますか？')) return;
    for (const m of ms) await backend.admin.updateMachine(m.id, { setting: b.dataset.s === 'r' ? 1 + Math.floor(Math.random() * 6) : Number(b.dataset.s) });
    await render();
  }));
  main.querySelectorAll<HTMLTableRowElement>('tr[data-id]').forEach(tr => {
    const id = tr.dataset.id!;
    tr.querySelector('.save')!.addEventListener('click', async () => {
      const mdl = tr.querySelector<HTMLSelectElement>('.mdl')!.value;
      const cur = ms.find(x => x.id === id)!;
      if (mdl !== cur.model && !confirm('機種を変更すると台の内部状態と統計が初期化されます。よろしいですか？')) return;
      await backend.admin.updateMachine(id, {
        ...(mdl !== cur.model ? { model: mdl } : {}),
        setting: Number(tr.querySelector<HTMLSelectElement>('.set')!.value),
        enabled: tr.querySelector<HTMLInputElement>('.en')!.checked,
        name: (() => { const v = tr.querySelector<HTMLInputElement>('.nm')!.value.slice(0, 40); return mdl !== cur.model && v === MODEL_NAMES[cur.model as keyof typeof MODEL_NAMES] ? MODEL_NAMES[mdl as keyof typeof MODEL_NAMES] : v; })(),
      });
      await render();
    });
    tr.querySelector('.rs')!.addEventListener('click', async () => { if (confirm('統計データを消去しますか？')) { await backend.admin.resetMachine(id, true); await render(); } });
    tr.querySelector('.rsa')!.addEventListener('click', async () => { if (confirm('台の内部状態も含めて初期化しますか？')) { await backend.admin.resetMachine(id, false); await render(); } });
    tr.querySelector('.del')!.addEventListener('click', async () => { if (confirm('この台を削除しますか？（ログも削除されます）')) { await backend.admin.deleteMachine(id); await render(); } });
  });
}

async function users(main: HTMLElement) {
  const us = await backend.admin.users();
  const row = (u: AdminUser) => `<tr data-id="${u.id}">
    <td class="l">${esc(u.display_name)}</td><td class="l note">${u.id.slice(0, 8)}</td><td>${num(u.coins)}</td>
    <td>${u.is_admin ? '管理者' : '-'}</td><td class="l">${new Date(u.created_at).toLocaleString()}</td>
    <td class="l"><input class="amt" type="number" value="1000" style="width:90px"> <input class="why" placeholder="理由" size="10"> <button class="g">付与/減算</button>
    <button class="adm-toggle">${u.is_admin ? '権限解除' : '管理者に'}</button></td></tr>`;
  main.innerHTML = `<div class="adm-card"><h2>ユーザー（${us.length}）</h2>
    <table class="adm"><tr><th class="l">表示名</th><th class="l">ID</th><th>メダル</th><th>権限</th><th class="l">登録</th><th class="l">操作</th></tr>${us.map(row).join('')}</table>
    <p class="note">マイナス値で減算できます（0未満にはなりません）。</p></div>
    <div class="adm-card"><h2>メールアドレスで管理者を追加</h2>
      <form class="adm-form inv"><input name="em" type="email" placeholder="example@example.com" required size="30"> <button>管理者にする</button></form>
      <p class="note">登録済みならすぐに管理者になります。未登録の場合は、そのメールアドレスで新規登録した時点で管理者になります。</p></div>`;
  main.querySelector<HTMLFormElement>('.inv')!.addEventListener('submit', async e => {
    e.preventDefault();
    const em = String(new FormData(e.target as HTMLFormElement).get('em') ?? '').trim();
    if (!em) return;
    const r = await backend.admin.inviteAdmin(em);
    alert(r === 'granted' ? `${em} に管理者権限を付与しました` : `${em} を招待しました（登録時に管理者になります）`);
    await render();
  });
  main.querySelectorAll<HTMLTableRowElement>('tr[data-id]').forEach(tr => {
    const id = tr.dataset.id!;
    tr.querySelector('.g')!.addEventListener('click', async () => {
      const amt = Math.trunc(Number(tr.querySelector<HTMLInputElement>('.amt')!.value));
      if (!amt) return;
      await backend.admin.grant(id, amt, tr.querySelector<HTMLInputElement>('.why')!.value);
      await render();
    });
    tr.querySelector('.adm-toggle')!.addEventListener('click', async () => {
      const u = us.find(x => x.id === id)!;
      if (confirm(`${u.display_name} の管理者権限を${u.is_admin ? '解除' : '付与'}しますか？`)) { await backend.admin.setAdmin(id, !u.is_admin); await render(); }
    });
  });
}

async function logs(main: HTMLElement) {
  const [rows, ms] = await Promise.all([backend.admin.spins(300), backend.admin.machines()]);
  const num2 = new Map(ms.map(m => [m.id, m.number]));
  const row = (s: SpinRow) => `<tr><td>${s.id}</td><td class="l">${new Date(s.created_at).toLocaleTimeString()}</td><td>${num2.get(s.machine_id) ?? '-'}</td>
    <td>${s.game_no}</td><td class="l">${s.mode}</td><td class="l">${ROLE_NAMES[s.role as Role] ?? s.role}${s.flag ? ` <b style="color:#f66">+${s.flag}</b>` : ''}</td>
    <td>${s.bet}</td><td>${s.pay}</td><td class="l">${s.stops.join('-')}</td><td class="l">${s.events.map(e => e.t).join(', ')}</td></tr>`;
  main.innerHTML = `<div class="adm-card"><h2>遊技ログ（直近300件・サーバー抽選結果）</h2>
    <table class="adm"><tr><th>#</th><th class="l">時刻</th><th>台</th><th>G</th><th class="l">モード</th><th class="l">成立役</th><th>BET</th><th>払出</th><th class="l">停止位置</th><th class="l">イベント</th></tr>${rows.map(row).join('')}</table></div>`;
}

async function config(main: HTMLElement) {
  const c = await backend.admin.getConfig();
  main.innerHTML = `<div class="adm-card"><h2>ホール設定</h2>
    <form class="adm-form cfg">新規ユーザー初期メダル <input name="ic" type="number" min="0" value="${c.initial_coins}"> 枚 <button>保存</button></form>
    ${backend.kind === 'local' ? '<p class="note" style="margin-top:20px">ローカルデモの全データ初期化: <button class="wipe danger">全データ消去</button></p>' : ''}</div>`;
  main.querySelector<HTMLFormElement>('.cfg')!.addEventListener('submit', async e => {
    e.preventDefault();
    await backend.admin.setConfig({ initial_coins: Math.max(0, Number(new FormData(e.target as HTMLFormElement).get('ic'))) });
    await render();
  });
  main.querySelector('.wipe')?.addEventListener('click', () => {
    if (!confirm('ローカルの全データを消去しますか？')) return;
    (backend as unknown as { resetAll(): void }).resetAll();
    location.reload();
  });
}

void start();
