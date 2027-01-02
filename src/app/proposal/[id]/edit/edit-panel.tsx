"use client";
// 登録したメニューを直す。「保存する」を押すまで、何も変わらない
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { buildItems, draftOfSaved, draftTime, type DraftItem, type ExerciseOption, type ItemDefaults, type SavedItem } from "@/lib/menu/draft";
import { updateMenuAction } from "../../actions";
import { MenuEditor } from "../../menu-editor";
import { Card, SUB, TimeBox } from "../../parts";

const ERROR: Record<string, string> = {
  changed_elsewhere: "このメニューは、別の画面で先に直されています。上書きしないように、保存を止めました。「やめる」で戻ると、今の内容を見られます。",
  not_found: "このメニューは見つかりませんでした（予定が消された可能性があります）。",
  not_logged_in: "ログインが切れています。ログインし直してください。",
  bad_input: "入力の形が正しくありません。数字を確かめてください。",
};
const RETRY = "保存できたか確認できませんでした。電波のよい所で、もう一度「保存する」を押してください。";

type Props = {
  eventId: string;
  label: string;
  items: SavedItem[];
  revision: number;
  options: ExerciseOption[];
  defaults: ItemDefaults;
  cardio: string | undefined;
  limit: number; // 予定の長さ（分）
};

// Next.js は前の画面を裏に残すので、そのままだと「やめる」で捨てた変更や、前の「登録しました」が残る。
// 開き直すたびに新しく始める（ブラウザの「戻る」のときだけ、前の続きを見せる）
export function EditPanel(props: Props) {
  const { bfcacheId } = useRouter();
  return <Editor key={`${bfcacheId}:${props.revision}`} {...props} />;
}

function Editor({ eventId, label, items: saved, revision, options, defaults, cardio, limit }: Props) {
  const router = useRouter();
  const [start] = useState(() => draftOfSaved(saved, options));
  const [items, setItems] = useState<DraftItem[]>(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false); // 画面が変わる前の連打も止める
  const time = draftTime(items, options, cardio, limit);

  const change = (next: DraftItem[]) => {
    setItems(next);
    setErrors({});
    setMessage(null);
  };

  const save = async () => {
    if (busy.current) return;
    const r = buildItems(items);
    setMessage(null);
    if (!r.ok) {
      setErrors(r.errors);
      setMessage(r.errors.all ?? "赤い文字のところを直してください。");
      return;
    }
    busy.current = true;
    setSaving(true);
    try {
      const res = await updateMenuAction({ eventId, items: r.items, revision, minutes: time?.total });
      if (res.ok) {
        router.replace(`/proposal/${eventId}`);
        return; // 画面が変わるまで、押せないままにする
      }
      setMessage(ERROR[res.code] ?? RETRY);
    } catch {
      setMessage(RETRY);
    }
    busy.current = false;
    setSaving(false);
  };

  return (
    <div className="mt-4 space-y-4">
      <Card title="このジムのメニュー">
        <p className="text-base font-bold">{label}</p>
        <p className={SUB}>「保存する」を押すまで変わりません。予定の日時と、筋トレの記録は変わりません。</p>
      </Card>
      <MenuEditor items={items} start={start} options={options} defaults={defaults} errors={errors} disabled={saving} onChange={change} />
      {time && <TimeBox time={time} over="予定の長さは変わりません。このままでも保存できます。" />}
      {message && (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
          {message}
        </p>
      )}
      <button type="button" disabled={saving} onClick={() => void save()} className="min-h-14 w-full rounded-xl bg-emerald-600 px-4 text-lg font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
        {saving ? "保存しています…" : "保存する"}
      </button>
      <Link href={`/proposal/${eventId}`} replace className="flex min-h-12 items-center justify-center rounded-xl border-2 border-zinc-400 px-4 font-bold text-zinc-700 dark:text-zinc-200">
        やめる（変えないで戻る）
      </Link>
    </div>
  );
}
