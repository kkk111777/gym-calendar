// フェーズ1 手順7・8・9-1：本物のSupabaseで、RLS（守りの設定）が効いているかを2つのアカウントで確かめる。
// 手順8で、共通の37種目・器具・自分だけの刻み（exercise_preferences）の確認を足した。
// 2026-12-14（種目の追加A）で、共通57種目・4つの記録方法・自分の種目の重複防止の確認を足した。
// 手順9-1で、記録画面の保存・直す・消す・終える・再開・お気に入りの確認を足した。
// 手順9-2で、過去の記録（過去の日付で作る・足す・日時を変える・回を消す・一覧・前回の並び）の確認を足した。
// 手順9-3で、体重・体組成（身長・生年月・性別、1日1件の更新、筋肉の指標）の確認を足した。
// 手順9-4で、体調（前日チェック1日1つ・上書きの許し・ジムの後は自分の終えた回だけ）の確認を足した。
// 手順9-5で、運動記録（標準の種類・自由入力・自動変換・二重登録の防止・未来の日付）の確認を足した。
// フェーズ2 手順2-1でカレンダー（[16]）、手順2-3で予定の追加・直す・動かす・消す・元に戻す（[17]）の確認を足した。
// 手順2-4で、予定と記録のつなぎ（つなぐ・変更・外す・自動に戻す・元に戻す・同時操作・日付を変える前の確認）（[18]）を足した。
// 2026-12-20、ほかの日の予定を記録の日に動かしてつなぐ「延期」（[18-2]）を足した。
// 2026-12-23、ホームの前日チェックの案内（[19]）を足した。
// フェーズ3 手順3-2で、提案の計算に使う記録の読み込み（[20]）を足した。
// 手順3-3で、候補の日時に使う予定の読み込み（[21]）を足した。
// 手順3-4-②で、提案の登録（[22]）を足した。
//
// 使い方（gym-calendar フォルダで）：
//   node --env-file=.env.local --env-file=.env.test.local scripts/check-rls.mjs
//
// .env.test.local（GitHubに載らない）に次の4つを入れておく：
//   TEST_USER1_EMAIL / TEST_USER1_PASSWORD / TEST_USER2_EMAIL / TEST_USER2_PASSWORD
//
// やること：
//   1. アカウント1が、テスト用の記録を各表に1件ずつ作る
//   2. アカウント2が、それを 見る・足す・直す・消す を試す → 全部できないこと
//   3. ログインしていない人も、何もできないこと
//   4. 最後に、テストで作った記録を全部消す
// パスワードや鍵は画面に出さない。

import { createClient } from "@supabase/supabase-js";
// 記録画面と同じ部品で確かめる（Node.js が TypeScript の型を取り除いて読む）
import {
  closeSession,
  deleteSession,
  deleteSet,
  fetchRecentSets,
  getPreviousSets,
  listSessions,
  reopenSession,
  savePastSet,
  saveSet,
  setExercisePreference,
  setFavorite,
  updateSessionTime,
  updateSet,
} from "../src/lib/records/workout.ts";
import { deleteBodyRecord, saveBodyRecord, updateBodyProfile } from "../src/lib/body/data.ts";
import { deleteConditionLog, fetchConditionLogs, fetchLastSleep, saveConditionLog } from "../src/lib/condition/data.ts";
import { deleteActivity, fetchActivities, saveActivity } from "../src/lib/activity/data.ts";
import { fetchSettings, saveSettings, fetchSchedule, saveSchedule } from "../src/lib/settings/data.ts";
import { SCHEDULE_COLUMNS } from "../src/lib/settings/schedule.ts";
import {
  createOwnExercise,
  deleteOwnExercise,
  listOwnExercises,
  setOwnExerciseArchived,
  updateOwnExercise,
} from "../src/lib/exercises/own.ts";
import {
  createPlan,
  deletePlan,
  editPlan,
  findPlanOverlaps,
  getSeries,
  movePlan,
  undoMove,
} from "../src/lib/calendar/plans.ts";
import {
  linkBrokenBySessionTime,
  linkSession,
  linksBrokenByEdit,
  linksBrokenByMove,
  planChoicesFor,
  readLink,
  resetSessionLink,
  sessionChoicesFor,
  undoLink,
  unlinkSession,
} from "../src/lib/calendar/link-store.ts";
import { postponeAndLink, undoPostpone } from "../src/lib/calendar/postpone.ts";
import { loadDayBeforeGuide } from "../src/lib/calendar/day-before.ts";
import { loadMenuInput, loadMenuOptions, loadMenuProposal, loadMenuSource, loadSchedule } from "../src/lib/menu/load.ts";
import { buildMenuProposal } from "../src/lib/menu/candidates.ts";
import { toMenuInput } from "../src/lib/menu/convert.ts";
import { loadRegisteredMenu, registerProposal, updateRegisteredItems } from "../src/lib/menu/store.ts";
import { loadCalendarRange } from "../src/lib/calendar/data.ts";
import { buildProposal } from "../src/lib/engine/index.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const need = [
  "TEST_USER1_EMAIL",
  "TEST_USER1_PASSWORD",
  "TEST_USER2_EMAIL",
  "TEST_USER2_PASSWORD",
];
if (!url || !key || need.some((n) => !process.env[n])) {
  console.error("設定が足りません（.env.local と .env.test.local を確かめてください）");
  process.exit(1);
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const anon = createClient(url, key, opts);
const c1 = createClient(url, key, opts);
const c2 = createClient(url, key, opts);

let pass = 0;
let fail = 0;
function check(ok, label, detail = "") {
  if (ok) {
    pass++;
    console.log(`  OK   ${label}`);
  } else {
    fail++;
    console.log(`  NG   ${label}${detail ? `（${detail}）` : ""}`);
  }
}

// 何も返らない／エラーになる＝「できなかった」
const blocked = (r) => !!r.error || (Array.isArray(r.data) && r.data.length === 0);

async function signIn(client, n) {
  const { data, error } = await client.auth.signInWithPassword({
    email: process.env[`TEST_USER${n}_EMAIL`],
    password: process.env[`TEST_USER${n}_PASSWORD`],
  });
  if (error) {
    console.error(`アカウント${n}でログインできません：${error.message}`);
    process.exit(1);
  }
  return data.user.id;
}

// 共通の種目の番号（supabase/migrations/20261203000100_seed_exercises.sql）
const COMMON_BENCH = "00000000-0000-4000-8000-000000000001";
const COMMON_SQUAT = "00000000-0000-4000-8000-000000000003";

const tag = `RLSテスト_${Date.now()}`;
const made = {}; // アカウント1が作ったもの（後で消す）
let u2SessionId = null;
let u2Condition = null;
const pastSessions = []; // アカウント1が作った過去の回（後で消す）
const body = { day: "2000-02-01", profiles: {} }; // 手順9-3のテスト用（後で消す・元に戻す）
const condIds = { c1: [], c2: [] }; // 手順9-4のテストで作った体調（後で消す）
const actIds = { c1: [], c2: [] }; // 手順9-5のテストで作った運動記録（後で消す）
const scheduleBackup = { saved: false, row: null }; // 手順3-5-①：アカウント2の行ける日の設定（後で元に戻す）
const settingsBackup = { saved: false, row: null }; // 手順10：アカウント2の設定（後で元に戻す）
const ownIds = { c1: [], c2: [] }; // 種目の追加A：テストで作った自分の種目（後で消す）
const cal = { c1Events: [], c1Series: [], c2Events: [], c2Sessions: [] }; // フェーズ2：テストで作った予定・記録（後で消す）

async function main() {
  const u1 = await signIn(c1, 1);
  const u2 = await signIn(c2, 2);
  check(u1 !== u2, "2つのアカウントは別の人");

  // 終えていないトレーニングがあると、テスト用の回が作れない（1人1つまで）
  for (const [n, c] of [[1, c1], [2, c2]]) {
    const open = await c.from("workout_sessions").select("id").is("ended_at", null);
    if (open.data?.length) {
      throw new Error(`アカウント${n}に終えていないトレーニングがあります。記録画面で「トレーニングを終える」を押してから、もう一度実行してください`);
    }
  }

  // ---------- 1. アカウント1がテスト用の記録を作る ----------
  console.log("\n[1] アカウント1がテスト用の記録を作る");
  const id = () => crypto.randomUUID();
  made.exercise = id();
  made.session = id();
  made.set = id();
  made.condition = id();
  made.weight = id();
  made.activity = id();

  const steps = [
    ["exercises", { id: made.exercise, created_by: u1, name: tag, equipment: "dumbbell", push: 1 }],
    ["workout_sessions", { id: made.session, location: "gym", memo: tag }],
    ["workout_sets", { id: made.set, session_id: made.session, exercise_id: made.exercise, set_number: 1, weight_kg: 50, reps: 10 }],
    ["condition_logs", { id: made.condition, kind: "post_workout", session_id: made.session, fatigue: 3 }],
    // 実際の記録とぶつからないよう、昔の日付を使う
    ["body_weights", { id: made.weight, measured_on: "2000-01-01", weight_kg: 60 }],
    ["activities", { id: made.activity, done_on: "2000-01-01", activity_code: "other", custom_name: tag, minutes: 30, intensity: 2 }],
    // 共通の種目（ベンチプレス）に、アカウント1だけの刻みを付ける
    ["exercise_preferences", { exercise_id: COMMON_BENCH, weight_step_kg: 1.25 }],
  ];
  for (const [table, row] of steps) {
    const r = await c1.from(table).insert(row).select(table === "exercise_preferences" ? "exercise_id" : "id");
    if (table === "exercise_preferences") made.pref = !r.error;
    check(!r.error && r.data?.length === 1, `${table} に作れた`, r.error?.message);
    if (r.error) throw new Error("テスト用の記録が作れないので中止します");
  }

  // ---------- 2. アカウント2がアカウント1の記録をいじる ----------
  console.log("\n[2] アカウント2が、アカウント1の記録を 見る・直す・消す");
  const targets = [
    ["exercises", made.exercise, { name: "書き換え" }],
    ["workout_sessions", made.session, { memo: "書き換え" }],
    ["workout_sets", made.set, { reps: 99 }],
    ["condition_logs", made.condition, { fatigue: 5 }],
    ["body_weights", made.weight, { weight_kg: 99 }],
    ["activities", made.activity, { minutes: 99 }],
  ];
  for (const [table, rowId, change] of targets) {
    check(blocked(await c2.from(table).select("*").eq("id", rowId)), `${table}：見られない`);
    check(blocked(await c2.from(table).update(change).eq("id", rowId).select("id")), `${table}：直せない`);
    check(blocked(await c2.from(table).delete().eq("id", rowId).select("id")), `${table}：消せない`);
  }
  check(blocked(await c2.from("profiles").select("*").eq("id", u1)), "profiles：アカウント1を見られない");
  check(blocked(await c2.from("profiles").update({ display_name: "書き換え" }).eq("id", u1).select("id")), "profiles：アカウント1を直せない");
  check(blocked(await c2.from("user_settings").select("*").eq("user_id", u1)), "user_settings：アカウント1を見られない");
  check(blocked(await c2.from("exercise_preferences").select("*").eq("user_id", u1)), "exercise_preferences：見られない");
  check(blocked(await c2.from("exercise_preferences").update({ weight_step_kg: 5 }).eq("user_id", u1).select("user_id")), "exercise_preferences：直せない");
  check(blocked(await c2.from("exercise_preferences").delete().eq("user_id", u1).select("user_id")), "exercise_preferences：消せない");

  console.log("\n[3] アカウント2が、アカウント1の名前で記録を足す");
  const asU1 = [
    ["workout_sessions", { user_id: u1, location: "gym" }],
    ["workout_sets", { user_id: u1, session_id: made.session, exercise_id: made.exercise, set_number: 2, weight_kg: 50, reps: 10 }],
    ["condition_logs", { user_id: u1, kind: "day_before", fatigue: 3 }],
    ["body_weights", { user_id: u1, measured_on: "2000-01-02", weight_kg: 60 }],
    ["activities", { user_id: u1, done_on: "2000-01-02", activity_code: "other", custom_name: tag, minutes: 30, intensity: 2 }],
    ["exercises", { created_by: u1, name: `${tag}_2`, equipment: "machine", push: 1 }],
    ["exercise_preferences", { user_id: u1, exercise_id: COMMON_SQUAT, weight_step_kg: 5 }],
    ["user_settings", { user_id: u1, goal: "fitness", experience: "none", session_minutes: 60, weekly_sessions: 2, location: "gym" }],
    ["profiles", { id: u1 }],
  ];
  for (const [table, row] of asU1) {
    check(!!(await c2.from(table).insert(row)).error, `${table}：足せない`);
  }

  console.log("\n[4] アカウント2が、自分の名前でアカウント1の物につなぐ");
  check(
    !!(await c2.from("workout_sets").insert({ session_id: made.session, exercise_id: made.exercise, set_number: 3, weight_kg: 50, reps: 10 })).error,
    "アカウント1のトレーニングに自分のセットを入れられない",
  );
  check(
    !!(await c2.from("condition_logs").insert({ kind: "post_workout", session_id: made.session, fatigue: 3 })).error,
    "アカウント1のトレーニングに自分の体調をつなげない",
  );
  // 自分のトレーニングを作り、そこでアカウント1の種目を使おうとする
  u2SessionId = crypto.randomUUID();
  const s2 = await c2.from("workout_sessions").insert({ id: u2SessionId, location: "home", memo: tag });
  check(!s2.error, "（準備）アカウント2が自分のトレーニングを作れる", s2.error?.message);
  check(
    !!(await c2.from("workout_sets").insert({ session_id: u2SessionId, exercise_id: made.exercise, set_number: 1, weight_kg: 10, reps: 10 })).error,
    "アカウント1が作った種目は使えない",
  );
  check(
    !!(await c2.from("exercise_preferences").insert({ exercise_id: made.exercise, weight_step_kg: 1 })).error,
    "アカウント1が作った種目に自分の刻みを付けられない",
  );

  console.log("\n[5] 共通の種目・自分の土台");
  check(!!(await c2.from("exercises").insert({ created_by: null, name: `${tag}_共通`, equipment: "machine", push: 1 })).error, "共通の種目は作れない");
  const commonEdit = await c2.from("exercises").update({ name: "書き換え" }).is("created_by", null).select("id");
  check(blocked(commonEdit), "共通の種目は直せない");
  check(blocked(await c2.from("exercises").delete().is("created_by", null).select("id")), "共通の種目は消せない");
  check(!!(await c2.from("profiles").delete().eq("id", u2)).error, "自分の profiles も消せない（退会時だけ消える）");
  check(!!(await c2.from("user_settings").delete().eq("user_id", u2)).error, "自分の user_settings も消せない");

  console.log("\n[6] ログインしていない人");
  for (const table of ["profiles", "user_settings", "exercises", "exercise_preferences", "workout_sessions", "workout_sets", "condition_logs", "body_weights", "activities"]) {
    check(blocked(await anon.from(table).select("*").limit(1)), `${table}：見られない`);
  }
  check(!!(await anon.from("workout_sessions").insert({ location: "gym" })).error, "記録を足せない");
  check(!!(await anon.from("body_weights").insert({ measured_on: "2000-01-03", weight_kg: 60 })).error, "体重を足せない");

  console.log("\n[7] 共通の57種目と、過去の記録との整合");
  for (const [n, c] of [[1, c1], [2, c2]]) {
    const all = await c.from("exercises").select("id, equipment, for_gym, for_home, weight_step_kg").is("created_by", null);
    const rows = all.data ?? [];
    check(rows.length === 57, `アカウント${n}：共通の種目が57件見える`, `${rows.length}件`);
    check(rows.filter((r) => r.for_gym).length === 57 && rows.filter((r) => r.for_home).length === 19, `アカウント${n}：ジム57・自宅19`);
  }
  const common = (await c1.from("exercises").select("equipment, weight_step_kg").is("created_by", null)).data ?? [];
  check(common.filter((r) => r.equipment === "dumbbell").every((r) => Number(r.weight_step_kg) === 1), "ダンベルは全部1kg刻み");
  check(common.filter((r) => r.equipment !== "dumbbell").every((r) => Number(r.weight_step_kg) === 2.5), "ダンベル以外は全部2.5kg刻み");
  const home0 = (await c1.from("exercises").select("id").is("created_by", null).eq("for_home", true).eq("equipment", "bodyweight")).data ?? [];
  check(home0.length === 8, "自宅でダンベルがない人は自重の8種目（プランクを含む）", `${home0.length}件`);
  check(!!(await c1.from("exercises").update({ equipment: "barbell" }).eq("id", made.exercise).select("id")).error, "記録がある自分の種目は、器具を変えられない");
  check(!!(await c1.from("exercises").delete().eq("id", made.exercise)).error, "記録がある自分の種目は、消せない");
  const arch = await c1.from("exercises").update({ archived_at: new Date().toISOString() }).eq("id", made.exercise).select("id");
  check(!arch.error && arch.data?.length === 1, "記録がある自分の種目は、しまえる", arch.error?.message);
  const joined = await c1.from("workout_sets").select("id, exercises(name)").eq("id", made.set);
  check(joined.data?.[0]?.exercises?.name === tag, "しまっても、記録から種目が見える");
  const unarch = await c1.from("exercises").update({ archived_at: null }).eq("id", made.exercise).select("id");
  check(!unarch.error && unarch.data?.length === 1, "しまった種目を戻せる");
  const own = await c1.from("exercise_preferences").select("weight_step_kg").eq("exercise_id", COMMON_BENCH);
  check(Number(own.data?.[0]?.weight_step_kg) === 1.25, "アカウント1は自分の刻みが見える");

  console.log("\n[8] 記録画面のしくみ（二重登録・他人の記録・空の回）");
  const rec = (setId, sessionId, client, exerciseId = COMMON_BENCH, weightKg = 60, reps = 10) =>
    saveSet(client, { setId, sessionId, location: "gym", exerciseId, weightKg, reps, rir: null, isUnusual: false });
  const s1 = crypto.randomUUID();
  const r1 = await rec(s1, made.session, c1);
  check(r1.ok && r1.data.set_number === 1, "アカウント1：続きの回にセットを保存できる", r1.ok ? "" : r1.code);
  const r1again = await rec(s1, made.session, c1, COMMON_BENCH, 99, 99);
  check(r1again.ok && r1again.data.id === s1 && r1again.data.weight_kg === 60, "同じ番号で送り直しても1件のまま");
  const cnt = await c1.from("workout_sets").select("id").eq("session_id", made.session).eq("exercise_id", COMMON_BENCH);
  check(cnt.data?.length === 1, "ベンチのセットは1件だけ");
  const other = await rec(crypto.randomUUID(), crypto.randomUUID(), c1);
  check(!other.ok && other.code === "another_session_open", "終えていない回があると、別の回は作れない（回の二重登録なし）");

  check((await rec(crypto.randomUUID(), made.session, c2)).code === "session_not_found", "アカウント2：他人の回にセットを入れられない");
  const d2 = await deleteSet(c2, s1);
  check(d2.ok && d2.data.deleted === false, "アカウント2：他人のセットを消せない");
  check(!(await updateSet(c2, s1, { weightKg: 1, reps: 1, rir: null, isUnusual: false })).ok, "アカウント2：他人のセットを直せない");
  check(!(await closeSession(c2, made.session, "now")).ok, "アカウント2：他人の回を終えられない");
  check(!(await reopenSession(c2, made.session)).ok, "アカウント2：他人の回を再開できない");

  // 2人が同時に保存しても混ざらない
  const [a1, a2] = await Promise.all([
    rec(crypto.randomUUID(), made.session, c1, COMMON_BENCH, 62.5, 8),
    rec(crypto.randomUUID(), u2SessionId, c2, COMMON_BENCH, 40, 12),
  ]);
  check(a1.ok && a2.ok && a1.data.set_number === 2 && a2.data.set_number === 1, "2人が同時に保存しても、それぞれの回に入る");
  const p2 = await getPreviousSets(c2, COMMON_BENCH, null);
  check(p2.ok && p2.data?.sets.every((x) => x.weight_kg === 40), "アカウント2の「前回」にアカウント1の記録は出ない");
  const p1 = await getPreviousSets(c1, COMMON_BENCH, null);
  check(p1.ok && p1.data?.sets.length === 2 && p1.data.sets[1].weight_kg === 62.5, "アカウント1の「前回」は自分の2セット（番号順）");

  // 直す
  const up = await updateSet(c1, s1, { weightKg: 61, reps: 9, rir: 2, isUnusual: true });
  check(up.ok && up.data.weight_kg === 61 && up.data.rir === 2, "自分のセットを直せる");

  // お気に入り
  check((await setFavorite(c1, COMMON_SQUAT, true)).ok, "お気に入りにできる（刻みは空のまま）");
  check((await setFavorite(c1, COMMON_BENCH, true)).ok, "刻みを持つ種目もお気に入りにできる");
  const benchPref = await c1.from("exercise_preferences").select("weight_step_kg, is_favorite").eq("exercise_id", COMMON_BENCH);
  check(Number(benchPref.data?.[0]?.weight_step_kg) === 1.25 && benchPref.data?.[0]?.is_favorite === true, "お気に入りにしても自分の刻みは消えない");
  check(blocked(await c2.from("exercise_preferences").select("*").eq("user_id", u1)), "アカウント2：他人のお気に入りは見えない");
  check(blocked(await c2.from("exercise_preferences").update({ is_favorite: false }).eq("user_id", u1).select("user_id")), "アカウント2：他人のお気に入りは直せない");
  check(!(await setFavorite(c2, made.exercise, true)).ok, "アカウント2：他人の種目はお気に入りにできない");

  // 終える・再開
  check((await closeSession(c1, made.session, "now")).ok, "トレーニングを終えられる");
  check((await rec(crypto.randomUUID(), made.session, c1)).code === "session_ended", "終えた回にはセットを入れられない");
  const ro = await reopenSession(c1, made.session);
  check(ro.ok && ro.data.ended_at === null, "間違えて終えた回を再開できる");

  // 空になった回：入れ物だけ消え、体調の記録は残る
  const dA = await deleteSet(c2, a2.data.id);
  check(dA.ok && dA.data.sessionDeleted === true, "最後のセットを消すと、空の回の入れ物も消える");
  const gone = await c2.from("workout_sessions").select("id").eq("id", u2SessionId);
  check(gone.data?.length === 0, "空の回はもうない");
  const ns = crypto.randomUUID();
  const nsSet = await rec(crypto.randomUUID(), ns, c2);
  const cond = await c2.from("condition_logs").insert({ kind: "post_workout", session_id: ns, fatigue: 2 }).select("id");
  u2Condition = cond.data?.[0]?.id ?? null;
  const dB = nsSet.ok ? await deleteSet(c2, nsSet.data.id) : null;
  const condLeft = await c2.from("condition_logs").select("session_id").eq("id", u2Condition);
  check(dB?.ok && dB.data.sessionDeleted && condLeft.data?.length === 1 && condLeft.data[0].session_id === null, "空の回を消しても、その回の体調の記録は残る");
  check((await c1.from("workout_sets").select("id").eq("session_id", made.session)).data?.length === 3, "アカウント1のセットは消えていない");

  console.log("\n[8-2] 過去の記録（手順9-2）");
  // 実際の記録とまざらないよう、2000年の日付を使う
  const P = crypto.randomUUID();
  pastSessions.push(P);
  const pStart = "2000-01-05T01:00:00.000Z";
  const pEnd = "2000-01-05T02:00:00.000Z";
  const past = (client, setId, sessionId, startedAt = null, endedAt = null, weightKg = 30) =>
    savePastSet(client, { setId, sessionId, startedAt, endedAt, location: "gym", exerciseId: COMMON_BENCH, weightKg, reps: 10, rir: null, isUnusual: false });
  const ps1 = crypto.randomUUID();
  const pr1 = await past(c1, ps1, P, pStart, pEnd);
  check(pr1.ok && pr1.data.set_number === 1, "過去の日付で回を作って、セットを保存できる", pr1.ok ? "" : pr1.code);
  const pr1again = await past(c1, ps1, P, pStart, pEnd, 99);
  check(pr1again.ok && pr1again.data.id === ps1 && pr1again.data.weight_kg === 30, "同じ番号で送り直しても1件のまま");
  check((await c1.from("workout_sessions").select("id").eq("id", P)).data?.length === 1, "過去の回は1つだけ");
  const pr2 = await past(c1, crypto.randomUUID(), P);
  check(pr2.ok && pr2.data.set_number === 2, "過去の回にセットを足せる（番号は続き）");
  const pr3 = await savePastSet(c1, { setId: crypto.randomUUID(), sessionId: P, startedAt: null, endedAt: null, location: "gym", exerciseId: COMMON_SQUAT, weightKg: 40, reps: 8, rir: 2, isUnusual: false });
  check(pr3.ok && pr3.data.set_number === 1, "過去の回に別の種目を足せる");
  check((await past(c1, crypto.randomUUID(), crypto.randomUUID(), "2999-01-01T00:00:00Z", "2999-01-01T01:00:00Z")).code === "future_time", "未来の日付では作れない");
  check((await past(c1, crypto.randomUUID(), crypto.randomUUID(), pEnd, pStart)).code === "bad_time", "終了が開始より前では作れない");
  check((await past(c1, crypto.randomUUID(), made.session)).code === "session_open", "終えていない回には、過去の記録の画面から足せない");
  check((await updateSessionTime(c1, made.session, pStart, pEnd)).code === "session_open", "終えていない回の日時は変えられない");

  // 他人
  check((await past(c2, crypto.randomUUID(), P, pStart, pEnd)).code === "session_not_found", "アカウント2：他人の過去の回に足せない");
  check(!(await updateSessionTime(c2, P, "2000-01-03T01:00:00Z", "2000-01-03T02:00:00Z")).ok, "アカウント2：他人の回の日時を変えられない");
  const del2 = await deleteSession(c2, P);
  check(del2.ok && del2.data.deleted === false, "アカウント2：他人の回を消せない");
  check((await c1.from("workout_sets").select("id").eq("session_id", P)).data?.length === 3, "アカウント1の過去の回はそのまま");

  // 一覧（2000-01-06 より前＝テストの回が先頭）
  const cursor = { startedAt: "2000-01-06T00:00:00.000Z", id: "ffffffff-ffff-4fff-bfff-ffffffffffff" };
  const l1 = await listSessions(c1, 20, cursor);
  check(l1.ok && l1.data.items[0]?.id === P && l1.data.items[0].setCount === 3 && l1.data.items[0].exerciseIds.length === 2, "一覧に過去の回が出る（種目数・セット数）");
  const l2 = await listSessions(c2, 20, cursor);
  check(l2.ok && !l2.data.items.some((x) => x.id === P), "アカウント2の一覧にアカウント1の回は出ない");

  // 「前回」は回の日時の順（2000年の回を後から保存しても、今日の回が前回）
  const pv = await getPreviousSets(c1, COMMON_BENCH, null);
  check(pv.ok && pv.data && pv.data.sets.every((x) => x.session_id === made.session), "前回は回の日時で決まる（後から足した昔の回は前回にならない）");
  const pvBefore = await getPreviousSets(c1, COMMON_BENCH, null, "2000-01-05T12:00:00Z");
  check(pvBefore.ok && pvBefore.data?.sets.length === 2 && pvBefore.data.sets.every((x) => x.session_id === P), "その日より前の前回を出せる");
  const pv2 = await getPreviousSets(c2, COMMON_BENCH, null, "2000-01-05T12:00:00Z");
  check(pv2.ok && pv2.data === null, "アカウント2の前回にアカウント1の過去の回は出ない");

  // 日時を変える
  const mv = await updateSessionTime(c1, P, "2000-01-04T01:00:00.000Z", "2000-01-04T02:30:00.000Z");
  check(mv.ok && new Date(mv.data.started_at).toISOString() === "2000-01-04T01:00:00.000Z", "過去の回の日時を変えられる");
  const soon = (h) => new Date(Date.now() + h * 3600e3).toISOString();
  check((await updateSessionTime(c1, P, soon(-1), soon(1))).code === "future_time", "未来の日時には変えられない");

  // 最後のセットを消すと回も消える
  const P2 = crypto.randomUUID();
  pastSessions.push(P2);
  const one = await past(c1, crypto.randomUUID(), P2, "2000-01-02T01:00:00Z", "2000-01-02T02:00:00Z");
  const dOne = one.ok ? await deleteSet(c1, one.data.id) : null;
  check(dOne?.ok && dOne.data.sessionDeleted === true, "過去の回の最後のセットを消すと、回も消える");

  // 回をまるごと消す
  const dP = await deleteSession(c1, P);
  check(dP.ok && dP.data.deleted === true, "過去の回をまるごと消せる");
  check((await c1.from("workout_sets").select("id").eq("session_id", P)).data?.length === 0, "消した回のセットも消えている");

  // ログインしていない人
  check(!!(await anon.rpc("recent_workout_sets", { p_limit: 10 })).error, "未ログイン：最近のセットを読めない");
  check(!!(await anon.rpc("delete_workout_session", { p_session_id: made.session })).error, "未ログイン：回を消せない");
  check(!!(await anon.rpc("update_workout_session_time", { p_session_id: made.session, p_started_at: pStart, p_ended_at: pEnd })).error, "未ログイン：日時を変えられない");

  console.log("\n[10] 体重・体組成（手順9-3）");
  {
  body.u1 = u1;
  body.u2 = u2;
  for (const [n, c, uid] of [[1, c1, u1], [2, c2, u2]]) {
    const p = await c.from("profiles").select("height_cm, birth_month, sex").eq("id", uid).single();
    if (p.error) throw new Error(`アカウント${n}の設定を読めません`);
    body.profiles[n] = p.data;
  }
  check((await updateBodyProfile(c1, u1, { heightCm: 170, birthMonth: "1990-05-01", sex: "male" })).ok, "自分の身長・生年月・性別を保存できる");
  check(!(await updateBodyProfile(c2, u1, { heightCm: 150, birthMonth: "1980-01-01", sex: "female" })).ok, "アカウント2：他人の身長・生年月・性別を直せない");
  check(blocked(await c2.from("profiles").select("height_cm, birth_month, sex").eq("id", u1)), "アカウント2：他人の身長・生年月・性別を見られない");
  check(blocked(await anon.from("profiles").select("height_cm, sex")), "未ログイン：身長・性別を見られない");
  const bp1 = await c1.from("profiles").select("height_cm, birth_month, sex").eq("id", u1).single();
  check(Number(bp1.data?.height_cm) === 170 && bp1.data?.birth_month === "1990-05-01" && bp1.data?.sex === "male", "保存した設定が読める（アカウント2が直そうとしても変わらない）");

  const b1 = await saveBodyRecord(c1, body.day, {
    weight_kg: 70,
    body_fat_pct: 20,
    height_cm: 170,
    device_maker: "tanita",
    device_model: "TEST",
    muscles: { smi: { value: 8.5 }, muscle_mass_kg: { value: 52, scale_verdict: "normal" } },
  });
  check(b1.ok && b1.data.muscles.length === 2, "体重・体脂肪率・身長・機器・筋肉の指標2つを1回で保存できる", b1.ok ? "" : b1.code);
  if (!b1.ok) throw new Error("体重を保存できませんでした（SQLを実行したか確かめてください）");
  body.u1Id = b1.data.id;
  const b2 = await saveBodyRecord(c1, body.day, { body_fat_pct: 19.5 });
  check(
    b2.ok && b2.data.id === b1.data.id && b2.data.weightKg === 70 && b2.data.bodyFatPct === 19.5 && b2.data.heightCm === 170 && b2.data.muscles.length === 2,
    "同じ日にもう一度：送った項目だけ変わり、ほかは残る（1日1件のまま）",
  );
  const b3 = await saveBodyRecord(c1, body.day, { muscles: { smi: null }, device_model: null });
  check(
    b3.ok && b3.data.muscles.map((m) => m.kind).join() === "muscle_mass_kg" && b3.data.deviceModel === null && b3.data.deviceMaker === "tanita",
    "null を送った項目だけ消える（SMIと機種名）",
  );
  check((await saveBodyRecord(c1, "2999-01-01", { weight_kg: 60 })).code === "future_date", "未来の日付は保存できない");
  check((await saveBodyRecord(c1, "2000-02-02", { body_fat_pct: 20 })).code === "weight_required", "新しい日は体重がないと保存できない");
  check((await saveBodyRecord(c1, body.day, { muscles: { muscle_mass_kg: { value: 75 } } })).code === "muscle_over_weight", "筋肉量が体重以上は保存できない");
  const cnt = await c1.from("body_weights").select("id").eq("measured_on", body.day);
  check(cnt.data?.length === 1, "その日の記録は1件だけ");

  const mv = (await c1.from("body_muscle_values").select("id").eq("body_weight_id", body.u1Id)).data?.[0]?.id;
  check(!!mv, "筋肉の値が読める（自分）");
  check(blocked(await c2.from("body_muscle_values").select("*").eq("id", mv)), "アカウント2：他人の筋肉の値を見られない");
  check(blocked(await c2.from("body_weights").select("*").eq("id", body.u1Id)), "アカウント2：他人の体重を見られない");
  check(blocked(await c2.from("body_muscle_values").update({ value: 10 }).eq("id", mv).select("id")), "アカウント2：他人の筋肉の値を直せない");
  check(blocked(await c2.from("body_muscle_values").delete().eq("id", mv).select("id")), "アカウント2：他人の筋肉の値を消せない");
  check(!!(await c2.from("body_muscle_values").insert({ body_weight_id: body.u1Id, kind: "smi", value: 8 })).error, "アカウント2：他人の測定に筋肉の値を足せない");
  check(
    !!(await c2.from("body_muscle_values").insert({ user_id: u1, body_weight_id: body.u1Id, kind: "smi", value: 8 })).error,
    "アカウント2：持ち主を偽っても足せない",
  );
  const d2 = await deleteBodyRecord(c2, body.u1Id);
  check(!d2.ok || !d2.data.deleted, "アカウント2：他人の測定を消せない");
  const o2 = await saveBodyRecord(c2, body.day, { weight_kg: 55 });
  body.u2Id = o2.ok ? o2.data.id : null;
  check(o2.ok && o2.data.id !== body.u1Id, "アカウント2が同じ日に保存しても、自分の記録が別にできるだけ");
  const still = await c1.from("body_weights").select("weight_kg").eq("id", body.u1Id).single();
  check(Number(still.data?.weight_kg) === 70, "アカウント1の記録は変わっていない");
  check(blocked(await anon.from("body_muscle_values").select("*")), "未ログイン：筋肉の値を見られない");
  check(!!(await anon.rpc("save_body_record", { p_measured_on: body.day, p_patch: { weight_kg: 60 } })).error, "未ログイン：保存できない");
  check(!!(await anon.from("body_muscle_values").insert({ body_weight_id: body.u1Id, kind: "smi", value: 8 })).error, "未ログイン：筋肉の値を足せない");

  const del = await deleteBodyRecord(c1, body.u1Id);
  const leftM = await c1.from("body_muscle_values").select("id").eq("body_weight_id", body.u1Id);
  check(del.ok && del.data.deleted && leftM.data?.length === 0, "自分の測定を消すと、その日の筋肉の値も消える");
  if (del.ok && del.data.deleted) body.u1Id = null;
  }

  console.log("\n[11] 体調（手順9-4）");
  {
  const DAY = "2000-03-01";
  // ジムの後をつけるための、終えた回（2000年）
  const S = crypto.randomUUID();
  const ins = await c1.from("workout_sessions").insert({ id: S, location: "gym", started_at: "2000-03-01T01:00:00Z", ended_at: "2000-03-01T02:00:00Z", memo: tag });
  if (ins.error) throw new Error("体調テスト用の回を作れません");
  pastSessions.push(S);

  const d1 = await saveConditionLog(c1, { kind: "day_before", logDate: DAY }, { sleepHours: 7, fatigue: 2, soreness: null }, false);
  check(d1.ok && d1.data.logDate === DAY && d1.data.sleepHours === 7, "前日チェックを保存できる", d1.ok ? "" : d1.code);
  if (!d1.ok) throw new Error("体調を保存できませんでした（SQLを実行したか確かめてください）");
  condIds.c1.push(d1.data.id);
  check((await saveConditionLog(c1, { kind: "day_before", logDate: DAY }, { sleepHours: 6, fatigue: null, soreness: null }, false)).code === "already_exists", "同じ日に許しなしで保存→「もう記録がある」で止まる");
  const d2 = await saveConditionLog(c1, { kind: "day_before", logDate: DAY }, { sleepHours: 6.5, fatigue: 4, soreness: 3 }, true);
  check(d2.ok && d2.data.id === d1.data.id && d2.data.sleepHours === 6.5 && d2.data.fatigue === 4 && d2.data.soreness === 3, "許しつきで上書き（同じ記録が変わる）");
  check((await c1.from("condition_logs").select("id").eq("kind", "day_before").eq("log_date", DAY)).data?.length === 1, "その日の前日チェックは1つだけ");
  check((await saveConditionLog(c1, { kind: "day_before", logDate: "2999-01-01" }, { sleepHours: 7, fatigue: null, soreness: null }, false)).code === "future_date", "未来の日付は保存できない");
  check((await saveConditionLog(c1, { kind: "day_before", logDate: "2000-03-02" }, { sleepHours: null, fatigue: null, soreness: null }, false)).code === "empty_condition", "何も入っていないと保存できない");
  check(!(await saveConditionLog(c1, { kind: "day_before", logDate: "2000-03-02" }, { sleepHours: 6.3, fatigue: null, soreness: null }, false)).ok, "睡眠は0.5時間きざみ");

  const p1 = await saveConditionLog(c1, { kind: "post_workout", sessionId: S }, { sleepHours: null, fatigue: 3, soreness: 2 }, false);
  check(p1.ok && p1.data.sessionId === S && p1.data.logDate === null && p1.data.sessionStartedAt !== null, "ジムの後を、終えた回に保存できる", p1.ok ? "" : p1.code);
  if (p1.ok) condIds.c1.push(p1.data.id);
  check((await saveConditionLog(c1, { kind: "post_workout", sessionId: S }, { sleepHours: null, fatigue: 5, soreness: null }, false)).code === "already_exists", "同じ回にもう一度（許しなし）→止まる");
  const p2 = await saveConditionLog(c1, { kind: "post_workout", sessionId: S }, { sleepHours: 8, fatigue: 5, soreness: null }, true);
  check(p2.ok && p1.ok && p2.data.id === p1.data.id && p2.data.fatigue === 5 && p2.data.soreness === null, "同じ回に許しつきで上書き");

  // アカウント2
  check(blocked(await c2.from("condition_logs").select("*").eq("id", d1.data.id)), "アカウント2：他人の体調を見られない");
  check(blocked(await c2.from("condition_logs").update({ fatigue: 1 }).eq("id", d1.data.id).select("id")), "アカウント2：他人の体調を直せない");
  const del2 = await deleteConditionLog(c2, d1.data.id);
  check(!del2.ok || !del2.data.deleted, "アカウント2：他人の体調を消せない");
  check((await saveConditionLog(c2, { kind: "post_workout", sessionId: S }, { sleepHours: null, fatigue: 1, soreness: null }, true)).code === "session_not_found", "アカウント2：他人の回に体調をつけられない（上書きの許しつきでも）");
  check(!!(await c2.from("condition_logs").insert({ user_id: u1, kind: "day_before", log_date: "2000-03-03", fatigue: 1 })).error, "アカウント2：持ち主を偽って足せない");
  const o2 = await saveConditionLog(c2, { kind: "day_before", logDate: DAY }, { sleepHours: null, fatigue: 1, soreness: null }, false);
  if (o2.ok) condIds.c2.push(o2.data.id);
  check(o2.ok && o2.data.id !== d1.data.id, "アカウント2が同じ日に保存しても、自分の記録が別にできるだけ");
  const still = await c1.from("condition_logs").select("fatigue, sleep_hours").eq("id", d1.data.id).single();
  check(still.data?.fatigue === 4 && Number(still.data?.sleep_hours) === 6.5, "アカウント1の体調は変わっていない");

  // ログインしていない人
  check(blocked(await anon.from("condition_logs").select("*")), "未ログイン：体調を見られない");
  check(
    !!(await anon.rpc("save_condition_log", { p_kind: "day_before", p_log_date: DAY, p_session_id: null, p_sleep_hours: 7, p_fatigue: null, p_soreness: null, p_overwrite: true })).error,
    "未ログイン：体調を保存できない",
  );

  // 一覧と前回の睡眠
  const list = await fetchConditionLogs(c1, 1000);
  check(list.ok && list.data.some((l) => l.id === d1.data.id) && list.data.every((l) => !condIds.c2.includes(l.id)), "一覧には自分の体調だけ出る");
  const ls = await fetchLastSleep(c1);
  check(ls.ok && typeof ls.data === "number", "前回の睡眠を読める");

  const own = await deleteConditionLog(c1, d1.data.id);
  check(own.ok && own.data.deleted, "自分の体調は消せる");
  }

  console.log("\n[12] 運動記録（手順9-5）");
  {
  const DAY = "2000-04-01";
  const act = (over = {}) => ({
    id: crypto.randomUUID(), doneOn: DAY, code: "walking", customName: null, customGroup: null, minutes: 30, intensity: 1, ...over,
  });
  const a1in = act({ minutes: 45, intensity: 2 });
  const a1 = await saveActivity(c1, a1in);
  check(a1.ok && a1.data.code === "walking" && a1.data.minutes === 45 && a1.data.intensity === 2, "標準の種類で記録できる", a1.ok ? "" : a1.code);
  if (!a1.ok) throw new Error("運動記録を保存できませんでした（SQLを実行したか確かめてください）");
  actIds.c1.push(a1.data.id);
  const again = await saveActivity(c1, a1in);
  const cntSame = await c1.from("activities").select("id").eq("id", a1in.id);
  check(again.ok && again.data.id === a1.data.id && cntSame.data?.length === 1, "同じ番号で送り直しても1件のまま（二重登録しない）");
  const twice = await saveActivity(c1, act({ minutes: 45, intensity: 2 }));
  if (twice.ok) actIds.c1.push(twice.data.id);
  check(twice.ok && twice.data.id !== a1.data.id, "別の番号なら、同じ日・同じ運動をもう1件記録できる");
  const fixed = await saveActivity(c1, { ...a1in, minutes: 50, intensity: 3 });
  check(fixed.ok && fixed.data.id === a1.data.id && fixed.data.minutes === 50 && fixed.data.intensity === 3, "直せる（分・きつさ）");

  const c = await saveActivity(c1, act({ code: "other", customName: "　ボルダリング ", customGroup: "sports" }));
  if (c.ok) actIds.c1.push(c.data.id);
  check(c.ok && c.data.code === "other" && c.data.customName === "ボルダリング" && c.data.customGroup === "sports", "自由入力：空白を取り、グループも保存", c.ok ? "" : c.code);
  const cg = await saveActivity(c1, act({ code: "other", customName: "縄跳び" }));
  if (cg.ok) actIds.c1.push(cg.data.id);
  check(cg.ok && cg.data.customGroup === "other", "自由入力でグループなし→「その他」");
  const conv = await saveActivity(c1, act({ code: "other", customName: " ランニング ", customGroup: "sports" }));
  if (conv.ok) actIds.c1.push(conv.data.id);
  check(conv.ok && conv.data.code === "running" && conv.data.customName === null && conv.data.customGroup === null, "標準の名前と同じ→標準のランニング（標準のグループ優先）");
  const amb = await saveActivity(c1, act({ code: "other", customName: "サッカー" }));
  if (amb.ok) actIds.c1.push(amb.data.id);
  check(amb.ok && amb.data.code === "other" && amb.data.customName === "サッカー", "曖昧な名前（サッカー）は変えない");

  check((await saveActivity(c1, act({ code: "other", customName: "  " }))).code === "custom_name_required", "自由入力の名前が空白だけ→止まる");
  check(!(await saveActivity(c1, act({ code: "jogging" }))).ok, "決めた札以外の種類は止まる");
  check(!(await saveActivity(c1, act({ minutes: 0 }))).ok && !(await saveActivity(c1, act({ minutes: 601 }))).ok, "0分・601分は止まる");
  check(!(await saveActivity(c1, act({ intensity: 4 }))).ok && !(await saveActivity(c1, act({ intensity: null }))).ok, "きつさ4・なしは止まる");
  check((await saveActivity(c1, act({ doneOn: "2999-01-01" }))).code === "future_date", "未来の日付は止まる");
  // 日本の「今日」は入る（世界標準時ではまだ前の日の時間帯でも）
  const p1 = await c1.from("profiles").select("timezone").single();
  const todayLocal = new Intl.DateTimeFormat("en-CA", { timeZone: p1.data?.timezone ?? "Asia/Tokyo" }).format(new Date());
  const t = await saveActivity(c1, act({ doneOn: todayLocal }));
  if (t.ok) actIds.c1.push(t.data.id);
  check(t.ok, `その人の時間帯での今日（${todayLocal}）は入る`, t.ok ? "" : t.code);

  // アカウント2
  check(blocked(await c2.from("activities").select("*").eq("id", a1.data.id)), "アカウント2：他人の運動記録を見られない");
  check(blocked(await c2.from("activities").update({ minutes: 1 }).eq("id", a1.data.id).select("id")), "アカウント2：他人の運動記録を直せない");
  const del2 = await deleteActivity(c2, a1.data.id);
  check(!del2.ok || !del2.data.deleted, "アカウント2：他人の運動記録を消せない");
  check(!(await saveActivity(c2, { ...a1in, minutes: 1 })).ok, "アカウント2：他人の記録の番号で上書きできない");
  check(!!(await c2.from("activities").insert({ user_id: u1, done_on: DAY, activity_code: "walking", minutes: 10, intensity: 1 })).error, "アカウント2：持ち主を偽って足せない");
  const o2 = await saveActivity(c2, act({ minutes: 10 }));
  if (o2.ok) actIds.c2.push(o2.data.id);
  check(o2.ok, "アカウント2は自分の記録なら作れる");
  const still = await c1.from("activities").select("minutes, intensity").eq("id", a1.data.id).single();
  check(still.data?.minutes === 50 && still.data?.intensity === 3, "アカウント1の運動記録は変わっていない");
  const l1 = await fetchActivities(c1, 1000);
  check(l1.ok && l1.data.some((x) => x.id === a1.data.id) && l1.data.every((x) => !actIds.c2.includes(x.id)), "一覧には自分の記録だけ出る");

  // ログインしていない人
  check(blocked(await anon.from("activities").select("*")), "未ログイン：運動記録を見られない");
  check(
    !!(await anon.rpc("save_activity", { p_id: crypto.randomUUID(), p_done_on: DAY, p_code: "walking", p_custom_name: null, p_custom_group: null, p_minutes: 10, p_intensity: 1 })).error,
    "未ログイン：運動記録を保存できない",
  );

  const own = await deleteActivity(c1, a1.data.id);
  check(own.ok && own.data.deleted, "自分の運動記録は消せる");
  }

  console.log("\n[13] 初回設定の答え（手順10）");
  {
    const COLS = "goal, experience, session_minutes, weekly_sessions, location, home_equipment, course, weekly_target";
    const before = await c2.from("user_settings").select(COLS).maybeSingle();
    check(!before.error, "（準備）アカウント2の今の設定を読める", before.error?.message);
    settingsBackup.row = before.data ?? null;
    settingsBackup.saved = true;
    const courseBefore = before.data?.course ?? "beginner";

    const home = { goal: "hypertrophy", experience: "under_1y", sessionMinutes: 45, weeklySessions: 4, location: "both", homeDumbbells: true };
    const s1 = await saveSettings(c2, home);
    check(s1.ok && JSON.stringify(s1.data) === JSON.stringify(home), "答えを保存できる（両方・ダンベルあり）", s1.ok ? "" : s1.code);
    const raw1 = await c2.from("user_settings").select(COLS).single();
    check(JSON.stringify(raw1.data?.home_equipment) === '["dumbbell"]' && raw1.data?.course === courseBefore, "ダンベルあり→器具に dumbbell、コースは変わらない");

    const gym = { goal: "fitness", experience: "none", sessionMinutes: 90, weeklySessions: 1, location: "gym", homeDumbbells: null };
    const s2 = await saveSettings(c2, gym);
    const f2 = await fetchSettings(c2);
    check(s2.ok && f2.ok && JSON.stringify(f2.data) === JSON.stringify(gym), "直して保存できる（ジムだけ）", s2.ok ? "" : s2.code);
    const raw2 = await c2.from("user_settings").select(COLS).single();
    check(raw2.data?.home_equipment === null, "ジムだけ→ダンベルの答えは持たない");
    const s3 = await saveSettings(c2, { ...gym, location: "home", homeDumbbells: false });
    const raw3 = await c2.from("user_settings").select(COLS).single();
    check(s3.ok && JSON.stringify(raw3.data?.home_equipment) === "[]", "自宅・ダンベルなし→器具は空");
    const count = await c2.from("user_settings").select("user_id");
    check(count.data?.length === 1, "何回保存しても自分の行は1つだけ");

    // DB の決まり（画面を通らずに変な値を入れようとする）
    check(!!(await c2.from("user_settings").update({ session_minutes: 30 }).eq("user_id", body.u2)).error, "1回の時間 30分 は止まる");
    check(!!(await c2.from("user_settings").update({ weekly_sessions: 5 }).eq("user_id", body.u2)).error, "週の回数 5 は止まる");
    check(!!(await c2.from("user_settings").update({ location: "gym", home_equipment: [] }).eq("user_id", body.u2)).error, "ジムだけなのに器具の答えあり は止まる");
    check(!!(await c2.from("user_settings").update({ location: "home", home_equipment: null }).eq("user_id", body.u2)).error, "自宅なのに器具の答えなし は止まる");

    // 他人・未ログイン
    check(blocked(await c1.from("user_settings").select("*").eq("user_id", body.u2)), "アカウント1：アカウント2の答えを見られない");
    check(blocked(await c1.from("user_settings").update({ goal: "strength" }).eq("user_id", body.u2).select("user_id")), "アカウント1：アカウント2の答えを直せない");
    check(
      !!(await c1.from("user_settings").upsert({ user_id: body.u2, goal: "strength", experience: "none", session_minutes: 60, weekly_sessions: 2, location: "gym" }, { onConflict: "user_id" })).error,
      "アカウント1：アカウント2の名前で上書きできない",
    );
    const still = await c2.from("user_settings").select(COLS).single();
    check(still.data?.goal === "fitness" && still.data?.location === "home", "アカウント2の答えは変わっていない");
    check(blocked(await anon.from("user_settings").select("*")), "未ログイン：答えを見られない");
    check(
      !!(await anon.from("user_settings").upsert({ goal: "strength", experience: "none", session_minutes: 60, weekly_sessions: 2, location: "gym" })).error,
      "未ログイン：答えを保存できない",
    );
  }

  console.log("\n[14] 種目の追加A：4つの記録方法・自分だけの設定・自分の種目");
  {
    const EX = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
    const ex = async (n) => (await c1.from("exercises").select("name, record_type, search_aliases").eq("id", EX(n)).single()).data;
    const tri = await ex(15);
    check(tri?.name === "ケーブルトライセプスプレスダウン" && tri.search_aliases.includes("ケーブルプレスダウン"), "名前が変わり、「ケーブルプレスダウン」が別名に入っている");
    check((await ex(45))?.record_type === "assisted_reps", "アシスト懸垂＝補助重量＋回数");
    check((await ex(57))?.record_type === "time_only", "プランク＝時間のみ");
    check((await ex(7))?.record_type === "reps_only", "腕立て伏せ＝回数のみ");

    // 過去の日付の回に、4つの記録方法で1セットずつ保存する
    const P = crypto.randomUUID();
    pastSessions.push(P);
    const sets = [
      [EX(1), { recordType: "weight_reps", weightKg: 60, reps: 10, durationSec: null, rir: 2 }],
      [EX(7), { recordType: "reps_only", weightKg: null, reps: 20, durationSec: null, rir: 0 }],
      [EX(57), { recordType: "time_only", weightKg: null, reps: null, durationSec: 90, rir: null }],
      [EX(45), { recordType: "assisted_reps", weightKg: 20, reps: 8, durationSec: null, rir: null }],
    ];
    let first = true;
    for (const [exerciseId, v] of sets) {
      const r = await savePastSet(c1, {
        setId: crypto.randomUUID(), sessionId: P,
        startedAt: first ? "2000-03-02T10:00:00Z" : null, endedAt: first ? "2000-03-02T11:00:00Z" : null,
        location: "gym", exerciseId, ...v, isUnusual: false,
      });
      first = false;
      check(r.ok && r.data.record_type === v.recordType && r.data.duration_sec === v.durationSec && r.data.weight_kg === v.weightKg,
        `保存できる：${v.recordType}`, r.ok ? JSON.stringify(r.data) : r.code);
    }
    const bad = await savePastSet(c1, { setId: crypto.randomUUID(), sessionId: P, startedAt: null, endedAt: null, location: "gym",
      exerciseId: EX(57), recordType: "time_only", weightKg: null, reps: 5, durationSec: 30, rir: null, isUnusual: false });
    check(!bad.ok, "時間のみに回数を入れると止まる");
    const oldStyle = await savePastSet(c1, { setId: crypto.randomUUID(), sessionId: P, startedAt: null, endedAt: null, location: "gym",
      exerciseId: EX(3), weightKg: 50, reps: 5, rir: null, isUnusual: false });
    check(oldStyle.ok && oldStyle.data.record_type === "weight_reps", "記録方法を省くと重量＋回数（前からの呼び方）");
    const mine = await fetchRecentSets(c1, { limit: 20, before: "2000-03-03T00:00:00Z" });
    check(mine.ok && mine.data.some((r) => r.record_type === "time_only" && r.duration_sec === 90), "最近のセットに記録方法と秒が入る");
    const theirs = await fetchRecentSets(c2, { limit: 50, before: "2000-03-03T00:00:00Z" });
    check(theirs.ok && !theirs.data.some((r) => r.session_id === P), "アカウント2にはアカウント1のセットが見えない");

    // 自分だけの記録方法と刻み（共通の種目に）
    const pref = await setExercisePreference(c1, COMMON_SQUAT, { recordType: "reps_only", weightStepKg: 5 });
    check(pref.ok, "共通の種目に、自分だけの記録方法と刻みを付けられる", pref.ok ? "" : pref.code);
    const seen1 = await c1.from("exercise_preferences").select("record_type, weight_step_kg").eq("exercise_id", COMMON_SQUAT);
    check(seen1.data?.[0]?.record_type === "reps_only" && Number(seen1.data?.[0]?.weight_step_kg) === 5, "アカウント1は自分の設定が見える");
    const seen2 = await c2.from("exercise_preferences").select("record_type").eq("exercise_id", COMMON_SQUAT).eq("user_id", u1);
    check((seen2.data?.length ?? 0) === 0, "アカウント2にはアカウント1の設定が見えない");
    const common = await c1.from("exercises").select("record_type").eq("id", COMMON_SQUAT).single();
    check(common.data?.record_type === "weight_reps", "共通の種目そのものは変わらない");

    // 自分の種目：重複防止とRLS
    const mk = async (c, name, equipment = "machine", body_part = "chest") =>
      c.from("exercises").insert({ created_by: c === c1 ? u1 : u2, name, equipment, body_part }).select("id, name, push").single();
    const a = await mk(c1, `${tag}_自分の種目`);
    if (a.data) ownIds.c1.push(a.data.id);
    check(!a.error && Number(a.data?.push) === 1, "自分の種目を作れる（部位から筋群）", a.error?.message);
    const wide = `${tag}_自分の種目`.normalize("NFKC").replace(/[A-Za-z0-9_]/g, (ch) => (ch === "_" ? "・" : String.fromCharCode(ch.charCodeAt(0) + 0xfee0)));
    const dup = await mk(c1, ` ${wide} `);
    if (dup.data) ownIds.c1.push(dup.data.id);
    check(!!dup.error, "全角・空白・記号が違うだけの同じ名前は作れない", dup.error ? "" : wide);
    const dupCommon = await mk(c1, "ﾁｪｽﾄﾌﾟﾚｽ");
    if (dupCommon.data) ownIds.c1.push(dupCommon.data.id);
    check(!!dupCommon.error && dupCommon.error.message.includes("duplicate_common"), "共通と同じ名前・器具（半角でも）は作れない", dupCommon.error?.message);
    const otherEq = await mk(c1, `${tag}_自分の種目`, "cable");
    if (otherEq.data) ownIds.c1.push(otherEq.data.id);
    check(!otherEq.error, "器具が違えば別の種目として作れる", otherEq.error?.message);
    const b = await mk(c2, `${tag}_自分の種目`);
    if (b.data) ownIds.c2.push(b.data.id);
    check(!b.error, "アカウント2は同じ名前で自分の種目を作れる", b.error?.message);
    if (a.data) {
      check(blocked(await c2.from("exercises").select("id").eq("id", a.data.id)), "アカウント2：アカウント1の種目が見えない");
      check(blocked(await c2.from("exercises").update({ name: "x" }).eq("id", a.data.id).select("id")), "アカウント2：アカウント1の種目を直せない");
      check(blocked(await c2.from("exercises").delete().eq("id", a.data.id).select("id")), "アカウント2：アカウント1の種目を消せない");
      const renamed = await c1.from("exercises").update({ name: `${tag}_名前を変えた` }).eq("id", a.data.id).select("name");
      check(!renamed.error && renamed.data?.[0]?.name === `${tag}_名前を変えた`, "名前を直せる", renamed.error?.message);
    }
  }

  console.log("\n[15] 種目の追加B：自分の種目の追加・直す・しまう・戻す・消す");
  {
    const base = { equipment: "cable", bodyPart: "back", recordType: "weight_reps", forGym: true, forHome: false };
    const id1 = crypto.randomUUID();
    const made1 = await createOwnExercise(c1, u1, id1, { ...base, name: `${tag}_B種目` });
    if (made1.ok) ownIds.c1.push(id1);
    check(made1.ok && made1.data.isOwn && made1.data.recordType === "weight_reps" && made1.data.bodyPart === "back", "追加できる（画面の形で返る）", made1.ok ? "" : made1.code);
    const again = await createOwnExercise(c1, u1, id1, { ...base, name: `${tag}_B種目` });
    check(again.ok && again.data.id === id1, "送り直しても1つ（同じ番号を返す）");

    const dupOwn = await createOwnExercise(c1, u1, crypto.randomUUID(), { ...base, name: ` ${tag}_b種目 `.toUpperCase().replace("_B", "_ｂ") });
    check(!dupOwn.ok && dupOwn.code === "duplicate" && dupOwn.conflict?.id === id1 && dupOwn.conflict.isOwn, "同じ名前（大文字・半角の違い）は、ぶつかった自分の種目を返す", JSON.stringify(dupOwn));
    const dupCommon = await createOwnExercise(c1, u1, crypto.randomUUID(), { ...base, name: "けーぶるぷれすだうん" });
    check(!dupCommon.ok && dupCommon.code === "duplicate" && !dupCommon.conflict?.isOwn && dupCommon.conflict?.name === "ケーブルトライセプスプレスダウン",
      "共通の別名（ひらがな）とぶつかると、共通の種目を返す", JSON.stringify(dupCommon));

    // 記録を1つ付ける（名前を変えても記録とつながったまま）
    const P = crypto.randomUUID();
    pastSessions.push(P);
    const setId = crypto.randomUUID();
    const rec = await savePastSet(c1, { setId, sessionId: P, startedAt: "2000-03-03T10:00:00Z", endedAt: "2000-03-03T11:00:00Z",
      location: "gym", exerciseId: id1, recordType: "weight_reps", weightKg: 30, reps: 12, durationSec: null, rir: 1, isUnusual: false });
    check(rec.ok, "自分の種目で記録できる", rec.ok ? "" : rec.code);

    const renamed = await updateOwnExercise(c1, id1, { ...base, name: `${tag}_B種目改` });
    check(renamed.ok && renamed.data.name === `${tag}_B種目改`, "名前を直せる");
    const linked = await c1.from("workout_sets").select("exercise_id, exercises(name)").eq("id", setId).single();
    check(linked.data?.exercise_id === id1 && linked.data?.exercises?.name === `${tag}_B種目改`, "名前を直しても過去の記録とつながっている");
    const eq = await updateOwnExercise(c1, id1, { ...base, equipment: "machine", name: `${tag}_B種目改` });
    check(!eq.ok && eq.code === "equipment_locked", "記録がある種目は器具を変えられない", JSON.stringify(eq));

    const del = await deleteOwnExercise(c1, id1);
    check(!del.ok && del.code === "in_use", "記録がある種目は消せない", JSON.stringify(del));
    const arch = await setOwnExerciseArchived(c1, id1, true);
    check(arch.ok && arch.data.archived === true, "しまえる（非表示）");
    const stillSet = await c1.from("workout_sets").select("id").eq("id", setId);
    check(stillSet.data?.length === 1, "しまっても過去の記録は残る");
    const list = await listOwnExercises(c1);
    const row = list.ok ? list.data.find((r) => r.item.id === id1) : null;
    check(!!row && row.item.archived && row.setCount === 1, "一覧に、しまった種目と記録の数が出る", JSON.stringify(row));
    const dupArchived = await createOwnExercise(c1, u1, crypto.randomUUID(), { ...base, name: `${tag}_B種目改` });
    check(!dupArchived.ok && dupArchived.code === "duplicate" && dupArchived.conflict?.archived === true, "しまった種目と同じ名前は「しまった種目にあります」と返る");
    const back = await setOwnExerciseArchived(c1, id1, false);
    check(back.ok && back.data.archived === false, "戻せる");

    // 記録がない種目は消せる
    const id2 = crypto.randomUUID();
    const made2 = await createOwnExercise(c1, u1, id2, { ...base, name: `${tag}_B消す`, equipment: "bodyweight", recordType: "time_only", forHome: true });
    if (made2.ok) ownIds.c1.push(id2);
    check(made2.ok && made2.data.recordType === "time_only" && made2.data.forHome, "記録方法・場所を選んで追加できる");

    // アカウント2からは何もできない
    check(!(await updateOwnExercise(c2, id2, { ...base, name: "x" })).ok, "アカウント2：アカウント1の種目を直せない（画面の処理）");
    check(!(await setOwnExerciseArchived(c2, id2, true)).ok, "アカウント2：アカウント1の種目をしまえない");
    const del2by2 = await deleteOwnExercise(c2, id2);
    check(del2by2.ok && del2by2.data.deleted === false, "アカウント2：アカウント1の種目を消せない");
    const list2 = await listOwnExercises(c2);
    check(list2.ok && !list2.data.some((r) => r.item.id === id1 || r.item.id === id2), "アカウント2の一覧にアカウント1の種目は出ない");
    // 共通の種目は、この処理では直せない・しまえない・消せない
    check(!(await setOwnExerciseArchived(c1, COMMON_SQUAT, true)).ok, "共通の種目はしまえない");
    const delCommon = await deleteOwnExercise(c1, COMMON_SQUAT);
    check(delCommon.ok && delCommon.data.deleted === false, "共通の種目は消せない");

    const del2 = await deleteOwnExercise(c1, id2);
    check(del2.ok && del2.data.deleted === true, "記録がない種目は消せる");
  }

  console.log("\n[16] カレンダー（フェーズ2 手順2-1）：予定・繰り返し・記録とのつなぎ");
  {
    // 2000年1月を使う（本当の記録とまざらない）。2000-01-05＝水、2000-01-10＝月
    const pastGym = async (client, list, start, end, location = "gym") => {
      const sid = crypto.randomUUID();
      list.push(sid);
      const r = await savePastSet(client, { setId: crypto.randomUUID(), sessionId: sid, startedAt: start, endedAt: end,
        location, exerciseId: COMMON_BENCH, recordType: "weight_reps", weightKg: 40, reps: 10, durationSec: null, rir: null, isUnusual: false });
      return r.ok ? sid : null;
    };
    const linkOf = async (client, sid) =>
      (await client.from("workout_sessions").select("calendar_event_id, calendar_series_id, calendar_occurrence_date, calendar_link_mode").eq("id", sid).single()).data;

    const ev1 = await c1.from("calendar_events").insert({ kind: "gym", title: `${tag}_予定`, all_day: false,
      starts_at: "2000-01-10T18:00:00+09:00", ends_at: "2000-01-10T19:00:00+09:00" }).select("id").single();
    check(!ev1.error, "アカウント1：予定を足せる", ev1.error?.message);
    if (ev1.data) cal.c1Events.push(ev1.data.id);
    const se1 = await c1.from("calendar_series").insert({ kind: "gym", title: `${tag}_毎週`, weekdays: [3],
      start_local_time: "18:00", duration_min: 60, starts_on: "2000-01-05", until_on: "2000-01-26" }).select("id, timezone").single();
    check(!se1.error && !!se1.data?.timezone, "アカウント1：毎週の予定を足せる（時間帯は設定から入る）", se1.error?.message);
    if (se1.data) cal.c1Series.push(se1.data.id);
    const evId = ev1.data?.id;
    const seId = se1.data?.id;
    if (!evId || !seId) throw new Error("カレンダーのテスト用の予定が作れませんでした（2-1のSQLを実行しましたか）");

    // 未ログイン
    check(blocked(await anon.from("calendar_events").select("id")), "未ログイン：予定を見られない");
    check(blocked(await anon.from("calendar_series").select("id")), "未ログイン：繰り返しを見られない");
    check(!!(await anon.from("calendar_events").insert({ kind: "gym", title: "x", all_day: false,
      starts_at: "2000-01-11T10:00:00Z", ends_at: "2000-01-11T11:00:00Z" })).error, "未ログイン：予定を足せない");
    check(blocked(await anon.from("calendar_events").update({ title: "x" }).eq("id", evId).select("id")), "未ログイン：予定を直せない");
    check(blocked(await anon.from("calendar_events").delete().eq("id", evId).select("id")), "未ログイン：予定を消せない");
    check(!!(await anon.rpc("calendar_items", { p_from: "2000-01-01", p_to: "2000-01-31" })).error, "未ログイン：カレンダーの表示を呼べない");
    check(!!(await anon.rpc("link_workout_session", { p_session_id: crypto.randomUUID(), p_event_id: evId, p_series_id: null, p_occurrence_date: null })).error,
      "未ログイン：記録と予定をつなげない");

    // アカウント1：自分の記録が自動でつながる
    const s10 = await pastGym(c1, pastSessions, "2000-01-10T19:30:00+09:00", "2000-01-10T20:30:00+09:00");
    let L = s10 ? await linkOf(c1, s10) : null;
    check(L?.calendar_event_id === evId && L?.calendar_link_mode === "auto", "アカウント1：同じ日のジム記録が予定に自動でつながる", JSON.stringify(L));
    const s12 = await pastGym(c1, pastSessions, "2000-01-12T18:20:00+09:00", "2000-01-12T19:00:00+09:00");
    L = s12 ? await linkOf(c1, s12) : null;
    check(L?.calendar_series_id === seId && L?.calendar_occurrence_date === "2000-01-12", "アカウント1：毎週の回（番号＋日付）に自動でつながる", JSON.stringify(L));
    const items = await c1.rpc("calendar_items", { p_from: "2000-01-01", p_to: "2000-01-31" });
    const mine = (items.data ?? []).filter((i) => i.title?.startsWith(tag));
    const st = (od, ev) => mine.find((i) => (ev ? i.event_id === ev : i.occurrence_date === od))?.status;
    check(!items.error && st(null, evId) === "done" && st("2000-01-05") === "skipped" && st("2000-01-12") === "done" && st("2000-01-19") === "skipped",
      "アカウント1：表示の状態（完了・未実施）が正しい", items.error?.message ?? JSON.stringify(mine.map((i) => [i.occurrence_date, i.status])));

    // アカウント2：見えない・直せない・消せない・つなげない
    check(blocked(await c2.from("calendar_events").select("id").eq("id", evId)), "アカウント2：アカウント1の予定が見えない");
    check(blocked(await c2.from("calendar_series").select("id").eq("id", seId)), "アカウント2：アカウント1の繰り返しが見えない");
    check(blocked(await c2.from("calendar_events").update({ title: "乗っ取り" }).eq("id", evId).select("id")), "アカウント2：アカウント1の予定を直せない");
    check(blocked(await c2.from("calendar_series").update({ title: "乗っ取り" }).eq("id", seId).select("id")), "アカウント2：アカウント1の繰り返しを直せない");
    check(blocked(await c2.from("calendar_events").delete().eq("id", evId).select("id")), "アカウント2：アカウント1の予定を消せない");
    check(blocked(await c2.from("calendar_series").delete().eq("id", seId).select("id")), "アカウント2：アカウント1の繰り返しを消せない");
    check(!!(await c2.from("calendar_events").insert({ user_id: u1, kind: "gym", title: "x", all_day: false,
      starts_at: "2000-01-11T10:00:00Z", ends_at: "2000-01-11T11:00:00Z" })).error, "アカウント2：アカウント1の名前で予定を足せない");
    check(!!(await c2.from("calendar_events").insert({ series_id: seId, occurrence_date: "2000-01-19", cancelled: true })).error,
      "アカウント2：アカウント1の繰り返しに「この回だけ削除」を足せない");
    const it2 = await c2.rpc("calendar_items", { p_from: "2000-01-01", p_to: "2000-01-31" });
    check(!it2.error && !(it2.data ?? []).some((i) => i.title?.startsWith(tag)), "アカウント2：表示にアカウント1の予定が出ない", it2.error?.message);
    const u2s = await pastGym(c2, cal.c2Sessions, "2000-01-10T18:10:00+09:00", "2000-01-10T19:00:00+09:00");
    L = u2s ? await linkOf(c2, u2s) : null;
    check(!!u2s && L?.calendar_event_id === null, "アカウント2：同じ日時の自分の記録が、アカウント1の予定に自動でつながらない", JSON.stringify(L));
    check(!!(await c2.rpc("link_workout_session", { p_session_id: u2s, p_event_id: evId, p_series_id: null, p_occurrence_date: null })).error,
      "アカウント2：自分の記録をアカウント1の予定に手でつなげない");
    check(!!(await c2.from("workout_sessions").update({ calendar_event_id: evId, calendar_link_mode: "manual" }).eq("id", u2s)).error,
      "アカウント2：直接書きかえてもアカウント1の予定につなげない");
    check(!!(await c2.from("workout_sessions").update({ calendar_series_id: seId, calendar_occurrence_date: "2000-01-12", calendar_link_mode: "manual" }).eq("id", u2s)).error,
      "アカウント2：直接書きかえてもアカウント1の繰り返しにつなげない");
    check(!!(await c2.rpc("unlink_workout_session", { p_session_id: s10 })).error, "アカウント2：アカウント1の記録のつながりを外せない");
    check(!!(await c2.rpc("calendar_split_series", { p_series_id: seId, p_from: "2000-01-19", p_new_id: crypto.randomUUID(), p_title: "x", p_memo: null,
      p_all_day: false, p_weekdays: [1], p_start_local_time: "10:00", p_duration_min: 60, p_until_on: null })).error,
      "アカウント2：アカウント1の繰り返しを「以降すべて」変更できない");
    await c2.rpc("calendar_end_series", { p_series_id: seId, p_from: "2000-01-19" });
    await c2.rpc("calendar_refresh", { p_user: u1, p_dates: ["2000-01-10"] });
    const seNow = await c1.from("calendar_series").select("until_on, title").eq("id", seId).single();
    L = s10 ? await linkOf(c1, s10) : null;
    check(seNow.data?.until_on === "2000-01-26" && seNow.data?.title === `${tag}_毎週` && L?.calendar_event_id === evId,
      "アカウント2が何をしても、アカウント1の予定・つながりは変わらない", JSON.stringify([seNow.data, L]));
    // アカウント2は自分の予定なら扱える
    const ev2 = await c2.from("calendar_events").insert({ kind: "busy", title: `${tag}_2`, all_day: true, start_date: "2000-01-11", end_date: "2000-01-11" }).select("id").single();
    if (ev2.data) cal.c2Events.push(ev2.data.id);
    check(!ev2.error, "アカウント2：自分の予定は足せる", ev2.error?.message);

    // アカウント1：手でつなぐ・外す・この回だけ削除・予定を消す
    const h19 = await pastGym(c1, pastSessions, "2000-01-19T07:00:00+09:00", "2000-01-19T08:00:00+09:00", "home");
    L = h19 ? await linkOf(c1, h19) : null;
    check(L?.calendar_series_id === null, "アカウント1：自宅の記録は自動でつながらない");
    const lk = await c1.rpc("link_workout_session", { p_session_id: h19, p_event_id: null, p_series_id: seId, p_occurrence_date: "2000-01-19" });
    L = h19 ? await linkOf(c1, h19) : null;
    check(!lk.error && L?.calendar_link_mode === "manual" && L?.calendar_occurrence_date === "2000-01-19", "アカウント1：自宅の記録を手でつなげる", lk.error?.message);
    const bad = await c1.rpc("link_workout_session", { p_session_id: h19, p_event_id: evId, p_series_id: null, p_occurrence_date: null });
    check(!!bad.error && /calendar_link_invalid/.test(bad.error.message), "アカウント1：別の日の予定には手でつなげない", bad.error?.message);
    const cx = await c1.from("calendar_events").insert({ series_id: seId, occurrence_date: "2000-01-19", cancelled: true }).select("id").single();
    if (cx.data) cal.c1Events.push(cx.data.id);
    L = h19 ? await linkOf(c1, h19) : null;
    check(!cx.error && L?.calendar_series_id === null && L?.calendar_link_mode === "off", "アカウント1：手でつないだ回を「この回だけ削除」すると off", cx.error?.message ?? JSON.stringify(L));
    const up = await c1.from("calendar_events").update({ title: `${tag}_予定（脚）` }).eq("id", evId).select("id");
    check(!up.error && up.data?.length === 1, "アカウント1：自分の予定を直せる", up.error?.message);
    const del = await c1.from("calendar_events").delete().eq("id", evId).select("id");
    L = s10 ? await linkOf(c1, s10) : null;
    check(!del.error && del.data?.length === 1 && L && L.calendar_event_id === null && L.calendar_link_mode === "auto",
      "アカウント1：予定を消すと、記録は残ってつながりだけ外れる", del.error?.message ?? JSON.stringify(L));
    const ds = await c1.from("calendar_series").delete().eq("id", seId).select("id");
    L = s12 ? await linkOf(c1, s12) : null;
    check(!ds.error && ds.data?.length === 1 && L && L.calendar_series_id === null, "アカウント1：繰り返しを消すと、記録は残ってつながりだけ外れる", ds.error?.message);
  }


  console.log("\n[17] 予定の追加・直す・動かす・消す・元に戻す（フェーズ2 手順2-3）");
  {
    // 2000年2月を使う（本当の予定とまざらない）。2000-02-07＝月
    const TZ = "Asia/Tokyo";
    const form = (o) => ({ kind: "gym", title: `${tag}_2-3`, memo: "", allDay: false, date: "2000-02-08", startTime: "18:00",
      durationMin: 60, endDate: "2000-02-08", repeat: false, weekdays: [2], startsOn: "2000-02-08", untilOn: null, ...o });
    const items = async (client) => {
      const r = await client.rpc("calendar_items", { p_from: "2000-02-01", p_to: "2000-02-29" });
      return (r.data ?? []).filter((i) => i.title?.startsWith(tag)).map((i) => [i.source, i.event_id, i.occurrence_date, i.title, i.starts_at, i.ends_at, i.status]);
    };
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

    // 1回だけの予定：同じ番号で2回送っても1件
    const one = crypto.randomUUID();
    cal.c1Events.push(one);
    const p1 = await createPlan(c1, one, form({}), TZ);
    const p2 = await createPlan(c1, one, form({}), TZ);
    const cnt = await c1.from("calendar_events").select("id").eq("id", one);
    check(p1.ok && p2.ok && cnt.data?.length === 1, "アカウント1：予定を足せる。2回送っても1件", JSON.stringify([p1, p2]));

    // 繰り返し（月・水・金、終了日なし）
    const se = crypto.randomUUID();
    cal.c1Series.push(se);
    const ps = await createPlan(c1, se, form({ repeat: true, weekdays: [1, 3, 5], startsOn: "2000-02-07", title: `${tag}_毎週` }), TZ);
    const sr = await getSeries(c1, se);
    check(ps.ok && sr.ok && JSON.stringify(sr.data.weekdays) === "[1,3,5]" && sr.data.untilOn === null, "アカウント1：複数の曜日・終了日なしの繰り返しを足せる", JSON.stringify(sr));

    // 記録（2/9 水 のジム）と運動記録：予定をどう変えても中身が変わらないこと
    const sid = crypto.randomUUID();
    pastSessions.push(sid);
    const sv = await savePastSet(c1, { setId: crypto.randomUUID(), sessionId: sid, startedAt: "2000-02-09T18:05:00+09:00", endedAt: "2000-02-09T19:00:00+09:00",
      location: "gym", exerciseId: COMMON_BENCH, recordType: "weight_reps", weightKg: 40, reps: 10, durationSec: null, rir: null, isUnusual: false });
    const act = crypto.randomUUID();
    actIds.c1.push(act);
    await saveActivity(c1, { id: act, doneOn: "2000-02-09", code: "running", customName: null, customGroup: null, minutes: 30, intensity: 2 });
    const recordOf = async () => {
      const w = await c1.from("workout_sessions").select("id, started_at, ended_at, location, workout_sets(id, weight_kg, reps)").eq("id", sid).single();
      const a = await c1.from("activities").select("id, done_on, minutes, intensity").eq("id", act).single();
      return JSON.stringify([w.data?.started_at, w.data?.ended_at, w.data?.location, (w.data?.workout_sets ?? []).length, a.data]);
    };
    const rec0 = await recordOf();
    const lk = await c1.from("workout_sessions").select("calendar_series_id, calendar_occurrence_date").eq("id", sid).single();
    check(sv.ok && lk.data?.calendar_series_id === se && lk.data?.calendar_occurrence_date === "2000-02-09", "（準備）2/9のジム記録が繰り返しの回に自動でつながる", JSON.stringify(lk.data));

    // 重なり
    const ov1 = await findPlanOverlaps(c1, { kind: "gym", type: "once", allDay: false, date: "2000-02-08", endDate: "2000-02-08", startTime: "18:30", durationMin: 30 }, {}, TZ, "2000-02-01");
    check(ov1.ok && ov1.data.length === 1, "重なりを見つける（2/8 18:30）", JSON.stringify(ov1));
    const ov2 = await findPlanOverlaps(c1, { kind: "gym", type: "once", allDay: false, date: "2000-02-08", endDate: "2000-02-08", startTime: "19:00", durationMin: 30 }, {}, TZ, "2000-02-01");
    check(ov2.ok && ov2.data.length === 0, "終了＝次の開始（19:00）は重なりではない");
    const ov3 = await findPlanOverlaps(c1, { kind: "gym", type: "once", allDay: false, date: "2000-02-08", endDate: "2000-02-08", startTime: "18:30", durationMin: 30 }, { eventId: one }, TZ, "2000-02-01");
    check(ov3.ok && ov3.data.length === 0, "直している予定自身とは重ならない");
    const ov4 = await findPlanOverlaps(c2, { kind: "gym", type: "once", allDay: false, date: "2000-02-08", endDate: "2000-02-08", startTime: "18:30", durationMin: 30 }, {}, TZ, "2000-02-01");
    check(ov4.ok && ov4.data.length === 0, "アカウント2の重なりの確認に、アカウント1の予定は出ない");

    // アカウント2：見えない・直せない・動かせない・消せない・戻せない
    check(!(await getSeries(c2, se)).ok, "アカウント2：アカウント1の繰り返しを読めない");
    const e2 = await editPlan(c2, { source: "single", eventId: one }, "this", form({ title: "乗っ取り" }), crypto.randomUUID(), TZ);
    check(!e2.ok, "アカウント2：アカウント1の予定を直せない", JSON.stringify(e2));
    const e3 = await editPlan(c2, { source: "series", seriesId: se, occurrenceDate: "2000-02-14", eventId: null }, "this", form({ title: "乗っ取り", date: "2000-02-14" }), crypto.randomUUID(), TZ);
    check(!e3.ok, "アカウント2：アカウント1の繰り返しに「この予定のみ」の変更を作れない", JSON.stringify(e3));
    const e4 = await editPlan(c2, { source: "series", seriesId: se, occurrenceDate: "2000-02-14", eventId: null }, "following", form({ title: "乗っ取り", repeat: true, weekdays: [2] }), crypto.randomUUID(), TZ);
    check(!e4.ok, "アカウント2：アカウント1の繰り返しを「以降すべて」変えられない");
    await editPlan(c2, { source: "series", seriesId: se, occurrenceDate: "2000-02-14", eventId: null }, "all", form({ title: "乗っ取り", repeat: true, weekdays: [2], startsOn: "2000-02-07" }), crypto.randomUUID(), TZ);
    const m2 = await movePlan(c2, { source: "single", eventId: one }, "this", "2000-02-10", "07:00", crypto.randomUUID(), TZ);
    check(!m2.ok, "アカウント2：アカウント1の予定を動かせない");
    const m3 = await movePlan(c2, { source: "series", seriesId: se, occurrenceDate: "2000-02-14", eventId: null }, "all", "2000-02-15", "07:00", crypto.randomUUID(), TZ);
    check(!m3.ok, "アカウント2：アカウント1の繰り返しを動かせない");
    await deletePlan(c2, { source: "single", eventId: one }, "this", crypto.randomUUID());
    await deletePlan(c2, { source: "series", seriesId: se, occurrenceDate: "2000-02-14", eventId: null }, "following", crypto.randomUUID());
    await deletePlan(c2, { source: "series", seriesId: se, occurrenceDate: "2000-02-14", eventId: null }, "all", crypto.randomUUID());
    const snap1 = await c1.rpc("calendar_series_snapshot", { p_series_id: se });
    check(!snap1.error, "アカウント1：繰り返しの写しを取れる", snap1.error?.message);
    check(!!(await c2.rpc("calendar_series_snapshot", { p_series_id: se })).error, "アカウント2：アカウント1の繰り返しの写しを取れない");
    const evil = JSON.parse(JSON.stringify(snap1.data ?? {}));
    if (evil.series) evil.series.title = "乗っ取り";
    const u2 = await undoMove(c2, { type: "series", snapshot: evil, removeId: null });
    check(!u2.ok, "アカウント2：アカウント1の写しで「元に戻す」（書きかえ）ができない");
    check(!!(await anon.rpc("calendar_series_snapshot", { p_series_id: se })).error, "未ログイン：写しを取れない");
    check(!!(await anon.rpc("calendar_restore_series", { p_snapshot: snap1.data, p_remove_series_id: null })).error, "未ログイン：元に戻すを使えない");
    const base = await items(c1);
    check(base.length > 0 && (await getSeries(c1, se)).data?.title === `${tag}_毎週` && (await c1.from("calendar_events").select("title").eq("id", one).single()).data?.title === `${tag}_2-3`,
      "アカウント2が何をしても、アカウント1の予定は変わらない");

    // アカウント1：この予定のみ（直す）→ 1回分だけ変わる
    const exId = crypto.randomUUID();
    cal.c1Events.push(exId);
    const t1 = await editPlan(c1, { source: "series", seriesId: se, occurrenceDate: "2000-02-11", eventId: null }, "this",
      form({ title: `${tag}_毎週（遅め）`, date: "2000-02-11", startTime: "20:00" }), exId, TZ);
    const t1b = await editPlan(c1, { source: "series", seriesId: se, occurrenceDate: "2000-02-11", eventId: null }, "this",
      form({ title: `${tag}_毎週（遅め）`, date: "2000-02-11", startTime: "20:00" }), exId, TZ);
    const exRows = await c1.from("calendar_events").select("id").eq("series_id", se).eq("occurrence_date", "2000-02-11");
    check(t1.ok && t1b.ok && exRows.data?.length === 1, "この予定のみ直せる。2回送っても例外は1つ", JSON.stringify([t1, t1b]));

    // 動かす → 元に戻す（1回だけの予定）
    const before1 = await items(c1);
    const mv1 = await movePlan(c1, { source: "single", eventId: one }, "this", "2000-02-10", "07:00", crypto.randomUUID(), TZ);
    const moved = await c1.from("calendar_events").select("starts_at, ends_at").eq("id", one).single();
    check(mv1.ok && Date.parse(moved.data?.starts_at) === Date.parse("2000-02-10T07:00:00+09:00") && Date.parse(moved.data?.ends_at) - Date.parse(moved.data?.starts_at) === 3600000,
      "1回だけの予定を動かせる（長さはそのまま）", JSON.stringify([mv1, moved.data]));
    const un1 = mv1.ok ? await undoMove(c1, mv1.data) : { ok: false };
    check(un1.ok && same(await items(c1), before1), "元に戻すと、前とまったく同じ", JSON.stringify(un1));

    // 動かす → 元に戻す（繰り返し：この予定のみ・以降すべて・すべて）
    for (const [scope, occ, to, time] of [["this", "2000-02-14", "2000-02-15", "07:00"], ["following", "2000-02-16", "2000-02-17", "19:00"], ["all", "2000-02-07", "2000-02-08", "06:00"]]) {
      const b = await items(c1);
      const nid = crypto.randomUUID();
      cal.c1Series.push(nid);
      cal.c1Events.push(nid);
      const mv = await movePlan(c1, { source: "series", seriesId: se, occurrenceDate: occ, eventId: null }, scope, to, time, nid, TZ);
      check(mv.ok && !same(await items(c1), b), `繰り返しを「${scope}」で動かせる`, JSON.stringify(mv));
      const un = mv.ok ? await undoMove(c1, mv.data) : { ok: false };
      check(un.ok && same(await items(c1), b), `「${scope}」で動かしたあと、元に戻すと前とまったく同じ`, JSON.stringify(un));
    }
    check(await recordOf() === rec0, "動かす・戻すを何回しても、筋トレの記録と運動記録の中身は変わらない");

    // 以降すべてを直す（曜日を火・木に、20時から）
    const fid = crypto.randomUUID();
    cal.c1Series.push(fid);
    const fo = await editPlan(c1, { source: "series", seriesId: se, occurrenceDate: "2000-02-21", eventId: null }, "following",
      form({ repeat: true, weekdays: [2, 4], startTime: "20:00", title: `${tag}_毎週` }), fid, TZ);
    const old = await getSeries(c1, se);
    const nw = await getSeries(c1, fid);
    check(fo.ok && old.data?.untilOn === "2000-02-20" && nw.data?.startsOn === "2000-02-21" && JSON.stringify(nw.data?.weekdays) === "[2,4]",
      "以降すべてを直すと、前の回はそのまま・その回から新しい決まり", JSON.stringify([fo, old.data?.untilOn, nw.data]));
    const lk2 = await c1.from("workout_sessions").select("calendar_series_id").eq("id", sid).single();
    check(lk2.data?.calendar_series_id === se, "その回より前の記録（2/9）のつながりは変わらない");

    // すべてを直す（名前だけ）
    const al = await editPlan(c1, { source: "series", seriesId: fid, occurrenceDate: "2000-02-22", eventId: null }, "all",
      form({ repeat: true, weekdays: [2, 4], startTime: "20:00", title: `${tag}_毎週（新）`, startsOn: "2000-02-21" }), crypto.randomUUID(), TZ);
    check(al.ok && (await getSeries(c1, fid)).data?.title === `${tag}_毎週（新）`, "すべてを直せる");

    // 消す：この予定のみ → 以降すべて → すべて。記録は残る
    const cx = crypto.randomUUID();
    cal.c1Events.push(cx);
    const d1 = await deletePlan(c1, { source: "series", seriesId: se, occurrenceDate: "2000-02-07", eventId: null }, "this", cx);
    const it1 = await items(c1);
    check(d1.ok && !it1.some((i) => i[2] === "2000-02-07"), "この予定のみ消せる（その回が出なくなる）");
    const d2 = await deletePlan(c1, { source: "series", seriesId: fid, occurrenceDate: "2000-02-24", eventId: null }, "following", crypto.randomUUID());
    check(d2.ok && (await getSeries(c1, fid)).data?.untilOn === "2000-02-23", "以降すべて消せる（前の回は残る）");
    const d3 = await deletePlan(c1, { source: "series", seriesId: se, occurrenceDate: "2000-02-09", eventId: null }, "all", crypto.randomUUID());
    check(d3.ok && !(await getSeries(c1, se)).ok, "すべて消せる");
    const d4 = await deletePlan(c1, { source: "single", eventId: one }, "this", crypto.randomUUID());
    check(d4.ok && (await c1.from("calendar_events").select("id").eq("id", one)).data?.length === 0, "1回だけの予定を消せる");
    const lk3 = await c1.from("workout_sessions").select("calendar_series_id, calendar_link_mode").eq("id", sid).single();
    check(await recordOf() === rec0 && lk3.data?.calendar_series_id === null,
      "予定を全部消しても、筋トレの記録と運動記録は残り中身も同じ（つながりだけ外れる）", JSON.stringify(lk3.data));
  }

  console.log("\n[18] 予定と記録のつなぎ（フェーズ2 手順2-4）");
  {
    // 2000年3月を使う。2000-03-06＝月
    const TZ = "Asia/Tokyo";
    const D = "2000-03-06";
    const form = (o) => ({ kind: "gym", title: `${tag}_2-4`, memo: "", allDay: false, date: D, startTime: "18:00",
      durationMin: 60, endDate: D, repeat: false, weekdays: [1], startsOn: D, untilOn: null, ...o });
    const A = crypto.randomUUID();
    const B = crypto.randomUUID();
    cal.c1Events.push(A, B);
    await createPlan(c1, A, form({ title: `${tag}_A` }), TZ);
    await createPlan(c1, B, form({ title: `${tag}_B`, startTime: "20:00" }), TZ);
    const keyA = { eventId: A, seriesId: null, occurrenceDate: null };
    const keyB = { eventId: B, seriesId: null, occurrenceDate: null };
    const near = { startDate: D, endDate: D };
    const mk = async (client, at, location) => {
      const id = crypto.randomUUID();
      (client === c1 ? pastSessions : cal.c2Sessions).push(id);
      const end = new Date(Date.parse(at) + 3600000).toISOString();
      const r = await savePastSet(client, { setId: crypto.randomUUID(), sessionId: id, startedAt: at, endedAt: end, location,
        exerciseId: COMMON_BENCH, recordType: "weight_reps", weightKg: 40, reps: 10, durationSec: null, rir: null, isUnusual: false });
      if (!r.ok) throw new Error(`記録を作れません：${r.code}`);
      return id;
    };
    const S1 = await mk(c1, "2000-03-06T18:05:00+09:00", "gym");
    const S2 = await mk(c1, "2000-03-06T20:10:00+09:00", "home");
    const S3 = await mk(c1, "2000-03-07T18:00:00+09:00", "gym");
    const st = async (id) => {
      const r = await readLink(c1, id);
      return r.ok ? `${r.data.mode}:${r.data.eventId === A ? "A" : r.data.eventId === B ? "B" : r.data.eventId ? "?" : "-"}` : r.code;
    };
    const holders = async (ev) => (await c1.from("workout_sessions").select("id").eq("calendar_event_id", ev)).data?.length ?? -1;

    check(await st(S1) === "auto:A" && await st(S2) === "auto:-", "（準備）ジムの記録は近い予定Aに自動でつながる。自宅の記録はつながらない", `${await st(S1)} ${await st(S2)}`);

    // 一覧
    const sc = await sessionChoicesFor(c1, keyA, near, TZ);
    const scIds = sc.ok ? sc.data.choices.map((c) => `${c.session.id === S1 ? "S1" : c.session.id === S2 ? "S2" : "?"}:${c.state}`) : [];
    check(sc.ok && JSON.stringify(scIds) === JSON.stringify(["S1:current", "S2:free"]), "予定Aの一覧：その日の記録だけ（翌日の記録は出ない）", JSON.stringify(scIds));
    const pc = await planChoicesFor(c1, S2, TZ);
    const pcIds = pc.ok ? pc.data.choices.map((c) => `${c.plan.key.eventId === A ? "A" : c.plan.key.eventId === B ? "B" : "?"}:${c.state}`) : [];
    check(pc.ok && JSON.stringify(pcIds) === JSON.stringify(["A:auto_other", "B:free"]), "記録S2の一覧：その日の予定と、いまのつながり", JSON.stringify(pcIds));

    // つなぐ：自動でつながっていた相手は外れて、判定し直される
    const l1 = await linkSession(c1, S2, keyA);
    check(l1.ok && await st(S2) === "manual:A" && await st(S1) === "auto:B" && await holders(A) === 1,
      "自宅の記録S2を予定Aに手でつなぐ。Aの自動の相手S1は外れ、Bに自動でつながり直す。Aにつながる記録は1つだけ", `${await st(S1)} ${await st(S2)}`);
    const pc2 = await planChoicesFor(c1, S1, TZ);
    const aRow = pc2.ok ? pc2.data.choices.find((c) => c.plan.key.eventId === A) : null;
    check(aRow?.state === "manual_other" && aRow.selectable === false, "ほかの記録と手でつないだ予定は、一覧で選べない");
    const taken = await linkSession(c1, S1, keyA);
    check(!taken.ok && taken.code === "calendar_target_taken" && await st(S1) === "auto:B", "それでもつなごうとすると断られ、S1の元のつながり（B）は残る", JSON.stringify(taken));

    // つなぎ先の変更（外さずに直接）
    const l2 = await linkSession(c1, S2, keyB);
    check(l2.ok && await st(S2) === "manual:B" && await st(S1) === "auto:A", "S2のつなぎ先をAからBへ直接変える。S1はAに自動でつながり直す", `${await st(S1)} ${await st(S2)}`);
    const u2 = await undoLink(c1, l2.data);
    check(u2.ok && !u2.data.differs && await st(S2) === "manual:A" && await st(S1) === "auto:B", "元に戻す：S2は手でAに、S1は自動でBに戻る（つなぎ方も元どおり）", `${await st(S1)} ${await st(S2)}`);

    // 外す → 元に戻す
    const l3 = await unlinkSession(c1, S2);
    check(l3.ok && await st(S2) === "off:-" && await st(S1) === "auto:A", "外す：S2は「自分で外した」、空いたAにS1が自動でつながる", `${await st(S1)} ${await st(S2)}`);
    const S4 = await mk(c1, "2000-03-06T20:00:00+09:00", "home");
    check(await st(S2) === "off:-", "新しい記録を足しても、自分で外した状態はそのまま");
    const u3 = await undoLink(c1, l3.data);
    check(u3.ok && await st(S2) === "manual:A" && await st(S1) === "auto:B", "元に戻す：S2は手でAに戻り、S1はBへ", `${await st(S1)} ${await st(S2)}`);

    // 自動に戻す → 元に戻す
    const l4 = await resetSessionLink(c1, S2);
    check(l4.ok && await st(S2) === "auto:-" && await st(S1) === "auto:A", "自動に戻す：自宅の記録S2は自動ではつながらない。AはS1へ", `${await st(S1)} ${await st(S2)}`);
    const u4 = await undoLink(c1, l4.data);
    check(u4.ok && await st(S2) === "manual:A", "元に戻す：手でつないだ状態に戻る");

    // 手でつないだ状態は、ジムの記録を足しても変わらない（時刻がぴったりの記録でも）
    const S5 = await mk(c1, "2000-03-06T18:00:00+09:00", "gym");
    check(await st(S2) === "manual:A" && await st(S5) !== "auto:A", "時刻ぴったりのジムの記録を足しても、Aは手でつないだS2のまま", `${await st(S2)} ${await st(S5)}`);

    // 元に戻す：ほかで変わっていたら戻さない
    const l5 = await linkSession(c1, S4, keyB);
    await unlinkSession(c1, S4); // 別の端末で変えた、のつもり
    const u5 = await undoLink(c1, l5.data);
    check(!u5.ok && u5.code === "changed_elsewhere" && await st(S4) === "off:-", "別の端末でつなぎが変わっていたら、元に戻さない", JSON.stringify(u5));

    // 同時に2つの記録を同じ予定へ手でつなぐ → 片方だけ
    await resetSessionLink(c1, S4);
    const both = await Promise.all([linkSession(c1, S1, keyB), linkSession(c1, S4, keyB)]);
    const okCount = both.filter((r) => r.ok).length;
    check(okCount === 1 && await holders(B) === 1, "同時に2つの記録を同じ予定へつなぐと、1つだけ成功し、重ならない", JSON.stringify(both.map((r) => r.ok || r.code)));

    // 日付を変える前の確認
    const mv1 = await linksBrokenByMove(c1, { source: "single", eventId: A }, "this", "2000-03-07", "18:00", TZ);
    check(mv1.ok && mv1.data.length === 1 && mv1.data[0].sessionId === S2, "予定Aを別の日に動かす前：手でつないだS2が外れると分かる", JSON.stringify(mv1));
    const mv2 = await linksBrokenByMove(c1, { source: "single", eventId: A }, "this", D, "07:00", TZ);
    check(mv2.ok && mv2.data.length === 0, "同じ日の中で時刻だけ変える：外れない");
    const ed1 = await linksBrokenByEdit(c1, { source: "single", eventId: A }, "this", form({ title: `${tag}_A`, date: "2000-03-08" }), TZ);
    check(ed1.ok && ed1.data.length === 1, "予定Aの日付を入力欄で変える前：外れると分かる");
    const ed2 = await linksBrokenByEdit(c1, { source: "single", eventId: A }, "this", form({ title: `${tag}_A`, startTime: "21:00" }), TZ);
    check(ed2.ok && ed2.data.length === 0, "同じ日の中で時刻を変える：外れない");
    const tm1 = await linkBrokenBySessionTime(c1, S2, "2000-03-08T10:00:00+09:00", TZ);
    const tm2 = await linkBrokenBySessionTime(c1, S2, "2000-03-06T09:00:00+09:00", TZ);
    check(tm1.ok && tm1.data.length === 1 && tm2.ok && tm2.data.length === 0, "記録の日付を変える前：別の日なら外れる、同じ日なら外れない");

    // 動かして外れたつながりは、ドラッグの「元に戻す」でつなぎ直す
    const mv = await movePlan(c1, { source: "single", eventId: A }, "this", "2000-03-07", "18:00", crypto.randomUUID(), TZ);
    check(mv.ok && await st(S2) === "off:-", "（確認のあと）Aを別の日へ動かすと、S2は「自分で外した」になる（記録は残る）");
    const um = await undoMove(c1, { ...mv.data, relink: [{ sessionId: S2, eventId: A }] });
    check(um.ok && await st(S2) === "manual:A", "ドラッグの「元に戻す」で、予定もつながりも元どおり", JSON.stringify(um));

    // アカウント2：見えない・つなげない・外せない
    const t2 = await mk(c2, "2000-03-06T18:30:00+09:00", "gym");
    const x1 = await linkSession(c2, S1, keyA);
    check(!x1.ok, "アカウント2：アカウント1の記録をつなげない", JSON.stringify(x1));
    const x2 = await linkSession(c2, t2, keyA);
    check(!x2.ok && (await c2.from("workout_sessions").select("calendar_event_id").eq("id", t2).single()).data?.calendar_event_id === null,
      "アカウント2：自分の記録をアカウント1の予定につなげない（DB が断る）", JSON.stringify(x2));
    const raw = await c2.from("workout_sessions").update({ calendar_event_id: A, calendar_link_mode: "manual" }).eq("id", t2).select("id");
    check(!!raw.error || (raw.data?.length ?? 0) === 0 || (await c2.from("workout_sessions").select("calendar_event_id").eq("id", t2).single()).data?.calendar_event_id === null,
      "アカウント2：表を直接書きかえても、アカウント1の予定にはつながらない", raw.error?.message);
    const before1 = await st(S1);
    const x3 = await unlinkSession(c2, S1);
    const x4 = await resetSessionLink(c2, S1);
    check(!x3.ok && !x4.ok && await st(S1) === before1, "アカウント2：アカウント1の記録を外せない・自動に戻せない");
    const x5 = await sessionChoicesFor(c2, keyA, near, TZ);
    const x6 = await planChoicesFor(c2, S1, TZ);
    check(!x5.ok && !x6.ok, "アカウント2：アカウント1の予定・記録の一覧を見られない");
    const x7 = await undoLink(c2, { sessionId: S2, before: { mode: "off", ...keyA, eventId: null }, after: { mode: "manual", ...keyA } });
    check(!x7.ok && await st(S2) === "manual:A", "アカウント2：アカウント1の「元に戻す」を使えない");

    // 消す：予定を消しても記録は残る／記録を消しても予定は残る
    await c1.from("calendar_events").delete().eq("id", A);
    const s2row = await c1.from("workout_sessions").select("id, calendar_link_mode, calendar_event_id").eq("id", S2).single();
    check(s2row.data?.id === S2 && s2row.data.calendar_event_id === null && s2row.data.calendar_link_mode === "off",
      "予定Aを消しても、記録S2は残る（つながりだけ外れ「自分で外した」に）", JSON.stringify(s2row.data));
    await deleteSession(c1, S4);
    await deleteSession(c1, S1);
    check((await c1.from("calendar_events").select("id").eq("id", B)).data?.length === 1, "記録を消しても、予定Bは残る");
    void S3;
  }

  console.log("\n[18-2] 前倒し・延期：別の日の予定を記録の日に動かしてつなぐ（2026-12-20、重なりの知らせ 12-21）");
  {
    // 2000年4月を使う。2000-04-03＝月
    const TZ = "Asia/Tokyo";
    const TODAY = "2000-04-01"; // 重なりの調べ（繰り返しは今日から8週間）に使う日
    const form = (o) => ({ kind: "gym", title: `${tag}_延期`, memo: "", allDay: false, date: "2000-04-05", startTime: "18:00",
      durationMin: 60, endDate: "2000-04-05", repeat: false, weekdays: [1], startsOn: "2000-04-05", untilOn: null, ...o });
    const P = crypto.randomUUID();
    const Q = crypto.randomUUID();
    const FAR = crypto.randomUUID();
    const R = crypto.randomUUID();
    cal.c1Events.push(P, Q, FAR);
    cal.c1Series.push(R);
    await createPlan(c1, P, form({ title: `${tag}_P` }), TZ);
    await createPlan(c1, Q, form({ title: `${tag}_Q`, date: "2000-04-10", endDate: "2000-04-10" }), TZ);
    await createPlan(c1, FAR, form({ title: `${tag}_FAR`, date: "2000-05-10", endDate: "2000-05-10" }), TZ);
    await createPlan(c1, R, form({ title: `${tag}_R`, repeat: true, weekdays: [4], startTime: "19:00", startsOn: "2000-04-06", untilOn: "2000-04-27" }), TZ);
    const keyQ = { eventId: Q, seriesId: null, occurrenceDate: null };
    const keyR13 = { eventId: null, seriesId: R, occurrenceDate: "2000-04-13" };
    const mk = async (client, at) => {
      const id = crypto.randomUUID();
      (client === c1 ? pastSessions : cal.c2Sessions).push(id);
      const r = await savePastSet(client, { setId: crypto.randomUUID(), sessionId: id, startedAt: at,
        endedAt: new Date(Date.parse(at) + 3600000).toISOString(), location: "gym",
        exerciseId: COMMON_BENCH, recordType: "weight_reps", weightKg: 40, reps: 10, durationSec: null, rir: null, isUnusual: false });
      if (!r.ok) throw new Error(`記録を作れません：${r.code}`);
      return id;
    };
    const Y = await mk(c1, "2000-04-05T18:10:00+09:00"); // 予定Pに自動でつながる
    const X = await mk(c1, "2000-04-15T10:00:00+09:00"); // 土曜。その日に予定なし
    const st = async (id) => {
      const r = await readLink(c1, id);
      if (!r.ok) return r.code;
      const d = r.data;
      const who = d.eventId === Q ? "Q" : d.eventId === P ? "P" : d.seriesId === R ? `R@${d.occurrenceDate}` : d.eventId || d.seriesId ? "?" : "-";
      return `${d.mode}:${who}`;
    };
    const qRow = async () => (await c1.from("calendar_events").select("starts_at, ends_at").eq("id", Q).single()).data;
    const name = (c) => (c.plan.key.eventId === Q ? "Q" : c.plan.key.eventId === P ? "P" : c.plan.key.eventId === FAR ? "FAR" : `R@${c.plan.key.occurrenceDate}`);

    check(await st(Y) === "auto:P" && await st(X) === "auto:-", "（準備）PはYと自動でつながり、Xは予定なし", `${await st(Y)} ${await st(X)}`);

    const pc = await planChoicesFor(c1, X, TZ);
    const names = pc.ok ? pc.data.postpone.map(name) : [];
    check(pc.ok && pc.data.choices.length === 0 && JSON.stringify(names) === JSON.stringify(["R@2000-04-13", "Q", "R@2000-04-20", "R@2000-04-06", "R@2000-04-27"]),
      "延期の候補：前後20日のつながっていない予定が近い順（ほかの記録とつながったP・21日以上先は出ない）", JSON.stringify(names));

    // 4/15 18:30〜19:30 に「空いていない時間」B（重なりの知らせを確かめる。2026-12-21）
    const B = crypto.randomUUID();
    cal.c1Events.push(B);
    const bMade = await createPlan(c1, B, form({ kind: "busy", title: `${tag}_B`, date: "2000-04-15", endDate: "2000-04-15", startTime: "18:30", durationMin: 60 }), TZ);
    check(bMade.ok, "（準備）4/15 18:30〜19:30 に空いていない時間Bを作る", JSON.stringify(bMade));

    // 1回だけの予定Qを延期 → 元に戻す
    const q0 = await qRow();
    const qMenu = async () => JSON.stringify((await c1.from("proposals").select("menu, revision").eq("calendar_event_id", keyQ.eventId).maybeSingle()).data);
    const qm = await c1.from("proposals").insert({ calendar_event_id: keyQ.eventId, menu: { version: 2, goalLabel: tag } });
    const qm0 = await qMenu();
    check(!qm.error && qm0.includes(tag), "（準備）Qにメニューを付ける", qm.error?.message);
    const d1 = await postponeAndLink(c1, X, keyQ, crypto.randomUUID(), TZ, TODAY);
    const q1 = await qRow();
    check(d1.ok && await st(X) === "manual:Q" && q1.starts_at.startsWith("2000-04-15T09:00") && Date.parse(q1.ends_at) - Date.parse(q1.starts_at) === 3600000,
      "Qを記録の日（4/15）に時刻・長さそのままで動かし、Xと手でつなぐ", JSON.stringify({ d1: d1.ok || d1.code, q1, st: await st(X) }));
    const hasOnly = (d, t) => d.ok && d.data.conflicts.length === 1 && d.data.conflicts[0].includes(`${tag}_${t}`);
    check(hasOnly(d1, "B"), "重なりの知らせ：動かした先で重なるBだけが出る（動かしたQ自身は出ない）", JSON.stringify(d1.ok && d1.data.conflicts));
    const again = await postponeAndLink(c1, X, keyR13, crypto.randomUUID(), TZ, TODAY);
    check(!again.ok && again.code === "already_linked", "もうつながっている記録は延期できない", JSON.stringify(again));
    const qm1 = await qMenu();
    const u1 = await undoPostpone(c1, d1.data.undo);
    check(qm1 === qm0 && (await qMenu()) === qm0, "延期しても、元に戻しても、Qのメニューは同じ");
    const q2 = await qRow();
    check(u1.ok && await st(X) === "auto:-" && q2.starts_at === q0.starts_at && q2.ends_at === q0.ends_at, "元に戻す：Qは4/10に戻り、Xは予定なしに戻る", JSON.stringify({ u1, q2 }));

    // 繰り返しの回（4/13）を延期 → その回だけ動く → 元に戻す
    const d2 = await postponeAndLink(c1, X, keyR13, crypto.randomUUID(), TZ, TODAY);
    const ex = await c1.from("calendar_events").select("id, starts_at").eq("series_id", R).eq("occurrence_date", "2000-04-13").maybeSingle();
    if (ex.data?.id) cal.c1Events.push(ex.data.id);
    const others = await planChoicesFor(c1, Y, TZ);
    check(d2.ok && await st(X) === "manual:R@2000-04-13" && ex.data?.starts_at?.startsWith("2000-04-15T10:00"),
      "繰り返しの4/13の回だけを4/15 19:00に動かして、Xとつなぐ", JSON.stringify({ d2: d2.ok || d2.code, ex: ex.data, st: await st(X) }));
    check(hasOnly(d2, "B"), "繰り返しの回の延期でも、重なるBだけが出る（その回自身・ほかの回は出ない）", JSON.stringify(d2.ok && d2.data.conflicts));
    const r20 = await c1.rpc("calendar_items", { p_from: "2000-04-19", p_to: "2000-04-21" });
    check(!r20.error && (r20.data ?? []).some((x) => x.series_id === R && x.occurrence_date === "2000-04-20"), "ほかの回（4/20）はそのまま", r20.error?.message);
    const u2 = await undoPostpone(c1, d2.data.undo);
    const ex2 = await c1.from("calendar_events").select("id, starts_at, cancelled").eq("series_id", R).eq("occurrence_date", "2000-04-13").maybeSingle();
    check(u2.ok && await st(X) === "auto:-" && !ex2.data, "元に戻す：4/13の回は元の日に戻り、Xは予定なしに戻る", JSON.stringify({ u2, ex2: ex2.data }));
    void others;

    // 範囲外・つながっている予定は延期できない（画面を通らずに送っても）
    const far = await postponeAndLink(c1, X, { eventId: FAR, seriesId: null, occurrenceDate: null }, crypto.randomUUID(), TZ, TODAY);
    const pp = await postponeAndLink(c1, X, { eventId: P, seriesId: null, occurrenceDate: null }, crypto.randomUUID(), TZ, TODAY);
    check(!far.ok && far.code === "postpone_unavailable" && !pp.ok && pp.code === "postpone_unavailable" && await st(Y) === "auto:P" && await st(X) === "auto:-",
      "21日以上離れた予定・ほかの記録とつながった予定は断られ、何も変わらない", JSON.stringify([far, pp]));

    // アカウント2：アカウント1の予定・記録で延期できない
    const T = await mk(c2, "2000-04-15T11:00:00+09:00");
    const z1 = await postponeAndLink(c2, X, keyQ, crypto.randomUUID(), TZ, TODAY);
    const z2 = await postponeAndLink(c2, T, keyQ, crypto.randomUUID(), TZ, TODAY);
    const q3 = await qRow();
    check(!z1.ok && !z2.ok && q3.starts_at === q0.starts_at && await st(X) === "auto:-",
      "アカウント2：アカウント1の記録も、自分の記録とアカウント1の予定でも延期できない（予定は動かない）", JSON.stringify([z1, z2]));
    const z3 = await undoPostpone(c2, { link: { sessionId: X, before: { mode: "auto", eventId: null, seriesId: null, occurrenceDate: null }, after: { mode: "auto", eventId: null, seriesId: null, occurrenceDate: null } },
      move: { type: "event", id: Q, prev: { all_day: false, starts_at: "2000-04-01T09:00:00.000Z", ends_at: "2000-04-01T10:00:00.000Z", start_date: null, end_date: null } } });
    const q4 = await qRow();
    check(!z3.ok && q4.starts_at === q0.starts_at, "アカウント2：アカウント1の予定を「元に戻す」で動かせない", JSON.stringify(z3));
  }

  console.log("\n[19] 前日チェックの案内（明日のジム予定・今日の記録済み）");
  {
    // 2000年6月を使う。「今」を 2000-06-05（月）の昼に決める → 明日＝2000-06-06（火）
    const TZ = "Asia/Tokyo";
    const NOW = new Date("2000-06-05T03:00:00Z");
    const form = (o) => ({ kind: "gym", title: `${tag}_前日`, memo: "", allDay: false, date: "2000-06-06", startTime: "18:00",
      durationMin: 60, endDate: "2000-06-06", repeat: false, weekdays: [2], startsOn: "2000-06-06", untilOn: null, ...o });
    const G = crypto.randomUUID();
    const B = crypto.randomUUID();
    const N = crypto.randomUUID();
    const W = crypto.randomUUID();
    cal.c1Events.push(G, B, N);
    cal.c1Series.push(W);
    const mine = (g) => (g.ok ? g.data.plans.filter((p) => p.title.startsWith(tag)).map((p) => p.title.slice(tag.length + 1)) : null);

    const g0 = await loadDayBeforeGuide(c1, TZ, NOW);
    check(g0.ok && g0.data.today === "2000-06-05" && g0.data.tomorrow === "2000-06-06" && mine(g0).length === 0,
      "予定がないとき：明日の予定は0件（今日・明日はその人の時間帯）", JSON.stringify(g0));
    await createPlan(c1, G, form({ title: `${tag}_夜` }), TZ);
    await createPlan(c1, B, form({ kind: "busy", title: `${tag}_用事`, startTime: "12:00" }), TZ);
    await createPlan(c1, N, form({ title: `${tag}_前の晩`, date: "2000-06-05", endDate: "2000-06-06", startTime: "23:30", durationMin: 90 }), TZ);
    await createPlan(c1, W, form({ title: `${tag}_毎週朝`, repeat: true, weekdays: [2], startTime: "07:00", startsOn: "2000-05-30", untilOn: "2000-06-27" }), TZ);
    const g1 = await loadDayBeforeGuide(c1, TZ, NOW);
    check(JSON.stringify(mine(g1)) === JSON.stringify(["毎週朝", "夜"]),
      "明日のジム予定：毎週の回と1回だけの予定が始まる順に出る（空いていない時間・前の日に始まる予定は出ない）", JSON.stringify(mine(g1)));
    check(g1.ok && g1.data.checked === false, "今日の前日チェックがまだ → 記録済みではない");

    const del = await deletePlan(c1, { source: "series", seriesId: W, occurrenceDate: "2000-06-06", eventId: null }, "this", crypto.randomUUID());
    const ex = await c1.from("calendar_events").select("id").eq("series_id", W).eq("occurrence_date", "2000-06-06").maybeSingle();
    if (ex.data?.id) cal.c1Events.push(ex.data.id);
    const g2 = await loadDayBeforeGuide(c1, TZ, NOW);
    check(del.ok && JSON.stringify(mine(g2)) === JSON.stringify(["夜"]), "「この予定のみ」で消した毎週の回は数えない", JSON.stringify({ del, m: mine(g2) }));

    const yesterdayLog = await saveConditionLog(c1, { kind: "day_before", logDate: "2000-06-04" }, { sleepHours: 7, fatigue: 2, soreness: 1 }, false);
    if (yesterdayLog.ok) condIds.c1.push(yesterdayLog.data.id);
    const g3 = await loadDayBeforeGuide(c1, TZ, NOW);
    check(yesterdayLog.ok && g3.ok && g3.data.checked === false, "昨日の日付の前日チェックは「今日の記録済み」にならない", JSON.stringify(yesterdayLog));
    const todayLog = await saveConditionLog(c1, { kind: "day_before", logDate: "2000-06-05" }, { sleepHours: 7, fatigue: 2, soreness: 1 }, false);
    if (todayLog.ok) condIds.c1.push(todayLog.data.id);
    const g4 = await loadDayBeforeGuide(c1, TZ, NOW);
    check(todayLog.ok && g4.ok && g4.data.checked === true, "今日の日付の前日チェックがある → 記録済み", JSON.stringify(todayLog));

    const o = await loadDayBeforeGuide(c2, TZ, NOW);
    check(o.ok && mine(o).length === 0 && o.data.checked === false, "アカウント2には、アカウント1の予定も前日チェックも出ない", JSON.stringify(o));
  }

  console.log("\n[20] 提案の計算に使う記録の読み込み（フェーズ3 手順3-2）");
  {
    const S = crypto.randomUUID();
    pastSessions.push(S);
    const put = (exerciseId, v) => savePastSet(c1, { setId: crypto.randomUUID(), sessionId: S, startedAt: "2000-07-03T09:00:00Z",
      endedAt: "2000-07-03T10:00:00Z", location: "gym", exerciseId, isUnusual: false, rir: null, weightKg: null, reps: null, ...v });
    const saved = [
      await put(COMMON_BENCH, { weightKg: 60, reps: 10 }),
      await put(COMMON_BENCH, { weightKg: 60, reps: 9, rir: 1 }),
      await put("00000000-0000-4000-8000-000000000045", { recordType: "assisted_reps", weightKg: 30, reps: 10, rir: 2 }),
      await put("00000000-0000-4000-8000-000000000057", { recordType: "time_only", durationSec: 45 }),
    ];
    check(saved.every((x) => x.ok), "テスト用の回を作れた", JSON.stringify(saved.filter((x) => !x.ok)));

    const [one, src1, two, none] = await Promise.all([loadMenuInput(c1), loadMenuSource(c1), loadMenuInput(c2), loadMenuSource(anon)]);
    check(one.ok && src1.ok && two.ok, "2つのアカウントとも読み込める");
    if (one.ok && src1.ok && two.ok) {
      const s = one.data.data.sessions.find((x) => x.id === S);
      const bench = s?.exercises.find((e) => e.name === one.data.keyOf.get(COMMON_BENCH));
      check(s?.time.toISOString() === "2000-07-03T10:00:00.000Z" && s.exercises.length === 3, "回の時刻と3つの種目が読める", JSON.stringify(s));
      check(bench?.sets.length === 2 && bench.sets[0].weight === 60 && bench.rir === 1 && bench.e1rm === 80, "重さ・回数・あと何回・推定1RMが正しい", JSON.stringify(bench));
      check(one.data.data.catalog["アシスト懸垂"]?.propose === false && one.data.data.catalog["プランク"]?.propose === false, "補助重量・時間の種目は提案しない印が付く");
      check(src1.data.exercises.filter((e) => !e.isOwn).length === 57, "共通の57種目が全部読める");
      const count = await c1.from("workout_sessions").select("id", { count: "exact", head: true }).not("ended_at", "is", null);
      check(count.count === src1.data.sessions.length, "終えた回がもれなく読める", `${count.count} / ${src1.data.sessions.length}`);
      check(src1.data.sessions.every((x) => x.endedAt), "終えていない回は入らない");
      check(!two.data.data.sessions.some((x) => x.id === S) && !two.data.idOf.has(tag), "アカウント2には、アカウント1の回も自分の種目も出ない");
      const p = buildProposal(one.data.data, new Date(), []);
      check(!p.empty && p.items.length > 0, "読み込んだ記録から提案を計算できる");
    }
    check(!none.ok || (none.data.sessions.length === 0 && none.data.conditions.length === 0), "未ログイン：記録は読めない");
  }

  console.log("\n[21] 候補の日時：本物の予定・繰り返しから探す（フェーズ3 手順3-3）");
  {
    // 2000年8月を使う。「今」は 2000-08-07（月）12:00。最後の筋トレは 08-01（回復の目安は過ぎている）
    const TZ = "Asia/Tokyo";
    const NOW = new Date("2000-08-07T03:00:00Z");
    const ids = { BUSY: crypto.randomUUID(), GYM: crypto.randomUUID(), DAY: crypto.randomUUID() };
    cal.c1Series.push(ids.BUSY, ids.GYM);
    cal.c1Events.push(ids.DAY);
    const form = (o) => ({ kind: "busy", title: `${tag}_候補`, memo: "", allDay: false, date: "2000-08-07", startTime: "18:00", durationMin: 240,
      endDate: "2000-08-07", repeat: false, weekdays: [1], startsOn: "2000-08-07", untilOn: null, ...o });
    const base = toMenuInput({ timeZone: TZ, goal: "hypertrophy", sessionMinutes: 60, conditions: [], weights: [], activities: [],
      exercises: [{ id: COMMON_BENCH, name: "ベンチプレス", equipment: "barbell", isOwn: false, recordType: "weight_reps", step: 2.5, push: 1, pull: 0, legsFront: 0, posterior: 0 }],
      sessions: [{ id: "s", endedAt: "2000-08-01T10:00:00Z", sets: [{ id: "x", session_id: "s", exercise_id: COMMON_BENCH, set_number: 1, record_type: "weight_reps",
        weight_kg: 60, reps: 10, duration_sec: null, rir: 2, is_unusual: false, created_at: "2000-08-01T09:00:00Z" }] }] });
    const slots = async (client) => {
      const s = await loadSchedule(client, TZ, NOW);
      if (!s.ok) return s.code;
      // 2000年より後の本物の記録は、この確認には関係ないので外す
      const p = buildMenuProposal(base, { rows: s.data.rows.filter((r) => r.title.startsWith(tag)), workoutStarts: s.data.workoutStarts.filter((w) => w < "2000-10") }, NOW);
      return p.candidates.map((c) => new Date(+c.start + 9 * 3600000).toISOString().slice(5, 16).replace("T", " ")).join(",");
    };
    const eq = async (client, want, label) => {
      const got = await slots(client);
      check(got === want, label, got);
    };
    await eq(c1, "08-07 18:00,08-08 18:00,08-09 18:00", "予定がなければ、今日から3日");
    // 毎週 月・火・水 18:00〜22:00 は空いていない ／ 毎週 木 はジム
    const mk = [
      await createPlan(c1, ids.BUSY, form({ repeat: true, weekdays: [1, 2, 3] }), TZ),
      await createPlan(c1, ids.GYM, form({ kind: "gym", repeat: true, weekdays: [4], startTime: "07:00", durationMin: 60, startsOn: "2000-08-10" }), TZ),
    ];
    check(mk.every((x) => x.ok), "毎週の予定を作れた", JSON.stringify(mk));
    await eq(c1, "08-11 18:00,08-12 09:00,08-13 09:00", "毎週の空いていない時間と、毎週のジムの日を避ける");
    const occ = (seriesId, occurrenceDate) => ({ source: "series", seriesId, occurrenceDate, eventId: null });
    const track = async () => {
      const ex = await c1.from("calendar_events").select("id").in("series_id", [ids.BUSY, ids.GYM]);
      for (const e of ex.data ?? []) if (!cal.c1Events.includes(e.id)) cal.c1Events.push(e.id);
    };
    const d1 = await deletePlan(c1, occ(ids.BUSY, "2000-08-08"), "this", crypto.randomUUID());
    await track();
    check(d1.ok, "毎週の予定の1回だけを消せた", JSON.stringify(d1));
    await eq(c1, "08-08 18:00,08-11 18:00,08-12 09:00", "1回だけ消した日は、候補に戻る");
    const m1 = await c1.from("calendar_events").insert({ series_id: ids.GYM, occurrence_date: "2000-08-10", kind: "gym", title: `${tag}_候補`, all_day: false,
      starts_at: "2000-08-11T09:00:00Z", ends_at: "2000-08-11T10:00:00Z" });
    await track();
    check(!m1.error, "毎週のジムの1回だけを、木曜から金曜へ動かした", m1.error?.message);
    await eq(c1, "08-08 18:00,08-10 18:00,08-12 09:00", "1回だけ動かしたジムは、動かした先の日を避け、元の日は候補に戻る");
    const w1 = await createPlan(c1, ids.DAY, form({ allDay: true, date: "2000-08-12", endDate: "2000-08-13" }), TZ);
    check(w1.ok, "終日の予定を作れた", JSON.stringify(w1));
    await eq(c1, "08-08 18:00,08-10 18:00,08-18 18:00", "2日続く終日の予定の日と、次の週の毎週の予定を避ける");
    const S = crypto.randomUUID();
    pastSessions.push(S);
    const sv = await savePastSet(c1, { setId: crypto.randomUUID(), sessionId: S, startedAt: "2000-08-07T22:30:00Z", endedAt: "2000-08-07T23:00:00Z",
      location: "gym", exerciseId: COMMON_BENCH, weightKg: 40, reps: 10, rir: null, isUnusual: false });
    check(sv.ok, "筋トレ記録を作れた", JSON.stringify(sv));
    await eq(c1, "08-10 18:00,08-18 18:00,08-19 09:00", "筋トレ記録がある日（日本の朝）を避ける");
    await eq(c2, "08-07 18:00,08-08 18:00,08-09 18:00", "アカウント2の候補は、アカウント1の予定と記録に影響されない");
    check(!(await loadSchedule(anon, TZ, NOW)).ok, "未ログイン：予定は読めない");
    const real = await loadMenuProposal(c1);
    check(real.ok && (real.data.proposal.empty || real.data.proposal.candidates.every((c) => c.start >= new Date(Date.now() - 60000))), "本物の記録と予定から、最後まで計算できる", real.ok ? "" : real.code);
  }

  console.log("\n[22] 提案の登録（フェーズ3 手順3-4-②）");
  {
    // 2099年5月8日（金）を使う（過ぎた時刻は登録できないため。月〜木は、[21] の毎週の予定がずっと先まで入っている）
    const TZ = "Asia/Tokyo";
    const A = crypto.randomUUID();
    const B = crypto.randomUUID();
    const C = crypto.randomUUID();
    const D = crypto.randomUUID();
    cal.c1Events.push(A, B, C);
    cal.c2Events.push(D);
    const menu = { version: 2, goalLabel: tag, side: "全身", restText: null, cardio: null, focus: [], changes: [], ready: { label: "通常", reasons: [] }, diet: false, references: [],
      items: [{ exerciseId: COMMON_BENCH, name: "ベンチプレス", type: "weight_reps", weight: 62.5, reps: "8〜12回", sets: 3, rest: "1〜2分", rir: "", tags: [], reasons: ["理由"], origin: { weight: 62.5, reps: "8〜12回", sets: 3 } }] };
    const at = (h) => `2099-05-08T${h}:00:00Z`; // 日本時間は +9時間
    const reg = (c, eventId, s = "09", e = "10", allowOverlap = false) => registerProposal(c, { eventId, startsAt: at(s), endsAt: at(e), menu, allowOverlap }, TZ);
    const both = await Promise.all([reg(c1, A), reg(c1, A), reg(c1, A)]);
    check(both.every((r) => r.ok) && both.filter((r) => !r.already).length === 1, "同じ登録を3回同時に送っても、作るのは1回だけ", JSON.stringify(both));
    const evs = await c1.from("calendar_events").select("id, title, memo").gte("starts_at", at("00")).lt("starts_at", at("23"));
    check(evs.data?.length === 1 && evs.data[0].title === "ジム（全身）" && evs.data[0].memo === null, "予定は1件。メモは空いている", JSON.stringify(evs.data));
    const ov = await reg(c1, B, "09", "11");
    check(!ov.ok && ov.code === "overlap" && ov.conflicts.length === 1 && ov.conflicts[0].includes("18:00〜19:00"), "重なる予定があれば、作らずに知らせる", JSON.stringify(ov));
    check(!(await reg(c1, B, "00", "01")).ok, "同じ日の別のジムも知らせる");
    check((await c1.from("calendar_events").select("id").eq("id", B)).data?.length === 0, "知らせただけのときは、予定を作らない");
    check((await reg(c1, B, "09", "11", true)).ok, "「このまま登録」なら作れる");
    const two = await reg(c2, D);
    check(two.ok, "アカウント2の登録は、アカウント1の予定と重ならない", JSON.stringify(two));
    const got = await loadRegisteredMenu(c1, A);
    check(got.ok && got.data?.menu.items[0].weight === 62.5 && got.data.menu.goalLabel === tag, "予定からメニューを読める", JSON.stringify(got));
    const other = await loadRegisteredMenu(c2, A);
    check(other.ok && other.data === null, "他人のメニューは見えない");
    check(blocked(await c2.from("proposals").delete().eq("calendar_event_id", A).select()), "他人のメニューは消せない");
    check(blocked(await c2.from("proposals").insert({ calendar_event_id: C, menu }).select()), "ない予定にメニューは付けられない");
    check(!(await reg(c2, A)).ok, "他人の予定の番号では登録できない");
    // 登録したあとに直す（2026-12-26）
    const plank = { ...menu.items[0], exerciseId: "00000000-0000-4000-8000-000000000057", name: "プランク", type: "time_only", weight: null, reps: "30〜60秒", origin: null };
    const next = [plank, { ...menu.items[0], weight: 65, sets: 4 }];
    const rev = async () => (await loadRegisteredMenu(c1, A)).data?.revision;
    const same = async (want) => JSON.stringify((await loadRegisteredMenu(c1, A)).data?.menu.items) === JSON.stringify(want);
    const r1 = await rev();
    const twice = await Promise.all([updateRegisteredItems(c1, A, next, r1), updateRegisteredItems(c1, A, next, r1), updateRegisteredItems(c1, A, next, r1)]);
    check(twice.every((r) => r.ok) && (await rev()) === r1 + 1 && (await same(next)), "登録したメニューを直せる（追加・並び替え・重さ・セット数）。3回同時に送っても1回分", JSON.stringify(twice));
    const stale = await updateRegisteredItems(c1, A, [plank], r1);
    check(!stale.ok && stale.code === "changed_elsewhere" && (await same(next)), "古い画面からは上書きできない", JSON.stringify(stale));
    const theirs = await updateRegisteredItems(c2, A, [plank], r1 + 1);
    check(!theirs.ok && blocked(await c2.from("proposals").update({ menu }).eq("calendar_event_id", A).select()) && (await same(next)), "他人のメニューは直せない", JSON.stringify(theirs));
    check(!(await updateRegisteredItems(anon, A, [plank], r1 + 1)).ok && blocked(await anon.from("proposals").update({ menu }).eq("calendar_event_id", A).select()), "未ログイン：直せない");
    check(blocked(await c1.from("proposals").update({ calendar_event_id: B }).eq("calendar_event_id", A).select()) && blocked(await c1.from("proposals").update({ revision: 1 }).eq("calendar_event_id", A).select()), "中身のほか（どの予定か・版）は変えられない");
    const opt = await loadMenuOptions(c1);
    check(opt.ok && opt.data.exercises.some((e) => e.type === "time_only") && opt.data.exercises.some((e) => e.type === "assisted_reps"), "直す画面で、時間だけ・補助の種目も選べる", opt.ok ? "" : opt.code);
    // 日時を変えても、メニューはそのまま
    const single = { source: "single", eventId: A };
    const kept = async (label, r) => check(r.ok && (await same(next)), label, JSON.stringify(r));
    const mv = await movePlan(c1, single, "this", "2099-05-09", "10:00", crypto.randomUUID(), TZ);
    await kept("予定を動かしても、メニューは同じ", mv);
    await kept("「元に戻す」でも、メニューは同じ", await undoMove(c1, mv.data));
    await kept("予定の名前・日時・メモを直しても、メニューは同じ", await editPlan(c1, single, "this", { kind: "gym", title: `${tag}_直した`, memo: "メモ", allDay: false, date: "2099-05-08",
      startTime: "20:00", durationMin: 90, endDate: "2099-05-08", repeat: false, weekdays: [5], startsOn: "2099-05-08", untilOn: null }, crypto.randomUUID(), TZ));
    check(!(await loadRegisteredMenu(anon, A)).ok && !(await reg(anon, C)).ok, "未ログイン：見る・登録はできない");
    const past = await registerProposal(c1, { eventId: C, startsAt: "2020-01-01T09:00:00Z", endsAt: "2020-01-01T10:00:00Z", menu, allowOverlap: true }, TZ);
    check(!past.ok && past.code === "proposal_past", "過ぎた時刻は断る", JSON.stringify(past));
    const month = await loadCalendarRange(c1, "2099-05-01", "2099-05-31", TZ);
    check(month.ok && month.data.filter((e) => e.detail.hasMenu).length === 2, "カレンダーの予定に、メニューの印が付く", month.ok ? "" : month.code);
    const del = await deletePlan(c1, { source: "single", eventId: A }, "this", crypto.randomUUID());
    const gone = await c1.from("proposals").select("calendar_event_id").eq("calendar_event_id", A);
    check(del.ok && gone.data?.length === 0, "予定を消すと、メニューも消える");
  }

  console.log("\n[23] 行ける日の設定（フェーズ3 手順3-5-①）");
  {
    const uid = body.u2;
    const before = await c2.from("profiles").select(SCHEDULE_COLUMNS).eq("id", uid).single();
    check(!before.error, "（準備）アカウント2の今の設定を読める", before.error?.message);
    if (!before.error) {
      scheduleBackup.row = before.data;
      scheduleBackup.saved = true;
      const s = { days: [1, 3, 6], weekday: { from: 1140, to: 1440 }, weekend: { from: 480, to: 720 }, split: "upper_lower", priority: "post" };
      const r = await saveSchedule(c2, uid, s);
      const f = await fetchSchedule(c2);
      check(r.ok && f.ok && JSON.stringify(f.data) === JSON.stringify(s), "保存して、同じ内容を読める", r.ok ? "" : r.code);
      const src = await loadMenuSource(c2);
      check(src.ok && JSON.stringify(src.data.schedule) === JSON.stringify(s), "提案の計算に、本人の設定が渡る");
      const inp = await loadMenuInput(c2);
      check(inp.ok && inp.data.data.cfg.split === "上下交互", "分け方も計算に渡る");
      const bad = async (row) => !!(await c2.from("profiles").update(row).eq("id", uid)).error;
      check(await bad({ gym_days: [] }), "曜日が0個は止まる");
      check(await bad({ gym_days: [7] }), "ない曜日は止まる");
      check(await bad({ gym_weekday_from: 1200, gym_weekday_to: 1200 }), "始まりと終わりが同じは止まる");
      check(await bad({ gym_weekend_to: 1470 }), "24:00 より後は止まる");
      check(await bad({ gym_split: "x" }), "ない分け方は止まる");
      check(await bad({ gym_split: null }), "半分だけの設定は止まる");
      check(await bad({ gym_priority: "chest" }), "ない部位は止まる");
      check(inp.ok && inp.data.priority === "post", "優先したい部位も計算に渡る");
      check(blocked(await c1.from("profiles").select("gym_days").eq("id", uid)), "アカウント1：他人の設定を見られない");
      check(blocked(await c1.from("profiles").update({ gym_split: "full" }).eq("id", uid).select("id")), "アカウント1：他人の設定を直せない");
      check(!(await saveSchedule(c1, uid, s)).ok, "アカウント1：保存の部品を使っても他人の設定は直せない");
      check(blocked(await anon.from("profiles").select("gym_days")), "未ログイン：設定を見られない");
      const still = await fetchSchedule(c2);
      check(still.ok && JSON.stringify(still.data) === JSON.stringify(s), "アカウント2の設定は変わっていない");
    }
  }

  console.log("\n[9] アカウント1の記録が無事か");
  const checks = [
    ["exercises", made.exercise, (r) => r.name === tag && r.equipment === "dumbbell" && r.archived_at === null],
    ["workout_sessions", made.session, (r) => r.memo === tag],
    ["workout_sets", made.set, (r) => r.reps === 10],
    ["condition_logs", made.condition, (r) => r.fatigue === 3],
    ["body_weights", made.weight, (r) => Number(r.weight_kg) === 60],
    ["activities", made.activity, (r) => r.minutes === 30 && r.activity_code === "other" && r.custom_name === tag],
  ];
  for (const [table, rowId, same] of checks) {
    const r = await c1.from(table).select("*").eq("id", rowId);
    check(r.data?.length === 1 && same(r.data[0]), `${table}：残っていて、変わっていない`);
  }
}

async function cleanup() {
  console.log("\n[後片付け] テストで作った記録を消す");
  // フェーズ2：カレンダーのテスト（予定・繰り返し・アカウント2の記録）
  for (const [n, c, table, ids] of [[1, c1, "calendar_events", cal.c1Events], [1, c1, "calendar_series", cal.c1Series],
    [2, c2, "calendar_events", cal.c2Events], [2, c2, "workout_sessions", cal.c2Sessions]]) {
    if (!ids.length) continue;
    await c.from(table).delete().in("id", ids);
    const left = await c.from(table).select("id").in("id", ids);
    check(left.data?.length === 0, `${table}（カレンダーテスト・アカウント${n}）：消した`);
  }
  // 手順9-5：運動記録
  for (const [n, c, ids] of [[1, c1, actIds.c1], [2, c2, actIds.c2]]) {
    if (!ids.length) continue;
    await c.from("activities").delete().in("id", ids);
    const left = await c.from("activities").select("id").in("id", ids);
    check(left.data?.length === 0, `activities（運動記録テスト・アカウント${n}）：消した`);
  }
  // 手順9-4：体調（回を消してもつながりが空になって残るので、先に消す）
  for (const [n, c, ids] of [[1, c1, condIds.c1], [2, c2, condIds.c2]]) {
    if (!ids.length) continue;
    await c.from("condition_logs").delete().in("id", ids);
    const left = await c.from("condition_logs").select("id").in("id", ids);
    check(left.data?.length === 0, `condition_logs（体調テスト・アカウント${n}）：消した`);
  }
  // セット・体調 → トレーニング → 種目 の順に消す
  if (u2Condition) {
    await c2.from("condition_logs").delete().eq("id", u2Condition);
    check((await c2.from("condition_logs").select("id").eq("id", u2Condition)).data?.length === 0, "condition_logs（アカウント2）：消した");
  }
  await c1.from("exercise_preferences").delete().eq("exercise_id", COMMON_SQUAT);
  if (made.pref) {
    await c1.from("exercise_preferences").delete().eq("exercise_id", COMMON_BENCH);
    const left = await c1.from("exercise_preferences").select("exercise_id").eq("exercise_id", COMMON_BENCH);
    check(left.data?.length === 0, "exercise_preferences：消した");
  }
  for (const sid of pastSessions) await c1.from("workout_sessions").delete().eq("id", sid);
  if (pastSessions.length) {
    const left = await c1.from("workout_sessions").select("id").in("id", pastSessions);
    check(left.data?.length === 0, "過去の回（テスト用）：消した");
  }
  // 種目の追加A・B：テストで作った自分の種目（記録のある種目もあるので、過去の回のあとで消す）
  for (const [n, c, ids] of [[1, c1, ownIds.c1], [2, c2, ownIds.c2]]) {
    if (!ids.length) continue;
    await c.from("exercises").delete().in("id", ids);
    const left = await c.from("exercises").select("id").in("id", ids);
    check(left.data?.length === 0, `exercises（自分の種目テスト・アカウント${n}）：消した`);
  }
  const order = [
    [c1, "workout_sets", made.set],
    [c1, "condition_logs", made.condition],
    [c1, "workout_sessions", made.session],
    [c1, "exercises", made.exercise],
    [c1, "body_weights", made.weight],
    [c1, "activities", made.activity],
    [c2, "workout_sessions", u2SessionId],
  ];
  for (const [client, table, rowId] of order) {
    if (!rowId) continue;
    await client.from(table).delete().eq("id", rowId);
    const left = await client.from(table).select("id").eq("id", rowId);
    check(left.data?.length === 0, `${table}：消した`);
  }
  // 手順9-3：テスト用の測定を消し、設定を元に戻す
  for (const [n, c, uid] of [[1, c1, body.u1], [2, c2, body.u2]]) {
    if (!uid) continue;
    await c.from("body_weights").delete().in("measured_on", [body.day, "2000-02-02"]);
    const left = await c.from("body_weights").select("id").in("measured_on", [body.day, "2000-02-02"]);
    check(left.data?.length === 0, `body_weights（体組成テスト・アカウント${n}）：消した`);
    const p = body.profiles[n];
    if (p) {
      await c.from("profiles").update({ height_cm: p.height_cm, birth_month: p.birth_month, sex: p.sex }).eq("id", uid);
      const now = await c.from("profiles").select("height_cm, birth_month, sex").eq("id", uid).single();
      check(
        now.data?.height_cm === p.height_cm && now.data?.birth_month === p.birth_month && now.data?.sex === p.sex,
        `profiles（アカウント${n}）：設定を元に戻した`,
      );
    }
  }
  // 手順3-5-①：アカウント2の行ける日の設定を元に戻す
  if (scheduleBackup.saved && body.u2) {
    await c2.from("profiles").update(scheduleBackup.row).eq("id", body.u2);
    const now = await c2.from("profiles").select(SCHEDULE_COLUMNS).eq("id", body.u2).single();
    check(JSON.stringify(now.data) === JSON.stringify(scheduleBackup.row), "行ける日の設定（アカウント2）：元に戻した");
  }
  // 手順10：アカウント2の設定を元に戻す（消すことはできない決まりなので、元が「なし」なら残る）
  if (settingsBackup.saved && body.u2) {
    const b = settingsBackup.row;
    if (b) {
      const r = await c2.from("user_settings").update({
        goal: b.goal, experience: b.experience, session_minutes: b.session_minutes, weekly_sessions: b.weekly_sessions,
        location: b.location, home_equipment: b.home_equipment, course: b.course, weekly_target: b.weekly_target,
      }).eq("user_id", body.u2);
      check(!r.error, "user_settings（アカウント2）：設定を元に戻した", r.error?.message);
    } else {
      console.log("  メモ アカウント2は元は未設定でした。答えは消せない決まりなので、テストの答えが残ります（テスト用アカウントなので問題なし）");
    }
  }
  // 念のため、名前に印が付いたものも探す
  const strayEx = await c1.from("exercises").select("id").like("name", `${tag}%`);
  const straySes = await c2.from("workout_sessions").select("id").eq("memo", tag);
  check((strayEx.data?.length ?? 0) === 0 && (straySes.data?.length ?? 0) === 0, "テストの記録は残っていない");
  await c1.auth.signOut();
  await c2.auth.signOut();
}

try {
  await main();
} catch (e) {
  fail++;
  console.log(`  NG   途中で止まりました：${e.message}`);
} finally {
  await cleanup();
  console.log(`\n結果：OK ${pass} 件 / NG ${fail} 件`);
  process.exit(fail === 0 ? 0 : 1);
}
