\set ON_ERROR_STOP 1
insert into auth.users(id) values ('11111111-1111-1111-1111-111111111111'),('22222222-2222-2222-2222-222222222222');
update profiles set is_admin=true where id='22222222-2222-2222-2222-222222222222';
select count(*) machines, (select count(*) from machine_states) states, (select coins from profiles limit 1) coins from machines;
-- player context
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select count(*) as visible_machines from machines; -- expect 0 (RLS)
select number, occupied, mine, games from get_hall() limit 2;
select sit_machine((select id from get_hall() where number=101));
select number, occupied, mine from get_hall() where number=101;
do $$ begin perform admin_grant_coins('11111111-1111-1111-1111-111111111111', 100); raise exception 'should fail'; exception when others then if sqlerrm <> 'FORBIDDEN' then raise; end if; end $$;
do $$ begin perform commit_game(null,null,0,null,null,null,0,null,false); raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
reset role;
-- service commit
set role service_role;
select commit_game((select id from machines where number=101),'11111111-1111-1111-1111-111111111111',(select version from machine_states where machine_id=(select id from machines where number=101)),'{"mode":"NORMAL"}','{"x":1}','{"games":1}',-3,null,true) as coins_after_bet;
select commit_game((select id from machines where number=101),'11111111-1111-1111-1111-111111111111',(select version from machine_states where machine_id=(select id from machines where number=101)),'{"mode":"NORMAL","games":1}',null,'{"games":1}',9,'{"game_no":1,"mode":"NORMAL","role":"BELL_1","flag":null,"bet":3,"pay":9,"stops":[1,2,3],"events":[]}',true) as coins_after_pay;
do $$ begin perform commit_game((select id from machines where number=101),'11111111-1111-1111-1111-111111111111',(select version from machine_states where machine_id=(select id from machines where number=101))-1,'{}',null,'{}',0,null,true); raise exception 'should fail'; exception when others then if sqlerrm <> 'CONFLICT' then raise; end if; end $$;
do $$ begin perform commit_game((select id from machines where number=101),'11111111-1111-1111-1111-111111111111',(select version from machine_states where machine_id=(select id from machines where number=101)),'{}',null,'{}',-99999,null,true); raise exception 'should fail'; exception when others then if sqlerrm <> 'COINS' then raise; end if; end $$;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select admin_grant_coins('11111111-1111-1111-1111-111111111111', 500) as granted;
select admin_add_machines(2, 3);
select admin_add_machines_m(1, 2, 'TEST GUN', 'gun');
select admin_set_model((select id from machines where number=102), 'gun');
select number, model, name, cz from get_hall() where number in (101,102,114) order by number;
do $$ begin perform admin_set_model((select id from machines where number=103), 'bad'); raise exception 'should fail'; exception when others then if sqlerrm = 'should fail' then raise; end if; end $$;
update machines set setting=6 where number=101;
select count(*) admin_visible, max(number) from machines;
select stops, pay from spins;
-- 管理者招待: 登録済みは即時付与、未登録は登録時に付与
reset role;
insert into auth.users(id, email) values ('33333333-3333-3333-3333-333333333333', 'later@example.com');
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select admin_invite_admin('Later@Example.com') as r_existing, admin_invite_admin('new@example.com') as r_new;
-- 演出差し替え: 管理者は書ける
insert into effect_overrides (model, slot, media_url, media_type, settings) values ('gun', 'SC_START', 'https://x/y.mp4', 'video', '{"mode":"replace"}');
reset role;
insert into auth.users(id, email) values ('44444444-4444-4444-4444-444444444444', 'NEW@example.com');
select id, is_admin from profiles where id in ('33333333-3333-3333-3333-333333333333','44444444-4444-4444-4444-444444444444') order by id;
do $$ begin if (select count(*) from profiles where is_admin and id in ('33333333-3333-3333-3333-333333333333','44444444-4444-4444-4444-444444444444')) <> 2 then raise exception 'invite failed'; end if; end $$;
-- プレイヤーは演出を読めるが書けない
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select count(*) as player_effects from effect_overrides;
do $$ begin insert into effect_overrides (model, slot, media_url, media_type) values ('gun', 'X', 'u', 'video'); raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
do $$ begin perform admin_invite_admin('x@example.com'); raise exception 'should fail'; exception when others then if sqlerrm <> 'FORBIDDEN' then raise; end if; end $$;
-- 台レイアウト: 管理者だけ書ける・プレイヤーは読める
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
insert into cabinet_layouts (model, layout) values ('gun', '{"wide":{"reels":{"x":10,"y":0,"s":1.1}}}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select count(*) as player_layouts from cabinet_layouts;
do $$ begin update cabinet_layouts set layout = '{}'; if found then raise exception 'player wrote layout'; end if; end $$;
do $$ begin insert into cabinet_layouts (model) values ('v1'); raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
reset role;
select 'ALL_OK';

