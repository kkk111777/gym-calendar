// 候補の日時を探す（要件定義書 v1.8 6.2）。v1.8 の gas/CalendarLogic.gs を移したもの（フェーズ3 手順3-1、計算は変えていない）。
// カレンダーには触らない計算だけ。
// 空いていない時間（v2.0）・1回の時間 45／60／90分・既存のジム予定に合わせるのは手順3-3（新しい仕様として別に作る）。
import { DAY_NAMES } from "./config.ts";
import { addDays, dayOfWeek, startOfDay } from "./model.ts";
import type { Settings } from "./settings.ts";
import { fromLocalInputs, toLocalInputs } from "../records/time.ts";

// events: [{start(ms), end(ms), allDay, mine（このアプリの予定）, declined（不参加）}]
export type CalendarEvent = { start: number; end: number; allDay: boolean; mine: boolean; declined: boolean };
export type Slot = { start: Date; end: Date; short?: boolean }; // short：ふだんより短い空き（v2.0 手順3-5-②。v1.8 の探し方では付かない）
export type FindSlots = (earliest: Date, events: CalendarEvent[], cfg: Settings, now: Date, timeZone?: string) => Slot[];

export function findCandidates(earliest: Date, events: CalendarEvent[], cfg: Settings, now: Date, timeZone?: string): Slot[] {
  const allowed: Record<number, boolean> = {};
  String(cfg.days)
    .split(/[,、\s]+/)
    .forEach((d) => {
      const i = DAY_NAMES.indexOf(d.trim());
      if (i >= 0) allowed[i] = true;
    });
  const dur = cfg.durationMin * 60000;
  const buf = cfg.bufferMin * 60000;
  const avoidAllDay = cfg.avoidAllDay !== "いいえ";
  const start = new Date(Math.max(earliest.getTime(), now.getTime()));
  const others = events.filter((e) => !e.mine && !e.declined);
  const out: Slot[] = [];
  let day = startOfDay(start, timeZone);

  for (let i = 0; i < cfg.searchDays && out.length < cfg.candidateCount; i++, day = addDays(day, 1, timeZone)) {
    const dow = dayOfWeek(day, timeZone);
    if (!allowed[dow]) continue;
    const dayEnd = addDays(day, 1, timeZone).getTime();
    const dayStart = day.getTime();
    const evs = others.filter((e) => e.start < dayEnd && e.end > dayStart);
    if (avoidAllDay && evs.some((e) => e.allDay)) continue;

    const win = parseWindow(dow === 0 || dow === 6 ? cfg.weekendWindow : cfg.weekdayWindow);
    if (!win) continue;
    const hi = clockAt(day, win.end, timeZone);
    let t = ceilTo15(Math.max(clockAt(day, win.start, timeZone), start.getTime()));
    const busy = evs
      .filter((e) => !e.allDay)
      .map((e) => [e.start - buf, e.end + buf])
      .sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < busy.length; k++) {
      const b = busy[k];
      if (b[1] <= t) continue;
      if (b[0] >= t + dur) break;
      t = ceilTo15(b[1]);
    }
    if (t + dur <= hi) out.push({ start: new Date(t), end: new Date(t + dur) });
  }
  return out;
}

/** その日の0時から minutes 分の時刻。時間帯が分かるときは時計の時刻で数える（夏時間が切りかわる日もずれない。手順3-3） */
function clockAt(day: Date, minutes: number, timeZone?: string): number {
  if (!timeZone) return day.getTime() + minutes * 60000;
  const base = minutes >= 1440 ? addDays(day, 1, timeZone) : day;
  const m = minutes % 1440;
  const clock = String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  return Date.parse(fromLocalInputs(toLocalInputs(base.toISOString(), timeZone).date, clock, timeZone) as string);
}

/** "18:00-22:00" → {start: 1080, end: 1320}（分） */
export function parseWindow(text: string): { start: number; end: number } | null {
  const m = String(text).match(/(\d{1,2}):(\d{2})\s*[-〜~]\s*(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return { start: Number(m[1]) * 60 + Number(m[2]), end: Number(m[3]) * 60 + Number(m[4]) };
}

/** 15分単位に切り上げ */
export function ceilTo15(ms: number): number {
  const q = 15 * 60000;
  return Math.ceil(ms / q) * q;
}

/** 予定 [start, end) が他の予定（前後の余裕つき）と重なるか */
export function overlapsOthers(start: number | Date, end: number | Date, events: CalendarEvent[], cfg: Settings): CalendarEvent[] {
  const buf = cfg.bufferMin * 60000;
  const s = +start,
    en = +end;
  return events.filter((e) => {
    if (e.mine || e.declined) return false;
    if (e.allDay) return false;
    return e.start - buf < en && e.end + buf > s;
  });
}
