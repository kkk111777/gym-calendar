"use client";
// 提案を見る画面（手順3-4-①）。候補を選ぶと、その日時のメニューと回復に切りかわる。登録は手順3-4-②で足す
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { ProposalView } from "@/lib/menu/view";

const SUB = "text-xs leading-5 text-zinc-600 dark:text-zinc-300";

function Card({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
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

function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold whitespace-nowrap text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100">
      {children}
    </span>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-900 dark:bg-amber-950 dark:text-amber-100">{children}</p>;
}

function Why({ reasons }: { reasons: string[] }) {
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

export function ProposalApp({ view }: { view: ProposalView }) {
  const first = view.empty ? undefined : (view.candidates.find((c) => c.recommended) ?? view.candidates[0]);
  const [chosen, setChosen] = useState(first?.key);

  if (view.empty) {
    return (
      <div className="mt-4 space-y-4">
        <Notice>{view.message}</Notice>
        <Link href="/record" className="flex min-h-14 items-center justify-center rounded-xl bg-emerald-600 px-4 text-lg font-bold text-white hover:bg-emerald-700">
          筋トレを記録する
        </Link>
      </div>
    );
  }

  // 画面を読み直して候補が変わったときは、おすすめに戻す
  const cur = view.candidates.find((c) => c.key === chosen) ?? first;
  const { plan, recovery } = cur ?? view.fallback;

  return (
    <div className="mt-4 space-y-4">
      {view.notices.map((n) => (
        <Notice key={n}>{n}</Notice>
      ))}

      <Card title={`前回やった内容（${view.last.label}）`}>
        <ul className="space-y-1">
          {view.last.exercises.map((e, i) => (
            <li key={i}>
              <span className="font-bold">{e.name}</span>　{e.text} {e.unusual && <Tag>いつもと違う</Tag>}
            </li>
          ))}
        </ul>
        <p className={SUB}>この記録と1週間のセット数をもとに、下で次回のメニューを考えています。</p>
      </Card>

      <Card title="体の状態（推定）" right={<Tag>{view.ready.label}</Tag>}>
        <ul className="space-y-1">
          {view.ready.reasons.map((r, i) => (
            <li key={i} className={SUB}>
              {r}
            </li>
          ))}
        </ul>
        <Link href="/condition" className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-700 underline dark:text-emerald-400">
          前日チェックをする →
        </Link>
      </Card>

      <Card title="1. いつ行く？">
        <p className={SUB}>回復の目安（推定）は {view.earliest} ごろです。選ぶ日時によって、メニューが少し変わります。</p>
        {view.nextGym && (
          <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900 dark:bg-blue-950 dark:text-blue-100">
            📅 もう入っている次のジムの予定
            <br />
            <span className="font-bold">{view.nextGym}</span>
          </p>
        )}
        {view.candidates.length === 0 ? (
          <Notice>空いている日時が見つかりませんでした。カレンダーの「空いていない時間」やジムの予定を見直してください。下のメニューは、回復の目安の日に行く場合の例です。</Notice>
        ) : (
          <fieldset className="space-y-2">
            <legend className="sr-only">行く日時を選ぶ</legend>
            {view.candidates.map((c) => {
              const on = c.key === cur?.key;
              return (
                <label
                  key={c.key}
                  className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 px-3 py-2 ${
                    on ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950" : "border-zinc-300 dark:border-zinc-700"
                  }`}
                >
                  <input type="radio" name="candidate" checked={on} onChange={() => setChosen(c.key)} className="size-5 shrink-0 accent-emerald-600" />
                  <span>
                    <span className="font-bold">{c.label}</span> {c.recommended && <Tag>おすすめ</Tag>}
                    {c.restText && <span className={`block ${SUB}`}>早めの部分メニュー（「{c.restText}」はお休み）</span>}
                  </span>
                </label>
              );
            })}
          </fieldset>
        )}
        <p className={SUB}>今は、平日18:00〜22:00と土日9:00〜21:00から探しています（この時間帯は、あとで変えられるようにします）。カレンダーへの登録も準備中です。</p>
        <Link href="/calendar" className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-700 underline dark:text-emerald-400">
          カレンダーを見る →
        </Link>
      </Card>

      <Card title="2. 次回のポイント">
        <ul className="list-disc space-y-1 pl-5">
          {plan.focus.map((f, i) => (
            <li key={i}>{f}</li>
          ))}
        </ul>
      </Card>

      <Card title="3. 次回のメニュー">
        <p className={SUB}>
          {cur && `${cur.label}・`}
          {view.side}・{view.goalLabel}・上から順に
        </p>
        <ol className="divide-y divide-zinc-200 dark:divide-zinc-700">
          {plan.items.map((it, i) => (
            <li key={it.name} className="py-3">
              <p className="text-base font-bold">
                {i + 1}. {it.name}{" "}
                {it.tags.map((t) => (
                  <Tag key={t}>{t}</Tag>
                ))}
              </p>
              <p className="mt-1">{it.line}</p>
              <p className={SUB}>{it.sub}</p>
              <Why reasons={it.reasons} />
            </li>
          ))}
          {plan.cardio && (
            <li className="py-3">
              <p className="text-base font-bold">{plan.items.length + 1}. 有酸素運動</p>
              <p className="mt-1">{plan.cardio.text}</p>
              <Why reasons={[plan.cardio.reason]} />
            </li>
          )}
        </ol>
        {view.diet && <p className={SUB}>体重を減らすには食事も大切です。このアプリは食事の助言はしません。</p>}
      </Card>

      <Card title="4. 前回から変えたところ">
        <ul className="space-y-2">
          {plan.changes.map((c, i) => (
            <li key={i}>
              <p className="font-bold">{c.what}</p>
              <p className={SUB}>{c.why}</p>
            </li>
          ))}
          {view.notes.map((n, i) => (
            <li key={`n${i}`} className={SUB}>
              {n}
            </li>
          ))}
        </ul>
      </Card>

      <Card title="5. 部位ごとの回復（推定）">
        <p className={SUB}>{cur ? `${cur.label} に行く場合` : "今の時点"}</p>
        <ul className="space-y-2">
          {recovery.map((r) => (
            <li key={r.label}>
              <p>
                <span className="font-bold">{r.label}</span>：{r.status}
              </p>
              <p className={SUB}>{r.detail}</p>
              {r.reasons.map((x, i) => (
                <p key={i} className={SUB}>
                  延ばした理由：{x}
                </p>
              ))}
            </li>
          ))}
        </ul>
        <p className={SUB}>回復の時間は推定で、正確に予測できるものではありません。</p>
      </Card>

      <div className={`space-y-2 px-1 ${SUB}`}>
        <p>痛みや体調不良がある日は無理しないでください。</p>
        <p>〔研究〕＝研究でわかっていること、〔指針〕＝運動の専門団体のおすすめ、〔目安〕＝このアプリが決めた数字。[ ]の数字は参考文献の番号です。</p>
        {view.references.length > 0 && (
          <details>
            <summary className="inline-flex min-h-11 cursor-pointer items-center font-bold">参考文献（{view.references.length}件）</summary>
            <ul className="space-y-1">
              {view.references.map((r) => (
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
    </div>
  );
}
