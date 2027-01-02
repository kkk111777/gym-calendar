// 登録したメニューを直す画面（2026-12-26 本人承認）
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadMenuOptions } from "@/lib/menu/load";
import { loadRegisteredMenu } from "@/lib/menu/store";
import { formatClock, formatDay } from "@/lib/records/time";
import { isUuid } from "@/lib/records/workout";
import { createClient } from "@/lib/supabase/server";
import { EditPanel } from "./edit-panel";

export const metadata: Metadata = { title: "メニューを直す | Gym Calendar" };

export default function EditMenuPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="flex flex-1 justify-center bg-zinc-50 dark:bg-zinc-950">
      <div className="w-full max-w-md px-4 pt-3 pb-28">
        <header className="flex items-center justify-between py-2">
          <Link href="/" className="text-sm font-bold text-emerald-600">
            Gym Calendar <span className="font-normal text-zinc-500">（テスト版）</span>
          </Link>
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-200">メニュー</span>
        </header>
        <h1 className="mt-2 text-2xl font-bold text-zinc-900 dark:text-zinc-50">メニューを直す</h1>
        <Suspense fallback={<p className="py-10 text-center text-zinc-500">読み込み中…</p>}>
          <EditLoader params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function EditLoader({ params }: { params: Promise<{ id: string }> }) {
  await connection(); // いつも、今の内容から直しはじめる
  const { id } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  if (!isUuid(id)) redirect("/calendar");
  const [r, options, profile] = await Promise.all([loadRegisteredMenu(supabase, id), loadMenuOptions(supabase), supabase.from("profiles").select("timezone").maybeSingle()]);
  if (r.ok && !r.data) redirect(`/proposal/${id}`); // 「見つかりませんでした」は、見る画面で出す
  if (!r.ok || !r.data || !options.ok) {
    return (
      <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
        メニューを読み込めませんでした。電波のよい所で、画面を読み込み直してください。
      </p>
    );
  }
  const { startsAt, endsAt, menu, revision } = r.data;
  const tz = String(profile.data?.timezone ?? "Asia/Tokyo");
  return (
    <EditPanel
      eventId={id}
      label={`${formatDay(startsAt, tz)} ${formatClock(startsAt, tz)}〜${formatClock(endsAt, tz)}`}
      items={menu.items}
      revision={revision}
      options={options.data.exercises}
      defaults={options.data.defaults}
      cardio={menu.cardio?.text}
      limit={Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / 60000)}
    />
  );
}
