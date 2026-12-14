"use client";

// 自分の種目を作る・直すフォーム（記録画面の「＋ ここにない種目を追加」と、自分の種目の画面で共通）
//
// * 入れるもの：名前・器具・部位・記録方法・場所（ジム／自宅）
// * 記録方法と場所は、器具を選ぶと自動で決まる（自分で選んだあとは変えない）
// * 同じ種目がもうあるときは「その種目を使う」、しまってあれば「戻して使う」を出す
import { useState } from "react";
import type { Equipment, Location } from "@/lib/records/workout";
import { EQUIPMENT_LABEL, errorMessage } from "@/lib/records/labels";
import {
  BODY_PART_LABEL,
  BODY_PARTS,
  defaultRecordType,
  NAME_MAX,
  RECORD_TYPE_HINT,
  RECORD_TYPE_LABEL,
  RECORD_TYPES,
  type BodyPart,
  type RecordType,
} from "@/lib/exercises/catalog";
import type { ExerciseItem } from "@/lib/exercises/items";
import {
  checkOwnExercise,
  type Conflict,
  type OwnExerciseInput,
} from "@/lib/exercises/own";
import {
  createOwnExerciseAction,
  setOwnExerciseArchivedAction,
  updateOwnExerciseAction,
} from "./actions";

const EQUIPMENTS = Object.keys(EQUIPMENT_LABEL) as Equipment[];
type Place = "gym" | "home" | "both";

function defaultPlace(equipment: Equipment, location: Location | null): Place {
  if (location === "home") return "both";
  return equipment === "bodyweight" || equipment === "dumbbell"
    ? "both"
    : "gym";
}

export function ExerciseForm({
  mode,
  initialName = "",
  editing,
  location = null,
  equipmentLocked = false,
  onSaved,
  onUseExisting,
  onCancel,
  submitLabel,
}: {
  mode: "create" | "edit";
  submitLabel?: string;
  initialName?: string;
  editing?: ExerciseItem;
  location?: Location | null; // 記録画面で今いる場所（作るときの場所の初めの値）
  equipmentLocked?: boolean; // 記録がある種目は器具を変えられない
  onSaved: (item: ExerciseItem) => void;
  onUseExisting?: (id: string) => void; // ぶつかった種目（しまっていない）を使う
  onCancel: () => void;
}) {
  const [id] = useState(() => editing?.id ?? crypto.randomUUID());
  const [name, setName] = useState(editing?.name ?? initialName.trim());
  const [equipment, setEquipment] = useState<Equipment | null>(
    editing?.equipment ?? null,
  );
  const [bodyPart, setBodyPart] = useState<BodyPart | null>(
    editing?.bodyPart ?? null,
  );
  const [recordType, setRecordType] = useState<RecordType | null>(
    editing?.baseRecordType ?? null,
  );
  const [typeTouched, setTypeTouched] = useState(mode === "edit");
  const [place, setPlace] = useState<Place | null>(
    editing
      ? editing.forGym === false
        ? "home"
        : editing.forHome
          ? "both"
          : "gym"
      : null,
  );
  const [placeTouched, setPlaceTouched] = useState(mode === "edit");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);

  function pickEquipment(e: Equipment) {
    setEquipment(e);
    if (!typeTouched) setRecordType(defaultRecordType(e));
    if (!placeTouched) setPlace(defaultPlace(e, location));
  }

  const input: OwnExerciseInput | null =
    equipment && bodyPart && recordType && place
      ? {
          name,
          equipment,
          bodyPart,
          recordType,
          forGym: place !== "home",
          forHome: place !== "gym",
        }
      : null;
  const problem = !name.trim()
    ? "名前を入れてください。"
    : !equipment
      ? "器具を選んでください。"
      : !bodyPart
        ? "部位を選んでください。"
        : input
          ? checkOwnExercise(input)
          : "記録方法と場所を選んでください。";

  async function save() {
    if (saving || problem || !input) return;
    setSaving(true);
    setError(null);
    setConflict(null);
    try {
      const r =
        mode === "create"
          ? await createOwnExerciseAction(id, input)
          : await updateOwnExerciseAction(id, input);
      if (r.ok) return onSaved(r.data);
      if (r.code === "duplicate" && "conflict" in r)
        return setConflict(r.conflict);
      setError(errorMessage(r.code));
    } catch {
      setError(errorMessage("failed"));
    } finally {
      setSaving(false);
    }
  }

  async function restore(c: Conflict) {
    setSaving(true);
    setError(null);
    try {
      const r = await setOwnExerciseArchivedAction(c.id, false);
      if (!r.ok) return setError(errorMessage(r.code));
      onSaved(r.data);
    } catch {
      setError(errorMessage("failed"));
    } finally {
      setSaving(false);
    }
  }

  const chip = (on: boolean) =>
    `min-h-11 rounded-lg px-2 text-sm font-bold disabled:opacity-50 ${on ? "bg-emerald-600 text-white" : "border border-zinc-300 bg-white text-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"}`;

  return (
    <div className="space-y-4 rounded-xl border-2 border-emerald-600 bg-white p-3 shadow-sm dark:bg-zinc-900">
      <p className="text-base font-bold text-zinc-900 dark:text-zinc-50">
        {mode === "create" ? "自分の種目を追加する" : "自分の種目を直す"}
        <span className="ml-2 text-xs font-normal text-zinc-500">
          （あなたにだけ見えます）
        </span>
      </p>

      <label className="block">
        <span className="text-sm text-zinc-600 dark:text-zinc-300">名前</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={NAME_MAX}
          disabled={saving}
          placeholder="例：ケーブルプルオーバー"
          className="mt-1 block min-h-12 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50"
        />
      </label>

      <fieldset>
        <legend className="text-sm text-zinc-600 dark:text-zinc-300">
          器具
          {equipmentLocked && (
            <span className="ml-1 text-xs">
              （記録があるので変えられません）
            </span>
          )}
        </legend>
        <div className="mt-1 grid grid-cols-4 gap-2">
          {EQUIPMENTS.map((e) => (
            <button
              key={e}
              type="button"
              aria-pressed={equipment === e}
              onClick={() => pickEquipment(e)}
              disabled={saving || equipmentLocked}
              className={chip(equipment === e)}
            >
              {EQUIPMENT_LABEL[e]}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm text-zinc-600 dark:text-zinc-300">
          主に鍛える部位
        </legend>
        <div className="mt-1 grid grid-cols-3 gap-2">
          {BODY_PARTS.map((b) => (
            <button
              key={b}
              type="button"
              aria-pressed={bodyPart === b}
              onClick={() => setBodyPart(b)}
              disabled={saving}
              className={chip(bodyPart === b)}
            >
              {BODY_PART_LABEL[b]}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm text-zinc-600 dark:text-zinc-300">
          記録方法
          <span className="ml-1 text-xs">
            （器具を選ぶと自動で決まります。変えてもOK）
          </span>
        </legend>
        <div className="mt-1 grid gap-2">
          {RECORD_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={recordType === t}
              onClick={() => {
                setRecordType(t);
                setTypeTouched(true);
              }}
              disabled={saving}
              className={`${chip(recordType === t)} py-2 text-left`}
            >
              <span className="block text-base">{RECORD_TYPE_LABEL[t]}</span>
              <span className="block text-xs font-normal">
                {RECORD_TYPE_HINT[t]}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm text-zinc-600 dark:text-zinc-300">
          どこでやる？
        </legend>
        <div className="mt-1 grid grid-cols-3 gap-2">
          {(["gym", "home", "both"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={place === p}
              onClick={() => {
                setPlace(p);
                setPlaceTouched(true);
              }}
              disabled={saving}
              className={chip(place === p)}
            >
              {p === "gym" ? "ジム" : p === "home" ? "自宅" : "両方"}
            </button>
          ))}
        </div>
      </fieldset>

      {conflict && (
        <div
          role="alert"
          className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100"
        >
          <p className="font-bold">
            {conflict.archived
              ? `「${conflict.name}」（${EQUIPMENT_LABEL[conflict.equipment]}）は、しまった種目にあります。`
              : `「${conflict.name}」（${EQUIPMENT_LABEL[conflict.equipment]}）がもうあります${conflict.isOwn ? "（自分の種目）" : ""}。`}
          </p>
          <p className="mt-1 text-xs">
            全角・半角、ひらがな・カタカナ、空白の違いは同じ名前とみなします。器具が違えば別の種目として作れます。
          </p>
          {conflict.archived ? (
            <button
              type="button"
              onClick={() => restore(conflict)}
              disabled={saving}
              className="mt-2 min-h-11 w-full rounded-lg bg-emerald-600 font-bold text-white disabled:opacity-50"
            >
              {saving ? "処理中…" : "戻して使う"}
            </button>
          ) : (
            onUseExisting &&
            mode === "create" && (
              <button
                type="button"
                onClick={() => onUseExisting(conflict.id)}
                disabled={saving}
                className="mt-2 min-h-11 w-full rounded-lg bg-emerald-600 font-bold text-white disabled:opacity-50"
              >
                その種目を使う
              </button>
            )
          )}
        </div>
      )}

      {problem && !conflict && (
        <p className="text-sm text-zinc-500">{problem}</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={save}
          disabled={saving || !!problem}
          className="min-h-12 rounded-lg bg-emerald-600 font-bold text-white disabled:opacity-50"
        >
          {saving
            ? "保存中…"
            : (submitLabel ??
              (mode === "create" ? "保存して記録する" : "直して保存"))}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="min-h-12 rounded-lg border border-zinc-300 font-bold text-zinc-700 dark:border-zinc-600 dark:text-zinc-200"
        >
          やめる
        </button>
      </div>
    </div>
  );
}
