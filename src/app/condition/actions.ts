"use server";

// 体調の記録：保存・消す（サーバー側で動く）
// 画面から来た値は、ここでもう一度たしかめる（DB の決まりと RLS が最後の守り）。
import { isDate } from "@/lib/body/data";
import {
  checkValues,
  deleteConditionLog,
  saveConditionLog,
  type ConditionLog,
  type ConditionValues,
  type Result,
  type SaveTarget,
} from "@/lib/condition/data";
import { isUuid } from "@/lib/records/workout";
import { toLocalInputs } from "@/lib/records/time";
import { createClient } from "@/lib/supabase/server";

const fail = (code: string) => ({ ok: false as const, code });

async function loggedIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ? supabase : null;
}

export async function saveConditionAction(
  target: SaveTarget,
  values: ConditionValues,
  overwrite: boolean,
): Promise<Result<ConditionLog>> {
  if (typeof target !== "object" || target === null) return fail("bad_input");
  const clean: ConditionValues = {
    sleepHours: values?.sleepHours ?? null,
    fatigue: values?.fatigue ?? null,
    soreness: values?.soreness ?? null,
  };
  const bad = checkValues(clean);
  if (bad) return fail(bad);

  const supabase = await loggedIn();
  if (!supabase) return fail("not_logged_in");

  let t: SaveTarget;
  if (target.kind === "day_before") {
    if (!isDate(target.logDate)) return fail("bad_date");
    // 未来の日付は止める（ユーザーの時間帯で数える）
    const { data: p } = await supabase.from("profiles").select("timezone").maybeSingle();
    const today = toLocalInputs(new Date().toISOString(), String(p?.timezone ?? "Asia/Tokyo")).date;
    if (target.logDate > today) return fail("future_date");
    t = { kind: "day_before", logDate: target.logDate };
  } else if (target.kind === "post_workout") {
    if (!isUuid(target.sessionId)) return fail("bad_input");
    t = { kind: "post_workout", sessionId: target.sessionId };
  } else {
    return fail("bad_input");
  }
  return saveConditionLog(supabase, t, clean, overwrite === true);
}

export async function deleteConditionAction(id: string): Promise<Result<{ deleted: boolean }>> {
  if (!isUuid(id)) return fail("bad_input");
  const supabase = await loggedIn();
  if (!supabase) return fail("not_logged_in");
  return deleteConditionLog(supabase, id);
}
