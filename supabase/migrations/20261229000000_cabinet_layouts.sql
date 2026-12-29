-- 台レイアウト（管理画面でドラッグ調整した部品の位置・大きさ）。機種ごとに1行
create table if not exists public.cabinet_layouts (
  model text primary key,
  layout jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.cabinet_layouts enable row level security;
drop policy if exists "layouts read" on public.cabinet_layouts;
create policy "layouts read" on public.cabinet_layouts for select to anon, authenticated using (true);
drop policy if exists "layouts admin write" on public.cabinet_layouts;
create policy "layouts admin write" on public.cabinet_layouts for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.cabinet_layouts to anon, authenticated;
grant insert, update, delete on public.cabinet_layouts to authenticated;
