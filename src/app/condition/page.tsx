import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { fetchConditionLogs, fetchLastSleep } from "@/lib/condition/data";
import { toLocalInputs } from "@/lib/records/time";
import { createClient } from "@/lib/supabase/server";
import { Fresh } from "@/app/fresh";
import { ConditionApp } from "./condition-app";

export const metadata: Metadata = { title: "体調 | Gym Calendar" };

export default function ConditionPage() {
  return (
    <main className="flex flex-1 justify-center bg-zinc-50 dark:bg-zinc-950">
      <div className="w-full max-w-md px-4 pt-3 pb-28">
        <header className="flex items-center justify-between py-2">
          <Link href="/" className="text-sm font-bold text-emerald-600">
            Gym Calendar <span className="font-normal text-zinc-500">（テスト版）</span>
          </Link>
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-200">体調</span>
        </header>
        <Suspense fallback={<p className="py-10 text-center text-zinc-500">読み込み中…</p>}>
          <ConditionLoader />
        </Suspense>
      </div>
    </main>
  );
}

async function ConditionLoader() {
  await connection(); // 開くたびに最新の記録を読む
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");

  const [profile, logs, lastSleep] = await Promise.all([
    supabase.from("profiles").select("timezone").maybeSingle(),
    fetchConditionLogs(supabase, 400),
    fetchLastSleep(supabase),
  ]);
  if (profile.error || !logs.ok || !lastSleep.ok) {
    return (
      <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
        記録を読み込めませんでした。電波のよい所で、画面を読み込み直してください。
      </p>
    );
  }
  const timezone = String(profile.data?.timezone ?? "Asia/Tokyo");
  const today = toLocalInputs(new Date().toISOString(), timezone).date;
  return (
    <Fresh>
      <ConditionApp initialLogs={logs.data} lastSleep={lastSleep.data} today={today} timezone={timezone} />
    </Fresh>
  );
}
