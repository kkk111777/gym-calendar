-- =====================================================================
-- フェーズ1 手順9-2：過去の記録を見る・直す・足す・消す
--
-- 表は変えない。DBの中で動く処理（関数）を4つ足す。どれも RLS が効いたまま動く。
--   * recent_workout_sets         最近のセットを「回の開始時刻」の新しい順に読む
--                                  （過去の回に後から足しても「前回」がずれない）
--   * save_past_workout_set       過去の回にセットを足す（種目の追加もこれ）。
--                                  回がまだなければ、指定した日時で一緒に作る
--   * update_workout_session_time 過去の回の開始・終了の日時を変える
--   * delete_workout_session      回をまるごと消す（中のセットも消える）
--
-- 今日の記録で使う save_workout_set などは変えない。
--   （save_workout_set は「終えた回には足せない」まま。今日の画面の守りなので残す）
--
-- 二重登録を防ぐ決まりは今と同じ：
--   セットも回も、番号（id）は画面側で先に作って送る。送り直しても1つ。
--
-- 日時の決まり
--   * 未来の日時は入れられない（終了が今より後なら止める）
--   * 終了は開始と同じか後。1回の長さは12時間まで
--   * 2000年より前は入れられない（入れ間違いを止める）
--   * 終えていない回（今日の記録で使っている回）は、ここでは日時を変えない・足さない
--
-- このファイルは2回実行しても壊れない。全体を1つのまとまりで実行する。
-- =====================================================================

begin;

-- =====================================================================
-- 0. 日時のたしかめ（ほかの関数から呼ぶ）
-- =====================================================================
create or replace function public.check_workout_session_time(p_started_at timestamptz, p_ended_at timestamptz)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_started_at is null or p_ended_at is null then
    raise exception 'bad_time' using errcode = '22023';
  end if;
  if p_started_at < timestamptz '2000-01-01 00:00:00+00' then
    raise exception 'bad_time' using errcode = '22023';
  end if;
  if p_ended_at < p_started_at or p_ended_at - p_started_at > interval '12 hours' then
    raise exception 'bad_time' using errcode = '22023';
  end if;
  if p_ended_at > now() then
    raise exception 'future_time' using errcode = '22023';
  end if;
end;
$$;


-- =====================================================================
-- 1. 最近のセットを、回の開始時刻の新しい順に読む
--   p_limit           何セットまで（1〜1000）
--   p_exercise_id     この種目だけ（空なら全部）
--   p_before          この時刻より前に始めた回だけ（空なら全部）
--   p_exclude_session この回は除く（空なら除かない）
--   並び：回の開始時刻の新しい順 → 同じ回の中は保存した順の新しい順
-- =====================================================================
create or replace function public.recent_workout_sets(
  p_limit           integer,
  p_exercise_id     uuid default null,
  p_before          timestamptz default null,
  p_exclude_session uuid default null
)
returns table (
  id          uuid,
  session_id  uuid,
  exercise_id uuid,
  set_number  smallint,
  weight_kg   numeric,
  reps        smallint,
  rir         smallint,
  is_unusual  boolean,
  created_at  timestamptz,
  started_at  timestamptz
)
language sql
stable
security invoker          -- 呼んだ人の権限で動く（自分の記録しか見えない）
set search_path = ''
as $$
  select w.id, w.session_id, w.exercise_id, w.set_number, w.weight_kg, w.reps, w.rir,
         w.is_unusual, w.created_at, s.started_at
  from public.workout_sets w
  join public.workout_sessions s on s.id = w.session_id
  where (p_exercise_id is null or w.exercise_id = p_exercise_id)
    and (p_before is null or s.started_at < p_before)
    and (p_exclude_session is null or w.session_id <> p_exclude_session)
  order by s.started_at desc, s.id desc, w.created_at desc
  limit least(greatest(coalesce(p_limit, 300), 1), 1000);
$$;


-- =====================================================================
-- 2. 過去の回にセットを足す
--   p_set_id      画面で作ったセットの番号（送り直しても同じ）
--   p_session_id  回の番号。まだなければ、下の日時と場所で作る
--   p_started_at / p_ended_at / p_location  回を新しく作るときだけ使う
--   戻り値：保存したセット（送り直しのときは、すでにあるセット）
-- =====================================================================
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

  -- (3) 回を押さえる（同じ回の保存・削除を1つずつ順番に行う）
  select * into v_session
  from public.workout_sessions
  where id = p_session_id
  for update;
  if not found then
    -- 他人の回の番号を送られたときも、ここで止まる
    raise exception 'session_not_found' using errcode = 'P0001';
  end if;
  if v_session.ended_at is null then
    -- 終えていない回は、今日の記録の画面で足す
    raise exception 'session_open' using errcode = 'P0001';
  end if;

  -- (4) 押さえている間に、もう一度だけ送り直しを確かめる
  select * into v_set from public.workout_sets where id = p_set_id;
  if found then
    return v_set;
  end if;

  -- (5) セット番号＝その回・その種目の最大＋1（今日の記録と同じ）
  select coalesce(max(set_number), 0) + 1 into v_no
  from public.workout_sets
  where session_id = p_session_id and exercise_id = p_exercise_id;

  insert into public.workout_sets
    (id, user_id, session_id, exercise_id, set_number, weight_kg, reps, rir, is_unusual)
  values
    (p_set_id, v_uid, p_session_id, p_exercise_id, v_no, p_weight_kg, p_reps, p_rir,
     coalesce(p_is_unusual, false))
  returning * into v_set;

  return v_set;
end;
$$;


-- =====================================================================
-- 3. 過去の回の日時を変える
-- =====================================================================
create or replace function public.update_workout_session_time(
  p_session_id uuid,
  p_started_at timestamptz,
  p_ended_at   timestamptz
)
returns public.workout_sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session public.workout_sessions;
begin
  perform public.check_workout_session_time(p_started_at, p_ended_at);

  select * into v_session from public.workout_sessions where id = p_session_id for update;
  if not found then
    raise exception 'session_not_found' using errcode = 'P0001';
  end if;
  if v_session.ended_at is null then
    raise exception 'session_open' using errcode = 'P0001';
  end if;

  update public.workout_sessions
  set started_at = p_started_at, ended_at = p_ended_at
  where id = p_session_id
  returning * into v_session;
  return v_session;
end;
$$;


-- =====================================================================
-- 4. 回をまるごと消す（中のセットも消える。体調の記録は残り、つながりだけ空になる）
--   戻り値：消せたか（もうない・他人の回なら false）
-- =====================================================================
create or replace function public.delete_workout_session(p_session_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.workout_sessions where id = p_session_id;
  return found;
end;
$$;


-- =====================================================================
-- 呼べるのはログインした人だけ
-- =====================================================================
revoke all on function public.check_workout_session_time(timestamptz, timestamptz) from public, anon;
revoke all on function public.recent_workout_sets(integer, uuid, timestamptz, uuid) from public, anon;
revoke all on function public.save_past_workout_set(uuid, uuid, timestamptz, timestamptz, text, uuid, numeric, smallint, smallint, boolean) from public, anon;
revoke all on function public.update_workout_session_time(uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.delete_workout_session(uuid) from public, anon;
grant execute on function public.check_workout_session_time(timestamptz, timestamptz) to authenticated;
grant execute on function public.recent_workout_sets(integer, uuid, timestamptz, uuid) to authenticated;
grant execute on function public.save_past_workout_set(uuid, uuid, timestamptz, timestamptz, text, uuid, numeric, smallint, smallint, boolean) to authenticated;
grant execute on function public.update_workout_session_time(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.delete_workout_session(uuid) to authenticated;

commit;
