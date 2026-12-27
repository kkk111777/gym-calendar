-- 20261227000000_gym_schedule.sql を元に戻す（行ける日の設定だけが消える。記録・予定は消えない）
begin;
alter table public.profiles
  drop column if exists gym_days,
  drop column if exists gym_weekday_from,
  drop column if exists gym_weekday_to,
  drop column if exists gym_weekend_from,
  drop column if exists gym_weekend_to,
  drop column if exists gym_split;
commit;
