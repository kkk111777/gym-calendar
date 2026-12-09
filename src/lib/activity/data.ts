// 運動記録の読み書き（サーバーの処理と、確認用スクリプトの両方から使う）
//   * 誰の記録かは画面から送らない。DB がログイン中の人を使う（RLS）。
//   * 保存は DB の関数 save_activity で行う（supabase/migrations/20261209000100_activities.sql）。
//     番号は画面が先に作る。同じ番号で何回送っても1件のまま。
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActivityCode, ActivityRecord, CustomGroup } from "./types.ts";

export type Result<T> = { ok: true; data: T } | { ok: false; code: string };

export type ActivityInput = {
  id: string;
  doneOn: string;
  code: ActivityCode;
  customName: string | null;
  customGroup: CustomGroup | null;
  minutes: number;
  intensity: 1 | 2 | 3;
};

const COLUMNS = "id, done_on, activity_code, custom_name, custom_group, minutes, intensity, created_at";

export function toActivity(row: Record<string, unknown>): ActivityRecord {
  return {
    id: String(row.id),
    doneOn: String(row.done_on),
    code: row.activity_code as ActivityCode,
    customName: (row.custom_name as string | null) ?? null,
    customGroup: (row.custom_group as CustomGroup | null) ?? null,
    minutes: Number(row.minutes),
    intensity: Number(row.intensity) as 1 | 2 | 3,
    createdAt: String(row.created_at),
  };
}

function errorCode(e: { message?: string; code?: string } | null): string {
  const m = e?.message ?? "";
  for (const c of ["custom_name_required", "future_date", "bad_date", "not_logged_in", "bad_input"]) {
    if (m.includes(c)) return c;
  }
  if (e?.code === "23514" || e?.code === "22P02" || e?.code === "22003") return "bad_input";
  return "save_failed";
}

// 新しい順（日付→登録した時刻）。limit は件数（1〜1000）
export async function fetchActivities(client: SupabaseClient, limit = 500): Promise<Result<ActivityRecord[]>> {
  const { data, error } = await client
    .from("activities")
    .select(COLUMNS)
    .order("done_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 1000));
  if (error) return { ok: false, code: "load_failed" };
  return { ok: true, data: (data ?? []).map((r) => toActivity(r as Record<string, unknown>)) };
}

export async function saveActivity(client: SupabaseClient, a: ActivityInput): Promise<Result<ActivityRecord>> {
  const { data, error } = await client.rpc("save_activity", {
    p_id: a.id,
    p_done_on: a.doneOn,
    p_code: a.code,
    p_custom_name: a.code === "other" ? a.customName : null,
    p_custom_group: a.code === "other" ? a.customGroup : null,
    p_minutes: a.minutes,
    p_intensity: a.intensity,
  });
  if (error || !data) return { ok: false, code: errorCode(error) };
  const saved = await client.from("activities").select(COLUMNS).eq("id", String(data)).single();
  if (saved.error || !saved.data) return { ok: false, code: "load_failed" };
  return { ok: true, data: toActivity(saved.data as Record<string, unknown>) };
}

export async function deleteActivity(client: SupabaseClient, id: string): Promise<Result<{ deleted: boolean }>> {
  const { data, error } = await client.from("activities").delete().eq("id", id).select("id");
  if (error) return { ok: false, code: "delete_failed" };
  return { ok: true, data: { deleted: (data ?? []).length > 0 } };
}
