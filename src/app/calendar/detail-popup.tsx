"use client";

// 予定・記録を押したときに出す「中身」の小窓（2026-12-19 本人の希望：Google カレンダーのように）
//
// * パソコン：押した予定のすぐ横に小窓を出す（右に場所がなければ左、下にはみ出すなら上へずらす）
// * スマホ：画面の下から出す
// * 上に「✎ 直す」「🗑 消す」「×」。✎ を押すと、その場で入力画面（日時・メモなど）が開く
// * 小窓の外を押す・Esc・画面をスクロールすると閉じる
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ENTRY_STYLE, type Entry } from "@/lib/calendar/entries";
import { linkOps, type LinkOp } from "@/lib/calendar/links";
import { formatClock, formatDay } from "@/lib/records/time";
import { Sheet } from "./plan-editor";

export type Anchor = { top: number; left: number; right: number; bottom: number };

// 手順2-4：つなぎの操作
export type { LinkOp };

const POPUP_WIDTH = 360;
const GAP = 8;

export function DetailPopup({
  entry,
  anchor,
  desktop,
  timeZone,
  onClose,
  onEdit,
  onDelete,
  onLink,
  linkBusy,
}: {
  entry: Entry;
  anchor: Anchor | null;
  desktop: boolean;
  timeZone: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onLink: (op: LinkOp) => void;
  linkBusy: boolean;
}) {
  const style = ENTRY_STYLE[entry.type];
  const canEdit = entry.detail.ref !== null;

  if (!desktop || !anchor) {
    return (
      <Sheet title={`${style.mark} ${entry.detail.heading}`} onClose={onClose}>
        <ActionBar canEdit={canEdit} onEdit={onEdit} onDelete={onDelete} />
        <DetailBody entry={entry} timeZone={timeZone} />
        <LinkActions entry={entry} onLink={onLink} busy={linkBusy} />
      </Sheet>
    );
  }
  return (
    <Popover anchor={anchor} onClose={onClose} label={entry.detail.heading} color={style.color}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 pt-2 text-base font-bold break-words">
          <span aria-hidden>{style.mark} </span>
          {entry.detail.heading}
        </h2>
        <div className="flex shrink-0 items-center">
          {canEdit && (
            <>
              <IconButton label="直す・日時を変える" onClick={onEdit}>
                ✎
              </IconButton>
              <IconButton label="予定を消す" onClick={onDelete}>
                🗑
              </IconButton>
            </>
          )}
          <IconButton label="閉じる" onClick={onClose}>
            ×
          </IconButton>
        </div>
      </div>
      <DetailBody entry={entry} timeZone={timeZone} />
      <LinkActions entry={entry} onLink={onLink} busy={linkBusy} />
    </Popover>
  );
}

function Popover({
  anchor,
  onClose,
  label,
  color,
  children,
}: {
  anchor: Anchor;
  onClose: () => void;
  label: string;
  color: string;
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  // 小窓の高さが分かってから、画面からはみ出さない位置を決める
  useLayoutEffect(() => {
    const h = box.current?.offsetHeight ?? 0;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = anchor.right + GAP;
    if (left + POPUP_WIDTH > vw - GAP) left = anchor.left - GAP - POPUP_WIDTH;
    if (left < GAP) left = Math.max(GAP, Math.min(vw - POPUP_WIDTH - GAP, anchor.left));
    let top = anchor.top;
    if (top + h > vh - GAP) top = vh - GAP - h;
    if (top < GAP) top = GAP;
    setPos({ top, left });
  }, [anchor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onScroll = () => onClose();
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [onClose]);

  return (
    <>
      {/* 外を押したら閉じる（見えない幕） */}
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden />
      <div
        ref={box}
        role="dialog"
        aria-label={label}
        className="fixed z-50 max-h-[80vh] overflow-y-auto rounded-xl border-t-8 bg-white p-4 text-zinc-900 shadow-2xl ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-zinc-700"
        style={{
          width: POPUP_WIDTH,
          top: pos?.top ?? anchor.top,
          left: pos?.left ?? anchor.right + GAP,
          visibility: pos ? "visible" : "hidden",
          borderTopColor: color,
        }}
      >
        {children}
      </div>
    </>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="flex h-10 w-10 items-center justify-center rounded-full text-lg text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
    >
      {children}
    </button>
  );
}

// スマホ：上にボタンを大きく並べる
function ActionBar({ canEdit, onEdit, onDelete }: { canEdit: boolean; onEdit: () => void; onDelete: () => void }) {
  if (!canEdit) return null;
  return (
    <div className="mb-3 flex gap-2 text-sm">
      <button
        type="button"
        onClick={onEdit}
        className="min-h-11 flex-1 rounded-lg bg-blue-600 px-4 font-bold text-white hover:bg-blue-700"
      >
        ✎ 直す・日時を変える
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="min-h-11 rounded-lg border border-red-600 px-4 font-bold text-red-700 dark:text-red-300"
      >
        🗑 消す
      </button>
    </div>
  );
}

function DetailBody({ entry, timeZone }: { entry: Entry; timeZone: string }) {
  const d = entry.detail;
  return (
    <>
      <dl className="mt-3 space-y-2 text-sm text-zinc-700 dark:text-zinc-200">
        {d.plan && (
          <Row label="予定">
            {d.plan.allDay
              ? d.plan.startDate === d.plan.endDate
                ? `${dateLabel(d.plan.startDate)} 終日`
                : `${dateLabel(d.plan.startDate)} 〜 ${dateLabel(d.plan.endDate)}（終日）`
              : rangeLabel(d.plan.startsAt as string, d.plan.endsAt as string, timeZone)}
          </Row>
        )}
        {entry.type === "skipped" && <Row label="状態">予定の日が過ぎても、記録がありません</Row>}
        {entry.type === "planned" && <Row label="状態">これからの予定</Row>}
        {d.session && (
          <>
            <Row label="実際の記録">
              {d.session.endedAt
                ? rangeLabel(d.session.startedAt, d.session.endedAt, timeZone)
                : `${formatDay(d.session.startedAt, timeZone)} ${formatClock(d.session.startedAt, timeZone)} 〜（終えていない）`}
              （{d.session.location === "home" ? "自宅" : "ジム"}）
            </Row>
            <Row label="内容">
              {d.session.setCount === 0
                ? "セットはまだありません"
                : `${d.session.exerciseNames.length}種目・${d.session.setCount}セット（${d.session.exerciseNames.join("、")}）`}
            </Row>
          </>
        )}
        {d.activity && (
          <>
            <Row label="日付">{dateLabel(d.activity.doneOn)}</Row>
            <Row label="時間">{d.activity.minutes}分</Row>
            <Row label="きつさ">{d.activity.intensityLabel}</Row>
          </>
        )}
        {d.memo && <Row label="メモ">{d.memo}</Row>}
        {linkText(entry) && <Row label="つなぎ方">{linkText(entry)}</Row>}
      </dl>

      {(d.session || d.activity || d.hasMenu) && (
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          {d.hasMenu && d.ref?.eventId && (
            <Link href={`/proposal/${d.ref.eventId}`} className="rounded-lg bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700">
              📋 メニューを見る
            </Link>
          )}
          {d.session && (
            <Link
              href={`/history/${d.session.id}`}
              className="rounded-lg bg-emerald-600 px-4 py-2 font-bold text-white hover:bg-emerald-700"
            >
              この記録を開く（見る・直す）
            </Link>
          )}
          {d.activity && (
            <Link
              href="/activities"
              className="rounded-lg bg-violet-600 px-4 py-2 font-bold text-white hover:bg-violet-700"
            >
              運動記録の画面へ（直す・消す）
            </Link>
          )}
        </div>
      )}
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-20 shrink-0 font-bold text-zinc-500">{label}</dt>
      <dd className="min-w-0 break-words whitespace-pre-wrap">{children}</dd>
    </div>
  );
}

function dateLabel(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const week = "日月火水木金土"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}月${d}日（${week}）`;
}

function rangeLabel(startIso: string, endIso: string, timeZone: string) {
  const sd = formatDay(startIso, timeZone);
  const ed = formatDay(endIso, timeZone);
  const st = formatClock(startIso, timeZone);
  const et = formatClock(endIso, timeZone);
  return sd === ed ? `${sd} ${st}〜${et}` : `${sd} ${st} 〜 ${ed} ${et}`;
}

// ---- 手順2-4：つなぎ方の説明とボタン ----------------------------------------------
function linkText(entry: Entry): string | null {
  const m = entry.detail.linkMode;
  if (entry.type === "done") {
    return m === "manual"
      ? "自分でつないだ（予定や記録を足しても、自動の判定では変わりません）"
      : "自動でつながっています（予定や記録を変えると、判定し直します）";
  }
  if (entry.type === "workout") {
    return m === "off" ? "自分で外した記録（自動ではつながりません）" : "どの予定ともつながっていません";
  }
  return null;
}


const OP_LABEL: Record<LinkOp, string> = {
  "pick-session": "🔗 記録とつなぐ",
  "pick-plan": "🔗 予定とつなぐ",
  change: "🔁 つなぎ先を変更する",
  unlink: "✂ つなぎを外す",
  reset: "↺ 自動に戻す",
};

function LinkActions({ entry, onLink, busy }: { entry: Entry; onLink: (op: LinkOp) => void; busy: boolean }) {
  const ops = linkOps(entry);
  if (ops.length === 0) return null;
  return (
    <div className="mt-4 flex flex-wrap gap-2 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-700">
      {ops.map((op) => (
        <button
          key={op}
          type="button"
          disabled={busy}
          onClick={() => onLink(op)}
          className="min-h-11 rounded-lg border border-emerald-600 px-3 font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
        >
          {OP_LABEL[op]}
        </button>
      ))}
    </div>
  );
}
