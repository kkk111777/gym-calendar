-- =====================================================================
-- 元に戻す：フェーズ2 手順2-1（20261216000000_calendar.sql）
--
-- 問題が起きたときだけ、Supabase の SQL Editor で実行する。
-- 消えるもの：カレンダーの予定（calendar_series・calendar_events の全行）と、
--             筋トレ記録と予定のつながり（どの予定につないだか・つなぎ方）
-- 残るもの　：筋トレの記録（回・セット）、体組成、体調、運動記録、種目、設定はそのまま
-- 全体を1つのまとまりで実行する（途中で失敗したら何も変わらない）。
-- =====================================================================
begin;

-- 1. workout_sessions のしかけを外す
drop trigger if exists workout_sessions_calendar_after on public.workout_sessions;
drop trigger if exists workout_sessions_calendar_check on public.workout_sessions;

-- 2. 画面から呼ぶ関数
drop function if exists public.calendar_items(date, date);
drop function if exists public.link_workout_session(uuid, uuid, uuid, date);
drop function if exists public.unlink_workout_session(uuid);
drop function if exists public.reset_workout_session_link(uuid);
drop function if exists public.calendar_split_series(uuid, date, uuid, text, text, boolean, smallint[], time, integer, date);
drop function if exists public.calendar_end_series(uuid, date);

-- 3. workout_sessions に足した決まり・列（calendar_event_id は前からある列なので残し、空にする）
drop index if exists public.workout_sessions_calendar_event_key;
drop index if exists public.workout_sessions_calendar_occurrence_key;
alter table public.workout_sessions drop constraint if exists workout_sessions_calendar_link_check;
alter table public.workout_sessions drop constraint if exists workout_sessions_calendar_event_fk;
alter table public.workout_sessions drop constraint if exists workout_sessions_calendar_series_fk;
update public.workout_sessions set calendar_event_id = null where calendar_event_id is not null;
alter table public.workout_sessions drop column if exists calendar_series_id;
alter table public.workout_sessions drop column if exists calendar_occurrence_date;
alter table public.workout_sessions drop column if exists calendar_link_mode;

-- 4. 予定の表（しかけ・RLSの決まりも一緒に消える）
--    予定の行の形を使う関数を先に消す
drop function if exists public.calendar_event_dates(public.calendar_events);
drop table if exists public.calendar_events;
drop table if exists public.calendar_series;

-- 5. 残りの関数
drop function if exists public.workout_sessions_calendar_after();
drop function if exists public.workout_sessions_calendar_check();
drop function if exists public.calendar_series_before_write();
drop function if exists public.calendar_series_after_write();
drop function if exists public.calendar_events_before_write();
drop function if exists public.calendar_events_after_write();
drop function if exists public.calendar_refresh_range(uuid, date, date, uuid);
drop function if exists public.calendar_refresh(uuid, date[]);
drop function if exists public.calendar_link_target_valid(uuid, uuid, uuid, date, date);
drop function if exists public.calendar_occurrences_for(uuid, date, date);
drop function if exists public.calendar_series_matches(date, date, smallint[], date);
drop function if exists public.calendar_local_date(uuid, timestamptz);
drop function if exists public.calendar_user_tz(uuid);

-- 6. 確かめ
do $$
begin
  if exists (select 1 from information_schema.tables
             where table_schema = 'public' and table_name in ('calendar_series', 'calendar_events')) then
    raise exception 'rollback check failed: tables remain';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public'
               and (p.proname like 'calendar\_%' or p.proname in
                    ('link_workout_session', 'unlink_workout_session', 'reset_workout_session_link',
                     'workout_sessions_calendar_check', 'workout_sessions_calendar_after'))) then
    raise exception 'rollback check failed: functions remain';
  end if;
end;
$$;

commit;
