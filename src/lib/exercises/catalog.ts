// 種目の名前・記録方法・部位の決まり（画面・サーバー・テストで共通に使う）
//
// * 名前の「重複チェック用の形」は DB の public.exercise_name_key と同じ決まりにする
//   （supabase/migrations/20261214000000_exercise_catalog.sql）
//   - 全角と半角（NFKC）、英字の大文字と小文字、ひらがなとカタカナを同じとみなす
//   - 空白と「・」「-」などのつなぎ記号は無視する（長音「ー」は残す）
// * このファイルは Node.js からもそのまま読めるよう、型の書き方だけを使う。
import type { Equipment } from "../records/workout";

export type RecordType = "weight_reps" | "reps_only" | "time_only" | "assisted_reps";

export const RECORD_TYPES: RecordType[] = ["weight_reps", "reps_only", "time_only", "assisted_reps"];

export const RECORD_TYPE_LABEL: Record<RecordType, string> = {
  weight_reps: "重量＋回数",
  reps_only: "回数のみ",
  time_only: "時間のみ",
  assisted_reps: "補助重量＋回数",
};

export const RECORD_TYPE_HINT: Record<RecordType, string> = {
  weight_reps: "ふつうの筋トレ（バーベル・マシンなど）",
  reps_only: "自重の種目（腕立て伏せなど）",
  time_only: "秒数で記録（プランクなど）",
  assisted_reps: "補助の重さと回数（アシスト懸垂など。補助が軽いほどきつい）",
};

export const isRecordType = (v: unknown): v is RecordType =>
  typeof v === "string" && (RECORD_TYPES as string[]).includes(v);

// 器具から決まる記録方法の初期値（DB の決まりと同じ）
export function defaultRecordType(equipment: Equipment): RecordType {
  return equipment === "bodyweight" ? "reps_only" : "weight_reps";
}

// 重さの欄を使う記録方法か
export const usesWeight = (t: RecordType) => t === "weight_reps" || t === "assisted_reps";
// 回数の欄を使う記録方法か（あと何回＝RIR も回数の記録方法だけ）
export const usesReps = (t: RecordType) => t !== "time_only";

export type BodyPart =
  | "chest"
  | "shoulders"
  | "triceps"
  | "back"
  | "biceps"
  | "rear_delts"
  | "quads"
  | "adductors"
  | "glutes"
  | "hamstrings"
  | "calves"
  | "lower_back"
  | "abs"
  | "other";

export const BODY_PART_LABEL: Record<BodyPart, string> = {
  chest: "胸",
  shoulders: "肩",
  triceps: "二の腕（三頭）",
  back: "背中",
  biceps: "力こぶ（二頭）",
  rear_delts: "肩の後ろ",
  quads: "太もも前",
  adductors: "内もも",
  glutes: "お尻",
  hamstrings: "太もも裏",
  calves: "ふくらはぎ",
  lower_back: "腰",
  abs: "腹筋・体幹",
  other: "その他",
};

export const BODY_PARTS = Object.keys(BODY_PART_LABEL) as BodyPart[];

// ---------------------------------------------------------------------
// 名前の重複チェック用の形
// ---------------------------------------------------------------------
const JOINERS = /[\s　・‐‑‒–—―−_-]/gu;

export function exerciseNameKey(name: string): string {
  const lowered = (name ?? "").normalize("NFKC").toLowerCase();
  let out = "";
  for (const ch of lowered) {
    const c = ch.codePointAt(0)!;
    // ひらがな（ぁ〜ゖ）→ カタカナ（ァ〜ヶ）
    out += c >= 0x3041 && c <= 0x3096 ? String.fromCodePoint(c + 0x60) : ch;
  }
  return out.replace(JOINERS, "");
}

// 名前の前後の空白（全角も）を取る。DB でも同じように取る
export const trimName = (name: string) => (name ?? "").replace(/^[\s　]+|[\s　]+$/gu, "");

export const NAME_MAX = 50;
export const OWN_EXERCISE_LIMIT = 1000;

// ---------------------------------------------------------------------
// 検索：名前・別名・器具の名前のどれかに、検索の言葉（重複チェック用の形）が入っているか
//   「スミスベンチ」のように器具と名前をつなげた言葉でも見つかる
// ---------------------------------------------------------------------
export function matchesQuery(
  exercise: { name: string; aliases: string[]; equipmentLabel: string },
  query: string,
): boolean {
  const q = exerciseNameKey(query);
  if (q === "") return true;
  const name = exerciseNameKey(exercise.name);
  const label = exerciseNameKey(exercise.equipmentLabel);
  const keys = [name, label, label + name, name + label, ...exercise.aliases.map(exerciseNameKey)];
  return keys.some((k) => k.includes(q));
}

// ---------------------------------------------------------------------
// 時間（秒）を画面の言葉にする：45 → 「45秒」、90 → 「1分30秒」
// ---------------------------------------------------------------------
export function formatDuration(sec: number): string {
  const s = Math.round(sec);
  if (s < 60) return `${s}秒`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r === 0 ? `${m}分` : `${m}分${r}秒`;
}

export const DURATION_MAX_SEC = 7200;
export const WEIGHT_STEP_CHOICES = [0.5, 1, 1.25, 2, 2.5, 5];
