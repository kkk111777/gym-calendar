"use server";

// カレンダー：読む（手順2-2）と、予定を作る・直す・動かす・消す・元に戻す（手順2-3）。サーバー側で動く
//   誰の予定かは画面から受け取らない。ログイン中の人として DB に聞き、RLS で自分の分しか触れない
import { loadCalendarRange, type Result } from "@/lib/calendar/data";
import type { Entry } from "@/lib/calendar/entries";
import { rangeFromView } from "@/lib/calendar/entries";
import { cleanWeekdays, formShape, isDate, isTime, validatePlan, type PlanForm, type Scope } from "@/lib/calendar/edit";
import {
  createPlan,
  deletePlan,
  editPlan,
  findPlanOverlaps,
  getSeries,
  movePlan,
  overlapsAfterMove,
  planDefaults,
  undoMove,
  type Candidate,
  type Exclude,
  type PlanTarget,
  type SeriesRow,
  type UndoToken,
} from "@/lib/calendar/plans";
import {
  linkBrokenBySessionTime,
  linkSession,
  linksBrokenByEdit,
  linksBrokenByMove,
  planChoicesFor,
  resetSessionLink,
  sessionChoicesFor,
  undoLink,
  unlinkSession,
  type PlanChoices,
  type SessionChoices,
} from "@/lib/calendar/link-store";
import type { BrokenLink, LinkMode, LinkState, LinkUndo, PlanKey } from "@/lib/calendar/links";
import { postponeAndLink, undoPostpone, type PostponeDone } from "@/lib/calendar/postpone";
import { toLocalInputs } from "@/lib/records/time";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

async function session() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return null;
  const { data: p } = await supabase.from("profiles").select("timezone").maybeSingle();
  const timeZone = String(p?.timezone ?? "Asia/Tokyo");
  const today = toLocalInputs(new Date().toISOString(), timeZone).date;
  return { supabase, timeZone, today };
}

export async function loadCalendarAction(startStr: string, endStr: string): Promise<Result<Entry[]>> {
  if (typeof startStr !== "string" || typeof endStr !== "string") return { ok: false, code: "bad_input" };
  const range = rangeFromView(startStr, endStr);
  if (!range) return { ok: false, code: "bad_range" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  return loadCalendarRange(s.supabase, range.from, range.to, s.timeZone);
}

// ---- 入力の確かめ（画面から来たものは信じない） ---------------------------------
function parseTarget(v: unknown): PlanTarget | null {
  if (!v || typeof v !== "object") return null;
  const t = v as Record<string, unknown>;
  if (t.source === "single" && isId(t.eventId)) return { source: "single", eventId: t.eventId };
  if (t.source === "series" && isId(t.seriesId) && isDate(t.occurrenceDate) && (t.eventId === null || isId(t.eventId))) {
    return { source: "series", seriesId: t.seriesId, occurrenceDate: t.occurrenceDate, eventId: t.eventId as string | null };
  }
  return null;
}

const parseScope = (v: unknown): Scope | null => (v === "this" || v === "following" || v === "all" ? v : null);

function parseForm(v: unknown): PlanForm | null {
  if (!v || typeof v !== "object") return null;
  const f = v as Record<string, unknown>;
  if (f.kind !== "gym" && f.kind !== "busy") return null;
  const str = (x: unknown) => (typeof x === "string" ? x : "");
  return {
    kind: f.kind,
    title: str(f.title).slice(0, 200),
    memo: str(f.memo).slice(0, 2000),
    allDay: f.allDay === true,
    date: str(f.date),
    startTime: str(f.startTime),
    durationMin: typeof f.durationMin === "number" ? f.durationMin : NaN,
    endDate: str(f.endDate),
    repeat: f.repeat === true,
    weekdays: cleanWeekdays(f.weekdays),
    startsOn: str(f.startsOn),
    untilOn: f.untilOn === null ? null : str(f.untilOn),
  };
}

// ---- 入力欄を開くときの値 ---------------------------------------------------
export type PlanContext = {
  defaults: { startTime: string; durationMin: number };
  series: SeriesRow | null;
  today: string;
};

export async function planContextAction(seriesId: string | null): Promise<Result<PlanContext>> {
  if (seriesId !== null && !isId(seriesId)) return { ok: false, code: "bad_input" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  const defaults = await planDefaults(s.supabase, s.timeZone);
  let series: SeriesRow | null = null;
  if (seriesId) {
    const r = await getSeries(s.supabase, seriesId);
    if (!r.ok) return r;
    series = r.data;
  }
  return { ok: true, data: { defaults, series, today: s.today } };
}

// ---- 保存（作る・直す） -----------------------------------------------------
//   force＝false のとき、重なりがあれば保存せずに知らせる（code: "overlap"）。「このまま保存」で force＝true
//   allowUnlink＝false のとき、自分でつないだ記録とのつながりが外れるなら保存せずに知らせる（code: "link_break"）
export type SaveResult =
  | { ok: true; data: null }
  | { ok: false; code: string; conflicts?: string[]; errors?: string[]; broken?: BrokenLink[] };

export async function savePlanAction(input: {
  mode: "create" | "edit";
  target: unknown;
  scope: unknown;
  form: unknown;
  newId: unknown;
  force: boolean;
  allowUnlink?: boolean;
}): Promise<SaveResult> {
  const f = parseForm(input?.form);
  if (!f || !isId(input?.newId)) return { ok: false, code: "bad_input" };
  const create = input.mode === "create";
  const target = create ? null : parseTarget(input.target);
  if (!create && !target) return { ok: false, code: "bad_input" };
  const scope: Scope = target?.source === "series" ? (parseScope(input.scope) ?? "this") : "this";
  if (!create) f.repeat = target?.source === "series" && scope !== "this";
  if (f.kind === "gym") f.allDay = false;
  if (!f.allDay || f.repeat) f.endDate = f.date;
  if (target?.source === "series" && scope === "following") f.startsOn = target.occurrenceDate; // その回から

  const shapeMode = create ? "create" : target?.source === "single" ? "single" : scope;
  const errors = validatePlan(f, formShape(shapeMode, f.repeat));
  if (errors.length > 0) return { ok: false, code: "invalid", errors };

  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };

  if (!input.force) {
    const cand: Candidate = f.repeat
      ? {
          kind: f.kind,
          type: "pattern",
          allDay: f.allDay,
          weekdays: f.weekdays,
          startTime: f.allDay ? null : f.startTime,
          durationMin: f.allDay ? null : f.durationMin,
          startsOn: f.startsOn,
          untilOn: f.untilOn,
        }
      : { kind: f.kind, type: "once", allDay: f.allDay, date: f.date, endDate: f.endDate, startTime: f.startTime, durationMin: f.durationMin };
    const exclude: Exclude =
      target?.source === "single"
        ? { eventId: target.eventId }
        : target?.source === "series"
          ? { seriesId: target.seriesId, occurrenceDate: scope === "this" ? target.occurrenceDate : null }
          : {};
    const ov = await findPlanOverlaps(s.supabase, cand, exclude, s.timeZone, s.today);
    // 重なりを調べられなくても、保存は止めない（知らせるだけの機能なので）
    if (ov.ok && ov.data.length > 0) return { ok: false, code: "overlap", conflicts: ov.data.map((x) => x.label) };
  }

  if (!create && input.allowUnlink !== true) {
    const br = await linksBrokenByEdit(s.supabase, target as PlanTarget, scope, f, s.timeZone);
    if (!br.ok) return { ok: false, code: br.code };
    if (br.data.length > 0) return { ok: false, code: "link_break", broken: br.data };
  }

  const r = create
    ? await createPlan(s.supabase, input.newId, f, s.timeZone)
    : await editPlan(s.supabase, target as PlanTarget, scope, f, input.newId, s.timeZone);
  return r.ok ? { ok: true, data: null } : { ok: false, code: r.code };
}

// ---- 消す（記録は消えない） ---------------------------------------------------
export async function deletePlanAction(input: { target: unknown; scope: unknown; newId: unknown }): Promise<Result<null>> {
  const target = parseTarget(input?.target);
  const scope = parseScope(input?.scope) ?? "this";
  if (!target || !isId(input?.newId)) return { ok: false, code: "bad_input" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  return deletePlan(s.supabase, target, scope, input.newId);
}

// ---- 動かす（ドラッグ）→ 元に戻すための形と、重なりを返す -------------------------
export async function movePlanAction(input: {
  target: unknown;
  scope: unknown;
  newDate: unknown;
  newTime: unknown;
  newId: unknown;
  allowUnlink?: boolean;
}): Promise<{ ok: true; data: { undo: UndoToken; conflicts: string[] } } | { ok: false; code: string; broken?: BrokenLink[] }> {
  const target = parseTarget(input?.target);
  const scope = parseScope(input?.scope) ?? "this";
  const newTime = input?.newTime ?? null;
  if (!target || !isId(input?.newId) || !isDate(input?.newDate) || (newTime !== null && !isTime(newTime))) {
    return { ok: false, code: "bad_input" };
  }
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  const br = await linksBrokenByMove(s.supabase, target, scope, input.newDate, newTime as string | null, s.timeZone);
  if (!br.ok) return { ok: false, code: br.code };
  if (br.data.length > 0 && input.allowUnlink !== true) return { ok: false, code: "link_break", broken: br.data };
  const r = await movePlan(s.supabase, target, scope, input.newDate, newTime as string | null, input.newId, s.timeZone);
  if (!r.ok) return r;
  if (r.data.type === "event" && br.data.length > 0) {
    // 1回だけの予定：外れたつながりを「元に戻す」でつなぎ直せるように覚えておく
    r.data.relink = br.data.map((b) => ({ sessionId: b.sessionId, eventId: (r.data as { id: string }).id }));
  }
  const ov = await overlapsAfterMove(s.supabase, target, scope, r.data, s.timeZone, s.today);
  return { ok: true, data: { undo: r.data, conflicts: ov.map((x) => x.label) } };
}

export async function undoMoveAction(token: unknown): Promise<Result<null>> {
  const parsed = parseMoveUndo(token);
  if (!parsed) return { ok: false, code: "bad_input" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  return undoMove(s.supabase, parsed);
}

function parseMoveUndo(token: unknown): UndoToken | null {
  if (!token || typeof token !== "object") return null;
  const t = token as Record<string, unknown>;
  let parsed: UndoToken | null = null;
  if (t.type === "event" && isId(t.id) && t.prev && typeof t.prev === "object") {
    const p = t.prev as Record<string, unknown>;
    const relink = Array.isArray(t.relink)
      ? (t.relink as Record<string, unknown>[])
          .filter((l) => isId(l?.sessionId) && isId(l?.eventId))
          .map((l) => ({ sessionId: l.sessionId as string, eventId: l.eventId as string }))
      : undefined;
    parsed = {
      type: "event",
      id: t.id,
      relink,
      prev: {
        all_day: p.all_day === true,
        starts_at: typeof p.starts_at === "string" ? p.starts_at : null,
        ends_at: typeof p.ends_at === "string" ? p.ends_at : null,
        start_date: isDate(p.start_date) ? p.start_date : null,
        end_date: isDate(p.end_date) ? p.end_date : null,
      },
    };
  } else if (t.type === "series" && t.snapshot && typeof t.snapshot === "object" && (t.removeId === null || isId(t.removeId))) {
    parsed = { type: "series", snapshot: t.snapshot, removeId: t.removeId as string | null };
  }
  return parsed;
}

// =====================================================================
// 予定と記録のつなぎ（手順2-4）
// =====================================================================
function parseKey(v: unknown): PlanKey | null {
  if (!v || typeof v !== "object") return null;
  const k = v as Record<string, unknown>;
  if (isId(k.eventId) && (k.seriesId === null || k.seriesId === undefined)) return { eventId: k.eventId, seriesId: null, occurrenceDate: null };
  if (isId(k.seriesId) && isDate(k.occurrenceDate) && (k.eventId === null || k.eventId === undefined)) {
    return { eventId: null, seriesId: k.seriesId, occurrenceDate: k.occurrenceDate };
  }
  return null;
}

function parseState(v: unknown): LinkState | null {
  if (!v || typeof v !== "object") return null;
  const t = v as Record<string, unknown>;
  const mode = t.mode as LinkMode;
  if (mode !== "auto" && mode !== "manual" && mode !== "off") return null;
  if (t.eventId === null && t.seriesId === null) return { mode, eventId: null, seriesId: null, occurrenceDate: null };
  const key = parseKey({ eventId: t.eventId ?? undefined, seriesId: t.seriesId ?? undefined, occurrenceDate: t.occurrenceDate });
  return key ? { mode, ...key } : null;
}

// 予定から「記録とつなぐ」：その日の記録の一覧
export async function sessionChoicesAction(input: { key: unknown; startDate: unknown; endDate: unknown }): Promise<Result<SessionChoices>> {
  const key = parseKey(input?.key);
  if (!key || !isDate(input?.startDate) || !isDate(input?.endDate)) return { ok: false, code: "bad_input" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  return sessionChoicesFor(s.supabase, key, { startDate: input.startDate, endDate: input.endDate }, s.timeZone);
}

// 記録から「予定とつなぐ」「つなぎ先を変更する」：その日の予定の一覧
export async function planChoicesAction(sessionId: unknown): Promise<Result<PlanChoices>> {
  if (!isId(sessionId)) return { ok: false, code: "bad_input" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  return planChoicesFor(s.supabase, sessionId, s.timeZone);
}

export async function linkAction(input: { sessionId: unknown; key: unknown }): Promise<Result<LinkUndo>> {
  const key = parseKey(input?.key);
  if (!isId(input?.sessionId) || !key) return { ok: false, code: "bad_input" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  return linkSession(s.supabase, input.sessionId, key);
}

export async function unlinkAction(sessionId: unknown): Promise<Result<LinkUndo>> {
  if (!isId(sessionId)) return { ok: false, code: "bad_input" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  return unlinkSession(s.supabase, sessionId);
}

export async function resetLinkAction(sessionId: unknown): Promise<Result<LinkUndo>> {
  if (!isId(sessionId)) return { ok: false, code: "bad_input" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  return resetSessionLink(s.supabase, sessionId);
}

function parseLinkUndo(token: unknown): LinkUndo | null {
  if (!token || typeof token !== "object") return null;
  const t = token as Record<string, unknown>;
  const before = parseState(t.before);
  const after = parseState(t.after);
  if (!isId(t.sessionId) || !before || !after) return null;
  return { sessionId: t.sessionId, before, after };
}

export async function undoLinkAction(token: unknown): Promise<Result<{ differs: boolean }>> {
  const parsed = parseLinkUndo(token);
  if (!parsed) return { ok: false, code: "bad_input" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  return undoLink(s.supabase, parsed);
}

// 前倒し・延期：別の日の予定を記録の日に動かしてつなぐ（2026-12-20 本人決定）。重なりも返す
export async function postponeLinkAction(input: { sessionId: unknown; key: unknown; newId: unknown }): Promise<Result<PostponeDone>> {
  const key = parseKey(input?.key);
  if (!isId(input?.sessionId) || !key || !isId(input?.newId)) return { ok: false, code: "bad_input" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  return postponeAndLink(s.supabase, input.sessionId, key, input.newId, s.timeZone, s.today);
}

export async function undoPostponeAction(token: unknown): Promise<Result<null>> {
  if (!token || typeof token !== "object") return { ok: false, code: "bad_input" };
  const t = token as Record<string, unknown>;
  const link = parseLinkUndo(t.link);
  const move = parseMoveUndo(t.move);
  if (!link || !move) return { ok: false, code: "bad_input" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  return undoPostpone(s.supabase, { link, move });
}

// 記録の日時を変える前の確かめ（過去の記録の画面から）
export async function sessionTimeLinkCheckAction(sessionId: unknown, startedAt: unknown): Promise<Result<BrokenLink[]>> {
  if (!isId(sessionId) || typeof startedAt !== "string" || Number.isNaN(Date.parse(startedAt))) return { ok: false, code: "bad_input" };
  const s = await session();
  if (!s) return { ok: false, code: "not_logged_in" };
  return linkBrokenBySessionTime(s.supabase, sessionId, startedAt, s.timeZone);
}
