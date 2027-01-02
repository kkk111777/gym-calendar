"use client";

// 筋トレの記録画面（スマホで片手で使う前提）
//
// 決まり（要件定義書・手順9-1）
// * 最初のセットを保存したときに、トレーニング1回分の入れ物が自動でできる
// * セット数を選ぶと、その数だけ行が出て、まとめて保存できる（2026-12-04 本人の希望）
// * 行の初めの値は前回の同じ順番のセット（表示の順番で数える）。重さと回数だけ引き継ぐ。RIRは毎回選ぶ
// * 保存したら、「いつもと違う」は選んでいない状態に戻す
// * 保存に失敗しても、残りの行は消さない。値を変えずに送り直すと同じ番号で送るので二重にならない
// * 保存したセットは、行ごとの「直す」「消す」ボタンで直せる（消す前に確認）
// * 記録方法（重量＋回数／回数のみ／時間のみ／補助重量＋回数）で入力欄が変わる（2026-12-14）。
//   記録方法と重さの刻みは「⚙ 設定」で自分だけ変えられる
import Link from "next/link";
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import type { Location, PreviousSession, Result, SetFields, WorkoutSet } from "@/lib/records/workout";
import { checkSetValues } from "@/lib/records/workout";
import { EQUIPMENT_LABEL, WEIGHT_LABEL, errorMessage } from "@/lib/records/labels";
import {
  formatDuration,
  matchesQuery,
  RECORD_TYPE_HINT,
  RECORD_TYPE_LABEL,
  RECORD_TYPES,
  usesReps,
  usesWeight,
  WEIGHT_STEP_CHOICES,
  type RecordType,
} from "@/lib/exercises/catalog";
import { ExerciseGuide } from "@/app/guide/exercise-guide";
import { withPreference, type ExerciseItem } from "@/lib/exercises/items";
import type { ConditionLog } from "@/lib/condition/data";
import { ConditionForm } from "../condition/condition-form";
import { ExerciseForm } from "../exercises/exercise-form";
import {
  closeSessionAction,
  deleteSetAction,
  getPreviousSetsAction,
  reopenSessionAction,
  saveSetAction,
  setExercisePreferenceAction,
  setFavoriteAction,
  updateSetAction,
} from "./actions";

export type { ExerciseItem };

// 1セット分の保存に必要な値（どの回に・どう保存するかは、呼ぶ側が決める）
export type SetValues = SetFields & {
  setId: string;
  exerciseId: string;
};

type SessionData = { id: string; startedAt: string; location: Location; sets: WorkoutSet[] };

export type RecordInitial = {
  timezone: string;
  exercises: ExerciseItem[];
  recentExerciseIds: string[];
  // 開くときに先に読んだ「前回の記録」（種目ごと、新しい回から）。previousComplete＝これで全部
  previousByExercise: Record<string, PreviousSession[]>;
  previousComplete: boolean;
  homeEquipment: string[] | null;
  defaultLocation: Location;
  openSession: SessionData | null;
  reopenable: SessionData | null;
  autoClosedStartedAt: string | null;
  newSessionId: string; // まだ始めていない回の番号（サーバーで作っておく）
  lastSleepHours: number | null; // 前回の睡眠（体調の入力欄の初めの値）
};

export type Previous = { status: "loading" } | { status: "error" } | { status: "ok"; startedAt: string | null; sets: WorkoutSet[] };
export type SaveStatus = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; text: string } | { kind: "error"; text: string };

const RIR_CHOICES = [0, 1, 2, 3, 4];
export const newId = () => crypto.randomUUID();
const round2 = (n: number) => Math.round(n * 100) / 100;
const kg = (n: number) => `${round2(n)}kg`;
export const bySetNumber = (a: WorkoutSet, b: WorkoutSet) => a.set_number - b.set_number;

export function formatTime(iso: string, timeZone: string) {
  try {
    return new Intl.DateTimeFormat("ja-JP", { timeZone, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString("ja-JP");
  }
}

// RIR（あと何回できそうだったか）を画面の言葉にする
function rirText(rir: number | null) {
  if (rir === null) return "";
  if (rir === 0) return "（限界）";
  return `（あと${rir === 4 ? "4回以上" : `${rir}回`}）`;
}

// セットを画面の言葉にする（記録方法ごと）
export function setText(s: WorkoutSet) {
  const tail = rirText(s.rir);
  switch (s.record_type) {
    case "time_only":
      return formatDuration(s.duration_sec ?? 0);
    case "reps_only":
      return `${s.reps}回${tail}`;
    case "assisted_reps":
      return `補助${kg(s.weight_kg ?? 0)} × ${s.reps}回${tail}`;
    default:
      // 前の自重の記録（0kg）は「自重」と出す
      return `${s.weight_kg === 0 ? "自重" : kg(s.weight_kg ?? 0)} × ${s.reps}回${tail}`;
  }
}

// 重さの欄の名前（記録方法と器具で決まる）
function weightLabel(ex: { equipment: ExerciseItem["equipment"] }, type: RecordType) {
  return type === "assisted_reps" ? "補助の重さ（軽いほどきつい）" : WEIGHT_LABEL[ex.equipment];
}

// 画面の入力（文字）を、保存する値にする
function toFields(type: RecordType, v: { weight: string; reps: string; seconds: string; rir: number | null }) {
  const num = (x: string) => (x.trim() === "" ? NaN : Number(x));
  return {
    weightKg: usesWeight(type) ? (v.weight.trim() === "" ? null : round2(num(v.weight))) : null,
    reps: usesReps(type) ? (v.reps.trim() === "" ? null : num(v.reps)) : null,
    durationSec: type === "time_only" ? (v.seconds.trim() === "" ? null : num(v.seconds)) : null,
    rir: usesReps(type) ? v.rir : null,
  };
}

// 入力のたしかめ（空の欄は先に言う）
function inputProblem(type: RecordType, v: { weight: string; reps: string; seconds: string; rir: number | null }) {
  if (usesWeight(type) && v.weight.trim() === "") return `${type === "assisted_reps" ? "補助の重さ" : "重さ"}を入れてください。`;
  if (usesReps(type) && v.reps.trim() === "") return "回数を入れてください。";
  if (type === "time_only" && v.seconds.trim() === "") return "時間（秒）を入れてください。";
  return checkSetValues(type, toFields(type, v));
}

export function RecordApp({ initial }: { initial: RecordInitial }) {
  const tz = initial.timezone;
  const [screen, setScreen] = useState<"choose" | "record" | "ended">(initial.openSession ? "choose" : "record");
  const [location, setLocation] = useState<Location>(initial.openSession?.location ?? initial.defaultLocation);
  // persisted＝DBにもうある回。まだなら、最初のセットの保存で作られる
  const [session, setSession] = useState<{ id: string; persisted: boolean; startedAt: string | null }>(() =>
    initial.openSession
      ? { id: initial.openSession.id, persisted: true, startedAt: initial.openSession.startedAt }
      : { id: initial.newSessionId, persisted: false, startedAt: null },
  );
  const [sets, setSets] = useState<WorkoutSet[]>(initial.openSession?.sets ?? []);
  const [reopenable, setReopenable] = useState<SessionData | null>(initial.reopenable);
  const [notice, setNotice] = useState<string | null>(
    initial.autoClosedStartedAt
      ? `前回のトレーニング（${formatTime(initial.autoClosedStartedAt, tz)}〜）は、終わったものとして保存しました。`
      : null,
  );
  const [exercises, setExercises] = useState(initial.exercises);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const last = initial.openSession?.sets.at(-1);
    return last ? last.exercise_id : null;
  });
  const [previous, setPrevious] = useState<Record<string, Previous>>({});
  // 先に読んだ前回の記録が使えるか（この画面で別の回を終えて新しく始めたら、古くなるので使わない）
  const preloadUsable = useRef(true);
  const [busy, setBusy] = useState(false);
  const [topError, setTopError] = useState<string | null>(null);
  const [sleepHint, setSleepHint] = useState<number | null>(initial.lastSleepHours);
  // この画面で保存したジムの後の体調（再開してもう一度終えたとき、その値から始める）
  const [afterLog, setAfterLog] = useState<ConditionLog | null>(null);

  const exerciseMap = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const selected = selectedId ? exerciseMap.get(selectedId) ?? null : null;

  // 前回の記録を読む（種目ごとに1回）
  const loadPrevious = useCallback(
    async (exerciseId: string, force = false) => {
      if (!force && previous[exerciseId] && previous[exerciseId].status !== "error") return;
      // 先に読んだ分にあれば、通信しないでそのまま使う
      if (!force && preloadUsable.current) {
        const hit = initial.previousByExercise[exerciseId]?.find((x) => x.sessionId !== session.id);
        if (hit || initial.previousComplete) {
          setPrevious((p) => ({
            ...p,
            [exerciseId]: { status: "ok", startedAt: hit?.startedAt ?? null, sets: hit?.sets ?? [] },
          }));
          return;
        }
      }
      setPrevious((p) => ({ ...p, [exerciseId]: { status: "loading" } }));
      try {
        const r = await getPreviousSetsAction(exerciseId, session.persisted ? session.id : null);
        setPrevious((p) => ({
          ...p,
          [exerciseId]: r.ok
            ? { status: "ok", startedAt: r.data?.startedAt ?? null, sets: r.data?.sets ?? [] }
            : { status: "error" },
        }));
      } catch {
        setPrevious((p) => ({ ...p, [exerciseId]: { status: "error" } }));
      }
    },
    [previous, session.id, session.persisted, initial.previousByExercise, initial.previousComplete],
  );

  // 種目を選ぶ（前回の記録もここで読む）
  function selectExercise(id: string | null) {
    setSelectedId(id);
    if (id) void loadPrevious(id);
  }

  // ---- 続き／新しく始める ----
  async function startNew() {
    if (!session.persisted) return;
    setBusy(true);
    setTopError(null);
    try {
      const r = await closeSessionAction(session.id, "last_set");
      if (!r.ok) return setTopError(errorMessage(r.code));
      setReopenable({ id: session.id, startedAt: session.startedAt ?? "", location, sets });
      setSession({ id: newId(), persisted: false, startedAt: null });
      setSets([]);
      setSelectedId(null);
      setPrevious({});
      setScreen("record");
    } catch {
      setTopError(errorMessage("failed"));
    } finally {
      setBusy(false);
    }
  }

  async function reopen(target: SessionData) {
    setBusy(true);
    setTopError(null);
    try {
      const r = await reopenSessionAction(target.id);
      if (!r.ok) return setTopError(errorMessage(r.code));
      setSession({ id: target.id, persisted: true, startedAt: target.startedAt });
      setLocation(target.location);
      setSets(target.sets);
      setReopenable(null);
      setPrevious({});
      setScreen("record");
      const lastEx = target.sets.at(-1)?.exercise_id ?? null;
      setSelectedId(lastEx);
      if (lastEx) void getPreviousSetsAction(lastEx, target.id).then((r) =>
        setPrevious((p) => ({
          ...p,
          [lastEx]: r.ok ? { status: "ok", startedAt: r.data?.startedAt ?? null, sets: r.data?.sets ?? [] } : { status: "error" },
        })),
      ).catch(() => setPrevious((p) => ({ ...p, [lastEx]: { status: "error" } })));
    } catch {
      setTopError(errorMessage("failed"));
    } finally {
      setBusy(false);
    }
  }

  async function endTraining() {
    setBusy(true);
    setTopError(null);
    try {
      const r = await closeSessionAction(session.id, "now");
      if (!r.ok) return setTopError(errorMessage(r.code));
      setReopenable({ id: session.id, startedAt: session.startedAt ?? r.data.started_at, location, sets });
      setScreen("ended");
    } catch {
      setTopError(errorMessage("failed"));
    } finally {
      setBusy(false);
    }
  }

  function startAfterEnded() {
    preloadUsable.current = false; // さっき終えた回は、先に読んだ分に入っていない
    setSession({ id: newId(), persisted: false, startedAt: null });
    setSets([]);
    setSelectedId(null);
    setPrevious({});
    setScreen("record");
  }

  // ---- 保存されたセットを画面に反映 ----
  function onSaved(saved: WorkoutSet) {
    setSets((cur) => (cur.some((s) => s.id === saved.id) ? cur : [...cur, saved]));
    if (!session.persisted) setSession((s) => ({ ...s, persisted: true, startedAt: saved.created_at }));
    setReopenable(null);
    setNotice(null);
  }
  function onUpdated(updated: WorkoutSet) {
    setSets((cur) => cur.map((s) => (s.id === updated.id ? updated : s)));
  }
  function onDeleted(setId: string, sessionDeleted: boolean) {
    setSets((cur) => cur.filter((s) => s.id !== setId));
    if (sessionDeleted) {
      // 空になった回は DB で消えたので、次の保存で新しい回を作る
      setSession({ id: newId(), persisted: false, startedAt: null });
    }
  }

  // 「⚙ 設定」で記録方法・刻みを変えた
  function onExerciseChanged(updated: ExerciseItem) {
    setExercises((list) => list.map((e) => (e.id === updated.id ? updated : e)));
  }

  // 自分の種目を追加した（または、しまった種目を戻した）：一覧に入れて、そのまま記録を始める
  function onExerciseAdded(item: ExerciseItem) {
    setExercises((list) => [...list.filter((e) => e.id !== item.id), item]);
    selectExercise(item.id);
  }

  async function toggleFavorite(id: string) {
    const ex = exerciseMap.get(id);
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

  // ------------------------------------------------------------------
  if (screen === "choose" && initial.openSession) {
    const o = initial.openSession;
    const names = [...new Set(o.sets.map((s) => exerciseMap.get(s.exercise_id)?.name ?? "（しまった種目）"))];
    return (
      <section className="mt-4 rounded-2xl bg-white p-5 shadow-sm dark:bg-zinc-900">
        <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">終えていないトレーニングがあります</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">
          {formatTime(o.startedAt, tz)}〜（{o.location === "gym" ? "ジム" : "自宅"}）・{o.sets.length}セット
          {names.length > 0 && <span className="block">{names.join("、")}</span>}
        </p>
        <TopError text={topError} />
        <div className="mt-5 flex flex-col gap-3">
          <BigButton
            onClick={() => {
              setScreen("record");
              if (selectedId) void loadPrevious(selectedId);
            }}
            disabled={busy}
          >
            続きから記録する
          </BigButton>
          <button
            type="button"
            onClick={startNew}
            disabled={busy}
            className="min-h-12 rounded-xl border border-zinc-300 px-4 text-base font-bold text-zinc-700 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200"
          >
            {busy ? "処理中…" : "新しく始める（前の記録は残ります）"}
          </button>
        </div>
      </section>
    );
  }

  if (screen === "ended") {
    const count = new Set(sets.map((s) => s.exercise_id)).size;
    return (
      <section className="mt-4 rounded-2xl bg-white p-5 text-center shadow-sm dark:bg-zinc-900">
        <h1 className="text-xl font-bold text-emerald-700 dark:text-emerald-400">お疲れさまでした</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">
          {count}種目・{sets.length}セットを記録しました。
        </p>
        <div className="mt-4 text-left">
          <SessionSummary title="記録した内容" sets={sets} exerciseMap={exerciseMap} />
        </div>
        <div className="mt-4">
          <ConditionForm
            key={session.id}
            title="ジムの後の体調（任意）"
            target={{ kind: "post_workout", sessionId: session.id }}
            existing={afterLog?.sessionId === session.id ? afterLog : null}
            defaultSleep={sleepHint}
            onSaved={(log) => {
              setAfterLog(log);
              setSleepHint(log.sleepHours ?? sleepHint);
            }}
          />
        </div>
        <TopError text={topError} />
        <div className="mt-5 flex flex-col gap-3">
          <Link href="/" className="flex min-h-12 items-center justify-center rounded-xl bg-emerald-600 px-4 text-base font-bold text-white">
            ホームへ
          </Link>
          {reopenable && (
            <button
              type="button"
              onClick={() => reopen(reopenable)}
              disabled={busy}
              className="min-h-12 rounded-xl border border-emerald-600 px-4 text-base font-bold text-emerald-700 disabled:opacity-50 dark:text-emerald-400"
            >
              {busy ? "処理中…" : "間違えて終えた：再開する"}
            </button>
          )}
          <button type="button" onClick={startAfterEnded} className="min-h-12 text-sm text-zinc-500 underline">
            新しいトレーニングを始める
          </button>
        </div>
      </section>
    );
  }

  // ---- 記録の画面 ----
  return (
    <div className="mt-2 space-y-4">
      {notice && <Notice text={notice} onClose={() => setNotice(null)} />}
      {reopenable && sets.length === 0 && (
        <div className="rounded-xl bg-white p-4 text-sm shadow-sm dark:bg-zinc-900">
          <p className="text-zinc-700 dark:text-zinc-200">
            さっきのトレーニング（{formatTime(reopenable.startedAt, tz)}〜）は終えてあります。
          </p>
          <button
            type="button"
            onClick={() => reopen(reopenable)}
            disabled={busy}
            className="mt-2 min-h-11 rounded-lg border border-emerald-600 px-4 font-bold text-emerald-700 disabled:opacity-50 dark:text-emerald-400"
          >
            {busy ? "処理中…" : "そのトレーニングを再開する"}
          </button>
        </div>
      )}
      <TopError text={topError} />

      {/* 場所：最初のセットを保存するまで変えられる */}
      <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
        <p className="mb-2 text-sm font-bold text-zinc-700 dark:text-zinc-200">今日はどこで？</p>
        {session.persisted ? (
          <p className="text-base font-bold text-zinc-900 dark:text-zinc-50">
            {location === "gym" ? "ジム" : "自宅"}
            <span className="ml-2 text-xs font-normal text-zinc-500">（このトレーニングの場所）</span>
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {(["gym", "home"] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={location === l}
                onClick={() => setLocation(l)}
                className={`min-h-12 rounded-lg text-base font-bold ${location === l ? "bg-emerald-600 text-white" : "border border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"}`}
              >
                {l === "gym" ? "ジム" : "自宅"}
              </button>
            ))}
          </div>
        )}
      </div>

      {selected ? (
        <ExercisePanel
          key={`${selected.id}:${session.id}:${selected.recordType}`}
          exercise={selected}
          previous={previous[selected.id]}
          onRetryPrevious={() => loadPrevious(selected.id, true)}
          currentSets={sets.filter((s) => s.exercise_id === selected.id).sort(bySetNumber)}
          sessionId={session.id}
          sessionSetCount={sets.length}
          save={(v) => saveSetAction({ ...v, sessionId: session.id, location })}
          timezone={tz}
          onSaved={onSaved}
          onUpdated={onUpdated}
          onDeleted={onDeleted}
          onChangeExercise={() => selectExercise(null)}
          onExerciseChanged={onExerciseChanged}
        />
      ) : (
        <ExercisePicker
          exercises={exercises}
          recentIds={initial.recentExerciseIds}
          location={location}
          homeEquipment={initial.homeEquipment}
          onPick={(id) => selectExercise(id)}
          onToggleFavorite={toggleFavorite}
          onAdded={onExerciseAdded}
        />
      )}

      {sets.length > 0 && (
        <SessionSummary
          title="今日の記録"
          sets={sets}
          exerciseMap={exerciseMap}
          selectedId={selectedId}
          onOpen={(id) => {
            selectExercise(id);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}

      {session.persisted && <EndTraining busy={busy} onEnd={endTraining} />}
    </div>
  );
}

// =====================================================================
// 種目を選ぶ
// =====================================================================
export function ExercisePicker({
  exercises,
  recentIds,
  location,
  homeEquipment,
  onPick,
  onToggleFavorite,
  onAdded,
}: {
  exercises: ExerciseItem[];
  recentIds: string[];
  location: Location;
  homeEquipment: string[] | null;
  onPick: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onAdded: (item: ExerciseItem) => void; // 自分の種目を追加した・戻した
}) {
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  // ジム：ジムでできる種目。自宅：自宅でもできる種目のうち、自重と、自宅にある器具を使うもの（器具の答えがまだなら全部）
  const usable = exercises.filter(
    (e) =>
      !e.archived &&
      (location === "gym" ? e.forGym :
      (e.forHome && (e.equipment === "bodyweight" || homeEquipment === null || homeEquipment.includes(e.equipment)))),
  );
  // 名前・別名・器具の名前でさがす（全角半角・大文字小文字・ひらがなカタカナ・空白の違いは気にしない）
  const q = query.trim();
  const matched = q
    ? usable.filter((e) => matchesQuery({ name: e.name, aliases: e.aliases, equipmentLabel: EQUIPMENT_LABEL[e.equipment] }, q))
    : usable;
  const favorites = matched.filter((e) => e.isFavorite);
  const recent = recentIds
    .map((id) => matched.find((e) => e.id === id))
    .filter((e): e is ExerciseItem => !!e && !e.isFavorite);
  const shown = new Set([...favorites, ...recent].map((e) => e.id));
  const others = matched.filter((e) => !shown.has(e.id));

  return (
    <section className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
      <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-50">種目を選ぶ</h2>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="名前・別名でさがす（例：プレスダウン）"
        className="mt-2 block min-h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50"
      />
      {location === "home" && homeEquipment !== null && !homeEquipment.includes("dumbbell") && (
        <p className="mt-2 text-xs text-zinc-500">ダンベルがない設定なので、自重の種目だけを出しています。</p>
      )}
      <PickerGroup title="お気に入り" items={favorites} onPick={onPick} onToggleFavorite={onToggleFavorite} />
      <PickerGroup title="最近やった種目" items={recent} onPick={onPick} onToggleFavorite={onToggleFavorite} />
      <PickerGroup title={favorites.length + recent.length > 0 ? "そのほか" : "すべての種目"} items={others} onPick={onPick} onToggleFavorite={onToggleFavorite} />
      {matched.length === 0 && <p className="mt-4 text-sm text-zinc-500">当てはまる種目がありません。</p>}

      {/* ここにない種目は、自分の種目として追加できる（あなたにだけ見える） */}
      <div className="mt-4 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        {adding ? (
          <ExerciseForm
            mode="create"
            initialName={query}
            location={location}
            onSaved={(item) => {
              setAdding(false);
              onAdded(item);
            }}
            onUseExisting={(id) => {
              setAdding(false);
              onPick(id);
            }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="min-h-12 w-full rounded-xl border-2 border-dashed border-emerald-600 px-4 text-base font-bold text-emerald-700 dark:text-emerald-400"
          >
            ＋ ここにない種目を追加{query.trim() ? `（「${query.trim()}」）` : ""}
          </button>
        )}
        <Link href="/exercises" className="mt-2 flex min-h-11 items-center justify-center text-sm text-zinc-500 underline">
          自分の種目を直す・しまう・戻す →
        </Link>
      </div>
    </section>
  );
}

function PickerGroup({
  title,
  items,
  onPick,
  onToggleFavorite,
}: {
  title: string;
  items: ExerciseItem[];
  onPick: (id: string) => void;
  onToggleFavorite: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="text-xs font-bold text-zinc-500">{title}</h3>
      <ul className="mt-1 divide-y divide-zinc-100 dark:divide-zinc-800">
        {items.map((e) => (
          <li key={e.id} className="flex items-center">
            <button type="button" onClick={() => onPick(e.id)} className="flex min-h-12 flex-1 items-center gap-2 py-1 text-left">
              <span className="text-base text-zinc-900 dark:text-zinc-50">{e.name}</span>
              <Badges exercise={e} />
            </button>
            <button
              type="button"
              onClick={() => onToggleFavorite(e.id)}
              aria-label={e.isFavorite ? `${e.name}をお気に入りから外す` : `${e.name}をお気に入りにする`}
              aria-pressed={e.isFavorite}
              className={`flex min-h-11 min-w-11 items-center justify-center text-2xl ${e.isFavorite ? "text-amber-500" : "text-zinc-300 dark:text-zinc-600"}`}
            >
              {e.isFavorite ? "★" : "☆"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Badges({ exercise }: { exercise: ExerciseItem }) {
  return (
    <>
      <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
        {EQUIPMENT_LABEL[exercise.equipment]}
      </span>
      {exercise.isOwn && (
        <span className="rounded bg-sky-100 px-1.5 py-0.5 text-xs text-sky-700 dark:bg-sky-950 dark:text-sky-300">自分</span>
      )}
    </>
  );
}

// =====================================================================
// 1つの種目の記録
//   セット数を選ぶと、その数だけ行が出る。行ごとに重さ・回数・RIR を入れて、まとめて保存する。
//   行の初めの値は「前回の同じ順番のセット → 1つ上の行 → 今回の直前 → 初めの値」。
//   前回と同じなら、そのまま「保存」を1回押すだけ。
// =====================================================================
type Row = {
  id: string; // 送り直しても同じ番号（二重に保存しない）
  weight: string;
  reps: string;
  seconds: string; // 時間のみ：秒
  rir: number | null;
  sentKey: string | null; // 最後に送ったときの値。値を変えたら新しい番号にする
};

const MAX_SETS = 10;

export function ExercisePanel({
  exercise,
  previous,
  onRetryPrevious,
  currentSets,
  sessionId,
  sessionSetCount,
  save,
  timezone,
  onSaved,
  onUpdated,
  onDeleted,
  onChangeExercise,
  onExerciseChanged,
}: {
  exercise: ExerciseItem;
  previous: Previous | undefined;
  onRetryPrevious: () => void;
  currentSets: WorkoutSet[];
  sessionId: string;
  sessionSetCount: number; // この回の全種目のセット数（最後の1つを消すときの注意に使う）
  save: (v: SetValues) => Promise<Result<WorkoutSet>>;
  timezone: string;
  onSaved: (s: WorkoutSet) => void;
  onUpdated: (s: WorkoutSet) => void;
  onDeleted: (id: string, sessionDeleted: boolean) => void;
  onChangeExercise: () => void;
  onExerciseChanged: (updated: ExerciseItem) => void;
}) {
  const type = exercise.recordType;
  const prevLoaded = previous?.status === "ok" || previous?.status === "error";
  const prevSets = previous?.status === "ok" ? previous.sets : [];
  // 行の初めの値は、同じ記録方法の前回だけから取る（記録方法を変えた種目で、意味の違う値を入れない）
  const prevSame = prevSets.filter((s) => s.record_type === type);
  const currentSame = currentSets.filter((s) => s.record_type === type);
  const firstDefault = exercise.equipment === "bodyweight" && type === "weight_reps" ? "0" : "";
  const str = (n: number | null) => (n === null ? "" : String(n));

  // 表示で k 番目（0始まり）のセットの初めの値
  function defaultFor(k: number, above: Row | undefined): { weight: string; reps: string; seconds: string } {
    const p = prevSame[k];
    if (p) return { weight: str(p.weight_kg), reps: str(p.reps), seconds: str(p.duration_sec) };
    if (above) return { weight: above.weight, reps: above.reps, seconds: above.seconds };
    const last = currentSame.at(-1);
    if (last) return { weight: str(last.weight_kg), reps: str(last.reps), seconds: str(last.duration_sec) };
    return { weight: firstDefault, reps: "10", seconds: "30" };
  }

  function makeRows(count: number, keep: Row[] = []): Row[] {
    const made: Row[] = [];
    for (let i = 0; i < count; i++) {
      if (keep[i]) {
        made.push(keep[i]);
        continue;
      }
      const d = defaultFor(currentSets.length + i, made[i - 1]);
      made.push({ id: newId(), weight: d.weight, reps: d.reps, seconds: d.seconds, rir: null, sentKey: null });
    }
    return made;
  }

  // 今回まだこの種目をやっていなければ、入力欄を最初から開く
  const [open, setOpen] = useState(currentSets.length === 0);
  const [rows, setRows] = useState<Row[] | null>(null); // null＝前回の記録を読み終わるまで待つ
  const [unusual, setUnusual] = useState(false);
  const [status, setStatus] = useState<SaveStatus>({ kind: "idle" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const saving = status.kind === "saving";

  // 前回の記録を読み終わったら、行を作る（セット数は前回と同じ。前回がなければ3）
  //   （表示の途中で1回だけ作る。React の「描画中に state を合わせる」書き方）
  if (open && rows === null && prevLoaded) {
    const left = prevSame.length - currentSets.length;
    const count = currentSets.length === 0 ? (prevSame.length > 0 ? Math.min(prevSame.length, MAX_SETS) : 3) : Math.max(left, 1);
    setRows(makeRows(count));
  }

  // 今保存したセット（「✓ 保存済み」の印をつける。次に追加を始めるまで残す）
  const [justSavedIds, setJustSavedIds] = useState<string[]>([]);

  function setCount(n: number) {
    if (!rows) return;
    const count = Math.min(MAX_SETS, Math.max(1, n));
    setRows(makeRows(count, rows.slice(0, count)));
  }
  function changeRow(i: number, patch: Partial<Row>) {
    setRows((cur) => cur && cur.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }
  // 1行目の重さ（時間）を変えたら、まだ同じ値だった下の行もいっしょに変える
  function changeLinked(i: number, field: "weight" | "seconds", v: string) {
    setRows((cur) => {
      if (!cur) return cur;
      const old = cur[i][field];
      return cur.map((r, j) => (j === i || (i === 0 && j > 0 && r[field] === old) ? { ...r, [field]: v } : r));
    });
  }

  const problems = (rows ?? []).map((r) => inputProblem(type, r));
  const firstProblem = problems.findIndex((p) => p !== null);

  // 上の行から1つずつ保存する（番号順にそろえるため）。途中で失敗したら、残りの行は画面に残す
  async function saveAll() {
    if (saving || !rows || rows.length === 0 || firstProblem !== -1) return;
    setStatus({ kind: "saving" });
    setJustSavedIds([]);
    let remaining = rows.map((r) => ({ ...r }));
    let savedCount = 0;
    while (remaining.length > 0) {
      const r = remaining[0];
      const fields = toFields(type, r);
      const key = JSON.stringify([sessionId, exercise.id, type, fields, unusual]);
      const id = r.sentKey === null || r.sentKey === key ? r.id : newId();
      remaining[0] = { ...r, id, sentKey: key };
      try {
        const res = await save({ setId: id, exerciseId: exercise.id, recordType: type, ...fields, isUnusual: unusual });
        if (!res.ok) throw new Error(res.code);
        onSaved(res.data);
        setJustSavedIds((ids) => [...ids, res.data.id]);
        savedCount++;
        remaining = remaining.slice(1);
      } catch (e) {
        const code = e instanceof Error ? e.message : "failed";
        setRows(remaining);
        setStatus({
          kind: "error",
          text: `${savedCount > 0 ? `${savedCount}セットは保存しました。` : ""}残りの${remaining.length}セットを保存できませんでした。${errorMessage(code)}`,
        });
        return;
      }
    }
    setUnusual(false);
    setRows(null);
    setOpen(false);
    setStatus({ kind: "saved", text: `✓ ${exercise.name}を${savedCount}セット保存しました` });
  }

  return (
    <section className="space-y-4">
      <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{exercise.name}</h2>
            <Badges exercise={exercise} />
          </div>
          <button
            type="button"
            onClick={onChangeExercise}
            disabled={saving}
            className="min-h-11 shrink-0 rounded-lg border border-zinc-300 px-3 text-sm font-bold text-zinc-700 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200"
          >
            種目を変える
          </button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300">
          <span>
            記録方法：<span className="font-bold">{RECORD_TYPE_LABEL[type]}</span>
            {usesWeight(type) && <span className="ml-2">刻み {round2(exercise.step)}kg</span>}
          </span>
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            disabled={saving}
            aria-expanded={showSettings}
            className="min-h-11 rounded-lg border border-zinc-300 px-3 text-sm font-bold text-zinc-700 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200"
          >
            ⚙ 設定
          </button>
        </div>
        {showSettings && (
          <ExerciseSettings exercise={exercise} onClose={() => setShowSettings(false)} onChanged={onExerciseChanged} />
        )}

        <ExerciseGuide key={exercise.id} exerciseId={exercise.id} name={exercise.name} />

        {/* 前回の記録（セットごと） */}
        <div className="mt-3 rounded-lg bg-zinc-50 p-3 text-sm dark:bg-zinc-800">
          {!previous || previous.status === "loading" ? (
            <p className="text-zinc-500">前回の記録を読み込み中…</p>
          ) : previous.status === "error" ? (
            <p className="text-red-700 dark:text-red-300">
              前回の記録を読み込めませんでした。
              <button type="button" onClick={onRetryPrevious} className="ml-2 min-h-11 font-bold underline">
                もう一度
              </button>
            </p>
          ) : previous.sets.length === 0 ? (
            <p className="text-zinc-600 dark:text-zinc-300">
              初めての種目です。最初は「{type === "time_only" ? "無理なく姿勢を保てる時間" : type === "reps_only" ? "無理なくできる回数" : "楽に15回できる重さ"}」から始めましょう。
            </p>
          ) : (
            <>
              <p className="font-bold text-zinc-700 dark:text-zinc-200">
                前回{previous.startedAt ? `（${formatTime(previous.startedAt, timezone)}）` : ""}
              </p>
              <ol className="mt-1 space-y-0.5 text-zinc-700 dark:text-zinc-200">
                {previous.sets.map((s, i) => (
                  <li key={s.id}>
                    {i + 1}セット目：{setText(s)}
                    {s.is_unusual && <span className="ml-1 text-amber-600">いつもと違う</span>}
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </div>

      {/* この回で記録したセット：行ごとに「直す」「消す」 */}
      {currentSets.length > 0 && (
        <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
          <h3 className="text-sm font-bold text-zinc-700 dark:text-zinc-200">この回で記録したセット</h3>
          <ul className="mt-2 space-y-2">
            {currentSets.map((s, i) =>
              editingId === s.id ? (
                <li key={s.id}>
                  <SetEditor set={s} index={i + 1} exercise={exercise} onDone={() => setEditingId(null)} onUpdated={onUpdated} />
                </li>
              ) : (
                <li
                  key={s.id}
                  className={`rounded-lg border p-2 ${justSavedIds.includes(s.id) ? "border-emerald-500 bg-emerald-50 dark:border-emerald-600 dark:bg-emerald-950" : "border-zinc-200 dark:border-zinc-700"}`}
                >
                  <div className="flex items-center gap-2">
                    <p className="flex-1 text-base text-zinc-900 dark:text-zinc-50">
                      <span className="mr-1 text-sm font-bold text-zinc-500">{i + 1}</span>
                      {setText(s)}
                      {s.is_unusual && <span className="ml-1 text-sm text-amber-600">いつもと違う</span>}
                      {justSavedIds.includes(s.id) && (
                        <span className="ml-2 whitespace-nowrap text-xs font-bold text-emerald-700 dark:text-emerald-400">✓ 保存済み</span>
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setDeletingId(null);
                        setEditingId(s.id);
                      }}
                      disabled={saving}
                      className="min-h-11 rounded-lg border border-zinc-400 px-3 text-sm font-bold text-zinc-800 disabled:opacity-50 dark:border-zinc-500 dark:text-zinc-100"
                    >
                      ✎ 直す
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingId(s.id)}
                      disabled={saving}
                      className="min-h-11 rounded-lg border border-red-400 px-3 text-sm font-bold text-red-700 disabled:opacity-50 dark:border-red-700 dark:text-red-300"
                    >
                      🗑 消す
                    </button>
                  </div>
                  {deletingId === s.id && (
                    <DeleteConfirm
                      set={s}
                      index={i + 1}
                      lastInSession={sessionSetCount === 1}
                      onCancel={() => setDeletingId(null)}
                      onDeleted={(id, sessionDeleted) => {
                        setDeletingId(null);
                        onDeleted(id, sessionDeleted);
                      }}
                    />
                  )}
                </li>
              ),
            )}
          </ul>
        </div>
      )}

      {/* これから保存するセット */}
      {!open ? (
        <div className="space-y-3">
          <SaveStatusLine status={status} />
          <button
            type="button"
            onClick={() => {
              setStatus({ kind: "idle" });
              setJustSavedIds([]);
              setOpen(true);
            }}
            className="min-h-14 w-full rounded-xl border-2 border-emerald-600 px-4 text-base font-bold text-emerald-700 dark:text-emerald-400"
          >
            ＋ この種目のセットを追加する
          </button>
          <BigButton onClick={onChangeExercise}>次の種目を選ぶ</BigButton>
        </div>
      ) : (
        <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
          {rows === null ? (
            <p className="text-sm text-zinc-500">準備中…</p>
          ) : (
            <>
              {/* セット数 */}
              <div className="flex items-center justify-between gap-2">
                <p className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                  {currentSets.length > 0 ? "追加するセット数" : "セット数"}
                </p>
                <div className="flex items-center gap-2">
                  <SmallBump label="セット数を減らす" onClick={() => setCount(rows.length - 1)} disabled={saving || rows.length <= 1}>
                    −
                  </SmallBump>
                  <span className="w-14 text-center text-2xl font-bold text-zinc-900 dark:text-zinc-50">{rows.length}</span>
                  <SmallBump label="セット数を増やす" onClick={() => setCount(rows.length + 1)} disabled={saving || rows.length >= MAX_SETS}>
                    ＋
                  </SmallBump>
                </div>
              </div>

              {/* 1行＝1セット（記録方法で欄が変わる） */}
              <div className={`mt-3 grid ${gridCols(type)} items-center gap-x-2 gap-y-1 text-xs text-zinc-500`}>
                <span />
                {usesWeight(type) && <span>{weightLabel(exercise, type)}（kg）</span>}
                {usesReps(type) && <span className="text-center">回数</span>}
                {usesReps(type) && <span className="text-center">あと何回</span>}
                {type === "time_only" && <span className="text-center">時間（秒）</span>}
              </div>
              <ol className="mt-1 space-y-2">
                {rows.map((r, i) => (
                  <li key={r.id} className={`grid ${gridCols(type)} items-center gap-2`}>
                    <span className="text-center text-base font-bold text-zinc-500">{currentSets.length + i + 1}</span>
                    {usesWeight(type) && (
                      <input
                        value={r.weight}
                        onChange={(e) => changeLinked(i, "weight", e.target.value.replace(/[^0-9.]/g, ""))}
                        inputMode="decimal"
                        disabled={saving}
                        aria-label={`${currentSets.length + i + 1}セット目の${type === "assisted_reps" ? "補助の重さ" : "重さ"}`}
                        className={`min-h-12 w-full min-w-0 rounded-lg border bg-white px-2 text-center text-xl font-bold text-zinc-900 dark:bg-zinc-800 dark:text-zinc-50 ${problems[i] ? "border-red-400" : "border-zinc-300 dark:border-zinc-700"}`}
                      />
                    )}
                    {type === "time_only" && (
                      <div className="flex items-center justify-center gap-1">
                        <SmallBump
                          label={`${currentSets.length + i + 1}セット目の時間を5秒減らす`}
                          onClick={() => changeLinked(i, "seconds", String(Math.max(1, (Number(r.seconds) || 5) - 5)))}
                          disabled={saving}
                        >
                          −
                        </SmallBump>
                        <label className="flex flex-col items-center">
                          <input
                            value={r.seconds}
                            onChange={(e) => changeLinked(i, "seconds", e.target.value.replace(/[^0-9]/g, ""))}
                            inputMode="numeric"
                            disabled={saving}
                            aria-label={`${currentSets.length + i + 1}セット目の時間（秒）`}
                            className={`min-h-12 w-20 rounded-lg border bg-white text-center text-xl font-bold text-zinc-900 dark:bg-zinc-800 dark:text-zinc-50 ${problems[i] ? "border-red-400" : "border-zinc-300 dark:border-zinc-700"}`}
                          />
                          <span className="text-xs text-zinc-500">{Number(r.seconds) > 0 ? formatDuration(Number(r.seconds)) : ""}</span>
                        </label>
                        <SmallBump
                          label={`${currentSets.length + i + 1}セット目の時間を5秒増やす`}
                          onClick={() => changeLinked(i, "seconds", String(Math.min(7200, (Number(r.seconds) || 0) + 5)))}
                          disabled={saving}
                        >
                          ＋
                        </SmallBump>
                      </div>
                    )}
                    {usesReps(type) && (
                    <div className="flex items-center gap-1">
                      <SmallBump
                        label={`${currentSets.length + i + 1}セット目の回数を減らす`}
                        onClick={() => changeRow(i, { reps: String(Math.max(1, (Number(r.reps) || 1) - 1)) })}
                        disabled={saving}
                      >
                        −
                      </SmallBump>
                      <input
                        value={r.reps}
                        onChange={(e) => changeRow(i, { reps: e.target.value.replace(/[^0-9]/g, "") })}
                        inputMode="numeric"
                        disabled={saving}
                        aria-label={`${currentSets.length + i + 1}セット目の回数`}
                        className="min-h-12 w-12 rounded-lg border border-zinc-300 bg-white text-center text-xl font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50"
                      />
                      <SmallBump
                        label={`${currentSets.length + i + 1}セット目の回数を増やす`}
                        onClick={() => changeRow(i, { reps: String(Math.min(100, (Number(r.reps) || 0) + 1)) })}
                        disabled={saving}
                      >
                        ＋
                      </SmallBump>
                    </div>
                    )}
                    {usesReps(type) && (
                    <select
                      value={r.rir === null ? "" : String(r.rir)}
                      onChange={(e) => changeRow(i, { rir: e.target.value === "" ? null : Number(e.target.value) })}
                      disabled={saving}
                      aria-label={`${currentSets.length + i + 1}セット目：あと何回できそうだったか`}
                      className="min-h-12 w-full rounded-lg border border-zinc-300 bg-white text-center text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50"
                    >
                      <option value="">—</option>
                      {RIR_CHOICES.map((n) => (
                        <option key={n} value={n}>
                          {n === 4 ? "4+" : n}
                        </option>
                      ))}
                    </select>
                    )}
                  </li>
                ))}
              </ol>
              <p className="mt-2 text-xs text-zinc-500">{inputHelp(type, exercise.step)}</p>

              <div className="mt-3">
                <UnusualToggle value={unusual} onChange={setUnusual} disabled={saving} />
              </div>

              <div className="mt-4 space-y-3">
                <BigButton onClick={saveAll} disabled={saving || firstProblem !== -1}>
                  {saving ? "保存中…" : `${rows.length}セットを保存する`}
                </BigButton>
                {firstProblem !== -1 && !saving && (
                  <p className="text-sm text-red-700 dark:text-red-300">
                    {currentSets.length + firstProblem + 1}セット目：{problems[firstProblem]}
                  </p>
                )}
                <SaveStatusLine status={status} />
                {currentSets.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setRows(null);
                      setOpen(false);
                      setStatus({ kind: "idle" });
                    }}
                    disabled={saving}
                    className="min-h-11 w-full text-sm text-zinc-500 underline"
                  >
                    追加をやめる
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

// 保存済みのセットを直す
function SetEditor({
  set,
  index,
  exercise,
  onDone,
  onUpdated,
}: {
  set: WorkoutSet;
  index: number;
  exercise: ExerciseItem;
  onDone: () => void;
  onUpdated: (s: WorkoutSet) => void;
}) {
  // 直すときは、そのセットを保存したときの記録方法のまま
  const type = set.record_type;
  const str = (n: number | null) => (n === null ? "" : String(n));
  const [weight, setWeight] = useState(str(set.weight_kg));
  const [reps, setReps] = useState(str(set.reps));
  const [seconds, setSeconds] = useState(str(set.duration_sec));
  const [rir, setRir] = useState<number | null>(set.rir);
  const [unusual, setUnusual] = useState(set.is_unusual);
  const [status, setStatus] = useState<SaveStatus>({ kind: "idle" });
  const saving = status.kind === "saving";
  const values = { weight, reps, seconds, rir };
  const problem = inputProblem(type, values);

  async function update() {
    if (saving || problem) return;
    setStatus({ kind: "saving" });
    try {
      const res = await updateSetAction(set.id, { recordType: type, ...toFields(type, values), isUnusual: unusual });
      if (!res.ok) return setStatus({ kind: "error", text: errorMessage(res.code) });
      onUpdated(res.data);
      onDone();
    } catch {
      setStatus({ kind: "error", text: errorMessage("failed") });
    }
  }

  return (
    <div className="space-y-3 rounded-lg border-2 border-emerald-600 bg-zinc-50 p-3 dark:bg-zinc-800">
      <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">{index}セット目を直す</p>
      {usesWeight(type) && (
        <Stepper label={weightLabel(exercise, type)} unit="kg" value={weight} onChange={setWeight} step={exercise.step} inputMode="decimal" disabled={saving} />
      )}
      {usesReps(type) && <Stepper label="回数" unit="回" value={reps} onChange={setReps} step={1} inputMode="numeric" disabled={saving} />}
      {type === "time_only" && (
        <Stepper label="時間" unit="秒" value={seconds} onChange={setSeconds} step={5} inputMode="numeric" disabled={saving} />
      )}
      {usesReps(type) && <RirPicker value={rir} onChange={setRir} disabled={saving} />}
      <UnusualToggle value={unusual} onChange={setUnusual} disabled={saving} />
      {problem && <p className="text-sm text-red-700 dark:text-red-300">{problem}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={update} disabled={saving || !!problem} className="min-h-12 rounded-lg bg-emerald-600 font-bold text-white disabled:opacity-50">
          {saving ? "保存中…" : "直して保存"}
        </button>
        <button type="button" onClick={onDone} disabled={saving} className="min-h-12 rounded-lg border border-zinc-300 font-bold text-zinc-700 dark:border-zinc-600 dark:text-zinc-200">
          やめる
        </button>
      </div>
      {status.kind === "error" && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {status.text}
        </p>
      )}
    </div>
  );
}

// 保存済みのセットを消す前の確認
function DeleteConfirm({
  set,
  index,
  lastInSession,
  onCancel,
  onDeleted,
}: {
  set: WorkoutSet;
  index: number;
  lastInSession: boolean;
  onCancel: () => void;
  onDeleted: (id: string, sessionDeleted: boolean) => void;
}) {
  const [status, setStatus] = useState<SaveStatus>({ kind: "idle" });
  const saving = status.kind === "saving";

  async function remove() {
    if (saving) return;
    setStatus({ kind: "saving" });
    try {
      const res = await deleteSetAction(set.id);
      if (!res.ok) return setStatus({ kind: "error", text: errorMessage(res.code) });
      onDeleted(set.id, res.data.sessionDeleted);
    } catch {
      setStatus({ kind: "error", text: errorMessage("failed") });
    }
  }

  return (
    <div className="mt-2 rounded-lg bg-red-50 p-3 dark:bg-red-950">
      <p className="text-sm font-bold text-red-800 dark:text-red-200">
        {index}セット目（{setText(set)}）を消しますか？元には戻せません。
      </p>
      {lastInSession && (
        <p className="mt-1 text-sm font-bold text-red-800 dark:text-red-200">
          ⚠ このトレーニングに残っている最後のセットです。消すと、このトレーニング（回）の記録も一緒に消えます。
        </p>
      )}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={remove} disabled={saving} className="min-h-12 rounded-lg bg-red-600 font-bold text-white disabled:opacity-50">
          {saving ? "消しています…" : "消す"}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className="min-h-12 rounded-lg border border-zinc-300 font-bold text-zinc-700 dark:border-zinc-600 dark:text-zinc-200">
          やめる
        </button>
      </div>
      {status.kind === "error" && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
          {status.text}
        </p>
      )}
    </div>
  );
}

// 行の並び（記録方法ごと）
function gridCols(type: RecordType) {
  if (type === "time_only") return "grid-cols-[1.5rem_1fr]";
  if (type === "reps_only") return "grid-cols-[1.5rem_1fr_3.75rem]";
  return "grid-cols-[1.5rem_1fr_auto_3.75rem]";
}

function inputHelp(type: RecordType, step: number) {
  const rir = "「あと何回」＝そのセットのあと、もう何回できそうだったか（0＝限界、もう1回もできない）。わからなければ「—」のまま。";
  switch (type) {
    case "time_only":
      return "時間は秒で入れます（90＝1分30秒）。±で5秒ずつ変わります。1行目を変えると、同じ時間の下の行も変わります。";
    case "reps_only":
      return `回数だけを記録します。重りを付けるときは「⚙ 設定」で「重量＋回数」にしてください。${rir}`;
    case "assisted_reps":
      return `補助の重さは${round2(step)}kgずつが目安。補助が軽いほど、きつい（自分の力が多い）です。${rir}`;
    default:
      return `重さは${round2(step)}kgずつが目安。1行目の重さを変えると、同じ重さの下の行も変わります。${rir}`;
  }
}

// =====================================================================
// この種目の設定：記録方法と重さの刻み（自分だけ。共通の種目でも変えられる）
// =====================================================================
function ExerciseSettings({
  exercise,
  onClose,
  onChanged,
}: {
  exercise: ExerciseItem;
  onClose: () => void;
  onChanged: (updated: ExerciseItem) => void;
}) {
  const [type, setType] = useState<RecordType>(exercise.recordType);
  const [step, setStep] = useState(String(exercise.step));
  const [status, setStatus] = useState<SaveStatus>({ kind: "idle" });
  const saving = status.kind === "saving";
  const stepNum = Number(step);
  const stepProblem =
    usesWeight(type) && (step.trim() === "" || !Number.isFinite(stepNum) || stepNum <= 0 || stepNum > 20 || Math.round(stepNum * 100) !== stepNum * 100)
      ? "刻みは0.01〜20kgで入れてください。"
      : null;

  async function save() {
    if (saving || stepProblem) return;
    // 初めの値と同じなら「自分だけの設定なし」にする
    const pref = {
      recordType: type === exercise.baseRecordType ? null : type,
      // 重さを使わない記録方法にしたときは、刻みは今のまま残す
      weightStepKg: usesWeight(type) ? (stepNum === exercise.baseStep ? null : stepNum) : exercise.customStep,
    };
    setStatus({ kind: "saving" });
    try {
      const res = await setExercisePreferenceAction(exercise.id, pref);
      if (!res.ok) return setStatus({ kind: "error", text: errorMessage(res.code) });
      onChanged(withPreference(exercise, pref));
      onClose();
    } catch {
      setStatus({ kind: "error", text: errorMessage("failed") });
    }
  }

  return (
    <div className="mt-3 space-y-3 rounded-lg border-2 border-emerald-600 bg-zinc-50 p-3 dark:bg-zinc-800">
      <p className="text-sm font-bold text-zinc-800 dark:text-zinc-100">この種目の設定（あなただけ）</p>
      <fieldset>
        <legend className="text-sm text-zinc-600 dark:text-zinc-300">記録方法</legend>
        <div className="mt-1 grid gap-2">
          {RECORD_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={type === t}
              onClick={() => setType(t)}
              disabled={saving}
              className={`min-h-12 rounded-lg px-3 py-2 text-left disabled:opacity-50 ${type === t ? "bg-emerald-600 text-white" : "border border-zinc-300 bg-white text-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"}`}
            >
              <span className="block text-base font-bold">
                {RECORD_TYPE_LABEL[t]}
                {t === exercise.baseRecordType && <span className="ml-1 text-xs font-normal">（初めの設定）</span>}
              </span>
              <span className="block text-xs">{RECORD_TYPE_HINT[t]}</span>
            </button>
          ))}
        </div>
      </fieldset>
      {usesWeight(type) && (
        <div>
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            重さの刻み（±ボタンで変わる量）<span className="ml-1 text-xs">初めは{round2(exercise.baseStep)}kg</span>
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            {WEIGHT_STEP_CHOICES.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={stepNum === c}
                onClick={() => setStep(String(c))}
                disabled={saving}
                className={`min-h-11 min-w-14 rounded-lg px-2 text-base font-bold disabled:opacity-50 ${stepNum === c ? "bg-emerald-600 text-white" : "border border-zinc-300 bg-white text-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"}`}
              >
                {c}
              </button>
            ))}
            <label className="flex items-center gap-1 text-sm text-zinc-600 dark:text-zinc-300">
              ほか
              <input
                value={step}
                onChange={(e) => setStep(e.target.value.replace(/[^0-9.]/g, ""))}
                inputMode="decimal"
                disabled={saving}
                aria-label="重さの刻み（kg）"
                className="min-h-11 w-20 rounded-lg border border-zinc-300 bg-white text-center text-base font-bold text-zinc-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-50"
              />
              kg
            </label>
          </div>
          {stepProblem && <p className="mt-1 text-sm text-red-700 dark:text-red-300">{stepProblem}</p>}
        </div>
      )}
      <p className="text-xs text-zinc-500">変えても、これまでの記録はそのままです。次に入れるセットから変わります。</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={save} disabled={saving || !!stepProblem} className="min-h-12 rounded-lg bg-emerald-600 font-bold text-white disabled:opacity-50">
          {saving ? "保存中…" : "この設定にする"}
        </button>
        <button type="button" onClick={onClose} disabled={saving} className="min-h-12 rounded-lg border border-zinc-300 font-bold text-zinc-700 dark:border-zinc-600 dark:text-zinc-200">
          やめる
        </button>
      </div>
      {(exercise.customRecordType !== null || exercise.customStep !== null) && (
        <button
          type="button"
          onClick={() => {
            setType(exercise.baseRecordType);
            setStep(String(exercise.baseStep));
          }}
          disabled={saving}
          className="min-h-11 w-full text-sm text-zinc-500 underline"
        >
          初めの設定に戻す（{RECORD_TYPE_LABEL[exercise.baseRecordType]}・{round2(exercise.baseStep)}kg）
        </button>
      )}
      {status.kind === "error" && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {status.text}
        </p>
      )}
    </div>
  );
}

function SmallBump({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="min-h-12 min-w-10 rounded-lg bg-zinc-100 text-xl font-bold text-zinc-800 disabled:opacity-40 dark:bg-zinc-800 dark:text-zinc-100"
    >
      {children}
    </button>
  );
}


// =====================================================================
// 小さな部品
// =====================================================================
function Stepper({
  label,
  unit,
  value,
  onChange,
  step,
  inputMode,
  disabled,
}: {
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
  step: number;
  inputMode: "decimal" | "numeric";
  disabled?: boolean;
}) {
  const n = value.trim() === "" ? 0 : Number(value);
  const bump = (d: number) => {
    const base = Number.isFinite(n) ? n : 0;
    const next = Math.max(0, round2(base + d));
    onChange(String(next));
  };
  return (
    <div>
      <p className="text-sm text-zinc-600 dark:text-zinc-300">
        {label}
        {unit === "kg" && <span className="ml-1 text-xs text-zinc-400">（{round2(step)}kgずつ）</span>}
      </p>
      <div className="mt-1 flex items-center gap-2">
        <button type="button" onClick={() => bump(-step)} disabled={disabled} aria-label={`${label}を減らす`} className="min-h-14 min-w-14 rounded-xl bg-zinc-100 text-2xl font-bold text-zinc-800 disabled:opacity-50 dark:bg-zinc-800 dark:text-zinc-100">
          −
        </button>
        <label className="flex flex-1 items-baseline justify-center gap-1">
          <input
            value={value}
            onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
            inputMode={inputMode}
            disabled={disabled}
            aria-label={label}
            className="w-24 rounded-lg border border-zinc-300 bg-white py-2 text-center text-2xl font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50"
          />
          <span className="text-base text-zinc-600 dark:text-zinc-300">{unit}</span>
        </label>
        <button type="button" onClick={() => bump(step)} disabled={disabled} aria-label={`${label}を増やす`} className="min-h-14 min-w-14 rounded-xl bg-zinc-100 text-2xl font-bold text-zinc-800 disabled:opacity-50 dark:bg-zinc-800 dark:text-zinc-100">
          ＋
        </button>
      </div>
    </div>
  );
}

// =====================================================================
// 今日の記録：この回で保存した種目とセットを全部出す
// =====================================================================
export function SessionSummary({
  title,
  sets,
  exerciseMap,
  selectedId,
  onOpen,
}: {
  title: string;
  sets: WorkoutSet[];
  exerciseMap: Map<string, ExerciseItem>;
  selectedId?: string | null;
  onOpen?: (id: string) => void;
}) {
  const ids = [...new Set(sets.map((s) => s.exercise_id))];
  return (
    <section className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
      <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
        {title}
        <span className="ml-2 text-sm font-normal text-zinc-500">
          {ids.length}種目・{sets.length}セット
        </span>
      </h2>
      <ul className="mt-2 space-y-3">
        {ids.map((id) => {
          const ex = exerciseMap.get(id);
          const list = sets.filter((s) => s.exercise_id === id).sort(bySetNumber);
          return (
            <li
              key={id}
              className={`rounded-lg border p-2 ${id === selectedId ? "border-emerald-600" : "border-zinc-200 dark:border-zinc-700"}`}
            >
              <div className="flex items-center gap-2">
                <p className="flex-1 text-base font-bold text-zinc-900 dark:text-zinc-50">
                  {ex?.name ?? "（しまった種目）"}
                  {ex && <span className="ml-1 text-xs font-normal text-zinc-500">{EQUIPMENT_LABEL[ex.equipment]}</span>}
                </p>
                {onOpen && id !== selectedId && (
                  <button
                    type="button"
                    onClick={() => onOpen(id)}
                    className="min-h-11 shrink-0 rounded-lg border border-emerald-600 px-3 text-sm font-bold text-emerald-700 dark:text-emerald-400"
                  >
                    開く（直す・追加）
                  </button>
                )}
                {onOpen && id === selectedId && <span className="shrink-0 text-xs text-emerald-700 dark:text-emerald-400">いま開いている種目</span>}
              </div>
              <ol className="mt-1 space-y-0.5 text-sm text-zinc-700 dark:text-zinc-200">
                {list.map((s, i) => (
                  <li key={s.id}>
                    {i + 1}セット目：{setText(s)}
                    {s.is_unusual && <span className="ml-1 text-amber-600">いつもと違う</span>}
                  </li>
                ))}
              </ol>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function RirPicker({ value, onChange, disabled }: { value: number | null; onChange: (v: number | null) => void; disabled?: boolean }) {
  return (
    <div>
      <p className="text-sm text-zinc-600 dark:text-zinc-300">
        あと何回できそうだった？（0＝限界）<span className="ml-1 text-xs text-zinc-400">押さなければ「わからない」</span>
      </p>
      <div className="mt-1 grid grid-cols-5 gap-2">
        {RIR_CHOICES.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value === n}
            onClick={() => onChange(value === n ? null : n)}
            disabled={disabled}
            className={`min-h-12 rounded-lg text-base font-bold disabled:opacity-50 ${value === n ? "bg-emerald-600 text-white" : "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100"}`}
          >
            {n === 4 ? "4+" : n}
          </button>
        ))}
      </div>
    </div>
  );
}

function UnusualToggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={value}
      onClick={() => onChange(!value)}
      disabled={disabled}
      className={`min-h-12 w-full rounded-lg px-3 text-left text-base disabled:opacity-50 ${value ? "bg-amber-100 font-bold text-amber-900 dark:bg-amber-900 dark:text-amber-100" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"}`}
    >
      {value ? "☑" : "☐"} いつもと違う（体調・器具など）
    </button>
  );
}

// 失敗したときは、残りの行が画面に残るので、もう一度「保存する」を押せばよい
function SaveStatusLine({ status }: { status: SaveStatus }) {
  return (
    <div aria-live="polite" className="text-center text-sm">
      {status.kind === "saved" && (
        <div role="status" className="rounded-lg border-2 border-emerald-500 bg-emerald-50 p-3 text-left dark:border-emerald-600 dark:bg-emerald-950">
          <p className="text-base font-bold text-emerald-800 dark:text-emerald-200">{status.text}</p>
          <p className="mt-1 text-xs text-emerald-900 dark:text-emerald-100">上の「この回で記録したセット」に緑の印で入っています。</p>
        </div>
      )}
      {status.kind === "error" && (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-left text-red-700 dark:bg-red-950 dark:text-red-200">
          <p>{status.text}</p>
          <p className="mt-1 text-xs">もう一度「保存する」を押してください。</p>
        </div>
      )}
    </div>
  );
}

function EndTraining({ busy, onEnd }: { busy: boolean; onEnd: () => void }) {
  const [confirm, setConfirm] = useState(false);
  if (!confirm) {
    return (
      <button type="button" onClick={() => setConfirm(true)} className="min-h-12 w-full rounded-xl border border-zinc-300 text-base font-bold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200">
        トレーニングを終える
      </button>
    );
  }
  return (
    <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
      <p className="text-sm text-zinc-700 dark:text-zinc-200">トレーニングを終えますか？（間違えても、あとで再開できます）</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={onEnd} disabled={busy} className="min-h-12 rounded-lg bg-emerald-600 font-bold text-white disabled:opacity-50">
          {busy ? "処理中…" : "終える"}
        </button>
        <button type="button" onClick={() => setConfirm(false)} disabled={busy} className="min-h-12 rounded-lg border border-zinc-300 font-bold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200">
          まだ続ける
        </button>
      </div>
    </div>
  );
}

export function BigButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="min-h-14 w-full rounded-xl bg-emerald-600 px-4 text-base font-bold text-white disabled:opacity-50">
      {children}
    </button>
  );
}

export function Notice({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div role="status" className="flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-100">
      <p className="flex-1">{text}</p>
      <button type="button" onClick={onClose} aria-label="閉じる" className="min-h-11 min-w-11 text-lg">
        ×
      </button>
    </div>
  );
}

export function TopError({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
      {text}
    </p>
  );
}
