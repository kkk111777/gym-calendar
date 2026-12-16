-- =====================================================================
-- フェーズ2 手順2-1：アプリ内カレンダーの入れ物と、筋トレ記録との自動のつなぎ
--
-- 1. 表 calendar_series（毎週の繰り返しの「決まり」を1行で持つ）
--      未来の回を1回ずつ保存しない。表示するときに必要な期間だけ広げる。
-- 2. 表 calendar_events（1回だけの予定と、繰り返しの「この回だけ」の例外）
--      * 1回だけの予定：series_id が空
--      * 繰り返しの例外：series_id ＋ occurrence_date（元の回の日付）を持つ
--          - この回だけ変更 → 変えた内容を持つ（別の日に動かしても元の日付は残る）
--          - この回だけ削除 → cancelled = true（中身は空）
-- 3. workout_sessions に「つないでいる予定」と「つなぎ方」を足す（今ある記録は空のまま）
--      * 1回だけの予定 → calendar_event_id
--      * 繰り返しの回   → calendar_series_id ＋ calendar_occurrence_date
--      * calendar_link_mode：auto（自動）／ manual（自分でつないだ）／ off（自分で外した。自動ではつながない）
--      * 1つの予定に記録は1つだけ・1つの記録に予定は1つだけ（DBの一意の決まり）
--      * 他人の予定・空いていない時間・休みの回・存在しない回にはつなげない（DBで確かめる）
-- 4. 自動のつなぎ（関数 calendar_refresh）
--      * 対象はジムの記録で「auto」のものだけ。自宅の記録は自動ではつながない
--      * 同じ日（その人の時間帯）のジム予定とつなぐ。日付をまたぐ予定は、始まる日と終わる日の両方が対象
--      * その日（日をまたぐ予定でつながる日はまとめて）の記録と予定を全部見て、
--        「つなぐ数が最大、そのうえで時刻のずれの合計が最小」の組み合わせを選ぶ
--        同じくらい良い組み合わせが2つ以上あって決められない記録・予定はつながない（手動に任せる）
--      * 自分でつないだ（manual）予定は自動の対象から外す＝手動が優先
--      * 記録・予定を足す／直す／消すたびに、変更前と変更後の日付で判定し直す
--      * 何度流しても同じ結果になる（判定の順番で結果が変わらない）
--      * 自動のつなぎで失敗しても、記録の保存・削除は止めない
--      * 1人ずつ順番に処理する（2台で同時に操作しても重ならない）
-- 5. 未実施（赤）・完了（緑）・予定（青）は保存しない。関数 calendar_items が表示のたびに計算する
--      未実施＝その予定の「終わる日」の翌日になってもつながった記録がない（その人の時間帯）
--
-- 既存の記録・体組成・体調・運動記録の表と関数は変えない（workout_sessions に列を足すだけ）。
-- このファイルは2回実行しても壊れない。全体を1つのまとまりで実行する。
-- 元に戻すとき：supabase/rollback/20261216000000_calendar_down.sql
-- =====================================================================
begin;


-- =====================================================================
-- 1. calendar_series（毎週の繰り返しの決まり）
-- =====================================================================
create table if not exists public.calendar_series (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid()
                   references auth.users (id) on delete cascade,
  kind             text not null check (kind in ('gym', 'busy')),   -- ジム予定／空いていない時間
  title            text not null check (char_length(title) between 1 and 50),
  memo             text check (char_length(memo) <= 500),
  all_day          boolean not null default false,
  weekdays         smallint[] not null,                             -- 1＝月 … 7＝日
  start_local_time time,                                            -- 終日なら空
  duration_min     integer,                                         -- 終日なら空
  starts_on        date not null,
  until_on         date,                                            -- 空＝終わりなし
  timezone         text not null check (char_length(timezone) between 1 and 64),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  unique (id, user_id),
  check (cardinality(weekdays) between 1 and 7
         and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  check (all_day = (start_local_time is null) and all_day = (duration_min is null)),
  check (duration_min is null or duration_min between 5 and 1440),
  check (kind = 'busy' or not all_day),                             -- ジム予定は時刻あり
  check (starts_on >= date '2000-01-01' and starts_on <= date '2100-12-31'),
  check (until_on is null or (until_on >= starts_on and until_on <= date '2100-12-31'))
);

create index if not exists calendar_series_user_idx on public.calendar_series (user_id);


-- =====================================================================
-- 2. calendar_events（1回だけの予定と、繰り返しの例外）
-- =====================================================================
create table if not exists public.calendar_events (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid()
                  references auth.users (id) on delete cascade,
  series_id       uuid,          -- 繰り返しの例外のときだけ
  occurrence_date date,          -- 元の回の日付（動かしても変えない）
  cancelled       boolean not null default false,   -- この回だけ削除
  kind            text check (kind in ('gym', 'busy')),
  title           text check (char_length(title) between 1 and 50),
  memo            text check (char_length(memo) <= 500),
  all_day         boolean,
  starts_at       timestamptz,   -- 時刻ありの予定
  ends_at         timestamptz,
  start_date      date,          -- 終日の予定
  end_date        date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  unique (id, user_id),
  foreign key (series_id, user_id)
    references public.calendar_series (id, user_id) on delete cascade,
  check ((series_id is null) = (occurrence_date is null)),
  check (not cancelled or series_id is not null),
  -- 休みの回は中身なし
  check (not cancelled or (kind is null and title is null and memo is null and all_day is null
                           and starts_at is null and ends_at is null
                           and start_date is null and end_date is null)),
  -- 休みでない予定は中身あり（終日か時刻ありのどちらか）
  check (cancelled or (kind is not null and title is not null and all_day is not null)),
  check (cancelled or (all_day and start_date is not null and end_date is not null
                       and starts_at is null and ends_at is null
                       and end_date >= start_date and end_date - start_date <= 30)
                   or (not all_day and starts_at is not null and ends_at is not null
                       and start_date is null and end_date is null and ends_at > starts_at)),
  check (cancelled or kind = 'busy' or not all_day),                -- ジム予定は時刻あり
  check (kind is distinct from 'gym' or ends_at - starts_at <= interval '24 hours'),
  check (kind is distinct from 'busy' or all_day or ends_at - starts_at <= interval '14 days')
);

create unique index if not exists calendar_events_occurrence_key
  on public.calendar_events (series_id, occurrence_date) where series_id is not null;
create index if not exists calendar_events_user_starts_idx
  on public.calendar_events (user_id, starts_at);
create index if not exists calendar_events_user_dates_idx
  on public.calendar_events (user_id, start_date);


-- =====================================================================
-- 3. workout_sessions：予定とのつながり（今ある記録は空のまま・つなぎ方は auto）
-- =====================================================================
alter table public.workout_sessions
  add column if not exists calendar_series_id       uuid,
  add column if not exists calendar_occurrence_date date,
  add column if not exists calendar_link_mode       text not null default 'auto';

do $$
begin
  -- 初めて流すときだけ：今ある記録のつながりを空にしてから、予定の表とつなぐ
  if not exists (select 1 from pg_constraint
                 where conname = 'workout_sessions_calendar_event_fk'
                   and conrelid = 'public.workout_sessions'::regclass) then
    update public.workout_sessions
       set calendar_event_id = null, calendar_series_id = null, calendar_occurrence_date = null
     where calendar_event_id is not null or calendar_series_id is not null
        or calendar_occurrence_date is not null;

    -- 「予定の番号＋持ち主」でつなぐ＝他人の予定は指定できない。予定が消えたらつながりだけ空にする
    alter table public.workout_sessions
      add constraint workout_sessions_calendar_event_fk
      foreign key (calendar_event_id, user_id)
      references public.calendar_events (id, user_id) on delete set null (calendar_event_id);
  end if;

  if not exists (select 1 from pg_constraint
                 where conname = 'workout_sessions_calendar_series_fk'
                   and conrelid = 'public.workout_sessions'::regclass) then
    alter table public.workout_sessions
      add constraint workout_sessions_calendar_series_fk
      foreign key (calendar_series_id, user_id)
      references public.calendar_series (id, user_id) on delete set null (calendar_series_id);
  end if;

  if not exists (select 1 from pg_constraint
                 where conname = 'workout_sessions_calendar_link_check'
                   and conrelid = 'public.workout_sessions'::regclass) then
    alter table public.workout_sessions
      add constraint workout_sessions_calendar_link_check check (
        calendar_link_mode in ('auto', 'manual', 'off')
        and (calendar_event_id is null or calendar_series_id is null)          -- 予定は1つだけ
        and ((calendar_series_id is null) = (calendar_occurrence_date is null))
        and (calendar_link_mode <> 'off'
             or (calendar_event_id is null and calendar_series_id is null))   -- 外した記録はつながない
        and (calendar_link_mode <> 'manual'
             or calendar_event_id is not null or calendar_series_id is not null)
      );
  end if;
end;
$$;

-- 1つの予定に記録は1つだけ
create unique index if not exists workout_sessions_calendar_event_key
  on public.workout_sessions (calendar_event_id) where calendar_event_id is not null;
create unique index if not exists workout_sessions_calendar_occurrence_key
  on public.workout_sessions (calendar_series_id, calendar_occurrence_date)
  where calendar_series_id is not null;


-- =====================================================================
-- 4. 小さな道具
-- =====================================================================

-- その人の時間帯（設定がなければ日本）
create or replace function public.calendar_user_tz(p_user uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((select p.timezone from public.profiles p where p.id = p_user), 'Asia/Tokyo');
$$;

-- その人の時間帯での日付
create or replace function public.calendar_local_date(p_user uuid, p_ts timestamptz)
returns date
language sql
stable
security invoker
set search_path = ''
as $$
  select (p_ts at time zone public.calendar_user_tz(p_user))::date;
$$;

-- 繰り返しの決まりに、その日の回があるか
create or replace function public.calendar_series_matches(
  p_starts_on date, p_until_on date, p_weekdays smallint[], p_day date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_day is not null
     and p_day >= p_starts_on
     and (p_until_on is null or p_day <= p_until_on)
     and extract(isodow from p_day)::smallint = any (p_weekdays);
$$;


-- =====================================================================
-- 5. 予定を期間の中だけ広げる（休みの回は出さない）
--    start_date / end_date はその人の時間帯での「始まる日」「終わる日」
--    source：single（1回だけ）／ series（繰り返しの回。例外で変えた回も series）
-- =====================================================================
create or replace function public.calendar_occurrences_for(p_user uuid, p_from date, p_to date)
returns table (
  source          text,
  event_id        uuid,
  series_id       uuid,
  occurrence_date date,
  is_override     boolean,
  kind            text,
  title           text,
  memo            text,
  all_day         boolean,
  starts_at       timestamptz,
  ends_at         timestamptz,
  start_date      date,
  end_date        date
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tz text := public.calendar_user_tz(p_user);
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'calendar_range_invalid' using errcode = 'P0001';
  end if;

  return query
  with ev as (
    -- 1回だけの予定と、例外で変えた回
    select case when e.series_id is null then 'single' else 'series' end as source,
           e.id as event_id, e.series_id, e.occurrence_date,
           (e.series_id is not null) as is_override,
           e.kind, e.title, e.memo, e.all_day, e.starts_at, e.ends_at,
           case when e.all_day then e.start_date
                else (e.starts_at at time zone v_tz)::date end as start_date,
           case when e.all_day then e.end_date
                else ((e.ends_at - interval '1 microsecond') at time zone v_tz)::date end as end_date
    from public.calendar_events e
    where e.user_id = p_user
      and not e.cancelled
      and ((e.all_day and e.start_date <= p_to and e.end_date >= p_from)
        or (not e.all_day
            and e.starts_at < ((p_to + 2)::timestamp at time zone 'UTC')
            and e.ends_at   > ((p_from - 2)::timestamp at time zone 'UTC')))
  ),
  vs as (
    -- 繰り返しの回（例外の行がある日は出さない＝例外の行のほうを使う）
    select s.id as series_id, g.d::date as occurrence_date, s.kind, s.title, s.memo, s.all_day,
           case when s.all_day then null
                else ((g.d::date + s.start_local_time) at time zone s.timezone) end as starts_at,
           s.duration_min
    from public.calendar_series s
    cross join lateral generate_series(
      greatest(s.starts_on, p_from - 2)::timestamp,
      least(coalesce(s.until_on, p_to + 1), p_to + 1)::timestamp,
      interval '1 day') as g(d)
    where s.user_id = p_user
      and extract(isodow from g.d)::smallint = any (s.weekdays)
      and not exists (select 1 from public.calendar_events x
                      where x.series_id = s.id and x.occurrence_date = g.d::date)
  ),
  vs2 as (
    select 'series'::text as source, null::uuid as event_id, vs.series_id, vs.occurrence_date,
           false as is_override, vs.kind, vs.title, vs.memo, vs.all_day,
           vs.starts_at,
           vs.starts_at + make_interval(mins => vs.duration_min) as ends_at,
           case when vs.all_day then vs.occurrence_date
                else (vs.starts_at at time zone v_tz)::date end as start_date,
           case when vs.all_day then vs.occurrence_date
                else ((vs.starts_at + make_interval(mins => vs.duration_min) - interval '1 microsecond')
                      at time zone v_tz)::date end as end_date
    from vs
  ),
  allx as (
    select * from ev
    union all
    select * from vs2
  )
  select a.source, a.event_id, a.series_id, a.occurrence_date, a.is_override,
         a.kind, a.title, a.memo, a.all_day, a.starts_at, a.ends_at, a.start_date, a.end_date
  from allx a
  where a.start_date <= p_to and a.end_date >= p_from;
end;
$$;


-- =====================================================================
-- 6. つなげる予定か（自分の・ジムの・休みでない・実在する回で、記録の日付がその予定の日付の中）
--    日付をまたぐ予定は、始まる日と終わる日のどちらの記録でもよい
-- =====================================================================
create or replace function public.calendar_link_target_valid(
  p_user uuid, p_event_id uuid, p_series_id uuid, p_occurrence_date date, p_day date)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select p_user is not null and p_day is not null
     and ((p_event_id is null) <> (p_series_id is null))
     and (p_series_id is null or p_occurrence_date is not null)
     and exists (
       select 1
       from public.calendar_occurrences_for(p_user, p_day, p_day) o
       where o.kind = 'gym'
         and p_day between o.start_date and o.end_date
         and ((p_event_id is not null and o.source = 'single' and o.event_id = p_event_id)
           or (p_series_id is not null and o.source = 'series'
               and o.series_id = p_series_id and o.occurrence_date = p_occurrence_date)));
$$;


-- =====================================================================
-- 7. 自動のつなぎ（指定した日付の分を判定し直す）
--    * 日付ごとに、日をまたぐ予定でつながる日をまとめて1つのかたまりにする（最大14日）
--    * (A) つながりが正しくなくなった記録は外す（manual は off に、auto は空に）
--    * (B) auto のジム記録と、手動でつながれていないジム予定を全部見て組み合わせを決める
--          つなぐ数が最大 → 時刻のずれの合計が最小。同点で決められない分はつながない
--          かたまりの記録か予定が5つを超えるときは自動ではつながない（手動に任せる）
--    * 失敗しても呼び出し元（記録の保存・削除など）は止めない
-- =====================================================================
create or replace function public.calendar_refresh(p_user uuid, p_dates date[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_prev  text;
  v_tz    text;
  v_todo  date[];
  v_done  date[] := '{}';
  d       date;
  lo      date;
  hi      date;
  nlo     date;
  nhi     date;
  guard   int;
  r       record;
  -- 記録
  s_id    uuid[];
  s_ts    timestamptz[];
  s_day   date[];
  s_cev   uuid[];
  s_cse   uuid[];
  s_coc   date[];
  -- 予定
  e_ev    uuid[];
  e_se    uuid[];
  e_oc    date[];
  e_ts    timestamptz[];
  e_sd    date[];
  e_ed    date[];
  -- 組み合わせ
  n       int;
  m       int;
  si      int[];
  ej      int[];
  n2      int;
  m2      int;
  c       bigint[];
  a       int[];
  inter   int[];
  want    int[];
  bcard   int;
  bcost   bigint;
  card    int;
  tot     bigint;
  ok      boolean;
  i       int;
  j       int;
  k       int;
begin
  if p_user is null or p_dates is null then
    return;
  end if;
  -- ログイン中は自分の分だけ
  if auth.uid() is not null and auth.uid() <> p_user then
    return;
  end if;

  -- 1人ずつ順番に（同じ人の同時操作はここで待つ）
  perform pg_advisory_xact_lock(hashtextextended('gymcal.calendar:' || p_user::text, 0));

  v_prev := coalesce(current_setting('gymcal.calendar_refreshing', true), '');
  perform set_config('gymcal.calendar_refreshing', 'on', true);
  v_tz := public.calendar_user_tz(p_user);

  select coalesce(array_agg(distinct x order by x), '{}') into v_todo
  from unnest(p_dates) as x where x is not null and x > date '1999-12-01' and x < date '2101-02-01';

  foreach d in array v_todo loop
    continue when d = any (v_done);

    begin
      -- かたまり：日をまたぐジム予定でつながる日を足していく
      lo := d;
      hi := d;
      for guard in 1..14 loop
        select least(lo, min(o.start_date)), greatest(hi, max(o.end_date)) into nlo, nhi
        from public.calendar_occurrences_for(p_user, lo, hi) o
        where o.kind = 'gym';
        exit when nlo = lo and nhi = hi;
        lo := nlo;
        hi := nhi;
        exit when hi - lo >= 13;
      end loop;
      v_done := v_done || array(select g::date from generate_series(lo::timestamp, hi::timestamp, interval '1 day') g);

      -- (A) 正しくなくなったつながりを外す
      for r in
        select s.id, s.calendar_event_id, s.calendar_series_id, s.calendar_occurrence_date,
               s.calendar_link_mode, s.location, (s.started_at at time zone v_tz)::date as day
        from public.workout_sessions s
        where s.user_id = p_user
          and (s.calendar_event_id is not null or s.calendar_series_id is not null)
          and s.started_at >= ((lo - 1)::timestamp at time zone 'UTC')
          and s.started_at <  ((hi + 2)::timestamp at time zone 'UTC')
      loop
        continue when r.day < lo or r.day > hi;
        if (r.calendar_link_mode = 'auto' and r.location <> 'gym')
           or not public.calendar_link_target_valid(p_user, r.calendar_event_id, r.calendar_series_id,
                                                    r.calendar_occurrence_date, r.day) then
          update public.workout_sessions
             set calendar_event_id = null, calendar_series_id = null, calendar_occurrence_date = null,
                 calendar_link_mode = case when calendar_link_mode = 'manual' then 'off'
                                           else calendar_link_mode end
           where id = r.id;
        end if;
      end loop;

      -- (B) auto のジム記録（開始時刻順）
      select coalesce(array_agg(x.id order by x.started_at, x.id), '{}'),
             coalesce(array_agg(x.started_at order by x.started_at, x.id), '{}'),
             coalesce(array_agg(x.day order by x.started_at, x.id), '{}'),
             coalesce(array_agg(x.calendar_event_id order by x.started_at, x.id), '{}'),
             coalesce(array_agg(x.calendar_series_id order by x.started_at, x.id), '{}'),
             coalesce(array_agg(x.calendar_occurrence_date order by x.started_at, x.id), '{}')
        into s_id, s_ts, s_day, s_cev, s_cse, s_coc
      from (
        select s.id, s.started_at, (s.started_at at time zone v_tz)::date as day,
               s.calendar_event_id, s.calendar_series_id, s.calendar_occurrence_date
        from public.workout_sessions s
        where s.user_id = p_user
          and s.location = 'gym'
          and s.calendar_link_mode = 'auto'
          and s.started_at >= ((lo - 1)::timestamp at time zone 'UTC')
          and s.started_at <  ((hi + 2)::timestamp at time zone 'UTC')
      ) x
      where x.day between lo and hi;

      -- 手動でつながれていないジム予定（開始時刻順）
      select coalesce(array_agg(y.event_id order by y.starts_at, y.k1, y.occurrence_date), '{}'),
             coalesce(array_agg(y.series_id order by y.starts_at, y.k1, y.occurrence_date), '{}'),
             coalesce(array_agg(y.occurrence_date order by y.starts_at, y.k1, y.occurrence_date), '{}'),
             coalesce(array_agg(y.starts_at order by y.starts_at, y.k1, y.occurrence_date), '{}'),
             coalesce(array_agg(y.start_date order by y.starts_at, y.k1, y.occurrence_date), '{}'),
             coalesce(array_agg(y.end_date order by y.starts_at, y.k1, y.occurrence_date), '{}')
        into e_ev, e_se, e_oc, e_ts, e_sd, e_ed
      from (
        select case when o.source = 'single' then o.event_id else null end as event_id,
               case when o.source = 'series' then o.series_id else null end as series_id,
               case when o.source = 'series' then o.occurrence_date else null end as occurrence_date,
               o.starts_at, o.start_date, o.end_date,
               coalesce(o.event_id, o.series_id)::text as k1
        from public.calendar_occurrences_for(p_user, lo, hi) o
        where o.kind = 'gym'
          and not exists (
            select 1 from public.workout_sessions h
            where h.user_id = p_user and h.calendar_link_mode = 'manual'
              and ((o.source = 'single' and h.calendar_event_id = o.event_id)
                or (o.source = 'series' and h.calendar_series_id = o.series_id
                    and h.calendar_occurrence_date = o.occurrence_date)))
      ) y;

      n := coalesce(cardinality(s_id), 0);
      m := coalesce(cardinality(e_ts), 0);
      want := array_fill(0, array[greatest(n, 1)]);

      if n > 0 and m > 0 then
        -- つなげる組み合わせがある記録・予定だけ残す
        si := '{}';
        ej := '{}';
        for i in 1..n loop
          for j in 1..m loop
            if s_day[i] between e_sd[j] and e_ed[j] then
              si := si || i;
              exit;
            end if;
          end loop;
        end loop;
        for j in 1..m loop
          for i in 1..n loop
            if s_day[i] between e_sd[j] and e_ed[j] then
              ej := ej || j;
              exit;
            end if;
          end loop;
        end loop;
        n2 := coalesce(cardinality(si), 0);
        m2 := coalesce(cardinality(ej), 0);

        if n2 > 0 and m2 > 0 and n2 <= 5 and m2 <= 5 then
          -- ずれ（秒）。つなげない組み合わせは空
          c := array_fill(null::bigint, array[n2 * m2]);
          for i in 1..n2 loop
            for j in 1..m2 loop
              if s_day[si[i]] between e_sd[ej[j]] and e_ed[ej[j]] then
                c[(i - 1) * m2 + j] := abs(extract(epoch from (s_ts[si[i]] - e_ts[ej[j]])))::bigint;
              end if;
            end loop;
          end loop;

          -- すべての組み合わせを調べる（a[i]＝記録iにつなぐ予定の番号、0＝つながない）
          a := array_fill(0, array[n2]);
          inter := array_fill(0, array[n2]);
          bcard := -1;
          bcost := 0;
          loop
            ok := true;
            card := 0;
            tot := 0;
            for i in 1..n2 loop
              if a[i] > 0 then
                if c[(i - 1) * m2 + a[i]] is null then
                  ok := false;
                end if;
                if ok then
                  for k in 1..(i - 1) loop
                    if a[k] = a[i] then
                      ok := false;
                    end if;
                  end loop;
                end if;
                exit when not ok;
                card := card + 1;
                tot := tot + c[(i - 1) * m2 + a[i]];
              end if;
            end loop;

            if ok then
              if card > bcard or (card = bcard and tot < bcost) then
                bcard := card;
                bcost := tot;
                inter := a;
              elsif card = bcard and tot = bcost then
                -- 同じくらい良い組み合わせ → 食い違う記録は決められない
                for i in 1..n2 loop
                  if inter[i] <> a[i] then
                    inter[i] := -1;
                  end if;
                end loop;
              end if;
            end if;

            -- 次の組み合わせへ
            i := n2;
            loop
              exit when i = 0;
              a[i] := a[i] + 1;
              exit when a[i] <= m2;
              a[i] := 0;
              i := i - 1;
            end loop;
            exit when i = 0;
          end loop;

          for i in 1..n2 loop
            if inter[i] > 0 then
              want[si[i]] := ej[inter[i]];
            end if;
          end loop;
        end if;
      end if;

      -- 反映 1回目：変わる記録のつながりを先に外す（一意の決まりにぶつからないように）
      for i in 1..n loop
        if (want[i] = 0 and (s_cev[i] is not null or s_cse[i] is not null))
           or (want[i] > 0 and (s_cev[i] is distinct from e_ev[want[i]]
                                or s_cse[i] is distinct from e_se[want[i]]
                                or s_coc[i] is distinct from e_oc[want[i]])) then
          update public.workout_sessions
             set calendar_event_id = null, calendar_series_id = null, calendar_occurrence_date = null
           where id = s_id[i] and (calendar_event_id is not null or calendar_series_id is not null);
        end if;
      end loop;
      -- 反映 2回目：新しいつながりを入れる
      for i in 1..n loop
        if want[i] > 0 and (s_cev[i] is distinct from e_ev[want[i]]
                            or s_cse[i] is distinct from e_se[want[i]]
                            or s_coc[i] is distinct from e_oc[want[i]]) then
          update public.workout_sessions
             set calendar_event_id = e_ev[want[i]],
                 calendar_series_id = e_se[want[i]],
                 calendar_occurrence_date = e_oc[want[i]]
           where id = s_id[i];
        end if;
      end loop;

    exception when others then
      -- 自動のつなぎで失敗しても、記録の保存・削除は止めない
      raise warning 'calendar_refresh skipped (%): %', d, sqlerrm;
    end;
  end loop;

  perform set_config('gymcal.calendar_refreshing', v_prev, true);
end;
$$;


-- 予定・記録の変更で判定し直す日付を集める道具
-- その人の、期間の中（前後1日）のジム記録・つながっている記録の日付
create or replace function public.calendar_refresh_range(
  p_user uuid, p_from date, p_to date, p_series_id uuid default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tz    text := public.calendar_user_tz(p_user);
  v_dates date[];
begin
  if p_user is null then
    return;
  end if;
  select coalesce(array_agg(distinct (s.started_at at time zone v_tz)::date), '{}') into v_dates
  from public.workout_sessions s
  where s.user_id = p_user
    and ((p_series_id is not null and s.calendar_series_id = p_series_id)
      or ((s.location = 'gym' or s.calendar_event_id is not null or s.calendar_series_id is not null)
          and (p_from is null or s.started_at >= ((p_from - 2)::timestamp at time zone 'UTC'))
          and (p_to is null or s.started_at < ((p_to + 3)::timestamp at time zone 'UTC'))));
  perform public.calendar_refresh(p_user, v_dates);
end;
$$;


-- 1つの予定（例外を含む）が関わる日付
create or replace function public.calendar_event_dates(p public.calendar_events)
returns date[]
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tz  text := public.calendar_user_tz(p.user_id);
  v_out date[] := '{}';
  v_a   date;
  v_b   date;
begin
  if p.series_id is not null then
    -- 元の回の日付のまわり（日をまたぐ回も入るように前後1日）
    v_out := v_out || array[p.occurrence_date - 1, p.occurrence_date, p.occurrence_date + 1];
  end if;
  if not p.cancelled then
    if p.all_day then
      v_a := p.start_date;
      v_b := p.end_date;
    else
      v_a := (p.starts_at at time zone v_tz)::date;
      v_b := ((p.ends_at - interval '1 microsecond') at time zone v_tz)::date;
    end if;
    if v_b - v_a > 31 then
      v_b := v_a + 31;
    end if;
    v_out := v_out || array(select g::date from generate_series(v_a::timestamp, v_b::timestamp, interval '1 day') g);
  end if;
  return v_out;
end;
$$;


-- =====================================================================
-- 8. しかけ（トリガー）
-- =====================================================================

-- ---- calendar_series：書く前 ----------------------------------------
create or replace function public.calendar_series_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count int;
begin
  if tg_op = 'INSERT' then
    select count(*) into v_count from public.calendar_series where user_id = new.user_id;
    if v_count >= 100 then
      raise exception 'calendar_series_limit' using errcode = 'P0001';
    end if;
  elsif new.kind <> old.kind then
    raise exception 'calendar_series_kind_fixed' using errcode = 'P0001';
  elsif new.user_id <> old.user_id then
    raise exception 'calendar_owner_fixed' using errcode = 'P0001';
  end if;

  -- 曜日は重なりを除いて並べる
  new.weekdays := array(select distinct x from unnest(new.weekdays) as x where x is not null order by x)::smallint[];
  new.timezone := coalesce(nullif(btrim(new.timezone), ''), public.calendar_user_tz(new.user_id));
  -- 時間帯の名前が正しいか（正しくなければここで止まる）
  perform now() at time zone new.timezone;
  return new;
end;
$$;

-- ---- calendar_series：書いた後（判定し直す） -------------------------
create or replace function public.calendar_series_after_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if coalesce(current_setting('gymcal.calendar_refreshing', true), '') = 'on' then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform public.calendar_refresh_range(new.user_id, new.starts_on, new.until_on, new.id);
  elsif tg_op = 'UPDATE' then
    -- 名前・メモだけの変更なら判定し直さない
    if (new.weekdays, new.start_local_time, new.duration_min, new.starts_on, new.until_on,
        new.timezone, new.all_day)
       is not distinct from
       (old.weekdays, old.start_local_time, old.duration_min, old.starts_on, old.until_on,
        old.timezone, old.all_day) then
      return null;
    end if;
    perform public.calendar_refresh_range(
      new.user_id,
      least(old.starts_on, new.starts_on),
      case when old.until_on is null or new.until_on is null then null
           else greatest(old.until_on, new.until_on) end,
      new.id);
  end if;
  -- 削除：つながっていた記録は外れ（下の記録のしかけが判定し直す）、例外も消える
  return null;
end;
$$;

-- ---- calendar_events：書く前 ----------------------------------------
create or replace function public.calendar_events_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count int;
  v_s     public.calendar_series;
begin
  if tg_op = 'INSERT' then
    select count(*) into v_count from public.calendar_events where user_id = new.user_id;
    if v_count >= 20000 then
      raise exception 'calendar_event_limit' using errcode = 'P0001';
    end if;
  elsif new.user_id <> old.user_id then
    raise exception 'calendar_owner_fixed' using errcode = 'P0001';
  end if;

  if new.series_id is not null then
    select * into v_s from public.calendar_series where id = new.series_id and user_id = new.user_id;
    if not found then
      raise exception 'calendar_series_not_found' using errcode = 'P0001';
    end if;
    -- 例外は、実際にある回に対してだけ作れる（元の日付を変えるときも同じ）
    if tg_op = 'INSERT' or new.series_id is distinct from old.series_id
       or new.occurrence_date is distinct from old.occurrence_date then
      if not public.calendar_series_matches(v_s.starts_on, v_s.until_on, v_s.weekdays, new.occurrence_date) then
        raise exception 'calendar_occurrence_not_found' using errcode = 'P0001';
      end if;
    end if;
    if new.cancelled then
      new.kind := null; new.title := null; new.memo := null; new.all_day := null;
      new.starts_at := null; new.ends_at := null; new.start_date := null; new.end_date := null;
    else
      new.kind := v_s.kind;   -- 種類は繰り返しと同じ
    end if;
  end if;

  if not new.cancelled then
    if (new.all_day and (new.start_date < date '2000-01-01' or new.end_date > date '2100-12-31'))
       or (not new.all_day and (new.starts_at < timestamptz '2000-01-01 00:00+00'
                                or new.ends_at > timestamptz '2101-01-01 00:00+00')) then
      raise exception 'calendar_time_out_of_range' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

-- ---- calendar_events：書いた後（変更前と変更後の日付で判定し直す） ---
create or replace function public.calendar_events_after_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_dates date[] := '{}';
  v_user  uuid;
begin
  if coalesce(current_setting('gymcal.calendar_refreshing', true), '') = 'on' then
    return null;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    v_dates := v_dates || public.calendar_event_dates(old);
    v_user := old.user_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_dates := v_dates || public.calendar_event_dates(new);
    v_user := new.user_id;
  end if;
  perform public.calendar_refresh(v_user, v_dates);
  return null;
end;
$$;

-- ---- workout_sessions：書く前（つながりの確かめ） -----------------------
create or replace function public.workout_sessions_calendar_check()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_same_link boolean;
begin
  if new.calendar_series_id is null then
    new.calendar_occurrence_date := null;
  end if;
  -- 自分でつないだ予定が消えた（つながりが空になった）→「外した」扱い。別の予定に自動でつながない
  if new.calendar_link_mode = 'manual'
     and new.calendar_event_id is null and new.calendar_series_id is null then
    new.calendar_link_mode := 'off';
  end if;

  -- 自動のつなぎの中から（確かめ済み）
  if coalesce(current_setting('gymcal.calendar_refreshing', true), '') = 'on' then
    return new;
  end if;
  if new.calendar_event_id is null and new.calendar_series_id is null then
    return new;
  end if;

  v_same_link := tg_op = 'UPDATE'
    and new.calendar_event_id is not distinct from old.calendar_event_id
    and new.calendar_series_id is not distinct from old.calendar_series_id
    and new.calendar_occurrence_date is not distinct from old.calendar_occurrence_date;

  if v_same_link then
    if new.started_at = old.started_at then
      return new;
    end if;
    -- 記録の日時を直した：合わなくなったつながりは静かに外す（保存は止めない）
    if not public.calendar_link_target_valid(new.user_id, new.calendar_event_id, new.calendar_series_id,
             new.calendar_occurrence_date, public.calendar_local_date(new.user_id, new.started_at)) then
      new.calendar_event_id := null;
      new.calendar_series_id := null;
      new.calendar_occurrence_date := null;
      if new.calendar_link_mode = 'manual' then
        new.calendar_link_mode := 'off';
      end if;
    end if;
    return new;
  end if;

  -- つながりを新しく入れる・変える：正しい予定でなければ止める
  if not public.calendar_link_target_valid(new.user_id, new.calendar_event_id, new.calendar_series_id,
           new.calendar_occurrence_date, public.calendar_local_date(new.user_id, new.started_at)) then
    raise exception 'calendar_link_invalid' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ---- workout_sessions：書いた後（変更前と変更後の日付で判定し直す） ---
create or replace function public.workout_sessions_calendar_after()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if coalesce(current_setting('gymcal.calendar_refreshing', true), '') = 'on' then
    return null;
  end if;
  if tg_op = 'INSERT' then
    if new.location = 'gym' or new.calendar_event_id is not null or new.calendar_series_id is not null then
      perform public.calendar_refresh(new.user_id,
        array[public.calendar_local_date(new.user_id, new.started_at)]);
    end if;
  elsif tg_op = 'UPDATE' then
    if (new.started_at, new.location, new.calendar_link_mode,
        new.calendar_event_id, new.calendar_series_id, new.calendar_occurrence_date)
       is distinct from
       (old.started_at, old.location, old.calendar_link_mode,
        old.calendar_event_id, old.calendar_series_id, old.calendar_occurrence_date) then
      perform public.calendar_refresh(new.user_id,
        array[public.calendar_local_date(old.user_id, old.started_at),
              public.calendar_local_date(new.user_id, new.started_at)]);
    end if;
  else
    if old.location = 'gym' or old.calendar_event_id is not null or old.calendar_series_id is not null then
      perform public.calendar_refresh(old.user_id,
        array[public.calendar_local_date(old.user_id, old.started_at)]);
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists calendar_series_before_write on public.calendar_series;
create trigger calendar_series_before_write before insert or update on public.calendar_series
  for each row execute function public.calendar_series_before_write();
drop trigger if exists calendar_series_after_write on public.calendar_series;
create trigger calendar_series_after_write after insert or update or delete on public.calendar_series
  for each row execute function public.calendar_series_after_write();
drop trigger if exists set_updated_at on public.calendar_series;
create trigger set_updated_at before update on public.calendar_series
  for each row execute function public.set_updated_at();

drop trigger if exists calendar_events_before_write on public.calendar_events;
create trigger calendar_events_before_write before insert or update on public.calendar_events
  for each row execute function public.calendar_events_before_write();
drop trigger if exists calendar_events_after_write on public.calendar_events;
create trigger calendar_events_after_write after insert or update or delete on public.calendar_events
  for each row execute function public.calendar_events_after_write();
drop trigger if exists set_updated_at on public.calendar_events;
create trigger set_updated_at before update on public.calendar_events
  for each row execute function public.set_updated_at();

drop trigger if exists workout_sessions_calendar_check on public.workout_sessions;
create trigger workout_sessions_calendar_check before insert or update on public.workout_sessions
  for each row execute function public.workout_sessions_calendar_check();
drop trigger if exists workout_sessions_calendar_after on public.workout_sessions;
create trigger workout_sessions_calendar_after after insert or update or delete on public.workout_sessions
  for each row execute function public.workout_sessions_calendar_after();


-- =====================================================================
-- 9. 画面から呼ぶ関数
-- =====================================================================

-- ---- 表示：期間の予定（最大100日）と状態 ------------------------------
--   status：gym の予定だけ。done（記録とつながっている）／ skipped（終わる日の翌日を過ぎた）／ planned
create or replace function public.calendar_items(p_from date, p_to date)
returns table (
  source            text,
  event_id          uuid,
  series_id         uuid,
  occurrence_date   date,
  is_override       boolean,
  kind              text,
  title             text,
  memo              text,
  all_day           boolean,
  starts_at         timestamptz,
  ends_at           timestamptz,
  start_date        date,
  end_date          date,
  linked_session_id uuid,
  link_mode         text,
  status            text
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_today date;
begin
  if v_uid is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 100 then
    raise exception 'calendar_range_invalid' using errcode = 'P0001';
  end if;
  v_today := (now() at time zone public.calendar_user_tz(v_uid))::date;

  return query
  select o.source, o.event_id, o.series_id, o.occurrence_date, o.is_override,
         o.kind, o.title, o.memo, o.all_day, o.starts_at, o.ends_at, o.start_date, o.end_date,
         w.id, w.calendar_link_mode,
         case when o.kind <> 'gym' then null
              when w.id is not null then 'done'
              when v_today > o.end_date then 'skipped'
              else 'planned' end
  from public.calendar_occurrences_for(v_uid, p_from, p_to) o
  left join public.workout_sessions w
    on w.user_id = v_uid
   and ((o.source = 'single' and w.calendar_event_id = o.event_id)
     or (o.source = 'series' and w.calendar_series_id = o.series_id
         and w.calendar_occurrence_date = o.occurrence_date))
  order by o.all_day desc, coalesce(o.starts_at, (o.start_date::timestamp at time zone 'UTC')), o.title;
end;
$$;

-- ---- 手でつなぐ（同じ日のジム予定。日をまたぐ予定は翌日側の記録も可。自宅の記録も可） ----
--   自動でつながっていた予定なら、その記録から外してこちらにつなぐ（手動が優先）
--   ほかの記録が手でつないでいる予定なら calendar_target_taken
create or replace function public.link_workout_session(
  p_session_id uuid, p_event_id uuid, p_series_id uuid, p_occurrence_date date)
returns public.workout_sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_w    public.workout_sessions;
  v_h    public.workout_sessions;
  v_day  date;
  v_prev text;
begin
  if v_uid is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('gymcal.calendar:' || v_uid::text, 0));

  select * into v_w from public.workout_sessions where id = p_session_id for update;
  if not found then
    raise exception 'session_not_found' using errcode = 'P0001';
  end if;
  v_day := public.calendar_local_date(v_w.user_id, v_w.started_at);
  if not public.calendar_link_target_valid(v_w.user_id, p_event_id, p_series_id, p_occurrence_date, v_day) then
    raise exception 'calendar_link_invalid' using errcode = 'P0001';
  end if;

  select * into v_h from public.workout_sessions h
  where h.user_id = v_w.user_id and h.id <> v_w.id
    and ((p_event_id is not null and h.calendar_event_id = p_event_id)
      or (p_series_id is not null and h.calendar_series_id = p_series_id
          and h.calendar_occurrence_date = p_occurrence_date))
  for update;
  if found then
    if v_h.calendar_link_mode = 'manual' then
      raise exception 'calendar_target_taken' using errcode = 'P0001';
    end if;
    v_prev := coalesce(current_setting('gymcal.calendar_refreshing', true), '');
    perform set_config('gymcal.calendar_refreshing', 'on', true);
    update public.workout_sessions
       set calendar_event_id = null, calendar_series_id = null, calendar_occurrence_date = null
     where id = v_h.id;
    perform set_config('gymcal.calendar_refreshing', v_prev, true);
  end if;

  update public.workout_sessions
     set calendar_event_id = p_event_id,
         calendar_series_id = p_series_id,
         calendar_occurrence_date = case when p_series_id is null then null else p_occurrence_date end,
         calendar_link_mode = 'manual'
   where id = v_w.id
  returning * into v_w;

  if v_h.id is not null then
    -- 外された記録は、ほかの予定と自動でつながるか判定し直す
    perform public.calendar_refresh(v_h.user_id,
      array[public.calendar_local_date(v_h.user_id, v_h.started_at)]);
  end if;
  select * into v_w from public.workout_sessions where id = p_session_id;
  return v_w;
end;
$$;

-- ---- 手で外す（このあと自動ではつながない） ----------------------------
create or replace function public.unlink_workout_session(p_session_id uuid)
returns public.workout_sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_w public.workout_sessions;
begin
  if auth.uid() is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  update public.workout_sessions
     set calendar_event_id = null, calendar_series_id = null, calendar_occurrence_date = null,
         calendar_link_mode = 'off'
   where id = p_session_id
  returning * into v_w;
  if not found then
    raise exception 'session_not_found' using errcode = 'P0001';
  end if;
  return v_w;
end;
$$;

-- ---- 自動に戻す（本人が選んだときだけ） --------------------------------
create or replace function public.reset_workout_session_link(p_session_id uuid)
returns public.workout_sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_w public.workout_sessions;
begin
  if auth.uid() is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  update public.workout_sessions
     set calendar_event_id = null, calendar_series_id = null, calendar_occurrence_date = null,
         calendar_link_mode = 'auto'
   where id = p_session_id
  returning * into v_w;
  if not found then
    raise exception 'session_not_found' using errcode = 'P0001';
  end if;
  select * into v_w from public.workout_sessions where id = p_session_id;
  return v_w;
end;
$$;

-- ---- 繰り返しの「以降すべて」を変更 -------------------------------------
--   p_from より前の回は元の決まりのまま（過去の予定・完了・未実施は残る）
--   p_from 以降：
--     * 例外（この回だけ変更・削除）は、新しい決まりにも同じ日の回があれば新しい決まりへ引き継ぐ
--       新しい決まりにない日の「削除」は消す、「変更」は元の決まりの例外のまま残す（その日に表示される）
--     * 記録とのつながりは、新しい決まりにも同じ日の回があれば引き継ぐ。
--       なくなった回のつながりは外れる（自分でつないだものは「外した」になる）
--   p_from が最初の回以前なら、決まりそのものを直す（＝すべて）
--   同じ p_new_id で送り直しても1回だけ
create or replace function public.calendar_split_series(
  p_series_id        uuid,
  p_from             date,
  p_new_id           uuid,
  p_title            text,
  p_memo             text,
  p_all_day          boolean,
  p_weekdays         smallint[],
  p_start_local_time time,
  p_duration_min     integer,
  p_until_on         date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_s     public.calendar_series;
  v_n     public.calendar_series;
  v_prev  text;
  v_dates date[];
begin
  if v_uid is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  if p_new_id is null or p_from is null then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.calendar_series where id = p_new_id) then
    return p_new_id;   -- 送り直し
  end if;
  perform pg_advisory_xact_lock(hashtextextended('gymcal.calendar:' || v_uid::text, 0));

  select * into v_s from public.calendar_series where id = p_series_id for update;
  if not found then
    raise exception 'calendar_series_not_found' using errcode = 'P0001';
  end if;
  if v_s.until_on is not null and p_from > v_s.until_on then
    raise exception 'calendar_occurrence_not_found' using errcode = 'P0001';
  end if;

  if p_from <= v_s.starts_on then
    update public.calendar_series
       set title = p_title, memo = p_memo, all_day = p_all_day, weekdays = p_weekdays,
           start_local_time = p_start_local_time, duration_min = p_duration_min,
           starts_on = p_from, until_on = p_until_on
     where id = v_s.id;
    return v_s.id;
  end if;

  v_prev := coalesce(current_setting('gymcal.calendar_refreshing', true), '');
  perform set_config('gymcal.calendar_refreshing', 'on', true);

  insert into public.calendar_series
    (id, user_id, kind, title, memo, all_day, weekdays, start_local_time, duration_min,
     starts_on, until_on, timezone)
  values
    (p_new_id, v_s.user_id, v_s.kind, p_title, p_memo, p_all_day, p_weekdays, p_start_local_time,
     p_duration_min, p_from, p_until_on, v_s.timezone)
  returning * into v_n;

  -- 判定し直す日付（引き継ぐ前につながっていた記録の日付）
  select coalesce(array_agg(public.calendar_local_date(w.user_id, w.started_at)), '{}') into v_dates
  from public.workout_sessions w
  where w.calendar_series_id = v_s.id and w.calendar_occurrence_date >= p_from;

  -- 例外の引き継ぎ
  update public.calendar_events x
     set series_id = v_n.id
   where x.series_id = v_s.id and x.occurrence_date >= p_from
     and public.calendar_series_matches(v_n.starts_on, v_n.until_on, v_n.weekdays, x.occurrence_date);
  delete from public.calendar_events x
   where x.series_id = v_s.id and x.occurrence_date >= p_from and x.cancelled;

  -- つながりの引き継ぎ（新しい決まりにも同じ日の回があるもの）
  update public.workout_sessions w
     set calendar_series_id = v_n.id
   where w.calendar_series_id = v_s.id and w.calendar_occurrence_date >= p_from
     and (exists (select 1 from public.calendar_events x
                  where x.series_id = v_n.id and x.occurrence_date = w.calendar_occurrence_date)
          or public.calendar_series_matches(v_n.starts_on, v_n.until_on, v_n.weekdays,
                                            w.calendar_occurrence_date));

  update public.calendar_series set until_on = p_from - 1 where id = v_s.id;

  perform set_config('gymcal.calendar_refreshing', v_prev, true);

  -- 判定し直す：つながっていた記録の日付＋新しい決まりの期間
  perform public.calendar_refresh(v_s.user_id, v_dates);
  perform public.calendar_refresh_range(v_s.user_id, p_from, p_until_on, v_n.id);
  return v_n.id;
end;
$$;

-- ---- 繰り返しの「以降すべて」を削除 -------------------------------------
--   p_from より前の回は残る（過去の予定・完了・未実施は残る）
--   p_from が最初の回以前なら、繰り返しそのものを消す（過去の分も消える。画面で確かめてから呼ぶ）
--   記録は消さない。つながりだけ外れる
create or replace function public.calendar_end_series(p_series_id uuid, p_from date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_s     public.calendar_series;
  v_prev  text;
  v_dates date[];
begin
  if v_uid is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  if p_from is null then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('gymcal.calendar:' || v_uid::text, 0));

  select * into v_s from public.calendar_series where id = p_series_id for update;
  if not found then
    return;   -- もうない（送り直し）
  end if;

  if p_from <= v_s.starts_on then
    delete from public.calendar_series where id = v_s.id;
    return;
  end if;

  select coalesce(array_agg(public.calendar_local_date(w.user_id, w.started_at)), '{}') into v_dates
  from public.workout_sessions w
  where w.calendar_series_id = v_s.id and w.calendar_occurrence_date >= p_from;

  v_prev := coalesce(current_setting('gymcal.calendar_refreshing', true), '');
  perform set_config('gymcal.calendar_refreshing', 'on', true);
  delete from public.calendar_events where series_id = v_s.id and occurrence_date >= p_from;
  update public.calendar_series
     set until_on = least(coalesce(until_on, p_from - 1), p_from - 1)
   where id = v_s.id;
  perform set_config('gymcal.calendar_refreshing', v_prev, true);

  perform public.calendar_refresh(v_s.user_id, v_dates);
end;
$$;


-- =====================================================================
-- 10. RLS（自分の行だけ。ログインしていない人は表そのものを使えない）
-- =====================================================================
alter table public.calendar_series enable row level security;
alter table public.calendar_events enable row level security;

revoke all on public.calendar_series, public.calendar_events from anon;
grant select, insert, update, delete on public.calendar_series, public.calendar_events to authenticated;

drop policy if exists "calendar_series: 自分を見る" on public.calendar_series;
create policy "calendar_series: 自分を見る" on public.calendar_series
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "calendar_series: 自分の分を足す" on public.calendar_series;
create policy "calendar_series: 自分の分を足す" on public.calendar_series
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "calendar_series: 自分を直す" on public.calendar_series;
create policy "calendar_series: 自分を直す" on public.calendar_series
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "calendar_series: 自分を消す" on public.calendar_series;
create policy "calendar_series: 自分を消す" on public.calendar_series
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "calendar_events: 自分を見る" on public.calendar_events;
create policy "calendar_events: 自分を見る" on public.calendar_events
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "calendar_events: 自分の分を足す" on public.calendar_events;
create policy "calendar_events: 自分の分を足す" on public.calendar_events
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "calendar_events: 自分を直す" on public.calendar_events;
create policy "calendar_events: 自分を直す" on public.calendar_events
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "calendar_events: 自分を消す" on public.calendar_events;
create policy "calendar_events: 自分を消す" on public.calendar_events
  for delete to authenticated using (user_id = (select auth.uid()));


-- =====================================================================
-- 11. 関数を使える人
--    しかけ用の関数は誰も直接呼べない。中で使う道具は自分の分しか扱えない（RLS）。
-- =====================================================================
revoke all on function public.calendar_series_before_write()   from public, anon, authenticated;
revoke all on function public.calendar_series_after_write()    from public, anon, authenticated;
revoke all on function public.calendar_events_before_write()   from public, anon, authenticated;
revoke all on function public.calendar_events_after_write()    from public, anon, authenticated;
revoke all on function public.workout_sessions_calendar_check() from public, anon, authenticated;
revoke all on function public.workout_sessions_calendar_after() from public, anon, authenticated;

revoke all on function public.calendar_user_tz(uuid)                                   from public, anon;
revoke all on function public.calendar_local_date(uuid, timestamptz)                   from public, anon;
revoke all on function public.calendar_series_matches(date, date, smallint[], date)    from public, anon;
revoke all on function public.calendar_occurrences_for(uuid, date, date)               from public, anon;
revoke all on function public.calendar_link_target_valid(uuid, uuid, uuid, date, date) from public, anon;
revoke all on function public.calendar_refresh(uuid, date[])                           from public, anon;
revoke all on function public.calendar_refresh_range(uuid, date, date, uuid)           from public, anon;
revoke all on function public.calendar_event_dates(public.calendar_events)             from public, anon;
revoke all on function public.calendar_items(date, date)                               from public, anon;
revoke all on function public.link_workout_session(uuid, uuid, uuid, date)             from public, anon;
revoke all on function public.unlink_workout_session(uuid)                             from public, anon;
revoke all on function public.reset_workout_session_link(uuid)                         from public, anon;
revoke all on function public.calendar_split_series(uuid, date, uuid, text, text, boolean, smallint[], time, integer, date) from public, anon;
revoke all on function public.calendar_end_series(uuid, date)                          from public, anon;

grant execute on function public.calendar_user_tz(uuid)                                   to authenticated;
grant execute on function public.calendar_local_date(uuid, timestamptz)                   to authenticated;
grant execute on function public.calendar_series_matches(date, date, smallint[], date)    to authenticated;
grant execute on function public.calendar_occurrences_for(uuid, date, date)               to authenticated;
grant execute on function public.calendar_link_target_valid(uuid, uuid, uuid, date, date) to authenticated;
grant execute on function public.calendar_refresh(uuid, date[])                           to authenticated;
grant execute on function public.calendar_refresh_range(uuid, date, date, uuid)           to authenticated;
grant execute on function public.calendar_event_dates(public.calendar_events)             to authenticated;
grant execute on function public.calendar_items(date, date)                               to authenticated;
grant execute on function public.link_workout_session(uuid, uuid, uuid, date)             to authenticated;
grant execute on function public.unlink_workout_session(uuid)                             to authenticated;
grant execute on function public.reset_workout_session_link(uuid)                         to authenticated;
grant execute on function public.calendar_split_series(uuid, date, uuid, text, text, boolean, smallint[], time, integer, date) to authenticated;
grant execute on function public.calendar_end_series(uuid, date)                          to authenticated;


-- =====================================================================
-- 12. 最後の確かめ（合わなければ全部取り消し）
-- =====================================================================
do $$
declare
  v_bad int;
begin
  select count(*) into v_bad from public.workout_sessions
  where calendar_link_mode not in ('auto', 'manual', 'off');
  if v_bad > 0 then
    raise exception 'check failed: link_mode';
  end if;
  if (select count(*) from pg_policies
      where schemaname = 'public' and tablename in ('calendar_series', 'calendar_events')) <> 8 then
    raise exception 'check failed: policies';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.calendar_series'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.calendar_events'::regclass) then
    raise exception 'check failed: rls';
  end if;
end;
$$;

commit;
