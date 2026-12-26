import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { listSessions } from "@/lib/records/workout";
import { Fresh } from "@/app/fresh";
import { HistoryList } from "./history-list";
import { loadCommon } from "./load";
import { HistoryShell, LoadError } from "./shell";

export const metadata: Metadata = { title: "過去の記録 | Gym Calendar" };

export default function HistoryPage() {
  return (
    <HistoryShell title="過去の記録">
      <HistoryLoader />
    </HistoryShell>
  );
}

async function HistoryLoader() {
  await connection(); // 開くたびに最新の記録を読む
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");

  const [common, first] = await Promise.all([loadCommon(supabase), listSessions(supabase, 20, null)]);
  if (!common || !first.ok) return <LoadError />;
  const names = Object.fromEntries(common.exercises.map((e) => [e.id, e.name]));
  return (
    <Fresh refreshOnShow version={JSON.stringify(first.data.items)}>
      <HistoryList timezone={common.timezone} names={names} firstItems={first.data.items} firstHasMore={first.data.hasMore} />
    </Fresh>
  );
}
