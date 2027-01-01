// おすすめのYouTube動画。ここだけを直せば差し替えられる（消す・足す・順番を変える）。
// 動画は YouTube の公式ページへのリンクだけ。埋めこみ・ダウンロード・画像の読みこみはしない。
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
};

export const videoUrl = (v: GuideVideo) => `https://www.youtube.com/watch?v=${v.youtubeId}${v.startSec > 0 ? `&t=${v.startSec}s` : ""}`;
