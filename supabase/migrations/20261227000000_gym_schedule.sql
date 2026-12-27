-- =====================================================================
-- フェーズ3 手順3-5-①：行ける曜日・時間帯・分け方の設定（2026-12-27 本人承認）
--
-- profiles（本人の設定。登録した人は必ず1行ある）に列を足す。どれも空でよい。
--   空＝まだ設定していない → アプリの初期値を使う
--   （毎日、平日 18:00〜22:00、土日 9:00〜21:00、分け方は全身）
-- 時刻は、その日の0時からの分で持つ（18:00＝1080、24:00＝1440）。30分きざみ。
--
-- 見る・直すは自分だけ（profiles の今の RLS がそのまま効く）。今ある記録・予定は変えない。
-- 2回実行しても壊れない。全体を1つのまとまりで実行する。
-- 元に戻すとき：supabase/rollback/20261227000000_gym_schedule_down.sql
-- =====================================================================
begin;

alter table public.profiles add column if not exists gym_days         smallint[]; -- 行ける曜日（0＝日 〜 6＝土）
alter table public.profiles add column if not exists gym_weekday_from smallint;   -- 平日：何時から
alter table public.profiles add column if not exists gym_weekday_to   smallint;   -- 平日：何時まで
alter table public.profiles add column if not exists gym_weekend_from smallint;   -- 土日：何時から
alter table public.profiles add column if not exists gym_weekend_to   smallint;   -- 土日：何時まで
alter table public.profiles add column if not exists gym_split        text;       -- full＝全身／upper_lower＝上半身と下半身を交互

-- 全部そろっているか、全部空か（半分だけの設定を作らない）
alter table public.profiles drop constraint if exists profiles_gym_schedule_all_check;
alter table public.profiles add constraint profiles_gym_schedule_all_check
  check (num_nulls(gym_days, gym_weekday_from, gym_weekday_to, gym_weekend_from, gym_weekend_to, gym_split) in (0, 6));

alter table public.profiles drop constraint if exists profiles_gym_days_check;
alter table public.profiles add constraint profiles_gym_days_check
  check (
    gym_days is null or (
      cardinality(gym_days) between 1 and 7
      and array_position(gym_days, null) is null
      and gym_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
    )
  );

alter table public.profiles drop constraint if exists profiles_gym_weekday_check;
alter table public.profiles add constraint profiles_gym_weekday_check
  check (gym_weekday_from >= 0 and gym_weekday_to <= 1440 and gym_weekday_to - gym_weekday_from >= 60
         and gym_weekday_from % 30 = 0 and gym_weekday_to % 30 = 0);

alter table public.profiles drop constraint if exists profiles_gym_weekend_check;
alter table public.profiles add constraint profiles_gym_weekend_check
  check (gym_weekend_from >= 0 and gym_weekend_to <= 1440 and gym_weekend_to - gym_weekend_from >= 60
         and gym_weekend_from % 30 = 0 and gym_weekend_to % 30 = 0);

alter table public.profiles drop constraint if exists profiles_gym_split_check;
alter table public.profiles add constraint profiles_gym_split_check
  check (gym_split in ('full', 'upper_lower'));

commit;

-- 確かめ：足した列の名前が6行出れば成功
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'profiles' and column_name like 'gym\_%'
order by column_name;
