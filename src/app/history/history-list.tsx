"use client";

// 過去の記録の一覧（新しい順に20件ずつ。「もっと見る」で次の20件）
import Link from "next/link";
import { useState } from "react";
import type { SessionListItem } from "@/lib/records/workout";
import { errorMessage } from "@/lib/records/labels";
import { formatClock, formatDay, yearPrefix } from "@/lib/records/time";
import { listSessionsAction } from "./actions";

export function HistoryList({
  timezone,
  names,
  firstItems,
  firstHasMore,
}: {
  timezone: string;
  names: Record<string, string>;
  firstItems: SessionListItem[];
  firstHasMore: boolean;
}) {
  const [items, setItems] = useState(firstItems);
  const [hasMore, setHasMore] = useState(firstHasMore);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function more() {
    const last = items.at(-1);
    if (!last || loading) return;
    setLoading(true);
    setError(null);
    try {
      const r = await listSessionsAction({ startedAt: last.startedAt, id: last.id });
      if (!r.ok) return setError(errorMessage(r.code));
      // 読む間に増えた・消えた回があっても、同じ回を二重に出さない
      setItems((cur) => {
        const seen = new Set(cur.map((x) => x.id));
        return [...cur, ...r.data.items.filter((x) => !seen.has(x.id))];
      });
      setHasMore(r.data.hasMore);
    } catch {
      setError(errorMessage("failed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-2 space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <Link
          href="/history/new"
          className="flex min-h-14 items-center justify-center rounded-xl bg-emerald-600 px-3 text-center text-base font-bold text-white"
        >
          ＋ 過去の日付で記録する
        </Link>
        <Link
          href="/record"
          className="flex min-h-14 items-center justify-center rounded-xl border-2 border-emerald-600 px-3 text-center text-base font-bold text-emerald-700 dark:text-emerald-400"
        >
          今日の記録へ
        </Link>
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl bg-white p-5 text-center text-sm text-zinc-600 shadow-sm dark:bg-zinc-900 dark:text-zinc-300">
          まだ記録がありません。
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((it) => {
            const open = it.endedAt === null;
            const exerciseNames = it.exerciseIds.map((id) => names[id] ?? "（しまった種目）");
            return (
              <li key={it.id}>
                <Link
                  href={open ? "/record" : `/history/${it.id}`}
                  className="block rounded-xl bg-white p-3 shadow-sm active:bg-zinc-100 dark:bg-zinc-900 dark:active:bg-zinc-800"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                      {yearPrefix(it.startedAt, timezone)}
                      {formatDay(it.startedAt, timezone)}
                      <span className="ml-2 text-sm font-normal text-zinc-600 dark:text-zinc-300">
                        {formatClock(it.startedAt, timezone)}〜{it.endedAt ? formatClock(it.endedAt, timezone) : ""}
                      </span>
                    </p>
                    <span className="shrink-0 text-sm text-zinc-500">{it.location === "gym" ? "ジム" : "自宅"}</span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
                    {it.exerciseIds.length}種目・{it.setCount}セット
                    {open && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-800">記録中（今日の記録で開く）</span>
                    )}
                  </p>
                  {exerciseNames.length > 0 && (
                    <p className="mt-1 text-sm text-zinc-800 dark:text-zinc-100">{exerciseNames.join("、")}</p>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}
      {hasMore && (
        <button
          type="button"
          onClick={more}
          disabled={loading}
          className="min-h-12 w-full rounded-xl border border-zinc-300 bg-white text-base font-bold text-zinc-700 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        >
          {loading ? "読み込み中…" : "もっと見る（20件）"}
        </button>
      )}

      <Link href="/" className="block min-h-11 py-3 text-center text-sm text-zinc-500 underline">
        ホームへ
      </Link>
    </div>
  );
}
