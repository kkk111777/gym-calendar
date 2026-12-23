// メニューと重量の提案（要件定義書 v1.8 4.5・4.6・3.1・5.5）。v1.8 の gas/Progression.gs を移したもの（フェーズ3 手順3-1、計算は変えていない）。
// 重量のルールは上から順に、最初に当てはまるものを使う。
// 理由の文は「前回どうだったか → だから今回どうするか → 根拠の印」の順に、短い言葉で書く。
import { DAY, mark, settingMark, type GoalParams } from "./config.ts";
import { median, topWeight, type Cond, type ExerciseDef, type ExerciseRecord } from "./model.ts";
import { clamp } from "./personalize.ts";
import { round1 } from "./recovery.ts";
import type { Settings } from "./settings.ts";

export type HistoryEntry = { time: Date; ex: ExerciseRecord };

// 1種目の提案。重さは、初めての種目（first）だけ null（本人が選ぶ）
export type Item = {
  name: string;
  bw: boolean;
  first?: boolean;
  weight: number | null;
  repsText: string;
  sets: number;
  restText: string;
  rirText: string;
  rule: number | string;
  reason: string;
  setNote?: string;
  strict?: boolean;
  stall?: number;
  trend?: string;
  adjust?: string[];
  rirPlus?: number;
  light?: boolean;
  added?: boolean;
};
export type ProposedItem = Item & { weight: number; rule: number };

export type ProposeContext = {
  plannedDate: Date;
  gapFrom?: Date;
  check: Cond | null;
  strict: boolean;
  setDelta?: number;
};

/**
 * 1種目の提案を作る。
 * hist: その種目を含むセッションの配列（古い順）。各要素 {time, ex}
 * ctx: {plannedDate, check（前日チェック）, strict, setDelta}
 */
export function proposeExercise(def: ExerciseDef, hist: HistoryEntry[], cfg: Settings, goalP: GoalParams, ctx: ProposeContext): ProposedItem {
  const L = hist[hist.length - 1];
  const P = hist.length >= 2 ? hist[hist.length - 2] : null;
  const lower = goalP.reps.min,
    upper = goalP.reps.max;
  const step = def.step || cfg.plateStep;
  const w = topWeight(L.ex);
  const allUpper = (ex: ExerciseRecord) => ex.sets.length > 0 && ex.sets.every((s) => s.reps >= upper);
  const anyBelow = (ex: ExerciseRecord) => ex.sets.some((s) => s.reps < lower);
  const rir = L.ex.rir;
  const maxReps = Math.max(...L.ex.sets.map((s) => s.reps));

  const out: ProposedItem = {
    name: def.name,
    bw: def.bw,
    weight: w,
    repsText: lower + "〜" + upper + "回",
    sets: clamp(L.ex.sets.length + (ctx.setDelta || 0), goalP.sets.min, goalP.sets.max),
    restText: goalP.rest.min + "〜" + goalP.rest.max + "分",
    rirText: rirText(goalP, 0),
    rule: 0,
    reason: "",
  };
  // 例：「前回は60kgで12・12・12回（最後のセットは、あと2回できた）。」
  const head =
    "前回は" +
    (def.bw ? "自重" : w + "kg") +
    "で" +
    L.ex.sets.map((s) => s.reps).join("・") +
    "回" +
    (rir === null || rir === undefined
      ? "（あと何回できたかは未記入）"
      : rir === 0
        ? "（最後のセットは限界までやった）"
        : "（最後のセットは、あと" + (rir >= 4 ? "4回以上" : rir + "回") + "できた）") +
    "。";
  const same = (rule: number, why: string) => {
    out.rule = rule;
    out.reason = head + why;
    return out;
  };
  const increase = (rule: number, pct: number, why: string, tag: string) => {
    out.rule = rule;
    if (def.bw) {
      out.repsText = maxReps + 1 + "回を目標（自重は回数を増やす）";
      out.reason = head + why + "1回多い" + (maxReps + 1) + "回を目指します。" + tag;
    } else {
      out.weight = roundUpIncrease(w, pct, step);
      out.reason = head + why + round1(out.weight - w) + "kg重くします（" + w + "→" + out.weight + "kg）。" + tag;
    }
    return out;
  };

  // 0. 目的を変えて、前回の回数が今の目的の回数から大きくはずれている → 重さを換算
  const repsMid = median(L.ex.sets.map((s) => s.reps)) as number;
  if (repsMid <= lower - cfg.convertReps || repsMid >= upper + cfg.convertReps) {
    out.rule = 0;
    const off = "今の目的の回数（" + lower + "〜" + upper + "回）と大きくちがうので、";
    if (def.bw) {
      out.reason = head + off + "回数を目的に合わせます。自重なので重さはそのまま。" + mark("仮定");
      return out;
    }
    const last = L.ex.sets[L.ex.sets.length - 1];
    const known = rir !== null && rir !== undefined;
    const est = last.weight * (1 + (last.reps + (known ? rir : 0)) / 30);
    const n = upper + goalP.rir.min;
    out.weight = Math.max(step, round1(Math.floor(est / (1 + n / 30) / step) * step));
    out.reason =
      head +
      off +
      "「" +
      upper +
      "回やって、あと" +
      goalP.rir.min +
      "回できる」くらいの重さを計算しました（少し軽めに丸めています）。" +
      (known ? "" : "あと何回できたかが未記入なので、限界までやったとして軽めに計算しました。") +
      mark("仮定", [32]);
    return out;
  }

  // 1. 前回から21日以上空いた
  const gap = (ctx.plannedDate.getTime() - (ctx.gapFrom || L.time).getTime()) / DAY;
  if (gap >= cfg.gapDays) return same(1, "前回から" + Math.floor(gap) + "日空くので、まずは前回と同じ重さで体を慣らします。" + settingMark("gapDays"));

  // 2. 前日チェックの睡眠不足・疲労
  const c = ctx.check;
  if (c && ((c.sleep !== null && c.sleep < cfg.sleepMin) || (c.fatigue !== null && c.fatigue >= cfg.fatigueThreshold))) {
    const what = c.sleep !== null && c.sleep < cfg.sleepMin ? "睡眠が" + c.sleep + "時間" : "疲労感が" + c.fatigue;
    return same(2, "前日チェックで" + what + "だったので、今回は重さを増やさない（寝不足や疲れがあると力が出にくいため）。" + mark("論文", [4, 30]));
  }

  // 3. 2回続けて下限に届かなかった
  if (P && anyBelow(L.ex) && anyBelow(P.ex)) {
    out.rule = 3;
    if (def.bw) {
      out.reason = head + "2回続けて" + lower + "回に届かなかったので、回数の目標は変えずにもう一度挑戦します。" + mark("仮定");
    } else {
      out.weight = roundToStep(w * (1 - cfg.deloadPct / 100), step);
      out.reason = head + "2回続けて" + lower + "回に届かなかったので、" + cfg.deloadPct + "%軽くして（" + w + "→" + out.weight + "kg）やり直します。" + mark("仮定");
    }
    return out;
  }

  // 4. 下限に届かないセットがあった
  if (anyBelow(L.ex)) return same(4, lower + "回に届かないセットがあったので、同じ重さでもう一度。" + mark("論文", [10]));

  if (allUpper(L.ex)) {
    const strictBlock = ctx.strict && !(P && allUpper(P.ex));
    // 8. RIR不明
    if (rir === null || rir === undefined) {
      if (P && allUpper(P.ex)) return increase(8, cfg.incSmall, "全部のセットで" + upper + "回できたのが2回続いたので、", mark("指針", [8]));
      return same(8, "全部のセットで" + upper + "回できました。あと何回できたかが未記入なので、もう1回同じ重さで確かめてから重くします。" + mark("指針", [8]));
    }
    if (strictBlock && rir >= goalP.rir.min) {
      return same(6, "この種目は「2回続けて" + upper + "回できたら重くする」にしているので、もう1回同じ重さで。" + mark("指針", [8]));
    }
    // 5. 余力が大きい
    if (rir >= goalP.rir.max + 2) return increase(5, cfg.incLarge, "全部のセットで" + upper + "回でき、まだ余裕もたっぷりあったので、大きめに", mark("指針", [8]));
    // 6. 目標の範囲
    if (rir >= goalP.rir.min) return increase(6, cfg.incSmall, "全部のセットで" + upper + "回できたので、", mark("指針", [8]));
    // 7. 余力が目標より少ない
    return same(7, upper + "回はできたけれど余裕がほとんどなかったので、同じ重さで安定させます。" + mark("論文", [10]));
  }

  // 9. どれにも当てはまらない
  out.rule = 9;
  out.repsText = lower + "〜" + upper + "回（各セット前回より+1回を目指す）";
  out.reason = head + "同じ重さで、各セット1回ずつ多くを目指します。" + mark("論文", [10]);
  return out;
}

/** まだ記録がない種目（メニューに足したばかりなど）。重さは本人が選び、2回目から提案する */
export function firstTimeExercise(def: ExerciseDef, goalP: GoalParams): Item {
  return {
    name: def.name,
    bw: def.bw,
    first: true,
    weight: null,
    repsText: goalP.reps.min + "〜" + goalP.reps.max + "回",
    sets: goalP.sets.min,
    restText: goalP.rest.min + "〜" + goalP.rest.max + "分",
    rirText: rirText(goalP, 0),
    rule: "初回",
    reason:
      "初めての種目です。" +
      (def.bw ? "" : "重さは「" + goalP.reps.max + "回やっても、まだ" + goalP.rir.max + "回以上できる」くらいの軽めから、自分で選んでください。") +
      "セット数は少なめから。1回記録すると、次からは重さも提案します。" +
      mark("仮定"),
  };
}

/** 最後のセットの止めどころ。plus は「いつもより余力を何回多く残すか」 */
export function rirText(goalP: GoalParams, plus: number): string {
  return "あと" + (goalP.rir.min + plus) + "〜" + (goalP.rir.max + plus) + "回できるところで止める";
}

/** 画面やメモに出す重さの書き方 */
export function weightText(it: { bw: boolean; weight: number | null | undefined }): string {
  if (it.bw) return "自重";
  return it.weight === null || it.weight === undefined ? "重さは自分で選ぶ" : it.weight + "kg";
}

/** 増量：重量×%を刻みに丸め、最低1刻み */
export function roundUpIncrease(w: number, pct: number, step: number): number {
  let inc = Math.round((w * pct) / 100 / step) * step;
  if (inc < step) inc = step;
  return round1(w + inc);
}

export function roundToStep(x: number, step: number): number {
  return round1(Math.round(x / step) * step);
}
