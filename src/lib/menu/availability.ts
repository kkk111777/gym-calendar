// 行ける曜日と時間帯（フェーズ3 手順3-3）。
// ここは初期値（v1.8 と同じ：毎日、平日 18:00〜22:00、土日 9:00〜21:00）。
// 本人の設定（手順3-5-①、settings/schedule.ts）があれば、load.ts がそちらを使う。
import { defaultSettings } from "../engine/config.ts";
import type { Settings } from "../engine/settings.ts";

// days：「月,火,水」の形／weekdayWindow・weekendWindow：「18:00-22:00」の形（終わりは 24:00 まで）
export type Availability = Pick<Settings, "days" | "weekdayWindow" | "weekendWindow">;

const d = defaultSettings();
export const DEFAULT_AVAILABILITY: Availability = { days: d.days, weekdayWindow: d.weekdayWindow, weekendWindow: d.weekendWindow };
