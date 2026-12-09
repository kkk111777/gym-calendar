// 手順9-5：運動記録の計算（7日間の集計・期間の表示・種類の判定・よく使う運動）のテスト
// 使い方（gym-calendar フォルダで）：npm run test:activity
import {
  ACTIVITY_CODES,
  DEFAULT_QUICK,
  STANDARD_ACTIVITIES,
  activityName,
  addDays,
  customChoices,
  dayLabel,
  groupOf,
  isIntensity,
  isMinutes,
  lastMinutesFor,
  periodLabel,
  quickChoices,
  sevenDaySummary,
  sortRecords,
  standardCodeFor,
  trimName,
} from "../src/lib/activity/types.ts";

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

let n = 0;
const rec = (doneOn, code, minutes, extra = {}) => ({
  id: `id${++n}`,
  doneOn,
  code,
  customName: null,
  customGroup: null,
  minutes,
  intensity: 2,
  createdAt: `2026-12-09T00:00:${String(n).padStart(2, "0")}Z`,
  ...extra,
});

console.log("[1] 直近7日間（今日を含む）");
{
  const rs = [
    rec("2026-12-09", "walking", 30),
    rec("2026-12-09", "walking", 15), // 同じ日に同じ運動を2回
    rec("2026-12-03", "running", 40), // 6日前（入る）
    rec("2026-12-02", "yoga", 60), // 7日前（入らない）
    rec("2026-12-10", "tennis", 90), // 未来（入らない）
  ];
  const s = sevenDaySummary(rs, "2026-12-09");
  check(s.minutes === 85 && s.count === 3, "6日前〜今日の合計：85分／3回（7日前と未来は数えない）", JSON.stringify(s));
  check(s.from === "2026-12-03" && s.to === "2026-12-09", "期間は12月3日〜12月9日");
  check(periodLabel(s.from, s.to) === "12月3日〜12月9日", "期間の表示", periodLabel(s.from, s.to));
  const e = sevenDaySummary([], "2026-12-09");
  check(e.minutes === 0 && e.count === 0, "記録なし：0分／0回");
}
{
  const s = sevenDaySummary([rec("2026-02-26", "walking", 10), rec("2026-02-25", "walking", 10)], "2026-03-04");
  check(s.from === "2026-02-26" && s.minutes === 10, "月をまたぐ（2月→3月、うるう年でない年）", JSON.stringify(s));
  const leap = sevenDaySummary([rec("2028-02-27", "walking", 10)], "2028-03-04");
  check(leap.from === "2028-02-27" && leap.count === 1, "うるう年の2月29日をまたぐ", JSON.stringify(leap));
  const y = sevenDaySummary([rec("2026-12-29", "walking", 20), rec("2027-01-02", "walking", 5)], "2027-01-02");
  check(y.from === "2026-12-27" && y.minutes === 25, "年をまたぐ");
  check(periodLabel(y.from, y.to) === "2026年12月27日〜2027年1月2日", "年をまたぐ期間の表示", periodLabel(y.from, y.to));
  check(addDays("2026-03-29", -6) === "2026-03-23", "日付の計算は時間帯や夏時間の影響を受けない");
}

console.log("[2] 標準の名前への自動変換");
check(standardCodeFor("ランニング") === "running", "「ランニング」→ランニング");
check(standardCodeFor("  ランニング　") === "running", "前後の空白（全角も）は無視");
check(standardCodeFor("サッカー") === null, "「サッカー」は変えない（曖昧）");
check(standardCodeFor("空中ヨガ") === null, "似た名前は変えない");
check(standardCodeFor("") === null && standardCodeFor("   ") === null, "空は変えない");
check(STANDARD_ACTIVITIES.every((a) => standardCodeFor(a.label.toUpperCase()) === a.code), "表示名（大文字にしても）→その札");
check(trimName("　 ボルダリング \t") === "ボルダリング", "前後の空白を取る（中はそのまま）");

console.log("[3] 種類の一覧");
check(STANDARD_ACTIVITIES.length === 16 && ACTIVITY_CODES.length === 17, "標準16種＋その他");
check(new Set(STANDARD_ACTIVITIES.map((a) => a.label)).size === 16, "表示名に重なりがない");
check(groupOf({ code: "treadmill", customGroup: null }) === "gym" && groupOf({ code: "yoga", customGroup: null }) === "flexibility", "標準のグループ");
check(groupOf({ code: "other", customGroup: "sports" }) === "sports" && groupOf({ code: "other", customGroup: null }) === "other", "自由入力のグループ（なければその他）");
check(activityName({ code: "other", customName: "ボルダリング" }) === "ボルダリング" && activityName({ code: "tennis", customName: null }) === "テニス", "表示名");

console.log("[4] よく使う運動・前回の時間");
{
  const rs = sortRecords([
    rec("2026-12-01", "walking", 20),
    rec("2026-12-05", "other", 45, { customName: "ボルダリング", customGroup: "sports" }),
    rec("2026-12-05", "tennis", 90),
    rec("2026-12-08", "walking", 35),
    rec("2026-12-02", "other", 10, { customName: "ボルダリング", customGroup: "other" }),
  ]);
  check(rs[0].doneOn === "2026-12-08" && rs[1].doneOn === "2026-12-05" && rs[1].code === "tennis", "並び：日付→登録した時刻の新しい順");
  const q = quickChoices(rs);
  check(q.length === 6 && q[0].code === "walking" && q[1].code === "tennis" && q[2].customName === "ボルダリング", "最近記録した種類が先（重ならない）", JSON.stringify(q.map((x) => x.customName ?? x.code)));
  check(q[2].customGroup === "sports", "自由入力は最新のグループを引き継ぐ");
  check(q.slice(3).every((x) => DEFAULT_QUICK.includes(x.code)) && !q.slice(3).some((x) => x.code === "walking"), "足りない分は決まった種類で埋める（重ならない）");
  check(quickChoices([]).map((x) => x.code).join() === DEFAULT_QUICK.join(), "記録がない人は決まった6つ");
  check(lastMinutesFor(rs, { code: "walking", customName: null }) === 35, "前回の時間（いちばん新しい記録）");
  check(lastMinutesFor(rs, { code: "other", customName: "ボルダリング" }) === 45, "自由入力も名前ごとに前回の時間");
  check(lastMinutesFor(rs, { code: "yoga", customName: null }) === null, "初めての種類は null（画面では30分）");
  const cs = customChoices(rs);
  check(cs.length === 1 && cs[0].customName === "ボルダリング" && cs[0].customGroup === "sports", "自分で入れた運動の一覧（重ならない）");
}

console.log("[5] 入力のたしかめ・日付の表示");
check(isMinutes(1) && isMinutes(600) && !isMinutes(0) && !isMinutes(601) && !isMinutes(1.5) && !isMinutes("30"), "時間：1〜600の整数");
check(isIntensity(1) && isIntensity(3) && !isIntensity(0) && !isIntensity(4) && !isIntensity(null), "きつさ：1〜3");
check(dayLabel("2026-12-09", "2026-12-09") === "12月9日（水）", "日付の表示（曜日つき）", dayLabel("2026-12-09", "2026-12-09"));
check(dayLabel("2025-12-31", "2026-12-09") === "2025年12月31日（水）", "去年の日付は年もつける", dayLabel("2025-12-31", "2026-12-09"));

console.log(`\n結果：OK ${pass} / NG ${fail}`);
process.exit(fail ? 1 : 0);
