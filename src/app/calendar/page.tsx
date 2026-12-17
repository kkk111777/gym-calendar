import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { CalendarApp } from "./calendar-app";

export const metadata: Metadata = { title: "カレンダー | Gym Calendar" };

export default function CalendarPage() {
  return (
    <main className="flex flex-1 justify-center bg-zinc-50 dark:bg-zinc-950">
      <div className="w-full max-w-5xl px-2 pt-3 pb-16 sm:px-4">
        <header className="flex items-center justify-between px-2 py-2">
          <Link href="/" className="text-sm font-bold text-emerald-600">
            Gym Calendar <span className="font-normal text-zinc-500">（テスト版）</span>
          </Link>
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-200">カレンダー</span>
        </header>
        <Suspense fallback={<p className="py-10 text-center text-zinc-500">読み込み中…</p>}>
          <CalendarLoader />
        </Suspense>
      </div>
    </main>
  );
}

async function CalendarLoader() {
  await connection(); // 開くたびにログインを確かめる
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  const { data: p } = await supabase.from("profiles").select("timezone").maybeSingle();
  return <CalendarApp timeZone={String(p?.timezone ?? "Asia/Tokyo")} />;
}
