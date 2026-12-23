// 回復の推定（要件定義書 v1.8 4.3）。v1.8 の gas/Recovery.gs を移したもの（フェーズ3 手順3-1、計算は変えていない）。
// 回復の目安 = その筋群を最後に鍛えた時刻 + 個人の基本時間 + 延長の合計（最大 recoveryCap 時間）
// 表示は必ず「推定」。回復した／していないとは言わない。
import { GROUPS, HOUR, mark, type GoalParams, type Group } from "./config.ts";
import { fractionalSets, type Catalog, type Cond, type Session } from "./model.ts";
import type { Settings } from "./settings.ts";

export type GroupRecovery = {
  group: Group;
  hours: number;
  base: number;
  sets: number;
  reasons: string[];
  end: Date;
  fromSession: string;
  trainedAt: Date;
};

export function recoveryForSession(
  session: Session,
  base: Record<Group, number>,
  cfg: Settings,
  goalP: GoalParams,
  catalog: Catalog,
): Partial<Record<Group, GroupRecovery>> {
  const out: Partial<Record<Group, GroupRecovery>> = {};
  const frac = fractionalSets(session, catalog);
  const cond: Partial<Cond> = session.afterCond || {};
  GROUPS.forEach((g) => {
    if (frac[g] <= 0) return;
    let ext = 0;
    const reasons: string[] = [];

    // 限界までやった（RIR 0。RIR不明なら「下限に届かないセットがあった」で代わりに判定）
    const failedEx = session.exercises.filter((ex) => {
      const def = catalog[ex.name];
      if (!def || def.weights[g] < 1) return false;
      if (ex.rir === 0) return true;
      if (ex.rir === null || ex.rir === undefined) {
        return ex.sets.some((s) => s.reps < goalP.reps.min);
      }
      return false;
    });
    if (failedEx.length) {
      ext += cfg.extFailure;
      const how = failedEx[0].rir === 0 ? "あと0回" : "目標の回数に届かないセットあり";
      reasons.push(failedEx[0].name + "で限界までやった（" + how + "）→ +" + cfg.extFailure + "時間" + mark("論文", [1]));
    }
    if (frac[g] >= cfg.volumeThreshold) {
      ext += cfg.extVolume;
      reasons.push("セット数が多かった（" + round1(frac[g]) + "セット）→ +" + cfg.extVolume + "時間" + mark("仮定", [17]));
    }
    if (cond.fatigue !== null && cond.fatigue !== undefined && cond.fatigue >= cfg.fatigueThreshold) {
      ext += cfg.extFatigue;
      reasons.push("ジムの後の疲労感が" + cond.fatigue + " → +" + cfg.extFatigue + "時間" + mark("論文", [21]));
    }
    if (cond.soreness !== null && cond.soreness !== undefined && cond.soreness >= cfg.sorenessThreshold) {
      ext += cfg.extSoreness;
      reasons.push("筋肉痛が" + cond.soreness + " → +" + cfg.extSoreness + "時間" + mark("仮定", [31]));
    }
    const hours = Math.min(base[g] + ext, cfg.recoveryCap);
    if (base[g] + ext > cfg.recoveryCap) reasons.push("足しても最大" + cfg.recoveryCap + "時間まで" + mark("仮定"));
    out[g] = {
      group: g,
      hours: hours,
      base: base[g],
      sets: frac[g],
      reasons: reasons,
      end: new Date(session.time.getTime() + hours * HOUR),
      fromSession: session.id,
      trainedAt: session.time,
    };
  });
  return out;
}

export function round1(x: number): number {
  return Math.round(x * 10) / 10;
}
