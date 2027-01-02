// メニューにかかる時間の推定（フェーズ3 手順3-5-②、2027-01-02 本人承認）。計算だけで、DB には触らない。
//
// 決まり
// * 合計＝準備運動＋各種目（ならし＋セット＋セット間の休憩）＋種目の間＋有酸素運動。予備の時間は別に取っておく
// * 休憩は、目的の幅（「2〜3分」）のうち、大きい種目は長いほう、小さい種目は短いほう。時間が足りなくても縮めない
// * 種目の間は「休憩」と「移動・器具の準備」の長いほう（準備している間も休めているため）
// * 数字は〔目安〕。ここにまとめておき、あとで一人ずつの実際の時間に合わせられるようにする（TimeRule を渡せば変わる）
// * 「1回の時間」は、準備運動から最後の運動まで（着替えは含めない）
import type { RecordType } from "../exercises/catalog.ts";
import type { Equipment } from "../records/workout.ts";

export const TIME_RULE = {
  warmUp: 5, // 準備運動（分）
  secondsPerRep: 4, // 1回の動き（秒）
  rampBarFirst: 4, // ならし：バーベルの大きい種目で、その部位の1種目め（分）
  rampBarNext: 2, // 同じ部位の2種目めから
  rampFirst: 2, // ならし：マシン・ダンベル・ケーブルで、その部位の1種目め
  firstTime: 2, // 初めての種目で、重さを探す時間
  change: 2, // 移動・器具の準備
  changeBar: 3, // バーベルの準備
  cardioChange: 2, // 有酸素運動への移動
  spare: 5, // 予備（混雑など）
  spareLong: 10, // 90分以上の日の予備
  spareUse: 2, // 予備のうち、メニューが少しはみ出してもよい分
};
export type TimeRule = typeof TIME_RULE;

export const spareOf = (limit: number, rule: TimeRule = TIME_RULE) => (limit >= 90 ? rule.spareLong : rule.spare);
/** メニューに使える時間（分） */
export const roomOf = (limit: number, rule: TimeRule = TIME_RULE) => limit - spareOf(limit, rule) + rule.spareUse;

/** 時間の計算に使う、種目の特徴 */
export type TimeKind = { bar: boolean; free: boolean; small: boolean; oneSide: boolean; parts: string[] };

// 共通の57種目の番号（20261203000100_seed_exercises.sql・20261214000100_more_exercises.sql）
const common = (numbers: number[]) => new Set(numbers.map((n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`));
// 小さい種目：1つの関節だけを使う種目・軽い自重の種目
const SMALL = common([6, 10, 13, 15, 20, 21, 22, 27, 29, 30, 31, 39, 40, 46, 48, 49, 50, 51, 54, 55, 56, 57]);
// 左右を片方ずつやる種目（1セットに2倍かかる）
const ONE_SIDE = common([19, 24, 26, 33]);

/** 自分で作った種目は、短く見積もりすぎないように「大きい種目」とみなす */
export function timeKind(e: { id: string; equipment?: Equipment; push?: number; pull?: number; legsFront?: number; posterior?: number }): TimeKind {
  const small = SMALL.has(e.id);
  const parts = [e.push, e.pull, e.legsFront, e.posterior].flatMap((w, i) => (Number(w) >= 1 ? [["push", "pull", "quad", "post"][i]] : []));
  return { bar: !small && (e.equipment === "barbell" || e.equipment === "smith_machine"), free: e.equipment === "bodyweight", small, oneSide: ONE_SIDE.has(e.id), parts };
}

/** 「2〜3分」「1〜1.5分」→ この種目で取る休憩（分） */
export function restMinutes(rest: string, small: boolean): number {
  const m = /(\d+(?:\.\d+)?)(?:〜(\d+(?:\.\d+)?))?分/.exec(rest);
  if (!m) return small ? 2 : 3; // 読めないときは短く見積もらない
  return Number(small ? m[1] : (m[2] ?? m[1]));
}
export const minutesText = (m: number) => (m % 1 ? `${Math.floor(m) ? `${Math.floor(m)}分` : ""}${Math.round((m % 1) * 60)}秒` : `${m}分`);

/** 有酸素運動の文から分を読む。「20〜30分（…）」→20、「今日はやらない」→0 */
export const cardioMinutes = (text: string | null | undefined) => Number(/^(\d+)/.exec(text ?? "")?.[1] ?? 0);

export type TimeItem = { kind: TimeKind; type: RecordType; most: number; sets: number; rest: string; first: boolean }; // most：回数（時間だけの種目は秒）の多いほう
export type MenuTime = {
  total: number; // 準備運動から最後まで（分、予備は入れない）
  warmUp: number;
  cardio: number; // 移動も入れた分
  each: number[]; // 種目ごと（前の種目からの間も入れた分）
};

export function menuTime(items: TimeItem[], cardio: number, rule: TimeRule = TIME_RULE): MenuTime {
  const seen = new Set<string>();
  const each = items.map((it, i) => {
    const k = it.kind;
    const newPart = k.parts.length === 0 || k.parts.some((p) => !seen.has(p));
    k.parts.forEach((p) => seen.add(p));
    const ramp = k.free || k.small ? 0 : k.bar ? (newPart ? rule.rampBarFirst : rule.rampBarNext) : newPart ? rule.rampFirst : 0;
    const set = ((it.type === "time_only" ? it.most : it.most * rule.secondsPerRep) * (k.oneSide ? 2 : 1)) / 60;
    const prev = items[i - 1];
    const gap = prev ? Math.max(restMinutes(prev.rest, prev.kind.small), k.bar ? rule.changeBar : rule.change) : 0;
    return gap + ramp + (it.first ? rule.firstTime : 0) + set * it.sets + restMinutes(it.rest, k.small) * Math.max(0, it.sets - 1);
  });
  const c = cardio > 0 ? cardio + rule.cardioChange : 0;
  return { total: rule.warmUp + each.reduce((a, b) => a + b, 0) + c, warmUp: rule.warmUp, cardio: c, each };
}

/** 画面に出す合計（丸めた数字どうしが、合計と合うようにする） */
export type TimeSummary = { limit: number; total: number; warmUp: number; lift: number; cardio: number; spare: number; over: number };
export function timeSummary(t: MenuTime, limit: number, rule: TimeRule = TIME_RULE): TimeSummary {
  const total = Math.round(t.total);
  const cardio = Math.round(t.cardio);
  return { limit, total, warmUp: t.warmUp, cardio, lift: total - t.warmUp - cardio, spare: Math.max(0, Math.min(spareOf(limit, rule), limit - total)), over: Math.max(0, total - limit) };
}
