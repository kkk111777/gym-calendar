"use client";

// 体調の画面：前日チェックを入れる・これまでの体調を見る・直す・消す（手順9-4）
//
// 決まり
// * 前日チェックは1日1つ。もう記録がある日を選ぶと、その値が入って「上書き」になる（先に知らせる）
// * 次のジムの予定（カレンダー）とつなぐのはフェーズ2以降。いまはいつでも入れられる
// * 一覧は新しい日から。ジムの後の記録は、トレーニングの日で並べる
// * 消す前に確認する
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { KIND_LABEL, type ConditionLog } from "@/lib/condition/data";
import { toLocalInputs } from "@/lib/records/time";
import { deleteConditionAction } from "./actions";
import { ConditionForm, conditionText, dateLabel } from "./condition-form";

const PAGE = 30;

// 一覧に出す日付（前日チェック＝その日、ジムの後＝トレーニングを始めた日）
function displayDate(log: ConditionLog, tz: string) {
  if (log.logDate) return log.logDate;
  return toLocalInputs(log.sessionStartedAt ?? log.loggedAt, tz).date;
}

export function ConditionApp({
  initialLogs,
  lastSleep,
  today,
  timezone,
}: {
  initialLogs: ConditionLog[];
  lastSleep: number | null;
  today: string;
  timezone: string;
}) {
  const [logs, setLogs] = useState(initialLogs);
  const [date, setDate] = useState(today);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  // 上の入力欄を作り直す印（一覧で同じ日の前日チェックを直した・消したとき）
  const [formVersion, setFormVersion] = useState(0);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const sorted = useMemo(
    () =>
      logs
        .map((l) => ({ log: l, date: displayDate(l, timezone) }))
        .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.log.loggedAt < b.log.loggedAt ? 1 : -1)),
    [logs, timezone],
  );

  // 前回の睡眠（入力欄の初めの値。保存はしない）
  const prevSleep = useMemo(() => {
    const hit = [...logs].sort((a, b) => (a.loggedAt < b.loggedAt ? 1 : -1)).find((l) => l.sleepHours !== null);
    return hit ? hit.sleepHours : lastSleep;
  }, [logs, lastSleep]);

  const dayLog = logs.find((l) => l.kind === "day_before" && l.logDate === date) ?? null;
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today && date >= "2000-01-01";

  function upsert(saved: ConditionLog) {
    setLogs((cur) => [saved, ...cur.filter((l) => l.id !== saved.id)]);
  }

  function remove(log: ConditionLog, label: string) {
    if (!window.confirm(`${label}の${KIND_LABEL[log.kind]}（${conditionText(log)}）を消します。よろしいですか？`)) return;
    setMessage(null);
    startTransition(async () => {
      try {
        const r = await deleteConditionAction(log.id);
        if (!r.ok) return setMessage({ ok: false, text: "消せませんでした。電波のよい所で、もう一度押してください。" });
        setLogs((cur) => cur.filter((l) => l.id !== log.id));
        if (editingId === log.id) setEditingId(null);
        if (log.kind === "day_before" && log.logDate === date) setFormVersion((v) => v + 1);
        setMessage({ ok: true, text: `✓ ${label}の${KIND_LABEL[log.kind]}を消しました` });
      } catch {
        setMessage({ ok: false, text: "消せませんでした。電波のよい所で、もう一度押してください。" });
      }
    });
  }

  return (
    <div className="space-y-4">
      {/* ---- 前日チェック ---- */}
      <div className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="cdate" className="text-sm font-bold">
            記録する日
          </label>
          <input
            id="cdate"
            type="date"
            value={date}
            max={today}
            min="2000-01-01"
            onChange={(e) => setDate(e.target.value)}
            className="min-h-11 rounded-lg border border-zinc-300 px-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
          />
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          次のジムの前の日に、いまの体調を入れます。1日1つです。（予定とのつながりは、カレンダーができてから）
        </p>
      </div>
      {validDate ? (
        <ConditionForm
          key={`${date}:${formVersion}`}
          title={`前日チェック：${dateLabel(date, today)}${date === today ? "（今日）" : ""}`}
          target={{ kind: "day_before", logDate: date }}
          existing={dayLog}
          defaultSleep={prevSleep}
          existsNotice="この日の前日チェックはもう記録があります（いまの値を入れています）。保存すると上書きします。"
          onSaved={upsert}
        />
      ) : (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
          今日までの日付を選んでください。
        </p>
      )}

      {/* ---- これまでの体調 ---- */}
      <h2 className="pt-2 text-base font-bold">これまでの体調（{logs.length}件）</h2>
      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={`rounded-lg p-3 text-sm ${
            message.ok
              ? "border-2 border-emerald-500 bg-emerald-50 font-bold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
              : "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-200"
          }`}
        >
          {message.text}
        </p>
      )}
      {logs.length === 0 ? (
        <p className="rounded-xl bg-white p-4 text-sm text-zinc-500 shadow-sm dark:bg-zinc-900">
          まだ記録がありません。上の前日チェックか、筋トレを終えたあとの画面から入れられます。
        </p>
      ) : (
        <ul className="space-y-2">
          {sorted.slice(0, shown).map(({ log, date: d }) => {
            const label = dateLabel(d, today);
            const editable = log.kind === "day_before" || log.sessionId !== null;
            if (editingId === log.id && editable) {
              return (
                <li key={log.id}>
                  <ConditionForm
                    title={`${label}の${KIND_LABEL[log.kind]}を直す`}
                    target={
                      log.kind === "day_before"
                        ? { kind: "day_before", logDate: log.logDate ?? d }
                        : { kind: "post_workout", sessionId: log.sessionId ?? "" }
                    }
                    existing={log}
                    defaultSleep={prevSleep}
                    onSaved={(saved) => {
                      upsert(saved);
                      if (saved.kind === "day_before" && saved.logDate === date) setFormVersion((v) => v + 1);
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                </li>
              );
            }
            return (
              <li key={log.id} className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-bold text-zinc-900 dark:text-zinc-50">{label}</p>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                      log.kind === "day_before"
                        ? "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-100"
                        : "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
                    }`}
                  >
                    {KIND_LABEL[log.kind]}
                  </span>
                </div>
                <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-200">{conditionText(log)}</p>
                {log.kind === "post_workout" &&
                  (log.sessionId ? (
                    <Link href={`/history/${log.sessionId}`} className="mt-1 inline-flex min-h-9 items-center text-xs font-bold text-emerald-700 underline dark:text-emerald-400">
                      このトレーニングを見る
                    </Link>
                  ) : (
                    <p className="mt-1 text-xs text-zinc-500">（トレーニングの記録は消されています。この体調は直せませんが、消すことはできます）</p>
                  ))}
                <div className="mt-2 flex gap-2">
                  {editable && (
                    <button
                      type="button"
                      onClick={() => {
                        setMessage(null);
                        setEditingId(log.id);
                      }}
                      disabled={pending}
                      className="min-h-11 rounded-lg border border-zinc-400 px-3 text-sm font-bold text-zinc-800 disabled:opacity-50 dark:border-zinc-500 dark:text-zinc-100"
                    >
                      ✎ 直す
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(log, label)}
                    disabled={pending}
                    className="min-h-11 rounded-lg border border-red-300 px-3 text-sm font-bold text-red-700 disabled:opacity-50 dark:border-red-800 dark:text-red-300"
                  >
                    🗑 消す
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {sorted.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="min-h-12 w-full rounded-xl border border-zinc-300 font-bold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
        >
          もっと見る（あと{sorted.length - shown}件）
        </button>
      )}

      <p className="text-xs text-zinc-500">
        疲労感・筋肉痛の言葉は目安です。体調から次のメニューを調整する機能は、これから作ります。
      </p>
      <div className="flex gap-3 text-sm">
        <Link href="/" className="font-bold text-emerald-700 underline dark:text-emerald-400">
          ホームへ
        </Link>
        <Link href="/record" className="font-bold text-emerald-700 underline dark:text-emerald-400">
          筋トレの記録へ
        </Link>
      </div>
    </div>
  );
}
