// 手順10：初回設定の答え（たしかめ・DB の形への変換・答えの一覧）のテスト
// 使い方（gym-calendar フォルダで）：npm run test:settings
import { answerRows, checkAnswers, fromRow, toRow, withLocation } from "../src/lib/settings/types.ts";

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
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const gym = { goal: "fitness", experience: "none", sessionMinutes: 60, weeklySessions: 2, location: "gym", homeDumbbells: null };
const both = { goal: "hypertrophy", experience: "over_1y", sessionMinutes: 90, weeklySessions: 4, location: "both", homeDumbbells: true };
const home = { goal: "activity", experience: "under_1y", sessionMinutes: 45, weeklySessions: 1, location: "home", homeDumbbells: false };

console.log("[1] 答えのたしかめ");
check(checkAnswers(gym).ok && checkAnswers(both).ok && checkAnswers(home).ok, "正しい答えは通る");
check(same(checkAnswers({ ...gym, homeDumbbells: true }), { ok: true, data: gym }), "ジムだけの人のダンベルの答えは捨てる");
check(checkAnswers({ ...both, homeDumbbells: null }).code === "bad_dumbbells", "両方なのにダンベル未回答→止まる");
check(checkAnswers({ ...home, homeDumbbells: undefined }).code === "bad_dumbbells", "自宅なのにダンベル未回答→止まる");
check(checkAnswers({ ...gym, goal: "muscle" }).code === "bad_goal", "決めた目的以外→止まる");
check(checkAnswers({ ...gym, experience: undefined }).code === "bad_experience", "経験なし→止まる");
check(checkAnswers({ ...gym, sessionMinutes: 30 }).code === "bad_minutes", "30分→止まる");
check(checkAnswers({ ...gym, sessionMinutes: "60" }).code === "bad_minutes", "文字の \"60\"→止まる");
check(checkAnswers({ ...gym, weeklySessions: 0 }).code === "bad_weekly" && checkAnswers({ ...gym, weeklySessions: 5 }).code === "bad_weekly", "週0回・週5回→止まる");
check(checkAnswers({ ...gym, location: "park" }).code === "bad_location", "決めた場所以外→止まる");
check(checkAnswers(null).code === "bad_input" && checkAnswers("x").code === "bad_input", "答えの形でない→止まる");
check(checkAnswers({}).ok === false, "何も答えていない→止まる");

console.log("\n[2] DB の形への変換");
check(toRow(gym).home_equipment === null, "ジムだけ→器具 null");
check(same(toRow(both).home_equipment, ["dumbbell"]), "ダンベルあり→['dumbbell']");
check(same(toRow(home).home_equipment, []), "ダンベルなし→[]");
check(!("course" in toRow(gym)) && !("weekly_target" in toRow(gym)), "コース・週の目標には触らない");
for (const a of [gym, both, home]) {
  const row = { ...toRow(a), course: "beginner", weekly_target: null };
  check(same(fromRow(row), a), `保存して読むと同じ答えに戻る（${a.location}）`);
}
check(same(fromRow({ ...toRow(both), home_equipment: ["barbell", "dumbbell"] }), both), "器具が増えてもダンベルがあれば「ある」");
check(fromRow({ ...toRow(both), home_equipment: ["barbell"] }).homeDumbbells === false, "ダンベル以外だけ→「ない」");
check(fromRow({ goal: "x" }) === null, "壊れた行は null");
check(fromRow({ ...toRow(gym), session_minutes: "60", weekly_sessions: "2" }) !== null, "数が文字で来ても読める");

console.log("\n[3] 場所を変えたとき");
check(withLocation(true, "gym") === null, "ジムに変えた→ダンベルの答えは持たない");
check(withLocation(true, "home") === true && withLocation(false, "both") === false, "自宅・両方→前の答えを残す");
check(withLocation(null, "both") === null, "前の答えがなければ未回答のまま");

console.log("\n[4] 答えの一覧");
const g = answerRows(gym);
check(g.length === 5 && g.every((r) => r.answer !== "—"), "ジムだけ→5行");
check(same(g.map((r) => r.answer), ["体力をつけたい", "初めて", "60分", "週2回", "ジム"]), "言葉が正しい（ジム）");
const b = answerRows(both);
check(b.length === 6 && b[5].question === "自宅のダンベル" && b[5].answer === "ある", "両方→6行目にダンベル「ある」");
check(answerRows(home)[5].answer === "ない" && answerRows(both)[3].answer === "週4回以上", "ダンベル「ない」・週4回以上");

console.log(`\n結果：OK ${pass} / NG ${fail}`);
process.exit(fail ? 1 : 0);
