import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { fetchLastSleep } from "@/lib/condition/data";
import { createClient } from "@/lib/supabase/server";
import { loadCommon } from "../load";
import { Fresh } from "@/app/fresh";
import { PastSessionApp } from "../past-session-app";
import { HistoryShell, LoadError } from "../shell";

export const metadata: Metadata = { title: "過去の日付で記録する | Gym Calendar" };

export default function NewPastSessionPage() {
  return (
    <HistoryShell title="過去の日付で記録">
      <NewPastSessionLoader />
    </HistoryShell>
  );
}

async function NewPastSessionLoader() {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  const [common, lastSleep] = await Promise.all([loadCommon(supabase), fetchLastSleep(supabase)]);
  if (!common || !lastSleep.ok) return <LoadError />;
  return (
    <Fresh>
      <PastSessionApp
        initial={{
          ...common,
          session: null,
          // 回の番号は先に作っておく（送り直しても同じ回になる）
          newSessionId: crypto.randomUUID(),
          previousByExercise: {},
          previousComplete: false,
          condition: null,
          lastSleepHours: lastSleep.data,
        }}
      />
    </Fresh>
  );
}
