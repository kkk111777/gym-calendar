// カレンダーに出すもの（フェーズ2 手順2-2、2026-12-17 本人承認）：計算だけ。画面とテストの両方から使う
//
// 決まり
// * 色と記号の両方で見分ける（色が見分けにくい人のため）
//     青 📅 ジム予定 ／ 緑 ✓ 完了（予定につながった記録。予定なしの筋トレも緑）
//     赤 ✕ 未実施 ／ 紫 🏃 運動記録 ／ 灰 ⛔ 空いていない時間
// * 予定と記録がつながっているときは、予定の場所に1つだけ出す（記録を別に出さない＝二重にしない）
// * 予定・完了・未実施の状態は DB の関数 calendar_items が計算する（ここでは保存しない）
// * 運動記録は日付だけなので、その日の「終日」の欄に出す

export type CalendarRow = {
  source: "single" | "series";
  eventId: string | null;
  seriesId: string | null;
  occurrenceDate: string | null;
  isOverride: boolean; // 繰り返しの「この回だけ変更」した回
  kind: "gym" | "busy";
  title: string;
  memo: string | null;
  allDay: boolean;
  startsAt: string | null;
  endsAt: string | null;
  startDate: string;
  endDate: string;
  linkedSessionId: string | null;
  linkMode: "auto" | "manual" | "off" | null;
  status: "planned" | "done" | "skipped" | null;
};

export type SessionRow = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  location: "gym" | "home";
  exerciseNames: string[];
  setCount: number;
  linkMode?: "auto" | "manual" | "off"; // 手順2-4：記録のつなぎ方（自分で外した記録を見分ける）
};

export type ActivityRow = {
  id: string;
  doneOn: string;
  name: string;
  minutes: number;
  intensityLabel: string;
};

export type EntryType = "planned" | "done" | "skipped" | "workout" | "activity" | "busy";

export const ENTRY_STYLE: Record<EntryType, { mark: string; label: string; color: string; text: string }> = {
  planned: { mark: "📅", label: "ジム予定", color: "#2563eb", text: "#ffffff" },
  done: { mark: "✓", label: "完了", color: "#059669", text: "#ffffff" },
  workout: { mark: "✓", label: "筋トレ（予定なし）", color: "#059669", text: "#ffffff" },
  skipped: { mark: "✕", label: "未実施", color: "#dc2626", text: "#ffffff" },
  activity: { mark: "🏃", label: "運動記録", color: "#7c3aed", text: "#ffffff" },
  busy: { mark: "⛔", label: "空いていない時間", color: "#71717a", text: "#ffffff" },
};

// 凡例の並び（予定なしの筋トレは「完了」と同じ色なので凡例では1つにまとめる）
export const LEGEND: EntryType[] = ["planned", "done", "skipped", "activity", "busy"];

export type Entry = {
  id: string; // カレンダーの中で重ならない名前
  type: EntryType;
  title: string; // 記号つきの見出し
  allDay: boolean;
  start: string; // 時刻あり＝ISO、終日＝YYYY-MM-DD
  end: string | null; // 終日の終わりは「次の日」（カレンダー部品の決まり）
  detail: EntryDetail;
};

// 予定を直す・動かす・消すときに使う番号（予定のときだけ）
export type PlanRef = {
  source: "single" | "series";
  eventId: string | null;
  seriesId: string | null;
  occurrenceDate: string | null;
  kind: "gym" | "busy";
  title: string;
  memo: string | null;
  allDay: boolean;
  startsAt: string | null;
  endsAt: string | null;
  startDate: string;
  endDate: string;
};

export type EntryDetail = {
  heading: string;
  ref: PlanRef | null;
  memo: string | null;
  plan: { allDay: boolean; startsAt: string | null; endsAt: string | null; startDate: string; endDate: string } | null;
  session: SessionRow | null;
  activity: ActivityRow | null;
  linkMode: "auto" | "manual" | "off" | null;
  hasMenu?: boolean; // 提案から登録したメニューが付いている予定（手順3-4-②）
};

export function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function rowType(r: CalendarRow): EntryType {
  if (r.kind === "busy") return "busy";
  if (r.status === "done") return "done";
  if (r.status === "skipped") return "skipped";
  return "planned";
}

function rowId(r: CalendarRow) {
  return r.source === "single" ? `e:${r.eventId}` : `s:${r.seriesId}:${r.occurrenceDate}`;
}

export function sessionTitle(s: SessionRow) {
  const place = s.location === "home" ? "自宅" : "ジム";
  return `筋トレ（${place}）`;
}

export function buildEntries(rows: CalendarRow[], sessions: SessionRow[], activities: ActivityRow[], menuIds: ReadonlySet<string> = new Set()): Entry[] {
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const shown = new Set<string>();
  const out: Entry[] = [];

  for (const r of rows) {
    const type = rowType(r);
    const style = ENTRY_STYLE[type];
    const session = r.linkedSessionId ? (sessionById.get(r.linkedSessionId) ?? null) : null;
    if (r.linkedSessionId) shown.add(r.linkedSessionId);
    out.push({
      id: rowId(r),
      type,
      title: `${style.mark} ${r.title}`,
      allDay: r.allDay,
      start: r.allDay ? r.startDate : (r.startsAt as string),
      end: r.allDay ? addDays(r.endDate, 1) : r.endsAt,
      detail: {
        heading: `${style.label}：${r.title}`,
        ref: {
          source: r.source,
          eventId: r.eventId,
          seriesId: r.seriesId,
          occurrenceDate: r.occurrenceDate,
          kind: r.kind,
          title: r.title,
          memo: r.memo,
          allDay: r.allDay,
          startsAt: r.startsAt,
          endsAt: r.endsAt,
          startDate: r.startDate,
          endDate: r.endDate,
        },
        memo: r.memo,
        plan: { allDay: r.allDay, startsAt: r.startsAt, endsAt: r.endsAt, startDate: r.startDate, endDate: r.endDate },
        session,
        activity: null,
        linkMode: r.linkMode,
        hasMenu: r.eventId !== null && menuIds.has(r.eventId),
      },
    });
  }

  // 予定につながっていない筋トレ（つながった記録は、上の予定の場所に出ている）
  for (const s of sessions) {
    if (shown.has(s.id)) continue;
    const style = ENTRY_STYLE.workout;
    const end = s.endedAt && s.endedAt > s.startedAt ? s.endedAt : null;
    out.push({
      id: `w:${s.id}`,
      type: "workout",
      title: `${style.mark} ${sessionTitle(s)}`,
      allDay: false,
      start: s.startedAt,
      end,
      detail: { heading: style.label, ref: null, memo: null, plan: null, session: s, activity: null, linkMode: s.linkMode ?? null },
    });
  }

  for (const a of activities) {
    const style = ENTRY_STYLE.activity;
    out.push({
      id: `a:${a.id}`,
      type: "activity",
      title: `${style.mark} ${a.name} ${a.minutes}分`,
      allDay: true,
      start: a.doneOn,
      end: addDays(a.doneOn, 1),
      detail: { heading: `${style.label}：${a.name}`, ref: null, memo: null, plan: null, session: null, activity: a, linkMode: null },
    });
  }
  return out;
}

// ドラッグで動かせるもの：予定だけ（完了した予定・記録・運動記録は動かさない）
export function isDraggable(e: Entry) {
  return e.detail.ref !== null && (e.type === "planned" || e.type === "skipped" || e.type === "busy");
}

// 表示の切り替え（最後に見ていた表示をブラウザに覚えておく）
export type CalendarView = "dayGridMonth" | "timeGridWeek";
export const VIEW_STORAGE_KEY = "gym-calendar.view";

export function initialView(saved: string | null, screenWidth: number): CalendarView {
  if (saved === "dayGridMonth" || saved === "timeGridWeek") return saved;
  return screenWidth < 768 ? "timeGridWeek" : "dayGridMonth"; // スマホは週、パソコンは月
}

// カレンダー部品が見せる範囲（終わりは「次の日」）→ DB に聞く日付（両端を含む）
export function rangeFromView(startStr: string, endStr: string): { from: string; to: string } | null {
  const from = startStr.slice(0, 10);
  const endExclusive = endStr.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(endExclusive)) return null;
  const to = addDays(endExclusive, -1);
  if (to < from) return null;
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
  if (days > 100) return null; // DB の関数は1回100日まで
  return { from, to };
}
