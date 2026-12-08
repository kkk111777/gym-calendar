-- =====================================================================
-- フェーズ1 手順9-4：体調の記録
--
-- 1. condition_logs（体調の入力1回に1行）に「何日の記録か」（log_date）を足す
--      * 前日チェック（day_before）：その人の時間帯での日付。1人1日1つまで
--      * ジムの後（post_workout）：日付はつながったトレーニングの開始日で数えるので、空のまま
--      * 日付を入れずに保存したときは、入力した時刻（logged_at）の日付を入れる
--      * 未来の日付は入れられない（2000年より前も不可）
-- 2. 関数 save_condition_log：体調を足す／上書きする を1回で行う
--      * もう記録がある日（またはトレーニング）に、上書きの許しなしで保存すると already_exists で止まる
--        （画面で「上書きしますか？」と聞いてから、許しつきで送り直す）
--      * ジムの後の記録は、自分の「終えた」トレーニングにだけつけられる
--
-- RLS は手順6のまま（自分の行だけ 見る・足す・直す・消す。ログインしていない人は何もできない）。
-- 既存の記録は消さない・変えない（前日チェックに日付を入れるだけ）。
-- このファイルは2回実行しても壊れない。全体を1つのまとまりで実行する。
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. 日付の列
-- ---------------------------------------------------------------------
alter table public.condition_logs add column if not exists log_date date;

-- 前からある前日チェックに日付を入れる（その人の時間帯。設定がなければ日本時間）
update public.condition_logs c
set log_date = (c.logged_at at time zone coalesce(
      (select p.timezone from public.profiles p where p.id = c.user_id), 'Asia/Tokyo'))::date
where c.kind = 'day_before' and c.log_date is null;

-- 同じ日に前日チェックが2つあると「1日1つ」を作れないので、先に知らせて止める（勝手に消さない）
do $$
begin
  if exists (
    select 1 from public.condition_logs
    where kind = 'day_before'
    group by user_id, log_date
    having count(*) > 1
  ) then
    raise exception '同じ日に前日チェックが2つ以上ある人がいます。先にどちらかを消してから、もう一度実行してください。';
  end if;
end;
$$;

-- 前日チェックは日付あり、ジムの後は日付なし
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'condition_logs_log_date_kind' and conrelid = 'public.condition_logs'::regclass
  ) then
    alter table public.condition_logs add constraint condition_logs_log_date_kind
      check ((kind = 'day_before') = (log_date is not null));
  end if;
end;
$$;

-- 前日チェックは1人1日1つ
create unique index if not exists condition_logs_day_before_key
  on public.condition_logs (user_id, log_date) where kind = 'day_before';

-- 保存の前に日付を整える・たしかめる
create or replace function public.condition_logs_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tz text;
begin
  if new.kind = 'post_workout' then
    new.log_date := null;   -- ジムの後は、トレーニングの開始日で数える
    return new;
  end if;
  select p.timezone into v_tz from public.profiles p where p.id = new.user_id;
  v_tz := coalesce(v_tz, 'Asia/Tokyo');
  if new.log_date is null then
    new.log_date := (new.logged_at at time zone v_tz)::date;
  end if;
  if new.log_date > (now() at time zone v_tz)::date then
    raise exception 'future_date' using errcode = '22023';
  end if;
  if new.log_date < date '2000-01-01' then
    raise exception 'bad_input' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists condition_logs_before_write on public.condition_logs;
create trigger condition_logs_before_write before insert or update on public.condition_logs
  for each row execute function public.condition_logs_before_write();

revoke all on function public.condition_logs_before_write() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 2. save_condition_log：体調を足す／上書きする
--   p_kind        'day_before'（前日チェック）／'post_workout'（ジムの後）
--   p_log_date    前日チェックの日付（ジムの後は null）
--   p_session_id  ジムの後のトレーニング（前日チェックは null）
--   p_sleep_hours 昨夜の睡眠（0.5時間きざみ。入れないときは null）
--   p_fatigue     疲労感 1〜5（入れないときは null）
--   p_soreness    筋肉痛 1〜5（入れないときは null）
--   p_overwrite   もう記録があるとき上書きしてよいか
--   戻り値：記録の番号
-- ---------------------------------------------------------------------
create or replace function public.save_condition_log(
  p_kind        text,
  p_log_date    date,
  p_session_id  uuid,
  p_sleep_hours numeric,
  p_fatigue     integer,
  p_soreness    integer,
  p_overwrite   boolean
)
returns uuid
language plpgsql
security invoker          -- 呼んだ人の権限で動く（RLS が効く）
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_id    uuid;
  v_ended timestamptz;
  v_found boolean;
begin
  if v_uid is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('day_before', 'post_workout') then
    raise exception 'bad_input' using errcode = '22023';
  end if;
  if p_sleep_hours is null and p_fatigue is null and p_soreness is null then
    raise exception 'empty_condition' using errcode = '22023';
  end if;

  if p_kind = 'day_before' then
    if p_log_date is null or p_session_id is not null then
      raise exception 'bad_input' using errcode = '22023';
    end if;
    select c.id into v_id
    from public.condition_logs c
    where c.user_id = v_uid and c.kind = 'day_before' and c.log_date = p_log_date
    for update;
  else
    if p_session_id is null or p_log_date is not null then
      raise exception 'bad_input' using errcode = '22023';
    end if;
    -- 自分のトレーニングか（他人のものは RLS で見えない）、終えているか
    select true, s.ended_at into v_found, v_ended
    from public.workout_sessions s
    where s.id = p_session_id;
    if v_found is null then
      raise exception 'session_not_found' using errcode = '22023';
    end if;
    if v_ended is null then
      raise exception 'session_open' using errcode = '22023';
    end if;
    select c.id into v_id
    from public.condition_logs c
    where c.session_id = p_session_id
    for update;
  end if;

  if v_id is not null and not coalesce(p_overwrite, false) then
    raise exception 'already_exists' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.condition_logs (kind, log_date, session_id, sleep_hours, fatigue, soreness)
    values (p_kind, p_log_date, p_session_id, p_sleep_hours, p_fatigue, p_soreness)
    on conflict do nothing          -- 同時に2回送られたとき
    returning id into v_id;
    if v_id is not null then
      return v_id;
    end if;
    if not coalesce(p_overwrite, false) then
      raise exception 'already_exists' using errcode = '22023';
    end if;
    select c.id into v_id
    from public.condition_logs c
    where (p_kind = 'day_before' and c.user_id = v_uid and c.kind = 'day_before' and c.log_date = p_log_date)
       or (p_kind = 'post_workout' and c.session_id = p_session_id)
    for update;
  end if;

  update public.condition_logs c set
    sleep_hours = p_sleep_hours,
    fatigue     = p_fatigue,
    soreness    = p_soreness
  where c.id = v_id;

  return v_id;
end;
$$;

revoke all on function public.save_condition_log(text, date, uuid, numeric, integer, integer, boolean) from public, anon;
grant execute on function public.save_condition_log(text, date, uuid, numeric, integer, integer, boolean) to authenticated;

commit;
