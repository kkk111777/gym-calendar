// 種目ごとの説明文。2027-01-02 に、出典の本文を読んで書き直した（検索の要約だけで書いたものは残していない）
//
// by＝根拠にした出典の番号（sources の1番目が1）。by が空の文は「一般的な注意（資料では未確認）」と画面に出る。
// 主働筋と補助筋：資料によって分け方が違うので、その種目でいちばんねらう筋肉を主働筋にした。分け方が割れているものは unchecked に書く。
import { exerciseId } from "./ids.ts";
import type { MotionKey } from "./motions.ts";
import type { MuscleKey } from "./muscles.ts";

export type GuideSource = { title: string; publisher: string; url: string; checkedOn: string }; // checkedOn＝本文を読んだ日
export type Claim = { text: string; by: number[] };
export type NgForm = { bad: string; fix: string; by: number[] };
type Beat = { say: string; sec: number };
export type GuideText = {
  motion: MotionKey;
  startLabel: string; // 開始姿勢の説明
  endLabel: string; // 終了姿勢の説明
  go: Beat; // 開始→終了
  back: Beat; // 終了→開始
  hold?: Beat; // 終了姿勢で止まる時間（プランクなど、止まる種目だけ）
  primary: MuscleKey[]; // 主働筋（赤）
  secondary: MuscleKey[]; // 補助筋（黄）
  names?: Partial<Record<MuscleKey, string>>; // 筋肉の名前を、この種目だけ言いかえる
  steps: string[];
  ng: NgForm[]; // よくあるNGフォーム
  cautions: Claim[];
  unchecked?: string[]; // 資料で確認できていないこと・資料どうしで違うこと
  sources: GuideSource[];
};

const ON = "2027-01-02";
export const src = (publisher: string, title: string, url: string): GuideSource => ({ publisher, title, url, checkedOn: ON });
export const ace = (title: string, path: string) => src("ACE", title, `https://www.acefitness.org/resources/everyone/exercise-library/${path}/`);
export const nasm = (title: string, path: string) => src("NASM", title, `https://www.nasm.org/resource-center/exercise-library/${path}`);
export const NSCA_TECH = src("NSCA", "TSAC Module 3.0–3.3: Exercise Technique", "https://www.nsca.com/contentassets/24f7e187e9aa4a588439c9612231c7fd/tsac-module-3.0--3.3.pdf");
export const NSCA_STANDARDS = src("NSCA", "Strength and Conditioning Professional Standards and Guidelines", "https://www.nsca.com/globalassets/education/nsca_strength_and_conditioning_professional_standards_and_guidelines.pdf");
export const NASM_SQUAT_DEADLIFT = src("NASM", "The NASM Guide to Squats and Deadlifts", "https://trainer.nasm.org/hubfs/NASM_Free%20Guide_Squats%20and%20Deadlifts.pdf");
export const ACE_DELTS = src("ACE", "Dynamite Delts: ACE Research Identifies Top Shoulder Exercises", "https://www.acefitness.org/continuing-education/prosource/research-special-issue-2015/5320/dynamite-delts-ace-research-identifies-top-shoulder-exercises/");
export const ACE_BACK = src("ACE", "ACE-sponsored Research: What Is the Best Back Exercise?", "https://www.acefitness.org/continuing-education/certified/april-2018/6959/ace-sponsored-research-what-is-the-best-back-exercise/");
const ACE_BEGINNERS = src("ACE", "4 Upper-body Movements for Beginners", "https://www.acefitness.org/resources/everyone/blog/5241/4-upper-body-movements-for-beginners/");
const KOKUSEN = src("国民生活センター", "「パーソナル筋力トレーニング」でのけがや体調不良に注意！", "https://www.kokusen.go.jp/news/data/n-20220421_1.html");

export const ng = (bad: string, fix: string, ...by: number[]): NgForm => ({ bad, fix, by });
export const c = (text: string, ...by: number[]): Claim => ({ text, by });
export const beat = (say: string, sec: number): Beat => ({ say, sec });

export const KNEE_IN = "ひざが内側に入る";
export const KNEE_FIX = "つま先と同じ向きに曲げる。";

export const TEXTS: Record<string, GuideText> = {
  // ベンチプレス（バーベル）
  [exerciseId(1)]: {
    motion: "benchPress",
    startLabel: "腕を伸ばす",
    endLabel: "胸の近くまで下ろす",
    go: beat("ゆっくり胸へ下ろす", 2),
    back: beat("押し上げる", 1.5),
    primary: ["chest"],
    secondary: ["triceps", "frontDelt"],
    steps: [
      "台にあおむけになり、頭・背中の上のほう・お尻を台に、両足の裏を床につける。肩甲骨を寄せて、肩幅より少し広くバーを握る。",
      "乳首の高さのあたりへ、胸に軽くふれるか、その手前まで、ゆっくりバーを下ろす。",
      "足で床をふんだまま押し上げる。ひじは、伸ばしきって固めない。",
    ],
    ng: [
      ng("胸でバーをはずませる", "胸の近くまで、ゆっくり下ろす。", 1, 2),
      ng("お尻が浮く、腰を大きく反らせる", "頭・背中・お尻・両足の5か所をつけたまま行う。", 1, 2),
      ng("ひじが横に開きすぎる、閉じすぎる", "重さを軽くして、ひじの位置を保てる重さで行う。", 1),
    ],
    cautions: [
      c("バーが顔や胸の上を通る種目。安全バーのある台を使うか、補助の人についてもらう。", 4),
      c("安全バーの高さは、胸にふれるバーより少し下で、首や顔にはバーが届かない位置が目安。軽いバーで確かめ、分からなければジムのスタッフに聞く。"),
    ],
    unchecked: ["安全バーの高さを数字で示した公式の資料は見つかっていません。", "バーを胸につけるか、手前で止めるかは、資料で違います（NSCAは軽くふれる、NASMは胸のすぐ上）。"],
    sources: [nasm("Barbell Bench Press", "barbell-bench-press"), NSCA_TECH, ace("Chest Press（バーベル）", "5/chest-press"), NSCA_STANDARDS],
  },
  // 懸垂
  [exerciseId(2)]: {
    motion: "pullUp",
    startLabel: "ぶら下がる",
    endLabel: "あごをバーの高さまで",
    go: beat("ひじを下げて体を引き上げる", 1.5),
    back: beat("ゆっくり下りる", 2),
    primary: ["lats"],
    secondary: ["midback", "biceps", "rearDelt"],
    steps: [
      "手のひらを前に向けて、肩幅より少し広くバーを握ってぶら下がる。おなかに力を入れ、肩を下げる。",
      "ひじを体の横へ引き下ろすように、あごがバーの高さに来るまで体を引き上げる。",
      "力を抜いて落ちないように、腕が伸びるまでゆっくり下りる。",
    ],
    ng: [
      ng("体をゆらして、反動で上がる", "おなかに力を入れて、体をゆらさずに上がる。", 1, 2),
      ng("腕の力だけで引く", "先に肩を下げ、ひじを下へ引く。", 1),
      ng("すとんと落ちるように下りる", "下りるときも、ゆっくり動かす。", 1),
    ],
    cautions: [c("まだ上がらないときは、補助のゴムや、補助つきの機械を使う。", 1), c("肩に無理がかかる動き方では行わない。", 2)],
    unchecked: ["NASMは、肩甲骨のまわり（菱形筋）も主働筋に入れています。ここでは、ACEの研究でいちばんよく働いた広背筋だけを主働筋にしました。"],
    sources: [nasm("Pull-Up", "pull-up"), ace("Pull-ups", "191/pull-ups"), ACE_BACK],
  },
  // スクワット（バーベル）
  [exerciseId(3)]: {
    motion: "backSquat",
    startLabel: "立つ",
    endLabel: "しゃがむ",
    go: beat("お尻を引いてしゃがむ", 2),
    back: beat("床を押して立つ", 1.5),
    primary: ["quads", "glutes"],
    secondary: ["hams", "abs"],
    steps: [
      "バーを首の後ろ、背中の上のほうにのせて立つ。足は腰の幅より少し広く開き、おなかに力を入れる。",
      "胸を上げたまま、お尻を後ろに引きながらひざを曲げる。太ももが床と平行になるくらいが目安。",
      "足の裏全体で床を押して、立ち上がる。",
    ],
    ng: [ng(KNEE_IN, KNEE_FIX, 1, 2), ng("背中が丸まる、反りすぎる", "胸を上げ、おなかに力を入れて、背中をまっすぐに保つ。", 1, 2), ng("かかとが浮く", "足の裏全体で床をふむ。浮くときは、浅めにする。", 2)],
    cautions: [
      c("安全バーを合った高さに合わせて使う。安全バーがないときは、補助の人についてもらう。", 1, 4),
      c("安全バーの高さは、いちばん深くしゃがんだときのバーより少し下が目安。軽いバーで確かめ、分からなければジムのスタッフに聞く。"),
      c("体がかたい人は、浅めから始める。ひざや腰に持病がある人は、先に医師などに相談する。", 1),
    ],
    unchecked: ["安全バーの高さを数字で示した公式の資料は見つかっていません。", "NSCAは、太ももの裏も主働筋に入れています。"],
    sources: [NASM_SQUAT_DEADLIFT, NSCA_TECH, ace("Back Squat", "11/back-squat"), NSCA_STANDARDS],
  },
  // デッドリフト
  [exerciseId(4)]: {
    motion: "deadlift",
    startLabel: "床のバーを握る",
    endLabel: "まっすぐ立つ",
    go: beat("床を押して立ち上がる", 1.5),
    back: beat("お尻を引いて下ろす", 2),
    primary: ["glutes", "hams", "quads"],
    secondary: ["erectors", "traps", "forearms"],
    steps: [
      "足の真ん中の上にバーが来るように、すねをバーの近くに置いて立つ。お尻を引いてしゃがみ、バーを握る。",
      "背中をまっすぐにしたまま、床を押して立ち上がる。バーは体の近くを通す。",
      "お尻を後ろに引きながら、同じ道をゆっくり下ろす。",
    ],
    ng: [
      ng("背中が丸まる", "胸を上げて、背中をまっすぐに保つ。保てない重さは、重すぎる。", 1, 2, 3),
      ng("バーが体から離れる", "すねと太もものすぐ前を、まっすぐ上下させる。", 1, 3),
      ng("反動をつけて、急に引く", "バーの重さを感じてから、ゆっくり力を入れる。", 1),
    ],
    cautions: [
      c("きいている感じが、お尻と太ももの裏ではなく腰にあるときは、やめてフォームを見直す。", 4),
      c("腰に痛みや持病がある人は、先に医師などに相談する。", 2),
    ],
    unchecked: ["主働筋の分け方は資料で違います。NASMの手引きは、背骨にそった筋肉（脊柱起立筋）を主働筋にしています。"],
    sources: [nasm("Barbell Deadlift", "barbell-deadlift"), NASM_SQUAT_DEADLIFT, NSCA_TECH, ace("Deadlift", "6/deadlift")],
  },
  // インクラインダンベルプレス
  [exerciseId(5)]: {
    motion: "inclinePress",
    startLabel: "腕を伸ばす",
    endLabel: "胸の上のほうへ下ろす",
    go: beat("ゆっくり下ろす", 2),
    back: beat("押し上げる", 1.5),
    primary: ["chest"],
    secondary: ["frontDelt", "triceps"],
    names: { chest: "胸の上のほう（大胸筋の上部）" },
    steps: [
      "台の背もたれを45度くらいに起こす（30度より低くしない）。背中をつけて座り、足の裏を床につける。",
      "肩甲骨を寄せたまま、胸の上のほうの横へ、ゆっくりダンベルを下ろす。ひじは体から45度くらい。",
      "肩の上へ押し上げる。ひじは、伸ばしきって固めない。",
    ],
    ng: [ng("台を立てすぎる", "45度くらいまでにする。立てるほど、肩の運動になる。", 1), ng("腰を大きく反らせる", "背中を背もたれにつけ、おなかに力を入れる。", 1, 2), ng("下ろした所ではずませる", "胸の少し手前まで、ゆっくり下ろす。", 1, 2)],
    cautions: [c("手首を前後に曲げず、まっすぐに保つ。", 2), c("重いダンベルを使うときは、補助の人に手首の近くを支えてもらう。", 2)],
    unchecked: ["台の角度は資料で違います（NASMは45度まで、ACEは45〜60度）。"],
    sources: [nasm("Two-Arm Incline Dumbbell Chest Press", "two-arm-incline-dumbbell-chest-press"), ace("Incline Chest Press", "25/incline-chest-press")],
  },
  // レッグカール
  [exerciseId(6)]: {
    motion: "legCurl",
    startLabel: "足を伸ばす",
    endLabel: "かかとをお尻へ近づける",
    go: beat("ひざを曲げる", 1.5),
    back: beat("ゆっくり戻す", 2),
    primary: ["hams"],
    secondary: ["calves"],
    steps: [
      "うつぶせになり、パッドが足首の少し上に当たるように合わせる。腰は台につけておく。",
      "おなかに力を入れて、かかとをお尻に近づけるようにひざを曲げる。",
      "ゆっくり戻し、ひざが伸びきる少し手前で止める。",
    ],
    ng: [ng("腰が反る、腰が台から浮く", "おなかに力を入れる。止められないときは、重さを軽くする。", 2), ng("勢いをつけて動かす", "曲げるときも戻すときも、同じようにゆっくり動かす。", 1), ng("少ししか曲げない", "動かせる範囲を、しっかり使える重さにする。", 1)],
    cautions: [c("座って行う機械もある。背中を背もたれにつけ、パッドを足首の少し上に合わせる。ひざの曲げ伸ばしは同じ。", 3)],
    sources: [nasm("Lying Leg Curl", "lying-leg-curl"), ace("Lying Hamstrings Curl", "153/lying-hamstrings-curl"), nasm("Seated Leg Curl", "seated-leg-curl")],
  },
  // 腕立て伏せ
  [exerciseId(7)]: {
    motion: "pushUp",
    startLabel: "腕を伸ばす",
    endLabel: "胸を床に近づける",
    go: beat("体をまっすぐ下ろす", 2),
    back: beat("床を押して上がる", 1.5),
    primary: ["chest"],
    secondary: ["triceps", "frontDelt", "abs"],
    steps: ["手を肩幅より少し広く床につき、頭からかかとまでをまっすぐにする。", "ひじを体から45度くらいに開いて、胸が床に近づくまで下ろす。", "体をまっすぐにしたまま、床を押して戻る。ひじは、伸ばしきって固めない。"],
    ng: [ng("腰が落ちる", "おなかとお尻に力を入れて、体をまっすぐにする。", 1, 2), ng("ひじが真横に開く", "体から45度くらいにする。", 1), ng("少ししか下ろさない", "きついときは、ひざをつくなど、楽な形にして深く下ろす。", 1)],
    cautions: [c("きついときは、ひざをつくか、台や壁に手をついて行う。", 1)],
    sources: [nasm("Push-Up", "push-up"), src("ACE", "Perfecting the Push-up for All Levels", "https://www.acefitness.org/resources/pros/expert-articles/7265/perfecting-the-push-up-for-all-levels/")],
  },
  // ルーマニアンデッドリフト（バーベル）
  [exerciseId(8)]: {
    motion: "romanianDeadlift",
    startLabel: "立つ",
    endLabel: "お尻を引いて倒す",
    go: beat("お尻を後ろへ引く", 2),
    back: beat("お尻を前に戻して立つ", 1.5),
    primary: ["hams", "glutes"],
    secondary: ["erectors", "traps"],
    steps: [
      "バーを太ももの前で持って立つ。ひざは軽く曲げて、そのままの角度に保つ。",
      "背中をまっすぐにしたまま、お尻を後ろへ引いて体を倒す。バーは脚のすぐ近くを通す。",
      "太ももの裏が伸びたら止まり（ひざ〜すねの真ん中が目安）、お尻を前に戻して立つ。",
    ],
    ng: [ng("背中が丸まる", "胸を上げて、背中をまっすぐに保つ。丸まる手前で止める。", 1, 2), ng("ひざを曲げすぎて、スクワットになる", "ひざは軽く曲げたまま、お尻を後ろへ引く。", 1, 2), ng("バーが体から離れる", "脚にそって下ろす。離れるほど、腰の負担が増える。", 2)],
    cautions: [c("顔を上げて鏡を見ない。首に負担がかかるので、目線は床のほうへ。", 2), c("むずかしい種目。軽い重さで、お尻を引く動きを覚えてから重くする。", 2)],
    sources: [nasm("Romanian Deadlift Barbell", "romanian-deadlift-barbell"), src("ACE", "ACE Technique Series: Romanian Deadlift", "https://www.acefitness.org/continuing-education/prosource/january-2016/5767/ace-technique-series-romanian-deadlift/")],
  },
  // ダンベルベンチプレス
  [exerciseId(9)]: {
    motion: "dumbbellBenchPress",
    startLabel: "腕を伸ばす",
    endLabel: "胸の横へ下ろす",
    go: beat("ゆっくり胸の横へ下ろす", 2),
    back: beat("押し上げる", 1.5),
    primary: ["chest"],
    secondary: ["triceps", "frontDelt"],
    steps: ["台にあおむけになり、足の裏を床につける。肩甲骨を寄せて下げ、ダンベルを胸の上に持ち上げる。", "左右を同じ速さで、胸の真ん中の横へゆっくり下ろす。", "同じ道を通って、押し上げる。"],
    ng: [ng("腰を大きく反らせる", "おなかに力を入れて、お尻を台につけておく。", 1), ng("手首が後ろに倒れる", "手首をまっすぐにして、前腕の真上にダンベルをのせる。", 1), ng("ダンベルが内や外へふらつく、速く下ろす", "重さを軽くして、ゆっくり下ろす。", 2)],
    cautions: [c("重いダンベルを使うときは、補助の人に受け渡しと、手首の近くの支えを頼む。", 1)],
    unchecked: ["「ふらつく・速く下ろす」は、NASMの片手で行う同じ種目のページで確認しました。"],
    sources: [ace("Chest Press（ダンベル）", "19/chest-press"), nasm("Single-Arm Dumbbell Chest Press", "single-arm-dumbbell-chest-press")],
  },
  // オーバーヘッドプレス（バーベル）
  [exerciseId(11)]: {
    motion: "overheadPress",
    startLabel: "肩の前で持つ",
    endLabel: "頭の上に上げる",
    go: beat("真上に押し上げる", 1.5),
    back: beat("ゆっくり肩へ戻す", 2),
    primary: ["frontDelt", "sideDelt"],
    secondary: ["triceps", "traps", "abs"],
    steps: ["肩幅くらいにバーを握り、肩の前で持って立つ。背中をまっすぐにして、おなかとお尻に力を入れる。", "バーを頭の上へ押し上げて、腕を伸ばす。", "ゆっくり肩の前へ戻す。"],
    ng: [ng("腰を反らせて上げる", "おなかとお尻に力を入れる。それでも反るときは、重さを軽くする。", 2, 3), ng("手・ひじ・肩が、縦にそろわない", "手首の真下にひじが来るように持つ。", 2), ng("頭が前や後ろに動く", "バーが通ったら、頭をまっすぐに戻す。", 2)],
    cautions: [c("バーが顔の前と頭の上を通る種目。安全バーのある台を使うか、補助の人についてもらう。", 4), c("頭の上に、ぶつかるものがない場所で行う。")],
    unchecked: ["NGフォームは、NSCAの座って行う同じ種目と、ACEのダンベルの説明で確認しました。立って行うバーベルのNG一覧は見つかっていません。"],
    sources: [ace("Standing Shoulder Press", "71/standing-shoulder-press"), NSCA_TECH, ACE_BEGINNERS, NSCA_STANDARDS],
  },
  // ダンベルショルダープレス
  [exerciseId(12)]: {
    motion: "shoulderPress",
    startLabel: "肩の高さで持つ",
    endLabel: "頭の上に上げる",
    go: beat("頭の上へ押し上げる", 1.5),
    back: beat("ゆっくり肩の高さへ", 2),
    primary: ["frontDelt", "sideDelt"],
    secondary: ["triceps", "traps"],
    steps: ["背もたれのある台に座り、足の裏を床につける。ダンベルを肩の高さで持ち、手のひらを前に向ける。", "息を吐きながら、頭の上へ押し上げる。", "落とさないように、ゆっくり肩の高さへ戻す。"],
    ng: [ng("腰を反らせて上げる", "背中を背もたれにつけ、おなかに力を入れる。", 1, 2), ng("力を抜いて、落とすように下ろす", "重さにまかせず、ゆっくり下ろす。", 1), ng("手・ひじ・肩が、縦にそろわない", "ひじの真上にダンベルが来るように持つ。", 2)],
    cautions: [c("重いダンベルを使うときは、後ろから、手首の近くを支える補助をしてもらう。", 1)],
    unchecked: ["「縦にそろわない」は、NSCAの座って行うバーベルの説明で確認しました。"],
    sources: [ace("Seated Overhead Press", "45/seated-overhead-press"), NSCA_TECH, ACE_DELTS],
  },
  // サイドレイズ（ダンベル）
  [exerciseId(13)]: {
    motion: "lateralRaise",
    startLabel: "腕を下ろす",
    endLabel: "肩の高さまで上げる",
    go: beat("横へ持ち上げる", 1.5),
    back: beat("ゆっくり下ろす", 2),
    primary: ["sideDelt"],
    secondary: ["frontDelt", "rearDelt"],
    steps: ["ダンベルを体の横に持って立つ。ひじは軽く曲げ、肩を下げておく。", "ひじから上げるように、腕を横へ持ち上げる。高さは肩まで。", "ゆっくり下ろす。"],
    ng: [ng("腰を反らせて上げる", "おなかに力を入れる。反るときは、重さを軽くする。", 1), ng("手首が曲がる", "手首をまっすぐにして、ひじから上げる。", 1), ng("肩より高く上げる", "腕が床と平行になったら止める。", 1)],
    cautions: [c("肩をすくめない。重すぎるとすくみやすいので、軽い重さから始める。")],
    sources: [ace("Lateral Raise", "26/lateral-raise"), ACE_DELTS],
  },
  // ラットプルダウン
  [exerciseId(16)]: {
    motion: "latPulldown",
    startLabel: "腕を伸ばす",
    endLabel: "胸の上まで引く",
    go: beat("ひじを下げて引く", 1.5),
    back: beat("ゆっくり戻す", 2),
    primary: ["lats"],
    secondary: ["midback", "biceps", "rearDelt"],
    steps: [
      "ももをパッドの下に入れて座り、バーを肩幅より少し広く握る。",
      "肩を下げてから、息を吐きながら、ひじを体の横へ下ろすようにバーを胸の上のほうまで引く。",
      "おもりに引っぱられないように、ゆっくり腕を伸ばして戻す。",
    ],
    ng: [ng("体を大きく後ろに倒す、ゆらす", "少しだけ後ろに傾け、その角度を保つ。", 1, 2), ng("肩をすくめたまま引く", "先に肩を下げてから、ひじを下へ引く。", 2), ng("腕の力だけで引く", "手ではなく、ひじを下ろすつもりで引く。", 2)],
    cautions: [c("バーを首の後ろへ引かない。肩と首に無理がかかりやすい。", 2), c("バーが胸の上に来たら止める。それより下へ引かない。", 1)],
    sources: [ace("Seated Lat Pulldown", "158/seated-lat-pulldown"), src("NASM", "The Biomechanics of the Lat Pulldown: Muscles, Grips, and Form", "https://www.nasm.org/resource-center/blog/training/the-biomechanics-of-the-lat-pulldown-muscles-grip-and-form")],
  },
  // シーテッドロー（ケーブル）
  [exerciseId(17)]: {
    motion: "seatedRow",
    startLabel: "腕を伸ばす",
    endLabel: "おなかへ引く",
    go: beat("ひじを後ろへ引く", 1.5),
    back: beat("ゆっくり戻す", 2),
    primary: ["lats", "midback"],
    secondary: ["biceps", "rearDelt"],
    steps: ["足を台につけて座り、ひざを軽く曲げる。胸を張って、ハンドルを持つ。", "ひじを体の横へ引いて、ハンドルをおなかに近づける。最後に肩甲骨を寄せる。", "背中を丸めずに、ゆっくり腕を伸ばして戻す。"],
    ng: [ng("体を後ろに倒して、反動で引く", "上半身の角度を変えずに、ひじを引く。", 1, 2), ng("背中や肩が丸まる", "胸を張ったまま、腕だけを伸ばして戻す。", 1, 2), ng("腕の力だけで引く", "肩甲骨を寄せながら、ひじを後ろへ引く。", 1)],
    cautions: [c("体がゆれるときは、重すぎる。重さを軽くする。", 1)],
    unchecked: ["ACEとNASMの説明は、胸当てや背もたれのある機械のものです。ケーブルで行うときの足と体の位置は、動画で確認しました。"],
    sources: [nasm("Seated Machine Row Close Grip", "seated-machine-row-close-grip"), ace("Seated Row", "168/seated-row"), ACE_BACK],
  },
  // バーベルロウ
  [exerciseId(18)]: {
    motion: "barbellRow",
    startLabel: "腕を伸ばす",
    endLabel: "おなかへ引く",
    go: beat("おなかへ引き上げる", 1.5),
    back: beat("ゆっくり下ろす", 2),
    primary: ["lats", "midback"],
    secondary: ["biceps", "rearDelt", "erectors"],
    steps: ["足を肩幅より少し広く開き、バーを握って立つ。ひざを軽く曲げ、お尻を引いて体を前に倒す。", "背中をまっすぐにしたまま、ひじを後ろへ引いて、バーをおなかに近づける。", "体の角度を変えずに、ゆっくり腕を伸ばす。"],
    ng: [ng("背中が丸まる", "胸を張って、背中を平らに保つ。保てない重さは、重すぎる。", 1, 2), ng("体をゆらして引く", "上半身の角度を変えずに、ひじを引く。", 1), ng("肩をすくめる、かかとが浮く", "肩を下げ、足の裏全体で床をふむ。", 1)],
    cautions: [c("前かがみでバーベルを持ち上げ、腰の骨を折った事故の報告がある。軽い重さから始め、腰に違和感があれば中止する。", 4)],
    sources: [NSCA_TECH, ace("Bent-Over Row", "12/bent-over-row"), ACE_BACK, KOKUSEN],
  },
  // ダンベルカール
  [exerciseId(21)]: {
    motion: "dumbbellCurl",
    startLabel: "腕を下ろす",
    endLabel: "肩の前まで上げる",
    go: beat("ひじを曲げて上げる", 1.5),
    back: beat("ゆっくり下ろす", 2),
    primary: ["biceps"],
    secondary: ["forearms"],
    steps: ["ダンベルを持って立ち、手のひらを前に向ける。ひじは体の横につける。", "ひじの位置を動かさずに、ダンベルを肩の前まで上げる。", "ゆっくり下ろし、ひじが伸びきる少し手前で止める。"],
    ng: [ng("体をゆらして、反動で上げる", "おなかに力を入れる。ゆれるときは、重さを軽くする。", 2, 3), ng("ひじが前や横に動く", "ひじを体の横につけたままにする。", 1, 2, 3), ng("力を抜いて、速く下ろす", "下ろすときも、ゆっくり動かす。", 2)],
    cautions: [c("肩をすくめない。手首は前後に曲げず、まっすぐに保つ。", 3)],
    unchecked: ["使う筋肉は、NASMのバーベルで行う同じ動きのページで確認しました。", "ひじの伸ばし方は資料で違います（NASMは伸びきる手前まで、ACEは伸ばしきる）。"],
    sources: [ACE_BEGINNERS, nasm("Barbell Bicep Curl", "barbell-bicep-curl"), ace("Hammer Curl", "10/hammer-curl")],
  },
  // レッグプレス
  [exerciseId(23)]: {
    motion: "legPress",
    startLabel: "ひざを曲げる",
    endLabel: "足で押す",
    go: beat("足の裏全体で押す", 1.5),
    back: beat("ゆっくり戻す", 2),
    primary: ["quads", "glutes"],
    secondary: ["hams"],
    steps: ["背中とお尻を背もたれにつけて座る。足を腰の幅に開いて板にのせ、ひざを90度くらいに曲げる。", "かかとを浮かせずに、足の裏全体で板を押す。", "ひざが伸びきる手前で止めて、ゆっくり戻す。"],
    ng: [ng("ひざを伸ばしきって固める", "伸びきる少し手前で止める。", 1, 2), ng(KNEE_IN, KNEE_FIX, 1), ng("深く曲げすぎて、お尻が浮く", "ひざが90度くらいの所で止める。", 1, 2)],
    cautions: [c("安全装置のついた機械では、始める前に外し方と戻し方を確かめる。分からなければジムのスタッフに聞く。")],
    sources: [nasm("Leg Press", "leg-press"), ace("Seated Leg Press", "154/seated-leg-press")],
  },
  // ブルガリアンスクワット
  [exerciseId(24)]: {
    motion: "bulgarianSquat",
    startLabel: "立つ",
    endLabel: "しゃがむ",
    go: beat("まっすぐ下へしゃがむ", 2),
    back: beat("前の足で押して立つ", 1.5),
    primary: ["quads", "glutes"],
    secondary: ["hams", "abs"],
    steps: ["ひざくらいの高さの台の前に立ち、片足の甲を後ろの台にのせる。もう片方の足は前に置く。", "前の足に体重をのせて、前の太ももが床と平行になるくらいまでしゃがむ。", "前の足で床を押して立つ。同じ回数を、反対の足でも行う。"],
    ng: [ng("前のひざが内側に入る", KNEE_FIX, 1), ng("体を前に倒しすぎる", "胸を上げて、前の足に体重をのせる。", 1), ng("しゃがむのが浅い", "重さを軽くして、前の太ももが床と平行になるくらいまで下ろす。", 1)],
    cautions: [c("中級者から上級者向けの種目。", 1, 2), c("ふらつきやすいので、初めはダンベルなしで、つかまれる物の近くで練習する。")],
    sources: [nasm("Bulgarian Split Squat", "bulgarian-split-squat"), ace("Bulgarian Split Squat", "366/bulgarian-split-squat")],
  },
  // ゴブレットスクワット
  [exerciseId(25)]: {
    motion: "gobletSquat",
    startLabel: "立つ",
    endLabel: "しゃがむ",
    go: beat("ゆっくりしゃがむ", 2),
    back: beat("床を押して立つ", 1.5),
    primary: ["quads", "glutes"],
    secondary: ["hams", "abs"],
    steps: ["ダンベルをたてにして、胸の前で両手で持つ。足は肩幅くらいに開く。", "胸を上げたまま、お尻を後ろに引いてしゃがむ。太ももが床と平行になるくらいまでが目安。", "足の裏全体で床を押して、立ち上がる。"],
    ng: [ng(KNEE_IN, KNEE_FIX, 1), ng("体が前に倒れる、胸が落ちる", "胸を上げて、ひじを体の近くに保つ。", 1, 2), ng("ダンベルが体から離れる", "胸につけるように持つ。", 1)],
    cautions: [c("しゃがむ深さは、背中をまっすぐに保てる所まで。")],
    sources: [nasm("Goblet Squat", "goblet-squat"), ace("Goblet Squat", "362/goblet-squat")],
  },
  // ランジ（ダンベル）
  [exerciseId(26)]: {
    motion: "lunge",
    startLabel: "立つ",
    endLabel: "前に出てしゃがむ",
    go: beat("一歩前に出て、腰を下ろす", 2),
    back: beat("前の足で押して戻る", 1.5),
    primary: ["quads", "glutes"],
    secondary: ["hams", "abs"],
    steps: ["ダンベルを体の横に持って立つ。おなかに力を入れ、肩を下げる。", "片足を前に出してかかとからつき、前の太ももが床と平行になるくらいまで、腰を真下に下ろす。", "前の足で床を押して、元の位置に戻る。左右とも行う。"],
    ng: [ng("体が横に傾く、ゆれる", "おなかに力を入れて、上半身をまっすぐに保つ。", 1), ng("前のひざが内側に入る", KNEE_FIX), ng("後ろのひざを床にぶつける", "床につく手前で止める。")],
    cautions: [c("ふらつくときは、先に片足立ちの練習をする。", 1), c("慣れるまでは、ダンベルなしで行う。")],
    unchecked: ["「ひざが内側に入る」「ひざをぶつける」は、ランジの公式ページでは確認できていません（動画では、ひざが内側に入る形をNGとして紹介しています）。", "ACEのページは体の部位（太もも・お尻・おなか）だけを示しています。主働筋と補助筋の分け方は、動きの近いブルガリアンスクワットに合わせました。"],
    sources: [ace("Forward Lunge", "94/forward-lunge"), ace("Lunge（ダンベル）", "363/lunge"), nasm("Bulgarian Split Squat", "bulgarian-split-squat")],
  },
  // ヒップスラスト（バーベル）
  [exerciseId(28)]: {
    motion: "hipThrust",
    startLabel: "お尻を下ろす",
    endLabel: "お尻を上げる",
    go: beat("お尻を持ち上げる", 1.5),
    back: beat("ゆっくり下ろす", 2),
    primary: ["glutes"],
    secondary: ["hams"],
    steps: ["台に背中の上のほうをのせ、パッドを巻いたバーを腰の上に置く。ひざを曲げて、足の裏を床につける。", "おなかに力を入れ、お尻をしめて、肩・腰・ひざが同じ高さになるまで上げる。", "ゆっくり下ろす。"],
    ng: [ng("お尻を上げすぎて、腰が反る", "肩からひざまでがまっすぐになったら止める。", 3, 4), ng("腰の力で上げる", "お尻をしめて、腰ではなくお尻で持ち上げる。", 3), ng("ひざが内側に入る", KNEE_FIX)],
    cautions: [c("ほかの機械（レッグカールなど）の台で代用しない。けがにつながることがある。", 1), c("台が動かないように、固定された台を使う。")],
    unchecked: ["NGフォームは、床で行う同じ動き（ヒップリフト）の公式ページで確認しました。バーベルで行うときのNG一覧は見つかっていません。", "「ひざが内側に入る」は、動画の注意で確認しました。"],
    sources: [
      src("ACE", "Understanding the Barbell Hip Thrust", "https://www.acefitness.org/continuing-education/certified/november-2019/7403/understanding-the-barbell-hip-thrust/"),
      src("ACE", "8 Butt-toning Moves", "https://www.acefitness.org/resources/pros/expert-articles/6355/8-butt-toning-moves/"),
      src("NASM", "Why the Glute Bridge Belongs in Almost Every Client Program", "https://www.nasm.org/resource-center/blog/training/why-the-glute-bridge-belongs-in-almost-every-client-program"),
      ace("Glute Bridge", "49/glute-bridge"),
    ],
  },
  // ヒップリフト
  [exerciseId(29)]: {
    motion: "hipLift",
    startLabel: "お尻を下ろす",
    endLabel: "お尻を上げる",
    go: beat("お尻を持ち上げる", 1.5),
    back: beat("ゆっくり下ろす", 2),
    primary: ["glutes"],
    secondary: ["hams", "abs", "erectors"],
    steps: ["あおむけになり、ひざを曲げて、足を腰の幅に開いて床につける。腕は体の横に置く。", "かかとで床を押して、肩からひざまでがまっすぐになるまで、お尻を上げる。", "上で少し止まり、ゆっくり下ろす。"],
    ng: [ng("お尻を上げすぎて、腰が反る", "肩からひざまでがまっすぐになったら止める。", 1, 2), ng("腰が下がったまま行う", "お尻をしめて、まっすぐになる高さまで上げる。", 2), ng("勢いをつけて動かす", "上げるときも下ろすときも、ゆっくり動かす。", 2)],
    cautions: [c("太ももの裏ばかり疲れるときは、足を少しお尻に近づける。", 3)],
    unchecked: ["NASMは、背骨にそった筋肉（脊柱起立筋）も主働筋に入れています。"],
    sources: [ace("Glute Bridge", "49/glute-bridge"), nasm("Floor Bridge", "floor-bridge"), src("NASM", "Why the Glute Bridge Belongs in Almost Every Client Program", "https://www.nasm.org/resource-center/blog/training/why-the-glute-bridge-belongs-in-almost-every-client-program")],
  },
  // バックエクステンション
  [exerciseId(30)]: {
    motion: "backExtension",
    startLabel: "上体を下ろす",
    endLabel: "上体を起こす",
    go: beat("ゆっくり上体を起こす", 1.5),
    back: beat("ゆっくり下ろす", 2),
    primary: ["erectors"],
    secondary: ["glutes", "hams"],
    steps: ["ジムでは、上体を前に倒せるように、台のパッドの高さを合わせる。自宅では、床にうつぶせになる。", "お尻に力を入れて、上体をゆっくり起こす。台では頭から足がまっすぐになるまで、床では胸が少し浮くまで。", "反動を使わずに、ゆっくり下ろす。"],
    ng: [ng("腰を反らせすぎる", "台では、体がまっすぐになったら止める。", 1), ng("反動をつけて起こす", "起こすときも下ろすときも、ゆっくり動かす。"), ng("あごを上げて、前を見る", "目線を下に向けて、首をまっすぐに保つ。")],
    cautions: [c("腰に痛みがあるときは行わない。")],
    unchecked: ["床で行う形は、同じ動きの公式ページが見つかっていません。動画で確認しました。", "「反動をつける」「あごを上げる」も、公式の資料では未確認です。"],
    sources: [
      src("NSCA", "TSAC Report Issue 46（45度のバックエクステンション）", "https://www.nsca.com/globalassets/education/tsac-report/tsac-report-46.pdf"),
      src("NSCA", "PTQ 10.4: Program Design Considerations for the Glute Muscles", "https://www.nsca.com/contentassets/f921c5b3fe4142db964a943d3554b324/ptq-10.4.4-program-design-considerations-for-optimal-strength-hypertophy-glute-mucsles.pdf"),
    ],
  },
};
