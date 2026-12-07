"use server";

// 過去の記録：一覧・セットを足す・日時を変える・回を消す・前回の記録を読む（サーバー側で動く）
// 画面から来た値は、ここでもう一度たしかめる（DB の決まりと RLS が最後の守り）。
import { createClient } from "@/lib/supabase/server";
import {
  checkSetValues,
  deleteSession,
  fetchRecentSets,
  groupPreviousSessions,
  isUuid,
  listSessions,
  savePastSet,
  updateSessionTime,
  type PastSessionInput,
  type PreviousSession,
  type Result,
  type SessionListItem,
  type WorkoutSession,
  type WorkoutSet,
} from "@/lib/records/workout";

const fail = (code: string) => ({ ok: false as const, code });
const isTime = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

async function loggedInClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims ? supabase : null;
}

// 一覧は20件ずつ（"use server" のファイルからは関数しか出せないので、ここだけで使う）
const PAGE_SIZE = 20;

export async function listSessionsAction(
  cursor: { startedAt: string; id: string } | null,
): Promise<Result<{ items: SessionListItem[]; hasMore: boolean }>> {
  if (cursor !== null && (!isTime(cursor?.startedAt) || !isUuid(cursor?.id))) return fail("bad_input");
  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  // 日時は DB で比べやすい形にそろえる
  return listSessions(supabase, PAGE_SIZE, cursor && { startedAt: new Date(cursor.startedAt).toISOString(), id: cursor.id });
}

export async function savePastSetAction(input: PastSessionInput): Promise<Result<WorkoutSet>> {
  const location = input?.location === "gym" || input?.location === "home" ? input.location : null;
  if (!isUuid(input?.setId) || !isUuid(input?.sessionId) || !isUuid(input?.exerciseId) || !location) {
    return fail("bad_input");
  }
  const startedAt = input.startedAt === null ? null : isTime(input.startedAt) ? input.startedAt : undefined;
  const endedAt = input.endedAt === null ? null : isTime(input.endedAt) ? input.endedAt : undefined;
  if (startedAt === undefined || endedAt === undefined) return fail("bad_input");
  const weightKg = Number(input.weightKg);
  const reps = Number(input.reps);
  const rir = input.rir === null || input.rir === undefined ? null : Number(input.rir);
  if (checkSetValues(weightKg, reps, rir)) return fail("bad_input");

  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return savePastSet(supabase, {
    setId: input.setId,
    sessionId: input.sessionId,
    startedAt,
    endedAt,
    location,
    exerciseId: input.exerciseId,
    weightKg,
    reps,
    rir,
    isUnusual: input.isUnusual === true,
  });
}

export async function updateSessionTimeAction(
  sessionId: string,
  startedAt: string,
  endedAt: string,
): Promise<Result<WorkoutSession>> {
  if (!isUuid(sessionId) || !isTime(startedAt) || !isTime(endedAt)) return fail("bad_input");
  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return updateSessionTime(supabase, sessionId, startedAt, endedAt);
}

export async function deleteSessionAction(sessionId: string): Promise<Result<{ deleted: boolean }>> {
  if (!isUuid(sessionId)) return fail("bad_input");
  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  return deleteSession(supabase, sessionId);
}

// その時刻より前に始めた回から、種目ごとの前回の記録をまとめて読む（日時を決めた・変えたとき）
export async function loadPreviousBeforeAction(
  before: string,
  excludeSessionId: string | null,
): Promise<Result<{ byExercise: Record<string, PreviousSession[]>; complete: boolean }>> {
  if (!isTime(before) || (excludeSessionId !== null && !isUuid(excludeSessionId))) return fail("bad_input");
  const supabase = await loggedInClient();
  if (!supabase) return fail("not_logged_in");
  const limit = 300;
  const r = await fetchRecentSets(supabase, { limit, before, excludeSessionId });
  if (!r.ok) return r;
  return { ok: true, data: { byExercise: groupPreviousSessions(r.data, 1), complete: r.data.length < limit } };
}
