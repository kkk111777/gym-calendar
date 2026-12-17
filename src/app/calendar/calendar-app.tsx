"use client";

// カレンダーの画面（フェーズ2 手順2-2、2026-12-17 本人承認）：見るだけ。予定を足す・直す・動かすのは手順2-3
//
// 決まり
// * 最初は、スマホなら「週」、パソコンなら「月」。切り替えたら、その表示をブラウザに覚えておく（DB には保存しない）
// * 「今日」と前へ・次へのボタン。見ている期間の分だけ読み込む
// * 色と記号で見分ける（青📅予定／緑✓完了・予定なしの筋トレ／赤✕未実施／紫🏃運動記録／灰⛔空いていない時間）
// * 予定と記録がつながっているときは1つだけ出す
// * 押すと中身（時刻・メモ・記録の内容）を出し、記録の画面へ移れる
// * 時刻は設定の時間帯（例：Asia/Tokyo）で見せる。スマホの時間帯が違っても同じ
import FullCalendar from "@fullcalendar/react";
import type { DatesSetArg, EventClickArg, EventInput } from "@fullcalendar/core";
import jaLocale from "@fullcalendar/core/locales/ja";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import luxonPlugin from "@fullcalendar/luxon3";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ENTRY_STYLE,
  LEGEND,
  VIEW_STORAGE_KEY,
  initialView,
  type CalendarView,
  type Entry,
} from "@/lib/calendar/entries";
import { formatClock, formatDay } from "@/lib/records/time";
import { loadCalendarAction } from "./actions";

export function CalendarApp({ timeZone }: { timeZone: string }) {
  // どちらの表示で始めるかは、画面の幅とブラウザの記憶で決まる＝ブラウザで開いてから決める
  const [view, setView] = useState<CalendarView | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<Entry | null>(null);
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
      })),
    [entries],
  );

  const onEventClick = useCallback(
    (arg: EventClickArg) => {
      arg.jsEvent.preventDefault();
      setSelected(entries.find((e) => e.id === arg.event.id) ?? null);
    },
    [entries],
  );

  const retry = () => {
    const r = lastRange.current;
    if (r) void load(r.start, r.end);
  };

  return (
    <div className="space-y-3">
      <Legend />

      <div className="relative rounded-xl bg-white p-2 text-zinc-900 shadow-sm sm:p-3">
        {view === null ? (
          <p className="py-20 text-center text-zinc-500">読み込み中…</p>
        ) : (
          <FullCalendar
            plugins={[dayGridPlugin, timeGridPlugin, luxonPlugin]}
            initialView={view}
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
            events={events}
            datesSet={onDatesSet}
            eventClick={onEventClick}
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

      {selected && <DetailPanel entry={selected} timeZone={timeZone} onClose={() => setSelected(null)} />}

      {!loading && !error && entries.length === 0 && (
        <p className="rounded-lg bg-white p-4 text-center text-sm leading-6 text-zinc-600 shadow-sm dark:bg-zinc-900 dark:text-zinc-300">
          この期間の予定と記録はありません。
        </p>
      )}

      <p className="px-2 text-xs leading-5 text-zinc-500">
        予定の追加・変更は、次の更新でできるようになります（いまは見るだけ）。筋トレと運動記録は、それぞれの記録画面で入れるとここに出ます。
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
    <ul className="flex flex-wrap gap-x-3 gap-y-1 px-2 text-xs text-zinc-700 dark:text-zinc-300" aria-label="色と記号の見方">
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

function DetailPanel({ entry, timeZone, onClose }: { entry: Entry; timeZone: string; onClose: () => void }) {
  const d = entry.detail;
  const style = ENTRY_STYLE[entry.type];
  return (
    <section
      className="rounded-xl border-l-8 bg-white p-4 shadow-sm dark:bg-zinc-900"
      style={{ borderLeftColor: style.color }}
      aria-live="polite"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
          <span aria-hidden>{style.mark} </span>
          {d.heading}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-lg border border-zinc-300 px-3 py-1 text-sm text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
        >
          閉じる
        </button>
      </div>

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
            {d.linkMode === "manual" && <Row label="つなぎ方">自分でつないだ記録</Row>}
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
      </dl>

      <div className="mt-4 flex flex-wrap gap-2 text-sm">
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
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-20 shrink-0 font-bold text-zinc-500">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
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
