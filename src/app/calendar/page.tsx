import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { CalendarApp } from "./calendar-app";

export const metadata: Metadata = { title: "カレンダー | Gym Calendar" };

// ?date=YYYY-MM-DD で、その日を開く（ホームの「この予定を見る」から）
type Search = Promise<{ date?: string | string[] }>;

export default function CalendarPage({ searchParams }: { searchParams: Search }) {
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
          <CalendarLoader searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function CalendarLoader({ searchParams }: { searchParams: Search }) {
  await connection(); // 開くたびにログインを確かめる
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  const { data: p } = await supabase.from("profiles").select("timezone").maybeSingle();
  const raw = (await searchParams).date;
  const date = typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(Date.parse(`${raw}T00:00:00Z`)) ? raw : undefined;
  return <CalendarApp timeZone={String(p?.timezone ?? "Asia/Tokyo")} initialDate={date} />;
}
