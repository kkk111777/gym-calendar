import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { fetchConditionForSession, fetchLastSleep } from "@/lib/condition/data";
import { createClient } from "@/lib/supabase/server";
import { fetchRecentSets, groupPreviousSessions, isUuid, SET_COLUMNS, toSet, type Location } from "@/lib/records/workout";
import { loadCommon } from "../load";
import { Fresh } from "@/app/fresh";
import { PastSessionApp } from "../past-session-app";
import { HistoryShell, LoadError } from "../shell";

export const metadata: Metadata = { title: "過去の記録 | Gym Calendar" };

// この回より前の記録を、開くときに先に読んでおく数
const HISTORY_ROWS = 300;

export default function PastSessionPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <HistoryShell title="過去の記録">
      <PastSessionLoader params={params} />
    </HistoryShell>
  );
}

async function PastSessionLoader({ params }: { params: Promise<{ id: string }> }) {
  await connection(); // 開くたびに最新の記録を読む
  const { id } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");
  if (!isUuid(id)) return <LoadError text="この記録は見つかりませんでした。" />;

  const [common, session] = await Promise.all([
    loadCommon(supabase),
    supabase
      .from("workout_sessions")
      .select(`id, started_at, ended_at, location, workout_sets(${SET_COLUMNS})`)
      .eq("id", id)
      .maybeSingle(),
  ]);
  if (!common || session.error) return <LoadError />;
  // 消えた回・他人の回（RLS で見えない）
  if (!session.data) return <LoadError text="この記録は見つかりませんでした（消された可能性があります）。" />;
  // 終えていない回は、今日の記録の画面で続ける
  if (session.data.ended_at === null) redirect("/record");

  const s = session.data;
  const [recent, condition, lastSleep] = await Promise.all([
    fetchRecentSets(supabase, { limit: HISTORY_ROWS, before: String(s.started_at), excludeSessionId: id }),
    fetchConditionForSession(supabase, id),
    fetchLastSleep(supabase),
  ]);
  if (!recent.ok || !condition.ok || !lastSleep.ok) return <LoadError />;

  const sets = ((s.workout_sets ?? []) as Record<string, unknown>[])
    .map((r) => toSet(r))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  return (
    <Fresh>
      <PastSessionApp
        initial={{
          ...common,
          session: {
            id: String(s.id),
            startedAt: String(s.started_at),
            endedAt: String(s.ended_at),
            location: s.location as Location,
            sets,
          },
          newSessionId: crypto.randomUUID(),
          previousByExercise: groupPreviousSessions(recent.data, 1),
          previousComplete: recent.data.length < HISTORY_ROWS,
          condition: condition.data,
          lastSleepHours: lastSleep.data,
        }}
      />
    </Fresh>
  );
}
