// 登録するメニューの形（フェーズ3 手順3-4-②、2026-12-24 本人承認。登録したあとも直せる：2026-12-26 本人承認）。計算だけで、DB には触らない。
//
// 流れ：提案（ProposalView）→ 直せる形（DraftItem）→ 保存する形（SavedMenu）→ 予定から開いて見る → 直せる形 → …
//
// 決まり
// * 登録の前にも後にも、種目の追加・削除・並び替え、重さ・回数（時間）・セット数を変えられる
// * もとの提案（origin）を残しておき、違うところがあれば「自分で変えた」の印を出す（理由の文は、もとの提案についてのものなので）
// * 足した種目・入れかえた種目の重さは空から始める（重さは自動で決めない。空のままでも登録できる）
// * 時間だけの種目と補助の重さを使う種目は、自分で選んだときだけ入る（自動の提案はまだしない。計算には渡らない）
// * 画面から来た形は信じない。サーバーで cleanMenu・cleanItems を通してから保存する
import { isRecordType, usesWeight, type RecordType } from "../exercises/catalog.ts";
import { cardioMinutes, menuTime, timeKind, timeSummary, type TimeKind, type TimeSummary } from "./time.ts";
import type { CandidateView, MenuItemView, PlanView, ProposalView } from "./view.ts";

export const LIMITS = { items: 15, sets: 20, reps: 200, seconds: 7200, weight: 1000 } as const;
export const MINUTES_MAX = 100000; // 推定時間の上限（こわれた値を止めるため）
const DEFAULT_STEP = 2.5; // 種目が一覧にないとき（しまった種目など）の、重さの刻み
const DEFAULT_SECONDS = { min: 30, max: 60 }; // 時間だけの種目を足したときの、最初の値

export type ExerciseOption = { id: string; name: string; type: RecordType; step: number; kind?: TimeKind };
export type ItemDefaults = { repsMin: number; repsMax: number; sets: number; rest: string; rir: string };

/** もとの提案の値 */
export type Origin = { weight: number | null; reps: string; sets: number };

// 入力欄は文字のまま持つ（途中まで消した状態も持てるように）
export type DraftItem = {
  key: string; // 画面の中で見分ける名前
  exerciseId: string;
  name: string;
  type: RecordType;
  step: number;
  weight: string;
  repsMin: string; // 時間だけの種目では、秒
  repsMax: string;
  sets: string;
  rest: string;
  rir: string;
  tags: string[];
  reasons: string[];
  origin: Origin | null; // 自分で足した・入れかえた種目は null
};

export type SavedItem = {
  exerciseId: string;
  name: string;
  type: RecordType;
  weight: number | null; // null＝重さは自分で選ぶ（重さを使わない種目も null）。補助の種目では、補助の重さ
  reps: string; // 「8〜12回」「30〜60秒」
  sets: number;
  rest: string;
  rir: string; // 時間だけの種目では空
  tags: string[];
  reasons: string[];
  origin: Origin | null;
};
export type SavedMenu = {
  version: 2; // 1＝2026-12-25 の形（bw・changed・proposed）。読むときに 2 の形に直す
  goalLabel: string;
  side: string;
  restText: string | null;
  items: SavedItem[];
  cardio: { text: string; reason: string } | null;
  focus: string[];
  changes: { what: string; why: string }[];
  ready: { label: string; reasons: string[] };
  diet: boolean;
  references: { no: number; title: string; url: string | null }[];
  // 登録・変更したときの推定時間（分、予備は入れない）。あとで実際の時間と比べるために残す。2027-01-02 より前のメニューにはない
  minutes?: number;
};
type FullView = Extract<ProposalView, { empty: false }>;

/** 「8〜12回」「13回を目標（…）」「30〜60秒」→ 直すときの最初の値 */
export function repsRange(text: string): { repsMin: number; repsMax: number } {
  const m = /^(\d+)(?:〜(\d+))?(?:回|秒)/.exec(text);
  const min = Number(m?.[1] ?? 10);
  return { repsMin: min, repsMax: Number(m?.[2] ?? min) };
}

export function draftItem(it: MenuItemView, key: string): DraftItem {
  const weight = it.bw ? null : it.weight;
  return {
    key,
    exerciseId: it.exerciseId,
    name: it.name,
    type: it.bw ? "reps_only" : "weight_reps",
    step: it.step,
    weight: weight === null ? "" : String(weight),
    repsMin: String(it.repsMin),
    repsMax: String(it.repsMax),
    sets: String(it.sets),
    rest: it.rest,
    rir: it.rir,
    tags: it.tags,
    reasons: it.reasons,
    origin: { weight, reps: it.repsText, sets: it.sets },
  };
}

export const draftOf = (plan: PlanView): DraftItem[] => plan.items.map((it, i) => draftItem(it, `p${i}`));

/** 登録したメニュー → 直せる形 */
export function draftOfSaved(items: SavedItem[], options: ExerciseOption[]): DraftItem[] {
  return items.map((it, i) => {
    const r = repsRange(it.reps);
    return {
      ...it,
      key: `s${i}`,
      step: options.find((o) => o.id === it.exerciseId)?.step ?? DEFAULT_STEP,
      weight: it.weight === null ? "" : String(it.weight),
      repsMin: String(r.repsMin),
      repsMax: String(r.repsMax),
      sets: String(it.sets),
    };
  });
}

export function newItem(o: ExerciseOption, d: ItemDefaults, key: string): DraftItem {
  const time = o.type === "time_only";
  return {
    key,
    exerciseId: o.id,
    name: o.name,
    type: o.type,
    step: o.step,
    weight: "",
    repsMin: String(time ? DEFAULT_SECONDS.min : d.repsMin),
    repsMax: String(time ? DEFAULT_SECONDS.max : d.repsMax),
    sets: String(d.sets),
    rest: d.rest,
    rir: time ? "" : d.rir,
    tags: [],
    reasons: [],
    origin: null,
  };
}

/** i 番目を、上（-1）か下（+1）と入れかえる。はしなら何もしない */
export function moveItem<T>(list: T[], i: number, by: -1 | 1): T[] {
  const j = i + by;
  if (i < 0 || j < 0 || i >= list.length || j >= list.length) return list;
  const out = list.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

const int = (s: string, max: number) => (/^\d+$/.test(s.trim()) && Number(s) >= 1 && Number(s) <= max ? Number(s) : null);
const kg = (s: string) => (/^\d+(\.\d{1,2})?$/.test(s.trim()) && Number(s) > 0 && Number(s) <= LIMITS.weight ? Number(s) : null);

/** その種目の、直してほしいところ。なければ null */
export function itemError(d: DraftItem): string | null {
  if (usesWeight(d.type) && d.weight.trim() !== "" && kg(d.weight) === null)
    return `${d.type === "assisted_reps" ? "補助の重さ" : "重さ"}は、0より大きく${LIMITS.weight}kgまでの数字で入れてください（小数は2けたまで。決めていなければ空のまま）。`;
  const time = d.type === "time_only";
  const max = time ? LIMITS.seconds : LIMITS.reps;
  const a = int(d.repsMin, max);
  const b = int(d.repsMax, max);
  if (a === null || b === null) return time ? `時間は、1〜${max}秒の整数で入れてください。` : `回数は、1〜${max}の整数で入れてください。`;
  if (a > b) return time ? "時間は、左に短いほう、右に長いほうを入れてください。" : "回数は、左に少ないほう、右に多いほうを入れてください。";
  if (int(d.sets, LIMITS.sets) === null) return `セット数は、1〜${LIMITS.sets}の整数で入れてください。`;
  return null;
}

function savedItem(d: DraftItem): SavedItem {
  const [a, b] = [Number(d.repsMin), Number(d.repsMax)];
  const o = d.origin;
  const from = o && repsRange(o.reps);
  const unit = d.type === "time_only" ? "秒" : "回";
  return {
    exerciseId: d.exerciseId,
    name: d.name,
    type: d.type,
    weight: !usesWeight(d.type) || d.weight.trim() === "" ? null : Number(d.weight),
    // 提案から変えていなければ「各セット前回より+1回を目指す」なども残す
    reps: o && from && from.repsMin === a && from.repsMax === b ? o.reps : a === b ? `${a}${unit}` : `${a}〜${b}${unit}`,
    sets: Number(d.sets),
    rest: d.rest,
    rir: d.rir,
    tags: d.tags,
    reasons: d.reasons,
    origin: o,
  };
}

type Errors = { ok: false; errors: Record<string, string> };

/** 直した内容 → 保存する種目。直してほしいところがあれば errors（種目の key ごと） */
export function buildItems(items: DraftItem[]): { ok: true; items: SavedItem[] } | Errors {
  const errors: Record<string, string> = {};
  for (const d of items) {
    const e = itemError(d);
    if (e) errors[d.key] = e;
  }
  if (items.length === 0) errors.all = "種目を1つ以上入れてください。";
  if (items.length > LIMITS.items) errors.all = `種目は${LIMITS.items}個までです。`;
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, items: items.map(savedItem) };
}

/** 直している途中のメニューの時間。数字がまだ正しくない種目があれば null（手順3-5-②） */
export function draftTime(items: DraftItem[], options: ExerciseOption[], cardio: string | undefined, limit: number): TimeSummary | null {
  if (items.length === 0 || items.some((d) => itemError(d) !== null)) return null;
  const kindOf = (id: string) => options.find((o) => o.id === id)?.kind ?? timeKind({ id });
  const list = items.map((d) => ({ kind: kindOf(d.exerciseId), type: d.type, most: Number(d.repsMax), sets: Number(d.sets), rest: d.rest, first: d.tags.includes("初めて") }));
  return timeSummary(menuTime(list, cardioMinutes(cardio)), limit);
}

/** 提案と直した内容 → 登録するメニュー */
export function buildMenu(view: FullView, cand: CandidateView, items: DraftItem[]): { ok: true; menu: SavedMenu } | Errors {
  const r = buildItems(items);
  if (!r.ok) return r;
  return {
    ok: true,
    menu: {
      version: 2,
      goalLabel: view.goalLabel,
      side: view.side,
      restText: cand.restText,
      items: r.items,
      cardio: cand.plan.cardio,
      focus: cand.plan.focus,
      changes: cand.plan.changes,
      ready: view.ready,
      diet: view.diet,
      references: view.references,
      minutes: draftTime(items, view.exercises, cand.plan.cardio?.text, cand.plan.time.limit)?.total,
    },
  };
}

/** メニューの1行。「60kg × 8〜12回 × 3セット」「補助20kg × 8〜12回 × 3セット」「30〜60秒 × 3セット」 */
export function savedLine(it: Origin & { type: RecordType }): string {
  const rest = `${it.reps} × ${it.sets}セット`;
  if (it.type === "time_only") return rest;
  if (it.type === "reps_only") return `自重 × ${rest}`;
  const name = it.type === "assisted_reps" ? "補助" : "";
  return `${it.weight === null ? `${name && "補助の"}重さは自分で選ぶ` : `${name}${it.weight}kg`} × ${rest}`;
}

/** もとの提案の1行。自分で足した種目なら null */
export const originLine = (it: { type: RecordType; origin: Origin | null }) => (it.origin ? savedLine({ ...it.origin, type: it.type }) : null);

/** 自分で足した／提案から変えた／そのまま */
export function changeOf(it: SavedItem): "added" | "edited" | null {
  if (!it.origin) return "added";
  return savedLine(it) === originLine(it) ? null : "edited";
}

// ---- サーバーでの確かめ ------------------------------------------------------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
class Bad extends Error {}

function text(v: unknown, max = 1000, min = 0): string {
  if (typeof v !== "string" || v.length > max || v.length < min) throw new Bad();
  return v;
}
function list<T>(v: unknown, max: number, f: (x: unknown) => T): T[] {
  if (!Array.isArray(v) || v.length > max) throw new Bad();
  return v.map(f);
}
function obj(v: unknown): Obj {
  if (!isObj(v)) throw new Bad();
  return v;
}
function whole(v: unknown, max: number): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > max) throw new Bad();
  return v;
}
const orNull = <T>(v: unknown, f: (x: unknown) => T): T | null => (v === null ? null : f(v));

const weightOf = (v: unknown, type: RecordType): number | null => {
  if (v === null) return null;
  if (!usesWeight(type) || typeof v !== "number" || !(v > 0 && v <= LIMITS.weight)) throw new Bad();
  return v;
};

// 2026-12-25 の形（版1）には、もとの提案が文字で入っている。「60kg × 8〜12回 × 3セット」→ 値
function oldOrigin(it: Obj, now: Origin): Origin | null {
  if (it.changed === "added") return null;
  const m = /^(?:自重|重さは自分で選ぶ|([\d.]+)kg) × (.+) × (\d+)セット$/.exec(typeof it.proposed === "string" ? it.proposed : "");
  return m ? { weight: m[1] ? Number(m[1]) : null, reps: m[2], sets: Number(m[3]) } : now;
}

function cleanItem(v: unknown, version: 1 | 2): SavedItem {
  const it = obj(v);
  const type = version === 1 ? (it.bw === true ? "reps_only" : "weight_reps") : it.type;
  if (typeof it.exerciseId !== "string" || !UUID.test(it.exerciseId) || !isRecordType(type)) throw new Bad();
  const values = (x: Obj): Origin => ({ weight: weightOf(x.weight, type), reps: text(x.reps, 100, 1), sets: whole(x.sets, LIMITS.sets) });
  const now = values(it);
  return {
    exerciseId: it.exerciseId,
    name: text(it.name, 200, 1),
    type,
    ...now,
    rest: text(it.rest, 100),
    rir: text(it.rir, 100),
    tags: list(it.tags, 5, (x) => text(x, 20)),
    reasons: list(it.reasons, 20, (x) => text(x)),
    origin: version === 1 ? oldOrigin(it, now) : orNull(it.origin, (x) => values(obj(x))),
  };
}

function itemList(v: unknown, version: 1 | 2): SavedItem[] {
  const items = list(v, LIMITS.items, (x) => cleanItem(x, version));
  if (items.length === 0) throw new Bad();
  return items;
}

/** 登録したあとに直した種目。おかしければ null */
export function cleanItems(v: unknown): SavedItem[] | null {
  try {
    return itemList(v, 2);
  } catch (e) {
    if (e instanceof Bad) return null;
    throw e;
  }
}

/** 知らない形・大きすぎる値なら null。知らない項目は捨てる */
export function cleanMenu(v: unknown): SavedMenu | null {
  try {
    const m = obj(v);
    if (m.version !== 1 && m.version !== 2) return null;
    const items = itemList(m.items, m.version);
    const pair = (x: unknown) => ({ what: text(obj(x).what), why: text(obj(x).why, 3000) });
    const ready = obj(m.ready);
    return {
      version: 2,
      goalLabel: text(m.goalLabel, 50),
      side: text(m.side, 20, 1),
      restText: orNull(m.restText, (x) => text(x, 100)),
      items,
      cardio: orNull(m.cardio, (x) => ({ text: text(obj(x).text), reason: text(obj(x).reason) })),
      focus: list(m.focus, 30, (x) => text(x)),
      changes: list(m.changes, 60, pair),
      ready: { label: text(ready.label, 50), reasons: list(ready.reasons, 30, (x) => text(x)) },
      diet: m.diet === true,
      references: list(m.references, 100, (x) => {
        const r = obj(x);
        const url = orNull(r.url, (u) => text(u, 500));
        if (url !== null && !/^https:\/\//.test(url)) throw new Bad(); // リンクにするので、ふつうのURLだけ
        return { no: whole(r.no, 9999), title: text(r.title, 500), url };
      }),
      ...(m.minutes === undefined || m.minutes === null ? {} : { minutes: whole(m.minutes, MINUTES_MAX) }),
    };
  } catch (e) {
    if (e instanceof Bad) return null;
    throw e;
  }
}
