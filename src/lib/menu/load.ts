// 提案の計算に使う記録を DB から読む（フェーズ3 手順3-2）。
//   * 誰の記録かは渡さない。DB がログイン中の人の分だけを返す（RLS）
//   * 1つでも読めなければ失敗にする（足りない記録で間違った提案をしないため）
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "../calendar/entries.ts";
import { toLog } from "../condition/data.ts";
import { PREFERENCE_COLUMNS, EXERCISE_COLUMNS, toExerciseItems } from "../exercises/items.ts";
import { toLocalInputs } from "../records/time.ts";
import { SET_COLUMNS, toSet } from "../records/workout.ts";
import type { Goal } from "../settings/types.ts";
import { toMenuInput, type MenuInput, type MenuSource } from "./convert.ts";

type Row = Record<string, unknown>;
type Page = PromiseLike<{ data: unknown; error: unknown }>;

const PAGE = 500; // DB が1回に返すのは1000件まで
const RECENT_DAYS = 35; // 体重・運動は直近2週間の比較だけに使うので、少し余裕を持たせて読む

async function readAll(page: (from: number, to: number) => Page): Promise<Row[]> {
  const out = new Map<string, Row>(); // 読んでいる間に記録が増えても、同じ行を2回数えない
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as Row[];
    for (const r of rows) out.set(String(r.id), r);
    if (rows.length < PAGE) return [...out.values()];
  }
}

function validTimeZone(v: unknown): string {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: String(v) });
    return v ? String(v) : "Asia/Tokyo";
  } catch {
    return "Asia/Tokyo";
  }
}

export async function loadMenuSource(client: SupabaseClient, now = new Date()): Promise<{ ok: true; data: MenuSource } | { ok: false; code: string }> {
  try {
    const profile = await client.from("profiles").select("timezone").maybeSingle();
    if (profile.error) throw profile.error;
    const timeZone = validTimeZone(profile.data?.timezone);
    const since = addDays(toLocalInputs(now.toISOString(), timeZone).date, -RECENT_DAYS);

    const [settings, exercises, prefs, sessions, conditions, weights, activities] = await Promise.all([
      client.from("user_settings").select("goal").maybeSingle(),
      readAll((a, b) => client.from("exercises").select(`${EXERCISE_COLUMNS}, push, pull, legs_front, posterior`).order("id").range(a, b)),
      readAll((a, b) =>
        client.from("exercise_preferences").select(`id:exercise_id, ${PREFERENCE_COLUMNS}`).order("exercise_id").range(a, b),
      ),
      readAll((a, b) =>
        client
          .from("workout_sessions")
          .select(`id, ended_at, workout_sets(${SET_COLUMNS})`)
          .not("ended_at", "is", null)
          .order("started_at")
          .order("id")
          .range(a, b),
      ),
      readAll((a, b) =>
        client
          .from("condition_logs")
          .select("id, kind, log_date, session_id, logged_at, sleep_hours, fatigue, soreness")
          .order("logged_at")
          .order("id")
          .range(a, b),
      ),
      readAll((a, b) => client.from("body_weights").select("id, measured_on, weight_kg").gte("measured_on", since).order("id").range(a, b)),
      readAll((a, b) => client.from("activities").select("id, done_on, minutes").gte("done_on", since).order("id").range(a, b)),
    ]);
    if (settings.error) throw settings.error;

    const groups = new Map(exercises.map((e) => [String(e.id), e]));
    return {
      ok: true,
      data: {
        timeZone,
        goal: (settings.data?.goal as Goal | undefined) ?? null,
        exercises: toExerciseItems(exercises, prefs).map((e) => {
          const g = groups.get(e.id) as Row;
          return {
            id: e.id,
            name: e.name,
            equipment: e.equipment,
            isOwn: e.isOwn,
            recordType: e.recordType,
            step: e.step,
            push: Number(g.push),
            pull: Number(g.pull),
            legsFront: Number(g.legs_front),
            posterior: Number(g.posterior),
          };
        }),
        sessions: sessions.map((s) => ({
          id: String(s.id),
          endedAt: (s.ended_at as string | null) ?? null,
          sets: ((s.workout_sets ?? []) as Row[]).map(toSet),
        })),
        conditions: conditions.map(toLog),
        weights: weights.map((w) => ({ measuredOn: String(w.measured_on), weightKg: Number(w.weight_kg) })),
        activities: activities.map((a) => ({ doneOn: String(a.done_on), minutes: Number(a.minutes) })),
      },
    };
  } catch {
    return { ok: false, code: "load_failed" };
  }
}

export async function loadMenuInput(client: SupabaseClient, now = new Date()): Promise<{ ok: true; data: MenuInput } | { ok: false; code: string }> {
  const src = await loadMenuSource(client, now);
  return src.ok ? { ok: true, data: toMenuInput(src.data) } : src;
}
