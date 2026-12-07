"use server";

// 筋トレ記録の保存・直す・消す・終える・再開（サーバー側で動く）
// 画面から来た値は、ここでもう一度たしかめる（DB の決まりと RLS が最後の守り）。
import { createClient } from "@/lib/supabase/server";
import {
  checkSetValues,
  closeSession,
  deleteSet,
  getPreviousSets,
  isUuid,
  reopenSession,
  saveSet,
  setFavorite,
  updateSet,
  type Location,
  type Result,
  type SaveSetInput,
  type WorkoutSession,
  type WorkoutSet,
} from "@/lib/records/workout";

const fail = (code: string) => ({ ok: false as const, code });

async function loggedInClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims ? supabase : null;
}

function toRir(v: unknown): number | null {
  return v === null || v === undefined ? null : Number(v);
}

export async function saveSetAction(input: SaveSetInput): Promise<Result<WorkoutSet>> {
  const location: Location | null = input?.location === "gym" || input?.location === "home" ? input.location : null;
  if (!isUuid(input?.setId) || !isUuid(input?.sessionId) || !isUuid(input?.exerciseId) || !location) {
    return fail("bad_input");
  }
  const weightKg = Number(input.weightKg);
  const reps = Number(input.reps);
  const rir = toRir(input.rir);
  if (checkSetValues(weightKg, reps, rir)) return fail("bad_input");

  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return saveSet(supabase, {
    setId: input.setId,
    sessionId: input.sessionId,
    location,
    exerciseId: input.exerciseId,
    weightKg,
    reps,
    rir,
    isUnusual: input.isUnusual === true,
  });
}

export async function updateSetAction(
  setId: string,
  values: { weightKg: number; reps: number; rir: number | null; isUnusual: boolean },
): Promise<Result<WorkoutSet>> {
  if (!isUuid(setId)) return fail("bad_input");
  const weightKg = Number(values?.weightKg);
  const reps = Number(values?.reps);
  const rir = toRir(values?.rir);
  if (checkSetValues(weightKg, reps, rir)) return fail("bad_input");

  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return updateSet(supabase, setId, { weightKg, reps, rir, isUnusual: values.isUnusual === true });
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

// before を渡すと、その時刻より前に始めた回から探す（過去の回に足すとき）
export async function getPreviousSetsAction(exerciseId: string, currentSessionId: string | null, before: string | null = null) {
  if (!isUuid(exerciseId) || (currentSessionId !== null && !isUuid(currentSessionId))) return fail("bad_input");
  if (before !== null && (typeof before !== "string" || Number.isNaN(Date.parse(before)))) return fail("bad_input");
  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return getPreviousSets(supabase, exerciseId, currentSessionId, before);
}
