"use client";
// 画面を開くたびに、最新の内容から始めるための囲み（2026-12-27）
//
// Next.js は前に見た画面を裏に残して使い回す。最初の内容を useState で持つ画面は、
// そのままだと、ほかの画面で記録を足しても・消しても、古い内容が出てしまう。
// * リンクで開いたときは、中身を新しく作り直す
// * ブラウザの「戻る」のときは、入力の途中が消えないように、そのまま見せる
//   refreshOnShow を付けた画面（一覧など）は、「戻る」のときも最新を読みに行く
//   version を渡すと、読み直して内容が変わっていたときだけ作り直す
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, type ReactNode } from "react";

export function Fresh({ children, refreshOnShow = false, version = "" }: { children: ReactNode; refreshOnShow?: boolean; version?: string }) {
  const router = useRouter();
  const shown = useRef(false);

  // 裏に残っていた画面がまた出たときも、effect はもう一度動く
  useEffect(() => {
    if (!refreshOnShow) return;
    if (shown.current) router.refresh();
    shown.current = true;
  }, [refreshOnShow, router]);

  return <Fragment key={`${router.bfcacheId}:${version}`}>{children}</Fragment>;
}
