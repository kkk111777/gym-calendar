import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { fetchBodyProfile, fetchBodyRecords } from "@/lib/body/data";
import { toLocalInputs } from "@/lib/records/time";
import { createClient } from "@/lib/supabase/server";
import { Fresh } from "@/app/fresh";
import { BodyApp } from "./body-app";

export const metadata: Metadata = { title: "体重・体組成 | Gym Calendar" };

export default function BodyPage() {
  return (
    <main className="flex flex-1 justify-center bg-zinc-50 dark:bg-zinc-950">
      <div className="w-full max-w-md px-4 pt-3 pb-28">
        <header className="flex items-center justify-between py-2">
          <Link href="/" className="text-sm font-bold text-emerald-600">
            Gym Calendar <span className="font-normal text-zinc-500">（テスト版）</span>
          </Link>
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-200">体重・体組成</span>
        </header>
        <Suspense fallback={<p className="py-10 text-center text-zinc-500">読み込み中…</p>}>
          <BodyLoader />
        </Suspense>
      </div>
    </main>
  );
}

async function BodyLoader() {
  await connection(); // 開くたびに最新の記録を読む
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");

  const [profile, records] = await Promise.all([fetchBodyProfile(supabase), fetchBodyRecords(supabase, 400)]);
  if (!profile.ok || !records.ok) {
    return (
      <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
        記録を読み込めませんでした。電波のよい所で、画面を読み込み直してください。
      </p>
    );
  }
  const today = toLocalInputs(new Date().toISOString(), profile.data.timezone).date;
  return (
    <Fresh>
      <BodyApp initialProfile={profile.data} initialRecords={records.data} today={today} />
    </Fresh>
  );
}
