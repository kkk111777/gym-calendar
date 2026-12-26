// カレンダーの読み込み（フェーズ2 手順2-2）：見ている期間の予定・筋トレ・運動記録をまとめて読む
//   * 誰のものかは画面から送らない。DB がログイン中の人を使う（RLS と calendar_items）。
//   * 予定は DB の関数 calendar_items（1回100日まで。繰り返しはその期間だけ広げ、状態も計算する）
//   * 筋トレは、その人の時間帯で期間内に始めたもの＋予定につながっている期間外のもの
//   * 運動記録は日付だけなので、日付で期間を区切る
import type { SupabaseClient } from "@supabase/supabase-js";
import { fromLocalInputs } from "../records/time.ts";
import { addDays, buildEntries, type ActivityRow, type CalendarRow, type Entry, type SessionRow } from "./entries.ts";
import { INTENSITY, activityName, type ActivityCode } from "../activity/types.ts";

export type Result<T> = { ok: true; data: T } | { ok: false; code: string };

const SESSION_COLUMNS = "id, started_at, ended_at, location, calendar_link_mode, workout_sets(exercise_id, created_at, exercises(name))";

export function toRow(r: Record<string, unknown>): CalendarRow {
  return {
    source: r.source as CalendarRow["source"],
    eventId: (r.event_id as string | null) ?? null,
    seriesId: (r.series_id as string | null) ?? null,
    occurrenceDate: (r.occurrence_date as string | null) ?? null,
    isOverride: Boolean(r.is_override),
    kind: r.kind as CalendarRow["kind"],
    title: String(r.title ?? ""),
    memo: (r.memo as string | null) ?? null,
    allDay: Boolean(r.all_day),
    startsAt: (r.starts_at as string | null) ?? null,
    endsAt: (r.ends_at as string | null) ?? null,
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    linkedSessionId: (r.linked_session_id as string | null) ?? null,
    linkMode: (r.link_mode as CalendarRow["linkMode"]) ?? null,
    status: (r.status as CalendarRow["status"]) ?? null,
  };
}

function toSession(r: Record<string, unknown>): SessionRow {
  const sets = ((r.workout_sets ?? []) as { exercise_id: string; created_at: string; exercises: { name: string } | null }[])
    .slice()
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const names: string[] = [];
  const seen = new Set<string>();
  for (const s of sets) {
    if (seen.has(s.exercise_id)) continue;
    seen.add(s.exercise_id);
    names.push(s.exercises?.name ?? "（種目）");
  }
  return {
    id: String(r.id),
    startedAt: String(r.started_at),
    endedAt: r.ended_at ? String(r.ended_at) : null,
    location: r.location as SessionRow["location"],
    exerciseNames: names,
    setCount: sets.length,
    linkMode: (r.calendar_link_mode as SessionRow["linkMode"]) ?? "auto",
  };
}

export async function loadCalendarRange(
  client: SupabaseClient,
  from: string,
  to: string,
  timeZone: string,
): Promise<Result<Entry[]>> {
  const fromTs = fromLocalInputs(from, "00:00", timeZone);
  const toTs = fromLocalInputs(addDays(to, 1), "00:00", timeZone);
  if (!fromTs || !toTs) return { ok: false, code: "bad_range" };

  const [items, sessions, activities] = await Promise.all([
    client.rpc("calendar_items", { p_from: from, p_to: to }),
    client
      .from("workout_sessions")
      .select(SESSION_COLUMNS)
      .gte("started_at", fromTs)
      .lt("started_at", toTs)
      .order("started_at")
      .limit(500),
    client
      .from("activities")
      .select("id, done_on, activity_code, custom_name, minutes, intensity")
      .gte("done_on", from)
      .lte("done_on", to)
      .order("done_on")
      .order("created_at")
      .limit(1000),
  ]);
  if (items.error || sessions.error || activities.error) return { ok: false, code: "load_failed" };

  const rows = ((items.data ?? []) as Record<string, unknown>[]).map(toRow);
  const sessionRows = ((sessions.data ?? []) as Record<string, unknown>[]).map(toSession);

  // 期間の外で始めた記録が、期間内の予定につながっていることがある（日をまたぐ予定・手でつないだもの）
  const have = new Set(sessionRows.map((s) => s.id));
  const missing = [...new Set(rows.map((r) => r.linkedSessionId).filter((id): id is string => !!id && !have.has(id)))];
  if (missing.length > 0) {
    const extra = await client.from("workout_sessions").select(SESSION_COLUMNS).in("id", missing);
    if (extra.error) return { ok: false, code: "load_failed" };
    sessionRows.push(...((extra.data ?? []) as Record<string, unknown>[]).map(toSession));
  }

  const activityRows: ActivityRow[] = ((activities.data ?? []) as Record<string, unknown>[]).map((a) => ({
    id: String(a.id),
    doneOn: String(a.done_on),
    name: activityName({ code: a.activity_code as ActivityCode, customName: (a.custom_name as string | null) ?? null }),
    minutes: Number(a.minutes),
    intensityLabel: INTENSITY[Number(a.intensity) as 1 | 2 | 3]?.label ?? "",
  }));

  // 提案から登録したメニューが付いている予定（読めなくても、カレンダーは出す）
  const gymIds = rows.filter((r) => r.kind === "gym" && r.source === "single" && r.eventId).map((r) => r.eventId as string);
  const menus = gymIds.length ? await client.from("proposals").select("calendar_event_id").in("calendar_event_id", gymIds) : null;
  const menuIds = new Set(((menus?.data ?? []) as Record<string, unknown>[]).map((m) => String(m.calendar_event_id)));

  return { ok: true, data: buildEntries(rows, sessionRows, activityRows, menuIds) };
}
