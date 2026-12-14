"use server";

// 筋トレ記録の保存・直す・消す・終える・再開（サーバー側で動く）
// 画面から来た値は、ここでもう一度たしかめる（DB の決まりと RLS が最後の守り）。
import { createClient } from "@/lib/supabase/server";
import {
  cleanSetFields,
  closeSession,
  deleteSet,
  getPreviousSets,
  isUuid,
  reopenSession,
  saveSet,
  setExercisePreference,
  setFavorite,
  updateSet,
  type Location,
  type Result,
  type SaveSetInput,
  type SetFields,
  type WorkoutSession,
  type WorkoutSet,
} from "@/lib/records/workout";
import { isRecordType, type RecordType } from "@/lib/exercises/catalog";

const fail = (code: string) => ({ ok: false as const, code });

async function loggedInClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims ? supabase : null;
}

export async function saveSetAction(input: SaveSetInput): Promise<Result<WorkoutSet>> {
  const location: Location | null = input?.location === "gym" || input?.location === "home" ? input.location : null;
  if (!isUuid(input?.setId) || !isUuid(input?.sessionId) || !isUuid(input?.exerciseId) || !location) {
    return fail("bad_input");
  }
  const fields = cleanSetFields(input);
  if (!fields) return fail("bad_input");

  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return saveSet(supabase, {
    ...fields,
    setId: input.setId,
    sessionId: input.sessionId,
    location,
    exerciseId: input.exerciseId,
  });
}

export async function updateSetAction(setId: string, values: SetFields): Promise<Result<WorkoutSet>> {
  if (!isUuid(setId)) return fail("bad_input");
  const fields = cleanSetFields(values);
  if (!fields) return fail("bad_input");

  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return updateSet(supabase, setId, fields);
}

export async function deleteSetAction(setId: string) {
  if (!isUuid(setId)) return fail("bad_input");
  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return deleteSet(supabase, setId);
}

export async function closeSessionAction(
  sessionId: string,
  mode: "now" | "last_set",
): Promise<Result<WorkoutSession>> {
  if (!isUuid(sessionId) || (mode !== "now" && mode !== "last_set")) return fail("bad_input");
  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return closeSession(supabase, sessionId, mode);
}

export async function reopenSessionAction(sessionId: string): Promise<Result<WorkoutSession>> {
  if (!isUuid(sessionId)) return fail("bad_input");
  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return reopenSession(supabase, sessionId);
}

export async function setFavoriteAction(exerciseId: string, isFavorite: boolean): Promise<Result<null>> {
  if (!isUuid(exerciseId)) return fail("bad_input");
  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return setFavorite(supabase, exerciseId, isFavorite === true);
}

// この種目の自分だけの記録方法と刻み（null＝種目の初めの値に戻す）
export async function setExercisePreferenceAction(
  exerciseId: string,
  pref: { recordType: RecordType | null; weightStepKg: number | null },
): Promise<Result<null>> {
  if (!isUuid(exerciseId)) return fail("bad_input");
  const recordType = pref?.recordType ?? null;
  if (recordType !== null && !isRecordType(recordType)) return fail("bad_input");
  const step = pref?.weightStepKg ?? null;
  if (step !== null && (typeof step !== "number" || !Number.isFinite(step) || step <= 0 || step > 20 || Math.round(step * 100) !== step * 100)) {
    return fail("bad_input");
  }
  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return setExercisePreference(supabase, exerciseId, { recordType, weightStepKg: step });
}

// before を渡すと、その時刻より前に始めた回から探す（過去の回に足すとき）
export async function getPreviousSetsAction(exerciseId: string, currentSessionId: string | null, before: string | null = null) {
  if (!isUuid(exerciseId) || (currentSessionId !== null && !isUuid(currentSessionId))) return fail("bad_input");
  if (before !== null && (typeof before !== "string" || Number.isNaN(Date.parse(before)))) return fail("bad_input");
  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return getPreviousSets(supabase, exerciseId, currentSessionId, before);
}
