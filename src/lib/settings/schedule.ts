// 行ける曜日・時間帯・分け方の設定（フェーズ3 手順3-5-①、2026-12-27 本人承認）：選びかた・たしかめ・計算への渡し方。計算だけ
//
// 決まり
// * 設定していない人は初期値（毎日、平日 18:00〜22:00、土日 9:00〜21:00、分け方は全身。v1.8 と同じ）
// * 時刻は、その日の0時からの分。30分きざみで、24:00 まで。日をまたぐ時間帯は作れない
// * 祝日は、曜日どおりに扱う（月曜の祝日は平日）
// * 分け方は、週の回数を見て自動では変えない。本人が選んだときだけ変わる
// * 優先したい部位（手順3-5-②）は、時間が足りない日に先に残す部位。選ばなくてもよい（null）
// * 値の決まりは DB（supabase/migrations/20261227000000_gym_schedule.sql・20270102000000_gym_priority.sql）と同じにすること
import { DAY_NAMES, GROUPS, type Group } from "../engine/config.ts";
import type { Availability } from "../menu/availability.ts";

export type Split = "full" | "upper_lower";
export type TimeWindow = { from: number; to: number };
export type GymSchedule = { days: number[]; weekday: TimeWindow; weekend: TimeWindow; split: Split; priority: Group | null };

export const DEFAULT_SCHEDULE: GymSchedule = {
  days: [1, 2, 3, 4, 5, 6, 0],
  weekday: { from: 18 * 60, to: 22 * 60 },
  weekend: { from: 9 * 60, to: 21 * 60 },
  split: "full",
  priority: null,
};

// 画面の並び（月曜から）
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const DAY_CHOICES = DAY_ORDER.map((value) => ({ value, label: DAY_NAMES[value] }));
export const SPLIT_CHOICES: { value: Split; label: string; note: string }[] = [
  { value: "full", label: "全身", note: "1回で上半身も下半身もやる" },
  { value: "upper_lower", label: "上半身と下半身を交互", note: "前回が上半身なら、次は下半身" },
];
export const PRIORITY_CHOICES: { value: Group | null; label: string; note: string }[] = [
  { value: null, label: "とくになし", note: "足りない部位から残す" },
  { value: "push", label: "押す", note: "胸・肩・二の腕" },
  { value: "pull", label: "引く", note: "背中・力こぶ" },
  { value: "quad", label: "脚の前", note: "もも前" },
  { value: "post", label: "体の背面", note: "お尻・もも裏・腰" },
];

const STEP = 30;
const MIN_LENGTH = 60;
export const isWeekend = (day: number) => day === 0 || day === 6;
export const clockText = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
export const FROM_CHOICES = Array.from({ length: 47 }, (_, i) => i * STEP); // 0:00〜23:00
export const TO_CHOICES = Array.from({ length: 47 }, (_, i) => MIN_LENGTH + i * STEP); // 1:00〜24:00

export type ScheduleCheck = { ok: true; data: GymSchedule } | { ok: false; code: "bad_input" | "no_days" | "bad_weekday" | "bad_weekend" | "bad_split" | "bad_priority" };

function windowOf(v: unknown): TimeWindow | null {
  const { from, to } = (v ?? {}) as Record<string, unknown>;
  if (typeof from !== "number" || typeof to !== "number" || !Number.isInteger(from) || !Number.isInteger(to)) return null;
  if (from < 0 || to > 1440 || to - from < MIN_LENGTH || from % STEP !== 0 || to % STEP !== 0) return null;
  return { from, to };
}

/** 画面から来た値をたしかめる。曜日は重なりを除いて、月曜からの順にそろえる */
export function checkSchedule(input: unknown): ScheduleCheck {
  if (typeof input !== "object" || input === null) return { ok: false, code: "bad_input" };
  const v = input as Record<string, unknown>;
  if (!Array.isArray(v.days) || v.days.some((d) => !DAY_ORDER.includes(d as number))) return { ok: false, code: "bad_input" };
  const days = DAY_ORDER.filter((d) => (v.days as unknown[]).includes(d));
  if (days.length === 0) return { ok: false, code: "no_days" };
  const weekday = windowOf(v.weekday);
  if (!weekday) return { ok: false, code: "bad_weekday" };
  const weekend = windowOf(v.weekend);
  if (!weekend) return { ok: false, code: "bad_weekend" };
  if (v.split !== "full" && v.split !== "upper_lower") return { ok: false, code: "bad_split" };
  const priority = v.priority ?? null;
  if (priority !== null && !GROUPS.includes(priority as Group)) return { ok: false, code: "bad_priority" };
  return { ok: true, data: { days, weekday, weekend, split: v.split, priority: priority as Group | null } };
}

export const SCHEDULE_COLUMNS = "gym_days, gym_weekday_from, gym_weekday_to, gym_weekend_from, gym_weekend_to, gym_split, gym_priority";

export function scheduleToRow(s: GymSchedule) {
  return {
    gym_days: s.days,
    gym_weekday_from: s.weekday.from,
    gym_weekday_to: s.weekday.to,
    gym_weekend_from: s.weekend.from,
    gym_weekend_to: s.weekend.to,
    gym_split: s.split,
    gym_priority: s.priority,
  };
}

/** DB の1行 → 設定。まだ設定していなければ null */
export function scheduleFromRow(row: Record<string, unknown> | null | undefined): GymSchedule | null {
  if (!row || row.gym_days === null || row.gym_days === undefined) return null;
  const r = checkSchedule({
    days: row.gym_days,
    weekday: { from: row.gym_weekday_from, to: row.gym_weekday_to },
    weekend: { from: row.gym_weekend_from, to: row.gym_weekend_to },
    split: row.gym_split,
    priority: row.gym_priority,
  });
  return r.ok ? r.data : null;
}

const windowText = (w: TimeWindow) => `${clockText(w.from)}〜${clockText(w.to)}`;

/** 計算（engine）が読む形 */
export function toAvailability(s: GymSchedule): Availability {
  const engine = (w: TimeWindow) => `${clockText(w.from)}-${clockText(w.to)}`;
  return { days: s.days.map((d) => DAY_NAMES[d]).join(","), weekdayWindow: engine(s.weekday), weekendWindow: engine(s.weekend) };
}
export const splitForEngine = (s: Split) => (s === "upper_lower" ? "上下交互" : "全身");

/** 画面に出す言葉。行かない側の時間帯は出さない */
export function scheduleText(s: GymSchedule): string {
  const days = s.days.length === 7 ? "毎日" : s.days.map((d) => DAY_NAMES[d]).join("・");
  const parts = [days];
  if (s.days.some((d) => !isWeekend(d))) parts.push(`平日 ${windowText(s.weekday)}`);
  if (s.days.some(isWeekend)) parts.push(`土日 ${windowText(s.weekend)}`);
  return parts.join("／");
}

/** メニューの長さ（長い順）。時間帯や空きが短い日は、入る長さにする（手順3-5-②） */
export const SESSION_LENGTHS = [90, 60, 45];

/** その時間帯に入る長さ。45分も入らなければ null */
export const lengthIn = (windowMinutes: number, sessionMinutes: number): number | null =>
  windowMinutes >= sessionMinutes ? sessionMinutes : (SESSION_LENGTHS.find((m) => m < sessionMinutes && m <= windowMinutes) ?? null);

/** 1回の時間が時間帯に入りきらないときの知らせ（保存はできる。その日は、入る長さのメニューになる） */
export function scheduleWarnings(s: GymSchedule, sessionMinutes: number): string[] {
  const out: string[] = [];
  const note = (label: string, w: TimeWindow) => {
    const m = lengthIn(w.to - w.from, sessionMinutes);
    if (m !== sessionMinutes) out.push(`${label}の時間帯が、1回の時間（${sessionMinutes}分）より短いので、${m === null ? `${label}の候補は出ません。` : `${label}は${m}分のメニューになります。`}`);
  };
  if (s.days.some((d) => !isWeekend(d))) note("平日", s.weekday);
  if (s.days.some(isWeekend)) note("土日", s.weekend);
  return out;
}
