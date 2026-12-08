-- =====================================================================
-- フェーズ1 手順9-3：体重・体組成
--
-- 1. profiles（本人の設定）に 身長・生年月・性別 を足す（どれも空でよい）
-- 2. body_weights（1日1件の測定）に 測定時の身長・機器（メーカー・機種）を足す
--      * 測定時の身長を記録ごとに持つので、設定の身長を変えても過去のBMI・FFMIは変わらない
--      * 日付は「その人の時間帯での今日」より先は入れられない（2000年より前も不可）
-- 3. 新しい表 body_muscle_values（筋肉の指標）
--      * 1つの測定に、筋肉量kg・骨格筋率％・SMI を同時に持てる（同じ指標は1つまで）
--      * 筋肉量kgには、体組成計が出した判定（少ない・標準・多い・わからない）を任意でつけられる
--      * 持ち主は測定と同じ人だけ（番号と持ち主の組で親につなぐ）。測定を消すと一緒に消える
-- 4. 関数 save_body_record：同じ日の測定を「足す／直す」を1回で行う
--      * 送った項目だけ変える。送らなかった項目はそのまま
--      * 項目に null を送ったときだけ、その項目を消す（体重は消せない）
--
-- RLS：新しい表も「自分の行だけ 見る・足す・直す・消す」。ログインしていない人は何もできない。
-- 既存のデータは消さない・変えない（列を足すだけ。足した列はどれも空でよい）。
-- このファイルは2回実行しても壊れない。全体を1つのまとまりで実行する。
-- =====================================================================

begin;

-- =====================================================================
-- 1. profiles：身長・生年月・性別
-- =====================================================================
alter table public.profiles add column if not exists height_cm   numeric(4, 1);
alter table public.profiles add column if not exists birth_month date;   -- 生まれた年と月（日は1日にそろえる）
alter table public.profiles add column if not exists sex         text;   -- male／female／unspecified（答えない）。空＝未入力

alter table public.profiles drop constraint if exists profiles_height_cm_check;
alter table public.profiles add constraint profiles_height_cm_check
  check (height_cm between 100 and 250);
alter table public.profiles drop constraint if exists profiles_birth_month_check;
alter table public.profiles add constraint profiles_birth_month_check
  check (birth_month >= date '1900-01-01' and extract(day from birth_month) = 1);
alter table public.profiles drop constraint if exists profiles_sex_check;
alter table public.profiles add constraint profiles_sex_check
  check (sex in ('male', 'female', 'unspecified'));


-- =====================================================================
-- 2. body_weights：測定時の身長・機器
-- =====================================================================
alter table public.body_weights add column if not exists height_cm    numeric(4, 1);
alter table public.body_weights add column if not exists device_maker text;
alter table public.body_weights add column if not exists device_model text;

alter table public.body_weights drop constraint if exists body_weights_height_cm_check;
alter table public.body_weights add constraint body_weights_height_cm_check
  check (height_cm between 100 and 250);
alter table public.body_weights drop constraint if exists body_weights_device_maker_check;
alter table public.body_weights add constraint body_weights_device_maker_check
  check (device_maker in ('tanita', 'omron', 'inbody', 'panasonic', 'other'));
alter table public.body_weights drop constraint if exists body_weights_device_model_check;
alter table public.body_weights add constraint body_weights_device_model_check
  check (char_length(device_model) between 1 and 50);
alter table public.body_weights drop constraint if exists body_weights_measured_on_min_check;
alter table public.body_weights add constraint body_weights_measured_on_min_check
  check (measured_on >= date '2000-01-01');

-- 筋肉の表から「番号と持ち主の組」でつなぐための一意
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'body_weights_id_user_id_key' and conrelid = 'public.body_weights'::regclass
  ) then
    alter table public.body_weights add constraint body_weights_id_user_id_key unique (id, user_id);
  end if;
end;
$$;

-- 未来の日付を止める（その人の時間帯で数える。設定がなければ日本時間）
create or replace function public.body_weights_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tz text;
begin
  select p.timezone into v_tz from public.profiles p where p.id = new.user_id;
  if new.measured_on > (now() at time zone coalesce(v_tz, 'Asia/Tokyo'))::date then
    raise exception 'future_date' using errcode = '22023';
  end if;
  return new;
end;
$$;


-- =====================================================================
-- 3. body_muscle_values：筋肉の指標
-- =====================================================================
create table if not exists public.body_muscle_values (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid()
                 references auth.users (id) on delete cascade,
  body_weight_id uuid not null,
  -- muscle_mass_kg：筋肉量（kg）／skeletal_muscle_pct：骨格筋率（％）／smi：四肢の筋肉量÷身長²（kg/m²）
  kind           text not null
                 check (kind in ('muscle_mass_kg', 'skeletal_muscle_pct', 'smi')),
  value          numeric(5, 2) not null,
  -- 体組成計が出した判定：low 少ない／normal 標準／high 多い／unknown わからない（筋肉量kgのときだけ）
  scale_verdict  text check (scale_verdict in ('low', 'normal', 'high', 'unknown')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  -- 親（測定）と持ち主が同じことを、DBで保証する
  foreign key (body_weight_id, user_id)
    references public.body_weights (id, user_id) on delete cascade,
  -- 1つの測定に、同じ指標は1つまで
  unique (body_weight_id, kind),
  -- 指標ごとの入れられる範囲
  check (
       (kind = 'muscle_mass_kg'      and value between 5 and 150)
    or (kind = 'skeletal_muscle_pct' and value between 5 and 60)
    or (kind = 'smi'                 and value between 2 and 20)
  ),
  -- 体組成計の判定は、筋肉量kgのときだけ
  check (scale_verdict is null or kind = 'muscle_mass_kg')
);

create index if not exists body_muscle_values_user_idx on public.body_muscle_values (user_id);

-- 筋肉量kgは、その日の体重より軽いこと
--   体重と筋肉を同じ1回の保存で変えることがあるので、保存の最後（確定するとき）にたしかめる
create or replace function public.body_check_muscle_weight()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if tg_table_name = 'body_weights' then
    v_id := new.id;
  else
    v_id := new.body_weight_id;
  end if;
  if exists (
    select 1
    from public.body_muscle_values m
    join public.body_weights w on w.id = m.body_weight_id
    where m.body_weight_id = v_id and m.kind = 'muscle_mass_kg' and m.value >= w.weight_kg
  ) then
    raise exception 'muscle_over_weight' using errcode = '22023';
  end if;
  return null;
end;
$$;

drop trigger if exists body_weights_before_write on public.body_weights;
create trigger body_weights_before_write before insert or update on public.body_weights
  for each row execute function public.body_weights_before_write();

drop trigger if exists body_weights_muscle_check on public.body_weights;
create constraint trigger body_weights_muscle_check after insert or update on public.body_weights
  deferrable initially deferred
  for each row execute function public.body_check_muscle_weight();

drop trigger if exists body_muscle_values_weight_check on public.body_muscle_values;
create constraint trigger body_muscle_values_weight_check after insert or update on public.body_muscle_values
  deferrable initially deferred
  for each row execute function public.body_check_muscle_weight();

drop trigger if exists set_updated_at on public.body_muscle_values;
create trigger set_updated_at before update on public.body_muscle_values
  for each row execute function public.set_updated_at();

-- RLS：自分の行だけ
alter table public.body_muscle_values enable row level security;

drop policy if exists "body_muscle_values: 自分を見る" on public.body_muscle_values;
create policy "body_muscle_values: 自分を見る" on public.body_muscle_values
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "body_muscle_values: 自分の分を足す" on public.body_muscle_values;
create policy "body_muscle_values: 自分の分を足す" on public.body_muscle_values
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "body_muscle_values: 自分を直す" on public.body_muscle_values;
create policy "body_muscle_values: 自分を直す" on public.body_muscle_values
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "body_muscle_values: 自分を消す" on public.body_muscle_values;
create policy "body_muscle_values: 自分を消す" on public.body_muscle_values
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.body_muscle_values from anon;
grant select, insert, update, delete on public.body_muscle_values to authenticated;

revoke all on function public.body_weights_before_write()       from public, anon, authenticated;
revoke all on function public.body_check_muscle_weight()        from public, anon, authenticated;


-- =====================================================================
-- 4. save_body_record：その日の測定を足す／直す
--   p_measured_on  測定日（その人の時間帯での日付）
--   p_patch        変える項目だけを入れたもの。例：
--     {"weight_kg": 68.4, "body_fat_pct": null, "height_cm": 170,
--      "device_maker": "tanita", "device_model": "RD-917L",
--      "muscles": {"smi": {"value": 8.1}, "muscle_mass_kg": null}}
--     * 鍵がない項目：そのまま
--     * 値が null の項目：消す（weight_kg は消せない）
--     * muscles の中も同じ（指標ごと）
--   戻り値：測定の番号
-- =====================================================================
create or replace function public.save_body_record(p_measured_on date, p_patch jsonb)
returns uuid
language plpgsql
security invoker          -- 呼んだ人の権限で動く（RLS が効く）
set search_path = ''
as $$
declare
  v_id   uuid;
  v_kind text;
  v_m    jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  if p_measured_on is null or p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'bad_input' using errcode = '22023';
  end if;
  if p_patch ? 'weight_kg' and jsonb_typeof(p_patch -> 'weight_kg') = 'null' then
    raise exception 'weight_required' using errcode = '22023';
  end if;
  if p_patch ? 'muscles' and jsonb_typeof(p_patch -> 'muscles') <> 'object' then
    raise exception 'bad_input' using errcode = '22023';
  end if;

  select w.id into v_id
  from public.body_weights w
  where w.user_id = (select auth.uid()) and w.measured_on = p_measured_on
  for update;

  if v_id is null then
    -- 新しい日：体重が必要
    if not (p_patch ? 'weight_kg') then
      raise exception 'weight_required' using errcode = '22023';
    end if;
    insert into public.body_weights (measured_on, weight_kg, body_fat_pct, height_cm, device_maker, device_model)
    values (
      p_measured_on,
      (p_patch ->> 'weight_kg')::numeric,
      (p_patch ->> 'body_fat_pct')::numeric,
      (p_patch ->> 'height_cm')::numeric,
      p_patch ->> 'device_maker',
      p_patch ->> 'device_model'
    )
    on conflict (user_id, measured_on) do nothing   -- 同時に2回送られたとき
    returning id into v_id;
    if v_id is null then
      select w.id into v_id from public.body_weights w
      where w.user_id = (select auth.uid()) and w.measured_on = p_measured_on
      for update;
    end if;
  end if;

  -- 送られた項目だけ直す（新しく作った直後でも同じ値になるだけ）
  update public.body_weights w set
    weight_kg    = case when p_patch ? 'weight_kg'    then (p_patch ->> 'weight_kg')::numeric    else w.weight_kg end,
    body_fat_pct = case when p_patch ? 'body_fat_pct' then (p_patch ->> 'body_fat_pct')::numeric else w.body_fat_pct end,
    height_cm    = case when p_patch ? 'height_cm'    then (p_patch ->> 'height_cm')::numeric    else w.height_cm end,
    device_maker = case when p_patch ? 'device_maker' then p_patch ->> 'device_maker'            else w.device_maker end,
    device_model = case when p_patch ? 'device_model' then p_patch ->> 'device_model'            else w.device_model end
  where w.id = v_id;

  if p_patch ? 'muscles' then
    for v_kind, v_m in select key, value from jsonb_each(p_patch -> 'muscles') loop
      if v_kind not in ('muscle_mass_kg', 'skeletal_muscle_pct', 'smi') then
        raise exception 'bad_input' using errcode = '22023';
      end if;
      if jsonb_typeof(v_m) = 'null' then
        delete from public.body_muscle_values m where m.body_weight_id = v_id and m.kind = v_kind;
      elsif jsonb_typeof(v_m) = 'object' and jsonb_typeof(v_m -> 'value') = 'number' then
        insert into public.body_muscle_values (body_weight_id, kind, value, scale_verdict)
        values (v_id, v_kind, (v_m ->> 'value')::numeric, v_m ->> 'scale_verdict')
        on conflict (body_weight_id, kind) do update
          set value = excluded.value, scale_verdict = excluded.scale_verdict;
      else
        raise exception 'bad_input' using errcode = '22023';
      end if;
    end loop;
  end if;

  return v_id;
end;
$$;

revoke all on function public.save_body_record(date, jsonb) from public, anon;
grant execute on function public.save_body_record(date, jsonb) to authenticated;

commit;
