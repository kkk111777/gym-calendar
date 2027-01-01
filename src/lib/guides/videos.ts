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
  // ダンベルフライ／dumbbell
  [exerciseId(10)]: [
    { youtubeId: "ARdYEdJJlDA", title: "【初心者】ダンベルフライの正しいやり方【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 122, startSec: 0, point: "短い時間で、やり方と、お尻を上げないなどの注意を確認", checkedOn: "2027-01-02" },
    { youtubeId: "EBFYlN4LCJM", title: "【筋トレ】大胸筋を鍛えるのに最適なダンベルフライで絶対に注意しなければいけないことをまとめました。", channel: "VALX 山本義徳 筋トレ大学", seconds: 330, startSec: 0, point: "ひじの曲げ方と、下ろす位置をくわしく", checkedOn: "2027-01-02" },
  ],
  // ディップス／bodyweight
  [exerciseId(14)]: [
    { youtubeId: "COY3JsfqTuU", title: "ディップスの効果的なやり方｜大胸筋を鍛える3つのポイント", channel: "前田のまいにちセルフケア !  by GronG", seconds: 252, startSec: 9, point: "体を前に倒す・ひじの角度・肩の3つのポイント", checkedOn: "2027-01-02" },
    { youtubeId: "gBLrGE0zF1E", title: "【初心者】ディップスの効果的なやり方 | 大胸筋と三頭筋に効かせる！【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 146, startSec: 37, point: "やり方と注意点。下ろしすぎないこと", checkedOn: "2027-01-02" },
  ],
  // ケーブルトライセプスプレスダウン／cable
  [exerciseId(15)]: [
    { youtubeId: "wdVXHWTfC18", title: "【上腕三頭筋トレ】ケーブル(トライセプス)プレスダウンの正しいフォーム・やり方をご紹介 | 「腕を太くしたい人」必見！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 198, startSec: 8, point: "バーを使うやり方と、ひじが動く失敗例。体を前に倒す形で行う", checkedOn: "2027-01-02" },
    { youtubeId: "kQmqOiBXDes", title: "【腕を太くする方法】トライセプスプレスダウンのフォーム・ロープを使った正しいやり方・注意点をご紹介！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 174, startSec: 0, point: "ロープを使うやり方", checkedOn: "2027-01-02" },
  ],
  // ワンハンドダンベルロウ／dumbbell
  [exerciseId(19)]: [
    { youtubeId: "SNAVGsFpaJY", title: "広背筋を鍛えるダンベルロウイングのやり方【筋トレ】", channel: "今古賀翔【トレーニング科学】", seconds: 216, startSec: 0, point: "始めの姿勢と、体をひねるNG。両足を床につける形", checkedOn: "2027-01-02" },
    { youtubeId: "mcaekZV9NjU", title: "【初心者】ワンハンドローイングの正しいやり方 | 背中のトレーニングが上手くなる！【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 195, startSec: 61, point: "台に片ひざをのせるやり方と、ダンベルを引く向き", checkedOn: "2027-01-02" },
  ],
  // フェイスプル／cable
  [exerciseId(20)]: [
    { youtubeId: "q4WLlXVIEmE", title: "三角筋中部～後部を鍛えるフェイスプルのやり方【筋トレ】", channel: "今古賀翔【トレーニング科学】", seconds: 251, startSec: 0, point: "ロープの持ち方と、よくある間違い", checkedOn: "2027-01-02" },
    { youtubeId: "i2iJq16KusY", title: "フェイスプル(ケーブル)のやり方をご紹介！ 三角筋(肩)後部筋トレの優秀種目。『僧帽筋に効かせないフォーム』とは？", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 213, startSec: 11, point: "ひじを後ろへ動かすコツと、胸を反らすNG", checkedOn: "2027-01-02" },
  ],
  // ハンマーカール／dumbbell
  [exerciseId(22)]: [
    { youtubeId: "R9gZHq9o5b4", title: "【初心者】ダンベル・ハンマーカールの正しいやり方 | 太い前腕をつくる重要種目【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 154, startSec: 24, point: "やり方と、ダンベルの握り方", checkedOn: "2027-01-02" },
    { youtubeId: "DAY7XucFlDQ", title: "【上腕二頭筋トレ】ハンマーカールの正しいフォーム・やり方をご紹介 | 前腕・長頭を狙った腕を太くするトレーニング！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 196, startSec: 18, point: "ひじを動かさないコツと、失敗例", checkedOn: "2027-01-02" },
  ],
  // レッグエクステンション／machine
  [exerciseId(27)]: [
    { youtubeId: "AGIWh71qC9E", title: "【ジムトレ】ももの表を鍛える！レッグエクステンション基本の使い方～初心者おすすめ～", channel: "ルネサンスチャンネル", seconds: 192, startSec: 51, point: "機械の合わせ方と、基本の動き", checkedOn: "2027-01-02" },
    { youtubeId: "NtSnLKhcdNU", title: "【レッグエクステンションの正しいフォーム】大腿四頭筋に効くやり方やバリエーションを解説◎", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 241, startSec: 20, point: "お尻が浮くNGなど。ひざは伸ばしきると説明（資料とは違う）", checkedOn: "2027-01-02" },
  ],
  // カーフレイズ／machine
  [exerciseId(31)]: [
    { youtubeId: "SOaHXdOnr-c", title: "カーフレイズマシン", channel: "VERUS", seconds: 30, startSec: 0, point: "肩にパッドをのせる機械の使い方（30秒）", checkedOn: "2027-01-02" },
    { youtubeId: "xDSrCEvSnyM", title: "【スタンディングカーフレイズ】ふくらはぎを鍛えるコツ〜マシン・踏み台などの種類まで解説！", channel: "Slope〜筋トレチャンネル〜", seconds: 303, startSec: 29, point: "かかとの上げ方と、NG例。台やダンベルで行う方法も", checkedOn: "2027-01-02" },
  ],
  // スクワット／bodyweight
  [exerciseId(32)]: [
    { youtubeId: "8uFXzhB7LgY", title: "スクワットの正しいやり方をプロのトレーナーが徹底解説【初心者でも安心】", channel: "MELOS -メロス-┃スポーツ×ライフスタイルWEBマガジン", seconds: 165, startSec: 35, point: "お尻から下げるコツと、ひざの位置", checkedOn: "2027-01-02" },
    { youtubeId: "WLi9yPNEim8", title: "正しい自重スクワットのやり方｜効果的なフォームを伝授", channel: "前田のまいにちセルフケア !  by GronG", seconds: 684, startSec: 63, point: "くわしいフォームの説明のあと、一緒に3セット", checkedOn: "2027-01-02" },
  ],
  // ランジ／bodyweight
  [exerciseId(33)]: [
    { youtubeId: "ZRfEIEeWh0I", title: "【お尻＆脚痩せ】ランジの正しいやり方。効果的に下半身を鍛える筋トレ", channel: "MELOS -メロス-┃スポーツ×ライフスタイルWEBマガジン", seconds: 119, startSec: 0, point: "一緒に動きながら覚える。踏み出して戻る形", checkedOn: "2027-01-02" },
    { youtubeId: "quTnBxBVcDE", title: "ランジの効果的なやり方｜目的別に3つのポイントを解説", channel: "前田のまいにちセルフケア !  by GronG", seconds: 520, startSec: 14, point: "歩幅・上半身の角度・ひざの向きの3つのポイント", checkedOn: "2027-01-02" },
  ],
  // 膝つき腕立て伏せ／bodyweight
  [exerciseId(34)]: [
    { youtubeId: "sG0oi3BAx_I", title: "筋トレ初心者にオススメ「膝つき腕立て伏せ」の正しいやり方【10回×3セット】", channel: "MELOS -メロス-┃スポーツ×ライフスタイルWEBマガジン", seconds: 150, startSec: 0, point: "一緒に動きながら、手の位置と背中の形を確認", checkedOn: "2027-01-02" },
    { youtubeId: "YwtqHZqFDTc", title: "二の腕痩せを目指す！腕立て伏せができない人＆筋トレ初心者におすすめの「膝つき腕立て伏せのやり方」", channel: "MELOS -メロス-┃スポーツ×ライフスタイルWEBマガジン", seconds: 158, startSec: 0, point: "二の腕にも効かせるやり方。腰を反らさない注意", checkedOn: "2027-01-02" },
  ],
  // パイクプッシュアップ／bodyweight
  [exerciseId(35)]: [
    { youtubeId: "50zAyjtE7Ko", title: "【筋トレ】パイクプッシュアップのやり方 | ボディビルチャンピオンが教える自重で肩を鍛える種目【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 149, startSec: 55, point: "短い時間で、やり方を確認。いすを使う形は慣れた人向け", checkedOn: "2027-01-02" },
    { youtubeId: "EqAj1FkV6jM", title: "【自重最強の肩トレ】パイクプッシュアップ徹底解説", channel: "ジェシーズトレVLOG", seconds: 322, startSec: 35, point: "基本のやり方。後半の足を上げる形は上級者向け", checkedOn: "2027-01-02" },
  ],
  // ダンベルルーマニアンデッドリフト／dumbbell
  [exerciseId(36)]: [
    { youtubeId: "5fsMBvfhruk", title: "【ルーマニアンデッドリフト】腰を痛めずにお尻とハムストリングスを鍛えるフォーム【ダンベル】", channel: "タロー・トレーニング強化書", seconds: 363, startSec: 29, point: "お尻を引く練習から、ダンベルの持ち方・失敗例まで", checkedOn: "2027-01-02" },
    { youtubeId: "p3To7uWZCfs", title: "お尻に爆発的に効く【ルーマニアンデッドリフト】のやり方～ダンベルを使って筋トレ～", channel: "ルネサンスチャンネル", seconds: 302, startSec: 56, point: "やり方の説明のあと、一緒に実践", checkedOn: "2027-01-02" },
  ],
  // ダンベルフロアプレス／dumbbell
  [exerciseId(37)]: [
    { youtubeId: "tXLdhjfo4Qw", title: "プロトレーナーによるダンベルフロアプレスのやり方解説！高重量時のスタートポジションの入り方は？", channel: "平塚の加圧トレーニング専門ジム・ダイエットSafari", seconds: 306, startSec: 0, point: "床で行うやり方と、始めの姿勢のとり方", checkedOn: "2027-01-02" },
    { youtubeId: "AEu48YJWGr4", title: "【筋トレ】床で行うダンベルプレスで大胸筋を鍛える2つの方法", channel: "MuscleWatching", seconds: 178, startSec: 0, point: "床で行うダンベルプレスの、2つのやり方", checkedOn: "2027-01-02" },
  ],
  // チェストプレス／machine
  [exerciseId(38)]: [
    { youtubeId: "NMLFTGXgXvo", title: "【ジム初心者】チェストプレスの使い方をプロが分かりやすく解説！【筋トレ】", channel: "フィットネス大学", seconds: 197, startSec: 0, point: "いすの高さの合わせ方と、やり方", checkedOn: "2027-01-02" },
    { youtubeId: "O0K65G6gqMg", title: "【初心者】マシン・チェストプレスの正しいやり方 | 大胸筋を鍛えて胸板を厚くするやり方【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 209, startSec: 17, point: "やり方と、肩・ひじ・手首の注意点", checkedOn: "2027-01-02" },
  ],
  // ペックフライ／machine
  [exerciseId(39)]: [
    { youtubeId: "Ff4OVE80zVc", title: "【大胸筋筋トレ】ペックフライの正しいフォーム・やり方・コツ | 「肩が痛い」「高さや使い方がわからない」という方はぜひ！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 187, startSec: 0, point: "高さの合わせ方と、肩に負担がかかるNG", checkedOn: "2027-01-02" },
    { youtubeId: "UKsU5cKhdWM", title: "【初心者】ペクトラルフライ（ペックフライ）の効果的なやり方 | 大胸筋の内側に効く収縮種目【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 149, startSec: 0, point: "開く幅の調整と、胸に効かせるコツ。ひじを曲げて当てる形の機械", checkedOn: "2027-01-02" },
  ],
  // ケーブルクロスオーバー／cable
  [exerciseId(40)]: [
    { youtubeId: "478m2VBKuGk", title: "【初心者】ケーブルクロスオーバーのバリエーション | 大胸筋上部・中部・下部を狙うやり方【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 155, startSec: 20, point: "胸の前で閉じる基本の形と、高さを変える方法", checkedOn: "2027-01-02" },
    { youtubeId: "f5q255RYE0w", title: "ケーブルクロスオーバー - 大​​胸筋中部の内側を中心に鍛える筋トレメニュー｜REAL WORKOUT（リアルワークアウト）", channel: "REAL WORKOUT（リアルワークアウト）", seconds: 27, startSec: 0, point: "短い時間で、動きの流れを確認（27秒）", checkedOn: "2027-01-02" },
  ],
  // インクラインベンチプレス／barbell
  [exerciseId(41)]: [
    { youtubeId: "Unc20x4ggVA", title: "【大胸筋上部筋トレ】インクラインベンチプレスの正しいフォーム・やり方 | 「肩に痛みがある」「角度が知りたい」という方はぜひ！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 251, startSec: 0, point: "台の角度・下ろす位置・手首のNG。台は30〜45度と説明", checkedOn: "2027-01-02" },
    { youtubeId: "4Oy6UjSPt98", title: "【筋トレ】大胸筋の上部に効く！山本義徳氏お勧めのインクラインベンチプレス", channel: "VALX 山本義徳 筋トレ大学", seconds: 158, startSec: 0, point: "短い説明と、実際の動き。台は30〜40度と説明", checkedOn: "2027-01-02" },
  ],
  // ベンチプレス／smith_machine
  [exerciseId(42)]: [
    { youtubeId: "gwJFLRmIhec", title: "【筋トレ】大胸筋をデカくしたい方必見！スミスマシンで行うフラットベンチプレス", channel: "VALX 山本義徳 筋トレ大学", seconds: 206, startSec: 0, point: "バーの外し方と、台の位置", checkedOn: "2027-01-02" },
    { youtubeId: "gZ2ZsALcOZg", title: "『ベンチプレス(スミスマシン)』のやり方を解説◎バーベルベンチとの違いは？", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 265, startSec: 21, point: "台の置き方から、ひじの角度、失敗例まで", checkedOn: "2027-01-02" },
  ],
  // インクラインベンチプレス／smith_machine
  [exerciseId(43)]: [
    { youtubeId: "c_3ihxZPblg", title: "【初心者必見】スミスマシンを使って厚い胸板を！インクラインベンチプレス", channel: "フィットネス大学", seconds: 251, startSec: 0, point: "初心者向けの、台の合わせ方とやり方", checkedOn: "2027-01-02" },
    { youtubeId: "aXLiRlUw52M", title: "【胸トレ】大胸筋上部を鍛えるスミスマシンインクラインプレスのやり方解説", channel: "完全個室型ジムLIBERFIT GYM【公式】", seconds: 57, startSec: 0, point: "短い時間で、台の角度と握り方を確認。台は35〜40度と説明", checkedOn: "2027-01-02" },
  ],
  // マシンロー／machine
  [exerciseId(44)]: [
    { youtubeId: "piyUmBuM21k", title: "＜背中＞ローロー：基本編　【筋トレマシンの使い方】", channel: "ホリデイチャンネル", seconds: 96, startSec: 0, point: "いすと胸当ての合わせ方、基本の動き", checkedOn: "2027-01-02" },
    { youtubeId: "-bz8md699NU", title: "【背中に効く筋トレマシン】ローローの使い方", channel: "じぇいぱる", seconds: 196, startSec: 24, point: "重り・いす・胸当ての合わせ方をくわしく", checkedOn: "2027-01-02" },
  ],
  // アシスト懸垂／machine
  [exerciseId(45)]: [
    { youtubeId: "5GEJAHSDfK8", title: "懸垂ができるようになる方法 - 『アシストチンニング』で懸垂の感覚を掴もう！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 216, startSec: 49, point: "ひざをのせる位置から、握り方、動きまで", checkedOn: "2027-01-02" },
    { youtubeId: "Q2CcAHtk1wQ", title: "【背中の筋トレ！】アシストチンニングの正しい使い方や筋肉効果の説明", channel: "エニタイムフィットネス 新松戸7丁目店", seconds: 137, startSec: 0, point: "補助の台の出し方と、握る幅のちがい", checkedOn: "2027-01-02" },
  ],
  // リアデルトフライ／machine
  [exerciseId(46)]: [
    { youtubeId: "_is6BKOfR58", title: "三角筋後部筋トレの定番『マシンリアデルトフライ(ペックデッキ)』をわかりやすく解説！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 181, startSec: 24, point: "いすとハンドルの位置、ひじを伸ばしきるNG", checkedOn: "2027-01-02" },
    { youtubeId: "FlFRfGQrLfc", title: "【肩の筋トレ】リアデルトマシンの効果的な使い方～丸い肩、美しい背中づくりにおすすめ～", channel: "ルネサンスチャンネル", seconds: 303, startSec: 90, point: "ひじの高さと、手の向き。途中で雑音が入る", checkedOn: "2027-01-02" },
  ],
  // ショルダープレス／machine
  [exerciseId(47)]: [
    { youtubeId: "Leds7XNv6GM", title: "【ジム初心者】ショルダープレスマシンの正しい使い方をプロが伝授！肩を成長させるにはコツとは！？【肩トレ】", channel: "フィットネス大学", seconds: 161, startSec: 0, point: "いすの高さの合わせ方と、やり方", checkedOn: "2027-01-02" },
    { youtubeId: "Zp3FCCoSfJM", title: "【ジムトレ】初心者おすすめ肩トレの基本！ショルダープレスの正しい使い方", channel: "ルネサンスチャンネル", seconds: 271, startSec: 43, point: "機械の合わせ方と、ひじを伸ばしきらないコツ", checkedOn: "2027-01-02" },
  ],
  // サイドレイズ／cable
  [exerciseId(48)]: [
    { youtubeId: "GW2oj1anAJ4", title: "ケーブルサイドレイズのやり方・フォームをご紹介！肩・三角筋を鍛えるのにケーブルを使った筋トレで種類を増やそう！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 232, startSec: 7, point: "ケーブルの位置と、肩がすくむNG。体を少し傾ける形", checkedOn: "2027-01-02" },
    { youtubeId: "xH81QD_ftxM", title: "【筋トレ】ケーブル・サイドレイズの正しいやり方 | ボディビルチャンピオンが解説【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 241, startSec: 78, point: "立つ位置と、手を上げる高さ", checkedOn: "2027-01-02" },
  ],
  // バーベルカール／barbell
  [exerciseId(49)]: [
    { youtubeId: "wIbX5rMzfQc", title: "バーベルカールの正しいやり方｜腕に効かせる3つのポイント", channel: "前田のまいにちセルフケア !  by GronG", seconds: 295, startSec: 14, point: "ひじ・反動・手首の3つのポイント", checkedOn: "2027-01-02" },
    { youtubeId: "O0XhloRF8oM", title: "【4分で筋トレ解説】ボディビル世界チャンプが教える正しいバーベルカール！トレーニング初心者必見！", channel: "Hidetada Yamagishi - Big Hide Channel OFFICIAL", seconds: 272, startSec: 21, point: "バーの種類と、よくある3つの間違い", checkedOn: "2027-01-02" },
  ],
  // ケーブルカール／cable
  [exerciseId(50)]: [
    { youtubeId: "7jQXlJz6MSc", title: "【初心者】ケーブルカールの効果的なやり方 | ケーブルカールのバリエーション【ビーレジェンド プロテイン】", channel: "ビーレジェンド チャンネル", seconds: 215, startSec: 28, point: "まっすぐのバーを使う基本と、ロープなどの方法", checkedOn: "2027-01-02" },
    { youtubeId: "I-0ei_q92eI", title: "腕を太くする筋トレ 【ケーブルアームカール】ケーブルを使った腕トレで『マッチョな力こぶがある腕』を目指そう！", channel: "筋トレダンジョン - 3分で学べるトレーニング動画ch", seconds: 246, startSec: 4, point: "立つ位置と、体を倒すNG", checkedOn: "2027-01-02" },
  ],
  // トライセプスエクステンション／dumbbell
  [exerciseId(51)]: [
    { youtubeId: "3wDo3abKf34", title: "【腕のダンベル筋トレ】「フレンチプレス」の正しいやり方。固く引き締まった筋肉へ！", channel: "MELOS -メロス-┃スポーツ×ライフスタイルWEBマガジン", seconds: 156, startSec: 0, point: "座って、頭の後ろへ下ろすやり方（絵と同じ動き）", checkedOn: "2027-01-02" },
    { youtubeId: "omUKMll3DLE", title: "上腕三頭筋のトレーニング ｜ ダンベル・トライセプスエクステンション", channel: "katochan33", seconds: 193, startSec: 0, point: "台にあおむけで行う、別のやり方", checkedOn: "2027-01-02" },
  ],
  // スクワット／smith_machine
  [exerciseId(52)]: [
    { youtubeId: "kKj1DoUQXXg", title: "【筋トレ】これが基本！スミスマシンを使ったスクワットの正しい方法", channel: "VALX 山本義徳 筋トレ大学", seconds: 167, startSec: 0, point: "足の位置と、お尻の下げ方", checkedOn: "2027-01-02" },
    { youtubeId: "LBFcD3ZKIeU", title: "【スミスマシンスクワット】初心者のフォーム習得に！種類別のやり方を解説！", channel: "Slope〜筋トレチャンネル〜", seconds: 289, startSec: 28, point: "基本のフォームと、いろいろな種類", checkedOn: "2027-01-02" },
  ],
  // ハックスクワット／machine
  [exerciseId(53)]: [
    { youtubeId: "oQYAqOB4uqI", title: "【初心者オススメ】足の位置で鍛えるパーツが変わる！ハックスクワットの攻略方法 【BASEGYM24セミナー/新・バズーカ岡田チャンネル】 #バズーカ岡田", channel: "新・バズーカ岡田チャンネル【岡田隆】", seconds: 471, startSec: 47, point: "足を置く位置と、足の裏の使い方", checkedOn: "2027-01-02" },
    { youtubeId: "Plj2gR1_13A", title: "【下半身】ハックスクワットマシンの使い方解説", channel: "完全個室型ジムLIBERFIT GYM【公式】", seconds: 90, startSec: 0, point: "機械の準備と、安全装置の外し方・戻し方", checkedOn: "2027-01-02" },
  ],
  // アダクション／machine
  [exerciseId(54)]: [
    { youtubeId: "2NTe87GDd2Y", title: "【ジムトレ】ぷるぷる内もも撃退！「 アダクション」 マシンの基本の使い方解説〜内ももに効かせるポイント・初心者おすすめ〜", channel: "ルネサンスチャンネル", seconds: 199, startSec: 35, point: "開く幅の合わせ方と、終わったあとのレバーの戻し方", checkedOn: "2027-01-02" },
    { youtubeId: "xguWdai7Jog", title: "＜内もも＞アダクター：基本編　【筋トレマシンの使い方】", channel: "ホリデイチャンネル", seconds: 99, startSec: 0, point: "短い時間で、座り方とNGを確認", checkedOn: "2027-01-02" },
  ],
  // アブダクション／machine
  [exerciseId(55)]: [
    { youtubeId: "86ZoBMq6h5Q", title: "【初心者向け】アウターサイ（ヒップアブダクション）の正しい使い方｜パーソナルトレーナーが解説", channel: "夫婦でエニタイム全国制覇", seconds: 92, startSec: 0, point: "重さの選び方と、勢いをつけない注意", checkedOn: "2027-01-02" },
    { youtubeId: "euuufceVijM", title: "ヒップアップ！腰痛対策に！ジムトレ「アブダクション」の効果的な使い方", channel: "ルネサンスチャンネル", seconds: 188, startSec: 0, point: "座り方・スピード・お尻への効かせ方", checkedOn: "2027-01-02" },
  ],
  // アブドミナルクランチ／machine
  [exerciseId(56)]: [
    { youtubeId: "zoaRMaODpik", title: "【ジムトレ】アブドミナルマシンの基本の使い方～お腹を鍛える・初心者おすすめ～", channel: "ルネサンスチャンネル", seconds: 202, startSec: 20, point: "機械の使い方と、間違いやすいポイント", checkedOn: "2027-01-02" },
    { youtubeId: "Q2zQgDmaEZE", title: "＜お腹＞アブドミナルクランチ：基本編", channel: "ホリデイチャンネル", seconds: 65, startSec: 0, point: "背中を丸めるコツと、腕の力を使うNG", checkedOn: "2027-01-02" },
  ],
  // プランク／bodyweight
  [exerciseId(57)]: [
    { youtubeId: "lSKmC3kLT6w", title: "初心者のためのプランクのやり方｜正しいフォームを解説", channel: "前田のまいにちセルフケア !  by GronG", seconds: 389, startSec: 7, point: "やり方と3つのポイント。ひざをつく楽な形も", checkedOn: "2027-01-02" },
    { youtubeId: "UgkU2S8VUX4", title: "【最強プランク】初心者オススメ！腹筋を鍛える体幹トレーニング「プランク」の正しいやり方", channel: "MELOS -メロス-┃スポーツ×ライフスタイルWEBマガジン", seconds: 140, startSec: 0, point: "一緒に止まりながら覚える", checkedOn: "2027-01-02" },
  ],
};

export const videoUrl = (v: GuideVideo) => `https://www.youtube.com/watch?v=${v.youtubeId}${v.startSec > 0 ? `&t=${v.startSec}s` : ""}`;
