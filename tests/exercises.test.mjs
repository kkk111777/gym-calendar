// 種目の名前・検索・記録方法・セットの値の決まりのテスト（npm run test:exercises）
import {
  defaultRecordType,
  exerciseNameKey,
  formatDuration,
  matchesQuery,
  trimName,
} from "../src/lib/exercises/catalog.ts";
import { toExerciseItems, withPreference } from "../src/lib/exercises/items.ts";
import { checkSetValues, cleanSetFields } from "../src/lib/records/workout.ts";

let pass = 0, fail = 0;
const check = (ok, label, detail = "") => {
  if (ok) { pass++; console.log(`  OK   ${label}`); }
  else { fail++; console.log(`  NG   ${label}${detail ? `（${detail}）` : ""}`); }
};

console.log("[1] 名前の重複チェック用の形");
const same = [
  ["ベンチプレス", "ﾍﾞﾝﾁﾌﾟﾚｽ", "半角カナ"],
  ["ベンチプレス", "べんちぷれす", "ひらがな"],
  ["ベンチプレス", " ベンチ　プレス ", "空白（全角も）"],
  ["ベンチプレス", "ベンチ・プレス", "なかぐろ"],
  ["ベンチプレス", "ベンチ－プレス", "全角ハイフン"],
  ["EZバーカール", "ｅｚばーかーる", "全角英字・ひらがな"],
  ["BP", "bp", "大文字小文字"],
];
for (const [a, b, why] of same) check(exerciseNameKey(a) === exerciseNameKey(b), `同じとみなす：${why}（${b}）`);
check(exerciseNameKey("ローイング") === "ローイング", "長音「ー」は残す");
check(exerciseNameKey("スクワット") !== exerciseNameKey("スクワッド"), "違う名前は違う");
check(exerciseNameKey("・ - ") === "", "記号と空白だけなら空");
check(trimName("　 ペックフライ  ") === "ペックフライ", "前後の空白（全角も）を取る");

console.log("[2] 検索（名前・別名・器具）");
const press = { name: "ケーブルトライセプスプレスダウン", aliases: ["ケーブルプレスダウン", "プレスダウン"], equipmentLabel: "ケーブル" };
check(matchesQuery(press, "ケーブルプレスダウン"), "別名「ケーブルプレスダウン」で見つかる");
check(matchesQuery(press, "ぷれすだうん"), "ひらがなでも見つかる");
check(matchesQuery(press, "ﾌﾟﾚｽﾀﾞｳﾝ"), "半角カナでも見つかる");
check(matchesQuery(press, "トライセプス"), "名前の一部で見つかる");
check(!matchesQuery(press, "スクワット"), "関係ない言葉では出ない");
const smithBench = { name: "ベンチプレス", aliases: ["スミスベンチ"], equipmentLabel: "スミスマシン" };
check(matchesQuery(smithBench, "スミスマシンベンチ"), "器具＋名前（スミスマシンベンチ）で見つかる");
check(matchesQuery(smithBench, "スミス"), "器具の名前だけでも見つかる");
check(matchesQuery({ name: "ベンチプレス", aliases: ["BP"], equipmentLabel: "バーベル" }, "ｂｐ"), "略称（全角小文字）で見つかる");
check(matchesQuery(press, "  "), "空の検索は全部出す");

console.log("[3] 記録方法の初めの値");
check(defaultRecordType("bodyweight") === "reps_only", "自重→回数のみ");
check(defaultRecordType("machine") === "weight_reps" && defaultRecordType("dumbbell") === "weight_reps", "ほか→重量＋回数");

console.log("[4] セットの値のたしかめ");
const v = (o) => ({ weightKg: null, reps: null, durationSec: null, rir: null, ...o });
check(checkSetValues("weight_reps", v({ weightKg: 60, reps: 10, rir: 2 })) === null, "重量＋回数：OK");
check(checkSetValues("weight_reps", v({ reps: 10 })) !== null, "重量＋回数：重さが空はだめ");
check(checkSetValues("weight_reps", v({ weightKg: 60.123, reps: 10 })) !== null, "重さは小数2けたまで");
check(checkSetValues("reps_only", v({ reps: 20 })) === null, "回数のみ：OK");
check(checkSetValues("reps_only", v({ weightKg: 0, reps: 20 })) !== null, "回数のみ：重さは入れない");
check(checkSetValues("reps_only", v({ reps: 101 })) !== null, "回数は100まで");
check(checkSetValues("time_only", v({ durationSec: 90 })) === null, "時間のみ：OK");
check(checkSetValues("time_only", v({ durationSec: 0 })) !== null, "時間のみ：0秒はだめ");
check(checkSetValues("time_only", v({ durationSec: 7201 })) !== null, "時間のみ：2時間を超えるとだめ");
check(checkSetValues("time_only", v({ durationSec: 30, rir: 1 })) !== null, "時間のみ：「あと何回」は入れない");
check(checkSetValues("time_only", v({ durationSec: 30.5 })) !== null, "時間のみ：秒は整数");
check(checkSetValues("assisted_reps", v({ weightKg: 20, reps: 8 })) === null, "補助重量＋回数：OK");
check(checkSetValues("assisted_reps", v({ reps: 8 })) !== null, "補助重量＋回数：補助の重さが空はだめ");
check(checkSetValues("weight_reps", v({ weightKg: 60, reps: 10, rir: 5 })) !== null, "「あと何回」は0〜4");

console.log("[5] サーバーで値をそろえる");
const c1 = cleanSetFields({ weightKg: 60, reps: 10, rir: null, isUnusual: false });
check(c1 && c1.recordType === "weight_reps" && c1.durationSec === null, "記録方法を省くと重量＋回数（前からの呼び方）");
const c2 = cleanSetFields({ recordType: "time_only", durationSec: "45", weightKg: null, reps: null, rir: null, isUnusual: true });
check(c2 && c2.durationSec === 45 && c2.isUnusual === true, "文字の数字もそろえる");
check(cleanSetFields({ recordType: "running", weightKg: 1, reps: 1, rir: null, isUnusual: false }) === null, "知らない記録方法は断る");
check(cleanSetFields({ recordType: "reps_only", weightKg: 10, reps: 5, rir: null, isUnusual: false }) === null, "記録方法に合わない値は断る");

console.log("[6] 時間の表示");
check(formatDuration(45) === "45秒" && formatDuration(60) === "1分" && formatDuration(90) === "1分30秒", "45秒・1分・1分30秒");

console.log("[7] 自分だけの設定（記録方法・刻み）");
const [item] = toExerciseItems(
  [{ id: "e1", name: "懸垂", equipment: "bodyweight", body_part: "back", record_type: "reps_only", search_aliases: ["チンニング"], weight_step_kg: "2.5", for_home: false, created_by: null, archived_at: null }],
  [{ exercise_id: "e1", weight_step_kg: "1.25", is_favorite: true, record_type: "weight_reps" }],
);
check(item.recordType === "weight_reps" && item.baseRecordType === "reps_only", "自分の記録方法が先（初めの値も持つ）");
check(item.step === 1.25 && item.baseStep === 2.5 && item.isFavorite && item.aliases[0] === "チンニング", "自分の刻み・お気に入り・別名");
const back = withPreference(item, { recordType: null, weightStepKg: null });
check(back.recordType === "reps_only" && back.step === 2.5, "設定を消すと初めの値に戻る");
const [plain] = toExerciseItems([{ id: "e2", name: "x", equipment: "cable", record_type: "weight_reps", weight_step_kg: 2.5, created_by: "u" }], []);
check(plain.isOwn && plain.customRecordType === null && plain.step === 2.5 && plain.archived === false, "設定がなければ種目の値");

console.log(`\n結果：OK ${pass} / NG ${fail}`);
process.exit(fail ? 1 : 0);
