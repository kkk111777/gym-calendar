// おすすめのYouTube動画。ここだけを直せば差し替えられる（消す・足す・順番を変える）。
// 動画は YouTube の公式ページへのリンクだけ。埋めこみ・ダウンロード・画像の読みこみはしない。
// 確かめ方（2027-01-02）：見られるか・題名・説明文・目次と、始めから終わりまでの12場面の画像。音声と、動きの細かい所は確かめていない（画面にもそう書く）
// 直したあとは npm run test:guides と npm run check:videos（動画がまだ見られるか、題名とチャンネルが同じかを YouTube に聞く）
import { exerciseId } from "./ids.ts";

export type GuideVideo = {
  youtubeId: string;
  title: string;
  channel: string;
  seconds: number; // 動画の長さ
  startSec: number; // 種目の説明が始まる所（最初からなら 0）
  point: string; // どんな人・何の確認に向くか
  checkedOn: string; // 見られることを確かめた日
};

export const VIDEOS: Record<string, GuideVideo[]> = {
  // ゴブレットスクワット
  [exerciseId(25)]: [
    { youtubeId: "YMlhhmdTPXE", title: "ゴブレットスクワット(ダンベル)のやり方・正しいフォーム | 「腰が痛い」「持ち方がわからない」方はぜひ！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 231, startSec: 0, point: "持ち方・足の幅と、腰を反りすぎるなどの失敗例", checkedOn: "2026-12-28" },
    { youtubeId: "hcFzQylSQ_U", title: "ゴブレットスクワットのやり方をパーソナルトレーナーが解説します", channel: "MIYAZAKI GYMダイエットチャンネル", seconds: 168, startSec: 0, point: "短い時間で、基本と気をつけることを確認", checkedOn: "2026-12-28" },
  ],
  // ラットプルダウン
  [exerciseId(16)]: [
    { youtubeId: "2e8jCb-OtFo", title: "背中を鍛える！ラットプルダウンの正しい使い方", channel: "JOYFIT公式チャンネル", seconds: 215, startSec: 0, point: "握り方・座り方と、背中に効かないNGフォーム", checkedOn: "2026-12-28" },
    { youtubeId: "vaWma9yX0CQ", title: "背中を鍛える正しいラットプルダウンのやり方【筋トレ】", channel: "今古賀翔【トレーニング科学】", seconds: 500, startSec: 226, point: "動作の説明から見る。肩を下げるコツと手の幅", checkedOn: "2026-12-28" },
  ],
  // ルーマニアンデッドリフト（バーベル）
  [exerciseId(8)]: [
    { youtubeId: "f6lTsNciuDU", title: "【初心者】ルーマニアンデッドリフトの正しいやり方 | お尻とハムストリングを強く太くする種目【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 212, startSec: 32, point: "初心者向け。やり方と注意点", checkedOn: "2026-12-28" },
    { youtubeId: "NRkUtgcgvRk", title: "ルーマニアンデッドリフトのやり方｜ハムストリングスを強く太くする！【筋トレ】", channel: "今古賀翔【トレーニング科学】", seconds: 407, startSec: 122, point: "4つのポイントから見る。最後によくある間違い", checkedOn: "2026-12-28" },
  ],
  // ベンチプレス
  [exerciseId(1)]: [
    { youtubeId: "W36C1YcI1MM", title: "【初心者】正しいベンチプレス講座【筋トレ】", channel: "今古賀翔【トレーニング科学】", seconds: 308, startSec: 0, point: "手の幅・肩甲骨の寄せ方・バーを下ろす位置", checkedOn: "2027-01-02" },
    { youtubeId: "Ud90ULSFuYc", title: "【筋トレ】ベンチプレスの正しいフォームを山本義徳先生が実践！", channel: "VALX 山本義徳 筋トレ大学", seconds: 181, startSec: 0, point: "短い時間で、実際の動きを見る", checkedOn: "2027-01-02" },
  ],
  // 懸垂
  [exerciseId(2)]: [
    { youtubeId: "0xIHxrtapsU", title: "懸垂（チンニング）の効果的なやり方｜背中をしっかり鍛える方法", channel: "前田のまいにちセルフケア !  by GronG", seconds: 352, startSec: 9, point: "やり方とポイント、手の幅のちがい", checkedOn: "2027-01-02" },
    { youtubeId: "xo4Lx_UU-Vw", title: "【筋トレ】背中を鍛える懸垂のやり方【広背筋】", channel: "今古賀翔【トレーニング科学】", seconds: 238, startSec: 0, point: "背中に効かせる肩の使い方", checkedOn: "2027-01-02" },
  ],
  // スクワット（バーベル）
  [exerciseId(3)]: [
    { youtubeId: "zgNSaF1MePw", title: "バーベルスクワットのやり方｜正しいフォームを解説", channel: "前田のまいにちセルフケア !  by GronG", seconds: 494, startSec: 22, point: "かつぎ方からしゃがみ方まで、順番に確認", checkedOn: "2027-01-02" },
    { youtubeId: "hwZy8G08AfU", title: "【初心者】バーベルスクワットの正しいやり方【フォーム解説】", channel: "トレーニングラボ｜ノリ", seconds: 441, startSec: 0, point: "初心者向け。フォームをくわしく", checkedOn: "2027-01-02" },
  ],
  // デッドリフト
  [exerciseId(4)]: [
    { youtubeId: "O_sniQNwdck", title: "【初心者向け】デッドリフトのやり方｜効果的なフォームの解説", channel: "前田のまいにちセルフケア !  by GronG", seconds: 322, startSec: 10, point: "初心者向け。3つのポイントと実践", checkedOn: "2027-01-02" },
    { youtubeId: "YXvcaAAToKo", title: "【初心者】正しいデッドリフト講座【筋トレ】", channel: "今古賀翔【トレーニング科学】", seconds: 383, startSec: 0, point: "構え方と、背中をまっすぐに保つ方法", checkedOn: "2027-01-02" },
  ],
  // インクラインダンベルプレス
  [exerciseId(5)]: [
    { youtubeId: "Cr8WUAtaaJg", title: "『インクラインダンベルプレス』の角度・やり方・正しいフォームを初心者向けに解説◎", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 209, startSec: 31, point: "台の角度とダンベルの持ち方から", checkedOn: "2027-01-02" },
    { youtubeId: "HxoDY_0vEnQ", title: "【初心者】インクライン・ダンベル・ベンチプレスの正しいやり方 | 分厚い胸板を作る【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 123, startSec: 0, point: "2分で、動きの全体を見る", checkedOn: "2027-01-02" },
  ],
  // レッグカール
  [exerciseId(6)]: [
    { youtubeId: "pS4sSjNtvR8", title: "レッグカール(プローン)のやり方を解説！ハムストリングを鍛えたい方必見◎", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 138, startSec: 21, point: "うつぶせで行う機械。パッドの位置と動かし方", checkedOn: "2027-01-02" },
    { youtubeId: "9LC8sUKGN3U", title: "トレーナーが解説！もも裏にきく「レッグカール」の使い方！", channel: "【公式】ジェクサー・フィットネス＆スパ板橋", seconds: 170, startSec: 0, point: "座って行う機械の場合", checkedOn: "2027-01-02" },
  ],
  // 腕立て伏せ
  [exerciseId(7)]: [
    { youtubeId: "5SBAn4WnHWI", title: "【腕立て伏せ解説】正しいフォームと大胸筋に効かせるポイント！", channel: "CALISLIFE自重トレ", seconds: 181, startSec: 99, point: "正しいフォームから見る。前半はよくある間違い", checkedOn: "2027-01-02" },
    { youtubeId: "k4fsFKCp5iU", title: "【自宅筋トレ】なかやまきんに君の正しい腕立て伏せを学ぼう。", channel: "ザ・きんにくTV 【The Muscle TV】", seconds: 257, startSec: 0, point: "体をまっすぐにして、胸を張るコツ。手は肩の真下につく形", checkedOn: "2027-01-02" },
  ],
  // ダンベルベンチプレス
  [exerciseId(9)]: [
    { youtubeId: "S_EqpsbhnsQ", title: "【大胸筋筋トレ】ダンベルプレスの正しいフォーム・やり方をご紹介。ベンチプレスとの違いやコツをお伝えするので初心者の方はぜひ！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 258, startSec: 0, point: "やり方と、バーベルとのちがい", checkedOn: "2027-01-02" },
    { youtubeId: "pJgZociaUes", title: "【それNGです】ダンベルベンチプレス：５つのエラー動作と改善方法【筋トレ】", channel: "今古賀翔【トレーニング科学】", seconds: 536, startSec: 0, point: "よくある5つの間違いと直し方。ひじの開き方は60度くらいと説明", checkedOn: "2027-01-02" },
  ],
  // オーバーヘッドプレス
  [exerciseId(11)]: [
    { youtubeId: "E00ddTyvynE", title: "【初心者向け】怪我をしないオーバーヘッドプレスの正しいやり方【フォーム解説】", channel: "トレーニングラボ｜ノリ", seconds: 478, startSec: 68, point: "初心者向け。構え方から動作、間違いの例まで", checkedOn: "2027-01-02" },
    { youtubeId: "qqyamIY3pD0", title: "肩を鍛えるオーバーヘッドプレスのやり方【筋トレ】", channel: "今古賀翔【トレーニング科学】", seconds: 393, startSec: 72, point: "やり方と、初めての人の重さの決め方", checkedOn: "2027-01-02" },
  ],
  // ダンベルショルダープレス
  [exerciseId(12)]: [
    { youtubeId: "PHx4VD8G08A", title: "ダンベルショルダープレスのやり方・フォーム | 「肩関節や肘が痛い」「椅子の角度が不明」初心者向け動作説明です！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 230, startSec: 11, point: "座って行うやり方。いすの角度と、ひじ・手首の位置", checkedOn: "2027-01-02" },
    { youtubeId: "uHaetTkx-_g", title: "ダンベルショルダープレスの正しいやり方｜肩を鍛えるのにオススメ", channel: "前田のまいにちセルフケア !  by GronG", seconds: 354, startSec: 10, point: "立って行うやり方。絵は座って行う形", checkedOn: "2027-01-02" },
  ],
  // サイドレイズ
  [exerciseId(13)]: [
    { youtubeId: "xMAGvn4s8Tg", title: "サイドレイズの正しいやり方｜肩の筋肉を効果的に鍛える", channel: "前田のまいにちセルフケア !  by GronG", seconds: 395, startSec: 14, point: "見本の動きと、上げる高さ・反動のポイント", checkedOn: "2027-01-02" },
    { youtubeId: "yxtYmrr5ux4", title: "【肩(三角筋)筋トレ】サイドレイズのやり方・フォーム・コツ | 「肩が痛くならない」初心者向け動作をご紹介！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 219, startSec: 0, point: "肩を痛めにくい、初心者向けの動き", checkedOn: "2027-01-02" },
  ],
  // シーテッドロー
  [exerciseId(17)]: [
    { youtubeId: "7BX-RNCB5Ew", title: "シーテッドローの効果的なやり方｜背中に効かせる3つのポイント", channel: "前田のまいにちセルフケア !  by GronG", seconds: 372, startSec: 12, point: "見本の動きと、背中に効かせるポイント", checkedOn: "2027-01-02" },
    { youtubeId: "Z6b6Lpr76s8", title: "【広背筋トレ】ケーブルローイング (マシン)の正しいフォーム | 「背中に効かせる」ベーシックなやり方をご紹介！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 275, startSec: 45, point: "ケーブルの機械で。ハンドルの選び方と引く位置", checkedOn: "2027-01-02" },
  ],
  // バーベルロウ
  [exerciseId(18)]: [
    { youtubeId: "3tTTIHt8cyA", title: "【初心者向け】ベントオーバーローのやり方｜効果的なフォームの解説", channel: "前田のまいにちセルフケア !  by GronG", seconds: 310, startSec: 13, point: "初心者向け。体の角度とバーを引く位置", checkedOn: "2027-01-02" },
    { youtubeId: "e0MPZDHgfbc", title: "背中を鍛えるベントオーバーロウのやり方【筋トレ】", channel: "今古賀翔【トレーニング科学】", seconds: 253, startSec: 0, point: "握り方と、引く位置による効き方のちがい", checkedOn: "2027-01-02" },
  ],
  // ダンベルカール
  [exerciseId(21)]: [
    { youtubeId: "y4ESwu2cd4k", title: "アームカール（ダンベルカール）の効果的なやり方｜腕を鍛える3つのポイント", channel: "前田のまいにちセルフケア !  by GronG", seconds: 497, startSec: 13, point: "見本の動きと、ひじを動かさないコツ", checkedOn: "2027-01-02" },
    { youtubeId: "7UmhY40g0EM", title: "上腕二頭筋を鍛えて引き締まった腕を手に入れる！「ダンベルカール」の正しいやり方【10回×3セット】", channel: "MELOS -メロス-┃スポーツ×ライフスタイルWEBマガジン", seconds: 254, startSec: 11, point: "立ち方から、一緒に10回×3セット", checkedOn: "2027-01-02" },
  ],
  // レッグプレス
  [exerciseId(23)]: [
    { youtubeId: "7_qPg97ys4g", title: "【ジム初心者】知らないと損する⁉︎レッグプレスマシンの使い方【筋トレ】", channel: "フィットネス大学", seconds: 168, startSec: 0, point: "ジム初心者向け。機械の使い方", checkedOn: "2027-01-02" },
    { youtubeId: "3RzrHpL-wVo", title: "美尻にも！やらないなんてもったいない「効果的なレッグプレス」のやり方", channel: "ルネサンスチャンネル", seconds: 233, startSec: 0, point: "お尻にも効かせるコツ", checkedOn: "2027-01-02" },
  ],
  // ブルガリアンスクワット
  [exerciseId(24)]: [
    { youtubeId: "WOPB0o5-2TM", title: "ブルガリアンスクワットの効果的なやり方", channel: "前田のまいにちセルフケア !  by GronG", seconds: 373, startSec: 8, point: "見本の動きと、足の幅・体の角度", checkedOn: "2027-01-02" },
    { youtubeId: "pD3IB-JOOao", title: "【ブルガリアンスクワット】初心者でも正しくお尻を鍛えられる方法", channel: "タロー・トレーニング強化書", seconds: 332, startSec: 31, point: "フォームと、初心者向けのやり方", checkedOn: "2027-01-02" },
  ],
  // ランジ（ダンベル）
  [exerciseId(26)]: [
    { youtubeId: "YHPAAQq6qUI", title: "ダンベルランジの効果＆やり方！腰を痛めず、脚に効かせるコツ〜重さ・回数まで解説！", channel: "Slope〜筋トレチャンネル〜", seconds: 293, startSec: 33, point: "正しいフォームと、よくある失敗", checkedOn: "2027-01-02" },
    { youtubeId: "nxPMgYiV3bM", title: "2分で分かるダンベルフロントランジのやり方【筋トレ初心者向け】", channel: "サクッと2分筋トレ解説【パーソナルトレーナーDEKO】", seconds: 126, startSec: 19, point: "2分で、立ち方・ポイント・呼吸", checkedOn: "2027-01-02" },
  ],
  // ヒップスラスト
  [exerciseId(28)]: [
    { youtubeId: "QI2nLBa7c0k", title: "【お尻筋トレ】ヒップスラスト(バーベル)の正しいフォーム・コツ | 「腰が痛い」「やり方がわからない」という方ぜひ！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 303, startSec: 22, point: "台とバーの位置から、足の幅まで", checkedOn: "2027-01-02" },
    { youtubeId: "ic1xTd5asic", title: "【初心者】ヒップスラストの効果的なやり方 | お尻とハムストリングを鍛える種目【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 174, startSec: 15, point: "やり方と、注意すること。使っている器具は、絵と少し違う", checkedOn: "2027-01-02" },
  ],
  // ヒップリフト
  [exerciseId(29)]: [
    { youtubeId: "URkCqPODZcE", title: "ヒップリフトの正しいやり方を解説！プロのトレーナーが徹底ガイド【初心者でも安心】", channel: "MELOS -メロス-┃スポーツ×ライフスタイルWEBマガジン", seconds: 107, startSec: 5, point: "短い時間で、やり方と注意を確認", checkedOn: "2027-01-02" },
    { youtubeId: "p3zEC_4gwP4", title: "ヒップリフトの効果的なやり方", channel: "前田のまいにちセルフケア !  by GronG", seconds: 540, startSec: 10, point: "見本の動きと、太ももの前に効いてしまうときの直し方", checkedOn: "2027-01-02" },
  ],
  // バックエクステンション
  [exerciseId(30)]: [
    { youtubeId: "L6-JxwYETKo", title: "【初心者】バックエクステンションのやり方 | ハムストリング お尻 背中を追い込む【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 271, startSec: 47, point: "ジムの台を使うやり方。後半の背中を丸める方法は、慣れた人向け", checkedOn: "2027-01-02" },
    { youtubeId: "cPmZpupDLrE", title: "バックエクステンション（背筋）の効果的なやり方", channel: "前田のまいにちセルフケア !  by GronG", seconds: 307, startSec: 9, point: "床で行うやり方。目線と、体の起こし方", checkedOn: "2027-01-02" },
  ],
};

export const videoUrl = (v: GuideVideo) => `https://www.youtube.com/watch?v=${v.youtubeId}${v.startSec > 0 ? `&t=${v.startSec}s` : ""}`;
