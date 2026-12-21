"use client";

// 過去のトレーニング1回分：見る・直す・セットや種目を足す・日時を変える・消す（手順9-2）
//
// 決まり
// * 見た目と操作は今日の記録画面と同じ部品を使う（種目を選ぶ・セット数±・行ごとの入力・直す・消す）
// * 新しく過去の日付で記録するときは、最初のセットを保存したときに回ができる（空の回は作らない）
// * 「前回の値」は、この回より前に始めた回から出す
// * 日時を変えても回の長さはそのまま入る。終了が開始より前なら次の日として扱う。未来は不可
// * 最後のセットを消すと回も消える（消す前に知らせる）。回をまるごと消すこともできる（確認つき）
import Link from "next/link";
import { useCallback, useState } from "react";
import type { Location, PreviousSession, WorkoutSet } from "@/lib/records/workout";
import { errorMessage } from "@/lib/records/labels";
import { formatClock, formatDay, sessionRange, toLocalInputs, yearPrefix } from "@/lib/records/time";
import { getPreviousSetsAction, setFavoriteAction } from "../record/actions";
import {
  BigButton,
  bySetNumber,
  ExercisePanel,
  ExercisePicker,
  SessionSummary,
  TopError,
  type ExerciseItem,
  type Previous,
} from "../record/record-app";
import { deleteSessionAction, loadPreviousBeforeAction, savePastSetAction, updateSessionTimeAction } from "./actions";
import { sessionTimeLinkCheckAction } from "../calendar/actions";
import { BrokenLinksNotice } from "../calendar/plan-editor";
import type { BrokenLink } from "@/lib/calendar/links";
import type { ConditionLog } from "@/lib/condition/data";
import { ConditionForm, conditionText } from "../condition/condition-form";

export type PastInitial = {
  timezone: string;
  exercises: ExerciseItem[];
  homeEquipment: string[] | null;
  defaultLocation: Location;
  // 既にある回（null＝過去の日付で新しく記録する）
  session: { id: string; startedAt: string; endedAt: string; location: Location; sets: WorkoutSet[] } | null;
  newSessionId: string;
  // 既にある回のとき、サーバーで先に読んだ「この回より前の記録」
  previousByExercise: Record<string, PreviousSession[]>;
  previousComplete: boolean;
  // この回のジムの後の体調（なければ null）と、前回の睡眠（入力欄の初めの値）
  condition: ConditionLog | null;
  lastSleepHours: number | null;
};

type Meta = { id: string; persisted: boolean; startedAt: string; endedAt: string; location: Location };
type Preload = { byExercise: Record<string, PreviousSession[]>; complete: boolean } | null;

const MAX_HOURS = 12;

export function PastSessionApp({ initial }: { initial: PastInitial }) {
  const tz = initial.timezone;
  const [meta, setMeta] = useState<Meta | null>(() =>
    initial.session
      ? { id: initial.session.id, persisted: true, startedAt: initial.session.startedAt, endedAt: initial.session.endedAt, location: initial.session.location }
      : null,
  );
  const [screen, setScreen] = useState<"edit" | "deleted" | "done">("edit");
  const [deletedText, setDeletedText] = useState("");
  const [sets, setSets] = useState<WorkoutSet[]>(initial.session?.sets ?? []);
  const [exercises, setExercises] = useState(initial.exercises);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previous, setPrevious] = useState<Record<string, Previous>>({});
  const [preload, setPreload] = useState<Preload>(
    initial.session ? { byExercise: initial.previousByExercise, complete: initial.previousComplete } : null,
  );
  const [editingTime, setEditingTime] = useState(false);
  const [busy, setBusy] = useState(false);
  const [topError, setTopError] = useState<string | null>(null);
  // 手順2-4：日付を変えると、カレンダーの予定と自分でつないだつながりが外れるとき（変える前に聞く）
  const [linkConfirm, setLinkConfirm] = useState<{ range: { startedAt: string; endedAt: string }; location: Location; broken: BrokenLink[] } | null>(null);
  // 過去の日付で新しく記録して、最初のセットで回ができたときの知らせ
  const [created, setCreated] = useState(false);
  const [condition, setCondition] = useState<ConditionLog | null>(initial.condition);

  const exerciseMap = new Map(exercises.map((e) => [e.id, e]));
  const selected = selectedId ? exerciseMap.get(selectedId) ?? null : null;

  // 種目ごとの前回の記録（この回より前に始めた回から）
  const loadPrevious = useCallback(
    async (exerciseId: string, m: Meta, pre: Preload, force = false) => {
      if (!force && pre) {
        const hit = pre.byExercise[exerciseId]?.[0];
        if (hit || pre.complete) {
          setPrevious((p) => ({ ...p, [exerciseId]: { status: "ok", startedAt: hit?.startedAt ?? null, sets: hit?.sets ?? [] } }));
          return;
        }
      }
      setPrevious((p) => ({ ...p, [exerciseId]: { status: "loading" } }));
      try {
        const r = await getPreviousSetsAction(exerciseId, m.persisted ? m.id : null, m.startedAt);
        setPrevious((p) => ({
          ...p,
          [exerciseId]: r.ok ? { status: "ok", startedAt: r.data?.startedAt ?? null, sets: r.data?.sets ?? [] } : { status: "error" },
        }));
      } catch {
        setPrevious((p) => ({ ...p, [exerciseId]: { status: "error" } }));
      }
    },
    [],
  );

  function selectExercise(id: string | null) {
    setSelectedId(id);
    if (id && meta && (!previous[id] || previous[id].status === "error")) void loadPrevious(id, meta, preload);
  }

  // 日時が決まった・変わった：前回の記録を読み直す
  async function refreshPreload(m: Meta) {
    setPrevious({});
    setPreload(null);
    try {
      const r = await loadPreviousBeforeAction(m.startedAt, m.persisted ? m.id : null);
      const pre = r.ok ? r.data : null;
      setPreload(pre);
      if (selectedId) void loadPrevious(selectedId, m, pre);
    } catch {
      if (selectedId) void loadPrevious(selectedId, m, null);
    }
  }

  // 日時を決める（新しく）／変える
  async function applyTime(range: { startedAt: string; endedAt: string }, location: Location, allowUnlink = false) {
    setTopError(null);
    setLinkConfirm(null);
    if (!meta) {
      const m: Meta = { id: initial.newSessionId, persisted: false, ...range, location };
      setMeta(m);
      void refreshPreload(m);
      return true;
    }
    if (!meta.persisted) {
      const m = { ...meta, ...range, location };
      setMeta(m);
      setEditingTime(false);
      void refreshPreload(m);
      return true;
    }
    setBusy(true);
    try {
      if (!allowUnlink) {
        const ck = await sessionTimeLinkCheckAction(meta.id, range.startedAt);
        // 確かめられなくても日時の保存は止めない（つながりは DB が正しく外す）
        if (ck.ok && ck.data.length > 0) {
          setLinkConfirm({ range, location, broken: ck.data });
          return false;
        }
      }
      const r = await updateSessionTimeAction(meta.id, range.startedAt, range.endedAt);
      if (!r.ok) {
        setTopError(errorMessage(r.code));
        return false;
      }
      const m = { ...meta, startedAt: r.data.started_at, endedAt: r.data.ended_at ?? range.endedAt };
      setMeta(m);
      setEditingTime(false);
      void refreshPreload(m);
      return true;
    } catch {
      setTopError(errorMessage("failed"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function onSaved(saved: WorkoutSet) {
    setSets((cur) => (cur.some((s) => s.id === saved.id) ? cur : [...cur, saved]));
    if (meta && !meta.persisted) {
      // 回ができたので、この画面のアドレスを回のページにする（読み込み直しても同じ回が開く）
      window.history.replaceState(null, "", `/history/${meta.id}`);
      setCreated(true);
    }
    setMeta((m) => (m && !m.persisted ? { ...m, persisted: true } : m));
  }
  function onUpdated(updated: WorkoutSet) {
    setSets((cur) => cur.map((s) => (s.id === updated.id ? updated : s)));
  }
  function onDeleted(setId: string, sessionDeleted: boolean) {
    setSets((cur) => cur.filter((s) => s.id !== setId));
    if (sessionDeleted) {
      setDeletedText("最後のセットを消したので、このトレーニングの記録も消えました。");
      setScreen("deleted");
    }
  }

  async function toggleFavorite(id: string) {
    const ex = exercises.find((e) => e.id === id);
    if (!ex) return;
    const next = !ex.isFavorite;
    setExercises((list) => list.map((e) => (e.id === id ? { ...e, isFavorite: next } : e)));
    try {
      const r = await setFavoriteAction(id, next);
      if (!r.ok) throw new Error(r.code);
    } catch {
      setExercises((list) => list.map((e) => (e.id === id ? { ...e, isFavorite: !next } : e)));
      setTopError("お気に入りを保存できませんでした。もう一度押してください。");
    }
  }

  async function removeSession() {
    if (!meta?.persisted) return;
    setBusy(true);
    setTopError(null);
    try {
      const r = await deleteSessionAction(meta.id);
      if (!r.ok) return setTopError(errorMessage(r.code));
      setDeletedText("このトレーニングの記録を消しました。");
      setScreen("deleted");
    } catch {
      setTopError(errorMessage("failed"));
    } finally {
      setBusy(false);
    }
  }

  // ------------------------------------------------------------------
  const backLink = (
    <Link href="/history" className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-700 dark:text-emerald-400">
      ← 過去の記録の一覧
    </Link>
  );

  if (screen === "deleted") {
    return (
      <section className="mt-4 rounded-2xl bg-white p-5 text-center shadow-sm dark:bg-zinc-900">
        <p className="text-base font-bold text-zinc-900 dark:text-zinc-50">{deletedText}</p>
        <div className="mt-5 flex flex-col gap-3">
          <Link href="/history" className="flex min-h-12 items-center justify-center rounded-xl bg-emerald-600 px-4 text-base font-bold text-white">
            過去の記録の一覧へ
          </Link>
          <Link href="/" className="min-h-11 py-3 text-sm text-zinc-500 underline">
            ホームへ
          </Link>
        </div>
      </section>
    );
  }

  // 「この日の記録を完了する」を押したあと：登録された内容をまとめて見せる
  //   （セットは「保存する」を押した時点で登録済み。この画面は確かめるためのもの）
  if (screen === "done" && meta) {
    const doneExerciseMap = new Map(exercises.map((e) => [e.id, e]));
    const doneCount = new Set(sets.map((s) => s.exercise_id)).size;
    return (
      <div className="mt-4 space-y-4">
        <section className="rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-5 text-center dark:border-emerald-600 dark:bg-emerald-950">
          <p className="text-2xl">✓</p>
          <p className="mt-1 text-lg font-bold text-emerald-900 dark:text-emerald-100">
            {yearPrefix(meta.startedAt, tz)}
            {formatDay(meta.startedAt, tz)}の記録は登録済みです
          </p>
          <p className="mt-1 text-sm text-emerald-900 dark:text-emerald-100">
            {formatClock(meta.startedAt, tz)}〜{formatClock(meta.endedAt, tz)}・{meta.location === "gym" ? "ジム" : "自宅"}・{doneCount}種目・{sets.length}セット
          </p>
          <p className="mt-2 text-xs text-emerald-900 dark:text-emerald-100">あとで直すときは「過去の記録の一覧」からこの日を開いてください。</p>
        </section>
        <SessionSummary title="登録した内容" sets={sets} exerciseMap={doneExerciseMap} />
        <p className="rounded-xl bg-white p-3 text-sm shadow-sm dark:bg-zinc-900">
          <span className="font-bold">ジムの後の体調：</span>
          {condition ? conditionText(condition) : "記録なし"}
        </p>
        <div className="flex flex-col gap-3">
          <Link href="/history" className="flex min-h-12 items-center justify-center rounded-xl bg-emerald-600 px-4 text-base font-bold text-white">
            過去の記録の一覧へ
          </Link>
          <button type="button" onClick={() => setScreen("edit")} className="min-h-11 text-sm font-bold text-emerald-700 underline dark:text-emerald-400">
            この日の記録に戻って直す・足す
          </button>
          <Link href="/" className="min-h-11 py-3 text-center text-sm text-zinc-500 underline">
            ホームへ
          </Link>
        </div>
      </div>
    );
  }

  // 新しく記録する：まず日時と場所を決める
  if (!meta) {
    return (
      <div className="mt-1 space-y-3">
        {backLink}
        <TimeForm
          title="過去の日付で記録する"
          timezone={tz}
          initialStart={null}
          initialEnd={null}
          location={initial.defaultLocation}
          canChangeLocation
          submitLabel="この日時で記録を始める"
          busy={busy}
          onSubmit={applyTime}
        />
        <p className="px-1 text-xs text-zinc-500">最初のセットを保存したときに、この日の記録ができます。</p>
      </div>
    );
  }

  const exerciseCount = new Set(sets.map((s) => s.exercise_id)).size;

  return (
    <div className="mt-1 space-y-4">
      {backLink}

      {/* この回の日時と場所 */}
      {editingTime ? (
        <TimeForm
          title="日時を変える"
          timezone={tz}
          initialStart={meta.startedAt}
          initialEnd={meta.endedAt}
          location={meta.location}
          canChangeLocation={!meta.persisted}
          submitLabel="この日時にする"
          busy={busy}
          onSubmit={(range, location) => applyTime(range, location)}
          onCancel={() => {
            setLinkConfirm(null);
            setEditingTime(false);
          }}
        />
      ) : (
        <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                {yearPrefix(meta.startedAt, tz)}
                {formatDay(meta.startedAt, tz)}
              </p>
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                {formatClock(meta.startedAt, tz)}〜{formatClock(meta.endedAt, tz)}・{meta.location === "gym" ? "ジム" : "自宅"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setTopError(null);
                setEditingTime(true);
              }}
              disabled={busy}
              className="min-h-11 shrink-0 rounded-lg border border-zinc-400 px-3 text-sm font-bold text-zinc-800 disabled:opacity-50 dark:border-zinc-500 dark:text-zinc-100"
            >
              ✎ 日時を変える
            </button>
          </div>
          {!meta.persisted && (
            <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
              まだ保存していません。最初のセットを保存すると、この日の記録ができます。
            </p>
          )}
          {meta.persisted && created && (
            <p role="status" className="mt-2 rounded-lg bg-emerald-50 p-2 text-sm font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
              ✓ この日の記録ができました。「過去の記録の一覧」にも出ています。
            </p>
          )}
        </div>
      )}
      {linkConfirm && (
        <BrokenLinksNotice
          broken={linkConfirm.broken}
          timeZone={tz}
          pending={busy}
          confirmLabel="外れてもよいので日時を変える"
          onConfirm={() => void applyTime(linkConfirm.range, linkConfirm.location, true)}
          onCancel={() => setLinkConfirm(null)}
        />
      )}
      <TopError text={topError} />

      {selected ? (
        <ExercisePanel
          key={`${selected.id}:${meta.id}:${meta.startedAt}:${selected.recordType}`}
          exercise={selected}
          previous={previous[selected.id]}
          onRetryPrevious={() => loadPrevious(selected.id, meta, preload, true)}
          currentSets={sets.filter((s) => s.exercise_id === selected.id).sort(bySetNumber)}
          sessionId={meta.id}
          sessionSetCount={sets.length}
          save={(v) =>
            savePastSetAction({
              ...v,
              sessionId: meta.id,
              // 回がまだないときだけ、日時と場所で回を作る（あれば DB は無視する）
              startedAt: meta.persisted ? null : meta.startedAt,
              endedAt: meta.persisted ? null : meta.endedAt,
              location: meta.location,
            })
          }
          timezone={tz}
          onSaved={onSaved}
          onUpdated={onUpdated}
          onDeleted={onDeleted}
          onChangeExercise={() => selectExercise(null)}
          onExerciseChanged={(updated) => setExercises((list) => list.map((e) => (e.id === updated.id ? updated : e)))}
        />
      ) : (
        <ExercisePicker
          exercises={exercises}
          recentIds={[]}
          location={meta.location}
          homeEquipment={initial.homeEquipment}
          onPick={(id) => selectExercise(id)}
          onToggleFavorite={toggleFavorite}
          onAdded={(item) => {
            setExercises((list) => [...list.filter((e) => e.id !== item.id), item]);
            selectExercise(item.id);
          }}
        />
      )}

      {sets.length > 0 && (
        <SessionSummary
          title="この日の記録（登録済み）"
          sets={sets}
          exerciseMap={exerciseMap}
          selectedId={selectedId}
          onOpen={(id) => {
            selectExercise(id);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}

      {meta.persisted && sets.length > 0 && (
        <ConditionForm
          key={meta.id}
          title="ジムの後の体調（任意）"
          target={{ kind: "post_workout", sessionId: meta.id }}
          existing={condition}
          defaultSleep={initial.lastSleepHours}
          existsNotice="この日の体調は記録があります（いまの値を入れています）。保存すると上書きします。"
          onSaved={setCondition}
        />
      )}

      {meta.persisted && sets.length > 0 && (
        <div className="space-y-2">
          <BigButton
            onClick={() => {
              setSelectedId(null);
              setScreen("done");
              window.scrollTo({ top: 0 });
            }}
            disabled={busy}
          >
            ✓ この日の記録を完了する
          </BigButton>
          <p className="px-1 text-xs text-zinc-500">セットは「保存する」を押した時点で登録されています。このボタンで、登録した内容をまとめて確かめられます。</p>
        </div>
      )}

      {meta.persisted && (
        <DeleteSession busy={busy} exerciseCount={exerciseCount} setCount={sets.length} onDelete={removeSession} />
      )}
    </div>
  );
}

// =====================================================================
// 日時（と場所）を決める
// =====================================================================
function TimeForm({
  title,
  timezone,
  initialStart,
  initialEnd,
  location: initialLocation,
  canChangeLocation,
  submitLabel,
  busy,
  onSubmit,
  onCancel,
}: {
  title: string;
  timezone: string;
  initialStart: string | null;
  initialEnd: string | null;
  location: Location;
  canChangeLocation: boolean;
  submitLabel: string;
  busy: boolean;
  onSubmit: (range: { startedAt: string; endedAt: string }, location: Location) => Promise<boolean> | boolean;
  onCancel?: () => void;
}) {
  // 画面を開いた時刻（表示中に何度も「今」を取り直さない。保存の直前にもう一度たしかめる）
  const [openedAt] = useState(() => Date.now());
  const today = toLocalInputs(new Date(openedAt).toISOString(), timezone).date;
  const start = initialStart ? toLocalInputs(initialStart, timezone) : null;
  const end = initialEnd ? toLocalInputs(initialEnd, timezone) : null;
  // 新しく：昨日の18:00〜19:00 を最初に入れておく
  const yesterday = (() => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  })();
  const [date, setDate] = useState(start?.date ?? yesterday);
  const [startTime, setStartTime] = useState(start?.time ?? "18:00");
  const [endTime, setEndTime] = useState(end?.time ?? "19:00");
  const [location, setLocation] = useState<Location>(initialLocation);
  const [late, setLate] = useState(false);

  // 開始時刻を変えたら、終了も同じだけずらす（長さはそのまま）
  function changeStart(v: string) {
    const toMin = (t: string) => {
      const [h, m] = t.split(":").map(Number);
      return h * 60 + m;
    };
    if (/^\d{2}:\d{2}$/.test(v) && /^\d{2}:\d{2}$/.test(startTime) && /^\d{2}:\d{2}$/.test(endTime)) {
      const len = (toMin(endTime) - toMin(startTime) + 1440) % 1440;
      const e = (toMin(v) + len) % 1440;
      setEndTime(`${String(Math.floor(e / 60)).padStart(2, "0")}:${String(e % 60).padStart(2, "0")}`);
    }
    setStartTime(v);
  }

  const range = sessionRange(date, startTime, endTime, timezone);
  let problem: string | null = null;
  if (!range) problem = "日付と時刻を入れてください。";
  else if (new Date(range.endedAt).getTime() > openedAt) problem = "未来の日時は入れられません（終了の時刻も見てください）。";
  else if (new Date(range.endedAt).getTime() - new Date(range.startedAt).getTime() > MAX_HOURS * 3600e3)
    problem = `1回の長さは${MAX_HOURS}時間までです。`;
  else if (date < "2000-01-01") problem = "日付を見直してください。";
  const overnight = !!range && toLocalInputs(range.endedAt, timezone).date !== date;

  const inputClass =
    "min-h-12 w-full rounded-lg border border-zinc-300 bg-white px-3 text-lg text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50";

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm dark:bg-zinc-900">
      <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{title}</h1>
      <label className="mt-3 block text-sm font-bold text-zinc-700 dark:text-zinc-200">
        日付
        <input type="date" value={date} max={today} min="2000-01-01" onChange={(e) => setDate(e.target.value)} disabled={busy} className={`mt-1 ${inputClass}`} />
      </label>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="block text-sm font-bold text-zinc-700 dark:text-zinc-200">
          開始
          <input type="time" value={startTime} onChange={(e) => changeStart(e.target.value)} disabled={busy} className={`mt-1 ${inputClass}`} />
        </label>
        <label className="block text-sm font-bold text-zinc-700 dark:text-zinc-200">
          終了
          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} disabled={busy} className={`mt-1 ${inputClass}`} />
        </label>
      </div>
      {overnight && <p className="mt-1 text-xs text-zinc-500">終了は次の日の{endTime}として記録します。</p>}

      <p className="mt-3 text-sm font-bold text-zinc-700 dark:text-zinc-200">場所</p>
      {canChangeLocation ? (
        <div className="mt-1 grid grid-cols-2 gap-2">
          {(["gym", "home"] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={location === l}
              onClick={() => setLocation(l)}
              disabled={busy}
              className={`min-h-12 rounded-lg text-base font-bold ${location === l ? "bg-emerald-600 text-white" : "border border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"}`}
            >
              {l === "gym" ? "ジム" : "自宅"}
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-base text-zinc-900 dark:text-zinc-50">{location === "gym" ? "ジム" : "自宅"}</p>
      )}

      {problem && <p className="mt-3 text-sm text-red-700 dark:text-red-300">{problem}</p>}
      <div className="mt-4 space-y-2">
        {late && <p className="text-sm text-red-700 dark:text-red-300">未来の日時は入れられません（終了の時刻も見てください）。</p>}
        <BigButton
          onClick={() => {
            if (!range || problem) return;
            if (new Date(range.endedAt).getTime() > Date.now()) return setLate(true);
            setLate(false);
            void onSubmit(range, location);
          }}
          disabled={busy || !!problem}
        >
          {busy ? "保存中…" : submitLabel}
        </BigButton>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={busy} className="min-h-11 w-full text-sm text-zinc-500 underline">
            やめる
          </button>
        )}
      </div>
    </section>
  );
}

// =====================================================================
// 回をまるごと消す（確認つき）
// =====================================================================
function DeleteSession({
  busy,
  exerciseCount,
  setCount,
  onDelete,
}: {
  busy: boolean;
  exerciseCount: number;
  setCount: number;
  onDelete: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  if (!confirm) {
    return (
      <button
        type="button"
        onClick={() => setConfirm(true)}
        className="min-h-12 w-full rounded-xl border border-red-400 text-base font-bold text-red-700 dark:border-red-700 dark:text-red-300"
      >
        🗑 このトレーニングをまるごと消す
      </button>
    );
  }
  return (
    <div className="rounded-xl bg-red-50 p-3 dark:bg-red-950">
      <p className="text-sm font-bold text-red-800 dark:text-red-200">
        このトレーニングの{exerciseCount}種目・{setCount}セットが全部消えます。元には戻せません。消しますか？
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={onDelete} disabled={busy} className="min-h-12 rounded-lg bg-red-600 font-bold text-white disabled:opacity-50">
          {busy ? "消しています…" : "消す"}
        </button>
        <button type="button" onClick={() => setConfirm(false)} disabled={busy} className="min-h-12 rounded-lg border border-zinc-300 font-bold text-zinc-700 dark:border-zinc-600 dark:text-zinc-200">
          やめる
        </button>
      </div>
    </div>
  );
}
