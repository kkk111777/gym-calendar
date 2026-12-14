// 過去の記録の画面で共通に読むもの（サーバー側だけで使う）
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Location } from "@/lib/records/workout";
import { EXERCISE_COLUMNS, PREFERENCE_COLUMNS, toExerciseItems, type ExerciseItem } from "@/lib/exercises/items";

export type CommonData = {
  timezone: string;
  exercises: ExerciseItem[]; // しまった種目も入れる（昔の記録の名前を出すため）
  homeEquipment: string[] | null;
  defaultLocation: Location;
};

export async function loadCommon(supabase: SupabaseClient): Promise<CommonData | null> {
  const [profile, settings, exercises, prefs] = await Promise.all([
    supabase.from("profiles").select("timezone").maybeSingle(),
    supabase.from("user_settings").select("location, home_equipment").maybeSingle(),
    supabase
      .from("exercises")
      .select(EXERCISE_COLUMNS)
      .order("created_by", { ascending: true, nullsFirst: true })
      .order("id", { ascending: true }),
    supabase.from("exercise_preferences").select(PREFERENCE_COLUMNS),
  ]);
  if ([profile, settings, exercises, prefs].some((r) => r.error)) return null;

  const items: ExerciseItem[] = toExerciseItems(exercises.data ?? [], prefs.data ?? []);
  const settingsLocation = settings.data?.location as "gym" | "home" | "both" | undefined;
  return {
    timezone: String(profile.data?.timezone ?? "Asia/Tokyo"),
    exercises: items,
    homeEquipment: (settings.data?.home_equipment as string[] | null | undefined) ?? null,
    defaultLocation: settingsLocation === "home" ? "home" : "gym",
  };
}
