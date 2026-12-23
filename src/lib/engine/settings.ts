// 計算の数字（全員共通の初期値）。v1.8 の gas/Config.gs の SETTING_DEFS をそのまま移したもの（フェーズ3 手順3-1）。
//
// * 数字を計算コードに直接書かず、ここにまとめる（2026-12-23 本人の指示）
// * 各行：key（計算で使う名前）／name（日本語の名前）／initial（初期値）／
//         mark（根拠の印：論文＝研究、指針＝専門団体のおすすめ、仮定＝このアプリが決めた目安、空＝本人が決める値）／
//         refs（参考文献の番号。references.ts）／note（説明）
// * 値・印・文献番号・説明は v1.8 と1文字も変えていない。変えるときは新しい仕様として別に決める
// * v1.8 では本人が設定シートで変えられた。v2.0 ではフェーズ4（個人補正）まで全員この初期値を使う

export type SettingMark = "論文" | "指針" | "仮定" | "";

export const SETTING_DEFS = [
  // 目的と鍛え方
  { key: "goal", name: "目的", initial: "筋肥大", mark: "", refs: "", note: "ダイエット／体力向上／筋肥大／筋力向上／健康維持" },
  { key: "split", name: "鍛え方", initial: "全身", mark: "", refs: "", note: "全身／上下交互" },

  // 4.3 回復の推定
  { key: "baseHours", name: "回復の基本時間の初期値（時間）", initial: 48, mark: "論文", refs: "1,6,17", note: "力の戻りは約24〜72時間" },
  { key: "baseMin", name: "基本時間の下限（時間）", initial: 48, mark: "論文", refs: "1,6,17", note: "" },
  { key: "baseMax", name: "基本時間の上限（時間）", initial: 72, mark: "論文", refs: "1,6,17", note: "" },
  { key: "recoveryCap", name: "回復の目安の最大（時間）", initial: 96, mark: "仮定", refs: "", note: "延長を足してもここまで" },
  { key: "extFailure", name: "限界までやった日の延長（時間）", initial: 24, mark: "仮定", refs: "1", note: "方向は論文、時間は仮定" },
  { key: "extVolume", name: "換算セットが多い日の延長（時間）", initial: 24, mark: "仮定", refs: "17", note: "「8」と時間は仮定" },
  { key: "volumeThreshold", name: "延長する換算セット数（以上）", initial: 8, mark: "仮定", refs: "17", note: "" },
  { key: "extFatigue", name: "疲労感が高い日の延長（時間）", initial: 24, mark: "仮定", refs: "21", note: "方向は論文、時間は仮定" },
  { key: "fatigueThreshold", name: "疲労感のしきい値（以上）", initial: 4, mark: "仮定", refs: "21", note: "" },
  { key: "extSoreness", name: "筋肉痛が強い日の延長（時間）", initial: 12, mark: "仮定", refs: "31", note: "筋肉痛は傷の大きさを表さないので小さく扱う" },
  { key: "sorenessThreshold", name: "筋肉痛のしきい値（以上）", initial: 4, mark: "仮定", refs: "31", note: "" },
  { key: "sleepMin", name: "睡眠不足とみなす時間（未満）", initial: 6, mark: "論文", refs: "4,30", note: "6時間以下を睡眠不足と定義した研究に合わせる" },
  { key: "gapDays", name: "据え置きにする空き日数（以上）", initial: 21, mark: "論文", refs: "15,16", note: "" },

  // 4.6 重量
  { key: "incSmall", name: "標準の増量（%）", initial: 2.5, mark: "指針", refs: "8", note: "ACSMの2〜10%の範囲内" },
  { key: "incLarge", name: "余力が大きいときの増量（%）", initial: 5, mark: "指針", refs: "8", note: "使い分けは仮定" },
  { key: "deloadPct", name: "2回続けて下限未満のときの下げ幅（%）", initial: 10, mark: "仮定", refs: "", note: "経験則。0〜20" },
  { key: "plateStep", name: "重量の刻み（kg）", initial: 2.5, mark: "", refs: "", note: "" },

  // 第5章 個人補正
  { key: "judgeReps", name: "判定の境目（限界までの回数で何回分）", initial: 2, mark: "仮定", refs: "26,34", note: "RIRのずれ約1回と日々のぶれ4.2%を上回る幅" },
  { key: "baselineCount", name: "基準に使う記録の数（中央値）", initial: 3, mark: "仮定", refs: "", note: "" },
  { key: "stageCautious", name: "「控えめ」になる使える記録の数", initial: 3, mark: "仮定", refs: "33", note: "" },
  { key: "stageNormal", name: "「通常」になる使える記録の数", initial: 8, mark: "仮定", refs: "33", note: "" },
  { key: "extendCautious", name: "控えめの段階で延ばす時間", initial: 6, mark: "仮定", refs: "33", note: "" },
  { key: "extendNormal", name: "通常の段階で延ばす時間", initial: 12, mark: "仮定", refs: "33", note: "" },
  { key: "shortenNormal", name: "通常の段階で短くする時間", initial: 6, mark: "仮定", refs: "", note: "" },
  { key: "dropStreak", name: "延ばすのに必要な「低下」の連続回数", initial: 2, mark: "仮定", refs: "33", note: "" },
  { key: "okStreak", name: "短くするのに必要な「好調」の連続回数", initial: 3, mark: "仮定", refs: "", note: "" },
  { key: "strictAfter", name: "増量直後の失敗が何回続いたら条件を厳しくするか", initial: 2, mark: "指針", refs: "8", note: "" },
  { key: "strictRelease", name: "厳しい条件を戻す連続成功の回数", initial: 3, mark: "仮定", refs: "", note: "" },
  { key: "weeklySetsTarget", name: "筋肥大の週の換算セットの目安", initial: 10, mark: "指針", refs: "23", note: "" },
  { key: "weeklyGroupDays", name: "筋肥大以外：部位ごとに週に何回鍛えるか", initial: 2, mark: "指針", refs: "20", note: "週のセットの目安＝この回数×セット数の下限。種目選び（v1.8）に使う" },

  // 4.5 目的ごとのメニュー（「最小-最大」で書く）
  { key: "hyp_reps", name: "筋肥大：回数", initial: "8-12", mark: "指針", refs: "8,9", note: "" },
  { key: "hyp_sets", name: "筋肥大：種目ごとのセット数", initial: "3-4", mark: "指針", refs: "23", note: "" },
  { key: "hyp_rest", name: "筋肥大：休憩（分）", initial: "2-3", mark: "論文", refs: "28,29", note: "" },
  { key: "hyp_rir", name: "筋肥大：最後のセットの目標RIR", initial: "1-2", mark: "論文", refs: "11,27", note: "" },
  { key: "str_reps", name: "筋力向上：回数", initial: "3-6", mark: "指針", refs: "8,23", note: "1RMの約80%" },
  { key: "str_sets", name: "筋力向上：種目ごとのセット数", initial: "2-3", mark: "指針", refs: "23", note: "" },
  { key: "str_rest", name: "筋力向上：休憩（分）", initial: "3-5", mark: "指針", refs: "8", note: "" },
  { key: "str_rir", name: "筋力向上：最後のセットの目標RIR", initial: "2-3", mark: "論文", refs: "11", note: "" },
  { key: "hlt_reps", name: "健康維持：回数", initial: "10-15", mark: "指針", refs: "20,23", note: "" },
  { key: "hlt_sets", name: "健康維持：種目ごとのセット数", initial: "2-3", mark: "指針", refs: "20,23", note: "" },
  { key: "hlt_rest", name: "健康維持：休憩（分）", initial: "1-2", mark: "指針", refs: "20,23", note: "" },
  { key: "hlt_rir", name: "健康維持：最後のセットの目標RIR", initial: "2-3", mark: "仮定", refs: "", note: "" },
  // v1.7 やせたい（ダイエット）・体力をつけたい（体力向上）。第12章
  { key: "fat_reps", name: "ダイエット：回数", initial: "10-15", mark: "仮定", refs: "20,23,35", note: "健康維持と同じにした" },
  { key: "fat_sets", name: "ダイエット：種目ごとのセット数", initial: "2-3", mark: "仮定", refs: "20,23", note: "" },
  { key: "fat_rest", name: "ダイエット：休憩（分）", initial: "1-2", mark: "仮定", refs: "20,23", note: "" },
  { key: "fat_rir", name: "ダイエット：最後のセットの目標RIR", initial: "2-3", mark: "仮定", refs: "", note: "" },
  { key: "fat_cardio", name: "ダイエット：ジムの最後の有酸素運動（分）", initial: "20-30", mark: "仮定", refs: "20,35", note: "0-0 にすると出さない" },
  { key: "end_reps", name: "体力向上：回数", initial: "15-20", mark: "指針", refs: "8", note: "1RMの約40〜60%。15回より多く" },
  { key: "end_sets", name: "体力向上：種目ごとのセット数", initial: "2-3", mark: "仮定", refs: "", note: "" },
  { key: "end_rest", name: "体力向上：休憩（分）", initial: "1-1.5", mark: "指針", refs: "8", note: "90秒未満" },
  { key: "end_rir", name: "体力向上：最後のセットの目標RIR", initial: "2-3", mark: "仮定", refs: "", note: "" },
  { key: "end_cardio", name: "体力向上：ジムの最後の有酸素運動（分）", initial: "20-30", mark: "仮定", refs: "20", note: "0-0 にすると出さない" },
  { key: "cardioWeekTarget", name: "1週間の有酸素運動の目安（分・以上）", initial: 150, mark: "指針", refs: "20", note: "ジムの外の運動も数える" },
  { key: "cardioWeekMore", name: "体重がはっきり減りやすい1週間の運動量（分・超）", initial: 250, mark: "指針", refs: "35", note: "" },
  { key: "weightTrendKg", name: "体重の週平均が「変わった」とみなす差（kg・以上）", initial: 0.2, mark: "仮定", refs: "", note: "" },

  // 目的ごとのメニュー（種目名をカンマ区切り。書いた順にやる。大きい筋群・複数の関節の種目を先に【指針】[8]）
  { key: "menu_hyp", name: "筋肥大のメニューA", initial: "スクワット,ベンチプレス,デッドリフト,懸垂,インクラインダンベルプレス,レッグカール", mark: "指針", refs: "8", note: "複数の関節と1つの関節の種目を両方。どの種目を足すかは仮定" },
  { key: "menu_str", name: "筋力向上のメニューA", initial: "スクワット,ベンチプレス,デッドリフト,懸垂", mark: "指針", refs: "8", note: "複数の関節を使う種目を中心に" },
  { key: "menu_hlt", name: "健康維持のメニューA", initial: "スクワット,腕立て伏せ,懸垂,ルーマニアンデッドリフト", mark: "指針", refs: "20,23", note: "全身の大きな筋群を週2回以上。種目の選び方は仮定" },
  // メニューB：入れかえの候補（v1.8から、AとBの中から毎回アプリが種目を選ぶ）。「なし」にするとAだけ
  { key: "menu_hyp_b", name: "筋肥大のメニューB", initial: "レッグプレス,ダンベルショルダープレス,ラットプルダウン,ルーマニアンデッドリフト,シーテッドロー,サイドレイズ,ダンベルカール", mark: "仮定", refs: "8", note: "Aと交互。「なし」でAだけ" },
  { key: "menu_str_b", name: "筋力向上のメニューB", initial: "スクワット,ベンチプレス,バーベルロウ,オーバーヘッドプレス", mark: "仮定", refs: "8", note: "Aと交互。「なし」でAだけ" },
  { key: "menu_hlt_b", name: "健康維持のメニューB", initial: "ゴブレットスクワット,ダンベルショルダープレス,ラットプルダウン,ヒップリフト", mark: "仮定", refs: "20,23", note: "Aと交互。「なし」でAだけ" },
  { key: "menu_fat", name: "ダイエットのメニューA", initial: "スクワット,ベンチプレス,ラットプルダウン,ルーマニアンデッドリフト,ダンベルショルダープレス", mark: "仮定", refs: "20,23,35", note: "全身の大きな筋肉を中心に" },
  { key: "menu_fat_b", name: "ダイエットのメニューB", initial: "レッグプレス,ダンベルベンチプレス,シーテッドロー,ヒップスラスト,ランジ", mark: "仮定", refs: "20,23,35", note: "Aと交互。「なし」でAだけ" },
  { key: "menu_end", name: "体力向上のメニューA", initial: "ゴブレットスクワット,腕立て伏せ,ラットプルダウン,ランジ,ヒップリフト", mark: "仮定", refs: "8", note: "軽めの重さで回数を多くできる種目" },
  { key: "menu_end_b", name: "体力向上のメニューB", initial: "レッグプレス,ダンベルショルダープレス,シーテッドロー,ブルガリアンスクワット,バックエクステンション", mark: "仮定", refs: "8", note: "Aと交互。「なし」でAだけ" },
  { key: "convertReps", name: "目的を変えたとき重さを換算する回数のずれ（以上）", initial: 2, mark: "仮定", refs: "32", note: "前回の回数が目的の回数から何回はずれたら換算するか" },

  // v1.5 その日の体の状態に合わせたメニュー調整（adapt.ts）
  { key: "sleepSevere", name: "睡眠がとても短いとみなす時間（未満）", initial: 5, mark: "仮定", refs: "4,30", note: "体の状態の点数 +2（6時間未満は+1）" },
  { key: "readyMild", name: "「やや疲れ」にする点数（以上）", initial: 1, mark: "仮定", refs: "21", note: "点数：睡眠・疲労感・筋肉痛（前日チェック）から" },
  { key: "readyStrong", name: "「強い疲れ」にする点数（以上）", initial: 3, mark: "仮定", refs: "21", note: "" },
  { key: "readyRest", name: "「休養をすすめる」にする点数（以上）", initial: 4, mark: "仮定", refs: "21", note: "例：睡眠5時間未満と疲労感5" },
  { key: "lightPct", name: "軽めの日に下げる重さ（%）", initial: 10, mark: "仮定", refs: "", note: "軽めの日は自動の調整（個人補正）に使わない" },
  { key: "heavyPairs", name: "同じ日に重なると疲れやすい種目の組", initial: "スクワット+デッドリフト", mark: "仮定", refs: "", note: "「A+B」をカンマ区切り。疲れが残る日は後の種目を軽く、強い日は外す" },
  { key: "weeklySetsMax", name: "週の換算セットの多すぎる目安（以上）", initial: 20, mark: "仮定", refs: "24", note: "量を増やすほど伸びは小さくなる" },
  { key: "partialMenu", name: "一部の筋群だけ回復が遅いとき、早めの部分メニューも候補に出す", initial: "はい", mark: "仮定", refs: "", note: "はい／いいえ" },
  { key: "partialGapHours", name: "部分メニューを出す回復の差（時間・以上）", initial: 24, mark: "仮定", refs: "", note: "" },
  { key: "minExercises", name: "種目を外したあと、最低これだけは残す（補う）", initial: 3, mark: "仮定", refs: "", note: "" },
  { key: "stallSessions", name: "停滞とみなす、伸びない回の連続（以上）", initial: 4, mark: "仮定", refs: "33", note: "1回の不調では変えない" },
  { key: "proneWindow", name: "疲れやすい種目を見る直近の判定の数", initial: 8, mark: "仮定", refs: "33", note: "" },
  { key: "proneDrops", name: "そのうち「低下」がこれ以上なら疲れやすい種目", initial: 3, mark: "仮定", refs: "33", note: "重い日を1回おきにする" },
  { key: "restEffectMin", name: "休養の効果を見るのに必要な記録の数（長い間隔・短い間隔それぞれ）", initial: 3, mark: "仮定", refs: "33", note: "" },

  // 第6章 カレンダー
  { key: "days", name: "行ける曜日", initial: "月,火,水,木,金,土,日", mark: "", refs: "", note: "カンマ区切り" },
  { key: "weekdayWindow", name: "平日に行ける時間帯", initial: "18:00-22:00", mark: "", refs: "", note: "" },
  { key: "weekendWindow", name: "土日に行ける時間帯", initial: "09:00-21:00", mark: "", refs: "", note: "" },
  { key: "durationMin", name: "ジムにいる時間（分）", initial: 90, mark: "", refs: "", note: "" },
  { key: "bufferMin", name: "前後の余裕（分）", initial: 30, mark: "", refs: "", note: "移動など" },
  { key: "avoidAllDay", name: "終日の予定がある日を避ける", initial: "はい", mark: "", refs: "", note: "はい／いいえ" },
  { key: "searchDays", name: "何日先まで探すか", initial: 28, mark: "仮定", refs: "", note: "実行時間とカレンダーの読み取り回数を抑えるため" },
  { key: "candidateCount", name: "候補の数", initial: 3, mark: "", refs: "", note: "" },

  // 内部で使う値
  { key: "resetAt", name: "個人補正をリセットした日時", initial: "", mark: "", refs: "", note: "ボタンで自動的に入る" },
  { key: "quoteSet", name: "名言の版", initial: 2, mark: "", refs: "", note: "自動で入る（2＝スポーツ選手の名言）" },
] as const satisfies readonly { key: string; name: string; initial: string | number; mark: SettingMark; refs: string; note: string }[];

type Def = (typeof SETTING_DEFS)[number];
export type SettingKey = Def["key"];

// 計算で使う設定。初期値が数字の項目は数字、それ以外は文字
export type Settings = { -readonly [D in Def as D["key"]]: D["initial"] extends number ? number : string };
