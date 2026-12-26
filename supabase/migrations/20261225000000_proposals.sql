-- =====================================================================
-- フェーズ3 手順3-4-②：提案の「登録」（2026-12-25）
--
-- 1. 表 proposals：カレンダーの予定1つにつき、登録したメニュー（種目・重さ・回数・セット・理由）を1つ持つ
--      * 予定のメモは、本人が自由に書けるように空けておく（メニューはメモに入れない）
--      * 予定を消すと、メニューも一緒に消える。予定を動かしても、メニューは付いたまま
--      * 自分の分だけ見える・足せる・消せる（RLS）。直すことはできない（直すのは登録の前だけ）
-- 2. 関数 register_proposal：ジムの予定とメニューを1回でまとめて作る（片方だけ残ることがない）
--      * 同じ番号で何回送っても予定は1つ（連打・送り直し）→ already
--      * 登録の直前に、いまの予定と確かめ直す。時間が重なる予定か、同じ日の別のジムの予定があれば、
--        何も作らずに overlap とその予定を返す（本人が「このまま登録」を選んだときだけ作る）
--      * もう過ぎた時刻なら proposal_past
--
-- 今ある表とデータは変えない。security invoker（RLS がそのまま効く＝自分のものだけ）
-- 2回実行しても壊れない。全体を1つのまとまりで実行する。
-- 元に戻すとき：supabase/rollback/20261225000000_proposals_down.sql
-- =====================================================================
begin;

create table if not exists public.proposals (
  calendar_event_id uuid primary key,
  user_id           uuid not null default auth.uid()
                    references auth.users (id) on delete cascade,
  menu              jsonb not null,
  created_at        timestamptz not null default now(),

  -- 「予定の番号＋持ち主」でつなぐ＝他人の予定には付けられない
  foreign key (calendar_event_id, user_id)
    references public.calendar_events (id, user_id) on delete cascade,
  check (jsonb_typeof(menu) = 'object' and octet_length(menu::text) <= 100000)
);
create index if not exists proposals_user_idx on public.proposals (user_id);

alter table public.proposals enable row level security;
revoke all on public.proposals from anon, authenticated;
grant select, insert, delete on public.proposals to authenticated;

drop policy if exists "proposals: 自分を見る" on public.proposals;
create policy "proposals: 自分を見る" on public.proposals
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "proposals: 自分の分を足す" on public.proposals;
create policy "proposals: 自分の分を足す" on public.proposals
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "proposals: 自分を消す" on public.proposals;
create policy "proposals: 自分を消す" on public.proposals
  for delete to authenticated using (user_id = (select auth.uid()));


create or replace function public.register_proposal(
  p_event_id      uuid,         -- 画面で先に作った番号
  p_title         text,
  p_starts_at     timestamptz,
  p_ends_at       timestamptz,
  p_menu          jsonb,
  p_allow_overlap boolean default false)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_day       date;
  v_end_day   date;
  v_conflicts jsonb;
begin
  if v_uid is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  if p_event_id is null or p_title is null or p_menu is null
     or p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'bad_input' using errcode = 'P0001';
  end if;
  -- 同じ人のカレンダー操作は1つずつ（ほかのカレンダーの関数と同じ鍵）
  perform pg_advisory_xact_lock(hashtextextended('gymcal.calendar:' || v_uid::text, 0));

  if exists (select 1 from public.proposals where calendar_event_id = p_event_id and user_id = v_uid) then
    return jsonb_build_object('status', 'already');
  end if;
  if p_starts_at <= now() then
    raise exception 'proposal_past' using errcode = 'P0001';
  end if;

  if not coalesce(p_allow_overlap, false) then
    v_day     := public.calendar_local_date(v_uid, p_starts_at);
    v_end_day := public.calendar_local_date(v_uid, p_ends_at - interval '1 microsecond');
    select jsonb_agg(jsonb_build_object(
             'kind', o.kind, 'title', o.title, 'all_day', o.all_day, 'starts_at', o.starts_at, 'ends_at', o.ends_at,
             'start_date', o.start_date, 'end_date', o.end_date) order by o.start_date, o.starts_at nulls first)
      into v_conflicts
      from public.calendar_occurrences_for(v_uid, v_day, v_end_day) o
     where (o.all_day and o.start_date <= v_end_day and o.end_date >= v_day)
        or (not o.all_day and o.starts_at < p_ends_at and o.ends_at > p_starts_at)   -- ちょうど続くだけなら重なりではない
        or (o.kind = 'gym' and o.start_date = v_day);
    if v_conflicts is not null then
      return jsonb_build_object('status', 'overlap', 'conflicts', v_conflicts);
    end if;
  end if;

  insert into public.calendar_events (id, kind, title, all_day, starts_at, ends_at)
  values (p_event_id, 'gym', p_title, false, p_starts_at, p_ends_at);
  insert into public.proposals (calendar_event_id, menu) values (p_event_id, p_menu);
  return jsonb_build_object('status', 'registered');
end;
$$;

revoke all on function public.register_proposal(uuid, text, timestamptz, timestamptz, jsonb, boolean) from public, anon;
grant execute on function public.register_proposal(uuid, text, timestamptz, timestamptz, jsonb, boolean) to authenticated;

commit;
