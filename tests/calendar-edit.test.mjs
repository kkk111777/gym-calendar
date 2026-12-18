// フェーズ2 手順2-3：予定を作る・直す・動かすときの計算（時刻と長さのつながり・入力の確かめ・曜日の置きかえ・重なり）のテスト
// 使い方（gym-calendar フォルダで）：npm run test:calendar-edit
import {
  DURATION_PRESETS,
  changeDuration,
  changeEnd,
  changeStart,
  cleanWeekdays,
  endOf,
  endTimeOptions,
  expandPattern,
  findOverlaps,
  formShape,
  isoWeekday,
  overlapWindow,
  replaceWeekday,
  startTimeOptions,
  validatePlan,
  wallClock,
} from "../src/lib/calendar/edit.ts";
import { buildEntries, isDraggable } from "../src/lib/calendar/entries.ts";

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

console.log("[1] 時刻の選びかた（5分刻み）");
{
  const o = startTimeOptions();
  check(o.length === 288 && o[0] === "00:00" && o[1] === "00:05" && o.at(-1) === "23:55", "開始は 00:00〜23:55 の5分刻み（288こ）");
  const odd = startTimeOptions("18:07");
  check(odd.includes("18:07") && odd.length === 289 && odd.indexOf("18:07") === odd.indexOf("18:05") + 1, "今の値が5分刻みでなければ、その値も入る（順番どおり）");
  const e = endTimeOptions("23:00");
  check(e[0].value === 5 && e[0].label === "23:05" && e.find((x) => x.value === 60).label === "翌日 00:00", "終了は開始より後だけ。日をまたぐと「翌日」");
  check(e.every((x) => x.value > 0) && e.at(-1).value === 1440, "終了の候補は開始より後〜24時間まで（開始以前は選べない）");
  check(eq([...DURATION_PRESETS], [15, 30, 45, 60, 90, 120]), "長さの候補は 15・30・45・60・90・120分");
  check(endTimeOptions("10:00", 47).some((x) => x.value === 47), "自分で入れた長さ（47分）も終了の候補に入る");
}

console.log("[2] 開始・終了・長さのつながり");
{
  const f = { startTime: "18:00", durationMin: 60, title: "ジム" };
  const a = changeStart(f, "19:30");
  check(a.durationMin === 60 && endOf(a.startTime, a.durationMin).time === "20:30", "開始を変える → 長さはそのまま、終了が動く（19:30〜20:30）");
  const b = changeEnd(f, 90);
  check(b.startTime === "18:00" && b.durationMin === 90 && endOf(b.startTime, b.durationMin).time === "19:30", "終了を変える → 開始はそのまま、長さが変わる");
  const c = changeDuration(f, 45);
  check(c.startTime === "18:00" && endOf(c.startTime, c.durationMin).time === "18:45", "長さを変える → 開始はそのまま、終了が動く");
  check(a.title === "ジム" && b.title === "ジム", "ほかの欄は変わらない");
  const n = endOf("23:30", 90);
  check(n.nextDay && n.label === "翌日 01:00", "日をまたぐ終了は「翌日 01:00」");
}

console.log("[3] 入力の確かめ");
{
  const base = {
    kind: "gym", title: "ジム", memo: "", allDay: false, date: "2026-12-20", startTime: "18:00", durationMin: 60,
    endDate: "2026-12-20", repeat: false, weekdays: [7], startsOn: "2026-12-20", untilOn: null,
  };
  const once = formShape("create", false);
  const rep = formShape("create", true);
  check(validatePlan(base, once).length === 0, "ふつうのジム予定はOK");
  check(validatePlan({ ...base, title: "  " }, once).some((e) => e.includes("名前")), "名前が空ならだめ");
  check(validatePlan({ ...base, title: "あ".repeat(51) }, once).some((e) => e.includes("50文字")), "名前は50文字まで");
  check(validatePlan({ ...base, memo: "あ".repeat(501) }, once).some((e) => e.includes("500文字")), "メモは500文字まで");
  check(validatePlan({ ...base, allDay: true }, once).some((e) => e.includes("終日にはできません")), "ジム予定は終日にできない");
  check(validatePlan({ ...base, durationMin: 0 }, once).some((e) => e.includes("長さ")), "長さ0分はだめ（終了が開始以前になる）");
  check(validatePlan({ ...base, durationMin: -30 }, once).some((e) => e.includes("長さ")), "長さがマイナスはだめ");
  check(validatePlan({ ...base, durationMin: 1441 }, once).some((e) => e.includes("長さ")), "24時間を超える長さはだめ");
  check(validatePlan({ ...base, durationMin: 12.5 }, once).some((e) => e.includes("長さ")), "長さは整数だけ");
  check(validatePlan({ ...base, durationMin: NaN }, once).some((e) => e.includes("長さ")), "長さが空ならだめ");
  check(validatePlan({ ...base, durationMin: 47 }, once).length === 0, "自分で入れた長さ（47分）はOK");
  check(validatePlan({ ...base, startTime: "25:00" }, once).some((e) => e.includes("開始")), "おかしな開始時刻はだめ");
  check(validatePlan({ ...base, date: "2026-02-30" }, once).some((e) => e.includes("日付")), "ない日付はだめ");
  const busyDay = { ...base, kind: "busy", allDay: true, endDate: "2026-12-22" };
  check(validatePlan(busyDay, once).length === 0, "空いていない時間の終日（3日間）はOK");
  check(validatePlan({ ...busyDay, endDate: "2026-12-19" }, once).some((e) => e.includes("終わりの日")), "終わりの日が始まりより前はだめ");
  check(validatePlan({ ...busyDay, endDate: "2027-01-25" }, once).some((e) => e.includes("31日")), "終日は31日まで");
  const r = { ...base, repeat: true, weekdays: [1, 3, 5] };
  check(validatePlan(r, rep).length === 0, "複数の曜日・終了日なしの繰り返しはOK");
  check(validatePlan({ ...r, weekdays: [] }, rep).some((e) => e.includes("曜日")), "曜日なしはだめ");
  check(validatePlan({ ...r, untilOn: "2026-12-19" }, rep).some((e) => e.includes("終了日")), "終了日が開始日より前はだめ");
  check(validatePlan({ ...r, untilOn: "2026-12-20" }, rep).length === 0, "終了日＝開始日はOK");
  check(validatePlan({ ...r, untilOn: "2027-03-31" }, rep).length === 0, "終了日ありはOK");
  check(validatePlan({ ...r, startsOn: "" }, rep).some((e) => e.includes("開始日")), "繰り返しの開始日が空ならだめ");
  // 以降すべて：開始日の欄は見せない（その回から）ので確かめない
  const fol = formShape("following", true);
  check(!fol.startsOn && fol.repeat && !fol.date, "以降すべて：曜日・終了日の欄だけ（開始日と日付の欄はない）");
  check(validatePlan({ ...r, startsOn: "" }, fol).length === 0, "以降すべて：開始日が空でもOK（その回から）");
  const all = formShape("all", true);
  check(all.startsOn && all.repeat && !all.date, "すべて：開始日の欄もある");
  const one = formShape("this", false);
  check(one.date && !one.repeat, "この予定のみ：日付の欄だけ（曜日はない）");
  check(eq(cleanWeekdays([3, 1, 3, 9, 0, "2", 7]), [1, 3, 7]), "曜日はかぶりとおかしな値を除いて並べる");
}

console.log("[4] 繰り返しの回を動かす（曜日の置きかえ）");
{
  check(isoWeekday("2026-12-21") === 1 && isoWeekday("2026-12-27") === 7, "曜日の番号：月＝1 … 日＝7");
  check(eq(replaceWeekday([1, 3], "2026-12-23", "2026-12-24"), [1, 4]), "月・水 の水曜の回を木曜へ → 月・木");
  check(eq(replaceWeekday([1, 3], "2026-12-23", "2026-12-23"), [1, 3]), "同じ曜日の中で時刻だけ動かす → 曜日はそのまま");
  check(eq(replaceWeekday([1, 3], "2026-12-23", "2026-12-21"), [1]), "水曜の回を月曜へ（もうある曜日）→ 月だけ");
  check(eq(replaceWeekday([7], "2026-12-27", "2026-12-26"), [6]), "日曜の回を前の日（土曜）へ");
}

console.log("[5] 重なり");
{
  const h = (iso) => Date.parse(iso);
  const gym = (k, s, e) => ({ key: k, kind: "gym", start: h(s), end: h(e), label: k });
  const busy = (k, s, e) => ({ key: k, kind: "busy", start: h(s), end: h(e), label: k });
  const cand = [gym("c", "2026-12-20T09:00:00Z", "2026-12-20T10:00:00Z")];
  check(findOverlaps(cand, [gym("a", "2026-12-20T09:30:00Z", "2026-12-20T10:30:00Z")]).length === 1, "ジム予定どうしが重なる → 知らせる");
  check(findOverlaps(cand, [busy("b", "2026-12-20T08:00:00Z", "2026-12-20T09:01:00Z")]).length === 1, "空いていない時間と重なる → 知らせる");
  check(findOverlaps(cand, [gym("a", "2026-12-20T10:00:00Z", "2026-12-20T11:00:00Z")]).length === 0, "終了＝次の開始（ちょうど続いている）は重なりではない");
  check(findOverlaps(cand, [busy("b", "2026-12-20T08:00:00Z", "2026-12-20T09:00:00Z")]).length === 0, "前の予定の終了＝開始も重なりではない");
  check(findOverlaps([busy("c", "2026-12-20T09:00:00Z", "2026-12-20T10:00:00Z")], [busy("b", "2026-12-20T09:00:00Z", "2026-12-20T10:00:00Z")]).length === 0,
    "空いていない時間どうしは知らせない");
  check(findOverlaps(cand, [gym("a", "2026-12-20T08:00:00Z", "2026-12-20T12:00:00Z")]).length === 1, "すっぽり包まれていても重なり");
  const two = [gym("c1", "2026-12-20T09:00:00Z", "2026-12-20T10:00:00Z"), gym("c2", "2026-12-21T09:00:00Z", "2026-12-21T10:00:00Z")];
  check(findOverlaps(two, [busy("b", "2026-12-20T00:00:00Z", "2026-12-22T00:00:00Z")]).length === 1, "同じ相手は1回だけ");
  const many = Array.from({ length: 9 }, (_, i) => gym(`x${i}`, "2026-12-20T09:00:00Z", "2026-12-20T09:30:00Z"));
  check(findOverlaps(cand, many).length === 5, "多くても5件まで");
}

console.log("[6] 繰り返しを広げる（重なりを調べる期間）");
{
  const p = { allDay: false, weekdays: [1, 3, 5], startTime: "18:00", durationMin: 60, startsOn: "2026-12-21", untilOn: null };
  const x = expandPattern(p, "2026-12-21", "2026-12-27", TZ);
  check(eq(x.map((d) => d.date), ["2026-12-21", "2026-12-23", "2026-12-25"]), "月・水・金に出る");
  check(new Date(x[0].start).toISOString() === "2026-12-21T09:00:00.000Z" && x[0].end - x[0].start === 3600000, "日本時間18:00〜19:00");
  const u = expandPattern({ ...p, untilOn: "2026-12-23" }, "2026-12-21", "2026-12-27", TZ);
  check(eq(u.map((d) => d.date), ["2026-12-21", "2026-12-23"]), "終了日より後は出ない");
  const ad = expandPattern({ ...p, allDay: true, startTime: null, durationMin: null }, "2026-12-21", "2026-12-21", TZ);
  check(ad.length === 1 && ad[0].end - ad[0].start === 86400000 && new Date(ad[0].start).toISOString() === "2026-12-20T15:00:00.000Z", "終日は日本時間の0時〜次の日0時");
  const w = overlapWindow("2026-01-05", null, "2026-12-18");
  check(w.from === "2026-12-18" && w.to === "2027-02-11", "過去から始まる繰り返しは、今日から8週間を調べる", JSON.stringify(w));
  const w2 = overlapWindow("2027-03-01", "2027-03-10", "2026-12-18");
  check(w2.from === "2027-03-01" && w2.to === "2027-03-10", "先の繰り返しは、開始日から（終了日まで）");
  const w3 = overlapWindow("2026-01-05", "2026-01-31", "2026-12-18");
  check(w3.from === "2026-01-05" && w3.to === "2026-01-31", "全部過去の繰り返しは、その期間");
}

console.log("[7] カレンダー部品の日時 → その人の時間帯");
{
  check(eq(wallClock("2026-12-20T18:00:00+09:00", TZ), { date: "2026-12-20", time: "18:00" }), "時間帯つき（+09:00）");
  check(eq(wallClock("2026-12-20T09:00:00Z", TZ), { date: "2026-12-20", time: "18:00" }), "UTC（Z）は日本時間に直す");
  check(eq(wallClock("2026-12-20T23:30:00Z", TZ), { date: "2026-12-21", time: "08:30" }), "UTCで前の日でも、日本時間の日付になる");
  check(eq(wallClock("2026-12-20T18:00:00", TZ), { date: "2026-12-20", time: "18:00" }), "時間帯なしはそのまま");
  check(eq(wallClock("2026-12-20", TZ), { date: "2026-12-20", time: null }), "日付だけ（終日）");
  check(wallClock("あいう", TZ) === null, "おかしな文字は null");
}

console.log("[8] 引っぱって動かせるもの");
{
  const row = (o) => ({
    source: "single", eventId: "ev1", seriesId: null, occurrenceDate: null, isOverride: false, kind: "gym", title: "ジム",
    memo: null, allDay: false, startsAt: "2026-12-17T09:00:00Z", endsAt: "2026-12-17T10:30:00Z", startDate: "2026-12-17",
    endDate: "2026-12-17", linkedSessionId: null, linkMode: null, status: "planned", ...o,
  });
  const s = { id: "w1", startedAt: "2026-12-17T09:10:00Z", endedAt: "2026-12-17T10:00:00Z", location: "gym", exerciseNames: [], setCount: 1 };
  const s2 = { ...s, id: "w2", startedAt: "2026-12-18T09:10:00Z" };
  const es = buildEntries(
    [row({}), row({ eventId: "ev2", status: "done", linkedSessionId: "w1" }), row({ eventId: "ev3", status: "skipped" }), row({ eventId: "ev4", kind: "busy", status: null })],
    [s, s2],
    [{ id: "a1", doneOn: "2026-12-17", name: "ランニング", minutes: 30, intensityLabel: "楽" }],
  );
  const by = (id) => es.find((e) => e.id === id);
  check(isDraggable(by("e:ev1")), "予定（青）は動かせる");
  check(isDraggable(by("e:ev3")), "未実施（赤）の予定は動かせる");
  check(isDraggable(by("e:ev4")), "空いていない時間は動かせる");
  check(!isDraggable(by("e:ev2")), "完了（記録とつながった予定）は動かせない（直すからはできる）");
  check(!isDraggable(by("w:w2")), "予定なしの筋トレ記録は動かせない");
  check(!isDraggable(by("a:a1")), "運動記録は動かせない");
  check(by("e:ev1").detail.ref?.eventId === "ev1" && by("w:w2").detail.ref === null, "予定には直すための番号があり、記録にはない");
}

console.log(`\n結果：OK ${pass} 件 / NG ${fail} 件`);
process.exit(fail ? 1 : 0);
