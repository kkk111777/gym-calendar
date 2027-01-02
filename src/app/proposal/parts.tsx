// 提案の画面と、登録したメニューの画面で共通の部品
import type { ReactNode } from "react";
import type { TimeSummary } from "@/lib/menu/time";

export const SUB = "text-xs leading-5 text-zinc-600 dark:text-zinc-300";

export function Card({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-50">{title}</h2>
        {right}
      </div>
      <div className="mt-2 space-y-2 text-sm text-zinc-800 dark:text-zinc-100">{children}</div>
    </section>
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold whitespace-nowrap text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100">
      {children}
    </span>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return <div className="rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-900 dark:bg-amber-950 dark:text-amber-100">{children}</div>;
}

/** 推定の時間（手順3-5-②）。limit に収まらないときは、黄色で知らせる */
export function TimeBox({ time, over }: { time: TimeSummary; over?: ReactNode }) {
  const parts = [`準備運動${time.warmUp}分`, `筋トレ${time.lift}分`, ...(time.cardio ? [`有酸素${time.cardio}分（移動も入れて）`] : [])];
  return (
    <div className={`rounded-xl p-3 ${time.over ? "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100" : "bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"}`}>
      <p className="text-base font-bold">⏱ 約{time.total}分（推定）</p>
      <p className="text-xs leading-5">{parts.join("・")}</p>
      {time.over ? (
        <div className="mt-1 text-sm font-bold">
          使える{time.limit}分を、約{time.over}分超えます。{over}
        </div>
      ) : (
        <p className="text-xs leading-5">
          使える時間は{time.limit}分。{time.spare > 0 ? `混雑などの予備を${time.spare}分見ています。` : "予備の時間がないので、混んでいると超えるかもしれません。"}
        </p>
      )}
    </div>
  );
}

export function Why({ reasons }: { reasons: string[] }) {
  return (
    <details className="mt-1">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-bold text-emerald-700 dark:text-emerald-400">なぜ？</summary>
      <div className="space-y-1">
        {reasons.map((r, i) => (
          <p key={i} className={SUB}>
            {r}
          </p>
        ))}
      </div>
    </details>
  );
}

export function Footnotes({ references }: { references: { no: number; title: string; url: string | null }[] }) {
  return (
    <div className={`space-y-2 px-1 ${SUB}`}>
      <p>痛みや体調不良がある日は無理しないでください。</p>
      <p>〔研究〕＝研究でわかっていること、〔指針〕＝運動の専門団体のおすすめ、〔目安〕＝このアプリが決めた数字。[ ]の数字は参考文献の番号です。</p>
      {references.length > 0 && (
        <details>
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-bold">参考文献（{references.length}件）</summary>
          <ul className="space-y-1">
            {references.map((r) => (
              <li key={r.no}>
                [{r.no}]{" "}
                {r.url ? (
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="underline">
                    {r.title}
                  </a>
                ) : (
                  r.title
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
