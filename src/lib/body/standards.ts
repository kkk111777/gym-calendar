// 体重・体組成の基準値（手順9-3）
//   画面や判定の処理とは分けて、数字と出典だけをここに置く。
//   数字を変えるときは STANDARDS_VERSION を上げ、出典も直す（GitHub に履歴が残る）。
//   根拠を確かめられなかった数字は置かない。
//   判定は医学的な正常・異常ではなく、アプリ独自の参考。

export const STANDARDS_VERSION = "2026.12-1";

export type Sex = "male" | "female";
export type SexPair<T> = { male: T; female: T };

export type SourceId =
  | "jasso"
  | "dri2025"
  | "nhns2024"
  | "gallagher2000"
  | "miyatake2005"
  | "kim2026"
  | "oshita2025"
  | "omronHbf371";

export type Source = {
  title: string;
  detail: string; // 対象・測定方法・注意
  url?: string;
};

export const SOURCES: Record<SourceId, Source> = {
  jasso: {
    title: "日本肥満学会「肥満症診療ガイドライン2022」の肥満度分類（厚生労働省 e-ヘルスネット）",
    detail: "BMIの判定。18歳以上、男女共通",
    url: "https://kennet.mhlw.go.jp/information/information/metabolic/bmi_check.html",
  },
  dri2025: {
    title: "厚生労働省「日本人の食事摂取基準（2025年版）」目標とするBMIの範囲",
    detail: "健康上の目標。18歳以上、男女共通。あくまでも参考として使うもの",
    url: "https://www.mhlw.go.jp/content/10904750/001734207.pdf",
  },
  nhns2024: {
    title: "厚生労働省「令和6年 国民健康・栄養調査」第14表・第15表（e-Stat）",
    detail: "BMI・体重の平均（全国補正値、妊婦を除く）",
    url: "https://www.e-stat.go.jp/stat-search/files?page=1&toukei=00450171&tstat=000001041744",
  },
  gallagher2000: {
    title: "Gallagher D, et al. Am J Clin Nutr 2000;72:694-701 表5",
    detail: "日本（東京慈恵会医科大学）で測ったアジア人。BMI 18.5・25 にあたる体脂肪率を境目に使う参考範囲",
  },
  miyatake2005: {
    title: "Miyatake N, et al. Intern Med 2005;44:702-705",
    detail: "日本人11,833人の平均。岡山の1施設の健診受診者、空気置換法（BOD POD）で測った値。家庭用の体組成計とは測り方が違う",
    url: "https://www.jstage.jst.go.jp/article/internalmedicine/44/7/44_7_702/_pdf",
  },
  kim2026: {
    title: "Kim H, et al. Nutrients 2026;18(8):1170 表2",
    detail: "韓国の全国調査（2022〜2023年、10,140人）を InBody 970 で測った分布。日本人の基準ではなく、海外（東アジア）の参考",
    url: "https://www.mdpi.com/2072-6643/18/8/1170/htm",
  },
  oshita2025: {
    title: "Oshita K, et al. J Physiol Anthropol 2025;44:8 表4",
    detail: "日本人1,376人をタニタ MC-780A-N で測った分布。SMI＝四肢の筋肉量÷身長²",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11881323/",
  },
  omronHbf371: {
    title: "オムロン HBF-371 取扱説明書「骨格筋率判定」",
    detail: "オムロンの自社データによる男女別の判定（年代の区別なし）。体組成の測定は10〜80歳",
    url: "https://revproxy.store.healthcare.aws.omron.co.jp/support/download/manual/pdf/HBF-371-S_m.pdf",
  },
};

// ---------------------------------------------------------------------
// BMI（と体重）：18.5未満＝低い、18.5以上25未満＝標準、25以上＝高い
// ---------------------------------------------------------------------
export const BMI = { minAge: 18, low: 18.5, high: 25.0, source: "jasso" as SourceId };

// 健康上の目標とするBMI（男女共通）
export const BMI_TARGET = {
  source: "dri2025" as SourceId,
  bands: [
    { minAge: 18, maxAge: 49, low: 18.5, high: 24.9 },
    { minAge: 50, maxAge: 64, low: 20.0, high: 24.9 },
    { minAge: 65, maxAge: 74, low: 21.5, high: 24.9 },
    { minAge: 75, maxAge: 200, low: 21.5, high: 24.9 },
  ],
};

// ---------------------------------------------------------------------
// 体脂肪率（%）：low 未満＝低い、low 以上 high 未満＝標準、high 以上＝高い
// ---------------------------------------------------------------------
export const BODY_FAT = {
  minAge: 20,
  maxAge: 79,
  source: "gallagher2000" as SourceId,
  bands: [
    { minAge: 20, maxAge: 39, male: { low: 13, high: 23 }, female: { low: 25, high: 35 } },
    { minAge: 40, maxAge: 59, male: { low: 13, high: 24 }, female: { low: 25, high: 35 } },
    { minAge: 60, maxAge: 79, male: { low: 14, high: 24 }, female: { low: 25, high: 36 } },
  ],
};

// ---------------------------------------------------------------------
// FFMI（kg/m²）の分布：5段階
//   P10未満＝少ない／P10〜P25未満＝やや少ない／P25〜P75＝真ん中／P75超〜P90＝やや多い／P90超＝多い
// ---------------------------------------------------------------------
export type FfmiPercentiles = { p10: number; p25: number; p50: number; p75: number; p90: number };
const ff = (p10: number, p25: number, p50: number, p75: number, p90: number): FfmiPercentiles => ({ p10, p25, p50, p75, p90 });

export const FFMI = {
  minAge: 20,
  maxAge: 80,
  source: "kim2026" as SourceId,
  bands: [
    { minAge: 20, maxAge: 29, male: ff(16.3, 17.4, 18.6, 20.0, 21.5), female: ff(13.1, 13.8, 14.7, 15.8, 17.1) },
    { minAge: 30, maxAge: 39, male: ff(16.7, 17.8, 19.0, 20.3, 21.5), female: ff(13.6, 14.3, 15.2, 16.2, 17.5) },
    { minAge: 40, maxAge: 49, male: ff(16.7, 17.9, 19.0, 20.2, 21.5), female: ff(13.7, 14.6, 15.4, 16.4, 17.8) },
    { minAge: 50, maxAge: 59, male: ff(16.7, 17.6, 18.7, 19.8, 20.7), female: ff(14.0, 14.7, 15.5, 16.6, 17.6) },
    { minAge: 60, maxAge: 69, male: ff(16.0, 17.0, 18.1, 19.3, 20.1), female: ff(14.1, 14.9, 15.8, 16.6, 17.6) },
    { minAge: 70, maxAge: 80, male: ff(15.4, 16.3, 17.4, 18.4, 19.2), female: ff(14.0, 14.6, 15.5, 16.5, 17.2) },
  ],
};

// ---------------------------------------------------------------------
// SMI（四肢の筋肉量÷身長²、kg/m²）の分布：P25未満＝低い／P25〜P75＝標準／P75超＝高い
//   タニタの体組成計の値のときだけ判定する
// ---------------------------------------------------------------------
export type SmiPercentiles = { p5: number; p25: number; p50: number; p75: number; p95: number };
const sm = (p5: number, p25: number, p50: number, p75: number, p95: number): SmiPercentiles => ({ p5, p25, p50, p75, p95 });

export const SMI = {
  minAge: 18,
  maxAge: 95,
  maker: "tanita",
  source: "oshita2025" as SourceId,
  bands: [
    { minAge: 15, maxAge: 19, male: sm(6.9, 7.76, 8.25, 8.78, 9.62), female: sm(5.73, 6.02, 6.45, 6.96, 7.89) },
    { minAge: 20, maxAge: 29, male: sm(7.19, 8.07, 8.76, 9.27, 10.09), female: sm(6.14, 6.52, 6.82, 7.34, 7.79) },
    { minAge: 30, maxAge: 49, male: sm(7.53, 8.17, 8.72, 9.16, 9.96), female: sm(5.82, 6.19, 6.7, 7.21, 8.0) },
    { minAge: 50, maxAge: 64, male: sm(7.15, 7.85, 8.57, 9.45, 10.34), female: sm(5.64, 6.06, 6.33, 6.85, 7.9) },
    { minAge: 65, maxAge: 74, male: sm(6.91, 7.48, 7.96, 8.65, 9.52), female: sm(5.34, 5.85, 6.33, 6.8, 7.54) },
    { minAge: 75, maxAge: 84, male: sm(6.19, 6.94, 7.39, 8.07, 8.81), female: sm(5.23, 5.73, 6.19, 6.77, 7.18) },
    { minAge: 85, maxAge: 95, male: sm(5.7, 6.25, 6.67, 7.23, 7.85), female: sm(5.06, 5.51, 5.93, 6.12, 7.24) },
  ],
};

// ---------------------------------------------------------------------
// 骨格筋率（%）：low 未満＝低い、low 以上 high 未満＝標準、high 以上＝高い
//   取扱説明書の「やや高い」と「高い」をまとめて「高い」にする。オムロンの値のときだけ判定する
// ---------------------------------------------------------------------
export const SKELETAL_MUSCLE_PCT = {
  minAge: 18,
  maxAge: 80,
  maker: "omron",
  source: "omronHbf371" as SourceId,
  male: { low: 32.9, high: 35.8 },
  female: { low: 25.9, high: 28.0 },
};

// ---------------------------------------------------------------------
// 平均（健康上の目標やアプリの参考範囲とは別物）
// ---------------------------------------------------------------------
export type AverageRow = { label: string; minAge: number; maxAge: number; male: number | null; female: number | null };

export const AVERAGE_BMI: { source: SourceId; rows: AverageRow[] } = {
  source: "nhns2024",
  rows: [
    { label: "15〜19歳", minAge: 15, maxAge: 19, male: 19.97, female: 20.51 },
    { label: "20代", minAge: 20, maxAge: 29, male: 22.48, female: 20.94 },
    { label: "30代", minAge: 30, maxAge: 39, male: 23.97, female: 21.36 },
    { label: "40代", minAge: 40, maxAge: 49, male: 24.22, female: 22.14 },
    { label: "50代", minAge: 50, maxAge: 59, male: 24.37, female: 22.3 },
    { label: "60代", minAge: 60, maxAge: 69, male: 23.86, female: 22.45 },
    { label: "70歳以上", minAge: 70, maxAge: 200, male: 23.44, female: 22.57 },
  ],
};

export const AVERAGE_WEIGHT: { source: SourceId; rows: AverageRow[] } = {
  source: "nhns2024",
  rows: [
    { label: "10代", minAge: 15, maxAge: 19, male: null, female: null }, // 資料なし
    { label: "20代", minAge: 20, maxAge: 29, male: 66.1, female: 52.3 },
    { label: "30代", minAge: 30, maxAge: 39, male: 70.6, female: 53.4 },
    { label: "40代", minAge: 40, maxAge: 49, male: 71.3, female: 55.4 },
    { label: "50代", minAge: 50, maxAge: 59, male: 70.9, female: 55.3 },
    { label: "60代", minAge: 60, maxAge: 69, male: 68.1, female: 54.2 },
    { label: "70歳以上", minAge: 70, maxAge: 200, male: 63.3, female: 51.1 },
  ],
};

export const AVERAGE_BODY_FAT: { source: SourceId; rows: AverageRow[] } = {
  source: "miyatake2005",
  rows: [
    { label: "20代", minAge: 20, maxAge: 29, male: 20.5, female: 26.8 },
    { label: "30代", minAge: 30, maxAge: 39, male: 23.8, female: 28.3 },
    { label: "40代", minAge: 40, maxAge: 49, male: 25.3, female: 31.1 },
    { label: "50代", minAge: 50, maxAge: 59, male: 26.2, female: 34.2 },
    { label: "60代", minAge: 60, maxAge: 69, male: 27.0, female: 37.1 },
    { label: "70代", minAge: 70, maxAge: 79, male: 28.0, female: 38.3 },
  ],
};

// ---------------------------------------------------------------------
// 体型（筋肉の多さ×体脂肪率の9マス）
// ---------------------------------------------------------------------
export const BODY_TYPE = {
  minAge: 20,
  maxAge: 79,
  // [筋肉][体脂肪]
  grid: {
    high: { low: "細マッチョ", normal: "マッチョ", high: "がっしり型" },
    normal: { low: "スリム型", normal: "バランス型", high: "ふっくら型" },
    low: { low: "細身型", normal: "筋肉少なめ", high: "脂肪多め型" },
  },
} as const;

// 表示する小数の桁（判定も、この桁に四捨五入した値で行う）
export const DIGITS = {
  weight: 1,
  bmi: 1,
  bodyFat: 1,
  fatMass: 1,
  leanMass: 1,
  ffmi: 1,
  muscleMass: 1,
  skeletalPct: 1,
  smi: 2,
  height: 1,
} as const;
