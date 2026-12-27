import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadDayBeforeGuide, type DayBeforeGuide } from "@/lib/calendar/day-before";
import { formatClock } from "@/lib/records/time";
import { fetchSettings } from "@/lib/settings/data";
import { createClient } from "@/lib/supabase/server";
import { logout } from "./auth/actions";
import { Fresh } from "./fresh";

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center bg-zinc-50 px-4 dark:bg-zinc-950">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-md dark:bg-zinc-900">
        <h1 className="text-3xl font-bold tracking-tight text-emerald-600">
          Gym Calendar
        </h1>
        <p className="mt-2 inline-block rounded-full bg-amber-100 px-3 py-0.5 text-xs font-bold text-amber-800">
          テスト版
        </p>
        <p className="mt-4 text-base leading-7 text-zinc-600 dark:text-zinc-300">
          記録から、次のジムの日とメニューを提案するアプリ
        </p>
        <div className="mt-6">
          <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
            <Fresh refreshOnShow>
              <AccountArea />
            </Fresh>
          </Suspense>
        </div>
      </div>
    </main>
  );
}

// ログインしているかどうかで、出すものを変える
async function AccountArea() {
  // ログインの期限を「今の時刻」で調べるので、前もって作らず、開くたびに作る
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) {
    return (
      <div className="flex flex-col gap-3">
        <Link
          href="/signup"
          className="rounded-lg bg-emerald-600 px-4 py-3 font-bold text-white hover:bg-emerald-700"
        >
          新しく登録する
        </Link>
        <Link
          href="/login"
          className="rounded-lg border border-emerald-600 px-4 py-3 font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-zinc-800"
        >
          ログイン
        </Link>
      </div>
    );
  }

  // 初回設定の答えがまだない人には、いちばん上に案内を出す（答えなくても記録はできる）
  const [settings, profile] = await Promise.all([
    fetchSettings(supabase),
    supabase.from("profiles").select("timezone").maybeSingle(),
  ]);
  const needSetup = settings.ok && settings.data === null;
  const timeZone = String(profile.data?.timezone ?? "Asia/Tokyo");
  // 明日のジム予定と、今日の前日チェック（読めなかったときは、いつものボタンだけ出す）
  const guide = await loadDayBeforeGuide(supabase, timeZone);
  const dayBefore = guide.ok && guide.data.plans.length > 0 ? guide.data : null;

  return (
    <div className="space-y-4">
      {needSetup && (
        <Link
          href="/setup"
          className="block rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-left hover:bg-amber-100 dark:bg-amber-950 dark:hover:bg-amber-900"
        >
          <span className="block text-base font-bold text-amber-900 dark:text-amber-100">
            最初に5つの質問に答えてください →
          </span>
          <span className="mt-1 block text-xs leading-5 text-amber-900 dark:text-amber-200">
            目的・経験・時間・回数・場所を選ぶだけ（1分ほど）。答える前でも記録はできます。
          </span>
        </Link>
      )}
      {dayBefore && <DayBeforeCard guide={dayBefore} timeZone={timeZone} />}
      <Link
        href="/record"
        className="flex min-h-14 items-center justify-center rounded-xl bg-emerald-600 px-4 text-lg font-bold text-white hover:bg-emerald-700"
      >
        筋トレを記録する
      </Link>
      <Link
        href="/proposal"
        className="flex min-h-14 flex-col items-center justify-center rounded-xl border-2 border-emerald-600 bg-emerald-50 px-4 py-2 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-200 dark:hover:bg-emerald-900"
      >
        <span className="text-base font-bold">次のジムの提案</span>
        <span className="text-xs">おすすめの日時とメニュー</span>
      </Link>
      <Link
        href="/calendar"
        className="flex min-h-12 items-center justify-center rounded-xl border-2 border-blue-600 px-4 text-base font-bold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-zinc-800"
      >
        📅 カレンダー
      </Link>
      <Link
        href="/history"
        className="flex min-h-12 items-center justify-center rounded-xl border-2 border-emerald-600 px-4 text-base font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-zinc-800"
      >
        過去の記録を見る・直す
      </Link>
      <Link
        href="/activities"
        className="flex min-h-14 flex-col items-center justify-center rounded-xl border-2 border-sky-600 px-4 py-2 text-sky-800 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-zinc-800"
      >
        <span className="text-base font-bold">運動記録</span>
        <span className="text-xs">ウォーキング・スポーツ・ストレッチなど（筋トレ以外）</span>
      </Link>
      <Link
        href="/body"
        className="flex min-h-12 items-center justify-center rounded-xl border-2 border-emerald-600 px-4 text-base font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-zinc-800"
      >
        体重・体組成を記録する
      </Link>
      {!dayBefore && (
        <Link
          href="/condition"
          className="flex min-h-12 items-center justify-center rounded-xl border-2 border-emerald-600 px-4 text-base font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-zinc-800"
        >
          体調を記録する（前日チェック）
        </Link>
      )}
      <Link
        href="/exercises"
        className="flex min-h-12 items-center justify-center rounded-xl border border-zinc-300 px-4 text-sm font-bold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
      >
        自分の種目（追加・直す・しまう）
      </Link>
      {!needSetup && (
        <Link
          href="/setup"
          className="flex min-h-12 items-center justify-center rounded-xl border border-zinc-300 px-4 text-sm font-bold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          ⚙ 設定（5つの質問の答えを直す）
        </Link>
      )}
      <Link
        href="/setup/schedule"
        className="flex min-h-12 items-center justify-center rounded-xl border border-zinc-300 px-4 text-sm font-bold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
      >
        ⚙ 行ける日の設定（曜日・時間・分け方）
      </Link>
      <p className="text-sm break-all text-zinc-700 dark:text-zinc-200">
        <span className="font-bold">{data.claims.email}</span> でログイン中
      </p>
      <form action={logout}>
        <button
          type="submit"
          className="rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          ログアウト
        </button>
      </form>
    </div>
  );
}

// 明日ジムの予定があるときだけ出す案内（手順2-5）。通知はしない
function DayBeforeCard({ guide, timeZone }: { guide: DayBeforeGuide; timeZone: string }) {
  return (
    <section className="rounded-xl border-2 border-blue-500 bg-blue-50 p-4 text-left dark:bg-blue-950">
      <h2 className="text-base font-bold text-blue-900 dark:text-blue-100">📅 明日はジムの予定です</h2>
      <ul className="mt-2 space-y-1 text-sm text-blue-900 dark:text-blue-100">
        {guide.plans.map((p) => (
          <li key={p.startsAt + p.title}>
            <span className="font-bold">{formatClock(p.startsAt, timeZone)}</span>
            {p.endsAt && `〜${formatClock(p.endsAt, timeZone)}`}　{p.title}
          </li>
        ))}
      </ul>
      <Link
        href={`/calendar?date=${guide.tomorrow}`}
        className="mt-2 inline-block text-sm font-bold text-blue-700 underline dark:text-blue-300"
      >
        この予定を見る →
      </Link>
      {guide.checked ? (
        <Link
          href="/condition"
          className="mt-3 flex min-h-12 flex-col items-center justify-center rounded-xl border-2 border-emerald-600 bg-white px-4 py-2 text-emerald-700 hover:bg-emerald-50 dark:bg-zinc-900 dark:text-emerald-400"
        >
          <span className="text-base font-bold">✓ 今日の前日チェックは記録済み</span>
          <span className="text-xs">押すと直せます</span>
        </Link>
      ) : (
        <Link
          href="/condition"
          className="mt-3 flex min-h-12 items-center justify-center rounded-xl bg-blue-600 px-4 text-base font-bold text-white hover:bg-blue-700"
        >
          体調を記録する（前日チェック）
        </Link>
      )}
    </section>
  );
}
