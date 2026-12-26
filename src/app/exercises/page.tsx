import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { listOwnExercises } from "@/lib/exercises/own";
import { Fresh } from "@/app/fresh";
import { ExercisesApp } from "./exercises-app";

export const metadata: Metadata = { title: "自分の種目 | Gym Calendar" };

export default function ExercisesPage() {
  return (
    <main className="flex flex-1 justify-center bg-zinc-50 dark:bg-zinc-950">
      <div className="w-full max-w-md px-4 pt-3 pb-28">
        <header className="flex items-center justify-between py-2">
          <Link href="/" className="text-sm font-bold text-emerald-600">
            Gym Calendar{" "}
            <span className="font-normal text-zinc-500">（テスト版）</span>
          </Link>
          <Link
            href="/record"
            className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-700 dark:text-emerald-400"
          >
            筋トレの記録 →
          </Link>
        </header>
        <Suspense
          fallback={
            <p className="py-10 text-center text-zinc-500">読み込み中…</p>
          }
        >
          <ExercisesLoader />
        </Suspense>
      </div>
    </main>
  );
}

async function ExercisesLoader() {
  await connection(); // 開くたびに最新を読む
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");

  const r = await listOwnExercises(supabase);
  if (!r.ok) {
    return (
      <p
        role="alert"
        className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200"
      >
        自分の種目を読み込めませんでした。電波のよい所で、画面を読み込み直してください。
      </p>
    );
  }
  return (
    <Fresh>
      <ExercisesApp initial={r.data} />
    </Fresh>
  );
}
