-- =====================================================================
-- フェーズ2 手順2-4：前倒し・延期を「全部できるか、何も変わらないか」にする（2026-12-21）
--
-- これまで：予定を動かす → 記録とつなぐ を、別々に2回送っていた
--           （途中で通信が切れると、予定だけ動いてつながっていない、が残ることがあった）
-- これから：1回の関数呼び出しで両方を行う。途中で失敗したら、両方とも取り消される
--
-- * calendar_postpone_link：別の日のジム予定を記録の日に動かし（時刻・長さは画面側で計算済み）、
--     記録と「自分でつないだ」状態でつなぐ
--     - 記録がもう予定とつながっていたら already_linked
--     - 予定がほかの記録とつながっている・ジム予定でない・休みの回・見つからない なら postpone_unavailable
--     - 繰り返しの予定は「この回だけ」の例外を作る（すでに例外があれば、その時刻だけ直す）。ほかの回は変わらない
--     - つなぐ決まり（記録と同じ日・自分の予定だけ）は、これまでの link_workout_session がそのまま確かめる
-- * calendar_undo_postpone：つなぎ方を前（自動／外した）に戻し、予定を元の日時に戻す
--     - 記録のつなぎ方が、延期した直後と違っていたら changed_elsewhere（何も変えない）
--     - 1回だけの予定は元の日時に、繰り返しの回は前の写し（calendar_restore_series）に戻す
--
-- 表は変えない。今あるデータにも触らない。どちらも security invoker（RLS がそのまま効く＝自分のものだけ）
-- 元に戻すとき：supabase/rollback/20261221000000_calendar_postpone_down.sql
-- =====================================================================

create or replace function public.calendar_postpone_link(
  p_session_id      uuid,
  p_event_id        uuid,         -- 1回だけの予定のとき
  p_series_id       uuid,         -- 繰り返しの回のとき
  p_occurrence_date date,         --   その回の元の日付
  p_new_id          uuid,         -- 繰り返しの回に例外を作るときの id
  p_starts_at       timestamptz,  -- 動かした先の開始
  p_ends_at         timestamptz)  -- 動かした先の終わり
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_w   public.workout_sessions;
  v_s   public.calendar_series;
  v_n   int;
begin
  if v_uid is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  if (p_event_id is null) = (p_series_id is null)
     or (p_series_id is not null and (p_occurrence_date is null or p_new_id is null))
     or p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'bad_input' using errcode = 'P0001';
  end if;
  -- 同じ人のカレンダー操作は1つずつ（link_workout_session と同じ鍵）
  perform pg_advisory_xact_lock(hashtextextended('gymcal.calendar:' || v_uid::text, 0));

  select * into v_w from public.workout_sessions where id = p_session_id for update;
  if not found then
    raise exception 'session_not_found' using errcode = 'P0001';
  end if;
  if v_w.calendar_event_id is not null or v_w.calendar_series_id is not null then
    raise exception 'already_linked' using errcode = 'P0001';
  end if;
  -- 予定が、ほかの記録とつながっていないこと
  if exists (
    select 1 from public.workout_sessions h
    where h.user_id = v_w.user_id and h.id <> v_w.id
      and ((p_event_id is not null and h.calendar_event_id = p_event_id)
        or (p_series_id is not null and h.calendar_series_id = p_series_id
            and h.calendar_occurrence_date = p_occurrence_date))
  ) then
    raise exception 'postpone_unavailable' using errcode = 'P0001';
  end if;

  -- 予定を動かす
  if p_event_id is not null then
    update public.calendar_events
       set starts_at = p_starts_at, ends_at = p_ends_at
     where id = p_event_id and series_id is null and not cancelled
       and kind = 'gym' and not all_day;
    get diagnostics v_n = row_count;
    if v_n = 0 then
      raise exception 'postpone_unavailable' using errcode = 'P0001';
    end if;
  else
    select * into v_s from public.calendar_series where id = p_series_id and kind = 'gym' and not all_day;
    if not found then
      raise exception 'postpone_unavailable' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.calendar_events
               where series_id = p_series_id and occurrence_date = p_occurrence_date and cancelled) then
      raise exception 'postpone_unavailable' using errcode = 'P0001';   -- 休みにした回
    end if;
    insert into public.calendar_events
      (id, series_id, occurrence_date, cancelled, title, memo, all_day, starts_at, ends_at)
    values
      (p_new_id, p_series_id, p_occurrence_date, false, v_s.title, v_s.memo, false, p_starts_at, p_ends_at)
    on conflict (series_id, occurrence_date) where series_id is not null
    do update set starts_at = excluded.starts_at, ends_at = excluded.ends_at;   -- 名前・メモは例外のまま
  end if;

  -- つなぐ（記録と同じ日か、自分の予定かは、ここで確かめられる。だめなら上の移動も取り消される）
  perform public.link_workout_session(p_session_id, p_event_id, p_series_id,
                                      case when p_series_id is null then null else p_occurrence_date end);
end;
$$;


create or replace function public.calendar_undo_postpone(
  p_session_id      uuid,
  p_before_mode     text,         -- 延期の前のつなぎ方：auto（自動）／off（外した）
  p_event_id        uuid,         -- 1回だけの予定のとき：その予定
  p_series_id       uuid,         -- 繰り返しの回のとき
  p_occurrence_date date,
  p_prev            jsonb,        -- 1回だけの予定の、動かす前の日時
  p_snapshot        jsonb)        -- 繰り返しの、動かす前の写し
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_w   public.workout_sessions;
  v_n   int;
begin
  if v_uid is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  if p_before_mode not in ('auto', 'off')
     or (p_event_id is null) = (p_series_id is null)
     or (p_event_id is not null and p_prev is null)
     or (p_series_id is not null and (p_occurrence_date is null or p_snapshot is null)) then
    raise exception 'bad_input' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('gymcal.calendar:' || v_uid::text, 0));

  select * into v_w from public.workout_sessions where id = p_session_id for update;
  if not found then
    raise exception 'session_not_found' using errcode = 'P0001';
  end if;
  -- 延期した直後のままか（ほかの画面で変えていたら、何もしない）
  if v_w.calendar_link_mode <> 'manual'
     or v_w.calendar_event_id is distinct from p_event_id
     or v_w.calendar_series_id is distinct from p_series_id
     or v_w.calendar_occurrence_date is distinct from (case when p_series_id is null then null else p_occurrence_date end) then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;

  -- つなぎ方を前に戻す
  if p_before_mode = 'off' then
    perform public.unlink_workout_session(p_session_id);
  else
    perform public.reset_workout_session_link(p_session_id);
  end if;

  -- 予定を元の日時に戻す
  if p_event_id is not null then
    update public.calendar_events
       set all_day    = (p_prev->>'all_day')::boolean,
           starts_at  = (p_prev->>'starts_at')::timestamptz,
           ends_at    = (p_prev->>'ends_at')::timestamptz,
           start_date = (p_prev->>'start_date')::date,
           end_date   = (p_prev->>'end_date')::date
     where id = p_event_id and series_id is null;
    get diagnostics v_n = row_count;
    if v_n = 0 then
      raise exception 'not_found' using errcode = 'P0001';
    end if;
  else
    perform public.calendar_restore_series(p_snapshot, null);
  end if;
end;
$$;

revoke all on function public.calendar_postpone_link(uuid, uuid, uuid, date, uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.calendar_undo_postpone(uuid, text, uuid, uuid, date, jsonb, jsonb)             from public, anon;
grant execute on function public.calendar_postpone_link(uuid, uuid, uuid, date, uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.calendar_undo_postpone(uuid, text, uuid, uuid, date, jsonb, jsonb)             to authenticated;
