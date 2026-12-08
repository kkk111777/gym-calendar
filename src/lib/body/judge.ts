// 体重・体組成の計算と判定（手順9-3）
//   基準の数字は standards.ts。ここは「どう判定するか」だけを書く。
//   1つの測定（同じ日）の値だけで計算・判定し、別の日の値は混ぜない。
//   身長は「測定時の身長」（記録に保存したもの）を使う。年齢は測定日の年齢。
import {
  BMI,
  BMI_TARGET,
  BODY_FAT,
  BODY_TYPE,
  DIGITS,
  FFMI,
  SKELETAL_MUSCLE_PCT,
  SMI,
  STANDARDS_VERSION,
  type FfmiPercentiles,
  type Sex,
  type SmiPercentiles,
  type SourceId,
} from "./standards.ts";

export type MuscleKind = "muscle_mass_kg" | "skeletal_muscle_pct" | "smi";
export type ScaleVerdict = "low" | "normal" | "high" | "unknown";
export type ProfileSex = Sex | "unspecified";
export type Level = "low" | "normal" | "high";

export type MuscleValue = { kind: MuscleKind; value: number; scaleVerdict: ScaleVerdict | null };

export type BodyRecord = {
  id: string;
  measuredOn: string; // YYYY-MM-DD（その人の時間帯での日付）
  weightKg: number;
  bodyFatPct: number | null;
  heightCm: number | null; // 測定時の身長
  deviceMaker: string | null;
  deviceModel: string | null;
  muscles: MuscleValue[];
};

export type BodyProfile = {
  birthMonth: string | null; // YYYY-MM-01
  sex: ProfileSex | null;
};

export type Judgment = {
  level: Level;
  label: string; // 画面に出す文字（例：「標準」「やや多い」）
  kind: "health" | "reference" | "maker" | "scale"; // 何の基準か
  source: SourceId | null;
};

export type Judged = { value: number | null; judgment: Judgment | null; reason: string | null };

// ---------------------------------------------------------------------
// 丸め：表示する桁に四捨五入（判定もこの値で行う）
// ---------------------------------------------------------------------
export function round(x: number, digits: number): number {
  const f = 10 ** digits;
  // 0.1 などの小数の誤差で 0.05 が 0.04999… になるのを防ぐ
  return Math.round(Number((x * f).toFixed(6))) / f;
}

export function fmt(x: number | null | undefined, digits: number): string {
  return x === null || x === undefined ? "―" : round(x, digits).toFixed(digits);
}

// ---------------------------------------------------------------------
// 年齢：生年月（YYYY-MM-01）と測定日（YYYY-MM-DD）から。
//   生年月だけなので、誕生月の1日に1つ上がる（誕生日ちょうどの年齢と1か月ほどずれることがある）
// ---------------------------------------------------------------------
export function ageAt(birthMonth: string | null, date: string): number | null {
  const b = birthMonth && /^(\d{4})-(\d{2})/.exec(birthMonth);
  const d = /^(\d{4})-(\d{2})/.exec(date);
  if (!b || !d) return null;
  const age = Number(d[1]) - Number(b[1]) - (Number(d[2]) < Number(b[2]) ? 1 : 0);
  return age >= 0 ? age : null;
}

const inRange = <T extends { minAge: number; maxAge: number }>(bands: T[], age: number) =>
  bands.find((b) => age >= b.minAge && age <= b.maxAge) ?? null;

const SEX_LABEL = { male: "男性", female: "女性" } as const;

// 判定の前提（年齢・性別）がそろっているか。そろっていなければ理由を返す
function needAge(age: number | null, min: number, max: number | null): string | null {
  if (age === null) return "生年月が未入力のため、判定していません";
  if (age < min) return `${min}歳未満のため、記録のみです`;
  if (max !== null && age > max) return `${max}歳を超えるため、この基準では判定していません（対象 ${min}〜${max}歳）`;
  return null;
}
function needSex(sex: ProfileSex | null): string | null {
  if (sex === null) return "性別が未入力のため、判定していません（基準が男女で違います）";
  if (sex === "unspecified") return "性別を「答えない」にしているため、判定していません（基準が男女で違います）";
  return null;
}

// ---------------------------------------------------------------------
// 計算
// ---------------------------------------------------------------------
export function calcBmi(weightKg: number, heightCm: number | null): number | null {
  if (!heightCm) return null;
  const m = heightCm / 100;
  return round(weightKg / (m * m), DIGITS.bmi);
}
export function calcFatMass(weightKg: number, bodyFatPct: number | null): number | null {
  return bodyFatPct === null ? null : round((weightKg * bodyFatPct) / 100, DIGITS.fatMass);
}
export function calcLeanMass(weightKg: number, bodyFatPct: number | null): number | null {
  return bodyFatPct === null ? null : round(weightKg - (weightKg * bodyFatPct) / 100, DIGITS.leanMass);
}
export function calcFfmi(weightKg: number, bodyFatPct: number | null, heightCm: number | null): number | null {
  if (bodyFatPct === null || !heightCm) return null;
  const m = heightCm / 100;
  const lean = weightKg - (weightKg * bodyFatPct) / 100;
  return round(lean / (m * m), DIGITS.ffmi);
}

// 体重の標準の範囲（BMIの境目×身長²）
export function weightRangeFor(heightCm: number): { low: number; high: number } {
  const m2 = (heightCm / 100) ** 2;
  return { low: round(BMI.low * m2, DIGITS.weight), high: round(BMI.high * m2, DIGITS.weight) };
}
export function bmiTargetFor(age: number | null) {
  return age === null || age < BMI.minAge ? null : inRange(BMI_TARGET.bands, age);
}

const LEVEL3 = { low: "低い", normal: "標準", high: "高い" } as const;

// ---------------------------------------------------------------------
// 判定（どれも「同じ日の記録」1件だけを使う）
// ---------------------------------------------------------------------
export function judgeBmi(bmi: number | null, age: number | null): Judged {
  if (bmi === null) return { value: null, judgment: null, reason: "身長が未入力のため、計算していません" };
  const why = needAge(age, BMI.minAge, null);
  if (why) return { value: bmi, judgment: null, reason: why };
  const level: Level = bmi < BMI.low ? "low" : bmi < BMI.high ? "normal" : "high";
  return { value: bmi, judgment: { level, label: LEVEL3[level], kind: "health", source: BMI.source }, reason: null };
}

// 体重は、同じ記録のBMIの判定と同じ（身長に対しての重さ）
export function judgeWeight(weightKg: number, bmi: number | null, age: number | null): Judged {
  const b = judgeBmi(bmi, age);
  return { value: round(weightKg, DIGITS.weight), judgment: b.judgment, reason: b.reason };
}

export function judgeBodyFat(bodyFatPct: number | null, age: number | null, sex: ProfileSex | null): Judged {
  if (bodyFatPct === null) return { value: null, judgment: null, reason: "体脂肪率の記録がありません" };
  const v = round(bodyFatPct, DIGITS.bodyFat);
  const why = needAge(age, BODY_FAT.minAge, BODY_FAT.maxAge) ?? needSex(sex);
  if (why) return { value: v, judgment: null, reason: why };
  const band = inRange(BODY_FAT.bands, age as number)!;
  const t = band[sex as Sex];
  const level: Level = v < t.low ? "low" : v < t.high ? "normal" : "high";
  return { value: v, judgment: { level, label: LEVEL3[level], kind: "reference", source: BODY_FAT.source }, reason: null };
}

export type FfmiBand = "very_low" | "low" | "middle" | "high" | "very_high";
export const FFMI_BAND_LABEL: Record<FfmiBand, string> = {
  very_low: "少ない",
  low: "やや少ない",
  middle: "真ん中",
  high: "やや多い",
  very_high: "多い",
};

export function ffmiBand(v: number, p: FfmiPercentiles): FfmiBand {
  if (v < p.p10) return "very_low";
  if (v < p.p25) return "low";
  if (v <= p.p75) return "middle";
  if (v <= p.p90) return "high";
  return "very_high";
}

export function judgeFfmi(ffmi: number | null, age: number | null, sex: ProfileSex | null): Judged & { band: FfmiBand | null } {
  if (ffmi === null) return { value: null, judgment: null, reason: "体脂肪率と身長がそろった記録がありません", band: null };
  const why = needAge(age, FFMI.minAge, FFMI.maxAge) ?? needSex(sex);
  if (why) return { value: ffmi, judgment: null, reason: why, band: null };
  const p = inRange(FFMI.bands, age as number)![sex as Sex];
  const band = ffmiBand(ffmi, p);
  const level: Level = ffmi < p.p25 ? "low" : ffmi <= p.p75 ? "normal" : "high";
  return {
    value: ffmi,
    judgment: { level, label: FFMI_BAND_LABEL[band], kind: "reference", source: FFMI.source },
    reason: null,
    band,
  };
}

export function smiPercentilesFor(age: number, sex: Sex): SmiPercentiles | null {
  return inRange(SMI.bands, age)?.[sex] ?? null;
}

export function judgeSmi(smi: number, age: number | null, sex: ProfileSex | null, maker: string | null): Judged {
  const v = round(smi, DIGITS.smi);
  if (maker !== SMI.maker) {
    return { value: v, judgment: null, reason: "SMIの基準はタニタの体組成計で測った値のものです。機器がタニタのときだけ判定します" };
  }
  const why = needAge(age, SMI.minAge, SMI.maxAge) ?? needSex(sex);
  if (why) return { value: v, judgment: null, reason: why };
  const p = smiPercentilesFor(age as number, sex as Sex)!;
  const level: Level = v < p.p25 ? "low" : v <= p.p75 ? "normal" : "high";
  return { value: v, judgment: { level, label: LEVEL3[level], kind: "reference", source: SMI.source }, reason: null };
}

export function judgeSkeletalPct(pct: number, age: number | null, sex: ProfileSex | null, maker: string | null): Judged {
  const v = round(pct, DIGITS.skeletalPct);
  if (maker !== SKELETAL_MUSCLE_PCT.maker) {
    return { value: v, judgment: null, reason: "骨格筋率の基準はオムロンの体組成計のものです。機器がオムロンのときだけ判定します" };
  }
  const why = needAge(age, SKELETAL_MUSCLE_PCT.minAge, SKELETAL_MUSCLE_PCT.maxAge) ?? needSex(sex);
  if (why) return { value: v, judgment: null, reason: why };
  const t = SKELETAL_MUSCLE_PCT[sex as Sex];
  const level: Level = v < t.low ? "low" : v < t.high ? "normal" : "high";
  return { value: v, judgment: { level, label: LEVEL3[level], kind: "maker", source: SKELETAL_MUSCLE_PCT.source }, reason: null };
}

export const SCALE_VERDICT_LABEL: Record<ScaleVerdict, string> = {
  low: "少ない",
  normal: "標準",
  high: "多い",
  unknown: "わからない",
};

// 筋肉量kg：公開された基準がないので、体組成計の判定があるときだけそれを出す
export function judgeMuscleMass(m: MuscleValue): Judged {
  const v = round(m.value, DIGITS.muscleMass);
  if (m.scaleVerdict && m.scaleVerdict !== "unknown") {
    return {
      value: v,
      judgment: { level: m.scaleVerdict, label: SCALE_VERDICT_LABEL[m.scaleVerdict], kind: "scale", source: null },
      reason: null,
    };
  }
  return { value: v, judgment: null, reason: "筋肉量（kg）には公開された基準がないため、判定していません" };
}

// ---------------------------------------------------------------------
// 1つの記録をまとめて計算・判定する
// ---------------------------------------------------------------------
export type BodyTypeMethod = "smi" | "skeletal_muscle_pct" | "scale_verdict" | "ffmi";
export const BODY_TYPE_METHOD_LABEL: Record<BodyTypeMethod, string> = {
  smi: "SMI（タニタ）× 体脂肪率",
  skeletal_muscle_pct: "骨格筋率（オムロン）× 体脂肪率",
  scale_verdict: "体組成計の筋肉量の判定 × 体脂肪率",
  ffmi: "FFMIによる簡易判定 × 体脂肪率（FFMIは筋肉量そのものではありません）",
};

export type BodyType = { label: string; muscle: Level; fat: Level; method: BodyTypeMethod };

export type RecordEval = {
  record: BodyRecord;
  age: number | null;
  sex: ProfileSex | null;
  weight: Judged;
  bmi: Judged;
  bodyFat: Judged;
  fatMassKg: number | null;
  leanMassKg: number | null;
  ffmi: Judged & { band: FfmiBand | null };
  muscles: Partial<Record<MuscleKind, Judged>>;
  bodyType: BodyType | null;
  bodyTypeReason: string | null;
  version: string;
};

export function evaluateRecord(record: BodyRecord, profile: BodyProfile): RecordEval {
  const age = ageAt(profile.birthMonth, record.measuredOn);
  const sex = profile.sex;
  const bmiValue = calcBmi(record.weightKg, record.heightCm);
  const bmi = judgeBmi(bmiValue, age);
  const weight = judgeWeight(record.weightKg, bmiValue, age);
  const bodyFat = judgeBodyFat(record.bodyFatPct, age, sex);
  const ffmi = judgeFfmi(calcFfmi(record.weightKg, record.bodyFatPct, record.heightCm), age, sex);
  if (!record.heightCm && record.bodyFatPct !== null) ffmi.reason = "この記録に身長がないため、計算していません";

  const muscles: Partial<Record<MuscleKind, Judged>> = {};
  for (const m of record.muscles) {
    if (m.kind === "smi") muscles.smi = judgeSmi(m.value, age, sex, record.deviceMaker);
    else if (m.kind === "skeletal_muscle_pct") muscles.skeletal_muscle_pct = judgeSkeletalPct(m.value, age, sex, record.deviceMaker);
    else muscles.muscle_mass_kg = judgeMuscleMass(m);
  }

  // 体型：20〜79歳・性別・同じ記録の体脂肪率の判定と、筋肉の判定（使える順に1つ）
  let bodyType: BodyType | null = null;
  let bodyTypeReason: string | null =
    needAge(age, BODY_TYPE.minAge, BODY_TYPE.maxAge) ?? needSex(sex) ?? (bodyFat.judgment ? null : bodyFat.reason ?? "体脂肪率の判定がありません");
  if (!bodyTypeReason) {
    const candidates: [BodyTypeMethod, Judgment | null | undefined][] = [
      ["smi", muscles.smi?.judgment],
      ["skeletal_muscle_pct", muscles.skeletal_muscle_pct?.judgment],
      ["scale_verdict", muscles.muscle_mass_kg?.judgment],
      ["ffmi", ffmi.judgment],
    ];
    const hit = candidates.find(([, j]) => !!j);
    if (hit) {
      const muscle = hit[1]!.level;
      const fat = bodyFat.judgment!.level;
      bodyType = { label: BODY_TYPE.grid[muscle][fat], muscle, fat, method: hit[0] };
    } else {
      bodyTypeReason = "筋肉の判定に使える値（SMI・骨格筋率・体組成計の判定・FFMI）がありません";
    }
  }

  return {
    record,
    age,
    sex,
    weight,
    bmi,
    bodyFat,
    fatMassKg: calcFatMass(record.weightKg, record.bodyFatPct),
    leanMassKg: calcLeanMass(record.weightKg, record.bodyFatPct),
    ffmi,
    muscles,
    bodyType,
    bodyTypeReason,
    version: STANDARDS_VERSION,
  };
}

// ---------------------------------------------------------------------
// いまの値（測らなかった項目は、最後に測った記録の値を、その日付つきで出す）
//   records は新しい日付順。前回との差は「同じ項目・同じ機器」の1つ前の記録とだけ比べる
// ---------------------------------------------------------------------
export type Latest<T> = { evaluation: RecordEval; item: T; diff: number | null; previousDate: string | null } | null;

const sameDevice = (a: BodyRecord, b: BodyRecord) =>
  (a.deviceMaker ?? null) === (b.deviceMaker ?? null) && (a.deviceModel ?? null) === (b.deviceModel ?? null);

function latestWith<T>(
  evals: RecordEval[],
  pick: (e: RecordEval) => T | null | undefined,
  value: (t: T) => number | null,
  digits: number,
  deviceMatters: boolean,
): Latest<T> {
  const i = evals.findIndex((e) => pick(e) !== null && pick(e) !== undefined);
  if (i < 0) return null;
  const cur = evals[i];
  const item = pick(cur) as T;
  const prev = evals
    .slice(i + 1)
    .find((e) => pick(e) !== null && pick(e) !== undefined && (!deviceMatters || sameDevice(e.record, cur.record)));
  const a = value(item);
  const b = prev ? value(pick(prev) as T) : null;
  return {
    evaluation: cur,
    item,
    diff: a !== null && b !== null ? round(a - b, digits) : null,
    previousDate: prev?.record.measuredOn ?? null,
  };
}

export type Summary = {
  weight: Latest<Judged>;
  bmi: Latest<Judged>;
  bodyFat: Latest<Judged>;
  ffmi: Latest<Judged & { band: FfmiBand | null }>;
  ffmiJudged: Latest<Judged & { band: FfmiBand | null }>; // 最後に判定できたFFMI
  muscles: Record<MuscleKind, Latest<Judged>>;
  bodyType: { evaluation: RecordEval; bodyType: BodyType } | null;
  bodyTypeReason: string | null; // 一度も判定できていないときの理由（最新の記録から）
};

export function summarize(evals: RecordEval[]): Summary {
  const muscle = (k: MuscleKind) =>
    latestWith(evals, (e) => e.muscles[k], (j) => j.value, k === "smi" ? DIGITS.smi : 1, true);
  const typed = evals.find((e) => e.bodyType);
  return {
    weight: latestWith(evals, (e) => e.weight, (j) => j.value, DIGITS.weight, false),
    bmi: latestWith(evals, (e) => (e.bmi.value === null ? null : e.bmi), (j) => j.value, DIGITS.bmi, false),
    bodyFat: latestWith(evals, (e) => (e.bodyFat.value === null ? null : e.bodyFat), (j) => j.value, DIGITS.bodyFat, true),
    ffmi: latestWith(evals, (e) => (e.ffmi.value === null ? null : e.ffmi), (j) => j.value, DIGITS.ffmi, true),
    ffmiJudged: latestWith(evals, (e) => (e.ffmi.judgment ? e.ffmi : null), (j) => j.value, DIGITS.ffmi, true),
    muscles: {
      muscle_mass_kg: muscle("muscle_mass_kg"),
      skeletal_muscle_pct: muscle("skeletal_muscle_pct"),
      smi: muscle("smi"),
    },
    bodyType: typed ? { evaluation: typed, bodyType: typed.bodyType! } : null,
    bodyTypeReason: typed ? null : (evals[0]?.bodyTypeReason ?? "まだ記録がありません"),
  };
}

export { SEX_LABEL };
