// 自分の種目（オリジナル種目）の読み書き（画面のサーバー処理と、確認用スクリプトの両方から使う）
//
// * 作る・直す・しまう・戻す・消すは、ログイン中の人の Supabase クライアントで行う。
//   本人だけが読める・直せる・消せるのは DB の RLS が守る（他人の種目は見えない）。
// * 名前の重複・共通の種目との重複・1人1000個までは DB のしかけでも止まる
//   （supabase/migrations/20261214000000_exercise_catalog.sql）。ここでは、止まった理由を
//   画面で使える合図（code）と「どの種目とぶつかったか」に変える。
// * 記録がある種目は完全には消せない（DB の決まり）。代わりにしまう（非表示）。戻せる。
// * このファイルは Node.js からもそのまま読めるよう、型の書き方だけを使う。
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Equipment, Result } from "../records/workout";
import {
  BODY_PARTS,
  exerciseNameKey,
  isRecordType,
  NAME_MAX,
  trimName,
  type BodyPart,
  type RecordType,
} from "./catalog.ts";
import {
  EXERCISE_COLUMNS,
  PREFERENCE_COLUMNS,
  toExerciseItems,
  type ExerciseItem,
} from "./items.ts";

const EQUIPMENTS: Equipment[] = [
  "barbell",
  "dumbbell",
  "smith_machine",
  "machine",
  "cable",
  "bodyweight",
  "other",
];

export type OwnExerciseInput = {
  name: string;
  equipment: Equipment;
  bodyPart: BodyPart;
  recordType: RecordType;
  forGym: boolean;
  forHome: boolean;
};

// 重複したときに返す、ぶつかった種目
export type Conflict = {
  id: string;
  name: string;
  equipment: Equipment;
  archived: boolean;
  isOwn: boolean;
};

export type OwnResult<T> =
  Result<T> | { ok: false; code: "duplicate"; conflict: Conflict };

// 入力のたしかめ（画面とサーバーの両方で使う）。問題なければ null
export function checkOwnExercise(v: OwnExerciseInput): string | null {
  const name = trimName(v?.name ?? "");
  if (name === "" || exerciseNameKey(name) === "")
    return "名前を入れてください。";
  if ([...name].length > NAME_MAX) return `名前は${NAME_MAX}文字までです。`;
  if (!EQUIPMENTS.includes(v.equipment)) return "器具を選んでください。";
  if (!BODY_PARTS.includes(v.bodyPart)) return "部位を選んでください。";
  if (!isRecordType(v.recordType)) return "記録方法を選んでください。";
  if (!v.forGym && !v.forHome) return "ジム・自宅のどちらかを選んでください。";
  return null;
}

function toRow(v: OwnExerciseInput) {
  return {
    name: trimName(v.name),
    equipment: v.equipment,
    body_part: v.bodyPart,
    record_type: v.recordType,
    for_gym: v.forGym,
    for_home: v.forHome,
  };
}

function plainCode(error: { message?: string; code?: string } | null): string {
  const m = error?.message ?? "";
  if (m.includes("too_many_exercises")) return "too_many";
  if (m.includes("empty_name")) return "bad_input";
  if (m.includes("記録がある種目は、器具を変えられません"))
    return "equipment_locked";
  if (error?.code === "23503") return "in_use"; // 記録で使っているので消せない
  if (error?.code === "42501") return "forbidden";
  if (error?.code === "23514") return "bad_input";
  return "failed";
}

// 名前（重複チェック用の形）と器具がぶつかる種目を探す：共通（名前・別名）→ 自分（しまった種目も）
async function findConflict(
  client: SupabaseClient,
  name: string,
  equipment: Equipment,
  exceptId: string | null,
): Promise<Conflict | null> {
  const key = exerciseNameKey(name);
  // 絞り込みの文字の中の " と \ は、前に \ を付けて送る
  const q = key.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const { data } = await client
    .from("exercises")
    .select(
      "id, name, equipment, created_by, archived_at, name_key, alias_keys",
    )
    .eq("equipment", equipment)
    .or(`name_key.eq."${q}",alias_keys.cs.{"${q}"}`);
  const rows = (data ?? []).filter((r) => r.id !== exceptId);
  // 共通の種目は名前か別名、自分の種目は名前だけでぶつかる
  const hit =
    rows.find((r) => r.created_by === null) ??
    rows.find((r) => r.created_by !== null && r.name_key === key);
  if (!hit) return null;
  return {
    id: String(hit.id),
    name: String(hit.name),
    equipment: hit.equipment as Equipment,
    archived: hit.archived_at !== null,
    isOwn: hit.created_by !== null,
  };
}

// 1つの種目を、画面の形（自分だけの設定つき）で読む
export async function fetchExerciseItem(
  client: SupabaseClient,
  id: string,
): Promise<Result<ExerciseItem>> {
  const [ex, pref] = await Promise.all([
    client.from("exercises").select(EXERCISE_COLUMNS).eq("id", id),
    client
      .from("exercise_preferences")
      .select(PREFERENCE_COLUMNS)
      .eq("exercise_id", id),
  ]);
  if (ex.error || pref.error) return { ok: false, code: "failed" };
  const rows = (ex.data ?? []) as unknown as Record<string, unknown>[];
  if (rows.length !== 1) return { ok: false, code: "not_found" };
  return {
    ok: true,
    data: toExerciseItems(
      rows,
      (pref.data ?? []) as unknown as Record<string, unknown>[],
    )[0],
  };
}

// 作る。id は画面で先に作って送る（送り直しても1つ）
export async function createOwnExercise(
  client: SupabaseClient,
  userId: string,
  id: string,
  v: OwnExerciseInput,
): Promise<OwnResult<ExerciseItem>> {
  // 送り直し：同じ番号がもうあれば、それを返す
  const again = await fetchExerciseItem(client, id);
  if (again.ok) return again;

  const { error } = await client
    .from("exercises")
    .insert({ id, created_by: userId, ...toRow(v) });
  if (error) {
    if (
      error.code === "23505" ||
      (error.message ?? "").includes("duplicate_common")
    ) {
      const conflict = await findConflict(client, v.name, v.equipment, null);
      if (conflict) return { ok: false, code: "duplicate", conflict };
    }
    return { ok: false, code: plainCode(error) };
  }
  return fetchExerciseItem(client, id);
}

// 直す（名前・器具・部位・記録方法・場所）。記録方法を直したら、自分だけの記録方法は消して、直した値を使う
export async function updateOwnExercise(
  client: SupabaseClient,
  id: string,
  v: OwnExerciseInput,
): Promise<OwnResult<ExerciseItem>> {
  const { data, error } = await client
    .from("exercises")
    .update(toRow(v))
    .eq("id", id)
    .not("created_by", "is", null)
    .select("id");
  if (error) {
    if (
      error.code === "23505" ||
      (error.message ?? "").includes("duplicate_common")
    ) {
      const conflict = await findConflict(client, v.name, v.equipment, id);
      if (conflict) return { ok: false, code: "duplicate", conflict };
    }
    return { ok: false, code: plainCode(error) };
  }
  if (!data || data.length !== 1) return { ok: false, code: "not_found" };
  await client
    .from("exercise_preferences")
    .update({ record_type: null })
    .eq("exercise_id", id);
  return fetchExerciseItem(client, id);
}

// しまう（非表示）・戻す
export async function setOwnExerciseArchived(
  client: SupabaseClient,
  id: string,
  archived: boolean,
): Promise<Result<ExerciseItem>> {
  const { data, error } = await client
    .from("exercises")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .not("created_by", "is", null)
    .select("id");
  if (error) return { ok: false, code: plainCode(error) };
  if (!data || data.length !== 1) return { ok: false, code: "not_found" };
  return fetchExerciseItem(client, id);
}

// 完全に消す（記録がない種目だけ。記録があれば in_use で止まる）
export async function deleteOwnExercise(
  client: SupabaseClient,
  id: string,
): Promise<Result<{ deleted: boolean }>> {
  const { data, error } = await client
    .from("exercises")
    .delete()
    .eq("id", id)
    .not("created_by", "is", null)
    .select("id");
  if (error) return { ok: false, code: plainCode(error) };
  return { ok: true, data: { deleted: (data ?? []).length === 1 } };
}

// 自分の種目の一覧（しまった種目も）と、それぞれの記録のセット数
export type OwnExerciseRow = { item: ExerciseItem; setCount: number };

export async function listOwnExercises(
  client: SupabaseClient,
): Promise<Result<OwnExerciseRow[]>> {
  const [ex, pref] = await Promise.all([
    client
      .from("exercises")
      .select(`${EXERCISE_COLUMNS}, workout_sets(count)`)
      .not("created_by", "is", null)
      .order("created_at", { ascending: false }),
    client.from("exercise_preferences").select(PREFERENCE_COLUMNS),
  ]);
  if (ex.error || pref.error) return { ok: false, code: "failed" };
  const rows = (ex.data ?? []) as unknown as Record<string, unknown>[];
  const items = toExerciseItems(
    rows,
    (pref.data ?? []) as unknown as Record<string, unknown>[],
  );
  return {
    ok: true,
    data: items.map((item, i) => {
      const c = rows[i].workout_sets as { count: number }[] | undefined;
      return { item, setCount: Number(c?.[0]?.count ?? 0) };
    }),
  };
}
