// フェーズ2 手順2-5：前日チェックの案内（明日のジム予定の選び方・今日の日付）のテスト
// 使い方（gym-calendar フォルダで）：npm run test:day-before
import { localToday, pickTomorrowPlans } from "../src/lib/calendar/day-before.ts";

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
  source: "single", eventId: "ev1", seriesId: null, occurrenceDate: null, isOverride: false,
  kind: "gym", title: "ジム", memo: null, allDay: false,
  startsAt: "2026-12-24T09:00:00Z", endsAt: "2026-12-24T10:30:00Z",
  startDate: "2026-12-24", endDate: "2026-12-24",
  linkedSessionId: null, linkMode: null, status: "planned", ...o,
});
const T = "2026-12-24";

console.log("[1] 明日のジム予定の選び方");
check(pickTomorrowPlans([], T).length === 0, "予定なし → 空");
check(pickTomorrowPlans([row({})], T).length === 1, "明日の1回だけの予定 → 1件");
check(pickTomorrowPlans([row({ source: "series", eventId: null, seriesId: "s1", occurrenceDate: T })], T).length === 1, "毎週の予定の回も数える");
check(pickTomorrowPlans([row({ kind: "busy", title: "用事" })], T).length === 0, "空いていない時間は数えない");
check(pickTomorrowPlans([row({ startDate: "2026-12-23", endDate: T })], T).length === 0, "前の日に始まり明日に終わる予定は数えない（始まる日で数える）");
check(pickTomorrowPlans([row({ endDate: "2026-12-25" })], T).length === 1, "明日に始まり次の日に終わる予定は数える");
check(pickTomorrowPlans([row({ startDate: "2026-12-25", endDate: "2026-12-25" })], T).length === 0, "明後日の予定は数えない");
check(pickTomorrowPlans([row({ status: "done", linkedSessionId: "w1" })], T).length === 0, "もう記録とつながった回は数えない");
const two = pickTomorrowPlans(
  [row({ title: "夜", startsAt: "2026-12-24T10:00:00Z" }), row({ title: "朝", startsAt: "2026-12-23T22:00:00Z" })],
  T,
);
check(two.length === 2 && two[0].title === "朝" && two[1].title === "夜", "2つあれば始まる順");
check(two[0].endsAt === "2026-12-24T10:30:00Z", "終わりの時刻も渡す");

console.log("[2] 今日の日付（その人の時間帯）");
check(localToday(new Date("2026-12-23T14:59:00Z"), "Asia/Tokyo") === "2026-12-23", "東京 23:59 → その日");
check(localToday(new Date("2026-12-23T15:00:00Z"), "Asia/Tokyo") === "2026-12-24", "東京 0:00 → 次の日");
check(localToday(new Date("2026-12-24T03:00:00Z"), "America/New_York") === "2026-12-23", "ニューヨークは日本より遅い日付");

console.log(`\n結果：OK ${pass} / NG ${fail}`);
if (fail > 0) process.exit(1);
