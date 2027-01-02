// ジムの候補日時を探し、候補ごとの回復とメニューをまとめる（フェーズ3 手順3-3、2026-12-24 本人承認）。計算だけで、DB には触らない。
//
// 探し方そのもの（1日1つ・早い順・15分単位・28日先まで・候補3つ）は v1.8 の計算（engine/calendar-logic.ts）のまま使い、
// ここでは v2.0 の予定を、その計算が読める形に変えて渡す。
//
// 決まり
// * 終日の「空いていない時間」がある日、ジムの予定がある日、筋トレの記録がある日は、日ごと候補から外す
//   （日をまたぐジムの予定・記録は、始まる日で数える）
// * 時刻のある予定とその前後30分に、筋トレの時間が少しでもかからないようにする（ちょうど接するのはよい）。
//   前後30分はここで広げてから渡す。v1.8 の計算は日ごとに予定を選んでから広げるので、
//   真夜中のすぐ前後の予定の30分を見落とすことがあるため
// * 長さは「1回の時間」。行ける時間帯がそれより短い曜日は、入る長さ（60分・45分）にする（手順3-5-②、2027-01-02 本人承認）
// * 予定の間の空きが短くて入らない日でも、ふだんの長さの候補より早ければ「短め」の候補として1つだけ足す
// * メニューは、候補ごとの長さに収める（fit.ts）
// * 行ける曜日と時間帯は Availability で渡す。本人の設定（手順3-5-①）がなければ初期値
import { DEFAULT_AVAILABILITY, type Availability } from "./availability.ts";
import type { MenuInput } from "./convert.ts";
import { addDays, type CalendarRow } from "../calendar/entries.ts";
import { findCandidates, parseWindow, type CalendarEvent, type FindSlots, type Slot } from "../engine/calendar-logic.ts";
import { DAY_NAMES, GROUP_LABEL, type Group } from "../engine/config.ts";
import { buildProposal, type Candidate, type EmptyProposal, type Proposal } from "../engine/proposal.ts";
import { startOfDay } from "../engine/model.ts";
import { fromLocalInputs, toLocalInputs } from "../records/time.ts";
import { lengthIn, SESSION_LENGTHS } from "../settings/schedule.ts";
import { makeFit } from "./fit.ts";

export type Schedule = {
  rows: CalendarRow[]; // 予定（繰り返しは1回ずつに広げ、個別の変更・削除を反映したもの）
  workoutStarts: string[]; // 筋トレ記録の開始時刻（今日から先。記録中のものも入れる）
};
export type CandidateRecovery = {
  group: Group;
  label: string;
  end: Date; // 回復の目安（推定）
  ready: boolean; // 候補の時刻に、目安を過ぎているか
  hoursLeft: number; // 目安までの残り時間（過ぎていれば0）
};
export type MenuCandidate = Candidate & { recovery: CandidateRecovery[] };
export type MenuProposal = Omit<Proposal, "candidates"> & { candidates: MenuCandidate[] };

const HOUR = 3600000;
const DAYS_LIMIT = 400; // こわれた予定で止まらなくならないように

/** 予定と記録 → v1.8 の計算が読む予定 */
export function toEvents(schedule: Schedule, timeZone: string, bufferMin: number): CalendarEvent[] {
  const buf = bufferMin * 60000;
  const blocked = new Set<string>();
  const out: CalendarEvent[] = [];
  const add = (start: number, end: number, allDay: boolean) => out.push({ start, end, allDay, mine: false, declined: false });
  for (const r of schedule.rows) {
    if (r.kind === "gym") blocked.add(r.startDate);
    if (r.allDay) {
      for (let d = r.startDate, i = 0; d <= r.endDate && i < DAYS_LIMIT; d = addDays(d, 1), i++) blocked.add(d);
    } else if (r.startsAt && r.endsAt) {
      add(Date.parse(r.startsAt) - buf, Date.parse(r.endsAt) + buf, false);
    }
  }
  for (const s of schedule.workoutStarts) blocked.add(toLocalInputs(s, timeZone).date);
  const midnight = (d: string) => Date.parse(fromLocalInputs(d, "00:00", timeZone) as string);
  for (const d of blocked) add(midnight(d), midnight(addDays(d, 1)), true);
  return out;
}

/** 曜日ごとの時間帯に入る長さで探し、短い空きの候補を1つまで足す。1日の中の探し方は v1.8 のまま */
export const findSlots: FindSlots = (earliest, events, cfg, now, tz) => {
  const days = cfg.days.split(",").filter(Boolean);
  const weekend = [DAY_NAMES[0], DAY_NAMES[6]];
  const sides = [
    { days: days.filter((d) => !weekend.includes(d)), window: cfg.weekdayWindow },
    { days: days.filter((d) => weekend.includes(d)), window: cfg.weekendWindow },
  ].flatMap((s) => {
    const w = parseWindow(s.window);
    const length = w && lengthIn(w.end - w.start, cfg.durationMin);
    return s.days.length && length ? [{ days: s.days.join(","), length }] : [];
  });
  const byTime = (a: Slot, b: Slot) => a.start.getTime() - b.start.getTime();
  const search = (s: { days: string }, durationMin: number, candidateCount: number) => findCandidates(earliest, events, { ...cfg, days: s.days, durationMin, candidateCount }, now, tz);
  const usual = sides.flatMap((s) => search(s, s.length, cfg.candidateCount)).sort(byTime).slice(0, cfg.candidateCount);
  // 早めの部分メニューを探すとき（1つだけ）は、短い空きは使わない
  if (cfg.candidateCount < 2) return usual;
  const day = (s: Slot) => startOfDay(s.start, tz).getTime();
  const short = sides
    .flatMap((s) => SESSION_LENGTHS.filter((m) => m < s.length).flatMap((m) => search(s, m, 1)))
    .sort((a, b) => day(a) - day(b) || b.end.getTime() - b.start.getTime() - (a.end.getTime() - a.start.getTime()))[0];
  return short && (!usual.length || day(short) < day(usual[0])) ? [{ ...short, short: true }, ...usual] : usual;
};

/** 候補の日時と、候補ごとの回復・メニュー。候補が見つからなければ candidates は空（エラーにはしない） */
export function buildMenuProposal(
  input: MenuInput,
  schedule: Schedule,
  now: Date,
  availability: Availability = DEFAULT_AVAILABILITY,
): MenuProposal | EmptyProposal {
  const { data } = input;
  const events = toEvents(schedule, data.timeZone, data.cfg.bufferMin);
  // 前後の余裕は toEvents で広げたので、計算の中ではもう足さない
  const cfg = { ...data.cfg, ...availability, bufferMin: 0, avoidAllDay: "はい" };
  const fit = makeFit((name) => input.kindOf.get(name), input.priority);
  const p = buildProposal({ ...data, cfg, fit, find: findSlots }, now, events);
  if (p.empty) return p;
  return {
    ...p,
    candidates: p.candidates.map((c) => ({
      ...c,
      recovery: p.recovery.map((r) => {
        const left = r.end.getTime() - c.start.getTime();
        return { group: r.group, label: GROUP_LABEL[r.group], end: r.end, ready: left <= 0, hoursLeft: Math.max(0, Math.ceil(left / HOUR)) };
      }),
    })),
  };
}
