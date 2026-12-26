-- =====================================================================
-- フェーズ3 手順3-4-②の追加：登録したメニューを、あとから直せるようにする（2026-12-26 本人承認）
--
-- * 表 proposals に revision（何回目の内容か）を足す。直すたびに、DB が1つ増やす
--     2つの画面で同時に直したとき、古い画面からの上書きを止めるために使う
-- * 自分のメニューの中身（menu の列）だけ直せる。どの予定のものか・持ち主は変えられない
--
-- 今ある予定・記録・登録したメニューは変えない（revision は 1 から始まる）。
-- 2回実行しても壊れない。全体を1つのまとまりで実行する。
-- 元に戻すとき：supabase/rollback/20261226000000_proposals_edit_down.sql
-- =====================================================================
begin;

alter table public.proposals add column if not exists revision integer not null default 1;

create or replace function public.proposals_before_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  return new;
end;
$$;
revoke all on function public.proposals_before_update() from public, anon, authenticated;

create or replace trigger proposals_before_update
  before update on public.proposals
  for each row execute function public.proposals_before_update();

grant update (menu) on public.proposals to authenticated;

drop policy if exists "proposals: 自分を直す" on public.proposals;
create policy "proposals: 自分を直す" on public.proposals
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

commit;
