// 手順3-5-①：行ける曜日・時間帯・分け方（たしかめ・DB の形・計算への渡し方・候補の日時）のテスト
// 使い方（gym-calendar フォルダで）：npm run test:schedule
import { DEFAULT_AVAILABILITY } from "../src/lib/menu/availability.ts";
import { buildMenuProposal } from "../src/lib/menu/candidates.ts";
import { toMenuInput } from "../src/lib/menu/convert.ts";
import { toProposalView } from "../src/lib/menu/view.ts";
import { DEFAULT_SCHEDULE, checkSchedule, lengthIn, scheduleFromRow, scheduleText, scheduleToRow, scheduleWarnings, splitForEngine, toAvailability } from "../src/lib/settings/schedule.ts";

let pass = 0;
let fail = 0;
function check(ok, label, detail = "") {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? "OK  " : "NG  "} ${label}${!ok && detail ? `（${detail}）` : ""}`);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const base = { days: [1, 3, 6], weekday: { from: 1140, to: 1320 }, weekend: { from: 480, to: 720 }, split: "full", priority: null };
const code = (o) => checkSchedule({ ...base, ...o }).code;

console.log("[1] 入力のたしかめ");
check(checkSchedule(base).ok && checkSchedule(DEFAULT_SCHEDULE).ok, "正しい設定は通る");
check(same(checkSchedule({ ...base, days: [0, 6, 1, 1] }).data.days, [1, 6, 0]), "曜日は重なりを除いて、月曜から並べる");
check(code({ days: [] }) === "no_days", "曜日が0個→止まる");
check(code({ days: [7] }) === "bad_input" && code({ days: ["1"] }) === "bad_input" && code({ days: null }) === "bad_input", "ない曜日・文字・空→止まる");
check(code({ weekday: { from: 1200, to: 1140 } }) === "bad_weekday" && code({ weekday: { from: 1200, to: 1200 } }) === "bad_weekday", "終わりが始まりより前・同じ→止まる");
check(code({ weekday: { from: 1200, to: 1230 } }) === "bad_weekday" && checkSchedule({ ...base, weekday: { from: 1200, to: 1260 } }).ok, "30分は止まり、ちょうど1時間は通る");
check(checkSchedule({ ...base, weekend: { from: 0, to: 1440 } }).ok && code({ weekend: { from: 0, to: 1470 } }) === "bad_weekend" && code({ weekend: { from: -30, to: 600 } }) === "bad_weekend", "0:00〜24:00 は通り、はみ出すと止まる");
check(code({ weekend: { from: 485, to: 720 } }) === "bad_weekend" && code({ weekend: { from: "480", to: 720 } }) === "bad_weekend" && code({ weekend: null }) === "bad_weekend", "30分きざみでない・文字・空→止まる");
check(checkSchedule({ ...base, priority: "post" }).data.priority === "post" && checkSchedule({ ...base, priority: undefined }).data.priority === null && code({ priority: "chest" }) === "bad_priority", "優先したい部位：4つのどれか、か「とくになし」だけ");
check(code({ split: "x" }) === "bad_split" && checkSchedule(null).code === "bad_input", "ない分け方・形が違う→止まる");

console.log("\n[2] DB の形と、計算への渡し方");
check(same(scheduleFromRow(scheduleToRow(base)), base), "DB の形にして戻しても同じ");
check(scheduleFromRow(null) === null && scheduleFromRow({ gym_days: null }) === null, "まだ設定していない→null");
check(same(toAvailability(base), { days: "月,水,土", weekdayWindow: "19:00-22:00", weekendWindow: "8:00-12:00" }), "計算が読む形になる");
check(splitForEngine("full") === "全身" && splitForEngine("upper_lower") === "上下交互", "分け方の名前");
check(scheduleText(DEFAULT_SCHEDULE) === "毎日／平日 18:00〜22:00／土日 9:00〜21:00", "初期値の言葉");
check(scheduleText({ ...base, days: [1, 3] }) === "月・水／平日 19:00〜22:00" && scheduleText({ ...base, days: [0] }) === "日／土日 8:00〜12:00", "行かない側の時間は出さない");
const tight = { ...base, weekday: { from: 1140, to: 1200 } };
check(scheduleWarnings(tight, 90).length === 1 && scheduleWarnings(tight, 60).length === 0 && scheduleWarnings({ ...tight, days: [6] }, 90).length === 0, "1回の時間が入りきらないときだけ知らせる");

check(scheduleWarnings(tight, 90)[0].includes("60分のメニューになります"), "短い時間帯の曜日は、入る長さになると知らせる");
check(same([lengthIn(240, 90), lengthIn(60, 90), lengthIn(45, 60), lengthIn(44, 60), lengthIn(30, 45)], [90, 60, 45, null, null]), "時間帯に入る長さ（90→60→45分）");

console.log("\n[3] 候補の日時とメニュー");
const TZ = "Asia/Tokyo";
const NOW = new Date("2026-12-22T12:00:00+09:00"); // 火曜
const ex = (id, name, w) => ({ id, name, equipment: "barbell", isOwn: false, archived: false, recordType: "weight_reps", step: 2.5, push: 0, pull: 0, legsFront: 0, posterior: 0, ...w });
const exercises = [ex("sq", "スクワット", { legsFront: 1, posterior: 0.5 }), ex("bp", "ベンチプレス", { push: 1 }), ex("dl", "デッドリフト", { posterior: 1, legsFront: 0.5, pull: 0.5 }), ex("pu", "懸垂", { pull: 1 }), ex("rl", "ルーマニアンデッドリフト", { posterior: 1 })];
const set = (exerciseId, n) => ({ id: `${exerciseId}${n}`, exercise_id: exerciseId, set_number: n, weight_kg: 50, reps: 10, rir: null, is_unusual: false, record_type: "weight_reps", duration_sec: null, created_at: `2026-12-18T19:0${n}:00+09:00` });
const source = (schedule, ids) => ({ timeZone: TZ, goal: "hypertrophy", sessionMinutes: 60, location: "gym", schedule, exercises, sessions: [{ id: "s1", endedAt: "2026-12-18T20:00:00+09:00", sets: ids.map((i) => set(i, 1)) }], conditions: [], weights: [], activities: [] });
const run = (schedule, ids = ["bp"]) => {
  const src = source(schedule, ids);
  const input = toMenuInput(src);
  const p = buildMenuProposal(input, { rows: [], workoutStarts: [] }, NOW, schedule ? toAvailability(schedule) : DEFAULT_AVAILABILITY);
  return { p, view: toProposalView(p, input, src, [], NOW) };
};
const starts = (p) => p.candidates.map((c) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(c.start));
const list = (r) => starts(r.p).join(" / ");
const none = run(null);
check(list(none) === list(run(DEFAULT_SCHEDULE)) && none.p.candidates.length === 3, "設定なしと初期値は、同じ候補", list(none));
check(same(none.p.names, run(DEFAULT_SCHEDULE).p.names) && none.p.side === "全身", "設定なしと初期値は、同じメニュー（全身）");
const picked = run(base);
check(/23.*19:00.*26.*(0)?8:00.*28.*19:00/.test(list(picked)), "月水土・19時から→選んだ曜日と時間だけ", list(picked));
check(run({ ...base, days: [1], weekday: { from: 1380, to: 1440 } }).p.candidates.every((c) => c.end.toISOString().endsWith("15:00:00.000Z")), "23:00〜24:00 でも、24:00 ちょうどに終わる候補が出る");
check(run({ ...base, days: [1, 2, 3, 4, 5], weekday: { from: 1140, to: 1200 } }).p.candidates.length === 3, "1回の時間とちょうど同じ長さでも候補が出る");
check(picked.view.schedule === "月・水・土／平日 19:00〜22:00／土日 8:00〜12:00", "提案の画面に、探している曜日と時間が出る");
const lower = run({ ...base, split: "upper_lower" }, ["bp"]);
const upper = run({ ...base, split: "upper_lower" }, ["sq"]);
check(lower.p.side === "下半身" && upper.p.side === "上半身", "交互：前回が上半身なら下半身、下半身なら上半身");
const names = (r) => r.view.candidates[0].plan.items.map((i) => i.name);
check(names(lower).length > 0 && names(lower).every((n) => ["スクワット", "デッドリフト", "ルーマニアンデッドリフト"].includes(n)), "交互：下半身の日は下半身の種目だけ", names(lower).join());
check(names(upper).length > 0 && names(upper).every((n) => ["ベンチプレス", "懸垂"].includes(n)), "交互：上半身の日は上半身の種目だけ", names(upper).join());

const whyOf = (r, n) => r.view.candidates[0].plan.changes.find((c) => c.what === `外した：${n}`)?.why ?? "";
check(whyOf(lower, "ベンチプレス").includes("下半身の日") && whyOf(upper, "スクワット").includes("上半身の日"), "交互：反対側の種目を外した理由が正しい", whyOf(lower, "ベンチプレス"));
check(!JSON.stringify(run(null).view).includes("反対側の種目"), "全身では、反対側の理由は出ない");

console.log(`\n結果：OK ${pass} / NG ${fail}`);
process.exit(fail ? 1 : 0);
