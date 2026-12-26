"use client";
// 種目・重さ・回数（時間）・セット数を直す部品。登録の前（RegisterPanel）と、登録したあと（EditPanel）で同じものを使う
import { useRef } from "react";
import { usesReps, usesWeight } from "@/lib/exercises/catalog";
import { LIMITS, moveItem, newItem, originLine, type DraftItem, type ExerciseOption, type ItemDefaults } from "@/lib/menu/draft";
import { SUB, Tag } from "./parts";

const SELECT = "min-h-11 w-full rounded-lg border border-zinc-300 bg-white px-2 text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50";
const INPUT = "h-11 w-16 rounded-lg border border-zinc-300 bg-white text-center text-lg font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50";
const SMALL = "min-h-11 min-w-11 rounded-lg bg-zinc-100 text-xl font-bold text-zinc-800 disabled:opacity-40 dark:bg-zinc-800 dark:text-zinc-100";

export function MenuEditor({
  items,
  start,
  options,
  defaults,
  errors,
  disabled,
  onChange,
}: {
  items: DraftItem[];
  start: DraftItem[]; // 直しはじめたときの内容。種目を元に戻したとき、重さや理由も戻すため
  options: ExerciseOption[];
  defaults: ItemDefaults;
  errors: Record<string, string>;
  disabled: boolean;
  onChange: (items: DraftItem[]) => void;
}) {
  const count = useRef(0);
  const used = new Set(items.map((d) => d.exerciseId));
  const patch = (key: string, p: Partial<DraftItem>) => onChange(items.map((d) => (d.key === key ? { ...d, ...p } : d)));
  const make = (id: string, key: string): DraftItem | null => {
    const back = start.find((d) => d.exerciseId === id);
    if (back) return { ...back, key };
    const o = options.find((e) => e.id === id);
    return o ? newItem(o, defaults, key) : null;
  };
  const swap = (key: string, id: string) => {
    const made = make(id, key);
    if (made) onChange(items.map((d) => (d.key === key ? made : d)));
  };
  const add = (id: string) => {
    const made = make(id, `n${++count.current}`);
    if (made) onChange([...items, made]);
  };

  return (
    <>
      <ol className="space-y-3">
        {items.map((d, i) => (
          <li key={d.key} className="space-y-3 rounded-2xl bg-white p-4 text-sm text-zinc-800 shadow-sm dark:bg-zinc-900 dark:text-zinc-100">
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1">
                <span className="font-bold">{i + 1}. 種目</span> {!d.origin && <Tag>自分で選んだ</Tag>}
              </p>
              <Bump label={`${d.name}を上へ`} mark="↑" disabled={disabled || i === 0} onClick={() => onChange(moveItem(items, i, -1))} />
              <Bump label={`${d.name}を下へ`} mark="↓" disabled={disabled || i === items.length - 1} onClick={() => onChange(moveItem(items, i, 1))} />
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(items.filter((x) => x.key !== d.key))}
                aria-label={`${d.name}を外す`}
                className="min-h-11 rounded-lg border border-red-600 px-3 font-bold text-red-700 disabled:opacity-40 dark:text-red-300"
              >
                外す
              </button>
            </div>
            <select className={SELECT} aria-label={`${i + 1}番目の種目`} value={d.exerciseId} disabled={disabled} onChange={(e) => swap(d.key, e.target.value)}>
              {!options.some((o) => o.id === d.exerciseId) && <option value={d.exerciseId}>{d.name}</option>}
              {options
                .filter((e) => e.id === d.exerciseId || !used.has(e.id))
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>

            {d.type === "reps_only" && <p>重さ：自重</p>}
            {usesWeight(d.type) && (
              <>
                <div className="flex items-center gap-2">
                  <span className="w-14">{d.type === "assisted_reps" ? "補助" : "重さ"}</span>
                  <Bump label={`${d.name}の重さを減らす`} mark="−" disabled={disabled} onClick={() => patch(d.key, { weight: bumpText(d.weight, -d.step, d.step) })} />
                  <NumberBox label={`${d.name}の重さ（kg）`} value={d.weight} decimal disabled={disabled} onChange={(weight) => patch(d.key, { weight })} />
                  <span>kg</span>
                  <Bump label={`${d.name}の重さを増やす`} mark="＋" disabled={disabled} onClick={() => patch(d.key, { weight: bumpText(d.weight, d.step, d.step) })} />
                </div>
                {d.type === "assisted_reps" && <p className={SUB}>補助の重さです。軽いほど、きつくなります。</p>}
                {d.weight.trim() === "" && <p className={SUB}>空のままなら「重さは自分で選ぶ」になります。</p>}
              </>
            )}

            <div className="flex items-center gap-2">
              <span className="w-14">{usesReps(d.type) ? "回数" : "時間"}</span>
              <NumberBox label={`${d.name}の${usesReps(d.type) ? "回数（少ないほう）" : "時間（短いほう・秒）"}`} value={d.repsMin} disabled={disabled} onChange={(repsMin) => patch(d.key, { repsMin })} />
              <span>〜</span>
              <NumberBox label={`${d.name}の${usesReps(d.type) ? "回数（多いほう）" : "時間（長いほう・秒）"}`} value={d.repsMax} disabled={disabled} onChange={(repsMax) => patch(d.key, { repsMax })} />
              <span>{usesReps(d.type) ? "回" : "秒"}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-14">セット</span>
              <Bump label={`${d.name}のセット数を減らす`} mark="−" disabled={disabled} onClick={() => patch(d.key, { sets: bumpText(d.sets, -1, 1) })} />
              <NumberBox label={`${d.name}のセット数`} value={d.sets} disabled={disabled} onChange={(sets) => patch(d.key, { sets })} />
              <span>セット</span>
              <Bump label={`${d.name}のセット数を増やす`} mark="＋" disabled={disabled} onClick={() => patch(d.key, { sets: bumpText(d.sets, 1, 1) })} />
            </div>
            {d.origin && <p className={SUB}>提案：{originLine(d)}</p>}
            {errors[d.key] && (
              <p role="alert" className="font-bold text-red-700 dark:text-red-300">
                {errors[d.key]}
              </p>
            )}
          </li>
        ))}
      </ol>

      {items.length < LIMITS.items && (
        <label className="block rounded-2xl bg-white p-4 text-sm font-bold text-zinc-800 shadow-sm dark:bg-zinc-900 dark:text-zinc-100">
          ＋ 種目を足す
          <select className={`mt-1 font-normal ${SELECT}`} value="" disabled={disabled} onChange={(e) => add(e.target.value)}>
            <option value="">選んでください</option>
            {options
              .filter((e) => !used.has(e.id))
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
          </select>
        </label>
      )}
    </>
  );
}

function bumpText(text: string, d: number, min: number): string {
  const n = Number(text);
  const base = Number.isFinite(n) ? n : 0;
  return String(Math.max(min, Math.round((base + d) * 100) / 100));
}

function Bump({ label, mark, disabled, onClick }: { label: string; mark: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={SMALL}>
      {mark}
    </button>
  );
}

function NumberBox({ label, value, decimal, disabled, onChange }: { label: string; value: string; decimal?: boolean; disabled: boolean; onChange: (v: string) => void }) {
  return (
    <input
      className={INPUT}
      aria-label={label}
      value={value}
      inputMode={decimal ? "decimal" : "numeric"}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value.replace(decimal ? /[^0-9.]/g : /[^0-9]/g, ""))}
    />
  );
}
