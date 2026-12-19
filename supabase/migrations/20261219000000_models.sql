-- 機種（model）の追加: v1=ASTRAL LINK 初代 / v2=ASTRAL LINK PARTY / gun=IRON SIGHT
alter table public.machines add column if not exists model text not null default 'v2';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'machines_model_check') then
    alter table public.machines add constraint machines_model_check check (model in ('v1', 'v2', 'gun'));
  end if;
end $$;

-- 初期20台の割り当て（101〜106 初代 / 107〜113 PARTY / 114〜120 IRON SIGHT）。機種が変わる台のみ状態を初期化
with target as (
  select id, case when number <= 106 then 'v1' when number <= 113 then 'v2' else 'gun' end as model
  from public.machines where number between 101 and 120
), changed as (
  update public.machines m
     set model = t.model,
         name = case t.model when 'v1' then 'ASTRAL LINK 初代' when 'v2' then 'ASTRAL LINK PARTY' else 'IRON SIGHT' end
    from target t
   where m.id = t.id and m.model is distinct from t.model and m.occupied_by is null
  returning m.id
)
update public.machine_states s
   set state = '{}'::jsonb, pending = null, stats = '{}'::jsonb, version = version + 1, updated_at = now()
 where s.machine_id in (select id from changed);
update public.machines set name = 'ASTRAL LINK PARTY' where model = 'v2' and name = 'ASTRAL LINK';

-- ホール一覧に機種と CZ 回数を追加（戻り値が変わるため作り直す）
drop function if exists public.get_hall();
create function public.get_hall()
returns table (
  id uuid, number int, name text, enabled boolean, occupied boolean, mine boolean,
  games int, since_hit int, big int, reg int, at int, uat int, mode text, history jsonb, model text, cz int
)
language sql stable security definer set search_path = public as $$
  select m.id, m.number, m.name, m.enabled,
    (m.occupied_by is not null and m.occupied_at > now() - interval '5 minutes') as occupied,
    coalesce(m.occupied_by = auth.uid() and m.occupied_at > now() - interval '5 minutes', false) as mine,
    coalesce((s.stats ->> 'games')::int, 0), coalesce((s.state ->> 'sinceHit')::int, 0),
    coalesce((s.stats ->> 'big')::int, 0), coalesce((s.stats ->> 'reg')::int, 0),
    coalesce((s.stats ->> 'at')::int, 0), coalesce((s.stats ->> 'uat')::int, 0),
    coalesce(s.state ->> 'mode', 'NORMAL'), coalesce(s.stats -> 'history', '[]'::jsonb),
    m.model, coalesce((s.stats ->> 'cz')::int, 0)
  from public.machines m left join public.machine_states s on s.machine_id = m.id
  order by m.number;
$$;

create or replace function public.admin_add_machines_m(p_count int, p_setting int, p_name text, p_model text) returns int
language plpgsql security definer set search_path = public as $$
declare v_start int; i int;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_count < 1 or p_count > 100 then raise exception 'BAD_COUNT'; end if;
  if p_model not in ('v1', 'v2', 'gun') then raise exception 'BAD_MODEL'; end if;
  select coalesce(max(number), 0) + 1 into v_start from public.machines;
  for i in 0 .. p_count - 1 loop
    insert into public.machines (number, name, setting, model) values (v_start + i, p_name, p_setting, p_model);
  end loop;
  return p_count;
end $$;

-- 機種変更（状態の形式が異なるため台の状態・統計を初期化する）
create or replace function public.admin_set_model(p_machine uuid, p_model text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_model not in ('v1', 'v2', 'gun') then raise exception 'BAD_MODEL'; end if;
  update public.machines set model = p_model, occupied_by = null, occupied_at = null
   where id = p_machine and model is distinct from p_model;
  if found then
    update public.machine_states
       set state = '{}'::jsonb, pending = null, stats = '{}'::jsonb, version = version + 1, updated_at = now()
     where machine_id = p_machine;
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.get_hall()', 'public.admin_add_machines_m(int, int, text, text)', 'public.admin_set_model(uuid, text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
