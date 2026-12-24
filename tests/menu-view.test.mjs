// フェーズ3 手順3-4-①：提案画面に出す内容のテスト
// 使い方（gym-calendar フォルダで）：npm run test:menu-view
process.env.TZ = "UTC";
import { buildMenuProposal } from "../src/lib/menu/candidates.ts";
import { toMenuInput } from "../src/lib/menu/convert.ts";
import { changeWhy, setsText, toProposalView } from "../src/lib/menu/view.ts";
import { fromLocalInputs } from "../src/lib/records/time.ts";

let pass = 0;
let fail = 0;
function check(ok, label, detail) {
  if (ok) {
    pass++;
    console.log(`  OK   ${label}`);
  } else {
    fail++;
    console.log(`  NG   ${label}${detail === undefined ? "" : `（${JSON.stringify(detail)}）`}`);
  }
}
const TZ = "Asia/Tokyo";
const at = (d, t) => fromLocalInputs(d, t, TZ);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ex = (n, name, w, o = {}) => ({ id: id(n), name, equipment: "barbell", isOwn: false, recordType: "weight_reps", step: 2.5, push: w[0], pull: w[1], legsFront: w[2], posterior: w[3], ...o });
const EX = [
  ex(1, "ベンチプレス", [1, 0, 0, 0]), ex(3, "スクワット", [0, 0, 1, 0.5]), ex(16, "ラットプルダウン", [0, 1, 0, 0]), ex(6, "レッグカール", [0, 0, 0, 1]),
  ex(45, "アシスト懸垂", [0, 1, 0, 0], { equipment: "machine", recordType: "assisted_reps" }), ex(57, "プランク", [0, 0, 0, 0], { equipment: "bodyweight", recordType: "time_only" }),
];
let seq = 0;
const set = (n, no, weight, reps, o = {}) => ({ id: `x${++seq}`, session_id: "", exercise_id: id(n), set_number: no, record_type: "weight_reps", weight_kg: weight, reps,
  duration_sec: null, rir: null, is_unusual: false, created_at: new Date(seq * 1000).toISOString(), ...o });
const NOW = new Date(at("2026-12-21", "12:00"));
const view = (sets, o = {}, rows = []) => {
  const source = { timeZone: TZ, goal: "hypertrophy", sessionMinutes: 60, location: "gym", exercises: EX, conditions: [], weights: [], activities: [],
    sessions: sets ? [{ id: "last", endedAt: at("2026-12-20", "19:00"), sets }] : [], ...o };
  const input = toMenuInput(source);
  return toProposalView(buildMenuProposal(input, { rows, workoutStarts: [] }, NOW), input, source, rows, NOW);
};

console.log("[1] 前回の内容の言葉");
{
  check(setsText([set(1, 1, 60, 10), set(1, 2, 60, 9, { rir: 1 })]) === "60kg：10・9回（最後は、あと1回できた）", "重量＋回数");
  check(setsText([set(1, 1, 60, 10), set(1, 2, 62.5, 8, { rir: 0 })]) === "60kg：10回、62.5kg：8回（最後は限界まで）", "途中で重さを変えた");
  check(setsText([set(1, 1, null, 8, { record_type: "reps_only", rir: 4 })]) === "自重：8回（最後は、あと4回以上できた）", "回数のみ");
  check(setsText([set(1, 1, 0, 8)]) === "自重：8回", "昔の「重さ0」の記録も自重と出す");
  check(setsText([set(1, 1, 30, 10, { record_type: "assisted_reps" })]) === "補助30kg：10回", "補助重量");
  const time = (n, s) => set(57, n, null, null, { record_type: "time_only", duration_sec: s });
  check(setsText([time(1, 45), time(2, 90)]) === "45秒・1分30秒", "時間のみ");
}

console.log("[2] 画面に出す内容");
{
  const legs = [set(1, 1, 60, 10), set(1, 2, 60, 10, { rir: 2 }), set(16, 1, 40, 10), set(16, 2, 40, 10, { rir: 2, is_unusual: true }), set(3, 1, 80, 8), set(3, 2, 80, 8, { rir: 0 }),
    set(57, 1, null, null, { record_type: "time_only", duration_sec: 45 })];
  const v = view(legs);
  check(v.last.label === "12月20日（日） 19:00" && v.last.exercises.length === 4 && v.last.exercises.at(-1).text === "45秒", "前回の日時と全種目（日本時間）", v.last);
  check(v.last.exercises[1].unusual && !v.last.exercises[0].unusual, "「いつもと違う」の印");
  check(v.candidates.length === 4 && v.candidates[0].restText.includes("脚の前") && v.candidates[1].restText === null, "早めの候補には、休ませる部位を出す", v.candidates.map((c) => [c.label, c.restText]));
  check(v.candidates[0].label === "12月22日（火） 19:00〜20:00", "候補の日時の書き方", v.candidates[0].label);
  check(v.candidates.filter((c) => c.recommended).length === 1, "おすすめは1つ");
  check(!v.candidates[0].plan.items.some((i) => i.name === "スクワット") && v.candidates[0].recovery.some((r) => r.status.includes("あと約24時間")), "早めの候補のメニューと回復");
  check(v.candidates[1].recovery.every((r) => r.status.includes("推定")) && v.fallback.recovery.every((r) => r.status.includes("推定")), "回復には必ず「推定」と付ける");
  const it = v.candidates[1].plan.items[0];
  check(/ × .+回.* × \dセット/.test(it.line) && it.reasons.length > 0, "メニューの行と理由", it);
  const text = JSON.stringify(v);
  check(!text.includes("999") && !text.includes("undefined") && !text.includes("NaN") && !text.includes("null回"), "計算用の数字や、こわれた文字が出ない");
  check(JSON.stringify(JSON.parse(text)) === text, "画面に渡せる形（文字と数字だけ）");
  const nums = new Set([...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
  check(nums.size > 0 && [...nums].every((n) => v.references.some((r) => r.no === n && r.title)), "文に出る番号の参考文献が全部ある");
}

console.log("[3] 候補なし・記録なし・設定なし");
{
  const none = view(null);
  check(none.empty && none.message.includes("まだ筋トレの記録がありません"), "記録なし");
  const row = (kind, startDate, start, end, o = {}) => ({ source: "single", eventId: "e", seriesId: null, occurrenceDate: null, isOverride: false, kind, title: "ジム（夜）", memo: null,
    allDay: !start, startsAt: start && at(startDate, start), endsAt: start && at(startDate, end), startDate, endDate: startDate, linkedSessionId: null, linkMode: null, status: kind === "gym" ? "planned" : null, ...o });
  const full = view([set(1, 1, 60, 10, { rir: 2 })], {}, [row("busy", "2026-12-21", null, null, { endDate: "2027-02-01" })]);
  check(!full.empty && full.candidates.length === 0 && full.fallback.plan.items.length > 0, "候補0件でも、メニューの例は出る");
  const g = view([set(1, 1, 60, 10, { rir: 2 })], {}, [row("gym", "2026-12-24", "18:00", "19:00"), row("gym", "2026-12-21", "13:00", "14:00", { title: "ジム（昼）" }), row("gym", "2026-12-21", "07:00", "08:00", { title: "過ぎた" })]);
  check(g.nextGym === "12月21日（月） 13:00〜14:00　ジム（昼）", "もう入っている、次のジムの予定", g.nextGym);
  check(full.nextGym === null, "ジムの予定がなければ出さない");
  const un = view([set(1, 1, 60, 10, { rir: 2 })], { goal: null, sessionMinutes: null, location: null });
  check(un.notices.length === 1 && un.notices[0].includes("90分"), "初回設定がまだなら知らせる", un.notices);
  check(view([set(1, 1, 60, 10)], { location: "home" }).notices[0].includes("自宅用"), "自宅の人には、準備中と知らせる");
  check(view([set(1, 1, 60, 10)], { goal: "fat_loss" }).candidates[0].plan.cardio !== null, "やせたい人には有酸素運動も出る");
}

console.log("[4] 変えたところの理由（重なったら両方）");
{
  const why = (o, what = "デッドリフト：重さ 100→72.5kg", note = "軽めの日：10%下げ") => changeWhy({ what, why: note }, [{ name: "デッドリフト", weight: 72.5, rule: 0, reason: "計算しました。", ...o }]);
  check(why({}) === "計算しました。 軽めの日：10%下げ", "計算し直し＋軽めの日", why({}));
  check(why({ rule: 3, reason: "（100→80kg）やり直します。" }).startsWith("（100→80kg）"), "2回続けて届かず＋軽めの日");
  check(why({ rule: 6, reason: "重くします（70→72.5kg）。" }, undefined, "1セット減らします。") === "重くします（70→72.5kg）。 1セット減らします。", "重くする＋セットを減らす");
  check(why({ rule: 6, reason: "重くします（100→102.5kg）。" }) === "軽めの日：10%下げ", "打ち消された「重くする」は出さない");
  check(why({ rule: 9, reason: "同じ重さで" }) === "軽めの日：10%下げ", "重さを変えないルールは出さない");
  check(why({}, undefined, "計算しました。") === "計算しました。", "同じ理由を2回出さない");
  check(why({}, "デッドリフト：セット 4→3") === "軽めの日：10%下げ" && why({}, "外した：デッドリフト") === "軽めの日：10%下げ", "重さが変わっていない行はそのまま");
  // 本物の計算を通して：5回の記録（目的の回数とちがう）＋強い疲れ・寝不足・筋肉痛
  const tired = view([set(1, 1, 100, 4), set(1, 2, 100, 4, { rir: 0 })], {
    conditions: [{ kind: "day_before", logDate: "2026-12-21", sessionId: null, loggedAt: at("2026-12-21", "10:00"), sleepHours: 4, fatigue: 5, soreness: 3 }],
  });
  const c = [tired.fallback, ...tired.candidates].map((x) => x.plan ?? x).flatMap((p) => p.changes).find((x) => x.what.startsWith("ベンチプレス：重さ"));
  check(!!c && c.why.includes("重さを計算しました") && c.why.includes("軽めの日"), "計算を通しても、両方の理由が出る", c ?? tired.ready);
}

console.log(`\n結果：OK ${pass} / NG ${fail}`);
if (fail > 0) process.exit(1);
