// 次回の提案をまとめる（回復 → 候補日時 → メニュー → 理由 → メモ）。v1.8 の gas/Proposal.gs を移したもの（フェーズ3 手順3-1、計算は変えていない）。
import { assessReadiness, buildPlan, partialWindow, restEffect, type BaseContext, type Cardio, type Change, type FitMenu, type FitTime, type PlanContext, type Plan, type Readiness } from "./adapt.ts";
import { findCandidates, type CalendarEvent, type FindSlots } from "./calendar-logic.ts";
import { GOAL_SCREEN, GROUPS, GROUP_LABEL, GROUP_SIDE, HOUR, goalParams, mark, menuFor, settingMark, type Group } from "./config.ts";
import { weeklySets } from "./evaluate.ts";
import { addDays, exerciseSide, mainGroups, sessionSide, startOfDay, type Catalog, type Cond, type ExerciseDef, type Quote, type Session } from "./model.ts";
import { replay, stageOf, type Replay } from "./personalize.ts";
import { weightText, type Item } from "./progression.ts";
import { round1, type GroupRecovery } from "./recovery.ts";
import type { Settings } from "./settings.ts";

export type ProposalData = { sessions: Session[]; conds: Cond[]; catalog: Catalog; cfg: Settings; quotes?: Quote[]; timeZone?: string; fit?: FitMenu; find?: FindSlots }; // fit・find：v2.0 で差しかえる計算（手順3-5-②）。なければ v1.8 と同じ
export type Candidate = { start: Date; end: Date; kind: "full" | "partial"; blocked: Group[]; plan?: Plan; short?: boolean };
export type RecoveryView = {
  group: Group;
  label: string;
  hours: number;
  base: number;
  end: Date;
  reasons: string[];
  stage: string;
  records: number;
  text: string;
};
export type Proposal = {
  empty: false;
  createdAt: Date;
  title: string;
  goal: string;
  goalLabel: string;
  cardio: Cardio | null;
  side: string;
  earliest: Date;
  candidates: Candidate[];
  recommended: number;
  chosenIndex: number;
  kind: "full" | "partial";
  items: Item[];
  changes: Change[];
  focus: string[];
  ready: Readiness;
  restEffect: ReturnType<typeof restEffect>;
  recovery: RecoveryView[];
  notes: string[];
  check: Cond | null;
  personal: { group: Group; label: string; base: number; pendingReduce: boolean }[];
  rp: Replay;
  time?: FitTime;
};
export type EmptyProposal = { empty: true; message: string; rp: Replay };
export type MenuChoice = {
  names: string[];
  why: Record<string, string>;
  dropped: Record<string, string>;
  choice: boolean;
  need?: Record<string, number>;
  target?: { sets: number; mark: string };
};

/**
 * data: {sessions, conds, catalog, cfg, quotes}
 * events: カレンダーの予定（findCandidates の形）。null ならカレンダーを見ない。
 * chosenStart: 登録するときに選んだ候補の開始時刻（省略なら1つ目の候補）
 */
export function buildProposal(data: ProposalData, now: Date, events: CalendarEvent[] | null, chosenStart?: Date | null): Proposal | EmptyProposal {
  const cfg = data.cfg,
    catalog = data.catalog,
    sessions = data.sessions,
    tz = data.timeZone,
    find = data.find ?? findCandidates;
  const goalP = goalParams(cfg);
  const rp = replay(sessions, cfg, catalog, goalP);
  if (!sessions.length) {
    return { empty: true, message: "まだ記録がありません。ジムのあとに「記録」から保存すると、次のジムの提案が出ます。", rp: rp };
  }
  const last = sessions[sessions.length - 1];

  // どの筋群の回復を見るか（4.4）
  let side: string | null = null,
    groups: Group[];
  if (cfg.split === "上下交互") {
    side = sessionSide(last, catalog) === "上半身" ? "下半身" : "上半身";
    groups = GROUPS.filter((g) => GROUP_SIDE[g] === side);
  } else {
    groups = GROUPS.filter((g) => rp.recovery[g] && (rp.recovery[g] as GroupRecovery).fromSession === last.id);
  }
  let earliest = new Date(now.getTime());
  const recList: GroupRecovery[] = [];
  groups.forEach((g) => {
    const r = rp.recovery[g];
    if (!r) return;
    recList.push(r);
    if (r.end > earliest) earliest = new Date(r.end.getTime());
  });

  // 前日チェック（最後のジムより後のもの）
  const checks = data.conds.filter((c) => c.type === "前日" && c.time > last.time);
  const check = checks.length ? checks[checks.length - 1] : null;
  const base: BaseContext = { cfg: cfg, catalog: catalog, sessions: sessions, rp: rp, goalP: goalP, last: last, side: side, check: check, now: now, fit: data.fit };
  const ctx: PlanContext = { ...base, ready: assessReadiness(base) };
  const notes: string[] = [];
  let floor = now;
  if (check && ((check.fatigue !== null && check.fatigue >= cfg.fatigueThreshold) || ctx.ready.level === 3)) {
    const next = addDays(startOfDay(check.time, tz), 1, tz);
    if (next > earliest) earliest = next;
    if (next > floor) floor = next;
    notes.push(
      (ctx.ready.level === 3 ? "体の状態が「休養をすすめる」なので" : "前日チェックで疲労感が" + check.fatigue + "と高いので") +
        "、日にちを翌日以降にずらしました。" +
        mark("論文", [21]),
    );
  }

  // 候補（6.2）。一部の筋群だけ回復が遅いときは、その筋群を休ませる早めの部分メニューも出す（v1.5）
  const candidates: Candidate[] = events
    ? find(earliest, events, cfg, now, tz).map((c) => ({ start: c.start, end: c.end, kind: "full" as const, blocked: [] as Group[], ...(c.short ? { short: true } : {}) }))
    : [];
  const pw = !side && cfg.partialMenu !== "いいえ" ? partialWindow(recList, cfg) : null;
  if (pw && events) {
    const one = find(new Date(Math.max(pw.start.getTime(), floor.getTime())), events, Object.assign({}, cfg, { candidateCount: 1 }), now, tz)[0];
    // 全身の候補より前の日のときだけ（同じ日なら全身でよい）
    if (one && one.start < earliest && (!candidates.length || startOfDay(one.start, tz) < startOfDay(candidates[0].start, tz))) {
      candidates.unshift({ start: one.start, end: one.end, kind: "partial", blocked: pw.slow });
    }
  }

  // おすすめ：休養の後に伸びる傾向（個人）がある筋群があれば、目安＋24時間より後の候補
  const fx = restEffect(ctx);
  let recommended = candidates.findIndex((c) => c.kind === "full" && !c.short);
  if (recommended < 0) recommended = candidates.map((c) => c.kind).indexOf("full");
  if (recommended < 0) recommended = candidates.length ? 0 : -1;
  const fxGroups = recList.filter((r) => fx[r.group]);
  if (fxGroups.length && candidates.length) {
    const after = Math.max(...fxGroups.map((r) => r.end.getTime() + 24 * HOUR));
    const k = candidates.map((c, i) => (c.kind === "full" && !c.short && c.start.getTime() >= after ? i : -1)).filter((i) => i >= 0)[0];
    if (k !== undefined) {
      recommended = k;
      notes.push(fxGroups.map((r) => GROUP_LABEL[r.group]).join("・") + "は、あなたの記録では長めに休んだ回のほうが調子がいいので、少し後の日時をおすすめにしました。" + mark("仮定", [33]));
    }
  }

  // 候補ごとにメニューを作る（その時刻の回復の推定と体の状態から）
  candidates.forEach((c) => {
    c.plan = buildPlan(ctx, c.start, c.blocked, Math.round((c.end.getTime() - c.start.getTime()) / 60000));
  });
  let idx = recommended;
  if (chosenStart) idx = candidates.map((c) => c.start.getTime()).indexOf(chosenStart.getTime());
  const chosen = idx >= 0 ? candidates[idx] : null;
  const plan = chosen ? (chosen.plan as Plan) : buildPlan(ctx, chosenStart || earliest, []);
  const items = plan.items;

  const recovery: RecoveryView[] = recList.map((r) => {
    const stage = stageForGroup(r.group, rp, catalog, cfg);
    return {
      group: r.group,
      label: GROUP_LABEL[r.group],
      hours: r.hours,
      base: r.base,
      end: r.end,
      reasons: r.reasons,
      stage: stage.stage,
      records: stage.records,
      text: GROUP_LABEL[r.group] + " 約" + r.hours + "時間（推定）",
    };
  });

  const title = "ジム（" + (side || "全身") + "）";
  const p: Proposal = {
    empty: false,
    createdAt: now,
    title: title,
    goal: cfg.goal,
    goalLabel: GOAL_SCREEN[cfg.goal] || cfg.goal,
    cardio: plan.cardio || null,
    side: side || "全身",
    earliest: earliest,
    candidates: candidates,
    recommended: recommended,
    chosenIndex: idx,
    kind: chosen ? chosen.kind : "full",
    items: items,
    changes: plan.changes,
    focus: plan.focus,
    ready: ctx.ready,
    restEffect: fx,
    recovery: recovery,
    notes: notes,
    check: check,
    personal: GROUPS.map((g) => ({ group: g, label: GROUP_LABEL[g], base: rp.base[g], pendingReduce: !!rp.pendingReduce[g] })),
    rp: rp,
  };
  if (plan.time) p.time = plan.time;
  return p;
}

/**
 * 目的のメニューAの種目の名前（種目の一覧にあるものを、書いた順に）。
 * 上下交互なら side の種目だけ。メニューが空なら前回と同じ種目にする。
 */
export function menuNames(cfg: Settings, catalog: Catalog, side: string | null, last: Session | null): string[] {
  let names = menuList(cfg, catalog, side, "A");
  if (!names.length && last) names = last.exercises.map((e) => e.name).filter((n) => canPropose(catalog[n]));
  return names;
}

/** 提案に出してよい種目か（一覧にあり、propose: false の印がない） */
export function canPropose(def: ExerciseDef | undefined): boolean {
  return !!def && def.propose !== false;
}

/** メニュー A／B のうち、種目の一覧にあり、上下交互なら side に合う種目 */
export function menuList(cfg: Settings, catalog: Catalog, side: string | null, letter: string): string[] {
  return menuFor(cfg, cfg.goal, letter).filter((n) => canPropose(catalog[n]) && (!side || exerciseSide(catalog[n]) === side));
}

/** 部位ごとの1週間のセット数の目安。筋肥大は weeklySetsTarget【指針】[23]、ほかは「週の回数×セット数の下限」【指針】[20] */
export function weeklyGroupTarget(cfg: Settings, goalP: { sets: { min: number } }): { sets: number; mark: string } {
  if (cfg.goal === "筋肥大") return { sets: cfg.weeklySetsTarget, mark: settingMark("weeklySetsTarget") };
  return { sets: cfg.weeklyGroupDays * goalP.sets.min, mark: settingMark("weeklyGroupDays") };
}

/**
 * 次のジムの種目を選ぶ（v1.8）。これまでにやった内容を見て、目的に一番近づく種目を
 * メニューA・Bの候補から選ぶ（同じメニューのくり返しや、AとBの機械的な交互はしない）。
 * 1. 部位ごとに「次のジムの日までの1週間で、目安まであと何セット足りないか」を出す
 * 2. どの部位も1種目は入れる（足りない部位から）。全身の大きな筋群を週2回以上鍛えるため【指針】[20]
 * 3. 残りの枠は、足りないセットを一番多く埋める種目から
 * 4. 前回やった種目は、同じ部位の別の種目が候補にあればそちらを先にする（種目に変化をつける）【指針】[8]。
 *    AとBの両方に入れた種目は「毎回やる種目」として、最初に入れる（入れかえない）
 * 種目の数はメニューAと同じ。並びはそれぞれのメニューの中の順番（大きい種目を先に書いておく）。
 * 戻り値 {names, why: {種目: 入れた理由}, dropped: {前回の種目: 外した理由}, choice: 候補から選んだか}
 */
export function chooseMenu(ctx: BaseContext, T: Date): MenuChoice {
  const cfg = ctx.cfg,
    catalog = ctx.catalog,
    side = ctx.side;
  const A = menuList(cfg, catalog, side, "A"),
    B = menuList(cfg, catalog, side, "B");
  const pool = A.concat(B.filter((n) => A.indexOf(n) < 0));
  if (!pool.length) return { names: menuNames(cfg, catalog, side, ctx.last), why: {}, dropped: {}, choice: false };
  const count = Math.min(pool.length, A.length || pool.length);
  const groups = GROUPS.filter((g) => !side || GROUP_SIDE[g] === side);
  const target = weeklyGroupTarget(cfg, ctx.goalP);
  const done = weeklySets(ctx.sessions, catalog, T);
  const need: Record<string, number> = {},
    left: Record<string, number> = {};
  groups.forEach((g) => {
    need[g] = Math.max(0, target.sets - done[g]);
    left[g] = need[g];
  });
  const planned = ctx.goalP.sets.min;

  // 前回（上下交互なら同じ側の前回）の種目
  let prev: Session | null = null;
  for (let i = ctx.sessions.length - 1; i >= 0 && !prev; i--) {
    if (!side || sessionSide(ctx.sessions[i], catalog) === side) prev = ctx.sessions[i];
  }
  const prevNames = prev ? prev.exercises.map((e) => e.name) : [];
  const every = A.filter((n) => B.indexOf(n) >= 0);
  const mains = (n: string) => mainGroups(catalog[n]).filter((g) => groups.indexOf(g) >= 0);
  const sameMain = (a: string, b: string) => mains(a).some((g) => mains(b).indexOf(g) >= 0);
  // 前回もやっていて、同じ部位の別の種目に入れかえられるか
  const swappable = (n: string) => prevNames.indexOf(n) >= 0 && every.indexOf(n) < 0 && pool.some((m) => m !== n && prevNames.indexOf(m) < 0 && sameMain(m, n));
  const score = (n: string) => {
    const w = catalog[n].weights;
    let s = 0;
    groups.forEach((g) => {
      s += (w[g] * left[g]) / Math.max(1, target.sets);
    });
    return s - (swappable(n) ? 0.5 : 0);
  };
  const rank = (n: string) => (A.indexOf(n) >= 0 ? A.indexOf(n) / A.length : B.indexOf(n) / B.length + 0.001);
  const best = (list: string[]) => list.slice().sort((a, b) => score(b) - score(a) || rank(a) - rank(b))[0];
  const chosen: string[] = [];
  const take = (n: string) => {
    chosen.push(n);
    groups.forEach((g) => {
      left[g] = Math.max(0, left[g] - planned * catalog[n].weights[g]);
    });
  };

  // AとBの両方に入れた種目は毎回やる
  every.forEach((n) => {
    if (chosen.length < count) take(n);
  });
  // 2. どの部位も1種目（足りない部位から）
  groups
    .slice()
    .sort((a, b) => need[b] - need[a] || GROUPS.indexOf(a) - GROUPS.indexOf(b))
    .forEach((g) => {
      if (chosen.length >= count || chosen.some((n) => mains(n).indexOf(g) >= 0)) return;
      const list = pool.filter((n) => chosen.indexOf(n) < 0 && mains(n).indexOf(g) >= 0);
      if (list.length) take(best(list));
    });
  // 3. 残りの枠は、足りないセットを多く埋める種目から
  while (chosen.length < count) take(best(pool.filter((n) => chosen.indexOf(n) < 0)));
  chosen.sort((a, b) => rank(a) - rank(b));

  // 理由（入れた種目・外した前回の種目）
  const choice = pool.length > count || prevNames.some((n) => pool.indexOf(n) >= 0 && chosen.indexOf(n) < 0);
  const status = (g: Group) => GROUP_LABEL[g] + "は次のジムの日までの1週間で" + round1(done[g]) + "セット（目安" + target.sets + "セット）";
  const why: Record<string, string> = {},
    dropped: Record<string, string> = {};
  if (choice) {
    chosen.forEach((n) => {
      const g = mains(n)
        .slice()
        .sort((a, b) => need[b] - need[a])[0];
      if (!g) return;
      if (every.indexOf(n) >= 0) {
        why[n] = "メニューAとBの両方に入れてある、毎回やる種目です。";
        return;
      }
      const replaced = prevNames.filter((m) => chosen.indexOf(m) < 0 && pool.indexOf(m) >= 0 && sameMain(m, n))[0];
      why[n] = replaced
        ? "前回の" + replaced + "の代わりに、同じ" + GROUP_LABEL[g] + "を別の種目で鍛えます。種目に変化をつけると、筋肉のいろいろな部分に刺激が入るため。" + mark("指針", [8])
        : need[g] > 0
          ? status(g) + "で、あと" + round1(need[g]) + "セット足りないので入れました。" + target.mark
          : status(g) + "で目安には届いていますが、どの部位も毎回1種目は入れます。" + mark("指針", [20]);
    });
    prevNames.forEach((n) => {
      if (chosen.indexOf(n) >= 0 || !catalog[n] || pool.indexOf(n) < 0) return;
      // 主の筋群がない種目では g が無い（v1.8 と同じく、そのまま文を作る）
      const g = mains(n)[0] as Group;
      const instead = chosen.filter((m) => sameMain(m, n))[0];
      dropped[n] = instead
        ? GROUP_LABEL[g] + "は今回" + instead + "で鍛えます。前回と同じ筋肉を、別の種目で鍛えるため。" + mark("指針", [8])
        : g && need[g] <= 0
          ? status(g) + "で目安に届いているので、今回は足りない部位を優先します。" + target.mark
          : "種目の数（" + count + "）に収めるため、足りないセットが多い部位を優先しました。" + mark("仮定");
    });
  }
  return { names: chosen, why: why, dropped: dropped, choice: choice, need: need, target: target };
}

/** 筋群の「段階」は、その筋群を主に使う種目の使える記録の数で一番多いもの */
export function stageForGroup(g: Group, rp: Replay, catalog: Catalog, cfg: Settings): { stage: string; records: number } {
  let n = 0;
  Object.keys(rp.exState).forEach((name) => {
    const d = catalog[name];
    if (d && d.weights[g] >= 1) n = Math.max(n, rp.exState[name].usable.length);
  });
  return { stage: stageOf(n, cfg), records: n };
}

/**
 * カレンダーのメモ欄（6.4）。上から「やること → ポイント → 体の状態 → 変えたところ → くわしい理由」の順。
 * ジムでスマホを見てすぐわかるよう、メニューを一番上に置く。
 */
export function buildMemo(p: Proposal, cfg: Settings | null | undefined, quote: Quote | null | undefined): string {
  const lines: string[] = [];
  lines.push("【今日のメニュー】" + (p.goalLabel || p.goal) + (p.kind === "partial" ? "・部分メニュー" : "") + "（上から順に）");
  p.items.forEach((it, i) => {
    lines.push(i + 1 + ". " + it.name + " " + weightText(it) + " × " + it.repsText + " × " + it.sets + "セット" + (it.light ? "［軽め］" : ""));
    lines.push("　休憩" + it.restText + "／最後のセットは、" + it.rirText);
  });
  if (p.cardio) {
    lines.push(p.items.length + 1 + ". 有酸素運動 " + p.cardio.text);
    lines.push("　→ " + p.cardio.reason);
  }
  if (p.goal === "ダイエット") lines.push("※ 体重を減らすには食事も大切です。このアプリは食事の助言はしません。");
  lines.push("");
  lines.push("【今日のポイント】");
  (p.focus || []).forEach((f) => {
    lines.push("・" + f);
  });
  lines.push("");
  lines.push("【体の状態（推定）】" + p.ready.label);
  p.ready.reasons.forEach((r) => {
    lines.push("・" + r);
  });
  lines.push("");
  lines.push("【前回からの変更】");
  (p.changes || []).forEach((c) => {
    lines.push("・" + c.what);
    lines.push("　→ " + c.why);
  });
  lines.push("");
  lines.push("【種目ごとの理由】");
  p.items.forEach((it) => {
    lines.push("・" + it.name + "：" + it.reason);
    if (it.setNote) lines.push("　セット数：" + it.setNote);
    (it.adjust || []).forEach((a) => {
      lines.push("　調整：" + a);
    });
  });
  p.notes.forEach((n) => {
    lines.push("・" + n);
  });
  if (p.recovery.length) {
    lines.push("");
    lines.push("【回復の目安（推定）】" + p.recovery.map((r) => r.label + " 約" + r.hours + "時間").join("、"));
    const st = p.recovery[0];
    if (st.stage !== "初期値のまま") lines.push("（あなたの記録" + st.records + "回をもとに調整ずみ）");
  }
  lines.push("回復の時間は推定で、正確に予測できるものではありません。");
  lines.push("痛みや体調不良がある日は無理しないでください。");
  lines.push("〔研究〕＝研究でわかっていること、〔指針〕＝運動の専門団体のおすすめ、〔目安〕＝このアプリが決めた数字（設定で変えられます）。[ ]の数字は参考文献の番号。");
  if (quote) {
    lines.push("");
    lines.push("【今日の名言】");
    lines.push("「" + quote.text + "」— " + quote.speaker + (quote.source ? "（" + quote.source + "）" : ""));
  }
  return lines.join("\n");
}
