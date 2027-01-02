-- =====================================================================
-- フェーズ3 手順3-5-②：優先して鍛えたい部位（2027-01-02 本人承認）
--
-- profiles（本人の設定）に列を1つ足す。空＝「とくになし」。
--   push＝押す（胸・肩・二の腕）／pull＝引く（背中・力こぶ）／quad＝脚の前／post＝体の背面（お尻・もも裏）
-- 時間が足りない日に、この部位の種目を先に残すために使う。
--
-- 見る・直すは自分だけ（profiles の今の RLS がそのまま効く）。今ある記録・予定・設定は変えない。
-- 2回実行しても壊れない。全体を1つのまとまりで実行する。
-- 元に戻すとき：supabase/rollback/20270102000000_gym_priority_down.sql
-- =====================================================================
begin;

alter table public.profiles add column if not exists gym_priority text;

alter table public.profiles drop constraint if exists profiles_gym_priority_check;
alter table public.profiles add constraint profiles_gym_priority_check
  check (gym_priority in ('push', 'pull', 'quad', 'post'));

commit;

-- 確かめ：「gym_priority」が1行出れば成功
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'profiles' and column_name = 'gym_priority';
