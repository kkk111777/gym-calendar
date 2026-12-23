// 設定の読み込みと、筋群・目的の名前。v1.8 の gas/Config.gs を移したもの（フェーズ3 手順3-1、計算は変えていない）。
// 数字の初期値は settings.ts にまとめてある。
import { SETTING_DEFS, type SettingKey, type SettingMark, type Settings } from "./settings.ts";

export type Group = "push" | "pull" | "quad" | "post";
export type Range = { min: number; max: number };
export type GoalParams = {
  goal: string;
  reps: Range;
  sets: Range;
  rest: Range;
  rir: Range;
  menu: string[];
  cardio: Range | null;
};

export const GROUPS: Group[] = ["push", "pull", "quad", "post"];
export const GROUP_LABEL: Record<Group, string> = { push: "押す", pull: "引く", quad: "脚の前", post: "体の背面" };
export const GROUP_SIDE: Record<Group, string> = { push: "上半身", pull: "上半身", quad: "下半身", post: "下半身" };
// 目的（v1.7で5つ）。並びは画面に出す順。計算と設定では短い名前、画面ではやりたいことの言葉（GOAL_SCREEN）
export const GOAL_PREFIX: Record<string, string> = { ダイエット: "fat", 体力向上: "end", 筋肥大: "hyp", 筋力向上: "str", 健康維持: "hlt" };
export const GOAL_SCREEN: Record<string, string> = {
  ダイエット: "やせたい（ダイエット）",
  体力向上: "体力をつけたい",
  筋肥大: "筋肉を大きくしたい",
  筋力向上: "力を強くしたい",
  健康維持: "運動不足を解消したい",
};
export const DAY_NAMES = ["日", "月", "火", "水", "木", "金", "土"];
export const HOUR = 3600 * 1000;
export const DAY = 24 * HOUR;

// 設定を名前で読む（目的の接頭語つきの名前など、名前を組み立てて読むところで使う）
export function settingValue(cfg: Settings, key: string): string | number | undefined {
  return (cfg as Record<string, string | number>)[key];
}

/** 初期値だけの設定 */
export function defaultSettings(): Settings {
  const cfg: Record<string, unknown> = {};
  SETTING_DEFS.forEach((d) => {
    cfg[d.key] = d.initial;
  });
  return normalizeSettings(cfg);
}

/** 読んだ値を、計算で使える型にそろえる */
export function normalizeSettings(raw: Record<string, unknown>): Settings {
  const cfg: Record<string, string | number> = {};
  SETTING_DEFS.forEach((d) => {
    const key = d.key;
    const def: string | number = d.initial;
    let v = raw[key];
    if (v === undefined || v === null || v === "") v = def;
    if (typeof def === "number") {
      const n = Number(v);
      cfg[key] = isFinite(n) ? n : def;
    } else {
      cfg[key] = v instanceof Date ? v.toISOString() : String(v);
    }
  });
  const out = cfg as Settings;
  if (!GOAL_PREFIX[out.goal]) out.goal = "筋肥大";
  if (out.split !== "上下交互") out.split = "全身";
  return out;
}

/** "8-12" → {min: 8, max: 12} */
export function parseRange(text: unknown): Range {
  const m = String(text).match(/(\d+(?:\.\d+)?)\s*[-〜~]\s*(\d+(?:\.\d+)?)/);
  if (!m) {
    const n = Number(text);
    return { min: n, max: n };
  }
  return { min: Number(m[1]), max: Number(m[2]) };
}

/** 今の目的の回数・セット数・休憩・目標RIR */
export function goalParams(cfg: Settings): GoalParams {
  const p = GOAL_PREFIX[cfg.goal] || "hyp";
  return {
    goal: cfg.goal,
    reps: parseRange(settingValue(cfg, p + "_reps")),
    sets: parseRange(settingValue(cfg, p + "_sets")),
    rest: parseRange(settingValue(cfg, p + "_rest")),
    rir: parseRange(settingValue(cfg, p + "_rir")),
    menu: menuFor(cfg, cfg.goal),
    cardio: cardioRange(cfg, cfg.goal),
  };
}

/** ジムの最後の有酸素運動（分）。その目的で出さないときは null（12.3） */
export function cardioRange(cfg: Settings, goal: string): Range | null {
  const v = settingValue(cfg, (GOAL_PREFIX[goal] || "hyp") + "_cardio");
  if (v === undefined || v === null || v === "") return null;
  const r = parseRange(v);
  return r.max > 0 ? r : null;
}

/** 目的のメニュー（種目名の配列、書いた順）。letter は 'A'（省略時）か 'B' */
export function menuFor(cfg: Settings, goal: string, letter?: string): string[] {
  const p = GOAL_PREFIX[goal] || "hyp";
  return String(settingValue(cfg, "menu_" + p + (letter === "B" ? "_b" : "")) || "")
    .split(/[,、]/)
    .map((s) => s.trim())
    .filter((s) => s && s !== "なし");
}

/** 設定の印と文献番号を「〔目安[1][17]〕」の形にする */
export function settingMark(key: SettingKey): string {
  const d = SETTING_DEFS.filter((x) => x.key === key)[0];
  if (!d) return "";
  return mark(d.mark, d.refs);
}

/**
 * 根拠の印。文の最後に短く付ける。
 * 〔研究〕＝研究でわかっていること、〔指針〕＝運動の専門団体のおすすめ、〔目安〕＝このアプリが決めた数字
 */
const MARK_WORD: Record<string, string> = { 論文: "研究", 指針: "指針", 仮定: "目安" };
export function mark(label: SettingMark | string, refs?: (string | number)[] | string): string {
  let s = label ? MARK_WORD[label] || label : "";
  const list = Array.isArray(refs) ? refs : String(refs || "").split(",");
  list.forEach((r) => {
    const t = String(r).trim();
    if (t) s += "[" + t + "]";
  });
  return s ? "〔" + s + "〕" : "";
}
