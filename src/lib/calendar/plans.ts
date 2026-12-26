// 予定を作る・直す・動かす・消す（フェーズ2 手順2-3）：DB への読み書き。サーバーの操作と check-rls から使う
//
// 守ること
// * 誰の予定かは送らない。DB がログイン中の人を使い、RLS で自分の分しか読めない・書けない
// * 予定と記録は別。予定を直す・動かす・消すとき、筋トレの記録・運動記録には書かない
//   （変わるのは「どの予定とつながっているか」だけ。DB のしかけが判定し直す）
// * 番号（id）は画面で先に作る。同じ操作を2回送っても1回分にしかならない
// * 繰り返しを動かす前に「写し」を取り、「元に戻す」で写しのとおりに戻す（DB の関数で1回で）
import type { SupabaseClient } from "@supabase/supabase-js";
import { fromLocalInputs, toLocalInputs } from "../records/time.ts";
import { addDays } from "./entries.ts";
import { relink } from "./link-store.ts";
import {
  DEFAULT_DURATION,
  DEFAULT_START_TIME,
  cleanWeekdays,
  dayRange,
  daysBetween,
  expandPattern,
  findOverlaps,
  isDate,
  isTime,
  overlapWindow,
  replaceWeekday,
  timedRange,
  type PlanForm,
  type PlanKind,
  type Scope,
  type Span,
} from "./edit.ts";

export type Result<T> = { ok: true; data: T } | { ok: false; code: string };

export type PlanTarget =
  | { source: "single"; eventId: string }
  | { source: "series"; seriesId: string; occurrenceDate: string; eventId: string | null };

export type SeriesRow = {
  id: string;
  kind: PlanKind;
  title: string;
  memo: string | null;
  allDay: boolean;
  weekdays: number[];
  startTime: string | null; // "HH:MM"
  durationMin: number | null;
  startsOn: string;
  untilOn: string | null;
  timezone: string;
};

export type UndoToken =
  // relink：動かしたことで外れた「自分でつないだ」つながり（元に戻すとき、つなぎ直す）
  | { type: "event"; id: string; prev: EventTimes; relink?: { sessionId: string; eventId: string }[] }
  | { type: "series"; snapshot: unknown; removeId: string | null };

type EventTimes = {
  all_day: boolean;
  starts_at: string | null;
  ends_at: string | null;
  start_date: string | null;
  end_date: string | null;
};

const SERIES_COLUMNS = "id, kind, title, memo, all_day, weekdays, start_local_time, duration_min, starts_on, until_on, timezone";
const EVENT_COLUMNS = "id, series_id, occurrence_date, cancelled, kind, title, memo, all_day, starts_at, ends_at, start_date, end_date";

function codeOf(error: { code?: string; message?: string } | null): string {
  if (!error) return "unknown";
  const m = error.message ?? "";
  for (const c of [
    "calendar_series_limit",
    "calendar_event_limit",
    "calendar_occurrence_not_found",
    "calendar_series_not_found",
    "calendar_time_out_of_range",
    "calendar_series_kind_fixed",
    "not_logged_in",
  ]) {
    if (m.includes(c)) return c;
  }
  if (error.code === "23514") return "invalid_values"; // DB の決まり（長さ・日付など）に合わない
  return "save_failed";
}

const isDuplicate = (e: { code?: string } | null) => e?.code === "23505";

function toSeries(r: Record<string, unknown>): SeriesRow {
  return {
    id: String(r.id),
    kind: r.kind as PlanKind,
    title: String(r.title),
    memo: (r.memo as string | null) ?? null,
    allDay: Boolean(r.all_day),
    weekdays: cleanWeekdays(r.weekdays),
    startTime: r.start_local_time ? String(r.start_local_time).slice(0, 5) : null,
    durationMin: r.duration_min === null || r.duration_min === undefined ? null : Number(r.duration_min),
    startsOn: String(r.starts_on),
    untilOn: (r.until_on as string | null) ?? null,
    timezone: String(r.timezone),
  };
}

// ---------------------------------------------------------------------
// 読む
// ---------------------------------------------------------------------
export async function getSeries(client: SupabaseClient, id: string): Promise<Result<SeriesRow>> {
  const r = await client.from("calendar_series").select(SERIES_COLUMNS).eq("id", id).maybeSingle();
  if (r.error) return { ok: false, code: "load_failed" };
  if (!r.data) return { ok: false, code: "not_found" };
  return { ok: true, data: toSeries(r.data) };
}

// 新しい予定の最初の値：開始＝前回のジム予定と同じ時刻（なければ 18:00）、長さ＝初回設定の1回の時間（なければ60分）
export async function planDefaults(
  client: SupabaseClient,
  timeZone: string,
): Promise<{ startTime: string; durationMin: number }> {
  const [ev, se, st] = await Promise.all([
    client
      .from("calendar_events")
      .select("starts_at, created_at")
      .eq("kind", "gym")
      .eq("cancelled", false)
      .not("starts_at", "is", null)
      .order("created_at", { ascending: false })
      .limit(1),
    client
      .from("calendar_series")
      .select("start_local_time, created_at")
      .eq("kind", "gym")
      .order("created_at", { ascending: false })
      .limit(1),
    client.from("user_settings").select("session_minutes").maybeSingle(),
  ]);
  const e = ev.data?.[0];
  const s = se.data?.[0];
  let startTime = DEFAULT_START_TIME;
  if (e && (!s || String(e.created_at) >= String(s.created_at))) startTime = toLocalInputs(String(e.starts_at), timeZone).time;
  else if (s?.start_local_time) startTime = String(s.start_local_time).slice(0, 5);
  const minutes = Number(st.data?.session_minutes);
  return { startTime, durationMin: [45, 60, 90].includes(minutes) ? minutes : DEFAULT_DURATION };
}

// ---------------------------------------------------------------------
// 形をととのえる
// ---------------------------------------------------------------------
function eventTimes(f: PlanForm, timeZone: string): EventTimes | null {
  if (f.allDay) {
    if (!isDate(f.date) || !isDate(f.endDate)) return null;
    return { all_day: true, starts_at: null, ends_at: null, start_date: f.date, end_date: f.endDate };
  }
  const r = timedRange(f.date, f.startTime, f.durationMin, timeZone);
  if (!r) return null;
  return {
    all_day: false,
    starts_at: new Date(r.start).toISOString(),
    ends_at: new Date(r.end).toISOString(),
    start_date: null,
    end_date: null,
  };
}

function seriesFields(f: PlanForm) {
  return {
    title: f.title.trim(),
    memo: f.memo.trim() === "" ? null : f.memo.trim(),
    all_day: f.allDay,
    weekdays: cleanWeekdays(f.weekdays),
    start_local_time: f.allDay ? null : f.startTime,
    duration_min: f.allDay ? null : f.durationMin,
  };
}

const memoOf = (f: PlanForm) => (f.memo.trim() === "" ? null : f.memo.trim());

// ---------------------------------------------------------------------
// 作る
// ---------------------------------------------------------------------
export async function createPlan(client: SupabaseClient, id: string, f: PlanForm, timeZone: string): Promise<Result<null>> {
  if (f.repeat) {
    const r = await client.from("calendar_series").insert({
      id,
      kind: f.kind,
      ...seriesFields(f),
      starts_on: f.startsOn,
      until_on: f.untilOn,
      timezone: timeZone,
    });
    if (r.error && !isDuplicate(r.error)) return { ok: false, code: codeOf(r.error) };
    return { ok: true, data: null };
  }
  const t = eventTimes(f, timeZone);
  if (!t) return { ok: false, code: "invalid_values" };
  const r = await client.from("calendar_events").insert({ id, kind: f.kind, title: f.title.trim(), memo: memoOf(f), ...t });
  if (r.error && !isDuplicate(r.error)) return { ok: false, code: codeOf(r.error) };
  return { ok: true, data: null };
}

// ---------------------------------------------------------------------
// この回だけ：例外の行を作る（もうあれば直す）
// ---------------------------------------------------------------------
async function upsertOccurrence(
  client: SupabaseClient,
  t: Extract<PlanTarget, { source: "series" }>,
  newId: string,
  values: Record<string, unknown>,
): Promise<Result<null>> {
  if (t.eventId) {
    const r = await client.from("calendar_events").update(values).eq("id", t.eventId).select("id");
    if (r.error) return { ok: false, code: codeOf(r.error) };
    if (!r.data?.length) return { ok: false, code: "not_found" };
    return { ok: true, data: null };
  }
  const ins = await client
    .from("calendar_events")
    .insert({ id: newId, series_id: t.seriesId, occurrence_date: t.occurrenceDate, ...values });
  if (!ins.error) return { ok: true, data: null };
  if (!isDuplicate(ins.error)) return { ok: false, code: codeOf(ins.error) };
  // 送り直し、または別の画面で先に作られていた → その行を直す
  const up = await client
    .from("calendar_events")
    .update(values)
    .eq("series_id", t.seriesId)
    .eq("occurrence_date", t.occurrenceDate)
    .select("id");
  if (up.error) return { ok: false, code: codeOf(up.error) };
  return { ok: true, data: null };
}

// ---------------------------------------------------------------------
// 直す
// ---------------------------------------------------------------------
export async function editPlan(
  client: SupabaseClient,
  target: PlanTarget,
  scope: Scope,
  f: PlanForm,
  newId: string,
  timeZone: string,
): Promise<Result<null>> {
  if (target.source === "single") {
    const t = eventTimes(f, timeZone);
    if (!t) return { ok: false, code: "invalid_values" };
    const r = await client
      .from("calendar_events")
      .update({ title: f.title.trim(), memo: memoOf(f), ...t })
      .eq("id", target.eventId)
      .is("series_id", null)
      .select("id");
    if (r.error) return { ok: false, code: codeOf(r.error) };
    if (!r.data?.length) return { ok: false, code: "not_found" };
    return { ok: true, data: null };
  }

  if (scope === "this") {
    const t = eventTimes(f, timeZone);
    if (!t) return { ok: false, code: "invalid_values" };
    return upsertOccurrence(client, target, newId, { cancelled: false, title: f.title.trim(), memo: memoOf(f), ...t });
  }

  if (scope === "following") {
    const s = seriesFields(f);
    const r = await client.rpc("calendar_split_series", {
      p_series_id: target.seriesId,
      p_from: target.occurrenceDate,
      p_new_id: newId,
      p_title: s.title,
      p_memo: s.memo,
      p_all_day: s.all_day,
      p_weekdays: s.weekdays,
      p_start_local_time: s.start_local_time,
      p_duration_min: s.duration_min,
      p_until_on: f.untilOn,
    });
    if (r.error) return { ok: false, code: codeOf(r.error) };
    return { ok: true, data: null };
  }

  const r = await client
    .from("calendar_series")
    .update({ ...seriesFields(f), starts_on: f.startsOn, until_on: f.untilOn })
    .eq("id", target.seriesId)
    .select("id");
  if (r.error) return { ok: false, code: codeOf(r.error) };
  if (!r.data?.length) return { ok: false, code: "not_found" };
  return { ok: true, data: null };
}

// ---------------------------------------------------------------------
// 消す（記録は消えない。つながりだけ外れる）
// ---------------------------------------------------------------------
export async function deletePlan(
  client: SupabaseClient,
  target: PlanTarget,
  scope: Scope,
  newId: string,
): Promise<Result<null>> {
  if (target.source === "single") {
    const r = await client.from("calendar_events").delete().eq("id", target.eventId).is("series_id", null);
    if (r.error) return { ok: false, code: codeOf(r.error) };
    return { ok: true, data: null }; // もうない＝送り直し
  }
  if (scope === "this") return upsertOccurrence(client, target, newId, { cancelled: true });
  if (scope === "following") {
    const r = await client.rpc("calendar_end_series", { p_series_id: target.seriesId, p_from: target.occurrenceDate });
    if (r.error) return { ok: false, code: codeOf(r.error) };
    return { ok: true, data: null };
  }
  const r = await client.from("calendar_series").delete().eq("id", target.seriesId);
  if (r.error) return { ok: false, code: codeOf(r.error) };
  return { ok: true, data: null };
}

// ---------------------------------------------------------------------
// 動かす（ドラッグ）。動かす前の形を返す＝「元に戻す」に使う
//   newDate・newTime は、動かした先の「その人の時間帯での」日付と時刻（終日なら newTime は null）
//   長さは変えない
// ---------------------------------------------------------------------
export async function movePlan(
  client: SupabaseClient,
  target: PlanTarget,
  scope: Scope,
  newDate: string,
  newTime: string | null,
  newId: string,
  timeZone: string,
): Promise<Result<UndoToken>> {
  if (!isDate(newDate) || (newTime !== null && !isTime(newTime))) return { ok: false, code: "bad_input" };

  if (target.source === "single" || scope === "this") {
    const p = await prepareMoveThis(client, target, newDate, newTime, timeZone);
    if (!p.ok) return p;
    if (p.data.undo.type === "event") {
      const r = await client.from("calendar_events").update(p.data.next).eq("id", p.data.undo.id).select("id");
      if (r.error) return { ok: false, code: codeOf(r.error) };
      if (!r.data?.length) return { ok: false, code: "not_found" };
      return { ok: true, data: p.data.undo };
    }
    const t = target as Extract<PlanTarget, { source: "series" }>;
    const up = await upsertOccurrence(client, { ...t, eventId: p.data.exceptionId }, newId, {
      cancelled: false,
      title: p.data.title,
      memo: p.data.memo,
      ...p.data.next,
    });
    if (!up.ok) return up;
    return { ok: true, data: p.data.undo };
  }

  const sr = await getSeries(client, target.seriesId);
  if (!sr.ok) return sr;
  const s = sr.data;
  if (s.allDay !== (newTime === null)) return { ok: false, code: "all_day_change" };

  const snap = await client.rpc("calendar_series_snapshot", { p_series_id: s.id });
  if (snap.error) return { ok: false, code: codeOf(snap.error) };

  // 以降すべて・すべて：動かした回の曜日だけ置きかえ、時刻はみんな動かした先の時刻に
  const weekdays = replaceWeekday(s.weekdays, target.occurrenceDate, newDate);
  const startTime = s.allDay ? null : newTime;
  if (scope === "following") {
    const from = newDate < target.occurrenceDate ? newDate : target.occurrenceDate;
    if (s.untilOn !== null && from > s.untilOn) return { ok: false, code: "calendar_occurrence_not_found" };
    const r = await client.rpc("calendar_split_series", {
      p_series_id: s.id,
      p_from: from,
      p_new_id: newId,
      p_title: s.title,
      p_memo: s.memo,
      p_all_day: s.allDay,
      p_weekdays: weekdays,
      p_start_local_time: startTime,
      p_duration_min: s.durationMin,
      p_until_on: s.untilOn !== null && s.untilOn < newDate ? newDate : s.untilOn,
    });
    if (r.error) return { ok: false, code: codeOf(r.error) };
    const removeId = r.data && String(r.data) !== s.id ? String(r.data) : null;
    return { ok: true, data: { type: "series", snapshot: snap.data, removeId } };
  }

  const startsOn = newDate < s.startsOn ? newDate : s.startsOn;
  const untilOn = s.untilOn !== null && s.untilOn < newDate ? newDate : s.untilOn;
  const r = await client
    .from("calendar_series")
    .update({ weekdays, start_local_time: startTime, starts_on: startsOn, until_on: untilOn })
    .eq("id", s.id)
    .select("id");
  if (r.error) return { ok: false, code: codeOf(r.error) };
  if (!r.data?.length) return { ok: false, code: "not_found" };
  return { ok: true, data: { type: "series", snapshot: snap.data, removeId: null } };
}

// 1回分（1回だけの予定・繰り返しの「この予定のみ」）を動かす前の計算（読むだけ、書かない）
//   next：動かした先の日時（長さはそのまま）／undo：元に戻すための形
//   繰り返しの回は、いまの回の形（例外があればそれ、なければ決まり）から長さ・名前・メモを引き継ぐ
export type MoveThisPlan = {
  next: EventTimes;
  undo: UndoToken;
  exceptionId: string | null; // 繰り返しの回に、もう例外の行があるとき
  title: string | null;
  memo: string | null;
};

export async function prepareMoveThis(
  client: SupabaseClient,
  target: PlanTarget,
  newDate: string,
  newTime: string | null,
  timeZone: string,
): Promise<Result<MoveThisPlan>> {
  if (target.source === "single") {
    const cur = await client.from("calendar_events").select(EVENT_COLUMNS).eq("id", target.eventId).is("series_id", null).maybeSingle();
    if (cur.error) return { ok: false, code: "load_failed" };
    if (!cur.data || cur.data.cancelled) return { ok: false, code: "not_found" };
    const c = cur.data;
    const prev: EventTimes = { all_day: c.all_day, starts_at: c.starts_at, ends_at: c.ends_at, start_date: c.start_date, end_date: c.end_date };
    const next = shifted(prev, newDate, newTime, timeZone);
    if (!next) return { ok: false, code: "bad_input" };
    return { ok: true, data: { next, undo: { type: "event", id: target.eventId, prev }, exceptionId: null, title: c.title, memo: c.memo } };
  }

  const sr = await getSeries(client, target.seriesId);
  if (!sr.ok) return sr;
  const s = sr.data;
  if (s.allDay !== (newTime === null)) return { ok: false, code: "all_day_change" };

  const snap = await client.rpc("calendar_series_snapshot", { p_series_id: s.id });
  if (snap.error) return { ok: false, code: codeOf(snap.error) };

  let base: EventTimes;
  let title = s.title;
  let memo = s.memo;
  const ex = await client
    .from("calendar_events")
    .select(EVENT_COLUMNS)
    .eq("series_id", s.id)
    .eq("occurrence_date", target.occurrenceDate)
    .maybeSingle();
  if (ex.error) return { ok: false, code: "load_failed" };
  if (ex.data && !ex.data.cancelled) {
    const c = ex.data;
    base = { all_day: c.all_day, starts_at: c.starts_at, ends_at: c.ends_at, start_date: c.start_date, end_date: c.end_date };
    title = c.title;
    memo = c.memo;
  } else if (s.allDay) {
    base = { all_day: true, starts_at: null, ends_at: null, start_date: target.occurrenceDate, end_date: target.occurrenceDate };
  } else {
    const r = timedRange(target.occurrenceDate, s.startTime as string, s.durationMin as number, s.timezone);
    if (!r) return { ok: false, code: "bad_input" };
    base = { all_day: false, starts_at: new Date(r.start).toISOString(), ends_at: new Date(r.end).toISOString(), start_date: null, end_date: null };
  }
  const next = shifted(base, newDate, newTime, timeZone);
  if (!next) return { ok: false, code: "bad_input" };
  return {
    ok: true,
    data: { next, undo: { type: "series", snapshot: snap.data, removeId: null }, exceptionId: ex.data?.id ?? null, title, memo },
  };
}

// 1回分の予定を、長さはそのまま新しい日付・時刻へ
function shifted(prev: EventTimes, newDate: string, newTime: string | null, timeZone: string): EventTimes | null {
  if (prev.all_day) {
    if (newTime !== null || !prev.start_date || !prev.end_date) return null;
    const len = daysBetween(prev.start_date, prev.end_date);
    return { all_day: true, starts_at: null, ends_at: null, start_date: newDate, end_date: addDays(newDate, len) };
  }
  if (newTime === null || !prev.starts_at || !prev.ends_at) return null;
  const len = Date.parse(prev.ends_at) - Date.parse(prev.starts_at);
  const s = fromLocalInputs(newDate, newTime, timeZone);
  if (!s) return null;
  return {
    all_day: false,
    starts_at: s,
    ends_at: new Date(Date.parse(s) + len).toISOString(),
    start_date: null,
    end_date: null,
  };
}

// ---------------------------------------------------------------------
// 元に戻す
// ---------------------------------------------------------------------
export async function undoMove(client: SupabaseClient, token: UndoToken): Promise<Result<null>> {
  if (token.type === "event") {
    const r = await client.from("calendar_events").update(token.prev).eq("id", token.id).select("id");
    if (r.error) return { ok: false, code: codeOf(r.error) };
    if (!r.data?.length) return { ok: false, code: "not_found" };
    if (token.relink?.length) {
      const ok = await relink(
        client,
        token.relink.map((l) => ({ sessionId: l.sessionId, key: { eventId: l.eventId, seriesId: null, occurrenceDate: null } })),
      );
      if (!ok) return { ok: false, code: "relink_failed" };
    }
    return { ok: true, data: null };
  }
  const r = await client.rpc("calendar_restore_series", {
    p_snapshot: token.snapshot,
    p_remove_series_id: token.removeId,
  });
  if (r.error) return { ok: false, code: codeOf(r.error) };
  return { ok: true, data: null };
}

// ---------------------------------------------------------------------
// 重なり：保存しようとしている予定と、いまある予定（自分の分だけ）
// ---------------------------------------------------------------------
export type Candidate =
  | { kind: PlanKind; type: "once"; allDay: boolean; date: string; endDate: string; startTime: string; durationMin: number }
  | {
      kind: PlanKind;
      type: "pattern";
      allDay: boolean;
      weekdays: number[];
      startTime: string | null;
      durationMin: number | null;
      startsOn: string;
      untilOn: string | null;
    };

// 自分自身（いま直している予定）は除く
export type Exclude = { eventId?: string | null; seriesId?: string | null; occurrenceDate?: string | null };

export async function findPlanOverlaps(
  client: SupabaseClient,
  cand: Candidate,
  exclude: Exclude,
  timeZone: string,
  today: string,
): Promise<Result<Span[]>> {
  let spans: { start: number; end: number }[] = [];
  let from: string;
  let to: string;
  if (cand.type === "once") {
    const r = cand.allDay
      ? dayRange(cand.date, cand.endDate, timeZone)
      : timedRange(cand.date, cand.startTime, cand.durationMin, timeZone);
    if (!r) return { ok: false, code: "bad_input" };
    spans = [r];
    from = addDays(cand.date, -1);
    to = addDays(cand.allDay ? cand.endDate : cand.date, 2);
  } else {
    const w = overlapWindow(cand.startsOn, cand.untilOn, today);
    if (!w) return { ok: true, data: [] };
    spans = expandPattern(
      {
        allDay: cand.allDay,
        weekdays: cand.weekdays,
        startTime: cand.startTime,
        durationMin: cand.durationMin,
        startsOn: cand.startsOn,
        untilOn: cand.untilOn,
      },
      w.from,
      w.to,
      timeZone,
    );
    if (spans.length === 0) return { ok: true, data: [] };
    from = addDays(w.from, -1);
    to = addDays(w.to, 2);
  }

  const items = await client.rpc("calendar_items", { p_from: from, p_to: to });
  if (items.error) return { ok: false, code: "load_failed" };
  const existing: Span[] = [];
  for (const r of (items.data ?? []) as Record<string, unknown>[]) {
    const seriesId = (r.series_id as string | null) ?? null;
    const eventId = (r.event_id as string | null) ?? null;
    const occ = (r.occurrence_date as string | null) ?? null;
    if (exclude.eventId && eventId === exclude.eventId) continue;
    if (exclude.seriesId && seriesId === exclude.seriesId) {
      if (!exclude.occurrenceDate || occ === exclude.occurrenceDate) continue;
    }
    const allDay = Boolean(r.all_day);
    const span = allDay
      ? dayRange(String(r.start_date), String(r.end_date), timeZone)
      : { start: Date.parse(String(r.starts_at)), end: Date.parse(String(r.ends_at)) };
    if (!span) continue;
    const kind = r.kind as PlanKind;
    existing.push({
      key: seriesId ? `s:${seriesId}:${occ}` : `e:${eventId}`,
      kind,
      ...span,
      label: overlapLabel(String(r.title), kind, allDay, String(r.start_date), String(r.end_date), span.start, span.end, timeZone),
    });
  }
  const c: Span[] = spans.map((s, i) => ({ key: `c${i}`, kind: cand.kind, label: "", ...s }));
  return { ok: true, data: findOverlaps(c, existing) };
}

// 動かしたあとの重なり（保存はもう済んでいる。知らせるだけ）
export async function overlapsAfterMove(
  client: SupabaseClient,
  target: PlanTarget,
  scope: Scope,
  undo: UndoToken,
  timeZone: string,
  today: string,
): Promise<Span[]> {
  let cand: Candidate | null = null;
  let exclude: Exclude;
  if (target.source === "single" || scope === "this") {
    const q =
      target.source === "single"
        ? client.from("calendar_events").select(EVENT_COLUMNS).eq("id", target.eventId)
        : client.from("calendar_events").select(EVENT_COLUMNS).eq("series_id", target.seriesId).eq("occurrence_date", target.occurrenceDate);
    const { data: e } = await q.maybeSingle();
    if (!e || e.cancelled) return [];
    exclude = target.source === "single" ? { eventId: target.eventId } : { seriesId: target.seriesId, occurrenceDate: target.occurrenceDate };
    if (e.all_day) {
      cand = { kind: e.kind, type: "once", allDay: true, date: e.start_date, endDate: e.end_date, startTime: "00:00", durationMin: DEFAULT_DURATION };
    } else {
      const s = toLocalInputs(e.starts_at, timeZone);
      const minutes = Math.round((Date.parse(e.ends_at) - Date.parse(e.starts_at)) / 60000);
      cand = { kind: e.kind, type: "once", allDay: false, date: s.date, endDate: s.date, startTime: s.time, durationMin: minutes };
    }
  } else {
    const id = undo.type === "series" && undo.removeId ? undo.removeId : target.seriesId;
    const sr = await getSeries(client, id);
    if (!sr.ok) return [];
    const x = sr.data;
    exclude = { seriesId: id };
    cand = {
      kind: x.kind,
      type: "pattern",
      allDay: x.allDay,
      weekdays: x.weekdays,
      startTime: x.startTime,
      durationMin: x.durationMin,
      startsOn: x.startsOn,
      untilOn: x.untilOn,
    };
  }
  const r = await findPlanOverlaps(client, cand, exclude, timeZone, today);
  return r.ok ? r.data : [];
}

export function overlapLabel(
  title: string,
  kind: PlanKind,
  allDay: boolean,
  startDate: string,
  endDate: string,
  start: number,
  end: number,
  timeZone: string,
) {
  const what = kind === "busy" ? `⛔ ${title}（空いていない時間）` : `📅 ${title}`;
  if (allDay) {
    return startDate === endDate ? `${dayLabel(startDate)} 終日 ${what}` : `${dayLabel(startDate)}〜${dayLabel(endDate)} 終日 ${what}`;
  }
  const s = toLocalInputs(new Date(start).toISOString(), timeZone);
  const e = toLocalInputs(new Date(end).toISOString(), timeZone);
  const endPart = e.date === s.date ? e.time : `${dayLabel(e.date)} ${e.time}`;
  return `${dayLabel(s.date)} ${s.time}〜${endPart} ${what}`;
}

export function dayLabel(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const week = "日月火水木金土"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}月${d}日（${week}）`;
}
