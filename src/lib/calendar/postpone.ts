// 前倒し・延期：別の日のジム予定を、記録の日に動かしてつなぐ（2026-12-20 本人決定、12-21 前倒しの名前も）。DB への読み書き
//
// * 候補は記録の日の前後20日（前の日の予定＝延期、後の日の予定＝前倒し）
// * 押されたときに、候補のままか（つながっていない・前後20日・自分の予定）をサーバーで確かめ直す
// * 予定を動かす（時刻・長さはそのまま、日付だけ。繰り返しは「この予定のみ」）＋ 記録とつなぐ（自分でつないだ）を、
//   DB の関数 calendar_postpone_link の1回で行う。途中で失敗すれば両方とも取り消される（片方だけ残らない。2026-12-21）
// * 元に戻す：つなぎ方を前に戻す ＋ 予定を元の日時に戻す を、calendar_undo_postpone の1回で行う（同じく全部か何もしないか）
// * 動かしたあと、ほかの予定と重なれば知らせる（ドラッグと同じ。動かした予定そのものは数えない）
// * 記録の中身（日時・種目・セット）は変えない
import type { SupabaseClient } from "@supabase/supabase-js";
import { toLocalInputs } from "../records/time.ts";
import { postponeCandidate, type Result } from "./link-store.ts";
import type { LinkState, LinkUndo, PlanKey } from "./links.ts";
import { overlapsAfterMove, prepareMoveThis, type PlanTarget, type UndoToken } from "./plans.ts";

export type PostponeUndo = { link: LinkUndo; move: UndoToken };

export type PostponeDone = { undo: PostponeUndo; title: string; fromDate: string; toDate: string; conflicts: string[] };

const CODES = [
  "already_linked",
  "postpone_unavailable",
  "changed_elsewhere",
  "calendar_link_invalid",
  "calendar_target_taken",
  "calendar_event_limit",
  "calendar_occurrence_not_found",
  "calendar_time_out_of_range",
  "session_not_found",
  "not_found",
  "not_logged_in",
  "bad_input",
];

function codeOf(error: { code?: string; message?: string }): string {
  const m = error.message ?? "";
  for (const c of CODES) if (m.includes(c)) return c;
  if (error.code === "23505") return "postpone_unavailable"; // 同時に操作して、先にほかでつながった
  return "save_failed";
}

export async function postponeAndLink(
  client: SupabaseClient,
  sessionId: string,
  key: PlanKey,
  newId: string,
  timeZone: string,
  today: string,
): Promise<Result<PostponeDone>> {
  const c = await postponeCandidate(client, sessionId, key, timeZone);
  if (!c.ok) return c;
  const plan = c.data.choice.plan;
  const target: PlanTarget = key.eventId
    ? { source: "single", eventId: key.eventId }
    : { source: "series", seriesId: key.seriesId as string, occurrenceDate: key.occurrenceDate as string, eventId: null };
  const time = toLocalInputs(plan.startsAt, timeZone).time;

  // 動かした先の日時と、元に戻すための形を計算（読むだけ）
  const prep = await prepareMoveThis(client, target, c.data.day, time, timeZone);
  if (!prep.ok) return prep;
  const next = prep.data.next;
  if (next.all_day || !next.starts_at || !next.ends_at) return { ok: false, code: "postpone_unavailable" };

  // 動かす＋つなぐ（1回で。だめなら何も変わらない）
  const r = await client.rpc("calendar_postpone_link", {
    p_session_id: sessionId,
    p_event_id: key.eventId,
    p_series_id: key.seriesId,
    p_occurrence_date: key.seriesId ? key.occurrenceDate : null,
    p_new_id: newId,
    p_starts_at: next.starts_at,
    p_ends_at: next.ends_at,
  });
  if (r.error) return { ok: false, code: codeOf(r.error) };

  const before: LinkState = c.data.session.link;
  const after: LinkState = {
    mode: "manual",
    eventId: key.eventId,
    seriesId: key.seriesId,
    occurrenceDate: key.seriesId ? key.occurrenceDate : null,
  };

  // 重なり：ドラッグと同じ調べ方（動かした回だけを候補にし、その回自身は除く）。調べられなくても止めない
  const ov = await overlapsAfterMove(client, target, "this", prep.data.undo, timeZone, today);
  return {
    ok: true,
    data: {
      undo: { link: { sessionId, before, after }, move: prep.data.undo },
      title: plan.title,
      fromDate: plan.startDate,
      toDate: c.data.day,
      conflicts: ov.map((x) => x.label),
    },
  };
}

export async function undoPostpone(client: SupabaseClient, token: PostponeUndo): Promise<Result<null>> {
  const { link, move } = token;
  if (link.before.mode === "manual") return { ok: false, code: "bad_input" }; // 延期は、つながっていない記録からだけ
  const r = await client.rpc("calendar_undo_postpone", {
    p_session_id: link.sessionId,
    p_before_mode: link.before.mode,
    p_event_id: link.after.eventId,
    p_series_id: link.after.seriesId,
    p_occurrence_date: link.after.occurrenceDate,
    p_prev: move.type === "event" ? move.prev : null,
    p_snapshot: move.type === "series" ? move.snapshot : null,
  });
  if (r.error) return { ok: false, code: codeOf(r.error) };
  return { ok: true, data: null };
}
