"use client";

// 初回設定の5つの質問（手順10）
// * 1画面に1問。押すとすぐ次の質問へ進む。「戻る」で前の質問へ
// * 自宅・両方を選んだ人だけに、ダンベルの質問を足す
// * 最後に答えの一覧を出し、「保存する」で保存。一覧の「直す」でその質問だけ直せる
// * もう答えがある人は、答えの一覧から始まる（前の答えが選ばれた状態）
// * 保存に失敗しても、選んだ答えは消さない
import Link from "next/link";
import { useState, useTransition } from "react";
import {
  DUMBBELL_CHOICES,
  EXPERIENCE_CHOICES,
  GOAL_CHOICES,
  LOCATION_CHOICES,
  MINUTES_CHOICES,
  WEEKLY_CHOICES,
  answerRows,
  checkAnswers,
  withLocation,
  type SettingsAnswers,
} from "@/lib/settings/types";
import { saveSettingsAction } from "./actions";

type Draft = Partial<Omit<SettingsAnswers, "homeDumbbells">> & { homeDumbbells?: boolean | null };
type Step = "goal" | "experience" | "sessionMinutes" | "weeklySessions" | "location" | "homeDumbbells";
type Screen = { kind: "question"; step: Step } | { kind: "confirm" } | { kind: "done"; saved: SettingsAnswers };

const QUESTIONS: Record<Step, { title: string; note?: string; choices: { value: unknown; label: string }[] }> = {
  goal: { title: "いちばんの目的は？", choices: GOAL_CHOICES },
  experience: { title: "筋トレの経験は？", choices: EXPERIENCE_CHOICES },
  sessionMinutes: { title: "1回のトレーニングの時間は？", note: "準備運動から最後の運動まで（着替えは入れません）。メニューは、この時間に収まるように作ります。", choices: MINUTES_CHOICES },
  weeklySessions: { title: "週に何回トレーニングしたい？", choices: WEEKLY_CHOICES },
  location: { title: "どこでトレーニングする？", choices: LOCATION_CHOICES },
  homeDumbbells: { title: "自宅にダンベルはありますか？", note: "ない場合は、自宅では自重の種目（器具なし）を使います。", choices: DUMBBELL_CHOICES },
};

// その人に聞く質問の順番（ダンベルは自宅・両方の人だけ）
function stepsFor(d: Draft): Step[] {
  const base: Step[] = ["goal", "experience", "sessionMinutes", "weeklySessions", "location"];
  return d.location && d.location !== "gym" ? [...base, "homeDumbbells"] : base;
}

function saveError(code: string): string {
  switch (code) {
    case "not_logged_in":
      return "ログインが切れました。もう一度ログインしてください。";
    case "save_failed":
      return "保存できませんでした。電波のよい所で、もう一度押してください。";
    default:
      return "答えていない質問があります。一覧の「直す」から選んでください。";
  }
}

export function SetupApp({ initial }: { initial: SettingsAnswers | null }) {
  const [draft, setDraft] = useState<Draft>(initial ?? {});
  const [screen, setScreen] = useState<Screen>(initial ? { kind: "confirm" } : { kind: "question", step: "goal" });
  // 一覧の「直す」から来たときは、答えたら一覧へ戻る
  const [fromConfirm, setFromConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function choose(step: Step, value: unknown) {
    const next: Draft =
      step === "location"
        ? { ...draft, location: value as SettingsAnswers["location"], homeDumbbells: withLocation(draft.homeDumbbells ?? null, value as SettingsAnswers["location"]) }
        : { ...draft, [step]: value };
    setDraft(next);
    setError(null);
    const steps = stepsFor(next);
    const i = steps.indexOf(step);
    // 場所を自宅・両方にして、ダンベルがまだなら、一覧へ戻る前にダンベルを聞く
    const needDumbbells = step === "location" && next.location !== "gym" && typeof next.homeDumbbells !== "boolean";
    if (fromConfirm && !needDumbbells) {
      setFromConfirm(false);
      setScreen({ kind: "confirm" });
    } else if (i + 1 < steps.length) {
      setScreen({ kind: "question", step: steps[i + 1] });
    } else {
      setFromConfirm(false);
      setScreen({ kind: "confirm" });
    }
  }

  function back(step: Step) {
    setError(null);
    if (fromConfirm) {
      setFromConfirm(false);
      setScreen({ kind: "confirm" });
      return;
    }
    const steps = stepsFor(draft);
    const i = steps.indexOf(step);
    if (i > 0) setScreen({ kind: "question", step: steps[i - 1] });
  }

  function save() {
    const checked = checkAnswers(draft);
    if (!checked.ok) {
      setError(saveError(checked.code));
      return;
    }
    setError(null);
    startTransition(async () => {
      const r = await saveSettingsAction(checked.data);
      if (r.ok) setScreen({ kind: "done", saved: r.data });
      else setError(saveError(r.code));
    });
  }

  if (screen.kind === "done") {
    return (
      <div className="mt-4 space-y-5">
        <div role="status" className="rounded-xl border-2 border-emerald-500 bg-emerald-50 p-4 text-center dark:bg-emerald-950">
          <p className="text-lg font-bold text-emerald-800 dark:text-emerald-200">✓ 設定を保存しました</p>
          <p className="mt-1 text-sm text-emerald-900 dark:text-emerald-100">あとから、ホームの「設定」でいつでも直せます。</p>
        </div>
        <AnswerList answers={screen.saved} />
        <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-300">
          この答えと筋トレの記録をもとに、次のジムの日とメニューを提案します。
        </p>
        <Link href="/" className="flex min-h-12 items-center justify-center rounded-xl bg-emerald-600 px-4 font-bold text-white hover:bg-emerald-700">
          ホームへ
        </Link>
      </div>
    );
  }

  if (screen.kind === "confirm") {
    const complete = checkAnswers(draft);
    const rows = complete.ok ? answerRows(complete.data) : [];
    const steps = stepsFor(draft);
    return (
      <div className="mt-4 space-y-5">
        <h1 className="text-xl font-bold text-zinc-800 dark:text-zinc-100">答えの確認</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">直したい質問は「直す」を押してください。</p>
        <ul className="divide-y divide-zinc-200 rounded-xl bg-white shadow-sm dark:divide-zinc-800 dark:bg-zinc-900">
          {steps.map((step, i) => (
            <li key={step} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="text-xs text-zinc-500">{rows[i]?.question ?? QUESTIONS[step].title}</p>
                <p className="font-bold text-zinc-800 dark:text-zinc-100">{rows[i]?.answer ?? "（まだ答えていません）"}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFromConfirm(true);
                  setError(null);
                  setScreen({ kind: "question", step });
                }}
                className="min-h-10 shrink-0 rounded-lg border border-emerald-600 px-3 text-sm font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-zinc-800"
              >
                ✎ 直す
              </button>
            </li>
          ))}
        </ul>
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={save}
          disabled={pending}
          className="flex min-h-14 w-full items-center justify-center rounded-xl bg-emerald-600 px-4 text-lg font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {pending ? "保存中…" : "保存する"}
        </button>
        <Link href="/" className="block text-center text-sm text-zinc-500 underline">
          保存しないでホームへ
        </Link>
      </div>
    );
  }

  const step = screen.step;
  const q = QUESTIONS[step];
  const steps = stepsFor(draft);
  const number = steps.indexOf(step) + 1;
  const current = draft[step];
  return (
    <div className="mt-4 space-y-5">
      {step === "goal" && !initial && !fromConfirm && (
        <p className="rounded-lg bg-emerald-50 p-3 text-sm leading-6 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          あなたに合うメニューを出すために、5つの質問に答えてください。押して選ぶだけです。
        </p>
      )}
      <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
        {number} / {steps.length}
        {step === "homeDumbbells" && "（追加の質問）"}
      </p>
      <div className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800" aria-hidden>
        <div className="h-full bg-emerald-500" style={{ width: `${(number / steps.length) * 100}%` }} />
      </div>
      <h1 className="text-xl font-bold text-zinc-800 dark:text-zinc-100">{q.title}</h1>
      {q.note && <p className="text-sm text-zinc-600 dark:text-zinc-300">{q.note}</p>}
      <div className="flex flex-col gap-3">
        {q.choices.map((c) => {
          const selected = current === c.value;
          return (
            <button
              key={String(c.value)}
              type="button"
              aria-pressed={selected}
              onClick={() => choose(step, c.value)}
              className={`min-h-14 rounded-xl border-2 px-4 text-left text-base font-bold ${
                selected
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-zinc-300 bg-white text-zinc-800 hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              }`}
            >
              {selected && "✓ "}
              {c.label}
            </button>
          );
        })}
      </div>
      {(number > 1 || fromConfirm) && (
        <button
          type="button"
          onClick={() => back(step)}
          className="min-h-12 w-full rounded-xl border border-zinc-300 px-4 text-sm font-bold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          {fromConfirm ? "← 確認の画面へ戻る" : "← 前の質問へ"}
        </button>
      )}
    </div>
  );
}

function AnswerList({ answers }: { answers: SettingsAnswers }) {
  return (
    <ul className="divide-y divide-zinc-200 rounded-xl bg-white shadow-sm dark:divide-zinc-800 dark:bg-zinc-900">
      {answerRows(answers).map((r) => (
        <li key={r.question} className="flex justify-between gap-3 px-4 py-3">
          <span className="text-sm text-zinc-500">{r.question}</span>
          <span className="font-bold text-zinc-800 dark:text-zinc-100">{r.answer}</span>
        </li>
      ))}
    </ul>
  );
}
