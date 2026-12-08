"use client";

// 体調の入力欄（体調の画面・筋トレを終えた画面・過去の記録の画面で共通に使う）
//
// 決まり（手順9-4、2026-12-09 本人承認）
// * 昨夜の睡眠（0.5時間きざみ）・疲労感1〜5・筋肉痛1〜5。1つ入っていれば保存できる
// * 睡眠の欄には前回の値を最初から入れておく（保存を押したときだけ記録される）
// * もう記録がある日（トレーニング）に新しく保存しようとしたら、上書きする前に聞く
// * 保存に失敗しても、入れた値は消さない
import { useState, useTransition } from "react";
import {
  LEVEL_LABEL,
  SLEEP_MAX,
  SLEEP_MIN,
  type ConditionLog,
  type ConditionValues,
  type SaveTarget,
} from "@/lib/condition/data";
import { saveConditionAction } from "./actions";

const DEFAULT_SLEEP = 7;

export function sleepText(h: number) {
  return `${Number.isInteger(h) ? h : h.toFixed(1)}時間`;
}

// 「睡眠 7時間・疲労感 3（ふつう）・筋肉痛 —」
export function conditionText(v: ConditionValues) {
  const lv = (n: number | null) => (n === null ? "—" : `${n}（${LEVEL_LABEL[n]}）`);
  return `睡眠 ${v.sleepHours === null ? "—" : sleepText(v.sleepHours)}・疲労感 ${lv(v.fatigue)}・筋肉痛 ${lv(v.soreness)}`;
}

// 「12月9日（水）」。今年でなければ年もつける
export function dateLabel(date: string, today: string) {
  const [y, m, d] = date.split("-").map(Number);
  const week = "日月火水木金土"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${date.slice(0, 4) === today.slice(0, 4) ? "" : `${y}年`}${m}月${d}日（${week}）`;
}

export function conditionError(code: string): string {
  switch (code) {
    case "empty_condition":
      return "睡眠・疲労感・筋肉痛のどれか1つを入れてください。";
    case "bad_sleep":
      return "睡眠は0〜24時間、0.5時間きざみで入れてください。";
    case "future_date":
      return "未来の日付には記録できません。";
    case "bad_date":
      return "日付を見直してください。";
    case "session_open":
      return "このトレーニングはまだ終えていません。終えてから入れてください。";
    case "session_not_found":
      return "トレーニングの記録が見つかりませんでした（消された可能性があります）。";
    case "not_logged_in":
      return "ログインが切れました。もう一度ログインしてください。";
    case "bad_input":
      return "入れた値を見直してください。";
    default:
      return "保存できませんでした。電波のよい所で、もう一度押してください。";
  }
}

export function ConditionForm({
  title,
  target,
  existing,
  defaultSleep,
  existsNotice,
  onSaved,
  onCancel,
}: {
  title: string;
  target: SaveTarget;
  existing: ConditionLog | null; // もうある記録（あれば、その値で始めて、保存は上書き）
  defaultSleep: number | null; // 前回の睡眠
  existsNotice?: string; // もうある記録を直すときに出す説明
  onSaved: (log: ConditionLog) => void;
  onCancel?: () => void;
}) {
  const [current, setCurrent] = useState<ConditionLog | null>(existing);
  const [sleep, setSleep] = useState<number | null>(existing ? existing.sleepHours : (defaultSleep ?? DEFAULT_SLEEP));
  const [fatigue, setFatigue] = useState<number | null>(existing?.fatigue ?? null);
  const [soreness, setSoreness] = useState<number | null>(existing?.soreness ?? null);
  const [askOverwrite, setAskOverwrite] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const values: ConditionValues = { sleepHours: sleep, fatigue, soreness };
  const empty = sleep === null && fatigue === null && soreness === null;

  function bumpSleep(d: number) {
    setMessage(null);
    const base = sleep ?? defaultSleep ?? DEFAULT_SLEEP;
    setSleep(Math.min(SLEEP_MAX, Math.max(SLEEP_MIN, base + d)));
  }

  function save(overwrite: boolean) {
    setMessage(null);
    if (empty) return setMessage({ ok: false, text: conditionError("empty_condition") });
    startTransition(async () => {
      try {
        const r = await saveConditionAction(target, values, overwrite);
        if (!r.ok) {
          if (r.code === "already_exists") {
            setAskOverwrite(true);
            return;
          }
          setMessage({ ok: false, text: conditionError(r.code) }); // 入力は残す
          return;
        }
        const wasEdit = current !== null || overwrite;
        setCurrent(r.data);
        setAskOverwrite(false);
        setMessage({ ok: true, text: `✓ ${wasEdit ? "上書き" : "保存"}しました：${conditionText(r.data)}` });
        onSaved(r.data);
      } catch {
        setMessage({ ok: false, text: conditionError("failed") });
      }
    });
  }

  return (
    <section className="rounded-xl bg-white p-4 text-left shadow-sm dark:bg-zinc-900">
      <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-50">{title}</h2>
      {current && existsNotice && (
        <p className="mt-2 rounded bg-sky-50 p-2 text-xs text-sky-900 dark:bg-sky-950 dark:text-sky-100">{existsNotice}</p>
      )}

      {/* 睡眠 */}
      <p className="mt-3 text-sm font-bold">昨夜の睡眠</p>
      {sleep === null ? (
        <div className="mt-1 flex items-center gap-3">
          <span className="text-sm text-zinc-500">入れない</span>
          <button
            type="button"
            onClick={() => setSleep(defaultSleep ?? DEFAULT_SLEEP)}
            className="min-h-11 rounded-lg border border-emerald-600 px-3 text-sm font-bold text-emerald-700 dark:text-emerald-400"
          >
            睡眠を入れる
          </button>
        </div>
      ) : (
        <>
          <div className="mt-1 flex items-center gap-2">
            <button
              type="button"
              onClick={() => bumpSleep(-0.5)}
              disabled={sleep <= SLEEP_MIN}
              className="min-h-12 min-w-12 rounded-lg border border-zinc-300 text-xl font-bold disabled:opacity-40 dark:border-zinc-700"
              aria-label="30分減らす"
            >
              −
            </button>
            <p className="min-h-12 flex-1 rounded-lg border border-zinc-300 py-2 text-center text-xl font-bold tabular-nums dark:border-zinc-700" aria-live="polite">
              {sleepText(sleep)}
            </p>
            <button
              type="button"
              onClick={() => bumpSleep(0.5)}
              disabled={sleep >= SLEEP_MAX}
              className="min-h-12 min-w-12 rounded-lg border border-zinc-300 text-xl font-bold disabled:opacity-40 dark:border-zinc-700"
              aria-label="30分増やす"
            >
              ＋
            </button>
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-zinc-500">
            <span>{!current && defaultSleep !== null ? `前回の値（${sleepText(defaultSleep)}）を入れています` : "0.5時間きざみ"}</span>
            <button type="button" onClick={() => setSleep(null)} className="min-h-9 font-bold text-zinc-600 underline dark:text-zinc-300">
              睡眠は入れない
            </button>
          </div>
        </>
      )}

      <LevelPicker label="疲労感" value={fatigue} onChange={(v) => { setMessage(null); setFatigue(v); }} />
      <LevelPicker label="筋肉痛" value={soreness} onChange={(v) => { setMessage(null); setSoreness(v); }} />
      <p className="mt-1 text-xs text-zinc-500">同じボタンをもう一度押すと、選ばない状態に戻ります。言葉は目安です。</p>

      {askOverwrite ? (
        <div role="alert" className="mt-4 rounded-lg border-2 border-amber-500 bg-amber-50 p-3 dark:bg-amber-950">
          <p className="text-sm font-bold text-amber-900 dark:text-amber-100">
            {target.kind === "day_before" ? "この日の前日チェックは、もう記録があります。" : "このトレーニングの体調は、もう記録があります。"}
            いま入れた値で上書きしますか？
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => save(true)}
              disabled={pending}
              className="min-h-12 rounded-lg bg-amber-600 font-bold text-white disabled:opacity-50"
            >
              {pending ? "保存中…" : "上書きする"}
            </button>
            <button
              type="button"
              onClick={() => setAskOverwrite(false)}
              disabled={pending}
              className="min-h-12 rounded-lg border border-zinc-300 font-bold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
            >
              やめる
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => save(current !== null)}
            disabled={pending || empty}
            className="min-h-14 flex-1 rounded-xl bg-emerald-600 text-lg font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending ? "保存中…" : current ? "上書きして保存する" : "保存する"}
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={pending}
              className="min-h-14 rounded-xl border border-zinc-300 px-4 font-bold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
            >
              閉じる
            </button>
          )}
        </div>
      )}
      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={`mt-3 rounded-lg p-3 text-sm ${
            message.ok
              ? "border-2 border-emerald-500 bg-emerald-50 font-bold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
              : "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-200"
          }`}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}

function LevelPicker({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <fieldset className="mt-4">
      <legend className="text-sm font-bold">
        {label}
        <span className="ml-2 text-xs font-normal text-zinc-500">{value === null ? "入れない" : `${value}（${LEVEL_LABEL[value]}）`}</span>
      </legend>
      <div className="mt-1 grid grid-cols-5 gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value === n}
            aria-label={`${label} ${n}（${LEVEL_LABEL[n]}）`}
            onClick={() => onChange(value === n ? null : n)}
            className={`flex min-h-14 flex-col items-center justify-center rounded-lg px-0.5 ${
              value === n ? "bg-emerald-600 text-white" : "border border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
            }`}
          >
            <span className="text-lg font-bold leading-none">{n}</span>
            <span className="mt-1 text-[10px] leading-tight">{LEVEL_LABEL[n]}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
