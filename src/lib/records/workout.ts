// 筋トレ記録の読み書き（サーバーの処理と、確認用スクリプトの両方から使う）
//
// * どの関数も「ログインしている人の Supabase クライアント」を受け取る。
//   誰の記録かは画面から送らず、DB がログイン中の人を使う（RLS）。
// * 保存・削除・終える・再開は、DB の中の関数（SQL）でまとめて動かす。
//   （supabase/migrations/20261203000200_workout_recording.sql）
// * このファイルは Node.js からもそのまま読めるよう、型の書き方だけを使う。
import type { SupabaseClient } from "@supabase/supabase-js";
import { DURATION_MAX_SEC, isRecordType, usesReps, usesWeight, type RecordType } from "../exercises/catalog.ts";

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
  // 記録方法（セットごとに持つ。あとで種目の記録方法を変えても、過去のセットの意味は変わらない）
  record_type: RecordType;
  weight_kg: number | null; // 重量＋回数＝重さ、補助重量＋回数＝補助の重さ、ほか＝空
  reps: number | null; // 時間のみ＝空
  duration_sec: number | null; // 時間のみ＝秒、ほか＝空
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

// 1セットの値。recordType を省くと「重量＋回数」（前からの呼び方もそのまま使える）
export type SetFields = {
  recordType?: RecordType;
  weightKg: number | null;
  reps: number | null;
  durationSec?: number | null;
  rir: number | null;
  isUnusual: boolean;
};

export type SaveSetInput = SetFields & {
  setId: string;
  sessionId: string;
  location: Location;
  exerciseId: string;
};

export type Result<T> = { ok: true; data: T } | { ok: false; code: string };

export const SET_COLUMNS =
  "id, session_id, exercise_id, set_number, record_type, weight_kg, reps, duration_sec, rir, is_unusual, created_at";

const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));

// DB から返る数字（numeric は文字で来ることがある）をそろえる
export function toSet(row: Record<string, unknown>): WorkoutSet {
  return {
    id: String(row.id),
    session_id: String(row.session_id),
    exercise_id: String(row.exercise_id),
    set_number: Number(row.set_number),
    record_type: isRecordType(row.record_type) ? row.record_type : "weight_reps",
    weight_kg: numOrNull(row.weight_kg),
    reps: numOrNull(row.reps),
    duration_sec: numOrNull(row.duration_sec),
    rir: row.rir === null || row.rir === undefined ? null : Number(row.rir),
    is_unusual: Boolean(row.is_unusual),
    created_at: String(row.created_at),
  };
}

// DB のエラーを、画面で使う短い合図に変える
function codeOf(error: { message?: string; code?: string } | null): string {
  const m = error?.message ?? "";
  for (const known of [
    "another_session_open",
    "session_not_found",
    "session_ended",
    "session_open",
    "future_time",
    "bad_time",
    "not_logged_in",
  ]) {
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

// 記録方法ごとに、要る値がそろっているか・範囲に入っているか（問題なければ null）
export function checkSetValues(
  recordType: RecordType,
  v: { weightKg: number | null; reps: number | null; durationSec: number | null; rir: number | null },
): string | null {
  const weightName = recordType === "assisted_reps" ? "補助の重さ" : "重さ";
  if (usesWeight(recordType)) {
    const w = v.weightKg;
    if (w === null || !Number.isFinite(w) || w < 0 || w > 500) return `${weightName}は0〜500kgで入れてください。`;
    if (Math.round(w * 100) !== w * 100) return `${weightName}は小数点以下2けたまでです。`;
  } else if (v.weightKg !== null) return "この記録方法では重さは入れません。";
  if (usesReps(recordType)) {
    const n = v.reps;
    if (n === null || !Number.isInteger(n) || n < 1 || n > 100) return "回数は1〜100回で入れてください。";
    if (v.rir !== null && (!Number.isInteger(v.rir) || v.rir < 0 || v.rir > 4)) return "「あと何回」は0〜4で選んでください。";
  } else if (v.reps !== null || v.rir !== null) return "この記録方法では回数は入れません。";
  if (recordType === "time_only") {
    const s = v.durationSec;
    if (s === null || !Number.isInteger(s) || s < 1 || s > DURATION_MAX_SEC) return "時間は1秒〜2時間で入れてください。";
  } else if (v.durationSec !== null) return "この記録方法では時間は入れません。";
  return null;
}

// 画面から来た値をそろえる（サーバー側で使う）。おかしければ null
export function cleanSetFields(raw: Partial<SetFields> | null | undefined): Required<SetFields> | null {
  const recordType: RecordType = raw?.recordType === undefined ? "weight_reps" : (raw.recordType as RecordType);
  if (!isRecordType(recordType)) return null;
  const num = (x: unknown) => (x === null || x === undefined || x === "" ? null : Number(x));
  const out = {
    recordType,
    weightKg: num(raw?.weightKg),
    reps: num(raw?.reps),
    durationSec: num(raw?.durationSec),
    rir: num(raw?.rir),
    isUnusual: raw?.isUnusual === true,
  };
  return checkSetValues(recordType, out) ? null : out;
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
    ...setParams(input),
  });
  if (error || !data) return { ok: false, code: codeOf(error) };
  return { ok: true, data: toSet(data as Record<string, unknown>) };
}

// 保存する関数（DB）に渡す値。記録方法と秒も渡す新しい形を呼ぶ
function setParams(v: SetFields) {
  return {
    p_record_type: v.recordType ?? "weight_reps",
    p_weight_kg: v.weightKg,
    p_reps: v.reps,
    p_duration_sec: v.durationSec ?? null,
    p_rir: v.rir,
    p_is_unusual: v.isUnusual,
  };
}

export async function updateSet(client: SupabaseClient, setId: string, values: SetFields): Promise<Result<WorkoutSet>> {
  const { data, error } = await client
    .from("workout_sets")
    .update({
      record_type: values.recordType ?? "weight_reps",
      weight_kg: values.weightKg,
      reps: values.reps,
      duration_sec: values.durationSec ?? null,
      rir: values.rir,
      is_unusual: values.isUnusual,
    })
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

// 自分だけの記録方法と刻み（共通の種目でも持てる）。null＝種目の初めの値に戻す
//   送った列だけが変わるので、お気に入りは消えない
export async function setExercisePreference(
  client: SupabaseClient,
  exerciseId: string,
  pref: { recordType: RecordType | null; weightStepKg: number | null },
): Promise<Result<null>> {
  const { error } = await client
    .from("exercise_preferences")
    .upsert(
      { exercise_id: exerciseId, record_type: pref.recordType, weight_step_kg: pref.weightStepKg },
      { onConflict: "user_id,exercise_id" },
    );
  if (error) return { ok: false, code: codeOf(error) };
  return { ok: true, data: null };
}

// ---------------------------------------------------------------------
// 読む
// ---------------------------------------------------------------------

// 前回の記録（種目ごとに、新しい回から順に）。ページを開くときに先に読んでおき、
// 種目を選ぶたびに通信しなくてすむようにする。
export type PreviousSession = { sessionId: string; startedAt: string; sets: WorkoutSet[] };

// セットに回の開始時刻をつけて一度に読むときの列（workout_sessions をつなげて読む）
export const SET_WITH_SESSION_COLUMNS = `${SET_COLUMNS}, workout_sessions!inner(started_at)`;

function startedAtOf(row: Record<string, unknown>): string {
  // recent_workout_sets（DBの関数）からは started_at がそのまま来る
  if (row.started_at) return String(row.started_at);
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

// 最近のセットを「回の開始時刻」の新しい順に読む（DB の関数 recent_workout_sets）
//   過去の回に後から足したセットも、その回の日時の位置に並ぶ。
export async function fetchRecentSets(
  client: SupabaseClient,
  opts: { limit: number; exerciseId?: string | null; before?: string | null; excludeSessionId?: string | null },
): Promise<Result<Record<string, unknown>[]>> {
  const { data, error } = await client.rpc("recent_workout_sets", {
    p_limit: opts.limit,
    p_exercise_id: opts.exerciseId ?? null,
    p_before: opts.before ?? null,
    p_exclude_session: opts.excludeSessionId ?? null,
  });
  if (error) return { ok: false, code: codeOf(error) };
  return { ok: true, data: (data ?? []) as Record<string, unknown>[] };
}

// 前回の記録：今の回を除いて、この種目をやった一番新しい回の全セット（番号順）
//   before を渡すと、その時刻より前に始めた回だけから探す（過去の回に足すとき）
export async function getPreviousSets(
  client: SupabaseClient,
  exerciseId: string,
  currentSessionId: string | null,
  before: string | null = null,
): Promise<Result<{ startedAt: string; sets: WorkoutSet[] } | null>> {
  // 1つの回で同じ種目を60セットより多くすることはないとみなす
  const r = await fetchRecentSets(client, { limit: 60, exerciseId, before, excludeSessionId: currentSessionId });
  if (!r.ok) return r;
  const latest = groupPreviousSessions(r.data, 1)[exerciseId]?.[0];
  return { ok: true, data: latest ? { startedAt: latest.startedAt, sets: latest.sets } : null };
}

// ---------------------------------------------------------------------
// 過去の記録（手順9-2）
// ---------------------------------------------------------------------
export type PastSessionInput = SetFields & {
  setId: string;
  sessionId: string;
  // 回がまだDBにないときだけ使う（最初のセットと一緒に回を作る）
  startedAt: string | null;
  endedAt: string | null;
  location: Location;
  exerciseId: string;
};

export async function savePastSet(client: SupabaseClient, input: PastSessionInput): Promise<Result<WorkoutSet>> {
  const { data, error } = await client.rpc("save_past_workout_set", {
    p_set_id: input.setId,
    p_session_id: input.sessionId,
    p_started_at: input.startedAt,
    p_ended_at: input.endedAt,
    p_location: input.location,
    p_exercise_id: input.exerciseId,
    ...setParams(input),
  });
  if (error || !data) return { ok: false, code: codeOf(error) };
  return { ok: true, data: toSet(data as Record<string, unknown>) };
}

export async function updateSessionTime(
  client: SupabaseClient,
  sessionId: string,
  startedAt: string,
  endedAt: string,
): Promise<Result<WorkoutSession>> {
  const { data, error } = await client.rpc("update_workout_session_time", {
    p_session_id: sessionId,
    p_started_at: startedAt,
    p_ended_at: endedAt,
  });
  if (error || !data) return { ok: false, code: codeOf(error) };
  return { ok: true, data: data as WorkoutSession };
}

export async function deleteSession(client: SupabaseClient, sessionId: string): Promise<Result<{ deleted: boolean }>> {
  const { data, error } = await client.rpc("delete_workout_session", { p_session_id: sessionId });
  if (error) return { ok: false, code: codeOf(error) };
  return { ok: true, data: { deleted: data === true } };
}

// 過去の記録の一覧（新しい順に pageSize 件ずつ）
export type SessionListItem = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  location: Location;
  exerciseIds: string[]; // やった順
  setCount: number;
};

// cursor＝前のページの最後の回（その回より前を読む）
export async function listSessions(
  client: SupabaseClient,
  pageSize: number,
  cursor: { startedAt: string; id: string } | null,
): Promise<Result<{ items: SessionListItem[]; hasMore: boolean }>> {
  let q = client
    .from("workout_sessions")
    .select("id, started_at, ended_at, location, workout_sets(exercise_id, created_at)")
    .order("started_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(pageSize + 1);
  if (cursor) {
    // 日時は記号を含むので "" で囲む
    const t = `"${cursor.startedAt}"`;
    q = q.or(`started_at.lt.${t},and(started_at.eq.${t},id.lt.${cursor.id})`);
  }
  const { data, error } = await q;
  if (error) return { ok: false, code: codeOf(error) };
  const rows = (data ?? []) as Record<string, unknown>[];
  const items = rows.slice(0, pageSize).map((row) => {
    const sets = ((row.workout_sets ?? []) as { exercise_id: string; created_at: string }[])
      .slice()
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    return {
      id: String(row.id),
      startedAt: String(row.started_at),
      endedAt: row.ended_at ? String(row.ended_at) : null,
      location: row.location as Location,
      exerciseIds: [...new Set(sets.map((s) => String(s.exercise_id)))],
      setCount: sets.length,
    };
  });
  return { ok: true, data: { items, hasMore: rows.length > pageSize } };
}

// ---------------------------------------------------------------------
// 「前回と同じ」の決まり（画面で使う。DB の番号ではなく、表示の順番で数える）
//   次に入れるのが表示で k 番目のセットなら、前回の k 番目のセット。
//   前回のほうが少なければ、今回の直前のセット。どちらもなければ、なし。
// ---------------------------------------------------------------------
export function sameAsReference(
  previousSets: WorkoutSet[],
  currentSets: WorkoutSet[],
): { weightKg: number | null; reps: number | null; from: "previous" | "current" } | null {
  const k = currentSets.length; // 0 始まりの「次の順番」
  const prev = previousSets[k];
  if (prev) return { weightKg: prev.weight_kg, reps: prev.reps, from: "previous" };
  const last = currentSets[currentSets.length - 1];
  if (last) return { weightKg: last.weight_kg, reps: last.reps, from: "current" };
  return null;
}
