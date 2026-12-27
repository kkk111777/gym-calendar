"use server";

// 行ける曜日・時間帯・分け方を保存する。画面から来た値は、ここでもう一度たしかめる
import { saveSchedule, type Result } from "@/lib/settings/data";
import { checkSchedule, type GymSchedule } from "@/lib/settings/schedule";
import { createClient } from "@/lib/supabase/server";

export async function saveScheduleAction(input: GymSchedule): Promise<Result<GymSchedule>> {
  const checked = checkSchedule(input);
  if (!checked.ok) return checked;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { ok: false, code: "not_logged_in" };
  return saveSchedule(supabase, data.claims.sub, checked.data);
}
