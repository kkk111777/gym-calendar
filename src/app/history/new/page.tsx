import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadCommon } from "../load";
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
  const common = await loadCommon(supabase);
  if (!common) return <LoadError />;
  return (
    <PastSessionApp
      initial={{
        ...common,
        session: null,
        // 回の番号は先に作っておく（送り直しても同じ回になる）
        newSessionId: crypto.randomUUID(),
        previousByExercise: {},
        previousComplete: false,
      }}
    />
  );
}
