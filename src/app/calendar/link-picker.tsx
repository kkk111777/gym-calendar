"use client";

// 予定と記録をつなぐ一覧（フェーズ2 手順2-4、2026-12-19 本人承認）
//
// * 予定から「記録とつなぐ」：その予定の日（日をまたぐ予定は翌日も）に始めた筋トレの記録
//     開始時刻・ジム／自宅・種目数・セット数・おもな種目名
// * 記録から「予定とつなぐ」「つなぎ先を変更する」：その記録の日のジム予定
//     予定名・開始〜終了・いまのつながり
// * ほかと「自分でつないだ」ものは選べない（理由を出す）
// * 自動でつながっているものは選べる。選ぶと、いまの相手を外してこちらにつなぎ、外れた相手は自動で判定し直す
// * つなぎ先の変更は1回の操作（外してからつなぎ直さない）。失敗しても元のつながりは残る
import { useEffect, useState } from "react";
import { offsetText, POSTPONE_DAYS, type LinkUndo, type PlanChoice, type PlanKey, type PostponeChoice, type SessionChoice } from "@/lib/calendar/links";
import type { PostponeUndo } from "@/lib/calendar/postpone";
import { formatClock, formatDay } from "@/lib/records/time";
import { linkAction, planChoicesAction, postponeLinkAction, sessionChoicesAction } from "./actions";
import { Sheet, errorMessage } from "./plan-editor";

export type PickerRequest =
  | { mode: "session"; planKey: PlanKey; startDate: string; endDate: string; planTitle: string }
  | { mode: "plan"; sessionId: string; change: boolean };

export function LinkPicker({
  request,
  timeZone,
  onClose,
  onLinked,
  onPostponed,
}: {
  request: PickerRequest;
  timeZone: string;
  onClose: () => void;
  onLinked: (undo: LinkUndo, message: string) => void;
  onPostponed: (undo: PostponeUndo, message: string, conflicts: string[]) => void;
}) {
  const [sessions, setSessions] = useState<SessionChoice[] | null>(null);
  const [plans, setPlans] = useState<PlanChoice[] | null>(null);
  const [postpone, setPostpone] = useState<PostponeChoice[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null); // 押した行
  const [error, setError] = useState<string | null>(null);
  const [reloadNo, setReloadNo] = useState(0);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (request.mode === "session") {
        const r = await sessionChoicesAction({ key: request.planKey, startDate: request.startDate, endDate: request.endDate });
        if (!alive) return;
        if (r.ok) setSessions(r.data.choices);
        else setLoadError(errorMessage(r.code));
      } else {
        const r = await planChoicesAction(request.sessionId);
        if (!alive) return;
        if (r.ok) {
          setPlans(r.data.choices);
          setPostpone(request.change ? [] : r.data.postpone);
        }
        else setLoadError(errorMessage(r.code));
      }
    };
    void run();
    return () => {
      alive = false;
    };
  }, [request, reloadNo]);

  async function pick(rowId: string, sessionId: string, key: PlanKey, message: string) {
    if (pending) return;
    setPending(rowId);
    setError(null);
    const r = await linkAction({ sessionId, key });
    setPending(null);
    if (!r.ok) {
      setError(errorMessage(r.code));
      setSessions(null);
      setPlans(null);
      setReloadNo((n) => n + 1); // いまの状態を読み直す
      return;
    }
    onLinked(r.data, message);
  }

  // 前倒し・延期：別の日の予定を、この記録の日に動かしてつなぐ
  async function postponeTo(rowId: string, sessionId: string, key: PlanKey) {
    if (pending) return;
    setPending(rowId);
    setError(null);
    const r = await postponeLinkAction({ sessionId, key, newId: crypto.randomUUID() });
    setPending(null);
    if (!r.ok) {
      setError(`動かせませんでした（予定もつながりも変わっていません）。${errorMessage(r.code)}`);
      setPlans(null);
      setPostpone([]);
      setReloadNo((n) => n + 1);
      return;
    }
    onPostponed(
      r.data.undo,
      `「${r.data.title}」を${shortDate(r.data.fromDate)}から${shortDate(r.data.toDate)}に動かして、この記録とつなぎました。`,
      r.data.conflicts,
    );
  }

  const title =
    request.mode === "session" ? "記録とつなぐ" : request.change ? "つなぎ先を変更する" : "予定とつなぐ";

  return (
    <Sheet title={title} onClose={pending ? undefined : onClose}>
      <p className="mb-3 text-sm leading-6 text-zinc-600 dark:text-zinc-300">
        {request.mode === "session"
          ? `「${request.planTitle}」とつなぐ筋トレの記録を選んでください（その日の記録だけ出ます）。`
          : "この記録とつなぐジム予定を選んでください（記録の日の予定だけ出ます）。"}
        選ぶと「自分でつないだ」状態になり、あとで記録や予定を足しても自動の判定では変わりません。「自動に戻す」を押すと、自動の判定に戻ります。
      </p>

      {error && (
        <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {loadError && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}
      {!loadError && sessions === null && plans === null && <p className="py-8 text-center text-zinc-500">読み込み中…</p>}

      {sessions && sessions.length === 0 && (
        <Empty>
          この予定の日に、筋トレの記録はありません。
          <br />
          記録画面で記録を入れると、ここに出ます（ジムの記録なら自動でつながることもあります）。
        </Empty>
      )}
      {plans && plans.length === 0 && (
        <Empty>
          この記録の日に、ジム予定はありません。
          {postpone.length > 0 ? (
            <>
              <br />
              別の日の予定をこの日に前倒し・延期したいときは、下の「別の日の予定を移動してつなぐ（前倒し・延期）」から選んでください。
            </>
          ) : (
            <>
              <br />
              カレンダーで「＋ 予定を追加」からその日に予定を入れると、つなげるようになります。
            </>
          )}
        </Empty>
      )}

      <ul className="space-y-2">
        {sessions?.map((c) => {
          const s = c.session;
          const rowId = s.id;
          const when = `${formatDay(s.startedAt, timeZone)} ${formatClock(s.startedAt, timeZone)}〜`;
          return (
            <li key={rowId}>
              <ChoiceButton
                disabled={!c.selectable || pending !== null}
                pending={pending === rowId}
                onClick={() =>
                  request.mode === "session" &&
                  void pick(rowId, s.id, request.planKey, `「${request.planTitle}」と${when}の記録をつなぎました。`)
                }
              >
                <span className="font-bold">
                  {when}（{s.location === "home" ? "自宅" : "ジム"}）
                </span>
                <span className="text-xs text-zinc-600 dark:text-zinc-300">
                  {s.setCount === 0
                    ? "セットはまだありません"
                    : `${s.exerciseNames.length}種目・${s.setCount}セット（${shortNames(s.exerciseNames)}）`}
                </span>
                <Status
                  state={c.state}
                  text={
                    c.state === "current"
                      ? "いまこの予定とつながっています"
                      : c.state === "manual_other"
                        ? `選べません：「${c.otherPlanTitle}」と自分でつないであります。先にそちらを外してください`
                        : c.state === "auto_other"
                          ? `いまは「${c.otherPlanTitle}」と自動でつながっています。選ぶとこちらにつなぎ直し、「${c.otherPlanTitle}」はほかの記録と自動でつながるか判定し直します`
                          : c.state === "off"
                            ? "自分で外した記録です（選ぶと、こちらにつなぎます）"
                            : "どの予定ともつながっていません"
                  }
                />
              </ChoiceButton>
            </li>
          );
        })}

        {plans?.map((c) => {
          const p = c.plan;
          const rowId = `${p.key.eventId ?? p.key.seriesId}:${p.key.occurrenceDate ?? ""}`;
          const time = rangeText(p.startsAt, p.endsAt, timeZone);
          const other = c.otherStartedAt ? `${formatClock(c.otherStartedAt, timeZone)}〜の記録` : "ほかの記録";
          return (
            <li key={rowId}>
              <ChoiceButton
                disabled={!c.selectable || pending !== null}
                pending={pending === rowId}
                onClick={() =>
                  request.mode === "plan" &&
                  void pick(rowId, request.sessionId, p.key, `この記録を「${p.title}」（${time}）につなぎました。`)
                }
              >
                <span className="font-bold">{p.title}</span>
                <span className="text-xs text-zinc-600 dark:text-zinc-300">{time}</span>
                <Status
                  state={c.state}
                  text={
                    c.state === "current"
                      ? "いまこの記録とつながっています"
                      : c.state === "manual_other"
                        ? `選べません：${other}と自分でつないであります。先にそちらを外してください`
                        : c.state === "auto_other"
                          ? `いまは${other}と自動でつながっています。選ぶとこの記録につなぎ直し、${other}はほかの予定と自動でつながるか判定し直します`
                          : "どの記録ともつながっていません"
                  }
                />
              </ChoiceButton>
            </li>
          );
        })}
      </ul>

      {request.mode === "plan" && postpone.length > 0 && (
        <section className="mt-6 border-t border-zinc-200 pt-4 dark:border-zinc-700">
          <h3 className="font-bold">別の日の予定を移動してつなぐ（前倒し・延期）</h3>
          <p className="mt-1 mb-3 text-sm leading-6 text-zinc-600 dark:text-zinc-300">
            予定の日とは別の日にトレーニングしたとき（前の日の予定なら延期、後の日の予定なら前倒し）だけ使います。選んだ予定は時刻と長さはそのままで、この記録の日に移ります（元の日には残らず、赤✕も付きません）。繰り返しの予定は、その回だけ動き、ほかの週は変わりません。ほかの予定と重なるときは、動かしたあとに知らせます。前後{POSTPONE_DAYS}日の、どの記録ともつながっていない予定が、近い順に出ます。
          </p>
          <ul className="space-y-2">
            {postpone.map((c) => {
              const p = c.plan;
              const rowId = `pp:${p.key.eventId ?? p.key.seriesId}:${p.key.occurrenceDate ?? ""}`;
              return (
                <li key={rowId}>
                  <ChoiceButton
                    disabled={pending !== null}
                    pending={pending === rowId}
                    pendingText="動かしています…"
                    onClick={() => request.mode === "plan" && void postponeTo(rowId, request.sessionId, p.key)}
                  >
                    <span className="font-bold">{p.title}</span>
                    <span className="text-xs text-zinc-600 dark:text-zinc-300">
                      {rangeText(p.startsAt, p.endsAt, timeZone)}（{offsetText(c.offsetDays)}）
                    </span>
                    <span className="text-xs leading-5 text-blue-800 dark:text-blue-300">
                      <span aria-hidden>📅→ </span>この記録の日に動かしてつなぐ
                    </span>
                  </ChoiceButton>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <button
        type="button"
        disabled={pending !== null}
        onClick={onClose}
        className="mt-4 min-h-12 w-full rounded-lg border border-zinc-300 px-4 text-zinc-700 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200"
      >
        やめる
      </button>
    </Sheet>
  );
}

function ChoiceButton({
  disabled,
  pending,
  pendingText = "つないでいます…",
  onClick,
  children,
}: {
  disabled: boolean;
  pending: boolean;
  pendingText?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-busy={pending}
      className="flex w-full flex-col items-start gap-1 rounded-lg border border-zinc-300 px-4 py-3 text-left hover:bg-zinc-50 disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:opacity-70 dark:border-zinc-700 dark:hover:bg-zinc-800 dark:disabled:bg-zinc-800/60"
    >
      {children}
      {pending && <span className="text-xs font-bold text-blue-700">{pendingText}</span>}
    </button>
  );
}

function Status({ state, text }: { state: string; text: string }) {
  const mark = state === "manual_other" ? "🔒" : state === "current" ? "🔗" : state === "auto_other" ? "⚙" : state === "off" ? "✂" : "○";
  const color =
    state === "manual_other"
      ? "text-red-700 dark:text-red-300"
      : state === "auto_other"
        ? "text-amber-800 dark:text-amber-300"
        : "text-zinc-600 dark:text-zinc-300";
  return (
    <span className={`text-xs leading-5 ${color}`}>
      <span aria-hidden>{mark} </span>
      {text}
    </span>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-zinc-50 p-4 text-sm leading-6 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">{children}</p>;
}

function shortNames(names: string[]) {
  return names.length <= 3 ? names.join("、") : `${names.slice(0, 3).join("、")} ほか${names.length - 3}`;
}

function rangeText(startIso: string, endIso: string, timeZone: string) {
  const sd = formatDay(startIso, timeZone);
  const ed = formatDay(endIso, timeZone);
  const st = formatClock(startIso, timeZone);
  const et = formatClock(endIso, timeZone);
  return sd === ed ? `${sd} ${st}〜${et}` : `${sd} ${st} 〜 ${ed} ${et}`;
}

function shortDate(d: string) {
  return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
}
