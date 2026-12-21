// フェーズ2 手順2-4：予定と記録のつなぎ（選べるか・元に戻し方・日付を変えると外れるか・ボタン）の計算のテスト
// 使い方（gym-calendar フォルダで）：npm run test:calendar-link
import {
  brokenByRule,
  brokenBySpan,
  dayInSpan,
  isLinked,
  linkOps,
  offsetText,
  planChoices,
  plansForDay,
  POSTPONE_DAYS,
  postponeChoices,
  postponeRange,
  restoreCall,
  ruleSpanOn,
  sameKey,
  sameState,
  sessionChoices,
  sessionsForPlan,
  spanDays,
} from "../src/lib/calendar/links.ts";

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
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const TZ = "Asia/Tokyo";

const P1 = { eventId: "e1", seriesId: null, occurrenceDate: null };
const P2 = { eventId: null, seriesId: "s1", occurrenceDate: "2026-12-21" };
const P3 = { eventId: null, seriesId: "s1", occurrenceDate: "2026-12-23" };
const NONE = { eventId: null, seriesId: null, occurrenceDate: null };

console.log("[1] 予定の見分け");
{
  check(sameKey(P1, { ...P1 }), "同じ1回だけの予定");
  check(!sameKey(P2, P3), "同じ繰り返しでも別の回は別");
  check(!sameKey(P1, P2), "1回だけと繰り返しは別");
  check(sameKey(NONE, NONE) && !sameKey(NONE, P1), "つながりなし同士は同じ／なしと予定は別");
  check(!isLinked(NONE) && isLinked(P1) && isLinked(P2), "つながっているかの判定");
  check(sameState({ mode: "auto", ...P1 }, { mode: "auto", ...P1 }) && !sameState({ mode: "auto", ...P1 }, { mode: "manual", ...P1 }),
    "状態は「つなぎ方」も含めて比べる（自動と手動は別）");
}

console.log("\n[2] 元に戻すときに呼ぶもの（つなぎ方まで戻す）");
{
  check(eq(restoreCall({ mode: "manual", ...P2 }), { fn: "link_workout_session", key: { mode: "manual", ...P2 } }), "前が「自分でつないだ」→ 同じ予定に手でつなぐ");
  check(restoreCall({ mode: "off", ...NONE }).fn === "unlink_workout_session", "前が「自分で外した」→ 外す");
  check(restoreCall({ mode: "auto", ...P1 }).fn === "reset_workout_session_link", "前が「自動でつながっていた」→ 自動に戻す（同じ判定でつながり直す）");
  check(restoreCall({ mode: "auto", ...NONE }).fn === "reset_workout_session_link", "前が「自動・つながりなし」→ 自動に戻す");
}

console.log("\n[3] 日付（その人の時間帯）");
{
  const sp = spanDays("2026-12-21T14:00:00Z", "2026-12-21T15:00:00Z", TZ); // 23:00〜24:00
  check(eq(sp, { startDate: "2026-12-21", endDate: "2026-12-21" }), "終わりちょうど0時は前の日のうち（DB と同じ）", JSON.stringify(sp));
  const sp2 = spanDays("2026-12-21T14:00:00Z", "2026-12-21T16:00:00Z", TZ); // 23:00〜翌1:00
  check(eq(sp2, { startDate: "2026-12-21", endDate: "2026-12-22" }), "日をまたぐ予定は始まる日〜終わる日", JSON.stringify(sp2));
  check(dayInSpan("2026-12-22", sp2) && !dayInSpan("2026-12-23", sp2), "翌日の記録はつなげる、翌々日はつなげない");
}

console.log("\n[4] 一覧に出すもの（その日だけ。日をまたぐ予定は翌日も）");
{
  const sessions = [
    { id: "a", startedAt: "2026-12-20T14:59:00Z" }, // 12/20 23:59
    { id: "b", startedAt: "2026-12-21T09:00:00Z" }, // 12/21 18:00
    { id: "c", startedAt: "2026-12-21T15:30:00Z" }, // 12/22 0:30
    { id: "d", startedAt: "2026-12-22T15:00:00Z" }, // 12/23 0:00
  ];
  check(eq(sessionsForPlan(sessions, { startDate: "2026-12-21", endDate: "2026-12-21" }, TZ).map((s) => s.id), ["b"]), "1日の予定：その日の記録だけ");
  check(eq(sessionsForPlan(sessions, { startDate: "2026-12-21", endDate: "2026-12-22" }, TZ).map((s) => s.id), ["b", "c"]), "日をまたぐ予定：翌日の記録も");
  const plans = [
    { id: "x", startDate: "2026-12-21", endDate: "2026-12-21" },
    { id: "y", startDate: "2026-12-21", endDate: "2026-12-22" },
    { id: "z", startDate: "2026-12-22", endDate: "2026-12-22" },
  ];
  check(eq(plansForDay(plans, "2026-12-22").map((p) => p.id), ["y", "z"]), "記録の日：その日に始まる予定と、前の日から続く予定");
}

console.log("\n[5] 記録を選ぶ一覧（予定から「記録とつなぐ」）");
{
  const s = (id, at, link) => ({ id, startedAt: at, endedAt: null, location: "gym", exerciseNames: [], setCount: 0, link });
  const list = sessionChoices(P1, [
    s("m", "2026-12-21T12:00:00Z", { mode: "manual", ...P3 }),
    s("c", "2026-12-21T09:00:00Z", { mode: "auto", ...P1 }),
    s("a", "2026-12-21T10:00:00Z", { mode: "auto", ...P2 }),
    s("o", "2026-12-21T11:00:00Z", { mode: "off", ...NONE }),
    s("f", "2026-12-21T13:00:00Z", { mode: "auto", ...NONE }),
  ], (k) => (sameKey(k, P2) ? "朝ジム" : sameKey(k, P3) ? "夜ジム" : null));
  check(eq(list.map((c) => c.session.id), ["c", "a", "o", "m", "f"]), "開始時刻の順");
  const by = Object.fromEntries(list.map((c) => [c.session.id, c]));
  check(by.c.state === "current" && !by.c.selectable, "いまこの予定とつながっている記録は選べない（もうつながっている）");
  check(by.a.state === "auto_other" && by.a.selectable && by.a.otherPlanTitle === "朝ジム", "ほかの予定と自動でつながっている記録は選べる（相手の名前を出す）");
  check(by.m.state === "manual_other" && !by.m.selectable && by.m.otherPlanTitle === "夜ジム", "ほかの予定と自分でつないだ記録は選べない");
  check(by.o.state === "off" && by.o.selectable, "自分で外した記録は選べる");
  check(by.f.state === "free" && by.f.selectable, "つながっていない記録は選べる");
  check(sessionChoices(P1, [], () => null).length === 0, "候補がないときは空（画面で案内を出す）");
}

console.log("\n[6] 予定を選ぶ一覧（記録から「予定とつなぐ」「つなぎ先を変更する」）");
{
  const p = (key, at, linked, mode, title = "ジム") => ({
    key, title, startsAt: at, endsAt: at, startDate: "2026-12-21", endDate: "2026-12-21", linkedSessionId: linked, linkMode: mode,
  });
  const list = planChoices("me", [
    p(P3, "2026-12-21T12:00:00Z", "other2", "manual"),
    p(P1, "2026-12-21T09:00:00Z", "me", "manual"),
    p(P2, "2026-12-21T10:00:00Z", "other1", "auto"),
    p({ eventId: "e9", seriesId: null, occurrenceDate: null }, "2026-12-21T11:00:00Z", null, null),
  ], (id) => (id === "other1" ? "2026-12-21T10:05:00Z" : id === "other2" ? "2026-12-21T12:10:00Z" : null));
  check(eq(list.map((c) => c.state), ["current", "auto_other", "free", "manual_other"]), "開始時刻の順・それぞれの状態", JSON.stringify(list.map((c) => c.state)));
  check(!list[0].selectable && list[1].selectable && list[2].selectable && !list[3].selectable, "選べるのは、自動でつながっている予定とつながっていない予定");
  check(list[1].otherStartedAt === "2026-12-21T10:05:00Z" && list[3].otherStartedAt === "2026-12-21T12:10:00Z", "いまつながっている別の記録の時刻を出す");
}

console.log("\n[7] 日付を変えると、自分でつないだつながりが外れるか");
{
  const links = [
    { sessionId: "a", startedAt: "2026-12-21T09:00:00Z" }, // 12/21
    { sessionId: "b", startedAt: "2026-12-21T15:30:00Z" }, // 12/22 0:30
  ];
  check(eq(brokenBySpan(links, { startDate: "2026-12-21", endDate: "2026-12-21" }, TZ), ["b"]), "同じ日の中で時刻を変える：その日の記録は外れない");
  check(eq(brokenBySpan(links, { startDate: "2026-12-21", endDate: "2026-12-22" }, TZ), []), "日をまたぐ予定なら翌日の記録も外れない");
  check(eq(brokenBySpan(links, { startDate: "2026-12-23", endDate: "2026-12-23" }, TZ), ["a", "b"]), "別の日に動かすと外れる");

  // 繰り返し：月・水 18:00 60分。2026-12-21＝月、12-23＝水
  const rule = { weekdays: [1, 3], startTime: "18:00", durationMin: 60, startsOn: "2026-12-01", untilOn: null, ruleTimeZone: TZ };
  check(eq(ruleSpanOn("2026-12-21", rule, TZ), { startDate: "2026-12-21", endDate: "2026-12-21" }) && ruleSpanOn("2026-12-22", rule, TZ) === null,
    "決まりの回がある日・ない日");
  const sl = [
    { sessionId: "mon", startedAt: "2026-12-21T09:10:00Z", occurrenceDate: "2026-12-21" },
    { sessionId: "wed", startedAt: "2026-12-23T09:10:00Z", occurrenceDate: "2026-12-23" },
  ];
  check(eq(brokenByRule(sl, rule, new Map(), TZ), []), "決まりが同じなら外れない");
  check(eq(brokenByRule(sl, { ...rule, startTime: "07:00" }, new Map(), TZ), []), "時刻だけ変える（同じ日のうち）なら外れない");
  check(eq(brokenByRule(sl, { ...rule, weekdays: [1, 4] }, new Map(), TZ), ["wed"]), "水曜をやめると、水曜の回のつながりが外れる");
  check(eq(brokenByRule(sl, { ...rule, untilOn: "2026-12-22" }, new Map(), TZ), ["wed"]), "終了日を前にすると、その後の回のつながりが外れる");
  check(eq(brokenByRule(sl, { ...rule, startTime: "23:30", durationMin: 60 }, new Map(), TZ), []), "夜中にまたいでも、始まる日の記録は外れない");
  const ov = new Map([["2026-12-23", { startDate: "2026-12-23", endDate: "2026-12-23" }]]);
  check(eq(brokenByRule(sl, { ...rule, startTime: "06:00" }, ov, TZ), []), "「この回だけ変更」した回は、その回の日時で判断する");
  const ovMoved = new Map([["2026-12-23", { startDate: "2026-12-24", endDate: "2026-12-24" }]]);
  check(eq(brokenByRule(sl, rule, ovMoved, TZ), ["wed"]), "「この回だけ」別の日にした回は、記録の日と合わなければ外れる");
}

console.log("\n[8] 中身の小窓に出すボタン");
{
  const entry = (type, linkMode, extra = {}) => ({
    id: "x", type, title: "", allDay: false, start: "", end: null,
    detail: { heading: "", ref: null, memo: null, plan: null, session: null, activity: null, linkMode, ...extra },
  });
  const gymRef = { kind: "gym" };
  const ses = { id: "s" };
  check(eq(linkOps(entry("planned", null, { ref: gymRef })), ["pick-session"]), "予定（つながりなし）：記録とつなぐ");
  check(eq(linkOps(entry("skipped", null, { ref: gymRef })), ["pick-session"]), "未実施：記録とつなぐ");
  check(eq(linkOps(entry("busy", null, { ref: { kind: "busy" } })), []), "空いていない時間：つなぎのボタンなし");
  check(eq(linkOps(entry("done", "auto", { ref: gymRef, session: ses })), ["change", "unlink"]), "自動でつながった完了：変更・外す");
  check(eq(linkOps(entry("done", "manual", { ref: gymRef, session: ses })), ["change", "unlink", "reset"]), "自分でつないだ完了：変更・外す・自動に戻す");
  check(eq(linkOps(entry("workout", "auto", { session: ses })), ["pick-plan"]), "予定なしの筋トレ：予定とつなぐ");
  check(eq(linkOps(entry("workout", "off", { session: ses })), ["pick-plan", "reset"]), "自分で外した筋トレ：予定とつなぐ・自動に戻す");
  check(eq(linkOps(entry("activity", null, { activity: {} })), []), "運動記録：つなぎのボタンなし");
}

console.log("[延期] ほかの日の予定を動かしてつなぐ候補（2026-12-20 本人決定）");
{
  const plan = (id, startDate, opts = {}) => ({
    key: { eventId: id, seriesId: null, occurrenceDate: null },
    title: id,
    startsAt: `${startDate}T09:00:00.000Z`,
    endsAt: `${startDate}T10:00:00.000Z`,
    startDate,
    endDate: opts.endDate ?? startDate,
    linkedSessionId: opts.linked ?? null,
    linkMode: opts.linked ? "auto" : null,
  });
  const day = "2027-01-03";
  const list = [
    plan("dec23", "2026-12-23"), // 11日前
    plan("jan05", "2027-01-05"), // 2日後
    plan("jan01", "2027-01-01"), // 2日前
    plan("same", "2027-01-03"), // 同じ日＝ふつうの一覧へ
    plan("span", "2027-01-02", { endDate: "2027-01-03" }), // 日をまたいで記録の日にかかる
    plan("done", "2026-12-30", { linked: "x" }), // ほかの記録とつながっている
    plan("far", "2026-12-13"), // 21日前
    plan("edge", "2026-12-14"), // 20日前
    plan("edge2", "2027-01-23"), // 20日後
  ];
  const got = postponeChoices(list, day);
  const ids = got.map((c) => c.plan.title);
  check(eq(ids, ["jan01", "jan05", "dec23", "edge", "edge2"]), "近い順（同じ近さは前の日が先）・20日ちょうどまで", ids.join(","));
  check(!ids.includes("same") && !ids.includes("span"), "記録の日にかかる予定は出ない（ふつうの一覧に出る）");
  check(!ids.includes("done"), "ほかの記録とつながっている予定は出ない");
  check(!ids.includes("far"), "21日離れた予定は出ない");
  check(eq(got.map((c) => c.offsetDays), [-2, 2, -11, -20, 20]), "何日離れているか");
  check(POSTPONE_DAYS === 20, "範囲は前後20日");
  check(eq(postponeRange(day), { from: "2026-12-13", to: "2027-01-24" }), "読む期間は1日ずつ広く");
  check(offsetText(-11) === "11日前の予定" && offsetText(2) === "2日後の予定", "日数の書き方");
  check(eq(postponeChoices([], day), []), "予定がなければ空");
}

console.log(`\n結果：OK ${pass} 件 / NG ${fail} 件`);
process.exit(fail === 0 ? 0 : 1);
