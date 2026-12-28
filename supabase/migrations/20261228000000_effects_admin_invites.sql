-- 管理者の事前招待（未登録のメールでも、登録した時点で管理者になる）と、台の演出差し替え（動画・画像）
-- 冪等に書く（何度流しても同じ結果）

-- ---------- 管理者の事前招待 ----------
create table if not exists public.admin_invites (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
alter table public.admin_invites enable row level security;
drop policy if exists "invites admin" on public.admin_invites;
create policy "invites admin" on public.admin_invites for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- 新規ユーザー → プロフィール作成（初期メダル付与）。招待済みメールなら管理者にする
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, coins, is_admin)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), 'プレイヤー' || substr(new.id::text, 1, 4)),
    (select initial_coins from public.app_config where id = 1),
    new.email is not null and exists (select 1 from public.admin_invites i where i.email = lower(new.email))
  )
  on conflict (id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 管理者がメールで管理者権限を付与（登録済みなら即時、未登録なら招待として保存）
create or replace function public.admin_invite_admin(p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  insert into public.admin_invites (email) values (lower(trim(p_email))) on conflict do nothing;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is not null then
    update public.profiles set is_admin = true where id = v_id;
    return 'granted';
  end if;
  return 'invited';
end $$;
revoke execute on function public.admin_invite_admin(text) from public, anon;
grant execute on function public.admin_invite_admin(text) to authenticated;

-- ---------- 演出差し替え ----------
create table if not exists public.effect_overrides (
  id uuid primary key default gen_random_uuid(),
  model text not null,
  machine_id uuid references public.machines (id) on delete cascade,   -- null なら機種の全台
  slot text not null,                                                  -- 例: SC_START, SC_END:WIN, JACKPOT
  media_url text not null,
  media_path text,                                                     -- ストレージ上のパス（削除用）
  media_type text not null check (media_type in ('video', 'image')),
  settings jsonb not null default '{}'::jsonb,                         -- トリミング・音量・表示範囲など
  enabled boolean not null default true,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create unique index if not exists effect_overrides_uniq
  on public.effect_overrides (model, coalesce(machine_id, '00000000-0000-0000-0000-000000000000'::uuid), slot);
alter table public.effect_overrides enable row level security;
drop policy if exists "effects read" on public.effect_overrides;
create policy "effects read" on public.effect_overrides for select to authenticated using (enabled or public.is_admin());
drop policy if exists "effects admin write" on public.effect_overrides;
create policy "effects admin write" on public.effect_overrides for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.effect_overrides to authenticated;

-- 演出の素材置き場（再生は誰でも、アップロード・削除は管理者のみ）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('effects', 'effects', true, 52428800, array['video/mp4', 'video/webm', 'video/quicktime', 'image/png', 'image/jpeg', 'image/gif', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "effects upload admin" on storage.objects;
create policy "effects upload admin" on storage.objects for insert to authenticated with check (bucket_id = 'effects' and public.is_admin());
drop policy if exists "effects update admin" on storage.objects;
create policy "effects update admin" on storage.objects for update to authenticated using (bucket_id = 'effects' and public.is_admin()) with check (bucket_id = 'effects' and public.is_admin());
drop policy if exists "effects select admin" on storage.objects;
create policy "effects select admin" on storage.objects for select to authenticated using (bucket_id = 'effects' and public.is_admin());
drop policy if exists "effects delete admin" on storage.objects;
create policy "effects delete admin" on storage.objects for delete to authenticated using (bucket_id = 'effects' and public.is_admin());

