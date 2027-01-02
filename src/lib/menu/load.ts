// 提案の計算に使う記録を DB から読む（フェーズ3 手順3-2）。
//   * 誰の記録かは渡さない。DB がログイン中の人の分だけを返す（RLS）
//   * 1つでも読めなければ失敗にする（足りない記録で間違った提案をしないため）
import type { SupabaseClient } from "@supabase/supabase-js";
import { toRow } from "../calendar/data.ts";
import { addDays } from "../calendar/entries.ts";
import { toLog } from "../condition/data.ts";
import { PREFERENCE_COLUMNS, EXERCISE_COLUMNS, toExerciseItems } from "../exercises/items.ts";
import { defaultSettings } from "../engine/config.ts";
import type { EmptyProposal } from "../engine/proposal.ts";
import { fromLocalInputs, toLocalInputs } from "../records/time.ts";
import { SET_COLUMNS, toSet } from "../records/workout.ts";
import type { Goal, Location, SessionMinutes } from "../settings/types.ts";
import { DEFAULT_AVAILABILITY, type Availability } from "./availability.ts";
import { SCHEDULE_COLUMNS, scheduleFromRow, toAvailability } from "../settings/schedule.ts";
import { buildMenuProposal, type MenuProposal, type Schedule } from "./candidates.ts";
import { GOAL_FOR_ENGINE, engineKeys, toMenuInput, type MenuExercise, type MenuInput, type MenuSource } from "./convert.ts";
import type { ExerciseOption, ItemDefaults } from "./draft.ts";
import { exerciseOptions, itemDefaults } from "./view.ts";

type Row = Record<string, unknown>;
type Page = PromiseLike<{ data: unknown; error: unknown }>;

const PAGE = 500; // DB が1回に返すのは1000件まで
const RECENT_DAYS = 35; // 体重・運動は直近2週間の比較だけに使うので、少し余裕を持たせて読む

async function readAll(page: (from: number, to: number) => Page): Promise<Row[]> {
  const out = new Map<string, Row>(); // 読んでいる間に記録が増えても、同じ行を2回数えない
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as Row[];
    for (const r of rows) out.set(String(r.id), r);
    if (rows.length < PAGE) return [...out.values()];
  }
}

function validTimeZone(v: unknown): string {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: String(v) });
    return v ? String(v) : "Asia/Tokyo";
  } catch {
    return "Asia/Tokyo";
  }
}

const readExercises = (client: SupabaseClient) =>
  Promise.all([
    readAll((a, b) => client.from("exercises").select(`${EXERCISE_COLUMNS}, push, pull, legs_front, posterior`).order("id").range(a, b)),
    readAll((a, b) => client.from("exercise_preferences").select(`id:exercise_id, ${PREFERENCE_COLUMNS}`).order("exercise_id").range(a, b)),
  ]);

function toMenuExercises(exercises: Row[], prefs: Row[]): MenuExercise[] {
  const groups = new Map(exercises.map((e) => [String(e.id), e]));
  return toExerciseItems(exercises, prefs).map((e) => {
    const g = groups.get(e.id) as Row;
    return {
      id: e.id,
      name: e.name,
      equipment: e.equipment,
      isOwn: e.isOwn,
      archived: e.archived,
      recordType: e.recordType,
      step: e.step,
      push: Number(g.push),
      pull: Number(g.pull),
      legsFront: Number(g.legs_front),
      posterior: Number(g.posterior),
    };
  });
}

/** 登録したメニューを直す画面で使う、選べる種目と初期値（記録は読まない） */
export async function loadMenuOptions(client: SupabaseClient): Promise<{ ok: true; data: { exercises: ExerciseOption[]; defaults: ItemDefaults } } | { ok: false; code: string }> {
  try {
    const [settings, [exercises, prefs]] = await Promise.all([client.from("user_settings").select("goal").maybeSingle(), readExercises(client)]);
    if (settings.error) throw settings.error;
    const list = toMenuExercises(exercises, prefs);
    const cfg = defaultSettings();
    const goal = settings.data?.goal as Goal | undefined;
    if (goal) cfg.goal = GOAL_FOR_ENGINE[goal];
    return { ok: true, data: { exercises: exerciseOptions(list, engineKeys(list)), defaults: itemDefaults(cfg) } };
  } catch {
    return { ok: false, code: "load_failed" };
  }
}

export async function loadMenuSource(client: SupabaseClient, now = new Date()): Promise<{ ok: true; data: MenuSource } | { ok: false; code: string }> {
  try {
    const profile = await client.from("profiles").select(`timezone, ${SCHEDULE_COLUMNS}`).maybeSingle();
    if (profile.error) throw profile.error;
    const timeZone = validTimeZone(profile.data?.timezone);
    const since = addDays(toLocalInputs(now.toISOString(), timeZone).date, -RECENT_DAYS);

    const [settings, [exercises, prefs], sessions, conditions, weights, activities] = await Promise.all([
      client.from("user_settings").select("goal, session_minutes, location").maybeSingle(),
      readExercises(client),
      readAll((a, b) =>
        client
          .from("workout_sessions")
          .select(`id, ended_at, workout_sets(${SET_COLUMNS})`)
          .not("ended_at", "is", null)
          .order("started_at")
          .order("id")
          .range(a, b),
      ),
      readAll((a, b) =>
        client
          .from("condition_logs")
          .select("id, kind, log_date, session_id, logged_at, sleep_hours, fatigue, soreness")
          .order("logged_at")
          .order("id")
          .range(a, b),
      ),
      readAll((a, b) => client.from("body_weights").select("id, measured_on, weight_kg").gte("measured_on", since).order("id").range(a, b)),
      readAll((a, b) => client.from("activities").select("id, done_on, minutes").gte("done_on", since).order("id").range(a, b)),
    ]);
    if (settings.error) throw settings.error;

    return {
      ok: true,
      data: {
        timeZone,
        goal: (settings.data?.goal as Goal | undefined) ?? null,
        sessionMinutes: (settings.data?.session_minutes as SessionMinutes | undefined) ?? null,
        schedule: scheduleFromRow(profile.data),
        location: (settings.data?.location as Location | undefined) ?? null,
        exercises: toMenuExercises(exercises, prefs),
        sessions: sessions.map((s) => ({
          id: String(s.id),
          endedAt: (s.ended_at as string | null) ?? null,
          sets: ((s.workout_sets ?? []) as Row[]).map(toSet),
        })),
        conditions: conditions.map(toLog),
        weights: weights.map((w) => ({ measuredOn: String(w.measured_on), weightKg: Number(w.weight_kg) })),
        activities: activities.map((a) => ({ doneOn: String(a.done_on), minutes: Number(a.minutes) })),
      },
    };
  } catch {
    return { ok: false, code: "load_failed" };
  }
}

export async function loadMenuInput(client: SupabaseClient, now = new Date()): Promise<{ ok: true; data: MenuInput } | { ok: false; code: string }> {
  const src = await loadMenuSource(client, now);
  return src.ok ? { ok: true, data: toMenuInput(src.data) } : src;
}

// 予定を読む日数。回復の目安は最長96時間（4日）先、そこから28日先まで探す。前後に少し余裕を持たせる
const SCHEDULE_DAYS = 35;

/** 今日の前の日から先の予定（繰り返しの個別の変更・削除は DB の calendar_items が反映する）と、今日から先の筋トレ記録 */
export async function loadSchedule(
  client: SupabaseClient,
  timeZone: string,
  now = new Date(),
): Promise<{ ok: true; data: Schedule } | { ok: false; code: string }> {
  const today = toLocalInputs(now.toISOString(), timeZone).date;
  try {
    const [items, workouts] = await Promise.all([
      client.rpc("calendar_items", { p_from: addDays(today, -1), p_to: addDays(today, SCHEDULE_DAYS) }).limit(1000),
      readAll((a, b) =>
        client.from("workout_sessions").select("id, started_at").gte("started_at", fromLocalInputs(today, "00:00", timeZone)).order("id").range(a, b),
      ),
    ]);
    // 1000件ちょうどなら、読めていない予定があるかもしれない（重なる候補を出さないため、失敗にする）
    if (items.error || (items.data ?? []).length >= 1000) return { ok: false, code: "load_failed" };
    return { ok: true, data: { rows: ((items.data ?? []) as Row[]).map(toRow), workoutStarts: workouts.map((w) => String(w.started_at)) } };
  } catch {
    return { ok: false, code: "load_failed" };
  }
}

export type LoadedProposal = { proposal: MenuProposal | EmptyProposal; input: MenuInput; source: MenuSource; schedule: Schedule };

/** 次のジムの候補日時と、候補ごとのメニュー（画面で使う、もとの記録と予定も一緒に返す） */
export async function loadMenuProposal(
  client: SupabaseClient,
  now = new Date(),
  availability?: Availability, // 省略なら本人の設定、それもなければ初期値
  minutes?: SessionMinutes | null, // 今回だけ使う「1回の時間」（手順3-5-②）
): Promise<{ ok: true; data: LoadedProposal } | { ok: false; code: string }> {
  const source = await loadMenuSource(client, now);
  if (!source.ok) return source;
  const schedule = await loadSchedule(client, source.data.timeZone, now);
  if (!schedule.ok) return schedule;
  const input = toMenuInput(minutes ? { ...source.data, sessionMinutes: minutes } : source.data);
  return { ok: true, data: { proposal: buildMenuProposal(input, schedule.data, now, availability ?? (source.data.schedule ? toAvailability(source.data.schedule) : DEFAULT_AVAILABILITY)), input, source: source.data, schedule: schedule.data } };
}
