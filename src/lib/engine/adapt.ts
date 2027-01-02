// その日の体の状態に合わせたメニュー調整（要件定義書 v1.5 第10章）。v1.8 の gas/Adapt.gs を移したもの（フェーズ3 手順3-1、計算は変えていない）。
// 1. 体の状態（前日チェック・週の量・直近の判定）から、疲れの度合いと原因を出す
// 2. 原因ごとに対応を変える（睡眠→余裕を残す／全身の疲れ→量を減らす／筋肉痛→その筋群だけ減らす／
//    回復の目安前→その筋群を休ませる／重なりやすい組→後の種目を軽く・外す）
// 3. 外して足りなくなったら、回復の目安を過ぎた筋群の種目で補う
// 4. 記録の傾向（停滞・疲れやすい種目・休養の効果）を、何回か続いたときだけ反映する
// 変える理由がなければ、目的のメニューと重量のルール（4.6）のまま。
import { GOAL_PREFIX, GROUPS, GROUP_LABEL, HOUR, mark, menuFor, type GoalParams, type Group, type Range } from "./config.ts";
import { weeklySets } from "./evaluate.ts";
import {
  exerciseSide,
  fractionalSets,
  mainGroups,
  topWeight,
  type Catalog,
  type Cond,
  type ExerciseRecord,
  type GroupWeights,
  type Session,
} from "./model.ts";
import type { Replay } from "./personalize.ts";
import { firstTimeExercise, proposeExercise, rirText, roundToStep, type HistoryEntry, type Item } from "./progression.ts";
import { canPropose, chooseMenu, type MenuChoice } from "./proposal.ts";
import { round1, type GroupRecovery } from "./recovery.ts";
import type { Settings } from "./settings.ts";

export const READY_LABELS = ["通常", "やや疲れ", "強い疲れ", "休養をすすめる"];

export type Readiness = {
  score: number;
  level: number;
  label: string;
  causes: { sleep: number; fatigue: number; sore: Group[]; soreness: number | null; volume: Group[]; decline: string[] };
  reasons: string[];
  hasCheck: boolean;
  weekly: GroupWeights;
};

// 提案の計算で持ち回る材料（v1.8 の ctx と同じ中身）
export type BaseContext = {
  cfg: Settings;
  catalog: Catalog;
  sessions: Session[];
  rp: Replay;
  goalP: GoalParams;
  last: Session;
  side: string | null;
  check: Cond | null;
  now: Date;
  fit?: FitMenu; // 使える時間に収める計算（v2.0 手順3-5-②）。なければ v1.8 と同じ
};
export type PlanContext = BaseContext & { ready: Readiness };

export type Removed = { name: string; why: string };
export type Change = { what: string; why: string };
export type Cardio = { text: string; minutes: number; reason: string };
export type Plan = { items: Item[]; removed: Removed[]; changes: Change[]; focus: string[]; cardio: Cardio | null; time?: FitTime };
// 使える時間に収める計算の、渡すものと返すもの（中身は menu/fit.ts）
export type FitInput = { ctx: PlanContext; items: Item[]; cardio: Cardio | null; minutes: number; sel: MenuChoice };
export type FitTime = { limit: number; dropped: string[]; reduced: string[]; cardioFrom: number | null; over: boolean };
export type FitResult = { items: Item[]; removed: Removed[]; cardio: Cardio | null; time: FitTime };
export type FitMenu = (input: FitInput) => FitResult;
type Adjust = { light: boolean; setDelta: number; rirPlus: number; hold: boolean; min: boolean; added: boolean; notes: string[] };

/** 体の状態。ctx: {cfg, catalog, sessions, rp, check, last, now} */
export function assessReadiness(ctx: BaseContext): Readiness {
  const cfg = ctx.cfg,
    c = ctx.check;
  let score = 0;
  const causes: Readiness["causes"] = { sleep: 0, fatigue: 0, sore: [], soreness: null, volume: [], decline: [] };
  const reasons: string[] = [];
  if (c) {
    if (c.sleep !== null && c.sleep < cfg.sleepSevere) {
      score += 2;
      causes.sleep = 2;
      reasons.push("睡眠" + c.sleep + "時間で、かなり短い（+2点）。寝不足だと力が出にくい。" + mark("論文", [4, 30]));
    } else if (c.sleep !== null && c.sleep < cfg.sleepMin) {
      score += 1;
      causes.sleep = 1;
      reasons.push("睡眠" + c.sleep + "時間で、少し短い（+1点）。" + mark("論文", [4, 30]));
    }
    if (c.fatigue !== null && c.fatigue >= 5) {
      score += 2;
      causes.fatigue = 2;
      reasons.push("疲労感" + c.fatigue + "で、とても疲れている（+2点）。" + mark("論文", [21]));
    } else if (c.fatigue !== null && c.fatigue >= cfg.fatigueThreshold) {
      score += 1;
      causes.fatigue = 1;
      reasons.push("疲労感" + c.fatigue + "で、疲れている（+1点）。" + mark("論文", [21]));
    }
    if (c.soreness !== null && c.soreness >= cfg.sorenessThreshold) {
      score += 1;
      causes.soreness = c.soreness;
      // 筋肉痛は1つの数字なので、前回鍛えた筋群の筋肉痛とみなす
      causes.sore = GROUPS.filter((g) => fractionalSets(ctx.last, ctx.catalog)[g] > 0);
      reasons.push(
        "筋肉痛" +
          c.soreness +
          "（+1点）。前回鍛えた" +
          causes.sore.map((g) => GROUP_LABEL[g]).join("・") +
          "の筋肉痛とみなします。筋肉痛の強さは筋肉の傷の大きさとは一致しないので、小さめに扱います。" +
          mark("仮定", [31]),
      );
    }
  }
  const ws = weeklySets(ctx.sessions, ctx.catalog, ctx.now);
  GROUPS.forEach((g) => {
    if (ws[g] >= cfg.weeklySetsMax) causes.volume.push(g);
  });
  Object.keys(ctx.rp.exState).forEach((n) => {
    if (ctx.rp.exState[n].drop > 0) causes.decline.push(n);
  });
  const level = score >= cfg.readyRest ? 3 : score >= cfg.readyStrong ? 2 : score >= cfg.readyMild ? 1 : 0;
  if (!c) reasons.push("前日チェックがまだないので、記録だけで判断しました（前日チェックをすると、その日の体調に合わせてメニューを直します）");
  else if (!reasons.length) reasons.push("前日チェックでは、疲れの合図は見つかりませんでした");
  return { score: score, level: level, label: READY_LABELS[level], causes: causes, reasons: reasons, hasCheck: !!c, weekly: ws };
}

/**
 * 1つの候補日時 T のためのメニューを作る。
 * blocked: 回復の目安（推定）より前なので休ませる筋群（部分メニューのとき）
 * minutes: 使える時間（分）。fit があるときだけ使う
 */
export function buildPlan(ctx: PlanContext, T: Date, blocked: Group[], minutes?: number): Plan {
  const cfg = ctx.cfg,
    catalog = ctx.catalog,
    R = ctx.ready,
    lv = R.level;
  const removed: Removed[] = [];
  const adj: Record<string, Adjust> = {};
  const A = (n: string) => adj[n] || (adj[n] = { light: false, setDelta: 0, rirPlus: 0, hold: false, min: false, added: false, notes: [] });
  const mainsHit = (n: string, groups: Group[]) => mainGroups(catalog[n]).filter((g) => groups.indexOf(g) >= 0);
  const labels = (gs: Group[]) => gs.map((g) => GROUP_LABEL[g]).join("・");
  const sel = chooseMenu(ctx, T);
  let names = sel.names.slice();

  // 1. 回復の目安（推定）より前の筋群を主に使う種目は外す
  if (blocked.length) {
    names = names.filter((n) => {
      const hit = mainsHit(n, blocked);
      if (hit.length) removed.push({ name: n, why: labels(hit) + "はまだ回復の途中（推定）なので、今回は休ませます。" + mark("仮定", [1, 6, 17]) });
      return !hit.length;
    });
  }

  // 2. 筋肉痛：強い疲れと重なり筋肉痛5なら外す。それ以外はその筋群だけ1セット減らす
  const c = ctx.check;
  const soreBlock = (R.causes.soreness ?? 0) >= 5 && lv >= 2 ? R.causes.sore : [];
  names = names.filter((n) => {
    const hit = mainsHit(n, soreBlock);
    if (hit.length)
      removed.push({ name: n, why: "筋肉痛が強く（" + R.causes.soreness + "）、疲れもたまっているので、" + labels(hit) + "の種目は今回お休みします。" + mark("仮定", [31]) });
    return !hit.length;
  });
  if (R.causes.sore.length && lv <= 1) {
    names.forEach((n) => {
      const hit = mainsHit(n, R.causes.sore);
      if (!hit.length) return;
      A(n).setDelta -= 1;
      A(n).notes.push("筋肉痛" + R.causes.soreness + "（前回鍛えた" + labels(hit) + "）があるので、この種目は1セット減らします。" + mark("仮定", [31]));
    });
  }

  // 疲れが強い日は、初めての種目を始めない
  const hasHist = (n: string) => exerciseHistory(ctx.sessions, n).length > 0;
  if (lv >= 2) {
    names = names.filter((n) => {
      if (hasHist(n)) return true;
      removed.push({ name: n, why: "初めての種目は、元気な日に始めましょう。" + mark("仮定") });
      return false;
    });
  }

  // 3. 同じ日に重なると疲れやすい組：やや疲れ→後の種目を軽め、強い疲れ以上→後の種目を外す
  heavyPairs(cfg).forEach((pair) => {
    const idx = pair.map((n) => names.indexOf(n));
    if (idx[0] < 0 || idx[1] < 0) return;
    const first = names[Math.min(idx[0], idx[1])],
      second = names[Math.max(idx[0], idx[1])];
    if (lv >= 2) {
      names = names.filter((n) => n !== second);
      removed.push({ name: second, why: first + "と" + second + "は、同じ日にやると疲れが重なりやすい。疲れが強い今日は" + first + "だけにします。" + mark("仮定") });
    } else if (lv === 1) {
      A(second).light = true;
      A(second).notes.push(first + "と同じ日にやると疲れが重なりやすいので、少し疲れている今日は" + second + "を軽めにします。" + mark("仮定"));
    }
  });

  // 4. 疲れやすい種目（個人の傾向）：重い日を1回おきにする
  names.forEach((n) => {
    const pr = proneInfo(n, ctx);
    if (!pr.prone || A(n).light) return;
    const rec = exerciseHistory(ctx.sessions, n);
    if (!rec.length || isLightRecord(rec, rec.length - 1, cfg, ctx.goalP)) return;
    A(n).light = true;
    A(n).notes.push(
      "この種目は最近" + pr.judged + "回のうち" + pr.drops + "回、調子が落ちていました。前回しっかりやったので、今回は軽めにします（重い日と軽い日を交互に）。" + mark("仮定", [33]),
    );
  });

  // 5. 原因ごとの対応
  if (lv <= 1 && R.causes.fatigue >= 1) {
    names.forEach((n) => {
      A(n).setDelta -= 1;
      A(n).notes.push("疲労感" + (c as Cond).fatigue + "なので、セット数を1つ減らします。" + mark("論文", [21]));
    });
  }
  if (lv <= 1 && R.causes.sleep >= 1) {
    names.forEach((n) => {
      A(n).rirPlus = 1;
      A(n).notes.push("睡眠" + (c as Cond).sleep + "時間で寝不足ぎみなので、いつもより1回早めに止めます。" + mark("論文", [4, 30]));
    });
  }
  if (lv >= 2) {
    names.forEach((n) => {
      A(n).min = true;
      A(n).rirPlus = 1;
      A(n).hold = true;
      A(n).notes.push("体の状態が「" + R.label + "」なので、セット数は少なめ・いつもより1回早めに止め、重さは増やしません。" + mark("仮定"));
    });
  }
  if (lv === 3)
    names.forEach((n) => {
      A(n).light = true;
    });
  names.forEach((n) => {
    const hit = mainsHit(n, R.causes.volume);
    if (!hit.length) return;
    A(n).setDelta -= 1;
    A(n).notes.push(
      "この1週間で" + labels(hit) + "のセット数が" + round1(R.weekly[hit[0]]) + "と多め（" + cfg.weeklySetsMax + "以上）なので、1セット減らします。やりすぎても効果は伸びにくいため。" + mark("論文", [24]),
    );
  });
  R.causes.decline.forEach((n) => {
    if (names.indexOf(n) < 0) return;
    A(n).hold = true;
    A(n).notes.push("前回は調子が落ちていました。1回だけなら偶然かもしれないので大きくは変えず、重さは増やしません。" + mark("仮定", [33, 34]));
  });

  // 6. 外して足りなくなったら、回復の目安を過ぎた筋群の種目で補う
  if (removed.length && names.length < cfg.minExercises) {
    const blockedG = blocked.concat(soreBlock);
    const pool: string[] = [];
    [cfg.goal].concat(Object.keys(GOAL_PREFIX)).forEach((g) => {
      ["A", "B"].forEach((l) => {
        menuFor(cfg, g, l).forEach((n) => {
          if (pool.indexOf(n) < 0) pool.push(n);
        });
      });
    });
    Object.keys(catalog).forEach((n) => {
      if (pool.indexOf(n) < 0) pool.push(n);
    });
    pool.forEach((n) => {
      if (names.length >= cfg.minExercises || !canPropose(catalog[n]) || names.indexOf(n) >= 0) return;
      if (removed.some((r) => r.name === n)) return;
      if (ctx.side && exerciseSide(catalog[n]) !== ctx.side) return;
      if (mainsHit(n, blockedG).length) return;
      if (lv >= 2 && (!hasHist(n) || heavyPairs(cfg).some((p) => p.indexOf(n) >= 0))) return;
      names.push(n);
      A(n).added = true;
      A(n).notes.push("休ませた種目の代わりに、もう回復している（推定）" + labels(mainGroups(catalog[n])) + "の種目を入れました。" + mark("仮定"));
      if (lv >= 2) {
        A(n).min = true;
        A(n).rirPlus = 1;
        A(n).hold = true;
      }
      if (lv === 3) A(n).light = true;
    });
  }

  let items = names.map((n) => makeItem(ctx, n, T, A(n)));
  let cardio = planCardio(ctx);
  const fitted = ctx.fit ? ctx.fit({ ctx: ctx, items: items, cardio: cardio, minutes: minutes ?? cfg.durationMin, sel: sel }) : null;
  if (fitted) {
    items = fitted.items;
    cardio = fitted.cardio;
    removed.push(...fitted.removed);
  }
  const plan: Plan = { items: items, removed: removed, changes: planChanges(ctx, items, removed, sel), focus: planFocus(ctx, items, blocked, sel), cardio: cardio };
  return fitted ? { ...plan, time: fitted.time } : plan;
}

/**
 * ジムの最後の有酸素運動（v1.7、12.3）。やせたい・体力をつけたいのときだけ。
 * やや疲れ → 下限の分数、強い疲れ → 10分、休養をすすめる → やらない。回復時間の計算には使わない[5]
 * 戻り値 {text, minutes（記録画面に最初に入れる分数）, reason} か null
 */
export function planCardio(ctx: PlanContext): Cardio | null {
  const r: Range | null = ctx.goalP.cardio;
  if (!r) return null;
  const lv = ctx.ready.level;
  const how = "（バイク・早歩きなど。会話はできるけれど、歌うのはきついくらいの強さ）";
  const why =
    ctx.cfg.goal === "ダイエット"
      ? "体を動かす量を増やすため。ジムの外で歩いた分も合わせて、1週間で" + ctx.cfg.cardioWeekTarget + "分以上が目安です。" + mark("指針", [20, 35])
      : "全身の持久力（長く動ける力）をつけるため。1週間で" + ctx.cfg.cardioWeekTarget + "分以上が目安です。" + mark("指針", [20]);
  if (lv === 3) return { text: "今日はやらない", minutes: 0, reason: "体の状態が「休養をすすめる」なので、有酸素運動もお休みします。" + mark("仮定") };
  if (lv === 2) return { text: "10分" + how, minutes: 10, reason: "かなり疲れている（推定）ので、10分だけ軽めに。" + mark("仮定") };
  if (lv === 1 || r.min === r.max)
    return { text: r.min + "分" + how, minutes: r.min, reason: (lv === 1 ? "少し疲れが残っている（推定）ので、短いほうの" + r.min + "分に。" + mark("仮定") + " " : "") + why };
  return { text: r.min + "〜" + r.max + "分" + how, minutes: r.min, reason: why };
}

/** 1種目の提案（4.6の重量ルール＋その日の調整） */
export function makeItem(ctx: PlanContext, name: string, T: Date, a: Adjust): Item {
  const cfg = ctx.cfg,
    goalP = ctx.goalP,
    def = ctx.catalog[name],
    rp = ctx.rp;
  // 自重で作ってあとから重りありに直した種目は、重さ0の記録をもとにしない
  const all = exerciseHistory(ctx.sessions, name).filter((r) => def.bw || topWeight(r.ex) > 0);
  let it: Item;
  if (!all.length) {
    it = firstTimeExercise(def, goalP);
    if (a.rirPlus) it.rirText = rirText(goalP, a.rirPlus);
  } else {
    // 前回が「軽めの日」なら、その前の記録をもとにする（軽い重さから増やし始めないため）
    let hist = all,
      lightNote = "";
    if (isLightRecord(all, all.length - 1, cfg, goalP)) {
      hist = all.slice(0, -1);
      lightNote = "前回は軽めの日だったので、その前の記録をもとに決めています。" + mark("仮定");
    }
    const st: Partial<Replay["exState"][string]> = rp.exState[name] || {};
    const mains = mainGroups(def);
    let setDelta = a.setDelta,
      setNote = "";
    const reduceG = mains.filter((g) => rp.pendingReduce[g]);
    if (reduceG.length) {
      setDelta -= 1;
      setNote = GROUP_LABEL[reduceG[0]] + "は休む時間を最大まで延ばしても調子が落ち続けたので、量を1セット減らします。" + mark("仮定");
    } else if (
      cfg.goal === "筋肥大" &&
      ctx.ready.level === 0 &&
      !((st.drop ?? 0) > 0) &&
      a.setDelta === 0 &&
      mains.some((g) => ctx.ready.weekly[g] < cfg.weeklySetsTarget)
    ) {
      setDelta += 1;
      setNote = "この1週間のセット数が目安の" + cfg.weeklySetsTarget + "に届いていないので、1セット増やします。" + mark("指針", [23]);
    }
    const pi = proposeExercise(def, hist, cfg, goalP, { plannedDate: T, gapFrom: all[all.length - 1].time, check: ctx.check, strict: !!st.strict, setDelta: setDelta });
    const L = hist[hist.length - 1];
    const lastW = topWeight(L.ex);
    const step = def.step || cfg.plateStep;
    if (lightNote) a.notes.unshift(lightNote);
    if (pi.sets !== L.ex.sets.length)
      pi.setNote =
        setNote || (a.setDelta ? "その日の体の状態に合わせて変えました（下の「調整」）" : "目的のセット数（" + goalP.sets.min + "〜" + goalP.sets.max + "セット）に合わせました");
    pi.strict = !!st.strict;

    // 停滞（伸びない回が続いた）：体の状態が通常で、重さを据え置くルールのときだけ見直す
    const stall = stallCount(hist);
    pi.stall = stall;
    if (ctx.ready.level === 0 && stall >= cfg.stallSessions && [4, 7, 9].indexOf(pi.rule) >= 0 && !a.light && !a.hold) {
      const head = "同じ重さで" + stall + "回続けて伸びていません（停滞）。";
      if (cfg.goal === "筋肥大" && pi.sets < goalP.sets.max && mains.every((g) => ctx.ready.weekly[g] < cfg.weeklySetsMax)) {
        pi.sets += 1;
        a.notes.push(head + "1セット増やして、刺激を増やします。" + mark("論文", [24]));
      } else if ((cfg.goal === "筋肥大" || cfg.goal === "筋力向上") && !def.bw) {
        pi.weight = Math.max(step, roundToStep(lastW * (1 - cfg.deloadPct / 100), step));
        a.notes.push(head + "重さを" + cfg.deloadPct + "%下げて、もう一度少しずつ上げ直します。" + mark("指針", [8]));
      } else {
        // 運動不足の解消・やせたい・体力をつけたいでは、重さを下げ直さない
        a.notes.push(head + (def.bw ? "回数の目標は前回+1のまま。" : "") + "この目的では、続けられていることが一番の成果です。" + mark("指針", [20]));
      }
    } else if (stall === 0 && hist.length >= 2) {
      pi.trend = "伸びている";
    }

    // 重さを増やさない
    if (a.hold && pi.rule !== 0) {
      if (!def.bw && pi.weight > lastW) pi.weight = lastW;
      if (def.bw && [5, 6, 8].indexOf(pi.rule) >= 0) pi.repsText = goalP.reps.min + "〜" + goalP.reps.max + "回";
    }
    // 軽めの日
    if (a.light) {
      if (!def.bw) {
        const base = pi.rule === 0 ? pi.weight : Math.min(pi.weight, lastW);
        pi.weight = Math.max(step, round1(Math.floor((base * (1 - cfg.lightPct / 100)) / step) * step));
      } else {
        pi.repsText = goalP.reps.min + "〜" + goalP.reps.max + "回";
      }
      pi.sets = goalP.sets.min;
      a.notes.push("軽めの日：重さを" + cfg.lightPct + "%下げ、セット数も少なめにします。この日の結果は自動の調整に使いません。" + mark("仮定"));
    }
    if (a.min) pi.sets = goalP.sets.min;
    if (a.rirPlus) pi.rirText = rirText(goalP, a.rirPlus);
    it = pi;
  }
  if (a.min || a.light) it.sets = goalP.sets.min;
  it.adjust = a.notes;
  it.rirPlus = a.rirPlus;
  it.light = a.light;
  it.added = a.added;
  return it;
}

/** その種目の記録（古い順）。各要素 {time, ex} */
export function exerciseHistory(sessions: Session[], name: string): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  sessions.forEach((s) => {
    s.exercises.forEach((ex) => {
      if (ex.name === name) out.push({ time: s.time, ex: ex });
    });
  });
  return out;
}

/**
 * i番目の記録が「軽めの日」か：1つ前より lightPct% 以上軽く、1つ前も軽めの日ではなく、
 * 2回続けて下限を割ったあとの下げ（4.6のルール3）でもないもの
 */
export function isLightRecord(hist: HistoryEntry[], i: number, cfg: Settings, goalP: GoalParams): boolean {
  if (i < 1) return false;
  const w = topWeight(hist[i].ex),
    pw = topWeight(hist[i - 1].ex);
  if (!(pw > 0) || w > pw * (1 - cfg.lightPct / 100) + 1e-9) return false;
  if (isLightRecord(hist, i - 1, cfg, goalP)) return false;
  const below = (ex: ExerciseRecord) => ex.sets.some((s) => s.reps < goalP.reps.min);
  if (i >= 2 && below(hist[i - 1].ex) && below(hist[i - 2].ex)) return false;
  return true;
}

/**
 * 停滞：最後から数えて、同じ重さで1セットあたりの回数が増えなかった回の連続。
 * 重さを上げた・下げた回、または回数が増えた回で数え直す。
 */
export function stallCount(hist: HistoryEntry[]): number {
  let n = 0;
  for (let i = hist.length - 1; i >= 1; i--) {
    const a = hist[i].ex,
      b = hist[i - 1].ex;
    if (topWeight(a) !== topWeight(b)) break;
    const avg = (ex: ExerciseRecord) => ex.sets.reduce((s, x) => s + x.reps, 0) / Math.max(1, ex.sets.length);
    if (avg(a) > avg(b)) break;
    n++;
  }
  return n;
}

/** 疲れやすい種目か：直近の判定（低下／変化なし／向上）のうち「低下」が多い */
export function proneInfo(name: string, ctx: BaseContext): { prone: boolean; drops: number; judged: number } {
  const labels: string[] = [];
  ctx.sessions.forEach((s) => {
    const j = ctx.rp.judgments[s.id + "|" + name];
    if (j === "低下" || j === "変化なし" || j === "向上") labels.push(j);
  });
  const recent = labels.slice(-ctx.cfg.proneWindow);
  const drops = recent.filter((j) => j === "低下").length;
  return { prone: drops >= ctx.cfg.proneDrops, drops: drops, judged: recent.length };
}

/**
 * 休養の効果（個人の傾向）：筋群ごとに、前回から「回復の基本時間＋24時間」以上空けた回と、
 * それより短い回で、推定1RMの変化（%）を比べる。両方に restEffectMin 回以上あり、
 * 長く空けた回の方が「2回分」以上よければ、長めに空けるのが合っているとみなす。
 */
export function restEffect(ctx: BaseContext): Partial<Record<Group, { diff: number; long: number; short: number }>> {
  const cfg = ctx.cfg,
    out: Partial<Record<Group, { diff: number; long: number; short: number }>> = {};
  const buckets = {} as Record<Group, { long: number[]; short: number[] }>;
  GROUPS.forEach((g) => {
    buckets[g] = { long: [], short: [] };
  });
  Object.keys(ctx.rp.exState).forEach((name) => {
    const def = ctx.catalog[name];
    if (!def || def.bw) return;
    const u = ctx.rp.exState[name].usable;
    for (let i = 1; i < u.length; i++) {
      const d = ((u[i].value - u[i - 1].value) / u[i - 1].value) * 100;
      const gapH = (u[i].time.getTime() - u[i - 1].time.getTime()) / HOUR;
      mainGroups(def).forEach((g) => {
        (gapH >= ctx.rp.base[g] + 24 ? buckets[g].long : buckets[g].short).push(d);
      });
    }
  });
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  const thr = (cfg.judgeReps / 30) * 100;
  GROUPS.forEach((g) => {
    const b = buckets[g];
    if (b.long.length < cfg.restEffectMin || b.short.length < cfg.restEffectMin) return;
    const diff = mean(b.long) - mean(b.short);
    if (diff >= thr) out[g] = { diff: round1(diff), long: b.long.length, short: b.short.length };
  });
  return out;
}

/** 「A+B,C+D」→ [[A,B],[C,D]] */
export function heavyPairs(cfg: Settings): string[][] {
  return String(cfg.heavyPairs || "")
    .split(/[,、]/)
    .map((s) =>
      s
        .split("+")
        .map((x) => x.trim())
        .filter((x) => x),
    )
    .filter((p) => p.length === 2);
}

/** 前回からの変更点 */
export function planChanges(ctx: PlanContext, items: Item[], removed: Removed[], sel: MenuChoice): Change[] {
  const out: Change[] = [];
  const lastNames = ctx.last.exercises.map((e) => e.name);
  items.forEach((it) => {
    const hist = exerciseHistory(ctx.sessions, it.name);
    const notes = (it.adjust || []).slice();
    if (lastNames.indexOf(it.name) < 0) {
      const where = sel.why[it.name] || "今のメニューにある種目です";
      out.push({ what: "新しく入れる：" + it.name, why: it.added ? notes.join(" ") : where + (hist.length ? "" : "（初めて）") });
    }
    if (!hist.length) return;
    const rec = hist[hist.length - 1].ex;
    const parts: string[] = [];
    if (!it.bw && it.weight !== null && it.weight !== topWeight(rec)) parts.push("重さ " + topWeight(rec) + "→" + it.weight + "kg");
    if (it.sets !== rec.sets.length) parts.push("セット " + rec.sets.length + "→" + it.sets);
    if (it.rirPlus) parts.push("いつもより" + it.rirPlus + "回早めに止める");
    if (parts.length) out.push({ what: it.name + "：" + parts.join("、"), why: notes.length ? notes.join(" ") : it.reason });
  });
  lastNames.forEach((n) => {
    if (items.some((it) => it.name === n)) return;
    const r = removed.filter((x) => x.name === n)[0];
    const why = r ? r.why : sel.dropped[n] || "今のメニューに入っていない種目です";
    out.push({ what: "外した：" + n, why: why });
  });
  removed.forEach((r) => {
    if (lastNames.indexOf(r.name) < 0) out.push({ what: "今回はやらない：" + r.name, why: r.why });
  });
  if (!out.length) out.push({ what: "前回と同じ", why: "変える理由がないので、前回と同じメニューを続けます" });
  return out;
}

/** 今回のトレーニングで重視すること */
export function planFocus(ctx: PlanContext, items: Item[], blocked: Group[], sel: MenuChoice): string[] {
  const lv = ctx.ready.level,
    goal = ctx.cfg.goal,
    gp = ctx.goalP;
  const out: string[] = [];
  if (lv === 3) out.push("今日は休養（お休み）がおすすめです。行くなら軽めにして、痛みや不調があればすぐやめましょう");
  else if (lv === 2) out.push("かなり疲れている（推定）ので、軽く体を動かして調子を整える日。限界まで追い込まない");
  else if (lv === 1) out.push("少し疲れが残っている（推定）ので、量を少し減らし、フォームを丁寧に");
  else if (goal === "筋肥大") out.push("最後のセットは「あと" + gp.rir.min + "〜" + gp.rir.max + "回できる」ところで止める。回数かセットを少しずつ増やしていく " + mark("指針", [23]));
  else if (goal === "筋力向上") out.push("最初の種目に集中して、良いフォームで重さを扱う。休憩は" + gp.rest.min + "〜" + gp.rest.max + "分しっかりとる " + mark("指針", [8]));
  else if (goal === "ダイエット") out.push("全身の大きい筋肉をしっかり動かし、休憩は短めに（" + gp.rest.min + "〜" + gp.rest.max + "分）。最後に有酸素運動 " + mark("指針", [20, 35]));
  else if (goal === "体力向上") out.push("軽めの重さで回数を多く。休憩は短く（" + gp.rest.min + "〜" + gp.rest.max + "分）して、最後に有酸素運動 " + mark("指針", [8, 20]));
  else out.push("全身をまんべんなく、余裕を残して続ける " + mark("指針", [20]));
  if (blocked.length) out.push(blocked.map((g) => GROUP_LABEL[g]).join("・") + "はまだ回復の途中（推定）なので休ませ、ほかの部位を中心に");
  // 種目を候補から選んだとき（v1.8）：1週間で足りない部位
  if (sel.choice && lv <= 1) {
    const need = sel.need as Record<string, number>;
    const short = Object.keys(need)
      .filter((g) => need[g] > 0 && blocked.indexOf(g as Group) < 0)
      .sort((a, b) => need[b] - need[a]);
    if (short.length) out.push("この1週間で足りない" + short.map((g) => GROUP_LABEL[g as Group]).join("・") + "を優先して種目を選びました");
  }
  const stalls = items.filter((it) => it.stall !== undefined && it.stall >= ctx.cfg.stallSessions && ctx.ready.level === 0);
  if (stalls.length) out.push(stalls.map((it) => it.name).join("・") + "は伸び悩んでいるので、やり方を少し変えて試す");
  const ups = items.filter((it) => it.trend === "伸びている" && !it.light);
  if (ups.length && lv === 0) out.push(ups.map((it) => it.name).join("・") + "は順調に伸びているので、今のやり方を続ける");
  return out;
}

/**
 * 部分メニューの候補：一部の筋群だけ回復の目安が partialGapHours 以上遅いとき、
 * ほかの筋群の目安がそろう時刻と、休ませる筋群
 */
export function partialWindow(recList: GroupRecovery[], cfg: Settings): { start: Date; slow: Group[] } | null {
  if (recList.length < 2) return null;
  const minEnd = Math.min(...recList.map((r) => r.end.getTime()));
  const slow = recList.filter((r) => r.end.getTime() - minEnd >= cfg.partialGapHours * HOUR);
  if (!slow.length || slow.length === recList.length) return null;
  const fast = recList.filter((r) => slow.indexOf(r) < 0);
  return { start: new Date(Math.max(...fast.map((r) => r.end.getTime()))), slow: slow.map((r) => r.group) };
}
