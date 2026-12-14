-- =====================================================================
-- 種目の追加（A-①）：種目の表を広げる
--
-- 足すこと・変えること（過去の記録は消さない・変えない）
--   1. 名前の「重複チェック用の形」（name_key）
--      * 全角と半角、英字の大文字と小文字、ひらがなとカタカナを同じとみなす
--      * 空白と「・」「-」などのつなぎ記号は無視する（長音「ー」は残す）
--      * 一意の決まりを「名前＋器具」から「重複チェック用の名前＋器具」に変える
--   2. 記録方法（record_type）
--        weight_reps   重量＋回数
--        reps_only     回数のみ（自重など）
--        time_only     時間のみ（プランクなど）
--        assisted_reps 補助重量＋回数（アシスト懸垂など）
--      入れなければ器具で決まる：自重→回数のみ、それ以外→重量＋回数
--   3. 部位（body_part）。自分の種目は、部位から4つの筋群を自動で決める
--   4. 別名（search_aliases。共通の種目だけ。検索と重複チェックに使う）
--   5. 「主に使う筋群」を「ちょうど1つ」から「0か1つ」にする（腹筋など）
--   6. 自分の種目の決まり
--      * 名前の前後の空白を取る。空の名前は入れられない
--      * 共通の種目と同じ名前（別名も）・同じ器具では作れない
--      * 1人1000個まで（しまった種目も数える）
--   7. exercise_preferences に「自分だけの記録方法」を足す
--
-- このファイルは2回実行しても壊れない。全体を1つのまとまりで実行する。
-- 次に 20261214000100_more_exercises.sql → 20261214000200_flexible_sets.sql の順で実行する。
-- =====================================================================

begin;

-- =====================================================================
-- 1. 名前を「重複チェック用の形」にする関数
-- =====================================================================
create or replace function public.exercise_name_key(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
    translate(
      lower(normalize(coalesce(p_name, ''), NFKC)),
      'ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをんゔゕゖ',   -- ひらがな
      'ァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲンヴヵヶ'    -- 同じ音のカタカナ
    ),
    '[[:space:]　・‐‑‒–—―−_-]', '', 'g'
  );
$$;


-- =====================================================================
-- 2. 列を足す
-- =====================================================================
alter table public.exercises add column if not exists record_type    text;
alter table public.exercises add column if not exists body_part      text;
alter table public.exercises add column if not exists search_aliases text[] not null default '{}';
alter table public.exercises add column if not exists name_key       text;
alter table public.exercises add column if not exists alias_keys     text[] not null default '{}';

-- 今ある種目の記録方法：器具で決める（自重→回数のみ）
update public.exercises
set record_type = case when equipment = 'bodyweight' then 'reps_only' else 'weight_reps' end
where record_type is null;

alter table public.exercises alter column record_type set not null;

alter table public.exercises drop constraint if exists exercises_record_type_check;
alter table public.exercises add constraint exercises_record_type_check
  check (record_type in ('weight_reps', 'reps_only', 'time_only', 'assisted_reps'));

alter table public.exercises drop constraint if exists exercises_body_part_check;
alter table public.exercises add constraint exercises_body_part_check
  check (body_part is null or body_part in (
    'chest', 'shoulders', 'triceps', 'back', 'biceps', 'rear_delts',
    'quads', 'adductors', 'glutes', 'hamstrings', 'calves', 'lower_back', 'abs', 'other'
  ));

alter table public.exercises drop constraint if exists exercises_search_aliases_check;
alter table public.exercises add constraint exercises_search_aliases_check
  check (cardinality(search_aliases) <= 20);


-- =====================================================================
-- 3. 主に使う筋群は「0か1つ」（腹筋・体幹は4つのどれにも入らない）
-- =====================================================================
alter table public.exercises drop constraint if exists exercises_main_group_check;
do $$
declare
  c record;
begin
  -- 前の「ちょうど1つ」の決まり（4つの筋群の列を使う決まり）を探して消す
  for c in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.exercises'::regclass
      and con.contype = 'c'
      and cardinality(con.conkey) = 4
  loop
    execute format('alter table public.exercises drop constraint %I', c.conname);
  end loop;
end;
$$;
alter table public.exercises add constraint exercises_main_group_check
  check ((push = 1)::int + (pull = 1)::int + (legs_front = 1)::int + (posterior = 1)::int <= 1);


-- =====================================================================
-- 4. 書くときのしかけ（前からある「刻み」「器具を変えられない」に足す）
-- =====================================================================
create or replace function public.exercises_before_write()
returns trigger
language plpgsql
security definer          -- 数や共通の種目を、見える範囲に関係なく確かめるため
set search_path = ''
as $$
begin
  -- 名前：前後の空白（全角も）を取る
  new.name := regexp_replace(coalesce(new.name, ''), '^[[:space:]　]+|[[:space:]　]+$', '', 'g');
  new.name_key := public.exercise_name_key(new.name);
  if new.name = '' or new.name_key = '' then
    raise exception 'empty_name' using errcode = 'check_violation';
  end if;

  -- 記録方法が空なら、器具で決める
  if new.record_type is null then
    new.record_type := case when new.equipment = 'bodyweight' then 'reps_only' else 'weight_reps' end;
  end if;

  -- 刻みが空なら、器具ごとの初期値
  if new.weight_step_kg is null then
    new.weight_step_kg := public.default_weight_step(new.equipment);
  end if;

  if new.created_by is not null then
    -- 自分の種目に別名は持たせない（検索の別名は共通の種目だけ）
    new.search_aliases := '{}';

    -- 自分の種目：部位から4つの筋群を決める（部位が入っているとき）
    if new.body_part is not null
       and (tg_op = 'INSERT' or new.body_part is distinct from old.body_part) then
      new.push       := case when new.body_part in ('chest', 'shoulders', 'triceps') then 1 else 0 end;
      new.pull       := case when new.body_part in ('back', 'biceps', 'rear_delts') then 1 else 0 end;
      new.legs_front := case when new.body_part = 'quads' then 1
                             when new.body_part = 'adductors' then 0.5 else 0 end;
      new.posterior  := case when new.body_part in ('glutes', 'hamstrings', 'calves', 'lower_back') then 1 else 0 end;
    end if;

    -- 1人1000個まで（しまった種目も数える）
    if tg_op = 'INSERT'
       and (select count(*) from public.exercises e where e.created_by = new.created_by) >= 1000 then
      raise exception 'too_many_exercises' using errcode = 'check_violation';
    end if;

    -- 共通の種目と同じ名前（別名も）・同じ器具は作れない
    if (tg_op = 'INSERT' or new.name_key is distinct from old.name_key or new.equipment is distinct from old.equipment)
       and exists (
         select 1 from public.exercises c
         where c.created_by is null
           and c.equipment = new.equipment
           and (c.name_key = new.name_key or new.name_key = any (c.alias_keys))
       ) then
      raise exception 'duplicate_common' using errcode = 'check_violation';
    end if;
  end if;

  -- 別名の重複チェック用の形（空・名前と同じものは入れない）
  new.alias_keys := coalesce(
    (select array_agg(distinct k order by k)
     from (select public.exercise_name_key(a) as k from unnest(new.search_aliases) as a) x
     where k <> '' and k <> new.name_key),
    '{}'
  );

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

-- 今ある種目の name_key・alias_keys を作る（上のしかけを通す）
update public.exercises set name = name;

alter table public.exercises alter column name_key set not null;


-- =====================================================================
-- 5. 同じ種目の決まりを「重複チェック用の名前＋器具」にする
--    （しまった種目も数に入る。しまった種目と同じものは「戻す」で使う）
-- =====================================================================
drop index if exists public.exercises_common_name_equipment_key;
drop index if exists public.exercises_own_name_equipment_key;
create unique index if not exists exercises_common_key_equipment_key
  on public.exercises (name_key, equipment) where created_by is null;
create unique index if not exists exercises_own_key_equipment_key
  on public.exercises (created_by, name_key, equipment) where created_by is not null;


-- =====================================================================
-- 6. exercise_preferences：自分だけの記録方法（空＝種目の記録方法を使う）
-- =====================================================================
alter table public.exercise_preferences add column if not exists record_type text;
alter table public.exercise_preferences drop constraint if exists exercise_preferences_record_type_check;
alter table public.exercise_preferences add constraint exercise_preferences_record_type_check
  check (record_type is null or record_type in ('weight_reps', 'reps_only', 'time_only', 'assisted_reps'));


-- =====================================================================
-- しかけは、アプリから直接呼べないようにする
-- =====================================================================
revoke all on function public.exercises_before_write() from public, anon, authenticated;
revoke all on function public.exercise_name_key(text)  from public, anon;
grant execute on function public.exercise_name_key(text) to authenticated;

commit;
