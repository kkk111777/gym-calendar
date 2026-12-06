// 筋トレ記録の読み書き（サーバーの処理と、確認用スクリプトの両方から使う）
//
// * どの関数も「ログインしている人の Supabase クライアント」を受け取る。
//   誰の記録かは画面から送らず、DB がログイン中の人を使う（RLS）。
// * 保存・削除・終える・再開は、DB の中の関数（SQL）でまとめて動かす。
//   （supabase/migrations/20261203000200_workout_recording.sql）
// * このファイルは Node.js からもそのまま読めるよう、型の書き方だけを使う。
import type { SupabaseClient } from "@supabase/supabase-js";

export type Equipment =
  | "barbell"
  | "dumbbell"
  | "smith_machine"
  | "machine"
  | "cable"
  | "bodyweight"
  | "other";

export type Location = "gym" | "home";

export type WorkoutSet = {
  id: string;
  session_id: string;
  exercise_id: string;
  set_number: number;
  weight_kg: number;
  reps: number;
  rir: number | null;
  is_unusual: boolean;
  created_at: string;
};

export type WorkoutSession = {
  id: string;
  started_at: string;
  ended_at: string | null;
  location: Location;
};

export type SaveSetInput = {
  setId: string;
  sessionId: string;
  location: Location;
  exerciseId: string;
  weightKg: number;
  reps: number;
  rir: number | null;
  isUnusual: boolean;
};

export type Result<T> = { ok: true; data: T } | { ok: false; code: string };

const SET_COLUMNS = "id, session_id, exercise_id, set_number, weight_kg, reps, rir, is_unusual, created_at";

// DB から返る数字（numeric は文字で来ることがある）をそろえる
export function toSet(row: Record<string, unknown>): WorkoutSet {
  return {
    id: String(row.id),
    session_id: String(row.session_id),
    exercise_id: String(row.exercise_id),
    set_number: Number(row.set_number),
    weight_kg: Number(row.weight_kg),
    reps: Number(row.reps),
    rir: row.rir === null || row.rir === undefined ? null : Number(row.rir),
    is_unusual: Boolean(row.is_unusual),
    created_at: String(row.created_at),
  };
}

// DB のエラーを、画面で使う短い合図に変える
function codeOf(error: { message?: string; code?: string } | null): string {
  const m = error?.message ?? "";
  for (const known of ["another_session_open", "session_not_found", "session_ended", "not_logged_in"]) {
    if (m.includes(known)) return known;
  }
  if (error?.code === "23514") return "out_of_range"; // 値の範囲の決まりに合わない
  if (error?.code === "42501") return "forbidden";
  return "failed";
}

// ---------------------------------------------------------------------
// 入力のたしかめ（画面とサーバーの両方で使う。DB でも同じ決まりで止まる）
// ---------------------------------------------------------------------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export function checkSetValues(weightKg: number, reps: number, rir: number | null): string | null {
  if (!Number.isFinite(weightKg) || weightKg < 0 || weightKg > 500) return "重さは0〜500kgで入れてください。";
  if (Math.round(weightKg * 100) !== weightKg * 100) return "重さは小数点以下2けたまでです。";
  if (!Number.isInteger(reps) || reps < 1 || reps > 100) return "回数は1〜100回で入れてください。";
  if (rir !== null && (!Number.isInteger(rir) || rir < 0 || rir > 4)) return "RIRは0〜4で選んでください。";
  return null;
}

// ---------------------------------------------------------------------
// 書く
// ---------------------------------------------------------------------
export async function saveSet(client: SupabaseClient, input: SaveSetInput): Promise<Result<WorkoutSet>> {
  const { data, error } = await client.rpc("save_workout_set", {
    p_set_id: input.setId,
    p_session_id: input.sessionId,
    p_location: input.location,
    p_exercise_id: input.exerciseId,
    p_weight_kg: input.weightKg,
    p_reps: input.reps,
    p_rir: input.rir,
    p_is_unusual: input.isUnusual,
  });
  if (error || !data) return { ok: false, code: codeOf(error) };
  return { ok: true, data: toSet(data as Record<string, unknown>) };
}

export async function updateSet(
  client: SupabaseClient,
  setId: string,
  values: { weightKg: number; reps: number; rir: number | null; isUnusual: boolean },
): Promise<Result<WorkoutSet>> {
  const { data, error } = await client
    .from("workout_sets")
    .update({ weight_kg: values.weightKg, reps: values.reps, rir: values.rir, is_unusual: values.isUnusual })
    .eq("id", setId)
    .select(SET_COLUMNS);
  if (error) return { ok: false, code: codeOf(error) };
  if (!data || data.length !== 1) return { ok: false, code: "not_found" };
  return { ok: true, data: toSet(data[0]) };
}

export async function deleteSet(
  client: SupabaseClient,
  setId: string,
): Promise<Result<{ deleted: boolean; sessionDeleted: boolean }>> {
  const { data, error } = await client.rpc("delete_workout_set", { p_set_id: setId });
  if (error || !data) return { ok: false, code: codeOf(error) };
  const r = data as { deleted: boolean; session_deleted: boolean };
  return { ok: true, data: { deleted: r.deleted, sessionDeleted: r.session_deleted } };
}

export async function closeSession(
  client: SupabaseClient,
  sessionId: string,
  mode: "now" | "last_set",
): Promise<Result<WorkoutSession>> {
  const { data, error } = await client.rpc("close_workout_session", { p_session_id: sessionId, p_mode: mode });
  if (error) return { ok: false, code: codeOf(error) };
  const s = data as WorkoutSession | null;
  if (!s?.id) return { ok: false, code: "session_not_found" };
  return { ok: true, data: s };
}

export async function reopenSession(client: SupabaseClient, sessionId: string): Promise<Result<WorkoutSession>> {
  const { data, error } = await client.rpc("reopen_workout_session", { p_session_id: sessionId });
  if (error || !data) return { ok: false, code: codeOf(error) };
  return { ok: true, data: data as WorkoutSession };
}

// お気に入り。刻みの列は送らないので、自分の刻みは消えない
export async function setFavorite(
  client: SupabaseClient,
  exerciseId: string,
  isFavorite: boolean,
): Promise<Result<null>> {
  const { error } = await client
    .from("exercise_preferences")
    .upsert({ exercise_id: exerciseId, is_favorite: isFavorite }, { onConflict: "user_id,exercise_id" });
  if (error) return { ok: false, code: codeOf(error) };
  return { ok: true, data: null };
}

// ---------------------------------------------------------------------
// 読む
// ---------------------------------------------------------------------

// 前回の記録：今の回を除いて、この種目をやった一番新しい回の全セット（番号順）
// 前回の記録（種目ごとに、新しい回から順に）。ページを開くときに先に読んでおき、
// 種目を選ぶたびに通信しなくてすむようにする。
export type PreviousSession = { sessionId: string; startedAt: string; sets: WorkoutSet[] };

// セットに回の開始時刻をつけて一度に読むときの列（workout_sessions をつなげて読む）
export const SET_WITH_SESSION_COLUMNS = `${SET_COLUMNS}, workout_sessions!inner(started_at)`;

function startedAtOf(row: Record<string, unknown>): string {
  const ses = row.workout_sessions as { started_at?: unknown } | { started_at?: unknown }[] | null | undefined;
  const one = Array.isArray(ses) ? ses[0] : ses;
  return one?.started_at ? String(one.started_at) : "";
}

// 新しい順に並んだセットを、種目ごと・回ごとにまとめる（種目ごとに新しい回を perExercise 個まで）
export function groupPreviousSessions(
  rows: Record<string, unknown>[],
  perExercise: number,
): Record<string, PreviousSession[]> {
  const out: Record<string, PreviousSession[]> = {};
  for (const row of rows) {
    const set = toSet(row);
    const list = (out[set.exercise_id] ??= []);
    let ses = list.find((x) => x.sessionId === set.session_id);
    if (!ses) {
      if (list.length >= perExercise) continue;
      ses = { sessionId: set.session_id, startedAt: startedAtOf(row), sets: [] };
      list.push(ses);
    }
    ses.sets.push(set);
  }
  for (const list of Object.values(out)) for (const ses of list) ses.sets.sort((a, b) => a.set_number - b.set_number);
  return out;
}

export async function getPreviousSets(
  client: SupabaseClient,
  exerciseId: string,
  currentSessionId: string | null,
): Promise<Result<{ startedAt: string; sets: WorkoutSet[] } | null>> {
  // 1回の通信で読む：この種目の新しいセットを、回の開始時刻つきで
  // （1つの回で同じ種目を60セットより多くすることはないとみなす）
  let q = client
    .from("workout_sets")
    .select(SET_WITH_SESSION_COLUMNS)
    .eq("exercise_id", exerciseId)
    .order("created_at", { ascending: false })
    .limit(60);
  if (currentSessionId) q = q.neq("session_id", currentSessionId);
  const { data, error } = await q;
  if (error) return { ok: false, code: codeOf(error) };
  const latest = groupPreviousSessions((data ?? []) as Record<string, unknown>[], 1)[exerciseId]?.[0];
  return { ok: true, data: latest ? { startedAt: latest.startedAt, sets: latest.sets } : null };
}

// ---------------------------------------------------------------------
// 「前回と同じ」の決まり（画面で使う。DB の番号ではなく、表示の順番で数える）
//   次に入れるのが表示で k 番目のセットなら、前回の k 番目のセット。
//   前回のほうが少なければ、今回の直前のセット。どちらもなければ、なし。
// ---------------------------------------------------------------------
export function sameAsReference(
  previousSets: WorkoutSet[],
  currentSets: WorkoutSet[],
): { weightKg: number; reps: number; from: "previous" | "current" } | null {
  const k = currentSets.length; // 0 始まりの「次の順番」
  const prev = previousSets[k];
  if (prev) return { weightKg: prev.weight_kg, reps: prev.reps, from: "previous" };
  const last = currentSets[currentSets.length - 1];
  if (last) return { weightKg: last.weight_kg, reps: last.reps, from: "current" };
  return null;
}
