"use server";

// 自分の種目（オリジナル種目）を作る・直す・しまう・戻す・消す（サーバー側で動く）
// 画面から来た値は、ここでもう一度たしかめる（DB の決まりと RLS が最後の守り）。
import { createClient } from "@/lib/supabase/server";
import { isUuid, type Result } from "@/lib/records/workout";
import type { ExerciseItem } from "@/lib/exercises/items";
import {
  checkOwnExercise,
  createOwnExercise,
  deleteOwnExercise,
  setOwnExerciseArchived,
  updateOwnExercise,
  type OwnExerciseInput,
  type OwnResult,
} from "@/lib/exercises/own";

const fail = (code: string) => ({ ok: false as const, code });

async function loggedIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  return userId ? { supabase, userId } : null;
}

// 画面から来た値を、決まった形にそろえる
function clean(v: OwnExerciseInput): OwnExerciseInput | null {
  const out: OwnExerciseInput = {
    name: typeof v?.name === "string" ? v.name : "",
    equipment: v?.equipment,
    bodyPart: v?.bodyPart,
    recordType: v?.recordType,
    forGym: v?.forGym === true,
    forHome: v?.forHome === true,
  };
  return checkOwnExercise(out) ? null : out;
}

export async function createOwnExerciseAction(
  id: string,
  input: OwnExerciseInput,
): Promise<OwnResult<ExerciseItem>> {
  const v = clean(input);
  if (!isUuid(id) || !v) return fail("bad_input");
  const s = await loggedIn();
  if (!s) return fail("not_logged_in");
  return createOwnExercise(s.supabase, s.userId, id, v);
}

export async function updateOwnExerciseAction(
  id: string,
  input: OwnExerciseInput,
): Promise<OwnResult<ExerciseItem>> {
  const v = clean(input);
  if (!isUuid(id) || !v) return fail("bad_input");
  const s = await loggedIn();
  if (!s) return fail("not_logged_in");
  return updateOwnExercise(s.supabase, id, v);
}

export async function setOwnExerciseArchivedAction(
  id: string,
  archived: boolean,
): Promise<Result<ExerciseItem>> {
  if (!isUuid(id)) return fail("bad_input");
  const s = await loggedIn();
  if (!s) return fail("not_logged_in");
  return setOwnExerciseArchived(s.supabase, id, archived === true);
}

export async function deleteOwnExerciseAction(
  id: string,
): Promise<Result<{ deleted: boolean }>> {
  if (!isUuid(id)) return fail("bad_input");
  const s = await loggedIn();
  if (!s) return fail("not_logged_in");
  return deleteOwnExercise(s.supabase, id);
}
