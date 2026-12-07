// 過去の記録の画面で共通に読むもの（サーバー側だけで使う）
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Equipment, Location } from "@/lib/records/workout";
import type { ExerciseItem } from "../record/record-app";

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
      .select("id, name, equipment, weight_step_kg, for_home, created_by, archived_at")
      .order("created_by", { ascending: true, nullsFirst: true })
      .order("id", { ascending: true }),
    supabase.from("exercise_preferences").select("exercise_id, weight_step_kg, is_favorite"),
  ]);
  if ([profile, settings, exercises, prefs].some((r) => r.error)) return null;

  const prefMap = new Map((prefs.data ?? []).map((p) => [String(p.exercise_id), p]));
  const items: ExerciseItem[] = (exercises.data ?? []).map((e) => {
    const pref = prefMap.get(String(e.id));
    return {
      id: String(e.id),
      name: String(e.name),
      equipment: e.equipment as Equipment,
      step: Number(pref?.weight_step_kg ?? e.weight_step_kg),
      forHome: Boolean(e.for_home),
      isOwn: e.created_by !== null,
      isFavorite: Boolean(pref?.is_favorite),
      archived: e.archived_at !== null,
    };
  });
  const settingsLocation = settings.data?.location as "gym" | "home" | "both" | undefined;
  return {
    timezone: String(profile.data?.timezone ?? "Asia/Tokyo"),
    exercises: items,
    homeEquipment: (settings.data?.home_equipment as string[] | null | undefined) ?? null,
    defaultLocation: settingsLocation === "home" ? "home" : "gym",
  };
}
