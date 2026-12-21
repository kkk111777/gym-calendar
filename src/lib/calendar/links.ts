// 予定と記録の「つなぎ」を自分で直す（フェーズ2 手順2-4、2026-12-19 本人承認）：計算だけ。画面・サーバー・テストから使う
//
// 決まり
// * つなぎ方は記録（workout_sessions）が持つ：auto（自動）／manual（自分でつないだ）／off（自分で外した）
// * manual と off は自動の判定より強い。「自動に戻す」を押したときだけ auto に戻る（DB の関数がそう動く）
// * 自動のつなぎは「手でつないだ・外した記録」と予定・記録の中身だけで決まる（順番によらない）
//   → 元に戻すときは、その記録のつなぎ方（manual の相手／off／auto）を戻せば、ほかの自動のつなぎも元どおりになる
// * つなげるのは、記録の日（その人の時間帯）が予定の「始まる日〜終わる日」に入るジム予定だけ
//   一覧に出すのもその日の分だけ（日をまたぐ予定は翌日の記録も）
// * ほかの記録（予定）と手でつないであるものは選べない。自動でつながっているものは選べる（つなぎ直す）
import { addDays, type Entry } from "./entries.ts";
import { fromLocalInputs, toLocalInputs } from "../records/time.ts";
import { daysBetween, isoWeekday } from "./edit.ts";

export type LinkMode = "auto" | "manual" | "off";

// どの予定の回か（1回だけの予定＝eventId、繰り返しの回＝seriesId＋occurrenceDate）
export type PlanKey = { eventId: string | null; seriesId: string | null; occurrenceDate: string | null };

export type LinkState = PlanKey & { mode: LinkMode };

// 元に戻すための記録：操作の前と後のつなぎ方
export type LinkUndo = { sessionId: string; before: LinkState; after: LinkState };

export const NO_PLAN: PlanKey = { eventId: null, seriesId: null, occurrenceDate: null };

export function isLinked(k: PlanKey) {
  return k.eventId !== null || k.seriesId !== null;
}

export function sameKey(a: PlanKey, b: PlanKey) {
  if (!isLinked(a) || !isLinked(b)) return !isLinked(a) && !isLinked(b);
  if (a.eventId !== null || b.eventId !== null) return a.eventId === b.eventId && a.seriesId === null && b.seriesId === null;
  return a.seriesId === b.seriesId && a.occurrenceDate === b.occurrenceDate;
}

export function sameState(a: LinkState, b: LinkState) {
  return a.mode === b.mode && sameKey(a, b);
}

export function planKeyId(k: PlanKey) {
  return k.eventId ? `e:${k.eventId}` : `s:${k.seriesId}:${k.occurrenceDate}`;
}

// 元に戻すときに呼ぶ DB の関数（1回で終わる）
export type RestoreCall =
  | { fn: "link_workout_session"; key: PlanKey }
  | { fn: "unlink_workout_session" }
  | { fn: "reset_workout_session_link" };

export function restoreCall(before: LinkState): RestoreCall {
  if (before.mode === "manual" && isLinked(before)) return { fn: "link_workout_session", key: before };
  if (before.mode === "off") return { fn: "unlink_workout_session" };
  return { fn: "reset_workout_session_link" };
}

// ---------------------------------------------------------------------
// 日付
// ---------------------------------------------------------------------
export function dayOf(iso: string, timeZone: string) {
  return toLocalInputs(iso, timeZone).date;
}

// 予定の「始まる日」「終わる日」（DB と同じ：終わりちょうどの0時は前の日のうち）
export function spanDays(startIso: string, endIso: string, timeZone: string) {
  return {
    startDate: dayOf(startIso, timeZone),
    endDate: dayOf(new Date(Date.parse(endIso) - 1).toISOString(), timeZone),
  };
}

export function dayInSpan(day: string, span: { startDate: string; endDate: string }) {
  return span.startDate <= day && day <= span.endDate;
}

// 繰り返しの決まりで、その日（元の回の日）の予定がどこからどこまでになるか。回がなければ null
export type Rule = {
  weekdays: number[];
  startTime: string;
  durationMin: number;
  startsOn: string;
  untilOn: string | null;
  ruleTimeZone: string; // 決まりの時間帯
};

export function ruleSpanOn(d: string, rule: Rule, timeZone: string) {
  if (d < rule.startsOn || (rule.untilOn !== null && d > rule.untilOn)) return null;
  if (!rule.weekdays.includes(isoWeekday(d))) return null;
  const s = fromLocalInputs(d, rule.startTime, rule.ruleTimeZone);
  if (!s) return null;
  const e = new Date(Date.parse(s) + rule.durationMin * 60000).toISOString();
  return spanDays(s, e, timeZone);
}

// ---------------------------------------------------------------------
// 選ぶ一覧
// ---------------------------------------------------------------------
export type SessionInfo = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  location: "gym" | "home";
  exerciseNames: string[];
  setCount: number;
  link: LinkState;
};

export type PlanInfo = {
  key: PlanKey;
  title: string;
  startsAt: string;
  endsAt: string;
  startDate: string;
  endDate: string;
  linkedSessionId: string | null;
  linkMode: LinkMode | null;
};

// 記録を選ぶ一覧の1行（予定から「記録とつなぐ」）
export type SessionChoice = {
  session: SessionInfo;
  state: "current" | "free" | "off" | "auto_other" | "manual_other";
  selectable: boolean;
  otherPlanTitle: string | null; // いまつながっている別の予定
};

export function sessionChoices(plan: PlanKey, sessions: SessionInfo[], titleOf: (k: PlanKey) => string | null): SessionChoice[] {
  return sessions
    .slice()
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((s) => {
      if (isLinked(s.link) && sameKey(s.link, plan)) return { session: s, state: "current", selectable: false, otherPlanTitle: null };
      if (isLinked(s.link)) {
        const other = titleOf(s.link) ?? "ほかの予定";
        return s.link.mode === "manual"
          ? { session: s, state: "manual_other", selectable: false, otherPlanTitle: other }
          : { session: s, state: "auto_other", selectable: true, otherPlanTitle: other };
      }
      if (s.link.mode === "off") return { session: s, state: "off", selectable: true, otherPlanTitle: null };
      return { session: s, state: "free", selectable: true, otherPlanTitle: null };
    });
}

// 予定を選ぶ一覧の1行（記録から「予定とつなぐ」「つなぎ先を変更する」）
export type PlanChoice = {
  plan: PlanInfo;
  state: "current" | "free" | "auto_other" | "manual_other";
  selectable: boolean;
  otherStartedAt: string | null; // その予定といまつながっている別の記録の開始時刻
};

export function planChoices(sessionId: string, plans: PlanInfo[], startedAtOf: (id: string) => string | null): PlanChoice[] {
  return plans
    .slice()
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.title.localeCompare(b.title))
    .map((p) => {
      if (p.linkedSessionId === sessionId) return { plan: p, state: "current", selectable: false, otherStartedAt: null };
      if (p.linkedSessionId) {
        const at = startedAtOf(p.linkedSessionId);
        return p.linkMode === "manual"
          ? { plan: p, state: "manual_other", selectable: false, otherStartedAt: at }
          : { plan: p, state: "auto_other", selectable: true, otherStartedAt: at };
      }
      return { plan: p, state: "free", selectable: true, otherStartedAt: null };
    });
}

// その日の予定だけ（記録の日が予定の始まる日〜終わる日に入るもの）
export function plansForDay<T extends { startDate: string; endDate: string }>(plans: T[], day: string): T[] {
  return plans.filter((p) => dayInSpan(day, p));
}

// ---------------------------------------------------------------------
// 延期：ほかの日の予定を、記録の日に動かしてつなぐ（2026-12-20 本人決定）
//   ふだんは日付の違う予定と記録はつながない（行けなかった予定は赤✕、別の日の筋トレは予定なしの緑✓）
//   延期として扱いたいときだけ、記録の側から選ぶ
//   * 候補：記録の日の前後 POSTPONE_DAYS 日に始まるジム予定のうち、どの記録ともつながっていないもの
//     （記録の日にかかる予定は、ふつうの「つなぐ」の一覧に出るので除く）
//   * 並び：記録の日に近い順（同じ近さなら前の日が先）→ 開始時刻順
//   * 動かし方：時刻と長さはそのまま、日付だけ記録の日へ。繰り返しの予定は「この予定のみ」
// ---------------------------------------------------------------------
export const POSTPONE_DAYS = 20;

export type PostponeChoice = { plan: PlanInfo; offsetDays: number }; // offsetDays：予定の日 − 記録の日（負＝前の予定）

export function postponeChoices(plans: PlanInfo[], day: string): PostponeChoice[] {
  return plans
    .filter((p) => p.linkedSessionId === null && !dayInSpan(day, p))
    .map((p) => ({ plan: p, offsetDays: daysBetween(day, p.startDate) }))
    .filter((c) => Math.abs(c.offsetDays) <= POSTPONE_DAYS)
    .sort(
      (a, b) =>
        Math.abs(a.offsetDays) - Math.abs(b.offsetDays) ||
        a.offsetDays - b.offsetDays ||
        a.plan.startsAt.localeCompare(b.plan.startsAt),
    );
}

// 読む期間（日をまたぐ予定も入るよう、1日ずつ広く）
export function postponeRange(day: string) {
  return { from: addDays(day, -POSTPONE_DAYS - 1), to: addDays(day, POSTPONE_DAYS + 1) };
}

export function offsetText(n: number) {
  return n < 0 ? `${-n}日前の予定` : `${n}日後の予定`;
}

// 予定の日（始まる日〜終わる日）に始めた記録だけ
export function sessionsForPlan<T extends { startedAt: string }>(
  sessions: T[],
  span: { startDate: string; endDate: string },
  timeZone: string,
): T[] {
  return sessions.filter((s) => dayInSpan(dayOf(s.startedAt, timeZone), span));
}

// 一覧を読むときの期間（予定の前後1日まで見れば、その日の予定・記録はすべて入る）
export function aroundDays(startDate: string, endDate: string) {
  return { from: addDays(startDate, -1), to: addDays(endDate, 1) };
}

// ---------------------------------------------------------------------
// 日付を変えると、自分でつないだつながりが外れるか（保存の前に確かめる）
// ---------------------------------------------------------------------
export type BrokenLink = { sessionId: string; startedAt: string; planTitle: string; occurrenceDate: string | null };

// 1回分（1回だけの予定・この回だけ）を新しい日時にしたとき
export function brokenBySpan(
  links: { sessionId: string; startedAt: string }[],
  span: { startDate: string; endDate: string },
  timeZone: string,
): string[] {
  return links.filter((l) => !dayInSpan(dayOf(l.startedAt, timeZone), span)).map((l) => l.sessionId);
}

// 繰り返しの決まりを変えたとき。overrides＝「この回だけ変更」した回（日付はそのまま引き継がれる）
export function brokenByRule(
  links: { sessionId: string; startedAt: string; occurrenceDate: string }[],
  rule: Rule,
  overrides: Map<string, { startDate: string; endDate: string }>,
  timeZone: string,
): string[] {
  return links
    .filter((l) => {
      const day = dayOf(l.startedAt, timeZone);
      const fromRule = ruleSpanOn(l.occurrenceDate, rule, timeZone);
      if (!fromRule) return true; // その回がなくなる
      const span = overrides.get(l.occurrenceDate) ?? fromRule;
      return !dayInSpan(day, span);
    })
    .map((l) => l.sessionId);
}

// ---------------------------------------------------------------------
// 中身の小窓に出す「つなぎ」のボタン
// ---------------------------------------------------------------------
export type LinkOp = "pick-session" | "pick-plan" | "change" | "unlink" | "reset";

export function linkOps(entry: Entry): LinkOp[] {
  const m = entry.detail.linkMode;
  if ((entry.type === "planned" || entry.type === "skipped") && entry.detail.ref?.kind === "gym") return ["pick-session"];
  if (entry.type === "done" && entry.detail.session) return m === "manual" ? ["change", "unlink", "reset"] : ["change", "unlink"];
  if (entry.type === "workout" && entry.detail.session) return m === "off" ? ["pick-plan", "reset"] : ["pick-plan"];
  return [];
}
