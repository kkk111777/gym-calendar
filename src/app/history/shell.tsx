// 過去の記録の画面の外側（見出し・読み込み中の表示）
import Link from "next/link";
import { Suspense, type ReactNode } from "react";

export function HistoryShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex flex-1 justify-center bg-zinc-50 dark:bg-zinc-950">
      <div className="w-full max-w-md px-4 pt-3 pb-28">
        <header className="flex items-center justify-between py-2">
          <Link href="/" className="text-sm font-bold text-emerald-600">
            Gym Calendar <span className="font-normal text-zinc-500">（テスト版）</span>
          </Link>
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-200">{title}</span>
        </header>
        <Suspense fallback={<p className="py-10 text-center text-zinc-500">読み込み中…</p>}>{children}</Suspense>
      </div>
    </main>
  );
}

export function LoadError({ text }: { text?: string }) {
  return (
    <div className="mt-6 space-y-3">
      <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
        {text ?? "記録を読み込めませんでした。電波のよい所で、画面を読み込み直してください。"}
      </p>
      <Link href="/history" className="block min-h-11 py-3 text-center text-sm font-bold text-emerald-700 underline dark:text-emerald-400">
        過去の記録の一覧へ
      </Link>
    </div>
  );
}
