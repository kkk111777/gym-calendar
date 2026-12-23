// 記録の行を、計算で使う形（1回のジム＝セッション）にまとめる。v1.8 の gas/Model.gs を移したもの（フェーズ3 手順3-1、計算は変えていない）。
// 行の形（日本語の列名）も v1.8 のまま。v2.0 のデータベースからこの形に変えるのは手順3-2。
import { fromLocalInputs, toLocalInputs } from "../records/time.ts";
import { GROUPS, GROUP_SIDE, type Group } from "./config.ts";

export type Row = Record<string, unknown>;
export type GroupWeights = Record<Group, number>;
// propose: false は、回復の計算には数えるが提案には出さない種目（v2.0 の時間・補助重量の記録。手順3-2。v1.8 にはない）
export type ExerciseDef = { name: string; weights: GroupWeights; bw: boolean; step: number | null; propose?: boolean };
export type Catalog = Record<string, ExerciseDef>;
export type SetRecord = { weight: number; reps: number };
export type ExerciseRecord = { name: string; sets: SetRecord[]; rir: number | null; unusual: boolean; e1rm: number | null };
export type Cond = { id: string; time: Date; type: string; sleep: number | null; fatigue: number | null; soreness: number | null };
export type Session = { id: string; time: Date; exercises: ExerciseRecord[]; afterCond: Cond | null; dayBefore: Cond | null };
export type Quote = { text: string; speaker: string; source: string };

/** 種目の一覧（「種目」の行）→ {名前: 定義} */
export function buildCatalog(rows: Row[]): Catalog {
  const cat: Catalog = {};
  rows.forEach((r) => {
    if (r["種類"] !== "種目") return;
    const name = String(r["名前または文"] || "").trim();
    if (!name) return;
    const w: GroupWeights = {
      push: Number(r["押す"]) || 0,
      pull: Number(r["引く"]) || 0,
      quad: Number(r["脚の前"]) || 0,
      post: Number(r["体の背面"]) || 0,
    };
    const step = Number(r["刻みkg"]);
    cat[name] = { name: name, weights: w, bw: r["自重"] === "はい" || r["自重"] === true, step: step > 0 ? step : null };
  });
  return cat;
}

/** 名言の一覧 */
export function buildQuotes(rows: Row[]): Quote[] {
  return rows
    .filter((r) => r["種類"] === "名言" && r["名前または文"])
    .map((r) => ({ text: String(r["名前または文"]), speaker: String(r["発言者"] || ""), source: String(r["出どころ"] || "") }));
}

/** 主に使う筋群（寄与が1のもの） */
export function mainGroups(def: ExerciseDef | undefined | null): Group[] {
  if (!def) return [];
  return GROUPS.filter((g) => def.weights[g] >= 1);
}

/** その種目が上半身か下半身か（主の筋群で決める） */
export function exerciseSide(def: ExerciseDef | undefined | null): string {
  const m = mainGroups(def);
  return m.length ? GROUP_SIDE[m[0]] : "上半身";
}

export function toNumOrNull(v: unknown): number | null {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return isFinite(n) ? n : null;
}

export function toDate(v: unknown): Date {
  if (v instanceof Date) return v;
  return new Date(v as string | number);
}

type ExBuild = { name: string; rows: { no: number; weight: number; reps: number }[]; rir: number | null; unusual: boolean };

/**
 * 筋トレ記録と体調の行 → 時刻順のセッションの配列。
 * セッション: {id, time, exercises:[{name, sets:[{weight,reps}], rir, unusual, e1rm}], afterCond, dayBefore}
 */
export function buildSessions(setRows: Row[], condRows: Row[], catalog: Catalog): { sessions: Session[]; conds: Cond[] } {
  const byId: Record<string, { id: string; time: Date; exMap: Record<string, ExBuild>; exOrder: string[] }> = {};
  const order: string[] = [];
  setRows.forEach((r) => {
    const id = String(r["記録ID"] || "");
    if (!id) return;
    if (!byId[id]) {
      byId[id] = { id: id, time: toDate(r["日時"]), exMap: {}, exOrder: [] };
      order.push(id);
    }
    const s = byId[id];
    const t = toDate(r["日時"]);
    if (t < s.time) s.time = t;
    const name = String(r["種目"]);
    if (!s.exMap[name]) {
      s.exMap[name] = { name: name, rows: [], rir: null, unusual: false };
      s.exOrder.push(name);
    }
    const ex = s.exMap[name];
    ex.rows.push({ no: Number(r["セット番号"]) || ex.rows.length + 1, weight: Number(r["重量kg"]) || 0, reps: Number(r["回数"]) || 0 });
    const rir = toNumOrNull(r["RIR"]);
    if (rir !== null) ex.rir = rir;
    if (r["いつもと違う"] === "はい") ex.unusual = true;
  });

  const conds: Cond[] = condRows
    .map((r) => ({
      id: String(r["記録ID"] || ""),
      time: toDate(r["日時"]),
      type: String(r["種類"]),
      sleep: toNumOrNull(r["睡眠時間"]),
      fatigue: toNumOrNull(r["疲労感"]),
      soreness: toNumOrNull(r["筋肉痛"]),
    }))
    .sort((a, b) => a.time.getTime() - b.time.getTime());

  const sessions: Session[] = order
    .map((id) => {
      const s = byId[id];
      const exercises = s.exOrder.map((n) => {
        const ex = s.exMap[n];
        ex.rows.sort((a, b) => a.no - b.no);
        const out: ExerciseRecord = { name: n, sets: ex.rows.map((x) => ({ weight: x.weight, reps: x.reps })), rir: ex.rir, unusual: ex.unusual, e1rm: null };
        out.e1rm = e1rm(out, catalog[n]);
        return out;
      });
      const after = conds.filter((c) => c.id === id && c.type === "ジムの後")[0] || null;
      return { id: id, time: s.time, exercises: exercises, afterCond: after, dayBefore: null as Cond | null };
    })
    .sort((a, b) => a.time.getTime() - b.time.getTime());

  // 前日チェック：前のセッションより後で、このセッションより前の一番新しいもの
  sessions.forEach((s, i) => {
    const from = i > 0 ? sessions[i - 1].time : new Date(0);
    const list = conds.filter((c) => c.type === "前日" && c.time > from && c.time < s.time);
    s.dayBefore = list.length ? list[list.length - 1] : null;
  });
  return { sessions: sessions, conds: conds };
}

/** 最後のセットの重量（その日の使用重量とみなす） */
export function topWeight(ex: { sets: SetRecord[] }): number {
  return ex.sets.length ? ex.sets[ex.sets.length - 1].weight : 0;
}

/**
 * 推定1RM（4.2）。RIRが分かる日だけ計算する。
 * 自重の種目は「回数＋RIR」をそのまま指標にする。
 */
export function e1rm(ex: { sets: SetRecord[]; rir: number | null | undefined }, def: ExerciseDef | undefined | null): number | null {
  if (ex.rir === null || ex.rir === undefined || !ex.sets.length) return null;
  const last = ex.sets[ex.sets.length - 1];
  if (def && def.bw) return last.reps + ex.rir;
  if (!(last.weight > 0)) return null; // 自重として記録したあと、重りありに直した種目
  return last.weight * (1 + (last.reps + ex.rir) / 30);
}

/** セッションの、筋群ごとの換算セット数（主1・補助0.5、4.1） */
export function fractionalSets(session: Session, catalog: Catalog): GroupWeights {
  const out: GroupWeights = { push: 0, pull: 0, quad: 0, post: 0 };
  session.exercises.forEach((ex) => {
    const def = catalog[ex.name];
    if (!def) return;
    GROUPS.forEach((g) => {
      out[g] += ex.sets.length * def.weights[g];
    });
  });
  return out;
}

/** セッションが上半身の日か下半身の日か（主の筋群が多いほう） */
export function sessionSide(session: Session, catalog: Catalog): string {
  let up = 0,
    low = 0;
  session.exercises.forEach((ex) => {
    const d = catalog[ex.name];
    if (!d) return;
    if (exerciseSide(d) === "上半身") up++;
    else low++;
  });
  return low > up ? "下半身" : "上半身";
}

export function median(list: number[]): number | null {
  const a = list.slice().sort((x, y) => x - y);
  const n = a.length;
  if (!n) return null;
  return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
}

// 日付の計算。timeZone を渡すとその人の時間帯で数える（手順3-2。Vercel は世界標準時で動くため）。
// 渡さなければ、v1.8 と同じく動かしている機械の時間帯で数える。
export function startOfDay(d: Date, timeZone?: string): Date {
  if (timeZone) return new Date(fromLocalInputs(toLocalInputs(d.toISOString(), timeZone).date, "00:00", timeZone) as string);
  const x = new Date(d.getTime());
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number, timeZone?: string): Date {
  if (timeZone) {
    const p = toLocalInputs(d.toISOString(), timeZone);
    const date = new Date(Date.parse(p.date + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
    return new Date(Date.parse(fromLocalInputs(date, p.time, timeZone) as string) + (d.getTime() % 60000));
  }
  const x = new Date(d.getTime());
  x.setDate(x.getDate() + n);
  return x;
}

/** 曜日（0＝日 … 6＝土） */
export function dayOfWeek(d: Date, timeZone?: string): number {
  return timeZone ? new Date(toLocalInputs(d.toISOString(), timeZone).date + "T00:00:00Z").getUTCDay() : d.getDay();
}
