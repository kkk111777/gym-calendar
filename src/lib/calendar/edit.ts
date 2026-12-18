// 予定を作る・直す・動かすときの計算（フェーズ2 手順2-3、2026-12-18 本人承認）：計算だけ。画面・サーバー・テストから使う
//
// 決まり
// * 時刻は5分刻みで選ぶ。長さは 15・30・45・60・90・120分 から選ぶか、自分で入れる（5〜1440分）
// * 開始・終了・長さのつながり
//     開始を変える → 長さはそのまま、終了が動く
//     終了を変える → 開始はそのまま、長さが変わる
//     長さを変える → 開始はそのまま、終了が動く
//   （終了は「開始＋長さ」で決まる。終了は開始より後しか選べない＝おかしな入力にならない）
// * 繰り返し：曜日はいくつでも。開始日と終了日（終了日なしも可）
// * 重なり：ジム予定どうし、ジム予定と空いていない時間。終了＝次の開始はちょうど続いているだけ＝重なりではない
//   空いていない時間どうしは知らせない。知らせるだけで、保存は止めない
import { fromLocalInputs } from "../records/time.ts";
import { addDays } from "./entries.ts";

export type PlanKind = "gym" | "busy";
export type Scope = "this" | "following" | "all";

export const DURATION_PRESETS = [15, 30, 45, 60, 90, 120] as const;
export const DURATION_MIN = 5;
export const DURATION_MAX = 1440; // 24時間（それより長い「空いていない時間」は終日で入れる）
export const ALL_DAY_MAX_DAYS = 31; // 終日の予定は31日まで（DB と同じ）
export const DEFAULT_START_TIME = "18:00";
export const DEFAULT_DURATION = 60;
export const DEFAULT_TITLE: Record<PlanKind, string> = { gym: "ジム", busy: "用事" };
export const WEEKDAY_LABELS = ["月", "火", "水", "木", "金", "土", "日"] as const; // 1＝月 … 7＝日

const pad = (n: number) => String(n).padStart(2, "0");

export function isDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function isTime(s: unknown): s is string {
  return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function toMinutes(t: string) {
  return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
}

export function fromMinutes(n: number) {
  const m = ((n % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

// 1＝月 … 7＝日
export function isoWeekday(date: string) {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

// カレンダー部品の日時の文字 → その人の時間帯での日付・時刻
//   時間帯つき（"2026-12-20T18:00:00+09:00" や "...Z"）なら時間帯で直す。時間帯なしならそのまま
export function wallClock(str: string, timeZone: string): { date: string; time: string | null } | null {
  if (typeof str !== "string") return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return { date: str, time: null };
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(str);
  if (!m) return null;
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(str)) {
    const ms = Date.parse(str);
    if (Number.isNaN(ms)) return null;
    const f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const p: Record<string, string> = {};
    for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
  }
  return { date: m[1], time: m[2] };
}

export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

// 開始時刻の選びかた：00:00〜23:55 の5分刻み（今の値が5分刻みでなければ足す）
export function startTimeOptions(current?: string | null): string[] {
  const out: string[] = [];
  for (let m = 0; m < 1440; m += 5) out.push(fromMinutes(m));
  if (current && isTime(current) && !out.includes(current)) {
    out.push(current);
    out.sort();
  }
  return out;
}

// 終了の見え方：「19:00」または「翌日 01:00」
export function endOf(startTime: string, durationMin: number): { time: string; nextDay: boolean; label: string } {
  const total = toMinutes(startTime) + durationMin;
  const nextDay = total >= 1440;
  const time = fromMinutes(total);
  return { time, nextDay, label: nextDay ? `翌日 ${time}` : time };
}

// 終了時刻の選びかた：開始より後の5分刻み（24時間まで）。値は「長さ（分）」
export function endTimeOptions(startTime: string, currentDuration?: number | null): { value: number; label: string }[] {
  const out: { value: number; label: string }[] = [];
  const durations = new Set<number>();
  for (let d = DURATION_MIN; d <= DURATION_MAX; d += 5) durations.add(d);
  if (currentDuration && Number.isInteger(currentDuration) && currentDuration >= DURATION_MIN && currentDuration <= DURATION_MAX) {
    durations.add(currentDuration);
  }
  for (const d of [...durations].sort((a, b) => a - b)) out.push({ value: d, label: endOf(startTime, d).label });
  return out;
}

// 開始・終了・長さのつながり（終了は持たない：開始＋長さで決まる）
export type TimeFields = { startTime: string; durationMin: number };
export const changeStart = <T extends TimeFields>(f: T, startTime: string): T => ({ ...f, startTime }); // 長さそのまま→終了が動く
export const changeDuration = <T extends TimeFields>(f: T, durationMin: number): T => ({ ...f, durationMin }); // 開始そのまま→終了が動く
export const changeEnd = <T extends TimeFields>(f: T, durationFromStart: number): T => ({ ...f, durationMin: durationFromStart }); // 開始そのまま→長さが変わる

export function durationLabel(min: number) {
  if (min < 60) return `${min}分`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}時間` : `${h}時間${m}分`;
}

// ---------------------------------------------------------------------
// 入力の形（画面のフォーム）
// ---------------------------------------------------------------------
export type PlanForm = {
  kind: PlanKind;
  title: string;
  memo: string;
  allDay: boolean; // 空いていない時間だけ
  date: string; // 1回だけ／この回：その日。繰り返し：使わない（startsOn を使う）
  startTime: string;
  durationMin: number;
  endDate: string; // 終日のときの最後の日
  repeat: boolean;
  weekdays: number[];
  startsOn: string; // 繰り返しの開始日
  untilOn: string | null; // 繰り返しの終了日（null＝終わりなし）
};

// どの欄を見せて確かめるか
export type FormShape = {
  repeat: boolean; // 繰り返しの欄（曜日・終了日）
  startsOn: boolean; // 繰り返しの開始日（「以降すべて」では、その回から＝見せない）
  date: boolean; // その日の日付（1回だけ・この回だけ）
};

export function formShape(mode: "create" | "single" | Scope, repeat: boolean): FormShape {
  if (mode === "create") return { repeat, startsOn: repeat, date: !repeat };
  if (mode === "single" || mode === "this") return { repeat: false, startsOn: false, date: true };
  if (mode === "following") return { repeat: true, startsOn: false, date: false };
  return { repeat: true, startsOn: true, date: false };
}

export function cleanWeekdays(w: unknown): number[] {
  if (!Array.isArray(w)) return [];
  return [...new Set(w.filter((x): x is number => Number.isInteger(x) && x >= 1 && x <= 7))].sort((a, b) => a - b);
}

// 入力のまちがいを全部言葉で返す（空ならOK）
export function validatePlan(f: PlanForm, shape: FormShape): string[] {
  const errors: string[] = [];
  const title = (f.title ?? "").trim();
  if (title.length < 1) errors.push("名前を入れてください");
  if (title.length > 50) errors.push("名前は50文字までです");
  if ((f.memo ?? "").length > 500) errors.push("メモは500文字までです");
  if (f.kind !== "gym" && f.kind !== "busy") errors.push("種類を選んでください");
  if (f.kind === "gym" && f.allDay) errors.push("ジム予定は時刻を決めてください（終日にはできません）");

  if (!f.allDay) {
    if (!isTime(f.startTime)) errors.push("開始時刻を選んでください");
    if (!Number.isInteger(f.durationMin) || f.durationMin < DURATION_MIN || f.durationMin > DURATION_MAX) {
      errors.push(`長さは${DURATION_MIN}〜${DURATION_MAX}分（24時間まで）の整数で入れてください`);
    }
  }

  if (shape.date) {
    if (!isDate(f.date) || f.date < "2000-01-01" || f.date > "2100-12-31") errors.push("日付を正しく選んでください");
    if (f.allDay) {
      if (!isDate(f.endDate) || f.endDate < f.date) errors.push("終わりの日は、始まりの日と同じかそれより後にしてください");
      else if (daysBetween(f.date, f.endDate) >= ALL_DAY_MAX_DAYS) errors.push(`終日の予定は${ALL_DAY_MAX_DAYS}日までです`);
    }
  }

  if (shape.repeat) {
    const w = cleanWeekdays(f.weekdays);
    if (w.length === 0) errors.push("くり返す曜日を1つ以上選んでください");
    if (shape.startsOn && (!isDate(f.startsOn) || f.startsOn < "2000-01-01" || f.startsOn > "2100-12-31")) {
      errors.push("くり返しの開始日を正しく選んでください");
    }
    if (f.untilOn !== null) {
      if (!isDate(f.untilOn) || f.untilOn > "2100-12-31") errors.push("くり返しの終了日を正しく選んでください");
      else if (shape.startsOn && isDate(f.startsOn) && f.untilOn < f.startsOn) {
        errors.push("くり返しの終了日は、開始日と同じかそれより後にしてください");
      }
    }
  }
  return errors;
}

// ---------------------------------------------------------------------
// 繰り返しの回を動かすとき（「以降すべて」「すべて」）
//   動かした回の曜日だけを、動かした先の曜日に置きかえる（ほかの曜日はそのまま）
//   例：月・水 の水曜の回を木曜に → 月・木
// ---------------------------------------------------------------------
export function replaceWeekday(weekdays: number[], fromDate: string, toDate: string): number[] {
  const from = isoWeekday(fromDate);
  const to = isoWeekday(toDate);
  if (from === to) return cleanWeekdays(weekdays);
  return cleanWeekdays([...weekdays.filter((w) => w !== from), to]);
}

// ---------------------------------------------------------------------
// 重なり
// ---------------------------------------------------------------------
export type Span = { key: string; kind: PlanKind; start: number; end: number; label: string };

export type Pattern = {
  allDay: boolean;
  weekdays: number[];
  startTime: string | null;
  durationMin: number | null;
  startsOn: string;
  untilOn: string | null;
};

// 繰り返しを期間の中だけ広げる（重なりを調べるため）
export function expandPattern(p: Pattern, from: string, to: string, timeZone: string): { date: string; start: number; end: number }[] {
  const out: { date: string; start: number; end: number }[] = [];
  const first = p.startsOn > from ? p.startsOn : from;
  const last = p.untilOn !== null && p.untilOn < to ? p.untilOn : to;
  if (last < first) return out;
  const days = Math.min(daysBetween(first, last), 400);
  for (let i = 0; i <= days; i++) {
    const d = addDays(first, i);
    if (!p.weekdays.includes(isoWeekday(d))) continue;
    const span = p.allDay ? dayRange(d, d, timeZone) : timedRange(d, p.startTime as string, p.durationMin as number, timeZone);
    if (span) out.push({ date: d, ...span });
  }
  return out;
}

export function timedRange(date: string, startTime: string, durationMin: number, timeZone: string) {
  const s = fromLocalInputs(date, startTime, timeZone);
  if (!s) return null;
  const start = Date.parse(s);
  return { start, end: start + durationMin * 60000 };
}

export function dayRange(startDate: string, endDate: string, timeZone: string) {
  const s = fromLocalInputs(startDate, "00:00", timeZone);
  const e = fromLocalInputs(addDays(endDate, 1), "00:00", timeZone);
  if (!s || !e) return null;
  return { start: Date.parse(s), end: Date.parse(e) };
}

// 重なっている相手（同じ相手は1回だけ）。ちょうど続いている（終了＝開始）は重なりではない
export function findOverlaps(candidates: Span[], existing: Span[], limit = 5): Span[] {
  const hit = new Map<string, Span>();
  for (const c of candidates) {
    for (const o of existing) {
      if (c.kind === "busy" && o.kind === "busy") continue;
      if (c.start < o.end && o.start < c.end && !hit.has(o.key)) hit.set(o.key, o);
    }
  }
  return [...hit.values()].sort((a, b) => a.start - b.start).slice(0, limit);
}

// 重なりを調べる期間：繰り返しは「今日（過去から始まるなら今日）から8週間」
export const OVERLAP_WEEKS = 8;
export function overlapWindow(startsOn: string, untilOn: string | null, today: string): { from: string; to: string } | null {
  let from = startsOn > today ? startsOn : today;
  if (untilOn !== null && untilOn < from) from = startsOn; // 全部過去の繰り返し
  let to = addDays(from, OVERLAP_WEEKS * 7 - 1);
  if (untilOn !== null && untilOn < to) to = untilOn;
  return to < from ? null : { from, to };
}
