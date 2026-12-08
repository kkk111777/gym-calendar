// 手順9-3：体重・体組成の計算と判定のテスト
// 使い方（gym-calendar フォルダで）：npm run test:body
import {
  ageAt,
  calcBmi,
  calcFfmi,
  evaluateRecord,
  judgeBmi,
  judgeBodyFat,
  judgeFfmi,
  judgeMuscleMass,
  judgeSkeletalPct,
  judgeSmi,
  round,
  summarize,
  weightRangeFor,
} from "../src/lib/body/judge.ts";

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
const lv = (j) => j.judgment?.level ?? null;
const lb = (j) => j.judgment?.label ?? null;

let n = 0;
const rec = (o) => ({
  id: `r${++n}`,
  measuredOn: "2026-12-01",
  weightKg: 70,
  bodyFatPct: null,
  heightCm: 170,
  deviceMaker: null,
  deviceModel: null,
  muscles: [],
  ...o,
});
const male40 = { birthMonth: "1986-01-01", sex: "male" }; // 2026-12 で40歳

console.log("[1] 丸めと年齢");
check(round(18.45, 1) === 18.5 && round(0.05, 1) === 0.1 && round(8.125, 2) === 8.13, "四捨五入（小数の誤差に負けない）");
check(ageAt("1985-07-01", "2026-06-30") === 40, "誕生月の前日は40歳");
check(ageAt("1985-07-01", "2026-07-01") === 41, "誕生月の1日に41歳になる");
check(ageAt(null, "2026-07-01") === null, "生年月が未入力なら年齢なし");
check(ageAt("2027-01-01", "2026-07-01") === null, "生まれる前の日付なら年齢なし");

console.log("[2] BMI・体重（18歳以上、18.5／25が境目）");
check(lv(judgeBmi(18.4, 30)) === "low" && lv(judgeBmi(18.5, 30)) === "normal", "18.4は低い、18.5は標準");
check(lv(judgeBmi(24.9, 30)) === "normal" && lv(judgeBmi(25.0, 30)) === "high", "24.9は標準、25.0は高い");
check(calcBmi(72.2, 170) === 25.0 && lv(judgeBmi(calcBmi(72.2, 170), 30)) === "high", "24.98は25.0に丸めてから判定（表示と判定が一致）");
check(lv(judgeBmi(22, 17)) === null && judgeBmi(22, 17).reason.includes("18歳未満"), "17歳は記録のみ");
check(lv(judgeBmi(22, 18)) === "normal", "18歳は判定する");
check(lv(judgeBmi(22, null)) === null && judgeBmi(22, null).reason.includes("生年月"), "生年月が未入力なら判定しない");
check(judgeBmi(null, 30).reason.includes("身長"), "身長がなければ計算しない");
const wr = weightRangeFor(170);
check(wr.low === 53.5 && wr.high === 72.3, "身長170cmの標準体重の範囲 53.5〜72.3kg未満", JSON.stringify(wr));
let e = evaluateRecord(rec({ weightKg: 80, heightCm: 170 }), male40);
check(lv(e.weight) === "high" && lv(e.bmi) === "high", "体重の判定はBMIの判定と同じ");

console.log("[3] 体脂肪率（Gallagher、20〜79歳、男女×年代）");
check(lv(judgeBodyFat(12.9, 25, "male")) === "low" && lv(judgeBodyFat(13.0, 25, "male")) === "normal", "男性20〜39歳：12.9低い、13.0標準");
check(lv(judgeBodyFat(22.9, 25, "male")) === "normal" && lv(judgeBodyFat(23.0, 25, "male")) === "high", "男性20〜39歳：22.9標準、23.0高い");
check(lv(judgeBodyFat(12.95, 25, "male")) === "normal", "12.95は13.0に丸めて標準");
check(lv(judgeBodyFat(23.5, 40, "male")) === "normal" && lv(judgeBodyFat(24, 40, "male")) === "high", "男性40〜59歳：境目は24");
check(lv(judgeBodyFat(35.9, 60, "female")) === "normal" && lv(judgeBodyFat(36, 60, "female")) === "high", "女性60〜79歳：境目は36");
check(lv(judgeBodyFat(24.9, 30, "female")) === "low" && lv(judgeBodyFat(25, 30, "female")) === "normal", "女性20〜39歳：境目は25");
check(lv(judgeBodyFat(20, 19, "male")) === null, "19歳は判定しない");
check(lv(judgeBodyFat(20, 20, "male")) !== null && lv(judgeBodyFat(20, 79, "male")) !== null, "20歳・79歳は判定する");
check(lv(judgeBodyFat(20, 80, "male")) === null && judgeBodyFat(20, 80, "male").reason.includes("79"), "80歳は判定しない（理由つき）");
check(lv(judgeBodyFat(20, 30, "unspecified")) === null && judgeBodyFat(20, 30, "unspecified").reason.includes("答えない"), "性別「答えない」は判定しない");
check(lv(judgeBodyFat(20, 30, null)) === null, "性別が未入力なら判定しない");
check(judgeBodyFat(20, 30, null).value === 20, "判定しなくても値は出す");

console.log("[4] FFMI（Kim 2026、20〜80歳、5段階）");
check(calcFfmi(70, 20, 175) === 18.3, "FFMI＝除脂肪体重÷身長²（補正なし）");
const f = (v, age = 25, sex = "male") => judgeFfmi(v, age, sex);
check(f(16.2).band === "very_low" && f(16.3).band === "low", "男性20代：16.2少ない、16.3やや少ない");
check(f(17.3).band === "low" && f(17.4).band === "middle", "17.3やや少ない、17.4真ん中");
check(f(20.0).band === "middle" && f(20.1).band === "high", "20.0真ん中、20.1やや多い");
check(f(21.5).band === "high" && f(21.6).band === "very_high", "21.5やや多い、21.6多い");
check(lb(f(17.4)) === "真ん中" && lv(f(17.4)) === "normal" && lv(f(16.3)) === "low" && lv(f(20.1)) === "high", "体型用の3段階（P25未満／P25〜P75／P75超）");
check(f(18, 19).band === null && f(18, 81).band === null && f(18, 80).band !== null, "19歳・81歳は判定しない、80歳は判定する");
check(f(18, 30, "unspecified").value === 18 && f(18, 30, "unspecified").judgment === null, "性別「答えない」は値だけ");

console.log("[5] SMI（押田 2025、タニタのときだけ、18〜95歳）");
check(lv(judgeSmi(8.5, 25, "male", "tanita")) === "normal", "男性20代 8.5は標準");
check(lv(judgeSmi(8.06, 25, "male", "tanita")) === "low" && lv(judgeSmi(8.07, 25, "male", "tanita")) === "normal", "P25（8.07）が境目");
check(lv(judgeSmi(9.27, 25, "male", "tanita")) === "normal" && lv(judgeSmi(9.28, 25, "male", "tanita")) === "high", "P75（9.27）までが標準");
check(lv(judgeSmi(8.5, 25, "male", "omron")) === null && judgeSmi(8.5, 25, "male", "omron").reason.includes("タニタ"), "機器がタニタでなければ判定しない");
check(lv(judgeSmi(8.5, 25, "male", null)) === null, "機器が未入力なら判定しない");
check(lv(judgeSmi(8.0, 18, "male", "tanita")) === "normal" && lv(judgeSmi(7.7, 18, "male", "tanita")) === "low", "18歳は15〜19歳の表で判定");
check(lv(judgeSmi(7, 95, "female", "tanita")) !== null && lv(judgeSmi(7, 96, "female", "tanita")) === null, "95歳は判定、96歳はしない");
check(lv(judgeSmi(7, 17, "male", "tanita")) === null, "17歳は判定しない");

console.log("[6] 骨格筋率（オムロンのときだけ、18〜80歳）");
const sk = (v, sex = "male", age = 30, maker = "omron") => judgeSkeletalPct(v, age, sex, maker);
check(lv(sk(32.8)) === "low" && lv(sk(32.9)) === "normal" && lv(sk(35.7)) === "normal" && lv(sk(35.8)) === "high", "男性：32.9〜35.7が標準");
check(lv(sk(25.8, "female")) === "low" && lv(sk(25.9, "female")) === "normal" && lv(sk(28.0, "female")) === "high", "女性：25.9〜27.9が標準");
check(lv(sk(33, "male", 30, "tanita")) === null, "機器がオムロンでなければ判定しない");
check(lv(sk(33, "male", 18)) !== null && lv(sk(33, "male", 80)) !== null && lv(sk(33, "male", 81)) === null, "18・80歳は判定、81歳はしない");

console.log("[7] 筋肉量kg（基準なし。体組成計の判定だけ）");
check(lb(judgeMuscleMass({ kind: "muscle_mass_kg", value: 52.34, scaleVerdict: "high" })) === "多い", "体組成計の判定「多い」を出す");
const mm = judgeMuscleMass({ kind: "muscle_mass_kg", value: 52.34, scaleVerdict: null });
check(mm.judgment === null && mm.value === 52.3 && mm.reason.includes("基準がない"), "判定がなければ値だけ（基準なしと表示）");
check(judgeMuscleMass({ kind: "muscle_mass_kg", value: 52, scaleVerdict: "unknown" }).judgment === null, "「わからない」は判定なし");

console.log("[8] 18〜19歳（BMI・体重・SMI・骨格筋率だけ）");
const teen = { birthMonth: "2007-06-01", sex: "male" }; // 2026-12 で19歳
e = evaluateRecord(
  rec({ bodyFatPct: 15, deviceMaker: "tanita", muscles: [{ kind: "smi", value: 8.2, scaleVerdict: null }] }),
  teen,
);
check(e.age === 19 && lv(e.bmi) && lv(e.weight) && lv(e.muscles.smi), "19歳：BMI・体重・SMIは判定する");
check(e.bodyFat.judgment === null && e.ffmi.judgment === null && e.bodyType === null, "19歳：体脂肪率・FFMI・体型は判定しない");
e = evaluateRecord(rec({ deviceMaker: "omron", muscles: [{ kind: "skeletal_muscle_pct", value: 34, scaleVerdict: null }] }), teen);
check(lv(e.muscles.skeletal_muscle_pct) === "normal", "19歳：骨格筋率（オムロン）は判定する");

console.log("[9] 体型（筋肉の判定は SMI→骨格筋率→体組成計→FFMI の順、同じ日の記録だけ）");
const all = rec({
  weightKg: 70,
  bodyFatPct: 15,
  heightCm: 175,
  deviceMaker: "tanita",
  muscles: [
    { kind: "smi", value: 9.5, scaleVerdict: null },
    { kind: "muscle_mass_kg", value: 55, scaleVerdict: "low" },
  ],
});
e = evaluateRecord(all, male40);
check(e.bodyType?.method === "smi" && e.bodyType.label === "マッチョ", "SMI（タニタ）があればSMIを使う（高い×標準＝マッチョ）", JSON.stringify(e.bodyType));
e = evaluateRecord({ ...all, deviceMaker: "inbody" }, male40);
check(e.bodyType?.method === "scale_verdict" && e.bodyType.label === "筋肉少なめ", "機器がタニタでなければSMIは使わず、体組成計の判定（少ない）へ", JSON.stringify(e.bodyType));
e = evaluateRecord(rec({ weightKg: 70, bodyFatPct: 12, heightCm: 175, deviceMaker: "omron", muscles: [{ kind: "skeletal_muscle_pct", value: 36, scaleVerdict: null }] }), male40);
check(e.bodyType?.method === "skeletal_muscle_pct" && e.bodyType.label === "細マッチョ", "骨格筋率（オムロン）高い×体脂肪低い＝細マッチョ", JSON.stringify(e.bodyType));
e = evaluateRecord(rec({ weightKg: 70, bodyFatPct: 20, heightCm: 175 }), male40);
check(e.bodyType?.method === "ffmi" && e.bodyType.label === "バランス型", "筋肉の値がなければFFMIで簡易判定（FFMI 18.3＝真ん中×標準）", JSON.stringify(e.bodyType));
e = evaluateRecord(rec({ weightKg: 70, bodyFatPct: 20, heightCm: 175 }), { birthMonth: "1986-01-01", sex: "unspecified" });
check(e.bodyType === null && e.bodyTypeReason.includes("答えない") && e.ffmi.value === 18.3, "性別「答えない」：体型は出さず、FFMIの値は出す");
e = evaluateRecord(rec({ weightKg: 70, bodyFatPct: null }), male40);
check(e.bodyType === null && !!e.bodyTypeReason, "体脂肪率がない日は体型を出さない（理由つき）");

console.log("[10] いまの値（引き継ぎ・前回との差・別の日を混ぜない）");
const prof = male40;
const recs = [
  rec({ id: "d3", measuredOn: "2026-12-05", weightKg: 69.5, bodyFatPct: null, deviceMaker: "tanita", deviceModel: "A" }),
  rec({ id: "d2", measuredOn: "2026-12-03", weightKg: 70.0, bodyFatPct: 18, deviceMaker: "tanita", deviceModel: "A", muscles: [{ kind: "smi", value: 8.6, scaleVerdict: null }] }),
  rec({ id: "d1", measuredOn: "2026-12-01", weightKg: 70.4, bodyFatPct: 19, deviceMaker: "tanita", deviceModel: "B", muscles: [{ kind: "smi", value: 8.4, scaleVerdict: null }] }),
  rec({ id: "d0", measuredOn: "2026-11-28", weightKg: 71.0, bodyFatPct: 19.5, deviceMaker: "tanita", deviceModel: "A", muscles: [{ kind: "smi", value: 8.5, scaleVerdict: null }] }),
];
const s = summarize(recs.map((r) => evaluateRecord(r, prof)));
check(s.weight.evaluation.record.id === "d3" && s.weight.diff === -0.5, "体重：最新（12/5）と、前回との差 −0.5");
check(s.bodyFat.evaluation.record.id === "d2" && s.bodyFat.item.value === 18, "体脂肪率：測らなかった日は12/3の値を、その日付で出す");
check(s.bodyFat.previousDate === "2026-11-28" && s.bodyFat.diff === -1.5, "体脂肪率の前回比は同じ機器（機種A）どうし（機種Bの12/1は飛ばす）");
check(s.muscles.smi.evaluation.record.id === "d2" && s.muscles.smi.previousDate === "2026-11-28" && s.muscles.smi.diff === 0.1, "SMIの前回比も同じ機器どうし");
check(s.ffmi.evaluation.record.id === "d2", "FFMIは体脂肪率のある12/3の記録だけで計算（12/5の体重と混ぜない）");
check(s.ffmi.item.value === calcFfmi(70.0, 18, 170), "FFMIの値は12/3の体重・体脂肪率・身長から");
check(s.bodyType?.evaluation.record.id === "d2", "体型は最後に判定できた12/3の結果（判定日つき）");
check(s.muscles.muscle_mass_kg === null, "記録のない指標は空");

const old = { birthMonth: "1945-12-01", sex: "male" };
const s2 = summarize(
  [
    rec({ id: "a2", measuredOn: "2026-12-01", bodyFatPct: 20 }), // 81歳：FFMIは判定しない
    rec({ id: "a1", measuredOn: "2026-11-01", bodyFatPct: 20 }), // 80歳：判定する
  ].map((r) => evaluateRecord(r, old)),
);
check(s2.ffmi.evaluation.record.id === "a2" && s2.ffmi.item.judgment === null, "最新のFFMIは値だけ（81歳）");
check(s2.ffmiJudged.evaluation.record.id === "a1" && s2.ffmiJudged.item.judgment !== null, "最後に判定できたFFMI（80歳の11/1）も出せる");

console.log("[11] 測定時の身長（設定を変えても過去は変わらない）");
const r1 = rec({ heightCm: 170, weightKg: 70 });
check(evaluateRecord(r1, male40).bmi.value === 24.2, "記録に保存した身長170cmでBMI 24.2");
check(evaluateRecord({ ...r1, heightCm: null }, male40).bmi.value === null, "身長のない記録はBMIを出さない（設定の身長で計算し直さない）");

console.log(`\n結果：OK ${pass} / NG ${fail}`);
process.exit(fail ? 1 : 0);
