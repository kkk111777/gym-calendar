-- 20261225000000_proposals.sql を元に戻す
-- 注意：登録したメニューは全部消える。カレンダーの予定そのものは残る
-- これを流す前に、アプリを 2026-12-25 の「登録」より前の版に戻すこと
begin;
drop function if exists public.register_proposal(uuid, text, timestamptz, timestamptz, jsonb, boolean);
drop table if exists public.proposals;
commit;
