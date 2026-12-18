-- =====================================================================
-- フェーズ2 手順2-3：繰り返しの予定を動かした（変えた）あとの「元に戻す」
--
-- 繰り返しの予定を「以降すべて」「すべて」で動かすと、決まりが2つに分かれたり、
-- 「この回だけ」の例外が引き継がれたり消えたりする。画面から逆の操作を何回も送ると、
-- 途中で失敗したときに中途半端になるので、DB の中で1回でまとめて戻す。
--
-- 1. calendar_series_snapshot(繰り返しの番号)
--      変える直前の「写し」を返す：決まり・例外（この回だけ変更／削除）・つながっている記録の番号と回の日付
-- 2. calendar_restore_series(写し, 分かれてできた決まりの番号)
--      写しのとおりに戻す。分かれてできた決まりは消す。
--      記録そのもの（日時・種目・セット）は読むだけで、変えるのは「どの予定とつながっているか」だけ。
--      戻したあとは、ふだんの自動のつなぎで判定し直す（正しくないつながりはここで外れる）。
--
-- どちらも呼んだ人の権限で動く（RLS）。他人の予定・記録は見えないので、写しも戻しもできない。
-- 表は変えない。関数を2つ足すだけ。2回実行しても壊れない。
-- 元に戻すとき：supabase/rollback/20261218000000_calendar_undo_down.sql
-- =====================================================================
begin;

-- ---- 1. 写し --------------------------------------------------------------
create or replace function public.calendar_series_snapshot(p_series_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_s   public.calendar_series;
  v_out jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  select * into v_s from public.calendar_series where id = p_series_id;
  if not found then
    raise exception 'calendar_series_not_found' using errcode = 'P0001';
  end if;

  select jsonb_build_object(
    'series', to_jsonb(v_s),
    'exceptions', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.occurrence_date)
      from public.calendar_events x where x.series_id = v_s.id), '[]'::jsonb),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', w.id, 'occurrence_date', w.calendar_occurrence_date, 'mode', w.calendar_link_mode)
             order by w.started_at)
      from public.workout_sessions w where w.calendar_series_id = v_s.id), '[]'::jsonb))
  into v_out;
  return v_out;
end;
$$;


-- ---- 2. 戻す --------------------------------------------------------------
create or replace function public.calendar_restore_series(p_snapshot jsonb, p_remove_series_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_id    uuid;
  v_snap  public.calendar_series;
  v_s     public.calendar_series;
  v_tz    text;
  v_prev  text;
  v_dates date[];
begin
  if v_uid is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot -> 'series') <> 'object' then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  v_snap := jsonb_populate_record(null::public.calendar_series, p_snapshot -> 'series');
  v_id := v_snap.id;
  if v_id is null or (p_remove_series_id is not null and p_remove_series_id = v_id) then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('gymcal.calendar:' || v_uid::text, 0));

  -- 自分の繰り返しだけ（他人のものは RLS で見えない＝ここで止まる）
  select * into v_s from public.calendar_series where id = v_id for update;
  if not found then
    raise exception 'calendar_series_not_found' using errcode = 'P0001';
  end if;
  if v_snap.kind is distinct from v_s.kind then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  if p_remove_series_id is not null
     and not exists (select 1 from public.calendar_series
                     where id = p_remove_series_id and kind = v_s.kind) then
    p_remove_series_id := null;   -- もうない（送り直し）
  end if;
  v_tz := public.calendar_user_tz(v_uid);

  -- 判定し直す日付：いまつながっている記録＋写しの記録
  select coalesce(array_agg((w.started_at at time zone v_tz)::date), '{}') into v_dates
  from public.workout_sessions w
  where w.calendar_series_id = v_id
     or (p_remove_series_id is not null and w.calendar_series_id = p_remove_series_id)
     or w.id in (select (e ->> 'id')::uuid from jsonb_array_elements(coalesce(p_snapshot -> 'sessions', '[]')) e);

  v_prev := coalesce(current_setting('gymcal.calendar_refreshing', true), '');
  perform set_config('gymcal.calendar_refreshing', 'on', true);

  -- いまのつながりをいったん外す（自分でつないだものは「外した」に）
  update public.workout_sessions
     set calendar_event_id = null, calendar_series_id = null, calendar_occurrence_date = null,
         calendar_link_mode = case when calendar_link_mode = 'manual' then 'off' else calendar_link_mode end
   where calendar_series_id = v_id
      or (p_remove_series_id is not null and calendar_series_id = p_remove_series_id);

  -- 分かれてできた決まりを消す（その例外もいっしょに消える。記録は消えない）
  if p_remove_series_id is not null then
    delete from public.calendar_series where id = p_remove_series_id;
  end if;

  -- 決まりを写しのとおりに
  update public.calendar_series
     set title = v_snap.title, memo = v_snap.memo, all_day = v_snap.all_day,
         weekdays = v_snap.weekdays, start_local_time = v_snap.start_local_time,
         duration_min = v_snap.duration_min, starts_on = v_snap.starts_on,
         until_on = v_snap.until_on, timezone = v_snap.timezone
   where id = v_id;

  -- 例外を写しのとおりに（番号も同じ）
  delete from public.calendar_events where series_id = v_id;
  insert into public.calendar_events
    (id, series_id, occurrence_date, cancelled, kind, title, memo, all_day,
     starts_at, ends_at, start_date, end_date, created_at)
  select x.id, v_id, x.occurrence_date, coalesce(x.cancelled, false), x.kind, x.title, x.memo, x.all_day,
         x.starts_at, x.ends_at, x.start_date, x.end_date, coalesce(x.created_at, now())
  from jsonb_populate_recordset(null::public.calendar_events, coalesce(p_snapshot -> 'exceptions', '[]')) x
  where x.id is not null and x.occurrence_date is not null;

  -- 記録とのつながりを写しのとおりに（つながっていたものだけ。記録の中身は変えない）
  update public.workout_sessions w
     set calendar_event_id = null,
         calendar_series_id = v_id,
         calendar_occurrence_date = (e ->> 'occurrence_date')::date,
         calendar_link_mode = e ->> 'mode'
    from jsonb_array_elements(coalesce(p_snapshot -> 'sessions', '[]')) e
   where w.id = (e ->> 'id')::uuid
     and w.user_id = v_uid
     and e ->> 'mode' in ('auto', 'manual')
     and e ->> 'occurrence_date' is not null;

  perform set_config('gymcal.calendar_refreshing', v_prev, true);

  -- ふだんの判定で確かめ直す（正しくないつながりはここで外れる）
  perform public.calendar_refresh(v_uid, v_dates);
  perform public.calendar_refresh_range(v_uid, v_snap.starts_on, v_snap.until_on, v_id);
end;
$$;


-- ---- 使える人 ---------------------------------------------------------------
revoke all on function public.calendar_series_snapshot(uuid)       from public, anon;
revoke all on function public.calendar_restore_series(jsonb, uuid) from public, anon;
grant execute on function public.calendar_series_snapshot(uuid)       to authenticated;
grant execute on function public.calendar_restore_series(jsonb, uuid) to authenticated;

commit;
