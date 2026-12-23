// 個人補正（要件定義書 v1.8 第5章）。v1.8 の gas/Personalize.gs を移したもの（フェーズ3 手順3-1、計算は変えていない）。
// 記録を古い順にたどり直して（リプレイ）、今の個人の値・判定・変更履歴を毎回同じ結果で作る。
// こうすると「初期値に戻す」はリセット日時を記録するだけで済み、履歴もずれない。
// v2.0 では計算だけをここに移し、個人の値の保存・更新・リセットの画面はフェーズ4で作る（2026-12-23 本人決定）。
import { DAY, GROUPS, GROUP_LABEL, HOUR, mark, type GoalParams, type Group } from "./config.ts";
import { mainGroups, median, topWeight, type Catalog, type ExerciseDef, type ExerciseRecord, type Session } from "./model.ts";
import { recoveryForSession, type GroupRecovery } from "./recovery.ts";
import type { Settings } from "./settings.ts";

export type Usable = { value: number; time: Date; weight: number };
export type ExState = {
  usable: Usable[];
  drop: number;
  ok: number;
  strict: boolean;
  incFail: number;
  incOk: number;
  prev: { time: Date; ex: ExerciseRecord } | null;
  refW?: number;
  lastLight?: boolean;
};
export type LogRow = { time: Date; target: string; item: string; before: string; after: string; stage: string; reason: string };
export type Replay = {
  base: Record<Group, number>;
  exState: Record<string, ExState>;
  judgments: Record<string, string>;
  log: LogRow[];
  recovery: Partial<Record<Group, GroupRecovery>>;
  pendingReduce: Partial<Record<Group, string>>;
};

export function replay(sessions: Session[], cfg: Settings, catalog: Catalog, goalP: GoalParams): Replay {
  const resetAt = cfg.resetAt ? new Date(cfg.resetAt) : null;
  const base = {} as Record<Group, number>;
  GROUPS.forEach((g) => {
    base[g] = clamp(cfg.baseHours, cfg.baseMin, cfg.baseMax);
  });
  const exState: Record<string, ExState> = {};
  const judgments: Record<string, string> = {};
  const log: LogRow[] = [];
  const recovery: Partial<Record<Group, GroupRecovery>> = {};
  const pendingReduce: Partial<Record<Group, string>> = {};
  let resetLogged = false;

  sessions.forEach((S) => {
    const active = !resetAt || S.time >= resetAt;
    if (resetAt && active && !resetLogged) {
      log.push({ time: resetAt, target: "すべて", item: "リセット", before: "", after: "初期値", stage: "", reason: "「個人の値を初期値に戻す」を押した" });
      resetLogged = true;
    }

    // このセッションで主に鍛えた筋群の「セット減」の提案は、いったん消す（このセッションで実施済みとみなす）
    S.exercises.forEach((ex) => {
      mainGroups(catalog[ex.name]).forEach((g) => {
        delete pendingReduce[g];
      });
    });

    S.exercises.forEach((ex) => {
      const def = catalog[ex.name];
      const key = S.id + "|" + ex.name;
      if (!def) {
        judgments[key] = "使わない（種目の一覧にない）";
        return;
      }
      if (!def.bw && !(topWeight(ex) > 0)) {
        judgments[key] = "使わない（重さが0）";
        return;
      }
      const st = exState[ex.name] || (exState[ex.name] = { usable: [], drop: 0, ok: 0, strict: false, incFail: 0, incOk: 0, prev: null });
      const prev = st.prev;

      // 軽めの日（基準の重さから lightPct% 以上下げた日、v1.5）は、基準の重さを変えない。2回続けば本当の重さとみなす
      const refW = st.refW !== undefined ? st.refW : prev ? topWeight(prev.ex) : null;
      const isLight = refW !== null && !def.bw && topWeight(ex) <= refW * (1 - cfg.lightPct / 100) + 1e-9 && !st.lastLight;
      if (isLight) {
        st.lastLight = true;
      } else {
        st.refW = topWeight(ex);
        st.lastLight = false;
      }

      // 5.5 増量の条件（増やした直後に下限を割ったか）
      if (active && prev && !def.bw && !isLight && refW !== null && topWeight(ex) > refW) {
        const failed = ex.sets.some((s) => s.reps < goalP.reps.min);
        if (failed) {
          st.incFail++;
          st.incOk = 0;
        } else {
          st.incOk++;
          st.incFail = 0;
        }
        if (!st.strict && st.incFail >= cfg.strictAfter) {
          st.strict = true;
          st.incFail = 0;
          log.push({
            time: S.time, target: ex.name, item: "増量の条件", before: "1回で増やす", after: "2回続けて上限なら増やす", stage: "",
            reason: "増やした直後に下限を割ったことが" + cfg.strictAfter + "回続いたので、「2回続けて上限までできたら重くする」に切り替えた" + mark("指針", [8]),
          });
        } else if (st.strict && st.incOk >= cfg.strictRelease) {
          st.strict = false;
          st.incOk = 0;
          log.push({
            time: S.time, target: ex.name, item: "増量の条件", before: "2回続けて上限なら増やす", after: "1回で増やす", stage: "",
            reason: "切り替え後に増量が" + cfg.strictRelease + "回続けてうまくいった" + mark("仮定"),
          });
        }
      }

      let label: string;
      if (!active) {
        label = "リセット前";
      } else {
        const why = unusableReason(S, ex, def, prev, cfg);
        if (why) {
          label = "使わない（" + why + "）";
        } else {
          // ここに来るのは RIR がある記録だけなので、推定1RM（e1rm）は数字
          const value = ex.e1rm as number;
          if (st.usable.length < cfg.baselineCount) {
            label = "基準づくり";
          } else {
            const ref = median(st.usable.slice(-cfg.baselineCount).map((u) => u.value)) as number;
            const thr = judgeThreshold(ex, def, cfg);
            const d = value - ref;
            label = d <= -thr ? "低下" : d >= thr ? "向上" : "変化なし";
          }
          st.usable.push({ value: value, time: S.time, weight: topWeight(ex) });
          const stage = stageOf(st.usable.length, cfg);
          const mains = mainGroups(def);

          if (label === "低下") {
            st.drop++;
            st.ok = 0;
          } else if (label === "変化なし" || label === "向上") {
            st.drop = 0;
            const onTime = mains.every((g) => {
              const r = recovery[g];
              return !r || S.time.getTime() <= r.end.getTime() + 24 * HOUR;
            });
            st.ok = onTime ? st.ok + 1 : 0;
          }

          if (st.drop >= cfg.dropStreak && stage !== "初期値のまま") {
            const inc = stage === "通常" ? cfg.extendNormal : cfg.extendCautious;
            mains.forEach((g) => {
              if (base[g] >= cfg.baseMax) {
                pendingReduce[g] = ex.name;
                log.push({
                  time: S.time, target: GROUP_LABEL[g], item: "セット数", before: "", after: "主の種目を1セット減らす提案", stage: stage,
                  reason: ex.name + "で「低下」が" + cfg.dropStreak + "回続いたが、基本時間はすでに" + cfg.baseMax + "時間。休む時間より量の問題の可能性が高い" + mark("仮定"),
                });
              } else {
                const before = base[g];
                base[g] = Math.min(cfg.baseMax, before + inc);
                log.push({
                  time: S.time, target: GROUP_LABEL[g], item: "回復の基本時間", before: before + "時間", after: base[g] + "時間", stage: stage,
                  reason: ex.name + "で「低下」が" + cfg.dropStreak + "回続いた（使える記録" + st.usable.length + "回）" + mark("仮定", [33]),
                });
              }
            });
            st.drop = 0;
          }
          if (st.ok >= cfg.okStreak && stage === "通常") {
            mains.forEach((g) => {
              if (base[g] > cfg.baseMin) {
                const before = base[g];
                base[g] = Math.max(cfg.baseMin, before - cfg.shortenNormal);
                log.push({
                  time: S.time, target: GROUP_LABEL[g], item: "回復の基本時間", before: before + "時間", after: base[g] + "時間", stage: stage,
                  reason: ex.name + "で「変化なし」か「向上」が" + cfg.okStreak + "回続き、どれも回復の目安＋24時間以内に行った" + mark("仮定"),
                });
              }
            });
            st.ok = 0;
          }
        }
      }
      judgments[key] = label;
      st.prev = { time: S.time, ex: ex };
    });

    const rec = recoveryForSession(S, base, cfg, goalP, catalog);
    (Object.keys(rec) as Group[]).forEach((g) => {
      recovery[g] = rec[g];
    });
  });

  if (resetAt && !resetLogged) {
    log.push({ time: resetAt, target: "すべて", item: "リセット", before: "", after: "初期値", stage: "", reason: "「個人の値を初期値に戻す」を押した" });
  }

  return { base: base, exState: exState, judgments: judgments, log: log, recovery: recovery, pendingReduce: pendingReduce };
}

/** 判定に使えない理由（5.1）。使えるなら null */
export function unusableReason(
  S: Session,
  ex: ExerciseRecord,
  def: ExerciseDef,
  prev: { time: Date; ex: ExerciseRecord } | null,
  cfg: Settings,
): string | null {
  if (ex.rir === null || ex.rir === undefined) return "RIR不明";
  if (ex.unusual) return "いつもと違う";
  if (!S.afterCond || S.afterCond.sleep === null || S.afterCond.sleep === undefined) return "睡眠の記録なし";
  if (S.afterCond.sleep < cfg.sleepMin) return "睡眠" + S.afterCond.sleep + "時間";
  if (S.dayBefore && S.dayBefore.fatigue !== null && S.dayBefore.fatigue >= cfg.fatigueThreshold) return "前日の疲労感" + S.dayBefore.fatigue;
  if (prev) {
    const days = (S.time.getTime() - prev.time.getTime()) / DAY;
    if (days >= cfg.gapDays) return Math.floor(days) + "日空いた";
    if (!def.bw && topWeight(ex) <= topWeight(prev.ex) * 0.9) return "重量を10%以上下げた日";
  }
  return null;
}

/** 「2回分」の幅（5.2）。重量の種目は 今回の重量×2/30、自重は 2回 */
export function judgeThreshold(ex: ExerciseRecord, def: ExerciseDef, cfg: Settings): number {
  return def.bw ? cfg.judgeReps : (topWeight(ex) * cfg.judgeReps) / 30;
}

/** 使える記録の数 → 段階（5.3） */
export function stageOf(n: number, cfg: Settings): string {
  if (n >= cfg.stageNormal) return "通常";
  if (n >= cfg.stageCautious) return "控えめ";
  return "初期値のまま";
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}
