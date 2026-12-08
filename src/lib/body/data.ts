// 体重・体組成の読み書き（サーバーの処理と、確認用スクリプトの両方から使う）
//   * 誰の記録かは画面から送らない。DB がログイン中の人を使う（RLS）。
//   * 同じ日の保存は DB の関数 save_body_record で行う
//     （supabase/migrations/20261208000000_body_composition.sql）。
//     送った項目だけ変わり、null を送った項目だけ消える。
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BodyRecord, MuscleKind, ProfileSex, ScaleVerdict } from "./judge.ts";

export type Result<T> = { ok: true; data: T } | { ok: false; code: string };

export type BodyProfileRow = {
  timezone: string;
  heightCm: number | null;
  birthMonth: string | null; // YYYY-MM-01
  sex: ProfileSex | null;
};

export const DEVICE_MAKERS = ["tanita", "omron", "inbody", "panasonic", "other"] as const;
export type DeviceMaker = (typeof DEVICE_MAKERS)[number];
export const DEVICE_MAKER_LABEL: Record<DeviceMaker, string> = {
  tanita: "タニタ",
  omron: "オムロン",
  inbody: "InBody",
  panasonic: "パナソニック",
  other: "その他",
};
export const MUSCLE_KINDS: MuscleKind[] = ["muscle_mass_kg", "skeletal_muscle_pct", "smi"];
export const SCALE_VERDICTS: ScaleVerdict[] = ["low", "normal", "high", "unknown"];

// 画面から送る「変える項目だけ」の形。鍵がない＝そのまま、null＝消す
export type BodyPatch = {
  weight_kg?: number;
  body_fat_pct?: number | null;
  height_cm?: number | null;
  device_maker?: DeviceMaker | null;
  device_model?: string | null;
  muscles?: Partial<Record<MuscleKind, { value: number; scale_verdict?: ScaleVerdict | null } | null>>;
};

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const decimals = (v: number) => (String(v).split(".")[1] ?? "").length;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isDate(v: unknown): v is string {
  if (typeof v !== "string" || !DATE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= "2000-01-01";
}

// 入力のたしかめ（DB でもたしかめるが、先に分かりやすく止める）。問題がなければ null
export function checkPatch(p: BodyPatch, weightForMuscle: number | null): string | null {
  if (typeof p !== "object" || p === null) return "bad_input";
  const keys = Object.keys(p);
  if (keys.some((k) => !["weight_kg", "body_fat_pct", "height_cm", "device_maker", "device_model", "muscles"].includes(k))) {
    return "bad_input";
  }
  if ("weight_kg" in p) {
    if (!isNum(p.weight_kg) || p.weight_kg < 20 || p.weight_kg > 300 || decimals(p.weight_kg) > 2) return "bad_weight";
  }
  if ("body_fat_pct" in p && p.body_fat_pct !== null) {
    if (!isNum(p.body_fat_pct) || p.body_fat_pct < 1 || p.body_fat_pct > 75 || decimals(p.body_fat_pct) > 1) return "bad_body_fat";
  }
  if ("height_cm" in p && p.height_cm !== null) {
    if (!isNum(p.height_cm) || p.height_cm < 100 || p.height_cm > 250 || decimals(p.height_cm) > 1) return "bad_height";
  }
  if ("device_maker" in p && p.device_maker !== null && !DEVICE_MAKERS.includes(p.device_maker as DeviceMaker)) return "bad_input";
  if ("device_model" in p && p.device_model !== null) {
    if (typeof p.device_model !== "string" || p.device_model.trim().length < 1 || p.device_model.length > 50) return "bad_model";
  }
  if ("muscles" in p) {
    if (typeof p.muscles !== "object" || p.muscles === null) return "bad_input";
    for (const [k, m] of Object.entries(p.muscles)) {
      if (!MUSCLE_KINDS.includes(k as MuscleKind)) return "bad_input";
      if (m === null) continue;
      if (typeof m !== "object" || !isNum(m.value) || decimals(m.value) > 2) return "bad_muscle";
      const [min, max] = k === "muscle_mass_kg" ? [5, 150] : k === "skeletal_muscle_pct" ? [5, 60] : [2, 20];
      if (m.value < min || m.value > max) return "bad_muscle";
      if (k === "muscle_mass_kg" && weightForMuscle !== null && m.value >= weightForMuscle) return "muscle_over_weight";
      if (m.scale_verdict !== undefined && m.scale_verdict !== null) {
        if (k !== "muscle_mass_kg" || !SCALE_VERDICTS.includes(m.scale_verdict)) return "bad_input";
      }
    }
  }
  return null;
}

function errorCode(e: { message?: string; code?: string } | null): string {
  const m = e?.message ?? "";
  for (const c of ["weight_required", "future_date", "muscle_over_weight", "not_logged_in", "bad_input"]) {
    if (m.includes(c)) return c;
  }
  if (e?.code === "23514" || e?.code === "22P02" || e?.code === "22003") return "bad_input";
  return "save_failed";
}

const RECORD_COLUMNS =
  "id, measured_on, weight_kg, body_fat_pct, height_cm, device_maker, device_model, body_muscle_values(kind, value, scale_verdict)";

export function toRecord(row: Record<string, unknown>): BodyRecord {
  const muscles = (row.body_muscle_values as Record<string, unknown>[] | null) ?? [];
  return {
    id: String(row.id),
    measuredOn: String(row.measured_on),
    weightKg: Number(row.weight_kg),
    bodyFatPct: num(row.body_fat_pct),
    heightCm: num(row.height_cm),
    deviceMaker: (row.device_maker as string | null) ?? null,
    deviceModel: (row.device_model as string | null) ?? null,
    muscles: muscles
      .map((m) => ({
        kind: m.kind as MuscleKind,
        value: Number(m.value),
        scaleVerdict: (m.scale_verdict as ScaleVerdict | null) ?? null,
      }))
      .sort((a, b) => MUSCLE_KINDS.indexOf(a.kind) - MUSCLE_KINDS.indexOf(b.kind)),
  };
}

export async function fetchBodyProfile(client: SupabaseClient): Promise<Result<BodyProfileRow>> {
  const { data, error } = await client.from("profiles").select("timezone, height_cm, birth_month, sex").maybeSingle();
  if (error || !data) return { ok: false, code: "load_failed" };
  return {
    ok: true,
    data: {
      timezone: String(data.timezone ?? "Asia/Tokyo"),
      heightCm: num(data.height_cm),
      birthMonth: (data.birth_month as string | null) ?? null,
      sex: (data.sex as ProfileSex | null) ?? null,
    },
  };
}

// 新しい日付順。limit は件数（1〜1000）
export async function fetchBodyRecords(client: SupabaseClient, limit = 400): Promise<Result<BodyRecord[]>> {
  const { data, error } = await client
    .from("body_weights")
    .select(RECORD_COLUMNS)
    .order("measured_on", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 1000));
  if (error) return { ok: false, code: "load_failed" };
  return { ok: true, data: (data ?? []).map((r) => toRecord(r as Record<string, unknown>)) };
}

export async function fetchBodyRecordByDate(client: SupabaseClient, date: string): Promise<Result<BodyRecord | null>> {
  const { data, error } = await client.from("body_weights").select(RECORD_COLUMNS).eq("measured_on", date).maybeSingle();
  if (error) return { ok: false, code: "load_failed" };
  return { ok: true, data: data ? toRecord(data as Record<string, unknown>) : null };
}

export async function saveBodyRecord(client: SupabaseClient, date: string, patch: BodyPatch): Promise<Result<BodyRecord>> {
  const { data, error } = await client.rpc("save_body_record", { p_measured_on: date, p_patch: patch });
  if (error || !data) return { ok: false, code: errorCode(error) };
  const saved = await client.from("body_weights").select(RECORD_COLUMNS).eq("id", String(data)).single();
  if (saved.error || !saved.data) return { ok: false, code: "load_failed" };
  return { ok: true, data: toRecord(saved.data as Record<string, unknown>) };
}

export async function deleteBodyRecord(client: SupabaseClient, id: string): Promise<Result<{ deleted: boolean }>> {
  const { data, error } = await client.from("body_weights").delete().eq("id", id).select("id");
  if (error) return { ok: false, code: "delete_failed" };
  return { ok: true, data: { deleted: (data ?? []).length > 0 } };
}

export type ProfilePatch = { heightCm: number | null; birthMonth: string | null; sex: ProfileSex | null };

export function checkProfilePatch(p: ProfilePatch, todayYm: string): string | null {
  if (p.heightCm !== null && (!isNum(p.heightCm) || p.heightCm < 100 || p.heightCm > 250 || decimals(p.heightCm) > 1)) {
    return "bad_height";
  }
  if (p.birthMonth !== null) {
    if (typeof p.birthMonth !== "string" || !/^\d{4}-\d{2}-01$/.test(p.birthMonth)) return "bad_birth_month";
    const mm = Number(p.birthMonth.slice(5, 7));
    if (mm < 1 || mm > 12 || p.birthMonth < "1900-01-01" || p.birthMonth.slice(0, 7) > todayYm) return "bad_birth_month";
  }
  if (p.sex !== null && !["male", "female", "unspecified"].includes(p.sex)) return "bad_input";
  return null;
}

export async function updateBodyProfile(client: SupabaseClient, userId: string, p: ProfilePatch): Promise<Result<null>> {
  const { data, error } = await client
    .from("profiles")
    .update({ height_cm: p.heightCm, birth_month: p.birthMonth, sex: p.sex })
    .eq("id", userId)
    .select("id");
  if (error || (data ?? []).length === 0) return { ok: false, code: "save_failed" };
  return { ok: true, data: null };
}
