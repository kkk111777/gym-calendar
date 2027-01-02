"use client";
// 提案を見る画面（手順3-4-①）。候補を選ぶと、その日時のメニューと回復に切りかわる。「登録へ進む」で RegisterPanel に切りかわる
import Link from "next/link";
import { ExerciseGuide } from "@/app/guide/exercise-guide";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CandidateView, ProposalView } from "@/lib/menu/view";
import { MINUTES_CHOICES } from "@/lib/settings/types";
import { Card, Footnotes, Notice, SUB, Tag, TimeBox, Why } from "./parts";
import { RegisterPanel } from "./register-panel";

// Next.js は前の画面を裏に残すので、そのままだと「やめる」で捨てた変更や、前の「登録しました」が残る。
// 開き直すたびに新しく始める（ブラウザの「戻る」のときだけ、前の続きを見せる）
export function ProposalApp({ view }: { view: ProposalView }) {
  const { bfcacheId } = useRouter();
  return <Proposal key={bfcacheId} view={view} />;
}

function Proposal({ view }: { view: ProposalView }) {
  const first = view.empty ? undefined : (view.candidates.find((c) => c.recommended) ?? view.candidates[0]);
  const [chosen, setChosen] = useState(first?.key);
  // 登録の画面を開いているとき。予定の番号を先に決めておくので、何度送っても1件にしかならない
  const [registering, setRegistering] = useState<{ cand: CandidateView; eventId: string } | null>(null);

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

  if (registering) return <RegisterPanel view={view} cand={registering.cand} eventId={registering.eventId} onCancel={() => setRegistering(null)} />;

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
        <div>
          <p className="font-bold">使える時間（今回だけ）</p>
          <div className="mt-1 grid grid-cols-3 gap-2">
            {MINUTES_CHOICES.map((c) => {
              const on = c.value === view.minutes;
              return (
                <Link
                  key={c.value}
                  href={`/proposal?minutes=${c.value}`}
                  replace
                  scroll={false}
                  aria-current={on ? "true" : undefined}
                  className={`flex min-h-12 items-center justify-center rounded-lg border-2 font-bold ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-300 text-zinc-800 dark:border-zinc-700 dark:text-zinc-100"}`}
                >
                  {c.label}
                </Link>
              );
            })}
          </div>
          <p className={`mt-1 ${SUB}`}>準備運動から最後の運動まで（着替えは入れない）。ここで変えても、いつもの設定は変わりません。</p>
        </div>
        <p className={SUB}>回復の目安（推定）は {view.earliest} ごろです。選ぶ日時によって、メニューが少し変わります。</p>
        {view.nextGym && (
          <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900 dark:bg-blue-950 dark:text-blue-100">
            📅 もう入っている次のジムの予定
            <br />
            <span className="font-bold">{view.nextGym}</span>
          </p>
        )}
        {view.candidates.length === 0 ? (
          <Notice>空いている日時が見つかりませんでした。カレンダーの「空いていない時間」やジムの予定、下の「行ける曜日・時間を変える」を見直してください。下のメニューは、回復の目安の日に行く場合の例です。</Notice>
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
                    {c.short && <span className={`block ${SUB}`}>この日は空きが短いので、{c.short}分のメニュー</span>}
                    {c.restText && <span className={`block ${SUB}`}>早めの部分メニュー（「{c.restText}」はお休み）</span>}
                  </span>
                </label>
              );
            })}
          </fieldset>
        )}
        <p className={SUB}>探している曜日と時間：{view.schedule}</p>
        <Link href="/setup/schedule" className="flex min-h-11 items-center text-sm font-bold text-emerald-700 underline dark:text-emerald-400">
          ⚙ 行ける曜日・時間を変える →
        </Link>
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
        <TimeBox
          time={plan.time}
          over="上で長い時間や別の日を選ぶか、「行ける曜日・時間を変える」で上半身と下半身を交互にするか、次の画面で種目を外してください。"
        />
        {plan.fit && (
          <p className="font-bold">
            {plan.fit.text}
            {plan.fit.names.length > 0 && <span className={`block font-normal ${SUB}`}>外した種目：{plan.fit.names.join("、")}（理由は「4. 前回から変えたところ」）</span>}
          </p>
        )}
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
              <p className={SUB}>⏱ {it.time}</p>
              <ExerciseGuide exerciseId={it.exerciseId} name={it.name} />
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

      {cur && (
        <div>
          <button
            type="button"
            onClick={() => {
              setRegistering({ cand: cur, eventId: crypto.randomUUID() });
              window.scrollTo(0, 0);
            }}
            className="min-h-14 w-full rounded-xl bg-emerald-600 px-4 py-2 text-lg font-bold text-white hover:bg-emerald-700"
          >
            この日時とメニューで登録へ進む
          </button>
          <p className={`mt-1 text-center ${SUB}`}>{cur.label}・次の画面で、メニューを変えられます</p>
        </div>
      )}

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
        {recovery.length === 0 && <p className="text-sm">今回鍛える部位は、まだ記録がないので、回復の目安はありません。</p>}
        <p className={SUB}>回復の時間は推定で、正確に予測できるものではありません。</p>
      </Card>

      <Footnotes references={view.references} />
    </div>
  );
}
