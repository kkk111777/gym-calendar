// 目的ごとの評価（要件定義書 v1.8 5.6）。v1.8 の gas/Evaluate.gs を移したもの（フェーズ3 手順3-1、計算は変えていない）。
// 表示するだけで、自動で変えるのは筋肥大のセット数の増加だけ（proposal.ts）。
// 推定1RMの低下で「筋肥大の効果が落ちた」とは判断しない。
import { exerciseHistory } from "./adapt.ts";
import { DAY, GOAL_SCREEN, GROUPS, GROUP_LABEL, mark } from "./config.ts";
import { fractionalSets, median, topWeight, type Catalog, type ExerciseDef, type ExerciseRecord, type GroupWeights, type Session } from "./model.ts";
import type { ExState, Replay } from "./personalize.ts";
import { round1 } from "./recovery.ts";
import type { Settings } from "./settings.ts";

export type WeightPoint = { date: Date; kg: number };
export type OtherActivity = { date: Date; minutes: number };
export type Trend = { name?: string; label: string; detail: string; now?: number; before?: number; diff?: number };
export type Evaluation = {
  goal: string;
  goalLabel: string;
  weeklySets: GroupWeights;
  sessionsPerWeek: number;
  weeklyVolume: number;
  trends: Trend[];
  cardioWeek: number;
  summary: string;
  notes: string[];
  weight?: Trend;
};

/** 直近7日間の、筋群ごとの換算セット数 */
export function weeklySets(sessions: Session[], catalog: Catalog, end: Date): GroupWeights {
  const from = end.getTime() - 7 * DAY;
  const out: GroupWeights = { push: 0, pull: 0, quad: 0, post: 0 };
  sessions.forEach((s) => {
    const t = s.time.getTime();
    if (t <= from || t > end.getTime()) return;
    const f = fractionalSets(s, catalog);
    GROUPS.forEach((g) => {
      out[g] += f[g];
    });
  });
  return out;
}

/** 直近7日間の総負荷量（重量×回数の合計、自重は除く） */
export function weeklyVolumeLoad(sessions: Session[], catalog: Catalog, end: Date): number {
  const from = end.getTime() - 7 * DAY;
  let sum = 0;
  sessions.forEach((s) => {
    const t = s.time.getTime();
    if (t <= from || t > end.getTime()) return;
    s.exercises.forEach((ex) => {
      const d = catalog[ex.name];
      if (d && d.bw) return;
      ex.sets.forEach((x) => {
        sum += x.weight * x.reps;
      });
    });
  });
  return Math.round(sum);
}

/** 直近4週の、週あたりの回数 */
export function sessionsPerWeek(sessions: Session[], end: Date): number {
  const from = end.getTime() - 28 * DAY;
  const n = sessions.filter((s) => s.time.getTime() > from && s.time <= end).length;
  return round1(n / 4);
}

/** 種目ごとの筋力の傾向（4週間前の基準と今の基準） */
export function strengthTrend(name: string, exState: Record<string, ExState>, def: ExerciseDef, cfg: Settings, end: Date): Trend {
  const st = exState[name];
  if (!st || st.usable.length < cfg.baselineCount) return { name: name, label: "記録不足", detail: "使える記録が" + cfg.baselineCount + "回たまると判定します" };
  const now = median(st.usable.slice(-cfg.baselineCount).map((u) => u.value)) as number;
  const old = st.usable.filter((u) => u.time.getTime() <= end.getTime() - 28 * DAY);
  if (old.length < cfg.baselineCount) return { name: name, label: "記録不足", detail: "4週間前の記録がまだ足りません", now: now };
  const before = median(old.slice(-cfg.baselineCount).map((u) => u.value)) as number;
  const lastW = st.usable[st.usable.length - 1].weight;
  const thr = def.bw ? cfg.judgeReps : (lastW * cfg.judgeReps) / 30;
  const d = now - before;
  const label = d >= thr ? "伸びている" : d <= -thr ? "下がっている" : "横ばい";
  const unit = def.bw ? "回" : "kg";
  return { name: name, label: label, now: now, before: before, detail: "推定1RM " + round1(before) + unit + " → " + round1(now) + unit + "（境目は2回分）" };
}

/** 直近7日の有酸素運動・ほかの運動の分数の合計（v1.7、12.3）。other: [{date, minutes}] */
export function weeklyCardio(other: OtherActivity[] | undefined, end: Date): number {
  const from = end.getTime() - 7 * DAY;
  let sum = 0;
  (other || []).forEach((o) => {
    const t = o.date.getTime();
    if (t > from && t <= end.getTime() && o.minutes > 0) sum += o.minutes;
  });
  return Math.round(sum);
}

/**
 * 体重の1週間の平均の変化（v1.7、12.4）。直近7日と、その前の7日の平均を比べる。
 * どちらにも2回以上の記録があるときだけ判定する。weights: [{date, kg}]
 */
export function weightTrend(weights: WeightPoint[] | undefined, end: Date, cfg: Settings): Trend {
  const e = end.getTime();
  const avg = (from: number, to: number) => {
    const list = (weights || []).filter((w) => {
      const t = w.date.getTime();
      return t > from && t <= to && w.kg > 0;
    });
    return list.length >= 2 ? list.reduce((s, w) => s + w.kg, 0) / list.length : null;
  };
  const now = avg(e - 7 * DAY, e),
    before = avg(e - 14 * DAY, e - 7 * DAY);
  if (now === null || before === null) return { label: "記録不足", detail: "週に2回以上、体重を記録すると判定します" };
  const d = round1(now - before);
  const label = d <= -cfg.weightTrendKg ? "減っている" : d >= cfg.weightTrendKg ? "増えている" : "横ばい";
  return {
    label: label,
    diff: d,
    now: round1(now),
    before: round1(before),
    detail: "1週間の平均 " + round1(before) + "kg → " + round1(now) + "kg（" + (d > 0 ? "+" : "") + d + "kg）",
  };
}

/** 同じ重さでの回数の伸び（体力向上、12.4）。今の記録と、4週間以上前の同じ重さの記録を比べる */
export function repsTrend(name: string, sessions: Session[], end: Date): Trend | null {
  const hist = exerciseHistory(sessions, name);
  if (!hist.length) return null;
  const last = hist[hist.length - 1];
  const avg = (ex: ExerciseRecord) => ex.sets.reduce((s, x) => s + x.reps, 0) / Math.max(1, ex.sets.length);
  const old = hist.filter((h) => h.time.getTime() <= end.getTime() - 28 * DAY && topWeight(h.ex) === topWeight(last.ex)).pop();
  if (!old) return { name: name, label: "記録不足", detail: "4週間以上前に同じ重さの記録がたまると判定します" };
  const a = round1(avg(old.ex)),
    b = round1(avg(last.ex));
  return { name: name, label: b - a >= 1 ? "伸びている" : "横ばい", detail: "同じ重さで1セットあたり " + a + "回 → " + b + "回" };
}

/** 目的に合わせた評価のまとめ。extra: {weights:[{date,kg}], other:[{date,minutes}]}（v1.7、なくてもよい） */
export function evaluate(
  sessions: Session[],
  rp: Replay,
  catalog: Catalog,
  cfg: Settings,
  end: Date,
  extra?: { weights?: WeightPoint[]; other?: OtherActivity[] },
): Evaluation {
  extra = extra || {};
  const ws = weeklySets(sessions, catalog, end);
  const spw = sessionsPerWeek(sessions, end);
  const vol = weeklyVolumeLoad(sessions, catalog, end);
  const names = Object.keys(rp.exState);
  const trends = names.filter((n) => catalog[n]).map((n) => strengthTrend(n, rp.exState, catalog[n], cfg, end));
  const cardio = weeklyCardio(extra.other, end);
  const res: Evaluation = {
    goal: cfg.goal,
    goalLabel: GOAL_SCREEN[cfg.goal] || cfg.goal,
    weeklySets: ws,
    sessionsPerWeek: spw,
    weeklyVolume: vol,
    trends: trends,
    cardioWeek: cardio,
    summary: "",
    notes: [],
  };
  const cardioNote = () => {
    res.notes.push("この1週間の有酸素運動・ほかの運動：" + cardio + "分（目安" + cfg.cardioWeekTarget + "分以上）" + mark("指針", [20]));
  };

  if (cfg.goal === "ダイエット") {
    const wt = weightTrend(extra.weights, end, cfg);
    res.weight = wt;
    res.summary = "体重：" + wt.label;
    res.notes.push(wt.detail + "。毎日の体重は水分や食事で上下するので、1週間の平均で比べています" + mark("仮定"));
    cardioNote();
    res.notes.push("体を動かす量が1週間で" + cfg.cardioWeekMore + "分を超えると、体重がはっきり減りやすい" + mark("指針", [35]));
    res.notes.push("筋トレは、体重を減らしている間に筋肉を残すのを助けます" + mark("指針", [35]));
    res.notes.push("体重を減らすには食事も大切です。このアプリは食事の助言はしません");
    if (spw < 2) res.notes.push("最近4週は週" + spw + "回。週2回以上が目安です" + mark("指針", [20, 23]));
    res.trends = [];
    return res;
  }
  if (cfg.goal === "体力向上") {
    res.trends = names
      .filter((n) => catalog[n])
      .map((n) => repsTrend(n, sessions, end))
      .filter((t): t is Trend => !!t);
    res.summary = "有酸素運動 " + cardio + "分／目安" + cfg.cardioWeekTarget + "分";
    cardioNote();
    res.notes.push("筋肉の持久力は、同じ重さでできる回数で見ます" + mark("指針", [8]));
    if (spw < 2) res.notes.push("最近4週は週" + spw + "回。週2回以上が目安です" + mark("指針", [20, 23]));
    return res;
  }

  if (cfg.goal === "筋力向上") {
    const up = trends.filter((t) => t.label === "伸びている").length;
    const down = trends.filter((t) => t.label === "下がっている").length;
    res.summary = trends.every((t) => t.label === "記録不足") ? "記録不足（判定まで続けて記録してください）" : "伸びている種目 " + up + "・下がっている種目 " + down;
    res.notes.push("筋力は、推定1RM（記録から計算した「1回だけ上げられる重さ」の目安）と、同じ重さでできた回数で見ます" + mark("指針", [8, 23]));
  } else if (cfg.goal === "筋肥大") {
    const lacking = GROUPS.filter((g) => ws[g] < cfg.weeklySetsTarget);
    const okFreq = spw >= 2;
    res.summary = lacking.length === 0 && okFreq ? "刺激は足りている" : "刺激が足りない";
    if (lacking.length)
      res.notes.push("1週間のセット数が目安の" + cfg.weeklySetsTarget + "に届いていない部位：" + lacking.map((g) => GROUP_LABEL[g]).join("、") + mark("指針", [23]));
    if (!okFreq) res.notes.push("最近4週は週" + spw + "回。週2回以上が目安です" + mark("指針", [20, 23]));
    res.notes.push("筋肉の大きさは測れないので、セット数と続け方で見る。推定1RMの低下は筋肥大の評価に使わない[9][12][24]");
    res.notes.push("週の総負荷量 " + vol + "kg は参考値（筋肥大の物差しとしてはセット数の方が調べられている）[12][24]");
  } else {
    res.summary = spw >= 2 ? "週2回以上できている" : "週2回に届いていない";
    res.notes.push("最近4週は週" + spw + "回。週2回以上が目安です" + mark("指針", [20, 23]));
  }
  return res;
}
