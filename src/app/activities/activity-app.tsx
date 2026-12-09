"use client";

// 運動記録の画面（手順9-5、2026-12-09 本人承認）
//
// 決まり
// * 種類を押す → きつさを押す → 「記録する」の3回で記録できる（時間は前回の分が入る。初めての種類は30分）
// * よく使う運動（最近記録した種類、最大6つ）を先に出し、残りは「もっと見る」
// * 自由入力した運動も次から選べる（前回のグループも引き継ぐ）。グループは任意で、選ばなければ「その他」
// * 自由入力が標準の名前と同じなら標準の種類として保存する（DB でも同じ決まり）
// * きつさは必須。新しく記録するときは未選択から（前回の値は入れない）
// * 保存するまで DB には入らない。記録の番号は先に作るので、連打や送り直しで二重にならない
// * 保存に失敗しても入力は残す。直す・消す（確認つき）ができ、上の7日間の合計にもすぐ反映する
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  CUSTOM_GROUPS,
  CUSTOM_GROUP_LABEL,
  CUSTOM_NAME_MAX,
  DEFAULT_MINUTES,
  GROUP_LABEL,
  INTENSITY,
  MINUTES_MAX,
  MINUTES_MIN,
  MINUTES_STEP,
  STANDARD_ACTIVITIES,
  activityKey,
  activityName,
  customChoices,
  dayLabel,
  groupOf,
  isMinutes,
  lastMinutesFor,
  periodLabel,
  quickChoices,
  sevenDaySummary,
  sortRecords,
  standardCodeFor,
  trimName,
  type ActivityChoice,
  type ActivityCode,
  type ActivityGroup,
  type ActivityRecord,
  type CustomGroup,
} from "@/lib/activity/types";
import { deleteActivityAction, saveActivityAction } from "./actions";

const PAGE = 30;
const LIST_GROUPS: ActivityGroup[] = ["aerobic", "gym", "sports", "flexibility"];

type Form = {
  id: string; // 記録の番号（新しいときは先に作っておく）
  doneOn: string;
  code: ActivityCode | null;
  customName: string; // 自由入力の名前（「その他」のとき）
  customGroup: CustomGroup | null;
  minutes: string;
  intensity: 1 | 2 | 3 | null;
  editing: ActivityRecord | null; // 直している記録
};

const newForm = (doneOn: string): Form => ({
  id: crypto.randomUUID(),
  doneOn,
  code: null,
  customName: "",
  customGroup: null,
  minutes: String(DEFAULT_MINUTES),
  intensity: null,
  editing: null,
});

const errorText = (code: string) =>
  ({
    future_date: "未来の日付には記録できません。",
    bad_date: "日付を見直してください。",
    bad_minutes: `時間は${MINUTES_MIN}〜${MINUTES_MAX}分の整数で入れてください。`,
    intensity_required: "きつさを選んでください。",
    custom_name_required: "運動の名前を入れてください。",
    custom_name_too_long: `運動の名前は${CUSTOM_NAME_MAX}文字までです。`,
    not_logged_in: "ログインが切れました。もう一度ログインしてください。",
    bad_input: "入れた値を見直してください。",
  })[code] ?? "保存できませんでした。電波のよい所で、もう一度「記録する」を押してください（入力はそのまま残っています）。";

export function ActivityApp({ initialRecords, today }: { initialRecords: ActivityRecord[]; today: string }) {
  const [records, setRecords] = useState(() => sortRecords(initialRecords));
  const [form, setForm] = useState<Form>(() => newForm(today));
  const [showAll, setShowAll] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [listMessage, setListMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const summary = useMemo(() => sevenDaySummary(records, today), [records, today]);
  const quick = useMemo(() => quickChoices(records), [records]);
  const customs = useMemo(() => customChoices(records), [records]);

  const isEdit = form.editing !== null;
  const name = trimName(form.customName);
  const minutesNum = /^\d+$/.test(form.minutes.trim()) ? Number(form.minutes.trim()) : NaN;
  const standardMatch = form.code === "other" ? standardCodeFor(name) : null;

  // 足りないもの（「記録する」を押せない理由）
  const missing: string[] = [];
  if (!form.code) missing.push("種類");
  else if (form.code === "other" && !name) missing.push("運動の名前");
  if (!isMinutes(minutesNum)) missing.push(`時間（${MINUTES_MIN}〜${MINUTES_MAX}分）`);
  if (form.intensity === null) missing.push("きつさ");
  const tooLong = form.code === "other" && name.length > CUSTOM_NAME_MAX;
  const badDate = !/^\d{4}-\d{2}-\d{2}$/.test(form.doneOn) || form.doneOn > today || form.doneOn < "2000-01-01";

  const isSelected = (c: ActivityChoice) =>
    form.code !== null && activityKey({ code: form.code, customName: form.code === "other" ? name : null }) === activityKey(c);

  // 種類を選ぶ（新しく記録するときは、その種類の前回の時間を入れる。初めてなら30分）
  function pick(c: ActivityChoice) {
    setMessage(null);
    setForm((f) => ({
      ...f,
      code: c.code,
      customName: c.code === "other" ? (c.customName ?? "") : "",
      customGroup: c.code === "other" ? c.customGroup : null,
      minutes: f.editing ? f.minutes : String(lastMinutesFor(records, c) ?? DEFAULT_MINUTES),
    }));
  }

  function pickFreeInput() {
    setMessage(null);
    setForm((f) => ({
      ...f,
      code: "other",
      customName: "",
      customGroup: null,
      minutes: f.editing ? f.minutes : String(DEFAULT_MINUTES),
    }));
  }

  function bumpMinutes(d: number) {
    setMessage(null);
    const base = isMinutes(minutesNum) ? minutesNum : DEFAULT_MINUTES;
    setForm((f) => ({ ...f, minutes: String(Math.min(MINUTES_MAX, Math.max(MINUTES_MIN, base + d))) }));
  }

  function save() {
    setMessage(null);
    if (badDate) return setMessage({ ok: false, text: errorText("future_date") });
    if (tooLong) return setMessage({ ok: false, text: errorText("custom_name_too_long") });
    if (missing.length > 0 || !form.code || form.intensity === null) {
      return setMessage({ ok: false, text: `${missing.join("・")}を入れてください。` });
    }
    const input = {
      id: form.id,
      doneOn: form.doneOn,
      code: form.code,
      customName: form.code === "other" ? name : null,
      customGroup: form.code === "other" ? form.customGroup : null,
      minutes: minutesNum,
      intensity: form.intensity,
    };
    const wasEdit = isEdit;
    startTransition(async () => {
      try {
        const r = await saveActivityAction(input);
        if (!r.ok) {
          setMessage({ ok: false, text: errorText(r.code) }); // 入力は残す
          return;
        }
        const saved = r.data;
        setRecords((cur) => sortRecords([saved, ...cur.filter((x) => x.id !== saved.id)]));
        const converted = input.code === "other" && saved.code !== "other";
        setMessage({
          ok: true,
          text: `✓ ${dayLabel(saved.doneOn, today)} ${activityName(saved)} ${saved.minutes}分（${INTENSITY[saved.intensity].label}）を${
            wasEdit ? "更新" : "記録"
          }しました${converted ? `。標準の「${activityName(saved)}」として保存しています` : ""}。上の合計にも入っています。`,
        });
        // 次の記録の準備（日付はそのまま。種類ときつさは選び直す）
        setForm(newForm(saved.doneOn));
        setShowAll(false);
      } catch {
        setMessage({ ok: false, text: errorText("failed") });
      }
    });
  }

  function edit(rec: ActivityRecord) {
    setMessage(null);
    setListMessage(null);
    setForm({
      id: rec.id,
      doneOn: rec.doneOn,
      code: rec.code,
      customName: rec.customName ?? "",
      customGroup: rec.customGroup,
      minutes: String(rec.minutes),
      intensity: rec.intensity,
      editing: rec,
    });
    setShowAll(rec.code !== "other" && !quick.some((q) => activityKey(q) === activityKey(rec)));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setMessage(null);
    setForm(newForm(today));
    setShowAll(false);
  }

  function remove(rec: ActivityRecord) {
    const label = `${dayLabel(rec.doneOn, today)}の「${activityName(rec)} ${rec.minutes}分」`;
    if (!window.confirm(`${label}を消します。よろしいですか？（元に戻せません）`)) return;
    setListMessage(null);
    startTransition(async () => {
      try {
        const r = await deleteActivityAction(rec.id);
        if (!r.ok) return setListMessage({ ok: false, text: "消せませんでした。電波のよい所で、もう一度押してください。" });
        setRecords((cur) => cur.filter((x) => x.id !== rec.id));
        if (form.editing?.id === rec.id) setForm(newForm(today));
        setListMessage({ ok: true, text: `✓ ${label}を消しました。上の合計にも反映しました。` });
      } catch {
        setListMessage({ ok: false, text: "消せませんでした。電波のよい所で、もう一度押してください。" });
      }
    });
  }

  const sorted = records;

  return (
    <div className="space-y-4">
      {/* ---- 直近7日間 ---- */}
      <section className="rounded-xl bg-white p-4 text-center shadow-sm dark:bg-zinc-900" aria-live="polite">
        <h2 className="text-sm font-bold text-zinc-700 dark:text-zinc-200">直近7日間の運動記録</h2>
        <p className="mt-1 text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
          {summary.minutes}
          <span className="text-base">分</span>
          <span className="mx-2 text-zinc-400">／</span>
          {summary.count}
          <span className="text-base">回</span>
        </p>
        <p className="mt-1 text-xs text-zinc-500">{periodLabel(summary.from, summary.to)}（今日を含む7日間）</p>
      </section>

      {/* ---- 記録する ---- */}
      <section className="rounded-xl bg-white p-4 shadow-sm dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold">{isEdit ? "記録を直す" : "運動を記録する"}</h2>
          <input
            type="date"
            value={form.doneOn}
            max={today}
            min="2000-01-01"
            onChange={(e) => {
              setMessage(null);
              setForm((f) => ({ ...f, doneOn: e.target.value }));
            }}
            className="min-h-11 rounded-lg border border-zinc-300 px-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
            aria-label="運動した日"
          />
        </div>
        {isEdit && (
          <p className="mt-2 rounded bg-sky-50 p-2 text-xs text-sky-900 dark:bg-sky-950 dark:text-sky-100">
            {dayLabel(form.editing!.doneOn, today)}の「{activityName(form.editing!)}」を直しています。「更新する」を押すまで変わりません。
          </p>
        )}

        {/* 種類 */}
        <p className="mt-3 text-sm font-bold">
          種類<span className="ml-1 text-xs font-normal text-red-600">必須</span>
        </p>
        <div className="mt-1 grid grid-cols-2 gap-2">
          {quick.map((c) => (
            <ChoiceButton key={activityKey(c)} choice={c} selected={isSelected(c)} onClick={() => pick(c)} />
          ))}
        </div>
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="mt-2 min-h-11 w-full rounded-lg border border-zinc-300 text-sm font-bold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
        >
          {showAll ? "閉じる ▲" : "もっと見る ▼"}
        </button>
        {showAll && (
          <div className="mt-2 space-y-3">
            {LIST_GROUPS.map((g) => (
              <div key={g}>
                <p className="text-xs font-bold text-zinc-500">{GROUP_LABEL[g]}</p>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  {STANDARD_ACTIVITIES.filter((a) => a.group === g).map((a) => {
                    const c: ActivityChoice = { code: a.code, customName: null, customGroup: null };
                    return <ChoiceButton key={a.code} choice={c} selected={isSelected(c)} onClick={() => pick(c)} />;
                  })}
                </div>
              </div>
            ))}
            {customs.length > 0 && (
              <div>
                <p className="text-xs font-bold text-zinc-500">自分で入れた運動</p>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  {customs.map((c) => (
                    <ChoiceButton key={activityKey(c)} choice={c} selected={isSelected(c)} onClick={() => pick(c)} />
                  ))}
                </div>
              </div>
            )}
            <div>
              <p className="text-xs font-bold text-zinc-500">その他</p>
              <button
                type="button"
                onClick={pickFreeInput}
                aria-pressed={form.code === "other" && !customs.some((c) => isSelected(c))}
                className={`mt-1 min-h-12 w-full rounded-lg px-2 text-sm font-bold ${
                  form.code === "other" && !customs.some((c) => isSelected(c))
                    ? "bg-emerald-600 text-white"
                    : "border border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
                }`}
              >
                ＋ 自由に入力する
              </button>
            </div>
          </div>
        )}

        {/* 自由入力 */}
        {form.code === "other" && (
          <div className="mt-3 rounded-lg border border-emerald-300 p-3 dark:border-emerald-800">
            <label htmlFor="cname" className="text-sm font-bold">
              運動の名前<span className="ml-1 text-xs font-normal text-red-600">必須</span>
            </label>
            <input
              id="cname"
              value={form.customName}
              maxLength={CUSTOM_NAME_MAX + 10}
              onChange={(e) => {
                setMessage(null);
                setForm((f) => ({ ...f, customName: e.target.value }));
              }}
              placeholder="例：ボルダリング"
              className="mt-1 min-h-12 w-full rounded-lg border border-zinc-300 px-3 text-base dark:border-zinc-700 dark:bg-zinc-800"
            />
            <p className={`mt-1 text-xs ${tooLong ? "text-red-600" : "text-zinc-500"}`}>
              {name.length}/{CUSTOM_NAME_MAX}文字
              {standardMatch && `　→ 標準の「${activityName({ code: standardMatch, customName: null })}」として保存します`}
            </p>
            {!standardMatch && (
              <>
                <p className="mt-2 text-sm font-bold">
                  グループ<span className="ml-1 text-xs font-normal text-zinc-500">任意（選ばなければ「その他」）</span>
                </p>
                <div className="mt-1 grid grid-cols-4 gap-1">
                  {CUSTOM_GROUPS.map((g) => (
                    <button
                      key={g}
                      type="button"
                      aria-pressed={form.customGroup === g}
                      onClick={() => setForm((f) => ({ ...f, customGroup: f.customGroup === g ? null : g }))}
                      className={`min-h-11 rounded-lg text-sm font-bold ${
                        form.customGroup === g ? "bg-emerald-600 text-white" : "border border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
                      }`}
                    >
                      {CUSTOM_GROUP_LABEL[g]}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* 時間 */}
        <p className="mt-4 text-sm font-bold">
          時間（分）<span className="ml-1 text-xs font-normal text-red-600">必須</span>
        </p>
        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            onClick={() => bumpMinutes(-MINUTES_STEP)}
            className="min-h-12 min-w-12 rounded-lg border border-zinc-300 text-xl font-bold dark:border-zinc-700"
            aria-label="5分減らす"
          >
            −
          </button>
          <input
            inputMode="numeric"
            value={form.minutes}
            onChange={(e) => {
              setMessage(null);
              setForm((f) => ({ ...f, minutes: e.target.value.replace(/[^\d]/g, "").slice(0, 3) }));
            }}
            aria-label="時間（分）"
            className="min-h-12 w-full rounded-lg border border-zinc-300 px-3 text-center text-xl font-bold tabular-nums dark:border-zinc-700 dark:bg-zinc-800"
          />
          <button
            type="button"
            onClick={() => bumpMinutes(MINUTES_STEP)}
            className="min-h-12 min-w-12 rounded-lg border border-zinc-300 text-xl font-bold dark:border-zinc-700"
            aria-label="5分増やす"
          >
            ＋
          </button>
        </div>
        <p className="mt-1 text-xs text-zinc-500">±は5分きざみ。数字は1分単位で入れられます（{MINUTES_MIN}〜{MINUTES_MAX}分）</p>

        {/* きつさ */}
        <p className="mt-4 text-sm font-bold">
          きつさ<span className="ml-1 text-xs font-normal text-red-600">必須</span>
        </p>
        <div className="mt-1 grid grid-cols-3 gap-2">
          {([1, 2, 3] as const).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={form.intensity === n}
              onClick={() => {
                setMessage(null);
                setForm((f) => ({ ...f, intensity: n }));
              }}
              className={`flex min-h-14 flex-col items-center justify-center rounded-lg ${
                form.intensity === n ? "bg-emerald-600 text-white" : "border border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
              }`}
            >
              <span className="text-lg font-bold leading-none">{n}</span>
              <span className="mt-1 text-xs">{INTENSITY[n].label}</span>
            </button>
          ))}
        </div>
        <p className="mt-1 min-h-5 text-sm text-zinc-700 dark:text-zinc-200">
          {form.intensity ? `目安：${INTENSITY[form.intensity].hint}` : "あなたの感じ方で選んでください"}
        </p>

        {/* 保存 */}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={save}
            disabled={pending || missing.length > 0 || tooLong || badDate}
            className="min-h-14 flex-1 rounded-xl bg-emerald-600 text-lg font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending ? "保存中…" : isEdit ? "更新する" : "記録する"}
          </button>
          {isEdit && (
            <button
              type="button"
              onClick={cancelEdit}
              disabled={pending}
              className="min-h-14 rounded-xl border border-zinc-300 px-4 font-bold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
            >
              やめる
            </button>
          )}
        </div>
        {!pending && (missing.length > 0 || badDate) && (
          <p className="mt-2 text-xs text-zinc-500">
            {badDate ? "今日までの日付を選んでください。" : `${missing.join("・")}を選ぶと記録できます。`}
          </p>
        )}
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

      {/* ---- これまでの記録 ---- */}
      <h2 className="pt-2 text-base font-bold">これまでの運動記録（{records.length}件）</h2>
      {listMessage && (
        <p
          role={listMessage.ok ? "status" : "alert"}
          className={`rounded-lg p-3 text-sm ${
            listMessage.ok
              ? "border-2 border-emerald-500 bg-emerald-50 font-bold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
              : "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-200"
          }`}
        >
          {listMessage.text}
        </p>
      )}
      {records.length === 0 ? (
        <p className="rounded-xl bg-white p-4 text-sm text-zinc-500 shadow-sm dark:bg-zinc-900">まだ記録がありません。上から記録できます。</p>
      ) : (
        <ul className="space-y-2">
          {sorted.slice(0, shown).map((r) => (
            <li
              key={r.id}
              className={`rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900 ${form.editing?.id === r.id ? "ring-2 ring-sky-400" : ""}`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-bold text-zinc-900 dark:text-zinc-50">{dayLabel(r.doneOn, today)}</p>
                <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                  {GROUP_LABEL[groupOf(r)]}
                </span>
              </div>
              <p className="mt-1 text-base text-zinc-800 dark:text-zinc-100">
                <span className="font-bold">{activityName(r)}</span>　{r.minutes}分・きつさ {r.intensity}（{INTENSITY[r.intensity].label}）
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => edit(r)}
                  disabled={pending}
                  className="min-h-11 rounded-lg border border-zinc-400 px-3 text-sm font-bold text-zinc-800 disabled:opacity-50 dark:border-zinc-500 dark:text-zinc-100"
                >
                  ✎ 直す
                </button>
                <button
                  type="button"
                  onClick={() => remove(r)}
                  disabled={pending}
                  className="min-h-11 rounded-lg border border-red-300 px-3 text-sm font-bold text-red-700 disabled:opacity-50 dark:border-red-800 dark:text-red-300"
                >
                  🗑 消す
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {sorted.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="min-h-12 w-full rounded-xl border border-zinc-300 font-bold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
        >
          もっと見る（あと{sorted.length - shown}件）
        </button>
      )}

      <p className="text-xs text-zinc-500">
        きつさは、あなたの感じ方の目安です。医学的な運動強度ではありません。運動記録は、いまは回復時間やメニューの計算には使いません。
      </p>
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

function ChoiceButton({ choice, selected, onClick }: { choice: ActivityChoice; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-12 rounded-lg px-2 text-sm font-bold leading-tight ${
        selected ? "bg-emerald-600 text-white" : "border border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
      }`}
    >
      {selected && "✓ "}
      {activityName(choice)}
    </button>
  );
}
