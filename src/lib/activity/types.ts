// 運動記録（手順9-5）：種類の一覧・きつさの言葉・7日間の集計など（計算だけ。画面とテストの両方から使う）
//
// * 種類は英語の札（activity_code）で保存し、日本語の表示名はここで付ける（表記ゆれを防ぐ。表示名を変えても集計は崩れない）
// * 札の一覧は DB の決まり（supabase/migrations/20261209000100_activities.sql）と同じにすること
// * 自由入力が標準の名前と同じ（前後の空白・英字の大文字小文字は無視）なら、標準の種類として扱う。似た名前は変えない

export type ActivityGroup = "aerobic" | "gym" | "sports" | "flexibility" | "other";
// 自由入力の運動に選べるグループ（未選択は「その他」）
export type CustomGroup = "aerobic" | "sports" | "flexibility" | "other";

export const GROUP_LABEL: Record<ActivityGroup, string> = {
  aerobic: "有酸素運動",
  gym: "ジムでの運動",
  sports: "スポーツ",
  flexibility: "柔軟運動",
  other: "その他",
};
export const CUSTOM_GROUPS: CustomGroup[] = ["aerobic", "sports", "flexibility", "other"];
export const CUSTOM_GROUP_LABEL: Record<CustomGroup, string> = {
  aerobic: "有酸素",
  sports: "スポーツ",
  flexibility: "柔軟",
  other: "その他",
};

export const STANDARD_ACTIVITIES = [
  { code: "walking", label: "ウォーキング", group: "aerobic" },
  { code: "running", label: "ランニング", group: "aerobic" },
  { code: "cycling", label: "自転車", group: "aerobic" },
  { code: "swimming", label: "水泳", group: "aerobic" },
  { code: "treadmill", label: "トレッドミル", group: "gym" },
  { code: "exercise_bike", label: "エアロバイク", group: "gym" },
  { code: "gym_cardio_other", label: "その他の有酸素運動", group: "gym" },
  { code: "futsal_soccer", label: "フットサル・サッカー", group: "sports" },
  { code: "tennis", label: "テニス", group: "sports" },
  { code: "basketball", label: "バスケットボール", group: "sports" },
  { code: "badminton", label: "バドミントン", group: "sports" },
  { code: "baseball", label: "野球", group: "sports" },
  { code: "volleyball", label: "バレーボール", group: "sports" },
  { code: "stretching", label: "ストレッチ", group: "flexibility" },
  { code: "yoga", label: "ヨガ", group: "flexibility" },
  { code: "pilates", label: "ピラティス", group: "flexibility" },
] as const satisfies readonly { code: string; label: string; group: ActivityGroup }[];

export type StandardCode = (typeof STANDARD_ACTIVITIES)[number]["code"];
export type ActivityCode = StandardCode | "other";
export const ACTIVITY_CODES: ActivityCode[] = [...STANDARD_ACTIVITIES.map((a) => a.code), "other"];

const STANDARD_BY_CODE = new Map<string, { code: StandardCode; label: string; group: ActivityGroup }>(
  STANDARD_ACTIVITIES.map((a) => [a.code, a]),
);

// 記録がまだない人に出す「よく使う運動」
export const DEFAULT_QUICK: StandardCode[] = ["walking", "running", "cycling", "stretching", "treadmill", "exercise_bike"];
export const QUICK_MAX = 6;
export const DEFAULT_MINUTES = 30;
export const MINUTES_MIN = 1;
export const MINUTES_MAX = 600;
export const MINUTES_STEP = 5;
export const CUSTOM_NAME_MAX = 50;

// きつさ（本人の感じ方。医学的な運動強度ではない）
export const INTENSITY: Record<1 | 2 | 3, { label: string; hint: string }> = {
  1: { label: "楽", hint: "余裕を持って続けられる" },
  2: { label: "ややきつい", hint: "少し負担を感じる" },
  3: { label: "きつい", hint: "強い負担を感じる" },
};

export type ActivityRecord = {
  id: string;
  doneOn: string; // YYYY-MM-DD（その人の時間帯での日付）
  code: ActivityCode;
  customName: string | null; // 自由入力の名前（「その他」のときだけ）
  customGroup: CustomGroup | null; // 自由入力のグループ（「その他」のときだけ）
  minutes: number;
  intensity: 1 | 2 | 3;
  createdAt: string;
};

// 種類の選び方（画面のボタン1つ分）
export type ActivityChoice = { code: ActivityCode; customName: string | null; customGroup: CustomGroup | null };

// 前後の空白（全角も）を取る
export function trimName(s: string) {
  return s.replace(/^[\s　]+|[\s　]+$/g, "");
}

// 自由入力の名前が標準の名前と同じなら、その札（前後の空白・英字の大文字小文字は無視。似た名前は変えない）
export function standardCodeFor(name: string): StandardCode | null {
  const n = trimName(name).toLowerCase();
  if (!n) return null;
  return STANDARD_ACTIVITIES.find((a) => a.label.toLowerCase() === n)?.code ?? null;
}

export function isActivityCode(v: unknown): v is ActivityCode {
  return typeof v === "string" && (ACTIVITY_CODES as string[]).includes(v);
}

export function groupOf(c: { code: ActivityCode; customGroup: CustomGroup | null }): ActivityGroup {
  if (c.code === "other") return c.customGroup ?? "other";
  return STANDARD_BY_CODE.get(c.code)?.group ?? "other";
}

export function activityName(c: { code: ActivityCode; customName: string | null }) {
  if (c.code === "other") return c.customName ?? "その他";
  return STANDARD_BY_CODE.get(c.code)?.label ?? c.code;
}

// 同じ種類かどうかを見る鍵（自由入力は名前ごと）
export function activityKey(c: { code: ActivityCode; customName: string | null }) {
  return c.code === "other" ? `other:${c.customName ?? ""}` : c.code;
}

// 新しい順：日付 → 登録した時刻
export function sortRecords(rs: ActivityRecord[]) {
  return [...rs].sort((a, b) =>
    a.doneOn !== b.doneOn ? (a.doneOn < b.doneOn ? 1 : -1) : a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0,
  );
}

// よく使う運動：最近記録した種類を新しい順に（自由入力も入る。グループは前回のもの）。足りなければ決まった6つで埋める
export function quickChoices(sorted: ActivityRecord[], max = QUICK_MAX): ActivityChoice[] {
  const out: ActivityChoice[] = [];
  const seen = new Set<string>();
  for (const r of sorted) {
    const k = activityKey(r);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ code: r.code, customName: r.customName, customGroup: r.customGroup });
    if (out.length >= max) return out;
  }
  for (const code of DEFAULT_QUICK) {
    if (seen.has(code)) continue;
    seen.add(code);
    out.push({ code, customName: null, customGroup: null });
    if (out.length >= max) break;
  }
  return out;
}

// 過去に自由入力した運動（新しい順。グループは前回のもの）
export function customChoices(sorted: ActivityRecord[]): ActivityChoice[] {
  const out: ActivityChoice[] = [];
  const seen = new Set<string>();
  for (const r of sorted) {
    if (r.code !== "other" || !r.customName) continue;
    const k = activityKey(r);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ code: "other", customName: r.customName, customGroup: r.customGroup });
  }
  return out;
}

// その種類の前回の時間（なければ null）
export function lastMinutesFor(sorted: ActivityRecord[], c: { code: ActivityCode; customName: string | null }) {
  const k = activityKey(c);
  return sorted.find((r) => activityKey(r) === k)?.minutes ?? null;
}

// 日付を n 日ずらす（YYYY-MM-DD のまま計算。時間帯の影響を受けない）
export function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// 直近7日間（今日を含む）の合計
export function sevenDaySummary(records: ActivityRecord[], today: string) {
  const from = addDays(today, -6);
  const inRange = records.filter((r) => r.doneOn >= from && r.doneOn <= today);
  return { from, to: today, minutes: inRange.reduce((s, r) => s + r.minutes, 0), count: inRange.length };
}

// 「12月3日」
export function monthDay(date: string) {
  const [, m, d] = date.split("-").map(Number);
  return `${m}月${d}日`;
}

// 「12月3日〜12月9日」（年が違うときは年もつける）
export function periodLabel(from: string, to: string) {
  if (from.slice(0, 4) !== to.slice(0, 4)) return `${Number(from.slice(0, 4))}年${monthDay(from)}〜${Number(to.slice(0, 4))}年${monthDay(to)}`;
  return `${monthDay(from)}〜${monthDay(to)}`;
}

// 「12月9日（火）」。今年でなければ年もつける
export function dayLabel(date: string, today: string) {
  const [y, m, d] = date.split("-").map(Number);
  const week = "日月火水木金土"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${date.slice(0, 4) === today.slice(0, 4) ? "" : `${y}年`}${m}月${d}日（${week}）`;
}

// 時間の入力のたしかめ：1〜600の整数
export function isMinutes(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= MINUTES_MIN && v <= MINUTES_MAX;
}
export function isIntensity(v: unknown): v is 1 | 2 | 3 {
  return v === 1 || v === 2 || v === 3;
}
