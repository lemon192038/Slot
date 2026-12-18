-- ASTRAL LINK スロット: 初期スキーマ
-- コイン残高・台状態・抽選結果（保留中の成立役）・遊技ログはすべてサーバー側で管理する。

create extension if not exists pgcrypto;

-- ---------- テーブル ----------
create table if not exists public.app_config (
  id int primary key default 1 check (id = 1),
  initial_coins int not null default 1000 check (initial_coins >= 0),
  updated_at timestamptz not null default now()
);
insert into public.app_config (id) values (1) on conflict (id) do nothing;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'プレイヤー',
  coins int not null default 0 check (coins >= 0),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.machines (
  id uuid primary key default gen_random_uuid(),
  number int not null unique,
  name text not null default 'ASTRAL LINK',
  setting int not null default 1 check (setting between 1 and 6),
  enabled boolean not null default true,
  occupied_by uuid references public.profiles (id) on delete set null,
  occupied_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.machine_states (
  machine_id uuid primary key references public.machines (id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  pending jsonb,
  stats jsonb not null default '{}'::jsonb,
  version int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.spins (
  id bigint generated always as identity primary key,
  machine_id uuid not null references public.machines (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  game_no int not null,
  mode text not null,
  role text not null,
  flag text,
  bet int not null,
  pay int not null,
  stops int[] not null,
  events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists spins_machine_idx on public.spins (machine_id, id desc);
create index if not exists spins_user_idx on public.spins (user_id, id desc);

create table if not exists public.coin_grants (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  admin_id uuid references public.profiles (id) on delete set null,
  amount int not null,
  reason text,
  created_at timestamptz not null default now()
);

-- ---------- ヘルパー ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

-- 新規ユーザー → プロフィール作成（初期メダル付与）
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, coins)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), 'プレイヤー' || substr(new.id::text, 1, 4)),
    (select initial_coins from public.app_config where id = 1)
  )
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 台追加 → 台状態の行を作成
create or replace function public.handle_new_machine() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.machine_states (machine_id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_machine_created on public.machines;
create trigger on_machine_created after insert on public.machines
  for each row execute function public.handle_new_machine();

-- ---------- RLS ----------
alter table public.app_config enable row level security;
alter table public.profiles enable row level security;
alter table public.machines enable row level security;
alter table public.machine_states enable row level security;
alter table public.spins enable row level security;
alter table public.coin_grants enable row level security;

drop policy if exists "config admin" on public.app_config;
create policy "config admin" on public.app_config for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "profiles self read" on public.profiles;
create policy "profiles self read" on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles admin update" on public.profiles;
create policy "profiles admin update" on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- 台の設定値はプレイヤーに見せない（ホール一覧は get_hall() 経由）
drop policy if exists "machines admin" on public.machines;
create policy "machines admin" on public.machines for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "states admin read" on public.machine_states;
create policy "states admin read" on public.machine_states for select to authenticated using (public.is_admin());
drop policy if exists "spins read" on public.spins;
create policy "spins read" on public.spins for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists "grants admin" on public.coin_grants;
create policy "grants admin" on public.coin_grants for select to authenticated using (public.is_admin());

-- プレイヤーは表示名以外を変更できない
revoke update on public.profiles from authenticated;
grant update (display_name, coins, is_admin) on public.profiles to authenticated; -- RLS により管理者のみ

-- ---------- プレイヤー用 RPC ----------
create or replace function public.get_hall()
returns table (
  id uuid, number int, name text, enabled boolean, occupied boolean, mine boolean,
  games int, since_hit int, big int, reg int, at int, uat int, mode text, history jsonb
)
language sql stable security definer set search_path = public as $$
  select m.id, m.number, m.name, m.enabled,
    (m.occupied_by is not null and m.occupied_at > now() - interval '5 minutes') as occupied,
    coalesce(m.occupied_by = auth.uid() and m.occupied_at > now() - interval '5 minutes', false) as mine,
    coalesce((s.stats ->> 'games')::int, 0), coalesce((s.state ->> 'sinceHit')::int, 0),
    coalesce((s.stats ->> 'big')::int, 0), coalesce((s.stats ->> 'reg')::int, 0),
    coalesce((s.stats ->> 'at')::int, 0), coalesce((s.stats ->> 'uat')::int, 0),
    coalesce(s.state ->> 'mode', 'NORMAL'), coalesce(s.stats -> 'history', '[]'::jsonb)
  from public.machines m left join public.machine_states s on s.machine_id = m.id
  order by m.number;
$$;

create or replace function public.sit_machine(p_machine uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_m public.machines;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  select * into v_m from public.machines where id = p_machine for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not v_m.enabled then raise exception 'DISABLED'; end if;
  if v_m.occupied_by is not null and v_m.occupied_by <> auth.uid()
     and v_m.occupied_at > now() - interval '5 minutes' then
    return false;
  end if;
  -- 1人1台: 他の台の席を解放
  update public.machines set occupied_by = null, occupied_at = null
   where occupied_by = auth.uid() and id <> p_machine;
  update public.machines set occupied_by = auth.uid(), occupied_at = now() where id = p_machine;
  return true;
end $$;

create or replace function public.heartbeat(p_machine uuid) returns void
language sql security definer set search_path = public as $$
  update public.machines set occupied_at = now() where id = p_machine and occupied_by = auth.uid();
$$;

-- ---------- Edge Function（service_role）専用 ----------
create or replace function public.commit_game(
  p_machine uuid, p_user uuid, p_version int, p_state jsonb, p_pending jsonb, p_stats jsonb,
  p_coin_delta int, p_log jsonb, p_require_seat boolean
) returns int
language plpgsql security definer set search_path = public as $$
declare v_ver int; v_coins int; v_m public.machines;
begin
  select * into v_m from public.machines where id = p_machine for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p_require_seat and (v_m.occupied_by is distinct from p_user or v_m.occupied_at < now() - interval '5 minutes') then
    raise exception 'SEAT';
  end if;
  select version into v_ver from public.machine_states where machine_id = p_machine for update;
  if v_ver is distinct from p_version then raise exception 'CONFLICT'; end if;

  select coins into v_coins from public.profiles where id = p_user for update;
  if v_coins is null then raise exception 'NO_PROFILE'; end if;
  if v_coins + p_coin_delta < 0 then raise exception 'COINS'; end if;
  update public.profiles set coins = coins + p_coin_delta where id = p_user returning coins into v_coins;

  update public.machine_states
     set state = p_state, pending = p_pending, stats = p_stats, version = version + 1, updated_at = now()
   where machine_id = p_machine;
  if p_require_seat then update public.machines set occupied_at = now() where id = p_machine; end if;

  if p_log is not null then
    insert into public.spins (machine_id, user_id, game_no, mode, role, flag, bet, pay, stops, events)
    values (p_machine, p_user, (p_log ->> 'game_no')::int, p_log ->> 'mode', p_log ->> 'role', p_log ->> 'flag',
            (p_log ->> 'bet')::int, (p_log ->> 'pay')::int,
            array(select jsonb_array_elements_text(p_log -> 'stops')::int), coalesce(p_log -> 'events', '[]'::jsonb));
  end if;
  return v_coins;
end $$;

create or replace function public.release_seat(p_machine uuid, p_user uuid) returns void
language sql security definer set search_path = public as $$
  update public.machines set occupied_by = null, occupied_at = null where id = p_machine and occupied_by = p_user;
$$;

-- ---------- 管理者用 RPC ----------
create or replace function public.admin_grant_coins(p_user uuid, p_amount int, p_reason text default null) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  update public.profiles set coins = greatest(0, coins + p_amount) where id = p_user returning coins into v;
  if v is null then raise exception 'NOT_FOUND'; end if;
  insert into public.coin_grants (user_id, admin_id, amount, reason) values (p_user, auth.uid(), p_amount, p_reason);
  return v;
end $$;

create or replace function public.admin_add_machines(p_count int, p_setting int default 1, p_name text default 'ASTRAL LINK') returns int
language plpgsql security definer set search_path = public as $$
declare v_start int; i int;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_count < 1 or p_count > 100 then raise exception 'BAD_COUNT'; end if;
  select coalesce(max(number), 0) + 1 into v_start from public.machines;
  for i in 0 .. p_count - 1 loop
    insert into public.machines (number, name, setting) values (v_start + i, p_name, p_setting);
  end loop;
  return p_count;
end $$;

create or replace function public.admin_reset_machine(p_machine uuid, p_keep_state boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  update public.machine_states
     set stats = '{}'::jsonb,
         state = case when p_keep_state then state else '{}'::jsonb end,
         pending = case when p_keep_state then pending else null end,
         version = version + 1, updated_at = now()
   where machine_id = p_machine;
end $$;

-- 実行権限: commit_game / release_seat は service_role のみ
revoke execute on function public.commit_game(uuid, uuid, int, jsonb, jsonb, jsonb, int, jsonb, boolean) from public, anon, authenticated;
revoke execute on function public.release_seat(uuid, uuid) from public, anon, authenticated;
grant execute on function public.commit_game(uuid, uuid, int, jsonb, jsonb, jsonb, int, jsonb, boolean) to service_role;
grant execute on function public.release_seat(uuid, uuid) to service_role;
revoke execute on function public.get_hall() from anon;
revoke execute on function public.sit_machine(uuid) from anon;
revoke execute on function public.heartbeat(uuid) from anon;

-- 初期台（20台）
do $$ begin
  if not exists (select 1 from public.machines) then
    insert into public.machines (number, setting)
    select 100 + g, (array[1,1,2,1,3,1,2,4,1,1,5,2,1,3,1,6,1,2,1,4])[g] from generate_series(1, 20) g;
  end if;
end $$;
