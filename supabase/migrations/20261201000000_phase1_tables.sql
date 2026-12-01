-- =====================================================================
-- フェーズ1 手順6：記録を入れる表と、守りの設定（RLS）
--
-- 作る表：profiles, user_settings, exercises, workout_sessions,
--         workout_sets, condition_logs, body_weights, activities
--
-- 決まりごと
--   * このファイルは一度Supabaseで実行したら直さない。
--     表を変えるときは、新しい日時のファイルを supabase/migrations/ に足す。
--   * 日時（timestamptz）は世界共通の時刻で保存し、画面で日本時間などに直す。
--     日付だけの列（date）は、そのユーザーの時間帯での日付を入れる。
--   * 日付をまたぐトレーニングは、始めた日の1回として数える（アプリ側）。
--   * 番号（id）はアプリ側で先に作って送る。送り直しても同じ番号なので
--     二重にできない（id の default は、アプリが送らなかったときの予備）。
--
-- 全体を1つのまとまり（トランザクション）で実行する。
-- 途中でエラーが出たら、何も作られずに元のまま。
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 共通の部品：直した日時（updated_at）を自動で今の時刻にする
-- ---------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;


-- =====================================================================
-- 1. profiles（ユーザー1人に1行）
--    メール登録が終わった瞬間に、下のしかけで自動で作られる。
-- =====================================================================
create table public.profiles (
  id                uuid primary key
                    references auth.users (id) on delete cascade,  -- 退会したら消える
  display_name      text check (char_length(display_name) between 1 and 50),
  timezone          text not null default 'Asia/Tokyo'
                    check (char_length(timezone) between 1 and 64),
  terms_accepted_at timestamptz,                                   -- 規約はフェーズ5
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);


-- =====================================================================
-- 2. user_settings（ユーザー1人に1行）
--    初回設定の5つの質問に答えて保存したときに作る。
--    行がない人＝初回設定がまだの人。
-- =====================================================================
create table public.user_settings (
  user_id         uuid primary key default auth.uid()
                  references auth.users (id) on delete cascade,
  -- 質問1 目的：筋肉を大きく／力を強く／やせたい／体力をつけたい／運動不足を解消
  goal            text not null
                  check (goal in ('hypertrophy', 'strength', 'fat_loss', 'fitness', 'activity')),
  -- 質問2 経験：初めて／1年未満／1年以上
  experience      text not null
                  check (experience in ('none', 'under_1y', 'over_1y')),
  -- 質問3 1回の時間（分）
  session_minutes smallint not null
                  check (session_minutes in (45, 60, 90)),
  -- 質問4 週の回数（4 は「週4回以上」）
  weekly_sessions smallint not null
                  check (weekly_sessions between 1 and 4),
  -- 質問5 場所：ジム／自宅／両方
  location        text not null
                  check (location in ('gym', 'home', 'both')),
  -- 自宅・両方の人だけに聞く「自宅にダンベルはありますか？」
  home_dumbbells  boolean,
  -- コース：初心者コース／目標回数コース（目標回数コースだけ週の目標 1〜7回）
  course          text not null default 'beginner'
                  check (course in ('beginner', 'target')),
  weekly_target   smallint check (weekly_target between 1 and 7),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  -- ダンベルの答えは、自宅・両方の人だけが持つ
  check ((location = 'gym') = (home_dumbbells is null)),
  -- 週の目標は、目標回数コースの人だけが持つ
  check ((course = 'target') = (weekly_target is not null))
);


-- =====================================================================
-- 3. exercises（種目1つに1行）
--    created_by が空＝共通の37種目（手順8で管理者が入れる）。
--    created_by が入っている＝その人が自分で足した種目。
--    4つの筋群への寄与は v1.8 4.1 と同じ（主＝1、補助＝0.5、なし＝0）。
-- =====================================================================
create table public.exercises (
  id              uuid primary key default gen_random_uuid(),
  created_by      uuid references auth.users (id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 50),
  push            numeric(2, 1) not null default 0 check (push       in (0, 0.5, 1)), -- 押す（胸・肩・三頭）
  pull            numeric(2, 1) not null default 0 check (pull       in (0, 0.5, 1)), -- 引く（背中・二頭）
  legs_front      numeric(2, 1) not null default 0 check (legs_front in (0, 0.5, 1)), -- 脚の前
  posterior       numeric(2, 1) not null default 0 check (posterior  in (0, 0.5, 1)), -- 体の背面
  is_bodyweight   boolean not null default false,          -- 自重の種目か
  uses_dumbbell   boolean not null default false,          -- ダンベルを使うか（自宅で出すかの判断）
  weight_step_kg  numeric(4, 2) not null default 2.5
                  check (weight_step_kg > 0 and weight_step_kg <= 20),
  for_gym         boolean not null default true,           -- ジムでできる
  for_home        boolean not null default false,          -- 自宅でできる
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  -- 主に使う筋群（1）はちょうど1つ（v1.8：主の筋群は必ず1つ選ぶ）
  check ((push = 1)::int + (pull = 1)::int + (legs_front = 1)::int + (posterior = 1)::int = 1),
  -- ジムか自宅の少なくとも一方でできる
  check (for_gym or for_home)
);

-- 同じ名前の種目は、共通の中で1つ、自分の中で1つだけ
create unique index exercises_common_name_key
  on public.exercises (name) where created_by is null;
create unique index exercises_own_name_key
  on public.exercises (created_by, name) where created_by is not null;


-- =====================================================================
-- 4. workout_sessions（トレーニング1回に1行）
--    最初のセットを保存したときにアプリが自動で作る。
-- =====================================================================
create table public.workout_sessions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid()
                    references auth.users (id) on delete cascade,
  started_at        timestamptz not null default now(),
  ended_at          timestamptz,
  location          text not null check (location in ('gym', 'home')),
  calendar_event_id uuid,   -- 予定とのつながり。予定の表はフェーズ2で作り、そのときにつなぐ
  memo              text check (char_length(memo) <= 500),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  check (ended_at is null or ended_at >= started_at),
  -- 「番号＋持ち主」の組み合わせでつなぐための印（セット・体調の表が使う）
  unique (id, user_id)
);

-- 自分のトレーニングを新しい順に出す
create index workout_sessions_user_started_idx
  on public.workout_sessions (user_id, started_at desc);


-- =====================================================================
-- 5. workout_sets（1セットに1行）
-- =====================================================================
create table public.workout_sets (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid()
               references auth.users (id) on delete cascade,
  session_id   uuid not null,
  exercise_id  uuid not null
               references public.exercises (id),  -- 記録で使っている種目は消せない
  set_number   smallint not null check (set_number between 1 and 50),
  weight_kg    numeric(5, 2) not null check (weight_kg between 0 and 500), -- 0 は自重
  reps         smallint not null check (reps between 1 and 100),
  rir          smallint check (rir between 0 and 4),   -- 4 は「4以上」、空は「不明」
  is_unusual   boolean not null default false,          -- いつもと違う
  est_1rm_kg   numeric(6, 2) check (est_1rm_kg >= 0),   -- 推定1RM（計算はフェーズ3）
  judgement    text check (char_length(judgement) <= 50), -- 判定（フェーズ3）
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  -- トレーニングと「番号＋持ち主」でつなぐ。
  -- → 他人のトレーニングにセットを入れられない（足すときも直すときも）。
  -- → トレーニングを消すと、そのセットも消える。
  foreign key (session_id, user_id)
    references public.workout_sessions (id, user_id) on delete cascade,

  -- 1回のトレーニングで、同じ種目の同じセット番号は1つだけ
  unique (session_id, exercise_id, set_number)
);

-- 「前回の値」を出す（自分の・この種目の・新しい順）
create index workout_sets_user_exercise_idx
  on public.workout_sets (user_id, exercise_id, created_at desc);
-- 種目を消すときに、使われていないかを速く確かめる
create index workout_sets_exercise_idx
  on public.workout_sets (exercise_id);


-- =====================================================================
-- 6. condition_logs（体調の入力1回に1行）
--    v1.8：睡眠は0.5時間刻み、疲労感・筋肉痛は1〜5。
-- =====================================================================
create table public.condition_logs (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid()
               references auth.users (id) on delete cascade,
  logged_at    timestamptz not null default now(),
  kind         text not null check (kind in ('post_workout', 'day_before')), -- ジムの後／前日
  session_id   uuid,  -- ジムの後のとき、どのトレーニングの後か
  sleep_hours  numeric(3, 1)
               check (sleep_hours between 0 and 24 and sleep_hours * 2 = trunc(sleep_hours * 2)),
  fatigue      smallint check (fatigue  between 1 and 5),
  soreness     smallint check (soreness between 1 and 5),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  -- トレーニングと「番号＋持ち主」でつなぐ（他人のトレーニングにはつなげない）。
  -- トレーニングを消しても体調の記録は残し、つながりだけ空にする。
  foreign key (session_id, user_id)
    references public.workout_sessions (id, user_id) on delete set null (session_id),

  -- 前日の記録はトレーニングにつながない
  check (kind = 'post_workout' or session_id is null),
  -- 何か1つは入っている
  check (sleep_hours is not null or fatigue is not null or soreness is not null),
  -- 1回のトレーニングにつく「ジムの後」の記録は1つだけ
  unique (session_id)
);

create index condition_logs_user_logged_idx
  on public.condition_logs (user_id, logged_at desc);


-- =====================================================================
-- 7. body_weights（体重：1日1件。同じ日にもう一度入れたら上書き）
--    測った日だけ保存する（前回値のコピーはしない）。
-- =====================================================================
create table public.body_weights (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid()
                references auth.users (id) on delete cascade,
  measured_on   date not null,   -- その人の時間帯での日付
  weight_kg     numeric(5, 2) not null check (weight_kg between 20 and 300),
  body_fat_pct  numeric(4, 1) check (body_fat_pct between 1 and 75), -- 空でもよい
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  -- 1日1件（日付順に出すときの索引も兼ねる）
  unique (user_id, measured_on)
);


-- =====================================================================
-- 8. activities（そのほかの運動1回に1行）
--    v1.8：種類、時間（分）、きつさ1〜3。
-- =====================================================================
create table public.activities (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid()
              references auth.users (id) on delete cascade,
  done_on     date not null,   -- その人の時間帯での日付
  kind        text not null check (char_length(kind) between 1 and 50),
  minutes     smallint not null check (minutes between 1 and 600),
  intensity   smallint not null check (intensity between 1 and 3),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index activities_user_done_idx
  on public.activities (user_id, done_on desc);


-- =====================================================================
-- updated_at の自動更新を、8つの表すべてに付ける
-- =====================================================================
create trigger set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.user_settings
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.exercises
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.workout_sessions
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.workout_sets
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.condition_logs
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.body_weights
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.activities
  for each row execute function public.set_updated_at();


-- =====================================================================
-- メール登録が終わったら、profiles を自動で1行作るしかけ
-- =====================================================================
create function public.handle_new_user()
returns trigger
language plpgsql
security definer          -- 本人には profiles を足す権限がないので、このしかけだけが作る
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

-- このしかけは、だれもアプリから直接呼べないようにする
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.set_updated_at()  from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- すでに登録してある人（テスト用アカウント）の分も作っておく
insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;


-- =====================================================================
-- 守りの設定（RLS）
--   * 8つの表すべてで RLS を有効にする。
--   * ログインしていない人（anon）は、どの表も何もできない。
--   * ルールは「見る・足す・直す・消す」ごとに書く。
--   * (select auth.uid()) は「今ログインしている人の番号」。
-- =====================================================================
alter table public.profiles         enable row level security;
alter table public.user_settings    enable row level security;
alter table public.exercises        enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.workout_sets     enable row level security;
alter table public.condition_logs   enable row level security;
alter table public.body_weights     enable row level security;
alter table public.activities       enable row level security;

-- ログインしていない人の権限を、表そのものからも外す（二重の守り）
revoke all on public.profiles, public.user_settings, public.exercises,
              public.workout_sessions, public.workout_sets, public.condition_logs,
              public.body_weights, public.activities
  from anon;

-- profiles は「足す・消す」を本人にさせない（作るのは登録時のしかけ、消えるのは退会時）
revoke insert, delete on public.profiles from authenticated;
-- user_settings は「消す」を本人にさせない（退会時に消える）
revoke delete on public.user_settings from authenticated;


-- ---- profiles：見る・直すは自分だけ ---------------------------------
create policy "profiles: 自分を見る" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy "profiles: 自分を直す" on public.profiles
  for update to authenticated
  using      (id = (select auth.uid()))
  with check (id = (select auth.uid()));


-- ---- user_settings：見る・足す・直すは自分だけ ----------------------
create policy "user_settings: 自分を見る" on public.user_settings
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "user_settings: 自分の分を足す" on public.user_settings
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "user_settings: 自分を直す" on public.user_settings
  for update to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));


-- ---- exercises：共通は見るだけ、自分の種目は全部できる ---------------
create policy "exercises: 共通と自分の種目を見る" on public.exercises
  for select to authenticated
  using (created_by is null or created_by = (select auth.uid()));

-- 足せるのは「作った人＝自分」の種目だけ（共通の種目は作れない）
create policy "exercises: 自分の種目を足す" on public.exercises
  for insert to authenticated
  with check (created_by = (select auth.uid()));

-- 直せるのは自分の種目だけ。直したあとも自分の種目のまま（共通に変えられない）
create policy "exercises: 自分の種目を直す" on public.exercises
  for update to authenticated
  using      (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));

create policy "exercises: 自分の種目を消す" on public.exercises
  for delete to authenticated
  using (created_by = (select auth.uid()));


-- ---- workout_sessions：自分の行だけ ---------------------------------
create policy "workout_sessions: 自分を見る" on public.workout_sessions
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "workout_sessions: 自分の分を足す" on public.workout_sessions
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "workout_sessions: 自分を直す" on public.workout_sessions
  for update to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "workout_sessions: 自分を消す" on public.workout_sessions
  for delete to authenticated
  using (user_id = (select auth.uid()));


-- ---- workout_sets：自分の行だけ＋使える種目だけ ----------------------
-- トレーニングが自分のものかは、上の「番号＋持ち主」のつながりで確かめている。
-- 種目は「共通」か「自分の種目」だけ（他人の種目は使えない）。
create policy "workout_sets: 自分を見る" on public.workout_sets
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "workout_sets: 自分の分を足す" on public.workout_sets
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.exercises e
      where e.id = exercise_id
        and (e.created_by is null or e.created_by = (select auth.uid()))
    )
  );

create policy "workout_sets: 自分を直す" on public.workout_sets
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

create policy "workout_sets: 自分を消す" on public.workout_sets
  for delete to authenticated
  using (user_id = (select auth.uid()));


-- ---- condition_logs / body_weights / activities：自分の行だけ ---------
-- （condition_logs のトレーニングが自分のものかは「番号＋持ち主」のつながりで確かめている）
create policy "condition_logs: 自分を見る" on public.condition_logs
  for select to authenticated using (user_id = (select auth.uid()));
create policy "condition_logs: 自分の分を足す" on public.condition_logs
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "condition_logs: 自分を直す" on public.condition_logs
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "condition_logs: 自分を消す" on public.condition_logs
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "body_weights: 自分を見る" on public.body_weights
  for select to authenticated using (user_id = (select auth.uid()));
create policy "body_weights: 自分の分を足す" on public.body_weights
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "body_weights: 自分を直す" on public.body_weights
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "body_weights: 自分を消す" on public.body_weights
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "activities: 自分を見る" on public.activities
  for select to authenticated using (user_id = (select auth.uid()));
create policy "activities: 自分の分を足す" on public.activities
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "activities: 自分を直す" on public.activities
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "activities: 自分を消す" on public.activities
  for delete to authenticated using (user_id = (select auth.uid()));

commit;
