import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { fetchLastSleep } from "@/lib/condition/data";
import { createClient } from "@/lib/supabase/server";
import {
  closeSession,
  fetchRecentSets,
  groupPreviousSessions,
  toSet,
  type Equipment,
  type Location,
  type WorkoutSet,
} from "@/lib/records/workout";
import { RecordApp, type ExerciseItem, type RecordInitial } from "./record-app";

export const metadata: Metadata = { title: "筋トレの記録 | Gym Calendar" };

// 終えていない回を「続き」として扱う長さ（要件定義書：始めてから6時間以内）
const CONTINUE_LIMIT_MS = 6 * 60 * 60 * 1000;

// 開くときに先に読んでおく、最近のセットの数（種目を選ぶたびの通信を減らす）
const HISTORY_ROWS = 300;

// 始めてから6時間以内か（開くたびの「今」で比べる）
function startedWithinLimit(startedAt: string) {
  return Date.now() - new Date(startedAt).getTime() <= CONTINUE_LIMIT_MS;
}

export default function RecordPage() {
  return (
    <main className="flex flex-1 justify-center bg-zinc-50 dark:bg-zinc-950">
      <div className="w-full max-w-md px-4 pt-3 pb-28">
        <header className="flex items-center justify-between py-2">
          <Link href="/" className="text-sm font-bold text-emerald-600">
            Gym Calendar <span className="font-normal text-zinc-500">（テスト版）</span>
          </Link>
          <span className="flex gap-3">
            <Link href="/body" className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-700 dark:text-emerald-400">
              体重
            </Link>
            <Link href="/condition" className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-700 dark:text-emerald-400">
              体調
            </Link>
            <Link href="/activities" className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-700 dark:text-emerald-400">
              運動
            </Link>
            <Link href="/history" className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-700 dark:text-emerald-400">
              過去の記録 →
            </Link>
          </span>
        </header>
        <Suspense fallback={<p className="py-10 text-center text-zinc-500">読み込み中…</p>}>
          <RecordLoader />
        </Suspense>
      </div>
    </main>
  );
}

async function RecordLoader() {
  await connection(); // 開くたびに最新の記録を読む
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");

  const [profile, settings, exercises, prefs, recent, latest, lastSleep] = await Promise.all([
    supabase.from("profiles").select("timezone").maybeSingle(),
    supabase.from("user_settings").select("location, home_equipment").maybeSingle(),
    supabase
      .from("exercises")
      .select("id, name, equipment, weight_step_kg, for_home, created_by")
      .is("archived_at", null)
      .order("created_by", { ascending: true, nullsFirst: true })
      .order("id", { ascending: true }),
    supabase.from("exercise_preferences").select("exercise_id, weight_step_kg, is_favorite"),
    // 回の開始時刻の新しい順（過去の回に後から足したセットも、その日の位置に並ぶ）
    fetchRecentSets(supabase, { limit: HISTORY_ROWS }),
    // 一番新しい回は、そのセットも一緒に読む（通信を1回ですませる）
    supabase
      .from("workout_sessions")
      .select("id, started_at, ended_at, location, workout_sets(id, session_id, exercise_id, set_number, weight_kg, reps, rir, is_unusual, created_at)")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    // 前回の睡眠（終えたあとの体調の入力欄に使う）
    fetchLastSleep(supabase),
  ]);

  const loadError = [profile, settings, exercises, prefs, latest].find((r) => r.error) || !recent.ok || !lastSleep.ok;
  if (loadError) {
    return (
      <p role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
        記録を読み込めませんでした。電波のよい所で、画面を読み込み直してください。
      </p>
    );
  }

  const prefMap = new Map((prefs.data ?? []).map((p) => [String(p.exercise_id), p]));
  const items: ExerciseItem[] = (exercises.data ?? []).map((e) => {
    const pref = prefMap.get(String(e.id));
    return {
      id: String(e.id),
      name: String(e.name),
      equipment: e.equipment as Equipment,
      step: Number(pref?.weight_step_kg ?? e.weight_step_kg),
      forHome: Boolean(e.for_home),
      isOwn: e.created_by !== null,
      isFavorite: Boolean(pref?.is_favorite),
    };
  });

  const recentRows = recent.ok ? recent.data : [];
  const recentIds: string[] = [];
  for (const r of recentRows) {
    const id = String(r.exercise_id);
    if (!recentIds.includes(id)) recentIds.push(id);
    if (recentIds.length >= 8) break;
  }

  // 一番新しい回を見て、続き／押し忘れ／再開できる回を決める
  let openSession: RecordInitial["openSession"] = null;
  let reopenable: RecordInitial["reopenable"] = null;
  let autoClosedStartedAt: string | null = null;
  const s = latest.data;
  if (s) {
    const withinLimit = startedWithinLimit(String(s.started_at));
    if (s.ended_at === null && !withinLimit) {
      // 押し忘れ：最後のセットの時刻で終わったことにする（セットは消さない）
      const closed = await closeSession(supabase, String(s.id), "last_set");
      if (closed.ok) autoClosedStartedAt = String(s.started_at);
    } else if (withinLimit) {
      const sets = ((s.workout_sets ?? []) as Record<string, unknown>[])
        .map((r) => toSet(r))
        .sort((a, b) => a.created_at.localeCompare(b.created_at)) as WorkoutSet[];
      const session = {
        id: String(s.id),
        startedAt: String(s.started_at),
        location: s.location as Location,
        sets,
      };
      // 終えていない → 続きか新しく始めるかを聞く。終えた → 「再開する」を出せる
      if (s.ended_at === null) openSession = session;
      else reopenable = session;
    }
  }

  const settingsLocation = settings.data?.location as "gym" | "home" | "both" | undefined;
  const defaultLocation: Location =
    (s?.location as Location | undefined) ?? (settingsLocation === "home" ? "home" : "gym");

  const initial: RecordInitial = {
    timezone: String(profile.data?.timezone ?? "Asia/Tokyo"),
    exercises: items,
    recentExerciseIds: recentIds,
    // 種目ごとに新しい回を2つまで（今の回を除いて「前回」を選べるように）
    previousByExercise: groupPreviousSessions(recentRows, 2),
    previousComplete: recentRows.length < HISTORY_ROWS,
    homeEquipment: (settings.data?.home_equipment as string[] | null | undefined) ?? null,
    defaultLocation,
    openSession,
    reopenable,
    autoClosedStartedAt,
    newSessionId: crypto.randomUUID(),
    lastSleepHours: lastSleep.ok ? lastSleep.data : null,
  };

  return <RecordApp initial={initial} />;
}
