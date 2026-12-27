"use client";

// カレンダーの画面（フェーズ2 手順2-2、2026-12-17 本人承認／手順2-3 予定の追加・直す・動かす・消す、2026-12-18）
//
// 決まり
// * 最初は、スマホなら「週」、パソコンなら「月」。切り替えたら、その表示をブラウザに覚えておく（DB には保存しない）
// * 「今日」と前へ・次へのボタン。見ている期間の分だけ読み込む
// * 色と記号で見分ける（青📅予定／緑✓完了・予定なしの筋トレ／赤✕未実施／紫🏃運動記録／灰⛔空いていない時間）
// * 予定と記録がつながっているときは1つだけ出す
// * 押すと中身（時刻・メモ・記録の内容）を小窓で出し、記録の画面へ移れる
//   （2026-12-19：Google カレンダーのように、押した予定の横に小窓。スマホは下から。✎ でその場で直せる）
// * 時刻は設定の時間帯（例：Asia/Tokyo）で見せる。スマホの時間帯が違っても同じ
// * 手順2-3：日付・時間を押す、または「＋ 予定を追加」で予定を足す。予定を押して「直す」「消す」
//   パソコンでは予定を引っぱって動かせる（予定だけ。完了した予定・記録は動かない）。スマホは「直す」で日時を変える
//   繰り返しの予定は、直す・消す・動かすときに「この予定のみ／これ以降すべて／すべて」を選ぶ
//   動かしたあとは「元に戻す」ができる。保存できなかったら元の位置に戻して知らせる
import FullCalendar from "@fullcalendar/react";
import type { DatesSetArg, DayHeaderContentArg, EventClickArg, EventDropArg, EventInput } from "@fullcalendar/core";
import interactionPlugin, { type DateClickArg } from "@fullcalendar/interaction";
import jaLocale from "@fullcalendar/core/locales/ja";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import luxonPlugin from "@fullcalendar/luxon3";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ENTRY_STYLE,
  LEGEND,
  VIEW_STORAGE_KEY,
  initialView,
  isDraggable,
  type CalendarView,
  type Entry,
  type PlanRef,
} from "@/lib/calendar/entries";
import { wallClock, type Scope } from "@/lib/calendar/edit";
import type { UndoToken } from "@/lib/calendar/plans";
import type { PostponeUndo } from "@/lib/calendar/postpone";
import { formatClock, formatDay, toLocalInputs } from "@/lib/records/time";
import { DetailPopup, type Anchor, type LinkOp } from "./detail-popup";
import type { BrokenLink, LinkUndo, PlanKey } from "@/lib/calendar/links";
import {
  deletePlanAction,
  loadCalendarAction,
  movePlanAction,
  resetLinkAction,
  undoLinkAction,
  undoMoveAction,
  undoPostponeAction,
  unlinkAction,
} from "./actions";
import { LinkPicker, type PickerRequest } from "./link-picker";
import {
  BrokenLinksNotice,
  DeleteDialog,
  PlanEditor,
  ScopeDialog,
  Sheet,
  dateText,
  errorMessage,
  type EditorRequest,
} from "./plan-editor";

type Ask =
  | { purpose: "edit" | "delete"; entry: Entry }
  | { purpose: "move"; entry: Entry; newDate: string; newTime: string | null; revert: () => void };

type DeleteAsk = { entry: Entry; scope: Scope; newId: string };

type Toast = {
  message: string;
  conflicts: string[];
  undo: UndoToken | null;
  linkUndo?: LinkUndo | null;
  postponeUndo?: PostponeUndo | null;
};

// ドラッグで動かすと「自分でつないだ」つながりが外れるとき、動かす前に聞く
type MoveConfirm = { entry: Entry; scope: Scope; newDate: string; newTime: string | null; revert: () => void; broken: BrokenLink[] };

function planKeyOf(ref: PlanRef): PlanKey {
  return ref.source === "single"
    ? { eventId: ref.eventId, seriesId: null, occurrenceDate: null }
    : { eventId: null, seriesId: ref.seriesId, occurrenceDate: ref.occurrenceDate };
}

function targetOf(ref: PlanRef) {
  return ref.source === "single"
    ? { source: "single" as const, eventId: ref.eventId }
    : { source: "series" as const, seriesId: ref.seriesId, occurrenceDate: ref.occurrenceDate, eventId: ref.eventId };
}

type Props = { timeZone: string; initialDate?: string };

// Next.js は前に見た画面を裏に残すので、そのままだと登録する前のカレンダーが出てしまう。
// リンクで開いたときは新しく始める（?date= の日も、毎回そのとおりに開く）
export function CalendarApp(props: Props) {
  const { bfcacheId } = useRouter();
  return <Calendar key={`${bfcacheId}:${props.initialDate ?? ""}`} {...props} />;
}

function Calendar({ timeZone, initialDate }: Props) {
  // どちらの表示で始めるかは、画面の幅とブラウザの記憶で決まる＝ブラウザで開いてから決める
  const [view, setView] = useState<CalendarView | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<{ entry: Entry; anchor: Anchor | null } | null>(null);
  const [isDesktop, setIsDesktop] = useState(false);
  const [editor, setEditor] = useState<EditorRequest | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [deleteAsk, setDeleteAsk] = useState<DeleteAsk | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false); // 動かす・元に戻すの途中
  const [actionError, setActionError] = useState<string | null>(null);
  const [picker, setPicker] = useState<PickerRequest | null>(null);
  const [moveConfirm, setMoveConfirm] = useState<MoveConfirm | null>(null);
  const lastRange = useRef<{ start: string; end: string } | null>(null);
  const requestNo = useRef(0);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
    } catch {
      // ブラウザが保存を許さない設定でも、表示はできる
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ブラウザでしか分からない値で1回だけ決める
    setView(initialView(saved, window.innerWidth));
    // 引っぱって動かすのは、パソコン（マウスが使える広い画面）だけ
    setIsDesktop(window.matchMedia("(min-width: 768px) and (pointer: fine)").matches);
  }, []);

  const load = useCallback(async (start: string, end: string) => {
    const no = ++requestNo.current;
    setLoading(true);
    setError(false);
    const res = await loadCalendarAction(start, end);
    if (no !== requestNo.current) return; // もっと新しい読み込みがある（前へ・次へを続けて押したとき）
    setLoading(false);
    if (res.ok) setEntries(res.data);
    else setError(true);
  }, []);

  // ブラウザの「戻る」で、裏に残っていた画面がまた出たときも読み直す（はじめて開いたときは onDatesSet が読む）
  useEffect(() => {
    const r = lastRange.current;
    if (r) void load(r.start, r.end);
  }, [load]);

  const onDatesSet = useCallback(
    (arg: DatesSetArg) => {
      const type = arg.view.type;
      if (type === "dayGridMonth" || type === "timeGridWeek") {
        setView(type);
        try {
          window.localStorage.setItem(VIEW_STORAGE_KEY, type);
        } catch {
          // 覚えられなくても表示はできる
        }
      }
      const prev = lastRange.current;
      if (prev && prev.start === arg.startStr && prev.end === arg.endStr) return;
      lastRange.current = { start: arg.startStr, end: arg.endStr };
      setSelected(null);
      void load(arg.startStr, arg.endStr);
    },
    [load],
  );

  const events: EventInput[] = useMemo(
    () =>
      entries.map((e) => ({
        id: e.id,
        title: e.title,
        start: e.start,
        end: e.end ?? undefined,
        allDay: e.allDay,
        backgroundColor: ENTRY_STYLE[e.type].color,
        borderColor: ENTRY_STYLE[e.type].color,
        textColor: ENTRY_STYLE[e.type].text,
        classNames: [`gc-${e.type}`],
        editable: isDesktop && isDraggable(e),
      })),
    [entries, isDesktop],
  );

  const onEventClick = useCallback(
    (arg: EventClickArg) => {
      arg.jsEvent.preventDefault();
      const entry = entries.find((e) => e.id === arg.event.id);
      if (!entry) return;
      const r = arg.el.getBoundingClientRect();
      setSelected({ entry, anchor: { top: r.top, left: r.left, right: r.right, bottom: r.bottom } });
    },
    [entries],
  );

  const closeDetail = useCallback(() => setSelected(null), []);

  const retry = () => {
    const r = lastRange.current;
    if (r) void load(r.start, r.end);
  };
  const reload = retry;

  // ---- 足す：日付・時間を押す -------------------------------------------------
  const onDateClick = useCallback(
    (arg: DateClickArg) => {
      if (busy) return;
      const w = wallClock(arg.dateStr, timeZone);
      if (!w) return;
      setActionError(null);
      setEditor({ mode: "create", date: w.date, time: arg.allDay ? null : w.time });
    },
    [busy, timeZone],
  );

  const addToday = () => {
    setActionError(null);
    setEditor({ mode: "create", date: toLocalInputs(new Date().toISOString(), timeZone).date, time: null });
  };

  // ---- 直す・消す（詳しく見る欄のボタン） ------------------------------------------
  const startEdit = (entry: Entry) => {
    const ref = entry.detail.ref;
    if (!ref) return;
    setActionError(null);
    setSelected(null); // 小窓を閉じて、入力画面をその場で開く
    if (ref.source === "series") setAsk({ purpose: "edit", entry });
    else setEditor({ mode: "edit", ref, scope: "this", done: entry.type === "done" });
  };
  const startDelete = (entry: Entry) => {
    const ref = entry.detail.ref;
    if (!ref) return;
    setActionError(null);
    setDeleteError(null);
    setSelected(null);
    if (ref.source === "series") setAsk({ purpose: "delete", entry });
    else setDeleteAsk({ entry, scope: "this", newId: crypto.randomUUID() });
  };

  async function confirmDelete() {
    if (!deleteAsk || deletePending) return;
    const ref = deleteAsk.entry.detail.ref as PlanRef;
    setDeletePending(true);
    const r = await deletePlanAction({ target: targetOf(ref), scope: deleteAsk.scope, newId: deleteAsk.newId });
    setDeletePending(false);
    if (!r.ok) {
      setDeleteError(errorMessage(r.code));
      return;
    }
    setDeleteAsk(null);
    setSelected(null);
    setToast({ message: "予定を消しました。", conflicts: [], undo: null });
    reload();
  }

  // ---- 動かす（ドラッグ） ------------------------------------------------------
  async function doMove(entry: Entry, scope: Scope, newDate: string, newTime: string | null, revert: () => void, allowUnlink = false) {
    const ref = entry.detail.ref as PlanRef;
    setBusy(true);
    setActionError(null);
    const r = await movePlanAction({ target: targetOf(ref), scope, newDate, newTime, newId: crypto.randomUUID(), allowUnlink });
    setBusy(false);
    if (!r.ok && r.code === "link_break") {
      setMoveConfirm({ entry, scope, newDate, newTime, revert, broken: r.broken ?? [] }); // 動かす前に聞く（まだ動いていない）
      return;
    }
    if (!r.ok) {
      revert(); // 元の位置に戻す
      setActionError(`動かせませんでした。予定は元の位置のままです。${errorMessage(r.code)}`);
      reload();
      return;
    }
    setSelected(null);
    setToast({ message: `予定を${dateText(newDate)}${newTime ? ` ${newTime}` : ""}に動かしました。`, conflicts: r.data.conflicts, undo: r.data.undo });
    reload();
  }

  const onEventDrop = useCallback(
    (arg: EventDropArg) => {
      const entry = entries.find((e) => e.id === arg.event.id);
      if (!entry?.detail.ref || busy) {
        arg.revert();
        return;
      }
      if (arg.event.allDay !== arg.oldEvent.allDay) {
        arg.revert();
        setActionError(errorMessage("all_day_change"));
        return;
      }
      const w = wallClock(arg.event.startStr, timeZone);
      if (!w) {
        arg.revert();
        return;
      }
      const newTime = arg.event.allDay ? null : w.time;
      if (entry.detail.ref.source === "series") {
        setAsk({ purpose: "move", entry, newDate: w.date, newTime, revert: arg.revert });
      } else {
        void doMove(entry, "this", w.date, newTime, arg.revert);
      }
    },
    // doMove は毎回同じ働き（state の setter と reload だけを使う）
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, busy, timeZone],
  );

  async function undo() {
    if (busy) return;
    if (toast?.postponeUndo) {
      setBusy(true);
      const r = await undoPostponeAction(toast.postponeUndo);
      setBusy(false);
      setToast(r.ok ? { message: "元に戻しました（予定は元の日に戻り、つながりも前の状態に戻りました）。", conflicts: [], undo: null } : null);
      if (!r.ok) setActionError(`元に戻せませんでした（予定もつながりも、動かしたあとのままです）。${errorMessage(r.code)}`);
      reload();
      return;
    }
    if (toast?.linkUndo) {
      setBusy(true);
      const r = await undoLinkAction(toast.linkUndo);
      setBusy(false);
      if (!r.ok) {
        setToast(null);
        setActionError(`元に戻せませんでした。${errorMessage(r.code)}`);
        reload();
        return;
      }
      setToast({
        message: r.data.differs
          ? "元に戻しました。ただ、その間に予定や記録が変わったため、自動のつなぎ先が前と違います。"
          : "元に戻しました。",
        conflicts: [],
        undo: null,
      });
      reload();
      return;
    }
    if (!toast?.undo) return;
    setBusy(true);
    const r = await undoMoveAction(toast.undo);
    setBusy(false);
    if (!r.ok) {
      setActionError(`元に戻せませんでした。${errorMessage(r.code)}`);
      reload();
      return;
    }
    setToast({ message: "元に戻しました。", conflicts: [], undo: null });
    reload();
  }

  // ---- つなぎ（手順2-4） --------------------------------------------------------
  async function onLink(entry: Entry, op: LinkOp) {
    if (busy) return;
    setActionError(null);
    const ref = entry.detail.ref;
    const sessionId = entry.detail.session?.id ?? null;
    if (op === "pick-session" && ref) {
      setSelected(null);
      setPicker({ mode: "session", planKey: planKeyOf(ref), startDate: ref.startDate, endDate: ref.endDate, planTitle: ref.title });
      return;
    }
    if ((op === "pick-plan" || op === "change") && sessionId) {
      setSelected(null);
      setPicker({ mode: "plan", sessionId, change: op === "change" });
      return;
    }
    if ((op === "unlink" || op === "reset") && sessionId) {
      setBusy(true);
      const r = op === "unlink" ? await unlinkAction(sessionId) : await resetLinkAction(sessionId);
      setBusy(false);
      setSelected(null);
      if (!r.ok) {
        setActionError(errorMessage(r.code));
        reload();
        return;
      }
      setToast({
        message:
          op === "unlink"
            ? "つなぎを外しました。この記録は、自動ではつながりません（記録も予定も消えていません）。"
            : r.data.after.eventId || r.data.after.seriesId
              ? "自動に戻しました。自動の判定で予定につながりました。"
              : "自動に戻しました。いまは自動でつながる予定がありません。",
        conflicts: [],
        undo: null,
        linkUndo: r.data,
      });
      reload();
    }
  }

  function pickScope(scope: Scope) {
    if (!ask) return;
    const a = ask;
    setAsk(null);
    const ref = a.entry.detail.ref as PlanRef;
    if (a.purpose === "move") void doMove(a.entry, scope, a.newDate, a.newTime, a.revert);
    else if (a.purpose === "edit") setEditor({ mode: "edit", ref, scope, done: a.entry.type === "done" });
    else setDeleteAsk({ entry: a.entry, scope, newId: crypto.randomUUID() });
  }

  function cancelAsk() {
    if (ask?.purpose === "move") ask.revert();
    setAsk(null);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2">
        <Legend />
        <button
          type="button"
          onClick={addToday}
          className="min-h-11 rounded-lg bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700"
        >
          ＋ 予定を追加
        </button>
      </div>

      {toast && (
        <div role="status" className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-100">
          <p className="font-bold">✓ {toast.message}</p>
          {toast.conflicts.length > 0 && (
            <div className="rounded bg-amber-50 p-2 text-amber-900">
              <p className="font-bold">ほかの予定と時間が重なっています（登録はしてあります）。</p>
              <ul className="list-disc pl-5">
                {toast.conflicts.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {(toast.undo || toast.linkUndo || toast.postponeUndo) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void undo()}
                className="min-h-11 rounded-lg bg-blue-600 px-4 font-bold text-white disabled:opacity-50"
              >
                {busy ? "戻しています…" : "元に戻す"}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => setToast(null)}
              className="min-h-11 rounded-lg border border-blue-300 px-4 text-blue-800 dark:text-blue-100"
            >
              閉じる
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
          {actionError}
          <button type="button" onClick={() => setActionError(null)} className="ml-2 font-bold underline">
            閉じる
          </button>
        </div>
      )}

      <div className="relative rounded-xl bg-white p-2 text-zinc-900 shadow-sm max-md:[&_.fc-toolbar-title]:whitespace-nowrap max-md:[&_.fc-toolbar-title]:text-base! max-md:[&_.fc-toolbar-title]:font-bold sm:p-3">
        {view === null ? (
          <p className="py-20 text-center text-zinc-500">読み込み中…</p>
        ) : (
          <FullCalendar
            plugins={[dayGridPlugin, timeGridPlugin, luxonPlugin, interactionPlugin]}
            initialView={view}
            initialDate={initialDate}
            timeZone={timeZone}
            locale={jaLocale}
            headerToolbar={{ left: "prev,next today", center: "title", right: "dayGridMonth,timeGridWeek" }}
            buttonText={{ today: "今日", month: "月", week: "週" }}
            height="auto"
            nowIndicator
            allDayText="終日"
            scrollTime="06:00:00"
            dayMaxEvents={3}
            moreLinkText={(n) => `ほか${n}件`}
            eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
            slotLabelFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
            views={{ timeGridWeek: { titleFormat: { month: "short", day: "numeric" }, dayHeaderContent: weekHeader } }}
            events={events}
            datesSet={onDatesSet}
            eventClick={onEventClick}
            dateClick={onDateClick}
            eventDrop={onEventDrop}
            eventDurationEditable={false}
            snapDuration="00:15:00"
          />
        )}
        {loading && view !== null && (
          <p className="absolute top-2 right-3 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600" aria-live="polite">
            読み込み中…
          </p>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
          予定と記録を読み込めませんでした。電波のよい所で、もう一度お試しください。
          <button type="button" onClick={retry} className="ml-2 font-bold underline">
            読み込み直す
          </button>
        </div>
      )}

      {selected && (
        <DetailPopup
          entry={selected.entry}
          anchor={selected.anchor}
          desktop={isDesktop}
          timeZone={timeZone}
          onClose={closeDetail}
          onEdit={() => startEdit(selected.entry)}
          onDelete={() => startDelete(selected.entry)}
          onLink={(op) => void onLink(selected.entry, op)}
          linkBusy={busy}
        />
      )}

      {editor && (
        <PlanEditor
          request={editor}
          timeZone={timeZone}
          onClose={() => setEditor(null)}
          onSaved={(message) => {
            setEditor(null);
            setSelected(null);
            setToast({ message, conflicts: [], undo: null });
            reload();
          }}
        />
      )}

      {picker && (
        <LinkPicker
          request={picker}
          timeZone={timeZone}
          onClose={() => {
            setPicker(null);
            reload();
          }}
          onLinked={(undo, message) => {
            setPicker(null);
            setToast({ message, conflicts: [], undo: null, linkUndo: undo });
            reload();
          }}
          onPostponed={(undo, message, conflicts) => {
            setPicker(null);
            setToast({ message, conflicts, undo: null, postponeUndo: undo });
            reload();
          }}
        />
      )}

      {moveConfirm && (
        <Sheet
          title="予定を動かす"
          onClose={
            busy
              ? undefined
              : () => {
                  moveConfirm.revert();
                  setMoveConfirm(null);
                }
          }
        >
          <BrokenLinksNotice
            broken={moveConfirm.broken}
            timeZone={timeZone}
            pending={busy}
            confirmLabel="外れてもよいので動かす"
            onConfirm={() => {
              const m = moveConfirm;
              setMoveConfirm(null);
              void doMove(m.entry, m.scope, m.newDate, m.newTime, m.revert, true);
            }}
            onCancel={() => {
              moveConfirm.revert();
              setMoveConfirm(null);
            }}
          />
        </Sheet>
      )}

      {ask && (
        <ScopeDialog
          title={ask.purpose === "edit" ? "予定を直す" : ask.purpose === "delete" ? "予定を消す" : "予定を動かす"}
          onPick={pickScope}
          onCancel={cancelAsk}
        />
      )}

      {deleteAsk && (
        <DeleteDialog
          message={deleteMessage(deleteAsk, timeZone)}
          pending={deletePending}
          error={deleteError}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleteAsk(null)}
        />
      )}

      {!loading && !error && entries.length === 0 && (
        <p className="rounded-lg bg-white p-4 text-center text-sm leading-6 text-zinc-600 shadow-sm dark:bg-zinc-900 dark:text-zinc-300">
          この期間の予定と記録はありません。
        </p>
      )}

      <p className="px-2 text-xs leading-5 text-zinc-500">
        日付や時間を押しても予定を足せます。予定を押すと中身が出て、✎ で日時やメモを直せます（🗑 で消す）。
        予定と記録のつながりは、中身の「🔗 つなぐ」「✂ 外す」「↺ 自動に戻す」で自分で直せます。
        {isDesktop ? "予定を引っぱって動かすこともできます（動かしたあと「元に戻す」もできます）。" : ""}
        筋トレと運動記録は、それぞれの記録画面で入れるとここに出ます。予定を直したり消したりしても、記録は変わりません。
      </p>

      <nav className="flex flex-wrap gap-2 px-2 text-sm">
        <Link href="/record" className="rounded-lg border border-emerald-600 px-3 py-2 font-bold text-emerald-700 dark:text-emerald-400">
          筋トレを記録する
        </Link>
        <Link href="/activities" className="rounded-lg border border-violet-600 px-3 py-2 font-bold text-violet-700 dark:text-violet-300">
          運動記録
        </Link>
        <Link href="/" className="rounded-lg border border-zinc-300 px-3 py-2 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200">
          ホームへ
        </Link>
      </nav>
    </div>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-700 dark:text-zinc-300" aria-label="色と記号の見方">
      {LEGEND.map((t) => (
        <li key={t} className="flex items-center gap-1">
          <span
            className="inline-flex h-5 min-w-5 items-center justify-center rounded px-1 text-[11px] font-bold"
            style={{ backgroundColor: ENTRY_STYLE[t].color, color: ENTRY_STYLE[t].text }}
            aria-hidden
          >
            {ENTRY_STYLE[t].mark}
          </span>
          {t === "done" ? "完了（予定なしの筋トレも）" : ENTRY_STYLE[t].label}
        </li>
      ))}
    </ul>
  );
}

// 週表示の日付。スマホの狭い列には「12/20(日)」が入らず隣と重なるので、曜日と日にちの2段にする（月は上の見出しに出る）
function weekHeader({ text }: DayHeaderContentArg) {
  const m = /^\d+\/(\d+)\s*[(（](.)[)）]$/.exec(text);
  if (!m) return text;
  return (
    <>
      <span className="hidden md:inline">{text}</span>
      <span className="block text-center text-sm leading-5 md:hidden">
        {m[2]}
        <br />
        {m[1]}
      </span>
    </>
  );
}

function deleteMessage(d: DeleteAsk, timeZone: string): string[] {
  const ref = d.entry.detail.ref as PlanRef;
  const when = ref.allDay
    ? ref.startDate === ref.endDate
      ? `${dateText(ref.startDate)} 終日`
      : `${dateText(ref.startDate)}〜${dateText(ref.endDate)}`
    : `${formatDay(ref.startsAt as string, timeZone)} ${formatClock(ref.startsAt as string, timeZone)}`;
  if (ref.source === "single") {
    const main = `「${ref.title}」（${when}）を消します。`;
    return d.entry.detail.hasMenu ? [main, "この予定に登録したメニューも一緒に消えます。筋トレの記録は消えません。"] : [main];
  }
  const occ = dateText(ref.occurrenceDate as string);
  if (d.scope === "this") return [`「${ref.title}」の${occ}の回だけを消します。ほかの回はそのままです。`];
  if (d.scope === "following") return [`「${ref.title}」の${occ}の回と、それより後の回を消します。前の回は残ります。`];
  return [
    `くり返しの予定「${ref.title}」を、最初の回から全部消します。`,
    "過去の回があれば、その予定（完了・未実施の印）も消えます。",
  ];
}
