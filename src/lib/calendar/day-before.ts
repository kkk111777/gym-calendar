// 前日チェックの案内（フェーズ2 手順2-5、2026-12-23 本人承認）：ホームに出す「明日はジムの予定です」
//
// 決まり
// * 日付はその人の時間帯で決める（今日・明日）
// * 明日に「始まる」ジム予定だけを数える（日をまたぐ予定は始まる日）
// * 毎週の予定も数える。「この予定のみ」で消した回は calendar_items が出さないので数えない
// * 空いていない時間（busy）は数えない。もう記録とつながった回（完了）も数えない
// * 前日チェックは日付で管理：今日の日付の day_before 記録があれば「記録済み」
// * 通知はしない（ホームを開いたときに出すだけ）。DB の変更なし
import type { SupabaseClient } from "@supabase/supabase-js";
import { toLocalInputs } from "../records/time.ts";
import { addDays, type CalendarRow } from "./entries.ts";
import { toRow } from "./data.ts";

export type TomorrowPlan = { title: string; startsAt: string; endsAt: string | null };

export type DayBeforeGuide = {
  today: string;
  tomorrow: string;
  plans: TomorrowPlan[]; // 明日のジム予定（始まる時刻の順）。なければ空
  checked: boolean; // 今日の前日チェックを記録済みか
};

// 計算だけ（テストで使う）
export function pickTomorrowPlans(rows: CalendarRow[], tomorrow: string): TomorrowPlan[] {
  return rows
    .filter((r) => r.kind === "gym" && r.startDate === tomorrow && r.status !== "done" && r.startsAt)
    .map((r) => ({ title: r.title, startsAt: r.startsAt as string, endsAt: r.endsAt }))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export function localToday(now: Date, timeZone: string) {
  return toLocalInputs(now.toISOString(), timeZone).date;
}

export async function loadDayBeforeGuide(
  client: SupabaseClient,
  timeZone: string,
  now = new Date(),
): Promise<{ ok: true; data: DayBeforeGuide } | { ok: false; code: string }> {
  const today = localToday(now, timeZone);
  const tomorrow = addDays(today, 1);
  const [items, logs] = await Promise.all([
    client.rpc("calendar_items", { p_from: tomorrow, p_to: tomorrow }),
    client.from("condition_logs").select("id").eq("kind", "day_before").eq("log_date", today).limit(1),
  ]);
  if (items.error || logs.error) return { ok: false, code: "load_failed" };
  const rows = ((items.data ?? []) as Record<string, unknown>[]).map(toRow);
  return { ok: true, data: { today, tomorrow, plans: pickTomorrowPlans(rows, tomorrow), checked: (logs.data ?? []).length > 0 } };
}
