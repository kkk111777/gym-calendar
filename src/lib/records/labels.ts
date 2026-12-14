// 画面に出す言葉（器具の名前、重さの欄の名前、エラーの説明）
import type { Equipment } from "./workout";

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  barbell: "バーベル",
  dumbbell: "ダンベル",
  smith_machine: "スミスマシン",
  machine: "マシン",
  cable: "ケーブル",
  bodyweight: "自重",
  other: "その他",
};

// 記録する重さの意味（要件定義書「種目の器具と刻み」）
export const WEIGHT_LABEL: Record<Equipment, string> = {
  barbell: "重さ（バーも含めた合計）",
  dumbbell: "重さ（ダンベル1個＝片手分）",
  smith_machine: "重さ（プレートの合計）",
  machine: "重さ（機械の目盛り）",
  cable: "重さ（機械の目盛り）",
  bodyweight: "足した重り（0＝体だけ）",
  other: "重さ",
};

export function errorMessage(code: string): string {
  switch (code) {
    case "another_session_open":
      return "ほかの画面（または別の端末）で、別のトレーニングが始まっています。画面を読み込み直してください。";
    case "session_ended":
      return "このトレーニングはもう終わっています。画面を読み込み直してください。";
    case "session_not_found":
    case "not_found":
      return "記録が見つかりませんでした。画面を読み込み直してください。";
    case "not_logged_in":
    case "forbidden":
      return "ログインが切れました。もう一度ログインしてください。";
    case "session_open":
      return "このトレーニングはまだ終えていません。今日の記録の画面で記録してください。";
    case "future_time":
      return "未来の日時は入れられません。日付と時刻を見直してください。";
    case "bad_time":
      return "日時を見直してください（終了は開始より後、長さは12時間まで）。";
    case "out_of_range":
      return "入れた値が範囲の外です。重さ・回数を見直してください。";
    case "bad_input":
      return "入れた値を見直してください。";
    case "too_many":
      return "自分の種目は1000個までです。使わない種目を消してから追加してください。";
    case "equipment_locked":
      return "記録がある種目は、器具を変えられません（器具が違うなら、別の種目として追加してください）。";
    case "in_use":
      return "記録がある種目は消せません。代わりに「しまう」を使ってください。";
    case "duplicate":
      return "同じ名前・器具の種目がもうあります。";
    default:
      return "保存できませんでした。電波のよい所で「もう一度」を押してください。";
  }
}
