"use client";

// 予定の入力欄・範囲の選択・消す前の確認（フェーズ2 手順2-3、2026-12-18 本人承認）
//
// 決まり
// * スマホ優先：画面の下から出る入力欄。ボタンは大きく
// * 時刻は5分刻みで選ぶ。長さは 15・30・45・60・90・120分 から選ぶか、自分で入れる
//   開始を変える→終了が動く／終了を変える→長さが変わる／長さを変える→終了が動く
// * 繰り返しは曜日をいくつでも。開始日・終了日（終了日なしも可）
// * 保存を押したら、終わるまでボタンを押せない。番号は開いたときに作る＝2回送っても1件
// * 重なりがあれば知らせる。「このまま保存」で登録できる
import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_TITLE,
  DURATION_MAX,
  DURATION_MIN,
  DURATION_PRESETS,
  WEEKDAY_LABELS,
  changeDuration,
  changeEnd,
  changeStart,
  durationLabel,
  endOf,
  endTimeOptions,
  formShape,
  isoWeekday,
  startTimeOptions,
  validatePlan,
  type PlanForm,
  type Scope,
} from "@/lib/calendar/edit";
import type { PlanRef } from "@/lib/calendar/entries";
import type { SeriesRow } from "@/lib/calendar/plans";
import type { BrokenLink } from "@/lib/calendar/links";
import { formatClock, formatDay, toLocalInputs } from "@/lib/records/time";
import { planContextAction, savePlanAction, type PlanContext } from "./actions";

export type EditorRequest =
  | { mode: "create"; date: string; time: string | null }
  | { mode: "edit"; ref: PlanRef; scope: Scope; done: boolean };

export const SCOPE_LABEL: Record<Scope, { title: string; note: string }> = {
  this: { title: "この予定のみ", note: "この日の回だけ" },
  following: { title: "これ以降すべて", note: "この回と、これから先の回" },
  all: { title: "すべて", note: "最初の回から全部（過去の回も）" },
};

export function errorMessage(code: string): string {
  switch (code) {
    case "not_logged_in":
      return "ログインが切れました。ログインし直してください。";
    case "calendar_series_limit":
      return "くり返しの予定は100個までです。使わないものを消してください。";
    case "calendar_event_limit":
      return "予定は2万件までです。";
    case "not_found":
    case "calendar_series_not_found":
    case "calendar_occurrence_not_found":
      return "その予定はもうありません（ほかの画面で変えたかもしれません）。読み込み直しました。";
    case "all_day_change":
      return "終日と時刻ありの切り替えは、予定を押して「直す」からしてください。";
    case "invalid_values":
    case "bad_input":
    case "invalid":
      return "入力の形が正しくありません。もう一度確かめてください。";
    // 手順2-4：つなぎ
    case "calendar_target_taken":
      return "その予定は、ほかの記録と自分でつないであります。先にそちらのつなぎを外してください。";
    case "calendar_link_invalid":
      return "その予定と記録は日付が合わないので、つなげません（読み込み直しました）。";
    case "session_not_found":
      return "その記録はもうありません（ほかの画面で消したかもしれません）。";
    case "changed_elsewhere":
      return "ほかの画面（別の端末など）でつなぎが変わったので、元に戻しませんでした。いまの状態を読み込み直しました。";
    case "relink_failed":
      return "予定は元の位置に戻しましたが、記録とのつなぎは戻せませんでした。予定を押して、つなぎ直してください。";
    case "already_linked":
      return "この記録は、もうほかの予定とつながっています。読み込み直しました。";
    case "postpone_unavailable":
      return "その予定は、もう動かしてつなげません（ほかの記録とつながったか、日付が変わりました）。読み込み直しました。";
    case "load_failed":
      return "読み込めませんでした。電波のよい所で、もう一度お試しください。";
    default:
      return "保存できませんでした。電波のよい所で、もう一度お試しください。";
  }
}

function fromRef(ref: PlanRef, timeZone: string, base: PlanForm): PlanForm {
  if (ref.allDay) {
    return { ...base, kind: ref.kind, title: ref.title, memo: ref.memo ?? "", allDay: true, date: ref.startDate, endDate: ref.endDate };
  }
  const s = toLocalInputs(ref.startsAt as string, timeZone);
  const minutes = Math.round((Date.parse(ref.endsAt as string) - Date.parse(ref.startsAt as string)) / 60000);
  return { ...base, kind: ref.kind, title: ref.title, memo: ref.memo ?? "", allDay: false, date: s.date, endDate: s.date, startTime: s.time, durationMin: minutes };
}

function fromSeries(s: SeriesRow, base: PlanForm): PlanForm {
  return {
    ...base,
    kind: s.kind,
    title: s.title,
    memo: s.memo ?? "",
    allDay: s.allDay,
    startTime: s.startTime ?? base.startTime,
    durationMin: s.durationMin ?? base.durationMin,
    repeat: true,
    weekdays: s.weekdays,
    startsOn: s.startsOn,
    untilOn: s.untilOn,
  };
}

function initialForm(req: EditorRequest, ctx: PlanContext, timeZone: string): PlanForm {
  const date = req.mode === "create" ? req.date : (req.ref.occurrenceDate ?? req.ref.startDate);
  const base: PlanForm = {
    kind: "gym",
    title: DEFAULT_TITLE.gym,
    memo: "",
    allDay: false,
    date,
    startTime: req.mode === "create" && req.time ? req.time : ctx.defaults.startTime,
    durationMin: ctx.defaults.durationMin,
    endDate: date,
    repeat: false,
    weekdays: [isoWeekday(date)],
    startsOn: date,
    untilOn: null,
  };
  if (req.mode === "create") return base;
  if (req.scope !== "this" && ctx.series) return fromSeries(ctx.series, { ...base, date });
  return fromRef(req.ref, timeZone, base);
}

export function PlanEditor({
  request,
  timeZone,
  onClose,
  onSaved,
}: {
  request: EditorRequest;
  timeZone: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [ctx, setCtx] = useState<PlanContext | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<PlanForm | null>(null);
  const [newId] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [conflicts, setConflicts] = useState<string[] | null>(null);
  const [broken, setBroken] = useState<BrokenLink[] | null>(null); // 手順2-4：外れる「自分でつないだ」つながり
  const [customDuration, setCustomDuration] = useState(false);

  const seriesId = request.mode === "edit" && request.ref.source === "series" ? request.ref.seriesId : null;
  useEffect(() => {
    let alive = true;
    void planContextAction(seriesId).then((r) => {
      if (!alive) return;
      if (!r.ok) {
        setLoadError(errorMessage(r.code));
        return;
      }
      setCtx(r.data);
      const f = initialForm(request, r.data, timeZone);
      setForm(f);
      setCustomDuration(!(DURATION_PRESETS as readonly number[]).includes(f.durationMin));
    });
    return () => {
      alive = false;
    };
    // 開いたときに1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const create = request.mode === "create";
  const scope: Scope = request.mode === "edit" ? request.scope : "this";
  const isSeries = request.mode === "edit" && request.ref.source === "series";
  const shapeMode = create ? "create" : isSeries ? scope : "single";
  const shape = useMemo(() => formShape(shapeMode, form?.repeat ?? false), [shapeMode, form?.repeat]);

  const heading = create
    ? "予定を追加"
    : isSeries
      ? `予定を直す（${SCOPE_LABEL[scope].title}）`
      : "予定を直す";

  const set = (patch: Partial<PlanForm>) => {
    setForm((f) => (f ? { ...f, ...patch } : f));
    setConflicts(null);
    setBroken(null);
  };

  async function save(force: boolean, allowUnlink = false) {
    if (!form || pending) return;
    const errs = validatePlan(form, shape);
    setErrors(errs);
    if (errs.length > 0) return;
    setPending(true);
    const r = await savePlanAction({
      mode: create ? "create" : "edit",
      target:
        request.mode === "edit"
          ? request.ref.source === "single"
            ? { source: "single", eventId: request.ref.eventId }
            : {
                source: "series",
                seriesId: request.ref.seriesId,
                occurrenceDate: request.ref.occurrenceDate,
                eventId: request.ref.eventId,
              }
          : null,
      scope,
      form,
      newId,
      force,
      allowUnlink,
    });
    setPending(false);
    if (r.ok) {
      onSaved(create ? "予定を追加しました。" : "予定を直しました。");
      return;
    }
    if (r.code === "overlap") {
      setConflicts(r.conflicts ?? []);
      return;
    }
    if (r.code === "link_break") {
      setConflicts(null);
      setBroken(r.broken ?? []);
      return;
    }
    if (r.code === "invalid" && r.errors) {
      setErrors(r.errors);
      return;
    }
    setErrors([errorMessage(r.code)]);
  }

  const pastNote =
    !create && isSeries && scope === "all" && ctx?.series && ctx.series.startsOn < ctx.today
      ? "過去の回も変わります。過去の「完了」「未実施」の印が変わることがありますが、筋トレと運動の記録そのものは変わりません。"
      : null;

  return (
    <Sheet title={heading} onClose={pending ? undefined : onClose}>
      {loadError && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}
      {!form && !loadError && <p className="py-8 text-center text-zinc-500">読み込み中…</p>}
      {form && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save(false);
          }}
        >
          {create && (
            <Field label="種類">
              <div className="grid grid-cols-2 gap-2">
                {(["gym", "busy"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={form.kind === k}
                    onClick={() =>
                      set({
                        kind: k,
                        allDay: k === "gym" ? false : form.allDay,
                        title: form.title === DEFAULT_TITLE[form.kind] ? DEFAULT_TITLE[k] : form.title,
                      })
                    }
                    className={`min-h-11 rounded-lg border px-3 text-sm font-bold ${
                      form.kind === k
                        ? k === "gym"
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-zinc-600 bg-zinc-600 text-white"
                        : "border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
                    }`}
                  >
                    {k === "gym" ? "📅 ジム予定" : "⛔ 空いていない時間"}
                  </button>
                ))}
              </div>
            </Field>
          )}

          <Field label="名前">
            <input
              value={form.title}
              maxLength={50}
              onChange={(e) => set({ title: e.target.value })}
              className="min-h-11 w-full rounded-lg border border-zinc-300 px-3 dark:border-zinc-700 dark:bg-zinc-800"
            />
          </Field>

          {form.kind === "busy" && (shape.date || create) && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.allDay}
                disabled={!create && isSeries && scope !== "this"}
                onChange={(e) => set({ allDay: e.target.checked, endDate: form.date })}
                className="h-5 w-5"
              />
              終日（時刻を決めない）
            </label>
          )}

          {create && (
            <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
              <input
                type="checkbox"
                checked={form.repeat}
                onChange={(e) =>
                  set({ repeat: e.target.checked, startsOn: form.date, weekdays: [isoWeekday(form.date)] })
                }
                className="h-5 w-5"
              />
              毎週くり返す
            </label>
          )}

          {shape.date && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={form.allDay ? "始まりの日" : "日付"}>
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) =>
                    set({
                      date: e.target.value,
                      endDate: form.endDate < e.target.value ? e.target.value : form.endDate,
                    })
                  }
                  className="min-h-11 w-full rounded-lg border border-zinc-300 px-2 dark:border-zinc-700 dark:bg-zinc-800"
                />
              </Field>
              {form.allDay && (
                <Field label="終わりの日">
                  <input
                    type="date"
                    value={form.endDate}
                    min={form.date}
                    onChange={(e) => set({ endDate: e.target.value })}
                    className="min-h-11 w-full rounded-lg border border-zinc-300 px-2 dark:border-zinc-700 dark:bg-zinc-800"
                  />
                </Field>
              )}
            </div>
          )}

          {shape.repeat && (
            <div className="space-y-3 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-800/50">
              <Field label="くり返す曜日（いくつでも）">
                <div className="grid grid-cols-7 gap-1">
                  {WEEKDAY_LABELS.map((w, i) => {
                    const n = i + 1;
                    const on = form.weekdays.includes(n);
                    return (
                      <button
                        key={w}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          set({ weekdays: on ? form.weekdays.filter((x) => x !== n) : [...form.weekdays, n].sort() })
                        }
                        className={`min-h-11 rounded-lg border text-sm font-bold ${
                          on
                            ? "border-blue-600 bg-blue-600 text-white"
                            : "border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
                        }`}
                      >
                        {w}
                      </button>
                    );
                  })}
                </div>
              </Field>
              {shape.startsOn ? (
                <Field label="くり返しの開始日">
                  <input
                    type="date"
                    value={form.startsOn}
                    onChange={(e) => set({ startsOn: e.target.value })}
                    className="min-h-11 w-full rounded-lg border border-zinc-300 px-2 dark:border-zinc-700 dark:bg-zinc-800"
                  />
                </Field>
              ) : (
                request.mode === "edit" && (
                  <p className="text-sm text-zinc-600 dark:text-zinc-300">
                    {dateText(request.ref.occurrenceDate ?? request.ref.startDate)}の回から変わります。それより前の回はそのままです。
                  </p>
                )
              )}
              <Field label="くり返しの終了日">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <label className="flex min-h-11 items-center gap-2">
                    <input type="radio" checked={form.untilOn === null} onChange={() => set({ untilOn: null })} className="h-5 w-5" />
                    終わりなし
                  </label>
                  <label className="flex min-h-11 items-center gap-2">
                    <input
                      type="radio"
                      checked={form.untilOn !== null}
                      onChange={() => set({ untilOn: form.startsOn })}
                      className="h-5 w-5"
                    />
                    日付を決める
                  </label>
                  {form.untilOn !== null && (
                    <input
                      type="date"
                      value={form.untilOn}
                      min={shape.startsOn ? form.startsOn : undefined}
                      onChange={(e) => set({ untilOn: e.target.value })}
                      className="min-h-11 rounded-lg border border-zinc-300 px-2 dark:border-zinc-700 dark:bg-zinc-800"
                    />
                  )}
                </div>
              </Field>
            </div>
          )}

          {!form.allDay && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="開始">
                  <select
                    value={form.startTime}
                    onChange={(e) => setForm((f) => (f ? changeStart(f, e.target.value) : f))}
                    className="min-h-11 w-full rounded-lg border border-zinc-300 px-2 dark:border-zinc-700 dark:bg-zinc-800"
                  >
                    {startTimeOptions(form.startTime).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="終了">
                  <select
                    value={form.durationMin}
                    onChange={(e) => setForm((f) => (f ? changeEnd(f, Number(e.target.value)) : f))}
                    className="min-h-11 w-full rounded-lg border border-zinc-300 px-2 dark:border-zinc-700 dark:bg-zinc-800"
                  >
                    {endTimeOptions(form.startTime, form.durationMin).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label={`長さ（いま ${Number.isFinite(form.durationMin) ? durationLabel(form.durationMin) : "—"}）`}>
                <div className="flex flex-wrap gap-2">
                  {DURATION_PRESETS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={!customDuration && form.durationMin === d}
                      onClick={() => {
                        setCustomDuration(false);
                        setForm((f) => (f ? changeDuration(f, d) : f));
                      }}
                      className={`min-h-11 min-w-14 rounded-lg border px-2 text-sm font-bold ${
                        !customDuration && form.durationMin === d
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
                      }`}
                    >
                      {d}分
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-pressed={customDuration}
                    onClick={() => setCustomDuration(true)}
                    className={`min-h-11 rounded-lg border px-3 text-sm font-bold ${
                      customDuration
                        ? "border-blue-600 bg-blue-600 text-white"
                        : "border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
                    }`}
                  >
                    自分で入れる
                  </button>
                </div>
                {customDuration && (
                  <div className="mt-2 flex items-center gap-2 text-sm">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={DURATION_MIN}
                      max={DURATION_MAX}
                      step={1}
                      value={Number.isFinite(form.durationMin) ? form.durationMin : ""}
                      onChange={(e) =>
                        setForm((f) => (f ? changeDuration(f, e.target.value === "" ? NaN : Number(e.target.value)) : f))
                      }
                      className="min-h-11 w-28 rounded-lg border border-zinc-300 px-3 dark:border-zinc-700 dark:bg-zinc-800"
                    />
                    分（{DURATION_MIN}〜{DURATION_MAX}分）
                  </div>
                )}
              </Field>
              {Number.isFinite(form.durationMin) && form.durationMin >= DURATION_MIN && form.durationMin <= DURATION_MAX && (
                <p className="text-sm text-zinc-600 dark:text-zinc-300">
                  {form.startTime} 〜 {endOf(form.startTime, form.durationMin).label}（{durationLabel(form.durationMin)}）
                </p>
              )}
            </div>
          )}

          <Field label="メモ（なくてもよい）">
            <textarea
              value={form.memo}
              maxLength={500}
              rows={2}
              onChange={(e) => set({ memo: e.target.value })}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-800"
            />
          </Field>

          {pastNote && <p className="rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-900">{pastNote}</p>}
          {request.mode === "edit" && request.done && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-900">
              この予定は記録とつながっています。日付を変えて記録の日と合わなくなると、つながりが外れます（記録は消えません）。
              自分でつないだつながりが外れるときは、保存の前にお知らせします。
            </p>
          )}

          {errors.length > 0 && (
            <ul role="alert" className="list-disc space-y-1 rounded-lg bg-red-50 py-3 pr-3 pl-7 text-sm text-red-700">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}

          {conflicts && (
            <div role="alert" className="space-y-2 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-bold">ほかの予定と時間が重なっています。</p>
              <ul className="list-disc space-y-1 pl-5">
                {conflicts.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <p>重なっていても登録はできます。</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => void save(true)}
                  className="min-h-11 rounded-lg bg-amber-600 px-4 font-bold text-white disabled:opacity-50"
                >
                  {pending ? "保存中…" : "このまま保存する"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setConflicts(null)}
                  className="min-h-11 rounded-lg border border-amber-600 px-4 font-bold text-amber-800"
                >
                  戻って直す
                </button>
              </div>
            </div>
          )}

          {broken && (
            <BrokenLinksNotice
              broken={broken}
              timeZone={timeZone}
              pending={pending}
              confirmLabel="外れてもよいので保存する"
              onConfirm={() => void save(true, true)}
              onCancel={() => setBroken(null)}
            />
          )}

          {!conflicts && !broken && (
            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={pending}
                className="min-h-12 flex-1 rounded-lg bg-blue-600 px-4 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {pending ? "保存中…" : "保存する"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={onClose}
                className="min-h-12 rounded-lg border border-zinc-300 px-4 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
              >
                やめる
              </button>
            </div>
          )}
        </form>
      )}
    </Sheet>
  );
}

// ---- 範囲を選ぶ（繰り返しの予定） -----------------------------------------------
export function ScopeDialog({
  title,
  onPick,
  onCancel,
}: {
  title: string;
  onPick: (s: Scope) => void;
  onCancel: () => void;
}) {
  return (
    <Sheet title={title} onClose={onCancel}>
      <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-300">くり返しの予定です。どこまで変えますか？</p>
      <div className="space-y-2">
        {(["this", "following", "all"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onPick(s)}
            className="flex min-h-14 w-full flex-col items-start justify-center rounded-lg border border-zinc-300 px-4 text-left hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            <span className="font-bold">{SCOPE_LABEL[s].title}</span>
            <span className="text-xs text-zinc-500">{SCOPE_LABEL[s].note}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={onCancel}
          className="min-h-12 w-full rounded-lg border border-zinc-300 px-4 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
        >
          やめる
        </button>
      </div>
    </Sheet>
  );
}

// ---- 消す前の確認 ------------------------------------------------------------
export function DeleteDialog({
  message,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  message: string[];
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet title="予定を消しますか？" onClose={pending ? undefined : onCancel}>
      <div className="space-y-2 text-sm leading-6 text-zinc-700 dark:text-zinc-200">
        {message.map((m) => (
          <p key={m}>{m}</p>
        ))}
        <p className="font-bold">筋トレの記録と運動記録は消えません。つながっている記録は、つながりだけ外れます。</p>
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={onConfirm}
          className="min-h-12 flex-1 rounded-lg bg-red-600 px-4 font-bold text-white hover:bg-red-700 disabled:opacity-50"
        >
          {pending ? "消しています…" : "消す"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onCancel}
          className="min-h-12 rounded-lg border border-zinc-300 px-4 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
        >
          やめる
        </button>
      </div>
    </Sheet>
  );
}

// ---- 下から出る入れ物（パソコンでは真ん中） -----------------------------------------
export function Sheet({ title, onClose, children }: { title: string; onClose?: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && onClose) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 text-zinc-900 shadow-xl sm:max-w-lg sm:rounded-2xl dark:bg-zinc-900 dark:text-zinc-100">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          {onClose && (
            <button type="button" onClick={onClose} aria-label="閉じる" className="min-h-11 min-w-11 rounded-lg text-xl text-zinc-500">
              ×
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-sm font-bold text-zinc-600 dark:text-zinc-300">{label}</div>
      {children}
    </div>
  );
}

export function dateText(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const week = "日月火水木金土"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}月${d}日（${week}）`;
}

// ---- 手順2-4：日付を変えると「自分でつないだ」つながりが外れるときの確認 ----------------------
export function BrokenLinksNotice({
  broken,
  timeZone,
  pending,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  broken: BrokenLink[];
  timeZone: string;
  pending: boolean;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div role="alert" className="space-y-2 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm leading-6 text-amber-900">
      <p className="font-bold">自分でつないだ記録とのつながりが外れます。</p>
      <ul className="list-disc space-y-1 pl-5">
        {broken.map((b) => (
          <li key={b.sessionId}>
            「{b.planTitle}」{b.occurrenceDate ? `（${dateText(b.occurrenceDate)}の回）` : ""} ⇔ 筋トレの記録（
            {formatDay(b.startedAt, timeZone)} {formatClock(b.startedAt, timeZone)}〜）
          </li>
        ))}
      </ul>
      <p>
        予定の日付が記録の日と合わなくなるためです。記録は消えません。外れた記録は「自分で外した」扱いになり、自動ではつながりません（あとで「自動に戻す」か、つなぎ直せます）。
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={onConfirm}
          className="min-h-11 rounded-lg bg-amber-600 px-4 font-bold text-white disabled:opacity-50"
        >
          {pending ? "保存中…" : confirmLabel}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onCancel}
          className="min-h-11 rounded-lg border border-amber-600 px-4 font-bold text-amber-800"
        >
          やめる
        </button>
      </div>
    </div>
  );
}
