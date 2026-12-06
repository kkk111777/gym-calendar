-- =====================================================================
-- フェーズ1 手順9-1：筋トレの記録を安全に保存するしくみ
--
-- 変えること・足すこと
--   1. exercise_preferences を「自分だけの種目の設定」にする
--      * お気に入り（is_favorite）を足す
--      * 刻みは空でもよい（空＝器具ごとの初期値を使う）
--   2. 終えていないトレーニングは、1人につき1つだけ（二重に始まらない）
--   3. DBの中でまとめて動かす処理（どれも RLS が効いたまま動く）
--      * save_workout_set       セットを保存。トレーニングがなければ一緒に作る
--      * delete_workout_set     セットを消す。空になったトレーニングの入れ物も消す
--      * close_workout_session  トレーニングを終える
--      * reopen_workout_session 終えたトレーニングを再開する
--
-- 二重登録を防ぐ決まり
--   * セットもトレーニングも、番号（id）は画面側で先に作って送る。
--     同じ番号で送り直しても、すでにあれば新しく作らずにそれを返す。
--   * セット番号は DB が「その回・その種目の最大の番号＋1」で決める。
--     消したセットの番号は詰めない（画面では詰めて表示する）。
--
-- 空になったトレーニングを消しても、体重・体調・そのほかの運動は消えない。
-- （体調の「ジムの後」の記録は残り、トレーニングとのつながりだけ空になる）
--
-- このファイルは2回実行しても壊れない。全体を1つのまとまりで実行する。
-- =====================================================================

begin;

-- =====================================================================
-- 1. exercise_preferences：お気に入りと、空でもよい刻み
-- =====================================================================
alter table public.exercise_preferences
  add column if not exists is_favorite boolean not null default false;
alter table public.exercise_preferences
  alter column weight_step_kg drop not null;   -- 空＝器具ごとの初期値


-- =====================================================================
-- 2. 終えていないトレーニングは1人に1つだけ
-- =====================================================================
create unique index if not exists workout_sessions_one_open_key
  on public.workout_sessions (user_id) where ended_at is null;


-- =====================================================================
-- 3-1. セットを保存する
--   p_set_id     画面で作ったセットの番号（送り直しても同じ）
--   p_session_id 画面で作ったトレーニングの番号（まだDBになければ作る）
--   p_location   トレーニングを作るときの場所（gym / home）
--   戻り値：保存したセット（送り直しのときは、すでにあるセット）
-- =====================================================================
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
    -- 終えていないトレーニングが、ほかにもうある
    raise exception 'another_session_open' using errcode = 'P0001';
  end;

  -- (3) トレーニングを押さえる（同じ回の保存・削除を1つずつ順番に行う）
  select * into v_session
  from public.workout_sessions
  where id = p_session_id
  for update;
  if not found then
    -- 他人のトレーニングの番号を送られたときも、ここで止まる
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
    (id, user_id, session_id, exercise_id, set_number, weight_kg, reps, rir, is_unusual)
  values
    (p_set_id, v_uid, p_session_id, p_exercise_id, v_no, p_weight_kg, p_reps, p_rir,
     coalesce(p_is_unusual, false))
  returning * into v_set;

  return v_set;
end;
$$;


-- =====================================================================
-- 3-2. セットを消す。その回が空になったら、回の入れ物も消す
--   戻り値：{ "deleted": 消せたか, "session_deleted": 回の入れ物も消したか }
-- =====================================================================
create or replace function public.delete_workout_set(p_set_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session_id uuid;
  v_session_deleted boolean := false;
begin
  -- 自分のセットだけ見つかる（RLS）
  select session_id into v_session_id from public.workout_sets where id = p_set_id;
  if not found then
    return jsonb_build_object('deleted', false, 'session_deleted', false);
  end if;

  -- 同じ回にセットを足す処理と重ならないよう、回を押さえる
  perform 1 from public.workout_sessions where id = v_session_id for update;

  delete from public.workout_sets where id = p_set_id;

  -- 押さえた後に数え直すので、同時に足されたセットも数に入る
  if not exists (select 1 from public.workout_sets where session_id = v_session_id) then
    delete from public.workout_sessions where id = v_session_id;
    v_session_deleted := true;
  end if;

  return jsonb_build_object('deleted', true, 'session_deleted', v_session_deleted);
end;
$$;


-- =====================================================================
-- 3-3. トレーニングを終える
--   p_mode = 'now'      「終える」を押した → 今の時刻
--            'last_set' 押し忘れ・新しく始めるとき → 最後のセットの時刻
-- =====================================================================
create or replace function public.close_workout_session(p_session_id uuid, p_mode text)
returns public.workout_sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session public.workout_sessions;
begin
  if p_mode not in ('now', 'last_set') then
    raise exception 'bad_mode' using errcode = '22023';
  end if;

  update public.workout_sessions s
  set ended_at = case
    when p_mode = 'now' then greatest(now(), s.started_at)
    else greatest(
      s.started_at,
      coalesce((select max(w.created_at) from public.workout_sets w where w.session_id = s.id), s.started_at)
    )
  end
  where s.id = p_session_id and s.ended_at is null
  returning * into v_session;

  if not found then
    -- もう終えている（または自分の回ではない）ときは、今の状態を返す
    select * into v_session from public.workout_sessions where id = p_session_id;
  end if;
  return v_session;
end;
$$;


-- =====================================================================
-- 3-4. 終えたトレーニングを再開する（間違えて終えたとき）
-- =====================================================================
create or replace function public.reopen_workout_session(p_session_id uuid)
returns public.workout_sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session public.workout_sessions;
begin
  begin
    update public.workout_sessions
    set ended_at = null
    where id = p_session_id
    returning * into v_session;
  exception when unique_violation then
    raise exception 'another_session_open' using errcode = 'P0001';
  end;

  if not found then
    raise exception 'session_not_found' using errcode = 'P0001';
  end if;
  return v_session;
end;
$$;


-- =====================================================================
-- 呼べるのはログインした人だけ
-- =====================================================================
revoke all on function public.save_workout_set(uuid, uuid, text, uuid, numeric, smallint, smallint, boolean) from public, anon;
revoke all on function public.delete_workout_set(uuid)            from public, anon;
revoke all on function public.close_workout_session(uuid, text)   from public, anon;
revoke all on function public.reopen_workout_session(uuid)        from public, anon;
grant execute on function public.save_workout_set(uuid, uuid, text, uuid, numeric, smallint, smallint, boolean) to authenticated;
grant execute on function public.delete_workout_set(uuid)          to authenticated;
grant execute on function public.close_workout_session(uuid, text) to authenticated;
grant execute on function public.reopen_workout_session(uuid)      to authenticated;

commit;
