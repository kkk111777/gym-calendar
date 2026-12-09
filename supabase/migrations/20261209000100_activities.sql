-- =====================================================================
-- フェーズ1 手順9-5：運動記録（表 activities を使う）
--
-- 1. 種類を「標準の札（activity_code）」で持つ
--      * 標準16種＋other（自由入力）。決めた札以外は入らない（表記ゆれ防止・将来の種類別の集計のため）
--      * 日本語の表示名は画面側（src/lib/activity/types.ts）で付ける
-- 2. 列 kind（自由な文字）の名前を custom_name に変える
--      * 自由入力（other）のときだけ入る。前後の空白（全角も）を取って保存。1〜50文字
--      * 自由入力が標準の名前と同じ（前後の空白・英字の大文字小文字は無視）なら、標準の札にする
--        （標準のグループが優先。似た名前は変えない）
-- 3. 列 custom_group：自由入力のグループ（有酸素・スポーツ・柔軟・その他）。選ばなければ「その他」
-- 4. 未来の日付は入れられない（その人の時間帯での今日で判定。2000年より前も不可）
-- 5. 関数 save_activity：画面が先に作った番号で保存する。同じ番号で何回送っても1件のまま
--    （連打や送り直しで二重にならない。わざと同じ運動を2回記録するときは別の番号なので2件になる）
--
-- 分（1〜600）・きつさ（1〜3、必須）・RLS（自分の行だけ）は手順6のまま。
-- 前からある行は消さない（自由入力＝other・グループ「その他」として残す）。
-- このファイルは2回実行しても壊れない。全体を1つのまとまりで実行する。
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1〜3. 列
-- ---------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'activities' and column_name = 'kind'
  ) then
    alter table public.activities rename column kind to custom_name;
  end if;
end;
$$;

alter table public.activities alter column custom_name drop not null;
alter table public.activities drop constraint if exists activities_kind_check;
alter table public.activities add column if not exists activity_code text;
alter table public.activities add column if not exists custom_group text;

-- 前からある行：自由入力として残す（名前の前後の空白だけ取る）
update public.activities
set activity_code = 'other',
    custom_name   = regexp_replace(custom_name, '^[\s　]+|[\s　]+$', '', 'g'),
    custom_group  = 'other'
where activity_code is null;

alter table public.activities alter column activity_code set not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'activities_code_check' and conrelid = 'public.activities'::regclass) then
    alter table public.activities add constraint activities_code_check check (activity_code in (
      'walking', 'running', 'cycling', 'swimming',
      'treadmill', 'exercise_bike', 'gym_cardio_other',
      'futsal_soccer', 'tennis', 'basketball', 'badminton', 'baseball', 'volleyball',
      'stretching', 'yoga', 'pilates',
      'other'));
  end if;
  -- 自由入力のときだけ名前とグループがある
  if not exists (select 1 from pg_constraint where conname = 'activities_custom_name_check' and conrelid = 'public.activities'::regclass) then
    alter table public.activities add constraint activities_custom_name_check check (
      (activity_code = 'other') = (custom_name is not null)
      and (custom_name is null or char_length(custom_name) between 1 and 50));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'activities_custom_group_check' and conrelid = 'public.activities'::regclass) then
    alter table public.activities add constraint activities_custom_group_check check (
      (activity_code = 'other') = (custom_group is not null)
      and (custom_group is null or custom_group in ('aerobic', 'sports', 'flexibility', 'other')));
  end if;
end;
$$;

-- 一覧の並び（日付→登録した時刻の新しい順）
create index if not exists activities_user_done_created_idx
  on public.activities (user_id, done_on desc, created_at desc);


-- ---------------------------------------------------------------------
-- 標準の名前 → 札（画面の表示名と同じにすること。前後の空白・英字の大文字小文字は無視。似た名前は変えない）
-- ---------------------------------------------------------------------
create or replace function public.activity_code_for_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select v.code
  from (values
    ('walking', 'ウォーキング'), ('running', 'ランニング'), ('cycling', '自転車'), ('swimming', '水泳'),
    ('treadmill', 'トレッドミル'), ('exercise_bike', 'エアロバイク'), ('gym_cardio_other', 'その他の有酸素運動'),
    ('futsal_soccer', 'フットサル・サッカー'), ('tennis', 'テニス'), ('basketball', 'バスケットボール'),
    ('badminton', 'バドミントン'), ('baseball', '野球'), ('volleyball', 'バレーボール'),
    ('stretching', 'ストレッチ'), ('yoga', 'ヨガ'), ('pilates', 'ピラティス')
  ) as v(code, label)
  where lower(v.label) = lower(regexp_replace(coalesce(p_name, ''), '^[\s　]+|[\s　]+$', '', 'g'))
  limit 1;
$$;


-- ---------------------------------------------------------------------
-- 4. 保存の前に整える・たしかめる
-- ---------------------------------------------------------------------
create or replace function public.activities_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tz   text;
  v_code text;
begin
  if new.activity_code = 'other' then
    new.custom_name := nullif(regexp_replace(coalesce(new.custom_name, ''), '^[\s　]+|[\s　]+$', '', 'g'), '');
    if new.custom_name is null then
      raise exception 'custom_name_required' using errcode = '22023';
    end if;
    v_code := public.activity_code_for_name(new.custom_name);
    if v_code is not null then
      -- 標準の名前と同じ → 標準の種類として保存（標準のグループが優先）
      new.activity_code := v_code;
      new.custom_name   := null;
      new.custom_group  := null;
    else
      new.custom_group := coalesce(new.custom_group, 'other');
    end if;
  else
    -- 標準の種類には、自由入力の名前とグループを持たせない
    new.custom_name  := null;
    new.custom_group := null;
  end if;

  select p.timezone into v_tz from public.profiles p where p.id = new.user_id;
  if new.done_on > (now() at time zone coalesce(v_tz, 'Asia/Tokyo'))::date then
    raise exception 'future_date' using errcode = '22023';
  end if;
  if new.done_on < date '2000-01-01' then
    raise exception 'bad_date' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists activities_before_write on public.activities;
create trigger activities_before_write before insert or update on public.activities
  for each row execute function public.activities_before_write();

revoke all on function public.activities_before_write() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 5. save_activity：足す／直す（番号は画面が先に作る）
--   同じ番号の自分の記録があれば直す。なければその番号で足す。
--   戻り値：記録の番号
-- ---------------------------------------------------------------------
create or replace function public.save_activity(
  p_id           uuid,
  p_done_on      date,
  p_code         text,
  p_custom_name  text,
  p_custom_group text,
  p_minutes      integer,
  p_intensity    integer
)
returns uuid
language plpgsql
security invoker          -- 呼んだ人の権限で動く（RLS が効く）
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  if p_id is null or p_done_on is null or p_code is null or p_minutes is null or p_intensity is null then
    raise exception 'bad_input' using errcode = '22023';
  end if;

  update public.activities a set
    done_on = p_done_on, activity_code = p_code, custom_name = p_custom_name,
    custom_group = p_custom_group, minutes = p_minutes, intensity = p_intensity
  where a.id = p_id
  returning a.id into v_id;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.activities (id, done_on, activity_code, custom_name, custom_group, minutes, intensity)
  values (p_id, p_done_on, p_code, p_custom_name, p_custom_group, p_minutes, p_intensity)
  on conflict (id) do nothing            -- 同時に2回送られたとき
  returning id into v_id;
  if v_id is not null then
    return v_id;
  end if;

  -- 同時に送られた1回目が先に入った：同じ値で直す（他人の番号なら RLS で見えず、何も変わらない）
  update public.activities a set
    done_on = p_done_on, activity_code = p_code, custom_name = p_custom_name,
    custom_group = p_custom_group, minutes = p_minutes, intensity = p_intensity
  where a.id = p_id
  returning a.id into v_id;
  if v_id is null then
    raise exception 'bad_input' using errcode = '22023';
  end if;
  return v_id;
end;
$$;

revoke all on function public.save_activity(uuid, date, text, text, text, integer, integer) from public, anon;
grant execute on function public.save_activity(uuid, date, text, text, text, integer, integer) to authenticated;
grant execute on function public.activity_code_for_name(text) to authenticated;
revoke all on function public.activity_code_for_name(text) from public, anon;

commit;
