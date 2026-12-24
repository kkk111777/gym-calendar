import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadMenuProposal } from "@/lib/menu/load";
import { toProposalView } from "@/lib/menu/view";
import { createClient } from "@/lib/supabase/server";
import { ProposalApp } from "./proposal-app";

export const metadata: Metadata = { title: "次のジムの提案 | Gym Calendar" };

export default function ProposalPage() {
  return (
    <main className="flex flex-1 justify-center bg-zinc-50 dark:bg-zinc-950">
      <div className="w-full max-w-md px-4 pt-3 pb-28">
        <header className="flex items-center justify-between py-2">
          <Link href="/" className="text-sm font-bold text-emerald-600">
            Gym Calendar <span className="font-normal text-zinc-500">（テスト版）</span>
          </Link>
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-200">提案</span>
        </header>
        <h1 className="mt-2 text-2xl font-bold text-zinc-900 dark:text-zinc-50">次のジムの提案</h1>
        <Suspense fallback={<p className="py-10 text-center text-zinc-500">考えています…</p>}>
          <ProposalLoader />
        </Suspense>
      </div>
    </main>
  );
}

async function ProposalLoader() {
  await connection(); // 開くたびに、最新の記録と予定から考え直す
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");

  const now = new Date();
  const r = await loadMenuProposal(supabase, now);
  if (!r.ok) {
    return (
      <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
        記録や予定を読み込めませんでした。電波のよい所で、画面を読み込み直してください。
      </p>
    );
  }
  const { proposal, input, source, schedule } = r.data;
  return <ProposalApp view={toProposalView(proposal, input, source, schedule.rows, now)} />;
}
