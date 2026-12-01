// フェーズ1 手順7：本物のSupabaseで、RLS（守りの設定）が効いているかを2つのアカウントで確かめる。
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

const tag = `RLSテスト_${Date.now()}`;
const made = {}; // アカウント1が作ったもの（後で消す）
let u2SessionId = null;

async function main() {
  const u1 = await signIn(c1, 1);
  const u2 = await signIn(c2, 2);
  check(u1 !== u2, "2つのアカウントは別の人");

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
    ["exercises", { id: made.exercise, created_by: u1, name: tag, push: 1 }],
    ["workout_sessions", { id: made.session, location: "gym", memo: tag }],
    ["workout_sets", { id: made.set, session_id: made.session, exercise_id: made.exercise, set_number: 1, weight_kg: 50, reps: 10 }],
    ["condition_logs", { id: made.condition, kind: "post_workout", session_id: made.session, fatigue: 3 }],
    // 実際の記録とぶつからないよう、昔の日付を使う
    ["body_weights", { id: made.weight, measured_on: "2000-01-01", weight_kg: 60 }],
    ["activities", { id: made.activity, done_on: "2000-01-01", kind: tag, minutes: 30, intensity: 2 }],
  ];
  for (const [table, row] of steps) {
    const r = await c1.from(table).insert(row).select("id");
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

  console.log("\n[3] アカウント2が、アカウント1の名前で記録を足す");
  const asU1 = [
    ["workout_sessions", { user_id: u1, location: "gym" }],
    ["workout_sets", { user_id: u1, session_id: made.session, exercise_id: made.exercise, set_number: 2, weight_kg: 50, reps: 10 }],
    ["condition_logs", { user_id: u1, kind: "day_before", fatigue: 3 }],
    ["body_weights", { user_id: u1, measured_on: "2000-01-02", weight_kg: 60 }],
    ["activities", { user_id: u1, done_on: "2000-01-02", kind: tag, minutes: 30, intensity: 2 }],
    ["exercises", { created_by: u1, name: `${tag}_2`, push: 1 }],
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

  console.log("\n[5] 共通の種目・自分の土台");
  check(!!(await c2.from("exercises").insert({ created_by: null, name: `${tag}_共通`, push: 1 })).error, "共通の種目は作れない");
  const commonEdit = await c2.from("exercises").update({ name: "書き換え" }).is("created_by", null).select("id");
  check(blocked(commonEdit), "共通の種目は直せない");
  check(blocked(await c2.from("exercises").delete().is("created_by", null).select("id")), "共通の種目は消せない");
  check(!!(await c2.from("profiles").delete().eq("id", u2)).error, "自分の profiles も消せない（退会時だけ消える）");
  check(!!(await c2.from("user_settings").delete().eq("user_id", u2)).error, "自分の user_settings も消せない");

  console.log("\n[6] ログインしていない人");
  for (const table of ["profiles", "user_settings", "exercises", "workout_sessions", "workout_sets", "condition_logs", "body_weights", "activities"]) {
    check(blocked(await anon.from(table).select("*").limit(1)), `${table}：見られない`);
  }
  check(!!(await anon.from("workout_sessions").insert({ location: "gym" })).error, "記録を足せない");
  check(!!(await anon.from("body_weights").insert({ measured_on: "2000-01-03", weight_kg: 60 })).error, "体重を足せない");

  console.log("\n[7] アカウント1の記録が無事か");
  const checks = [
    ["exercises", made.exercise, (r) => r.name === tag],
    ["workout_sessions", made.session, (r) => r.memo === tag],
    ["workout_sets", made.set, (r) => r.reps === 10],
    ["condition_logs", made.condition, (r) => r.fatigue === 3],
    ["body_weights", made.weight, (r) => Number(r.weight_kg) === 60],
    ["activities", made.activity, (r) => r.minutes === 30],
  ];
  for (const [table, rowId, same] of checks) {
    const r = await c1.from(table).select("*").eq("id", rowId);
    check(r.data?.length === 1 && same(r.data[0]), `${table}：残っていて、変わっていない`);
  }
}

async function cleanup() {
  console.log("\n[後片付け] テストで作った記録を消す");
  // セット・体調 → トレーニング → 種目 の順に消す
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
