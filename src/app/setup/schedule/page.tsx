import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Fresh } from "@/app/fresh";
import { fetchSchedule, fetchSettings } from "@/lib/settings/data";
import { createClient } from "@/lib/supabase/server";
import { ScheduleApp } from "./schedule-app";

export const metadata: Metadata = { title: "行ける日の設定 | Gym Calendar" };

export default function SchedulePage() {
  return (
    <main className="flex flex-1 justify-center bg-zinc-50 dark:bg-zinc-950">
      <div className="w-full max-w-md px-4 pt-3 pb-28">
        <header className="flex items-center justify-between py-2">
          <Link href="/" className="text-sm font-bold text-emerald-600">
            Gym Calendar <span className="font-normal text-zinc-500">（テスト版）</span>
          </Link>
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-200">設定</span>
        </header>
        <h1 className="mt-2 text-2xl font-bold text-zinc-900 dark:text-zinc-50">行ける日の設定</h1>
        <Suspense fallback={<p className="py-10 text-center text-zinc-500">読み込み中…</p>}>
          <ScheduleLoader />
        </Suspense>
      </div>
    </main>
  );
}

async function ScheduleLoader() {
  await connection(); // 開くたびに最新の設定を読む
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  const [schedule, answers] = await Promise.all([fetchSchedule(supabase), fetchSettings(supabase)]);
  if (!schedule.ok || !answers.ok) {
    return (
      <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
        設定を読み込めませんでした。電波のよい所で、画面を読み込み直してください。
      </p>
    );
  }
  return (
    <Fresh>
      <ScheduleApp initial={schedule.data} sessionMinutes={answers.data?.sessionMinutes ?? 90} />
    </Fresh>
  );
}
