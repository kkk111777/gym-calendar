import type { Metadata } from "next";
import Link from "next/link";
import { ExerciseGuide } from "@/app/guide/exercise-guide";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { changeOf, originLine, savedLine } from "@/lib/menu/draft";
import { loadRegisteredMenu } from "@/lib/menu/store";
import { formatClock, formatDay, toLocalInputs } from "@/lib/records/time";
import { isUuid } from "@/lib/records/workout";
import { createClient } from "@/lib/supabase/server";
import { Card, Footnotes, SUB, Tag, Why } from "../parts";

export const metadata: Metadata = { title: "ジムのメニュー | Gym Calendar" };

export default function RegisteredMenuPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="flex flex-1 justify-center bg-zinc-50 dark:bg-zinc-950">
      <div className="w-full max-w-md px-4 pt-3 pb-28">
        <header className="flex items-center justify-between py-2">
          <Link href="/" className="text-sm font-bold text-emerald-600">
            Gym Calendar <span className="font-normal text-zinc-500">（テスト版）</span>
          </Link>
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-200">メニュー</span>
        </header>
        <Suspense fallback={<p className="py-10 text-center text-zinc-500">読み込み中…</p>}>
          <MenuLoader params={params} />
        </Suspense>
      </div>
    </main>
  );
}

function Message({ text }: { text: string }) {
  return (
    <div className="mt-6 space-y-3">
      <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
        {text}
      </p>
      <Link href="/calendar" className="block min-h-11 py-3 text-center text-sm font-bold text-emerald-700 underline dark:text-emerald-400">
        カレンダーへ
      </Link>
    </div>
  );
}

async function MenuLoader({ params }: { params: Promise<{ id: string }> }) {
  await connection(); // 予定を動かしたあとの日時も、開くたびに読む
  const { id } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  if (!isUuid(id)) return <Message text="このメニューは見つかりませんでした。" />;
  const [r, profile] = await Promise.all([loadRegisteredMenu(supabase, id), supabase.from("profiles").select("timezone").maybeSingle()]);
  if (!r.ok) return <Message text="メニューを読み込めませんでした。電波のよい所で、画面を読み込み直してください。" />;
  if (!r.data) return <Message text="このメニューは見つかりませんでした（予定が消された可能性があります）。" />;

  const { title, startsAt, endsAt, menu } = r.data;
  const tz = String(profile.data?.timezone ?? "Asia/Tokyo");
  const limit = Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / 60000); // 予定の長さ（動かしたあとの今の長さ）
  return (
    <div className="mt-2 space-y-4">
      <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">{title}</h1>
      <p className="text-base font-bold text-zinc-800 dark:text-zinc-100">
        {formatDay(startsAt, tz)} {formatClock(startsAt, tz)}〜{formatClock(endsAt, tz)}
      </p>

      <Card title="メニュー">
        <p className={SUB}>
          {menu.side}・{menu.goalLabel}・上から順に{menu.restText && `（「${menu.restText}」はお休み）`}
        </p>
        {menu.minutes && (
          <p className="font-bold">
            ⏱ 約{menu.minutes}分（推定）
            {menu.minutes > limit && <span className="block text-amber-800 dark:text-amber-200">予定の{limit}分を、約{menu.minutes - limit}分超えます。</span>}
          </p>
        )}
        <ol className="divide-y divide-zinc-200 dark:divide-zinc-700">
          {menu.items.map((it, i) => {
            const changed = changeOf(it);
            return (
            <li key={i} className="py-3">
              <p className="text-base font-bold">
                {i + 1}. {it.name}{" "}
                {it.tags.map((t) => (
                  <Tag key={t}>{t}</Tag>
                ))}{" "}
                {changed && <Tag>{changed === "added" ? "自分で選んだ" : "自分で変えた"}</Tag>}
              </p>
              <p className="mt-1">{savedLine(it)}</p>
              <p className={SUB}>
                休憩{it.rest}
                {it.rir && `／最後のセットは、${it.rir}`}
              </p>
              {changed === "edited" && <p className={SUB}>もとの提案：{originLine(it)}</p>}
              <ExerciseGuide exerciseId={it.exerciseId} name={it.name} />
              {it.reasons.length > 0 && <Why reasons={changed ? ["下の理由は、もとの提案についてのものです。", ...it.reasons] : it.reasons} />}
            </li>
            );
          })}
          {menu.cardio && (
            <li className="py-3">
              <p className="text-base font-bold">{menu.items.length + 1}. 有酸素運動</p>
              <p className="mt-1">{menu.cardio.text}</p>
              <Why reasons={[menu.cardio.reason]} />
            </li>
          )}
        </ol>
        <Link href={`/proposal/${id}/edit`} className="flex min-h-12 items-center justify-center rounded-xl bg-emerald-600 px-4 text-base font-bold text-white hover:bg-emerald-700">
          ✏️ メニューを直す
        </Link>
        {menu.diet && <p className={SUB}>体重を減らすには食事も大切です。このアプリは食事の助言はしません。</p>}
      </Card>

      <Card title="ポイント（登録したときの提案）">
        <ul className="list-disc space-y-1 pl-5">
          {menu.focus.map((f, i) => (
            <li key={i}>{f}</li>
          ))}
        </ul>
      </Card>

      <Card title="登録したときの体の状態（推定）" right={<Tag>{menu.ready.label}</Tag>}>
        {menu.ready.reasons.map((x, i) => (
          <p key={i} className={SUB}>
            {x}
          </p>
        ))}
      </Card>

      <Card title="提案で、前回から変えたところ">
        <ul className="space-y-2">
          {menu.changes.map((c, i) => (
            <li key={i}>
              <p className="font-bold">{c.what}</p>
              <p className={SUB}>{c.why}</p>
            </li>
          ))}
        </ul>
      </Card>

      <Footnotes references={menu.references} />
      <Link
        href={`/calendar?date=${toLocalInputs(startsAt, tz).date}`}
        className="flex min-h-12 items-center justify-center rounded-xl border-2 border-emerald-600 px-4 font-bold text-emerald-800 dark:text-emerald-300"
      >
        カレンダーで見る
      </Link>
    </div>
  );
}
