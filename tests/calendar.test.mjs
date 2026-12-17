// フェーズ2 手順2-2：カレンダーに出すもの（色・記号・二重にしない・表示の切り替え・期間）のテスト
// 使い方（gym-calendar フォルダで）：npm run test:calendar
import { ENTRY_STYLE, LEGEND, addDays, buildEntries, initialView, rangeFromView } from "../src/lib/calendar/entries.ts";

let pass = 0;
let fail = 0;
function check(ok, label, detail = "") {
  if (ok) {
    pass++;
    console.log(`  OK   ${label}`);
  } else {
    fail++;
    console.log(`  NG   ${label}${detail ? `（${detail}）` : ""}`);
  }
}

const row = (o) => ({
  source: "single",
  eventId: "ev1",
  seriesId: null,
  occurrenceDate: null,
  kind: "gym",
  title: "ジム",
  memo: null,
  allDay: false,
  startsAt: "2026-12-17T09:00:00Z",
  endsAt: "2026-12-17T10:30:00Z",
  startDate: "2026-12-17",
  endDate: "2026-12-17",
  linkedSessionId: null,
  linkMode: null,
  status: "planned",
  ...o,
});
const session = (o) => ({
  id: "ss1",
  startedAt: "2026-12-17T09:20:00Z",
  endedAt: "2026-12-17T10:40:00Z",
  location: "gym",
  exerciseNames: ["ベンチプレス", "スクワット"],
  setCount: 6,
  ...o,
});
const act = (o) => ({ id: "ac1", doneOn: "2026-12-17", name: "ウォーキング", minutes: 30, intensityLabel: "楽", ...o });

console.log("[1] 色と記号");
{
  const types = ["planned", "done", "workout", "skipped", "activity", "busy"];
  check(types.every((t) => ENTRY_STYLE[t]?.mark && ENTRY_STYLE[t]?.color), "6種類すべてに記号と色がある");
  const marks = new Set(LEGEND.map((t) => ENTRY_STYLE[t].mark));
  const colors = new Set(LEGEND.map((t) => ENTRY_STYLE[t].color));
  check(marks.size === LEGEND.length && colors.size === LEGEND.length, "凡例の5つは記号も色もすべて違う");
  check(ENTRY_STYLE.done.color === ENTRY_STYLE.workout.color, "予定なしの筋トレは「完了」と同じ緑");
  check(ENTRY_STYLE.planned.color === "#2563eb" && ENTRY_STYLE.skipped.color === "#dc2626", "予定は青・未実施は赤");
  check(ENTRY_STYLE.activity.color === "#7c3aed" && ENTRY_STYLE.busy.color === "#71717a", "運動記録は紫・空いていない時間は灰");
}

console.log("[2] 予定の状態");
{
  const es = buildEntries(
    [
      row({ eventId: "a", status: "planned" }),
      row({ eventId: "b", status: "skipped" }),
      row({ eventId: "c", status: "done", linkedSessionId: "ss1", linkMode: "auto" }),
      row({ eventId: "d", kind: "busy", status: null, title: "仕事" }),
    ],
    [session()],
    [],
  );
  const t = Object.fromEntries(es.map((e) => [e.id, e.type]));
  check(t["e:a"] === "planned", "予定（planned）→ 青の予定");
  check(t["e:b"] === "skipped", "未実施（skipped）→ 赤");
  check(t["e:c"] === "done", "記録とつながった予定 → 緑の完了");
  check(t["e:d"] === "busy", "空いていない時間 → 灰");
  check(es.find((e) => e.id === "e:b").title === "✕ ジム", "見出しに記号がつく", es.find((e) => e.id === "e:b").title);
  check(es.find((e) => e.id === "e:d").title === "⛔ 仕事", "空いていない時間の見出し");
}

console.log("[3] つながっている予定と記録は1つだけ出す");
{
  const es = buildEntries(
    [row({ status: "done", linkedSessionId: "ss1", linkMode: "manual" })],
    [session(), session({ id: "ss2", startedAt: "2026-12-18T01:00:00Z", endedAt: "2026-12-18T02:00:00Z", location: "home" })],
    [],
  );
  check(es.length === 2, "予定1つ（完了）＋予定なしの筋トレ1つ＝2つ", String(es.length));
  check(!es.some((e) => e.id === "w:ss1"), "つながった記録は別に出さない");
  const done = es.find((e) => e.id === "e:ev1");
  check(done.detail.session?.id === "ss1" && done.detail.linkMode === "manual", "完了の予定を押すと、つながった記録の中身が見られる");
  check(done.start === "2026-12-17T09:00:00Z", "完了は予定の時刻の場所に出す（実際の時刻は中身で見せる）");
  const free = es.find((e) => e.id === "w:ss2");
  check(free.type === "workout" && free.title === "✓ 筋トレ（自宅）", "予定なしの筋トレは緑・場所つき", free?.title);
  check(free.start === "2026-12-18T01:00:00Z" && free.end === "2026-12-18T02:00:00Z", "予定なしの筋トレは実際の時刻に出す");
}

console.log("[4] 記録だけ・終えていない記録");
{
  const es = buildEntries([], [session({ endedAt: null })], []);
  check(es.length === 1 && es[0].end === null, "終えていない記録は終わりの時刻なしで出す");
  const es2 = buildEntries([], [session({ endedAt: "2026-12-17T09:20:00Z" })], []);
  check(es2[0].end === null, "終わり＝始まりのときも終わりなし（長さ0の表示を避ける）");
  const es3 = buildEntries([row({ status: "done", linkedSessionId: "missing" })], [], []);
  check(es3.length === 1 && es3[0].detail.session === null, "つながった記録が読めなくても予定は出る（中身なし）");
}

console.log("[5] 運動記録");
{
  const es = buildEntries([], [], [act(), act({ id: "ac2", name: "ヨガ", minutes: 45 })]);
  check(es.length === 2 && es.every((e) => e.type === "activity" && e.allDay), "運動記録は終日の欄に紫で出す");
  check(es[0].title === "🏃 ウォーキング 30分", "見出しは名前と時間", es[0].title);
  check(es[0].start === "2026-12-17" && es[0].end === "2026-12-18", "終わりは次の日（カレンダー部品の決まり）");
  check(es[0].id !== es[1].id, "同じ日に2つあっても別々に出す");
}

console.log("[6] 終日・日をまたぐ予定・繰り返し");
{
  const es = buildEntries(
    [
      row({ eventId: "x", kind: "busy", status: null, allDay: true, startsAt: null, endsAt: null, startDate: "2026-12-20", endDate: "2026-12-22" }),
      row({ source: "series", eventId: null, seriesId: "S1", occurrenceDate: "2026-12-19" }),
      row({ source: "series", eventId: null, seriesId: "S1", occurrenceDate: "2026-12-26" }),
    ],
    [],
    [],
  );
  const allDay = es.find((e) => e.id === "e:x");
  check(allDay.allDay && allDay.start === "2026-12-20" && allDay.end === "2026-12-23", "3日間の終日：20日〜22日（終わりは23日）");
  check(es.some((e) => e.id === "s:S1:2026-12-19") && es.some((e) => e.id === "s:S1:2026-12-26"), "繰り返しの回は決まり＋日付で区別");
  check(new Set(es.map((e) => e.id)).size === es.length, "名前が重ならない");
}

console.log("[7] 最初の表示（スマホは週・パソコンは月・覚えた表示が優先）");
{
  check(initialView(null, 390) === "timeGridWeek", "スマホ幅（390）→ 週");
  check(initialView(null, 1280) === "dayGridMonth", "パソコン幅（1280）→ 月");
  check(initialView("dayGridMonth", 390) === "dayGridMonth", "スマホでも、月を覚えていれば月");
  check(initialView("timeGridWeek", 1280) === "timeGridWeek", "パソコンでも、週を覚えていれば週");
  check(initialView("listWeek", 390) === "timeGridWeek", "知らない値は使わない");
  check(initialView(null, 768) === "dayGridMonth", "768はパソコン扱い");
}

console.log("[8] 読む期間");
{
  const m = rangeFromView("2026-11-29T00:00:00+09:00", "2027-01-10T00:00:00+09:00");
  check(m && m.from === "2026-11-29" && m.to === "2027-01-09", "月表示の6週間（終わりの日は含めない）", JSON.stringify(m));
  const w = rangeFromView("2026-12-13", "2026-12-20");
  check(w && w.from === "2026-12-13" && w.to === "2026-12-19", "週表示の7日間", JSON.stringify(w));
  check(rangeFromView("2026-01-01", "2026-04-13") === null, "100日を超える期間は断る");
  check(rangeFromView("2026-01-01", "2026-04-12") !== null, "ちょうど100日までは読める");
  check(rangeFromView("2026-12-20", "2026-12-20") === null, "0日は断る");
  check(rangeFromView("abc", "2026-12-20") === null, "形が違うものは断る");
  check(addDays("2026-12-31", 1) === "2027-01-01" && addDays("2028-03-01", -1) === "2028-02-29", "年またぎ・うるう年");
}

console.log(`\n結果：OK ${pass} 件 / NG ${fail} 件`);
if (fail > 0) process.exit(1);
