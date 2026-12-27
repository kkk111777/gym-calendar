// 初回設定の答え（user_settings）を読む・保存する
// RLS で自分の行しか見えない・足せない・直せない。消すことはできない（退会時に消える）。
import type { SupabaseClient } from "@supabase/supabase-js";
import { SCHEDULE_COLUMNS, scheduleFromRow, scheduleToRow, type GymSchedule } from "./schedule.ts";
import { fromRow, toRow, type SettingsAnswers } from "./types.ts";

export type Result<T> = { ok: true; data: T } | { ok: false; code: string };

const COLUMNS = "goal, experience, session_minutes, weekly_sessions, location, home_equipment";

// 答えがまだなければ data: null
export async function fetchSettings(client: SupabaseClient): Promise<Result<SettingsAnswers | null>> {
  const { data, error } = await client.from("user_settings").select(COLUMNS).maybeSingle();
  if (error) return { ok: false, code: "load_failed" };
  return { ok: true, data: data ? fromRow(data) : null };
}

// 初めてなら行を作り、もうあれば答えだけ書き換える（コース・週の目標には触らない）
export async function saveSettings(client: SupabaseClient, a: SettingsAnswers): Promise<Result<SettingsAnswers>> {
  const { data, error } = await client
    .from("user_settings")
    .upsert(toRow(a), { onConflict: "user_id" })
    .select(COLUMNS)
    .single();
  if (error || !data) return { ok: false, code: "save_failed" };
  const saved = fromRow(data);
  return saved ? { ok: true, data: saved } : { ok: false, code: "save_failed" };
}

// ---- 行ける曜日・時間帯・分け方（手順3-5-①）。profiles の自分の行に保存する。まだなら data: null
export async function fetchSchedule(client: SupabaseClient): Promise<Result<GymSchedule | null>> {
  const { data, error } = await client.from("profiles").select(SCHEDULE_COLUMNS).maybeSingle();
  if (error) return { ok: false, code: "load_failed" };
  return { ok: true, data: scheduleFromRow(data as Record<string, unknown> | null) };
}

export async function saveSchedule(client: SupabaseClient, userId: string, s: GymSchedule): Promise<Result<GymSchedule>> {
  const { data, error } = await client.from("profiles").update(scheduleToRow(s)).eq("id", userId).select(SCHEDULE_COLUMNS).maybeSingle();
  const saved = error ? null : scheduleFromRow(data as Record<string, unknown> | null);
  return saved ? { ok: true, data: saved } : { ok: false, code: "save_failed" };
}
