// 初回設定の5つの質問（手順10）：選びかた・言葉・入力のたしかめ（計算だけ。画面とテストの両方から使う）
//
// 決まり（要件定義書 2.11、2026-12-10 本人承認）
// * 5問：目的・経験・1回の時間（45/60/90分）・週の回数（1〜3回・4回以上）・場所（ジム/自宅/両方）
// * 場所が自宅・両方の人だけに「自宅にダンベルはありますか？」を聞く（ジムだけの人は聞かない＝null）
// * 答えていなくても記録はできる（ホームに案内を出すだけ）。答えはあとから何度でも直せる
// * コース（初心者／目標回数）はこの画面では変えない。最初は全員「初心者コース」
// * 値の一覧は DB の決まり（supabase/migrations/20261201000000_phase1_tables.sql と
//   20261203000000_exercise_equipment.sql）と同じにすること

export type Goal = "hypertrophy" | "strength" | "fat_loss" | "fitness" | "activity";
export type Experience = "none" | "under_1y" | "over_1y";
export type SessionMinutes = 45 | 60 | 90;
export type WeeklySessions = 1 | 2 | 3 | 4;
export type Location = "gym" | "home" | "both";

export type SettingsAnswers = {
  goal: Goal;
  experience: Experience;
  sessionMinutes: SessionMinutes;
  weeklySessions: WeeklySessions;
  location: Location;
  // 自宅にダンベルがあるか（ジムだけの人は null）
  homeDumbbells: boolean | null;
};

// 選びかたの一覧（並びは画面に出す順）
export const GOAL_CHOICES: { value: Goal; label: string }[] = [
  { value: "hypertrophy", label: "筋肉を大きくしたい" },
  { value: "strength", label: "力を強くしたい" },
  { value: "fat_loss", label: "やせたい" },
  { value: "fitness", label: "体力をつけたい" },
  { value: "activity", label: "運動不足を解消したい" },
];
export const EXPERIENCE_CHOICES: { value: Experience; label: string }[] = [
  { value: "none", label: "初めて" },
  { value: "under_1y", label: "1年未満" },
  { value: "over_1y", label: "1年以上" },
];
export const MINUTES_CHOICES: { value: SessionMinutes; label: string }[] = [
  { value: 45, label: "45分" },
  { value: 60, label: "60分" },
  { value: 90, label: "90分" },
];
export const WEEKLY_CHOICES: { value: WeeklySessions; label: string }[] = [
  { value: 1, label: "週1回" },
  { value: 2, label: "週2回" },
  { value: 3, label: "週3回" },
  { value: 4, label: "週4回以上" },
];
export const LOCATION_CHOICES: { value: Location; label: string }[] = [
  { value: "gym", label: "ジム" },
  { value: "home", label: "自宅" },
  { value: "both", label: "両方（ジムと自宅）" },
];
export const DUMBBELL_CHOICES: { value: boolean; label: string }[] = [
  { value: true, label: "ある" },
  { value: false, label: "ない" },
];

function labelOf<T>(list: { value: T; label: string }[], v: T): string {
  return list.find((c) => c.value === v)?.label ?? "—";
}

// 確認画面・ホームに出す「答えの一覧」
export function answerRows(a: SettingsAnswers): { question: string; answer: string }[] {
  const rows = [
    { question: "目的", answer: labelOf(GOAL_CHOICES, a.goal) },
    { question: "経験", answer: labelOf(EXPERIENCE_CHOICES, a.experience) },
    { question: "1回の時間", answer: labelOf(MINUTES_CHOICES, a.sessionMinutes) },
    { question: "週の回数", answer: labelOf(WEEKLY_CHOICES, a.weeklySessions) },
    { question: "場所", answer: labelOf(LOCATION_CHOICES, a.location) },
  ];
  if (a.location !== "gym") {
    rows.push({ question: "自宅のダンベル", answer: a.homeDumbbells === null ? "—" : labelOf(DUMBBELL_CHOICES, a.homeDumbbells) });
  }
  return rows;
}

// 場所を変えたとき：ジムだけならダンベルの答えは持たない。自宅・両方は前の答えを残す（なければ未回答）
export function withLocation(prevDumbbells: boolean | null, location: Location): boolean | null {
  return location === "gym" ? null : prevDumbbells;
}

const has = <T>(list: { value: T }[], v: unknown): v is T => list.some((c) => c.value === v);

// 画面・サーバーから来た答えをたしかめる。正しければ形をそろえて返し、だめなら理由の札を返す
export function checkAnswers(a: unknown): { ok: true; data: SettingsAnswers } | { ok: false; code: string } {
  if (typeof a !== "object" || a === null) return { ok: false, code: "bad_input" };
  const v = a as Record<string, unknown>;
  if (!has(GOAL_CHOICES, v.goal)) return { ok: false, code: "bad_goal" };
  if (!has(EXPERIENCE_CHOICES, v.experience)) return { ok: false, code: "bad_experience" };
  if (!has(MINUTES_CHOICES, v.sessionMinutes)) return { ok: false, code: "bad_minutes" };
  if (!has(WEEKLY_CHOICES, v.weeklySessions)) return { ok: false, code: "bad_weekly" };
  if (!has(LOCATION_CHOICES, v.location)) return { ok: false, code: "bad_location" };
  let homeDumbbells: boolean | null = null;
  if (v.location !== "gym") {
    if (typeof v.homeDumbbells !== "boolean") return { ok: false, code: "bad_dumbbells" };
    homeDumbbells = v.homeDumbbells;
  }
  return {
    ok: true,
    data: {
      goal: v.goal,
      experience: v.experience,
      sessionMinutes: v.sessionMinutes,
      weeklySessions: v.weeklySessions,
      location: v.location,
      homeDumbbells,
    },
  };
}

// DB の1行 ⇔ 答え
// home_equipment：null＝ジムだけ、[]＝自宅にダンベルなし、['dumbbell', …]＝ダンベルあり
export function toRow(a: SettingsAnswers) {
  return {
    goal: a.goal,
    experience: a.experience,
    session_minutes: a.sessionMinutes,
    weekly_sessions: a.weeklySessions,
    location: a.location,
    home_equipment: a.location === "gym" ? null : a.homeDumbbells ? ["dumbbell"] : [],
  };
}

export function fromRow(row: Record<string, unknown>): SettingsAnswers | null {
  const eq = row.home_equipment;
  const homeDumbbells = Array.isArray(eq) ? eq.includes("dumbbell") : null;
  const r = checkAnswers({
    goal: row.goal,
    experience: row.experience,
    sessionMinutes: Number(row.session_minutes),
    weeklySessions: Number(row.weekly_sessions),
    location: row.location,
    homeDumbbells,
  });
  return r.ok ? r.data : null;
}
