// 動きの説明・アニメーション・動画のテスト（通信はしない）。使い方：npm run test:guides
import fs from "node:fs";
import { COVERAGE } from "../src/lib/guides/coverage.ts";
import { VIEW } from "../src/lib/guides/figure.ts";
import { GUIDE_IDS, guideFor, poseAt } from "../src/lib/guides/guides.ts";
import { exerciseId } from "../src/lib/guides/ids.ts";
import { MOTIONS } from "../src/lib/guides/motions.ts";
import { MUSCLES, bodyMap } from "../src/lib/guides/muscles.ts";
import { VIDEOS, videoUrl } from "../src/lib/guides/videos.ts";

let pass = 0;
let fail = 0;
function check(ok, label, detail = "") {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? "OK  " : "NG  "} ${label}${!ok && detail ? `（${detail}）` : ""}`);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const unique = (l) => new Set(l).size === l.length;

console.log("[1] 種目との照合");
const dir = new URL("../supabase/migrations/", import.meta.url);
const sql = fs.readdirSync(dir).map((f) => fs.readFileSync(new URL(f, dir), "utf8")).join("\n");
const seeded = [...sql.matchAll(/'00000000-0000-4000-8000-(\d{12})',\s*null,\s*'([^']+)',\s*'([^']+)'/g)].map((m) => [Number(m[1]), m[2], m[3]]).sort((a, b) => a[0] - b[0]);
// あとから名前を変えた種目は、新しい名前で比べる
for (const m of sql.matchAll(/update public\.exercises\s+set name = '([^']+)'\s+where id = '00000000-0000-4000-8000-(\d{12})'/g)) seeded.find((x) => x[0] === Number(m[2]))[1] = m[1];
check(seeded.length > 0 && same(seeded, COVERAGE.map(([n, name, eq]) => [n, name, eq])), `対応表が、SQL の共通の種目（${seeded.length}種目）と全部同じ`);
check(unique(COVERAGE.map((c) => c[0])) && unique(COVERAGE.map((c) => `${c[1]}/${c[2]}`)), "番号と「名前＋器具」に重なりがない");
check(same(COVERAGE.filter((c) => c[3] === "done").map((c) => exerciseId(c[0])).sort(), [...GUIDE_IDS].sort()), "「済み」の種目と、説明のある種目が同じ");
check(Object.keys(VIDEOS).every((id) => GUIDE_IDS.includes(id)), "動画だけあって説明がない種目はない");

console.log("\n[2] 未登録の種目でもエラーにならない");
check([exerciseId(999), crypto.randomUUID(), "", null, undefined, "toString", "__proto__"].every((x) => guideFor(x) === null), "未登録・自分の種目・空・変な文字は null");

console.log("\n[3] 説明と動画");
// 動画の題名に、同じ種目の別の呼び名が使われているもの
const ALSO = { インクラインダンベルプレス: "インクライン・ダンベル", ダンベルベンチプレス: "ダンベルプレス", シーテッドロー: "ケーブルローイング", バーベルロウ: "ベントオーバーロ", ワンハンドダンベルロウ: "ロウイング|ワンハンドローイング", ケーブルトライセプスプレスダウン: "プレスダウン", ダンベルルーマニアンデッドリフト: "ルーマニアンデッドリフト】", ダンベルフロアプレス: "床で行うダンベルプレス", マシンロー: "ローロー", アシスト懸垂: "アシストチンニング", リアデルトフライ: "リアデルトマシン", ケーブルカール: "ケーブルアームカール", トライセプスエクステンション: "フレンチプレス", アダクション: "アダクター", アブダクション: "ヒップアブダクション", アブドミナルクランチ: "アブドミナルマシン", インクラインベンチプレス: "インクラインプレス" };
for (const id of GUIDE_IDS) {
  const g = guideFor(id);
  const name = COVERAGE.find((c) => exerciseId(c[0]) === id)[1];
  check(g.steps.length === 3 && g.ng.length === 3 && g.cautions.length >= 1 && g.primary.length >= 1 && g.sources.length >= 1, `${name}：やり方3つ・NG3つ・注意・筋肉・出典がある`);
  check([...g.ng, ...g.cautions].every((x) => x.by.every((n) => Number.isInteger(n) && n >= 1 && n <= g.sources.length)), `${name}：NGと注意の根拠の番号が、出典にある`);
  check(unique([...g.primary, ...g.secondary]) && [...g.primary, ...g.secondary].every((m) => m in MUSCLES), `${name}：主働筋と補助筋に重なりがない`);
  // アニメーションの色と、説明の筋肉が同じか（肩の前と横は、絵では1つの「肩」）
  const painted = MOTIONS[g.motion].views.flatMap((v) => v.frame(0.5).shapes).filter((s) => s.muscle);
  const role = (s) => (s.tone === "primary" ? g.primary : g.secondary);
  const listed = (s) => (s.muscle === "delt" ? role(s).some((m) => m.endsWith("Delt")) : role(s).includes(s.muscle));
  check(painted.every(listed), `${name}：アニメーションの色が、主働筋・補助筋の説明と同じ`, painted.filter((s) => !listed(s)).map((s) => s.muscle + "/" + s.tone).join());
  check(g.primary.every((m) => painted.some((s) => s.tone === "primary" && (s.muscle === m || (s.muscle === "delt" && m.endsWith("Delt"))))), `${name}：主働筋は、全部アニメーションで赤い`);
  const map = ["front", "back"].flatMap((side) => bodyMap(side, g.primary, g.secondary)).filter((s) => s.muscle);
  check(g.primary.every((m) => map.some((s) => s.muscle === m && s.tone === "primary")) && g.secondary.every((m) => map.some((s) => s.muscle === m && s.tone === "secondary")), `${name}：体の図に、全部の筋肉の色が出る`);
  check(g.sources.every((s) => s.url.startsWith("https://") && s.publisher && /^\d{4}-\d\d-\d\d$/.test(s.checkedOn)), `${name}：出典の URL と確かめた日がある`);
  check(g.videos.length >= 1 && g.videos.length <= 2 && unique(g.videos.map((v) => v.youtubeId)), `${name}：動画は1〜2本`);
  check(g.videos.every((v) => /^[\w-]{11}$/.test(v.youtubeId) && (v.title.includes(name) || (ALSO[name] && ALSO[name].split("|").some((s) => v.title.includes(s)))) && v.channel && v.startSec >= 0 && v.startSec < v.seconds), `${name}：動画の ID・題名・開始位置が正しい`);
}
const [v] = VIDEOS[exerciseId(8)];
check(videoUrl(v) === "https://www.youtube.com/watch?v=f6lTsNciuDU&t=32s" && videoUrl({ ...v, startSec: 0 }) === "https://www.youtube.com/watch?v=f6lTsNciuDU", "リンクは YouTube の公式ページで、開始位置つき");
const ui = fs.readFileSync(new URL("../src/app/guide/exercise-guide.tsx", import.meta.url), "utf8");
check(!/<iframe|<img|<video|fetch\(|next\/image/.test(ui), "画面の部品は、埋めこみ・画像の読みこみ・通信をしない");

console.log("\n[4] 姿勢の計算");
for (const [key, m] of Object.entries(MOTIONS)) {
  for (const view of m.views) {
    const frames = Array.from({ length: 41 }, (_, i) => view.frame(i / 40));
    const nums = frames.flatMap((f) => f.shapes.flatMap((s) => (s.k === "path" ? (s.d.match(/-?[\d.]+|NaN|Infinity/g) ?? []).map(Number) : s.k === "circle" ? [s.x, s.y, s.r] : [s.a.x, s.a.y, s.b.x, s.b.y])));
    check(nums.every(Number.isFinite), `${key}・${view.label}：どの瞬間も、座標が数字`);
    const len = (f, b) => Math.hypot(f.bones[b][0].x - f.bones[b][1].x, f.bones[b][0].y - f.bones[b][1].y);
    check(Object.keys(frames[0].bones).every((b) => frames.every((f) => Math.abs(len(f, b) - len(frames[0], b)) < 0.01)), `${key}・${view.label}：骨の長さがずっと同じ（伸び縮みしない）`);
    const joints = frames.flatMap((f) => Object.values(f.bones).flat().map((p) => { const s = f.scale ?? 1; return { x: VIEW.w / 2 + (p.x - VIEW.w / 2) * s, y: VIEW.floor + (p.y - VIEW.floor) * s }; }));
    check(joints.every((p) => p.x > 8 && p.x < VIEW.w - 8 && p.y > 8 && p.y < VIEW.floor), `${key}・${view.label}：体が画面と床からはみ出さない`);
    const jump = Math.max(...frames.slice(1).flatMap((f, i) => Object.keys(f.bones).flatMap((b) => f.bones[b].map((p, j) => Math.hypot(p.x - frames[i].bones[b][j].x, p.y - frames[i].bones[b][j].y)))));
    check(jump < 8, `${key}・${view.label}：急に飛ばない`, `最大${jump.toFixed(1)}`);
  }
}
const g = guideFor(exerciseId(25)); // 下り2秒・止まる0.5秒・上り1.5秒・止まる0.5秒
check(poseAt(g, 0).t === 0 && poseAt(g, 2.2).t === 1 && poseAt(g, 4.2).t === 0 && Math.abs(poseAt(g, 1).t - 0.5) < 1e-9, "時間から姿勢が決まる（開始→終了→開始）");
const pl = guideFor(exerciseId(57)); // プランクは、上がった姿勢で長く止まる
check(poseAt(pl, pl.go.sec + 0.1).t === 1 && poseAt(pl, pl.go.sec + pl.hold.sec - 0.1).say === pl.hold.say && poseAt(pl, pl.go.sec + pl.hold.sec + pl.back.sec + 0.1).t === 0, "止まる種目は、決めた時間だけ止まる");
check(poseAt(g, 1).say === g.go.say && poseAt(g, 3).say === g.back.say && poseAt(g, 4.5 + 1).t === poseAt(g, 1).t, "言葉が切りかわり、くり返す");

console.log(`\n結果：OK ${pass} / NG ${fail}`);
process.exit(fail ? 1 : 0);
