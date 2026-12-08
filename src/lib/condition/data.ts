// 体調の記録の読み書き（サーバーの処理と、確認用スクリプトの両方から使う）
//   * 誰の記録かは画面から送らない。DB がログイン中の人を使う（RLS）。
//   * 保存は DB の関数 save_condition_log で行う
//     （supabase/migrations/20261209000000_condition_logs.sql）。
//     もう記録があるとき、上書きの許しなしで送ると already_exists で止まる。
import type { SupabaseClient } from "@supabase/supabase-js";

export type Result<T> = { ok: true; data: T } | { ok: false; code: string };

export type ConditionKind = "day_before" | "post_workout";

export type ConditionValues = {
  sleepHours: number | null; // 昨夜の睡眠（0.5時間きざみ）
  fatigue: number | null; // 疲労感 1〜5
  soreness: number | null; // 筋肉痛 1〜5
};

export type ConditionLog = ConditionValues & {
  id: string;
  kind: ConditionKind;
  logDate: string | null; // 前日チェックの日付（ジムの後は null）
  sessionId: string | null; // ジムの後のトレーニング（消されたら null）
  sessionStartedAt: string | null;
  loggedAt: string;
};

// 1〜5の言葉の目安（【仮定】2026-12-09 本人承認）
export const LEVEL_LABEL: Record<number, string> = {
  1: "まったくない",
  2: "少し",
  3: "ふつう",
  4: "強い",
  5: "とても強い",
};

export const KIND_LABEL: Record<ConditionKind, string> = {
  day_before: "前日チェック",
  post_workout: "ジムの後",
};

export const SLEEP_MIN = 0;
export const SLEEP_MAX = 24;

const isLevel = (v: unknown) => v === null || (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5);

// 入力のたしかめ（DB でもたしかめるが、先に分かりやすく止める）。問題がなければ null
export function checkValues(v: ConditionValues): string | null {
  if (typeof v !== "object" || v === null) return "bad_input";
  const { sleepHours, fatigue, soreness } = v;
  if (sleepHours === null && fatigue === null && soreness === null) return "empty_condition";
  if (sleepHours !== null) {
    if (typeof sleepHours !== "number" || !Number.isFinite(sleepHours)) return "bad_sleep";
    if (sleepHours < SLEEP_MIN || sleepHours > SLEEP_MAX || !Number.isInteger(sleepHours * 2)) return "bad_sleep";
  }
  if (!isLevel(fatigue) || !isLevel(soreness)) return "bad_input";
  return null;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

const COLUMNS = "id, kind, log_date, session_id, logged_at, sleep_hours, fatigue, soreness, workout_sessions(started_at)";

export function toLog(row: Record<string, unknown>): ConditionLog {
  const s = row.workout_sessions as { started_at?: string } | { started_at?: string }[] | null;
  const started = Array.isArray(s) ? s[0]?.started_at : s?.started_at;
  return {
    id: String(row.id),
    kind: row.kind as ConditionKind,
    logDate: (row.log_date as string | null) ?? null,
    sessionId: (row.session_id as string | null) ?? null,
    sessionStartedAt: started ? String(started) : null,
    loggedAt: String(row.logged_at),
    sleepHours: num(row.sleep_hours),
    fatigue: num(row.fatigue),
    soreness: num(row.soreness),
  };
}

function errorCode(e: { message?: string; code?: string } | null): string {
  const m = e?.message ?? "";
  for (const c of ["already_exists", "empty_condition", "future_date", "session_open", "session_not_found", "not_logged_in", "bad_input"]) {
    if (m.includes(c)) return c;
  }
  if (e?.code === "23514" || e?.code === "22P02" || e?.code === "22003") return "bad_input";
  return "save_failed";
}

// 新しい順（入力した時刻）。limit は件数（1〜1000）
export async function fetchConditionLogs(client: SupabaseClient, limit = 400): Promise<Result<ConditionLog[]>> {
  const { data, error } = await client
    .from("condition_logs")
    .select(COLUMNS)
    .order("logged_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 1000));
  if (error) return { ok: false, code: "load_failed" };
  return { ok: true, data: (data ?? []).map((r) => toLog(r as Record<string, unknown>)) };
}

export async function fetchConditionForSession(client: SupabaseClient, sessionId: string): Promise<Result<ConditionLog | null>> {
  const { data, error } = await client.from("condition_logs").select(COLUMNS).eq("session_id", sessionId).maybeSingle();
  if (error) return { ok: false, code: "load_failed" };
  return { ok: true, data: data ? toLog(data as Record<string, unknown>) : null };
}

// 最後に入れた睡眠時間（入力欄の初めの値に使う。保存はしない）
export async function fetchLastSleep(client: SupabaseClient): Promise<Result<number | null>> {
  const { data, error } = await client
    .from("condition_logs")
    .select("sleep_hours")
    .not("sleep_hours", "is", null)
    .order("logged_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return { ok: false, code: "load_failed" };
  return { ok: true, data: num(data?.sleep_hours) };
}

export type SaveTarget = { kind: "day_before"; logDate: string } | { kind: "post_workout"; sessionId: string };

export async function saveConditionLog(
  client: SupabaseClient,
  target: SaveTarget,
  v: ConditionValues,
  overwrite: boolean,
): Promise<Result<ConditionLog>> {
  const { data, error } = await client.rpc("save_condition_log", {
    p_kind: target.kind,
    p_log_date: target.kind === "day_before" ? target.logDate : null,
    p_session_id: target.kind === "post_workout" ? target.sessionId : null,
    p_sleep_hours: v.sleepHours,
    p_fatigue: v.fatigue,
    p_soreness: v.soreness,
    p_overwrite: overwrite,
  });
  if (error || !data) return { ok: false, code: errorCode(error) };
  const saved = await client.from("condition_logs").select(COLUMNS).eq("id", String(data)).single();
  if (saved.error || !saved.data) return { ok: false, code: "load_failed" };
  return { ok: true, data: toLog(saved.data as Record<string, unknown>) };
}

export async function deleteConditionLog(client: SupabaseClient, id: string): Promise<Result<{ deleted: boolean }>> {
  const { data, error } = await client.from("condition_logs").delete().eq("id", id).select("id");
  if (error) return { ok: false, code: "delete_failed" };
  return { ok: true, data: { deleted: (data ?? []).length > 0 } };
}
