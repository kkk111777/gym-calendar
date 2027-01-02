// フェーズ3 手順3-5-②：メニューの時間の推定と、使える時間に収める計算のテスト
// 使い方（gym-calendar フォルダで）：npm run test:menu-time
process.env.TZ = "UTC";
import fs from "node:fs";
import * as N from "../src/lib/engine/index.ts";
import { DEFAULT_AVAILABILITY } from "../src/lib/menu/availability.ts";
import { buildMenuProposal } from "../src/lib/menu/candidates.ts";
import { toMenuInput } from "../src/lib/menu/convert.ts";
import { buildMenu, cleanMenu, draftOf, draftTime, newItem } from "../src/lib/menu/draft.ts";
import { itemTime } from "../src/lib/menu/fit.ts";
import { cardioMinutes, menuTime, restMinutes, roomOf, timeKind, timeSummary } from "../src/lib/menu/time.ts";
import { toProposalView } from "../src/lib/menu/view.ts";

let pass = 0;
let fail = 0;
function check(ok, label, detail) {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? "OK" : "NG"}   ${label}${ok || detail === undefined ? "" : `（${JSON.stringify(detail).slice(0, 900)}）`}`);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// 本物の種目（共通の1〜37）を SQL から読む
const sql = fs.readFileSync(new URL("../supabase/migrations/20261203000100_seed_exercises.sql", import.meta.url), "utf8");
const EX = [...sql.matchAll(/\('([0-9a-f-]{36})',\s*null,\s*'([^']+)',\s*'(\w+)',\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)/g)].map((m) => ({
  id: m[1], name: m[2], equipment: m[3], isOwn: false, archived: false, recordType: m[3] === "bodyweight" ? "reps_only" : "weight_reps",
  push: Number(m[4]), pull: Number(m[5]), legsFront: Number(m[6]), posterior: Number(m[7]), step: Number(m[8]),
}));
const byName = (n) => EX.find((e) => e.name === n);
const kind = (n) => timeKind(byName(n));
const near = (a, b) => Math.abs(a - b) < 1e-9;

console.log("[1] 1種目ずつの時間");
{
  check(EX.length === 37, "共通の37種目を読めた", EX.length);
  check(restMinutes("2〜3分", false) === 3 && restMinutes("2〜3分", true) === 2 && restMinutes("1〜1.5分", false) === 1.5 && restMinutes("2分", false) === 2, "休憩：大きい種目は長いほう、小さい種目は短いほう");
  check(restMinutes("", false) === 3 && restMinutes("", true) === 2, "休憩が読めないときは、短く見積もらない");
  const t = (name, o = {}) => ({ kind: kind(name), type: "weight_reps", most: 12, sets: 3, rest: "2〜3分", first: false, ...o });
  check(near(menuTime([t("スクワット")], 0).total, 5 + 4 + 0.8 * 3 + 3 * 2), "バーベル：準備運動5＋ならし4＋48秒×3＋休憩3分×2");
  check(near(menuTime([t("レッグカール")], 0).total, 5 + 0.8 * 3 + 2 * 2), "小さい種目：ならしなし、休憩は2分");
  check(near(menuTime([t("レッグプレス")], 0).each[0], 2 + 0.8 * 3 + 6) && near(menuTime([t("腕立て伏せ", { type: "reps_only" })], 0).each[0], 0.8 * 3 + 6), "マシンはならし2分、自重はなし");
  check(near(menuTime([t("ランジ")], 0).each[0], 2 + 1.6 * 3 + 6), "片足ずつの種目は、1セットが2倍");
  check(near(menuTime([t("スクワット", { first: true })], 0).total - menuTime([t("スクワット")], 0).total, 2), "初めての種目は、重さを探す2分を足す");
  const two = menuTime([t("ベンチプレス"), t("ベンチプレス")], 0).each;
  check(near(two[0] - two[1], 4 - 2 - 3), "同じ部位の2種目めはならし2分、種目の間は休憩と準備の長いほう（3分）", two);
  check(near(menuTime([t("ベンチプレス", { rest: "1〜1.5分" }), t("バーベルロウ", { rest: "1〜1.5分" })], 0).each[1], 3 + 4 + 2.4 + 3), "休憩が短い目的でも、バーベルの準備は3分");
  check(near(menuTime([{ kind: timeKind({ id: id(57), equipment: "bodyweight" }), type: "time_only", most: 60, sets: 3, rest: "2〜3分", first: false }], 0).each[0], 3 + 4), "時間だけの種目は、秒数のまま");
  check(near(menuTime([t("スクワット")], 20).total - menuTime([t("スクワット")], 0).total, 22), "有酸素運動は、移動の2分も入れる");
  check(cardioMinutes("20〜30分（バイク）") === 20 && cardioMinutes("今日はやらない") === 0 && cardioMinutes(null) === 0, "有酸素運動の分数の読み方");
  const own = timeKind({ id: crypto.randomUUID(), equipment: "machine", push: 1 });
  check(!own.small && !own.bar && same(own.parts, ["push"]) && timeKind({ id: crypto.randomUUID(), equipment: "barbell" }).bar, "自分の種目は、短く見積もらないよう大きい種目とみなす");
  const s = timeSummary({ total: 55.8, warmUp: 5, cardio: 0, each: [] }, 60);
  check(same([s.total, s.lift, s.spare, s.over], [56, 51, 4, 0]) && timeSummary({ total: 50.2, warmUp: 5, cardio: 12, each: [] }, 45).over === 5, "画面の合計・予備・超えた分", s);
}

const TZ = "Asia/Tokyo";
const GOALS = ["hypertrophy", "strength", "fat_loss", "fitness", "activity"];
const LAST = Date.parse("2026-12-20T10:00:00Z");
const NOW = new Date("2026-12-21T03:00:00Z");
const REPS = { hypertrophy: 10, strength: 5, fat_loss: 12, fitness: 17, activity: 12 };
/** 過去の記録。menus：回ごとの種目の名前（最後が一番新しい） */
function source({ goal, minutes, split = "full", priority = null, menus, sets = 3, conditions = [], rir = 2, exercises = EX }) {
  const sessions = menus.map((names, k) => {
    const end = LAST - (menus.length - 1 - k) * 3 * 86400000;
    return { id: `s${k}`, endedAt: new Date(end).toISOString(), sets: names.flatMap((n, j) => Array.from({ length: sets }, (_, i) => {
      const e = byName(n);
      return { id: `${k}-${j}-${i}`, session_id: `s${k}`, exercise_id: e.id, set_number: i + 1, record_type: e.recordType, weight_kg: e.recordType === "reps_only" ? null : 50, reps: REPS[goal], duration_sec: null,
        rir: i === sets - 1 ? (typeof rir === "function" ? rir(n) : rir) : null, is_unusual: false, created_at: new Date(end - 3600000 + j * 600000 + i * 60000).toISOString() };
    })) };
  });
  return { timeZone: TZ, goal, sessionMinutes: minutes, location: "gym", schedule: { days: [1, 2, 3, 4, 5, 6, 0], weekday: { from: 1080, to: 1320 }, weekend: { from: 540, to: 1260 }, split, priority }, exercises, conditions, weights: [], activities: [], sessions };
}
const menuOf = (goal, letter) => N.menuFor(N.defaultSettings(), { hypertrophy: "筋肥大", strength: "筋力向上", fat_loss: "ダイエット", fitness: "体力向上", activity: "健康維持" }[goal], letter);
const run = (o) => {
  const src = source(o);
  const input = toMenuInput(src);
  const p = buildMenuProposal(input, { rows: [], workoutStarts: [] }, NOW);
  return { src, input, p, view: () => toProposalView(p, input, src, [], NOW) };
};
const text = (plan) => plan.items.map((i) => `${i.name}${i.sets}`).join("・") + (plan.cardio ? `＋有酸素${cardioMinutes(plan.cardio.text)}` : "");

console.log("[2] 説明した具体例");
{
  const ab = (goal) => [menuOf(goal, "A"), menuOf(goal, "B"), menuOf(goal, "A"), menuOf(goal, "B")];
  const at = (minutes, o = {}) => run({ goal: "hypertrophy", minutes, menus: ab("hypertrophy"), ...o });
  const plans = [45, 60, 90].map((m) => at(m).p.candidates.find((c) => c.kind === "full" && !c.short).plan);
  plans.forEach((p, i) => console.log(`       筋肥大・全身 ${[45, 60, 90][i]}分：${text(p)}`));
  const total = (p) => p.items.reduce((a, i) => a + i.sets, 0);
  check(plans[0].items.length >= 3 && total(plans[0]) < total(plans[1]) && total(plans[1]) < total(plans[2]), "45分 → 60分 → 90分 と、メニューが増える", plans.map(text));
  const v = at(45).view().candidates[0].plan;
  check(v.fit.text.includes("種目を外しました") && v.fit.names.length > 0 && v.changes.some((c) => c.why.includes("使える時間（45分）")), "外したことと理由が画面に出る", v.fit);
  check(v.items.every((i) => /^約\d+分（休憩(\d+分)?(\d+秒)?で計算）$/.test(i.time)) && v.time.warmUp + v.time.lift + v.time.cardio === v.time.total, "種目ごとの時間と、合計の内わけ", v.items.map((i) => i.time));
  // 優先したい部位
  const first = (priority) => run({ goal: "hypertrophy", minutes: 45, menus: ab("hypertrophy"), priority }).p.candidates.at(-1).plan;
  const mains = (p, g) => p.items.filter((i) => toMenuInput(source({ goal: "hypertrophy", minutes: 45, menus: [["スクワット"]] })).data.catalog[i.name].weights[g] >= 1).reduce((a, i) => a + i.sets, 0);
  for (const g of ["push", "pull", "quad", "post"]) check(mains(first(g), g) >= mains(first(null), g) && mains(first(g), g) >= 2, `優先「${g}」：その部位のセットが減らない（${mains(first(null), g)}→${mains(first(g), g)}）`, text(first(g)));
}

console.log("[3] 目的5つ × 45・60・90分 × 分け方 × 体の状態 × 優先の部位で、決まりを守る");
{
  const rand = (s) => () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 8) / 16777216;
  const count = { plans: 0, cut: 0, kept: 0, over: 0, tight: 0, cardio: 0, partial: 0 };
  const bad = {};
  const ng = (k, d) => (bad[k] ??= []).push(d);
  const states = [[], [7, 4, 2], [5.5, 5, 3], [7, 2, 5], [4, 5, 5]];
  const RANGE = new Map();
  for (const goal of GOALS) for (const minutes of [45, 60, 90]) for (const split of ["full", "upper_lower"]) states.forEach((st, si) => {
    for (let k = 0; k < 6; k++) {
      const r = rand((GOALS.indexOf(goal) + 1) * 7919 + minutes * 31 + si * 101 + k * 104729 + split.length);
      const pool = [...new Set([...menuOf(goal, "A"), ...menuOf(goal, "B")])].filter(byName);
      const menus = Array.from({ length: 1 + Math.floor(r() * 5) }, () => pool.filter(() => r() < 0.6)).map((m) => (m.length ? m : [pool[0]]));
      const conditions = st.length ? [{ kind: "day_before", logDate: "2026-12-21", sessionId: null, loggedAt: "2026-12-21T01:00:00Z", sleepHours: st[0], fatigue: st[1], soreness: st[2] }] : [];
      const o = { goal, minutes, split, menus, sets: 2 + Math.floor(r() * 3), conditions, rir: () => Math.floor(r() * 4), priority: [null, "push", "pull", "quad", "post"][k % 5] };
      const src = source(o);
      const input = toMenuInput(src);
      const before = JSON.stringify(input.data);
      const p = buildMenuProposal(input, { rows: [], workoutStarts: [] }, NOW);
      if (JSON.stringify(input.data) !== before) ng("もとの記録を書きかえた", o);
      // 同じ材料で、時間の計算を使わない（v1.8 と同じ）提案
      const raw = N.buildProposal({ ...input.data, cfg: { ...input.data.cfg, ...DEFAULT_AVAILABILITY, bufferMin: 0, avoidAllDay: "はい" } }, NOW, []);
      const info = { ...o, menus: undefined, k, si };
      p.candidates.forEach((c, i) => {
        const a = raw.candidates[i].plan;
        const b = c.plan;
        const limit = (c.end - c.start) / 60000;
        count.plans++;
        if (c.kind === "partial") count.partial++;
        const timeOf = (items, cardio) => menuTime(items.map((x) => itemTime(x, input.kindOf.get(x.name))), cardio).total;
        const c0 = cardioMinutes(a.cardio?.text);
        const c1 = cardioMinutes(b.cardio?.text);
        const used = timeOf(b.items, c1);
        const d = { ...info, limit, used, a: text(a), b: text(b) };
        if (b.time.limit !== limit) ng("長さが候補と違う", d);
        const tight = used > roomOf(limit) + 1e-9; // 土台だけで、予備に食い込んでいる
        if (used > limit !== b.time.over) ng("時間を超えたことの知らせが合わない", d);
        if (tight) count.tight++;
        if (tight && (c1 !== 0 || b.items.some((x) => x.sets > 2))) ng("予備に食い込むのは、土台だけのとき", d);
        const from = new Map(a.items.map((x) => [x.name, x]));
        for (const x of b.items) {
          const y = from.get(x.name);
          if (!y) ng("元にない種目が増えた", d);
          else if (x.sets > y.sets || x.sets < Math.min(2, y.sets)) ng("セットが元より多い・少なすぎる", d);
          else if (x.weight !== y.weight || x.repsText !== y.repsText || x.restText !== y.restText || x.rirText !== y.rirText) ng("重さ・回数・休憩・余力が変わった", d);
          if (c.blocked.some((g) => input.data.catalog[x.name].weights[g] >= 1)) ng("回復中の部位が入った", d);
          RANGE.set(`${goal} ${x.restText}`, 1);
        }
        if (!same(b.items.map((x) => x.name), a.items.map((x) => x.name).filter((n) => b.items.some((x) => x.name === n)))) ng("順番が変わった", d);
        if (c1 > c0) ng("有酸素が増えた", d);
        if (c1 !== c0) count.cardio++;
        const allFits = timeOf(a.items, c0) <= roomOf(limit) + 1e-9;
        const unchanged = same(b.items, a.items) && same(b.cardio, a.cardio);
        if (allFits ? !unchanged : unchanged && !tight) ng("全部入るときだけ、元のまま", d);
        if (unchanged) count.kept++;
        else count.cut++;
        if (b.time.over) count.over++;
        if (!tight && !unchanged) {
          // 土台：元のメニューにある部位は、押す・引く・脚が必ず残る
          const has = (items, gs) => items.some((x) => gs.some((g) => input.data.catalog[x.name].weights[g] >= 1));
          for (const gs of split === "full" ? [["push"], ["pull"], ["quad", "post"]] : [["push"], ["pull"], ["quad"], ["post"]]) if (has(a.items, gs) && !has(b.items, gs)) ng("土台の部位がない", d);
          // まだ入るのに減らしたままにしていない
          for (const x of b.items) if (x.sets < from.get(x.name).sets && timeOf(b.items.map((y) => (y === x ? { ...y, sets: y.sets + 1 } : y)), c1) <= roomOf(limit)) ng("まだ1セット入る", d);
          const what = JSON.stringify(b.changes);
          for (const n of b.time.dropped) if (!what.includes(n) || !what.includes("使える時間")) ng("外した理由が出ない", d);
        }
        const back = JSON.stringify(b);
        if (/undefined|NaN|null回/.test(back.replace(/"setNote":null/g, ""))) ng("こわれた文字", d);
        if (b.items.some((x) => x.sets < from.get(x.name)?.sets && (x.adjust ?? []).some((t) => t.includes("1セット増やして、")))) ng("増やすと減らすの理由が食い違う", d);
      });
    }
  });
  console.log(`       ${JSON.stringify(count)}`);
  check(count.plans > 2500 && count.cut > 300 && count.kept > 300, `${count.plans}個のメニューを確かめた（時間に合わせた${count.cut}・元のまま${count.kept}）`, count);
  check(count.cardio > 50 && count.partial > 20, "有酸素を短くした回・部分メニューの回も入っている", count);
  for (const [k, v] of Object.entries(bad)) check(false, `${k}：${v.length}件`, v[0]);
  check(Object.keys(bad).length === 0, "すべての決まりを守った");
}

console.log("[3b] 有酸素運動を別の日にしたときの文");
for (const goal of ["fat_loss", "fitness"]) {
  const plans = [45, 90].map((minutes) => run({ goal, minutes, menus: [["レッグカール"]] }).view().candidates[0].plan);
  check(plans[0].cardio.text.includes("別の日") && plans[0].focus[0].includes("有酸素運動は別の日に") && !plans[0].focus.join().includes("最後に有酸素"), `${goal}・45分：ポイントも「別の日に」になる`, [plans[0].cardio, plans[0].focus]);
  check(plans[1].focus[0].includes("最後に有酸素運動") && cardioMinutes(plans[1].cardio.text) === 20, `${goal}・90分：今までどおり`, [plans[1].cardio, plans[1].focus]);
}

console.log("[4] 土台も入らないとき");
{
  // 全部初めての種目で、休憩が長い目的：45分では土台も入らない
  const menus = [["腕立て伏せ"]];
  const r = run({ goal: "strength", minutes: 45, menus });
  const plan = r.p.candidates[0].plan;
  const v = r.view().candidates[0].plan;
  check(plan.time.over && v.time.over > 0 && v.time.total === 45 + v.time.over && plan.items.length > 0 && plan.items.every((i) => i.sets <= 2), "土台だけにして、何分超えるかを出す", [text(plan), v.time]);
  check(!run({ goal: "strength", minutes: 60, menus }).p.candidates[0].plan.time.over, "60分なら入る");
}

console.log("[5] 直しているときの時間と、登録");
{
  const r = run({ goal: "fat_loss", minutes: 60, menus: [menuOf("fat_loss", "A"), menuOf("fat_loss", "B")] });
  const view = r.view();
  const cand = view.candidates[0];
  const draft = draftOf(cand.plan);
  const t = (items) => draftTime(items, view.exercises, cand.plan.cardio?.text, cand.plan.time.limit);
  check(same(t(draft), cand.plan.time), "何も変えなければ、提案と同じ時間", [t(draft), cand.plan.time]);
  check(t([{ ...draft[0], sets: String(Number(draft[0].sets) + 3) }, ...draft.slice(1)]).total > t(draft).total && t(draft.slice(1)).total < t(draft).total, "セットを足すと増え、外すと減る");
  check(t([{ ...draft[0], sets: "" }]) === null && t([]) === null, "入力の途中・0種目では出さない");
  check(t([...draft, ...view.exercises.slice(0, 6).map((e, i) => newItem(e, view.defaults, `n${i}`))]).over > 0, "足しすぎると、超えた分が出る");
  const m = buildMenu(view, cand, draft);
  check(m.ok && m.menu.minutes === cand.plan.time.total && cleanMenu(JSON.parse(JSON.stringify(m.menu)))?.minutes === m.menu.minutes, "登録するメニューに、推定の時間が残る");
  const old = JSON.parse(JSON.stringify(m.menu));
  delete old.minutes;
  check(cleanMenu(old) !== null && !("minutes" in cleanMenu(old)), "時間がない前のメニューも、そのまま読める");
  check(cleanMenu({ ...old, minutes: "60" }) === null && cleanMenu({ ...old, minutes: -1 }) === null, "おかしな時間は受け取らない");
}

console.log(`\n結果：OK ${pass} / NG ${fail}`);
if (fail > 0) process.exit(1);
