// 日時の変換（ユーザーの時間帯 ⇔ 保存する形）
//   画面では「2026-12-04」「18:30」のように、ユーザーの時間帯（例：Asia/Tokyo）で見せる。
//   DB には時間帯つきの時刻（ISO の文字）で保存する。
//   スマホの時間帯がユーザー設定と違っても、ユーザー設定の時間帯で数える。

function partsIn(ms: number, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour),
    minute: Number(p.minute),
    second: Number(p.second),
  };
}

// その時刻での、時間帯のずれ（ミリ秒。日本なら +9時間）
function offsetAt(ms: number, timeZone: string) {
  const p = partsIn(ms, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

const pad = (n: number) => String(n).padStart(2, "0");

// 保存された時刻 → 画面の「日付」「時刻」
export function toLocalInputs(iso: string, timeZone: string): { date: string; time: string } {
  const p = partsIn(new Date(iso).getTime(), timeZone);
  return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, time: `${pad(p.hour)}:${pad(p.minute)}` };
}

// 画面の「日付」「時刻」 → 保存する時刻（ISO）。形が正しくなければ null
export function fromLocalInputs(date: string, time: string, timeZone: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !t) return null;
  const wall = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  if (!Number.isFinite(wall)) return null;
  // ずれを2回あてて、夏時間の切りかわりでも合うようにする
  let ms = wall - offsetAt(wall, timeZone);
  ms = wall - offsetAt(ms, timeZone);
  return new Date(ms).toISOString();
}

// 開始の日付・時刻と終了の時刻 → 開始と終了（終了が開始より前なら、次の日として扱う）
export function sessionRange(
  date: string,
  startTime: string,
  endTime: string,
  timeZone: string,
): { startedAt: string; endedAt: string } | null {
  const startedAt = fromLocalInputs(date, startTime, timeZone);
  let endedAt = fromLocalInputs(date, endTime, timeZone);
  if (!startedAt || !endedAt) return null;
  if (new Date(endedAt).getTime() < new Date(startedAt).getTime()) {
    const next = new Date(`${date}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    endedAt = fromLocalInputs(next.toISOString().slice(0, 10), endTime, timeZone);
    if (!endedAt) return null;
  }
  return { startedAt, endedAt };
}

// 画面に出す形：「12月4日（水）」
export function formatDay(iso: string, timeZone: string) {
  const { date } = toLocalInputs(iso, timeZone);
  const [y, m, d] = date.split("-").map(Number);
  const week = "日月火水木金土"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}月${d}日（${week}）`;
}

// 「18:30」
export function formatClock(iso: string, timeZone: string) {
  return toLocalInputs(iso, timeZone).time;
}

// 年が今年と違うときだけ「2025年」をつける
export function yearPrefix(iso: string, timeZone: string) {
  const y = toLocalInputs(iso, timeZone).date.slice(0, 4);
  const now = toLocalInputs(new Date().toISOString(), timeZone).date.slice(0, 4);
  return y === now ? "" : `${y}年`;
}
