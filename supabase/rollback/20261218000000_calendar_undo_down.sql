-- 20261218000000_calendar_undo.sql を取り消す（関数を2つ消すだけ。予定と記録はそのまま）
begin;
drop function if exists public.calendar_restore_series(jsonb, uuid);
drop function if exists public.calendar_series_snapshot(uuid);
commit;
