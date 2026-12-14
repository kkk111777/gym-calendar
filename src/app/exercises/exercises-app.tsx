"use client";

// 自分の種目の画面：追加・直す・しまう（非表示）・戻す・消す
//
// 決まり（2026-12-14 本人の要望）
// * 自分の種目は本人だけが見られる・直せる（DB の RLS）
// * 名前を直しても、過去の記録とのつながりはそのまま（種目は番号でつながっている）
// * 記録がある種目は完全には消さず、しまう（非表示）。しまった種目は「戻す」で元に戻せる
// * 記録がない種目は消せる（消す前に確認）
import { useState } from "react";
import { EQUIPMENT_LABEL, errorMessage } from "@/lib/records/labels";
import {
  BODY_PART_LABEL,
  OWN_EXERCISE_LIMIT,
  RECORD_TYPE_LABEL,
} from "@/lib/exercises/catalog";
import type { ExerciseItem } from "@/lib/exercises/items";
import type { OwnExerciseRow } from "@/lib/exercises/own";
import {
  deleteOwnExerciseAction,
  setOwnExerciseArchivedAction,
} from "./actions";
import { ExerciseForm } from "./exercise-form";

export function ExercisesApp({ initial }: { initial: OwnExerciseRow[] }) {
  const [rows, setRows] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const active = rows.filter((r) => !r.item.archived);
  const archived = rows.filter((r) => r.item.archived);

  function replace(item: ExerciseItem) {
    setRows((cur) => {
      const old = cur.find((r) => r.item.id === item.id);
      const row = { item, setCount: old?.setCount ?? 0 };
      return old
        ? cur.map((r) => (r.item.id === item.id ? row : r))
        : [row, ...cur];
    });
  }

  return (
    <div className="mt-2 space-y-4">
      <section className="rounded-xl bg-white p-4 shadow-sm dark:bg-zinc-900">
        <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
          自分の種目
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
          共通の種目にない種目を、自分で追加できます。あなたにだけ見えます（
          {OWN_EXERCISE_LIMIT}個まで）。
        </p>
      </section>

      {notice && (
        <p
          role="status"
          className="rounded-lg border-2 border-emerald-500 bg-emerald-50 p-3 text-sm font-bold text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950 dark:text-emerald-200"
        >
          {notice}
        </p>
      )}

      {adding ? (
        <ExerciseForm
          mode="create"
          submitLabel="保存する"
          onSaved={(item) => {
            setAdding(false);
            replace(item);
            setNotice(
              `✓「${item.name}」を保存しました。記録画面の種目の一覧に出ます`,
            );
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            setNotice(null);
            setAdding(true);
          }}
          className="min-h-14 w-full rounded-xl border-2 border-dashed border-emerald-600 px-4 text-base font-bold text-emerald-700 dark:text-emerald-400"
        >
          ＋ 種目を追加する
        </button>
      )}

      <section className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
        <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
          使っている種目
          <span className="ml-2 text-sm font-normal text-zinc-500">
            {active.length}個
          </span>
        </h2>
        {active.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">
            まだありません。記録画面の「＋
            ここにない種目を追加」からも追加できます。
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {active.map((r) => (
              <OwnRow
                key={r.item.id}
                row={r}
                onChanged={replace}
                onDeleted={(id) =>
                  setRows((cur) => cur.filter((x) => x.item.id !== id))
                }
                onNotice={setNotice}
              />
            ))}
          </ul>
        )}
      </section>

      {archived.length > 0 && (
        <section className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
            しまった種目
            <span className="ml-2 text-sm font-normal text-zinc-500">
              {archived.length}個
            </span>
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            種目を選ぶ一覧には出ません。過去の記録には残っています。
          </p>
          <ul className="mt-2 space-y-2">
            {archived.map((r) => (
              <OwnRow
                key={r.item.id}
                row={r}
                onChanged={replace}
                onDeleted={(id) =>
                  setRows((cur) => cur.filter((x) => x.item.id !== id))
                }
                onNotice={setNotice}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function OwnRow({
  row,
  onChanged,
  onDeleted,
  onNotice,
}: {
  row: OwnExerciseRow;
  onChanged: (item: ExerciseItem) => void;
  onDeleted: (id: string) => void;
  onNotice: (text: string | null) => void;
}) {
  const { item, setCount } = row;
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function archive(next: boolean) {
    setBusy(true);
    setError(null);
    onNotice(null);
    try {
      const r = await setOwnExerciseArchivedAction(item.id, next);
      if (!r.ok) return setError(errorMessage(r.code));
      onChanged(r.data);
      onNotice(
        next
          ? `✓「${item.name}」をしまいました（過去の記録は残っています）`
          : `✓「${item.name}」を戻しました`,
      );
    } catch {
      setError(errorMessage("failed"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    onNotice(null);
    try {
      const r = await deleteOwnExerciseAction(item.id);
      if (!r.ok) return setError(errorMessage(r.code));
      onDeleted(item.id);
      onNotice(`✓「${item.name}」を消しました`);
    } catch {
      setError(errorMessage("failed"));
    } finally {
      setBusy(false);
    }
  }

  if (mode === "edit") {
    return (
      <li>
        <ExerciseForm
          mode="edit"
          editing={item}
          equipmentLocked={setCount > 0}
          onSaved={(updated) => {
            setMode("view");
            onChanged(updated);
            onNotice(
              `✓「${updated.name}」を直しました${setCount > 0 ? "（過去の記録もこの名前で出ます）" : ""}`,
            );
          }}
          onCancel={() => setMode("view")}
        />
      </li>
    );
  }

  const small =
    "min-h-11 rounded-lg px-3 text-sm font-bold disabled:opacity-50";
  return (
    <li className="rounded-lg border border-zinc-200 p-2 dark:border-zinc-700">
      <p className="text-base font-bold text-zinc-900 dark:text-zinc-50">
        {item.name}
      </p>
      <p className="mt-0.5 text-xs text-zinc-500">
        {EQUIPMENT_LABEL[item.equipment]}・
        {item.bodyPart ? BODY_PART_LABEL[item.bodyPart] : "部位なし"}・
        {RECORD_TYPE_LABEL[item.baseRecordType]}・
        {item.forGym && item.forHome
          ? "ジム・自宅"
          : item.forHome
            ? "自宅"
            : "ジム"}
        ・記録 {setCount}セット
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMode("edit")}
          disabled={busy}
          className={`${small} border border-zinc-400 text-zinc-800 dark:border-zinc-500 dark:text-zinc-100`}
        >
          ✎ 直す
        </button>
        {item.archived ? (
          <button
            type="button"
            onClick={() => archive(false)}
            disabled={busy}
            className={`${small} border border-emerald-600 text-emerald-700 dark:text-emerald-400`}
          >
            {busy ? "処理中…" : "↩ 戻す"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => archive(true)}
            disabled={busy}
            className={`${small} border border-zinc-400 text-zinc-700 dark:border-zinc-500 dark:text-zinc-200`}
          >
            {busy ? "処理中…" : "しまう（非表示）"}
          </button>
        )}
        {setCount === 0 && (
          <button
            type="button"
            onClick={() => setMode("delete")}
            disabled={busy}
            className={`${small} border border-red-400 text-red-700 dark:border-red-700 dark:text-red-300`}
          >
            🗑 消す
          </button>
        )}
      </div>
      {setCount > 0 && !item.archived && (
        <p className="mt-1 text-xs text-zinc-500">
          記録があるので消せません。使わないときは「しまう」にしてください。
        </p>
      )}
      {mode === "delete" && (
        <div className="mt-2 rounded-lg bg-red-50 p-3 dark:bg-red-950">
          <p className="text-sm font-bold text-red-800 dark:text-red-200">
            「{item.name}」を消しますか？元には戻せません。
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={remove}
              disabled={busy}
              className="min-h-12 rounded-lg bg-red-600 font-bold text-white disabled:opacity-50"
            >
              {busy ? "消しています…" : "消す"}
            </button>
            <button
              type="button"
              onClick={() => setMode("view")}
              disabled={busy}
              className="min-h-12 rounded-lg border border-zinc-300 font-bold text-zinc-700 dark:border-zinc-600 dark:text-zinc-200"
            >
              やめる
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </li>
  );
}
