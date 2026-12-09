"use server";

// 運動記録：保存・消す（サーバー側で動く）
// 画面から来た値は、ここでもう一度たしかめる（DB の決まりと RLS が最後の守り）。
import { isDate } from "@/lib/body/data";
import { deleteActivity, saveActivity, type ActivityInput, type Result } from "@/lib/activity/data";
import {
  CUSTOM_GROUPS,
  CUSTOM_NAME_MAX,
  isActivityCode,
  isIntensity,
  isMinutes,
  trimName,
  type ActivityRecord,
  type CustomGroup,
} from "@/lib/activity/types";
import { isUuid } from "@/lib/records/workout";
import { toLocalInputs } from "@/lib/records/time";
import { createClient } from "@/lib/supabase/server";

const fail = (code: string) => ({ ok: false as const, code });

export async function saveActivityAction(input: ActivityInput): Promise<Result<ActivityRecord>> {
  if (typeof input !== "object" || input === null) return fail("bad_input");
  if (!isUuid(input.id)) return fail("bad_input");
  if (!isDate(input.doneOn)) return fail("bad_date");
  if (!isActivityCode(input.code)) return fail("bad_input");
  if (!isMinutes(input.minutes)) return fail("bad_minutes");
  if (!isIntensity(input.intensity)) return fail("intensity_required");

  let customName: string | null = null;
  let customGroup: CustomGroup | null = null;
  if (input.code === "other") {
    customName = typeof input.customName === "string" ? trimName(input.customName) : "";
    if (!customName) return fail("custom_name_required");
    if (customName.length > CUSTOM_NAME_MAX) return fail("custom_name_too_long");
    const g = input.customGroup;
    if (g !== null && g !== undefined && !CUSTOM_GROUPS.includes(g)) return fail("bad_input");
    customGroup = g ?? null; // 選ばなければ DB が「その他」にする
  }

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return fail("not_logged_in");

  // 未来の日付は止める（ユーザーの時間帯で数える。DB でも同じ判定をする）
  const { data: p } = await supabase.from("profiles").select("timezone").maybeSingle();
  const today = toLocalInputs(new Date().toISOString(), String(p?.timezone ?? "Asia/Tokyo")).date;
  if (input.doneOn > today) return fail("future_date");

  return saveActivity(supabase, {
    id: input.id,
    doneOn: input.doneOn,
    code: input.code,
    customName,
    customGroup,
    minutes: input.minutes,
    intensity: input.intensity,
  });
}

export async function deleteActivityAction(id: string): Promise<Result<{ deleted: boolean }>> {
  if (!isUuid(id)) return fail("bad_input");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return fail("not_logged_in");
  return deleteActivity(supabase, id);
}
