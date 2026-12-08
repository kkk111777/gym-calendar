"use server";

// 体重・体組成：保存・消す・設定（サーバー側で動く）
// 画面から来た値は、ここでもう一度たしかめる（DB の決まりと RLS が最後の守り）。
import { createClient } from "@/lib/supabase/server";
import {
  checkPatch,
  checkProfilePatch,
  deleteBodyRecord,
  fetchBodyProfile,
  fetchBodyRecordByDate,
  isDate,
  saveBodyRecord,
  updateBodyProfile,
  type BodyPatch,
  type ProfilePatch,
  type Result,
} from "@/lib/body/data";
import type { BodyRecord } from "@/lib/body/judge";
import { isUuid } from "@/lib/records/workout";
import { toLocalInputs } from "@/lib/records/time";

const fail = (code: string) => ({ ok: false as const, code });

async function loggedIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  return typeof userId === "string" ? { supabase, userId } : null;
}

export async function getBodyRecordAction(date: string): Promise<Result<BodyRecord | null>> {
  if (!isDate(date)) return fail("bad_date");
  const s = await loggedIn();
  if (!s) return fail("not_logged_in");
  return fetchBodyRecordByDate(s.supabase, date);
}

export async function saveBodyAction(date: string, patch: BodyPatch): Promise<Result<BodyRecord>> {
  if (!isDate(date)) return fail("bad_date");
  const s = await loggedIn();
  if (!s) return fail("not_logged_in");
  const profile = await fetchBodyProfile(s.supabase);
  if (!profile.ok) return fail("load_failed");
  // 未来の日付は止める（ユーザーの時間帯で数える）
  const today = toLocalInputs(new Date().toISOString(), profile.data.timezone).date;
  if (date > today) return fail("future_date");
  // 筋肉量kgのたしかめには、その日の体重を使う（今回送る体重、なければ記録済みの体重）
  let weight: number | null = typeof patch?.weight_kg === "number" ? patch.weight_kg : null;
  if (weight === null) {
    const existing = await fetchBodyRecordByDate(s.supabase, date);
    if (!existing.ok) return fail("load_failed");
    if (!existing.data) return fail("weight_required");
    weight = existing.data.weightKg;
  }
  const bad = checkPatch(patch, weight);
  if (bad) return fail(bad);
  if (Object.keys(patch).length === 0) return fail("nothing_changed");
  return saveBodyRecord(s.supabase, date, patch);
}

export async function deleteBodyAction(id: string): Promise<Result<{ deleted: boolean }>> {
  if (!isUuid(id)) return fail("bad_input");
  const s = await loggedIn();
  if (!s) return fail("not_logged_in");
  return deleteBodyRecord(s.supabase, id);
}

export async function saveProfileAction(p: ProfilePatch): Promise<Result<null>> {
  const s = await loggedIn();
  if (!s) return fail("not_logged_in");
  const profile = await fetchBodyProfile(s.supabase);
  if (!profile.ok) return fail("load_failed");
  const todayYm = toLocalInputs(new Date().toISOString(), profile.data.timezone).date.slice(0, 7);
  const clean: ProfilePatch = {
    heightCm: p?.heightCm ?? null,
    birthMonth: p?.birthMonth ?? null,
    sex: p?.sex ?? null,
  };
  const bad = checkProfilePatch(clean, todayYm);
  if (bad) return fail(bad);
  return updateBodyProfile(s.supabase, s.userId, clean);
}
