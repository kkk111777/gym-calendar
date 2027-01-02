// フェーズ3 手順3-3：ジムの候補日時（予定・記録・時間帯・回復）のテスト
// 使い方（gym-calendar フォルダで）：npm run test:menu-candidates
// サーバーと同じ世界標準時で動かす
process.env.TZ = "UTC";
import * as N from "../src/lib/engine/index.ts";
import { DEFAULT_AVAILABILITY } from "../src/lib/menu/availability.ts";
import { buildMenuProposal, toEvents } from "../src/lib/menu/candidates.ts";
import { toMenuInput } from "../src/lib/menu/convert.ts";
import { addDays } from "../src/lib/calendar/entries.ts";
import { fromLocalInputs, toLocalInputs } from "../src/lib/records/time.ts";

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
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const TZ = "Asia/Tokyo";
const at = (date, time, tz = TZ) => fromLocalInputs(date, time, tz);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ex = (n, name, w) => ({ id: id(n), name, equipment: "barbell", isOwn: false, recordType: "weight_reps", step: 2.5, push: w[0], pull: w[1], legsFront: w[2], posterior: w[3] });
const EX = [ex(1, "ベンチプレス", [1, 0, 0, 0]), ex(3, "スクワット", [0, 0, 1, 0.5]), ex(6, "レッグカール", [0, 0, 0, 1]), ex(16, "ラットプルダウン", [0, 1, 0, 0])];
let seq = 0;
const sets = (n, count, o = {}) => Array.from({ length: count }, (_, i) => ({
  id: `x${++seq}`, session_id: "", exercise_id: id(n), set_number: i + 1, record_type: "weight_reps", weight_kg: 60, reps: 10, duration_sec: null,
  rir: i === count - 1 ? 2 : null, is_unusual: false, created_at: new Date(seq * 1000).toISOString(), ...o,
}));
// 最後の筋トレ：12/20（日）19:00 に終えた → 押す筋肉の回復の目安は 12/22（火）19:00
const LAST = at("2026-12-20", "19:00");
const input = (o = {}) => toMenuInput({ timeZone: TZ, goal: "hypertrophy", sessionMinutes: 60, exercises: EX, conditions: [], weights: [], activities: [],
  sessions: [{ id: "last", endedAt: LAST, sets: sets(1, 3) }], ...o });
const NOW = new Date(at("2026-12-21", "12:00"));
const row = (kind, date, start, end, o = {}) => ({
  source: "single", eventId: "e", seriesId: null, occurrenceDate: null, isOverride: false, kind, title: "予定", memo: null, allDay: start === null,
  startsAt: start && at(date, start), endsAt: start && at(o.endDate ?? date, end), startDate: date, endDate: o.endDate ?? date, linkedSessionId: null, linkMode: null, status: null, ...o,
});
const busy = (date, start, end, o) => row("busy", date, start, end, o);
const gym = (date, start, end, o) => row("gym", date, start, end, o);
const find = (rows = [], o = {}) => buildMenuProposal(o.input ?? input(), { rows, workoutStarts: o.workouts ?? [] }, o.now ?? NOW, o.availability);
const show = (p, tz = TZ) => p.candidates.map((c) => {
  const s = toLocalInputs(c.start.toISOString(), tz);
  return `${s.date.slice(5)} ${s.time}-${toLocalInputs(c.end.toISOString(), tz).time}`;
});
const is = (p, want, label) => check(same(show(p), want), label, show(p));
const wide = { days: "月,火,水,木,金,土,日", weekdayWindow: "00:00-24:00", weekendWindow: "00:00-24:00" };

console.log("[1] 基本");
{
  is(find(), ["12-22 19:00-20:00", "12-23 18:00-19:00", "12-24 18:00-19:00"], "回復の目安のあとから、別々の日に3つ、早い順");
  is(find([], { input: input({ sessionMinutes: 45 }) }), ["12-22 19:00-19:45", "12-23 18:00-18:45", "12-24 18:00-18:45"], "45分");
  is(find([], { input: input({ sessionMinutes: 90 }) }), ["12-22 19:00-20:30", "12-23 18:00-19:30", "12-24 18:00-19:30"], "90分");
  check(input({ sessionMinutes: null }).data.cfg.durationMin === 90, "初回設定がまだなら v1.8 と同じ90分");
  is(find([], { now: new Date(at("2026-12-26", "10:07")) }), ["12-26 10:15-11:15", "12-27 09:00-10:00", "12-28 18:00-19:00"], "過ぎた時刻は出さず、15分単位に切り上げる（土日は9時から）");
  is(find([], { now: new Date(at("2026-12-26", "10:15")) }), ["12-26 10:15-11:15", "12-27 09:00-10:00", "12-28 18:00-19:00"], "今とちょうど同じ時刻は出してよい");
}

console.log("[2] 利用できる時間帯");
{
  const n = (time) => ({ now: new Date(at("2026-12-23", time)) });
  is(find([], n("21:00")), ["12-23 21:00-22:00", "12-24 18:00-19:00", "12-25 18:00-19:00"], "終わりがちょうど22:00なら出す");
  is(find([], n("21:01")), ["12-23 21:15-22:00", "12-24 18:00-19:00", "12-25 18:00-19:00", "12-26 09:00-10:00"], "60分では22:00を過ぎる日は、45分の「短め」を1つ足し、ふだんの長さは次の日から");
  is(find([], { availability: { ...DEFAULT_AVAILABILITY, days: "水,土" } }), ["12-23 18:00-19:00", "12-26 09:00-10:00", "12-30 18:00-19:00"], "行ける曜日を渡すと切りかわる（手順3-5の準備）");
  is(find([], { availability: { ...DEFAULT_AVAILABILITY, weekdayWindow: "06:30-07:30" } }), ["12-23 06:30-07:30", "12-24 06:30-07:30", "12-25 06:30-07:30"], "時間帯を渡すと切りかわる。長さがちょうどなら入る");
  is(find([], { availability: { ...DEFAULT_AVAILABILITY, weekdayWindow: "06:30-07:29", weekendWindow: "09:00-09:59" } }), ["12-23 06:30-07:15", "12-24 06:30-07:15", "12-25 06:30-07:15"], "時間帯が1分足りなければ、入る長さ（45分）にする");
  is(find([], { availability: { ...DEFAULT_AVAILABILITY, weekdayWindow: "06:30-07:14", weekendWindow: "09:00-09:44" } }), [], "45分も入らなければ出さない");
  is(find([], { availability: { days: "", weekdayWindow: "", weekendWindow: "" } }), [], "行ける曜日が1つもなければ0件（エラーにならない）");
  const before = JSON.stringify(DEFAULT_AVAILABILITY);
  check(before === JSON.stringify({ days: "月,火,水,木,金,土,日", weekdayWindow: "18:00-22:00", weekendWindow: "09:00-21:00" }), "初期値は v1.8 と同じ");
  is(find([], { availability: { ...wide, weekdayWindow: "23:00-24:00" } }), ["12-22 23:00-00:00", "12-23 23:00-00:00", "12-24 23:00-00:00"], "24:00 まで使える");
}

console.log("[2b] 短い時間帯・短い空き（手順3-5-②）");
{
  const in90 = (o) => ({ input: input({ sessionMinutes: 90 }), ...o });
  const p = find([], in90({ availability: { ...DEFAULT_AVAILABILITY, weekdayWindow: "18:00-19:00" } }));
  is(p, ["12-23 18:00-19:00", "12-24 18:00-19:00", "12-25 18:00-19:00"], "90分の人でも、平日が1時間だけなら60分の候補になる");
  check(p.candidates.every((c) => !c.short && c.plan.time.limit === 60) && p.recommended === 0, "その長さが、その曜日のふつうの長さ");
  is(find([], in90({ now: new Date(at("2026-12-25", "12:00")), availability: { ...DEFAULT_AVAILABILITY, weekdayWindow: "18:00-19:00" } })), ["12-25 18:00-19:00", "12-26 09:00-10:30", "12-27 09:00-10:30"], "平日60分と土日90分がまざっても、早い順");
  const gap = find([busy("2026-12-22", "20:30", "21:30"), busy("2026-12-23", "19:20", "22:00")], in90());
  is(gap, ["12-22 19:00-20:00", "12-24 18:00-19:30", "12-25 18:00-19:30", "12-26 09:00-10:30"], "空きが60分の日を、短めの候補として1つだけ足す");
  check(gap.candidates[0].short === true && gap.candidates[0].plan.time.limit === 60 && gap.recommended === 1 && gap.candidates.slice(1).every((c) => !c.short && c.plan.time.limit === 90), "短めはおすすめにせず、メニューの長さは候補ごと");
  is(find([busy("2026-12-25", "19:20", "22:00")]), ["12-22 19:00-20:00", "12-23 18:00-19:00", "12-24 18:00-19:00"], "ふだんの長さの候補のほうが早ければ、短めは出さない");
}

console.log("[3] 空いていない時間と前後30分");
{
  const first = (rows, o) => show(find(rows, o)).find((s) => s.startsWith("12-23"));
  check(first([busy("2026-12-23", "19:30", "20:00")]) === "12-23 18:00-19:00", "終わりから予定まで30分ちょうどなら入る");
  check(first([busy("2026-12-23", "19:29", "19:45")]) === "12-23 20:15-21:15", "29分しかなければ、予定の30分あとにする");
  check(first([busy("2026-12-23", "17:00", "17:30")]) === "12-23 18:00-19:00", "前の予定の終わりから30分ちょうどなら入る");
  check(first([busy("2026-12-23", "17:00", "17:31")]) === "12-23 18:15-19:15", "前の予定から29分なら15分うしろへ");
  check(first([busy("2026-12-23", "18:30", "18:35")]) === "12-23 19:15-20:15", "筋トレの途中に入る短い予定も避ける");
  check(first([busy("2026-12-23", "18:00", "20:30")]) === "12-23 21:00-22:00", "予定のあと、22:00ちょうどに終わるなら入る");
  check(first([busy("2026-12-23", "18:00", "20:31")]) === undefined, "予定のあとに時間が足りなければ、その日は出さない");
  check(first([busy("2026-12-23", "19:15", "19:30"), busy("2026-12-23", "17:00", "17:45"), busy("2026-12-23", "19:00", "20:15")]) === "12-23 20:45-21:45", "順番がばらばら・重なり合う予定も全部避ける");
  check(first([busy("2026-12-22", "22:00", "18:10", { endDate: "2026-12-23" })]) === "12-23 18:45-19:45", "前の日から続く予定も避ける");
  check(first([busy("2026-12-23", null)]) === undefined, "終日の予定がある日は出さない");
  is(find([busy("2026-12-22", null, null, { endDate: "2026-12-24" })]), ["12-25 18:00-19:00", "12-26 09:00-10:00", "12-27 09:00-10:00"], "何日も続く終日の予定は、最後の日まで避ける");
  const w = { availability: wide };
  check(first([busy("2026-12-22", "20:00", "23:50")], w) === "12-23 00:30-01:30", "前の日の23:50に終わる予定の30分も、真夜中をこえて避ける");
  const late = { availability: { ...wide, weekdayWindow: "22:45-24:00" } };
  check(first([busy("2026-12-24", "00:20", "01:00")], late) === "12-23 22:45-23:45", "次の日の0:20の予定まで35分なら入る");
  check(first([busy("2026-12-24", "00:10", "01:00")], late) === undefined, "次の日の0:10の予定まで25分なら出さない");
  const dawn = { input: input({ sessions: [{ id: "last", endedAt: at("2026-12-20", "19:00"), sets: sets(1, 3) }] }), ...w };
  check(find([busy("2026-12-23", "00:00", "00:00", { endDate: "2026-12-24" })], dawn).candidates.every((c) => toLocalInputs(c.start.toISOString(), TZ).date !== "2026-12-23"), "0:00〜24:00の時刻ありの予定の日は出さない");
}

console.log("[4] ジムの予定・筋トレ記録がある日");
{
  is(find([gym("2026-12-23", "09:00", "10:00")]), ["12-22 19:00-20:00", "12-24 18:00-19:00", "12-25 18:00-19:00"], "ジムの予定がある日は、時間が重ならなくても出さない");
  is(find([gym("2026-12-23", "09:00", "10:00", { status: "done", linkedSessionId: "s" })]), ["12-22 19:00-20:00", "12-24 18:00-19:00", "12-25 18:00-19:00"], "終わったジムの予定の日も出さない");
  is(find([gym("2026-12-22", "23:30", "00:30", { endDate: "2026-12-23" })]), ["12-23 18:00-19:00", "12-24 18:00-19:00", "12-25 18:00-19:00"], "日をまたぐジムの予定は、始まる日で数える");
  const o = { now: new Date(at("2026-12-23", "12:00")) };
  is(find([], { ...o, workouts: [at("2026-12-23", "07:00")] }), ["12-24 18:00-19:00", "12-25 18:00-19:00", "12-26 09:00-10:00"], "今日もう筋トレ記録があれば、今日は出さない（日本の朝＝世界標準時では前の日）");
  is(find([], { ...o, workouts: [at("2026-12-22", "23:59")] }), ["12-23 18:00-19:00", "12-24 18:00-19:00", "12-25 18:00-19:00"], "昨日の記録は、今日を外す理由にならない");
  const all = Array.from({ length: 28 }, (_, i) => gym(addDays("2026-12-22", i), "07:00", "08:00"));
  is(find(all.filter((_, i) => i !== 5 && i !== 27)), ["12-27 09:00-10:00", "01-18 18:00-19:00"], "3つに足りなければ、見つかった2つだけ（28日目まで探す）");
  const none = find(all);
  check(none.empty === false && none.candidates.length === 0 && none.recommended === -1 && none.items.length > 0, "0件でもエラーにならず、メニューの目安は返る", none.candidates);
  check(find([], { input: input({ sessions: [] }) }).empty === true, "筋トレ記録がまだなければ、v1.8 と同じ「記録がありません」を返す");
}

console.log("[5] 候補ごとの回復とメニュー");
{
  // 脚だけ限界まで → 脚は72時間、押す・引くは48時間。先に「脚を休ませる」候補が出る
  const inp = input({ sessions: [{ id: "last", endedAt: LAST, sets: [...sets(1, 3), ...sets(16, 3), ...sets(3, 3).map((s) => (s.rir === null ? s : { ...s, rir: 0 }))] }] });
  const snapshot = JSON.stringify(inp.data);
  const p = find([], { input: inp });
  check(p.candidates[0].kind === "partial" && same(p.candidates.map((c) => c.kind).slice(1), ["full", "full", "full"]), "一部だけ回復が遅いと、早めの部分メニューを別に1つ足す（v1.8 と同じ。全部で最大4つ）", show(p));
  const days = p.candidates.map((c) => toLocalInputs(c.start.toISOString(), TZ).date);
  check(new Set(days).size === days.length && same(days, days.slice().sort()), "部分メニューの候補も別の日で、早い順", days);
  const rec = (c, g) => c.recovery.find((r) => r.group === g);
  check(rec(p.candidates[0], "push").ready && !rec(p.candidates[0], "quad").ready && rec(p.candidates[0], "quad").hoursLeft === 24, "1つ目の時点では、押す＝目安を過ぎた、脚＝あと24時間", p.candidates[0].recovery);
  check(p.candidates[1].recovery.every((r) => r.ready && r.hoursLeft === 0), "2つ目の時点では、全部が目安を過ぎている");
  check(!p.candidates[0].plan.items.some((i) => i.name === "スクワット") && p.candidates.slice(1).every((c) => c.plan.items.length > 0), "部分メニューでは脚の種目を休ませる");
  const alone = p.candidates.map((c) => N.buildProposal({ ...inp.data, cfg: { ...inp.data.cfg, bufferMin: 0 } }, NOW, toEvents({ rows: [], workoutStarts: [] }, TZ, 30), c.start));
  check(p.candidates.every((c, i) => same(c.plan.items, alone[i].items)), "候補ごとのメニューは、その候補だけを選んで計算したものと同じ");
  check(same(find([], { input: inp }), p) && JSON.stringify(inp.data) === snapshot, "何度計算しても同じ。もとの記録を書きかえない");
  const objs = p.candidates.map((c) => c.plan);
  check(new Set(objs).size === objs.length && new Set(objs.flatMap((x) => x.items)).size === objs.flatMap((x) => x.items).length, "候補どうしでメニューを使い回さない（1つを直しても、ほかは変わらない）");
  const far = find([busy("2026-12-22", null, null, { endDate: "2027-01-10" })]);
  check(far.candidates[0].plan.items.find((i) => i.name === "ベンチプレス")?.rule === 1, "先の候補では、21日以上空くことをその候補の日で判断する", show(far));
}

console.log("[6] 夏時間のある地域");
{
  const ny = "America/New_York";
  const inp = input({ timeZone: ny, sessions: [{ id: "last", endedAt: at("2026-03-01", "12:00", ny), sets: sets(1, 3) }] });
  const p = buildMenuProposal(inp, { rows: [], workoutStarts: [] }, new Date(at("2026-03-07", "20:30", ny)));
  check(same(show(p, ny), ["03-08 09:00-10:00", "03-09 18:00-19:00", "03-10 18:00-19:00"]), "切りかわる日も、時計の9:00から", show(p, ny));
}

console.log("[7] いろいろな予定でまとめて確かめる");
{
  const rand = (s) => () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 8) / 16777216;
  let bad = 0;
  let total = 0;
  let sameAsV18 = 0;
  const COUNT = 400;
  for (let k = 1; k <= COUNT; k++) {
    const r = rand(k * 104729);
    const int = (a, b) => a + Math.floor(r() * (b - a + 1));
    const minutes = [45, 60, 90][int(0, 2)];
    const inp = input({ sessionMinutes: minutes });
    const now = new Date(Date.parse(LAST) + int(1, 100) * 3600000 + int(0, 59) * 60000);
    const rows = Array.from({ length: int(0, 40) }, () => {
      const s = Date.parse(at("2026-12-21", "00:00")) + int(0, 34 * 96) * 15 * 60000 + int(0, 14) * 60000;
      const e = s + int(5, 600) * 60000;
      const day = (ms) => toLocalInputs(new Date(ms).toISOString(), TZ).date;
      return { ...busy(day(s), "00:00", "00:01"), kind: r() < 0.2 ? "gym" : "busy", startsAt: new Date(s).toISOString(), endsAt: new Date(e).toISOString(), endDate: day(e - 1) };
    });
    const p = find(rows, { input: inp, now });
    const seen = new Set();
    let prev = 0;
    for (const c of p.candidates) {
      total++;
      const s = toLocalInputs(c.start.toISOString(), TZ);
      const e = toLocalInputs(c.end.toISOString(), TZ);
      const dow = new Date(`${s.date}T00:00:00Z`).getUTCDay();
      const [lo, hi] = dow === 0 || dow === 6 ? ["09:00", "21:00"] : ["18:00", "22:00"];
      const ok = c.start >= now && c.start > prev && !seen.has(s.date) && s.date === e.date && s.time >= lo && e.time <= hi && (c.short ? [45, 60].includes((c.end - c.start) / 60000) && (c.end - c.start) / 60000 < minutes && c === p.candidates.find((x) => x.kind === "full") : c.end - c.start === minutes * 60000) &&
        c.start >= new Date(Date.parse(LAST) + 48 * 3600000) &&
        !rows.some((x) => (x.kind === "gym" && x.startDate === s.date) || (Date.parse(x.startsAt) - 1800000 < +c.end && Date.parse(x.endsAt) + 1800000 > +c.start));
      if (!ok) bad++;
      seen.add(s.date);
      prev = c.start;
    }
    // ジムの予定がなければ、v1.8 の探し方そのもの（前後30分を計算の中で足す）と同じ候補になる
    const only = rows.filter((x) => x.kind === "busy");
    const v18 = N.buildProposal({ ...inp.data, timeZone: TZ }, now, only.map((x) => ({ start: Date.parse(x.startsAt), end: Date.parse(x.endsAt), allDay: false, mine: false, declined: false })));
    const ours = find(only, { input: inp, now });
    if (same(show(v18), show({ candidates: ours.candidates.filter((c) => !c.short) }))) sameAsV18++;
  }
  check(bad === 0 && total > COUNT, `${COUNT}通りの予定・${total}個の候補が、すべての決まりを守る`, bad);
  check(sameAsV18 === COUNT, `ジムの予定がないとき、${COUNT}通りすべて v1.8 の探し方と同じ候補（短めを除く）`, sameAsV18);
}

console.log(`\n結果：OK ${pass} / NG ${fail}`);
if (fail > 0) process.exit(1);
