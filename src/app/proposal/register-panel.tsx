"use client";
// 登録の前に、種目・重さ・回数・セット数を直す画面（手順3-4-②）。「カレンダーに登録する」を押すまで、何も保存しない
import Link from "next/link";
import { useRef, useState } from "react";
import { buildMenu, draftOf, draftTime, type DraftItem } from "@/lib/menu/draft";
import type { CandidateView, ProposalView } from "@/lib/menu/view";
import { registerProposalAction } from "./actions";
import { MenuEditor } from "./menu-editor";
import { Card, Notice, SUB, TimeBox } from "./parts";

type FullView = Extract<ProposalView, { empty: false }>;

const ERROR: Record<string, string> = {
  proposal_past: "この日時はもう過ぎています。「やめる」で戻って、画面を読み込み直してください。",
  calendar_event_limit: "予定の数が上限になっています。いらない予定を消してから、もう一度試してください。",
  not_logged_in: "ログインが切れています。ログインし直してください。",
  bad_input: "入力の形が正しくありません。数字を確かめてください。",
};
const RETRY = "登録できたか確認できませんでした。電波のよい所で、もう一度「登録する」を押してください（何度押しても、予定は1件だけです）。";

export function RegisterPanel({ view, cand, eventId, onCancel }: { view: FullView; cand: CandidateView; eventId: string; onCancel: () => void }) {
  const [start] = useState(() => draftOf(cand.plan));
  const [items, setItems] = useState<DraftItem[]>(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ already: boolean } | null>(null);
  const busy = useRef(false); // 画面が変わる前の連打も止める

  const change = (next: DraftItem[]) => {
    setItems(next);
    // 直しはじめたら、前に出した赤い知らせを消す
    setErrors({});
    setMessage(null);
  };

  const save = async (allowOverlap: boolean) => {
    if (busy.current) return;
    const m = buildMenu(view, cand, items);
    setMessage(null);
    setConflicts(null);
    if (!m.ok) {
      setErrors(m.errors);
      setMessage(m.errors.all ?? "赤い文字のところを直してください。");
      return;
    }
    busy.current = true;
    setSaving(true);
    try {
      const r = await registerProposalAction({ eventId, startsAt: cand.key, endsAt: cand.endsAt, menu: m.menu, allowOverlap });
      if (r.ok) setDone({ already: r.already });
      else if (r.code === "overlap") setConflicts(r.conflicts ?? []);
      else setMessage(ERROR[r.code] ?? RETRY);
    } catch {
      setMessage(RETRY);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  if (done) {
    return (
      <div className="mt-4 space-y-4" role="status">
        <Card title="✓ カレンダーに登録しました">
          <p className="text-base font-bold">{cand.label}</p>
          {done.already && <p className={SUB}>前に押した分が、もう登録されていました。メニューが思ったとおりか、下のボタンで確かめてください。</p>}
          <Link href={`/proposal/${eventId}`} className="flex min-h-14 items-center justify-center rounded-xl bg-emerald-600 px-4 text-lg font-bold text-white hover:bg-emerald-700">
            📋 登録したメニューを見る
          </Link>
          <Link href="/calendar" className="flex min-h-12 items-center justify-center rounded-xl border-2 border-emerald-600 px-4 font-bold text-emerald-800 dark:text-emerald-300">
            カレンダーを見る
          </Link>
        </Card>
      </div>
    );
  }

  const time = draftTime(items, view.exercises, cand.plan.cardio?.text, cand.plan.time.limit);
  return (
    <div className="mt-4 space-y-4">
      <Card title="登録の前に確認">
        <p className="text-base font-bold">{cand.label}</p>
        <p className={SUB}>種目・順番・重さ・回数・セット数を変えられます。このままでよければ、下の「カレンダーに登録する」を押してください。登録したあとも、予定の「メニューを見る」から直せます。</p>
      </Card>

      <MenuEditor items={items} start={start} options={view.exercises} defaults={view.defaults} errors={errors} disabled={saving} onChange={change} />
      {time && <TimeBox time={time} over="このままでも登録できます。" />}

      {message && (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
          {message}
        </p>
      )}
      {conflicts ? (
        <Notice>
          <div role="alert">
            <p className="font-bold">同じ日のジムか、時間が重なる予定があります。まだ登録していません。</p>
            <ul className="mt-1 list-disc pl-5">
              {conflicts.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          </div>
          <button type="button" disabled={saving} onClick={() => void save(true)} className="mt-3 min-h-12 w-full rounded-xl border-2 border-amber-700 px-4 font-bold disabled:opacity-50">
            {saving ? "登録しています…" : "このまま登録する"}
          </button>
        </Notice>
      ) : (
        <button type="button" disabled={saving} onClick={() => void save(false)} className="min-h-14 w-full rounded-xl bg-emerald-600 px-4 text-lg font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
          {saving ? "登録しています…" : "カレンダーに登録する"}
        </button>
      )}
      <button type="button" disabled={saving} onClick={onCancel} className="min-h-12 w-full rounded-xl border-2 border-zinc-400 px-4 font-bold text-zinc-700 disabled:opacity-50 dark:text-zinc-200">
        やめる（登録しないで戻る）
      </button>
    </div>
  );
}
