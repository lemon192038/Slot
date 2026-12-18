-- 関数の実行権限を最小化（PUBLIC 既定付与により anon が呼べていた問題の修正）
-- トリガー関数: 誰も直接呼べない
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_new_machine() from public, anon, authenticated;
-- ログイン済みユーザー向け（関数内で auth.uid() / is_admin() を検査）
do $$
declare f text;
begin
  foreach f in array array[
    'public.is_admin()', 'public.get_hall()', 'public.sit_machine(uuid)', 'public.heartbeat(uuid)',
    'public.admin_grant_coins(uuid, int, text)', 'public.admin_add_machines(int, int, text)',
    'public.admin_reset_machine(uuid, boolean)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
