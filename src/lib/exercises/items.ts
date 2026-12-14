// 画面で使う「種目」の形を、DB の行から作る（記録画面と過去の記録の画面で共通）
//
// * 記録方法と刻みは「自分だけの設定（exercise_preferences）」があればそれを使い、
//   なければ種目の初めの値を使う
import type { Equipment } from "../records/workout";
import { isRecordType, type BodyPart, type RecordType } from "./catalog.ts";

export type ExerciseItem = {
  id: string;
  name: string;
  equipment: Equipment;
  bodyPart: BodyPart | null;
  aliases: string[]; // 検索用の別名（共通の種目だけ）
  step: number; // 使う刻み（自分の刻み、なければ種目の初めの値）
  baseStep: number; // 種目の初めの刻み
  customStep: number | null; // 自分だけの刻み（なし＝null）
  recordType: RecordType; // 使う記録方法
  baseRecordType: RecordType; // 種目の初めの記録方法
  customRecordType: RecordType | null; // 自分だけの記録方法（なし＝null）
  forGym: boolean;
  forHome: boolean;
  isOwn: boolean;
  isFavorite: boolean;
  archived?: boolean; // しまった種目（過去の記録の表示用。選ぶ一覧には出さない）
};

export const EXERCISE_COLUMNS =
  "id, name, equipment, body_part, record_type, search_aliases, weight_step_kg, for_gym, for_home, created_by, archived_at";
export const PREFERENCE_COLUMNS = "exercise_id, weight_step_kg, is_favorite, record_type";

type Row = Record<string, unknown>;

export function toExerciseItems(exercises: Row[], prefs: Row[]): ExerciseItem[] {
  const prefMap = new Map(prefs.map((p) => [String(p.exercise_id), p]));
  return exercises.map((e) => {
    const pref = prefMap.get(String(e.id));
    const baseRecordType: RecordType = isRecordType(e.record_type) ? e.record_type : "weight_reps";
    const item: ExerciseItem = {
      id: String(e.id),
      name: String(e.name),
      equipment: e.equipment as Equipment,
      bodyPart: (e.body_part as BodyPart | null) ?? null,
      aliases: Array.isArray(e.search_aliases) ? e.search_aliases.map(String) : [],
      step: 0,
      baseStep: Number(e.weight_step_kg),
      customStep: null,
      recordType: baseRecordType,
      baseRecordType,
      customRecordType: null,
      forGym: e.for_gym === undefined ? true : Boolean(e.for_gym),
      forHome: Boolean(e.for_home),
      isOwn: e.created_by !== null && e.created_by !== undefined,
      isFavorite: Boolean(pref?.is_favorite),
      archived: e.archived_at !== null && e.archived_at !== undefined,
    };
    return withPreference(item, {
      recordType: isRecordType(pref?.record_type) ? pref.record_type : null,
      weightStepKg: pref?.weight_step_kg === null || pref?.weight_step_kg === undefined ? null : Number(pref.weight_step_kg),
    });
  });
}

// 自分だけの設定を当てはめる（null＝種目の初めの値）
export function withPreference(
  item: ExerciseItem,
  pref: { recordType: RecordType | null; weightStepKg: number | null },
): ExerciseItem {
  return {
    ...item,
    customRecordType: pref.recordType,
    recordType: pref.recordType ?? item.baseRecordType,
    customStep: pref.weightStepKg,
    step: pref.weightStepKg ?? item.baseStep,
  };
}
