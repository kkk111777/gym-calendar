// 提案画面に出す内容を組み立てる（フェーズ3 手順3-4-①、2026-12-24 本人承認）。計算だけで、DB には触らない。
//
// 決まり
// * 並びと言葉は v1.8 の提案画面と同じ：前回やった内容 → 体の状態 → いつ行く？ → ポイント → メニュー → 変えたところ → 部位ごとの回復
// * 回復は必ず「推定」。回復した／していないとは言い切らない
// * 前回の内容は、計算用に変えた値ではなく、記録そのものから作る（時間や補助重量の記録も正しく出すため）
// * 重さの計算とその日の調整が重なったときは、「変えたところ」に両方の理由を出す（v1.8 は調整だけ。2026-12-25 本人決定。計算は変えない）
// * 画面（ブラウザ）に渡すので、文字・数字だけの形にする
import type { CalendarRow } from "../calendar/entries.ts";
import { GROUP_LABEL, goalParams } from "../engine/config.ts";
import type { Settings } from "../engine/settings.ts";
import type { Change, FitTime, Plan } from "../engine/adapt.ts";
import { exerciseSide } from "../engine/model.ts";
import type { EmptyProposal } from "../engine/proposal.ts";
import { rirText, weightText, type Item } from "../engine/progression.ts";
import { REFERENCES } from "../engine/references.ts";
import { formatDuration } from "../exercises/catalog.ts";
import { formatClock, formatDay } from "../records/time.ts";
import type { WorkoutSet } from "../records/workout.ts";
import { DEFAULT_SCHEDULE, scheduleText } from "../settings/schedule.ts";
import type { MenuProposal } from "./candidates.ts";
import { repsRange, type ExerciseOption, type ItemDefaults } from "./draft.ts";
import { itemTime } from "./fit.ts";
import { cardioMinutes, menuTime, minutesText, restMinutes, timeKind, timeSummary, type TimeSummary } from "./time.ts";
import type { MenuExercise, MenuInput, MenuSource } from "./convert.ts";

export type MenuItemView = {
  name: string;
  line: string; // 「60kg × 8〜12回 × 3セット」
  sub: string; // 休憩と止めどころ
  tags: string[];
  reasons: string[];
  time: string; // 「約12分（休憩3分で計算）」
  // ここから下は、登録の前に直すための値（手順3-4-②）
  exerciseId: string;
  bw: boolean;
  weight: number | null;
  step: number;
  repsText: string;
  repsMin: number;
  repsMax: number;
  sets: number;
  rest: string;
  rir: string;
};
export type PlanView = {
  items: MenuItemView[];
  cardio: { text: string; reason: string } | null;
  focus: string[];
  changes: { what: string; why: string }[];
  time: TimeSummary;
  fit: { text: string; names: string[] } | null; // 時間に合わせて変えたこと。変えていなければ null
};
export type RecoveryRow = { label: string; status: string; detail: string; reasons: string[] };
export type CandidateView = {
  key: string; // 開始時刻（ISO）
  endsAt: string; // 終わりの時刻（ISO）
  label: string; // 「12月25日（金） 18:00〜19:00」
  recommended: boolean;
  short: number | null; // 空きが短い日の候補の長さ（分）
  restText: string | null; // 早めの部分メニューで休ませる部位
  plan: PlanView;
  recovery: RecoveryRow[];
};
export type ProposalView =
  | { empty: true; message: string }
  | {
      empty: false;
      goalLabel: string;
      side: string;
      notices: string[];
      last: { label: string; exercises: { name: string; text: string; unusual: boolean }[] };
      ready: { label: string; reasons: string[] };
      earliest: string;
      nextGym: string | null;
      schedule: string; // 候補を探す曜日と時間帯 // もう入っている、次のジムの予定
      candidates: CandidateView[];
      fallback: { plan: PlanView; recovery: RecoveryRow[] }; // 候補が0件のとき
      exercises: ExerciseOption[]; // 登録の前に選べる種目
      defaults: ItemDefaults; // 足した種目の回数・セット数の初期値
      notes: string[];
      diet: boolean;
      references: { no: number; title: string; url: string | null }[];
      minutes: number; // 1回の時間（今回だけの切り替えも入れたもの）
    };

const when = (d: Date | string, tz: string) => {
  const iso = typeof d === "string" ? d : d.toISOString();
  return `${formatDay(iso, tz)} ${formatClock(iso, tz)}`;
};
const range = (start: Date | string, end: Date | string, tz: string) => `${when(start, tz)}〜${formatClock(typeof end === "string" ? end : end.toISOString(), tz)}`;

/** 1種目のセットを短い言葉にする。「60kg：10・9回（あと1回）」「補助30kg：10回」「45秒・40秒」 */
export function setsText(sets: WorkoutSet[]): string {
  const parts: { head: string; values: string[]; unit: string }[] = [];
  for (const s of sets) {
    const head =
      s.record_type === "time_only" ? "" : s.record_type === "reps_only" || (s.record_type === "weight_reps" && !s.weight_kg) ? "自重" : `${s.record_type === "assisted_reps" ? "補助" : ""}${s.weight_kg}kg`;
    const value = s.record_type === "time_only" ? formatDuration(s.duration_sec ?? 0) : String(s.reps ?? 0);
    const unit = s.record_type === "time_only" ? "" : "回";
    const p = parts.at(-1);
    if (p && p.head === head && p.unit === unit) p.values.push(value);
    else parts.push({ head, values: [value], unit });
  }
  const rir = sets.at(-1)?.rir;
  const tail = rir === null || rir === undefined ? "" : rir === 0 ? "（最後は限界まで）" : `（最後は、あと${rir >= 4 ? "4回以上" : `${rir}回`}できた）`;
  return parts.map((p) => `${p.head ? `${p.head}：` : ""}${p.values.join("・")}${p.unit}`).join("、") + tail;
}

function lastExercises(sets: WorkoutSet[], input: MenuInput) {
  const groups = new Map<string, WorkoutSet[]>();
  for (const s of sets.slice().sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    if (!groups.has(s.exercise_id)) groups.set(s.exercise_id, []);
    groups.get(s.exercise_id)?.push(s);
  }
  return [...groups].map(([id, list]) => ({
    name: input.keyOf.get(id) ?? "（種目）",
    text: setsText(list.sort((a, b) => a.set_number - b.set_number)),
    unusual: list.some((s) => s.is_unusual),
  }));
}

/** 「変えたところ」の理由。重さのルールで実際に重さが変わったのに、その日の調整の理由しか出ていなければ、ルールの理由を前に足す */
export function changeWhy(c: Change, items: Item[]): string {
  const it = items.find((i) => c.what.startsWith(`${i.name}：重さ `));
  if (!it || c.why.includes(it.reason)) return c.why;
  // 0＝目的に合わせて計算し直し、3＝2回続けて届かず下げる（軽めの日でも、ここからさらに下げる）。
  // 重くするルールは、軽めの日や「増やさない」で打ち消されることがあるので、理由の重さと提案の重さが同じときだけ
  const applied = it.rule === 0 || it.rule === 3 || it.reason.includes(`→${it.weight}kg`);
  return applied ? `${it.reason} ${c.why}` : c.why;
}

/** メニューを直すときに選べる種目（しまった種目は出さない） */
export function exerciseOptions(exercises: MenuExercise[], keyOf: Map<string, string>): ExerciseOption[] {
  return exercises
    .filter((e) => !e.archived)
    .map((e) => ({ id: e.id, name: keyOf.get(e.id) as string, type: e.recordType, step: e.step, kind: timeKind(e) }))
    .sort((a, b) => a.name.localeCompare(b.name, "ja"));
}

/** 足した種目の、回数・セット数などの初期値（目的で変わる） */
export function itemDefaults(cfg: Settings): ItemDefaults {
  const goal = goalParams(cfg);
  return { repsMin: goal.reps.min, repsMax: goal.reps.max, sets: goal.sets.min, rest: `${goal.rest.min}〜${goal.rest.max}分`, rir: rirText(goal, 0) };
}

/** 上下交互で、今回と反対側の種目を外した理由。計算の文（v1.8）は「今のメニューに入っていない」で事実とずれるため、画面でだけ言いかえる */
function otherSideWhy(c: Change, side: string | null, input: MenuInput): string | null {
  if (!c.what.startsWith("外した：") || (side !== "上半身" && side !== "下半身")) return null;
  const def = input.data.catalog[c.what.slice("外した：".length)];
  return def && exerciseSide(def) !== side ? `今回は${side}の日なので、反対側の種目は休みます。次の回でまた候補になります。` : null;
}

/** 時間に合わせて変えたことの、短い知らせ */
function fitText(t: FitTime | undefined): PlanView["fit"] {
  if (!t) return null;
  const parts = [t.dropped.length && `${t.dropped.length}種目を外しました`, t.reduced.length && `${t.reduced.length}種目のセットを減らしました`, t.cardioFrom !== null && "有酸素運動を短くしました"].filter(Boolean);
  return parts.length ? { text: `時間に合わせて、${parts.join("。")}。休憩は短くしていません。`, names: t.dropped } : null;
}

/** 有酸素運動を別の日にしたときは、「最後に有酸素運動」と言わない（計算の文は v1.8 のままなので、画面でだけ言いかえる） */
const focusText = (f: string, skipped: boolean) => (skipped ? f.replace("して、最後に有酸素運動 ", "します。有酸素運動は別の日に ").replace("最後に有酸素運動 ", "有酸素運動は別の日に ") : f);

function planView(plan: Pick<Plan, "items" | "cardio" | "focus" | "changes" | "time">, side: string | null, input: MenuInput): PlanView {
  const kindOf = (name: string) => input.kindOf.get(name) ?? timeKind({ id: "" });
  const time = menuTime(plan.items.map((it) => itemTime(it, kindOf(it.name))), cardioMinutes(plan.cardio?.text));
  return {
    time: timeSummary(time, plan.time?.limit ?? input.data.cfg.durationMin),
    fit: fitText(plan.time),
    items: plan.items.map((it, i) => ({
      time: `約${Math.round(time.each[i])}分（休憩${minutesText(restMinutes(it.restText, kindOf(it.name).small))}で計算）`,
      name: it.name,
      line: `${weightText(it)} × ${it.repsText} × ${it.sets}セット`,
      sub: `休憩${it.restText}／最後のセットは、${it.rirText}`,
      tags: [it.first && "初めて", it.light && "軽め", it.added && "代わり"].filter((t): t is string => !!t),
      exerciseId: input.idOf.get(it.name) ?? "",
      bw: it.bw,
      weight: it.weight,
      step: input.data.catalog[it.name]?.step || input.data.cfg.plateStep,
      repsText: it.repsText,
      ...repsRange(it.repsText),
      sets: it.sets,
      rest: it.restText,
      rir: it.rirText,
      reasons: [it.reason, ...(it.setNote ? [`セット数：${it.setNote}`] : []), ...(it.adjust ?? []).map((a) => `調整：${a}`)],
    })),
    cardio: plan.cardio ? { text: plan.cardio.text, reason: plan.cardio.reason } : null,
    focus: plan.focus.map((f) => focusText(f, !!plan.time?.cardioFrom && cardioMinutes(plan.cardio?.text) === 0)),
    changes: plan.changes.map((c) => ({ what: c.what, why: otherSideWhy(c, side, input) ?? changeWhy(c, plan.items) })),
  };
}

function recoveryView(p: MenuProposal, at: Date, tz: string): RecoveryRow[] {
  return p.recovery.map((r) => {
    const left = Math.ceil((r.end.getTime() - at.getTime()) / 3600000);
    return {
      label: r.label,
      status: left <= 0 ? "回復の目安を過ぎている（推定）" : `まだ回復の途中（推定）。目安まであと約${left}時間`,
      detail: `前のトレーニングから約${r.hours}時間、${when(r.end, tz)}ごろが目安${r.stage === "初期値のまま" ? "" : `（あなたの記録${r.records}回で調整ずみ）`}`,
      reasons: r.reasons,
    };
  });
}

export function toProposalView(p: MenuProposal | EmptyProposal, input: MenuInput, source: MenuSource, rows: CalendarRow[], now: Date): ProposalView {
  if (p.empty) return { empty: true, message: "まだ筋トレの記録がありません。1回記録して「終える」を押すと、次のジムの日とメニューの提案が出ます。" };
  const tz = input.data.timeZone;
  const lastId = input.data.sessions.at(-1)?.id;
  const last = source.sessions.find((s) => s.id === lastId);
  const next = rows
    .filter((r) => r.kind === "gym" && r.status !== "done" && r.startsAt && r.endsAt && Date.parse(r.endsAt) > now.getTime())
    .sort((a, b) => Date.parse(a.startsAt as string) - Date.parse(b.startsAt as string))[0];

  const notices: string[] = [];
  if (!input.goalChosen) notices.push(`最初の5つの質問がまだなので、目的は「${p.goalLabel}」、1回${input.data.cfg.durationMin}分として考えました。`);
  if (source.location === "home" || source.location === "both") notices.push("自宅用のメニューは準備中です。今はジムでやる種目で提案しています。");

  const view: ProposalView = {
    empty: false,
    goalLabel: p.goalLabel,
    side: p.side,
    notices,
    last: { label: last?.endedAt ? when(last.endedAt, tz) : "", exercises: last ? lastExercises(last.sets, input) : [] },
    ready: { label: p.ready.label, reasons: p.ready.reasons },
    earliest: when(p.earliest, tz),
    schedule: scheduleText(source.schedule ?? DEFAULT_SCHEDULE),
    nextGym: next ? `${range(next.startsAt as string, next.endsAt as string, tz)}　${next.title}` : null,
    candidates: p.candidates.map((c, i) => ({
      key: c.start.toISOString(),
      endsAt: c.end.toISOString(),
      label: range(c.start, c.end, tz),
      recommended: i === p.recommended,
      short: c.short ? Math.round((c.end.getTime() - c.start.getTime()) / 60000) : null,
      restText: c.kind === "partial" ? c.blocked.map((g) => GROUP_LABEL[g]).join("・") : null,
      plan: planView(c.plan as Plan, p.side, input),
      recovery: recoveryView(p, c.start, tz),
    })),
    fallback: { plan: planView(p, p.side, input), recovery: recoveryView(p, now, tz) },
    exercises: exerciseOptions(source.exercises, input.keyOf),
    defaults: itemDefaults(input.data.cfg),
    notes: p.notes,
    diet: p.goal === "ダイエット",
    references: [],
    minutes: input.data.cfg.durationMin,
  };
  // 文の中の［番号］に出てくる参考文献だけを並べる
  const used = new Set([...JSON.stringify(view).matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
  view.references = REFERENCES.filter((r) => used.has(r.no)).map((r) => ({ no: r.no, title: r.title, url: r.url }));
  return view;
}
