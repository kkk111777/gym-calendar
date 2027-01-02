// v2.0 の記録を、提案の計算（src/lib/engine）が読める形に変える（フェーズ3 手順3-2、2026-12-24 本人承認）。計算だけで、DB には触らない。
//
// 決まり
// * 計算は種目を「名前」で見分けるので、重ならない名前（計算用の名前）を付ける。
//   v1.8 の31種目は元の名前のまま。同じ名前の別の種目は「スクワット（自重）」のように器具を付ける
// * 記録方法ごとの扱い
//     重量＋回数     v1.8 と同じ
//     回数のみ       v1.8 の「自重」と同じ
//     時間のみ       回復・週のセット数には数える。重さや回数の提案・伸びの判定はしない
//     補助重量＋回数  同上（補助は軽いほどきついので、v1.8 の重さの計算に渡すと逆の提案になる）
// * セットの記録方法が、種目の今の記録方法と違うとき（あとで変えた種目）も、回復・週のセット数にだけ数える
// * あと何回（RIR）は、v1.8 と同じ「最後のセット」のものだけを渡す
// * トレーニングの時刻は終えた時刻（v1.8 はジムのあとに記録した時刻だった）。終えていない回は使わない
import { buildCatalog, buildSessions, type Catalog, type Row } from "../engine/model.ts";
import { defaultSettings } from "../engine/config.ts";
import type { OtherActivity, WeightPoint } from "../engine/evaluate.ts";
import type { ProposalData } from "../engine/proposal.ts";
import type { RecordType } from "../exercises/catalog.ts";
import { RECORD_TYPE_LABEL } from "../exercises/catalog.ts";
import { EQUIPMENT_LABEL } from "../records/labels.ts";
import { fromLocalInputs, toLocalInputs } from "../records/time.ts";
import type { Equipment, WorkoutSet } from "../records/workout.ts";
import { timeKind, type TimeKind } from "./time.ts";
import type { Group } from "../engine/config.ts";
import { splitForEngine, type GymSchedule } from "../settings/schedule.ts";
import type { Goal, Location, SessionMinutes } from "../settings/types.ts";

export type MenuExercise = {
  id: string;
  name: string;
  equipment: Equipment;
  isOwn: boolean;
  archived?: boolean; // しまった種目（登録のときに選ぶ一覧に出さない）
  recordType: RecordType; // 今使う記録方法（自分だけの設定を当てはめたあと）
  step: number; // 今使う刻み（同上）
  push: number;
  pull: number;
  legsFront: number;
  posterior: number;
};
export type MenuSession = { id: string; endedAt: string | null; sets: WorkoutSet[] };
export type MenuCondition = {
  kind: "day_before" | "post_workout";
  logDate: string | null;
  sessionId: string | null;
  loggedAt: string;
  sleepHours: number | null;
  fatigue: number | null;
  soreness: number | null;
};
export type MenuSource = {
  timeZone: string;
  goal: Goal | null; // 初回設定がまだなら null
  sessionMinutes?: SessionMinutes | null; // 1回の時間。まだなら v1.8 と同じ90分
  schedule?: GymSchedule | null; // 行ける曜日・時間帯・分け方。まだなら初期値
  location?: Location | null; // 場所（自宅用のメニューは手順3-5）
  exercises: MenuExercise[];
  sessions: MenuSession[];
  conditions: MenuCondition[];
  weights: { measuredOn: string; weightKg: number }[];
  activities: { doneOn: string; minutes: number }[];
};
export type MenuInput = {
  data: ProposalData & { timeZone: string };
  extra: { weights: WeightPoint[]; other: OtherActivity[] };
  goalChosen: boolean; // false なら、目的は計算の初期値（筋肥大）
  keyOf: Map<string, string>; // 種目の番号 → 計算用の名前
  idOf: Map<string, string>; // 計算用の名前 → 種目の番号
  kindOf: Map<string, TimeKind>; // 計算用の名前 → 時間の計算に使う特徴（手順3-5-②）
  priority: Group | null; // 時間が足りない日に、先に残す部位
};

export const GOAL_FOR_ENGINE: Record<Goal, string> = {
  hypertrophy: "筋肥大",
  strength: "筋力向上",
  fat_loss: "ダイエット",
  fitness: "体力向上",
  activity: "健康維持",
};

// 時間のみのセットには回数がない。計算は「あと何回」が不明なとき、回数が少ないと「限界までやった」とみなすので、
// そうならない大きな数を入れておく（重さ0なので、総負荷量や伸びの計算には使われない）
const REPS_FOR_TIME = 999;

const canPropose = (t: RecordType) => t === "weight_reps" || t === "reps_only";

// メニューの設定は「,」「、」「+」で種目を区切るので、名前の中のものは別の字にする
const safeName = (name: string) => name.trim().replace(/,/g, "，").replace(/、/g, "・").replace(/\+/g, "＋");

/** 種目の番号 → 重ならない計算用の名前。共通の種目が先、同じなら番号の順（v1.8 の31種目は番号が一番小さい） */
export function engineKeys(exercises: MenuExercise[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>(["なし"]);
  // 「constructor」のような、プログラムの中で特別な意味を持つ名前もそのまま使わない
  const free = (k: string) => k !== "" && !used.has(k) && !(k in {});
  const sorted = exercises.slice().sort((a, b) => Number(a.isOwn) - Number(b.isOwn) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const e of sorted) {
    const name = safeName(e.name);
    const eq = EQUIPMENT_LABEL[e.equipment] ?? EQUIPMENT_LABEL.other;
    let key = name;
    if (!free(key)) key = `${name}（${eq}）`;
    if (!free(key) && e.isOwn) key = `${name}（${eq}・自分の種目）`;
    for (let n = 2; !free(key); n++) key = `${name}（${eq}・${n}）`;
    used.add(key);
    out.set(e.id, key);
  }
  return out;
}

/** その日の0時（その人の時間帯） */
function dayStart(date: string, timeZone: string): Date {
  return new Date(fromLocalInputs(date, "00:00", timeZone) ?? NaN);
}

/** 前日チェックの時刻。あとから別の日の分を入れたときは、その日の終わり（23:59）とみなす */
function checkTime(c: MenuCondition, timeZone: string): Date {
  if (!c.logDate || toLocalInputs(c.loggedAt, timeZone).date === c.logDate) return new Date(c.loggedAt);
  return new Date(fromLocalInputs(c.logDate, "23:59", timeZone) ?? c.loggedAt);
}

export function toMenuInput(src: MenuSource): MenuInput {
  const tz = src.timeZone;
  const keyOf = engineKeys(src.exercises);
  const idOf = new Map([...keyOf].map(([id, key]) => [key, id]));
  const byId = new Map(src.exercises.map((e) => [e.id, e]));

  // 種目
  const catalogRow = (e: MenuExercise, name: string, bw: boolean): Row => ({
    種類: "種目",
    名前または文: name,
    押す: e.push,
    引く: e.pull,
    脚の前: e.legsFront,
    体の背面: e.posterior,
    自重: bw,
    刻みkg: e.step,
  });
  const catalog: Catalog = buildCatalog(src.exercises.map((e) => catalogRow(e, keyOf.get(e.id) as string, e.recordType === "reps_only")));
  for (const e of src.exercises) if (!canPropose(e.recordType)) catalog[keyOf.get(e.id) as string].propose = false;

  // 今と違う記録方法のセットを入れる、回復の計算だけに使う種目
  const sideKey = (e: MenuExercise, t: RecordType): string => {
    let key = `${keyOf.get(e.id)}（${RECORD_TYPE_LABEL[t]}）`;
    while (idOf.has(key) && idOf.get(key) !== e.id) key += "*";
    if (!catalog[key]) {
      Object.assign(catalog, buildCatalog([catalogRow(e, key, false)]));
      catalog[key].propose = false;
      idOf.set(key, e.id);
    }
    return key;
  };

  // 筋トレ
  const setRows: Row[] = [];
  for (const s of src.sessions) {
    if (!s.endedAt) continue;
    const sets = s.sets
      .filter((x) => byId.has(x.exercise_id))
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.set_number - b.set_number);
    const lastNo = new Map<string, number>(); // 種目ごとの最後のセット番号
    const placed = sets.map((x) => {
      const e = byId.get(x.exercise_id) as MenuExercise;
      // 記録方法を選べるようになる前の自重の記録は「重量＋回数、重さ0」で残っている → 回数のみと同じ
      const type: RecordType = x.record_type === "weight_reps" && e.recordType === "reps_only" && !x.weight_kg ? "reps_only" : x.record_type;
      const key = type === e.recordType ? (keyOf.get(e.id) as string) : sideKey(e, type);
      lastNo.set(key, Math.max(lastNo.get(key) ?? 0, x.set_number));
      return { x, key, type, native: type === e.recordType };
    });
    for (const { x, key, type, native } of placed) {
      setRows.push({
        記録ID: s.id,
        日時: s.endedAt,
        種目: key,
        セット番号: x.set_number,
        重量kg: native && type === "weight_reps" ? x.weight_kg : 0,
        回数: type === "time_only" ? REPS_FOR_TIME : x.reps,
        RIR: x.set_number === lastNo.get(key) ? x.rir : null,
        いつもと違う: x.is_unusual ? "はい" : "",
      });
    }
  }

  // 体調
  const condRows: Row[] = src.conditions.map((c) => ({
    記録ID: c.sessionId ?? "",
    日時: c.kind === "day_before" ? checkTime(c, tz) : c.loggedAt,
    種類: c.kind === "day_before" ? "前日" : "ジムの後",
    睡眠時間: c.sleepHours,
    疲労感: c.fatigue,
    筋肉痛: c.soreness,
  }));

  const { sessions, conds } = buildSessions(setRows, condRows, catalog);
  const cfg = defaultSettings();
  if (src.goal) cfg.goal = GOAL_FOR_ENGINE[src.goal];
  if (src.sessionMinutes) cfg.durationMin = src.sessionMinutes;
  if (src.schedule) cfg.split = splitForEngine(src.schedule.split);
  return {
    data: { sessions, conds, catalog, cfg, timeZone: tz },
    extra: {
      weights: src.weights.map((w) => ({ date: dayStart(w.measuredOn, tz), kg: w.weightKg })),
      other: src.activities.map((a) => ({ date: dayStart(a.doneOn, tz), minutes: a.minutes })),
    },
    goalChosen: src.goal !== null,
    keyOf,
    idOf,
    kindOf: new Map(src.exercises.map((e) => [keyOf.get(e.id) as string, timeKind(e)])),
    priority: src.schedule?.priority ?? null,
  };
}
