// 種目の動きの説明（2026-12-28 本人の希望）。文・出典・アニメーション・動画を、種目の ID で結びつける。
// 登録のない種目（自分で作った種目も）は null。画面は何も出さないだけで、エラーにはしない。
import { exerciseId } from "./ids.ts";
import type { MotionKey } from "./motions.ts";
import { VIDEOS, type GuideVideo } from "./videos.ts";

export type GuideSource = {
  title: string;
  publisher: string;
  url: string;
  // page＝ページの本文を読んだ／excerpt＝検索で出る公式ページの抜粋で確かめた
  checkedBy: "page" | "excerpt";
  checkedOn: string;
};
type Beat = { say: string; sec: number };
export type GuideText = {
  motion: MotionKey;
  startLabel: string; // 開始姿勢の説明
  endLabel: string; // 終了姿勢の説明
  go: Beat; // 開始→終了
  back: Beat; // 終了→開始
  primary: string[]; // 主に使う筋肉（赤）
  secondary: string[]; // 一緒に使う筋肉（黄）
  steps: string[];
  cautions: string[];
  sources: GuideSource[];
};
export type Guide = GuideText & { videos: GuideVideo[] };

const ON = "2026-12-28";
const TEXTS: Record<string, GuideText> = {
  // ゴブレットスクワット
  [exerciseId(25)]: {
    motion: "gobletSquat",
    startLabel: "立つ",
    endLabel: "しゃがむ",
    go: { say: "ゆっくりしゃがむ", sec: 2 },
    back: { say: "床を押して立つ", sec: 1.5 },
    primary: ["太ももの前（大腿四頭筋）", "お尻（大臀筋）"],
    secondary: ["太ももの裏", "おなか（体幹）"],
    steps: [
      "ダンベルをたてにして、胸の前で両手で持つ。足は肩幅くらいに開く。",
      "胸を上げたまま、お尻を後ろに引いてしゃがむ。太ももが床と平行になるくらいまでが目安。",
      "足の裏全体で床を押して、立ち上がる。",
    ],
    cautions: ["ひざを内側に入れない（つま先と同じ向きに曲げる）。", "背中を丸めたり、ダンベルを体から離したりしない。"],
    sources: [
      { title: "Goblet Squat", publisher: "NASM", url: "https://www.nasm.org/resource-center/exercise-library/goblet-squat", checkedBy: "page", checkedOn: ON },
      { title: "Goblet Squat", publisher: "ACE", url: "https://www.acefitness.org/resources/everyone/exercise-library/362/goblet-squat/", checkedBy: "excerpt", checkedOn: ON },
    ],
  },
  // ラットプルダウン
  [exerciseId(16)]: {
    motion: "latPulldown",
    startLabel: "腕を伸ばす",
    endLabel: "胸の上まで引く",
    go: { say: "ひじを下げて引く", sec: 1.5 },
    back: { say: "ゆっくり戻す", sec: 2 },
    primary: ["背中（広背筋）"],
    secondary: ["肩甲骨のまわり", "腕の前（上腕二頭筋）"],
    steps: [
      "ももをパッドの下に入れて座り、バーを肩幅より少し広く握る。",
      "肩を下げてから、息を吐きながら、ひじを体の横へ下ろすようにバーを胸の上のほうまで引く。",
      "おもりに引っぱられないように、ゆっくり腕を伸ばして戻す。",
    ],
    cautions: ["体を大きく後ろに倒したり、反動をつけたりしない。", "肩をすくめない。腕の力だけで引かない。"],
    sources: [
      { title: "Seated Lat Pulldown", publisher: "ACE", url: "https://www.acefitness.org/resources/everyone/exercise-library/158/seated-lat-pulldown/", checkedBy: "excerpt", checkedOn: ON },
      { title: "The Biomechanics of the Lat Pulldown", publisher: "NASM", url: "https://blog.nasm.org/biomechanics-of-the-lat-pulldown", checkedBy: "excerpt", checkedOn: ON },
    ],
  },
  // ルーマニアンデッドリフト（バーベル）
  [exerciseId(8)]: {
    motion: "romanianDeadlift",
    startLabel: "立つ",
    endLabel: "お尻を引いて倒す",
    go: { say: "お尻を後ろへ引く", sec: 2 },
    back: { say: "お尻を前に戻して立つ", sec: 1.5 },
    primary: ["太ももの裏（ハムストリング）", "お尻（大臀筋）"],
    secondary: ["背中の下のほう（脊柱起立筋）"],
    steps: [
      "バーを太ももの前で持って立つ。ひざは軽く曲げて、そのままの角度に保つ。",
      "背中をまっすぐにしたまま、お尻を後ろへ引いて体を倒す。バーは脚のすぐ近くを通す。",
      "太ももの裏が伸びたら止まり（ひざ下〜すねの真ん中が目安）、お尻を前に戻して立つ。",
    ],
    cautions: ["背中を丸めない。丸まる手前で止める。", "立ったときに、腰を後ろへ反らしすぎない。"],
    sources: [
      { title: "Romanian Deadlift Barbell", publisher: "NASM", url: "https://www.nasm.org/resource-center/exercise-library/romanian-deadlift-barbell", checkedBy: "excerpt", checkedOn: ON },
      { title: "Romanian Deadlift (RDL)", publisher: "NSCA", url: "https://www.nsca.com/education/articles/kinetic-select/romanian-deadlift-rdl/", checkedBy: "excerpt", checkedOn: ON },
      { title: "ACE Technique Series: Romanian Deadlift", publisher: "ACE", url: "https://www.acefitness.org/continuing-education/prosource/january-2016/5767/ace-technique-series-romanian-deadlift/", checkedBy: "excerpt", checkedOn: ON },
    ],
  },
};

export const GUIDE_IDS = Object.keys(TEXTS);

export function guideFor(id: string | null | undefined): Guide | null {
  if (!id || !Object.hasOwn(TEXTS, id)) return null;
  return { ...TEXTS[id], videos: Object.hasOwn(VIDEOS, id) ? VIDEOS[id] : [] };
}

const HOLD = 0.5; // 開始・終了で少し止まる（秒）
/** 再生の時間（秒）→ 姿勢（0〜1）と、画面に出す言葉 */
export function poseAt(g: Pick<GuideText, "go" | "back">, seconds: number): { t: number; say: string } {
  const s = seconds % (g.go.sec + g.back.sec + HOLD * 2);
  const ease = (x: number) => (1 - Math.cos(Math.PI * x)) / 2;
  if (s < g.go.sec) return { t: ease(s / g.go.sec), say: g.go.say };
  if (s < g.go.sec + HOLD) return { t: 1, say: g.go.say };
  if (s < g.go.sec + HOLD + g.back.sec) return { t: 1 - ease((s - g.go.sec - HOLD) / g.back.sec), say: g.back.say };
  return { t: 0, say: g.back.say };
}
