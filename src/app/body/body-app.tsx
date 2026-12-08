"use client";

// 体重・体組成の画面（入力・いまの値・体型・基準値・過去の測定・設定）
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  DEVICE_MAKERS,
  DEVICE_MAKER_LABEL,
  type BodyPatch,
  type BodyProfileRow,
  type DeviceMaker,
} from "@/lib/body/data";
import {
  SCALE_VERDICT_LABEL,
  ageAt,
  evaluateRecord,
  fmt,
  summarize,
  type BodyRecord,
  type MuscleKind,
  type ProfileSex,
  type ScaleVerdict,
} from "@/lib/body/judge";
import { DIGITS } from "@/lib/body/standards";
import { deleteBodyAction, getBodyRecordAction, saveBodyAction, saveProfileAction } from "./actions";
import { BodyTypeCard, CurrentValues, ReferenceTables, SourceList, dayLabel, deviceLabel, yearDayLabel } from "./body-view";

const ERROR_TEXT: Record<string, string> = {
  weight_required: "新しい日は体重を入れてください",
  future_date: "未来の日付には記録できません",
  muscle_over_weight: "筋肉量は体重より軽い値にしてください",
  bad_weight: "体重は20〜300kg、小数2けたまでで入れてください",
  bad_body_fat: "体脂肪率は1〜75%、小数1けたまでで入れてください",
  bad_height: "身長は100〜250cm、小数1けたまでで入れてください",
  bad_muscle: "筋肉の値が範囲外です（筋肉量5〜150kg・骨格筋率5〜60%・SMI 2〜20）",
  bad_model: "機種名は1〜50文字で入れてください",
  bad_birth_month: "生年月が正しくありません",
  bad_date: "日付が正しくありません",
  nothing_changed: "変えた項目がありません",
  not_logged_in: "ログインし直してください",
};
const errorText = (code: string) => ERROR_TEXT[code] ?? "保存できませんでした。電波のよい所で、もう一度押してください。";

const MUSCLE_LABEL: Record<MuscleKind, { title: string; unit: string; digits: number }> = {
  muscle_mass_kg: { title: "筋肉量", unit: "kg", digits: 1 },
  skeletal_muscle_pct: { title: "骨格筋率", unit: "%", digits: 1 },
  smi: { title: "SMI（四肢の筋肉量÷身長²）", unit: "kg/m²", digits: 2 },
};
const KINDS: MuscleKind[] = ["muscle_mass_kg", "skeletal_muscle_pct", "smi"];

// 入力欄の1項目：value＝入力中の文字、remove＝「この項目を消す」を押した
type Field = { value: string; remove: boolean };
type Form = {
  date: string;
  original: BodyRecord | null; // その日の記録（なければ新しい日）
  weight: Field;
  bodyFat: Field;
  height: Field;
  maker: Field;
  model: Field;
  muscles: Record<MuscleKind, Field>;
  verdict: Field; // 筋肉量kgにつける体組成計の判定
};

const str = (v: number | null | undefined, digits?: number) =>
  v === null || v === undefined ? "" : digits === undefined ? String(v) : Number(v).toFixed(digits);
const field = (value = ""): Field => ({ value, remove: false });

function formFor(date: string, rec: BodyRecord | null, profile: BodyProfileRow, last: BodyRecord | null): Form {
  if (rec) {
    const mv = (k: MuscleKind) => rec.muscles.find((m) => m.kind === k);
    return {
      date,
      original: rec,
      weight: field(str(rec.weightKg)),
      bodyFat: field(str(rec.bodyFatPct)),
      height: field(str(rec.heightCm)),
      maker: field(rec.deviceMaker ?? ""),
      model: field(rec.deviceModel ?? ""),
      muscles: {
        muscle_mass_kg: field(str(mv("muscle_mass_kg")?.value)),
        skeletal_muscle_pct: field(str(mv("skeletal_muscle_pct")?.value)),
        smi: field(str(mv("smi")?.value)),
      },
      verdict: field(mv("muscle_mass_kg")?.scaleVerdict ?? ""),
    };
  }
  // 新しい日：測定値は空（前回の値は参考に出すだけ）。身長は設定、機器は前回と同じものを入れておく
  return {
    date,
    original: null,
    weight: field(),
    bodyFat: field(),
    height: field(str(profile.heightCm)),
    maker: field(last?.deviceMaker ?? ""),
    model: field(last?.deviceModel ?? ""),
    muscles: { muscle_mass_kg: field(), skeletal_muscle_pct: field(), smi: field() },
    verdict: field(),
  };
}

const toNum = (s: string) => (s.trim() === "" ? null : Number(s.trim()));

// フォームから「変える項目だけ」を作る。空のまま＝送らない（そのまま）、「消す」＝null を送る
function buildPatch(f: Form): BodyPatch | string {
  const o = f.original;
  const p: BodyPatch = {};
  const numField = (fl: Field, cur: number | null | undefined): number | null | undefined => {
    if (fl.remove) return cur === null || cur === undefined ? undefined : null;
    const n = toNum(fl.value);
    if (n === null) return undefined;
    if (Number.isNaN(n)) return NaN;
    return cur !== null && cur !== undefined && Number(cur) === n ? undefined : n;
  };
  const w = numField({ ...f.weight, remove: false }, o?.weightKg);
  if (w !== undefined) p.weight_kg = w as number;
  if (!o && w === undefined) return "weight_required";
  const bf = numField(f.bodyFat, o?.bodyFatPct);
  if (bf !== undefined) p.body_fat_pct = bf;
  const h = numField(f.height, o?.heightCm);
  if (h !== undefined) p.height_cm = h;
  const txt = (fl: Field, cur: string | null | undefined): string | null | undefined => {
    if (fl.remove) return cur ? null : undefined;
    const t = fl.value.trim();
    if (t === "") return cur ? undefined : undefined;
    return t === (cur ?? "") ? undefined : t;
  };
  const mk = txt(f.maker, o?.deviceMaker);
  if (mk !== undefined) p.device_maker = mk as DeviceMaker | null;
  const md = txt(f.model, o?.deviceModel);
  if (md !== undefined) p.device_model = md;

  const muscles: NonNullable<BodyPatch["muscles"]> = {};
  for (const k of KINDS) {
    const cur = o?.muscles.find((m) => m.kind === k);
    const fl = f.muscles[k];
    if (fl.remove) {
      if (cur) muscles[k] = null;
      continue;
    }
    const n = toNum(fl.value);
    const verdict = k === "muscle_mass_kg" && f.verdict.value ? (f.verdict.value as ScaleVerdict) : null;
    if (n === null) {
      // 値はそのまま、判定だけ変えたとき
      if (k === "muscle_mass_kg" && cur && (cur.scaleVerdict ?? null) !== verdict) {
        muscles[k] = { value: cur.value, scale_verdict: verdict };
      }
      continue;
    }
    if (Number.isNaN(n)) return "bad_muscle";
    if (!cur || Number(cur.value) !== n || (k === "muscle_mass_kg" && (cur.scaleVerdict ?? null) !== verdict)) {
      muscles[k] = k === "muscle_mass_kg" ? { value: n, scale_verdict: verdict } : { value: n };
    }
  }
  if (Object.keys(muscles).length > 0) p.muscles = muscles;
  for (const v of [p.weight_kg, p.body_fat_pct, p.height_cm]) if (typeof v === "number" && Number.isNaN(v)) return "bad_input";
  return p;
}

const sortDesc = (rs: BodyRecord[]) => [...rs].sort((a, b) => (a.measuredOn < b.measuredOn ? 1 : a.measuredOn > b.measuredOn ? -1 : 0));

export function BodyApp({
  initialProfile,
  initialRecords,
  today,
}: {
  initialProfile: BodyProfileRow;
  initialRecords: BodyRecord[];
  today: string;
}) {
  const [profile, setProfile] = useState(initialProfile);
  const [records, setRecords] = useState(() => sortDesc(initialRecords));
  const [form, setForm] = useState<Form>(() =>
    formFor(today, initialRecords.find((r) => r.measuredOn === today) ?? null, initialProfile, sortDesc(initialRecords)[0] ?? null),
  );
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const evals = useMemo(
    () => records.map((r) => evaluateRecord(r, { birthMonth: profile.birthMonth, sex: profile.sex })),
    [records, profile.birthMonth, profile.sex],
  );
  const summary = useMemo(() => summarize(evals), [evals]);
  const ageNow = ageAt(profile.birthMonth, today);
  const missing = [!profile.heightCm && "身長", !profile.birthMonth && "生年月", !profile.sex && "性別"].filter(Boolean);

  // 前回の値（参考表示。新しい日のときだけ）
  const prevBefore = (date: string) => records.find((r) => r.measuredOn < date) ?? null;
  const ref = form.original ? null : prevBefore(form.date);
  const lastWith = (pick: (r: BodyRecord) => number | null | undefined) => {
    const r = records.find((x) => x.measuredOn < form.date && pick(x) !== null && pick(x) !== undefined);
    return r ? { value: pick(r) as number, date: r.measuredOn } : null;
  };

  function changeDate(date: string) {
    setMessage(null);
    if (!date || date > today) {
      setForm((f) => ({ ...f, date }));
      return;
    }
    const local = records.find((r) => r.measuredOn === date) ?? null;
    const oldest = records[records.length - 1]?.measuredOn;
    if (local || !oldest || date >= oldest) {
      setForm(formFor(date, local, profile, prevBefore(date) ?? records[0] ?? null));
      return;
    }
    // 読み込んだ範囲より古い日は、その日だけ読みにいく
    startTransition(async () => {
      const r = await getBodyRecordAction(date);
      setForm(formFor(date, r.ok ? r.data : null, profile, records[records.length - 1] ?? null));
    });
  }

  function save() {
    setMessage(null);
    if (form.date > today) return setMessage({ ok: false, text: errorText("future_date") });
    const patch = buildPatch(form);
    if (typeof patch === "string") return setMessage({ ok: false, text: errorText(patch) });
    if (Object.keys(patch).length === 0) return setMessage({ ok: false, text: errorText("nothing_changed") });
    startTransition(async () => {
      const r = await saveBodyAction(form.date, patch);
      if (!r.ok) {
        setMessage({ ok: false, text: errorText(r.code) }); // 入力は残す
        return;
      }
      const next = sortDesc([...records.filter((x) => x.measuredOn !== r.data.measuredOn), r.data]);
      setRecords(next);
      setForm(formFor(r.data.measuredOn, r.data, profile, null));
      setMessage({
        ok: true,
        text: `✓ ${dayLabel(r.data.measuredOn)}の記録を${form.original ? "更新" : "保存"}しました（体重 ${fmt(r.data.weightKg, 1)}kg${
          r.data.bodyFatPct !== null ? `・体脂肪率 ${fmt(r.data.bodyFatPct, 1)}%` : ""
        }${r.data.muscles.length ? `・筋肉の指標${r.data.muscles.length}つ` : ""}）`,
      });
    });
  }

  function remove(rec: BodyRecord) {
    if (!window.confirm(`${yearDayLabel(rec.measuredOn)}の測定（体重・体脂肪率・筋肉の値すべて）を消します。よろしいですか？`)) return;
    setMessage(null);
    startTransition(async () => {
      const r = await deleteBodyAction(rec.id);
      if (!r.ok) return setMessage({ ok: false, text: "消せませんでした。電波のよい所で、もう一度押してください。" });
      const next = records.filter((x) => x.id !== rec.id);
      setRecords(next);
      if (form.date === rec.measuredOn) setForm(formFor(rec.measuredOn, null, profile, next.find((x) => x.measuredOn < rec.measuredOn) ?? null));
      setMessage({ ok: true, text: `✓ ${dayLabel(rec.measuredOn)}の測定を消しました` });
    });
  }

  function edit(rec: BodyRecord) {
    setMessage(null);
    setForm(formFor(rec.measuredOn, rec, profile, null));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const set = (k: "weight" | "bodyFat" | "height" | "maker" | "model" | "verdict", fl: Partial<Field>) =>
    setForm((f) => ({ ...f, [k]: { ...f[k], ...fl } }));
  const setMuscle = (k: MuscleKind, fl: Partial<Field>) =>
    setForm((f) => ({ ...f, muscles: { ...f.muscles, [k]: { ...f.muscles[k], ...fl } } }));

  const stepWeight = (d: number) => {
    const base = toNum(form.weight.value) ?? form.original?.weightKg ?? ref?.weightKg ?? 60;
    if (Number.isNaN(base)) return;
    set("weight", { value: (Math.round((base + d) * 10) / 10).toFixed(1) });
  };

  const isEdit = form.original !== null;

  return (
    <div className="space-y-4">
      {missing.length > 0 && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          {missing.join("・")}が未入力です。記録はできますが、判定には必要です。下の「設定」から入れられます。
        </p>
      )}

      {/* ---- 入力 ---- */}
      <section className="rounded-xl bg-white p-4 shadow-sm dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold">{isEdit ? "この日の記録を直す" : "測定を記録する"}</h2>
          <input
            type="date"
            value={form.date}
            max={today}
            min="2000-01-01"
            onChange={(e) => changeDate(e.target.value)}
            className="min-h-11 rounded-lg border border-zinc-300 px-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
            aria-label="測定日"
          />
        </div>
        {isEdit ? (
          <p className="mt-2 rounded bg-sky-50 p-2 text-xs text-sky-900 dark:bg-sky-950 dark:text-sky-100">
            {dayLabel(form.date)}の記録があります。変えた項目だけ更新します。空にした項目は消えません（消すときは「消す」を押します）。
          </p>
        ) : (
          <p className="mt-2 text-xs text-zinc-500">1日1件。測った項目だけ入れてください。灰色の「前回」は参考で、保存されません。</p>
        )}

        {/* 体重 */}
        <label className="mt-3 block text-sm font-bold" htmlFor="w">
          体重（kg）<span className="ml-1 text-xs font-normal text-red-600">必須</span>
        </label>
        <div className="mt-1 flex items-center gap-2">
          <button type="button" onClick={() => stepWeight(-0.1)} className="min-h-12 min-w-12 rounded-lg border border-zinc-300 text-xl font-bold dark:border-zinc-700" aria-label="0.1kg減らす">
            −
          </button>
          <input
            id="w"
            inputMode="decimal"
            value={form.weight.value}
            onChange={(e) => set("weight", { value: e.target.value })}
            placeholder={ref ? `前回 ${fmt(ref.weightKg, 1)}` : "例 65.0"}
            className="min-h-12 w-full rounded-lg border border-zinc-300 px-3 text-center text-xl tabular-nums dark:border-zinc-700 dark:bg-zinc-800"
          />
          <button type="button" onClick={() => stepWeight(0.1)} className="min-h-12 min-w-12 rounded-lg border border-zinc-300 text-xl font-bold dark:border-zinc-700" aria-label="0.1kg増やす">
            ＋
          </button>
        </div>
        {ref && !isEdit && <p className="mt-1 text-xs text-zinc-500">前回 {fmt(ref.weightKg, 1)}kg（{dayLabel(ref.measuredOn)}）</p>}

        {/* 体脂肪率 */}
        <NumberField
          id="bf"
          label="体脂肪率（%）"
          optional
          fieldState={form.bodyFat}
          hasOriginal={form.original?.bodyFatPct !== null && form.original?.bodyFatPct !== undefined}
          reference={isEdit ? null : lastWith((r) => r.bodyFatPct)}
          digits={1}
          onChange={(fl) => set("bodyFat", fl)}
        />

        {/* 筋肉・機器・身長 */}
        <details className="mt-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-700" open={isEdit && (form.original?.muscles.length ?? 0) > 0}>
          <summary className="min-h-8 cursor-pointer text-sm font-bold">筋肉・機器・身長（任意）</summary>
          <p className="mt-2 text-xs text-zinc-500">体組成計に出る項目だけ入れてください。筋肉の指標は、同じ日にいくつ入れてもかまいません。</p>
          {KINDS.map((k) => (
            <div key={k}>
              <NumberField
                id={k}
                label={`${MUSCLE_LABEL[k].title}（${MUSCLE_LABEL[k].unit}）`}
                optional
                fieldState={form.muscles[k]}
                hasOriginal={!!form.original?.muscles.find((m) => m.kind === k)}
                reference={isEdit ? null : lastWith((r) => r.muscles.find((m) => m.kind === k)?.value)}
                digits={MUSCLE_LABEL[k].digits}
                onChange={(fl) => setMuscle(k, fl)}
              />
              {k === "muscle_mass_kg" && !form.muscles[k].remove && (
                <label className="mt-1 flex items-center gap-2 text-xs">
                  体組成計の判定
                  <select
                    value={form.verdict.value}
                    onChange={(e) => set("verdict", { value: e.target.value })}
                    className="min-h-10 rounded border border-zinc-300 px-2 dark:border-zinc-700 dark:bg-zinc-800"
                  >
                    <option value="">記録しない</option>
                    {(["low", "normal", "high", "unknown"] as ScaleVerdict[]).map((v) => (
                      <option key={v} value={v}>
                        {SCALE_VERDICT_LABEL[v]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          ))}

          <p className="mt-4 text-sm font-bold">測定機器（任意）</p>
          <p className="text-xs text-zinc-500">SMIはタニタ、骨格筋率はオムロンの値のときだけ判定します。前回比は同じ機器どうしで出します。</p>
          <div className="mt-1 flex gap-2">
            <select
              value={form.maker.remove ? "" : form.maker.value}
              onChange={(e) => set("maker", { value: e.target.value, remove: e.target.value === "" && !!form.original?.deviceMaker })}
              className="min-h-11 rounded-lg border border-zinc-300 px-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
              aria-label="メーカー"
            >
              <option value="">メーカー未入力</option>
              {DEVICE_MAKERS.map((m) => (
                <option key={m} value={m}>
                  {DEVICE_MAKER_LABEL[m]}
                </option>
              ))}
            </select>
            <input
              value={form.model.value}
              onChange={(e) => set("model", { value: e.target.value, remove: false })}
              maxLength={50}
              placeholder="機種（例 RD-917L）"
              className="min-h-11 w-full rounded-lg border border-zinc-300 px-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
              aria-label="機種"
            />
          </div>
          {form.original?.deviceModel && (
            <RemoveToggle on={form.model.remove} onClick={() => set("model", { remove: !form.model.remove })} label="機種名" />
          )}

          <NumberField
            id="h"
            label="測定時の身長（cm）"
            optional
            fieldState={form.height}
            hasOriginal={form.original?.heightCm !== null && form.original?.heightCm !== undefined}
            reference={null}
            digits={1}
            onChange={(fl) => set("height", fl)}
            hint={isEdit ? "この記録のBMI・FFMIに使う身長です" : "設定の身長を入れています。記録ごとに保存するので、あとで設定を変えても過去のBMIは変わりません"}
          />
        </details>

        <button
          type="button"
          onClick={save}
          disabled={pending}
          className="mt-4 min-h-14 w-full rounded-xl bg-emerald-600 text-lg font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {pending ? "保存中…" : isEdit ? "この日の記録を更新する" : "記録する"}
        </button>
        {message && (
          <p
            role={message.ok ? "status" : "alert"}
            className={`mt-3 rounded-lg p-3 text-sm ${
              message.ok
                ? "border-2 border-emerald-500 bg-emerald-50 font-bold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
                : "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-200"
            }`}
          >
            {message.text}
          </p>
        )}
      </section>

      {/* ---- いまの値 ---- */}
      <h2 className="pt-2 text-base font-bold">いまの値</h2>
      <p className="-mt-3 text-xs text-zinc-500">測らなかった項目は、最後に測った日の値を出しています。判定はその日の記録だけで行います。</p>
      <CurrentValues summary={summary} />
      <BodyTypeCard summary={summary} />

      {/* ---- 開いたときだけ ---- */}
      <Fold title="年代別の基準値を見る">
        <ReferenceTables age={ageNow} sex={profile.sex === "male" || profile.sex === "female" ? profile.sex : null} />
      </Fold>
      <Fold title={`過去の測定（${records.length}件）`}>
        <HistoryList records={records} onEdit={edit} onDelete={remove} pending={pending} />
      </Fold>
      <Fold title="設定（身長・生年月・性別）" open={missing.length > 0 && records.length === 0}>
        <ProfileForm profile={profile} onSaved={(p) => setProfile((cur) => ({ ...cur, ...p }))} today={today} />
      </Fold>
      <Fold title="出典と注意">
        <SourceList />
      </Fold>

      <p className="text-xs text-zinc-500">判定は目安です。医学的な診断ではありません。体調が気になるときは医師に相談してください。</p>
      <div className="flex gap-3 text-sm">
        <Link href="/" className="font-bold text-emerald-700 underline dark:text-emerald-400">
          ホームへ
        </Link>
        <Link href="/record" className="font-bold text-emerald-700 underline dark:text-emerald-400">
          筋トレの記録へ
        </Link>
      </div>
    </div>
  );
}

function Fold({ title, children, open }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details className="rounded-xl bg-white p-4 shadow-sm dark:bg-zinc-900" open={open}>
      <summary className="min-h-8 cursor-pointer text-sm font-bold">{title}</summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

function RemoveToggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className="mt-1 min-h-9 text-xs font-bold text-red-700 underline dark:text-red-300">
      {on ? `${label}を消すのをやめる` : `この日の${label}を消す`}
    </button>
  );
}

function NumberField({
  id,
  label,
  optional,
  fieldState,
  hasOriginal,
  reference,
  digits,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  optional?: boolean;
  fieldState: Field;
  hasOriginal: boolean;
  reference: { value: number; date: string } | null;
  digits: number;
  onChange: (f: Partial<Field>) => void;
  hint?: string;
}) {
  return (
    <div className="mt-3">
      <label className="block text-sm font-bold" htmlFor={id}>
        {label}
        {optional && <span className="ml-1 text-xs font-normal text-zinc-500">任意</span>}
      </label>
      {fieldState.remove ? (
        <p className="mt-1 rounded bg-red-50 p-2 text-sm text-red-800 line-through dark:bg-red-950 dark:text-red-200">
          保存すると、この日の値を消します
        </p>
      ) : (
        <input
          id={id}
          inputMode="decimal"
          value={fieldState.value}
          onChange={(e) => onChange({ value: e.target.value })}
          placeholder={reference ? `前回 ${fmt(reference.value, digits)}` : ""}
          className="mt-1 min-h-11 w-full rounded-lg border border-zinc-300 px-3 tabular-nums dark:border-zinc-700 dark:bg-zinc-800"
        />
      )}
      {reference && !fieldState.remove && (
        <p className="mt-1 text-xs text-zinc-500">
          前回 {fmt(reference.value, digits)}（{dayLabel(reference.date)}）。参考で、保存されません
        </p>
      )}
      {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
      {hasOriginal && <RemoveToggle on={fieldState.remove} onClick={() => onChange({ remove: !fieldState.remove })} label="値" />}
    </div>
  );
}

function HistoryList({
  records,
  onEdit,
  onDelete,
  pending,
}: {
  records: BodyRecord[];
  onEdit: (r: BodyRecord) => void;
  onDelete: (r: BodyRecord) => void;
  pending: boolean;
}) {
  const [shown, setShown] = useState(20);
  if (records.length === 0) return <p className="text-sm text-zinc-500">まだ記録がありません。</p>;
  return (
    <div>
      <p className="text-xs text-zinc-500">過去の日付の記録は、上の入力欄で日付を変えると追加できます。</p>
      <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
        {records.slice(0, shown).map((r) => (
          <li key={r.id} className="py-3">
            <p className="text-sm font-bold">{yearDayLabel(r.measuredOn)}</p>
            <p className="text-sm tabular-nums">
              体重 {fmt(r.weightKg, DIGITS.weight)}kg
              {r.bodyFatPct !== null && ` ／ 体脂肪率 ${fmt(r.bodyFatPct, DIGITS.bodyFat)}%`}
              {r.muscles.map((m) => ` ／ ${MUSCLE_LABEL[m.kind].title.replace(/（.*）/, "")} ${fmt(m.value, MUSCLE_LABEL[m.kind].digits)}${MUSCLE_LABEL[m.kind].unit}${m.scaleVerdict ? `（${SCALE_VERDICT_LABEL[m.scaleVerdict]}）` : ""}`)}
            </p>
            <p className="text-xs text-zinc-500">
              {deviceLabel(r.deviceMaker, r.deviceModel)} ／ 身長 {r.heightCm !== null ? `${fmt(r.heightCm, 1)}cm` : "未入力"}
            </p>
            <div className="mt-1 flex gap-2">
              <button type="button" onClick={() => onEdit(r)} className="min-h-10 rounded-lg border border-zinc-300 px-3 text-sm font-bold dark:border-zinc-700">
                ✎ 直す
              </button>
              <button
                type="button"
                onClick={() => onDelete(r)}
                disabled={pending}
                className="min-h-10 rounded-lg border border-red-300 px-3 text-sm font-bold text-red-700 dark:border-red-800 dark:text-red-300"
              >
                🗑 消す
              </button>
            </div>
          </li>
        ))}
      </ul>
      {records.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + 20)} className="mt-2 min-h-11 w-full rounded-lg border border-zinc-300 text-sm font-bold dark:border-zinc-700">
          もっと見る
        </button>
      )}
    </div>
  );
}

function ProfileForm({
  profile,
  onSaved,
  today,
}: {
  profile: BodyProfileRow;
  onSaved: (p: { heightCm: number | null; birthMonth: string | null; sex: ProfileSex | null }) => void;
  today: string;
}) {
  const [height, setHeight] = useState(str(profile.heightCm));
  const [birth, setBirth] = useState(profile.birthMonth ? profile.birthMonth.slice(0, 7) : "");
  const [sex, setSex] = useState<string>(profile.sex ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    setMsg(null);
    const h = toNum(height);
    if (h !== null && Number.isNaN(h)) return setMsg({ ok: false, text: errorText("bad_height") });
    const p = { heightCm: h, birthMonth: birth ? `${birth}-01` : null, sex: (sex || null) as ProfileSex | null };
    startTransition(async () => {
      const r = await saveProfileAction(p);
      if (!r.ok) return setMsg({ ok: false, text: errorText(r.code) });
      onSaved(p);
      setMsg({ ok: true, text: "✓ 設定を保存しました" });
    });
  }

  return (
    <div className="space-y-3 text-sm">
      <label className="block">
        <span className="font-bold">身長（cm）</span>
        <input
          inputMode="decimal"
          value={height}
          onChange={(e) => setHeight(e.target.value)}
          placeholder="例 170.0"
          className="mt-1 min-h-11 w-full rounded-lg border border-zinc-300 px-3 dark:border-zinc-700 dark:bg-zinc-800"
        />
        <span className="text-xs text-zinc-500">これから記録する測定に写して使います（過去の記録の身長は変わりません）</span>
      </label>
      <label className="block">
        <span className="font-bold">生年月</span>
        <input
          type="month"
          value={birth}
          min="1900-01"
          max={today.slice(0, 7)}
          onChange={(e) => setBirth(e.target.value)}
          className="mt-1 min-h-11 w-full rounded-lg border border-zinc-300 px-3 dark:border-zinc-700 dark:bg-zinc-800"
        />
        <span className="text-xs text-zinc-500">測定日の年齢を出すのに使います。誕生月の1日に1つ年をとる数え方です（誕生日ちょうどとは少しずれます）</span>
      </label>
      <fieldset>
        <legend className="font-bold">性別</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {[
            ["male", "男性"],
            ["female", "女性"],
            ["unspecified", "答えない"],
            ["", "未入力"],
          ].map(([v, l]) => (
            <label key={l} className={`flex min-h-11 items-center gap-1 rounded-lg border px-3 ${sex === v ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950" : "border-zinc-300 dark:border-zinc-700"}`}>
              <input type="radio" name="sex" value={v} checked={sex === v} onChange={() => setSex(v)} />
              {l}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          体脂肪率・SMI・骨格筋率・FFMIの基準が男女で違うため、判定に使います。「答えない」でも記録と計算値（BMI・FFMIなど）は出ます。
        </p>
      </fieldset>
      <button type="button" onClick={save} disabled={pending} className="min-h-12 w-full rounded-xl bg-emerald-600 font-bold text-white disabled:opacity-50">
        {pending ? "保存中…" : "設定を保存する"}
      </button>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`rounded-lg p-2 ${msg.ok ? "bg-emerald-50 font-bold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100" : "bg-red-50 text-red-700"}`}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
