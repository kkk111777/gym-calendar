-- 20261226000000_proposals_edit.sql を元に戻す（登録したメニューは残る。直せなくなるだけ）
-- これを流す前に、アプリを「登録したあとに直す」より前の版に戻すこと
begin;
drop policy if exists "proposals: 自分を直す" on public.proposals;
revoke update (menu) on public.proposals from authenticated;
drop trigger if exists proposals_before_update on public.proposals;
drop function if exists public.proposals_before_update();
alter table public.proposals drop column if exists revision;
commit;
