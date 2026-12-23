// フェーズ3 手順3-2：v2.0 の記録を、提案の計算が読める形に変える部品のテスト
// 使い方（gym-calendar フォルダで）：npm run test:menu-input
import * as N from "../src/lib/engine/index.ts";
import { engineKeys, GOAL_FOR_ENGINE, toMenuInput } from "../src/lib/menu/convert.ts";
import { GOAL_CHOICES } from "../src/lib/settings/types.ts";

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
const cid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ex = (id, name, equipment, w, o = {}) => ({
  id: typeof id === "number" ? cid(id) : id, name, equipment, isOwn: false,
  recordType: equipment === "bodyweight" ? "reps_only" : "weight_reps", step: equipment === "dumbbell" ? 1 : 2.5,
  push: w[0], pull: w[1], legsFront: w[2], posterior: w[3], ...o,
});
const EX = [
  ex(1, "ベンチプレス", "barbell", [1, 0, 0, 0]),
  ex(2, "懸垂", "bodyweight", [0, 1, 0, 0]),
  ex(3, "スクワット", "barbell", [0, 0, 1, 0.5]),
  ex(4, "デッドリフト", "barbell", [0, 0.5, 0.5, 1]),
  ex(5, "インクラインダンベルプレス", "dumbbell", [1, 0, 0, 0]),
  ex(6, "レッグカール", "machine", [0, 0, 0, 1]),
  ex(32, "スクワット", "bodyweight", [0, 0, 1, 0.5]),
  ex(42, "ベンチプレス", "smith_machine", [1, 0, 0, 0]),
  ex(45, "アシスト懸垂", "machine", [0, 1, 0, 0], { recordType: "assisted_reps" }),
  ex(57, "プランク", "bodyweight", [0, 0, 0, 0], { recordType: "time_only" }),
];
let seq = 0;
const set = (exercise, no, weight, reps, o = {}) => ({
  id: `set${++seq}`, session_id: "", exercise_id: typeof exercise === "number" ? cid(exercise) : exercise, set_number: no,
  record_type: "weight_reps", weight_kg: weight, reps, duration_sec: null, rir: null, is_unusual: false,
  created_at: new Date(Date.UTC(2026, 0, 1) + seq * 1000).toISOString(), ...o,
});
const src = (o = {}) => ({ timeZone: TZ, goal: "hypertrophy", exercises: EX, sessions: [], conditions: [], weights: [], activities: [], ...o });
const session = (id, endedAt, sets) => ({ id, endedAt, sets });
const reps = (exercise, no, n, o) => set(exercise, no, null, n, { record_type: "reps_only", ...o });
const exOf = (input, name, i = 0) => input.data.sessions[i]?.exercises.find((e) => e.name === name);

console.log("[1] 計算用の名前");
{
  const k = engineKeys(EX);
  check(k.get(cid(1)) === "ベンチプレス" && k.get(cid(3)) === "スクワット", "v1.8 の種目は元の名前のまま");
  check(k.get(cid(32)) === "スクワット（自重）" && k.get(cid(42)) === "ベンチプレス（スミスマシン）", "同じ名前の別の種目は器具を付けて分ける");
  check(same([...engineKeys(EX.slice().reverse())].sort(), [...k].sort()), "読んだ順が変わっても同じ名前になる");
  const own = [
    ex("a1", "スクワット", "machine", [0, 0, 1, 0], { isOwn: true }), ex("a2", "スクワット", "bodyweight", [0, 0, 1, 0], { isOwn: true }),
    ex("a3", "constructor", "other", [1, 0, 0, 0], { isOwn: true }), ex("a4", "__proto__", "other", [1, 0, 0, 0], { isOwn: true }),
    ex("a5", "押す、引く,A+B", "other", [1, 0, 0, 0], { isOwn: true }), ex("a6", "なし", "other", [1, 0, 0, 0], { isOwn: true }),
  ];
  const k2 = engineKeys([...own, ...EX]);
  check(k2.get(cid(3)) === "スクワット" && k2.get("a1") === "スクワット（マシン）" && k2.get("a2") === "スクワット（自重・自分の種目）", "自分の種目と重なっても共通の種目の名前は変わらない", [...k2]);
  check(new Set(k2.values()).size === k2.size, "どの種目の名前も重ならない");
  check(!("constructor" === k2.get("a3")) && !("__proto__" === k2.get("a4")) && k2.get("a6") !== "なし", "特別な意味を持つ名前はそのまま使わない");
  check(!/[,、+]/.test(k2.get("a5")), "メニューの区切りの字は名前に残さない");
  const inp = toMenuInput(src({ exercises: [...own, ...EX], sessions: [session("s", "2026-12-20T10:00:00Z", [set("a3", 1, 20, 10, { rir: 1 }), set("a4", 1, 20, 10, { rir: 1 })])] }));
  check(inp.data.sessions[0].exercises.length === 2 && !N.buildProposal(inp.data, new Date("2026-12-22T00:00:00Z"), []).empty, "そういう名前の種目の記録があっても計算できる");
}

console.log("[2] 筋群・刻み・目的");
{
  const c = toMenuInput(src()).data.catalog;
  check(same(c["デッドリフト"].weights, { push: 0, pull: 0.5, quad: 0.5, post: 1 }), "押す・引く・脚の前・体の背面の対応");
  check(c["インクラインダンベルプレス"].step === 1 && c["ベンチプレス"].step === 2.5, "刻みは今使う値");
  check(c["懸垂"].bw === true && c["ベンチプレス"].bw === false, "回数のみ＝自重");
  check(c["アシスト懸垂"].propose === false && c["プランク"].propose === false && c["懸垂"].propose === undefined, "補助重量・時間の種目だけ「提案しない」印");
  check(GOAL_CHOICES.every((g) => N.GOAL_SCREEN[GOAL_FOR_ENGINE[g.value]]?.startsWith(g.label)), "5つの目的が、同じ意味の v1.8 の目的になる");
  const none = toMenuInput(src({ goal: null }));
  check(none.goalChosen === false && none.data.cfg.goal === "筋肥大", "初回設定がまだなら、計算の初期値を使い、まだと分かる");
}

console.log("[3] 重量＋回数・回数のみ：v1.8 の行から作ったものと同じ");
{
  const T1 = "2026-12-18T10:00:00.000Z";
  const T2 = "2026-12-21T10:00:00.000Z";
  const inp = toMenuInput(src({
    sessions: [
      session("s2", T2, [set(1, 1, 62.5, 10), set(1, 2, 62.5, 9, { rir: 1 }), reps(2, 1, 8), reps(2, 2, 7, { rir: 0, is_unusual: true })]),
      session("s1", T1, [set(3, 1, 80, 10), set(3, 2, 80, 10, { rir: 2 }), set(1, 1, 60, 12), set(1, 2, 60, 12, { rir: 2 })]),
    ],
    conditions: [
      { kind: "post_workout", logDate: null, sessionId: "s1", loggedAt: T1, sleepHours: 7, fatigue: 3, soreness: 2 },
      { kind: "day_before", logDate: "2026-12-20", sessionId: null, loggedAt: "2026-12-20T12:00:00.000Z", sleepHours: 5.5, fatigue: 4, soreness: null },
    ],
  }));
  const rows = [
    ["s1", T1, "スクワット", 1, 80, 10, "", ""], ["s1", T1, "スクワット", 2, 80, 10, 2, ""],
    ["s1", T1, "ベンチプレス", 1, 60, 12, "", ""], ["s1", T1, "ベンチプレス", 2, 60, 12, 2, ""],
    ["s2", T2, "ベンチプレス", 1, 62.5, 10, "", ""], ["s2", T2, "ベンチプレス", 2, 62.5, 9, 1, ""],
    ["s2", T2, "懸垂", 1, 0, 8, "", ""], ["s2", T2, "懸垂", 2, 0, 7, 0, "はい"],
  ].map((r) => ({ 記録ID: r[0], 日時: r[1], 種目: r[2], セット番号: r[3], 重量kg: r[4], 回数: r[5], RIR: r[6], いつもと違う: r[7] }));
  const conds = [
    { 記録ID: "s1", 日時: T1, 種類: "ジムの後", 睡眠時間: 7, 疲労感: 3, 筋肉痛: 2 },
    { 記録ID: "", 日時: "2026-12-20T12:00:00.000Z", 種類: "前日", 睡眠時間: 5.5, 疲労感: 4, 筋肉痛: "" },
  ];
  const want = N.buildSessions(rows, conds, inp.data.catalog);
  check(same(want.sessions, inp.data.sessions), "回・種目・セット・RIR・推定1RM・体調が同じ", { want: want.sessions, got: inp.data.sessions });
  check(same(want.conds, inp.data.conds), "体調の一覧が同じ");
  check(inp.data.sessions[1].dayBefore?.fatigue === 4 && inp.data.sessions[0].afterCond?.sleep === 7, "前日チェックは次の回に、ジムの後はその回に付く");
}

console.log("[4] セットの決まり");
{
  const T = "2026-12-20T10:00:00Z";
  const one = (sets, o) => toMenuInput(src({ sessions: [session("s", T, sets)], ...o }));
  check(toMenuInput(src({ sessions: [session("open", null, [set(1, 1, 60, 10)])] })).data.sessions.length === 0, "終えていない回は使わない");
  check(one([]).data.sessions.length === 0, "セットのない回は使わない");
  check(exOf(one([set(1, 1, 60, 10, { rir: 3 }), set(1, 2, 60, 10)]), "ベンチプレス").rir === null, "途中のセットの「あと何回」を、最後のセットのものとして使わない");
  check(exOf(one([set(1, 2, 60, 8, { rir: 1 }), set(1, 1, 60, 10)]), "ベンチプレス").sets.map((s) => s.reps).join() === "10,8", "セットは番号の順");
  check(exOf(one([set(1, 1, 60, 10, { is_unusual: true }), set(1, 2, 60, 10)]), "ベンチプレス").unusual === true, "1セットでも「いつもと違う」なら、その種目は違う日");
  const both = one([reps(32, 1, 20), set(3, 1, 80, 8)]);
  check(exOf(both, "スクワット（自重）").sets.length === 1 && exOf(both, "スクワット").sets[0].weight === 80, "自重とバーベルのスクワットが混ざらない");
  check(exOf(one([set(2, 1, 0, 8, { rir: 1 })]), "懸垂").e1rm === 9, "昔の「重さ0」の自重の記録は、回数のみと同じ");
  const own = toMenuInput(src({ sessions: [session("s", T, [set("unknown", 1, 60, 10), set(1, 1, 60, 10)])] }));
  check(own.data.sessions[0].exercises.length === 1, "一覧にない種目のセットは無視する");
}

console.log("[5] 時間・補助重量：回復には数え、提案はしない");
{
  const own = ex("t1", "ウォールシット", "other", [0, 0, 1, 0], { isOwn: true, recordType: "time_only" });
  const T = "2026-12-20T10:00:00Z";
  const NOW = new Date("2026-12-21T00:00:00Z");
  const time = (e, n, sec) => set(e, n, null, null, { record_type: "time_only", duration_sec: sec });
  const assist = (n, kg, r, rir = null, e = 45) => set(e, n, kg, r, { record_type: "assisted_reps", rir });
  const go = (sets, exercises = [...EX, own]) => {
    const input = toMenuInput(src({ exercises, sessions: [session("s", T, sets)] }));
    const rp = N.replay(input.data.sessions, input.data.cfg, input.data.catalog, N.goalParams(input.data.cfg));
    return { input, rp, p: N.buildProposal(input.data, NOW, []) };
  };
  const a = go([time("t1", 1, 60), time("t1", 2, 60), time("t1", 3, 60)]);
  check(a.rp.recovery.quad?.sets === 3 && a.rp.recovery.quad.hours === 48, "時間のみ：3セットと数え、限界までやったとはみなさない", a.rp.recovery);
  const b = go([assist(1, 30, 10), assist(2, 30, 10, 2)]);
  check(b.rp.recovery.pull?.sets === 2 && b.rp.recovery.pull.hours === 48, "補助重量：2セットと数える", b.rp.recovery);
  check(go([assist(1, 30, 10, 0)]).rp.recovery.pull.hours === 72, "補助重量：あと0回なら、限界までやった分だけ回復を長くする");
  check(!Object.keys(a.rp.exState).length && !Object.keys(b.rp.exState).length, "伸びの判定には使わない");
  check(N.weeklyVolumeLoad(b.input.data.sessions, b.input.data.catalog, NOW) === 0, "補助の重さを、持ち上げた重さに数えない");
  const names = (r) => r.p.items.map((i) => i.name);
  check(!names(a).includes("ウォールシット") && !names(b).includes("アシスト懸垂"), "提案の種目に出ない");
  b.input.data.cfg.menu_hyp = "アシスト懸垂,ベンチプレス,プランク";
  b.input.data.cfg.menu_hyp_b = "なし";
  check(same(N.buildProposal(b.input.data, NOW, []).items.map((i) => i.name), ["ベンチプレス"]), "メニューに入っていても、重さの提案はしない");
  const few = go([assist(1, 30, 10), assist(2, 30, 10)], [EX[0], EX[8], EX[9], own]);
  few.input.data.conds.push({ id: "", time: new Date("2026-12-20T14:00:00Z"), type: "前日", sleep: 4, fatigue: 5, soreness: 5 });
  check(!N.buildProposal(few.input.data, NOW, []).items.some((i) => few.input.data.catalog[i.name].propose === false), "休ませた種目の代わりにも出ない");
  const pl = go([time(57, 1, 60), set(1, 1, 60, 10)]);
  check(Object.keys(pl.rp.recovery).join() === "push", "プランクは4つの筋群のどれにも入らないので、回復の時間は変えない", pl.rp.recovery);

  const mix = go([reps(2, 1, 8), assist(2, 20, 10, 1, 2), set(2, 3, 10, 5, { rir: 1 })]);
  const l = mix.input.data.sessions[0].exercises;
  check(same(l.map((e) => [e.name, e.sets.length]), [["懸垂", 1], ["懸垂（補助重量＋回数）", 1], ["懸垂（重量＋回数）", 1]]), "今と違う記録方法のセットは分ける", l);
  check(mix.rp.recovery.pull.sets === 3, "分けても、回復には全部のセットを数える");
  check(l[0].sets[0].reps === 8 && l[0].rir === null && Object.keys(mix.rp.exState).join() === "懸垂", "提案と判定には、今の記録方法のセットだけを使う");
  check(mix.input.idOf.get("懸垂（補助重量＋回数）") === cid(2) && mix.input.keyOf.get(cid(2)) === "懸垂", "計算用の名前から元の種目に戻せる");
}

console.log("[6] 日付と時間帯");
{
  const day = (logDate, loggedAt) => toMenuInput(src({ conditions: [{ kind: "day_before", logDate, sessionId: null, loggedAt, sleepHours: 7, fatigue: 1, soreness: 1 }] })).data.conds[0].time.toISOString();
  check(day("2026-12-20", "2026-12-19T22:00:00Z") === "2026-12-19T22:00:00.000Z", "その日のうちに入れた前日チェックは、入れた時刻（日本の朝7時）");
  check(day("2026-12-18", "2026-12-20T03:00:00Z") === "2026-12-18T14:59:00.000Z", "あとから入れた前日チェックは、その日の終わりの時刻");
  const inp = toMenuInput(src({ weights: [{ measuredOn: "2026-12-20", weightKg: 65.5 }], activities: [{ doneOn: "2026-12-14", minutes: 30 }, { doneOn: "2026-12-13", minutes: 40 }] }));
  check(inp.extra.weights[0].date.toISOString() === "2026-12-19T15:00:00.000Z" && inp.extra.weights[0].kg === 65.5, "体重の日付はその人の時間帯の0時");
  check(N.weeklyCardio(inp.extra.other, new Date("2026-12-20T03:00:00Z")) === 30, "運動は今日を含む7日間を数える（運動記録の画面と同じ）");

  const utc = new Date("2026-12-19T22:30:00Z"); // 日本では 12/20（日）7:30
  check(N.startOfDay(utc, TZ).toISOString() === "2026-12-19T15:00:00.000Z" && N.dayOfWeek(utc, TZ) === 0, "日本の朝は、世界標準時では前の日でも日本の日付で数える");
  check(N.addDays(N.startOfDay(utc, TZ), 1, TZ).toISOString() === "2026-12-20T15:00:00.000Z", "次の日の0時");
  const ny = "America/New_York";
  check(N.addDays(new Date("2026-03-08T05:00:00Z"), 1, ny).toISOString() === "2026-03-09T04:00:00.000Z", "夏時間が始まる日（23時間の日）も、次の日の0時になる");
}

console.log("[7] サーバー（世界標準時）で動かしても、日本時間のパソコンと同じ提案になる");
{
  const rand = (seed) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 16777216;
  const build = (seed) => {
    const r = rand(seed);
    const int = (a, b) => a + Math.floor(r() * (b - a + 1));
    const goal = GOAL_CHOICES[int(0, 4)].value;
    let t = Date.parse("2026-10-01T00:00:00Z") + int(0, 23) * 3600000;
    const sessions = [];
    const conditions = [];
    for (let i = 0; i < int(1, 10); i++) {
      t += int(1, 5) * 86400000 + int(-6, 6) * 3600000;
      const sets = [];
      for (const n of [1, 2, 3, 4, 5, 6]) {
        if (r() < 0.4) continue;
        for (let k = 1; k <= int(2, 4); k++) sets.push(n === 2 ? reps(n, k, int(5, 14), { rir: int(0, 4) }) : set(n, k, int(4, 20) * 5, int(5, 16), { rir: int(0, 4) }));
      }
      sessions.push(session(`s${i}`, new Date(t).toISOString(), sets));
      conditions.push({ kind: "post_workout", logDate: null, sessionId: `s${i}`, loggedAt: new Date(t).toISOString(), sleepHours: int(9, 16) / 2, fatigue: int(1, 5), soreness: int(1, 5) });
    }
    const now = new Date(t + int(1, 40) * 3600000);
    if (r() < 0.6) conditions.push({ kind: "day_before", logDate: null, sessionId: null, loggedAt: new Date(+now - 1800000).toISOString(), sleepHours: int(8, 15) / 2, fatigue: int(2, 5), soreness: int(1, 5) });
    const events = Array.from({ length: int(0, 8) }, () => {
      const s = +now + int(0, 200) * 3600000;
      return { start: s, end: s + int(1, 5) * 3600000, allDay: false, mine: false, declined: false };
    });
    return { input: toMenuInput(src({ goal, sessions, conditions })), now, events };
  };
  const COUNT = 200;
  let ok = 0;
  let differs = 0;
  const before = process.env.TZ;
  for (let i = 1; i <= COUNT; i++) {
    const { input, now, events } = build(i * 7919);
    const plain = { ...input.data, timeZone: undefined };
    process.env.TZ = TZ;
    if (i === 1) check(new Date("2026-12-20T00:00:00Z").getHours() === 9, "（準備）パソコンの時間帯を日本に切りかえられる");
    const pc = JSON.stringify(N.buildProposal(plain, now, events));
    process.env.TZ = "UTC";
    if (i === 1) check(new Date("2026-12-20T00:00:00Z").getHours() === 0, "（準備）世界標準時に切りかえられる");
    if (JSON.stringify(N.buildProposal(input.data, now, events)) === pc) ok++;
    if (JSON.stringify(N.buildProposal(plain, now, events)) !== pc) differs++;
  }
  if (before === undefined) delete process.env.TZ;
  else process.env.TZ = before;
  check(ok === COUNT, `${COUNT}通りの記録で、提案がすべて同じ`, ok);
  check(differs > COUNT / 2, `時間帯を渡さないと違う提案になる（この直しが必要だと確かめる。${differs}通り）`, differs);
}

console.log(`\n結果：OK ${pass} / NG ${fail}`);
if (fail > 0) process.exit(1);
