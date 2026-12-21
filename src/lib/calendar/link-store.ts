// 予定と記録の「つなぎ」（フェーズ2 手順2-4）：DB への読み書き。サーバーの操作と check-rls から使う
//
// 守ること
// * 誰の記録・予定かは送らない。DB がログイン中の人を使い、RLS で自分の分しか読めない・書けない
//   つなぐ相手が自分のジム予定で、記録の日に合うかは DB の関数（link_workout_session）が確かめる
// * つなぐ・外す・自動に戻すは、どれも DB の関数1回（途中で失敗しても、元のつながりは残る）
// * 記録の中身（日時・種目・セット）と予定は書きかえない。変わるのは「どの予定とつながっているか」だけ
import type { SupabaseClient } from "@supabase/supabase-js";
import { fromLocalInputs } from "../records/time.ts";
import { addDays } from "./entries.ts";
import { replaceWeekday, timedRange, type PlanForm, type Scope } from "./edit.ts";
import type { PlanTarget } from "./plans.ts";
import {
  aroundDays,
  brokenByRule,
  brokenBySpan,
  dayOf,
  isLinked,
  planChoices,
  planKeyId,
  plansForDay,
  postponeChoices,
  postponeRange,
  restoreCall,
  sameKey,
  sameState,
  sessionChoices,
  sessionsForPlan,
  spanDays,
  type BrokenLink,
  type LinkMode,
  type LinkState,
  type LinkUndo,
  type PlanChoice,
  type PlanInfo,
  type PlanKey,
  type PostponeChoice,
  type Rule,
  type SessionChoice,
  type SessionInfo,
} from "./links.ts";

export type Result<T> = { ok: true; data: T } | { ok: false; code: string };

const LINK_COLUMNS = "id, started_at, calendar_link_mode, calendar_event_id, calendar_series_id, calendar_occurrence_date";
const SESSION_COLUMNS = `${LINK_COLUMNS}, ended_at, location, workout_sets(exercise_id, created_at, exercises(name))`;

function codeOf(error: { code?: string; message?: string } | null): string {
  if (!error) return "unknown";
  const m = error.message ?? "";
  for (const c of ["calendar_target_taken", "calendar_link_invalid", "session_not_found", "not_logged_in"]) {
    if (m.includes(c)) return c;
  }
  if (error.code === "23505") return "calendar_target_taken"; // 同じ予定に2つ（同時に操作したとき）
  return "save_failed";
}

function stateOf(r: Record<string, unknown>): LinkState {
  return {
    mode: (r.calendar_link_mode as LinkMode) ?? "auto",
    eventId: (r.calendar_event_id as string | null) ?? null,
    seriesId: (r.calendar_series_id as string | null) ?? null,
    occurrenceDate: (r.calendar_occurrence_date as string | null) ?? null,
  };
}

function toSessionInfo(r: Record<string, unknown>): SessionInfo {
  const sets = ((r.workout_sets ?? []) as { exercise_id: string; created_at: string; exercises: { name: string } | null }[])
    .slice()
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const names: string[] = [];
  const seen = new Set<string>();
  for (const s of sets) {
    if (seen.has(s.exercise_id)) continue;
    seen.add(s.exercise_id);
    names.push(s.exercises?.name ?? "（種目）");
  }
  return {
    id: String(r.id),
    startedAt: String(r.started_at),
    endedAt: r.ended_at ? String(r.ended_at) : null,
    location: r.location as SessionInfo["location"],
    exerciseNames: names,
    setCount: sets.length,
    link: stateOf(r),
  };
}

function toPlanInfo(r: Record<string, unknown>): PlanInfo | null {
  if (r.kind !== "gym" || !r.starts_at || !r.ends_at) return null;
  return {
    key:
      r.source === "single"
        ? { eventId: String(r.event_id), seriesId: null, occurrenceDate: null }
        : { eventId: null, seriesId: String(r.series_id), occurrenceDate: String(r.occurrence_date) },
    title: String(r.title ?? ""),
    startsAt: String(r.starts_at),
    endsAt: String(r.ends_at),
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    linkedSessionId: (r.linked_session_id as string | null) ?? null,
    linkMode: (r.link_mode as LinkMode | null) ?? null,
  };
}

async function plansBetween(client: SupabaseClient, from: string, to: string): Promise<Result<PlanInfo[]>> {
  const r = await client.rpc("calendar_items", { p_from: from, p_to: to });
  if (r.error) return { ok: false, code: "load_failed" };
  const out: PlanInfo[] = [];
  for (const row of (r.data ?? []) as Record<string, unknown>[]) {
    const p = toPlanInfo(row);
    if (p) out.push(p);
  }
  return { ok: true, data: out };
}

export async function readLink(client: SupabaseClient, sessionId: string): Promise<Result<LinkState & { startedAt: string }>> {
  const r = await client.from("workout_sessions").select(LINK_COLUMNS).eq("id", sessionId).maybeSingle();
  if (r.error) return { ok: false, code: "load_failed" };
  if (!r.data) return { ok: false, code: "session_not_found" };
  return { ok: true, data: { ...stateOf(r.data), startedAt: String(r.data.started_at) } };
}

// ---------------------------------------------------------------------
// 選ぶ一覧
// ---------------------------------------------------------------------
export type SessionChoices = { plan: PlanInfo; choices: SessionChoice[] };

// 予定から「記録とつなぐ」：その予定の日（始まる日〜終わる日）に始めた記録
export async function sessionChoicesFor(
  client: SupabaseClient,
  key: PlanKey,
  near: { startDate: string; endDate: string },
  timeZone: string,
): Promise<Result<SessionChoices>> {
  const around = aroundDays(near.startDate, near.endDate);
  const pr = await plansBetween(client, around.from, around.to);
  if (!pr.ok) return pr;
  const plan = pr.data.find((p) => sameKey(p.key, key));
  if (!plan) return { ok: false, code: "not_found" };

  const fromTs = fromLocalInputs(plan.startDate, "00:00", timeZone);
  const toTs = fromLocalInputs(addDays(plan.endDate, 1), "00:00", timeZone);
  if (!fromTs || !toTs) return { ok: false, code: "bad_input" };
  const sr = await client
    .from("workout_sessions")
    .select(SESSION_COLUMNS)
    .gte("started_at", fromTs)
    .lt("started_at", toTs)
    .order("started_at")
    .limit(50);
  if (sr.error) return { ok: false, code: "load_failed" };
  const sessions = sessionsForPlan(((sr.data ?? []) as Record<string, unknown>[]).map(toSessionInfo), plan, timeZone);

  // ほかの予定の名前（記録の日の予定は、前後1日の中にすべて入る）
  const titles = new Map(pr.data.map((p) => [planKeyId(p.key), p.title]));
  const missing = sessions.filter((s) => isLinked(s.link) && !titles.has(planKeyId(s.link)));
  if (missing.length > 0) {
    const more = await plansBetween(client, addDays(plan.startDate, -2), addDays(plan.endDate, 2));
    if (more.ok) for (const p of more.data) titles.set(planKeyId(p.key), p.title);
  }
  return { ok: true, data: { plan, choices: sessionChoices(key, sessions, (k) => titles.get(planKeyId(k)) ?? null) } };
}

export type PlanChoices = { session: SessionInfo; choices: PlanChoice[]; postpone: PostponeChoice[] };

// 記録から「予定とつなぐ」「つなぎ先を変更する」：記録の日に入るジム予定
//   postpone：ほかの日の予定を動かしてつなぐ（延期）候補。記録がどの予定ともつながっていないときだけ
export async function planChoicesFor(client: SupabaseClient, sessionId: string, timeZone: string): Promise<Result<PlanChoices>> {
  const sr = await client.from("workout_sessions").select(SESSION_COLUMNS).eq("id", sessionId).maybeSingle();
  if (sr.error) return { ok: false, code: "load_failed" };
  if (!sr.data) return { ok: false, code: "session_not_found" };
  const session = toSessionInfo(sr.data);
  const day = dayOf(session.startedAt, timeZone);
  const range = postponeRange(day);
  const pr = await plansBetween(client, range.from, range.to);
  if (!pr.ok) return pr;
  const plans = plansForDay(pr.data, day);
  const postpone = isLinked(session.link) ? [] : postponeChoices(pr.data, day);

  const otherIds = [...new Set(plans.map((p) => p.linkedSessionId).filter((id): id is string => !!id && id !== sessionId))];
  const startedAt = new Map<string, string>();
  if (otherIds.length > 0) {
    const o = await client.from("workout_sessions").select("id, started_at").in("id", otherIds);
    if (o.error) return { ok: false, code: "load_failed" };
    for (const r of o.data ?? []) startedAt.set(String(r.id), String(r.started_at));
  }
  return { ok: true, data: { session, choices: planChoices(sessionId, plans, (id) => startedAt.get(id) ?? null), postpone } };
}

// 延期の前の確かめ：その記録の、いまの延期候補（押したときに変わっていないか、サーバーで確かめ直す）
export async function postponeCandidate(
  client: SupabaseClient,
  sessionId: string,
  key: PlanKey,
  timeZone: string,
): Promise<Result<{ session: SessionInfo; day: string; choice: PostponeChoice }>> {
  const r = await planChoicesFor(client, sessionId, timeZone);
  if (!r.ok) return r;
  if (isLinked(r.data.session.link)) return { ok: false, code: "already_linked" };
  const choice = r.data.postpone.find((c) => sameKey(c.plan.key, key));
  if (!choice) return { ok: false, code: "postpone_unavailable" };
  return { ok: true, data: { session: r.data.session, day: dayOf(r.data.session.startedAt, timeZone), choice } };
}

// ---------------------------------------------------------------------
// つなぐ・外す・自動に戻す・元に戻す（どれも DB の関数1回）
// ---------------------------------------------------------------------
async function callLink(client: SupabaseClient, sessionId: string, key: PlanKey) {
  return client.rpc("link_workout_session", {
    p_session_id: sessionId,
    p_event_id: key.eventId,
    p_series_id: key.seriesId,
    p_occurrence_date: key.seriesId ? key.occurrenceDate : null,
  });
}

async function operate(
  client: SupabaseClient,
  sessionId: string,
  run: () => PromiseLike<{ error: { code?: string; message?: string } | null }>,
): Promise<Result<LinkUndo>> {
  const before = await readLink(client, sessionId);
  if (!before.ok) return before;
  const r = await run();
  if (r.error) return { ok: false, code: codeOf(r.error) };
  const after = await readLink(client, sessionId);
  if (!after.ok) return after;
  const strip = ({ mode, eventId, seriesId, occurrenceDate }: LinkState) => ({ mode, eventId, seriesId, occurrenceDate });
  return { ok: true, data: { sessionId, before: strip(before.data), after: strip(after.data) } };
}

// 記録を予定につなぐ（いまのつなぎ先から直接かえる＝外してからつなぎ直さなくてよい）
export function linkSession(client: SupabaseClient, sessionId: string, key: PlanKey) {
  return operate(client, sessionId, () => callLink(client, sessionId, key));
}

export function unlinkSession(client: SupabaseClient, sessionId: string) {
  return operate(client, sessionId, () => client.rpc("unlink_workout_session", { p_session_id: sessionId }));
}

export function resetSessionLink(client: SupabaseClient, sessionId: string) {
  return operate(client, sessionId, () => client.rpc("reset_workout_session_link", { p_session_id: sessionId }));
}

// 元に戻す：いまが「操作した直後のまま」のときだけ、操作の前のつなぎ方に戻す
//   別の端末などで変わっていたら戻さない（changed_elsewhere）
//   戻した結果が前と違う（自動のつなぎが別の相手になった）ときは differs: true
export async function undoLink(client: SupabaseClient, token: LinkUndo): Promise<Result<{ differs: boolean }>> {
  const now = await readLink(client, token.sessionId);
  if (!now.ok) return now;
  if (sameState(now.data, token.before)) return { ok: true, data: { differs: false } }; // もう戻っている
  if (!sameState(now.data, token.after)) return { ok: false, code: "changed_elsewhere" };
  const call = restoreCall(token.before);
  const r =
    call.fn === "link_workout_session"
      ? await callLink(client, token.sessionId, call.key)
      : await client.rpc(call.fn, { p_session_id: token.sessionId });
  if (r.error) return { ok: false, code: codeOf(r.error) };
  const back = await readLink(client, token.sessionId);
  if (!back.ok) return { ok: true, data: { differs: false } };
  return { ok: true, data: { differs: !sameState(back.data, token.before) } };
}

// ---------------------------------------------------------------------
// 日付を変える前に：自分でつないだつながりが外れるものを探す
// ---------------------------------------------------------------------
type ManualLink = { sessionId: string; startedAt: string; occurrenceDate: string | null; eventId: string | null };

async function manualLinks(client: SupabaseClient, target: PlanTarget, scope: Scope): Promise<Result<ManualLink[]>> {
  let q = client
    .from("workout_sessions")
    .select("id, started_at, calendar_event_id, calendar_occurrence_date")
    .eq("calendar_link_mode", "manual");
  if (target.source === "single") q = q.eq("calendar_event_id", target.eventId);
  else {
    q = q.eq("calendar_series_id", target.seriesId);
    if (scope === "this") q = q.eq("calendar_occurrence_date", target.occurrenceDate);
    else if (scope === "following") q = q.gte("calendar_occurrence_date", target.occurrenceDate);
  }
  const r = await q.limit(500);
  if (r.error) return { ok: false, code: "load_failed" };
  return {
    ok: true,
    data: (r.data ?? []).map((x) => ({
      sessionId: String(x.id),
      startedAt: String(x.started_at),
      occurrenceDate: (x.calendar_occurrence_date as string | null) ?? null,
      eventId: (x.calendar_event_id as string | null) ?? null,
    })),
  };
}

async function seriesRule(client: SupabaseClient, seriesId: string) {
  const r = await client
    .from("calendar_series")
    .select("title, weekdays, start_local_time, duration_min, starts_on, until_on, timezone, all_day")
    .eq("id", seriesId)
    .maybeSingle();
  if (r.error || !r.data) return null;
  return r.data as {
    title: string;
    weekdays: number[];
    start_local_time: string | null;
    duration_min: number | null;
    starts_on: string;
    until_on: string | null;
    timezone: string;
    all_day: boolean;
  };
}

async function overridesOf(client: SupabaseClient, seriesId: string, dates: string[], timeZone: string) {
  const map = new Map<string, { startDate: string; endDate: string }>();
  if (dates.length === 0) return map;
  const r = await client
    .from("calendar_events")
    .select("occurrence_date, cancelled, starts_at, ends_at")
    .eq("series_id", seriesId)
    .in("occurrence_date", dates);
  for (const e of r.data ?? []) {
    if (e.cancelled || !e.starts_at || !e.ends_at) continue;
    map.set(String(e.occurrence_date), spanDays(String(e.starts_at), String(e.ends_at), timeZone));
  }
  return map;
}

function report(links: ManualLink[], broken: string[], title: string): BrokenLink[] {
  const set = new Set(broken);
  return links
    .filter((l) => set.has(l.sessionId))
    .map((l) => ({ sessionId: l.sessionId, startedAt: l.startedAt, planTitle: title, occurrenceDate: l.occurrenceDate }));
}

async function titleOf(client: SupabaseClient, target: PlanTarget) {
  if (target.source === "single") {
    const r = await client.from("calendar_events").select("title").eq("id", target.eventId).maybeSingle();
    return String(r.data?.title ?? "予定");
  }
  const r = await client.from("calendar_series").select("title").eq("id", target.seriesId).maybeSingle();
  return String(r.data?.title ?? "予定");
}

// 予定を直す（保存）前
export async function linksBrokenByEdit(
  client: SupabaseClient,
  target: PlanTarget,
  scope: Scope,
  f: PlanForm,
  timeZone: string,
): Promise<Result<BrokenLink[]>> {
  if (f.kind !== "gym") return { ok: true, data: [] };
  const ml = await manualLinks(client, target, scope);
  if (!ml.ok) return ml;
  if (ml.data.length === 0) return { ok: true, data: [] };
  const title = f.title.trim() || (await titleOf(client, target));

  if (target.source === "single" || scope === "this") {
    const r = timedRange(f.date, f.startTime, f.durationMin, timeZone);
    if (!r) return { ok: true, data: [] };
    const span = spanDays(new Date(r.start).toISOString(), new Date(r.end).toISOString(), timeZone);
    return { ok: true, data: report(ml.data, brokenBySpan(ml.data, span, timeZone), title) };
  }
  const s = await seriesRule(client, target.seriesId);
  if (!s) return { ok: true, data: [] };
  const rule: Rule = {
    weekdays: f.weekdays,
    startTime: f.startTime,
    durationMin: f.durationMin,
    startsOn: scope === "following" ? target.occurrenceDate : f.startsOn,
    untilOn: f.untilOn,
    ruleTimeZone: s.timezone,
  };
  const links = ml.data.filter((l): l is ManualLink & { occurrenceDate: string } => l.occurrenceDate !== null);
  const ov = await overridesOf(client, target.seriesId, links.map((l) => l.occurrenceDate), timeZone);
  return { ok: true, data: report(ml.data, brokenByRule(links, rule, ov, timeZone), title) };
}

// 予定を動かす（ドラッグ）前
export async function linksBrokenByMove(
  client: SupabaseClient,
  target: PlanTarget,
  scope: Scope,
  newDate: string,
  newTime: string | null,
  timeZone: string,
): Promise<Result<BrokenLink[]>> {
  if (newTime === null) return { ok: true, data: [] }; // 終日＝空いていない時間（記録とはつながらない）
  const ml = await manualLinks(client, target, scope);
  if (!ml.ok) return ml;
  if (ml.data.length === 0) return { ok: true, data: [] };
  const title = await titleOf(client, target);

  if (target.source === "single" || scope === "this") {
    // いまの長さのまま、新しい日時へ
    const day = target.source === "single" ? null : target.occurrenceDate;
    const len = await currentLength(client, target, day);
    if (len === null) return { ok: true, data: [] };
    const s = fromLocalInputs(newDate, newTime, timeZone);
    if (!s) return { ok: true, data: [] };
    const span = spanDays(s, new Date(Date.parse(s) + len).toISOString(), timeZone);
    return { ok: true, data: report(ml.data, brokenBySpan(ml.data, span, timeZone), title) };
  }
  const sr = await seriesRule(client, target.seriesId);
  if (!sr || sr.all_day || sr.duration_min === null) return { ok: true, data: [] };
  const from = scope === "following" ? (newDate < target.occurrenceDate ? newDate : target.occurrenceDate) : null;
  const rule: Rule = {
    weekdays: replaceWeekday(sr.weekdays, target.occurrenceDate, newDate),
    startTime: newTime,
    durationMin: sr.duration_min,
    startsOn: from ?? (newDate < sr.starts_on ? newDate : sr.starts_on),
    untilOn: sr.until_on !== null && sr.until_on < newDate ? newDate : sr.until_on,
    ruleTimeZone: sr.timezone,
  };
  const links = ml.data.filter((l): l is ManualLink & { occurrenceDate: string } => l.occurrenceDate !== null);
  const ov = await overridesOf(client, target.seriesId, links.map((l) => l.occurrenceDate), timeZone);
  return { ok: true, data: report(ml.data, brokenByRule(links, rule, ov, timeZone), title) };
}

async function currentLength(client: SupabaseClient, target: PlanTarget, day: string | null): Promise<number | null> {
  if (target.source === "single") {
    const r = await client.from("calendar_events").select("starts_at, ends_at").eq("id", target.eventId).maybeSingle();
    if (!r.data?.starts_at || !r.data?.ends_at) return null;
    return Date.parse(String(r.data.ends_at)) - Date.parse(String(r.data.starts_at));
  }
  const pr = await plansBetween(client, addDays(day as string, -1), addDays(day as string, 1));
  if (!pr.ok) return null;
  const p = pr.data.find((x) => sameKey(x.key, { eventId: null, seriesId: target.seriesId, occurrenceDate: target.occurrenceDate }));
  return p ? Date.parse(p.endsAt) - Date.parse(p.startsAt) : null;
}

// 記録の日時を変える前
export async function linkBrokenBySessionTime(
  client: SupabaseClient,
  sessionId: string,
  newStartedAt: string,
  timeZone: string,
): Promise<Result<BrokenLink[]>> {
  const cur = await readLink(client, sessionId);
  if (!cur.ok) return cur.code === "session_not_found" ? { ok: true, data: [] } : cur;
  if (cur.data.mode !== "manual" || !isLinked(cur.data)) return { ok: true, data: [] };
  const oldDay = dayOf(cur.data.startedAt, timeZone);
  const pr = await plansBetween(client, addDays(oldDay, -1), addDays(oldDay, 1));
  if (!pr.ok) return pr;
  const plan = pr.data.find((p) => sameKey(p.key, cur.data));
  if (!plan) return { ok: true, data: [] };
  const newDay = dayOf(newStartedAt, timeZone);
  if (newDay >= plan.startDate && newDay <= plan.endDate) return { ok: true, data: [] };
  return {
    ok: true,
    data: [{ sessionId, startedAt: cur.data.startedAt, planTitle: plan.title, occurrenceDate: cur.data.occurrenceDate }],
  };
}

// 1回だけの予定をドラッグで動かして外れたつながりを、「元に戻す」でつなぎ直す
export async function relink(client: SupabaseClient, links: { sessionId: string; key: PlanKey }[]): Promise<boolean> {
  let ok = true;
  for (const l of links) {
    const r = await callLink(client, l.sessionId, l.key);
    if (r.error) ok = false;
  }
  return ok;
}
