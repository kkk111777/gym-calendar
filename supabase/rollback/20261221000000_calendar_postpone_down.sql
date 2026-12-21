-- 20261221000000_calendar_postpone.sql を元に戻す（関数を2つ消すだけ。表とデータは変わらない）
-- これを流したあとは、アプリを 2026-12-21 より前の版（予定を動かす・つなぐを別々に送る形）に戻すこと
drop function if exists public.calendar_postpone_link(uuid, uuid, uuid, date, uuid, timestamptz, timestamptz);
drop function if exists public.calendar_undo_postpone(uuid, text, uuid, uuid, date, jsonb, jsonb);
