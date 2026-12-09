"use server";

// 初回設定の答えを保存する（サーバー側で動く）
// 画面から来た値は、ここでもう一度たしかめる（DB の決まりと RLS が最後の守り）。
import { saveSettings, type Result } from "@/lib/settings/data";
import { checkAnswers, type SettingsAnswers } from "@/lib/settings/types";
import { createClient } from "@/lib/supabase/server";

export async function saveSettingsAction(answers: SettingsAnswers): Promise<Result<SettingsAnswers>> {
  const checked = checkAnswers(answers);
  if (!checked.ok) return checked;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { ok: false, code: "not_logged_in" };
  return saveSettings(supabase, checked.data);
}
