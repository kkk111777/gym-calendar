"use server";

// カレンダー：見ている期間の分を読む（サーバー側で動く。見るだけ）
import { loadCalendarRange, type Result } from "@/lib/calendar/data";
import type { Entry } from "@/lib/calendar/entries";
import { rangeFromView } from "@/lib/calendar/entries";
import { createClient } from "@/lib/supabase/server";

export async function loadCalendarAction(startStr: string, endStr: string): Promise<Result<Entry[]>> {
  if (typeof startStr !== "string" || typeof endStr !== "string") return { ok: false, code: "bad_input" };
  const range = rangeFromView(startStr, endStr);
  if (!range) return { ok: false, code: "bad_range" };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return { ok: false, code: "not_logged_in" };

  const { data: p } = await supabase.from("profiles").select("timezone").maybeSingle();
  const timeZone = String(p?.timezone ?? "Asia/Tokyo");
  return loadCalendarRange(supabase, range.from, range.to, timeZone);
}
