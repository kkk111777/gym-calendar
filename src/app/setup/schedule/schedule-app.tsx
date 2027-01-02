"use client";
// 行ける曜日・時間帯・分け方を選ぶ画面（手順3-5-①）。「保存する」を押すまで変わらない
import Link from "next/link";
import { useState, useTransition } from "react";
import {
  DAY_CHOICES,
  DEFAULT_SCHEDULE,
  FROM_CHOICES,
  PRIORITY_CHOICES,
  SPLIT_CHOICES,
  TO_CHOICES,
  checkSchedule,
  clockText,
  isWeekend,
  scheduleText,
  scheduleWarnings,
  type GymSchedule,
  type TimeWindow,
} from "@/lib/settings/schedule";
import { saveScheduleAction } from "./actions";

const ERROR: Record<string, string> = {
  no_days: "行ける曜日を1つ以上選んでください。",
  bad_weekday: "平日の時間は、終わりを始まりより1時間以上あとにしてください。",
  bad_weekend: "土日の時間は、終わりを始まりより1時間以上あとにしてください。",
  not_logged_in: "ログインが切れました。もう一度ログインしてください。",
};
const errorText = (code: string) => ERROR[code] ?? "保存できませんでした。電波のよい所で、もう一度押してください。";

const CARD = "space-y-3 rounded-2xl bg-white p-4 shadow-sm dark:bg-zinc-900";
const TITLE = "text-base font-bold text-zinc-900 dark:text-zinc-50";
const SUB = "text-xs leading-5 text-zinc-600 dark:text-zinc-300";
const choice = (on: boolean) =>
  on
    ? "border-emerald-600 bg-emerald-600 text-white"
    : "border-zinc-300 bg-white text-zinc-800 hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";

export function ScheduleApp({ initial, sessionMinutes }: { initial: GymSchedule | null; sessionMinutes: number }) {
  const [form, setForm] = useState<GymSchedule>(initial ?? DEFAULT_SCHEDULE);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<GymSchedule | null>(null);
  const [stored, setStored] = useState(false); // この画面で一度でも保存したか
  const [pending, startTransition] = useTransition();

  const change = (next: Partial<GymSchedule>) => {
    setForm((f) => ({ ...f, ...next }));
    setError(null);
    setSaved(null);
  };
  const toggle = (day: number) => change({ days: form.days.includes(day) ? form.days.filter((d) => d !== day) : [...form.days, day] });

  function save() {
    const checked = checkSchedule(form);
    if (!checked.ok) {
      setError(errorText(checked.code));
      return;
    }
    startTransition(async () => {
      try {
        const r = await saveScheduleAction(checked.data);
        if (r.ok) {
          setSaved(r.data);
          setStored(true);
        } else setError(errorText(r.code));
      } catch {
        setError(errorText("save_failed"));
      }
    });
  }

  const warnings = scheduleWarnings(form, sessionMinutes);
  return (
    <div className="mt-4 space-y-4">
      <p className={SUB}>次のジムの候補は、ここで選んだ曜日と時間の中から探します。{!initial && !stored && "今は、はじめの設定（毎日行ける）で探しています。"}</p>

      <section className={CARD}>
        <h2 className={TITLE}>行ける曜日</h2>
        <div className="grid grid-cols-7 gap-1">
          {DAY_CHOICES.map((d) => {
            const on = form.days.includes(d.value);
            return (
              <button key={d.value} type="button" aria-pressed={on} aria-label={`${d.label}曜日`} disabled={pending} onClick={() => toggle(d.value)} className={`min-h-12 rounded-lg border-2 text-base font-bold ${choice(on)}`}>
                {d.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className={CARD}>
        <h2 className={TITLE}>行ける時間</h2>
        {form.days.some((d) => !isWeekend(d)) && <WindowRow label="平日" value={form.weekday} disabled={pending} onChange={(weekday) => change({ weekday })} />}
        {form.days.some(isWeekend) && <WindowRow label="土日" value={form.weekend} disabled={pending} onChange={(weekend) => change({ weekend })} />}
        <p className={SUB}>この時間の中で、始めて終わるように探します（今の設定は1回{sessionMinutes}分。着替えは入れません）。祝日は、曜日どおりに扱います。</p>
        {warnings.map((w) => (
          <p key={w} className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            ⚠ {w}
          </p>
        ))}
      </section>

      <section className={CARD}>
        <h2 className={TITLE}>メニューの分け方</h2>
        {SPLIT_CHOICES.map((s) => (
          <button key={s.value} type="button" aria-pressed={form.split === s.value} disabled={pending} onClick={() => change({ split: s.value })} className={`block min-h-14 w-full rounded-xl border-2 px-4 py-2 text-left ${choice(form.split === s.value)}`}>
            <span className="block text-base font-bold">
              {form.split === s.value && "✓ "}
              {s.label}
            </span>
            <span className="block text-xs">{s.note}</span>
          </button>
        ))}
      </section>

      <section className={CARD}>
        <h2 className={TITLE}>優先して鍛えたい部位</h2>
        <p className={SUB}>時間が足りない日に、この部位の種目を先に残します。ほかの部位も、毎回できるだけ入れます。</p>
        {PRIORITY_CHOICES.map((p) => (
          <button key={p.label} type="button" aria-pressed={form.priority === p.value} disabled={pending} onClick={() => change({ priority: p.value })} className={`flex min-h-12 w-full items-center gap-2 rounded-xl border-2 px-4 py-2 text-left ${choice(form.priority === p.value)}`}>
            <span className="text-base font-bold">
              {form.priority === p.value && "✓ "}
              {p.label}
            </span>
            <span className="text-xs">{p.note}</span>
          </button>
        ))}
      </section>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}
      {saved && (
        <div role="status" className="rounded-xl border-2 border-emerald-500 bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          <p className="text-base font-bold">✓ 保存しました</p>
          <p className="mt-1">{scheduleText(saved)}</p>
          <p className="mt-1">もうカレンダーに登録した予定は変わりません。</p>
        </div>
      )}
      <button type="button" onClick={save} disabled={pending} className="min-h-14 w-full rounded-xl bg-emerald-600 px-4 text-lg font-bold text-white hover:bg-emerald-700 disabled:opacity-60">
        {pending ? "保存中…" : "保存する"}
      </button>
      <Link href="/proposal" className="flex min-h-12 items-center justify-center rounded-xl border-2 border-emerald-600 px-4 font-bold text-emerald-800 dark:text-emerald-300">
        次のジムの提案を見る
      </Link>
      <button type="button" disabled={pending} onClick={() => change(DEFAULT_SCHEDULE)} className="min-h-11 w-full text-sm font-bold text-zinc-600 underline dark:text-zinc-300">
        はじめの設定に戻す（保存するまで変わりません）
      </button>
    </div>
  );
}

function WindowRow({ label, value, disabled, onChange }: { label: string; value: TimeWindow; disabled: boolean; onChange: (w: TimeWindow) => void }) {
  const cls = "min-h-12 min-w-0 flex-1 rounded-lg border border-zinc-400 bg-white px-2 text-base font-bold text-zinc-900 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-50";
  return (
    <div className="flex items-center gap-2 text-zinc-800 dark:text-zinc-100">
      <span className="w-10 shrink-0 text-sm font-bold">{label}</span>
      <select aria-label={`${label}の始まり`} value={value.from} disabled={disabled} onChange={(e) => onChange({ ...value, from: Number(e.target.value) })} className={cls}>
        {FROM_CHOICES.map((m) => (
          <option key={m} value={m}>
            {clockText(m)}
          </option>
        ))}
      </select>
      <span>〜</span>
      <select aria-label={`${label}の終わり`} value={value.to} disabled={disabled} onChange={(e) => onChange({ ...value, to: Number(e.target.value) })} className={cls}>
        {TO_CHOICES.map((m) => (
          <option key={m} value={m}>
            {clockText(m)}
          </option>
        ))}
      </select>
    </div>
  );
}
