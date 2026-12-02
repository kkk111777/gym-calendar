-- =====================================================================
-- フェーズ1 手順8-1：種目の「器具」と、自分だけの刻み
--
-- 変えること
--   1. exercises
--      * 「自重かどうか」「ダンベルを使うか」の2列をやめ、「使う器具」1列にする
--      * 同じ名前でも器具がちがえば別の種目（例：スクワット／バーベルとスクワット／自重）
--      * 刻みを入れなかったときは、器具ごとの初期値を自動で入れる
--      * 「しまう」（archived_at）を足す。記録で使った種目は消せないので、代わりにしまう
--      * 記録がある種目は、器具を変えられない（過去の数字の意味が変わるため）
--   2. exercise_preferences（新しい表）
--      * 共通の種目でも、自分だけの刻みを持てる（画面はフェーズ3）
--   3. user_settings
--      * 「自宅にダンベルがあるか（はい／いいえ）」を「自宅にある器具の一覧」にする
--
-- 記録する重さの意味（器具ごと）
--   barbell       バーベル     バーも含めた合計
--   dumbbell      ダンベル     ダンベル1個の重さ（片手分）
--   smith_machine スミスマシン 付けたプレートの合計（バーの重さは入れない）
--   machine       マシン       機械の目盛りの数字
--   cable         ケーブル     機械の目盛りの数字
--   bodyweight    自重         足した重り（0＝体だけ）
--   other         その他       ケトルベル・チューブなど
--
-- このファイルは2回実行しても壊れない（すでに変えてあれば何もしない）。
-- 全体を1つのまとまりで実行する。途中でエラーが出たら、何も変わらない。
-- =====================================================================

begin;

-- =====================================================================
-- 1. exercises
-- =====================================================================

-- 1-1. 「使う器具」の列を足す
alter table public.exercises add column if not exists equipment text;

-- 1-2. もし古い2列が残っていれば、その中身から器具を決めてから消す
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'exercises' and column_name = 'uses_dumbbell'
  ) then
    execute $q$
      update public.exercises
      set equipment = case
        when uses_dumbbell then 'dumbbell'
        when is_bodyweight then 'bodyweight'
        else 'other'
      end
      where equipment is null
    $q$;
  end if;
end;
$$;

alter table public.exercises drop column if exists is_bodyweight;
alter table public.exercises drop column if exists uses_dumbbell;

-- 1-3. 器具は必ず入れる。決まった7つのどれか
alter table public.exercises alter column equipment set not null;
alter table public.exercises drop constraint if exists exercises_equipment_check;
alter table public.exercises add constraint exercises_equipment_check
  check (equipment in ('barbell', 'dumbbell', 'smith_machine', 'machine', 'cable', 'bodyweight', 'other'));

-- 1-4. しまった日時（空＝使っている）
alter table public.exercises add column if not exists archived_at timestamptz;

-- 1-5. 同じ名前の決まりを「名前＋器具」にする
drop index if exists public.exercises_common_name_key;
drop index if exists public.exercises_own_name_key;
create unique index if not exists exercises_common_name_equipment_key
  on public.exercises (name, equipment) where created_by is null;
create unique index if not exists exercises_own_name_equipment_key
  on public.exercises (created_by, name, equipment) where created_by is not null;

-- 1-6. 刻みを入れなかったら、器具ごとの初期値を入れる（下のしかけで）
alter table public.exercises alter column weight_step_kg drop default;

create or replace function public.default_weight_step(p_equipment text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case p_equipment
    when 'dumbbell' then 1.0
    when 'other'    then 1.0
    else 2.5      -- バーベル・スミスマシン・マシン・ケーブル・自重（足す重り）
  end;
$$;

create or replace function public.exercises_before_write()
returns trigger
language plpgsql
security definer          -- 記録があるかを、見える範囲に関係なく確かめるため
set search_path = ''
as $$
begin
  -- 刻みが空なら、器具ごとの初期値
  if new.weight_step_kg is null then
    new.weight_step_kg := public.default_weight_step(new.equipment);
  end if;

  -- 記録がある種目は、器具を変えられない
  if tg_op = 'UPDATE'
     and new.equipment is distinct from old.equipment
     and exists (select 1 from public.workout_sets s where s.exercise_id = old.id) then
    raise exception '記録がある種目は、器具を変えられません'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists exercises_before_write on public.exercises;
create trigger exercises_before_write
  before insert or update on public.exercises
  for each row execute function public.exercises_before_write();


-- =====================================================================
-- 2. exercise_preferences（自分だけの刻み。1人・1種目に1行）
-- =====================================================================
create table if not exists public.exercise_preferences (
  user_id         uuid not null default auth.uid()
                  references auth.users (id) on delete cascade,
  exercise_id     uuid not null
                  references public.exercises (id) on delete cascade,  -- 自分の種目を消したら一緒に消える
  weight_step_kg  numeric(4, 2) not null
                  check (weight_step_kg > 0 and weight_step_kg <= 20),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  primary key (user_id, exercise_id)
);

create index if not exists exercise_preferences_exercise_idx
  on public.exercise_preferences (exercise_id);

drop trigger if exists set_updated_at on public.exercise_preferences;
create trigger set_updated_at before update on public.exercise_preferences
  for each row execute function public.set_updated_at();

alter table public.exercise_preferences enable row level security;
revoke all on public.exercise_preferences from anon;

drop policy if exists "exercise_preferences: 自分を見る" on public.exercise_preferences;
create policy "exercise_preferences: 自分を見る" on public.exercise_preferences
  for select to authenticated
  using (user_id = (select auth.uid()));

-- 足す・直すときは、種目が「共通」か「自分の種目」であること
drop policy if exists "exercise_preferences: 自分の分を足す" on public.exercise_preferences;
create policy "exercise_preferences: 自分の分を足す" on public.exercise_preferences
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.exercises e
      where e.id = exercise_id
        and (e.created_by is null or e.created_by = (select auth.uid()))
    )
  );

drop policy if exists "exercise_preferences: 自分を直す" on public.exercise_preferences;
create policy "exercise_preferences: 自分を直す" on public.exercise_preferences
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.exercises e
      where e.id = exercise_id
        and (e.created_by is null or e.created_by = (select auth.uid()))
    )
  );

drop policy if exists "exercise_preferences: 自分を消す" on public.exercise_preferences;
create policy "exercise_preferences: 自分を消す" on public.exercise_preferences
  for delete to authenticated
  using (user_id = (select auth.uid()));


-- =====================================================================
-- 3. user_settings：自宅にある器具の一覧
--    空＝自宅・両方だが器具なし、null＝ジムだけの人（聞いていない）。
--    今の初回設定で聞くのはダンベルだけ。あとで選べる器具を増やせる。
-- =====================================================================
alter table public.user_settings add column if not exists home_equipment text[];

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'user_settings' and column_name = 'home_dumbbells'
  ) then
    execute $q$
      update public.user_settings
      set home_equipment = case
        when home_dumbbells then array['dumbbell']
        when not home_dumbbells then array[]::text[]
        else null
      end
    $q$;
  end if;
end;
$$;

-- 古い列を消す（この列を使っていた決まりも一緒に消える）
alter table public.user_settings drop column if exists home_dumbbells;

-- 器具の一覧は、自宅・両方の人だけが持つ
alter table public.user_settings drop constraint if exists user_settings_home_equipment_check;
alter table public.user_settings add constraint user_settings_home_equipment_check
  check ((location = 'gym') = (home_equipment is null));

-- 入れられるのは決まった器具だけ（自重は器具がいらないので入れない）
alter table public.user_settings drop constraint if exists user_settings_home_equipment_values_check;
alter table public.user_settings add constraint user_settings_home_equipment_values_check
  check (home_equipment <@ array['barbell', 'dumbbell', 'smith_machine', 'machine', 'cable', 'other']::text[]);


-- =====================================================================
-- しかけは、アプリから直接呼べないようにする
-- =====================================================================
revoke all on function public.exercises_before_write()   from public, anon, authenticated;
revoke all on function public.default_weight_step(text)  from public, anon;

commit;
