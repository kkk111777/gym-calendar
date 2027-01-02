// 提案の登録と、登録したメニューの読み込み（フェーズ3 手順3-4-②）。サーバーの操作と check-rls から使う
//   * 誰の分かは送らない。DB がログイン中の人を使う（RLS）
//   * 予定とメニューは DB の関数 register_proposal が1回でまとめて作る（片方だけ残らない・連打しても1件）
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlanKind } from "../calendar/edit.ts";
import { overlapLabel } from "../calendar/plans.ts";
import { cleanMenu, type SavedItem, type SavedMenu } from "./draft.ts";

export type RegisterResult = { ok: true; already: boolean } | { ok: false; code: string; conflicts?: string[] };

export async function registerProposal(
  client: SupabaseClient,
  input: { eventId: string; startsAt: string; endsAt: string; menu: SavedMenu; allowOverlap: boolean },
  timeZone: string,
): Promise<RegisterResult> {
  const r = await client.rpc("register_proposal", {
    p_event_id: input.eventId,
    p_title: `ジム（${input.menu.side}）`,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
    p_menu: input.menu,
    p_allow_overlap: input.allowOverlap,
  });
  if (r.error) {
    const code = ["proposal_past", "calendar_event_limit", "not_logged_in"].find((c) => r.error.message.includes(c));
    return { ok: false, code: code ?? "save_failed" };
  }
  const d = r.data as { status: string; conflicts?: Record<string, unknown>[] };
  if (d.status !== "overlap") return { ok: true, already: d.status === "already" };
  return {
    ok: false,
    code: "overlap",
    conflicts: (d.conflicts ?? []).map((c) =>
      overlapLabel(String(c.title), c.kind as PlanKind, Boolean(c.all_day), String(c.start_date), String(c.end_date), Date.parse(String(c.starts_at)), Date.parse(String(c.ends_at)), timeZone),
    ),
  };
}

export type RegisteredMenu = { title: string; startsAt: string; endsAt: string; menu: SavedMenu; revision: number };

/** 予定に付いているメニュー。ない・他人のもの・消した予定なら data は null */
export async function loadRegisteredMenu(client: SupabaseClient, eventId: string): Promise<{ ok: true; data: RegisteredMenu | null } | { ok: false; code: string }> {
  const [p, e] = await Promise.all([
    client.from("proposals").select("menu, revision").eq("calendar_event_id", eventId).maybeSingle(),
    client.from("calendar_events").select("title, starts_at, ends_at").eq("id", eventId).maybeSingle(),
  ]);
  if (p.error || e.error) return { ok: false, code: "load_failed" };
  if (!p.data || !e.data) return { ok: true, data: null };
  const menu = cleanMenu(p.data.menu);
  if (!menu) return { ok: false, code: "bad_menu" };
  return { ok: true, data: { title: String(e.data.title), startsAt: String(e.data.starts_at), endsAt: String(e.data.ends_at), menu, revision: Number(p.data.revision) } };
}

/**
 * 登録したメニューの種目を直す（2026-12-26）。予定の日時・筋トレの記録には書かない。
 * revision＝直しはじめたときの版。その後に別の画面で直されていたら、上書きせずに changed_elsewhere
 */
export async function updateRegisteredItems(client: SupabaseClient, eventId: string, items: SavedItem[], revision: number, minutes?: number): Promise<{ ok: true } | { ok: false; code: string }> {
  const read = async () => {
    const r = await client.from("proposals").select("menu, revision").eq("calendar_event_id", eventId).maybeSingle();
    if (r.error) return "save_failed";
    if (!r.data) return "not_found";
    const menu = cleanMenu(r.data.menu);
    return menu ? { menu, revision: Number(r.data.revision) } : "bad_menu";
  };
  const cur = await read();
  if (typeof cur === "string") return { ok: false, code: cur };
  if (cur.revision === revision) {
    const menu: SavedMenu = { ...cur.menu, items, minutes }; // minutes：直したあとの推定時間（分からなければ消す）
    const w = await client.from("proposals").update({ menu }).eq("calendar_event_id", eventId).eq("revision", revision).select("revision");
    if (w.error) return { ok: false, code: "save_failed" };
    if (w.data?.length) return { ok: true };
  }
  // もう版が進んでいる：連打や送り直しで同じ内容になっていれば成功、違えば別の画面で直された
  const now = cur.revision === revision ? await read() : cur;
  if (typeof now === "string") return { ok: false, code: now };
  return JSON.stringify(now.menu.items) === JSON.stringify(items) ? { ok: true } : { ok: false, code: "changed_elsewhere" };
}
