-- =====================================================================
-- 種目の追加（A-③）：セットを4つの記録方法で保存できるようにする
--
--   record_type（そのセットをどの方法で記録したか）
--     weight_reps   重量＋回数        weight_kg＝重さ、reps＝回数
--     reps_only     回数のみ          reps＝回数（重さは空）
--     time_only     時間のみ          duration_sec＝秒（重さ・回数・あと何回は空）
--     assisted_reps 補助重量＋回数    weight_kg＝補助の重さ、reps＝回数
--
--   * 今までのセットは全部「重量＋回数」のまま残る（値は変えない）
--   * セットが自分の記録方法を持つので、あとで種目の記録方法を変えても、
--     過去のセットの意味は変わらない
--   * 保存する関数（save_workout_set / save_past_workout_set）に、記録方法と秒を
--     渡せる新しい形を足す。前の形も残す（公開中の画面が新しくなるまで動くように）
--   * recent_workout_sets は、記録方法と秒も返すように作り直す
--
-- このファイルは 20261214000100_more_exercises.sql の後に実行する。
-- このファイルは2回実行しても壊れない。全体を1つのまとまりで実行する。
-- =====================================================================

begin;

-- =====================================================================
-- 1. workout_sets：記録方法と時間（秒）
-- =====================================================================
alter table public.workout_sets
  add column if not exists record_type text not null default 'weight_reps';
alter table public.workout_sets
  add column if not exists duration_sec integer;

alter table public.workout_sets drop constraint if exists workout_sets_record_type_check;
alter table public.workout_sets add constraint workout_sets_record_type_check
  check (record_type in ('weight_reps', 'reps_only', 'time_only', 'assisted_reps'));

-- 時間は1秒〜2時間
alter table public.workout_sets drop constraint if exists workout_sets_duration_sec_check;
alter table public.workout_sets add constraint workout_sets_duration_sec_check
  check (duration_sec is null or duration_sec between 1 and 7200);

-- 重さ・回数は、記録方法によっては空でよい
alter table public.workout_sets alter column weight_kg drop not null;
alter table public.workout_sets alter column reps drop not null;

-- 記録方法ごとに、入れる値と空の値を決める
alter table public.workout_sets drop constraint if exists workout_sets_values_by_type_check;
alter table public.workout_sets add constraint workout_sets_values_by_type_check
  check (
    case record_type
      when 'weight_reps'   then weight_kg is not null and reps is not null and duration_sec is null
      when 'assisted_reps' then weight_kg is not null and reps is not null and duration_sec is null
      when 'reps_only'     then weight_kg is null     and reps is not null and duration_sec is null
      when 'time_only'     then weight_kg is null     and reps is null     and duration_sec is not null and rir is null
      else false
    end
  );


-- =====================================================================
-- 2. 今日の記録：セットを保存する（記録方法と秒を渡せる形）
--    中身は前の save_workout_set と同じ。保存する値が増えただけ
-- =====================================================================
create or replace function public.save_workout_set(
  p_set_id       uuid,
  p_session_id   uuid,
  p_location     text,
  p_exercise_id  uuid,
  p_record_type  text,
  p_weight_kg    numeric,
  p_reps         smallint,
  p_duration_sec integer,
  p_rir          smallint,
  p_is_unusual   boolean
)
returns public.workout_sets
language plpgsql
security invoker          -- 呼んだ人の権限で動く（RLS がそのまま効く）
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_set     public.workout_sets;
  v_session public.workout_sessions;
  v_no      smallint;
begin
  if v_uid is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;

  -- (1) 同じ番号のセットがもうあれば、それを返す（送り直し）
  select * into v_set from public.workout_sets where id = p_set_id;
  if found then
    return v_set;
  end if;

  -- (2) トレーニングがなければ作る（同じ番号で送り直しても1つ）
  begin
    insert into public.workout_sessions (id, user_id, location)
    values (p_session_id, v_uid, p_location)
    on conflict (id) do nothing;
  exception when unique_violation then
    raise exception 'another_session_open' using errcode = 'P0001';
  end;

  -- (3) トレーニングを押さえる（同じ回の保存・削除を1つずつ順番に行う）
  select * into v_session from public.workout_sessions where id = p_session_id for update;
  if not found then
    raise exception 'session_not_found' using errcode = 'P0001';
  end if;
  if v_session.ended_at is not null then
    raise exception 'session_ended' using errcode = 'P0001';
  end if;

  -- (4) 押さえている間に、もう一度だけ送り直しを確かめる
  select * into v_set from public.workout_sets where id = p_set_id;
  if found then
    return v_set;
  end if;

  -- (5) セット番号＝その回・その種目の最大＋1
  select coalesce(max(set_number), 0) + 1 into v_no
  from public.workout_sets
  where session_id = p_session_id and exercise_id = p_exercise_id;

  insert into public.workout_sets
    (id, user_id, session_id, exercise_id, set_number, record_type,
     weight_kg, reps, duration_sec, rir, is_unusual)
  values
    (p_set_id, v_uid, p_session_id, p_exercise_id, v_no, p_record_type,
     p_weight_kg, p_reps, p_duration_sec, p_rir, coalesce(p_is_unusual, false))
  returning * into v_set;

  return v_set;
end;
$$;

-- 前の形（重さ＋回数だけ）は、新しい形を「重量＋回数」で呼ぶ
create or replace function public.save_workout_set(
  p_set_id      uuid,
  p_session_id  uuid,
  p_location    text,
  p_exercise_id uuid,
  p_weight_kg   numeric,
  p_reps        smallint,
  p_rir         smallint,
  p_is_unusual  boolean
)
returns public.workout_sets
language sql
security invoker
set search_path = ''
as $$
  select public.save_workout_set(p_set_id, p_session_id, p_location, p_exercise_id,
                                 'weight_reps', p_weight_kg, p_reps, null::integer, p_rir, p_is_unusual);
$$;


-- =====================================================================
-- 3. 過去の記録：セットを足す（記録方法と秒を渡せる形）
-- =====================================================================
create or replace function public.save_past_workout_set(
  p_set_id       uuid,
  p_session_id   uuid,
  p_started_at   timestamptz,
  p_ended_at     timestamptz,
  p_location     text,
  p_exercise_id  uuid,
  p_record_type  text,
  p_weight_kg    numeric,
  p_reps         smallint,
  p_duration_sec integer,
  p_rir          smallint,
  p_is_unusual   boolean
)
returns public.workout_sets
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_set     public.workout_sets;
  v_session public.workout_sessions;
  v_no      smallint;
begin
  if v_uid is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;

  -- (1) 同じ番号のセットがもうあれば、それを返す（送り直し）
  select * into v_set from public.workout_sets where id = p_set_id;
  if found then
    return v_set;
  end if;

  -- (2) 回がまだなければ、指定の日時で作る（終えた回として作る）
  perform 1 from public.workout_sessions where id = p_session_id;
  if not found then
    perform public.check_workout_session_time(p_started_at, p_ended_at);
    insert into public.workout_sessions (id, user_id, started_at, ended_at, location)
    values (p_session_id, v_uid, p_started_at, p_ended_at, p_location)
    on conflict (id) do nothing;
  end if;

  -- (3) 回を押さえる
  select * into v_session from public.workout_sessions where id = p_session_id for update;
  if not found then
    raise exception 'session_not_found' using errcode = 'P0001';
  end if;
  if v_session.ended_at is null then
    raise exception 'session_open' using errcode = 'P0001';
  end if;

  -- (4) 押さえている間に、もう一度だけ送り直しを確かめる
  select * into v_set from public.workout_sets where id = p_set_id;
  if found then
    return v_set;
  end if;

  -- (5) セット番号＝その回・その種目の最大＋1
  select coalesce(max(set_number), 0) + 1 into v_no
  from public.workout_sets
  where session_id = p_session_id and exercise_id = p_exercise_id;

  insert into public.workout_sets
    (id, user_id, session_id, exercise_id, set_number, record_type,
     weight_kg, reps, duration_sec, rir, is_unusual)
  values
    (p_set_id, v_uid, p_session_id, p_exercise_id, v_no, p_record_type,
     p_weight_kg, p_reps, p_duration_sec, p_rir, coalesce(p_is_unusual, false))
  returning * into v_set;

  return v_set;
end;
$$;

-- 前の形は、新しい形を「重量＋回数」で呼ぶ
create or replace function public.save_past_workout_set(
  p_set_id      uuid,
  p_session_id  uuid,
  p_started_at  timestamptz,
  p_ended_at    timestamptz,
  p_location    text,
  p_exercise_id uuid,
  p_weight_kg   numeric,
  p_reps        smallint,
  p_rir         smallint,
  p_is_unusual  boolean
)
returns public.workout_sets
language sql
security invoker
set search_path = ''
as $$
  select public.save_past_workout_set(p_set_id, p_session_id, p_started_at, p_ended_at, p_location,
                                      p_exercise_id, 'weight_reps', p_weight_kg, p_reps, null::integer,
                                      p_rir, p_is_unusual);
$$;


-- =====================================================================
-- 4. 最近のセットを読む：記録方法と秒も返す（返す形が変わるので作り直す）
-- =====================================================================
drop function if exists public.recent_workout_sets(integer, uuid, timestamptz, uuid);
create function public.recent_workout_sets(
  p_limit           integer,
  p_exercise_id     uuid default null,
  p_before          timestamptz default null,
  p_exclude_session uuid default null
)
returns table (
  id           uuid,
  session_id   uuid,
  exercise_id  uuid,
  set_number   smallint,
  record_type  text,
  weight_kg    numeric,
  reps         smallint,
  duration_sec integer,
  rir          smallint,
  is_unusual   boolean,
  created_at   timestamptz,
  started_at   timestamptz
)
language sql
stable
security invoker          -- 呼んだ人の権限で動く（自分の記録しか見えない）
set search_path = ''
as $$
  select w.id, w.session_id, w.exercise_id, w.set_number, w.record_type, w.weight_kg, w.reps,
         w.duration_sec, w.rir, w.is_unusual, w.created_at, s.started_at
  from public.workout_sets w
  join public.workout_sessions s on s.id = w.session_id
  where (p_exercise_id is null or w.exercise_id = p_exercise_id)
    and (p_before is null or s.started_at < p_before)
    and (p_exclude_session is null or w.session_id <> p_exclude_session)
  order by s.started_at desc, s.id desc, w.created_at desc
  limit least(greatest(coalesce(p_limit, 300), 1), 1000);
$$;


-- =====================================================================
-- 呼べるのはログインした人だけ
-- =====================================================================
revoke all on function public.save_workout_set(uuid, uuid, text, uuid, text, numeric, smallint, integer, smallint, boolean) from public, anon;
revoke all on function public.save_workout_set(uuid, uuid, text, uuid, numeric, smallint, smallint, boolean) from public, anon;
revoke all on function public.save_past_workout_set(uuid, uuid, timestamptz, timestamptz, text, uuid, text, numeric, smallint, integer, smallint, boolean) from public, anon;
revoke all on function public.save_past_workout_set(uuid, uuid, timestamptz, timestamptz, text, uuid, numeric, smallint, smallint, boolean) from public, anon;
revoke all on function public.recent_workout_sets(integer, uuid, timestamptz, uuid) from public, anon;
grant execute on function public.save_workout_set(uuid, uuid, text, uuid, text, numeric, smallint, integer, smallint, boolean) to authenticated;
grant execute on function public.save_workout_set(uuid, uuid, text, uuid, numeric, smallint, smallint, boolean) to authenticated;
grant execute on function public.save_past_workout_set(uuid, uuid, timestamptz, timestamptz, text, uuid, text, numeric, smallint, integer, smallint, boolean) to authenticated;
grant execute on function public.save_past_workout_set(uuid, uuid, timestamptz, timestamptz, text, uuid, numeric, smallint, smallint, boolean) to authenticated;
grant execute on function public.recent_workout_sets(integer, uuid, timestamptz, uuid) to authenticated;

commit;
