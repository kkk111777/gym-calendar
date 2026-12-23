// フェーズ3 手順3-1：v1.8 の計算（gas/*.gs）と新しい計算（src/lib/engine）の答え合わせ。
// 使い方（gym-calendar フォルダで）：npm run test:engine-compare
//   * v1.8 のコードは公開リポジトリに入れないので、場所を .env.test.local の V18_GAS_DIR に書いておく
//     （無ければ「比べられない」と出して止まる。あなたのパソコンでだけ動くテスト）
//   * いろいろな記録・設定・予定の組み合わせを、決まった種（seed）から数百通り作り、
//     両方に同じものを入れて、出てきた答え（提案・メモ・評価・個人補正・候補）が1文字でも違えば NG にする
//   * 日付の計算は端末の時間帯を使うので、v1.8 と同じく日本時間で動かす
process.env.TZ = "Asia/Tokyo";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import * as N from "../src/lib/engine/index.ts";

const dir = process.env.V18_GAS_DIR;
if (!dir || !fs.existsSync(path.join(dir, "Proposal.gs"))) {
  console.log("v1.8 のコードが見つからないので比べられません。.env.test.local に V18_GAS_DIR=（gas フォルダの場所）を書いてください。");
  process.exit(1);
}
const vctx = vm.createContext({ console: console, Math: Math, Date: Date });
["Config", "Model", "Recovery", "Personalize", "Progression", "Evaluate", "CalendarLogic", "Adapt", "Proposal"].forEach((f) => {
  vm.runInContext(fs.readFileSync(path.join(dir, f + ".gs"), "utf8"), vctx, { filename: f + ".gs" });
});
const O = new Proxy({}, { get: (_, k) => vm.runInContext(String(k), vctx) });

// ---- 比べ方：日付は文字に、キーの順番はそろえて、JSON の文字で比べる ----
function canon(v) {
  if (v instanceof Date) return { $date: isNaN(v.getTime()) ? "Invalid" : v.toISOString() };
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) if (v[k] !== undefined && typeof v[k] !== "function") out[k] = canon(v[k]);
    return out;
  }
  if (typeof v === "number" && !Number.isFinite(v)) return { $num: String(v) };
  return v;
}
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
function run(f) {
  try {
    return { ok: f() };
  } catch (e) {
    return { error: String(e && e.message) };
  }
}

// ---- 決まった種から作る乱数（毎回同じ組み合わせになる） ----
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EX = [
  ["ベンチプレス", 1, 0, 0, 0, "いいえ", ""],
  ["懸垂", 0, 1, 0, 0, "はい", ""],
  ["スクワット", 0, 0, 1, 0.5, "いいえ", ""],
  ["デッドリフト", 0, 0.5, 0.5, 1, "いいえ", ""],
  ["インクラインダンベルプレス", 1, 0, 0, 0, "いいえ", 1],
  ["レッグカール", 0, 0, 0, 1, "いいえ", ""],
  ["腕立て伏せ", 1, 0, 0, 0, "はい", ""],
  ["ルーマニアンデッドリフト", 0, 0.5, 0, 1, "いいえ", ""],
  ["ラットプルダウン", 0, 1, 0, 0, "いいえ", ""],
  ["レッグプレス", 0, 0, 1, 0.5, "いいえ", ""],
  ["ダンベルショルダープレス", 1, 0, 0, 0, "いいえ", 1],
  ["ゴブレットスクワット", 0, 0, 1, 0.5, "いいえ", 1],
  ["シーテッドロー", 0, 1, 0, 0, "いいえ", ""],
  ["ヒップリフト", 0, 0, 0, 1, "はい", ""],
  ["ランジ", 0, 0, 1, 0.5, "いいえ", 1],
  ["サイドレイズ", 0.5, 0, 0, 0, "いいえ", 1],
];
const GOALS = ["筋肥大", "筋力向上", "健康維持", "ダイエット", "体力向上"];

function scenario(seed) {
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const chance = (p) => r() < p;
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

  // 種目の一覧（ときどき一部だけ、ときどき自重の種目を重りありに）
  const exRows = EX.filter(() => chance(0.85)).map((e) => ({
    種類: "種目", 名前または文: e[0], 押す: e[1], 引く: e[2], 脚の前: e[3], 体の背面: e[4],
    自重: e[0] === "懸垂" && chance(0.1) ? "いいえ" : e[5], 刻みkg: e[6],
  }));
  if (!exRows.length) exRows.push({ 種類: "種目", 名前または文: "スクワット", 押す: 0, 引く: 0, 脚の前: 1, 体の背面: 0.5, 自重: "いいえ" });
  const names = exRows.map((x) => x["名前または文"]);

  // 設定の上書き（両方に同じものを入れる）
  const over = { goal: pick(GOALS) };
  if (chance(0.25)) over.split = "上下交互";
  if (chance(0.2)) over.partialMenu = "いいえ";
  if (chance(0.3)) over.days = pick(["月,水,金", "火,木,土", "土,日", "月,火,水,木,金"]);
  if (chance(0.2)) over.weekdayWindow = pick(["07:00-09:00", "19:00-21:00", "20:00-21:00"]);
  if (chance(0.2)) over.durationMin = pick([45, 60, 120]);
  if (chance(0.3)) over["menu_" + N.GOAL_PREFIX[over.goal] + "_b"] = "なし";
  if (chance(0.15)) over["menu_" + N.GOAL_PREFIX[over.goal]] = "";
  if (chance(0.15)) over.weeklySetsTarget = pick([0, 6, 16]);
  if (chance(0.1)) over.fat_cardio = "0-0";
  if (chance(0.1)) over.heavyPairs = "スクワット+デッドリフト,ベンチプレス+腕立て伏せ";

  // 記録（3日前後おき、ときどき長く空く）
  const setRows = [],
    condRows = [];
  let t = new Date("2026-09-01T19:00:00+09:00").getTime() + int(0, 20) * 3600000;
  const nSessions = chance(0.05) ? 0 : int(1, 16);
  const weights = {};
  for (let i = 0; i < nSessions; i++) {
    if (i > 0) t += (chance(0.08) ? int(15, 30) : int(1, 6)) * 86400000 + int(-3, 3) * 3600000;
    const id = "S" + i;
    const when = new Date(t);
    const exs = names.filter(() => chance(0.45)).slice(0, int(1, 6));
    if (!exs.length) exs.push(pick(names));
    if (chance(0.05)) exs.push("一覧にない種目");
    exs.forEach((name) => {
      const bw = (exRows.find((x) => x["名前または文"] === name) || {})["自重"] === "はい";
      let w = weights[name] ?? (bw ? 0 : pick([20, 40, 60, 80, 100]));
      if (!bw) w = Math.max(0, w + pick([0, 0, 0, 2.5, 5, -5, -10, -w * 0.1]));
      if (chance(0.03)) w = 0;
      weights[name] = w;
      const nSets = int(1, 5);
      const base = int(3, 18);
      const rir = chance(0.25) ? "" : int(0, 4);
      for (let k = 0; k < nSets; k++) {
        const last = k === nSets - 1;
        setRows.push({
          記録ID: id, 日時: when, 種目: name, セット番号: k + 1, 重量kg: w, 回数: Math.max(1, base - int(0, 2) * (k > 0 ? 1 : 0)),
          RIR: last ? rir : "", いつもと違う: last && chance(0.07) ? "はい" : "",
        });
      }
    });
    if (chance(0.85)) {
      condRows.push({ 記録ID: id, 日時: when, 種類: "ジムの後", 睡眠時間: chance(0.1) ? "" : pick([4.5, 5, 5.5, 6, 7, 8]), 疲労感: int(1, 5), 筋肉痛: int(1, 5) });
    }
    if (chance(0.3)) {
      condRows.push({ 記録ID: "", 日時: new Date(t - int(10, 30) * 3600000), 種類: "前日", 睡眠時間: pick([4, 5, 5.5, 6.5, 7]), 疲労感: int(1, 5), 筋肉痛: int(1, 5) });
    }
  }
  const now = new Date(t + int(1, 60) * 3600000);
  if (chance(0.5)) {
    condRows.push({ 記録ID: "", 日時: new Date(now.getTime() - int(1, 5) * 3600000), 種類: "前日", 睡眠時間: pick([4, 4.5, 5.5, 6, 7, 8]), 疲労感: int(1, 5), 筋肉痛: int(1, 5) });
  }

  // カレンダーの予定（ほかの予定・終日・自分の予定・不参加）
  let events = null;
  if (chance(0.9)) {
    events = [];
    const n = int(0, 10);
    for (let i = 0; i < n; i++) {
      const s = now.getTime() + int(0, 20) * 86400000 + int(6, 22) * 3600000 + pick([0, 15, 30, 45]) * 60000;
      const allDay = chance(0.15);
      events.push({ start: s, end: allDay ? s + 86400000 : s + int(1, 6) * 30 * 60000, allDay: allDay, mine: chance(0.15), declined: chance(0.1) });
    }
  }
  const weightsKg = [];
  const other = [];
  for (let d = 0; d < 20; d++) {
    if (chance(0.4)) weightsKg.push({ date: new Date(now.getTime() - d * 86400000), kg: 60 + r() * 5 });
    if (chance(0.3)) other.push({ date: new Date(now.getTime() - d * 86400000), minutes: int(0, 60) });
  }
  const quote = chance(0.5) ? { text: "続ける", speaker: "誰か", source: chance(0.5) ? "本" : "" } : null;
  const resetAt = chance(0.1) ? new Date(t - int(0, 20) * 86400000).toISOString() : "";
  return { exRows, over, setRows, condRows, now, events, weightsKg, other, quote, resetAt, pickChosen: chance(0.4) ? int(0, 3) : -1 };
}

function build(G, sc) {
  const catalog = G.buildCatalog(sc.exRows);
  const built = G.buildSessions(sc.setRows, sc.condRows, catalog);
  const cfg = G.defaultSettings();
  Object.assign(cfg, sc.over);
  if (sc.resetAt) cfg.resetAt = sc.resetAt;
  return { sessions: built.sessions, conds: built.conds, catalog, cfg, quotes: [] };
}

function outputs(G, sc, chosenStart) {
  const d = build(G, sc);
  const out = {};
  out.sessions = run(() => d.sessions);
  out.proposal = run(() => G.buildProposal(d, sc.now, sc.events, chosenStart));
  const p = out.proposal.ok;
  if (p && !p.empty) out.memo = run(() => G.buildMemo(p, d.cfg, sc.quote));
  const rp = run(() => G.replay(d.sessions, d.cfg, d.catalog, G.goalParams(d.cfg)));
  out.replay = rp;
  if (rp.ok) out.evaluate = run(() => G.evaluate(d.sessions, rp.ok, d.catalog, d.cfg, sc.now, { weights: sc.weightsKg, other: sc.other }));
  if (sc.events) out.candidates = run(() => G.findCandidates(sc.now, sc.events, d.cfg, sc.now));
  return out;
}

// ---- 設定の一覧（名前・初期値・根拠の印・文献番号・説明）が v1.8 と同じか ----
// 数字を少し変えても、刻みに丸めると提案が同じになることがあるので、一覧そのものも比べる
{
  const oldDefs = O.SETTING_DEFS.map((d) => [d[0], d[1], d[2], d[3], d[4], d[5]]);
  const newDefs = N.SETTING_DEFS.map((d) => [d.key, d.name, d.initial, d.mark, d.refs, d.note]);
  const ok = JSON.stringify(oldDefs) === JSON.stringify(newDefs);
  console.log(`  ${ok ? "OK" : "NG"}   設定の一覧 ${newDefs.length} 項目が v1.8 と同じ（名前・初期値・印・文献番号・説明）`);
  if (!ok) {
    const i = newDefs.findIndex((d, k) => JSON.stringify(d) !== JSON.stringify(oldDefs[k]));
    console.log("       v1.8：" + JSON.stringify(oldDefs[i]) + "\n       新　：" + JSON.stringify(newDefs[i]));
    process.exitCode = 1;
  }
  const marksOk = newDefs.every((d) => O.settingMark(d[0]) === N.settingMark(d[0]));
  const consts = ["GROUPS", "GROUP_LABEL", "GROUP_SIDE", "GOAL_PREFIX", "GOAL_SCREEN", "DAY_NAMES", "HOUR", "DAY", "READY_LABELS"];
  const constsOk = consts.every((k) => same(O[k], N[k]));
  console.log(`  ${marksOk ? "OK" : "NG"}   どの設定でも根拠の印（〔研究[1]〕など）が同じ`);
  console.log(`  ${constsOk ? "OK" : "NG"}   筋群・目的・曜日などの決まった値が同じ（${consts.length}種類）`);
  if (!marksOk || !constsOk) process.exitCode = 1;
}

const COUNT = Number(process.env.COMPARE_COUNT || 600);
let pass = 0,
  fail = 0,
  partialSeen = 0,
  chosenSeen = 0,
  emptySeen = 0;
for (let seed = 1; seed <= COUNT; seed++) {
  const sc = scenario(seed);
  const a = outputs(O, sc, null);
  let chosenStart = null;
  const p = a.proposal.ok;
  if (p && !p.empty && sc.pickChosen >= 0 && p.candidates[sc.pickChosen]) chosenStart = new Date(p.candidates[sc.pickChosen].start.getTime());
  const oa = chosenStart ? outputs(O, sc, chosenStart) : a;
  const nb = outputs(N, sc, chosenStart);
  if (p && p.empty) emptySeen++;
  if (p && !p.empty && p.candidates.some((c) => c.kind === "partial")) partialSeen++;
  if (chosenStart) chosenSeen++;
  const diffs = Object.keys({ ...oa, ...nb }).filter((k) => !same(oa[k], nb[k]));
  if (diffs.length) {
    fail++;
    if (fail <= 5) {
      console.log(`  NG   組み合わせ ${seed}：違うところ ${diffs.join("・")}`);
      const k = diffs[0];
      console.log("       v1.8：" + JSON.stringify(canon(oa[k])).slice(0, 600));
      console.log("       新　：" + JSON.stringify(canon(nb[k])).slice(0, 600));
    }
  } else pass++;
}
console.log(`\n組み合わせ ${COUNT} 通り（記録なし ${emptySeen}・部分メニューあり ${partialSeen}・候補を選んだ ${chosenSeen}）`);
console.log(`結果：OK ${pass} / NG ${fail}`);
process.exit(fail || process.exitCode ? 1 : 0);
