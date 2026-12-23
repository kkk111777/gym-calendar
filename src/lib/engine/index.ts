// 提案の計算（v1.8 の gas/ の計算部分を移したもの。フェーズ3 手順3-1）の入り口。
// 画面やデータベースには触らない計算だけ。v1.8 と同じ入力なら、同じ答えを返す（tests/engine-compare.mjs で確かめる）。
export * from "./settings.ts";
export * from "./references.ts";
export * from "./config.ts";
export * from "./model.ts";
export * from "./recovery.ts";
export * from "./personalize.ts";
export * from "./progression.ts";
export * from "./evaluate.ts";
export * from "./calendar-logic.ts";
export * from "./adapt.ts";
export * from "./proposal.ts";
