-- 20270102000000_gym_priority.sql を元に戻す（優先したい部位の設定だけが消える。記録・予定は消えない）
begin;
alter table public.profiles drop column if exists gym_priority;
commit;
