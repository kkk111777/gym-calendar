// フェーズ3 手順3-4-②：登録するメニューを直す・確かめる計算のテスト
// 使い方（gym-calendar フォルダで）：npm run test:menu-draft
process.env.TZ = "UTC";
import { isDeepStrictEqual } from "node:util";
import { buildEntries } from "../src/lib/calendar/entries.ts";
import { buildMenuProposal } from "../src/lib/menu/candidates.ts";
import { toMenuInput } from "../src/lib/menu/convert.ts";
import { buildItems, buildMenu, changeOf, cleanItems, cleanMenu, draftOf, draftOfSaved, itemError, moveItem, newItem, originLine, repsRange, savedLine } from "../src/lib/menu/draft.ts";
import { toProposalView } from "../src/lib/menu/view.ts";

let pass = 0;
let fail = 0;
function check(ok, label, detail) {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? "OK" : "NG"}   ${label}${ok || detail === undefined ? "" : `（${JSON.stringify(detail)}）`}`);
}
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ex = (n, name, w, o = {}) => ({ id: id(n), name, equipment: "barbell", isOwn: false, recordType: "weight_reps", step: 2.5, push: w[0], pull: w[1], legsFront: w[2], posterior: w[3], ...o });
const EX = [ex(1, "ベンチプレス", [1, 0, 0, 0]), ex(3, "スクワット", [0, 0, 1, 0.5]), ex(16, "ラットプルダウン", [0, 1, 0, 0]), ex(6, "レッグカール", [0, 0, 0, 1]),
  ex(2, "懸垂", [0, 1, 0, 0], { equipment: "bodyweight", recordType: "reps_only" }),
  ex(45, "アシスト懸垂", [0, 1, 0, 0], { recordType: "assisted_reps" }), ex(57, "プランク", [0, 0, 0, 0], { recordType: "time_only" }), ex(90, "昔の種目", [1, 0, 0, 0], { isOwn: true, archived: true })];
const set = (n, no, w, reps, rir = null) => ({ id: `${n}-${no}`, session_id: "", exercise_id: id(n), set_number: no, record_type: w === null ? "reps_only" : "weight_reps", weight_kg: w, reps,
  duration_sec: null, rir, is_unusual: false, created_at: new Date(n * 1000 + no).toISOString() });
const NOW = new Date("2026-12-21T03:00:00Z");
const source = { timeZone: "Asia/Tokyo", goal: "hypertrophy", sessionMinutes: 60, location: "gym", exercises: EX, conditions: [], weights: [], activities: [],
  sessions: [{ id: "last", endedAt: "2026-12-20T10:00:00Z", sets: [set(1, 1, 60, 10), set(1, 2, 60, 10, 2), set(3, 1, 80, 8, 1), set(2, 1, null, 9, 1)] }] };
const input = toMenuInput(source);
const view = toProposalView(buildMenuProposal(input, { rows: [], workoutStarts: [] }, NOW), input, source, [], NOW);
const cand = view.candidates.find((c) => c.recommended);
const draft = () => draftOf(cand.plan);

console.log("[1] 提案 → 直せる形");
{
  check(JSON.stringify(repsRange("8〜12回")) === '{"repsMin":8,"repsMax":12}', "8〜12回");
  check(JSON.stringify(repsRange("13回を目標（自重は回数を増やす）")) === '{"repsMin":13,"repsMax":13}', "13回を目標");
  check(JSON.stringify(repsRange("8〜12回（各セット前回より+1回を目指す）")) === '{"repsMin":8,"repsMax":12}', "説明つきの回数");
  check(cand.plan.items.every((i) => /^0{8}-/.test(i.exerciseId) && i.step > 0 && i.repsMin >= 1 && i.repsMax >= i.repsMin), "全種目に番号・刻み・回数がある", cand.plan.items);
  check(Date.parse(cand.endsAt) - Date.parse(cand.key) === 3600000, "終わりの時刻＝1回の時間（60分）");
  const names = view.exercises.map((e) => e.name);
  check(names.includes("懸垂") && names.includes("アシスト懸垂") && names.includes("プランク") && !names.includes("昔の種目"), "選べる種目：補助・時間も出す。しまった種目は出さない", names);
  check(view.candidates.every((c) => c.plan.items.every((i) => i.name !== "アシスト懸垂" && i.name !== "プランク")), "自動の提案には、補助・時間の種目を出さない（今までどおり）");
  check(draft().every((d) => itemError(d) === null), "そのままの提案に、直すところはない");
}

console.log("[2] 直した内容 → 保存する形");
{
  const same = buildMenu(view, cand, draft());
  check(same.ok && same.menu.items.every((i) => changeOf(i) === null), "変えなければ印なし");
  check(same.ok && same.menu.items.every((i, k) => savedLine(i) === cand.plan.items[k].line), "変えなければ、提案と同じ1行", same.ok && same.menu.items.map(savedLine));
  const d = draft();
  const k = d.findIndex((x) => x.type === "weight_reps" && x.weight !== "");
  d[k] = { ...d[k], weight: "57.5", repsMin: "6", repsMax: "6", sets: "2" };
  const e = buildMenu(view, cand, d);
  check(e.ok && savedLine(e.menu.items[k]) === "57.5kg × 6回 × 2セット" && changeOf(e.menu.items[k]) === "edited" && originLine(e.menu.items[k]) === cand.plan.items[k].line, "変えたら、印ともとの提案が残る", e.ok && e.menu.items[k]);
  check(e.ok && e.menu.items.filter((i) => changeOf(i)).length === 1, "ほかの種目には印を付けない");
  const back = draft();
  back[k] = { ...back[k], weight: `${back[k].weight}.0` };
  check(changeOf(buildMenu(view, cand, back).menu.items[k]) === null, "60 と 60.0 は同じ");
  const bench = view.exercises.find((x) => x.name === "ベンチプレス");
  const a = buildMenu(view, cand, [newItem(bench, view.defaults, "n1")]);
  check(a.ok && savedLine(a.menu.items[0]) === "重さは自分で選ぶ × 8〜12回 × 3セット" && changeOf(a.menu.items[0]) === "added", "足した種目：重さは空、回数は目的の初期値", a.ok && a.menu.items[0]);
  const pull = buildMenu(view, cand, [newItem(view.exercises.find((x) => x.name === "懸垂"), view.defaults, "n1")]);
  check(pull.ok && savedLine(pull.menu.items[0]).startsWith("自重 × "), "自重の種目");
}

console.log("[3] 入力のまちがい");
{
  const base = { ...draft().find((x) => x.type === "weight_reps"), weight: "60" };
  const bad = (o) => itemError({ ...base, ...o }) !== null;
  check(!bad({ weight: "" }) && !bad({ weight: "1000" }) && !bad({ weight: "0.25" }), "重さ：空・1000・0.25 はよい");
  check(bad({ weight: "0" }) && bad({ weight: "1000.5" }) && bad({ weight: "1.2.3" }) && bad({ weight: "." }) && bad({ weight: "1.234" }), "重さ：0・上限超え・形がおかしいものは断る");
  check(!bad({ repsMin: "1", repsMax: "200" }) && bad({ repsMin: "0" }) && bad({ repsMax: "201" }) && bad({ repsMin: "" }) && bad({ repsMin: "12", repsMax: "8" }), "回数の範囲と順番");
  check(!bad({ sets: "1" }) && !bad({ sets: "20" }) && bad({ sets: "0" }) && bad({ sets: "21" }) && bad({ sets: "" }), "セット数の範囲");
  check(!buildMenu(view, cand, []).ok, "種目が0なら登録できない");
  const many = Array.from({ length: 16 }, (_, i) => ({ ...base, key: `k${i}` }));
  check(!buildMenu(view, cand, many).ok && buildMenu(view, cand, many.slice(1)).ok, "種目は15個まで");
  check(Object.keys(buildMenu(view, cand, [base, { ...base, key: "x", sets: "0" }]).errors).join() === "x", "まちがいのある種目だけを知らせる");
}

console.log("[4] サーバーでの確かめ");
{
  const m = buildMenu(view, cand, draft()).menu;
  const copy = () => JSON.parse(JSON.stringify(m));
  check(isDeepStrictEqual(cleanMenu(copy()), m), "正しいメニューは、そのまま通る");
  check(cleanMenu({ ...copy(), extra: 1 }).extra === undefined, "知らない項目は捨てる");
  const no = (f, label) => {
    const c = copy();
    f(c);
    check(cleanMenu(c) === null, label);
  };
  for (const v of [null, undefined, "x", 1, [], {}]) check(cleanMenu(v) === null, `メニューでないもの：${JSON.stringify(v)}`);
  no((c) => (c.version = 3), "知らない版");
  no((c) => (c.items = []), "種目なし");
  no((c) => (c.items[0].type = "x"), "知らない記録方法");
  no((c) => (c.items[0].origin = { weight: -1, reps: "8回", sets: 3 }), "もとの提案の値がおかしい");
  no((c) => Object.assign(c.items[0], { type: "time_only", weight: 10, origin: null }), "時間だけの種目に重さ");
  no((c) => (c.items = Array(16).fill(c.items[0])), "種目が多すぎる");
  no((c) => (c.items[0].weight = -1), "マイナスの重さ");
  no((c) => (c.items[0].weight = "60"), "文字の重さ");
  no((c) => (c.items[0].sets = 1.5), "整数でないセット数");
  no((c) => (c.items[0].exerciseId = "x"), "種目の番号の形");
  no((c) => (c.items[0].name = "あ".repeat(201)), "長すぎる名前");
  no((c) => (c.focus = [{}]), "文字でないポイント");
  no((c) => (c.references = [{ no: 1, title: "x", url: "javascript:alert(1)" }]), "あやしいリンク");
  check(Buffer.byteLength(JSON.stringify(m)) < 50000, "ふつうのメニューは、DB の上限（100000）の半分より小さい", Buffer.byteLength(JSON.stringify(m)));
}

console.log("[5] カレンダーの印");
{
  const row = (o) => ({ source: "single", eventId: "e1", seriesId: null, occurrenceDate: null, isOverride: false, kind: "gym", title: "ジム", memo: null, allDay: false, startsAt: "2026-12-22T09:00:00Z",
    endsAt: "2026-12-22T10:00:00Z", startDate: "2026-12-22", endDate: "2026-12-22", linkedSessionId: null, linkMode: null, status: "planned", ...o });
  const es = buildEntries([row({}), row({ eventId: "e2" }), row({ source: "series", eventId: null, seriesId: "s", occurrenceDate: "2026-12-22" })], [], [], new Set(["e1"]));
  check(es.map((e) => e.detail.hasMenu).join() === "true,false,false", "メニューの付いた予定だけに、印が付く");
}

console.log("[6] 登録したあとに直す");
{
  const saved = buildMenu(view, cand, draft()).menu.items;
  const open = () => draftOfSaved(JSON.parse(JSON.stringify(saved)), view.exercises);
  check(isDeepStrictEqual(buildItems(open()).items, saved), "開いてそのまま保存しても、何も変わらない");
  check(open().every((d) => d.step === view.exercises.find((e) => e.id === d.exerciseId).step), "重さの刻みは、種目の今の設定");
  check(draftOfSaved(saved, [])[0].step === 2.5, "一覧にない種目（しまった種目）も開ける");
  const d = open();
  const k = d.findIndex((x) => x.type === "weight_reps" && x.weight !== "");
  d[k] = { ...d[k], weight: "40", sets: "5" };
  const once = buildItems(d).items;
  check(changeOf(once[k]) === "edited" && originLine(once[k]) === savedLine(saved[k]), "直すと、印ともとの提案が残る", once[k]);
  const again = draftOfSaved(once, view.exercises);
  again[k] = { ...again[k], sets: "6" };
  check(originLine(buildItems(again).items[k]) === savedLine(saved[k]), "もう一度直しても、もとの提案は最初のまま");
  again[k] = { ...again[k], weight: String(saved[k].weight), sets: String(saved[k].sets) };
  check(isDeepStrictEqual(buildItems(again).items[k], saved[k]), "提案の値に戻すと、印が消えて元どおり");
  check(moveItem([1, 2, 3], 0, 1).join() === "2,1,3" && moveItem([1, 2, 3], 2, -1).join() === "1,3,2", "上下に入れかえる");
  check(moveItem([1, 2, 3], 0, -1).join() === "1,2,3" && moveItem([1, 2, 3], 2, 1).join() === "1,2,3", "はしでは動かない");
  const list = [1, 2];
  moveItem(list, 0, 1);
  check(list.join() === "1,2", "もとの並びは書きかえない");
  check(buildItems(moveItem(open(), 0, 1)).items.every((i) => changeOf(i) === null), "並び替えただけでは「自分で変えた」にしない");
  check(!buildItems([]).ok && cleanItems([]) === null, "種目0個では保存できない");
  check(isDeepStrictEqual(cleanItems(JSON.parse(JSON.stringify(once))), once), "サーバーの確かめを、そのまま通る");
  for (const v of [null, "x", {}, [null], [{ ...saved[0], sets: 0 }], Array(16).fill(saved[0])]) check(cleanItems(v) === null, `おかしな種目は断る：${JSON.stringify(v).slice(0, 30)}`);
}

console.log("[7] 時間だけ・補助の重さ");
{
  const add = (name, o = {}) => ({ ...newItem(view.exercises.find((x) => x.name === name), view.defaults, "n1"), ...o });
  const line = (d) => savedLine(buildItems([d]).items[0]);
  check(line(add("プランク")) === "30〜60秒 × 3セット", "時間だけ：最初は30〜60秒", line(add("プランク")));
  check(line(add("プランク", { repsMin: "45", repsMax: "45" })) === "45秒 × 3セット", "時間だけ：同じ秒なら1つ");
  check(add("プランク").rir === "", "時間だけ：「あと何回」は出さない");
  check(itemError(add("プランク", { repsMax: "7200" })) === null && itemError(add("プランク", { repsMax: "7201" })) !== null && itemError(add("プランク", { repsMin: "0" })) !== null, "時間は1秒〜2時間（記録と同じ）");
  check(itemError(add("プランク", { repsMin: "90", repsMax: "60" })).includes("短いほう"), "時間の順番");
  check(line(add("アシスト懸垂")) === "補助の重さは自分で選ぶ × 8〜12回 × 3セット", "補助：最初は空", line(add("アシスト懸垂")));
  check(line(add("アシスト懸垂", { weight: "20" })) === "補助20kg × 8〜12回 × 3セット", "補助20kg");
  check(itemError(add("アシスト懸垂", { weight: "0" })).startsWith("補助の重さ"), "補助：おかしな重さ");
  const both = buildItems([add("プランク"), add("アシスト懸垂", { key: "n2", weight: "20" })]).items;
  check(isDeepStrictEqual(cleanItems(JSON.parse(JSON.stringify(both))), both) && isDeepStrictEqual(buildItems(draftOfSaved(both, view.exercises)).items, both), "保存して開いて、また保存しても同じ");
}

console.log("[8] 2026-12-25 の形で登録したメニュー");
{
  const now = buildMenu(view, cand, draft()).menu;
  const v1 = (o) => ({ exerciseId: id(1), name: "ベンチプレス", bw: false, weight: 57.5, reps: "6回", sets: 2, rest: "2〜3分", rir: "", tags: [], reasons: ["理由"], changed: null, proposed: null, ...o });
  const read = (o) => cleanMenu({ ...now, version: 1, items: [v1(o)] })?.items[0];
  check(cleanMenu({ ...now, version: 1, items: [v1({})] }).version === 2 && changeOf(read({})) === null, "変えていない種目");
  check(changeOf(read({ changed: "added" })) === "added", "足した種目");
  const e = read({ changed: "edited", proposed: "60kg × 8〜12回（各セット前回より+1回を目指す） × 3セット" });
  check(changeOf(e) === "edited" && isDeepStrictEqual(e.origin, { weight: 60, reps: "8〜12回（各セット前回より+1回を目指す）", sets: 3 }), "変えた種目は、もとの提案も読める", e);
  check(changeOf(read({ changed: "edited", proposed: "重さは自分で選ぶ × 8〜12回 × 3セット" })) === "edited", "もとの重さが空の種目");
  const b = read({ bw: true, weight: null, changed: "edited", proposed: "自重 × 8〜12回 × 3セット" });
  check(b.type === "reps_only" && originLine(b) === "自重 × 8〜12回 × 3セット", "自重の種目");
}

console.log(`\n結果：OK ${pass} / NG ${fail}`);
if (fail > 0) process.exit(1);
